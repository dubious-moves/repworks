// The moves needed in games (PLAN.md §5.321): how often each position of ours is met, summed over move orders;
// and the share learned.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import type { NormalMove } from 'chessops/types';
import { positionKeyOf, type PositionKey } from '../../../../src/core/chess/positionKey.ts';
import { standardUci } from '../../../../src/core/chess/uci.ts';
import { parseChapterFile } from '../../../../src/core/pgn/parse.ts';
import { lineCard, repertoireCard, type CardId } from '../../../../src/core/progress/cards.ts';
import { newCard, State } from '../../../../src/core/progress/fsrs.ts';
import type { CardState } from '../../../../src/core/progress/replay.ts';
import { indexStudies, type RepertoireIndex } from '../../../../src/core/repertoire/index.ts';
import type { Shares } from '../../../../src/core/repertoire/replyFile.ts';
import type { Chapter } from '../../../../src/core/study/model.ts';
import { neededMoves, neededShare } from '../../../../src/core/train/needed.ts';
import { markLines } from '../../../../src/core/train/paused.ts';

const SID = 'Study001';
const now = Date.UTC(2026, 11, 23, 9);

function chapter(cid: string, moves: string, side = 'white', known = false): Chapter {
  const parsed = parseChapterFile(`[Orientation "${side}"]\n${known ? '[RepworksKnown "true"]\n' : ''}\n${moves} *\n`, cid);
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.chapter;
}

/** The position after `sans`. */
function after(sans: string): PositionKey {
  const pos = Chess.default();
  for (const san of sans.split(' ')) pos.play(parseSan(pos, san)!);
  return positionKeyOf(pos);
}

/** The card of the last move of `sans`. */
function card(sans: string): CardId {
  const pos = Chess.default();
  const moves = sans.split(' ');
  for (const san of moves.slice(0, -1)) pos.play(parseSan(pos, san)!);
  return repertoireCard(positionKeyOf(pos), standardUci(pos, parseSan(pos, moves.at(-1)!) as NormalMove));
}

const shares = (by: Record<string, Record<string, number>>): Map<PositionKey, Shares> => new Map(Object.entries(by).map(([sans, replies]) => [after(sans), new Map(Object.entries(replies))]));
const index = (...chapters: Chapter[]): RepertoireIndex => indexStudies([{ sid: SID, kind: 'repertoire', chapters }]);
const reviewed: CardState = { card: { ...newCard(), state: State.review, stability: 9, difficulty: 5, reps: 1, lastReview: now, due: now + 1e9 }, suspended: false, reviews: 1 };
const taught: CardState = { card: newCard(), suspended: false, reviews: 0, taught: now };
const learned = (...lines: string[]) => new Map<string, CardState>(lines.map((l) => [card(l), taught]));
const round = (x: number) => Math.round(1e6 * x) / 1e6;
const met = (ix: RepertoireIndex, states: Map<string, CardState>, replies: Map<PositionKey, Shares>) => neededMoves(ix, states, SID, replies).map((m) => [m.card, round(m.reach), m.learned]);

// Two orders into the position after 1. Nc3 d5 2. d4 Nf6, and a third first reply.
const MAIN = chapter('Chapter1', '1. Nc3 d5 (1... Nf6 2. d4 d5 3. Bf4) (1... e5 2. Nf3 Nc6 3. d4) 2. d4 Nf6 3. Bf4 e6 4. e3');
const GAMES = shares({
  Nc3: { d5: 0.4, Nf6: 0.2, e5: 0.3 },
  'Nc3 d5 d4': { Nf6: 0.5 },
  'Nc3 Nf6 d4': { d5: 0.25 },
  'Nc3 e5 Nf3': { Nc6: 0.6 },
});

