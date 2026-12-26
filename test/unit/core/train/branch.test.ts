// A checklist line's repertoire lines (PLAN.md §5.267): the study side's lines through the
// position the checklist line ends in, by any move order; their plan (due moves reviewed, new
// lines learned past the daily limit, nothing from other lines); and their progress.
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
import { indexStudies } from '../../../../src/core/repertoire/index.ts';
import { branchAllPlan, branchPlan, branchProgress, linesThrough } from '../../../../src/core/train/browse.ts';
import type { Day } from '../../../../src/core/train/queue.ts';
import { DEFAULT_TRAIN } from '../../../../src/core/train/settings.ts';
import type { Chapter } from '../../../../src/core/study/model.ts';
import { DAY } from '../../../support/reviewHistory.ts';

const HOUR = 3_600_000;
const start = Date.UTC(2026, 11, 8, 23);
const day: Day = { start, end: start + DAY, now: start + 9 * HOUR };

function chapter(cid: string, side: 'white' | 'black', moves: string): Chapter {
  const parsed = parseChapterFile(`[Orientation "${side}"]\n[ChapterName "${cid}"]\n\n${moves} *\n`, cid);
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.chapter;
}

function after(sans: string) {
  const pos = Chess.default();
  for (const san of sans.split(' ')) pos.play(parseSan(pos, san)!);
  return positionKeyOf(pos);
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

const SIDES: Record<string, 'white' | 'black'> = { Open: 'white', ByNf3: 'white', Black: 'black' };
const ix = indexStudies([
  {
    sid: 'Study001',
    kind: 'repertoire',
    chapters: [
      chapter('Open', 'white', '1. e4 e5 (1... c5 2. Nf3 d6 3. d4) 2. Nf3 Nc6 3. Bb5 (3. Bc4 Bc5 4. c3) 3... a6 4. Ba4'),
      // The same position by another order: its line goes through it too.
      chapter('ByNf3', 'white', '1. Nf3 e5 2. e4 Nc6 3. d4'),
      chapter('Black', 'black', '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6'),
    ],
  },
]);
const inWhite = (cid: string) => SIDES[cid] === 'white';
const key = after('e4 e5 Nf3 Nc6');
const lines = linesThrough(ix, 'Study001', key, inWhite);

test('the lines through a checklist line’s end: every white line reaching it, by any order, none of the other side or elsewhere', () => {
  assert.deepEqual(
    lines.map((l) => `${l.cid}: ${l.path.join(' ')}`),
    ['Open: e4 e5 Nf3 Nc6 Bb5 a6 Ba4', 'Open: e4 e5 Nf3 Nc6 Bc4 Bc5 c3', 'ByNf3: Nf3 e5 e4 Nc6 d4'],
  );
  assert.deepEqual(linesThrough(ix, 'Study001', after('d4'), inWhite), []);
  assert.deepEqual(linesThrough(ix, 'Study002', key, inWhite), []);
});

test('nothing answered yet: every line through it is learned, past the daily limit, but an alternative never chosen', () => {
  const plan = branchPlan(ix, new Map(), { ...DEFAULT_TRAIN, newPerDay: 1 }, day, lines, 'Study001');
  // 3. Bc4 is the alternative to 3. Bb5 (§5.283): learned by choosing it, not here (the owner, 2026-12-13).
  assert.deepEqual(
    plan.lines.map((l) => [l.kind, l.line.cid, l.line.path.at(-1)]),
    [
      ['new', 'Open', 'Ba4'],
      ['new', 'ByNf3', 'd4'],
    ],
  );
  const p = branchProgress(ix, new Map(), DEFAULT_TRAIN, day, lines, 'Study001');
  assert.deepEqual([p.lines, p.toLearn, p.due, p.learned, p.optional], [2, 2, 0, 0, 1]);
  assert.deepEqual(
    p.chapters.map((c) => [c.cid, c.lines, c.toLearn]),
    [
      ['Open', 1, 1],
      ['ByNf3', 1, 1],
    ],
  );
});

test('due moves reviewed on the lines through it, a due move of another line left out, a new line still learned', () => {
  const states = new Map<string, CardState>([...ix.cards.keys()].map((c) => [c, notDue]));
  // Shared with the 1...c5 line, walked here on a line through the checklist line's end.
  states.set(card('e4'), dueNow);
  states.set(card('e4 c5 Nf3'), dueNow);
  states.set(card('e4 e5 Nf3 Nc6 Bb5'), dueNow);
  // 3. Bb5 and 3. Bc4 are a choice (§5.283): both due, the first in tree order is reviewed, and
  // the other branch's due move is held until it is chosen.
  states.set(card('e4 e5 Nf3 Nc6 Bc4 Bc5 c3'), dueNow);
  states.delete(card('Nf3 e5 e4 Nc6 d4'));
  const plan = branchPlan(ix, states, DEFAULT_TRAIN, day, lines, 'Study001');
  assert.deepEqual(
    plan.lines.map((l) => [l.kind, l.line.path.at(-1), l.ask.length, l.teach.length]),
    [
      ['review', 'Ba4', 2, 0],
      ['new', 'd4', 0, 1],
    ],
  );
  assert.ok(!plan.lines.some((l) => l.ask.includes(card('e4 c5 Nf3'))));
  assert.ok(!plan.lines.some((l) => l.ask.includes(card('e4 e5 Nf3 Nc6 Bc4 Bc5 c3'))));
  const p = branchProgress(ix, states, DEFAULT_TRAIN, day, lines, 'Study001');
  // The 3. Bc4 line is an alternative (§5.292): outside the lines and the learned, and its due move, held until
  // it is chosen, is not counted as due either: the session would not ask it (§5.335).
  assert.deepEqual([p.lines, p.toLearn, p.due, p.learned, p.optional], [2, 1, 1, 1, 1]);
  // Everything answered and nothing due: nothing to do.
  const done = new Map<string, CardState>([...ix.cards.keys()].map((c) => [c, notDue]));
  assert.deepEqual(branchPlan(ix, done, DEFAULT_TRAIN, day, lines, 'Study001').lines, []);
});

test('Review all (§5.275): with nothing due, every learned move asked once, each line walked; the due and the new first as before', () => {
  // Everything learned and nothing due: the plain plan is empty, the all-plan asks every move of every line once.
  const done = new Map<string, CardState>([...ix.cards.keys()].map((c) => [c, notDue]));
  assert.deepEqual(branchPlan(ix, done, DEFAULT_TRAIN, day, lines, 'Study001').lines, []);
  const all = branchAllPlan(ix, done, DEFAULT_TRAIN, day, lines, 'Study001');
  assert.deepEqual(
    all.lines.map((l) => [l.kind, l.line.cid, l.line.path.at(-1), l.ask.length, l.teach.length]),
    [
      ['review', 'Open', 'Ba4', 4, 0],
      ['review', 'ByNf3', 'd4', 3, 0],
    ],
  );
  // 3. Bc4 is an alternative to 3. Bb5 (a choice, §5.283): its line is never a walk of its own (the owner, 2026-12-19).
  assert.ok(!all.lines.some((l) => l.line.path.includes('Bc4')));
  // A move in two lines is asked once, on the first that holds it.
  const asked = all.lines.flatMap((l) => l.ask);
  assert.equal(new Set(asked).size, asked.length);
  // The whole branch's own moves are there, a move of another line (1...c5 2. Nf3) left out.
  assert.ok(asked.includes(card('e4 e5 Nf3 Nc6 Bb5')) && !asked.includes(card('e4 c5 Nf3')));
  // With due and new moves: what the plain plan does comes first, and the rest after it, nothing asked twice.
  const mixed = new Map(done);
  mixed.set(card('e4 e5 Nf3 Nc6 Bb5'), dueNow);
  mixed.delete(card('Nf3 e5 e4 Nc6 d4'));
  const plain = branchPlan(ix, mixed, DEFAULT_TRAIN, day, lines, 'Study001');
  const more = branchAllPlan(ix, mixed, DEFAULT_TRAIN, day, lines, 'Study001');
  assert.deepEqual(more.lines.slice(0, plain.lines.length), plain.lines);
  assert.ok(more.lines.length > plain.lines.length);
  const every = more.lines.flatMap((l) => [...l.ask, ...l.teach]);
  assert.equal(new Set(every).size, every.length);
  // A suspended move is left alone; nothing learned at all: no more than the plain plan.
  const held = new Map(done);
  held.set(card('e4'), { ...notDue, suspended: true });
  assert.ok(!branchAllPlan(ix, held, DEFAULT_TRAIN, day, lines, 'Study001').lines.some((l) => l.ask.includes(card('e4'))));
  assert.deepEqual(branchAllPlan(ix, new Map(), DEFAULT_TRAIN, day, lines, 'Study001').lines, branchPlan(ix, new Map(), DEFAULT_TRAIN, day, lines, 'Study001').lines);
});
