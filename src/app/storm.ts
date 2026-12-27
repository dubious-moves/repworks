// The storm in the app (PLAN.md §5.42–§5.46): the repertoire's line ends and decision points,
// the gather that finds positions and keeps them on this device, and the timed storm and the
// untimed set over them. Every answer is a `storm` progress event, so what is done and the record
// follow the owner across devices (§5.41); the positions themselves stay here (D5's cache tier).
import { signal } from '@preact/signals';
import type { BackMode, Mode } from '../core/app/fsm.ts';
import { positionKeyOf } from '../core/chess/positionKey.ts';
import type { ToWorker } from '../core/explorer/service.ts';
import type { DeviceEvent } from '../core/progress/replay.ts';
import { STORM, withPlyRange, type Band, type StormConfig } from '../core/storm/config.ts';
import { engineLoss, grade, moveLoss, moverCp, nextStreak, points, settledValue, type ScoredList } from '../core/storm/grade.ts';
import { afterOf, afterScore, deepenedPosition, engineList, judges, needsDeepening, positionLineKey, storedList, withAfter, type AfterScore, type HarvestIo, type StoredPosition } from '../core/storm/harvest.ts';
import { scopeProgress, stormRecord, type ScopeProgress, type StormRecord } from '../core/storm/record.ts';
import { setHeld, setOutcome, type SetOutcome } from '../core/storm/set.ts';
import { decisions, frontiers, inScope, lineInScope, lineTail, stormLines, type DecisionPoint, type Frontier, type StormLine, type StormScope } from '../core/storm/sources.ts';
import { Chess } from 'chessops/chess';
import { makeSanAndPlay } from 'chessops/san';
import { GATHER_STOPPED, runGather, serviceIo, type Gathering, type Spent, type StormAsk, type StormReply } from '../core/storm/gather.ts';
import { drawOrder, noteRecent, stormAnswer, stormHistories, takeSpread, type StormHistory } from '../core/storm/store.ts';
import type { Verdict } from '../core/storm/verdict.ts';
import { selfBand, showable, showPress, type ShowState } from '../core/storm/show.ts';
import { continuedCard, followUps, maiaReply, rootCard, type FollowUp } from '../core/storm/after.ts';
import { gameCard } from '../core/progress/cards.ts';
import { linkOf, practiceMistakeOf, practiceMistakeSaved, stormMistakeItem } from '../core/games/saved.ts';
import { leaveOutKeys, leavesAny } from '../core/games/leaveOut.ts';
import { recordSaved, savedDeck } from './games.ts';
import type { CardRank } from '../core/progress/events.ts';
import { fenAfterUci, positionOf, uciToSan } from '../core/storm/walk.ts';
import type { Chapter } from '../core/study/model.ts';
import { positionAt } from '../core/study/tree.ts';
import type { Score } from '../core/engine/uci.ts';
import { openStormStore, type StormStore } from '../platform/stormStore.ts';
import { importShared, sharedWaiting, shareOwn, shareSoon } from './stormShare.ts';
import { onWorker, postToWorker } from './explorer.ts';
import { entryKey, open } from './mode.ts';
import { recordEvent } from './state.ts';
import { analyseForStorm, cancelStormEngine, endStormEngine, focusedWidth, setStormEngineWidth, stormSearchSoFar, type EngineAnswer } from './stormEngine.ts';
import { lineView } from './lineView.ts';
import { leaveOutAt, trainData, type TrainData } from './train.ts';
import { puzzleCardsInScope, puzzlePrefs, readyPuzzles } from './puzzles.ts';
import { keptPolicy, likelyToSearch, missingRatings, ratingModelOf, type MaiaRating } from '../core/storm/maia.ts';
import { cleanFocus, cleanLevelUp, easyAt, FOCUSES, LEVEL_DEFAULT, tooEasyAt, matchesFocus, positionTags, withLevelUp, type Focus, type LevelUp } from '../core/storm/kinds.ts';
import { maiaElo, maiaPolicies, maiaPrefs, maiaStored } from './maia.ts';
import { storedBefore } from '../core/storm/history.ts';
import type { ReadyPuzzle } from '../core/puzzles/puzzles.ts';
import { smallDevice } from './device.ts';
import { boardLink, boardLinked } from './boardLink.ts';
import { boardPrefs } from './boardPrefs.ts';
import { missingPieces, squaresOfFen } from '../core/board/read.ts';
import { verdictSpeech } from '../core/board/speech.ts';
import { verdictSoundFor, type VerdictSound } from '../core/board/verdictSound.ts';
import { verdictSound } from './sound.ts';
import { parseUciMove, standardUci } from '../core/chess/uci.ts';
import { say } from '../platform/speech.ts';
import { cleanSideChoice, onSide, type SideChoice } from '../core/chess/sideChoice.ts';
import type { Color } from 'chessops/types';

/* ------------------------------------------------------------------ settings (per device) */

export type StormSource = 'ends' | 'replies' | 'both';
export interface StormPrefs {
  minPly: number;
  maxPly: number;
  source: StormSource;
  /** Stockfish re-scores the kept positions while the storm's home is open (§5.45). */
  deepen: boolean;
  /** Maia rates the kept positions while the storm's home is open, once it is downloaded (§5.82). */
  maia: boolean;
  /** The focus a session deals (§5.100): none is the classic storm. */
  focus: Focus[];
  /** A focused session deals puzzles too, at their share (§5.125). */
  focusPuzzles: boolean;
  /** Gather keeps going until stopped (§5.102). */
  overnight: boolean;
  /** The deepening runs an engine a core, several positions at once (§5.103). */
  focused: boolean;
  /** Level up's ratings and gap (§5.118). */
  levelUp: LevelUp;
  /** The colour dealt (§5.195): the positions and puzzles the user plays with it alone. */
  side: SideChoice;
}
const PREFS_KEY = 'repworks-storm';
const DEFAULT_PREFS: StormPrefs = { minPly: STORM.minPly, maxPly: STORM.maxPly, source: 'both', deepen: !smallDevice(), maia: true, focus: [], focusPuzzles: false, overnight: false, focused: false, levelUp: LEVEL_DEFAULT, side: 'both' };

function loadPrefs(): StormPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Partial<StormPrefs>;
    return { ...DEFAULT_PREFS, ...raw, focus: cleanFocus(raw.focus), levelUp: cleanLevelUp(raw.levelUp), side: cleanSideChoice(raw.side) };
  } catch {
    return DEFAULT_PREFS;
  }
}
export const stormPrefs = signal<StormPrefs>(loadPrefs());
export function setStormPrefs(patch: Partial<StormPrefs>): void {
  stormPrefs.value = { ...stormPrefs.value, ...patch };
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(stormPrefs.value));
  } catch {
    // kept for this page only
  }
}
const config = (): StormConfig => withPlyRange(STORM, stormPrefs.value.minPly, stormPrefs.value.maxPly);
/** The config the tags are worked out with: level up's ratings and gap as set (§5.118). */
export const tagConfig = (): StormConfig => withLevelUp(STORM, stormPrefs.value.levelUp);
/** The ratings Maia is asked besides the ladder's and the user's: level up's. */
const levelElos = (): number[] => [stormPrefs.value.levelUp.from, stormPrefs.value.levelUp.to];

/* ------------------------------------------------------------------ the store on this device */

let store: StormStore | undefined;
export function stormStore(): StormStore {
  return (store ??= openStormStore());
}

/* ------------------------------------------------------------------ the worker's answers */

let nextId = 1;
const waiting = new Map<number, (m: StormReply) => void>();
let listening = false;
function ask(m: StormAsk): Promise<StormReply> {
  if (!listening) {
    listening = true;
    onWorker((r) => {
      if (r.type !== 'stormGames' && r.type !== 'gamePgns' && r.type !== 'scores') return;
      const w = waiting.get(r.id);
      waiting.delete(r.id);
      w?.(r);
    });
  }
  const id = nextId++;
  return new Promise((resolve) => {
    waiting.set(id, resolve);
    postToWorker({ ...m, id } as ToWorker);
  });
}
/** The worker's explorer, game exports and ChessDB, as the gathers ask them (the repertoire endgames' too, §5.149). */
export const stormRequest = ask;

/** The gather's requests (core's `serviceIo`) over the explorer worker and this device's Stockfish. */
const harvestIo = (count: (k: keyof Spent) => void, guard: <T>(p: Promise<T>) => Promise<T>, until?: string, strict = false): HarvestIo =>
  serviceIo(ask, analyseForStorm, count, guard, STORM, Math.random, until, strict);

/* ------------------------------------------------------------------ the scope and its sources */

export interface StormWhere {
  sid?: string;
  cid?: string;
  at?: string[];
  /** A checklist line's storm (§5.272): with `sid`, the study side's lines through the position `line` (UCI from the start) ends in. */
  branch?: { side: Color; line: string[] };
}

export interface StormScopeData {
  /** The address's scope, as a key: a session belongs to the scope it was started in. */
  key: string;
  /** The storm's own address, where the analysis board comes back to. */
  route: BackMode;
  scope: StormScope;
  title: string;
  lines: StormLine[];
  frontiers: Frontier[];
  decisions: DecisionPoint[];
  cont: ReturnType<typeof frontiers>['cont'];
  /** Some repertoire lines are paused (§5.70): left out of `lines`, and of the stored positions. */
  paused?: true;
}

/** What `scopeData` computes from the repertoire alone, whatever the scope: kept for the data it read. */
interface ScopeBase {
  lines: StormLine[];
  pausedKeys: Set<string>;
  frontiers: ReturnType<typeof frontiers>;
  decisions: ReturnType<typeof decisions>;
}
const scopeBases = new WeakMap<TrainData, ScopeBase>();
function scopeBase(data: TrainData): ScopeBase {
  let b = scopeBases.get(data);
  if (!b) {
    const chapters: { sid: string; chapter: Chapter }[] = [];
    for (const [k, chapter] of data.chapters) chapters.push({ sid: k.split('/')[0]!, chapter });
    // Paused lines (§5.70) are not being learned, so the storm leaves them out.
    const pausedKeys = new Set(data.index.lines.filter((l) => l.paused).map((l) => `${l.sid}/${l.cid}/${l.path.join(' ')}`));
    const lines = stormLines(chapters).filter((l) => !pausedKeys.has(`${l.sid}/${l.cid}/${l.path.join(' ')}`));
    scopeBases.set(data, (b = { lines, pausedKeys, frontiers: frontiers(lines, config()), decisions: decisions(lines) }));
  }
  return b;
}

export function scopeData(data: TrainData, where: StormWhere): StormScopeData | string {
  const { lines, pausedKeys, frontiers: f, decisions: d } = scopeBase(data);
  let scope: StormScope = { kind: 'all' };
  let title = 'Whole repertoire';
  if (where.sid && where.branch) {
    // A checklist line (§5.272): the lines of the study's chapters of that side through the position its moves end in.
    const pos = Chess.default();
    const sans: string[] = [];
    for (const uci of where.branch.line) {
      const move = parseUciMove(pos, uci);
      if (!move) return 'That checklist line isn’t playable.';
      sans.push(makeSanAndPlay(pos, move));
    }
    const key = positionKeyOf(pos);
    // Its left-out moves (§5.285): the lines through one of them below its end are not its.
    const leaveOut = leaveOutKeys(leaveOutAt(data, where.sid, where.branch.side, key));
    scope = { kind: 'position', key, sid: where.sid, side: where.branch.side, ...(leavesAny(leaveOut) ? { leaveOut } : {}) };
    title = `From ${sans.length ? lineTail(sans, 6) : 'the start'}`;
  } else if (where.sid && where.cid && where.at) {
    const ch = data.chapters.get(`${where.sid}/${where.cid}`);
    const pos = ch && positionAt(ch, where.at);
    if (!pos) return 'That move isn’t in a repertoire chapter.';
    scope = { kind: 'position', key: positionKeyOf(pos) };
    title = `From ${where.at.length ? where.at.join(' ') : 'the start'}`;
  } else if (where.sid && where.cid) {
    scope = { kind: 'chapter', sid: where.sid, cid: where.cid };
    const ch = data.chapters.get(`${where.sid}/${where.cid}`);
    title = ch ? (ch.headers.find(([k]) => k === 'ChapterName')?.[1] ?? where.cid) : where.cid;
  } else if (where.sid) {
    scope = { kind: 'study', sid: where.sid };
    title = data.studyNames.get(where.sid) ?? where.sid;
  }
  const route: BackMode = where.sid && where.branch ? { name: 'checklistStorm', sid: where.sid, side: where.branch.side, line: [...where.branch.line] } : { name: 'storm', ...(where.sid ? { sid: where.sid } : {}), ...(where.sid && where.cid ? { cid: where.cid } : {}), ...(where.sid && where.cid && where.at ? { at: where.at } : {}) };
  const out: StormScopeData = { key: JSON.stringify(where), route, scope, title, lines, frontiers: inScope(f.frontiers, lines, scope), decisions: inScope(d.points, lines, scope), cont: f.cont };
  if (pausedKeys.size > 0) out.paused = true;
  return out;
}

