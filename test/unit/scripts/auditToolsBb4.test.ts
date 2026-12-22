// The faults the batches simplify-bb4-2026-12-22 and merge-bb4-2026-12-22 reported (PLAN.md §5.310), each on its case:
// compare's depth past a "transposes to" note and its one search a position, lines --sf and lint by one set of bands, WENT
// NOWHERE once a comment line, no deep mode against a single move, and cost's one reading of the history. Two are beside
// what they change: a list counted by its own items (chapterDiff.test.ts) and chapter-diff --net's whose (chapterDiffNet.test.ts);
// lint's ranked questions in audit.test.ts. And two the batch trials-merge-2026-12-22 asked for: archives, and where a list's
// positions stand now.
//
// Controls run on this file (2026-12-22), each undone after it failed the test named:
// - lineEnds without its `places` (the depth as it was) → "the line ends past a note" and "compare: a system that transposes";
// - practicalAt reading each system's move by itself → "compare: a system that transposes" (the two rows of two reports shown);
// - likeSingle never set → "grow against a system of one move";
// - runsOf stopping at the first version → "the newest run of versions".
// - nextItems and the ledger reading an archive as any chapter → "archive";
// - holdersIn without the comments' lines → "review-answers: under each position".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { tmpdir } from 'node:os';
import { makeFen } from 'chessops/fen';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { chapterFileText } from '../../../src/core/pgn/write.ts';
import type { Chapter } from '../../../src/core/study/model.ts';
import { practicalValued } from '../../../src/core/explorer/search.ts';
import { mergeReport, type PositionResult } from '../../../scripts/practical-lib.ts';
import { markFor } from '../../../scripts/audit/clickables.ts';
import { depthOf, depthText, oneSearch } from '../../../scripts/audit/compare.ts';
import { costIndex, costOf } from '../../../scripts/audit/cost.ts';
import { wentNowhere, wentNowhereTexts } from '../../../scripts/audit/deps.ts';
import { positionAt } from '../../../scripts/audit/grow.ts';
import { lineEnds, narrowStep, notedFens } from '../../../scripts/audit/growrun.ts';
import { behindText } from '../../../scripts/audit/judge.ts';
import { placesOf } from '../../../scripts/audit/notes.ts';
import { holdersIn, holdersText } from '../../../scripts/audit/holders.ts';
import { parseAuditState } from '../../../scripts/audit/state.ts';
import { nodeAtSans, sansOf, visits } from '../../../scripts/audit/study.ts';
import { runsOf } from '../../../scripts/audit/whose.ts';
import { gitBlobs } from '../../../scripts/data-repo.ts';
import { AUDIT, growFixture, runAsync } from './growFixture.ts';

const chapter = (movetext: string, id = 'chMain01', name = 'Main'): Chapter => {
  const p = parseChapterFile(`[Event "Test: ${name}"]\n[StudyName "Test"]\n[ChapterName "${name}"]\n[Orientation "white"]\n\n${movetext} *\n`, id);
  assert.ok(p.ok);
  return p.chapter;
};

/* ------------------------------------------------------------------ 1. the depth past a note */

/** Every reply at a half, on a hundred games. */
const half = { games: async (fen: string) => ({ total: 100, moves: ['d5', 'Nf6', 'e6', 'c5', 'g6', 'Nc6', 'O-O', 'Bb4'].map((san) => ({ san, uci: '', white: 25, draws: 0, black: 25 })), fen }) as never };

