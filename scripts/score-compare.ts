#!/usr/bin/env node
// Which number predicts what people score from a position that has no games, in the sharp positions
// where Maia's score (Ms) is blind to tactics as well as in the quiet ones (PLAN.md §5.294)? A
// report that writes nothing to the repo, on a Lichess dump part, each step reading the file the one
// before wrote and resuming from its own:
//
//   node scripts/score-compare.ts sample <dump.pgn.zst> --out sample.json [--per 2000]
//   node scripts/score-compare.ts engine --sample sample.json --out engine.json [--cache DIR]
//   node scripts/score-compare.ts maia --sample sample.json --engine engine.json --out maia.json
//   node scripts/score-compare.ts rollout --sample sample.json --out rollout.json [--limit 600]
//   node scripts/score-compare.ts report --sample sample.json --engine engine.json --maia maia.json [--rollout rollout.json]
//
// The sample: one position a game, from rapid and classical games of two players of about the same
// rating (within `--gap` 50 of each other, both within `--width` 100 of a band's centre), no game
// lost on time, fullmoves 6 to 25 with 16 pieces or more and the mover's clock at least 30 s: where
// a repertoire leaves the explorer's games, the positions are mostly unique. The outcome is White's
// score in the game.
//
// The predictors, each White's expected score in the position:
//  - Ms: Maia 3's value head (the 23M model with the seven positions before it, at the players'
//    ratings), as the app asks it, and Ms settled: asked where Stockfish's line from the position
//    comes to rest (no capture, check or promotion next, at most 8 plies), so that a half-played
//    exchange is not scored in the middle (the dips of §5.294's scan);
//  - the engine: Stockfish's score at a fixed node count (one thread, so every run gives the same
//    numbers) by Lichess's curve, and the same fitted on this sample;
//  - Ms after sampled Maia play (`rollout`): the mean of Ms at the end of `--n` continuations of
//    `--plies` plies each, each move drawn from Maia's own policy;
//  - blends of those by logistic regression, scored on folds they were not fitted on.
// Sharp means the deep search moved White's share by 10 points or more from a shallow one, or the
// best move is worth 15 points over the second: what a shallow look misses. Everything is scored by
// Brier against the game's result, as skill over the band's mean, and differences come with a 95%
// interval from a bootstrap over games.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Chess } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import * as ort from 'onnxruntime-web';
import { parseUciMove } from '../src/core/chess/uci.ts';
import type { Score } from '../src/core/engine/uci.ts';
import { createMaiaBatch, type MaiaBatch } from '../src/core/maia/batch.ts';
import { clampElo } from '../src/core/maia/encode.ts';
import { createEngines } from './audit/engine.ts';
import { dumpLines, gamesOf, pairedBootstrap, pliesOf, replay, rng, shuffle, speedOf } from './maia-eval-lib.ts';
import { BEFORE_KEPT } from './maia-eval-types.ts';
import { crossValidated, endOf, engineP, logit, mean, pawnsOf, settle, sharpness, squaredErrors } from './score-compare-lib.ts';

export interface SamplePos {
  id: string;
  band: number;
  /** Fullmove number of the position. */
  move: number;
  fen: string;
  before: string[];
  white: number;
  black: number;
  /** White's score in the game: 1, 0.5, 0. */
  result: number;
  speed: string;
  termination: string;
}
export interface EngineRow {
  shallow: Score;
  deep: Score;
  second?: Score;
  pv: string[];
  depth: number;
}
export interface MaiaRow {
  ms: number;
  /** Ms where the engine's line settles, and how many plies on that is. */
  set: number;
  setPlies: number;
  /** Maia's likeliest move's share. */
  top: number;
}
export interface RollRow {
  mean: number;
  sd: number;
  n: number;
}

