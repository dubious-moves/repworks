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
  // The routes' own moves are pooled, and the drilled way's (§5.262); the moves they share with the
  // other lines are not.
  const drilledCards = [card('d4 d5 c4'), card('d4 d5 c4 e6 Nc3')];
  assert.deepEqual([...pools.pooled.keys()].sort(), [card('d4 Nf6 c4 e6 Nc3'), card('d4 Nf6 c4 d5 Nc3'), ...drilledCards].sort());
  assert.equal(pools.pooled.has(card('d4 Nf6 c4')), false);
  assert.equal(pools.pooled.has(card('d4')), false);
  // The drilled line itself is no route, but its way into the meeting is a way, the first: from
  // where it leaves the others (after 1. d4, which the Indian lines play too) to 3... Nf6.
  assert.equal([...pools.routeOf.keys()].some((l) => l.cid === 'QGD'), false);
  const pool = pools.pools.get(poolCard('white', P))!;
  assert.deepEqual(
    pool.ways.map((w) => [w.n, w.kind, w.cid, w.path.join(' '), w.from, w.cards.length]),
    [
      [1, 'drilled', 'QGD', 'd4 d5 c4 e6 Nc3 Nf6', 1, 2],
      [2, 'route', 'Indian', 'd4 Nf6 c4 e6 Nc3 d5', 3, 1],
      [3, 'route', 'Indian', 'd4 Nf6 c4 d5 Nc3 e6', 3, 1],
    ],
  );
  assert.deepEqual(pool.drilled!.cards, drilledCards);
  assert.deepEqual([...pools.drilledAt.values()], [pool.card]);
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

test('paused lines block no route: a paused copy of the lines neither shares their moves nor shortens a route (the trial study, 2026-12-16)', () => {
  // The case: "h4 plan: H2" reaches 6...O-O 7. h4 by two orders, the second ending at the meeting with
  // one own move (6. h4); "H1", every line paused, is a copy of both orders that goes on 7. Nf3 there.
  // With H1 in the index none of H2's orders pooled (H1 played 6. h4 too, a SHARED move, and its copy
  // made every position "reached by another order"); without it, they did.
  const H2 = chapter('NNBKzmah', 'white', '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 Bxf4 (5... O-O 6. h4 Bxf4 7. Qxf4) 6. Qxf4 O-O 7. h4 c5 8. h5');
  const H1 = chapter('oHzctMH1', 'white', '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 Bxf4 (5... O-O 6. h4 Bxf4 7. Qxf4) 6. Qxf4 O-O 7. Nf3 c5 8. h4');
  const pause = (ix: RepertoireIndex, cid: string): RepertoireIndex => ({ ...ix, lines: ix.lines.map((l) => (l.cid === cid ? { ...l, paused: true as const } : l)) });
  const meeting = positionKeyOf(position('Nc3 d5 d4 Nf6 Bf4 e6 e3 Bd6 Qf3 Bxf4 Qxf4 O-O h4'));
  const alone = findPools(index(H2), 2);
  const withPaused = findPools(pause(index(H2, H1), 'oHzctMH1'), 2);
  const ways = (p: ReturnType<typeof findPools>) => [...p.pools.values()].map((pool) => ({ at: pool.key, ways: pool.ways.map((w) => `${w.kind} ${w.cid}: ${w.path.join(' ')} | own ${w.cards.length} from ${w.from}`) }));
  assert.deepEqual(ways(alone), [{ at: meeting, ways: ['drilled NNBKzmah: Nc3 d5 d4 Nf6 Bf4 e6 e3 Bd6 Qf3 Bxf4 Qxf4 O-O h4 | own 2 from 9', 'route NNBKzmah: Nc3 d5 d4 Nf6 Bf4 e6 e3 Bd6 Qf3 O-O h4 Bxf4 Qxf4 | own 2 from 9'] }]);
  // H1 paused: the same pool, its two ways the same, H1's copy no way of it.
  assert.deepEqual(ways(withPaused), ways(alone));
  assert.deepEqual([...withPaused.pooled].sort(), [...alone.pooled].sort());
  // H1 not paused: its copy is live repertoire, a route of its own into the meeting, as before.
  assert.deepEqual(ways(findPools(index(H2, H1), 2)), [
    {
      at: meeting,
      ways: [
        'drilled NNBKzmah: Nc3 d5 d4 Nf6 Bf4 e6 e3 Bd6 Qf3 Bxf4 Qxf4 O-O h4 | own 1 from 12',
        'route NNBKzmah: Nc3 d5 d4 Nf6 Bf4 e6 e3 Bd6 Qf3 O-O h4 Bxf4 Qxf4 | own 1 from 12',
        'route oHzctMH1: Nc3 d5 d4 Nf6 Bf4 e6 e3 Bd6 Qf3 O-O h4 Bxf4 Qxf4 | own 1 from 12',
      ],
    },
  ]);
});

