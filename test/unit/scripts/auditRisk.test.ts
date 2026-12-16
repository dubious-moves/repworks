// The risk of a move of ours (PLAN.md §5.289, scripts/audit/risk.ts; the owner, 2026-12-15: "In most cases, I'd rather have
// a branch where all common moves are good for us (53-58%), than to have a branch with a mix of great and mediocre 65% &
// 47%~."), on his own example: 1. Nc3 d5 2. d4 Bf5 3. f3 Nf6, where 4. Bg5's edge is the trap after 4... e6 and our 4. g4
// is met by 4... Bg6 nearly always. The replies and their values are those a kept Practical report of his repertoire
// holds for that position (batches/moves-jobava-simplified, depth 5 and 7; Lichess's explorer); the values of the two
// moves themselves are made up where a test needs them closer or further apart than they were.
//
// - The measure: the common replies (10%+, or 5%+ where reached at the lowest bar), the worst, the spread, how many are
//   under 50%, and trap-driven (one reply carries most of the edge over 50% while another common reply is under 53%).
// - The choice (grow.ts `chooseMove`): within 3 points of Practical's pick, the clearly safer move is taken (RISK); a
//   plan move or the siblings' move that is clearly riskier is not kept; a trap-driven pick further ahead is kept and
//   named (TRAP), with ASK where a candidate within 5 is clearly safer; at depth 5 such a candidate is asked at depth 7.
// - `compare`'s rows over the first positions.
//
// Controls run on this file (2026-12-16), each undone after it failed the test named:
// - clearlySafer true whatever the other's worst reply (no "not good" line) → "the choice: within 3 points";
// - the safer move taken whatever the gap at Practical → "a trap-driven pick further ahead";
// - a plan move kept though a row near the top is clearly safer → "a plan move or the siblings' move".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chooseMove, type ChooseIn, type Row } from '../../../scripts/audit/grow.ts';
import { clearlySafer, riskOf, riskText, type ReplyValue } from '../../../scripts/audit/risk.ts';
import { compareTable, riskOver, type SystemColumn } from '../../../scripts/audit/compare.ts';

// The kept report's replies after each move at 1. Nc3 d5 2. d4 Bf5 3. f3 Nf6 (share, Practical's value after the reply).
const BG5_D5: ReplyValue[] = [{ san: 'e6', share: 0.386, v: 78.1 }, { san: 'Nbd7', share: 0.227, v: 52.3 }, { san: 'h6', share: 0.173, v: 51.0 }, { san: 'c6', share: 0.072, v: 50.6 }, { san: 'Nc6', share: 0.048, v: 55.5 }, { san: 'Bg6', share: 0.043, v: 52.5 }, { san: 'c5', share: 0.041, v: 56.2 }];
const BG5_D7: ReplyValue[] = [{ san: 'e6', share: 0.386, v: 81.7 }, { san: 'Nbd7', share: 0.227, v: 54.3 }, { san: 'h6', share: 0.173, v: 54.5 }, { san: 'c6', share: 0.072, v: 50.7 }, { san: 'Nc6', share: 0.048, v: 56.6 }, { san: 'Bg6', share: 0.043, v: 52.5 }, { san: 'c5', share: 0.041, v: 56.2 }];
const G4_D5: ReplyValue[] = [{ san: 'Bg6', share: 0.931, v: 60.8 }, { san: 'Bc8', share: 0.03, v: 66 }];
const G4_D7: ReplyValue[] = [{ san: 'Bg6', share: 0.931, v: 64.6 }, { san: 'Bc8', share: 0.03, v: 66 }];
// The position is reached 1 in 140 (made up); the judge's lowest bar is 1 in 5,000; the reply after our move is Black's fourth.
const AT = { reach: 1 / 140, bar: 1 / 5000, ply: 7 };
const row = (san: string, value: number, replies: ReplyValue[] | undefined, games = 40000, cdb = 0): Row => ({ san, value, said: value, games, cdb, ...(replies ? { replies } : {}) });
const sf = (o: Record<string, number>) => new Map(Object.entries(o));
const chosen = (o: ChooseIn) => {
  const res = chooseMove({ at: AT, ...o });
  if (!('chosen' in res)) throw new Error(`still asks: ${JSON.stringify(res.needs)}`);
  return res.chosen;
};

