// The smaller tools faults of the batches of 2026-12-18 to 2026-12-20 (PLAN.md §5.305), each with its batch:
// - apply's rewrite of a note kept the note's own part only: his text appended before it in one comment stays (h2-swap-2026-12-19);
// - add-chapters keeps every header of the source chapter (a deck's Idea headers), and writes nothing when a game is refused
//   (h2-ideas-2026-12-18, deck-h2-2026-12-19);
// - a flag with no value says what it takes, by the command's usage lines, exit 2 (lint --notes, apply-queue-2026-12-20);
// - screened reads moves.json.gz (polish-c5-2026-12-20);
// - unlock releases the lock of a study that was removed (deck-h2-2026-12-19);
// - check names an ENGINE ONLY call a SETTLED record with its evidence cancelled, and a record without it (ne2-swap-2026-12-20).
//
// Controls run on this file (2026-12-20), each undone after it failed the test named: transposeNotes writing the whole comment
// → "a note's rewrite"; add-chapters without the source's headers → "add-chapters"; screenedIn without .gz → "screened";
// unlock without removedStudyLock → "unlock".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { makeFen } from 'chessops/fen';
import { fenKey } from '../../../src/core/explorer/search.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { chapterFileText } from '../../../src/core/pgn/write.ts';
import { header, type Chapter } from '../../../src/core/study/model.ts';
import { positionAt } from '../../../scripts/audit/grow.ts';
import { nodeAtSans, noteSpan, sansOf, transposeNotes, withNote } from '../../../scripts/audit/study.ts';

