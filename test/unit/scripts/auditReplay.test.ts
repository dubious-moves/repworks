// What the replay of batch 3 found wrong in the audit's tools, fixed (PLAN.md §5.221), on made-up
// studies: the screen's NEAR and what a flag needs first, the judge's two readings with the replies
// the study doesn't have, the first move to test and Practical's gap, a move named without its
// line, a check of lines that says when it was cut off, a chapter put back, a ledger that is
// behind and not stale, a session's commit known by its author, and a closed subtree judged again.
//
// Controls run on this file (2026-11-28), each undone after it failed the test named:
// - screenMark's NEAR limit set to 30 → "the screen";
// - judgeRows leaving out the replies the study doesn't have → "the judge";
// - the topmost clickable above a row not looked for (no `under`) → "the judge";
// - lintWords allowing a single move anywhere → "a move named without its line";
// - sentenceEnds ending no sentence at a move's number → the same test;
// - linesStand calling a stopped run complete → "a check of lines";
// - the file of `lines --out` written only at the end → "the commands: lines" (no file to find when the run is killed);
// - regionSkeleton keeping a table's every cell → "a ledger behind";
// - isSessionCommit not reading the author → "a session's commit";
// - continuesIn answering by the chapter's own line only → "a closed subtree judged again";
// - rejudgeSubtree judging the subtree in today's chapter only (no subtree put back) → the same test;
// - put-chapter not asking for the lock → "the commands: put-chapter";
// - deckStand counting an open question's warning as a miss → "the deck check".
import { after, before, test } from 'node:test';
import { HARD_REACH_BEFORE as BAR_BEFORE, setHardBar as setBar } from '../../../scripts/audit/difficulty.ts';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import type { CompactExplorer } from '../../../src/core/explorer/providers.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { chapterFileText } from '../../../src/core/pgn/write.ts';
import type { Chapter } from '../../../src/core/study/model.ts';
import { classOf, ratedText, type Measure, type MoveRow } from '../../../scripts/audit/difficulty.ts';
import { inventory, inventoryText } from '../../../scripts/audit/inventory.ts';
import { flagAdvice, guideVerdict, judgeRows, judgeRowText, movesAhead, practicalGap, rejudged, rejudgedText, screenMark } from '../../../scripts/audit/judge.ts';
import { regionSkeleton, regionStand, regionTexts } from '../../../scripts/audit/ledger.ts';
import { linesStand, lintWords } from '../../../scripts/audit/lint.ts';
import { behind, isSessionCommit } from '../../../scripts/audit/ops.ts';
import { continuesIn, rejudgeSubtree, withSubtree } from '../../../scripts/audit/rejudge.ts';
import { deckStand, parseAuditState, type AuditState } from '../../../scripts/audit/state.ts';
import { lineOf, nodeAtSans, sansOf } from '../../../scripts/audit/study.ts';
import { repliesText, type PositionResult } from '../../../scripts/practical-lib.ts';

// These fixtures were made at the hard bar of 1 in 20,000 (before PLAN.md §5.240): what they test is not the bar, so they run at it.
before(() => setBar(BAR_BEFORE));
after(() => setBar());

const pgn = (name: string, movetext: string, orientation = 'white') => `[Event "Test: ${name}"]\n[StudyName "Test"]\n[ChapterName "${name}"]\n[Orientation "${orientation}"]\n\n${movetext} *\n`;
function chapter(id: string, name: string, movetext: string): Chapter {
  const parsed = parseChapterFile(pgn(name, movetext), id);
  if (!parsed.ok) throw new Error(parsed.reason);
  assert.deepEqual(parsed.notes, [], `the test's own PGN is legal: ${name}`);
  return parsed.chapter;
}
const fenAfter = (line: string) => {
  const pos = Chess.default();
  for (const san of sansOf(line)) pos.play(parseSan(pos, san)!);
  return makeFen(pos.toSetup());
};
/** The games at a position, from a table of line → [total, { san: games }]. */
function gamesOf(table: Record<string, [number, Record<string, number>]>): (fen: string) => CompactExplorer | undefined {
  const byFen = new Map(Object.entries(table).map(([line, v]) => [fenAfter(line), v]));
  return (fen) => {
    const hit = byFen.get(fen);
    if (!hit) return undefined;
    return { total: hit[0], white: hit[0], draws: 0, black: 0, moves: Object.entries(hit[1]).map(([san, n]) => ({ uci: '', san, white: n, draws: 0, black: 0, games: n })) };
  };
}
const row = (line: string, expLoss: number, pFind = 0.5): MoveRow => ({ path: sansOf(line), line, pFind, expLoss, cls: classOf(expLoss), ours: 50, behind: 0, natural: [] });

// ---- The screen ----

test('the screen: FLAG from 0.50 behind, NEAR from 0.25, the moves ahead of ours, and what a flag needs first', () => {
  assert.deepEqual([0, 24, 25, 29, 49, 50, 161].map(screenMark), ['', '', 'NEAR', 'NEAR', 'NEAR', 'FLAG', 'FLAG']);
  // The replay's 6. Nb5: -0.07 against Bd3 +0.22, Bb5 +0.20, a3 +0.08. Both bishop moves go to Practical, and Bb5 was the move.
  assert.deepEqual(movesAhead(-7, [{ san: 'Bd3', cp: 22 }, { san: 'Bb5', cp: 20 }, { san: 'a3', cp: 8 }]), ['Bd3', 'Bb5']);
  assert.deepEqual(movesAhead(30, [{ san: 'e4', cp: 40 }]), []);
  // The replay's 10. Qb3 +3.22 against 10. Nxa8 +1.61: a million nodes, and 0.32 apart at depth 26.
  assert.ok(flagAdvice(161, 322).startsWith('both moves win'), flagAdvice(161, 322));
  assert.ok(flagAdvice(-20, 160).startsWith('the evaluation is beyond 1.5'));
  assert.ok(flagAdvice(-260, -180).startsWith('the evaluation is beyond 1.5'), 'losing either way is beyond it too');
  assert.equal(flagAdvice(10, 70), '');
});

