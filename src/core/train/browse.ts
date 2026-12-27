// The training screen's line list (PLAN.md §5.16), after Qchess's Move Trainer: every chapter of
// the repertoire with its lines, each line's state, and the plans for training one line picked
// from the list, or learning a chapter's new lines, whatever the day's queue holds.
// - A line is new while it holds a move never answered (and not known), due when a move on it is
//   due today, learning while a move taught is waiting for its first review, else learned, with
//   the day its earliest move comes due.
// - A picked line asks every own move on it, as Qchess trains any line from its list: due moves
//   are graded as in the queue, moves never answered are taught (the daily limit paces the queue
//   only; a line the owner picks is learned whatever it says), and the rest are asked without a
//   grade, so practising a line ahead of time changes no schedule (Qchess: a line not due, trained,
//   is not saved). Suspended moves are still played for the user.
// - A paused line (§5.70) is listed as paused, outside the chapter's count; picked, it is practised:
//   every own move asked, nothing graded or taught.
// - A route of a route pool (§5.260) says so (`route`: its place among the pool's ways, of how many,
//   the drilled way first, §5.262): its pooled moves count by the pool's state, due only on the line
//   the pool's next review walks (a route, or the drilled way's first line). A line through a drilled
//   way counts its pooled moves by the pool as well.
// - How the lines end (§5.264): a line whose end another line drills and goes on from transposes
//   (`transposes`, a pooled route or not); each chapter counts its unique ends (the positions its
//   active lines end in that no other line goes on from, each once) and how many are learned, its
//   lines that transpose and its pooled routes, beside the lines `learned` counts.
// - Difficult lines (§5.124, overstudy): the lines through difficult moves, each one asked whether
//   it is due or not; only the moves due are graded, so a line not due changes no schedule.
import type { CardId } from '../progress/cards.ts';
import type { CardState } from '../progress/replay.ts';
import type { Line, Occurrence, RepertoireIndex } from '../repertoire/index.ts';
import { choiceGroups, optionalLines } from '../repertoire/choices.ts';
import { planSession, type PlannedLine, type SessionPlan } from './plan.ts';
import type { PositionKey } from '../chess/positionKey.ts';
import { cardSide, homeLine, joinWalk, lineEnds, linesBelow, nodeKey, noteHomes, routeToWalk, trainedWay, waysIn, type LineEnd, type RoutePool } from './pools.ts';
import { dueAt, knownCardsOf, statusOf, todaysQueue, type DailyQueue, type Day } from './queue.ts';
import type { RankOf } from '../repertoire/priorityFile.ts';
import type { TrainSettings } from './settings.ts';
import { isDifficult } from './trainer.ts';
import { leaveOutKey, leaveOutKeys, leavesThrough, type LeaveOutKeys } from '../games/leaveOut.ts';

/** `optional`: an alternative with moves never answered (§5.283, §5.292): learned by choosing it, not as a new line. */
export type LineState = 'new' | 'optional' | 'due' | 'learning' | 'learned' | 'paused';

export interface LineRow {
  line: Line;
  /** 1-based, within its chapter, in the index's order (Qchess's "Line 14"). */
  number: number;
  state: LineState;
  /** Moves never answered (to teach), and moves due today. */
  fresh: number;
  due: number;
  /** When the line's earliest move comes due (reviewed or learning moves), if any. */
  next?: number;
  /** Where the line leaves the chapter's previous line: its moves from here are its own. */
  fork: number;
  /** A route of a route pool (§5.260): its place among the pool's routes, of how many, and whether the pool's next review walks it. */
  route?: { n: number; of: number; next: boolean };
  /** Its end is drilled in another line (§5.264): a transposition, pooled (`route`) or not. */
  transposes?: true;
  /**
   * Through a choice's alternative (§5.283, `optionalLines`): learned by choosing it in training, never as
   * a new line, and outside the chapter's "Learn k/n" whether learned or not (§5.292).
   */
  alternative?: true;
}

