// The bars of 2026-12-01 (PLAN.md §5.240), the owner's word: "Yes, take both changes, hard bar at 1 in 5,000."
// - The hard bar is 1 in 5,000 (a setting: audit.json's bars.hard, --hard-bar), and all that hangs on it follows: the unclear
//   zone, the walk's floor, "not in the chapter", the bound past the index. A walk file made at 1 in 20,000 is a superset, read.
// - Unclear with an easy answer is a clickable line, not drilled; with a mid, hard or no class it stays drilled, and Practical
//   5 or more above every other move keeps it drilled whatever the class.
// - judge --check lists apart the drilled replies of a session's that the new rules make lines.
// Each with a control: the same rows at the bar before, or with the class one step up.

import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { chapterFileText } from '../../../src/core/pgn/write.ts';
import { classOf, HARD_REACH, HARD_REACH_BEFORE, lowestBar, setHardBar, verdict, type MoveRow } from '../../../scripts/audit/difficulty.ts';
import { pastSafe, type Inventory, type Row } from '../../../scripts/audit/inventory.ts';
import { easyUnclear, judgeCheck, judgeCheckText, judgeRows, judgeRowText, notInChapterReach, unclearClass, walkFloor, type JudgeRow } from '../../../scripts/audit/judge.ts';
import { parseAuditState } from '../../../scripts/audit/state.ts';
import { sansOf } from '../../../scripts/audit/study.ts';
import type { Chapter } from '../../../src/core/study/model.ts';

afterEach(() => setHardBar());

const AT = '1. d4 d5 2. c4';
const move = (line: string, expLoss: number): MoveRow => ({ path: sansOf(line), line, pFind: 0.5, expLoss, cls: classOf(expLoss), ours: 50, behind: 0, natural: [] });
const reply = (san: string, share: number, reachAll: number, owner = false) => ({ san, share, games: 100, reach: reachAll, reachAll, ours: [], below: 1, single: true, common: false, owner, comment: '' });
const invOf = (...rs: ReturnType<typeof reply>[]): Inventory => ({ rows: [{ chapter: 'Main', path: sansOf(AT), line: AT, games: 1000, reach: 0, reachAll: 0, replies: rs, uncovered: [] } as Row], unknown: [] });
const judge = (inv: Inventory, moves: MoveRow[], extra: Partial<Parameters<typeof judgeRows>[0]> = {}) =>
  judgeRows({ inv, hardest: new Map(), moves, has: () => true, next: () => undefined, lineOf: (p) => p.join(' '), ...extra });
const by = (rows: JudgeRow[], san: string) => rows.find((r) => r.path.at(-1) === san)!;

test('the hard bar is 1 in 5,000 by default, a setting, and everything that hangs on it follows', () => {
  assert.equal(HARD_REACH, 1 / 5000);
  assert.equal(verdict(1 / 4000, 0.3, 'hard'), 'drill: hard to find');
  assert.equal(verdict(1 / 10000, 0.3, 'hard'), 'clickable');
  assert.equal(lowestBar(), 1 / 5000);
  assert.equal(walkFloor(), 1 / 5000, 'the walk: the lowest bar itself, strict since §5.241 (its unclear zone, 1 in 6,667, before)');
  assert.equal(pastSafe(), 1 / 5000);
  assert.equal(notInChapterReach(), 1 / 5000);
  // Control: the bar before, as a setting.
  setHardBar(HARD_REACH_BEFORE);
  assert.equal(verdict(1 / 10000, 0.3, 'hard'), 'drill: hard to find');
  assert.equal(lowestBar(), 1 / 20000);
  assert.equal(pastSafe(), 1 / 20000);
  // The mid bar stays where it was: a hard bar above it leaves mid's the lowest.
  setHardBar(1 / 2000);
  assert.equal(lowestBar(), 1 / 5000);
  assert.throws(() => setHardBar(0));
});

