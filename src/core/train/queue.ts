// The daily queue (PLAN.md §5.3): what today's training holds.
// - Due: cards reviewed before whose due time falls before the day's end, and cards taught but
//   not yet reviewed whose learning step (§5.2) has passed. The earliest first.
// - New lines: lines of chapters not marked known that still hold a card never taught or
//   reviewed, in the index's order, taken whole while the day's limit of new moves has room.
//   The limit counts the cards taught in the day, from every device's log.
// - Known lines: lines of chapters marked known with a card never reviewed. Those cards skip
//   teaching and the limit; their first answer is an ordinary review.
// - Route pools (§5.260, `index.pools`): a pooled move is never due on its own; its pool is due as a
//   card is, by the pool's state. A new line that is a route brings its pool's other routes with
//   new moves along at once, walked one after another: the routes don't take the day's new lines
//   one by one (their moves are still taught, and counted, as new moves).
// - Alternative lines (§5.283, ../repertoire/choices.ts): where a chapter's tree branches on a move of
//   ours, one branch is active and the others' due moves are held, left out of `due` and `later`
//   (counted in `heldByChoice`) until the user chooses that branch. A branch walked today stays the
//   active one for the rest of the day (§5.291); else the main move's, once learned (§5.293: the
//   alternatives are never proposed); `off` tells the planner which lines leave the active branches.
//   A route pool every way into which runs through such a branch is held too, and a line the session
//   never walks (paused, another study's, not one of `lines`) keeps no move due (§5.335).
// Core has no clock: the app passes in the day's bounds (the device's local midnights) and now.
import type { CardId } from '../progress/cards.ts';
import { retrievability } from '../progress/fsrs.ts';
import type { CardState } from '../progress/replay.ts';
import { activeBranches, offBranches, optionalLines } from '../repertoire/choices.ts';
import type { Line, RepertoireIndex } from '../repertoire/index.ts';
import { heldCards } from './paused.ts';
import { eligibleWays, linesBelow, trainedWay, type RoutePool } from './pools.ts';
import type { TrainSettings } from './settings.ts';

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

/** Today, by the device's calendar, in ms since the epoch: [start, end), and the time now. */
export interface Day {
  start: number;
  end: number;
  now: number;
}

/**
 * Where a card stands:
 * - `fresh`: never taught, never reviewed (or forgotten since);
 * - `learning`: taught, waiting for its first review;
 * - `review`: reviewed at least once, with a due time.
 */
export type CardStatus = 'fresh' | 'learning' | 'review';

export function statusOf(state: CardState | undefined): CardStatus {
  if (state?.card.due !== undefined) return 'review';
  return state?.taught !== undefined ? 'learning' : 'fresh';
}

/** When a card is due: its FSRS due time, or the end of its learning step; undefined if fresh. */
export function dueAt(state: CardState | undefined, settings: TrainSettings): number | undefined {
  if (state?.card.due !== undefined) return state.card.due;
  return state?.taught !== undefined ? state.taught + settings.learnStepHours * HOUR_MS : undefined;
}

export interface DueCard {
  card: CardId;
  due: number;
  /** Taught and not yet reviewed: this is its first review. */
  learning: boolean;
  /**
   * Its predicted recall now (FSRS retrievability, 0–1); 0 for a card in learning, which has no
   * stability yet and is the likeliest to be forgotten. The planner orders chapters by it (§5.115).
   */
  recall: number;
}

/** A due card's predicted recall at `now`: see `DueCard.recall`. */
export function recallAt(state: CardState, now: number): number {
  const { stability, lastReview, due } = state.card;
  if (due === undefined || lastReview === undefined || !(stability > 0)) return 0;
  return retrievability(Math.max(0, (now - lastReview) / DAY_MS), stability);
}

