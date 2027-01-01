// The training data read while a sync ends (PLAN.md §5.341): the events it sends move from the
// device's log into its progress file between the two reads, and count once all the same.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardStates } from '../../../src/app/overview.ts';
import { loadTraining } from '../../../src/app/train.ts';
import type { IdbStore } from '../../../src/platform/idbStore.ts';

const CARD = 'r|rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -|e2e4';
const RAW = `{"v":1,"n":1,"t":"2026-12-01T10:00:00.000Z","k":"review","card":"${CARD}","g":1}`;

/** A store whose one event is pushed right after the first read of the log or the files. */
function pushedBetween(): IdbStore {
  let sent = false;
  const then = <T>(value: T): Promise<T> => {
    sent = true;
    return Promise.resolve(value);
  };
  return {
    device: () => Promise.resolve({ id: 'DeskTest', name: 'desktop', created: '2026-12-01T00:00:00.000Z' }),
    unsentEvents: () => then(sent ? [] : [{ n: 1, t: '2026-12-01T10:00:00.000Z', raw: RAW }]),
    read: () => then(new Map(sent ? [['progress/DeskTest/2026-12-01.jsonl', `${RAW}\n`]] : [])),
  } as unknown as IdbStore;
}

test('an event sent while the training data is read is in it once', async () => {
  const data = await loadTraining(pushedBetween());
  assert.equal(data.eventsOf(CARD).length, 1);
  assert.equal(data.states.get(CARD)?.reviews, 1);
});

test('the same for the debug page’s card states', async () => {
  assert.deepEqual((await cardStates(pushedBetween())).map((s) => [s.card, s.reviews]), [[CARD, 1]]);
});
