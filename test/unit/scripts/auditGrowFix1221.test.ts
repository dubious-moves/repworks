// The grow fix of 2026-12-21 (PLAN.md §5.307): a row Practical does not read is never dropped, Maia's re-ask feeds the
// ordinary rules, his ChessDB tie-break, and the lost-row check. The two cases are the owner's, from the 5. Ne2 trial tree
// (ne2-5th-b-2026-12-20/grow-B/tree.json.gz), their numbers as it kept them (each row's replies left out).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeFen } from 'chessops/fen';
import { cdbTieOf, chooseMove, lostRows, markLost, newTree, positionAt, withMaia, type ChooseIn, type Chosen, type GrowTree, type Row } from '../../../scripts/audit/grow.ts';
import { replay } from '../../../scripts/audit/growreplay.ts';
import { cdbTieAt } from '../../../scripts/audit/moves.ts';
import { sansOf } from '../../../scripts/audit/study.ts';

const ROOT = '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bb4 5. Ne2 O-O';
const A_LINE = `${ROOT} 6. a3 Ba5 7. h4 Ne4`;
const B_LINE = `${ROOT} 6. a3 Bd6 7. Bxd6 Qxd6`;
const fenAt = (line: string) => makeFen(positionAt(sansOf(line))!.toSetup());
const U = (san: string, said: number, unvalued: number, games: number, cdb?: number): Row => ({ san, said, unvalued, short: `UNVALUED ${Math.round(100 * unvalued)}%`, games, ...(cdb !== undefined ? { cdb } : {}) });
const V = (san: string, value: number, games: number, cdb?: number): Row => ({ san, value, said: value, games, ...(cdb !== undefined ? { cdb } : {}) });

/** `chooseMove` driven as growLoop drives it, every ask answered from `give`, what was asked kept. */
function drive(o: ChooseIn, give: { rows7?: Row[]; sf?: Record<string, number>; maia?: Row[] }) {
  let input = { ...o };
  const asked: string[] = [];
  for (let i = 0; i < 8; i++) {
    const r = chooseMove(input);
    if ('chosen' in r) return { chosen: r.chosen, asked };
    if (r.needs.maia) {
      asked.push('maia');
      input = { ...input, rowsMaia: give.maia ?? [] };
      continue;
    }
    if (r.needs.d5) throw new Error(`d5 ${r.needs.d5.join(',')}`);
    if (r.needs.d7) {
      asked.push(`d7 ${r.needs.d7.join(',')}`);
      input = { ...input, rows7: r.needs.d7.map((san) => give.rows7?.find((x) => x.san === san) ?? { san, games: 0, short: 'no row at depth 7' }) };
    }
    if (r.needs.sf) {
      asked.push(`sf ${r.needs.sf.join(',')}`);
      input = { ...input, sf: new Map([...(input.sf ?? []), ...r.needs.sf.map((s) => [s, give.sf?.[s] ?? Number.NaN] as const)]) };
    }
  }
  throw new Error('no choice');
}

// Case A: 8. b4 said 63.0 but UNVALUED 37% (8 games, ChessDB +0.79, the screen +0.96); Maia's re-ask returned it unchanged.
const A_ROWS5: Row[] = [U('b4', 62.99, 0.369, 8, 79), V('h5', 59.95, 4, 34), V('f3', 53.68, 7, 5), U('Qd3', 50.11, 0.476, 4, -55), U('g4', 51.29, 0.389, 4, -122), U('Rb1', 50.28, 0.772, 1, 3), V('b3', 6.35, 1, -482)];
const A_MAIA: Row[] = [U('b4', 62.99, 0.369, 8, 79), V('h5', 59.93, 4, 34), V('f3', 53.68, 7, 5), V('Qd3', 53.38, 4, -55), V('g4', 52.77, 4, -122), V('Rb1', 54.76, 1, 3), V('b3', 7.91, 1, -482)];
const A: ChooseIn = {
  rows5: A_ROWS5,
  screen: [{ san: 'b4', cp: 96 }, { san: 'h5', cp: 53 }, { san: 'f3', cp: 32 }],
  sibling: { move: 'f3', text: `7... Nbd7 and 7... h6 at ${ROOT} 6. a3 Ba5 7. h4` },
  fen: fenAt(A_LINE),
};

