// Stockfish's answers kept between sessions (PLAN.md §5.227): a --sf-cache folder pushed into the
// store (the testing data repo's audit-cache/) and pulled into a new container's empty folder, so a
// run there prints what a cold run prints without searching once; keyed by the engine build, and
// written compactly.
//
// Controls run on this file (2026-11-29), each undone after it failed the test named:
// - `answerKey` without the build → "a key": two builds share a key;
// - `pullStockfish` pulling every build in the store, not only the ones asked for → "pushed and pulled";
// - `decodeLines` reading a mate as centipawns → "the store's lines" (the scratch study's positions have no mate at these nodes);
// - `pushStockfish` replacing a kept answer with a newer search of the same key → "pushed and pulled" (a second push counts them as new).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { chapterFileText } from '../../../src/core/pgn/write.ts';
import { decodeLines, encodeLines, pullStockfish, pushStockfish, SF_KEEP_DAYS, SF_STORE } from '../../../scripts/audit/cachestore.ts';
import { answerKey, buildOf, type FoundLine } from '../../../scripts/audit/engine.ts';

const script = new URL('../../../scripts/audit/audit.ts', import.meta.url).pathname;
const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const run = (...args: string[]) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env });
const git = (dir: string, ...args: string[]) => spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8', env }).stdout.trim();
const SID = 'Study001';
const MAIN = '1. d4 d5 2. c4 e6 { Against ...c6, Nf3: (2... c6 3. Nf3 Nf6 4. Nc3) } 3. Nc3 { The knight first: (3. Nf3 Nf6 4. Nc3) } 3... Nf6 4. Bg5 Be7 5. e3';

function scratch(dir: string): string {
  const repo = join(dir, 'data');
  const file = (path: string, text: string) => {
    mkdirSync(join(repo, path, '..'), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  const parsed = parseChapterFile(`[Event "Test: Main"]\n[StudyName "Test"]\n[ChapterName "Main"]\n[Orientation "white"]\n\n${MAIN} *\n`, 'chMain01');
  if (!parsed.ok) throw new Error(parsed.reason);
  file('repworks.json', '{ "format": 1 }\n');
  file(`studies/${SID}/study.json`, `${JSON.stringify({ format: 1, id: SID, name: 'Test', kind: 'repertoire', chapters: ['chMain01'] })}\n`);
  file(`studies/${SID}/chMain01.pgn`, chapterFileText(parsed.chapter));
  file(`notes/${SID}/audit.json`, `${JSON.stringify({ v: 1, study: SID, chapters: { chMain01: { depth: 4 } }, subtrees: {}, targets: {}, exceptions: [], flags: [] }, null, 2)}\n`);
  git(repo, 'init', '-q');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'session: the study');
  return repo;
}

const sizeOf = (dir: string): number => (existsSync(dir) ? readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).reduce((n, e) => n + statSync(join(e.parentPath, e.name)).size, 0) : 0);

test("the store's lines: an answer's lines written and read back as they were, mates, negative scores and no line at all", () => {
  const lines: FoundLine[] = [
    { score: { cp: 35 }, pv: ['e2e4', 'e7e5', 'g1f3'], depth: 18 },
    { score: { cp: -120 }, pv: ['d2d4'], depth: 17 },
    { score: { mate: -3 }, pv: ['h2h3', 'd8h4'], depth: 30 },
    { score: { mate: 0 }, pv: ['a1a2'], depth: 1 },
  ];
  const text = encodeLines(lines);
  assert.equal(text, '18 c35 e2e4 e7e5 g1f3\t17 c-120 d2d4\t30 m-3 h2h3 d8h4\t1 m0 a1a2');
  assert.deepEqual(decodeLines(text.split('\t')), lines);
  assert.deepEqual(decodeLines([]), [], 'a position with no move: no line');
  assert.equal(decodeLines(['18 x35 e2e4']), undefined);
  assert.equal(decodeLines(['18 c35']), undefined, 'a line has a move');
});

