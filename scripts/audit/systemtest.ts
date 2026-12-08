// The system test (rules.md section 2, 2026-11-25) printed with a row of the Stockfish screen
// (PLAN.md §5.228), so it is applied to every move that goes to Practical alike: the default is the
// system move, the one that transposes into a line the study plays, or the move we play from the
// same set-up in the neighbouring lines (after the opponent's other replies at the same position);
// another move must follow an idea the repertoire already uses, or gain 3 or more at Practical depth
// 7 at a position reached about 1 in 1,000 games or more. The comparison of two prepared batches
// (2026-11-29) found one side had changed a move against it where the other asked. Pure: the
// chapters, the move's place and its reach in.
import { parseSan } from 'chessops/san';
import { positionKeyOf, type PositionKey } from '../../src/core/chess/positionKey.ts';
import type { Chapter } from '../../src/core/study/model.ts';
import { chapterRef } from '../../src/core/repertoire/lines.ts';
import { chapterName, lineOf, nodeAtSans, visits } from './study.ts';

/** "About 1 in 1,000 games": the reach at or above which a move other than the system move may be chosen for a gain of 3 at Practical depth 7. */
export const SYSTEM_REACH = 1 / 1000;
/** Practical's gain (points, depth 7) another move needs there. */
export const SYSTEM_GAIN = 3;

export interface SystemCandidate {
  san: string;
  /** How many of the neighbouring lines (the opponent's other replies at the position before) we answer with this move. */
  neighbours: number;
  /** Where the position after it continues in the study by another move order, when it does. */
  transposes?: string;
}

export interface SystemTest {
  /** The chapter's move, first, then the screen's other candidates. */
  candidates: SystemCandidate[];
  /** The neighbouring lines there are (the opponent's other replies at the position before, each with a move of ours). */
  of: number;
  /** The system move: the candidate that transposes into a line we play, else the one we play most in the neighbouring lines; undefined when neither picks one. */
  system?: string;
  /** The reach of the position, over every move order; undefined when not known. */
  reach?: number;
}

/** Where every position the study continues from is continued: the first place, by chapter and path. */
export function continuedAt(chapters: readonly Chapter[]): Map<PositionKey, { chapter: Chapter; path: string[] }> {
  const out = new Map<PositionKey, { chapter: Chapter; path: string[] }>();
  for (const c of chapters) for (const v of visits(c)) if (v.node.children.length) {
    const key = positionKeyOf(v.after);
    if (!out.has(key)) out.set(key, { chapter: c, path: v.path });
  }
  return out;
}

/**
 * The system test for our move at `path` (the moves to it, ours last) against `others`, the
 * screen's candidates ahead of it. `continued`: from `continuedAt` over the whole study.
 */
export function systemTest(chapter: Chapter, path: readonly string[], others: readonly string[], continued: ReadonlyMap<PositionKey, { chapter: Chapter; path: string[] }>, reach?: number): SystemTest | undefined {
  const at = nodeAtSans(chapter, path.slice(0, -1));
  const up = nodeAtSans(chapter, path.slice(0, -2));
  if (!at || !up || path.length < 2) return undefined;
  const ours = path.at(-1)!;
  const reply = path.at(-2)!;
  const neighbours = up.node.children.filter((c) => c.san !== reply && c.children.length).map((c) => c.children[0]!.san);
  const own = path.join(' ');
  const candidates = [ours, ...others.filter((o) => o !== ours)].map((san): SystemCandidate => {
    const c: SystemCandidate = { san, neighbours: neighbours.filter((n) => n === san).length };
    const move = parseSan(at.pos, san);
    if (!move) return c;
    const after = at.pos.clone();
    after.play(move);
    const there = continued.get(positionKeyOf(after));
    if (there && !(there.chapter.id === chapter.id && there.path.join(' ') === own)) c.transposes = `${lineOf(there.chapter, there.path)}${there.chapter.id === chapter.id ? '' : ` ${chapterRef(chapterName(there.chapter))}`}`;
    return c;
  });
  const moved = candidates.filter((c) => c.transposes);
  const most = Math.max(0, ...candidates.map((c) => c.neighbours));
  const byNeighbours = candidates.filter((c) => c.neighbours === most);
  const system = moved.length === 1 ? moved[0]!.san : most > 0 && byNeighbours.length === 1 ? byNeighbours[0]!.san : undefined;
  return { candidates, of: neighbours.length, ...(system ? { system } : {}), ...(reach !== undefined && Number.isFinite(reach) ? { reach } : {}) };
}

const oneInText = (x: number) => (x > 0 ? `1 in ${Math.round(1 / x).toLocaleString('en')}` : 'never');

/** The test as one line under a screen row. */
export function systemTestText(t: SystemTest): string {
  const each = t.candidates.map((c, i) => `${c.san}${i === 0 ? ' (ours)' : ''}: ${c.neighbours} of ${t.of} neighbouring line(s)${c.transposes ? `, transposes to ${c.transposes}` : ''}`).join('; ');
  const sys = t.system ? `the system move is ${t.system}` : 'no system move stands out (no transposition, and the neighbouring lines name none alone)';
  const reach = t.reach === undefined ? 'its reach not known (screen --inventory inv.json)' : `reached ${oneInText(t.reach)}`;
  const rule = t.system === undefined ? 'Practical decides, and the note says that no system move stands out' : t.reach === undefined ? `another move than ${t.system} needs an idea card, or ${SYSTEM_GAIN}+ at Practical depth 7 where the position is reached about 1 in 1,000 or more` : t.reach >= SYSTEM_REACH * 0.8 ? `another move than ${t.system} needs an idea card, or ${SYSTEM_GAIN}+ at Practical depth 7` : `under about 1 in 1,000: the system move ${t.system} is played unless another move follows an idea card`;
  const mark = t.system !== undefined && t.candidates[0]!.san !== t.system ? ' OURS IS NOT THE SYSTEM MOVE: keeping it, or a change away from the system move, is of high priority in the list ("look first"), with the reason' : '';
  return `system test: ${each}; ${sys}; ${reach}: ${rule}.${mark}`;
}
