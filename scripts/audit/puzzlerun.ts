#!/usr/bin/env node
// Puzzles mined from simulated games (PLAN.md §5.298; the logic is puzzles.ts, the games sim.ts/simrun.ts). Writes
// nothing to a study. Each step resumes from its own output file.
//
//   node scripts/audit/puzzlerun.ts tree --checkout ../repworks-data --study S --chapter C --roots roots.json --cache DIR
//     --ort-node DIR [--elo 2000] [--min-games 20] --out tree.json
//   node scripts/audit/puzzlerun.ts starts --tree tree.json [--min-reach 0] --out starts.json
//   node scripts/audit/puzzlerun.ts extract --games games.jsonl[.gz] --roots roots.json [--system H2] [--labels a,b]
//     [--scan-nodes 100000] [--nodes 1000000] [--engines 4] [--sf-cache DIR] [--width 8] [--seconds S] [--from <the games'
//     batch>] --out found.jsonl
//   node scripts/audit/puzzlerun.ts branch (extract's flags) --side black|white --ort-node DIR [--elo 1500] [--min-p 0.03]
//     [--alts 5] [--max-ply 30] --out found.jsonl
//     (extract and branch: [--hard-gate 0.7 --hard-elo 2000 --ort-node DIR], a candidate whose first move Maia plays that
//     often refused unsolved as `easy first move`, §5.302; branch: [--prescan-nodes 10000 --prescan-jump 15 --prescan-win 50],
//     a mistake scanned in full only where a scan at that node count finds the solver up that much and standing there)
//   node scripts/audit/puzzlerun.ts recheck --found found.jsonl[,more] [--nodes 1000000] [--sf-cache DIR] --out rechecked.jsonl
//   node scripts/audit/puzzlerun.ts fit --lichess lichess_db_puzzle.csv --ort-node DIR [--n 1500] [--elos …] --out fit.json
//   node scripts/audit/puzzlerun.ts refit --natural fit.json [--band band.json --band-range 1700-2600] [--old fit.json]
//     [--target 1900-2300] [--at-least 1800] [--k 5] --out fit2.json
//   node scripts/audit/puzzlerun.ts verify --from <batch>/puzzles.json [--n 20 | --ids a,b] [--nodes 5000000] [--out F]
//   node scripts/audit/puzzlerun.ts rate --found found.jsonl[,more.jsonl] --ort-node DIR [--elos 1100,1400,1700,2000,2300]
//     --out rated.jsonl
//   node scripts/audit/puzzlerun.ts export --found F[,F2] --rated R[,R2] --fit fit.json --tree tree.json --roots R[,R2]
//     --games G[,G2] --batch NAME [--keep 1900-2300] --dir OUT
//   node scripts/audit/puzzlerun.ts app-export --from <batch folder>/puzzles.json --study S --chapter C --out <data repo>
//     [--merge]
//
// Stockfish is the binary STOCKFISH names (`apt-get install stockfish`), one thread, a fixed node count: a scan of every
// position at --scan-nodes, the solution's searches (MultiPV 2) at --nodes. Maia 3 23M with onnxruntime-node from
// --ort-node (installed there with `npm i --ignore-scripts onnxruntime-node`, not a dependency of this repo).
//
// `tree`: every position of the chapter at or below the roots (roots.json from `simrun.ts roots`, or any file with a
// `roots` list of {key, reach}), with its reach: a root's from the file, below it the explorer's shares where a position
// has --min-games games (a local index with --explorer, else Lichess's with LICHESS_TOKEN, or the cache alone), Maia's
// policy at --elo where it has fewer. `branch`: mistakes tried beside each game's own moves: at every position where
// --side moves within --max-ply plies of the game's start and the other side is not already winning, Maia's moves at
// --elo of --min-p or more (the --alts likeliest, the game's own move left out), each played and judged as a mistake;
// a puzzle keeps the mistake's chance (its game line's label gains `+alt-<side><elo>`). `recheck`: every found puzzle
// solved again by the rules as they stand (after a change of the rules; a stricter rule can only drop or shorten a
// puzzle, so the games need no new scan). `starts`: the tree's positions after a move of ours (line ends among them) as
// `simrun.ts run --roots` starts, each with its reach. `extract`: every game's puzzles (Lichess's puzzler rules), a line
// a game. `fit`: Lichess puzzles of known rating (the published CSV: rating deviation 80 or less, 500 plays or more,
// opening or middlegame), Maia's chances at each rating, and the least-squares fit of their rating on them. `rate`: Maia's
// chance of each solver move at each rating. `export`: the puzzles deduplicated by position, each with its anchor (the
// last position of the tree the game passed), rating estimate and themes: puzzles.json, white.pgn, black.pgn and the
// yield by setting (stats.json); --keep LO-HI keeps only the puzzles whose estimate lands there (§5.302). `refit` (§5.302):
// the rating's second form (puzzles.ts RATING_TERMS: Maia's chances at 1100 and 2600 beside the first form's terms, the
// line's quiet moves and checks, the legal moves, a mate) fitted by least squares on `fit` files (--elos
// 1100,1400,1700,2000,2300,2600; `fit --rows A-B` keeps a sample apart, `--ratings LO-HI` samples a band), a band's
// sample weighted to keep the natural mix, checked by k folds: the precision in --target (truly --at-least or more),
// the recall, the error, and the ranking inside the band. `verify`: a sample of a batch's puzzles searched again at 5M
// nodes (the solution's move the best and an only move, no defence that holds, the end still winning). `app-export` (§5.299): the app's file, `puzzles/<study id>.json` in the data repo
// checkout --out (the owner's format of 2026-12-19, core/puzzles/mined.ts), both colours, `color` "w" or "b", each
// puzzle's anchor checked against the chapter as it stands there: one whose anchor is no longer a position of the
// chapter is dropped and named. The file is replaced whole, or with --merge (§5.302) the batch's puzzles are added to the
// one there: its puzzles kept (of this chapter only where the anchor still is a position of it, the rest dropped and
// named), the new ones added unless their id is there already, `batch` the list of the batches and each puzzle naming
// its own; a file there that does not read whole is never rewritten. Read back by the app's own parser. Exit 0; 2 on a
// stop.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { Chess, type Position } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSan, parseSan } from 'chessops/san';
import { positionKeyOf } from '../../src/core/chess/positionKey.ts';
import { createMaiaBatch, type MaiaBatch } from '../../src/core/maia/batch.ts';
import { clampElo } from '../../src/core/maia/encode.ts';
import { readStudy, openSide } from '../data-repo.ts';
import { explorerSetting, EXPLORER_ENV, openSource, sourceText } from '../explorer-source.ts';
import { closeFetch, exitWhenWritten } from '../exit.ts';
import { createEngines, quitAll, type Engines } from './engine.ts';
import { createLookups, nodeHttp, type Lookups } from './lookups.ts';
import { appFile, mergeAppFile, bandCheck, leastSquares, lineShape, onlyMove, rateTerms, ratingTerms, RATING_ELOS, RATING_TERMS, branchesOf, features, fitRating, linePositions, povCp, solve, moveOf, posOf, fenOf, puzzleId, puzzlesOf, ratingOf, solveChance, stdUci, themesOf, pgnEvent, type Found, type PuzzleEngine, type RatingFit } from './puzzles.ts';
import type { Rec, Root } from './sim.ts';
import { findChapter, sansOf, sideOf, visits, type Colour } from './study.ts';
import { startPosition } from '../../src/core/study/tree.ts';
import { parseMinedPuzzles } from '../../src/core/puzzles/mined.ts';
import { minedPuzzlesPath } from '../../src/core/data/layout.ts';
import type { BandCheck, BatchPuzzle } from './puzzles.ts';
import { spearman as spearmanOf } from './puzzles.ts';

