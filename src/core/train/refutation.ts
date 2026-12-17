// A wrong move refuted in a comment (PLAN.md §5.295, the owner, 2026-12-17): where the move asked
// has a comment's line that starts with the move just played and marks it `?`, `?!` or `??` ("Qg3 is
// not as good: (15. Qg3?! f6 16. exf6 Qxg3)"), training shows that line from the wrong move on, in
// place of only taking the move back. Pure: the screen passes the comments and their positions.
import type { Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { playedLines, type PlayedLine } from '../repertoire/lines.ts';
import { parseUciMove, standardUci } from '../chess/uci.ts';

/** A comment that may hold the refutation, with the positions its lines start from (`playedLines`). */
export interface RefutationSource {
  /** The comment's identity on the screen (`commentId`). */
  key: string;
  text: string;
  after: Position;
  before: Position | undefined;
}

export interface Refutation {
  key: string;
  /** The refuting line alone, its own branches and its place in the comment left out: it starts with the wrong move. */
  line: PlayedLine;
}

/** A position's FEN without its move counters: the same position however a comment numbers it. */
const placeOf = (p: Position) => makeFen(p.toSetup()).split(' ').slice(0, 4).join(' ');

/**
 * The first line of the sources (in their order, then as written) that starts at `at` with the move
 * `uci`, that move marked `?`, `?!` or `??` as written, and that goes on past it. Undefined when none does.
 */
export function findRefutation(sources: readonly RefutationSource[], at: Position, uci: string): Refutation | undefined {
  const move = parseUciMove(at, uci);
  if (!move) return undefined;
  const want = standardUci(at, move);
  const same = (u: string) => {
    const m = parseUciMove(at, u);
    return !!m && standardUci(at, m) === want;
  };
  const place = placeOf(at);
  for (const s of sources) {
    for (const l of playedLines(s.text, s.after, s.before)) {
      const first = l.line.moves[0];
      if (!l.placed || l.ucis.length < 2 || !first?.glyph?.startsWith('?')) continue;
      if (!same(l.ucis[0]!) || !l.positions[0] || placeOf(l.positions[0]) !== place) continue;
      const { parent: _, ...line } = l;
      return { key: s.key, line };
    }
  }
  return undefined;
}
