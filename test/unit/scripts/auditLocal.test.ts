// The owner's local index of Lichess games in place of Lichess's explorer, for the scripts
// (PLAN.md §5.232): where the choice comes from, the check that the server answers (never Lichess in
// its place), the caches kept apart, what needs ratings saying so, pass 1's results beside Practical
// with the mean, and the close-call triggers in `moves`. A stand-in server answers with recorded
// answers (test/fixtures/explorerdb/answers.json: q_extension's explorerdb serve over the first
// 124,000 games of Lichess's 2024-01 database); nothing here asks the network.
//
// Controls run on this file (2026-11-29), each undone after it failed the test named:
// - explorerSetting taking REPWORKS_EXPLORER over --explorer → "the choice";
// - localCacheKey without the index's id → "the caches kept apart";
// - lookups reading a Lichess answer for a local index (the key without its prefix) → the same test;
// - pastIndex ignoring `cut` → "a position past the index's plies";
// - the Prep= column showing "–" for a local run, as for a missing number → "Practical over a local index";
// - meanReading marking every differing reading, whatever the shift → "results beside Practical".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { filterHash, type HttpResponse } from '../../../src/core/explorer/providers.ts';
import { explorerSetting, indexOf, localCacheKey, openSource, pastIndex, plyOf, sourceKey, sourceText, NO_RATINGS } from '../../../scripts/explorer-source.ts';
import { createLookups, FILTER } from '../../../scripts/audit/lookups.ts';
import { pull, push } from '../../../scripts/audit/cachestore.ts';
import { decisionFlags } from '../../../scripts/audit/closecalls.ts';
import { candidateRead, meanRead, meanReading, moveRows, movesMarkdown, movesText, practicalRead, reading, type MoveFlag } from '../../../scripts/audit/moves.ts';
import { parseAuditState, practicalArgs } from '../../../scripts/audit/state.ts';
import { createFileCache, createRunner, DEFAULT_SETTINGS, reportTable, resolvePosition, settingsKey, settingsText, watchLocal, type Settings } from '../../../scripts/practical-lib.ts';
import { createMemoryCache } from '../../../src/core/explorer/providers.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { chapterFileText } from '../../../src/core/pgn/write.ts';

const REC = JSON.parse(readFileSync(new URL('../../fixtures/explorerdb/answers.json', import.meta.url), 'utf8')) as { info: Record<string, unknown>; answers: Record<string, { fen: string; answer: Record<string, unknown> }> };
const fenOf = (line: string) => REC.answers[line]!.fen;
const ADDRESS = 'http://localhost:9337';

/** The local server as the providers see it: /info and /lichess from the recordings, or what `over` says. */
function standIn(over: (url: string) => HttpResponse | undefined = () => undefined) {
  const asked: string[] = [];
  const json = (body: unknown, status = 200): HttpResponse => ({ status, ok: status < 400, json: () => Promise.resolve(body) });
  const http = (url: string): Promise<HttpResponse> => {
    asked.push(url);
    const o = over(url);
    if (o) return Promise.resolve(o);
    if (url === `${ADDRESS}/info`) return Promise.resolve(json(REC.info));
    if (url.startsWith(`${ADDRESS}/lichess?`)) {
      const fen = new URLSearchParams(url.split('?')[1]).get('fen')!;
      const hit = Object.values(REC.answers).find((a) => a.fen.split(' ').slice(0, 4).join(' ') === fen.split(' ').slice(0, 4).join(' '));
      return Promise.resolve(json(hit?.answer ?? { white: 0, draws: 0, black: 0, moves: [], indexed: false, cut: 0 }));
    }
    if (url.includes('chessdb')) {
      // ChessDB as the recordings allow: every move played there, level.
      const board = decodeURIComponent(/board=([^&]+)/.exec(url)?.[1] ?? '');
      const hit = Object.values(REC.answers).find((a) => a.fen.split(' ').slice(0, 4).join(' ') === board.split(' ').slice(0, 4).join(' '));
      const moves = ((hit?.answer['moves'] ?? []) as { uci: string; san: string }[]).map((m, i) => ({ uci: m.uci, san: m.san, score: 10 - i }));
      return Promise.resolve(json(moves.length ? { status: 'ok', moves } : { status: 'unknown' }));
    }
    return Promise.reject(new Error(`not the local explorer: ${url}`));
  };
  return { http, asked };
}

