// "Practical 5 or more above every other move" on a move of ours met rarely (PLAN.md §5.313): under 1 in 5,000 games the
// number decides nothing. A drilled reply stays, one in a comment stays there, and the row is a session's call with the facts.
// The owner, 2026-12-22, on his limit of that day (§5.312): "I'm not sure we should have a such "black and white" approach to this."

import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chessops/chess';
import { classOf, PRACTICAL_REACH, setPracticalBar, type MoveRow } from '../../../scripts/audit/difficulty.ts';
import type { Inventory, Row } from '../../../scripts/audit/inventory.ts';
import { checkCuts, judgeCheck, judgeCheckText, judgeRows, judgeRowText, type JudgeRow } from '../../../scripts/audit/judge.ts';
import { givenUpAt } from '../../../scripts/audit/sacrifice.ts';
import { sansOf } from '../../../scripts/audit/study.ts';
import type { Chapter } from '../../../src/core/study/model.ts';

afterEach(() => setPracticalBar());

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

const inComment = (reach: number) => judge([], [move(`${BG3} Qe7 9. a3`, 1)], { comments: [row(BG3, reply('Qe7', 4 / 28, reach))], practical: [asked(`${BG3} Qe7`, 'a3', 68.5, 'Nf4', 61.2)] });

test('8... Qe7, reached 1 in 19,628 with 9. a3 7.3 above: stands as it is, a session\'s call, never a cut', () => {
  assert.equal(PRACTICAL_REACH, 1 / 5000);
  const rows = qe7(1 / 19628);
  const r = by(rows, 'Qe7');
  const facts = 'Practical has a3 7.3 above every other move asked (68.5 against Nf4 61.2), met 1 in 19,628, more rarely than 1 in 5,000; no sacrifice of 2 points or more and no hard move among our next three';
  assert.deepEqual([r.drill, r.decision, r.rarePractical], [true, undefined, facts]);
  assert.ok(judgeRowText(r).includes(`A SESSION'S CALL (PLAN.md §5.313): ${facts}. It stands as it is (drilled)`), judgeRowText(r));
  const check = judgeCheck(rows, []);
  assert.deepEqual([check.calls, checkCuts(check)].map((l) => l.map((x) => x.path.at(-1))), [['Qe7'], []]);
  assert.ok(judgeCheckText(check, { id: 'x' } as unknown as Chapter).includes("SAY   drilled replies only Practical's word on a rare move of ours speaks for: 1: kept, never a cut"));
  // The same reply in a comment stays there: no miss.
  const c = by(inComment(1 / 19628), 'Qe7');
  assert.deepEqual([c.stand, c.drill, c.rarePractical], ['in a comment', false, facts]);
  assert.deepEqual(judgeCheck([c], []).inComment, []);
});

test('met 1 in 5,000 or more it drills as before, and is no call; the reach is a setting', () => {
  assert.deepEqual([by(qe7(1 / 5000), 'Qe7').drill, by(qe7(1 / 5000), 'Qe7').rarePractical], [true, undefined]);
  assert.deepEqual([1 / 5000, 1 / 5001].map((x) => by(inComment(x), 'Qe7').drill), [true, false]);
  setPracticalBar(1 / 20000);
  assert.deepEqual([by(inComment(1 / 19628), 'Qe7').drill, by(qe7(1 / 19628), 'Qe7').rarePractical], [true, undefined]);
  assert.throws(() => setPracticalBar(0));
});

