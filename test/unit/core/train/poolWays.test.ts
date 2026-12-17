// The drilled way into a meeting position as one of its pool's ways (PLAN.md §5.262): the lines below
// the meeting reviewed through one way in turn, by the games' weights, the pool graded once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import type { NormalMove } from 'chessops/types';
import { positionKeyOf } from '../../../../src/core/chess/positionKey.ts';
import { standardUci } from '../../../../src/core/chess/uci.ts';
import { poolCard, repertoireCard, type CardId } from '../../../../src/core/progress/cards.ts';
import { DEFAULT_PARAMS } from '../../../../src/core/progress/fsrs.ts';
import { foldCard, type CardState, type DeviceEvent } from '../../../../src/core/progress/replay.ts';
import { parseChapterFile } from '../../../../src/core/pgn/parse.ts';
import { indexStudies, type Line, type RepertoireIndex } from '../../../../src/core/repertoire/index.ts';
import { chapterRows } from '../../../../src/core/train/browse.ts';
import { planSession } from '../../../../src/core/train/plan.ts';
import { poolReach, poolStates, routeToWalk, walkPlace, wayAt, wayMoves, wayWeights, weightedTurn, withPools, withPoolStates, withWayWeights, type GamesAt } from '../../../../src/core/train/pools.ts';
import { todaysQueue, type Day } from '../../../../src/core/train/queue.ts';
import { DEFAULT_TRAIN } from '../../../../src/core/train/settings.ts';
import { Trainer, type TrainerEffect, type TrainerRecord } from '../../../../src/core/train/trainer.ts';
import type { Chapter } from '../../../../src/core/study/model.ts';
import { startPosition } from '../../../../src/core/study/tree.ts';
import { asDevice, DAY, reviewEvent } from '../../../support/reviewHistory.ts';

const HOUR = 3_600_000;
const start = Date.UTC(2026, 11, 7, 0);
const day: Day = { start, end: start + DAY, now: start + 9 * HOUR };

function chapter(cid: string, side: string, moves: string): Chapter {
  const parsed = parseChapterFile(`[Orientation "${side}"]\n\n${moves} *\n`, cid);
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.chapter;
}
function position(sans: string) {
  const pos = Chess.default();
  for (const san of sans.split(' ').filter(Boolean)) pos.play(parseSan(pos, san)!);
  return pos;
}
function card(sans: string): CardId {
  const moves = sans.split(' ');
  const pos = position(moves.slice(0, -1).join(' '));
  return repertoireCard(positionKeyOf(pos), standardUci(pos, parseSan(pos, moves.at(-1)!) as NormalMove));
}
const index = (...chapters: Chapter[]) => indexStudies([{ sid: 'Study001', kind: 'repertoire', chapters }]);
const startOf = (chapters: Chapter[]) => (l: { cid: string }) => {
  const c = chapters.find((x) => x.id === l.cid);
  return c ? startPosition(c) : undefined;
};

function history(log: Record<string, [number, 0 | 1 | 2 | 3 | 4][]>) {
  const byCard: Record<string, DeviceEvent[]> = {};
  let n = 0;
  for (const [c, items] of Object.entries(log)) {
    byCard[c] = asDevice(
      'Phone001',
      items.map(([t, g]) => (g === 0 ? { v: 1 as const, n: ++n, t: new Date(t).toISOString(), k: 'taught' as const, card: c } : reviewEvent(++n, t, c, g))),
    );
  }
  const eventsOf = (c: string) => byCard[c] ?? [];
  const states = new Map<string, CardState>(Object.keys(byCard).map((c) => [c, foldCard(byCard[c]!)]));
  return { eventsOf, states };
}
/** Every card reviewed weeks ago, twice: none due today. */
const knownAll = (ix: RepertoireIndex, except: CardId[] = []) =>
  Object.fromEntries([...ix.cards.keys()].filter((c) => !except.includes(c)).map((c) => [c, [[start - 40 * DAY, 3], [start - 20 * DAY, 4]] as [number, 3 | 4][]]));