test('the choice: --explorer, then REPWORKS_EXPLORER, then audit.json; an address, lichess, or a cached index', () => {
  const s = (flag?: string, env?: string, json?: string) => explorerSetting([{ value: flag, from: '--explorer' }, { value: env, from: 'env' }, { value: json, from: 'audit.json' }]);
  assert.deepEqual(s(), { kind: 'lichess', from: 'the default' });
  assert.deepEqual(s(undefined, undefined, 'localhost:9337'), { kind: 'local', address: ADDRESS, from: 'audit.json' });
  assert.deepEqual(s(undefined, 'http://127.0.0.1:9000/', 'localhost:9337'), { kind: 'local', address: 'http://127.0.0.1:9000', from: 'env' });
  assert.deepEqual(s('lichess', 'localhost:9337'), { kind: 'lichess', from: '--explorer' }, 'the flag says Lichess for one command whatever the environment says');
  assert.deepEqual(s('local:part.pgn@2026', ''), { kind: 'cached', id: 'part.pgn@2026', from: '--explorer' });
  // audit.json may name it; it is never one of practical.ts's own flags there.
  const state = (extra: Record<string, unknown>) => parseAuditState(JSON.stringify({ v: 1, study: 'abcdefgh', chapters: {}, subtrees: {}, targets: {}, exceptions: [], flags: [], ...extra }));
  assert.equal(state({ explorer: 'localhost:9337' }).ok, true);
  assert.equal(state({ explorer: '' }).ok, false);
  assert.equal(state({ practical: ['--explorer', 'localhost:9337'] }).ok, false);
  const ok = state({ practical: ['--maia'] });
  assert.ok(ok.ok);
  assert.deepEqual(practicalArgs(ok.state, { positions: 'p.json', cache: 'c', out: 'o.json', explorer: 'lichess' }), ['--positions', 'p.json', '--cache', 'c', '--out', 'o.json', '--depth', '5', '--explorer', 'lichess', '--maia'], 'always named, so the environment cannot change one run of a batch');
});

test('the server is checked first: its index named, or a message that says Lichess was not asked', async () => {
  const s = await openSource({ kind: 'local', address: ADDRESS, from: '--explorer' }, standIn().http);
  assert.equal(s.kind, 'local');
  assert.deepEqual(s.kind === 'local' && s.index, { address: ADDRESS, id: 'part.pgn@2026-11-29T22:37:59.607Z', plies: 40, minGames: 2, games: 40413, positions: 44180, filter: { speeds: ['blitz', 'rapid', 'classical'], ratings: [1600, 1800, 2000, 2200, 2500] } });
  assert.equal(sourceText(s), 'the local index part.pgn@2026-11-29T22:37:59.607Z (at http://localhost:9337, 40,413 games, blitz/rapid/classical 1600,1800,2000,2200,2500, first 40 plies of each game, positions with 2+ games, no ratings)');
  assert.equal(sourceKey(s), 'local:part.pgn@2026-11-29T22:37:59.607Z');
  assert.equal(sourceKey({ kind: 'lichess' }), '', "Lichess's keys stay as they were");
  const down = standIn(() => undefined);
  await assert.rejects(openSource({ kind: 'local', address: 'http://localhost:1', from: 'env' }, down.http), (e: Error) => /The local explorer at http:\/\/localhost:1 \(env\) does not answer/.test(e.message) && /Nothing was asked of Lichess/.test(e.message));
  await assert.rejects(openSource({ kind: 'local', address: ADDRESS, from: 'x' }, standIn(() => ({ status: 200, ok: true, json: () => Promise.resolve({ hello: 1 }) })).http), /is not a local explorer/);
  assert.deepEqual(down.asked.filter((u) => u.includes('lichess.org')), []);
});