test('a position is met as often as every move order into it together, and our first move is left out', () => {
  assert.deepEqual(met(index(MAIN), new Map(), GAMES), [
    [card('Nc3 d5 d4'), 0.4, false],
    [card('Nc3 e5 Nf3'), 0.3, false],
    // 0.4 × 0.5 by 1... d5 and 0.2 × 0.25 by 1... Nf6.
    [card('Nc3 d5 d4 Nf6 Bf4'), 0.25, false],
    [card('Nc3 Nf6 d4'), 0.2, false],
    [card('Nc3 e5 Nf3 Nc6 d4'), 0.18, false],
    // No games are counted after 3. Bf4: half goes to the study's one reply, half to any other move.
    [card('Nc3 d5 d4 Nf6 Bf4 e6 e3'), 0.125, false],
  ]);
  // A reply added since the games were counted takes its part of what they left.
  const added = index(MAIN, chapter('Chapter2', '1. Nc3 c5 2. d4'));
  assert.deepEqual(met(added, new Map(), GAMES).find((m) => m[0] === card('Nc3 c5 d4')), [card('Nc3 c5 d4'), 0.05, false]);
  assert.deepEqual(neededMoves(index(MAIN), new Map(), 'Nowhere0', GAMES), []);
});

test('the share learned counts each move as often as it is needed', () => {
  const ix = index(MAIN);
  const all = 0.4 + 0.3 + 0.25 + 0.2 + 0.18 + 0.125;
  const share = (states: Map<string, CardState>, also?: Set<CardId>) => round(neededShare(neededMoves(ix, states, SID, GAMES), also));
  assert.equal(share(new Map()), 0);
  assert.equal(share(learned('Nc3', 'Nc3 d5 d4')), round(0.4 / all));
  assert.equal(share(learned('Nc3 d5 d4'), new Set([card('Nc3 e5 Nf3')])), round(0.7 / all));
  // Reviewed, or always played for him: nothing to learn.
  assert.equal(share(new Map([[card('Nc3 d5 d4'), reviewed], [card('Nc3 e5 Nf3'), { ...taught, taught: undefined, suspended: true } as unknown as CardState]])), round(0.7 / all));
  assert.equal(neededShare([]), 0);
  // A chapter marked known is learned.
  assert.equal(neededShare(neededMoves(index(chapter('Chapter1', '1. Nc3 d5 2. d4', 'white', true)), new Map(), SID, GAMES)), 1);
});

test('two moves of ours in one position are one decision, played by the one learned', () => {
  const ix = index(chapter('Chapter1', '1. Nc3 d5 2. d4 Nf6 3. Bf4'), chapter('Chapter2', '1. Nc3 d5 2. e4 dxe4 3. Nxe4'));
  const replies = shares({ Nc3: { d5: 0.4 }, 'Nc3 d5 d4': { Nf6: 0.5 }, 'Nc3 d5 e4': { dxe4: 0.9 } });
  assert.deepEqual(met(ix, new Map(), replies), [
    [card('Nc3 d5 d4'), 0.4, false],
    [card('Nc3 d5 d4 Nf6 Bf4'), 0.2, false],
  ]);
  assert.deepEqual(met(ix, learned('Nc3 d5 e4'), replies), [
    [card('Nc3 d5 e4'), 0.4, true],
    [card('Nc3 d5 e4 dxe4 Nxe4'), 0.36, false],
  ]);
});

test('Black’s moves are needed as often as White plays the way to them', () => {
  const ix = index(chapter('Chapter1', '1. e4 c5 (1... e5 2. Nf3 Nc6) 2. Nf3 d6 *', 'black'), chapter('Chapter2', '1. d4 Nf6', 'black'));
  const start = positionKeyOf(Chess.default());
  const replies = new Map<PositionKey, Shares>([[start, new Map([['e4', 0.6], ['d4', 0.3]])], [after('e4 c5'), new Map([['Nf3', 0.5]])]]);
  assert.deepEqual(met(ix, new Map(), replies), [
    [card('e4 c5'), 0.6, false],
    [card('d4 Nf6'), 0.3, false],
    [card('e4 c5 Nf3 d6'), 0.3, false],
  ]);
});

test('a paused line still counts: pausing must not make the number better', () => {
  const ix = index(MAIN);
  const known = learned('Nc3');
  const e5 = ix.lines.find((l) => l.path[1] === 'e5')!;
  const paused = markLines(ix, new Map([[lineCard(SID, 'Chapter1', e5.path), 'paused' as const]])).index;
  const moves = neededMoves(paused, known, SID, GAMES);
  assert.ok(moves.some((m) => m.card === card('Nc3 e5 Nf3') && !m.learned));
  assert.equal(neededShare(moves), neededShare(neededMoves(ix, known, SID, GAMES)));
});