export interface ChapterRows {
  sid: string;
  cid: string;
  lines: LineRow[];
  /** Active lines with nothing left to learn. */
  learned: number;
  dueLines: number;
  /** Paused lines (§5.70): outside `learned` and the chapter's count. */
  paused: number;
  /** Lines through a choice's alternative (§5.283, §5.292), learned or not: outside `learned` and the chapter's count too. */
  optional: number;
  /** Unique ends (§5.264): the positions the active lines end in without transposing, each once; and those whose lines are all learned. */
  ends: number;
  endsLearned: number;
  /** Active lines that transpose (§5.264), and of them the pooled routes. */
  transposing: number;
  routes: number;
}

type States = ReadonlyMap<string, CardState>;

export function isDue(state: CardState | undefined, settings: TrainSettings, day: Day): boolean {
  if (!state || state.suspended) return false;
  const at = dueAt(state, settings);
  if (at === undefined) return false;
  return statusOf(state) === 'learning' ? at <= day.now : at < day.end;
}

const fresh = (state: CardState | undefined) => statusOf(state) === 'fresh' && !state?.suspended;

const suspendedIn = (states: States) => (card: CardId) => states.get(card)?.suspended === true;

/**
 * The lines of every chapter in `scope` (one study, or all), grouped by chapter, in order. `held`: due
 * moves a choice holds back (§5.283), not counted as due where given (a checklist line's count, §5.335).
 */
export function chapterRows(index: RepertoireIndex, states: States, settings: TrainSettings, day: Day, scope?: string, ends: ReadonlyMap<Line, LineEnd> = lineEnds(index), held: ReadonlySet<CardId> = new Set()): ChapterRows[] {
  const known = knownCardsOf(index);
  const out: ChapterRows[] = [];
  // Each pool's next review walks a way: its line (§5.260, §5.262).
  const homes = new Map<CardId, Line | undefined>();
  const usable = trainedWay(states);
  const homeOf = (pool: RoutePool) => {
    if (!homes.has(pool.card)) {
      const way = routeToWalk(pool, states.get(pool.card), scope, usable);
      homes.set(pool.card, way && homeLine(index, way, scope));
    }
    return homes.get(pool.card);
  };
  const optional = optionalLines(index, (card) => statusOf(states.get(card)) !== 'fresh', (card) => states.get(card)?.suspended === true);
  // Each chapter's unique ends: whether every line ending there is learned (§5.264).
  let endKeys = new Map<PositionKey, boolean>();
  const closeEnds = () => {
    if (!current) return;
    current.ends = endKeys.size;
    current.endsLearned = [...endKeys.values()].filter(Boolean).length;
  };
  let current: ChapterRows | undefined;
  let previous: readonly string[] = [];
  for (const line of index.lines) {
    if (scope !== undefined && line.sid !== scope) continue;
    if (!current || current.sid !== line.sid || current.cid !== line.cid) {
      closeEnds();
      out.push((current = { sid: line.sid, cid: line.cid, lines: [], learned: 0, dueLines: 0, paused: 0, optional: 0, ends: 0, endsLearned: 0, transposing: 0, routes: 0 }));
      previous = [];
      endKeys = new Map();
    }
    let fork = 0;
    while (fork < previous.length && fork < line.path.length && previous[fork] === line.path[fork]) fork++;
    previous = line.path;
    let freshCount = 0;
    let due = 0;
    let learning = false;
    let next: number | undefined;
    const route = index.pools?.routeOf.get(line);
    // The pools whose moves lie on the line: a route's, a line through a drilled way (§5.262).
    const onLine = new Set<CardId>();
    for (const card of line.cards) {
      const p = index.pools?.pooled.get(card);
      if (p !== undefined) onLine.add(p);
    }
    for (const card of new Set(line.cards)) {
      const state = states.get(card);
      // A pooled move counts by its pool once taught (§5.260); one never taught is still new.
      if (index.pools?.pooled.has(card) && !fresh(state)) continue;
      if (fresh(state)) {
        // A known move (D19) is reviewed, not learned: it counts as due.
        if (known.has(card)) due++;
        else freshCount++;
        continue;
      }
      if (state?.suspended) continue;
      if (isDue(state, settings, day) && !held.has(card)) due++;
      if (statusOf(state) === 'learning') learning = true;
      const at = dueAt(state, settings);
      if (at !== undefined && (next === undefined || at < next)) next = at;
    }
    let walksNext = false;
    for (const card of onLine) {
      const pool = index.pools!.pools.get(card)!;
      const state = states.get(card);
      // Its due counted once, on the line its next review walks.
      const home = homeOf(pool);
      if (home === line) {
        if (isDue(state, settings, day) && !held.has(card)) due++;
        if (route?.pool === card) walksNext = true;
      }
      if (statusOf(state) === 'learning') learning = true;
      const at = dueAt(state, settings);
      if (at !== undefined && (next === undefined || at < next)) next = at;
    }
    const listed = route && waysIn(index.pools!.pools.get(route.pool)!, scope);
    const end = ends.get(line);
    const routeOf = {
      ...(route && listed ? { route: { n: listed.indexOf(route) + 1, of: listed.length, next: walksNext } } : {}),
      ...(end?.transposes || route ? { transposes: true as const } : {}),
    };
    if (line.paused) {
      current.lines.push({ line, number: current.lines.length + 1, state: 'paused', fresh: freshCount, due: 0, fork, ...routeOf });
      current.paused++;
      continue;
    }
    const alternative = optional.has(line);
    const state: LineState = freshCount > 0 ? (alternative ? 'optional' : 'new') : due > 0 ? 'due' : learning ? 'learning' : 'learned';
    const row: LineRow = { line, number: current.lines.length + 1, state, fresh: freshCount, due, fork, ...routeOf, ...(alternative ? { alternative: true as const } : {}) };
    if (next !== undefined) row.next = next;
    current.lines.push(row);
    if (due > 0) current.dueLines++;
    // An alternative, learned or not, is outside the chapter's count, its ends and its transpositions (§5.292).
    if (alternative) {
      current.optional++;
      continue;
    }
    if (state !== 'new') current.learned++;
    if (routeOf.transposes) {
      current.transposing++;
      if (route) current.routes++;
    } else if (end) endKeys.set(end.key, (endKeys.get(end.key) ?? true) && state !== 'new');
  }
  closeEnds();
  return out;
}

