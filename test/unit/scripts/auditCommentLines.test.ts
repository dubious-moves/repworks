// The replies that stand only in a comment, judged like the drilled ones (PLAN.md §5.226): the gap
// the batch "a6-c6-again" (2026-11-28) found in audit.ts judge, which read the tree and never the
// clickable lines, nor what is played at a line's last move. On made-up chapters: which lines are
// put in as moves, their shares and reach by the inventory's own count, the measure over them (a
// hard move in a clickable line does not make the drilled reply above it hard), the judge's rows
// with where each reply stands, rejudge marking and listing them, and the two tools naming each
// other's finding on one line.
//
// Controls run on this file (2026-11-29), each undone after it failed the test named:
// - graftComments taking a move of ours where the chapter plays another → "the lines put in" (and the two after it);
// - graftComments putting in a plan (passes) → the same tests;
// - the hardest of a drilled reply counted over the comment lines' moves too → "the measure over the comment lines, and the judge";
// - judgeRows keeping a reply that is in a comment among the ones "not in the chapter" → the same test;
// - the line ends given no row → "the lines put in", "the inventory of the comments" and "the measure … and the judge";
// - rejudged not marking a listed reply that stands in a comment today → "rejudge".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import type { CompactExplorer } from '../../../src/core/explorer/providers.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import type { Chapter } from '../../../src/core/study/model.ts';
import { commentInventory, commentPositions, graftComments, measureWithComments } from '../../../scripts/audit/commentlines.ts';
import { classOf, type Measure } from '../../../scripts/audit/difficulty.ts';
import { commentsText, inventory } from '../../../scripts/audit/inventory.ts';
import { judgeRows, judgeRowText, judgeWord, linePlaces, nameClickables, rejudgedText, type JudgeRow } from '../../../scripts/audit/judge.ts';
import { rejudgeSubtree } from '../../../scripts/audit/rejudge.ts';
import { lineOf, nodeAtSans, sansOf, visits } from '../../../scripts/audit/study.ts';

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

// The chapter: 3...Nf6 4. Bg5 drilled, 2...c6 ending in a "transposes to" note, and the replies elsewhere only in comments.
const MAIN = [
  '1. d4 d5 2. c4 e6 (2... c6 3. Nf3 { transposes to 1. d4 d5 2. c4 e6 3. Nc3 }) 3. Nc3',
  '{ Against ...c5, take: (3... c5 4. cxd5 exd5 5. Nf3) (3... dxc4 4. e4) }',
  '3... Nf6 { Or the bishop: (3... Be7 4. Nf3) }',
  '4. Bg5 { (4... Be7 5. e3 O-O 6. Nf3) (4... h6 5. Bxf6 Qxf6 6. e4?! dxe4) (4... Nbd7 5. -- c5) (4... c6 5. e3 (5. Nf3 Be7) 5... Be7) }',
].join(' ');
const GAMES: Record<string, [number, Record<string, number>]> = {
  '1. d4': [100000, { d5: 50000 }],
  '1. d4 d5 2. c4': [50000, { e6: 25000, c6: 10000 }],
  // ...a6 12% is nowhere in the study; ...Be7 15% is in a comment.
  '1. d4 d5 2. c4 e6 3. Nc3': [20000, { Nf6: 10000, c5: 2000, dxc4: 1000, Be7: 3000, a6: 2400 }],
  '1. d4 d5 2. c4 e6 3. Nc3 c5 4. cxd5': [2000, { exd5: 1800 }],
  '1. d4 d5 2. c4 e6 3. Nc3 c5 4. cxd5 exd5 5. Nf3': [1000, { Nc6: 500 }],
  // The line's last move: ...Nbd7 20% (only in a plan) and ...dxc4 12% are in no line.
  '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5': [10000, { Be7: 5000, h6: 500, Nbd7: 2000, c6: 100, dxc4: 1200 }],
  '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3': [5000, { 'O-O': 4000 }],
  '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 h6 5. Bxf6': [500, { Qxf6: 450 }],
  '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 c6 5. e3': [100, { Be7: 50 }],
  // The comment lines' ends (PLAN.md §5.230): what is played after their last move of ours is asked for too.
  '1. d4 d5 2. c4 e6 3. Nc3 dxc4 4. e4': [500, {}],
  '1. d4 d5 2. c4 e6 3. Nc3 Be7 4. Nf3': [1500, {}],
  '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3': [3000, {}],
  '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 dxc4 5. e4': [100, {}],
};
const LOSS: Record<string, number> = { Nf3: 6, e4: 5.5, e3: 4, cxd5: 1, Bxf6: 2, Bg5: 0.5, Nc3: 0.2, c4: 0.1 };
const measure: Measure = { engine: () => Promise.resolve('fake'), rate: (_pos, _before, ours) => Promise.resolve({ pFind: 0.3, expLoss: LOSS[ours] ?? 1, cls: classOf(LOSS[ours] ?? 1), ours: 50, behind: 0, natural: [] }) };
const PREFIX = sansOf('1. d4 d5');