const argv = process.argv.slice(2);
const cmd = argv[0];
const flags = new Map<string, string>();
for (let i = 1; i < argv.length; i++) {
  const a = argv[i]!;
  if (!a.startsWith('--')) continue;
  const v = argv[i + 1] !== undefined && !argv[i + 1]!.startsWith('--') ? argv[++i]! : '';
  flags.set(a.slice(2), v);
}
const say = (t: string) => console.log(t);
const note = (t: string) => console.error(t);
function stop(t: string): never {
  note(`puzzles: ${t}`);
  process.exit(2);
}
const need = (k: string): string => flags.get(k) || stop(`--${k} is needed (the head of scripts/audit/puzzlerun.ts)`);
const num = (k: string, d: number): number => (flags.has(k) ? Number(flags.get(k)) : d);
const nums = (k: string, d: number[]): number[] => (flags.has(k) ? flags.get(k)!.split(',').map(Number) : d);
const home = (p: string) => p.replace(/^~(?=$|[\\/])/, process.env['HOME'] ?? process.env['USERPROFILE'] ?? '~');
const files = (k: string): string[] => need(k).split(',').map((f) => home(f.trim())).filter(Boolean);

function readText(path: string): string {
  const buf = readFileSync(path);
  return path.endsWith('.gz') ? gunzipSync(buf).toString('utf8') : buf.toString('utf8');
}
function readJsonl<T>(path: string): T[] {
  if (!existsSync(path)) return [];
  return readText(path)
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as T);
}

/* ------------------------------------------------------------------ engines and Maia */

let scanPool: Engines | undefined;
let bestPool: Engines | undefined;
function engine(): PuzzleEngine {
  if (!process.env['STOCKFISH']) stop('STOCKFISH names no binary (apt-get install stockfish gives /usr/games/stockfish)');
  scanPool ??= createEngines({ size: num('engines', 4), engine: 'native' });
  bestPool ??= createEngines({ size: num('engines', 4), engine: 'native', ...(flags.has('sf-cache') ? { cacheDir: home(flags.get('sf-cache')!) } : {}) });
  const scanNodes = num('scan-nodes', 100_000);
  const nodes = num('nodes', 1_000_000);
  // --hard-gate P (§5.302): a candidate whose first move (the engine's best at the scan's node count) Maia plays P or more
  // of the time at --hard-elo (any mating move where it mates in one) is refused unsolved (`easy first move`); its
  // solution's searches are the cost a hard-puzzle run saves.
  const gate = flags.has('hard-gate') ? num('hard-gate', 0.7) : undefined;
  const gateElo = num('hard-elo', 2000);
  return {
    scan: async (fen) => (await scanPool!.search({ fen, nodes: scanNodes }))[0]?.score ?? { cp: 0 },
    best: async (fen, n) => (await bestPool!.search({ fen, nodes, lines: n })).filter((l) => l.pv[0]).map((l) => ({ score: l.score, move: l.pv[0]! })),
    ...(flags.has('prescan-nodes') ? { prescan: { scan: async (fen: string) => (await scanPool!.search({ fen, nodes: num('prescan-nodes', 10_000) }))[0]?.score ?? { cp: 0 }, jump: num('prescan-jump', 15), win: num('prescan-win', 50) } } : {}),
    // The gate's first move: the engine's best at the scan's node count (cheap; the solution's search decides the move).
    ...(gate !== undefined
      ? {
          hardEnough: async (fen: string) => {
            const top = (await scanPool!.search({ fen, nodes: scanNodes }))[0];
            const pos = posOf(fen);
            const m = top?.pv[0] ? moveOf(pos, top.pv[0]) : undefined;
            if (!top || !m) return true;
            const mateInOne = top.score.mate !== undefined && top.score.mate === (pos.turn === 'white' ? 1 : -1);
            return (await moveChance(pos, [], gateElo, stdUci(pos, m), mateInOne)) < gate;
          },
        }
      : {}),
  };
}

const opened: { release?(): Promise<void> }[] = [];
let batch: MaiaBatch | undefined;
function maia(): MaiaBatch {
  if (batch) return batch;
  const dir = flags.get('ort-node') ?? stop('--ort-node <folder with node_modules/onnxruntime-node> is needed for Maia 3');
  const ortNode = createRequire(join(resolve(home(dir)), 'x.js'))('onnxruntime-node');
  const session = ortNode.InferenceSession.create(join(import.meta.dirname, '..', '..', 'vendor', 'maia', 'maia3-23m.onnx'), { intraOpNumThreads: num('maia-threads', 4), extra: { session: { intra_op: { allow_spinning: '0' } } } }).then((s: { release?(): Promise<void> }) => {
    opened.push(s);
    return s;
  });
  batch = createMaiaBatch({
    history: true,
    maxBatch: num('maia-batch', 64),
    memo: 100_000,
    run: async (tokens, elos, n) => {
      const s = await session;
      const o = await s.run({ tokens: new ortNode.Tensor('float32', tokens, [n, 64, 96]), elo_self: new ortNode.Tensor('float32', elos, [n]), elo_oppo: new ortNode.Tensor('float32', Float32Array.from(elos), [n]) });
      return { moves: o['logits_move'].data, values: o['logits_value'].data };
    },
    defer: (fn) => setImmediate(fn),
  });
  return batch;
}

/** Maia's chance of a move (standard UCI) at a rating; at a mate's last move any mating move. Under Maia's floor: 0.0005. */
async function moveChance(pos: Position, before: readonly string[], elo: number, uci: string, anyMate: boolean): Promise<number> {
  const a = await maia().ask(pos, clampElo(elo), before.slice(-7));
  if (anyMate) {
    let p = 0;
    for (const m of a.policy) {
      const q = pos.clone();
      const mv = parseSan(q, m.san);
      if (!mv) continue;
      q.play(mv);
      if (q.isCheckmate()) p += m.prob;
    }
    if (p > 0) return p;
  }
  const hit = a.policy.find((m) => m.uci === uci || stdUci(pos, parseSan(pos, m.san)!) === uci);
  return hit ? hit.prob : 0.0005;
}

/** Maia's chance at each solver move of a puzzle, at each rating. `before`: the game's positions before the solver's, oldest first. */
async function chances(fen: string, moves: readonly string[], before: readonly string[], elos: readonly number[], mate: boolean): Promise<{ elo: number; probs: number[] }[]> {
  const { positions } = linePositions(fen, moves);
  return Promise.all(
    elos.map(async (elo) => {
      const probs: number[] = [];
      for (let i = 0; i < moves.length; i += 2) {
        const hist = [...before, ...positions.slice(0, i).map(fenOf)];
        probs.push(await moveChance(positions[i]!, hist, elo, moves[i]!, mate && i === moves.length - 1));
      }
      return { elo, probs };
    }),
  );
}

