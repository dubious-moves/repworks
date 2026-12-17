// Transpositions and choices reviewed alike however a chapter is written (PLAN.md §5.291, the owner,
// 2026-12-17, on his H2 trial): a review walk that reaches a transposition goes on past it, as a copy
// of the drilled line written out under the note would; and a choice is one review item in a session
// and for the rest of the day once one of its branches was walked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import type { NormalMove } from 'chessops/types';
import { positionKeyOf } from '../../../../src/core/chess/positionKey.ts';
import { standardUci } from '../../../../src/core/chess/uci.ts';
import { poolCard, repertoireCard, type CardId } from '../../../../src/core/progress/cards.ts';
import { newCard, State } from '../../../../src/core/progress/fsrs.ts';
import type { CardState } from '../../../../src/core/progress/replay.ts';
import { parseChapterFile } from '../../../../src/core/pgn/parse.ts';
import { offBranches } from '../../../../src/core/repertoire/choices.ts';
import { indexStudies, type Line, type RepertoireIndex } from '../../../../src/core/repertoire/index.ts';
import { planSession, type SessionPlan } from '../../../../src/core/train/plan.ts';
import { goOnFrom, joinWalk, studyLine, walkPlace, withPools } from '../../../../src/core/train/pools.ts';
import { todaysQueue, type Day } from '../../../../src/core/train/queue.ts';
import { DEFAULT_TRAIN } from '../../../../src/core/train/settings.ts';
import { Trainer, type TrainerEffect } from '../../../../src/core/train/trainer.ts';
import type { Chapter } from '../../../../src/core/study/model.ts';
import { startPosition } from '../../../../src/core/study/tree.ts';

const HOUR = 3_600_000;
const DAY = 86_400_000;
const start = Date.UTC(2026, 11, 16, 23);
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
function keyOf(sans: string) {
  const pos = Chess.default();
  for (const san of sans.split(' ')) pos.play(parseSan(pos, san)!);
  return positionKeyOf(pos);
}
const reviewed = (due: number, last = due - 3 * DAY): CardState => ({
  card: { ...newCard(), state: State.review, stability: 3, difficulty: 5, reps: 1, lastReview: last, due },
  suspended: false,
  reviews: 1,
});
const notDue = reviewed(start + 5 * DAY);
const dueNow = reviewed(start - DAY);
const dueEarlier = reviewed(start - 3 * DAY);
const known = (ix: RepertoireIndex) => new Map<string, CardState>([...ix.cards.keys()].map((c) => [c, notDue]));
const planOf = (ix: RepertoireIndex, states: Map<string, CardState>, scope?: string): SessionPlan =>
  planSession(ix, todaysQueue(ix, states, { ...DEFAULT_TRAIN, newPerDay: 0 }, day, scope === undefined ? {} : { scope }), states);
const walks = (p: SessionPlan) => p.lines.map((l) => `${l.kind}: ${l.line.path.slice(0, l.end).join(' ')} | ask ${l.ask.length}`);

// ---- past a transposition ----

// His H2 in small: the bishops traded first (5... Bxf4 6. Qxf4 O-O 7. h4) is drilled, with two lines
// below; castling first (5... O-O 6. h4 Bxf4 7. Qxf4) meets it, written as a "transposes to" note.
const PRE = '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3';
const H2 = chapter('H2', 'white', `${PRE} Bxf4 (5... O-O 6. h4 Bxf4 7. Qxf4 { transposes to 5... Bxf4 6. Qxf4 O-O 7. h4 }) 6. Qxf4 O-O 7. h4 c5 (7... Nc6 8. h5) 8. h5`);
const P = 'Nc3 d5 d4 Nf6 Bf4 e6 e3 Bd6 Qf3';
const ROUTE = `${P} O-O h4 Bxf4 Qxf4`;
const H5 = card(`${P} Bxf4 Qxf4 O-O h4 c5 h5`);
const NC6_H5 = card(`${P} Bxf4 Qxf4 O-O h4 Nc6 h5`);

