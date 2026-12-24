#!/usr/bin/env node
// Two systems compared by simulated games (PLAN.md §5.297; the logic is sim.ts). Writes nothing to a study. Each step
// resumes from its own output file (a game is a line of JSON, kept by setting, root, system and seed).
//
//   node scripts/audit/simrun.ts roots --system Now=<checkout>[@rev] --system H2=<checkout>[@rev] --study S --chapter C
//     --cache DIR [--explorer localhost:9337] [--elo 2000] [--min-reach 0.000002] --out roots.json
//   node scripts/audit/simrun.ts calibrate --system Now=<checkout> --study S --chapter C --cache DIR --ort-node DIR
//     [--sf-cache DIR] [--nodes 100000] [--min-games 300] [--positions 48] [--games 16] [--temps 0.3,0.5,0.7,1]
//     [--elos 1800,2000,2200] [--plies 40] --out calib.jsonl
//   node scripts/audit/simrun.ts run --roots roots.json --system Now=… --system H2=… --study S --chapter C --cache DIR
//     --ort-node DIR [--sf-cache DIR] [--nodes 100000] --games N [--min-root 20] [--elo 2000] [--temp 0.5] [--their-temp T]
//     [--plies 40] [--min-games 20] [--label L] [--alternative "<root line> => <move>" [--alternative-system NAME] (that system's move there, that root alone)]
//     [--seconds S] [--their-elo N] [--no-games] [--no-judge] --out games.jsonl
//   node scripts/audit/simrun.ts report --roots roots.json --games games.jsonl [--calib calib.jsonl] --cache DIR
//     [--explorer …] [--pgn DIR] --out report.md
//   node scripts/audit/simrun.ts judge-check --roots roots.json --games games.jsonl --label L [--n 200] [--nodes 1000000]
//     [--sf-cache DIR]
//
// Our side is the chapter's own (its Orientation header), White or Black: every score is our side's. A roots file
// carries it as `side` (White where it has none).
//
// Every command that plays: [--engines 2] (Stockfish processes) [--maia-threads 6] [--maia-batch 96] [--width 96] (games at
// once) [--seconds S] (a budget: it stops there and the same command goes on). Maia 3 23M costs about 20 ms a position
// on a 4-core PC: give it most of the threads, the judge a few engines.
//
// `roots`: every position where the systems' main moves of ours differ, walked from the chapter's start over every
// order (sim.ts findRoots), with its reach in the games (the explorer: a local index with --explorer or
// REPWORKS_EXPLORER, else Lichess's from the cache alone). `calibrate`: positions of the first system's chapter with
// --min-games games (its line ends and the positions just before them, the most played first), each played out
// --games times by Maia against Maia at each rating and temperature, against the games' own score there. `run`: the
// games from each root, about proportional to its reach (at least --min-root), the same seeds for every system.
// `report`: the weighted scores and their paired difference, by root and by reply, the worst lines, where the
// repertoire was left and how the play agrees with the games there. `judge-check`: the judge at --nodes on a sample
// of a run's judged positions, against the run's own. Exit 0; 2 on a stop (a bad argument, the explorer not answering).
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { Chess, type Position } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { parseSan, makeSan } from 'chessops/san';
import { positionKeyOf } from '../../src/core/chess/positionKey.ts';
import { createMaiaBatch, type MaiaBatch } from '../../src/core/maia/batch.ts';
import { clampElo } from '../../src/core/maia/encode.ts';
import { readStudy, openSide } from '../data-repo.ts';
import { explorerSetting, EXPLORER_ENV, openSource, sourceText } from '../explorer-source.ts';
import { closeFetch, exitWhenWritten } from '../exit.ts';
import { createEngines, pawns, quitAll, winPct, type Engines } from './engine.ts';
import { createLookups, nodeHttp, type Lookups } from './lookups.ts';
import { allocate, bookFrom, calibRows, findRoots, gamesScore, movetext, playGame, sideScore, summarize, type Book, type CalRec, type GamesAt, type Players, type Rec, type Root, type SimSettings } from './sim.ts';
import { findChapter, sansOf, visits, type Colour } from './study.ts';