test('the lines put in: the opponent’s moves, ours where nothing follows or the chapter plays it, never what not to play, a plan or a marked move', () => {
  const c = chapter('chMain01', 'Main', MAIN);
  const g = graftComments(c, PREFIX);
  const added = [...g.origin.keys()].map((k) => lineOf(c, k.split(' ')));
  assert.deepEqual(added, [
    '1. d4 d5 2. c4 e6 3. Nc3 c5',
    '1. d4 d5 2. c4 e6 3. Nc3 c5 4. cxd5',
    '1. d4 d5 2. c4 e6 3. Nc3 c5 4. cxd5 exd5',
    '1. d4 d5 2. c4 e6 3. Nc3 c5 4. cxd5 exd5 5. Nf3',
    '1. d4 d5 2. c4 e6 3. Nc3 dxc4',
    '1. d4 d5 2. c4 e6 3. Nc3 dxc4 4. e4',
    // A line on the opponent's move, from the position before it.
    '1. d4 d5 2. c4 e6 3. Nc3 Be7',
    '1. d4 d5 2. c4 e6 3. Nc3 Be7 4. Nf3',
    '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7',
    '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3',
    '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O',
    '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3',
    // Up to the move of ours marked ?!: shown as bad.
    '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 h6',
    '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 h6 5. Bxf6',
    '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 h6 5. Bxf6 Qxf6',
    // The plan (4... Nbd7 5. -- c5) is not a line of moves; the branch (5. Nf3 Be7) is our other move where the line plays 5. e3.
    '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 c6',
    '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 c6 5. e3',
    '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 c6 5. e3 Be7',
  ]);
  assert.deepEqual(g.origin.get(sansOf('1. d4 d5 2. c4 e6 3. Nc3 c5 4. cxd5 exd5').join(' ')), { at: sansOf('1. d4 d5 2. c4 e6 3. Nc3'), line: '1. d4 d5 2. c4 e6 3. Nc3', text: '(3... c5 4. cxd5 exd5 5. Nf3)' });
  // The line ends: 4. Bg5; 3. Nf3 ends in a "transposes to" note, judged where its position continues.
  assert.deepEqual(g.ends.map((e) => lineOf(c, e)), ['1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5']);
  // The chapter given is left as it was.
  assert.equal([...visits(c)].length, 9);
  // A comment above the subtree is not read, nor a line that starts above it.
  assert.equal(graftComments(c, sansOf('1. d4 d5 2. c4 e6 3. Nc3 Nf6')).origin.size, 10);
  // A move of ours the chapter plays is followed, and stays the chapter's: what comes after it in the line is the comment's.
  const follows = chapter('chMain01', 'Main', '1. d4 d5 2. c4 e6 { (2... e6 3. Nc3 Nf6 4. Bg5) } 3. Nc3');
  assert.deepEqual([...graftComments(follows, PREFIX).origin.keys()], [sansOf('1. d4 d5 2. c4 e6 3. Nc3 Nf6').join(' '), sansOf('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5').join(' ')]);
});

test('a line end that another move order reaches: the positions on that way are asked for, and its reach is known', () => {
  // The batch "c5-prep-a" (2026-11-29): 1. Nc3 d5 2. d4 Nf6 3. Bf4 c5 4. e3 cxd4 5. exd4 e6 6. Nb5 ends there, and
  // 2... e6 3. Bf4 c5 4. e3 cxd4 5. exd4 Nf6 reaches the same position; the positions of that order were
  // never asked for, so the inventory said NOT COMPLETE on every run and the line end's reach was "?".
  const c = chapter('chMain01', 'Main', '1. d4 d5 (1... e6 2. c4 d5 3. Nc3 Nf6 4. Bg5) 2. c4 e6 3. Nc3');
  const table: Record<string, [number, Record<string, number>]> = {
    '1. d4': [100000, { d5: 50000, e6: 20000 }],
    '1. d4 d5 2. c4': [50000, { e6: 25000 }],
    '1. d4 e6 2. c4': [20000, { d5: 5000 }],
    '1. d4 d5 2. c4 e6 3. Nc3': [30000, { Nf6: 15000, c5: 6000 }],
  };
  assert.deepEqual(graftComments(c, PREFIX).ends.map((e) => lineOf(c, e)), ['1. d4 d5 2. c4 e6 3. Nc3']);
  const asked = new Set(commentPositions([c], c, PREFIX));
  for (const line of Object.keys(table)) assert.ok(asked.has(fenAfter(line)), line);
  const ci = commentInventory([c], c, PREFIX, gamesOf(table));
  assert.deepEqual(ci.unknown, []);
  const end = ci.rows.find((r) => r.end)!;
  // By its own order 0.5 x 0.5; by the other 0.2 x 0.25.
  assert.ok(Math.abs(end.reach - 0.25) < 1e-12 && Math.abs(end.reachAll - 0.3) < 1e-12, `${end.reach} ${end.reachAll}`);
  // ...Nf6 continues by the other order (elsewhere); ...c5 is in no line.
  assert.deepEqual(end.uncovered.map((m) => [m.san, m.elsewhere]), [['Nf6', true], ['c5', false]]);
});

