// The numbers of wrong moves (PLAN.md §5.322): how much each loses against ours, and what the board plays after it.
// Kept in `notes/<sid>/why/numbers.json` in the data repo, so a build needs no engine for what was measured:
//   { "<position key>": { "ours": "e1c1", "wrong": { "g2g4": [7, "e5 dxe5 Nxe5"], … } }, … }
import { makeSan } from 'chessops/san';
import type { Position } from 'chessops/chess';
import { isNormal } from 'chessops/types';
import { parseUciMove } from '../../src/core/chess/uci.ts';
import { winOf } from '../../src/core/train/why.ts';
import type { FoundLine } from '../audit/engine.ts';

/** Nodes a move: at a quarter of it one move in ten was more than 2 win% off, and 10 of 40 words changed. */
export const WHY_NODES = 2_000_000;

export type Numbers = Record<string, { ours: string; wrong: Record<string, [number, string]> }>;

/** The most moves the board plays after a wrong one. */
export const LINE_MAX = 5;

/**
 * What the board plays after a wrong move, from the engine's line after it: the best reply, and on while the moves are
 * captures or checks (so that it doesn't stop in the middle of a trade), ending on the opponent's move where it can.
 */
export function shownLine(after: Position, pv: readonly string[]): string[] {
  const pos = after.clone();
  const out: string[] = [];
  for (const uci of pv.slice(0, LINE_MAX)) {
    const move = parseUciMove(pos, uci);
    if (!move || !isNormal(move)) break;
    const takes = pos.board.occupied.has(move.to) && pos.board.get(move.to)!.color !== pos.turn;
    const san = makeSan(pos, move);
    if (out.length && !takes && !/[+#]/.test(san) && !pos.isCheck()) break;
    out.push(san);
    pos.play(move);
  }
  // Our own quiet last word says nothing: end on the opponent's move, unless ours took something.
  if (out.length > 1 && out.length % 2 === 0 && !/x|\+|#/.test(out.at(-1)!)) out.pop();
  return out;
}

/** Our win% lost by `wrong` against `ours`, from each one's own search (scores from White's side). */
export function lostBy(ours: FoundLine, wrong: FoundLine, side: 'white' | 'black'): number {
  const win = (l: FoundLine) => {
    const s = l.score as { cp?: number; mate?: number };
    const w = winOf({ cp: s.cp ?? null, mate: s.mate ?? null });
    return side === 'white' ? w : 100 - w;
  };
  return Math.round((win(ours) - win(wrong)) * 10) / 10;
}
