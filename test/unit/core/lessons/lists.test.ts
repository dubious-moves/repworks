// The lesson lists by chapter and the home's next line with lessons (PLAN.md §5.320), and the lessons across chapters:
// in a part of their own, on no branch (§5.327).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLesson, type Lesson } from '../../../../src/core/lessons/lesson.ts';
import { branchLessons, lessonParts, nextLessonLine } from '../../../../src/core/lessons/lists.ts';
import { lessonProgress, type LessonProgress } from '../../../../src/core/lessons/progress.ts';
import { formatEvent, parseLog, type KnownEvent } from '../../../../src/core/progress/events.ts';
import { toDeviceEvents } from '../../../../src/core/progress/replay.ts';
import { LESSON_SID, lessonText } from '../../../support/lessonFixture.ts';

const make = (id: string, chapter: string, over: Record<string, unknown> = {}): Lesson => {
  const r = parseLesson(lessonText({ id, chapter, ...over }));
  if (!r.ok) throw new Error(r.errors.join('; '));
  return r.value;
};
const A = 'Ch1Jobav';
const B = 'Ch2Other';
const C = 'Ch3Third';
const key = (cid: string) => `${LESSON_SID}/${cid}`;
const T0 = Date.parse('2026-12-20T09:00:00.000Z');
/** Progress by lesson id: a mark, and when it was opened last. */
const progress = (marks: Record<string, [LessonProgress['mark'], number?]>) => (l: Lesson): LessonProgress => {
  const [mark, at] = marks[l.id] ?? ['new'];
  return { mark, finished: 0, answers: new Map(), ...(at !== undefined ? { lastOpened: at } : {}) };
};

test('by chapter: the study’s order, not the lessons’; counted; the part of the lesson opened last open', () => {
  const [c1, a1, b1, a2, b2] = [make('c1', C), make('a1', A), make('b1', B), make('a2', A), make('b2', B)];
  const parts = lessonParts([c1, a1, b1, a2, b2], [key(A), key(B), key(C)], progress({ a1: ['done', 5], a2: ['done', 9], b1: ['due', 12], b2: ['new'], c1: ['started', 7] }));
  assert.deepEqual(
    parts.map((p) => [p.chapter, p.lessons.map((l) => l.id), p.fresh, p.due, p.done, p.open]),
    [
      [key(A), ['a1', 'a2'], 0, 0, true, false],
      [key(B), ['b1', 'b2'], 1, 1, false, true],
      [key(C), ['c1'], 0, 0, false, false],
    ],
  );
});

test('none opened yet: the first part open; a chapter without lessons takes no room; one gone from the study last', () => {
  const parts = lessonParts([make('x', 'GoneChap'), make('y', 'GoneToo1'), make('b1', B)], [key(A), key(B)], progress({}));
  assert.deepEqual(parts.map((p) => [p.chapter, p.lessons.length, p.open]), [[key(B), 1, true], [undefined, 2, false]]);
  assert.deepEqual(lessonParts([], [key(A)], progress({})), []);
});

test('across chapters: a part of its own, first, whatever its chapter; no branch has it', () => {
  const [a1, all, b1, moves] = [make('a1', A), make('all', A, { general: true }), make('b1', B), make('moves', 'GoneChap', { general: true })];
  const parts = lessonParts([a1, all, b1, moves], [key(A), key(B)], progress({ all: ['done', 3], b1: ['started', 5] }));
  assert.deepEqual(parts.map((p) => [p.general, p.chapter, p.lessons.map((l) => l.id), p.fresh, p.open]), [
    [true, undefined, ['all', 'moves'], 1, false],
    [undefined, key(A), ['a1'], 1, false],
    [undefined, key(B), ['b1'], 0, true],
  ]);
  // Opened last, or nothing opened yet: its part is the open one.
  assert.deepEqual(lessonParts([a1, all], [key(A)], progress({ a1: ['done', 3], all: ['done', 8] })).map((p) => p.open), [true, false]);
  assert.deepEqual(lessonParts([a1, all], [key(A)], progress({})).map((p) => p.open), [true, false]);
  assert.deepEqual(branchLessons([a1, all, b1, moves]).map((l) => l.id), ['a1', 'b1']);
});

test('opened last: the latest start, whatever was answered or finished after it', () => {
  const event = (n: number, t: number, more: object) => formatEvent({ v: 1, n, t: new Date(t).toISOString(), k: 'lesson', card: `n|${LESSON_SID}|a1`, ...more } as KnownEvent);
  const log = [event(1, T0, { a: 'start' }), event(2, T0 + 1000, { a: 'done', m: 0 }), event(3, T0 + 5000, { a: 'start' }), event(4, T0 + 6000, { a: 'move', s: 3, ok: true })];
  assert.equal(lessonProgress(toDeviceEvents('Dev1Test', parseLog(log.join('\n')).lines), T0 + 9000).lastOpened, T0 + 5000);
  assert.equal(lessonProgress([], T0).lastOpened, undefined);
});

test('the home’s line: the first not finished with a lesson waiting, its waiting ones alone', () => {
  const [seen, one, two, other] = [make('seen', A), make('one', A), make('two', A), make('other', B)];
  const lines = [
    { id: 'won', finished: true, lessons: [one] },
    { id: 'watched', finished: false, lessons: [seen] },
    { id: 'next', finished: false, lessons: [seen, one, two] },
    { id: 'later', finished: false, lessons: [two] },
  ];
  let asked = 0;
  const run = (waiting: Lesson[]) =>
    nextLessonLine(lines, (l) => l.finished, (l) => (asked++, l.lessons), new Set(waiting));
  const got = run([one, two, other]);
  assert.deepEqual([got?.line.id, got?.lessons.map((l) => l.id)], ['next', ['one', 'two']]);
  // Lines past it aren't looked at (each costs a walk of the study).
  assert.equal(asked, 2);
  // Lessons on no line of the checklist, or on a finished one alone, are not his next.
  assert.equal(run([other]), undefined);
  assert.equal(nextLessonLine([lines[0]!], (l) => l.finished, (l) => l.lessons, new Set([one])), undefined);
  asked = 0;
  assert.equal(run([]), undefined);
  assert.equal(asked, 0);
});
