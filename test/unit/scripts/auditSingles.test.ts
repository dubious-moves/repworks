// What the owner's instructions of 2026-11-29 and the comparison of two prepared batches asked of
// the audit's tools (PLAN.md §5.228), on made-up studies: the chapters' order from audit.json, the
// single-move branches, the judge as a check of a batch's result, the bar for a reply the study does
// not have (in auditReplay.test.ts), the system test under a screen row, and the review list's
// size, marks and summaries.
//
// Controls run on this file (2026-11-29), each undone after it failed the test named:
// - todoOrder ignoring the order (no rank in the sort) → "the chapters' order";
// - isSingle counting a line that ends in a "transposes to" note → "single-move branches";
// - SINGLES_FINDING set to 2 → the same test;
// - judgeCheck leaving out a hard reply under a clickable line → "the judge as a check";
// - systemTest not looking for a transposition → "the system test";
// - lintMarks back to "more than a third rounded up" → "a review list's size, marks and summaries";
// - lintSummaryLines not reading what the items at the position show → the same test;
// - summaryWords taking only lines from move 1 as placed → the same test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import type { Chapter } from '../../../src/core/study/model.ts';
import type { MoveRow } from '../../../scripts/audit/difficulty.ts';
import { judgeCheck, judgeCheckText, type JudgeRow } from '../../../scripts/audit/judge.ts';
import { ledgerRows, regionSkeleton, suggestedOrder, todoOrder } from '../../../scripts/audit/ledger.ts';
import { lintMarks, lintSize, lintSummaryLines, summaryWords } from '../../../scripts/audit/lint.ts';
import { singleBranches, singlesText } from '../../../scripts/audit/singles.ts';
import { parseAuditState, type AuditState } from '../../../scripts/audit/state.ts';
import { lineOf, nodeAtSans, sansOf, subtreeCounts } from '../../../scripts/audit/study.ts';
import { continuedAt, systemTest, systemTestText } from '../../../scripts/audit/systemtest.ts';

const pgn = (name: string, movetext: string) => `[Event "Test: ${name}"]\n[StudyName "Test"]\n[ChapterName "${name}"]\n[Orientation "white"]\n\n${movetext} *\n`;
function chapter(id: string, name: string, movetext: string): Chapter {
  const parsed = parseChapterFile(pgn(name, movetext), id);
  if (!parsed.ok) throw new Error(parsed.reason);
  assert.deepEqual(parsed.notes, [], `the test's own PGN is legal: ${name}`);
  return parsed.chapter;
}

