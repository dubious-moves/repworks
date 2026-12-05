// Practical d3 in pass 1's screen, and two faults beside it (PLAN.md §5.256): the screen's positions and its reading
// (PRACTICAL, named rows), `moves` end to end with a stand-in for practical.ts (no search, no ChessDB asked), a process that
// cannot end by itself ended by its watchdog, and a likely reply a sentence of the comment shows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Chess, type Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { fenKey } from '../../../src/core/explorer/search.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { chapterFileText } from '../../../src/core/pgn/write.ts';
import { classOf, type MoveRow } from '../../../scripts/audit/difficulty.ts';
import type { Inventory, Row } from '../../../scripts/audit/inventory.ts';
import { beyondText, judgeCheck, judgeCheckText, judgeRows, WIDTH_DEFAULT, type JudgeIn, type PracticalPosition } from '../../../scripts/audit/judge.ts';
import { movesText, PRACTICAL_GAP, screenPositions, screenRead } from '../../../scripts/audit/moves.ts';
import { parseAuditState } from '../../../scripts/audit/state.ts';
import { shownInSentence } from '../../../scripts/audit/sentence.ts';
import { parseSteps } from '../../../scripts/audit/steps.ts';
import { sansOf } from '../../../scripts/audit/study.ts';
import { watchdogMs, WATCHDOG_MS } from '../../../scripts/exit.ts';

const ROOT = new URL('../../../', import.meta.url).pathname;
const AUDIT = join(ROOT, 'scripts', 'audit', 'audit.ts');
const posAfter = (line: string): Position => {
  const p = Chess.default();
  for (const s of sansOf(line)) p.play(parseSan(p, s)!);
  return p;
};
const fen4 = (line: string) => fenKey(makeFen(posAfter(line).toSetup()));

/* ---- the screen's positions and reading ---- */

test('the screen: one entry a position, the panel\'s own rows and our move(s); two move orders into it are one', () => {
  const got = screenPositions([
    { before: '', ours: 'Nc3' },
    { before: '1. Nc3 d5 2. d4 Nf6', ours: 'Bf4' },
    // 1. d4 d5 2. Nc3 Nf6 reaches the same position: one entry, its move added.
    { before: '1. d4 d5 2. Nc3 Nf6', ours: 'Bg5' },
    { before: '1. d4 d5 2. Nc3 Nf6', ours: 'Bf4+' },
  ]);
  assert.deepEqual(got.map((p) => [p.moves, p.candidates, p.rows]), [['', ['Nc3'], true], ['1. Nc3 d5 2. d4 Nf6', ['Bf4', 'Bg5'], true]]);
  assert.equal(got[0]!.label, 'screen: the start');
});

const report = (line: string, candidates: PracticalPosition['candidates']): PracticalPosition => ({ line, fen: makeFen(posAfter(line).toSetup()), candidates });

