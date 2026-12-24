// The limits on rarity and width inform and decide nothing (PLAN.md §5.316; the owner, 2026-12-23): the hard bar, the mid bar
// and the width rule are numbers on the judge's rows. A reply only one of them speaks against stands as it is, a session's
// call, never a cut. What a session makes longer for a good reason needs no review, what it would make shorter goes into his
// review list first (§5.325; the owner, 2026-12-24). `limits: "decide"` keeps the rules, and the words, as they were.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chessops/chess';
import { classOf, type MoveRow } from '../../../scripts/audit/difficulty.ts';
import { growSettings, replyKind } from '../../../scripts/audit/grow.ts';
import type { Inventory, Row } from '../../../scripts/audit/inventory.ts';
import { checkCuts, judgeCheck, judgeCheckText, judgeRows, judgeRowText, judgeWord, limitsText, rejudged, shownVerdict, type JudgeRow, type Limits, type WidthRule } from '../../../scripts/audit/judge.ts';
import { parseAuditState } from '../../../scripts/audit/state.ts';
import { givenUpAt } from '../../../scripts/audit/sacrifice.ts';
import { sansOf } from '../../../scripts/audit/study.ts';
import type { Chapter } from '../../../src/core/study/model.ts';

const WIDTH: WidthRule = { narrow: 5, wide: 10, oneIn: 5000, floor: 2500 };
const AT = '1. d4 d5 2. c4';
const move = (line: string, expLoss: number): MoveRow => ({ path: sansOf(line), line, pFind: 0.5, expLoss, cls: classOf(expLoss), ours: 50, behind: 0, natural: [] });
const reply = (san: string, share: number, reachAll: number, extra = {}) => ({ san, share, games: 100, reach: reachAll, reachAll, ours: ['x'], below: 1, single: false, common: false, owner: false, comment: '', ...extra });
const row = (at: string, ...rs: ReturnType<typeof reply>[]): Row => ({ chapter: 'Main', path: sansOf(at), line: at, games: 1000, reach: 0, reachAll: 0, replies: rs, uncovered: [] }) as Row;
const words = (p: readonly string[]) => p.map((s, i) => (i % 2 ? s : `${i / 2 + 1}. ${s}`)).join(' ');
const judge = (limits: Limits | undefined, rows: Row[], moves: MoveRow[], extra: Partial<Parameters<typeof judgeRows>[0]> = {}) =>
  judgeRows({ inv: { rows, unknown: [] } as Inventory, hardest: new Map(), moves, has: () => true, next: () => undefined, lineOf: words, givesUp: (p) => givenUpAt(Chess.default(), p), width: WIDTH, ...(limits ? { limits } : {}), ...extra });
const by = (rows: JudgeRow[], san: string) => rows.find((r) => r.path.at(-1) === san)!;
const sans = (rows: readonly JudgeRow[] | undefined) => (rows ?? []).map((r) => r.path.at(-1));
const check = (rows: JudgeRow[], limits: Limits) => judgeCheck(rows, [], undefined, { limits });
const text = (rows: JudgeRow[], limits: Limits) => judgeCheckText(check(rows, limits), { id: 'x' } as unknown as Chapter);

test('a hard and a mid move under their bar: a drilled reply stays, a session\'s call; where the limits decide, a cut', () => {
  for (const [loss, cls] of [[7, 'hard'], [4, 'mid']] as const) {
    const at = (limits?: Limits) => judge(limits, [row(AT, reply('e6', 0.3, 1 / 9000))], [move(`${AT} e6 3. Nc3`, loss)]);
    const r = by(at('inform'), 'e6');
    const facts = `${cls} ${loss}.0 on Nc3, met 1 in 9,000, more rarely than the ${cls} bar of 1 in 5,000`;
    assert.deepEqual([r.verdict, r.drill, r.limit, r.belowBar], ['clickable', true, facts, undefined]);
    assert.equal(shownVerdict(r), "A SESSION'S CALL: drilled now");
    assert.ok(judgeRowText(r).includes(`A SESSION'S CALL (PLAN.md §5.316): ${facts}. It stands as it is (drilled)`), judgeRowText(r));
    assert.ok(!judgeRowText(r).includes('UNDER THE HARD BAR'));
    const c = check([r], 'inform');
    assert.deepEqual([sans(c.limitCalls), sans(checkCuts(c)), c.ok], [['e6'], [], true]);
    for (const l of ['decide', undefined] as const) assert.deepEqual([by(at(l), 'e6').drill, sans(checkCuts(check(at(l), 'decide'))), by(at(l), 'e6').limit], [false, ['e6'], undefined]);
  }
});

