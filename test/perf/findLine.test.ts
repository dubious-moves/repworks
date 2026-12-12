// Find a line's run search (PLAN.md §5.210, 2026-12-12) as the owner types on a phone: a study the
// size of his 1. Nc3 repertoire (about 2,000 positions with a move of ours, several chapters) at
// least, every keystroke of a run searched over every chapter's tree. Run alone, after the other
// tests, like every timing test here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess, type Position } from 'chessops/chess';
import { makeSan } from 'chessops/san';
import type { NormalMove } from 'chessops/types';
import { findLine, type LineChapter } from '../../src/core/study/findLine.ts';
import type { Chapter, MoveNode } from '../../src/core/study/model.ts';
import { transpositions } from '../../src/core/study/transpositions.ts';
import { mulberry32 } from '../support/random.ts';

/** A chapter of a little over `leaves` lines, 20 to 40 plies deep, branching at random. */
function bigChapter(id: string, leaves: number, seed: number): Chapter {
  const random = mulberry32(seed);
  let left = leaves;
  const legal = (pos: Position): NormalMove[] => {
    const out: NormalMove[] = [];
    for (const [from, dests] of pos.allDests()) for (const to of dests) out.push(pos.board.pawn.has(from) && (to >> 3 === 0 || to >> 3 === 7) ? { from, to, promotion: 'queen' } : { from, to });
    return out;
  };
  const grow = (pos: Position, depth: number): MoveNode[] => {
    if (depth >= 20 + Math.floor(random() * 20) || pos.isEnd()) {
      left--;
      return [];
    }
    const moves = legal(pos);
    const want = left > 0 && random() < 0.25 ? 2 : 1;
    const children: MoveNode[] = [];
    const used = new Set<string>();
    for (let i = 0; i < want; i++) {
      const move = moves[Math.floor(random() * moves.length)]!;
      const san = makeSan(pos, move);
      if (used.has(san)) continue;
      used.add(san);
      const after = pos.clone();
      after.play(move);
      children.push({ san, comments: [], shapes: [], nags: [], startingComments: [], children: grow(after, depth + 1) });
    }
    return children;
  };
  const root = { comments: [], shapes: [], nags: [], startingComments: [], children: grow(Chess.default(), 0) };
  return { id, headers: [['Orientation', 'white']], root };
}

const RUNS = 9;

test('a run searched over a study of 2,000+ positions of ours, a keystroke at a time, each in under 10 ms', () => {
  const chapters: LineChapter[] = Array.from({ length: 8 }, (_, i) => ({ cid: `Ch${i}`, name: `Chapter ${i}`, chapter: bigChapter(`Ch${i}`, 100, i + 1) }));
  let ours = 0;
  let deep: string[] = [];
  for (const c of chapters) {
    const walk = (node: { children: MoveNode[] }, path: string[]) =>
      node.children.forEach((ch) => {
        const p = [...path, ch.san];
        if (p.length % 2) ours++;
        if (c.cid === 'Ch5' && p.length > deep.length) deep = p;
        walk(ch, p);
      });
    walk(c.chapter.root, []);
  }
  assert.ok(ours >= 2000, `only ${ours} positions of ours`);
  // The app keeps each chapter's transpositions between keystrokes.
  const reach = new Map(chapters.map((c) => [c.chapter, transpositions(c.chapter).reach]));
  const reachOf = (ch: Chapter) => reach.get(ch)!;
  // A run from the middle of a deep line, typed with numbers and without, a character at a time.
  const from = 15;
  const run = deep.slice(from, from + 4);
  const numbered = run.map((san, i) => ((from + i) % 2 ? (i ? san : `${Math.floor((from + i) / 2) + 1}... ${san}`) : `${(from + i) / 2 + 1}. ${san}`)).join(' ');
  let best = Infinity;
  let worst = 0;
  for (let r = 0; r < RUNS; r++) {
    let slowest = 0;
    for (const text of [numbered, run.join(' ')]) {
      for (let n = 1; n <= text.length; n++) {
        const start = performance.now();
        findLine(chapters, text.slice(0, n), 'Ch0', reachOf);
        slowest = Math.max(slowest, performance.now() - start);
      }
    }
    best = Math.min(best, slowest);
    worst = Math.max(worst, slowest);
  }
  const found = findLine(chapters, numbered, 'Ch0', reachOf)!;
  assert.ok(found.runs.some((h) => h.cid === 'Ch5' && h.from === from), `${numbered} not found`);
  console.log(`run search over ${ours} positions of ours: slowest keystroke ${best.toFixed(2)} ms (best of ${RUNS}; worst ${worst.toFixed(2)} ms)`);
  assert.ok(best < 10, `${best.toFixed(2)} ms`);
});