test('a line ending in a transposition goes on from there to a line’s end, by the drilled line, its moves played as they stand', () => {
  // Pools off: the note's line is a line of its own, due by its 7. Qxf4.
  const ix = indexStudies([{ sid: 'Trial001', kind: 'repertoire', chapters: [H2] }]);
  const states = known(ix);
  states.set(card(ROUTE), dueNow);
  const p = planOf(ix, states);
  assert.deepEqual(walks(p), [`review: ${ROUTE} c5 h5 | ask 1`]);
  // A walk of its own: the note's line, then the drilled line from the meeting, each stretch in its place.
  const walk = p.lines[0]!.line;
  const noteLine = ix.lines.find((l) => l.path.join(' ') === ROUTE)!;
  assert.equal(studyLine(walk), noteLine);
  assert.deepEqual(walk.via!.parts.map((x) => [x.line.path.join(' '), x.from, x.at]), [
    [ROUTE, 0, 0],
    [`${P} Bxf4 Qxf4 O-O h4 c5 h5`, 13, 13],
  ]);
  assert.deepEqual(walkPlace(walk, 14), { line: walk.via!.parts[1]!.line, n: 14 });
  // A line below the meeting due too, walked first in the tree's order: the note's line goes on by
  // another line, as the copy's other line would be walked.
  states.set(NC6_H5, dueNow);
  assert.deepEqual(walks(planOf(ix, states)), [`review: ${P} Bxf4 Qxf4 O-O h4 Nc6 h5 | ask 1`, `review: ${ROUTE} c5 h5 | ask 1`]);
  // A line below it still due when the note's line is walked is the one it goes on by, and is not walked again.
  const later = indexStudies([{ sid: 'Trial001', kind: 'repertoire', chapters: [chapter('H2', 'white', `${PRE} O-O (5... Bxf4 6. Qxf4 O-O 7. h4 c5 (7... Nc6 8. h5) 8. h5) 6. h4 Bxf4 7. Qxf4`)] }]);
  const s2 = known(later);
  s2.set(card(ROUTE), dueNow);
  s2.set(NC6_H5, dueNow);
  assert.deepEqual(walks(planOf(later, s2)), [`review: ${ROUTE} Nc6 h5 | ask 2`]);
});

test('a route pool’s own walk no longer stops at the meeting: the route, then the drilled line on below it', () => {
  const ix = withPools(indexStudies([{ sid: 'Trial001', kind: 'repertoire', chapters: [H2] }]), 2);
  const pool = ix.pools!.pools.get(poolCard('white', keyOf(`${P} Bxf4 Qxf4 O-O h4`)))!;
  assert.deepEqual(pool.ways.map((w) => w.kind), ['drilled', 'route']);
  const states = known(ix);
  // The pool due, nothing below it: its first turn is the drilled way, walked through the meeting to the
  // first line's end (it stopped at 7. h4 before).
  states.set(pool.card, { ...dueNow, turns: 0 });
  assert.deepEqual(walks(planOf(ix, states)), [`review: ${P} Bxf4 Qxf4 O-O h4 c5 h5 | ask 2`]);
  // Its next turn is the route: 5... O-O 6. h4 Bxf4 7. Qxf4, then on along the drilled line.
  states.set(pool.card, { ...dueNow, turns: 1 });
  const p = planOf(ix, states);
  assert.deepEqual(walks(p), [`review: ${ROUTE} c5 h5 | ask 2`]);
  assert.deepEqual(p.lines[0]!.ways?.map((w) => [w.route, w.routes, w.cards.length]), [[2, 2, 2]]);
  // A line below the meeting due too: the pool's walk goes on by that one, the two walked as one.
  states.set(NC6_H5, dueNow);
  assert.deepEqual(walks(planOf(ix, states)), [`review: ${ROUTE} Nc6 h5 | ask 3`]);
});

