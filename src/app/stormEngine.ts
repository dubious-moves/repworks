// Stockfish for the storm (PLAN.md §5.42, §5.43, §5.45): the walk's scorer on a ChessDB miss, the
// grade's engine tier, and the deepened standard. A client of its own over the same worker and
// search lifecycle as the study page's (§5.30): the storm's screen shows no engine panel, and it
// asks for one position at a time and waits for the answer. Started when first asked, ended when
// the storm's screen is left (`endStormEngine`). Focused scoring (§5.103) runs several workers at
// once, one position each: a lane per worker, the waiting positions dealt to the free ones.
import { positionKeyOf } from '../core/chess/positionKey.ts';
import { createSearch, type Analysis, type DepthScores, type EngineLine, type Search } from '../core/engine/search.ts';
import { positionOf } from '../core/storm/walk.ts';
import { ensure } from '../platform/blobs.ts';
import { startStockfish, stockfishFiles, type EngineProcess, type StockfishVersion } from '../platform/stockfish.ts';
import { enginePrefs, gradingVersion, runningThreads } from './engine.ts';
import { smallDevice } from './device.ts';

export interface EngineAnswer {
  lines: EngineLine[];
  depth: number;
  /** Each root move's exact score by depth (§5.120), copied when the answer is taken. */
  scores: DepthScores;
}

/** A search's answer as it stands, its scores copied: the search keeps adding to its own. */
const answerOf = (a: Analysis, depth = a.depth): EngineAnswer => ({ lines: a.lines, depth, scores: new Map([...a.scores].map(([uci, byDepth]) => [uci, new Map(byDepth)])) });

interface Job {
  /** The Stockfish asked for: the device's, or the grading one (§5.319). */
  version: StockfishVersion;
  fen: string;
  lines: number;
  depth: number;
  movetime: number;
  /** Only these root moves (UCI). */
  moves?: readonly string[];
  /** When a worker took it, ms (`performance.now`). */
  startedAt?: number;
  /** Waited on now (an endgame's reply): ahead of the queue, and ahead of a search under way that isn't. */
  urgent?: boolean;
  /** Ahead of the background searches, behind the urgent ones, and no search under way is stopped for it (an endgame's judges). */
  ahead?: boolean;
  /**
   * Behind every other search, and stopped for any that comes while it runs (§5.288: a mistake's
   * position deepened while the review is read): started again after, over the warm hash.
   */
  background?: boolean;
  /** A background search's answer as it stood when it was last stopped for another. */
  partial?: EngineAnswer;
  /** Taken as it stands at this time (`performance.now`), whatever its depth (`finishStormBy`). */
  cutAt?: number;
  /** Sent to its worker. */
  searching?: boolean;
  /** Told each root move's scores by depth as they come (a retry's grade while it is checked, §5.319). */
  progress?(scores: DepthScores): void;
  resolve(a: EngineAnswer | null): void;
}

interface Lane {
  proc?: EngineProcess;
  search?: Search;
  /** The version its worker was started for, and the one that runs (the device's, when the other's files couldn't be had). */
  asked?: StockfishVersion;
  version?: StockfishVersion;
  starting?: Promise<boolean>;
  job?: Job;
  timer?: ReturnType<typeof setTimeout>;
}

const phone = smallDevice;
/** A focused lane's hash: one thread each, on a position of its own, several at once. */
const FOCUSED_HASH_MB = 64;
/**
 * The one engine's hash (§5.319). At 32 MB it is full a few seconds into a search on several threads,
 * and a check to depth 22 over the background's search of the same position took 6.9 s on average
 * for 5.1 s at 256 (18 lite, four threads). Less where the browser says the device has little memory.
 */
function hashMb(): number {
  if (phone()) return 16;
  const gb = (navigator as { deviceMemory?: number }).deviceMemory;
  return gb !== undefined && gb < 8 ? 64 : 256;
}

let lanes: Lane[] = [{}];
const queue: Job[] = [];
let failed = false;

/**
 * Engines at once in focused scoring (§5.103): one a core, less one for the page, at most 16.
 * One where the device can't tell or has two cores or fewer.
 */
export function focusedWidth(): number {
  const cores = typeof navigator === 'undefined' ? 1 : navigator.hardwareConcurrency || 1;
  return Math.max(1, Math.min(16, cores - 1));
}

