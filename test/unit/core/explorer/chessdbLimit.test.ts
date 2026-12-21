// ChessDB's rate limit (PLAN.md §5.234): a refusal, HTTP 429 or `{"status":"rate limit exceeded"}` at
// HTTP 200, is never cached or read as an answer; the lane pauses longer with each refusal, the
// request is asked again a bounded number of times and then fails, saying so.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CDB_LIMIT_RETRIES, CDB_PAUSE_MAX_MS, CDB_PAUSE_MS, chessdbRateLimited, createMemoryCache, createProviders, type Http, type HttpResponse, type ProviderStats } from '../../../../src/core/explorer/providers.ts';
import { fenKey, type PeError } from '../../../../src/core/explorer/search.ts';

const FEN = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const OK = { status: 'ok', moves: [{ uci: 'e7e5', san: 'e5', score: -30 }] };
const LIMIT = { status: 'rate limit exceeded' };

function res(body: unknown, status = 200): HttpResponse {
  return { status, ok: status >= 200 && status < 300, json: () => Promise.resolve(body) };
}

/** Providers over a fake clock and a script of ChessDB's answers (one a request; the last repeats). */
function setup(answers: HttpResponse[], cache = createMemoryCache(() => 0)) {
  const clock = { t: 0 };
  const sent: number[] = [];
  const stats: ProviderStats = {};
  const http: Http = (() => {
    sent.push(clock.t);
    return Promise.resolve(answers[Math.min(sent.length - 1, answers.length - 1)]!);
  }) as Http;
  const p = createProviders({ http, cache, getToken: () => Promise.resolve(''), now: () => clock.t, sleep: (ms) => ((clock.t += ms), Promise.resolve()), stats });
  return { p, sent, stats, clock, cache };
}

test('chessdbRateLimited: HTTP 429, or a status that says so; a real status is not', () => {
  assert.equal(chessdbRateLimited(429, null), true);
  assert.equal(chessdbRateLimited(200, { status: 'rate limit exceeded' }), true);
  assert.equal(chessdbRateLimited(200, { status: 'Rate-limit' }), true);
  assert.equal(chessdbRateLimited(200, { status: 'too many requests' }), true);
  for (const st of ['ok', 'unknown', 'invalid board', 'checkmate', 'stalemate', undefined]) assert.equal(chessdbRateLimited(200, { status: st }), false, String(st));
});

test('a refusal in the body is not cached: the lane pauses and the lookup is asked again', async () => {
  const s = setup([res(LIMIT), res(OK)]);
  const v = await s.p.chessdb(FEN);
  assert.equal(v.status, 'ok');
  assert.equal(v.moves?.length, 1);
  assert.equal(s.sent.length, 2);
  assert.ok(s.sent[1]! - s.sent[0]! >= CDB_PAUSE_MS, `asked again after ${s.sent[1]! - s.sent[0]!} ms`);
  assert.equal(s.stats.chessdbLimited, 1);
  assert.equal(s.stats.chessdbRequests, 2);
  const kept = (await s.cache.get('chessdb', fenKey(FEN), Infinity)) as { status: string };
  assert.equal(kept.status, 'ok');
});

test('the pause doubles with each refusal, up to its cap, and an answer resets it', async () => {
  const s = setup([res(LIMIT), res(LIMIT), res(LIMIT), res(LIMIT), res(LIMIT), res(OK)]);
  await s.p.chessdb(FEN);
  const gaps = s.sent.slice(1).map((x, i) => x - s.sent[i]!);
  assert.deepEqual(gaps, [1, 2, 4, 8, 8].map((k) => Math.min(CDB_PAUSE_MAX_MS, k * CDB_PAUSE_MS)));
  // After an answer, a new refusal pauses CDB_PAUSE_MS again.
  const s2 = setup([res(LIMIT), res(LIMIT), res(OK), res(LIMIT), res(OK)]);
  await s2.p.chessdb(FEN);
  await s2.p.chessdb(FEN.replace('4P3', '3P4'));
  const g2 = s2.sent.slice(1).map((x, i) => x - s2.sent[i]!);
  assert.deepEqual(g2, [CDB_PAUSE_MS, 2 * CDB_PAUSE_MS, 0, CDB_PAUSE_MS]);
});

test('HTTP 429 is the same refusal: asked again, counted under both names', async () => {
  const s = setup([res(null, 429), res(OK)]);
  const v = await s.p.chessdb(FEN);
  assert.equal(v.status, 'ok');
  assert.equal(s.stats.chessdb429, 1);
  assert.equal(s.stats.chessdbLimited, 1);
});

test('after CDB_LIMIT_RETRIES refusals more the lookup fails, rateLimited, and nothing is cached', async () => {
  const s = setup([res(LIMIT)]);
  const e = (await s.p.chessdb(FEN).then(
    () => undefined,
    (x: unknown) => x,
  )) as PeError;
  assert.ok(e, 'rejected');
  assert.equal(e.rateLimited, true);
  assert.match(e.message, /ChessDB refused 6 times in a row for its rate limit/);
  assert.equal(s.sent.length, CDB_LIMIT_RETRIES + 1);
  assert.equal(s.stats.chessdbGaveUp, 1);
  assert.equal(await s.cache.get('chessdb', fenKey(FEN), Infinity), undefined);
});

test('requests refused together count one pause, not one each', async () => {
  const s = setup([res(LIMIT), res(LIMIT), res(LIMIT), res(OK)]);
  const fens = ['4P3', '3P4', '2P5'].map((x) => FEN.replace('4P3', x));
  await Promise.all(fens.map((f) => s.p.chessdb(f)));
  // The three went out at once and were refused by one limit: the next requests wait CDB_PAUSE_MS, not 4x it.
  assert.equal(s.sent.slice(0, 3).every((x) => x === 0), true);
  assert.equal(s.sent[3], CDB_PAUSE_MS);
});

test('a refusal already in a cache (written before) is skipped, counted, and asked again', async () => {
  const cache = createMemoryCache(() => 0);
  await cache.put('chessdb', fenKey(FEN), { status: 'rate limit exceeded', moves: [], t: 0 });
  const s = setup([res(OK)], cache);
  const v = await s.p.chessdb(FEN);
  assert.equal(v.status, 'ok');
  assert.equal(s.sent.length, 1);
  assert.equal(s.stats.chessdbLimitedCached, 1);
});

test('a refused request for analysis is not recorded as asked; the next waits out a pause of its own (skipped, not sent)', async () => {
  const s = setup([res(LIMIT), res({ status: 'ok' })]);
  await assert.rejects(s.p.analyse(FEN));
  assert.equal(await s.p.analyse(FEN), false, 'inside the analysis pause: not sent');
  assert.equal(s.stats.chessdbAnalyseSkipped, 1);
  s.clock.t += CDB_PAUSE_MS;
  assert.equal(await s.p.analyse(FEN), true);
  assert.equal(s.sent.length, 2);
  assert.equal(s.stats.chessdbAnalyseLimited, 1);
  assert.equal(s.stats.chessdbLimited, undefined, 'counted apart from the lookups\' refusals');
});

test('a refused analysis request never pauses the lookups (PLAN.md §5.307: 750 refusals in one grow run)', async () => {
  const s = setup([res(LIMIT), res(OK)]);
  await assert.rejects(s.p.analyse(FEN));
  const v = await s.p.chessdb(FEN.replace('4P3', '3P4'));
  assert.equal(v.status, 'ok');
  assert.equal(s.sent[1], s.sent[0], 'the lookup went out at once');
});
