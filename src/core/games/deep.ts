// A mistake's position analysed deeply (PLAN.md §5.288): Stockfish's best lines there, as deep as
// the background search got (the goal depth 24, MultiPV 5), kept with the saved mistake so its card
// is judged from them, the same on every device and every time. Pure.
import type { Color } from './record.ts';
import { moverScore, type MoverLine } from './grade.ts';

/** The background search of a mistake's position: its depth, its lines, and how long it may run. */
export const DEEP = { depth: 24, lines: 5, movetime: 300_000 } as const;

/** One line: its first move (standard UCI), its score for the side to move (a mate as ±10,000), its first moves. */
export interface DeepLine {
  u: string;
  s: number;
  pv: string[];
}

/** The analysis kept with a mistake: the depth every line reached, the engine (`SF19F`), the lines, the best first. */
export interface DeepEval {
  d: number;
  e: string;
  l: DeepLine[];
}

/** The moves of a line kept: enough for the card's "Best" and the start of its engine line. */
const PV_KEPT = 10;
const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

/**
 * An engine answer as kept: its lines (White's view) for the side to move, at the depth all of them
 * reached; undefined with no line.
 */
export function deepOf(lines: readonly { depth: number; score: { cp?: number; mate?: number }; pv: readonly string[] }[], turn: Color, engine: string): DeepEval | undefined {
  const l = lines.filter((x) => x.pv.length && UCI.test(x.pv[0]!));
  if (!l.length) return undefined;
  return { d: Math.min(...l.map((x) => x.depth)), e: engine, l: l.map((x) => ({ u: x.pv[0]!, s: moverScore(x.score, turn), pv: x.pv.slice(0, PV_KEPT) })) };
}

/** A kept analysis read back; undefined when it isn't one. */
export function readDeep(o: unknown): DeepEval | undefined {
  if (typeof o !== 'object' || o === null || Array.isArray(o)) return undefined;
  const r = o as Record<string, unknown>;
  const d = r['d'];
  const e = r['e'];
  if (typeof d !== 'number' || !Number.isInteger(d) || d < 1 || typeof e !== 'string' || !Array.isArray(r['l'])) return undefined;
  const l: DeepLine[] = [];
  for (const x of r['l']) {
    if (typeof x !== 'object' || x === null) return undefined;
    const y = x as Record<string, unknown>;
    const u = y['u'];
    const s = y['s'];
    const pv = y['pv'];
    if (typeof u !== 'string' || !UCI.test(u) || typeof s !== 'number' || !Number.isFinite(s)) return undefined;
    const moves = Array.isArray(pv) ? pv.filter((m): m is string => typeof m === 'string' && UCI.test(m)) : [];
    l.push({ u, s, pv: moves[0] === u ? moves : [u] });
  }
  return l.length ? { d, e, l } : undefined;
}

/** The kept lines as the judge reads them. */
export const deepLines = (deep: DeepEval): MoverLine[] => deep.l.map((x) => ({ move: x.u, cp: x.s }));

/** Whether `b` should replace `a`: deeper, or as deep with more lines. */
export const deeper = (a: DeepEval | undefined, b: DeepEval | undefined): boolean => !!b && (!a || b.d > a.d || (b.d === a.d && b.l.length > a.l.length));
