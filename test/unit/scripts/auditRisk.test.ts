// The risk of a move of ours (PLAN.md §5.289, scripts/audit/risk.ts; the owner, 2026-12-15: "In most cases, I'd rather have
// a branch where all common moves are good for us (53-58%), than to have a branch with a mix of great and mediocre 65% &
// 47%~."; and 2026-12-16: "they might increase with depth. So I'd have to see the deep scores before making a final
// decision. And I'd have to know the worst-case line(s)."). Every position, move and number here is made up: a sharp move
// whose edge is one reply while two other common replies are under 50, beside a steady one whose common replies are all
// good. No decision of his is a fixture (4. Bg5 against 4. g4 is undecided, by his word).
//
// - The measure at the choice: the common replies (10%+, or 5%+ where reached at the lowest bar), the worst, the spread,
//   how many are under 50%; an edge resting on one reply is a weakness only with another common reply under 50.
// - The choice (grow.ts `chooseMove`): at depth 7 and within 3 points of Practical's pick, the clearly safer move is
//   taken (RISK); a plan move or the siblings' move that is clearly riskier is not kept; further ahead the pick is kept,
//   with ASK where a candidate within 5 is clearly safer (asked at depth 7 first).
// - After preparation (`prepared`, `worstLine`): each reply's score backed up through the moves prepared below it, the
//   worst-case line with its numbers; growrun.ts `riskAfter` on a grown tree (UNDER 50, RISK UNPROVEN, the call's fields).
// - `compare`'s rows.
//
// Controls run on this file (2026-12-16), each undone after it failed the test named:
// - clearlySafer true whatever the other's worst reply (no line at 50) → "the choice";
// - the safer move taken whatever the gap at Practical → "further ahead";
// - a plan move kept though a row near the top is clearly safer → "a plan move or the siblings' move";
// - the safer move read at depth 5 → "the choice" (no switch before depth 7 has both);
// - `prepared` keeping the report's value where a move is prepared below → "after preparation".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { callsOf, chooseMove, growSettings, type ChooseIn, type GrowNode, type GrowTree, type Row } from '../../../scripts/audit/grow.ts';
import { riskAfter } from '../../../scripts/audit/growrun.ts';
import { WIDTH_DEFAULT } from '../../../scripts/audit/judge.ts';
import { clearlySafer, prepared, riskOf, riskText, worstLine, worstLineText, type PreparedNode, type ReplyValue } from '../../../scripts/audit/risk.ts';
import { compareTable, riskOver, type SystemColumn } from '../../../scripts/audit/compare.ts';

// After the sharp move: one reply carries the edge, and of the other common replies two are under 50.
const SHARP: ReplyValue[] = [{ san: 'e6', share: 0.4, v: 80, move: 'e4' }, { san: 'Nbd7', share: 0.23, v: 52 }, { san: 'h6', share: 0.17, v: 47, move: 'Bh4' }, { san: 'c6', share: 0.07, v: 48.5 }, { san: 'Nc6', share: 0.05, v: 56 }, { san: 'a6', share: 0.04, v: 40 }];
// After the steady move: every common reply is good.
const STEADY: ReplyValue[] = [{ san: 'Bg6', share: 0.6, v: 56 }, { san: 'e6', share: 0.3, v: 55 }, { san: 'c6', share: 0.1, v: 54.5 }];
// Reached 1 in 140; the judge's lowest bar is 1 in 5,000; the reply after our move is Black's fourth.
const AT = { reach: 1 / 140, bar: 1 / 5000, ply: 7 };
const row = (san: string, value: number, replies: ReplyValue[] | undefined, games = 40000, cdb = 0): Row => ({ san, value, said: value, games, cdb, ...(replies ? { replies } : {}) });
const sf = (o: Record<string, number>) => new Map(Object.entries(o));
const chosen = (o: ChooseIn) => {
  const res = chooseMove({ at: AT, ...o });
  if (!('chosen' in res)) throw new Error(`still asks: ${JSON.stringify(res.needs)}`);
  return res.chosen;
};

