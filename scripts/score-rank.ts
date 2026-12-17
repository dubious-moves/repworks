#!/usr/bin/env node
// Which of two moves gets the better result? The question a repertoire asks where a position has no
// games of its own, and not "what will White score" (PLAN.md §5.294's first harness, scripts/
// score-compare.ts, scored levels). Here only the order of moves from one position matters: a
// number may be badly calibrated and still pick the move people score best with. A report that
// writes nothing to the repo, each step reading the file the one before wrote and resuming:
//
//   node scripts/score-rank.ts explorer --data ../repworks-data --out explorer.json [--n 1500]
//   node scripts/score-rank.ts candidates --explorer explorer.json --out cand.json [--cache DIR]
//   node scripts/score-rank.ts rollout --explorer explorer.json --cand cand.json --out rollout.json [--only close|sharp|all]
//   node scripts/score-rank.ts report --explorer explorer.json --cand cand.json [--rollout rollout.json]
//
// The truth: the Lichess explorer's score for the player who made each move (win + draw / 2), at
// the app's filter (blitz, rapid and classical, ratings 1600 to 2500), over the positions of the
// repertoire studies in a data repo (every move and variation, shallow first: `explorer` asks about a
// position only where the line to it still had `--parent-games` 200 games, at the app's rate or a
// `--delay` in ms) that have two moves or more of `--min-games` 200 games, whether the repertoire
// plays them or not. Every predictor is asked about the position after each of those moves, at
// equal ratings (Maia 2150, as the app's default filter has it), from the mover's side:
//  - Ms, and Ms settled where Stockfish's line from there comes to rest;
//  - Stockfish at a fixed node count, by Lichess's curve;
//  - Ms after sampled Maia play (`rollout`);
//  - blends of the engine and Ms, fitted on moves of other positions (folds by position).
// Scored on pairs of moves at one position whose results differ for sure (`--z` 2 standard errors of
// the difference): the share of pairs ordered as people's results order them, in bins of the gap, and
// per position whether the predictor's best move is the best in the games and what it gives up in
// points. Sharp: after either move the deep search moved the mover's share 10 points or more from the
// shallow one, or the opponent has an only reply worth 15 points over the next. Intervals: bootstrap
// over positions.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Chess } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { parsePgn, startingPosition } from 'chessops/pgn';
import { parseSan } from 'chessops/san';
import { fenKey } from '../src/core/explorer/search.ts';
import * as ort from 'onnxruntime-web';
import { parseUciMove } from '../src/core/chess/uci.ts';
import { explorerUrl } from '../src/core/explorer/providers.ts';
import { DEFAULT_PREFS } from '../src/core/explorer/prefs.ts';
import { maiaEloFor, clampElo } from '../src/core/maia/encode.ts';
import { createMaiaBatch, type MaiaBatch } from '../src/core/maia/batch.ts';
import { createEngines } from './audit/engine.ts';
import { mean, engineP, pairZ, fitLogistic, logit, predictLogistic, pawnsOf, settle, sharpness, endOf } from './score-compare-lib.ts';
import { rng, shuffle } from './maia-eval-lib.ts';

export interface ExRow {
  uci: string;
  san: string;
  white: number;
  draws: number;
  black: number;
}
export interface ExPos {
  id: string;
  fen: string;
  before: string[];
  move: number;
  rows: ExRow[];
}
/** One candidate move's numbers, all from the side that makes it (its share of the result, 0 to 1). */
export interface Cand {
  id: string;
  uci: string;
  /** The position after the move. */
  fen: string;
  games: number;
  /** The mover's score in the games. */
  score: number;
  ms: number;
  set: number;
  setPlies: number;
  eng: number;
  pawns: number;
  swing: number;
  gap: number;
  sharp: boolean;
}

const args = process.argv.slice(2);
const cmd = args[0];
const flags = new Map<string, string>();
for (let i = 1; i < args.length; i++) {
  const a = args[i]!;
  if (a.startsWith('--')) {
    const nx = args[i + 1];
    if (nx === undefined || nx.startsWith('--')) flags.set(a.slice(2), '');
    else (flags.set(a.slice(2), nx), i++);
  }
}
const flag = (n: string, d: string): string => flags.get(n) ?? d;
const num = (n: string, d: number): number => (flags.has(n) ? Number(flags.get(n)) : d);
const need = (n: string): string => {
  const v = flags.get(n);
  if (!v) {
    console.error(`--${n} is needed`);
    process.exit(2);
  }
  return v;
};
const readJson = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T;
const log = (s: string): void => void process.stderr.write(`${s}\n`);
const ELO = maiaEloFor(DEFAULT_PREFS.ratings);