/** Stored positions whose lines are in the scope (a position's: the lines through it). */
export function storedInScope(positions: readonly StoredPosition[], s: StormScopeData): StoredPosition[] {
  if (s.scope.kind === 'all' && !s.paused) return positions.slice();
  const keep = new Set(s.lines.filter((l) => lineInScope(l, s.scope)).map((l) => `${l.sid}/${l.cid}/${l.path.join(' ')}`));
  return positions.filter((p) => p.lines.some((r) => keep.has(`${r.sid}/${r.cid}/${r.path.join(' ')}`)));
}

const histories = (data: TrainData): Map<string, StormHistory> => stormHistories(data.states.keys(), data.eventsOf, Date.now(), STORM);

export function recordOf(data: TrainData): StormRecord {
  const events: DeviceEvent[] = [];
  for (const card of data.states.keys()) if (card.startsWith('s|') || card.startsWith('z|')) events.push(...data.eventsOf(card));
  return stormRecord(events);
}

/* ------------------------------------------------------------------ the home's counts */

export interface StormHome {
  stored: number;
  done: number;
  ready: number;
  /** Scored by Stockfish to the standard (§5.45). */
  deep: number;
  /** The line ends the ready positions come from (the spread deals one per line end first, §30). */
  lines: number;
  /** Maia (§5.82): whether its files are on this device; the ready positions rated at every rating
   *  wanted; the user's rating, `elo`. */
  maiaHere: boolean;
  rated: number;
  elo: number;
  /** The ready positions with each tag (§5.100), and those the focus chosen deals. */
  tags: Record<Focus, number>;
  matching: number;
  /** The positions the focus deals, by the user's colour, whatever colour is chosen (§5.195); `tags`,
   *  `matching` and `showable` count the colour chosen's alone. */
  bySide: Record<Color, number>;
  /** Kept positions gathered on other devices (§5.102). */
  shared: number;
  /** Ready positions too easy to deal (§5.105): Maia at the user's rating finds a great move almost always. */
  tooEasy: number;
  /** Of `matching`, those show and grade deals (§5.152): their list may judge, so it can be shown. */
  showable: number;
  /** The positions after Maia's likely moves still to search (§5.161), in positions whose lists judge. */
  likely: number;
}
export const stormHome = signal<StormHome | undefined>(undefined);

/** Counts up when other devices' positions were merged in: what was counted before is out of date. */
export const sharedTaken = signal(0);

/**
 * The other devices' positions that came with the last pull merged in, then the home refreshed
 * (§5.102): on opening the storm's page and after every sync that changed the data.
 */
export async function refreshShared(s: StormScopeData): Promise<void> {
  try {
    const { added, updated } = await importShared(stormStore());
    if (!added && !updated) return;
    sharedTaken.value++;
    await refreshHome(s);
  } catch (e) {
    console.error('the shared storm positions could not be read', e);
  }
}

export async function refreshHome(s: StormScopeData): Promise<void> {
  const h = await homeOf(s);
  if (h) stormHome.value = h;
}

/** A checklist line's storm, counted (§5.272): the home's counts of its scope and how its positions have been answered. */
export interface LineStorm {
  home: StormHome;
  progress: ScopeProgress;
  /** Its puzzles (§5.274): how they have been answered, and how many are ready to deal of the colour chosen. */
  puzzles: ScopeProgress;
  puzzlesReady: number;
}

/** The last week, in ms: what a checklist line's progress shows apart from all. */
export const LINE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** `s`'s counts and progress, from the positions kept now and the log; undefined until the repertoire is read. */
export async function lineStorm(s: StormScopeData): Promise<LineStorm | undefined> {
  const data = trainData.value;
  if (!data) return undefined;
  const home = await homeOf(s);
  if (!home) return undefined;
  const cards = storedInScope(await stormStore().positions(), s).map((p) => p.card);
  const now = Date.now();
  return {
    home,
    progress: scopeProgress(cards, data.eventsOf, now, STORM, LINE_WEEK_MS),
    puzzles: scopeProgress(await puzzleCardsInScope(s), data.eventsOf, now, STORM, LINE_WEEK_MS, 'puzzles'),
    puzzlesReady: (await readyPuzzles(s)).filter((p) => onSide(stormPrefs.value.side, p.solver)).length,
  };
}

/**
 * Leaving a page that gathered or scored on its own (the checklist's storm sections): the gather
 * stops, the scoring stops, the engine ends, and the positions kept are shared.
 */
export function leaveGather(): void {
  void shareOwn(stormStore());
  stopGathering();
  stopDeepening();
  stopMaiaRating();
  endStormEngine();
}

/** The positions Start deals over the whole repertoire, for the home (§5.158); undefined until counted. */
export const stormReadyAll = signal<number | undefined>(undefined);
/** None ready on this device, but other devices' positions to read (§5.329): the storm's page reads them, a few seconds on a phone. */
export const stormSharedWaits = signal(false);
const wholeScope = new WeakMap<TrainData, StormScopeData | string>();
export async function refreshStormReady(): Promise<void> {
  const data = trainData.peek();
  if (!data) return;
  let s = wholeScope.get(data);
  if (!s) wholeScope.set(data, (s = scopeData(data, {})));
  if (typeof s === 'string') return;
  try {
    const h = histories(data);
    const ready = storedInScope(await stormStore().positions(), s).filter((p) => !h.get(p.card)?.done);
    stormSharedWaits.value = ready.length === 0 && (await sharedWaiting(stormStore()));
    const { focus, side } = stormPrefs.value;
    const elo = maiaElo.peek();
    stormReadyAll.value = ready.filter((p) => dealable(p, focus, elo, side)).length;
  } catch (e) {
    console.error('the storm positions could not be counted', e);
  }
}

const NO_TAGS: ReadonlySet<Focus> = new Set();
/** Whether a position is dealt for a focus and a colour, at a rating. Its tags (most of the cost over thousands, §5.331) are worked out only when a focus asks for them. */
const dealable = (p: StoredPosition, focus: readonly Focus[], elo: number, side: SideChoice): boolean =>
  onSide(side, p.side) && matchesFocus(focus.length ? positionTags(p, storedList(p), elo, tagConfig()) : NO_TAGS, p.kind, focus) && !tooEasyAt(p.maia, elo, storedList(p), STORM);

async function homeOf(s: StormScopeData): Promise<StormHome | undefined> {
  const data = trainData.value;
  if (!data) return undefined;
  const all = storedInScope(await stormStore().positions(), s);
  const h = histories(data);
  const done = all.filter((p) => h.get(p.card)?.done).length;
  const deep = all.filter((p) => !needsDeepening(p, deepenTarget())).length;
  const ready = all.filter((p) => !h.get(p.card)?.done);
  const lines = new Set(ready.map(positionLineKey).filter(Boolean)).size;
  const elo = maiaElo.peek();
  const rated = ready.filter((p) => !missingRatings(p.maia, elo, levelElos(), ratedBy()).length).length;
  const tc = tagConfig();
  const tags = Object.fromEntries(FOCUSES.map((f) => [f, 0])) as Record<Focus, number>;
  const focus = stormPrefs.value.focus;
  const side = stormPrefs.value.side;
  const bySide = { white: 0, black: 0 };
  let matching = 0;
  let tooEasy = 0;
  let canShow = 0;
  let likely = 0;
  for (const p of ready) {
    if (judges(p, STORM)) likely += likelyToSearch(p.maia, [elo], storedList(p), (p.after ?? []).map((a) => a.u), STORM.prepMaiaMin, STORM).length;
    if (tooEasyAt(p.maia, elo, storedList(p), STORM)) {
      tooEasy++;
      continue;
    }
    const t = positionTags(p, storedList(p), elo, tc);
    const matches = matchesFocus(t, p.kind, focus);
    if (matches) bySide[p.side]++;
    if (!onSide(side, p.side)) continue;
    for (const f of t) tags[f]++;
    if (matches) {
      matching++;
      if (showable(storedList(p), STORM)) canShow++;
    }
  }
  const maiaHere = await maiaStored().catch(() => false);
  const shared = all.filter((p) => p.from).length;
  return { stored: all.length, done, ready: ready.length, deep, lines, maiaHere, rated, elo, tags, matching, bySide, shared, tooEasy, showable: canShow, likely };
}

/* ------------------------------------------------------------------ the gather (§5.42) */

export type { Gathering, Overnight } from '../core/storm/gather.ts';
export const gathering = signal<Gathering | undefined>(undefined);
/** The scope (`StormScopeData.key`) the gather in `gathering` is for: the checklist shows a gather under its own line only (§5.272). */
export const gatheringKey = signal<string | undefined>(undefined);
let stopGather = false;
let stopNow: (() => void) | undefined;

/** The cards answered well lately. */
const doneCards = (): Set<string> => {
  const data = trainData.value;
  if (!data) return new Set();
  return new Set([...histories(data)].filter(([, h]) => h.done).map(([card]) => card));
};

/**
 * Walks the scope's line ends (and replies) until stopped or done, storing what passes: core's
 * gather (core/storm/gather.ts, §5.155) over the explorer worker, this device's Stockfish and its
 * store. Overnight (§5.102) it goes on: Stockfish re-scores what came in for as long as the pass
 * took (focused: all of it, §5.105), then the line ends are walked again over older games; the
 * positions are written out to the data repo after every pass and at the end.
 */
export async function gather(s: StormScopeData, overnight = false): Promise<void> {
  if (gathering.value?.running) return;
  stopDeepening();
  stopGather = false;
  gatheringKey.value = s.key;
  // Stop gives up the request under way: the walk it was part of is left out, nothing waits on it.
  const stopped = new Promise<never>((_, reject) => (stopNow = () => reject(GATHER_STOPPED)));
  stopped.catch(() => undefined);
  const guard = <T>(p: Promise<T>) => Promise.race([p, stopped]);
  // The counts as requests go out, at most four times a second, the last always shown.
  let later: ReturnType<typeof setTimeout> | undefined;
  try {
    await runGather(s, { source: stormPrefs.value.source, overnight, config: config() }, {
      io: (count, until, strict) => harvestIo(count, guard, until, strict),
      positions: () => stormStore().positions(),
      add: (fresh) => stormStore().addPositions(fresh),
      done: doneCards,
      // Focused (§5.105): every position scored before the next pass; else for as long as the pass took.
      score: (passMs) => deepen(s, { gather: true, ...(passMs === undefined || stormPrefs.value.focused ? {} : { untilMs: Date.now() + Math.max(STORM.deepenMs, passMs) }) }),
      share: () => shareOwn(stormStore()),
      show: (g) => (gathering.value = g),
      counted: (current) => {
        later ??= setTimeout(() => {
          later = undefined;
          const g = current();
          if (g.running) gathering.value = g;
        }, 250);
      },
      refresh: () => refreshHome(s),
      stopped: () => stopGather,
      wait: (ms) => guard(new Promise<void>((resolve) => setTimeout(resolve, ms))),
      now: () => Date.now(),
      rnd: Math.random,
    });
  } finally {
    stopNow = undefined;
  }
}

