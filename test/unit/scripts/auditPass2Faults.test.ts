// What the first pass 2 batch on the owner's PC found wrong in the audit's tools, fixed (PLAN.md
// §5.238, part 2; the data repo's batches/pass2-c5-chapter/report.md, "What did not work in the
// tools"): a scratch clone in LF whatever git's global setting, a list flag given several times, the
// walk going no deeper below a reply the width rule makes a clickable line, a drilled reply whose move
// Practical never saw, two near misses said, a Practical position with no row, apply's lines in any
// order, the step log's notes, and a CRITICAL the batch keeps.
//
// Controls run on this file (2026-11-30), each undone after it failed the test named:
// - the walk's `stop` ignored (it goes on below a narrow reply) → "the walk and the width rule";
// - noPractical set whatever Practical was asked → "a drilled reply whose move Practical never saw";
// - twoNearMisses comparing with the class reached, not the one within 1 → "two near misses";
// - reportTable skipping a position with no candidates → "a position with no row";
// - the fresh-move merge in applyOps left out → "apply: an ops file's lines in any order";
// - parseSteps reading a note as unread → "the step log's notes";
// - standsMatch comparing the lines with their move numbers → "a CRITICAL the batch keeps";
// - the scratch clone made without core.autocrlf=false → "a scratch clone in LF".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Chess, type Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import type { CompactExplorer } from '../../../src/core/explorer/providers.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { chapterFileText } from '../../../src/core/pgn/write.ts';
import type { Chapter } from '../../../src/core/study/model.ts';
import { walkBeyond } from '../../../scripts/audit/beyond.ts';
import { classOf, type Measure, type MoveRow } from '../../../scripts/audit/difficulty.ts';
import { judgeRows, judgeRowText, twoNearMisses, widthWalk, WIDTH_DEFAULT } from '../../../scripts/audit/judge.ts';
import { standsMatch } from '../../../scripts/audit/lint.ts';
import { applyOps } from '../../../scripts/audit/ops.ts';
import { parseSteps, stepsReport } from '../../../scripts/audit/steps.ts';
import { lineOf, nodeAtSans, sansOf } from '../../../scripts/audit/study.ts';
import { NO_ROW, reportTable, type PositionResult } from '../../../scripts/practical-lib.ts';

function chapter(movetext: string): Chapter {
  const parsed = parseChapterFile(`[Event "Test: Main"]\n[StudyName "Test"]\n[ChapterName "Main"]\n[Orientation "white"]\n\n${movetext} *\n`, 'chMain01');
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.chapter;
}
const posAfter = (line: string): Position => {
  const pos = Chess.default();
  for (const san of sansOf(line)) pos.play(parseSan(pos, san)!);
  return pos;
};
const fenAfter = (line: string) => makeFen(posAfter(line).toSetup());
const rated = (expLoss: number) => ({ pFind: 0.3, expLoss, cls: classOf(expLoss), ours: 50, behind: 0, natural: [] });

