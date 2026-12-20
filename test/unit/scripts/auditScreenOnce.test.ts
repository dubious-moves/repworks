// One thorough way of choosing moves (PLAN.md §5.266, the owner's word of 2026-12-08): ChessDB's cache dropped only where an
// exploration can have changed it, a batch folder's kept d3 screen reused only where everything that decides it is the
// same, a batch's own moves screened by one command (`moves --since`), and the push check (`screened`).
//
// Each test fails when the code it covers is broken:
// - exploredAreasOf without the `changed: 0` rule, or reading a chapter of another study as missing → "explorations";
// - reusedRow ignoring the moves asked, the settings key, the age or a short row → "reusedRow";
// - practical.ts not taking a kept report's position (or asking it again) → "practical.ts --reuse";
// - changedMoves comparing by path, or leaving out a comment line's move → "changedMoves";
// - coverage counting a move screened with no Practical answer → "coverage";
// - moves --since screening a move not changed, or none in a comment line; screened not exiting 1 → "moves --since".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { Chess, type Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { fenKey } from '../../../src/core/explorer/search.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { chapterFileText } from '../../../src/core/pgn/write.ts';
import type { Chapter } from '../../../src/core/study/model.ts';
import { exploredAreasOf, staleRecords, type ExploreState } from '../../../scripts/audit/explore.ts';
import { reuseWords } from '../../../scripts/audit/moves.ts';
import { keptScreens, keptScreensAround } from '../../../scripts/audit/kept.ts';
import { changedMoves, coverage, moveId, ourMoves, screenedText, type ScreenedMove } from '../../../scripts/audit/since.ts';
import { sansOf } from '../../../scripts/audit/study.ts';
import { DEFAULT_SETTINGS, readKept, reusedRow, settingsKey, type KeptReport, type PositionResult } from '../../../scripts/practical-lib.ts';

const ROOT = new URL('../../../', import.meta.url).pathname;
const AUDIT = join(ROOT, 'scripts', 'audit', 'audit.ts');
const PRACTICAL = join(ROOT, 'scripts', 'practical.ts');
const posAfter = (line: string): Position => {
  const p = Chess.default();
  for (const s of sansOf(line)) p.play(parseSan(p, s)!);
  return p;
};
const fenAfter = (line: string) => makeFen(posAfter(line).toSetup());
const key4 = (line: string) => fenKey(fenAfter(line));
const chapterOf = (pgn: string, id: string): Chapter => {
  const parsed = parseChapterFile(`[Event "T: ${id}"]\n[StudyName "T"]\n[ChapterName "${id}"]\n[Orientation "white"]\n\n${pgn} *\n`, id);
  assert.ok(parsed.ok);
  return parsed.chapter;
};

/* ---- 1. ChessDB's cache: what an exploration makes stale ---- */