/** The line of the index whose moves are `path`, in that chapter. */
export function findLine(index: RepertoireIndex, sid: string, cid: string, path: readonly string[]): Line | undefined {
  return index.lines.find((l) => l.sid === sid && l.cid === cid && l.path.length === path.length && l.path.every((san, i) => san === path[i]));
}

/**
 * The line a move of a chapter is on, for "Train" from the study (§5.83): the topmost line through
 * it, the order the line list shows; when the move is on no line (a line cut where an illegal move
 * stood), the topmost line sharing the most moves with it.
 */
export function lineThrough(index: RepertoireIndex, sid: string, cid: string, at: readonly string[]): Line | undefined {
  let best: Line | undefined;
  let shared = -1;
  for (const line of index.lines) {
    if (line.sid !== sid || line.cid !== cid) continue;
    let n = 0;
    while (n < at.length && n < line.path.length && line.path[n] === at[n]) n++;
    if (n === at.length) return line;
    if (n > shared) [best, shared] = [line, n];
  }
  return best;
}

/**
 * One line picked from the list: walked whole; its due moves (and known moves never answered)
 * asked and graded, its moves never answered taught; the rest played or asked as the
 * auto-play mode for a line picked says (§5.113).
 */
export function pickedPlan(index: RepertoireIndex, states: States, settings: TrainSettings, day: Day, line: Line): SessionPlan {
  if (line.paused) return { lines: [{ kind: 'pick', line, end: line.path.length, ask: [], teach: [] }] };
  const known = knownCardsOf(index);
  const ask: CardId[] = [];
  const teach: CardId[] = [];
  for (const card of new Set(line.cards)) {
    const state = states.get(card);
    // A pooled move once taught is practice here (§5.260): its own state no longer schedules it.
    if (index.pools?.pooled.has(card) && !fresh(state)) continue;
    if (fresh(state)) (known.has(card) ? ask : teach).push(card);
    else if (isDue(state, settings, day)) ask.push(card);
  }
  const held = branchesDue(index, states, settings, day, line, known);
  const lines: PlannedLine[] = [{ kind: 'pick', line, end: line.path.length, ask, teach }];
  return held.length ? { lines, held } : { lines };
}

