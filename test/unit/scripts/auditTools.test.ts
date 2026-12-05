// The faults the audit's runs met in its tools, fixed (PLAN.md §5.233): the local explorer's requests
// through a gate (a few open at once, timed from sending, tried again after a pause, a message that
// says which request, how long and how many were open), a command that stops on an error exits with
// its code whatever it started, ChessDB's cached answers dropped only where an exploration covers
// them, the parts of `moves` with their times and counts (right on a rerun from the caches), WON for
// a WEAK of a clickables file made before the rule, whose a comment is (his edits, an unknown writer
// said so), a changed move as one position, lint's rules as the skill gives them, and `apply` with two
// batches prepared on one base. A stand-in server answers as the local explorer (the recordings of
// auditLocal.test.ts); nothing here asks the network.
//
// Controls run on this file (2026-11-30), each undone after it failed the test named:
// - the gate's cap made 1,000 → "the cause: every request at once" (requests time out in the server's line);
// - the gate's late timer giving up at once → "a timer that fires late";
// - audit.ts ending with process.exitCode = code instead of exitWhenWritten → "a command that stops exits" (it hung until killed);
// - staleRecords dropping every record older than the exploration → "ChessDB's cache: only what an exploration covers";
// - wonAgain returning at once → "WON for a WEAK";
// - foldChangedMoves doing nothing → "a changed move is one position";
// - lintMarks counting questions in the third → "look first by the skill";
// - lintComment without the "transposes to" exception → "the tools' own transposes-to note";
// - apply starting each entry of a chapter from the base again → "apply: two batches on one base".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { createGate, gateEnv, requestWords } from '../../../scripts/local-gate.ts';
import { recordFen, staleRecords } from '../../../scripts/audit/explore.ts';
import { partSteps, partsText } from '../../../scripts/audit/parts.ts';
import { parseSteps, stepsReport } from '../../../scripts/audit/steps.ts';
import { sideCp, wonAgain, writerWords, type CommentCheck } from '../../../scripts/audit/clickables.ts';
import { lintComment, lintMarks, positionWords, summaryWords } from '../../../scripts/audit/lint.ts';
import { movesText, moveRows, type MoveFlag } from '../../../scripts/audit/moves.ts';
import { report, reviewList, versionChapters, type Version } from '../../../scripts/chapter-diff-lib.ts';
import { movedOn, parseReviewList, writeReviewList } from '../../../src/core/study/reviewList.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { chapterFileText } from '../../../src/core/pgn/write.ts';
import { sansOf } from '../../../scripts/audit/study.ts';

const REC = JSON.parse(readFileSync(new URL('../../fixtures/explorerdb/answers.json', import.meta.url), 'utf8')) as { info: Record<string, unknown>; answers: Record<string, { fen: string; answer: Record<string, unknown> }> };
const ROOT = new URL('../../../', import.meta.url).pathname;
const AUDIT = join(ROOT, 'scripts', 'audit', 'audit.ts');
const key4 = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

/** A server on a port of its own; `handle` answers each request (or leaves it hanging). */
async function serve(handle: (req: IncomingMessage, res: ServerResponse) => void): Promise<{ address: string; server: Server; close(): Promise<void> }> {
  const server = createServer(handle);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  return {
    address: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    server,
    close: () => {
      server.closeAllConnections();
      return new Promise<void>((r) => server.close(() => r()));
    },
  };
}

const fetchBase = (url: string, init?: { signal?: AbortSignal }) => fetch(url, init) as never;

/** A server that answers one request at a time, `ms` each, as one process reading its index. */
function serial(ms: number) {
  let line = Promise.resolve();
  let seen = 0;
  return {
    seen: () => seen,
    handle: (req: IncomingMessage, res: ServerResponse) => {
      seen++;
      line = line.then(() => new Promise<void>((r) => setTimeout(() => {
        if (!res.destroyed) res.end(JSON.stringify({ url: req.url }));
        r();
      }, ms)));
    },
  };
}

