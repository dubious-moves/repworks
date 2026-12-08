// The audit in two passes (PLAN.md §5.231), on made-up studies: pass 1's table of flagged moves
// (moves.ts: the flags put together, the positions for Practical, depth 7 when close, the reading
// in the rules' terms, a move of his found in corrections.md), "unclear, so drilled" in the judge,
// the text limits of lint, the step log, and the two passes in audit.json, the ledger and status.
//
// Controls run on this file (2026-11-29), each undone after it failed the test named:
// - unclearReasons returning [] always → "unclear, so drilled";
// - the readings' carrier left a clickable line (no drill set on `carries`) → the same test;
// - sentenceCount counting a move's number as a sentence end → "the text limits";
// - toDepth7 asking only where ours leads → "pass 1's table";
// - reading() ignoring an edge on no games → the same test;
// - namedIn matching a line that only starts the line named → the same test;
// - nextItems emitting a chapter's subtrees before its pass 1 is done → "the two passes";
// - regionSkeleton leaving out the pass-1 line → the same test (a changed pass read as only behind);
// - stepsReport summing overlapping steps twice in the covered time → "the step log".
import { after, before, test } from 'node:test';
import { HARD_REACH_BEFORE as BAR_BEFORE, setHardBar as setBar } from '../../../scripts/audit/difficulty.ts';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import type { CompactExplorer } from '../../../src/core/explorer/providers.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import type { Chapter } from '../../../src/core/study/model.ts';
import { classOf, type MoveRow } from '../../../scripts/audit/difficulty.ts';
import { inventory } from '../../../scripts/audit/inventory.ts';
import { judgeRows, judgeRowText, unclearReasons, type JudgeRow } from '../../../scripts/audit/judge.ts';
import { ledgerRows, movesLine, nextItems, nextWords, regionStand, subtreeTable, suggestedOrder } from '../../../scripts/audit/ledger.ts';
import { lintLength, NOTE_CHARS, sentenceCount, SUMMARY_CHARS } from '../../../scripts/audit/lint.ts';
import { mergeFlags, moveRows, movesMarkdown, movesText, namedIn, practicalPositions, practicalRead, reading, readingCounts, toDepth7, type MoveFlag } from '../../../scripts/audit/moves.ts';
import { parseAuditState, type AuditState } from '../../../scripts/audit/state.ts';
import { statusOf, statusText, type StatusIn } from '../../../scripts/audit/status.ts';
import { parseSteps, stepsReport } from '../../../scripts/audit/steps.ts';
import { lineOf, nodeAtSans, sansOf } from '../../../scripts/audit/study.ts';

// These fixtures were made at the hard bar of 1 in 20,000 (before PLAN.md §5.240): what they test is not the bar, so they run at it.
before(() => setBar(BAR_BEFORE));
after(() => setBar());

const pgn = (name: string, movetext: string) => `[Event "Test: ${name}"]\n[StudyName "Test"]\n[ChapterName "${name}"]\n[Orientation "white"]\n\n${movetext} *\n`;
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
function gamesOf(table: Record<string, [number, Record<string, number>]>): (fen: string) => CompactExplorer | undefined {
  const byFen = new Map(Object.entries(table).map(([line, v]) => [fenAfter(line), v]));
  return (fen) => {
    const hit = byFen.get(fen);
    if (!hit) return undefined;
    return { total: hit[0], white: hit[0], draws: 0, black: 0, moves: Object.entries(hit[1]).map(([san, n]) => ({ uci: '', san, white: n, draws: 0, black: 0, games: n })) };
  };
}
const row = (line: string, expLoss: number, pFind = 0.5): MoveRow => ({ path: sansOf(line), line, pFind, expLoss, cls: classOf(expLoss), ours: 50, behind: 0, natural: [] });

// ---- Unclear, so drilled ----

