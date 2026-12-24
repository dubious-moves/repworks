// validate-data (PLAN.md §4.4): it accepts the fixture data repo, and rejects a chapter missing
// from disk, a malformed study.json and an unknown format; a bad progress line is a warning.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { readTree } from '../../../../scripts/read-tree.ts';
import { validateDataRepo } from '../../../../src/core/data/validate.ts';
import { writeReplyFile } from '../../../../src/core/repertoire/replyFile.ts';

const FIXTURE = join(import.meta.dirname, '../../../fixtures/data-repo');
const fixture = () => readTree(FIXTURE);
const messages = (issues: { path: string; message: string; line?: number }[]) => issues.map((i) => `${i.path}${i.line ? `:${i.line}` : ''}: ${i.message}`);

test('the fixture data repo passes with no errors or warnings', () => {
  const report = validateDataRepo(fixture());
  assert.deepEqual(report, { errors: [], warnings: [] });
});

test('a chapter listed in study.json but missing from disk is an error', () => {
  const files = fixture();
  files.delete('studies/Rep0Najd/Ch2Alapn.pgn');
  assert.deepEqual(messages(validateDataRepo(files).errors), ['studies/Rep0Najd/study.json: lists chapter Ch2Alapn, which has no file']);
});

test('a malformed study.json is an error, with every reason', () => {
  const files = fixture();
  files.set('studies/Rep0Najd/study.json', '{ "format": 1, "id": "Wrong123", "name": "", "kind": "course", "chapters": ["Ch1Najdf", "Ch1Najdf"] }');
  assert.deepEqual(messages(validateDataRepo(files).errors), [
    'studies/Rep0Najd/study.json: id Wrong123 doesn\'t match its folder Rep0Najd',
    'studies/Rep0Najd/study.json: name must be a non-empty string',
    'studies/Rep0Najd/study.json: kind must be "repertoire" or "reference", found "course"',
    'studies/Rep0Najd/study.json: chapters lists an ID twice',
  ]);
  files.set('studies/Rep0Najd/study.json', '{ "format": 1, ');
  assert.match(messages(validateDataRepo(files).errors)[0]!, /study\.json: not JSON/);
});

test('a progress line that will not parse is a warning, and the rest of the file still counts', () => {
  const files = fixture();
  const path = 'progress/Desktop1/2026-10-05.jsonl';
  files.set(path, `${files.get(path)}{"v":1,"n":4,"t":"2026-10-05T15:00:00Z","k":"review","card":"r|x|e2e4","g":9}\nnot json at all\n`);
  const report = validateDataRepo(files);
  assert.deepEqual(report.errors, []);
  assert.deepEqual(messages(report.warnings), [
    `${path}:4: g must be a grade from 1 to 4: {"v":1,"n":4,"t":"2026-10-05T15:00:00Z","k":"review","card":"r|x|e2e4","g":9}`,
    `${path}:5: not JSON: not json at all`,
  ]);
});

test('a storm file (§5.102): read in full passes; lines this version can’t read are a warning', () => {
  const files = fixture();
  const good = '{"v":1,"fen":"rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2","side":"white","ply":2,"lines":[],"names":[],"arrived":null,"scored":[{"u":"g1f3","s":30}],"src":"cdb","depth":0,"invented":false,"unc":null,"games":null,"at":1}';
  files.set('storm/Desktop1/2026-10-05.1.jsonl', good + '\n');
  assert.deepEqual(validateDataRepo(files), { errors: [], warnings: [] });
  files.set('storm/Desktop1/2026-10-05.1.jsonl', good + '\nnot json\n');
  assert.deepEqual(messages(validateDataRepo(files).warnings), ["storm/Desktop1/2026-10-05.1.jsonl: 1 line(s) this version can't read as a storm position: they are left out, and the file is never rewritten"]);
});

