// `audit.ts grow` (PLAN.md §5.289): a system's subtree grown under the audit's own rules, with made-up answers in place of
// Practical, the explorer, Stockfish and the judge (no network, no engine).
//
// - The choice of a move, on the numbers the batch bf5-systems-2026-12-15 kept (its trees' Practical rows at depth 5, its
//   depth 7 reports, its calls' ChessDB and Stockfish numbers; the owner's own 1. Nc3 repertoire, his local index): the
//   same choices the batch made by hand, each by the rule it named, or the difference with its reason.
// - What `chooseMove` asks for before it decides (a named candidate at depth 5, the contenders at depth 7, Stockfish).
// - The growing loop: the most reached first, one Practical request a position however many orders reach it, a note into
//   the study, a budget that stops it and a run that resumes.
// - The lines for apply: the comments in the house style (lint finds nothing), a drilled order first, notes.
// - The deciding loop with a made-up judge: what it names is drilled with the line up to it, a reply the tree lacks is
//   grown, a line end that scores badly is carried on.
// - A subtree the system cuts: the note that led into it takes it whole, with its comments.
// - A pattern among the siblings that formed after a position was chosen (the most reached is chosen first): marked
//   `SIBLING DIFFERS`, `CLOSE` inside 3 points, the move left for the batch.
//
// Controls run on this file (2026-12-15), each undone after it failed the test named:
// - chooseMove deciding at depth 5 with a contender inside 3 points → "what it asks for";
// - the sibling rule keeping the siblings' move whatever the gap → "the bf5 batch's choices" (4... Bd6 5. g4);
// - growLoop asking a position again for its second order → "the growing loop";
// - assignPaths ignoring the drilled set → "the lines for apply" (the note to a position only a comment has);
// - drilledBy leaving out the replies above a drilled one → "the deciding loop";
// - siblingsAfter never reading a gap as inside 3 → "a pattern among the siblings".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Chess } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { makeSquare } from 'chessops/util';
import { fenKey } from '../../../src/core/explorer/search.ts';
import { chapterFileText } from '../../../src/core/pgn/write.ts';
import { positionKeyOf, type PositionKey } from '../../../src/core/chess/positionKey.ts';
import type { CompactExplorer } from '../../../src/core/explorer/providers.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import type { Chapter } from '../../../src/core/study/model.ts';
import { WIDTH_DEFAULT } from '../../../scripts/audit/judge.ts';
import { singleBranches } from '../../../scripts/audit/singles.ts';
import { lintComment } from '../../../scripts/audit/lint.ts';
import { applyOps, type Ops } from '../../../scripts/audit/ops.ts';
import { lineOf, nodeAtSans, sansOf, theirLeaves, transposeNotes, visits } from '../../../scripts/audit/study.ts';
import {
  applied,
  assignPaths,
  callsOf,
  chooseMove,
  cutAndReroot,
  edgeId,
  growSettings,
  lineOfPath,
  newOrphans,
  newTree,
  positionAt,
  replyKind,
  siblingOf,
  treeLines,
  treeReplies,
  withLines,
  writtenAt,
  type ChooseIn,
  type GrowTree,
  type Judged,
  type ReportCandidate,
  type Row,
} from '../../../scripts/audit/grow.ts';
import { decide, growLoop, riskAfter, siblingsAfter, type GrowOpts, type GrowPorts, type PracticalAsk, type Reading } from '../../../scripts/audit/growrun.ts';
import { replay, wallTimes } from '../../../scripts/audit/growreplay.ts';

/** Rows as the bf5 batch's files hold them: [san, value, games, ChessDB (centipawns, White's side), unvalued]. */
type R = [string, number, number, number?, number?];
const rows = (list: readonly R[]): Row[] => list.map(([san, value, games, cdb, unvalued]) => ({ san, ...((unvalued ?? 0) >= 0.25 ? { said: value, unvalued: unvalued!, short: `UNVALUED ${Math.round(100 * unvalued!)}%` } : { value, said: value }), games, ...(cdb !== undefined ? { cdb } : {}) }));
const sfMap = (o: Record<string, number>) => new Map(Object.entries(o));
/** `chooseMove` driven as the command drives it: what it needs is given from the fixture, and what was asked is kept. */
function choose(o: ChooseIn, give: { rows7?: Row[]; sf?: Record<string, number>; d5?: Row[]; maia?: Row[] } = {}) {
  let input = { ...o };
  const asked: string[] = [];
  for (let i = 0; i < 6; i++) {
    const res = chooseMove(input);
    if ('chosen' in res) return { ...res.chosen, asked };
    if (res.needs.d5) {
      asked.push(`d5 ${res.needs.d5.join(',')}`);
      input = { ...input, rows5: [...input.rows5, ...(give.d5 ?? []).filter((r) => res.needs.d5!.includes(r.san))] };
    }
    if (res.needs.d7) {
      asked.push(`d7 ${res.needs.d7.join(',')}`);
      input = { ...input, rows7: res.needs.d7.map((san) => (give.rows7 ?? []).find((r) => r.san === san) ?? { san, games: 0, short: 'not asked at depth 7 in the batch' }) };
    }
    if (res.needs.sf) {
      asked.push(`sf ${res.needs.sf.join(',')}`);
      input = { ...input, sf: sfMap({ ...Object.fromEntries(res.needs.sf.map((s) => [s, 0])), ...Object.fromEntries([...(input.sf ?? [])]), ...(give.sf ?? {}) }) };
    }
    // Practical with Maia's replies (his rule of 2026-12-16): the bf5 batch had none, so it gives no row.
    if (res.needs.maia) {
      asked.push('maia');
      input = { ...input, rowsMaia: give.maia ?? [] };
    }
  }
  throw new Error('chooseMove kept asking');
}

