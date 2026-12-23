// How a game card's answer is judged (PLAN.md §5.55), mistake-lab's rules (`c525403`):
// `classifyWpDrop`, `classifyWithContext`, the SRS grades of its mistakes and tactics, and the
// move's loss from the engine's lines (its silent evaluation: the best line's score less the
// move's, read from the lines when the move is one of them, else from the position after it, a
// mate delivered counting +10,000 and a stalemate 0). Pure.
import type { Grade } from '../progress/events.ts';
import type { Color } from './record.ts';
import { winPct } from './extract.ts';

export type Classification = 'great' | 'best' | 'excellent' | 'good' | 'book' | 'miss' | 'inaccuracy' | 'mistake' | 'blunder';

/** mistake-lab's six words, with its symbols and colours. */
export const CLASSIFICATION: Record<Classification, { word: string; symbol: string; colour: string }> = {
  great: { word: 'Great move', symbol: '!', colour: '#5b9bd5' },
  best: { word: 'Best move', symbol: '★', colour: '#62cf8e' },
  excellent: { word: 'Excellent', symbol: '!', colour: '#96c84a' },
  good: { word: 'Good', symbol: '✓', colour: '#96bc4b' },
  book: { word: 'Book', symbol: '📖', colour: '#8b7dd8' },
  miss: { word: 'Miss', symbol: '✕', colour: '#e04040' },
  inaccuracy: { word: 'Inaccuracy', symbol: '?!', colour: '#e8a62d' },
  mistake: { word: 'Mistake', symbol: '?', colour: '#e07a3a' },
  blunder: { word: 'Blunder', symbol: '??', colour: '#ef5f5f' },
};

export function classifyWpDrop(wpDrop: number, exactBest: boolean): Classification {
  if (exactBest || wpDrop < 0.5) return 'best';
  if (wpDrop <= 2) return 'excellent';
  if (wpDrop <= 5) return 'good';
  if (wpDrop <= 10) return 'inaccuracy';
  if (wpDrop <= 15) return 'mistake';
  return 'blunder';
}

/** Great: the only good move (the second line 15 points worse), not already won; miss: an inaccuracy that let a clear win go. */
export function classifyWithContext(base: Classification, bestCp: number, pv2Cp: number | null, wpDrop: number): Classification {
  if (pv2Cp === null) return base;
  const gap = winPct(bestCp) - winPct(pv2Cp);
  if ((base === 'best' || base === 'excellent') && gap >= 15 && bestCp < 1000) return 'great';
  if (base === 'inaccuracy' && bestCp >= 300 && gap >= 10 && wpDrop <= 10) return 'miss';
  return base;
}

/** An engine line's first move and its score for the side to move, in centipawns (a mate as ±10,000, mistake-lab's). */
export interface MoverLine {
  move: string;
  cp: number;
}

/** A White-relative engine score as centipawns for `mover`, a mate as ±10,000 (mistake-lab's `evalToCp`). */
export function moverScore(score: { cp?: number; mate?: number }, mover: Color): number {
  const cp = typeof score.mate === 'number' ? (score.mate > 0 ? 10000 : -10000) : (score.cp ?? 0);
  return mover === 'white' ? cp : -cp;
}

export interface Judged {
  cpLoss: number;
  wpDrop: number;
  exactBest: boolean;
  classification: Classification;
  bestMove: string | undefined;
  bestCp: number;
}

/**
 * A move judged from the position's lines (the best first, for the side to move) and, when the
 * move isn't among them, the score after it for the same side (`afterCp`; for a position with no
 * move left, +10,000 when the move mates and 0 otherwise).
 */
export function judgeMove(lines: readonly MoverLine[], uci: string, afterCp: number | undefined): Judged | undefined {
  const best = lines[0];
  if (!best) return undefined;
  const matched = lines.find((l) => l.move === uci);
  let cpLoss: number;
  if (matched) cpLoss = best.cp - matched.cp;
  else if (afterCp !== undefined) cpLoss = best.cp - afterCp;
  else return undefined;
  // A move at least as good as the best (a mate the lines missed) is the best.
  cpLoss = Math.max(0, cpLoss);
  const wpDrop = winPct(best.cp) - winPct(best.cp - cpLoss);
  const exactBest = best.move === uci || wpDrop < 0.5;
  const base = classifyWpDrop(wpDrop, exactBest);
  const classification = classifyWithContext(base, best.cp, lines[1]?.cp ?? null, wpDrop);
  return { cpLoss: Math.round(cpLoss), wpDrop: Math.round(wpDrop * 10) / 10, exactBest, classification, bestMove: best.move, bestCp: best.cp };
}

/**
 * A move judged worse than good is searched again before it is told (PLAN.md §5.136): deeper, and
 * the moves compared in one search (the lines' moves and the move played, `searchmoves`), as a
 * score from a line of a shallow MultiPV search, or from another search of the position after,
 * can be off by more than a band (a best move told a blunder). Pure.
 */
export const RECHECK = { overWp: 5, depth: 22, phoneDepth: 20, movetime: 15000 } as const;

