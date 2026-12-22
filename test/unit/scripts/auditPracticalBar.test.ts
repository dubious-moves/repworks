// The reach limit of "Practical 5 or more above every other move stays drilled" (PLAN.md §5.312), the owner's choice of
// 2026-12-22: "Limit at 1 in 5,000 games", rarer replies clickable lines as for hard moves, a sacrifice or a hard decision
// still drilled. Each with a control: the same rows with the limit where it was (none), or the move not a sacrifice.

import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chessops/chess';
import { classOf, PRACTICAL_REACH, setPracticalBar, type MoveRow } from '../../../scripts/audit/difficulty.ts';
import type { Inventory, Row } from '../../../scripts/audit/inventory.ts';
import { checkCuts, judgeCheck, judgeCheckText, judgeRows, judgeRowText, shownVerdict, WIDTH_DEFAULT, type JudgeRow } from '../../../scripts/audit/judge.ts';
import { givenUpAt } from '../../../scripts/audit/sacrifice.ts';
import { sansOf } from '../../../scripts/audit/study.ts';
import type { Chapter } from '../../../src/core/study/model.ts';

afterEach(() => setPracticalBar());

const NO_LIMIT = 1e-9;
const move = (line: string, expLoss: number): MoveRow => ({ path: sansOf(line), line, pFind: 0.5, expLoss, cls: classOf(expLoss), ours: 50, behind: 0, natural: [] });
const reply = (san: string, share: number, reachAll: number, ours: string[] = []) => ({ san, share, games: 100, reach: reachAll, reachAll, ours, below: 1, single: true, common: false, owner: false, comment: '' });
const row = (at: string, ...rs: ReturnType<typeof reply>[]): Row => ({ chapter: 'Main', path: sansOf(at), line: at, games: 1000, reach: 0, reachAll: 0, replies: rs, uncovered: [] }) as Row;
const words = (p: readonly string[]) => p.map((s, i) => (i % 2 ? s : `${i / 2 + 1}. ${s}`)).join(' ');
const asked = (line: string, ours: string, value: number, other: string, otherValue: number) => ({ line, candidates: [{ san: ours, value }, { san: other, value: otherValue }] });
/** The judge on made-up numbers; the moves of ours are those rated. */
const judge = (rows: Row[], moves: MoveRow[], extra: Partial<Parameters<typeof judgeRows>[0]> = {}) =>
  judgeRows({ inv: { rows, unknown: [] } as Inventory, hardest: new Map(), moves, has: () => true, next: (p) => moves.find((m) => m.path.length === p.length + 1 && p.every((s, i) => m.path[i] === s))?.path.at(-1), lineOf: words, givesUp: (p) => givenUpAt(Chess.default(), p), ...extra });
const by = (rows: JudgeRow[], san: string) => rows.find((r) => r.path.at(-1) === san)!;

// The case the question was asked on, by the numbers the batch simplify-bb4-2026-12-22 kept: 4 of 28 games, reached 1 in 19,628.
const BG3 = '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bb4 5. Ne2 O-O 6. g4 Nxg4 7. Rg1 Qh4 8. Bg3';
const qe7 = (reach: number, expLoss = 1) => judge([row(BG3, reply('Qe7', 4 / 28, reach))], [move(`${BG3} Qe7 9. a3`, expLoss)], { practical: [asked(`${BG3} Qe7`, 'a3', 68.5, 'Nf4', 61.2)] });