async function settle(): Promise<void> {
  scanPool?.quit();
  bestPool?.quit();
  await quitAll();
  for (const s of opened.splice(0)) await s.release?.().catch(() => undefined);
  look?.close();
  await closeFetch();
}

/* ------------------------------------------------------------------ tree and starts */

let look: Lookups | undefined;
let explorerWords = '';
async function lookups(): Promise<Lookups> {
  if (look) return look;
  const setting = explorerSetting([{ value: flags.get('explorer'), from: '--explorer' }, { value: process.env[EXPLORER_ENV], from: EXPLORER_ENV }]);
  let local;
  if (setting.kind === 'local') {
    const s = await openSource(setting, nodeHttp).catch((e: unknown) => stop(e instanceof Error ? e.message : String(e)));
    if (s.kind === 'local') local = s.index;
    explorerWords = sourceText(s);
  } else explorerWords = process.env['LICHESS_TOKEN'] ? "Lichess's explorer (his filter)" : "Lichess's explorer, from the cache alone";
  note(`Explorer: ${explorerWords}`);
  const token = process.env['LICHESS_TOKEN'] ?? '';
  look = createLookups({ cacheDir: home(need('cache')), token, offline: !local && !token, explorerDays: 3650, ...(local ? { local } : {}) });
  return look;
}

export interface TreeNode {
  key: string;
  fen: string;
  /** The positions before it from move 1 (FENs), and the line from move 1. */
  before: string[];
  line: string;
  /** How often a game of the repertoire's side reaches it, 0 to 1 (by this tree's order; the largest where met twice). */
  reach: number;
  /** After a move of ours (their move next), and whether the line ends there. */
  afterOurs: boolean;
  end: boolean;
  /** Our move there (the main move), where it is our turn. */
  move?: string;
  /** How the shares into it were read: games, Maia. */
  from: string;
}

async function treeCmd(): Promise<void> {
  const side = openSide(home(need('checkout'))) ?? stop('--checkout: not a data repo checkout');
  const study = readStudy(side.tree, side.where, need('study'));
  const ch = findChapter(study.chapters, need('chapter')) ?? stop(`no chapter ${flags.get('chapter')}`);
  const roots = (JSON.parse(readFileSync(home(need('roots')), 'utf8')) as { roots: { key: string; reach: number }[] }).roots;
  const rootReach = new Map(roots.map((r) => [r.key, r.reach]));
  const elo = num('elo', 2000);
  const minGames = num('min-games', 20);
  const l = await lookups();
  const shares = new Map<string, Promise<{ dist: Map<string, number>; from: string }>>();
  const shareAt = (pos: Position, before: readonly string[]) => {
    const key = positionKeyOf(pos);
    let p = shares.get(key);
    if (!p) {
      p = (async () => {
        const fen = makeFen(pos.toSetup());
        const a = await l.explorer(fen).catch(() => undefined);
        if (a && a.total >= minGames) {
          const dist = new Map<string, number>();
          for (const m of a.moves) {
            const mv = parseSan(pos, m.san);
            if (mv) dist.set(makeSan(pos, mv), ((m.white ?? 0) + (m.draws ?? 0) + (m.black ?? 0)) / a.total);
          }
          return { dist, from: 'games' };
        }
        const m = await maia().ask(pos, clampElo(elo), before.slice(-7));
        return { dist: new Map(m.policy.map((x) => [x.san, x.prob])), from: 'Maia' };
      })();
      shares.set(key, p);
    }
    return p;
  };
  // Walk the chapter; a node's reach is known once it lies at or below a root.
  const out = new Map<string, TreeNode>();
  const reachOf = new Map<string, number>();
  const all = [...visits(ch)];
  const rootLine = (path: readonly string[]) => {
    const p = Chess.default();
    return path.map((san) => {
      const fen = makeFen(p.toSetup());
      p.play(parseSan(p, san)!);
      return fen;
    });
  };
  for (const v of all) {
    const parentKey = v.path.length > 1 ? v.path.slice(0, -1).join(' ') : '';
    const beforeKey = positionKeyOf(v.before);
    const parentReach = reachOf.get(parentKey) ?? rootReach.get(beforeKey);
    if (parentReach === undefined) continue;
    let reach = parentReach;
    let from = 'ours';
    if (!v.ours) {
      const befores = rootLine(v.path.slice(0, -1));
      const s = await shareAt(v.before, befores);
      reach = parentReach * (s.dist.get(makeSan(v.before, parseSan(v.before, v.node.san)!)) ?? 0);
      from = s.from;
    }
    reachOf.set(v.path.join(' '), reach);
    const key = positionKeyOf(v.after);
    const main = v.ours ? undefined : v.node.children[0]?.san;
    const have = out.get(key);
    if (have && have.reach >= reach) continue;
    const before = rootLine(v.path);
    out.set(key, { key, fen: makeFen(v.after.toSetup()), before, line: lineFrom(v.path), reach, afterOurs: v.ours, end: v.ours && !v.node.children.length, ...(main ? { move: main } : {}), from });
  }
  // The roots themselves (the position where we move, from roots.json).
  for (const r of roots as (Root & { reach: number })[]) {
    if (out.has(r.key) || !r.fen) continue;
    out.set(r.key, { key: r.key, fen: r.fen, before: r.before ?? [], line: r.line ?? '', reach: r.reach, afterOurs: false, end: false, from: 'root' });
  }
  const nodes = [...out.values()].sort((a, b) => b.reach - a.reach);
  writeFileSync(home(need('out')), JSON.stringify({ chapter: ch.id, side: sideOf(ch), where: side.where, explorer: explorerWords, elo, minGames, nodes }, null, 1) + '\n');
  say(`tree: ${nodes.length} positions at or below ${roots.length} roots (${nodes.filter((n) => n.afterOurs).length} after a move of ours, ${nodes.filter((n) => n.end).length} line ends); shares from the games at ${[...shares.values()].length} positions asked`);
}

function lineFrom(path: readonly string[]): string {
  const p = Chess.default();
  const parts: string[] = [];
  path.forEach((san, i) => {
    if (i % 2 === 0) parts.push(`${i / 2 + 1}.`);
    parts.push(san);
    p.play(parseSan(p, san)!);
  });
  return parts.join(' ');
}

function startsCmd(): void {
  const tree = JSON.parse(readFileSync(home(need('tree')), 'utf8')) as { nodes: TreeNode[] };
  const min = num('min-reach', 0);
  const roots: Root[] = tree.nodes.filter((n) => n.afterOurs && n.reach > min).map((n) => ({ key: n.key, fen: n.fen, line: n.line, before: n.before, reach: n.reach, moves: [[]] }));
  writeFileSync(home(need('out')), JSON.stringify({ systems: [{ name: 'H2', where: 'tree' }], explorer: 'tree.json', roots }, null, 1) + '\n');
  say(`starts: ${roots.length} positions after a move of ours (${roots.filter((r) => tree.nodes.find((n) => n.key === r.key)?.end).length} line ends), reach ${(roots.reduce((s, r) => s + r.reach, 0) * 100).toFixed(3)}% summed`);
}

/* ------------------------------------------------------------------ extract */

