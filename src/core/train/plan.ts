// The line planner (PLAN.md §5.4): which lines today's session walks, and what each one asks.
// - Review lines first, chapter by chapter: the chapter whose weakest due card has the lowest
//   predicted recall first (§5.115: if the session stops early, what is left is what is safest to
//   leave), ties in the index's order. Within a chapter, going through its lines in the index's
//   order, each line that holds a due card not yet covered is taken, and walked on past its last
//   such card to its end (the owner's choice, 2026-10-13, §5.106: the moves after it are asked
//   too, and graded); short of a move never answered there, which waits for its own day as new
//   material. Consecutive lines then share prefixes, so the board's positions follow on from each
//   other.
// - Reviews by priority (§5.251, given a study's review order, `RankOf`): the chapter holding the
//   best-ranked line with a due card first, and within a chapter its ranked lines in rank order,
//   then its unranked ones in the index's order; chapters with no ranked line holding a due card
//   come after, by recall as above. A due card lying on several lines is asked on the best-ranked.
// - Then today's new lines (§5.3), walked whole; then the known pool, line by line, each up to
//   its last card never reviewed.
// - A route pool due (§5.260) walks the route its turn names, as a review line holding a due card:
//   the route's own moves are asked (one never taught is taught), graded as one review of the pool.
// - Ways into a meeting position (§5.262): a review walk that reaches a pool's meeting through its
//   drilled way goes by one of the pool's ways (`walkVia`), the t-th walk through the pool taking
//   the way the weighted turn names (t: the pool's reviews not Again, plus the walks through it
//   earlier in the plan). The first walk through a pool asks its way's own moves and grades the
//   pool once; a later walk takes its way with nothing of the pool asked. A pool due walks its way
//   (`homeLine`) on below the meeting, by a line with a move due there if one has.
// - Past a transposition (§5.291, the owner, 2026-12-17): a review walk that reaches its line's end
//   where the position is drilled elsewhere (a "transposes to" note, a pool's route, or none) goes on
//   along a line from there (`goOnFrom`: one holding a move due first, else the drilled line), to its
//   end, as a copy of that line written out under the note would: so the two ways of writing a
//   transposition are reviewed alike.
// - Choices (§5.283, §5.291): a due move is walked on a line through the branches active today
//   (`queue.off`: the lines that leave them); a line through another branch is walked only for a due
//   move above the choice that no such line holds (the active branch's lines paused), and stops at the
//   choice (§5.335). So a choice is one review item in a session, and an alternative is never proposed.
// On the way, a card never answered is taught where it is first met (§5.6), or asked if it is
// known; every card is asked or taught at most once in a plan. A line left with nothing to ask or
// teach is dropped. The plan is data: the trainer may still change course when a conflict move
// is played.
import type { CardId } from '../progress/cards.ts';
import type { CardState } from '../progress/replay.ts';
import type { Line, RepertoireIndex } from '../repertoire/index.ts';
import type { RankOf } from '../repertoire/priorityFile.ts';
import type { PositionKey } from '../chess/positionKey.ts';
import { goOnFrom, homeLine, joinWalk, lastLine, trainedWay, walkVia, wayAt, waysIn, type RoutePool, type Way, type WayChoice } from './pools.ts';
import { knownCardsOf, statusOf, type DailyQueue } from './queue.ts';

/** `pick`: a line picked from the training screen's list (§5.16). */
export type PlannedKind = 'review' | 'new' | 'known' | 'pick';

export interface PlannedLine {
  kind: PlannedKind;
  line: Line;
  /** How many of the line's moves are walked: the line's `path.slice(0, end)`. */
  end: number;
  /** Cards graded here: due cards, and known cards never reviewed. */
  ask: CardId[];
  /** Cards never answered, shown here and then played (§5.6). */
  teach: CardId[];
  /** Where the walk starts, as a number of moves already on the board (drill's lead-in, §5.8). */
  from?: number;
  /**
   * The ways the walk takes into route pools' meetings (§5.260, §5.262), the deepest first: the pool's
   * card, the way walked (from 1) of how many, and the way's own moves asked here, whose answers are
   * the pool's one review (none: the pool is not graded on this walk).
   */
  ways?: PoolWay[];
  /**
   * A line below an alternative the user took at a choice, walked after it (§5.293): `path`, the moves to
   * and with the alternative's move (no choice is offered there or above it); the n-th of `of` such lines.
   */
  below?: { path: string[]; n: number; of: number };
}