/**
 * The due moves of the other branches at each choice on a picked line (§5.283): asked if the user
 * chooses their branch there, as a review's held moves are.
 */
function branchesDue(index: RepertoireIndex, states: States, settings: TrainSettings, day: Day, line: Line, known: ReadonlySet<CardId>): CardId[] {
  const out = new Set<CardId>();
  for (const group of choiceGroups(index).values()) {
    if (group.sid !== line.sid || group.cid !== line.cid || !group.path.every((m, i) => line.path[i] === m)) continue;
    const mine = line.path[group.path.length];
    for (const { line: other, at, san } of group.crossings) {
      if (san === mine) continue;
      for (let i = at; i < other.cards.length; i++) {
        const card = other.cards[i]!;
        const state = states.get(card);
        if (line.cards.includes(card) || (index.pools?.pooled.has(card) && !fresh(state))) continue;
        if (fresh(state) ? known.has(card) : isDue(state, settings, day)) out.add(card);
      }
    }
  }
  return [...out];
}

/**
 * "Learn" on a chapter (Qchess's "Learn 3/12"): the chapter's lines that still hold a move never
 * answered, in order, each walked whole, past the daily limit.
 */
export function learnPlan(index: RepertoireIndex, states: States, sid: string, cid: string): SessionPlan {
  const known = knownCardsOf(index);
  const optional = optionalLines(index, (c) => statusOf(states.get(c)) !== 'fresh', (c) => states.get(c)?.suspended === true);
  const newLines = index.lines.filter((l) => l.sid === sid && l.cid === cid && !l.known && !l.paused && !optional.has(l) && l.cards.some((c) => !known.has(c) && fresh(states.get(c))));
  const queue: DailyQueue = { due: [], later: [], taughtToday: 0, room: 0, newLines, newCards: [], knownLines: [], knownCards: [], orphaned: [], pausedLines: 0, heldByChoice: [] };
  return planSession(index, queue, states);
}

/**
 * Difficult lines (§5.124): overstudy of the moves `isDifficult` names (two lapses or more, or
 * FSRS difficulty from 7), in the repertoire or one study. In the index's order, each active line
 * through a difficult move not yet covered is taken, walked to its end or to its last own move
 * before a move never answered (new material waits for the queue or Learn). On its walked part
 * its difficult moves and its due moves are asked, each once in the plan; only the due ones are
 * graded (`gradeOnly`), as the queue would; the rest is practice, recorded nowhere. A line through a
 * choice's alternative is not taken, as in the queue (§5.335).
 */
export function difficultPlan(index: RepertoireIndex, states: States, settings: TrainSettings, day: Day, scope?: string): SessionPlan {
  const lines: PlannedLine[] = [];
  const handled = new Set<CardId>();
  const due: CardId[] = [];
  const optional = optionalLines(index, (c) => !fresh(states.get(c)), suspendedIn(states));
  for (const line of index.lines) {
    if (line.paused || optional.has(line) || (scope !== undefined && line.sid !== scope)) continue;
    let end = line.path.length;
    line.cards.forEach((card, i) => {
      if (fresh(states.get(card))) end = Math.min(end, line.plies[i]!);
    });
    const ask: CardId[] = [];
    let hard = false;
    line.cards.forEach((card, i) => {
      if (line.plies[i]! >= end || handled.has(card) || ask.includes(card)) return;
      const state = states.get(card);
      if (state?.suspended) return;
      const difficult = isDifficult(state);
      if (!difficult && !isDue(state, settings, day)) return;
      if (difficult) hard = true;
      ask.push(card);
    });
    if (!hard) continue;
    for (const card of ask) {
      handled.add(card);
      if (isDue(states.get(card), settings, day)) due.push(card);
    }
    lines.push({ kind: 'review', line, end, ask, teach: [] });
  }
  return { lines, gradeOnly: due };
}