export interface DailyQueue {
  /** The study the queue is for, or undefined for the whole repertoire. */
  scope?: string;
  /** Cards to review now, the earliest due first. */
  due: DueCard[];
  /** Cards whose learning step ends later today: they join `due` then. */
  later: DueCard[];
  /** Cards taught today on any device, in or out of scope: the daily limit counts these. */
  taughtToday: number;
  /** New moves the limit still allows today (never below 0). */
  room: number;
  /** Today's new lines, in the index's order. */
  newLines: Line[];
  /** The cards those lines teach, each once, in order of first appearance. */
  newCards: CardId[];
  /** Lines of known chapters that hold a card never reviewed, in the index's order. */
  knownLines: Line[];
  /** The known pool's cards never reviewed, each once. */
  knownCards: CardId[];
  /** Cards with events whose move is no longer in the repertoire: left out, and counted. */
  orphaned: CardId[];
  /** Paused lines in scope (§5.70): their moves, unless on an active line too, are left out. */
  pausedLines: number;
  /** Due moves held because their choice is reviewed through another branch (§5.283), the earliest first. */
  heldByChoice: CardId[];
  /** The branch active at each choice today (its move's SAN, by the choice's id): the planner walks these (§5.291). */
  activeByChoice?: Map<string, string>;
  /**
   * The lines through a branch not active today, with the ply of its move (`offBranches`), read from the
   * whole repertoire: a checklist line's lines may hold an alternative and not its main move (§5.335).
   */
  off?: ReadonlyMap<Line, number>;
}

export interface QueueOptions {
  /** One study's sid, or undefined for the whole repertoire. */
  scope?: string;
  /** The only lines the session walks (a checklist line's): a move due on another line alone is not due here through an alternative (§5.335). */
  lines?: ReadonlySet<Line>;
}

/**
 * A card met on a known chapter's line is known wherever else it is met: its move was learned
 * before, so it is never taught first and never uses the limit.
 */
export function knownCardsOf(index: RepertoireIndex): Set<CardId> {
  const known = new Set<CardId>();
  for (const line of index.lines) if (line.known) for (const card of line.cards) known.add(card);
  return known;
}

