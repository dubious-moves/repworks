// The owner's word of 2026-12-01 (PLAN.md §5.241): "Yes, strict 1 in 5,000, and convert my single-move branches. Generally,
// I want "my own moves" to be treated the same as any built move - I want them to be questioned to see if there are better
// alternatives. However, if I've made somewhat deep continuations, it's probably because I think that the position deserves
// it (although I can be wrong and questioned)."
// - The mid and hard bars are strict: a move met under its bar makes no reply drilled or unclear.
// - A drilled single-move branch of his is judged as a session's (the width rule, judge --check); what he named is kept.
// - A deeper line of his is kept drilled whatever a bar or the width rule says, and listed apart.
// - His own moves get the reading a session's move gets in pass 1; a move he decided by word stays a question at most, and a
//   change that would remove his line below a move is a question to him.
// Each with a control.

import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { classOf, setHardBar, type MoveRow } from '../../../scripts/audit/difficulty.ts';
import type { Inventory, Row } from '../../../scripts/audit/inventory.ts';
import { depthIn, judgeCheck, judgeCheckText, judgeRows, judgeRowText, WIDTH_DEFAULT, type JudgeRow, type WidthRule } from '../../../scripts/audit/judge.ts';
import { moveRows, reading, type MoveFlag } from '../../../scripts/audit/moves.ts';
import { sansOf } from '../../../scripts/audit/study.ts';
import type { Chapter } from '../../../src/core/study/model.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';

afterEach(() => setHardBar());

const AT = '1. d4 d5 2. c4';
const move = (line: string, expLoss: number): MoveRow => ({ path: sansOf(line), line, pFind: 0.5, expLoss, cls: classOf(expLoss), ours: 50, behind: 0, natural: [] });
const reply = (san: string, share: number, reachAll: number, owner = false, ours: string[] = ['Nf3']) => ({ san, share, games: 100, reach: reachAll, reachAll, ours, below: 1, single: ours.length === 1, common: false, owner, comment: '' });
const row = (line: string, replies: ReturnType<typeof reply>[]): Row => ({ chapter: 'Main', path: sansOf(line), line, games: 1000, reach: 0, reachAll: 0, replies, uncovered: [] }) as Row;
const judge = (rows: Row[], moves: MoveRow[], width?: WidthRule) =>
  judgeRows({ inv: { rows, unknown: [] } as Inventory, hardest: new Map(), moves, has: () => true, next: () => undefined, lineOf: (p) => p.join(' '), ...(width ? { width } : {}) });
const by = (rows: JudgeRow[], line: string) => rows.find((r) => r.path.join(' ') === sansOf(line).join(' '))!;

test('strict bars: a mid move met between 1 in 6,667 and 1 in 5,000 makes no reply unclear; at the bar it drills', () => {
  // The 47 rows of whole-chapter-240.md: "mid on Qg3, met 1 in 6,206: within a quarter of 1 in 5,000", unclear and drilled until §5.241.
  const under = by(judge([row(AT, [reply('e6', 0.3, 1 / 6206)])], [move(`${AT} e6 3. Nf3`, 3.5)]), `${AT} e6`);
  assert.deepEqual([under.verdict, under.drill, under.unclear, under.easyUnclear], ['clickable', false, undefined, undefined]);
  // Control: at the bar, drilled by the letter.
  assert.equal(by(judge([row(AT, [reply('e6', 0.3, 1 / 5000)])], [move(`${AT} e6 3. Nf3`, 3.5)]), `${AT} e6`).drill, true);
  // A hard move met under the bar: no longer unclear either (it was "within a quarter of 1 in 5,000" until §5.241).
  const hard = by(judge([row(AT, [reply('e6', 0.3, 1 / 6000)])], [move(`${AT} e6 3. Nf3`, 6)]), `${AT} e6`);
  assert.deepEqual([hard.drill, hard.unclear], [false, undefined]);
});

// His Nc6 with one move of ours (single) and his c6 with a line below it (deep): two of our moves drilled on a line.
const tree = (share: number, reach: number) => [
  row(AT, [reply('Nc6', share, reach, true), reply('c6', share, reach, true), reply('e6', share, reach, false)]),
  row(`${AT} c6 3. Nf3`, [reply('Bf5', 0.5, reach / 2, true, ['Qb3'])]),
];