test("a hard reply under the bar is a clickable line, said on the row, and --check lists a session's drilled one apart", () => {
  const moves = [move(`${AT} e6 3. Nc3`, 6), move(`${AT} c6 3. Nf3`, 6), move(`${AT} Nc6 3. Nf3`, 6)];
  const rows = judge(invOf(reply('e6', 0.3, 1 / 4000), reply('c6', 0.3, 1 / 10000), reply('Nc6', 0.3, 1 / 10000, true)), moves);
  assert.deepEqual(rows.map((r) => [r.path.at(-1), r.verdict, r.drill]), [['e6', 'drill: hard to find', true], ['c6', 'clickable', false], ['Nc6', 'clickable', false]]);
  assert.equal(by(rows, 'c6').belowBar, 'hard 6.0 on Nf3, met 1 in 10,000, under the hard bar of 1 in 5,000');
  assert.ok(judgeRowText(by(rows, 'c6')).includes('UNDER THE HARD BAR: hard 6.0 on Nf3, met 1 in 10,000'), judgeRowText(by(rows, 'c6')));
  const check = judgeCheck(rows, []);
  // His Nc6 is a single-move branch (nothing drilled below it): judged and listed as a session's since §5.241 (auditOwnMoves.test.ts has his deeper ones).
  assert.deepEqual(check.bars.map((r) => r.path.at(-1)), ['c6', 'Nc6']);
  assert.deepEqual(check.cuts, []);
  assert.ok(judgeCheckText(check, { id: 'x' } as unknown as Chapter).includes('SAY   drilled replies the rules of 2026-12-01 make a clickable line (the hard bar, unclear with an easy answer): 2'));
  // Control: at the bar before, ...c6 is drilled and nothing is listed.
  setHardBar(HARD_REACH_BEFORE);
  const before = judge(invOf(reply('c6', 0.3, 1 / 10000)), moves);
  assert.deepEqual([by(before, 'c6').drill, by(before, 'c6').belowBar], [true, undefined]);
});

test('unclear with an easy answer is a clickable line; mid, hard or no class stays drilled; Practical 5+ keeps it drilled', () => {
  // ...e6 at 8.5% reached 1 in 1,000: within 2 points of the guide's 10%, so unclear. Its answer easy (1.0).
  const near = (expLoss: number | undefined, practical?: Parameters<typeof judgeRows>[0]['practical']) =>
    by(judge(invOf(reply('e6', 0.085, 1 / 1000)), expLoss === undefined ? [] : [move(`${AT} e6 3. Nc3`, expLoss)], practical ? { practical, next: () => 'Nc3' } : {}), 'e6');
  const easy = near(1);
  assert.deepEqual([easy.drill, easy.unclear, easy.easyUnclear], [false, undefined, ["played 8.5%, within 2 points of the guide's 10%, reached 1 in 1,000"]]);
  assert.ok(judgeRowText(easy).includes('| clickable: unclear, easy answer'), judgeRowText(easy));
  assert.ok(!judgeRowText(easy).includes('UNCLEAR, SO DRILLED'));
  // Control, mid (3.5): drilled (here by the letter already: mid at 1 in 1,000).
  const mid = near(3.5);
  assert.equal(mid.drill, true);
  assert.equal(mid.easyUnclear, undefined);
  // Hard, met within a quarter under the bar (1 in 6,000): unclear and drilled until §5.241; the bar is strict since, a clickable line.
  const zone = by(judge(invOf(reply('e6', 0.3, 1 / 6000)), [move(`${AT} e6 3. Nc3`, 6)]), 'e6');
  assert.deepEqual([zone.drill, zone.easyUnclear, zone.unclear, zone.verdict], [false, undefined, undefined, 'clickable']);
  // Control: at the bar (1 in 5,000), drilled by the letter.
  assert.equal(by(judge(invOf(reply('e6', 0.3, 1 / 5000)), [move(`${AT} e6 3. Nc3`, 6)]), 'e6').drill, true);
  // No move of ours measured ("?"): drilled.
  const none = near(undefined);
  assert.deepEqual([none.verdict, none.drill], [undefined, false], 'no measure, no verdict: nothing to be unclear about');
  assert.equal(easyUnclear({ practical: [], reachAll: 1 / 1000 }, ['a reason']), undefined, 'no class ("?"): stays drilled');
  // Practical 5 or more above every other move: drilled whatever the class (the measure does not see a sacrifice).
  const sac = near(1, [{ line: `${AT} e6`, candidates: [{ san: 'Nc3', value: 70 }, { san: 'Nf3', value: 63 }] }]);
  assert.equal(sac.drill, true);
  assert.equal(sac.easyUnclear, undefined);
  assert.ok(sac.unclear?.some((u) => u.startsWith('Practical has Nc3 7.0 above every other move asked')));
  // Practical 4.9 above: the easy answer stands.
  assert.equal(near(1, [{ line: `${AT} e6`, candidates: [{ san: 'Nc3', value: 70 }, { san: 'Nf3', value: 65.1 }] }]).drill, false);
});

test("the class of an unclear reply: the counted hardest; a hard move under its bar raises nothing (strict since §5.241)", () => {
  // The counted hardest is easy; a hard move two moves down is met 1 in 6,000 (under 1 in 5,000): raised to hard until §5.241, easy since.
  const r = { hardest: move(`${AT} e6 3. Nc3`, 1), next: [{ path: sansOf(`${AT} e6 3. Nc3`), expLoss: 1, cls: 'easy' as const, met: 1 / 3000 }, { path: sansOf(`${AT} e6 3. Nc3 Nf6 4. Bg5`), expLoss: 6, cls: 'hard' as const, met: 1 / 6000 }] };
  assert.equal(unclearClass(r), 'easy');
  // Control: a hard counted hardest is hard.
  assert.equal(unclearClass({ ...r, hardest: move(`${AT} e6 3. Nc3 Nf6 4. Bg5`, 6) }), 'hard');
  assert.equal(unclearClass({ next: [] }), undefined);
});