test("the chapters' order: audit.json's order first, a later chapter only when the earlier ones have nothing to do", () => {
  // The main chapter has fewer single-move branches than the side chapter, and still comes first.
  const main = chapter('chMain01', 'Main', '1. d4 d5 2. c4 e6 (2... c6 3. Nf3) (2... Nf6 3. Nc3) 3. Nc3');
  const side = chapter('chSide01', 'Side', '1. d4 f5 (1... b6 2. e4) (1... g6 2. e4) (1... Nc6 2. d5) 2. Bg5');
  const third = chapter('chThrd01', 'Third', '1. d4 c5 (1... e5 2. dxe5) 2. d5');
  const state: AuditState = { v: 1, study: 'Study001', order: ['chMain01'], chapters: { chMain01: { depth: 2 }, chSide01: { depth: 0 }, chThrd01: { depth: 0 } }, subtrees: {}, targets: {}, exceptions: [], flags: [] };
  const { rows } = ledgerRows(state, [main, side, third]);
  assert.deepEqual(todoOrder(rows).map((r) => r.chapter), ['Side', 'Main', 'Third'], 'without an order, every chapter together, most single-move branches first');
  assert.deepEqual(todoOrder(rows, state.order).map((r) => r.chapter), ['Main', 'Side', 'Third'], 'the named chapter first, then the others in the study’s order');
  assert.deepEqual(todoOrder(rows, ['chThrd01', 'chMain01']).map((r) => r.chapter), ['Third', 'Main', 'Side']);
  // Once the main chapter's subtree is no longer to do, the next chapter's come.
  const done = ledgerRows({ ...state, subtrees: { chMain01: { '1. d4 d5': { state: 'open' } } } }, [main, side, third]).rows;
  assert.deepEqual(todoOrder(done, state.order).map((r) => r.chapter), ['Side', 'Third']);
  // Pass 2 (the structure) in this order once every chapter's pass 1 (the moves) is done (§5.231).
  const passed = { chMain01: { depth: 2, moves: { state: 'done' as const } }, chSide01: { depth: 0, moves: { state: 'done' as const } }, chThrd01: { depth: 0, moves: { state: 'done' as const } } };
  const text = suggestedOrder(rows, state.order, passed);
  assert.equal(text, [
    'By chapter in audit.json\'s order ("Main", then "Side", then "Third"): first a chapter\'s moves (pass 1, the whole chapter), then its subtrees\' structure (pass 2), most single-move branches first; a chapter only when the chapters before it have nothing left.',
    '',
    '1. Pass 2: 1. d4 d5 (3) [Main]',
    '2. Pass 2: the chapter "Side" (4) [Side]',
    '3. Pass 2: the chapter "Third" (2) [Third]',
  ].join('\n'));
  assert.equal(suggestedOrder(rows, undefined, passed), "Every chapter's moves (pass 1) first, then the subtrees' structure (pass 2), most single-move branches first.\n\n1. Pass 2: the chapter \"Side\" (4)\n2. Pass 2: 1. d4 d5 (3)\n3. Pass 2: the chapter \"Third\" (2)", 'without an order, every chapter together');
  // A count that changed is not a change of the session's own state.
  assert.equal(regionSkeleton('order', text), regionSkeleton('order', text.replace('(4) [Side]', '(5) [Side]')));
  assert.notEqual(regionSkeleton('order', text), regionSkeleton('order', suggestedOrder(rows, ['chSide01'], passed)));
  // audit.json's order is read strictly.
  const json = (order: unknown) => JSON.stringify({ ...state, order });
  assert.equal(parseAuditState(json(['chMain01'])).ok, true);
  assert.deepEqual(parseAuditState(json(['chNope001'])), { ok: false, errors: ['order names chNope001, which is not in chapters'] });
  assert.deepEqual(parseAuditState(json(['chMain01', 'chMain01'])), { ok: false, errors: ['order names a chapter twice'] });
  assert.deepEqual(parseAuditState(json('chMain01')), { ok: false, errors: ['order must be a list of chapter ids, the first audited first'] });
});

test('single-move branches: every position with two or more, three a finding, a transposition none', () => {
  const c = chapter(
    'chMain01',
    'Main',
    // After 3. Nc3: four replies, three with one move of ours (...c6 ends in a note, so it goes on elsewhere). After 3... Be7 4. Bg5: two.
    '1. d4 d5 2. c4 e6 3. Nc3 Nf6 (3... c5 4. cxd5) (3... a6 4. cxd5) (3... dxc4 4. e4) (3... c6 4. Nf3 { transposes to somewhere }) (3... Be7 4. Bg5 h6 (4... Nf6 5. e3) 5. Bh4) 4. Bg5 Be7 5. e3',
  );
  const all = singleBranches(c);
  assert.deepEqual(all.map((s) => [s.line, s.kind, s.singles.map((x) => `${x.reply} ${x.ours}`), s.replies]), [
    ['1. d4 d5 2. c4 e6 3. Nc3', 'FINDING', ['c5 cxd5', 'a6 cxd5', 'dxc4 e4'], 6],
    ['1. d4 d5 2. c4 e6 3. Nc3 Be7 4. Bg5', 'JUDGEMENT', ['h6 Bh4', 'Nf6 e3'], 2],
  ]);
  assert.equal(singlesText(all[0]!, c), 'FINDING (3 or more): 1. d4 d5 2. c4 e6 3. Nc3: 3 of its 6 replies have one move of ours and nothing drilled after it: 3... c5 4. cxd5; 3... a6 4. cxd5; 3... dxc4 4. e4');
  assert.equal(singlesText(all[1]!, c), 'JUDGEMENT (2): 1. d4 d5 2. c4 e6 3. Nc3 Be7 4. Bg5: 2 of its 2 replies have one move of ours and nothing drilled after it: 4... h6 5. Bh4; 4... Nf6 5. e3');
  // A subtree: only the positions at or below its line.
  assert.deepEqual(singleBranches(c, sansOf('1. d4 d5 2. c4 e6 3. Nc3 Be7')).map((s) => s.line), ['1. d4 d5 2. c4 e6 3. Nc3 Be7 4. Bg5']);
  assert.deepEqual(singleBranches(c, sansOf('1. d4 d5 2. c4 e6 3. Nc3 Nf6')), []);
  // The ledger counts single-move branches the same way: the note's line is none (three after 3. Nc3, two after 4. Bg5, and 4... Be7 5. e3).
  assert.equal(subtreeCounts(c, 2)[0]!.single, 6);
});