// ---- The judge ----

const JUDGE = '1. d4 d5 2. c4 e6 (2... c6 3. Nf3 Nf6 4. Nc3) 3. Nc3 Nf6 (3... c5 4. cxd5) 4. Bg5 Be7 5. e3';
const JUDGE_GAMES: Record<string, [number, Record<string, number>]> = {
  '1. d4': [100000, { d5: 1000 }],
  // ...e6 half the games; ...c6 8%, under the guide's 10%; ...dxc4 15%, which the study has nowhere; ...Nc6 3%.
  '1. d4 d5 2. c4': [1000, { e6: 500, c6: 80, dxc4: 150, Nc6: 30 }],
  '1. d4 d5 2. c4 c6 3. Nf3': [80, { Nf6: 72, e6: 8 }],
  '1. d4 d5 2. c4 e6 3. Nc3': [500, { Nf6: 250, c5: 6, Be7: 100 }],
  '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5': [250, { Be7: 200, Nbd7: 2 }],
};

test('the judge: both readings of the guide, a reply the study does not have, the first move to test, Practical’s gap', () => {
  const c = chapter('chMain01', 'Main', JUDGE);
  const inv = inventory([c], c, sansOf('1. d4 d5'), gamesOf(JUDGE_GAMES));
  assert.deepEqual(inv.unknown, []);
  const hardest = new Map([row('1. d4 d5 2. c4 e6 3. Nc3', 1.6, 0.61), row('1. d4 d5 2. c4 c6 3. Nf3', 1), row('1. d4 d5 2. c4 c6 3. Nf3 Nf6 4. Nc3', 1), row('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5', 4), row('1. d4 d5 2. c4 e6 3. Nc3 c5 4. cxd5', 6), row('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3', 0.5)].map((r) => [r.path.slice(0, -1).join(' '), r]));
  const rows = judgeRows({
    inv,
    hardest,
    has: (path) => nodeAtSans(c, path) !== undefined,
    next: (path) => nodeAtSans(c, path)?.node.children[0]?.san,
    lineOf: (path) => lineOf(c, path),
    screen: [
      { line: '1. d4 d5 2. c4 c6 3. Nf3', behind: 0.29, top: ['e3 +0.30', 'Nc3 +0.28', 'Nf3 +0.01'], ahead: ['e3', 'Nc3'] },
      { line: '1. d4 d5 2. c4 e6 3. Nc3', behind: 0.31, top: ['Nf3 +0.4'], ahead: ['Nf3'] },
      { line: '1. d4 d5 2. c4 e6 3. Nc3 c5 4. cxd5', behind: 0.1, top: ['e3 +0.4'] },
    ],
    practical: [
      { line: '1.d4 d5 2.c4 e6', candidates: [{ san: 'Nc3', state: 'value', value: 83.4 }, { san: 'Nf3', state: 'value', value: 71.4 }, { san: 'a3', state: 'no games' }] },
      { line: '1. d4 d5 2. c4 e6 3. Nc3 Nf6', candidates: [{ san: 'Bg5', value: 57.4 }, { san: 'Nf3', value: 62.3 }] },
    ],
  });
  const by = (line: string) => rows.find((r) => r.line === line)!;
  // By the letter each reply is judged alone.
  assert.deepEqual(rows.filter((r) => r.stand === 'drilled').map((r) => [r.line, r.verdict]), [
    ['1. d4 d5 2. c4 e6', 'drill: common'],
    ['1. d4 d5 2. c4 c6', 'clickable'],
    ['1. d4 d5 2. c4 e6 3. Nc3 Nf6', 'drill: common'],
    ['1. d4 d5 2. c4 e6 3. Nc3 c5', 'drill: hard to find'],
    ['1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7', 'drill: common'],
    ['1. d4 d5 2. c4 c6 3. Nf3 Nf6', 'drill: common'],
  ]);
  // ...c6 is 8% at a common position: within 2 points of the guide's 10%, so unclear (PLAN.md §5.231); its answer is easy, so a
  // clickable line (§5.240), and the common reply under it rides in that line top down (the owner, 2026-11-30; §5.242).
  // Until §5.242 the readings differed, and both were drilled.
  assert.equal(by('1. d4 d5 2. c4 c6').drill, false);
  assert.deepEqual(by('1. d4 d5 2. c4 c6').easyUnclear, ["played 8.0%, within 2 points of the guide's 10%, reached 1 in 1,250"]);
  assert.equal(by('1. d4 d5 2. c4 c6').unclear, undefined);
  assert.equal(by('1. d4 d5 2. c4 c6 3. Nf3 Nf6').under, '1. d4 d5 2. c4 c6');
  assert.equal(by('1. d4 d5 2. c4 c6 3. Nf3 Nf6').drill, false);
  assert.ok(judgeRowText(by('1. d4 d5 2. c4 c6 3. Nf3 Nf6')).includes('RIDES IN THE LINE AT 1. d4 d5 2. c4 c6 (top down, the owner, 2026-11-30): part of that clickable line, not judged alone. Alone: drill: common'), judgeRowText(by('1. d4 d5 2. c4 c6 3. Nf3 Nf6')));
  assert.ok(judgeRowText(by('1. d4 d5 2. c4 c6 3. Nf3 Nf6')).includes('| clickable: rides in the line above (top down)'));
  assert.equal(by('1. d4 d5 2. c4 e6 3. Nc3 Nf6').under, undefined, 'nothing above it is a clickable line');
  // Replies reached 1 in 20,000 or more at a drilled position that the study has nowhere, whatever their share (§5.228): the guide alone.
  // ...Nc6 is 3% at its position and reached often: under the old bar of 10% it was never listed.
  assert.deepEqual(rows.filter((r) => r.stand === 'not in the chapter').map((r) => [r.line, Math.round(100 * r.share), r.verdict, r.drill]), [
    ['1. d4 d5 2. c4 dxc4', 15, 'drill: common', true],
    ['1. d4 d5 2. c4 Nc6', 3, 'to measure: drilled if hard or mid', false],
    ['1. d4 d5 2. c4 e6 3. Nc3 Be7', 20, 'drill: common', true],
    ['1. d4 d5 2. c4 c6 3. Nf3 e6', 10, 'to measure: drilled if hard', false],
  ]);
  assert.ok(judgeRowText(by('1. d4 d5 2. c4 dxc4')).includes('NOT IN THE CHAPTER (15.0% at its position): before it is added anywhere, audit.ts difficulty --moves "1. d4 d5 2. c4 dxc4 <our move>"'));
  assert.deepEqual([guideVerdict(1 / 1999, 0.1), guideVerdict(1 / 1999, 0.09), guideVerdict(1 / 5001, 0.5), guideVerdict(1 / 20001, 0.5)], ['drill: common', 'to measure: drilled if hard or mid', 'to measure: drilled if hard', 'clickable']);
  // ...c6 is about to become a clickable line (§5.242: until then it was drilled to carry the reply below): its first move,
  // behind at the screen, is tested first. A drilled reply's first move is the screen's own business (pass 1).
  assert.deepEqual(by('1. d4 d5 2. c4 c6').test, { ours: 'Nf3', behind: 0.29, against: ['e3', 'Nc3'] });
  assert.equal(by('1. d4 d5 2. c4 e6').test, undefined);
  // Practical on our first move after the reply: the gap to the best other candidate that has a value.
  assert.deepEqual(by('1. d4 d5 2. c4 e6').practical.map((g) => [g.ours, g.other, Math.round(10 * g.gap) / 10]), [['Nc3', 'Nf3', 12]]);
  assert.ok(judgeRowText(by('1. d4 d5 2. c4 e6')).includes('Practical: Nc3 83.4 against Nf3 71.4 (+12.0) at 1. d4 d5 2. c4 e6 | A JUDGEMENT whatever the class'), judgeRowText(by('1. d4 d5 2. c4 e6')));
  assert.ok(judgeRowText(by('1. d4 d5 2. c4 e6 3. Nc3 Nf6')).includes('Practical: Bg5 57.4 against Nf3 62.3 (-4.9)'));
  assert.ok(!judgeRowText(by('1. d4 d5 2. c4 e6 3. Nc3 Nf6')).includes('JUDGEMENT'));
  assert.equal(practicalGap({ line: 'x', candidates: [{ san: 'Nc3', value: 60 }] }, 'Nc3', 'x'), undefined, 'one candidate is no comparison');
});

