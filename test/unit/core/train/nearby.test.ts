// Our own moves from nearby (PLAN.md §5.322): too early, right in a look-alike, and the pairs mixed up;
// and what a wrong move is told from them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import type { NormalMove } from 'chessops/types';
import { positionKeyOf, type PositionKey } from '../../../../src/core/chess/positionKey.ts';
import { standardUci } from '../../../../src/core/chess/uci.ts';
import { parseChapterFile } from '../../../../src/core/pgn/parse.ts';
import { indexStudies } from '../../../../src/core/repertoire/index.ts';
import type { Chapter } from '../../../../src/core/study/model.ts';
import { comesLater, differenceWords, lookAlikePairs, ownElsewhere, squaresOf } from '../../../../src/core/train/nearby.ts';
import { measuredReason, reasonFor, type ReasonOf } from '../../../../src/core/train/reason.ts';
import { parseWhyFile } from '../../../../src/core/train/why.ts';

const SID = 'Study001';
function chapter(cid: string, moves: string): Chapter {
  const parsed = parseChapterFile(`[Orientation "white"]\n\n${moves} *\n`, cid);
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.chapter;
}
function play(sans: string): Chess {
  const pos = Chess.default();
  for (const san of sans.split(' ').filter(Boolean)) pos.play(parseSan(pos, san)!);
  return pos;
}
const key = (sans: string): PositionKey => positionKeyOf(play(sans));
const uci = (sans: string, san: string): string => {
  const pos = play(sans);
  return standardUci(pos, parseSan(pos, san) as NormalMove);
};

// Against 1... d5 2. d4 with 2... c6 or 2... e6: 3. Bf4 or 3. e4. After 3. Bf4 Nf6 comes 4. e3 and then 5. Bd3.
const index = indexStudies([
  { sid: SID, kind: 'repertoire', chapters: [chapter('Chapter1', '1. Nc3 d5 2. d4 c6 (2... e6 3. e4) 3. Bf4 Nf6 4. e3 Bf5 5. Bd3')] },
  { sid: 'Study002', kind: 'repertoire', chapters: [chapter('Chapter2', '1. Nc3 d5 2. d4 c6 3. f3')] },
]);

test('a move that is ours a little later is too early, one further off is not', () => {
  assert.equal(comesLater(index, SID, key('Nc3 d5 d4 c6'), 'e2e3')?.moves, 1);
  assert.equal(comesLater(index, SID, key('Nc3 d5'), 'e2e3')?.moves, 2);
  assert.equal(comesLater(index, SID, key('Nc3 d5'), 'c1f4')?.moves, 1);
  assert.equal(comesLater(index, SID, key('Nc3 d5 d4 e6'), 'e2e3'), undefined);
});

test('a move that is ours in a look-alike: the same study’s alone, and what differs in words', () => {
  const here = key('Nc3 d5 d4 e6');
  const there = ownElsewhere(index, SID, here, uci('Nc3 d5 d4 e6', 'Bf4'))!;
  assert.equal(there.key, key('Nc3 d5 d4 c6'));
  assert.deepEqual([...there.squares].sort(), ['c6', 'c7', 'e6', 'e7']);
  assert.equal(ownElsewhere(index, SID, here, 'f2f3'), undefined);
  assert.deepEqual(differenceWords(here, there.key, 'white').sort(), ['Black’s pawn on c6, not c7', 'Black’s pawn on e7, not e6']);
  assert.equal(squaresOf(here).length, 64);
});

test('look-alike pairs: one answer legal in the other, both learned, one in the branch', () => {
  const a = key('Nc3 d5 d4 e6');
  const b = key('Nc3 d5 d4 c6');
  const pairs = lookAlikePairs(index, SID, 'w', { among: new Set([a]), known: () => true });
  assert.deepEqual(pairs.map((p) => [p.a.key, p.b.key]), [[a, b]]);
  assert.equal(lookAlikePairs(index, SID, 'w', { among: new Set([key('')]), known: () => true }).length, 0);
  assert.equal(lookAlikePairs(index, SID, 'w', { among: new Set([a]), known: (c) => !c.includes(a) }).length, 0);
});

const asked = (sans: string, san: string, ours: string, more: Partial<ReasonOf> = {}): ReasonOf => ({
  index,
  sid: SID,
  side: 'white',
  key: key(sans),
  moveNo: play(sans).fullmoves,
  uci: uci(sans, san),
  ours: { uci: uci(sans, ours), san: ours },
  why: [],
  lessons: [],
  ...more,
});

test('a wrong move gets the best there is: a sentence, a lesson, the repertoire’s own, then the reply', () => {
  const at = 'Nc3 d5 d4 e6';
  const write = (wrong: object, more: object = {}) => {
    const r = parseWhyFile(JSON.stringify({ version: 1, study: SID, chapter: 'Chapter1', positions: { [key(at)]: { ours: 'e2e4', wrong, ...more } } }), SID, 'Chapter1');
    assert.ok(r.ok && !r.value.problems.length, JSON.stringify(r));
    return [r.value];
  };
  // Nothing known, nothing near: only what is measured later.
  const none = reasonFor(asked(at, 'h3', 'e4'));
  assert.equal(none.from, 'none');
  const found = measuredReason(none, { size: 'weaker', line: ['c5'] }, 3, 'white');
  assert.equal(found.text, 'Black’s best reply is 3...c5.');
  assert.equal(measuredReason(none, { size: 'good', line: ['c5'] }, 3, 'white').text, '');
  // Its number alone.
  assert.equal(reasonFor(asked(at, 'h3', 'e4', { why: write({ h2h3: { size: 'weaker', line: 'c5 e3' } }) })).text, 'Black’s best reply is 3...c5.');
  // The repertoire's own.
  assert.equal(reasonFor(asked(at, 'Bf4', 'e4')).from, 'look');
  assert.equal(reasonFor(asked('Nc3 d5 d4 c6', 'e3', 'Bf4')).text, 'Our move, but too early.');
  // The sentence first, and what waits for our move.
  const said = reasonFor(asked(at, 'Bf4', 'e4', { why: write({ c1f4: { size: 'playable', line: 'c5', text: 'It lets 3...c5 come.' } }, { for: 'It takes the centre.' }) }));
  assert.deepEqual([said.from, said.text, said.then, said.look?.key], ['written', 'It lets 3...c5 come.', 'It takes the centre.', key('Nc3 d5 d4 c6')]);
  // Written for another move of ours than the study plays now: not said.
  assert.equal(reasonFor({ ...asked(at, 'h3', 'e4', { why: write({ h2h3: { text: 'Slow.' } }) }), ours: { uci: 'g1f3', san: 'Nf3' } }).from, 'none');
});
