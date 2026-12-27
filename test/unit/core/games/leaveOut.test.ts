// A checklist line's left-out moves (PLAN.md §5.285): a move in SAN matched whatever its
// disambiguation or check sign; the lines through one below the line's end left out of its
// repertoire lines, its positions (idea cards) and its storm; the moves its lines play there offered;
// the picks carrying them and the owner's order of the list. With its number (§5.337), a move left
// out only as the opponent's next move after the end.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { positionKeyOf } from '../../../../src/core/chess/positionKey.ts';
import { inOrder, orderOf, pickedOf, picksOf } from '../../../../src/core/games/checklist.ts';
import { LEAVE_OUT_MAX, leaveOutKey, leaveOutKeys, leaveOutText, leaveOutWords, leavesThrough, leftOut, leftOutNow, misnumbered, nextNumber, normalLeaveOut, renumbered } from '../../../../src/core/games/leaveOut.ts';
import { branchPositions } from '../../../../src/core/ideas/branch.ts';
import { parseChapterFile } from '../../../../src/core/pgn/parse.ts';
import { indexStudies } from '../../../../src/core/repertoire/index.ts';
import { lineInScope, stormLines } from '../../../../src/core/storm/sources.ts';
import { linesThrough, repliesBelow } from '../../../../src/core/train/browse.ts';
import type { Chapter } from '../../../../src/core/study/model.ts';

test('a move left out is matched by piece, square and capture, a pawn as written, castling either way', () => {
  assert.equal(leaveOutKey('Bxf4'), 'Bxf4');
  assert.equal(leaveOutKey('Bxf4+'), 'Bxf4');
  assert.equal(leaveOutKey('Nbd7'), 'Nd7');
  assert.equal(leaveOutKey('N1xd7#'), 'Nxd7');
  assert.equal(leaveOutKey('Qh4xe1'), 'Qxe1');
  assert.equal(leaveOutKey('exd5'), 'exd5');
  assert.equal(leaveOutKey('e5!?'), 'e5');
  assert.equal(leaveOutKey('e8=Q+'), 'e8=Q');
  assert.equal(leaveOutKey('dxe8Q'), 'dxe8=Q');
  assert.equal(leaveOutKey('0-0-0'), 'O-O-O');
  assert.equal(leaveOutKey('O-O'), 'O-O');
  for (const bad of ['', 'bxf4', 'Bx', 'e9', 'axc5', 'Zf4', 'e2e4', 'Bxf4 Qxf4']) assert.equal(leaveOutKey(bad), undefined, bad);
  const keys = leaveOutKeys(['Bxf4', 'Nd7']);
  for (const next of [true, false]) {
    assert.ok(leftOut(keys, 'Bxf4+', next));
    assert.ok(leftOut(keys, 'Nfd7', next));
    assert.ok(!leftOut(keys, 'Bf4', next), 'a bishop moving to f4 without taking is another move');
    assert.ok(!leftOut(leaveOutKeys([]), 'Bxf4', next));
  }
  assert.deepEqual(normalLeaveOut(['Bxf4+', 'Nbd7', 'Bxf4', 'Nfd7']), ['Bxf4', 'Nd7']);
  assert.equal(normalLeaveOut(['Bxf4', 'nonsense']), undefined);
  assert.equal(normalLeaveOut(['a3', 'a4', 'b3', 'b4', 'c3', 'c4', 'd3', 'd4', 'e3', 'e4', 'f3', 'f4', 'g3', 'g4'])!.length, LEAVE_OUT_MAX);
  // Only the opponent's moves at or after `from`.
  const path = ['Nc3', 'd5', 'd4', 'Nf6', 'Bf4', 'Bf5'];
  const black = (i: number) => i % 2 === 1;
  assert.ok(leavesThrough(path, 2, black, leaveOutKeys(['Nf6'])));
  assert.ok(!leavesThrough(path, 4, black, leaveOutKeys(['Nf6'])), 'before the end');
  assert.ok(!leavesThrough(path, 0, black, leaveOutKeys(['Bf4'])), 'our own move');
});