test('a second opinion carries no class, and the inventory says what it counts', () => {
  const r = { pFind: 0.48, expLoss: 7.8, cls: classOf(7.8), ours: 60, behind: 0, natural: [{ san: 'Nxg6', p: 0.41, loss: 9 }] };
  assert.ok(ratedText(r).startsWith('hard | pFind  48% | expLoss   7.8'));
  assert.ok(ratedText(r, false).startsWith('2nd  | pFind  48% | expLoss   7.8'), ratedText(r, false));
  assert.ok(!/hard|mid|easy/.test(ratedText(r, false)));
  // Two orders of the subtree to one position: two replies by line, one position.
  const c = chapter('chMain01', 'Main', '1. d4 d5 2. c4 e6 (2... Nf6 3. Nc3 e6 { transposes to 1. d4 d5 2. c4 e6 3. Nc3 Nf6 }) 3. Nc3 Nf6 4. Bg5');
  const inv = inventory([c], c, sansOf('1. d4 d5'), gamesOf({ '1. d4': [10, { d5: 5 }], '1. d4 d5 2. c4': [10, { e6: 5, Nf6: 5 }], '1. d4 d5 2. c4 e6 3. Nc3': [10, { Nf6: 5 }], '1. d4 d5 2. c4 Nf6 3. Nc3': [10, { e6: 5 }] }));
  assert.equal(inv.rows.reduce((n, x) => n + x.replies.length, 0), 4);
  assert.equal(inv.distinct, 3);
  assert.ok(inventoryText(inv).endsWith('positions 3, replies 4, single-move 1 (by line: 1 of the replies lead to a position another line of the subtree also reaches, so 3 different positions after a reply)'), inventoryText(inv));
});

test("Practical's replies: every block carries its position's full line", () => {
  const p = { label: 'a', line: '1.Nc3 d5 2.d4', fen: '', settings: '', key: '', autoRows: false, requests: { explorer: 0, chessdb: 0, explorer429: 0, chessdb429: 0 }, seconds: 0, at: '', candidates: [{ san: 'Bf4', state: 'value' as const, value: 54, games: 9, share: 1, replies: [{ san: 'Nf6', share: 0.5, v: 55, move: 'e3', pick: 'kept' as const }] }] } as unknown as PositionResult;
  assert.ok(repliesText([p]).startsWith('a: 1.Nc3 d5 2.d4  Bf4\n'), repliesText([p]));
});

// ---- Words to the owner ----

test('a move named without its line is flagged, unless its full line stands before it in the same sentence', () => {
  const kinds = (text: string) => lintWords(text).map((l) => `${l.kind}: ${l.text}`);
  // The second reader's finding 9: "Several notes name single moves (9... Kd7) without the full line."
  assert.deepEqual(kinds('9... Kd7 is a clickable line now. 10. Qb3 is found by 3% of 2000 players.'), ['a move without its line: 9... Kd7', 'a move without its line: 10. Qb3']);
  assert.deepEqual(kinds('In 1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 e6 5. Nf3 Nc6, 6. Bb5 scores 62.3 and 6. Nb5 57.4.'), []);
  // Before its line, or in the next sentence, it is not placed.
  assert.deepEqual(kinds('Move changed from 10. e4 to 10. h4, as in 1. Nc3 d5 2. d4 Nf6 (10. h4 again).'), ['a move without its line: 10. e4', 'a move without its line: 10. h4']);
  assert.deepEqual(kinds('The line 1. Nc3 d5 2. d4 ends here. 9. Bd3 stays: found by 2%.'), ['a move without its line: 9. Bd3']);
  assert.deepEqual(kinds('Reached 1 in 1,562 games. 10. h4 is found by 19%.'), ['a move without its line: 10. h4'], 'a sentence may start with a move’s number');
  // No number, no line: words. And numbers that are no moves.
  assert.deepEqual(kinds('Against ...Bg6, g4 as well; depth 5. Then 62.3 against 57.4, on 2026-11-28. 1. Nc3 is the first move.'), []);
  assert.deepEqual(kinds('Black replies 5...Nbd7 here, or 5... c5.'), ['a move without its line: 5...Nbd7', 'a move without its line: 5... c5']);
});