const JUDGE = '1. d4 d5 2. c4 e6 (2... c6 3. Nf3 Nf6 4. Nc3) 3. Nc3 Nf6 4. Bg5 Be7 5. e3';
const judged = (c6: Record<string, number>, screen = false, nf6Answer = 1) => {
  const c = chapter('chMain01', 'Main', JUDGE);
  const games = gamesOf({ '1. d4': [100000, { d5: 1000 }], '1. d4 d5 2. c4': [1000, { e6: 500, c6: 50, dxc4: 150 }], '1. d4 d5 2. c4 c6 3. Nf3': [50, c6], '1. d4 d5 2. c4 e6 3. Nc3': [500, { Nf6: 400 }], '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5': [400, { Be7: 300 }] });
  const inv = inventory([c], c, sansOf('1. d4 d5'), games);
  const hardest = new Map([row('1. d4 d5 2. c4 e6 3. Nc3', 1), row('1. d4 d5 2. c4 c6 3. Nf3', 1), row('1. d4 d5 2. c4 c6 3. Nf3 Nf6 4. Nc3', nf6Answer), row('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5', 1), row('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3', 0.5)].map((r) => [r.path.slice(0, -1).join(' '), r]));
  const rows = judgeRows({ inv, hardest, has: (p) => nodeAtSans(c, p) !== undefined, next: (p) => nodeAtSans(c, p)?.node.children[0]?.san, lineOf: (p) => lineOf(c, p), ...(screen ? { screen: [{ line: '1. d4 d5 2. c4 c6 3. Nf3', behind: 0.3, top: ['e3 +0.30', 'Nf3 +0.00'], ahead: ['e3'] }] } : {}) });
  return (line: string) => rows.find((r) => r.line === line)!;
};