const NONE = leaveOutKeys([]);
/** Whether a line goes through the node `o` of its chapter. */
const isOn = (o: Occurrence, l: Line): boolean => o.cid === l.cid && o.path.length <= l.path.length && o.path.every((san, i) => l.path[i] === san);

/**
 * A checklist line's lines (§5.267): the active and paused lines of one study's side that pass
 * through `key`, by any move order the study reaches it in (its lead-up as the study plays it, and
 * every line below), in the index's order. `inSide` says whether a chapter is of that side.
 * `leaveOut` (§5.285, `leaveOutKeys`): the opponent's moves whose lines below `key` are left out.
 */
export function linesThrough(index: RepertoireIndex, sid: string, key: PositionKey, inSide: (cid: string) => boolean, leaveOut: LeaveOutKeys = NONE): Line[] {
  const at = (index.reached.get(key) ?? []).filter((o) => o.sid === sid && inSide(o.cid));
  if (!at.length) return [];
  // A line through one of the opponent's moves left out below the position (§5.285) is not one of them.
  const kept = (l: Line, from: number) => !leavesThrough(l.path, from, (i) => !l.plies.includes(i), leaveOut);
  return index.lines.filter((l) => l.sid === sid && at.some((o) => isOn(o, l) && kept(l, o.path.length)));
}

/** A stretch a checklist line takes in by a note (§5.303): the lines below the place a note leads to. */
export interface NotedPart {
  /** The line whose end is the note: one of the checklist line's own, or one an earlier note brought in. */
  from: Line;
  /** The note's position (`from`'s end), where the home goes on. */
  key: PositionKey;
  /** The note's home: the node that reaches the position and goes on (`noteHomes`' first with lines of the side). */
  home: { sid: string; cid: string; path: readonly string[] };
  /** The lines below the home taken in here: none the checklist line had already. */
  lines: Line[];
  /** Whether the opponent has moved between the checklist line's end and the note: what it plays below the home is then not its next move there (§5.337). */
  moved: boolean;
}

/** A checklist line's lines (§5.267), with those it reaches by a note (§5.303). */
export interface ChecklistLines {
  /** Every line, its own and those reached by a note, each once, in the index's order. */
  lines: Line[];
  /** Its own: through its end by a move order of the study (`linesThrough`). */
  own: ReadonlySet<Line>;
  /** A line reached by a note: where its home is on it (the ply the walk joins it at), and the part. */
  noted: ReadonlyMap<Line, { at: number; part: number }>;
  /** The notes followed, in the order met. */
  parts: NotedPart[];
}

const orderCache = new WeakMap<readonly Line[], Map<Line, number>>();
function indexOrder(index: RepertoireIndex): Map<Line, number> {
  let order = orderCache.get(index.lines);
  if (!order) orderCache.set(index.lines, (order = new Map(index.lines.map((l, i) => [l, i]))));
  return order;
}

/**
 * A checklist line's lines, following notes (the owner, 2026-12-19, §5.303): its own (`linesThrough`),
 * then, where one of them ends in a transposition (a "transposes to" note, or a line ending where the
 * repertoire goes on, read by position as everywhere: `noteHomes`), the lines of the side below the
 * note's home, as its own; and so on inside those, each note's position once (a loop ends). The leave-out
 * list applies past a note too: a line through one of the moves below the home is not taken in (one
 * left out only as the next move, §5.337, when the opponent hasn't moved before the note). A line
 * is taken once, however many notes lead to it, so the counts and walks see it once.
 */
