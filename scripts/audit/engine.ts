// Stockfish for the audit's numbers (PLAN.md §5.219), made repeatable: one thread, a fixed number
// of nodes, and the hash cleared before every search, so the same engine gives the same score for
// the same question on every run. (A search by time on several threads does not: the difficulty
// measure's expLoss ranged from 1.2 to 2.2 for one move across runs.) Several such engines run side
// by side, one search each at a time, and every answer is kept on disk by its engine, position,
// nodes and moves.
//
// Three engines, each under its own name in the answers kept:
// - `sf19`: Stockfish 19 with its full net, the single-threaded build of the `stockfish` npm
//   package this repo pins (node_modules, after `npm ci`). The same file on every machine, and
//   the strongest here: the screens and the checks of a comment's lines use it.
// - `lite18`: the vendored Stockfish 18 lite, also the same file everywhere. The difficulty
//   measure uses it: the owner's class limits were set on Stockfish 16's scores, which this build
//   reproduces class for class, and which Stockfish 19 does not (PLAN.md §5.219 has the table).
// - `native`: the binary STOCKFISH names (a container's `apt-get install stockfish` gives 16).
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { delimiter, isAbsolute, join } from 'node:path';
import { createInterface } from 'node:readline';
import { parseBestmove, parseInfo, type Score } from '../../src/core/engine/uci.ts';
import { whiteShare } from '../../src/core/engine/winning.ts';
import { positionOf } from '../ideas/engine.ts';

export type EngineKind = 'sf19' | 'lite18' | 'native';

const ROOT = join(import.meta.dirname, '..', '..');
const SF19 = join(ROOT, 'node_modules', 'stockfish', 'bin', 'stockfish-19-single.js');

function command(kind: EngineKind): { cmd: string; args: string[] } {
  if (kind === 'native') {
    const native = process.env['STOCKFISH'];
    if (!native) throw new Error('STOCKFISH names no binary: set it, or use the repo\'s own engines');
    return { cmd: native, args: [] };
  }
  if (kind === 'sf19') {
    if (!existsSync(SF19)) throw new Error(`${SF19} is missing: run npm ci in the repworks checkout`);
    return { cmd: process.execPath, args: [SF19] };
  }
  // The vendored build is an ES-module-named file in this package: run from a copy with a .cjs name beside its wasm.
  const dir = join(tmpdir(), 'repworks-audit-sf18');
  if (!existsSync(join(dir, 'sf.cjs'))) {
    mkdirSync(dir, { recursive: true });
    copyFileSync(join(ROOT, 'vendor', 'stockfish', 'stockfish-18-lite-single.wasm'), join(dir, 'sf.wasm'));
    copyFileSync(join(ROOT, 'vendor', 'stockfish', 'stockfish-18-lite-single.js'), join(dir, 'sf.cjs'));
  }
  return { cmd: process.execPath, args: [join(dir, 'sf.cjs')] };
}

/**
 * The files an engine is run from: what decides its answers. For `native` the binary STOCKFISH
 * names, found on PATH when it is a bare name.
 */
function filesOf(kind: EngineKind): string[] {
  if (kind === 'sf19') return [SF19, SF19.replace(/\.js$/, '.wasm')];
  if (kind === 'lite18') return ['js', 'wasm'].map((x) => join(ROOT, 'vendor', 'stockfish', `stockfish-18-lite-single.${x}`));
  const native = process.env['STOCKFISH'];
  if (!native) throw new Error('STOCKFISH names no binary: set it, or use the repo\'s own engines');
  // A path in any spelling (C:\\sf\\stockfish.exe, C:/sf/stockfish.exe, ./sf): as given.
  if (native.includes('/') || native.includes('\\') || isAbsolute(native)) return [native];
  // A bare name on PATH; on Windows with the extensions PATHEXT lists (stockfish → stockfish.exe), as the shell finds it.
  const exts = process.platform === 'win32' ? ['', ...(process.env['PATHEXT'] ?? '.EXE;.CMD;.BAT;.COM').split(';').filter(Boolean)] : [''];
  const found = (process.env['PATH'] ?? '').split(delimiter).flatMap((d) => exts.map((x) => join(d, native + x))).find((f) => existsSync(f) && statSync(f).isFile());
  if (!found) throw new Error(`STOCKFISH names ${native}, which is not on PATH`);
  return [found];
}