test('the screen reads PRACTICAL from 3 points above ours; a row not complete or UNVALUED is named, not flagged on its own', () => {
  const L = '1. Nc3 d5';
  const at = (cands: PracticalPosition['candidates'], o = {}) => screenRead([report(L, cands)], L, 'e4', o);
  // Flagged: d4 3.0 above ours (the bar is "3 or more"); Nf3 above it too but UNVALUED, so not among the others.
  const flag = at([{ san: 'e4', value: 50, depth: 3, stopped: 'maxPly' }, { san: 'd4', value: 53, depth: 3, stopped: 'maxPly' }, { san: 'Nf3', value: 60, unvalued: 0.4 }]);
  assert.equal(flag.kind, 'flag');
  assert.deepEqual(flag.kind === 'flag' && flag.others, ['d4']);
  assert.match(flag.kind === 'flag' ? flag.text : '', /^Practical d3: d4 53\.0 against ours e4 50\.0 \(3\.0 ahead; the bar 3\)$/);
  // Control: 2.9 above holds; the bar from audit.json or a flag moves it.
  assert.equal(at([{ san: 'e4', value: 50 }, { san: 'd4', value: 52.9 }]).kind, 'holds');
  assert.equal(at([{ san: 'e4', value: 50 }, { san: 'd4', value: 52.9 }], { gap: 2.5 }).kind, 'flag');
  assert.equal(PRACTICAL_GAP, 3);
  // Ours UNVALUED: named, no gap read; ours stopped short by its budget: named NOT COMPLETE.
  const unvalued = at([{ san: 'e4', value: 45, unvalued: 0.5 }, { san: 'd4', value: 55 }]);
  assert.deepEqual(unvalued, { kind: 'named', text: 'Practical d3: ours, e4 45.0, UNVALUED 50%: no gap read' });
  assert.match((at([{ san: 'e4', value: 45, stopped: 'budget', depth: 1 }, { san: 'd4', value: 55 }]) as { text: string }).text, /NOT COMPLETE \(stopped: budget at d1\)/);
  // An other that would lead by the gap but is not complete: named, not flagged.
  const short = at([{ san: 'e4', value: 50 }, { san: 'd4', value: 55, state: 'error', reason: 'no games' }]);
  assert.deepEqual(short, { kind: 'named', text: 'Practical d3: d4 55.0 error (no games) would lead ours e4 50.0 by 5.0, not read' });
  // Found by the position whatever the move order that asked; nothing there: not run.
  assert.equal(screenRead([report('1. Nc3 d5 2. d4 Nf6', [{ san: 'Bf4', value: 50 }, { san: 'Bg5', value: 54 }])], '1. d4 d5 2. Nc3 Nf6', 'Bf4').kind, 'flag');
  assert.deepEqual(screenRead([], L, 'e4'), { kind: 'not run' });
  // The table names them under the rows.
  assert.match(movesText([], { chapter: 'x', moves: 1, settings: [], named: [{ line: '1. Nc3 d5 2. e4', text: 'Practical d3: ours, e4 45.0, UNVALUED 50%: no gap read' }] }), /Named by the Practical screen, not flagged on their own \(a row not complete or UNVALUED at its depth; PLAN\.md §5\.256\): 1\n {8}1\. Nc3 d5 2\. e4: Practical d3: ours, e4 45\.0/);
});

test('audit.json\'s screen.practicalGap: a number above 0', () => {
  const base = { v: 1, study: 'Study001', chapters: {}, subtrees: {}, targets: {}, exceptions: [], flags: [] };
  assert.ok(parseAuditState(JSON.stringify({ ...base, screen: { practicalGap: 4 } })).ok);
  assert.ok(!parseAuditState(JSON.stringify({ ...base, screen: { practicalGap: 0 } })).ok);
  assert.ok(!parseAuditState(JSON.stringify({ ...base, screen: 3 })).ok);
});

/* ---- moves end to end, with a stand-in for practical.ts ---- */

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

// practical.ts's part of the contract: --positions, --out (resumed), --depth, --summary; a report entry a position.
const STUB = `
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolvePosition } from ${JSON.stringify(join(ROOT, 'scripts', 'practical-lib.ts'))};
import { fenKey } from ${JSON.stringify(join(ROOT, 'src', 'core', 'explorer', 'search.ts'))};
const args = process.argv.slice(2);
const get = (k) => args[args.indexOf(k) + 1];
const depth = Number(get('--depth'));
const inputs = JSON.parse(readFileSync(get('--positions'), 'utf8'));
const table = JSON.parse(process.env.STUB_TABLE)[depth] ?? {};
const out = get('--out');
const report = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : { positions: [] };
for (const input of inputs) {
  const p = resolvePosition(input);
  const rows = table[fenKey(p.fen)] ?? [];
  const cands = input.rows ? [...rows] : rows.filter((r) => p.candidates.includes(r.san));
  for (const c of p.candidates) if (!cands.some((x) => x.san === c)) cands.push({ san: c, value: 50 });
  report.positions.push({ label: p.label, line: p.line, fen: p.fen, key: 'stub' + depth, settings: '', autoRows: !!input.rows, candidates: cands.map((c) => ({ state: 'value', depth, stopped: 'maxPly', ...c })), requests: { explorer: 0, chessdb: 2, explorer429: 0, chessdb429: 0, local: 3 }, seconds: 0, at: '' });
}
writeFileSync(out, JSON.stringify(report));
const n = inputs.length;
writeFileSync(get('--summary'), JSON.stringify({ positions: n, resumed: 0, asked: n, local: 3 * n, explorer: 0, chessdb: 2 * n, chessdbLimited: 0, code: 0 }));
appendFileSync(process.env.STUB_LOG, JSON.stringify({ depth, inputs, args }) + '\\n');
// It says 0 in its summary and exits 1: the code is read from the summary (a run its watchdog ended on Windows reads 1).
process.exit(1);
`;

