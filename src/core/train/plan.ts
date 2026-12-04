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
// On the way, a card never answered is taught where it is first met (§5.6), or asked if it is
// known; every card is asked or taught at most once in a plan. A line left with nothing to ask or
// teach is dropped. The plan is data: the trainer may still change course when a conflict move
// is played.
import type { CardId } from '../progress/cards.ts';
import type { CardState } from '../progress/replay.ts';
import type { Line, RepertoireIndex } from '../repertoire/index.ts';
import type { RankOf } from '../repertoire/priorityFile.ts';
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
}

export interface SessionPlan {
  lines: PlannedLine[];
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

  const unanswered = (card: CardId) => {
    const state = states.get(card);
    return statusOf(state) === 'fresh' && !state?.suspended;
  };
  /** The asks and teaches of a line's first `end` moves, for cards not handled yet. */
  const walk = (kind: PlannedKind, line: Line, end: number) => {
    const ask: CardId[] = [];
    const teach: CardId[] = [];
    line.cards.forEach((card, i) => {
      if (line.plies[i]! >= end || handled.has(card)) return;
      if (due.has(card) || (unanswered(card) && known.has(card))) ask.push(card);
      else if (unanswered(card)) teach.push(card);
      else return;
      handled.add(card);
    });
    if (ask.length + teach.length > 0) out.push({ kind, line, end, ask, teach });
  };
  /** One past the ply of the line's last card that `wanted` picks and that isn't handled yet. */
  const endAt = (line: Line, wanted: (card: CardId) => boolean) => {
    let end = 0;
    line.cards.forEach((card, i) => {
      if (wanted(card) && !handled.has(card)) end = line.plies[i]! + 1;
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

  for (const chapter of rankOf ? byPriority(lines, queue, rankOf) : byRecall(lines, queue)) {
    for (const line of chapter) {
      const end = endAt(line, (c) => due.has(c));
      if (end > 0) walk('review', line, tailEnd(line, end));
    }
  }
  for (const line of queue.newLines) walk('new', line, line.path.length);
  for (const line of queue.knownLines) {
    const end = endAt(line, (c) => known.has(c) && unanswered(c));
    if (end > 0) walk('known', line, end);
  }
  return { lines: out };
}

/**
 * The active lines of the chapters holding a due card, grouped by chapter, the chapter whose
 * weakest due card has the lowest recall first; ties, and the lines within a chapter, in the
 * index's order. A card shared by chapters counts for each.
 */
function byRecall(lines: readonly Line[], queue: DailyQueue): Line[][] {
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
function byPriority(lines: readonly Line[], queue: DailyQueue, rankOf: RankOf): Line[][] {
  const due = new Set<CardId>(queue.due.map((d) => d.card));
  const chapters = byRecall(lines, queue).map((chapter, at) => {
    let best = Infinity;
    for (const line of chapter) {
      const r = rankOf(line);
      if (r !== undefined && r < best && line.cards.some((c) => due.has(c))) best = r;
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
    lines.push({ ...p, ask, teach, end: p.kind === 'known' ? last : p.end });
  }
  return { ...plan, lines };
}

/**
 * With a ply limit (§5.194): how many of the plan's asks not answered yet lie at or past it on
 * their line, so that the walks stop short of them and they stay due. 0 without a limit.
 */
export function pastLimit(plan: SessionPlan, answered: ReadonlySet<string>, limit: number): number {
  if (!(limit > 0)) return 0;
  let n = 0;
  for (const p of plan.lines) {
    const asked = new Set<CardId>(p.ask);
    p.line.cards.forEach((card, i) => {
      if (asked.has(card) && !answered.has(card) && p.line.plies[i]! >= limit) n++;
    });
  }
  return n;
}