test("the bf5 batch's choices: each move it chose by hand, by the rule it named", () => {
  // F's root, 1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5: the system's own move, measured and not chosen (Practical d5 has e3 above it).
  const root = choose({ rows5: rows([['e3', 53.3, 624688, 0], ['Nb5', 52.4, 188342, 0], ['Qd2', 52.4, 39581, -18], ['Nf3', 52.2, 167557, 0], ['f3', 51.1, 327080, 0]]), forced: { move: 'f3', reason: 'System F: f3 with ...Nf6 and Bf4 in too.' } });
  assert.equal(root.move, 'f3');
  assert.equal(root.rule, 'forced');
  assert.equal(root.practical, 'e3');
  assert.match(root.why, /Measured, not chosen: Practical d5 has e3 53\.3 against f3 51\.1/);

  // 4. f3 e6: the batch forced 5. e3 after its depth 7 and the engines. Since his ChessDB tie-break (2026-12-21) it is
  // 5. Qd2: 1.0 under e3 at depth 7, ChessDB -0.01 against -0.11 (10 cp, the bar where ChessDB's best is at 0.00 or under),
  // Stockfish 19 -0.12 against -0.25 (not against it).
  const e6 = choose(
    { rows5: rows([['e3', 56.2, 11059, -11], ['h4', 54.9, 10324, -62], ['Qd2', 53.5, 13450, -1], ['a3', 52.0, 6711, -28], ['g4', 51.5, 193669, 0], ['e4', 47.9, 5651, -103]]) },
    { rows7: rows([['e3', 56.7, 11059, -11], ['h4', 55.9, 10324, -62], ['Qd2', 55.7, 13450, -1]]), sf: { e3: -25, h4: -84, Qd2: -12 } },
  );
  assert.equal(e6.move, 'Qd2');
  assert.equal(e6.rule, 'ChessDB breaks the tie');
  assert.equal(e6.practical, 'e3');
  assert.ok(e6.flags.includes('CLOSE'));
  assert.match(e6.why, /ChessDB Qd2 -0\.01 against e3 -0\.11, 10 cp ahead \(the bar 10, ChessDB's best at 0\.00 or under\)/);
  assert.deepEqual(e6.asked, ['d7 e3,h4,Qd2', 'sf e3,h4,Qd2'], 'the three rows within 3 at depth 5 go to depth 7 and to Stockfish; g4, 4.7 under, does not');
  // The same with ChessDB's best above 0.00: the bar is 15, and 10 cp does not break the tie; Practical's top stands, no CLOSE.
  const e6up = choose(
    { rows5: rows([['e3', 56.2, 11059, 39], ['h4', 54.9, 10324, -12], ['Qd2', 53.5, 13450, 49], ['a3', 52.0, 6711, 22], ['g4', 51.5, 193669, 0], ['e4', 47.9, 5651, -53]]) },
    { rows7: rows([['e3', 56.7, 11059, 39], ['h4', 55.9, 10324, -12], ['Qd2', 55.7, 13450, 49]]), sf: { e3: 25, h4: -34, Qd2: 38 } },
  );
  assert.equal(e6up.move, 'e3');
  assert.equal(e6up.rule, 'Practical');
  assert.ok(!e6up.flags.includes('CLOSE'), 'Practical\'s top kept: no CLOSE (h4-plan-2026-12-16: CLOSE only where the choice moved off the top or the siblings\' move)');

  // 4. f3 Nc6: the batch kept 5. g4, the f3 system's move, against an edge of 0.8 at depth 7 (a plan move here: its twins are in other lines).
  const plan = { move: 'g4', reason: "The f3 system's move with ...Nf6 in, as after 2... Bf5 3. f3 Nf6 and 2... c6 3. Bf4 Bf5 4. f3 Nf6." };
  const nc6 = choose(
    { rows5: rows([['e3', 58.7, 4629, -1], ['Qd2', 58.3, 3830, 0], ['h4', 58.1, 1507, -74, 0.047], ['g4', 55.0, 25444, 1], ['Nb5', 52.6, 4919, -29]]), prefer: plan },
    { rows7: rows([['e3', 59.5, 4629, -1], ['Qd2', 59.3, 3830, 0], ['h4', 58.7, 1507, -74], ['g4', 58.7, 25444, 1]]), sf: { e3: 10, Qd2: 5, h4: -20, g4: 0 } },
  );
  assert.equal(nc6.move, 'g4');
  assert.equal(nc6.rule, 'the plan move');
  assert.equal(nc6.practical, 'e3');
  assert.match(nc6.why, /Practical d7 e3 59\.5, g4 58\.7 \(0\.8 under\)/);
  assert.ok(nc6.asked.some((a) => a.startsWith('d7') && a.includes('g4')), 'a plan move 3.7 under at depth 5 is still asked at depth 7');

  // 4. f3 a6: 5. g4 again, 2.4 under 5. h4 at depth 7, ChessDB for it.
  const a6 = choose(
    { rows5: rows([['h4', 57.3, 1793, -21], ['e3', 54.4, 4141, -1], ['g4', 54.4, 23041, 0], ['Qd2', 54.1, 3399, 0, 0.04], ['e4', 52.5, 1260, -13]]), prefer: plan },
    { rows7: rows([['h4', 59.0, 1793, -21], ['g4', 56.6, 23041, 0], ['e3', 54.9, 4141, -1]]), sf: { h4: -5, g4: 0, e3: 0 } },
  );
  assert.equal(a6.move, 'g4');
  assert.equal(a6.rule, 'the plan move');

  // 4. f3 h6: the batch forced 5. e4 on its depth 7 (60.9); depth 5 has it 4.6 above every row, so it is decided there.
  const h6 = choose({ rows5: rows([['e4', 59.4, 417, 0], ['Qd2', 54.8, 942, 0], ['h4', 53.6, 420, 0], ['e3', 51.9, 1592, 0], ['g4', 51.6, 10526, 0]]) });
  assert.equal(h6.move, 'e4');
  assert.equal(h6.rule, 'Practical');
  assert.deepEqual(h6.asked, []);

  // 4. f3 a6 5. g4 Bg6 6. h4 h6: Practical's top (7. e4) rests 29% on unvalued replies; ChessDB's best of the rows near it is 7. e3, the batch's move.
  const unvalued = choose({ rows5: rows([['e4', 55.8, 63, -10, 0.29], ['Qd2', 53.5, 568, -8], ['e3', 52.6, 8856, 0], ['Nh3', 52.3, 262, -28], ['h5', 51.0, 2554, -11], ['Bg2', 50.5, 345, -125]]) }, { sf: { e4: 0, Qd2: -5, e3: 0, Nh3: -30, h5: -10 } });
  assert.equal(unvalued.move, 'e3');
  assert.equal(unvalued.rule, 'ChessDB decides');
  assert.match(unvalued.why, /not read \(e4 55\.8 UNVALUED 29%/);

  // F's comment line at 9... c4: 10. b3 said higher but 88% unvalued, ChessDB level, Stockfish 19 clearly for b3 (the batch's "b3 for the first build's a4").
  const b3 = choose({ rows5: rows([['b3', 61.2, 12, 68, 0.88], ['a4', 59.1, 40, 68]]) }, { sf: { b3: 119, a4: 56 } });
  assert.equal(b3.move, 'b3');

  // N, 3. Bf4 e6 4. e3 Bd6: built first as the siblings' 5. Nf3 on depth 5's 2.5; depth 7 has 5. g4 4.2 above it, and the screen turned it.
  // Here depth 7 is asked before anything is chosen. (5. Nge2, 0.1 under at depth 5, had no depth 7 in the batch: not read.)
  const bd6 = choose(
    { rows5: rows([['g4', 55.3, 2299, 0], ['Nge2', 55.2, 4863, 0], ['Nf3', 52.8, 9461, 0], ['Qf3', 52.2, 2800, -65], ['Bg3', 52.1, 17502, -3]]), sibling: { move: 'Nf3', text: '4... Nf6 and 4... c6 at 1. Nc3 d5 2. d4 Bf5 3. Bf4 e6 4. e3' } },
    { rows7: rows([['g4', 58.3, 2299, 0], ['Nf3', 54.1, 9461, 0]]), sf: { g4: 0, Nf3: 0, Nge2: 0 } },
  );
  assert.equal(bd6.move, 'g4');
  assert.equal(bd6.rule, 'Practical');
  assert.ok(bd6.flags.includes('SIBLING DIFFERS'), "our move is not the siblings': its comment says why");
  assert.match(bd6.why, /Nf3 is 4\.2 under/);

  // N, 3. Bf4 e6: 4. e3 heads for the e3, Nf3, Ne5 tree, 1.0 under 4. f3 at depth 7 (the batch: "CLOSE: within 3, the system move").
  const e3 = choose(
    { rows5: rows([['f3', 55.0, 78684, -1], ['e3', 54.4, 210169, 0], ['Qd2', 53.2, 17034, -1], ['Nf3', 52.2, 72728, -1]]), prefer: { move: 'e3', reason: 'System N heads for the e3, Nf3, Ne5 tree.' } },
    { rows7: rows([['f3', 56.0, 78684, -1], ['e3', 55.0, 210169, 0]]), sf: { f3: 5, e3: 5, Qd2: 0, Nf3: 0 } },
  );
  assert.equal(e3.move, 'e3');
  assert.equal(e3.rule, 'the plan move');

  // N, 4. e3 Bb4: built first as deck rule 6's 5. Bd3; depth 7 has 5. h4 3.8 above it.
  const bb4 = choose(
    { rows5: rows([['h4', 59.1, 381, 0], ['Ne2', 57.3, 6961, 0], ['f3', 56.6, 2756, -3], ['a3', 55.6, 5469, 8, 0.05], ['Bd3', 55.1, 9557, 4]]), prefer: { move: 'Bd3', reason: 'Deck rule 6: the bishop to d3 against ...Bb4.' } },
    { rows7: rows([['h4', 59.6, 381, 0], ['Bd3', 55.8, 9557, 4], ['Ne2', 57.0, 6961, 0], ['f3', 56.5, 2756, -3]]), sf: { h4: 0, Bd3: 5, Ne2: 0, f3: 0 } },
  );
  assert.equal(bb4.move, 'h4', 'a plan move 3.8 under at depth 7 is not kept');
  assert.equal(bb4.rule, 'Practical');
});

test('what it asks for before it decides, and the rules between close rows', () => {
  const base: Row[] = rows([['Nf3', 60, 5000, 20], ['Bd3', 58.5, 4000, 25], ['h4', 52, 300, -10]]);
  // The siblings' move is not among the rows: asked at depth 5 first.
  const first = chooseMove({ rows5: base, sibling: { move: 'Qf3', text: '4... Bd6 and 4... Be7 at 1. Nc3 d5' } });
  assert.deepEqual(first, { needs: { d5: ['Qf3'] } });
  // Two rows inside 3 points: depth 7, never a choice at depth 5.
  // Depth 7 and Stockfish on the contenders asked together (the command runs them side by side).
  assert.deepEqual(chooseMove({ rows5: base }), { needs: { d7: ['Nf3', 'Bd3'], sf: ['Nf3', 'Bd3'] } });
  const at7 = rows([['Nf3', 60.5, 5000, 20], ['Bd3', 59, 4000, 25]]);
  assert.deepEqual(chooseMove({ rows5: base, rows7: at7 }), { needs: { sf: ['Nf3', 'Bd3'] } });
  // Both engines clearly for the row 1.5 under: the engines decide.
  const lifted = chooseMove({ rows5: base, rows7: rows([['Nf3', 60.5, 5000, 20], ['Bd3', 59, 4000, 60]]), sf: sfMap({ Nf3: 10, Bd3: 55 }) });
  assert.ok('chosen' in lifted && lifted.chosen.move === 'Bd3' && lifted.chosen.rule === 'the engines decide');
  // One engine only (Stockfish 0.45 for Bd3, ChessDB 0.05: under the tie-break's 15 cp): Practical's top stands.
  const kept = chooseMove({ rows5: base, rows7: rows([['Nf3', 60.5, 5000, 20], ['Bd3', 59, 4000, 25]]), sf: sfMap({ Nf3: 10, Bd3: 55 }) });
  assert.ok('chosen' in kept && kept.chosen.move === 'Nf3' && !kept.chosen.flags.includes('CLOSE'));
  // ChessDB alone 0.40 ahead within 3 (his tie-break, 2026-12-21), Stockfish not 0.30 against it: ChessDB's best.
  const tied = chooseMove({ rows5: base, rows7: rows([['Nf3', 60.5, 5000, 20], ['Bd3', 59, 4000, 60]]), sf: sfMap({ Nf3: 10, Bd3: 20 }) });
  assert.ok('chosen' in tied && tied.chosen.move === 'Bd3' && tied.chosen.rule === 'ChessDB breaks the tie' && tied.chosen.flags.includes('CLOSE'));
  // Stockfish 0.30 or more against it: not taken.
  const sfAgainst = chooseMove({ rows5: base, rows7: rows([['Nf3', 60.5, 5000, 20], ['Bd3', 59, 4000, 60]]), sf: sfMap({ Nf3: 50, Bd3: 20 }) });
  assert.ok('chosen' in sfAgainst && sfAgainst.chosen.move === 'Nf3');
  // The siblings' move 1.5 under is kept; with an engine clearly against it, it is not.
  const sib = { move: 'Bd3', text: '4... c5 and 4... a6 at 1. Nc3 d5' };
  const keepSib = chooseMove({ rows5: base, rows7: at7, sibling: sib, sf: sfMap({ Nf3: 10, Bd3: 5 }) });
  assert.ok('chosen' in keepSib && keepSib.chosen.move === 'Bd3' && keepSib.chosen.rule === "the siblings' move" && keepSib.chosen.practical === 'Nf3');
  const against = chooseMove({ rows5: base, rows7: at7, sibling: sib, sf: sfMap({ Nf3: 50, Bd3: 5 }) });
  assert.ok('chosen' in against && against.chosen.move === 'Nf3' && against.chosen.flags.includes('SIBLING DIFFERS'));
  // A move that transposes into lines we play comes before the siblings' move.
  const moved = chooseMove({ rows5: base, rows7: at7, sibling: { move: 'Nf3', text: 'x' }, transposes: [{ move: 'Bd3', to: '1. Nc3 d5 2. d4 e6 3. Bf4 Nf6 4. e3 c5 5. Bd3' }], sf: sfMap({ Nf3: 10, Bd3: 5 }) });
  assert.ok('chosen' in moved && moved.chosen.move === 'Bd3' && moved.chosen.rule === 'a transposition');
  // A top on a handful of games gives way to the row with games behind it.
  const few = rows([['Bxb8', 66, 1], ['Nxc5', 62, 2339]]);
  const backed = chooseMove({ rows5: few, rows7: few, sf: sfMap({ Bxb8: 10, Nxc5: 15 }) });
  assert.ok('chosen' in backed && backed.chosen.move === 'Nxc5' && backed.chosen.rule === 'the data-backed move');
  // The screen has Practical's top 0.60 behind a move no row has: that move is asked at depth 5 before the choice.
  const alone = rows([['Nf3', 60, 5000, 20], ['h4', 52, 300, -10]]);
  assert.deepEqual(chooseMove({ rows5: alone, screen: [{ san: 'g4', cp: 80 }, { san: 'Nf3', cp: 20 }] }), { needs: { d5: ['g4'] } });
  const settled = chooseMove({ rows5: [...alone, ...rows([['g4', 55, 20, 30]])], screen: [{ san: 'g4', cp: 80 }, { san: 'Nf3', cp: 20 }] });
  assert.ok('chosen' in settled && settled.chosen.move === 'Nf3' && settled.chosen.flags.includes('FLAG'), 'Practical settles the flag: 5 above the screen\'s move');
  // No row at all: Practical with Maia's replies first (his rule of 2026-12-16), then Stockfish's best, said as a judgement.
  assert.deepEqual(chooseMove({ rows5: [] }), { needs: { maia: true } });
  assert.deepEqual(chooseMove({ rows5: [], rowsMaia: [] }), { needs: { best: true } });
  const none = chooseMove({ rows5: [], rowsMaia: [], best: 'Kb1' });
  assert.ok('chosen' in none && none.chosen.rule === 'Stockfish, no row' && none.chosen.flags.includes('ASK') && none.chosen.flags.includes('ENGINE ONLY'));
});

test("a reply's place by the judge's numbers, and the siblings' move", () => {
  const s = growSettings({ floor: 1 / 5000, width: { ...WIDTH_DEFAULT, floor: 2500 }, likelyOneIn: 20000 });
  assert.equal(replyKind(0.3, 1 / 100, s), 'full');
  assert.equal(replyKind(0.03, 1 / 3000, s), 'shown', 'under 5% and under the floor of 1 in 2,500: the width rule makes it a line, our move alone');
  assert.equal(replyKind(0.03, 1 / 2000, s), 'full', 'at the floor it is never narrow');
  assert.equal(replyKind(0.3, 1 / 8000, s), 'shown', 'a likely reply under the bar is shown with our move');
  assert.equal(replyKind(0.3, 1 / 30000, s), undefined);
  assert.equal(replyKind(0.015, 1 / 100, s), undefined, 'under 2% the inventory does not list it');
  const pos = positionAt(sansOf('1. Nc3 d5 2. d4 Nf6 3. Bf4 a6'))!;
  const at = '1. Nc3 d5 2. d4 Nf6 3. Bf4';
  assert.deepEqual(siblingOf(pos, 5, at, [{ san: 'e6', ours: 'e3' }, { san: 'c5', ours: 'e3' }, { san: 'Bf5', ours: 'f3' }]), { move: 'e3', text: '3... e6 and 3... c5 at 1. Nc3 d5 2. d4 Nf6 3. Bf4' });
  assert.equal(siblingOf(pos, 5, at, [{ san: 'e6', ours: 'e3' }, { san: 'Bf5', ours: 'f3' }]), undefined, 'one against one is no pattern');
});

/* ------------------------------------------------------------------ a made-up system */

const key = (line: string): string => positionKeyOf(positionAt(sansOf(line))!);
const cand = (san: string, value: number, games = 500): ReportCandidate => ({ san, state: 'value', value, depth: 5, complete: true, games, cdb: 10 });
const ex = (moves: Record<string, number>): CompactExplorer => {
  const total = Object.values(moves).reduce((a, b) => a + b, 0);
  return { total, white: total, draws: 0, black: 0, moves: Object.entries(moves).map(([san, n]) => ({ uci: '', san, white: n, draws: 0, black: 0, games: n })) } as CompactExplorer;
};
/** Practical's rows where we move, by line; the games after our move, by the line with it. */
const ROWS: Record<string, ReportCandidate[]> = {
  '1. d4 d5': [cand('c4', 60, 1000), cand('Nf3', 55, 900)],
  '1. d4 d5 2. c4 e6': [cand('Nc3', 58), cand('Nf3', 57.5)],
  '1. d4 d5 2. c4 c6': [cand('Nc3', 57)],
  '1. d4 d5 2. c4 Nf6': [cand('cxd5', 62)],
  '1. d4 d5 2. c4 e5': [cand('dxe5', 65)],
  '1. d4 d5 2. c4 e6 3. Nc3 Nf6': [cand('Bg5', 60)],
  '1. d4 d5 2. c4 e6 3. Nc3 c6': [cand('e4', 59), cand('e3', 55)],
  '1. d4 d5 2. c4 c6 3. Nc3 Nf6': [cand('Nf3', 56)],
  '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7': [cand('e3', 57)],
  '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Nbd7': [cand('e3', 58)],
  '1. d4 d5 2. c4 Nf6 3. cxd5 Nxd5': [cand('e4', 61)],
};
const GAMES: Record<string, Record<string, number>> = {
  '1. d4 d5 2. c4': { e6: 500, c6: 300, dxc4: 150, Nf6: 30, e5: 20 },
  '1. d4 d5 2. c4 e6 3. Nc3': { Nf6: 800, c6: 200 },
  '1. d4 d5 2. c4 c6 3. Nc3': { e6: 600, Nf6: 400 },
  '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5': { Be7: 700, Nbd7: 300 },
  '1. d4 d5 2. c4 Nf6 3. cxd5': { Nxd5: 1000 },
};
const byKey = <T>(table: Record<string, T>) => new Map(Object.entries(table).map(([line, v]) => [key(line), v]));

function world() {
  const rowsAt = byKey(ROWS);
  const gamesAt = new Map(Object.entries(GAMES).map(([line, v]) => [key(line), ex(v)]));
  const asks: { line: string; depth: number; rows: boolean; candidates: string[] }[] = [];
  const saved: string[] = [];
  const ports: GrowPorts = {
    practical: async (list: readonly PracticalAsk[], depth) => {
      for (const a of list) asks.push({ line: a.node.line, depth, rows: a.rows, candidates: a.candidates });
      return new Map(list.map((a) => [a.node.key, (rowsAt.get(a.node.key) ?? []).map((c) => (depth === 7 ? { ...c, depth: 7, value: c.value! + 0.5 } : c))]));
    },
    games: async (fen) => gamesAt.get(fen.split(' ').slice(0, 4).join(' ')),
    screen: async () => [],
    sf: async (_fen, sans) => new Map(sans.map((s) => [s, 10])),
    // The study has 2... dxc4 by another order.
    place: (k) => (k === key('1. d4 d5 2. c4 dxc4') ? '1. c4 d5 2. d4 dxc4' : undefined),
    studyReplies: () => [],
    save: (t) => saved.push(JSON.stringify(t)),
    note: () => undefined,
    now: () => 0,
  };
  // No floor, so the 3% and 2% replies are narrow: our move alone.
  const settings = growSettings({ floor: 1 / 5000, width: WIDTH_DEFAULT, likelyOneIn: 20000 });
  const opts: GrowOpts = { settings, forced: new Map(), prefer: new Map(), white: true, batch: 2 };
  const tree = newTree({ study: 'TestTest', chapter: 'ch', system: 'T', root: sansOf('1. d4 d5'), reach: 0.5, stamp: 's' });
  return { ports, opts, tree, asks, saved, settings };
}
const nodeAt = (tree: GrowTree, line: string) => tree.nodes[key(line)]!;

test('the growing loop: the most reached first, one request a position, a note into the study, a budget and a resume', async () => {
  const w = world();
  // A budget of two positions: the root alone, then the most reached reply.
  const short = await growLoop(w.tree, w.ports, { ...w.opts, maxAsked: 2 });
  assert.match(short.stopped ?? '', /^the positions given \(2\): 5 position\(s\) not grown, the most reached 1 in 5 \(1\. d4 d5 2\. c4 e6 3\. Nc3 Nf6\)/);
  assert.deepEqual(w.asks.filter((a) => a.depth === 5 && a.rows).map((a) => a.line), ['1. d4 d5', '1. d4 d5 2. c4 e6']);
  assert.equal(nodeAt(w.tree, '1. d4 d5').chosen?.move, 'c4');
  // Resumed from what was kept: nothing chosen is asked again.
  const tree = JSON.parse(w.saved.at(-1)!) as GrowTree;
  const before = w.asks.length;
  const rest = await growLoop(tree, w.ports, w.opts);
  assert.equal(rest.stopped, undefined);
  assert.ok(!w.asks.slice(before).some((a) => a.rows && ['1. d4 d5', '1. d4 d5 2. c4 e6'].includes(a.line)), 'a position chosen before the stop is not asked again');
  // 2... e6 3. Nc3 against 3. Nf3, 0.5 apart: depth 7 on the two, then the choice.
  assert.deepEqual(w.asks.filter((a) => a.depth === 7).map((a) => [a.line, a.candidates]), [['1. d4 d5 2. c4 e6', ['Nc3', 'Nf3']]]);
  assert.ok(!nodeAt(tree, '1. d4 d5 2. c4 e6').chosen?.flags.includes('CLOSE'), 'the top kept: no CLOSE');
  // One position by two orders (2... e6 3. Nc3 c6 and 2... c6 3. Nc3 e6): one node, asked once, its reach the sum.
  const twice = nodeAt(tree, '1. d4 d5 2. c4 e6 3. Nc3 c6');
  assert.equal(twice.from.length, 2);
  assert.ok(Math.abs(twice.reach - (0.25 * 0.2 + 0.15 * 0.6)) < 1e-12, `its reach over both orders, ${twice.reach}`);
  assert.equal(w.asks.filter((a) => a.rows && key(a.line) === twice.key).length, 1);
  // The narrow replies have our move alone; the reply the study has by another order is a note.
  assert.equal(nodeAt(tree, '1. d4 d5 2. c4 Nf6').kind, 'shown');
  assert.deepEqual(nodeAt(tree, '1. d4 d5 2. c4 Nf6').replies, []);
  assert.equal(nodeAt(tree, '1. d4 d5').replies!.find((r) => r.san === 'dxc4')!.note, '1. c4 d5 2. d4 dxc4');
  assert.equal(Object.values(tree.nodes).filter((n) => n.chosen).length, 10);
});

test('the engines\' best reply after our move, whatever its share, kept with the choice and named in the risk where it is the worst (his refutation rule, 2026-12-16)', async () => {
  const w = world();
  // After 1. d4 d5 2. c4: the engines' best reply 2... e5, our side -3.00 after it (made up), whatever its share.
  const asked: string[] = [];
  w.ports.bestReply = async (fen) => {
    asked.push(fen);
    return fen.split(' ').slice(0, 4).join(' ') === fen4('1. d4 d5 2. c4') ? { san: 'e5', cp: -300, by: 'ChessDB' } : undefined;
  };
  await growLoop(w.tree, w.ports, w.opts);
  const root = nodeAt(w.tree, '1. d4 d5');
  assert.deepEqual(root.chosen!.refutation, { san: 'e5', cp: -300, by: 'ChessDB', found: root.chosen!.refutation!.found, of: root.chosen!.refutation!.of });
  assert.ok(root.chosen!.refutation!.of! > 0, 'how many games after our move, and how many found it');
  assert.ok(!asked.includes(fen4('1. d4 d5 2. c4 Nf6 3. cxd5')), 'a shown node is not asked');
  riskAfter(w.tree, w.settings);
  assert.ok(root.deep, 'the root has its backed-up score');
  assert.ok(root.chosen!.flags.includes('REFUTATION'));
  assert.match(root.deep!.line ?? '', /REFUTATION 2\.\.\. e5: found by [\d,]+ of [\d,]+, ChessDB \+3\.00 for Black/);
  const call = callsOf(w.tree, new Map()).find((c) => c.line === '1. d4 d5')!;
  assert.match(call.refutation ?? '', /^REFUTATION 2\.\.\. e5: found by/);
});

test('a move of ours into a position the study continues from: one note on it, its replies the study\'s (H2\'s 6. h4 Bxf4 7. Qxf4, h4-plan-2026-12-16)', async () => {
  const w = world();
  // The study has the position after 4. Bg5 by another order: the line ends on 4. Bg5, not on each of 4... Be7 and 4... Nbd7.
  const other = '1. d4 Nf6 2. c4 e6 3. Nc3 d5 4. Bg5';
  const place = w.ports.place;
  w.ports.place = (k) => (k === key('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5') ? other : place(k));
  await growLoop(w.tree, w.ports, w.opts);
  const nf6 = nodeAt(w.tree, '1. d4 d5 2. c4 e6 3. Nc3 Nf6');
  assert.equal(nf6.chosen?.move, 'Bg5');
  assert.equal(nf6.into, other);
  assert.deepEqual(nf6.replies, []);
  assert.equal(w.tree.nodes[key('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7')], undefined, 'nothing grown below it');
  assert.ok(!w.asks.some((a) => a.line.includes('4. Bg5 ')), 'nor asked');
  const inTree = assignPaths(w.tree);
  const lines = treeLines({ tree: w.tree, drilled: new Set(treeReplies(w.tree).filter((x) => inTree.has(x.node.key)).map((x) => x.edge)) });
  const at = lines.lines.filter((l) => l.includes('4. Bg5'));
  assert.deepEqual(at, [`1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 {transposes to ${other}}`]);
  // apply takes it, and the study reads it as the line end's note to where the position goes on.
  const study = chapterOf(`${other} Be7 5. e3`);
  const done = applyOps(study, { chapter: study.id, lines: at });
  assert.deepEqual(done.errors, []);
  const notes = transposeNotes([done.chapter]);
  assert.deepEqual([notes.notes, notes.dead, notes.stale], [1, [], []]);
  // A tree an older run grew, with the replies read, is read again: the line ends on the note.
  const old = world();
  await growLoop(old.tree, old.ports, old.opts);
  assert.ok(nodeAt(old.tree, '1. d4 d5 2. c4 e6 3. Nc3 Nf6').replies!.length > 0);
  old.ports.place = w.ports.place;
  await growLoop(old.tree, old.ports, old.opts);
  assert.deepEqual(nodeAt(old.tree, '1. d4 d5 2. c4 e6 3. Nc3 Nf6').replies, []);
  assert.equal(nodeAt(old.tree, '1. d4 d5 2. c4 e6 3. Nc3 Nf6').into, other);
});

test('Stockfish beside Practical: the screen runs during the batch\'s depth 5 run and the contenders\' searches during depth 7, the same choices (h4-plan-2026-12-16, speed)', async () => {
  const plain = world();
  await growLoop(plain.tree, plain.ports, plain.opts);
  const w = world();
  const running = { 5: 0, 7: 0 };
  const seen = { screenIn5: 0, sfIn7: 0, screen: 0, sf: 0 };
  const practical = w.ports.practical;
  w.ports.practical = async (list, depth) => {
    running[depth]++;
    await new Promise((r) => setTimeout(r, 15));
    try {
      return await practical(list, depth);
    } finally {
      running[depth]--;
    }
  };
  w.ports.screen = async () => {
    seen.screen++;
    await new Promise((r) => setTimeout(r, 1));
    if (running[5]) seen.screenIn5++;
    return [];
  };
  const sfPort = w.ports.sf;
  w.ports.sf = async (fen, sans) => {
    seen.sf++;
    await new Promise((r) => setTimeout(r, 1));
    if (running[7]) seen.sfIn7++;
    return sfPort(fen, sans);
  };
  await growLoop(w.tree, w.ports, w.opts);
  assert.ok(seen.screenIn5 > 0 && seen.screenIn5 === seen.screen, `every screen while depth 5 ran: ${JSON.stringify(seen)}`);
  assert.ok(seen.sfIn7 > 0, `Stockfish on contenders while depth 7 ran: ${JSON.stringify(seen)}`);
  const moves = (t: GrowTree) => Object.fromEntries(Object.values(t.nodes).filter((n) => n.chosen).map((n) => [n.line, n.chosen!.move]));
  assert.deepEqual(moves(w.tree), moves(plain.tree), 'the same move at every position');
  assert.equal(w.asks.length, plain.asks.length, 'the same requests');
});

test('a grown tree replayed from what it recorded: the same move everywhere, what each part asked, the wall time with Stockfish beside Practical (growreplay.ts)', async () => {
  const w = world();
  await growLoop(w.tree, w.ports, w.opts);
  const got = await replay(w.tree, { white: true, batch: 2 });
  assert.deepEqual(got.differs, []);
  assert.equal(got.same, Object.values(w.tree.nodes).filter((n) => n.chosen).length);
  const t = wallTimes(got.events, { d5: 16, d7: 20, screen: 2, sf: 2 });
  assert.equal(t.byKind.d5.units, Object.values(w.tree.nodes).filter((n) => n.chosen).length, 'each position asked once at depth 5');
  assert.ok(t.byKind.screen.units > 0 && t.byKind.sf.units > 0);
  assert.equal(t.sequential, t.byKind.d5.seconds + t.byKind.d7.seconds + t.byKind.screen.seconds + t.byKind.sf.seconds);
  assert.ok(t.overlapped < t.sequential, `${t.overlapped} < ${t.sequential}`);
  assert.ok(t.overlapped >= t.byKind.d5.seconds + t.byKind.d7.seconds, 'never less than Practical alone');
});

test("a pattern among the siblings that formed after a position was chosen: marked, never changed", () => {
  // 3... e6 is the most reached and was chosen first (Nb5, with e3 1.5 under it); 3... c5 and 3... a6 then both got e3.
  const tree = newTree({ study: 'TestTest', chapter: 'ch', system: 'T', root: sansOf('1. Nc3 d5 2. d4 Nf6'), reach: 0.5, stamp: 's' });
  const root = tree.nodes[tree.rootKey]!;
  const chosen = (move: string) => ({ move, rule: 'Practical' as const, why: `Practical d5: ${move}.`, numbers: '', flags: [] as string[] });
  root.chosen = { ...chosen('Bf4'), rule: 'forced' };
  root.replies = [];
  const add = (reply: string, share: number, ours: string, rows5: Row[]) => {
    const path = [...root.path, 'Bf4', reply];
    const k = key(lineOfPath(path));
    tree.nodes[k] = { key: k, path, line: lineOfPath(path), fen: '', from: [{ key: root.key, san: reply }], reach: 0.5 * share, kind: 'full', rows5, chosen: chosen(ours), replies: [] };
    root.replies!.push({ san: reply, key: k, share, games: 1000, reach: 0.5 * share, to: true });
    return tree.nodes[k]!;
  };
  const e6 = add('e6', 0.4, 'Nb5', rows([['Nb5', 53, 400], ['e3', 51.5, 900]]));
  const c5 = add('c5', 0.2, 'e3', rows([['e3', 54, 300]]));
  const a6 = add('a6', 0.1, 'e3', rows([['e3', 52, 100]]));
  assert.deepEqual(siblingsAfter(tree, () => [], 3).map((n) => n.line), [e6.line]);
  assert.equal(e6.chosen!.move, 'Nb5', 'the move stands: the batch settles it');
  assert.deepEqual(e6.chosen!.flags, ['SIBLING DIFFERS', 'CLOSE']);
  assert.match(e6.chosen!.why, /The siblings \(chosen after it: 3\.\.\. c5 and 3\.\.\. a6 at 1\. Nc3 d5 2\. d4 Nf6 3\. Bf4\) are met with e3, 1\.5 under ours at Practical: inside 3, the rule keeps the siblings' move/);
  assert.deepEqual([c5.chosen!.flags, a6.chosen!.flags], [[], []], 'the siblings themselves play the pattern');
  assert.deepEqual(siblingsAfter(tree, () => [], 3), [], 'read once: a second run marks nothing more');
  // 5 apart: the difference is said (its comment gets the sentence), but it is no close call.
  e6.chosen = chosen('Nb5');
  delete e6.sibling;
  e6.rows5 = rows([['Nb5', 56.5, 400], ['e3', 51.5, 900]]);
  siblingsAfter(tree, () => [], 3);
  assert.deepEqual(e6.chosen.flags, ['SIBLING DIFFERS']);
  assert.match(e6.chosen.why, /are met with e3, 5\.0 under ours at Practical\.$/);
});

const PGN = (movetext: string) => `[Event "T"]\n[StudyName "T"]\n[ChapterName "Main"]\n[Orientation "white"]\n\n${movetext} *\n`;
function chapterOf(movetext: string, id = 'ch'): Chapter {
  const p = parseChapterFile(PGN(movetext), id);
  if (!p.ok) throw new Error(p.reason);
  return p.chapter;
}

test('the lines for apply: comments in the house style, a drilled order first, notes', async () => {
  const w = world();
  await growLoop(w.tree, w.ports, w.opts);
  const tree = w.tree;
  const e = (parent: string, san: string) => edgeId(key(parent), san);
  // Drilled: 2... e6 with 3... Nf6 below it, 2... c6 with 3... e6 (the second order into the position of 3... c6), and the note.
  const drilled = new Set([e('1. d4 d5', 'e6'), e('1. d4 d5 2. c4 e6', 'Nf6'), e('1. d4 d5', 'c6'), e('1. d4 d5 2. c4 c6', 'e6'), e('1. d4 d5', 'dxc4')]);
  const inTree = assignPaths(tree, drilled);
  // The position both orders reach is written by the drilled one (2... c6 3. Nc3 e6), not by the comment's.
  assert.equal(nodeAt(tree, '1. d4 d5 2. c4 e6 3. Nc3 c6').line, '1. d4 d5 2. c4 c6 3. Nc3 e6');
  assert.ok(inTree.has(key('1. d4 d5 2. c4 c6 3. Nc3 e6')));
  const cost = new Map([[e('1. d4 d5', 'e5'), 6.5]]);
  const out = treeLines({ tree, drilled, shown: (_n, r) => (r.share >= 0.05 ? 'line' : r.san === 'e5' ? 'line' : 'sentence'), cost: (n, r) => cost.get(edgeId(n.key, r.san)) });
  assert.equal(out.ours, 5);
  assert.equal(out.drilled, 4);
  assert.equal(out.notes, 1);
  // Our 2. c4: a sentence for the rare easy reply, a line for the rare hard one.
  assert.ok(out.lines.every((l) => l.startsWith('1. d4 d5 2. c4 {2... Nf6 is met by 3. cxd5. (2... e5 3. dxe5)}')), out.lines[0]);
  // After 3. Nc3 in the 2... e6 line, 3... c6 is a line that shows our move at the position the other order drills.
  assert.ok(out.lines.includes('1. d4 d5 2. c4 {2... Nf6 is met by 3. cxd5. (2... e5 3. dxe5)} e6 3. Nc3 {(3... c6 4. e4)} Nf6 4. Bg5 {(4... Be7 5. e3) (4... Nbd7 5. e3)}'), out.lines.join('\n'));
  assert.ok(out.lines.some((l) => l.endsWith('dxc4 {transposes to 1. c4 d5 2. d4 dxc4}')));
  assert.ok(out.lines.some((l) => l.includes('c6 3. Nc3 {(3... Nf6 4. Nf3)} e6 4. e4')));
  // Applied to a chapter that has the root: every comment clean, no line ends on the opponent's move without a note.
  const study = [chapterOf('1. d4 d5'), chapterOf('1. c4 d5 2. d4 dxc4 3. e3', 'other')];
  const done = applied(study, withLines([], 'ch', out.lines));
  assert.deepEqual(done.errors, []);
  assert.deepEqual(done.dead, []);
  const result = done.chapters[0]!;
  for (const v of visits(result)) for (const t of v.node.comments) assert.deepEqual(lintComment(t), [], `${lineOf(result, v.path)}: ${t}`);
  assert.deepEqual(theirLeaves([result]), []);
  assert.equal(nodeAtSans(result, sansOf('1. d4 d5 2. c4 dxc4'))!.node.comments[0], 'transposes to 1. c4 d5 2. d4 dxc4 (chapter Main)'.replace(' (chapter Main)', ` ${'(chapter Main)'}`));
  // The reply into the study, not drilled: a sentence in our move's comment while the line goes on below our move ...
  const less = new Set([...drilled].filter((x) => x !== e('1. d4 d5', 'dxc4')));
  const said = treeLines({ tree, drilled: less });
  assert.ok(said.lines.every((l) => l.startsWith('1. d4 d5 2. c4 {2... dxc4 transposes to 1. c4 d5 2. d4 dxc4.} ')), said.lines[0]);
  assert.equal(said.notes, 0);
  assert.deepEqual(applied(study, withLines([], 'ch', said.lines)).dead, []);
  // ... but where our move would end the line the reply is written with its note: the study reads a "transposes to" in a
  // line end's comment as that end's own note, and apply would drop it (found on the live run of 2026-12-15).
  const bare = treeLines({ tree, drilled: new Set() });
  assert.deepEqual(bare.lines, ['1. d4 d5 2. c4 {(2... e6 3. Nc3) (2... c6 3. Nc3)} dxc4 {transposes to 1. c4 d5 2. d4 dxc4}']);
  const end = applied(study, withLines([], 'ch', bare.lines));
  assert.deepEqual([end.errors, end.dead], [[], []]);
  // Where each move is written, and the calls.
  const where = writtenAt(tree, inTree);
  const calls = callsOf(tree, where);
  assert.equal(calls[0]!.line, '1. d4 d5');
  assert.equal(calls.find((c) => c.line === '1. d4 d5 2. c4 Nf6')!.where, 'comment');
  assert.equal(calls.find((c) => c.line === '1. d4 d5 2. c4 c6 3. Nc3 e6')!.where, 'tree');
  // The whole tree as moves, for the judge's first reading: no comment, every reply a move or a note.
  assignPaths(tree);
  const all = treeLines({ tree, drilled: new Set(), all: true });
  assert.ok(all.lines.every((l) => !l.includes('(')));
  assert.equal(all.drilled + all.notes, treeReplies(tree).length);
});

test('--minutes inside a batch (PLAN.md §5.307): read after each ask, the positions chosen by then kept, the rest grown on the next run', async () => {
  const w = world();
  await growLoop(w.tree, w.ports, { ...w.opts, maxAsked: 1 });
  // A clock that moves 10 minutes with each Practical run; the budget ends 15 minutes on.
  let t = 0;
  const ports: GrowPorts = { ...w.ports, practical: async (list, depth) => ((t += 600_000), w.ports.practical(list, depth)), now: () => t };
  const got = await growLoop(w.tree, ports, { ...w.opts, batch: 24, deadline: t + 900_000 });
  assert.match(got.stopped ?? '', /^the time given, inside a batch: \d+ of its \d+ position\(s\) chosen and kept/);
  assert.equal(nodeAt(w.tree, '1. d4 d5 2. c4 e6').chosen, undefined, '2... e6 waited on depth 7: not chosen');
  assert.equal(nodeAt(w.tree, '1. d4 d5 2. c4 c6').chosen?.move, 'Nc3', 'chosen at depth 5 before the time ran out: kept');
  const tree = JSON.parse(w.saved.at(-1)!) as GrowTree;
  assert.equal(nodeAt(tree, '1. d4 d5 2. c4 c6').chosen?.move, 'Nc3', 'and saved');
  const rest = await growLoop(tree, w.ports, w.opts);
  assert.equal(rest.stopped, undefined);
  assert.equal(nodeAt(tree, '1. d4 d5 2. c4 e6').chosen?.move, 'Nc3');
});

test('the deciding loop: what the judge names is drilled with the line up to it, a reply the tree lacks is grown, a bad end is carried on', async () => {
  const w = world();
  await growLoop(w.tree, w.ports, w.opts);
  const tree = w.tree;
  const readings: string[] = [];
  const row = (line: string, drill: boolean): Judged => ({ path: sansOf(line), drill, stand: 'drilled', share: 0.5 });
  let grows = 0;
  // The judge, made up: on the whole tree it drills 3... Nf6 below 2... e6 (so 2... e6 with it); on the result it first names
  // 2... c6 in a comment, then a reply the tree has no node for, below the narrow 2... Nf6.
  const judge = async (lines: { lines: string[] }, all: boolean): Promise<Reading> => {
    readings.push(all ? 'all' : `result ${lines.lines.length}`);
    if (all) return { rows: [row('1. d4 d5 2. c4 e6', false), row('1. d4 d5 2. c4 e6 3. Nc3 Nf6', true)], misses: [], ok: true, text: '' };
    // The moves of each line, its comments left out: what is drilled.
    const text = lines.lines.map((l) => l.replace(/\s*\{[^}]*\}/g, '')).join('\n');
    const misses: Judged[] = [];
    if (!/ c6 3\. Nc3/.test(text)) misses.push(row('1. d4 d5 2. c4 c6', true));
    else if (!/ Nf6 3\. cxd5 Nxd5/.test(text)) misses.push(row('1. d4 d5 2. c4 Nf6 3. cxd5 Nxd5', true));
    return { rows: misses, misses, ok: !misses.length, text: `${misses.length} miss(es)` };
  };
  const d = await decide(tree, {
    judge,
    grow: async () => {
      grows++;
      await growLoop(tree, w.ports, w.opts);
    },
    // The end after 4. Bg5 scores 45% on 500 games; every other end is fine.
    score: async (fen) => (fen.split(' ').slice(0, 4).join(' ') === key('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5') ? { score: 45, games: 500 } : { score: 56, games: 500 }),
    note: () => undefined,
  }, { settings: w.settings, rounds: 6, ends: { bad: 50, minGames: 100, prepared: 52, common: 0.2, levels: 3 } });
  const e = (parent: string, san: string) => edgeId(key(parent), san);
  assert.ok(d.drilled.has(e('1. d4 d5', 'e6')) && d.drilled.has(e('1. d4 d5 2. c4 e6', 'Nf6')), 'the reply the judge drills, and the reply above it on its line');
  assert.ok(d.drilled.has(e('1. d4 d5', 'c6')), 'named in a comment on the result: drilled');
  assert.ok(grows >= 1, 'the narrow reply was grown below our move once the judge named a reply there');
  assert.ok(d.drilled.has(e('1. d4 d5 2. c4 Nf6', 'Nxd5')) && d.drilled.has(e('1. d4 d5', 'Nf6')), 'the reply the tree lacked, grown and drilled with the line up to it');
  assert.equal(nodeAt(tree, '1. d4 d5 2. c4 Nf6 3. cxd5 Nxd5').chosen?.move, 'e4');
  // The bad end: its likeliest reply and the one of 20%+ carried on, for width.keep.
  assert.deepEqual(d.ends.map((x) => [x.line, x.score, x.carried]), [['1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5', 45, ['1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7', '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Nbd7']]]);
  assert.deepEqual(d.keep, ['1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7', '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Nbd7']);
  assert.ok(d.lines.lines.some((l) => l.includes('4. Bg5 Be7 5. e3')) && d.lines.lines.some((l) => l.includes('Nbd7 5. e3')));
  assert.ok(d.last.ok);
  assert.equal(readings[0], 'all');
  assert.deepEqual(d.left, []);
});

test("decide makes the cuts the judge's own check lists, a bad end's carried replies kept and read as width.keep (PLAN.md §5.307)", async () => {
  const w = world();
  await growLoop(w.tree, w.ports, w.opts);
  const tree = w.tree;
  const row = (line: string, drill: boolean, stand?: string): Judged => ({ path: sansOf(line), drill, stand: stand ?? 'drilled', share: 0.3 });
  const keeps: string[][] = [];
  const judge = async (lines: { lines: string[] }, all: boolean, keep: readonly string[] = []): Promise<Reading> => {
    if (all) return { rows: [row('1. d4 d5 2. c4 e6', true), row('1. d4 d5 2. c4 c6', true), row('1. d4 d5 2. c4 e6 3. Nc3 Nf6', true)], misses: [], ok: true, text: '' };
    keeps.push([...keep]);
    const text = lines.lines.map((l) => l.replace(/\s*\{[^}]*\}/g, '')).join('\n');
    // The check lists 2... c6 as a cut while it is drilled, and the carried-on 4... Be7 too unless it is read as kept.
    const cuts: Judged[] = [];
    if (/ c6 3\. Nc3/.test(text)) cuts.push(row('1. d4 d5 2. c4 c6', true, 'clickable: unclear, easy answer'));
    if (/ Be7 5\. e3/.test(text) && !keep.some((k) => k.endsWith('Be7'))) cuts.push(row('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7', true, 'clickable: unclear, easy answer'));
    return { rows: [], misses: [], ok: true, text: '', cuts };
  };
  const d = await decide(tree, {
    judge,
    grow: async () => {
      await growLoop(tree, w.ports, w.opts);
    },
    score: async (fen) => (fen.split(' ').slice(0, 4).join(' ') === key('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5') ? { score: 45, games: 500 } : { score: 56, games: 500 }),
    note: () => undefined,
  }, { settings: w.settings, rounds: 6, ends: { bad: 50, minGames: 100, prepared: 52, common: 0.2, levels: 3 } });
  const e = (parent: string, san: string) => edgeId(key(parent), san);
  assert.ok(!d.drilled.has(e('1. d4 d5', 'c6')), 'the cut made');
  assert.deepEqual(d.cut, ['1. d4 d5 2. c4 c6 (clickable: unclear, easy answer)']);
  assert.ok(d.drilled.has(e('1. d4 d5 2. c4 e6 3. Nc3 Nf6', 'Be7')), "a bad end's carried reply stays drilled");
  assert.ok(keeps.some((k) => k.includes('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7')), 'and the judge reads it as kept by name');
  assert.ok(!d.lines.lines.some((l) => / c6 3\. Nc3 /.test(l.replace(/\s*\{[^}]*\}/g, ''))), 'no line drills 2... c6 now');
});

test('single-move branches: at a position with three or more, extended by their most played reply, the most reached first, until two are left (h4-plan-2026-12-16)', async () => {
  const w = world();
  await growLoop(w.tree, w.ports, w.opts);
  const tree = w.tree;
  // The judge, made up: it drills every reply after 2. c4 that the tree has a move for, and nothing below them; on the result
  // its single-move branches are counted by singles.ts on the lines as written (three or more at a position: a miss).
  const drilledAt = ['1. d4 d5 2. c4 e6', '1. d4 d5 2. c4 c6', '1. d4 d5 2. c4 Nf6', '1. d4 d5 2. c4 e5'];
  const judge = async (lines: { lines: string[] }, all: boolean): Promise<Reading> => {
    const rows = drilledAt.map((l): Judged => ({ path: sansOf(l), drill: true, stand: 'drilled', share: 0.3 }));
    if (all) return { rows, misses: [], ok: true, text: '' };
    const ch = applyOps(chapterOf('1. d4 d5'), { chapter: 'ch', lines: lines.lines }).chapter;
    const singles = singleBranches(ch, []);
    return { rows, misses: [], ok: !singles.some((x) => x.kind === 'FINDING'), text: '', singles };
  };
  const d = await decide(tree, { judge, grow: () => growLoop(tree, w.ports, w.opts).then(() => undefined), score: async () => undefined, note: () => undefined }, { settings: w.settings, rounds: 6, ends: { bad: 50, minGames: 100, prepared: 52, common: 0.2, levels: 3 } });
  // Four single-move branches at 2. c4 (2... e6 3. Nc3, 2... c6 3. Nc3, 2... Nf6 3. cxd5, 2... e5 3. dxe5): the two most reached
  // extended by their most played reply; two left, a judgement named for the batch.
  assert.deepEqual(d.singles.extended, ['1. d4 d5 2. c4 e6 3. Nc3 Nf6', '1. d4 d5 2. c4 c6 3. Nc3 e6']);
  assert.deepEqual(d.singles.pairs, ['two at 1. d4 d5 2. c4: Nf6 cxd5; e5 dxe5']);
  assert.ok(d.last.ok, 'the judge\'s check meets its target');
  assert.ok(d.lines.lines.some((l) => /2\. c4 e6 3\. Nc3 Nf6 4\. Bg5/.test(l.replace(/\s*\{[^}]*\}/g, ''))));
});