test('8... Qe7, reached 1 in 19,628 with 9. a3 7.3 above: a clickable line now, drilled with no limit', () => {
  assert.equal(PRACTICAL_REACH, 1 / 5000);
  const rows = qe7(1 / 19628);
  const r = by(rows, 'Qe7');
  assert.deepEqual([r.drill, r.unclear, r.decision, shownVerdict(r)], [false, undefined, undefined, "clickable: under Practical's limit"]);
  assert.equal(r.belowPractical, 'Practical has a3 7.3 above every other move asked (68.5 against Nf4 61.2), met 1 in 19,628, under its limit of 1 in 5,000; none of our next three moves is a sacrifice or hard by the measure');
  const text = judgeRowText(r);
  assert.ok(text.includes("UNDER PRACTICAL'S LIMIT: ") && !text.includes('A JUDGEMENT whatever the class') && !text.includes('UNCLEAR, SO DRILLED'), text);
  // Drilled in the chapter: the check asks for the cut, in a part of its own, and grow makes it.
  const check = judgeCheck(rows, []);
  assert.deepEqual([check.underPractical, check.cuts, check.bars].map((l) => l.map((x) => x.path.at(-1))), [['Qe7'], [], []]);
  assert.deepEqual(checkCuts(check).map((x) => x.path.at(-1)), ['Qe7']);
  assert.ok(judgeCheckText(check, { id: 'x' } as unknown as Chapter).includes("SAY   drilled replies Practical's reach limit makes a clickable line: 1"));
  // Control: no limit, as before 2026-12-22.
  setPracticalBar(NO_LIMIT);
  const before = by(qe7(1 / 19628), 'Qe7');
  assert.deepEqual([before.drill, before.belowPractical], [true, undefined]);
  assert.ok(judgeRowText(before).includes('UNCLEAR, SO DRILLED (the owner, 2026-11-29): Practical has a3 7.3 above every other move asked'));
  assert.deepEqual(checkCuts(judgeCheck([before], [])), []);
});

test('the limit is strict: 1 in 5,000 is drilled, 1 in 5,001 is not; a setting', () => {
  assert.equal(by(qe7(1 / 5000), 'Qe7').drill, true);
  assert.equal(by(qe7(1 / 5001), 'Qe7').drill, false);
  setPracticalBar(1 / 20000);
  assert.equal(by(qe7(1 / 19628), 'Qe7').drill, true);
  assert.throws(() => setPracticalBar(0));
});

test('a move deeper down is counted at the reach where it is met, as a hard move is', () => {
  // 2... e6 is met 1 in 4,000 with an easy 3. Nc3; Practical's word is on 4. Bg5, after 3... Be7 met 1 in 9,000 (or 1 in 4,500).
  const AT = '1. d4 d5 2. c4';
  const at = (deep: number) => judge([row(AT, reply('e6', 0.3, 1 / 4000)), row(`${AT} e6 3. Nc3`, reply('Be7', 0.3, deep))], [move(`${AT} e6 3. Nc3`, 1), move(`${AT} e6 3. Nc3 Be7 4. Nf3`, 1.5)], { practical: [asked(`${AT} e6 3. Nc3 Be7`, 'Nf3', 70, 'e3', 60)] });
  const rare = at(1 / 9000);
  assert.deepEqual(['e6', 'Be7'].map((s) => by(rare, s).drill), [false, false], 'met 1 in 9,000 it drills neither its own reply nor the one above');
  assert.ok(by(rare, 'e6').belowPractical?.includes('met 1 in 9,000'), by(rare, 'e6').belowPractical);
  assert.deepEqual(['e6', 'Be7'].map((s) => by(at(1 / 4500), s).drill), [true, true]);
});

