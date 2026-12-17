// The pure parts of scripts/score-compare.ts (PLAN.md §5.294): logistic fits with cross-validation,
// the sharpness of a position from two engine searches, and where a line of play settles. No I/O.
import { Chess } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { parseUciMove } from '../src/core/chess/uci.ts';
import { whiteShare } from '../src/core/engine/winning.ts';
import type { Score } from '../src/core/engine/uci.ts';
import { rng, shuffle } from './maia-eval-lib.ts';

const EPS = 0.001;
export const clip = (p: number): number => Math.min(1 - EPS, Math.max(EPS, p));
export const logit = (p: number): number => Math.log(clip(p) / (1 - clip(p)));
export const sigmoid = (x: number): number => 1 / (1 + Math.exp(-x));
export const mean = (xs: readonly number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);

/* ------------------------------------------------------------------ the engine's numbers */

/** White's expected score from an engine score, 0 to 1, by Lichess's curve (the app's eval bar). */
export const engineP = (s: Score): number => whiteShare(s) / 100;

/** An engine score as pawns for White, mates as plus or minus ten: the feature a fitted curve reads. */
export function pawnsOf(s: Score): number {
  if (s.mate !== undefined) return s.mate === 0 ? 0 : Math.sign(s.mate) * 10;
  return Math.max(-10, Math.min(10, s.cp / 100));
}

export interface Sharpness {
  /** How far the deep search moved White's share from the shallow one, in points of share (0 to 100). */
  swing: number;
  /** The share the best move is worth over the second best, in points (0 with one legal move). */
  gap: number;
  sharp: boolean;
}

/** The share of points a deeper search moved: the position's tactics the shallow search had not seen. */
export const SHARP_SWING = 10;
/** The share an only move is worth over the next, in points. */
export const SHARP_GAP = 15;

export function sharpness(shallow: Score, deep: Score, second?: Score): Sharpness {
  const swing = Math.abs(whiteShare(deep) - whiteShare(shallow));
  const gap = second ? Math.abs(whiteShare(deep) - whiteShare(second)) : 0;
  return { swing, gap, sharp: swing >= SHARP_SWING || gap >= SHARP_GAP };
}

/* ------------------------------------------------------------------ moves of one position */

/** How many standard errors a's score (over n games) lies above b's (a score is win + draw / 2, 0 to 1). */
export function pairZ(a: { score: number; games: number }, b: { score: number; games: number }): number {
  const v = (a.score * (1 - a.score)) / a.games + (b.score * (1 - b.score)) / b.games;
  return v > 0 ? (a.score - b.score) / Math.sqrt(v) : 0;
}

/* ------------------------------------------------------------------ logistic fits */

/** Solves `a x = b` by Gaussian elimination with pivoting (a is small: a model has a few features). */
export function solve(a: number[][], b: number[]): number[] {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r]![c]!) > Math.abs(m[p]![c]!)) p = r;
    [m[c], m[p]] = [m[p]!, m[c]!];
    const d = m[c]![c]!;
    if (Math.abs(d) < 1e-12) continue;
    for (let k = c; k <= n; k++) m[c]![k] = m[c]![k]! / d;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = m[r]![c]!;
      if (f) for (let k = c; k <= n; k++) m[r]![k] = m[r]![k]! - f * m[c]![k]!;
    }
  }
  return m.map((row) => row[n]!);
}

/**
 * Logistic regression with an intercept (weights[0]) by Newton's method, a small ridge on the
 * slopes; `y` may be 0, 0.5 or 1 (a draw is half a win: the cross-entropy is the same form).
 */