test('unclear, so drilled: near a class limit or a reach bar, Practical against the measure; top down, a reply the measure drills keeps the line up to it; a clear clickable stays one', () => {
  const base: Pick<JudgeRow, 'drill' | 'verdict' | 'hardest' | 'reachAll' | 'share' | 'practical' | 'path'> = { drill: false, verdict: 'clickable', reachAll: 1 / 1000, share: 0.3, practical: [], path: sansOf('1. d4 d5 2. c4 c6') };
  const h = (expLoss: number, line = '1. d4 d5 2. c4 c6 3. Nf3') => ({ hardest: row(line, expLoss) });
  // Within 1 of mid where mid drills; within 1 of hard where hard drills (a mid move met under 1 in 5,000).
  assert.deepEqual(unclearReasons({ ...base, ...h(2.1) }), ['expected loss 2.1 on Nf3, within 1 of mid (3), and a mid reply is drilled from 1 in 5,000']);
  // A mid move met under mid's own bar (1 in 10,000) makes no reply unclear by the hard limit (§5.240, the coordinator's
  // recommendation of 2026-12-01: a move too rare to count for its own class decides nothing); met at mid's bar, it does.
  assert.deepEqual(unclearReasons({ ...base, ...h(4.2), reachAll: 1 / 10000 }), []);
  assert.deepEqual(unclearReasons({ ...base, ...h(4.2), reachAll: 1 / 4000 }), ['expected loss 4.2 on Nf3, within 1 of hard (5), and a hard reply is drilled from 1 in 20,000']);
  assert.deepEqual(unclearReasons({ ...base, ...h(1.9) }), [], '1.9 is more than 1 under mid');
  assert.deepEqual(unclearReasons({ ...base, ...h(2.5), reachAll: 1 / 8000 }), [], 'mid would not drill it there either');
  // Reach within a quarter under its bar; share within 2 points under 10%.
  assert.deepEqual(unclearReasons({ ...base, ...h(0.5), reachAll: 1 / 2400, share: 0.4 }), ["reached 1 in 2,400, within a quarter of the guide's 1 in 2,000, at 40%"]);
  assert.deepEqual(unclearReasons({ ...base, ...h(0.5), reachAll: 1 / 2700, share: 0.4 }), []);
  assert.deepEqual(unclearReasons({ ...base, ...h(0.5), share: 0.085 }), ["played 8.5%, within 2 points of the guide's 10%, reached 1 in 1,000"]);
  // A mid or hard move met within a quarter under its bar: unclear until §5.241, strict since (the owner, 2026-12-01).
  assert.deepEqual(unclearReasons({ ...base, ...h(6), reachAll: 1 / 24000 }), []);
  assert.deepEqual(unclearReasons({ ...base, ...h(3.5), reachAll: 1 / 6000 }), []);
  // Practical 5 or more above every other move where the measure says easy.
  const practical = [{ line: '1. d4 d5 2. c4 c6', ours: 'Nf3', value: 70, other: 'e3', otherValue: 63.5, gap: 6.5 }];
  assert.deepEqual(unclearReasons({ ...base, ...h(0.5), practical }), ['Practical has Nf3 6.5 above every other move asked (70.0 against e3 63.5) where the measure calls it easy']);
  // Nothing to say on a row the letter drills, or one still to measure.
  assert.deepEqual(unclearReasons({ ...base, ...h(2.1), drill: true }), []);
  assert.deepEqual(unclearReasons({ ...base, verdict: 'to measure: drilled if hard', share: 0.09, reachAll: 1 / 500 }), []);

  // Near the guide with an easy answer (3... Nf6, 1 in 2,222, 4. Nc3 easy): unclear, so a clickable line, not drilled
  // (§5.240), and ...c6 above it carries nothing.
  const easy = judged({ Nf6: 45, e6: 5 });
  assert.deepEqual([easy('1. d4 d5 2. c4 c6 3. Nf3 Nf6').drill, easy('1. d4 d5 2. c4 c6').drill], [false, false]);
  assert.equal(easy('1. d4 d5 2. c4 c6 3. Nf3 Nf6').easyUnclear?.length, 1);
  assert.ok(judgeRowText(easy('1. d4 d5 2. c4 c6 3. Nf3 Nf6')).includes('| clickable: unclear, easy answer'));
  assert.ok(judgeRowText(easy('1. d4 d5 2. c4 c6 3. Nf3 Nf6')).includes("UNCLEAR, EASY ANSWER: A CLICKABLE LINE (the owner, 2026-12-01; drilled before): reached 1 in 2,222, within a quarter of the guide's 1 in 2,000"));
  // Top down (§5.242): ...c6 is a clear clickable line (5%, its answer easy), and the reply under it is mid (4. Nc3 at 3.5,
  // met at 1 in 2,222): the measure drills it whatever stands above, and then the line up to it is drilled too.
  const by = judged({ Nf6: 45, e6: 5 }, false, 3.5);
  assert.equal(by('1. d4 d5 2. c4 c6 3. Nf3 Nf6').drill, true);
  assert.equal(by('1. d4 d5 2. c4 c6 3. Nf3 Nf6').under, undefined, 'nothing above it is a clickable line once ...c6 is drilled');
  assert.equal(by('1. d4 d5 2. c4 c6').drill, true);
  assert.equal(by('1. d4 d5 2. c4 c6').unclear, undefined, 'not unclear: drilled because the line goes on to a drilled reply');
  assert.equal(by('1. d4 d5 2. c4 c6').carries, 1);
  assert.ok(judgeRowText(by('1. d4 d5 2. c4 c6')).includes('CARRIES 1 (top down): drilled, the line up to a reply that stays drilled below: 1. d4 d5 2. c4 c6 3. Nf3 Nf6: the measure drills it (mid 3.5 on Nc3, reached 1 in 2,222)'), judgeRowText(by('1. d4 d5 2. c4 c6')));
  assert.ok(judgeRowText(by('1. d4 d5 2. c4 c6')).includes('| drill: the line up to a reply drilled below'));
  // With the reply under it rare, ...c6 stays a clickable line, and its first move near at the screen is tested first.
  const clear = judged({ Nf6: 20, e6: 30 }, true);
  assert.deepEqual([clear('1. d4 d5 2. c4 c6').drill, clear('1. d4 d5 2. c4 c6').unclear, clear('1. d4 d5 2. c4 c6 3. Nf3 Nf6').drill], [false, undefined, false]);
  assert.deepEqual(clear('1. d4 d5 2. c4 c6').test, { ours: 'Nf3', behind: 0.3, against: ['e3'] });
});