const argv = process.argv.slice(2);
const cmd = argv[0];
const flags = new Map<string, string>();
const lists = new Map<string, string[]>();
for (let i = 1; i < argv.length; i++) {
  const a = argv[i]!;
  if (!a.startsWith('--')) continue;
  const v = argv[i + 1] !== undefined && !argv[i + 1]!.startsWith('--') ? argv[++i]! : '';
  flags.set(a.slice(2), v);
  lists.set(a.slice(2), [...(lists.get(a.slice(2)) ?? []), v]);
}
const say = (t: string) => console.log(t);
const note = (t: string) => console.error(t);
function stop(t: string): never {
  note(`sim: ${t}`);
  process.exit(2);
}
const need = (k: string): string => flags.get(k) || stop(`--${k} is needed (the head of scripts/audit/simrun.ts)`);
const num = (k: string, d: number): number => (flags.has(k) ? Number(flags.get(k)) : d);
const nums = (k: string, d: number[]): number[] => (flags.has(k) ? flags.get(k)!.split(',').map(Number) : d);
const home = (p: string) => p.replace(/^~(?=$|[\\/])/, process.env['HOME'] ?? process.env['USERPROFILE'] ?? '~');

/* ------------------------------------------------------------------ the systems */

interface System {
  name: string;
  where: string;
  book: Book;
  chapterStart: Position;
  firstLeaves: { fen: string; before: string[]; line: string }[];
}

function systems(): System[] {
  const specs = lists.get('system') ?? [];
  if (!specs.length) stop('--system Name=<checkout>[@rev] is needed, once a system');
  const all = specs.map((spec) => {
    const eq = spec.indexOf('=');
    if (eq < 1) stop(`--system ${spec}: Name=<checkout>[@rev]`);
    const side = openSide(spec.slice(eq + 1));
    if (!side) stop(`--system ${spec}: not a data repo checkout, or <checkout>@<rev>`);
    const study = readStudy(side.tree, side.where, need('study'));
    const ch = findChapter(study.chapters, need('chapter')) ?? stop(`no chapter ${flags.get('chapter')} in ${side.where}`);
    const start = Chess.default();
    // The chapter's line ends of ours, with the position before our last move: calibration's positions.
    const leaves: System['firstLeaves'] = [];
    for (const v of visits(ch)) {
      if (!v.ours || v.node.children.length) continue;
      const fensBefore: string[] = [];
      const p = start.clone();
      for (const san of v.path) {
        fensBefore.push(makeFen(p.toSetup()));
        p.play(parseSan(p, san)!);
      }
      leaves.push({ fen: makeFen(v.after.toSetup()), before: fensBefore, line: movetext({ fen: makeFen(start.toSetup()), before: [] }, v.path) });
    }
    return { name: spec.slice(0, eq), where: side.where, book: bookFrom(study.chapters, ch), chapterStart: start, firstLeaves: leaves };
  });
  // Our side is the chapter's (its Orientation): two systems are compared from one side.
  if (all.some((s) => s.book.side !== all[0]!.book.side)) stop(`the systems' chapters are drilled from different sides: ${all.map((s) => `${s.name} ${s.book.side}`).join(', ')}`);
  return all;
}

/* ------------------------------------------------------------------ the players */

let look: Lookups | undefined;
let explorerWords = '';
let opening: Promise<Lookups> | undefined;
function lookups(): Promise<Lookups> {
  opening ??= openLookups();
  return opening;
}
async function openLookups(): Promise<Lookups> {
  const setting = explorerSetting([{ value: flags.get('explorer'), from: '--explorer' }, { value: process.env[EXPLORER_ENV], from: EXPLORER_ENV }]);
  let local;
  if (setting.kind === 'local') {
    const s = await openSource(setting, nodeHttp).catch((e: unknown) => stop(e instanceof Error ? e.message : String(e)));
    if (s.kind === 'local') local = s.index;
    explorerWords = sourceText(s);
  } else explorerWords = "Lichess's explorer, from the cache alone";
  note(`Explorer: ${explorerWords}`);
  look = createLookups({ cacheDir: home(need('cache')), token: '', offline: !local, explorerDays: 3650, ...(local ? { local } : {}) });
  return look;
}

const gamesMemo = new Map<string, Promise<GamesAt>>();
async function gamesAt(fen: string): Promise<GamesAt> {
  const key = positionKeyOf(Chess.fromSetup(parseFen(fen).unwrap()).unwrap());
  let p = gamesMemo.get(key);
  if (!p) {
    p = (async () => {
      const l = await lookups();
      const a = await l.explorer(fen);
      if (!a) return undefined;
      const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
      const moves: { san: string; games: number }[] = [];
      for (const m of a.moves) {
        const mv = parseSan(pos, m.san);
        if (mv) moves.push({ san: makeSan(pos, mv), games: (m.white ?? 0) + (m.draws ?? 0) + (m.black ?? 0) });
      }
      return { total: a.total, white: a.white, draws: a.draws, black: a.black, moves };
    })();
    gamesMemo.set(key, p);
  }
  return p;
}

