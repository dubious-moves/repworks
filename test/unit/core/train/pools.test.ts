// Route pools (PLAN.md §5.260): the short ways into a position the study drills elsewhere, one card.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import type { NormalMove } from 'chessops/types';
import { positionKeyOf } from '../../../../src/core/chess/positionKey.ts';
import { standardUci } from '../../../../src/core/chess/uci.ts';
import { parsePoolCard, poolCard, repertoireCard, type CardId } from '../../../../src/core/progress/cards.ts';
import { DEFAULT_PARAMS } from '../../../../src/core/progress/fsrs.ts';
import { foldCard, type CardState, type DeviceEvent } from '../../../../src/core/progress/replay.ts';
import { parseChapterFile } from '../../../../src/core/pgn/parse.ts';
import { indexStudies, type Line, type RepertoireIndex } from '../../../../src/core/repertoire/index.ts';
import { chapterRows } from '../../../../src/core/train/browse.ts';
import { planSession, withoutAnswered } from '../../../../src/core/train/plan.ts';
import { findPools, poolStates, routeToWalk, withPools, withPoolStates } from '../../../../src/core/train/pools.ts';
import { todaysQueue, type Day } from '../../../../src/core/train/queue.ts';
import { DEFAULT_TRAIN, parseSettings } from '../../../../src/core/train/settings.ts';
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
const routes = (ix: RepertoireIndex, max = 2) =>
  [...findPools(ix, max).pools.values()].map((p) => ({ at: p.key, routes: p.routes.map((r) => `${r.line.cid}: ${r.line.path.join(' ')} | own ${r.cards.length} from ${r.from}`) }));

// The Queen's Gambit Declined, drilled; the ways into it after 3...d5, 3...e6 and 3...Nf6.
const QGD = chapter('QGD', 'white', '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3');
// Two short routes, ending where the QGD goes on (no note: by position alone).
const INDIAN = chapter('Indian', 'white', '1. d4 Nf6 2. c4 e6 (2... d5 3. Nc3 e6) 3. Nc3 d5');
// One route of two own moves; and one of three, from another chapter.
const INDIAN1 = chapter('Indian', 'white', '1. d4 Nf6 2. c4 e6 3. Nc3 d5');
const ENGLISH = chapter('English', 'white', '1. c4 Nf6 2. Nc3 d5 3. d4 e6');
const P = positionKeyOf(position('d4 d5 c4 e6 Nc3 Nf6'));

test('short routes into a position drilled elsewhere pool there, by position, with no note', () => {
  const ix = index(QGD, INDIAN);
  assert.deepEqual(routes(ix), [
    {
      at: P,
      routes: ['Indian: d4 Nf6 c4 e6 Nc3 d5 | own 1 from 3', 'Indian: d4 Nf6 c4 d5 Nc3 e6 | own 1 from 3'],
    },
  ]);
  const pools = findPools(ix, 2);
  assert.equal([...pools.pools.keys()][0], poolCard('white', P));
  assert.deepEqual(parsePoolCard(poolCard('white', P)), { side: 'white', key: P });
  // The routes' own moves are pooled; the moves they share with the other lines are not.
  assert.deepEqual([...pools.pooled.keys()].sort(), [card('d4 Nf6 c4 e6 Nc3'), card('d4 Nf6 c4 d5 Nc3')].sort());
  assert.equal(pools.pooled.has(card('d4 Nf6 c4')), false);
  // The drilled line itself is no route.
  assert.equal([...pools.routeOf.keys()].some((l) => l.cid === 'QGD'), false);
});

test('a route over the threshold stays a line of its own; under a higher one it pools, from another chapter', () => {
  const ix = index(QGD, INDIAN1, ENGLISH);
  assert.deepEqual(routes(ix, 2), [{ at: P, routes: ['Indian: d4 Nf6 c4 e6 Nc3 d5 | own 2 from 1'] }]);
  assert.deepEqual(routes(ix, 3), [{ at: P, routes: ['Indian: d4 Nf6 c4 e6 Nc3 d5 | own 2 from 1', 'English: c4 Nf6 Nc3 d5 d4 e6 | own 3 from 0'] }]);
  assert.deepEqual(routes(ix, 1), []);
  // 0 switches pools off.
  assert.equal(findPools(ix, 0).pools.size, 0);
  assert.equal(withPools(ix, 0), ix);
});