test('the cause: every request at once waits in the server\'s line past its timeout; through the gate a few are open and none waits', async () => {
  const urls = (address: string) => Array.from({ length: 60 }, (_, i) => `${address}/lichess?fen=p${i}`);
  // As the tools sent them before: all at once, each timed from when it was made.
  const one = await serve(serial(15).handle);
  try {
    const all = createGate(fetchBase, { inFlight: 1000, timeoutMs: 400, pausesMs: [] });
    const before = await Promise.allSettled(urls(one.address).map((u) => all.http(u)));
    assert.ok(before.filter((r) => r.status === 'rejected').length > 10, 'the requests at the back of the line time out though the server answers each');
    assert.ok(all.stats().maxOpen > 50);
  } finally {
    await one.close();
  }
  const two = await serve(serial(15).handle);
  try {
    const gate = createGate(fetchBase, { timeoutMs: 400, pausesMs: [] });
    const after = await Promise.allSettled(urls(two.address).map((u) => gate.http(u)));
    assert.equal(after.filter((r) => r.status === 'rejected').length, 0);
    assert.deepEqual([gate.stats().maxOpen <= 4, gate.stats().failedTries, gate.stats().maxWaiting > 40], [true, 0, true], JSON.stringify(gate.stats()));
  } finally {
    await two.close();
  }
});

test('the gate: tried again after a pause, kept for the run, and a message that says which request, how long and how many were open', async () => {
  const tries = new Map<string, number>();
  const srv = await serve((req, res) => {
    const n = (tries.get(req.url!) ?? 0) + 1;
    tries.set(req.url!, n);
    if (req.url!.includes('never') || req.url!.includes('R1BQKBNR')) return; // hangs
    if (req.url!.includes('third') && n < 3) return;
    res.end(JSON.stringify({ n }));
  });
  try {
    const gate = createGate(fetchBase, { timeoutMs: 150, pausesMs: [20, 20, 20] });
    const third = await gate.http(`${srv.address}/lichess?fen=third`);
    assert.deepEqual(await third.json(), { n: 3 }, 'two tries without an answer, then one');
    assert.equal(gate.stats().failedTries, 2);
    await gate.http(`${srv.address}/lichess?fen=third`);
    assert.equal(tries.get('/lichess?fen=third'), 3, 'the same position again: from memory');
    assert.equal(gate.stats().kept, 1);
    const fen = 'rnbqkbnr/pppppppp/8/8/8/2N5/PPPPPPPP/R1BQKBNR b KQkq - 1 1';
    const url = `${srv.address}/lichess?variant=standard&fen=${encodeURIComponent(fen)}&speeds=blitz`;
    const others = [1, 2, 3].map((i) => gate.http(`${srv.address}/lichess?fen=never${i}`).catch(() => undefined));
    await assert.rejects(gate.http(url), (e: Error) => {
      assert.match(e.message, new RegExp(`^the games at ${fen.replace(/[/()+]/g, '\\$&')} \\(/lichess\\): no answer in 0\\.\\d s \\(try 4 of 4, \\d\\.\\d s since the first, pauses of 0\\.02, 0\\.02, 0\\.02 s between\\); \\d request\\(s\\) were open against the server and \\d+ waiting in the tools when it was given up \\(at most 4 open at once`), e.message);
      return true;
    });
    await Promise.all(others);
    assert.equal(tries.get(new URL(url).pathname + new URL(url).search), 4);
    assert.equal(requestWords('http://localhost:9337/info'), '/info');
    assert.deepEqual(gateEnv({ REPWORKS_LOCAL_TIMEOUT_MS: '300', REPWORKS_LOCAL_PAUSES_MS: '10,20' }), { timeoutMs: 300, pausesMs: [10, 20] });
    assert.deepEqual(gateEnv({}), {});
  } finally {
    await srv.close();
  }
});

