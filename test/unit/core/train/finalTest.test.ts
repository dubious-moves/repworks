// The final test (PLAN.md §5.321): which games are drawn, and a test played: right moves, misses, misclicks,
// alternatives, what is recorded, and its end. The random numbers are a small seeded generator.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import type { NormalMove } from 'chessops/types';
import { positionKeyOf, type PositionKey } from '../../../../src/core/chess/positionKey.ts';
import { standardUci } from '../../../../src/core/chess/uci.ts';
import { parseChapterFile } from '../../../../src/core/pgn/parse.ts';
import { lineCard, repertoireCard, type CardId } from '../../../../src/core/progress/cards.ts';
import { newCard } from '../../../../src/core/progress/fsrs.ts';
import type { CardState } from '../../../../src/core/progress/replay.ts';
import { indexStudies } from '../../../../src/core/repertoire/index.ts';
import type { Shares } from '../../../../src/core/repertoire/replyFile.ts';
import { drawGames, FinalTestRun, passes, testWays, type PlannedGame, type TestBranch, type TestEffect, type TestSetup } from '../../../../src/core/train/finalTest.ts';
import { neededAt, neededShare, reachOf, studyGraph } from '../../../../src/core/train/needed.ts';
import { markLines } from '../../../../src/core/train/paused.ts';

const SID = 'Study001';
const now = Date.UTC(2026, 11, 23, 9);

function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const walk = (sans: string) => {
  const pos = Chess.default();
  const ucis: string[] = [];
  for (const san of sans.split(' ').filter(Boolean)) {
    const move = parseSan(pos, san) as NormalMove;
    ucis.push(standardUci(pos, move));
    pos.play(move);
  }
  return { key: positionKeyOf(pos), ucis };
};
const after = (sans: string): PositionKey => walk(sans).key;
const ucis = (sans: string) => walk(sans).ucis;
function card(sans: string): CardId {
  const moves = sans.split(' ');
  return repertoireCard(after(moves.slice(0, -1).join(' ')), ucis(sans).at(-1)!);
}

// White: against 1... d5 a branch with 2... Nf6 and 2... e6 (three replies to 3. Bf4 each), 1... e5 and 1... c5.
const TREE = `1. Nc3 d5 (1... e5 2. Nf3 Nc6 (2... d6 3. d4) 3. d4) (1... c5 2. e4 Nc6 (2... d6 3. f4) (2... e6 3. Nf3) 3. Nf3)
2. d4 Nf6 (2... e6 3. Bf4 Nf6 (3... Bd6 4. e3) 4. e3) 3. Bf4 e6 (3... c5 4. e4) (3... g6 4. e3) 4. e3`;
const parsed = parseChapterFile(`[Orientation "white"]\n\n${TREE} *\n`, 'Chapter1');
if (!parsed.ok) throw new Error(parsed.reason);
const INDEX = indexStudies([{ sid: SID, kind: 'repertoire', chapters: [parsed.chapter] }]);
const REPLIES = new Map<PositionKey, Shares>(
  Object.entries({ Nc3: { d5: 0.6, e5: 0.3, c5: 0.1 }, 'Nc3 d5 d4': { Nf6: 0.7, e6: 0.3 }, 'Nc3 d5 d4 Nf6 Bf4': { e6: 0.6, c5: 0.3, g6: 0.1 } }).map(([sans, r]) => [after(sans), new Map(Object.entries(r))]),
);
const taught: CardState = { card: newCard(), suspended: false, reviews: 0, taught: now };
const EVERY = [...new Set(INDEX.lines.flatMap((l) => l.cards))];
const all = () => new Map<string, CardState>(EVERY.map((c) => [c, taught]));
const graphOf = (states: Map<string, CardState>, index = INDEX) => studyGraph(index, states, { sid: SID, side: 'w' }, REPLIES);
const D5: TestBranch = { key: after('Nc3 d5 d4'), leavesOut: () => false };
const text = (g: PlannedGame) => g.moves.join(' ');