test('a subtree the system cuts: the note that led into it takes it whole, with its comments', () => {
  // Today 3. Bf4 Bf5 4. e3 c6 5. Nf3 is drilled under 3... Bf5, and 3... c6 4. e3 Bf5 is a note to it; the system cuts 4. e3.
  const main = chapterOf('1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 (3... c6 4. e3 { Bf5 transposes into the Bf5 line. } Bf5 { transposes to 1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 c6 }) 4. e3 c6 (4... e6 5. Nf3) 5. Nf3 { The knight heads for e5. } e6 6. Ne5 { (6... Nbd7 7. g4) } Bd6 7. g4');
  const cut = sansOf('1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3');
  const based = cutAndReroot([main], main, [cut]);
  assert.deepEqual(based.errors, []);
  assert.deepEqual(based.lost, []);
  assert.equal(based.moved.length, 1);
  assert.equal(based.moved[0]!.from, '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 c6');
  assert.equal(based.moved[0]!.to, '1. Nc3 d5 2. d4 Nf6 3. Bf4 c6 4. e3 Bf5');
  assert.equal(based.moved[0]!.moves, 5);
  assert.match(based.moved[0]!.check ?? '', /Bf5 transposes into the Bf5 line/, 'his comment that names the transposition is pointed out, not rewritten');
  const base = based.chapters[0]!;
  assert.equal(nodeAtSans(base, cut), undefined);
  const moved = nodeAtSans(base, sansOf('1. Nc3 d5 2. d4 Nf6 3. Bf4 c6 4. e3 Bf5 5. Nf3 e6 6. Ne5'));
  assert.deepEqual(moved?.node.comments, ['(6... Nbd7 7. g4)']);
  assert.deepEqual(nodeAtSans(base, sansOf('1. Nc3 d5 2. d4 Nf6 3. Bf4 c6 4. e3 Bf5 5. Nf3'))?.node.comments, ['The knight heads for e5.']);
  assert.deepEqual(transposeNotes([base]).dead, []);
  assert.deepEqual(theirLeaves([base]).map((l) => l.line), ['1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5'], 'only the root is left open: the system grows from it');
  // The ops are apply's own: the cut, the note's line cut and written again with the subtree.
  const again = applyOps(main, based.ops[0]!);
  assert.deepEqual(again.errors, []);
  assert.deepEqual(based.ops[0]!.cut!.map((c) => c.at), ['1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3', '1. Nc3 d5 2. d4 Nf6 3. Bf4 c6 4. e3 Bf5']);
  // With no note into it, a cut is only a cut.
  const plain = cutAndReroot([main], main, [sansOf('1. Nc3 d5 2. d4 Nf6 3. Bf4 c6 4. e3')]);
  assert.equal(plain.moved.length, 0);
  assert.equal(based.moved[0]!.by, 'note');
  // An order that met the cut subtree by position alone, its line ending on the opponent's move with no note (the batch
  // h4-plan-2026-12-16: 6... c6 7. g4 O-O met 7. g4 c6 that way, and the cut left it ending there): it takes the subtree too.
  const h = chapterOf('1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 Bxf4 6. Qxf4 O-O (6... c6 7. g4 O-O) 7. g4 c6 8. g5 Nfd7 9. h4');
  const byPos = cutAndReroot([h], h, [sansOf('1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 Bxf4 6. Qxf4 O-O 7. g4')]);
  assert.deepEqual([byPos.errors, byPos.lost], [[], []]);
  assert.deepEqual(byPos.moved.map((m) => [m.from, m.to, m.moves, m.by]), [['1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 Bxf4 6. Qxf4 O-O 7. g4 c6', '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 Bxf4 6. Qxf4 c6 7. g4 O-O', 3, 'position']]);
  assert.ok(nodeAtSans(byPos.chapters[0]!, sansOf('1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 Bxf4 6. Qxf4 c6 7. g4 O-O 8. g5 Nfd7 9. h4')));
  assert.deepEqual(theirLeaves(byPos.chapters).map((l) => l.line), ['1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 Bxf4 6. Qxf4 O-O'], 'only the root is left open');
  assert.deepEqual(applyOps(h, byPos.ops[0]!).errors, []);
  assert.equal(lineOfPath(sansOf('1. Nc3 d5')), '1. Nc3 d5');
});