/* ------------------------------------------------------------------ explorer */

interface Node {
  key: string;
  fen: string;
  before: string[];
  ply: number;
  parent: string | undefined;
}

/** Every position of the repertoire studies' chapters (their moves and variations), once each, with the line that led to it. */
function repertoirePositions(dataDir: string): Node[] {
  const seen = new Map<string, Node>();
  const studies = join(dataDir, 'studies');
  for (const sid of readdirSync(studies)) {
    const meta = join(studies, sid, 'study.json');
    if (!existsSync(meta) || (JSON.parse(readFileSync(meta, 'utf8')) as { kind?: string }).kind !== 'repertoire') continue;
    for (const f of readdirSync(join(studies, sid)).filter((x) => x.endsWith('.pgn'))) {
      for (const game of parsePgn(readFileSync(join(studies, sid, f), 'utf8'))) {
        const start = startingPosition(game.headers).unwrap();
        const walk = (node: { children: { data: { san: string }; children: unknown[] }[] }, pos: Chess, before: string[], ply: number, parent: string | undefined): void => {
          const fen = makeFen(pos.toSetup());
          const key = fenKey(fen);
          if (!seen.has(key)) seen.set(key, { key, fen, before, ply, parent });
          for (const child of node.children) {
            const move = parseSan(pos, child.data.san);
            if (!move) continue;
            const next = pos.clone();
            next.play(move);
            walk(child as never, next, [...before, fen].slice(-7), ply + 1, key);
          }
        };
        walk(game.moves as never, start, [], 0, undefined);
      }
    }
  }
  return [...seen.values()].sort((a, b) => a.ply - b.ply);
}

async function explorer(dataDir: string, out: string): Promise<void> {
  const token = process.env['LICHESS_TOKEN'];
  if (!token) {
    console.error('LICHESS_TOKEN is needed');
    process.exit(2);
  }
  const all = repertoirePositions(dataDir).filter((n) => n.ply <= num('max-ply', 22));
  const done: Record<string, ExPos> = existsSync(out) ? readJson(out) : {};
  const skipped = new Set<string>(); // positions whose line had too few games to be worth asking about
  const parentGames = num('parent-games', 200);
  const budget = num('n', 1500);
  const total = (p: ExPos): number => p.rows.reduce((s, r) => s + r.white + r.draws + r.black, 0);
  log(`explorer: ${all.length} positions in the repertoire studies to ply ${num('max-ply', 22)}, ${Object.keys(done).length} kept`);
  let asked = 0;
  for (const n of all) {
    if (done[n.key]) continue;
    // Games only thin out down a line: a position whose parent had too few is left unasked (a transposition could differ).
    if (n.parent !== undefined && (skipped.has(n.parent) || !done[n.parent] || total(done[n.parent]!) < parentGames)) {
      skipped.add(n.key);
      continue;
    }
    if (asked >= budget) break;
    const url = explorerUrl(n.fen, { db: 'lichess', speeds: DEFAULT_PREFS.speeds, ratings: DEFAULT_PREFS.ratings, games: 0 } as never);
    for (let attempt = 0; attempt < 6; attempt++) {
      const r = await fetch(url, { headers: { authorization: `Bearer ${token}` } }).catch(() => null);
      if (r?.ok) {
        const j = (await r.json()) as { moves: { uci: string; san: string; white: number; draws: number; black: number }[] };
        done[n.key] = { id: n.key, fen: n.fen, before: n.before, move: (n.ply >> 1) + 1, rows: j.moves.map((m) => ({ uci: m.uci, san: m.san, white: m.white, draws: m.draws, black: m.black })) };
        break;
      }
      const wait = r?.status === 429 ? 61000 : 3000;
      log(`explorer ${r?.status}: waiting ${wait / 1000} s`);
      await new Promise((x) => setTimeout(x, wait));
    }
    if (++asked % 20 === 0) {
      writeFileSync(out, JSON.stringify(done));
      log(`explorer ${asked} asked, ply ${n.ply}, ${Object.values(done).filter((p) => p.rows.filter((r) => r.white + r.draws + r.black >= 200).length >= 2).length} with 2+ moves of 200+ games`);
    }
    await new Promise((x) => setTimeout(x, num('delay', 3750)));
  }
  writeFileSync(out, JSON.stringify(done));
  log(`explorer done: ${asked} asked`);
}

