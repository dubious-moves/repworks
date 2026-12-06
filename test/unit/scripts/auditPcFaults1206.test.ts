// What the batches on the owner's PC of 2026-12-06 found in the audit's tools (PLAN.md §5.258): the engine pool let Node's
// loop empty while searches waited (an early end read as nothing), no detector for a line end with a pawn storm under way,
// `apply` with one base for ops files made on four, and `chapter-diff --chapter` given twice reading only the last.
// Synthetic positions and lines of his own 1.Nc3 repertoire only (DECISIONS.md, 2026-11-28); nothing asks the network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { chapterFileText } from '../../../src/core/pgn/write.ts';
import type { Chapter } from '../../../src/core/study/model.ts';
import { createEngines, EngineExited, searchesHeld, type EngineProcess } from '../../../scripts/audit/engine.ts';
import { earlyEndText } from '../../../scripts/exit.ts';
import { explains, proseOf, settleOf, stormEnds, verdictOf } from '../../../scripts/audit/storms.ts';
import { nodeAtSans, sansOf } from '../../../scripts/audit/study.ts';

const ROOT = new URL('../../../', import.meta.url).pathname;
const AUDIT = join(ROOT, 'scripts', 'audit', 'audit.ts');
const DIFF = join(ROOT, 'scripts', 'chapter-diff.ts');
const ENV = { ...process.env, LICHESS_TOKEN: '', REPWORKS_EXPLORER: '', REPWORKS_EXIT_WATCHDOG_MS: '', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
/** The FEN after a line's moves from the start. */
function fenAfter(sans: readonly string[]): string {
  const pos = Chess.default();
  for (const san of sans) pos.play(parseSan(pos, san)!);
  return makeFen(pos.toSetup());
}
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function chapter(id: string, name: string, movetext: string, orientation = 'white'): Chapter {
  const parsed = parseChapterFile(`[Event "Test: ${name}"]\n[StudyName "Test"]\n[ChapterName "${name}"]\n[Orientation "${orientation}"]\n\n${movetext} *\n`, id);
  if (!parsed.ok) throw new Error(parsed.reason);
  assert.deepEqual(parsed.notes, [], `the test's own PGN is legal: ${name}`);
  return parsed.chapter;
}

function run(file: string, args: readonly string[], env: NodeJS.ProcessEnv = ENV): Promise<{ status: number | null; stdout: string; stderr: string }> {
  const c = spawn(process.execPath, [file, ...args], { env });
  let stdout = '';
  let stderr = '';
  c.stdout.on('data', (d) => (stdout += d));
  c.stderr.on('data', (d) => (stderr += d));
  return new Promise((resolve) => c.on('close', (status) => resolve({ status, stdout, stderr })));
}

/* ------------------------------------------------------------------ 1. the engine pool holds the loop */

/** A script in a folder of its own that imports the repo's modules by path. */
function script(dir: string, name: string, text: string): string {
  const file = join(dir, name);
  writeFileSync(file, text);
  return file;
}

// A fake engine whose answer comes from an unref'd timer: nothing of its own holds the loop, as the PC's searches waited
// with nothing Node counted open.
const FAKE = `const fake = () => ({ ready: Promise.resolve('Fake'), search: (a) => new Promise((r) => setTimeout(() => r([{ score: { cp: a.nodes }, pv: ['e2e4'], depth: 1 }]), 15).unref()), quit() {} });`;

test('the pool holds the loop while searches wait or run (§5.258): a fake engine that holds nothing answers all 30, and the hold is let go', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-pool-'));
  try {
    const pooled = script(dir, 'pooled.ts', `import { createEngines, searchesHeld } from ${JSON.stringify(join(ROOT, 'scripts', 'audit', 'engine.ts'))};
${FAKE}
const E = createEngines({ size: 2, make: fake });
const got = await Promise.all(Array.from({ length: 30 }, (_, i) => E.search({ fen: ${JSON.stringify(START)}, nodes: i + 1 })));
console.log(\`answered \${got.length}, the last \${got[29][0].score.cp}, held after \${searchesHeld()}\`);
`);
    const r = await run(pooled, []);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), 'answered 30, the last 30, held after 0');
    // The control: the same answers awaited with no pool, nothing holding the loop: Node's early end, code 13 (the PC's fault).
    const bare = script(dir, 'bare.ts', `${FAKE}\nconst got = await fake().search({ nodes: 1 });\nconsole.log('answered', got.length);\n`);
    const c = await run(bare, []);
    assert.equal(c.status, 13);
    assert.match(c.stderr, /unsettled top-level await/);
    assert.equal(c.stdout, '');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the pool: an engine that ends during a search is replaced and the search asked again; one that keeps ending stops the search in words', async () => {
  const answers = [{ score: { cp: 25 }, pv: ['e2e4'], depth: 5 }];
  let made = 0;
  // The first engine made ends during its search (the PC's engines may have); the second answers.
  const flaky = (): EngineProcess => {
    const n = ++made;
    return { ready: Promise.resolve('Fake'), search: async () => (n === 1 ? Promise.reject(new EngineExited('Stockfish (sf19, pid 1) ended during a search (exit code 3)')) : answers), quit() {} };
  };
  const E = createEngines({ size: 1, make: flaky });
  // Two searches: the second waits for the only engine, which ends: it must get the new one, not wait for ever.
  const [a, b] = await Promise.all([E.search({ fen: START, nodes: 1 }), E.search({ fen: START, nodes: 2 })]);
  assert.deepEqual([a, b], [answers, answers]);
  assert.equal(made, 2);
  assert.equal(searchesHeld(), 0);
  E.quit();

  const dead = (): EngineProcess => ({ ready: Promise.resolve('Fake'), search: () => Promise.reject(new EngineExited('Stockfish (sf19, pid 2) ended during a search (exit code 3)')), quit() {} });
  const D = createEngines({ size: 2, make: dead });
  await assert.rejects(D.search({ fen: START, nodes: 1 }), /ended during a search \(exit code 3\)\. Its search was asked of 3 engine\(s\) in turn, and each ended before it answered/);
  assert.equal(searchesHeld(), 0, 'nothing held once it has stopped');
  D.quit();
});

