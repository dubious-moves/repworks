// The replies that stand only in a comment, as clickable lines, judged like the drilled ones
// (PLAN.md §5.226). The judge read the tree: a reply shown as `(9... Qe7 10. Ne4)` in the comment on
// a line's last move was never measured, nor was what follows a line's last move at all, and the
// batch "a6-c6-again" (2026-11-28) found five such lines the rule of rules.md section 3 drills.
//
// So the comment lines are put into a copy of the chapter as moves (`graftComments`), and the
// audit's own inventory, difficulty measure and judge run on that copy: a reply's share and reach
// are counted as the inventory counts a drilled one (the explorer's games at its position, reach
// over every move order of the study and then along the line as it is written), and our moves in
// the line are rated by the same measure. A line is put in as far as it is ours to drill:
// - from a position where the opponent is to move, its moves are followed or added;
// - a move of ours is taken where nothing of the chapter follows yet, or where it is the chapter's
//   own move there; another move of ours (what not to play, or a second choice) ends it, and so
//   does a move of ours marked ?!, ? or ?? (shown as bad);
// - a plan (a line with passes, `--`) is not a line of moves and is left out, with its branches.
// A move the chapter already has stays the chapter's: only the moves added are "in a comment".
//
// The line ends (`ends`): every last move of ours in the subtree that is not a "transposes to"
// note. What is played there is judged too: the replies in the comment as above, and the likely
// ones that no comment has, by the guide alone (no move of ours to measure).
//
// Pure: chapters in, a chapter and the places out.
import { NULL_SAN, playedLines } from '../../src/core/repertoire/lines.ts';
import type { Chapter, MoveNode } from '../../src/core/study/model.ts';
import { startPosition } from '../../src/core/study/tree.ts';
import { mistakeMark } from './clickables.ts';
import { GUIDE_REACH, GUIDE_SHARE, hardestAfter, rateSubtree, type Measure, type MoveRow, type ReplyRow } from './difficulty.ts';
import { inventory, positionsNeeded, reachVia, type Games, type Row } from './inventory.ts';
import { lineOf, nodeAtSans, sideOf, visits, type TreeNode } from './study.ts';

/** Where a reply stands when it is only in a comment: the commented move and the clickable line as written. */
export interface Origin {
  /** The commented move, as SANs from the chapter's start, and as a line in full from move 1. */
  at: string[];
  line: string;
  /** The clickable line as written in the comment, parentheses included. */
  text: string;
}

export interface Grafted {
  /** A copy of the chapter with the comment lines in it as moves. */
  chapter: Chapter;
  /** Every move added from a comment, by its path joined with spaces: where it was written first. */
  origin: Map<string, Origin>;
  /** The subtree's line ends: our last moves, with no "transposes to" note, as paths. */
  ends: string[][];
  /** The comment lines' ends: a last move of ours added from a comment, with nothing after it (PLAN.md §5.230). */
  commentEnds: string[][];
  /** The replies added from a comment with no move of ours after them: our answer there is the walk's to find (beyond.ts). */
  openReplies: string[][];
}

const isBelow = (path: readonly string[], prefix: readonly string[]) => prefix.length <= path.length && prefix.every((s, i) => path[i] === s);

/** The chapter with the clickable lines of the comments at and below `prefix` put in as moves. */
export function graftComments(chapter: Chapter, prefix: readonly string[]): Grafted {
  const side = sideOf(chapter);
  const copy = structuredClone(chapter);
  const origin = new Map<string, Origin>();
  const ends: string[][] = [];
  // Read from the chapter as given, written into the copy: the walk never meets a move it added.
  const comments: { path: string[]; text: string; after: Parameters<typeof playedLines>[1]; before: Parameters<typeof playedLines>[2] }[] = [];
  for (const v of visits(chapter)) {
    if (!isBelow(v.path, prefix)) continue;
    if (v.ours && !v.node.children.length && !v.node.comments.some((t) => /transposes to/.test(t))) ends.push(v.path);
    for (const text of v.node.comments) comments.push({ path: v.path, text, after: v.after, before: v.before });
  }
  const fen = (p: { toSetup(): unknown }) => JSON.stringify(p.toSetup());
  for (const c of comments) {
    const played = playedLines(c.text, c.after, c.before);
    const skipped = new Set<number>();
    played.forEach((p, index) => {
      const up = p.parent?.line;
      if (!p.placed || !p.sans.length || p.sans.includes(NULL_SAN) || (up !== undefined && skipped.has(up))) {
        skipped.add(index);
        return;
      }
      const outer = p.lead?.positions[0] ?? p.positions[0]!;
      const base = fen(outer) === fen(c.after) ? c.path : c.path.slice(0, -1);
      const start = [...base, ...(p.lead?.sans ?? [])];
      if (!isBelow(start, prefix)) {
        skipped.add(index);
        return;
      }
      const at = nodeAtSans(copy, start);
      if (!at) {
        // A branch of a line that was not put in that far.
        skipped.add(index);
        return;
      }
      const where: Origin = { at: c.path, line: lineOf(chapter, c.path), text: c.text.slice(p.line.from, p.line.to) };
      let node: TreeNode = at.node;
      const path = [...at.path];
      for (let i = 0; i < p.sans.length; i++) {
        const san = p.sans[i]!;
        const ours = p.positions[i]!.turn === side;
        const has = node.children.find((n) => n.san === san);
        if (ours && (mistakeMark(p.line.moves[i]?.glyph) || (!has && node.children.length))) break;
        path.push(san);
        if (has) {
          node = has;
          continue;
        }
        const made: MoveNode = { san, children: [], comments: [], shapes: [], nags: [], startingComments: [] };
        node.children.push(made);
        origin.set(path.join(' '), where);
        node = made;
      }
    });
  }
  const commentEnds: string[][] = [];
  const openReplies: string[][] = [];
  for (const v of visits(copy)) {
    if (v.node.children.length || !origin.has(v.path.join(' '))) continue;
    if (v.ours) commentEnds.push(v.path);
    else openReplies.push(v.path);
  }
  return { chapter: copy, origin, ends, commentEnds, openReplies };
}