/* ------------------------------------------------------------------ candidates */

const posOf = (fen: string): Chess => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
const total = (r: ExRow): number => r.white + r.draws + r.black;
/** The mover's score in the games: White's for White to move. */
const moverScore = (r: ExRow, white: boolean): number => ((white ? r.white : r.black) + r.draws / 2) / total(r);

/** The moves of a position that have games enough, as (move, after-position FEN). */
function candidatesOf(p: ExPos, minGames: number): { r: ExRow; after: string }[] {
  const out: { r: ExRow; after: string }[] = [];
  for (const r of p.rows) {
    if (total(r) < minGames) continue;
    const pos = posOf(p.fen);
    const move = parseUciMove(pos, r.uci);
    if (!move) continue;
    pos.play(move);
    out.push({ r, after: makeFen(pos.toSetup()) });
  }
  return out;
}

async function openMaia(): Promise<MaiaBatch> {
  ort.env.wasm.numThreads = num('threads', 4);
  const session = await ort.InferenceSession.create(readFileSync(join(import.meta.dirname, '..', 'vendor', 'maia', 'maia3-23m.onnx')));
  return createMaiaBatch({
    history: true,
    run: async (tokens, elos, n) => {
      const o = await session.run({
        tokens: new ort.Tensor('float32', tokens, [n, 64, 96]),
        elo_self: new ort.Tensor('float32', elos, [n]),
        elo_oppo: new ort.Tensor('float32', Float32Array.from(elos), [n]),
      });
      return { moves: o['logits_move']!.data as Float32Array, values: o['logits_value']!.data as Float32Array };
    },
    defer: (fn) => setImmediate(fn),
  });
}

/** The side to move's expected score at `fen` (the game's result where it is over). */
async function msAt(batch: MaiaBatch, fen: string, before: string[]): Promise<number> {
  const pos = posOf(fen);
  const end = endOf(pos).result;
  const white = fen.split(' ')[1] === 'w';
  if (end !== undefined) return white ? end : 1 - end;
  return (await batch.ask(pos, clampElo(ELO), before.slice(-7))).value;
}

async function candidates(exPath: string, out: string): Promise<void> {
  const ex = Object.values(readJson<Record<string, ExPos>>(exPath));
  const minGames = num('min-games', 200);
  const done: Record<string, Cand> = existsSync(out) ? readJson(out) : {};
  const pool = createEngines({ engine: 'lite18', size: num('threads', 4), ...(flags.has('cache') ? { cacheDir: flag('cache', '') } : {}) });
  const batch = await openMaia();
  const shallow = num('shallow', 400);
  const deep = num('deep', 100_000);
  // Positions with two moves or more that have games enough.
  const todo = ex.map((p) => ({ p, cs: candidatesOf(p, minGames) })).filter((x) => x.cs.length >= 2 && x.cs.some((c) => !done[`${x.p.id}:${c.r.uci}`]));
  log(`candidates: ${todo.length} positions with 2+ moves of ${minGames}+ games (of ${ex.length} asked)`);
  let k = 0;
  const t0 = Date.now();
  for (let at = 0; at < todo.length; at += 8) {
    await Promise.all(
      todo.slice(at, at + 8).flatMap(({ p, cs }) =>
        cs.map(async ({ r, after }) => {
          const key = `${p.id}:${r.uci}`;
          if (done[key]) return;
          const moverWhite = p.fen.split(' ')[1] === 'w';
          // After the move the other side is to move: both searches say White's side; the mover's share follows.
          const [s, d] = await Promise.all([pool.search({ fen: after, nodes: shallow }), pool.search({ fen: after, nodes: deep, lines: 2 })]);
          if (!s[0] || !d[0]) return;
          const sh = sharpness(s[0].score, d[0].score, d[1]?.score);
          const mover = (x: number): number => (moverWhite ? x : 1 - x);
          const line = settle(after, d[0].pv, 8);
          const before = [...p.before, p.fen];
          const raw = 1 - (await msAt(batch, after, before)); // the side to move after the move is the opponent: flip to the mover
          const setFen = line.fens[line.plies]!;
          const setMs = line.plies === 0 ? raw : setScore(await msAt(batch, setFen, [...before, ...line.fens.slice(0, line.plies)]), setFen, after);
          done[key] = {
            id: p.id,
            uci: r.uci,
            fen: after,
            games: total(r),
            score: moverScore(r, moverWhite),
            ms: raw,
            set: setMs,
            setPlies: line.plies,
            eng: mover(engineP(d[0].score)),
            pawns: moverWhite ? pawnsOf(d[0].score) : -pawnsOf(d[0].score),
            swing: sh.swing,
            gap: sh.gap,
            sharp: sh.sharp,
          };
        }),
      ),
    );
    k += Math.min(8, todo.length - at);
    if ((at / 8) % 10 === 9 || at + 8 >= todo.length) {
      writeFileSync(out, JSON.stringify(done));
      log(`candidates ${k}/${todo.length} (${Math.round((Date.now() - t0) / 1000)} s)`);
    }
  }
  pool.quit();
  writeFileSync(out, JSON.stringify(done));
}