const opened: { release?(): Promise<void> }[] = [];
let batch: MaiaBatch | undefined;
function maiaBatch(): MaiaBatch {
  if (batch) return batch;
  const dir = flags.get('ort-node') ?? stop('--ort-node <folder with node_modules/onnxruntime-node> is needed for Maia 3');
  const ortNode = createRequire(join(resolve(home(dir)), 'x.js'))('onnxruntime-node');
  const session = ortNode.InferenceSession.create(join(import.meta.dirname, '..', '..', 'vendor', 'maia', 'maia3-23m.onnx'), { intraOpNumThreads: num('maia-threads', 6), extra: { session: { intra_op: { allow_spinning: '0' } } } }).then((s: { release?(): Promise<void> }) => {
    opened.push(s);
    return s;
  });
  batch = createMaiaBatch({
    history: true,
    maxBatch: num('maia-batch', 96),
    memo: 200_000,
    run: async (tokens, elos, n) => {
      const s = await session;
      const o = await s.run({ tokens: new ortNode.Tensor('float32', tokens, [n, 64, 96]), elo_self: new ortNode.Tensor('float32', elos, [n]), elo_oppo: new ortNode.Tensor('float32', Float32Array.from(elos), [n]) });
      return { moves: o['logits_move'].data, values: o['logits_value'].data };
    },
    defer: (fn) => setImmediate(fn),
  });
  return batch;
}

let engines: Engines | undefined;
function judgeEngines(): Engines {
  engines ??= createEngines({ size: num('engines', 2), engine: 'sf19', ...(flags.has('sf-cache') ? { cacheDir: home(flags.get('sf-cache')!) } : {}) });
  return engines;
}

/**
 * Maia's asks, handed to the batcher together once the turn's games have all asked: the batcher starts its next run as
 * soon as one ends, and a game's next ask comes a few promise hops after its answer, so without this most runs held one
 * position (about 22 positions a second on the PC, against 750 when batched).
 */
const asks: { pos: Position; elo: number; before: readonly string[]; ok(a: { policy: { san: string; p: number }[]; value: number }): void; no(e: unknown): void }[] = [];
let flushing = false;
function askMaia(pos: Position, elo: number, before: readonly string[]): Promise<{ policy: { san: string; p: number }[]; value: number }> {
  return new Promise((ok, no) => {
    asks.push({ pos, elo, before, ok, no });
    if (flushing) return;
    flushing = true;
    setImmediate(() => {
      flushing = false;
      for (const q of asks.splice(0)) maiaBatch().ask(q.pos, clampElo(q.elo), q.before.slice(-7)).then((a) => q.ok({ policy: a.policy.map((m) => ({ san: m.san, p: m.prob })), value: a.value }), q.no);
    });
  });
}

function players(nodes: number): Players {
  return {
    // --no-games: their moves in the book from Maia's policy alone (no explorer; the puzzles' runs, PLAN.md §5.298).
    games: flags.has('no-games') ? async () => undefined : gamesAt,
    maia: askMaia,
    judge: async (fen) => {
      if (flags.has('no-judge')) return { white: 0.5, text: 'not judged' };
      const lines = await judgeEngines().search({ fen, nodes });
      const s = lines[0]?.score ?? { cp: 0 };
      return { white: winPct(s, 'white') / 100, text: `${pawns(s)} at ${nodes.toLocaleString('en-US')} nodes` };
    },
  };
}

async function settle(): Promise<void> {
  engines?.quit();
  await quitAll();
  for (const s of opened.splice(0)) await s.release?.().catch(() => undefined);
  look?.close();
  await closeFetch();
}

/* ------------------------------------------------------------------ records */

function readJsonl<T>(path: string): T[] {
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as T);
}

/** Games in parallel, `width` at a time (Maia's batches fill from them), each record appended as it ends. */
async function playAll(jobs: { id: string; play: () => Promise<object> }[], out: string, width: number, seconds: number): Promise<number> {
  const t0 = Date.now();
  let next = 0;
  let done = 0;
  let last = t0;
  const worker = async () => {
    while (next < jobs.length) {
      if (seconds && Date.now() - t0 > seconds * 1000) return;
      const job = jobs[next++]!;
      const rec = await job.play();
      appendFileSync(out, JSON.stringify(rec) + '\n');
      done++;
      if (Date.now() - last > 60_000) {
        last = Date.now();
        const s = (Date.now() - t0) / 1000;
        note(`sim: ${done}/${jobs.length} games in ${Math.round(s)} s (${(done / s).toFixed(2)} a second); Maia ${maiaBatch().counts().positions} positions in ${maiaBatch().counts().batches} runs, Stockfish ${engines?.counts().searched ?? 0} searched`);
      }
    }
  };
  await Promise.all(Array.from({ length: width }, worker));
  const s = (Date.now() - t0) / 1000;
  note(`sim: ${done} games in ${Math.round(s)} s${done ? ` (${(s / done).toFixed(2)} s a game)` : ''}${done < jobs.length ? `; ${jobs.length - done} left (run again to go on)` : ''}`);
  return done;
}