export const needsRecheck = (j: Judged): boolean => !j.exactBest && j.wpDrop > RECHECK.overWp;

/** The moves searched again: the lines' first moves and the move played, each once. */
export function recheckMoves(lines: readonly MoverLine[], uci: string): string[] {
  return [...new Set([...lines.map((l) => l.move), uci])];
}

/**
 * A move's judgement from the deeper search of `recheckMoves`; undefined when that search has no
 * line for the move played (the first judgement then stands).
 */
export function rejudge(lines: readonly MoverLine[], uci: string): Judged | undefined {
  return lines.some((l) => l.move === uci) ? judgeMove(lines, uci, undefined) : undefined;
}

/**
 * A game card's move is checked by a deeper search before it is told (PLAN.md §5.287; the owner,
 * 2026-12-15: "I'd rather wait a couple seconds than be given a false evaluation"): every move but
 * the clear best, the first line's move with the second `clearWp` points of win% or more below it.
 * A move outside the lines, or close to the best, or the best by a hair, is where depth 18 is
 * noise: the owner's 26. Qf4, put 4% behind Ne1 there, is level with it or ahead from depth 21.
 */
export const CARD_CHECK = { clearWp: 5 } as const;

export function cardNeedsCheck(lines: readonly MoverLine[], uci: string): boolean {
  const [first, second] = lines;
  if (!first) return false;
  if (first.move !== uci) return true;
  return !!second && winPct(first.cp) - winPct(second.cp) < CARD_CHECK.clearWp;
}

/**
 * The moves a retry's or a card's check compares (PLAN.md §5.319): the known best, the one behind
 * it when it is within `nearWp` points of win% (it may be the best a few plies deeper) or when the
 * move played is the best (its lead is what "Great" reads), the move played, and one more the caller names (a card's game move).
 * Each move compared costs about a search of its own, and a line further behind never decided a
 * grade: the others only made the wait longer.
 */
export const COMPARE = { nearWp: 3 } as const;

export function comparedMoves(lines: readonly MoverLine[], uci: string, also?: string): string[] {
  const [first, second] = lines;
  const near = !!first && !!second && (first.move === uci || winPct(first.cp) - winPct(second.cp) <= COMPARE.nearWp);
  return [...new Set([...(first ? [first.move] : []), ...(near ? [second.move] : []), uci, ...(also ? [also] : [])])];
}

/**
 * A search of `moves` as it stands: every one of them at the deepest depth they all have an exact
 * score at, the best first; undefined before one from `from` up. A MultiPV search ends an iteration
 * line by line, so its lines as they stand mix two depths, and a move can stand in two of them.
 */
export function comparedSoFar(scores: ReadonlyMap<string, ReadonlyMap<number, { cp?: number; mate?: number }>>, moves: readonly string[], mover: Color, from: number): { depth: number; lines: MoverLine[] } | undefined {
  const [head, ...rest] = moves.map((m) => scores.get(m));
  if (!head || rest.some((m) => !m)) return undefined;
  const depth = Math.max(...[...head.keys()].filter((d) => rest.every((m) => m!.has(d))));
  if (!(depth >= from)) return undefined;
  const lines = moves.map((move) => ({ move, cp: moverScore(scores.get(move)!.get(depth)!, mover) })).sort((a, b) => b.cp - a.cp);
  return { depth, lines };
}

/** A grade as a check has it at one depth, while it goes on (PLAN.md §5.319): never recorded. */
export interface SoFar {
  depth: number;
  judged: Judged;
}

/** The depths a check's grade is shown from: below, it says more about the search than about the move. */
export const SO_FAR = { from: 16, phoneFrom: 14 } as const;

/** `trail` with the check's grade at its newest depth; the same array when there is nothing new. */
export function withSoFar(trail: readonly SoFar[], at: { depth: number; lines: MoverLine[] } | undefined, uci: string): readonly SoFar[] {
  if (!at || (trail.length && at.depth <= trail[trail.length - 1]!.depth)) return trail;
  const judged = judgeMove(at.lines, uci, undefined);
  return judged ? [...trail, { depth: at.depth, judged }] : trail;
}

/**
 * A mistake card's grade, mistake-lab's: a hint, or a first try that failed, is Again; else by the
 * win% given up: best or within 2 Easy, 5 Good, 10 Hard, more Again.
 */
export function mistakeGrade(a: { wpDrop: number; exactBest: boolean; hint?: boolean; failedBefore?: boolean }): Grade {
  if (a.hint || a.failedBefore) return 1;
  if (a.exactBest || a.wpDrop <= 2) return 4;
  if (a.wpDrop <= 5) return 3;
  if (a.wpDrop <= 10) return 2;
  return 1;
}

/** A tactic's: any wrong move Again, a hint alone Hard, perfect Easy. */
export function tacticGrade(a: { wrong: number; hint: boolean }): Grade {
  if (a.wrong > 0) return 1;
  return a.hint ? 2 : 4;
}

/** Whether an answer counts as found (a retry is offered otherwise): mistake-lab's "good enough", within 5 points. */
export const goodEnough = (wpDrop: number, exactBest: boolean) => exactBest || wpDrop <= 5;