test('a check of lines says how far it came: a stopped run is NOT COMPLETE', () => {
  assert.equal(linesStand(57, 57, true, ' new or changed since abc1234'), '57 of 57 comment(s) new or changed since abc1234 checked.');
  assert.ok(linesStand(26, 57, false).startsWith('NOT COMPLETE: 26 of 57 comment(s) checked so far.'));
  assert.ok(linesStand(26, 57, true).startsWith('NOT COMPLETE'), 'complete is said of the whole only');
  assert.ok(!linesStand(0, 0, true).includes('NOT COMPLETE'));
});

// ---- The ledger ----

test('a ledger behind what others wrote since is not stale: the numbers that follow them are left out of the comparison', () => {
  const explored = (stands: string) => `| Name | What | Started | Last position explored | Stands | ChessDB changed / ours behind | Report |\n|---|---|---|---|---|---|---|\n| c5 | 1. Nc3 d5 2. d4 Nf6 3. Bf4 c5 | 2026-11-28 11:17 (session_x) | ${stands} |`;
  const started = explored('none | started 2026-11-28 11:17 UTC, no report yet |  |  ');
  const reported = explored('2026-11-28 14:02 | finished: 155 explored, 0 left | 3 / 1 | `cdbexplore/c5.md`');
  assert.equal(regionStand('explored', started, reported), 'behind', 'the exploring session pushed its report');
  assert.equal(regionStand('explored', started, started), 'current');
  assert.equal(regionStand('explored', started, `${reported}\n| rare | the chapter "Rare" | 2026-11-29 08:00 |  |  |  |  |`), 'stale', 'an exploration the session started is its own to write');
  const subtrees = (counts: string, status: string) => `| Subtree | Positions / replies / single-move | Status |\n|---|---|---|\n| 1. d4 d5 2. c4 e6 | ${counts} | ${status} |`;
  assert.equal(regionStand('subtrees chMain01', subtrees('2 / 2 / 1', '**Not audited.**'), subtrees('3 / 4 / 1', '**Not audited.**')), 'behind', 'the owner edited the chapter');
  assert.equal(regionStand('subtrees chMain01', subtrees('2 / 2 / 1', '**Not audited.**'), subtrees('2 / 2 / 1', '**Audited, review open, batch 6.**')), 'stale');
  assert.equal(regionStand('order', '1. 1. d4 d5 2. c4 c6 (3)\n2. the chapter "Rare" (1)', '1. the chapter "Rare" (4)\n2. 1. d4 d5 2. c4 c6 (3)'), 'behind');
  assert.equal(regionStand('order', '1. 1. d4 d5 2. c4 c6 (3)', 'Nothing is left to audit.'), 'stale');
  const lists = (n: string, extra = '') => `| List | Positions | OK |\n|---|---|---|\n| batch-6 (Batch 6) | 25 | ${n} |${extra}\n\n3 position(s) still open in the app; 3 item(s) not answered.`;
  assert.equal(regionStand('lists', lists('0'), lists('22')), 'behind', 'he answered');
  assert.equal(regionStand('lists', lists('0'), lists('0', '\n| batch-7 (Batch 7) | 20 | 0 |')), 'stale');
  assert.equal(regionStand('base', 'The session\'s last commit is **114ab23** ("a"). The study has 1003 positions.', 'The session\'s last commit is **114ab23** ("a"). The study has 1010 positions.'), 'behind');
  assert.equal(regionStand('base', 'is **114ab23**', 'is **c65e852**'), 'stale');
  assert.equal(regionStand('flags', 'a', 'b'), 'stale', 'the flags are the session’s own');
  assert.equal(regionSkeleton('lists', lists('5')), 'batch-6 (Batch 6)');
  assert.deepEqual([...regionTexts('x\n<!-- audit:order -->\n1. a (2)\n<!-- /audit:order -->\ny\n<!-- audit:subtrees chMain01 -->\nt\n<!-- /audit:subtrees chMain01 -->\n')], [['order', '1. a (2)'], ['subtrees chMain01', 't']]);
});

test("a session's commit is known by its author too, whatever its subject", () => {
  // The replay's own commit of the applied chapter in a scratch copy, named otherwise: read as the owner's, and the refusal never came.
  assert.equal(isSessionCommit({ subject: 'replay: mine', body: '', author: 'Claude' }), true);
  assert.equal(isSessionCommit({ subject: 'desktop: 1 study file', body: '', author: 'someone' }), false);
  assert.equal(isSessionCommit({ subject: 'desktop: 1 study file', body: '' }), false);
  const commits = [
    { hash: 'c2', subject: 'replay: mine', body: '', author: 'Claude', files: ['studies/Study001/chMain01.pgn'] },
    { hash: 'c1', subject: 'desktop: 1 study file', body: '', author: 'owner', files: ['studies/Study001/chMain01.pgn'] },
  ];
  assert.deepEqual(behind(commits, 'Study001').map((c) => c.hash), ['c2']);
});

