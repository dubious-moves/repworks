// A mistake's deep analysis (PLAN.md §5.288): made from an engine answer, kept in the saved item, read back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deeper, deepLines, deepOf, readDeep } from '../../../../src/core/games/deep.ts';
import { judgeMove } from '../../../../src/core/games/grade.ts';
import { practiceMistakeItem, readSavedItem } from '../../../../src/core/games/saved.ts';

// The owner's 26. Qg3 position (2026-12-15), White to move.
const FEN = '6k1/r3q1pp/4p2r/3pP2P/ppnP3R/5NQ1/PPP5/2K3R1 w - - 1 26';

test('an engine answer kept: the lines for the side to move, at the depth all reached, their first moves', () => {
  const lines = [
    { depth: 24, score: { cp: 140 }, pv: ['g3f4', 'b4b3', 'a2a3', 'g8h8', 'f3g5', 'a7c7', 'c2b3', 'c4a3', 'c1d1', 'a4b3', 'h4h3', 'c7c8'] },
    { depth: 23, score: { cp: 36 }, pv: ['f3e1', 'e7d8'] },
    { depth: 23, score: { mate: -3 }, pv: ['g3g7'] },
    { depth: 23, score: { cp: 0 }, pv: [] },
  ];
  const d = deepOf(lines, 'white', 'SF19F')!;
  assert.equal(d.d, 23);
  assert.equal(d.e, 'SF19F');
  assert.deepEqual(d.l.map((l) => [l.u, l.s]), [['g3f4', 140], ['f3e1', 36], ['g3g7', -10000]]);
  assert.equal(d.l[0]!.pv.length, 10);
  // Black to move: the scores are Black's.
  assert.deepEqual(deepOf([{ depth: 20, score: { cp: 50 }, pv: ['e7e5'] }], 'black', 'SF18')!.l[0]!.s, -50);
  assert.equal(deepOf([], 'white', 'SF19F'), undefined);
  // The judge reads them as lines: Qf4 the best, Ne1 4 points behind.
  const j = judgeMove(deepLines(d), 'f3e1', undefined)!;
  assert.equal(j.exactBest, false);
  assert.equal(j.bestMove, 'g3f4');
});

test('read back: what isn’t one is dropped; a line’s moves must start with its move', () => {
  const d = { d: 24, e: 'SF19F', l: [{ u: 'g3f4', s: 140, pv: ['g3f4', 'b4b3'] }] };
  assert.deepEqual(readDeep(JSON.parse(JSON.stringify(d))), d);
  assert.deepEqual(readDeep({ d: 24, e: 'storm', l: [{ u: 'g3f4', s: 1, pv: ['f3e1'] }] })!.l[0]!.pv, ['g3f4']);
  assert.deepEqual(readDeep({ d: 24, e: 'storm', l: [{ u: 'g3f4', s: 1 }] })!.l[0]!.pv, ['g3f4']);
  for (const bad of [null, [], { d: 0, e: 'x', l: [{ u: 'g3f4', s: 1 }] }, { d: 24, e: 'x', l: [] }, { d: 24, e: 'x', l: [{ u: 'Qf4', s: 1 }] }, { d: 24, e: 'x', l: [{ u: 'g3f4', s: 'a' }] }, { d: 24.5, e: 'x', l: [{ u: 'g3f4', s: 1 }] }]) {
    assert.equal(readDeep(bad), undefined, JSON.stringify(bad));
  }
});

test('a deeper analysis replaces one; as deep, only with more lines', () => {
  const a = { d: 20, e: 'SF19F', l: [{ u: 'g3f4', s: 1, pv: ['g3f4'] }] };
  const b = { d: 22, e: 'SF19F', l: [{ u: 'g3f4', s: 1, pv: ['g3f4'] }] };
  assert.equal(deeper(undefined, a), true);
  assert.equal(deeper(a, b), true);
  assert.equal(deeper(b, a), false);
  assert.equal(deeper(a, { ...a, l: [...a.l, { u: 'f3e1', s: 0, pv: ['f3e1'] }] }), true);
  assert.equal(deeper(a, a), false);
  assert.equal(deeper(a, undefined), false);
});

test('a saved mistake keeps its analysis through the saved event', () => {
  const item = practiceMistakeItem({ move: { fenBefore: FEN, san: 'Nh2', uci: 'f3h2', wpDrop: 12, cpLoss: 80, bestCp: 70 }, color: 'white', now: 1_790_000_000_000 })!;
  const deep = { d: 24, e: 'SF19F', l: [{ u: 'g3f4', s: 140, pv: ['g3f4', 'b4b3'] }, { u: 'f3e1', s: 36, pv: ['f3e1'] }] };
  const back = readSavedItem(JSON.parse(JSON.stringify({ ...item, deep })));
  assert.equal(back?.kind, 'mistake');
  assert.deepEqual(back?.kind === 'mistake' ? back.deep : undefined, deep);
  // A broken one is left out, the item kept.
  const broken = readSavedItem({ ...item, deep: { d: 'x' } });
  assert.equal(broken?.kind === 'mistake' && broken.deep, undefined);
  assert.equal(readSavedItem({ ...item })?.kind, 'mistake');
});