/* ------------------------------------------------------------------ roots */

async function rootsCmd(): Promise<void> {
  const sys = systems();
  const l = await lookups();
  const walk = await findRoots(
    sys.map((s) => s.book),
    sys[0]!.chapterStart,
    { games: gamesAt, maia: players(0).maia, judge: async () => ({ white: 0.5, text: '' }) },
    { elo: num('elo', 2000), minGames: num('min-games', 20), minReach: num('min-reach', 0.000002) },
  );
  const out = { side: sys[0]!.book.side, systems: sys.map((s) => ({ name: s.name, where: s.where })), explorer: explorerWords, settings: { elo: num('elo', 2000), minGames: num('min-games', 20), minReach: num('min-reach', 0.000002) }, ...walk };
  writeFileSync(need('out'), JSON.stringify(out, null, 1) + '\n');
  say(`${walk.roots.length} roots, reach ${(walk.roots.reduce((s, r) => s + r.reach, 0) * 100).toFixed(3)}% of the games where our side plays its moves (where the systems leave alike: ${(walk.same * 100).toFixed(2)}%; not followed under the bar: ${(walk.dropped * 100).toFixed(4)}%; Maia's shares at ${walk.maiaShares} thin positions)`);
  for (const r of walk.roots) say(`  1 in ${Math.round(1 / r.reach).toLocaleString('en-US')}  ${r.line}  ${sys.map((s, i) => `${s.name}: ${r.moves[i]!.join('/') || '(line ends)'}`).join('  ')}`);
  void l;
}

/* ------------------------------------------------------------------ calibrate */

async function calibrateCmd(): Promise<void> {
  const sys = systems()[0]!;
  const minGames = num('min-games', 300);
  const seen = new Set<string>();
  const cands: { fen: string; before: string[]; line: string; kind: string; games: number; score: number }[] = [];
  for (const leaf of sys.firstLeaves) {
    const prevFen = leaf.before[leaf.before.length - 1]!;
    for (const [fen, before, kind] of [[leaf.fen, leaf.before, 'line end'], [prevFen, leaf.before.slice(0, -1), 'before it']] as const) {
      const key = positionKeyOf(Chess.fromSetup(parseFen(fen).unwrap()).unwrap());
      if (seen.has(key)) continue;
      seen.add(key);
      const g = await gamesAt(fen);
      if (!g || g.total < minGames) continue;
      cands.push({ fen, before: [...before], line: leaf.line + (kind === 'before it' ? ' (before our last move)' : ''), kind, games: g.total, score: gamesScore(g, sys.book.side) });
    }
  }
  cands.sort((a, b) => b.games - a.games);
  const npos = num('positions', 48);
  // Half line ends, half the positions before them, the most played first.
  const ends = cands.filter((c) => c.kind === 'line end');
  const befores = cands.filter((c) => c.kind !== 'line end');
  const chosen = [...ends.slice(0, Math.ceil(npos / 2)), ...befores.slice(0, Math.floor(npos / 2))];
  for (const c of cands) if (chosen.length < npos && !chosen.includes(c)) chosen.push(c);
  note(`calibrate: ${chosen.length} positions with ${minGames}+ games (${cands.length} in the chapter: ${ends.length} line ends, ${befores.length} before them)`);
  const out = need('out');
  const done = new Set(readJsonl<{ setting: string; pos: number; seed: number }>(out).map((r) => `${r.setting}|${r.pos}|${r.seed}`));
  const nodes = num('nodes', 100_000);
  const P = players(nodes);
  const jobs: { id: string; play: () => Promise<object> }[] = [];
  const G = num('games', 16);
  for (const elo of nums('elos', [1800, 2000, 2200])) {
    for (const temp of nums('temps', [0.3, 0.5, 0.7, 1])) {
      const setting = `${elo}@${temp}`;
      const s: SimSettings = { elo, temp, plies: num('plies', 40), minGames: 20, side: sys.book.side };
      chosen.forEach((c, k) => {
        for (let i = 0; i < G; i++) {
          const seed = 1000 * k + i;
          if (done.has(`${setting}|${k}|${seed}`)) continue;
          jobs.push({
            id: `${setting}|${k}|${seed}`,
            play: async () => {
              const g = await playGame({ fen: c.fen, before: c.before }, undefined, seed, s, P);
              return { setting, elo, temp, pos: k, seed, line: c.line, kind: c.kind, games: c.games, gamesScore: c.score, score: g.score, maiaScore: g.maiaScore, ending: g.ending, plies: g.sans.length };
            },
          });
        }
      });
    }
  }
  await playAll(jobs, out, num('width', 96), num('seconds', 0));
  calibTable(readJsonl(out));
}