test('the line ends past a note: on the opponent\'s move or ours, followed where the position goes on, once, its reach every note\'s; one into the system itself adds none (9. Qd2 Nc6, simplify-bb4-2026-12-22)', async () => {
  // 2. Nf3 against 1... Nf6 ends one move short, on 2... d5: the position after 1. d4 d5 2. Nf3 Nf6, which goes on.
  const main = '1. d4 d5 (1... Nf6 2. Nf3 d5 {transposes to 1. d4 d5 2. Nf3 Nf6}) 2. Nf3 Nf6 3. c4 e6 (3... c5 4. e3) 4. Nc3';
  const c = chapter(main);
  const below = sansOf('1. d4 Nf6 2. Nf3');
  assert.deepEqual(await lineEnds(c, below, 0.4, half, 20), [], 'without the places a note is no line end: what compare read');
  const got = await lineEnds(c, below, 0.4, half, 20, placesOf([c]));
  assert.deepEqual(got.map((e) => [e.line, e.plies, e.reach.toFixed(3), e.noted]), [
    ['1. d4 Nf6 2. Nf3 d5 3. c4 e6 4. Nc3', 7, '0.100', true],
    ['1. d4 Nf6 2. Nf3 d5 3. c4 c5 4. e3', 7, '0.100', true],
  ]);
  assert.equal(depthText(depthOf(got)), '2 line end(s); reach median 1 in 10, a tenth under 1 in 10; move 4 median, 4 deepest; 2 past a "transposes to" note, where the position goes on');
  // The positions asked ahead are those whose games the walk needs past the note.
  assert.deepEqual(notedFens(c, below, placesOf([c])), [makeFen(positionAt(sansOf('1. d4 d5 2. Nf3 Nf6 3. c4'))!.toSetup())]);

  // The note on our move: the same, from the replies after it. Two of the system's lines into one position: its reach added up.
  const two = chapter('1. d4 d5 2. c4 (2. Nf3 Nf6 (2... e6 3. c4 Nf6 4. Nc3 {transposes to 1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Nf3}) 3. c4 e6 4. Nc3 {transposes to 1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Nf3}) 2... e6 3. Nc3 Nf6 4. Nf3 c5 5. e3');
  const ours = await lineEnds(two, sansOf('1. d4 d5 2. Nf3'), 1, half, 20, placesOf([two]));
  assert.equal(ours.length, 1);
  assert.equal(ours[0]!.reach.toFixed(4), (2 * 0.25 * 0.5).toFixed(4));
  assert.equal(ours[0]!.plies, 9);
  // A note into the system's own line is counted there, and a note to a position nothing goes on from ends the line on our move.
  const own = chapter('1. d4 d5 2. Nf3 Nf6 (2... e6 3. c4 Nf6 {transposes to 1. d4 d5 2. Nf3 Nf6 3. c4 e6}) 3. c4 e6 4. Nc3');
  assert.deepEqual((await lineEnds(own, sansOf('1. d4 d5 2. Nf3'), 1, half, 20, placesOf([own]))).map((e) => [e.line, e.noted]), [['1. d4 d5 2. Nf3 Nf6 3. c4 e6 4. Nc3', undefined]]);
  const nowhere = chapter('1. d4 d5 2. Nf3 {transposes to nowhere}');
  assert.deepEqual((await lineEnds(nowhere, sansOf('1. d4 d5 2. Nf3'), 1, half, 20, placesOf([nowhere]))).map((e) => e.plies), [3]);
});

test('deep mode\'s second aim counts the ends past notes: enough of them deep, and nothing is carried on', () => {
  const node = (line: string, reach: number) => ({ path: sansOf(line), reach, replies: [{ san: 'e6', reach: reach / 2, share: 0.5, key: 'k' }] }) as never;
  const ends = [node('1. d4 d5', 0.1)];
  assert.equal(narrowStep(ends, 4, 0.0001).picks?.length, 1);
  assert.deepEqual(narrowStep(ends, 4, 0.0001, [{ plies: 9, reach: 0.1 }, { plies: 9, reach: 0.1 }]), { met: true });
});

/* ------------------------------------------------------------------ 2. one search */

