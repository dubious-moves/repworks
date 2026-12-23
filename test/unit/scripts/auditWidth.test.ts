// The width rule in the judge (PLAN.md §5.238, rules.md section 3, the owner 2026-11-30): a reply
// under 5% at its position is never drilled for difficulty alone, one of 5% to under 10% only where
// reached 1 in 5,000 or more, read top down; his own lines and the lines he names are kept. Rows cut
// from the judge's output on "Jobava: 2...c5" after the first pass 2 batch (lines of his 1.Nc3
// repertoire, which may be quoted here), and the command over a scratch data repo.
//
// Controls run on this file (2026-11-30), each undone after it failed the test named:
// - widthReason with `<=` for the narrow bar → "the bars";
// - applyWidth leaving `drill` as it was on a row below a head → "top down";
// - keptBy without the replies above a kept line → "kept whatever the rule says";
// - judgeCheck's `narrow` list left empty → "judge --check by the same rule";
// - --width ignored where audit.json has a width → "the command".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { chapterFileText } from '../../../src/core/pgn/write.ts';
import { classOf, type MoveRow } from '../../../scripts/audit/difficulty.ts';
import { judgeCheck, judgeRowText, shownVerdict, topDown, widthCount, widthReason, WIDTH_DEFAULT, type JudgeRow } from '../../../scripts/audit/judge.ts';
import { parseAuditState } from '../../../scripts/audit/state.ts';
import { sansOf } from '../../../scripts/audit/study.ts';

const C5 = '1. Nc3 d5 2. d4 c5 3. Bf4';
/** A row as the judge has it before the top-down step: drilled by the letter (`drill: …`) or unclear. */
function row(line: string, share: number, oneIn: number, verdict: string, o: { stand?: JudgeRow['stand']; unclear?: string; owner?: boolean; hard?: number } = {}): JudgeRow {
  const path = sansOf(line);
  const hardest: MoveRow | undefined = o.hard === undefined ? undefined : { path: [...path, 'Qxf4'], line: `${line} Qxf4`, pFind: 0.48, expLoss: o.hard, cls: classOf(o.hard), ours: 50, behind: 0, natural: [] };
  return { path, line, share, reachAll: 1 / oneIn, common: verdict === 'drill: common', owner: o.owner ?? false, single: false, stand: o.stand ?? 'drilled', verdict, drill: verdict.startsWith('drill') || o.unclear !== undefined, ...(o.unclear ? { unclear: [o.unclear] } : {}), ...(hardest ? { hardest } : {}), carries: 0, practical: [] };
}

/** Rows of the chapter as the first pass 2 batch left it (judge-check.txt, 2026-11-30), shares as it printed them. */
const chapterRows = () => [
  row(`${C5} Bf5`, 0.02, 4730, 'drill: hard to find', { hard: 6 }),
  row(`${C5} Bf5 4. e4 dxe4`, 0.81, 5860, 'clickable', { unclear: 'mid on Nd5 below' }),
  row(`${C5} c4`, 0.02, 4606, 'clickable'),
  row(`${C5} cxd4 4. Qxd4 e6 5. e4 Nc6`, 0.89, 244, 'drill: common', { hard: 30.9 }),
  row(`${C5} cxd4 4. Qxd4 e6 5. e4 Nc6 6. Qa4 Bd6`, 0.03, 8772, 'drill: hard to find', { hard: 30.9 }),
  row(`${C5} cxd4 4. Qxd4 e6 5. e4 Nc6 6. Qa4 Bd6 7. exd5 Bxf4`, 0.53, 16448, 'drill: hard to find', { hard: 30.9 }),
  row(`${C5} cxd4 4. Qxd4 e6 5. e4 Nc6 6. Qa4 Bb4`, 0.07, 3383, 'drill: hard to find', { hard: 14.6 }),
  row(`${C5} cxd4 4. Qxd4 e6 5. e4 Nc6 6. Qa4 Bb4 7. Ne2 d4 8. O-O-O Bxc3`, 0, 1e9, 'clickable', { unclear: 'Practical has bxc3 22.1 above every other move asked' }),
  row(`${C5} Nc6 4. e4 cxd4 5. exd5 dxc3 6. dxc6 cxb2`, 0.09, 5239, 'drill: hard to find', { hard: 24.6 }),
  row(`${C5} Nc6 4. e4 cxd4 5. exd5 dxc3 6. dxc6 cxb2 7. Qxd8+ Kxd8`, 1, 5239, 'drill: hard to find', { hard: 24.6 }),
  row(`${C5} Nc6 4. e4 cxd4 5. exd5 dxc3 6. dxc6 Qa5`, 0.14, 3239, 'drill: hard to find', { hard: 64.3 }),
  row(`${C5} a6`, 0.07, 1331, 'drill: hard to find', { hard: 15.2 }),
  row(`${C5} cxd4 4. Qxd4 Nc6 5. Qxd5 Qb6`, 0.03, 30000, 'clickable', { stand: 'in a comment', unclear: 'expected loss 4.2 on Qd2, within 1 of hard' }),
  row(`${C5} Nc6 4. e4 e6 5. exd5 cxd4`, 0.04, 9000, 'drill: hard to find', { stand: 'not in the chapter', hard: 7 }),
];
const at = (rows: readonly JudgeRow[], line: string) => rows.find((r) => r.line === line) ?? assert.fail(`no row ${line}`);