test('the measure at the choice: the common replies, the worst, the spread, and what is a weakness', () => {
  const sharp = riskOf(SHARP, AT)!;
  // 7% and 5%: common here, where they are still reached at the bar, and not where the position itself is rare; 4% never.
  assert.deepEqual(sharp.common.map((r) => r.san), ['e6', 'Nbd7', 'h6', 'c6', 'Nc6']);
  assert.deepEqual(riskOf(SHARP, { reach: 1 / 2000, bar: 1 / 5000 })!.common.map((r) => r.san), ['e6', 'Nbd7', 'h6']);
  assert.deepEqual(riskOf(SHARP)!.common.map((r) => r.san), ['e6', 'Nbd7', 'h6'], 'no reach given: the share alone');
  assert.deepEqual([sharp.worst.san, sharp.worst.v, sharp.best.san, sharp.spread, sharp.under], ['h6', 47, 'e6', 33, 2]);
  assert.equal(sharp.trap?.reply.san, 'e6');
  assert.equal(sharp.trap!.other.san, 'h6');
  assert.equal(riskText(sharp, AT.ply), 'worst common reply 4... h6 47.0 (17%, met by 5. Bh4), spread 33.0 over 5, 2 under 50; TRAP: 4... e6 (40%, 80.0) carries all of its edge over 50');
  const steady = riskOf(STEADY, AT)!;
  assert.deepEqual([steady.worst.san, steady.spread, steady.under, steady.trap], ['c6', 1.5, 0, undefined]);
  assert.ok(clearlySafer(steady, sharp) && !clearlySafer(sharp, steady));
  // An edge carried by the most common reply is no weakness in itself: with the other common replies at 50 or more,
  // nothing is named, and nothing is safer than it.
  const carried = riskOf([{ san: 'e6', share: 0.39, v: 78 }, { san: 'Nbd7', share: 0.23, v: 52.3 }, { san: 'h6', share: 0.17, v: 51 }, { san: 'c6', share: 0.07, v: 50.6 }], AT)!;
  assert.deepEqual([carried.trap, carried.under, clearlySafer(steady, carried)], [undefined, 0, false]);
  // A main reply at 55 beside one at 48 is no trap: the reply that carries the edge is not itself the great one.
  assert.equal(riskOf([{ san: 'e6', share: 0.7, v: 55 }, { san: 'c6', share: 0.3, v: 48 }])!.trap, undefined);
  // Clearly safer: 3 points or more, and only against a worst common reply under 50.
  const r = (v: number) => riskOf([{ san: 'e6', share: 0.5, v }, { san: 'c6', share: 0.5, v: 70 }]);
  assert.ok(clearlySafer(r(52), r(49)) && !clearlySafer(r(51.9), r(49)), 'under 3 points is no difference');
  assert.ok(!clearlySafer(r(58), r(50.5)), 'no common reply under 50: nothing to be safer than');
  assert.equal(riskOf([{ san: 'e6', share: 0.04, v: 45 }]), undefined, 'no common reply: not measured');
  assert.equal(riskOf(undefined), undefined);
});

test("the choice: at depth 7 and within 3 points of Practical's pick, the clearly safer move is taken", () => {
  const rows5 = [row('Bg5', 60, SHARP), row('e3', 58.5, STEADY), row('a3', 52, [{ san: 'e6', share: 0.9, v: 52 }])];
  // Nothing turns on risk at depth 5: both go to depth 7.
  assert.deepEqual(chooseMove({ at: AT, rows5 }), { needs: { d7: ['Bg5', 'e3'], sf: ['Bg5', 'e3'] } });
  const rows7 = [row('Bg5', 61, SHARP), row('e3', 59.5, STEADY)];
  const c = chosen({ rows5, rows7, sf: sf({ Bg5: 20, e3: 15 }) });
  assert.deepEqual([c.move, c.rule, c.practical, c.flags], ['e3', 'the safer move', 'Bg5', ['CLOSE', 'RISK']]);
  assert.match(c.why, /Practical d7 Bg5 61\.0, e3 59\.5 \(1\.5 under\): an edge under 3\. Bg5: worst common reply 4\.\.\. h6 47\.0 \(17%, met by 5\. Bh4\), spread 33\.0 over 5, 2 under 50; TRAP: 4\.\.\. e6 \(40%, 80\.0\) carries all of its edge over 50\. e3: worst common reply 4\.\.\. c6 54\.5 \(10%\), spread 1\.5 over 3, 0 under 50: 7\.5 better, clearly \(3\+\), and Bg5's is under 50\. Read on Practical's depth 7 after each reply; the scores at depth follow once the lines below are grown\./);
  assert.deepEqual([c.risk?.worst, c.risk?.spread, c.risk?.under], [54.5, 1.5, 0]);
  // Depth 7 gave no replies (a report without them): no move is taken for its risk on depth 5's.
  const shallow = chosen({ rows5, rows7: rows7.map(({ replies: _r, ...x }) => x), sf: sf({ Bg5: 20, e3: 15 }) });
  assert.deepEqual([shallow.move, shallow.rule], ['Bg5', 'Practical']);
  // An engine clearly against the safer move: Practical's pick stands, and the two are his to weigh.
  const kept = chosen({ rows5, rows7, sf: sf({ Bg5: 60, e3: 15 }) });
  assert.deepEqual([kept.move, kept.rule], ['Bg5', 'Practical']);
  assert.ok(kept.flags.includes('TRAP') && kept.flags.includes('ASK') && !kept.flags.includes('RISK'), kept.flags.join(' '));
  // No replies in any report (made before they were kept): the rules as they were, and nothing said of risk.
  const bare = chosen({ rows5: rows5.map(({ replies: _r, ...x }) => x), rows7: rows7.map(({ replies: _r, ...x }) => x), sf: sf({ Bg5: 20, e3: 15 }) });
  assert.deepEqual([bare.move, bare.rule, bare.risk], ['Bg5', 'Practical', undefined]);
  // The pick has no common reply under 50: nothing to be safer than, however even the other move is.
  const fine = SHARP.map((x) => (x.v < 50 ? { ...x, v: 50.5 } : x));
  const stays = chosen({ rows5, rows7: [row('Bg5', 61, fine), row('e3', 59.5, STEADY)], sf: sf({ Bg5: 20, e3: 15 }) });
  assert.deepEqual([stays.move, stays.rule, stays.flags], ['Bg5', 'Practical', []]);
});