export function fitLogistic(rows: readonly (readonly number[])[], y: readonly number[], ridge = 1e-3, iterations = 30): number[] {
  const d = (rows[0]?.length ?? 0) + 1;
  const w = new Array<number>(d).fill(0);
  for (let it = 0; it < iterations; it++) {
    const g = new Array<number>(d).fill(0);
    const h = Array.from({ length: d }, () => new Array<number>(d).fill(0));
    rows.forEach((x, i) => {
      const v = [1, ...x];
      const p = sigmoid(v.reduce((a, xi, k) => a + xi * w[k]!, 0));
      const s = p * (1 - p);
      for (let a = 0; a < d; a++) {
        g[a]! += (p - y[i]!) * v[a]!;
        for (let b = 0; b < d; b++) h[a]![b]! += s * v[a]! * v[b]!;
      }
    });
    for (let a = 1; a < d; a++) {
      g[a]! += ridge * w[a]!;
      h[a]![a]! += ridge;
    }
    h[0]![0]! += 1e-9;
    const step = solve(h, g);
    let move = 0;
    for (let a = 0; a < d; a++) {
      w[a]! -= step[a]!;
      move = Math.max(move, Math.abs(step[a]!));
    }
    if (move < 1e-8) break;
  }
  return w;
}

export const predictLogistic = (w: readonly number[], x: readonly number[]): number => sigmoid(x.reduce((a, xi, k) => a + xi * w[k + 1]!, w[0]!));

/** Each row's prediction from a fit on the other folds (k folds, drawn at random with the seed). */
export function crossValidated(rows: readonly (readonly number[])[], y: readonly number[], folds = 10, seed = 1, ridge = 1e-3): number[] {
  const order = shuffle(rows.map((_, i) => i), rng(seed));
  const out = new Array<number>(rows.length).fill(NaN);
  for (let f = 0; f < folds; f++) {
    const test = order.filter((_, k) => k % folds === f);
    const train = order.filter((_, k) => k % folds !== f);
    const w = fitLogistic(
      train.map((i) => rows[i]!),
      train.map((i) => y[i]!),
      ridge,
    );
    for (const i of test) out[i] = predictLogistic(w, rows[i]!);
  }
  return out;
}

export const squaredErrors = (p: readonly number[], y: readonly number[]): number[] => p.map((x, i) => (x - y[i]!) ** 2);

/* ------------------------------------------------------------------ where a line settles */

function loud(pos: Chess, uci: string): boolean {
  const move = parseUciMove(pos, uci);
  if (!move) return false;
  const piece = pos.board.get(move.from);
  const capture = pos.board.has(move.to) || (piece?.role === 'pawn' && (move.from & 7) !== (move.to & 7));
  if (capture || move.promotion) return true;
  const next = pos.clone();
  next.play(move);
  return next.isCheck();
}

export interface Settled {
  /** How many of the line's moves were played. */
  plies: number;
  /** The positions along the way: `fens[0]` is the start, `fens[plies]` where the line settles. */
  fens: string[];
  /** The side to move there has no move: the end of the game, if any (1 White won, 0 Black won, 0.5 drawn). */
  result?: number;
}

/** The position after exactly `plies` moves of `line` (fewer if the line or the game ends first). */
export function playLine(fen: string, line: readonly string[], plies: number): Settled {
  const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
  const fens = [fen];
  for (let i = 0; i < Math.min(plies, line.length); i++) {
    const move = parseUciMove(pos, line[i]!);
    if (!move) break;
    pos.play(move);
    fens.push(makeFen(pos.toSetup()));
    if (pos.isEnd()) break;
  }
  return { plies: fens.length - 1, fens, ...endOf(pos) };
}

/** A finished game's score for White, or nothing while it goes on. */
export function endOf(pos: Chess): { result?: number } {
  if (!pos.isEnd()) return {};
  const o = pos.outcome();
  return { result: o?.winner === 'white' ? 1 : o?.winner === 'black' ? 0 : 0.5 };
}

/**
 * Plays the line from `fen` until it is quiet: the next move is no capture, check or promotion (so no
 * exchange is half done), at most `max` plies. A position whose line starts quietly is its own
 * settling (0 plies): the Maia score there is the plain one.
 */
export function settle(fen: string, line: readonly string[], max = 8): Settled {
  const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
  const fens = [fen];
  for (let k = 0; ; k++) {
    const next = k < line.length && !pos.isEnd() ? line[k]! : undefined;
    if (next === undefined || k >= max || !loud(pos, next)) return { plies: k, fens, ...endOf(pos) };
    const move = parseUciMove(pos, next);
    if (!move) return { plies: k, fens, ...endOf(pos) };
    pos.play(move);
    fens.push(makeFen(pos.toSetup()));
  }
}