test('the bars: under 5% narrow; 5% to under 10% only from 1 in 5,000; 10% or more as before', () => {
  const w = WIDTH_DEFAULT;
  assert.equal(widthReason(0.049, 1 / 100, w), 'narrow, 4.9% at its position');
  assert.equal(widthReason(0.05, 1 / 5000, w), undefined, 'at the bar of reach: drilled for difficulty as before');
  assert.equal(widthReason(0.05, 1 / 5001, w), '5.0% at its position, reached 1 in 5,001, under 1 in 5,000');
  assert.equal(widthReason(0.099, 1 / 9000, w), '9.9% at its position, reached 1 in 9,000, under 1 in 5,000');
  assert.equal(widthReason(0.1, 1 / 90000, w), undefined);
  assert.equal(widthReason(Number.NaN, 1 / 90000, w), undefined, "a share not known (past the index's plies) is not narrow");
  assert.equal(widthReason(0.04, 1 / 100, { narrow: 3, wide: 10, oneIn: 5000 }), undefined, 'other numbers');
});

test('top down: a narrow reply is a clickable line that shows our move, and what is below it rides in it', () => {
  const rows = chapterRows();
  topDown(rows, WIDTH_DEFAULT);
  // 3... Bf5 (2%, hard): a clickable line, the measure's word still shown for the comment's mark.
  const bf5 = at(rows, `${C5} Bf5`);
  assert.deepEqual([bf5.drill, bf5.width?.kind, bf5.width?.was], [false, 'clickable', true]);
  assert.equal(shownVerdict(bf5), 'clickable: narrow, 2.0% at its position (the width rule)');
  const text = judgeRowText(bf5);
  assert.ok(text.includes('THE WIDTH RULE: narrow, 2.0% at its position: not drilled for difficulty alone; a clickable line that shows our move (hard 6.0 on Qxf4, found by 48%: the comment marks where a natural move loses). Without the rule: drill: hard to find; 1 reply below that the judge drilled ride in this line'), text);
  // Below it: not drilled, UNDER A CLICKABLE, and it does not make 3... Bf5 drilled by carrying.
  const below = at(rows, `${C5} Bf5 4. e4 dxe4`);
  assert.deepEqual([below.drill, below.width?.kind, below.under, below.unclear], [false, 'under', `${C5} Bf5`, undefined]);
  assert.ok(judgeRowText(below).includes(`UNDER A CLICKABLE (the width rule): rides in the clickable line at ${C5} Bf5; not counted as drilled. Without the rule: unclear, so drilled (mid on Nd5 below)`));
  assert.equal(bf5.carries, 0);
  // 3... c4: already a clickable line by the letter; nothing below it was drilled, so the rule changed nothing there.
  assert.deepEqual([at(rows, `${C5} c4`).drill, at(rows, `${C5} c4`).width?.was], [false, false]);
  assert.equal(shownVerdict(at(rows, `${C5} c4`)), 'A SENTENCE: a clickable line by the measure, under 5% at its position and no move of ours in its next three hard (the comment rules)', 'a sentence, as pass2-c5-recut wrote it (§5.244)');
  // A common reply stays; 6... Bd6 (3%) goes with the reply below it, however hard.
  assert.equal(at(rows, `${C5} cxd4 4. Qxd4 e6 5. e4 Nc6`).drill, true);
  assert.deepEqual([at(rows, `${C5} cxd4 4. Qxd4 e6 5. e4 Nc6 6. Qa4 Bd6`).drill, at(rows, `${C5} cxd4 4. Qxd4 e6 5. e4 Nc6 6. Qa4 Bd6 7. exd5 Bxf4`).drill], [false, false]);
  // 5% to under 10%: 6... Bb4 at 1 in 3,383 stays; 6... cxb2 at 1 in 5,239 goes, with 7... Kxd8 (100%) below it; 3... a6 (7%, 1 in 1,331) stays.
  assert.equal(at(rows, `${C5} cxd4 4. Qxd4 e6 5. e4 Nc6 6. Qa4 Bb4`).drill, true);
  assert.equal(shownVerdict(at(rows, `${C5} Nc6 4. e4 cxd4 5. exd5 dxc3 6. dxc6 cxb2`)), 'clickable: 9.0% at its position, reached 1 in 5,239, under 1 in 5,000 (the width rule)');
  assert.equal(at(rows, `${C5} Nc6 4. e4 cxd4 5. exd5 dxc3 6. dxc6 cxb2 7. Qxd8+ Kxd8`).drill, false);
  assert.equal(at(rows, `${C5} Nc6 4. e4 cxd4 5. exd5 dxc3 6. dxc6 Qa5`).drill, true, '14%: as before');
  assert.equal(at(rows, `${C5} a6`).drill, true);
  // A reply with no measure below a narrow one, 0% (8... Bxc3 under 6... Bb4 is wide enough above it): the rule alone.
  assert.equal(at(rows, `${C5} cxd4 4. Qxd4 e6 5. e4 Nc6 6. Qa4 Bb4 7. Ne2 d4 8. O-O-O Bxc3`).drill, false);
  // In a comment and not in the chapter: the same rule.
  assert.equal(at(rows, `${C5} cxd4 4. Qxd4 Nc6 5. Qxd5 Qb6`).drill, false);
  assert.equal(at(rows, `${C5} Nc6 4. e4 e6 5. exd5 cxd4`).drill, false);
  const c = widthCount(rows);
  assert.deepEqual([c.heads, c.drilledHeads, c.under, c.drilledUnder, c.chapterDrilled, c.left, c.drillsBefore, c.drillsAfter], [6, 4, 3, 3, 12, 4, 13, 4]);
  // Without the rule (the defaults are passed by the command, never assumed here): as before, the readings weighed.
  const before = chapterRows();
  topDown(before);
  assert.equal(before.filter((r) => r.drill).length, 13);
  assert.equal(at(before, `${C5} c4`).drill, false);
});