test("a position past the index's plies is not a position without games", () => {
  assert.equal(plyOf('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'), 0);
  assert.equal(plyOf(fenOf('1. Nc3 d5 2. e4')), 3);
  assert.equal(plyOf('8/8/8/8/8/8/8/K6k w - - 0 21'), 40);
  assert.equal(pastIndex({ moves: [], cut: 12 }, '8/8/8/8/8/8/8/K6k b - - 0 20', 40), true, 'its games were cut there');
  assert.equal(pastIndex({ moves: [], cut: 0, indexed: false }, '8/8/8/8/8/8/8/K6k w - - 0 21', 40), true, 'at the 40th ply or later');
  assert.equal(pastIndex({ moves: [], cut: 0, indexed: false }, '8/8/8/8/8/8/8/K6k w - - 0 12', 40), false, 'under the minimum of games: no games, as Lichess would nearly say');
  assert.equal(pastIndex({ moves: [{}], cut: 3 }, '8/8/8/8/8/8/8/K6k w - - 0 25', 40), false, 'moves there by another order: they count');
});

test('the caches kept apart: a local answer never read as Lichess\'s, or as another index\'s; cache-push and cache-pull carry both', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-local-'));
  try {
    const cache = join(dir, 'a');
    const fen = fenOf('1. Nc3');
    const lichessAnswer = { total: 999, white: 999, draws: 0, black: 0, moves: [] };
    // Lichess's answer for the same position, under its own key.
    await createFileCache(cache, Date.now).put('explorer', `${fen.split(' ').slice(0, 4).join(' ')}#${filterHash(FILTER)}`, lichessAnswer);
    const index = indexOf(ADDRESS, REC.info as never);
    const s = standIn();
    const look = createLookups({ cacheDir: cache, token: '', http: s.http, local: index });
    const got = await look.explorer(fen);
    assert.equal(got!.total, 165, "the index's answer, not Lichess's cached one");
    assert.equal(s.asked.length, 1);
    assert.equal(await look.explorer(fen).then((x) => x!.total), 165);
    assert.equal(s.asked.length, 1, 'kept: an index answers the same for its id');
    assert.match(look.sourceText, /local index part\.pgn/);
    // Lichess's lookups (offline) read only their own key; a local index read from the cache alone needs its id.
    const lich = createLookups({ cacheDir: cache, token: '', offline: true });
    assert.equal((await lich.explorer(fen))!.total, 999);
    const other = createLookups({ cacheDir: cache, token: '', offline: true, local: { ...index, address: '', id: 'another-index' } });
    assert.equal(await other.explorer(fen), undefined, "another index's id: not this one's answer");
    const same = createLookups({ cacheDir: cache, token: '', offline: true, local: { ...index, address: '' } });
    assert.equal((await same.explorer(fen))!.total, 165);
    assert.ok(readFileSync(join(cache, 'explorer.jsonl'), 'utf8').includes(`"k":"${localCacheKey(index.id, fen, filterHash(FILTER))}"`));
    // Through the store to a new container: both kinds arrive, each readable as its own.
    const store = join(dir, 'store');
    push(store, [cache], Date.now());
    const fresh = join(dir, 'fresh');
    assert.deepEqual(pull(store, fresh).explorer, 2);
    assert.equal((await createLookups({ cacheDir: fresh, token: '', offline: true, local: { ...index, address: '' } }).explorer(fen))!.total, 165);
    assert.equal((await createLookups({ cacheDir: fresh, token: '', offline: true }).explorer(fen))!.total, 999);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the lookups over a local index: past its plies missing, a server gone stops the command in words', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-local-'));
  try {
    const index = indexOf(ADDRESS, REC.info as never);
    const deep = '8/8/8/8/8/8/8/K6k w - - 0 30';
    const look = createLookups({ cacheDir: dir, token: '', http: standIn().http, local: index });
    assert.equal(await look.explorer(deep), undefined);
    assert.deepEqual(look.pastIndex(), [deep]);
    assert.deepEqual(look.missing().explorer, [deep], 'missing, as a position the cache lacks: NOT COMPLETE where a count needs it');
    const gone = createLookups({ cacheDir: join(dir, 'b'), token: '', http: standIn((u) => (u.includes('/lichess?') ? { status: 500, ok: false, json: () => Promise.resolve({}) } : undefined)).http, local: index });
    await assert.rejects(gone.explorer(fenOf('1. Nc3')), /The local explorer at http:\/\/localhost:9337 stopped answering \(HTTP 500\)\. Its \/info answered right after: the server is up, but it answered this request with an error\. Nothing was asked of Lichess/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Practical over a local index: no token, no Lichess request, its own settings key, no score at equal ratings', async () => {
  const index = indexOf(ADDRESS, REC.info as never);
  const settings: Settings = { ...DEFAULT_SETTINGS, depth: 1, prefs: { ...DEFAULT_SETTINGS.prefs, minGames: 5 }, explorer: index };
  assert.notEqual(settingsKey(settings), settingsKey({ ...settings, explorer: undefined } as Settings));
  assert.notEqual(settingsKey(settings), settingsKey({ ...settings, explorer: { ...index, id: 'grown' } }), 'an index that grew is another run');
  assert.equal(settingsKey({ ...DEFAULT_SETTINGS }), settingsKey(DEFAULT_SETTINGS), "Lichess's key as before: earlier reports still resume");
  assert.match(settingsText(settings), /games from the local index part\.pgn@2026-11-29T22:37:59\.607Z/);
  assert.match(settingsText(DEFAULT_SETTINGS), /games from Lichess's explorer/);
  const s = standIn();
  const watched = watchLocal(s.http, index);
  let t = 1_000_000;
  const runner = createRunner({ http: watched.http, pastIndex: watched.pastIndex, cache: createMemoryCache(() => t), now: () => t, sleep: (ms) => ((t += ms), Promise.resolve()), token: '', settings });
  const r = await runner.evaluate(resolvePosition({ moves: '1. Nc3 d5', candidates: 'e4,d4' }));
  assert.deepEqual(s.asked.filter((u) => u.includes('lichess.org')), [], 'never Lichess');
  assert.ok(s.asked.some((u) => u.startsWith(`${ADDRESS}/lichess?`)));
  assert.equal(r.source, `local:${index.id}`);
  assert.deepEqual(r.candidates.map((c) => [c.san, c.state, c.games]), [['e4', 'value', 22], ['d4', 'value', 8]]);
  assert.ok(r.candidates.every((c) => c.prepScore !== undefined && c.prepEqualScore === undefined), 'the prepared score from the games; none at equal ratings');
  const table = reportTable([r]);
  assert.match(table, /n\/a/);
  assert.ok(table.includes(`Prep= (the prepared score at equal ratings): ${NO_RATINGS}`), table);
  // The positions past the index's plies the search met are counted for the report.
  const w2 = watchLocal(s.http, index);
  await w2.http(`${ADDRESS}/lichess?fen=${encodeURIComponent('8/8/8/8/8/8/8/K6k w - - 0 30')}&moves=30`);
  assert.equal(w2.pastIndex.count(), 1);
});

test('what needs ratings says so: the close calls\' win-rate flag over a local index', () => {
  const ours = { san: 'Nc3', games: 500, score: 0.55, cp: 20 };
  const alt = { san: 'e3', games: 150, score: 0.59, cp: 0 };
  assert.doesNotMatch(decisionFlags(ours, [alt])[0]!, /ratings/);
  assert.ok(decisionFlags(ours, [alt], { ratings: false })[0]!.endsWith(`; ratings ${NO_RATINGS}`));
});

const P = '1. Nc3 d5 2. e4';
const flag = (o: Partial<MoveFlag> = {}): MoveFlag => ({ before: P, ours: 'dxe4', where: 'tree', sources: [{ kind: 'RATE', text: 'the win rate: d4 54.0% (300 games) against ours 50.0% (500)' }], others: ['d4'], ...o });
const rep = (cands: [string, number, number, number, number][], source?: string) => ({ line: P, ...(source ? { source } : {}), candidates: cands.map(([san, value, prepScore, prior, games]) => ({ san, state: 'value', value, prepScore, prior, games })) });

test('results beside Practical: the prepared score, its prior, the games, the mean; the reading stays on Practical, MEAN where the mean reads otherwise', () => {
  assert.deepEqual(candidateRead({ san: 'dxe4', state: 'value', value: 52, prepScore: 0.56, prior: 0.2, games: 500 }), { san: 'dxe4', value: 52, prep: 56.00000000000001, prior: 0.2, games: 500, mean: 54 });
  assert.deepEqual(candidateRead({ san: 'd4', state: 'few', games: 3 }), { san: 'd4', games: 3 }, 'no value, no mean');
  // Practical: ours 0.5 behind (KEEP). The games: ours 44%, d4 60% -> the mean has d4 7.5 ahead (CHANGE? territory at depth 5: CLOSE).
  const report = [rep([['dxe4', 52, 0.44, 0.1, 500], ['d4', 52.5, 0.6, 0.15, 300]], 'local:x')];
  const p5 = practicalRead(flag(), report)!;
  assert.equal(p5.source, 'local:x');
  assert.deepEqual(p5.candidates!.map((c) => c.san), ['dxe4', 'd4'], 'ours first');
  const m = meanRead(p5)!;
  assert.ok(Math.abs(m.gap + 8.25) < 1e-9, String(m.gap));
  assert.equal(reading(flag(), p5).reading, 'KEEP');
  const mean = meanReading(flag(), p5, undefined, 'KEEP')!;
  assert.equal(mean.reading, 'CLOSE');
  assert.equal(mean.differs, true);
  assert.ok(Math.abs(mean.shift + 7.75) < 1e-9, String(mean.shift));
  // Readings differ, but the gap moves under 3 points: not marked.
  const near = practicalRead(flag(), [rep([['dxe4', 52, 0.516, 0.1, 500], ['d4', 53.2, 0.514, 0.1, 300]])])!;
  const nearMean = meanReading(flag(), near, undefined, reading(flag(), near).reading)!;
  assert.equal(reading(flag(), near).reading, 'CLOSE');
  assert.equal(nearMean.reading, 'KEEP');
  assert.equal(nearMean.differs, false, 'the gap moved 0.7: not marked');
  // The table: the row keeps its reading, says MEAN, and every candidate's results.
  const rows = moveRows([flag()], { report5: report });
  assert.equal(rows[0]!.reading, 'KEEP');
  const text = movesText(rows, { chapter: '"Main"', moves: 10, settings: [] });
  assert.ok(text.includes('KEEP    | 1. Nc3 d5 2. e4 dxe4  [MEAN: CLOSE]'), text);
  assert.ok(text.includes('results d5: dxe4 prep 44.0% (prior 0.10, 500 games), mean 48.0; d4 prep 60.0% (prior 0.15, 300 games), mean 56.3; mean dxe4 against d4 -8.3 (Practical -0.5, -7.8): MEAN reads CLOSE'), text);
  assert.ok(text.includes('flagged: RATE the win rate'), 'the trigger that flagged it');
  assert.match(text, /Results: the mean of Practical and the prepared score read on 1 row\(s\): 1 would read differently \(MEAN\), the readings stay on Practical\./);
  const md = movesMarkdown(rows, { chapter: '"Main"', moves: 10, settings: [] });
  assert.ok(md.includes('| Reading | Line, our move | Flagged by | Practical d5 | Practical d7 | Results (prepared, prior, games; mean) | ChessDB |'), 'a new column; the old ones as they were');
  assert.ok(md.includes('| KEEP (MEAN: CLOSE) |'));
});

/** A port nothing listens on: a server opened and closed. */
async function closedPort(): Promise<number> {
  const s: Server = createServer();
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', () => r()));
  const port = (s.address() as AddressInfo).port;
  await new Promise<void>((r) => s.close(() => r()));
  return port;
}

/** A command run without blocking this process (the stand-in server answers from it). */
function runAsync(args: string[], env: NodeJS.ProcessEnv): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const c = spawn(process.execPath, args, { env });
    let stdout = '';
    let stderr = '';
    c.stdout.on('data', (d) => (stdout += d));
    c.stderr.on('data', (d) => (stderr += d));
    c.on('close', (status) => resolve({ status, stdout, stderr }));
  });
}