export function stopGathering(): void {
  stopGather = true;
  if (!stopNow) return;
  stopNow();
  // Stockfish's search for the gather stops too (nothing else uses it while a gather runs).
  cancelStormEngine();
}

/**
 * Clears the gathered positions of the scope from this device (all of them for the whole
 * repertoire), and so from the files it shares (§5.102); other devices keep their copies. The
 * answers stay: they are progress events, and the record is made of them. Returns how many were
 * removed.
 */
export async function clearGathered(s: StormScopeData): Promise<number> {
  if (gathering.value?.running) return 0;
  stopDeepening();
  stopMaiaRating();
  const store = stormStore();
  const all = await store.positions();
  const gone = storedInScope(all, s);
  // Noted before they go, so that nothing written meanwhile takes one back from this device's files (§5.331);
  // and another device's copy of one is not merged back in, unless that device gathers it again (§5.102).
  await store.noteCleared(gone.map((p) => p.card), Date.now());
  if (gone.length === all.length) await store.clearPositions();
  else await store.removePositions(gone.map((p) => p.card));
  gathering.value = undefined;
  await refreshHome(s);
  await shareOwn(store);
  return gone.length;
}

/* ------------------------------------------------------------------ the deepened standard (§5.45) */

export const deepening = signal(false);
let deepenRun = 0;

/** A position the deepening searched (§5.104): how deep, how long, and whether its list was kept. */
export interface DeepenDone {
  card: string;
  label: string;
  depth: number;
  target: number;
  ms: number;
  /** 'kept', 'no answer', or why the list wasn't kept. */
  result: string;
}

/** Why a search's list wasn't kept (`deepenedPosition`'s reasons), in a few words. */
function notKept(p: StoredPosition, depth: number, lines: number): string {
  if (depth < STORM.judgeDepth) return `not kept: below depth ${STORM.judgeDepth}`;
  if (p.src === 'sf' && depth <= p.depth) return `not kept: no deeper than the ${p.depth} it has`;
  return lines ? 'not kept: too few moves' : 'not kept: no move';
}
/** The deepening's run as it goes (§5.104), kept after it ends until the next starts. */
export interface DeepenStats {
  /** The lists (MultiPV 12), or the positions after Maia's likely moves (§5.161). */
  what: 'lists' | 'likely';
  /** Positions to search when the run started, and those searched since. */
  total: number;
  done: number;
  kept: number;
  /** Stopped by the time limit before the target depth. */
  short: number;
  failed: number;
  width: number;
  startedAt: number;
  /** The latest first, at most `RECENT_DONE`. */
  recent: DeepenDone[];
  /** The positions being searched now, by FEN: their labels, for each engine's row. */
  active: Map<string, string>;
}
export const deepenStats = signal<DeepenStats | null>(null);
const RECENT_DONE = 12;

/** A stored position in a few words: its first line's name and the plies past its end. */
export function positionLabel(p: StoredPosition): string {
  return `${p.names[0] ?? 'a line'}${p.ply ? `, ${p.ply} ${p.ply === 1 ? 'ply' : 'plies'} on` : ''}`;
}

const phone = smallDevice;
/** The depth the deepening and the look-ahead aim for on this device (§5.84). */
export const deepenTarget = (): number => (phone() ? STORM.deepenDepth.mobile : STORM.deepenDepth.desktop);

/** The positions that can't judge a move yet first (ChessDB's, the walk's), then those short of the target. */
const byNeed = (ps: StoredPosition[]): StoredPosition[] => [...ps.filter((p) => !judges(p, STORM)), ...ps.filter((p) => judges(p, STORM))];

/**
 * While the storm's home is open and nothing else runs, Stockfish re-scores the scope's kept
 * positions (MultiPV 12 at the device's target depth, §23, §5.84; focused, several at once,
 * §5.103), the positions not yet done
 * first, those whose list can't judge a move before those only short of the target. Stops when a
 * session or a gather starts, or the screen is left (`stopDeepening`). Within an overnight gather
 * (`gather`, §5.102) it runs whatever the setting, until `untilMs` or the gather is stopped.
 */
export async function deepen(s: StormScopeData, o: { gather?: boolean; untilMs?: number } = {}): Promise<void> {
  if (deepening.value || (!o.gather && !stormPrefs.value.deepen)) return;
  const run = ++deepenRun;
  deepening.value = true;
  // Stopped: a search under way is answered with nothing. Out of time (an overnight pass's
  // share): no new search starts, but one that finishes is kept.
  const stopped = () =>
    run !== deepenRun ||
    (o.gather ? stopGather : !!gathering.value?.running || !stormPrefs.value.deepen) ||
    (!!stormSession.value && stormSession.value.phase !== 'done');
  const busy = () => stopped() || (o.untilMs !== undefined && Date.now() > o.untilMs);
  try {
    const data = trainData.value;
    const h = data ? histories(data) : new Map<string, StormHistory>();
    // At random: the deepened are dealt first among equals (§23.8), so a pass taken in the store's
    // order would put one corner of the repertoire at the front of every session.
    const todo = storedInScope(await stormStore().positions(), s).filter((p) => needsDeepening(p, deepenTarget()) && !h.get(p.card)?.done);
    for (let i = todo.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [todo[i], todo[j]] = [todo[j]!, todo[i]!];
    }
    const order = byNeed(todo);
    // Focused (§5.103): as many positions at once as there are engines, each taken in turn.
    const width = stormPrefs.value.focused ? focusedWidth() : 1;
    setStormEngineWidth(width);
    const target = deepenTarget();
    deepenStats.value = { what: 'lists', total: order.length, done: 0, kept: 0, short: 0, failed: 0, width, startedAt: Date.now(), recent: [], active: new Map() };
    console.info(`[storm deepen] ${order.length} positions to depth ${target}, MultiPV ${STORM.deepenMultipv}, ${width} at once, ${STORM.deepenMs / 1000} s each at most`);
    const one = async (): Promise<void> => {
      for (let p = order.shift(); p; p = order.shift()) {
        if (busy()) return;
        const t0 = Date.now();
        deepenStats.value?.active.set(p.fen, positionLabel(p));
        const a = await analyseForStorm(p.fen, STORM.deepenMultipv, target, STORM.deepenMs);
        if (stopped()) return;
        const pos = positionOf(p.fen);
        const d = pos && a ? deepenedPosition(p, engineList(a.lines, pos.turn, a.depth, STORM, a.scores), STORM) : null;
        const done: DeepenDone = { card: p.card, label: positionLabel(p), depth: a?.depth ?? 0, target, ms: Date.now() - t0, result: !a ? 'no answer' : d ? 'kept' : notKept(p, a.depth, a.lines.length) };
        const st = deepenStats.value;
        st?.active.delete(p.fen);
        if (st && run === deepenRun) {
          deepenStats.value = {
            ...st,
            done: st.done + 1,
            kept: st.kept + (d ? 1 : 0),
            short: st.short + (a && a.depth < target ? 1 : 0),
            failed: st.failed + (a ? 0 : 1),
            recent: [done, ...st.recent].slice(0, RECENT_DONE),
          };
        }
        console.info(`[storm deepen] ${done.label}: depth ${done.depth} of ${target} in ${(done.ms / 1000).toFixed(1)} s, ${done.result} (${p.fen})`);
        if (d) {
          await stormStore().updatePosition(d.card, (cur) => ({ ...cur, scored: d.scored, src: d.src, depth: d.depth }));
          if (!p.from) shareSoon(stormStore());
          await refreshHome(s);
        }
      }
    };
    await Promise.all(Array.from({ length: width }, one));
    if (busy()) return;
    await deepenLikely(s, h, width, busy, stopped);
  } finally {
    if (run === deepenRun) deepening.value = false;
  }
}

/**
 * The deepening's second part (§5.161): once the lists are done, the positions after the moves
 * Maia at the user's rating plays 20% of the time or more that a list leaves out, each searched
 * as the grade would search it (MultiPV 1 to depth 20) and kept with the position, so such a move
 * is graded at once in a later session, on any device once shared. The positions whose lists may
 * judge, at random; one search each, those kept already left out.
 */
async function deepenLikely(s: StormScopeData, h: Map<string, StormHistory>, width: number, busy: () => boolean, stopped: () => boolean): Promise<void> {
  const elo = maiaElo.peek();
  const jobs: { p: StoredPosition; uci: string; fen: string }[] = [];
  for (const p of storedInScope(await stormStore().positions(), s)) {
    if (!judges(p, STORM) || h.get(p.card)?.done) continue;
    for (const uci of likelyToSearch(p.maia, [elo], storedList(p), (p.after ?? []).map((a) => a.u), STORM.prepMaiaMin, STORM)) {
      const fen = fenAfterUci(p.fen, uci);
      if (fen) jobs.push({ p, uci, fen });
    }
  }
  if (!jobs.length) return;
  for (let i = jobs.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [jobs[i], jobs[j]] = [jobs[j]!, jobs[i]!];
  }
  const depth = engineDepth();
  deepenStats.value = { what: 'likely', total: jobs.length, done: 0, kept: 0, short: 0, failed: 0, width, startedAt: Date.now(), recent: [], active: new Map() };
  console.info(`[storm deepen] ${jobs.length} positions after Maia's likely moves to depth ${depth}, MultiPV 1, ${width} at once`);
  const one = async (): Promise<void> => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      if (busy()) return;
      const t0 = Date.now();
      const pos = positionOf(job.p.fen)!;
      const label = `${positionLabel(job.p)} after ${uciToSan(pos, job.uci)}`;
      deepenStats.value?.active.set(job.fen, label);
      const a = await afterSearch(job.fen, job.uci, STORM.deepenMs);
      if (stopped()) return;
      const kept = a ? await keepAfter(job.p.card, a) : false;
      const done: DeepenDone = { card: `${job.p.card}|${job.uci}`, label, depth: a?.d ?? 0, target: depth, ms: Date.now() - t0, result: !a ? 'no answer' : kept ? 'kept' : a.d < STORM.judgeDepth ? `not kept: below depth ${STORM.judgeDepth}` : 'not kept' };
      const st = deepenStats.value;
      st?.active.delete(job.fen);
      if (st && st.what === 'likely') {
        deepenStats.value = { ...st, done: st.done + 1, kept: st.kept + (kept ? 1 : 0), short: st.short + (a && a.d < depth ? 1 : 0), failed: st.failed + (a ? 0 : 1), recent: [done, ...st.recent].slice(0, RECENT_DONE) };
      }
      console.info(`[storm deepen] ${label}: depth ${done.depth} of ${depth} in ${(done.ms / 1000).toFixed(1)} s, ${done.result} (${job.fen})`);
      if (kept && !job.p.from) shareSoon(stormStore());
    }
  };
  await Promise.all(Array.from({ length: width }, one));
}

/** One search of the position after `uci` as the grade's (§5.157, §5.161), as kept with the position. */
async function afterSearch(childFen: string, uci: string, ms: number = STORM.enginePhaseMs): Promise<AfterScore | null> {
  return afterOf(childFen, uci, await analyseForStorm(childFen, 1, engineDepth(), ms), STORM);
}

/** A search after a move kept with its position (§5.161), and in the session's cards; whether it was. */
async function keepAfter(card: string, a: AfterScore): Promise<boolean> {
  let kept: StoredPosition | null = null;
  await stormStore().updatePosition(card, (cur) => (kept = withAfter(cur, a, STORM)) ?? cur);
  if (kept) swapIn(kept, true);
  return !!kept;
}

export function stopDeepening(): void {
  deepenRun++;
  if (deepening.value) cancelStormEngine();
  deepening.value = false;
}

/* ------------------------------------------------------------------ Maia's ratings (§5.82) */

export const maiaRating = signal(false);
let maiaRun = 0;

/**
 * While the storm's home is open, Maia's policy for the scope's kept positions not done, at the
 * ladder's ratings, the user's and level up's (core/storm/maia.ts), kept with each position: the difficulty
 * and the unintuitive storm come from it. Runs beside a gather and the deepening (Maia's worker is
 * a thread of its own), never during a session; only once Maia is downloaded. A position takes
 * about a second (one batch), against a minute for Stockfish's deepening.
 */
