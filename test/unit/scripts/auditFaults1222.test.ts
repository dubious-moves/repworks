// The faults three batches of 2026-12-21 and 2026-12-22 reported (PLAN.md §5.309): swap-ne2 (whose a move is across a swap,
// lines kept that end on the opponent's move, the choice on Maia's values, --explore-out, the silent equal-Elo step),
// ne2-deep (deep mode's second aim, grow.md's advice, compare's command) and deck-ne2 (notes, lint, links and lock on a deck).
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { copiedErrors, copyRef, sourcePath, withCopy } from '../../../scripts/audit/copied.ts';
import { chooseMove, cutAndReroot, endLeft, lineOfPath, newTree, positionAt, withEnds, type GrowNode, type Row } from '../../../scripts/audit/grow.ts';
import { carryOn, narrowStep, reachBelow } from '../../../scripts/audit/growrun.ts';
import { createLookups, LICHESS_REFUSALS, lichessHttp } from '../../../scripts/audit/lookups.ts';
import { EXPLORER_BASE, type Http } from '../../../src/core/explorer/providers.ts';
import { positionKeyOf } from '../../../src/core/chess/positionKey.ts';
import { lintSummaryLines, positionWords, startPly } from '../../../scripts/audit/lint.ts';
import { movesFrom, report, reviewList, type Version } from '../../../scripts/chapter-diff-lib.ts';
import { changedOnWay } from '../../../scripts/ideas/links-lib.ts';
import { startPosition } from '../../../src/core/study/tree.ts';
import { sansOf } from '../../../scripts/audit/study.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { chapterFileText } from '../../../src/core/pgn/write.ts';
import { AUDIT, fen4, growFixture, runAsync } from './growFixture.ts';

const pgn = (study: string, movetext: string, id: string): string => {
  const p = parseChapterFile(`[Event "${study}: Main"]\n[StudyName "${study}"]\n[ChapterName "Main"]\n[Orientation "white"]\n\n${movetext} *\n`, id);
  if (!p.ok) throw new Error(p.reason);
  return chapterFileText(p.chapter);
};

/* ------------------------------------------------------------------ 1. whose a move is, across a copy */

test('a copy record: its reference, the path a move had in the source, by another move order and below a line only', () => {
  assert.deepEqual(copyRef('09So0H0F/mgXaDRk9@f602213a'), { sid: '09So0H0F', cid: 'mgXaDRk9', rev: 'f602213a' });
  assert.deepEqual(copyRef('mgXaDRk9', 'JX3v8kXM'), { sid: 'JX3v8kXM', cid: 'mgXaDRk9' });
  assert.equal(copyRef('mgXaDRk9'), undefined);
  assert.equal(copyRef('a line'), undefined);
  const at = '1. d4 d5 2. c4';
  assert.deepEqual(sourcePath({ at }, ['d4', 'd5', 'c4', 'e6']), ['d4', 'd5', 'c4', 'e6']);
  assert.deepEqual(sourcePath({ at }, ['d4', 'd5', 'c4']), ['d4', 'd5', 'c4'], 'the first move copied itself');
  assert.equal(sourcePath({ at }, ['d4', 'd5', 'Nf3']), undefined);
  assert.equal(sourcePath({ at, below: true }, ['d4', 'd5', 'c4']), undefined);
  assert.deepEqual(sourcePath({ at, to: '1. c4 d5 2. d4' }, ['c4', 'd5', 'd4', 'e6']), ['d4', 'd5', 'c4', 'e6']);
  assert.deepEqual(sourcePath({}, ['e4']), ['e4'], 'the whole chapter');
  const r = { into: 'chMain01', from: '09So0H0F/mgXaDRk9@f602213a', at, by: 'x' };
  assert.equal(withCopy([r], { ...r, by: 'again' }).length, 1, 'the same copy stated twice is one record');
  assert.deepEqual(copiedErrors([r]), []);
  assert.equal(copiedErrors([{ ...r, from: '09So0H0F/mgXaDRk9' }]).length, 1, 'a record names its commit');
});