test('a key: one answer for one build, setup, position, node count, lines and root moves', () => {
  const ask = { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', nodes: 1000 };
  const k = answerKey('sf19-0123456789abcdef-x64', ask);
  assert.match(k, /^[0-9a-f]{40}$/);
  assert.equal(answerKey('sf19-0123456789abcdef-x64', { ...ask, lines: 1, moves: [] }), k, 'the defaults are the defaults');
  for (const other of [answerKey('sf19-0123456789abcdee-x64', ask), answerKey('sf19-0123456789abcdef-arm64', ask), answerKey('sf19-0123456789abcdef-x64', { ...ask, nodes: 1001 }), answerKey('sf19-0123456789abcdef-x64', { ...ask, lines: 3 }), answerKey('sf19-0123456789abcdef-x64', { ...ask, moves: ['e2e4'] }), answerKey('sf19-0123456789abcdef-x64', { ...ask, fen: ask.fen.replace(' 0 1', ' 40 1') })]) assert.notEqual(other, k);
  assert.match(buildOf('sf19'), new RegExp(`^sf19-[0-9a-f]{16}-${process.arch}$`));
  assert.notEqual(buildOf('sf19'), buildOf('lite18'));
});

test('pushed and pulled: a run from a pulled store prints what a cold run prints, with no search; only this checkout’s builds are pulled; the store is a union that a second push leaves as it is', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-sfstore-'));
  try {
    const repo = scratch(dir);
    const store = join(dir, 'store');
    // Three commands over both of the repo's engines: lines --sf and screen (Stockfish 19, MultiPV and
    // root moves), difficulty (the vendored Stockfish 18 lite).
    const commands = (cache: string) => [
      ['lines', repo, '--study', SID, '--sf', '--nodes', '3000', '--sf-cache', cache, '--out', join(cache, '..', `${cache.split('/').pop()}-lines.txt`)],
      ['screen', repo, '--study', SID, '--chapter', 'chMain01', '--line', '1. d4 d5', '--nodes', '4000', '--sf-cache', cache],
      ['difficulty', '--moves', '1. d4 d5 2. c4', '--nodes', '2000', '--sf-cache', cache],
    ];
    const runAll = (cache: string) =>
      commands(cache).map((c) => {
        const r = run(...c);
        assert.equal(r.status, 0, `${c[0]}: ${r.stdout}${r.stderr}`);
        const lines = c[0] === 'lines' ? readFileSync(c[c.length - 1]!, 'utf8') : '';
        return { out: r.stdout.replaceAll(cache, 'CACHE') + lines, searched: Number(/Stockfish: (\d+) search\(es\) run/.exec(r.stderr)?.[1] ?? NaN), cached: Number(/(\d+) answered from --sf-cache/.exec(r.stderr)?.[1] ?? NaN), err: r.stderr };
      });
    const cold = runAll(join(dir, 'a'));
    for (const c of cold) assert.ok(c.searched > 0 && c.cached === 0, c.err);
    // Another cold run in another folder: the engines give the same answers again.
    assert.deepEqual(runAll(join(dir, 'c')).map((c) => c.out), cold.map((c) => c.out));

    // An answer kept before builds were in the key, and a file half written: not pushed.
    writeFileSync(join(dir, 'a', `${'0'.repeat(40)}.json`), '[{"score":{"cp":1},"pv":["e2e4"],"depth":1}]');
    writeFileSync(join(dir, 'a', `${'1'.repeat(40)}.json`), '{"b":"sf19-');
    const files = readdirSync(join(dir, 'a')).filter((f) => f.endsWith('.json')).length - 2;
    const pushed = run('cache-push', '--store', store, '--sf-cache', join(dir, 'a'));
    assert.equal(pushed.status, 0, pushed.stdout + pushed.stderr);
    assert.match(pushed.stdout, new RegExp(`^stockfish: ${files} answer\\(s\\) of 2 engine build\\(s\\) in the store, \\d+\\.\\d MB \\(${files} new, 0 dropped as searched more than ${SF_KEEP_DAYS} days ago\\)\\.`));
    assert.deepEqual(readdirSync(join(store, SF_STORE)).sort(), [buildOf('lite18'), buildOf('sf19')].sort());
    const stored = sizeOf(join(store, SF_STORE));
    assert.ok(stored < sizeOf(join(dir, 'a')) * 0.7, `the store is compact: ${stored} bytes for ${sizeOf(join(dir, 'a'))} in the folder`);

    // Another build's answers in the store (another machine, another npm install): never pulled here.
    const foreign = join(store, SF_STORE, 'sf19-0000000000000000-x64');
    mkdirSync(foreign);
    const [one] = readFileSync(join(store, SF_STORE, buildOf('sf19'), readdirSync(join(store, SF_STORE, buildOf('sf19')))[0]!), 'utf8').split('\n');
    writeFileSync(join(foreign, '0.tsv'), `${'2'.repeat(40)}${one!.slice(40)}\n`);
    const pulled = run('cache-pull', '--store', store, '--sf-cache', join(dir, 'b'));
    assert.equal(pulled.status, 0, pulled.stdout + pulled.stderr);
    assert.ok(pulled.stdout.includes(`Stockfish answer(s) of ${buildOf('sf19')}`) && !pulled.stdout.includes('0000000000000000'), pulled.stdout);
    assert.equal(readdirSync(join(dir, 'b')).length, files);
    assert.ok(!existsSync(join(dir, 'b', `${'2'.repeat(40)}.json`)));

    // The new container's run: every answer from the pulled folder, the same output.
    const warm = runAll(join(dir, 'b'));
    assert.deepEqual(warm.map((c) => c.out), cold.map((c) => c.out));
    for (const w of warm) assert.ok(w.searched === 0 && w.cached > 0, w.err);

    // A second push from the pulled folder, and one from a folder that searched again: nothing new, the store's files as they were.
    const before = readdirSync(join(store, SF_STORE, buildOf('sf19'))).map((f) => readFileSync(join(store, SF_STORE, buildOf('sf19'), f), 'utf8'));
    const again = pushStockfish(store, [join(dir, 'b'), join(dir, 'c')], Date.now());
    assert.deepEqual([again.added, again.kept, again.builds], [0, files + 1, 3]);
    assert.deepEqual(readdirSync(join(store, SF_STORE, buildOf('sf19'))).map((f) => readFileSync(join(store, SF_STORE, buildOf('sf19'), f), 'utf8')), before);
    assert.deepEqual(pullStockfish(store, join(dir, 'b'), [buildOf('sf19'), buildOf('lite18')]), { [buildOf('sf19')]: 0, [buildOf('lite18')]: 0 }, 'nothing it lacks any more');

    // Searched more than SF_KEEP_DAYS ago: dropped, and an empty build's folder goes.
    const late = pushStockfish(store, [], Date.now() + (SF_KEEP_DAYS + 1) * 86_400_000);
    assert.deepEqual([late.kept, late.dropped, late.builds], [0, files + 1, 0]);
    assert.deepEqual(readdirSync(join(store, SF_STORE)), []);
    assert.equal(run('cache-push', '--store', store).status, 2, '--cache or --sf-cache');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