test('explorations: one that changed nothing makes nothing stale; a chapter of another study is read there; only one nowhere covers every position', () => {
  const mine = chapterOf('1. Nc3 d5 2. e4', 'Mine0001');
  const other = chapterOf('1. Nc3 g6 2. e4 Bg7 3. d4', 'Other001');
  const t = Date.parse('2026-12-06T08:55:58Z');
  const st = (name: string, chapter: string, changed: number): ExploreState => ({ v: 1, name, chapter, line: '', updated: new Date(t).toISOString(), runs: 1, targets: 1, explored: 1, left: 0, done: true, changed, behind: 0, refused: 0 });
  const find = (cid: string) => (cid === mine.id ? { chapter: mine } : cid === other.id ? { chapter: other, study: 'the study "Compare" (cmpStudy)' } : undefined);
  const made = exploredAreasOf([st('quiet', mine.id, 0), st('compare', other.id, 1), st('gone', 'Gone0001', 2)], find, () => []);
  assert.deepEqual(made.areas.map((a) => a.name), ['compare', 'gone'], 'the one that changed nothing has no area');
  assert.match(made.words[0]!, /^quiet \(changed nothing in ChessDB: no answer stale\)$/);
  assert.match(made.words[1]!, /^compare \(the chapter "Other001" of the study "Compare" \(cmpStudy\)\)$/);
  assert.match(made.words[2]!, /^gone \(its chapter Gone0001 is in no study of the data repo: every position, the old rule\)$/);
  const compare = made.areas[0]!;
  assert.ok(compare.covers(key4('1. Nc3 g6 2. e4')) && compare.covers(key4('1. Nc3 g6 2. e4 Bg7 3. d4 d6')), 'its positions and one move past them');
  assert.ok(!compare.covers(key4('1. Nc3 d5 2. e4')), "this study's other positions are not its");
  // End to end over a cache's records: only the exploration nowhere drops a record outside the compare chapter.
  const rec = (line: string) => JSON.stringify({ k: key4(line), t: t - 1, v: { status: 'ok' } });
  const onlyCompare = staleRecords([rec('1. Nc3 d5 2. e4'), rec('1. Nc3 g6 2. e4')].join('\n'), made.areas.slice(0, 1));
  assert.equal(onlyCompare.kept, 1);
  assert.deepEqual(onlyCompare.dropped, [{ name: 'compare', n: 1 }]);
  // The old rule stands for the one whose chapter is nowhere.
  assert.ok(made.areas[1]!.covers(key4('1. Nc3 d5 2. e4')));
});

/* ---- 2. A kept d3 screen reused where everything that decides it is the same ---- */

const KEY = settingsKey({ ...DEFAULT_SETTINGS, depth: 3 });
const row = (line: string, cands: [string, number, string?][], o: Partial<PositionResult> = {}): PositionResult => ({
  label: `screen: ${line}`,
  line,
  fen: fenAfter(line),
  settings: '',
  key: KEY,
  autoRows: true,
  candidates: cands.map(([san, value, stopped]) => ({ san, state: 'value', value, depth: 3, stopped: stopped ?? 'maxPly' }) as never),
  requests: { explorer: 0, chessdb: 0, explorer429: 0, chessdb429: 0 },
  seconds: 1,
  at: '2026-12-06T06:00:00.000Z',
  ...o,
});
const kept = (name: string, rows: PositionResult[], inputs: Record<string, string[]>): KeptReport => ({ name, report: { positions: rows }, inputs: new Map(Object.entries(inputs).map(([line, c]) => [key4(line), { candidates: c, rows: true }])) });

