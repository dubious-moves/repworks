// A batch's own moves (PLAN.md §5.266): every move of ours a study's working tree adds or changes against a commit, in its
// chapters' trees and in their comments' clickable lines, so `audit.ts moves --since <rev>` screens them and `audit.ts
// screened --since <rev>` checks before a push that a `moves` report covers each. The owner's word of 2026-12-08: "We should
// always have the same thorough way of selecting moves." Pure: chapters in, moves out.
import { makeFen } from 'chessops/fen';
import { fenKey } from '../../src/core/explorer/search.ts';
import type { Chapter } from '../../src/core/study/model.ts';
import { dropAlternatives, type AlternativeLine } from './alternatives.ts';
import { graftComments } from './commentlines.ts';
import { chapterName, lineOf, visits } from './study.ts';

const bare = (s: string) => s.replace(/[+#!?]/g, '');

/** A move of ours: where it is met (the position before it, by its FEN key) and the move, in a chapter's tree or a comment line. */
export interface OurMove {
  cid: string;
  chapter: string;
  /** The position before the move (fenKey: the FEN's first four fields, whatever the move order). */
  key: string;
  san: string;
  /** From the chapter's start, the move last (a comment line's moves put in after the commented move, as the judge reads them). */
  path: string[];
  /** The line in full from move 1. */
  line: string;
  where: 'tree' | 'comment';
  /** A comment line's move: the commented move's line, and its path. */
  comment?: string;
  commentAt?: string[];
  /** A move in one of his alternatives (§5.255, §5.269): that alternative's line from move 1. */
  alternative?: string;
}

/** One move, the same wherever the study meets it: the position and the move without its marks. */
export const moveId = (key: string, san: string): string => `${key} ${bare(san)}`;

/**
 * Every move of ours in the chapters: the tree's, and those of the comments' clickable lines as the judge puts them in
 * (graftComments: a line's move of ours where the tree already has another of ours, or one marked as a mistake, is an
 * alternative shown, not ours, and not read). The owner's alternatives are the caller's to take out first (§5.255).
 */
export function ourMoves(chapters: readonly Chapter[]): OurMove[] {
  const out: OurMove[] = [];
  for (const chapter of chapters) {
    const g = graftComments(chapter, []);
    for (const v of visits(g.chapter)) {
      if (!v.ours) continue;
      const origin = g.origin.get(v.path.join(' '));
      out.push({
        cid: chapter.id,
        chapter: chapterName(chapter),
        key: fenKey(makeFen(v.before.toSetup())),
        san: v.node.san,
        path: v.path,
        line: lineOf(g.chapter, v.path),
        where: origin ? 'comment' : 'tree',
        ...(origin ? { comment: origin.line, commentAt: origin.at } : {}),
      });
    }
  }
  return out;
}

/**
 * The moves of ours `now` adds or changes against `then`: each move (by position and move, moveId) that `then` had
 * nowhere in the study, in a tree or a comment line. A line moved to another chapter, or the same position reached by
 * another order, is not new; a move of ours replaced at a position is (the new one), and so is every move of ours in a
 * line added. Every place the study now meets a new move is listed (one per chapter and path).
 */
export function changedMoves(now: readonly Chapter[], then: readonly Chapter[]): OurMove[] {
  const had = new Set(ourMoves(then).map((m) => moveId(m.key, m.san)));
  return ourMoves(now).filter((m) => !had.has(moveId(m.key, m.san)));
}

const isBelow = (path: readonly string[], prefix: readonly string[]) => prefix.length <= path.length && prefix.every((s, i) => path[i] === s);

/** The changed moves, the drilled study's and each alternative's (§5.269). */
export interface ChangedMoves {
  /** Every changed move: the drilled study's first, then each alternative's (marked `alternative`). */
  moves: OurMove[];
  /** Every alternative of the study as it stands, each with its changed moves (none: unchanged). */
  alternatives: { alt: AlternativeLine; moves: OurMove[] }[];
}

/**
 * The moves of ours `now` adds or changes against `then`, his alternatives included (PLAN.md §5.269). The drilled study's
 * as changedMoves reads them, his alternatives out on both sides (§5.255: a move brought out of an alternative into the
 * drilled study is new there). Each alternative read as drilled for its own line, as `moves --line` reads the one it lies
 * in: its moves (tree and comment lines, at or below its first move) that `then` had nowhere, alternatives included (a
 * drilled line made an alternative is not new). Before §5.269 the alternatives were left out, so a batch that built one
 * could push its moves unscreened while `screened` exited 0 (batch e4-qf3-2026-12-09).
 */
export function changedMovesAll(now: readonly Chapter[], then: readonly Chapter[]): ChangedMoves {
  const drilled = dropAlternatives(now);
  const moves = changedMoves(drilled.chapters, dropAlternatives(then).chapters);
  const had = new Set(ourMoves(then).map((m) => moveId(m.key, m.san)));
  const alternatives = drilled.left.map((alt) => {
    const kept = dropAlternatives(now, { cid: alt.cid, prefix: alt.path }).chapters.find((c) => c.id === alt.cid)!;
    const mine = ourMoves([kept]).filter((m) => isBelow(m.path, alt.path) && !had.has(moveId(m.key, m.san)));
    return { alt, moves: mine.map((m) => ({ ...m, alternative: alt.line })) };
  });
  return { moves: [...moves, ...alternatives.flatMap((a) => a.moves)], alternatives };
}

/** The head line on his alternatives for `moves --since` and `screened` (§5.269): which alternatives' moves were taken in. Empty when the study has none. */
export function alternativesTakenText(c: ChangedMoves): string {
  if (!c.alternatives.length) return '';
  const changed = c.alternatives.filter((a) => a.moves.length);
  const same = c.alternatives.length - changed.length;
  return `ALTERNATIVES (PLAN.md §5.255, §5.269): ${c.alternatives.length} line(s) of his marked "[ALTERNATIVE]"; each read as drilled for its own line, so its added or changed moves are taken in. ${changed.length ? `Taken in: ${changed.map((a) => `${a.alt.line} (${a.alt.chapter}): ${a.moves.length} move(s)`).join('; ')}.` : 'None of them has a move added or changed.'}${changed.length && same ? ` ${same} more with none added or changed.` : ''}`;
}

/** A move a `moves` run screened (moves.json's `screened`, §5.266): where, and what Practical's d3 screen said. */
export interface ScreenedMove {
  cid: string;
  key: string;
  san: string;
  line: string;
  where: 'tree' | 'comment';
  /** The d3 screen's reading of the position for our move; 'not run': Practical gave no answer there, or the screen was off. */
  practical: 'flag' | 'named' | 'holds' | 'not run';
}

/**
 * Which of `moves` a `moves` report covers: one that screened the same move at the same position with Practical's d3
 * answer there (the screen as it stands: Stockfish, then Practical over the panel's rows). A move screened with no
 * Practical answer is not covered, and says so.
 */
export function coverage(moves: readonly OurMove[], screened: readonly ScreenedMove[]): { covered: OurMove[]; missing: (OurMove & { why: string })[] } {
  const answered = new Set(screened.filter((s) => s.practical !== 'not run').map((s) => moveId(s.key, s.san)));
  const unanswered = new Set(screened.filter((s) => s.practical === 'not run').map((s) => moveId(s.key, s.san)));
  const covered: OurMove[] = [];
  const missing: (OurMove & { why: string })[] = [];
  for (const m of moves) {
    const id = moveId(m.key, m.san);
    if (answered.has(id)) covered.push(m);
    else missing.push({ ...m, why: unanswered.has(id) ? 'screened, but with no Practical d3 answer there (NOT RUN, or --no-practical-screen)' : `no moves report in the folder screened it${m.alternative ? ' (moves --since screens it; so does moves --line at or below its alternative\'s first move, for the moves below that move)' : ''}` });
  }
  return { covered, missing };
}

/** The check's words: the head, then each missing move with its line from move 1, its chapter, where it stands and whose. */
export function screenedText(o: { since: string; dir: string; reports: number; older: number; moves: readonly OurMove[]; missing: readonly (OurMove & { why: string; his?: string })[]; alternatives?: string }): string {
  const lines = [
    `Moves of ours added or changed since ${o.since}: ${o.moves.length} (${o.moves.filter((m) => m.where === 'tree').length} in the trees, ${o.moves.filter((m) => m.where === 'comment').length} in comment lines${o.moves.some((m) => m.alternative) ? `; ${o.moves.filter((m) => m.alternative).length} of them in his alternatives` : ''}); moves reports read under ${o.dir}: ${o.reports}${o.older ? ` (${o.older} made before §5.266, with no list of what they screened: they cover nothing)` : ''}.`,
  ];
  if (o.alternatives) lines.push(o.alternatives);
  if (!o.missing.length) {
    lines.push(o.moves.length ? `SCREENED: every one is covered by a moves report.` : 'Nothing to screen.');
    return lines.join('\n');
  }
  lines.push(`NOT SCREENED: ${o.missing.length} move(s) no moves report covers. Run: audit.ts moves <checkout> --study <id> --since ${o.since} --dir <a folder in the batch folder> --cache <dir>, then this check again.`);
  for (const m of o.missing) lines.push(`  ${m.line}  (${m.chapter}${m.where === 'comment' ? `, in the comment at ${m.comment}` : ''}${m.alternative ? `, in his alternative ${m.alternative}` : ''}${m.his ? `; ${m.his}: reported, not changed unless the batch's rules say so` : ''}): ${m.why}`);
  return lines.join('\n');
}