test('routes need a drilled position: a line ending where nothing goes on is a line', () => {
  // Both lines end in the same position; neither goes on from it.
  const ix = index(chapter('A', 'white', '1. d4 d5 2. c4 e6'), chapter('B', 'white', '1. c4 e6 2. d4 d5'));
  assert.deepEqual(routes(ix), []);
});

test('how the lines end (§5.264): unique ends counted once, transpositions marked, pooled or not', () => {
  // QGD drilled; Indian 1 a route of two own moves (pooled at 2); English one of three (not pooled at
  // 2, still transposing); and two lines of a chapter ending in one position, one unique end.
  const twice = chapter('Twice', 'white', '1. e4 e5 2. Nf3 Nc6 (2... d6 3. d4) 3. d4');
  const ix = withPools(index(QGD, INDIAN1, ENGLISH, twice), 2);
  const rows = chapterRows(ix, new Map(), DEFAULT_TRAIN, day, 'Study001');
  const by = (cid: string) => rows.find((g) => g.cid === cid)!;
  assert.deepEqual(
    rows.map((g) => [g.cid, g.lines.length, g.ends, g.transposing, g.routes]),
    [
      ['QGD', 1, 1, 0, 0],
      ['Indian', 1, 0, 1, 1],
      ['English', 1, 0, 1, 0],
      ['Twice', 2, 2, 0, 0],
    ],
  );
  assert.equal(by('Indian').lines[0]!.transposes, true);
  assert.equal(by('Indian').lines[0]!.route?.n, 2);
  assert.equal(by('English').lines[0]!.transposes, true);
  assert.equal(by('English').lines[0]!.route, undefined);
  assert.equal(by('QGD').lines[0]!.transposes, undefined);
  // Nothing taught: no unique end learned yet.
  assert.equal(by('QGD').endsLearned, 0);
  // Two lines ending in one position, neither going on: one unique end.
  const same = chapterRows(index(chapter('Same', 'white', '1. d4 d5 2. c4 (2. Nf3 e6 3. c4) 2... e6 3. Nf3')), new Map(), DEFAULT_TRAIN, day);
  assert.deepEqual(same.map((g) => [g.lines.length, g.ends, g.transposing]), [[2, 1, 0]]);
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

const DRILLED = [card('d4 d5 c4'), card('d4 d5 c4 e6 Nc3')];

test('a pooled move is never due on its own; its pool is, from its weakest way move, and a review walks one way', () => {
  const ix = withPools(index(QGD, INDIAN), 2);
  // A reviewed a day ago (due in two days), B ten days ago (overdue).
  const { eventsOf, states } = history({ ...known(ix, [routeA, routeB]), [routeA]: [[start - DAY, 3]], [routeB]: [[start - 10 * DAY, 3]] });
  const all = withPoolStates(states, ix.pools, eventsOf, DEFAULT_PARAMS);
  // Before its first review the pool is its weakest way move: B, overdue.
  assert.equal(all.get(POOL)!.card.due, states.get(routeB)!.card.due);
  const queue = todaysQueue(ix, all, DEFAULT_TRAIN, day);
  assert.deepEqual(queue.due.map((d) => d.card), [POOL]);
  const plan = planSession(ix, queue, all);
  assert.equal(plan.lines.length, 1);
  // Its first turn is the drilled way (route 1 of 3): the QGD walked, its two own moves asked, and on past
  // the meeting to the line's end (§5.291: no longer stopping there).
  const [walk] = plan.lines;
  assert.deepEqual(walk!.line.path.slice(0, walk!.end), ['d4', 'd5', 'c4', 'e6', 'Nc3', 'Nf6', 'Bg5', 'Be7', 'e3', 'O-O', 'Nf3']);
  assert.deepEqual(walk!.ask, DRILLED);
  assert.deepEqual(walk!.ways, [{ card: POOL, route: 1, routes: 3, cards: DRILLED }]);
  // The list shows both routes, numbered after the drilled way, the pool due on the line walked next.
  const rows = chapterRows(ix, all, DEFAULT_TRAIN, day);
  assert.deepEqual(rows.find((c) => c.cid === 'Indian')!.lines.map((r) => [r.route, r.due]), [
    [{ n: 2, of: 3, next: false }, 0],
    [{ n: 3, of: 3, next: false }, 0],
  ]);
  assert.deepEqual(rows.find((c) => c.cid === 'QGD')!.lines.map((r) => [r.route, r.due]), [[undefined, 1]]);
  // Pools off: both moves are cards of their own again, B due.
  const off = index(QGD, INDIAN);
  assert.deepEqual(todaysQueue(off, states, DEFAULT_TRAIN, day).due.map((d) => d.card), [routeB]);
});

test('the pool folds its reviews onto its seed, and walks its ways in turn, a way missed again next time', () => {
  const ix = withPools(index(QGD, INDIAN), 2);
  const pool = ix.pools!.pools.get(POOL)!;
  const base = { [routeA]: [[start - 6 * DAY, 3]] as [number, 3][], [routeB]: [[start - 2 * DAY, 3]] as [number, 3][] };
  const seedOnly = poolStates(ix.pools, history(base).eventsOf, DEFAULT_PARAMS).get(POOL)!;
  // The seed is the weakest way move's own state as the log has it: A, due first.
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
  // Again on route 2: route 2 next time too; then Good moves on to route 3, and round to the drilled way.
  const turn = (g: [number, 1 | 3][]) => routeToWalk(pool, poolStates(ix.pools, history({ ...base, [POOL]: g }).eventsOf, DEFAULT_PARAMS).get(POOL))!.n;
  assert.equal(turn([[t1, 3], [t1 + DAY, 1]]), 2);
  assert.equal(turn([[t1, 3], [t1 + DAY, 1], [t1 + 2 * DAY, 3]]), 3);
  assert.equal(turn([[t1, 3], [t1 + DAY, 3], [t1 + 2 * DAY, 3]]), 1);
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
  assert.deepEqual(plan.lines.map((l) => [l.kind, l.teach.length, l.ways]), [
    ['new', 1, undefined],
    ['new', 1, undefined],
  ]);
  // Taught today: the pool's state carries a route move's teaching, counted on the move alone.
  const taught = history({ ...known(ix, [routeA, routeB]), [routeA]: [[start + HOUR, 0]], [routeB]: [[start + HOUR, 0]] });
  const all = withPoolStates(taught.states, ix.pools, taught.eventsOf, DEFAULT_PARAMS);
  assert.ok(all.get(POOL)!.taught !== undefined);
  assert.equal(todaysQueue(ix, all, DEFAULT_TRAIN, day).taughtToday, 2);
});

test('a way never trained is not walked in review; one half trained teaches its move never taught, the pool graded on what it asked', () => {
  // The QGD's own moves suspended: its drilled way is no way to walk.
  const ix = withPools(index(QGD, INDIAN), 2);
  const { eventsOf, states } = history({ ...known(ix, [routeA, routeB]), [routeB]: [[start - 10 * DAY, 3]] });
  for (const c of DRILLED) states.get(c)!.suspended = true;
  const all = withPoolStates(states, ix.pools, eventsOf, DEFAULT_PARAMS);
  // Route 2 (A) was never taught: the pool is due by B, and its walk goes by B (route 3), A waiting as new material.
  // Past the meeting it goes on along the QGD to its end, as a copy written out under B would (§5.291).
  const plan = planSession(ix, todaysQueue(ix, all, { ...DEFAULT_TRAIN, newPerDay: 0 }, day), all);
  assert.deepEqual(plan.lines.map((l) => [l.line.path.join(' '), l.ask, l.teach.length, l.ways]), [['d4 Nf6 c4 d5 Nc3 e6 Bg5 Be7 e3 O-O Nf3', [routeB], 0, [{ card: POOL, route: 3, routes: 3, cards: [routeB] }]]]);
  assert.equal(plan.lines[0]!.end, 11);
  // A route of two own moves, 2. c4 and 3. Nc3, only the first ever taught: the walk teaches the second.
  const ix1 = withPools(index(QGD, INDIAN1), 2);
  const own = ix1.pools!.pools.get(POOL)!.routes[0]!.cards;
  const h = history({ ...known(ix1, [...own]), [own[0]!]: [[start - 10 * DAY, 3]] });
  for (const c of DRILLED) h.states.get(c)!.suspended = true;
  const all1 = withPoolStates(h.states, ix1.pools, h.eventsOf, DEFAULT_PARAMS);
  const plan1 = planSession(ix1, todaysQueue(ix1, all1, { ...DEFAULT_TRAIN, newPerDay: 0 }, day), all1);
  assert.deepEqual(plan1.lines.map((l) => [l.ask, l.teach, l.ways]), [[[own[0]], [own[1]], [{ card: POOL, route: 2, routes: 2, cards: [own[0]] }]]]);
  // A session taken up again after half a way: the pool's review is what is left of it.
  const two = { lines: [{ kind: 'review' as const, line: plan.lines[0]!.line, end: 6, ask: [routeA, routeB], teach: [], ways: [{ card: POOL, route: 2, routes: 3, cards: [routeA, routeB] }] }] };
  assert.deepEqual(withoutAnswered(two, new Set([routeA])).lines[0]!.ways![0]!.cards, [routeB]);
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
  // The pool's first turn would be the drilled way: it has had one review, so the route comes next.
  const all = withPoolStates(states, ix.pools, (c) => (c === POOL ? history({ [POOL]: [[start - 30 * DAY, 3]] }).eventsOf(c) : eventsOf(c)), DEFAULT_PARAMS);
  all.get(POOL)!.card.due = start - DAY;
  const plan = planSession(ix, todaysQueue(ix, all, DEFAULT_TRAIN, day), all);
  assert.deepEqual(plan.lines[0]!.ways, [{ card: POOL, route: 2, routes: 2, cards: own }]);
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
