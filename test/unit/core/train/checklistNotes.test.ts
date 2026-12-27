// A checklist line follows notes (PLAN.md §5.303, the owner, 2026-12-19): where one of its lines ends in a
// transposition, the lines below the note's home are its own too, inside them as well (a loop ends), the
// leave-out list past the note as before it, into another chapter or study of the side, never the other
// side's; the counts and Review all see each line once, and a line reached by a note is walked by it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import type { NormalMove } from 'chessops/types';
import { positionKeyOf } from '../../../../src/core/chess/positionKey.ts';
import { standardUci } from '../../../../src/core/chess/uci.ts';
import { leaveOutKeys } from '../../../../src/core/games/leaveOut.ts';
import { branchPositions, ideasOnLine } from '../../../../src/core/ideas/branch.ts';
import type { Idea } from '../../../../src/core/ideas/cards.ts';
import { repertoireCard, type CardId } from '../../../../src/core/progress/cards.ts';
import { newCard, State } from '../../../../src/core/progress/fsrs.ts';
import type { CardState } from '../../../../src/core/progress/replay.ts';
import { parseChapterFile } from '../../../../src/core/pgn/parse.ts';
import { indexStudies } from '../../../../src/core/repertoire/index.ts';
import type { Chapter } from '../../../../src/core/study/model.ts';
import { branchAllPlan, branchPlan, branchProgress, checklistLines, itemCards, linesThrough, notedPositions, repliesBelow } from '../../../../src/core/train/browse.ts';
import type { Day } from '../../../../src/core/train/queue.ts';
import { DEFAULT_TRAIN } from '../../../../src/core/train/settings.ts';
import { DAY } from '../../../support/reviewHistory.ts';

const HOUR = 3_600_000;
const start = Date.UTC(2026, 11, 19, 23);
const day: Day = { start, end: start + DAY, now: start + 9 * HOUR };

function chapter(cid: string, side: 'white' | 'black', moves: string): Chapter {
  const parsed = parseChapterFile(`[Orientation "${side}"]\n[ChapterName "${cid}"]\n\n${moves} *\n`, cid);
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.chapter;
}
const play = (sans: string) => {
  const pos = Chess.default();
  for (const san of sans.split(' ')) pos.play(parseSan(pos, san)!);
  return pos;
};
const after = (sans: string) => positionKeyOf(play(sans));
function card(sans: string): CardId {
  const moves = sans.split(' ');
  const pos = play(moves.slice(0, -1).join(' ') || 'e4');
  if (moves.length === 1) return repertoireCard(positionKeyOf(Chess.default()), standardUci(Chess.default(), parseSan(Chess.default(), moves[0]!) as NormalMove));
  return repertoireCard(positionKeyOf(pos), standardUci(pos, parseSan(pos, moves.at(-1)!) as NormalMove));
}
const reviewed = (due: number): CardState => ({
  card: { ...newCard(), state: State.review, stability: 3, difficulty: 5, reps: 1, lastReview: due - 3 * DAY, due },
  suspended: false,
  reviews: 1,
});
const notDue = reviewed(start + 5 * DAY);
const dueNow = reviewed(start - DAY);
const white = () => true;
const paths = (ls: readonly { path: readonly string[] }[]) => ls.map((l) => l.path.join(' '));

// The Bishop's Opening meets the Two Knights by move order. The checklist line ends at 2. Bc4: its own lines are
// 2... Nf6 3. Nf3 Nc6 (a line ending in the Two Knights, a "transposes to" note) and 3. d3 Nc6 4. Nf3 Be7 5. O-O.
// The Two Knights goes on with 4. d3 Bc5 5. c3, and 4. d3 Be7, a line ending back in the checklist line's own.
const MAIN = chapter('Main', 'white', '1. e4 e5 2. Nf3 (2. Bc4 Nf6 3. Nf3 (3. d3 Nc6 4. Nf3 Be7 5. O-O d6 6. c3) 3... Nc6 { transposes to 2. Nf3 Nc6 3. Bc4 Nf6 }) 2... Nc6 3. Bc4 Nf6 4. d3 Bc5 (4... Be7) 5. c3');
const BC4 = after('e4 e5 Bc4');
const ix = indexStudies([{ sid: 'Study001', kind: 'repertoire', chapters: [MAIN] }]);

