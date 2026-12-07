// Route pools (PLAN.md §5.260, the owner, 2026-12-07: "a "pool" of alternative ways to reach a
// variation end"): the short ways into a position the study drills elsewhere train as one card.
// - A route is the end of a line: from where it leaves every other line (the last position it shares
//   with another line of its chapter, or reaches by another move order anywhere in the repertoire) to
//   its last position, when that position is drilled elsewhere: another node of the same side's
//   repertoire reaches it and goes on (a "transposes to" note or none, by position key). Only a route
//   of at most `max` own moves pools (the setting `routePoolMoves`, 2 by default; 0 switches pools off);
//   a longer one stays a line of its own. Its own moves' cards must lie on routes only: a card some
//   other line plays too keeps its own schedule, and its route is no route.
// - A pool is keyed by the meeting position and the side (`q|<w|b>|<key>`), so routes from any chapter
//   or study meet in one pool; nested transpositions are pools at each meeting point (a route into a
//   line that is itself a route into a third position: two pools).
// - The pool is one card. Before its first review its state is its weakest route card's (taught and
//   never reviewed first, else the earliest due), so nothing learnt is lost; its first review folds
//   onto that state as it stood before it, and its own reviews on from there. Each review walks one
//   route, in turn (`turns`, the reviews not Again: a route missed is walked again next time).
import type { Color } from 'chessops/types';
import type { PositionKey } from '../chess/positionKey.ts';
import { poolCard, type CardId } from '../progress/cards.ts';
import type { FsrsParams } from '../progress/fsrs.ts';
import { foldCard, type CardState, type DeviceEvent } from '../progress/replay.ts';
import type { Line, Occurrence, RepertoireIndex } from '../repertoire/index.ts';

/** The most own moves a route may have to pool, unless the settings say otherwise. */
export const DEFAULT_ROUTE_MOVES = 2;

export interface Route {
  pool: CardId;
  line: Line;
  /** Where the route leaves the lines it shares moves with: the line's moves before this ply are theirs. */
  from: number;
  /** The route's own moves' cards, in order, each once. */
  cards: readonly CardId[];
  /** Its place among its pool's routes, from 1, in the index's order. */
  n: number;
}

export interface RoutePool {
  card: CardId;
  /** Where the routes meet the drilled line. */
  key: PositionKey;
  side: Color;
  routes: Route[];
}

export interface Pools {
  /** The most own moves a route has. */
  max: number;
  pools: Map<CardId, RoutePool>;
  routeOf: Map<Line, Route>;
  /** Each pooled card, with its pool's card. */
  pooled: Map<CardId, CardId>;
}

const nodeId = (sid: string, cid: string, path: readonly string[]) => `${sid}\t${cid}\t${path.join(' ')}`;
const occId = (o: Occurrence) => nodeId(o.sid, o.cid, o.path);
/** Whose move a card is: the side to move in its position (the key's second field). */
const sideOfCard = (card: CardId): Color => (card.split('|')[1]?.split(' ')[1] === 'b' ? 'black' : 'white');

function common(a: readonly string[], b: readonly string[] | undefined): number {
  if (!b) return 0;
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n++;
  return n;
}

/**
 * A line whose end is drilled elsewhere, with its own moves from where it leaves the others: a route
 * if it is short enough and its moves lie on routes only (`findPools`). `audit.ts pools` reads these
 * to say why such a line does not pool (PLAN.md §5.261).
 */
export interface RouteCandidate {
  line: Line;
  from: number;
  cards: CardId[];
  pool: CardId;
  key: PositionKey;
  side: Color;
  /** The route's own moves, as node ids. */
  moves: Set<string>;
}

/** The node id of an occurrence, as `RouteCandidate.moves` holds them. */
export const occurrenceId = (o: Occurrence): string => occId(o);

/**
 * Every line, paused ones too, whose last position another node of the same side's repertoire
 * reaches and goes on from (by position key), with where it leaves the lines it shares moves with.
 * Lines with no own move are left out.
 */
export function routeCandidates(index: RepertoireIndex): RouteCandidate[] {
  // Each node's position, and the nodes a move goes on from (they have children).
  const keyOf = new Map<string, PositionKey>();
  const inner = new Set<string>();
  for (const [key, occs] of index.reached) {
    for (const o of occs) {
      keyOf.set(occId(o), key);
      inner.add(nodeId(o.sid, o.cid, o.path.slice(0, -1)));
    }
  }
  const sideOf = new Map<string, Color>();
  for (const line of index.lines) if (line.cards.length && !sideOf.has(`${line.sid}\t${line.cid}`)) sideOf.set(`${line.sid}\t${line.cid}`, sideOfCard(line.cards[0]!));

  const candidates: RouteCandidate[] = [];
  index.lines.forEach((line, j) => {
    if (line.cards.length === 0) return;
    const path = line.path;
    const n = path.length;
    const key = keyOf.get(nodeId(line.sid, line.cid, path));
    if (key === undefined) return;
    const side = sideOfCard(line.cards[0]!);
    // Drilled elsewhere: another node of the same side reaches the line's end and goes on.
    const leaf = nodeId(line.sid, line.cid, path);
    const drilled = (index.reached.get(key) ?? []).some((o) => {
      const id = occId(o);
      if (id === leaf || !inner.has(id) || sideOf.get(`${o.sid}\t${o.cid}`) !== side) return false;
      // A position met earlier on the line itself (a repetition) is no meeting.
      return !(o.sid === line.sid && o.cid === line.cid && o.path.length < n && common(o.path, path) === o.path.length);
    });
    if (!drilled) return;
    // Lines come in tree order, so the lines next to it share the most moves with it.
    const before = index.lines[j - 1];
    const after = index.lines[j + 1];
    const shared = Math.max(before && before.sid === line.sid && before.cid === line.cid ? common(path, before.path) : 0, after && after.sid === line.sid && after.cid === line.cid ? common(path, after.path) : 0);
    // Then the last position before the end that another move order reaches.
    let from = shared;
    for (let i = n - 1; i > shared; i--) {
      const k = keyOf.get(nodeId(line.sid, line.cid, path.slice(0, i)));
      if (k !== undefined && (index.reached.get(k)?.length ?? 0) > 1) {
        from = i;
        break;
      }
    }
    const cards = [...new Set(line.cards.filter((_, i) => line.plies[i]! >= from))];
    const moves = new Set<string>();
    for (let i = from; i < n; i++) moves.add(nodeId(line.sid, line.cid, path.slice(0, i + 1)));
    candidates.push({ line, from, cards, pool: poolCard(side, key), key, side, moves });
  });
  return candidates;
}

