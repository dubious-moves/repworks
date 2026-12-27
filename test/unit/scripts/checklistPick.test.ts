// Lines added to a checklist from a cloud session (PLAN.md §5.278, scripts/checklist-pick-lib.ts):
// the events read back by the app's own reader (the replay, then `picksOf`, as app/checklist.ts's
// `picksIn`), the study's refusal, a line picked already, and the device's numbering.
//
// Controls (each assertion was seen to fail with the code changed, then the change undone):
// - `nextN` returning 1 whatever the device wrote: "numbered after the device's last event" fails;
// - `planPicks` without the `studyHasLine` check: "a line the study does not play" fails;
// - `planPicks` without the picked set: "a line picked already" fails;
// - `lineToUci` writing chessops' own castling (e1h1): "a line from SAN" fails.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { picksOf } from '../../../src/core/games/checklist.ts';
import { checklistListCard } from '../../../src/core/progress/cards.ts';
import { formatEvent, parseLog, type PickEvent } from '../../../src/core/progress/events.ts';
import { readProgress } from '../../../src/core/progress/files.ts';
import { Replay } from '../../../src/core/progress/replay.ts';
import { readTree } from '../../../scripts/read-tree.ts';
import { cloudDevice } from '../../../scripts/storm/data.ts';
import { currentPicked, currentPicks, lineToUci, nextN, planPicks, readPickStudy, sanLine } from '../../../scripts/checklist-pick-lib.ts';

const FIXTURE = join(import.meta.dirname, '..', '..', 'fixtures', 'data-repo');
const SID = 'Rep0Najd';
const NOW = '2026-12-11T10:00:00.000Z';

/** The picks as the app reads them: every device's progress replayed, the study's `t|` card's pick events, `picksOf`. */
function appPicks(files: ReadonlyMap<string, string>): string[] {
  const replay = new Replay();
  replay.add(readProgress(files).events);
  const events: PickEvent[] = [];
  for (const e of replay.eventsOf(checklistListCard(SID))) if (e.event?.k === 'pick') events.push(e.event);
  return picksOf(events, 'black');
}

const withFile = (files: ReadonlyMap<string, string>, file: [string, string] | undefined) => new Map([...files, ...(file ? [file] : [])]);

test('a line from SAN with move numbers, or UCI, and back', () => {
  assert.deepEqual(lineToUci('1. e4 c5 2. Nf3 d6'), ['e2e4', 'c7c5', 'g1f3', 'd7d6']);
  assert.deepEqual(lineToUci('e2e4 c7c5'), ['e2e4', 'c7c5']);
  // Castling as the app writes it (the king's two squares), from SAN or either UCI spelling.
  const castle = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'e1g1'];
  assert.deepEqual(lineToUci('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O'), castle);
  assert.deepEqual(lineToUci('e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 e1h1'), castle);
  assert.equal(sanLine(castle), '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O');
  assert.equal(sanLine(['e2e4', 'c7c5', 'g1f3']), '1. e4 c5 2. Nf3');
  assert.throws(() => lineToUci('1. e4 e5 2. Bf5'), /not a legal move/);
});

test('picks written by the cloud device are read back by the app’s replay and picksOf, a line ending on a reply included', () => {
  const files = readTree(FIXTURE);
  const study = readPickStudy(files, SID);
  assert.deepEqual([...study.colors], ['black']);
  const dev = cloudDevice(files, () => 0.5, NOW);
  assert.ok(dev.file, 'the fixture has no cloud device: a new one');
  const lines = [lineToUci('1. e4 c5 2. Nf3 d6 3. d4 cxd4'), lineToUci('1. e4 c5 2. Nf3 Nc6 3. d4')];
  const plan = planPicks(files, study, 'black', dev.id, lines, NOW);
  assert.deepEqual(plan.refused, []);
  assert.equal(plan.file?.[0], `progress/${dev.id}/2026-12-11.jsonl`);
  const after = withFile(files, plan.file);
  assert.deepEqual(appPicks(after), lines.map((l) => l.join(' ')));
  assert.deepEqual(currentPicks(after, SID, 'black'), appPicks(after));
  // As the app writes it: formatEvent's text, n from 1 on a device with no events.
  const parsed = parseLog(plan.file![1]);
  assert.deepEqual(parsed.problems, []);
  assert.deepEqual(parsed.lines.map((l) => l.n), [1, 2]);
  assert.equal(parsed.lines[0]!.raw, formatEvent({ v: 1, n: 1, t: NOW, k: 'pick', card: checklistListCard(SID), color: 'black', m: lines[0]!.join(' '), on: true }));
});