test('kept whatever the rule says: his own lines, the lines he names, the replies above them; his exceptions', () => {
  const rows = [...chapterRows(), row(`${C5} Bf5 4. e4 dxe4 5. Bb5+ Bd7`, 0.03, 50000, 'clickable', { owner: true })];
  topDown(rows, { ...WIDTH_DEFAULT, keep: [`${C5} cxd4 4. Qxd4 e6 5. e4 Nc6 6. Qa4 Bb4`, `${C5} Nc6 4. e4 cxd4 5. exd5 dxc3 6. dxc6 cxb2 7. Qxd8+`], exceptions: [`${C5} c4`] });
  // His own reply below 3... Bf5: kept, and so are the replies above it that carry it.
  const his = at(rows, `${C5} Bf5 4. e4 dxe4 5. Bb5+ Bd7`);
  assert.equal(his.width?.kind, 'kept');
  assert.equal(at(rows, `${C5} Bf5`).width?.text, 'it carries his own line');
  assert.equal(shownVerdict(at(rows, `${C5} Bf5`)), 'drilled: it carries his own line (the width rule would make it a clickable line)');
  assert.equal(at(rows, `${C5} Bf5`).drill, true);
  // Named by line: 8... Bxc3 below 6... Bb4 is kept; 6... cxb2 carries the named 7. Qxd8+, and 7... Kxd8 below it is kept with it.
  assert.equal(at(rows, `${C5} cxd4 4. Qxd4 e6 5. e4 Nc6 6. Qa4 Bb4 7. Ne2 d4 8. O-O-O Bxc3`).width?.text, 'kept by name (audit.json width.keep)');
  assert.equal(at(rows, `${C5} cxd4 4. Qxd4 e6 5. e4 Nc6 6. Qa4 Bb4 7. Ne2 d4 8. O-O-O Bxc3`).drill, true);
  assert.deepEqual([at(rows, `${C5} Nc6 4. e4 cxd4 5. exd5 dxc3 6. dxc6 cxb2`).drill, at(rows, `${C5} Nc6 4. e4 cxd4 5. exd5 dxc3 6. dxc6 cxb2 7. Qxd8+ Kxd8`).drill], [true, true]);
  assert.ok(judgeRowText(at(rows, `${C5} Nc6 4. e4 cxd4 5. exd5 dxc3 6. dxc6 cxb2`)).includes('KEPT (the width rule would make it a clickable line): it carries a line kept by name (audit.json width.keep). Without the rule too: drill: hard to find'));
  // His exception at 3... c4: his decision stands, nothing to say (the letter makes it a clickable line too).
  assert.deepEqual([at(rows, `${C5} c4`).width?.kind, at(rows, `${C5} c4`).width?.was], ['kept', false]);
  assert.equal(shownVerdict(at(rows, `${C5} c4`)), 'A SENTENCE: a clickable line by the measure, under 5% at its position and no move of ours in its next three hard (the comment rules)', 'a sentence, as pass2-c5-recut wrote it (§5.244)');
});