function calibTable(recs: CalRec[]): void {
  const rows = calibRows(recs).sort((a, b) => a.netRmse - b.netRmse);
  say('| Rating | Temperature | Games | Positions | Simulated less games (mean) | RMSE | RMSE net of noise | Maia value less games |');
  say('|---|---|---|---|---|---|---|---|');
  for (const r of rows) say(`| ${r.elo} | ${r.temp} | ${r.n} | ${r.positions} | ${r.bias.toFixed(1)} | ${r.rmse.toFixed(1)} | ${r.netRmse.toFixed(1)} | ${r.maiaBias.toFixed(1)} |`);
}

/* ------------------------------------------------------------------ run */

async function runCmd(): Promise<void> {
  const sys = systems();
  const roots = (JSON.parse(readFileSync(need('roots'), 'utf8')) as { roots: Root[] }).roots;
  const label = flags.get('label') ?? 'main';
  const s: SimSettings = { elo: num('elo', 2000), temp: num('temp', 0.5), plies: num('plies', 40), minGames: num('min-games', 20), ...(flags.has('their-temp') ? { theirTemp: num('their-temp', 1) } : {}), ...(flags.has('their-elo') ? { theirElo: num('their-elo', 2000) } : {}) };
  const out = need('out');
  const done = new Set(readJsonl<Rec>(out).map((r) => `${r.label}|${r.root}|${r.system}|${r.seed}`));
  const P = players(num('nodes', 100_000));
  // --alternative "<root line> => <move>": the system --alternative-system names (the second by default) plays that
  // branch at that root, and only that root is played (a run of its own, labelled apart).
  const alt = flags.get('alternative');
  const altSys = flags.get('alternative-system') ?? sys[1]?.name;
  const altAt = alt ? positionKeyOf(posAfter(alt.split('=>')[0]!.trim())) : undefined;
  const altMove = alt ? alt.split('=>')[1]!.trim() : undefined;
  if (altAt && !roots.some((r) => r.key === altAt)) stop(`--alternative: ${alt!.split('=>')[0]!.trim()} is none of the roots`);
  // An alternative's run gives all its games to its root.
  const counts = altAt ? roots.map((r) => (r.key === altAt ? num('games', 200) : 0)) : allocate(roots.map((r) => r.reach), num('games', 2000), num('min-root', 20));
  const jobs: { id: string; play: () => Promise<object> }[] = [];
  const total = counts.reduce((a, b) => a + b, 0);
  note(`run ${label}: ${roots.length} roots, ${total} games a system (${counts.length > 12 ? `${counts.length} counts` : counts.join(', ')}), Maia ${s.elo} at temperature ${s.temp}${s.theirElo !== undefined || s.theirTemp !== undefined ? ` (theirs ${s.theirElo ?? s.elo} at ${s.theirTemp ?? s.temp})` : ''}, ${flags.has('no-judge') ? 'not judged' : 'judged'} after ${s.plies} plies past the line end${flags.has('no-games') ? "; their moves in the book from Maia's policy" : ''}`);
  // Each root's seeds in turn, ordered by the share of its games done (so a stop at --seconds keeps the allocation by
  // reach), every system's game of a seed together: a stop leaves pairs whole.
  const order = roots.flatMap((r, k) => Array.from({ length: counts[k]! }, (_, i) => ({ r, k, i }))).sort((a, b) => (a.i + 0.5) / counts[a.k]! - (b.i + 0.5) / counts[b.k]! || a.k - b.k);
  for (const { r, k, i } of order) {
    if (altAt && r.key !== altAt) continue;
    const seed = 7919 * (k + 1) + i;
    sys.forEach((sy) => {
      const id = `${label}|${r.key}|${sy.name}|${seed}`;
      if (done.has(id)) return;
      let book = sy.book;
      if (altAt && sy.name === altSys && r.key === altAt) {
        const ours = new Map(book.ours);
        const pos = Chess.fromSetup(parseFen(r.fen).unwrap()).unwrap();
        ours.set(altAt, [makeSan(pos, parseSan(pos, altMove!) ?? stop(`--alternative: ${altMove} is not a move at ${r.line}`))]);
        book = { ...book, ours };
      }
      jobs.push({
        id,
        play: async () => ({ label, root: r.key, system: sy.name, i, ...(await playGame({ fen: r.fen, before: r.before }, book, seed, s, P)) }),
      });
    });
  }
  await playAll(jobs, out, num('width', 96), num('seconds', 0));
  const recs = readJsonl<Rec>(out).filter((r) => r.label === label);
  if (sys.length < 2) {
    say(`${label}: ${recs.length} games of ${sys[0]!.name}, mean score ${((recs.reduce((t, r) => t + r.score, 0) / (recs.length || 1)) * 100).toFixed(1)}`);
    return;
  }
  const w = summarize(roots, recs, sys.map((x) => x.name));
  say(`${label}: ${sys.map((x, j) => `${x.name} ${w.means[j]!.toFixed(1)} ±${w.ses[j]!.toFixed(1)}`).join(', ')}; ${sys[0]!.name} less ${sys[1]!.name} ${w.diff.toFixed(2)} ±${w.diffSe.toFixed(2)} (paired, ${w.n} pairs)`);
}

