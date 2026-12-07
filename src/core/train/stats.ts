// Progress (PLAN.md §5.122): what the log says about the training, for the progress page.
// - Recall: each repertoire answer with the recall FSRS predicted for it (its retrievability at
//   that moment, from the card's state before), so the share answered right can be set against
//   what the scheduler expected, early reviews (§5.106) included. A move's first answer, after
//   teaching or in a known chapter, has no prediction and is counted apart.
// - Moves: how many are not started, in learning, young, and mature (stability of 21 days or
//   more, Anki's line for a mature card).
// - Chapters: each one's predicted recall now (the mean over its reviewed moves) and its answers
//   in the window, the weakest first.
// - Missed: the moves answered wrong twice or more in the window.
// - Workload: the reviews due on each of the coming days, the moves known now answered right each
//   time (new moves left out); and the minutes trained on each past day, from the gaps between
//   answers (a gap of more than five minutes is a break).
// - The habit (§5.167): the same days over half a year and more, as runs of days in a row and a
//   calendar's shades.
// Core has no clock or calendar: the app passes in now, the window's start and the days.
import type { CardId } from '../progress/cards.ts';
import { DEFAULT_PARAMS, newCard, retrievability, review, type FsrsCard, type FsrsParams } from '../progress/fsrs.ts';
import type { CardState, DeviceEvent } from '../progress/replay.ts';
import type { RepertoireIndex } from '../repertoire/index.ts';
import { heldCards } from './paused.ts';
import { dueAt, recallAt, statusOf } from './queue.ts';
import type { TrainSettings } from './settings.ts';

const DAY_MS = 86_400_000;
/** A gap between answers longer than this is a break, not training. */
export const BREAK_MS = 5 * 60_000;
/** Stability, in days, from which a move counts as mature. */
export const MATURE_DAYS = 21;

export interface Answer {
  t: number;
  right: boolean;
  /** The move's first answer: nothing predicted it. */
  first: boolean;
  /** FSRS's predicted recall at the answer (0–1); undefined for a first answer. */
  predicted?: number;
  /** The wrong moves tried, in UCI. */
  wrong: readonly string[];
}

/** A card's answers, folded as the replay folds a repertoire card (review and forget). */
export function answersOf(events: readonly DeviceEvent[], params: FsrsParams = DEFAULT_PARAMS): Answer[] {
  const out: Answer[] = [];
  let card: FsrsCard = newCard();
  for (const { event, t } of events) {
    if (event?.k === 'forget') card = newCard();
    if (event?.k !== 'review') continue;
    const answer: Answer = {
      t,
      right: event.g > 1,
      first: card.state === 0 || card.lastReview === undefined,
      wrong: event.w ?? [],
    };
    if (!answer.first) answer.predicted = retrievability(Math.max(0, (t - card.lastReview!) / DAY_MS), card.stability);
    out.push(answer);
    card = review(card, event.g, t, params);
  }
  return out;
}

export interface Tally {
  answers: number;
  right: number;
  /** The sum of the predicted recalls: the answers right FSRS expected. */
  expected: number;
}

export interface Band extends Tally {
  /** Predicted recall from (inclusive) and to (exclusive), 0–1. */
  from: number;
  to: number;
}

export interface Moves {
  total: number;
  fresh: number;
  learning: number;
  young: number;
  mature: number;
  suspended: number;
  /** On paused lines only (§5.70). */
  paused: number;
}

export interface ChapterProgress {
  sid: string;
  cid: string;
  moves: number;
  /** Taught or reviewed. */
  started: number;
  /** The mean predicted recall now of its reviewed moves; undefined when none is. */
  recall?: number;
  /** Answers in the window, first answers included. */
  answers: number;
  right: number;
}

export interface Missed {
  card: CardId;
  misses: number;
  answers: number;
  /** The latest miss. */
  last: number;
  /** The moves tried at the latest miss, in UCI. */
  wrong: readonly string[];
}

export interface Span {
  start: number;
  end: number;
}

