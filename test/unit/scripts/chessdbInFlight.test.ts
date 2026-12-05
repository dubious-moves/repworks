// ChessDB lookups in flight for a script, from REPWORKS_CHESSDB_IN_FLIGHT (PLAN.md §5.253): two processes
// that ask ChessDB side by side split the default three between them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CDB_IN_FLIGHT, cdbLaneWidth, createMemoryCache, createProviders } from '../../../src/core/explorer/providers.ts';
import { chessdbInFlightFromEnv } from '../../../scripts/practical-lib.ts';

test('REPWORKS_CHESSDB_IN_FLIGHT: 1 to 3, unset for the default, anything else refused', () => {
  assert.equal(chessdbInFlightFromEnv({}), undefined);
  assert.equal(chessdbInFlightFromEnv({ REPWORKS_CHESSDB_IN_FLIGHT: '' }), undefined);
  assert.equal(chessdbInFlightFromEnv({ REPWORKS_CHESSDB_IN_FLIGHT: '1' }), 1);
  assert.equal(chessdbInFlightFromEnv({ REPWORKS_CHESSDB_IN_FLIGHT: '3' }), 3);
  for (const bad of ['0', '4', '1.5', 'two']) assert.throws(() => chessdbInFlightFromEnv({ REPWORKS_CHESSDB_IN_FLIGHT: bad }), /must be 1, 2 or 3/);
  assert.equal(cdbLaneWidth(undefined), CDB_IN_FLIGHT);
  assert.equal(cdbLaneWidth(2), 2);
  assert.equal(cdbLaneWidth(9), CDB_IN_FLIGHT);
  assert.equal(cdbLaneWidth(0), CDB_IN_FLIGHT);
});

test('the ChessDB lane holds the given number of lookups in flight, no more', async () => {
  let open = 0;
  let most = 0;
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  const http = async () => {
    open++;
    most = Math.max(most, open);
    await held;
    open--;
    return { ok: true, status: 200, headers: new Map(), json: async () => ({ status: 'ok', moves: [] }) };
  };
  let t = 0;
  const now = () => t;
  const providers = createProviders({
    http: http as never,
    cache: createMemoryCache(now),
    getToken: async () => '',
    now,
    sleep: async (ms: number) => void (t += ms),
    cdbInFlight: 1,
  });
  const fens = ['8/8/8/8/8/8/8/K6k w - - 0 1', '8/8/8/8/8/8/8/K5k1 w - - 0 1', '8/8/8/8/8/8/8/K4k2 w - - 0 1'];
  const looks = fens.map((f) => providers.chessdb(f));
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(most, 1);
  release();
  await Promise.all(looks);
  assert.equal(most, 1);
});
