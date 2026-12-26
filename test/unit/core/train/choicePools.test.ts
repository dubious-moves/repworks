// A choice (PLAN.md §5.283) whose branch is a route pool's way (§5.260, §5.262): any branch satisfies
// it there too. The owner's report, 2026-12-14: reviewing a checklist line's lines, the walk asked
// 8. Nf3 at 7. g4 c6 (a short route into a position drilled elsewhere), he played the other branch
// 8. g5 and met "Also in your repertoire. It has another move here too: find it".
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
import { indexStudies, type Line } from '../../../../src/core/repertoire/index.ts';
import { branchAllPlan, branchPlan, branchProgress } from '../../../../src/core/train/browse.ts';
import { planSession, type PlannedLine } from '../../../../src/core/train/plan.ts';
import { walkVia, withPools } from '../../../../src/core/train/pools.ts';
import { todaysQueue } from '../../../../src/core/train/queue.ts';
import { DEFAULT_TRAIN } from '../../../../src/core/train/settings.ts';
import { Trainer, type TrainerEffect } from '../../../../src/core/train/trainer.ts';
import type { Chapter } from '../../../../src/core/study/model.ts';
import { startPosition } from '../../../../src/core/study/tree.ts';

const DAY = 86_400_000;
const now0 = Date.UTC(2026, 11, 14, 9);

function chapter(cid: string, side: string, moves: string): Chapter {
  const parsed = parseChapterFile(`[Orientation "${side}"]\n\n${moves} *\n`, cid);
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.chapter;
}
function position(sans: string) {
  const pos = Chess.default();
  for (const san of sans.split(' ').filter(Boolean)) pos.play(parseSan(pos, san)!);
  return pos;
}
function card(sans: string): CardId {
  const moves = sans.split(' ');
  const pos = position(moves.slice(0, -1).join(' '));
  return repertoireCard(positionKeyOf(pos), standardUci(pos, parseSan(pos, moves.at(-1)!) as NormalMove));
}
const uci = (sans: string) => card(sans).split('|').at(-1)!;

// A choice at 2... e6: 3. Nc3, the main move, goes on below the meeting (4. Nf3 Be7 5. Bg5); 3. Nf3 is a
// short route into that meeting (3... Nf6 4. Nc3), so a route pool's way.
const QGD = chapter('QGD', 'white', '1. d4 d5 2. c4 e6 3. Nc3 (3. Nf3 Nf6 4. Nc3) 3... Nf6 4. Nf3 Be7 5. Bg5');
const ix = withPools(indexStudies([{ sid: 'Study001', kind: 'repertoire', chapters: [QGD] }]), 2);
const POOL = poolCard('white', positionKeyOf(position('d4 d5 c4 e6 Nc3 Nf6 Nf3')));
const R_CARDS = [card('d4 d5 c4 e6 Nf3'), card('d4 d5 c4 e6 Nf3 Nf6 Nc3')];
const BG5 = card('d4 d5 c4 e6 Nc3 Nf6 Nf3 Be7 Bg5');
const routeLine = ix.lines.find((l) => l.path[4] === 'Nf3')!;
const mainLine = ix.lines.find((l) => l.path[4] === 'Nc3')!;
const due = now0 + 5 * DAY;
const learned: CardState = { card: { ...newCard(), state: State.review, stability: 3, difficulty: 5, reps: 1, lastReview: due - 3 * DAY, due }, suspended: false, reviews: 1 };
const states = new Map<string, CardState>([...ix.cards.keys()].map((c) => [c, learned]));