const hardest = (cls: MoveRow['cls'], expLoss: number): MoveRow => ({ path: ['x'], line: '', pFind: 0.3, expLoss, cls, ours: 50, behind: 0, natural: [] });
const jr = (line: string, o: Partial<JudgeRow>): JudgeRow => ({ path: sansOf(line), line, share: 0.2, reachAll: 1 / 3000, common: false, owner: false, single: false, stand: 'drilled', drill: false, carries: 0, practical: [], ...o });

test('the judge as a check of a batch’s result: its targets, and what the report says why', () => {
  const c = chapter('chMain01', 'Main', '1. d4 d5 2. c4 e6 3. Nc3 Nf6 (3... c5 4. cxd5) (3... a6 4. cxd5) (3... dxc4 4. e4) 4. Bg5');
  const rows = [
    jr('1. d4 d5 2. c4 e6', { verdict: 'drill: common', drill: true, common: true }),
    // In a comment: a hard reply is drilled under both readings; since 2026-11-29 a common one under a clickable line is too (the readings differ: unclear, drilled, §5.231).
    jr('1. d4 d5 2. c4 e6 3. Nc3 c5 4. cxd5 exd5', { stand: 'in a comment', verdict: 'drill: hard to find', drill: true, under: '1. d4 d5 2. c4 e6 3. Nc3 c5', hardest: hardest('hard', 6.2), comment: { at: [], line: '1. d4 d5 2. c4 e6 3. Nc3', text: '(3... c5 4. cxd5 exd5)' } }),
    jr('1. d4 d5 2. c4 e6 3. Nc3 a6 4. cxd5 exd5', { stand: 'in a comment', verdict: 'drill: common', drill: true, under: '1. d4 d5 2. c4 e6 3. Nc3 a6' }),
    jr('1. d4 d5 2. c4 e6 3. Nc3 b6', { stand: 'in a comment', verdict: 'clickable', drill: false }),
    // Not in the chapter: common is a miss, "to measure" is said.
    jr('1. d4 d5 2. c4 dxc4', { stand: 'not in the chapter', verdict: 'drill: common', drill: true, share: 0.15, reachAll: 1 / 400 }),
    jr('1. d4 d5 2. c4 Nc6', { stand: 'not in the chapter', verdict: 'to measure: drilled if hard or mid', share: 0.03, reachAll: 1 / 4000 }),
    // Drilled, and the measure makes it a clickable line: a cut it asks for; his own line is left out.
    jr('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 h6', { verdict: 'clickable' }),
    jr('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7', { verdict: 'clickable', owner: true }),
  ];
  const singles = singleBranches(c);
  const check = judgeCheck(rows, singles);
  assert.equal(check.ok, false);
  assert.deepEqual(check.inComment.map((r) => r.line), ['1. d4 d5 2. c4 e6 3. Nc3 c5 4. cxd5 exd5', '1. d4 d5 2. c4 e6 3. Nc3 a6 4. cxd5 exd5']);
  assert.deepEqual(check.notInChapter.map((r) => r.line), ['1. d4 d5 2. c4 dxc4']);
  assert.deepEqual(check.findings.map((s) => s.line), ['1. d4 d5 2. c4 e6 3. Nc3']);
  assert.deepEqual(check.toMeasure.map((r) => r.line), ['1. d4 d5 2. c4 Nc6']);
  assert.deepEqual(check.cuts.map((r) => r.line), ['1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 h6']);
  const text = judgeCheckText(check, c);
  assert.ok(text.includes('MISS  replies in a comment the judge would drill: 2 (target 0;'), text);
  assert.ok(text.includes('        1. d4 d5 2. c4 e6 3. Nc3 c5 4. cxd5 exd5 (20.0%, 1 in 3,000): drill: hard to find; hard, expected loss 6.2 on x; in the comment on 1. d4 d5 2. c4 e6 3. Nc3'), text);
  assert.ok(text.includes('MISS  positions with three or more single-move branches: 1 (target 0)'), text);
  assert.ok(text.includes('SAY   drilled replies the measure makes a clickable line: 1'), text);
  assert.ok(text.endsWith('The judge MISSED a target: drill what it names, or explain each one to the owner in the report and the list (high priority).'), text);
  const clean = judgeCheck(rows.slice(0, 1), []);
  assert.equal(clean.ok, true);
  assert.ok(judgeCheckText(clean, c).includes('ok    replies in a comment the judge would drill: 0'));
  assert.ok(judgeCheckText(clean, c).endsWith('Every target of the judge is met.'));
});

