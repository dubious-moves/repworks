// The order of a checklist line's lessons (PLAN.md §5.329), the script's side: `scripts/lessons/order.ts`
// (order-lib.ts) finds the lessons the app shows under each line, proposes an order by where each belongs,
// keeps an order that is there, puts in what it lacks and takes out what is gone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Chess } from 'chessops/chess';
import { positionKeyOf } from '../../../src/core/chess/positionKey.ts';
import { parseUciMove } from '../../../src/core/chess/uci.ts';
import { parseLessonOrder } from '../../../src/core/lessons/order.ts';
import { readTree } from '../../../scripts/read-tree.ts';
import { readChecklist } from '../../../scripts/checklist-notes-lib.ts';
import { lineToUci, planPicks, readPickStudy } from '../../../scripts/checklist-pick-lib.ts';
import { lessonsIn, planOrders, readOrders, upToDate, writeOrders } from '../../../scripts/lessons/order-lib.ts';
import { cloudDevice } from '../../../scripts/storm/data.ts';
import { lessonText } from '../../support/lessonFixture.ts';

const SID = 'Rep0Najd';
const NOW = '2026-12-25T00:00:00.000Z';
const head = (name: string) => `[Event "Test repertoire: ${name}"]\n[Result "*"]\n[StudyName "Test repertoire"]\n[ChapterName "${name}"]\n[Orientation "black"]\n\n`;
// 2... Nc6's line ends at 4. Nxd4, where the other chapter goes on: its lines are past a note there.
const MAIN = `${head('Main line')}1. e4 c5 2. Nf3 d6 (2... Nc6 3. d4 cxd4 4. Nxd4 { transposes to 2. d4 cxd4 3. Nf3 Nc6 4. Nxd4 }) 3. d4 cxd4 4. Nxd4 Nf6 *\n`;
const OTHER = `${head('By 2. d4')}1. e4 c5 2. d4 cxd4 3. Nf3 Nc6 4. Nxd4 Nf6 5. Nc3 e5 *\n`;

/** A lesson whose one "your move" is after `moves`. */
function lesson(id: string, moves: string, answer: string, over: object = {}) {
  const pos = Chess.default();
  for (const uci of lineToUci(moves)) pos.play(parseUciMove(pos, uci)!);
  return lessonText({ id, study: SID, side: 'black', anchors: [positionKeyOf(pos)], steps: [{ moves, text: 'Your move.', ask: { moves: [answer] } }], ...over });
}

function dataRepo(order?: object) {
  const files = readTree(join(import.meta.dirname, '..', '..', 'fixtures', 'data-repo'));
  files.set(`studies/${SID}/Ch1Najdf.pgn`, MAIN);
  files.set(`studies/${SID}/Ch2Alapn.pgn`, OTHER);
  files.set(`lessons/${SID}/a-past-the-note.json`, lesson('a-past-the-note', '1. e4 c5 2. d4 cxd4 3. Nf3 Nc6 4. Nxd4 Nf6 5. Nc3', 'e5'));
  files.set(`lessons/${SID}/b-late.json`, lesson('b-late', '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4', 'Nf6'));
  files.set(`lessons/${SID}/c-early.json`, lesson('c-early', '1. e4 c5 2. Nf3', 'd6'));
  if (order) files.set(`lesson-order/${SID}.json`, JSON.stringify(order));
  const dev = cloudDevice(files, () => 0.5, NOW);
  const picks = planPicks(files, readPickStudy(files, SID), 'black', dev.id, [lineToUci('1. e4 c5 2. Nf3'), lineToUci('1. e4 c5 2. d4 cxd4 3. Nf3 Nc6 4. Nxd4')], NOW);
  assert.deepEqual(picks.refused, []);
  for (const f of [picks.file, dev.file]) if (f) files.set(f[0], f[1]);
  return files;
}
const planOf = (files: ReadonlyMap<string, string>) => planOrders(readChecklist(files, SID, 'black'), lessonsIn(files, SID), [], [], readOrders(files, SID));
const NF3 = '1. e4 c5 2. Nf3';
const D4 = '1. e4 c5 2. d4 cxd4 3. Nf3 Nc6 4. Nxd4';