const ROOT = new URL('../../../', import.meta.url).pathname;
const AUDIT = join(ROOT, 'scripts', 'audit', 'audit.ts');
const ENV = { ...process.env, LICHESS_TOKEN: '', REPWORKS_EXPLORER: '', REPWORKS_EXIT_WATCHDOG_MS: '', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const PGN = (movetext: string, name = 'Main') => `[Event "Test: ${name}"]\n[StudyName "Test"]\n[ChapterName "${name}"]\n[Orientation "white"]\n\n${movetext} *\n`;
const chapterOf = (movetext: string, id = 'chMain01', name = 'Main'): Chapter => {
  const p = parseChapterFile(PGN(movetext, name), id);
  if (!p.ok) throw new Error(p.reason);
  return p.chapter;
};
const run = (args: string[]) => spawnSync(process.execPath, [AUDIT, ...args], { env: ENV, encoding: 'utf8' });

/** A data repo with one study, committed. */
function repoOf(dir: string, movetext = '1. d4 d5 2. Nf3 Nf6 3. c4') {
  const repo = join(dir, 'data');
  const sid = 'Study001';
  const file = (path: string, text: string) => {
    mkdirSync(join(repo, path, '..'), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  file('repworks.json', '{ "format": 1 }\n');
  file(`studies/${sid}/study.json`, `${JSON.stringify({ format: 1, id: sid, name: 'Test', kind: 'repertoire', chapters: ['chMain01'] })}\n`);
  file(`studies/${sid}/chMain01.pgn`, chapterFileText(chapterOf(movetext)));
  file(`notes/${sid}/audit.json`, `${JSON.stringify({ v: 1, study: sid, chapters: { chMain01: { depth: 2 } }, subtrees: {}, targets: {}, exceptions: [], flags: [], practical: ['--no-equal'] })}\n`);
  spawnSync('git', ['-C', repo, 'init', '-q'], { env: ENV });
  spawnSync('git', ['-C', repo, 'add', '-A'], { env: ENV });
  spawnSync('git', ['-C', repo, 'commit', '-q', '-m', 'session: the study'], { env: ENV });
  return { repo, sid, file, rev: spawnSync('git', ['-C', repo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim() };
}

test("a note's rewrite takes the note's own part only: his text before it in the same comment stays (h2-swap-2026-12-19)", () => {
  const text = 'Black can also go ...Nf6 first. transposes to 1. d4 d5 2. Nf3 Nf6 (chapter Old one)';
  assert.deepEqual(noteSpan(text), { from: 32, to: text.length });
  assert.equal(withNote(text, 'transposes to 1. d4 Nf6 2. Nf3 d5'), 'Black can also go ...Nf6 first. transposes to 1. d4 Nf6 2. Nf3 d5');
  assert.equal(withNote(text, ''), 'Black can also go ...Nf6 first.');
  assert.equal(withNote('transposes to 1. d4 d5', ''), undefined, 'a note alone: the comment goes');
  assert.equal(withNote('transposes to 1. d4 d5. Then c4.', 'transposes to 1. d4 Nf6'), 'transposes to 1. d4 Nf6. Then c4.', 'text after the note stays too');
  // Prose with no moves after "transposes to": the whole comment, as before.
  assert.deepEqual(noteSpan('This transposes to the main line.'), { from: 0, to: 33 });
  // In the study: a stale note appended after his words is rewritten, his words kept; a dead one is dropped, his words kept.
  const ch = chapterOf('1. d4 d5 (1... Nf6 2. Nf3 d5 { His words. transposes to 1. d4 d5 2. Nf3 Nf6 3. c4 }) (1... e6 2. Nf3 { Mine too. transposes to 1. d4 e6 2. Nf3 c5 }) 2. Nf3 Nf6 3. c4');
  const fixed = structuredClone([ch]);
  const got = transposeNotes(fixed, true);
  assert.equal(got.stale.length, 1);
  assert.equal(got.stale[0]!.was, 'transposes to 1. d4 d5 2. Nf3 Nf6 3. c4');
  assert.equal(got.dead.length, 1);
  assert.deepEqual(nodeAtSans(fixed[0]!, sansOf('1. d4 Nf6 2. Nf3 d5'))?.node.comments, ['His words. transposes to 1. d4 d5 2. Nf3 Nf6']);
  assert.deepEqual(nodeAtSans(fixed[0]!, sansOf('1. d4 e6 2. Nf3'))?.node.comments, ['Mine too.']);
});

test('add-chapters keeps every header of the source chapter, a deck\'s Idea headers among them, and writes nothing when a game is refused (h2-ideas-2026-12-18)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-addch-'));
  try {
    const { repo, sid } = repoOf(dir);
    const from = join(dir, 'deck.pgn');
    writeFileSync(from, '[Event "Deck: Card 8"]\n[ChapterName "Card 8"]\n[Orientation "white"]\n[IdeaKind "plan"]\n[IdeaQuestion "Where does the knight go?"]\n[IdeaSource "h2"]\n[IdeaRuleNo "3"]\n\n1. d4 d5 2. Nf3 { To e5. } *\n');
    const got = run(['add-chapters', repo, '--study', sid, '--from', from]);
    assert.equal(got.status, 0, got.stderr + got.stdout);
    const meta = JSON.parse(readFileSync(join(repo, 'studies', sid, 'study.json'), 'utf8')) as { chapters: string[] };
    assert.equal(meta.chapters.length, 2);
    const id = meta.chapters[1]!;
    const p = parseChapterFile(readFileSync(join(repo, 'studies', sid, `${id}.pgn`), 'utf8'), id);
    assert.ok(p.ok);
    assert.deepEqual(['IdeaKind', 'IdeaQuestion', 'IdeaSource', 'IdeaRuleNo', 'StudyName', 'Event'].map((k) => header(p.chapter, k)), ['plan', 'Where does the knight go?', 'h2', '3', 'Test', 'Test: Card 8']);
    // A file whose second game is refused (a name the study has): nothing written, not even the first game's file.
    const two = join(dir, 'two.pgn');
    writeFileSync(two, '[ChapterName "Card 9"]\n\n1. d4 d5 *\n\n[ChapterName "Card 8"]\n\n1. d4 Nf6 *\n');
    const files = readdirSync(join(repo, 'studies', sid)).length;
    const refused = run(['add-chapters', repo, '--study', sid, '--from', two]);
    assert.equal(refused.status, 2);
    assert.match(refused.stderr, /already has a chapter named "Card 8"/);
    assert.equal(readdirSync(join(repo, 'studies', sid)).length, files);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a flag given with no value says what it takes, from the command\'s usage lines, exit 2 (lint --notes, apply-queue-2026-12-20)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-noval-'));
  try {
    const { repo, sid } = repoOf(dir);
    // Before: "ReferenceError: Cannot access 'commandRunning' before initialization".
    for (const args of [['lint', repo, '--study', sid, '--notes'], ['lint', repo, '--notes', '--study', sid]]) {
      const got = run(args);
      assert.equal(got.status, 2, got.stderr);
      assert.doesNotMatch(got.stderr, /ReferenceError/);
      assert.match(got.stderr, /^--notes takes a value: lint +--notes notes\.json/);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('screened reads a batch folder\'s moves.json.gz (polish-c5-2026-12-20)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-screened-gz-'));
  try {
    const { repo, sid, file, rev } = repoOf(dir);
    file(`studies/${sid}/chMain01.pgn`, chapterFileText(chapterOf('1. d4 d5 2. Nf3 Nf6 3. Bf4')));
    const batch = join(repo, 'notes', sid, 'batches', 'b1', 'since');
    mkdirSync(batch, { recursive: true });
    const key = fenKey(makeFen(positionAt(sansOf('1. d4 d5 2. Nf3 Nf6'))!.toSetup()));
    const screened = [{ cid: 'chMain01', key, san: 'Bf4', line: '1. d4 d5 2. Nf3 Nf6 3. Bf4', where: 'tree', practical: 'holds' }];
    writeFileSync(join(batch, 'moves.json.gz'), gzipSync(JSON.stringify({ since: rev, moves: [], chapters: ['chMain01'], screened })));
    const got = run(['screened', repo, '--study', sid, '--since', rev, '--dir', join(repo, 'notes', sid, 'batches', 'b1')]);
    assert.equal(got.status, 0, got.stdout + got.stderr);
    assert.match(got.stdout, /moves reports read under .*: 1\./);
    assert.match(got.stdout, /SCREENED: every one is covered by a moves report\./);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('unlock releases the lock of a study that was removed (deck-h2-2026-12-19)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-unlock-gone-'));
  try {
    const { repo, file } = repoOf(dir);
    // A deck study, locked by a session, then removed by the batch; its notes folder and lock left.
    const gone = 'Deck0001';
    file(`notes/${gone}/lock.json`, `${JSON.stringify({ v: 1, session: 'session_abc', at: new Date().toISOString(), for: 'deck-h2' }, null, 2)}\n`);
    spawnSync('git', ['-C', repo, 'add', '-A'], { env: ENV });
    spawnSync('git', ['-C', repo, 'commit', '-q', '-m', 'session: deck lock'], { env: ENV });
    const other = run(['unlock', repo, '--study', gone, '--session', 'session_other', '--no-push']);
    assert.equal(other.status, 2);
    assert.match(other.stderr, /REFUSED: the lock is not this checkout's/);
    const got = run(['unlock', repo, '--study', gone, '--session', 'session_abc', '--no-push']);
    assert.equal(got.status, 0, got.stderr + got.stdout);
    assert.match(got.stdout, /Lock released \(the study Deck0001 is removed; its lock was left\)/);
    assert.ok(!existsSync(join(repo, 'notes', gone, 'lock.json')));
    assert.match(spawnSync('git', ['-C', repo, 'log', '-1', '--format=%s'], { encoding: 'utf8' }).stdout, /session: Deck0001 \(a removed study\), lock released/);
    // A study that never was, with no lock: "no study", as before.
    const none = run(['unlock', repo, '--study', 'Nope0001']);
    assert.equal(none.status, 2);
    assert.match(none.stderr, /no study "Nope0001"/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('check names an ENGINE ONLY call a later batch\'s SETTLED record cancelled, with the record and its numbers, and one without evidence (ne2-swap-2026-12-20)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-settled-'));
  try {
    const { repo, sid, file } = repoOf(dir);
    file(`notes/${sid}/batches/trial/grow/calls.json`, JSON.stringify([{ line: '1. d4 d5 2. Nf3 Nf6', move: 'c4', flags: ['ENGINE ONLY'] }, { line: '1. d4 d5', move: 'Nf3', flags: ['ENGINE ONLY'] }]));
    const before = run(['check', repo, '--study', sid]);
    assert.match(before.stdout, /engine-only moves.*2 move\(s\) of the study that grow marked ENGINE ONLY/);
    file(`notes/${sid}/batches/swap/settled/calls.json`, JSON.stringify([
      { line: '1. d4 d5 2. Nf3 Nf6', move: 'c4', flags: ['SETTLED'], how: 'explored, then grow with the rows valued', practical: { depth: 5, rows: [{ san: 'c4', value: 56.2 }, { san: 'Bf4', value: 55.0 }] } },
      { line: '1. d4 d5', move: 'Nf3', flags: ['SETTLED'], how: 'decided by hand' },
    ]));
    const after = run(['check', repo, '--study', sid]);
    assert.match(after.stdout, /engine-only moves.*1 move\(s\) of the study that grow marked ENGINE ONLY.*; 1 cancelled by a later batch's SETTLED record; 1 SETTLED record\(s\) without the evidence, cancelling nothing/);
    assert.match(after.stdout, /cancelled: 1\. d4 d5 2\. Nf3 Nf6 3\. c4 \(Main\): c4, from notes\/Study001\/batches\/trial\/grow\/calls\.json, by SETTLED in notes\/Study001\/batches\/swap\/settled\/calls\.json: Practical d5: c4 56\.2 against Bf4 55\.0; explored, then grow with the rows valued/);
    assert.match(after.stdout, /not cancelling: SETTLED 1\. d4 d5 Nf3 in notes\/Study001\/batches\/swap\/settled\/calls\.json: no Practical answer in the record/);
    assert.match(after.stdout, /1\. d4 d5 2\. Nf3 \(Main\): Nf3, from notes\/Study001\/batches\/trial\/grow\/calls\.json/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