interface GameLine {
  id: string;
  /** The batch whose games these are (--from). */
  from?: string;
  label: string;
  root: string;
  system: string;
  seed: number;
  scanned: number;
  probed: number;
  refused: Record<string, number>;
  skipped?: Record<string, number>;
  scores?: number[];
  /** Mistakes tried beside the game's own moves (`branch`): how many. */
  tried?: number;
  found: (Found & { before: string[] })[];
}

const gameId = (r: Rec) => `${r.label}|${r.root}|${r.system}|${r.seed}`;

async function extractCmd(branch = false): Promise<void> {
  const roots = new Map((JSON.parse(readFileSync(home(need('roots')), 'utf8')) as { roots: Root[] }).roots.map((r) => [r.key, r]));
  const labels = flags.has('labels') ? new Set(flags.get('labels')!.split(',')) : undefined;
  const system = flags.get('system');
  const games = files('games').flatMap((f) => readJsonl<Rec>(f)).filter((g) => (!system || g.system === system) && (!labels || labels.has(g.label)));
  const out = home(need('out'));
  const side = flags.get('side') === 'white' ? 'white' : 'black';
  const altElo = num('elo', 1500);
  const tag = branch ? `+alt-${side}${altElo}` : '';
  const idOf = (g: Rec) => gameId({ ...g, label: g.label + tag });
  const done = new Set(readJsonl<GameLine>(out).map((g) => g.id));
  const todo = games.filter((g) => !done.has(idOf(g)));
  const minP = num('min-p', 0.03);
  const maxAlts = num('alts', 5);
  const memo = new Map();
  note(`extract: ${games.length} games (${done.size} done before), scan at ${num('scan-nodes', 100_000).toLocaleString('en-US')} nodes, solutions at ${num('nodes', 1_000_000).toLocaleString('en-US')}`);
  const e = engine();
  const probe = new Map();
  const t0 = Date.now();
  let next = 0;
  let n = 0;
  let found = 0;
  let last = t0;
  const seconds = num('seconds', 0);
  const worker = async () => {
    while (next < todo.length) {
      if (seconds && Date.now() - t0 > seconds * 1000) return;
      const g = todo[next++]!;
      const root = roots.get(g.root) ?? stop(`a game's root is not in --roots: ${g.root}`);
      const fens = [root.fen];
      const ucis: string[] = [];
      const p = posOf(root.fen);
      for (const san of g.sans) {
        const mv = parseSan(p, san);
        if (!mv) break;
        ucis.push(stdUci(p, mv));
        p.play(mv);
        fens.push(fenOf(p));
      }
      const hist = [...root.before];
      const alternatives = async (fen: string, i: number) => {
        const pos = posOf(fen);
        const a = await maia().ask(pos, clampElo(altElo), [...hist, ...fens.slice(0, i)].slice(-7));
        return a.policy.filter((m) => m.prob >= minP).slice(0, maxAlts).map((m) => ({ uci: stdUci(pos, parseSan(pos, m.san)!), p: m.prob }));
      };
      const s = branch ? await branchesOf(fens, ucis, side, alternatives, e, undefined, probe, memo, num('max-ply', 30)) : await puzzlesOf(fens, ucis, e, undefined, probe, memo);
      const line: GameLine = {
        id: idOf(g),
        label: g.label + tag,
        ...(flags.has('from') ? { from: flags.get('from')! } : {}),
        root: g.root,
        system: g.system,
        seed: g.seed,
        scanned: s.scanned,
        probed: s.probed,
        refused: s.refused,
        skipped: s.skipped,
        ...('tried' in s ? { tried: s.tried as number } : { scores: s.scores }),
        found: s.found.map((f) => ({ ...f, before: [...hist, ...fens.slice(0, f.ply)].slice(-7) })),
      };
      appendFileSync(out, JSON.stringify(line) + '\n');
      n++;
      found += s.found.length;
      if (Date.now() - last > 60_000) {
        last = Date.now();
        note(`extract: ${n}/${todo.length} games in ${Math.round((Date.now() - t0) / 1000)} s, ${found} puzzles (with repeats)`);
      }
    }
  };
  await Promise.all(Array.from({ length: num('width', 8) }, worker));
  note(`extract: ${n} games in ${Math.round((Date.now() - t0) / 1000)} s, ${found} puzzles (with repeats)${n < todo.length ? `; ${todo.length - n} left (run again to go on)` : ''}`);
}

/* ------------------------------------------------------------------ recheck */

/** Every puzzle of the found files solved again by the rules as they stand (the engine's answers from --sf-cache where kept). */
async function recheckCmd(): Promise<void> {
  const out = home(need('out'));
  const e = engine();
  const probe = new Map<string, ReturnType<typeof solve>>();
  let kept = 0;
  let changed = 0;
  let dropped = 0;
  const lines: string[] = [];
  for (const f of files('found')) {
    for (const g of readJsonl<GameLine>(f)) {
      const found: GameLine['found'] = [];
      for (const p of g.found) {
        const key = `${p.fen}|${p.kind}`;
        let s = probe.get(key);
        if (!s) probe.set(key, (s = solve(p.fen, p.kind, e, undefined, new Set(), p.previousMove.slice(2, 4))));
        const r = await s;
        if ('refused' in r) {
          dropped++;
          continue;
        }
        if (r.moves.join(' ') !== p.moves.join(' ')) changed++;
        else kept++;
        found.push({ ...p, moves: r.moves, sans: r.sans, endCp: povCp(r.end, p.solver) });
      }
      lines.push(JSON.stringify({ ...g, found }));
    }
  }
  writeFileSync(out, lines.join('\n') + '\n');
  say(`recheck: ${kept} as they were, ${changed} with another solution, ${dropped} no longer puzzles (counted with repeats)`);
}

/* ------------------------------------------------------------------ fit and rate */

const ELOS = RATING_ELOS;

async function fitCmd(): Promise<void> {
  const rows = readFileSync(home(need('lichess')), 'utf8').split('\n').slice(1).filter(Boolean);
  const n = num('n', 1500);
  const elos = nums('elos', ELOS);
  // Rated reliably, from the opening or middlegame, spread over the scale: every k-th of those kept.
  // --rows A-B: only the data rows A to B (0 the first after the head), so a held-out set shares none with a fit's;
  // --ratings LO-HI: only puzzles rated LO to HI (a band's own sample).
  const [r0, r1] = (flags.get('rows') ?? '0-').split('-').map((x) => (x === '' ? Infinity : Number(x)));
  const [lo, hi] = (flags.get('ratings') ?? '0-9999').split('-').map(Number);
  const kept = rows
    .slice(r0 ?? 0, r1 === Infinity ? undefined : (r1 ?? 0) + 1)
    .map((l) => l.split(','))
    .filter((c) => Number(c[4]) <= 80 && Number(c[6]) >= 500 && /\b(opening|middlegame)\b/.test(c[7] ?? '') && Number(c[3]) >= lo! && Number(c[3]) <= hi!);
  const step = Math.max(1, Math.floor(kept.length / n));
  const pick = kept.filter((_, i) => i % step === 0).slice(0, n);
  note(`fit: ${pick.length} Lichess puzzles of ${kept.length} kept (rating deviation 80 or less, 500 plays or more, opening or middlegame), Maia at ${elos.join(', ')}`);
  const data: { id: string; rating: number; fen: string; moves: string[]; themes: string; f: ReturnType<typeof features>; byElo: { elo: number; probs: number[] }[] }[] = [];
  await Promise.all(
    pick.map(async (c) => {
      const pre = posOf(c[1]!);
      const ucis = c[2]!.split(' ');
      const m0 = moveOf(pre, ucis[0]!);
      if (!m0) return;
      const solverPos = pre.clone();
      solverPos.play(m0);
      const moves = ucis.slice(1);
      const mate = /\bmate\b/.test(c[7] ?? '');
      const byElo = await chances(fenOf(solverPos), moves, [c[1]!], elos, mate);
      data.push({ id: c[0]!, rating: Number(c[3]), fen: fenOf(solverPos), moves, themes: c[7] ?? '', f: features(byElo), byElo });
    }),
  );
  const fit = fitRating(data);
  writeFileSync(home(need('out')), JSON.stringify({ elos, fit, puzzles: data.sort((a, b) => (a.id < b.id ? -1 : 1)) }, null, 1) + '\n');
  say(`fit on ${fit.n} Lichess puzzles: rating = ${fit.a.toFixed(0)} + ${fit.b.toFixed(1)}·first + ${fit.c.toFixed(1)}·rest + ${fit.d.toFixed(1)}·moves; r ${fit.r.toFixed(2)}, mean absolute error ${fit.mae.toFixed(0)}`);
}