test('the measure: the common replies, the worst, the spread, and a trap-driven edge', () => {
  const bg5 = riskOf(BG5_D5, AT)!;
  // 4... c6 is 7%: common here, where it is still reached 1 in 1,944, and not where the position itself is rare.
  assert.deepEqual(bg5.common.map((r) => r.san), ['e6', 'Nbd7', 'h6', 'c6']);
  assert.deepEqual(riskOf(BG5_D5, { reach: 1 / 2000, bar: 1 / 5000 })!.common.map((r) => r.san), ['e6', 'Nbd7', 'h6']);
  assert.deepEqual(riskOf(BG5_D5)!.common.map((r) => r.san), ['e6', 'Nbd7', 'h6'], 'no reach given: the share alone');
  assert.deepEqual([bg5.worst.san, bg5.worst.v, bg5.best.san, Math.round(10 * bg5.spread) / 10, bg5.under], ['c6', 50.6, 'e6', 27.5, 0]);
  // The trap: 4... e6 carries 10.8 of the 12.2 points over 50, and the other common replies are 50.6 to 52.3.
  assert.equal(bg5.trap?.reply.san, 'e6');
  assert.ok(Math.abs(bg5.trap!.part - 0.89) < 0.01, String(bg5.trap!.part));
  assert.equal(bg5.trap!.other.san, 'c6');
  assert.equal(riskText(bg5, AT.ply), 'worst common reply 4... c6 50.6 (7%), spread 27.5 over 4, 0 under 50; TRAP: 4... e6 (39%, 78.1) carries 89% of its edge over 50');
  // Our 4. g4: one common reply, and it is good. Nothing to spread over, no trap.
  const g4 = riskOf(G4_D5, AT)!;
  assert.deepEqual([g4.common.length, g4.worst.san, g4.spread, g4.trap], [1, 'Bg6', 0, undefined]);
  assert.equal(riskText(g4, AT.ply), 'worst common reply 4... Bg6 60.8 (93%), the only one, 0 under 50');
  assert.ok(clearlySafer(g4, bg5) && !clearlySafer(bg5, g4));
  // A main line that is merely the larger part of a small edge is no trap: the spread is 4.
  assert.equal(riskOf([{ san: 'e6', share: 0.6, v: 56 }, { san: 'c6', share: 0.3, v: 52 }])!.trap, undefined);
  // A wide spread with the edge resting on the main reply, not on the great one, is no trap either.
  assert.equal(riskOf([{ san: 'a6', share: 0.15, v: 66 }, { san: 'e6', share: 0.7, v: 55 }, { san: 'c6', share: 0.15, v: 52 }])!.trap, undefined);
  // Clearly safer: 3 points or more, and only against a worst reply that is not good (under 53).
  const r = (v: number) => riskOf([{ san: 'e6', share: 0.5, v }, { san: 'c6', share: 0.5, v: 70 }]);
  assert.ok(clearlySafer(r(54), r(51)) && !clearlySafer(r(53.9), r(51)), 'under 3 points is no difference');
  assert.ok(!clearlySafer(r(58), r(53.5)), 'both good: all common replies stay good either way');
  assert.equal(riskOf([{ san: 'e6', share: 0.04, v: 50 }]), undefined, 'no common reply: not measured');
  assert.equal(riskOf(undefined), undefined);
});