export async function rateWithMaia(s: StormScopeData): Promise<void> {
  if (maiaRating.value || !stormPrefs.value.maia) return;
  const run = ++maiaRun;
  maiaRating.value = true;
  const busy = () => run !== maiaRun || (!!stormSession.value && stormSession.value.phase !== 'done') || !stormPrefs.value.maia;
  let shown = Date.now();
  try {
    if (!(await maiaStored().catch(() => false))) return;
    const data = trainData.value;
    const h = data ? histories(data) : new Map<string, StormHistory>();
    const elo = maiaElo.peek();
    // The model that rates them (§5.191): ratings the first model made are made again by the 23M.
    const by = ratedBy();
    const todo = storedInScope(await stormStore().positions(), s).filter((p) => missingRatings(p.maia, elo, levelElos(), ratedBy()).length && !h.get(p.card)?.done);
    for (const p of todo) {
      if (busy()) return;
      const elos = missingRatings(p.maia, elo, levelElos(), by);
      const policies = await maiaPolicies(p.fen, elos, beforeStored(p));
      // Maia couldn't answer (stopped, or failed): tried again on the next visit.
      if (!policies) return;
      const fresh: MaiaRating[] = elos.map((e, i) => keptPolicy(e, policies[i]!, by));
      await stormStore().updatePosition(p.card, (cur) => ({ ...cur, maia: [...(cur.maia ?? []).filter((r) => !elos.includes(r.elo)), ...fresh].sort((a, b) => a.elo - b.elo) }));
      if (!p.from) shareSoon(stormStore());
      if (Date.now() - shown > 2000) {
        shown = Date.now();
        await refreshHome(s);
      }
    }
  } finally {
    if (run === maiaRun) maiaRating.value = false;
    await refreshHome(s);
  }
}

export function stopMaiaRating(): void {
  maiaRun++;
  maiaRating.value = false;
}

/** Sets level up (§5.118): the home re-counted, and Maia started again for a rating the positions lack. */
export function setLevelUp(s: StormScopeData, l: LevelUp): void {
  setStormPrefs({ levelUp: cleanLevelUp(l) });
  void refreshHome(s);
  if (maiaRating.value) stopMaiaRating();
  if (!stormSession.value || stormSession.value.phase === 'done') void rateWithMaia(s);
}

/* ------------------------------------------------------------------ a set's look-ahead (§5.81) */

let lookRun = 0;
let lookBusy = false;
/** The card the look-ahead is searching, if any. */
let lookCard: StoredPosition | undefined;
/** The position after a likely move the look-ahead is searching (§5.157), if any: its FEN. */
let lookChild: string | undefined;
/** The cards searched this session, deepened or not: one try each. */
const lookTried = new Set<string>();
/** The positions after likely moves tried this session (§5.157), by FEN: one try each. */
const childTried = new Set<string>();

/** The positions after the card's likely moves outside its list still to search (§5.157), those kept with it left out (§5.161). */
function childrenToSearch(card: StoredPosition, elo: number): { card: StoredPosition; uci: string; fen: string }[] {
  return likelyToSearch(card.maia, [elo], storedList(card), (card.after ?? []).filter((a) => a.d >= STORM.judgeDepth).map((a) => a.u), STORM.prepMaiaMin, STORM)
    .map((uci) => ({ card, uci, fen: fenAfterUci(card.fen, uci) ?? '' }))
    .filter((c) => !!c.fen && !childTried.has(c.fen));
}

/**
 * While a session waits for a move, Stockfish deepens its cards still below the device's target
 * (MultiPV 12 at depth 24, 22 on a phone, §23, §5.84), the one on the board first, then those
 * still to come: a move on a deepened card is graded at once from its list. Once a card's list
 * judges, the positions after the moves Maia at the user's rating plays often that the list leaves
 * out are searched too, as the grade would (§5.157), so those moves are graded at once as well:
 * the card on the board's before the deepening of the cards to come. A move stops it
 * (`pauseLookAhead`), its search kept when it has reached a depth that may judge
 * (`keepSearchSoFar`), or left to finish when it is of the position after that very move; the
 * next deal, or the verdict, starts it again. A timed storm's queue is drawn as it goes, so there
 * it is mostly the card on the board.
 */
async function lookAhead(): Promise<void> {
  const s = stormSession.value;
  if (!s || s.phase === 'done' || lookBusy) return;
  const run = ++lookRun;
  lookBusy = true;
  try {
    for (;;) {
      const now = stormSession.value;
      if (run !== lookRun || !now || now.phase === 'done') return;
      const item = now.item && !now.item.puzzle ? now.item : undefined;
      // Show and grade deals only positions that judge already (§5.152): none to deepen, and a list
      // deepened under the user's eyes would move the arrows. A likely move's search moves nothing.
      const deepens = now.mode !== 'show';
      const unanswered = item && !item.answer ? [item.card] : [];
      const toCome = [...queue, ...secondPass.map((i) => i.card)];
      const deepen = (cs: StoredPosition[]) => (deepens ? cs.find((c) => needsDeepening(c, deepenTarget()) && !lookTried.has(c.card)) : undefined);
      const child = (cs: StoredPosition[]) => cs.flatMap((c) => childrenToSearch(c, now.elo))[0];
      // A held card is tried again: its likely moves still matter.
      const onBoard = item && (!item.answer || now.phase === 'held') ? [item.card] : [];
      // The card on the board deepened, then its likely moves; then the cards to come, the same way.
      const job = [() => deepen(unanswered), () => child(onBoard), () => deepen(toCome), () => child(toCome)].reduce<StoredPosition | ReturnType<typeof childrenToSearch>[number] | undefined>((got, f) => got ?? f(), undefined);
      if (!job) return;
      if (!('key' in job)) {
        childTried.add(job.fen);
        lookChild = job.fen;
        const a = await afterSearch(job.fen, job.uci);
        lookChild = undefined;
        // Stopped by another move: tried again later (finished, the engine's cache answers it).
        if (run !== lookRun) {
          childTried.delete(job.fen);
          continue;
        }
        // Kept with the position (§5.161): graded at once in later sessions too.
        if (a) await keepAfter(job.card.card, a);
        continue;
      }
      const p = job;
      lookTried.add(p.card);
      lookCard = p;
      const a = await analyseForStorm(p.fen, STORM.deepenMultipv, deepenTarget(), STORM.deepenMs);
      lookCard = undefined;
      if (run !== lookRun) {
        // Stopped by a move: tried again later.
        lookTried.delete(p.card);
        return;
      }
      const pos = positionOf(p.fen);
      const d = pos && a ? deepenedPosition(p, engineList(a.lines, pos.turn, a.depth, STORM, a.scores), STORM) : null;
      if (d) {
        swapIn(d);
        await stormStore().updatePosition(d.card, (cur) => ({ ...cur, scored: d.scored, src: d.src, depth: d.depth }));
      }
    }
  } finally {
    if (run === lookRun) lookBusy = false;
  }
}

/**
 * The look-ahead stopped, its search with it; but a search of the position `keep` (the one after
 * the move just played, §5.157) is left to finish, for the grade to take up.
 */
function pauseLookAhead(keep?: string): void {
  if (!lookBusy) return;
  lookRun++;
  lookBusy = false;
  lookCard = undefined;
  const kept = !!keep && lookChild === keep;
  lookChild = undefined;
  if (!kept) cancelStormEngine();
}

/**
 * The look-ahead's search of `card`, stopped by a move on it, kept when it has reached a depth that
 * may judge (§5.84): stored and swapped in as a finished one would be. The card to grade, deepened
 * or as it was.
 */
async function keepSearchSoFar(card: StoredPosition): Promise<StoredPosition> {
  if (!lookBusy || lookCard?.card !== card.card) return card;
  const a = stormSearchSoFar(card.fen);
  const pos = positionOf(card.fen);
  const d = pos && a ? deepenedPosition(card, engineList(a.lines, pos.turn, a.depth, STORM, a.scores), STORM) : null;
  if (!d) return card;
  swapIn(d);
  await stormStore().updatePosition(d.card, (cur) => ({ ...cur, scored: d.scored, src: d.src, depth: d.depth }));
  return d;
}

/**
 * A deepened card in place of the one dealt, wherever the session holds it (cards match by id).
 * `afterOnly`: only its searches after moves changed (§5.161), so the card on the board takes it
 * even once answered (a held card tried again), its list being the same.
 */
function swapIn(d: StoredPosition, afterOnly = false): void {
  queue = queue.map((c) => (c.card === d.card ? d : c));
  secondPass = secondPass.map((i) => (i.card.card === d.card ? { ...i, card: d } : i));
  const s = stormSession.value;
  if (!s) return;
  const item = s.item && s.item.card.card === d.card && (afterOnly || !s.item.answer) ? { ...s.item, card: d } : s.item;
  update({ item, history: s.history.map((h) => (h === s.item ? item! : h.card.card === d.card ? { ...h, card: d } : h)) });
}

/* ------------------------------------------------------------------ a session (§5.43, §5.44) */

/** The timed storm, the set of six, and show and grade (§5.152: untimed, every move shown). */
export type SessionMode = 'storm' | 'set' | 'show';
/** `setup`: the Chessnut Move sets the card up (CHESSNUT.md §5.2); shown, not yet asked, the clock stopped. */
type Phase = 'setup' | 'solving' | 'grading' | 'verdict' | 'held' | 'done';

export interface StormAnswer extends Verdict {
  band: Band | 'unanswered';
  /** Show and grade's own grade (§5.152): the user's word, no move. */
  self?: 'found' | 'missed';
}

export interface StormItem {
  /** The position; a puzzle rides as one too (its solver's position, `z|<id>`), see `puzzle`. */
  card: StoredPosition;
  /** A Lichess puzzle (§5.48): answered by its solution, not graded. */
  puzzle?: ReadyPuzzle;
  /** A puzzle's plies played so far (the solver's and the replies). */
  step?: number;
  /** The move just played on the card, kept on the board through the grade and the verdict (UCI). */
  played?: string;
  answer?: StormAnswer;
  /** The best move is shown in the review (asked for, `b`). */
  shown?: boolean;
  /** A set's attempts at it, and how it ended (first pass, then second). */
  attempts?: number;
  outcome?: SetOutcome;
  secondOutcome?: SetOutcome;
  /** In the history: a set's later attempts (Try again, the second pass), kept beside the first
   *  answer (`answer`), which alone counts. */
  later?: StormAnswer[];
  /** A continued card (§5.154): who played the reply that made it ("Maia 1500", "Stockfish"). */
  by?: string;
}

export interface StormSession {
  mode: SessionMode;
  /** The scope's key (`StormScopeData.key`). */
  scopeKey: string;
  /** A checklist line's storm (§5.272): the line's leaf key, which its saved mistakes carry (§5.326). */
  leaf?: string;
  title: string;
  phase: Phase;
  item: StormItem | undefined;
  /** Every position asked, in order (the review). */
  history: StormItem[];
  points: number;
  streak: number;
  /** ms left on the clock (the storm), while it isn't running. */
  left: number;
  /** When the clock ends, while it runs (a deadline that slides, §8.2). */
  endsAt: number | undefined;
  /** A set's second pass (§17.2). */
  pass: 1 | 2;
  /** A set's held card: the move was shown. */
  revealed: boolean;
  /** Why the session ended early, or nothing to deal. */
  note: string;
  /** Positions dealt at the start (a set's size). */
  total: number;
  /** A retry from the review (§14.10b): nothing scored or recorded. */
  retry?: StormItem;
  /** The card on the board tried again after its answer counted (a storm's scored one, a set's
   *  outcome): practice, nothing scored or recorded, a storm's clock stopped. */
  practice?: boolean;
  /** Puzzles are in play: before a move, a puzzle and a position read the same (§13). */
  disguise: boolean;
  /** The focus dealt (§5.100; the unintuitive storm of §5.82 is one): none for the classic storm. */
  focus?: Focus[];
  /** The colour dealt (§5.195), when one alone is. */
  side?: Color;
  /** The user's Maia rating when it started: Maia's line on a card speaks of it. */
  elo: number;
  /** The next card comes by itself at this time (a storm's verdict, §18.1), unless paused. */
  nextAt?: number;
  /** …after this long, for the bar that shows it. */
  nextIn?: number;
  /** Where the review was (its row), kept across a visit to the analysis board. */
  reviewAt?: number;
  /** Show and grade (§5.152): the card's moves are on the board. */
  movesShown?: boolean;
  /** Continue (§5.154): the opponent's reply is being chosen. */
  replying?: boolean;
  /** What became of a Continue that found no position to ask (no reply, or a reply that ends the game). */
  followNote?: string;
  /** The board's setup with `playArrival` (CHESSNUT.md §5.2): the position before the arrival first. */
  setupAt?: 'before';
}

