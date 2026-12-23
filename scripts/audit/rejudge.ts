// A closed subtree judged again (PLAN.md §5.221). Until 2026-11-28 the inventory counted a
// position's reach only over the move orders drilled inside one chapter; since then it counts
// every order the study has, the "transposes to" notes included. So the subtrees audited before
// that were judged on reach numbers that were too low, and replies were cut as rare that are
// common by today's count. This takes a subtree as it stood before its batch, runs today's
// inventory, measure and judge on it, and compares with the chapter now: every reply the judge
// would drill that is not drilled now. It reads; nothing is written to the study.
//
// Reach today for a reply that is gone: every move order of today's study, with the subtree as it
// stood put back in its place (the orders into it from the rest of the study are today's).
// Explorer answers and the measure come in, so the tests fake both.
import { parseSan } from 'chessops/san';
import { positionKeyOf } from '../../src/core/chess/positionKey.ts';
import type { Chapter } from '../../src/core/study/model.ts';
import { startPosition } from '../../src/core/study/tree.ts';
import { commentInventory, measureWithComments } from './commentlines.ts';
import type { Measure } from './difficulty.ts';
import { inventory, type Games, type Inventory } from './inventory.ts';
import { judgeRows, rejudged, type JudgeRow, type Limits, type Rejudged, type Removal, type WidthRule } from './judge.ts';
import { lineOf, nodeAtSans, visits } from './study.ts';

/** The chapter with its subtree below a line as another version has it: today's chapter, the subtree as it stood. Undefined when either lacks the line. */
export function withSubtree(now: Chapter, before: Chapter, prefix: readonly string[]): Chapter | undefined {
  const copy = structuredClone(now);
  const at = nodeAtSans(copy, prefix);
  const from = nodeAtSans(before, prefix);
  if (!at || !from) return undefined;
  at.node.children = structuredClone(from.node.children);
  return copy;
}

/** Whether today's study continues after a line, in this order or another: the position it reaches has a move below it somewhere. */
export function continuesIn(chapters: readonly Chapter[]): (start: Chapter, path: readonly string[]) => boolean {
  const continued = new Set<string>();
  for (const c of chapters) for (const v of visits(c)) if (v.node.children.length) continued.add(positionKeyOf(v.after));
  return (start, path) => {
    const pos = startPosition(start)?.clone();
    if (!pos) return false;
    for (const san of path) {
      const move = parseSan(pos, san);
      if (!move) return false;
      pos.play(move);
    }
    return continued.has(positionKeyOf(pos));
  };
}

export interface RejudgeIn {
  /** The study as it stands, and the chapter of it the subtree is in. */
  chapters: readonly Chapter[];
  chapter: Chapter;
  /** The chapter as it stood before the subtree's batch. */
  before: Chapter;
  /** The subtree's first moves. */
  line: readonly string[];
  games: Games;
  measure: Measure;
  /** The owner's own files, for the inventory's tag. */
  owners?: readonly Chapter[];
  /** The removals the open review lists hold for this chapter. */
  removals?: readonly Removal[];
  /** The width rule (PLAN.md §5.238), today's rule for both versions. */
  width?: WidthRule;
  /** Whether that rule and the bars decide or only inform (PLAN.md §5.316); absent: they decide. */
  limits?: Limits;
  /** Called as the measure goes on. */
  progress?(what: 'before' | 'now', moves: number): void;
}

export interface RejudgeOut extends Rejudged {
  /** The subtree's line as text. */
  line: string;
  /** The positions the explorer's answer was missing for, over both inventories. */
  unknown: number;
  rowsBefore: JudgeRow[];
  rowsNow: JudgeRow[];
}

/** Undefined when the chapter has no such line now, or had none before. */
export async function rejudgeSubtree(o: RejudgeIn): Promise<RejudgeOut | undefined> {
  const was = withSubtree(o.chapter, o.before, o.line);
  if (!was) return undefined;
  const prefix = nodeAtSans(was, o.line)!.path;
  // The replies in comments and at the line ends too (PLAN.md §5.226), counted and measured as the drilled ones.
  const judgedOf = async (c: Chapter, chapters: readonly Chapter[], what: 'before' | 'now'): Promise<{ inv: Inventory; rows: JudgeRow[] }> => {
    const inv = inventory(chapters, c, prefix, o.games, o.owners ?? []);
    const ci = commentInventory(chapters, c, prefix, o.games, o.owners ?? []);
    inv.comments = { rows: ci.rows, unknown: ci.unknown };
    let n = 0;
    const m = await measureWithComments(o.measure, c, prefix, () => o.progress?.(what, ++n));
    const hardest = new Map([...m.replies, ...m.commentReplies].map((r) => [r.path.join(' '), r.hardest]));
    // Each move of ours counted at the reach where it is met (PLAN.md §5.230), as the judge counts it.
    return { inv, rows: judgeRows({ inv, comments: ci.rows, hardest, moves: m.rows, ...(o.width ? { width: o.width } : {}), ...(o.limits ? { limits: o.limits } : {}), has: (path) => nodeAtSans(c, path) !== undefined, next: (path) => nodeAtSans(c, path)?.node.children[0]?.san, lineOf: (path) => lineOf(c, path) }) };
  };
  const before = await judgedOf(was, o.chapters.map((c) => (c.id === o.chapter.id ? was : c)), 'before');
  const now = await judgedOf(o.chapter, o.chapters, 'now');
  const continues = continuesIn(o.chapters);
  const made = rejudged({ before: before.rows, now: now.rows, drilledNow: (path) => continues(was, path), withComments: true, ...(o.removals ? { removals: o.removals } : {}), lineOf: (path) => lineOf(was, path) });
  return { ...made, line: lineOf(was, prefix), unknown: new Set([...before.inv.unknown, ...now.inv.unknown, ...(before.inv.comments?.unknown ?? []), ...(now.inv.comments?.unknown ?? [])]).size, rowsBefore: before.rows, rowsNow: now.rows };
}