test("the choice: within 3 points of Practical's pick, the clearly safer move is taken", () => {
  // Made up for the test: 4. Bg5 on top at both depths, 4. g4 1.5 under at depth 7; the replies as the report has them.
  const rows5 = [row('Bg5', 62.3, BG5_D5), row('g4', 60.5, G4_D5), row('e3', 54, [{ san: 'e6', share: 0.6, v: 54 }, { san: 'c5', share: 0.3, v: 54.5 }])];
  assert.deepEqual(chooseMove({ at: AT, rows5 }), { needs: { d7: ['Bg5', 'g4'] } });
  const rows7 = [row('Bg5', 65.5, BG5_D7), row('g4', 64.0, G4_D7)];
  const c = chosen({ rows5, rows7, sf: sf({ Bg5: 20, g4: 15 }) });
  assert.deepEqual([c.move, c.rule, c.practical, c.flags], ['g4', 'the safer move', 'Bg5', ['CLOSE', 'RISK']]);
  assert.match(c.why, /^Risk \(rules\.md section 1; his words of 2026-12-15[^)]*\)\. Practical d7 Bg5 65\.5, g4 64\.0 \(1\.5 under\): an edge under 3\. Bg5: worst common reply 4\.\.\. c6 50\.7 \(7%\), spread 31\.0 over 4, 0 under 50; TRAP: 4\.\.\. e6 \(39%, 81\.7\) carries 8\d% of its edge over 50\. g4: worst common reply 4\.\.\. Bg6 64\.6 \(93%\), the only one, 0 under 50: 13\.9 better, clearly \(3\+\), and Bg5's is under 53\. Neither engine is clearly against g4/);
  assert.deepEqual([c.risk?.worst, c.risk?.spread, c.risk?.under], [64.6, 0, 0]);
  assert.match(c.risk!.text, /^g4: worst common reply 4\.\.\. Bg6 64\.6 \(93%\), the only one, 0 under 50; Bg5: worst common reply 4\.\.\. c6 50\.7/);
  // An engine clearly against the safer move: Practical's pick stands, named as trap-driven, and his to weigh.
  const kept = chosen({ rows5, rows7, sf: sf({ Bg5: 60, g4: 15 }) });
  assert.deepEqual([kept.move, kept.rule], ['Bg5', 'Practical']);
  assert.ok(kept.flags.includes('TRAP') && kept.flags.includes('ASK') && !kept.flags.includes('RISK'), kept.flags.join(' '));
  // No replies in the reports (made before they were kept): the rules as they were, and nothing said of risk.
  const bare = chosen({ rows5: rows5.map(({ replies: _r, ...x }) => x), rows7: rows7.map(({ replies: _r, ...x }) => x), sf: sf({ Bg5: 20, g4: 15 }) });
  assert.deepEqual([bare.move, bare.rule, bare.risk], ['Bg5', 'Practical', undefined]);
  // The pick's worst common reply is good (53+): nothing to be safer than, however even the other move is.
  const good = BG5_D7.map((r) => (r.v < 60 ? { ...r, v: r.v + 3 } : r));
  const fine = chosen({ rows5, rows7: [row('Bg5', 65.5, good), row('g4', 64.0, G4_D7)], sf: sf({ Bg5: 20, g4: 15 }) });
  assert.deepEqual([fine.move, fine.rule, fine.flags], ['Bg5', 'Practical', ['CLOSE']]);
});

test('a trap-driven pick further ahead is kept and named; a clearly safer candidate within 5 goes to depth 7 and is his to weigh', () => {
  // 4 ahead at depth 5: outside the close-call margin, but 4. g4 is clearly safer, so both go to depth 7.
  const rows5 = [row('Bg5', 64.5, BG5_D5), row('g4', 60.5, G4_D5)];
  assert.deepEqual(chooseMove({ at: AT, rows5 }), { needs: { d7: ['Bg5', 'g4'] } });
  // Still 4 ahead there: Practical's pick is kept (risk aversion is "some": it decides inside 3 points), TRAP and ASK.
  const c = chosen({ rows5, rows7: [row('Bg5', 68, BG5_D7), row('g4', 64, G4_D7)], sf: sf({ Bg5: 20, g4: 15 }) });
  assert.deepEqual([c.move, c.rule, c.flags], ['Bg5', 'Practical', ['TRAP', 'ASK']]);
  assert.match(c.why, /Trap-driven: 4\.\.\. e6 \(39%, 81\.7\) carries 8\d% of its edge over 50, and 4\.\.\. c6 \(7%\) is at 50\.7\. g4 is clearly safer \(its worst common reply 64\.6 against 50\.7\), 4\.0 under it at Practical d5: his to weigh \(rules\.md section 1\)\.$/);
  // 6 ahead: decided at depth 5 as before, and still named.
  const far = chosen({ rows5: [row('Bg5', 66.5, BG5_D5), row('g4', 60.5, G4_D5)] });
  assert.deepEqual([far.move, far.rule, far.flags], ['Bg5', 'Practical', ['TRAP']]);
  // A forced move that is trap-driven is taken, and named.
  const forced = chosen({ rows5, forced: { move: 'Bg5', reason: 'System B: Bg5.' } });
  assert.deepEqual([forced.move, forced.rule], ['Bg5', 'forced']);
  assert.ok(forced.flags.includes('TRAP') && forced.flags.includes('ASK'));
});