test('a move a session copied from another chapter reads as its author\'s there: apply\'s `copied`, `audit.ts copied`, put-chapter (swap-ne2-2026-12-21, fault 2)', { timeout: 300_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-copied-'));
  // The trial study: a session made 2. c4 e6 3. Nc3; his device then added 2... c6 3. Nf3 and 3... Nf6 4. Bg5 with his words.
  const fx = await growFixture(dir, { studies: [{ sid: 'Study002', name: 'Trials', movetext: '1. d4 d5 2. c4 e6 3. Nc3' }] });
  const git = (repo: string, ...a: string[]) => {
    const r = spawnSync('git', ['-C', repo, ...a], { env: fx.env, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  const trial = join(fx.repo, 'studies', 'Study002', 'chStudy0.pgn');
  try {
    writeFileSync(trial, pgn('Trials', '1. d4 d5 2. c4 e6 (2... c6 3. Nf3 {My own words on it.}) 3. Nc3 Nf6 4. Bg5', 'chStudy0'));
    git(fx.repo, 'commit', '-qam', 'desktop: 1 study file');
    const left = git(fx.repo, 'rev-parse', 'HEAD');
    const scratch = join(dir, 'scratch');
    assert.equal((await runAsync([AUDIT, 'scratch', fx.repo, '--study', fx.sid, '--to', scratch], fx.env)).status, 0);
    const lines = ['1. d4 d5 2. c4 e6 (2... c6 3. Nf3 {My own words on it.}) (2... dxc4 3. e3) 3. Nc3 Nf6 4. Bg5'];
    const cut = [{ at: '1. d4 d5 2. Nf3', mode: 'node' }];
    // Unstated: named, with the study and the chapter, and nothing recorded.
    const bareOps = join(dir, 'bare.json');
    writeFileSync(bareOps, JSON.stringify([{ chapter: 'chMain01', cut, lines }]));
    const dry = await runAsync([AUDIT, 'apply', scratch, '--study', fx.sid, '--ops', bareOps, '--dry-run'], fx.env);
    assert.equal(dry.status, 0, dry.stdout + dry.stderr);
    assert.match(dry.stdout, /COPIED\? \d of the \d move\(s\) added to Main are his in Trials, "Main" \(Study002\/chStudy0\)/);
    // Stated: the commit defaults to the ops' base, and the record is kept in audit.json.
    const ops = join(dir, 'ops.json');
    writeFileSync(ops, JSON.stringify([{ chapter: 'chMain01', cut, lines, copied: [{ from: 'Study002/chStudy0', at: '1. d4 d5 2. c4' }] }]));
    const done = await runAsync([AUDIT, 'apply', scratch, '--study', fx.sid, '--ops', ops], fx.env);
    assert.equal(done.status, 0, done.stdout + done.stderr);
    assert.doesNotMatch(done.stdout, /COPIED\?/);
    const audit = (repo: string) => JSON.parse(readFileSync(join(repo, 'notes', fx.sid, 'audit.json'), 'utf8')) as { copied?: { into: string; from: string; at: string; by: string }[] };
    assert.deepEqual(audit(scratch).copied, [{ into: 'chMain01', from: `Study002/chStudy0@${left}`, at: '1. d4 d5 2. c4', by: 'apply ops.json' }]);
    git(scratch, 'commit', '-qam', 'session: the swap');
    // The source chapter gone since: the record still reads it at its commit.
    git(scratch, 'rm', '-q', 'studies/Study002/chStudy0.pgn');
    writeFileSync(join(scratch, 'studies', 'Study002', 'study.json'), `${JSON.stringify({ format: 1, id: 'Study002', name: 'Trials', kind: 'repertoire', chapters: [] })}\n`);
    git(scratch, 'commit', '-qam', 'session: the trial chapter removed');
    const read = await runAsync([AUDIT, 'copied', scratch, '--study', fx.sid, '--chapter', 'chMain01', '--all'], fx.env);
    assert.equal(read.status, 0, read.stdout + read.stderr);
    assert.match(read.stdout, /1\. d4 d5 2\. c4 c6 3\. Nf3: his own move \(came in his device's commit [0-9a-f]{7}\); copied here from Trials, "Main" \(Study002\/chStudy0@[0-9a-f]{7}\) by a session's commit/);
    assert.match(read.stdout, /1\. d4 d5 2\. c4 e6 3\. Nc3 Nf6 4\. Bg5: his own move/);
    assert.match(read.stdout, /1\. d4 d5 2\. c4 e6 3\. Nc3: a session's \(came in/, 'what a session made in the trial stays a session\'s');
    assert.doesNotMatch(read.stdout, /dxc4 3\. e3/, 'a line the source has not is no copy');
    assert.match(read.stdout, /4 read as his|(\d+) read as his \(2 ours\), 0 \(0\) without the record/);
    // The other commands read the same: `cost` names his moves below what would change.
    const cost = await runAsync([AUDIT, 'cost', scratch, '--study', fx.sid, '--chapter', 'chMain01', '--line', '1. d4 d5 2. c4', '--json'], fx.env);
    assert.match(cost.stdout, /copied here from Trials/, cost.stderr);
    // A copy made before the record: `audit.ts copied --from`, refused without its commit.
    const late = join(dir, 'late');
    assert.equal((await runAsync([AUDIT, 'scratch', fx.repo, '--study', fx.sid, '--to', late], fx.env)).status, 0);
    assert.equal((await runAsync([AUDIT, 'apply', late, '--study', fx.sid, '--ops', bareOps], fx.env)).status, 0);
    git(late, 'commit', '-qam', 'session: the swap, unstated');
    const none = await runAsync([AUDIT, 'copied', late, '--study', fx.sid, '--chapter', 'chMain01', '--from', 'Study002/chStudy0'], fx.env);
    assert.equal(none.status, 2);
    assert.match(none.stderr, /name the commit the lines were copied at/);
    const made = await runAsync([AUDIT, 'copied', late, '--study', fx.sid, '--chapter', 'chMain01', '--from', `Study002/chStudy0@${left.slice(0, 8)}`, '--at', '1. d4 d5 2. c4', '--by', 'swap'], fx.env);
    assert.equal(made.status, 0, made.stderr);
    assert.match(made.stdout, /recorded in notes\/Study001\/audit\.json's copied: 1\. d4 d5 2\. c4 from Study002\/chStudy0@/);
    assert.equal(audit(late).copied![0]!.from, `Study002/chStudy0@${left}`, 'kept with the whole commit');
    // put-chapter from a commit of the chapter records that commit.
    git(late, 'commit', '-qam', 'session: the record');
    const back = await runAsync([AUDIT, 'put-chapter', late, '--study', fx.sid, '--chapter', 'chMain01', '--from', left], fx.env);
    assert.equal(back.status, 0, back.stdout + back.stderr);
    assert.equal(audit(late).copied!.at(-1)!.from, `${fx.sid}/chMain01@${left}`);
    // A source that is not there stops the batch before anything is written.
    const wrong = join(dir, 'wrong.json');
    writeFileSync(wrong, JSON.stringify([{ chapter: 'chMain01', cut, lines, copied: [{ from: 'Study002/chStudy0', at: '1. e4' }] }]));
    const refused = await runAsync([AUDIT, 'apply', join(dir, 'scratch'), '--study', fx.sid, '--ops', wrong, '--base', left], fx.env);
    assert.equal(refused.status, 2);
    assert.equal(git(scratch, 'status', '--porcelain'), '');
  } finally {
    await fx.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a subtree grow moves whole under a note says where it stood, for apply to record', () => {
  const p = parseChapterFile(`[Event "x"]\n[ChapterName "Main"]\n[Orientation "white"]\n\n1. d4 d5 (1... Nf6 2. c4 d5 {transposes to 1. d4 d5 2. c4 Nf6}) 2. c4 Nf6 3. Nc3 e6 4. Bg5 *\n`, 'chMain01');
  assert.ok(p.ok);
  const based = cutAndReroot([p.chapter], p.chapter, [sansOf('1. d4 d5 2. c4')]);
  assert.deepEqual(based.errors, []);
  assert.deepEqual(based.ops[0]!.copied, [{ from: 'chMain01', at: '1. d4 d5 2. c4 Nf6', to: '1. d4 Nf6 2. c4 d5', below: true }]);
  assert.deepEqual(sourcePath(based.ops[0]!.copied![0]!, sansOf('1. d4 Nf6 2. c4 d5 3. Nc3')), sansOf('1. d4 d5 2. c4 Nf6 3. Nc3'));
});

/* ------------------------------------------------------------------ 2. lines kept that end on the opponent's move */

test('a line kept that ends on the opponent\'s move is a node of its own, its reach by the games, then Maia; left where the engines alone decide', async () => {
  const tree = newTree({ study: 's', chapter: 'c', system: 'x', root: sansOf('1. d4 d5'), reach: 0.5, stamp: '' });
  const path = sansOf('1. d4 d5 2. Nf3 c5 3. e3 Nf6');
  withEnds(tree, [{ path, reach: 0 }]);
  const key = positionKeyOf(positionAt(path)!);
  const n = tree.nodes[key]!;
  assert.equal(n.kind, 'shown');
  assert.match(endLeft(n)!, /no move chosen/);
  const rows: Row[] = [{ san: 'c3', games: 0, value: 55 }];
  n.rows5 = rows;
  n.chosen = { move: 'c3', rule: 'Practical', why: '', numbers: '', flags: [] };
  assert.equal(endLeft(n), undefined);
  n.chosen.flags = ['ENGINE ONLY'];
  assert.match(endLeft(n)!, /no game at the position, and engines only: c3 \(Practical\) rests on them alone/);
  const games = (white: number) => ({ white, draws: 0, black: 0, total: white, moves: [{ san: 'c5', white, draws: 0, black: 0 }] });
  const ports = {
    games: async (fen: string) => (fen.includes(' b ') && fen.startsWith('rnbqkbnr/ppp1pppp/8/3p4/3P4/5N2') ? ({ ...games(200), total: 1000 } as never) : undefined),
    likely: async () => [{ san: 'Nf6', prob: 0.5 }],
  };
  assert.ok(Math.abs((await reachBelow(path, 2, 0.4, ports, 20)) - 0.4 * 0.2 * 0.5) < 1e-12);
});

test('grow --keep-below ends his lines that end on the opponent\'s move, or names each it leaves with the reason; --explore-out holds the ENGINE ONLY moves (swap-ne2-2026-12-21, faults 3 and 5)', { timeout: 300_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-ends-'));
  // Kept below 2. Nf3: 2... e6 (Practical has 3. Bf4), 2... g6 (its row UNVALUED: the engines alone) and 2... c5 3. e3 Nf6 (no row at all).
  const fx = await growFixture(dir, { plain: true, movetext: '1. d4 d5 2. Nf3 Nf6 (2... c5 3. e3 Nf6) (2... e6 {He wrote this.}) (2... g6) 3. c4' });
  const table = JSON.parse(fx.env.STUB_TABLE) as Record<string, Record<string, unknown[]>>;
  for (const d of ['5', '7']) table[d]![fen4('1. d4 d5 2. Nf3 g6')] = [{ san: 'Bf4', value: 57, cdb: 30, games: 0, unvalued: 0.6 }];
  try {
    const out = join(dir, 'grow');
    const explore = join(dir, 'sharp.pgn');
    const got = await runAsync([AUDIT, 'grow', fx.repo, '--study', fx.sid, '--chapter', 'chMain01', '--line', '1. d4 d5', '--system', 'K', '--keep-below', '--no-deep-like', 'gaps only', '--cache', join(dir, 'cache'), '--sf-cache', join(dir, 'sf'), '--nodes', '20000', '--engines', '2', '--no-judge', '--depth', '2', '--dir', out, '--explore-out', explore], { ...fx.env, STUB_TABLE: JSON.stringify(table) }, 280_000);
    assert.ok(got.status === 0 || got.status === 1, got.stderr);
    const md = readFileSync(join(out, 'grow.md'), 'utf8');
    const head = md.split('\n').find((l) => l.includes('Kept lines that end on the opponent'))!;
    assert.match(head, /\(3\): 1 ended on our move by the same rules as the rest: 1\. d4 d5 2\. Nf3 e6 3\. Bf4 \(Practical[^)]*\)\. 2 left as they are, for the batch to settle:/);
    assert.match(head, /1\. d4 d5 2\. Nf3 g6 \(no game at the position, and engines only: Bf4 \([^)]*\) rests on them alone/);
    assert.match(head, /1\. d4 d5 2\. Nf3 c5 3\. e3 Nf6 \(no game at the position, and engines only: Practical has no row there/);
    // What is written ends the first and leaves the others; apply takes it as it is.
    const scratch = join(dir, 'scratch');
    assert.equal((await runAsync([AUDIT, 'scratch', fx.repo, '--study', fx.sid, '--to', scratch], fx.env)).status, 0);
    const applied = await runAsync([AUDIT, 'apply', scratch, '--study', fx.sid, '--ops', join(out, 'ops.json')], fx.env);
    assert.equal(applied.status, 0, applied.stdout + applied.stderr);
    const now = readFileSync(join(scratch, 'studies', fx.sid, 'chMain01.pgn'), 'utf8').replace(/\s+/g, ' ');
    assert.match(now, /2\.\.\. e6 \{ ?He wrote this\. ?\} 3\. Bf4/);
    assert.match(now, /2\.\.\. g6\)/);
    // The ENGINE ONLY position is in the file for cdbexplore.
    assert.ok(existsSync(explore), got.stderr);
    assert.match(readFileSync(explore, 'utf8'), /SHARP and ENGINE ONLY position\(s\)/);
  } finally {
    await fx.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

/* ------------------------------------------------------------------ 3. the choice on Maia's values */

test('a value of Maia\'s re-ask is never set against Practical\'s own: 11. g4 against 11. h4 as recorded (swap-ne2-2026-12-21, fault 4)', () => {
  const at = '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bb4 5. Ne2 c5 6. a3 Bxc3+ 7. Nxc3 cxd4 8. exd4 O-O 9. Qf3 Nc6 10. O-O-O a6';
  const rows5: Row[] = [{ san: 'h4', value: 70.62, said: 70.62, games: 0, cdb: 117 }, { san: 'g4', said: 69.82, unvalued: 0.28, short: 'UNVALUED 28%', games: 14, cdb: 132 }, { san: 'Rg1', value: 59.5, said: 59.5, games: 0, cdb: 83 }];
  const rowsMaia: Row[] = [{ san: 'g4', value: 73.79, said: 73.79, games: 14, cdb: 132 }, { san: 'h4', value: 76.85, said: 76.85, games: 0, cdb: 117 }, { san: 'Rg1', value: 60, said: 60, games: 0, cdb: 83 }];
  const screen = [{ san: 'g4', cp: 103 }, { san: 'h4', cp: 103 }, { san: 'Rg1', cp: 94 }];
  const base = { rows5, rowsMaia, screen, fen: fen4(at) + ' 0 11' };
  const first = chooseMove(base);
  assert.ok('needs' in first, 'the grow took g4 here, 3.2 above h4');
  assert.deepEqual([...first.needs.d7!].sort(), ['g4', 'h4']);
  // Depth 7 as the screen after it had them.
  const sf = new Map([['g4', 103], ['h4', 103]]);
  const chosen = chooseMove({ ...base, sf, rows7: [{ san: 'g4', value: 71.4, said: 71.4, games: 14, cdb: 132 }, { san: 'h4', value: 77.5, said: 77.5, games: 0, cdb: 117 }] });
  assert.ok('chosen' in chosen);
  assert.equal(chosen.chosen.move, 'h4');
  // Depth 7 reading neither: both on Maia's run, never g4's Maia value over h4's own.
  const unread = chooseMove({ ...base, sf, rows7: [{ san: 'g4', games: 14, short: 'none' }, { san: 'h4', games: 0, short: 'none' }] });
  assert.ok('chosen' in unread);
  assert.equal(unread.chosen.move, 'h4', unread.chosen.why);
});

test('CONFLICT is read on one search too, and 10. Qh5 was the eval that moved: silent at +0.48, flagged at +0.40 (swap-ne2-2026-12-21, fault 4)', () => {
  const at = '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bb4 5. Ne2 Ne4 6. a3 Bxc3+ 7. Nxc3 Nxc3 8. bxc3 O-O 9. Bd3 c5';
  const pick = (qh5: number) => chooseMove({
    rows5: [{ san: 'Qh5', said: 63.7, unvalued: 0.37, short: 'UNVALUED 37%', games: 28, cdb: qh5 }, { san: 'dxc5', said: 61.7, unvalued: 0.45, short: 'UNVALUED 45%', games: 37, cdb: 88 }, { san: 'O-O', value: 55, said: 55, games: 10, cdb: 9 }],
    rowsMaia: [{ san: 'Qh5', value: 70.3, said: 70.3, games: 28, cdb: qh5 }, { san: 'dxc5', value: 63.1, said: 63.1, games: 37, cdb: 88 }, { san: 'O-O', value: 54.4, said: 54.4, games: 10, cdb: 9 }],
    screen: [{ san: 'dxc5', cp: 75 }, { san: 'Qf3', cp: 35 }, { san: 'Qh5', cp: 29 }],
    fen: fen4(at) + ' 0 10',
  });
  const then = pick(48);
  assert.ok('chosen' in then);
  assert.deepEqual([then.chosen.move, then.chosen.flags.includes('CONFLICT')], ['Qh5', false], '3.6 win points, under the bar of 4: what grow read from the cache');
  const now = pick(40);
  assert.ok('chosen' in now);
  // 4.2 win points against Practical's 7.2 (both with Maia's replies): kept, and never silently.
  assert.deepEqual([now.chosen.move, now.chosen.flags.includes('CONFLICT')], ['Qh5', true]);
  assert.match(now.chosen.why, /7\.2 ahead/);
});

/* ------------------------------------------------------------------ 6. deep mode's second aim */

/** A line end of a tree: our move after `moves` moves, reached `reach`, with a most played reply of `share`. */
const end = (id: string, moves: number, reach: number, share = 0.5, reply = true): GrowNode => ({ key: id, path: Array.from({ length: 2 * (moves - 1) }, () => 'x'), line: id, fen: '', from: [], reach, kind: 'full', chosen: { move: 'x', rule: 'Practical', why: '', numbers: '', flags: [] }, replies: reply ? [{ san: 'r', key: `${id}r`, share, games: 10, reach: reach * share }] : [] });

test('deep mode carries line ends on narrowly until the median meets the move bar, the nearest to it first, never past the reach bar', () => {
  const ends = [end('a', 7, 1 / 1000), end('b', 9, 1 / 9000), end('c', 9, 1 / 8000), end('d', 10, 1 / 12000), end('e', 12, 1 / 16000)];
  // Median move 9, wanted 11: the third of five must reach it, so two more beside move 12: the end at 10, then the more reached at 9.
  assert.deepEqual(narrowStep(ends, 11, 1 / 25000).picks?.map((n) => n.key), ['d', 'c']);
  assert.deepEqual(narrowStep(ends, 9, 1 / 25000), { met: true });
  const wide = narrowStep(ends, 11, 1 / 9500);
  assert.equal(wide.picks, undefined);
  assert.match(wide.why!, /past the reach bar \(1 in 9,500\): this tree is wide where the other system is narrow, and the two bars cannot both be met/);
  const dry = narrowStep(ends.map((n) => ({ ...n, replies: [] })), 11, 1 / 25000);
  assert.match(dry.why!, /only 0 of the shorter ones have a reply to go on with/);
});

test('a line end carried on: its most played reply becomes a position to answer and drill', () => {
  const tree = newTree({ study: 's', chapter: 'c', system: 'x', root: sansOf('1. d4 d5'), reach: 0.5, stamp: '' });
  const root = tree.nodes[tree.rootKey]!;
  root.chosen = { move: 'c4', rule: 'Practical', why: '', numbers: '', flags: [] };
  const key = positionKeyOf(positionAt(sansOf('1. d4 d5 2. c4 e6'))!);
  root.replies = [{ san: 'e6', key, share: 0.6, games: 6, reach: 0.3, by: 'maia' }];
  assert.deepEqual(carryOn(tree, [root]), ['1. d4 d5 2. c4 e6']);
  assert.deepEqual([tree.nodes[key]!.kind, tree.nodes[key]!.by, root.replies[0]!.to], ['full', 'maia', true]);
  assert.equal(lineOfPath(tree.nodes[key]!.path), '1. d4 d5 2. c4 e6');
});


/* ------------------------------------------------------------------ 5. a request to Lichess's explorer that hangs */

test('Lichess\'s explorer asked with a time of its own, tried again after the pauses, then stopped in words; its refusals not waited out for ever (swap-ne2-2026-12-21, fault 1)', async () => {
  const url = `${EXPLORER_BASE}/lichess?fen=${encodeURIComponent('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')}`;
  const pauses: number[] = [];
  const quick = { timeoutMs: 20, sleep: async (ms: number) => void pauses.push(ms) };
  const ok = { status: 200, ok: true, json: () => Promise.resolve({ white: 1 }) };
  // It hangs twice (a request that never settles, as the batch's), then answers.
  let asked = 0;
  const auth: unknown[] = [];
  const slow = lichessHttp(((_u: string, init?: { headers?: unknown }) => {
    auth.push(init?.headers);
    return ++asked < 3 ? new Promise(() => undefined) : Promise.resolve(ok);
  }) as Http, quick);
  assert.equal((await slow(url, { headers: { Authorization: 'Bearer x' } })).status, 200);
  assert.deepEqual([asked, pauses], [3, [2000, 5000]]);
  assert.deepEqual(auth[2], { Authorization: 'Bearer x' }, 'the token goes with every try');
  // It never answers: four tries, then the stop, the request named and how to go on.
  const never = lichessHttp((() => new Promise(() => undefined)) as Http, quick);
  await assert.rejects(never(url), (e: Error & { stopped?: boolean }) => {
    assert.match(e.message, /^Lichess's explorer stopped answering: the games at rnbqkbnr\/pppppppp\S* w KQkq - 0 1 \(\/lichess\): no answer in 0\.0 s \(try 4 of 4/);
    assert.match(e.message, /Run the same command again: it resumes from the cache\.$/);
    return e.stopped === true;
  });
  // A 5xx is no answer; a 429 is the client's to wait out, five times.
  let bad = 0;
  assert.equal((await lichessHttp((() => Promise.resolve(++bad < 2 ? { status: 502, ok: false, json: () => Promise.resolve({}) } : ok)) as Http, quick)(url)).status, 200);
  const limited = lichessHttp((() => Promise.resolve({ status: 429, ok: false, json: () => Promise.resolve({}) })) as Http, quick);
  for (let i = 0; i < LICHESS_REFUSALS; i++) assert.equal((await limited(url)).status, 429);
  await assert.rejects(limited(url), /refused 6 requests in a row for its rate limit \(HTTP 429\)/);
  // ChessDB's and the local server's requests pass as they were.
  let other = 0;
  const pass = lichessHttp((() => { other++; return Promise.resolve({ status: 502, ok: false, json: () => Promise.resolve({}) }); }) as Http, quick);
  assert.equal((await pass('https://www.chessdb.cn/cdb.php?action=queryall')).status, 502);
  assert.equal(other, 1);
});

test('a lookup through the client: a hanging Lichess request ends the lookup, whatever the limiter holds', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-hang-'));
  try {
    const look = createLookups({ cacheDir: dir, token: 't', http: (() => new Promise(() => undefined)) as Http, gate: { timeoutMs: 20, pausesMs: [1, 1] } });
    await assert.rejects(look.explorer('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'), /Lichess's explorer stopped answering/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/* ------------------------------------------------------------------ 6. compare's command; 7. a deck's chapters */

test('compare: a shallower system in a chapter that never played the other\'s move is grown again there, no cut of a move it has not; moves --since names its own form (ne2-deep-2026-12-21, faults 3 to 5)', { timeout: 300_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-depthcmd-'));
  const fx = await growFixture(dir, { plain: true, studies: [{ sid: 'Study002', name: 'Other', movetext: '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3' }] });
  try {
    // The first system (2. c4) is read in another study's chapter; the shallower one is the chapter of --study.
    const got = await runAsync([AUDIT, 'compare', fx.repo, '--study', fx.sid, '--chapter', 'chMain01', '--system', `C=${fx.repo}#Study002/chStudy0`, '--system', `Now=${fx.repo}`, '--at', '1. d4 d5', '--cache', join(dir, 'cache')], fx.env, 280_000);
    assert.equal(got.status, 4, got.stderr + got.stdout);
    const command = got.stdout.split('\n').find((l) => l.includes('audit.ts grow'))!;
    assert.match(command, /--study Study001 --chapter chMain01 --system Now --line "1\. d4 d5" --regrow --deep-like "1\. d4 d5 2\. c4" --deep-like-chapter Study002\/chStudy0 --dir <a new work folder>/);
    assert.match(command, /--reuse-from <its last work folder>/);
    assert.doesNotMatch(command, /--cut "|--force "/);
    const since = await runAsync([AUDIT, 'moves', fx.repo, '--study', fx.sid, '--chapter', 'chMain01', '--since', 'HEAD', '--dir', join(dir, 'w'), '--cache', join(dir, 'cache')], fx.env);
    assert.equal(since.status, 2);
    assert.match(since.stderr, /no --chapter or --line with it\. Give: moves <checkout> --study Study001 --since HEAD --dir /);
    const usage = await runAsync([AUDIT, '--help'], fx.env);
    assert.match(usage.stdout + usage.stderr, /\n {2}moves {8}--since REV --cache DIR --dir DIR/, 'the form a batch needs before a push stands first');
  } finally {
    await fx.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

/** A deck card: a chapter from a FEN with White to play move 6. */
const CARD_FEN = fen4('1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bb4 5. Ne2 O-O') + ' 4 6';
const deck = (label: string, movetext: string): Version => {
  const p = parseChapterFile(`[Event "Deck"]\n[ChapterName "6c. g4"]\n[Orientation "white"]\n[FEN "${CARD_FEN}"]\n[SetUp "1"]\n\n${movetext} *\n`, 'card0001');
  if (!p.ok) throw new Error(p.reason);
  return { label, sid: 'Deck0001', study: 'Ideas', chapters: [{ name: '6c. g4', cid: 'card0001', chapter: p.chapter }] };
};

test('chapter-diff --notes on a deck chapter: its moves read from the chapter\'s own start, or by the whole line from move 1 (deck-ne2-2026-12-22, fault 1)', () => {
  const was = deck('old', '6. g4 Nxg4 7. Rg1');
  const now = deck('new', '6. g4 { Why g4. } 6... Nxg4 7. Rg1 f5 8. f3');
  const start = startPosition(now.chapters[0]!.chapter)!;
  assert.deepEqual(movesFrom(start, '6. g4 Nxg4 7. Rg1'), ['g4', 'Nxg4', 'Rg1']);
  assert.deepEqual(movesFrom(start, '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bb4 5. Ne2 O-O 6. g4'), ['g4']);
  assert.deepEqual(movesFrom(start, '1. d4 Nf6 2. Nc3 d5 3. Bf4 e6 4. e3 Bb4 5. Ne2 O-O'), [], 'another order to the start itself');
  assert.equal(movesFrom(start, '1. e4 e5'), undefined);
  assert.equal(movesFrom(start, '6. O-O-O'), undefined);
  const made = reviewList(report(was, now), now, {
    name: 'deck', created: '2026-12-22T00:00:00.000Z', notes: [
      { chapter: '6c. g4', moves: '6. g4', text: 'The answer.', summary: '6. g4 now says why.', priority: 'high' },
      { moves: '6. g4 Nxg4 7. Rg1 f5', text: '', summary: '7... f5 is met by 8. f3.' },
      { chapter: 'card0001', moves: '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bb4 5. Ne2 O-O 6. g4 Nxg4', text: 'A question here?', priority: 'low' },
    ],
  });
  assert.ok(made.ok, made.ok ? '' : made.error);
  assert.deepEqual(made.list.items.map((i) => [i.kind, i.at.join(' '), i.text ?? '', i.summary ?? '', i.priority]), [
    ['comment', 'g4', 'The answer.', '6. g4 now says why.', 'high'],
    ['added', 'g4 Nxg4 Rg1 f5', '', '7... f5 is met by 8. f3.', 'medium'],
    ['question', 'g4 Nxg4', 'A question here?', '', 'low'],
  ]);
  const bad = reviewList(report(was, now), now, { name: 'deck', created: '', notes: [{ chapter: 'card0001', moves: '6. h4 h5 7. a9', text: 'x' }] });
  assert.ok(!bad.ok);
  assert.match(bad.error, /nor from the start of the chapter 6c\. g4 as it stands/);
});

test('lint reads a deck chapter\'s numbered moves against its own start (deck-ne2-2026-12-22, fault 2)', () => {
  const start = startPly(startPosition(deck('d', '6. g4').chapters[0]!.chapter));
  assert.equal(start, 10);
  assert.equal(positionWords('6. g4 is the answer, and 6... Nxg4 7. Rg1 its line.', ['g4']).length, 2, 'read from move 1: both flagged, as the batch met');
  assert.deepEqual(positionWords('6. g4 is the answer, and 6... Nxg4 7. Rg1 its line.', ['g4'], undefined, start), []);
  assert.deepEqual(positionWords('Not 3. Bg5 here.', ['g4'], undefined, start).map((l) => l.kind), ['a move without its line'], 'a move before the chapter\'s start still wants its line');
  assert.deepEqual(positionWords('After 1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bb4 5. Ne2 O-O, 6. a3 is the alternative.', ['g4'], undefined, start), []);
  // A summary's line against the chapter: its moves, counted from the start.
  const items = [{ cid: 'card0001', at: ['g4'], kind: 'comment', lead: '', part: '6. g4', summary: '6... Nxg4 7. Rg1 is the line, 6... h6 7. h4 is not.' }];
  const has = (_: string, sans: readonly string[]) => 'g4 Nxg4 Rg1'.startsWith(sans.join(' '));
  assert.deepEqual(lintSummaryLines(items, has, sansOf, () => start).map((l) => /names ([^,]+),/.exec(l.text)?.[1]), ['6... h6 7. h4']);
});

test('links: our move changed at a link\'s own position, above it, or against the first reply below it; an alternative added is none (deck-ne2-2026-12-22, fault 3)', () => {
  const study = (movetext: string) => {
    const p = parseChapterFile(`[Event "x"]\n[ChapterName "Main"]\n[Orientation "white"]\n\n${movetext} *\n`, 'chMain01');
    if (!p.ok) throw new Error(p.reason);
    return { sid: 'Study001', name: 'x', kind: 'repertoire' as const, chapters: [p.chapter] } as never;
  };
  const then = study('1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bb4 5. Bd3 O-O 6. Nf3');
  const now = study('1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bb4 5. Ne2 (5. Bd3) O-O 6. a3');
  assert.deepEqual(changedOnWay(then, now, '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bb4'), [{ line: '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bb4', was: ['Bd3'], now: ['Ne2', 'Bd3'] }]);
  assert.deepEqual(changedOnWay(then, now, '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3').map((c) => c.line), ['1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bb4'], 'the line ends on our move: the first answers below it');
  assert.deepEqual(changedOnWay(then, now, '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6'), []);
  assert.deepEqual(changedOnWay(then, study('1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bb4 5. Bd3 (5. Ne2) O-O 6. Nf3'), '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bb4'), []);
});