interface FitRow {
  id: string;
  rating: number;
  fen?: string;
  moves?: string[];
  themes?: string;
  f: { first: number; rest: number; moves: number };
  byElo: { elo: number; probs: number[] }[];
}

/**
 * The rating's second form (§5.302) fitted on `fit`'s Lichess puzzles: --natural a sample over the whole scale, --band
 * one of a band alone (--band-range), weighted so that together they keep the natural mix. Checked by --k folds: each
 * puzzle estimated by a fit that left it out, against its Lichess rating, for the second form, the first form refitted,
 * and --old's fit as it stands.
 */
function refitCmd(): void {
  const read = (f: string) => (JSON.parse(readFileSync(home(f), 'utf8')) as { puzzles: FitRow[] }).puzzles.filter((r) => r.fen && r.moves);
  const natural = read(need('natural'));
  const band = flags.has('band') ? read(flags.get('band')!) : [];
  const [blo, bhi] = (flags.get('band-range') ?? '1700-2600').split('-').map(Number) as [number, number];
  const [lo, hi] = (flags.get('target') ?? '1900-2300').split('-').map(Number) as [number, number];
  const atLeast = num('at-least', lo - 100);
  const inB = (r: number) => r >= blo && r <= bhi;
  const q = natural.filter((r) => inB(r.rating)).length / (natural.length || 1);
  const wBand = band.length && q ? natural.length / (natural.length + band.length / q) : 1;
  const rows = [...natural, ...band].map((r) => ({ r, w: band.length && inB(r.rating) ? wBand : 1, t: ratingTerms(r.byElo, lineShape(r.fen!, r.moves!), /\bmate\b/.test(r.themes ?? '')) }));
  const usable = rows.filter((x) => x.t);
  if (usable.length < 50) stop(`refit: ${usable.length} puzzles with Maia at 1100 and 2600 (fit --elos ${RATING_ELOS.join(',')})`);
  const k = num('k', 5);
  const old = flags.has('old') ? (JSON.parse(readFileSync(home(flags.get('old')!), 'utf8')) as { fit: RatingFit }).fit : undefined;
  const preds = { v2: [] as number[], first: [] as number[], old: [] as number[], y: [] as number[], w: [] as number[] };
  for (let fold = 0; fold < k; fold++) {
    const train = usable.filter((_, i) => i % k !== fold);
    const test = usable.filter((_, i) => i % k === fold);
    const coef = leastSquares(train.map((x) => x.t!), train.map((x) => x.r.rating), train.map((x) => x.w));
    const first = fitRating(train.map((x) => ({ f: features(x.r.byElo.filter((e) => e.elo <= 2300)), rating: x.r.rating })));
    for (const x of test) {
      const f = features(x.r.byElo.filter((e) => e.elo <= 2300));
      preds.v2.push(x.t!.reduce((s, v, i) => s + v * coef[i]!, 0));
      preds.first.push(ratingOf(f, first));
      if (old) preds.old.push(ratingOf(f, old));
      preds.y.push(x.r.rating);
      preds.w.push(x.w);
    }
  }
  const b = { lo, hi, atLeast };
  const check = { v2: bandCheck(preds.v2, preds.y, preds.w, b), first: bandCheck(preds.first, preds.y, preds.w, b), ...(old ? { old: bandCheck(preds.old, preds.y, preds.w, b) } : {}) };
  // Within the band's own puzzles: how well each ranks them.
  const tb = preds.y.map((y, i) => i).filter((i) => inB(preds.y[i]!));
  const within = (p: number[]) => Math.round(spearmanOf(tb.map((i) => p[i]!), tb.map((i) => preds.y[i]!)) * 1000) / 1000;
  const coef = leastSquares(usable.map((x) => x.t!), usable.map((x) => x.r.rating), usable.map((x) => x.w));
  const first = fitRating(natural.map((r) => ({ f: features(r.byElo.filter((e) => e.elo <= 2300)), rating: r.rating })));
  const fit: RatingFit = { ...first, v2: { terms: [...RATING_TERMS], coef, n: usable.length } };
  writeFileSync(home(need('out')), JSON.stringify({ elos: RATING_ELOS, fit, target: b, bandRange: [blo, bhi], bandWeight: wBand, natural: natural.length, band: band.length, check, withinBand: { v2: within(preds.v2), first: within(preds.first), ...(old ? { old: within(preds.old) } : {}) }, ids: usable.map((x) => x.r.id) }, null, 1) + '\n');
  say(`refit on ${usable.length} Lichess puzzles (${natural.length} over the scale, ${band.length} rated ${blo} to ${bhi}, weighted ${wBand.toFixed(3)} to keep the natural mix); ${k} folds, each puzzle estimated by a fit that left it out:`);
  for (const [name, c] of Object.entries(check) as [string, BandCheck][]) {
    say(`  ${name.padEnd(5)} mean absolute error ${c.mae}, rank correlation ${c.spearman}; estimated ${lo} to ${hi}: ${c.inBand} puzzles, ${c.precision}% truly ${atLeast}+ and ${c.inside}% truly in the band; of those truly in the band ${c.recall}% estimated in it; by the estimate's 100 points: ${c.bySub.map((s) => `${s.from} ${s.precision}% (${s.n})`).join(', ')}`);
  }
  say(`  ranking inside ${blo} to ${bhi}: ${Object.entries({ v2: within(preds.v2), first: within(preds.first), ...(old ? { old: within(preds.old) } : {}) }).map(([n, v]) => `${n} ${v}`).join(', ')}`);
}

interface Rated {
  id: string;
  byElo: { elo: number; probs: number[] }[];
}