test('reusedRow: the same position, settings and moves asked, every row done, within the age; else run again', () => {
  const L = '1. Nc3 d5';
  const now = Date.parse('2026-12-08T12:00:00Z');
  const asked = { fen: fenAfter(L), candidates: ['e4', 'd4'], withRows: true as const };
  const a = kept('a/p3-screen_out.json', [row(L, [['e4', 50], ['d4', 52], ['Nf3', 51]])], { [L]: ['e4', 'd4'] });
  const got = reusedRow(asked, [a], { key: KEY, now, days: 14 });
  assert.ok('row' in got && got.from === 'a/p3-screen_out.json' && got.row.candidates.length === 3);
  // Another settings key (another depth, Maia, a local index for Lichess): never.
  assert.deepEqual(reusedRow(asked, [a], { key: settingsKey({ ...DEFAULT_SETTINGS, depth: 5 }), now, days: 14 }), { miss: 'none' });
  // Our move changed since the report (its inputs asked d4 and Bf4): run again.
  assert.deepEqual(reusedRow({ ...asked, candidates: ['e4', 'Bf4'] }, [a], { key: KEY, now, days: 14 }), { miss: 'changed' });
  // A move added (the siblings' move now asked too): run again, though the report happens to hold a row for it.
  assert.deepEqual(reusedRow({ ...asked, candidates: ['e4', 'd4', 'Nf3'] }, [a], { key: KEY, now, days: 14 }), { miss: 'changed' });
  // Without the app's rows where they were asked with them: another question.
  assert.deepEqual(reusedRow({ fen: asked.fen, candidates: ['e4', 'd4'] }, [a], { key: KEY, now, days: 14 }), { miss: 'changed' });
  // Older than the limit; 0 is no limit.
  assert.deepEqual(reusedRow(asked, [a], { key: KEY, now, days: 1 }), { miss: 'old' });
  assert.ok('row' in reusedRow(asked, [a], { key: KEY, now: now + 400 * 86_400_000, days: 0 }));
  // A row stopped short (budget): not done, run again.
  const short = kept('s/p3-screen_out.json', [row(L, [['e4', 50], ['d4', 55, 'budget']])], { [L]: ['e4', 'd4'] });
  assert.deepEqual(reusedRow(asked, [short], { key: KEY, now, days: 14 }), { miss: 'short' });
  // No inputs kept beside a report: the moves asked there are unknown, nothing taken.
  assert.deepEqual(reusedRow(asked, [{ name: 'x', report: a.report }], { key: KEY, now, days: 14 }), { miss: 'changed' });
  // The newest of two wins.
  const b = kept('b/p3-screen_out.json', [row(L, [['e4', 49], ['d4', 53]], { at: '2026-12-07T06:00:00.000Z' })], { [L]: ['e4', 'd4'] });
  const newest = reusedRow(asked, [a, b], { key: KEY, now, days: 14 });
  assert.ok('row' in newest && newest.from === 'b/p3-screen_out.json');
  // The counts in words, each report by its folder under the batch folders.
  assert.equal(
    reuseWords({ resumed: 0, asked: 3, local: 0, explorer: 0, chessdb: 0, reused: 5, reusedFrom: { '/x/notes/S/batches/recheck-a/screen/c1/p3-screen_out.json': 4, '/x/notes/S/batches/b2/screen/c1/p3-screen_out.json.gz': 1 }, reuseMissed: { none: 2, changed: 1, old: 0, short: 0 }, reuseDays: 14, reuseFiles: 2 }, 'notes/S/batches'),
    '5 from 2 kept report(s) (recheck-a/screen/c1: 4; b2/screen/c1: 1), not taken: 1 changed since their report (a move asked differs), 2 in no kept report at these settings, ',
  );
  assert.equal(reuseWords({ resumed: 0, asked: 3, local: 0, explorer: 0, chessdb: 0 }, 'notes/S/batches'), '', 'no kept report read: nothing said');
});

