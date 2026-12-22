// What in a study leads into a position a change took away (PLAN.md §5.296; the batch h2-sidelines-2026-12-18, its
// scripts/deps.ts folded in): every move of the study after the change, in its trees and in its comments' clickable lines
// (grafted as moves, as the judge reads them), whose position went on before the change (a move below it in the study's
// trees) and goes on nowhere in the study after it. A cut that leaves a note, a comment's line or a line end leading there
// leaves the reader where the study drills nothing any more. Where another repertoire study of the side still goes on from
// it (a trial study holding a copy, as in h2-sidelines), that is said beside it, never read as the study's own: the study
// lost the line all the same. `apply` names them after it writes, and `check --base <rev>` against that revision. Pure:
// chapters in, findings out.
import { positionKeyOf, type PositionKey } from '../../src/core/chess/positionKey.ts';
import type { Chapter } from '../../src/core/study/model.ts';
import { graftComments } from './commentlines.ts';
import { chapterName, lineOf, sideOf, visits } from './study.ts';

export interface WentNowhere {
  chapter: string;
  /** `tree`: a move of the chapter (a line end, a note's move); `comment`: a move of a comment's clickable line. */
  where: 'tree' | 'comment';
  /** The line that reaches the position, from move 1 (a comment line's moves after the commented move). */
  line: string;
  /** For a comment line: the commented move's line and the clickable line as written. */
  comment?: { at: string; text: string };
  /** Where the position went on before the change: a line from move 1 and its chapter. */
  before: string;
  /** Where another repertoire study of the side goes on from it now, if one does: a line from move 1 and its chapter. */
  elsewhere?: string;
}

/** The positions with moves below them in the chapters' trees (comments not read), and one line that reached each. */
function continued(chapters: readonly Chapter[]): Map<PositionKey, string> {
  const out = new Map<PositionKey, string>();
  for (const c of chapters) for (const v of visits(c)) if (v.node.children.length) {
    const key = positionKeyOf(v.after);
    if (!out.has(key)) out.set(key, `${lineOf(c, v.path)} (${chapterName(c)})`);
  }
  return out;
}

/**
 * The positions the study went on from before (`before`, its chapters then) that a move of it now reaches and that it goes
 * on from nowhere now (`after`, its chapters now). `others` (the data repo's other repertoire studies' chapters, those of
 * the chapter's side read) only say where else the position goes on. Each place once: a line of the tree by its moves, a
 * comment's line by the position.
 */
export function wentNowhere(before: readonly Chapter[], after: readonly Chapter[], others: readonly Chapter[] = []): WentNowhere[] {
  const then = continued(before);
  const now = continued(after);
  const elsewhereBy = new Map<'white' | 'black', Map<PositionKey, string>>();
  const elsewhere = (key: PositionKey, side: 'white' | 'black') => {
    if (!elsewhereBy.has(side)) elsewhereBy.set(side, continued(others.filter((c) => sideOf(c) === side)));
    return elsewhereBy.get(side)!.get(key);
  };
  const out: WentNowhere[] = [];
  const seen = new Set<string>();
  for (const chapter of after) {
    const g = graftComments(chapter, []);
    for (const v of visits(g.chapter)) {
      const key = positionKeyOf(v.after);
      const was = then.get(key);
      if (was === undefined || now.has(key)) continue;
      const o = g.origin.get(v.path.join(' '));
      const id = `${chapter.id}|${o ? `${o.at.join(' ')}|${o.text}|${key}` : `tree|${v.path.join(' ')}`}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const there = elsewhere(key, sideOf(chapter));
      out.push({ chapter: chapterName(chapter), where: o ? 'comment' : 'tree', line: lineOf(g.chapter, v.path), ...(o ? { comment: { at: o.line, text: o.text } } : {}), before: was, ...(there ? { elsewhere: there } : {}) });
    }
  }
  return out;
}

/** One finding in words. */
const wentNowhereText = (w: WentNowhere): string =>
  `${w.where === 'comment' ? `the comment at ${w.comment!.at}, its line ${w.comment!.text},` : 'the line'} reaches ${w.line} (${w.chapter}), which went on before at ${w.before} and goes on nowhere in this study now${w.elsewhere ? ` (only in another study: ${w.elsewhere})` : ''}`;

/**
 * The findings as `apply` and `check` print them: a comment's clickable line once, by the first of its positions that went
 * nowhere, with how many more follow on it (PLAN.md §5.310; the batch simplify-bb4-2026-12-22, fault 4: a line of 18 moves
 * was printed 18 times); a line of the tree each.
 */
export function wentNowhereTexts(list: readonly WentNowhere[]): string[] {
  const groups = new Map<string, WentNowhere[]>();
  list.forEach((w, i) => {
    const id = w.comment ? JSON.stringify([w.chapter, w.comment.at, w.comment.text]) : String(i);
    groups.set(id, [...(groups.get(id) ?? []), w]);
  });
  return [...groups.values()].map((g) => `${wentNowhereText(g[0]!)}${g.length > 1 ? `; so do ${g.length - 1} more position(s) further on that line` : ''}`);
}