/** Runs a session, answering each ask with the walk's own move, or `instead` where the board is at `at`. */
function run(t: Trainer, at: string, instead: string) {
  const effects: TrainerEffect[] = [];
  let now = now0;
  let wait: { id: number; ms: number } | undefined;
  const send = (c: Parameters<Trainer['send']>[0]) => {
    const out = t.send(c);
    effects.push(...out);
    for (const e of out) if (e.type === 'wait') wait = e;
  };
  send({ type: 'start', now });
  for (let guard = 0; guard < 500 && t.view.phase !== 'sessionDone'; guard++) {
    const v = t.view;
    if (v.phase === 'ask' || v.phase === 'teach' || v.phase === 'wrong' || v.phase === 'shown') {
      now += 1000;
      const path = v.path.join(' ');
      const san = path === at ? instead : (v.line!.line as Line).path[v.path.length]!;
      send({ type: 'move', uci: uci(`${path} ${san}`), now });
    } else if (v.phase === 'lineDone' && !wait) send({ type: 'next', now });
    else {
      const w = wait!;
      wait = undefined;
      now += w.ms;
      send({ type: 'tick', id: w.id, now });
    }
  }
  assert.equal(t.view.phase, 'sessionDone');
  return {
    effects,
    notes: effects.flatMap((e) => (e.type === 'note' ? [e.note.kind] : [])),
    records: effects.flatMap((e) => (e.type === 'record' ? [e.event] : [])),
    plays: effects.flatMap((e) => (e.type === 'play' ? [`${e.by}:${e.san}`] : [])),
  };
}
const trainer = (planned: PlannedLine) => new Trainer({ index: ix, plan: { lines: [planned] }, states, startOf: () => startPosition(QGD), paceMs: 600, lineStart: 'start' });

test('the fixture: a choice at 2... e6, its 3. Nf3 branch a route of the pool at 4. Nf3', () => {
  assert.deepEqual(ix.pools!.routeOf.get(routeLine)?.cards, R_CARDS);
  assert.equal(ix.pools!.pools.get(POOL)?.drilled?.kind, 'drilled');
});

test('the pool’s route reviewed, the other branch played at the choice: followed, never "find it"', () => {
  const planned: PlannedLine = { kind: 'review', line: routeLine, end: routeLine.path.length, ask: R_CARDS, teach: [], ways: [{ card: POOL, route: 2, routes: 2, cards: R_CARDS }] };
  const r = run(trainer(planned), 'd4 d5 c4 e6', 'Nc3');
  assert.ok(!r.notes.includes('alsoPlays'), r.notes.join(', '));
  assert.ok(r.effects.some((e) => e.type === 'note' && e.note.kind === 'otherBranch' && e.note.san === 'Nc3'));
  // Walked to the main branch's end; the route's pool not graded on this walk (its way was left).
  // (Moves not due are played for the user, as auto-play does.)
  assert.deepEqual(r.plays.slice(4), ['user:Nc3', 'opponent:Nf6', 'auto:Nf3', 'opponent:Be7', 'auto:Bg5']);
  assert.ok(!r.records.some((e) => e.card === POOL));
});

test('a walk by the route into the meeting (§5.262), the main branch played at the choice: followed by its own moves', () => {
  const pools = ix.pools!;
  const pool = pools.pools.get(POOL)!;
  const route = pool.ways.find((w) => w.kind === 'route')!;
  const via = walkVia(pools, mainLine, mainLine.path.length, () => route);
  assert.ok(via.line.via, 'walked by the route');
  const planned: PlannedLine = { kind: 'review', line: via.line, end: via.end, ask: [...R_CARDS, BG5], teach: [], ways: [{ card: POOL, route: 2, routes: 2, cards: R_CARDS }] };
  const r = run(trainer(planned), 'd4 d5 c4 e6', 'Nc3');
  assert.ok(!r.notes.includes('alsoPlays'), r.notes.join(', '));
  assert.deepEqual(r.plays.slice(4), ['user:Nc3', 'opponent:Nf6', 'auto:Nf3', 'opponent:Be7', 'user:Bg5']);
  assert.ok(!r.records.some((e) => e.card === POOL));
  assert.ok(r.records.some((e) => e.k === 'review' && e.card === BG5));
  // The route's own moves as planned, with no switch: the pool graded once.
  const kept = run(trainer(planned), '', '');
  assert.deepEqual(kept.plays.slice(4), ['user:Nf3', 'opponent:Nf6', 'user:Nc3', 'opponent:Be7', 'user:Bg5']);
  assert.deepEqual(kept.records.filter((e) => e.card === POOL).length, 1);
});

