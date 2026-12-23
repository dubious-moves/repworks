// What a lesson's board stands at before its next position (PLAN.md §5.317).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFen } from 'chessops/fen';
import { makeSquare } from 'chessops/util';
import { moveInto, type BoardPiece } from '../../../../src/core/board/moveInto.ts';

const read = (board: string) => new Map<string, BoardPiece>([...parseFen(`${board} w - - 0 1`).unwrap().board].map(([sq, p]) => [makeSquare(sq), { role: p.role, color: p.color }]));
const without = (m: Map<string, BoardPiece>, ...off: string[]) => new Map([...m].filter(([sq]) => !off.includes(sq)));
const same = (a: Map<string, BoardPiece>, b: Map<string, BoardPiece>) => assert.deepEqual([...a].sort(), [...b].sort());

const START = read('4k3/8/8/8/8/8/PPPPPPPP/4K2R');
const E3 = read('4k3/8/8/8/8/4P3/PPPP1PPP/4K2R');

test('a move into the whole board: everything in place but the piece moved', () => {
  same(moveInto(START, E3, E3), START);
});
test('a move into a board with pieces left out: they are off it already, the piece moved still where it was', () => {
  same(moveInto(START, E3, without(E3, 'a2', 'h1')), without(START, 'a2', 'h1'));
});
test('the piece moved is itself left out next: it goes from its square', () => {
  same(moveInto(START, E3, without(E3, 'e3')), START);
});
test('only what is left out changes, or the position not at all: nothing to animate', () => {
  same(moveInto(E3, E3, without(E3, 'a2')), without(E3, 'a2'));
});
test('a capture and its taking back; castling', () => {
  const a = read('4k3/8/8/3p4/4P3/8/8/4K2R');
  const b = read('4k3/8/8/3P4/8/8/8/4K2R');
  same(moveInto(a, b, b), a);
  same(moveInto(b, a, a), b);
  const c = read('4k3/8/8/3P4/8/8/8/5RK1');
  same(moveInto(b, c, c), b);
});
test('a jump is not animated: far apart, both sides moved, or two pieces of a kind', () => {
  const far = read('4k3/pppp4/8/8/8/8/8/4K3');
  same(moveInto(START, far, far), far);
  const both = read('8/4k3/8/8/8/4P3/PPPP1PPP/4K2R');
  same(moveInto(START, both, both), both);
  const two = read('4k3/8/8/8/8/3PP3/PPP2PPP/4K2R');
  same(moveInto(START, two, two), two);
});