test('a line ending in a note: the lines below the note’s home are the checklist line’s too, from the home on', () => {
  assert.deepEqual(paths(linesThrough(ix, 'Study001', BC4, white)), ['e4 e5 Bc4 Nf6 Nf3 Nc6', 'e4 e5 Bc4 Nf6 d3 Nc6 Nf3 Be7 O-O d6 c3']);
  const cl = checklistLines(ix, 'Study001', BC4, white);
  // Each line once, in the index's order; the two below the home taken in by the one note.
  assert.deepEqual(paths(cl.lines), ['e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Bc5 c3', 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7', 'e4 e5 Bc4 Nf6 Nf3 Nc6', 'e4 e5 Bc4 Nf6 d3 Nc6 Nf3 Be7 O-O d6 c3']);
  assert.equal(cl.own.size, 2);
  assert.equal(cl.parts.length, 1);
  const [part] = cl.parts;
  assert.deepEqual(part!.home, { sid: 'Study001', cid: 'Main', path: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6'] });
  assert.equal(part!.from.path.join(' '), 'e4 e5 Bc4 Nf6 Nf3 Nc6');
  assert.deepEqual(paths(part!.lines), ['e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Bc5 c3', 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7']);
  for (const l of part!.lines) assert.equal(cl.noted.get(l)?.at, 6);
  // Their moves from the home on are its moves; their own way there (2. Nf3, 3. Bc4) is the home's.
  assert.deepEqual(itemCards(cl, part!.lines[0]!), [card('e4 e5 Nf3 Nc6 Bc4 Nf6 d3'), card('e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Bc5 c3')]);
  // Their positions past the home, none on the way to it.
  const noted = notedPositions(ix, cl);
  assert.ok(noted.has(after('e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Bc5 c3')));
  assert.ok(!noted.has(after('e4 e5 Nf3')));
  // The opponent's moves below, the note's lines' too: the leave-out fold offers ...Bc5.
  assert.deepEqual(repliesBelow(ix, 'Study001', BC4, white).map((r) => r.san), ['Be7', 'Nf6', 'Nc6', 'Bc5', 'd6']);
});

test('a loop: a noted line ending back in the checklist line’s own lines ends the walk, nothing twice', () => {
  // 4... Be7 ends where the checklist line's 4. Nf3 Be7 goes on: its home's lines are taken already.
  const cl = checklistLines(ix, 'Study001', BC4, white);
  assert.equal(cl.lines.length, new Set(cl.lines).size);
  assert.equal(cl.parts.length, 1);
  // A note whose lines come back to its own position by a knight's shuffle: followed once, and the next
  // home of that position (chapter C, after B in the study) is never taken in.
  const loop = indexStudies([
    {
      sid: 'Study001',
      kind: 'repertoire',
      chapters: [
        chapter('A', 'white', '1. d4 Nf6 2. Nf3 d5 3. Bf4 e6 4. e3'),
        chapter('B', 'white', '1. d4 d5 2. Nf3 Nf6 3. Bf4 e6 4. e3 c5 (4... Ng8 5. Ng1 Nf6 6. Nf3) 5. c3'),
        chapter('C', 'white', '1. Nf3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Bd3'),
      ],
    },
  ]);
  const at = checklistLines(loop, 'Study001', after('d4 Nf6'), white);
  assert.deepEqual(paths(at.lines), ['d4 Nf6 Nf3 d5 Bf4 e6 e3', 'd4 d5 Nf3 Nf6 Bf4 e6 e3 c5 c3', 'd4 d5 Nf3 Nf6 Bf4 e6 e3 Ng8 Ng1 Nf6 Nf3']);
  assert.equal(at.parts.length, 1);
});

test('a leave-out applies past a note as before it; the lines it takes out stay in their own place', () => {
  // ...Bc5 left out: the note's 4... Bc5 line is not taken in, 4... Be7 is.
  const noBc5 = checklistLines(ix, 'Study001', BC4, white, leaveOutKeys(['Bc5']));
  assert.deepEqual(paths(noBc5.lines), ['e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7', 'e4 e5 Bc4 Nf6 Nf3 Nc6', 'e4 e5 Bc4 Nf6 d3 Nc6 Nf3 Be7 O-O d6 c3']);
  // ...Be7 left out: its own 4. Nf3 Be7 line and the note's 4... Be7 both go.
  const noBe7 = checklistLines(ix, 'Study001', BC4, white, leaveOutKeys(['Be7']));
  assert.deepEqual(paths(noBe7.lines), ['e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Bc5 c3', 'e4 e5 Bc4 Nf6 Nf3 Nc6']);
  // The checklist line ending at the home keeps every line below it whatever another line leaves out (its own
  // two, the line ending there, and by its 4... Be7 note the 4. Nf3 Be7 line).
  assert.equal(checklistLines(ix, 'Study001', after('e4 e5 Nf3 Nc6 Bc4 Nf6'), white).lines.length, 4);
  // A note behind a left-out move is never reached: ...Nc6 at 3... is the one way into it.
  assert.equal(checklistLines(ix, 'Study001', BC4, white, leaveOutKeys(['Nc6'])).parts.length, 0);
});

test('a move left out as the next one alone (§5.337): past a note only when the opponent hasn’t moved before it', () => {
  // The next move after 2. Bc4 is 2... Nf6, played before the note: the note's 4... Bc5 stays.
  assert.equal(checklistLines(ix, 'Study001', BC4, white, leaveOutKeys(['2...Bc5'])).lines.length, 4);
  assert.deepEqual(repliesBelow(ix, 'Study001', BC4, white).filter((r) => r.next).map((r) => `${r.san} ${r.next} ${r.lines}`), ['Nf6 2 2']);
  // The checklist line ends on 2... Nf6; our 3. Nf3 is the note, so Black's next move is the first below its home.
  const petroff = indexStudies([{ sid: 'Study001', kind: 'repertoire', chapters: [chapter('Main', 'white', '1. e4 e5 2. Nf3 (2. Bc4 Nf6 3. Nf3 { transposes to 2. Nf3 Nf6 3. Bc4 }) 2... Nf6 3. Bc4 Nxe4 (3... Nc6 4. d3 Nxe4 5. dxe4) 4. Nc3')] }]);
  const nf6 = after('e4 e5 Bc4 Nf6');
  const lines = (moves: string[]) => paths(checklistLines(petroff, 'Study001', nf6, white, leaveOutKeys(moves)).lines);
  assert.deepEqual(lines([]), ['e4 e5 Nf3 Nf6 Bc4 Nxe4 Nc3', 'e4 e5 Nf3 Nf6 Bc4 Nc6 d3 Nxe4 dxe4', 'e4 e5 Bc4 Nf6 Nf3']);
  assert.deepEqual(lines(['3...Nxe4']), ['e4 e5 Nf3 Nf6 Bc4 Nc6 d3 Nxe4 dxe4', 'e4 e5 Bc4 Nf6 Nf3']);
  assert.deepEqual(lines(['Nxe4']), ['e4 e5 Bc4 Nf6 Nf3']);
  assert.deepEqual(repliesBelow(petroff, 'Study001', nf6, white), [{ san: 'Nxe4', lines: 2, next: 1 }, { san: 'Nc6', lines: 1, next: 1 }]);
});

test('a note into another chapter, or another study of the side; never into the other side’s lines', () => {
  const A = chapter('A', 'white', '1. d4 Nf6 2. Nf3 d5');
  const B = chapter('B', 'white', '1. d4 d5 2. Nf3 Nf6 3. Bf4 e6 (3... c5 4. e3) 4. e3');
  // The other side's chapter goes on from the same position: not this checklist line's.
  const BLACK = chapter('Bl', 'black', '1. d4 d5 2. Nf3 Nf6 3. c4 e6');
  const one = indexStudies([{ sid: 'Study001', kind: 'repertoire', chapters: [BLACK, A, B] }]);
  const cl = checklistLines(one, 'Study001', after('d4 Nf6'), (cid) => cid !== 'Bl');
  assert.deepEqual(paths(cl.lines), ['d4 Nf6 Nf3 d5', 'd4 d5 Nf3 Nf6 Bf4 e6 e3', 'd4 d5 Nf3 Nf6 Bf4 c5 e3']);
  assert.equal(cl.parts[0]!.home.cid, 'B');
  // In another repertoire study: followed there when its own study has no home.
  const two = indexStudies([
    { sid: 'Study001', kind: 'repertoire', chapters: [A] },
    { sid: 'Study002', kind: 'repertoire', chapters: [B] },
  ]);
  const far = checklistLines(two, 'Study001', after('d4 Nf6'), white);
  assert.equal(far.parts[0]!.home.sid, 'Study002');
  assert.equal(far.lines.length, 3);
  // A reference study is no home: it is not in the training index.
  const ref = indexStudies([
    { sid: 'Study001', kind: 'repertoire', chapters: [A] },
    { sid: 'Study002', kind: 'reference', chapters: [B] },
  ]);
  assert.equal(checklistLines(ref, 'Study001', after('d4 Nf6'), white).parts.length, 0);
});

// The same in two chapters, no choice of ours anywhere: the Bishop's Opening's 4. Nf3 ends in the Two Knights' 4. d3.
const BISHOP = chapter('Bishop', 'white', '1. e4 e5 2. Bc4 Nf6 3. d3 Nc6 (3... c6 4. Nf3 d5 5. Bb3) 4. Nf3');
const TWO = chapter('TwoK', 'white', '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. d3 Bc5 (4... Be7 5. O-O d6 6. c3) (4... d6 5. c3) 5. c3');
const ix2 = indexStudies([{ sid: 'Study001', kind: 'repertoire', chapters: [BISHOP, TWO] }]);

test('the counts and Review all see a noted line once; Review all walks it by the note, from the checklist line’s order', () => {
  const cl = checklistLines(ix2, 'Study001', BC4, white);
  assert.equal(cl.own.size, 2);
  assert.equal(cl.lines.length, 5);
  const states = new Map<string, CardState>([...ix2.cards.keys()].map((c) => [c, notDue]));
  const p = branchProgress(ix2, states, DEFAULT_TRAIN, day, cl.lines, 'Study001');
  assert.equal(p.lines, 5);
  assert.equal(p.learned, 5);
  const all = branchAllPlan(ix2, states, DEFAULT_TRAIN, day, cl.lines, 'Study001', undefined, cl);
  const asked = all.lines.flatMap((l) => l.ask);
  assert.equal(asked.length, new Set(asked).size, 'each move asked once');
  // The Two Knights' own way in (2. Nf3, 3. Bc4, 4. d3) is not this checklist line's: never asked here.
  for (const c of [card('e4 e5 Nf3'), card('e4 e5 Nf3 Nc6 Bc4'), card('e4 e5 Nf3 Nc6 Bc4 Nf6 d3')]) assert.ok(!asked.includes(c), c);
  // Every move of its own and past the note asked.
  for (const c of [card('e4 e5 Bc4'), card('e4 e5 Bc4 Nf6 d3'), card('e4 e5 Bc4 Nf6 d3 Nc6 Nf3'), card('e4 e5 Bc4 Nf6 d3 c6 Nf3 d5 Bb3'), card('e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Bc5 c3'), card('e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O'), card('e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O d6 c3'), card('e4 e5 Nf3 Nc6 Bc4 Nf6 d3 d6 c3')]) assert.ok(asked.includes(c), c);
  assert.equal(asked.length, 10); // six of its own (1. e4 too), four past the note
  // A noted line's walk: the line ending in the note, then on from the home, as a transposition is walked.
  const walks = all.lines.map((l) => l.line.path.slice(0, l.end).join(' '));
  assert.ok(walks.every((w) => w.startsWith('e4 e5 Bc4')), walks.join(' | '));
  assert.ok(walks.includes('e4 e5 Bc4 Nf6 d3 Nc6 Nf3 Be7 O-O d6 c3'), walks.join(' | '));
});

test('a due move on a noted line is reviewed; one on its own way to the home is not this checklist line’s', () => {
  const cl = checklistLines(ix2, 'Study001', BC4, white);
  const states = new Map<string, CardState>([...ix2.cards.keys()].map((c) => [c, notDue]));
  states.set(card('e4 e5 Nf3'), dueNow);
  assert.deepEqual(branchPlan(ix2, states, DEFAULT_TRAIN, day, cl.lines, 'Study001', undefined, cl).lines, []);
  states.set(card('e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Bc5 c3'), dueNow);
  const plan = branchPlan(ix2, states, DEFAULT_TRAIN, day, cl.lines, 'Study001', undefined, cl);
  assert.deepEqual(plan.lines.flatMap((l) => l.ask), [card('e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Bc5 c3')]);
});

test('an idea card whose position sits behind a note is the checklist line’s with no link', () => {
  const cl = checklistLines(ix, 'Study001', BC4, white);
  const fen = makeFen(play('e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Bc5 c3').toSetup());
  const idea = { sid: 'Deck0001', cid: 'Ch1', card: 'i|Deck0001|Ch1', name: 'The c3 push', fen } as unknown as Idea;
  const own = branchPositions(ix, 'Study001', BC4, white);
  assert.deepEqual(ideasOnLine([idea], own), []);
  const all = new Set([...own, ...notedPositions(ix, cl).keys()]);
  assert.deepEqual(ideasOnLine([idea], all).map((o) => o.via), ['position']);
});
