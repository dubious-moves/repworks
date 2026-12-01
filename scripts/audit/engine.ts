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

/** One engine process: one thread, one search at a time, the hash cleared before each. */
class One {
  private proc: ChildProcessWithoutNullStreams;
  private listener: ((line: string) => void) | undefined;
  readonly ready: Promise<string>;

  constructor(kind: EngineKind) {
    const { cmd, args } = command(kind);
    this.proc = spawn(cmd, args);
    live.add(this.proc);
    this.proc.on('exit', () => live.delete(this.proc));
    createInterface({ input: this.proc.stdout }).on('line', (line) => this.listener?.(line));
    let name: string = kind;
    this.ready = this.until(
      (l) => l === 'readyok',
      (l) => {
        if (l.startsWith('id name ')) name = l.slice('id name '.length).trim();
      },
    ).then(() => name);
    this.proc.stdin.write('uci\nsetoption name Threads value 1\nsetoption name Hash value 64\nisready\n');
  }

  private until(done: (line: string) => boolean, each?: (line: string) => void): Promise<string> {
    return new Promise((resolve) => {
      this.listener = (line) => {
        each?.(line);
        if (done(line)) {
          this.listener = undefined;
          resolve(line);
        }
      };
    });
  }

  async search(a: Ask): Promise<FoundLine[]> {
    await this.ready;
    const turn = positionOf(a.fen).turn;
    const lines = a.lines ?? 1;
    this.proc.stdin.write(`setoption name MultiPV value ${lines}\nucinewgame\nisready\n`);
    await this.until((l) => l === 'readyok');
    // The engine prints every line each time one of them is done, the ones not yet searched at the
    // new depth with the depth before's score: the last print of each is its view when it stopped,
    // every line another move.
    const latest = new Map<number, FoundLine>();
    this.proc.stdin.write(`position fen ${a.fen}\ngo nodes ${a.nodes}${a.moves?.length ? ` searchmoves ${a.moves.join(' ')}` : ''}\n`);
    await this.until(
      (l) => parseBestmove(l) !== undefined,
      (l) => {
        const info = parseInfo(l, turn);
        if (!info || info.bound || !info.pv.length) return;
        latest.set(info.multipv, { score: info.score, pv: info.pv, depth: info.depth });
      },
    );
    return [...latest.entries()].sort((x, y) => x[0] - y[0]).map(([, b]) => b);
  }

  quit(): void {
    this.proc.stdin.write('quit\n');
    this.proc.stdin.end();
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
 * `cacheDir` (none kept without one). `engine`: `sf19` unless another is asked.
 */
export function createEngines(o: { size?: number; cacheDir?: string; engine?: EngineKind } = {}): Engines {
  const size = Math.max(1, o.size ?? availableParallelism());
  const idle: One[] = [];
  const all: One[] = [];
  const waiting: ((e: One) => void)[] = [];
  const counts = { cached: 0, searched: 0 };
  const take = (): Promise<One> => {
    const e = idle.pop();
    if (e) return Promise.resolve(e);
    if (all.length < size) {
      const made = new One(o.engine ?? 'sf19');
      all.push(made);
      return Promise.resolve(made);
    }
    return new Promise((resolve) => waiting.push(resolve));
  };
  const give = (e: One) => {
    const next = waiting.shift();
    if (next) next(e);
    else idle.push(e);
  };
  let named: Promise<string> | undefined;
  const name = () => {
    named ??= take().then((e) => e.ready.finally(() => give(e)));
    return named;
  };
  return {
    name,
    counts: () => ({ ...counts }),
    async search(a) {
      const build = buildOf(o.engine ?? 'sf19');
      const file = o.cacheDir ? join(o.cacheDir, `${answerKey(build, a)}.json`) : undefined;
      if (file && existsSync(file)) {
        try {
          const hit = JSON.parse(readFileSync(file, 'utf8')) as KeptAnswer;
          if (hit.b === build && Array.isArray(hit.v)) {
            counts.cached++;
            return hit.v;
          }
        } catch {
          // A file half written by a stopped run: search again.
        }
      }
      const e = await take();
      try {
        const found = await e.search(a);
        counts.searched++;
        if (file) {
          mkdirSync(o.cacheDir!, { recursive: true });
          const tmp = `${file}.${process.pid}.tmp`;
          writeFileSync(tmp, JSON.stringify({ b: build, t: today(), v: found } satisfies KeptAnswer));
          renameSync(tmp, file);
        }
        return found;
      } finally {
        give(e);
      }
    },
    quit: () => all.forEach((e) => e.quit()),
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