test('a walk made at 1 in 20,000 is a superset: the judge leaves out what a walk now would not list', () => {
  const inv: Inventory = { rows: [], unknown: [] };
  const b = (san: string, reachAll: number, met: 'drilled' | 'line end', share = 0.05) => ({ path: [...sansOf(AT), san], line: `${AT} ${san}`, share, games: 10, reachAll, met });
  const beyond = [b('e6', 1 / 4500, 'drilled'), b('a6', 1 / 6000, 'drilled'), b('c6', 1 / 15000, 'drilled'), b('Nc6', 1 / 15000, 'line end', 0.2)];
  const rows = judge(inv, [], { beyond });
  assert.deepEqual(rows.map((r) => r.path.at(-1)), ['e6', 'Nc6'], "1 in 6,000 and 1 in 15,000 are under the walk's floor (1 in 5,000, §5.241); a likely reply at a line end is listed whatever its reach");
  setHardBar(HARD_REACH_BEFORE);
  assert.deepEqual(judge(inv, [], { beyond }).map((r) => r.path.at(-1)), ['e6', 'a6', 'c6', 'Nc6'], 'control: at the bar before, all four');
});

test("audit.json's bars: read and checked", () => {
  const base = { v: 1, study: 'JX3v8kXM', chapters: {}, subtrees: {}, targets: {}, exceptions: [], flags: [] };
  const ok = parseAuditState(JSON.stringify({ ...base, bars: { hard: 5000 } }));
  assert.ok(ok.ok && ok.state.bars?.hard === 5000);
  const both = parseAuditState(JSON.stringify({ ...base, bars: { hard: 5000, practical: 5000 } }));
  assert.ok(both.ok && both.state.bars?.practical === 5000);
  const none = parseAuditState(JSON.stringify({ ...base, bars: { practical: 'often' } }));
  assert.ok(!none.ok && none.errors.some((e) => e.startsWith('bars must be')));
  const bad = parseAuditState(JSON.stringify({ ...base, bars: { hard: 0 } }));
  assert.ok(!bad.ok && bad.errors.some((e) => e.startsWith('bars must be')));
});

// ---- The command, as the owner's PC runs it after a git pull: walk files kept from before, made at 1 in 20,000 ----

const script = new URL('../../../scripts/audit/audit.ts', import.meta.url).pathname;
const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const SID = 'Study001';