test('the walk and the width rule: our move after a narrow reply measured, nothing below it walked; a place below a narrow reply of the chapter not walked', async () => {
  const c = chapter('1. d4 d5 2. c4');
  // At 2. c4 (reached 1 in 10): ...e6 50%, ...c6 4% (narrow), ...dxc4 46%. After each our move is hard, so the walk would go on.
  const games: Record<string, [number, Record<string, number>]> = {
    '1. d4 d5 2. c4 e6 3. Nc3': [500, { Nf6: 500 }],
    '1. d4 d5 2. c4 c6 3. Nf3': [40, { Nf6: 40 }],
    '1. d4 d5 2. c4 dxc4 3. e3': [460, { e5: 460 }],
  };
  const best: Record<string, string> = { '1. d4 d5 2. c4 e6': 'Nc3', '1. d4 d5 2. c4 c6': 'Nf3', '1. d4 d5 2. c4 dxc4': 'e3', '1. d4 d5 2. c4 e6 3. Nc3 Nf6': 'Bg5', '1. d4 d5 2. c4 c6 3. Nf3 Nf6': 'Nc3', '1. d4 d5 2. c4 dxc4 3. e3 e5': 'Bxc4' };
  const byFen = new Map(Object.entries(games).map(([l, v]) => [fenAfter(l), v]));
  const bestByFen = new Map(Object.entries(best).map(([l, v]) => [fenAfter(l), v]));
  const asked: string[] = [];
  const run = (narrow: boolean) => {
    asked.length = 0;
    const measure: Measure = { engine: () => Promise.resolve('fake'), rate: (_p, _b, ours) => Promise.resolve(rated(ours === 'Bg5' || ours === 'Nc3' || ours === 'Nf3' ? 6 : 1)) };
    const ww = widthWalk(WIDTH_DEFAULT, []);
    return walkBeyond({
      chapter: c,
      frontiers: [{ path: sansOf('1. d4 d5 2. c4'), reachAll: 0.1, met: 'drilled', replies: [{ san: 'e6', share: 0.5, games: 500 }, { san: 'c6', share: 0.04, games: 40 }, { san: 'dxc4', share: 0.46, games: 460 }] }],
      games: (fen) => {
        const hit = byFen.get(fen);
        asked.push(fen);
        return Promise.resolve(hit ? ({ total: hit[0], white: hit[0], draws: 0, black: 0, moves: Object.entries(hit[1]).map(([san, n]) => ({ uci: '', san, white: n, draws: 0, black: 0, games: n })) } as CompactExplorer) : { total: 0, white: 0, draws: 0, black: 0, moves: [] });
      },
      best: (pos) => Promise.resolve(bestByFen.get(makeFen(pos.toSetup()))),
      measure,
      continued: () => false,
      ...(narrow ? { narrow: ww.narrow, below: ww.below } : {}),
    });
  };
  const whole = await run(false);
  assert.ok(whole.replies.some((r) => r.line === '1. d4 d5 2. c4 c6 3. Nf3 Nf6'), 'without the rule the walk goes below ...c6');
  assert.ok(asked.includes(fenAfter('1. d4 d5 2. c4 c6 3. Nf3')));
  const cut = await run(true);
  const c6 = cut.replies.find((r) => r.line === '1. d4 d5 2. c4 c6')!;
  assert.equal(c6.ours, 'Nf3', 'our move after it is found and measured: the line shows it, and its difficulty marks the comment');
  assert.ok(cut.rows.some((r) => r.line === '1. d4 d5 2. c4 c6 3. Nf3'));
  assert.ok(!cut.replies.some((r) => r.line === '1. d4 d5 2. c4 c6 3. Nf3 Nf6') && !asked.includes(fenAfter('1. d4 d5 2. c4 c6 3. Nf3')), 'nothing below it');
  assert.ok(cut.replies.some((r) => r.line === '1. d4 d5 2. c4 e6 3. Nc3 Nf6'), 'a wide reply is walked as before');
  assert.deepEqual([cut.narrowed, cut.skipped], [1, 0]);
  // A place the study stops below a narrow reply of the chapter: not walked. His own line below it, or a line he keeps, is.
  const chapterReplies = [{ path: sansOf('1. d4 d5 2. c4 c6'), share: 0.04, reachAll: 0.004, common: false, owner: false }];
  assert.equal(widthWalk(WIDTH_DEFAULT, chapterReplies).below(sansOf('1. d4 d5 2. c4 c6 3. Nf3')), true);
  assert.equal(widthWalk(WIDTH_DEFAULT, chapterReplies).below(sansOf('1. d4 d5 2. c4 e6 3. Nc3')), false);
  assert.equal(widthWalk(WIDTH_DEFAULT, [...chapterReplies, { path: sansOf('1. d4 d5 2. c4 c6 3. Nf3 Nf6'), share: 0.5, reachAll: 0.002, common: false, owner: true }]).below(sansOf('1. d4 d5 2. c4 c6 3. Nf3')), false);
  assert.equal(widthWalk({ ...WIDTH_DEFAULT, keep: ['1. d4 d5 2. c4 c6 3. Nf3'] }, chapterReplies).below(sansOf('1. d4 d5 2. c4 c6 3. Nf3')), false);
});

