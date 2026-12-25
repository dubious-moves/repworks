// ChessDB's rate limit (PLAN.md §5.234): a refusal, HTTP 429 or `{"status":"rate limit exceeded"}` at
// HTTP 200, is never cached or read as an answer; the lane pauses longer with each refusal, the
// request is asked again a bounded number of times and then fails, saying so.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ANALYSE_PAUSE_MS, CDB_LIMIT_RETRIES, CDB_PAUSE_MAX_MS, CDB_PAUSE_MS, CDB_SLOW_GAP_MS, chessdbRateLimited, createMemoryCache, createProviders, type Http, type HttpResponse, type ProviderStats } from '../../../../src/core/explorer/providers.ts';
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
  const s = setup([...Array.from({ length: 7 }, () => res(LIMIT)), res(OK)]);
  await s.p.chessdb(FEN);
  const gaps = s.sent.slice(1).map((x, i) => x - s.sent[i]!);
  assert.deepEqual(gaps, [1, 2, 4, 8, 16, 32, 64].map((k) => Math.min(CDB_PAUSE_MAX_MS, k * CDB_PAUSE_MS)));
  // After an answer, a new refusal pauses CDB_PAUSE_MS again.
  const s2 = setup([res(LIMIT), res(LIMIT), res(OK), res(LIMIT), res(OK)]);
  await s2.p.chessdb(FEN);
  await s2.p.chessdb(FEN.replace('4P3', '3P4'));
  const g2 = s2.sent.slice(1).map((x, i) => x - s2.sent[i]!);
  assert.deepEqual(g2, [CDB_PAUSE_MS, 2 * CDB_PAUSE_MS, CDB_SLOW_GAP_MS, CDB_PAUSE_MS]);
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
  assert.match(e.message, /ChessDB refused 11 times in a row for its rate limit/);
  assert.equal(s.sent.length, CDB_LIMIT_RETRIES + 1);
  assert.equal(s.stats.chessdbGaveUp, 1);
  assert.equal(await s.cache.get('chessdb', fenKey(FEN), Infinity), undefined);
});

test('requests refused together count one pause, not one each', async () => {
  const s = setup([res(LIMIT), res(LIMIT), res(LIMIT), res(OK)]);
  const fens = ['4P3', '3P4', '2P5'].map((x) => FEN.replace('4P3', x));
  await Promise.all(fens.map((f) => s.p.chessdb(f)));
  // The three went out at once and were refused by one limit: the next requests wait CDB_PAUSE_MS, not 4x it
  // (this clock moves on with every sleep, so the first can have waited for the others' turns too).
  assert.equal(s.sent.slice(0, 3).every((x) => x === 0), true);
  assert.ok(s.sent[3]! >= CDB_PAUSE_MS && s.sent[3]! < 2 * CDB_PAUSE_MS, `at ${s.sent[3]!}`);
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
  s.clock.t += ANALYSE_PAUSE_MS;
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
  assert.ok(s.sent[1]! - s.sent[0]! <= CDB_SLOW_GAP_MS, 'the lookup waited for its turn at most');
});

/** Virtual time: sleeps end in order, once everything else has run. */
function world() {
  const w = { t: 0 };
  const due: { at: number; go: () => void }[] = [];
  const sleep = (ms: number) => new Promise<void>((go) => due.push({ at: w.t + ms, go }));
  async function run<T>(p: Promise<T>): Promise<T> {
    let done = false;
    const end = () => {
      done = true;
    };
    p.then(end, end);
    for (;;) {
      await new Promise((r) => setImmediate(r));
      if (done) return p;
      due.sort((a, b) => a.at - b.at);
      const d = due.shift()!;
      w.t = Math.max(w.t, d.at);
      d.go();
    }
  }
  return { w, sleep, run };
}

/** ChessDB as its source has it (§5.333): an address's requests counted under a key that lives a second. */
function limitedServer(v: ReturnType<typeof world>, limit: number, ms: number) {
  const key = { until: -1, n: 0 };
  const asked: { url: string; ok: boolean }[] = [];
  const http = ((url: string) =>
    v.sleep(ms).then(() => {
      if (v.w.t >= key.until) Object.assign(key, { until: v.w.t + 1000, n: 0 });
      const ok = ++key.n <= limit;
      asked.push({ url, ok });
      return res(ok ? OK : LIMIT);
    })) as Http;
  return { http, asked, provider: () => createProviders({ http, cache: createMemoryCache(() => v.w.t), getToken: () => Promise.resolve(''), now: () => v.w.t, sleep: v.sleep }) };
}
const fenN = (n: number) => `k7/8/8/8/8/8/${n % 8 || ''}P${7 - (n % 8) || ''}/K7 w - - 0 1`.replace('k7', `${(n >> 3) % 8 || ''}k${7 - ((n >> 3) % 8) || ''}`);

test('the lowest limit ChessDB’s source has (5 a second) slows 60 lookups, and does not stop them (§5.333)', async () => {
  const v = world();
  const s = limitedServer(v, 5, 100);
  const p = s.provider();
  const all = await v.run(Promise.all(Array.from({ length: 60 }, (_, i) => p.chessdb(fenN(i)))));
  assert.ok(all.every((x) => x.status === 'ok'));
  assert.ok(s.asked.filter((x) => !x.ok).length <= 3, 'refused once, then under the limit');
  assert.ok(v.w.t < 20_000, `${v.w.t} ms`);
});

test('two tabs under one limit both end, neither giving up (§5.333)', async () => {
  const v = world();
  const s = limitedServer(v, 5, 100);
  const tabs = [s.provider(), s.provider()];
  await v.run(Promise.all(tabs.flatMap((p, k) => Array.from({ length: 30 }, (_, i) => p.chessdb(fenN(i + 30 * k))))));
  assert.ok(v.w.t < 60_000, `${v.w.t} ms`);
});

test('analysis requests go after every lookup waiting (§5.333)', async () => {
  const v = world();
  const s = limitedServer(v, 1000, 100);
  const p = s.provider();
  const ana = Array.from({ length: 6 }, (_, i) => p.analyse(fenN(40 + i)));
  const look = Array.from({ length: 12 }, (_, i) => p.chessdb(fenN(i)));
  await v.run(Promise.all([...ana, ...look]));
  const kinds = s.asked.map((x) => (x.url.includes('action=queue') ? 'a' : 'l')).join('');
  assert.match(kinds.slice(3), /^l+a+$/, kinds);
});