test('the system test under a screen row: the system move, the neighbouring lines, the reach against about 1 in 1,000', () => {
  // After 1. d4 d5 2. c4 the main replies are answered by 3. Nc3; the ...c6 line plays 3. Nf3.
  const c = chapter('chMain01', 'Main', '1. d4 d5 2. c4 e6 (2... c6 3. Nf3) (2... Nf6 3. Nc3) (2... dxc4 3. Nc3) 3. Nc3');
  const continued = continuedAt([c]);
  const t = systemTest(c, sansOf('1. d4 d5 2. c4 c6 3. Nf3'), ['Nc3'], continued, 1 / 500)!;
  assert.deepEqual(t.candidates, [{ san: 'Nf3', neighbours: 0 }, { san: 'Nc3', neighbours: 3 }]);
  assert.equal(t.of, 3);
  assert.equal(t.system, 'Nc3');
  assert.equal(systemTestText(t), 'system test: Nf3 (ours): 0 of 3 neighbouring line(s); Nc3: 3 of 3 neighbouring line(s); the system move is Nc3; reached 1 in 500: another move than Nc3 needs an idea card, or 3+ at Practical depth 7. OURS IS NOT THE SYSTEM MOVE: keeping it, or a change away from the system move, is of high priority in the list ("look first"), with the reason');
  assert.ok(systemTestText({ ...t, reach: 1 / 5000 }).includes('reached 1 in 5,000: under about 1 in 1,000: the system move Nc3 is played unless another move follows an idea card.'));
  assert.ok(systemTestText({ ...t, reach: undefined }).includes('its reach not known (screen --inventory inv.json)'));
  // A move that transposes into a line the study plays is the system move, whatever the neighbours say.
  const d = chapter('chMain01', 'Main', '1. d4 d5 2. Nf3 Nf6 (2... e6 3. c4 Nf6 4. Bg5) 3. c4 e6 4. Nc3 Be7 5. Bg5');
  const u = systemTest(d, sansOf('1. d4 d5 2. Nf3 e6 3. c4 Nf6 4. Bg5'), ['Nc3'], continuedAt([d]))!;
  assert.deepEqual(u.candidates, [{ san: 'Bg5', neighbours: 0 }, { san: 'Nc3', neighbours: 0, transposes: '1. d4 d5 2. Nf3 Nf6 3. c4 e6 4. Nc3' }]);
  assert.equal(u.system, 'Nc3');
  // Ours is the system move: nothing to mark.
  const v = systemTest(c, sansOf('1. d4 d5 2. c4 Nf6 3. Nc3'), ['Nf3'], continued, 1 / 500)!;
  assert.deepEqual([v.system, v.candidates.map((x) => x.neighbours)], ['Nc3', [2, 1]]);
  assert.ok(!systemTestText(v).includes('NOT THE SYSTEM MOVE'));
  // A tie in the neighbouring lines names none.
  const w = systemTest(chapter('chMain01', 'Main', '1. d4 d5 2. c4 e6 (2... c6 3. Nf3) (2... Nf6 3. Nc3) 3. Bf4'), sansOf('1. d4 d5 2. c4 e6 3. Bf4'), ['Nc3', 'Nf3'], continued)!;
  assert.equal(w.system, undefined);
  assert.ok(systemTestText(w).includes('no system move stands out (no transposition, and the neighbouring lines name none alone); its reach not known (screen --inventory inv.json): Practical decides'), systemTestText(w));
  assert.equal(lineOf(c, nodeAtSans(c, sansOf('1. d4 d5 2. c4 c6'))!.path), '1. d4 d5 2. c4 c6');
});