test('a move left out with its number: only the opponent’s next move after the end', () => {
  const keys = leaveOutKeys(['5...Nbd7', 'Bxf4']);
  assert.ok(leftOut(keys, 'Nd7+', true));
  assert.ok(!leftOut(keys, 'Nd7', false), 'the same move later is met');
  assert.ok(leftOut(keys, 'Bxf4', false) && leftOut(keys, 'Bxf4', true));
  const path = ['Nc3', 'd5', 'd4', 'Nf6', 'Bf4', 'Bf5', 'e3', 'Nbd7'];
  const black = (i: number) => i % 2 === 1;
  assert.ok(leavesThrough(path, 6, black, leaveOutKeys(['4...Nd7'])), 'our 4. e3 comes first');
  assert.ok(!leavesThrough(path, 5, black, leaveOutKeys(['3...Nd7'])), 'Black’s next move is 3... Bf5');
  assert.ok(leavesThrough(path, 5, black, leaveOutKeys(['Nd7'])));
  assert.ok(!leavesThrough(path, 6, black, leaveOutKeys(['4...Nd7']), true), 'Black has moved since the end');

  // As kept: in its shortest spelling, once; left out at any point, not also as the next move.
  assert.deepEqual(normalLeaveOut(['5...Nbd7+', '5…Nfd7', 'Bxf4', '5...Bxf4', '05...O-O']), ['5...Nd7', 'Bxf4', '5...O-O']);
  assert.deepEqual(normalLeaveOut(['5...Bxf4', 'Bxf4']), ['Bxf4']);
  for (const bad of ['5...', '5..Bxf4', '5Bxf4', '...Bxf4', '5...Zf4', '5. Bxf4 Qxf4']) assert.equal(normalLeaveOut([bad]), undefined, bad);

  // Black's fifth move after nine moves (White to move after eight: the same); White's third after four.
  assert.equal(nextNumber(9, 'white'), '5...');
  assert.equal(nextNumber(8, 'white'), '5...');
  assert.equal(nextNumber(4, 'black'), '3.');
  assert.equal(nextNumber(3, 'black'), '3.');
  assert.equal(misnumbered(['5...Bd6', 'Bxf4'], 9, 'white'), undefined);
  assert.equal(misnumbered(['5...Bd6', '6...Bd6'], 9, 'white'), '6...Bd6');
  assert.equal(misnumbered(['5.Nf3'], 9, 'white'), '5.Nf3', 'White is ours');
  assert.equal(misnumbered(['3.Nf3'], 4, 'black'), undefined);
  assert.deepEqual(renumbered(['5...Bd6', 'Bxf4'], 11, 'white'), ['6...Bd6', 'Bxf4']);

  // Written, shown, and what is left of the list once the opponent has moved.
  assert.deepEqual(leaveOutWords('5... Bd6, 5 ...c6;Bxf4  5. Nf3 '), ['5...Bd6', '5...c6', 'Bxf4', '5.Nf3']);
  assert.deepEqual(leaveOutWords(' '), []);
  assert.deepEqual(['5...Bd6', 'Bxf4'].map((m) => leaveOutText(m, 'white')), ['5...Bd6', '…Bxf4']);
  assert.deepEqual(['5.Nf3', 'Nf3'].map((m) => leaveOutText(m, 'black')), ['5. Nf3', 'Nf3']);
  assert.deepEqual(leftOutNow(['5...Bd6', 'Bxf4'], true), ['5...Bd6', 'Bxf4']);
  assert.deepEqual(leftOutNow(['5...Bd6', 'Bxf4'], false), ['Bxf4']);
});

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

// The owner's case, in small: after 5...O-O Black can still trade on f4 (6. g4 Bxf4 7. Qxf4), which
// the line of 5...Bxf4 covers; the line of 5...O-O should cover the branches without the trade.
const LEAD = '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3';
const chapters = [
  chapter('Main', 'white', `${LEAD} O-O (5... Bxf4 6. Qxf4 O-O 7. g4) 6. g4 c5 (6... Bxf4 7. Qxf4 Nbd7 8. g5) (6... Nc6 7. g5 Nd7 8. Bxd6 cxd6) 7. Bxd6 Qxd6`),
  chapter('Other', 'black', '1. e4 e5 2. Nf3 Nc6'),
];
const ix = indexStudies([{ sid: 'Study001', kind: 'repertoire', chapters }]);
const white = (cid: string) => cid !== 'Other';
const end = after('Nc3 d5 d4 Nf6 Bf4 e6 e3 Bd6 Qf3 O-O');