async function rateCmd(): Promise<void> {
  const out = home(need('out'));
  const done = new Set(readJsonl<Rated>(out).map((r) => r.id));
  const elos = nums('elos', ELOS);
  const todo = new Map<string, Found & { before: string[] }>();
  for (const f of files('found')) for (const g of readJsonl<GameLine>(f)) for (const p of g.found) {
    const id = puzzleId(p.fen, p.moves[0]!);
    if (!done.has(id) && !todo.has(id)) todo.set(id, p);
  }
  note(`rate: ${todo.size} puzzles to rate (${done.size} rated before), Maia at ${elos.join(', ')}`);
  await Promise.all(
    [...todo.entries()].map(async ([id, p]) => {
      const byElo = await chances(p.fen, p.moves, p.before, elos, p.kind === 'mate');
      appendFileSync(out, JSON.stringify({ id, byElo }) + '\n');
    }),
  );
  say(`rate: ${todo.size} rated`);
}

/* ------------------------------------------------------------------ export */

export interface Mined {
  id: string;
  /** puzzle-explorer-data's body fields: the solver's position, the moves (the solver's first), the position before and the mistake. */
  fen: string;
  moves: string[];
  previousFen: string;
  previousMove: string;
  rating: number;
  themes: string[];
  /** Ours: who solves, the SAN, Maia's chance of the whole line at each rating, the anchor and the source game. */
  solver: 'white' | 'black';
  sans: string[];
  previousSan: string;
  kind: 'mate' | 'advantage';
  winBefore: number;
  winAfter: number;
  endCp: number;
  /** A mistake tried beside the game's own move (`branch`): Maia's chance of it at the rating tried. */
  mistakeChance?: number;
  maia: Record<string, number>;
  anchor: { key: string; line: string; reach: number; oneIn: number; end: boolean; pliesAfter: number } | null;
  source: { batch: string; label: string; system: string; seed: number; root: string; ply: number; game: string; repeats: number };
}

function exportCmd(): void {
  const batchName = need('batch');
  const fit = (JSON.parse(readFileSync(home(need('fit')), 'utf8')) as { fit: RatingFit }).fit;
  const tree = JSON.parse(readFileSync(home(need('tree')), 'utf8')) as { nodes: TreeNode[]; chapter: string; side?: Colour };
  const byKey = new Map(tree.nodes.map((n) => [n.key, n]));
  const rated = new Map<string, Rated>();
  for (const f of files('rated')) for (const r of readJsonl<Rated>(f)) rated.set(r.id, r);
  const rootsByKey = new Map<string, Root>();
  for (const f of files('roots')) for (const r of (JSON.parse(readFileSync(f, 'utf8')) as { roots: Root[] }).roots) rootsByKey.set(r.key, r);
  const gamesById = new Map<string, Rec>();
  if (flags.has('games')) for (const f of files('games')) for (const g of readJsonl<Rec>(f)) gamesById.set(gameId(g), g);
  const lines = files('found').flatMap((f) => readJsonl<GameLine>(f));
  const puzzles = new Map<string, Mined>();
  const stats = new Map<string, { games: number; scanned: number; probed: number; found: number; white: Set<string>; black: Set<string>; anchors: Set<string> }>();
  for (const g of lines) {
    const st = stats.get(g.label) ?? { games: 0, scanned: 0, probed: 0, found: 0, white: new Set(), black: new Set(), anchors: new Set() };
    stats.set(g.label, st);
    st.games++;
    st.scanned += g.scanned;
    st.probed += g.probed;
    const root = rootsByKey.get(g.root);
    const rec = gamesById.get(g.id.replace(/\+alt-[a-z]+\d+(?=\|)/, ''));
    for (const p of g.found) {
      st.found++;
      const id = puzzleId(p.fen, p.moves[0]!);
      (p.solver === 'white' ? st.white : st.black).add(id);
      const have = puzzles.get(id);
      if (have) {
        have.source.repeats++;
        if (have.anchor) st.anchors.add(have.anchor.key);
        continue;
      }
      // The anchor: the last position of the tree the game passed through before the mistake.
      let anchor: Mined['anchor'] = null;
      if (root && rec) {
        const pos = posOf(root.fen);
        const keys = [positionKeyOf(pos)];
        for (const san of rec.sans.slice(0, p.ply - 1)) {
          const mv = parseSan(pos, san);
          if (!mv) break;
          pos.play(mv);
          keys.push(positionKeyOf(pos));
        }
        for (let k = keys.length - 1; k >= 0; k--) {
          const n = byKey.get(keys[k]!);
          if (n) {
            anchor = { key: n.key, line: n.line, reach: n.reach, oneIn: n.reach > 0 ? Math.round(1 / n.reach) : 0, end: n.end, pliesAfter: keys.length - 1 - k };
            break;
          }
        }
      }
      if (anchor) st.anchors.add(anchor.key);
      const r = rated.get(id);
      const maiaAt: Record<string, number> = {};
      for (const e of r?.byElo ?? []) maiaAt[String(e.elo)] = Math.round(solveChance(e.probs) * 1000) / 1000;
      const game = root && rec ? `${root.line} ${movetextFrom(root.fen, rec.sans, !!root.line)}`.trim() : '';
      puzzles.set(id, {
        id,
        fen: p.fen,
        moves: p.moves,
        previousFen: p.previousFen,
        previousMove: p.previousMove,
        rating: r ? rateTerms(ratingTerms(r.byElo, lineShape(p.fen, p.moves), p.kind === 'mate'), features(r.byElo.filter((e) => e.elo <= 2300)), fit) : 0,
        themes: themesOf(p.fen, p.moves, p.kind, p.endCp, p.previousMove),
        solver: p.solver,
        sans: p.sans,
        previousSan: p.previousSan,
        kind: p.kind,
        winBefore: Math.round(p.winBefore * 10) / 10,
        winAfter: Math.round(p.winAfter * 10) / 10,
        endCp: p.endCp,
        ...(p.chance !== undefined ? { mistakeChance: Math.round(p.chance * 1000) / 1000 } : {}),
        maia: maiaAt,
        anchor,
        source: { batch: g.from ?? batchName, label: g.label, system: g.system, seed: g.seed, root: root?.line ?? g.root, ply: (root?.before.length ?? 0) + p.ply, game, repeats: 0 },
      });
    }
  }
  const dir = home(need('dir'));
  mkdirSync(dir, { recursive: true });
  const [keepLo, keepHi] = flags.has('keep') ? (flags.get('keep')!.split('-').map(Number) as [number, number]) : [-Infinity, Infinity];
  const kept = (p: Mined | undefined) => !!p && p.rating >= keepLo && p.rating <= keepHi;
  const everyOne = [...puzzles.values()];
  const all = everyOne.filter(kept).sort((a, b) => (b.anchor?.reach ?? 0) - (a.anchor?.reach ?? 0) || a.rating - b.rating || (a.id < b.id ? -1 : 1));
  const white = all.filter((p) => p.solver === 'white');
  const black = all.filter((p) => p.solver === 'black');
  writeFileSync(join(dir, 'puzzles.json'), JSON.stringify({ batch: batchName, chapter: tree.chapter, fit, white, black }, null, 1) + '\n');
  writeFileSync(join(dir, 'white.pgn'), white.map((p, i) => pgnOf(p, i + 1, pgnEvent('white', tree.side ?? 'white'))).join('\n'));
  writeFileSync(join(dir, 'black.pgn'), black.map((p, i) => pgnOf(p, i + 1, pgnEvent('black', tree.side ?? 'white'))).join('\n'));
  // The yield by setting, and the tree covered.
  const anchorsTotal = tree.nodes.length;
  const reachTotal = tree.nodes.reduce((s, n) => s + n.reach, 0);
  const statRows = [...stats.entries()].map(([label, s]) => {
    const ids = [...s.white, ...s.black];
    const ratings = ids.map((id) => puzzles.get(id)?.rating ?? 0).filter((x) => x > 0).sort((a, b) => a - b);
    const q = (f: number) => (ratings.length ? ratings[Math.min(ratings.length - 1, Math.floor(f * ratings.length))]! : 0);
    const covered = [...s.anchors].reduce((sum, k) => sum + (byKey.get(k)?.reach ?? 0), 0);
    return {
      label,
      games: s.games,
      positionsScanned: s.scanned,
      probed: s.probed,
      found: s.found,
      white: s.white.size,
      black: s.black.size,
      whitePer100: Math.round((s.white.size / s.games) * 1000) / 10,
      blackPer100: Math.round((s.black.size / s.games) * 1000) / 10,
      ideas: new Set(ids.map((id) => puzzles.get(id)!).map((p) => `${positionKeyOf(posOf(p.previousFen))}|${p.moves[0]}`)).size,
      ...(flags.has('keep') ? { whiteKept: [...s.white].filter((id) => kept(puzzles.get(id))).length, blackKept: [...s.black].filter((id) => kept(puzzles.get(id))).length } : {}),
      mateIn1: ids.filter((id) => puzzles.get(id)!.themes.includes('mateIn1')).length,
      anchors: s.anchors.size,
      anchorsShare: Math.round((s.anchors.size / anchorsTotal) * 1000) / 10,
      reachCovered: Math.round((covered / reachTotal) * 1000) / 10,
      rating: { p10: q(0.1), p25: q(0.25), median: q(0.5), p75: q(0.75), p90: q(0.9) },
    };
  });
  const anchorsAll = new Set(all.flatMap((p) => (p.anchor ? [p.anchor.key] : [])));
  const ends = tree.nodes.filter((n) => n.end);
  // Ideas: puzzles from one position before the mistake with the same answer (different mistakes, one lesson).
  const ideas = (list: Mined[]) => new Set(list.map((p) => `${positionKeyOf(posOf(p.previousFen))}|${p.moves[0]}`)).size;
  const mateIn1 = (list: Mined[]) => list.filter((p) => p.themes.includes('mateIn1')).length;
  writeFileSync(join(dir, 'stats.json'), JSON.stringify({ ...(flags.has('keep') ? { keep: [keepLo, keepHi], found: { white: everyOne.filter((p) => p.solver === 'white').length, black: everyOne.filter((p) => p.solver === 'black').length } } : {}), tree: { positions: anchorsTotal, lineEnds: ends.length }, anchorsWithPuzzles: anchorsAll.size, lineEndsWithPuzzles: ends.filter((n) => anchorsAll.has(n.key)).length, white: white.length, black: black.length, whiteIdeas: ideas(white), blackIdeas: ideas(black), whiteMateIn1: mateIn1(white), blackMateIn1: mateIn1(black), bySetting: statRows }, null, 1) + '\n');
  say(`export: ${white.length} White to solve, ${black.length} Black to solve (distinct positions), anchored at ${anchorsAll.size} of ${anchorsTotal} positions of the tree`);
  if (flags.has('keep')) say(`  kept ${all.length} of ${everyOne.length} found: those estimated ${keepLo} to ${keepHi}`);
  for (const r of statRows) say(`  ${r.label}: ${r.games} games, ${r.whitePer100} White and ${r.blackPer100} Black puzzles per 100 games${'whiteKept' in r ? ` (${r.whiteKept} and ${r.blackKept} kept)` : ''}, ${r.anchors} anchors (${r.reachCovered}% of the tree's reach), median rating ${r.rating.median}`);
}