const builds = new Map<EngineKind, string>();

/**
 * The engine build an answer belongs to: its kind, the SHA-256 of the files it runs from (the
 * wrapper and the wasm with its embedded net, or the native binary), and the machine's
 * architecture: "sf19-991bede2f253ebb0-x64". Two machines with the same build give the same
 * answer to the same question (see `answerKey`); any other file, even one named Stockfish 19 the
 * same, is another build, whose answers are never mixed with these.
 */
export function buildOf(kind: EngineKind): string {
  let b = builds.get(kind);
  if (!b) {
    const h = createHash('sha256');
    for (const f of filesOf(kind)) h.update(readFileSync(f));
    b = `${kind}-${h.digest('hex').slice(0, 16)}-${process.arch}`;
    builds.set(kind, b);
  }
  return b;
}

/**
 * How a search is run, the part of the key that is not the question: a change to `One` (threads,
 * hash, what is cleared before a search) must change this, and every answer kept before is then
 * another key's.
 */
export const SEARCH_SETUP = 'threads1-hash64-ucinewgame';

/**
 * The key an answer is kept under, here and in the store between sessions (§5.227): the SHA-1 of
 * the setup, the build, the position (the whole FEN: the move counters reach the 50-move rule), the
 * node count, the lines asked (MultiPV) and the root moves allowed. Why one answer is good on every
 * machine: Stockfish on one thread, from a cleared state (`ucinewgame` clears the hash and the
 * history tables before every search here), stopped at a fixed node count, is deterministic; its
 * search has no clock or randomness in it once time is not the limit, and its evaluation is integer
 * arithmetic (the NNUE), so it does not depend on the processor's SIMD width (the check Stockfish's
 * developers rely on: `bench` gives one node count for a version whatever instruction set it was
 * compiled for). What could still differ is in the key: the build (the exact files) and the
 * architecture (a wasm build's relaxed SIMD may round otherwise on ARM than on x86).
 */
export function answerKey(build: string, a: Ask): string {
  return createHash('sha1').update(JSON.stringify([SEARCH_SETUP, build, a.fen, a.nodes, a.lines ?? 1, a.moves ?? []])).digest('hex');
}

/** An answer as kept in a cache folder: `<key>.json`. */
export interface KeptAnswer {
  /** Its build (`buildOf`). */
  b: string;
  /** The day it was searched, in days since 1970 (the store drops what is too old). */
  t: number;
  v: FoundLine[];
}

export const today = (now = Date.now()): number => Math.floor(now / 86_400_000);

export interface FoundLine {
  /** From White's side. */
  score: Score;
  /** UCI as the engine writes it. */
  pv: string[];
  depth: number;
}

export interface Ask {
  fen: string;
  nodes: number;
  /** Best lines wanted (MultiPV); 1 by default. */
  lines?: number;
  /** Only these root moves (UCI, castling as the engine writes it: e1g1). */
  moves?: string[];
}

/** Every engine process still running: stopped when the script exits, however it exits (§5.233). */
const live = new Set<ChildProcessWithoutNullStreams>();
process.on('exit', () => {
  for (const p of live) p.kill();
});

/**
 * Every engine process still running asked to quit, and waited for (PLAN.md §5.242): a command ends with its processes
 * gone and their pipes closed before Node shuts down, not killed from the exit hook while their handles close (`audit.ts
 * practical` asserted at shutdown on Windows now and then). Bounded: one still running after `ms` is killed.
 */
