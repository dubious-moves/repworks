// The moves of ours he gets wrong in repertoire training (PLAN.md §5.250): `audit.ts misses` reads every
// device's progress log against a chapter's moves of ours and the idea deck. Synthetic lines and events.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import { positionKeyOf } from '../../../src/core/chess/positionKey.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { readProgress } from '../../../src/core/progress/files.ts';
import { deckPositions, listed, missesOf, missesText } from '../../../scripts/audit/misses.ts';

const chapter = (text: string, id: string) => {
  const p = parseChapterFile(text, id);
  assert.ok(p.ok);
  return p.chapter;
};
const rep = chapter('[ChapterName "Main"]\n[Orientation "black"]\n\n1. e4 d5 2. exd5 c6 3. dxc6 Nxc6 (3... e5) *\n', 'main');

/** The card of our move after the moves before it. */
function cardOf(before: string[], ours: string): string {
  const pos = Chess.default();
  for (const san of before) pos.play(parseSan(pos, san)!);
  return `r|${positionKeyOf(pos)}|${makeUci(parseSan(pos, ours)!)}`;
}
const d5 = cardOf(['e4'], 'd5');
const c6 = cardOf(['e4', 'd5', 'exd5'], 'c6');
const nxc6 = cardOf(['e4', 'd5', 'exd5', 'c6', 'dxc6'], 'Nxc6');

function log(lines: object[]): Map<string, string> {
  const text = lines.map((l, i) => JSON.stringify({ v: 1, n: i + 1, ...l })).join('\n') + '\n';
  return new Map([['progress/Ph0neDev/2026-12-01.jsonl', text]]);
}

test('misses: misses, lapses, the last grades and what was played instead, per move of ours', () => {
  const { events } = readProgress(log([
    { t: '2026-11-01T10:00:00Z', k: 'review', card: nxc6, g: 1, w: ['b7c6'] },
    { t: '2026-11-02T10:00:00Z', k: 'review', card: nxc6, g: 3 },
    { t: '2026-11-05T10:00:00Z', k: 'review', card: nxc6, g: 1, w: ['b7c6'] },
    { t: '2026-11-09T10:00:00Z', k: 'review', card: nxc6, g: 1, w: ['e7e5'] },
    { t: '2026-11-01T10:00:00Z', k: 'review', card: c6, g: 3 },
    { t: '2026-11-03T10:00:00Z', k: 'review', card: c6, g: 1 },
    { t: '2026-11-08T10:00:00Z', k: 'review', card: c6, g: 3 },
    { t: '2026-11-08T10:00:00Z', k: 'review', card: c6, g: 4 },
    { t: '2026-11-08T10:00:00Z', k: 'review', card: d5, g: 3 },
    // Not a move of this chapter's, and not a review: neither read.
    { t: '2026-11-08T10:00:00Z', k: 'review', card: 'r|8/8/8/8/8/8/8/8 w - -|a1a2', g: 1 },
    { t: '2026-11-08T10:00:00Z', k: 'storm', card: 's|x', b: 'bad' },
  ]));
  const rows = missesOf([rep], events);
  assert.deepEqual(rows.map((r) => [r.line, r.missed, r.reviews, r.lapses, r.recent]), [
    ['1. e4 d5 2. exd5 c6 3. dxc6 Nxc6', 3, 4, 2, '1311'],
    ['1. e4 d5 2. exd5 c6', 1, 4, 1, '3134'],
    ['1. e4 d5', 0, 1, 0, '3'],
  ]);
  assert.deepEqual(rows[0]!.instead, [{ san: 'bxc6', n: 2 }, { san: 'e5', n: 1 }]);
  assert.equal(new Date(rows[0]!.lastMiss!).toISOString().slice(0, 10), '2026-11-09');
  // Listed: missed twice and in a third of its reviews; c6, missed once, is not.
  assert.deepEqual(rows.filter((r) => listed(r)).map((r) => r.line), ['1. e4 d5 2. exd5 c6 3. dxc6 Nxc6']);
  // --since leaves the earlier reviews out.
  const late = missesOf([rep], events, undefined, Date.parse('2026-11-04T00:00:00Z'));
  assert.deepEqual(late.find((r) => r.card === nxc6)!.recent, '11');
  const text = missesText(rows, 3);
  assert.match(text, /3 move\(s\) of ours in the chapter\(s\); 3 reviewed, 9 review\(s\); 2 with a miss\./);
  assert.match(text, /3\/4\tL2\t1311\t2026-11-09\tbxc6 ×2, e5\t-\n {2}1\. e4 d5 2\. exd5 c6 3\. dxc6 Nxc6/);
  assert.doesNotMatch(text, /\n {2}1\. e4 d5 2\. exd5 c6\n/);
});