test('every way through the learned moves, by how often its replies are played; none past a move not learned', () => {
  const ways = testWays(graphOf(all()), D5);
  assert.equal(ways.length, 10);
  assert.ok(Math.abs(ways.reduce((sum, w) => sum + w.weight, 0) - 1) < 1e-9);
  assert.equal(ways.filter((w) => w.inBranch).length, 5);
  const main = ways.find((w) => text(w) === ucis('Nc3 d5 d4 Nf6 Bf4 e6 e3').join(' '))!;
  assert.ok(Math.abs(main.weight - 0.6 * 0.7 * 0.6) < 1e-9);

  // 3... g6 4. e3 not learned: that reply does not come. 3. Bf4 after 2... e6 not learned: nothing of 2... e6.
  const states = all();
  states.delete(card('Nc3 d5 d4 Nf6 Bf4 g6 e3'));
  states.delete(card('Nc3 d5 d4 e6 Bf4'));
  const fewer = testWays(graphOf(states), D5).map(text);
  assert.equal(fewer.length, 7);
  assert.ok(!fewer.some((w) => w.includes('g7g6') || w.startsWith(ucis('Nc3 d5 d4 e6').join(' '))));
  assert.deepEqual(testWays(graphOf(new Map())), []);
});

test('a paused line is not asked', () => {
  const c5 = INDEX.lines.filter((l) => l.path[1] === 'c5');
  assert.equal(c5.length, 3);
  const { index } = markLines(INDEX, new Map(c5.map((l) => [lineCard(l.sid, l.cid, l.path), 'paused' as const])));
  assert.ok(!testWays(graphOf(all(), index)).some((w) => w.moves[1] === 'c7c5'));
});

test('ten games, none twice, four to six of them into the branch, in no telling order', () => {
  const graph = graphOf(all());
  const counts = new Set<number>();
  const firsts = new Set<boolean>();
  for (let seed = 1; seed <= 60; seed++) {
    const games = drawGames(graph, D5, seeded(seed), 8);
    assert.equal(games.length, 8);
    assert.equal(new Set(games.map(text)).size, 8);
    counts.add(games.filter((g) => g.inBranch).length);
    firsts.add(games[0]!.inBranch);
  }
  // Half of eight, one either way.
  assert.deepEqual([...counts].sort(), [3, 4, 5]);
  assert.equal(firsts.size, 2);
  // Asked for more than there are: every way there is, once.
  assert.equal(drawGames(graph, D5, seeded(1)).length, 10);
  assert.equal(drawGames(graph, undefined, seeded(1), 4).length, 4);
  // Nothing of the branch learned: no test of it, whatever else is.
  assert.deepEqual(drawGames(graph, { key: after('Nc3 d5 d4 g6'), leavesOut: () => false }, seeded(1)), []);
});

test('the likelier reply comes more often', () => {
  const graph = graphOf(all());
  let main = 0;
  let rare = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const [g] = drawGames(graph, undefined, seeded(seed), 1);
    if (g!.moves[1] === 'd7d5') main++;
    if (g!.moves[1] === 'c7c5') rare++;
  }
  assert.ok(main > 150 && main < 210, `${main}`);
  assert.ok(rare > 12 && rare < 50, `${rare}`);
});

test('a game through a reply the line leaves out is not one of the branch', () => {
  const ways = testWays(graphOf(all()), { key: D5.key, leavesOut: (san) => san === 'g6' });
  assert.equal(ways.length, 10);
  assert.equal(ways.filter((w) => w.inBranch).length, 4);

  // Left out only as the next move (§5.337): 2... Nf6 leaves the branch, 2... e6 3. Bf4 Nf6 is of it.
  const next = testWays(graphOf(all()), { key: D5.key, leavesOut: (san, next) => next && san === 'Nf6' });
  assert.deepEqual(next.filter((w) => w.inBranch).map((w) => text(w)), ['Nc3 d5 d4 e6 Bf4 Nf6 e3', 'Nc3 d5 d4 e6 Bf4 Bd6 e3'].map((g) => ucis(g).join(' ')));
});

test('the share known below a branch: from its end alone, its left-out replies not counted', () => {
  const states = all();
  states.delete(card('Nc3 e5 Nf3'));
  states.delete(card('Nc3 d5 d4 Nf6 Bf4 g6 e3'));
  const graph = graphOf(states);
  const share = (skip?: (san: string, next: boolean) => boolean) => neededShare(neededAt(graph, reachOf(graph, D5.key, skip)));
  // 1 in the 3. Bf4s; then 0.7 × (0.6 + 0.3 + 0.1), and 0.3 × two replies at a third each (one part for any other).
  const total = 1 + 0.7 + 0.3 * (2 / 3);
  assert.ok(Math.abs(share() - (total - 0.07) / total) < 1e-9);
  assert.equal(share((san) => san === 'g6'), 1);
  // As the next move only (§5.337): 2... Nf6 is not counted, the same move after 2... e6 is. From a line that ends on Black's move, our move comes first.
  const reached = (from: string, move: string) => [...reachOf(graph, after(from), (san, next) => next && san === move)].flatMap(([key, r]) => (r > 0 ? [key] : []));
  assert.ok(!reached('Nc3 d5 d4', 'Nf6').includes(after('Nc3 d5 d4 Nf6')) && reached('Nc3 d5 d4', 'Nf6').includes(after('Nc3 d5 d4 e6 Bf4 Nf6')));
  assert.ok(!reached('Nc3 d5', 'Nf6').includes(after('Nc3 d5 d4 Nf6')) && reached('Nc3 d5', 'Nf6').includes(after('Nc3 d5 d4 e6 Bf4 Nf6')));
});