export function checklistLines(index: RepertoireIndex, sid: string, key: PositionKey, inSide: (cid: string) => boolean, leaveOut: LeaveOutKeys = NONE): ChecklistLines {
  const own = linesThrough(index, sid, key, inSide, leaveOut);
  const taken = new Set<Line>(own);
  const noted = new Map<Line, { at: number; part: number }>();
  const parts: NotedPart[] = [];
  const ends = lineEnds(index);
  const at = endOn(index, sid, key, inSide);
  const seen = new Set<PositionKey>();
  const queue = [...own];
  for (let q = 0; q < queue.length; q++) {
    const line = queue[q]!;
    const end = ends.get(line);
    if (!end?.transposes || seen.has(end.key) || line.cards.length === 0) continue;
    seen.add(end.key);
    const side = cardSide(line.cards[0]!);
    const n = noted.get(line);
    const moved = (n !== undefined && parts[n.part]!.moved) || line.path.some((_, i) => i >= (n?.at ?? at(line) ?? 0) && !line.plies.includes(i));
    for (const o of noteHomes(index, line)) {
      const home = o.path.length;
      const below = linesBelow(index, o).filter((l) => l.cards.length > 0 && cardSide(l.cards[0]!) === side && !leavesThrough(l.path, home, (i) => !l.plies.includes(i), leaveOut, moved));
      if (!below.length) continue;
      const fresh = below.filter((l) => !taken.has(l));
      for (const l of fresh) {
        taken.add(l);
        noted.set(l, { at: home, part: parts.length });
        queue.push(l);
      }
      if (fresh.length) parts.push({ from: line, key: end.key, home: { sid: o.sid, cid: o.cid, path: o.path }, lines: fresh, moved });
      break;
    }
  }
  if (!parts.length) return { lines: own, own: taken, noted, parts };
  const order = indexOrder(index);
  return { lines: [...taken].sort((a, b) => order.get(a)! - order.get(b)!), own: new Set(own), noted, parts };
}

/**
 * The positions a checklist line takes in by notes (§5.303): each noted line's from its home on (the
 * home's own position is the note's, already the line's). With the part each was first met in.
 */
export function notedPositions(index: RepertoireIndex, cl: ChecklistLines): Map<PositionKey, number> {
  const out = new Map<PositionKey, number>();
  for (const [l, { at, part }] of cl.noted) {
    for (let i = at + 1; i <= l.path.length; i++) {
      const k = nodeKey(index, l.sid, l.cid, l.path.slice(0, i));
      if (k !== undefined && !out.has(k)) out.set(k, part);
    }
  }
  return out;
}

/** The cards of a checklist line's line: a noted line's from its home on (its own way there is its home's). */
export function itemCards(cl: Pick<ChecklistLines, 'noted'> | undefined, l: Line): CardId[] {
  const n = cl?.noted.get(l);
  return n ? l.cards.filter((_, i) => l.plies[i]! >= n.at) : [...l.cards];
}

/**
 * The walk of a line a checklist line reaches by a note (§5.303): the line whose end is the note
 * (itself walked so when it was reached by a note), then this one from its home on, as §5.291 walks past
 * a transposition. A line of its own is walked as it stands.
 */
export function itemWalk(cl: ChecklistLines, l: Line, depth = 0): Line {
  const n = cl.noted.get(l);
  if (!n || depth > 64) return l;
  return joinWalk(itemWalk(cl, cl.parts[n.part]!.from, depth + 1), l, n.at);
}

/** Where a checklist line's end (`key`) stands on a line of its own: how many moves lead to it there. */
function endOn(index: RepertoireIndex, sid: string, key: PositionKey, inSide: (cid: string) => boolean): (l: Line) => number | undefined {
  const at = (index.reached.get(key) ?? []).filter((o) => o.sid === sid && inSide(o.cid));
  return (l) => at.find((o) => isOn(o, l))?.path.length;
}

/** A move of the opponent's on a checklist line's lines: how many of them play it, and how many as the opponent's next move after its end. */
export interface ReplyBelow {
  san: string;
  lines: number;
  next: number;
}

/**
 * The opponent's moves below a checklist line's end on its lines (§5.285, `linesThrough`, those
 * through a move of `leaveOut` left out; and past a note, §5.303), each once as `leaveOutKey` writes it (Nd7 for Nbd7 and Nfd7), with how many
 * of the lines play it; the most played first, then by the order met.
 */
