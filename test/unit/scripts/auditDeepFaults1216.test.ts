// The faults the batch h4-deep-2026-12-16 found in grow, compare and the cache (PLAN.md §5.289, its report's section 7).
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { lastLines, runOwn, wordsText } from '../../../scripts/exit.ts';
import { homeFlag } from '../../../scripts/audit/paths.ts';

test('a ~ the shell left in a flag is the home folder: at the start, in a list, after Name=; nothing else touched', () => {
  const h = '/home/x';
  assert.equal(homeFlag('~/ort', h), '/home/x/ort');
  assert.equal(homeFlag('~\\ort', h), '/home/x\\ort');
  assert.equal(homeFlag('~', h), '/home/x');
  assert.equal(homeFlag('~/a,~/b', h), '/home/x/a,/home/x/b');
  assert.equal(homeFlag('Now=~/scratch', h), 'Now=/home/x/scratch');
  assert.equal(homeFlag('1. Nc3 d5 => d4: ~5 points', h), '1. Nc3 d5 => d4: ~5 points');
  assert.equal(homeFlag('~user/x', h), '~user/x');
  assert.equal(homeFlag('a/~/b', h), 'a/~/b');
});

test('a child\'s last words kept for its failure line: stderr passed on and kept, an ignored stdout kept too (grow lost practical.ts\'s "Cannot find module")', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-words-'));
  try {
    const child = join(dir, 'child.mjs');
    writeFileSync(child, `process.stdout.write('table row\\nCannot find module on stdout\\n'); process.stderr.write('Cannot find module \\'onnxruntime-node\\'\\nRequire stack:\\n- ~/ort/x.js\\n'); process.exitCode = 1;\n`);
    const r = await runOwn([child], { name: 'child.mjs', stdio: ['ignore', 'ignore', 'inherit'], ms: 0, tail: 8 });
    assert.equal(r.status, 1);
    assert.deepEqual(r.words, ["Cannot find module 'onnxruntime-node'", 'Require stack:', '- ~/ort/x.js', 'table row', 'Cannot find module on stdout']);
    assert.equal(r.stdout, '', 'an ignored stdout is not handed back');
    assert.match(wordsText(r), /^ Its last words: "Cannot find module 'onnxruntime-node'" \/ "Require stack:"/);
    const piped = await runOwn([child], { name: 'child.mjs', stdio: ['ignore', 'pipe', 'inherit'], ms: 0, tail: 2 });
    assert.match(piped.stdout, /table row/, 'a piped stdout is handed back as before');
    assert.deepEqual(piped.words, ['Require stack:', '- ~/ort/x.js'], 'stderr only, its last lines');
    const none = await runOwn([child], { name: 'child.mjs', stdio: ['ignore', 'ignore', 'inherit'], ms: 0 });
    assert.equal(none.words, undefined);
    assert.equal(wordsText(none), '');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the last lines of a stream, a line cut across chunks joined', () => {
  const t = lastLines(2);
  t.push('a\nb');
  t.push('c\n\nd\r\n');
  t.push('e');
  assert.deepEqual(t.lines(), ['d', 'e']);
});

/* ---------------------------------------------------------------- a transposition inside the grown tree */

import { positionKeyOf } from '../../../src/core/chess/positionKey.ts';
import { applied, assignPaths, edgeId, lineOfPath, newTree, positionAt, reaches, treeLines, withLines, type GrowNode, type GrowTree } from '../../../scripts/audit/grow.ts';
import { continuedTwice, sansOf } from '../../../scripts/audit/study.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';

const keyOf = (line: string): string => positionKeyOf(positionAt(sansOf(line))!);
/** A node of ours at `line` with our `move` and its replies (share, the position it reaches). */
function put(tree: GrowTree, line: string, move: string, replies: [string, number][]): GrowNode {
  const path = sansOf(line);
  const k = keyOf(line);
  const node: GrowNode = tree.nodes[k] ?? { key: k, path, line: lineOfPath(path), fen: '', from: [], reach: 0, kind: 'full' };
  node.chosen = { move, rule: 'Practical', why: '', numbers: '', flags: [] } as unknown as GrowNode['chosen'];
  node.replies = replies.map(([san, share]) => ({ san, key: keyOf(`${line} ${move} ${san}`), share, games: 100, reach: 0 }));
  tree.nodes[k] = node;
  return node;
}

