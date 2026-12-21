// The systems at a position (PLAN.md §5.308; the owner, 2026-12-21: "Ne2 is less to learn" - mostly because it's super
// shallow? It doesn't cover nearly the same depth as Bd3"): every move of ours played from one position, in any chapter of
// the studies given, by any move order, with how much stands below it. `grow` reads them at its root: where a system other
// than the one it grows is there, it grows as deep as that one (`--deep-like` by itself). Pure: the studies come in.
import { positionKeyOf } from '../../src/core/chess/positionKey.ts';
import type { Chapter } from '../../src/core/study/model.ts';
import { visits, type TreeNode } from './study.ts';

const bare = (s: string) => s.replace(/[+#!?]/g, '');
const sizeOf = (n: TreeNode): number => n.children.reduce((a, c) => a + 1 + sizeOf(c), 0);

/** One study the systems are looked for in: its id, its name, its chapters (all of them: a note may count another's orders). */
export interface SystemSource {
  sid: string;
  name: string;
  chapters: readonly Chapter[];
}

/** A move of ours at the position: where it is played (study, chapter, the line to the position as written) and how much stands below it. */
export interface SystemAt {
  sid: string;
  study: string;
  chapters: readonly Chapter[];
  chapter: Chapter;
  /** The line to the position, as the chapter writes it (the order it takes there). */
  path: string[];
  move: string;
  /** The moves below the move, itself included. */
  size: number;
}

/**
 * Every move of ours played from the position `key` in the chapters of `side` of the studies given, each chapter's
 * largest place for each move (a position met twice in one chapter is read where most stands below it), the most below
 * first. `side`: the chapters' side (a chapter of the other side is left out).
 */
export function systemsAt(sources: readonly SystemSource[], key: string, sideOfChapter: (c: Chapter) => 'white' | 'black', side: 'white' | 'black'): SystemAt[] {
  const out: SystemAt[] = [];
  for (const src of sources) {
    for (const chapter of src.chapters) {
      if (sideOfChapter(chapter) !== side) continue;
      const best = new Map<string, SystemAt>();
      for (const v of visits(chapter)) {
        if (!v.ours || positionKeyOf(v.before) !== key) continue;
        const size = 1 + sizeOf(v.node);
        const had = best.get(bare(v.node.san));
        if (!had || size > had.size) best.set(bare(v.node.san), { sid: src.sid, study: src.name, chapters: src.chapters, chapter, path: v.path.slice(0, -1), move: v.node.san, size });
      }
      out.push(...best.values());
    }
  }
  return out.sort((a, b) => b.size - a.size);
}

/**
 * The other system to grow as deep as: of the moves at the position other than `ours` (the system's own move, when it is
 * known), the one with the most below it. Undefined where there is none.
 */
export function otherSystem(found: readonly SystemAt[], ours: string | undefined): SystemAt | undefined {
  return found.find((s) => ours === undefined || bare(s.move) !== bare(ours));
}

/** A system's place in words: "5. Bd3 in 1. Nc3, chapter Main (1. Nc3 d5 … 4... Bb4), 120 moves below". */
export function systemAtText(s: SystemAt, lineOf: (chapter: Chapter, path: readonly string[]) => string, chapterName: (c: Chapter) => string): string {
  return `${s.move} in ${s.study}, chapter "${chapterName(s.chapter)}" (${s.sid}/${s.chapter.id}: ${lineOf(s.chapter, [...s.path, s.move])}), ${s.size} move(s) with it`;
}