test('practical.ts --reuse: a position of a kept report (gzipped) taken and written to the report, nothing asked; a changed one run', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-reuse-'));
  try {
    const L = '1. Nc3 d5';
    const outKept = join(dir, 'kept', 'p3-screen_out.json.gz');
    mkdirSync(join(dir, 'kept'));
    writeFileSync(outKept, gzipSync(JSON.stringify({ positions: [row(L, [['e4', 50], ['d4', 52]], { at: new Date().toISOString() })] })));
    writeFileSync(join(dir, 'kept', 'p3-screen.json'), JSON.stringify([{ moves: L, candidates: ['e4'], rows: true }]));
    assert.equal(readKept(outKept)?.inputs?.get(key4(L))?.candidates.join(), 'e4');
    const positions = join(dir, 'positions.json');
    writeFileSync(positions, JSON.stringify([{ moves: L, candidates: ['e4'], rows: true }]));
    const out = join(dir, 'out.json');
    const summary = join(dir, 'summary.json');
    const run = spawnSync(process.execPath, [PRACTICAL, '--positions', positions, '--cache', join(tmpdir(), 'repworks-reuse-cache-unused'), '--out', out, '--depth', '3', '--summary', summary, '--reuse', outKept], { env: { ...process.env, LICHESS_TOKEN: '', REPWORKS_EXPLORER: '' }, encoding: 'utf8', timeout: 60_000 });
    const sum = JSON.parse(readFileSync(summary, 'utf8')) as { reused: number; asked: number; resumed: number; reusedFrom: Record<string, number>; code: number };
    assert.equal(sum.code, 0, run.stderr);
    assert.equal(sum.reused, 1);
    assert.equal(sum.asked, 0, 'nothing asked');
    assert.deepEqual(sum.reusedFrom, { [outKept]: 1 });
    assert.deepEqual((JSON.parse(readFileSync(out, 'utf8')) as { positions: PositionResult[] }).positions.map((p) => p.candidates.map((c) => c.san)), [['e4', 'd4']]);
    // A second run resumes from its own report; the kept one is not read for it.
    spawnSync(process.execPath, [PRACTICAL, '--positions', positions, '--cache', join(tmpdir(), 'repworks-reuse-cache-unused'), '--out', out, '--depth', '3', '--summary', summary, '--reuse', outKept], { env: { ...process.env, LICHESS_TOKEN: '', REPWORKS_EXPLORER: '' }, encoding: 'utf8', timeout: 60_000 });
    const again = JSON.parse(readFileSync(summary, 'utf8')) as { reused: number; resumed: number };
    assert.deepEqual([again.reused, again.resumed], [0, 1]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/* ---- 3, 4. A batch's own moves, and the check ---- */

test('changedMoves: by position and move, the trees and the comment lines; a line moved or reached by another order is not new', () => {
  const before = [chapterOf('1. Nc3 d5 2. e4 dxe4 3. Nxe4', 'Chap0001'), chapterOf('1. Nc3 e5 2. Nf3', 'Chap0002')];
  // Now: 3. Nxe4 replaced by 3. d3; a comment line adds 2... d4 3. Nce2; the 1... e5 line moved to the first chapter by
  // another order is not new; 1... c5 2. g3 is new in the second.
  const after = [chapterOf('1. Nc3 d5 (1... e5 2. Nf3) 2. e4 dxe4 { (2... d4 3. Nce2) } 3. d3', 'Chap0001'), chapterOf('1. Nc3 c5 2. g3', 'Chap0002')];
  const got = changedMoves(after, before);
  assert.deepEqual(got.map((m) => [m.cid, m.line, m.where]), [
    ['Chap0001', '1. Nc3 d5 2. e4 dxe4 3. d3', 'tree'],
    ['Chap0001', '1. Nc3 d5 2. e4 d4 3. Nce2', 'comment'],
    ['Chap0002', '1. Nc3 c5 2. g3', 'tree'],
  ]);
  assert.equal(got[1]!.comment, '1. Nc3 d5 2. e4 dxe4');
  // A move of ours a comment shows beside the tree's (an alternative shown) is not ours.
  assert.ok(!ourMoves([chapterOf('1. Nc3 d5 2. e4 { (2. d4) }', 'Chap0003')]).some((m) => m.san === 'd4'));
  // coverage: screened with Practical's answer covers it; screened with none does not, and says so.
  const s = (m: (typeof got)[number], practical: ScreenedMove['practical']): ScreenedMove => ({ cid: m.cid, key: m.key, san: m.san, line: m.line, where: m.where, practical });
  const c = coverage(got, [s(got[0]!, 'holds'), s(got[1]!, 'not run')]);
  assert.deepEqual(c.covered.map((m) => m.line), ['1. Nc3 d5 2. e4 dxe4 3. d3']);
  assert.deepEqual(c.missing.map((m) => [m.line, m.why]), [
    ['1. Nc3 d5 2. e4 d4 3. Nce2', 'screened, but with no Practical d3 answer there (NOT RUN, or --no-practical-screen)'],
    ['1. Nc3 c5 2. g3', 'no moves report in the folder screened it'],
  ]);
  assert.match(screenedText({ since: 'abc1234', dir: 'B', reports: 1, older: 0, moves: got, missing: c.missing }), /NOT SCREENED: 2 move\(s\)[\s\S]*\n {2}1\. Nc3 d5 2\. e4 d4 3\. Nce2 {2}\(Chap0001, in the comment at 1\. Nc3 d5 2\. e4 dxe4\): screened, but/);
  assert.equal(moveId(got[0]!.key, 'd3+'), moveId(got[0]!.key, 'd3'), 'marks aside');
});

async function serve(handle: (req: IncomingMessage, res: ServerResponse) => void): Promise<{ address: string; close(): Promise<void> }> {
  const server: Server = createServer(handle);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  return {
    address: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: () => {
      server.closeAllConnections();
      return new Promise<void>((r) => server.close(() => r()));
    },
  };
}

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

// practical.ts's part of the contract: --positions, --out (resumed), --depth, --summary, --reuse (counted); a value a candidate.
const STUB = `
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolvePosition } from ${JSON.stringify(join(ROOT, 'scripts', 'practical-lib.ts'))};
const args = process.argv.slice(2);
const get = (k) => args[args.indexOf(k) + 1];
const depth = Number(get('--depth'));
const inputs = JSON.parse(readFileSync(get('--positions'), 'utf8'));
const out = get('--out');
const report = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : { positions: [] };
const reuse = args.flatMap((a, i) => (a === '--reuse' ? [args[i + 1]] : []));
for (const input of inputs) {
  const p = resolvePosition(input);
  report.positions.push({ label: p.label, line: p.line, fen: p.fen, key: 'stub' + depth, settings: '', autoRows: !!input.rows, candidates: p.candidates.map((san) => ({ san, state: 'value', value: 50, depth, stopped: 'maxPly' })), requests: { explorer: 0, chessdb: 0, explorer429: 0, chessdb429: 0 }, seconds: 0, at: '' });
}
writeFileSync(out, JSON.stringify(report));
const n = inputs.length;
writeFileSync(get('--summary'), JSON.stringify({ positions: n, resumed: 0, asked: n, local: 0, explorer: 0, chessdb: 0, code: 0, reused: 0, reusedFrom: {}, reuseMissed: { none: n }, reuseDays: 14, reuseFiles: reuse.length }));
appendFileSync(process.env.STUB_LOG, JSON.stringify({ depth, inputs, reuse }) + '\\n');
`;

test('moves --since: the moves added or changed, comment lines included, in every chapter; screened names what no report covers (exit 1), then 0', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-since-'));
  const srv = await serve((req, res) => {
    const u = new URL(req.url ?? '/', 'http://x');
    if (u.pathname === '/info') return res.end(JSON.stringify({ id: 'test.pgn@1', source: 'test.pgn', created: '2026-12-08T00:00:00Z', filter: { speeds: ['blitz', 'rapid', 'classical'], ratings: [1600, 1800, 2000, 2200, 2500] }, plies: 30, minGames: 1, positions: 1, games: 1 }));
    if (u.pathname === '/lichess') return res.end(JSON.stringify({ white: 0, draws: 0, black: 0, moves: [] }));
    res.end('{}');
  });
  try {
    const env = { ...process.env, LICHESS_TOKEN: '', REPWORKS_EXPLORER: '', REPWORKS_EXIT_WATCHDOG_MS: '', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
    const repo = join(dir, 'data');
    const sid = 'Study001';
    const file = (path: string, text: string) => {
      mkdirSync(join(repo, path, '..'), { recursive: true });
      writeFileSync(join(repo, path), text);
    };
    const put = (cid: string, pgn: string) => file(`studies/${sid}/${cid}.pgn`, chapterFileText(chapterOf(pgn, cid)));
    file('repworks.json', '{ "format": 1 }\n');
    file(`studies/${sid}/study.json`, `${JSON.stringify({ format: 1, id: sid, name: 'Test', kind: 'repertoire', chapters: ['chMain01', 'chSide01'] })}\n`);
    put('chMain01', '1. Nc3 d5 2. e4 dxe4 3. Nxe4');
    put('chSide01', '1. Nc3 e5 2. Nf3');
    file(`notes/${sid}/audit.json`, `${JSON.stringify({ v: 1, study: sid, chapters: { chMain01: { depth: 2 }, chSide01: { depth: 2 } }, subtrees: {}, targets: {}, exceptions: [], flags: [], explorer: srv.address, practical: ['--no-equal'] })}\n`);
    spawnSync('git', ['-C', repo, 'init', '-q'], { env });
    spawnSync('git', ['-C', repo, 'add', '-A'], { env });
    spawnSync('git', ['-C', repo, 'commit', '-q', '-m', 'session: the study'], { env });
    const base = spawnSync('git', ['-C', repo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
    // The batch, by hand in the working tree: 3. Nxe4 replaced by 3. d3, a comment line's 3. Nce2; the other chapter unchanged.
    put('chMain01', '1. Nc3 d5 2. e4 dxe4 { (2... d4 3. Nce2) } 3. d3');
    // A kept report of an earlier batch, at the screen's depth, so its folder is passed on (the stand-in counts it).
    mkdirSync(join(repo, 'notes', sid, 'batches', 'old-batch', 'screen'), { recursive: true });
    writeFileSync(join(repo, 'notes', sid, 'batches', 'old-batch', 'screen', 'p3-screen_out.json'), '{"positions":[]}');
    const stub = join(dir, 'stub-practical.mjs');
    writeFileSync(stub, STUB);
    const log = join(dir, 'stub.log');
    const batch = join(repo, 'notes', sid, 'batches', 'b1');
    const work = join(batch, 'since');
    const stubEnv = { ...env, REPWORKS_PRACTICAL: stub, STUB_LOG: log };
    const check = () => runAsync([AUDIT, 'screened', repo, '--study', sid, '--since', base, '--dir', batch], stubEnv);
    // Before any moves run: both named, exit 1.
    const first = await check();
    assert.equal(first.status, 1, first.stderr);
    assert.match(first.stdout, /Moves of ours added or changed since [0-9a-f]+: 2 \(1 in the trees, 1 in comment lines\)/);
    assert.match(first.stdout, /NOT SCREENED: 2 move\(s\)/);
    assert.match(first.stdout, /\n {2}1\. Nc3 d5 2\. e4 dxe4 3\. d3 {2}\(chMain01[^)]*\): no moves report in the folder screened it/);
    assert.match(first.stdout, /\n {2}1\. Nc3 d5 2\. e4 d4 3\. Nce2 {2}\(chMain01, in the comment at 1\. Nc3 d5 2\. e4 dxe4\)/);
    // moves --since: only those two, at their positions, d3 with the panel's rows; no --chapter needed.
    const got = await runAsync([AUDIT, 'moves', repo, '--study', sid, '--since', base, '--cache', join(dir, 'cache'), '--sf-cache', join(dir, 'sf'), '--dir', work, '--chessdb-offline', '--nodes', '20000', '--engines', '2'], stubEnv);
    assert.ok(got.status === 0 || got.status === 1, got.stderr);
    const runs = readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { depth: number; inputs: { moves: string; candidates: string[]; rows?: boolean }[]; reuse: string[] });
    const d3 = runs.filter((r) => r.depth === 3);
    assert.deepEqual(d3.flatMap((r) => r.inputs.map((p) => [p.moves, p.candidates, p.rows])), [['1. Nc3 d5 2. e4 dxe4', ['d3'], true], ['1. Nc3 d5 2. e4 d4', ['Nce2'], true]]);
    assert.ok(d3[0]!.reuse.some((f) => f.endsWith(join('old-batch', 'screen', 'p3-screen_out.json'))), 'the kept report passed on');
    assert.ok(!d3[0]!.reuse.some((f) => f.startsWith(work)), "its own folder's report is its own, not a kept one");
    assert.ok(existsSync(join(work, 'chMain01', 'moves.txt')) && !existsSync(join(work, 'chSide01')), 'only the chapter changed');
    const all = readFileSync(join(work, 'moves.txt'), 'utf8');
    assert.match(all, /^The moves of ours added or changed since [0-9a-f]+ \(PLAN\.md §5\.266, Test, data\): 2 move\(s\) of ours added or changed since [0-9a-f]+: 1 in the trees, 1 in comment lines, in 1 chapter\(s\): chMain01 \(chMain01\)\./);
    assert.match(all, /the moves of ours added or changed since [0-9a-f]+, 1 in the tree and 1 in comment lines/);
    assert.match(readFileSync(join(work, 'moves-parts.txt'), 'utf8'), /Practical d3 screen +\d+ s +0 +2 +2 position\(s\): 0 already in the report, 0 from 1 kept report\(s\), not taken: 2 in no kept report at these settings, 2 run/);
    assert.ok(existsSync(join(work, 'moves-steps.log')) && existsSync(join(work, 'practical', 'p3-screen_out.json')), 'one steps log and one Practical folder');
    // Now the check passes.
    const second = await check();
    assert.equal(second.status, 0, second.stdout + second.stderr);
    assert.match(second.stdout, /SCREENED: every one is covered by a moves report\./);
    // Another move added afterwards is named again.
    put('chMain01', '1. Nc3 d5 (1... c6 2. d4) 2. e4 dxe4 { (2... d4 3. Nce2) } 3. d3');
    const third = await check();
    assert.equal(third.status, 1);
    assert.match(third.stdout, /NOT SCREENED: 1 move\(s\)[\s\S]*1\. Nc3 c6 2\. d4 {2}\(chMain01/);
  } finally {
    await srv.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the kept reports of the run's own batch folder are read when the checkout is a scratch without it (trial-ne2-2026-12-20)", () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-kept-'));
  try {
    // The scratch's batch folders hold an older batch; the batch's own work is untracked in the main checkout.
    const scratchBatches = join(dir, 'scratch', 'notes', 'S', 'batches');
    const mainBatch = join(dir, 'data', 'notes', 'S', 'batches', 'trial');
    for (const d of [join(scratchBatches, 'old', 'screen', 'practical'), join(mainBatch, 'since', 'practical'), join(mainBatch, 'since-fix', 'practical')]) mkdirSync(d, { recursive: true });
    writeFileSync(join(scratchBatches, 'old', 'screen', 'practical', 'p3-screen_out.json'), '{}');
    writeFileSync(join(mainBatch, 'since', 'practical', 'p3-screen_out.json.gz'), '');
    writeFileSync(join(mainBatch, 'since-fix', 'practical', 'p3-screen_out.json'), '{}');
    const fix = join(mainBatch, 'since-fix');
    // The second run (--dir since-fix): the first run's since/ is read, its own folder is not.
    const got = keptScreensAround(scratchBatches, 3, [join(fix, 'chMain01'), join(fix, 'practical'), fix]);
    assert.deepEqual(got, [join(mainBatch, 'since', 'practical', 'p3-screen_out.json.gz'), join(scratchBatches, 'old', 'screen', 'practical', 'p3-screen_out.json')]);
    // Before the fix only the scratch's batch folders were read.
    assert.deepEqual(keptScreens(scratchBatches, 3, [fix]), [join(scratchBatches, 'old', 'screen', 'practical', 'p3-screen_out.json')]);
    // A --dir outside any batch folder: its parent is not walked.
    const loose = join(dir, 'tmpwork');
    assert.deepEqual(keptScreensAround(scratchBatches, 3, [loose, join(loose, 'practical'), loose]), [join(scratchBatches, 'old', 'screen', 'practical', 'p3-screen_out.json')]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
