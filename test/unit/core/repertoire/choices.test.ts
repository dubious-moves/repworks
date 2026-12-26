// Alternative lines (PLAN.md §5.283): a chapter node with two moves of ours or more after it is a
// choice, one review item; the user picks the branch.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import type { NormalMove } from 'chessops/types';
import { positionKeyOf } from '../../../../src/core/chess/positionKey.ts';
import { standardUci } from '../../../../src/core/chess/uci.ts';
import { repertoireCard, type CardId } from '../../../../src/core/progress/cards.ts';
import { newCard, State } from '../../../../src/core/progress/fsrs.ts';
import type { CardState } from '../../../../src/core/progress/replay.ts';
import { parseChapterFile } from '../../../../src/core/pgn/parse.ts';
import { activeBranches, branchLines, choiceGroups, choiceId, isAlternative, isChoiceAt, optionalLines } from '../../../../src/core/repertoire/choices.ts';
import { indexStudies, type Line } from '../../../../src/core/repertoire/index.ts';
import { branchAllPlan, branchPlan, branchProgress, chapterRows, learnPlan, lineThrough, pickedPlan } from '../../../../src/core/train/browse.ts';
import { planSession } from '../../../../src/core/train/plan.ts';
import { todaysQueue, type Day } from '../../../../src/core/train/queue.ts';
import { DEFAULT_TRAIN } from '../../../../src/core/train/settings.ts';
import { Trainer, type TrainerCommand, type TrainerEffect } from '../../../../src/core/train/trainer.ts';
import type { Chapter } from '../../../../src/core/study/model.ts';
import { startPosition } from '../../../../src/core/study/tree.ts';
import { DAY } from '../../../support/reviewHistory.ts';

const HOUR = 3_600_000;
const start = Date.UTC(2026, 11, 12, 23);
const day: Day = { start, end: start + DAY, now: start + 9 * HOUR };

function chapter(cid: string, side: string, moves: string): Chapter {
  const parsed = parseChapterFile(`[Orientation "${side}"]\n\n${moves} *\n`, cid);
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.chapter;
}

function card(sans: string): CardId {
  const pos = Chess.default();
  const moves = sans.split(' ');
  for (const san of moves.slice(0, -1)) pos.play(parseSan(pos, san)!);
  return repertoireCard(positionKeyOf(pos), standardUci(pos, parseSan(pos, moves.at(-1)!) as NormalMove));
}

const reviewed = (due: number): CardState => ({
  card: { ...newCard(), state: State.review, stability: 3, difficulty: 5, reps: 1, lastReview: due - 3 * DAY, due },
  suspended: false,
  reviews: 1,
});
const notDue = reviewed(start + 5 * DAY);
const dueNow = reviewed(start - DAY);
const dueEarlier = reviewed(start - 3 * DAY);

const index = (...chapters: Chapter[]) => indexStudies([{ sid: 'Study001', kind: 'repertoire', chapters }]);
// A middlegame-like choice: 4. Ba4 or 4. Bxc6, each with an opponent's reply and a move of ours after it.
const RUY = '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 (4. Bxc6 dxc6 5. O-O) 4... Nf6 5. O-O';
const show = (lines: readonly Line[]) => lines.map((l) => l.path.join(' '));