test('further ahead the pick is kept; a clearly safer candidate within 5 goes to depth 7 and is his to weigh', () => {
  // 4 ahead at depth 5: outside the close-call margin, but the steady move is clearly safer, so both go to depth 7.
  const rows5 = [row('Bg5', 62.5, SHARP), row('e3', 58.5, STEADY)];
  assert.deepEqual(chooseMove({ at: AT, rows5 }), { needs: { d7: ['Bg5', 'e3'], sf: ['Bg5', 'e3'] } });
  // Still 4 ahead there: Practical's pick is kept (risk aversion is "some": it decides inside 3 points), and asked.
  const c = chosen({ rows5, rows7: [row('Bg5', 63.5, SHARP), row('e3', 59.5, STEADY)], sf: sf({ Bg5: 20, e3: 15 }) });
  assert.deepEqual([c.move, c.rule, c.flags], ['Bg5', 'Practical', ['ASK', 'TRAP']]);
  assert.match(c.why, /Its edge rests on one reply: 4\.\.\. e6 \(40%, 80\.0\) carries all of its edge over 50, and 4\.\.\. h6 \(17%\) is at 47\.0\. e3 is clearly safer \(its worst common reply 54\.5 against 47\.0\), 4\.0 under it at Practical d5: his to weigh on the scores at depth and the worst-case lines \(rules\.md section 1\)\.$/);
  // 6 ahead: decided at depth 5 as before; the edge on one reply is still named.
  const far = chosen({ rows5: [row('Bg5', 64.5, SHARP), row('e3', 58.5, STEADY)] });
  assert.deepEqual([far.move, far.rule, far.flags], ['Bg5', 'Practical', ['TRAP']]);
  // A forced move is taken, and asked where a candidate near it is clearly safer.
  const forced = chosen({ rows5, forced: { move: 'Bg5', reason: 'System B: Bg5.' } });
  assert.deepEqual([forced.move, forced.rule], ['Bg5', 'forced']);
  assert.ok(forced.flags.includes('TRAP') && forced.flags.includes('ASK'));
});