export interface DayWork extends Span {
  minutes: number;
  answers: number;
  taught: number;
}

export interface ProgressStats {
  moves: Moves;
  /** Answers since the window's start, but first answers. */
  recent: Tally;
  /** Every answer but first answers. */
  all: Tally;
  /** First answers since the window's start. */
  firsts: { answers: number; right: number };
  /** Every answer but first answers, by predicted recall. */
  bands: Band[];
  /** Started chapters, the lowest recall first, then those not started, in the index's order. */
  chapters: ChapterProgress[];
  /** Moves missed twice or more since the window's start: the most misses first. */
  missed: Missed[];
  /** Reviews due on each day ahead; the first day takes the overdue ones too. */
  forecast: (Span & { due: number })[];
  days: DayWork[];
}

export interface ProgressOptions {
  now: number;
  /** The window's start (the app's: 30 days back). */
  since: number;
  /** The days ahead, today first, for the forecast. */
  ahead: readonly Span[];
  /** The days past, today last, for the minutes. */
  past: readonly Span[];
  params?: FsrsParams;
}

const BANDS: readonly [number, number][] = [
  [0, 0.7],
  [0.7, 0.85],
  [0.85, 0.95],
  [0.95, 1.01],
];

const tally = (): Tally => ({ answers: 0, right: 0, expected: 0 });
function count(t: Tally, a: Answer): void {
  t.answers++;
  if (a.right) t.right++;
  t.expected += a.predicted ?? 0;
}
/** The span `t` falls in, of spans in time order that don't overlap; -1 when in none. */
export function spanOf(spans: readonly Span[], t: number): number {
  let lo = 0;
  let hi = spans.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (spans[mid]!.start <= t) lo = mid;
    else hi = mid - 1;
  }
  const s = spans[lo];
  return s && t >= s.start && t < s.end ? lo : -1;
}

/** A day's work: its answers and the new moves taught. A day with any is a day trained. */
export const workOf = (d: DayWork): number => d.answers + d.taught;

export interface Runs {
  /**
   * The days trained in a row up to today. Today counts once it has work; with none yet, the run
   * up to yesterday still stands.
   */
  current: number;
  /** The longest run of the days given. */
  longest: number;
  /** Whether today (the last day) has work. */
  today: boolean;
}

/** The runs of days trained in `days`, consecutive days in time order with today last (§5.167). */
export function runsOf(days: readonly DayWork[]): Runs {
  let longest = 0;
  let run = 0;
  for (const d of days) {
    run = workOf(d) > 0 ? run + 1 : 0;
    if (run > longest) longest = run;
  }
  const today = days.length > 0 && workOf(days[days.length - 1]!) > 0;
  let current = run;
  if (!today) {
    current = 0;
    for (let i = days.length - 2; i >= 0 && workOf(days[i]!) > 0; i--) current++;
  }
  return { current, longest, today };
}

/** The steps a calendar's day is shaded in: 0 for no work, then the thirds of the busiest day's. */
export const SHADES = 4;

/** A day's shade: 0 with no work; 1 to 3 by the third of the busiest day's work it falls in. */
export function shadeOf(work: number, busiest: number): number {
  if (!(work > 0)) return 0;
  return Math.min(SHADES - 1, Math.max(1, Math.ceil(((SHADES - 1) * work) / Math.max(work, busiest))));
}

/** The most work a shade holds when the busiest day's is `busiest`: `shadeOf`'s bounds, for a legend. */
export const shadeTop = (shade: number, busiest: number): number => (shade <= 0 ? 0 : Math.floor((shade * busiest) / (SHADES - 1)));

export interface AheadOptions {
  now: number;
  /** The days ahead, today first. */
  ahead: readonly Span[];
  params: FsrsParams;
}

/**
 * One move's reviews in the days ahead, added to `forecast`: due at `at` in state `card`, answered
 * right on its day (a day late counts on the first day), and again each time it comes back.
 */
