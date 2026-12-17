// A wrong move refuted in a comment (PLAN.md §5.295): which comment line training shows after a wrong move.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import { findRefutation, type RefutationSource } from '../../../../src/core/train/refutation.ts';

const play = (sans: string[]) => {
  const pos = Chess.default();
  for (const san of sans) pos.play(parseSan(pos, san)!);
  return pos;
};

// After 1. e4 e5 2. Nf3 Nc6, White is asked 3. Bb5; the comments are on 2... Nc6 (lines from after it) and on 3. Bb5 (lines from before it).
const asked = play(['e4', 'e5', 'Nf3', 'Nc6']);
const prev = play(['e4', 'e5', 'Nf3']);
const bb5 = play(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']);
const onNc6 = (text: string): RefutationSource => ({ key: 'nc6', text, after: asked, before: prev });
const onBb5 = (text: string): RefutationSource => ({ key: 'bb5', text, after: bb5, before: asked });
const uci = (san: string) => makeUci(parseSan(asked, san)!);

test('a line from the wrong move, marked ?!, ? or ??, is its refutation', () => {
  for (const mark of ['?!', '?', '??']) {
    const r = findRefutation([onNc6(`Not as good: (3. Nxe5${mark} Nxe5 4. d4 Nc6)`)], asked, uci('Nxe5'));
    assert.equal(r?.key, 'nc6');
    assert.deepEqual(r?.line.sans, ['Nxe5', 'Nxe5', 'd4', 'Nc6']);
  }
});

test('a line written on the move asked, from the position before it, counts too', () => {
  const r = findRefutation([onBb5('(3. Nxe5? Nxe5 4. d4 Nc6) loses a piece')], asked, uci('Nxe5'));
  assert.equal(r?.key, 'bb5');
  assert.equal(r?.line.ucis.length, 4);
});

test('no refutation: unmarked, marked good, another move, a lone move, or another position', () => {
  assert.equal(findRefutation([onNc6('(3. Nxe5 Nxe5 4. d4)')], asked, uci('Nxe5')), undefined);
  assert.equal(findRefutation([onNc6('(3. Nxe5!? Nxe5 4. d4)')], asked, uci('Nxe5')), undefined);
  assert.equal(findRefutation([onNc6('(3. Nxe5?! Nxe5 4. d4)')], asked, uci('Bc4')), undefined);
  assert.equal(findRefutation([onNc6('(3. Nxe5?!)')], asked, uci('Nxe5')), undefined);
  // A line of Black's from after 3. Bb5 is not at the move asked.
  assert.equal(findRefutation([onBb5('(3... Nd4?! 4. Nxd4 exd4)')], asked, uci('Nxe5')), undefined);
});

test('the first line that fits, in the sources’ order; its own branches left out', () => {
  const r = findRefutation([onNc6('(3. Bc4 Bc5) (3. Nxe5?! Nxe5 (3... Qe7) 4. d4)'), onBb5('(3. Nxe5? Nxe5)')], asked, uci('Nxe5'));
  assert.equal(r?.key, 'nc6');
  assert.deepEqual(r?.line.sans, ['Nxe5', 'Nxe5', 'd4']);
  assert.equal(r?.line.parent, undefined);
});

test('castling in either spelling', () => {
  const pos = Chess.fromSetup(parseFen('r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 6 5').unwrap()).unwrap();
  const src: RefutationSource = { key: 'k', text: '(5. O-O?! Nxe4 6. Re1)', after: pos, before: undefined };
  assert.ok(findRefutation([src], pos, 'e1g1'));
  assert.ok(findRefutation([src], pos, 'e1h1'));
});