test("a plan move or the siblings' move that is clearly riskier than a row near the top is not kept", () => {
  // The steady move on top, the sharp one 1.5 under: as a plan move or the siblings' move it would be kept inside 3 points.
  const rows5 = [row('e3', 60, STEADY), row('Bg5', 58.5, SHARP)];
  const rows7 = [row('e3', 61, STEADY), row('Bg5', 59.5, SHARP)];
  const engines = sf({ Bg5: 20, e3: 15 });
  const plan = chosen({ rows5, rows7, sf: engines, prefer: { move: 'Bg5', reason: 'The pin.' } });
  assert.deepEqual([plan.move, plan.rule], ['e3', 'Practical']);
  assert.match(plan.why, /Bg5 is 1\.5 under, and e3 is clearly safer \(worst common reply 54\.5 against 47\.0\)/);
  const sib = chosen({ rows5, rows7, sf: engines, sibling: { move: 'Bg5', text: '3... e6 and 3... c6 at 1. d4 d5 2. Nc3 Bf5 3. f3' } });
  assert.deepEqual([sib.move, sib.rule], ['e3', 'Practical']);
  assert.ok(sib.flags.includes('SIBLING DIFFERS'));
  // With no common reply under 50, the plan move is kept as before.
  const fine = SHARP.map((x) => (x.v < 50 ? { ...x, v: 50.5 } : x));
  const keep = chosen({ rows5, rows7: [row('e3', 61, STEADY), row('Bg5', 59.5, fine)], sf: engines, prefer: { move: 'Bg5', reason: 'The pin.' } });
  assert.deepEqual([keep.move, keep.rule], ['Bg5', 'the plan move']);
  // The plan move on top with a weakness, a clearly safer row inside 3: the plan gives way, and the call says how to keep it.
  const top = chosen({ rows5: [row('Bg5', 60, SHARP), row('e3', 58.5, STEADY)], rows7: [row('Bg5', 61, SHARP), row('e3', 59.5, STEADY)], sf: engines, prefer: { move: 'Bg5', reason: 'The pin.' } });
  assert.deepEqual([top.move, top.rule], ['e3', 'the safer move']);
  assert.match(top.why, /The plan move Bg5 gives way \(--force keeps it\)\.$/);
});

// Lines prepared below a move: after 4... a (48 straight after it) we have 5. A1, and after 5... x there 6. A2.
const node = (key: string, move: string, value: number | undefined, ply: number, replies: (ReplyValue & { child?: string })[]): [string, PreparedNode] => [key, { key, move, ...(value !== undefined ? { value } : {}), replies, ply }];
const LINES = new Map<string, PreparedNode>([
  node('R', 'Bg5', 60, 7, [{ san: 'a', share: 0.5, v: 48, child: 'A' }, { san: 'b', share: 0.3, v: 55 }, { san: 'c', share: 0.2, v: 70, child: 'C' }]),
  node('A', 'A1', 53, 9, [{ san: 'x', share: 0.6, v: 51, child: 'AX' }, { san: 'y', share: 0.4, v: 56 }]),
  node('AX', 'A2', 50.5, 11, []),
  node('C', 'C1', 68, 9, [{ san: 'p', share: 1, v: 66 }]),
]);

test('after preparation: a reply takes the score of the lines prepared below it, and the worst-case line', () => {
  const deep = prepared(LINES);
  // The last move prepared keeps Practical's own value; a move above is the mean of its replies by their shares.
  assert.equal(deep.get('AX')!.value, 50.5);
  assert.equal(deep.get('C')!.value, 68, 'no move prepared below: Practical\'s value of it, not the mean of what follows');
  assert.ok(Math.abs(deep.get('A')!.value - (0.6 * 50.5 + 0.4 * 56)) < 1e-9);
  assert.ok(Math.abs(deep.get('R')!.value - (0.5 * 52.7 + 0.3 * 55 + 0.2 * 68)) < 1e-9);
  assert.deepEqual([deep.get('R')!.positions, deep.get('A')!.positions, deep.get('AX')!.positions], [3, 1, 0]);
  // 4... a: 48 straight after it, 52.7 with our lines below counted in. Under 50 at the choice, not after preparation.
  const a = deep.get('R')!.replies.find((r) => r.san === 'a')!;
  assert.deepEqual([a.shallow, Math.round(10 * a.v) / 10, a.below], [48, 52.7, true]);
  assert.deepEqual([riskOf(LINES.get('R')!.replies)!.under, riskOf(deep.get('R')!.replies)!.under], [1, 0]);
  assert.deepEqual(deep.get('R')!.replies.find((r) => r.san === 'b'), { san: 'b', share: 0.3, v: 55, shallow: 55, below: false }, 'nothing prepared after it: the report\'s value');
  // The worst-case line: the common reply where we score lowest, level by level, as far as moves are prepared.
  const line = worstLine('R', LINES, deep);
  assert.deepEqual(line.steps.map((s) => [s.ours, s.reply, s.below]), [['Bg5', 'a', true], ['A1', 'x', true]]);
  assert.deepEqual(line.end, { ours: 'A2', ply: 10, value: 50.5 });
  assert.deepEqual([line.low!.reply, line.low!.v], ['x', 50.5]);
  assert.equal(worstLineText(line), '4. Bg5 a [50%: 52.7] 5. A1 x [60%: 50.5] 6. A2 [50.5]');
  // A line of Black's moves starts with its number; a reply nothing is prepared for ends the line and says so.
  assert.equal(worstLineText(worstLine('B', new Map([node('B', 'e5', 55, 8, [{ san: 'Nf3', share: 0.8, v: 49 }])]), prepared(new Map([node('B', 'e5', 55, 8, [{ san: 'Nf3', share: 0.8, v: 49 }])])))), '4... e5 5. Nf3 [80%: 49.0, nothing prepared below]');
  // A position that leads back into itself is read as not prepared there.
  const loop = new Map([node('L', 'm', 55, 7, [{ san: 'q', share: 1, v: 52, child: 'L' }])]);
  assert.equal(prepared(loop).get('L')!.value, 55);
});