/** Whether a path's last move was added from a comment. */
export const fromComment = (g: Pick<Grafted, 'origin'>, path: readonly string[]): Origin | undefined => g.origin.get(path.join(' '));

/** The study with one chapter replaced. */
export const withChapter = (chapters: readonly Chapter[], chapter: Chapter): Chapter[] => chapters.map((c) => (c.id === chapter.id ? chapter : c));

/** The positions whose games the comment inventory of a subtree needs (beside the subtree's own). */
export function commentPositions(chapters: readonly Chapter[], chapter: Chapter, prefix: readonly string[]): string[] {
  const g = graftComments(chapter, prefix);
  return positionsNeeded(withChapter(chapters, g.chapter), g.chapter, prefix, [...g.ends, ...g.commentEnds]);
}

/**
 * The inventory of the replies that stand only in the subtree's comments, and of its line ends:
 * the inventory of the chapter with its comment lines put in, cut to the rows that hold such a
 * reply (only those replies kept: the drilled ones are the inventory's own) or are a line end,
 * the chapter's own or a comment line's (`commentEnd`). Every row keeps what neither the chapter nor
 * a comment line has there (`uncovered`): the walk past the study's moves starts from it (beyond.ts,
 * PLAN.md §5.230); the judge without the walk reads it at the line ends only, as before.
 */
export function commentInventory(chapters: readonly Chapter[], chapter: Chapter, prefix: readonly string[], games: Games, owner: readonly Chapter[] = []): { rows: Row[]; unknown: string[]; grafted: Grafted } {
  const g = graftComments(chapter, prefix);
  const full = inventory(withChapter(chapters, g.chapter), g.chapter, prefix, games, owner, [...g.ends, ...g.commentEnds]);
  const commentEnd = new Set(g.commentEnds.map((e) => e.join(' ')));
  // Each row's reach over the study's orders and its own line (PLAN.md §5.239): what it will be once
  // drilled along that line, not counted over every other comment line of the subtree too.
  const via = reachVia(chapters, games);
  const rows: Row[] = [];
  for (const r of full.rows) {
    const all = via(g.chapter, r.path);
    const replies = r.replies.flatMap((x) => {
      const o = fromComment(g, [...r.path, x.san]);
      return o ? [{ ...x, reachAll: all * x.share, common: all * x.share >= GUIDE_REACH && x.share >= GUIDE_SHARE, inComment: o }] : [];
    });
    if (!replies.length && !r.end) continue;
    rows.push({ ...r, reachAll: all, replies, ...(commentEnd.has(r.path.join(' ')) ? { commentEnd: true as const } : {}) });
  }
  return { rows, unknown: full.unknown, grafted: g };
}

/**
 * The difficulty measure over the subtree with its comment lines put in: every move of ours rated
 * (those from a comment marked `inComment`), the hardest of our next three moves per drilled reply
 * over the chapter's own moves only (as before: a hard move in a clickable line does not make the
 * reply above it hard), and per reply in a comment over the moves below it in its line.
 */
export async function measureWithComments(measure: Measure, chapter: Chapter, prefix: readonly string[], each?: (row: MoveRow & { inComment?: true }) => void): Promise<{ rows: (MoveRow & { inComment?: true })[]; replies: ReplyRow[]; commentReplies: ReplyRow[]; grafted: Grafted }> {
  const g = graftComments(chapter, prefix);
  const at = nodeAtSans(g.chapter, prefix);
  if (!at) throw new Error(`no such line in the chapter: ${prefix.join(' ')}`);
  const tag = (r: MoveRow): MoveRow & { inComment?: true } => (fromComment(g, r.path) ? { ...r, inComment: true as const } : r);
  const rows = (await rateSubtree(measure, g.chapter, at.path, each ? (r) => each(tag(r)) : undefined)).map(tag);
  const side = sideOf(chapter);
  const firstTurn = startPosition(chapter)?.turn ?? 'white';
  const named = (r: ReplyRow) => ({ ...r, line: lineOf(g.chapter, r.path) });
  const replies = hardestAfter(rows.filter((r) => !r.inComment), at.path.length, side, firstTurn).map(named);
  const commentReplies = hardestAfter(rows, at.path.length, side, firstTurn).filter((r) => fromComment(g, r.path)).map(named);
  return { rows, replies, commentReplies, grafted: g };
}
