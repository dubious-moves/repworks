// A checklist line's left-out moves (PLAN.md §5.285): a move in SAN matched whatever its
// disambiguation or check sign; the lines through one below the line's end left out of its
// repertoire lines, its positions (idea cards) and its storm; the moves its lines play there offered;
// the picks carrying them and the owner's order of the list.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { positionKeyOf } from '../../../../src/core/chess/positionKey.ts';
import { inOrder, orderOf, pickedOf, picksOf } from '../../../../src/core/games/checklist.ts';
import { LEAVE_OUT_MAX, leaveOutKey, leaveOutKeys, leavesThrough, leftOut, normalLeaveOut } from '../../../../src/core/games/leaveOut.ts';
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
  assert.ok(leftOut(keys, 'Bxf4+'));
  assert.ok(leftOut(keys, 'Nfd7'));
  assert.ok(!leftOut(keys, 'Bf4'), 'a bishop moving to f4 without taking is another move');
  assert.ok(!leftOut(new Set(), 'Bxf4'));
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

  // Each once as kept (7...Nbd7 and 7...Nd7 are one move left out), the most played first; our own moves not among them.
  assert.deepEqual(repliesBelow(ix, 'Study001', end, white), [
    { san: 'Nd7', lines: 2 },
    { san: 'c5', lines: 1 },
    { san: 'Qxd6', lines: 1 },
    { san: 'Bxf4', lines: 1 },
    { san: 'Nc6', lines: 1 },
    { san: 'cxd6', lines: 1 },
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