test('a drilled reply whose move Practical never saw: said on its row, until Practical is asked there', () => {
  const c = chapter('1. d4 d5 2. c4');
  const reply = { path: sansOf('1. d4 d5 2. c4 e6'), line: '1. d4 d5 2. c4 e6', share: 0.5, games: 500, reachAll: 0.05, met: 'drilled' as const, ours: 'Nc3' };
  const moves: MoveRow[] = [{ path: sansOf('1. d4 d5 2. c4 e6 3. Nc3'), line: '1. d4 d5 2. c4 e6 3. Nc3', ...rated(6) }];
  const judged = (practical: { line: string; candidates: { san: string; value: number }[] }[]) => judgeRows({ inv: { rows: [], unknown: [] }, hardest: new Map(), moves, beyond: [reply], has: (p) => nodeAtSans(c, p) !== undefined, next: (p) => nodeAtSans(c, p)?.node.children[0]?.san, lineOf: (p) => lineOf(c, p), practical })[0]!;
  const unasked = judged([]);
  assert.equal(unasked.noPractical, 'Nc3');
  assert.ok(judgeRowText(unasked).includes("PRACTICAL NOT ASKED: Nc3 after it is the walk's (the engine's) move, never set against others: audit.ts practical with named candidates before the ops are written"), judgeRowText(unasked));
  assert.equal(judged([{ line: '1. d4 d5 2. c4 e6', candidates: [{ san: 'Nc3', value: 60 }, { san: 'Nf3', value: 58 }] }]).noPractical, undefined);
});

test('two near misses: within 1 of a class limit and met within a quarter under its bar, on a reply neither makes unclear alone', () => {
  // 3... c4 in "Jobava: 2...c5" (2026-11-30): easy 2.9 on Qe2 (within 1 of mid), Qe2 met 1 in 6,092 (within a quarter under 1 in 5,000).
  const path = sansOf('1. Nc3 d5 2. d4 c5 3. Bf4 c4');
  const hardest: MoveRow = { path: [...path, 'e4', 'e6', 'Qe2'], line: '', ...rated(2.9) };
  const r = { drill: false, verdict: 'clickable', hardest, reachAll: 1 / 4606, path };
  const reachOf = (p: readonly string[]) => (p.length === path.length + 2 ? 1 / 6092 : undefined);
  assert.equal(twoNearMisses(r, reachOf), 'expected loss 2.9 on Qe2, within 1 of mid (3), and met 1 in 6,092, within a quarter under mid\'s 1 in 5,000');
  assert.equal(twoNearMisses(r, () => 1 / 9000), undefined, 'met further under the bar: one near miss');
  assert.equal(twoNearMisses({ ...r, hardest: { ...hardest, ...rated(1.5) } }, reachOf), undefined);
  assert.equal(twoNearMisses({ ...r, drill: true }, reachOf), undefined);
  // On the judge's row: said, the verdict unchanged (rules.md tests each condition alone).
  const text = judgeRowText({ path, line: '1. Nc3 d5 2. d4 c5 3. Bf4 c4', share: 0.02, reachAll: 1 / 4606, common: false, owner: false, single: true, stand: 'drilled', verdict: 'clickable', drill: false, carries: 0, practical: [], hardest, nearMisses: twoNearMisses(r, reachOf)! });
  assert.ok(text.includes("TWO NEAR MISSES (not unclear by rules.md's words, which test each alone; a question for the owner): expected loss 2.9 on Qe2"), text);
});