export function repliesBelow(index: RepertoireIndex, sid: string, key: PositionKey, inSide: (cid: string) => boolean, leaveOut: LeaveOutKeys = NONE): ReplyBelow[] {
  const at = endOn(index, sid, key, inSide);
  const out = new Map<string, ReplyBelow>();
  // Past a note too (§5.303): a noted line's moves from its home on.
  const cl = checklistLines(index, sid, key, inSide, leaveOut);
  for (const l of cl.lines) {
    const n = cl.noted.get(l);
    const from = n?.at ?? at(l);
    if (from === undefined) continue;
    let next = !(n && cl.parts[n.part]!.moved);
    const seen = new Set<string>();
    for (let i = from; i < l.path.length; i++) {
      if (l.plies.includes(i)) continue;
      const k = leaveOutKey(l.path[i]!);
      if (k && !seen.has(k)) {
        seen.add(k);
        const r = out.get(k) ?? { san: k, lines: 0, next: 0 };
        r.lines++;
        if (next) r.next++;
        out.set(k, r);
      }
      next = false;
    }
  }
  return [...out.values()].map((r, i) => ({ r, i })).sort((a, b) => b.r.lines - a.r.lines || a.i - b.i).map((x) => x.r);
}

/**
 * Learning and reviewing a checklist line's lines (§5.267): their due moves reviewed as the queue
 * would (graded, by recall), then every line still holding a move never answered taught whole,
 * past the daily limit as Learn is; a known chapter's moves never reviewed asked. Paused lines
 * are left out. The planner sees only these lines, so a due move they share with other lines is
 * walked on one of them; never on an alternative's, which waits to be chosen (§5.335: the queue is told the
 * lines).
 */
export function branchPlan(index: RepertoireIndex, states: States, settings: TrainSettings, day: Day, lines: readonly Line[], scope: string | undefined, rankOf?: RankOf, cl?: Pick<ChecklistLines, 'noted'>): SessionPlan {
  const set = new Set(lines);
  // A line reached by a note brings its moves from its home on (§5.303), not its own way there.
  const cardsOf = (l: Line) => itemCards(cl, l);
  const cards = new Set(lines.flatMap(cardsOf));
  const queue = todaysQueue(index, states, settings, day, { ...(scope === undefined ? {} : { scope }), lines: set });
  const due = queue.due.filter((d) => cards.has(d.card) || index.pools?.pools.get(d.card)?.routes.some((r) => set.has(r.line)) === true);
  const known = knownCardsOf(index);
  // An alternative never chosen is learned by choosing it, not taught here (§5.283).
  const optional = optionalLines(index, (c) => statusOf(states.get(c)) !== 'fresh', (c) => states.get(c)?.suspended === true);
  const newLines = lines.filter((l) => !l.known && !l.paused && !optional.has(l) && cardsOf(l).some((c) => !known.has(c) && fresh(states.get(c))));
  const knownLines = lines.filter((l) => l.known && !l.paused && !optional.has(l) && cardsOf(l).some((c) => fresh(states.get(c))));
  return planSession({ ...index, lines: [...lines] }, { ...queue, due, later: [], newLines, newCards: [], knownLines, knownCards: [] }, states, rankOf);
}

/**
 * "Review all" on a checklist line's lines (§5.275): what `branchPlan` does (due moves, new lines),
 * then every other move already learned asked too, due or not, in the lines that hold it (each
 * walked to its end, or to the move never answered). A move asked early is recorded as any reviewed
 * move asked is (§5.106); pooled and suspended moves are left to their own reviews, and a line through a
 * choice's alternative is never walked (its branch is taken by choosing it on the main line's walk).
 */