test('a timer that fires late: an answer that came while the event loop was held is read, not given up', async () => {
  const srv = await serve((_, res) => setTimeout(() => res.end('{"ok":1}'), 30));
  try {
    const gate = createGate(fetchBase, { timeoutMs: 150, pausesMs: [] });
    const p = gate.http(`${srv.address}/lichess?fen=x`);
    setTimeout(() => {
      const t = Date.now();
      while (Date.now() - t < 400); // the loop held past the timeout, the answer in meanwhile
    }, 5);
    assert.deepEqual(await (await p).json(), { ok: 1 });
  } finally {
    await srv.close();
  }
});

/** A command run without blocking this process (the stand-in answers from it), killed after `ms`. */
function runAsync(args: string[], env: NodeJS.ProcessEnv, ms = 60_000): Promise<{ status: number | null; stdout: string; stderr: string; ms: number; killed: boolean }> {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const c = spawn(process.execPath, args, { env });
    let stdout = '';
    let stderr = '';
    let killed = false;
    const timer = setTimeout(() => {
      killed = true;
      c.kill('SIGKILL');
    }, ms);
    c.stdout.on('data', (d) => (stdout += d));
    c.stderr.on('data', (d) => (stderr += d));
    c.on('close', (status) => {
      clearTimeout(timer);
      resolve({ status, stdout, stderr, ms: Date.now() - t0, killed });
    });
  });
}

