// The depth tools (PLAN.md §5.308; the owner, 2026-12-21, after 5. Ne2's "17 positions of ours against 58" for 5. Bd3:
// "mostly because it's super shallow? It doesn't cover nearly the same depth as Bd3", and "Fix tools then regrow"):
//
// - `compare` reads each system's depth below a decision and says DEPTH UNEQUAL (exit 4) where two differ beyond the
//   tolerance, the theory rows NOT COMPARABLE, with the command that grows the shallower; at a like depth it does not.
// - `grow` at a root where another system is played grows as deep as it by itself; `--no-deep-like` opts out with a reason.
// - `--deep-like` reads a line in another study of the data repo.
// - `--regrow` keeps a discussed move below the root's move and grows an undiscussed one again.
//
// Controls run on this file (2026-12-21), each undone after it failed the test named:
// - depthUnequal ignoring the move numbers → "the depth of a system, and when two are unequal" and "compare: unlike depth";
// - growCommand's other system never taken unless --deep-like → "grow at a root with another system";
// - the regrow's discussed test left out (every move kept, as before) → "--regrow".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { chapterFileText } from '../../../src/core/pgn/write.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import type { Chapter } from '../../../src/core/study/model.ts';
import { compareTable, depthNotice, depthOf, depthPairs, depthUnequal, moveNumberOf, type SystemColumn } from '../../../scripts/audit/compare.ts';
import { otherSystem, systemsAt } from '../../../scripts/audit/systemsat.ts';
import { positionAt } from '../../../scripts/audit/grow.ts';
import { sideOf } from '../../../scripts/audit/study.ts';
import { positionKeyOf } from '../../../src/core/chess/positionKey.ts';
import { regrowCommand } from '../../../scripts/audit/growreplay.ts';
import { sansOf } from '../../../scripts/audit/study.ts';
import { AUDIT, growFixture, runAsync } from './growFixture.ts';

const chapterOf = (movetext: string, id = 'chMain01'): Chapter => {
  const p = parseChapterFile(`[Event "Test: Main"]\n[StudyName "Test"]\n[ChapterName "Main"]\n[Orientation "white"]\n\n${movetext} *\n`, id);
  if (!p.ok) throw new Error(p.reason);
  return p.chapter;
};

/* ------------------------------------------------------------------ the pure parts */

test('the depth of a system, and when two are unequal: the median reach 2 times apart, or the median line end a move apart', () => {
  assert.equal(moveNumberOf(1), 1);
  assert.equal(moveNumberOf(19), 10, "White's 10th move is ply 19");
  assert.equal(moveNumberOf(16), 8, "Black's 8th move is ply 16");
  // 5. Bd3 as measured on the study (median line end move 10, deepest 15) against 5. Ne2 (median 8, deepest 14).
  const bd3 = depthOf([15, 17, 19, 19, 19, 21, 21, 23, 29, 13, 19, 25].map((plies, i) => ({ plies, reach: 1 / (3000 + 500 * i), maia: i > 9 })));
  const ne2 = depthOf([13, 15, 15, 15, 15, 15, 15, 15, 15, 17, 19, 21, 27, 19].map((plies, i) => ({ plies, reach: 1 / (1500 + 100 * i), maia: false })));
  assert.deepEqual([bd3.ends, bd3.moveMedian, bd3.deepest, bd3.maia], [12, 10, 15, 2]);
  assert.deepEqual([ne2.ends, ne2.moveMedian, ne2.deepest], [14, 8, 14]);
  const u = depthUnequal(bd3, ne2)!;
  assert.equal(u.shallower, 'b');
  assert.ok(u.why.some((w) => /median line end move 10 against 8, 2 moves apart/.test(w)), u.why.join('; '));
  assert.ok(u.why.some((w) => /median reach 1 in 5,500 against 1 in 2,100, 2\.6 times apart/.test(w)), u.why.join('; '));
  // Within the bars: the same move numbers, reach 1.5 times apart.
  const like = depthOf([19, 19, 21].map((plies) => ({ plies, reach: 1 / 3000, maia: false })));
  const near = depthOf([19, 21, 19].map((plies) => ({ plies, reach: 1 / 4500, maia: false })));
  assert.equal(depthUnequal(like, near), undefined);
  // The move numbers alone (a control: without them the shallow tree of the same reach passed).
  const shallow = depthOf([13, 13, 15].map((plies) => ({ plies, reach: 1 / 3000, maia: false })));
  assert.equal(depthUnequal(like, shallow)?.shallower, 'b');
  // Another tolerance (audit.json's compare.depth).
  assert.equal(depthUnequal(like, shallow, { reach: 2, moves: 3 }), undefined);
});