export function branchAllPlan(index: RepertoireIndex, states: States, settings: TrainSettings, day: Day, lines: readonly Line[], scope: string | undefined, rankOf?: RankOf, cl?: ChecklistLines): SessionPlan {
  const base = branchPlan(index, states, settings, day, lines, scope, rankOf, cl);
  const handled = new Set<CardId>();
  for (const l of base.lines) {
    for (const c of l.ask) handled.add(c);
    for (const c of l.teach) handled.add(c);
    for (const w of l.ways ?? []) for (const c of w.cards) handled.add(c);
  }
  // An alternative is walked only by choosing it at the choice (§5.283, §5.293): a line through one is
  // never a walk of its own here, or its moves would be asked at the very position the main line asks
  // another (the owner, 2026-12-19: "I've been forced to play different moves at the same position").
  const optional = optionalLines(index, (c) => statusOf(states.get(c)) !== 'fresh', (c) => states.get(c)?.suspended === true);
  const extra: PlannedLine[] = [];
  for (const own of lines) {
    if (own.paused || optional.has(own)) continue;
    // A line reached by a note is walked by the note (§5.303): the line that ends in it, then this one
    // from its home on, its own way to the home neither walked nor asked.
    // Where the line that ends in the note is an alternative's, it is walked as it stands (§5.335).
    const noted = cl ? itemWalk(cl, own) : own;
    const line = noted.via?.parts.some((p) => optional.has(p.line)) ? own : noted;
    let end = line.path.length;
    line.cards.forEach((card, i) => {
      if (fresh(states.get(card))) end = Math.min(end, line.plies[i]!);
    });
    const ask: CardId[] = [];
    line.cards.forEach((card, i) => {
      if (line.plies[i]! >= end || handled.has(card) || ask.includes(card) || index.pools?.pooled.has(card)) return;
      const state = states.get(card);
      if (!state || state.suspended) return;
      ask.push(card);
    });
    if (!ask.length) continue;
    for (const c of ask) handled.add(c);
    extra.push({ kind: 'review', line, end, ask, teach: [] });
  }
  return { ...base, lines: [...base.lines, ...extra] };
}

/** How far a checklist line's lines are learned (§5.267): active lines, those still to learn, those due today, and paused; alternatives apart (§5.283, §5.292). */
export interface BranchProgress {
  lines: number;
  toLearn: number;
  due: number;
  learned: number;
  paused: number;
  optional: number;
  /** By chapter, in the index's order. */
  chapters: { sid: string; cid: string; lines: number; toLearn: number; due: number }[];
}

export function branchProgress(index: RepertoireIndex, states: States, settings: TrainSettings, day: Day, lines: readonly Line[], scope: string | undefined, cl?: Pick<ChecklistLines, 'noted'>): BranchProgress {
  // What a session over these lines (`branchPlan`) would not ask is not due here (§5.335): an alternative's
  // moves, held until it is chosen, and a noted line's own way to its home.
  const queue = todaysQueue(index, states, settings, day, { ...(scope === undefined ? {} : { scope }), lines: new Set(lines) });
  const cards = new Set(lines.flatMap((l) => itemCards(cl, l)));
  const held = new Set([...queue.heldByChoice, ...queue.due.filter((d) => !d.card.startsWith('q|') && !cards.has(d.card)).map((d) => d.card)]);
  const out: BranchProgress = { lines: 0, toLearn: 0, due: 0, learned: 0, paused: 0, optional: 0, chapters: [] };
  for (const c of chapterRows({ ...index, lines: [...lines] }, states, settings, day, scope, lineEnds(index), held)) {
    const active = c.lines.filter((r) => r.state !== 'paused' && !r.alternative);
    const toLearn = active.filter((r) => r.state === 'new').length;
    const withDue = c.lines.filter((r) => r.state !== 'paused' && r.state !== 'new' && r.state !== 'optional' && r.due > 0);
    // A line through a branch not active shares its due moves with the active one's, which is walked for them.
    const walked = withDue.filter((r) => !queue.off?.has(r.line));
    const due = (walked.length ? walked : withDue).length;
    out.lines += active.length;
    out.toLearn += toLearn;
    out.due += due;
    out.learned += active.length - toLearn;
    out.paused += c.paused;
    out.optional += c.optional;
    if (active.length) out.chapters.push({ sid: c.sid, cid: c.cid, lines: active.length, toLearn, due });
  }
  return out;
}
