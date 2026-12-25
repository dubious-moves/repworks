// When the Practical rounds stop on the request budget, and what they say while they run (PLAN.md §5.318).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { depthLine, waitText } from '../../../../src/core/explorer/details.ts';
import { createProviders, createMemoryCache } from '../../../../src/core/explorer/providers.ts';
import { createRootSearch, type Budget, type RoundProgress } from '../../../../src/core/explorer/rounds.ts';
import type { RowResult, SearchProvider } from '../../../../src/core/explorer/search.ts';

const SANS = ['a', 'b', 'c', 'd'];

/**
 * Every opponent position has four replies of a quarter each, every position of mine one move: depth 1
 * asks 1 position a row, depth 3 four more, depth 5 sixteen more. A position in `cached` costs nothing.
 */
async function run(budget: Budget, cached: Set<string>, rows = ['R', 'S']) {
  const pubs: (RowResult & { san: string })[] = [];
  const asked: number[] = []; // the depth of each request made
  const seen: RoundProgress[] = [];
  let hard: number | undefined;
  const turn = (fen: string) => (fen.split(' ')[1] === 'w' ? 'b' : 'w');
  const search = createRootSearch({
    rootFen: 'root w - -',
    budget,
    opts: { reachFloor: 0 },
    makeProvider: (_san, isAborted, counts): SearchProvider => ({
      explorer(fen, info) {
        if (isAborted()) return Promise.reject(Object.assign(new Error('cancelled'), { cancelled: true }));
        if (cached.has(fen)) counts.hits = (counts.hits ?? 0) + 1;
        else {
          counts.misses = (counts.misses ?? 0) + 1;
          budget.spent++;
          asked.push(info.plies);
          cached.add(fen);
        }
        counts.onCount?.();
        hard = budget.hard;
        const p = search.progress();
        if (p) seen.push(p);
        return Promise.resolve({ total: 4000, moves: SANS.map((san) => ({ san, uci: san, games: 1000, white: 500, draws: 0, black: 500 })) });
      },
      chessdb: (fen) => Promise.resolve({ status: 'ok', moves: (fen.split(' ')[1] === 'b' ? SANS : ['m']).map((san) => ({ san, uci: san, score: 0 })) }),
      child: (fen, san) => `${fen.split(' ')[0]}/${san} ${turn(fen)} - -`,
    }),
    onResult: (san, r) => pubs.push({ ...r, san }),
    onError: (_san, e) => assert.fail(String(e)),
  });
  search.add(rows);
  await search.done();
  const finals = pubs.filter((p) => p.final).map((p) => [p.san, p.depth, p.stopped]);
  return { finals, needs: pubs.at(-1)?.needs, asked, seen, hard, after: search.progress() };
}

test('a round the budget can’t pay for isn’t started: cold, the calls it adds are counted', async () => {
  const budget: Budget = { limit: 40, spent: 0 };
  const r = await run(budget, new Set());
  assert.deepEqual(r.finals, [['R', 3, 'budget'], ['S', 3, 'budget']]);
  assert.equal(r.asked.length, 10); // 2 + 8: depth 5's 32 would make 42
  assert.equal(r.needs, 32);
  assert.equal(budget.hard, undefined);
});

test('a revisit whose next depth isn’t cached stops after a few requests, not when the budget is gone', async () => {
  const cached = new Set<string>();
  await run({ limit: 40, spent: 0 }, cached);
  const r = await run({ limit: 20, spent: 0 }, cached);
  assert.deepEqual(r.finals, [['R', 3, 'budget'], ['S', 3, 'budget']]);
  assert.equal(r.needs, 32);
  assert.ok(r.asked.length < 10, `${r.asked.length} requests for a round given up`);
});

test('a revisit whose next depth fits goes on, and one with everything cached does whatever the budget', async () => {
  const cached = new Set<string>();
  await run({ limit: 40, spent: 0 }, cached);
  const r = await run({ limit: 40, spent: 0 }, cached);
  assert.deepEqual(r.finals, [['R', 5, 'maxPly'], ['S', 5, 'maxPly']]);
  assert.equal(r.asked.length, 32);
  const again = await run({ limit: 8, spent: 0 }, cached);
  assert.deepEqual(again.finals, [['R', 5, 'maxPly'], ['S', 5, 'maxPly']]);
  assert.equal(again.asked.length, 0);
});