test('a transposition into another study goes on there, out of the queue’s scope; where no line goes on, nothing to go on by', () => {
  // The trial's 8. O-O-O transposes into the main study's chapter, which goes on with 8... h6 9. g4.
  const trial = chapter('Trial', 'white', `${PRE} O-O 6. h4 Nc6 7. Bg5 Be7 8. O-O-O`);
  const main = chapter('Jobava', 'white', `${PRE} Nc6 6. O-O-O O-O 7. Bg5 Be7 8. h4 h6 9. g4`);
  const ix = indexStudies([
    { sid: 'Main0001', kind: 'repertoire', chapters: [main] },
    { sid: 'Trial001', kind: 'repertoire', chapters: [trial] },
  ]);
  const states = known(ix);
  states.set(card(`${P} O-O h4 Nc6 Bg5 Be7 O-O-O`), dueNow);
  const p = planOf(ix, states, 'Trial001');
  assert.deepEqual(walks(p), [`review: ${P} O-O h4 Nc6 Bg5 Be7 O-O-O h6 g4 | ask 1`]);
  assert.deepEqual(p.lines[0]!.line.via!.parts.map((x) => x.line.sid), ['Trial001', 'Main0001']);
  // Two chapters ending in each other's position (no line goes on): nothing to go on by.
  const ends = indexStudies([{ sid: 'Trial001', kind: 'repertoire', chapters: [chapter('A', 'white', '1. d4 Nf6 2. c4 e6'), chapter('B', 'white', '1. c4 Nf6 2. d4 e6')] }]);
  assert.equal(goOnFrom(ends, ends.lines[0]!), undefined);
});

test('joinWalk: the moves and cards of both, the walk standing for its own line', () => {
  const ix = indexStudies([{ sid: 'Trial001', kind: 'repertoire', chapters: [H2] }]);
  const noteLine = ix.lines.find((l) => l.path.join(' ') === ROUTE)!;
  const next = goOnFrom(ix, noteLine)!;
  assert.equal(next.at, 13);
  const walk = joinWalk(noteLine, next.line, next.at);
  assert.deepEqual(walk.path.slice(13), ['c5', 'h5']);
  assert.deepEqual(walk.cards.at(-1), H5);
  assert.deepEqual(walk.plies.at(-1), 14);
  // Joined again, the parts add up; the study's line stays the first.
  assert.equal(studyLine(joinWalk(walk, next.line, next.at)), noteLine);
});

// ---- choices ----

// A choice at 7... c5: 8. h5, the main move, and 8. dxc5, an alternative, each with a move of ours after.
const CHOICE = chapter('H2', 'white', `${PRE} Bxf4 6. Qxf4 O-O 7. h4 c5 8. h5 (8. dxc5 Nc6 9. Nf3) 8... cxd4 9. exd4`);
const ABOVE = card(`${P} Bxf4 Qxf4 O-O h4`);
const MAIN = card(`${P} Bxf4 Qxf4 O-O h4 c5 h5 cxd4 exd4`);
const ALT = card(`${P} Bxf4 Qxf4 O-O h4 c5 dxc5 Nc6 Nf3`);

test('a branch walked today stays the choice’s for the day: a move of it missed and due again does not hand the choice over', () => {
  const ix = indexStudies([{ sid: 'Trial001', kind: 'repertoire', chapters: [CHOICE] }]);
  const states = known(ix);
  // The alternative due days ago; the main branch reviewed this morning, 9. exd4 missed and due again later.
  states.set(ALT, dueEarlier);
  states.set(MAIN, reviewed(day.now + HOUR, start + 2 * HOUR));
  const q = todaysQueue(ix, states, { ...DEFAULT_TRAIN, newPerDay: 0 }, day);
  assert.deepEqual([...q.activeByChoice!.values()], ['h5']);
  assert.deepEqual(q.heldByChoice, [ALT]);
  assert.deepEqual(walks(planSession(ix, q, states)), [`review: ${P} Bxf4 Qxf4 O-O h4 c5 h5 cxd4 exd4 | ask 1`]);
  // Not walked today: the main move's branch, its home (§5.293), though the alternative was due first.
  states.set(MAIN, reviewed(day.now + HOUR, start - 2 * DAY));
  const before = todaysQueue(ix, states, { ...DEFAULT_TRAIN, newPerDay: 0 }, day);
  assert.deepEqual([...before.activeByChoice!.values()], ['h5']);
  assert.deepEqual(before.heldByChoice, [ALT]);
});