export interface PoolWay {
  card: CardId;
  route: number;
  routes: number;
  cards: CardId[];
}

export interface SessionPlan {
  lines: PlannedLine[];
  /**
   * Due moves held by a choice (§5.283): asked when the user takes their branch, as due moves are,
   * and walked to its end.
   */
  held?: CardId[];
  /** Difficult lines (§5.124): only these cards are graded; every other answer is practice, with no event. */
  gradeOnly?: CardId[];
}

/** `rankOf`: the review order by priority (§5.251); without it, by recall alone. */
export function planSession(index: RepertoireIndex, queue: DailyQueue, states: ReadonlyMap<string, CardState>, rankOf?: RankOf): SessionPlan {
  const lines = index.lines.filter((l) => queue.scope === undefined || l.sid === queue.scope);
  const due = new Set<CardId>(queue.due.map((d) => d.card));
  const known = knownCardsOf(index);
  const handled = new Set<CardId>();
  const out: PlannedLine[] = [];
  const pools = index.pools;
  const turns = (pool: RoutePool) => states.get(pool.card)?.turns ?? 0;
  // The walks through each pool so far in the plan, and the pools graded (once a plan).
  const met = new Map<CardId, number>();
  const graded = new Set<CardId>();
  const choose = (pool: RoutePool): Way | undefined => {
    const k = met.get(pool.card) ?? 0;
    met.set(pool.card, k + 1);
    const way = wayAt(pool, turns(pool) + k, choice);
    // Only an alternative's way trained so far: the walk keeps to its own line, by the drilled way (§5.335).
    return off.size && way && pool.drilled && !onActiveWay(way) && onActiveWay(pool.drilled) ? pool.drilled : way;
  };
  // The lines through a branch not active today at a choice (§5.291), with the ply of that move.
  const off = queue.off ?? new Map<Line, number>();
  const onActive = (line: Line, from = 0) => (off.get(line) ?? Infinity) < from || !off.has(line);
  const holdsDue = (line: Line, from = 0) => line.cards.some((c, i) => line.plies[i]! >= from && due.has(c) && !handled.has(c));
  // The ways a walk takes into a pool: trained ones, and of those the ones on the branches active today (§5.291).
  const onActiveWay = (way: Way) => {
    const line = way.line ?? homeLine(index, way, undefined, (l) => onActive(l));
    return line !== undefined && onActive(line);
  };
  const choice: WayChoice = { ...(queue.scope !== undefined ? { scope: queue.scope } : {}), usable: trainedWay(states), ...(off.size ? { prefer: onActiveWay } : {}) };
  // Each due pool's own walk, by the way its next turn names: that line, the way's moves as its due
  // cards, and the pool's recall.
  const homes = new Map<Line, { pool: RoutePool; cards: Set<CardId>; recall: number }>();
  for (const d of queue.due) {
    const pool = pools?.pools.get(d.card);
    const way = pool && wayAt(pool, turns(pool), choice);
    const home = way && homeLine(index, way, queue.scope, (l) => onActive(l), (l) => holdsDue(l, way.path.length));
    if (!pool || !way || !home) continue;
    homes.set(home, { pool, cards: new Set(way.cards.filter((c) => !states.get(c)?.suspended)), recall: d.recall });
  }
  const isDue = (line: Line, card: CardId) => due.has(card) || homes.get(line)?.cards.has(card) === true;

  const unanswered = (card: CardId) => {
    const state = states.get(card);
    return statusOf(state) === 'fresh' && !state?.suspended;
  };
  /** The asks and teaches of a line's first `end` moves, for cards not handled yet. */
  const walk = (kind: PlannedKind, line: Line, end: number) => {
    const ask: CardId[] = [];
    const teach: CardId[] = [];
    // A review's walk goes by a way into each meeting it passes (§5.262); a route walked as its own
    // line meets its pool by itself.
    let walked = line;
    let walkEnd = end;
    let ways: { pool: RoutePool; way: Way }[] = [];
    if (kind === 'review' && pools) {
      const via = walkVia(pools, line, end, choose);
      [walked, walkEnd, ways] = [via.line, via.end, via.ways];
      const route = pools.routeOf.get(line);
      if (route && end >= line.path.length) {
        const pool = pools.pools.get(route.pool)!;
        met.set(pool.card, (met.get(pool.card) ?? 0) + 1);
        ways = [{ pool, way: route }, ...ways];
      }
    }
    // Past a transposition the walk goes on along a line from there (§5.291), by a line through the
    // branches active today, one with a move due first; each position once.
    if (kind === 'review') {
      const seen = new Set<PositionKey>();
      while (walkEnd >= walked.path.length) {
        const next = goOnFrom(index, lastLine(walked), (l, at) => onActive(l, at), (l, at) => holdsDue(l, at), seen);
        if (!next) break;
        const before = walked.path.length;
        walked = joinWalk(walked, next.line, next.at);
        walkEnd = tailEnd(walked, before);
      }
    }
    // The ways' own moves of the pools not graded yet in the plan: asked, the pool's one review.
    const wayCard = new Map<CardId, CardId>();
    for (const { pool, way } of ways) if (!graded.has(pool.card)) for (const c of way.cards) if (!states.get(c)?.suspended) wayCard.set(c, pool.card);
    const asked = new Map<CardId, CardId[]>();
    walked.cards.forEach((card, i) => {
      if (walked.plies[i]! >= walkEnd || handled.has(card)) return;
      const pool = wayCard.get(card);
      // A pooled move never taught is taught first (D16), whatever its pool says.
      if (pool !== undefined && unanswered(card) && !known.has(card)) teach.push(card);
      else if (pool !== undefined || isDue(line, card) || (unanswered(card) && known.has(card))) {
        ask.push(card);
        if (pool !== undefined) asked.set(pool, [...(asked.get(pool) ?? []), card]);
      } else if (unanswered(card)) teach.push(card);
      else return;
      handled.add(card);
    });
    if (ask.length + teach.length === 0) return;
    const planned: PlannedLine = { kind, line: walked, end: walkEnd, ask, teach };
    if (ways.length) {
      planned.ways = ways.map(({ pool, way }) => {
        const cards = asked.get(pool.card) ?? [];
        if (cards.length) graded.add(pool.card);
        const listed = waysIn(pool, queue.scope);
        return { card: pool.card, route: listed.indexOf(way) + 1, routes: listed.length, cards };
      });
    }
    out.push(planned);
  };
  /** One past the ply of the line's last card that `wanted` picks and that isn't handled yet. */
  const endAt = (line: Line, wanted: (card: CardId) => boolean, before = Infinity) => {
    let end = 0;
    line.cards.forEach((card, i) => {
      if (line.plies[i]! < before && wanted(card) && !handled.has(card)) end = line.plies[i]! + 1;
    });
    return end;
  };

  /**
   * A review line's walk past its last due card: to its end, or to its last own move before a move
   * never answered (taught on its own day, within the daily limit), never short of `end`.
   */
  const tailEnd = (line: Line, end: number) => {
    let to = line.path.length;
    for (let i = 0; i < line.cards.length; i++) {
      const card = line.cards[i]!;
      const ply = line.plies[i]!;
      if (ply < end || handled.has(card) || !unanswered(card) || known.has(card)) continue;
      to = ply - 1;
      break;
    }
    return Math.max(end, to);
  };

  // The moves a line through the branches active today holds, in whichever chapter: never walked by another (§5.335).
  const onActiveLines = new Set<CardId>();
  if (off.size) for (const line of lines) if (!line.paused && onActive(line)) for (const c of line.cards) onActiveLines.add(c);
  const pooledRecall = new Map<Line, number>([...homes].map(([line, w]) => [line, w.recall]));
  for (const chapter of rankOf ? byPriority(lines, queue, rankOf, pooledRecall) : byRecall(lines, queue, pooledRecall)) {
    // The lines through the branches active today first; one through another branch only for a due
    // move above the choice that none of them holds, and no further than the choice (§5.291, §5.335).
    // A pool's own walk goes on past its meeting (§5.291).
    for (const line of [...chapter.filter((l) => onActive(l)), ...chapter.filter((l) => !onActive(l))]) {
      const choiceAt = off.get(line) ?? Infinity;
      const end = endAt(line, (c) => isDue(line, c) && (choiceAt === Infinity || !onActiveLines.has(c) || homes.get(line)?.cards.has(c) === true), choiceAt);
      if (end <= 0) continue;
      walk('review', line, Math.min(tailEnd(line, end), choiceAt - 1));
    }
  }
  for (const line of queue.newLines) walk('new', line, line.path.length);
  for (const line of queue.knownLines) {
    const end = endAt(line, (c) => known.has(c) && unanswered(c));
    if (end > 0) walk('known', line, end);
  }
  return queue.heldByChoice?.length ? { lines: out, held: [...queue.heldByChoice] } : { lines: out };
}