export function quitAll(ms = 1500): Promise<void> {
  return Promise.all([...live].map((p) => new Promise<void>((resolve) => {
    if (p.exitCode !== null || p.signalCode !== null) return resolve();
    p.once('exit', () => resolve());
    // An engine its command already asked to quit has its pipe ended: nothing more is written to it.
    p.stdin.on('error', () => undefined);
    if (!p.stdin.writableEnded && !p.stdin.destroyed) {
      p.stdin.write('quit\n');
      p.stdin.end();
    }
    setTimeout(() => {
      p.kill();
      resolve();
    }, ms).unref();
  }))).then(() => undefined);
}

/**
 * An engine the pool hands searches to: `One` (a Stockfish process), or a fake in the tests (PLAN.md §5.258). A search whose
 * engine ended before it answered rejects with `EngineExited`, and the pool asks a new engine.
 */
export interface EngineProcess {
  readonly ready: Promise<string>;
  search(a: Ask): Promise<FoundLine[]>;
  quit(): void;
}

/** A search (or a start) whose engine process ended before it answered (§5.258): the pool starts another and asks it again. */
export class EngineExited extends Error {
  readonly engineExited = true;
}

/** How many times a search is asked again of a new engine after its engine ended (§5.258): past that the command stops, in words. */
export const ENGINE_RETRIES = 2;

/**
 * The event loop held while any search of any pool is waiting for an engine or running (PLAN.md §5.258). On the owner's PC
 * (Windows, 2026-12-06) `lint --since` ended at 48 of 81 comments with Node's "unsettled top-level await", and a batch's own
 * script on `createEngines` did the same with 270 searches queued until a `setInterval` of its own held the loop: Node had
 * found nothing open while searches waited, so nothing could ever answer them. An engine's process and its pipes should hold
 * the loop while it runs (they do on Linux), but a search must not depend on that: a timer that does nothing holds it from
 * the first search waiting to the last answered, whatever an engine's process does, and is let go as soon as none waits.
 */
let holding = 0;
let holder: ReturnType<typeof setInterval> | undefined;
function holdLoop(): () => void {
  if (holding++ === 0) holder = setInterval(() => undefined, 60_000);
  let done = false;
  return () => {
    if (done) return;
    done = true;
    if (--holding === 0 && holder) {
      clearInterval(holder);
      holder = undefined;
    }
  };
}

/** Searches waiting or running now, over every pool: what holds the loop (§5.258; 0 when none, and then nothing is held). */
export const searchesHeld = (): number => holding;

interface PoolState {
  engine: string;
  running: number;
  waiting: number;
  processes: number;
  exited: number;
  last?: string;
}
const pools = new Set<PoolState>();

/**
 * Every pool's searches as words, for a command that ended before its work was done (§5.258): "Stockfish (sf19): 2
 * search(es) running, 5 waiting, 4 engine process(es), 1 ended during a search (…)"; empty when no pool has anything.
 */
export function enginesText(): string {
  return [...pools]
    .filter((p) => p.running || p.waiting || p.exited)
    .map((p) => `Stockfish (${p.engine}): ${p.running} search(es) running, ${p.waiting} waiting for an engine, ${p.processes} engine process(es)${p.exited ? `, ${p.exited} ended during a search (the last: ${p.last})` : ''}`)
    .join('; ');
}

/** One engine process: one thread, one search at a time, the hash cleared before each. */
class One implements EngineProcess {
  private proc: ChildProcessWithoutNullStreams;
  private listener: ((line: string) => void) | undefined;
  private failed: ((e: Error) => void) | undefined;
  /** Why the process is gone (its exit code, or why it never started); undefined while it runs. */
  private gone: string | undefined;
  private quitting = false;
  /** The end of what it wrote on stderr, for the words when it ends (a wasm build's abort says why there). */
  private errTail = '';
  readonly ready: Promise<string>;
  private readonly label: string;