// The owner's example (his Scandinavian Gambit, Black): 4. Nf3 e5 5. Nc3 Nf6 drilled, with two lines
// below it, and the short route 4. Nc3 Nf6 5. Nf3 e5 into the same position.
const SCANDI = chapter('Accepted', 'black', '1. e4 d5 2. exd5 c6 3. dxc6 Nxc6 4. Nf3 (4. Nc3 Nf6 5. Nf3 e5) 4... e5 5. Nc3 Nf6 6. Bb5 (6. Bc4 e4) 6... Bd6');
const PRE = 'e4 d5 exd5 c6 dxc6 Nxc6';
const M = positionKeyOf(position(`${PRE} Nf3 e5 Nc3 Nf6`));
const POOL = poolCard('black', M);
const D_CARDS = [card(`${PRE} Nf3 e5`), card(`${PRE} Nf3 e5 Nc3 Nf6`)];
const R_CARDS = [card(`${PRE} Nc3 Nf6`), card(`${PRE} Nc3 Nf6 Nf3 e5`)];
const BD6 = card(`${PRE} Nf3 e5 Nc3 Nf6 Bb5 Bd6`);
const E4 = card(`${PRE} Nf3 e5 Nc3 Nf6 Bc4 e4`);

test('the drilled way is a way: a pool of two from one short route, its moves pooled', () => {
  const ix = withPools(index(SCANDI), 2);
  const pool = ix.pools!.pools.get(POOL)!;
  assert.deepEqual(
    pool.ways.map((w) => [w.n, w.kind, w.path.slice(6).join(' '), w.from, w.cards]),
    [
      [1, 'drilled', 'Nf3 e5 Nc3 Nf6', 6, D_CARDS],
      [2, 'route', 'Nc3 Nf6 Nf3 e5', 6, R_CARDS],
    ],
  );
  assert.deepEqual([...ix.pools!.pooled.keys()].sort(), [...D_CARDS, ...R_CARDS].sort());
  // The moves below the meeting keep their own schedules.
  assert.equal(ix.pools!.pooled.has(BD6), false);
  // The drilled way's limit: twice the setting's own moves. At 1 the route of two is no route, so no pool.
  assert.equal(withPools(index(SCANDI), 1).pools, undefined);
  // Where another line plays the drilled way's first move too (4... e5 after 4. Nf3), the way starts
  // after it: that move keeps its own schedule.
  const shared = withPools(index(SCANDI, chapter('Other', 'black', '1. e4 d5 2. exd5 c6 3. dxc6 Nxc6 4. Nf3 e5 5. d4 e4')), 2);
  assert.deepEqual(
    shared.pools!.pools.get(POOL)!.ways.map((w) => [w.kind, w.from, w.cards]),
    [
      ['drilled', 8, [D_CARDS[1]]],
      ['route', 6, R_CARDS],
    ],
  );
  // Two lines going on from the meeting (a copy, §5.261): no drilled way, the routes pool as before.
  const copy = withPools(index(SCANDI, chapter('Copy', 'black', '1. e4 d5 2. exd5 c6 3. dxc6 Nxc6 4. Nf3 e5 5. Nc3 Nf6 6. d4 exd4')), 2);
  assert.equal(copy.pools!.pools.get(POOL)!.drilled, undefined);
  assert.deepEqual(copy.pools!.pools.get(POOL)!.ways.map((w) => w.kind), ['route']);
});