// The cards write castling as the king's two squares (e8c8), chessops as the king taking its rook (e8a8).
test('misses: a castling move of ours is counted, and castling played instead is named', () => {
  const both = chapter('[ChapterName "Castling"]\n[Orientation "white"]\n\n1. d4 d5 2. Nc3 Nf6 3. Bf4 e6 4. Qd2 Be7 5. O-O-O O-O 6. e3 *\n', 'castling');
  const pos = Chess.default();
  for (const san of ['d4', 'd5', 'Nc3', 'Nf6', 'Bf4', 'e6']) pos.play(parseSan(pos, san)!);
  const qd2 = `r|${positionKeyOf(pos)}|d1d2`;
  for (const san of ['Qd2', 'Be7']) pos.play(parseSan(pos, san)!);
  const castle = `r|${positionKeyOf(pos)}|e1c1`;
  const { events } = readProgress(log([
    { t: '2026-11-01T10:00:00Z', k: 'review', card: castle, g: 1, w: ['e2e3'] },
    { t: '2026-11-02T10:00:00Z', k: 'review', card: castle, g: 3 },
    { t: '2026-11-02T10:00:00Z', k: 'review', card: qd2, g: 3 },
  ]));
  assert.deepEqual(missesOf([both], events).map((r) => [r.line, r.missed, r.reviews, r.instead]), [
    ['1. d4 d5 2. Nc3 Nf6 3. Bf4 e6 4. Qd2 Be7 5. O-O-O', 1, 2, [{ san: 'e3', n: 1 }]],
    ['1. d4 d5 2. Nc3 Nf6 3. Bf4 e6 4. Qd2', 0, 1, []],
  ]);
  // Castling as a wrong move at another move's card.
  const other = chapter('[ChapterName "Not yet"]\n[Orientation "white"]\n\n1. d4 d5 2. Nc3 Nf6 3. Bf4 e6 4. Qd2 Be7 5. e3 *\n', 'other');
  const wrong = readProgress(log([{ t: '2026-11-01T10:00:00Z', k: 'review', card: castle.replace('e1c1', 'e2e3'), g: 1, w: ['e1c1'] }])).events;
  assert.deepEqual(missesOf([other], wrong)[0]!.instead, [{ san: 'O-O-O', n: 1 }]);
});

test("misses: the idea deck's positions, a card's own, on its lines and in its comments' lines from move 1", () => {
  const card = chapter(
    '[ChapterName "4. The knight takes back"]\n[Orientation "black"]\n[FEN "rnbqkbnr/pp2pppp/2P5/8/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 3"]\n[SetUp "1"]\n\n{ The same in (1. e4 d5 2. exd5 c6) } 3... Nxc6 *\n',
    'deck1',
  );
  const deck = deckPositions([card]);
  const { events } = readProgress(log([
    { t: '2026-11-01T10:00:00Z', k: 'review', card: nxc6, g: 1 },
    { t: '2026-11-01T10:00:00Z', k: 'review', card: c6, g: 1 },
    { t: '2026-11-01T10:00:00Z', k: 'review', card: d5, g: 1 },
  ]));
  const rows = missesOf([rep], events, deck);
  assert.equal(rows.find((r) => r.card === nxc6)!.deck, 'card 4');
  assert.equal(rows.find((r) => r.card === c6)!.deck, 'line of 4');
  assert.equal(rows.find((r) => r.card === d5)!.deck, 'line of 4');
  assert.match(missesText(rows, 3, { all: true, deck: 'Ideas' }), /1\/1\tL0\t1\t2026-11-01\t-\tcard 4/);
});