export const stormSession = signal<StormSession | undefined>(undefined);

/* The spread (lichessable §30, §30b): one card per line end before any line end comes round
   again, and the line ends of the last sessions after the others. `recent` is read once per page
   and kept in memory from then on (written as cards are dealt). */
const RECENT_KEY = 'repworks-storm-recent';
function loadRecent(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((k): k is string => typeof k === 'string') : [];
  } catch {
    return [];
  }
}
let recent: string[] | undefined;
let recentAtStart = new Set<string>();
let dealtLines = new Set<string>();
const puzzleLineKey = (p: ReadyPuzzle): string => (p.anchor ? `a|${p.anchor}` : p.chapter ? `p|${p.chapter}|${p.name}` : '');
function noteDealt(key: string): void {
  if (!key) return;
  dealtLines.add(key);
  recent = noteRecent(recent ?? loadRecent(), key, STORM.recentLines);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(recent));
  } catch {
    // this page only
  }
}
/** `n` cards out of `q`, one per line end as far as they go (a set's six, §30). */
function spreadPick<T>(q: T[], keyOf: (t: T) => string, n: number): T[] {
  const out: T[] = [];
  const used = new Set<string>();
  while (out.length < n && q.length) {
    const t = takeSpread(q, keyOf, used, recentAtStart)!;
    used.add(keyOf(t));
    out.push(t);
  }
  return out;
}

let queue: StoredPosition[] = [];
let puzzleQueue: ReadyPuzzle[] = [];
let share = 0;
let secondPass: StormItem[] = [];
let scopeNow: StormScopeData | undefined;
let tick: ReturnType<typeof setInterval> | undefined;
let verdictTimer: ReturnType<typeof setTimeout> | undefined;
let gradeSeq = 0;

const update = (patch: Partial<StormSession>) => {
  const s = stormSession.value;
  if (s) stormSession.value = { ...s, ...patch };
};

/**
 * Deals the scope's stored positions that match the focus (§5.100): done ones out, misses to the
 * back (§14.15). The classic storm (no focus) deals the positions Maia at the user's rating finds
 * easily after the others.
 */
async function dealt(s: StormScopeData, focus: readonly Focus[], elo: number, side: SideChoice): Promise<StoredPosition[]> {
  const data = trainData.value;
  if (!data) return [];
  // Too easy (§5.105): left out whatever the focus; the other colour's when one is chosen (§5.195).
  const all = storedInScope(await stormStore().positions(), s).filter((p) => dealable(p, focus, elo, side));
  const items = all.map((p) => ({ ...p, deep: judges(p, STORM) }));
  const order = drawOrder(items, histories(data), Math.random, STORM.reachTop);
  if (focus.length) return order;
  const easy = (p: StoredPosition) => easyAt(p.maia, elo, storedList(p), STORM);
  return [...order.filter((p) => !easy(p)), ...order.filter(easy)];
}

/** The history entry the session was started on (app/mode.ts): left for another page and come back to by ←, it is there. */
let sessionEntry: string | undefined;
export const stormEntry = (): string | undefined => sessionEntry;

/**
 * Starts a timed storm or a set. `focus` (§5.100): only the positions that match it, and puzzles
 * only with `puzzles` (§5.125); none is the classic storm, puzzles at their share. `side` (§5.195):
 * the positions and puzzles the user plays with that colour alone.
 */
export async function startStorm(s: StormScopeData, mode: SessionMode, o: { focus?: readonly Focus[]; puzzles?: boolean; side?: SideChoice } = {}): Promise<void> {
  endStormSession();
  sessionEntry = entryKey();
  stopDeepening();
  // A session's look-ahead is one position at a time: the one engine on the device's threads.
  setStormEngineWidth(1);
  stopMaiaRating();
  scopeNow = s;
  recent ??= loadRecent();
  recentAtStart = new Set(recent);
  dealtLines = new Set();
  const elo = maiaElo.peek();
  const focus = cleanFocus(o.focus ?? []);
  const side = o.side ?? 'both';
  queue = await dealt(s, focus, elo, side);
  // Show and grade: only the positions whose list may judge, so every move can be shown; no puzzles.
  if (mode === 'show') queue = queue.filter((p) => showable(storedList(p), STORM));
  share = mode === 'show' || (focus.length && !o.puzzles) ? 0 : puzzlePrefs.value.share;
  const data = trainData.value;
  const ready = share > 0 ? (await readyPuzzles(s)).filter((p) => onSide(side, p.solver)) : [];
  puzzleQueue = data ? drawOrder(ready.map((p) => ({ card: 'z|' + p.id, p })), histories(data), Math.random, STORM.reachTop).map((x) => x.p) : [];
  // While the board is linked, positions its pieces can't make are left out (CHESSNUT.md §4.8), so
  // a set is six it can set up; `deal` skips one met later (the board linked mid-session).
  if (boardLinked()) {
    queue = queue.filter((p) => !unmakeable({ card: p }));
    puzzleQueue = puzzleQueue.filter((p) => !unmakeable({ card: puzzleAsCard(p), puzzle: p, step: 0 }));
  }
  let total = queue.length + puzzleQueue.length;
  if (mode === 'set') {
    // A set of six, the puzzles' share of it decided once (more if positions run short).
    let n = Math.min(puzzleQueue.length, Math.round((STORM.setSize * share) / 100));
    if (queue.length < STORM.setSize - n) n = Math.min(puzzleQueue.length, STORM.setSize - queue.length);
    // Six cards, six line ends as far as the store goes (§30).
    queue = spreadPick(queue, positionLineKey, STORM.setSize - n);
    puzzleQueue = spreadPick(puzzleQueue, puzzleLineKey, n);
    total = queue.length + n;
  }
  secondPass = [];
  lookTried.clear();
  childTried.clear();
  stormSession.value = { mode, scopeKey: s.key, ...(s.route.name === 'checklistStorm' && s.scope.kind === 'position' ? { leaf: s.scope.key } : {}), title: s.title, phase: 'solving', item: undefined, history: [], points: 0, streak: 0, left: STORM.sessionMs, endsAt: undefined, pass: 1, revealed: false, note: '', total, disguise: puzzleQueue.length > 0, elo, ...(focus.length ? { focus } : {}), ...(side !== 'both' ? { side } : {}) };
  if (mode === 'storm') {
    tick = setInterval(() => {
      const st = stormSession.value;
      if (!st || st.phase !== 'solving' || st.endsAt === undefined) return;
      if (Date.now() >= st.endsAt) endStorm('time');
      else update({});
    }, 200);
  }
  deal();
}

/** The clock runs only while a card waits for a move (§8.2). */
function setPhase(phase: Phase): void {
  const s = stormSession.value;
  if (!s) return;
  if (s.mode === 'storm' && !s.practice) {
    if (phase === 'solving' && s.endsAt === undefined) return update({ phase, endsAt: Date.now() + s.left });
    if (phase !== 'solving' && s.endsAt !== undefined) return update({ phase, left: Math.max(0, s.endsAt - Date.now()), endsAt: undefined });
  }
  update({ phase });
}

export const clockLeft = (s: StormSession): number => (s.endsAt !== undefined ? Math.max(0, s.endsAt - Date.now()) : s.left);

/** A card's position as asked: a puzzle's at its step, else the card's. */
export const fenOfItem = (item: StormItem): string => (item.puzzle ? puzzleFen(item) : item.card.fen);

/** A position the Chessnut Move's pieces can't make (a third queen, CHESSNUT.md §4.8). */
function unmakeable(item: StormItem): boolean {
  const squares = squaresOfFen(fenOfItem(item));
  return !!squares && missingPieces(squares).length > 0;
}

/** Bumped by each deal: a setup still under way for an earlier card gives up. */
let dealSeq = 0;

function deal(): void {
  const s = stormSession.value;
  if (!s) return;
  let card: StoredPosition | undefined;
  let item: StormItem | undefined;
  // While the board is linked, a card its pieces can't make isn't dealt (CHESSNUT.md §4.8).
  const onBoard = boardLinked();
  if (s.pass === 2) {
    item = secondPass.shift();
    while (item && onBoard && unmakeable(item)) item = secondPass.shift();
  } else {
    // A puzzle at the share chosen, or whatever is left (§5.48).
    // In a set the puzzles drawn are spread among the positions; in a storm, each card is one at the share.
    const odds = s.mode === 'set' ? (100 * puzzleQueue.length) / (puzzleQueue.length + queue.length || 1) : share;
    const puzzle = puzzleQueue.length && (!queue.length || Math.random() * 100 < odds) ? takeSpread(puzzleQueue, puzzleLineKey, dealtLines, recentAtStart) : undefined;
    if (puzzle) {
      item = { card: puzzleAsCard(puzzle), puzzle, step: 0, attempts: 0 };
      if (onBoard && unmakeable(item)) return deal();
      noteDealt(puzzleLineKey(puzzle));
    } else {
      card = takeSpread(queue, positionLineKey, dealtLines, recentAtStart);
      if (card) {
        item = { card, attempts: 0 };
        if (onBoard && unmakeable(item)) return deal();
        noteDealt(positionLineKey(card));
      }
    }
  }
  if (!item && s.mode === 'set' && s.pass === 1 && secondPass.length) {
    update({ pass: 2 });
    return deal();
  }
  if (!item) return endStorm(s.history.length ? 'out' : 'empty');
  cardLine.close();
  const { nextAt: _a, nextIn: _b, practice: _c, movesShown: _d, replying: _e, followNote: _f, setupAt: _g, ...rest } = stormSession.value!;
  stormSession.value = { ...rest, item, revealed: false, history: s.pass === 1 ? [...s.history, item] : s.history };
  const seq = ++dealSeq;
  if (onBoard) {
    setPhase('setup');
    void setUpBoard(item, seq);
  } else setPhase('solving');
  void lookAhead();
}

/**
 * The Chessnut Move sets the card up before it is asked (CHESSNUT.md §5.2): with `playArrival`,
 * the position before the move that reached it first, then that move driven; the card asked once
 * the board shows it. `boardLink.reached` answers false at once when the board isn't linked or
 * can't make the position, so the session never waits on a missing board; a board stuck waits for
 * Set up again, a hand, or "Play on the screen".
 */
async function setUpBoard(item: StormItem, seq: number): Promise<void> {
  const still = () => seq === dealSeq && stormSession.peek()?.phase === 'setup';
  const before = item.card.arrived?.before;
  if (boardPrefs.peek().playArrival && before && (item.step ?? 0) === 0) {
    update({ setupAt: 'before' });
    await boardLink.reached(before);
    if (!still()) return;
    const { setupAt: _gone, ...rest } = stormSession.peek()!;
    stormSession.value = rest;
  }
  await boardLink.reached(fenOfItem(item));
  if (still()) setPhase('solving');
}

/** "Play on the screen": the card asked now, the board's setup left to finish by itself. */
export function playOnScreen(): void {
  const s = stormSession.peek();
  if (s?.phase !== 'setup') return;
  dealSeq++;
  const { setupAt: _gone, ...rest } = s;
  stormSession.value = rest;
  setPhase('solving');
}

/** A move in standard UCI (castling as the king's two squares, as the lists and the events have it). */
function standard(fen: string, uci: string): string {
  const pos = positionOf(fen);
  const move = pos && parseUciMove(pos, uci);
  return pos && move ? standardUci(pos, move) : uci;
}