test('a grown tree read again: UNDER 50 after preparation, a RISK choice the scores at depth do not bear out, and the call', () => {
  const settings = growSettings({ floor: 1 / 5000, width: WIDTH_DEFAULT, likelyOneIn: 20000 });
  const pick = { move: 'm', rule: 'Practical' as const, why: 'Practical d5.', numbers: '', flags: [] as string[] };
  const n = (key: string, plies: number, reach: number, move: string, rows5: Row[], replies: { san: string; share: number; to?: string }[], extra: Partial<GrowNode> = {}): GrowNode => ({
    key, path: Array.from({ length: plies }, () => 'x'), line: key, fen: '', from: [], reach, kind: 'full', rows5, chosen: { ...pick, move, flags: [] },
    replies: replies.map((r) => ({ san: r.san, key: r.to ?? `${key}-${r.san}`, share: r.share, games: 1000, reach: reach * r.share, ...(r.to ? { to: true as const } : {}) })), ...extra,
  });
  const tree = {
    v: 1, study: 'TestTest', chapter: 'ch', system: 'T', root: 'R', rootKey: 'R', rootReach: 0.01, stamp: 's', asked: 0,
    nodes: Object.fromEntries([
      // The steady move was taken as the safer one at depth 7: its worst common reply 54.5 against the pick's 47.
      n('R', 6, 0.01, 'e3', [row('e3', 58.5, STEADY), row('Bg5', 60, SHARP)], [{ san: 'Bg6', share: 0.6, to: 'G' }, { san: 'e6', share: 0.3, to: 'E' }, { san: 'c6', share: 0.1 }], { rows7: [row('e3', 59.5, STEADY), row('Bg5', 61, SHARP)] }),
      // After 4... Bg6 our 5. h4 scores 49.6 by its own report, 5... h5 at 45 after it.
      n('G', 8, 0.006, 'h4', [row('h4', 49.6, [{ san: 'h5', share: 0.6, v: 45 }, { san: 'h6', share: 0.4, v: 56.5 }])], [{ san: 'h5', share: 0.6 }, { san: 'h6', share: 0.4 }]),
      n('E', 8, 0.003, 'Nf3', [row('Nf3', 57, [{ san: 'c5', share: 1, v: 57 }])], [{ san: 'c5', share: 1 }]),
    ].map((x) => [x.key, x])),
  } as GrowTree;
  tree.nodes['R']!.chosen = { ...pick, move: 'e3', rule: 'the safer move', practical: 'Bg5', flags: ['CLOSE', 'RISK'] };
  const first = riskAfter(tree, settings);
  // 4... Bg6 was 56 straight after it at depth 7; by our move prepared there, 49.6.
  const R = tree.nodes['R']!;
  assert.equal(Math.round(10 * R.deep!.worst!.v) / 10, 49.6);
  assert.deepEqual([R.deep!.worst!.san, R.deep!.under, R.deep!.positions], ['Bg6', 1, 2]);
  assert.equal(R.deep!.line, '4. e3 Bg6 [60%: 49.6] 5. h4 h5 [60%: 45.0, nothing prepared below]');
  assert.deepEqual(R.chosen!.flags, ['CLOSE', 'RISK', 'UNDER 50', 'RISK UNPROVEN'], 'our worst at depth, 49.6, is not 3 above the 47 the pick had at the choice');
  assert.deepEqual(tree.nodes['G']!.chosen!.flags, ['UNDER 50']);
  assert.deepEqual(tree.nodes['E']!.chosen!.flags, []);
  assert.deepEqual([first.under.map((x) => x.key), first.unproven.map((x) => x.key)], [['R', 'G'], ['R']]);
  // The call keeps it.
  const call = callsOf(tree, new Map([['R', 'tree']])).find((c) => c.line === 'R')!;
  assert.equal(call.deep, 'backed-up score 52.3 over 2 position(s) of ours below; worst common reply after preparation 4... Bg6 49.6 (60%), spread 7.4, 1 under 50');
  assert.deepEqual([call.deepScore, call.deepWorst, call.worstLine], [52.3, 49.6, R.deep!.line]);
  // Read again once the line below is better prepared: the flags are set anew, not added to.
  tree.nodes['G']!.rows5 = [row('h4', 55, [{ san: 'h5', share: 0.6, v: 54 }, { san: 'h6', share: 0.4, v: 56.5 }])];
  const again = riskAfter(tree, settings);
  assert.deepEqual(R.chosen!.flags, ['CLOSE', 'RISK']);
  assert.deepEqual([again.under, again.unproven], [[], []]);
});

