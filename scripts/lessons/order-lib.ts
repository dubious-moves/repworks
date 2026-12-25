// The order to watch each checklist line's lessons in (PLAN.md §5.329), the pure part: which lessons the app
// shows under a line, where each first belongs on it, and `lesson-order/<sid>.json` brought up to date with them.
import { START_FEN, parseLesson, type Lesson } from '../../src/core/lessons/lesson.ts';
import { namesCard } from '../../src/core/lessons/ideas.ts';
import { branchLessons } from '../../src/core/lessons/lists.ts';
import { orderAlong, parseLessonOrder, positionsAlong, type LineOrder } from '../../src/core/lessons/order.ts';
import { lessonsAt } from '../../src/core/lessons/progress.ts';
import { ideasOnLine } from '../../src/core/ideas/branch.ts';
import { ideaKeys, type Idea } from '../../src/core/ideas/cards.ts';
import type { IdeaLink } from '../../src/core/ideas/links.ts';
import { positionKey, type PositionKey } from '../../src/core/chess/positionKey.ts';
import type { Line } from '../../src/core/repertoire/index.ts';
import type { Checklist, ChecklistItem } from '../checklist-notes-lib.ts';
import { lineToUci, sanLine } from '../checklist-pick-lib.ts';

/** Where a lesson belongs on a checklist line. */
export interface Place {
  /** 0 on an active line of its own (or the moves leading to it), 1 on an active line past a note, 2 on paused lines only, 3 by a card a session linked there. */
  tier: 0 | 1 | 2 | 3;
  /** The moves (plies) to its first position there. */
  ply: number;
}

export interface LineLessons {
  item: ChecklistItem;
  /** Its moves from the start. */
  line: string;
  /** The lessons the app shows under it, in the order that is proposed. */
  lessons: { lesson: Lesson; place: Place }[];
  /** The order that decides for it now, and whether that is the line's own entry. */
  now?: { order: LineOrder; own: boolean };
  /** Ids to write: the entry's own order kept, a lesson it lacks put in by its place, one not shown here any more left out. */
  proposed: string[];
  added: string[];
  gone: string[];
}

/** Every lesson of a study in a data repo's files; one that can't be read stops the caller (it would be taken for gone). */
export function lessonsIn(files: ReadonlyMap<string, string>, sid: string): Lesson[] {
  const out: Lesson[] = [];
  for (const [path, text] of files) {
    const m = path.match(/^lessons\/([^/]+)\/([^/]+)\.json$/);
    if (!m || m[1] !== sid) continue;
    const read = parseLesson(text, { sid, id: m[2]! });
    if (!read.ok) throw new Error(`${path}: ${read.errors.join('; ')}`);
    out.push(read.value);
  }
  return out.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
}

/** The first ply of every position along lines of the study's own chapters (they start at move 1). */
function pliesOf(lines: readonly Line[]): Map<PositionKey, number> {
  const out = new Map<PositionKey, number>([[positionKey(START_FEN), 0]]);
  for (const l of lines) {
    if (!l.path.length) continue;
    positionsAlong(lineToUci(l.path.join(' '))).forEach((k, i) => {
      if (i + 1 < (out.get(k) ?? Infinity)) out.set(k, i + 1);
    });
  }
  return out;
}

const before = (a: Place, b: Place) => a.tier - b.tier || a.ply - b.ply;

/** Per checklist line, its lessons and the order to write (`ideas`: the decks' cards, enrolled or not). */
export function planOrders(list: Checklist, lessons: readonly Lesson[], ideas: readonly Idea[], links: readonly IdeaLink[], orders: readonly LineOrder[]): LineLessons[] {
  return list.items.map((item) => {
    const own = [...item.cl.own];
    const noted = [...item.cl.noted.keys()];
    const tiers = [own.filter((l) => !l.paused), noted.filter((l) => !l.paused), [...own, ...noted].filter((l) => l.paused)].map(pliesOf);
    positionsAlong(item.m).forEach((k, i) => tiers[0]!.has(k) || tiers[0]!.set(k, i + 1));
    const positions = new Set([...item.own, ...item.noted.keys()]);
    const cards = ideasOnLine(ideas, positions, links).map((o) => o.idea);
    const at = new Set(lessonsAt(lessons, positions));
    // A lesson shown for a card it names stands where the card does.
    const placeOf = (l: Lesson): Place => {
      const keys = [...l.anchors, ...cards.filter((c) => namesCard(l, c)).flatMap(ideaKeys)].filter((k) => positions.has(k));
      for (const tier of [0, 1, 2] as const) {
        const plies = keys.map((k) => tiers[tier]!.get(k) ?? Infinity);
        const ply = Math.min(...plies);
        if (Number.isFinite(ply)) return { tier, ply };
      }
      return { tier: 3, ply: 0 };
    };
    const shown = branchLessons(lessons.filter((l) => at.has(l) || cards.some((c) => namesCard(l, c))))
      .map((lesson) => ({ lesson, place: placeOf(lesson) }))
      .sort((a, b) => before(a.place, b.place));
    const along = positionsAlong(item.m);
    const order = orderAlong(orders, along);
    const mine = order?.key === item.key;
    const place = new Map(shown.map((s) => [s.lesson.id, s.place]));
    const kept = mine ? order.lessons.filter((id) => place.has(id)) : [];
    const added = shown.map((s) => s.lesson.id).filter((id) => !kept.includes(id));
    const proposed = [...kept];
    for (const id of added) {
      const i = proposed.findIndex((other) => before(place.get(other)!, place.get(id)!) > 0);
      proposed.splice(i < 0 ? proposed.length : i, 0, id);
    }
    return { item, line: sanLine(item.m), lessons: shown, ...(order ? { now: { order, own: mine } } : {}), proposed, added, gone: mine ? order.lessons.filter((id) => !place.has(id)) : [] };
  });
}

/** Whether a line's entry in the file is what the plan would write. */
export const upToDate = (p: LineLessons): boolean => !p.added.length && !p.gone.length;

/**
 * The file with every checklist line's order in it: the lines in the checklist's order, then the entries of
 * positions no checklist line ends at, as they stood. A line without lessons has no entry.
 */
export function writeOrders(plan: readonly LineLessons[], orders: readonly LineOrder[]): string {
  const ends = new Set(plan.map((p) => p.item.key));
  const lines = [
    ...plan.filter((p) => p.proposed.length).map((p) => ({ line: p.line, lessons: p.proposed })),
    ...orders.filter((o) => !ends.has(o.key)).map((o) => ({ line: o.line, lessons: o.lessons })),
  ];
  return `${JSON.stringify({ format: 1, lines }, null, 2)}\n`;
}

/** The orders a study has now; a file that can't be read stops the caller (it would be written over). */
export function readOrders(files: ReadonlyMap<string, string>, sid: string): LineOrder[] {
  const text = files.get(`lesson-order/${sid}.json`);
  if (text === undefined) return [];
  const read = parseLessonOrder(text);
  if (!read.ok) throw new Error(`lesson-order/${sid}.json: ${read.errors.join('; ')}`);
  if (read.value.problems.length) throw new Error(`lesson-order/${sid}.json: ${read.value.problems.join('; ')}`);
  return read.value.lines;
}