  constructor(kind: EngineKind, cmd?: { cmd: string; args: string[] }) {
    const { cmd: file, args } = cmd ?? command(kind);
    this.proc = spawn(file, args);
    this.label = `Stockfish (${kind}${this.proc.pid ? `, pid ${this.proc.pid}` : ''})`;
    live.add(this.proc);
    // A process that ends, or never starts, while a search waits on it: that search is told (§5.258), never left waiting with
    // nothing that could answer it. A write to its pipe after it ended is no crash of the command.
    const end = (why: string) => {
      live.delete(this.proc);
      if (this.gone) return;
      this.gone = why;
      const f = this.failed;
      this.listener = undefined;
      this.failed = undefined;
      f?.(new EngineExited(`${this.label} ${why}${this.errTail.trim() ? `; its last words on stderr: ${this.errTail.trim().split(/\r?\n/).slice(-2).join(' / ')}` : ''}`));
    };
    this.proc.on('exit', (code, signal) => end(this.quitting ? 'was quit' : `ended during a search (exit code ${code ?? 'none'}${signal ? `, signal ${signal}` : ''})`));
    this.proc.on('error', (e) => end(`could not be run: ${e.message}`));
    this.proc.stdin.on('error', () => undefined);
    this.proc.stderr.on('data', (c: Buffer) => {
      this.errTail = (this.errTail + c.toString('utf8')).slice(-400);
    });
    createInterface({ input: this.proc.stdout }).on('line', (line) => this.listener?.(line));
    let name: string = kind;
    this.ready = this.until(
      (l) => l === 'readyok',
      (l) => {
        if (l.startsWith('id name ')) name = l.slice('id name '.length).trim();
      },
    ).then(() => name);
    // Rejected only when the process ended: whoever waits on it is told; nobody waiting is no unhandled rejection.
    this.ready.catch(() => undefined);
    this.send('uci\nsetoption name Threads value 1\nsetoption name Hash value 64\nisready\n');
  }

  private send(text: string): void {
    if (this.gone || this.proc.stdin.writableEnded || this.proc.stdin.destroyed) return;
    this.proc.stdin.write(text);
  }

  private until(done: (line: string) => boolean, each?: (line: string) => void): Promise<string> {
    return new Promise((resolve, reject) => {
      if (this.gone) {
        reject(new EngineExited(`${this.label} ${this.gone}`));
        return;
      }
      this.failed = reject;
      this.listener = (line) => {
        each?.(line);
        if (done(line)) {
          this.listener = undefined;
          this.failed = undefined;
          resolve(line);
        }
      };
    });
  }

  async search(a: Ask): Promise<FoundLine[]> {
    if (this.quitting) throw new Error(`${this.label} was quit: no more searches`);
    await this.ready;
    const turn = positionOf(a.fen).turn;
    const lines = a.lines ?? 1;
    const ok = this.until((l) => l === 'readyok');
    this.send(`setoption name MultiPV value ${lines}\nucinewgame\nisready\n`);
    await ok;
    // The engine prints every line each time one of them is done, the ones not yet searched at the
    // new depth with the depth before's score: the last print of each is its view when it stopped,
    // every line another move.
    const latest = new Map<number, FoundLine>();
    const best = this.until(
      (l) => parseBestmove(l) !== undefined,
      (l) => {
        const info = parseInfo(l, turn);
        if (!info || info.bound || !info.pv.length) return;
        latest.set(info.multipv, { score: info.score, pv: info.pv, depth: info.depth });
      },
    );
    this.send(`position fen ${a.fen}\ngo nodes ${a.nodes}${a.moves?.length ? ` searchmoves ${a.moves.join(' ')}` : ''}\n`);
    await best;
    return [...latest.entries()].sort((x, y) => x[0] - y[0]).map(([, b]) => b);
  }

  quit(): void {
    this.quitting = true;
    this.send('quit\n');
    if (!this.proc.stdin.writableEnded) this.proc.stdin.end();
    setTimeout(() => this.proc.kill(), 200).unref();
  }
}