/** The app's file from a batch's puzzles.json (§5.299): anchors checked against the chapter as it stands. */
function appExportCmd(): void {
  const from = home(need('from'));
  const out = home(need('out'));
  const side = openSide(out) ?? stop('--out: not a data repo checkout');
  const study = readStudy(side.tree, side.where, need('study'));
  const ch = findChapter(study.chapters, need('chapter')) ?? stop(`no chapter ${flags.get('chapter')} in ${study.meta.name}`);
  const batch = JSON.parse(readFileSync(from, 'utf8')) as { batch?: string; chapter?: string; white?: BatchPuzzle[]; black?: BatchPuzzle[] };
  if (!Array.isArray(batch.white) && !Array.isArray(batch.black)) stop(`${from}: no white or black puzzles (a batch's puzzles.json from \`export\`)`);
  if (batch.chapter && batch.chapter !== ch.id) stop(`${from} is chapter ${batch.chapter}'s, not ${ch.id}'s`);
  const keys = new Set<string>();
  const start = startPosition(ch);
  if (start) keys.add(positionKeyOf(start));
  for (const v of visits(ch)) keys.add(positionKeyOf(v.after));
  const made = appFile([...(batch.white ?? []), ...(batch.black ?? [])], { study: study.meta.id, batch: batch.batch ?? 'unnamed', chapter: ch.id, keys });
  let file = made.file;
  const dropped = made.dropped;
  const path = join(out, minedPuzzlesPath(study.meta.id));
  let merged = '';
  if (flags.has('merge') && existsSync(path)) {
    // Never rewrite a file it can't read whole.
    const old = parseMinedPuzzles(readFileSync(path, 'utf8'), study.meta.id);
    if (!old.ok) stop(`--merge: ${minedPuzzlesPath(study.meta.id)} does not read (${old.errors.join('; ')}); not rewritten`);
    if (old.value.problems.length) stop(`--merge: ${minedPuzzlesPath(study.meta.id)} has entries that don't read (${old.value.problems.join('; ')}); not rewritten`);
    const m = mergeAppFile(old.value, file, { chapter: ch.id, keys });
    file = m.file;
    dropped.push(...m.dropped.map((d) => ({ ...d, why: `(already in the file) ${d.why}` })));
    merged = `; merged: ${m.kept} kept from the file, ${m.added} added, ${m.repeats.length} already there`;
  }
  const text = JSON.stringify(file, null, 1) + '\n';
  const read = parseMinedPuzzles(text, study.meta.id);
  if (!read.ok) stop(`the file written would not read: ${read.errors.join('; ')}`);
  if (read.value.problems.length) stop(`the file written would leave puzzles out: ${read.value.problems.join('; ')}`);
  mkdirSync(join(out, 'puzzles'), { recursive: true });
  writeFileSync(path, text);
  const w = file.puzzles.filter((p) => p.color === 'w').length;
  say(`app-export: ${file.puzzles.length} puzzles (${w} White to solve, ${file.puzzles.length - w} Black to solve) into ${minedPuzzlesPath(study.meta.id)}, chapter ${ch.id}, batch ${[file.batch].flat().join(', ')}${merged}; ${dropped.length} dropped`);
  for (const d of dropped) say(`  dropped ${d.id}: ${d.why}`);
}

/** Movetext from a position; `cont`: it goes on from a line already written, so Black's first move takes no "N...". */
function movetextFrom(fen: string, sans: readonly string[], cont = false): string {
  const p = posOf(fen);
  const parts: string[] = [];
  for (const [i, san] of sans.entries()) {
    if (p.turn === 'white') parts.push(`${p.fullmoves}.`);
    else if (i === 0 && !cont) parts.push(`${p.fullmoves}...`);
    parts.push(san);
    const mv = parseSan(p, san);
    if (!mv) break;
    p.play(mv);
  }
  return parts.join(' ');
}

