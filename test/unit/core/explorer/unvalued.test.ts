// Practical read a position as finished too early (PLAN.md §5.245, answers-2026-12-02): at 1. Nc3 d5 2. d4 Nf6 3. Bf4 e6
// 4. e3 Bd6 5. Qf3 Bxf4 6. Qxf4 O-O 7. g4 e5 8. dxe5 Nxg4 9. Be2 Qh4 10. h3, ChessDB listed one move for Black (10...
// Qxf2+, -385, from a 2-ply line) while Maia gives 10... g5 60% and 10... f5 13%. The search left out every reply with no
// ChessDB eval, so the row rested on 10... Qxf2+ alone (2%): depth 1, "complete", +3.85. The ChessDB answers below are
// the cache's (the testing data repo's audit-cache); Maia's shares are the report's. FENs are placeholders: only the side
// to move matters to the search.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateRow, practicalValued, UNVALUED_MAX, type SearchProvider } from '../../../../src/core/explorer/search.ts';
import { createRootSearch } from '../../../../src/core/explorer/rounds.ts';

const cdb = (moves: [string, number][]) => ({ status: 'ok' as const, moves: moves.map(([san, score]) => ({ san, uci: san, score })) });

interface Pos {
  ex?: { total: number; moves: { san: string; uci: string; games: number; white: number; draws: number; black: number }[] };
  cdb?: ReturnType<typeof cdb>;
  next?: Record<string, string>;
  maia?: [string, number][];
}

// After 10. h3, Black to move; no games in the index.
function tree(childrenKnown: boolean): Record<string, Pos> {
  return {
    'root w - -': { next: { h3: 'h3 b - -', Nxd5: 'nxd5 b - -' } },
    'h3 b - -': {
      ex: { total: 0, moves: [] },
      cdb: cdb([['Qxf2+', -385]]),
      maia: [['g5', 0.6], ['f5', 0.13], ['h5', 0.08], ['Qh6', 0.05], ['Qxf2+', 0.02]],
      next: { g5: 'g5 w - -', f5: 'f5 w - -', h5: 'h5 w - -', Qh6: 'qh6 w - -', 'Qxf2+': 'qxf2 w - -' },
    },
    // The positions after each reply, White to move: ChessDB's answers as the cache holds them.
    ...(childrenKnown
      ? {
          'g5 w - -': { cdb: cdb([['hxg4', 719]]) },
          'f5 w - -': { cdb: cdb([['Rh2', 707]]) },
          'h5 w - -': { cdb: cdb([['Rh2', 755]]) },
          'qh6 w - -': { cdb: cdb([['Bxg4', 673]]) },
        }
      : {}),
    'qxf2 w - -': { cdb: cdb([['Kxf2', 385]]) },
    'nxd5 b - -': { ex: { total: 0, moves: [] }, cdb: cdb([['Nc6', -317]]), maia: [['Nc6', 0.9]], next: { Nc6: 'nc6 w - -' } },
    'nc6 w - -': { cdb: cdb([['Nxc7', 317]]) },
  };
}

function provider(pos: Record<string, Pos>): SearchProvider {
  return {
    explorer: (fen: string) => Promise.resolve(pos[fen]?.ex ?? null),
    chessdb: (fen: string) => Promise.resolve(pos[fen]?.cdb ?? { status: 'unknown', moves: [] }),
    maia: (fen: string) => Promise.resolve((pos[fen]?.maia ?? []).map(([san, prob]) => ({ san, prob }))),
    child: (fen: string, san: string) => {
      // Deeper positions the fake does not name: unknown to ChessDB, so leaves.
      const [name, side] = fen.split(' ');
      return pos[fen]?.next?.[san] ?? `${name}-${san} ${side === 'w' ? 'b' : 'w'} - -`;
    },
  } as unknown as SearchProvider;
}

const OPTS = { maia: true, explorerFree: true };

test('10. h3: the likely replies Maia gives are valued from the positions they lead to, not left out', async () => {
  const r = await evaluateRow(provider(tree(true)), 'root w - -', 'h3', 1, OPTS);
  assert.equal(r.state, 'value');
  const sans = (r.replies ?? []).map((x) => x.san);
  // Before: ['Qxf2+'] alone, the row's value ChessDB's +3.85.
  assert.deepEqual(sans, ['g5', 'f5', 'h5', 'Qh6', 'Qxf2+']);
  assert.ok(r.value! > 90, `h3 now rests on 10... g5 and the rest: ${r.value}`);
  assert.equal(r.unvalued, 0);
});

test('10. h3: likely replies with no value anywhere are counted, and the row is never complete on the rest', async () => {
  const r = await evaluateRow(provider(tree(false)), 'root w - -', 'h3', 1, OPTS);
  assert.deepEqual((r.replies ?? []).map((x) => x.san), ['Qxf2+']);
  // Maia's shares are normalised over what it gave (0.88): 0.86 of it left with no value.
  assert.ok(Math.abs(r.unvalued! - 0.86 / 0.88) < 1e-9, `unvalued ${r.unvalued}`);
  assert.equal(r.frontier, 0);
  assert.equal(practicalValued({ value: r.value, state: r.state, unvalued: r.unvalued }), false);
  // The rounds: before, depth 1 and "complete"; now they go on to the depth limit and stop there.
  const finals: { san: string; depth?: number; complete?: boolean }[] = [];
  const s = createRootSearch({
    rootFen: 'root w - -',
    opts: { ...OPTS, maxPly: 4 },
    makeProvider: () => provider(tree(false)),
    onResult: (san, res) => {
      if (res.final) finals.push({ san, depth: res.depth, complete: res.complete });
    },
    onError: (san, e) => assert.fail(`${san}: ${String(e)}`),
  });
  s.add(['h3', 'Nxd5']);
  await s.done();
  const h3 = finals.filter((f) => f.san === 'h3').at(-1)!;
  assert.notEqual(h3.complete, true, 'h3 read as complete on one reply ChessDB alone gave');
  assert.equal(h3.depth, 3);
  // The control: a row whose replies are all valued is complete as before.
  assert.equal(finals.filter((f) => f.san === 'Nxd5').at(-1)!.complete, true);
});

test('a row with a few unvalued replies deep down is still read; from UNVALUED_MAX it is not', () => {
  assert.equal(practicalValued({ value: 60, state: 'value' }), true);
  assert.equal(practicalValued({ value: 60, state: 'value', unvalued: UNVALUED_MAX / 2 }), true);
  assert.equal(practicalValued({ value: 60, state: 'value', unvalued: UNVALUED_MAX }), false);
  assert.equal(practicalValued({ value: 60, state: 'few' }), false);
});