test("the deck check: a question open with the owner is named and no miss; any other warning, and every error, is", () => {
  // The replay's miss: card 27's mark sits at its limit (3.9% to 8.6% against 6, by engine and depth).
  const warning = 'warn  #27 8. Trade on d6 before castling long: O-O-O?! (side line) is marked ?! but is good, gives up 3.9% (-0.22 against Bxd6 +0.20, mover\u2019s view)';
  const other = 'warn  #3 1c. The bishop first: Bf4 is found by Maia 91% of the time';
  const error = 'ERROR #27 8. Trade on d6 before castling long: O-O-O?! is the repertoire\u2019s move, marked ?!';
  const q = { match: '8. Trade on d6 before castling long: O-O-O?!', text: 'Keep the ?! on 7. O-O-O?' };
  assert.deepEqual(deckStand([warning, '34 chapters, 32 cards: 0 errors, 1 warnings'], []).misses, [warning]);
  const named = deckStand([warning, other, error, '  #27 8. Trade on d6: O-O-O?!: good, gives up 3.9%'], [q]);
  assert.deepEqual(named.misses, [other, error], 'an error on the same card is no open question');
  assert.deepEqual(named.open, [{ ...q, warning }]);
  assert.deepEqual(deckStand(['34 chapters, 32 cards: 0 errors, 0 warnings'], [{ ...q, asked: 'batch-6' }]), { misses: [], open: [{ ...q, asked: 'batch-6' }] }, 'named on a run that does not warn about it too');
  const base = { v: 1, study: 'Study001', chapters: {}, subtrees: {}, targets: {}, exceptions: [], flags: [] };
  assert.equal(parseAuditState(JSON.stringify({ ...base, deck: { study: 'Deck0001', cards: 32, rare: 0.5, depth: 18, engine: 'lite18', questions: [q] } })).ok, true);
  assert.deepEqual(parseAuditState(JSON.stringify({ ...base, deck: { study: 'Deck0001', cards: 32, engine: 'stockfish' } })), { ok: false, errors: ['deck.engine is lite18, sf19 or native'] });
  assert.deepEqual(parseAuditState(JSON.stringify({ ...base, deck: { study: 'Deck0001', cards: 32, questions: [{ match: '', text: 'x' }] } })), { ok: false, errors: ['deck.questions must be a list of { match, text, asked? }'] });
});

// ---- A closed subtree judged again ----

const NOW = '1. d4 d5 2. c4 e6 3. Nc3 Nf6 (3... c5 4. cxd5) 4. Bg5';
const BEFORE = '1. d4 d5 2. c4 e6 (2... c6 3. Nf3 Nf6 4. Nc3 dxc4 5. a4) 3. Nc3 Nf6 (3... c5 4. cxd5) 4. Bg5';
// Another order that joins below ...c6 without passing the position after it.
const ORDER = '1. Nf3 d5 2. d4 c6 3. c4 { transposes to 1. d4 d5 2. c4 c6 3. Nf3 }';
const AGAIN_GAMES: Record<string, [number, Record<string, number>]> = {
  '1. d4': [10000, { d5: 5000 }],
  '1. d4 d5 2. c4': [5000, { e6: 2500, c6: 1250 }],
  '1. d4 d5 2. c4 c6 3. Nf3': [1000, { Nf6: 800 }],
  '1. d4 d5 2. c4 c6 3. Nf3 Nf6 4. Nc3': [800, { dxc4: 400 }],
  '1. d4 d5 2. c4 e6 3. Nc3': [2000, { Nf6: 1000, c5: 2 }],
  '1. Nf3': [1000, { d5: 100 }],
  '1. Nf3 d5 2. d4': [100, { c6: 50 }],
  '1. c4': [1000, { c6: 100 }],
  '1. c4 c6 2. d4': [100, { d5: 50 }],
  // The line ends: what is played after our last move is judged too (PLAN.md §5.226); nothing of 10% here.
  '1. d4 d5 2. c4 c6 3. Nf3 Nf6 4. Nc3 dxc4 5. a4': [100, {}],
  '1. d4 d5 2. c4 e6 3. Nc3 c5 4. cxd5': [100, {}],
  '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5': [100, {}],
};

