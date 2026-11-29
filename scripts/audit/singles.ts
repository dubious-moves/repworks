// Single-move branches (PLAN.md §5.228; the owner, 2026-11-26 and 2026-11-29: "A single-move branch
// should be rare (to show an important move), and there shouldn't be positions with many single-move
// branches. Either they should be extended or converted to clickable lines."). A single-move branch
// is a reply drilled with one move of ours and nothing drilled after it; a line that ends in a
// "transposes to" note goes on elsewhere and is none. Every position of a subtree with two or more is
// named: three or more is always a finding, two a judgement (the coordinator's reading of "many",
// rules.md section 3, until the owner gives a number). Pure: a chapter in, the positions out.
import type { Chapter } from '../../src/core/study/model.ts';
import { startPosition } from '../../src/core/study/tree.ts';
import { isSingle, lineOf, sideOf, type Colour, type TreeNode } from './study.ts';

/** From this many single-move branches at one position it is always a finding; below it (from two) a judgement. */
export const SINGLES_FINDING = 3;

export interface SinglesAt {
  /** The moves to the position, the opponent to move. */
  path: string[];
  line: string;
  /** The replies the chapter drills there. */
  replies: number;
  /** The single-move branches: each reply with our one move after it. */
  singles: { reply: string; ours: string }[];
  kind: 'FINDING' | 'JUDGEMENT';
}


/** Every position at or below `prefix` with two or more single-move branches, in the tree's order. */
export function singleBranches(chapter: Chapter, prefix: readonly string[] = []): SinglesAt[] {
  const start = startPosition(chapter);
  if (!start) return [];
  const side = sideOf(chapter);
  const other: Colour = side === 'white' ? 'black' : 'white';
  const theirsAt = (ply: number) => (ply % 2 === 0 ? start.turn : start.turn === 'white' ? 'black' : 'white') === other;
  const out: SinglesAt[] = [];
  const walk = (n: TreeNode, path: string[]) => {
    const below = path.length >= prefix.length;
    if (!below && n.children.every((c) => c.san !== prefix[path.length])) return;
    if (below && theirsAt(path.length) && n.children.length) {
      const singles = n.children.filter(isSingle).map((c) => ({ reply: c.san, ours: c.children[0]!.san }));
      if (singles.length >= 2) out.push({ path, line: lineOf(chapter, path), replies: n.children.length, singles, kind: singles.length >= SINGLES_FINDING ? 'FINDING' : 'JUDGEMENT' });
    }
    for (const c of n.children) if (below || c.san === prefix[path.length]) walk(c, [...path, c.san]);
  };
  walk(chapter.root, []);
  return out;
}

/** One position as the owner reads it: the line in full from move 1, how many, and each reply with our move. */
export function singlesText(s: SinglesAt, chapter: Chapter): string {
  const start = startPosition(chapter);
  const ply = s.path.length + (start?.turn === 'black' ? 1 : 0);
  const n = (start?.fullmoves ?? 1) + Math.floor(ply / 2);
  const each = s.singles.map((x) => `${ply % 2 ? `${n}... ` : `${n}. `}${lineOf(chapter, [...s.path, x.reply, x.ours]).slice(lineOf(chapter, s.path).length).trim()}`);
  return `${s.kind === 'FINDING' ? `FINDING (${SINGLES_FINDING} or more)` : 'JUDGEMENT (2)'}: ${s.line}: ${s.singles.length} of its ${s.replies} replies have one move of ours and nothing drilled after it: ${each.join('; ')}`;
}
