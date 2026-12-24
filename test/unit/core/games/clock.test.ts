// The user's clock in a practice game (PLAN.md §5.323): the turn's free seconds, the increment, the
// flag, short of time, the words shown, and a kept clock read back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { afterMove, clockText, freeOf, isLow, leftOf, newClock, newTurn, readClock, spend, untilFlag } from '../../../../src/core/games/clock.ts';

test('a turn’s first seconds are free, then the clock runs; a move adds the increment', () => {
  const c = newClock('15+10');
  assert.equal(leftOf(c), 900_000);
  assert.equal(leftOf(spend(c, 8_000)), 900_000);
  assert.equal(freeOf(spend(c, 5_000)), 3_000);
  assert.equal(leftOf(spend(spend(c, 5_000), 13_000)), 890_000);
  // Played within the free seconds: the whole increment is won.
  assert.deepEqual(afterMove(spend(c, 2_000)), { id: '15+10', left: 910_000, used: 0 });
  assert.deepEqual(afterMove(spend(c, 28_000)), { id: '15+10', left: 890_000, used: 0 });
  // A clock set back never gives time.
  assert.deepEqual(spend(c, -50), c);
});

test('the flag falls when the free seconds and the time are gone', () => {
  const c = spend(newClock('5+5'), 100_000);
  assert.equal(untilFlag(c), 203_000);
  assert.equal(untilFlag(spend(c, 203_000)), 0);
  assert.equal(leftOf(spend(c, 999_000)), 0);
});

test('a move taken back: the time it took stays taken, the free seconds given again', () => {
  assert.deepEqual(newTurn(spend(newClock('5+5'), 13_000)), { id: '5+5', left: 290_000, used: 0 });
});

test('short of time from an eighth of the start, a minute at most', () => {
  assert.equal(isLow({ id: '15+10', left: 60_001, used: 0 }), false);
  assert.equal(isLow({ id: '15+10', left: 60_000, used: 0 }), true);
  assert.equal(isLow({ id: '5+5', left: 37_501, used: 0 }), false);
  assert.equal(isLow({ id: '5+5', left: 37_500, used: 0 }), true);
});

test('the clock’s words', () => {
  assert.deepEqual([910_000, 847_900, 60_000, 10_000, 9_999, 940, 0].map(clockText), ['15:10', '14:07', '1:00', '0:10', '0:09.9', '0:00.9', '0:00.0']);
});

test('a kept clock read back, or none', () => {
  const c = { id: '5+5', left: 1234, used: 10 };
  assert.deepEqual(readClock({ ...c, more: 1 }), c);
  for (const v of [undefined, null, 5, {}, { ...c, id: '3+0' }, { ...c, id: 'toString' }, { ...c, left: null }, { ...c, used: -1 }]) assert.equal(readClock(v), undefined);
});
