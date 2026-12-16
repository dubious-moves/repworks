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
