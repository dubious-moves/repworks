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
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { chapterFileText } from '../../../src/core/pgn/write.ts';
import type { Chapter } from '../../../src/core/study/model.ts';
import { createEngines, EngineExited, searchesHeld, type EngineProcess } from '../../../scripts/audit/engine.ts';
import { earlyEndText } from '../../../scripts/exit.ts';
import { explains, stormEnds, verdictOf } from '../../../scripts/audit/storms.ts';
import { sansOf } from '../../../scripts/audit/study.ts';
import { discussedOf, throughIn } from '../../../scripts/audit/discussed.ts';
import { classOf, type MoveRow } from '../../../scripts/audit/difficulty.ts';
import type { Inventory, Row } from '../../../scripts/audit/inventory.ts';
import { judgeCheck, judgeCheckText, judgeRows, judgeRowText, type JudgeRow } from '../../../scripts/audit/judge.ts';
import { reading, type MoveFlag } from '../../../scripts/audit/moves.ts';
import { Chess } from 'chessops/chess';
import { lineText as lineFrom } from '../../../src/core/study/search.ts';

/** A line from move 1 as the chapters write it. */
const lineText = (sans: readonly string[]) => lineFrom(Chess.default(), sans);

const ROOT = new URL('../../../', import.meta.url).pathname;
const AUDIT = join(ROOT, 'scripts', 'audit', 'audit.ts');
const DIFF = join(ROOT, 'scripts', 'chapter-diff.ts');
const ENV = { ...process.env, LICHESS_TOKEN: '', REPWORKS_EXPLORER: '', REPWORKS_EXIT_WATCHDOG_MS: '', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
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

// His Pirc with 4. Be3 (the data repo's chapters/g6-d6.md): our king on c1, Black's b-pawn run to b4. Lines of his own repertoire.
const P = '1. Nc3 Nf6 2. d4 g6 3. e4 d6 4. Be3 Bg7 5. Qd2 O-O 6. O-O-O c6 7. Bh6 b5 8. f3 b4';
// 9. h4 leaves the knight on c3 hit by ...b4: contact at the end. One comment line takes it back and leaves nothing in
// contact, the other leaves the knight where it is.
const CONTACT = chapter('chCont01', 'Contact', `${P} 9. h4 { (9... bxc3 10. Qxc3) (9... Qa5 10. Kb1) }`);
// The same end with words: which way to take back.
const SAID = chapter('chSaid01', 'Said', `${P} 9. h4 { If Black takes on c3 we take back with the queen, Qxc3, and the b-file stays closed. }`);
// Pawn against pawn: ...b3 at c2 after a3 (a4 and a3 face to face are rammed, no contact).
const PAWNS = chapter('chPawn01', 'Pawns', `${P} 9. Nce2 a5 10. h4 a4 11. h5 b3 12. a3`);
// Rammed only: b4 against b3, the knight gone from c3: a blockade, the contact the line met at 8... b4 settled by its moves.
// Coming: at 9. Nce2, ...b3 is one move from c2 and a2.
const RAMMED = chapter('chRamm01', 'Rammed', `${P} 9. Nce2 (9. Na4 a5 10. b3)`);
// A quiet end: neither king castled.
const QUIET = chapter('chQuie01', 'Quiet', '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3');

test('storms: contact on our castled wing read (a pawn at a piece in front of the king, pawn against pawn), rammed pawns none, a pawn one move away as coming', () => {
  const c = stormEnds(CONTACT, [], 'white');
  assert.equal(c.length, 1);
  assert.deepEqual(c[0]!.contacts, [{ pawn: 'b4', ours: 'c3', what: 'N' }]);
  assert.deepEqual(c[0]!.lines.map((l) => [l.line.split(' ').slice(-3).join(' '), l.settled]), [['bxc3 10. Qxc3', true], ['Qa5 10. Kb1', false]]);
  assert.deepEqual(c[0]!.lines[1]!.left, [{ pawn: 'b4', ours: 'c3', what: 'N' }]);
  assert.equal(c[0]!.explained, false);
  assert.equal(verdictOf(c[0]!.lines, c[0]!.explained), 'OPEN');

  const said = stormEnds(SAID, [], 'white')[0]!;
  assert.equal(said.explained, true);
  assert.equal(said.explainedWhy, '"takes" and c3 in one sentence');
  assert.equal(verdictOf(said.lines, said.explained), 'EXPLAINED', 'no line, but the words');

  const p = stormEnds(PAWNS, [], 'white')[0]!;
  assert.deepEqual(p.contacts, [{ pawn: 'b3', ours: 'c2', what: 'pawn' }]);

  const r = stormEnds(RAMMED, [], 'white');
  const nce2 = r.find((e) => e.path.at(-1) === 'Nce2')!;
  assert.deepEqual(nce2.contacts, []);
  assert.deepEqual(nce2.coming, [{ pawn: 'b4', to: 'b3' }]);
  assert.equal(nce2.settledInLine, true, 'the line met ...b4 at Nc3 and moved the knight');
  const b3 = r.find((e) => e.path.at(-1) === 'b3')!;
  assert.deepEqual(b3.contacts, [], 'b4 against b3 is rammed: a blockade');
  assert.deepEqual(b3.coming, []);

  const q = stormEnds(QUIET, [], 'white')[0]!;
  assert.equal(q.wing, undefined);
  assert.deepEqual([q.contacts, q.coming], [[], []]);
  // --line keeps the ends at or below it.
  assert.deepEqual(stormEnds(RAMMED, sansOf(`${P} 9. Na4`), 'white').map((e) => e.path.at(-1)), ['b3']);
});

test('storms: the explaining sentence, and the verdict', () => {
  assert.equal(verdictOf([{ settled: true }, { settled: true }], false), 'CONTACT SETTLED');
  assert.equal(verdictOf([{ settled: true }, { settled: false }], true), 'EXPLAINED');
  assert.equal(verdictOf([{ settled: true }, { settled: false }], false), 'OPEN');
  assert.equal(verdictOf([], false), 'OPEN');
  assert.deepEqual(explains('', 'queen'), { explained: false, why: 'no comment' });
  assert.deepEqual(explains('We take back.', undefined), { explained: false, why: 'our king not castled' });
  // A word of taking and a square on the other wing, or on ours in another sentence: not explained.
  assert.equal(explains('We take on g5 with the bishop.', 'queen').explained, false);
  assert.equal(explains('Black pushes ...b3. We take back later.', 'queen').explained, false);
  assert.deepEqual(explains('Against ...b3 we lock the wing with a3 and keep it closed.', 'queen'), { explained: true, why: '"lock" and b3 in one sentence' });
  assert.equal(explains('After ...g4 the h-file stays closed: h3 is answered by gxh3. [%cal Gh2h3]', 'king').explained, true);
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

test('audit.ts storms: a verdict per end with contact, COMING as a note, untouched apart, --json; Stockfish only with --sf', { timeout: 240_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-storms-'));
  try {
    const both = chapter('chBoth01', 'Both', `${P} 9. h4 { (9... bxc3 10. Qxc3) (9... Qa5 10. Kb1) } (9. Nce2) (9. Na4 a5 10. b3)`);
    const { repo, sid } = studyRepo(dir, [both, QUIET], [`${P} 9. Na4`]);
    const args = ['storms', repo, '--study', sid, '--chapter', 'Both'];
    const r = await run(AUDIT, [...args, '--json']);
    assert.equal(r.status, 0, r.stderr);
    const j = JSON.parse(r.stdout) as { summary: Record<string, number>; rows: { line: string; verdict: string; contact: string; lines: { settled: boolean }[] }[]; coming: { line: string }[] };
    assert.deepEqual(j.summary, { ends: 2, castled: 2, contact: 1, settled: 0, explained: 0, open: 1, coming: 1, settledInLine: 1, untouched: 1 });
    assert.equal(j.rows[0]!.line, `${P} 9. h4`);
    assert.equal(j.rows[0]!.contact, "Black's b4 against our Nc3");
    assert.deepEqual(j.coming.map((e) => e.line), [`${P} 9. Nce2`]);
    const t = await run(AUDIT, args);
    assert.equal(t.status, 0, t.stderr);
    assert.match(t.stdout, /^SUMMARY: 2 end\(s\), our king castled at 2; 1 with contact on our wing: 0 CONTACT SETTLED, 0 EXPLAINED, 1 OPEN; 1 COMING; 1 where the drilled line met contact and settled it itself; 1 end\(s\) in audit\.json's untouched, not read\.$/m);
    assert.ok(t.stdout.includes(`\n1. OPEN  ${P} 9. h4\n   contact: Black's b4 against our Nc3\n   SETTLED  ${P} 9. h4 bxc3 10. Qxc3\n   STILL IN CONTACT  ${P} 9. h4 Qa5 10. Kb1\n      left: Black's b4 against our Nc3\n   not explained: no sentence with a word of taking or blockading and a square on our wing (the a, b, c-files)\n`), t.stdout);
    assert.ok(t.stdout.includes(`== COMING (a note, not a fault): 1 end(s) with an opponent's pawn one move from contact on our wing\n   ${P} 9. Nce2\n      b4-b3\n`));
    assert.match(t.stdout, /== his work in progress \(audit\.json's untouched\): 1 end\(s\), not read\n {3}1\. Nc3 .* 9\. Na4 a5 10\. b3/);
    assert.doesNotMatch(t.stderr, /Stockfish/, 'no engine without --sf');
    // --sf: Stockfish 19's eval at the end with contact, kept in the cache the other commands use.
    const cache = join(dir, 'sf');
    const sf = await run(AUDIT, [...args, '--sf', '--sf-cache', cache, '--nodes', '20000', '--engines', '1']);
    assert.equal(sf.status, 0, sf.stderr);
    assert.match(sf.stdout, /^ {3}contact: Black's b4 against our Nc3; Stockfish [-+#][\d.]+$/m);
    assert.equal(readdirSync(cache).filter((f) => f.endsWith('.json')).length, 1);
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

/* ------------------------------------------------------------------ 5. his moves are not absolute unless discussed */

const AT5 = '1. d4 d5 2. c4';
const mv = (line: string, expLoss: number): MoveRow => ({ path: sansOf(line), line, pFind: 0.5, expLoss, cls: classOf(expLoss), ours: 50, behind: 0, natural: [] });
const rp = (san: string, share: number, reachAll: number, owner = false, ours: string[] = ['Nf3']) => ({ san, share, games: 100, reach: reachAll, reachAll, ours, below: 1, single: ours.length === 1, common: false, owner, comment: '' });
const invRow = (line: string, replies: ReturnType<typeof rp>[]): Row => ({ chapter: 'Main', path: sansOf(line), line, games: 1000, reach: 0, reachAll: 0, replies, uncovered: [] }) as Row;
// His deeper line at 2... c6 (a move of ours below it, 4. Qb3) and his single-move branch at 2... Nc6: easy answers at 1 in 3,000.
const TREE5 = [invRow(AT5, [rp('Nc6', 0.3, 1 / 3000, true), rp('c6', 0.3, 1 / 3000, true)]), invRow(`${AT5} c6 3. Nf3`, [rp('Bf5', 0.5, 1 / 6000, true, ['Qb3'])])];
const MOVES5 = [mv(`${AT5} Nc6 3. Nf3`, 0.5), mv(`${AT5} c6 3. Nf3`, 0.5), mv(`${AT5} c6 3. Nf3 Bf5 4. Qb3`, 0.5)];
const judge5 = (discussed?: (path: readonly string[]) => string | undefined) =>
  judgeRows({ inv: { rows: TREE5, unknown: [] } as Inventory, hardest: new Map(), moves: MOVES5, has: () => true, next: () => undefined, lineOf: (p) => p.join(' '), ...(discussed ? { discussed } : {}) });
const at5 = (rows: JudgeRow[], line: string) => rows.find((r) => r.path.join(' ') === sansOf(line).join(' '))!;

test('his moves not absolute (§5.258): his deeper line, never discussed, is cut like a session\'s and listed apart; discussed, it is kept as before; absolute reads as before', () => {
  // Absolute (no `discussed`: the reading before 2026-12-06, audit.json's his.absolute): his deeper c6 kept, his single Nc6 judged.
  const old = judgeCheck(judge5(), []);
  assert.deepEqual(old.cuts.map((r) => r.path.at(-1)), ['Nc6']);
  assert.deepEqual(old.hisDeep.map((r) => r.path.at(-1)), ['c6']);
  assert.deepEqual(old.hisNotDiscussed, []);
  // Not absolute, nothing discussed: c6 is cut too, and every row of his it changes is listed apart.
  const rows = judge5(() => undefined);
  assert.equal(at5(rows, `${AT5} c6`).undiscussed, true);
  const now = judgeCheck(rows, []);
  assert.deepEqual(now.cuts.map((r) => r.path.at(-1)), ['Nc6', 'c6']);
  assert.deepEqual(now.hisDeep, []);
  assert.deepEqual(now.hisNotDiscussed!.map((r) => r.path.at(-1)), ['Nc6', 'c6', 'Bf5'], 'his Bf5 below c6 goes with its cut');
  const text = judgeCheckText(now, { id: 'x' } as unknown as Chapter);
  assert.ok(text.includes('SAY   his moves, not discussed, that the judge changes: 3'), text);
  assert.ok(text.includes('HIS, NOT DISCUSSED (judged as any built move, into his review list, §5.258)'), text);
  assert.ok(judgeRowText(at5(rows, `${AT5} c6`)).includes('HIS, NOT DISCUSSED (the owner, 2026-12-06)'));
  assert.ok(!judgeRowText(at5(rows, `${AT5} c6`)).includes('HIS DEEPER LINE'));
  // Discussed (his c6 line named): kept for being his, as before; Nc6, not discussed, listed apart.
  const d = judge5((p) => (sansOf(`${AT5} c6`).every((s, i) => p[i] === s) ? 'named in corrections.md' : undefined));
  assert.equal(at5(d, `${AT5} c6`).discussed, 'named in corrections.md');
  const dc = judgeCheck(d, []);
  assert.deepEqual(dc.cuts.map((r) => r.path.at(-1)), ['Nc6']);
  assert.deepEqual(dc.hisDeep.map((r) => r.path.at(-1)), ['c6']);
  assert.deepEqual(dc.hisNotDiscussed!.map((r) => r.path.at(-1)), ['Nc6']);
});

test('discussed: corrections.md naming the line or one through it, exceptions, width.keep, a review list he answered; nothing else', () => {
  const line = (p: readonly string[]) => lineText(p);
  const of = discussedOf({
    corrections: '- 1. Nc3 d5 2. d4 e6 3. Bf4 Bb4 4. e3 Bxc3+ 5. bxc3 Nf6 6. Bd3 O-O: his branch, he compares 7. Nf3 and 7. h4 himself.',
    exceptions: ['1. Nc3 d5 2. d4 c5 3. Bf4 cxd4 4. Qxd4 e6 5. e4 Nc6 6. Qa4 Bb4'],
    keep: ['1. Nc3 e5 2. Nf3'],
    answered: [{ path: sansOf('1. Nc3 c5 2. d4 cxd4 3. Qxd4 Nc6 4. Qh4'), list: 'moves-c5' }],
    lineOf: line,
  });
  assert.equal(of(sansOf('1. Nc3 d5 2. d4 e6 3. Bf4 Bb4 4. e3 Bxc3+ 5. bxc3 Nf6')), 'named in corrections.md', 'a line through it');
  assert.equal(of(sansOf('1. Nc3 d5 2. d4 e6 3. Bf4 Bb4 4. e3 Bxc3+ 5. bxc3 Nf6 6. Bd3 O-O')), 'named in corrections.md');
  assert.equal(of(sansOf('1. Nc3 d5 2. d4 e6 3. Bf4 Bb4 4. e3 Bxc3+ 5. bxc3 Nf6 6. Bd3 O-O 7. Nf3 c5')), undefined, 'below a named line: not named');
  assert.equal(of(sansOf('1. Nc3 d5 2. d4 e6 3. Bf4 Bb')), undefined, 'not inside a longer move');
  assert.equal(of(sansOf('1. Nc3 d5 2. d4 c5 3. Bf4 cxd4 4. Qxd4 e6 5. e4 Nc6')), "named in audit.json's exceptions");
  assert.equal(of(sansOf('1. Nc3 e5 2. Nf3 Nc6 3. d4 exd4')), "kept by name (audit.json's width.keep)", 'below a kept line');
  assert.equal(of(sansOf('1. Nc3 c5 2. d4 cxd4 3. Qxd4 Nc6')), 'answered by him in the review list moves-c5');
  assert.equal(of(sansOf('1. Nc3 c5 2. d4 Nc6')), undefined);
  assert.equal(throughIn('he named (1.Nc3 d5 2.d4) once', '1. Nc3 d5 2. d4'), true, 'move numbers written without a space');
});

test("pass 1: his moves below a flagged move, not discussed, make no question of a change, and are said; discussed ones still do (§5.258)", () => {
  const f: MoveFlag = { before: '1. e4 e5', ours: 'Nf3', line: '1. e4 e5 2. Nf3', where: 'tree', sources: [{ kind: 'FLAG', text: 'x' }], others: ['Bc4'], reach: 1 / 400 };
  const r = (ours: number, other: number) => ({ ours, oursGames: 500, other: 'Bc4', otherValue: other, otherGames: 500, gap: ours - other });
  const undiscussed = reading({ ...f, his: 'his own move (in his original file)', hisNotDiscussed: 5 }, r(58, 63), r(58, 62));
  assert.equal(undiscussed.reading, 'CHANGE?');
  assert.match(undiscussed.why, /HIS, NOT DISCUSSED: 5 move\(s\) of his below it, never discussed, would go with a change; read as any built move \(the owner, 2026-12-06, PLAN\.md §5\.258\), the change of high priority in his review list\./);
  const both = reading({ ...f, hisBelow: 2, hisNotDiscussed: 5 }, r(58, 63), r(58, 62));
  assert.equal(both.reading, 'ASK', 'his discussed moves below: still a question');
  assert.match(both.why, /HIS LINE BELOW: 2 move\(s\)/);
});
