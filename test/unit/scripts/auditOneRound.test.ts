// What the four batches of 2026-11-29 asked of the audit's tools (PLAN.md §5.230), on lines of the
// owner's own 1.Nc3 repertoire with made-up games and measures: the walk past the study's moves (one
// run of the judge names every reply it would drill, the readers' only moves among them), one verdict
// for a reply wherever it stands (each move of ours counted at the reach where it is met), the screen's
// and the lint's gap between two winning moves read as no finding, every failing card of the deck
// check named, and "~" in a comma list of folders.
//
// Controls run on this file (2026-11-30), each undone after it failed the test named:
// - walkBeyond never going below our first move (NEXT_THREE set to 1) → "the walk past the study's moves";
// - walkBeyond leaving out the likely replies under the bar at a line's end → the same test;
// - frontiersOf keeping a reply a comment line has → the same test;
// - countedHardest counting every move at the reply's own reach → "one reply, one verdict";
// - judgeCheck counting only a common reply not in the chapter as a miss → "the walk past the study's moves";
// - screenMark ignoring our move's own score → "two winning moves";
// - resultsText cutting the findings with the details → "the deck check names every failing card";
// - folderList leaving "~/" as it is → "a comma list of folders".
import { after, before, test } from 'node:test';
import { HARD_REACH_BEFORE as BAR_BEFORE, setHardBar as setBar } from '../../../scripts/audit/difficulty.ts';
import assert from 'node:assert/strict';
import { Chess, type Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import type { CompactExplorer } from '../../../src/core/explorer/providers.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import type { Chapter } from '../../../src/core/study/model.ts';
import { frontiersOf, walkBeyond } from '../../../scripts/audit/beyond.ts';
import { folderList } from '../../../scripts/audit/cachestore.ts';
import { commentInventory, graftComments } from '../../../scripts/audit/commentlines.ts';
import { classOf, type Measure, type MoveRow } from '../../../scripts/audit/difficulty.ts';
import { inventory, type Inventory, type Row } from '../../../scripts/audit/inventory.ts';
import { countedHardest, judgeCheck, judgeCheckText, judgeRows, judgeRowText, screenMark } from '../../../scripts/audit/judge.ts';
import { resultsText } from '../../../scripts/audit/state.ts';
import { lineOf, nodeAtSans, sansOf } from '../../../scripts/audit/study.ts';
import { positionKeyOf } from '../../../src/core/chess/positionKey.ts';

// These fixtures were made at the hard bar of 1 in 20,000 (before PLAN.md §5.240), and the walk went down to it: what they
// test is not the bar, so they run at 1 in 20,000 (the walk's floor is the bar itself since §5.241).
before(() => setBar(BAR_BEFORE));
after(() => setBar());

const pgn = (name: string, movetext: string) => `[Event "Test: ${name}"]\n[StudyName "Test"]\n[ChapterName "${name}"]\n[Orientation "white"]\n\n${movetext} *\n`;
function chapter(movetext: string): Chapter {
  const parsed = parseChapterFile(pgn('Jobava', movetext), 'chJobava');
  if (!parsed.ok) throw new Error(parsed.reason);
  assert.deepEqual(parsed.notes, [], 'the test’s own PGN is legal');
  return parsed.chapter;
}
const posAfter = (line: string): Position => {
  const pos = Chess.default();
  for (const san of sansOf(line)) pos.play(parseSan(pos, san)!);
  return pos;
};
const fenAfter = (line: string) => makeFen(posAfter(line).toSetup());
function gamesOf(table: Record<string, [number, Record<string, number>]>): (fen: string) => CompactExplorer | undefined {
  const byFen = new Map(Object.entries(table).map(([line, v]) => [fenAfter(line), v]));
  return (fen) => {
    const hit = byFen.get(fen);
    return hit ? { total: hit[0], white: hit[0], draws: 0, black: 0, moves: Object.entries(hit[1]).map(([san, n]) => ({ uci: '', san, white: n, draws: 0, black: 0, games: n })) } : undefined;
  };
}

// The batch catchup-nf6-bf5's line, as its second reader found it: 11... g5 (7%) at a drilled position, in no line, and 12. Bxg5 the only move.
const WAY = '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 c6 5. Nf3 e6 6. Ne5 Nbd7 7. g4 Bg6 8. h4 Nxe5 9. dxe5 Ne4 10. Nxe4 Bxe4 11. f3';
const MAIN = `${WAY} { (11... Be7 12. fxe4) } 11... Qa5+ 12. c3 { (12... O-O-O 13. fxe4) }`;
const GAMES: Record<string, [number, Record<string, number>]> = {
  // Reach 1 in 1,000 at 11. f3.
  '1. Nc3': [100000, { d5: 50000 }],
  '1. Nc3 d5 2. d4': [50000, { Nf6: 25000 }],
  '1. Nc3 d5 2. d4 Nf6 3. Bf4': [25000, { Bf5: 5000 }],
  '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3': [5000, { c6: 2000 }],
  '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 c6 5. Nf3': [2000, { e6: 1000 }],
  '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 c6 5. Nf3 e6 6. Ne5': [1000, { Nbd7: 400 }],
  '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 c6 5. Nf3 e6 6. Ne5 Nbd7 7. g4': [400, { Bg6: 200 }],
  '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 c6 5. Nf3 e6 6. Ne5 Nbd7 7. g4 Bg6 8. h4': [200, { Nxe5: 100 }],
  '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 c6 5. Nf3 e6 6. Ne5 Nbd7 7. g4 Bg6 8. h4 Nxe5 9. dxe5': [100, { Ne4: 100 }],
  '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 c6 5. Nf3 e6 6. Ne5 Nbd7 7. g4 Bg6 8. h4 Nxe5 9. dxe5 Ne4 10. Nxe4': [100, { Bxe4: 100 }],
  // 11... g5 7% (1 in 14,286), 11... Qb6 8% (1 in 12,500), 11... Bxc2 6% (1 in 16,667), 11... Bf5 3% (under the bar), 11... Be7 is in the comment.
  [WAY]: [10000, { 'Qa5+': 4800, Be7: 1300, Qb6: 800, g5: 700, Bxc2: 600, Bf5: 300 }],
  // At the line's end: 12... Bg6 (10%, 1 in 20,833) is under the bar and likely all the same.
  [`${WAY} Qa5+ 12. c3`]: [4800, { 'O-O-O': 2000, Qb6: 1000, g5: 700, Bg6: 480 }],
  // The comment lines' ends and the line's end.
  [`${WAY} Be7 12. fxe4`]: [1300, { dxe4: 1300 }],
  [`${WAY} Qa5+ 12. c3 O-O-O 13. fxe4`]: [2000, { dxe4: 2000 }],
  // Below the walk's moves: after 11... Qb6 12. fxe4 nearly everyone takes on b2, and then our move is hard.
  [`${WAY} Qb6 12. fxe4`]: [800, { Qxb2: 736, dxe4: 64 }],
  [`${WAY} g5 12. Bxg5`]: [700, { 'Qa5+': 420, h6: 280 }],
  [`${WAY} Bxc2 12. Qxc2`]: [600, { Bb4: 600 }],
  // Where the walk goes on (fewer than three of our moves down) and finds nothing more.
  [`${WAY} Qb6 12. fxe4 Qxb2 13. exd5`]: [0, {}],
  [`${WAY} Bxc2 12. Qxc2 Bb4 13. Kf2`]: [0, {}],
  [`${WAY} Qa5+ 12. c3 Qb6 13. fxe4`]: [0, {}],
  [`${WAY} Qa5+ 12. c3 g5 13. Bxg5`]: [0, {}],
  [`${WAY} Qa5+ 12. c3 O-O-O 13. fxe4 dxe4 14. Qb3`]: [0, {}],
  [`${WAY} Be7 12. fxe4 dxe4 13. Qxd8+`]: [0, {}],
};
// The measure's engine's best move after each reply, and the measure's expected loss on it.
const BEST: Record<string, string> = {
  [`${WAY} g5`]: 'Bxg5',
  [`${WAY} Qb6`]: 'fxe4',
  [`${WAY} Qb6 12. fxe4 Qxb2`]: 'exd5',
  [`${WAY} Qb6 12. fxe4 dxe4`]: 'Qd4',
  [`${WAY} Bxc2`]: 'Qxc2',
  [`${WAY} Bxc2 12. Qxc2 Bb4`]: 'Kf2',
  [`${WAY} Qa5+ 12. c3 g5`]: 'Bxg5',
  [`${WAY} Qa5+ 12. c3 Qb6`]: 'fxe4',
  [`${WAY} Qa5+ 12. c3 Bg6`]: 'h5',
  [`${WAY} Be7 12. fxe4 dxe4`]: 'Qxd8+',
  [`${WAY} Qa5+ 12. c3 O-O-O 13. fxe4 dxe4`]: 'Qb3',
};
const LOSS: Record<string, number> = { h5: 0.3, Bxg5: 5.9, exd5: 6.4, fxe4: 0.5, Qxc2: 0.1, Kf2: 1, Qd4: 0.5, 'Qxd8+': 0.2, Qb3: 1.2, c3: 1, f3: 0.3 };
const measure: Measure & { asked: string[] } = {
  asked: [],
  engine: () => Promise.resolve('fake'),
  rate(_pos, _before, ours) {
    this.asked.push(ours);
    const loss = LOSS[ours] ?? 0.5;
    return Promise.resolve({ pFind: 0.6, expLoss: loss, cls: classOf(loss), ours: 76, behind: 0, natural: [] });
  },
};
const bestByFen = new Map(Object.entries(BEST).map(([line, san]) => [fenAfter(line), san]));
const prefix = sansOf(WAY);

async function judged(movetext: string) {
  const c = chapter(movetext);
  const games = gamesOf(GAMES);
  const inv = inventory([c], c, prefix, games);
  const ci = commentInventory([c], c, prefix, games);
  inv.comments = { rows: ci.rows, unknown: ci.unknown };
  const g = graftComments(c, prefix);
  const continued = new Set<string>();
  const frontiers = frontiersOf([...inv.rows, ...ci.rows], (p) => nodeAtSans(g.chapter, p) !== undefined, (p) => p.some((_, i) => g.origin.has(p.slice(0, i + 1).join(' '))));
  measure.asked = [];
  const beyond = await walkBeyond({
    chapter: g.chapter,
    frontiers,
    games: (fen) => Promise.resolve(games(fen)),
    best: (pos) => Promise.resolve(bestByFen.get(makeFen(pos.toSetup()))),
    measure,
    continued: (pos) => continued.has(positionKeyOf(pos)),
  });
  // The chapter's own moves and the comment lines', rated as difficulty rates them.
  const moves: MoveRow[] = [];
  for (const path of [[...prefix, 'Qa5+', 'c3'], [...prefix, 'Be7', 'fxe4'], [...prefix, 'Qa5+', 'c3', 'O-O-O', 'fxe4']]) {
    const loss = LOSS[path.at(-1)!] ?? 0.5;
    moves.push({ path, line: lineOf(g.chapter, path), pFind: 0.8, expLoss: loss, cls: classOf(loss), ours: 70, behind: 0, natural: [] });
  }
  const rows = judgeRows({ inv, comments: ci.rows, hardest: new Map(), moves: [...moves, ...beyond.rows], beyond: beyond.replies, has: (p) => nodeAtSans(c, p) !== undefined, next: (p) => nodeAtSans(c, p)?.node.children[0]?.san, lineOf: (p) => lineOf(g.chapter, p) });
  return { c, inv, beyond, rows };
}

test("the walk past the study's moves: one run names every reply the judge would drill, the reader's only move among them, through to where our move is easy", async () => {
  const { c, beyond, rows } = await judged(MAIN);
  assert.deepEqual(beyond.unknown, []);
  // Where it met each reply, and our move after it: the reader's 11... g5 12. Bxg5 first among them.
  const walked = rows.filter((r) => r.stand === 'not in the chapter');
  assert.deepEqual(walked.map((r) => [r.line, r.beyond?.met, r.beyond?.ours, r.verdict]), [
    [`${WAY} Qb6`, 'drilled', 'fxe4', 'drill: hard to find'],
    [`${WAY} Qb6 12. fxe4 Qxb2`, 'beyond', 'exd5', 'drill: hard to find'],
    [`${WAY} g5`, 'drilled', 'Bxg5', 'drill: hard to find'],
    [`${WAY} Bxc2`, 'drilled', 'Qxc2', 'clickable'],
    [`${WAY} Bxc2 12. Qxc2 Bb4+`, 'beyond', 'Kf2', 'clickable'],
    [`${WAY} Qa5+ 12. c3 Qb6`, 'line end', 'fxe4', 'clickable'],
    [`${WAY} Qa5+ 12. c3 g5`, 'line end', 'Bxg5', 'drill: hard to find'],
    [`${WAY} Qa5+ 12. c3 Bg6`, 'line end', 'h5', 'clickable'],
    [`${WAY} Qa5+ 12. c3 O-O-O 13. fxe4 dxe4`, 'comment end', 'Qb3', 'clickable'],
    [`${WAY} Be7 12. fxe4 dxe4`, 'comment end', 'Qxd8+', 'clickable'],
  ]);
  // 11... Qb6: our first move is easy; the hard one is two moves down, behind 12... Qxb2 (92%, met 1 in 13,587): it counts, so the walk went below.
  const qb6 = rows.find((r) => r.line === `${WAY} Qb6`)!;
  assert.equal(qb6.hardest?.path.at(-1), 'exd5');
  // 11... Bf5 (3%, 1 in 33,333) is under the bar; below 12... dxe4 (8%, 1 in 156,250) nothing is walked.
  assert.ok(!rows.some((r) => r.line.endsWith('11... Bf5')));
  assert.ok(measure.asked.includes('Kf2') && !measure.asked.includes('Qd4'));
  const text = judgeRowText(rows.find((r) => r.line === `${WAY} g5`)!);
  assert.ok(text.includes(`NOT IN THE CHAPTER (7.0% at its position), at a drilled position, in no comment line: our move Bxg5 (the measure's engine's best), measured: DRILL ${WAY} g5 12. Bxg5`), text);
  assert.ok(judgeRowText(rows.find((r) => r.line === `${WAY} Qa5+ 12. c3 Qb6`)!).includes("at the line's last move, in no comment line: our move fxe4 (the measure's engine's best), measured: a likely reply in no line: show it in the comment at its position with our move, (12... Qb6 13. fxe4)"));
  // The check: every reply the judge would drill is a miss at once, not one a round.
  const check = judgeCheck(rows, []);
  assert.equal(check.ok, false);
  assert.deepEqual(check.notInChapter.map((r) => r.line), [`${WAY} Qb6`, `${WAY} Qb6 12. fxe4 Qxb2`, `${WAY} g5`, `${WAY} Qa5+ 12. c3 g5`]);
  // 12... Bg6 is 10% but reached under 1 in 20,000: under the floor of the likely replies (§5.242), counted only.
  assert.deepEqual(check.likely.map((r) => r.line), [`${WAY} Qa5+ 12. c3 Qb6`], 'at the chapter\'s own line end only: a comment line shows one continuation');
  assert.deepEqual(check.likelyFloor, { oneIn: 20000, under: 1 });
  assert.ok(judgeCheckText(check, c).includes("SAY   likely replies (10% or more, reached 1 in 20,000 or more) at a line's last move in no line (or beside the drilled replies at a position, §5.243): 1 (1 rarer left out, under audit.json's likely.oneIn)"), judgeCheckText(check, c));
  // Control: with no floor to speak of, both.
  assert.deepEqual(judgeCheck(rows, [], undefined, { likelyOneIn: 1e9 }).likely.map((r) => r.line), [`${WAY} Qa5+ 12. c3 Qb6`, `${WAY} Qa5+ 12. c3 Bg6`]);
  const said = judgeCheckText(check, c);
  assert.ok(said.includes('MISS  replies not in the chapter the judge would drill: 4'), said);
  assert.ok(said.includes(`        ${WAY} g5 12. Bxg5 (7.0%, 1 in 14,286): drill: hard to find; hard, expected loss 5.9 on Bxg5; at a drilled position`), said);
  assert.ok(said.includes('; show (12... Qb6 13. fxe4)'), said);
  // Drilled as the judge names them, the check is met: one round.
  const done = await judged(`${WAY} { (11... Be7 12. fxe4 dxe4 13. Qxd8+) } 11... Qa5+ (11... g5 12. Bxg5) (11... Qb6 12. fxe4 Qxb2 13. exd5) 12. c3 { (12... O-O-O 13. fxe4 dxe4 14. Qb3) (12... Qb6 13. fxe4) (12... Bg6 13. h5) } 12... g5 13. Bxg5`);
  const again = judgeCheck(done.rows, []);
  assert.deepEqual([again.notInChapter, again.inComment], [[], []]);
  assert.equal(again.ok, true);
});

test('one reply, one verdict wherever it stands: each move of ours counted at the reach where it is met', () => {
  // catchup-nf6-bf5: 8... Qb2 (26%, 1 in 10,297) was drilled for 10. Qc1 (hard 14.2) behind 9... Kd8 (40%, 1 in 25,742), which was then a cut.
  const at = '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 e6 5. Nf3 c5 6. Nb5 Qa5+ 7. b4 Qxb4+ 8. c3';
  const qb2 = [...sansOf(at), 'Qb2'];
  const kd8 = [...qb2, 'Nc7+', 'Kd8'];
  const moves: MoveRow[] = [
    { path: [...qb2, 'Nc7+'], line: '', pFind: 0.9, expLoss: 0.4, cls: 'easy', ours: 80, behind: 0, natural: [] },
    { path: [...kd8, 'Qc1'], line: `${at} Qb2 9. Nc7+ Kd8 10. Qc1`, pFind: 0.05, expLoss: 14.2, cls: 'hard', ours: 80, behind: 0, natural: [] },
  ];
  const reply = (san: string, share: number, reachAll: number) => ({ san, share, games: 100, reach: reachAll, reachAll, ours: [], below: 1, single: true, common: false, owner: false, comment: '' });
  const row = (path: string[], r: ReturnType<typeof reply>): Row => ({ chapter: 'Jobava', path, line: '', games: 400, reach: 0, reachAll: 0, replies: [r], uncovered: [] });
  const drilledInv: Inventory = { rows: [row(sansOf(at), reply('Qb2', 0.26, 1 / 10297)), row([...qb2, 'Nc7+'], reply('Kd8', 0.4, 1 / 25742))], unknown: [] };
  const inComment = { at: sansOf(at), line: at, text: '(8... Qb2 9. Nc7+ Kd8 10. Qc1)' };
  const commentRows = drilledInv.rows.map((r) => ({ ...r, replies: r.replies.map((x) => ({ ...x, inComment })) }));
  const common = { hardest: new Map<string, MoveRow>(), next: () => undefined, lineOf: (p: readonly string[]) => p.join(' ') };
  const drilled = judgeRows({ ...common, inv: drilledInv, moves, has: () => true });
  const shown = judgeRows({ ...common, inv: { rows: [], unknown: [] }, comments: commentRows, moves, has: () => false });
  const verdicts = (rows: typeof drilled) => rows.map((r) => [r.path.at(-1), r.verdict]);
  assert.deepEqual(verdicts(drilled), [['Qb2', 'clickable'], ['Kd8', 'clickable']]);
  assert.deepEqual(verdicts(shown), verdicts(drilled), 'the same verdicts in a comment');
  const text = judgeRowText(drilled[0]!);
  assert.ok(text.includes(`COUNTED AT ITS OWN REACH: ${at} Qb2 9. Nc7+ Kd8 10. Qc1 (hard 14.2) is met 1 in 25,742 games, after `), text);
  // The old count, at the reply's own reach, drilled 8... Qb2 for it.
  const old = countedHardest(qb2, 1 / 10297, moves, () => 1 / 10297);
  assert.equal(old.cls, 'hard');
  // A hard move met often enough still counts: 9... Kd8 at 1 in 15,000.
  const often = countedHardest(qb2, 1 / 10297, moves, (p) => (p.join(' ') === kd8.join(' ') ? 1 / 15000 : undefined));
  assert.equal(often.hardest?.path.at(-1), 'Qc1');
  assert.equal(often.cls, 'hard');
  // A mid move needs 1 in 5,000.
  const mid = countedHardest(qb2, 1 / 3000, [{ ...moves[1]!, expLoss: 4, cls: 'mid' }], () => 1 / 6000);
  assert.equal(mid.cls, 'easy');
});

test('two winning moves: a gap at the fixed node count is no finding when ours wins by two pawns or more', () => {
  // catchup-nf6-bf5: 12. c3 +3.61 against 12. Kf2 +4.96 at a million nodes, 0.12 apart at depth 22.
  assert.equal(screenMark(135, 361), 'WON');
  assert.equal(screenMark(135, 199), 'FLAG');
  assert.equal(screenMark(30, 250), 'WON');
  assert.equal(screenMark(30), 'NEAR');
  assert.equal(screenMark(10, 500), '');
});

test('the deck check names every failing card, however many cards come before it', () => {
  const cards = Array.from({ length: 34 }, (_, i) => `  #${i + 1} a card: sensible moves …`);
  const error = 'ERROR #12 3c. Bd3 against ...h6: the main line leaves the repertoire at Bd3 Bxd3 cxd3 e6 O-O: it plays e4 here';
  const text = resultsText([{ name: 'the idea deck', ok: false, text: '1 errors, 0 warnings', findings: [error], details: cards }]);
  assert.ok(text.startsWith(`MISS  the idea deck: 1 errors, 0 warnings\n        ${error}\n          #1 a card`), text);
  assert.ok(text.includes('… 9 more (--all)'), text);
  assert.ok(resultsText([{ name: 'x', ok: true, text: 't', details: cards }], true).includes('#34'));
});

test('a comma list of folders: "~/" expanded in each, a folder that is not there refused', () => {
  const there = new Set(['/home/me/cache/a', '/home/me/cache/b', '/srv/c']);
  assert.deepEqual(folderList('/home/me/cache/a,~/cache/b, /srv/c', '/home/me', (d) => there.has(d)), { dirs: ['/home/me/cache/a', '/home/me/cache/b', '/srv/c'], missing: [] });
  assert.deepEqual(folderList('~/cache/a,~/cache/x,~other/y', '/home/me', (d) => there.has(d)).missing, ['/home/me/cache/x', '~other/y']);
  assert.deepEqual(folderList('~', '/home/me', () => true).dirs, ['/home/me']);
});