test('a note into the root itself keeps leading there, to the system; a note into the cut subtree still takes it (polish-bb4-2026-12-20)', () => {
  // His 1. Nc3 lines: 2... e6 3. Bf4 Bb4 4. e3 Nf6 is a note into 2... Nf6 3. Bf4 e6 4. e3 Bb4, the root where 5. Ne2 is to be
  // grown in 5. Bd3's place; 4... Nbd7 5. Bd3 Bb4 leads into 4... Bb4 5. Bd3 Nbd7, a position inside what is cut.
  const root = '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bb4';
  const main = chapterOf(`1. Nc3 d5 2. d4 Nf6 (2... e6 3. Bf4 Bb4 4. e3 Nf6 { transposes to ${root} }) 3. Bf4 e6 4. e3 Bb4 (4... Nbd7 5. Bd3 Bb4 { transposes to ${root} 5. Bd3 Nbd7 }) 5. Bd3 Nbd7 6. Nf3 c5 7. O-O`);
  const based = cutAndReroot([main], main, [sansOf(`${root} 5. Bd3`)]);
  assert.deepEqual([based.errors, based.lost], [[], []]);
  // Before the fix the root's note took 5. Bd3 and all below it, and grow stopped: "the study continues from ... already".
  assert.deepEqual(based.moved.map((m) => [m.from, m.to, m.by]), [[`${root} 5. Bd3 Nbd7`, '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Nbd7 5. Bd3 Bb4', 'note']]);
  assert.deepEqual(based.intoRoot, [`1. Nc3 d5 2. d4 e6 3. Bf4 Bb4 4. e3 Nf6: "transposes to ${root}"`]);
  const base = based.chapters[0]!;
  assert.deepEqual(nodeAtSans(base, sansOf('1. Nc3 d5 2. d4 e6 3. Bf4 Bb4 4. e3 Nf6'))?.node.comments, [`transposes to ${root}`], 'the note stays, as it stands');
  assert.equal(nodeAtSans(base, sansOf(root))?.node.children.length, 0, 'the root is open: the system grows from it');
  // The system's lines written at the root: apply's result keeps the note leading there, nothing dropped or stale.
  const ops: Ops[] = [...based.ops, { chapter: 'ch', lines: [`${root} 5. Ne2 O-O 6. a3`] }];
  const done = applied([main], ops);
  assert.deepEqual([done.errors, done.dead], [[], []]);
  const notes = transposeNotes(done.chapters);
  assert.deepEqual([notes.dead, notes.stale], [[], []]);
  assert.deepEqual(nodeAtSans(done.chapters[0]!, sansOf('1. Nc3 d5 2. d4 e6 3. Bf4 Bb4 4. e3 Nf6'))?.node.comments, [`transposes to ${root}`]);
  assert.ok(nodeAtSans(done.chapters[0]!, sansOf(`${root} 5. Ne2 O-O 6. a3`)));
  assert.deepEqual(newOrphans([main], done.chapters), []);
  // The same at 4... c5 with 5. Nb5 cut (polish-c5-2026-12-20): 3... c5 4. e3 e6 leads into the root.
  const c5 = chapterOf('1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 (3... c5 4. e3 e6 { transposes to 1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 c5 }) 4. e3 c5 5. Nb5 Na6 6. c3');
  const b2 = cutAndReroot([c5], c5, [sansOf('1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 c5 5. Nb5')]);
  assert.deepEqual([b2.errors, b2.lost, b2.moved], [[], [], []]);
  assert.equal(b2.intoRoot.length, 1);
  // An order that meets the root by position alone (no note) is no orphan either: the system will go on from there.
  const byPos = chapterOf(`1. Nc3 d5 2. d4 Nf6 (2... e6 3. Bf4 Bb4 4. e3 Nf6) 3. Bf4 e6 4. e3 Bb4 5. Bd3 c5`);
  const b3 = cutAndReroot([byPos], byPos, [sansOf(`${root} 5. Bd3`)]);
  assert.deepEqual([b3.errors, b3.lost, b3.moved], [[], [], []]);
  assert.deepEqual(b3.intoRoot, ['1. Nc3 d5 2. d4 e6 3. Bf4 Bb4 4. e3 Nf6, by position']);
});