test("Case A (the owner, 2026-12-21: \"Everything was pointing at b4, how could h4 have been chosen?\"): 8. b4, UNVALUED, competes on what Practical said and the engines take it", () => {
  const got = drive(A, { maia: A_MAIA, rows7: [U('b4', 62.99, 0.369, 8, 79), V('h5', 59.9, 4, 34)], sf: { b4: 96, h5: 53 } });
  assert.deepEqual(got.asked, ['maia', 'd7 b4,h5', 'sf b4,h5'], 'Maia first; then b4 and h5, within 5 of what b4 said, to depth 7 and Stockfish');
  assert.equal(got.chosen.move, 'b4');
  assert.equal(got.chosen.rule, 'ChessDB decides');
  assert.ok(got.chosen.flags.includes('ENGINE ONLY'), 'still not read: it rests on the engines (his rule of 2026-12-16), to explore');
  assert.ok(!got.chosen.flags.includes('LOST ROW'));
  assert.match(got.chosen.why, /the re-ask with Maia's replies returned b4 unchanged \(63\.0, UNVALUED 37%\): on 8 game\(s\) its replies are Maia's already \(under 10\), so the re-ask is the same search/);
  assert.match(got.chosen.why, /b4 is also Practical's top on what it said/);
  // The old call (8. h5 by Practical with Maia, no `weighed`): the lost-row check names b4.
  const old: Chosen = { move: 'h5', rule: 'Practical with Maia', why: "Practical's top is not read (b4 63.0 UNVALUED 37%; PLAN.md §5.245); Practical d5 with Maia's likelihood for the replies: h5 59.9, 5.2 above Rb1 54.8.", numbers: '', flags: [] };
  const lost = lostRows({ ...A, rowsMaia: A_MAIA }, old);
  assert.deepEqual(lost.map((x) => x.san), ['b4']);
  assert.match(lost[0]!.why, /b4 was the top on what Practical said at depth 5 \(63\.0, UNVALUED 37%\)/);
  assert.ok(markLost(old, lost).flags.includes('LOST ROW'));
});

// Case B: 8. Qd2 UNVALUED 30% under a readable top (Rg1 on 0 games), ChessDB's best (-0.02) and the screen's (0.00).
const B_ROWS5: Row[] = [U('Qd2', 51.99, 0.297, 17, -2), V('h3', 53.2, 9, -8), V('Rg1', 54.15, 0, -19), V('Nf4', 51.01, 191, -25), V('Ng3', 50.04, 140, -25), V('g3', 49.6, 56, -28), U('Nb5', 46.51, 0.537, 53, -62), U('f4', 49.48, 0.544, 17, -27)];
const B: ChooseIn = { rows5: B_ROWS5, screen: [{ san: 'f3', cp: -2 }, { san: 'Qd2', cp: 0 }, { san: 'h3', cp: 0 }], fen: fenAt(B_LINE) };
const B_ROWS7: Row[] = [V('Rg1', 54.35, 0, -19), V('h3', 53.15, 9, -8), V('Nf4', 51.43, 191, -25), U('Qd2', 52.0, 0.3, 17, -2)];

test('Case B (the owner, 2026-12-21: "it looks like chessdb prefers Qd2 which have the same practical for me in app"): 8. Qd2 is a contender, and his ChessDB tie-break takes it', () => {
  const got = drive(B, { maia: B_ROWS5, rows7: B_ROWS7, sf: { Rg1: -26, h3: -11, Nf4: -30, Qd2: 0 } });
  assert.equal(got.asked[0], 'maia', 'a row not read within 5 of the top: Maia first');
  assert.ok(got.asked.some((a) => a.startsWith('d7') && a.includes('Qd2')), 'Qd2 goes to depth 7');
  assert.ok(got.asked.some((a) => a.startsWith('sf') && a.includes('Qd2')), 'and to Stockfish');
  assert.equal(got.chosen.move, 'Qd2');
  assert.equal(got.chosen.rule, 'ChessDB breaks the tie');
  assert.equal(got.chosen.practical, 'Rg1');
  assert.ok(got.chosen.flags.includes('CLOSE'));
  assert.match(got.chosen.why, /ChessDB Qd2 -0\.02 against Nf4 -0\.25, 23 cp ahead \(the bar 10, ChessDB's best at 0\.00 or under\)/);
  assert.match(got.chosen.why, /Nf4 \(the data-backed move\) gives way/);
  // Maia's re-ask values it: then it is chosen on the tie-break as a readable row, not ENGINE ONLY.
  const valued = drive(B, { maia: [...B_ROWS5.filter((r) => r.san !== 'Qd2'), V('Qd2', 53.0, 17, -2)], rows7: [...B_ROWS7.slice(0, 3), V('Qd2', 53.1, 17, -2)], sf: { Rg1: -26, h3: -11, Nf4: -30, Qd2: 0 } });
  assert.equal(valued.chosen.move, 'Qd2');
  assert.ok(!valued.chosen.flags.includes('ENGINE ONLY'));
  // The old call (Nf4, the data-backed move, depth 7 on Rg1, h3, Nf4): the lost-row check names Qd2.
  const old: Chosen = { move: 'Nf4', rule: 'the data-backed move', why: "Rg1's edge rests on 0 game(s)", numbers: '', flags: ['CLOSE', 'ASK'] };
  const lost = lostRows({ ...B, rows7: B_ROWS7.slice(0, 3), sf: { Rg1: -26, h3: -11, Nf4: -30 } }, old);
  assert.deepEqual(lost.map((x) => x.san), ['Qd2']);
  assert.match(lost[0]!.why, /both engines have Qd2 ahead of Nf4 \(ChessDB -0\.02 against -0\.25, Stockfish 19 0\.00 against -0\.30\) and it was within 5 at Practical d5 \(52\.0, UNVALUED 30% against 51\.0\)/);
});

test('his ChessDB tie-break: 15 cp, 10 where ChessDB has its best at 0.00 or under; never where Stockfish has it 0.30 below ours; a forced move stays, CLOSE', () => {
  const sf = (m: Record<string, number>) => (san: string) => m[san];
  const n = { gap: 15, gapBad: 10, engineGap: 30 };
  // Above 0.00: 15 cp breaks the tie, 14 does not.
  assert.equal(cdbTieOf([V('a', 55, 100, 25), V('b', 54, 100, 40)], 'a', sf({}), n)?.row.san, 'b');
  assert.equal(cdbTieOf([V('a', 55, 100, 25), V('b', 54, 100, 39)], 'a', sf({}), n), undefined);
  // At 0.00 or under: 10 breaks it, 9 does not.
  assert.equal(cdbTieOf([V('a', 55, 100, -20), V('b', 54, 100, -10)], 'a', sf({}), n)?.row.san, 'b');
  assert.equal(cdbTieOf([V('a', 55, 100, -20), V('b', 54, 100, -11)], 'a', sf({}), n), undefined);
  assert.equal(cdbTieOf([V('a', 55, 100, -10), V('b', 54, 100, 0)], 'a', sf({}), n)?.bar, 10, 'ChessDB at 0.00 is "0.00 or under"');
  // Stockfish 0.30 or more below ours: not taken.
  assert.equal(cdbTieOf([V('a', 55, 100, 25), V('b', 54, 100, 60)], 'a', sf({ a: 40, b: 10 }), n), undefined);
  assert.equal(cdbTieOf([V('a', 55, 100, 25), V('b', 54, 100, 60)], 'a', sf({ a: 40, b: 11 }), n)?.row.san, 'b');
  // A plan move gives way to it, its reason named.
  const rows5 = [V('e3', 56.2, 11059, -11), V('Qd2', 55.5, 13450, -1), V('h4', 54.9, 10324, -62)];
  const plan = drive({ rows5, prefer: { move: 'e3', reason: 'The system move.' } }, { rows7: [V('e3', 56.7, 11059, -11), V('Qd2', 55.7, 13450, -1), V('h4', 55.9, 10324, -62)], sf: { e3: -25, Qd2: -12, h4: -84 } });
  assert.equal(plan.chosen.move, 'Qd2');
  assert.match(plan.chosen.why, /The plan move e3 \(The system move\.\) gives way/);
  // The bar from audit.json's grow.cdbTie: 20 cp keeps the plan move.
  const wide = drive({ rows5, prefer: { move: 'e3', reason: 'The system move.' }, numbers: { cdbTie: { gap: 20, gapBad: 20 } } as ChooseIn['numbers'] }, { rows7: [V('e3', 56.7, 11059, -11), V('Qd2', 55.7, 13450, -1), V('h4', 55.9, 10324, -62)], sf: { e3: -25, Qd2: -12, h4: -84 } });
  assert.equal(wide.chosen.move, 'e3');
  // A forced move stays forced, flagged CLOSE with the tie-break's words.
  const forced = chooseMove({ rows5, forced: { move: 'e3', reason: 'His move.' }, sf: new Map([['e3', -25], ['Qd2', -12]]) });
  assert.ok('chosen' in forced && forced.chosen.move === 'e3' && forced.chosen.rule === 'forced' && forced.chosen.flags.includes('CLOSE'));
  assert.match((forced as { chosen: Chosen }).chosen.why, /His ChessDB tie-break \(2026-12-21\) would take Qd2/);
});

test('Maia merged into depth 5: values put in, a row returned unchanged or not listed named, a row only Maia lists added', () => {
  const m = withMaia([U('a', 60, 0.4, 3, 10), U('b', 58, 0.3, 40, 0), U('c', 57, 0.3, 40, 0), V('d', 56, 900, 0)], [U('a', 60, 0.4, 3, 10), V('b', 57.5, 40, 0), V('e', 55, 0, 0)]);
  assert.deepEqual(m.rows.map((r) => `${r.san} ${r.value ?? '-'} ${r.by ?? ''}`.trim()), ['a -', 'b 57.5 maia', 'c -', 'd 56', 'e 55 maia']);
  assert.deepEqual(m.unchanged.map((r) => r.san), ['a']);
  assert.deepEqual(m.missing.map((r) => r.san), ['c']);
  assert.match(m.words, /values b 57\.5 \(was 58\.0 UNVALUED 30%\)/);
  assert.match(m.words, /returned a unchanged \(60\.0, UNVALUED 40%\): on 3 game\(s\) its replies are Maia's already/);
  assert.match(m.words, /has no row for c \(57\.0, UNVALUED 30%\)/);
});

test('the lost-row check: a row both engines prefer within 5 that the call never weighed, and the top on what Practical said', () => {
  const rows5 = [V('a', 60, 500, 10), V('b', 57, 500, 20), U('c', 61, 0.5, 5, 0)];
  const c: Chosen = { move: 'a', rule: 'Practical', why: 'x', numbers: '', flags: [], weighed: ['a'] };
  assert.deepEqual(lostRows({ rows5, sf: { a: 10, b: 15 } }, c).map((x) => x.san), ['c', 'b']);
  assert.deepEqual(lostRows({ rows5, sf: { a: 10, b: 15 } }, { ...c, weighed: ['a', 'b', 'c'] }), [], 'weighed: said why');
  assert.deepEqual(lostRows({ rows5, sf: { a: 10, b: 5 } }, { ...c, weighed: ['a', 'c'] }), [], 'Stockfish not ahead: not lost');
  assert.deepEqual(lostRows({ rows5, sf: { a: 10, b: 15 } }, { ...c, rule: 'forced' }), [], 'a forced move is his');
});

test('the replay on a recorded tree: the choice that changes, the asks it lacks, the lost rows of the recorded call', async () => {
  const tree: GrowTree = newTree({ study: 's', chapter: 'c', system: 'B', root: sansOf(B_LINE), reach: 1 / 807, stamp: '{}' });
  const node = tree.nodes[tree.rootKey]!;
  node.rows5 = B_ROWS5;
  node.rows7 = B_ROWS7.slice(0, 3);
  node.sf = { Rg1: -26, h3: -11, Nf4: -30 };
  node.screen = [...B.screen!];
  node.chosen = { move: 'Nf4', rule: 'the data-backed move', why: "Rg1's edge rests on 0 game(s)", numbers: '', flags: ['CLOSE', 'ASK'] };
  node.replies = [];
  const got = await replay(tree);
  assert.deepEqual(got.differs.map((d) => `${d.recorded}->${d.replayed} ${d.now.rule}`), ['Nf4->Qd2 ChessDB breaks the tie']);
  assert.deepEqual(got.needs.map((x) => `${x.kind} ${x.moves.join(',')}`).sort(), ['d7 Qd2', 'maia the panel\'s rows', 'sf Qd2']);
  assert.deepEqual(got.lostBefore.map((x) => x.lost.map((l) => l.san).join(',')), ['Qd2']);
});

test("moves: our move within 3 of a row ChessDB has ahead by the bar is a CHANGE? or an ASK, never a KEEP (his tie-break, 2026-12-21)", () => {
  // ChessDB from White's side (we are White): Nf4 -0.25, Qd2 -0.02 (the position's best), Practical d7 Nf4 51.4, Qd2 52.0.
  const dr = (san: string, cp: number) => ({ san, cp, plies: 20, shallow: false, why: [] });
  const p7 = { ours: 51.4, other: 'Rg1', otherValue: 54.3, gap: -2.9, candidates: [{ san: 'Nf4', value: 51.4 }, { san: 'Rg1', value: 54.3 }, { san: 'Qd2', value: 52.0 }] };
  const tie = cdbTieAt({ ours: 'Nf4', p7, chessdb: [dr('', -2), dr('Nf4', -25), dr('Rg1', -19), dr('Qd2', -2)] } as Parameters<typeof cdbTieAt>[0], true, { ours: -30, best: 0, bestSan: 'Qd2' });
  assert.equal(tie?.take, 'Qd2');
  assert.match(tie!.words, /ChessDB Qd2 -0\.02 against Nf4 -0\.25, 23 cp ahead \(the bar 10/);
  // Black's side: the signs turn (ChessDB from White's: +0.25 for White is -0.25 for us).
  const black = cdbTieAt({ ours: 'Nf4', p7, chessdb: [dr('', 2), dr('Nf4', 25), dr('Qd2', 2)] } as Parameters<typeof cdbTieAt>[0], false, undefined);
  assert.equal(black?.take, 'Qd2');
  // 5 cp: no tie broken.
  assert.equal(cdbTieAt({ ours: 'Nf4', p7, chessdb: [dr('', -20), dr('Nf4', -25), dr('Qd2', -20)] } as Parameters<typeof cdbTieAt>[0], true, undefined), undefined);
});