test('a sacrifice stays drilled under the limit, and so does a hard decision', () => {
  // 3... h6 4. Bxf7+ gives a bishop for a pawn.
  const AT = '1. e4 e5 2. Nf3 Nc6 3. Bc4';
  const at = (ours: string, expLoss: number, extra = {}) => by(judge([row(AT, reply('h6', 0.2, 1 / 30000))], [move(`${AT} h6 4. ${ours}`, expLoss)], { practical: [asked(`${AT} h6`, ours, 70, 'O-O', 60)], ...extra }), 'h6');
  const sac = at('Bxf7+', 1);
  assert.equal(sac.drill, true);
  assert.equal(sac.decision, 'a sacrifice: 1. e4 e5 2. Nf3 Nc6 3. Bc4 h6 4. Bxf7+ gives up 2 points');
  assert.ok(judgeRowText(sac).includes("met 1 in 30,000, under Practical's limit of 1 in 5,000, but a sacrifice: "), judgeRowText(sac));
  assert.deepEqual(judgeCheck([sac], []).underPractical, []);
  // Control: a quiet move; and the same capture with the board not read.
  assert.equal(at('d3', 1).drill, false);
  assert.equal(at('Bxf7+', 1, { givesUp: undefined }).drill, false);
  // Hard by the measure (6.0), too rare for the hard bar: Practical's word stands with it; hard alone does not drill (the hard bar).
  const hard = at('d3', 6);
  assert.deepEqual([hard.drill, hard.decision], [true, 'a hard decision: 1. e4 e5 2. Nf3 Nc6 3. Bc4 h6 4. d3, expected loss 6.0']);
  assert.equal(at('d3', 6, { practical: [] }).drill, false);
  // The same reply in a comment is not drilled for it: the exception keeps what is drilled, and adds nothing.
  const inComment = by(judge([], [move(`${AT} h6 4. d3`, 6)], { comments: [row(AT, reply('h6', 0.2, 1 / 30000))], practical: [asked(`${AT} h6`, 'd3', 70, 'O-O', 60)] }), 'h6');
  assert.deepEqual([inComment.stand, inComment.drill], ['in a comment', false]);
});

test('a branch of his below a deeper line a sacrifice keeps drilled is the end of that line still, not a cut', () => {
  const AT = '1. e4 e5 2. Nf3 Nc6 3. Bc4';
  const rows = [row(AT, { ...reply('h6', 0.2, 1 / 30000, ['Bxf7+']), owner: true }), row(`${AT} h6 4. Bxf7+`, { ...reply('Kxf7', 1, 1 / 30000, ['Nxe5+']), owner: true, single: true })];
  const moves = [move(`${AT} h6 4. Bxf7+`, 1), move(`${AT} h6 4. Bxf7+ Kxf7 5. Nxe5+`, 1)];
  const at = (practical: ReturnType<typeof asked>[]) => judge(rows, moves, { practical });
  const kept = at([asked(`${AT} h6`, 'Bxf7+', 70, 'O-O', 60)]);
  assert.deepEqual([by(kept, 'h6').drill, by(kept, 'Kxf7').his], [true, 'end']);
  assert.deepEqual(checkCuts(judgeCheck(kept, [])), []);
  assert.equal(by(at([]), 'Kxf7').his, 'end', 'as without the gap');
});

test('a line in width.keep stays drilled whatever its reach', () => {
  const width = { ...WIDTH_DEFAULT, keep: [`${BG3} Qe7`] };
  const kept = judge([row(BG3, reply('Qe7', 4 / 28, 1 / 19628))], [move(`${BG3} Qe7 9. a3`, 1)], { practical: [asked(`${BG3} Qe7`, 'a3', 68.5, 'Nf4', 61.2)], width });
  assert.ok(by(kept, 'Qe7').named?.includes('width.keep'));
  assert.deepEqual(checkCuts(judgeCheck(kept, [])), [], 'no cut');
  assert.deepEqual(checkCuts(judgeCheck(qe7(1 / 19628), [])).length, 1, 'control: not named, cut');
});

test('points given up, on the board: a piece for a pawn, the exchange, a piece left to take; not a trade, a pawn, castling', () => {
  const at = (line: string) => givenUpAt(Chess.default(), sansOf(line));
  assert.equal(at('1. e4 e5 2. Nf3 Nc6 3. Bc4 h6 4. Bxf7+'), 2);
  assert.equal(at('1. e4 e5 2. Nf3 Nc6 3. Nxe5'), 2);
  assert.equal(at('1. e4 e5 2. f4'), 1, 'a pawn');
  assert.equal(at('1. d4 d5 2. Bf4 e5 3. Nc3'), 3, 'the bishop left where a pawn takes it');
  assert.equal(at('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Bxc6'), 0, 'a trade');
  assert.equal(at('1. Nf3 d5 2. g3 Nf6 3. Bg2 e6 4. O-O'), 0, 'castling takes nothing');
  assert.equal(at(`${BG3} Qe7 9. a3`), 0);
  assert.equal(at('1. e4 e5 2. Ke3'), 0, 'not a legal move');
});