/** The workers running now. */
export const stormEngineWidth = (): number => lanes.length;

/**
 * One worker on the device's threads (§5.36), or `n` single-threaded ones (§5.103): many positions
 * at once scale with the cores better than one search on many threads. The workers there now end,
 * their searches answered with nothing.
 */
export function setStormEngineWidth(n: number): void {
  if (n === lanes.length) return;
  endStormEngine();
  lanes = Array.from({ length: n }, () => ({}));
}

async function start(lane: Lane, asked: StockfishVersion): Promise<boolean> {
  // One still starting for a search since cancelled may be another version's.
  if (lane.starting) await lane.starting;
  if (lane.search && lane.asked !== asked) {
    // Another version is wanted (the storm's after a practice game, say): the worker ends, its hash with it.
    lane.proc?.terminate();
    lane.proc = undefined;
    lane.search = undefined;
  }
  if (lane.search) return true;
  if (failed) return false;
  lane.starting ??= (async () => {
    try {
      // The version asked for (the device's, §5.75, or the grading one, §5.319) on the device's
      // threads (§5.36), as the study page's engine (§5.84);
      // a focused lane is one thread of its own.
      const focused = lanes.length > 1;
      const threads = focused ? 1 : runningThreads();
      const device = enginePrefs.peek().version;
      let version = asked;
      try {
        await ensure(stockfishFiles(threads, version));
      } catch (e) {
        // Not stored and not to be had (offline): the device's own version grades.
        if (version === device) throw e;
        await ensure(stockfishFiles(threads, (version = device)));
      }
      if (!lanes.includes(lane)) return false;
      lane.asked = asked;
      lane.version = version;
      lane.search = createSearch({ send: (c) => lane.proc?.send(c), now: () => performance.now(), onUpdate: (a) => onUpdate(lane, a) });
      lane.proc = startStockfish({ line: (l) => lane.search?.receive(l), crashed: () => crash(lane) }, focused ? FOCUSED_HASH_MB : hashMb(), threads, version);
      return true;
    } catch {
      failed = true;
      return false;
    } finally {
      lane.starting = undefined;
    }
  })();
  return lane.starting;
}

function crash(lane: Lane): void {
  lane.proc?.terminate();
  lane.proc = undefined;
  lane.search = undefined;
  finish(lane, null);
  // A lane of several dies alone; the one engine takes its queue with it, as before.
  if (lanes.length === 1) for (const j of queue.splice(0)) j.resolve(null);
}

function onUpdate(lane: Lane, a: Analysis): void {
  if (!lane.job || a.fen !== lane.job.fen) return;
  if (a.done || a.noMove) finish(lane, answerOf(a));
  else lane.job.progress?.(a.scores);
}

/** A lane's search taken off it, to run again later (its partial answer kept for a background one). */
function putBack(lane: Lane, running: Job): void {
  clearTimeout(lane.timer);
  if (running.background) {
    const now = lane.search?.current();
    if (now && now.fen === running.fen && now.lines.length) {
      const a = answerOf(now, Math.min(...now.lines.map((l) => l.depth)));
      if (!running.partial || a.depth >= running.partial.depth) running.partial = a;
    }
  }
  lane.job = undefined;
  running.searching = false;
}

/** The lane's search stopped and taken at the depth it reached (§14.23); nothing when it has no line yet. */
function cut(lane: Lane, job: Job): void {
  if (lane.job !== job) return;
  const now = lane.search?.current();
  lane.search?.stop();
  finish(lane, now && now.fen === job.fen && now.lines.length ? answerOf(now) : null);
}

function finish(lane: Lane, a: EngineAnswer | null): void {
  clearTimeout(lane.timer);
  const j = lane.job;
  lane.job = undefined;
  j?.resolve(a);
  void next();
}