function posAfter(line: string): Position {
  const p = Chess.default();
  for (const san of sansOf(line)) {
    const m = parseSan(p, san) ?? stop(`${line}: ${san} is not a move there`);
    p.play(m);
  }
  return p;
}

/* ------------------------------------------------------------------ report */

const pct = (x: number, d = 1) => x.toFixed(d);

/** What `roots` writes. `side`: our side (absent in a file from before 2026-12-25, all of White chapters). */
interface RootsFile {
  side?: Colour;
  roots: Root[];
  systems: { name: string; where: string }[];
  explorer: string;
}
const pgnPlayers = (ours: string, theirs: string, side: Colour) => `[White "${side === 'white' ? ours : theirs}"]\n[Black "${side === 'white' ? theirs : ours}"]`;

async function reportCmd(): Promise<void> {
  const rootsFile = JSON.parse(readFileSync(need('roots'), 'utf8')) as RootsFile;
  const side = rootsFile.side ?? 'white';
  const roots = rootsFile.roots;
  const names = rootsFile.systems.map((s) => s.name);
  const recs = readJsonl<Rec>(need('games'));
  const labels = [...new Set(recs.map((r) => r.label))];
  const L: string[] = [];
  const out = (t = '') => L.push(t);
  out(`# Simulated games: ${names.join(' against ')}`);
  out();
  out(`Systems: ${rootsFile.systems.map((s) => `${s.name} = ${s.where}`).join('; ')}. Explorer: ${rootsFile.explorer}.`);
  out();
  out('## By setting (weighted by each root\'s reach)');
  out();
  out(`| Setting | Pairs (games a system) | ${names.map((n) => `${n} (±SE)`).join(' | ')} | ${names[0]} less ${names[1]} (paired ±SE) |`);
  out('|---|---|---|---|---|');
  const sums = new Map<string, ReturnType<typeof summarize>>();
  for (const label of labels) {
    const w = summarize(roots, recs.filter((r) => r.label === label), names);
    sums.set(label, w);
    out(`| ${label} | ${Math.round(w.n)} | ${names.map((_, j) => `${pct(w.means[j]!)} ±${pct(w.ses[j]!)}`).join(' | ')} | ${pct(w.diff, 2)} ±${pct(w.diffSe, 2)} |`);
  }
  out();
  const main = flags.get('main') ?? labels[0]!;
  const w = sums.get(main);
  if (w) {
    out(`## By root (${main})`);
    out();
    out(`Reach: how often a game where our side plays its moves gets there (every order). Share: the root's weight in the total. Contribution: its share of the difference.`);
    out();
    out(`| Root | Reach | Share | ${names.join(' | ')} | Pairs | ${names[0]} less ${names[1]} | Contribution |`);
    out('|---|---|---|---|---|---|---|---|');
    for (const row of w.rows) {
      const share = row.root.reach / w.reach;
      out(`| ${row.root.line} (${names.map((n, j) => `${n} ${row.root.moves[j]![0] ?? 'line ends'}`).join(', ')}) | 1 in ${Math.round(1 / row.root.reach).toLocaleString('en-US')} | ${pct(share * 100)}% | ${pct(row.p.means[0]!)} | ${pct(row.p.means[1]!)} | ${row.p.n} | ${pct(row.p.diff, 1)} ±${pct(row.p.diffSe, 1)} | ${pct(share * row.p.diff, 2)} |`);
    }
    out();
    // By reply: each system's games grouped by our move and their first reply at the root.
    out(`## By reply (${main}): each system's own replies at each root (the games' first two plies from the root)`);
    out();
    for (const row of w.rows.filter((x) => x.root.reach / w.reach >= 0.02)) {
      out(`### ${row.root.line}`);
      out();
      out(`| System | Our move, their reply | Share | Score | Games |`);
      out('|---|---|---|---|---|');
      for (const n of names) {
        const gs = recs.filter((r) => r.label === main && r.root === row.root.key && r.system === n);
        const by = new Map<string, number[]>();
        for (const g of gs) {
          const k = g.sans.slice(0, 2).join(' ');
          by.set(k, [...(by.get(k) ?? []), g.score]);
        }
        for (const [k, sc] of [...by.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 8)) {
          out(`| ${n} | ${k} | ${pct((sc.length / gs.length) * 100)}% | ${pct((sc.reduce((s, x) => s + x, 0) / sc.length) * 100)} | ${sc.length} |`);
        }
      }
      out();
    }
    // Where each system loses most: the lines inside the repertoire (to where it was left) weighted by share × (100 - score).
    out(`## Where each system loses most (${main})`);
    out();
    out('Each line is the repertoire\'s own moves from the root to where the game left it; "lost" is its share of the root\'s games times our points short of 100, times the root\'s share: the points it costs the total.');
    out();
    const pgnDir = flags.get('pgn');
    if (pgnDir) mkdirSync(pgnDir, { recursive: true });
    for (const n of names) {
      const lines = new Map<string, { root: Root; recs: Rec[] }>();
      for (const row of w.rows) {
        const gs = recs.filter((r) => r.label === main && r.root === row.root.key && r.system === n);
        for (const g of gs) {
          const k = `${row.root.key}|${g.sans.slice(0, g.book).join(' ')}`;
          const e = lines.get(k) ?? { root: row.root, recs: [] };
          e.recs.push(g);
          lines.set(k, e);
        }
      }
      const rows = [...lines.values()]
        .map((e) => {
          const all = recs.filter((r) => r.label === main && r.root === e.root.key && r.system === n).length;
          const mean = e.recs.reduce((s, r) => s + r.score, 0) / e.recs.length;
          return { ...e, mean, share: e.recs.length / all, lost: (e.recs.length / all) * (1 - mean) * (e.root.reach / w.reach) * 100 };
        })
        .filter((e) => e.recs.length >= 5)
        .sort((a, b) => b.lost - a.lost)
        .slice(0, 6);
      out(`### ${n}`);
      out();
      out('| Line (from move 1) | Left at | Share of its root | Score | Games | Lost |');
      out('|---|---|---|---|---|---|');
      const pgn: string[] = [];
      for (const e of rows) {
        const g0 = e.recs[0]!;
        const line = `${e.root.line} ${movetext({ fen: e.root.fen, before: [] }, g0.sans.slice(0, g0.book))}`.trim();
        out(`| ${line} | ${g0.left} | ${pct(e.share * 100)}% | ${pct(e.mean * 100)} | ${e.recs.length} | ${pct(e.lost, 2)} |`);
        for (const g of [...e.recs].sort((a, b) => a.score - b.score).slice(0, 2)) {
          pgn.push(`[Event "sim ${main}: ${n}"]\n${pgnPlayers(`${n} (book), Maia`, "games' shares, Maia", side)}\n[Result "*"]\n\n{ Our score ${pct(g.score * 100)} (${g.ending}${g.judge ? `, ${g.judge}` : ''}${g.maiaScore !== undefined ? `, Maia's value ${pct(g.maiaScore * 100)}` : ''}); the repertoire left ${g.book} plies after the root, ${g.left === 'line end' ? 'at a line end' : g.left === 'their move' ? 'at a move of theirs it does not answer' : 'never'}. } ${e.root.line} ${movetext({ fen: e.root.fen, before: [] }, g.sans)} *\n`);
        }
      }
      out();
      if (pgnDir) writeFileSync(join(pgnDir, `worst-${n}.pgn`), pgn.join('\n'));
    }
    // Leaving the repertoire, and the play against the games there.
    out(`## Leaving the repertoire, and Maia against the games (${main})`);
    out();
    out('Left early: a move of theirs the system does not answer (against a line\'s end). Agreement: where the game left the repertoire at a position with 100+ games, the simulated score of those games against the games\' own score there, weighted by the games met.');
    out();
    out('| Root | System | At a line end | At their move | Plies in the book (mean) | Their moves from Maia in the book | Sim at exits with 100+ games | Games there | Exits read |');
    out('|---|---|---|---|---|---|---|---|---|');
    for (const row of w.rows) {
      for (const n of names) {
        const gs = recs.filter((r) => r.label === main && r.root === row.root.key && r.system === n);
        if (!gs.length) continue;
        let simSum = 0;
        let gameSum = 0;
        let k = 0;
        for (const g of gs) {
          if (!g.leftFen) continue;
          const a = await gamesAt(g.leftFen);
          if (!a || a.total < 100) continue;
          simSum += g.score;
          gameSum += gamesScore(a, side);
          k++;
        }
        const share = (left: string) => pct((gs.filter((g) => g.left === left).length / gs.length) * 100);
        out(`| ${row.root.line} | ${n} | ${share('line end')}% | ${share('their move')}% | ${pct(gs.reduce((s, g) => s + g.book, 0) / gs.length)} | ${gs.reduce((s, g) => s + g.maiaInBook, 0)} | ${k ? pct((simSum / k) * 100) : '-'} | ${k ? pct((gameSum / k) * 100) : '-'} | ${k} |`);
      }
    }
    out();
    // The judge and Maia's own value, beside each other.
    const judged = recs.filter((r) => r.label === main && r.ending === 'judged' && r.maiaScore !== undefined);
    if (judged.length) {
      const m = (f: (r: Rec) => number) => judged.reduce((s, r) => s + f(r), 0) / judged.length;
      out(`Judged games (${main}): ${judged.length} of ${recs.filter((r) => r.label === main).length}; Stockfish's win chance ${pct(m((r) => r.score) * 100)} on average, Maia 3's own value at the same positions ${pct(m((r) => r.maiaScore!) * 100)}.`);
      const byS = names.map((n) => judged.filter((r) => r.system === n));
      out(`By system, Maia's value: ${names.map((n, j) => `${n} ${pct((byS[j]!.reduce((s, r) => s + r.maiaScore!, 0) / (byS[j]!.length || 1)) * 100)}`).join(', ')} (Stockfish: ${names.map((n, j) => `${n} ${pct((byS[j]!.reduce((s, r) => s + r.score, 0) / (byS[j]!.length || 1)) * 100)}`).join(', ')}; not weighted by reach).`);
      out();
    }
  }
  if (flags.has('calib')) {
    out('## Calibration (Maia against Maia from positions of the chapter with 300+ games, against the games\' own score)');
    out();
    const rows = calibRows(readJsonl<CalRec>(flags.get('calib')!)).sort((a, b) => a.netRmse - b.netRmse);
    out('| Rating | Temperature | Games | Positions | Simulated less games (mean) | RMSE | RMSE net of noise | Maia value less games |');
    out('|---|---|---|---|---|---|---|---|');
    for (const r of rows) out(`| ${r.elo} | ${r.temp} | ${r.n} | ${r.positions} | ${pct(r.bias)} | ${pct(r.rmse)} | ${pct(r.netRmse)} | ${pct(r.maiaBias)} |`);
    out();
  }
  writeFileSync(need('out'), L.join('\n') + '\n');
  say(L.slice(0, 12).join('\n'));
}

/* ------------------------------------------------------------------ judge-check */

async function judgeCheckCmd(): Promise<void> {
  const recs = readJsonl<Rec & { endFen?: string }>(need('games')).filter((r) => r.ending === 'judged' && (!flags.has('label') || r.label === flags.get('label')));
  const n = num('n', 200);
  const pickd = recs.filter((_, i) => i % Math.max(1, Math.floor(recs.length / n)) === 0).slice(0, n);
  const nodes = num('nodes', 1_000_000);
  const P = players(nodes);
  const rows: { a: number; b: number }[] = [];
  const { roots, side = 'white' } = JSON.parse(readFileSync(need('roots'), 'utf8')) as RootsFile;
  await Promise.all(
    pickd.map(async (r) => {
      const root = roots.find((x) => x.key === r.root);
      if (!root) return;
      const p = Chess.fromSetup(parseFen(root.fen).unwrap()).unwrap();
      for (const san of r.sans) p.play(parseSan(p, san)!);
      // A record's score is our side's, the judge's White's.
      rows.push({ a: r.score, b: sideScore((await P.judge(makeFen(p.toSetup()))).white, side) });
    }),
  );
  const d = rows.map((x) => x.b - x.a);
  const mean = d.reduce((s, v) => s + v, 0) / d.length;
  const mad = d.reduce((s, v) => s + Math.abs(v), 0) / d.length;
  say(`judge-check: ${rows.length} judged positions at ${nodes.toLocaleString('en-US')} nodes against the run's own: mean ${pct(mean * 100, 2)} points, mean absolute ${pct(mad * 100, 2)} points`);
}

/* ------------------------------------------------------------------ main */

if (!cmd || cmd === '--help' || flags.has('help')) {
  // The file's head is its help.
  say(readFileSync(import.meta.filename, 'utf8').split('\n').slice(1).filter((l, i, all) => all.slice(0, i + 1).every((x) => x.startsWith('//'))).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
  process.exit(0);
}
const run = { roots: rootsCmd, calibrate: calibrateCmd, run: runCmd, report: reportCmd, 'judge-check': judgeCheckCmd }[cmd ?? ''];
if (!run) stop('a command: roots, calibrate, run, report or judge-check (the head of scripts/audit/simrun.ts)');
run().then(
  () => exitWhenWritten(0, settle),
  (e: unknown) => {
    note(`sim: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
    exitWhenWritten(2, settle);
  },
);