/** The repertoire's route pools, with routes of at most `max` own moves; none when `max` is 0. */
export function findPools(index: RepertoireIndex, max: number): Pools {
  const out: Pools = { max, pools: new Map(), routeOf: new Map(), pooled: new Map() };
  if (!(max >= 1)) return out;
  let candidates = routeCandidates(index).filter((c) => !c.line.paused && c.cards.length > 0 && c.cards.length <= max);
  // A route's cards lie on routes only: one some other line plays keeps its own schedule. Dropping a
  // route can take a card it shared off the routes, so until nothing changes.
  for (;;) {
    const onRoutes = new Set<string>();
    for (const c of candidates) for (const m of c.moves) onRoutes.add(m);
    const kept = candidates.filter((c) => c.cards.every((card) => (index.cards.get(card) ?? []).every((o) => onRoutes.has(occId(o)))));
    if (kept.length === candidates.length) break;
    candidates = kept;
  }
  for (const c of candidates) {
    let pool = out.pools.get(c.pool);
    if (!pool) out.pools.set(c.pool, (pool = { card: c.pool, key: c.key, side: c.side, routes: [] }));
    const route: Route = { pool: c.pool, line: c.line, from: c.from, cards: c.cards, n: pool.routes.length + 1 };
    pool.routes.push(route);
    out.routeOf.set(c.line, route);
    for (const card of c.cards) out.pooled.set(card, c.pool);
  }
  return out;
}

/** The index with its route pools (`index.pools`), read by the queue, the planner, the list and the trainer. */
export function withPools(index: RepertoireIndex, max: number): RepertoireIndex {
  const pools = findPools(index, max);
  return pools.pools.size ? { ...index, pools } : index;
}

/**
 * The weakest of some card states: a move taught and never reviewed (its first review still to
 * come), else the one due first. Moves never taught, and suspended ones, aren't counted.
 */
function weakest(states: readonly CardState[]): CardState | undefined {
  let best: CardState | undefined;
  const rank = (s: CardState) => (s.card.due === undefined ? -Infinity : s.card.due);
  for (const s of states) {
    if (s.suspended || (s.card.due === undefined && s.taught === undefined)) continue;
    if (!best || rank(s) < rank(best)) best = s;
  }
  return best;
}

/**
 * Each pool's state, from its own events folded onto its seed: the weakest of its routes' cards as
 * they stood before the pool's first review (as they stand, before one). A pool none of whose moves
 * was ever taught or reviewed has no state (it is new).
 */
export function poolStates(pools: Pools | undefined, eventsOf: (card: string) => readonly DeviceEvent[], params: FsrsParams): Map<CardId, CardState> {
  const out = new Map<CardId, CardState>();
  if (!pools) return out;
  for (const pool of pools.pools.values()) {
    const own = eventsOf(pool.card);
    const first = own.find((e) => e.event?.k === 'review');
    const t0 = first?.t ?? Infinity;
    const cards = new Set(pool.routes.flatMap((r) => r.cards));
    const seed = weakest([...cards].map((card) => foldCard(eventsOf(card).filter((e) => e.t < t0), params)));
    if (!seed && !first) continue;
    const from: CardState | undefined = seed && { card: seed.card, suspended: false, reviews: seed.reviews, ...(seed.taught !== undefined ? { taught: seed.taught } : {}), ...(seed.firstReview !== undefined ? { firstReview: seed.firstReview } : {}), ...(seed.lastGrade !== undefined ? { lastGrade: seed.lastGrade } : {}) };
    const state = foldCard(own, params, from);
    // A pool is never suspended: its routes' moves are, one by one.
    state.suspended = false;
    state.turns = own.filter((e) => e.event?.k === 'review' && e.event.g > 1).length;
    out.set(pool.card, state);
  }
  return out;
}

/** The states with the pools' put in (a copy, unless there are none). */
export function withPoolStates(states: Map<string, CardState>, pools: Pools | undefined, eventsOf: (card: string) => readonly DeviceEvent[], params: FsrsParams): Map<string, CardState> {
  const put = poolStates(pools, eventsOf, params);
  if (put.size === 0) return states;
  const out = new Map(states);
  for (const [card, state] of put) out.set(card, state);
  return out;
}

/** The route a pool's next review walks: in turn, among its routes in `scope` (one study) when given. */
export function routeToWalk(pool: RoutePool, state: CardState | undefined, scope?: string): Route | undefined {
  const routes = scope === undefined ? pool.routes : pool.routes.filter((r) => r.line.sid === scope);
  if (routes.length === 0) return undefined;
  return routes[(state?.turns ?? 0) % routes.length];
}
