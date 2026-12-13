// His alternatives in the push check and in check (PLAN.md §5.269): the batch e4-qf3-2026-12-09 built the owner's 3. e4 as an
// "[ALTERNATIVE]" beside the drilled 3. Bf4 (1. Nc3 d5 2. d4 c5), and found `moves --since` and `screened` leaving the
// alternative's moves out (pushed unscreened while screened exited 0), and check's "one move a position" counting it as a
// second move of ours against a target of 0 whatever audit.json said (targets.twoMoves was read nowhere).
//
// Each test fails when the code it covers is broken:
// - changedMovesAll leaving an alternative's moves out, comparing them with the drilled study only, or counting a drilled
//   line made an alternative as new → "changedMovesAll";
// - screened not naming an alternative's move, not accepting a moves --line report, moves --since not screening the
//   alternative's moves (its first move included), or flagging that first move TWO → "moves --since and screened";
// - check counting an alternative as a second move, not naming it, or holding the count to 0 → "check".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { chapterFileText } from '../../../src/core/pgn/write.ts';
import type { Chapter } from '../../../src/core/study/model.ts';
import { alternativesTakenText, changedMovesAll, coverage, screenedText } from '../../../scripts/audit/since.ts';

const ROOT = new URL('../../../', import.meta.url).pathname;
const AUDIT = join(ROOT, 'scripts', 'audit', 'audit.ts');
const chapterOf = (pgn: string, id: string): Chapter => {
  const parsed = parseChapterFile(`[Event "T: ${id}"]\n[StudyName "T"]\n[ChapterName "${id}"]\n[Orientation "white"]\n\n${pgn} *\n`, id);
  assert.ok(parsed.ok);
  return parsed.chapter;
};

const BASE = '1. Nc3 d5 2. d4 c5 3. Bf4 e6';
// The batch: the drilled line extended (4. e3), and his 3. e4 built as an alternative with a comment line of its own.
const NOW = '1. Nc3 d5 2. d4 c5 3. Bf4 (3. e4 { [ALTERNATIVE] his option, not drilled } 3... cxd4 4. Qxd4 dxe4 { (4... Nc6 5. Qxd5) } 5. Qxd8+ Kxd8 6. Nxe4) 3... e6 4. e3';

test('changedMovesAll: the drilled study as before, and each alternative read as drilled for its own line', () => {
  const got = changedMovesAll([chapterOf(NOW, 'chMain01')], [chapterOf(BASE, 'chMain01')]);
  assert.deepEqual(got.moves.map((m) => [m.line, m.where, m.alternative ?? '']), [
    ['1. Nc3 d5 2. d4 c5 3. Bf4 e6 4. e3', 'tree', ''],
    ['1. Nc3 d5 2. d4 c5 3. e4', 'tree', '1. Nc3 d5 2. d4 c5 3. e4'],
    ['1. Nc3 d5 2. d4 c5 3. e4 cxd4 4. Qxd4', 'tree', '1. Nc3 d5 2. d4 c5 3. e4'],
    ['1. Nc3 d5 2. d4 c5 3. e4 cxd4 4. Qxd4 dxe4 5. Qxd8+', 'tree', '1. Nc3 d5 2. d4 c5 3. e4'],
    ['1. Nc3 d5 2. d4 c5 3. e4 cxd4 4. Qxd4 dxe4 5. Qxd8+ Kxd8 6. Nxe4', 'tree', '1. Nc3 d5 2. d4 c5 3. e4'],
    ['1. Nc3 d5 2. d4 c5 3. e4 cxd4 4. Qxd4 Nc6 5. Qxd5', 'comment', '1. Nc3 d5 2. d4 c5 3. e4'],
  ]);
  assert.match(alternativesTakenText(got), /^ALTERNATIVES \(PLAN\.md §5\.255, §5\.269\): 1 line\(s\) of his marked "\[ALTERNATIVE\]"; each read as drilled for its own line, so its added or changed moves are taken in\. Taken in: 1\. Nc3 d5 2\. d4 c5 3\. e4 \(chMain01\): 5 move\(s\)\.$/);
  // screened's words name the alternative a missing move lies in.
  const text = screenedText({ since: 'abc1234', dir: 'B', reports: 0, older: 0, moves: got.moves, missing: coverage(got.moves, []).missing, alternatives: alternativesTakenText(got) });
  assert.match(text, /: 6 \(5 in the trees, 1 in comment lines; 5 of them in his alternatives\)/);
  assert.match(text, /\n {2}1\. Nc3 d5 2\. d4 c5 3\. e4 {2}\(chMain01, in his alternative 1\. Nc3 d5 2\. d4 c5 3\. e4\): no moves report in the folder screened it \(moves --since screens it/);

  // Extended later: only the alternative's new moves.
  const later = NOW.replace('6. Nxe4)', '6. Nxe4 e5 7. Nf3)');
  const ext = changedMovesAll([chapterOf(later, 'chMain01')], [chapterOf(NOW, 'chMain01')]);
  assert.deepEqual(ext.moves.map((m) => m.line), ['1. Nc3 d5 2. d4 c5 3. e4 cxd4 4. Qxd4 dxe4 5. Qxd8+ Kxd8 6. Nxe4 e5 7. Nf3']);
  // A drilled line made an alternative is not new (it was screened as drilled); the words say none changed.
  const was = '1. Nc3 d5 2. d4 c5 3. Bf4 (3. e4 cxd4 4. Qxd4) 3... e6';
  const marked = changedMovesAll([chapterOf('1. Nc3 d5 2. d4 c5 3. Bf4 (3. e4 { [ALTERNATIVE] } 3... cxd4 4. Qxd4) 3... e6', 'chMain01')], [chapterOf(was, 'chMain01')]);
  assert.deepEqual(marked.moves, []);
  assert.match(alternativesTakenText(marked), /None of them has a move added or changed\.$/);
  // An alternative brought into the drilled study is new there (it was never screened as drilled).
  const unmarked = changedMovesAll([chapterOf(was, 'chMain01')], [chapterOf('1. Nc3 d5 2. d4 c5 3. Bf4 (3. e4 { [ALTERNATIVE] } 3... cxd4 4. Qxd4) 3... e6', 'chMain01')]);
  assert.deepEqual(unmarked.moves.map((m) => [m.line, m.alternative ?? '']), [['1. Nc3 d5 2. d4 c5 3. e4', ''], ['1. Nc3 d5 2. d4 c5 3. e4 cxd4 4. Qxd4', '']]);
  assert.equal(alternativesTakenText(unmarked), '');
});

function runAsync(args: string[], env: NodeJS.ProcessEnv, ms = 150_000): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const c = spawn(process.execPath, args, { env });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => c.kill('SIGKILL'), ms);
    c.stdout.on('data', (d) => (stdout += d));
    c.stderr.on('data', (d) => (stderr += d));
    c.on('close', (status) => {
      clearTimeout(timer);
      resolve({ status, stdout, stderr });
    });
  });
}