async function next(): Promise<void> {
  const lane = lanes.find((l) => !l.job);
  if (!lane || !queue.length) return;
  const job = queue.shift()!;
  job.startedAt = performance.now();
  lane.job = job;
  // Another free lane takes the next position while this one starts.
  void next();
  if (!(await start(lane, job.version)) || !lane.search) return finish(lane, null);
  const search = lane.search;
  const pos = positionOf(job.fen);
  if (!pos || pos.isEnd()) return finish(lane, null);
  let legal = 0;
  for (const [, dests] of pos.allDests()) legal += dests.size();
  // A search of some moves only is kept apart from the position's own (the search's cache is by key).
  const moves = job.moves?.length ? job.moves : undefined;
  if (moves) legal = Math.min(legal, moves.length);
  // A search that runs out of time is taken at the depth it reached (§14.23).
  // Sooner when its caller has a deadline (`finishStormBy`), a second at least once it starts.
  const limit = job.movetime + 4000;
  lane.timer = setTimeout(() => cut(lane, job), job.cutAt === undefined ? limit : Math.min(limit, Math.max(1000, job.cutAt - performance.now())));
  job.searching = true;
  const key = positionKeyOf(pos) + (moves ? `|${moves.join(' ')}` : '');
  search.analyse({ fen: job.fen, key, turn: pos.turn, depth: job.depth, movetime: job.movetime, lines: job.lines, legal, ...(moves ? { moves } : {}) });
}

/**
 * The search under way on `fen` as it stands, at its shallowest line's depth (lines of a MultiPV
 * search finish an iteration one by one); null when none runs there or it has no line yet.
 */
export function stormSearchSoFar(fen: string): EngineAnswer | null {
  const lane = lanes.find((l) => l.job?.fen === fen && !l.job.moves);
  const now = lane?.search?.current();
  if (!now || now.fen !== fen || !now.lines.length) return null;
  return answerOf(now, Math.min(...now.lines.map((l) => l.depth)));
}

/**
 * A background search of `fen` as it stands (§5.288): under way, at its shallowest line's depth; or
 * waiting, as it stood when last stopped for another search. Null when none is asked or it has no line.
 */
export function backgroundSoFar(fen: string): EngineAnswer | null {
  const lane = lanes.find((l) => l.job?.fen === fen && l.job.background);
  const now = lane?.search?.current();
  const running = now && now.fen === fen && now.lines.length ? answerOf(now, Math.min(...now.lines.map((l) => l.depth))) : null;
  const kept = (lane?.job ?? queue.find((j) => j.fen === fen && j.background))?.partial ?? null;
  return running && (!kept || running.depth >= kept.depth) ? running : kept;
}

/** Takes a background search of `fen` off the queue (answered with nothing), or stops it under way. */
export function dropBackground(fen: string): void {
  for (let i = queue.length - 1; i >= 0; i--) {
    const j = queue[i]!;
    if (j.fen === fen && j.background) {
      queue.splice(i, 1);
      j.resolve(j.partial ?? null);
    }
  }
  const lane = lanes.find((l) => l.job?.fen === fen && l.job.background);
  if (lane) cut(lane, lane.job!);
}

/** A search of `fen`'s `moves` nobody waits for any more: off the queue, or stopped; answered with nothing. */
export function dropSearch(fen: string, moves: readonly string[]): void {
  const mine = (j: Job | undefined): j is Job => !!j && j.fen === fen && j.moves?.join(' ') === moves.join(' ');
  for (let i = queue.length - 1; i >= 0; i--) if (mine(queue[i])) queue.splice(i, 1)[0]!.resolve(null);
  const lane = lanes.find((l) => mine(l.job));
  if (!lane) return;
  lane.search?.stop();
  finish(lane, null);
}

/** A worker's search as it stands (§5.104): what the deepening's progress shows. */
export interface LaneProgress {
  fen: string;
  /** The best line's depth so far, and the depth asked for. */
  depth: number;
  target: number;
  ms: number;
  nps?: number;
}

/** Each worker's search now, null for an idle one. */
export function stormEngineProgress(): (LaneProgress | null)[] {
  return lanes.map((l) => {
    const j = l.job;
    if (!j) return null;
    const now = l.search?.current();
    const on = now && now.fen === j.fen ? now : undefined;
    return { fen: j.fen, depth: on?.depth ?? 0, target: j.depth, ms: performance.now() - (j.startedAt ?? performance.now()), nps: on?.nps };
  });
}

/** The version grading now, or the one that will. */
export function gradedBy(): StockfishVersion {
  const lane = lanes[0];
  return lane?.version !== undefined && lane.asked === gradingVersion() ? lane.version : gradingVersion();
}

type Asked = [fen: string, lines: number, depth: number, movetime: number, moves?: readonly string[], urgent?: boolean | 'ahead' | 'background', progress?: (scores: DepthScores) => void];

