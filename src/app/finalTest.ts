// The final test (PLAN.md §5.321) over the training data: the test running (core/train/finalTest.ts), its
// timers and its events; and how much of what games ask for is known, for a checklist line, a chapter and a
// study (core/train/needed.ts). A test left half-way waits as it stood until its page is opened again, in
// this tab; another test started drops it.
import { signal } from '@preact/signals';
import { leaveOutKeys, leftOut } from '../core/games/leaveOut.ts';
import type { PositionKey } from '../core/chess/positionKey.ts';
import { testCard } from '../core/progress/cards.ts';
import { isDue } from '../core/train/browse.ts';
import { drawGames, FinalTestRun, type TestBranch, type TestCommand, type TestEffect, type TestResult, type TestView } from '../core/train/finalTest.ts';
import { neededAt, neededShare, reachOf, studyGraph, type NeededMove, type StudyGraph } from '../core/train/needed.ts';
import { moveMs, pausesOf } from './pace.ts';
import { recordEvent } from './state.ts';
import { decidingNow } from './time.ts';
import { branchEnd, dayOf, leaveOutAt, trainData, type TrainData } from './train.ts';

/** What a test, or a share, is of: a checklist line, or everything learned of the side. */
export interface TestOf {
  sid: string;
  side: 'white' | 'black';
  line?: readonly string[];
}

/* ---------------------------------------------------------------- the study */

const graphs = new WeakMap<TrainData, Map<string, StudyGraph>>();
/** A side of a study by position, once a reading of the data. Without a file of reply shares every reply is as likely. */
function graphOf(data: TrainData, of: TestOf): StudyGraph {
  let kept = graphs.get(data);
  if (!kept) graphs.set(data, (kept = new Map()));
  const k = `${of.sid}|${of.side}`;
  let graph = kept.get(k);
  if (!graph) {
    const file = data.replies.get(of.sid);
    kept.set(k, (graph = studyGraph(data.index, data.states, { sid: of.sid, side: of.side === 'white' ? 'w' : 'b' }, file?.ok ? file.value.positions : new Map())));
  }
  return graph;
}

/** The checklist line's end, with the opponent's moves it leaves out; none when a move of it is illegal. */
function branchAt(data: TrainData, of: TestOf & { line: readonly string[] }): TestBranch | undefined {
  const end = branchEnd(data, of);
  if (!end) return undefined;
  const keys = leaveOutKeys(leaveOutAt(data, of.sid, of.side, end.key));
  return { key: end.key, leavesOut: (san, next) => leftOut(keys, san, next) };
}

/* ------------------------------------------------------------ how much is known */

const shares = new WeakMap<TrainData, Map<string, NeededMove[]>>();
function neededBy(data: TrainData, of: TestOf): NeededMove[] {
  let kept = shares.get(data);
  if (!kept) shares.set(data, (kept = new Map()));
  const k = `${of.sid}|${of.side}|${of.line?.join(',') ?? ''}`;
  let moves = kept.get(k);
  if (!moves) {
    const graph = graphOf(data, of);
    const branch = of.line && branchAt(data, { ...of, line: of.line });
    moves = of.line && !branch ? [] : neededAt(graph, branch ? reachOf(graph, branch.key, (san, next) => branch.leavesOut(san, next)) : reachOf(graph));
    kept.set(k, moves);
  }
  return moves;
}

/**
 * Of the moves of ours that games ask for, the share known, each counted by how often it is met (0 to 1): below
 * a checklist line's end, in one chapter (`cid`), or in the whole study. Undefined without the study's file of
 * reply shares (`replies/<sid>.json`), or where no game comes.
 */
export function knownShare(data: TrainData, of: TestOf & { cid?: string }): number | undefined {
  if (!data.replies.get(of.sid)?.ok) return undefined;
  const all = neededBy(data, of);
  const inChapter = (key: PositionKey) => [...(data.index.positions.get(key)?.own.values() ?? [])].some((places) => places.some((o) => o.sid === of.sid && o.cid === of.cid));
  const moves = of.cid === undefined ? all : all.filter((m) => inChapter(m.key));
  return moves.length ? neededShare(moves) : undefined;
}