test('a move deeper down is counted at the reach where it is met, as a hard move is', () => {
  // 2... e6 (1 in 4,000, in a comment) with an easy 3. Nc3; Practical's word is on 4. Nf3, after 3... Be7 met 1 in 9,000 (or 1 in 4,500).
  const AT = '1. d4 d5 2. c4';
  const at = (deep: number) => judge([], [move(`${AT} e6 3. Nc3`, 1), move(`${AT} e6 3. Nc3 Be7 4. Nf3`, 1.5)], { comments: [row(AT, reply('e6', 0.3, 1 / 4000)), row(`${AT} e6 3. Nc3`, reply('Be7', 0.3, deep))], practical: [asked(`${AT} e6 3. Nc3 Be7`, 'Nf3', 70, 'e3', 60)] });
  assert.deepEqual(['e6', 'Be7'].map((s) => by(at(1 / 9000), s).drill), [false, false], 'met 1 in 9,000 it drills neither its own reply nor the one above');
  assert.ok(by(at(1 / 9000), 'e6').rarePractical?.includes('met 1 in 9,000'));
  assert.deepEqual(['e6', 'Be7'].map((s) => by(at(1 / 4500), s).drill), [true, true]);
});

test('a sacrifice or a hard decision is said, and a hard one stays drilled under the hard bar, whatever the setting', () => {
  // 3... h6 4. Bxf7+ gives a bishop for a pawn.
  const AT = '1. e4 e5 2. Nf3 Nc6 3. Bc4';
  const at = (ours: string, expLoss: number, extra = {}) => by(judge([row(AT, reply('h6', 0.2, 1 / 30000))], [move(`${AT} h6 4. ${ours}`, expLoss)], { practical: [asked(`${AT} h6`, ours, 70, 'O-O', 60)], ...extra }), 'h6');
  const sac = at('Bxf7+', 1);
  assert.deepEqual([sac.drill, sac.decision], [true, 'a sacrifice: 1. e4 e5 2. Nf3 Nc6 3. Bc4 h6 4. Bxf7+ gives up 2 points']);
  assert.ok(sac.rarePractical?.endsWith(`more rarely than 1 in 5,000; ${sac.decision}`), sac.rarePractical);
  assert.equal(at('Bxf7+', 1, { givesUp: undefined }).decision, undefined, 'control: the board not read');
  // Hard by the measure (6.0), too rare for the hard bar: the hard bar alone makes it a line; with Practical 5+ it stays.
  for (const bar of [1 / 5000, 1e-9]) {
    setPracticalBar(bar);
    const hard = at('d3', 6);
    assert.deepEqual([hard.drill, hard.decision, checkCuts(judgeCheck([hard], [])).length], [true, 'a hard decision: 1. e4 e5 2. Nf3 Nc6 3. Bc4 h6 4. d3, expected loss 6.0', 0]);
    assert.equal(checkCuts(judgeCheck([at('d3', 6, { practical: [] })], [])).length, 1, 'control: without the gap, the hard bar');
  }
  // In a comment it stays there.
  setPracticalBar();
  const c = by(judge([], [move(`${AT} h6 4. d3`, 6)], { comments: [row(AT, reply('h6', 0.2, 1 / 30000))], practical: [asked(`${AT} h6`, 'd3', 70, 'O-O', 60)] }), 'h6');
  assert.deepEqual([c.stand, c.drill], ['in a comment', false]);
});

test('a branch of his below a deeper line kept for a hard decision is the end of that line still, not a cut', () => {
  const AT = '1. e4 e5 2. Nf3 Nc6 3. Bc4';
  const rows = [row(AT, { ...reply('h6', 0.2, 1 / 30000, ['Bxf7+']), owner: true }), row(`${AT} h6 4. Bxf7+`, { ...reply('Kxf7', 1, 1 / 30000, ['Nxe5+']), owner: true, single: true })];
  const moves = [move(`${AT} h6 4. Bxf7+`, 6), move(`${AT} h6 4. Bxf7+ Kxf7 5. Nxe5+`, 1)];
  const at = (practical: ReturnType<typeof asked>[]) => judge(rows, moves, { practical });
  const kept = at([asked(`${AT} h6`, 'Bxf7+', 70, 'O-O', 60)]);
  assert.deepEqual([by(kept, 'h6').drill, by(kept, 'Kxf7').his], [true, 'end']);
  assert.deepEqual(checkCuts(judgeCheck(kept, [])), []);
  assert.equal(by(at([]), 'Kxf7').his, 'end', 'as without the gap');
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