test('the main branch reviewed, the route played at the choice: followed to the route’s end', () => {
  const planned: PlannedLine = { kind: 'review', line: mainLine, end: mainLine.path.length, ask: [BG5], teach: [] };
  const r = run(trainer(planned), 'd4 d5 c4 e6', 'Nf3');
  assert.ok(!r.notes.includes('alsoPlays'), r.notes.join(', '));
  assert.deepEqual(r.plays.slice(4), ['user:Nf3', 'opponent:Nf6', 'auto:Nc3']);
});

// ---- A pool is held as a move is (§5.335, the owner, 2026-12-26) ----

const day = { start: Date.UTC(2026, 11, 14), end: Date.UTC(2026, 11, 15), now: now0 };
const dueNow: CardState = { ...learned, card: { ...learned.card, lastReview: now0 - 4 * DAY, due: now0 - DAY } };

test('a pool every way into which runs through an alternative is not asked, nor counted as due', () => {
  // His case: 7. Bxd6 beside 7. h4, and the pool below it asked at the end of the checklist line's session.
  // Here 3. Nc3 is the alternative to 3. cxd5, and both ways into the meeting are below it.
  const chap = chapter('QGD', 'white', '1. d4 d5 2. c4 e6 3. cxd5 (3. Nc3 Nf6 (3... Be7 4. Nf3 Nf6) 4. Nf3 Be7 5. Bg5) 3... exd5 4. Nc3');
  const at = withPools(indexStudies([{ sid: 'Study001', kind: 'repertoire', chapters: [chap] }]), 2);
  const pool = poolCard('white', positionKeyOf(position('d4 d5 c4 e6 Nc3 Nf6 Nf3 Be7')));
  assert.equal(at.pools!.pools.get(pool)?.ways.length, 2);
  const s = new Map<string, CardState>([...at.cards.keys()].map((c) => [c, learned]));
  s.set(pool, dueNow);
  const q = todaysQueue(at, s, DEFAULT_TRAIN, day);
  assert.deepEqual(q.due, []);
  assert.deepEqual(q.heldByChoice, [pool]);
  assert.deepEqual(planSession(at, q, s).lines, []);
  assert.deepEqual(branchPlan(at, s, DEFAULT_TRAIN, day, at.lines, 'Study001').lines, []);
  assert.ok(!branchAllPlan(at, s, DEFAULT_TRAIN, day, at.lines, 'Study001').lines.some((l) => l.line.path[4] === 'Nc3'));
  assert.equal(branchProgress(at, s, DEFAULT_TRAIN, day, at.lines, 'Study001').due, 0);
});

test('a pool with a way through the main move goes by it, though only the alternative’s way was trained', () => {
  const s = new Map(states);
  s.set(POOL, dueNow);
  const paths = (m: ReadonlyMap<string, CardState>) => planSession(ix, todaysQueue(ix, m, DEFAULT_TRAIN, day), m).lines.map((l) => [l.kind, l.line.path.slice(4, 7).join(' ')]);
  assert.deepEqual(paths(s), [['review', 'Nc3 Nf6 Nf3']]);
  // The main way's own moves never answered, a move below the meeting due: the main line, its moves taught on it.
  s.delete(card('d4 d5 c4 e6 Nc3'));
  s.delete(card('d4 d5 c4 e6 Nc3 Nf6 Nf3'));
  s.set(BG5, dueNow);
  assert.deepEqual(paths(s), [['review', 'Nc3 Nf6 Nf3']]);
});
