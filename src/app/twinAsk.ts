// The look-alike beside a miss (PLAN.md §5.322): a wrong move that is ours in a look-alike he has learned, once
// put right, is asked for in both positions one after the other, the one where it was right first and then this
// one, with what differs marked. The session waits meanwhile; nothing is graded, and Skip ends it. A pair is
// asked once a session. Not in the checklist's own look-alike session, which asks them anyway.
import { effect, signal } from '@preact/signals';
import { Chess, type Position } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSan } from 'chessops/san';
import type { PositionKey } from '../core/chess/positionKey.ts';
import { parseUciMove, standardUci } from '../core/chess/uci.ts';
import { repertoireCard } from '../core/progress/cards.ts';
import { statusOf } from '../core/train/queue.ts';
import { markOf, type TwinMark } from '../core/train/twins.ts';
import type { MissReason } from './afterMiss.ts';
import { releaseHeld, session, twinHold, type SessionView } from './train.ts';

export interface TwinAsk {
  /** The first or the second position asked. */
  step: 1 | 2;
  position: Position;
  fen: string;
  /** Our move there, and in the other one. */
  ours: { uci: string; san: string };
  other: string;
  mark: TwinMark;
  /** At the second: why the first one's move was right there, as a session wrote it (§5.338). */
  text?: string;
  /** `wrong`: a move played was not ours, which is shown; `right`: ours is on the board. */
  state: 'ask' | 'wrong' | 'right';
  /** The last wrong move, counted, for the board to flash it. */
  miss?: { uci: string; san: string; n: number };
}

export const twinAsk = signal<TwinAsk | undefined>(undefined);

/** Our move just played is seen, and its words begun, before the board changes. */
const BEFORE_MS = 1800;
/** The right move stands on the board before the next position comes. */
const AFTER_MS = 1100;

let pair: { steps: [TwinAsk, TwinAsk]; line: SessionView['line']; ply: number } | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let asked = new Set<string>();
let askedIn: SessionView['plan'] | undefined;
let misses = 0;

const later = (ms: number, then: () => void) => {
  clearTimeout(timer);
  timer = setTimeout(then, ms);
};

function stepAt(step: 1 | 2, key: PositionKey, uci: string, other: string, mark: TwinMark): TwinAsk | undefined {
  const setup = parseFen(`${key} 0 1`);
  const position = setup.isOk ? Chess.fromSetup(setup.value) : undefined;
  const move = position?.isOk ? parseUciMove(position.value, uci) : undefined;
  if (!position?.isOk || !move) return undefined;
  return { step, position: position.value, fen: makeFen(position.value.toSetup()), ours: { uci, san: makeSan(position.value, move) }, other, mark, state: 'ask' };
}

/** Our move found after the miss `r`: its look-alike asked, when there is one he has learned. */
export function offerTwin(r: MissReason, ours: string, s: SessionView): void {
  const look = r.reason.look;
  if (!look || s.of.kind === 'twins' || s.of.kind === 'play' || s.done || s.lastBy !== 'user' || pair) return;
  const state = s.data.states.get(repertoireCard(look.key, look.uci));
  if (!state || state.suspended || statusOf(state) === 'fresh') return;
  if (askedIn !== s.plan) [asked, askedIn] = [new Set(), s.plan];
  const id = [r.key, look.key].sort().join('|');
  if (asked.has(id)) return;
  const first = stepAt(1, look.key, look.uci, ours, markOf(r.key, look.key, r.side));
  const second = stepAt(2, r.key, ours, look.uci, markOf(look.key, r.key, r.side));
  if (!first || !second) return;
  asked.add(id);
  if (look.text) second.text = look.text;
  pair = { steps: [first, second], line: s.line, ply: s.path.length };
  twinHold.value = true;
  later(BEFORE_MS, () => (twinAsk.value = first));
}

/** Skipped, or both answered: the session goes on. */
export function endTwin(): void {
  if (!pair) return;
  clearTimeout(timer);
  pair = undefined;
  twinAsk.value = undefined;
  twinHold.value = false;
  releaseHeld();
}

/** Our move shown by its arrow, as a wrong move shows it. */
export function hintTwin(): void {
  const at = twinAsk.peek();
  if (at?.state === 'ask') twinAsk.value = { ...at, state: 'wrong' };
}

/** A move played in the position asked. */
export function playTwin(uci: string): void {
  const at = twinAsk.peek();
  if (!at || at.state === 'right') return;
  const move = parseUciMove(at.position, uci);
  if (!move) return;
  uci = standardUci(at.position, move);
  if (uci !== at.ours.uci) {
    twinAsk.value = { ...at, state: 'wrong', miss: { uci, san: makeSan(at.position, move), n: ++misses } };
    return;
  }
  const position = at.position.clone();
  position.play(move);
  const { miss: _, ...rest } = at;
  twinAsk.value = { ...rest, position, fen: makeFen(position.toSetup()), state: 'right' };
  later(AFTER_MS, () => (at.step === 1 && pair ? (twinAsk.value = pair.steps[1]) : endTwin()));
}

// The session left, its line skipped or our move taken back as a misclick: the look-alike goes with it.
effect(() => {
  const s = session.value;
  if (pair && (!s || s.done || s.line !== pair.line || s.path.length !== pair.ply)) endTwin();
});