export function addReviews(forecast: (Span & { due: number })[], card: FsrsCard, at: number | undefined, now: number, params: FsrsParams, weight = 1): void {
  const last = forecast.length ? forecast[forecast.length - 1]!.end : now;
  let c = card;
  while (at !== undefined && at < last) {
    const i = Math.max(
      0,
      forecast.findIndex((d) => at! < d.end),
    );
    forecast[i]!.due += weight;
    const t = Math.max(at, forecast[i]!.start, now);
    c = review(c, 3, t, params);
    at = c.due;
  }
}

/**
 * The forecast: the reviews due on each day ahead from the moves started now, each answered right
 * on its day and counted again when it comes back within them; the first day takes the overdue
 * ones. Suspended moves and those on paused lines only are left out, and new moves.
 */
export function reviewsAhead(index: RepertoireIndex, states: ReadonlyMap<string, CardState>, settings: TrainSettings, options: AheadOptions): (Span & { due: number })[] {
  const held = heldCards(index);
  const forecast = options.ahead.map((s) => ({ start: s.start, end: s.end, due: 0 }));
  for (const card of index.cards.keys()) {
    const state = states.get(card);
    if (!state || state.suspended || held.has(card)) continue;
    addReviews(forecast, state.card, dueAt(state, settings), options.now, options.params);
  }
  return forecast;
}

export function progressStats(
  index: RepertoireIndex,
  states: ReadonlyMap<string, CardState>,
  eventsOf: (card: string) => readonly DeviceEvent[],
  settings: TrainSettings,
  options: ProgressOptions,
): ProgressStats {
  const { now, since, ahead, past } = options;
  const params = options.params ?? {
    ...DEFAULT_PARAMS,
    retention: settings.retention,
  };
  const held = heldCards(index);

  const moves: Moves = {
    total: 0,
    fresh: 0,
    learning: 0,
    young: 0,
    mature: 0,
    suspended: 0,
    paused: 0,
  };
  const recent = tally();
  const all = tally();
  const firsts = { answers: 0, right: 0 };
  const bands: Band[] = BANDS.map(([from, to]) => ({ from, to, ...tally() }));
  const missed: Missed[] = [];
  const answersByCard = new Map<CardId, Answer[]>();
  const recallNow = new Map<CardId, number>();
  const times: { t: number; taught: boolean }[] = [];

  for (const card of index.cards.keys()) {
    const state = states.get(card);
    moves.total++;
    const status = statusOf(state);
    if (state?.suspended) moves.suspended++;
    else if (held.has(card)) moves.paused++;
    else if (status === 'fresh') moves.fresh++;
    else if (status === 'learning') moves.learning++;
    else if (state!.card.stability >= MATURE_DAYS) moves.mature++;
    else moves.young++;
    if (status === 'review' && !state!.suspended) recallNow.set(card, recallAt(state!, now));

    const events = eventsOf(card);
    for (const { event, t } of events) if (event?.k === 'review' || event?.k === 'taught') times.push({ t, taught: event.k === 'taught' });
    const answers = answersOf(events, params);
    if (answers.length === 0) continue;
    answersByCard.set(card, answers);
    let misses = 0;
    let inWindow = 0;
    let lastMiss: Answer | undefined;
    for (const a of answers) {
      const recentOne = a.t >= since && a.t <= now;
      if (a.first) {
        if (recentOne) {
          firsts.answers++;
          if (a.right) firsts.right++;
        }
      } else {
        count(all, a);
        if (recentOne) count(recent, a);
        const band = bands.find((b) => a.predicted! >= b.from && a.predicted! < b.to);
        if (band) count(band, a);
      }
      if (!recentOne) continue;
      inWindow++;
      if (!a.right) {
        misses++;
        lastMiss = a;
      }
    }
    if (misses >= 2)
      missed.push({
        card,
        misses,
        answers: inWindow,
        last: lastMiss!.t,
        wrong: lastMiss!.wrong,
      });
  }
  missed.sort((a, b) => b.misses - a.misses || b.misses / b.answers - a.misses / a.answers || b.last - a.last);

  // Chapters: their cards from their lines, each once.
  const byChapter = new Map<string, { sid: string; cid: string; cards: Set<CardId> }>();
  for (const line of index.lines) {
    const key = `${line.sid}/${line.cid}`;
    let c = byChapter.get(key);
    if (!c) byChapter.set(key, (c = { sid: line.sid, cid: line.cid, cards: new Set() }));
    for (const card of line.cards) c.cards.add(card);
  }
  const chapters: ChapterProgress[] = [];
  for (const { sid, cid, cards } of byChapter.values()) {
    const ch: ChapterProgress = {
      sid,
      cid,
      moves: cards.size,
      started: 0,
      answers: 0,
      right: 0,
    };
    let sum = 0;
    let reviewed = 0;
    for (const card of cards) {
      if (statusOf(states.get(card)) !== 'fresh') ch.started++;
      const r = recallNow.get(card);
      if (r !== undefined) {
        sum += r;
        reviewed++;
      }
      for (const a of answersByCard.get(card) ?? []) {
        if (a.t < since || a.t > now) continue;
        ch.answers++;
        if (a.right) ch.right++;
      }
    }
    if (reviewed > 0) ch.recall = sum / reviewed;
    chapters.push(ch);
  }
  const order = new Map(chapters.map((c, i) => [c, i]));
  chapters.sort((a, b) => (a.recall === undefined ? 1 : 0) - (b.recall === undefined ? 1 : 0) || (a.recall ?? 0) - (b.recall ?? 0) || order.get(a)! - order.get(b)!);

  const forecast = reviewsAhead(index, states, settings, { now, ahead, params });

  // The minutes: the gaps between answers (and moves taught) under a break, on the later one's day.
  times.sort((a, b) => a.t - b.t);
  const days: DayWork[] = past.map((s) => ({
    start: s.start,
    end: s.end,
    minutes: 0,
    answers: 0,
    taught: 0,
  }));
  times.forEach(({ t, taught }, i) => {
    const d = days[spanOf(days, t)];
    if (!d) return;
    if (taught) d.taught++;
    else d.answers++;
    const gap = i > 0 ? t - times[i - 1]!.t : Infinity;
    if (gap <= BREAK_MS) d.minutes += gap / 60_000;
  });

  return {
    moves,
    recent,
    all,
    firsts,
    bands,
    chapters,
    missed,
    forecast,
    days,
  };
}

