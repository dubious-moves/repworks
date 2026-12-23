// The review's mistakes deepened in the background (PLAN.md §5.288; the owner, 2026-12-15: "start
// the analysis deepening earlier, but only save it if the user saves the mistake"). Once a practice
// game's review is open, each position where the user gave up more than 2 points is searched to
// depth 24 at MultiPV 5, one at a time, the one looked at first, behind every other search and
// stopped for any (`analyseForGrade`'s background). Nothing is written until the mistake is saved:
// then the analysis as it stands goes into the saved item, and once it ends deeper the item is
// saved again with it. A position not saved is dropped when the review closes; a saved one goes on.
import { signal } from '@preact/signals';
import { deeper, deepOf, DEEP, type DeepEval } from '../core/games/deep.ts';
import type { MistakeItem } from '../core/games/extract.ts';
import { gameCard } from '../core/progress/cards.ts';
import { positionOf } from '../core/storm/walk.ts';
import { stockfishShort } from '../platform/stockfish.ts';
import { recordSaved, savedDeck } from './games.ts';
import { analyseForGrade, backgroundSoFar, dropBackground, gradedBy, type EngineAnswer } from './stormEngine.ts';

export interface DeepState {
  deep?: DeepEval;
  /** Searching now, or waiting its turn. */
  busy: boolean;
}

/** Each position's analysis so far, by FEN (redrawn as it deepens). */
export const deepening = signal<ReadonlyMap<string, DeepState>>(new Map());

/** The positions still to search, in order; the one searched now; the saved items each is kept in. */
let wanted: string[] = [];
let current: string | undefined;
const savedAs = new Map<string, MistakeItem>();
/** The positions the review asked for (the rest are saved ones that go on after it). */
let review = new Set<string>();

const engineName = (): string => stockfishShort(gradedBy());

function setState(fen: string, patch: Partial<DeepState>): void {
  const m = new Map(deepening.peek());
  const was = m.get(fen) ?? { busy: false };
  m.set(fen, { ...was, ...patch });
  deepening.value = m;
}

function note(fen: string, a: EngineAnswer | null | undefined): void {
  const pos = positionOf(fen);
  if (!a || !pos) return;
  const d = deepOf(a.lines, pos.turn, engineName());
  if (deeper(deepening.peek().get(fen)?.deep, d)) setState(fen, { deep: d! });
}

/** The analysis of `fen` so far, if any: to this moment when it is the one searched now. */
export function deepFor(fen: string): DeepEval | undefined {
  if (current === fen) note(fen, backgroundSoFar(fen));
  return deepening.peek().get(fen)?.deep;
}

/** The review's positions to deepen, the most given up first; those no longer asked for (and not saved) dropped. */
export function deepenAll(fens: readonly string[]): void {
  const next = new Set(fens);
  for (const f of review) if (!next.has(f) && !savedAs.has(f)) forget(f);
  review = next;
  for (const f of fens) if (!wanted.includes(f) && f !== current && !isDone(f)) wanted.push(f);
  for (const f of wanted) setState(f, { busy: true });
  void pump();
}

/** The position looked at goes first: the one under way, if another, waits its turn again. */
export function preferDeep(fen: string): void {
  if (!review.has(fen) || isDone(fen) || current === fen) return;
  wanted = [fen, ...wanted.filter((f) => f !== fen)];
  if (current) {
    const was = current;
    note(was, backgroundSoFar(was));
    wanted.splice(1, 0, was);
    dropBackground(was);
  } else void pump();
}

/** The review closed: positions not saved are dropped; saved ones are searched on. */
export function stopDeepening(): void {
  for (const f of review) if (!savedAs.has(f)) forget(f);
  review = new Set();
}

/** A mistake saved from the review: its analysis so far with it, and saved again once it is deeper (§5.288). */
export function withDeep(item: MistakeItem): MistakeItem {
  const d = deepFor(item.fenBefore);
  if (!isDone(item.fenBefore)) savedAs.set(item.fenBefore, item);
  return d ? { ...item, deep: d } : item;
}

const finished = new Set<string>();
const isDone = (fen: string): boolean => finished.has(fen);

function forget(fen: string): void {
  wanted = wanted.filter((f) => f !== fen);
  finished.delete(fen);
  savedAs.delete(fen);
  if (current === fen) dropBackground(fen);
  const m = new Map(deepening.peek());
  m.delete(fen);
  deepening.value = m;
}

async function pump(): Promise<void> {
  if (current || !wanted.length) return;
  const fen = wanted.shift()!;
  current = fen;
  setState(fen, { busy: true });
  // Its progress read while it runs: kept as it deepens, so a stop or a save has the last depth.
  const timer = setInterval(() => note(fen, backgroundSoFar(fen)), 2000);
  const a = await analyseForGrade(fen, DEEP.lines, DEEP.depth, DEEP.movetime, undefined, 'background');
  clearInterval(timer);
  note(fen, a);
  if (current === fen) current = undefined;
  // Ended by itself (not taken off for another position): done at the depth it reached. No answer
  // at all (the engine gone or its searches cancelled): left as it stood, not asked again.
  const off = wanted.includes(fen) || !deepening.peek().has(fen);
  if (!off) {
    if (a) finished.add(fen);
    setState(fen, { busy: false });
    await resave(fen);
  }
  void pump();
}

/** A saved mistake's item saved again with the analysis, when deeper than the one it holds. */
async function resave(fen: string): Promise<void> {
  const item = savedAs.get(fen);
  savedAs.delete(fen);
  const d = deepFor(fen);
  if (!item || !d) return;
  const now = savedDeck.peek().find((x): x is MistakeItem => x.kind === 'mistake' && x.pid === item.pid);
  if (!now || !deeper(now.deep, d)) return;
  await recordSaved(gameCard(now.pid), { ...now, deep: d }, 'normal');
  if (!review.has(fen)) forget(fen);
}