/* ------------------------------------------------------------ a test played */

const game = (sans: string): PlannedGame => ({ moves: ucis(sans), inBranch: true });

function playing(games: string[], over: Partial<TestSetup> = {}) {
  const run = new FinalTestRun({ graph: graphOf(all()), games: games.map(game), random: seeded(7), due: () => false, alternatives: new Set(), suspended: () => false, ...over });
  const recorded: Extract<TestEffect, { type: 'record' }>['event'][] = [];
  let waiting: number | undefined;
  let result: Extract<TestEffect, { type: 'done' }>['result'] | undefined;
  const take = (effects: TestEffect[]) => {
    for (const e of effects) {
      if (e.type === 'wait') waiting = e.id;
      else if (e.type === 'record') recorded.push(e.event);
      else result = e.result;
    }
  };
  take(run.send({ type: 'start', now }));
  return {
    run,
    recorded,
    get result() {
      return result;
    },
    tick: () => take(run.send({ type: 'tick', id: waiting!, now: now + 5000 })),
    /** A move by SAN from the position on the board. */
    move: (san: string) => {
      const pos = run.view.position.clone();
      take(run.send({ type: 'move', uci: standardUci(pos, parseSan(pos, san) as NormalMove), now: now + 1200 }));
    },
    misclick: () => take(run.send({ type: 'misclick', now })),
  };
}

test('a game without a miss: each right move goes on at once, the replies come as drawn, and it ends where the line does', () => {
  const t = playing(['Nc3 e5 Nf3 Nc6 d4']);
  assert.equal(t.run.view.phase, 'ask');
  t.move('Nc3');
  assert.equal(t.run.view.phase, 'wait');
  t.tick();
  assert.deepEqual(t.run.view.path, ['Nc3', 'e5']);
  t.move('Nf3');
  t.tick();
  t.move('d4');
  assert.equal(t.run.view.phase, 'gameDone');
  assert.equal(t.run.view.clean, 1);
  t.tick();
  assert.equal(t.run.view.phase, 'done');
  assert.deepEqual(t.result, { games: 1, clean: 1, missed: [] });
  assert.deepEqual(t.recorded, []);
});

test('a wrong move: ours is shown and played, the game goes on and counts as missed; a stale tick does nothing', () => {
  const t = playing(['Nc3 e5 Nf3 Nc6 d4', 'Nc3 e5 Nf3 d6 d4']);
  t.move('Nc3');
  t.tick();
  t.move('e4');
  const v = t.run.view;
  assert.equal(v.phase, 'missed');
  assert.deepEqual(v.shown, { uci: 'g1f3', san: 'Nf3', wrong: { uci: 'e2e4', san: 'e4' } });
  assert.deepEqual(v.path, ['Nc3', 'e5']);
  assert.deepEqual(t.run.send({ type: 'tick', id: 999, now }), []);
  t.tick();
  assert.deepEqual(t.run.view.path, ['Nc3', 'e5', 'Nf3']);
  assert.equal(t.run.view.missedHere, true);
  t.tick();
  t.move('d4');
  t.tick();
  // The second game: the same move missed again is one miss, in two games.
  assert.equal(t.run.view.game, 2);
  assert.equal(t.run.view.missedHere, false);
  t.move('Nc3');
  t.tick();
  t.move('g3');
  t.tick();
  t.tick();
  t.move('d4');
  t.tick();
  assert.deepEqual(t.result, { games: 2, clean: 0, missed: [{ card: card('Nc3 e5 Nf3'), path: ['Nc3', 'e5'], played: 'e4', ours: 'Nf3', games: [1, 2] }] });
});