export function todaysQueue(index: RepertoireIndex, states: ReadonlyMap<string, CardState>, settings: TrainSettings, day: Day, options: QueueOptions = {}): DailyQueue {
  const { scope } = options;
  const inScope = (card: CardId) => scope === undefined || (index.cards.get(card) ?? []).some((o) => o.sid === scope);
  const fresh = (card: CardId) => {
    const state = states.get(card);
    return statusOf(state) === 'fresh' && !state?.suspended;
  };

  // A card every line of which is paused is neither due nor new (§5.70).
  const held = heldCards(index);
  const pools = index.pools;
  const due: DueCard[] = [];
  const later: DueCard[] = [];
  const scheduled: { card: CardId; inScope: boolean }[] = [];
  for (const card of index.cards.keys()) if (!held.has(card) && !pools?.pooled.has(card)) scheduled.push({ card, inScope: inScope(card) });
  if (pools) for (const pool of pools.pools.values()) scheduled.push({ card: pool.card, inScope: scope === undefined || pool.routes.some((r) => r.line.sid === scope) });
  for (const { card, inScope: here } of scheduled) {
    const state = states.get(card);
    if (!state || state.suspended || !here) continue;
    const at = dueAt(state, settings);
    if (at === undefined) continue;
    const learning = statusOf(state) === 'learning';
    // A reviewed card is due for the whole of its due day; a learning step ends at its time.
    if (learning ? at <= day.now : at < day.end) due.push({ card, due: at, learning, recall: recallAt(state, day.now) });
    else if (learning && at < day.end) later.push({ card, due: at, learning, recall: 0 });
  }
  // A choice is one review item (§5.283): the moves of its branches not active are held, whenever
  // due. A move whose learning step ends later today counts as due for which branch is active.
  const dueBy = new Map<CardId, number>();
  for (const d of [...due, ...later]) dueBy.set(d.card, d.due);
  const answeredToday = (card: CardId) => {
    const state = states.get(card);
    const at = Math.max(state?.card.lastReview ?? -Infinity, state?.taught ?? -Infinity);
    return at >= day.start && at < day.end;
  };
  const walks = (line: Line) => (scope === undefined || line.sid === scope) && (options.lines?.has(line) ?? true);
  const { held: byChoice, active: activeByChoice } = activeBranches(index, dueBy, (card) => statusOf(states.get(card)) !== 'fresh', answeredToday, (card) => states.get(card)?.suspended === true, walks);
  const off = offBranches(index, activeByChoice);
  // A pool is no line's own card: held where each way its review could take runs through a branch not active (§5.335).
  const poolHeld = (pool: RoutePool) => {
    const ways = eligibleWays(pool, { ...(scope !== undefined ? { scope } : {}), usable: trainedWay(states) });
    const through = ways.flatMap((way) => (way.line ? [way.line] : linesBelow(index, way)).filter((l) => !l.paused && walks(l)).map((l) => (off.get(l) ?? Infinity) < way.path.length));
    return through.length > 0 && through.every(Boolean);
  };
  if (off.size)
    for (const card of dueBy.keys()) {
      const pool = pools?.pools.get(card);
      if (pool && poolHeld(pool)) byChoice.add(card);
    }
  const heldByChoice = due.filter((d) => byChoice.has(d.card)).sort((a, b) => a.due - b.due).map((d) => d.card);
  for (const list of [due, later]) for (let i = list.length - 1; i >= 0; i--) if (byChoice.has(list[i]!.card)) list.splice(i, 1);
  const byDue = (a: DueCard, b: DueCard) => a.due - b.due || (a.card < b.card ? -1 : a.card > b.card ? 1 : 0);
  due.sort(byDue);
  later.sort(byDue);

  let taughtToday = 0;
  // A pool's state carries its route move's teaching (§5.260): counted on the move alone.
  for (const [card, state] of states) if (state.taught !== undefined && state.taught >= day.start && state.taught < day.end && !card.startsWith('q|')) taughtToday++;
  const room = Math.max(0, settings.newPerDay - taughtToday);

  const known = knownCardsOf(index);
  const lines = index.lines.filter((l) => scope === undefined || l.sid === scope);
  // An alternative never chosen is not new material: learned when the user chooses it (§5.283).
  const optional = optionalLines(index, (card) => statusOf(states.get(card)) !== 'fresh', (card) => states.get(card)?.suspended === true);

  const newLines: Line[] = [];
  const newCards: CardId[] = [];
  const taken = new Set<CardId>();
  const take = (line: Line): boolean => {
    if (line.known || line.paused || optional.has(line) || (scope !== undefined && line.sid !== scope)) return false;
    const brings = [...new Set(line.cards)].filter((c) => !known.has(c) && !taken.has(c) && fresh(c));
    if (brings.length === 0) return false;
    newLines.push(line);
    for (const c of brings) {
      taken.add(c);
      newCards.push(c);
    }
    return true;
  };
  for (const line of lines) {
    if (newCards.length >= room) break;
    // Taken whole, even past the limit: the day's new material is whole lines.
    if (!take(line)) continue;
    // A route's pool comes in at once: its other routes with new moves, one after another.
    const route = pools?.routeOf.get(line);
    if (route) for (const other of pools!.pools.get(route.pool)!.routes) if (other !== route) take(other.line);
  }

  const knownLines: Line[] = [];
  const knownCards: CardId[] = [];
  const pooled = new Set<CardId>();
  for (const line of lines) {
    if (!line.known || line.paused || optional.has(line)) continue;
    const brings = [...new Set(line.cards)].filter((c) => !pooled.has(c) && fresh(c));
    if (brings.length === 0) continue;
    knownLines.push(line);
    for (const c of brings) {
      pooled.add(c);
      knownCards.push(c);
    }
  }

  const orphaned: CardId[] = [];
  // Reviewed or taught: a move only ever saved as an alternative (§5.18) was never trained.
  for (const [card, s] of states) if (card.startsWith('r|') && !index.cards.has(card as CardId) && (s.reviews > 0 || s.taught !== undefined)) orphaned.push(card as CardId);
  orphaned.sort();

  const pausedLines = lines.filter((l) => l.paused).length;
  const queue: DailyQueue = { due, later, taughtToday, room, newLines, newCards, knownLines, knownCards, orphaned, pausedLines, heldByChoice };
  if (activeByChoice.size) queue.activeByChoice = activeByChoice;
  if (off.size) queue.off = off;
  if (scope !== undefined) queue.scope = scope;
  return queue;
}