/** A data repo with one chapter and audit.json naming the stand-in as its explorer. */
function studyRepo(dir: string, explorer: string, moves: string): { repo: string; sid: string; env: NodeJS.ProcessEnv } {
  const env = { ...process.env, LICHESS_TOKEN: '', REPWORKS_EXPLORER: '', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
  const repo = join(dir, 'data');
  const sid = 'Study001';
  const file = (path: string, text: string) => {
    mkdirSync(join(repo, path, '..'), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  const parsed = parseChapterFile(`[Event "Test: Main"]\n[StudyName "Test"]\n[ChapterName "Main"]\n[Orientation "white"]\n\n${moves} *\n`, 'chMain01');
  assert.ok(parsed.ok);
  file('repworks.json', '{ "format": 1 }\n');
  file(`studies/${sid}/study.json`, `${JSON.stringify({ format: 1, id: sid, name: 'Test', kind: 'repertoire', chapters: ['chMain01'] })}\n`);
  file(`studies/${sid}/chMain01.pgn`, chapterFileText(parsed.chapter));
  file(`notes/${sid}/audit.json`, `${JSON.stringify({ v: 1, study: sid, chapters: { chMain01: { depth: 2 } }, subtrees: {}, targets: {}, exceptions: [], flags: [], explorer })}\n`);
  spawnSync('git', ['-C', repo, 'init', '-q'], { env });
  spawnSync('git', ['-C', repo, 'add', '-A'], { env });
  spawnSync('git', ['-C', repo, 'commit', '-q', '-m', 'session: the study'], { env });
  return { repo, sid, env };
}

/** The stand-in explorerdb serve: the recordings; `hang` leaves a position's request without an answer. */
function explorerdb(hang: (fen: string) => boolean = () => false) {
  return (req: IncomingMessage, res: ServerResponse) => {
    const u = new URL(req.url ?? '/', 'http://x');
    if (u.pathname === '/info') return res.end(JSON.stringify(REC.info));
    if (u.pathname === '/lichess') {
      const fen = u.searchParams.get('fen') ?? '';
      if (hang(fen)) return;
      const hit = Object.values(REC.answers).find((a) => key4(a.fen) === key4(fen));
      return res.end(JSON.stringify(hit?.answer ?? { white: 0, draws: 0, black: 0, moves: [], indexed: false, cut: 0 }));
    }
    res.end('{}');
  };
}

test('a command that stops exits, with its code and the request said, whatever it started (Stockfish, Maia)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-tools-exit-'));
  // The server answers /info and leaves every query of games unanswered, while Stockfish and Maia run.
  const srv = await serve(explorerdb(() => true));
  try {
    const { repo, sid, env } = studyRepo(dir, srv.address, '1. Nc3 d5 2. d4 { (2... Bf5 3. Bf4 e6) } 2... Nf6');
    const got = await runAsync([AUDIT, 'clickables', repo, '--study', sid, '--cache', join(dir, 'cache'), '--nodes', '20000', '--engines', '2'], { ...env, REPWORKS_LOCAL_TIMEOUT_MS: '400', REPWORKS_LOCAL_PAUSES_MS: '50,50,50' }, 90_000);
    assert.equal(got.killed, false, `it did not exit: ${got.stderr}`);
    assert.equal(got.status, 2, got.stderr);
    assert.match(got.stderr, /The local explorer at http:\/\/127\.0\.0\.1:\d+ stopped answering \(the games at \S+ [wb] \S+ \S+ \(\/lichess\): no answer in 0\.\d s \(try 4 of 4/);
    assert.match(got.stderr, /request\(s\) were open against the server and \d+ waiting in the tools/);
    assert.match(got.stderr, /Its \/info answered right after: the server is up/);
    assert.match(got.stderr, /local explorer: \d+ request\(s\) sent, \d+ answered again from memory, 4 try\(ies\) without an answer/);
  } finally {
    await srv.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("moves: its parts with their times and counts, written for the step log, and right on a rerun from the caches", async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-tools-moves-'));
  const srv = await serve(explorerdb());
  try {
    const { repo, sid, env } = studyRepo(dir, srv.address, '1. Nc3 d5 2. e4 dxe4 (2... d4 3. Nce2) 3. Nxe4');
    const work = join(dir, 'work');
    const args = [AUDIT, 'moves', repo, '--study', sid, '--chapter', 'chMain01', '--cache', join(dir, 'cache'), '--sf-cache', join(dir, 'sf'), '--dir', work, '--no-practical', '--chessdb-offline', '--nodes', '20000', '--engines', '2'];
    const first = await runAsync(args, env, 120_000);
    assert.ok(first.status === 0 || first.status === 1, first.stderr);
    const parts1 = readFileSync(join(work, 'moves-parts.txt'), 'utf8');
    assert.match(parts1, /^Where the time went \(this run; a part's answers from the cache or asked\):\n {2}part +wall +from cache +asked +what\n/);
    const row = (text: string, name: string) => {
      const m = new RegExp(`^ {2}${name.replace(/[()]/g, '\\$&')} +(\\d+ s|\\d+ min \\d+ s) +(\\d+) +(\\d+) `, 'm').exec(text);
      assert.ok(m, `${name} in\n${text}`);
      return { cache: Number(m[2]), asked: Number(m[3]) };
    };
    const g1 = row(parts1, 'games (reach)');
    const s1 = row(parts1, 'screen');
    assert.ok(g1.asked > 0 && g1.cache === 0, 'a cold cache: every position asked');
    assert.deepEqual([s1.cache, s1.asked > 0], [0, true]);
    assert.match(parts1, /ChessDB +\d+ s +0 +0 +ChessDB at \d+ position\(s\) of the part \(\d+ where we move, \d+ where the opponent moves\): 0 answered from the cache, 0 asked; --chessdb-offline: nothing asked, \d+ without an answer in the cache/);
    assert.ok(first.stdout.includes('Where the time went'), 'printed at the end too');
    // A rerun, as after a fault: the counts say what the caches carried.
    const second = await runAsync(args, env, 120_000);
    assert.ok(second.status === 0 || second.status === 1, second.stderr);
    const parts2 = readFileSync(join(work, 'moves-parts.txt'), 'utf8');
    assert.deepEqual(row(parts2, 'games (reach)'), { cache: g1.cache + g1.asked, asked: 0 });
    assert.deepEqual(row(parts2, 'screen'), { cache: s1.asked, asked: 0 });
    // The step log: both runs' parts, as steps of their own, read by audit.ts steps.
    const log = parseSteps(readFileSync(join(work, 'moves-steps.log'), 'utf8'));
    assert.deepEqual(log.unread, []);
    assert.ok(log.steps.filter((x) => x.name === 'moves/screen').length === 2 && log.steps.every((x) => x.end !== undefined), JSON.stringify(log.steps));
    assert.match(stepsReport(log), /moves\/games-\(reach\) .*\(2 runs\)/);
    const json = JSON.parse(readFileSync(join(work, 'moves.json'), 'utf8')) as { parts: { name: string }[] };
    assert.ok(json.parts.some((p) => p.name === 'screen'));
  } finally {
    await srv.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the parts table and its steps', () => {
  const parts = [
    { name: 'games (reach)', ms: 65_000, cache: 120, asked: 30, note: 'the games at 150 position(s)' },
    { name: 'screen', ms: 3_725_000, cache: 0, asked: 925, note: 'Stockfish' },
  ];
  assert.equal(partsText(parts), [
    'Where the time went:',
    '  part                   wall  from cache     asked  what',
    '  games (reach)    1 min 05 s         120        30  the games at 150 position(s)',
    '  screen           1 h 02 min           0       925  Stockfish',
    '  all parts        1 h 03 min',
  ].join('\n'));
  const end = Date.parse('2026-11-30T10:00:00.000Z');
  assert.equal(partSteps('moves', parts[0]!, end), '2026-11-30T09:58:55.000Z begin moves/games-(reach)\n2026-11-30T10:00:00.000Z end moves/games-(reach) 120 from cache, 30 asked: the games at 150 position(s)\n');
});

test("ChessDB's cache: only what an exploration covers is dropped, cached before its last explored position", () => {
  const t = Date.parse('2026-11-30T08:00:00.000Z');
  const rec = (k: string, at: number) => JSON.stringify({ k, t: at, v: { status: 'ok' } });
  const covered = new Set(['A w - -', 'B b - -']);
  const text = [rec('A w - -', t - 1), rec('pv|B b - -', t - 1), rec('ask|A w - -|e2e4', t - 1), rec('A w - -', t + 1), rec('C w - -', t - 9e9), '{"k":"cut'].join('\n') + '\n';
  const made = staleRecords(text, [{ name: 'x', updated: t, covers: (k) => covered.has(k) }]);
  assert.deepEqual(made.dropped, [{ name: 'x', n: 3 }]);
  assert.deepEqual([...made.fens].sort(), ['A w - -', 'B b - -']);
  assert.equal(made.kept, 2, 'asked after the exploration, and a position it does not cover however old');
  assert.equal(made.text, `${rec('A w - -', t + 1)}\n${rec('C w - -', t - 9e9)}\n`);
  assert.equal(recordFen('ask|r1b w KQ -|e2e4'), 'r1b w KQ -');
});

/** A check as clickables writes it, with one move of ours given up against the best. */
function weakCheck(playedCp: number | undefined, playedScore: string): CommentCheck {
  return {
    lines: [{ index: 0, text: '(10. Nxa8 cxd4)', sans: ['Nxa8', 'cxd4'], plays: true, starts: 'ours', from: 'after', own: [{ at: 0, san: 'Nxa8', label: '10. Nxa8', facts: { best: 'Bd3', bestWin: 90, playedWin: 80, dropBar: 10, dropReview: 9, bestScore: '+3.10', playedScore, ...(playedCp !== undefined ? { playedCp } : {}) } }] }] as never,
    findings: [{ kind: 'WEAK', line: 0, text: `10. Nxa8 has no mark and gives up 10.0 win% (${playedScore} against Bd3 +3.10; 9.0 as the app's game review counts win%): ? by the bands. If the line shows what not to play, the move needs that mark; if it is our answer there, the answer is what to look at.`, asked: true }],
    stand: [],
    out: [],
  };
}

test('WON for a WEAK of a clickables file made before the rule: ours at +2.00 or more is no finding', () => {
  const old = weakCheck(undefined, '+2.30'); // a file of 2026-11-28: no playedCp
  assert.equal(wonAgain(old, 'white'), 1);
  assert.equal(old.findings[0]!.kind, 'WON');
  assert.equal(old.findings[0]!.asked, undefined);
  assert.match(old.findings[0]!.text, /^10\. Nxa8 has no mark and gives up 10\.0 win% \(\+2\.30 against Bd3 \+3\.10; 9\.0 as the app's game review counts win%\); but it wins too \(\+2\.30, 2\.00 or more for us\): NOT A FINDING/);
  assert.equal(wonAgain(weakCheck(190, '+1.90'), 'white'), 0, 'under +2.00 the WEAK stands');
  assert.equal(wonAgain(weakCheck(undefined, '+2.30'), 'black'), 0, 'from our side: Black is at -2.30');
  assert.equal(wonAgain(weakCheck(230, '+2.30'), 'white'), 1);
  assert.deepEqual([sideCp('-#3', 'black'), sideCp('+0.45', 'white'), sideCp('x', 'white')], [10000, 45, undefined]);
  // The row of moves says whose the comment is, an unknown writer as such.
  assert.equal(writerWords({ by: 'unknown', how: "there since the chapter's first commit" }), "unknown writer (there since the chapter's first commit)");
  const flag: MoveFlag = { before: '1. Nc3 d5', ours: 'Nf3', where: 'comment', comment: '1. Nc3 d5', sources: [{ kind: 'WEAK', text: 'x' }], others: ['e4'], writer: writerWords({ by: 'session', how: 'abc1234, "session: x"' }) };
  assert.ok(movesText(moveRows([flag], {}), { chapter: 'c', moves: 1, settings: [] }).includes("        the comment: a session's (abc1234, \"session: x\")"));
});

const version = (label: string, moves: string): Version => {
  const parsed = parseChapterFile(`[Event "Nc3: Jobava"]\n[StudyName "Nc3"]\n[ChapterName "Jobava"]\n[Orientation "white"]\n\n${moves} *\n`, 'chapt001');
  assert.ok(parsed.ok);
  return { label, sid: 'study001', study: 'Nc3', chapters: versionChapters([parsed.chapter], true) } as Version;
};

test('a changed move is one position, at the move that came; the owner putting the old move back still moves it on', () => {
  const old = version('data@a', '1. Nc3 d5 2. d4 Nf6 3. Bf4 (3. Bg5 e6) 3... e6 4. e3');
  // Our 3. Bg5 (a side line) became 3. Nf3; the main 4. e3 became 4. Nb5.
  const now = version('data@b', '1. Nc3 d5 2. d4 Nf6 3. Bf4 (3. Nf3 e6) 3... e6 4. Nb5');
  const made = reviewList(report(old, now), now, { name: 'b1', created: '2026-11-30T09:00:00.000Z', notes: [{ moves: '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3', text: '', summary: '4. Nb5 for 4. e3: Practical 55.0 against 51.0 at depth 7.' }] });
  assert.ok(made.ok, made.ok ? '' : made.error);
  const positions = new Set(made.list.items.map((i) => i.at.join(' ')));
  assert.deepEqual([...positions], ['Nc3 d5 d4 Nf6 Bf4 e6 Nb5', 'Nc3 d5 d4 Nf6 Nf3'], 'no position at the move before either change');
  const nb5 = made.list.items.find((i) => i.kind === 'move')!;
  assert.deepEqual([nb5.went, nb5.summary, nb5.detail?.some((d) => d.startsWith('went: '))], ['e3', '4. Nb5 for 4. e3: Practical 55.0 against 51.0 at depth 7.', true], 'a note at the move that went reaches the move that came');
  assert.equal(made.list.items.find((i) => i.kind === 'added' && i.at.at(-1) === 'Nf3')!.went, 'Bg5', 'our side line 3. Bg5 for 3. Nf3: one position too');
  assert.equal(made.list.items.find((i) => i.kind === 'added' && i.at.at(-1) === 'Nb5')!.went, undefined, 'one item carries what went');
  // Written and read back; and moved on when the old move is back beside the new one.
  const again = parseReviewList(writeReviewList(made.list));
  assert.ok(again.ok);
  assert.equal(again.list.items.find((i) => i.kind === 'move')!.went, 'e3');
  const back = parseChapterFile('[Event "Nc3: Jobava"]\n[StudyName "Nc3"]\n[ChapterName "Jobava"]\n[Orientation "white"]\n\n1. Nc3 d5 2. d4 Nf6 3. Bf4 (3. Nf3 e6) 3... e6 4. Nb5 (4. e3) *\n', 'chapt001');
  assert.ok(back.ok);
  assert.equal(movedOn(nb5, back.chapter), true);
  assert.equal(movedOn(nb5, now.chapters[0]!.chapter), false);
});

test('look first by the skill, one rule for a summary and a text, and the tools\' own transposes-to note', () => {
  const item = (m: string, kind: string, first = false) => ({ cid: 'c', at: ['d4', m], kind, lead: '1. d4', part: m, ...(first ? { first: true as const } : {}) });
  // Questions are always marked; the third is of the changes.
  assert.deepEqual(lintMarks(['a', 'b', 'c', 'd', 'e'].map((m) => item(m, 'question', true))), []);
  assert.equal(lintMarks([item('a', 'question'), item('b', 'move', true)]).length, 1);
  assert.match(lintMarks(['a', 'b', 'c', 'd'].map((m, i) => item(m, 'move', i < 2)))[0]!.text, /^2 of 4 positions with a change/);
  // One rule: the skill's example summary and the same words as a text, at the line to our move.
  const at = sansOf('1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 e6 5. Nf3 Nc6 6. Bb5');
  const example = '6. Bb5 for 6. Nb5: Practical 62.3 against 57.4 at depth 7, and it is the move of the neighbouring lines.';
  assert.deepEqual(positionWords(example, at), []);
  assert.deepEqual(summaryWords(example, at), []);
  assert.deepEqual(positionWords('Against 2... e6 3. Bf4 the bishop.', at).map((l) => l.kind), ['partial line']);
  assert.deepEqual(positionWords('3. Bg5 is no better.', at).map((l) => l.kind), ['a move without its line']);
  assert.deepEqual(positionWords('In 1. Nc3 d5 2. d4 Nf6 3. Bg5 e6, 4. e4 scores 55.', at), []);
  // "transposes to <the line from move 1>": the form study.ts writes; a run outside parentheses elsewhere is still one.
  assert.deepEqual(lintComment('transposes to 1. Nc3 d5 2. d4 Nf6 3. Bf4 (chapter Jobava: rare replies)'), []);
  assert.deepEqual(lintComment('Then 4. e3 e6 5. Nf3 is calm.').map((l) => l.kind), ['moves outside parentheses']);
});

test('apply: two batches prepared on one base, in one command, applied in order onto it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-tools-apply-'));
  try {
    const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
    const { repo, sid } = studyRepo(dir, 'lichess', '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3');
    const base = spawnSync('git', ['-C', repo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
    spawnSync(process.execPath, [AUDIT, 'lock', repo, '--study', sid, '--session', 'session_t', '--for', 'b', '--no-push'], { env });
    // Two ops files for one chapter: pass 1's (4. e3 to 4. Nb5) and the answers' (a comment at 3. Bf4).
    const a = join(dir, 'a.json');
    const b = join(dir, 'b.json');
    writeFileSync(a, JSON.stringify({ chapter: 'chMain01', cut: [{ at: '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3', mode: 'node' }], lines: ['1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. Nb5'] }));
    // The answers' ops, written against the same base: a comment on a move pass 1 added (only there after a.json).
    writeFileSync(b, JSON.stringify({ chapter: 'chMain01', comments: [{ at: '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. Nb5', set: 'The knight jumps.' }, { at: '1. Nc3 d5 2. d4 Nf6 3. Bf4', set: 'The bishop first.' }] }));
    const got = spawnSync(process.execPath, [AUDIT, 'apply', repo, '--study', sid, '--ops', `${a},${b}`, '--base', base], { encoding: 'utf8', env });
    assert.equal(got.status, 0, got.stdout + got.stderr);
    assert.ok(got.stdout.includes('2 ops files on one base, applied in this order'), got.stdout);
    const text = readFileSync(join(repo, 'studies', sid, 'chMain01.pgn'), 'utf8');
    assert.ok(text.includes('The bishop first.') && text.includes('{ The knight jumps. }') && !/4\. e3/.test(text), text);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