/**
 * The active lines of the chapters holding a due card, grouped by chapter, the chapter whose
 * weakest due card has the lowest recall first; ties, and the lines within a chapter, in the
 * index's order. A card shared by chapters counts for each; a route a due pool walks (§5.260)
 * counts with its pool's recall (`pooled`).
 */
function byRecall(lines: readonly Line[], queue: DailyQueue, pooled: ReadonlyMap<Line, number> = new Map()): Line[][] {
  const recall = new Map<CardId, number>(queue.due.map((d) => [d.card, d.recall]));
  const chapters = new Map<string, { lines: Line[]; weakest: number; at: number }>();
  for (const line of lines) {
    // A paused line is never walked (§5.70): a due card on it lies on an active line too.
    if (line.paused) continue;
    const key = `${line.sid}/${line.cid}`;
    let chapter = chapters.get(key);
    if (!chapter) chapters.set(key, (chapter = { lines: [], weakest: Infinity, at: chapters.size }));
    chapter.lines.push(line);
    for (const card of line.cards) {
      const r = recall.get(card);
      if (r !== undefined && r < chapter.weakest) chapter.weakest = r;
    }
    const p = pooled.get(line);
    if (p !== undefined && p < chapter.weakest) chapter.weakest = p;
  }
  return [...chapters.values()]
    .filter((c) => c.weakest !== Infinity)
    .sort((a, b) => a.weakest - b.weakest || a.at - b.at)
    .map((c) => c.lines);
}