const args = process.argv.slice(2);
const cmd = args[0];
const flags = new Map<string, string>();
const rest: string[] = [];
for (let i = 1; i < args.length; i++) {
  const a = args[i]!;
  if (a.startsWith('--')) {
    const nx = args[i + 1];
    if (nx === undefined || nx.startsWith('--')) flags.set(a.slice(2), '');
    else (flags.set(a.slice(2), nx), i++);
  } else rest.push(a);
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

/* ------------------------------------------------------------------ sample */

async function sample(path: string, out: string): Promise<void> {
  const bands = flag('bands', '1500,1900,2300').split(',').map(Number);
  const width = num('width', 100);
  const gap = num('gap', 50);
  const per = num('per', 2000);
  const speeds = flag('speeds', 'rapid,classical').split(',');
  const moves: [number, number] = [num('from', 6), num('to', 25)];
  const rand = rng(num('seed', 1));
  const all: SamplePos[] = [];
  let read = 0;
  for await (const g of gamesOf(dumpLines(path))) {
    read++;
    const h = g.headers;
    const speed = speedOf(h['Event'] ?? '');
    const term = h['Termination'] ?? '';
    if (!speed || !speeds.includes(speed) || term === 'Abandoned' || (term === 'Time forfeit' && !flags.has('keep-time-forfeits'))) continue;
    const wr = Number(h['WhiteElo']);
    const br = Number(h['BlackElo']);
    const result = { '1-0': 1, '0-1': 0, '1/2-1/2': 0.5 }[h['Result'] ?? ''];
    if (result === undefined || !Number.isFinite(wr) || !Number.isFinite(br) || Math.abs(wr - br) > gap) continue;
    const band = bands.find((b) => Math.abs(wr - b) <= width && Math.abs(br - b) <= width);
    if (band === undefined) continue;
    const { fens, candidates } = replay(pliesOf(g.moves), { moves, pieces: [16, 32], minClock: 30 });
    if (!candidates.length) continue;
    const c = candidates[Math.floor(rand() * candidates.length)]!;
    const id = /\/(\w+)$/.exec(h['Site'] ?? '')?.[1] ?? `g${read}`;
    all.push({ id, band, move: (c.ply >> 1) + 1, fen: fens[c.ply]!, before: fens.slice(Math.max(0, c.ply - BEFORE_KEPT), c.ply), white: wr, black: br, result, speed, termination: term });
    if (flags.has('max-games') && all.length >= num('max-games', 0)) break;
  }
  const take = bands.flatMap((b) => {
    const mine = all.filter((p) => p.band === b);
    log(`band ${b}: ${mine.length} candidates`);
    return shuffle(mine, rand).slice(0, per);
  });
  log(`read ${read} games, kept ${take.length}`);
  writeFileSync(out, JSON.stringify(take));
}

/* ------------------------------------------------------------------ engine */

async function engine(samplePath: string, out: string): Promise<void> {
  const sampled = readJson<SamplePos[]>(samplePath);
  const done: Record<string, EngineRow> = existsSync(out) ? readJson(out) : {};
  const cacheDir = flags.get('cache');
  const pool = createEngines({ engine: flag('engine', 'lite18') as 'lite18' | 'sf19' | 'native', size: num('threads', 4), ...(cacheDir ? { cacheDir } : {}) });
  const shallow = num('shallow', 400);
  const deep = num('deep', 100_000);
  const todo = sampled.filter((p) => !done[p.id]);
  log(`engine: ${todo.length} positions to search (${Object.keys(done).length} kept), ${shallow} and ${deep} nodes`);
  const t0 = Date.now();
  let k = 0;
  for (let at = 0; at < todo.length; at += 32) {
    await Promise.all(
      todo.slice(at, at + 32).map(async (p) => {
        const [s, d] = await Promise.all([pool.search({ fen: p.fen, nodes: shallow }), pool.search({ fen: p.fen, nodes: deep, lines: 2 })]);
        const best = d[0] ?? s[0];
        if (!best || !s[0]) return;
        done[p.id] = { shallow: s[0].score, deep: best.score, ...(d[1] ? { second: d[1].score } : {}), pv: best.pv, depth: best.depth };
      }),
    );
    k += Math.min(32, todo.length - at);
    if ((at / 32) % 10 === 9 || at + 32 >= todo.length) {
      writeFileSync(out, JSON.stringify(done));
      log(`engine ${k}/${todo.length} (${Math.round((Date.now() - t0) / 1000)} s)`);
    }
  }
  pool.quit();
  writeFileSync(out, JSON.stringify(done));
}

/* ------------------------------------------------------------------ maia */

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

const posOf = (fen: string): Chess => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
const whiteOf = (fen: string, v: number): number => (fen.split(' ')[1] === 'w' ? v : 1 - v);
/** The rating asked at for the side to move: its own, and the other's as the opponent (the app's way). */
const elosOf = (p: SamplePos, fen: string): number => clampElo(fen.split(' ')[1] === 'w' ? p.white : p.black);

/** White's expected score at `fen` (the game's result where it is over); `before`: the positions that led to it. */
async function msAt(batch: MaiaBatch, p: SamplePos, fen: string, before: string[]): Promise<{ ms: number; top: number }> {
  const pos = posOf(fen);
  const end = endOf(pos).result;
  if (end !== undefined) return { ms: end, top: 1 };
  const a = await batch.ask(pos, elosOf(p, fen), before.slice(-BEFORE_KEPT));
  return { ms: whiteOf(fen, a.value), top: a.policy[0]?.prob ?? 0 };
}

async function maia(samplePath: string, enginePath: string, out: string): Promise<void> {
  const sampled = readJson<SamplePos[]>(samplePath);
  const eng = readJson<Record<string, EngineRow>>(enginePath);
  const done: Record<string, MaiaRow> = existsSync(out) ? readJson(out) : {};
  const batch = await openMaia();
  const todo = sampled.filter((p) => eng[p.id] && !done[p.id]);
  log(`maia: ${todo.length} positions`);
  const t0 = Date.now();
  let k = 0;
  for (let at = 0; at < todo.length; at += 64) {
    await Promise.all(
      todo.slice(at, at + 64).map(async (p) => {
        const e = eng[p.id]!;
        const raw = await msAt(batch, p, p.fen, p.before);
        const s = settle(p.fen, e.pv, num('max-plies', 8));
        const set = s.plies === 0 ? raw : await msAt(batch, p, s.fens[s.plies]!, [...p.before, ...s.fens.slice(0, s.plies)]);
        done[p.id] = { ms: raw.ms, set: set.ms, setPlies: s.plies, top: raw.top };
      }),
    );
    k += Math.min(64, todo.length - at);
    if ((at / 64) % 10 === 9 || at + 64 >= todo.length) {
      writeFileSync(out, JSON.stringify(done));
      log(`maia ${k}/${todo.length} (${Math.round((Date.now() - t0) / 1000)} s)`);
    }
  }
  writeFileSync(out, JSON.stringify(done));
}

/** One continuation of `plies` plies, each move drawn from Maia's policy; White's score at its end. */
async function continuation(batch: MaiaBatch, p: SamplePos, rand: () => number, plies: number): Promise<number> {
  let fen = p.fen;
  let before = p.before;
  const pos = posOf(fen);
  for (let i = 0; i < plies && !pos.isEnd(); i++) {
    const a = await batch.ask(pos, elosOf(p, fen), before.slice(-BEFORE_KEPT));
    if (!a.policy.length) break;
    const total = a.policy.reduce((s, m) => s + m.prob, 0);
    let r = rand() * total;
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
  return (await msAt(batch, p, fen, before)).ms;
}

async function rollout(samplePath: string, out: string): Promise<void> {
  // A sample of the sample: at random, and with --engine half of it the sharp positions (there are few), so that the report
  // can say something of both kinds: it reads quiet and sharp apart and never the mix.
  const rand0 = rng(num('seed', 7) + 1);
  const whole = readJson<SamplePos[]>(samplePath);
  const limit = num('limit', 900);
  let sampled: SamplePos[];
  if (flags.has('engine')) {
    const eng = readJson<Record<string, EngineRow>>(flags.get('engine')!);
    const isSharp = (p: SamplePos): boolean => (eng[p.id] ? sharpness(eng[p.id]!.shallow, eng[p.id]!.deep, eng[p.id]!.second).sharp : false);
    const sharp = shuffle(whole.filter(isSharp), rand0);
    const quiet = shuffle(whole.filter((p) => eng[p.id] && !isSharp(p)), rand0);
    sampled = [...sharp.slice(0, Math.ceil(limit / 2)), ...quiet.slice(0, Math.floor(limit / 2))];
  } else sampled = shuffle(whole, rand0).slice(0, limit);
  const n = num('n', 12);
  const plies = num('plies', 8);
  const done: Record<string, RollRow> = existsSync(out) ? readJson(out) : {};
  const batch = await openMaia();
  const todo = sampled.filter((p) => !done[p.id]);
  log(`rollout: ${todo.length} positions, ${n} continuations of ${plies} plies`);
  const t0 = Date.now();
  let k = 0;
  const rand = rng(num('seed', 7));
  for (let at = 0; at < todo.length; at += 8) {
    await Promise.all(
      todo.slice(at, at + 8).map(async (p) => {
        const ends = await Promise.all(Array.from({ length: n }, () => continuation(batch, p, rand, plies)));
        const m = mean(ends);
        done[p.id] = { mean: m, sd: Math.sqrt(mean(ends.map((x) => (x - m) ** 2))), n };
      }),
    );
    k += Math.min(8, todo.length - at);
    if ((at / 8) % 5 === 4 || at + 8 >= todo.length) {
      writeFileSync(out, JSON.stringify(done));
      log(`rollout ${k}/${todo.length} (${Math.round((Date.now() - t0) / 1000)} s)`);
    }
  }
  writeFileSync(out, JSON.stringify(done));
}

/* ------------------------------------------------------------------ report */

interface Row {
  p: SamplePos;
  e: EngineRow;
  m: MaiaRow;
  r?: RollRow;
  sharp: boolean;
  swing: number;
  gap: number;
}

interface Model {
  id: string;
  label: string;
  /** Predictions for every row (or NaN where the model needs what the row lacks). */
  predict(rows: Row[], y: number[]): number[];
}

const feat = (rows: Row[], f: (r: Row) => number[]): number[][] => rows.map(f);
const cal = (rows: Row[], y: number[], f: (r: Row) => number[]): number[] => crossValidated(feat(rows, f), y, 10, 3);

const MODELS: Model[] = [
  {
    id: 'band',
    label: 'the band\'s mean (the baseline)',
    predict: (rows, y) => {
      const by = new Map<number, number[]>();
      rows.forEach((r, i) => by.set(r.p.band, [...(by.get(r.p.band) ?? []), y[i]!]));
      return rows.map((r) => mean(by.get(r.p.band)!));
    },
  },
  { id: 'ms', label: 'Ms, as the app asks it', predict: (rows) => rows.map((r) => r.m.ms) },
  { id: 'ms-cal', label: 'Ms, fitted', predict: (rows, y) => cal(rows, y, (r) => [logit(r.m.ms)]) },
  { id: 'set-cal', label: 'Ms settled, fitted', predict: (rows, y) => cal(rows, y, (r) => [logit(r.m.set)]) },
  { id: 'eng', label: 'engine, Lichess\'s curve', predict: (rows) => rows.map((r) => engineP(r.e.deep)) },
  { id: 'eng-cal', label: 'engine, fitted', predict: (rows, y) => cal(rows, y, (r) => [pawnsOf(r.e.deep)]) },
  { id: 'eng+ms', label: 'engine + Ms', predict: (rows, y) => cal(rows, y, (r) => [pawnsOf(r.e.deep), logit(r.m.ms)]) },
  { id: 'eng+set', label: 'engine + Ms settled', predict: (rows, y) => cal(rows, y, (r) => [pawnsOf(r.e.deep), logit(r.m.set)]) },
  {
    id: 'eng+set*sharp',
    label: 'engine + Ms settled, weighed apart where sharp',
    predict: (rows, y) => cal(rows, y, (r) => [pawnsOf(r.e.deep), logit(r.m.set), r.sharp ? 1 : 0, r.sharp ? pawnsOf(r.e.deep) : 0, r.sharp ? logit(r.m.set) : 0]),
  },
];

const pct = (x: number, d = 1): string => (Number.isFinite(x) ? (x * 100).toFixed(d) : '–');

function report(samplePath: string, enginePath: string, maiaPath: string, rollPath?: string): void {
  const sampled = readJson<SamplePos[]>(samplePath);
  const eng = readJson<Record<string, EngineRow>>(enginePath);
  const mai = readJson<Record<string, MaiaRow>>(maiaPath);
  const roll = rollPath ? readJson<Record<string, RollRow>>(rollPath) : {};
  const rows: Row[] = [];
  for (const p of sampled) {
    const e = eng[p.id];
    const m = mai[p.id];
    if (!e || !m) continue;
    const s = sharpness(e.shallow, e.deep, e.second);
    const r = roll[p.id];
    rows.push({ p, e, m, ...(r ? { r } : {}), sharp: s.sharp, swing: s.swing, gap: s.gap });
  }
  const y = rows.map((r) => r.p.result);
  const group = rows.map((_, i) => i);
  const all = group;
  const strata: { name: string; idx: number[] }[] = [
    { name: 'all', idx: all },
    { name: 'quiet', idx: all.filter((i) => !rows[i]!.sharp) },
    { name: 'sharp', idx: all.filter((i) => rows[i]!.sharp) },
    { name: 'sharp: swing', idx: all.filter((i) => rows[i]!.swing >= 10) },
    { name: 'sharp: only move', idx: all.filter((i) => rows[i]!.gap >= 15) },
    { name: 'exchange pending', idx: all.filter((i) => rows[i]!.m.setPlies >= 1) },
    { name: 'moves 6-12', idx: all.filter((i) => rows[i]!.p.move <= 12) },
    { name: 'moves 13-25', idx: all.filter((i) => rows[i]!.p.move > 12) },
    ...[...new Set(rows.map((r) => r.p.band))].sort().map((b) => ({ name: `band ${b}`, idx: all.filter((i) => rows[i]!.p.band === b) })),
  ];
  const out: string[] = [];
  out.push(`# Predicting people's results from a position: ${rows.length} positions\n`);
  const bands = [...new Set(rows.map((r) => r.p.band))].sort();
  out.push(`Bands ${bands.join(', ')}; ${rows.filter((r) => r.sharp).length} sharp (${pct(rows.filter((r) => r.sharp).length / rows.length, 0)}%), mean White score ${pct(mean(y))}%, mean Ms ${pct(mean(rows.map((r) => r.m.ms)))}%, settled Ms differs from Ms by 3+ points in ${pct(rows.filter((r) => Math.abs(r.m.set - r.m.ms) >= 0.03).length / rows.length, 0)}% of positions.\n`);

  const models = MODELS;
  const preds = new Map<string, number[]>();
  for (const m of models) preds.set(m.id, m.predict(rows, y));
  const sq = new Map([...preds].map(([id, p]) => [id, squaredErrors(p, y)]));
  const base = sq.get('band')!;
  const ref = sq.get('ms-cal')!;
  const table = (title: string, ids: { id: string; label: string }[], sqs: Map<string, number[]>, on: { name: string; idx: number[] }[]): void => {
    out.push(`## ${title}\n`);
    out.push(`Brier skill over the band's mean, in % (higher is better); in brackets the change in Brier against fitted Ms, ×1000, with a 95% interval (negative is better).\n`);
    out.push(`| predictor | ${on.map((s) => `${s.name} (${s.idx.length})`).join(' | ')} |`);
    out.push(`| --- |${on.map(() => ' --- |').join('')}`);
    for (const m of ids) {
      const cells = on.map((s) => {
        const e = sqs.get(m.id)!;
        const skill = 1 - mean(s.idx.map((i) => e[i]!)) / mean(s.idx.map((i) => base[i]!));
        if (m.id === 'ms-cal' || m.id === 'band') return pct(skill);
        const d = pairedBootstrap(e, sqs.get('ms-cal')!, s.idx, group, 1000, 11);
        return `${pct(skill)} (${(d.mean * 1000).toFixed(1)}, ${(d.lo * 1000).toFixed(1)} to ${(d.hi * 1000).toFixed(1)})`;
      });
      out.push(`| ${m.label} | ${cells.join(' | ')} |`);
    }
    out.push('');
  };
  table('The predictors, by kind of position', models, sq, strata);

  // Rollouts, on the positions that have them: every predictor again, fitted on those alone.
  const withRoll = all.filter((i) => rows[i]!.r);
  if (withRoll.length >= 100) {
    const sub = withRoll.map((i) => rows[i]!);
    const suby = withRoll.map((i) => y[i]!);
    const subSq = new Map<string, number[]>();
    const subModels = [...models.filter((m) => m.id !== 'band' && m.id !== 'ms' && m.id !== 'eng')];
    for (const m of subModels) subSq.set(m.id, squaredErrors(m.predict(sub, suby), suby));
    subSq.set('band', squaredErrors(MODELS[0]!.predict(sub, suby), suby));
    subSq.set('roll-cal', squaredErrors(cal(sub, suby, (r) => [logit(r.r!.mean)]), suby));
    subSq.set('eng+roll', squaredErrors(cal(sub, suby, (r) => [pawnsOf(r.e.deep), logit(r.r!.mean)]), suby));
    subSq.set('eng+roll+set', squaredErrors(cal(sub, suby, (r) => [pawnsOf(r.e.deep), logit(r.r!.mean), logit(r.m.set)]), suby));
    const idxs = (f: (r: Row) => boolean) => sub.map((r, k) => (f(r) ? k : -1)).filter((k) => k >= 0);
    const subStrata = [
      { name: 'quiet', idx: idxs((r) => !r.sharp) },
      { name: 'sharp', idx: idxs((r) => r.sharp) },
    ];
    const subSqs = subSq;
    const baseSub = subSq.get('band')!;
    out.push(`## With sampled Maia play (${withRoll.length} positions, ${sub[0]!.r!.n} continuations each; the sharp ones oversampled, so read quiet and sharp apart)\n`);
    out.push(`Fitted on these positions alone, so the numbers are not those above. Skill over the band's mean, %; in brackets the change in Brier against fitted Ms, ×1000.\n`);
    out.push(`| predictor | ${subStrata.map((s) => `${s.name} (${s.idx.length})`).join(' | ')} |`);
    out.push(`| --- |${subStrata.map(() => ' --- |').join('')}`);
    const msRef = subSq.get('ms-cal')!;
    const labels: [string, string][] = [
      ['ms-cal', 'Ms, fitted'],
      ['set-cal', 'Ms settled, fitted'],
      ['eng-cal', 'engine, fitted'],
      ['roll-cal', 'Ms after sampled Maia play, fitted'],
      ['eng+set', 'engine + Ms settled'],
      ['eng+roll', 'engine + sampled play'],
      ['eng+roll+set', 'engine + sampled play + Ms settled'],
    ];
    const g2 = sub.map((_, k) => k);
    for (const [id, label] of labels) {
      const e = subSqs.get(id)!;
      const cells = subStrata.map((s) => {
        const skill = 1 - mean(s.idx.map((i) => e[i]!)) / mean(s.idx.map((i) => baseSub[i]!));
        if (id === 'ms-cal') return pct(skill);
        const d = pairedBootstrap(e, msRef, s.idx, g2, 1000, 12);
        return `${pct(skill)} (${(d.mean * 1000).toFixed(1)}, ${(d.lo * 1000).toFixed(1)} to ${(d.hi * 1000).toFixed(1)})`;
      });
      out.push(`| ${label} | ${cells.join(' | ')} |`);
    }
    out.push('');
  }

  // Where Ms and the engine disagree: who the games side with.
  out.push(`## Where Ms and the engine disagree\n`);
  out.push(`White's expected score by each (Lichess's curve for the engine), and what people scored; settled Ms beside. A disagreement is 12 points or more between Ms and the engine.\n`);
  out.push(`| kind | n | people scored | Ms | Ms settled | engine |`);
  out.push(`| --- | --- | --- | --- | --- | --- |`);
  for (const [name, f] of [
    ['quiet, Ms lower', (r: Row) => !r.sharp && r.m.ms - engineP(r.e.deep) <= -0.12],
    ['quiet, Ms higher', (r: Row) => !r.sharp && r.m.ms - engineP(r.e.deep) >= 0.12],
    ['sharp, Ms lower', (r: Row) => r.sharp && r.m.ms - engineP(r.e.deep) <= -0.12],
    ['sharp, Ms higher', (r: Row) => r.sharp && r.m.ms - engineP(r.e.deep) >= 0.12],
  ] as [string, (r: Row) => boolean][]) {
    const rs = rows.filter(f);
    out.push(`| ${name} | ${rs.length} | ${pct(mean(rs.map((r) => r.p.result)))} | ${pct(mean(rs.map((r) => r.m.ms)))} | ${pct(mean(rs.map((r) => r.m.set)))} | ${pct(mean(rs.map((r) => engineP(r.e.deep))))} |`);
  }
  out.push('');
  console.log(out.join('\n'));
  if (flags.has('json')) writeFileSync(flag('json', 'report.json'), JSON.stringify({ n: rows.length, preds: Object.fromEntries(preds) }));
}

/* ------------------------------------------------------------------ main */

{
  if (cmd === 'sample') await sample(rest[0] ?? need('dump'), need('out'));
  else if (cmd === 'engine') await engine(need('sample'), need('out'));
  else if (cmd === 'maia') await maia(need('sample'), need('engine'), need('out'));
  else if (cmd === 'rollout') await rollout(need('sample'), need('out'));
  else if (cmd === 'report') report(need('sample'), need('engine'), need('maia'), flags.get('rollout'));
  else {
    console.error('usage: score-compare.ts sample|engine|maia|rollout|report (see the head of the file)');
    process.exitCode = 2;
  }
}
process.exit(process.exitCode ?? 0);
