// A checklist line's lines following notes (PLAN.md §5.303), as the checklist page reads them for each of
// its lines: a study the size of the owner's 1. Nc3 repertoire (about 2,500 lines, 17,000 positions in his
// data), where six of Black's third and fourth moves meet each other by move order, every other order
// written as a line ending in the transposition. On his data (2026-12-19, Node on the cloud's container)
// the walk over his 14 checklist lines took 5 ms with notes, 1 ms without. Run alone, after the other
// tests, like every timing test here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess, type Position } from 'chessops/chess';
import { makeSan, parseSan } from 'chessops/san';
import type { NormalMove } from 'chessops/types';
import { positionKeyOf } from '../../src/core/chess/positionKey.ts';
import { indexStudies } from '../../src/core/repertoire/index.ts';
import type { Chapter, MoveNode } from '../../src/core/study/model.ts';
import { checklistLines, linesThrough, notedPositions } from '../../src/core/train/browse.ts';
import { lineEnds } from '../../src/core/train/pools.ts';
import { mulberry32 } from '../support/random.ts';

const node = (san: string, children: MoveNode[] = []): MoveNode => ({ san, comments: [], shapes: [], nags: [], startingComments: [], children });

/** A random tree below `pos` of a little over `leaves` lines, `depth` plies deep at most, White's moves one a position. */
function grow(pos: Position, leaves: number, depth: number, random: () => number, branch = 0.35): MoveNode[] {
  let left = leaves;
  const go = (p: Position, d: number): MoveNode[] => {
    if (d >= depth || p.isEnd()) {
      left--;
      return [];
    }
    const moves: NormalMove[] = [];
    for (const [from, dests] of p.allDests()) for (const to of dests) moves.push(p.board.pawn.has(from) && (to >> 3 === 0 || to >> 3 === 7) ? { from, to, promotion: 'queen' } : { from, to });
    const want = p.turn === 'black' && left > 0 && random() < branch ? 3 : 1;
    const out: MoveNode[] = [];
    const used = new Set<string>();
    for (let i = 0; i < want; i++) {
      const move = moves[Math.floor(random() * moves.length)]!;
      const san = makeSan(p, move);
      if (used.has(san)) continue;
      used.add(san);
      const after = p.clone();
      after.play(move);
      out.push(node(san, go(after, d + 1)));
    }
    return out;
  };
  return go(pos, 0);
}

function after(sans: readonly string[]): Position {
  const pos = Chess.default();
  for (const san of sans) pos.play(parseSan(pos, san)!);
  return pos;
}

const PRE = ['Nc3', 'd5', 'd4', 'Nf6', 'Bf4'];
const BLACK = ['a6', 'e6', 'c6', 'g6', 'h6', 'b6'];

test('a checklist line’s lines following notes, for each of 14 lines of a 2,500-line study, in under 40 ms', () => {
  const random = mulberry32(7);
  // 3... X 4. e3 Y for each pair: the first order drilled (a tree below), the other a line ending in it.
  const third: MoveNode[] = BLACK.map((x) =>
    node(
      x,
      [
        node(
          'e3',
          BLACK.filter((y) => y !== x).map((y) => {
            const drilled = BLACK.indexOf(x) < BLACK.indexOf(y);
            return node(y, drilled ? grow(after([...PRE, x, 'e3', y]), 40, 14, random) : []);
          }),
        ),
      ],
    ),
  );
  let root: MoveNode[] = [node('Nc3', [node('d5', [node('d4', [node('Nf6', [node('Bf4', third)])])])])];
  const main: Chapter = { id: 'Main', headers: [['Orientation', 'white']], root: { comments: [], shapes: [], nags: [], startingComments: [], children: root } };
  // The rest of the study: other second moves, deep and wide.
  root = [node('Nc3', [node('e5', grow(after(['Nc3', 'e5']), 1400, 24, random, 0.6)), node('c5', grow(after(['Nc3', 'c5']), 700, 24, random, 0.6))])];
  const other: Chapter = { id: 'Other', headers: [['Orientation', 'white']], root: { comments: [], shapes: [], nags: [], startingComments: [], children: root } };
  const ix = indexStudies([{ sid: 'Big', kind: 'repertoire', chapters: [main, other] }]);
  assert.ok(ix.lines.length >= 2400, `only ${ix.lines.length} lines`);
  lineEnds(ix); // read once per index, as the line list already does
  // 14 checklist lines: the six third moves, and eight of the fourth.
  const items = [...BLACK.map((x) => [...PRE, x]), ...BLACK.slice(0, 4).flatMap((x) => BLACK.filter((y) => y !== x).slice(0, 2).map((y) => [...PRE, x, 'e3', y]))].map((m) => positionKeyOf(after(m)));
  const inSide = () => true;
  const own = items.map((k) => linesThrough(ix, 'Big', k, inSide).length);
  const cls = items.map((k) => checklistLines(ix, 'Big', k, inSide));
  // The notes were followed: 3... b6's own lines are five notes, each into another order's tree.
  assert.equal(own[5], 5);
  assert.equal(cls[5]!.parts.length, 5);
  assert.ok(cls[5]!.lines.length > 50, `${cls[5]!.lines.length} lines`);
  let best = Infinity;
  for (let r = 0; r < 9; r++) {
    const start = performance.now();
    for (const k of items) notedPositions(ix, checklistLines(ix, 'Big', k, inSide));
    best = Math.min(best, performance.now() - start);
  }
  let plain = Infinity;
  for (let r = 0; r < 9; r++) {
    const start = performance.now();
    for (const k of items) linesThrough(ix, 'Big', k, inSide);
    plain = Math.min(plain, performance.now() - start);
  }
  console.log(`14 checklist lines over ${ix.lines.length} lines, ${ix.reached.size} positions: ${best.toFixed(1)} ms following notes, ${plain.toFixed(1)} ms without (best of 9)`);
  assert.ok(best < 40, `${best.toFixed(1)} ms`);
});