// ---- The text limits ----

test('the text limits: a summary two sentences and 180 characters, an item five and 600; a move number ends no sentence', () => {
  assert.equal(sentenceCount('In 1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 e6 5. Nf3 Nc6, 6. Bb5 scores 62.3 and 6. Nb5 57.4.'), 1);
  assert.equal(sentenceCount('8... h6 9. Bxf6 is drilled now. It is reached 1 in 14,000 games. 9. Bxf6 is found by 61%.'), 3);
  assert.equal(sentenceCount('Kept. 6... Bb4+ 7. c3 is the answer.'), 2);
  assert.equal(sentenceCount(''), 0);
  assert.deepEqual(lintLength('8... h6 9. Bxf6 and 8... d4 9. exd4 are clickable lines now: each is reached about 1 in 14,000 games and easy to answer.', 'summary'), []);
  const three = 'One. Two. Three.';
  assert.match(lintLength(three, 'summary')[0]!.text, /^3 sentence\(s\), 16 characters \(at most 2 and 180\): a summary is one or two sentences/);
  assert.equal(lintLength('x'.repeat(SUMMARY_CHARS), 'summary').length, 0);
  assert.equal(lintLength('x'.repeat(SUMMARY_CHARS + 1), 'summary')[0]!.kind, 'too long');
  assert.equal(lintLength('A sentence. '.repeat(5).trim(), 'note').length, 0);
  assert.equal(lintLength('A sentence. '.repeat(6).trim(), 'note').length, 1);
  assert.equal(lintLength('y'.repeat(NOTE_CHARS + 1), 'note').length, 1);
});

// ---- The step log ----

test('the step log: each step\'s minutes, a step run twice summed, the time between steps, one not ended', () => {
  const log = parseSteps([
    '2026-11-30T10:00:00Z begin inventory',
    '2026-11-30T10:06:00Z end inventory',
    '2026-11-30T10:06:00Z begin screen',
    // A background run beside the session's own work: covered once.
    '2026-11-30T10:07:00Z begin judge',
    '2026-11-30T10:16:00Z end screen',
    '2026-11-30T10:20:00Z end judge',
    '2026-11-30T10:30:00Z begin screen',
    '2026-11-30T10:34:00Z end screen',
    '2026-11-30T10:40:00Z begin practical',
    'garbage',
    '2026-11-30T10:50:00Z end nothing',
  ].join('\n'));
  assert.equal(log.steps.length, 5);
  const text = stepsReport(log);
  assert.ok(text.startsWith('Where the time went: 50 min from the first step to the last line logged.'), text);
  assert.ok(text.includes('  screen                     14 min   28%  (2 runs)'), text);
  assert.ok(text.includes('  judge                      13 min   26%'), text);
  assert.ok(text.includes('  practical                 0.0 min    0%  1 NOT ENDED'), text);
  // Covered: 10:00 to 10:20 and 10:30 to 10:34, 24 of 50 minutes.
  assert.ok(text.includes('  (between steps)            26 min   52%'), text);
  assert.ok(text.includes('2 line(s) not read: garbage | 2026-11-30T10:50:00Z end nothing (an end with no begin)'), text);
  assert.equal(stepsReport(parseSteps('')), 'No step was logged (steps.log is empty or missing).');
});

// ---- Pass 1's table ----

const flag = (before: string, ours: string, o: Partial<MoveFlag> = {}): MoveFlag => ({ before, ours, where: 'tree', sources: [{ kind: 'FLAG', text: '0.62 behind' }], others: ['e3'], reach: 1 / 400, ...o });
const P = '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6';