test('a review line below the meeting is walked once by each way, the pool graded once, in turn across sessions', () => {
  const ix = withPools(index(SCANDI), 2);
  // Both lines below the meeting due today; the pool reviewed a day ago, not due.
  const { eventsOf, states } = history({ ...knownAll(ix, [BD6, E4]), [BD6]: [[start - 10 * DAY, 3]], [E4]: [[start - 10 * DAY, 3]], [POOL]: [[start - DAY, 3]] });
  const turns0 = withPoolStates(states, ix.pools, (c) => (c === POOL ? [] : eventsOf(c)), DEFAULT_PARAMS);
  const queue = todaysQueue(ix, turns0, DEFAULT_TRAIN, day);
  assert.deepEqual(queue.due.map((d) => d.card).sort(), [BD6, E4].sort());
  const plan = planSession(ix, queue, turns0);
  assert.equal(plan.lines.length, 2);
  const [first, second] = plan.lines;
  // The first walk goes by the drilled way, asks its moves and grades the pool.
  assert.equal(first!.line.via, undefined);
  assert.deepEqual(first!.line.path.slice(6), ['Nf3', 'e5', 'Nc3', 'Nf6', 'Bb5', 'Bd6']);
  assert.deepEqual(first!.ask, [...D_CARDS, BD6]);
  assert.deepEqual(first!.ways, [{ card: POOL, route: 1, routes: 2, cards: D_CARDS }]);
  // The second by the short route: its moves to the meeting, then the line's own; nothing of the pool asked.
  assert.deepEqual(second!.line.path.slice(6), ['Nc3', 'Nf6', 'Nf3', 'e5', 'Bc4', 'e4']);
  assert.equal(second!.end, 12);
  assert.deepEqual(second!.ask, [E4]);
  assert.deepEqual(second!.ways, [{ card: POOL, route: 2, routes: 2, cards: [] }]);
  const via = second!.line.via!;
  assert.deepEqual(via.line.path.slice(6), ['Nf3', 'e5', 'Nc3', 'Nf6', 'Bc4', 'e4']);
  assert.deepEqual(
    via.parts.map((p) => [p.line.path.slice(6, 7)[0], p.from, p.at]),
    [
      ['Nc3', 0, 0],
      ['Nf3', 10, 10],
    ],
  );
  // The study's own line and move for each move of the walk (its comments, Study from training).
  assert.deepEqual(walkPlace(second!.line, 8).line.path.slice(6, 7), ['Nc3']);
  assert.deepEqual(walkPlace(second!.line, 11), { line: via.line, n: 11 });
  // The trainer: one review of the pool, and the two moves below it.
  const trained = run(new Trainer({ index: ix, plan, states: turns0, startOf: startOf([SCANDI]), paceMs: 200 }));
  assert.deepEqual(trained.map((r) => [r.card, r.k === 'review' ? r.g : undefined]).sort(), [[BD6, 3], [E4, 3], [POOL, 3]].sort());
  // The next session, the pool one review on (turns 1): its first walk goes by the route, graded there.
  const turns1 = withPoolStates(states, ix.pools, eventsOf, DEFAULT_PARAMS);
  assert.equal(turns1.get(POOL)!.turns, 1);
  const next = planSession(ix, todaysQueue(ix, turns1, DEFAULT_TRAIN, day), turns1);
  assert.deepEqual(next.lines.map((l) => [l.line.path.slice(6, 7)[0], l.ways]), [
    ['Nc3', [{ card: POOL, route: 2, routes: 2, cards: R_CARDS }]],
    ['Nf3', [{ card: POOL, route: 1, routes: 2, cards: [] }]],
  ]);
});

test("his old reviews of the drilled moves carry into the pool: its first state is the weakest way move's", () => {
  const ix = withPools(index(SCANDI), 2);
  // The drilled 5... Nf6 reviewed once, long ago (overdue); the rest well known.
  const { eventsOf, states } = history({ ...knownAll(ix, [D_CARDS[1]!]), [D_CARDS[1]!]: [[start - 30 * DAY, 3]] });
  const all = withPoolStates(states, ix.pools, eventsOf, DEFAULT_PARAMS);
  assert.deepEqual(all.get(POOL)!.card, states.get(D_CARDS[1]!)!.card);
  const queue = todaysQueue(ix, all, DEFAULT_TRAIN, day);
  assert.deepEqual(queue.due.map((d) => d.card), [POOL]);
  // Due alone, its walk goes through the meeting and on to the line's end (§5.291), asking only the pool.
  const plan = planSession(ix, queue, all);
  assert.deepEqual(plan.lines.map((l) => [l.end, l.line.path.length, l.ask, l.ways?.[0]?.cards]), [[12, 12, D_CARDS, D_CARDS]]);
  // The list: the pool due on the line its next review walks, the drilled way's first; not on the other.
  const rows = chapterRows(ix, all, DEFAULT_TRAIN, day)[0]!.lines;
  assert.deepEqual(rows.map((r) => [r.line.path.slice(6).join(' '), r.due, r.route?.n]), [
    ['Nf3 e5 Nc3 Nf6 Bb5 Bd6', 1, undefined],
    ['Nf3 e5 Nc3 Nf6 Bc4 e4', 0, undefined],
    ['Nc3 Nf6 Nf3 e5', 0, 2],
  ]);
  // Folded on from there: one Good review lasts longer than a first review would.
  const reviewed = history({ ...knownAll(ix, [D_CARDS[1]!]), [D_CARDS[1]!]: [[start - 30 * DAY, 3]], [POOL]: [[start + HOUR, 3]] });
  const after = poolStates(ix.pools, reviewed.eventsOf, DEFAULT_PARAMS).get(POOL)!;
  assert.ok(after.card.stability > foldCard(reviewed.eventsOf(POOL)).card.stability);
});