test('a single-move branch of his is judged as a session\'s; a deeper line of his is kept and listed apart', () => {
  // Easy answers at 1 in 3,000: the measure reads all three as clickable lines.
  const moves = [move(`${AT} Nc6 3. Nf3`, 0.5), move(`${AT} c6 3. Nf3`, 0.5), move(`${AT} e6 3. Nf3`, 0.5), move(`${AT} c6 3. Nf3 Bf5 4. Qb3`, 0.5)];
  const rows = judge(tree(0.3, 1 / 3000), moves);
  assert.deepEqual([by(rows, `${AT} Nc6`).his, by(rows, `${AT} c6`).his, by(rows, `${AT} e6`).his], ['single', 'deep', undefined]);
  const check = judgeCheck(rows, []);
  assert.deepEqual(check.cuts.map((r) => r.path.at(-1)), ['Nc6', 'e6'], 'his single-move branch is counted like a session\'s; his deeper c6 is not');
  assert.deepEqual(check.hisDeep.map((r) => r.path.at(-1)), ['c6']);
  const text = judgeCheckText(check, { id: 'x' } as unknown as Chapter);
  assert.ok(text.includes('HIS SINGLE-MOVE BRANCH (judged as any other, §5.241)'), text);
  assert.ok(text.includes('SAY   his deeper lines the measure or the width rule reads as a clickable line: 1'), text);
  assert.ok(judgeRowText(by(rows, `${AT} c6`)).includes('HIS DEEPER LINE (the owner, 2026-12-01): kept drilled whatever a bar or the width rule says; the measure reads it'));
  assert.ok(judgeRowText(by(rows, `${AT} Nc6`)).includes('HIS SINGLE-MOVE BRANCH (the owner, 2026-12-01): judged as any other'));
  // Control: what he named stays, single or not.
  const named = judge(tree(0.3, 1 / 3000), moves, { ...WIDTH_DEFAULT, exceptions: [`${AT} Nc6`] });
  assert.equal(by(named, `${AT} Nc6`).named, 'his exception (audit.json exceptions)');
  assert.deepEqual(judgeCheck(named, []).cuts.map((r) => r.path.at(-1)), ['e6']);
  const kept = judge(tree(0.3, 1 / 3000), moves, { ...WIDTH_DEFAULT, keep: [AT] });
  assert.deepEqual(judgeCheck(kept, []).cuts.map((r) => r.path.at(-1)), [], 'width.keep above them: all kept');
});

test('the width rule: his narrow single-move branch becomes a clickable line, his narrow deeper line is kept', () => {
  // 3% at its position, hard answers reached 1 in 3,000: drilled by the measure, narrow by the width rule.
  const moves = [move(`${AT} Nc6 3. Nf3`, 6), move(`${AT} c6 3. Nf3`, 6), move(`${AT} e6 3. Nf3`, 6), move(`${AT} c6 3. Nf3 Bf5 4. Qb3`, 0.5)];
  const rows = judge(tree(0.03, 1 / 3000), moves, WIDTH_DEFAULT);
  assert.deepEqual([by(rows, `${AT} Nc6`).width?.kind, by(rows, `${AT} Nc6`).drill], ['clickable', false]);
  assert.deepEqual([by(rows, `${AT} c6`).width?.kind, by(rows, `${AT} c6`).width?.text, by(rows, `${AT} c6`).drill], ['kept', 'his own', true]);
  assert.deepEqual([by(rows, `${AT} e6`).width?.kind, by(rows, `${AT} e6`).drill], ['clickable', false], 'control: a session\'s, as before');
  const check = judgeCheck(rows, []);
  assert.deepEqual(check.narrow.map((r) => r.path.at(-1)), ['Nc6', 'e6']);
  assert.deepEqual(check.hisDeep.map((r) => r.path.at(-1)), ['c6']);
});