test('nested transpositions are a pool at each meeting point', () => {
  // 1. c4 e6 2. d4 Nf6 meets the Indian line after 2...e6, which in turn meets the QGD after 3...d5.
  const ix = index(QGD, chapter('Indian', 'white', '1. d4 Nf6 2. c4 e6 3. Nc3 d5'), chapter('English', 'white', '1. c4 e6 2. d4 Nf6'));
  assert.deepEqual(routes(ix), [
    { at: P, routes: ['Indian: d4 Nf6 c4 e6 Nc3 d5 | own 1 from 4'] },
    { at: positionKeyOf(position('d4 Nf6 c4 e6')), routes: ['English: c4 e6 d4 Nf6 | own 2 from 0'] },
  ]);
});

test('a move another line plays too keeps its own schedule, and its route is none', () => {
  // 1. c4 e6 2. d4 d5 meets the QGD after 2...d5, and its one own move after it, 3. Nc3, is the QGD's.
  const ix = index(QGD, chapter('English', 'white', '1. c4 e6 2. d4 d5 3. Nc3'));
  assert.deepEqual(routes(ix), []);
});

test('routes need a drilled position: a line ending where nothing goes on is a line', () => {
  // Both lines end in the same position; neither goes on from it.
  const ix = index(chapter('A', 'white', '1. d4 d5 2. c4 e6'), chapter('B', 'white', '1. c4 e6 2. d4 d5'));
  assert.deepEqual(routes(ix), []);
});

// ---- the schedule ----

/** A log of reviews (and teachings, grade 0) by card: its events, and the states it folds to. */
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

const routeA = card('d4 Nf6 c4 e6 Nc3');
const routeB = card('d4 Nf6 c4 d5 Nc3');
const POOL = poolCard('white', P);
/** Every move but `except` reviewed a day ago and again today: none due. */
const known = (ix: RepertoireIndex, except: CardId[]) =>
  Object.fromEntries([...ix.cards.keys()].filter((c) => !except.includes(c)).map((c) => [c, [[start - 40 * DAY, 3], [start - 20 * DAY, 4]] as [number, 3 | 4][]]));

test('a pooled move is never due on its own; its pool is, from its weakest route move, and a review walks one route', () => {
  const ix = withPools(index(QGD, INDIAN), 2);
  // A reviewed a day ago (due in two days), B ten days ago (overdue).
  const { eventsOf, states } = history({ ...known(ix, [routeA, routeB]), [routeA]: [[start - DAY, 3]], [routeB]: [[start - 10 * DAY, 3]] });
  const all = withPoolStates(states, ix.pools, eventsOf, DEFAULT_PARAMS);
  // Before its first review the pool is its weakest route move: B, overdue.
  assert.equal(all.get(POOL)!.card.due, states.get(routeB)!.card.due);
  const queue = todaysQueue(ix, all, DEFAULT_TRAIN, day);
  assert.deepEqual(queue.due.map((d) => d.card), [POOL]);
  const plan = planSession(ix, queue, all);
  assert.equal(plan.lines.length, 1);
  const [walk] = plan.lines;
  assert.deepEqual(walk!.line.path, ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'd5']);
  assert.deepEqual(walk!.ask, [routeA]);
  assert.deepEqual(walk!.pool, { card: POOL, route: 1, routes: 2, cards: [routeA] });
  // The list shows both routes, the pool due on the one walked next.
  const rows = chapterRows(ix, all, DEFAULT_TRAIN, day).find((c) => c.cid === 'Indian')!.lines;
  assert.deepEqual(rows.map((r) => [r.route, r.due]), [
    [{ n: 1, of: 2, next: true }, 1],
    [{ n: 2, of: 2, next: false }, 0],
  ]);
  // Pools off: both moves are cards of their own again, B due.
  const off = index(QGD, INDIAN);
  assert.deepEqual(todaysQueue(off, states, DEFAULT_TRAIN, day).due.map((d) => d.card), [routeB]);
});