test('other problems: unknown format, unlisted chapter, missing device, a clashing n, stray files', () => {
  const files = fixture();
  files.set('repworks.json', '{ "format": 2 }');
  files.set('studies/Rep0Najd/Ch3Extra.pgn', '[Event "x"]\n[Result "*"]\n\n1. d4 *\n');
  files.delete('devices/Phone001.json');
  files.set('progress/Desktop1/2026-10-06.jsonl', '{"v":1,"n":2,"t":"2026-10-06T08:00:00.000Z","k":"forget","card":"r|x|e2e4"}\n');
  files.set('notes.txt', 'hello');
  // A session's notes on a study are no stray files (PLAN.md §5.219); notes outside a study's folder are.
  files.set('notes/Rep0Najd/rules.md', '# Rules');
  files.set('notes/Rep0Najd/batches/batch-6/ops.json', '{}');
  files.set('notes/readme.md', 'stray');
  files.set('studies/Rep0Najd/Ch1Najdf.conflict-Phone001.pgn', '[Event "x"]\n\n1. e4 *\n');
  // A study's review order (§5.251): read, and one that can't be read is named.
  files.set('priority/Rep0Najd.json', '{ "format": 1, "sides": {} }\n');
  files.set('priority/Rep0Othr.json', '{ "format": 1, "sides": { "red": {} } }\n');
  // A repertoire study's idea links (§5.276): an entry the app can't read is named, a file that can't be read too.
  files.set('idea-links/Rep0Najd.json', JSON.stringify({ format: 1, links: [{ deck: 'IdeasFra', cid: 'Chapter1', at: '1. e4 c5', why: 'ok' }, { deck: 'IdeasFra', cid: 'Chapter2', at: '1. e4 e4', why: 'bad' }] }));
  files.set('idea-links/Rep0Othr.json', '{ "format": 3 }');
  const report = validateDataRepo(files);
  assert.deepEqual(messages(report.errors), ['repworks.json: format 2: this code reads format 1']);
  assert.deepEqual(messages(report.warnings), [
    'idea-links/Rep0Najd.json: links[1]: at "1. e4 e4" has an illegal move or none: the app leaves the entry out',
    "idea-links/Rep0Othr.json: this version can't read it as idea links (format must be 1, found 3): no card is linked, and the file is never rewritten",
    'notes.txt: not part of format 1: the app ignores it',
    'notes/readme.md: not part of format 1: the app ignores it',
    "priority/Rep0Othr.json: this version can't read it as a review order (sides.red: a side is white or black): reviews go by recall, and the file is never rewritten",
    "studies/Rep0Najd/Ch1Najdf.conflict-Phone001.pgn: a copy of chapter Ch1Najdf kept from device Phone001 when it couldn't be merged: resolve it, then delete it",
    "studies/Rep0Najd/Ch3Extra.pgn: not in study.json's chapter list: it is shown after the listed ones",
    'progress/Desktop1/2026-10-06.jsonl: n 2 also appears, different, in progress/Desktop1/2026-10-05.jsonl',
    'devices/Phone001.json: missing for a device that has progress files',
  ]);
});

test('an order of lessons (§5.329): one that can’t be read, a bad entry and a lesson not here are errors, since only a session writes it', () => {
  const files = fixture();
  files.set('lesson-order/Rep0Najd.json', JSON.stringify({ format: 1, lines: [{ line: '1. e4 c5', lessons: ['not-here'] }, { line: '1. e4 e4', lessons: ['x'] }] }));
  files.set('lesson-order/Rep0Othr.json', '{ "format": 3 }');
  assert.deepEqual(messages(validateDataRepo(files).errors), [
    'lesson-order/Rep0Najd.json: lines[1]: line must be moves from the start, each legal: the app leaves the entry out',
    "lesson-order/Rep0Othr.json: this version can't read it as an order of lessons (format must be 1, found 3): the lessons stand as without it, and the file is never rewritten",
    "lesson-order/Rep0Najd.json: names the lesson not-here, which isn't in the repo",
  ]);
});

test('reply shares (§5.321): one that can’t be read is an error, since only a script writes them; one for no study here is named', () => {
  const files = fixture();
  const good = (study: string) => writeReplyFile({ study, made: '2026-12-23T20:00:00.000Z', ratings: [1800], speeds: ['blitz'], positions: new Map() });
  files.set('replies/Rep0Najd.json', good('Rep0Najd'));
  assert.deepEqual(messages(validateDataRepo(files).errors), []);
  assert.deepEqual(messages(validateDataRepo(files).warnings), []);
  files.set('replies/Rep0Najd.json', good('Rep0Othr'));
  files.set('replies/Rep0Gone.json', good('Rep0Gone'));
  const report = validateDataRepo(files);
  assert.deepEqual(messages(report.errors), ["replies/Rep0Najd.json: this version can't read it as reply shares (says it is study Rep0Othr, not Rep0Najd): the app leaves it out, and never rewrites the file"]);
  assert.deepEqual(messages(report.warnings), ["replies/Rep0Gone.json: study Rep0Gone isn't in the repo: its shares are never read"]);
});

test('scripts/validate-data.ts prints the issues and fails on errors', () => {
  const script = join(import.meta.dirname, '../../../../scripts/validate-data.ts');
  const ok = spawnSync(process.execPath, [script, FIXTURE], { encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /9 files, 0 error\(s\), 0 warning\(s\)/);
});

test('chapter files: unreadable or illegal is an error; what the app would rewrite is a warning', () => {
  const files = fixture();
  const ch = 'studies/Rep0Najd/Ch2Alapn.pgn';
  files.set(ch, '[Event "x"]\n[Variant "Atomic"]\n\n1. e4 *\n');
  assert.deepEqual(messages(validateDataRepo(files).errors), [`${ch}: the app can't read it, so it will never rewrite it: only standard chess is supported, not Atomic`]);
  files.set(ch, '[Event "x"]\n[Result "*"]\n\n1. e4 c5 2. Ke3 *\n');
  assert.deepEqual(messages(validateDataRepo(files).errors), [`${ch}: illegal move Ke3 after e4 c5: the app would cut it and everything after it`]);
  // The c3 knight is pinned, so only the d4 knight can go to b5: "Ndb5" says more than it needs.
  files.set(ch, '[Event "x"]\n[Result "*"]\n\n1. e4 e5 2. Nf3 Nc6 3. d4 exd4 4. Nxd4 Qh4 5. Nc3 Bb4 6. Ndb5 *\n');
  const report = validateDataRepo(files);
  assert.deepEqual(report.errors, []);
  assert.deepEqual(messages(report.warnings), [
    `${ch}: Ndb5 is written Nb5 by the app (at e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Qh4 Nc3 Bb4 Nb5)`,
    `${ch}: not in the app's own layout: its next edit rewrites the whole file`,
  ]);
});