/** How far a study is learned (§5.167): its moves by stage, suspended and paused-only ones left out. */
export interface StudyMoves {
  /** The moves counted: mature, young and not started. */
  total: number;
  /** Stability of `MATURE_DAYS` or more. */
  mature: number;
  /** Started and not yet mature: reviewed, or taught and waiting for the first review. */
  young: number;
  fresh: number;
}

/**
 * Each repertoire study's moves by stage, from the states already replayed: one pass over the
 * index. A move played in two studies counts in both; a suspended move, and one on paused lines
 * only, in neither, as the progress page's Moves leave them out.
 */
export function studyMoves(index: RepertoireIndex, states: ReadonlyMap<string, CardState>): Map<string, StudyMoves> {
  const held = heldCards(index);
  const out = new Map<string, StudyMoves>();
  for (const [card, places] of index.cards) {
    const own = states.get(card);
    if (own?.suspended || held.has(card)) continue;
    // A pooled move once taught is as far on as its pool (§5.260).
    const pool = index.pools?.pooled.get(card);
    const state = pool && statusOf(own) !== 'fresh' ? (states.get(pool) ?? own) : own;
    const status = statusOf(state);
    const stage = status === 'fresh' ? 'fresh' : status === 'review' && state!.card.stability >= MATURE_DAYS ? 'mature' : 'young';
    for (const sid of new Set(places.map((p) => p.sid))) {
      let m = out.get(sid);
      if (!m) out.set(sid, (m = { total: 0, mature: 0, young: 0, fresh: 0 }));
      m.total++;
      m[stage]++;
    }
  }
  return out;
}