test('a line the study does not play is refused, and so is a line picked already', () => {
  const files = readTree(FIXTURE);
  const study = readPickStudy(files, SID);
  const plan = planPicks(files, study, 'black', 'Cloud001', [lineToUci('1. e4 c5 2. Nf3 e6'), lineToUci('1. e4 c5 2. c3 Nf6')], NOW);
  assert.deepEqual(plan.added, ['e2e4 c7c5 c2c3 g8f6']);
  assert.match(plan.refused[0]!.reason, /does not play/);
  const again = planPicks(withFile(files, plan.file), study, 'black', 'Cloud001', [lineToUci('1. e4 c5 2. c3 Nf6'), lineToUci('1. e4 c5 2. c3 Nf6')], NOW);
  assert.deepEqual(again.added, []);
  assert.match(again.refused[0]!.reason, /already/);
  assert.equal(again.file, undefined);
  // Taken out on another device (✕, on: false): it may be picked again.
  const out = formatEvent({ v: 1, n: 9, t: '2026-12-11T11:00:00.000Z', k: 'pick', card: checklistListCard(SID), color: 'black', m: 'e2e4 c7c5 c2c3 g8f6', on: false });
  const taken = withFile(withFile(files, plan.file), ['progress/Phone001/2026-12-11.jsonl', `${out}\n`]);
  assert.deepEqual(appPicks(taken), []);
  assert.deepEqual(planPicks(taken, study, 'black', 'Cloud001', [lineToUci('1. e4 c5 2. c3 Nf6')], '2026-12-11T12:00:00.000Z').added, ['e2e4 c7c5 c2c3 g8f6']);
});

test('--remove takes a picked line out as ✕ does (on: false), and refuses one not picked', () => {
  const files = readTree(FIXTURE);
  const study = readPickStudy(files, SID);
  const line = lineToUci('1. e4 c5 2. c3 Nf6');
  const added = withFile(files, planPicks(files, study, 'black', 'Cloud001', [line], NOW).file);
  const out = planPicks(added, study, 'black', 'Cloud001', [line, lineToUci('1. e4 c5 2. Nf3 d6')], NOW, false);
  assert.deepEqual(out.added, [line.join(' ')]);
  assert.match(out.refused[0]!.reason, /not in the checklist/);
  assert.deepEqual(appPicks(withFile(added, out.file)), []);
  assert.match(parseLog(out.file![1]).lines[1]!.raw, /"on":false/);
});

test('--leave-out (§5.285): a line picked already picked again with the moves it leaves out, read back as the app reads them', () => {
  const files = readTree(FIXTURE);
  const study = readPickStudy(files, SID);
  const line = lineToUci('1. e4 c5 2. c3 Nf6');
  const added = withFile(files, planPicks(files, study, 'black', 'Cloud001', [line], NOW).file);
  // Picked again without --leave-out: refused, as before.
  assert.match(planPicks(added, study, 'black', 'Cloud001', [line], NOW).refused[0]!.reason, /already in the checklist/);
  const out = planPicks(added, study, 'black', 'Cloud001', [line], NOW, true, ['e5', 'Nbd2']);
  assert.deepEqual(out.refused, []);
  const after = withFile(added, out.file);
  assert.deepEqual(currentPicked(after, SID, 'black'), [{ m: line.join(' '), x: ['e5', 'Nd2'] }]);
  assert.deepEqual(appPicks(after), [line.join(' ')]);
  assert.match(parseLog(out.file![1]).lines[1]!.raw, /"x":\["e5","Nd2"\]/);
  // None clears them; a move that isn't SAN is refused before anything is written.
  const cleared = withFile(after, planPicks(after, study, 'black', 'Cloud001', [line], NOW, true, []).file);
  assert.deepEqual(currentPicked(cleared, SID, 'black'), [{ m: line.join(' '), x: [] }]);
  assert.throws(() => planPicks(after, study, 'black', 'Cloud001', [line], NOW, true, ['e2e4']), /SAN/);
  // With its number (§5.337), only as White's next move after the line: another number is refused, for that line alone.
  const other = lineToUci('1. e4 c5');
  const next = planPicks(added, study, 'black', 'Cloud001', [line, other], NOW, true, ['3.e5', 'Nbd2']);
  assert.deepEqual(next.added, [line.join(' ')]);
  assert.match(next.refused[0]!.reason, /^3\.e5 is not the opponent's next move after it: that is 2\.$/);
  assert.deepEqual(currentPicked(withFile(added, next.file), SID, 'black'), [{ m: line.join(' '), x: ['3.e5', 'Nd2'] }]);
});

test('numbered after the device’s last event, in its day file with the earlier lines kept', () => {
  const files = readTree(FIXTURE);
  const study = readPickStudy(files, SID);
  const first = planPicks(files, study, 'black', 'Cloud001', [lineToUci('1. e4 c5 2. c3 Nf6')], NOW);
  const mid = withFile(files, first.file);
  assert.equal(nextN(mid, 'Cloud001'), 2);
  const second = planPicks(mid, study, 'black', 'Cloud001', [lineToUci('1. e4 c5 2. Nf3 d6 3. d4 cxd4')], NOW);
  assert.equal(second.file?.[0], first.file?.[0]);
  assert.deepEqual(parseLog(second.file![1]).lines.map((l) => l.n), [1, 2]);
  // Another device's numbers are its own.
  assert.equal(nextN(files, 'Phone001') > 1, true);
});

test('a study that is not there is refused', () => {
  assert.throws(() => readPickStudy(readTree(FIXTURE), 'Nothere1'), /no study/);
});