test('a choice is a node of a chapter with two moves of ours after it; the opponent’s branches and two chapters are not', () => {
  const ix = index(chapter('Ruy', 'white', RUY), chapter('Other', 'white', '1. e4 e5 2. Bc4 (2... Nf6 3. d3) 2... Bc5'));
  const groups = [...choiceGroups(ix).values()];
  assert.deepEqual(groups.map((g) => [g.cid, g.path.join(' '), g.sans]), [['Ruy', 'e4 e5 Nf3 Nc6 Bb5 a6', ['Ba4', 'Bxc6']]]);
  assert.deepEqual(groups[0]!.crossings.map((c) => [c.san, c.at]), [['Ba4', 3], ['Bxc6', 3]]);
  assert.ok(isChoiceAt(ix, 'Study001', 'Ruy', ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']));
  // 2. Nf3 in one chapter and 2. Bc4 in another: separate chapters, not a choice (D3 as before).
  assert.ok(!isChoiceAt(ix, 'Study001', 'Ruy', ['e4', 'e5']));
  assert.ok(!isChoiceAt(ix, 'Study001', 'Other', ['e4', 'e5', 'Bc4']));
  // The first variation is the main move; the others are alternatives, only on the chapter's side.
  assert.equal(isAlternative(0, 2, 'white', 'white'), false);
  assert.equal(isAlternative(1, 2, 'white', 'white'), true);
  assert.equal(isAlternative(1, 2, 'black', 'white'), false);
});

test('the active branch: the main move’s once learned, whatever is due; the main move never learned, as before; nothing learned holds nothing', () => {
  const ix = index(chapter('Ruy', 'white', RUY));
  const learned = (states: Map<string, CardState>) => (c: CardId) => states.has(c);
  const dueOf = (states: Map<string, CardState>) => new Map([...states].filter(([, s]) => s.card.due! < day.end).map(([c, s]) => [c as CardId, s.card.due!]));
  const states = new Map<string, CardState>([...ix.cards.keys()].map((c) => [c, notDue]));
  states.set(card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O'), dueNow);
  // Ba4's branch learned, nothing due: it is active, and Bxc6's due O-O waits.
  let hold = activeBranches(ix, dueOf(states), learned(states));
  assert.deepEqual([...hold.active.values()], ['Ba4']);
  assert.deepEqual([...hold.held], [card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O')]);
  // Both branches due: the one due earliest is reviewed, the other held.
  states.set(card('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O'), dueEarlier);
  hold = activeBranches(ix, dueOf(states), learned(states));
  assert.deepEqual([...hold.active.values()], ['Ba4']);
  // The alternative due first: the main move's branch all the same, its home (the owner, 2026-12-17, §5.293:
  // "the main move should be the home branch and the alternatives shouldn't be proposed"). Was: Bxc6, the earliest.
  states.set(card('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O'), dueNow);
  states.set(card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O'), dueEarlier);
  hold = activeBranches(ix, dueOf(states), learned(states));
  assert.deepEqual([...hold.active.values()], ['Ba4']);
  assert.deepEqual([...hold.held], [card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O')]);
  // Walked today, the alternative stays the choice's for the day (§5.291).
  hold = activeBranches(ix, dueOf(states), learned(states), (c) => c === card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6'));
  assert.deepEqual([...hold.active.values()], ['Bxc6']);
  assert.deepEqual([...hold.held], [card('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O')]);
  // The main move suspended (played for the user): the next branch is the main one.
  hold = activeBranches(ix, dueOf(states), learned(states), undefined, (c) => c === card('e4 e5 Nf3 Nc6 Bb5 a6 Ba4'));
  assert.deepEqual([...hold.active.values()], ['Bxc6']);
  // The main move never learned, the alternative learned: the alternative is reviewed as before (the main move is new material).
  const altOnly = new Map<string, CardState>([[card('e4'), notDue], [card('e4 e5 Nf3'), notDue], [card('e4 e5 Nf3 Nc6 Bb5'), notDue], [card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6'), notDue], [card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O'), dueNow]]);
  hold = activeBranches(ix, dueOf(altOnly), learned(altOnly));
  assert.deepEqual([...hold.active.values()], ['Bxc6']);
  assert.equal(hold.held.size, 0);
  // A due move above the choice is never held.
  states.set(card('e4 e5 Nf3'), dueNow);
  assert.ok(!activeBranches(ix, dueOf(states), learned(states)).held.has(card('e4 e5 Nf3')));
  // A branch never learned is new material: it holds nothing, and the learned branch stays due.
  const fresh = new Map<string, CardState>([[card('e4'), notDue], [card('e4 e5 Nf3'), notDue], [card('e4 e5 Nf3 Nc6 Bb5'), notDue], [card('e4 e5 Nf3 Nc6 Bb5 a6 Ba4'), dueNow]]);
  hold = activeBranches(ix, dueOf(fresh), learned(fresh));
  assert.deepEqual([...hold.active.values()], ['Ba4']);
  assert.equal(hold.held.size, 0);
});

test('a move shared with a line outside the choice stays due; nested choices are decided deepest first', () => {
  // 5. O-O is in both branches here (after Ba4 Nf6 and after Bxc6 dxc6), and in another chapter by another order.
  const shared = index(chapter('Ruy', 'white', RUY), chapter('Other', 'white', '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Bxc6 dxc6 5. O-O f6'));
  const states = new Map<string, CardState>([...shared.cards.keys()].map((c) => [c, notDue]));
  const bxc6OO = card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O');
  const hold = activeBranches(shared, new Map([[bxc6OO, start - DAY]]), (c) => states.has(c));
  assert.ok(!hold.held.has(bxc6OO), 'the other chapter’s line reaches it with no choice: still due');

  // Nested: inside Ba4's branch, 5. O-O or 5. d3. d3's due move is held by the inner choice, so the
  // outer choice sees Ba4's branch with nothing due, and Bxc6's due move is held too.
  const nested = index(chapter('Ruy', 'white', '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 (4. Bxc6 dxc6 5. O-O) 4... Nf6 5. O-O (5. d3 b5 6. Bb3)'));
  const s2 = new Map<string, CardState>([...nested.cards.keys()].map((c) => [c, notDue]));
  const inner = card('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 d3 b5 Bb3');
  const outer = card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O');
  const h2 = activeBranches(nested, new Map([[inner, start - DAY], [outer, start - DAY]]), (c) => s2.has(c));
  assert.deepEqual(new Set(h2.held), new Set([inner, outer]));
});

test('the day’s queue leaves the held moves out and counts them; the plan walks the active branch only', () => {
  const ix = index(chapter('Ruy', 'white', RUY));
  const states = new Map<string, CardState>([...ix.cards.keys()].map((c) => [c, notDue]));
  states.set(card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O'), dueNow);
  const queue = todaysQueue(ix, states, { ...DEFAULT_TRAIN, newPerDay: 0 }, day);
  assert.deepEqual(queue.due, []);
  assert.deepEqual(queue.heldByChoice, [card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O')]);
  // Both due: one line through the choice, its branch the earlier due.
  states.set(card('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O'), dueNow);
  const q2 = todaysQueue(ix, states, { ...DEFAULT_TRAIN, newPerDay: 0 }, day);
  assert.equal(q2.heldByChoice.length, 1);
  assert.deepEqual(show(planSession(ix, q2, states).lines.map((l) => l.line)), ['e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O']);
  // An alternative never chosen is not new material once another branch is learned (the owner, 2026-12-13).
  const s3 = new Map<string, CardState>([[card('e4'), notDue], [card('e4 e5 Nf3'), notDue], [card('e4 e5 Nf3 Nc6 Bb5'), notDue], [card('e4 e5 Nf3 Nc6 Bb5 a6 Ba4'), notDue], [card('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O'), notDue]]);
  const q3 = todaysQueue(ix, s3, { ...DEFAULT_TRAIN, newPerDay: 20 }, day);
  assert.deepEqual(show(q3.newLines), []);
});

test('optional lines: an alternative never chosen; nothing learned, only the main move is new material', () => {
  const ix = index(chapter('Ruy', 'white', RUY));
  const learned = (states: Map<string, CardState>) => (c: CardId) => states.has(c);
  // Nothing learned: the main move's line is new material, the alternative optional.
  assert.deepEqual(show([...optionalLines(ix, learned(new Map()))]), ['e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O']);
  const q = todaysQueue(ix, new Map(), { ...DEFAULT_TRAIN, newPerDay: 20 }, day);
  assert.deepEqual(show(q.newLines), ['e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O']);
  // The alternative chosen (its first move learned), the main move never: the main move is still new material,
  // the choice's home (§5.293; was: optional too).
  const chosen = new Map<string, CardState>([[card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6'), notDue]]);
  assert.deepEqual(show([...optionalLines(ix, learned(chosen))]), ['e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O']);
  // The main move suspended: out of the choice (played for the user, never chosen), so the alternative is learned.
  const suspendedMain = (c: CardId) => c === card('e4 e5 Nf3 Nc6 Bb5 a6 Ba4');
  assert.deepEqual([...optionalLines(ix, learned(new Map()), suspendedMain)], []);
  // Both learned: the main move's line is not optional, the alternative's still is (§5.292): a move added
  // below the main move is new material, one added below the alternative is learned by choosing it.
  chosen.set(card('e4 e5 Nf3 Nc6 Bb5 a6 Ba4'), notDue);
  assert.deepEqual(show([...optionalLines(ix, learned(chosen))]), ['e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O']);
  // The line list says so: "optional", not new; Learn and the checklist's Learn leave it out.
  const rows = chapterRows(ix, new Map(), DEFAULT_TRAIN, day)[0]!.lines.map((r) => r.state);
  assert.deepEqual(rows, ['new', 'optional']);
  assert.deepEqual(show(learnPlan(ix, new Map(), 'Study001', 'Ruy').lines.map((l) => l.line)), ['e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O']);
  assert.deepEqual(show(branchPlan(ix, new Map(), DEFAULT_TRAIN, day, ix.lines, 'Study001').lines.map((l) => l.line)), ['e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O']);
  assert.equal(branchProgress(ix, new Map(), DEFAULT_TRAIN, day, ix.lines, 'Study001').toLearn, 1);
  // Picked by hand ("Train this line"), it is taught.
  const alt = ix.lines.find((l) => l.path.includes('Bxc6'))!;
  assert.ok(pickedPlan(ix, new Map(), DEFAULT_TRAIN, day, alt).lines[0]!.teach.includes(card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6')));
});

// ---- The trainer at a choice ----

const ruy = chapter('Ruy', 'white', RUY);
const ix = index(ruy);
const planned = (states: Map<string, CardState>) => planSession(ix, todaysQueue(ix, states, { ...DEFAULT_TRAIN, newPerDay: 20 }, day), states);
const uci = (sans: string) => card(sans).split('|').at(-1)!;

/** Runs a session to its end, answering each ask with `answer`; ticks every wait. */
function run(t: Trainer, answer: (path: readonly string[]) => string) {
  const effects: TrainerEffect[] = [];
  let now = day.now;
  let wait: { id: number; ms: number } | undefined;
  const send = (c: TrainerCommand) => {
    const out = t.send(c);
    effects.push(...out);
    for (const e of out) if (e.type === 'wait') wait = e;
  };
  send({ type: 'start', now });
  for (let guard = 0; guard < 500 && t.view.phase !== 'sessionDone'; guard++) {
    const phase = t.view.phase;
    if (phase === 'ask' || phase === 'teach' || phase === 'wrong' || phase === 'shown') {
      now += 1000;
      send({ type: 'move', uci: answer(t.view.path), now });
    } else if (phase === 'lineDone' && !wait) send({ type: 'next', now });
    else {
      const w = wait!;
      wait = undefined;
      now += w.ms;
      send({ type: 'tick', id: w.id, now });
    }
  }
  assert.equal(t.view.phase, 'sessionDone');
  return { effects, records: effects.flatMap((e) => (e.type === 'record' ? [e.event] : [])), plays: effects.flatMap((e) => (e.type === 'play' ? [`${e.by}:${e.san}`] : [])) };
}
const trainer = (states: Map<string, CardState>) => new Trainer({ index: ix, plan: planned(states), states, startOf: () => startPosition(ruy), paceMs: 600, lineStart: 'start' });
/** Plays the line's move, or `instead` at the choice. */
const answering = (states: Map<string, CardState>, t: () => Trainer, instead?: string) => (path: readonly string[]) => {
  if (instead && path.join(' ') === 'e4 e5 Nf3 Nc6 Bb5 a6') return uci(`e4 e5 Nf3 Nc6 Bb5 a6 ${instead}`);
  const line = t().view.line!.line;
  return uci([...path, line.path[path.length]!].join(' '));
};

test('trainer: the choice is asked though auto-play would play it, and not graded when the plan doesn’t need it', () => {
  // Both branches due, Ba4's first: the walk goes by Ba4.
  const states = new Map<string, CardState>([...ix.cards.keys()].map((c) => [c, notDue]));
  states.set(card('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O'), dueEarlier);
  states.set(card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O'), dueNow);
  const t = trainer(states);
  const { plays, records } = run(t, answering(states, () => t));
  assert.deepEqual(plays, ['auto:e4', 'opponent:e5', 'auto:Nf3', 'opponent:Nc6', 'auto:Bb5', 'opponent:a6', 'user:Ba4', 'opponent:Nf6', 'user:O-O']);
  assert.deepEqual(records.map((r) => r.k === 'review' && r.card), [card('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O')]);
});

test('trainer: the other branch, learned, is right: graded, followed to its end, the planned branch left for its turn', () => {
  // Both branches due, Ba4's first: the walk goes by Ba4.
  const states = new Map<string, CardState>([...ix.cards.keys()].map((c) => [c, notDue]));
  states.set(card('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O'), dueEarlier);
  states.set(card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O'), dueNow);
  const t = trainer(states);
  const { plays, records, effects } = run(t, answering(states, () => t, 'Bxc6'));
  assert.deepEqual(plays.slice(6), ['user:Bxc6', 'opponent:dxc6', 'user:O-O']);
  assert.ok(effects.some((e) => e.type === 'note' && e.note.kind === 'otherBranch' && e.note.san === 'Bxc6' && e.note.ok));
  // The choice was asked only to pick (not graded); Bxc6's O-O is reviewed (§5.106), Ba4's waits.
  assert.deepEqual(records.map((r) => r.k === 'review' && r.card), [card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O')]);
  // The next day, Bxc6's branch reviewed: the main move's branch is the choice's again, its due move asked (§5.293).
  const after = new Map(states);
  after.set(card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O'), notDue);
  assert.deepEqual(todaysQueue(ix, after, DEFAULT_TRAIN, day).due.map((d) => d.card), [card('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O')]);
});

test('trainer: a due choice answered by the other branch grades the move played; a branch never learned is chosen and taught', () => {
  const states = new Map<string, CardState>([...ix.cards.keys()].map((c) => [c, notDue]));
  states.set(card('e4 e5 Nf3 Nc6 Bb5 a6 Ba4'), dueEarlier);
  states.set(card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O'), dueNow);
  const t = trainer(states);
  const { records } = run(t, answering(states, () => t, 'Bxc6'));
  assert.deepEqual(records.map((r) => r.k === 'review' && [r.card, r.g]), [
    [card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6'), 3],
    [card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O'), 3],
  ]);
  // Bxc6's branch never learned: chosen all the same, and taught as the walk goes on (the owner's report,
  // 2026-12-13: a branch just added was met with "find it").
  const fresh = new Map(states);
  for (const c of [card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6'), card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O')]) fresh.delete(c);
  const t2 = new Trainer({ index: ix, plan: { lines: planned(fresh).lines.filter((l) => l.kind === 'review') }, states: fresh, startOf: () => startPosition(ruy), paceMs: 600, lineStart: 'start' });
  const r2 = run(t2, answering(fresh, () => t2, 'Bxc6'));
  assert.ok(!r2.effects.some((e) => e.type === 'note' && e.note.kind === 'alsoPlays'));
  assert.deepEqual(r2.plays.slice(6), ['user:Bxc6', 'opponent:dxc6', 'user:O-O']);
  assert.deepEqual(r2.records.map((r) => [r.k, r.card]), [
    ['taught', card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6')],
    ['taught', card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O')],
  ]);
  assert.ok(r2.effects.some((e) => e.type === 'note' && e.note.kind === 'taught' && e.note.san === 'Bxc6' && e.note.found && e.note.branch));
});

test('trainer: a line picked ("Train this line") offers its choices too; the other branch’s due moves are asked once chosen', () => {
  // Ba4's branch learned, nothing due; Bxc6's O-O due (held by the queue). Picked through Ba4 from the start.
  const states = new Map<string, CardState>([...ix.cards.keys()].map((c) => [c, notDue]));
  states.set(card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O'), dueNow);
  const line = lineThrough(ix, 'Study001', 'Ruy', ['e4'])!;
  assert.deepEqual(line.path.slice(6, 7), ['Ba4']);
  const plan = pickedPlan(ix, states, DEFAULT_TRAIN, day, line);
  assert.deepEqual(plan.held, [card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O')]);
  const make = () => new Trainer({ index: ix, plan, states, startOf: () => startPosition(ruy), paceMs: 600, lineStart: 'start', autoPlay: 'due' });
  // Its own branch: the choice is asked, nothing graded.
  const t1 = make();
  const r1 = run(t1, answering(states, () => t1));
  assert.deepEqual(r1.plays.slice(6), ['user:Ba4', 'opponent:Nf6', 'auto:O-O']);
  // The other branch: followed, and its due O-O asked and graded.
  const t2 = make();
  const r2 = run(t2, answering(states, () => t2, 'Bxc6'));
  assert.deepEqual(r2.plays.slice(6), ['user:Bxc6', 'opponent:dxc6', 'user:O-O']);
  assert.ok(r2.effects.some((e) => e.type === 'note' && e.note.kind === 'otherBranch' && e.note.san === 'Bxc6'));
  assert.deepEqual(r2.records.map((r) => r.k === 'review' && r.card), [card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O')]);
});

test('trainer: a new line walks its own branch: the choice is not offered there', () => {
  // Nothing learned: the main move's line is the day's new line, taught; the alternative waits for a choice.
  const states = new Map<string, CardState>();
  const t = trainer(states);
  const { plays } = run(t, answering(states, () => t));
  assert.deepEqual(plays, ['user:e4', 'opponent:e5', 'user:Nf3', 'opponent:Nc6', 'user:Bb5', 'opponent:a6', 'user:Ba4', 'opponent:Nf6', 'user:O-O']);
});

test('trainer: started at the first move needed, a line below a choice starts at the choice, for the user to pick', () => {
  const states = new Map<string, CardState>([...ix.cards.keys()].map((c) => [c, notDue]));
  states.set(card('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O'), dueEarlier);
  states.set(card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O'), dueNow);
  const t = new Trainer({ index: ix, plan: planned(states), states, startOf: () => startPosition(ruy), paceMs: 600, lineStart: 'first' });
  const { plays } = run(t, answering(states, () => t, 'Bxc6'));
  assert.deepEqual(plays, ['opponent:a6', 'user:Bxc6', 'opponent:dxc6', 'user:O-O']);
});

// "Back to the main line" (§5.290, the owner, 2026-12-16): an alternative taken at a choice is marked, and the walk can go
// back to the choice for the main line's move, from anywhere on the alternative until the next line.
test('trainer: an alternative taken is marked until the line’s end; back to the main line from the session’s end asks the main move', () => {
  const states = new Map<string, CardState>([...ix.cards.keys()].map((c) => [c, notDue]));
  states.set(card('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O'), dueEarlier);
  states.set(card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O'), dueNow);
  const t = trainer(states);
  const first = run(t, answering(states, () => t, 'Bxc6'));
  assert.ok(first.effects.some((e) => e.type === 'note' && e.note.kind === 'otherBranch' && e.note.san === 'Bxc6' && e.note.alternative));
  // The session's end, on the alternative: still marked, and back to the main line is offered.
  assert.deepEqual(t.view.offMain, { path: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Bxc6'] });
  const back = t.send({ type: 'backToMain', now: day.now + 60_000 });
  assert.deepEqual(back.filter((e) => e.type === 'takeback' || e.type === 'note'), [
    { type: 'takeback', path: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'] },
    { type: 'note', note: { kind: 'backToMain' } },
  ]);
  assert.equal(t.view.phase, 'ask');
  assert.equal(t.view.offMain, undefined);
  // The main line's move, then on to its end: Ba4's due O-O asked and graded; the session ends again.
  const out = [...t.send({ type: 'move', uci: uci('e4 e5 Nf3 Nc6 Bb5 a6 Ba4'), now: day.now + 61_000 })];
  for (let guard = 0; guard < 20 && (t.view.phase as string) !== 'sessionDone'; guard++) {
    const wait = [...out].reverse().find((e) => e.type === 'wait');
    if (t.view.phase === 'ask') out.push(...t.send({ type: 'move', uci: uci([...t.view.path, 'O-O'].join(' ')), now: day.now + 70_000 }));
    else if (wait?.type === 'wait') out.push(...t.send({ type: 'tick', id: wait.id, now: day.now + 65_000 }));
  }
  assert.equal(t.view.phase, 'sessionDone');
  assert.deepEqual(out.flatMap((e) => (e.type === 'play' ? [`${e.by}:${e.san}`] : [])), ['user:Ba4', 'opponent:Nf6', 'user:O-O']);
  assert.deepEqual(out.flatMap((e) => (e.type === 'record' && e.event.k === 'review' ? [e.event.card] : [])), [card('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O')]);
  assert.ok(!out.some((e) => e.type === 'note' && e.note.kind === 'otherBranch'));
});

test('trainer: back to the main line in the middle of the alternative: the opponent’s move waiting is dropped', () => {
  const states = new Map<string, CardState>([...ix.cards.keys()].map((c) => [c, notDue]));
  states.set(card('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O'), dueEarlier);
  states.set(card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O'), dueNow);
  const t = trainer(states);
  let wait: number | undefined;
  const send = (c: TrainerCommand) => {
    const out = t.send(c);
    for (const e of out) if (e.type === 'wait') wait = e.id;
    return out;
  };
  send({ type: 'start', now: day.now });
  for (let guard = 0; guard < 20 && t.view.phase !== 'ask'; guard++) send({ type: 'tick', id: wait!, now: day.now });
  assert.deepEqual(t.view.path, ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']);
  assert.equal(t.view.offMain, undefined);
  send({ type: 'move', uci: uci('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6'), now: day.now });
  assert.equal(t.view.phase, 'opponent');
  assert.ok(t.view.offMain);
  const stale = wait!;
  send({ type: 'backToMain', now: day.now });
  assert.deepEqual(t.view.path, ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']);
  // The opponent's dxc6, waiting, never comes.
  assert.deepEqual(t.send({ type: 'tick', id: stale, now: day.now }), []);
  assert.equal(t.view.phase, 'ask');
  // The alternative played again: marked again, and back once more.
  send({ type: 'move', uci: uci('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6'), now: day.now });
  assert.ok(t.view.offMain);
  send({ type: 'backToMain', now: day.now });
  send({ type: 'move', uci: uci('e4 e5 Nf3 Nc6 Bb5 a6 Ba4'), now: day.now });
  assert.equal(t.view.offMain, undefined);
  assert.equal(t.view.line!.line.path[6], 'Ba4');
});

test('trainer: the main move played where the walk planned an alternative is no alternative line', () => {
  // Bxc6's branch walked this morning (so the day's, §5.291): the walk goes by Bxc6; the user plays the main move Ba4.
  const states = new Map<string, CardState>([...ix.cards.keys()].map((c) => [c, notDue]));
  states.set(card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6'), { ...notDue, card: { ...notDue.card, lastReview: start + HOUR } });
  states.set(card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O'), dueEarlier);
  states.set(card('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O'), dueNow);
  const t = trainer(states);
  const { plays, effects } = run(t, answering(states, () => t, 'Ba4'));
  assert.deepEqual(plays.slice(6), ['user:Ba4', 'opponent:Nf6', 'user:O-O']);
  assert.ok(effects.some((e) => e.type === 'note' && e.note.kind === 'otherBranch' && e.note.san === 'Ba4' && !e.note.alternative));
  assert.equal(t.view.offMain, undefined);
  assert.deepEqual(t.send({ type: 'backToMain', now: day.now }), []);
});

test('an alternative stays one, learned or not (§5.292): out of Learn k/n and never new material, a line added below it too', () => {
  // His case: 9. Nf3 added beside 9. g4, chosen once in training (taught), then a line below it added.
  const ix = index(chapter('Ruy', 'white', '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 (4. Bxc6 dxc6 5. O-O f6 (5... Bg4 6. h3)) 4... Nf6 5. O-O'));
  const states = new Map<string, CardState>([...ix.cards.keys()].map((c) => [c, notDue]));
  states.delete(card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O Bg4 h3'));
  const rows = chapterRows(ix, states, DEFAULT_TRAIN, day)[0]!;
  // The main line learned and counted; the alternative's two lines apart: one learned, one with a move never answered.
  assert.deepEqual(rows.lines.map((r) => [r.line.path.at(-1), r.state, r.alternative ?? false]), [
    ['O-O', 'learned', false],
    ['f6', 'learned', true],
    ['h3', 'optional', true],
  ]);
  assert.deepEqual([rows.learned, rows.lines.length - rows.paused - rows.optional, rows.optional], [1, 1, 2]);
  // Not the day's new material, nor Learn's; picked by hand it is taught.
  assert.deepEqual(todaysQueue(ix, states, { ...DEFAULT_TRAIN, newPerDay: 20 }, day).newLines, []);
  assert.deepEqual(learnPlan(ix, states, 'Study001', 'Ruy').lines, []);
  const added = ix.lines.find((l) => l.path.at(-1) === 'h3')!;
  assert.deepEqual(pickedPlan(ix, states, DEFAULT_TRAIN, day, added).lines[0]!.teach, [card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O Bg4 h3')]);
  // A line added below the main move is new material as before.
  const main = index(chapter('Ruy', 'white', '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 (4. Bxc6 dxc6 5. O-O) 4... Nf6 5. O-O Be7 (5... d6 6. c3)'));
  const s2 = new Map<string, CardState>([...main.cards.keys()].map((c) => [c, notDue]));
  s2.delete(card('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O d6 c3'));
  assert.deepEqual(show(todaysQueue(main, s2, { ...DEFAULT_TRAIN, newPerDay: 20 }, day).newLines), ['e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O d6 c3']);
});

test('a checklist line\u2019s sessions never walk an alternative (the owner, 2026-12-19): Review all and Learn and review keep to the main move', () => {
  // His report: "I'm still getting alternative lines in my review/learn queue started from a Checklist item [...]
  // I've been forced to play different moves at the same position". Both branches learned, the alternative's moves due.
  const ix = index(chapter('Ruy', 'white', '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 (4. Bxc6 dxc6 5. O-O f6 (5... Bg4 6. h3)) 4... Nf6 5. O-O'));
  const alt = new Set(ix.lines.filter((l) => l.path.includes('Bxc6')).flatMap((l) => l.cards.filter((c, i) => i >= 3)));
  const states = new Map<string, CardState>([...ix.cards.keys()].map((c) => [c, alt.has(c) ? dueNow : notDue]));
  for (const plan of [branchAllPlan(ix, states, DEFAULT_TRAIN, day, ix.lines, 'Study001'), branchPlan(ix, states, DEFAULT_TRAIN, day, ix.lines, 'Study001')]) {
    assert.ok(!plan.lines.some((l) => l.line.path.includes('Bxc6')), show(plan.lines.map((l) => l.line)).join(' / '));
    assert.ok(!plan.lines.some((l) => l.ask.some((c) => alt.has(c))));
  }
  // Review all walks the main line, its choice offered there as in any review.
  assert.deepEqual(show(branchAllPlan(ix, states, DEFAULT_TRAIN, day, ix.lines, 'Study001').lines.map((l) => l.line)), ['e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O']);
});

// ---- Never asked by the way (§5.335, the owner, 2026-12-26) ----

const BXC6 = 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6';
const ALT_MOVE = card(`${BXC6} dxc6 O-O`);
const through = (plan: { lines: readonly { line: Line; end: number }[] }, san: string) => plan.lines.filter((l) => l.line.path.slice(0, l.end).includes(san)).map((l) => `${l.line.sid} ${l.line.path.slice(0, l.end).join(' ')}`);

test('an alternative that is the main move in another study is asked there, never in the study that has it as an alternative', () => {
  // His case: 8. Nge2, an alternative of "1. Nc3" and the main move of a paused line of "1. Nc3: trials", was asked in a
  // checklist line of "1. Nc3" at a position whose main move 8. h4 the same session had just asked.
  const trials = chapter('Trials', 'white', `1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Bxc6 dxc6 5. O-O`);
  const ix = indexStudies([
    { sid: 'Study001', kind: 'repertoire', chapters: [chapter('Ruy', 'white', RUY)] },
    { sid: 'Trials01', kind: 'repertoire', chapters: [trials] },
  ]);
  const states = new Map<string, CardState>([...ix.cards.keys()].map((c) => [c, notDue]));
  states.set(ALT_MOVE, dueNow);
  // Another move due in the first study, whose chapter so comes before the trials in the plan.
  states.set(card('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O'), dueEarlier);
  const own = ix.lines.filter((l) => l.sid === 'Study001');
  for (const plan of [
    planSession(ix, todaysQueue(ix, states, DEFAULT_TRAIN, day, { scope: 'Study001' }), states),
    branchPlan(ix, states, DEFAULT_TRAIN, day, own, 'Study001'),
    branchAllPlan(ix, states, DEFAULT_TRAIN, day, own, 'Study001'),
  ])
    assert.deepEqual(through(plan, 'Bxc6'), []);
  assert.equal(branchProgress(ix, states, DEFAULT_TRAIN, day, own, 'Study001').due, 1);
  // The whole repertoire: still due, and walked on the line that has it as its main move.
  const all = todaysQueue(ix, states, DEFAULT_TRAIN, day);
  assert.ok(all.due.some((d) => d.card === ALT_MOVE));
  assert.deepEqual(through(planSession(ix, all, states), 'Bxc6'), [`Trials01 ${BXC6} dxc6 O-O`]);
  // That line paused: walked nowhere, so it keeps nothing due and the alternative waits to be chosen.
  const paused = { ...ix, lines: ix.lines.map((l) => (l.sid === 'Trials01' ? { ...l, paused: true as const } : l)) };
  const q = todaysQueue(paused, states, DEFAULT_TRAIN, day);
  assert.deepEqual(q.heldByChoice, [ALT_MOVE]);
  assert.deepEqual(through(planSession(paused, q, states), 'Bxc6'), []);
});

test('a due move above a choice with no line through the main move to walk: the walk stops at the choice', () => {
  const ix = index(chapter('Ruy', 'white', RUY));
  const states = new Map<string, CardState>([...ix.cards.keys()].map((c) => [c, notDue]));
  states.set(card('e4 e5 Nf3 Nc6 Bb5'), dueNow);
  const want = [['e4 e5 Nf3 Nc6 Bb5', 1]];
  const got = (plan: ReturnType<typeof planSession>) => plan.lines.map((l) => [l.line.path.slice(0, l.end).join(' '), l.ask.length]);
  // The main move's line paused.
  const paused = { ...ix, lines: ix.lines.map((l) => (l.path.includes('Ba4') ? { ...l, paused: true as const } : l)) };
  assert.deepEqual(got(planSession(paused, todaysQueue(paused, states, DEFAULT_TRAIN, day), states)), want);
  // A checklist line that holds the alternative's line and not the main move's.
  assert.deepEqual(got(branchPlan(ix, states, DEFAULT_TRAIN, day, ix.lines.filter((l) => l.path.includes('Bxc6')), 'Study001')), want);
});

// ---- An alternative's other lines (§5.293, the owner, 2026-12-17) ----

// Below the alternative 4. Bxc6: two replies, and after 5... Bg4 a choice of its own (6. h3, its main move, or 6. d3).
const DEEP = chapter('Ruy', 'white', '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 (4. Bxc6 dxc6 (4... bxc6 5. d4) 5. O-O f6 (5... Bg4 6. h3 (6. d3 h5 7. h3)) 6. d4) 4... Nf6 5. O-O');
const RUY_AT = ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'];

test('the lines below an alternative: not paused, by the main move at a choice inside it', () => {
  const ix = index(DEEP);
  assert.deepEqual(show(branchLines(ix, choiceId('Study001', 'Ruy', RUY_AT), 'Bxc6')), [
    'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O f6 d4',
    'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O Bg4 h3',
    'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 bxc6 d4',
  ]);
  // 6. h3 suspended (played for the user): 6. d3 is the main move inside, and its line is walked instead.
  const h3 = card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O Bg4 h3');
  assert.deepEqual(show(branchLines(ix, choiceId('Study001', 'Ruy', RUY_AT), 'Bxc6', (c) => c === h3)).filter((l) => l.includes('Bg4')), ['e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O Bg4 d3 h5 h3']);
  assert.deepEqual(branchLines(ix, choiceId('Study001', 'Ruy', ['e4']), 'Bxc6'), []);
});

test('trainer: an alternative taken and kept: its other lines with a move to ask or teach are walked next, the nested alternative left out', () => {
  const ix = index(DEEP);
  const states = new Map<string, CardState>([...ix.cards.keys()].map((c) => [c, notDue]));
  // The main move's O-O due (the walk goes by 4. Ba4); below 4. Bxc6, 6. h3 due (held) and 5. d4 never learned.
  states.set(card('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O'), dueNow);
  states.set(card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O Bg4 h3'), dueEarlier);
  states.delete(card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 bxc6 d4'));
  const plan = planSession(ix, todaysQueue(ix, states, { ...DEFAULT_TRAIN, newPerDay: 0 }, day), states);
  assert.deepEqual(show(plan.lines.map((l) => l.line)), ['e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O']);
  const make = () => new Trainer({ index: ix, plan, states, startOf: () => startPosition(DEEP), paceMs: 600, lineStart: 'start' });
  const t = make();
  const lines: string[] = [];
  const offMain: unknown[] = [];
  const effects: TrainerEffect[] = [];
  let now = day.now;
  let wait: { id: number; ms: number } | undefined;
  const send = (c: TrainerCommand) => {
    const out = t.send(c);
    effects.push(...out);
    for (const e of out) {
      if (e.type === 'wait') wait = e;
      if (e.type === 'line') lines.push(e.line.path.join(' '));
    }
    if (out.some((e) => e.type === 'lineDone') && t.view.phase === 'lineDone') offMain.push(t.view.offMain);
  };
  send({ type: 'start', now });
  for (let guard = 0; guard < 500 && t.view.phase !== 'sessionDone'; guard++) {
    const v = t.view;
    if (v.phase === 'ask' || v.phase === 'teach' || v.phase === 'wrong' || v.phase === 'shown') {
      now += 1000;
      const next = v.path.join(' ') === RUY_AT.join(' ') && v.line!.line.path[6] === 'Ba4' ? 'Bxc6' : v.line!.line.path[v.path.length]!;
      send({ type: 'move', uci: uci([...v.path, next].join(' ')), now });
    } else if (v.phase === 'lineDone' && !wait) {
      send({ type: 'next', now });
    } else {
      const w = wait!;
      wait = undefined;
      now += w.ms;
      send({ type: 'tick', id: w.id, now });
    }
  }
  // The alternative followed by its first line (the walk switched in place), then its two other lines with
  // something to do; 6. d3's line is an alternative inside it, left out.
  assert.deepEqual(lines, ['e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O', 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O Bg4 h3', 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 bxc6 d4']);
  assert.ok(effects.some((e) => e.type === 'play' && e.path.join(' ') === 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O f6 d4'));
  const path = [...RUY_AT, 'Bxc6'];
  assert.deepEqual(offMain, [{ path, then: 2 }, { path, of: { n: 1, of: 2 } }]);
  assert.deepEqual(t.view.offMain, { path, of: { n: 2, of: 2 } });
  const records = effects.flatMap((e) => (e.type === 'record' ? [[e.event.k, e.event.card]] : []));
  // 6. h3 asked as the due move it is; 5. d4 taught; the choice not asked again on the alternative's lines.
  assert.deepEqual(records, [
    ['review', card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O Bg4 h3')],
    ['taught', card('e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 bxc6 d4')],
  ]);
  const plays = effects.flatMap((e) => (e.type === 'play' ? [`${e.by}:${e.san}`] : []));
  assert.equal(plays.filter((p) => p === 'user:Bxc6').length, 1);

  // "Back to the main line" at the alternative's end: its other lines are not walked.
  const t2 = make();
  let w2: number | undefined;
  const send2 = (c: TrainerCommand) => {
    for (const e of t2.send(c)) if (e.type === 'wait') w2 = e.id;
  };
  send2({ type: 'start', now: day.now });
  for (let guard = 0; guard < 100 && t2.view.phase !== 'lineDone' && t2.view.phase !== 'sessionDone'; guard++) {
    const v = t2.view;
    if (v.phase === 'ask' || v.phase === 'teach') {
      const next = v.path.join(' ') === RUY_AT.join(' ') && v.line!.line.path[6] === 'Ba4' ? 'Bxc6' : v.line!.line.path[v.path.length]!;
      send2({ type: 'move', uci: uci([...v.path, next].join(' ')), now: day.now });
    } else send2({ type: 'tick', id: w2!, now: day.now });
  }
  assert.deepEqual(t2.view.offMain, { path, then: 2 });
  send2({ type: 'backToMain', now: day.now });
  assert.equal(t2.view.offMain, undefined);
  for (let guard = 0; guard < 100 && t2.view.phase !== 'sessionDone'; guard++) {
    const v = t2.view;
    if (v.phase === 'ask' || v.phase === 'teach') send2({ type: 'move', uci: uci([...v.path, v.line!.line.path[v.path.length]!].join(' ')), now: day.now });
    else if (v.phase === 'lineDone') send2({ type: 'next', now: day.now });
    else send2({ type: 'tick', id: w2!, now: day.now });
  }
  assert.equal(t2.view.phase, 'sessionDone');
  assert.equal(t2.view.line!.line.path[6], 'Ba4');
  assert.equal(t2.view.total, 1);
});