test('a narrow reply above the line: the whole subtree rides in it', () => {
  const rows = [row(`${C5} Bf5 4. e4 dxe4`, 0.81, 5860, 'drill: hard to find', { hard: 6 })];
  topDown(rows, WIDTH_DEFAULT, [{ path: sansOf(`${C5} Bf5`), line: `${C5} Bf5`, share: 0.02, reachAll: 1 / 4730, common: false, owner: false }]);
  assert.deepEqual([rows[0]!.drill, rows[0]!.width?.head], [false, `${C5} Bf5`]);
});

test('judge --check by the same rule: below a narrow reply nothing is a miss; the narrow replies drilled now are named as cuts', () => {
  const rows = chapterRows();
  topDown(rows, WIDTH_DEFAULT);
  const c = judgeCheck(rows, []);
  assert.equal(c.ok, true, 'the reply in a comment and the one not in the chapter that the measure would drill are narrow');
  assert.deepEqual(c.narrow.map((r) => r.line), [`${C5} Bf5`, `${C5} cxd4 4. Qxd4 e6 5. e4 Nc6 6. Qa4 Bd6`, `${C5} cxd4 4. Qxd4 e6 5. e4 Nc6 6. Qa4 Bb4 7. Ne2 d4 8. O-O-O Bxc3`, `${C5} Nc6 4. e4 cxd4 5. exd5 dxc3 6. dxc6 cxb2`]);
  assert.deepEqual(c.cuts.map((r) => r.line), [`${C5} c4`], "the measure's own cut stays apart from the rule's");
  assert.equal(c.toMeasure.length, 0);
  // Without the rule the same rows miss twice.
  const before = chapterRows();
  topDown(before);
  assert.equal(judgeCheck(before, []).ok, false);
});

test("audit.json's width: numbers and keep lines, each optional; read and refused", () => {
  const base = { v: 1, study: 'Study001', chapters: {}, subtrees: {}, targets: {}, exceptions: [], flags: [] };
  const ok = parseAuditState(JSON.stringify({ ...base, width: { narrow: 5, wide: 10, oneIn: 5000, keep: ['1. Nc3 d5 2. d4 c5'] } }));
  assert.ok(ok.ok);
  assert.ok(parseAuditState(JSON.stringify({ ...base, width: { keep: [] } })).ok);
  const bad = parseAuditState(JSON.stringify({ ...base, width: { narrow: 12, wide: 10, keep: [3] } }));
  assert.ok(!bad.ok && bad.errors.includes('width.narrow must not be above width.wide') && bad.errors.includes('width.keep must be a list of lines from move 1'), JSON.stringify(bad));
  assert.ok(!parseAuditState(JSON.stringify({ ...base, width: { oneIn: 0 } })).ok);
});