test('the pool folds its reviews onto its seed, and walks its routes in turn, a route missed again next time', () => {
  const ix = withPools(index(QGD, INDIAN), 2);
  const pool = ix.pools!.pools.get(POOL)!;
  const base = { [routeA]: [[start - 6 * DAY, 3]] as [number, 3][], [routeB]: [[start - 2 * DAY, 3]] as [number, 3][] };
  const seedOnly = poolStates(ix.pools, history(base).eventsOf, DEFAULT_PARAMS).get(POOL)!;
  // The seed is the weakest route move's own state as the log has it: A, due first.
  assert.deepEqual(seedOnly.card, history(base).states.get(routeA)!.card);
  assert.equal(seedOnly.turns, 0);
  const t1 = start - 2 * HOUR;
  const good = history({ ...base, [POOL]: [[t1, 3]] });
  const after = poolStates(ix.pools, good.eventsOf, DEFAULT_PARAMS).get(POOL)!;
  // One review folded onto the seed: longer than a first review's stability, so nothing learnt is lost.
  assert.deepEqual(after.card, foldCard(good.eventsOf(POOL), DEFAULT_PARAMS, { ...history(base).states.get(routeA)! }).card);
  assert.ok(after.card.stability > foldCard(good.eventsOf(POOL)).card.stability);
  assert.equal(after.turns, 1);
  assert.equal(routeToWalk(pool, after)!.n, 2);
  // Again on route 2: route 2 next time too; then Good moves on, round to route 1.
  const turn = (g: [number, 1 | 3][]) => routeToWalk(pool, poolStates(ix.pools, history({ ...base, [POOL]: g }).eventsOf, DEFAULT_PARAMS).get(POOL))!.n;
  assert.equal(turn([[t1, 3], [t1 + DAY, 1]]), 2);
  assert.equal(turn([[t1, 3], [t1 + DAY, 1], [t1 + 2 * DAY, 3]]), 1);
  // A move reviewed on its own after the pool's first review changes nothing of the pool.
  const later = history({ ...base, [routeA]: [[start - 6 * DAY, 3], [t1 + HOUR, 1]], [POOL]: [[t1, 3]] });
  assert.deepEqual(poolStates(ix.pools, later.eventsOf, DEFAULT_PARAMS).get(POOL)!.card, after.card);
});

test('a pool none of whose moves was taught has no state; a route taught and not yet reviewed makes it learning', () => {
  const ix = withPools(index(QGD, INDIAN), 2);
  assert.equal(poolStates(ix.pools, () => [], DEFAULT_PARAMS).size, 0);
  const s = poolStates(ix.pools, history({ [routeA]: [[start - 9 * DAY, 3]], [routeB]: [[start + HOUR, 0]] }).eventsOf, DEFAULT_PARAMS).get(POOL)!;
  // The weakest: B, taught, its first review still to come.
  assert.equal(s.card.due, undefined);
  assert.equal(s.taught, start + HOUR);
});

test('new lines: a route brings its pool along at once; its moves are taught, and not counted twice', () => {
  const ix = withPools(index(QGD, INDIAN), 2);
  const { states } = history(known(ix, [routeA, routeB]));
  // Room for one move: the first route is taken, and the second with it.
  const queue = todaysQueue(ix, states, { ...DEFAULT_TRAIN, newPerDay: 1 }, day);
  assert.deepEqual(queue.newLines.map((l) => l.path.join(' ')), ['d4 Nf6 c4 e6 Nc3 d5', 'd4 Nf6 c4 d5 Nc3 e6']);
  const plan = planSession(ix, queue, states);
  assert.deepEqual(plan.lines.map((l) => [l.kind, l.teach.length, l.pool]), [
    ['new', 1, undefined],
    ['new', 1, undefined],
  ]);
  // Taught today: the pool's state carries a route move's teaching, counted on the move alone.
  const taught = history({ ...known(ix, [routeA, routeB]), [routeA]: [[start + HOUR, 0]], [routeB]: [[start + HOUR, 0]] });
  const all = withPoolStates(taught.states, ix.pools, taught.eventsOf, DEFAULT_PARAMS);
  assert.ok(all.get(POOL)!.taught !== undefined);
  assert.equal(todaysQueue(ix, all, DEFAULT_TRAIN, day).taughtToday, 2);
});

test('a pool walk teaches a route move never taught, and grades the pool only on what it asked', () => {
  const ix = withPools(index(QGD, INDIAN), 2);
  const { eventsOf, states } = history({ ...known(ix, [routeA, routeB]), [routeB]: [[start - 10 * DAY, 3]] });
  const all = withPoolStates(states, ix.pools, eventsOf, DEFAULT_PARAMS);
  // Route 1 (A) was never taught: the pool is due by B, and its walk teaches A, asking nothing of the pool.
  const plan = planSession(ix, todaysQueue(ix, all, { ...DEFAULT_TRAIN, newPerDay: 0 }, day), all);
  assert.deepEqual(plan.lines.map((l) => [l.line.path.join(' '), l.ask.length, l.teach.length, l.pool]), [['d4 Nf6 c4 e6 Nc3 d5', 0, 1, undefined]]);
  // A session taken up again after half a route: the pool's review is what is left of it.
  const two = { lines: [{ kind: 'review' as const, line: plan.lines[0]!.line, end: 6, ask: [routeA, routeB], teach: [], pool: { card: POOL, route: 1, routes: 2, cards: [routeA, routeB] } }] };
  assert.deepEqual(withoutAnswered(two, new Set([routeA])).lines[0]!.pool!.cards, [routeB]);
});