test('the inventory of the comments: shares and reach as for a drilled reply, the line ends with what no line has', () => {
  const c = chapter('chMain01', 'Main', MAIN);
  const games = gamesOf(GAMES);
  const ci = commentInventory([c], c, PREFIX, games);
  assert.deepEqual(ci.unknown, []);
  // Every position it reads is one it asks for.
  const asked = new Set(commentPositions([c], c, PREFIX));
  for (const line of Object.keys(GAMES).filter((l) => l !== '1. d4' && !l.endsWith('dxc4 5. e4'))) assert.ok(asked.has(fenAfter(line)), line);
  const reply = (line: string) => {
    const path = sansOf(line);
    return ci.rows.find((r) => r.path.join(' ') === path.slice(0, -1).join(' '))?.replies.find((x) => x.san === path.at(-1));
  };
  // Reach over the study's orders to the commented position (0.5 x 0.5 x 0.5 after 4. Bg5), then along the line as written.
  assert.ok(Math.abs(reply('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7')!.reachAll - 0.125 * 0.5) < 1e-12);
  assert.ok(Math.abs(reply('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O')!.reachAll - 0.125 * 0.5 * 0.8) < 1e-12);
  assert.equal(reply('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7')!.inComment?.text, '(4... Be7 5. e3 O-O 6. Nf3)');
  // Only the replies in comments: the drilled 3...Nf6 is the inventory's own.
  assert.equal(reply('1. d4 d5 2. c4 e6 3. Nc3 Nf6'), undefined);
  assert.deepEqual(inventory([c], c, PREFIX, games).rows.flatMap((r) => r.replies.map((x) => x.san)), ['e6', 'c6', 'Nf6'], 'the inventory of the tree is as before');
  // The line end keeps what no line has; so does every row now, for the walk past the study's moves (§5.230), and the comment lines' ends get rows of their own.
  const end = ci.rows.find((r) => r.end && !r.commentEnd)!;
  assert.equal(end.line, '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5');
  assert.deepEqual(end.uncovered.map((m) => m.san), ['Nbd7', 'dxc4']);
  assert.deepEqual(ci.rows.find((r) => r.line === '1. d4 d5 2. c4 e6 3. Nc3')?.uncovered.map((m) => m.san), ['a6'], 'a drilled position with a comment reply: what neither has');
  assert.deepEqual(ci.rows.filter((r) => r.commentEnd).map((r) => r.line), [
    '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3',
    '1. d4 d5 2. c4 e6 3. Nc3 c5 4. cxd5 exd5 5. Nf3',
    '1. d4 d5 2. c4 e6 3. Nc3 dxc4 4. e4',
    '1. d4 d5 2. c4 e6 3. Nc3 Be7 4. Nf3',
  ]);
  const text = commentsText({ rows: ci.rows, unknown: [] });
  assert.ok(text.includes('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 (a line end) | 10,000 games | 1 in 8'), text);
  assert.ok(text.includes("1. d4 d5 2. c4 e6 3. Nc3 c5 4. cxd5 exd5 5. Nf3 (a comment line's end) | 1,000 games"), text);
  assert.ok(text.includes('in no line: Nbd7 20% 2000g, dxc4 12% 1200g'), text);
  assert.ok(!text.includes('in no line: a6'), 'inside the tree only the line ends say what no line has');
  assert.ok(text.includes("in comments: 10 replies; line ends 1 and comment lines' ends 4, 2 position(s) with a reply of 10% or more that no line has"), text);
  // A position it can't see is said.
  const partial = { ...GAMES };
  delete partial['1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5'];
  const cut = commentInventory([c], c, PREFIX, gamesOf(partial));
  assert.equal(cut.unknown.length, 1);
  assert.ok(commentsText({ rows: cut.rows, unknown: cut.unknown }).includes('NOT COMPLETE'));
});