test('moves: Practical d3 at every position with a move of ours, PRACTICAL on to d5 and d7, named rows, its own part; --no-practical-screen', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-screen-'));
  const srv = await serve((req, res) => {
    const u = new URL(req.url ?? '/', 'http://x');
    if (u.pathname === '/info') return res.end(JSON.stringify({ id: 'test.pgn@1', source: 'test.pgn', created: '2026-12-05T00:00:00Z', filter: { speeds: ['blitz', 'rapid', 'classical'], ratings: [1600, 1800, 2000, 2200, 2500] }, plies: 30, minGames: 1, positions: 1, games: 1 }));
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
    const parsed = parseChapterFile('[Event "Test: Main"]\n[StudyName "Test"]\n[ChapterName "Main"]\n[Orientation "white"]\n\n1. Nc3 d5 2. e4 dxe4 (2... d4 3. Nce2) 3. Nxe4 *\n', 'chMain01');
    assert.ok(parsed.ok);
    file('repworks.json', '{ "format": 1 }\n');
    file(`studies/${sid}/study.json`, `${JSON.stringify({ format: 1, id: sid, name: 'Test', kind: 'repertoire', chapters: ['chMain01'] })}\n`);
    file(`studies/${sid}/chMain01.pgn`, chapterFileText(parsed.chapter));
    file(`notes/${sid}/audit.json`, `${JSON.stringify({ v: 1, study: sid, chapters: { chMain01: { depth: 2 } }, subtrees: {}, targets: {}, exceptions: [], flags: [], explorer: srv.address, practical: ['--no-equal'] })}\n`);
    spawnSync('git', ['-C', repo, 'init', '-q'], { env });
    spawnSync('git', ['-C', repo, 'add', '-A'], { env });
    spawnSync('git', ['-C', repo, 'commit', '-q', '-m', 'session: the study'], { env });
    const stub = join(dir, 'stub-practical.mjs');
    writeFileSync(stub, STUB);
    const log = join(dir, 'stub.log');
    const table = {
      3: {
        [fen4('')]: [{ san: 'Nc3', value: 52 }, { san: 'e4', value: 54 }],
        [fen4('1. Nc3 d5')]: [{ san: 'e4', value: 50 }, { san: 'd4', value: 55 }, { san: 'Nf3', value: 57, unvalued: 0.4 }],
        [fen4('1. Nc3 d5 2. e4 d4')]: [{ san: 'Nce2', value: 48, unvalued: 0.5 }, { san: 'Ne4', value: 47 }],
        [fen4('1. Nc3 d5 2. e4 dxe4')]: [{ san: 'Nxe4', value: 51 }, { san: 'd3', value: 55, stopped: 'budget', depth: 1 }],
      },
      5: { [fen4('1. Nc3 d5')]: [{ san: 'e4', value: 50 }, { san: 'd4', value: 56 }] },
      7: { [fen4('1. Nc3 d5')]: [{ san: 'e4', value: 50 }, { san: 'd4', value: 56 }] },
    };
    const work = join(dir, 'work');
    const args = [AUDIT, 'moves', repo, '--study', sid, '--chapter', 'chMain01', '--cache', join(dir, 'cache'), '--sf-cache', join(dir, 'sf'), '--dir', work, '--chessdb-offline', '--nodes', '20000', '--engines', '2'];
    const stubEnv = { ...env, REPWORKS_PRACTICAL: stub, STUB_TABLE: JSON.stringify(table), STUB_LOG: log };
    const got = await runAsync(args, stubEnv);
    assert.ok(got.status === 0 || got.status === 1, got.stderr);
    const runs = readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { depth: number; inputs: { moves: string; candidates: string[]; rows?: boolean }[]; args: string[] });
    // The screen first, at d3, at the four positions with a move of ours, each with the panel's rows and our move; the study's flags carried.
    assert.equal(runs[0]!.depth, 3);
    assert.deepEqual(runs[0]!.inputs.map((p) => [p.moves, p.candidates, p.rows]), [['', ['Nc3'], true], ['1. Nc3 d5', ['e4'], true], ['1. Nc3 d5 2. e4 dxe4', ['Nxe4'], true], ['1. Nc3 d5 2. e4 d4', ['Nce2'], true]]);
    assert.ok(runs[0]!.args.includes('--no-equal') && runs[0]!.args.includes('--explorer'), runs[0]!.args.join(' '));
    // The flagged position goes on to d5 and d7 with d4, as every flag does.
    const d5 = runs.find((r) => r.depth === 5)!;
    assert.ok(d5.inputs.some((p) => p.moves === '1. Nc3 d5' && p.candidates[0] === 'e4' && p.candidates.includes('d4')), JSON.stringify(d5.inputs));
    assert.ok(runs.some((r) => r.depth === 7 && r.inputs.some((p) => p.moves === '1. Nc3 d5')));
    const text = readFileSync(join(work, 'moves.txt'), 'utf8');
    assert.match(text, /flagged: (?:[^\n]*; )?PRACTICAL Practical d3: d4 55\.0 against ours e4 50\.0 \(5\.0 ahead; the bar 3\)/);
    assert.match(text, /Practical screen \(§5\.256\): d3 at 4 position\(s\) with a move of ours .*PRACTICAL where another candidate is 3\+ points above ours: 1 flagged, 2 named below/);
    assert.match(text, /1\. Nc3 d5 2\. e4 d4 3\. Nce2: Practical d3: ours, Nce2 48\.0, UNVALUED 50%: no gap read/);
    assert.match(text, /1\. Nc3 d5 2\. e4 dxe4 3\. Nxe4: Practical d3: d3 55\.0 NOT COMPLETE \(stopped: budget at d1\) would lead ours Nxe4 51\.0 by 4\.0, not read/);
    assert.doesNotMatch(text, /PRACTICAL Practical d3: e4 54/, 'the start holds: 2 points');
    // Its own row in moves-parts.txt, its steps in moves-steps.log; the code from the stand-in's summary (it exited 1).
    const parts = readFileSync(join(work, 'moves-parts.txt'), 'utf8');
    assert.match(parts, /^ {2}Practical d3 screen +\d+ s +0 +4 +4 position\(s\): 0 already in the report, 4 run; requests: 12 local explorer, 0 Lichess explorer, 8 ChessDB \(0 refused for its rate limit and asked again\)$/m);
    assert.ok(parseSteps(readFileSync(join(work, 'moves-steps.log'), 'utf8')).steps.some((s) => s.name === 'moves/Practical-d3-screen' && s.end !== undefined));
    assert.doesNotMatch(got.stderr, /Practical exited/, 'the code is the one it set, from its summary');
    // Off for one run: no screen run, no row, the head says so.
    rmSync(log);
    const off = await runAsync([...args, '--no-practical-screen'], stubEnv);
    assert.ok(off.status === 0 || off.status === 1, off.stderr);
    assert.ok(!existsSync(log) || !readFileSync(log, 'utf8').split('\n').some((l) => l && (JSON.parse(l) as { depth: number }).depth === 3));
    assert.match(readFileSync(join(work, 'moves.txt'), 'utf8'), /Practical screen: NOT RUN \(--no-practical-screen\)\./);
    assert.doesNotMatch(readFileSync(join(work, 'moves-parts.txt'), 'utf8'), /Practical d3 screen/);
  } finally {
    await srv.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

/* ---- a process that cannot end by itself (fault 7) ---- */

test('the exit watchdog: on Windows by default, elsewhere where REPWORKS_EXIT_WATCHDOG_MS says', () => {
  assert.equal(watchdogMs({}, 'win32'), WATCHDOG_MS);
  assert.equal(watchdogMs({}, 'linux'), 0);
  assert.equal(watchdogMs({ REPWORKS_EXIT_WATCHDOG_MS: '1500' }, 'linux'), 1500);
  assert.equal(watchdogMs({ REPWORKS_EXIT_WATCHDOG_MS: '0' }, 'win32'), 0);
});

test('a process whose one thread is held after its work (a native call, Node\'s shutdown) is ended by its watchdog, the code it set said', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-exit-'));
  try {
    const script = join(dir, 'held.mjs');
    // The ending lets go of what holds threads, and that call never returns: no timer of the process can run any more.
    writeFileSync(script, `import { exitWhenWritten } from ${JSON.stringify(join(ROOT, 'scripts', 'exit.ts'))};\nprocess.stderr.write('work done\\n');\nexitWhenWritten(3, process.argv[2] === 'held' ? async () => { for (;;) {} } : async () => undefined);\n`);
    const t0 = Date.now();
    const held = await runAsync([script, 'held'], { ...process.env, REPWORKS_EXIT_WATCHDOG_MS: '1500' }, 30_000);
    assert.ok(Date.now() - t0 < 15_000, `ended in ${Date.now() - t0} ms`);
    assert.notEqual(held.status, 0);
    assert.match(held.stderr, /exit: the process \(pid \d+\) was still running 2 s after its work ended; the last step of its ending it reached: the output written; letting go of what holds threads \(ONNX sessions, engines, fetch sockets\)\. Ended from outside by its watchdog \(PLAN\.md §5\.256\); the code it had set was 3\./);
    // Control: without the watchdog it is still running when the test gives up on it.
    const without = await runAsync([script, 'held'], { ...process.env, REPWORKS_EXIT_WATCHDOG_MS: '0' }, 6_000);
    assert.equal(without.status, null, 'killed by the test: nothing in the process could end it');
    // A clean ending keeps its code, and the watchdog says nothing.
    const clean = await runAsync([script], { ...process.env, REPWORKS_EXIT_WATCHDOG_MS: '1500' }, 30_000);
    assert.equal(clean.status, 3);
    assert.equal(clean.stderr, 'work done\n');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/* ---- a likely reply a sentence shows (fault 8) ---- */

test('a sentence that names the reply and our answer shows it: numbered, a capture, the walk\'s move; a bare square is no move', () => {
  const B = '1. d4 Nf6 2. Nc3 e6 3. Nf3 Bb4 4. Bd2 O-O 5. e3 b6 6. Bd3';
  const pos = posAfter(B);
  // 6... Bxc3 7. Bxc3: ours a capture, numbered.
  assert.deepEqual(shownInSentence('A quiet set-up. 6... Bxc3 is met by 7. Bxc3, keeping the pair.', pos, 'Bxc3'), { sentence: '6... Bxc3 is met by 7. Bxc3, keeping the pair.', ours: 'Bxc3' });
  assert.equal(shownInSentence('After ...Bxc3 we take back with Bxc3.', pos, 'Bxc3')?.ours, 'Bxc3');
  // A pawn move counts numbered or as the walk's move; a bare square does not.
  assert.equal(shownInSentence('6... Bb7 is met by 7. O-O.', pos, 'Bb7')?.ours, 'O-O');
  assert.equal(shownInSentence('6... Bb7 and the bishop eyes e4 from afar.', pos, 'Bb7'), undefined);
  assert.equal(shownInSentence('6... Bb7 and then a3 asks the question.', pos, 'Bb7', 'a3')?.ours, 'a3');
  assert.equal(shownInSentence('6... Bb7 7. a3 asks the question.', pos, 'Bb7')?.ours, 'a3');
  // Another reply named, or the reply alone: no.
  assert.equal(shownInSentence('6... Ba6 is met by 7. Bxa6.', pos, 'Bb7'), undefined);
  assert.equal(shownInSentence('Black often plays 6... Bb7 here.', pos, 'Bb7'), undefined);
  // A clickable line in parentheses is a line, read by the comment lines, not a sentence.
  assert.equal(shownInSentence('Develop (6... Bb7 7. O-O).', pos, 'Bb7'), undefined);
});

test('judge --check: a likely reply a sentence of the comment shows is listed apart, not as one to show (fault 8)', () => {
  const NF3 = '1. Nc3 d5 2. d4 Bf5 3. f3 c6 4. e4 dxe4 5. fxe4 Bg6 6. Nf3';
  const reply = (san: string, share: number, reachAll: number) => ({ san, share, games: 100, reach: reachAll, reachAll, ours: ['Bd3'], below: 1, single: true, common: false, owner: false, comment: '' });
  const row = (line: string, replies: ReturnType<typeof reply>[]): Row => ({ chapter: 'Main', path: sansOf(line), line, games: 1000, reach: 0, reachAll: 0, replies, uncovered: [] }) as Row;
  const move = (line: string, expLoss: number): MoveRow => ({ path: sansOf(line), line, pFind: 0.5, expLoss, cls: classOf(expLoss), ours: 50, behind: 0, natural: [] });
  const lineText = (p: readonly string[]) => p.map((s, i) => (i % 2 ? s : `${i / 2 + 1}. ${s}`)).join(' ');
  const beyond = [{ path: sansOf(`${NF3} e6`), line: `${NF3} e6`, share: 0.58, games: 5000, reachAll: 1 / 4000, met: 'line end' as const, ours: 'Bd3' }];
  const comment = (text: string) => (path: readonly string[], walk?: string) => (path.join(' ') === sansOf(`${NF3} e6`).join(' ') ? shownInSentence(text, posAfter(NF3), 'e6', walk) : undefined);
  const judge = (more: Partial<JudgeIn>) => judgeRows({ inv: { rows: [row(NF3, [])], unknown: [] } as unknown as Inventory, hardest: new Map(), moves: [move(`${NF3} e6 7. Bd3`, 0.4)], has: (p) => p.length <= sansOf(NF3).length, next: () => undefined, lineOf: lineText, width: WIDTH_DEFAULT, beyond: beyond as never, ...more });
  // Control: no sentence, a likely reply to show.
  assert.deepEqual(judgeCheck(judge({}), []).likely.map((r) => r.path.at(-1)), ['e6']);
  const rows = judge({ sentence: comment('The knight comes out. 6... e6 is met by 7. Bd3, and we castle next.') });
  const check = judgeCheck(rows, []);
  assert.deepEqual([check.likely.length, check.sentences?.map((r) => r.path.at(-1))], [0, ['e6']]);
  const parsed = parseChapterFile(`[Event "x"]\n[Orientation "white"]\n\n${NF3} *\n`, 'chMain01');
  assert.ok(parsed.ok);
  const text = judgeCheckText(check, parsed.chapter);
  assert.match(text, /SAY {3}likely replies a sentence of the comment shows: 1: .*\n {8}.*e6.*; with Bd3: "6\.\.\. e6 is met by 7\. Bd3, and we castle next\."/);
  assert.match(text, /SAY {3}likely replies \(10% or more, reached 1 in 20,000 or more\) at a line's last move .*: 0/);
  assert.match(beyondText(rows.find((r) => r.path.at(-1) === 'e6')!), /shown in a sentence of the comment before it, with Bd3/);
  // A sentence that names the reply without our answer is no showing.
  assert.equal(judgeCheck(judge({ sentence: comment('6... e6 is the main reply.') }), []).likely.length, 1);
});