function scratch(dir: string, bars?: object): string {
  const repo = join(dir, 'data');
  const file = (path: string, text: string) => {
    mkdirSync(join(repo, path, '..'), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  const parsed = parseChapterFile(`[Event "Test: Main"]\n[StudyName "Test"]\n[ChapterName "Main"]\n[Orientation "white"]\n\n1. d4 d5 2. c4 e6 3. Nc3 *\n`, 'chMain01');
  if (!parsed.ok) throw new Error(parsed.reason);
  file('repworks.json', '{ "format": 1 }\n');
  file(`studies/${SID}/study.json`, `${JSON.stringify({ format: 1, id: SID, name: 'Test', kind: 'repertoire', chapters: ['chMain01'] })}\n`);
  file(`studies/${SID}/chMain01.pgn`, chapterFileText(parsed.chapter));
  file(`notes/${SID}/audit.json`, `${JSON.stringify({ v: 1, study: SID, chapters: { chMain01: { depth: 4 } }, subtrees: {}, targets: {}, exceptions: [], flags: [], ...(bars ? { bars } : {}) })}\n`);
  for (const a of [['init', '-q'], ['add', '-A'], ['commit', '-q', '-m', 'session: the study']]) spawnSync('git', ['-C', repo, ...a], { env });
  return repo;
}

test('judge reads a walk made at 1 in 20,000 as a superset: no HANGS ON IT for a position under the new bound, the bars in its head', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-bars-'));
  try {
    const rep = (san: string, share: number, reachAll: number) => ({ san, share, games: 0, reach: reachAll, reachAll, ours: [], below: 0, single: false, common: false, owner: false, comment: '' });
    const inv = { rows: [{ chapter: 'chMain01', path: sansOf('1. d4 d5 2. c4'), line: '1. d4 d5 2. c4', games: 0, reach: 0.4, reachAll: 0.4, replies: [rep('e6', 0.9, 0.36)], uncovered: [] }], unknown: [], comments: { rows: [], unknown: [] } };
    const walked = { path: sansOf('1. d4 d5 2. c4 Nc6'), line: '1. d4 d5 2. c4 Nc6', share: 0.3, games: 3, reachAll: 1 / 15000, met: 'drilled', ours: 'Nf3' };
    // As a walk of 2026-12-01 on the PC wrote it: no floor, a position past the index stored as hanging at the old bound.
    const past = { fen: '8/8/8/8/8/8/8/K6k w - - 0 30', line: '1. d4 d5 2. c4 Nc6 (deep)', ply: 41, bound: 1 / 15000, hangs: true };
    const beyond = { replies: [walked], rows: [move('1. d4 d5 2. c4 Nc6 3. Nf3', 6)], unknown: [], answered: [], past: [past], width: { narrow: 5, wide: 10, oneIn: 5000 } };
    const diff = { engine: 'Stockfish 18 Lite', nodes: 1500000, replies: [{ path: sansOf('1. d4 d5 2. c4 e6'), hardest: move('1. d4 d5 2. c4 e6 3. Nc3', 1) }], commentReplies: [], beyond };
    const f = { inv: join(dir, 'inv.json'), diff: join(dir, 'diff.json'), newer: join(dir, 'diff-high.json') };
    writeFileSync(f.inv, JSON.stringify(inv));
    writeFileSync(f.diff, JSON.stringify(diff));
    writeFileSync(f.newer, JSON.stringify({ ...diff, beyond: { ...beyond, floor: 1 / 2000 } }));
    const judge = (repo: string, d: string, ...more: string[]) => spawnSync(process.execPath, [script, 'judge', repo, '--study', SID, '--chapter', 'chMain01', '--inventory', f.inv, '--difficulty', d, ...more], { encoding: 'utf8', env });
    const repo = scratch(join(dir, 'a'), { hard: 5000 });
    const got = judge(repo, f.diff);
    assert.ok(got.stdout.includes("The bars (PLAN.md §5.240, §5.241; hard from audit.json's bars): hard from 1 in 5,000, mid from 1 in 5,000, numbers only: a move met more rarely decides nothing (PLAN.md §5.316)"), got.stdout + got.stderr);
    assert.ok(judge(repo, f.diff, '--limits', 'decide').stdout.includes('mid from 1 in 5,000, both strict'));
    assert.ok(got.stdout.includes('(Practical 5+ above every other move drilled whatever the class where our move is met 1 in 5,000 or more, from the default;'), got.stdout);
    assert.ok(judge(repo, f.diff, '--practical-bar', '20000').stdout.includes('where our move is met 1 in 20,000 or more, from --practical-bar;'));
    assert.ok(judge(scratch(join(dir, 'b'), { practical: 4000 }), f.diff).stdout.includes("where our move is met 1 in 4,000 or more, from audit.json's bars;"));
    assert.equal(judge(repo, f.diff, '--practical-bar', '0').status, 2);
    assert.ok(got.stdout.includes('(The walk went down to 1 in 20,000, the bar before PLAN.md §5.240: a superset; its replies under 1 in 5,000 are left out here'), got.stdout);
    assert.ok(got.stdout.includes('PAST THE INDEX: 1 position(s) at ply 41 or deeper; no decision hangs on them.'), got.stdout);
    assert.ok(!got.stdout.includes('\nHANGS ON IT:'), got.stdout);
    assert.ok(got.stdout.includes("== not in the chapter: the walk past the study's moves (0; 0 the judge would drill)"), '1 in 15,000 is under the walk now: not listed');
    assert.equal(got.status, 0, got.stdout + got.stderr);
    // Control: --hard-bar 20000 for one run: the bar before, the reply listed and drilled, the position hangs.
    const old = judge(repo, f.diff, '--hard-bar', '20000');
    assert.ok(old.stdout.includes('hard from --hard-bar): hard from 1 in 20,000'), old.stdout);
    assert.ok(old.stdout.includes("== not in the chapter: the walk past the study's moves (1; "), 'listed at the bar before');
    assert.ok(old.stdout.includes('\nHANGS ON IT: 1 position(s)'), old.stdout);
    // The walk went to 1 in 20,000, which a strict bar of 1 in 20,000 needs: complete.
    assert.ok(!old.stdout.includes('NOT COMPLETE'), old.stdout);
    // A walk that stopped higher than this judge needs: NOT COMPLETE, exit 1.
    const high = judge(repo, f.newer);
    assert.ok(high.stdout.includes('NOT COMPLETE (the bars): the walk went down to 1 in 2,000, and this judge needs 1 in 5,000'), high.stdout);
    assert.equal(high.status, 1);
    assert.equal(judge(repo, f.diff, '--hard-bar', 'x').status, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