/** Whether the board's settings want the next card by itself now (a board linked, `autoNext`). */
const autoNextOn = (): boolean => boardLinked() && boardPrefs.peek().autoNext;

/** The next card after `wait` ms, with the bar that shows it; Pause keeps the card. */
function nextAfter(wait: number): void {
  clearTimeout(verdictTimer);
  update({ nextAt: Date.now() + wait, nextIn: wait });
  verdictTimer = setTimeout(() => deal(), wait);
}

/** A recorded sound for a move read from the board, with the board's `verdictSounds` on (PLAN.md §5.229). */
function soundVerdict(sound: VerdictSound | undefined): void {
  if (sound && boardLinked() && boardPrefs.peek().verdictSounds) verdictSound(sound);
}

/** Says a verdict reached by a move read from the board (CHESSNUT.md §5.2), with `speak` on; its sound with `verdictSounds`. */
function sayVerdict(v: StormAnswer): void {
  soundVerdict(verdictSoundFor({ band: v.band, top: isTopMove(v) }));
  const s = stormSession.peek();
  if (!s || !boardPrefs.peek().speak || !boardLinked()) return;
  // The best move only where the screen names it: a held set card, or one whose tries go on, keeps it hidden.
  const hidden = s.phase === 'held' || triesGoOn(s);
  const words = verdictSpeech({ band: v.band, top: isTopMove(v), puzzle: !!v.puzzle, bestSan: hidden ? undefined : v.bestSan });
  if (words) say(words);
}

/**
 * The user's move on the card, in either castling spelling (the screen's board gives the king onto
 * the rook, e1h1): kept and graded in standard UCI, as the lists and the events have it. `board`:
 * read from the Chessnut Move, so the verdict is said (CHESSNUT.md §5.2).
 */
export async function answerMove(given: string, o: { board?: boolean } = {}): Promise<void> {
  const s = stormSession.value;
  const item = s?.retry ?? s?.item;
  if (!s || !item || (s.phase !== 'solving' && !s.retry)) return;
  const uci = standard(fenOfItem(item), given);
  const seq = ++gradeSeq;
  const retry = !!s.retry;
  if (item.puzzle) return answerPuzzle(item, uci, retry, seq, !!o.board);
  // The move stays on the board while it is graded and while the verdict is read.
  const played: StormItem = { ...item, played: uci };
  if (retry) update({ retry: played });
  else {
    update({ item: played });
    setPhase('grading');
  }
  // The grade's searches come first: the look-ahead waits for the verdict, its search of this
  // card kept if deep enough to judge.
  const card = await keepSearchSoFar(item.card);
  pauseLookAhead(fenAfterUci(card.fen, uci));
  const v = await gradeMove(card, uci);
  void lookAhead();
  const now = stormSession.value;
  if (!now || seq !== gradeSeq) return;
  if (retry) {
    // The review's retry: nothing scored, the verdict said all the same.
    update({ retry: { ...played, answer: v } });
    if (o.board) sayVerdict(v);
    return;
  }
  // The card as graded: deepened when the look-ahead's search was kept (its list names the rank's "of").
  settle({ ...played, card }, uci, v);
  if (o.board) sayVerdict(v);
}

/** A verdict reached: scored and written (the storm), or resolved or held (the set). */
function settle(item: StormItem, uci: string, v: StormAnswer): void {
  const now = stormSession.value;
  if (!now) return;
  const card = item.card;
  const band = v.band as Band;
  const attempts = (item.attempts ?? 0) + 1;
  if (now.practice) {
    // Tried again after its answer counted: practice, the counted answer and the outcome kept.
    const next: StormItem = { ...item, answer: v, attempts };
    update({ item: next, history: now.history.map((h) => (h.card.card === item.card.card ? { ...h, ...next, answer: h.answer, later: [...(h.later ?? []), v] } : h)) });
    setPhase('verdict');
    return;
  }
  if (now.mode === 'storm') {
    const pts = points(band, now.streak, STORM);
    v.points = pts;
    void recordEvent({ t: new Date().toISOString(), ...stormAnswer(card.card, band, { uci, wp: v.wp ?? null, chapter: chapterOf(card) }) });
    const done: StormItem = { ...item, answer: v };
    update({ item: done, history: now.history.map((h) => (h.card.card === item.card.card ? done : h)), points: now.points + pts, streak: nextStreak(now.streak, pts) });
    setPhase('verdict');
    // A beat to read the verdict (shorter when the move scored, §18.1), then the next card by
    // itself; the clock is stopped meanwhile, and Pause keeps the card for as long as wanted.
    const wait = pts > 0 ? STORM.verdictFastMs : STORM.verdictMs;
    update({ nextAt: Date.now() + wait, nextIn: wait });
    verdictTimer = setTimeout(() => deal(), wait);
    return;
  }
  if (now.mode === 'show') {
    // Show and grade (§5.152): the move named is graded as a set's first answer would be, unhurried,
    // and the card's moves are shown with the verdict.
    void recordEvent({ t: new Date().toISOString(), ...stormAnswer(card.card, band, { uci, wp: v.wp ?? null, set: true, chapter: chapterOf(card) }) });
    const done: StormItem = { ...item, answer: v, attempts };
    update({ item: done, history: now.history.map((h) => (h.card.card === item.card.card ? done : h)), movesShown: true });
    setPhase('verdict');
    // On the board (CHESSNUT.md §5.2): the next card by itself, as a set's.
    if (autoNextOn()) nextAfter(band === 'great' || band === 'good' ? STORM.verdictFastMs : STORM.verdictMs);
    return;
  }
  // The set (§17): a clean answer resolves, a worse one holds the card.
  const first = now.pass === 1 && attempts === 1;
  if (first) void recordEvent({ t: new Date().toISOString(), ...stormAnswer(card.card, band, { uci, wp: v.wp ?? null, set: true, chapter: chapterOf(card) }) });
  const held = setHeld(band, STORM) && !now.revealed;
  const outcome = held && attempts < STORM.setRetryMax ? undefined : setOutcome(attempts, band, now.revealed, STORM);
  const next: StormItem = { ...item, answer: v, attempts, ...(outcome ? (now.pass === 1 ? { outcome } : { secondOutcome: outcome }) : {}) };
  // Only the first answer counts: a later attempt is kept beside it, never over it.
  const kept = (h: StormItem): StormItem => (first || !h.answer ? { ...h, ...next } : { ...h, ...next, answer: h.answer, later: [...(h.later ?? []), v] });
  update({ item: next, history: now.history.map((h) => (h.card.card === item.card.card ? kept(h) : h)) });
  setPhase(held ? 'held' : 'verdict');
  if (!held && now.pass === 1 && outcome && outcome !== 'first' && outcome !== 'unknown') secondPass.push(again(item));
  // On the board (CHESSNUT.md §5.2): the next card by itself after a verdict (sooner after a clean
  // answer), and a held card's move taken back after `putBackMs`, each with the bar and Pause.
  if (!held && autoNextOn()) nextAfter(band === 'great' || band === 'good' ? STORM.verdictFastMs : STORM.verdictMs);
  else if (held && boardLinked() && boardPrefs.peek().autoRetry && canTryAgain(stormSession.peek())) {
    const wait = boardPrefs.peek().putBackMs;
    update({ nextAt: Date.now() + wait, nextIn: wait });
    verdictTimer = setTimeout(() => tryAgain(), wait);
  }
}

/** A position (or puzzle) set back for another go. */
const again = (item: StormItem): StormItem => ({ card: item.card, attempts: 0, ...(item.puzzle ? { puzzle: item.puzzle, step: 0 } : {}) });

/** A puzzle's position now: its start, or after the plies played. */
export function puzzleFen(item: StormItem): string {
  const p = item.puzzle!;
  const step = item.step ?? 0;
  return step ? p.plies[step - 1]!.fen : p.fen;
}

/**
 * A puzzle answered (§5.48, DESIGN-storm-puzzles.md §2): the solution's move, or a mate, goes on,
 * the opponent's reply played after a moment; any other move ends it. Solved is `great`, a miss
 * `blunder`; nothing is graded.
 */
async function answerPuzzle(item: StormItem, uci: string, retry: boolean, seq: number, board = false): Promise<void> {
  const p = item.puzzle!;
  const step = item.step ?? 0;
  const fen = puzzleFen(item);
  const pos = positionOf(fen)!;
  const userSan = uciToSan(pos, uci);
  const after = fenAfterUci(fen, uci);
  const mates = !!after && !!positionOf(after)?.isCheckmate();
  const expected = p.plies[step];
  const right = !!expected && (uci === expected.uci || mates);
  const put = (next: StormItem) => (retry ? update({ retry: next }) : update({ item: next }));
  const solved = (band: Band) => {
    const v: StormAnswer = { verdict: band, band, userSan, userUci: uci, puzzle: true };
    // A wrong move stays on the board, as a position's does.
    const next: StormItem = right ? { ...item, step: step + 1, answer: v } : { ...item, played: uci, answer: v };
    if (retry) update({ retry: next });
    else settle(next, uci, v);
    if (board) sayVerdict(v);
  };
  if (!right) return solved('blunder');
  if (mates || step + 1 >= p.plies.length) return solved('great');
  // A right move with more to find: the good-enough sound (a move read from the board).
  if (board) soundVerdict('good');
  // The reply, after a moment; the clock waits.
  if (!retry) setPhase('grading');
  put({ ...item, step: step + 1 });
  await new Promise((r) => setTimeout(r, 400));
  if (seq !== gradeSeq) return;
  const replied: StormItem = { ...item, step: step + 2 };
  if (step + 2 >= p.plies.length) {
    // The line ends on the opponent's move: solved.
    put(replied);
    const v: StormAnswer = { verdict: 'great', band: 'great', userSan, userUci: uci, puzzle: true };
    if (retry) update({ retry: { ...replied, answer: v } });
    else settle({ ...replied, answer: v }, uci, v);
    if (board) sayVerdict(v);
    return;
  }
  if (retry) return update({ retry: replied });
  const now = stormSession.value;
  if (now) update({ item: replied, history: now.history.map((h) => (h === item ? replied : h)) });
  // On the board the reply is driven as a card is set up (CHESSNUT.md part (f)): the next move is
  // asked once the board shows it, so a timed storm's clock never runs while the robot drives.
  if (boardLinked()) {
    setPhase('setup');
    void setUpBoard(replied, ++dealSeq);
  } else setPhase('solving');
}

/** A puzzle as the session's card: the solver's position, the opponent's move that made it. */
function puzzleAsCard(p: ReadyPuzzle): StoredPosition {
  const prev = p.previousMove && p.previousFen ? { san: uciToSan(positionOf(p.previousFen) ?? positionOf(p.fen)!, p.previousMove), uci: p.previousMove, before: p.previousFen } : null;
  const [sid = '', cid = ''] = p.chapter.split('/');
  return {
    card: 'z|' + p.id,
    key: positionKeyOf(positionOf(p.fen)!),
    fen: p.fen,
    side: p.solver,
    ply: p.gamePly ?? 0,
    lines: sid ? [{ sid, cid, path: [] }] : [],
    names: p.name ? [p.name] : [],
    arrived: prev,
    scored: [{ u: p.plies[0]!.uci, s: 0 }],
    src: 'cdb',
    depth: 0,
    invented: false,
    unc: null,
    games: null,
    at: 0,
  };
}

/** The absolute best move: the top of the list, or level with it (a puzzle: solved). */
export function isTopMove(v: StormAnswer): boolean {
  if (v.puzzle) return v.band === 'great';
  return v.rank === 1 || (!!v.bestSan && v.userSan === v.bestSan) || v.loss === 0;
}

/**
 * Whether the card can be tried again (the owner's request, 2026-10-28: always, whatever the move):
 * a held set card with attempts left, and any verdict, timed or a set, as often as wanted. Once
 * the answer counted, the tries are practice (`practice`): nothing scored or recorded.
 */