/** 0.457 as "46%", never 0% or 100% for what is not quite. */
export function percent(share: number): string {
  const p = Math.round(100 * share);
  return `${share > 0 && p === 0 ? '<1' : share < 1 && p === 100 ? 99 : p}%`;
}

/* --------------------------------------------------------------- the test */

export interface RunningTest {
  key: string;
  of: TestOf;
  view: TestView;
  result?: TestResult;
  /** Counts what happened, so that the board is set again after a move taken back. */
  tick: number;
}
export const finalTest = signal<RunningTest | undefined>(undefined);

let run: FinalTestRun | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
/** The wait running, or the one a page left with, to be waited again. */
let waiting: Extract<TestEffect, { type: 'wait' }> | undefined;

const keyOf = (of: TestOf) => testCard(of.sid, of.side, of.line ?? []);
/** A look at a mistake: long enough to see it and to say it was a misclick. */
const MISTAKE_MS = 2500;

function waitMs(what: 'move' | 'look' | 'mistake'): number {
  const look = pausesOf().lookMs ?? 2 * moveMs();
  return what === 'move' ? moveMs() : what === 'look' ? look : Math.max(MISTAKE_MS, look);
}

function wait(e: Extract<TestEffect, { type: 'wait' }>): void {
  clearTimeout(timer);
  waiting = e;
  timer = setTimeout(() => {
    waiting = undefined;
    send({ type: 'tick', id: e.id, now: Date.now() });
  }, waitMs(e.for));
}

function send(c: TestCommand): void {
  const s = finalTest.peek();
  if (!run || !s) return;
  const effects = run.send(c);
  // A misclick, or a move that answers: nothing waits but what comes of it.
  if (c.type === 'misclick') {
    clearTimeout(timer);
    waiting = undefined;
  }
  let result = s.result;
  for (const e of effects) {
    if (e.type === 'wait') wait(e);
    else if (e.type === 'record') void recordEvent({ t: new Date().toISOString(), ...e.event });
    else {
      result = e.result;
      if (result.games) void recordEvent({ t: new Date().toISOString(), k: 'test', card: keyOf(s.of), g: result.games, ok: result.clean, x: result.missed.map((m) => m.card) });
    }
  }
  finalTest.value = { ...s, view: run.view, tick: s.tick + 1, ...(result ? { result } : {}) };
}

/** Its page opened: the test left half-way goes on, else a new one starts. */
export function openFinalTest(of: TestOf): void {
  if (finalTest.peek()?.key === keyOf(of)) {
    if (waiting) wait(waiting);
    return;
  }
  startFinalTest(of);
}

/** A new test: its games drawn now, from what is learned now. */
export function startFinalTest(of: TestOf): void {
  const data = trainData.peek();
  if (!data) return;
  clearTimeout(timer);
  waiting = undefined;
  const graph = graphOf(data, of);
  const branch = of.line && branchAt(data, { ...of, line: of.line });
  const day = dayOf(decidingNow());
  run = new FinalTestRun({
    graph,
    games: of.line && !branch ? [] : drawGames(graph, branch, Math.random),
    random: Math.random,
    // A route pool's card is reviewed through its pool alone (§5.260).
    due: (card) => !data.index.pools?.pooled.has(card) && isDue(data.states.get(card), data.settings, day),
    alternatives: data.alternatives,
    suspended: (card) => data.states.get(card)?.suspended === true,
  });
  finalTest.value = { key: keyOf(of), of, view: run.view, tick: 0 };
  send({ type: 'start', now: Date.now() });
}

/** Its page left: nothing moves on until it is opened again. */
export function leaveFinalTest(): void {
  clearTimeout(timer);
}

/** From the checklist: a test that ended is not shown again, one left half-way goes on. */
export function forgetFinished(): void {
  if (finalTest.peek()?.result) finalTest.value = undefined;
}

export const testMove = (uci: string): void => send({ type: 'move', uci, now: Date.now() });
export const testMisclick = (): void => send({ type: 'misclick', now: Date.now() });