/** `ms` is the side to move's score at `setFen`; the mover of the candidate is the side NOT to move at `after`. White's score there, then the mover's. */
function setScore(ms: number, setFen: string, after: string): number {
  const whiteScore = setFen.split(' ')[1] === 'w' ? ms : 1 - ms;
  const moverWhite = after.split(' ')[1] === 'b';
  return moverWhite ? whiteScore : 1 - whiteScore;
}

/* ------------------------------------------------------------------ rollout */

async function rollout(exPath: string, candPath: string, out: string): Promise<void> {
  const ex = readJson<Record<string, ExPos>>(exPath);
  const cand = readJson<Record<string, Cand>>(candPath);
  const n = num('n', 10);
  const plies = num('plies', 8);
  const only = flag('only', 'close');
  const done: Record<string, number> = existsSync(out) ? readJson(out) : {};
  const batch = await openMaia();
  const rand = rng(num('seed', 9));
  // `close` (the default): the moves the engine keeps within 3 points of its best, in the positions where any move is sharp: the choice
  // a preparation has, where a shallow look is least sure (the rollout costs about 2 s a candidate).
  const top = new Map<string, number>();
  for (const c of Object.values(cand)) top.set(c.id, Math.max(top.get(c.id) ?? 0, c.eng));
  const keys = Object.keys(cand).filter((k) => {
    if (done[k]) return false;
    if (only === 'all') return true;
    const c = cand[k]!;
    if (!(c.sharp || positionIsSharp(cand, c.id))) return false;
    return only === 'sharp' || c.eng >= top.get(c.id)! - 0.03;
  });
  log(`rollout: ${keys.length} candidates, ${n} continuations of ${plies} plies`);
  let k = 0;
  const t0 = Date.now();
  for (let at = 0; at < keys.length; at += 6) {
    await Promise.all(
      keys.slice(at, at + 6).map(async (key) => {
        const c = cand[key]!;
        const p = ex[c.id]!;
        const moverWhite = p.fen.split(' ')[1] === 'w';
        const ends = await Promise.all(Array.from({ length: n }, () => continuation(batch, c.fen, [...p.before, p.fen], rand, plies)));
        done[key] = mean(ends.map((w) => (moverWhite ? w : 1 - w)));
      }),
    );
    k += Math.min(6, keys.length - at);
    if ((at / 6) % 10 === 9 || at + 6 >= keys.length) {
      writeFileSync(out, JSON.stringify(done));
      log(`rollout ${k}/${keys.length} (${Math.round((Date.now() - t0) / 1000)} s)`);
    }
  }
  writeFileSync(out, JSON.stringify(done));
}

const positionIsSharp = (cand: Record<string, Cand>, id: string): boolean => Object.values(cand).some((c) => c.id === id && c.sharp);