test('an easy reply is a cut as before: no limit speaks there, the measure does', () => {
  const rows = judge('inform', [row(AT, reply('e6', 0.03, 1 / 9000))], [move(`${AT} e6 3. Nc3`, 1)]);
  const r = by(rows, 'e6');
  assert.deepEqual([r.drill, r.limit, sans(check(rows, 'inform').cuts)], [false, undefined, ['e6']]);
});

test('a narrow reply the measure drills stays drilled, with what is below it; not drilled it is no miss, but a call', () => {
  const lines = [row(AT, reply('e6', 0.03, 1 / 3000)), row(`${AT} e6 3. Nc3`, reply('Nf6', 0.6, 1 / 4900))];
  const moves = [move(`${AT} e6 3. Nc3`, 7), move(`${AT} e6 3. Nc3 Nf6 4. Bg5`, 8)];
  const rows = judge('inform', lines, moves);
  assert.deepEqual([by(rows, 'e6').drill, by(rows, 'Nf6').drill, by(rows, 'Nf6').limit], [true, true, undefined]);
  assert.equal(by(rows, 'e6').limit, 'narrow, 3.0% at its position (the width rule); alone: drill: hard to find');
  assert.deepEqual([sans(check(rows, 'inform').limitCalls), sans(checkCuts(check(rows, 'inform')))], [['e6'], []]);
  const was = judge('decide', lines, moves);
  assert.deepEqual([by(was, 'e6').drill, by(was, 'Nf6').drill, sans(check(was, 'decide').narrow)], [false, false, ['e6']]);
  // In a comment: neither asked for nor lost, with the reply below it.
  const c = judge('inform', [], moves, { comments: lines });
  assert.deepEqual([by(c, 'e6').drill, by(c, 'Nf6').drill], [false, false]);
  assert.ok(by(c, 'Nf6').limit!.startsWith(`below ${AT} e6, which only a limit leaves out`), by(c, 'Nf6').limit);
  assert.deepEqual([sans(check(c, 'inform').limitOut), check(c, 'inform').inComment], [['e6', 'Nf6'], []]);
  assert.equal(judgeWord(c, { index: 0, start: sansOf(AT), path: sansOf(`${AT} e6 3. Nc3`) } as unknown as Parameters<typeof judgeWord>[1]), "clickable (a session's call: only a limit leaves it out)");
  // The floor is still said, and such a reply is judged as any other.
  const f = by(judge('inform', [row(AT, reply('e6', 0.03, 1 / 2400))], moves), 'e6');
  assert.ok(f.floor?.includes('the floor of 1 in 2,500'));
  assert.equal(f.limit, undefined);
});

test('what the judge would drill beyond that is no miss, and drilled without asking him where the reason is good; where the limits decide, a miss', () => {
  const at = (limits: Limits) => judge(limits, [], [move(`${AT} e6 3. Nc3`, 7)], { comments: [row(AT, reply('e6', 0.3, 1 / 3000))] });
  const c = check(at('inform'), 'inform');
  assert.deepEqual([sans(c.inComment), c.ok], [['e6'], true]);
  const t = text(at('inform'), 'inform');
  assert.ok(t.includes('SAY   replies in a comment the judge would drill: 1: drill one without asking him where the reason is good'), t);
  assert.ok(t.includes('that the judge asks for it is no reason by itself (the owner, 2026-12-24; PLAN.md §5.325)'), t);
  assert.ok(t.includes("1 reply the judge would add to what is drilled: a session's to drill, each with a good reason of its own"), t);
  assert.ok(!t.includes('never drilled without his word') && !t.includes('would cut'), t);
  assert.ok(!t.includes('MISS') && !t.includes('the width rule makes a clickable line') && !t.includes('the rules of 2026-12-01'), t);
  assert.equal(check(at('decide'), 'decide').ok, false);
  assert.ok(text(at('decide'), 'decide').includes('MISS  replies in a comment the judge would drill: 1 (target 0'));
});

