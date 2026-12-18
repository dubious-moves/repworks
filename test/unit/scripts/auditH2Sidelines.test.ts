// The faults the batch h2-sidelines-2026-12-18 found (PLAN.md §5.296, its report's section 6), on small made-up studies:
// 1. a stale "transposes to" note read as good because an old compare study (a reference study) still went on from its
//    position, and apply let the cut through; the batch's deps.ts check folded in (`wentNowhere`, apply and check --base);
// 4. a review list's words at an added part read against the part's last move;
// 5. lines --since checked whole comments, not the lines added.
// Faults 2 and 3 (grow below what stands) are in auditGrow.test.ts.
//
// Controls, each undone after it failed the test named (2026-12-18):
// - noteChapters giving every study again (reference ones too) → "apply refuses a cut that leaves a note into a reference study";
// - transposeNotes reading a position that goes on only in another study as "elsewhere" again → "a note whose named line is gone";
// - positionWords reading only the shown line → "a list's words at an added part";
// - lines --since without the line ids → "lines --since checks only the lines added".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { chapterFileText } from '../../../src/core/pgn/write.ts';
import type { Chapter } from '../../../src/core/study/model.ts';
import { transposeNotes } from '../../../scripts/audit/study.ts';
import { wentNowhere } from '../../../scripts/audit/deps.ts';
import { positionWords } from '../../../scripts/audit/lint.ts';

const ROOT = new URL('../../../', import.meta.url).pathname;
const AUDIT = join(ROOT, 'scripts', 'audit', 'audit.ts');
const ENV = { ...process.env, LICHESS_TOKEN: '', REPWORKS_EXPLORER: '', REPWORKS_EXIT_WATCHDOG_MS: '', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };

function chapter(id: string, name: string, movetext: string, side: 'white' | 'black' = 'white'): Chapter {
  const parsed = parseChapterFile(`[Event "Test: ${name}"]\n[StudyName "Test"]\n[ChapterName "${name}"]\n[Orientation "${side}"]\n\n${movetext} *\n`, id);
  if (!parsed.ok) throw new Error(parsed.reason);
  assert.deepEqual(parsed.notes, [], `the test's own PGN is legal: ${name}`);
  return parsed.chapter;
}

function run(args: readonly string[]): Promise<{ status: number | null; stdout: string; stderr: string }> {
  const c = spawn(process.execPath, [AUDIT, ...args], { env: ENV });
  let stdout = '';
  let stderr = '';
  c.stdout.on('data', (d) => (stdout += d));
  c.stderr.on('data', (d) => (stderr += d));
  return new Promise((resolve) => c.on('close', (status) => resolve({ status, stdout, stderr })));
}

const git = (repo: string, ...args: string[]) => spawnSync('git', ['-C', repo, ...args], { env: ENV, encoding: 'utf8' }).stdout.trim();

interface StudyIn {
  sid: string;
  name: string;
  kind: 'repertoire' | 'reference';
  chapters: Chapter[];
}

