// The faults the first live run of `audit.ts grow` found on the owner's PC (the batch h4-plan-2026-12-16, its report's
// section 6; PLAN.md §5.289), each with the case that showed it. The positions are the batch's own (his 1. Nc3
// repertoire, which may be quoted here: DECISIONS.md, 2026-11-28), the numbers its calls.json's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reusablePool, type Engines } from '../../../scripts/audit/engine.ts';

test('a pool quit between a command\'s steps is made again when a later step asks, its counts kept (the sf19 pool grow quit after its first loop)', async () => {
  let made = 0;
  const fake = (): Engines => {
    made++;
    let quit = false;
    let searched = 0;
    return {
      name: () => Promise.resolve('fake'),
      search: () => {
        if (quit) return Promise.reject(new Error('the sf19 engines were quit: no more searches'));
        searched++;
        return Promise.resolve([]);
      },
      counts: () => ({ cached: 1, searched }),
      quit: () => {
        quit = true;
      },
    };
  };
  const pool = reusablePool(fake);
  assert.equal(made, 0, 'made when first asked');
  await pool.get().search({ fen: 'x', nodes: 1 });
  pool.quit();
  await pool.get().search({ fen: 'x', nodes: 1 });
  await pool.get().search({ fen: 'x', nodes: 1 });
  assert.equal(made, 2);
  assert.deepEqual(pool.counts(), { cached: 2, searched: 3 }, 'over both pools');
  pool.quit();
  pool.quit();
  assert.deepEqual(pool.counts(), { cached: 2, searched: 3 });
});
