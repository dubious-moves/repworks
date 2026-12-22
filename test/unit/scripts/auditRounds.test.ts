// What three pass 2 batches found wrong in the audit's tools, fixed (PLAN.md §5.239; the data repo's
// batches pass2-c5-recut, pass2-g6-chapter and pass2-nf6-e6, "What did not work in the tools"): the width
// rule's floor by reach; the judge looking past a "transposes to" note; the walk at a position the study
// drills by another order; the unclear test on each of our next three moves and a comment reply's reach
// as it will be once drilled, so a verdict does not flip between rounds; whose a move is in judge and
// cost; and the smaller ones (A SENTENCE, the walk kept to the chapter, --from, the stamps, the head's
// counts, lint --stands, lines --sf on a winning move, how practical.ts ends). Lines of the owner's
// 1.Nc3 repertoire are quoted (DECISIONS.md, 2026-11-28); nothing asks the network.
//
// Controls run on this file (2026-12-01), each undone after it failed the test named:
// - widthReason without the floor → "the floor";
// - unclearReasons on the hardest alone (r.next ignored) → "unclear on each of our next three moves";
// - commentInventory with the grafted graph's reach → "a reply's reach in a comment is its reach once drilled";
// - judgeRows without notes → "past a note";
// - walkBeyond without `transposes` → "the walk at a position the study drills by another order";
// - ownedInventory not called in judge → "whose a move is: his device's commits";
// - exitWhenWritten with process.exit at once → "practical.ts ends".
import { after, before, test } from 'node:test';
import { HARD_REACH_BEFORE as BAR_BEFORE, setHardBar as setBar } from '../../../scripts/audit/difficulty.ts';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Chess } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import type { CompactExplorer } from '../../../src/core/explorer/providers.ts';
import { positionKeyOf } from '../../../src/core/chess/positionKey.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { chapterFileText } from '../../../src/core/pgn/write.ts';
import type { Chapter } from '../../../src/core/study/model.ts';
import { walkBeyond } from '../../../scripts/audit/beyond.ts';
import { commentInventory, graftComments, withChapter } from '../../../scripts/audit/commentlines.ts';
import { costOf } from '../../../scripts/audit/cost.ts';
import { classOf, type Measure, type MoveRow, type Rated } from '../../../scripts/audit/difficulty.ts';
import { inventory, type Inventory } from '../../../scripts/audit/inventory.ts';
import { behindText, judgeCheck, judgeRows, judgeRowText, shownVerdict, standsLines, topDown, unclearReasons, widthCount, widthCountText, widthFloor, widthReason, WIDTH_DEFAULT, type JudgeRow } from '../../../scripts/audit/judge.ts';
import { measureOn, noteEnds, placesOf, placeText } from '../../../scripts/audit/notes.ts';
import { parseAuditState } from '../../../scripts/audit/state.ts';
import { lineOf, lineStamp, nodeAtSans, sansOf, sideOf, visits } from '../../../scripts/audit/study.ts';

// These fixtures were made at the hard bar of 1 in 20,000 (before PLAN.md §5.240): what they test is not the bar, so they run at it.
before(() => setBar(BAR_BEFORE));
after(() => setBar());