test('without a file: a line’s own lessons by their first position, then those past a note', () => {
  const files = dataRepo();
  assert.equal(lessonsIn(files, SID).length, 3, 'the lessons read');
  const plan = planOf(files);
  assert.deepEqual(plan.map((p) => [p.line, p.proposed]), [[NF3, ['c-early', 'b-late', 'a-past-the-note']], [D4, ['c-early', 'a-past-the-note']]], 'the other line is reached by 2. Nf3 too, so c-early is on the way in');
  assert.deepEqual(plan[0]!.lessons.map((l) => l.place), [{ tier: 0, ply: 3 }, { tier: 0, ply: 7 }, { tier: 1, ply: 9 }]);
  assert.ok(plan.every((p) => !upToDate(p)));
});

test('an order that is there is kept, a new lesson goes in by its place, a gone one goes out, another position’s entry stays', () => {
  const files = dataRepo({
    format: 1,
    lines: [
      { line: '1. d4', lessons: ['b-late'] },
      { line: NF3, lessons: ['a-past-the-note', 'was-here', 'b-late'] },
    ],
  });
  const [nf3, d4] = planOf(files);
  assert.deepEqual(nf3!.added, ['c-early']);
  assert.deepEqual(nf3!.gone, ['was-here']);
  assert.deepEqual(nf3!.proposed, ['c-early', 'a-past-the-note', 'b-late'], 'his order of the two is kept');
  const text = writeOrders([nf3!, d4!], readOrders(files, SID));
  const read = parseLessonOrder(text);
  assert.ok(read.ok);
  assert.deepEqual(read.value.lines.map((l) => [l.line, l.lessons]), [[NF3, ['c-early', 'a-past-the-note', 'b-late']], [D4, ['c-early', 'a-past-the-note']], ['1. d4', ['b-late']]]);
  // Written once, nothing is left to do.
  files.set(`lesson-order/${SID}.json`, text);
  const again = planOf(files);
  assert.ok(again.every(upToDate));
  assert.equal(writeOrders(again, readOrders(files, SID)), text);
});

test('a lesson across chapters is on no line, and a file that can’t be read stops the run', () => {
  const files = dataRepo();
  files.set(`lessons/${SID}/c-early.json`, lesson('c-early', NF3, 'd6', { general: true }));
  assert.deepEqual(planOf(files)[0]!.proposed, ['b-late', 'a-past-the-note']);
  files.set(`lesson-order/${SID}.json`, '{ "format": 2 }');
  assert.throws(() => planOf(files), /format must be 1/);
});

test('the command: exit 1 while an entry is missing, --write writes it, exit 0 after', () => {
  const dir = mkdtempSync(join(tmpdir(), 'order-'));
  for (const [path, text] of dataRepo()) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  const run = (...more: string[]) => spawnSync(process.execPath, ['scripts/lessons/order.ts', dir, '--study', SID, ...more], { cwd: join(import.meta.dirname, '..', '..', '..'), encoding: 'utf8' });
  const first = run();
  assert.equal(first.status, 1, first.stderr);
  assert.match(first.stdout, /1\. 1\. e4 c5 2\. Nf3\n {3}\+ c-early {2}\(after 2\.\)\n {3}\+ b-late {2}\(after 4\.\)\n {3}\+ a-past-the-note {2}\(after 5\., past a note\)/);
  assert.match(first.stdout, /2 checklist line\(s\), 2 with lessons; 2 not up to date/);
  assert.equal(run('--write').status, 0);
  assert.equal(parseLessonOrder(readFileSync(join(dir, 'lesson-order', `${SID}.json`), 'utf8')).ok, true);
  assert.equal(run().status, 0);
});