test("compare: the common replies under 50% and the spread over the first positions, the decision's own, and the worst-case line", () => {
  const list = [
    { reach: 0.4, risk: riskOf(SHARP, AT)! },
    { reach: 0.2, risk: riskOf([{ san: 'e6', share: 0.5, v: 49 }, { san: 'c6', share: 0.3, v: 51 }, { san: 'c5', share: 0.2, v: 58 }])! },
    { reach: 0.1 },
  ];
  const over = riskOver(list);
  assert.deepEqual([over.under, over.at, over.common, over.valued, over.of], [3, 2, 8, 2, 3]);
  assert.ok(Math.abs(over.spread.mean! - (0.4 * 33 + 0.2 * 9) / 0.6) < 1e-9);
  assert.ok(Math.abs(over.worst.mean! - (0.4 * 47 + 0.2 * 49) / 0.6) < 1e-9);
  const none = { valued: 0, of: 0 } as ReturnType<typeof riskOver>['spread'];
  const deep = prepared(LINES);
  const cell = (risk: ReturnType<typeof riskOf>, first: ReturnType<typeof riskOver>, more: Partial<SystemColumn['decisions'][number]> = {}) => ({ move: 'x', positions: 3, ...(risk ? { risk, replyPly: 7 } : {}), first: [{ n: 10, practical: none, prepared: none, games: none, risk: first }], ...more });
  const systems: SystemColumn[] = [
    { name: 'Sharp', positions: 10, decisions: [cell(riskOf(SHARP, AT), over, { atDepth: { value: deep.get('R')!.value, positions: 3, reported: 2 }, worstLine: worstLineText(worstLine('R', LINES, deep)) })] },
    { name: 'Steady', positions: 10, decisions: [cell(riskOf(STEADY, AT), riskOver([{ reach: 0.4, risk: riskOf(STEADY, AT)! }]))] },
  ];
  const table = compareTable(['1. d4 d5 2. Nc3 Bf5 3. f3 Nf6'], systems);
  assert.match(table, /\| Our move, backed-up score \(Practical through our own lines below: reads above the deep score and Practical, compare it only across systems\) \| 56\.5 over 3 position\(s\) of ours \(2 with a report\) \| - \|/);
  assert.match(table, /\| Common replies after preparation: worst, spread, under 50% \| 4\.\.\. h6 47\.0 \(17%\), 33\.0, 2 of 5; TRAP: 4\.\.\. e6 80\.0 carries all of the edge \| 4\.\.\. c6 54\.5 \(10%\), 1\.5, 0 of 3 \|/);
  assert.match(table, /\| Worst-case line \(the common reply where we score lowest, level by level\) \| 4\. Bg5 a \[50%: 52\.7\] 5\. A1 x \[60%: 50\.5\] 6\. A2 \[50\.5\] \| - \|/);
  assert.match(table, /\| First 10: common replies under 50% \| 3 of 8, after 2 of our moves \(2 of 3\) \| 0 of 3 \|/);
  assert.match(table, /\| First 10: worst common reply, spread \| 47\.7 \(2 of 3\), 25\.0 \(2 of 3\) \| 54\.5, 1\.5 \|/);
});