const ROOT = new URL('../../../', import.meta.url).pathname;
const AUDIT = join(ROOT, 'scripts', 'audit', 'audit.ts');
const ENV = { ...process.env, LICHESS_TOKEN: '', REPWORKS_EXPLORER: '', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const key4 = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

function chapter(id: string, name: string, movetext: string): Chapter {
  const parsed = parseChapterFile(`[Event "Test: ${name}"]\n[StudyName "Test"]\n[ChapterName "${name}"]\n[Orientation "white"]\n\n${movetext} *\n`, id);
  if (!parsed.ok) throw new Error(parsed.reason);
  assert.deepEqual(parsed.notes, [], `the test's own PGN is legal: ${name}`);
  return parsed.chapter;
}

/** Games made up from the chapters: every legal move once, a move the chapters play there 100 times. */
function gamesFrom(chapters: readonly Chapter[]): (fen: string) => CompactExplorer {
  const played = new Map<string, Set<string>>();
  for (const c of chapters) for (const v of visits(c)) played.set(key4(makeFen(v.before.toSetup())), (played.get(key4(makeFen(v.before.toSetup()))) ?? new Set()).add(v.node.san));
  return (fen) => {
    const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
    const moves = [...pos.allDests()].flatMap(([from, tos]) => [...tos].map((to) => ({ from, to })));
    const list = moves.map((m) => {
      const san = makeSan(pos, m);
      const n = played.get(key4(fen))?.has(san) ? 100 : 1;
      return { uci: makeUci(m), san, white: n, draws: 0, black: 0 };
    });
    return { total: list.reduce((a, m) => a + m.white, 0), white: 0, draws: 0, black: 0, moves: list } as unknown as CompactExplorer;
  };
}

const rated = (expLoss: number): Rated => ({ pFind: 0.5, expLoss, cls: classOf(expLoss), ours: 60, behind: 0, natural: [] });
/** A measure that rates every move `def`, and the moves named in `table` (by SAN) as given. */
const fakeMeasure = (table: Record<string, number>, def = 1): Measure => ({ engine: async () => 'fake', rate: async (_p, _b, san) => rated(table[san] ?? def) });
const moveRow = (line: string, expLoss: number): MoveRow => ({ path: sansOf(line), line, ...rated(expLoss) });

/* ---------------------------------------------------------------- 1. the floor */

test('the floor: a reply reached 1 in F or more is never narrow; named where it is used; without it, as before', () => {
  const w = { ...WIDTH_DEFAULT, floor: 2000 };
  // 2... g6 at 1. Nc3 d5 2. d4: 1.0% there, reached 1 in 376.
  assert.equal(widthReason(0.01, 1 / 376, WIDTH_DEFAULT), 'narrow, 1.0% at its position', 'without a floor: narrow');
  assert.equal(widthReason(0.01, 1 / 376, w), undefined);
  assert.equal(widthFloor(0.01, 1 / 376, w), 'narrow, 1.0% at its position, but reached 1 in 376, at or above the floor of 1 in 2,000: not narrow (the width rule\'s floor)');
  assert.equal(widthReason(0.01, 1 / 2001, w), 'narrow, 1.0% at its position', 'under the floor: narrow');
  assert.equal(widthFloor(0.2, 1 / 376, w), undefined, 'a wide reply needs no floor');
  // In the rows: the reply above the line is no head, and the reply below it is judged as before.
  const g6 = '1. Nc3 d5 2. d4 g6';
  const below: JudgeRow = { path: sansOf(`${g6} 3. e4 c6`), line: `${g6} 3. e4 c6`, share: 0.03, reachAll: 1 / 9000, common: false, owner: false, single: false, stand: 'drilled', verdict: 'drill: hard to find', drill: true, carries: 0, practical: [] };
  const above = [{ path: sansOf(g6), line: g6, share: 0.0097, reachAll: 1 / 376, common: false, owner: false }];
  const withFloor = [structuredClone(below)];
  topDown(withFloor, w, above);
  assert.equal(withFloor[0]!.width?.kind, 'clickable', '3... c6 itself is narrow (3%, 1 in 9,000: under the floor)');
  const floorRow: JudgeRow = { ...structuredClone(below), share: 0.03, reachAll: 1 / 1500 };
  const rows = [floorRow];
  topDown(rows, w, above);
  assert.deepEqual([rows[0]!.drill, rows[0]!.width, rows[0]!.floor?.startsWith('narrow, 3.0% at its position, but reached 1 in 1,500')], [true, undefined, true]);
  assert.ok(judgeRowText(rows[0]!).includes('THE FLOOR: narrow, 3.0% at its position, but reached 1 in 1,500, at or above the floor of 1 in 2,000'), judgeRowText(rows[0]!));
  const without = [{ ...structuredClone(below), share: 0.03, reachAll: 1 / 1500 }];
  topDown(without, WIDTH_DEFAULT, above);
  assert.deepEqual([without[0]!.drill, without[0]!.width?.kind], [false, 'under'], 'without the floor 2... g6 carries the subtree, as before');
  // audit.json's floor: optional, a positive number.
  const base = { v: 1, study: 'Study001', chapters: {}, subtrees: {}, targets: {}, exceptions: [], flags: [] };
  assert.ok(parseAuditState(JSON.stringify({ ...base, width: { floor: 2000 } })).ok);
  assert.ok(!parseAuditState(JSON.stringify({ ...base, width: { floor: 0 } })).ok);
});

/* ---------------------------------------------------------------- 4. unclear on each move, and the reach in a comment */

test('unclear on each of our next three moves: 7. Nb5 at 2.2 counts whichever move is the hardest', () => {
  // 6... c5 7. Nb5 at 1. Nc3 d5 2. d4 Nf6 3. Bf4 g6 4. e3 Bg7 5. h4 h5 6. Nf3 ("Jobava: rare replies", 2026-12-01).
  const reply = sansOf('1. Nc3 d5 2. d4 Nf6 3. Bf4 g6 4. e3 Bg7 5. h4 h5 6. Nf3 c5');
  const base = { drill: false, verdict: 'clickable', reachAll: 1 / 4682, share: 0.06, practical: [], path: reply };
  const nb5 = { path: [...reply, 'Nb5'], expLoss: 2.2, cls: classOf(2.2), met: 1 / 4682 };
  const be2 = { path: [...reply, 'Nb5', 'Na6', 'Be2'], expLoss: 2.4, cls: classOf(2.4), met: 1 / 5011 };
  const c3 = { path: [...reply, 'Nb5', 'Na6', 'c3'], expLoss: 1.0, cls: classOf(1.0), met: 1 / 5011 };
  const hard = (m: typeof be2): MoveRow => ({ path: m.path, line: '', ...rated(m.expLoss) });
  // Round 1, 8. c3 below: unclear (7. Nb5 is the hardest). Round 2, 8. Be2 below: unclear still.
  assert.equal(unclearReasons({ ...base, hardest: hard(nb5), next: [nb5, c3] }).length, 1);
  const two = unclearReasons({ ...base, hardest: hard(be2), next: [nb5, be2] });
  assert.ok(two.some((t) => t.startsWith('expected loss 2.2 on Nb5, within 1 of mid (3)')), two.join('; '));
  // The control: the hardest alone (a file made before) reads it clickable.
  assert.deepEqual(unclearReasons({ ...base, hardest: hard(be2) }, () => 1 / 5011), []);
});

test("a reply's reach in a comment is its reach once drilled along its own line, not over every comment line", () => {
  // Two comment lines into one position by two orders: 5. Bg5 after 3... Nf6 4. Nf3 c6 and after 3... c6 4. Nf3 Nf6.
  const l1 = '3... Nf6 4. Nf3 c6 5. Bg5 Be7 6. e3';
  const l2 = '3... c6 4. Nf3 Nf6 5. Bg5 h6 6. Bh4';
  const inComments = chapter('chMain01', 'Main', `1. d4 d5 2. c4 e6 3. Nc3 { (${l1}) (${l2}) }`);
  const drilled = chapter('chMain01', 'Main', `1. d4 d5 2. c4 e6 3. Nc3 { (${l2}) } 3... Nf6 4. Nf3 c6 5. Bg5 Be7 6. e3`);
  const games = gamesFrom([graftComments(inComments, []).chapter]);
  const ci = commentInventory([inComments], inComments, [], games);
  const at = sansOf('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Nf3 c6 5. Bg5');
  const inComment = ci.rows.find((r) => r.path.join(' ') === at.join(' '))?.replies.find((x) => x.san === 'Be7');
  const once = inventory([drilled], drilled, [], games).rows.find((r) => r.path.join(' ') === at.join(' '))?.replies.find((x) => x.san === 'Be7');
  assert.ok(inComment && once);
  assert.ok(Math.abs(inComment.reachAll - once.reachAll) < 1e-12, `${inComment.reachAll} against ${once.reachAll}`);
  // The control: counted over the grafted chapter (every comment line), as until 2026-12-01, it is about twice as often.
  const g = graftComments(inComments, []);
  const old = inventory(withChapter([inComments], g.chapter), g.chapter, [], games).rows.find((r) => r.path.join(' ') === at.join(' '))?.replies.find((x) => x.san === 'Be7');
  assert.ok(old && old.reachAll > 1.5 * once.reachAll, `${old?.reachAll} against ${once.reachAll}`);
});

/* ---------------------------------------------------------------- 2. past a note */

const MAIN = '1. Nc3 d5 2. d4 e6 3. Bf4 Bb4 4. e3 Bxc3+ 5. bxc3 Nf6 6. Bd3 O-O 7. Nf3 c5 8. O-O';
const NOTED = '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bb4 5. Bd3 Bxc3+ 6. bxc3 { transposes to 1. Nc3 d5 2. d4 e6 3. Bf4 Bb4 4. e3 Bxc3+ 5. bxc3 Nf6 6. Bd3 (chapter Second) }';

test('past a note: our moves where the position continues are measured as the line\'s next; the judge reads them, or says ENDS IN A NOTE', async () => {
  const a = chapter('chFirst01', 'First', NOTED);
  const b = chapter('chSecond1', 'Second', MAIN);
  const ends = noteEnds(a, []);
  assert.equal(ends.length, 1);
  const places = placesOf([a, b]);
  const f = await measureOn({ measure: fakeMeasure({ Nf3: 6 }), places, side: sideOf(a), lineOf: (p) => lineOf(a, p), from: a }, ends[0]!.path, ends[0]!.pos, ends[0]!.before, 4);
  assert.equal(f.to, '1. Nc3 d5 2. d4 e6 3. Bf4 Bb4 4. e3 Bxc3+ 5. bxc3 Nf6 6. Bd3 (chapter Second)');
  assert.deepEqual(f.rows.map((r) => r.line), [`${NOTED.split(' {')[0]} O-O 7. Nf3`, `${NOTED.split(' {')[0]} O-O 7. Nf3 c5 8. O-O`]);
  // The judge on 5... Bxc3+ (20% there, 1 in 10,000): with the moves past the note, 7. Nf3 is hard (6.0): drilled.
  const reply = sansOf('1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bb4 5. Bd3 Bxc3+');
  const inv: Inventory = { rows: [{ chapter: 'First', path: reply.slice(0, -1), line: lineOf(a, reply.slice(0, -1)), games: 100, reach: 1 / 2000, reachAll: 1 / 2000, replies: [{ san: 'Bxc3+', share: 0.2, games: 20, reach: 1 / 10000, reachAll: 1 / 10000, ours: ['bxc3'], below: 1, single: false, common: false, owner: false, comment: '' }], uncovered: [] }], unknown: [] };
  const own = moveRow(lineOf(a, [...reply, 'bxc3']), 0.4);
  const io = { inv, hardest: new Map(), has: (p: readonly string[]) => nodeAtSans(a, p) !== undefined, next: (p: readonly string[]) => nodeAtSans(a, p)?.node.children[0]?.san, lineOf: (p: readonly string[]) => lineOf(a, p) };
  const past = judgeRows({ ...io, moves: [own, ...f.rows], notes: [{ path: ends[0]!.path, line: lineOf(a, ends[0]!.path), to: f.to! }] });
  assert.deepEqual([past[0]!.verdict, past[0]!.drill, past[0]!.hardest?.path.at(-1)], ['drill: hard to find', true, 'Nf3']);
  assert.ok(judgeRowText(past[0]!).includes('PAST A NOTE: its line ends in a "transposes to" note within its next three moves; measured on where the position continues: 1. Nc3 d5 2. d4 e6'), judgeRowText(past[0]!));
  // A file made before: not followed, said, and not a cut.
  const before = judgeRows({ ...io, moves: [own], notes: [{ path: ends[0]!.path, line: lineOf(a, ends[0]!.path) }], notesWhy: 'the difficulty file was made before PLAN.md §5.239' });
  assert.deepEqual([before[0]!.verdict, before[0]!.drill], ['clickable', false]);
  assert.ok(judgeRowText(before[0]!).includes('ENDS IN A NOTE (not followed: the difficulty file was made before PLAN.md §5.239): the judge neither cuts it nor counts it'));
  assert.equal(judgeCheck(before, []).cuts.length, 0);
  // The control: no notes known at all, it is a cut asked for (as until 2026-12-01).
  assert.equal(judgeCheck(judgeRows({ ...io, moves: [own] }), []).cuts.length, 1);
});

/* ---------------------------------------------------------------- 3. the walk at a position the study drills by another order */

test('the walk at a position the study drills by another order: the study\'s move, said, measured on there; a reply into such a position named', async () => {
  // 1. Nc3 d5 2. d4 g6 3. e4 c6 4. e5 Bg7 5. Bf4 is the main chapter's 3. Bf4 g6 4. e4 Bg7 5. e5.
  const g6 = chapter('chG6aaaa1', 'g6', '1. Nc3 d5 2. d4 g6 3. e4 c6 4. e5');
  const main = chapter('chMain001', 'Main', '1. Nc3 d5 2. d4 c6 3. Bf4 g6 4. e4 Bg7 5. e5 f6 6. Qd2');
  const study = [g6, main];
  const places = placesOf(study);
  const games = gamesFrom(study);
  const end = sansOf('1. Nc3 d5 2. d4 g6 3. e4 c6 4. e5');
  const measure = fakeMeasure({ Qd2: 5.5 });
  const follower = { measure, places, side: 'white' as const, lineOf: (p: readonly string[]) => lineOf(g6, p), from: g6 };
  const walked = await walkBeyond({
    chapter: g6,
    frontiers: [{ path: end, reachAll: 1 / 500, met: 'line end', replies: [{ san: 'Bg7', share: 0.6, games: 60 }] }],
    games: async (fen) => games(fen),
    best: async () => 'h4',
    measure,
    continued: (pos) => places.has(positionKeyOf(pos)),
    transposes: (pos) => {
      const p = places.get(positionKeyOf(pos));
      return p ? { to: placeText(p, g6), size: p.size } : undefined;
    },
    follow: async (path, pos, before, plies) => (await measureOn(follower, path, pos, before, plies)).rows,
  });
  const bg7 = walked.replies.find((r) => r.path.at(-1) === 'Bg7')!;
  assert.deepEqual([bg7.ours, bg7.to], ['Bf4', '1. Nc3 d5 2. d4 c6 3. Bf4 g6 4. e4 Bg7 5. e5 (chapter Main)'], "the study's move, not the engine's h4");
  assert.deepEqual(walked.rows.map((r) => r.path.at(-1)), ['Bf4', 'Qd2'], 'our move, then the study\'s 6. Qd2 where it continues; nothing walked past the study there');
  // The judge says so, and drills it with the note (Qd2 hard at 1 in 833).
  const rows = judgeRows({ inv: { rows: [], unknown: [] }, hardest: new Map(), moves: walked.rows, beyond: walked.replies, has: () => false, next: () => undefined, lineOf: (p) => lineOf(g6, p) });
  const text = judgeRowText(rows.find((r) => r.path.at(-1) === 'Bg7')!);
  assert.ok(text.includes('our move Bf4 reaches a position the study drills: in the study by another order: 1. Nc3 d5 2. d4 c6 3. Bf4 g6 4. e4 Bg7 5. e5 (chapter Main)') && text.includes('then a "transposes to" note, never a copy'), text);
  // A reply into a position the study drills: not walked, named.
  const e4 = chapter('chE4aaaa1', 'e4', '1. e4 e5 2. Nf3');
  const nf3 = chapter('chNf3aaa1', 'Nf3', '1. Nf3 Nc6 2. e4 e5 3. Bb5');
  const p2 = placesOf([e4, nf3]);
  const into = await walkBeyond({
    chapter: e4,
    frontiers: [{ path: sansOf('1. e4 e5 2. Nf3'), reachAll: 0.3, met: 'line end', replies: [{ san: 'Nc6', share: 0.7, games: 70 }] }],
    games: async (fen) => gamesFrom([e4, nf3])(fen),
    best: async () => undefined,
    measure,
    continued: (pos) => p2.has(positionKeyOf(pos)),
    transposes: (pos) => {
      const p = p2.get(positionKeyOf(pos));
      return p ? { to: placeText(p, e4), size: p.size } : undefined;
    },
  });
  assert.deepEqual(into.transposed, [{ path: sansOf('1. e4 e5 2. Nf3 Nc6'), line: '1. e4 e5 2. Nf3 Nc6', share: 0.7, reachAll: 0.3 * 0.7, to: '1. Nf3 Nc6 2. e4 e5 (chapter Nf3)' }]);
  assert.equal(into.replies.length, 0);
});

/* ---------------------------------------------------------------- 6. the smaller ones */

test('A SENTENCE: a narrow reply with no hard move of ours is no line by the comment rules; a hard one stays a clickable line', () => {
  const r = (hard: number): JudgeRow => ({ path: sansOf('1. Nc3 d5 2. d4 c5 3. Bf4 c4'), line: '1. Nc3 d5 2. d4 c5 3. Bf4 c4', share: 0.022, reachAll: 1 / 4606, common: false, owner: false, single: false, stand: 'drilled', verdict: 'drill: hard to find', drill: true, hardest: moveRow('1. Nc3 d5 2. d4 c5 3. Bf4 c4 4. Qe2', hard), next: [{ path: sansOf('1. Nc3 d5 2. d4 c5 3. Bf4 c4 4. Qe2'), expLoss: hard, cls: classOf(hard), met: 1 / 4606 }], carries: 0, practical: [] });
  const easy = [{ ...r(2.9), verdict: 'clickable', unclear: ['near'] }];
  easy[0]!.drill = true;
  topDown(easy, WIDTH_DEFAULT);
  assert.equal(shownVerdict(easy[0]!), 'A SENTENCE: narrow, 2.2% at its position (the width rule)');
  assert.ok(judgeRowText(easy[0]!).includes("A SENTENCE: under 5% and no move of ours in its next three hard, so the comment rules show it as no line (lint's UNLIKELY)"));
  const hard = [r(6)];
  topDown(hard, WIDTH_DEFAULT);
  assert.equal(shownVerdict(hard[0]!), 'clickable: narrow, 2.2% at its position (the width rule)');
});

test("the head's counts add up: the drilled replies the rule takes that the measure cuts anyway are counted apart", () => {
  const mk = (line: string, share: number, verdict: string): JudgeRow => ({ path: sansOf(line), line, share, reachAll: 1 / 3000, common: false, owner: false, single: false, stand: 'drilled', verdict, drill: verdict.startsWith('drill'), carries: 0, practical: [] });
  const rows = [mk('1. Nc3 d5 2. d4 c5 3. Bf4 Bf5', 0.02, 'drill: hard to find'), mk('1. Nc3 d5 2. d4 c5 3. Bf4 c4', 0.02, 'clickable'), mk('1. Nc3 d5 2. d4 c5 3. Bf4 a6', 0.3, 'drill: common')];
  topDown(rows, WIDTH_DEFAULT);
  const c = widthCount(rows);
  assert.deepEqual([c.chapterDrilled, c.drilledHeads, c.drilledUnder, c.quiet, c.left], [3, 1, 0, 1, 1]);
  assert.ok(widthCountText(c, WIDTH_DEFAULT, 'the defaults').includes("of the chapter's 3 drilled replies it leaves 1 (3 = 1 + 0 it takes + 1 it takes that the measure cuts anyway"), widthCountText(c, WIDTH_DEFAULT, 'the defaults'));
});

test('lint --stands: the commented move\'s line, or the critical line from move 1 (to its reply, or whole)', () => {
  const c = chapter('chMain01', 'Main', '1. e4 e5 2. Nf3 Nc6 3. Bc4 { (3... d6 4. Nxe5? Nxe5) }');
  const at = nodeAtSans(c, sansOf('1. e4 e5 2. Nf3 Nc6 3. Bc4'))!;
  const up = nodeAtSans(c, sansOf('1. e4 e5 2. Nf3 Nc6'))!;
  const text = (at.node as { comments: string[] }).comments[0]!;
  assert.deepEqual(standsLines(text, at.path, at.pos, up.pos, 0, (p) => lineOf(c, p)), ['1. e4 e5 2. Nf3 Nc6 3. Bc4', '1. e4 e5 2. Nf3 Nc6 3. Bc4 d6', '1. e4 e5 2. Nf3 Nc6 3. Bc4 d6 4. Nxe5 Nxe5']);
});

test('lines --sf: a move of ours that wins too is WON, no flag; a marked one is what not to play; else FLAG', () => {
  assert.equal(behindText('Bb5', '', 3.82, 'cxb7', 1350, 12), ' | Bb5 is 3.82 behind cxb7 WON (ours wins too, 13.50: no flag)');
  assert.equal(behindText('Nxe5', '', 2.1, 'O-O', 40, 17.2), ' | Nxe5 is 2.10 behind O-O FLAG (17.2 win%: ?? by the bands)');
  assert.ok(behindText('Nxe5', '?', 2.1, 'O-O', 40, 17.2).includes('marked ?: shown as what not to play, no flag'));
  assert.equal(behindText('Nxe5', '', 0.2, 'O-O', 40, 1.8), '');
});

test('what a change costs: a move his device\'s commits brought reads as his', () => {
  const c = chapter('chMain01', 'Main', '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 c5 5. Nb5');
  const cost = costOf([c], c, sansOf('1. Nc3 d5 2. d4 Nf6 3. Bf4'), new Map(), (p) => (p.at(-1) === 'Nb5' ? "his own move (came in his device's commit abc1234)" : undefined));
  assert.deepEqual([cost.counts.hisBelow, cost.positions.find((p) => p.ours === 'Nb5')?.his], [1, "his own move (came in his device's commit abc1234)"]);
});

/* ---------------------------------------------------------------- the commands, over a scratch data repo */

const SID = 'Study001';
const WITHOUT = '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3';
const WITH = '1. d4 d5 2. c4 e6 (2... c6 3. Nf3 Nf6 4. Nc3) 3. Nc3 Nf6 4. Bg5 Be7 5. e3';

function repoOf(dir: string, commits: { moves: string; subject: string }[]): { repo: string; chapter: Chapter } {
  const repo = join(dir, 'data');
  const file = (path: string, text: string) => {
    mkdirSync(join(repo, path, '..'), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  file('repworks.json', '{ "format": 1 }\n');
  file(`studies/${SID}/study.json`, `${JSON.stringify({ format: 1, id: SID, name: 'Test', kind: 'repertoire', chapters: ['chMain01'] })}\n`);
  file(`notes/${SID}/audit.json`, `${JSON.stringify({ v: 1, study: SID, chapters: { chMain01: { depth: 4 } }, subtrees: {}, targets: {}, exceptions: [], flags: [], width: { narrow: 3 } }, null, 2)}\n`);
  spawnSync('git', ['-C', repo, 'init', '-q'], { env: ENV });
  let last: Chapter | undefined;
  for (const c of commits) {
    last = chapter('chMain01', 'Main', c.moves);
    file(`studies/${SID}/chMain01.pgn`, chapterFileText(last));
    spawnSync('git', ['-C', repo, 'add', '-A'], { env: ENV });
    spawnSync('git', ['-C', repo, 'commit', '-q', '-m', c.subject], { env: ENV });
  }
  return { repo, chapter: last! };
}

/** ...c6 at 4% of 2. c4, our move after it easy: a cut the measure asks for, unless it is his. */
function files(dir: string, ch: Chapter, o: { stamp?: string } = {}): { inv: string; diff: string } {
  const reply = (san: string, share: number, reachAll: number, ours: string[]) => ({ san, share, games: 0, reach: reachAll, reachAll, ours, below: 0, single: false, common: false, owner: false, comment: '' });
  const inv = { prefix: [], rows: [
    { chapter: 'chMain01', path: ['d4', 'd5', 'c4'], line: '1. d4 d5 2. c4', games: 0, reach: 0.4, reachAll: 0.4, replies: [reply('e6', 0.9, 0.36, ['Nc3']), reply('c6', 0.04, 0.016, ['Nf3'])], uncovered: [] },
    { chapter: 'chMain01', path: ['d4', 'd5', 'c4', 'c6', 'Nf3'], line: '1. d4 d5 2. c4 c6 3. Nf3', games: 0, reach: 0.0005, reachAll: 0.0005, replies: [reply('Nf6', 0.6, 0.0003, ['Nc3'])], uncovered: [] },
  ], unknown: [], comments: { rows: [], unknown: [] } };
  const rows = [moveRow('1. d4 d5 2. c4 e6 3. Nc3', 1), moveRow('1. d4 d5 2. c4 c6 3. Nf3', 1), moveRow('1. d4 d5 2. c4 c6 3. Nf3 Nf6 4. Nc3', 1)];
  const diff = { engine: 'Stockfish 18 Lite', nodes: 1500000, prefix: [], stamp: o.stamp ?? lineStamp(ch, []), rows, replies: [], commentReplies: [], notes: [], beyond: { replies: [], rows: [], unknown: [], answered: [] } };
  const out = { inv: join(dir, 'inv.json'), diff: join(dir, 'diff.json') };
  writeFileSync(out.inv, JSON.stringify(inv));
  writeFileSync(out.diff, JSON.stringify(diff));
  return out;
}

test("whose a move is in the judge: a reply his device's commit brought is his; kept for that only when discussed or his moves read as absolute (§5.258); the head says how it read them", () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-rounds-whose-'));
  try {
    const { repo, chapter: ch } = repoOf(join(dir, 'a'), [{ moves: WITHOUT, subject: 'session: the study' }, { moves: WITH, subject: 'Sync from his phone' }]);
    const f = files(dir, ch);
    const judge = () => spawnSync(process.execPath, [AUDIT, 'judge', repo, '--study', SID, '--chapter', 'chMain01', '--inventory', f.inv, '--difficulty', f.diff, '--check', '--practical', f.inv], { encoding: 'utf8', env: ENV });
    const state = join(repo, 'notes', SID, 'audit.json');
    const was = readFileSync(state, 'utf8');
    // His moves as absolute (audit.json's his.absolute, the reading before 2026-12-06): his deeper line is never a cut.
    writeFileSync(state, `${JSON.stringify({ ...JSON.parse(was), his: { absolute: true } }, null, 2)}\n`);
    const got = judge();
    assert.ok(got.stdout.includes("Whose (as audit.ts moves reads it, PLAN.md §5.239): 2 of the 3 drilled replies are his, or our move after them is (0 by his original file, 0 by his decisions, 2 by his device's commits, 0 of no known writer, read as his); 1 a session's. audit.json names no original file of his for Main: read by the commits alone."), got.stdout);
    assert.ok(got.stdout.includes("His moves read as absolute (audit.json's his.absolute: true)"), got.stdout);
    assert.ok(got.stdout.includes('SAY   drilled replies the measure makes a clickable line: 0'), got.stdout);
    assert.ok(!got.stdout.includes('HIS, NOT DISCUSSED'), got.stdout);
    // Not absolute (the default since §5.258): his deeper line, never discussed, is judged as a session's, and listed apart.
    writeFileSync(state, was);
    const now = judge();
    assert.ok(now.stdout.includes('His moves are not absolute unless discussed (the owner, 2026-12-06; PLAN.md §5.258)'), now.stdout);
    assert.ok(now.stdout.includes('SAY   drilled replies the measure makes a clickable line: 1'), now.stdout);
    assert.ok(now.stdout.includes('SAY   his moves, not discussed, that the judge changes: 2'), now.stdout);
    assert.match(now.stdout, /^ {8}1\. d4 d5 2\. c4 c6 3\. Nf3 Nf6 \(60\.0%, 1 in 3,333\): clickable.*; HIS, NOT DISCUSSED \(judged as any built move, into his review list, §5\.258\)$/m);
    // Discussed: named in corrections.md, his line is kept for being his again.
    writeFileSync(join(repo, 'notes', SID, 'corrections.md'), '# Corrections\n\n- 1. d4 d5 2. c4 c6 3. Nf3 Nf6: he keeps it (2026-12-02). Kind: his own line.\n');
    const named = judge();
    assert.ok(named.stdout.includes('SAY   drilled replies the measure makes a clickable line: 0'), named.stdout);
    assert.ok(!named.stdout.includes('his moves, not discussed, that the judge changes'), named.stdout);
    rmSync(join(repo, 'notes', SID, 'corrections.md'));
    // The control: the same moves in a session's commit are a cut.
    const s = repoOf(join(dir, 'b'), [{ moves: WITH, subject: 'session: the study' }]);
    const cut = spawnSync(process.execPath, [AUDIT, 'judge', s.repo, '--study', SID, '--chapter', 'chMain01', '--inventory', f.inv, '--difficulty', files(join(dir, 'b'), s.chapter).diff, '--check', '--practical', f.inv], { encoding: 'utf8', env: ENV });
    assert.ok(cut.stdout.includes('SAY   drilled replies the measure makes a clickable line: 1'), cut.stdout);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the stamps: a walk file made on another version of the line is STALE (exit 1); --from that is no judge file is refused in words', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-rounds-stamp-'));
  try {
    const { repo, chapter: ch } = repoOf(join(dir, 'a'), [{ moves: WITH, subject: 'session: the study' }]);
    const judge = (f: { inv: string; diff: string }, ...more: string[]) => spawnSync(process.execPath, [AUDIT, 'judge', repo, '--study', SID, '--chapter', 'chMain01', '--inventory', f.inv, '--difficulty', f.diff, ...more], { encoding: 'utf8', env: ENV });
    const fresh = judge(files(dir, ch));
    assert.equal(fresh.status, 0, fresh.stdout);
    assert.ok(!fresh.stdout.includes('STALE') && fresh.stdout.includes(`NOT STAMPED: ${join(dir, 'inv.json')} made before PLAN.md §5.239`), fresh.stdout);
    const old = judge(files(dir, ch, { stamp: '3:deadbeef' }));
    assert.equal(old.status, 1);
    assert.ok(old.stdout.includes(`STALE: ${join(dir, 'diff.json')} made on another version of the line`), old.stdout);
    // --from: the judge's text output is no judge file; an old JSON without the Practical list asks for --practical (exit 1).
    const text = join(dir, 'judge.txt');
    writeFileSync(text, 'What the guide and the measure say about each reply\n');
    const bad = judge(files(dir, ch), '--check', '--from', text);
    assert.equal(bad.status, 2);
    assert.match(bad.stderr, /--from .*judge\.txt: not a file judge --out wrote \(JSON\)/);
    const oldJson = join(dir, 'judge-old.json');
    writeFileSync(oldJson, JSON.stringify({ chapter: 'chMain01', rows: [] }));
    const noList = judge(files(dir, ch), '--check', '--from', oldJson);
    assert.equal(noList.status, 1);
    assert.ok(noList.stdout.includes('NOT KNOWN: ') && noList.stdout.includes('give them with --practical (the flag once a file)'), noList.stdout);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('practical.ts ends: what holds threads is let go first, the code kept, and a process with something still open made to exit', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-rounds-exit-'));
  try {
    const script = (holds: boolean) => {
      const p = join(dir, `${holds ? 'holds' : 'clean'}.mts`);
      writeFileSync(p, `import { exitWhenWritten } from ${JSON.stringify(join(ROOT, 'scripts', 'exit.ts'))};\nconst t = setInterval(() => {}, 1000);\nlet released = false;\nprocess.on('exit', (c) => process.stdout.write('exit ' + c + ' released ' + released + '\\n'));\nprocess.stdout.write('written\\n');\nexitWhenWritten(3, async () => { ${holds ? '' : 'clearInterval(t); '}released = true; });\n`);
      return p;
    };
    const t0 = Date.now();
    const clean = spawnSync(process.execPath, [script(false)], { encoding: 'utf8' });
    assert.deepEqual([clean.status, clean.stdout], [3, 'written\nexit 3 released true\n']);
    assert.ok(Date.now() - t0 < 2500, 'ends on its own once nothing is open');
    const held = spawnSync(process.execPath, [script(true)], { encoding: 'utf8', timeout: 20_000 });
    assert.deepEqual([held.status, held.stdout], [3, 'written\nexit 3 released true\n'], 'something still open: made to exit, with its code');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('round: the inventory, the walk and judge --check in one command; a step that fails stops the round and says where its output is', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-rounds-round-'));
  try {
    const { repo } = repoOf(join(dir, 'a'), [{ moves: WITH, subject: 'session: the study' }]);
    const w = join(dir, 'w');
    mkdirSync(w);
    // Offline with an empty cache: the inventory lacks every answer (exit 1), so the walk and the judge do not run.
    const got = spawnSync(process.execPath, [AUDIT, 'round', repo, '--study', SID, '--chapter', 'chMain01', '--line', '1. d4 d5 2. c4', '--dir', w, '--from', join(w, 'judge.json'), '--cache', join(dir, 'cache'), '--offline', '--name', 'r1'], { encoding: 'utf8', env: ENV });
    assert.equal(got.status, 1, got.stdout + got.stderr);
    assert.ok(got.stdout.includes(`ROUND STOPPED at inventory (exit 1): NOT COMPLETE (an answer is missing); its output is ${join(w, 'inv-r1.txt')}; the rest was not run.`), got.stdout);
    assert.match(got.stderr, /round: inventory: exit 1, \d+\.\d min/);
    assert.ok(!got.stderr.includes('round: the walk'), 'the walk did not run');
    assert.match(readFileSync(join(w, 'inv-r1.txt'), 'utf8'), /NOT COMPLETE/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