/* ------------------------------------------------------------------ the command, with a stand-in for practical.ts */

const ROOT = new URL('../../../', import.meta.url).pathname;
const AUDIT = join(ROOT, 'scripts', 'audit', 'audit.ts');
const fen4 = (line: string) => fenKey(makeFen(positionAt(sansOf(line))!.toSetup()));

/** practical.ts's stand-in (REPWORKS_PRACTICAL): the rows of a table by position and depth, its report resumed as practical.ts resumes it. */
const STUB = `
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolvePosition } from ${JSON.stringify(join(ROOT, 'scripts', 'practical-lib.ts'))};
import { fenKey } from ${JSON.stringify(join(ROOT, 'src', 'core', 'explorer', 'search.ts'))};
const args = process.argv.slice(2);
const get = (k) => args[args.indexOf(k) + 1];
const depth = Number(get('--depth'));
const inputs = JSON.parse(readFileSync(get('--positions'), 'utf8'));
const table = JSON.parse(process.env.STUB_TABLE)[depth] ?? {};
const out = get('--out');
const report = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : { positions: [] };
let asked = 0;
for (const input of inputs) {
  const p = resolvePosition(input);
  if (report.positions.some((x) => fenKey(x.fen) === fenKey(p.fen) && p.candidates.every((c) => x.candidates.some((y) => y.san === c)))) continue;
  asked++;
  const rows = table[fenKey(p.fen)] ?? [];
  const cands = input.rows || !p.candidates.length ? [...rows] : rows.filter((r) => p.candidates.includes(r.san));
  report.positions.push({ label: p.label, line: p.line, fen: p.fen, key: 'stub' + depth, settings: '', autoRows: true, candidates: cands.map((c) => ({ state: 'value', depth, stopped: 'maxPly', games: 500, ...c })), requests: { explorer: 0, chessdb: 0, explorer429: 0, chessdb429: 0 }, seconds: 0, at: '' });
}
writeFileSync(out, JSON.stringify(report));
writeFileSync(get('--summary'), JSON.stringify({ positions: inputs.length, resumed: inputs.length - asked, asked, local: 0, explorer: 0, chessdb: 0, chessdbLimited: 0, code: 0 }));
appendFileSync(process.env.STUB_LOG, JSON.stringify({ depth, asked, inputs, reuse: args.flatMap((a, i) => (a === '--reuse' ? [args[i + 1]] : [])) }) + '\\n');
`;

function runAsync(args: string[], env: NodeJS.ProcessEnv, ms = 150_000): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const c = spawn(process.execPath, args, { env });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => c.kill('SIGKILL'), ms);
    c.stdout.on('data', (d) => (stdout += d));
    c.stderr.on('data', (d) => (stderr += d));
    c.on('close', (status) => {
      clearTimeout(timer);
      resolve({ status, stdout, stderr });
    });
  });
}

