// The order to watch a checklist line's lessons in (PLAN.md §5.329): the file, which order a line takes, its
// lessons in it, and the next one at a lesson's end.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLesson, type Lesson } from '../../../../src/core/lessons/lesson.ts';
import { inOrder, nextOnLine, orderAlong, parseLessonOrder, positionsAlong, type LineOrder } from '../../../../src/core/lessons/order.ts';
import { LESSON_SID, lessonText } from '../../../support/lessonFixture.ts';

const make = (id: string): Lesson => {
  const r = parseLesson(lessonText({ id }));
  if (!r.ok) throw new Error(r.errors.join('; '));
  return r.value;
};
const read = (lines: unknown): LineOrder[] => {
  const r = parseLessonOrder(JSON.stringify({ format: 1, lines }));
  assert.ok(r.ok && !r.value.problems.length);
  return r.value.lines;
};
const JOBAVA = ['b1c3', 'd7d5', 'd2d4', 'g8f6', 'c1f4'];

test('the file: entries that can’t be read left out and named; a file of another format refused', () => {
  const r = parseLessonOrder(
    JSON.stringify({
      format: 1,
      lines: [{ line: '1. Nc3 d5 2. d4', lessons: ['a', 'b'] }, { line: '1. Nc3 Nc3', lessons: ['a'] }, { line: '1. d4 d5 2. Nc3', lessons: ['c'] }, { line: '1. Nc3', lessons: ['a', 'a'] }, { line: '1. e4', lessons: [] }, 7],
    }),
  );
  assert.ok(r.ok);
  assert.deepEqual(r.value.lines.map((l) => [l.line, l.lessons]), [['1. Nc3 d5 2. d4', ['a', 'b']]]);
  assert.deepEqual(r.value.problems, [
    'lines[1]: line must be moves from the start, each legal',
    'lines[2]: the same position as an earlier entry',
    'lines[3]: a lesson is named twice',
    'lines[4]: lessons must be a list of lesson ids',
    'lines[5]: not an object',
  ]);
  assert.equal(parseLessonOrder('{ "format": 2, "lines": [] }').ok, false);
  assert.equal(parseLessonOrder('[').ok, false);
});

test('a line’s order: the furthest position along it that has one, by any move order; none before it', () => {
  const lines = read([
    { line: '1. Nc3 d5 2. d4 Nf6 3. Bf4', lessons: ['wide'] },
    { line: '1. d4 Nf6 2. Nc3 d5 3. Bf4 e6', lessons: ['e6'] },
  ]);
  const of = (line: string[]) => orderAlong(lines, positionsAlong(line))?.lessons[0];
  assert.equal(of(JOBAVA), 'wide');
  assert.equal(of([...JOBAVA, 'c8f5']), 'wide');
  assert.equal(of([...JOBAVA, 'e7e6', 'e2e3']), 'e6');
  assert.equal(of(['b1c3', 'd7d5']), undefined);
});

test('the lessons in it, the ones it doesn’t name after, as they stood; the next one not done, never back up or past the last', () => {
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(make) as [Lesson, Lesson, Lesson, Lesson];
  const other = { ...make('b'), study: 'OtherStu' };
  const [order] = read([{ line: '1. Nc3', lessons: ['d', 'gone', 'b'] }]);
  const list = inOrder([a, other, b, c, d], LESSON_SID, order);
  assert.deepEqual(list.map((l) => `${l.study === LESSON_SID ? '' : 'other '}${l.id}`), ['d', 'b', 'a', 'other b', 'c']);
  assert.deepEqual(inOrder([a, b], LESSON_SID, undefined), [a, b]);
  const done = new Set<Lesson>([b]);
  const next = (l: Lesson) => nextOnLine(list, l, (x) => done.has(x));
  assert.equal(next(d), a);
  assert.equal(next(a), other);
  assert.equal(next(c), undefined);
  assert.equal(nextOnLine([a, b], c, () => false), undefined);
});