/** White's score at the end of one continuation of `plies` plies drawn from Maia's policy. */
async function continuation(batch: MaiaBatch, fen0: string, before0: string[], rand: () => number, plies: number): Promise<number> {
  let fen = fen0;
  let before = before0;
  const pos = posOf(fen);
  for (let i = 0; i < plies && !pos.isEnd(); i++) {
    const a = await batch.ask(pos, clampElo(ELO), before.slice(-7));
    if (!a.policy.length) break;
    const sum = a.policy.reduce((s, m) => s + m.prob, 0);
    let r = rand() * sum;
    let pick = a.policy[a.policy.length - 1]!;
    for (const m of a.policy) {
      r -= m.prob;
      if (r <= 0) {
        pick = m;
        break;
      }
    }
    const move = parseUciMove(pos, pick.uci);
    if (!move) break;
    before = [...before, fen];
    pos.play(move);
    fen = makeFen(pos.toSetup());
  }
  const end = endOf(pos).result;
  const v = end ?? (await msAt(batch, fen, before)); // the side to move's, unless the game is over (White's)
  if (end !== undefined) return end;
  return fen.split(' ')[1] === 'w' ? v : 1 - v;
}

/* ------------------------------------------------------------------ report */

interface PosCands {
  id: string;
  cs: Cand[];
  sharp: boolean;
}

const zOf = pairZ;

interface Predictor {
  id: string;
  label: string;
  value(c: Cand, key: string): number | undefined;
}