test('a checklist line leaving out ...Bxf4: its repertoire lines and positions are those without the trade below its end', () => {
  const all = linesThrough(ix, 'Study001', end, white);
  assert.equal(all.length, 3);
  const without = linesThrough(ix, 'Study001', end, white, leaveOutKeys(['Bxf4']));
  assert.deepEqual(
    without.map((l) => l.path.slice(10).join(' ')),
    ['g4 c5 Bxd6 Qxd6', 'g4 Nc6 g5 Nd7 Bxd6 cxd6'],
  );
  // Our own Bxd6 is no opponent's move: leaving out ...Bxd6 changes nothing here; ...Nd7 takes 7...Nbd7's line and 7...Nd7's.
  assert.equal(linesThrough(ix, 'Study001', end, white, leaveOutKeys(['Bxd6'])).length, 3);
  assert.deepEqual(linesThrough(ix, 'Study001', end, white, leaveOutKeys(['Nd7'])).map((l) => l.path.at(-1)), ['Qxd6']);
  // The line of 5...Bxf4 isn't through 5...O-O at all: a move before the end never counts.
  assert.equal(linesThrough(ix, 'Study001', after('Nc3 d5 d4 Nf6 Bf4'), white, leaveOutKeys(['Bf5'])).length, 4);

  const positions = branchPositions(ix, 'Study001', end, white);
  const kept = branchPositions(ix, 'Study001', end, white, { keys: leaveOutKeys(['Bxf4']), opponentFirst: false });
  const traded = after('Nc3 d5 d4 Nf6 Bf4 e6 e3 Bd6 Qf3 O-O g4 Bxf4');
  assert.ok(positions.has(traded) && !kept.has(traded));
  assert.ok(kept.has(after('Nc3 d5 d4 Nf6 Bf4 e6 e3 Bd6 Qf3 O-O g4 c5 Bxd6 Qxd6')));
  assert.ok(kept.has(after('Nc3 d5 d4 Nf6 Bf4 e6 e3 Bd6 Qf3')), 'the lead-up stays');
  assert.equal(positions.size - kept.size, 4, 'the positions after 6...Bxf4, 7. Qxf4, 7...Nbd7 and 8. g5');

  // Each once as kept (7...Nbd7 and 7...Nd7 are one move left out), the most played first, and how many lines play it next; our own moves not among them.
  assert.deepEqual(repliesBelow(ix, 'Study001', end, white), [
    { san: 'Nd7', lines: 2, next: 0 },
    { san: 'c5', lines: 1, next: 1 },
    { san: 'Qxd6', lines: 1, next: 0 },
    { san: 'Bxf4', lines: 1, next: 1 },
    { san: 'Nc6', lines: 1, next: 1 },
    { san: 'cxd6', lines: 1, next: 0 },
  ]);
  // With ...Bxf4 left out, those of the lines it keeps.
  assert.deepEqual(repliesBelow(ix, 'Study001', end, white, leaveOutKeys(['Bxf4'])).map((r) => `${r.san} ${r.lines}`), ['c5 1', 'Qxd6 1', 'Nc6 1', 'Nd7 1', 'cxd6 1']);
});

test('a checklist line leaving out ...Bxf4: its storm keeps the lines without the trade', () => {
  const lines = stormLines(chapters.map((chapter) => ({ sid: 'Study001', chapter })));
  const scope = { kind: 'position' as const, key: end, sid: 'Study001', side: 'white' as const };
  const inAll = lines.filter((l) => lineInScope(l, scope));
  const inKept = lines.filter((l) => lineInScope(l, { ...scope, leaveOut: leaveOutKeys(['Bxf4']) }));
  assert.equal(inAll.length, 3);
  assert.equal(inKept.length, 2);
  assert.ok(inKept.every((l) => !l.path.slice(10).includes('Bxf4')));
  // A move of ours named the same leaves nothing out.
  assert.equal(lines.filter((l) => lineInScope(l, { ...scope, leaveOut: leaveOutKeys(['Bxd6']) })).length, 3);
});

// The owner's list of 2026-12-27: 5. Nf3 without the branches of 5...Bd6 and 5...c6, which are other lines of it; his 5...h6 line plays ...Bd6 at move 7.
const BF5 = '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 e6 5. Nf3';
const bf5 = [chapter('Main', 'white', `${BF5} Bd6 (5... c6 6. Ne5 Nbd7 7. g4) (5... h6 6. Bd3 Bxd3 7. cxd3 Bd6 (7... c6 8. O-O) 8. Qb3) 6. Ne5 O-O 7. g4`)];
const nf3 = 'Nc3 d5 d4 Nf6 Bf4 Bf5 e3 e6 Nf3';