/** A data repo with these studies, the first under the audit (its audit.json), committed as a session's. */
function dataRepo(dir: string, studies: readonly StudyIn[]): string {
  const repo = join(dir, 'data');
  const file = (path: string, text: string) => {
    mkdirSync(join(repo, path, '..'), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  file('repworks.json', '{ "format": 1 }\n');
  for (const s of studies) {
    file(`studies/${s.sid}/study.json`, `${JSON.stringify({ format: 1, id: s.sid, name: s.name, kind: s.kind, chapters: s.chapters.map((c) => c.id) })}\n`);
    for (const c of s.chapters) file(`studies/${s.sid}/${c.id}.pgn`, chapterFileText(c));
  }
  const a = studies[0]!;
  file(`notes/${a.sid}/audit.json`, `${JSON.stringify({ v: 1, study: a.sid, chapters: Object.fromEntries(a.chapters.map((c) => [c.id, { depth: 2 }])), subtrees: {}, targets: {}, exceptions: [], flags: [] })}\n`);
  spawnSync('git', ['-C', repo, 'init', '-q', '-b', 'main'], { env: ENV });
  spawnSync('git', ['-C', repo, 'add', '-A'], { env: ENV });
  spawnSync('git', ['-C', repo, 'commit', '-q', '-m', 'session: the studies'], { env: ENV });
  return repo;
}

/* ------------------------------------------------------------------ 1. a stale note read as good, and the positions that went nowhere */

// The study: 1... Nf6 2. Nf3 d5 ends in a note into 1. d4 d5 2. Nf3 Nf6, which goes on with 3. Bf4 e6 4. e3. The ops cut 3. Bf4.
// The old compare study goes on from the same position with 3. g3 (the shape of "Jobava: Bxd6 or keep" in h2-sidelines).
const MAIN = () => chapter('chMain01', 'Main', '1. d4 d5 (1... Nf6 2. Nf3 d5 {transposes to 1. d4 d5 2. Nf3 Nf6}) 2. Nf3 Nf6 (2... c5 3. e3) 3. Bf4 e6 4. e3');
const OLD = (side: 'white' | 'black' = 'white') => chapter('chOld001', 'Old', '1. d4 d5 2. Nf3 Nf6 3. g3 e6 4. Bg2', side);
const CUT = [{ chapter: 'chMain01', cut: [{ at: '1. d4 d5 2. Nf3 Nf6 3. Bf4', mode: 'node' }] }];

test('a note whose named line is gone: stale (away) where its position goes on in another study of the side, dead where only the other side\'s does', () => {
  const cut = chapter('chMain01', 'Main', '1. d4 d5 (1... Nf6 2. Nf3 d5 {transposes to 1. d4 d5 2. Nf3 Nf6}) 2. Nf3 Nf6 (2... c5 3. e3)');
  const away = transposeNotes([structuredClone(cut)], false, [OLD()]);
  assert.deepEqual([away.elsewhere, away.dead.length], [0, 0], 'before the fix: 1 elsewhere, read as fine');
  assert.deepEqual(away.stale.map((n) => [n.line, n.now, n.away]), [['1. d4 Nf6 2. Nf3 d5', 'transposes to 1. d4 d5 2. Nf3 Nf6 (chapter Old)', true]]);
  // Fixed (apply with --drop-notes): it leads into the other study now.
  const fixed = [structuredClone(cut)];
  transposeNotes(fixed, true, [OLD()]);
  assert.match(JSON.stringify(fixed[0]!.root), /transposes to 1\. d4 d5 2\. Nf3 Nf6 \(chapter Old\)/);
  // Another study of the other side is no place for a white note.
  const other = transposeNotes([structuredClone(cut)], false, [OLD('black')]);
  assert.deepEqual([other.stale.length, other.dead.map((n) => n.line)], [0, ['1. d4 Nf6 2. Nf3 d5']]);
  // A note naming the other study's chapter, its position going on there: read there, as before (polish-h2-2026-12-16).
  const named = chapter('chMain01', 'Main', '1. d4 d5 (1... Nf6 2. Nf3 d5 {transposes to 1. d4 d5 2. Nf3 Nf6 (chapter Old)}) 2. Nf3 Nf6 (2... c5 3. e3)');
  const there = transposeNotes([named], false, [OLD()]);
  assert.deepEqual([there.elsewhere, there.stale.length, there.dead.length], [1, 0, 0]);
});

test('apply refuses a cut that leaves a note into a reference study or out of this study; check reads it; --drop-notes as before', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-h2sides-notes-'));
  try {
    // The old compare study is a reference study: no place for a note (before the fix apply wrote, "1 note(s) into another study").
    const repo = dataRepo(dir, [{ sid: 'Study001', name: 'Test', kind: 'repertoire', chapters: [MAIN()] }, { sid: 'BxD6keep', name: 'Old compare', kind: 'reference', chapters: [OLD()] }]);
    const base = git(repo, 'rev-parse', 'HEAD');
    const ops = join(dir, 'ops.json');
    writeFileSync(ops, JSON.stringify(CUT));
    const refused = await run(['apply', repo, '--study', 'Study001', '--ops', ops, '--dry-run']);
    assert.equal(refused.status, 1, refused.stderr + refused.stdout);
    assert.match(refused.stdout, /NOTHING WRITTEN: the ops remove the position 1 "transposes to" note\(s\) lead to/);
    assert.match(refused.stdout, /1\. d4 Nf6 2\. Nf3 d5 \(Main\): "transposes to 1\. d4 d5 2\. Nf3 Nf6"/);
    // --drop-notes: written; the note's line still reaches the position, which went on before: WENT NOWHERE names it.
    const scratch = join(dir, 'scratch');
    assert.equal((await run(['scratch', repo, '--study', 'Study001', '--to', scratch])).status, 0);
    const dropped = await run(['apply', scratch, '--study', 'Study001', '--ops', ops, '--drop-notes']);
    assert.equal(dropped.status, 0, dropped.stderr + dropped.stdout);
    assert.match(dropped.stdout, /note dropped at 1\. d4 Nf6 2\. Nf3 d5 \(Main\)/);
    // Two orders reach it: the main line's end and the note's line, each named.
    assert.match(dropped.stdout, /WENT NOWHERE: 2 place\(s\)[^\n]*\n  the line reaches 1\. d4 d5 2\. Nf3 Nf6 \(Main\), [^\n]*\n  the line reaches 1\. d4 Nf6 2\. Nf3 d5 \(Main\), which went on before at 1\. d4 d5 2\. Nf3 Nf6 \(Main\) and goes on nowhere in this study now$/m);
    // check --base: the same, and the check misses.
    const checked = await run(['check', scratch, '--study', 'Study001', '--base', base]);
    assert.equal(checked.status, 1);
    assert.match(checked.stdout, /MISS\s+went nowhere: 2 place\(s\) lead into a position that went on in the study at [0-9a-f]+ and goes on nowhere in it now/);
    // check alone on a chapter cut by hand (the note kept): read against this study, to nowhere.
    const hand = join(dir, 'hand');
    assert.equal((await run(['scratch', repo, '--study', 'Study001', '--to', hand])).status, 0);
    writeFileSync(join(hand, 'studies', 'Study001', 'chMain01.pgn'), chapterFileText(chapter('chMain01', 'Main', '1. d4 d5 (1... Nf6 2. Nf3 d5 {transposes to 1. d4 d5 2. Nf3 Nf6}) 2. Nf3 Nf6 (2... c5 3. e3)')));
    const stale = await run(['check', hand, '--study', 'Study001']);
    assert.match(stale.stdout, /transposition notes: 1 notes \(0 into another repertoire study of the side, read there\), 0 pointing to the wrong place, 1 to nowhere/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('apply refuses a cut that takes away the line a note names where its position goes on only in another repertoire study; --drop-notes leads it there', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-h2sides-away-'));
  try {
    const repo = dataRepo(dir, [{ sid: 'Study001', name: 'Test', kind: 'repertoire', chapters: [MAIN()] }, { sid: 'Study002', name: 'Other', kind: 'repertoire', chapters: [OLD()] }]);
    const ops = join(dir, 'ops.json');
    writeFileSync(ops, JSON.stringify(CUT));
    const refused = await run(['apply', repo, '--study', 'Study001', '--ops', ops, '--dry-run']);
    assert.equal(refused.status, 1, refused.stderr + refused.stdout);
    assert.match(refused.stdout, /its line is gone from this study, and its position goes on only in another study \(it would become "transposes to 1\. d4 d5 2\. Nf3 Nf6 \(chapter Old\)"\)/);
    const scratch = join(dir, 'scratch');
    assert.equal((await run(['scratch', repo, '--study', 'Study001', '--to', scratch])).status, 0);
    const done = await run(['apply', scratch, '--study', 'Study001', '--ops', ops, '--drop-notes']);
    assert.equal(done.status, 0, done.stderr + done.stdout);
    assert.match(done.stdout, /note rewritten at 1\. d4 Nf6 2\. Nf3 d5 \(Main\): transposes to 1\. d4 d5 2\. Nf3 Nf6 \(chapter Old\) \(its line is gone from this study/);
    // The study itself lost the line: named, with the other study that holds it.
    assert.match(done.stdout, /WENT NOWHERE: 2 place\(s\)[\s\S]*the line reaches 1\. d4 Nf6 2\. Nf3 d5 \(Main\), which went on before at 1\. d4 d5 2\. Nf3 Nf6 \(Main\) and goes on nowhere in this study now \(only in another study: 1\. d4 d5 2\. Nf3 Nf6 \(Old\)\)/);
    assert.match(readFileSync(join(scratch, 'studies', 'Study001', 'chMain01.pgn'), 'utf8'), /transposes to 1\. d4 d5 2\. Nf3 Nf6 \(chapter Old\)/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('wentNowhere: a comment\'s line that reaches a position the change took away from the study, another study holding it said beside it', () => {
  // A comment at 2. Nf3 (after 1... Nf6) names 2... d5 3. Bf4: the position after 1. d4 d5 2. Nf3 Nf6, then after 3. Bf4.
  const before = chapter('chMain01', 'Main', '1. d4 d5 (1... Nf6 2. Nf3 {(2... d5 3. Bf4)} 2... e6 3. c4) 2. Nf3 Nf6 3. Bf4 e6 4. e3');
  const after = chapter('chMain01', 'Main', '1. d4 d5 (1... Nf6 2. Nf3 {(2... d5 3. Bf4)} 2... e6 3. c4) 2. c4');
  const found = wentNowhere([before], [after]);
  assert.deepEqual(found.map((w) => [w.where, w.line, w.comment?.text, w.before]), [
    ['comment', '1. d4 Nf6 2. Nf3 d5', '(2... d5 3. Bf4)', '1. d4 d5 2. Nf3 Nf6 (Main)'],
    ['comment', '1. d4 Nf6 2. Nf3 d5 3. Bf4', '(2... d5 3. Bf4)', '1. d4 d5 2. Nf3 Nf6 3. Bf4 (Main)'],
  ]);
  // Another repertoire study that goes on after 2... Nf6 (3. g3) is said beside it, never read as the study's own (the trial
  // study held copies of all four of h2-sidelines' places, so reading it so would have named none).
  assert.deepEqual(wentNowhere([before], [after], [OLD()]).map((w) => [w.line, w.elsewhere]), [['1. d4 Nf6 2. Nf3 d5', '1. d4 d5 2. Nf3 Nf6 (Old)'], ['1. d4 Nf6 2. Nf3 d5 3. Bf4', undefined]]);
  assert.deepEqual(wentNowhere([before], [after], [OLD('black')]).map((w) => w.elsewhere), [undefined, undefined], 'only the chapters of the side');
  assert.deepEqual(wentNowhere([before], [before]), [], 'nothing changed: nothing');
});

/* ------------------------------------------------------------------ 4. a list's words at an added part */

test('a list\'s words at an added part: read against its own position (the part\'s first move) as well as the part shown to its end', () => {
  // h2-sidelines: the note at 6... a6 (an added part shown as "a6 7. Nf3 O-O 8. h4 Nh5 9. Qg5") names 7. h4, another move at 7.
  const at = ['Nc3', 'd5', 'd4', 'Nf6', 'Bf4', 'e6', 'e3', 'Bd6', 'Qf3', 'Bxf4', 'Qxf4', 'a6'];
  const shown = [...at, 'Nf3', 'O-O', 'h4', 'Nh5', 'Qg5'];
  const text = 'Recommended: 7. Nf3, today\'s move; 7. h4 is the riskiest. Against castling, 8. h4.';
  assert.equal(positionWords(text, shown).length, 1, 'read against the part\'s last move alone: 7. h4 wanted its line from move 1');
  assert.deepEqual(positionWords(text, at, shown), []);
  // Still a finding: a move branching off well before the position.
  assert.equal(positionWords('Not 3. Nf3 here.', at, shown).length, 1);
});

test('lint --list reads an added part\'s words at the part\'s first move', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-h2sides-lint-'));
  try {
    const repo = dataRepo(dir, [{ sid: 'Study001', name: 'Test', kind: 'repertoire', chapters: [chapter('chMain01', 'Main', '1. d4 d5 2. Nf3 Nf6 3. Bf4 e6 (3... c5 4. e3 Nc6 5. c3) 4. e3')] }]);
    const item = { id: 'chMain01.added.d4,d5,Nf3,Nf6,Bf4,c5', cid: 'chMain01', kind: 'added', at: ['d4', 'd5', 'Nf3', 'Nf6', 'Bf4', 'c5'], lead: '1. d4 d5 2. Nf3 Nf6 3. Bf4', part: 'c5 4. e3 Nc6 5. c3', text: 'Recommended: 4. e3. Also possible: 4. c3.', summary: 'Added: 3... c5 is met by 4. e3, his move.', priority: 'high', first: true };
    mkdirSync(join(repo, 'review', 'Study001'), { recursive: true });
    writeFileSync(join(repo, 'review', 'Study001', 'sides.json'), `${JSON.stringify({ v: 1, sid: 'Study001', name: 'sides', title: 'Sides', created: '2026-12-18T00:00:00.000Z', from: 'a', to: 'b', chapters: { chMain01: 'Main' }, items: [item] }, null, 1)}\n`);
    const got = await run(['lint', repo, '--study', 'Study001', '--list', 'sides']);
    assert.equal(got.status, 0, got.stderr + got.stdout);
    // Read against the part's last move (5. c3), 4. c3 was "a move without its line"; at 3... c5 it is another move there.
    assert.match(got.stdout, /Nothing found\./, got.stdout);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/* ------------------------------------------------------------------ 5. lines --since, line by line */

test('lines --since checks only the lines no comment had at REV, by position and moves', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-h2sides-lines-'));
  try {
    const repo = dataRepo(dir, [{ sid: 'Study001', name: 'Test', kind: 'repertoire', chapters: [chapter('chMain01', 'Main', '1. d4 d5 2. Nf3 {(2... c5 3. e3)} Nf6 3. Bf4')] }]);
    const base = git(repo, 'rev-parse', 'HEAD');
    // The batch appends a line to his comment, and re-homes his line under another order (1... Nf6 2. Nf3 d5 is the same position).
    writeFileSync(join(repo, 'studies', 'Study001', 'chMain01.pgn'), chapterFileText(chapter('chMain01', 'Main', '1. d4 d5 (1... Nf6 2. Nf3 d5 {(3. Bf4 e6)} 3. Bf4) 2. Nf3 {(2... c5 3. e3) (2... e6 3. Bf4)} Nf6 3. Bf4')));
    const got = await run(['lines', repo, '--study', 'Study001', '--since', base]);
    assert.equal(got.status, 0, got.stderr);
    assert.match(got.stdout, /plays: \(2\.\.\. e6 3\. Bf4\)/);
    assert.doesNotMatch(got.stdout, /plays: \(2\.\.\. c5 3\. e3\)/, 'his line as it was: not checked again');
    assert.match(got.stdout, /plays: \(3\. Bf4 e6\)/, 'a new line in a new comment');
    assert.match(got.stdout, /1 line\(s\) in them as the study had them at [0-9a-f]+ \(by position and moves\), not checked again\./);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
