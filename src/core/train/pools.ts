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
// - The drilled way (§5.262, the owner, 2026-12-07): where exactly one node of the side reaches the
//   meeting position and goes on, its moves from where it leaves every other line (the last position
//   on its way that branches or that another move order reaches) to the meeting are a way too, at most
//   `DRILLED_FACTOR` times the setting's own moves, its moves pooled with the routes'. A review walk
//   through the meeting (anything below it) then goes by one way in turn (`walkVia`), by the games'
//   weights (`weights`, smooth weighted round robin over `turns`), and grades the pool once.
import type { Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { isNormal, type Color } from 'chessops/types';
import type { PositionKey } from '../chess/positionKey.ts';
import { standardUci } from '../chess/uci.ts';
import { parsePoolCard, poolCard, type CardId } from '../progress/cards.ts';
import type { FsrsParams } from '../progress/fsrs.ts';
import { foldCard, type CardState, type DeviceEvent } from '../progress/replay.ts';
import type { Line, Occurrence, RepertoireIndex, WalkPart } from '../repertoire/index.ts';

/** The most own moves a route may have to pool, unless the settings say otherwise. */
export const DEFAULT_ROUTE_MOVES = 2;
/** The drilled way's own moves may be this many times the setting's (§5.262): 4 at the default 2. */
export const DRILLED_FACTOR = 2;
/** The least share of a pool's walks a way gets when weighted by the games (§5.262): one in ten. */
export const MIN_WAY_SHARE = 0.1;

/** A way into a pool's meeting position: a short route (a line ending there) or the drilled way (§5.262). */
export interface Way {
  pool: CardId;
  kind: 'route' | 'drilled';
  sid: string;
  cid: string;
  /** The way's moves from its chapter's start to the meeting position. */
  path: readonly string[];
  /** Where the way leaves the lines it shares moves with: its moves before this ply are theirs. */
  from: number;
  /** The way's own moves' cards, in order, each once. */
  cards: readonly CardId[];
  /** Its place among its pool's ways, from 1: the drilled way first, then the routes in the index's order. */
  n: number;
  /** A route's own line. */
  line?: Line;
}

export interface Route extends Way {
  kind: 'route';
  line: Line;
}

export interface RoutePool {
  card: CardId;
  /** Where the routes meet the drilled line. */
  key: PositionKey;
  side: Color;
  routes: Route[];
  /** The drilled way (§5.262), when one node alone goes on from the meeting and its own moves pool. */
  drilled?: Way;
  /** Every way: the drilled one first, then the routes. */
  ways: Way[];
  /** Each way's share of the walks, by the games (§5.262, `withWayWeights`); equal when unset. */
  weights?: number[];
}

export interface Pools {
  /** The most own moves a route has. */
  max: number;
  pools: Map<CardId, RoutePool>;
  routeOf: Map<Line, Route>;
  /** Each pooled card, with its pool's card. */
  pooled: Map<CardId, CardId>;
  /** The drilled way's node at each meeting (`sid\tcid\tmoves`), with its pool's card (§5.262). */
  drilledAt: Map<string, CardId>;
}

const nodeId = (sid: string, cid: string, path: readonly string[]) => `${sid}\t${cid}\t${path.join(' ')}`;
/**
 * Each occurrence's node id, made once: the occurrences live as long as their chapter's index part,
 * which a load keeps while the chapter's text is unchanged, so a change elsewhere (a line paused)
 * joins no path again. Joined anew on every reading, they were most of what a phone allocated for
 * each change (2026-12-19: a page crashed out of memory while lines were paused one by one).
 */
const occIds = new WeakMap<Occurrence, string>();
function occId(o: Occurrence): string {
  let id = occIds.get(o);
  if (id === undefined) occIds.set(o, (id = nodeId(o.sid, o.cid, o.path)));
  return id;
}
/** The node an occurrence's move is played from: its id without the last move (SAN has no space or tab). */
const parentId = (o: Occurrence): string => {
  const id = occId(o);
  return id.slice(0, Math.max(id.lastIndexOf(' '), id.lastIndexOf('\t') + 1));
};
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

type Nodes = { keyOf: Map<string, PositionKey>; children: Map<string, Set<string>>; sideOf: Map<string, Color> };
/** Read once per index: the pools, the queue's index with them and the list's line ends all read it. */
const nodesCache = new WeakMap<RepertoireIndex['reached'], Nodes>();

/** Each node's position, the moves each node goes on with, and each chapter's side. */
function nodesOf(index: RepertoireIndex): Nodes {
  // By the reached map, which the index with marks or pools (`{ ...index }`) shares with the one read.
  const cached = nodesCache.get(index.reached);
  if (cached) return cached;
  const keyOf = new Map<string, PositionKey>();
  const children = new Map<string, Set<string>>();
  for (const [key, occs] of index.reached) {
    for (const o of occs) {
      keyOf.set(occId(o), key);
      const parent = parentId(o);
      let set = children.get(parent);
      if (!set) children.set(parent, (set = new Set()));
      set.add(o.san);
    }
  }
  const sideOf = new Map<string, Color>();
  for (const line of index.lines) if (line.cards.length && !sideOf.has(`${line.sid}\t${line.cid}`)) sideOf.set(`${line.sid}\t${line.cid}`, sideOfCard(line.cards[0]!));
  const nodes = { keyOf, children, sideOf };
  nodesCache.set(index.reached, nodes);
  return nodes;
}

/** Every node on a line that is not paused, by node id. */
function liveNodes(index: RepertoireIndex): Set<string> {
  const out = new Set<string>();
  for (const line of index.lines) {
    if (line.paused) continue;
    for (let i = line.path.length; i >= 1; i--) {
      const id = nodeId(line.sid, line.cid, line.path.slice(0, i));
      if (out.has(id)) break;
      out.add(id);
    }
  }
  return out;
}

/**
 * The nodes a reading counts: every node, or (`live`) only those on a line not paused. A move only
 * paused lines play blocks no route and no drilled way (the trial study's H1, 2026-12-16): it is
 * neither learnt nor reviewed, so it has no schedule of its own to keep.
 */
function counted(index: RepertoireIndex, live: boolean): (id: string) => boolean {
  if (!live) return () => true;
  const set = liveNodes(index);
  return (id) => set.has(id);
}

/**
 * Every line, paused ones too, whose last position another node of the same side's repertoire
 * reaches and goes on from (by position key), with where it leaves the lines it shares moves with.
 * Lines with no own move are left out. With `live` (as `findPools` reads them), a node only paused
 * lines pass through (a paused copy in another chapter) is no other move order: it does not shorten
 * a line's own moves. The lines it shares moves with, and whether its end is met, are read as ever.
 */
export function routeCandidates(index: RepertoireIndex, live = false): RouteCandidate[] {
  // Each node's position, and the nodes a move goes on from (they have children).
  const { keyOf, children, sideOf } = nodesOf(index);
  const inner = new Set(children.keys());
  const isCounted = counted(index, live);
  // How many nodes reach a position, the line's own one always counted (a paused line read live).
  const reachedBy = (key: PositionKey, own: string) => (index.reached.get(key) ?? []).filter((o) => occId(o) === own || isCounted(occId(o))).length;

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
      const id = nodeId(line.sid, line.cid, path.slice(0, i));
      const k = keyOf.get(id);
      if (k !== undefined && reachedBy(k, id) > 1) {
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

/** How a line ends (§5.264): in a position of its own, or transposing into one another line drills. */
export interface LineEnd {
  /** The position at the line's end. */
  key: PositionKey;
  /** Another node of the same side's repertoire reaches the end and goes on: a transposition. */
  transposes: boolean;
}

const endsCache = new WeakMap<RepertoireIndex, Map<Line, LineEnd>>();

/**
 * Each line's end (PLAN.md §5.264): its position, and whether it transposes (`routeCandidates`'
 * reading, paused lines too, routes pooled or not). Kept per index, as the list reads it each render.
 */
export function lineEnds(index: RepertoireIndex): Map<Line, LineEnd> {
  const cached = endsCache.get(index);
  if (cached) return cached;
  const { keyOf } = nodesOf(index);
  const transposing = new Set(routeCandidates(index).map((c) => c.line));
  const out = new Map<Line, LineEnd>();
  for (const line of index.lines) {
    const key = keyOf.get(nodeId(line.sid, line.cid, line.path));
    if (key !== undefined) out.set(line, { key, transposes: transposing.has(line) });
  }
  endsCache.set(index, out);
  return out;
}

/**
 * A pool's drilled way (§5.262): the one node of the side that reaches the meeting position and goes
 * on, its moves from the last position on its way that branches or that another move order reaches.
 * None when no node or several go on (a copy, §5.261), when it has no own move or more than `limit`,
 * when one of its moves is played anywhere else, or when every line through it is paused.
 */
function drilledWay(index: RepertoireIndex, nodes: Nodes, isCounted: (id: string) => boolean, pool: RoutePool, limit: number, pooled: ReadonlyMap<CardId, CardId>): Way | undefined {
  const { keyOf, children, sideOf } = nodes;
  const goers = (index.reached.get(pool.key) ?? []).filter((o) => isCounted(occId(o)) && [...(children.get(occId(o)) ?? [])].some((san) => isCounted(nodeId(o.sid, o.cid, [...o.path, san]))) && sideOf.get(`${o.sid}\t${o.cid}`) === pool.side);
  if (goers.length !== 1) return undefined;
  const o = goers[0]!;
  const path = o.path;
  const n = path.length;
  let from = 0;
  for (let i = n - 1; i >= 1; i--) {
    const id = nodeId(o.sid, o.cid, path.slice(0, i));
    const key = keyOf.get(id);
    const branches = [...(children.get(id) ?? [])].filter((san) => isCounted(nodeId(o.sid, o.cid, [...path.slice(0, i), san]))).length;
    if (branches > 1 || (key !== undefined && (index.reached.get(key) ?? []).filter((x) => isCounted(occId(x))).length > 1)) {
      from = i;
      break;
    }
  }
  const through = index.lines.filter((l) => l.sid === o.sid && l.cid === o.cid && l.path.length > n && common(l.path, path) === n);
  const first = through[0];
  if (!first || through.every((l) => l.paused)) return undefined;
  const cards = [...new Set(first.cards.filter((_, i) => first.plies[i]! >= from && first.plies[i]! < n))];
  if (cards.length === 0 || cards.length > limit) return undefined;
  const segment = new Set<string>();
  for (let i = from; i < n; i++) segment.add(nodeId(o.sid, o.cid, path.slice(0, i + 1)));
  if (!cards.every((c) => !pooled.has(c) && (index.cards.get(c) ?? []).every((x) => segment.has(occId(x)) || !isCounted(occId(x))))) return undefined;
  return { pool: pool.card, kind: 'drilled', sid: o.sid, cid: o.cid, path, from, cards, n: 1 };
}

/**
 * The repertoire's route pools, with routes of at most `max` own moves; none when `max` is 0. Paused
 * lines block no route (the owner's trial study, 2026-12-16): a move only paused lines play is no
 * other line's card, and a node only paused lines pass through is no other move order and no second
 * drilled way (`routeCandidates`' `live`). A paused line is still no route itself.
 */
export function findPools(index: RepertoireIndex, max: number): Pools {
  const out: Pools = { max, pools: new Map(), routeOf: new Map(), pooled: new Map(), drilledAt: new Map() };
  if (!(max >= 1)) return out;
  const isCounted = counted(index, true);
  let candidates = routeCandidates(index, true).filter((c) => !c.line.paused && c.cards.length > 0 && c.cards.length <= max);
  // A route's cards lie on routes only: one some other line plays keeps its own schedule. Dropping a
  // route can take a card it shared off the routes, so until nothing changes.
  for (;;) {
    const onRoutes = new Set<string>();
    for (const c of candidates) for (const m of c.moves) onRoutes.add(m);
    const kept = candidates.filter((c) => c.cards.every((card) => (index.cards.get(card) ?? []).every((o) => onRoutes.has(occId(o)) || !isCounted(occId(o)))));
    if (kept.length === candidates.length) break;
    candidates = kept;
  }
  for (const c of candidates) {
    let pool = out.pools.get(c.pool);
    if (!pool) out.pools.set(c.pool, (pool = { card: c.pool, key: c.key, side: c.side, routes: [], ways: [] }));
    const route: Route = { pool: c.pool, kind: 'route', sid: c.line.sid, cid: c.line.cid, path: c.line.path, line: c.line, from: c.from, cards: c.cards, n: pool.routes.length + 1 };
    pool.routes.push(route);
    out.routeOf.set(c.line, route);
    for (const card of c.cards) out.pooled.set(card, c.pool);
  }
  // The drilled way into each meeting (§5.262), its moves pooled with the routes'.
  const nodes = nodesOf(index);
  for (const pool of out.pools.values()) {
    const drilled = drilledWay(index, nodes, isCounted, pool, max * DRILLED_FACTOR, out.pooled);
    if (drilled) {
      pool.drilled = drilled;
      out.drilledAt.set(nodeId(drilled.sid, drilled.cid, drilled.path), pool.card);
      for (const card of drilled.cards) out.pooled.set(card, pool.card);
    }
    pool.ways = drilled ? [drilled, ...pool.routes] : [...pool.routes];
    pool.ways.forEach((w, i) => (w.n = i + 1));
  }
  return out;
}

/** A way's identity: its chapter and its moves to the meeting (the weights' cache keys, §5.262). */
export const wayId = (way: Way): string => nodeId(way.sid, way.cid, way.path);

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
    const cards = new Set(pool.ways.flatMap((r) => r.cards));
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

/** A pool's ways in `scope` (one study) when given, in their order: the numbers "route n of N" count. */
export function waysIn(pool: RoutePool, scope?: string): Way[] {
  return scope === undefined ? pool.ways : pool.ways.filter((w) => w.sid === scope);
}

/**
 * Which ways a walk may take: in `scope`, and those `usable` says (when none is, every way in scope);
 * of those, the ones `prefer` says where it says any (§5.291: on the branches active today).
 */
export interface WayChoice {
  scope?: string;
  usable?: (way: Way) => boolean;
  prefer?: (way: Way) => boolean;
}

/**
 * The ways a walk may take (§5.262): in scope, a route's line not paused, and, of those, the ones
 * the owner trained (some own move taught or reviewed, not suspended); a way never trained comes in
 * as new material, never on a review's walk. When none is trained, all of them.
 */
export function eligibleWays(pool: RoutePool, choice: WayChoice = {}): Way[] {
  const ways = waysIn(pool, choice.scope).filter((w) => !w.line?.paused);
  const usable = choice.usable ? ways.filter(choice.usable) : ways;
  const some = usable.length ? usable : ways;
  const preferred = choice.prefer ? some.filter(choice.prefer) : some;
  return preferred.length ? preferred : some;
}

/** Whether a way was trained, by its own moves' states: one taught or reviewed and not suspended. */
export const trainedWay =
  (states: ReadonlyMap<string, CardState>) =>
  (way: Way): boolean =>
    way.cards.some((c) => {
      const s = states.get(c);
      return !!s && !s.suspended && (s.card.due !== undefined || s.taught !== undefined);
    });

/**
 * The `t`-th turn of a smooth weighted round robin: each turn every way gains its weight and the one
 * holding the most goes, paying the total back; ties to the first. A way weighted twice another goes
 * twice as often, evenly spread ([2, 1]: 0, 1, 0, 0, 1, 0, …).
 */
export function weightedTurn(weights: readonly number[], t: number): number {
  const total = weights.reduce((a, b) => a + b, 0);
  const current = weights.map(() => 0);
  let pick = 0;
  for (let k = 0; k <= Math.max(0, Math.floor(t)); k++) {
    pick = 0;
    for (let i = 0; i < weights.length; i++) {
      current[i]! += weights[i]!;
      if (current[i]! > current[pick]!) pick = i;
    }
    current[pick]! -= total;
  }
  return pick;
}

/**
 * The way a pool's `t`-th walk takes, among its eligible ways, by their weights (equal when unset).
 * `t` is the pool's reviews not Again (`turns`) plus the walks through it earlier in the session: a
 * way missed is walked again at the next session's first walk through the pool.
 */
export function wayAt(pool: RoutePool, t: number, choice: WayChoice = {}): Way | undefined {
  const ways = eligibleWays(pool, choice);
  if (ways.length === 0) return undefined;
  const weights = ways.map((w) => pool.weights?.[w.n - 1] ?? 1);
  return ways[weightedTurn(weights, t)];
}

/** The way a pool's next review walks: in turn, among its ways in `scope` (one study) when given. */
export function routeToWalk(pool: RoutePool, state: CardState | undefined, scope?: string, usable?: (way: Way) => boolean): Way | undefined {
  return wayAt(pool, state?.turns ?? 0, { ...(scope !== undefined ? { scope } : {}), ...(usable ? { usable } : {}) });
}

/**
 * The line a pool's own review walks by `way`: the route's own line (the walk goes on past the meeting,
 * §5.291), or a line through the drilled way in scope, walked on below the meeting: of the lines `ok`
 * takes (default: every line), the first `prefer` picks (a line with a move due below: the pool is
 * graded on its walk), else the first; else the first active line.
 */
export function homeLine(index: RepertoireIndex, way: Way, scope?: string, ok: (line: Line) => boolean = () => true, prefer: (line: Line) => boolean = () => false): Line | undefined {
  if (way.line) return way.line.paused ? undefined : way.line;
  const n = way.path.length;
  const through = index.lines.filter((l) => !l.paused && (scope === undefined || l.sid === scope) && l.sid === way.sid && l.cid === way.cid && l.path.length > n && common(l.path, way.path) === n);
  const fine = through.filter(ok);
  return fine.find(prefer) ?? fine[0] ?? through[0];
}

/**
 * Where a walk goes on past a transposition (the owner, 2026-12-17, §5.291: "some lines end where they
 * should continue in a transposition ... make both structures lead to the same reviewing result"): a
 * line whose last position another node of the same side's repertoire reaches and goes on from (a
 * "transposes to" note, a pool's route, or none) is walked on from there, as a copy of the drilled
 * line written out under it would be. The node: one in the line's chapter first, then its study, then
 * any, in the index's order; below it, of the lines not paused that `ok` takes (`at`: the node's moves),
 * the first `prefer` picks (one holding a move due), else the first. None where no node goes on, where
 * the position is met earlier on the line itself, or where it is one of `seen` (a walk goes through a
 * position once).
 */
export function goOnFrom(index: RepertoireIndex, line: Line, ok: (l: Line, at: number) => boolean = () => true, prefer: (l: Line, at: number) => boolean = () => false, seen: Set<PositionKey> = new Set()): { line: Line; at: number } | undefined {
  const end = lineEnds(index).get(line);
  if (!end?.transposes || seen.has(end.key) || line.cards.length === 0) return undefined;
  seen.add(end.key);
  const side = sideOfCard(line.cards[0]!);
  for (const o of noteHomes(index, line)) {
    const at = o.path.length;
    const below = linesBelow(index, o).filter((l) => !l.paused && l.cards.length > 0 && sideOfCard(l.cards[0]!) === side && ok(l, at));
    const pick = below.find((l) => prefer(l, at)) ?? below[0];
    if (pick) return { line: pick, at };
  }
  return undefined;
}

/**
 * Where a line's end goes on, read as the app reads a "transposes to" note (§5.291): the other nodes
 * that reach its last position, by position key, one in the line's chapter first, then its study, then
 * any, in the index's order; none on the line's own way there. A node with no line of the side below
 * it is passed over by the readers. None when the line does not transpose (`lineEnds`).
 */
export function noteHomes(index: RepertoireIndex, line: Line): Occurrence[] {
  const end = lineEnds(index).get(line);
  if (!end?.transposes) return [];
  const n = line.path.length;
  const rank = (o: Occurrence) => (o.sid === line.sid ? (o.cid === line.cid ? 0 : 1) : 2);
  return (index.reached.get(end.key) ?? [])
    .filter((o) => !(o.sid === line.sid && o.cid === line.cid && o.path.length <= n && common(o.path, line.path) === o.path.length))
    .map((o, i) => ({ o, i }))
    .sort((a, b) => rank(a.o) - rank(b.o) || a.i - b.i)
    .map(({ o }) => o);
}

const byChapterCache = new WeakMap<readonly Line[], Map<string, Line[]>>();
/** The index's lines below a node (the node's moves, then more), paused ones too, in the index's order. */
export function linesBelow(index: RepertoireIndex, o: { sid: string; cid: string; path: readonly string[] }): Line[] {
  let byChapter = byChapterCache.get(index.lines);
  if (!byChapter) {
    byChapter = new Map();
    for (const l of index.lines) {
      const k = `${l.sid}\t${l.cid}`;
      let list = byChapter.get(k);
      if (!list) byChapter.set(k, (list = []));
      list.push(l);
    }
    byChapterCache.set(index.lines, byChapter);
  }
  const at = o.path.length;
  return (byChapter.get(`${o.sid}\t${o.cid}`) ?? []).filter((l) => l.path.length > at && common(l.path, o.path) === at);
}

/** The position a node of the index reaches (its moves from the chapter's start); none for a node the index lacks. */
export function nodeKey(index: RepertoireIndex, sid: string, cid: string, path: readonly string[]): PositionKey | undefined {
  return nodesOf(index).keyOf.get(nodeId(sid, cid, path));
}

/** Whose move a card is (the side to move in its position). */
export const cardSide = (card: CardId): Color => sideOfCard(card);

/**
 * A walk joined to `next` from its ply `at` (§5.291): the walk's moves, then `next`'s from the same
 * position on, as a walk by another way is (`via`: the line of the study it stands for stays the
 * walk's, each stretch in its own chapter).
 */
export function joinWalk(walk: Line, next: Line, at: number): Line {
  const from = walk.path.length;
  const cards = [...walk.cards];
  const plies = [...walk.plies];
  next.cards.forEach((c, i) => {
    const p = next.plies[i]!;
    if (p >= at) {
      cards.push(c);
      plies.push(from + p - at);
    }
  });
  const parts = walk.via?.parts ?? [{ line: walk, from: 0, at: 0 }];
  return { sid: walk.sid, cid: walk.cid, known: walk.known, path: [...walk.path, ...next.path.slice(at)], cards, plies, via: { line: studyLine(walk), parts: [...parts, { line: next, from, at }] } };
}

/** The line of the study under a walk's last moves (§5.262, §5.291): the last stretch's line. */
export const lastLine = (walk: Line): Line => walk.via?.parts.at(-1)?.line ?? walk;

/**
 * Each way's share of the walks from its reach in the games (§5.262): reach over the pool's total,
 * none under `MIN_WAY_SHARE`. Undefined (equal shares) when a way has no data or none was played.
 */
export function wayWeights(reach: readonly (number | undefined)[]): number[] | undefined {
  if (reach.length < 2 || reach.some((r) => r === undefined || !(r >= 0))) return undefined;
  const total = (reach as number[]).reduce((a, b) => a + b, 0);
  if (!(total > 0)) return undefined;
  const floor = Math.min(MIN_WAY_SHARE, 1 / reach.length);
  const shares = (reach as number[]).map((r) => Math.max(floor, r / total));
  const sum = shares.reduce((a, b) => a + b, 0);
  return shares.map((s) => s / sum);
}

/** The index with each pool's weights (`weightsOf`, by pool), a copy; pools without keep equal shares. */
export function withWayWeights(index: RepertoireIndex, weightsOf: (pool: RoutePool) => readonly number[] | undefined): RepertoireIndex {
  const pools = index.pools;
  if (!pools) return index;
  const copy = new Map<CardId, RoutePool>();
  let any = false;
  for (const [card, pool] of pools.pools) {
    const w = weightsOf(pool);
    if (w && w.length === pool.ways.length) {
      copy.set(card, { ...pool, weights: [...w] });
      any = true;
    } else copy.set(card, pool);
  }
  return any ? { ...index, pools: { ...pools, pools: copy } } : index;
}

/**
 * The opponent's moves along a way from its chapter's start to the meeting (§5.262), each with the
 * position before it as a FEN: their shares in the games, multiplied, are the way's reach.
 */
export function wayMoves(start: Position, way: Way): { fen: string; uci: string; san: string }[] {
  const pos = start.clone();
  const side = parsePoolCard(way.pool)?.side;
  const out: { fen: string; uci: string; san: string }[] = [];
  for (const san of way.path) {
    const move = parseSan(pos, san);
    if (!move || !isNormal(move)) return out;
    if (pos.turn !== side) out.push({ fen: makeFen(pos.toSetup()), uci: standardUci(pos, move), san });
    pos.play(move);
  }
  return out;
}

/** The explorer's games at a position, each move's share of them; undefined when it has no answer. */
export type GamesAt = (fen: string) => Promise<{ total: number; moves: readonly { uci: string; san: string; share: number }[] } | undefined>;

const bareSan = (san: string) => san.replace(/[+#!?]/g, '');

/**
 * Each way's reach in the games (§5.262): the product of the opponent's moves' shares from its
 * chapter's start to the meeting, so a way played twice as often reaches twice as far; 0 where a
 * position had no games or the move none, undefined where the explorer had no answer or the
 * chapter no start. An explorer that fails (offline, refused) throws, and nothing is read.
 */
export async function poolReach(pool: RoutePool, startOf: (way: Way) => Position | undefined, games: GamesAt): Promise<(number | undefined)[]> {
  const out: (number | undefined)[] = [];
  for (const way of pool.ways) {
    const start = startOf(way);
    if (!start) {
      out.push(undefined);
      continue;
    }
    let reach: number | undefined = 1;
    for (const m of wayMoves(start, way)) {
      const g = await games(m.fen);
      if (!g) {
        reach = undefined;
        break;
      }
      const share = g.total > 0 ? (g.moves.find((x) => x.uci === m.uci || bareSan(x.san) === bareSan(m.san))?.share ?? 0) : 0;
      reach *= share;
      if (reach === 0) break;
    }
    out.push(reach);
  }
  return out;
}

/**
 * A review's walk of `line` up to `end` by one way into each meeting position it passes (§5.262):
 * from the deepest meeting back, `choose` names the pool's way; by the drilled way the line's own
 * moves stand, by a route its moves up to the meeting take the place of the line's. The walk's own
 * line is `line` itself when every way chosen is the drilled one, else a line of its own (`via`:
 * the line it stands for, and where each stretch is in the study), its `end` moved with it.
 */
export function walkVia(pools: Pools, line: Line, end: number, choose: (pool: RoutePool) => Way | undefined): { line: Line; end: number; ways: { pool: RoutePool; way: Way }[] } {
  const ways: { pool: RoutePool; way: Way }[] = [];
  const seen = new Set<CardId>();
  type Stretch = { line: Line; start: number; stop: number };
  const stretches = (l: Line, upTo: number): Stretch[] => {
    for (let m = upTo; m >= 1; m--) {
      const card = pools.drilledAt.get(nodeId(l.sid, l.cid, l.path.slice(0, m)));
      const pool = card === undefined || seen.has(card) ? undefined : pools.pools.get(card);
      if (!pool?.drilled) continue;
      seen.add(pool.card);
      const way = choose(pool) ?? pool.drilled;
      ways.push({ pool, way });
      if (way.kind === 'drilled' || !way.line) return [...stretches(l, pool.drilled.from), { line: l, start: pool.drilled.from, stop: upTo }];
      return [...stretches(way.line, way.line.path.length), { line: l, start: m, stop: upTo }];
    }
    return [{ line: l, start: 0, stop: upTo }];
  };
  const merged: Stretch[] = [];
  for (const s of [...stretches(line, end), { line, start: end, stop: line.path.length }]) {
    const last = merged.at(-1);
    if (last && last.line === s.line && last.stop === s.start) last.stop = s.stop;
    else if (s.stop > s.start || merged.length === 0) merged.push({ ...s });
  }
  if (merged.length === 1) return { line, end, ways };
  const path: string[] = [];
  const cards: CardId[] = [];
  const plies: number[] = [];
  const parts: WalkPart[] = [];
  let walkEnd = end;
  for (const s of merged) {
    const from = path.length;
    parts.push({ line: s.line, from, at: s.start });
    path.push(...s.line.path.slice(s.start, s.stop));
    s.line.cards.forEach((c, i) => {
      const p = s.line.plies[i]!;
      if (p >= s.start && p < s.stop) {
        cards.push(c);
        plies.push(from + p - s.start);
      }
    });
    if (s.line === line && s.start <= end && end <= s.stop) walkEnd = from + end - s.start;
  }
  const first = merged[0]!.line;
  const walk: Line = { sid: first.sid, cid: first.cid, known: line.known, path, cards, plies, via: { line, parts } };
  return { line: walk, end: walkEnd, ways };
}

/** The line of the study and its ply for a walk's first `n` moves (§5.262): the line itself without `via`. */
export function walkPlace(line: Line, n: number): { line: Line; n: number } {
  const parts = line.via?.parts;
  if (!parts?.length) return { line, n };
  let k = parts.length - 1;
  while (k > 0 && parts[k]!.from > n) k--;
  const part = parts[k]!;
  return { line: part.line, n: part.at + n - part.from };
}

/** The line of the study a walk stands for (§5.262). */
export const studyLine = (line: Line): Line => line.via?.line ?? line;