test('a branch another checklist line has, left out by its move’s number: the same move later stays', () => {
  const ix = indexStudies([{ sid: 'Study001', kind: 'repertoire', chapters: bf5 }]);
  const at = after(nf3);
  const ends = (moves: string[]) => linesThrough(ix, 'Study001', at, white, leaveOutKeys(moves)).map((l) => l.path.slice(9).join(' '));
  assert.deepEqual(ends(['Bd6', 'c6']), [], 'at any point: his line goes too');
  assert.deepEqual(ends(['5...Bd6', '5...c6']), ['h6 Bd3 Bxd3 cxd3 Bd6 Qb3', 'h6 Bd3 Bxd3 cxd3 c6 O-O']);
  assert.deepEqual(ends(['5...Bd6', 'c6']), ['h6 Bd3 Bxd3 cxd3 Bd6 Qb3'], 'one of each');

  // Its idea cards: the positions after 7... Bd6, none after 5... Bd6.
  const kept = branchPositions(ix, 'Study001', at, white, { keys: leaveOutKeys(['5...Bd6', '5...c6']), opponentFirst: true });
  assert.ok(kept.has(after(`${nf3} h6 Bd3 Bxd3 cxd3 Bd6 Qb3`)));
  assert.ok(!kept.has(after(`${nf3} Bd6 Ne5`)) && !kept.has(after(`${nf3} c6`)));
  // A line that ends on Black's move: our move comes first, then Black's next.
  const h6 = branchPositions(ix, 'Study001', after(`${nf3} h6`), white, { keys: leaveOutKeys(['6...Bxd3']), opponentFirst: false });
  assert.ok(h6.has(after(`${nf3} h6 Bd3`)) && !h6.has(after(`${nf3} h6 Bd3 Bxd3`)));
  assert.equal(linesThrough(ix, 'Study001', after(`${nf3} h6`), white, leaveOutKeys(['6...Bd6'])).length, 2);

  // Its storm.
  const lines = stormLines(bf5.map((chapter) => ({ sid: 'Study001', chapter })));
  const scope = { kind: 'position' as const, key: at, sid: 'Study001', side: 'white' as const };
  const storm = (moves: string[]) => lines.filter((l) => lineInScope(l, { ...scope, leaveOut: leaveOutKeys(moves) })).length;
  assert.deepEqual([storm([]), storm(['5...Bd6', '5...c6']), storm(['Bd6', 'c6'])], [4, 2, 0]);

  // Offered: ...Bd6 is one line's next move, and a later one's of another; once 5... Bd6 is left out, only the later.
  const bd6 = (moves: string[]) => repliesBelow(ix, 'Study001', at, white, leaveOutKeys(moves)).find((r) => r.san === 'Bd6');
  assert.deepEqual(bd6([]), { san: 'Bd6', lines: 2, next: 1 });
  assert.deepEqual(bd6(['5...Bd6']), { san: 'Bd6', lines: 1, next: 0 });
});

test('picks carry their left-out moves (the latest pick deciding), and the order puts the lines its way', () => {
  const a = 'b1c3 d7d5';
  const b = 'b1c3 g8f6';
  const events = [
    { color: 'white' as const, m: a, on: true },
    { color: 'white' as const, m: b, on: true, x: ['Bxf4'] },
    { color: 'white' as const, m: a, on: true, x: ['e5', 'Nd7'] },
    { color: 'white' as const, m: b, on: false },
    { color: 'white' as const, m: b, on: true },
  ];
  // a picked again with moves left out keeps its place; b taken off and added again goes last.
  assert.deepEqual(pickedOf(events, 'white'), [
    { m: a, x: ['e5', 'Nd7'] },
    { m: b, x: [] },
  ]);
  assert.deepEqual(pickedOf(events.slice(0, 3), 'white'), [
    { m: a, x: ['e5', 'Nd7'] },
    { m: b, x: ['Bxf4'] },
  ]);
  assert.deepEqual(picksOf(events, 'white'), [a, b]);
  assert.deepEqual(pickedOf(events, 'black'), []);

  assert.equal(orderOf([], 'white'), undefined);
  assert.deepEqual(orderOf([{ color: 'white', lines: [a] }, { color: 'black', lines: [] }, { color: 'white', lines: [b, a] }], 'white'), [b, a]);
  const lines = ['k1', 'k2', 'k3', 'k4'].map((leafKey) => ({ v: { leafKey } }));
  const keys = (ls: { v: { leafKey: string } }[]) => ls.map((l) => l.v.leafKey);
  assert.deepEqual(keys(inOrder(lines, undefined)), ['k1', 'k2', 'k3', 'k4']);
  assert.deepEqual(keys(inOrder(lines, [])), ['k1', 'k2', 'k3', 'k4']);
  assert.deepEqual(keys(inOrder(lines, ['k3', 'gone', 'k1'])), ['k3', 'k1', 'k2', 'k4'], 'a line named nowhere follows, in its own order');
});
