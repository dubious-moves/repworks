// A checklist line's saved mistakes (PLAN.md §5.273): the cards connected to a line by its leaf key,
// how far they are learned and due, and the session's queue over them alone (new cards past the daily
// limit, ranks first).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leafKeyOfLine, lineMistakes, lineQueue, lineQueueAll, linkedCards } from '../../../../src/core/games/checklistMistakes.ts';
import { positionKey } from '../../../../src/core/chess/positionKey.ts';
import { deckOf } from '../../../../src/core/games/deck.ts';
import { practiceMistakeItem } from '../../../../src/core/games/saved.ts';
import type { CardState } from '../../../../src/core/progress/replay.ts';
import type { CardId } from '../../../../src/core/progress/cards.ts';

const DAY = 86_400_000;
const day = { start: 10 * DAY, end: 11 * DAY };
const F = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const item = (now: number, link?: { leaf: string; preset?: string }, drop = 6) => practiceMistakeItem({ move: { fenBefore: F, san: 'd3', uci: 'd2d3', wpDrop: drop, cpLoss: 90, bestCp: 50 }, color: 'white', now, ...(link ? { checklist: link } : {}) })!;
const state = (due: number | undefined, st = 2): CardState => ({ card: { state: st, due }, firstReview: 9 * DAY } as unknown as CardState);

test('the leaf key of a line by its moves: the position after them, by any order; an illegal move is none', () => {
  assert.equal(leafKeyOfLine(['e2e4', 'c7c5', 'c2c3']), positionKey('rnbqkbnr/pp1ppppp/8/2p5/4P3/2P5/PP1P1PPP/RNBQKBNR b KQkq - 0 2'));
  assert.equal(leafKeyOfLine(['e2e4', 'c7c5', 'g1f3', 'b8c6']), leafKeyOfLine(['g1f3', 'c7c5', 'e2e4', 'b8c6']));
  assert.equal(leafKeyOfLine(['e2e5']), undefined);
});

test('the cards of a line are the saved ones that carry its leaf: none of another line, none unlinked, a dropped one out', () => {
  const a = item(1, { leaf: 'A', preset: 'easy' });
  const b = item(2, { leaf: 'A', preset: 'hard' });
  const other = item(3, { leaf: 'B' });
  const plain = item(4);
  const dropped = item(5, { leaf: 'A' });
  const eventsOf = (card: string) => (card === `m|${dropped.pid}` ? [{ event: { k: 'drop', card, on: true }, t: 0, device: 'd', n: 1 } as never] : []);
  const deck = deckOf([], [a, b, other, plain, dropped], eventsOf);
  assert.deepEqual(linkedCards(deck, 'A').map((c) => c.card), [`m|${a.pid}`, `m|${b.pid}`]);
  assert.deepEqual(linkedCards(deck, 'B').map((c) => c.card), [`m|${other.pid}`]);
  assert.deepEqual(linkedCards(deck, 'C'), []);
});

test('how far a line’s cards are learned: new, reviewed and due today, by the level saved from', () => {
  const [a, b, c, d] = [item(1, { leaf: 'A', preset: 'easy' }), item(2, { leaf: 'A', preset: 'easy' }), item(3, { leaf: 'A', preset: 'hard' }), item(4, { leaf: 'A' })];
  const cards = deckOf([], [a, b, c, d], () => []);
  const states = new Map<string, CardState>([
    [`m|${a.pid}`, state(day.start)], // due today
    [`m|${b.pid}`, state(day.end + DAY)], // learned, not due
    // c and d never reviewed
  ]);
  const p = lineMistakes(cards, states, day);
  assert.deepEqual([p.cards, p.learned, p.toLearn, p.due], [4, 2, 2, 1]);
  assert.deepEqual(p.byPreset, { easy: 2, hard: 1, other: 1 });
});

test('the session: due first, then every new card past the daily limit, high rank first', () => {
  const items = [1, 2, 3, 4, 5].map((n) => item(n, { leaf: 'A' }, 10 + n));
  const cards = deckOf([], items, () => []);
  const id = (i: number) => `m|${items[i]!.pid}` as CardId;
  const states = new Map<string, CardState>([[id(0), state(day.start)]]);
  const q = lineQueue(cards, states, day, (c) => (c === id(1) ? 'low' : c === id(2) ? 'high' : 'normal'));
  // The one due; the new ones: the high one, then by the drop (5, 4), the low one last. None waits behind a limit.
  assert.deepEqual(q.due.map((c) => c.card), [id(0)]);
  assert.deepEqual(q.fresh.map((c) => c.card), [id(2), id(4), id(3), id(1)]);
});

test('Review all (§5.275): the session\u2019s cards, then the learned ones not due, the soonest due first; a suspended one left out', () => {
  const items = [1, 2, 3, 4].map((n) => item(n, { leaf: 'A' }, 10 + n));
  const cards = deckOf([], items, () => []);
  const id = (i: number) => `m|${items[i]!.pid}` as CardId;
  const states = new Map<string, CardState>([
    [id(0), state(day.start)], // due today
    [id(1), state(day.end + 5 * DAY)], // learned, not due, later
    [id(2), state(day.end + DAY)], // learned, not due, sooner
    // the fourth never reviewed
  ]);
  assert.deepEqual(lineQueueAll(cards, states, day).map((c) => c.card), [id(0), id(3), id(2), id(1)]);
  // Nothing due and nothing new: all of them, soonest first.
  states.set(id(3), state(day.end + 9 * DAY));
  states.set(id(0), state(day.end + 2 * DAY));
  assert.deepEqual(lineQueueAll(cards, states, day).map((c) => c.card), [id(2), id(0), id(1), id(3)]);
  // A suspended card is not asked.
  states.set(id(1), { ...states.get(id(1))!, suspended: true });
  assert.ok(!lineQueueAll(cards, states, day).some((c) => c.card === id(1)));
});