test('a round under way says its depth and what it expects to ask; stopped, nothing', async () => {
  const cached = new Set<string>();
  await run({ limit: 40, spent: 0 }, cached);
  const r = await run({ limit: 40, spent: 0 }, cached);
  assert.deepEqual(r.seen.at(-1), { depth: 5, asked: 32, expected: 32 });
  assert.ok(r.seen.filter((p) => p.depth === 5 && p.asked > 0).every((p) => p.expected === 32));
  assert.equal(r.after, null);
  assert.equal(r.hard, 60); // a round under way may run past the budget to its end
});

test('the budget refuses from `hard` while a round runs, from `limit` otherwise', async () => {
  const p = createProviders({
    http: () => Promise.resolve({ status: 200, ok: true, json: () => Promise.resolve({ moves: [] }) }),
    cache: createMemoryCache(() => 0),
    getToken: () => Promise.resolve('tok'),
    now: () => 0,
    sleep: () => Promise.resolve(),
  });
  const budget: Budget = { limit: 1, spent: 1, hard: 2 };
  const ask = (n: number) => p.explorer(`p${n} w - -`, {}, undefined, { budget });
  await ask(1);
  await assert.rejects(ask(2), { budget: true });
  delete budget.hard;
  budget.spent = 1;
  await assert.rejects(ask(3), { budget: true });
});

test('a stop on the budget says what the next depth takes', () => {
  const r: RowResult = { state: 'value', depth: 3, positions: 7, final: true, stopped: 'budget' };
  assert.equal(depthLine({ ...r, needs: 48 }), 'Depth 3 · 7 positions searched · stopped: depth 5 takes about 48 more Lichess requests (about 3 min), over this position’s budget (⚙)');
  assert.equal(depthLine(r), 'Depth 3 · 7 positions searched · stopped: request budget for this position used');
});

test('what the search waits for, in words', () => {
  const now = 1_000_000;
  assert.equal(waitText({ depth: 5, left: 24, until: now + 88_000 }, now), 'depth 5: about 24 Lichess requests to go, about 1.5 min');
  assert.equal(waitText({ depth: 3, left: 1, until: now + 200 }, now), 'depth 3: about 1 Lichess request to go, about 10 s');
  assert.equal(waitText({ depth: 5, left: 0, until: now }, now), 'depth 5');
  assert.equal(waitText({ depth: 5, left: 0, until: now, chessdb: 12, maia: 30, local: 0 }, now), 'depth 5: waiting for ChessDB (12), Maia (30)');
  assert.equal(waitText({ depth: 5, left: 9, until: now + 90_000, lichessPause: now + 58_000 }, now), 'depth 5: Lichess asked to slow down, on again in about 1 min');
  assert.equal(waitText({ depth: 5, left: 9, until: now, chessdbPause: now + 30_000 }, now), 'depth 5: ChessDB asked to slow down, on again in about 30 s');
  assert.equal(waitText({ depth: 5, left: 9, until: now, chessdbPause: now + 1_200 }, now), 'depth 5: ChessDB asked to slow down, on again in a moment');
  assert.equal(waitText({ depth: 5, left: 9, until: now + 30_000, chessdbPause: now - 1 }, now), 'depth 5: about 9 Lichess requests to go, about 30 s');
});

/** Requests held open until let go, with the most open at once. */
function held() {
  const open: { url: string; go: () => void }[] = [];
  let most = 0;
  const http = (url: string) =>
    new Promise<{ status: number; ok: boolean; json: () => Promise<unknown> }>((resolve) => {
      open.push({ url, go: () => resolve({ status: 200, ok: true, json: () => Promise.resolve({ moves: [] }) }) });
      most = Math.max(most, open.length);
    });
  return { open, http, most: () => most };
}
const turns = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};

test('the local explorer: four requests open at once, and those of a position left never sent', async () => {
  const h = held();
  const p = createProviders({ http: h.http, cache: createMemoryCache(() => 0), getToken: () => Promise.resolve(''), now: () => 0, sleep: () => Promise.resolve(), localExplorer: 'localhost:9337' });
  let left = false;
  const old = Array.from({ length: 10 }, (_, i) => p.explorer(`old${i} w - -`, {}, () => left).catch((e: { cancelled?: boolean }) => e));
  await turns();
  assert.equal(h.open.length, 4);
  assert.deepEqual(p.pending(), { chessdb: 0, local: 10 });
  left = true;
  assert.equal(p.pending().local, 4); // those sent already
  const next = p.explorer('next w - -', {}, () => false);
  for (const r of h.open.splice(0)) r.go();
  await turns();
  assert.deepEqual(h.open.map((r) => decodeURIComponent(r.url).includes('next w')), [true]);
  h.open[0]!.go();
  await next;
  assert.equal((await Promise.all(old)).filter((r) => (r as { cancelled?: boolean }).cancelled).length, 6);
  assert.equal(h.most(), 4);
});