export interface Engines {
  /** The engine's own name ("Stockfish 16"), known once the first has started. */
  name(): Promise<string>;
  search(a: Ask): Promise<FoundLine[]>;
  /** Searches answered from the disk, and searches run. */
  counts(): { cached: number; searched: number };
  quit(): void;
}

/**
 * `size` engines (the machine's cores by default) answering in turn, with the answers kept in
 * `cacheDir` (none kept without one). `engine`: `sf19` unless another is asked. `make` (the tests,
 * §5.258) makes the engines in place of Stockfish's processes; `command` runs another program as one
 * (a fake UCI engine in the tests).
 */
export function createEngines(o: { size?: number; cacheDir?: string; engine?: EngineKind; make?: () => EngineProcess; command?: { cmd: string; args: string[] } } = {}): Engines {
  const size = Math.max(1, o.size ?? availableParallelism());
  const kind = o.engine ?? 'sf19';
  const idle: EngineProcess[] = [];
  const all: EngineProcess[] = [];
  const waiting: { ok: (e: EngineProcess) => void; no: (e: Error) => void }[] = [];
  const counts = { cached: 0, searched: 0 };
  const state: PoolState = { engine: kind, running: 0, waiting: 0, processes: 0, exited: 0 };
  pools.add(state);
  let quit = false;
  const make = (): EngineProcess => {
    const made = o.make ? o.make() : new One(kind, o.command);
    all.push(made);
    state.processes = all.length;
    return made;
  };
  const take = (): Promise<EngineProcess> => {
    if (quit) return Promise.reject(new Error(`the ${kind} engines were quit: no more searches`));
    const e = idle.pop();
    if (e) return Promise.resolve(e);
    if (all.length < size) return Promise.resolve(make());
    state.waiting++;
    return new Promise((resolve, reject) => waiting.push({
      ok: (got) => {
        state.waiting--;
        resolve(got);
      },
      no: (e) => {
        state.waiting--;
        reject(e);
      },
    }));
  };
  const give = (e: EngineProcess) => {
    const next = waiting.shift();
    if (next) next.ok(e);
    else idle.push(e);
  };
  // An engine that ended is never handed out again; a search waiting for one gets a new engine in its place (§5.258), or it
  // would wait for ever for an engine nobody gives back.
  const drop = (e: EngineProcess) => {
    const i = all.indexOf(e);
    if (i >= 0) all.splice(i, 1);
    state.processes = all.length;
    if (waiting.length && !quit) waiting.shift()!.ok(make());
  };
  /** `fn` on an engine of the pool, asked again of a new one when its engine ended before it answered (§5.258). */
  const withEngine = async <T>(fn: (e: EngineProcess) => Promise<T>): Promise<T> => {
    const release = holdLoop();
    try {
      for (let tries = 0; ; tries++) {
        const e = await take();
        state.running++;
        try {
          const got = await fn(e);
          state.running--;
          give(e);
          return got;
        } catch (err) {
          state.running--;
          if (!(err instanceof EngineExited) || quit) {
            if (!(err instanceof EngineExited)) give(e);
            else drop(e);
            throw err;
          }
          drop(e);
          state.exited++;
          state.last = err.message;
          if (tries >= ENGINE_RETRIES) throw new Error(`${err.message}. Its search was asked of ${tries + 1} engine(s) in turn, and each ended before it answered: the command stops here (PLAN.md §5.258).`);
          process.stderr.write(`engine: ${err.message}; its search is asked again of a new engine (PLAN.md §5.258)\n`);
        }
      }
    } finally {
      release();
    }
  };
  let named: Promise<string> | undefined;
  const name = () => {
    named ??= withEngine((e) => e.ready);
    return named;
  };
  return {
    name,
    counts: () => ({ ...counts }),
    async search(a) {
      const file = o.cacheDir ? join(o.cacheDir, `${answerKey(buildOf(kind), a)}.json`) : undefined;
      if (file && existsSync(file)) {
        try {
          const hit = JSON.parse(readFileSync(file, 'utf8')) as KeptAnswer;
          if (hit.b === buildOf(kind) && Array.isArray(hit.v)) {
            counts.cached++;
            return hit.v;
          }
        } catch {
          // A file half written by a stopped run: search again.
        }
      }
      const found = await withEngine((e) => e.search(a));
      counts.searched++;
      if (file) {
        const build = buildOf(kind);
        mkdirSync(o.cacheDir!, { recursive: true });
        const tmp = `${file}.${process.pid}.tmp`;
        writeFileSync(tmp, JSON.stringify({ b: build, t: today(), v: found } satisfies KeptAnswer));
        renameSync(tmp, file);
      }
      return found;
    },
    quit: () => {
      quit = true;
      // A search still waiting for an engine is told, not left holding the loop (§5.258).
      for (const w of waiting.splice(0)) w.no(new Error(`the ${kind} engines were quit: no more searches`));
      all.forEach((e) => e.quit());
      pools.delete(state);
    },
  };
}

