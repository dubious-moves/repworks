// Whether one of our moves gives up material (PLAN.md §5.312): his rule of 2026-12-22, "a rare line stays drilled where
// we are expected to make a sacrifice or a hard decision", read off the board. Pure (chessops only).
import type { Position } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { isNormal, type NormalMove } from 'chessops/types';
import { squareFile } from 'chessops/util';
import { captureGain, VALUE } from '../../src/core/chess/vision.ts';

/** Points given up from which a move of ours is a sacrifice: a piece for a pawn, the exchange. A pawn alone is none (a gambit pawn is what half the repertoire plays). */
export const SACRIFICE_POINTS = 2;

/**
 * The points a move gives up, counted on the board: the opponent's best capture after it, once the exchange on that square
 * is played out, less what the move itself took. A piece left where it is attacked counts as one put there. 0 where it
 * gives up nothing, or is no legal move. What it wins back later (an attack, a fork two moves on) is not seen, nor is a
 * sacrifice that takes the opponent more than one capture to accept.
 */
export function pointsGivenUp(before: Position, san: string): number {
  const move = parseSan(before, san);
  if (!move || !isNormal(move)) return 0;
  const taken = before.board.get(move.to);
  const enPassant = !taken && before.board.getRole(move.from) === 'pawn' && squareFile(move.to) !== squareFile(move.from);
  // Castling is written king takes own rook: it takes nothing.
  const won = taken && taken.color !== before.turn ? VALUE[taken.role] : enPassant ? 1 : 0;
  const after = before.clone();
  after.play(move);
  let lost = 0;
  for (const [from, dests] of after.allDests()) {
    for (const to of dests) {
      const theirs = after.board.get(to);
      if (theirs && theirs.color === after.turn) continue;
      const reply: NormalMove = { from, to };
      lost = Math.max(lost, captureGain(after, reply));
    }
  }
  return Math.max(0, lost - won);
}

/** The points our move at the end of a line gives up (`pointsGivenUp`), the line played from `start`; 0 for a line that is not legal. */
export function givenUpAt(start: Position, path: readonly string[]): number {
  const pos = start.clone();
  for (const san of path.slice(0, -1)) {
    const move = parseSan(pos, san);
    if (!move) return 0;
    pos.play(move);
  }
  const last = path.at(-1);
  return last === undefined ? 0 : pointsGivenUp(pos, last);
}