export function canTryAgain(s: StormSession | undefined): boolean {
  const item = s?.item;
  // Show and grade has every move on the board already.
  if (!s || !item || s.mode === 'show') return false;
  if (s.phase === 'held') return s.mode === 'set' && (item.attempts ?? 0) < STORM.setRetryMax;
  return s.phase === 'verdict';
}

/**
 * A set card's tries going on, the best hidden until shown (§5.85): found on a retry, in the
 * second pass, or on a try after it was found first time.
 */
export function triesGoOn(s: StormSession | undefined): boolean {
  const item = s?.item;
  if (!s || !item || s.mode !== 'set' || s.phase !== 'verdict' || s.revealed || !item.answer) return false;
  const out = s.pass === 1 ? item.outcome : item.secondOutcome;
  return out === 'retry' || (out === 'first' && (s.pass === 2 || (item.attempts ?? 0) > 1));
}

/** The card tried again — the board is set back; a storm's next card waits, its clock stopped. */
export function tryAgain(): void {
  const s = stormSession.value;
  if (!s?.item || !canTryAgain(s)) return;
  clearTimeout(verdictTimer);
  cardLine.close();
  const { answer: _gone, played: _move, ...rest } = s.item;
  const { nextAt: _a, nextIn: _b, followNote: _c, ...session } = s;
  const practice = s.mode === 'storm' || !!(s.pass === 1 ? s.item.outcome : s.item.secondOutcome);
  stormSession.value = { ...session, item: s.item.puzzle ? { ...rest, step: 0 } : rest, revealed: false, ...(practice ? { practice } : {}) };
  setPhase('solving');
}

/** A held set card: show the move. It ends as shown, and comes back in the second pass. A card
 *  found but kept for more tries only shows it. */
export function showMove(): void {
  const s = stormSession.value;
  if (!s?.item) return;
  // Found already, kept for more tries: the move shown, the outcome as it was.
  if (triesGoOn(s)) {
    // The next card by itself (the board's `autoNext`) waits: the move is to be looked at.
    pauseVerdict();
    return update({ revealed: true });
  }
  if (s.phase !== 'held') return;
  reveal({ ...s, item: s.item });
}

/** A set card ended as shown: it comes back in the second pass. */
function reveal(s: StormSession & { item: StormItem }): void {
  const outcome: SetOutcome = 'shown';
  const item: StormItem = { ...s.item, ...(s.pass === 1 ? { outcome } : { secondOutcome: outcome }) };
  if (s.pass === 1) secondPass.push(again(s.item));
  // A held card's take-back by itself (the board's `autoRetry`) is off: the move is shown instead.
  clearTimeout(verdictTimer);
  const { nextAt: _a, nextIn: _b, ...rest } = stormSession.peek()!;
  stormSession.value = rest;
  update({ item, revealed: true, history: s.history.map((h) => (h.card.card === item.card.card ? { ...h, ...item, answer: h.answer ?? item.answer, later: h.later } : h)) });
  setPhase('verdict');
}

/**
 * A card waiting for a move, left for the analysis board (the owner's request, 2026-10-16): a set's
 * counts as shown, as a held one's does; a storm's is passed, no points and the streak over, the
 * clock stopped and the next card waiting for Next.
 */
function giveUp(s: StormSession & { item: StormItem }): void {
  gradeSeq++;
  if (s.mode === 'set') return reveal(s);
  const v: StormAnswer = { verdict: 'unanswered', band: 'unanswered', passed: true, analysed: true, points: 0, ...(s.item.puzzle ? { puzzle: true } : {}) };
  const done: StormItem = { ...s.item, answer: v };
  update({ item: done, history: s.history.map((h) => (h.card.card === done.card.card ? done : h)), streak: 0 });
  setPhase('verdict');
}

/* ------------------------------------------------------------------ show and grade (§5.152) */

/** Show and grade: the card's moves shown on the board, each by its band. */
export function showMoves(): void {
  const s = stormSession.value;
  if (!s?.item || s.mode !== 'show' || s.phase !== 'solving') return;
  update({ movesShown: true });
}

/**
 * Show and grade: the user's word on the card. Found is written as Good, missed as a Mistake, with
 * no move (`selfBand`); found goes on to the next card at once, missed keeps the card and its moves
 * on the board until the next press.
 */
export function selfGrade(found: boolean): void {
  const s = stormSession.value;
  const item = s?.item;
  if (!s || !item || s.mode !== 'show' || s.phase !== 'solving') return;
  gradeSeq++;
  const band = selfBand(found);
  void recordEvent({ t: new Date().toISOString(), ...stormAnswer(item.card.card, band, { set: true, chapter: chapterOf(item.card) }) });
  const v: StormAnswer = { verdict: band, band, self: found ? 'found' : 'missed', userSan: '' };
  const done: StormItem = { ...item, answer: v, attempts: 1 };
  update({ item: done, history: s.history.map((h) => (h.card.card === item.card.card ? done : h)), movesShown: true });
  if (found) return deal();
  setPhase('verdict');
}

/** Where show and grade's card stands, for the two keys. */
export function showState(s: StormSession): ShowState {
  if (s.phase === 'verdict' || s.phase === 'held') return 'answered';
  if (s.phase !== 'solving') return 'busy';
  return s.movesShown ? 'shown' : 'hidden';
}

/** A press of show and grade's two keys (§5.9's 2 and 4, and the ring's media keys). */
export function showGradePress(press: 'next' | 'wrong'): void {
  const s = stormSession.value;
  if (!s?.item || s.mode !== 'show') return;
  const action = showPress(showState(s), press);
  if (action === 'show') showMoves();
  else if (action === 'found') selfGrade(true);
  else if (action === 'missed') selfGrade(false);
  else if (action === 'next') nextCard();
}

/** A storm's verdict kept on the board: the next card waits for Next. */
export function pauseVerdict(): void {
  const s = stormSession.value;
  // A held card's take-back by itself (the board's `autoRetry`) pauses the same way.
  if (!s || (s.phase !== 'verdict' && s.phase !== 'held') || s.nextAt === undefined) return;
  clearTimeout(verdictTimer);
  const { nextAt: _a, nextIn: _b, ...rest } = s;
  stormSession.value = rest;
}

/** Next position (after a verdict in a set, or a storm's verdict at once). */
export function nextCard(): void {
  clearTimeout(verdictTimer);
  const s = stormSession.value;
  if (!s || (s.phase !== 'verdict' && s.phase !== 'held')) return;
  if (s.phase === 'held') {
    // Passing a held card is a miss that keeps it for the second pass.
    if (s.item && s.pass === 1) secondPass.push(again(s.item));
  }
  deal();
}

/** Ends the session: the card on the board kept, unanswered (§14.10c). */
export function endStorm(why: 'time' | 'out' | 'empty' | 'stop'): void {
  cardLine.close();
  pauseLookAhead();
  clearInterval(tick);
  clearTimeout(verdictTimer);
  gradeSeq++;
  const s = stormSession.value;
  if (!s) return;
  let history = s.history;
  if (s.item && !s.item.answer && s.phase !== 'done') {
    const unanswered: StormItem = { ...s.item, answer: { verdict: 'unanswered', band: 'unanswered', unanswered: true } };
    history = history.map((h) => (h === s.item ? unanswered : h));
  }
  const note = why === 'empty' ? 'Nothing to deal: gather positions first, or every position here is done for now.' : why === 'out' ? 'Every position dealt.' : why === 'time' ? 'Time.' : '';
  const { replying: _r, followNote: _f, ...ended } = s;
  stormSession.value = { ...ended, history, phase: 'done', item: undefined, endsAt: undefined, left: why === 'time' ? 0 : clockLeft(s), note };
  if (scopeNow) void refreshHome(scopeNow);
}

export function endStormSession(): void {
  cardLine.close();
  pauseLookAhead();
  clearInterval(tick);
  clearTimeout(verdictTimer);
  gradeSeq++;
  stormSession.value = undefined;
}

/** Leaving the storm's screen: the gather stops, the engine ends. */
export function leaveStorm(): void {
  void shareOwn(stormStore());
  stopGathering();
  stopDeepening();
  stopMaiaRating();
  endStormSession();
  endStormEngine();
}

/**
 * Off to another page while the clock is stopped (the analysis board, lichessable §18.4, and
 * anywhere from there): the session is kept as it is for the entry it was started on, its verdict
 * waiting for Next; the gather, the deepening and the storm's engine stop. The storm's screen
 * opened on another entry starts afresh (the owner's request, 2026-10-08: ← comes back to it).
 */
export function suspendStorm(): void {
  cardLine.close();
  pauseVerdict();
  pauseLookAhead();
  stopGathering();
  stopDeepening();
  stopMaiaRating();
  endStormEngine();
}

/**
 * The analysis board for a card (§20's lead-in): from the position before the move that reached
 * it, that move and the one played (a puzzle's solution) as its line, shown at the card.
 */
export function analysisFor(item: StormItem, back: BackMode): Extract<Mode, { name: 'analysis' }> {
  const puzzle = item.puzzle;
  if (puzzle) {
    const before = puzzle.previousFen && positionOf(puzzle.previousFen);
    const prev = before && puzzle.previousMove ? uciToSan(before, puzzle.previousMove) : '';
    const line = puzzle.plies.map((p) => p.san);
    const side = puzzle.solver;
    return prev ? { name: 'analysis', fen: puzzle.previousFen, line: [prev, ...line], show: 1, side, back } : { name: 'analysis', fen: puzzle.fen, line, show: 0, side, back };
  }
  const p = item.card;
  const at = positionOf(p.fen);
  const mine = item.answer?.userSan || (item.played && at ? uciToSan(at, item.played) : '');
  const a = p.arrived;
  if (a && positionOf(a.before)) return { name: 'analysis', fen: a.before, line: mine ? [a.san, mine] : [a.san], show: 1, side: p.side, back };
  return { name: 'analysis', fen: p.fen, ...(mine ? { line: [mine], show: 0 } : {}), side: p.side, back };
}

/** Analyses a card, the session kept; a held set card is shown first (it counts as shown, §18.4). */
export function analyse(item: StormItem, back: BackMode, reviewAt?: number): void {
  const s = stormSession.value;
  if (s?.phase === 'held' && s.item === item) showMove();
  // A practice try left as it is: its answer counted already.
  else if ((s?.phase === 'solving' || s?.phase === 'setup') && s.item === item && !s.practice) giveUp({ ...s, item });
  if (reviewAt !== undefined) update({ reviewAt });
  open(analysisFor(item, back));
}

/** The review: the best move shown or hidden for a position (§14.10a). */
export function toggleShown(index: number): void {
  const s = stormSession.value;
  if (!s) return;
  update({ history: s.history.map((h, i) => (i === index ? { ...h, shown: !h.shown } : h)) });
}

/** The review's "Try again" (§14.10b): the position on the board, nothing scored or recorded. */
export function retryFromReview(index: number | undefined): void {
  const s = stormSession.value;
  if (!s) return;
  const item = index === undefined ? undefined : s.history[index];
  if (item) update({ retry: again(item), reviewAt: index! });
  else {
    const { retry: _gone, ...rest } = s;
    stormSession.value = rest;
  }
}

/* ------------------------------------------------------------------ after a verdict (§5.154) */

const lineSearches = new Map<string, Promise<EngineAnswer | null>>();
/**
 * A line's search (Show refutation, Show line): depth 18 (16 on a phone), 8 s at most, ahead of the
 * look-ahead (the user waits on it). Kept for the session's lines; one that gave nothing is asked
 * again next time.
 */
function lineSearch(fen: string, lines: number): Promise<EngineAnswer | null> {
  const key = `${fen}|${lines}`;
  let p = lineSearches.get(key);
  if (!p) {
    const asked = analyseForStorm(fen, lines, phone() ? 16 : 18, 8000, undefined, true);
    p = asked;
    lineSearches.set(key, asked);
    void asked.then((a) => {
      if (!a && lineSearches.get(key) === asked) lineSearches.delete(key);
    });
    if (lineSearches.size > 50) lineSearches.delete(lineSearches.keys().next().value!);
  }
  return p;
}

