// `audit.ts compare` (PLAN.md §5.289): two systems on whole subtrees, with made-up games and Practical rows. The positions
// of ours below a decision the most reached first and each once, the mean weighted by reach over those that have a value,
// the judge file's counts, deeprep's score line, and the table (a column a system, the cost against the first).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import type { CompactExplorer } from '../../../src/core/explorer/providers.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import type { Chapter } from '../../../src/core/study/model.ts';
import { compareTable, deepScore, judgeCounts, oursIn, positionsBelow, weighted, type SystemColumn } from '../../../scripts/audit/compare.ts';
import { inventory } from '../../../scripts/audit/inventory.ts';
import { sansOf } from '../../../scripts/audit/study.ts';

const chapter = (movetext: string): Chapter => {
  const p = parseChapterFile(`[Event "T"]\n[StudyName "T"]\n[ChapterName "Main"]\n[Orientation "white"]\n\n${movetext} *\n`, 'ch');
  if (!p.ok) throw new Error(p.reason);
  return p.chapter;
};
const fenAfter = (line: string) => {
  const pos = Chess.default();
  for (const san of sansOf(line)) pos.play(parseSan(pos, san)!);
  return makeFen(pos.toSetup());
};
const games = (table: Record<string, Record<string, number>>) => {
  const by = new Map(Object.entries(table).map(([line, moves]) => {
    const total = Object.values(moves).reduce((a, b) => a + b, 0);
    return [fenAfter(line), { total, white: total, draws: 0, black: 0, moves: Object.entries(moves).map(([san, n]) => ({ uci: '', san, white: n, draws: 0, black: 0, games: n })) } as CompactExplorer] as const;
  }));
  return (fen: string) => by.get(fen);
};

test('the positions of ours below a decision: the most reached first, a position two orders reach counted once', () => {
  // 2... e6 3. Nc3 c6 and 2... c6 3. Nc3 e6 reach one position; the second order ends in a note.
  const ch = chapter('1. d4 d5 2. c4 e6 (2... c6 3. Nc3 e6 { transposes to 1. d4 d5 2. c4 e6 3. Nc3 c6 } (3... Nf6 4. Nf3)) 3. Nc3 c6 (3... Nf6 4. Bg5) 4. e4');
  const g = games({ '1. d4': { d5: 1000 }, '1. d4 d5 2. c4': { e6: 500, c6: 300, dxc4: 200 }, '1. d4 d5 2. c4 e6 3. Nc3': { Nf6: 800, c6: 200 }, '1. d4 d5 2. c4 c6 3. Nc3': { e6: 600, Nf6: 400 } });
  const below = sansOf('1. d4 d5 2. c4');
  const inv = inventory([ch], ch, below, g);
  const list = positionsBelow(ch, inv, below);
  assert.deepEqual(list.map((p) => [p.line, p.ours]), [
    ['1. d4 d5 2. c4 e6', 'Nc3'],
    ['1. d4 d5 2. c4 e6 3. Nc3 Nf6', 'Bg5'],
    ['1. d4 d5 2. c4 c6', 'Nc3'],
    ['1. d4 d5 2. c4 e6 3. Nc3 c6', 'e4'],
    ['1. d4 d5 2. c4 c6 3. Nc3 Nf6', 'Nf3'],
  ]);
  // The shared position's reach counts both orders: 0.5 x 0.2 + 0.3 x 0.6.
  assert.ok(Math.abs(list[3]!.reach - 0.28) < 1e-12, String(list[3]!.reach));
  assert.equal(oursIn(ch).size, 7);
  // Weighted by reach, over those that have the value.
  const w = weighted(list.slice(0, 3), (p) => (p.ours === 'Bg5' ? undefined : p.ours === 'Nc3' && p.line.endsWith('e6') ? 60 : 50));
  assert.equal(w.valued, 2);
  assert.ok(Math.abs(w.mean! - (0.5 * 60 + 0.3 * 50) / 0.8) < 1e-9);
});

test("the judge file's counts, deeprep's score line, and the table", () => {
  assert.deepEqual(judgeCounts([{ stand: 'drilled', hardest: { cls: 'hard' } }, { stand: 'drilled', hardest: { cls: 'mid' } }, { stand: 'drilled', hardest: { cls: 'easy' } }, { stand: 'in a comment', drill: true }, { stand: 'not in the chapter', drill: false }]), { drilled: 3, hard: 1, mid: 1, wants: 1 });
  assert.equal(deepScore('Repertoire for White from …\n  Score 63.9% ±0.9 over 546,341 games; everyone scored 51.3% from there (+12.7).'), '63.9% ±0.9 on 546,341');
  assert.equal(deepScore('no score here'), undefined);
  const cell = (move: string, d5: number, n: number) => ({ move, d5, d7: d5 + 1, prepared: 55, gamesScore: 54.4, games: 327080, cdb: 0, positions: n, first: [{ n: 10, practical: { mean: 58.1, valued: 10, of: 10 }, prepared: { mean: 60.5, valued: 9, of: 10 }, games: { mean: 53.6, valued: 10, of: 10 } }], ends: { bad: 0, of: 19 } });
  const systems: SystemColumn[] = [
    { name: 'Now', positions: 1065, decisions: [{ ...cell('e3', 53.3, 198), judged: { drilled: 310, hard: 84, mid: 75, wants: 0 }, deep: '63.9% ±0.4 on 1,000' }] },
    { name: 'F', positions: 1028, decisions: [cell('f3', 51.1, 49)], cost: { gone: 86, his: 68, fileMoves: 103, fileComments: 17, deck: ['card "1b" answers wrong'] } },
  ];
  const table = compareTable(['1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5'], systems);
  assert.ok(table.includes('| Positions of ours in the chapter | 1,065 | 1,028 (-37) |'), table);
  assert.ok(table.includes('| **At 1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5** | e3 | f3 |'));
  assert.ok(/\| Practical d5 \/ d7 \([^|]*\) \| 53\.3 \/ 54\.3 \| 51\.1 \/ 52\.1 \|/.test(table));
  assert.ok(table.includes('| First 10: prepared | 60.5 (9 of 10) | 60.5 (9 of 10) |'));
  assert.ok(table.includes('| Drilled replies, hard / mid (the judge) | 310: 84 / 75 | not given (--judged) |'));
  assert.ok(table.includes('| Your positions that go | none | 86 (68 yours) |'));
  assert.ok(table.includes("| Your original file's moves that go | none | 103 (and 17 of your comments) |"));
  assert.ok(table.includes('| Deck check: lines that differ | none | 1: card "1b" answers wrong |'));
});
