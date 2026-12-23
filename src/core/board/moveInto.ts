// What a board that leaves pieces out (a lesson's faded and hidden ones, PLAN.md §5.304) stands at just
// before it is given its next position. The board's own animation compares the pieces it holds with the
// next ones: a piece no longer faded would arrive from nowhere, so it flies in from the nearest piece of
// its kind that left (every pawn out of e2 as e3 is played, PLAN.md §5.317). Here the whole positions are
// compared: a move's pieces are left where they came from, to be animated, and everything else is put
// where the next position has it already. A change that is no single move (a jump) is not animated. Pure.

export interface BoardPiece {
  role: string;
  color: 'white' | 'black';
}
export type Pieces<P extends BoardPiece = BoardPiece> = ReadonlyMap<string, P>;

const kind = (p: BoardPiece | undefined) => (p ? `${p.color} ${p.role}` : '');

/**
 * The pieces to stand on the board before `shown` is set: `was` the whole position it showed, `next` the
 * whole position it goes to, `shown` the pieces of `next` it draws itself. Equal to `shown` where nothing
 * is to be animated.
 */
export function moveInto<P extends BoardPiece>(was: Pieces<P>, next: Pieces<P>, shown: Pieces<P>): Map<string, P> {
  const changed = [...new Set([...was.keys(), ...next.keys()])].filter((sq) => kind(was.get(sq)) !== kind(next.get(sq)));
  const out = new Map(shown);
  // Castling changes the most squares of any move.
  if (!changed.length || changed.length > 4) return out;
  const left = new Set(changed.map((sq) => kind(was.get(sq))));
  // The pieces that moved, not those that only appear (a capture taken back, a promotion): one, or a king and its rook.
  const moved = changed.map((sq) => next.get(sq)).filter((p): p is P => !!p && left.has(kind(p)));
  const castled = moved.length === 2 && moved[0]!.color === moved[1]!.color && new Set(moved.map((p) => p.role)).size === 2 && moved.every((p) => p.role === 'king' || p.role === 'rook');
  if (moved.length > 1 && !castled) return out;
  for (const sq of changed) {
    const piece = was.get(sq);
    if (piece) out.set(sq, piece);
    else out.delete(sq);
  }
  return out;
}