test('a drilled reply only a limit speaks against holds the line up to it', () => {
  // 2... e6 is easy and would be a line; 3... Nf6 below it is hard, met more rarely than the bar.
  const lines = [row(AT, reply('e6', 0.3, 1 / 4000)), row(`${AT} e6 3. Nc3`, reply('Nf6', 0.1, 1 / 40000), reply('Be7', 0.5, 1 / 8000))];
  const moves = [move(`${AT} e6 3. Nc3`, 1), move(`${AT} e6 3. Nc3 Be7 4. Nf3`, 1), move(`${AT} e6 3. Nc3 Nf6 4. Bg5`, 1), move(`${AT} e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3`, 7)];
  const rows = judge('inform', lines, moves);
  assert.deepEqual([by(rows, 'Nf6').drill, by(rows, 'e6').drill, by(rows, 'Be7').drill], [true, true, false]);
  assert.ok(by(rows, 'e6').holds?.[0]?.includes("a session's call, drilled now"), JSON.stringify(by(rows, 'e6').holds));
  assert.deepEqual(sans(checkCuts(check(rows, 'inform'))), ['Be7']);
});

test('a reach that is not known is no cut either: a reply past the local index', () => {
  const rows = judge('inform', [row(AT, reply('e6', 0.3, Number.NaN))], [move(`${AT} e6 3. Nc3`, 7)]);
  assert.deepEqual([by(rows, 'e6').drill, by(rows, 'e6').limit], [true, 'hard 7.0 on Nc3, met at a reach not known, so not counted at the hard bar of 1 in 5,000']);
  assert.deepEqual(sans(checkCuts(check(rows, 'inform'))), []);
});

test('unclear with an easy answer is still a cut asked for: another decision of his, no limit', () => {
  const rows = judge('inform', [row(AT, reply('e6', 0.3, 1 / 3000))], [move(`${AT} e6 3. Nc3`, 2.5)]);
  assert.ok(by(rows, 'e6').easyUnclear?.length);
  assert.deepEqual([sans(check(rows, 'inform').bars), by(rows, 'e6').limit], [['e6'], undefined]);
  assert.ok(text(rows, 'inform').includes('SAY   drilled replies unclear with an easy answer: 1'));
});

test('shorter goes into his review list first: each cut the check asks for, and a line a session would end (§5.325)', () => {
  // 2... e6 easy (the measure's cut), 2... c6 unclear with an easy answer, 2... Nf6 hard under the bar (a call, no cut).
  const rows = (limits: Limits) => judge(limits, [row(AT, reply('e6', 0.03, 1 / 9000), reply('c6', 0.3, 1 / 3000), reply('Nf6', 0.3, 1 / 9000))], [move(`${AT} e6 3. Nc3`, 1), move(`${AT} c6 3. Nc3`, 2.5), move(`${AT} Nf6 3. Nc3`, 7)]);
  const t = text(rows('inform'), 'inform');
  const line = (name: string) => t.split('\n').find((l) => l.includes(name)) ?? '';
  for (const name of ['drilled replies the measure makes a clickable line: 1', 'drilled replies unclear with an easy answer: 1']) {
    assert.ok(line(name).includes('it goes into his review list first and is made after his answer, or the reason it stays is said in the report'), t);
  }
  assert.ok(line('drilled replies only a limit on rarity or width speaks against: 1').includes('one it would end sooner goes into his review list first'), t);
  assert.ok(t.includes('2 drilled replies the judge would cut: for his review list, or kept with the reason said'), t);
  assert.ok(judgeRowText(by(rows('inform'), 'Nf6')).includes('ending it here goes into his review list first'));
  // Where the limits decide, the practice and the words of before.
  const was = text(rows('decide'), 'decide');
  assert.ok(was.includes('drilled replies the measure makes a clickable line: 1: a cut it asks for, made or the reason said in the report (his'), was);
  assert.ok(!was.includes('5.325'), was);
});