/** The engine's line on the card's board: a mistake's refutation, or the line after a great move. */
const cardLine = lineView(lineSearch);
export const stormLine = cardLine.view;
export const stormLineStep = cardLine.step;
export const stormLineToMain = cardLine.toMain;
export const stormLineToAlt = cardLine.toAlt;
export const stormLineMove = cardLine.move;
export const closeStormLine = cardLine.close;

/** Whose answer a line is: the card, its pass and attempt, and the move (a line from before is never shown on a later answer). */
export const stormLineAbout = (s: StormSession, item: StormItem): string => `${item.card.card}|${s.pass}|${item.attempts ?? 0}|${item.answer?.userUci ?? ''}`;

/** The line shown for the card on the board now, if any. */
export function stormLineNow(s: StormSession | undefined): ReturnType<typeof stormLine.peek> {
  const l = stormLine.value;
  return s?.item && l && l.about === stormLineAbout(s, s.item) ? l : undefined;
}

/** What the verdict on the board offers past its grade: Show refutation, Show line, Continue. */
export function followUpsOf(s: StormSession | undefined): FollowUp[] {
  const item = s?.item;
  const v = item?.answer;
  if (!s || !item || !v || s.replying || (s.phase !== 'verdict' && s.phase !== 'held')) return [];
  const all = followUps({ band: v.band, userUci: v.self ? undefined : v.userUci, top: isTopMove(v), puzzle: !!item.puzzle, show: s.mode === 'show' }, item.card.fen);
  // Continue goes on from a verdict, not from a set's held card (a held card is never a good move).
  return s.phase === 'verdict' ? all : all.filter((f) => f !== 'continue');
}

/**
 * Show refutation (a Mistake or a Blunder: the move and the opponent's best answer, opened on the
 * answer) or Show line (a Great move or the top move: the move and Stockfish's line after it), on
 * the card's board; a timed storm's next card waits (its clock is stopped already).
 */
export function showStormLine(kind: 'refutation' | 'after'): void {
  const s = stormSession.value;
  const item = s?.item;
  const v = item?.answer;
  if (!s || !item || !v?.userUci || !followUpsOf(s).includes(kind === 'after' ? 'line' : 'refutation')) return;
  pauseVerdict();
  const about = stormLineAbout(s, item);
  if (stormLine.peek()?.about === about && stormLine.peek()?.kind === kind) return;
  const san = v.userSan || uciToSan(positionOf(item.card.fen)!, v.userUci);
  if (kind === 'refutation') cardLine.showRefutation(about, item.card.fen, v.userUci, san);
  else cardLine.showAfter(about, item.card.fen, v.userUci, san);
}

/**
 * The opponent's reply at `fen`: Maia's at the user's rating (`elo`), drawn at `replyPrecision`;
 * Stockfish's best when Maia's files aren't on this device or it hasn't answered in time.
 */
async function opponentReply(fen: string, elo: number, before: readonly string[]): Promise<{ uci: string; by: string } | undefined> {
  const policy = await Promise.race([
    maiaPolicies(fen, [elo], before).then(
      (r) => r?.[0] ?? null,
      () => null,
    ),
    new Promise<null>((r) => setTimeout(() => r(null), STORM.replyMaiaMs)),
  ]);
  const maia = maiaReply(policy, STORM, Math.random);
  if (maia) return { uci: maia, by: `Maia ${elo}` };
  const a = await analyseForStorm(fen, 1, engineDepth(), STORM.enginePhaseMs, undefined, true);
  const best = a?.lines[0]?.pv[0];
  return best ? { uci: best, by: 'Stockfish' } : undefined;
}

/**
 * Continue (after a Good or Great move): the opponent's reply is played on the board, and the
 * position after it is asked as a card of its own (`continuedCard`), graded as any card is (the
 * look-ahead searches it while the user thinks). From here the card is practice: nothing scored or
 * recorded, the review keeping the dealt card's answer, a timed storm's clock stopped until Next.
 * A continued card can be continued in turn, tried again, refuted or shown its line.
 */
export async function continueCard(): Promise<void> {
  const s = stormSession.value;
  const item = s?.item;
  const uci = item?.answer?.userUci;
  if (!s || !item || !uci || !followUpsOf(s).includes('continue')) return;
  clearTimeout(verdictTimer);
  cardLine.close();
  const seq = ++gradeSeq;
  const { nextAt: _a, nextIn: _b, followNote: _c, ...rest } = s;
  stormSession.value = { ...rest, practice: true, replying: true };
  setPhase('grading');
  const after = fenAfterUci(item.card.fen, uci)!;
  const lead = [...beforeStored(item.card), item.card.fen];
  const reply = await opponentReply(after, s.elo, lead);
  const now = stormSession.value;
  if (!now || seq !== gradeSeq || now.item !== item) return;
  const { replying: _r, ...was } = now;
  const back = (followNote: string) => {
    stormSession.value = { ...was, followNote };
    setPhase('verdict');
  };
  if (!reply) return back('No reply: neither Maia nor Stockfish answered here.');
  const c = continuedCard(item.card, uci, reply.uci, Date.now());
  if (c.kind === 'illegal') return back(`${reply.by}'s reply couldn't be played here.`);
  if (c.kind === 'over') return back(`${reply.by} would answer ${c.san}, and the game is over: ${c.mate ? 'checkmate' : 'a draw'}.`);
  stormSession.value = { ...was, item: { card: { ...c.card, lead: [...lead, after] }, attempts: 0, by: reply.by }, revealed: false };
  setPhase('solving');
  void lookAhead();
}

/* ------------------------------------------------------------------ save as a mistake (§5.74) */

/** What a storm card saves as a mistake: its position, and the move played when it went wrong (not a puzzle's). */
function stormMistake(item: StormItem) {
  const fen = item.puzzle ? item.puzzle.fen : item.card.fen;
  const color = item.puzzle ? item.puzzle.solver : (positionOf(fen)?.turn ?? item.card.side);
  const v = item.answer;
  const wrong = !item.puzzle && v && (v.band === 'ok' || v.band === 'bad' || v.band === 'blunder') && v.userUci && v.userSan;
  const move = wrong ? { san: v.userSan!, uci: v.userUci!, wpDrop: v.wp ?? 0, cpLoss: v.loss ?? 0 } : undefined;
  // A continued card (§5.154) names the card dealt: its own id is the session's only.
  return { fen, color, move, item: stormMistakeItem({ fen, color, ...(move ? { move } : {}), now: Date.now(), from: rootCard(item.card.card) }) };
}

/** Whether the card is in the game cards already (its position, and the same move or none). */
export function stormMistakeSaved(item: StormItem): boolean {
  const m = stormMistake(item);
  return !!m.item && practiceMistakeSaved(savedDeck.value, m.fen, m.item.san);
}

/** The game card a storm card was saved as, with its position and side (for its note, §5.91); undefined when not saved. */
export function stormMistakeCard(item: StormItem): { card: string; fen: string; color: 'white' | 'black' } | undefined {
  const m = stormMistake(item);
  const saved = m.item && practiceMistakeOf(savedDeck.value, m.fen, m.item.san);
  return saved ? { card: gameCard(saved.pid), fen: m.fen, color: m.color } : undefined;
}

/** Saves a storm card as a mistake in the game cards at the priority chosen (§5.172), answered well or not; nothing is scored. */
export async function saveStormMistake(item: StormItem, rank: CardRank = 'normal'): Promise<boolean> {
  const m = stormMistake(item);
  if (!m.item || practiceMistakeSaved(savedDeck.value, m.fen, m.item.san)) return false;
  // The position's Stockfish list, deep already (§5.288): kept with the mistake, its card judged from it.
  const c = item.card;
  // From a checklist line's storm: with that line's saved mistakes, as a game drilled for it (§5.326).
  const leaf = stormSession.peek()?.leaf;
  const list = !item.puzzle && c.src === 'sf' && c.depth >= STORM.judgeDepth ? [...c.scored].sort((a, b) => b.s - a.s) : [];
  const deep = list.length ? { d: c.depth, e: 'storm', l: list.map((x) => ({ u: x.u, s: x.s, pv: [x.u] })) } : undefined;
  await recordSaved(gameCard(m.item.pid), { ...m.item, ...(leaf ? linkOf({ leaf, preset: 'storm' }) : {}), ...(deep ? { deep } : {}) }, rank);
  return true;
}

/** The mark a rating made now carries: the model chosen on this device (§5.191). */
const ratedBy = () => ratingModelOf(maiaPrefs.peek().model);

/** The positions that led to a stored position, for the 23M Maia (§5.190): its line's, from the chapter. */
const beforeStored = (p: StoredPosition): string[] => storedBefore(p, (sid, cid) => trainData.peek()?.chapters.get(`${sid}/${cid}`));

const chapterOf = (p: StoredPosition): string | undefined => (p.lines[0] ? `${p.lines[0].sid}/${p.lines[0].cid}` : undefined);

/* ------------------------------------------------------------------ the grade (§3.4's three tiers) */

const engineDepth = () => (phone() ? STORM.engineDepth.mobile : STORM.engineDepth.desktop);

async function engineScore(fen: string): Promise<{ score: Score; san: string; depth: number } | null> {
  const a = await analyseForStorm(fen, 1, engineDepth(), STORM.enginePhaseMs);
  const l = a?.lines[0];
  const pos = positionOf(fen);
  if (!a || !l || !pos) return null;
  // The position's value over its last two depths, as a list's moves are (§5.120).
  return { score: settledValue(l.score, l.depth, a.scores, pos.turn, STORM), san: l.pv[0] ? uciToSan(pos, l.pv[0]) : '', depth: a.depth };
}

/**
 * Grades a move by Stockfish only (§5.80, §5.84): the stored list when it may judge, else one
 * search of the position after the move against it, else two searches. ChessDB's list never
 * grades: it gives no depth, and its unanalysed moves are estimates.
 */
export async function gradeMove(card: StoredPosition, uci: string): Promise<StormAnswer> {
  const pos = positionOf(card.fen)!;
  const userSan = uciToSan(pos, uci);
  const base = { userSan, userUci: uci };
  const deep = judges(card, STORM);
  const list: ScoredList = storedList(card);
  const fromLoss = (ml: NonNullable<ReturnType<typeof moveLoss>>, source: Verdict['source'], extra: Partial<Verdict>): StormAnswer => {
    const band = grade(ml.wp, STORM);
    return { ...base, verdict: band, band, rank: ml.rank, wp: ml.wp, loss: ml.loss, userScore: ml.score, userWinrate: ml.winrate, source, ...extra };
  };
  const listed = deep ? moveLoss(list, uci, undefined, STORM) : null;
  if (listed) return fromLoss(listed, 'sflist', { depth: card.depth, bestScore: list[0]!.score, bestSan: uciToSan(pos, list[0]!.uci) });
  const child = fenAfterUci(card.fen, uci);
  if (!child) return { ...base, verdict: 'unknown', band: 'unknown' };
  if (deep) {
    // One search of the position after it, against the stored engine list (§23): the one kept
    // with the position when there is one (§5.161), else searched now and kept.
    const kept = afterScore(card, uci, STORM);
    const after = kept ?? (await afterSearch(child, uci));
    if (after) {
      if (!kept) void keepAfter(card.card, after);
      // The opponent's best there, from the opponent's side: moveLoss negates it.
      const ml = moveLoss(list, uci, after.s, STORM);
      if (ml) return fromLoss(ml, 'engine', { oneSearch: true, depth: after.d, bestScore: list[0]!.score, bestSan: uciToSan(pos, list[0]!.uci) });
    }
  }
  // Two searches, both from one engine (§14.8).
  const [best, after] = [await engineScore(card.fen), await engineScore(child)];
  if (best && after) {
    const r = engineLoss(best.score, after.score, pos.turn, STORM);
    if (r) {
      const band = grade(r.wp, STORM);
      return { ...base, verdict: band, band, rank: null, wp: r.wp, loss: r.loss, userScore: r.score, source: 'engine', depth: Math.min(best.depth, after.depth), bestSan: best.san, bestScore: r.bestScore };
    }
  }
  return { ...base, verdict: 'unknown', band: 'unknown' };
}