/** A stand-in explorerdb serve on a port of its own: the recordings over real HTTP. */
async function server(): Promise<{ address: string; asked: string[]; close(): Promise<void> }> {
  const asked: string[] = [];
  const s = createServer((req, res) => {
    asked.push(req.url ?? '');
    const u = new URL(req.url ?? '/', 'http://x');
    let body: unknown = { error: 'Not found' };
    if (u.pathname === '/info') body = REC.info;
    else if (u.pathname === '/lichess') {
      const fen = (u.searchParams.get('fen') ?? '').split(' ').slice(0, 4).join(' ');
      body = Object.values(REC.answers).find((a) => a.fen.split(' ').slice(0, 4).join(' ') === fen)?.answer ?? { white: 0, draws: 0, black: 0, moves: [], indexed: false, cut: 0 };
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  });
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', () => r()));
  return { address: `http://127.0.0.1:${(s.address() as AddressInfo).port}`, asked, close: () => new Promise<void>((r) => s.close(() => r())) };
}

test('the commands: an inventory over the local index named in audit.json; practical.ts and audit.ts stop, in words, when it does not answer', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-local-cmd-'));
  const local = await server();
  try {
    const root = new URL('../../../', import.meta.url).pathname;
    const audit = join(root, 'scripts', 'audit', 'audit.ts');
    const env = { ...process.env, LICHESS_TOKEN: '', REPWORKS_EXPLORER: '', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
    const repo = join(dir, 'data');
    const sid = 'Study001';
    const file = (path: string, text: string) => {
      mkdirSync(join(repo, path, '..'), { recursive: true });
      writeFileSync(join(repo, path), text);
    };
    const parsed = parseChapterFile('[Event "Test: Main"]\n[StudyName "Test"]\n[ChapterName "Main"]\n[Orientation "white"]\n\n1. Nc3 d5 2. e4 dxe4 (2... d4) 3. Nxe4 *\n', 'chMain01');
    assert.ok(parsed.ok);
    file('repworks.json', '{ "format": 1 }\n');
    file(`studies/${sid}/study.json`, `${JSON.stringify({ format: 1, id: sid, name: 'Test', kind: 'repertoire', chapters: ['chMain01'] })}\n`);
    file(`studies/${sid}/chMain01.pgn`, chapterFileText(parsed.chapter));
    file(`notes/${sid}/audit.json`, `${JSON.stringify({ v: 1, study: sid, chapters: { chMain01: { depth: 2 } }, subtrees: {}, targets: {}, exceptions: [], flags: [], explorer: local.address })}\n`);
    spawnSync('git', ['-C', repo, 'init', '-q'], { env });
    spawnSync('git', ['-C', repo, 'add', '-A'], { env });
    spawnSync('git', ['-C', repo, 'commit', '-q', '-m', 'session: the study'], { env });
    const cache = join(dir, 'cache');

    // audit.json's "explorer": the inventory asks the stand-in, never Lichess, and names it.
    const inv = await runAsync([audit, 'inventory', repo, '--study', sid, '--chapter', 'chMain01', '--cache', cache], env);
    assert.match(inv.stderr, /Explorer: the local index part\.pgn@2026-11-29T22:37:59\.607Z \(at http:\/\/127\.0\.0\.1:\d+/);
    assert.match(inv.stdout, /^Games: the local index part\.pgn@/m);
    assert.ok(local.asked.includes('/info') && local.asked.some((u) => u.startsWith('/lichess?')), local.asked.join('\n'));
    assert.match(readFileSync(join(cache, 'explorer.jsonl'), 'utf8'), /"k":"local\|part\.pgn@2026-11-29T22:37:59\.607Z\|/);
    // --explorer lichess for one command: no token, so it says what it needs; nothing asked of the index.
    const before = local.asked.length;
    const lich = await runAsync([audit, 'inventory', repo, '--study', sid, '--chapter', 'chMain01', '--cache', cache, '--explorer', 'lichess'], env);
    assert.equal(lich.status, 2);
    assert.match(lich.stderr, /LICHESS_TOKEN is not set/);
    assert.equal(local.asked.length, before);

    // Nothing answers: both stop, saying Lichess was not asked in its place.
    const port = await closedPort();
    const p = spawnSync(process.execPath, [join(root, 'scripts', 'practical.ts'), '--moves', '1.Nc3', '--candidates', 'd5', '--cache', join(dir, 'c'), '--out', join(dir, 'o.json')], { encoding: 'utf8', env: { ...env, REPWORKS_EXPLORER: `localhost:${port}` } });
    assert.equal(p.status, 4, p.stderr);
    assert.match(p.stderr, new RegExp(`The local explorer at http://localhost:${port} \\(REPWORKS_EXPLORER\\) does not answer`));
    assert.match(p.stderr, /Nothing was asked of Lichess in its place/);
    const down = spawnSync(process.execPath, [audit, 'inventory', repo, '--study', sid, '--chapter', 'chMain01', '--cache', cache, '--explorer', `localhost:${port}`], { encoding: 'utf8', env });
    assert.equal(down.status, 2);
    assert.match(down.stderr, new RegExp(`The local explorer at http://localhost:${port} \\(--explorer\\) does not answer`));
  } finally {
    await local.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