// practical.ts's part of the contract (as auditScreenOnce's stand-in): every candidate valued 50 at the depth asked.
const STUB = `
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolvePosition } from ${JSON.stringify(join(ROOT, 'scripts', 'practical-lib.ts'))};
const args = process.argv.slice(2);
const get = (k) => args[args.indexOf(k) + 1];
const depth = Number(get('--depth'));
const inputs = JSON.parse(readFileSync(get('--positions'), 'utf8'));
const out = get('--out');
const report = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : { positions: [] };
for (const input of inputs) {
  const p = resolvePosition(input);
  report.positions.push({ label: p.label, line: p.line, fen: p.fen, key: 'stub' + depth, settings: '', autoRows: !!input.rows, candidates: p.candidates.map((san) => ({ san, state: 'value', value: 50, depth, stopped: 'maxPly' })), requests: { explorer: 0, chessdb: 0, explorer429: 0, chessdb429: 0 }, seconds: 0, at: '' });
}
writeFileSync(out, JSON.stringify(report));
const n = inputs.length;
writeFileSync(get('--summary'), JSON.stringify({ positions: n, resumed: 0, asked: n, local: 0, explorer: 0, chessdb: 0, code: 0, reused: 0, reusedFrom: {}, reuseMissed: { none: n }, reuseDays: 14, reuseFiles: 0 }));
appendFileSync(process.env.STUB_LOG, JSON.stringify({ depth, inputs }) + '\\n');
`;

const ENV = { ...process.env, LICHESS_TOKEN: '', REPWORKS_EXPLORER: '', REPWORKS_EXIT_WATCHDOG_MS: '', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };

/** A data repo with one study of the given chapters, committed; back: the checkout, the study id, the commit, and a writer. */
function studyRepo(dir: string, explorer: string, chapters: Record<string, string>, targets: Record<string, number> = {}) {
  const repo = join(dir, 'data');
  const sid = 'Study001';
  const file = (path: string, text: string) => {
    mkdirSync(join(repo, path, '..'), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  const put = (cid: string, pgn: string) => file(`studies/${sid}/${cid}.pgn`, chapterFileText(chapterOf(pgn, cid)));
  file('repworks.json', '{ "format": 1 }\n');
  file(`studies/${sid}/study.json`, `${JSON.stringify({ format: 1, id: sid, name: 'Test', kind: 'repertoire', chapters: Object.keys(chapters) })}\n`);
  for (const [cid, pgn] of Object.entries(chapters)) put(cid, pgn);
  file(`notes/${sid}/audit.json`, `${JSON.stringify({ v: 1, study: sid, chapters: Object.fromEntries(Object.keys(chapters).map((c) => [c, { depth: 2 }])), subtrees: {}, targets, exceptions: [], flags: [], explorer, practical: ['--no-equal'] })}\n`);
  spawnSync('git', ['-C', repo, 'init', '-q'], { env: ENV });
  spawnSync('git', ['-C', repo, 'add', '-A'], { env: ENV });
  spawnSync('git', ['-C', repo, 'commit', '-q', '-m', 'session: the study'], { env: ENV });
  const base = spawnSync('git', ['-C', repo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
  return { repo, sid, base, put, file };
}

async function standIn(): Promise<{ address: string; close(): Promise<void> }> {
  const server: Server = createServer((req, res) => {
    const u = new URL(req.url ?? '/', 'http://x');
    if (u.pathname === '/info') return res.end(JSON.stringify({ id: 'test.pgn@1', source: 'test.pgn', created: '2026-12-08T00:00:00Z', filter: { speeds: ['blitz', 'rapid', 'classical'], ratings: [1600, 1800, 2000, 2200, 2500] }, plies: 30, minGames: 1, positions: 1, games: 1 }));
    if (u.pathname === '/lichess') return res.end(JSON.stringify({ white: 0, draws: 0, black: 0, moves: [] }));
    res.end('{}');
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  return {
    address: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: () => {
      server.closeAllConnections();
      return new Promise<void>((r) => server.close(() => r()));
    },
  };
}

test('moves --since and screened: an alternative\'s moves named, a moves --line report accepted, the rest screened by --since, its first move not TWO', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-alt-since-'));
  const srv = await standIn();
  try {
    const { repo, sid, base, put } = studyRepo(dir, srv.address, { chMain01: BASE });
    put('chMain01', NOW);
    const stub = join(dir, 'stub-practical.mjs');
    writeFileSync(stub, STUB);
    const log = join(dir, 'stub.log');
    const env = { ...ENV, REPWORKS_PRACTICAL: stub, STUB_LOG: log };
    const batch = join(repo, 'notes', sid, 'batches', 'b1');
    const common = ['--cache', join(dir, 'cache'), '--sf-cache', join(dir, 'sf'), '--chessdb-offline', '--nodes', '20000', '--engines', '2'];
    const check = () => runAsync([AUDIT, 'screened', repo, '--study', sid, '--since', base, '--dir', batch], env);

    const first = await check();
    assert.equal(first.status, 1, first.stderr);
    assert.match(first.stdout, /Moves of ours added or changed since [0-9a-f]+: 6 \(5 in the trees, 1 in comment lines; 5 of them in his alternatives\)/);
    assert.match(first.stdout, /ALTERNATIVES \(PLAN\.md §5\.255, §5\.269\): 1 line\(s\)[^\n]*Taken in: 1\. Nc3 d5 2\. d4 c5 3\. e4 \(chMain01\): 5 move\(s\)\./);
    assert.match(first.stdout, /NOT SCREENED: 6 move\(s\)/);
    assert.match(first.stdout, /\n {2}1\. Nc3 d5 2\. d4 c5 3\. e4 cxd4 4\. Qxd4 {2}\(chMain01, in his alternative 1\. Nc3 d5 2\. d4 c5 3\. e4\)/);

    // The batch's way by hand: moves --line inside the alternative (read as drilled) covers the tree's moves below its first
    // move; not the move itself (the line's own), nor a comment line's (moves screens those only with --since, §5.266).
    const byLine = await runAsync([AUDIT, 'moves', repo, '--study', sid, '--chapter', 'chMain01', '--line', '1. Nc3 d5 2. d4 c5 3. e4', '--dir', join(batch, 'line'), ...common], env);
    assert.ok(byLine.status === 0 || byLine.status === 1, byLine.stderr);
    const second = await check();
    assert.equal(second.status, 1);
    assert.match(second.stdout, /NOT SCREENED: 3 move\(s\)/, second.stdout);
    assert.match(second.stdout, /\n {2}1\. Nc3 d5 2\. d4 c5 3\. e4 cxd4 4\. Qxd4 Nc6 5\. Qxd5 {2}\(chMain01, in the comment at [^,]+, in his alternative/);
    assert.doesNotMatch(second.stdout, /\n {2}1\. Nc3 d5 2\. d4 c5 3\. e4 cxd4 4\. Qxd4 {2}/);
    assert.match(second.stdout, /\n {2}1\. Nc3 d5 2\. d4 c5 3\. Bf4 e6 4\. e3 {2}\(chMain01\)/);
    assert.match(second.stdout, /\n {2}1\. Nc3 d5 2\. d4 c5 3\. e4 {2}\(chMain01, in his alternative/);

    // moves --since: the drilled change in the chapter's run, the alternative in a run of its own from 3. e4's position.
    const work = join(batch, 'since');
    const got = await runAsync([AUDIT, 'moves', repo, '--study', sid, '--since', base, '--dir', work, ...common], env);
    assert.ok(got.status === 0 || got.status === 1, got.stderr);
    const runs = readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { depth: number; inputs: { moves: string; candidates: string[] }[] });
    const asked = runs.filter((r) => r.depth === 3).flatMap((r) => r.inputs.map((p) => [p.moves, p.candidates.join(',')]));
    const wanted: [string, string][] = [['1. Nc3 d5 2. d4 c5 3. Bf4 e6', 'e3'], ['1. Nc3 d5 2. d4 c5', 'e4']];
    for (const [line, san] of wanted) assert.ok(asked.some(([m, c]) => m === line && (c ?? '').split(',').includes(san)), `${line} ${san} asked at d3: ${JSON.stringify(asked)}`);
    assert.ok(existsSync(join(work, 'chMain01', 'moves.json')) && existsSync(join(work, 'chMain01', 'alternative-1', 'moves.json')));
    const altText = readFileSync(join(work, 'chMain01', 'alternative-1', 'moves.txt'), 'utf8');
    assert.match(altText, /ALTERNATIVE READ AS DRILLED: the line asked about lies in his alternative 1\. Nc3 d5 2\. d4 c5 3\. e4/);
    assert.doesNotMatch(altText, /the same position is met with Bf4/, 'his alternative\'s first move is no TWO');
    assert.doesNotMatch(readFileSync(join(work, 'chMain01', 'moves.txt'), 'utf8'), /3\. e4 cxd4/, 'the drilled run reads no alternative');
    const all = readFileSync(join(work, 'moves.txt'), 'utf8');
    assert.match(all, /^The moves of ours added or changed since [0-9a-f]+ \(PLAN\.md §5\.266, Test, data\): 6 move\(s\) of ours added or changed since [0-9a-f]+: 5 in the trees, 1 in comment lines \(5 of them in his alternatives\), in 1 chapter\(s\): chMain01 \(chMain01\)\.\nALTERNATIVES \(PLAN\.md §5\.255, §5\.269\)/);
    const j = JSON.parse(readFileSync(join(work, 'moves.json'), 'utf8')) as { screened: { line: string }[]; moves: { alternative?: string }[] };
    assert.equal(j.moves.filter((m) => m.alternative).length, 5);
    assert.ok(j.screened.some((s) => s.line === '1. Nc3 d5 2. d4 c5 3. e4'), 'the first move screened');

    const third = await check();
    assert.equal(third.status, 0, third.stdout + third.stderr);
    assert.match(third.stdout, /SCREENED: every one is covered by a moves report\./);
  } finally {
    await srv.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('check: an alternative is no second move of ours and is named; targets.twoMoves read', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-alt-check-'));
  const srv = await standIn();
  try {
    // The other chapter reaches 1. Nc3 d5 2. d4 c5 and plays 3. dxc5 there: a real second move.
    const two = { chMain01: NOW, chOthr01: '1. Nc3 d5 2. d4 c5 3. dxc5' };
    const run = async (targets: Record<string, number>, chapters: Record<string, string>) => {
      const sub = mkdtempSync(join(dir, 'r-'));
      const { repo, sid } = studyRepo(sub, srv.address, chapters, targets);
      return runAsync([AUDIT, 'check', repo, '--study', sid], ENV, 60_000);
    };
    const alone = await run({}, { chMain01: NOW });
    assert.match(alone.stdout, /(?:^|\n)ok {4}one move a position: \d+ positions with a move of ours, 0 with two that are no choice \(by two chapters or two move orders; target at most 0\); 0 choice\(s\) [^\n]*; his 1 line\(s\) marked "\[ALTERNATIVE\]" left out of the count \(PLAN\.md §5\.255\), listed below/, alone.stdout + alone.stderr);
    assert.match(alone.stdout, /\nok {4}his alternatives: 1 line\(s\) of his marked "\[ALTERNATIVE\]"[^\n]*\n {8}after 1\. Nc3 d5 2\. d4 c5 \(chMain01\): e4\n/);

    const held = await run({}, two);
    assert.match(held.stdout, /(?:^|\n)MISS {2}one move a position: \d+ positions with a move of ours, 1 with two that are no choice \(by two chapters or two move orders; target at most 0\)[^\n]*\n {8}after 1\. Nc3 d5 2\. d4 c5 \(chMain01\): Bf4 \/ dxc5\n/, held.stdout + held.stderr);
    const allowed = await run({ twoMoves: 1 }, two);
    assert.match(allowed.stdout, /(?:^|\n)ok {4}one move a position: \d+ positions with a move of ours, 1 with two that are no choice \(by two chapters or two move orders; target at most 1\)/, allowed.stdout);
  } finally {
    await srv.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