function pgnOf(p: Mined, n: number, event: string): string {
  const maiaText = Object.entries(p.maia).map(([e, x]) => `${e} ${Math.round(x * 100)}%`).join(', ');
  const anchorText = p.anchor ? `anchor ${p.anchor.line} (1 in ${p.anchor.oneIn.toLocaleString('en-US')}${p.anchor.end ? ', a line end' : ''}; ${p.anchor.pliesAfter} plies before the mistake)` : 'no anchor';
  const head = [
    `[Event "${event}: ${p.id}"]`,
    `[Site "${p.source.batch} ${p.source.label}"]`,
    `[White "?"]`,
    `[Black "?"]`,
    `[Result "*"]`,
    `[Round "${n}"]`,
    `[SetUp "1"]`,
    `[FEN "${p.previousFen}"]`,
    `[PuzzleRating "${p.rating}"]`,
    `[PuzzleThemes "${p.themes.join(' ')}"]`,
  ].join('\n');
  const pre = posOf(p.previousFen);
  const body = movetextFrom(p.previousFen, [p.previousSan, ...p.sans]);
  void pre;
  const tried = p.mistakeChance !== undefined ? ` (a mistake tried beside the game's move: Maia plays it ${Math.round(p.mistakeChance * 100)}% of the time)` : '';
  return `${head}\n\n{ ${p.solver === 'white' ? 'White' : 'Black'} to play after ${p.previousSan}${tried}. Estimated rating ${p.rating}; Maia finds the whole line: ${maiaText}. Themes: ${p.themes.join(', ')}. ${anchorText}. Source game: ${p.source.game} (seed ${p.source.seed}, ${p.source.system}). } ${body} *\n`;
}


/* ------------------------------------------------------------------ verify */

/**
 * A sample of a batch's puzzles checked again at --nodes (5,000,000 by default; MultiPV 2): at each move of the solver
 * the solution's move must be the engine's best and an only move by the rules; at each reply the engine's best defence
 * must leave the solver at +200 or more (else a better defence breaks the line); the line's end must still be +200 or a
 * mate. Prints each and writes the verdicts (--out). The sample: --n puzzles, the first of each colour alternately in the
 * file's order, or --ids.
 */
async function verifyCmd(): Promise<void> {
  const from = JSON.parse(readFileSync(home(need('from')), 'utf8')) as { white?: Mined[]; black?: Mined[] };
  const ids = flags.has('ids') ? new Set(flags.get('ids')!.split(',')) : undefined;
  const n = num('n', 20);
  const w = from.white ?? [];
  const b = from.black ?? [];
  const sample: Mined[] = [];
  if (ids) sample.push(...[...w, ...b].filter((p) => ids.has(p.id)));
  else for (let i = 0; sample.length < n && (i < w.length || i < b.length); i++) {
    if (i < w.length) sample.push(w[i]!);
    if (i < b.length && sample.length < n) sample.push(b[i]!);
  }
  const nodes = num('nodes', 5_000_000);
  if (!process.env['STOCKFISH']) stop('STOCKFISH names no binary');
  const pool = createEngines({ size: num('engines', 4), engine: 'native' });
  const best = async (fen: string, k: number) => (await pool.search({ fen, nodes, lines: k })).filter((l) => l.pv[0]).map((l) => ({ score: l.score, move: l.pv[0]! }));
  const verdicts = await Promise.all(
    sample.map(async (p) => {
      const { positions } = linePositions(p.fen, p.moves);
      const solver = p.solver;
      const faults: string[] = [];
      for (let i = 0; i < p.moves.length && !faults.length; i++) {
        const pos = positions[i]!;
        const fen = fenOf(pos);
        if (i % 2 === 0) {
          const lines = await best(fen, 2);
          const top = lines[0];
          const mv = top ? moveOf(pos, top.move) : undefined;
          if (!top || !mv || stdUci(pos, mv) !== p.moves[i]) faults.push(`move ${i / 2 + 1}: the engine's best is ${mv ? makeSan(pos, mv) : 'none'}, not ${p.sans[i]}`);
          else if (onlyMove(lines, solver) === false) {
            // ('mates', two mates in one, was settled when the puzzle was found: the best move that does not mate wins nothing much.)
            const second = lines[1]!;
            faults.push(`move ${i / 2 + 1}: a second solution (${makeSan(pos, moveOf(pos, second.move)!)} ${fmtScore(second.score, solver)} beside ${p.sans[i]} ${fmtScore(top.score, solver)})`);
          }
          if (!faults.length && i === p.moves.length - 1 && povCp(top!.score, solver) < 200 && !pos.clone().isCheckmate()) faults.push(`the end is ${fmtScore(top!.score, solver)}`);
        } else {
          const top = (await best(fen, 1))[0];
          if (top && povCp(top.score, solver) < 200) faults.push(`reply ${(i + 1) / 2}: ${makeSan(pos, moveOf(pos, top.move)!)} holds (${fmtScore(top.score, solver)})`);
        }
      }
      const ok = !faults.length;
      say(`${ok ? 'OK  ' : 'FAIL'} ${p.id} ${p.solver} ${p.rating} ${p.previousSan} ${p.sans.join(' ')}${ok ? '' : `: ${faults.join('; ')}`}`);
      return { id: p.id, solver: p.solver, rating: p.rating, ok, faults };
    }),
  );
  pool.quit();
  if (flags.has('out')) writeFileSync(home(flags.get('out')!), JSON.stringify({ nodes, verdicts }, null, 1) + '\n');
  say(`verify at ${nodes.toLocaleString('en-US')} nodes: ${verdicts.filter((v) => v.ok).length} of ${verdicts.length} hold, ${verdicts.filter((v) => !v.ok).length} fail`);
}

const fmtScore = (s: { cp?: number; mate?: number }, side: 'white' | 'black'): string => {
  const v = povCp(s as never, side);
  return Math.abs(v) > 99_000 ? `${v > 0 ? '' : '-'}#${100_000 - Math.abs(v)}` : `${v >= 0 ? '+' : ''}${(v / 100).toFixed(2)}`;
};

/* ------------------------------------------------------------------ main */

if (!cmd || cmd === '--help' || flags.has('help')) {
  say(readFileSync(import.meta.filename, 'utf8').split('\n').slice(1).filter((l, i, all) => all.slice(0, i + 1).every((x) => x.startsWith('//'))).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(0);
}
const run = { tree: treeCmd, starts: async () => startsCmd(), extract: () => extractCmd(false), branch: () => extractCmd(true), recheck: recheckCmd, fit: fitCmd, refit: async () => refitCmd(), verify: verifyCmd, rate: rateCmd, export: async () => exportCmd(), 'app-export': async () => appExportCmd() }[cmd ?? ''];
if (!run) stop('a command: tree, starts, extract, branch, recheck, fit, refit, rate, export, verify or app-export (the head of scripts/audit/puzzlerun.ts)');
run().then(
  () => exitWhenWritten(0, settle),
  (e: unknown) => {
    note(`puzzles: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
    exitWhenWritten(2, settle);
  },
);