test("a plan move or the siblings' move that is clearly riskier than a row near the top is not kept", () => {
  // 4. g4 on top, 4. Bg5 1.5 under: as a plan move or the siblings' move it would be kept inside 3 points.
  const rows5 = [row('g4', 62, G4_D5), row('Bg5', 60.5, BG5_D5)];
  const rows7 = [row('g4', 65.5, G4_D7), row('Bg5', 64, BG5_D7)];
  const engines = sf({ Bg5: 20, g4: 15 });
  const plan = chosen({ rows5, rows7, sf: engines, prefer: { move: 'Bg5', reason: 'The pin.' } });
  assert.deepEqual([plan.move, plan.rule], ['g4', 'Practical']);
  assert.match(plan.why, /Bg5 is 1\.5 under, and g4 is clearly safer \(worst common reply 64\.6 against 50\.7\)/);
  const sib = chosen({ rows5, rows7, sf: engines, sibling: { move: 'Bg5', text: '3... e6 and 3... c6 at 1. Nc3 d5 2. d4 Bf5 3. f3' } });
  assert.deepEqual([sib.move, sib.rule], ['g4', 'Practical']);
  assert.ok(sib.flags.includes('SIBLING DIFFERS'));
  // With common replies that all stay good, the plan move is kept as before.
  const good = BG5_D7.map((r) => (r.v < 60 ? { ...r, v: r.v + 3 } : r));
  const keep = chosen({ rows5, rows7: [row('g4', 65.5, G4_D7), row('Bg5', 64, good)], sf: engines, prefer: { move: 'Bg5', reason: 'The pin.' } });
  assert.deepEqual([keep.move, keep.rule], ['Bg5', 'the plan move']);
  // The plan move on top and trap-driven, a clearly safer row inside 3: the plan gives way, and the call says how to keep it.
  const top = chosen({ rows5: [row('Bg5', 62.3, BG5_D5), row('g4', 60.5, G4_D5)], rows7: [row('Bg5', 65.5, BG5_D7), row('g4', 64, G4_D7)], sf: engines, prefer: { move: 'Bg5', reason: 'The pin.' } });
  assert.deepEqual([top.move, top.rule], ['g4', 'the safer move']);
  assert.match(top.why, /The plan move Bg5 gives way \(--force keeps it\)\.$/);
});

test("compare: the common replies under 50% and the spread over the first positions, and the decision's own", () => {
  const list = [
    { reach: 0.4, risk: riskOf(BG5_D5, AT)! },
    { reach: 0.2, risk: riskOf([{ san: 'e6', share: 0.5, v: 47 }, { san: 'c6', share: 0.3, v: 49 }, { san: 'c5', share: 0.2, v: 58 }])! },
    { reach: 0.1 },
  ];
  const over = riskOver(list);
  assert.deepEqual([over.under, over.at, over.common, over.valued, over.of], [2, 1, 7, 2, 3]);
  assert.ok(Math.abs(over.spread.mean! - (0.4 * 27.5 + 0.2 * 11) / 0.6) < 1e-9);
  assert.ok(Math.abs(over.worst.mean! - (0.4 * 50.6 + 0.2 * 47) / 0.6) < 1e-9);
  const none = { mean: undefined, valued: 0, of: 0 } as unknown as ReturnType<typeof riskOver>['spread'];
  const cell = (risk: ReturnType<typeof riskOf>, first: ReturnType<typeof riskOver>) => ({ move: 'x', positions: 3, ...(risk ? { risk, replyPly: 7 } : {}), first: [{ n: 10, practical: none, prepared: none, games: none, risk: first }] });
  const systems: SystemColumn[] = [
    { name: 'B', positions: 10, decisions: [cell(riskOf(BG5_D5, AT), over)] },
    { name: 'G', positions: 10, decisions: [cell(riskOf(G4_D5, AT), riskOver([{ reach: 0.4, risk: riskOf(G4_D5, AT)! }]))] },
  ];
  const table = compareTable(['1. Nc3 d5 2. d4 Bf5 3. f3 Nf6'], systems);
  assert.match(table, /\| Common replies: worst, spread, under 50% \| 4\.\.\. c6 50\.6 \(7%\), 27\.5, 0 of 4; TRAP: 4\.\.\. e6 78\.1 carries 89% of the edge \| 4\.\.\. Bg6 60\.8 \(93%\), the only one, 0 of 1 \|/);
  assert.match(table, /\| First 10: common replies under 50% \| 2 of 7, after 1 of our moves \(2 of 3\) \| 0 of 1 \|/);
  assert.match(table, /\| First 10: worst common reply, spread \| 49\.4 \(2 of 3\), 22\.0 \(2 of 3\) \| 60\.8, 0\.0 \|/);
});