test('the measure over the comment lines, and the judge: where each reply stands, the same verdict as for a drilled one', async () => {
  const c = chapter('chMain01', 'Main', MAIN);
  const games = gamesOf(GAMES);
  const m = await measureWithComments(measure, c, PREFIX);
  assert.ok(m.rows.some((r) => r.inComment) && m.rows.some((r) => !r.inComment));
  // A drilled reply's hardest is over the chapter's own moves: 6. Nf3 (hard) in a clickable line below 4. Bg5 does not make 3...Nf6 hard.
  const hardestOf = (rs: typeof m.replies, line: string) => rs.find((r) => r.path.join(' ') === sansOf(line).join(' '))?.hardest;
  assert.equal(hardestOf(m.replies, '1. d4 d5 2. c4 e6 3. Nc3 Nf6')?.path.at(-1), 'Bg5');
  assert.equal(m.replies.length, 3, 'the drilled replies only');
  assert.equal(hardestOf(m.commentReplies, '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7')?.path.at(-1), 'Nf3');
  assert.equal(hardestOf(m.commentReplies, '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 c6')?.cls, 'mid');

  const inv = inventory([c], c, PREFIX, games);
  const ci = commentInventory([c], c, PREFIX, games);
  const rows = judgeRows({ inv, comments: ci.rows, hardest: new Map([...m.replies, ...m.commentReplies].map((r) => [r.path.join(' '), r.hardest])), has: (p) => nodeAtSans(c, p) !== undefined, next: (p) => nodeAtSans(c, p)?.node.children[0]?.san, lineOf: (p) => lineOf(c, p) });
  const by = (line: string) => rows.find((r) => r.line === line)!;
  assert.deepEqual(rows.filter((r) => r.stand === 'in a comment').map((r) => [r.line, r.verdict]), [
    ['1. d4 d5 2. c4 e6 3. Nc3 c5', 'drill: common'],
    ['1. d4 d5 2. c4 e6 3. Nc3 dxc4', 'drill: hard to find'],
    ['1. d4 d5 2. c4 e6 3. Nc3 Be7', 'drill: common'],
    ['1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7', 'drill: common'],
    ['1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 h6', 'clickable'],
    ['1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 c6', 'drill: mid, reached often enough'],
    ['1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O', 'drill: common'],
    // The recapture nearly everyone plays, reached 1 in 178 games: common by the letter; top down it rides in the line of ...h6.
    ['1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 h6 5. Bxf6 Qxf6', 'drill: common'],
    ['1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 c6 5. e3 Be7', 'drill: common'],
    ['1. d4 d5 2. c4 e6 3. Nc3 c5 4. cxd5 exd5', 'drill: common'],
  ]);
  // Not in the chapter: ...a6 at a drilled position, and at the line's last move what no line has; ...Be7 is in a comment, so not among them.
  assert.deepEqual(rows.filter((r) => r.stand === 'not in the chapter').map((r) => [r.line, r.end ?? false, r.verdict]), [
    ['1. d4 d5 2. c4 e6 3. Nc3 a6', false, 'drill: common'],
    ['1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Nbd7', true, 'drill: common'],
    ['1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 dxc4', true, 'drill: common'],
    // At a comment line's last move too (§5.230).
    ['1. d4 d5 2. c4 e6 3. Nc3 c5 4. cxd5 exd5 5. Nf3 Nc6', true, 'drill: common'],
  ]);
  const text = judgeRowText(by('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 c6'));
  assert.ok(text.includes('| in a comment       |'), text);
  assert.ok(text.includes('        IN A COMMENT on 1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5: (4... c6 5. e3 (5. Nf3 Be7) 5... Be7)'), text);
  assert.ok(text.includes('hardest e3 (found by 30%)'), text);
  assert.ok(judgeRowText(by('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Nbd7')).includes("NOT IN THE CHAPTER (20.0% at its position), at the line's last move and in no comment line: before it is added anywhere"));
  // Top down: a reply inside a line whose first reply the judge makes a clickable line rides in it.
  assert.equal(by('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 c6 5. e3 Be7').under, undefined);
  // ...h6's answer has an expected loss of 2.0, within 1 of mid at a reach where mid is drilled: unclear, with an easy answer,
  // so a clickable line (§5.240); the common recapture below it rides in that line top down (the owner, 2026-11-30; §5.242):
  // until §5.242 the readings differed and both were drilled.
  const h6 = by('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 h6');
  assert.deepEqual(h6.easyUnclear, ['expected loss 2.0 on Bxf6, within 1 of mid (3), and a mid reply is drilled from 1 in 5,000']);
  assert.deepEqual([h6.unclear, h6.drill, h6.carries], [undefined, false, 0]);
  const qxf6 = by('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 h6 5. Bxf6 Qxf6');
  assert.deepEqual([qxf6.under, qxf6.drill, qxf6.rides?.head, qxf6.rides?.before], ['1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 h6', false, '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 h6', 'drill: common']);

  // The two tools on one line: clickables' word on the judge's row, the judge's on clickables' line.
  const at = nodeAtSans(c, sansOf('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5'))!;
  const up = nodeAtSans(c, sansOf('1. d4 d5 2. c4 e6 3. Nc3 Nf6'))!;
  const text4 = at.node.comments[0]!;
  const places = linePlaces(text4, at.path, at.pos, up.pos);
  assert.deepEqual(places.map((p) => [p.index, p.path.length - p.start.length]), [[0, 4], [1, 5], [2, 3], [3, 3], [4, 2]]);
  const named: JudgeRow[] = rows.map((r) => ({ ...r }));
  nameClickables(named, [{ at: at.path, places, findings: [{ kind: 'UNLIKELY', line: 1 }, { kind: 'LATER', line: 1 }, { kind: 'ABSENT', san: 'Nbd7' }] }]);
  const nb = (line: string) => named.find((r) => r.line === line)!;
  assert.equal(nb('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 h6').clickables, 'UNLIKELY');
  assert.equal(nb('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 h6 5. Bxf6 Qxf6').clickables, 'UNLIKELY', 'the line it stands in');
  assert.equal(nb('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7').clickables, 'ok');
  assert.equal(nb('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Nbd7').clickables, 'ABSENT');
  assert.equal(nb('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 dxc4').clickables, undefined);
  assert.equal(nb('1. d4 d5 2. c4 e6 3. Nc3 c5').clickables, undefined, 'its comment was not given');
  assert.ok(judgeRowText(nb('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 h6')).includes('(clickables: UNLIKELY)'));
  // ...h6 is a clickable line (unclear, easy answer) and the recapture rides in it (§5.242): its line is no DRILL.
  assert.deepEqual(places.map((p) => judgeWord(rows, p)), ['DRILL', 'clickable', undefined, 'DRILL', undefined]);
});

