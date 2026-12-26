// The lesson player's state (PLAN.md §5.304): which step is shown and how each "your move" step was
// answered. Forward waits at a "your move" step until it is answered right or shown; back never waits.
// The lesson is finished when its last step is reached with nothing left to answer there. The two keys of
// show and grade step it too (PLAN.md §5.336, `press`): no move played, the answer shown and then told
// known or missed. Pure.
import { gradeAsk, type AskVerdict, type Lesson, type LessonStep } from './lesson.ts';

export interface AskState {
  /** Moves tried. */
  tries: number;
  /** Right on the first try: set at the first try (or false when shown before one). */
  firstOk?: boolean;
  /** The first move played, standard UCI. */
  firstUci?: string;
  solved: boolean;
  /** The answer shown (Show, or given up). */
  shown: boolean;
  /** Shown by show and grade's key before any try: whether it was known is still to be told, and the step waits for it. */
  waits?: true;
}

export interface PlayerState {
  at: number;
  asks: ReadonlyMap<number, AskState>;
}

export const startPlayer = (at = 0): PlayerState => ({ at, asks: new Map() });

/** Whether a step lets the lesson go on: no "your move", or answered right, or shown (and told known or missed, where that is asked). */
export function stepOpen(lesson: Lesson, s: PlayerState, i: number): boolean {
  const step = lesson.steps[i];
  if (!step?.ask) return true;
  const a = s.asks.get(i);
  return !!a && (a.solved || a.shown) && !a.waits;
}

export const canForward = (lesson: Lesson, s: PlayerState): boolean => s.at < lesson.steps.length - 1 && stepOpen(lesson, s, s.at);
export const canBack = (s: PlayerState): boolean => s.at > 0;

export function forward(lesson: Lesson, s: PlayerState): PlayerState {
  return canForward(lesson, s) ? { ...s, at: s.at + 1 } : s;
}
export function back(s: PlayerState): PlayerState {
  return canBack(s) ? { ...s, at: s.at - 1 } : s;
}
/** Straight to a step: only as far as the first "your move" step not yet answered. */
export function goTo(lesson: Lesson, s: PlayerState, i: number): PlayerState {
  let at = Math.max(0, Math.min(i, lesson.steps.length - 1));
  for (let j = 0; j < at; j++) {
    if (!stepOpen(lesson, s, j)) {
      at = j;
      break;
    }
  }
  return { ...s, at };
}

/** A move played at the step shown (standard UCI): graded; the first try is what the log keeps. */
export function answer(lesson: Lesson, s: PlayerState, uci: string): { state: PlayerState; verdict: AskVerdict; first: boolean } {
  const step = lesson.steps[s.at]!;
  const verdict = gradeAsk(step, uci);
  const was = s.asks.get(s.at) ?? { tries: 0, solved: false, shown: false };
  const first = was.tries === 0 && !was.shown;
  const next: AskState = { ...was, tries: was.tries + 1, solved: was.solved || verdict.kind === 'right' };
  if (first) {
    next.firstOk = verdict.kind === 'right';
    next.firstUci = uci;
  }
  const asks = new Map(s.asks);
  asks.set(s.at, next);
  return { state: { ...s, asks }, verdict, first };
}

/** The answer shown at the step shown: a miss when shown before it was found. */
export function reveal(s: PlayerState): PlayerState {
  const was = s.asks.get(s.at) ?? { tries: 0, solved: false, shown: false };
  const asks = new Map(s.asks);
  asks.set(s.at, { ...was, shown: true, ...(was.firstOk === undefined ? { firstOk: false } : {}) });
  return { ...s, asks };
}

/** What a press of show and grade's two keys did: the state after it, the word it gave on the step's answer, or that the lesson is over. */
export interface Pressed {
  state: PlayerState;
  /** The answer was shown by this press. */
  showed?: true;
  /** The step's answer told: known, or missed. What the log keeps, once a step. */
  told?: boolean;
  /** Pressed on at the finished lesson's last step: on to what follows it. */
  over?: true;
}

/**
 * Show and grade's two keys in a lesson (PLAN.md §5.336). `next`: a step on; at a "your move" not yet answered it
 * shows the answer, and the next press says it was known and goes on. `wrong`: a step back; at a "your move" not
 * yet answered it shows the answer and counts it missed, the step staying to be read; after the answer was
 * shown by `next` it says missed and goes on.
 */
export function press(lesson: Lesson, s: PlayerState, key: 'next' | 'wrong'): Pressed {
  const a = s.asks.get(s.at);
  if (a?.waits) {
    const { waits: _, ...rest } = a;
    const asks = new Map(s.asks).set(s.at, { ...rest, firstOk: key === 'next' });
    return { state: forward(lesson, { ...s, asks }), told: key === 'next' };
  }
  if (!stepOpen(lesson, s, s.at)) {
    // A move tried before has already said it: a miss.
    if (a?.tries) return { state: reveal(s), showed: true };
    if (key === 'wrong') return { state: reveal(s), showed: true, told: false };
    return { state: { ...s, asks: new Map(s.asks).set(s.at, { tries: 0, solved: false, shown: true, waits: true }) }, showed: true };
  }
  if (key === 'wrong') return { state: back(s) };
  return finished(lesson, s) ? { state: s, over: true } : { state: forward(lesson, s) };
}

/** "Your move" steps not right the first try, in this pass. */
export function misses(s: PlayerState): number {
  let n = 0;
  for (const a of s.asks.values()) if (a.firstOk === false) n++;
  return n;
}

/** At the last step with nothing left to answer there: the pass is done. */
export const finished = (lesson: Lesson, s: PlayerState): boolean => s.at === lesson.steps.length - 1 && stepOpen(lesson, s, s.at);

/** The position the board shows at a step: its `shown`, or after the right move once a "your move" is solved or shown. */
export function boardAt(step: LessonStep, a: AskState | undefined): { fen: string; lastMove?: readonly [string, string] } {
  if (step.ask && a && (a.solved || a.shown)) {
    const m = step.ask.moves[0]!;
    return { fen: step.end, lastMove: [m.uci.slice(0, 2), m.uci.slice(2, 4)] };
  }
  return { fen: step.shown, ...(step.lastMove ? { lastMove: step.lastMove } : {}) };
}

export type Pace = 'slow' | 'normal' | 'fast';
export const PACE_FACTOR: Record<Pace, number> = { slow: 1.5, normal: 1, fast: 0.65 };

/** How long autoplay rests on a step, read at an even pace: longer for more words and for a move to watch. */
export function stepMs(step: LessonStep, pace: Pace): number {
  const ms = 1800 + 55 * step.text.length + (step.move ? 700 : 0);
  return Math.round(ms * PACE_FACTOR[pace]);
}