test('the setting Off trains as before: the drilled moves are cards of their own, the line walked as it stands', () => {
  const ix = index(SCANDI);
  const { states } = history({ ...knownAll(ix, [BD6, E4]), [BD6]: [[start - 10 * DAY, 3]], [E4]: [[start - 10 * DAY, 3]] });
  const plan = planSession(ix, todaysQueue(ix, states, DEFAULT_TRAIN, day), states);
  assert.deepEqual(plan.lines.map((l) => [l.line.via, l.line.path.slice(6, 7)[0], l.ask, l.ways]), [
    [undefined, 'Nf3', [BD6], undefined],
    [undefined, 'Nf3', [E4], undefined],
  ]);
});

test('weights by the games: a way played twice as often comes twice as often; offline or with no data, in equal turns', async () => {
  const ix = withPools(index(SCANDI), 2);
  const pool = ix.pools!.pools.get(POOL)!;
  // The explorer: 4. Nf3 in 60% of the games after 3... Nxc6, 4. Nc3 in 30%; each second move in half.
  const shares: Record<string, Record<string, number>> = {
    [PRE]: { g1f3: 0.6, b1c3: 0.3 },
    [`${PRE} Nf3 e5`]: { b1c3: 0.5 },
    [`${PRE} Nc3 Nf6`]: { g1f3: 0.5 },
  };
  const byFen = new Map<string, Record<string, number>>();
  for (const [moves, m] of Object.entries(shares)) byFen.set(fenOf(moves), m);
  const asked: string[] = [];
  const games: GamesAt = async (fen) => {
    asked.push(fen);
    const m = byFen.get(fen) ?? {};
    return { total: 1000, moves: Object.entries(m).map(([uci, share]) => ({ uci, san: '', share })).concat(byFen.has(fen) ? [] : [{ uci: 'any', san: '', share: 1 }]) };
  };
  // Earlier moves: every position before 3... Nxc6 answers with the line's move at share 1.
  const lineGames: GamesAt = async (fen) => {
    const g = await games(fen);
    if (byFen.has(fen)) return g;
    const pos = startPosition(SCANDI)!;
    for (const san of PRE.split(' ')) {
      const fenHere = fenOf2(pos);
      const move = parseSan(pos, san) as NormalMove;
      if (fenHere === fen) return { total: 1000, moves: [{ uci: standardUci(pos, move), san, share: 1 }] };
      pos.play(move);
    }
    return g;
  };
  const reach = await poolReach(pool, startOf([SCANDI]), lineGames);
  assert.ok(Math.abs(reach[0]! - 0.3) < 1e-9 && Math.abs(reach[1]! - 0.15) < 1e-9, String(reach));
  assert.equal(wayMoves(startOf([SCANDI])(pool.ways[0]!)!, pool.ways[0]!).length, 5);
  const weights = wayWeights(reach)!;
  assert.deepEqual(weights.map((w) => Math.round(w * 300) / 300), [2 / 3, 1 / 3].map((w) => Math.round(w * 300) / 300));
  const weighted = withWayWeights(ix, () => weights).pools!.pools.get(POOL)!;
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((t) => wayAt(weighted, t)!.n), [1, 2, 1, 1, 2, 1]);
  // Equal turns without weights; the smooth round robin spreads them evenly.
  assert.deepEqual([0, 1, 2, 3].map((t) => wayAt(pool, t)!.n), [1, 2, 1, 2]);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((t) => weightedTurn([1, 2], t)), [1, 0, 1, 1, 0, 1]);
  // No data for a way, or no games at all: equal shares. A way never played: one walk in ten.
  assert.equal(wayWeights([0.3, undefined]), undefined);
  assert.equal(wayWeights([0, 0]), undefined);
  assert.deepEqual(wayWeights([1, 0])!.map((w) => Math.round(w * 1000) / 1000), [0.909, 0.091]);
  // Offline: the explorer throws, nothing is read, and training goes on in equal turns.
  await assert.rejects(poolReach(pool, startOf([SCANDI]), async () => {
    throw new Error('offline');
  }));
  assert.equal(wayAt(withWayWeights(ix, () => undefined).pools!.pools.get(POOL)!, 1)!.n, 2);
});

test('a way missed is walked again next time, whatever its weight', () => {
  const ix = withPools(index(SCANDI), 2);
  const weighted = withWayWeights(ix, () => [2 / 3, 1 / 3]);
  const pool = weighted.pools!.pools.get(POOL)!;
  const t = start - 5 * DAY;
  const turn = (g: [number, 1 | 3][]) => routeToWalk(pool, poolStates(weighted.pools, history({ ...knownAll(ix), [POOL]: g }).eventsOf, DEFAULT_PARAMS).get(POOL))!.n;
  // One Good: the second turn, the route (the drilled way's weight would have it only every third).
  assert.equal(turn([[t, 3]]), 2);
  // Again on the route: the route again, then on with the drilled way.
  assert.equal(turn([[t, 3], [t + DAY, 1]]), 2);
  assert.equal(turn([[t, 3], [t + DAY, 1], [t + 2 * DAY, 1]]), 2);
  assert.equal(turn([[t, 3], [t + DAY, 1], [t + 2 * DAY, 3]]), 1);
});