/** A data repo with one chapter, a local explorer with made-up games, and the stand-in's table: the fixture of the command's test (and of a run by hand with the judge). */
export async function growFixture(dir: string, o: { badEnd?: boolean; choice?: boolean; branch?: boolean; plain?: boolean; rootNote?: boolean } = {}) {
  const games: Record<string, Record<string, number>> = {
    '1. d4': { d5: 600, Nf6: 400 },
    '1. d4 d5 2. c4': { e6: 600, c6: 300, dxc4: 100 },
    '1. d4 d5 2. c4 e6 3. Nc3': { Nf6: 800, c6: 200 },
    '1. d4 d5 2. c4 c6 3. Nf3': { Nf6: 1000 },
    // A line end that scores badly (`badEnd`): 4. Nc3 after 2... c6 3. Nf3 Nf6, White 40% on 1,000 games, its only reply in
    // the games 4... e6 (4%, narrow: our move alone, in a comment) until the deciding loop carries the end on by it.
    ...(o.badEnd ? { '1. d4 d5 2. c4 c6 3. Nf3 Nf6 4. Nc3': { e6: 40 }, '1. d4 d5 2. c4 c6 3. Nf3 Nf6 4. Nc3 e6 5. Bg5': { Be7: 500 } } : {}),
    // `branch`: after his alternative 2. c4, 2... Nf6 (30%) is met by 3. Nf3, the position of the main branch's line end.
    ...(o.branch ? { '1. d4 d5 2. c4': { e6: 500, Nf6: 300, c6: 200 } } : {}),
    // `plain` (§5.296): the replies after the study's one move 2. Nf3, which its line meets with 2... Nf6 3. c4.
    ...(o.plain ? { '1. d4 d5 2. Nf3': { Nf6: 700, c5: 200, e6: 100 } } : {}),
    // `rootNote` (polish-bb4-2026-12-20): the root 1. d4 d5 2. Nf3 Nf6 is met by 1... Nf6 2. Nf3 d5 as well, by a note.
    ...(o.rootNote ? { '1. d4 d5 2. Nf3': { Nf6: 700, c5: 200, e6: 100 }, '1. d4 Nf6 2. Nf3': { d5: 500, g6: 500 }, '1. d4 d5 2. Nf3 Nf6 3. Bf4': { e6: 600, c5: 400 } } : {}),
  };
  // Games the moves listed do not account for (the total above their sum), and White's share of the results: by line.
  const totals: Record<string, { total: number; white: number }> = o.badEnd ? { '1. d4 d5 2. c4 c6 3. Nf3 Nf6 4. Nc3': { total: 1000, white: 0.4 } } : {};
  const byFen = new Map(Object.entries(games).map(([line, v]) => [fen4(line), v]));
  const totalsByFen = new Map(Object.entries(totals).map(([line, v]) => [fen4(line), v]));
  const server: Server = createServer((req, res) => {
    const u = new URL(req.url ?? '/', 'http://x');
    if (u.pathname === '/info') return res.end(JSON.stringify({ id: 'grow-test@1', source: 'test.pgn', created: '2026-12-15T00:00:00Z', filter: { speeds: ['blitz', 'rapid', 'classical'], ratings: [1600, 1800, 2000, 2200, 2500] }, plies: 40, minGames: 1, positions: 1, games: 1 }));
    const pos = parseFen(u.searchParams.get('fen') ?? '');
    const at = pos.isOk ? Chess.fromSetup(pos.value).unwrap() : undefined;
    const hit = byFen.get(fenKey(u.searchParams.get('fen') ?? ''));
    const moves = Object.entries(hit ?? {}).map(([san, n]) => {
      const m = at ? parseSan(at, san) : undefined;
      return { uci: m && 'from' in m ? `${makeSquare(m.from)}${makeSquare(m.to)}` : '', san, white: Math.round(n * 0.55), draws: 0, black: n - Math.round(n * 0.55), averageRating: 2000 };
    });
    const t = totalsByFen.get(fenKey(u.searchParams.get('fen') ?? ''));
    const total = t?.total ?? moves.reduce((a, m) => a + m.white + m.black, 0);
    const w = t?.white ?? 0.55;
    return res.end(JSON.stringify({ white: Math.round(total * w), draws: 0, black: total - Math.round(total * w), moves }));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const env = { ...process.env, LICHESS_TOKEN: '', REPWORKS_EXPLORER: '', REPWORKS_EXIT_WATCHDOG_MS: '', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
  const repo = join(dir, 'data');
  const sid = 'Study001';
  const file = (path: string, text: string) => {
    mkdirSync(join(repo, path, '..'), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  // Today: 2. Nf3 against 1... d5. The system: 2. c4.
  // `choice`: two moves of ours after 1... d5 (a choice, §5.283), 2. Nf3 and 2. Bf4.
  // `branch`: the shape of oo-replies-2026-12-17 (5... c5 6. g4, his alternative 6. O-O-O with his lines below it, and 6.
  // O-O-O Nc6 7. g4 meeting 6. g4 Nc6 7. O-O-O, a line end): a choice after 1... d5, 2. Nf3 (main, ending on 3. c4) and his
  // 2. c4 with 2... e6 3. Nc3 and 2... Nf6 3. Nf3, the position of 2. Nf3 Nf6 3. c4.
  const movetext = o.rootNote
    ? '1. d4 d5 (1... Nf6 2. Nf3 d5 {transposes to 1. d4 d5 2. Nf3 Nf6}) 2. Nf3 Nf6 3. c4 e6 4. Nc3'
    : o.branch
    ? '1. d4 d5 (1... Nf6 2. c4) 2. Nf3 (2. c4 {Not sure: Nf3 or c4?} e6 (2... Nf6 3. Nf3) 3. Nc3 {Against ...Nf6, Bg5.}) Nf6 3. c4 {...e6 is met by Nc3.}'
    : o.choice ? '1. d4 d5 (1... Nf6 2. c4) 2. Nf3 (2. Bf4 Nf6 3. e3) Nf6 3. c4' : '1. d4 d5 (1... Nf6 2. c4) 2. Nf3 Nf6 3. c4';
  const parsed = parseChapterFile(`[Event "Test: Main"]\n[StudyName "Test"]\n[ChapterName "Main"]\n[Orientation "white"]\n\n${movetext} *\n`, 'chMain01');
  if (!parsed.ok) throw new Error(parsed.reason);
  file('repworks.json', '{ "format": 1 }\n');
  file(`studies/${sid}/study.json`, `${JSON.stringify({ format: 1, id: sid, name: 'Test', kind: 'repertoire', chapters: ['chMain01'] })}\n`);
  file(`studies/${sid}/chMain01.pgn`, chapterFileText(parsed.chapter));
  file(`notes/${sid}/audit.json`, `${JSON.stringify({ v: 1, study: sid, chapters: { chMain01: { depth: 2 } }, subtrees: {}, targets: {}, exceptions: [], flags: [], explorer: address, practical: ['--no-equal'] })}\n`);
  spawnSync('git', ['-C', repo, 'init', '-q'], { env });
  spawnSync('git', ['-C', repo, 'add', '-A'], { env });
  spawnSync('git', ['-C', repo, 'commit', '-q', '-m', 'session: the study'], { env });
  const stub = join(dir, 'stub-practical.mjs');
  writeFileSync(stub, STUB);
  const table = {
    5: {
      [fen4('1. d4 d5')]: [{ san: 'c4', value: 58, cdb: 20 }, { san: 'Nf3', value: 54, cdb: 15 }],
      [fen4('1. d4 d5 2. c4 e6')]: [{ san: 'Nc3', value: 57, cdb: 20 }, { san: 'Nf3', value: 56, cdb: 20 }],
      [fen4('1. d4 d5 2. c4 c6')]: [{ san: 'Nf3', value: 57, cdb: 20 }],
      [fen4('1. d4 d5 2. c4 dxc4')]: [{ san: 'e3', value: 56, cdb: 20 }],
      [fen4('1. d4 d5 2. c4 Nf6')]: [{ san: 'Nc3', value: 57, cdb: 20 }, { san: 'Nf3', value: 56, cdb: 20 }],
      [fen4('1. d4 d5 2. c4 e6 3. Nc3 Nf6')]: [{ san: 'Bg5', value: 58, cdb: 20 }],
      [fen4('1. d4 d5 2. c4 e6 3. Nc3 c6')]: [{ san: 'e4', value: 57, cdb: 20 }],
      [fen4('1. d4 d5 2. c4 c6 3. Nf3 Nf6')]: [{ san: 'Nc3', value: 56, cdb: 20 }],
      [fen4('1. d4 d5 2. c4 c6 3. Nf3 Nf6 4. Nc3 e6')]: [{ san: 'Bg5', value: 55, cdb: 20 }],
      [fen4('1. d4 d5 2. c4 c6 3. Nf3 Nf6 4. Nc3 e6 5. Bg5 Be7')]: [{ san: 'e3', value: 54, cdb: 20 }],
      [fen4('1. d4 d5 2. Nf3 Nf6')]: [{ san: 'Bf4', value: 58, cdb: 20 }, { san: 'c4', value: 57, cdb: 20 }],
      [fen4('1. d4 d5 2. Nf3 c5')]: [{ san: 'e3', value: 56, cdb: 20 }],
      [fen4('1. d4 d5 2. Nf3 e6')]: [{ san: 'Bf4', value: 56, cdb: 20 }],
      [fen4('1. d4 d5 2. Nf3 Nf6 3. Bf4 e6')]: [{ san: 'e3', value: 57, cdb: 20 }],
      [fen4('1. d4 d5 2. Nf3 Nf6 3. Bf4 c5')]: [{ san: 'e3', value: 56, cdb: 20 }],
    },
    7: { [fen4('1. d4 d5 2. c4 e6')]: [{ san: 'Nc3', value: 57.5, cdb: 20 }, { san: 'Nf3', value: 56, cdb: 20 }] },
  };
  const log = join(dir, 'stub.log');
  return { repo, sid, env: { ...env, REPWORKS_PRACTICAL: stub, STUB_TABLE: JSON.stringify(table), STUB_LOG: log }, log, close: () => {
    server.closeAllConnections();
    return new Promise<void>((r) => server.close(() => r()));
  } };
}

test('the command: grown from a position with the system\'s cut, its files written, and resumed without asking again', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-grow-'));
  const fx = await growFixture(dir);
  try {
    const work = join(dir, 'work');
    const args = [AUDIT, 'grow', fx.repo, '--study', fx.sid, '--chapter', 'chMain01', '--line', '1. d4 d5', '--system', 'C', '--cut', '1. d4 d5 2. Nf3', '--dir', work, '--cache', join(dir, 'cache'), '--sf-cache', join(dir, 'sf'), '--nodes', '20000', '--engines', '2', '--no-judge'];
    // Without the cut, a system move forced in the study's move's place: one position, one move (since §5.296 the study's one
    // move with no --force is grown on below, kept: auditH2Sidelines.test.ts).
    const refused = await runAsync([...args.filter((a, i) => a !== '--cut' && args[i - 1] !== '--cut'), '--force', '1. d4 d5 => c4: the system'], fx.env);
    assert.equal(refused.status, 2);
    assert.match(refused.stderr, /the study plays Nf3 at 1\. d4 d5 already: one position, one move\. To grow c4 in its place, give --cut "1\. d4 d5 2\. Nf3" with the --force/);
    const got = await runAsync(args, fx.env);
    assert.equal(got.status, 0, got.stderr + got.stdout);
    const tree = JSON.parse(readFileSync(join(work, 'tree.json'), 'utf8')) as GrowTree;
    // The root reached by 60% of the games after 1. d4; 2... dxc4 at 10% of that is still above the bar.
    assert.ok(Math.abs(tree.rootReach - 0.6) < 1e-9, String(tree.rootReach));
    assert.equal(Object.values(tree.nodes).filter((n) => n.chosen).length, 7);
    assert.equal(tree.nodes[key('1. d4 d5 2. c4 e6')]!.chosen?.move, 'Nc3');
    assert.ok(tree.nodes[key('1. d4 d5 2. c4 e6')]!.rows7?.length, 'a row 1 point under at depth 5: depth 7 was asked');
    const runs = readFileSync(fx.log, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { depth: number; asked: number });
    assert.equal(runs.filter((r) => r.depth === 5).reduce((a, r) => a + r.asked, 0), 7, 'each position asked once at depth 5');
    assert.equal(runs.filter((r) => r.depth === 7).reduce((a, r) => a + r.asked, 0), 1);
    // The ops: the cut, and the tree's lines; they apply on the chapter.
    const ops = JSON.parse(readFileSync(join(work, 'ops.json'), 'utf8')) as { chapter: string; cut: { at: string }[]; lines: string[] }[];
    assert.deepEqual(ops[0]!.cut.map((c) => c.at), ['1. d4 d5 2. Nf3']);
    assert.ok(ops[0]!.lines.every((l) => l.startsWith('1. d4 d5 2. c4')), ops[0]!.lines.join('\n'));
    const calls = JSON.parse(readFileSync(join(work, 'calls.json'), 'utf8')) as { line: string; move: string; rule: string; flags: string[] }[];
    assert.deepEqual([calls[0]!.line, calls[0]!.move, calls[0]!.rule], ['1. d4 d5', 'c4', 'Practical']);
    assert.ok(!calls.find((c) => c.line === '1. d4 d5 2. c4 e6')!.flags.includes('CLOSE'), 'the top kept at depth 7: no CLOSE');
    assert.match(readFileSync(join(work, 'grow.md'), 'utf8'), /\*\*The judge\*\*.*NOT RUN \(--no-judge/);
    assert.match(readFileSync(join(work, 'grow-parts.txt'), 'utf8'), /Practical d5/);
    // Run again: resumed from tree.json, Practical not asked about anything.
    const before = runs.length;
    const again = await runAsync(args, fx.env);
    assert.equal(again.status, 0, again.stderr);
    assert.match(again.stderr, /resumed from .*tree\.json: 7 position\(s\) chosen/);
    assert.equal(readFileSync(fx.log, 'utf8').trim().split('\n').length, before);
    // The two runs' parts added up (h4-plan-2026-12-16: a resumed run's parts were the last run's alone), no "-1 from cache".
    const timing = readFileSync(join(work, 'grow-parts.txt'), 'utf8');
    assert.match(timing, /grow C; 2 runs of grow added up/);
    assert.match(timing, /\n  Practical d5 +\S+ s +0 +7 /, timing);
    assert.match(timing, /runs: 1\. \S+ \d+ min \(ended\); 2\. \S+ \d+ min \(ended\)/);
    assert.doesNotMatch(timing, / -\d/);
    // Another system's work folder of the same batch: its kept reports are given to practical.ts to reuse (§5.266's rule).
    const work2 = join(dir, 'work2');
    const n0 = readFileSync(fx.log, 'utf8').trim().split('\n').length;
    const other2 = await runAsync([...args.map((a) => (a === work ? work2 : a)), '--reuse-from', work], fx.env);
    assert.equal(other2.status, 0, other2.stderr);
    const runs2 = readFileSync(fx.log, 'utf8').trim().split('\n').slice(n0).map((l) => JSON.parse(l) as { depth: number; reuse: string[] });
    assert.ok(runs2.length > 0 && runs2.every((r) => r.reuse.includes(join(work, 'practical', `grow-d${r.depth}_out.json`))), JSON.stringify(runs2.map((r) => r.reuse)));
    const noReuse = await runAsync([...args.map((a) => (a === work ? join(dir, 'work3') : a)), '--reuse-from', work, '--no-reuse'], fx.env);
    assert.equal(noReuse.status, 0);
    assert.ok(readFileSync(fx.log, 'utf8').trim().split('\n').slice(n0 + runs2.length).every((l) => !(JSON.parse(l) as { reuse: string[] }).reuse.length));
    // Another forced move is another tree: refused until --fresh.
    const other = await runAsync([...args, '--force', '1. d4 d5 => c4: the system'], fx.env);
    assert.equal(other.status, 2);
    assert.match(other.stderr, /was grown on other settings/);
  } finally {
    await fx.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the command --after an earlier decision: grown on the study with its ops applied, its cut a line only they made (h4-deep-2026-12-16)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-grow-after-'));
  const fx = await growFixture(dir);
  try {
    const common = ['--study', fx.sid, '--chapter', 'chMain01', '--cache', join(dir, 'cache'), '--sf-cache', join(dir, 'sf'), '--nodes', '20000', '--engines', '2', '--no-judge'];
    const w1 = join(dir, 'd1');
    const d1 = await runAsync([AUDIT, 'grow', fx.repo, ...common, '--line', '1. d4 d5', '--system', 'C', '--cut', '1. d4 d5 2. Nf3', '--dir', w1], fx.env);
    assert.equal(d1.status, 0, d1.stderr);
    // 2. c4 after 1... d5 is in decision 1's ops only (the study has 2. Nf3): without --after there is no such line.
    const w2 = join(dir, 'd2');
    const d2args = [AUDIT, 'grow', fx.repo, ...common, '--line', '1. d4 d5', '--system', 'D', '--cut', '1. d4 d5 2. c4', '--dir', w2];
    const alone = await runAsync(d2args, fx.env);
    assert.equal(alone.status, 2);
    assert.match(alone.stderr, /--cut: no such line/);
    const d2 = await runAsync([...d2args, '--after', w1], fx.env);
    assert.equal(d2.status, 0, d2.stderr);
    assert.match(d2.stderr, /grown on the study with .*d1\/ops\.json \(1\. d4 d5\) applied first; apply them in that order/);
    const info = JSON.parse(readFileSync(join(w2, 'grow.json'), 'utf8')) as { after: string[]; chapter: string; earlier: unknown[] };
    assert.equal(info.after.length, 1);
    assert.equal(info.chapter, 'chMain01');
    assert.deepEqual(info.earlier, [], '--no-judge: the earlier root is not judged again');
    // Both ops apply in that order on the study.
    const parsed = parseChapterFile(readFileSync(join(fx.repo, 'studies', fx.sid, 'chMain01.pgn'), 'utf8'), 'chMain01');
    if (!parsed.ok) throw new Error(parsed.reason);
    const ops = [...JSON.parse(readFileSync(join(w1, 'ops.json'), 'utf8')), ...JSON.parse(readFileSync(join(w2, 'ops.json'), 'utf8'))];
    assert.deepEqual(applied([parsed.chapter], ops).errors, []);
  } finally {
    await fx.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('check counts the ENGINE ONLY moves of a repertoire study against targets.engineOnly; apply warns when ops bring one in (his rule of 2026-12-16)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-grow-engine-'));
  const fx = await growFixture(dir);
  try {
    // A batch's grow marked 2. Nf3 (the study's move after 1... d5) ENGINE ONLY.
    const b = join(fx.repo, 'notes', fx.sid, 'batches', 'trial', 'grow', 'T');
    mkdirSync(b, { recursive: true });
    writeFileSync(join(b, 'calls.json'), JSON.stringify([{ line: '1. d4 d5', move: 'Nf3', flags: ['ENGINE ONLY'] }, { line: '1. d4 d5 2. c4 e6', move: 'Nc3', flags: ['ENGINE ONLY'] }]));
    const got = await runAsync([AUDIT, 'check', fx.repo, '--study', fx.sid], fx.env);
    assert.match(got.stdout, /engine-only moves.*1 move\(s\) of the study that grow marked ENGINE ONLY.*target at most 0/);
    assert.match(got.stdout, /1\. d4 d5 2\. Nf3 \(Main\): Nf3, from notes\/Study001\/batches\/trial\/grow\/T\/calls\.json/);
    // Ops beside that calls.json that bring 3. Nc3 after 2... e6 in: apply warns.
    writeFileSync(join(b, 'ops.json'), JSON.stringify([{ chapter: 'chMain01', lines: ['1. d4 d5 2. c4 e6 3. Nc3'] }]));
    const scratch = join(dir, 'scratch');
    const made = await runAsync([AUDIT, 'scratch', fx.repo, '--study', fx.sid, '--to', scratch], fx.env);
    assert.equal(made.status, 0, made.stderr + made.stdout);
    const applied = await runAsync([AUDIT, 'apply', scratch, '--study', fx.sid, '--ops', join(b, 'ops.json')], fx.env);
    assert.match(applied.stdout, /WARNING: the ops bring 1 ENGINE ONLY move\(s\) into the repertoire[\s\S]*1\. d4 d5 2\. c4 e6 3\. Nc3 \(Main\): Nc3/);
  } finally {
    await fx.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('check counts LOST ROW against targets.lostRows; a scratch is made from a scratch, its commits with it (PLAN.md §5.307)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-grow-lost-'));
  const fx = await growFixture(dir);
  try {
    const b = join(fx.repo, 'notes', fx.sid, 'batches', 'trial', 'grow', 'T');
    mkdirSync(b, { recursive: true });
    writeFileSync(join(b, 'calls.json'), JSON.stringify([{ line: '1. d4 d5', move: 'Nf3', flags: ['CLOSE', 'LOST ROW'], decision: 'x. LOST ROW (a high item): c4 was the top on what Practical said at depth 5 (60.0, UNVALUED 30%); the call does not say why it was not taken.' }]));
    const got = await runAsync([AUDIT, 'check', fx.repo, '--study', fx.sid], fx.env);
    assert.match(got.stdout, /lost rows.*1 move\(s\) of the study that grow marked LOST ROW.*target at most 0/);
    assert.match(got.stdout, /1\. d4 d5 2\. Nf3 \(Main\): Nf3, from notes\/Study001\/batches\/trial\/grow\/T\/calls\.json: LOST ROW \(a high item\): c4 was the top/);
    // A scratch of a scratch: refused before; now its commits come along and it is marked as of the real checkout.
    const s1 = join(dir, 's1');
    assert.equal((await runAsync([AUDIT, 'scratch', fx.repo, '--study', fx.sid, '--to', s1], fx.env)).status, 0);
    writeFileSync(join(s1, 'notes', fx.sid, 'x.txt'), 'x\n');
    spawnSync('git', ['-C', s1, 'add', '-A'], { encoding: 'utf8' });
    spawnSync('git', ['-C', s1, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'in s1'], { encoding: 'utf8' });
    const s2 = join(dir, 's2');
    const made = await runAsync([AUDIT, 'scratch', s1, '--study', fx.sid, '--to', s2], fx.env);
    assert.equal(made.status, 0, made.stderr + made.stdout);
    assert.match(made.stdout, /Made from the scratch .*s1 \(of .* at [0-9a-f]{7}\): its 1 commit\(s\) since [0-9a-f]{7} are here and not in/);
    assert.ok(existsSync(join(s2, 'notes', fx.sid, 'x.txt')), "the first scratch's commit is in the second");
    const lock = await runAsync([AUDIT, 'lock', s2, '--study', fx.sid, '--session', 'x'], fx.env);
    assert.notEqual(lock.status, 0, 'a scratch takes no lock');
    assert.match(lock.stdout + lock.stderr, new RegExp(`scratch clone of ${fx.repo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), 'named as of the real checkout');
  } finally {
    await fx.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('apply on a study whose notes point into another study of the data repo leaves them as they stand (polish-h2-2026-12-16)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-grow-two-studies-'));
  const fx = await growFixture(dir);
  try {
    // A second study, a trial, whose line ends with a note into the first study's chapter Main (2. Nf3 there goes on).
    const sid2 = 'Study002';
    const pgn = '[Event "Trial: Trial"]\n[StudyName "Trial"]\n[ChapterName "Trial"]\n[Orientation "white"]\n\n1. Nf3 d5 2. d4 {transposes to 1. d4 d5 2. Nf3 (chapter Main)} *\n';
    const parsed = parseChapterFile(pgn, 'chTrial1');
    if (!parsed.ok) throw new Error(parsed.reason);
    mkdirSync(join(fx.repo, 'studies', sid2), { recursive: true });
    mkdirSync(join(fx.repo, 'notes', sid2), { recursive: true });
    writeFileSync(join(fx.repo, 'studies', sid2, 'study.json'), `${JSON.stringify({ format: 1, id: sid2, name: 'Trial', kind: 'repertoire', chapters: ['chTrial1'] })}\n`);
    writeFileSync(join(fx.repo, 'studies', sid2, 'chTrial1.pgn'), chapterFileText(parsed.chapter));
    writeFileSync(join(fx.repo, 'notes', sid2, 'audit.json'), `${JSON.stringify({ v: 1, study: sid2, chapters: { chTrial1: { depth: 2 } }, subtrees: {}, targets: {}, exceptions: [], flags: [] })}\n`);
    spawnSync('git', ['-C', fx.repo, 'add', '-A'], { env: fx.env });
    spawnSync('git', ['-C', fx.repo, 'commit', '-q', '-m', 'session: a trial study'], { env: fx.env });
    const scratch = join(dir, 'scratch');
    const made = await runAsync([AUDIT, 'scratch', fx.repo, '--study', sid2, '--to', scratch], fx.env);
    assert.equal(made.status, 0, made.stderr + made.stdout);
    const ops = join(dir, 'ops.json');
    writeFileSync(ops, JSON.stringify([{ chapter: 'chTrial1', lines: ['1. e4 e5 2. Nf3'] }]));
    const got = await runAsync([AUDIT, 'apply', scratch, '--study', sid2, '--ops', ops], fx.env);
    assert.equal(got.status, 0, got.stderr + got.stdout);
    assert.doesNotMatch(got.stdout, /note dropped|NOTHING WRITTEN/);
    assert.match(got.stdout, /1 note\(s\) into another study of the data repo left as they stand/);
    assert.match(readFileSync(join(scratch, 'studies', sid2, 'chTrial1.pgn'), 'utf8'), /transposes to 1\. d4 d5 2\. Nf3 \(chapter Main\)/);
    const check = await runAsync([AUDIT, 'check', scratch, '--study', sid2], fx.env);
    assert.match(check.stdout, /transposition notes.*1 notes \(1 into another repertoire study of the side, read there\), 0 pointing to the wrong place, 0 to nowhere/);
  } finally {
    await fx.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the command with its judge: a line end that scores badly is carried on and grown after the first loop, with Stockfish 19 made again (h4-plan-2026-12-16)', { timeout: 300_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-grow-judged-'));
  const fx = await growFixture(dir, { badEnd: true });
  try {
    const work = join(dir, 'work');
    const args = [AUDIT, 'grow', fx.repo, '--study', fx.sid, '--chapter', 'chMain01', '--line', '1. d4 d5', '--system', 'C', '--cut', '1. d4 d5 2. Nf3', '--dir', work, '--cache', join(dir, 'cache'), '--sf-cache', join(dir, 'sf'), '--nodes', '20000', '--engines', '2'];
    const got = await runAsync(args, fx.env, 280_000);
    // Before the fix the second loop met the pool the first had quit: "the sf19 engines were quit: no more searches", exit 1, nothing written.
    assert.doesNotMatch(got.stderr, /engines were quit/);
    assert.ok(got.status === 0 || got.status === 1, got.stderr);
    const tree = JSON.parse(readFileSync(join(work, 'tree.json'), 'utf8')) as GrowTree;
    const carried = tree.nodes[key('1. d4 d5 2. c4 c6 3. Nf3 Nf6 4. Nc3 e6 5. Bg5 Be7')];
    assert.equal(carried?.chosen?.move, 'e3', 'below the reply that carries the bad end on, grown in a second loop');
    assert.ok(carried.screen, 'screened by Stockfish 19 after the first loop had quit its pool');
    const md = readFileSync(join(work, 'grow.md'), 'utf8');
    assert.match(md, /1\. d4 d5 2\. c4 c6 3\. Nf3 Nf6 4\. Nc3: 40\.0% on 1,000 games; carried on: 1\. d4 d5 2\. c4 c6 3\. Nf3 Nf6 4\. Nc3 e6/);
    for (const f of ['ops.json', 'calls.json', 'judge-check.txt']) readFileSync(join(work, f), 'utf8');
  } finally {
    await fx.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the command: a cut of a choice\'s branches says apply will need --drop-alternatives (Bg5 in h4-plan-2026-12-16)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-grow-choice-'));
  const fx = await growFixture(dir, { choice: true });
  try {
    const work = join(dir, 'work');
    const got = await runAsync([AUDIT, 'grow', fx.repo, '--study', fx.sid, '--chapter', 'chMain01', '--line', '1. d4 d5', '--system', 'C', '--cut', '1. d4 d5 2. Nf3', '--cut', '1. d4 d5 2. Bf4', '--dir', work, '--cache', join(dir, 'cache'), '--sf-cache', join(dir, 'sf'), '--nodes', '20000', '--engines', '2', '--no-judge', '--positions', '1'], fx.env);
    assert.ok(got.status === 0 || got.status === 1, got.stderr);
    const md = readFileSync(join(work, 'grow.md'), 'utf8');
    assert.match(md, /\*\*apply needs --drop-alternatives\*\*: the cut takes Nf3 \(the main move of the choice after 1\. d4 d5, Main\)/);
    assert.match(md, /the cut takes Bf4 \(an alternative of the choice after 1\. d4 d5, Main\)/);
  } finally {
    await fx.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the command in deep mode: as deep as the existing system by the same measure, Maia\'s shares where the games are thin, the tree drilled whole (the owner, 2026-12-16)', { timeout: 300_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-grow-deep-'));
  const fx = await growFixture(dir);
  try {
    const base = [AUDIT, 'grow', fx.repo, '--study', fx.sid, '--chapter', 'chMain01', '--line', '1. d4 d5', '--system', 'C', '--cut', '1. d4 d5 2. Nf3', '--cache', join(dir, 'cache'), '--sf-cache', join(dir, 'sf'), '--nodes', '20000', '--engines', '2', '--no-judge'];
    // As deep as today's 2. Nf3: its one line end (2... Nf6 3. c4), reached by Maia's share (no games after 2. Nf3 here).
    const like = await runAsync([...base, '--dir', join(dir, 'like'), '--deep-like', '1. d4 d5 2. Nf3'], fx.env);
    assert.ok(like.status === 0 || like.status === 1, like.stderr);
    const md = readFileSync(join(dir, 'like', 'grow.md'), 'utf8');
    assert.match(md, /## Depth \(deep mode: as deep as 1\. d4 d5 2\. Nf3; the owner, 2026-12-16\)/);
    assert.match(md, /\*\*1\. d4 d5 2\. Nf3\*\* \(the existing system, drilled lines as the study has them\): 1 line end\(s\): lowest 1 in \d/);
    assert.match(md, /1 of them with a share by Maia on the way/);
    assert.match(md, /by Maia 3 \(23M, with history\) at \d+ where under/);
    // The floor aimed at the existing system's median (h4-deep-2026-12-16), each step said.
    assert.match(md, /\*\*The floor\*\*: 1 in [\d,]+, aimed so that this tree's line ends' median meets the existing system's \(from 1 in [\d,]+ the median 1 in [\d,]+/);
    // A floor given: after 2... dxc4 3. e3 the fixture has no games, so the replies there are Maia's, marked, and drilled (the tree whole).
    const floor = await runAsync([...base, '--dir', join(dir, 'floor'), '--deep-floor', '100', '--depth', '3'], fx.env);
    assert.ok(floor.status === 0 || floor.status === 1, floor.stderr);
    const calls = JSON.parse(readFileSync(join(dir, 'floor', 'calls.json'), 'utf8')) as { line: string; share: string; where: string }[];
    const byMaia = calls.filter((c) => c.share === 'Maia');
    assert.ok(byMaia.length > 0 && byMaia.every((c) => c.line.startsWith('1. d4 d5 2. c4 dxc4 3. e3 ')), JSON.stringify(calls.map((c) => [c.line, c.share])));
    assert.ok(byMaia.some((c) => c.where === 'tree'), 'drilled whole, below the judge\'s bars');
    const tree = JSON.parse(readFileSync(join(dir, 'floor', 'tree.json'), 'utf8')) as GrowTree;
    assert.ok(tree.nodes[key('1. d4 d5 2. c4 dxc4')]!.replies!.length > 0 && tree.nodes[key('1. d4 d5 2. c4 dxc4')]!.replies!.every((r) => r.by === 'maia'));
    assert.ok(tree.nodes[key('1. d4 d5 2. c4 e6')]!.replies!.every((r) => r.by === undefined), 'by the games where they are 20 or more');
    assert.match(readFileSync(join(dir, 'floor', 'grow.md'), 'utf8'), /\*\*The floor\*\*: 1 in 100 \(--deep-floor\)/);
  } finally {
    await fx.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

/* ---------------------------------------------------------------- a choice's branch grown, and an order into a line end (oo-replies-2026-12-17) */

import { lineEndsOf, placesOf, placeText } from '../../../scripts/audit/notes.ts';
import { onBranch } from '../../../scripts/audit/grow.ts';
import { lostBranches } from '../../../scripts/audit/studychoices.ts';

test("an order into a line end of the study, in a choice's other branch: one note on our move, kept by apply (6. O-O-O Nc6 7. g4, oo-replies-2026-12-17)", async () => {
  // The study: 1. d4 Nf6 2. Bg5 e6 3. c4 d5, a choice (4. e3, main; 4. Nc3, his alternative, a line end with a sentence),
  // 4. Nc3 the position of the tree's 2. c4 e6 3. Nc3 Nf6 4. Bg5.
  const study = chapterOf('1. d4 Nf6 2. Bg5 e6 3. c4 d5 4. e3 (4. Nc3 {...Be7 is met by e3.}) Be7 5. Nc3');
  const home = '1. d4 Nf6 2. Bg5 e6 3. c4 d5 4. Nc3';
  const after = key('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5');
  // The cause: the line end continues nowhere, so it was no place, and grow grew a second comment below 4. Bg5.
  assert.equal(placesOf([study]).get(after as PositionKey), undefined);
  assert.equal(placeText(lineEndsOf([study]).get(after as PositionKey)!, study), home);
  assert.equal(lineEndsOf([chapterOf(`${home} {transposes to 1. d4 d5}`)]).size, 0, 'a line end with a note is no place');
  const w = world();
  const place = w.ports.place;
  w.ports.place = (k) => {
    const p = placesOf([study]).get(k as PositionKey) ?? lineEndsOf([study]).get(k as PositionKey);
    return p ? placeText(p, study) : place(k);
  };
  await growLoop(w.tree, w.ports, w.opts);
  const nf6 = nodeAt(w.tree, '1. d4 d5 2. c4 e6 3. Nc3 Nf6');
  assert.equal(nf6.chosen?.move, 'Bg5');
  assert.equal(nf6.into, home);
  assert.deepEqual(nf6.replies, []);
  assert.equal(w.tree.nodes[key('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7')], undefined, 'nothing grown below it');
  const inTree = assignPaths(w.tree);
  const lines = treeLines({ tree: w.tree, drilled: new Set(treeReplies(w.tree).filter((x) => inTree.has(x.node.key)).map((x) => x.edge)) });
  const at = lines.lines.filter((l) => l.includes('4. Bg5'));
  assert.deepEqual(at, [`1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 {transposes to ${home}}`], 'one note, no second comment');
  // apply keeps it: a note into a line end of ours leads somewhere (it was read as leading nowhere and dropped).
  const done = applied([study], [{ chapter: study.id, lines: at }]);
  assert.deepEqual([done.errors, done.dead], [[], []]);
  const notes = transposeNotes(done.chapters);
  assert.deepEqual([notes.notes, notes.dead, notes.stale], [1, [], []]);
  // A place with moves below it comes first: once 4. Bg5 goes on, the note leads there all the same, and a stale one is rewritten.
  const goesOn = chapterOf('1. d4 Nf6 (1... d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 {transposes to 1. d4 d5}) 2. Bg5 e6 3. c4 d5 4. e3 (4. Nc3 Be7 5. e3) Be7');
  const re = transposeNotes([goesOn]);
  assert.deepEqual([re.dead, re.stale.map((n) => n.now)], [[], [`transposes to ${home}`]]);
});

test("a choice's branch, its subtree cut and its comment kept: the tree's comment appended after his, the choice standing", () => {
  const ch = chapterOf('1. d4 d5 2. Nf3 (2. c4 {His words.} e6 3. Nc3) Nf6 3. c4');
  const branch = sansOf('1. d4 d5 2. c4');
  const based = cutAndReroot([ch], ch, [], [branch]);
  assert.deepEqual(based.errors, []);
  assert.deepEqual(based.ops[0]!.cut, [{ at: '1. d4 d5 2. c4', mode: 'children' }]);
  const kept = nodeAtSans(based.chapters[0]!, branch)!.node;
  assert.deepEqual([kept.children.length, 'comments' in kept ? kept.comments : []], [0, ['His words.']]);
  const lines = ['1. d4 d5 2. c4 {(2... Nf6 3. Nf3)} e6 3. Nc3', '1. d4 d5 2. c4 {(2... Nf6 3. Nf3)} c6 3. Nf3'];
  // As grow wrote it before: the line gives the branch's move another comment, and apply refuses it.
  assert.match(applied([ch], withLines(based.ops, ch.id, lines)).errors.join('\n'), /1\. d4 d5 2\. c4 is already there and the line gives it another comment/);
  const ops = onBranch(withLines(based.ops, ch.id, lines), ch.id, branch);
  assert.ok(ops[0]!.lines!.every((l) => !l.includes('{')), ops[0]!.lines!.join('\n'));
  assert.deepEqual(ops[0]!.comments, [{ at: '1. d4 d5 2. c4', append: '(2... Nf6 3. Nf3)' }]);
  const done = applied([ch], ops);
  assert.deepEqual(done.errors, []);
  const root = nodeAtSans(done.chapters[0]!, sansOf('1. d4 d5'))!.node;
  assert.deepEqual(root.children.map((c) => c.san), ['Nf3', 'c4'], 'the choice stands, the main move first');
  assert.deepEqual(root.children[1]!.comments, ['His words.\n(2... Nf6 3. Nf3)']);
  assert.deepEqual(root.children[1]!.children.map((c) => c.san), ['e6', 'c6']);
  assert.deepEqual(lostBranches([ch], done.chapters), []);
});

test("the command: grown below his alternative of a choice by --force at the root, his moves there kept, the order into the line end noted, apply without --drop-alternatives", async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-grow-branch-'));
  const fx = await growFixture(dir, { branch: true });
  try {
    const work = join(dir, 'work');
    const common = [AUDIT, 'grow', fx.repo, '--study', fx.sid, '--chapter', 'chMain01', '--line', '1. d4 d5', '--system', 'C4', '--cache', join(dir, 'cache'), '--sf-cache', join(dir, 'sf'), '--nodes', '20000', '--engines', '2', '--no-judge'];
    // Without --force at the root: one position, one move, and the way to grow below a branch named.
    const refused = await runAsync([...common, '--dir', join(dir, 'refused')], fx.env);
    assert.equal(refused.status, 2);
    assert.match(refused.stderr, /one position, one move\. .*Or, to grow below one branch of the choice here \(Nf3, c4\) and keep the choice, --force "1\. d4 d5 => <the branch's move>: <the reason>"/);
    const args = [...common, '--dir', work, '--force', '1. d4 d5 => c4: his alternative, its replies grown'];
    const got = await runAsync(args, fx.env);
    assert.ok(got.status === 0 || got.status === 1, got.stderr + got.stdout);
    const tree = JSON.parse(readFileSync(join(work, 'tree.json'), 'utf8')) as GrowTree;
    assert.equal(tree.nodes[key('1. d4 d5')]!.chosen?.rule, 'forced');
    // His moves below the branch kept (forced), though Practical has 3. Nc3 a point above his 3. Nf3 after 2... Nf6.
    assert.deepEqual([tree.nodes[key('1. d4 d5 2. c4 e6')]!.chosen?.move, tree.nodes[key('1. d4 d5 2. c4 e6')]!.chosen?.rule], ['Nc3', 'forced']);
    const nf6 = tree.nodes[key('1. d4 d5 2. c4 Nf6')]!;
    assert.deepEqual([nf6.chosen?.move, nf6.chosen?.rule], ['Nf3', 'forced']);
    // Fault 2: 2... Nf6 3. Nf3 is the position of the main branch's line end 2. Nf3 Nf6 3. c4: a note, nothing grown below.
    assert.equal(nf6.into, '1. d4 d5 2. Nf3 Nf6 3. c4');
    assert.deepEqual(nf6.replies, []);
    // A reply his lines lacked is grown by the rules.
    assert.equal(tree.nodes[key('1. d4 d5 2. c4 c6')]!.chosen?.rule, 'Practical');
    const ops = JSON.parse(readFileSync(join(work, 'ops.json'), 'utf8')) as Ops[];
    assert.equal(ops.length, 1);
    assert.deepEqual(ops[0]!.cut, [{ at: '1. d4 d5 2. c4', mode: 'children' }]);
    assert.ok(ops[0]!.lines!.every((l) => l.startsWith('1. d4 d5 2. c4') && !/^1\. d4 d5 2\. c4 \{/.test(l)), ops[0]!.lines!.join('\n'));
    assert.equal(ops[0]!.comments?.length, 1);
    assert.equal(ops[0]!.comments![0]!.at, '1. d4 d5 2. c4');
    const md = readFileSync(join(work, 'grow.md'), 'utf8');
    assert.match(md, /\*\*Below a branch of a choice\*\*: 1\. d4 d5 2\. c4, an alternative of the choice after 1\. d4 d5 \(Nf3, c4\)\. .*apply takes ops\.json without --drop-alternatives/);
    assert.match(md, /\*\*His moves below the branch, kept\*\* \(forced, 2\): 1\. d4 d5 2\. c4 e6 Nc3; 1\. d4 d5 2\. c4 Nf6 Nf3\./);
    assert.match(md, /\*\*His words below the branch\*\*.*1\. d4 d5 2\. c4 e6 3\. Nc3: "Against \.\.\.Nf6, Bg5\."/);
    assert.doesNotMatch(md, /apply needs --drop-alternatives|the ops do not apply/);
    // apply takes it on a scratch clone, without --drop-alternatives: the choice stands, his comment first.
    const scratch = join(dir, 'scratch');
    const made = await runAsync([AUDIT, 'scratch', fx.repo, '--study', fx.sid, '--to', scratch], fx.env);
    assert.equal(made.status, 0, made.stderr + made.stdout);
    const ap = await runAsync([AUDIT, 'apply', scratch, '--study', fx.sid, '--ops', join(work, 'ops.json')], fx.env);
    assert.equal(ap.status, 0, ap.stderr + ap.stdout);
    const parsed = parseChapterFile(readFileSync(join(scratch, 'studies', fx.sid, 'chMain01.pgn'), 'utf8'), 'chMain01');
    if (!parsed.ok) throw new Error(parsed.reason);
    const d5 = nodeAtSans(parsed.chapter, sansOf('1. d4 d5'))!.node;
    assert.deepEqual(d5.children.map((c) => c.san), ['Nf3', 'c4']);
    assert.match(d5.children[1]!.comments.join('|'), /^Not sure: Nf3 or c4\?\n/);
    assert.ok(nodeAtSans(parsed.chapter, sansOf('1. d4 d5 2. Nf3 Nf6 3. c4')), 'the other branch stands');
    // --cut below the branch: that position grown afresh, not kept: Practical's 3. Nc3 is a point above 3. Nf3, which goes into the
    // main branch's line end, so the transposition rule takes 3. Nf3 (lines we already play); still one cut, the branch's.
    const fresh = join(dir, 'fresh');
    const cut = await runAsync([...common, '--dir', fresh, '--force', '1. d4 d5 => c4: his alternative', '--cut', '1. d4 d5 2. c4 Nf6 3. Nf3'], fx.env);
    assert.ok(cut.status === 0 || cut.status === 1, cut.stderr);
    const t2 = JSON.parse(readFileSync(join(fresh, 'tree.json'), 'utf8')) as GrowTree;
    assert.deepEqual([t2.nodes[key('1. d4 d5 2. c4 Nf6')]!.chosen?.move, t2.nodes[key('1. d4 d5 2. c4 Nf6')]!.chosen?.rule], ['Nf3', 'a transposition']);
    assert.deepEqual((JSON.parse(readFileSync(join(fresh, 'ops.json'), 'utf8')) as Ops[])[0]!.cut, [{ at: '1. d4 d5 2. c4', mode: 'children' }]);
    // --cut of the branch itself with --force on it: refused in words.
    const both = await runAsync([...common, '--dir', join(dir, 'both'), '--force', '1. d4 d5 => c4: his alternative', '--cut', '1. d4 d5 2. c4'], fx.env);
    assert.equal(both.status, 2);
    assert.match(both.stderr, /--cut takes out the branch 1\. d4 d5 2\. c4 that --force names at the root/);
    // --after an earlier decision inside the branch: grown on the study with it applied, both ops apply in that order.
    const d1 = join(dir, 'd1');
    const first = await runAsync([...common.map((a) => (a === '1. d4 d5' ? '1. d4 d5 2. c4 e6' : a)), '--dir', d1, '--cut', '1. d4 d5 2. c4 e6 3. Nc3'], fx.env);
    assert.ok(first.status === 0 || first.status === 1, first.stderr);
    const d2 = join(dir, 'd2');
    const second = await runAsync([...args.map((a) => (a === work ? d2 : a)), '--after', d1], fx.env);
    assert.ok(second.status === 0 || second.status === 1, second.stderr);
    const start = parseChapterFile(readFileSync(join(fx.repo, 'studies', fx.sid, 'chMain01.pgn'), 'utf8'), 'chMain01');
    if (!start.ok) throw new Error(start.reason);
    const both2 = applied([start.chapter], [...JSON.parse(readFileSync(join(d1, 'ops.json'), 'utf8')), ...JSON.parse(readFileSync(join(d2, 'ops.json'), 'utf8'))]);
    assert.deepEqual(both2.errors, []);
    assert.deepEqual(lostBranches([start.chapter], both2.chapters), []);
  } finally {
    await fx.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

/* ---------------------------------------------------------------- h2-sidelines-2026-12-18 (PLAN.md §5.296), faults 2 and 3 */

test('the study\'s one move at the root is grown on below, kept (forced); --keep-below leaves what stands below it and only adds', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-grow-plain-'));
  const fx = await growFixture(dir, { plain: true });
  try {
    const common = [AUDIT, 'grow', fx.repo, '--study', fx.sid, '--chapter', 'chMain01', '--line', '1. d4 d5', '--system', 'Nf3', '--cache', join(dir, 'cache'), '--sf-cache', join(dir, 'sf'), '--nodes', '20000', '--engines', '2', '--no-judge'];
    // Before the fix: "the study continues from 1. d4 d5 already (1. d4 d5): one position, one move", exit 2.
    const work = join(dir, 'work');
    const got = await runAsync([...common, '--dir', work], fx.env);
    assert.ok(got.status === 0 || got.status === 1, got.stderr + got.stdout);
    const tree = JSON.parse(readFileSync(join(work, 'tree.json'), 'utf8')) as GrowTree;
    assert.deepEqual([tree.nodes[key('1. d4 d5')]!.chosen?.move, tree.nodes[key('1. d4 d5')]!.chosen?.rule], ['Nf3', 'forced']);
    assert.match(tree.nodes[key('1. d4 d5')]!.chosen!.why, /The study's move at the root, kept/);
    // His 3. c4 below it kept (forced), though Practical has 3. Bf4 a point above it; the replies his line lacked grown by the rules.
    assert.deepEqual([tree.nodes[key('1. d4 d5 2. Nf3 Nf6')]!.chosen?.move, tree.nodes[key('1. d4 d5 2. Nf3 Nf6')]!.chosen?.rule], ['c4', 'forced']);
    assert.equal(tree.nodes[key('1. d4 d5 2. Nf3 c5')]!.chosen?.move, 'e3');
    // By default what stood below the move is cut and grown again, as below a choice's branch.
    const ops = JSON.parse(readFileSync(join(work, 'ops.json'), 'utf8')) as Ops[];
    assert.deepEqual(ops[0]!.cut, [{ at: '1. d4 d5 2. Nf3', mode: 'children' }]);
    const md = readFileSync(join(work, 'grow.md'), 'utf8');
    assert.match(md, /\*\*Below the study's move at the root\*\*: 1\. d4 d5 2\. Nf3, kept \(forced\) with its comments.*What stood below it is cut and grown again \(--keep-below keeps it and only adds\)/);
    assert.match(md, /\*\*His moves below the branch, kept\*\* \(forced, 1\): 1\. d4 d5 2\. Nf3 Nf6 c4\./);

    // --keep-below: no cut; the tree's lines go on the study's moves, and a reply the study drills is no comment line.
    const kept = join(dir, 'kept');
    const k = await runAsync([...common, '--dir', kept, '--keep-below'], fx.env);
    assert.ok(k.status === 0 || k.status === 1, k.stderr + k.stdout);
    const kops = JSON.parse(readFileSync(join(kept, 'ops.json'), 'utf8')) as Ops[];
    assert.equal(kops[0]!.cut, undefined, JSON.stringify(kops));
    assert.match(readFileSync(join(kept, 'grow.md'), 'utf8'), /\*\*What stands below, kept\*\* \(--keep-below\)/);
    const start = parseChapterFile(readFileSync(join(fx.repo, 'studies', fx.sid, 'chMain01.pgn'), 'utf8'), 'chMain01');
    if (!start.ok) throw new Error(start.reason);
    const result = applied([start.chapter], kops);
    assert.deepEqual(result.errors, []);
    const ch = result.chapters[0]!;
    assert.ok(nodeAtSans(ch, sansOf('1. d4 d5 2. Nf3 Nf6 3. c4')), 'his line stands');
    const nf3 = nodeAtSans(ch, sansOf('1. d4 d5 2. Nf3'))!.node;
    assert.deepEqual(nf3.children.map((c) => c.san), ['Nf6'], 'nothing drilled by the tree (--no-judge): only his reply is a move');
    const words = nf3.comments.join(' ');
    assert.match(words, /\(2\.\.\. c5 3\. e3\)/);
    assert.doesNotMatch(words, /2\.\.\. Nf6/, 'his drilled reply is no comment line');

    // A system move in the study's move's place still needs its --cut.
    const refused = await runAsync([...common, '--dir', join(dir, 'refused'), '--force', '1. d4 d5 => c4: the system'], fx.env);
    assert.equal(refused.status, 2);
    assert.match(refused.stderr, /one position, one move\. To grow c4 in its place, give --cut "1\. d4 d5 2\. Nf3"/);
  } finally {
    await fx.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('--keep-below a choice\'s branch: his drilled lines and comments below it stay as they are, the tree adds (8. g5 in h2-sidelines)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-grow-keep-'));
  const fx = await growFixture(dir, { branch: true });
  try {
    const work = join(dir, 'work');
    const args = [AUDIT, 'grow', fx.repo, '--study', fx.sid, '--chapter', 'chMain01', '--line', '1. d4 d5', '--system', 'C4', '--cache', join(dir, 'cache'), '--sf-cache', join(dir, 'sf'), '--nodes', '20000', '--engines', '2', '--no-judge', '--dir', work, '--force', '1. d4 d5 => c4: his alternative, its replies grown', '--keep-below'];
    const got = await runAsync(args, fx.env);
    assert.ok(got.status === 0 || got.status === 1, got.stderr + got.stdout);
    const ops = JSON.parse(readFileSync(join(work, 'ops.json'), 'utf8')) as Ops[];
    // Without --keep-below the branch's children are cut (the fault: his 2... e6 3. Nc3 {Against ...Nf6, Bg5.} went into a comment line).
    assert.equal(ops[0]!.cut, undefined);
    const md = readFileSync(join(work, 'grow.md'), 'utf8');
    assert.match(md, /what stands below it stays \(--keep-below\), the tree adding to it/);
    assert.doesNotMatch(md, /His words below the branch/);
    const scratch = join(dir, 'scratch');
    const made = await runAsync([AUDIT, 'scratch', fx.repo, '--study', fx.sid, '--to', scratch], fx.env);
    assert.equal(made.status, 0, made.stderr + made.stdout);
    const ap = await runAsync([AUDIT, 'apply', scratch, '--study', fx.sid, '--ops', join(work, 'ops.json')], fx.env);
    assert.equal(ap.status, 0, ap.stderr + ap.stdout);
    const parsed = parseChapterFile(readFileSync(join(scratch, 'studies', fx.sid, 'chMain01.pgn'), 'utf8'), 'chMain01');
    if (!parsed.ok) throw new Error(parsed.reason);
    const c4 = nodeAtSans(parsed.chapter, sansOf('1. d4 d5 2. c4'))!.node;
    assert.deepEqual(c4.children.map((c) => c.san), ['e6', 'Nf6'], 'his two replies stay drilled, in his order');
    assert.deepEqual(nodeAtSans(parsed.chapter, sansOf('1. d4 d5 2. c4 e6 3. Nc3'))!.node.comments, ['Against ...Nf6, Bg5.'], 'his comment stays where it was');
    assert.ok(nodeAtSans(parsed.chapter, sansOf('1. d4 d5 2. c4 Nf6 3. Nf3')));
    // The tree's words appended after his on the branch's move: the reply his lines lacked, not the ones he drills.
    const words = c4.comments.join('\n');
    assert.match(words, /^Not sure: Nf3 or c4\?\n/);
    assert.match(words, /\(2\.\.\. c6 3\. Nf3\)/);
    assert.doesNotMatch(words, /\(2\.\.\. e6|\(2\.\.\. Nf6/);
  } finally {
    await fx.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the command at a root another order reaches by a note: grown with the cut, the note kept, apply and check content, compare reads both orders (polish-bb4-2026-12-20)', { timeout: 300_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-grow-rootnote-'));
  const fx = await growFixture(dir, { rootNote: true });
  try {
    const root = '1. d4 d5 2. Nf3 Nf6';
    const note = '1. d4 Nf6 2. Nf3 d5';
    const work = join(dir, 'work');
    const common = [AUDIT, 'grow', fx.repo, '--study', fx.sid, '--chapter', 'chMain01', '--system', 'B', '--force', `${root} => Bf4: the system`, '--dir', work, '--cache', join(dir, 'cache'), '--sf-cache', join(dir, 'sf'), '--nodes', '20000', '--engines', '2', '--no-judge'];
    // --line the order that ends in the note: a cut there cannot help, and the message names the note and the place.
    const there = await runAsync([...common.map((a) => (a === `${root} => Bf4: the system` ? `${note} => Bf4: the system` : a)), '--line', note], fx.env);
    assert.equal(there.status, 2);
    assert.match(there.stderr, /1\. d4 Nf6 2\. Nf3 d5 goes on at another place of the study, 1\. d4 d5 2\. Nf3 Nf6: its line ends in the note "transposes to 1\. d4 d5 2\. Nf3 Nf6", which keeps it going there\. A --cut here cannot help: grow the system there, --line "1\. d4 d5 2\. Nf3 Nf6" with --cut "1\. d4 d5 2\. Nf3 Nf6 3\. c4"/);
    // Before the fix: exit 2, "the study continues from 1. d4 d5 2. Nf3 Nf6 already (1. d4 Nf6 2. Nf3 d5)", the cut subtree moved to the note.
    const got = await runAsync([...common, '--line', root, '--cut', `${root} 3. c4`], fx.env);
    assert.equal(got.status, 0, got.stderr + got.stdout);
    const tree = JSON.parse(readFileSync(join(work, 'tree.json'), 'utf8')) as GrowTree;
    // Both orders: 1... d5 (60%) 2... Nf6 (70%), and 1... Nf6 (40%) 2... d5 (50%).
    assert.ok(Math.abs(tree.rootReach - (0.6 * 0.7 + 0.4 * 0.5)) < 1e-9, String(tree.rootReach));
    const info = JSON.parse(readFileSync(join(work, 'grow.json'), 'utf8')) as { moved: unknown[]; intoRoot: string[]; findings: string[] };
    assert.deepEqual(info.moved, []);
    assert.deepEqual(info.intoRoot, [`${note}: "transposes to ${root}"`]);
    assert.ok(!info.findings.some((f) => /note/.test(f)), info.findings.join('\n'));
    assert.match(readFileSync(join(work, 'grow.md'), 'utf8'), /\*\*Into the root, kept\*\* \(1\)/);
    const ops = JSON.parse(readFileSync(join(work, 'ops.json'), 'utf8')) as Ops[];
    assert.deepEqual(ops.map((o) => o.cut?.map((c) => c.at)), [[`${root} 3. c4`]]);
    // --deep-like by either order: the existing system read where the chapter has it, its root reached by both orders.
    const deep = await runAsync([...common.map((a) => (a === work ? join(dir, 'deep') : a)), '--line', root, '--cut', `${root} 3. c4`, '--deep-like', `${note} 3. c4`, '--depth', '3'], fx.env);
    assert.ok(deep.status === 0 || deep.status === 1, deep.stderr);
    assert.match(deep.stderr, /grow: --deep-like: 1\. d4 Nf6 2\. Nf3 d5 goes on at 1\. d4 d5 2\. Nf3 Nf6: read there/);
    assert.match(readFileSync(join(dir, 'deep', 'grow.md'), 'utf8'), /## Depth \(deep mode: as deep as 1\. d4 d5 2\. Nf3 Nf6 3\. c4;/);
    // apply and check take it: the note stays, nothing went nowhere.
    const scratch = join(dir, 'scratch');
    const made = await runAsync([AUDIT, 'scratch', fx.repo, '--study', fx.sid, '--to', scratch], fx.env);
    assert.equal(made.status, 0, made.stderr + made.stdout);
    const applied1 = await runAsync([AUDIT, 'apply', scratch, '--study', fx.sid, '--ops', join(work, 'ops.json')], fx.env);
    assert.equal(applied1.status, 0, applied1.stderr + applied1.stdout);
    assert.doesNotMatch(applied1.stdout, /WENT NOWHERE|note dropped|NOTHING WRITTEN/);
    const pgn = readFileSync(join(scratch, 'studies', fx.sid, 'chMain01.pgn'), 'utf8');
    assert.match(pgn, /1\.\.\. Nf6 2\. Nf3 d5 \{ ?transposes to 1\. d4 d5 2\. Nf3 Nf6 ?\}/);
    assert.match(pgn, /3\. Bf4/);
    assert.doesNotMatch(pgn, /3\. c4/);
    spawnSync('git', ['-C', scratch, 'add', '-A'], { env: fx.env });
    spawnSync('git', ['-C', scratch, 'commit', '-q', '-m', 'session: B applied'], { env: fx.env });
    const check = await runAsync([AUDIT, 'check', scratch, '--study', fx.sid], fx.env);
    assert.match(check.stdout, /transposition notes.*0 pointing to the wrong place, 0 to nowhere/);
    // compare: the system at the root, by either order, its reach over both.
    const out = join(dir, 'compare.md');
    const cmp = await runAsync([AUDIT, 'compare', fx.repo, '--study', fx.sid, '--chapter', 'chMain01', '--system', `Now=${fx.repo}`, '--system', `B=${scratch}`, '--at', root, '--at', note, '--cache', join(dir, 'cache'), '--out', out, '--json'], fx.env);
    // Exit 1: no kept Practical report here (NOT COMPLETE), which is not what is tested.
    assert.equal(cmp.status, 1, cmp.stderr + cmp.stdout);
    assert.match(readFileSync(out, 'utf8'), /\| Reached \(every move order into it\) \| 1 in 2 \| 1 in 2 \|/);
    assert.match(cmp.stderr, /compare Now: 1\. d4 Nf6 2\. Nf3 d5 goes on at 1\. d4 d5 2\. Nf3 Nf6: read there/);
    const cols = (JSON.parse(readFileSync(join(dir, 'compare.json'), 'utf8')) as { systems: { name: string; decisions: { move?: string; reach?: number }[] }[] }).systems;
    for (const c of cols) {
      assert.deepEqual(c.decisions.map((x) => x.move), c.name === 'Now' ? ['c4', 'c4'] : ['Bf4', 'Bf4'], JSON.stringify(c));
      for (const x of c.decisions) assert.ok(Math.abs((x.reach ?? 0) - 0.62) < 1e-9, JSON.stringify(c));
    }
  } finally {
    await fx.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