test('a real engine process (a fake UCI program) that exits during a search: told, asked again of a new process, its last words said', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-uci-'));
  try {
    const uci = script(dir, 'uci.mjs', `import { createInterface } from 'node:readline';
import { existsSync, writeFileSync } from 'node:fs';
const [mode, marker] = process.argv.slice(2);
createInterface({ input: process.stdin }).on('line', (l) => {
  if (l === 'uci') process.stdout.write('id name Fake UCI\\nuciok\\n');
  else if (l === 'isready') process.stdout.write('readyok\\n');
  else if (l.startsWith('go')) {
    if (mode === 'always' || !existsSync(marker)) {
      writeFileSync(marker, 'x');
      process.stderr.write('fake: out of memory\\n');
      process.exit(3);
    }
    process.stdout.write('info depth 5 multipv 1 score cp 25 nodes 100 pv e2e4\\nbestmove e2e4\\n');
  } else if (l === 'quit') process.exit(0);
});
`);
    const first = createEngines({ size: 1, command: { cmd: process.execPath, args: [uci, 'first', join(dir, 'marker')] } });
    assert.equal(await first.name(), 'Fake UCI');
    const got = await first.search({ fen: START, nodes: 10 });
    assert.deepEqual(got, [{ score: { cp: 25 }, pv: ['e2e4'], depth: 5 }]);
    first.quit();
    const always = createEngines({ size: 1, command: { cmd: process.execPath, args: [uci, 'always', join(dir, 'marker2')] } });
    await assert.rejects(always.search({ fen: START, nodes: 10 }), (e: Error) => /Stockfish \(sf19, pid \d+\) ended during a search \(exit code 3\); its last words on stderr: fake: out of memory\. Its search was asked of 3 engine\(s\)/.test(e.message));
    always.quit();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('an early end is said, with the step reached and what waited, and its code is 13 whether or not the work was a top-level await', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-early-'));
  try {
    const exit = JSON.stringify(join(ROOT, 'scripts', 'exit.ts'));
    const tla = script(dir, 'tla.ts', `import { guardEarlyEnd, stepNoted } from ${exit};
guardEarlyEnd('audit.ts lint', () => 'Stockfish (sf19): 2 search(es) running, 270 waiting for an engine, 0 engine process(es)');
stepNoted('lint: 48 of 81 comment(s)');
await new Promise(() => {});
`);
    const r = await run(tla, []);
    assert.equal(r.status, 13);
    assert.ok(r.stderr.includes(earlyEndText('audit.ts lint', 'lint: 48 of 81 comment(s)', 'Stockfish (sf19): 2 search(es) running, 270 waiting for an engine, 0 engine process(es)')), r.stderr);
    // practical.ts's shape: its work is a promise, no top-level await, and Node alone would end with 0.
    const then = script(dir, 'then.ts', `import { guardEarlyEnd, stepNoted } from ${exit};
guardEarlyEnd('practical.ts');
stepNoted('practical: 3 of 9 position(s)');
new Promise(() => {}).then(() => console.log('never'));
`);
    const t = await run(then, []);
    assert.equal(t.status, 13);
    assert.match(t.stderr, /^exit: practical\.ts ended before its work was done: .*The last step it reported: practical: 3 of 9 position\(s\)\. Nothing it printed is a complete result; it ends with exit code 13\./m);
    // A clean end says nothing of the kind and keeps its code.
    const clean = script(dir, 'clean.ts', `import { exitWhenWritten, guardEarlyEnd } from ${exit};
guardEarlyEnd('audit.ts check');
await new Promise((r) => setTimeout(r, 20));
console.log('done');
exitWhenWritten(0, async () => undefined);
`);
    const c = await run(clean, []);
    assert.equal(c.status, 0, c.stderr);
    assert.equal(c.stdout, 'done\n');
    assert.doesNotMatch(c.stderr, /ended before its work was done/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/* ------------------------------------------------------------------ 2. storms */

// His Pirc with 4. Be3 (rules.md section 9, batch setup-be3-2026-12-06): the kings on c1 and g8, Black's b-pawn on b4, and
// his own two lines at 9. Nce2 as the end's comment.
const PIRC = chapter('chPirc01', 'Pirc', '1. Nc3 Nf6 2. d4 g6 3. e4 d6 4. Be3 Bg7 5. Qd2 O-O 6. O-O-O c6 7. Bh6 b5 8. f3 b4 9. Nce2 { (9... Qa5 10. Kb1 Be6 11. Nc1) (9... a5 10. h4 a4) } (9. Na4)');
// A storm with no castling of ours: the h-pawn on h5 at Black's king on g8 (1. Nc3 d5 2. d4 Nf6 3. Bf4 g6 4. e3 Bg7 5. h4 O-O 6. h5).
const HPAWN = chapter('chHpaw01', 'Jobava h-pawn', '1. Nc3 d5 2. d4 Nf6 3. Bf4 g6 4. e3 Bg7 5. h4 O-O 6. h5 { White is faster here: the h-pawn opens the h-file before Black can castle out of it. Black has no counterplay against our king in the centre. (6... Nxh5 7. Bh6) }');
// A quiet end: neither king castled, no pawn past its third rank on a wing.
const QUIET = chapter('chQuie01', 'Quiet', '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3');

test('storms: opposite castling and pawns at the king read with why, a storm by the h-pawn alone, a quiet end none', () => {
  const pirc = stormEnds(PIRC, [], 'white');
  // 9. Na4 is our move with nothing after it: an end too; 9. Nce2 the one with comment lines.
  const nce2 = pirc.find((e) => e.path.at(-1) === 'Nce2')!;
  assert.deepEqual(nce2.storm.kinds, ['OPPOSITE CASTLING', 'PAWNS AT THE KING']);
  assert.deepEqual(nce2.storm.why, ["our king c1, Black's g8", "Black's pawns b4 at our king on c1"]);
  assert.deepEqual(nce2.lines.map((l) => l.line), [
    '1. Nc3 Nf6 2. d4 g6 3. e4 d6 4. Be3 Bg7 5. Qd2 O-O 6. O-O-O c6 7. Bh6 b5 8. f3 b4 9. Nce2 Qa5 10. Kb1 Be6 11. Nc1',
    '1. Nc3 Nf6 2. d4 g6 3. e4 d6 4. Be3 Bg7 5. Qd2 O-O 6. O-O-O c6 7. Bh6 b5 8. f3 b4 9. Nce2 a5 10. h4 a4',
  ]);
  // The last three positions of each line, from the end on.
  assert.equal(nce2.lines[0]!.fens.length, 3);
  // After 10. Kb1, 10... Be6 and 11. Nc1 (the end is the 17th move), and after 9... a5, 10. h4 and 10... a4.
  assert.deepEqual(nce2.lines[0]!.fens, [19, 20, 21].map((n) => fenAfter(sansOf(nce2.lines[0]!.line).slice(0, n))));
  assert.deepEqual(nce2.lines[1]!.fens, [18, 19, 20].map((n) => fenAfter(sansOf(nce2.lines[1]!.line).slice(0, n))));
  assert.equal(nce2.explained, false);
  assert.equal(nce2.explainedWhy, 'no prose');

  const h = stormEnds(HPAWN, [], 'white');
  assert.equal(h.length, 1);
  assert.deepEqual(h[0]!.storm.kinds, ['PAWNS AT THE KING']);
  assert.deepEqual(h[0]!.storm.why, ["our pawns h5 at Black's king on g8"]);
  // One line, of two moves: the end's own position counted among its last three.
  assert.equal(h[0]!.lines.length, 1);
  assert.equal(h[0]!.lines[0]!.fens.length, 3);
  assert.equal(h[0]!.explained, true);
  assert.match(h[0]!.explainedWhy, /^2 sentence\(s\) of prose, "faster" among them$/);

  const q = stormEnds(QUIET, [], 'white');
  assert.deepEqual(q.map((e) => e.storm.kinds), [[]]);
  // --line keeps the ends at or below it.
  assert.deepEqual(stormEnds(PIRC, sansOf('1. Nc3 Nf6 2. d4 g6 3. e4 d6 4. Be3 Bg7 5. Qd2 O-O 6. O-O-O c6 7. Bh6 b5 8. f3 b4 9. Na4'), 'white').map((e) => e.path.at(-1)), ['Na4']);
});

test('storms: the readings of a line (SETTLES, WON, STILL MOVING), the prose test, the verdict', () => {
  assert.equal(settleOf([248, 260, 271]), 'SETTLES');
  assert.equal(settleOf([838, 869, 865]), 'WON');
  assert.equal(settleOf([-420, -350]), 'WON', 'for one side: the attack has won, whose it is said by the sign');
  assert.equal(settleOf([100, 160, 230]), 'STILL MOVING');
  assert.equal(settleOf([719, 1110, 1171]), 'WON');
  assert.equal(settleOf([150]), 'STILL MOVING');
  assert.equal(verdictOf(['SETTLES', 'WON'], false), 'RESOLVED');
  assert.equal(verdictOf(['SETTLES', 'STILL MOVING'], true), 'EXPLAINED');
  assert.equal(verdictOf(['SETTLES', 'STILL MOVING'], false), 'OPEN');
  assert.equal(verdictOf([], false), 'OPEN', 'no line and no words: open');
  assert.equal(verdictOf([], true), 'EXPLAINED');
  assert.deepEqual(explains('A good position.'), { explained: false, why: '1 sentence(s) of prose (two or more wanted)' });
  assert.deepEqual(explains('White is better. The bishop is strong.'), { explained: false, why: 'no word of how it resolves (storm, attack, break, file, faster, …)' });
  // The lines and brackets are no prose.
  const at = nodeAtSans(HPAWN, sansOf('1. Nc3 d5 2. d4 Nf6 3. Bf4 g6 4. e3 Bg7 5. h4 O-O 6. h5'))!;
  const before = nodeAtSans(HPAWN, sansOf('1. Nc3 d5 2. d4 Nf6 3. Bf4 g6 4. e3 Bg7 5. h4 O-O'))!.pos;
  assert.equal(proseOf('(6... Nxh5 7. Bh6) Black castled into it. [%cal Gh5h6]', at.pos, before), 'Black castled into it.');
});

/** A data repo with the chapters and an audit.json; one commit. */
function studyRepo(dir: string, chapters: readonly Chapter[], untouched: string[] = []): { repo: string; sid: string } {
  const repo = join(dir, 'data');
  const sid = 'Study001';
  const file = (path: string, text: string) => {
    mkdirSync(join(repo, path, '..'), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  file('repworks.json', '{ "format": 1 }\n');
  file(`studies/${sid}/study.json`, `${JSON.stringify({ format: 1, id: sid, name: 'Test', kind: 'repertoire', chapters: chapters.map((c) => c.id) })}\n`);
  for (const c of chapters) file(`studies/${sid}/${c.id}.pgn`, chapterFileText(c));
  file(`notes/${sid}/audit.json`, `${JSON.stringify({ v: 1, study: sid, chapters: Object.fromEntries(chapters.map((c) => [c.id, { depth: 2 }])), subtrees: {}, targets: {}, exceptions: [], flags: [], untouched })}\n`);
  spawnSync('git', ['-C', repo, 'init', '-q', '-b', 'main'], { env: ENV });
  spawnSync('git', ['-C', repo, 'add', '-A'], { env: ENV });
  spawnSync('git', ['-C', repo, 'commit', '-q', '-m', 'session: the study'], { env: ENV });
  return { repo, sid };
}

test('audit.ts storms: Stockfish 19 over each comment line, kept in --sf-cache, a verdict per end; --json; untouched apart', { timeout: 240_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-storms-'));
  try {
    const { repo, sid } = studyRepo(dir, [PIRC, HPAWN], ['1. Nc3 Nf6 2. d4 g6 3. e4 d6 4. Be3 Bg7 5. Qd2 O-O 6. O-O-O c6 7. Bh6 b5 8. f3 b4 9. Na4']);
    const cache = join(dir, 'sf');
    const args = ['storms', repo, '--study', sid, '--chapter', 'Pirc', '--sf-cache', cache, '--nodes', '20000', '--engines', '2'];
    const r = await run(AUDIT, [...args, '--json']);
    assert.equal(r.status, 0, r.stderr);
    const j = JSON.parse(r.stdout) as { summary: { ends: number; storms: number; resolved: number; explained: number; open: number; untouched: number }; rows: { line: string; verdict: string; kinds: string[]; lines: { line: string; scores: number[]; settle: string }[] }[] };
    assert.deepEqual({ ends: j.summary.ends, storms: j.summary.storms, untouched: j.summary.untouched }, { ends: 1, storms: 1, untouched: 1 });
    assert.equal(j.rows[0]!.line, '1. Nc3 Nf6 2. d4 g6 3. e4 d6 4. Be3 Bg7 5. Qd2 O-O 6. O-O-O c6 7. Bh6 b5 8. f3 b4 9. Nce2');
    assert.equal(j.rows[0]!.lines.length, 2);
    for (const l of j.rows[0]!.lines) {
      assert.equal(l.scores.length, 3);
      assert.equal(l.settle, settleOf(l.scores));
    }
    assert.equal(j.rows[0]!.verdict, verdictOf(j.rows[0]!.lines.map((l) => l.settle as 'SETTLES'), false));
    assert.match(r.stderr, /storms: 1 storm end\(s\) of 1; Stockfish over 6 position\(s\) of their comment lines/);
    // The text: the head, the summary, the end and its lines in full from move 1; the second run from the cache alone.
    const t = await run(AUDIT, args);
    assert.equal(t.status, 0, t.stderr);
    assert.match(t.stdout, /^SUMMARY: 1 end\(s\), 1 with a storm under way: .*; 1 end\(s\) in audit\.json's untouched, not read\.$/m);
    assert.match(t.stdout, /^1\. (RESOLVED|OPEN) {2}1\. Nc3 Nf6 2\. d4 g6 3\. e4 d6 4\. Be3 Bg7 5\. Qd2 O-O 6\. O-O-O c6 7\. Bh6 b5 8\. f3 b4 9\. Nce2$/m);
    assert.match(t.stdout, /^ {3}OPPOSITE CASTLING, PAWNS AT THE KING: our king c1, Black's g8; Black's pawns b4 at our king on c1$/m);
    assert.match(t.stdout, /^ {3}(SETTLES|WON|STILL MOVING) {2}1\. Nc3 .* 9\. Nce2 Qa5 10\. Kb1 Be6 11\. Nc1\n {6}Stockfish [-+#\d.]+ -> [-+#\d.]+ -> [-+#\d.]+ \(our side\) over its last 3 positions$/m);
    assert.match(t.stdout, /^ {3}not explained: no prose$/m);
    assert.match(t.stdout, /== his work in progress \(audit\.json's untouched\): 1 end\(s\), not read\n {3}1\. Nc3 .* 9\. Na4/);
    // Kept in the cache the other commands use: one answer a position.
    assert.equal(readdirSync(cache).filter((f) => f.endsWith('.json')).length, 6);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/* ------------------------------------------------------------------ 3. apply with a base per file */

test('apply --ops a.json@REV,b.json@REV2: chapters untouched since their bases apply on HEAD; one touched since is refused, the commit named', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-bases-'));
  try {
    const A = chapter('chapA001', 'Alpha', '1. Nc3 d5 2. d4 Nf6 3. Bf4');
    const B = chapter('chapB001', 'Beta', '1. Nc3 e5 2. Nf3 Nc6 3. d4');
    const { repo, sid } = studyRepo(dir, [A, B]);
    const git = (...a: string[]) => spawnSync('git', ['-C', repo, ...a], { env: ENV, encoding: 'utf8' }).stdout.trim();
    const base1 = git('rev-parse', 'HEAD');
    // Another batch's commit after the first base, to a file no ops touch: the second batch was made on it.
    writeFileSync(join(repo, 'notes', sid, 'ledger.md'), 'a batch\n');
    git('add', '-A');
    git('commit', '-q', '-m', 'session: the ledger');
    const base2 = git('rev-parse', 'HEAD');
    const a = join(dir, 'a.json');
    const b = join(dir, 'b.json');
    writeFileSync(a, JSON.stringify({ chapter: 'Alpha', lines: ['1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3'] }));
    writeFileSync(b, JSON.stringify({ chapter: 'Beta', lines: ['1. Nc3 e5 2. Nf3 Nc6 3. d4 exd4 4. Nxd4'] }));
    const ok = await run(AUDIT, ['apply', repo, '--study', sid, '--ops', `${a}@${base1.slice(0, 8)},${b}@${base2}`, '--dry-run']);
    assert.equal(ok.status, 0, ok.stdout + ok.stderr);
    assert.match(ok.stdout, new RegExp(`a\\.json: base ${base1.slice(0, 7)}, 1 chapter file\\(s\\); no commit to them since`));
    assert.match(ok.stdout, /2 ops file\(s\), each on its own base, their chapters untouched since: applied on HEAD/);
    assert.match(ok.stdout, /Dry run: would write 2 chapter file\(s\)/);
    // The same with the flag given twice (Git Bash's form, §5.238).
    const twice = await run(AUDIT, ['apply', repo, '--study', sid, '--ops', `${a}@${base1}`, '--ops', `${b}@${base2}`, '--dry-run']);
    assert.equal(twice.status, 0, twice.stdout + twice.stderr);
    // His device changes Beta after the second base: that file is refused, with the commit named, and nothing is written.
    writeFileSync(join(repo, 'studies', sid, 'chapB001.pgn'), chapterFileText(chapter('chapB001', 'Beta', '1. Nc3 e5 2. Nf3 Nc6 3. e4')));
    git('add', '-A');
    git('commit', '-q', '-m', 'Beta: 3. e4');
    const his = git('rev-parse', '--short=7', 'HEAD');
    const no = await run(AUDIT, ['apply', repo, '--study', sid, '--ops', `${a}@${base1},${b}@${base2}`, '--dry-run']);
    assert.equal(no.status, 2);
    assert.match(no.stderr, /REFUSED: 1 ops file\(s\) touch a chapter that has a commit since that file's base/);
    assert.match(no.stderr, new RegExp(`b\\.json \\(base ${base2.slice(0, 7)}\\): studies/Study001/chapB001\\.pgn changed since by\\n {4}${his} {2}his device {2}Beta: 3\\. e4`));
    assert.doesNotMatch(no.stderr, /a\.json \(base/);
    // The old form still works: one base for all.
    const old = await run(AUDIT, ['apply', repo, '--study', sid, '--ops', a, '--base', base1, '--dry-run']);
    assert.equal(old.status, 0, old.stdout + old.stderr);
    assert.match(old.stdout, /Dry run: would write 1 chapter file\(s\)/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/* ------------------------------------------------------------------ 4. chapter-diff --chapter twice */

test('chapter-diff --chapter given twice reads both chapters, not only the last', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-diff2-'));
  try {
    const game = (name: string, moves: string) => `[Event "${name}"]\n[ChapterName "${name}"]\n[Orientation "white"]\n\n${moves} *\n`;
    const old = join(dir, 'old.pgn');
    const now = join(dir, 'new.pgn');
    writeFileSync(old, [game('Alpha', '1. Nc3 d5 2. d4'), game('Beta', '1. Nc3 e5 2. Nf3'), game('Gamma', '1. Nc3 c5 2. d4')].join('\n'));
    writeFileSync(now, [game('Alpha', '1. Nc3 d5 2. e4'), game('Beta', '1. Nc3 e5 2. d4'), game('Gamma', '1. Nc3 c5 2. e4')].join('\n'));
    const r = await run(DIFF, [old, now, '--chapter', 'Alpha', '--chapter', 'beta', '--json']);
    assert.equal(r.status, 0, r.stderr);
    const text = r.stdout;
    assert.match(text, /Alpha/);
    assert.match(text, /Beta/);
    assert.doesNotMatch(text, /Gamma/);
    const bad = await run(DIFF, [old, now, '--chapter', 'Alpha', '--chapter', 'Delta']);
    assert.equal(bad.status === 0, false);
    assert.match(bad.stderr + bad.stdout, /no chapter "Delta"/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