test('a due move above a choice is walked on a line through the active branch, never the other: one branch a session', () => {
  const ix = indexStudies([{ sid: 'Trial001', kind: 'repertoire', chapters: [CHOICE] }]);
  const states = known(ix);
  // 7. h4 due above the choice; both branches due, the alternative walked this morning (so active for the
  // day, §5.291), the main branch held.
  states.set(ABOVE, dueNow);
  states.set(MAIN, dueNow);
  states.set(ALT, dueEarlier);
  states.set(card(`${P} Bxf4 Qxf4 O-O h4 c5 dxc5`), reviewed(start + 5 * DAY, start + 2 * HOUR));
  const q = todaysQueue(ix, states, { ...DEFAULT_TRAIN, newPerDay: 0 }, day);
  assert.deepEqual([...q.activeByChoice!.values()], ['dxc5']);
  // Before: the first line in the tree (8. h5) walked for 7. h4, then 8. dxc5's for its own move: the
  // same choice twice, and 8. h5 again when chosen there. Now one walk, through the active branch.
  assert.deepEqual(walks(planSession(ix, q, states)), [`review: ${P} Bxf4 Qxf4 O-O h4 c5 dxc5 Nc6 Nf3 | ask 2`]);
  assert.deepEqual([...offBranches(ix, q.activeByChoice!).values()], [14]);
  // The main branch never learned and the alternative learned (his 8. exf4 / 8. Qxf4): 7. h4 is no
  // longer walked on the main branch's line, stopping short of its first move and walked again by the other.
  const fresh = known(ix);
  fresh.delete(card(`${P} Bxf4 Qxf4 O-O h4 c5 h5`));
  fresh.delete(MAIN);
  fresh.set(ABOVE, dueNow);
  assert.deepEqual(walks(planOf(ix, fresh)), [`review: ${P} Bxf4 Qxf4 O-O h4 c5 dxc5 Nc6 Nf3 | ask 1`]);
});

test('the trainer walks a joined walk to its end, the stretch past the note played from the drilled line', () => {
  const ix = indexStudies([{ sid: 'Trial001', kind: 'repertoire', chapters: [H2] }]);
  const states = known(ix);
  states.set(card(ROUTE), dueNow);
  const plan = planOf(ix, states);
  const t = new Trainer({ index: ix, plan, states, startOf: () => startPosition(H2), paceMs: 600, lineStart: 'start' });
  const effects: TrainerEffect[] = [];
  let now = day.now;
  let wait: { id: number; ms: number } | undefined;
  const send = (c: Parameters<Trainer['send']>[0]) => {
    const out = t.send(c);
    effects.push(...out);
    for (const e of out) if (e.type === 'wait') wait = e;
  };
  send({ type: 'start', now });
  for (let guard = 0; guard < 300 && t.view.phase !== 'sessionDone'; guard++) {
    const v = t.view;
    if (v.phase === 'ask' || v.phase === 'teach') {
      now += 1000;
      const line = v.line!.line as Line;
      send({ type: 'move', uci: card(line.path.slice(0, v.path.length + 1).join(' ')).split('|').at(-1)!, now });
    } else if (v.phase === 'lineDone' && !wait) send({ type: 'next', now });
    else {
      const w = wait!;
      wait = undefined;
      now += w.ms;
      send({ type: 'tick', id: w.id, now });
    }
  }
  assert.equal(t.view.phase, 'sessionDone');
  const plays = effects.flatMap((e) => (e.type === 'play' ? [e.san] : []));
  assert.deepEqual(plays.slice(-3), ['Qxf4', 'c5', 'h5']);
  assert.deepEqual(effects.flatMap((e) => (e.type === 'record' && e.event.k === 'review' ? [e.event.card] : [])), [card(ROUTE)]);
});