test("a review list's size, marks and summaries", () => {
  const item = (n: number, first = false) => ({ cid: 'chMain01', at: ['d4', `m${n}`], kind: 'comment', lead: '1. d4', part: `m${n}`, ...(first ? { first: true as const } : {}) });
  const list = (n: number, marked: number) => Array.from({ length: n }, (_, i) => item(i, i < marked));
  assert.deepEqual(lintSize(list(25, 3)), []);
  assert.match(lintSize(list(26, 3))[0]!.text, /^26 positions, over about 25: split it into lists by position, not by item/);
  // 12 of 35 is more than a third: it passed while the limit was a third rounded up.
  assert.match(lintMarks(list(35, 12))[0]!.text, /^12 of 35 positions with a change \(no question\) are of high priority, more than about a third/);
  assert.deepEqual(lintMarks(list(36, 12)), []);
  // A summary: a line that continues the position (the skill's own example) or starts at move 1 stands; one that starts elsewhere is flagged.
  const at15 = sansOf('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3 Nbd7 7. Rc1 c6 8. Bd3');
  assert.deepEqual(summaryWords('8... h6 9. Bxf6 and 8... dxc4 9. Bxc4 are clickable lines now.', at15), []);
  assert.deepEqual(summaryWords('8. Bd3 is new, as in 1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7.', at15), []);
  assert.deepEqual(summaryWords('Against 2... e6 3. Bf4 the bishop; 7. Ne5 Bf5 too.', at15).map((l) => l.text), [
    "2... e6 3. Bf4 (it branches off this position's line before its last two moves: write it from move 1)",
    "7. Ne5 Bf5 (it branches off this position's line before its last two moves: write it from move 1)",
  ]);
  assert.deepEqual(summaryWords('New comment on 3. Nc3.', at15), [], 'a move named alone is the panel’s business: the position stands above it');
  assert.deepEqual(summaryWords('7... c6 8. Bd3 Nxe4 is the line now, and 7... a6 8. a3 the other.', at15), [], 'the position’s own line, going on past it; a branch at its last two moves');
  assert.equal(summaryWords('6... Ne4 7. Bxe7 is new.', at15).length, 1, 'a branch three plies back');
  // The lines a summary names, against the chapter as it stands.
  const has = (_cid: string, sans: readonly string[]) => 'd4 d5 c4 e6 Nc3'.startsWith(sans.join(' ')) || sans.join(' ').startsWith('d4 d5 c4 e6');
  const at = { cid: 'chMain01', at: ['d4', 'd5', 'c4'], lead: '1. d4 d5', part: '2. c4' };
  assert.deepEqual(lintSummaryLines([{ ...at, kind: 'comment', summary: 'Against 1. d4 d5 2. c4 e6 3. Nc3, the knight; 2... e6 3. Nc3 is the main line, and a sentence for 2... Nc6.' }], has, sansOf), [], 'a move named alone is no line');
  const stale = lintSummaryLines([{ ...at, kind: 'comment', summary: 'Now 1. d4 d5 2. c4 c6 3. Bb5+ is a line, and 2... Nf6 3. Nc3 too.' }], has, sansOf);
  assert.deepEqual(stale.map((l) => l.kind), ['summary line', 'summary line']);
  assert.ok(stale[0]!.text.includes('names 1. d4 d5 2. c4 c6 3. Bb5+, which the chapter has nowhere'), stale[0]!.text);
  assert.ok(stale[1]!.text.includes('names 2... Nf6 3. Nc3,'), stale[1]!.text);
  // What an item at the position shows (a removal, its details) is no stale line.
  assert.deepEqual(lintSummaryLines([{ ...at, kind: 'removed', lead: '1. d4 d5 2. c4', part: '2... c6 3. Nf3', summary: 'Cut 2... c6 3. Nf3: rare.' }], has, sansOf), []);
});
