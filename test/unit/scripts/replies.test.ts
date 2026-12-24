// What scripts/replies.ts writes (PLAN.md §5.321): each reply's share of the games at the positions where
// the opponent moves, thin and hardly ever met positions left out, those with no answer named.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { countReplies, MIN_GAMES } from '../../../scripts/replies-lib.ts';
import { positionKeyOf, type PositionKey } from '../../../src/core/chess/positionKey.ts';
import type { CompactExplorer } from '../../../src/core/explorer/providers.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { indexStudies } from '../../../src/core/repertoire/index.ts';

const SID = 'Study001';

function after(sans: string): PositionKey {
  const pos = Chess.default();
  for (const san of sans.split(' ')) pos.play(parseSan(pos, san)!);
  return positionKeyOf(pos);
}

function indexOf(moves: string, side = 'white') {
  const parsed = parseChapterFile(`[Orientation "${side}"]\n\n${moves} *\n`, 'Chapter1');
  if (!parsed.ok) throw new Error(parsed.reason);
  return indexStudies([{ sid: SID, kind: 'repertoire', chapters: [parsed.chapter] }]);
}

/** An answer's moves with their games, `total` more than they add up to when others were played. */
const games = (total: number, by: Record<string, number>): Pick<CompactExplorer, 'total' | 'moves'> => ({ total, moves: Object.entries(by).map(([san, n]) => ({ uci: '', san, white: n, draws: 0, black: 0, games: n })) }) as unknown as CompactExplorer;

test('each reply the study answers has its share of the games, the most met position first', () => {
  const index = indexOf('1. Nc3 d5 (1... e5 2. Nf3 Nc6 3. d4) 2. d4 Nf6 (2... h5 3. Bf4) 3. Bf4');
  const answers = new Map([
    [after('Nc3'), games(1000, { d5: 200, e5: 500, a5: 100 })],
    [after('Nc3 d5 d4'), games(400, { Nf6: 100 })],
    [after('Nc3 e5 Nf3'), games(500, { Nc6: 300 })],
  ]);
  const counted = countReplies(index, SID, (key) => answers.get(key));
  assert.deepEqual(
    [...counted.positions].map(([key, shares]) => [key, Object.fromEntries(shares)]),
    [
      [after('Nc3'), { d5: 0.2, e5: 0.5 }],
      [after('Nc3 e5 Nf3'), { Nc6: 0.6 }],
      // Played in none of the games there: 0, not unknown.
      [after('Nc3 d5 d4'), { Nf6: 0.25, h5: 0 }],
    ],
  );
  assert.deepEqual([counted.missing, counted.thin, counted.rare], [[], 0, 0]);
});

test('a thin position is left out, one with no answer is named with how often it is met, and one hardly ever met is neither', () => {
  const index = indexOf('1. Nc3 d5 (1... e5 2. Nf3 Nc6 3. d4) (1... a5 2. e4 a4 3. d4) 2. d4 Nf6 3. Bf4 e6 4. e3');
  const answers = new Map([
    [after('Nc3'), games(10_000_000, { d5: 5_000_000, e5: 2_400_000, a5: 1 })],
    [after('Nc3 d5 d4'), games(MIN_GAMES - 1, { Nf6: 10 })],
    [after('Nc3 a5 e4'), games(1000, { a4: 1000 })],
  ]);
  const counted = countReplies(index, SID, (key) => answers.get(key));
  assert.deepEqual([...counted.positions.keys()], [after('Nc3')]);
  assert.deepEqual([counted.thin, counted.rare], [1, 1]);
  // 1... d5 in half the games, then half of those to the one reply of a position not counted.
  assert.deepEqual(counted.missing, [
    { key: after('Nc3 d5 d4 Nf6 Bf4'), reach: 0.25 },
    { key: after('Nc3 e5 Nf3'), reach: 0.24 },
  ]);
  // Enough games: counted.
  answers.set(after('Nc3 d5 d4'), games(MIN_GAMES, { Nf6: 5 }));
  assert.deepEqual([...countReplies(index, SID, (key) => answers.get(key)).positions.keys()], [after('Nc3'), after('Nc3 d5 d4')]);
});

test('a Black study counts White’s moves from the start', () => {
  const start = positionKeyOf(Chess.default());
  const answers = new Map([[start, games(100, { e4: 60, d4: 30 })]]);
  const counted = countReplies(indexOf('1. e4 c5 (1... e5) *', 'black'), SID, (key) => answers.get(key));
  assert.deepEqual([...counted.positions].map(([key, shares]) => [key, Object.fromEntries(shares)]), [[start, { e4: 0.6 }]]);
});

test('with Black the start is a position of White’s: its first moves are counted', () => {
  const index = indexOf('1. a3 (1. h3 d5) 1... e5 2. h3 d5', 'black');
  const start = positionKeyOf(Chess.default());
  const answers = new Map([[start, games(1000, { a3: 100, h3: 50, e4: 850 })]]);
  const counted = countReplies(index, SID, (key) => answers.get(key));
  assert.deepEqual([...counted.positions].map(([key, shares]) => [key, Object.fromEntries(shares)]), [[start, { a3: 0.1, h3: 0.05 }]]);
  assert.deepEqual(counted.missing, [{ key: after('a3 e5'), reach: 0.1 }]);
});
