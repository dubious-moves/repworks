// The look-alike session (PLAN.md §5.322): which positions, in which order, and what sets each apart.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { positionKeyOf, type PositionKey } from '../../../../src/core/chess/positionKey.ts';
import { parseChapterFile } from '../../../../src/core/pgn/parse.ts';
import type { CardId } from '../../../../src/core/progress/cards.ts';
import { newCard } from '../../../../src/core/progress/fsrs.ts';
import type { CardState } from '../../../../src/core/progress/replay.ts';
import { indexStudies } from '../../../../src/core/repertoire/index.ts';
import { apartWords, markOf, ROUND_POSITIONS, twinPairs, twinRounds, twinSets, twinsPlan } from '../../../../src/core/train/twins.ts';

const SID = 'Study001';
const parsed = parseChapterFile('[Orientation "white"]\n\n1. Nc3 d5 2. d4 c6 (2... e6 3. e4) (2... a6 3. Bg5) 3. Bf4 *\n', 'Chapter1');
if (!parsed.ok) throw new Error(parsed.reason);
const index = indexStudies([{ sid: SID, kind: 'repertoire', chapters: [parsed.chapter] }]);
const key = (sans: string): PositionKey => {
  const pos = Chess.default();
  for (const san of sans.split(' ')) pos.play(parseSan(pos, san)!);
  return positionKeyOf(pos);
};
const [C6, E6, A6] = ['Nc3 d5 d4 c6', 'Nc3 d5 d4 e6', 'Nc3 d5 d4 a6'].map(key) as [PositionKey, PositionKey, PositionKey];
const [c6, e6, a6] = [`r|${C6}|c1f4`, `r|${E6}|e2e4`, `r|${A6}|c1g5`] as [CardId, CardId, CardId];
const learned = (lapses = 0): CardState => ({ card: { ...newCard(), lapses }, suspended: false, reviews: 1, taught: 1 });
const of = { sid: SID, side: 'white' as const, lines: index.lines.filter((l) => l.path[3] === 'c6'), from: 4 };

test('a branch’s look-alikes are those with a position past its end, both learned, neither paused', () => {
  const states = new Map([[c6, learned()], [e6, learned()]]);
  assert.deepEqual(twinPairs(index, states, of).map((p) => [p.a.card, p.b.card]), [[c6, e6]]);
  assert.deepEqual(twinPairs(index, new Map([[c6, learned()]]), of), []);
  assert.deepEqual(twinPairs(index, new Map([[c6, learned()], [e6, { ...learned(), suspended: true }]]), of), []);
  assert.deepEqual(twinPairs(index, states, { ...of, from: 5 }), []);
});

test('a look-alike met on an alternative’s lines alone is not asked (§5.335)', () => {
  const read = (moves: string) => {
    const p = parseChapterFile(`[Orientation "white"]\n\n${moves} *\n`, 'Chapter1');
    if (!p.ok) throw new Error(p.reason);
    return indexStudies([{ sid: SID, kind: 'repertoire', chapters: [p.chapter] }]);
  };
  const states = new Map([[c6, learned()], [e6, learned()]]);
  const pairs = (ix: ReturnType<typeof read>) => twinPairs(ix, states, { ...of, lines: ix.lines.filter((l) => l.path[3] === 'c6') }).length;
  // 1. d4 beside 1. Nc3, its main move, is an alternative; in place of the opponent's branch it is not.
  assert.equal(pairs(read('1. Nc3 (1. d4 d5 2. Nc3 e6 3. e4) 1... d5 2. d4 c6 3. Bf4')), 0);
  assert.equal(pairs(read('1. Nc3 d5 (1... e6 2. d4 d5 3. e4) 2. d4 c6 3. Bf4')), 1);
});

test('each position once, what is missed most first, and what sets it apart from the one before', () => {
  const plan = twinsPlan(index, new Map([[c6, learned()], [e6, learned(3)], [a6, learned(1)]]), of);
  // 2... a6 and 2... e6 are look-alikes of each other too, but outside the branch: 2... c6 joins them.
  assert.deepEqual(plan.lines.map((l) => l.ask[0]), [e6, c6, a6]);
  assert.equal(plan.lines.every((l) => l.from === l.end - 2), true);
  assert.equal(plan.marks.get(E6), undefined);
  assert.deepEqual([...plan.marks.get(C6)!.squares].sort(), ['c6', 'c7', 'e6', 'e7']);
  assert.equal(markOf(C6, A6, 'white').words, 'Black’s pawn on c7, not c6, and Black’s pawn on a6, not a7');
});

test('what differs is said after a sentence while it is little; a long list is left to the circles', () => {
  const two = markOf(C6, A6, 'white');
  assert.equal(apartWords('Now', two), 'Now Black’s pawn on c7, not c6, and Black’s pawn on a6, not a7.');
  assert.equal(apartWords('Here:', two, 'There it was so.'), 'There it was so. Here: Black’s pawn on c7, not c6, and Black’s pawn on a6, not a7.');
  const many = markOf(key('Nc3 d5 d4 Nf6 Bf4 e6 e3 Bd6'), key('Nc3 d5 d4 Nf6 Bf4 c6 e3 Bf5'), 'white');
  assert.equal(many.count, 4);
  assert.equal(apartWords('Now', many, 'There it was so.'), 'There it was so. What differs is circled.');
  assert.match(apartWords('Now', many), /^Now Black’s .*, and .*\.$/);
});

test('sessions of whole sets, up to ten or so; past the last, the first again', () => {
  const set = (n: number, name: string) => Array.from({ length: n }, (_, i) => `r|${name}${i}|a2a3` as CardId);
  const sets = [set(8, 'a'), set(3, 'b'), set(7, 'c'), set(ROUND_POSITIONS + 2, 'd'), set(2, 'e')];
  assert.deepEqual(twinRounds(sets).map((r) => r.map((s) => s.length)), [[8], [3, 7], [12], [2]]);
  assert.deepEqual(twinRounds([]), []);
  assert.deepEqual(twinSets([], () => 0), []);
  const states = new Map([[c6, learned()], [e6, learned()]]);
  assert.equal(twinsPlan(index, states, of, 3).lines.length, 2);
});