// ---- The command, over a scratch data repo ----

const script = new URL('../../../scripts/audit/audit.ts', import.meta.url).pathname;
const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const run = (...args: string[]) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env });
const SID = 'Study001';
const MOVES = '1. d4 d5 2. c4 e6 (2... c6 3. Nf3 Nf6 4. Nc3) 3. Nc3 Nf6 4. Bg5 Be7 5. e3';

function scratchRepo(dir: string, width?: object): string {
  const repo = join(dir, 'data');
  const file = (path: string, text: string) => {
    mkdirSync(join(repo, path, '..'), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  const parsed = parseChapterFile(`[Event "Test: Main"]\n[StudyName "Test"]\n[ChapterName "Main"]\n[Orientation "white"]\n\n${MOVES} *\n`, 'chMain01');
  if (!parsed.ok) throw new Error(parsed.reason);
  file('repworks.json', '{ "format": 1 }\n');
  file(`studies/${SID}/study.json`, `${JSON.stringify({ format: 1, id: SID, name: 'Test', kind: 'repertoire', chapters: ['chMain01'] })}\n`);
  file(`studies/${SID}/chMain01.pgn`, chapterFileText(parsed.chapter));
  file(`notes/${SID}/audit.json`, `${JSON.stringify({ v: 1, study: SID, chapters: { chMain01: { depth: 4 } }, subtrees: {}, targets: {}, exceptions: [], flags: [], ...(width ? { width } : {}) }, null, 2)}\n`);
  spawnSync('git', ['-C', repo, 'init', '-q'], { env });
  spawnSync('git', ['-C', repo, 'add', '-A'], { env });
  spawnSync('git', ['-C', repo, 'commit', '-q', '-m', 'session: the study'], { env });
  return repo;
}

/** ...c6 at 4% of 2. c4 with a hard move after it, and ...Nf6 below it common there. */
function judgeFiles(dir: string): { inv: string; diff: string; practical: string } {
  const reply = (san: string, share: number, reachAll: number) => ({ san, share, games: 0, reach: reachAll, reachAll, ours: [], below: 0, single: false, common: false, owner: false, comment: '' });
  const inv = { rows: [
    { chapter: 'chMain01', path: ['d4', 'd5', 'c4'], line: '1. d4 d5 2. c4', games: 0, reach: 0.4, reachAll: 0.4, replies: [reply('e6', 0.9, 0.36), reply('c6', 0.04, 0.016)], uncovered: [] },
    { chapter: 'chMain01', path: ['d4', 'd5', 'c4', 'c6', 'Nf3'], line: '1. d4 d5 2. c4 c6 3. Nf3', games: 0, reach: 0.016, reachAll: 0.016, replies: [reply('Nf6', 0.6, 0.0096)], uncovered: [] },
  ], unknown: [], comments: { rows: [], unknown: [] } };
  const hard = (line: string, expLoss: number) => ({ path: sansOf(line).slice(0, -1), hardest: { path: sansOf(line), line, pFind: 0.1, expLoss, cls: classOf(expLoss), ours: 50, behind: 0, natural: [] } });
  const diff = { engine: 'Stockfish 18 Lite', nodes: 1500000, replies: [hard('1. d4 d5 2. c4 e6 3. Nc3', 1), hard('1. d4 d5 2. c4 c6 3. Nf3', 6), hard('1. d4 d5 2. c4 c6 3. Nf3 Nf6 4. Nc3', 1)], commentReplies: [], beyond: { replies: [], rows: [], unknown: [], answered: [] } };
  const files = { inv: join(dir, 'inv.json'), diff: join(dir, 'diff.json'), practical: join(dir, 'p1.json') };
  writeFileSync(files.inv, JSON.stringify(inv));
  writeFileSync(files.diff, JSON.stringify(diff));
  writeFileSync(files.practical, JSON.stringify({ positions: [{ line: '1. d4 d5 2. c4 c6', candidates: [{ san: 'Nf3', value: 60 }, { san: 'cxd5', value: 58 }] }] }));
  return files;
}

test('the command: the numbers from audit.json (or --width to try others), said in its head with what the rule did', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-width-'));
  try {
    const f = judgeFiles(dir);
    const judge = (repo: string, ...more: string[]) => run('judge', repo, '--study', SID, '--chapter', 'chMain01', '--inventory', f.inv, '--difficulty', f.diff, '--limits', 'decide', ...more);
    const plain = judge(scratchRepo(join(dir, 'a')));
    assert.equal(plain.status, 0, plain.stdout + plain.stderr);
    assert.ok(plain.stdout.includes('The width rule (the defaults (audit.json has no width): a reply under 5% at its position is never drilled for difficulty alone; 5% to under 10% only where reached 1 in 5,000 or more; 10% or more as before): 1 reply made clickable lines (1 drilled in the chapter now), 1 below them ride in those lines (1 drilled now); of the chapter\'s 3 drilled replies it leaves 1. The judge drills 1 replies (3 without the rule).'), plain.stdout);
    assert.ok(plain.stdout.includes('clickable: narrow, 4.0% at its position (the width rule) | 1. d4 d5 2. c4 c6 |'), plain.stdout);
    assert.ok(plain.stdout.includes('SAY   drilled replies the width rule makes a clickable line') === false, 'only with --check');
    // audit.json's numbers: under 3% only, so ...c6 (4%, reached 1 in 63) is drilled as before; --width overrides them for one run.
    const own = scratchRepo(join(dir, 'b'), { narrow: 3, wide: 10, oneIn: 5000 });
    const read = judge(own);
    assert.ok(read.stdout.includes("The width rule (audit.json's width: a reply under 3% at its position"), read.stdout);
    assert.ok(read.stdout.includes('0 replies made clickable lines'), read.stdout);
    const tried = judge(own, '--width', '5,10,5000');
    assert.ok(tried.stdout.includes('The width rule (--width: a reply under 5% at its position') && tried.stdout.includes('1 reply made clickable lines'), tried.stdout);
    assert.equal(judge(own, '--width', '10,5,5000').status, 2, 'narrow above wide is refused');
    // Kept by name in audit.json: drilled, and said.
    const kept = judge(scratchRepo(join(dir, 'c'), { keep: ['1. d4 d5 2. c4 c6'] }));
    assert.ok(kept.stdout.includes("The width rule (the defaults (audit.json's width names keep lines only)") && kept.stdout.includes('drilled: kept by name (audit.json width.keep) (the width rule would make it a clickable line)'), kept.stdout);
    // Without the flag, and with nothing in audit.json, the rule informs (§5.316): ...c6 stays drilled, a session's call; audit.json's "limits" is the study's own word.
    const repo = scratchRepo(join(dir, 'd'));
    const informs = (...more: string[]) => run('judge', repo, '--study', SID, '--chapter', 'chMain01', '--inventory', f.inv, '--difficulty', f.diff, ...more).stdout;
    const said = informs();
    assert.ok(said.includes('The limits on rarity and width inform, they decide nothing (the default;') && said.includes('Only such a limit speaks against 1 reply drilled now, which stays'), said);
    assert.ok(said.includes("A SESSION'S CALL: drilled now") && !said.includes('made clickable lines'), said);
    // A walk that stopped below a narrow reply by the rule leaves out what counts now; one that stopped nowhere is read.
    const walk = (narrowed: number) => {
      const d = JSON.parse(readFileSync(f.diff, 'utf8'));
      const file = join(dir, `walk-${narrowed}.json`);
      writeFileSync(file, JSON.stringify({ ...d, beyond: { ...d.beyond, width: { narrow: 5, wide: 10, oneIn: 5000 }, narrowed, skipped: 0 } }));
      return run('judge', repo, '--study', SID, '--chapter', 'chMain01', '--inventory', f.inv, '--difficulty', file);
    };
    assert.ok(walk(2).stdout.includes('NOT COMPLETE (the width rule): the walk stopped below 2 replies narrow by the width rule, which only informs now') && walk(2).status === 1);
    assert.equal(walk(0).status, 0);
    const state = join(repo, 'notes', SID, 'audit.json');
    writeFileSync(state, JSON.stringify({ ...JSON.parse(readFileSync(state, 'utf8')), limits: 'decide' }));
    assert.ok(informs().includes('1 reply made clickable lines'));
    assert.ok(informs('--limits', 'inform').includes('they decide nothing (--limits;'));
    assert.equal(judge(repo, '--limits', 'maybe').status, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("judge --out keeps the Practical files it read, and --check reads them from there (--from); missing ones are said, exit 1", () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-width-from-'));
  try {
    const f = judgeFiles(dir);
    const repo = scratchRepo(join(dir, 'a'), { narrow: 3 });
    const judge = (...more: string[]) => run('judge', repo, '--study', SID, '--chapter', 'chMain01', '--inventory', f.inv, '--difficulty', f.diff, ...more);
    // The flag given twice is a list, as a comma list is.
    const p2 = join(dir, 'p2.json');
    writeFileSync(p2, JSON.stringify({ positions: [] }));
    const out = join(dir, 'j.json');
    assert.equal(judge('--practical', f.practical, '--practical', p2, '--out', out).status, 0);
    // Kept relative to the judge file's folder (§5.242): the data repo holds no path of the machine.
    assert.deepEqual(JSON.parse(readFileSync(out, 'utf8')).practical, ['p1.json', 'p2.json']);
    // Control: a file written before §5.242 kept them whole, and is read as it was.
    const old = join(dir, 'old.json');
    writeFileSync(old, JSON.stringify({ ...JSON.parse(readFileSync(out, 'utf8')), practical: [f.practical, p2] }));
    const fromOld = judge('--check', '--from', old);
    assert.equal(fromOld.status, 0, fromOld.stdout);
    assert.ok(fromOld.stdout.includes('Practical: Nf3 60.0 against cxd5 58.0'), 'read and used');
    // --check alone: Practical's files not given, exit 1.
    const alone = judge('--check');
    assert.equal(alone.status, 1, alone.stdout);
    assert.ok(alone.stdout.includes("NOT GIVEN: Practical's files."), alone.stdout);
    const from = judge('--check', '--from', out);
    assert.equal(from.status, 0, from.stdout);
    // Named from the --from file's folder, never as the machine's full path (§5.239: the batch keeps this output).
    assert.ok(from.stdout.includes(`Practical's files: p1.json, p2.json (as ${out} read them, named from its folder).`), from.stdout);
    assert.ok(!from.stdout.includes(f.practical), 'no full path of the machine');
    assert.ok(from.stdout.includes('Practical: Nf3 60.0 against cxd5 58.0'), 'read and used');
    rmSync(p2);
    const gone = judge('--check', '--from', out);
    assert.equal(gone.status, 1);
    assert.ok(gone.stdout.includes("MISSING: Practical's file(s) p2.json, which the judge before read"), gone.stdout);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('judge --practical reads a gzipped report and a folder of reports (PLAN.md §5.307: batch folders keep them gzipped)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-width-gz-'));
  try {
    const f = judgeFiles(dir);
    const repo = scratchRepo(join(dir, 'a'), { narrow: 3 });
    const judge = (...more: string[]) => run('judge', repo, '--study', SID, '--chapter', 'chMain01', '--inventory', f.inv, '--difficulty', f.diff, ...more);
    const gz = join(dir, 'p1_out.json.gz');
    writeFileSync(gz, gzipSync(readFileSync(f.practical)));
    const one = judge('--check', '--practical', gz);
    assert.equal(one.status, 0, one.stdout + one.stderr);
    assert.ok(one.stdout.includes('Practical: Nf3 60.0 against cxd5 58.0'), 'the gzipped report read');
    const folder = join(dir, 'batch', 'grow-X', 'practical');
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'grow-d5_out.json.gz'), gzipSync(readFileSync(f.practical)));
    writeFileSync(join(folder, 'grow-d5.json'), '[]');
    const all = judge('--check', '--practical', join(dir, 'batch'));
    assert.equal(all.status, 0, all.stdout + all.stderr);
    assert.ok(all.stdout.includes('Practical: Nf3 60.0 against cxd5 58.0'), 'the folder\'s reports read, its inputs file left out');
    const empty = join(dir, 'empty');
    mkdirSync(empty);
    const none = judge('--check', '--practical', empty);
    assert.equal(none.status, 2);
    assert.match(none.stderr + none.stdout, /a folder with no Practical report in it/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