test('two orders of the grown tree whose moves lead to one position: one note on our move, the position written once (H1\'s 8. h5, h4-deep-2026-12-16)', () => {
  // 2... e6 3. Nc3 Nf6 4. Nf3 and 2... Nf6 3. Nf3 e6 4. Nc3 lead to one position; its replies are written once.
  const tree = newTree({ study: 's', chapter: 'ch', system: 'T', root: sansOf('1. d4 d5'), reach: 1, stamp: 'x' });
  put(tree, '1. d4 d5', 'c4', [['e6', 0.6], ['Nf6', 0.4]]);
  put(tree, '1. d4 d5 2. c4 e6', 'Nc3', [['Nf6', 1]]);
  put(tree, '1. d4 d5 2. c4 Nf6', 'Nf3', [['e6', 1]]);
  put(tree, '1. d4 d5 2. c4 e6 3. Nc3 Nf6', 'Nf3', [['Be7', 0.5], ['c6', 0.5]]);
  put(tree, '1. d4 d5 2. c4 Nf6 3. Nf3 e6', 'Nc3', [['Be7', 0.5], ['c6', 0.5]]);
  put(tree, '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Nf3 Be7', 'Bg5', []);
  put(tree, '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Nf3 c6', 'e3', []);
  for (const n of Object.values(tree.nodes)) for (const r of n.replies ?? []) if (tree.nodes[r.key]) {
    r.to = true;
    tree.nodes[r.key]!.from.push({ key: n.key, san: r.san });
  }
  reaches(tree);
  const all = new Set(Object.values(tree.nodes).flatMap((n) => (n.replies ?? []).filter((r) => r.to).map((r) => edgeId(n.key, r.san))));
  assignPaths(tree, all);
  const out = treeLines({ tree, drilled: all });
  // The more reached order (2... e6, 60%) is home to both replies; the other ends on 4. Nc3 with one note.
  assert.deepEqual(out.joined, [{ line: '1. d4 d5 2. c4 Nf6 3. Nf3 e6 4. Nc3', to: '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Nf3' }]);
  assert.ok(out.lines.includes('1. d4 d5 2. c4 Nf6 3. Nf3 e6 4. Nc3 {transposes to 1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Nf3}'), out.lines.join('\n'));
  assert.equal(out.lines.filter((l) => l.startsWith('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Nf3 ')).length, 2, 'the position after our move written once, with both replies below it');
  assert.equal(out.lines.filter((l) => / (Be7|c6) \{transposes/.test(l)).length, 0, 'no note on each reply');
  assert.equal(out.notes, 1);
  // Applied: nothing continued twice, no dead note.
  const parsed = parseChapterFile(`[Event "T"]\n[StudyName "T"]\n[ChapterName "Main"]\n[Orientation "white"]\n\n1. d4 d5 *\n`, 'ch');
  if (!parsed.ok) throw new Error(parsed.reason);
  const chapter = parsed.chapter;
  const done = applied([chapter], withLines([], 'ch', out.lines));
  assert.deepEqual([done.errors, done.dead], [[], []]);
  assert.deepEqual(continuedTwice(done.chapters), []);
  // The reach of both orders counts below the position: each reply at 50% of all of it.
  assert.ok(Math.abs(tree.nodes[keyOf('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Nf3 Be7')]!.reach - 0.5) < 1e-9);
});

/* ---------------------------------------------------------------- two decisions linked (grow --after) */

import { cutAndReroot, drillFromComment, newOrphans, withMore } from '../../../scripts/audit/grow.ts';
import { nodeAtSans } from '../../../scripts/audit/study.ts';
import type { Chapter } from '../../../src/core/study/model.ts';

const chapterOf = (movetext: string, id = 'ch', name = 'Main'): Chapter => {
  const p = parseChapterFile(`[Event "T"]\n[StudyName "T"]\n[ChapterName "${name}"]\n[Orientation "white"]\n\n${movetext} *\n`, id);
  if (!p.ok) throw new Error(p.reason);
  return p.chapter;
};

test('a reply the judge drills that stands in a comment: drilled to the answer the comment gives, the comment\'s piece taken out', () => {
  const ch = chapterOf('1. d4 d5 2. c4 {(2... e5 3. dxe5) 2... Nf6 is met by 3. cxd5. (2... c5 3. cxd5 Qxd5 4. Nc3)} e6 3. Nc3');
  const line = drillFromComment(ch, sansOf('1. d4 d5 2. c4 e5'))!;
  assert.deepEqual(line, { line: '1. d4 d5 2. c4 e5 3. dxe5', at: '1. d4 d5 2. c4', replace: ['(2... e5 3. dxe5)', ''] });
  assert.deepEqual(drillFromComment(ch, sansOf('1. d4 d5 2. c4 Nf6')), { line: '1. d4 d5 2. c4 Nf6 3. cxd5', at: '1. d4 d5 2. c4', replace: [' 2... Nf6 is met by 3. cxd5.', ''] });
  // A line of three moves: drilled through our last move.
  assert.equal(drillFromComment(ch, sansOf('1. d4 d5 2. c4 c5'))!.line, '1. d4 d5 2. c4 c5 3. cxd5 Qxd5 4. Nc3');
  assert.equal(drillFromComment(ch, sansOf('1. d4 d5 2. c4 Bf5')), undefined, 'no answer in the comment');
  // Applied as grow writes it: the line drilled, the comment without it.
  const ops = withMore([], 'ch', { lines: [line.line], comments: [{ at: line.at, replace: line.replace }] });
  const done = applied([ch], ops);
  assert.deepEqual(done.errors, []);
  const after = done.chapters[0]!;
  assert.ok(nodeAtSans(after, sansOf('1. d4 d5 2. c4 e5 3. dxe5')));
  const c = nodeAtSans(after, sansOf('1. d4 d5 2. c4'))!.node as { comments: string[] };
  assert.doesNotMatch(c.comments.join(' '), /e5 3\. dxe5/);
  assert.match(c.comments.join(' '), /2\.\.\. Nf6 is met by 3\. cxd5\./);
});

test('an order that met a subtree by position, lost in two steps (h4-deep-2026-12-16): apply refuses it; grown --after the first, the second cut moves it whole', () => {
  // Three orders into one position: X (2... e6 3. Nc3 c6 4. Nf3, the subtree below it), Y (2... c6 3. Nf3 e6 4. Nc3) and Z,
  // in another chapter (1... e6 2. c4 d5 3. Nc3 c6 4. Nf3). Decision 1 cuts X's 3. Nc3: the subtree goes to Y (same chapter
  // first). Decision 2 cuts Y's 3. Nf3.
  const main = chapterOf('1. d4 d5 2. c4 e6 (2... c6 3. Nf3 e6 4. Nc3) 3. Nc3 c6 4. Nf3 Nf6 5. Bg5', 'ch');
  const other = chapterOf('1. d4 e6 2. c4 d5 3. Nc3 c6 4. Nf3', 'z', 'Other');
  const base = [main, other];
  const d1 = cutAndReroot(base, main, [sansOf('1. d4 d5 2. c4 e6 3. Nc3')]);
  assert.deepEqual(d1.moved.map((m) => [m.to, m.by]), [['1. d4 d5 2. c4 c6 3. Nf3 e6 4. Nc3', 'position']]);
  // Decision 2 grown on the base, unaware of decision 1: its cut moves nothing (the subtree still stands under X there).
  const d2Alone = cutAndReroot(base, main, [sansOf('1. d4 d5 2. c4 c6 3. Nf3')]);
  assert.deepEqual(d2Alone.moved, []);
  // Both applied, in order: Z ends where nothing goes on, and no line named it. apply's check does (newOrphans), and refuses.
  const both = applied(base, [...d1.ops, ...d2Alone.ops]);
  assert.deepEqual(both.errors, []);
  assert.deepEqual(newOrphans(base, both.chapters).map((n) => n.line), ['1. d4 e6 2. c4 d5 3. Nc3 c6 4. Nf3']);
  // Grown --after decision 1: the study it reads has the subtree under Y, and its cut moves it whole to Z, named.
  const after1 = d1.chapters;
  const d2 = cutAndReroot(after1, after1.find((c) => c.id === 'ch')!, [sansOf('1. d4 d5 2. c4 c6 3. Nf3')]);
  assert.deepEqual(d2.moved.map((m) => [m.to, m.chapter, m.by]), [['1. d4 e6 2. c4 d5 3. Nc3 c6 4. Nf3', 'Other', 'position']]);
  const done = applied(base, [...d1.ops, ...d2.ops]);
  assert.deepEqual(newOrphans(base, done.chapters), []);
  assert.ok(nodeAtSans(done.chapters.find((c) => c.id === 'z')!, sansOf('1. d4 e6 2. c4 d5 3. Nc3 c6 4. Nf3 Nf6 5. Bg5')));
});

/* ---------------------------------------------------------------- the median aimed at (--deep-like) */

import { aimFloor } from '../../../scripts/audit/growrun.ts';

test('deep mode aims the line ends\' median at the existing system\'s: the floor lowered by target / median, more where the median stood still', () => {
  const target = 1 / 6000;
  // H2 at decision 1 (h4-deep-2026-12-16): a floor of 1 in 4,370 left the median at 1 in 3,703.
  const next = aimFloor(1 / 4370, 1 / 3703, target)!;
  assert.ok(Math.abs(1 / next - 4370 * (6000 / 3703)) < 1, String(1 / next));
  // The median did not move (3,703 at 4,370 and at 5,200): lowered further.
  const stuck = aimFloor(1 / 5200, 1 / 3703, target, 1 / 3703)!;
  assert.ok(1 / stuck > 5200 * (6000 / 3703) * 1.4);
  // At most 2.5 times lower a step.
  assert.ok(Math.abs(aimFloor(1 / 100, 1 / 100, 1 / 100_000)! - 1 / 250) < 1e-12);
  // Within 15% of the target, or under it: done.
  assert.equal(aimFloor(1 / 6000, 1 / 5300, target), undefined);
  assert.equal(aimFloor(1 / 6000, 1 / 9000, target), undefined);
});

/* ---------------------------------------------------------------- moves --bands */

import { bandMovesText, parseBands } from '../../../scripts/audit/compare.ts';
import type { EloRead } from '../../../scripts/audit/equalelo.ts';

test('moves --bands: a flagged row\'s moves by band, THIN read by nothing, the order and where it changes (live numbers of 2026-12-16)', () => {
  const bands = parseBands('default');
  const read = (raw: number, games: number, equal: number, se = 2): EloRead => ({ raw, games, se, equal });
  // 7. h4 against 7. g4 after 6... O-O (the cloud's live check, Lichess's explorer, the owner's filter and the bands).
  const h4 = [read(57.6, 449, 58.4, 2.3), read(53.1, 272, 54.1, 2.9), read(64.4, 177, 63.2, 3.5), read(73.7, 38, 69.3, 6.9)];
  const g4 = [read(57.9, 2136, 54.2, 1), read(58.5, 916, 56.6, 1.6), read(57.5, 1220, 54.6), read(66.2, 157, 62.8, 3.6)];
  const cells = (rs: EloRead[]) => rs.map((r, k) => ({ name: bands[k]!.name, read: r }));
  const lines = bandMovesText('1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 Bxf4 6. Qxf4 O-O', 'h4', [{ san: 'h4', cells: cells(h4) }, { san: 'g4', cells: cells(g4) }], bands);
  assert.equal(lines[0], '- At 1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 Bxf4 6. Qxf4 O-O (ours h4):');
  assert.match(lines[1]!, /^ {2}- all \(.*\): h4 57\.6% ±2\.3 on 449, at equal Elo 58\.4%; g4 57\.9% ±1\.0 on 2,136, at equal Elo 54\.2%$/);
  assert.match(lines.at(-1)!, /all: h4 58\.4 > g4 54\.2; 1600-1999: g4 56\.6 > h4 54\.1; 2000\+: h4 63\.2 > g4 54\.6; slow1800: h4 69\.3 > g4 62\.8\. THE ORDER CHANGES in 1600-1999 \(against all\)\./);
  // Under 20 games: THIN, and left out of the order.
  const thin = bandMovesText('x', 'h4', [{ san: 'h4', cells: cells([h4[0]!, h4[1]!, h4[2]!, read(80, 12, 75)]) }, { san: 'g4', cells: cells(g4) }], bands);
  assert.match(thin.join('\n'), /h4 80\.0% ±2\.0 on 12, at equal Elo 75\.0% THIN \(under 20 games, not read\)/);
  assert.match(thin.at(-1)!, /slow1800: g4 62\.8\. THE ORDER CHANGES in 1600-1999 \(against all\)\.$/, "a THIN move left out is no change");
});

/* ---------------------------------------------------------------- his refutation rule (2026-12-16) */

import { chooseMove, refutation, refutationText, type ChooseIn, type Row } from '../../../scripts/audit/grow.ts';

/** chooseMove driven as the loop drives it: what it asks for given from the fixture, what was asked kept. */
function drive(o: ChooseIn, give: { rows7: Row[]; sf: Record<string, number> }) {
  let input = { ...o };
  const asked: string[] = [];
  for (let i = 0; i < 10; i++) {
    const r = chooseMove(input);
    if ('chosen' in r) return { chosen: r.chosen, asked };
    if (r.needs.sf) {
      asked.push(`sf ${r.needs.sf.join(',')}`);
      input = { ...input, sf: new Map([...(input.sf ?? []), ...r.needs.sf.map((s) => [s, give.sf[s]!] as const)]) };
    }
    if (r.needs.d7) {
      asked.push(`d7 ${r.needs.d7.join(',')}`);
      input = { ...input, rows7: give.rows7.filter((x) => r.needs.d7!.includes(x.san)) };
    }
    if (r.needs.d5) throw new Error(`d5 ${r.needs.d5.join(',')}`);
  }
  throw new Error('no choice');
}

// H2 at decision 2 (h4-deep-2026-12-16, grow/H2-d2/calls.json, as it kept them): 1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5.
// Qf3 O-O 6. h4 c5 7. h5 cxd4 8. exd4 Nc6, our 9th move. Practical d5 O-O-O 66.1 (11 games), Bxd6 62.9, Nge2 59.1, Qg3 53.2
// (UNVALUED 57%); ChessDB O-O-O -0.73, Bxd6 -0.20, Nge2 -0.09, Qg3 -0.80; the screen Nge2 -0.23, Bxd6 -0.29, Qg3 -0.83, no
// O-O-O. Stockfish by name on O-O-O: made up at -1.10 (the batch did not ask it).
const CASE: ChooseIn = {
  rows5: [
    { san: 'O-O-O', value: 66.1, said: 66.1, games: 11, cdb: -73 },
    { san: 'Bxd6', value: 62.9, said: 62.9, games: 0, cdb: -20 },
    { san: 'Nge2', value: 59.1, said: 59.1, games: 0, cdb: -9 },
    { san: 'Qg3', said: 53.2, unvalued: 0.57, short: 'UNVALUED 57%', games: 1, cdb: -80 },
  ],
  screen: [{ san: 'Nge2', cp: -23 }, { san: 'Bxd6', cp: -29 }, { san: 'Qg3', cp: -83 }],
  at: { reach: 1 / 2526, bar: 1 / 5000, ply: 16 },
};
const GIVE = { rows7: [{ san: 'O-O-O', value: 65.5, said: 65.5, games: 11, cdb: -73 }, { san: 'Bxd6', value: 63.0, said: 63.0, games: 0, cdb: -20 }, { san: 'Nge2', value: 59.5, said: 59.5, games: 0, cdb: -9 }], sf: { 'O-O-O': -110, Bxd6: -29, Nge2: -23 } };

test('REFUTED (his rule of 2026-12-16): 9. O-O-O, both engines 0.50+ behind and under 0.00, is not chosen on Practical alone; the best the engines keep within 5 is', () => {
  // Stockfish asked for O-O-O by name: the screen's lines do not have it.
  assert.equal(refutation('O-O-O', CASE).state, 'need-sf');
  const got = drive(CASE, GIVE);
  assert.equal(got.asked[0], 'sf O-O-O');
  assert.equal(got.chosen.move, 'Bxd6');
  assert.ok(got.chosen.flags.includes('REFUTED') && got.chosen.flags.includes('CLOSE'), got.chosen.flags.join(','));
  assert.equal(got.chosen.practical, 'O-O-O');
  assert.match(got.chosen.why, /REFUTED, so not chosen.*O-O-O \(Practical d7 65\.5; ChessDB O-O-O -0\.73 against its best Nge2 -0\.09, Stockfish 19 -1\.10 against its best Nge2 -0\.23\)/);
  // ChessDB alone keeps it (0.30 behind): no Stockfish asked, Practical's top stands.
  const kept = drive({ ...CASE, rows5: CASE.rows5.map((r) => (r.san === 'O-O-O' ? { ...r, cdb: -35 } : r)) }, GIVE);
  assert.ok(!kept.asked.includes('sf O-O-O') || kept.chosen.move === 'O-O-O');
  assert.equal(kept.chosen.move, 'O-O-O');
  assert.ok(!kept.chosen.flags.includes('REFUTED'));
  // Above 0.00 for us, 0.50+ behind: not refuted (a winning move that is less winning).
  assert.equal(refutation('O-O-O', { ...CASE, rows5: CASE.rows5.map((r) => ({ ...r, cdb: (r.cdb ?? 0) + 200 })), sf: new Map([['O-O-O', 90]]) }).state, 'no');
  // No move the engines keep within 5: Practical's top, ASK, the best other named.
  const alone = drive({ ...CASE, rows5: [CASE.rows5[0]!, { ...CASE.rows5[1]!, value: 58, said: 58 }] }, GIVE);
  assert.equal(alone.chosen.move, 'O-O-O');
  assert.deepEqual(alone.chosen.flags.filter((f) => f === 'REFUTED' || f === 'ASK'), ['REFUTED', 'ASK']);
  assert.match(alone.chosen.why, /no move the engines keep is within 5 of it at Practical \(the best, Bxd6 58\.0, is 8\.1 under\)/);
  // A plan move that is refuted is not kept: ASK with his reason.
  const plan = drive({ ...CASE, prefer: { move: 'O-O-O', reason: 'The h-pawn storm wants the king on c1.' } }, GIVE);
  assert.notEqual(plan.chosen.move, 'O-O-O');
  assert.ok(plan.chosen.flags.includes('ASK') && plan.chosen.flags.includes('REFUTED'));
  assert.match(plan.chosen.why, /the plan move O-O-O \(The h-pawn storm wants the king on c1\.\) is not kept/);
});

test('the engines\' best reply named in the risk where it is worse than the worst common reply: "REFUTATION 9... Nxd4: found by 2 of 22, ChessDB +1.31 for Black"', () => {
  assert.equal(refutationText(17, { san: 'Nxd4', cp: -131, by: 'ChessDB', found: 2, of: 22 }, true), 'REFUTATION 9... Nxd4: found by 2 of 22, ChessDB +1.31 for Black');
  assert.equal(refutationText(17, { san: 'Nxd4', cp: -131, by: 'Stockfish 19' }, true), 'REFUTATION 9... Nxd4: no games after our move, Stockfish 19 +1.31 for Black');
});

import { refutedAt, refutedReading } from '../../../scripts/audit/moves.ts';
import type { DepthRow } from '../../../scripts/audit/explore.ts';

test('moves: 9. O-O-O REFUTED, a CHANGE? where a move the engines keep is within 5 at Practical, never a KEEP on MODEL ONLY', () => {
  // ChessDB from White's side (we are White): the position's best -0.09 (Nge2), O-O-O -0.73, Bxd6 -0.20.
  const dr = (san: string, cp: number): DepthRow => ({ san, cp, plies: 20, shallow: false, why: [] });
  const chessdb = [dr('', -9), dr('O-O-O', -73), dr('Bxd6', -20), dr('Nge2', -9)];
  const sf = { ours: -110, best: -12, bestSan: 'Nge2' };
  const words = refutedAt({ ours: 'O-O-O', white: true, chessdb, sf })!;
  assert.equal(words, 'ChessDB O-O-O -0.73 against its best -0.09, Stockfish 19 -1.10 against its best Nge2 -0.12');
  assert.equal(refutedAt({ ours: 'O-O-O', white: true, chessdb, sf: { ...sf, ours: -40 } }), undefined, 'Stockfish keeps it (0.28 behind): not refuted');
  assert.ok(refutedAt({ ours: 'O-O-O', white: true, sf }), 'ChessDB with no eval: Stockfish alone');
  assert.equal(refutedAt({ ours: 'O-O-O', white: true }), undefined);
  // Black's side: the signs turn.
  assert.ok(refutedAt({ ours: 'Qb6', white: false, chessdb: [dr('', 9), dr('Qb6', 120)], sf: { ours: -110, best: -12, bestSan: 'Nf6' } }));
  // The row: Practical d5 O-O-O 66.1 against Bxd6 62.9, both priors 0.9+ (MODEL ONLY): KEEP before, CHANGE? now.
  const p5 = { ours: 66.1, other: 'Bxd6', otherValue: 62.9, gap: 3.2, candidates: [{ san: 'O-O-O', value: 66.1, prior: 0.95 }, { san: 'Bxd6', value: 62.9, prior: 0.93 }, { san: 'a3', value: 64, prior: 0.95 }] };
  const r = refutedReading({ p5, chessdb: [...chessdb, dr('a3', -80)] }, words, true);
  assert.equal(r.reading, 'CHANGE?');
  assert.match(r.why, /^REFUTED \(his rule of 2026-12-16: never kept on Practical alone\): ChessDB O-O-O -0\.73.*Bxd6 62\.9 at depth 5, within 5 of ours \(66\.1\), and the engines keep it: change it\./);
  // None kept within 5 (a3 is refuted too; Bxd6 8 under): ASK.
  const far = refutedReading({ p5: { ...p5, candidates: [p5.candidates[0]!, { san: 'Bxd6', value: 58, prior: 0.9 }, p5.candidates[2]!] }, chessdb: [...chessdb, dr('a3', -80)] }, words, true);
  assert.equal(far.reading, 'ASK');
  assert.match(far.why, /No candidate the engines keep is within 5 at Practical: his to weigh\./);
});

import { compareTable } from '../../../scripts/audit/compare.ts';
import { refutedBy } from '../../../scripts/audit/risk.ts';

test('compare: REFUTED beside each system\'s move at a decision (ChessDB, and Stockfish with --sf)', () => {
  const words = refutedBy('O-O-O', { cdb: { ours: -73, best: -9, bestSan: 'Nge2' }, sf: { ours: -110, best: -12, bestSan: 'Nge2' } })!;
  assert.equal(words, 'ChessDB O-O-O -0.73 against its best Nge2 -0.09, Stockfish 19 -1.10 against its best Nge2 -0.12');
  assert.equal(refutedBy('O-O-O', { cdb: { ours: -73, best: -9 } }), 'ChessDB O-O-O -0.73 against its best -0.09, Stockfish not asked');
  const cell = { move: 'Bxd6', positions: 1, first: [] };
  const table = compareTable(['1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 O-O 6. h4 c5 7. h5 cxd4 8. exd4 Nc6'], [{ name: 'Now', positions: 1, decisions: [cell] }, { name: 'H2', positions: 1, decisions: [{ ...cell, move: 'O-O-O', refuted: words }] }]);
  assert.match(table, /\| REFUTED \(his rule of 2026-12-16: both engines 0\.50\+ behind their best and at 0\.00 or under; ChessDB alone without --sf\) \| no \| REFUTED: ChessDB O-O-O -0\.73 against its best Nge2 -0\.09, Stockfish 19 -1\.10/);
});

/* ---------------------------------------------------------------- ENGINE ONLY and SHARP (his rule of 2026-12-16) */

import { mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { sharpness } from '../../../scripts/audit/grow.ts';
import { linesPgn } from '../../../scripts/audit/explore.ts';
import { engineCallsUnder, engineMovesIn, engineReading, settledBy } from '../../../scripts/audit/engineonly.ts';
import { makeFen } from 'chessops/fen';

const fenAt = (line: string) => makeFen(positionAt(sansOf(line))!.toSetup());

test('no row, or the top UNVALUED: Practical with Maia\'s replies first; still nothing, the engines decide, ENGINE ONLY or SHARP by the stated test', () => {
  const at = '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 O-O 6. h4 c5 7. h5 cxd4 8. exd4 Nc6';
  // The top UNVALUED: Maia asked before the engines.
  const unvalued: ChooseIn = { rows5: [{ san: 'O-O-O', said: 66, unvalued: 0.4, short: 'UNVALUED 40%', games: 3, cdb: -15 }, { san: 'Bxd6', said: 62, unvalued: 0.3, short: 'UNVALUED 30%', games: 0, cdb: -20 }], fen: fenAt(at) };
  assert.deepEqual(chooseMove(unvalued), { needs: { maia: true } });
  // Maia's values feed the ordinary rules (the owner, 2026-12-21): the rows within 3 go to depth 7 and Stockfish, never the top taken alone.
  const maia = [{ san: 'O-O-O', value: 60.0, said: 60, games: 3 }, { san: 'Bxd6', value: 61.0, said: 61, games: 0 }, { san: 'Nge2', value: 59.5, said: 59.5, games: 0 }];
  assert.deepEqual(chooseMove({ ...unvalued, rowsMaia: maia }), { needs: { d7: ['Bxd6', 'O-O-O', 'Nge2'], sf: ['Bxd6', 'O-O-O', 'Nge2'] } });
  // Depth 7 reads none of them (each UNVALUED there): Maia's values at depth 5 stand, and Practical's top on them is chosen, said so.
  const short7 = maia.map((r) => ({ san: r.san, said: r.value - 1, unvalued: 0.5, short: 'UNVALUED 50%', games: r.games }));
  const byMaia = chooseMove({ ...unvalued, rowsMaia: maia, rows7: short7, sf: new Map([['O-O-O', -20], ['Bxd6', -25], ['Nge2', -30]]) });
  assert.ok('chosen' in byMaia);
  assert.equal(byMaia.chosen.rule, 'Practical with Maia');
  assert.equal(byMaia.chosen.move, 'Bxd6');
  assert.ok(!byMaia.chosen.flags.includes('ENGINE ONLY'));
  assert.match(byMaia.chosen.why, /Practical with Maia's replies \(practical\.ts --maia-only\) values O-O-O 60\.0 \(was 66\.0 UNVALUED 40%\), Bxd6 61\.0 \(was 62\.0 UNVALUED 30%\)/);
  // Maia gives nothing readable: the engines, and the move marked ENGINE ONLY (a quiet position, the screen's lines close).
  const none7 = [{ san: 'O-O-O', games: 3, short: 'no row at depth 7' }, { san: 'Bxd6', games: 0, short: 'no row at depth 7' }];
  const quiet = { ...unvalued, rowsMaia: [], rows7: none7, sf: new Map([['O-O-O', -10], ['Bxd6', -20]]), screen: [{ san: 'Nge2', cp: -23 }, { san: 'Bxd6', cp: -29 }, { san: 'Qg3', cp: -83 }] };
  assert.deepEqual(chooseMove({ ...quiet, rows7: undefined }), { needs: { d7: ['O-O-O', 'Bxd6'] } }, 'a row not read goes to depth 7 like any other (the owner, 2026-12-21)');
  const eng = chooseMove(quiet);
  assert.ok('chosen' in eng);
  assert.ok(eng.chosen.flags.includes('ENGINE ONLY'), eng.chosen.flags.join(','));
  assert.match(eng.chosen.why, /Practical with Maia's replies gave no row either\. ENGINE ONLY: the move rests on the engines alone, acceptable in a trial, never in the repertoire/);
  // The same with an only move on the screen (1.00+ ahead of the second): SHARP.
  const sharp = chooseMove({ ...quiet, screen: [{ san: 'Bxd6', cp: 120 }, { san: 'Nge2', cp: -23 }] });
  assert.ok('chosen' in sharp && sharp.chosen.flags.includes('SHARP') && !sharp.chosen.flags.includes('ENGINE ONLY'));
});

test('the sharpness test: an only move, a forcing move well ahead, in check; else not sharp', () => {
  const quiet = fenAt('1. d4 d5 2. c4 e6');
  assert.equal(sharpness(quiet, [{ san: 'Nc3', cp: 30 }, { san: 'Nf3', cp: 25 }]), undefined);
  assert.match(sharpness(quiet, [{ san: 'Nc3', cp: 130 }, { san: 'Nf3', cp: 25 }])!, /^an only move: Nc3 \+1\.30, 1\.05 above Nf3 \+0\.25/);
  assert.match(sharpness(quiet, [{ san: 'cxd5', cp: 90 }, { san: 'Nf3', cp: 25 }])!, /^a tactic: cxd5 \(a check, capture or promotion\)/);
  assert.equal(sharpness(quiet, [{ san: 'cxd5', cp: 50 }, { san: 'Nf3', cp: 25 }]), undefined, 'a capture 0.25 ahead: not sharp');
  assert.equal(sharpness(fenAt('1. e4 e5 2. Qh5 Ke7 3. Qxe5'), [{ san: 'Kf6', cp: 0 }, { san: 'Kd6', cp: -10 }]), 'we are in check');
  assert.match(sharpness(quiet, [{ san: 'Nc3', cp: 20 }])!, /^an only move: the screen has Nc3 alone/);
});

test('--explore-out: the SHARP positions as one file for cdbexplore, the lines merged, the candidates at each end', () => {
  const text = linesPgn({ lines: [{ moves: sansOf('1. d4 d5 2. c4 e6'), candidates: ['Nc3', 'Nf3'] }, { moves: sansOf('1. d4 d5 2. c4 c6'), candidates: ['Nf3'] }], side: 'white', event: 'grow T: 2 SHARP position(s)' })!;
  assert.match(text, /\[Event "grow T: 2 SHARP position\(s\)"\]/);
  assert.match(text, /1\. d4 d5 2\. c4 e6 \( 2\.\.\. c6 3\. Nf3 \) 3\. Nc3 \( 3\. Nf3 \) \*/);
  assert.equal(linesPgn({ lines: [{ moves: ['e5'] }], side: 'white', event: 'x' }), undefined);
});

test('ENGINE ONLY moves found in a study from the batch folders\' calls.json (check, moves, apply)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-engine-'));
  try {
    const a = join(dir, 'b1', 'grow', 'H2');
    mkdirSync(a, { recursive: true });
    writeFileSync(join(a, 'calls.json'), JSON.stringify([
      { line: '1. d4 d5 2. c4 e6', move: 'Nc3', flags: ['ENGINE ONLY'] },
      { line: '1. d4 d5 2. c4 c6', move: 'Nf3', flags: ['SHARP'] },
      { line: '1. d4 d5', move: 'c4', flags: ['CLOSE'] },
    ]));
    mkdirSync(join(dir, 'b2'), { recursive: true });
    writeFileSync(join(dir, 'b2', 'calls.json.gz'), gzipSync(JSON.stringify([{ line: '1. d4 Nf6 2. c4 e6', move: 'Nc3', flags: ['ENGINE ONLY'] }])));
    const calls = engineCallsUnder([dir]);
    assert.deepEqual(calls.map((c) => [c.line, c.flag]).sort(), [['1. d4 Nf6 2. c4 e6', 'ENGINE ONLY'], ['1. d4 d5 2. c4 c6', 'SHARP'], ['1. d4 d5 2. c4 e6', 'ENGINE ONLY']]);
    // The study plays 3. Nc3 after 2... e6 (and by another order, 1... Nf6 2. c4 e6 3. Nc3 is another position), and 3. Nf3 after 2... c6.
    const ch = chapterOf('1. d4 d5 (1... e6 2. c4 d5 3. Nc3) 2. c4 e6 (2... c6 3. Nf3) 3. Nc3', 'ch', 'Main');
    const found = engineMovesIn([ch], calls);
    assert.deepEqual(found.map((c) => [c.at, c.flag]), [['1. d4 d5 2. c4 e6 3. Nc3', 'ENGINE ONLY'], ['1. d4 d5 2. c4 c6 3. Nf3', 'SHARP']], 'one position, one count, whatever the order into it');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a later batch\'s SETTLED record with its Practical evidence cancels the ENGINE ONLY and SHARP calls of that position and move; one without cancels nothing (ne2-swap-2026-12-20, §5.305)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-engine-'));
  try {
    mkdirSync(join(dir, 'trial', 'grow'), { recursive: true });
    writeFileSync(join(dir, 'trial', 'grow', 'calls.json'), JSON.stringify([
      { line: '1. d4 d5 2. c4 e6', move: 'Nc3', flags: ['ENGINE ONLY'] },
      { line: '1. d4 d5 2. c4 c6', move: 'Nf3', flags: ['SHARP'] },
      { line: '1. d4 Nf6 2. c4 e6', move: 'Nc3', flags: ['ENGINE ONLY'] },
      { line: '1. d4 d5 2. c4 dxc4', move: 'e3', flags: ['ENGINE ONLY'] },
    ]));
    mkdirSync(join(dir, 'swap', 'settled'), { recursive: true });
    const rows = (list: [string, number, number?][]) => list.map(([san, value, unvalued]) => ({ san, value, ...(unvalued !== undefined ? { unvalued } : {}) }));
    writeFileSync(join(dir, 'swap', 'settled', 'calls.json'), JSON.stringify([
      // By another order into the same position: cancels 3. Nc3 after 2... e6.
      { line: '1. c4 e6 2. d4 d5', move: 'Nc3', flags: ['SETTLED'], how: 'explored with cdbexplore, then grow', practical: { depth: 5, rows: rows([['Nc3', 55.1], ['Nf3', 54.0]]) } },
      // Within 3 of the top: still the move Practical keeps.
      { line: '1. d4 d5 2. c4 c6', move: 'Nf3', flags: ['SETTLED'], practical: { depth: 7, rows: rows([['Nc3', 56.0], ['Nf3', 54.2]]) } },
      // Another move: 3. Nc3 after 1... Nf6 stands.
      { line: '1. d4 Nf6 2. c4 e6', move: 'g3', flags: ['SETTLED'], practical: { depth: 5, rows: rows([['g3', 55]]) } },
      // Without the evidence: a row UNVALUED, nothing cancelled.
      { line: '1. d4 d5 2. c4 dxc4', move: 'e3', flags: ['SETTLED'], practical: { depth: 5, rows: rows([['e3', 55], ['e4', 54, 0.4]]) } },
    ]));
    const calls = engineCallsUnder([dir]);
    const ch = chapterOf('1. d4 d5 (1... Nf6 2. c4 e6 3. Nc3) 2. c4 e6 (2... c6 3. Nf3) (2... dxc4 3. e3) 3. Nc3', 'ch', 'Main');
    const read = engineReading([ch], calls);
    assert.deepEqual(read.found.map((c) => [c.at, c.flag]), [['1. d4 d5 2. c4 dxc4 3. e3', 'ENGINE ONLY'], ['1. d4 Nf6 2. c4 e6 3. Nc3', 'ENGINE ONLY']]);
    assert.deepEqual(read.cancelled.map((c) => [c.at, c.flag, c.text]), [
      ['1. d4 d5 2. c4 e6 3. Nc3', 'ENGINE ONLY', 'Practical d5: Nc3 55.1 against Nf3 54.0; explored with cdbexplore, then grow'],
      ['1. d4 d5 2. c4 c6 3. Nf3', 'SHARP', 'Practical d7: Nf3 54.2 against Nc3 56.0'],
    ]);
    assert.deepEqual(read.refused.map((c) => c.why), ['rows not valued: e4 UNVALUED 40%']);
    assert.deepEqual(engineMovesIn([ch], calls).map((c) => c.at), read.found.map((c) => c.at), 'moves and apply read the same');
    // The evidence by the audit's rules.
    const by = (practical: unknown) => settledBy({ move: 'Nc3', practical });
    assert.deepEqual(by(undefined), { ok: false, why: 'no Practical answer in the record ("practical": { "depth", "rows" })' });
    assert.deepEqual(by({ depth: 3, rows: rows([['Nc3', 55]]) }), { ok: false, why: 'Practical at depth 3: 5 or more is needed' });
    assert.deepEqual(by({ depth: 5, rows: rows([['Nf3', 55]]) }), { ok: false, why: 'Nc3 has no row in its Practical answer' });
    assert.deepEqual(by({ depth: 5, rows: [{ san: 'Nc3' }] }), { ok: false, why: 'rows not valued: Nc3 no value' });
    assert.deepEqual(by({ depth: 5, rows: rows([['Nc3', 52], ['Nf3', 55]]) }), { ok: false, why: 'Practical d5 has Nf3 55.0 3+ above Nc3 52.0: not the move it keeps' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/* ---------------------------------------------------------------- notes into another study (polish-h2-2026-12-16) */

import { transposeNotes } from '../../../scripts/audit/study.ts';

test('a note into another study of the data repo: neither dropped as continuing nowhere nor rewritten to a chapter of this study', () => {
  // The trial: its line ends on 3. Nc3 with a note into the repertoire study's chapter "Jobava", which goes on by another order.
  const trial = chapterOf('1. d4 d5 2. c4 e6 3. Nc3 {transposes to 1. c4 e6 2. Nc3 d5 3. d4 (chapter Jobava)} (3. Nf3 {transposes to 1. Nf3 d5 2. d4 e6 3. c4 (chapter Jobava)})', 't1', 'Trial');
  // A chapter of the trial that also goes on from the position after 3. Nf3 (the H1 chapter the batch's dry run rewrote notes to).
  const h1 = chapterOf('1. Nf3 d5 2. d4 e6 3. c4 Nf6 4. Nc3', 't2', 'H1');
  const jobava = chapterOf('1. c4 (1. Nf3 d5 2. d4 e6 3. c4 Be7 4. Nc3) 1... e6 2. Nc3 d5 3. d4 Nf6 4. Bg5', 'j1', 'Jobava');
  // Read alone, as apply did: the first continues nowhere, the second points at the trial's own chapter.
  const alone = transposeNotes([structuredClone(trial), h1]);
  assert.deepEqual(alone.dead.map((n) => n.line), ['1. d4 d5 2. c4 e6 3. Nc3']);
  assert.deepEqual(alone.stale.map((n) => n.now), ['transposes to 1. Nf3 d5 2. d4 e6 3. c4 (chapter H1)']);
  // With the data repo's other studies: both left as they stand, counted apart.
  const fixed = [structuredClone(trial), h1];
  const read = transposeNotes(fixed, true, [jobava]);
  assert.deepEqual([read.dead, read.stale, read.elsewhere], [[], [], 2]);
  assert.match(fixed[0]!.root.children[0]!.children[0]!.children[0]!.children[0]!.children[0]!.comments[0]!, /\(chapter Jobava\)$/, 'not rewritten');
  // A note into the other study whose position goes on nowhere there either is still dead.
  const gone = transposeNotes([structuredClone(trial), h1], false, [chapterOf('1. e4 e5', 'x', 'Jobava')]);
  assert.deepEqual(gone.dead.map((n) => n.line), ['1. d4 d5 2. c4 e6 3. Nc3']);
});

/* ---------------------------------------------------------------- --revisit (polish-h2-2026-12-16) */

import { reportedSans } from '../../../scripts/practical-lib.ts';

test('--revisit: a row that read none (ChessDB knew nothing after the move) is asked again, not resumed from the report', () => {
  const fen = fenAt('1. d4 d5 2. c4 e6');
  const report = { positions: [{ fen, key: 'k', candidates: [{ san: 'Nc3', state: 'value', value: 60, depth: 5, complete: true }, { san: 'Bf4', state: 'none', depth: 1, complete: true }] }] } as unknown as Parameters<typeof reportedSans>[0];
  assert.deepEqual([...reportedSans(report, fen, 'k')].sort(), ['Bf4', 'Nc3']);
  assert.deepEqual([...reportedSans(report, fen, 'k', { noneAgain: true })], ['Nc3']);
});

/* ---------------------------------------------------------------- CONFLICT (his rule of 2026-12-16, about 14:30 UTC) */

import { conflictOf, enginesGap, RISK_DEFAULTS as RISK_DEFAULTS_T } from '../../../scripts/audit/risk.ts';

test('the engines\' gap in win points, the smaller engine\'s, by Lichess\'s curve', () => {
  // 0.00 to +0.70: about 6.4 win points; +0.68 to +1.82: about 10 (the coordinator's figures).
  assert.ok(Math.abs(enginesGap({ cdb: { ours: 0, best: 70 } })!.points - 6.4) < 0.05);
  assert.ok(Math.abs(enginesGap({ sf: { ours: 68, best: 182 } })!.points - 9.85) < 0.1);
  // Both engines: the smaller gap.
  assert.ok(Math.abs(enginesGap({ cdb: { ours: 73, best: 153 }, sf: { ours: 56, best: 151 } })!.points - 7.0) < 0.1);
  assert.deepEqual(conflictOf(7.0, 3.2), { flag: true, take: true });
  assert.deepEqual(conflictOf(6.7, 8.2), { flag: true, take: false });
  assert.deepEqual(conflictOf(3.0, 1.0), { flag: false, take: false }, 'under 4 win points: no conflict');
  assert.deepEqual(conflictOf(5, undefined), { flag: true, take: false }, 'no Practical value for theirs: flagged, his to weigh');
});

test('CONFLICT, his case (a): 8. Qxf4 at Practical d7 73.7 against 8. exf4 70.5, the engines 7.0 win points for exf4: exf4 is taken', () => {
  // The numbers as grow's calls.json kept them (h4-deep-2026-12-16, H2-d2).
  const o: ChooseIn = {
    rows5: [{ san: 'Qxf4', value: 72.9, said: 72.9, games: 52, cdb: 73 }, { san: 'exf4', value: 70.0, said: 70.0, games: 34, cdb: 153 }],
    screen: [{ san: 'exf4', cp: 151 }, { san: 'Qxf4', cp: 65 }, { san: 'Nh3', cp: 20 }],
  };
  const got = drive(o, { rows7: [{ san: 'Qxf4', value: 73.7, said: 73.7, games: 52, cdb: 73 }, { san: 'exf4', value: 70.5, said: 70.5, games: 34, cdb: 153 }], sf: { Qxf4: 56, exf4: 151 } });
  assert.equal(got.chosen.move, 'exf4');
  assert.equal(got.chosen.rule, 'the engines outweigh Practical');
  assert.ok(got.chosen.flags.includes('CONFLICT'));
  assert.equal(got.chosen.practical, 'Qxf4');
  assert.match(got.chosen.why, /the engines have exf4 7\.0 win points better \(ChessDB exf4 \+1\.53 against \+0\.73 \(7\.0 win points\), Stockfish 19 exf4 \+1\.51 against \+0\.56 \(8\.4 win points\)\), Practical has Qxf4 3\.2 ahead at depth 7 \(73\.7 against 70\.5\): the engines' gap is as large as Practical's lead or larger, so exf4 is taken/);
  // His system move forced: kept, flagged, named as the system's.
  const forced = drive({ ...o, forced: { move: 'Qxf4', reason: 'H2: the queen recaptures.' } }, { rows7: [], sf: { Qxf4: 56, exf4: 151 } });
  assert.equal(forced.chosen.move, 'Qxf4');
  assert.ok(forced.chosen.flags.includes('CONFLICT'));
  assert.match(forced.chosen.why, /Qxf4 is the system move \(--force\); the engines have exf4/);
  // A plan move gets no exemption: weighed like any other, exf4 taken, the plan named.
  const plan = drive({ ...o, prefer: { move: 'Qxf4', reason: 'H2: the queen recaptures.' } }, { rows7: [{ san: 'Qxf4', value: 73.7, said: 73.7, games: 52, cdb: 73 }, { san: 'exf4', value: 70.5, said: 70.5, games: 34, cdb: 153 }], sf: { Qxf4: 56, exf4: 151 } });
  assert.equal(plan.chosen.move, 'exf4');
  assert.match(plan.chosen.why, /Qxf4 had been chosen by the plan move/);
});

test('his case (b): 9. Qf3 (0.00) against 9. Qxd6 (+0.58, +0.83) and 9. g5: refuted with none kept within 5, the exchange rate takes Qxd6; with REFUTED out of the way it takes it too', () => {
  // grow's calls.json (h4-deep-2026-12-16): Practical d5 Qf3 74.3, Qxd6 69.0, g5 66.1, Be2 55.2; ChessDB 0.00, +0.58, +0.73,
  // +0.30; the screen Qxd6 +0.83, g5 +0.70, Be2 +0.39 (no Qf3). Stockfish on Qf3 by name: 0.00, as the app's panel had it.
  const o: ChooseIn = {
    rows5: [{ san: 'Qf3', value: 74.3, said: 74.3, games: 35, cdb: 0 }, { san: 'Qxd6', value: 69.0, said: 69.0, games: 20, cdb: 58 }, { san: 'g5', value: 66.1, said: 66.1, games: 8, cdb: 73 }, { san: 'Be2', value: 55.2, said: 55.2, games: 0, cdb: 30 }],
    screen: [{ san: 'Qxd6', cp: 83 }, { san: 'g5', cp: 70 }, { san: 'Be2', cp: 39 }],
  };
  const give = { rows7: [{ san: 'Qf3', value: 74.3, said: 74.3, games: 35, cdb: 0 }, { san: 'Qxd6', value: 69.0, said: 69.0, games: 20, cdb: 58 }], sf: { Qf3: 0, Qxd6: 83, g5: 70 } };
  const got = drive(o, give);
  assert.equal(got.chosen.move, 'Qxd6');
  // Both engines 0.58+ behind and at 0.00: refuted (his rule of the morning), but Qxd6 is 5.3 under at Practical, outside
  // the 5 the refutation rule takes a move within: it would ask. The exchange rate settles it: Qxd6's 5.3 win points
  // against Practical's 5.3 lead.
  assert.deepEqual(got.chosen.flags.filter((f) => ['REFUTED', 'CONFLICT', 'ASK'].includes(f)).sort(), ['CONFLICT', 'REFUTED']);
  assert.equal(got.chosen.practical, 'Qf3');
  // REFUTED set aside (at -0.01 or under only): the exchange rate decides, Qxd6's gap 5.3 win points (ChessDB's, the smaller)
  // against Practical's lead of 5.3: taken; g5's 6.4 against 8.2 is not.
  const conflict = drive({ ...o, numbers: { risk: { ...RISK_DEFAULTS_T, refuteAt: -1 } } }, give);
  assert.equal(conflict.chosen.move, 'Qxd6');
  assert.equal(conflict.chosen.rule, 'the engines outweigh Practical');
  assert.match(conflict.chosen.why, /the engines have Qxd6 5\.3 win points better .*Practical has Qf3 5\.3 ahead at depth 5 .*so Qxd6 is taken\. Also: the engines have g5 6\.4 win points better/);
});

import { conflictAt } from '../../../scripts/audit/moves.ts';

test('moves: CONFLICT lists the engines\' moves 4+ win points better, and takes one whose gap is as large as Practical\'s lead (his case b)', () => {
  const dr = (san: string, cp: number): DepthRow => ({ san, cp, plies: 20, shallow: false, why: [] });
  const p5 = { ours: 74.3, other: 'Qxd6', otherValue: 69.0, gap: 5.3, candidates: [{ san: 'Qf3', value: 74.3 }, { san: 'Qxd6', value: 69.0 }, { san: 'g5', value: 66.1 }, { san: 'Be2', value: 55.2 }] };
  const got = conflictAt({ ours: 'Qf3', p5, chessdb: [dr('', 73), dr('Qf3', 0), dr('Qxd6', 58), dr('g5', 73), dr('Be2', 30)] }, true, { ours: 0, best: 83, bestSan: 'Qxd6' })!;
  assert.equal(got.take, 'Qxd6');
  assert.match(got.words, /the engines have g5 6\.7 win points better .*Practical has Qf3 8\.2 ahead at depth 5; the engines have Qxd6 5\.3 win points better/);
  // Be2 (+0.30, 3.5 win points) is under the bar of 4: not named.
  assert.doesNotMatch(got.words, /Be2/);
  // His case (a) as moves reads it at depth 7: exf4 taken.
  const a = conflictAt({ ours: 'Qxf4', p7: { ours: 73.7, other: 'exf4', otherValue: 70.5, gap: 3.2, candidates: [{ san: 'Qxf4', value: 73.7 }, { san: 'exf4', value: 70.5 }] }, chessdb: [dr('', 153), dr('Qxf4', 73), dr('exf4', 153)] }, true, { ours: 56, best: 151, bestSan: 'exf4' })!;
  assert.equal(a.take, 'exf4');
  assert.equal(conflictAt({ ours: 'Qxf4', chessdb: [dr('', 80), dr('Qxf4', 73), dr('exf4', 80)] }, true, undefined), undefined, 'under 4 win points: nothing');
});