// ---- the trainer ----

const startOf = (chapters: Chapter[]) => (line: Line) => {
  const c = chapters.find((x) => x.id === line.cid);
  return c ? startPosition(c) : undefined;
};

function runSession(t: Trainer, wrongAt: Set<number> = new Set()): TrainerRecord[] {
  const out: TrainerEffect[] = [];
  let now = day.now;
  let pending: { id: number; ms: number } | undefined;
  const send = (c: Parameters<Trainer['send']>[0]) => {
    const effects = t.send(c);
    out.push(...effects);
    for (const e of effects) if (e.type === 'wait') pending = e;
  };
  send({ type: 'start', now });
  let asked = 0;
  for (let guard = 0; guard < 1000 && t.view.phase !== 'sessionDone'; guard++) {
    const v = t.view;
    if (v.phase === 'ask' || v.phase === 'teach' || v.phase === 'wrong' || v.phase === 'shown') {
      now += 1000;
      const pos = v.position!;
      const right = standardUci(pos, parseSan(pos, v.line!.line.path[v.path.length]!) as NormalMove);
      // A wrong first try where asked: a legal move that isn't the line's.
      if (v.phase === 'ask' && wrongAt.has(asked)) {
        const wrong = [...pos.allDests()].flatMap(([from, tos]) => [...tos].map((to) => ({ from, to }))).find((m) => standardUci(pos, m as NormalMove) !== right)!;
        send({ type: 'move', uci: standardUci(pos, wrong as NormalMove), now });
        wrongAt.delete(asked);
        continue;
      }
      if (v.phase === 'ask') asked++;
      send({ type: 'move', uci: right, now });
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

test('the trainer records one review of the pool for its route, the lowest grade of the route moves asked', () => {
  // A route of two own moves, 2. c4 and 3. Nc3, the first due.
  const chapters = [QGD, INDIAN1];
  const ix = withPools(index(...chapters), 2);
  const own = ix.pools!.pools.get(POOL)!.routes[0]!.cards;
  assert.deepEqual(own, [card('d4 Nf6 c4'), card('d4 Nf6 c4 e6 Nc3')]);
  const { eventsOf, states } = history({ ...known(ix, [own[0]!]), [own[0]!]: [[start - 10 * DAY, 3]] });
  const all = withPoolStates(states, ix.pools, eventsOf, DEFAULT_PARAMS);
  const plan = planSession(ix, todaysQueue(ix, all, DEFAULT_TRAIN, day), all);
  assert.deepEqual(plan.lines[0]!.pool, { card: POOL, route: 1, routes: 1, cards: own });
  // Right first time on both: one Good on the pool, none on its moves.
  const good = runSession(new Trainer({ index: ix, plan, states: all, startOf: startOf(chapters), paceMs: 200 }));
  assert.deepEqual(good.map((r) => [r.k, r.card, r.k === 'review' ? r.g : undefined]), [['review', POOL, 3]]);
  // A miss on the second: Again on the pool.
  const missed = runSession(new Trainer({ index: ix, plan, states: all, startOf: startOf(chapters), paceMs: 200 }), new Set([1]));
  assert.deepEqual(missed.map((r) => [r.card, r.k === 'review' ? r.g : undefined]), [[POOL, 1]]);
  // Pools off: the moves are cards of their own again.
  const off = index(...chapters);
  const plain = planSession(off, todaysQueue(off, states, DEFAULT_TRAIN, day), states);
  const records = runSession(new Trainer({ index: off, plan: plain, states, startOf: startOf(chapters), paceMs: 200 }));
  assert.deepEqual(records.map((r) => r.card), [own[0]]);
});

test('the setting: on with 2 by default, 0 for off, kept in settings.json', () => {
  assert.equal(DEFAULT_TRAIN.routePoolMoves, 2);
  const read = parseSettings('{"format":1,"train":{"routePoolMoves":0}}');
  assert.ok(read.ok && read.value.train.routePoolMoves === 0);
  assert.equal(parseSettings('{"format":1,"train":{"routePoolMoves":9}}').ok, false);
});