test('a misclick is taken back, uncounted', () => {
  const t = playing(['Nc3 e5 Nf3 Nc6 d4'], { due: () => true });
  t.move('e4');
  assert.equal(t.run.view.phase, 'missed');
  t.misclick();
  assert.equal(t.run.view.phase, 'ask');
  assert.equal(t.run.view.missedHere, false);
  t.move('Nc3');
  t.tick();
  t.move('Nf3');
  t.tick();
  t.move('d4');
  t.tick();
  assert.equal(t.result?.clean, 1);
  assert.deepEqual(t.recorded.map((e) => [e.card, e.w]), [
    [card('Nc3'), undefined],
    [card('Nc3 e5 Nf3'), undefined],
    [card('Nc3 e5 Nf3 Nc6 d4'), undefined],
  ]);
});

test('only a card due is recorded, once, a miss as Again with the move played', () => {
  const due = card('Nc3 e5 Nf3');
  const t = playing(['Nc3 e5 Nf3 Nc6 d4', 'Nc3 e5 Nf3 d6 d4'], { due: (c) => c === due });
  t.move('Nc3');
  t.tick();
  t.move('e4');
  t.tick();
  t.tick();
  t.move('d4');
  t.tick();
  t.move('Nc3');
  t.tick();
  t.move('Nf3');
  t.tick();
  t.move('d4');
  assert.equal(t.recorded.length, 1);
  assert.deepEqual(t.recorded[0], { k: 'review', card: due, g: 1, ms: 0, w: ['e2e4'] });
});

test('a saved alternative is taken back for free; a move always played for him is played', () => {
  const t = playing(['Nc3 e5 Nf3 Nc6 d4'], { alternatives: new Set([card('Nc3 e5 e4')]), suspended: (c) => c === card('Nc3') });
  assert.equal(t.run.view.phase, 'wait');
  t.tick();
  t.tick();
  assert.deepEqual(t.run.view.path, ['Nc3', 'e5']);
  t.move('e4');
  assert.equal(t.run.view.phase, 'ask');
  assert.equal(t.run.view.alternative, 'e4');
  t.move('Nf3');
  assert.equal(t.run.view.alternative, undefined);
  assert.equal(t.run.view.missedHere, false);
});

test('no games: done at once; nine of ten passes, and all of fewer than ten', () => {
  const t = playing([]);
  assert.equal(t.run.view.phase, 'done');
  assert.ok(passes({ g: 10, ok: 9 }));
  assert.ok(!passes({ g: 10, ok: 8 }));
  assert.ok(!passes({ g: 7, ok: 6 }));
});

test('a study of Black’s: a game starts with White’s move, and our answers are asked', () => {
  const black = parseChapterFile('[Orientation "black"]\n\n1. a3 (1. h3 d5) 1... e5 2. h3 (2. b3 d5) 2... d5 *\n', 'Chapter1');
  if (!black.ok) throw new Error(black.reason);
  const index = indexStudies([{ sid: SID, kind: 'repertoire', chapters: [black.chapter] }]);
  const states = new Map<string, CardState>(index.lines.flatMap((l) => l.cards).map((c) => [c, taught]));
  const start = positionKeyOf(Chess.default());
  const graph = studyGraph(index, states, { sid: SID, side: 'b' }, new Map([[start, new Map([['a3', 0.6], ['h3', 0.2]])]]));
  const ways = testWays(graph, { key: after('a3 e5'), leavesOut: () => false });
  assert.deepEqual(ways.map((w) => [text(w), w.inBranch]).sort(), [[ucis('a3 e5 b3 d5').join(' '), true], [ucis('a3 e5 h3 d5').join(' '), true], [ucis('h3 d5').join(' '), false]]);
  const games = drawGames(graph, undefined, seeded(3));
  assert.equal(games.length, 3);
  const run = new FinalTestRun({ graph, games: [{ moves: ucis('h3 d5'), inBranch: false }], random: seeded(1), due: () => false, alternatives: new Set(), suspended: () => false });
  let effects = run.send({ type: 'start', now });
  assert.equal(run.view.phase, 'wait');
  const wait = effects.find((e) => e.type === 'wait')!;
  effects = run.send({ type: 'tick', id: (wait as { id: number }).id, now });
  assert.deepEqual([run.view.phase, run.view.last?.by, run.view.position.turn], ['ask', 'other', 'black']);
  run.send({ type: 'move', uci: ucis('h3 d5')[1]!, now });
  assert.equal(run.view.clean, 1);
  assert.equal(neededShare(neededAt(graph, reachOf(graph))), 1);
});
