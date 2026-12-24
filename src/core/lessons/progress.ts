// A lesson's progress (PLAN.md §5.304), read from its `lesson` events on the card `n|<sid>|<lesson id>`:
// new until opened, then started, then done; and, once done, due again after a while. No FSRS card: a
// lesson's "your move" steps sit at positions whose repertoire moves are cards already, so a lesson is
// a teaching pass, not a recall item. It comes back on a short ladder (3, 10, 30, then 90 days after
// each finish with every "your move" right the first try; 3 days after a finish with a miss), shown as
// "again in N days" and as due on the lists. Done again any time. An idea lesson (§5.311) has no ladder:
// the idea cards it teaches are its spaced review, so once finished it is done, and a card missed later
// offers it again. Pure.
import type { DeviceEvent } from '../progress/replay.ts';
import { isIdeaLesson, type Lesson } from './lesson.ts';

/** A lesson's card. */
export const lessonCard = (sid: string, id: string) => `n|${sid}|${id}`;
/** A lesson card's parts, or undefined for any other card. */
export function parseLessonCard(card: string): { sid: string; id: string } | undefined {
  const m = /^n\|([A-Za-z0-9]{8})\|([a-z0-9][a-z0-9-]{0,59})$/.exec(card);
  return m ? { sid: m[1]!, id: m[2]! } : undefined;
}

const DAY_MS = 86_400_000;
/** Days to the next pass after a clean finish, by how many clean finishes in a row; a finish with a miss starts again at the first. */
export const LESSON_LADDER = [3, 10, 30, 90] as const;

export type LessonMark = 'new' | 'started' | 'due' | 'done';

export interface LessonProgress {
  mark: LessonMark;
  /** Times its last step was reached. */
  finished: number;
  /** When it was last opened, ms. */
  lastOpened?: number;
  /** When it was last finished, ms. */
  lastDone?: number;
  /** When it is due again, ms: set once finished. */
  dueAt?: number;
  /** The "your move" steps missed on the first try in the last finish. */
  lastMisses?: number;
  /** Each "your move" step's latest answer, by step index: right the first try or not. */
  answers: Map<number, boolean>;
}

/** A lesson's progress from its events (in replay order) at `now`; without the `ladder` (an idea lesson) it is never due again. */
export function lessonProgress(events: readonly DeviceEvent[], now: number, ladder = true): LessonProgress {
  let started = false;
  let lastOpened: number | undefined;
  let finished = 0;
  let streak = 0;
  let lastDone: number | undefined;
  let lastMisses: number | undefined;
  const answers = new Map<number, boolean>();
  for (const { event, t } of events) {
    if (event?.k !== 'lesson') continue;
    if (event.a === 'start') {
      started = true;
      lastOpened = t;
    } else if (event.a === 'move' && event.s !== undefined && event.ok !== undefined) answers.set(event.s, event.ok);
    else if (event.a === 'done') {
      started = true;
      finished++;
      lastDone = t;
      lastMisses = event.m ?? 0;
      streak = lastMisses ? 0 : streak + 1;
    }
  }
  const out: LessonProgress = { mark: 'new', finished, answers };
  if (!started) return out;
  out.mark = 'started';
  if (lastOpened !== undefined) out.lastOpened = lastOpened;
  if (lastDone === undefined) return out;
  const days = streak === 0 ? LESSON_LADDER[0] : LESSON_LADDER[Math.min(streak, LESSON_LADDER.length) - 1]!;
  out.lastDone = lastDone;
  out.lastMisses = lastMisses ?? 0;
  if (!ladder) {
    out.mark = 'done';
    return out;
  }
  out.dueAt = lastDone + days * DAY_MS;
  out.mark = now >= out.dueAt ? 'due' : 'done';
  return out;
}

/** Whole days until `at`, rounded up (0 when it has come). */
export const daysUntil = (at: number, now: number): number => Math.max(0, Math.ceil((at - now) / DAY_MS));

/**
 * The lessons that teach a move he missed since `since` (ms): those with a "your move" step whose right move's
 * repertoire card (`r|<position key>|<uci>`) has a review graded Again since then. Shown where he trains, at a
 * session's end. `keyOf` gives a FEN's position key.
 */
export function lessonsForMisses(lessons: readonly Lesson[], eventsOf: (card: string) => readonly DeviceEvent[], since: number, keyOf: (fen: string) => string): Lesson[] {
  return lessons.filter((l) =>
    l.steps.some((s) => {
      if (!s.ask) return false;
      const card = `r|${keyOf(s.shown)}|${s.ask.moves[0]!.uci}`;
      return eventsOf(card).some((e) => e.t >= since && e.event?.k === 'review' && e.event.g === 1);
    }),
  );
}

/** A lesson's mark in words, as the lists show it. */
export function markWords(p: LessonProgress, now: number): string {
  switch (p.mark) {
    case 'new':
      return 'new';
    case 'started':
      return 'started';
    case 'due':
      return 'due again';
    case 'done': {
      if (p.dueAt === undefined) return 'done';
      const d = daysUntil(p.dueAt, now);
      return `done · again in ${d} day${d === 1 ? '' : 's'}`;
    }
  }
}

/** Lessons whose anchors include a position of `positions` (a checklist line's lines, a chapter's), in the order given. */
export function lessonsAt(lessons: readonly Lesson[], positions: ReadonlySet<string>): Lesson[] {
  return lessons.filter((l) => l.anchors.some((a) => positions.has(a)));
}

/** A study's lessons in the order the lists show them: the newest first, then by title. */
export function lessonOrder(lessons: readonly Lesson[]): Lesson[] {
  return [...lessons].sort((a, b) => (a.created < b.created ? 1 : a.created > b.created ? -1 : 0) || a.title.localeCompare(b.title) || (a.id < b.id ? -1 : 1));
}

/**
 * The lessons that want him now, across studies: those made from his misses (`missed`: they teach a move he has
 * missed) that are new, and those due again. The other new ones are `later`: idea lessons (§5.311), and lessons of
 * a chapter he hasn't trained yet. They are learned line by line, so the home doesn't name them (§5.320); nor a
 * lesson across chapters (§5.327), whose place is the study's list.
 */
export function lessonsWaiting(lessons: readonly Lesson[], progressOf: (l: Lesson) => LessonProgress, missed: ReadonlySet<Lesson>): { fresh: Lesson[]; due: Lesson[]; later: Lesson[] } {
  const fresh: Lesson[] = [];
  const due: Lesson[] = [];
  const later: Lesson[] = [];
  for (const l of lessonOrder(lessons)) {
    const mark = progressOf(l).mark;
    if (mark === 'new') (!isIdeaLesson(l) && !l.general && missed.has(l) ? fresh : later).push(l);
    else if (mark === 'due') due.push(l);
  }
  return { fresh, due, later };
}
