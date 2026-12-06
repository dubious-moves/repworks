// Where a move of his was discussed (PLAN.md §5.258; the owner, 2026-12-06: "Don't treat any of "my moves" as absolute
// unless we've discussed them"). A reply of his is discussed when its line from move 1, or a line from move 1 that passes
// through it, is named in corrections.md; when audit.json's exceptions name it or a line through it; when width.keep
// names it, a line through it or a line above it (width.keep keeps all below it); or when he answered an item of a review
// list that is or was in the repo (as `chapter-diff --net` reads them, §5.224) at it or below it, in its chapter. Pure.
import { sansOf } from './study.ts';

const bare = (s: string) => s.replace(/[+#!?]/g, '');
const starts = (path: readonly string[], head: readonly string[]) => head.length <= path.length && head.every((s, i) => bare(path[i]!) === bare(s));

/** A text's spacing and move numbers as one form, for finding a line in it. */
const norm = (t: string) => ` ${t.replace(/[+#!?]/g, '').replace(/(\d+)\.(\.\.)?\s*/g, '$1. ').replace(/\s+/g, ' ')} `;

/** Whether `text` names the line `line` (from move 1), or a longer line through it: at a word's start, not inside a longer move. */
export function throughIn(text: string, line: string): boolean {
  const l = norm(line).trim();
  if (!l) return false;
  const t = norm(text);
  for (let i = t.indexOf(l); i >= 0; i = t.indexOf(l, i + 1)) {
    const before = t[i - 1] ?? ' ';
    const next = t[i + l.length] ?? ' ';
    if (/[\s("“]/.test(before) && !/[\w-]/.test(next)) return true;
  }
  return false;
}

export interface DiscussedSources {
  /** notes/<sid>/corrections.md. */
  corrections: string;
  /** audit.json's exceptions and width.keep: lines from move 1. */
  exceptions: readonly string[];
  keep: readonly string[];
  /** The positions he answered in review lists, in this chapter: the item's moves and its list's name. */
  answered: readonly { path: readonly string[]; list: string }[];
  /** A path's line from move 1, as the chapter writes it. */
  lineOf(path: readonly string[]): string;
}

/** Where a reply of his at `path` was discussed, in words; undefined where it was not. */
export function discussedOf(s: DiscussedSources): (path: readonly string[]) => string | undefined {
  const exceptions = s.exceptions.map(sansOf).filter((x) => x.length);
  const keep = s.keep.map(sansOf).filter((x) => x.length);
  return (path) => {
    if (!path.length) return undefined;
    if (throughIn(s.corrections, s.lineOf(path))) return 'named in corrections.md';
    if (exceptions.some((e) => starts(e, path))) return "named in audit.json's exceptions";
    if (keep.some((k) => starts(k, path) || starts(path, k))) return "kept by name (audit.json's width.keep)";
    const a = s.answered.find((x) => starts(x.path, path));
    if (a) return `answered by him in the review list ${a.list}`;
    return undefined;
  };
}