/**
 * A pool made when first asked and quit between a command's steps (its processes ended while other work runs), then made
 * again when a later step asks: `grow` quits Stockfish 19 after growing and grows again when the judge or a bad line end
 * adds positions (the batch h4-plan-2026-12-16: the pool quit after the first loop and handed out again, "the sf19
 * engines were quit: no more searches", every grow stopped). `counts` add up over every pool it made.
 */
export function reusablePool(make: () => Engines): { get(): Engines; quit(): void; counts(): { cached: number; searched: number }; made(): number } {
  let pool: Engines | undefined;
  let made = 0;
  const done = { cached: 0, searched: 0 };
  return {
    get: () => {
      if (!pool) {
        pool = make();
        made++;
      }
      return pool;
    },
    quit: () => {
      if (!pool) return;
      const c = pool.counts();
      done.cached += c.cached;
      done.searched += c.searched;
      pool.quit();
      pool = undefined;
    },
    counts: () => {
      const c = pool?.counts() ?? { cached: 0, searched: 0 };
      return { cached: done.cached + c.cached, searched: done.searched + c.searched };
    },
    made: () => made,
  };
}

/** A score as the win chance of `side`, 0 to 100 (Lichess's curve, as the app's eval bar). */
export const winPct = (score: Score, side: 'white' | 'black'): number => (side === 'white' ? whiteShare(score) : 100 - whiteShare(score));

/** A score in pawns from White's side as text: "+0.62", "-1.20", "#3", "-#2". */
export function pawns(score: Score): string {
  if (score.mate !== undefined) return score.mate === 0 ? '#0' : `${score.mate > 0 ? '' : '-'}#${Math.abs(score.mate)}`;
  const v = score.cp / 100;
  return v > 0 ? `+${v.toFixed(2)}` : v.toFixed(2);
}

/**
 * Our move scoring this much or more from our side at the tool's fixed node count (pawns x 100): the
 * position stays won by a wide margin whatever the better move would add, and a gap to that move is
 * read as no finding (`WON`, PLAN.md §5.230). At a million nodes two winning moves were three times
 * apart by a flag or a WEAK and level, or nearly, at depth 22 (2026-11-29: 12. c3 and 12. Kf2,
 * +3.61/+4.96 against 0.12 apart; 11. Qf3 and 11. Ne2, 5.2 win% against 3.1; 10. a3 and 10. c4, 7.7
 * win% against +2.50/+2.60), and one of them cost a batch a round.
 */
export const WON_CP = 200;

/** A score as centipawns from White's side, a mate as ±(10000 − moves), for telling which move is ahead. */
export const cpOf = (score: Score): number => (score.mate !== undefined ? (score.mate === 0 ? 0 : Math.sign(score.mate) * (10000 - Math.abs(score.mate))) : score.cp);