/** `analyseForStorm` on the grading version (§5.319): practice, its review and the game cards. */
export const analyseForGrade = (...asked: Asked): Promise<EngineAnswer | null> => ask(gradingVersion(), ...asked);

/** Stockfish's MultiPV lines for a position, to `depth` or `movetime` ms, of `moves` only when given (`progress`: their scores as they come); null when it can't. */
export const analyseForStorm = (...asked: Asked): Promise<EngineAnswer | null> => ask(enginePrefs.peek().version, ...asked);

function ask(version: StockfishVersion, ...[fen, lines, depth, movetime, moves, urgent = false, progress]: Asked): Promise<EngineAnswer | null> {
  return new Promise((resolve) => {
    const job: Job = { version, fen, lines, depth, movetime, ...(moves?.length ? { moves } : {}), ...(urgent === true ? { urgent } : urgent === 'ahead' ? { ahead: true } : urgent === 'background' ? { background: true } : {}), ...(progress ? { progress } : {}), resolve };
    const firstBackground = () => {
      const at = queue.findIndex((j) => j.background);
      return at < 0 ? queue.length : at;
    };
    if (job.background) queue.push(job);
    else if (!urgent) queue.splice(firstBackground(), 0, job);
    else if (urgent === 'ahead') {
      const at = queue.findIndex((j) => !j.urgent && !j.ahead);
      queue.splice(at < 0 ? queue.length : at, 0, job);
    } else {
      // Behind the other urgent ones, ahead of the rest; the one worker's background search is put
      // back at the front, to start again (over its warm hash) once this one is answered.
      const at = queue.findIndex((j) => !j.urgent);
      queue.splice(at < 0 ? queue.length : at, 0, job);
      const lane = lanes.length === 1 ? lanes[0]! : undefined;
      const running = lane?.search && lane.job;
      if (running && !running.urgent && !running.background) {
        putBack(lane, running);
        queue.splice(queue.indexOf(job) + 1, 0, running);
      }
    }
    // Any search but another background one stops a background search under way: first again among them.
    if (!job.background) {
      const lane = lanes.length === 1 ? lanes[0]! : undefined;
      const running = lane?.search && lane.job;
      if (running && running.background) {
        putBack(lane, running);
        queue.splice(firstBackground(), 0, running);
      }
    }
    void next();
  });
}

/**
 * A deadline for the search of `fen`'s `lines` (a game card's judge, §5.209): running, it is taken
 * at `at` (`performance.now`) at the depth it reached, unless it ends sooner; still waiting, it gets
 * no more time than is left then, a second at least. Nothing when no such search is asked.
 */
export function finishStormBy(fen: string, lines: number, at: number): void {
  const mine = (j: Job | undefined): j is Job => !!j && j.fen === fen && j.lines === lines && !j.moves;
  const lane = lanes.find((l) => mine(l.job));
  if (lane) {
    const job = lane.job!;
    if (job.cutAt !== undefined && job.cutAt <= at) return;
    job.cutAt = at;
    // Its worker still starting: `next` sets the timer with the deadline.
    if (!job.searching) return;
    clearTimeout(lane.timer);
    lane.timer = setTimeout(() => cut(lane, job), Math.max(0, at - performance.now()));
    return;
  }
  const waiting = queue.find(mine);
  if (waiting) waiting.movetime = Math.min(waiting.movetime, Math.max(1000, at - performance.now()));
}

/** The searches running and those waiting answered with nothing; the workers stay. */
export function cancelStormEngine(): void {
  for (const j of queue.splice(0)) j.resolve(null);
  for (const lane of lanes) {
    lane.search?.stop();
    finish(lane, null);
  }
}

/**
 * Nothing more is wanted: the queue answered with nothing, the workers ended, and the next search
 * starts the one engine on the device's threads (§5.151): focused scoring's workers, one thread
 * each, aren't left for the game cards, practice or the endgames.
 */
export function endStormEngine(): void {
  for (const j of queue.splice(0)) j.resolve(null);
  for (const lane of lanes) {
    finish(lane, null);
    lane.search?.stop();
    lane.proc?.terminate();
    lane.proc = undefined;
    lane.search = undefined;
  }
  lanes = [{}];
  failed = false;
}