test('compare\'s table: DEPTH UNEQUAL marks the theory rows NOT COMPARABLE and names the shallower; equal depth marks nothing', () => {
  const col = (name: string, positions: number, plies: number[], reach: number): SystemColumn => ({
    name,
    positions,
    decisions: [{ move: name === 'Bd3' ? 'Bd3' : 'Ne2', positions, depth: depthOf(plies.map((p) => ({ plies: p, reach, maia: false }))), first: [] }],
  });
  const bd3 = col('Bd3', 58, [19, 19, 21, 23], 1 / 5000);
  const ne2 = col('Ne2', 17, [15, 15, 17], 1 / 1500);
  const table = compareTable(['1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bb4'], [bd3, ne2]);
  assert.match(table, /\| Positions of ours below it \| 58 \(NOT COMPARABLE: DEPTH UNEQUAL\) \| 17 \(NOT COMPARABLE: DEPTH UNEQUAL\) \|/);
  assert.match(table, /\| Depth equal [^|]*\| DEPTH UNEQUAL: deeper than Ne2 \| DEPTH UNEQUAL: shallower than Bd3 \|/);
  assert.match(table, /\| Depth below it[^|]*\| 4 line end\(s\); reach median 1 in 5,000, a tenth under 1 in 5,000; move 11 median, 12 deepest \|/);
  const pairs = depthPairs([bd3, ne2], 1);
  assert.deepEqual(pairs.map((p) => [p.shallower, p.deeper]), [['Ne2', 'Bd3']]);
  const words = depthNotice(['1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bb4'], [bd3, ne2], pairs, () => 'node scripts/audit/audit.ts grow … --deep-like "…"');
  assert.match(words[0]!, /^DEPTH UNEQUAL at 1\. Nc3 d5 2\. d4 Nf6 3\. Bf4 e6 4\. e3 Bb4: Ne2 \(Ne2: 3 line end/);
  assert.match(words[1]!, /NOT A VERDICT/);
  assert.match(words[2]!, /--deep-like/);
  const even = compareTable(['1. Nc3 d5'], [col('Bd3', 58, [19, 19], 1 / 5000), col('Ne2', 50, [19, 21], 1 / 4000)]);
  assert.doesNotMatch(even, /NOT COMPARABLE|DEPTH UNEQUAL/);
  assert.match(even, /\| Depth equal [^|]*\| yes \| yes \|/);
});

test('the systems at a position: every move of ours there in any study, by any order, the most below first; the other one is not ours', () => {
  const a = chapterOf('1. d4 d5 2. Nf3 Nf6 3. c4');
  const b = chapterOf('1. d4 Nf6 2. Bf4 d5 3. e3 e6 4. Nd2 c5 5. c3', 'chOther01');
  // 1. d4 d5 2. Bf4 Nf6 is the same position as 1. d4 Nf6 2. Bf4 d5: by any move order.
  const key = positionKeyOf(positionAt(sansOf('1. d4 d5 2. Bf4 Nf6'))!);
  const found = systemsAt([{ sid: 'S1', name: 'One', chapters: [a] }, { sid: 'S2', name: 'Two', chapters: [b] }], key, sideOf, 'white');
  assert.deepEqual(found.map((x) => [x.sid, x.move, x.size, x.path.join(' ')]), [['S2', 'e3', 5, 'd4 Nf6 Bf4 d5']]);
  const root = positionKeyOf(positionAt(sansOf('1. d4 d5'))!);
  const both = systemsAt([{ sid: 'S1', name: 'One', chapters: [a, chapterOf('1. d4 d5 2. Bf4 Nf6 3. e3 e6 4. Nd2', 'chThird01')] }], root, sideOf, 'white');
  assert.deepEqual(both.map((x) => [x.move, x.size]), [['Bf4', 5], ['Nf3', 3]]);
  assert.equal(otherSystem(both, 'Bf4')?.move, 'Nf3', 'not the system grown');
  assert.equal(otherSystem(both, undefined)?.move, 'Bf4', 'no move of its own yet: the most below');
  assert.equal(systemsAt([{ sid: 'S1', name: 'One', chapters: [a] }], root, sideOf, 'black').length, 0, 'the other side\'s chapters are left out');
});

test("growreplay's command grows the tree again with --regrow, its folder read for the kept reports (ne2-regrow-2026-12-21)", () => {
  const cmd = regrowCommand({ study: '09So0H0F', chapter: 'mgXaDRk9', system: 'B (grow fix)', root: '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bb4' }, { reuseFrom: 'notes/x/grow-B', dir: 'W/grow-B2' });
  assert.equal(cmd, 'node scripts/audit/audit.ts grow ../repworks-data --study 09So0H0F --chapter mgXaDRk9 --line "1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bb4" --system "B (grow fix)" --regrow --dir W/grow-B2 --cache ~/cache/a --sf-cache ~/cache/sf --ort-node ~/ort --reuse-from notes/x/grow-B');
});

/* ------------------------------------------------------------------ the commands */

/** A scratch of the fixture's data repo with its chapter's moves replaced, committed. */
async function scratchWith(fx: Awaited<ReturnType<typeof growFixture>>, to: string, movetext: string): Promise<void> {
  const made = await runAsync([AUDIT, 'scratch', fx.repo, '--study', fx.sid, '--to', to], fx.env);
  assert.equal(made.status, 0, made.stderr + made.stdout);
  writeFileSync(join(to, 'studies', fx.sid, 'chMain01.pgn'), chapterFileText(chapterOf(movetext)));
  spawnSync('git', ['-C', to, 'add', '-A'], { env: fx.env });
  spawnSync('git', ['-C', to, 'commit', '-q', '-m', 'session: a system'], { env: fx.env });
}

test('compare: unlike depth gives DEPTH UNEQUAL (exit 4) with the command for the shallower; like depth does not', { timeout: 300_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-depth-compare-'));
  // Today 2. Nf3 Nf6 3. c4: one line end at move 3, reached 0.6 x 0.7.
  // Study002 holds a deep 2. c4 in a chapter of its own (5. Bd3 in JX3v8kXM against 5. Ne2 in the trial study).
  const fx = await growFixture(dir, { plain: true, studies: [{ sid: 'Study002', name: 'Other', movetext: '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3' }] });
  try {
    const deep = join(dir, 'deep');
    await scratchWith(fx, deep, '1. d4 d5 (1... Nf6 2. c4) 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3');
    const like = join(dir, 'like');
    await scratchWith(fx, like, '1. d4 d5 (1... Nf6 2. c4) 2. c4 e6 3. Nc3');
    const base = [AUDIT, 'compare', fx.repo, '--study', fx.sid, '--chapter', 'chMain01', '--system', `Now=${fx.repo}`, '--at', '1. d4 d5', '--cache', join(dir, 'cache')];
    const out = join(dir, 'unlike.md');
    const got = await runAsync([...base, '--system', `C=${deep}`, '--out', out, '--json'], fx.env, 280_000);
    assert.equal(got.status, 4, got.stderr + got.stdout);
    const md = readFileSync(out, 'utf8');
    // Folders as they are from here, never the machine's own path (PLAN.md §5.309).
    const shown = (p: string) => relative(process.cwd(), p).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    assert.match(md, new RegExp(`--cache ${shown(join(dir, 'cache'))} `));
    assert.match(md, /\*\*DEPTH UNEQUAL\*\* below 1\. d4 d5: NOT A VERDICT/);
    assert.match(md, /DEPTH UNEQUAL at 1\. d4 d5: Now \(Nf3: 1 line end\(s\); reach median 1 in 2[^)]*move 3 median, 3 deepest\) against C \(c4: 1 line end\(s\);[^)]*move 6 median, 6 deepest; 1 with a share by Maia\)/);
    assert.match(md, /the median line end move 3 against 6, 3 moves apart \(the bar 1\)/);
    assert.match(md, /\| Positions of ours below it \| \d+ \(NOT COMPARABLE: DEPTH UNEQUAL\) \| \d+ \(NOT COMPARABLE: DEPTH UNEQUAL\) \|/);
    // The shallower is the study as it stands: grown on below its move, kept, as deep as C's line in C's checkout.
    assert.match(md, new RegExp(`audit\\.ts grow ${shown(fx.repo)} --study ${fx.sid} --chapter chMain01 --system Now --line "1\\. d4 d5" --keep-below --deep-like "1\\. d4 d5 2\\. c4" --deep-like-from ${shown(deep)}`));
    const json = JSON.parse(readFileSync(join(dir, 'unlike.json'), 'utf8')) as { depth: { tolerance: { reach: number; moves: number }; unequal: { shallower: string; deeper: string; command: string }[] } };
    assert.deepEqual(json.depth.tolerance, { reach: 2, moves: 1 });
    assert.deepEqual(json.depth.unequal.map((p) => [p.shallower, p.deeper]), [['Now', 'C']]);
    // A system read in another study's chapter: the command names that chapter, and its cost against the first is not counted.
    const out3 = join(dir, 'other.md');
    const other = await runAsync([...base, '--system', `O=${fx.repo}#Study002/chStudy0`, '--out', out3], fx.env, 280_000);
    assert.equal(other.status, 4, other.stderr + other.stdout);
    const md3 = readFileSync(out3, 'utf8');
    assert.match(md3, /--keep-below --deep-like "1\. d4 d5 2\. c4" --deep-like-chapter Study002\/chStudy0 --dir/);
    assert.match(md3, /\| Positions of ours in the chapter \| \d+ in Study001\/chMain01 \(NOT COMPARABLE: DEPTH UNEQUAL\) \| \d+ in Study002\/chStudy0 \(NOT COMPARABLE: DEPTH UNEQUAL\) \|/);
    assert.match(md3, /\| Your positions that go \| none \| Study002\/chStudy0, another chapter than Now's Study001\/chMain01: not counted \|/);
    // Like depth: 2. c4 e6 3. Nc3, move 3, reached 0.6 x 0.6 against 0.6 x 0.7.
    const out2 = join(dir, 'like.md');
    const even = await runAsync([...base, '--system', `L=${like}`, '--out', out2], fx.env, 280_000);
    assert.notEqual(even.status, 4, even.stderr + even.stdout);
    const md2 = readFileSync(out2, 'utf8');
    assert.doesNotMatch(md2, /DEPTH UNEQUAL|NOT COMPARABLE/);
    assert.match(md2, /\| Depth equal [^|]*\| yes \| yes \|/);
    assert.match(md2, /Depth: every system's line ends below each decision within the tolerance/);
  } finally {
    await fx.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('grow at a root with another system: deep by itself, as deep as the one with the most below it, in another study; --deep-like reads another study; --no-deep-like opts out', { timeout: 300_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-depth-grow-'));
  // Study002 plays 2. Bf4 at the root, more below it than today's 2. Nf3 in Study001.
  const fx = await growFixture(dir, {
    studies: [{ sid: 'Study002', name: 'Other', movetext: '1. d4 d5 2. Bf4 Nf6 3. e3 e6 4. Nd2' }],
    games: { '1. d4 d5 2. Bf4': { Nf6: 800, c5: 200 }, '1. d4 d5 2. Bf4 Nf6 3. e3': { e6: 900, c5: 100 } },
  });
  try {
    const common = [AUDIT, 'grow', fx.repo, '--study', fx.sid, '--chapter', 'chMain01', '--line', '1. d4 d5', '--system', 'C', '--cut', '1. d4 d5 2. Nf3', '--force', '1. d4 d5 => c4: the system', '--cache', join(dir, 'cache'), '--sf-cache', join(dir, 'sf'), '--nodes', '20000', '--engines', '2', '--no-judge', '--depth', '2'];
    const auto = await runAsync([...common, '--dir', join(dir, 'auto')], fx.env, 280_000);
    assert.ok(auto.status === 0 || auto.status === 1, auto.stderr);
    assert.match(auto.stderr, /grow: deep mode by itself \(PLAN\.md §5\.308\): another system is played at the root, Bf4 in Other, chapter "Main" \(Study002\/chStudy0: 1\. d4 d5 2\. Bf4\), 5 move\(s\) with it; grown as deep as it/);
    const md = readFileSync(join(dir, 'auto', 'grow.md'), 'utf8');
    assert.match(md, /- \*\*Deep mode\*\* \(taken by itself, PLAN\.md §5\.308: another system is played at the root; --no-deep-like "<reason>" opts out\): as deep as Bf4 in Other/);
    assert.match(md, /The other moves at the root: Nf3 in Test, chapter "Main"/);
    assert.match(md, /- \*\*Depth reached\*\* \(compare's check.*?\): 1\. d4 d5 2\. Bf4: 1 line end\(s\); reach median 1 in 2[^;]*; move 4 median, 4 deepest; this tree: [^:]+: (met|NOT MET)/);
    assert.match(md, /## Depth \(deep mode: as deep as 1\. d4 d5 2\. Bf4; the owner, 2026-12-16\)/);
    const info = JSON.parse(readFileSync(join(dir, 'auto', 'grow.json'), 'utf8')) as { deepLike: { by: string; study: string; chapter: string } };
    assert.deepEqual([info.deepLike.by, info.deepLike.study], ['itself', 'Study002']);
    // --deep-like names a line another study has: read there.
    const given = await runAsync([...common, '--dir', join(dir, 'given'), '--deep-like', '1. d4 d5 2. Bf4'], fx.env, 280_000);
    assert.ok(given.status === 0 || given.status === 1, given.stderr);
    assert.match(given.stderr, /grow: --deep-like: 1\. d4 d5 goes on at 1\. d4 d5 \(Other, chapter "Main"\): read there/);
    assert.match(readFileSync(join(dir, 'given', 'grow.md'), 'utf8'), /- \*\*Deep mode\*\* \(--deep-like\): as deep as Bf4 in Other/);
    // A line no chapter has.
    const none = await runAsync([...common, '--dir', join(dir, 'none'), '--deep-like', '1. d4 d5 2. g3'], fx.env);
    assert.equal(none.status, 2);
    assert.match(none.stderr, /--deep-like: no repertoire or trial chapter of the side in the data repo plays g3 after 1\. d4 d5/);
    // Opted out, with the reason kept.
    const out = await runAsync([...common, '--dir', join(dir, 'out'), '--no-deep-like', 'a sideline, not compared'], fx.env, 280_000);
    assert.ok(out.status === 0 || out.status === 1, out.stderr);
    assert.doesNotMatch(out.stderr, /deep mode/);
    const md3 = readFileSync(join(dir, 'out', 'grow.md'), 'utf8');
    assert.match(md3, /- \*\*Not grown deep\*\* \(--no-deep-like\): "a sideline, not compared"\. Other systems at the root: Bf4 in Other[^;]*; Nf3 in Test/);
    assert.doesNotMatch(md3, /## Depth/);
    const bare = await runAsync([...common, '--dir', join(dir, 'bare'), '--no-deep-like'], fx.env);
    assert.equal(bare.status, 2, 'the reason is wanted');
  } finally {
    await fx.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('--regrow: below the root\'s move a discussed move is kept, an undiscussed one grown again and named (ne2-regrow-2026-12-21)', { timeout: 300_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-depth-regrow-'));
  // His three moves below 2. Nf3: 3. c4 against 2... Nf6, 3. e3 against 2... c5 (discussed: corrections.md), 3. Bf4 against 2... e6.
  const fx = await growFixture(dir, {
    plain: true,
    movetext: '1. d4 d5 2. Nf3 Nf6 (2... c5 3. e3) (2... e6 3. Bf4) 3. c4',
    corrections: '- 2026-12-20: 1. d4 d5 2. Nf3 c5 3. e3 stays: his word.\n',
  });
  try {
    const common = [AUDIT, 'grow', fx.repo, '--study', fx.sid, '--chapter', 'chMain01', '--line', '1. d4 d5', '--system', 'R', '--cache', join(dir, 'cache'), '--sf-cache', join(dir, 'sf'), '--nodes', '20000', '--engines', '2', '--no-judge', '--depth', '2'];
    // Without --regrow every move below 2. Nf3 is kept (the fault the batch met).
    const kept = await runAsync([...common, '--dir', join(dir, 'kept')], fx.env, 280_000);
    assert.ok(kept.status === 0 || kept.status === 1, kept.stderr);
    const keptCalls = JSON.parse(readFileSync(join(dir, 'kept', 'calls.json'), 'utf8')) as { line: string; move: string; rule: string }[];
    assert.equal(keptCalls.find((c) => c.line === '1. d4 d5 2. Nf3 Nf6')?.move, 'c4');
    const got = await runAsync([...common, '--dir', join(dir, 'regrow'), '--regrow'], fx.env, 280_000);
    assert.ok(got.status === 0 || got.status === 1, got.stderr);
    const calls = JSON.parse(readFileSync(join(dir, 'regrow', 'calls.json'), 'utf8')) as { line: string; move: string; rule: string }[];
    const at = (line: string) => calls.find((c) => c.line === line);
    assert.deepEqual([at('1. d4 d5 2. Nf3 c5')?.move, at('1. d4 d5 2. Nf3 c5')?.rule], ['e3', 'forced'], 'discussed: kept');
    assert.deepEqual([at('1. d4 d5 2. Nf3 Nf6')?.move, at('1. d4 d5 2. Nf3 Nf6')?.rule], ['Bf4', 'Practical'], 'not discussed: grown again (Practical 58 against his 57)');
    const md = readFileSync(join(dir, 'regrow', 'grow.md'), 'utf8');
    assert.match(md, /- \*\*Regrown\*\* \(--regrow, PLAN\.md §5\.308\): below 1\. d4 d5 2\. Nf3 only his discussed moves are kept \(forced, 1\): 1\. d4 d5 2\. Nf3 c5 3\. e3 \(named in corrections\.md\)\. Grown again by the rules \(2\)/);
    assert.match(md, /1\. d4 d5 2\. Nf3 Nf6 3\. c4/);
    assert.match(md, /1\. d4 d5 2\. Nf3 e6 3\. Bf4/);
    const info = JSON.parse(readFileSync(join(dir, 'regrow', 'grow.json'), 'utf8')) as { regrow: { kept: { move: string; why: string }[]; regrown: { line: string; his: boolean }[] } };
    assert.deepEqual(info.regrow.kept.map((k) => [k.move, k.why]), [['e3', 'named in corrections.md']]);
    assert.deepEqual(info.regrow.regrown.map((r) => r.line).sort(), ['1. d4 d5 2. Nf3 Nf6 3. c4', '1. d4 d5 2. Nf3 e6 3. Bf4']);
    // --regrow with --keep-below: one or the other.
    const both = await runAsync([...common, '--dir', join(dir, 'both'), '--regrow', '--keep-below'], fx.env);
    assert.equal(both.status, 2);
    assert.match(both.stderr, /--regrow grows below the root's move afresh and --keep-below keeps what stands there/);
  } finally {
    await fx.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