test('a closed subtree judged again: what the judge would drill that is not drilled now, with reach over today’s move orders', async () => {
  const now = chapter('chMain01', 'Main', NOW);
  const before = chapter('chMain01', 'Main', BEFORE);
  const order = chapter('chOrder1', 'Other order', ORDER);
  const loss: Record<string, number> = { a4: 6 };
  const measure: Measure = { engine: () => Promise.resolve('fake'), rate: (_pos, _before, ours) => Promise.resolve({ pFind: ours === 'a4' ? 0.07 : 0.8, expLoss: loss[ours] ?? 1, cls: classOf(loss[ours] ?? 1), ours: 50, behind: 0, natural: [] }) };
  const removals = [{ list: 'priority-low', path: sansOf('1. d4 d5 2. c4 c6'), text: 'Rare by the old count: 1 in 3,102.' }, { list: 'priority-low', path: sansOf('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7'), text: 'not of this subtree’s missing replies' }];
  const made = (await rejudgeSubtree({ chapters: [now, order], chapter: now, before, line: sansOf('1. d4 d5'), games: gamesOf(AGAIN_GAMES), measure, removals }))!;
  assert.equal(made.unknown, 0);
  assert.equal(made.line, '1. d4 d5');
  // Before: ...e6 and ...c6 at move 2, ...Nf6 and ...dxc4 below ...c6, ...Nf6 and ...c5 below ...e6.
  assert.equal(made.replies, 6);
  assert.equal(made.unmeasured, 0);
  assert.equal(made.drills, 5, '...c5 at 0.1% is a clickable line by the judge');
  assert.deepEqual(made.missing.map((m) => [m.row.line, m.below]), [
    ['1. d4 d5 2. c4 c6', undefined],
    ['1. d4 d5 2. c4 c6 3. Nf3 Nf6', '1. d4 d5 2. c4 c6'],
    ['1. d4 d5 2. c4 c6 3. Nf3 Nf6 4. Nc3 dxc4', '1. d4 d5 2. c4 c6'],
  ]);
  // Reach today: the other chapter's order 1. Nf3 d5 2. d4 c6 3. c4 joins after our third move, so the replies below it count both orders.
  const reach = (line: string) => made.missing.find((m) => m.row.line === line)!.row.reachAll;
  assert.ok(Math.abs(reach('1. d4 d5 2. c4 c6') - 0.5 * 0.25) < 1e-12);
  assert.ok(Math.abs(reach('1. d4 d5 2. c4 c6 3. Nf3 Nf6') - (0.5 * 0.25 + 0.1 * 0.5) * 0.8) < 1e-12, String(reach('1. d4 d5 2. c4 c6 3. Nf3 Nf6')));
  // The batch's own words, from the list that still holds the removal: of the reply, or of the part it stood in.
  assert.deepEqual(made.missing.map((m) => m.words), [
    { list: 'priority-low', text: 'Rare by the old count: 1 in 3,102.', of: '1. d4 d5 2. c4 c6' },
    { list: 'priority-low', text: 'Rare by the old count: 1 in 3,102.', of: '1. d4 d5 2. c4 c6' },
    { list: 'priority-low', text: 'Rare by the old count: 1 in 3,102.', of: '1. d4 d5 2. c4 c6' },
  ]);
  const text = rejudgedText(made.missing[2]!);
  assert.ok(text.startsWith('1. d4 d5 2. c4 c6 3. Nf3 Nf6 4. Nc3 dxc4 (50%, 1 in 14): drill: common; hard (expected loss 6.0); the hardest of our next moves is 1. d4 d5 2. c4 c6 3. Nf3 Nf6 4. Nc3 dxc4 5. a4, found by 7% of 2000 players'), text);
  assert.ok(text.includes('   below 1. d4 d5 2. c4 c6, which is in this list too'));
  assert.ok(text.includes("   the batch's words (on 1. d4 d5 2. c4 c6, the part it stood in), list priority-low: Rare by the old count"));
  // The other way, a number only: ...c5 is drilled now and a clickable line by the judge.
  assert.equal(made.now, 3);
  assert.equal(made.otherWay, 1);

  // A reply that is gone from its line and still met by another order is drilled now.
  const elsewhere = chapter('chOrder1', 'Other order', '1. c4 c6 2. d4 d5 3. Nf3 Nf6 4. Nc3');
  const again = (await rejudgeSubtree({ chapters: [now, elsewhere], chapter: now, before, line: sansOf('1. d4 d5'), games: gamesOf(AGAIN_GAMES), measure }))!;
  assert.deepEqual(again.missing.map((m) => m.row.line), ['1. d4 d5 2. c4 c6 3. Nf3 Nf6 4. Nc3 dxc4'], 'the position after ...c6 and after ...Nf6 continues in the other chapter');
  assert.equal(continuesIn([now, elsewhere])(before, sansOf('1. d4 d5 2. c4 c6')), true);
  assert.equal(continuesIn([now])(before, sansOf('1. d4 d5 2. c4 c6')), false);
  // No such line in one of the two versions: nothing to compare.
  assert.equal(withSubtree(now, before, sansOf('1. d4 d5 2. c4 c6')), undefined);
  assert.equal(await rejudgeSubtree({ chapters: [now], chapter: now, before, line: sansOf('1. e4'), games: gamesOf(AGAIN_GAMES), measure }), undefined);
  // The comparison alone: a reply the judge has no measure for and that is common is drilled by the letter.
  const bare = rejudged({ before: [{ path: ['d4', 'd5'], line: '1. d4 d5', share: 0.5, reachAll: 0.5, common: true, owner: false, single: false, stand: 'drilled', verdict: 'drill: common', drill: true, carries: 0, practical: [] }], now: [], drilledNow: () => false, lineOf: (p) => p.join(' ') });
  assert.equal(rejudgedText(bare.missing[0]!), '1. d4 d5 (50%, 1 in 2): drill: common; not measured: the line ends in a "transposes to" note there');
  assert.equal(bare.unmeasured, 1);
  // A reply the letter drills under one that is a clickable line: said, since top down it stays in that line.
  assert.ok(rejudgedText({ row: { ...bare.missing[0]!.row, under: '1. d4' } }).includes('   top down it rides in the clickable line at 1. d4: drilled by the letter only'));
});

// ---- The commands, over a scratch data repo ----

const script = new URL('../../../scripts/audit/audit.ts', import.meta.url).pathname;
const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const run = (...args: string[]) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env });
const git = (dir: string, ...args: string[]) => spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8', env }).stdout.trim();
const SID = 'Study001';
const MAIN = '1. d4 d5 2. c4 e6 { Against ...c6, Nf3: (2... c6 3. Nf3 Nf6 4. Nc3) } 3. Nc3 { The knight first: (3. Nf3 Nf6 4. Nc3) } 3... Nf6 4. Bg5 { Against ...Be7, e3: (4... Be7 5. e3 O-O 6. Nf3) } 4... Be7 5. e3';