test('nested meetings: a walk through two picks a way at each, the deepest first, and grades both pools', () => {
  // The QGD drilled; the Indian line 1. d4 Nf6 2. c4 e6 3. Nc3 d5 is a route into it and itself the
  // drilled way into 2... e6, which the English 1. c4 e6 2. d4 Nf6 reaches.
  const QGD = chapter('QGD', 'white', '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3');
  const INDIAN = chapter('Indian', 'white', '1. d4 Nf6 2. c4 e6 3. Nc3 d5');
  const ENGLISH = chapter('English', 'white', '1. c4 e6 2. d4 Nf6');
  const chapters = [QGD, INDIAN, ENGLISH];
  const ix = withPools(index(...chapters), 2);
  const P = poolCard('white', positionKeyOf(position('d4 d5 c4 e6 Nc3 Nf6')));
  const Q = poolCard('white', positionKeyOf(position('d4 Nf6 c4 e6')));
  assert.deepEqual(ix.pools!.pools.get(P)!.ways.map((w) => [w.kind, w.cid]), [['drilled', 'QGD'], ['route', 'Indian']]);
  assert.deepEqual(ix.pools!.pools.get(Q)!.ways.map((w) => [w.kind, w.cid]), [['drilled', 'Indian'], ['route', 'English']]);
  // A due move below the QGD's meeting; both pools one review on, so each walks its route.
  const due = card('d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3');
  const { eventsOf, states } = history({ ...knownAll(ix, [due]), [due]: [[start - 10 * DAY, 3]], [P]: [[start - DAY, 3]], [Q]: [[start - DAY, 3]] });
  const all = withPoolStates(states, ix.pools, eventsOf, DEFAULT_PARAMS);
  const plan = planSession(ix, todaysQueue(ix, all, DEFAULT_TRAIN, day), all);
  assert.equal(plan.lines.length, 1);
  const [walk] = plan.lines;
  // English to 2... Nf6, the Indian on to 3... d5, the QGD's own moves after.
  assert.deepEqual(walk!.line.path, ['c4', 'e6', 'd4', 'Nf6', 'Nc3', 'd5', 'Bg5', 'Be7', 'e3']);
  assert.deepEqual(walk!.line.via!.parts.map((p) => [p.line.cid, p.from, p.at]), [
    ['English', 0, 0],
    ['Indian', 4, 4],
    ['QGD', 6, 6],
  ]);
  assert.deepEqual(walk!.ways!.map((w) => [w.card, w.route, w.cards.length]), [
    [P, 2, 1],
    [Q, 2, 2],
  ]);
  const records = run(new Trainer({ index: ix, plan, states: all, startOf: startOf(chapters), paceMs: 200 }));
  assert.deepEqual(records.map((r) => r.card).sort(), [due, P, Q].sort());
});

function fenOf(moves: string): string {
  return fenOf2(position(moves));
}
function fenOf2(pos: ReturnType<typeof position>): string {
  return makeFen(pos.toSetup());
}

function run(t: Trainer): TrainerRecord[] {
  const out: TrainerEffect[] = [];
  let now = day.now;
  let pending: { id: number; ms: number } | undefined;
  const send = (c: Parameters<Trainer['send']>[0]) => {
    const effects = t.send(c);
    out.push(...effects);
    for (const e of effects) if (e.type === 'wait') pending = e;
  };
  send({ type: 'start', now });
  for (let guard = 0; guard < 2000 && t.view.phase !== 'sessionDone'; guard++) {
    const v = t.view;
    if (v.phase === 'ask' || v.phase === 'teach' || v.phase === 'wrong' || v.phase === 'shown') {
      now += 1000;
      const pos = v.position!;
      send({ type: 'move', uci: standardUci(pos, parseSan(pos, (v.line!.line as Line).path[v.path.length]!) as NormalMove), now });
      continue;
    }
    if (v.phase === 'lineDone' && !pending) {
      send({ type: 'next', now });
      continue;
    }
    const w = pending!;
    pending = undefined;
    now += w.ms;
    send({ type: 'tick', id: w.id, now });
  }
  return out.flatMap((e) => (e.type === 'record' ? [e.event] : []));
}