/**
 * The chapters of `byRecall` in priority's order (§5.251): those holding a ranked line with a due
 * card first, by their best such rank (ties by recall's order), each chapter's lines by rank, its
 * unranked lines after in the index's order; then the other chapters as `byRecall` has them.
 */
function byPriority(lines: readonly Line[], queue: DailyQueue, rankOf: RankOf, pooled: ReadonlyMap<Line, number> = new Map()): Line[][] {
  const due = new Set<CardId>(queue.due.map((d) => d.card));
  const chapters = byRecall(lines, queue, pooled).map((chapter, at) => {
    let best = Infinity;
    for (const line of chapter) {
      const r = rankOf(line);
      if (r !== undefined && r < best && (pooled.has(line) || line.cards.some((c) => due.has(c)))) best = r;
    }
    const order = chapter.map((line, i) => ({ line, i, r: rankOf(line) ?? Infinity }));
    order.sort((a, b) => a.r - b.r || a.i - b.i);
    return { lines: best === Infinity ? chapter : order.map((o) => o.line), best, at };
  });
  chapters.sort((a, b) => a.best - b.best || a.at - b.at);
  return chapters.map((c) => c.lines);
}

/**
 * The Interactive view's plan (§5.10): the line of `lines` that is `path` (a chapter's line through
 * a move, `lineThrough`), walked from its first `from` moves; from its start when `from` is its
 * end, so a line opened at its last move is played through. Undefined when no line is `path`.
 */
