// The home's studies by recency (PLAN.md §5.252).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byRecency, OPENED_KEPT, readOpened, stampOpened } from '../../../../src/core/study/recency.ts';

const rows = [
  { id: 'a', name: 'Alpha' },
  { id: 'b', name: 'Bravo' },
  { id: 'c', name: 'Charlie' },
  { id: 'd', name: 'Delta' },
];

test('the study opened last comes first, those never opened after, by name', () => {
  const order = byRecency(rows, { c: 100, a: 300 }).map((r) => r.id);
  assert.deepEqual(order, ['a', 'c', 'b', 'd']);
});

test('nothing opened yet is the order by name', () => {
  assert.deepEqual(
    byRecency([...rows].reverse(), {}).map((r) => r.id),
    ['a', 'b', 'c', 'd'],
  );
});

test('the rows given are left as they were', () => {
  const given = [...rows];
  byRecency(given, { d: 1 });
  assert.deepEqual(given, rows);
});

test('opening a study moves it to the top', () => {
  let opened = stampOpened({}, ['a'], 10);
  opened = stampOpened(opened, ['b'], 20);
  assert.deepEqual(byRecency(rows, opened).map((r) => r.id).slice(0, 2), ['b', 'a']);
  opened = stampOpened(opened, ['a'], 30);
  assert.deepEqual(byRecency(rows, opened).map((r) => r.id).slice(0, 2), ['a', 'b']);
});

test('a study ID that is a property of every object is read as any other', () => {
  const odd = [{ id: 'constructor', name: 'Z' }, { id: 'x', name: 'A' }];
  assert.deepEqual(byRecency(odd, {}).map((r) => r.id), ['x', 'constructor']);
  assert.deepEqual(byRecency(odd, readOpened('{"constructor":5}')).map((r) => r.id), ['constructor', 'x']);
});

test('the stored record: anything unreadable is empty, bad entries left out', () => {
  assert.deepEqual(readOpened(null), {});
  assert.deepEqual(readOpened('not json'), {});
  assert.deepEqual(readOpened('[1,2]'), {});
  assert.deepEqual(readOpened('{"a":5,"b":"x","c":null}'), { a: 5 });
});

test('only the latest studies are remembered', () => {
  let opened: Record<string, number> = {};
  for (let i = 0; i < OPENED_KEPT + 5; i++) opened = stampOpened(opened, [`s${i}`], i);
  assert.equal(Object.keys(opened).length, OPENED_KEPT);
  assert.equal(opened.s0, undefined);
  assert.equal(opened[`s${OPENED_KEPT + 4}`], OPENED_KEPT + 4);
});