test("pass 1's table: flags put together, Practical head to head, depth 7 when close, a reading in the rules' terms", () => {
  // The screen and ChessDB on one move: one row, both sources, the alternatives of both.
  const merged = mergeFlags([flag(P, 'Nb5'), flag(P, 'Nb5', { sources: [{ kind: 'CDB', text: 'ChessDB 0.40 behind its e3' }], others: ['e3', 'Nf3'] }), flag(P, 'Nb5+', { where: 'comment', comment: P, sources: [{ kind: 'WEAK', text: 'gives up 7 win%' }], others: ['Nf3'] })]);
  assert.equal(merged.length, 1);
  assert.deepEqual(merged[0]!.sources.map((s) => s.kind), ['FLAG', 'CDB', 'WEAK']);
  assert.deepEqual(merged[0]!.others, ['e3', 'Nf3']);
  assert.equal(merged[0]!.where, 'tree');
  // A MARK alone is a mark to put right: no Practical for it.
  const mark = flag(`${P} 4. e3 c5`, 'Ne2', { where: 'comment', comment: P, sources: [{ kind: 'MARK', text: 'has no mark and gives up 12 win%' }], others: [] });
  assert.deepEqual(practicalPositions([...merged, mark]), [{ moves: P, candidates: ['Nb5', 'e3', 'Nf3'], label: `pass 1: FLAG+CDB+WEAK ${P} Nb5` }]);

  const rep = (line: string, values: [string, number, number?][]) => ({ line, candidates: values.map(([san, value, games]) => ({ san, state: 'value', value, ...(games !== undefined ? { games } : {}) })) });
  const report5 = [rep(P.replace(/\. /g, '.'), [['Nb5', 61.2, 900], ['e3', 63.0, 400], ['Nf3', 55, 80]]), rep(`${P} 4. e3 Be7`, [['Bd3', 70, 300], ['Nb5', 60, 50]])];
  const read = practicalRead(merged[0]!, report5)!;
  const { candidates, ...head } = read;
  assert.deepEqual({ ...head, gap: Math.round(10 * read.gap) / 10 }, { ours: 61.2, oursGames: 900, other: 'e3', otherValue: 63, otherGames: 400, gap: -1.8 }, 'the report spells the line its own way');
  assert.deepEqual(candidates!.map((c) => c.san), ['Nb5', 'e3', 'Nf3'], 'every candidate, ours first (no prepared score in this report: no mean)');
  // Depth 7 where the other is within 3 points of ours or ahead; not where ours leads by 3 or more.
  const lead = flag(`${P} 4. e3 Be7`, 'Bd3', { others: ['Nb5'] });
  assert.deepEqual(toDepth7([merged[0]!, lead], report5).map((f) => f.ours), ['Nb5']);

  const r = (ours: number, other: number, oursGames = 500, otherGames = 500) => ({ ours, oursGames, other: 'e3', otherValue: other, otherGames, gap: ours - other });
  const f = merged[0]!;
  assert.equal(reading(f, r(62, 62.5)).reading, 'KEEP');
  assert.equal(reading(f, r(60, 64), r(60, 61.5)).reading, 'CLOSE');
  assert.match(reading(f, r(58, 63)).why, /the other leads by 3\+ at depth 5; depth 7 decides/);
  assert.deepEqual(reading(f, r(58, 63), r(58, 62)), { reading: 'CHANGE?', why: 'Nb5 58.0 against e3 62.0 at depth 7, reached 1 in 400 games; no system move stands out: 3+ at depth 7. Change it, unless the repertoire\'s fit says otherwise.' });
  // An edge on no games: the data-backed move stays (rules.md section 2).
  assert.match(reading(f, r(58, 66, 2339, 1), r(58, 66, 2339, 1)).why, /the other's edge rests on no games \(1 against 2339\)/);
  // The system move is ours and the position is rare: ours stays unless an idea card backs the other.
  const sys = { ...f, reach: 1 / 5000, system: { candidates: [{ san: 'Nb5', neighbours: 3 }, { san: 'e3', neighbours: 0 }], of: 3, system: 'Nb5' } };
  assert.equal(reading(sys, r(58, 63), r(58, 62)).reading, 'KEEP');
  assert.match(reading({ ...sys, reach: 1 / 400 }, r(58, 63), r(58, 62)).why, /e3 is not the system move: a change needs an idea card, or this gain where the position is reached about 1 in 1,000 or more; give it high priority in the list/);
  // His own move: read as any built move since §5.241; one he decided by word: a question at most.
  const his = { ...f, his: 'his own move (in his original file)' };
  assert.equal(reading(his, r(58, 63), r(58, 62)).reading, 'CHANGE?');
  assert.match(reading(his, r(62, 62.5)).why, /read as any built move/);
  const decided = { ...f, his: 'named in corrections.md (a decision or correction of his)' };
  assert.equal(reading(decided, r(58, 63), r(58, 62)).reading, 'ASK');
  assert.match(reading(decided, r(62, 62.5)).why, /never changed unasked, never asked twice/);
  assert.equal(reading(mark).reading, 'MARK');
  assert.equal(reading(f).reading, 'NOT RUN');

  const rows = moveRows([f, lead, mark], { report5, report7: [rep(P, [['Nb5', 58], ['e3', 62]])] });
  assert.equal(readingCounts(rows), '1 CHANGE?, 1 KEEP, 1 MARK');
  const text = movesText(rows, { chapter: '"Main"', moves: 40, settings: ['The screen: test.'] });
  assert.ok(text.startsWith('Pass 1, the moves: "Main". 40 move(s) of ours screened; 3 flagged: 1 CHANGE?, 1 KEEP, 1 MARK.\nThe screen: test.\nModel only: 0 row(s) MODEL ONLY (ours and the other both with a prior of 0.9 or more: Practical\'s gap rests on the model alone; the readings stay as they are).\n\nCHANGE? | 1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 Nb5\n'), text);
  assert.ok(text.includes('        Practical: depth 5 61.2 vs e3 63.0 (-1.8; games 900 / 400); depth 7 58.0 vs e3 62.0 (-4.0; games ? / ?)'), text);
  assert.ok(text.indexOf('\nCHANGE? |') < text.indexOf('\nKEEP    |') && text.indexOf('\nKEEP    |') < text.indexOf('\nMARK    |'), 'the rows that want a judgement first');
  assert.ok(movesMarkdown(rows, { chapter: '"Main"', moves: 40, settings: [] }).includes('| CHANGE? | 1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 **Nb5** |'));
});

test('a move of his found in corrections.md: the line to it and the move, not a line that only starts with it', () => {
  const text = 'Move: 1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 c5 5. Nb5: he kept it. And in 1.Nc3 d5 2.d4 Nf6 3.Bf4 a6 4.e3, the bishop.';
  assert.equal(namedIn(text, '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 c5 5. Nb5'), true);
  assert.equal(namedIn(text, '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3'), false, 'only on the way to 5. Nb5');
  assert.equal(namedIn(text, '1. Nc3 d5 2. d4 Nf6 3. Bf4 a6 4. e3'), true, 'written without spaces');
  assert.equal(namedIn(text, '1. Nc3 d5 2. d4 Nf6 3. Bf4 a6 4. e'), false);
  assert.equal(namedIn('11. Nc3 d5', '1. Nc3 d5'), false);
});

// ---- The two passes in the state, the ledger and status ----

test('the two passes: a chapter\'s moves first, then its subtrees\' structure; audit.json, the ledger and status know which', () => {
  const main = chapter('chMain01', 'Main', '1. d4 d5 2. c4 e6 (2... c6 3. Nf3) (2... Nf6 3. Nc3) 3. Nc3');
  const side = chapter('chSide01', 'Side', '1. d4 f5 (1... b6 2. e4) 2. Bg5');
  const state: AuditState = { v: 1, study: 'Study001', order: ['chMain01'], chapters: { chMain01: { depth: 2 }, chSide01: { depth: 0 } }, subtrees: {}, targets: {}, exceptions: [], flags: [] };
  const { rows } = ledgerRows(state, [main, side]);
  const items = (chapters: AuditState['chapters']) => nextItems(rows, { ...state, chapters }).map((n) => nextWords(n));
  assert.deepEqual(items(state.chapters), ['pass 1 (the moves) of the chapter "Main"', 'pass 1 (the moves) of the chapter "Side"'], "a chapter's subtrees wait for its moves");
  assert.deepEqual(items({ ...state.chapters, chMain01: { depth: 2, moves: { state: 'open' } } })[0], 'pass 1 (the moves) of the chapter "Main", its review open: merge his answers, then mark it done (audit.json, chapters.<id>.moves)');
  assert.deepEqual(items({ ...state.chapters, chMain01: { depth: 2, moves: { state: 'done' } } }), ['pass 2 (the structure) of 1. d4 d5', 'pass 1 (the moves) of the chapter "Side"']);
  // The ledger's table says pass 1 first; a change of it is the session's own state (stale), not a number others wrote.
  const before = subtreeTable(rows.filter((r) => r.cid === 'chMain01'), null);
  assert.ok(before.startsWith('**Pass 1, the moves:** Not done.\n\n| Subtree | Positions / replies / single-move | Pass 2, the structure |'), before);
  const after = subtreeTable(rows.filter((r) => r.cid === 'chMain01'), { state: 'done', batch: 'moves-main' });
  assert.equal(movesLine({ state: 'done', batch: 'moves-main', note: 'His answers merged.' }), '**Pass 1, the moves:** Done, moves-main. His answers merged.');
  assert.equal(regionStand('subtrees chMain01', before, after), 'stale');
  assert.ok(suggestedOrder(rows, state.order, state.chapters).includes('1. Pass 1, the moves: the chapter "Main" [Main]'));
  // audit.json reads the pass strictly.
  const json = (moves: unknown) => JSON.stringify({ ...state, chapters: { chMain01: { depth: 2, moves }, chSide01: { depth: 0 } } });
  assert.equal(parseAuditState(json({ state: 'done', batch: 'x' })).ok, true);
  assert.deepEqual(parseAuditState(json({ state: 'closed' })), { ok: false, errors: ['chapters.chMain01.moves.state must be todo, open or done'] });
  // status: which pass is next, in its first line and its list.
  const now = Date.parse('2026-11-30T12:00:00Z');
  const base: StatusIn = { study: 'Test', sid: 'Study001', lists: [], gate: { open: true, scope: 'x', left: 0 }, lock: { state: 'none' }, lockMine: false, next: [{ pass: 1, cid: 'chMain01', chapter: 'Main', line: '', single: 3 }, { pass: 2, cid: 'chSide01', chapter: 'Side', line: '', single: 1 }], behind: 0, now };
  assert.equal(statusOf(base).line, 'Test: work: pass 1 (the moves) of the chapter "Main"');
  assert.equal(statusOf({ ...base, next: [{ pass: 2, cid: 'chMain01', chapter: 'Main', line: '1. d4 d5', single: 2 }] }).line, 'Test: work: pass 2 (the structure) of 1. d4 d5');
  assert.ok(statusText(statusOf(base)).includes('  1. pass 1 (the moves) of the chapter "Main" (3 single-move in the chapter): ChessDB not explored in the last 7 days\n  2. pass 2 (the structure) of the chapter "Side" (1 single-move)'), statusText(statusOf(base)));
});

// ---- The commands ----

const script = new URL('../../../scripts/audit/audit.ts', import.meta.url).pathname;

test('the commands: steps reads a batch folder\'s log', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-steps-'));
  try {
    writeFileSync(join(dir, 'steps.log'), '2026-11-30T10:00:00Z begin moves\n2026-11-30T10:42:00Z end moves\n');
    const out = spawnSync(process.execPath, [script, 'steps', dir], { encoding: 'utf8' });
    assert.equal(out.status, 0, out.stderr);
    assert.ok(out.stdout.startsWith('Where the time went: 42 min from the first step to the last line logged.\n  moves                      42 min  100%'), out.stdout);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