function report(exPath: string, candPath: string, rollPath?: string): void {
  const cand = readJson<Record<string, Cand>>(candPath);
  const roll = rollPath ? readJson<Record<string, number>>(rollPath) : {};
  const z = num('z', 2);
  const by = new Map<string, Cand[]>();
  for (const c of Object.values(cand)) by.set(c.id, [...(by.get(c.id) ?? []), c]);
  const positions: PosCands[] = [...by].map(([id, cs]) => ({ id, cs, sharp: cs.some((c) => c.sharp) })).filter((p) => p.cs.length >= 2);
  void exPath;
  const keyOf = (c: Cand): string => `${c.id}:${c.uci}`;

  // Blends: a pairwise logistic fit on the differences inside a position, folds by position.
  const folds = 10;
  const order = shuffle(positions.map((_, i) => i), rng(4));
  const foldOf = new Map(order.map((pi, k) => [positions[pi]!.id, k % folds]));
  const blends = new Map<string, Map<string, number>>(); // blend id -> candidate key -> value
  const blendDefs: { id: string; label: string; f: (c: Cand) => number[] }[] = [
    { id: 'eng+ms', label: 'engine + Ms (fitted on other positions)', f: (c) => [c.pawns, logit(c.ms)] },
    { id: 'eng+set', label: 'engine + Ms settled (fitted on other positions)', f: (c) => [c.pawns, logit(c.set)] },
    { id: 'eng+ms+set', label: 'engine + Ms + Ms settled (fitted on other positions)', f: (c) => [c.pawns, logit(c.ms), logit(c.set)] },
  ];
  const pairsOf = (ps: PosCands[]): [Cand, Cand][] => ps.flatMap((p) => p.cs.flatMap((a, i) => p.cs.slice(i + 1).map((b): [Cand, Cand] => [a, b])));
  for (const d of blendDefs) {
    const vals = new Map<string, number>();
    for (let f = 0; f < folds; f++) {
      const train = pairsOf(positions.filter((p) => foldOf.get(p.id) !== f)).filter(([a, b]) => Math.abs(zOf(a, b)) >= 1.5);
      const rows: number[][] = [];
      const y: number[] = [];
      for (const [a, b] of train) {
        const diff = d.f(a).map((x, i) => x - d.f(b)[i]!);
        const better = a.score > b.score ? 1 : 0;
        rows.push(diff, diff.map((x) => -x));
        y.push(better, 1 - better);
      }
      const w = fitLogistic(rows, y, 1e-3);
      for (const p of positions.filter((q) => foldOf.get(q.id) === f)) for (const c of p.cs) vals.set(keyOf(c), predictLogistic([0, ...w.slice(1)], d.f(c)));
    }
    blends.set(d.id, vals);
  }

  const predictors: Predictor[] = [
    { id: 'ms', label: 'Ms', value: (c) => c.ms },
    { id: 'set', label: 'Ms settled', value: (c) => c.set },
    { id: 'eng', label: 'engine (Lichess\'s curve)', value: (c) => c.eng },
    ...blendDefs.map((d): Predictor => ({ id: d.id, label: d.label, value: (c) => blends.get(d.id)!.get(keyOf(c)) })),
    ...(Object.keys(roll).length ? [{ id: 'roll', label: 'Ms after sampled Maia play (sharp positions only)', value: (c: Cand) => roll[keyOf(c)] } as Predictor] : []),
  ];

  const lines: string[] = [];
  const nPairs = pairsOf(positions).length;
  lines.push(`# Which move do people score better with: ${positions.length} positions, ${nPairs} pairs of moves (${positions.filter((p) => p.sharp).length} positions sharp)\n`);
  lines.push(`Pairs whose results differ by ${z}+ standard errors in the games ("sure pairs"), and the share a predictor orders as the games do (50% is chance). Intervals: 95%, bootstrap over positions.\n`);

  const strata: { name: string; ps: PosCands[] }[] = [
    { name: 'all', ps: positions },
    { name: 'quiet', ps: positions.filter((p) => !p.sharp) },
    { name: 'sharp', ps: positions.filter((p) => p.sharp) },
  ];
  const rand = rng(21);
  const agree = (pr: Predictor, ps: PosCands[], keep: (a: Cand, b: Cand) => boolean = () => true): { hit: number; n: number }[] =>
    ps.map((p) => {
      let hit = 0;
      let n = 0;
      for (const [a, b] of pairsOf([p])) {
        if (Math.abs(zOf(a, b)) < z || !keep(a, b)) continue;
        const va = pr.value(a, keyOf(a));
        const vb = pr.value(b, keyOf(b));
        if (va === undefined || vb === undefined || Number.isNaN(va) || Number.isNaN(vb) || va === vb) continue;
        n++;
        if ((va > vb) === (a.score > b.score)) hit++;
      }
      return { hit, n };
    });
  const ci = (rs: { hit: number; n: number }[]): string => {
    const n = rs.reduce((s, r) => s + r.n, 0);
    if (!n) return '–';
    const h = rs.reduce((s, r) => s + r.hit, 0) / n;
    const bs: number[] = [];
    for (let i = 0; i < 1000; i++) {
      let hh = 0;
      let nn = 0;
      for (let j = 0; j < rs.length; j++) {
        const r = rs[Math.floor(rand() * rs.length)]!;
        hh += r.hit;
        nn += r.n;
      }
      if (nn) bs.push(hh / nn);
    }
    bs.sort((a, b) => a - b);
    return `${(h * 100).toFixed(1)} (${(bs[25]! * 100).toFixed(0)}–${(bs[974]! * 100).toFixed(0)}; ${n})`;
  };
  lines.push(`## Share of sure pairs ordered right (in brackets the interval and the number of pairs)\n`);
  lines.push(`| predictor | ${strata.map((s) => s.name).join(' | ')} |`);
  lines.push(`| --- |${strata.map(() => ' --- |').join('')}`);
  for (const pr of predictors) lines.push(`| ${pr.label} | ${strata.map((s) => ci(agree(pr, s.ps))).join(' | ')} |`);
  lines.push('');

  // Against Ms, paired: the change in the share, on the same pairs.
  lines.push(`## The change against Ms, on the same pairs (points of share, positive is better; interval over positions)\n`);
  lines.push(`| predictor | ${strata.map((s) => s.name).join(' | ')} |`);
  lines.push(`| --- |${strata.map(() => ' --- |').join('')}`);
  const msP = predictors[0]!;
  for (const pr of predictors.slice(1)) {
    const cells = strata.map((s) => {
      const both = s.ps.map((p) => {
        let a = 0;
        let b = 0;
        let n = 0;
        for (const [x, y] of pairsOf([p])) {
          if (Math.abs(zOf(x, y)) < z) continue;
          const v1 = pr.value(x, keyOf(x));
          const v2 = pr.value(y, keyOf(y));
          if (v1 === undefined || v2 === undefined || Number.isNaN(v1) || Number.isNaN(v2) || v1 === v2) continue;
          n++;
          if ((v1 > v2) === (x.score > y.score)) a++;
          if ((msP.value(x, keyOf(x))! > msP.value(y, keyOf(y))!) === (x.score > y.score)) b++;
        }
        return { a, b, n };
      });
      const N = both.reduce((q, r) => q + r.n, 0);
      if (!N) return '–';
      const d = both.reduce((q, r) => q + r.a - r.b, 0) / N;
      const bs: number[] = [];
      for (let i = 0; i < 1000; i++) {
        let dd = 0;
        let nn = 0;
        for (let j = 0; j < both.length; j++) {
          const r = both[Math.floor(rand() * both.length)]!;
          dd += r.a - r.b;
          nn += r.n;
        }
        if (nn) bs.push(dd / nn);
      }
      bs.sort((a, b) => a - b);
      return `${(d * 100).toFixed(1)} (${(bs[25]! * 100).toFixed(1)} to ${(bs[974]! * 100).toFixed(1)})`;
    });
    lines.push(`| ${pr.label} | ${cells.join(' | ')} |`);
  }
  lines.push('');

  // By the size of the gap between the moves in the games.
  lines.push(`## By how far apart the games put the moves (all positions; sure pairs)\n`);
  const bins: [number, number][] = [[0, 3], [3, 6], [6, 10], [10, 100]];
  lines.push(`| predictor | ${bins.map(([a, b]) => `${a}–${b === 100 ? '' : b} points`).join(' | ')} |`);
  lines.push(`| --- |${bins.map(() => ' --- |').join('')}`);
  for (const pr of predictors) {
    const cells = bins.map(([lo, hi]) => {
      let hit = 0;
      let n = 0;
      for (const [a, b] of pairsOf(positions)) {
        const gap = Math.abs(a.score - b.score) * 100;
        if (Math.abs(zOf(a, b)) < z || gap < lo || gap >= hi) continue;
        const va = pr.value(a, keyOf(a));
        const vb = pr.value(b, keyOf(b));
        if (va === undefined || vb === undefined || Number.isNaN(va) || Number.isNaN(vb) || va === vb) continue;
        n++;
        if ((va > vb) === (a.score > b.score)) hit++;
      }
      return n ? `${((hit / n) * 100).toFixed(0)} (${n})` : '–';
    });
    lines.push(`| ${pr.label} | ${cells.join(' | ')} |`);
  }
  lines.push('');

  // Where the engine cannot tell the two moves apart: the case a repertoire has, with a choice between moves that are all fine.
  const engGap = (a: Cand, b: Cand): number => Math.abs(a.eng - b.eng) * 100;
  const gapStrata: { name: string; keep: (a: Cand, b: Cand) => boolean }[] = [
    { name: 'engine within 3 points', keep: (a, b) => engGap(a, b) < 3 },
    { name: 'engine 3 to 8 points apart', keep: (a, b) => engGap(a, b) >= 3 && engGap(a, b) < 8 },
    { name: 'engine 8+ points apart', keep: (a, b) => engGap(a, b) >= 8 },
  ];
  lines.push(`## By how far apart the engine puts the two moves (sure pairs, all positions; the first column is the repertoire's case: moves the engine calls equal)\n`);
  lines.push(`| predictor | ${gapStrata.map((g) => g.name).join(' | ')} |`);
  lines.push(`| --- |${gapStrata.map(() => ' --- |').join('')}`);
  for (const pr of predictors) lines.push(`| ${pr.label} | ${gapStrata.map((g) => ci(agree(pr, positions, g.keep))).join(' | ')} |`);
  lines.push('');
  lines.push(`Sharp positions only, the same split:\n`);
  lines.push(`| predictor | ${gapStrata.map((g) => g.name).join(' | ')} |`);
  lines.push(`| --- |${gapStrata.map(() => ' --- |').join('')}`);
  for (const pr of predictors) lines.push(`| ${pr.label} | ${gapStrata.map((g) => ci(agree(pr, positions.filter((p) => p.sharp), g.keep))).join(' | ')} |`);
  lines.push('');

  if (Object.keys(roll).length) {
    const has = (a: Cand, b: Cand): boolean => roll[keyOf(a)] !== undefined && roll[keyOf(b)] !== undefined;
    lines.push(`## On the pairs sampled Maia play covers (moves the engine keeps within 3 points of its best, in sharp positions)\n`);
    lines.push(`| predictor | sure pairs ordered right |`);
    lines.push(`| --- | --- |`);
    for (const pr of predictors) lines.push(`| ${pr.label} | ${ci(agree(pr, positions.filter((p) => p.sharp), has))} |`);
    lines.push('');
  }

  // The pick among the moves the engine keeps within 3 points of its best: the choice a preparation has.
  lines.push(`## The pick among the moves the engine keeps within 3 points of its best\n`);
  lines.push(`Positions with two such moves or more, where the games separate the best of them from the next by ${z}+ standard errors. "Found": the pick is the games' best of them. "Gives up": the games' score of that move less the pick's, in points. Chance finds the share in the last column.\n`);
  lines.push(`| predictor | found | found, sharp | gives up | gives up, sharp |`);
  lines.push(`| --- | --- | --- | --- | --- |`);
  const close = (p: PosCands): Cand[] => {
    const top = Math.max(...p.cs.map((c) => c.eng));
    return p.cs.filter((c) => c.eng >= top - 0.03);
  };
  const closePs = positions.filter((p) => close(p).length >= 2);
  const decided = (p: PosCands): boolean => {
    const b = [...close(p)].sort((x, y) => y.score - x.score);
    return Math.abs(zOf(b[0]!, b[1]!)) >= z;
  };
  for (const pr of predictors) {
    const cell = (ps: PosCands[]): [string, string] => {
      let found = 0;
      let n = 0;
      let up = 0;
      for (const p of ps.filter(decided)) {
        const cs = close(p);
        const best = [...cs].sort((a, b) => b.score - a.score)[0]!;
        const vals = cs.map((c) => ({ c, v: pr.value(c, keyOf(c)) })).filter((x) => x.v !== undefined && !Number.isNaN(x.v));
        if (vals.length < cs.length) continue;
        const pick = vals.sort((a, b) => b.v! - a.v!)[0]!.c;
        n++;
        if (pick === best) found++;
        up += (best.score - pick.score) * 100;
      }
      return n ? [`${((found / n) * 100).toFixed(0)}% (${n})`, (up / n).toFixed(2)] : ['–', '–'];
    };
    const all = cell(closePs);
    const sharp = cell(closePs.filter((p) => p.sharp));
    lines.push(`| ${pr.label} | ${all[0]} | ${sharp[0]} | ${all[1]} | ${sharp[1]} |`);
  }
  lines.push(`| chance | ${pct1(mean(closePs.filter(decided).map((p) => 1 / close(p).length)))} | ${pct1(mean(closePs.filter((p) => p.sharp && decided(p)).map((p) => 1 / close(p).length)))} | | |`);
  lines.push('');

  // The pick: the predictor's best move of a position against the games' best.
  lines.push(`## The pick: the move a predictor likes best in each position\n`);
  lines.push(`Positions where the games separate the best move from the rest by ${z}+ standard errors. "Found": the pick is the games' best move. "Gives up": the games' score of the best move less the pick's, in points, mean. Chance finds ${pct1(mean(positions.map((p) => 1 / p.cs.length)))}.\n`);
  lines.push(`| predictor | found, all | found, sharp | gives up, all | gives up, sharp |`);
  lines.push(`| --- | --- | --- | --- | --- |`);
  for (const pr of predictors) {
    const cell = (ps: PosCands[]): [string, string] => {
      let found = 0;
      let n = 0;
      let up = 0;
      for (const p of ps) {
        const best = [...p.cs].sort((a, b) => b.score - a.score);
        if (Math.abs(zOf(best[0]!, best[1]!)) < z) continue;
        const vals = p.cs.map((c) => ({ c, v: pr.value(c, keyOf(c)) })).filter((x) => x.v !== undefined && !Number.isNaN(x.v));
        if (vals.length < p.cs.length) continue;
        const pick = vals.sort((a, b) => b.v! - a.v!)[0]!.c;
        n++;
        if (pick === best[0]) found++;
        up += (best[0]!.score - pick.score) * 100;
      }
      return n ? [`${((found / n) * 100).toFixed(0)}% (${n})`, (up / n).toFixed(2)] : ['–', '–'];
    };
    const all = cell(positions);
    const sharp = cell(positions.filter((p) => p.sharp));
    lines.push(`| ${pr.label} | ${all[0]} | ${sharp[0]} | ${all[1]} | ${sharp[1]} |`);
  }
  lines.push('');
  console.log(lines.join('\n'));
}
const pct1 = (x: number): string => `${(x * 100).toFixed(0)}%`;

/* ------------------------------------------------------------------ main */

if (cmd === 'explorer') await explorer(need('data'), need('out'));
else if (cmd === 'candidates') await candidates(need('explorer'), need('out'));
else if (cmd === 'rollout') await rollout(need('explorer'), need('cand'), need('out'));
else if (cmd === 'report') report(need('explorer'), need('cand'), flags.get('rollout'));
else {
  console.error('usage: score-rank.ts explorer|candidates|rollout|report (see the head of the file)');
  process.exitCode = 2;
}
process.exit(process.exitCode ?? 0);