test('pass 1: his own move reads as any built move; a decision of his stays a question; his line below makes a change a question', () => {
  const f: MoveFlag = { before: '1. e4 e5', ours: 'Nf3', line: '1. e4 e5 2. Nf3', where: 'tree', sources: [{ kind: 'FLAG', text: 'x' }], others: ['Bc4'], reach: 1 / 400 };
  const r = (ours: number, other: number) => ({ ours, oursGames: 500, other: 'Bc4', otherValue: other, otherGames: 500, gap: ours - other });
  const own = { ...f, his: 'his own move (in his original file)' };
  assert.equal(reading(own, r(58, 63), r(58, 62)).reading, 'CHANGE?');
  assert.match(reading(own, r(58, 63), r(58, 62)).why, /It is his own move \(in his original file\): read as any built move \(§5\.241\)/);
  assert.equal(reading(own, r(60, 64), r(60, 61.5)).reading, 'CLOSE');
  // Control: the same numbers for a session's move.
  assert.equal(reading(f, r(58, 63), r(58, 62)).reading, 'CHANGE?');
  // A decision of his (corrections.md, audit.json's exceptions): never changed unasked, never asked twice.
  for (const his of ['named in corrections.md (a decision or correction of his)', 'his decision (audit.json exceptions: the replies after it)']) {
    assert.equal(reading({ ...f, his }, r(58, 63), r(58, 62)).reading, 'ASK');
  }
  // His line below it: a change is a question to him with cost's numbers; a CLOSE says so; a KEEP is untouched.
  const below = { ...own, hisBelow: 12 };
  const asked = reading(below, r(58, 63), r(58, 62));
  assert.equal(asked.reading, 'ASK');
  assert.match(asked.why, /HIS LINE BELOW: 12 move\(s\) of his own below it would go with a change, so a change is a question to him with audit\.ts cost --line "1\. e4 e5 2\. Nf3"'s numbers/);
  const close = reading(below, r(60, 64), r(60, 61.5));
  assert.deepEqual([close.reading, /HIS LINE BELOW/.test(close.why)], ['CLOSE', true]);
  assert.deepEqual([reading(below, r(62, 62.5)).reading, /HIS LINE BELOW/.test(reading(below, r(62, 62.5)).why)], ['KEEP', false]);
  // A session's move with his line below it: the same question.
  assert.equal(reading({ ...f, hisBelow: 3 }, r(58, 63), r(58, 62)).reading, 'ASK');
  // Through moveRows, as audit.ts moves reads it.
  const p = (ours: number, other: number) => [{ line: '1. e4 e5', candidates: [{ san: 'Nf3', value: ours, games: 100 }, { san: 'Bc4', value: other, games: 100 }] }];
  assert.deepEqual(moveRows([own, below], { report5: p(50, 60), report7: p(50, 60) }).map((x) => x.reading), ['CHANGE?', 'ASK']);
});

const chapterOf = (moves: string): Chapter => {
  const p = parseChapterFile(`[Event "T: M"]\n[StudyName "T"]\n[ChapterName "M"]\n[Orientation "white"]\n\n${moves} *\n`, 'chM00001');
  if (!p.ok) throw new Error(p.reason);
  return p.chapter;
};

test('the depth of a reply of his is read as he made it: a line of his loses its last reply once, never more', () => {
  // As he made it: 2... c6 3. Nf3 Bf5 4. Qb3: c6 deep, Bf5 single (the line's last reply).
  const his = chapterOf('1. d4 d5 2. c4 c6 3. Nf3 Bf5 4. Qb3');
  assert.equal(depthIn(his, sansOf(`${AT} c6`)), 'deep');
  assert.equal(depthIn(his, sansOf(`${AT} c6 3. Nf3 Bf5`)), 'single');
  assert.equal(depthIn(his, sansOf(`${AT} e6`)), undefined, 'not in his file: the base or the chapter decides');
  // After a batch made 3... Bf5 a clickable line, c6 has one move of ours below it as the chapter stands.
  const now = [row(AT, [reply('c6', 0.3, 1 / 3000, true)])];
  const moves = [move(`${AT} c6 3. Nf3`, 0.5)];
  const asMade = judge(now, moves);
  assert.equal(by(asMade, `${AT} c6`).his, 'single', 'control: read as it stands, the line would lose c6 too');
  const kept = judgeRows({ inv: { rows: now, unknown: [] } as Inventory, hardest: new Map(), moves, has: () => true, next: () => undefined, lineOf: (p) => p.join(' '), madeDepth: (p) => depthIn(his, p) });
  assert.equal(by(kept, `${AT} c6`).his, 'deep');
  assert.deepEqual(judgeCheck(kept, []).cuts, [], 'his deep c6 is kept');
  assert.deepEqual(judgeCheck(kept, []).hisDeep.map((r) => r.path.at(-1)), ['c6']);
});
