// The order to watch a checklist line's lessons in (PLAN.md §5.329): `lesson-order/<repertoire sid>.json`,
// written only by a session, from the playing orders its lesson batches wrote. In one stable form:
//   { "format": 1, "lines": [ { "line": "1. Nc3 d5 2. d4 c5", "lessons": ["<lesson id>", …] }, … ] }
// An order is of the position its line reaches: it holds on every checklist line through that position, the
// furthest one down the line deciding. A line's lessons that no order names come after those it names, as they
// stood. An entry that can't be read is left out and named; a file that can't be read orders nothing. Pure.
import { Chess } from 'chessops/chess';
import { positionKeyOf, type PositionKey } from '../chess/positionKey.ts';
import { parseUciMove } from '../chess/uci.ts';
import { positionAfter } from '../ideas/links.ts';
import type { Parsed } from '../study/studyMeta.ts';
import type { Lesson } from './lesson.ts';

export interface LineOrder {
  /** The moves from the start, as written. */
  line: string;
  key: PositionKey;
  lessons: string[];
}

export interface LessonOrderFile {
  lines: LineOrder[];
  /** Entries left out, and why. */
  problems: string[];
}

export function parseLessonOrder(text: string): Parsed<LessonOrderFile> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return { ok: false, errors: [`not JSON: ${String(error)}`] };
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ok: false, errors: ['not a JSON object'] };
  const o = raw as Record<string, unknown>;
  if (o['format'] !== 1) return { ok: false, errors: [`format must be 1, found ${JSON.stringify(o['format'])}`] };
  if (!Array.isArray(o['lines'])) return { ok: false, errors: ['lines must be a list'] };
  const out: LessonOrderFile = { lines: [], problems: [] };
  o['lines'].forEach((entry, i) => {
    const where = `lines[${i}]`;
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return void out.problems.push(`${where}: not an object`);
    const { line, lessons } = entry as Record<string, unknown>;
    const key = typeof line === 'string' ? positionAfter(line) : undefined;
    if (typeof line !== 'string' || !key) return void out.problems.push(`${where}: line must be moves from the start, each legal`);
    if (!Array.isArray(lessons) || !lessons.length || !lessons.every((l): l is string => typeof l === 'string')) return void out.problems.push(`${where}: lessons must be a list of lesson ids`);
    if (new Set(lessons).size !== lessons.length) return void out.problems.push(`${where}: a lesson is named twice`);
    if (out.lines.some((l) => l.key === key)) return void out.problems.push(`${where}: the same position as an earlier entry`);
    out.lines.push({ line: line.trim(), key, lessons });
  });
  return { ok: true, value: out };
}

/** The positions along a line of moves, from the start. */
export function positionsAlong(line: readonly string[]): PositionKey[] {
  const pos = Chess.default();
  const out: PositionKey[] = [];
  for (const uci of line) {
    const move = parseUciMove(pos, uci);
    if (!move) break;
    pos.play(move);
    out.push(positionKeyOf(pos));
  }
  return out;
}

/** The order of a checklist line: that of the furthest position along it (`along`, from the start) that has one. */
export function orderAlong(lines: readonly LineOrder[], along: readonly PositionKey[]): LineOrder | undefined {
  let best: LineOrder | undefined;
  let at = -1;
  for (const l of lines) {
    const i = along.lastIndexOf(l.key);
    if (i > at) [best, at] = [l, i];
  }
  return best;
}

/** A line's lessons in its order (ids of the study `sid`), the ones it doesn't name after them, as they stood. */
export function inOrder(lessons: readonly Lesson[], sid: string, order: LineOrder | undefined): Lesson[] {
  if (!order) return [...lessons];
  const place = (l: Lesson) => {
    const i = l.study === sid ? order.lessons.indexOf(l.id) : -1;
    return i < 0 ? order.lessons.length : i;
  };
  return [...lessons].sort((a, b) => place(a) - place(b));
}

/**
 * The lesson to watch after `current` on its line's list: the next one down that is not done, or is due again.
 * None past the last: never back to the top, never another line's.
 */
export function nextOnLine(list: readonly Lesson[], current: Lesson, done: (l: Lesson) => boolean): Lesson | undefined {
  const at = list.findIndex((l) => l.study === current.study && l.id === current.id);
  return at < 0 ? undefined : list.slice(at + 1).find((l) => !done(l));
}