test('his own lines: a deeper line can be a question, his undiscussed moves change only after his answer (§5.325)', () => {
  const lines = [row(AT, reply('e6', 0.3, 1 / 9000, { owner: true })), row(`${AT} e6 3. Nc3`, reply('Nf6', 0.9, 1 / 9900, { owner: true }))];
  const moves = [move(`${AT} e6 3. Nc3`, 1), move(`${AT} e6 3. Nc3 Nf6 4. Bg5`, 1)];
  assert.ok(text(judge('inform', lines, moves), 'inform').includes('kept drilled, never cut without his answer'));
  assert.ok(text(judge('decide', lines, moves), 'decide').includes('kept drilled, never cut (the owner, 2026-12-01'));
  const open = (limits: Limits) => text(judge(limits, lines, moves, { discussed: () => undefined }), limits);
  assert.ok(open('inform').includes('each change goes into his review list first, of high priority, and is made after his answer'), open('inform'));
  assert.ok(open('decide').includes("each change made like a session's and put in his review list"), open('decide'));
});

test('what is kept anyway stays as it was: his deeper line and what he named are no calls', () => {
  const his = [row(AT, reply('e6', 0.3, 1 / 9000, { owner: true })), row(`${AT} e6 3. Nc3`, reply('Nf6', 0.9, 1 / 9900, { owner: true }))];
  const moves = [move(`${AT} e6 3. Nc3`, 7), move(`${AT} e6 3. Nc3 Nf6 4. Bg5`, 1)];
  const c = check(judge('inform', his, moves), 'inform');
  assert.deepEqual([sans(c.hisDeep), sans(c.limitCalls), sans(checkCuts(c))], [['e6'], [], []]);
  const named = judge('inform', [row(AT, reply('e6', 0.03, 1 / 3000))], [move(`${AT} e6 3. Nc3`, 7)], { width: { ...WIDTH, keep: [`${AT} e6`] } });
  assert.deepEqual([by(named, 'e6').drill, by(named, 'e6').limit, by(named, 'e6').named !== undefined], [true, undefined, true]);
});

test('grow: a narrow reply is grown like any other where the limits inform, shown alone where they decide', () => {
  const s = growSettings({ floor: 1 / 5000, width: { narrow: 5, wide: 10, oneIn: 5000 } });
  assert.deepEqual((['inform', 'decide'] as const).map((limits) => replyKind(0.03, 1 / 4000, { ...s, limits })), ['full', 'shown']);
  assert.equal(replyKind(0.03, 1 / 4000, s), 'shown', 'a tree grown before has no word on it');
  assert.deepEqual([0.03, 0.2].map((share) => replyKind(share, 1 / 6000, { ...s, limits: 'inform' })), [undefined, 'shown'], 'the floor of the search stands');
});

test('a closed subtree judged again: a call is not the judge\'s wish, and is counted', () => {
  const before = judge('inform', [row(AT, reply('e6', 0.3, 1 / 9000), reply('c6', 0.3, 1 / 3000))], [move(`${AT} e6 3. Nc3`, 7), move(`${AT} c6 3. Nc3`, 7)]);
  const r = rejudged({ before, now: [], drilledNow: () => false, lineOf: words });
  assert.deepEqual([r.drills, r.calls, r.missing.map((m) => m.row.path.at(-1))], [1, 1, ['c6']]);
});

test('the head says it; audit.json\'s "limits" is read strictly', () => {
  const rows = judge('inform', [row(AT, reply('e6', 0.3, 1 / 9000))], [move(`${AT} e6 3. Nc3`, 7)]);
  assert.ok(limitsText(rows, WIDTH, 'the default').includes('Only such a limit speaks against 1 reply drilled now, which stays (never a cut), and leaves out 0 not drilled now'), limitsText(rows, WIDTH, 'x'));
  assert.ok(limitsText(rows, WIDTH, 'the default').endsWith('Longer needs no review where the reason is good, shorter goes into his review list first (the owner, 2026-12-24; PLAN.md §5.325).'));
  const state = (limits: unknown) => parseAuditState(JSON.stringify({ v: 1, study: 'x', name: 'x', subtrees: [], exceptions: [], flags: [], ...(limits === undefined ? {} : { limits }) }));
  const bad = state('maybe');
  assert.ok(!bad.ok && JSON.stringify(bad).includes('limits must be'), JSON.stringify(bad));
  for (const l of [undefined, 'inform', 'decide']) assert.ok(!JSON.stringify(state(l)).includes('limits must be'));
});