/** A scratch data repo with one study of one chapter, its audit.json and a ledger with every region. */
function scratch(dir: string): { repo: string; commit(message: string): string; write(movetext: string): void } {
  const repo = join(dir, 'data');
  const file = (path: string, text: string) => {
    mkdirSync(join(repo, path, '..'), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  const write = (movetext: string) => file(`studies/${SID}/chMain01.pgn`, chapterFileText(chapter('chMain01', 'Main', movetext)));
  const commit = (message: string) => {
    git(repo, 'add', '-A');
    // Two hours ago: the owner's edits here are older than the gate's 30 minutes (§5.244).
    const when = new Date(Date.now() - 120 * 60000).toISOString();
    spawnSync('git', ['-C', repo, 'commit', '-q', '-m', message], { env: { ...env, GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when } });
    return git(repo, 'rev-parse', '--short', 'HEAD');
  };
  mkdirSync(repo);
  file('repworks.json', '{ "format": 1 }\n');
  file(`studies/${SID}/study.json`, `${JSON.stringify({ format: 1, id: SID, name: 'Test', kind: 'repertoire', chapters: ['chMain01'] })}\n`);
  write(MAIN);
  const state: AuditState = { v: 1, study: SID, chapters: { chMain01: { depth: 4 } }, subtrees: {}, targets: {}, exceptions: [], flags: [] };
  file(`notes/${SID}/audit.json`, `${JSON.stringify(state, null, 2)}\n`);
  file(`notes/${SID}/ledger.md`, ['subtrees chMain01', 'order', 'flags', 'lists', 'batches', 'explored', 'base'].map((n) => `<!-- audit:${n} -->\n<!-- /audit:${n} -->\n`).join('\n'));
  git(repo, 'init', '-q');
  return { repo, commit, write };
}

test('the commands: put-chapter (the lock, a file the app would cut, the id and headers kept), and a ledger behind the owner’s edit', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-audit-put-'));
  try {
    const { repo, commit, write } = scratch(dir);
    const first = commit('session: the study');
    assert.equal(run('ledger', repo, '--study', SID).status, 0);
    commit('session: the ledger');
    const chapterFile = join(repo, `studies/${SID}/chMain01.pgn`);
    const was = readFileSync(chapterFile, 'utf8');

    // The owner edits in the app: the ledger's counts are behind, which is no failure; the session's own change is.
    write(MAIN.replace('} 4... Be7 5. e3', '} 4... Be7 (4... Nbd7 5. e3) 5. e3'));
    commit('desktop: 1 study file');
    const behindNow = run('ledger', repo, '--study', SID, '--check');
    assert.equal(behindNow.status, 0, behindNow.stdout + behindNow.stderr);
    assert.ok(behindNow.stdout.includes('is behind in "subtrees chMain01"'), behindNow.stdout);
    const statePath = join(repo, `notes/${SID}/audit.json`);
    const state = JSON.parse(readFileSync(statePath, 'utf8')) as AuditState;
    writeFileSync(statePath, `${JSON.stringify({ ...state, flags: [{ line: '1. d4 d5 2. c4 e6', note: 'look at it' }] }, null, 2)}\n`);
    const stale = run('ledger', repo, '--study', SID, '--check');
    assert.equal(stale.status, 1);
    assert.ok(stale.stdout.includes('is STALE in "flags"'), stale.stdout);
    assert.equal(run('ledger', repo, '--study', SID).status, 0);
    assert.ok(run('ledger', repo, '--study', SID, '--check').stdout.includes('is up to date'));
    commit('session: the ledger again');

    // Back to the first version: the lock first.
    const refused = run('put-chapter', repo, '--study', SID, '--chapter', 'chMain01', '--from', first);
    assert.equal(refused.status, 2);
    assert.ok(refused.stderr.includes('REFUSED: no lock'), refused.stderr);
    assert.equal(run('put-chapter', repo, '--study', SID, '--chapter', 'chMain01', '--from', first, '--dry-run').status, 0, 'a dry run reads');
    assert.equal(git(repo, 'status', '--porcelain'), '');
    assert.equal(run('lock', repo, '--study', SID, '--session', 'session_test', '--for', 'a replay', '--no-push').status, 0);
    const put = run('put-chapter', repo, '--study', SID, '--chapter', 'Main', '--from', first);
    assert.equal(put.status, 0, put.stdout + put.stderr);
    assert.ok(/Put Main \(chMain01\) back to .*: 11 moves before, 9 now; the file's id and headers kept\./.test(put.stdout), put.stdout);
    assert.equal(readFileSync(chapterFile, 'utf8'), was);
    assert.ok(run('put-chapter', repo, '--study', SID, '--chapter', 'Main', '--from', first).stdout.includes('nothing written'));

    // From a file: another study's export, its own headers left behind; a file with a move the app would cut is refused.
    const other = join(dir, 'version.pgn');
    writeFileSync(other, '[Event "An export"]\n[ChapterName "Whatever"]\n[Site "elsewhere"]\n\n1. d4 d5 2. c4 e6 3. Nf3 { His. } *\n');
    const fromFile = run('put-chapter', repo, '--study', SID, '--chapter', 'chMain01', '--from', other);
    assert.equal(fromFile.status, 0, fromFile.stdout + fromFile.stderr);
    const now = readFileSync(chapterFile, 'utf8');
    assert.ok(now.includes('[ChapterName "Main"]') && !now.includes('elsewhere') && now.includes('3. Nf3 { His. }'), now);
    writeFileSync(other, '[Event "An export"]\n\n1. d4 d5 2. c4 e6 3. Ke2 Nf6 4. Qd4 *\n');
    const cut = run('put-chapter', repo, '--study', SID, '--chapter', 'chMain01', '--from', other);
    assert.equal(cut.status, 2);
    assert.ok(cut.stderr.includes('REFUSED:') && cut.stderr.includes('the app would cut or respell'), cut.stderr);
    assert.equal(readFileSync(chapterFile, 'utf8'), now, 'nothing written');
    const none = run('put-chapter', repo, '--study', SID, '--chapter', 'chMain01', '--from', 'nosuchrev');
    assert.equal(none.status, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the commands: lines --sf --out says NOT COMPLETE while it runs and when it is killed, and nothing of the kind when it is whole; the cache answers a second run', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-audit-lines-'));
  try {
    const { repo, commit } = scratch(dir);
    commit('session: the study');
    const out = join(dir, 'lines.txt');
    const cache = join(dir, 'sf');
    // Killed as soon as its file is there: the engines have not answered yet.
    const child = spawn(process.execPath, [script, 'lines', repo, '--study', SID, '--sf', '--out', out], { env, stdio: 'ignore' });
    const exited = new Promise<void>((resolve) => child.on('exit', () => resolve()));
    for (let i = 0; i < 600 && !existsSync(out) && child.exitCode === null; i++) await new Promise((r) => setTimeout(r, 50));
    child.kill('SIGKILL');
    await exited;
    const cutOff = readFileSync(out, 'utf8');
    assert.ok(cutOff.startsWith('NOT COMPLETE: 0 of 3 comment(s) checked so far.'), cutOff);

    // Whole: few nodes, so it is quick; the answers kept.
    const whole = run('lines', repo, '--study', SID, '--sf', '--nodes', '3000', '--sf-cache', cache, '--out', out);
    assert.equal(whole.status, 0, whole.stdout + whole.stderr);
    const text = readFileSync(out, 'utf8');
    assert.ok(!text.includes('NOT COMPLETE'), text);
    assert.ok(text.trimEnd().endsWith('3 of 3 comment(s) checked.'), text);
    assert.ok(text.startsWith('Scores: Stockfish 19'), text);
    assert.deepEqual([...text.matchAll(/^1\. d4.*$/gm)].map((m) => m[0]), ['1. d4 d5 2. c4 e6  (Main)', '1. d4 d5 2. c4 e6 3. Nc3  (Main)', '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5  (Main)'], 'in the chapter’s order, whichever was done first');
    assert.equal((text.match(/ {3}plays: /g) ?? []).length, 3);
    assert.ok(whole.stderr.includes('lines: 3 of 3 comment(s)'), whole.stderr);
    assert.ok(/Stockfish: \d+ search\(es\) run, 0 answered from --sf-cache/.test(whole.stderr), whole.stderr);
    // Again: every answer from the cache, the same text.
    const again = run('lines', repo, '--study', SID, '--sf', '--nodes', '3000', '--sf-cache', cache, '--out', out);
    assert.ok(/Stockfish: 0 search\(es\) run, \d+ answered from --sf-cache/.test(again.stderr), again.stderr);
    assert.equal(readFileSync(out, 'utf8'), text);
    // Without --out a stop is said on the output itself.
    const piped = spawn(process.execPath, [script, 'lines', repo, '--study', SID, '--sf'], { env, stdio: ['ignore', 'pipe', 'ignore'] });
    let got = '';
    piped.stdout.on('data', (d: Buffer) => (got += d.toString()));
    const done = new Promise<void>((resolve) => piped.on('exit', () => resolve()));
    for (let i = 0; i < 600 && !got.includes('3 comment(s) to check.') && piped.exitCode === null; i++) await new Promise((r) => setTimeout(r, 50));
    piped.kill('SIGTERM');
    await done;
    assert.ok(got.startsWith('3 comment(s) to check.'), got);
    assert.ok(got.includes('NOT COMPLETE: '), got);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the commands: a second opinion says what it is for, and the judge refuses it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-audit-second-'));
  try {
    const { repo, commit } = scratch(dir);
    commit('session: the study');
    const second = run('difficulty', '--moves', '1. d4 d5 2. c4', '--nodes', '2000');
    assert.equal(second.status, 0, second.stdout + second.stderr);
    assert.ok(second.stdout.startsWith('Difficulty, a second opinion:'), second.stdout);
    assert.equal((second.stdout.match(/SECOND OPINION, for the note only: these numbers never move a class\./g) ?? []).length, 2, 'at its head and at its end');
    assert.ok(second.stdout.includes('\n   2nd  | pFind'), second.stdout);
    assert.ok(!/\n {3}(hard|mid|easy) /.test(second.stdout), second.stdout);
    const inv = join(dir, 'inv.json');
    const diff = join(dir, 'd.json');
    writeFileSync(inv, JSON.stringify({ rows: [], unknown: [] }));
    writeFileSync(diff, JSON.stringify({ engine: 'Stockfish 19', nodes: 1500000, secondOpinion: true, replies: [] }));
    const refused = run('judge', repo, '--study', SID, '--chapter', 'chMain01', '--inventory', inv, '--difficulty', diff);
    assert.equal(refused.status, 2);
    assert.ok(refused.stderr.includes('REFUSED:') && refused.stderr.includes('never move a class'), refused.stderr);
    writeFileSync(diff, JSON.stringify({ engine: 'Stockfish 18 Lite', nodes: 1500000, replies: [] }));
    const judged = run('judge', repo, '--study', SID, '--chapter', 'chMain01', '--inventory', inv, '--difficulty', diff);
    // Files made before the replies in comments were judged: said, never read as none.
    assert.equal(judged.status, 1, judged.stdout + judged.stderr);
    assert.ok(judged.stdout.includes('NOT RUN: the replies that stand only in comments (clickable lines) and what is played at the line ends: the inventory file was made without them'), judged.stdout);
    writeFileSync(inv, JSON.stringify({ rows: [], unknown: [], comments: { rows: [], unknown: [] } }));
    assert.ok(run('judge', repo, '--study', SID, '--chapter', 'chMain01', '--inventory', inv, '--difficulty', diff).stdout.includes('NOT RUN: the replies that stand only in comments (clickable lines) and what is played at the line ends: the difficulty file was made without them'));
    writeFileSync(diff, JSON.stringify({ engine: 'Stockfish 18 Lite', nodes: 1500000, replies: [], commentReplies: [] }));
    // Made without the walk past the study's moves (PLAN.md §5.230): said, and a check that cannot name every reply is a miss.
    const unwalked = run('judge', repo, '--study', SID, '--chapter', 'chMain01', '--inventory', inv, '--difficulty', diff, '--check');
    assert.equal(unwalked.status, 1, unwalked.stdout + unwalked.stderr);
    assert.ok(unwalked.stdout.includes("NOT RUN: the walk past the study's moves (the difficulty file was made without --inventory)"), unwalked.stdout);
    assert.ok(unwalked.stdout.includes("MISS  the walk past the study's moves: NOT RUN"), unwalked.stdout);
    writeFileSync(diff, JSON.stringify({ engine: 'Stockfish 18 Lite', nodes: 1500000, replies: [], commentReplies: [], beyond: { replies: [], rows: [], unknown: [], answered: [] } }));
    const whole = run('judge', repo, '--study', SID, '--chapter', 'chMain01', '--inventory', inv, '--difficulty', diff, '--out', join(dir, 'j.json'));
    assert.equal(whole.status, 0, whole.stdout + whole.stderr);
    assert.ok(whole.stdout.includes('== not in the chapter') && whole.stdout.includes('== in a comment') && !whole.stdout.includes('NOT RUN'), whole.stdout);
    assert.deepEqual(JSON.parse(readFileSync(join(dir, 'j.json'), 'utf8')).rows, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