test('one search over the moves compared: the newest entry with them all, one it can read first; an entry two runs filled is two searches', () => {
  const entry = (at: string, rows: { san: string; value?: number; unvalued?: number; searched?: string }[]) => ({ at, candidates: rows.map((r) => ({ state: 'value', ...r })) });
  // 8. Rg3 against 8. Bg3 as the batch had them: the study's report, the scratch's, and one search over both.
  const study = entry('3', [{ san: 'Rg3', value: 78.3 }]);
  const scratch = entry('4', [{ san: 'Bg3', value: 79.4 }]);
  const both = entry('1', [{ san: 'Rg3', value: 78.3 }, { san: 'Bg3', value: 76.5 }]);
  assert.equal(oneSearch([scratch, study], ['Rg3', 'Bg3'], practicalValued), undefined);
  const got = oneSearch([scratch, study, both], ['Rg3', 'Bg3'], practicalValued)!;
  assert.equal(got.entry, both);
  assert.deepEqual([got.row('Rg3').value, got.row('Bg3').value], [78.3, 76.5]);
  assert.equal(oneSearch([scratch, study, both], ['Bg3'], practicalValued)!.entry, scratch, 'one move alone: the newest');
  const unread = entry('2', [{ san: 'Rg3', value: 70 }, { san: 'Bg3', value: 90, unvalued: 0.5 }]);
  assert.equal(oneSearch([unread, both], ['Rg3', 'Bg3'], practicalValued)!.entry, both, 'one whose rows can be read comes first');
  assert.equal(oneSearch([unread], ['Rg3', 'Bg3'], practicalValued)!.entry, unread, 'else the search is there, a row of it UNVALUED');
  // practical.ts resumed: the second run asked the missing move alone.
  const run = (at: string, san: string, value: number) => ({ label: '', line: '', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', settings: '', key: 'k', autoRows: false, candidates: [{ san, state: 'value', value, games: 10 }], requests: { explorer: 0, chessdb: 0, explorer429: 0, chessdb429: 0 }, seconds: 0, at }) as unknown as PositionResult;
  const merged = mergeReport(mergeReport({ positions: [] }, run('1', 'e4', 55)), run('2', 'd4', 54)).positions[0]!;
  assert.deepEqual(merged.candidates.map((c) => c.searched), ['1', '2']);
  assert.equal(oneSearch([merged], ['e4', 'd4'], practicalValued), undefined);
  assert.ok(oneSearch([merged], ['d4'], practicalValued));
});

test('compare: a system that transposes at once has the depth of where it goes on, and the two moves\' Practical comes from one search, named', { timeout: 300_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-bb4-compare-'));
  // At 1. d4 Nf6: today 2. Nf3 d5 {transposes to 1. d4 d5 2. Nf3 Nf6}, which goes on 3. c4 e6 4. Nc3; the other 2. c4 e6 3. Nc3 Bb4 4. e3.
  const fx = await growFixture(dir, { rootNote: true, games: { '1. d4 d5 2. Nf3 Nf6 3. c4': { e6: 600, c5: 400 }, '1. d4 Nf6 2. c4': { e6: 600, g6: 400 }, '1. d4 Nf6 2. c4 e6 3. Nc3': { Bb4: 600, d5: 400 } } });
  try {
    const other = join(dir, 'other');
    assert.equal((await runAsync([AUDIT, 'scratch', fx.repo, '--study', fx.sid, '--to', other], fx.env)).status, 0);
    writeFileSync(join(other, 'studies', fx.sid, 'chMain01.pgn'), chapterFileText(chapter('1. d4 d5 (1... Nf6 2. c4 e6 3. Nc3 Bb4 4. e3) 2. Nf3 Nf6 3. c4 e6 4. Nc3')));
    const reports = join(dir, 'reports');
    mkdirSync(reports);
    const report = (name: string, at: string, rows: Record<string, number>) => writeFileSync(join(reports, name), JSON.stringify({ positions: [5, 7].map((depth) => ({ fen: makeFen(positionAt(sansOf('1. d4 Nf6'))!.toSetup()), key: JSON.stringify({ depth }), at, candidates: Object.entries(rows).map(([san, value]) => ({ san, state: 'value', value: value + depth / 10, games: 500 })) })) }));
    report('study.json', '2026-12-22T10:00:00.000Z', { Nf3: 60 });
    report('scratch.json', '2026-12-22T11:00:00.000Z', { c4: 63 });
    const out = join(dir, 'compare.md');
    const base = [AUDIT, 'compare', fx.repo, '--study', fx.sid, '--chapter', 'chMain01', '--system', `Now=${fx.repo}`, '--system', `C=${other}`, '--at', '1. d4 Nf6', '--cache', join(dir, 'cache'), '--practical', reports, '--no-batches', '--out', out, '--json'];
    const first = await runAsync(base, fx.env, 280_000);
    const md = readFileSync(out, 'utf8');
    // Not 4: until §5.310 "no line end" against one, DEPTH UNEQUAL.
    assert.equal(first.status, 1, first.stderr + first.stdout);
    assert.match(md, /\| Depth below it[^|]*\| 1 line end\(s\); reach median 1 in \d+, a tenth under 1 in \d+; move 4 median, 4 deepest; 1 past a "transposes to" note, where the position goes on \| 1 line end\(s\);[^|]*move 4 median, 4 deepest \|/);
    assert.doesNotMatch(md, /DEPTH UNEQUAL|NOT COMPARABLE/);
    // Two reports, a move each: nothing is set side by side.
    assert.match(md, /\| Practical d5 \/ d7 [^|]*\| - \/ - \| - \/ - \|/);
    assert.match(md, /- At 1\. d4 Nf6: d5, over Nf3, c4: NO ONE SEARCH has them all, so nothing is shown/);
    assert.match(md, /NOT COMPLETE: Practical has no kept report for \d+ position/);
    // One search over both, though older: its numbers, and its name.
    report('both.json', '2026-12-22T09:00:00.000Z', { Nf3: 60, c4: 58 });
    await runAsync(base, fx.env, 280_000);
    const md2 = readFileSync(out, 'utf8');
    assert.match(md2, /\| Practical d5 \/ d7 [^|]*\| 60\.5 \/ 60\.7 \| 58\.5 \/ 58\.7 \|/);
    assert.match(md2, /- At 1\. d4 Nf6: d5, over Nf3, c4: [^;]*both\.json, 2026-12-22T09:00:00\.000Z; d7, over Nf3, c4: [^;]*both\.json/);
    const json = JSON.parse(readFileSync(join(dir, 'compare.json'), 'utf8')) as { searches: { practical: { depth: number; moves: string[]; from?: { file: string } }[] }[]; systems: { decisions: { d7?: number }[] }[] };
    assert.deepEqual(json.searches[0]!.practical.map((s) => [s.depth, s.moves.join()]), [[5, 'Nf3,c4'], [7, 'Nf3,c4']]);
    assert.deepEqual(json.systems.map((s) => s.decisions[0]!.d7), [60.7, 58.7]);
    // --ask asks one question of both moves.
    rmSync(join(reports, 'both.json'));
    const asked = join(dir, 'asked');
    await runAsync([...base, '--ask', '--dir', asked], fx.env, 280_000);
    const pin = JSON.parse(readFileSync(join(asked, 'compare-d7.json'), 'utf8')) as { moves: string; candidates: string[] }[];
    assert.deepEqual(pin, [{ moves: '1. d4 Nf6', candidates: ['Nf3', 'c4'] }]);
  } finally {
    await fx.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

/* ------------------------------------------------------------------ 3. one set of bands */

test('lines --sf flags a move of ours by lint\'s bands: 0.54 behind and 3.7 win% is no flag, unmarked, as lint says no band marks it', () => {
  assert.equal(markFor(3.7), '');
  assert.equal(behindText('Nf3', '', 0.54, 'Qd2', -10, 3.7), ' | Nf3 is 0.54 behind Qd2 (3.7 win%: no band gives it a mark, no flag)');
  // At and over the first band both tools ask for the mark.
  assert.equal(markFor(5.2), '?!');
  assert.equal(behindText('Nf3', '', 0.58, 'Qd2', -10, 5.2), ' | Nf3 is 0.58 behind Qd2 FLAG (5.2 win%: ?! by the bands)');
  assert.doesNotMatch(behindText('Nf3', '?!', 0.58, 'Qd2', -10, 5.2), /FLAG/);
});

/* ------------------------------------------------------------------ 4. a comment line once */

test('WENT NOWHERE names a comment\'s line once, by its first such position, with how many follow (18 identical lines in simplify-bb4-2026-12-22)', () => {
  const before = chapter('1. d4 d5 (1... Nf6 2. Nf3 {(2... d5 3. Bf4 e6 4. e3) (2... g6 3. c4)} 2... e6 3. c4) 2. Nf3 Nf6 3. Bf4 e6 4. e3 Bd6 5. Bg3');
  const after = chapter('1. d4 d5 (1... Nf6 2. Nf3 {(2... d5 3. Bf4 e6 4. e3) (2... g6 3. c4)} 2... e6 3. c4) 2. c4');
  const found = wentNowhere([before], [after]);
  assert.equal(found.length, 4, 'each position is found');
  const said = wentNowhereTexts(found);
  assert.equal(said.length, 1);
  assert.match(said[0]!, /^the comment at 1\. d4 Nf6 2\. Nf3, its line \(2\.\.\. d5 3\. Bf4 e6 4\. e3\), reaches 1\. d4 Nf6 2\. Nf3 d5 \(Main\), which went on before at 1\. d4 d5 2\. Nf3 Nf6 \(Main\) and goes on nowhere in this study now; so do 3 more position\(s\) further on that line$/);
});

/* ------------------------------------------------------------------ 5. deep mode and a single move */

test('grow against a system of one move: the like depth is the move itself, so no deep mode, met at once (8. Bg3 against 8. Rg3, simplify-bb4-2026-12-22)', { timeout: 300_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-bb4-single-'));
  const fx = await growFixture(dir, { movetext: '1. d4 d5 (1... Nf6 2. c4) 2. Nf3' });
  try {
    const base = [AUDIT, 'grow', fx.repo, '--study', fx.sid, '--chapter', 'chMain01', '--line', '1. d4 d5', '--system', 'C', '--cut', '1. d4 d5 2. Nf3', '--cache', join(dir, 'cache'), '--sf-cache', join(dir, 'sf'), '--nodes', '20000', '--engines', '2', '--no-judge'];
    const info = (work: string) => JSON.parse(readFileSync(join(work, 'grow.json'), 'utf8')) as { deepLike: { line: string; by: string; single?: boolean; met: boolean }; findings: string[] };
    for (const [name, more] of [['itself', []], ['given', ['--deep-like', '1. d4 d5 2. Nf3']]] as const) {
      const work = join(dir, name);
      const got = await runAsync([...base, '--dir', work, ...more], fx.env);
      assert.equal(got.status, 0, got.stderr);
      const md = readFileSync(join(work, 'grow.md'), 'utf8');
      assert.match(md, /- \*\*Deep mode\*\*: not applied\. The other system at the root, [^\n]*, is a single-move branch: its depth is the move itself, met at once/);
      assert.doesNotMatch(md, /NOT MET|## Depth \(deep mode/);
      assert.deepEqual([info(work).deepLike.single, info(work).deepLike.met, info(work).deepLike.by], [true, true, name]);
      // Grown at the judge's own lowest bar, not to the reach of the root.
      assert.equal((JSON.parse((JSON.parse(readFileSync(join(work, 'tree.json'), 'utf8')) as { stamp: string }).stamp) as { floor: number; deep?: unknown }).deep, undefined);
    }
  } finally {
    await fx.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

/* ------------------------------------------------------------------ 6. the history read once */

test('the newest run of versions that hold each move, read in one walk a version, is what each move asked by itself gives', () => {
  // Newest first: a move taken out and put back, a subtree that came whole, a move written with and without its "+".
  const versions = [
    '1. d4 d5 (1... Nf6 2. c4 e6 3. Nc3 Bb4) (1... e5 2. dxe5 Bb4+ 3. c3) 2. c4 e6 3. Nc3',
    '1. d4 d5 (1... Nf6 2. c4 e6 3. Nc3 Bb4) (1... e5 2. dxe5 Bb4 3. c3) 2. c4 e6',
    '1. d4 d5 (1... Nf6 2. c4 e6) 2. c4 e6 3. Nc3',
    '1. d4 Nf6 2. c4 e6 (2... g6 3. Nc3)',
  ].map((m) => chapter(m));
  const now = versions[0]!;
  let read = 0;
  const run = runsOf(now, versions.length, (i) => (read++, versions[i]));
  for (const v of visits(now)) {
    const held = versions.findIndex((x) => nodeAtSans(x, v.path) === undefined);
    assert.deepEqual(run(v.path), { held: held < 0 ? versions.length : held, whole: held < 0 }, v.path.join(' '));
  }
  assert.equal(read, versions.length, 'each version once, whatever the number of moves');
  assert.equal(run(['e4']), undefined);
  // Only as far back as a move needs.
  let few = 0;
  runsOf(now, versions.length, (i) => (few++, versions[i]))(sansOf('1. d4 d5 2. c4 e6 3. Nc3'));
  assert.equal(few, 2);
});

test('cost: several lines in one run, each as it is alone, and the history read in batches, not a git process a version (25 s a line on his PC)', { timeout: 120_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-bb4-cost-'));
  const fx = await growFixture(dir, { movetext: '1. d4 d5 2. c4', message: 'desktop: 1 study file' });
  try {
    const file = join(fx.repo, 'studies', fx.sid, 'chMain01.pgn');
    const git = (...a: string[]) => {
      const r = spawnSync('git', ['-C', fx.repo, ...a], { env: fx.env, encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
      return r.stdout;
    };
    // Thirty versions, his device's and a session's in turn, each a move longer.
    const more = ['e6', '3. Nc3', 'Nf6', '4. Bg5', 'Be7', '5. e3', 'O-O', '6. Nf3', 'h6', '7. Bh4', 'b6', '8. cxd5', 'Nxd5', '9. Bxe7', 'Qxe7', '10. Nxd5', 'exd5', '11. Be2', 'Be6', '12. O-O', 'c5', '13. dxc5', 'bxc5', '14. Qa4', 'Qb7', '15. Qa3', 'Nd7', '16. Rfc1', 'Rfc8', '17. b3'];
    more.forEach((_, i) => {
      writeFileSync(file, chapterFileText(chapter(`1. d4 d5 2. c4 ${more.slice(0, i + 1).join(' ')}`)));
      git('commit', '-qam', i % 4 < 2 ? 'desktop: 1 study file' : 'session: a move');
    });
    // git through a wrapper that writes each call down.
    const bin = join(dir, 'bin');
    mkdirSync(bin);
    const log = join(dir, 'git.log');
    const real = spawnSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).stdout.trim();
    writeFileSync(join(bin, 'git'), `#!/bin/sh\necho "$*" >> "${log}"\nexec "${real}" "$@"\n`);
    chmodSync(join(bin, 'git'), 0o755);
    const env = { ...fx.env, PATH: `${bin}${delimiter}${process.env['PATH']}` };
    const lines = ['1. d4 d5 2. c4', '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5', '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3'];
    const cost = async (list: readonly string[]) => {
      const got = await runAsync([AUDIT, 'cost', fx.repo, '--study', fx.sid, '--chapter', 'chMain01', ...list.flatMap((l) => ['--line', l]), '--json'], env);
      assert.equal(got.status, 0, got.stderr);
      return (JSON.parse(got.stdout) as { costs: { move: string; positions: { his?: string }[]; counts: { below: number; hisBelow: number } }[] }).costs;
    };
    const all = await cost(lines);
    const calls = readFileSync(log, 'utf8').trim().split('\n');
    assert.ok(!calls.some((c) => / show /.test(c)), 'no process a version');
    assert.ok(calls.length <= 8, `${calls.length} git processes for ${more.length + 1} versions:\n${calls.join('\n')}`);
    assert.deepEqual(all.map((c) => c.move), lines);
    for (const [i, l] of lines.entries()) assert.deepEqual(all[i], (await cost([l]))[0], l);
    // Whose each move is: brought by the commit of its own version (3. Nc3 the second, his; 4. Bg5 the fourth, a session's).
    assert.deepEqual([all[0]!.counts.below, all[0]!.counts.hisBelow], [15, 8]);
    assert.match(all[0]!.positions[0]!.his!, /his own move \(came in his device's commit/);
    assert.equal(all[0]!.positions[1]!.his, undefined);
    // The pure part, its index given or not.
    const c = chapter('1. d4 d5 (1... Nf6 2. c4 e6 3. Nf3 d5 {transposes to 1. d4 d5 2. c4 e6 3. Nf3 Nf6}) 2. c4 e6 3. Nf3 Nf6 4. Nc3 Be7 5. Bg5');
    const index = costIndex([c]);
    for (const l of ['1. d4 d5 2. c4', '1. d4 d5 2. c4 e6 3. Nf3', '1. d4 Nf6 2. c4']) assert.deepEqual(costOf([c], c, sansOf(l), undefined, undefined, index), costOf([c], c, sansOf(l)));
    assert.equal(costOf([c], c, sansOf('1. d4 d5 2. c4 e6 3. Nf3'), undefined, undefined, index).counts.stay, 2, 'reached by the note\'s order still');
  } finally {
    await fx.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('many files of the history in one git process: each in its place, one that is not there undefined, text past ASCII whole', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-bb4-blobs-'));
  const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
  try {
    for (const a of [['init', '-q']]) spawnSync('git', ['-C', dir, ...a], { env });
    writeFileSync(join(dir, 'a.txt'), 'one “é”\n\ntwo missing\n');
    writeFileSync(join(dir, 'b.txt'), '');
    spawnSync('git', ['-C', dir, 'add', '-A'], { env });
    spawnSync('git', ['-C', dir, 'commit', '-qm', 'x'], { env });
    assert.deepEqual(gitBlobs(dir, ['HEAD:a.txt', 'HEAD:none.txt', 'HEAD:b.txt', 'nope:a.txt', 'HEAD:a.txt']), ['one “é”\n\ntwo missing\n', undefined, '', undefined, 'one “é”\n\ntwo missing\n']);
    assert.deepEqual(gitBlobs(dir, []), []);
    assert.ok(existsSync(join(dir, '.git')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});


/* ------------------------------------------------------------------ 10 and 11. archives, and where a list's positions stand */

test('archive: a chapter marked by the command is a record: status and the ledger leave it out, never "Audited", check reads it for whole files only; --off brings it back (trials-merge-2026-12-22)', { timeout: 120_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-bb4-archive-'));
  const fx = await growFixture(dir, { movetext: '1. d4 d5 2. c4 e6 3. Nc3' });
  try {
    const at = (p: string) => join(fx.repo, ...p.split('/'));
    // The record plays another move at 1... d5, and one of its lines ends on Black's move.
    writeFileSync(at(`studies/${fx.sid}/chArch01.pgn`), chapterFileText(chapter('1. d4 d5 2. Nf3 e6 3. Bf4 Bd6', 'chArch01', 'Main as it was')));
    writeFileSync(at(`studies/${fx.sid}/study.json`), `${JSON.stringify({ format: 1, id: fx.sid, name: 'Test', kind: 'repertoire', chapters: ['chMain01', 'chArch01'] })}\n`);
    const audit = JSON.parse(readFileSync(at(`notes/${fx.sid}/audit.json`), 'utf8')) as { chapters: Record<string, { depth: number; moves?: { state: string }; archive?: true }>; subtrees: Record<string, unknown> };
    audit.chapters['chMain01'] = { depth: 0, moves: { state: 'done' } };
    audit.chapters['chArch01'] = { depth: 0, moves: { state: 'done' } };
    audit.subtrees = { chMain01: { '(the whole chapter)': { state: 'closed', batch: 'b1' } }, chArch01: { '(the whole chapter)': { state: 'todo' } } };
    writeFileSync(at(`notes/${fx.sid}/audit.json`), `${JSON.stringify(audit, null, 2)}\n`);
    writeFileSync(at(`notes/${fx.sid}/ledger.md`), ['subtrees chMain01', 'subtrees chArch01', 'order', 'flags', 'lists', 'batches', 'explored', 'base'].map((r) => `<!-- audit:${r} -->\n<!-- /audit:${r} -->`).join('\n\n') + '\n');
    spawnSync('git', ['-C', fx.repo, 'add', '-A'], { env: fx.env });
    spawnSync('git', ['-C', fx.repo, 'commit', '-qm', 'session: a record'], { env: fx.env });
    const run = (cmd: string, ...more: string[]) => runAsync([AUDIT, cmd, fx.repo, '--study', fx.sid, ...more], fx.env);
    const ledger = () => readFileSync(at(`notes/${fx.sid}/ledger.md`), 'utf8');
    const region = (name: string) => new RegExp(`<!-- audit:${name} -->\\n([\\s\\S]*?)\\n<!-- /audit:${name} -->`).exec(ledger())![1]!;
    const saved = readFileSync(at(`notes/${fx.sid}/audit.json`), 'utf8');

    // As it was: named for pass 2, and its other move a miss.
    assert.match((await run('status', '--no-fetch')).stdout, /1\. pass 2 \(the structure\) of the chapter "Main as it was"/);
    const before = await run('check');
    assert.match(before.stdout, /MISS {2}one move a position[^\n]*1 with two that are no choice/);
    assert.match(before.stdout, /MISS {2}lines end on our move: 1 line/);

    const dry = await run('archive', '--chapter', 'chArch01', '--dry-run');
    assert.match(dry.stdout, /Dry run: would write/);
    assert.equal(readFileSync(at(`notes/${fx.sid}/audit.json`), 'utf8'), saved);
    const made = await run('archive', '--chapter', 'Main as it was');
    assert.equal(made.status, 0, made.stderr);
    assert.match(made.stdout, /Main as it was \(chArch01\) is an archive: a record, not audited/);
    assert.equal((JSON.parse(readFileSync(at(`notes/${fx.sid}/audit.json`), 'utf8')) as typeof audit).chapters['chArch01']!.archive, true);
    assert.match((await run('archive')).stdout, /^Archives of Test, each a record, not audited: Main as it was \(chArch01\)/);

    const status = (await run('status', '--no-fetch')).stdout;
    assert.match(status, /Archives, each a record, not audited: "Main as it was"/);
    assert.match(status, /Next: nothing is left to audit/);
    const check = await run('check');
    assert.match(check.stdout, /archives: 1 chapter\(s\), each a record, not audited: Main as it was \(chArch01\)/);
    assert.match(check.stdout, /ok {4}one move a position/);
    assert.match(check.stdout, /ok {4}lines end on our move/);
    assert.equal((await run('ledger')).status, 0);
    assert.match(region('subtrees chArch01'), /^\*\*An archive: a record, not audited\.\*\* \d+ position\(s\)/);
    assert.doesNotMatch(region('subtrees chArch01'), /Audited|Pass 1/);
    assert.match(region('subtrees chMain01'), /\*\*Audited, b1\.\*\*/);
    assert.equal(region('order'), 'Nothing is left to audit.');
    assert.equal((await run('ledger', '--check')).status, 0);
    // Its file is still read: a note of its own that leads nowhere is a miss.
    const whole = readFileSync(at(`studies/${fx.sid}/chArch01.pgn`), 'utf8');
    writeFileSync(at(`studies/${fx.sid}/chArch01.pgn`), chapterFileText(chapter('1. d4 d5 2. Nf3 e6 3. Bf4 Bd6 {transposes to 1. d4 e6 2. c4}', 'chArch01', 'Main as it was')));
    assert.match((await run('check')).stdout, /MISS {2}transposition notes/);
    writeFileSync(at(`studies/${fx.sid}/chArch01.pgn`), whole);

    // Off: audit.json byte for byte as it was, and the ledger says it is stale.
    assert.equal((await run('archive', '--chapter', 'chArch01', '--off')).status, 0);
    assert.equal(readFileSync(at(`notes/${fx.sid}/audit.json`), 'utf8'), saved);
    assert.match((await run('ledger', '--check')).stdout, /STALE in "subtrees chArch01"/);
    assert.match((await run('status', '--no-fetch')).stdout, /pass 2 \(the structure\) of the chapter "Main as it was"/);
    assert.equal((await run('archive', '--off')).status, 2);
    const wrong = parseAuditState(JSON.stringify({ ...audit, chapters: { chMain01: { depth: 0, archive: false } } }));
    assert.ok(!wrong.ok && wrong.errors.some((e) => /chapters\.chMain01\.archive must be true/.test(e)));
  } finally {
    await fx.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('review-answers: under each position, the chapters that hold it now, by position over every study of the side (trials-merge-2026-12-22)', { timeout: 60_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-bb4-where-'));
  // The list was made when Main played 2. Nf3; a swap took it to 2. c4, and 2. Nf3 stands in a trial by another order.
  const fx = await growFixture(dir, { movetext: '1. d4 d5 2. c4 {(2... e6 3. Nc3)} 2... c6 3. Nf3', studies: [{ sid: 'Study002', name: 'Trials', movetext: '1. Nf3 d5 2. d4 Nf6 3. Bf4' }] });
  try {
    const item = (kind: string, at: string, more: object = {}) => {
      const sans = sansOf(at);
      return { id: `chMain01.${kind}.${sans.join(',')}`, cid: 'chMain01', kind, at: sans, lead: at.split(' ').slice(0, -1).join(' '), part: at.split(' ').at(-1)!, ...more };
    };
    const list = { v: 1, sid: fx.sid, name: 'old', title: 'Old', created: '2026-12-20T10:00:00.000Z', chapters: { chMain01: 'Main' }, items: [
      item('comment', '1. d4 d5 2. Nf3'),
      item('comment', '1. d4 d5 2. c4'),
      item('comment', '1. d4 d5 2. c4 e6'),
      item('comment', '1. d4 f5'),
    ] };
    mkdirSync(join(fx.repo, 'review', fx.sid), { recursive: true });
    writeFileSync(join(fx.repo, 'review', fx.sid, 'old.json'), JSON.stringify(list));
    // A chapter of the other side with the same position is not one of its holders.
    mkdirSync(join(fx.repo, 'studies', 'Study003'));
    writeFileSync(join(fx.repo, 'studies', 'Study003', 'study.json'), `${JSON.stringify({ format: 1, id: 'Study003', name: 'Black', kind: 'repertoire', chapters: ['chBlack1'] })}\n`);
    writeFileSync(join(fx.repo, 'studies', 'Study003', 'chBlack1.pgn'), chapterFileText(chapter('1. d4 d5 2. Nf3 Nf6', 'chBlack1', 'Slav')).replace('[Orientation "white"]', '[Orientation "black"]'));
    mkdirSync(join(fx.repo, 'notes', 'Study002'), { recursive: true });
    writeFileSync(join(fx.repo, 'notes', 'Study002', 'audit.json'), JSON.stringify({ v: 1, study: 'Study002', chapters: { chStudy0: { depth: 0, archive: true } }, subtrees: {}, targets: {}, exceptions: [], flags: [] }));
    const script = join(AUDIT, '..', '..', 'review-answers.ts');
    const md = (await runAsync([script, fx.repo, '--study', fx.sid], fx.env)).stdout;
    const under = (line: string) => md.split('\n')[md.split('\n').findIndex((l) => l.startsWith('- [') && l.endsWith(line)) + 1];
    assert.equal(under('1. d4 d5 2. Nf3'), '  - Now: NOT IN ITS CHAPTER; in "Main" (Trials; an archive; as 1. Nf3 d5 2. d4)', md);
    assert.equal(under('1. d4 d5 2. c4'), '  - Now: in "Main"');
    assert.equal(under('1. d4 d5 2. c4 e6'), '  - Now: in "Main" (in a comment)');
    assert.equal(under('1. d4 f5'), '  - Now: NOWHERE, in no chapter of its side in any study');
    const json = JSON.parse((await runAsync([script, fx.repo, '--study', fx.sid, '--json'], fx.env)).stdout) as { positions: { line: string; now: { cid: string; where: string; record?: string }[] }[] }[];
    assert.deepEqual(json[0]!.positions.map((p) => p.now.map((h) => [h.cid, h.where, h.record])), [[['chStudy0', 'tree', 'archive']], [['chMain01', 'tree', undefined]], [['chMain01', 'comment', undefined]], []]);
    // The chapter gone: read from move 1.
    const gone = holdersIn([{ meta: { id: 's', name: 'S', kind: 'repertoire' }, chapters: [chapter('1. d4 d5 2. c4')] }]);
    assert.equal(gone.of('s', 'chGone01', sansOf('1. d4 d5'))!.length, 1);
    assert.equal(gone.of('s', 'chGone01', ['Qh5']), undefined);
    assert.match(holdersText(undefined, { sid: 's', cid: 'c', line: '' }), /not known/);
  } finally {
    await fx.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