test('a position with no row: Practical says so in its table, never leaves it out', () => {
  const p: PositionResult = { label: '9... e5', line: '1. Nc3 d5 2. d4 c5 3. Bf4 cxd4 4. Qxd4 e6 5. e4 Nc6 6. Qa4 Bb4 7. Ne2 d4 8. O-O-O Bxc3 9. Nb5 e5', fen: '', settings: '', key: '', candidates: [], autoRows: true, requests: { explorer: 1, chessdb: 1, explorer429: 0, chessdb429: 0 }, seconds: 1, at: '' };
  const table = reportTable([p]);
  assert.match(table.split('\n')[1]!, /^9\.\.\. e5 +\(no row: /, table);
  assert.ok(table.includes(`(${NO_ROW})`), table);
});

test("apply: an ops file's lines in any order, a move's comment from whichever line carries it", () => {
  const c = chapter('1. d4 d5');
  for (const lines of [['1. d4 d5 2. c4 e6', '1. d4 d5 2. c4 { The gambit. } 2... e6 3. Nc3'], ['1. d4 d5 2. c4 { The gambit. } 2... e6 3. Nc3', '1. d4 d5 2. c4 e6']]) {
    const done = applyOps(c, { chapter: 'chMain01', lines });
    assert.deepEqual(done.errors, [], lines.join(' / '));
    assert.deepEqual(nodeAtSans(done.chapter, sansOf('1. d4 d5 2. c4'))!.node.comments, ['The gambit.']);
    assert.ok(nodeAtSans(done.chapter, sansOf('1. d4 d5 2. c4 e6 3. Nc3')));
  }
  // Two lines giving one new move two texts: refused, as a move already in the chapter is.
  const two = applyOps(c, { chapter: 'chMain01', lines: ['1. d4 d5 2. c4 { One. } 2... e6', '1. d4 d5 2. c4 { Two. } 2... e6'] });
  assert.equal(two.errors.length, 1);
  const old = applyOps(chapter('1. d4 d5 2. c4'), { chapter: 'chMain01', lines: ['1. d4 d5 2. c4 { New. } 2... e6'] });
  assert.equal(old.errors.length, 1, 'a move the chapter had: use "comments"');
});

test("the step log's notes: note: and fault: lines read and printed with their times", () => {
  const log = parseSteps(['2026-11-30T17:41:00Z begin inventory', '2026-11-30T17:45:00Z end inventory', '2026-11-30T18:08:22Z note: scratch clone had CRLF files', '2026-11-30T18:12:54Z fault: judge --practical with a comma list of ~/ paths', 'stray text'].join('\n'));
  assert.deepEqual(log.notes.map((n) => [n.kind, n.text]), [['note', 'scratch clone had CRLF files'], ['fault', 'judge --practical with a comma list of ~/ paths']]);
  assert.deepEqual(log.unread, ['stray text']);
  const text = stepsReport(log);
  assert.ok(text.includes('Notes from the log (1 fault(s), 1 note(s)):\n  18:08 note  scratch clone had CRLF files\n  18:12 FAULT judge --practical with a comma list of ~/ paths'), text);
  assert.ok(text.includes('1 line(s) not read: stray text'));
});

test('a CRITICAL the batch keeps: named by its comment\'s line, with or without move numbers and marks', () => {
  const at = '1. Nc3 d5 2. d4 c5 3. Bf4 cxd4 4. Qxd4 e6 5. e4 Nc6 6. Qa4 Bb4 7. Ne2';
  assert.equal(standsMatch([at], at), true);
  assert.equal(standsMatch(['Nc3 d5 d4 c5 Bf4 cxd4 Qxd4 e6 e4 Nc6 Qa4 Bb4 Ne2!'], at), true);
  assert.equal(standsMatch([at], `${at} Bd7`), false, 'another comment');
  assert.equal(standsMatch([], at), false);
});

test('a scratch clone in LF whatever git\'s global core.autocrlf (Windows\' is true)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-scratch-crlf-'));
  try {
    const global = join(dir, 'gitconfig');
    writeFileSync(global, '[core]\n\tautocrlf = true\n');
    const env = { ...process.env, GIT_CONFIG_GLOBAL: global, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
    const repo = join(dir, 'data');
    const file = (path: string, text: string) => {
      mkdirSync(join(repo, path, '..'), { recursive: true });
      writeFileSync(join(repo, path), text);
    };
    file('repworks.json', '{ "format": 1 }\n');
    file('studies/Study001/study.json', `${JSON.stringify({ format: 1, id: 'Study001', name: 'Test', kind: 'repertoire', chapters: ['chMain01'] })}\n`);
    file('studies/Study001/chMain01.pgn', chapterFileText(chapter('1. d4 d5 2. c4')));
    spawnSync('git', ['-C', repo, 'init', '-q'], { env });
    spawnSync('git', ['-C', repo, 'config', 'core.autocrlf', 'false'], { env });
    spawnSync('git', ['-C', repo, 'add', '-A'], { env });
    spawnSync('git', ['-C', repo, 'commit', '-q', '-m', 'session: the study'], { env });
    const to = join(dir, 'scratch');
    const made = spawnSync(process.execPath, [new URL('../../../scripts/audit/audit.ts', import.meta.url).pathname, 'scratch', repo, '--study', 'Study001', '--to', to], { encoding: 'utf8', env });
    assert.equal(made.status, 0, made.stdout + made.stderr);
    assert.ok(!readFileSync(join(to, 'studies/Study001/chMain01.pgn'), 'utf8').includes('\r\n'), 'LF in the clone');
    assert.equal(spawnSync('git', ['-C', to, 'config', 'core.autocrlf'], { encoding: 'utf8', env }).stdout.trim(), 'false', 'and set there for later checkouts');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