export function interactivePlan(lines: readonly Line[], path: readonly string[], from: number): SessionPlan | undefined {
  const line = lines.find((l) => l.path.length === path.length && l.path.every((san, i) => san === path[i]));
  if (!line) return undefined;
  const start = from >= line.path.length ? 0 : from;
  return { lines: [{ kind: 'review', line, end: line.path.length, ask: [], teach: [], from: start }] };
}

/**
 * A session taken up again after a visit to the study (§5.15): its plan made afresh from the
 * edited repertoire, less the cards the session already answered, so it carries on rather than
 * asking them twice. A line left with nothing to ask or teach goes; a known line that lost its
 * last ask ends at its last card left (new and review lines are still walked whole).
 */
export function withoutAnswered(plan: SessionPlan, answered: ReadonlySet<string>): SessionPlan {
  if (answered.size === 0) return plan;
  const lines: PlannedLine[] = [];
  for (const p of plan.lines) {
    const ask = p.ask.filter((c) => !answered.has(c));
    const teach = p.teach.filter((c) => !answered.has(c));
    if (ask.length === p.ask.length && teach.length === p.teach.length) {
      lines.push(p);
      continue;
    }
    if (ask.length + teach.length === 0) continue;
    const left = new Set<CardId>([...ask, ...teach]);
    let last = 0;
    p.line.cards.forEach((card, i) => {
      if (left.has(card) && p.line.plies[i]! < p.end) last = Math.max(last, p.line.plies[i]! + 1);
    });
    const next: PlannedLine = { ...p, ask, teach, end: p.kind === 'known' ? last : p.end };
    // A pool's way half answered before: its review is what is left of it (§5.260).
    if (p.ways) next.ways = p.ways.map((w) => ({ ...w, cards: w.cards.filter((c) => !answered.has(c)) }));
    lines.push(next);
  }
  return { ...plan, lines };
}

/**
 * The reviews a planned line still holds, as the home counts them (§5.326): each due move not answered
 * yet, and a pool's way once, whatever its number of moves (its answers are the pool's one review,
 * §5.260). Each review as the plies of its moves left, in no order that matters.
 */
function reviewsLeft(p: PlannedLine, answered: ReadonlySet<string>): number[][] {
  const wayOf = new Map<CardId, number>();
  p.ways?.forEach((w, i) => w.cards.forEach((c) => wayOf.set(c, i)));
  const asked = new Set<CardId>(p.ask);
  const single: number[][] = [];
  const ways = new Map<number, number[]>();
  p.line.cards.forEach((card, i) => {
    if (!asked.has(card) || answered.has(card)) return;
    const way = wayOf.get(card);
    if (way === undefined) single.push([p.line.plies[i]!]);
    else ways.set(way, [...(ways.get(way) ?? []), p.line.plies[i]!]);
  });
  return [...single, ...ways.values()];
}

/** How many reviews the plan has left, counted as the home counts what is due (`reviewsLeft`). */
export function dueLeft(plan: SessionPlan, answered: ReadonlySet<string>): number {
  return plan.lines.reduce((n, p) => n + reviewsLeft(p, answered).length, 0);
}

/**
 * With a ply limit (§5.194): how many of the reviews left lie at or past it on their line, so that the
 * walks stop short of them and they stay due. 0 without a limit.
 */
export function pastLimit(plan: SessionPlan, answered: ReadonlySet<string>, limit: number): number {
  if (!(limit > 0)) return 0;
  return plan.lines.reduce((n, p) => n + reviewsLeft(p, answered).filter((plies) => plies.some((ply) => ply >= limit)).length, 0);
}

/** The same for the moves to learn (§5.326): how many of those left the walks stop short of, so that they stay new. */
export function newPastLimit(plan: SessionPlan, answered: ReadonlySet<string>, limit: number): number {
  if (!(limit > 0)) return 0;
  let n = 0;
  for (const p of plan.lines) {
    const taught = new Set<CardId>(p.teach);
    p.line.cards.forEach((card, i) => {
      if (taught.has(card) && !answered.has(card) && p.line.plies[i]! >= limit) n++;
    });
  }
  return n;
}