test('rejudge: a listed reply that stands in a comment today is marked, the replies in today’s comments the judge would drill are listed, and those gone from the comments', async () => {
  const before = chapter('chMain01', 'Main', '1. d4 d5 2. c4 e6 3. Nc3 Nf6 (3... c5 4. cxd5 exd5 5. Nf3) 4. Bg5 { (4... c6 5. e3 Be7) (4... dxc4 5. e4) }');
  const now = chapter('chMain01', 'Main', '1. d4 d5 2. c4 e6 3. Nc3 { Against ...c5, take: (3... c5 4. cxd5 exd5 5. Nf3) } 3... Nf6 4. Bg5 { (4... c6 5. e3 Be7) }');
  const made = (await rejudgeSubtree({ chapters: [now], chapter: now, before, line: PREFIX, games: gamesOf(GAMES), measure }))!;
  assert.equal(made.unknown, 0);
  assert.deepEqual(made.missing.map((m) => [m.row.line, m.comment?.line]), [
    ['1. d4 d5 2. c4 e6 3. Nc3 c5', '1. d4 d5 2. c4 e6 3. Nc3'],
    ['1. d4 d5 2. c4 e6 3. Nc3 c5 4. cxd5 exd5', '1. d4 d5 2. c4 e6 3. Nc3'],
  ]);
  assert.ok(rejudgedText(made.missing[0]!).includes('   IN A COMMENT today, on 1. d4 d5 2. c4 e6 3. Nc3: (3... c5 4. cxd5 exd5 5. Nf3)'), rejudgedText(made.missing[0]!));
  assert.equal(made.inComments?.replies, 4);
  assert.deepEqual(made.inComments?.drills.map((m) => [m.row.line, m.row.verdict]), [
    ['1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 c6', 'drill: mid, reached often enough'],
    ['1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 c6 5. e3 Be7', 'drill: common'],
  ]);
  assert.ok(rejudgedText(made.inComments!.drills[0]!).includes('IN A COMMENT today, on 1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5: (4... c6 5. e3 Be7)'));
  assert.deepEqual(made.goneFromComments?.map((m) => m.row.line), ['1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 dxc4']);
  // The drilled replies are counted as before: the comment's replies are not among them.
  assert.equal(made.replies, 4);
});
