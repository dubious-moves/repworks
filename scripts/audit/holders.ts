// Which chapters hold a position now (PLAN.md §5.310; the batch trials-merge-2026-12-22 wrote a throwaway script for it): a
// review list is made at one time and merged at another, and a swap in between can move its positions into another
// chapter, an archive, or a comment. Read by position, whatever the move order, over every study of the data repo, in the
// chapters' trees and in their comments' clickable lines. Pure: the studies in, the places out.
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { positionKeyOf, type PositionKey } from '../../src/core/chess/positionKey.ts';
import type { Chapter, StudyMeta } from '../../src/core/study/model.ts';
import { startPosition } from '../../src/core/study/tree.ts';
import { graftComments } from './commentlines.ts';
import { chapterName, lineOf, sideOf, visits } from './study.ts';

export interface HolderStudy {
  meta: Pick<StudyMeta, 'id' | 'name' | 'kind' | 'archived'>;
  chapters: readonly Chapter[];
  /** The chapters its audit.json marks as archives (`archive`). */
  records?: ReadonlySet<string>;
}

/** A chapter that holds a position: the first line of it that reaches it, a move of its tree before a comment's line. */
export interface Holder {
  sid: string;
  study: string;
  cid: string;
  chapter: string;
  line: string;
  where: 'tree' | 'comment';
  /** What the study or chapter is, where it is not one in training: an archive, an archived study, a reference. */
  record?: 'archive' | 'archived study' | 'reference study';
}

export interface Holders {
  /** The chapters of the item's side that hold the position a line of the chapter `cid` reaches; undefined: the line does not play. */
  of(sid: string, cid: string, at: readonly string[]): Holder[] | undefined;
}

export function holdersIn(studies: readonly HolderStudy[]): Holders {
  const index = new Map<PositionKey, (Holder & { side: string })[]>();
  for (const { meta, chapters, records } of studies) {
    for (const c of chapters) {
      const side = sideOf(c);
      const record: Holder['record'] = records?.has(c.id) ? 'archive' : meta.archived ? 'archived study' : meta.kind !== 'repertoire' ? 'reference study' : undefined;
      const mine = new Set<PositionKey>();
      const take = (key: PositionKey, line: string, where: Holder['where']) => {
        if (mine.has(key)) return;
        mine.add(key);
        const list = index.get(key) ?? [];
        list.push({ side, sid: meta.id, study: meta.name, cid: c.id, chapter: chapterName(c), line, where, ...(record ? { record } : {}) });
        index.set(key, list);
      };
      for (const v of visits(c)) take(positionKeyOf(v.after), lineOf(c, v.path), 'tree');
      const g = graftComments(c, []);
      for (const v of visits(g.chapter)) if (g.origin.has(v.path.join(' '))) take(positionKeyOf(v.after), lineOf(g.chapter, v.path), 'comment');
    }
  }
  return {
    of(sid, cid, at) {
      const study = studies.find((s) => s.meta.id === sid);
      const own = study?.chapters.find((c) => c.id === cid);
      // A chapter that is gone: its line from move 1, its side the study's where all its chapters have one.
      const pos = own ? startPosition(own) : Chess.default();
      const sides = new Set((own ? [own] : (study?.chapters ?? [])).map(sideOf));
      if (!pos) return undefined;
      for (const san of at) {
        const move = parseSan(pos, san);
        if (!move) return undefined;
        pos.play(move);
      }
      const found = (index.get(positionKeyOf(pos)) ?? []).filter((h) => sides.size !== 1 || sides.has(h.side as 'white' | 'black'));
      // The list's own chapter first, then its study's, then the others.
      const rank = (h: Holder) => (h.cid === cid && h.sid === sid ? 0 : h.sid === sid ? 1 : 2);
      return found.map(({ side: _, ...h }) => h).sort((a, b) => rank(a) - rank(b));
    },
  };
}

/** The most chapters named on a line; a position of the first moves stands in most of them. */
const NAMED = 6;

/** Where a position stands now, in words: its own chapter first; a chapter's line only where it is not the list's. */
export function holdersText(holders: readonly Holder[] | undefined, at: { sid: string; cid: string; line: string }): string {
  if (!holders) return 'Now: not known (its line does not play from the start of the chapter as it is)';
  if (!holders.length) return 'Now: NOWHERE, in no chapter of its side in any study';
  const own = holders.some((h) => h.cid === at.cid && h.sid === at.sid);
  const name = (h: Holder) => {
    const words = [...(h.sid === at.sid ? [] : [h.study]), ...(h.record ? [h.record === 'archive' ? 'an archive' : h.record === 'archived study' ? 'an archived study' : 'a reference study'] : []), ...(h.where === 'comment' ? ['in a comment'] : []), ...(h.line === at.line ? [] : [`as ${h.line}`])];
    return `"${h.chapter}"${words.length ? ` (${words.join('; ')})` : ''}`;
  };
  return `Now: ${own ? '' : 'NOT IN ITS CHAPTER; '}in ${holders.slice(0, NAMED).map(name).join(', ')}${holders.length > NAMED ? ` and ${holders.length - NAMED} more chapter(s) (--json)` : ''}`;
}
