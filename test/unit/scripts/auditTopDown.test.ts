// PLAN.md §5.242: top down in the judge (the owner's rule of 2026-11-30, rules.md section 3: "A reply that is a clickable
// line carries what is below it: the replies under it are part of that line and are not judged one by one, however common
// one of them is by its own share and reach. As always, a continuation that is sharp, hard to find or a key idea is
// drilled, and then the line up to it is too."), and the faults three pass 2 batches found on 2026-12-01: replies kept
// for a note, his depth from his own commits, the reply above a deeper line of his, the ends of his deeper lines, the
// floor of the likely replies, a proof line beside a kept critical one, paths, explorations of a line above, a verdict
// that hangs on the walk's move. Lines of his 1.Nc3 repertoire, which may be quoted here. Each with a control.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { classOf, type MoveRow } from '../../../scripts/audit/difficulty.ts';
import type { Inventory, Row } from '../../../scripts/audit/inventory.ts';
import { deepenedIn, judgeCheck, judgeCheckText, judgeRows, judgeRowText, proofLine, WIDTH_DEFAULT, type JudgeIn, type JudgeRow } from '../../../scripts/audit/judge.ts';
import { noteTargets } from '../../../scripts/audit/notes.ts';
import { exploredLately } from '../../../scripts/audit/explore.ts';
import { pathFrom, shownPath } from '../../../scripts/audit/paths.ts';
import { nodeAtSans, sansOf, transposeNotes } from '../../../scripts/audit/study.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { chapterFileText } from '../../../src/core/pgn/write.ts';
import type { Chapter } from '../../../src/core/study/model.ts';

const NE5 = '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 c6 5. Nf3 e6 6. Ne5';
const move = (line: string, expLoss: number): MoveRow => ({ path: sansOf(line), line, pFind: 0.5, expLoss, cls: classOf(expLoss), ours: 50, behind: 0, natural: [] });
const reply = (san: string, share: number, reachAll: number, o: { owner?: boolean; ours?: string[] } = {}) => ({ san, share, games: 100, reach: reachAll, reachAll, ours: o.ours ?? ['g4'], below: 1, single: (o.ours ?? ['g4']).length === 1, common: false, owner: o.owner ?? false, comment: '' });
const row = (line: string, replies: ReturnType<typeof reply>[]): Row => ({ chapter: 'Jobava', path: sansOf(line), line, games: 1000, reach: 0, reachAll: 0, replies, uncovered: [] }) as Row;
/** A line from move 1 as the tools write it (from White's first move). */
const lineOf = (p: readonly string[]) => p.map((s, i) => (i % 2 ? s : `${i / 2 + 1}. ${s}`)).join(' ');
const judge = (rows: Row[], moves: MoveRow[], more: Partial<JudgeIn> = {}) =>
  judgeRows({ inv: { rows, unknown: [] } as Inventory, hardest: new Map(), moves, has: () => true, next: () => undefined, lineOf, width: WIDTH_DEFAULT, ...more });
const by = (rows: JudgeRow[], line: string) => rows.find((r) => r.path.join(' ') === sansOf(line).join(' '))!;

// The example of batches/pass2-bf5-three: at 6. Ne5, 6... h6 (6%, 1 in 1,270) with 7... Bh7 (92%, 1 in 1,380) below it,
// 6... Be7 (7%, 1 in 1,062) with 7... Bg6 (79%, 1 in 1,349) whose answer 10. g5 is mid (3.2), three moves down: within
// 7... Bg6's next three moves of ours, not within 6... Be7's. Every other answer easy.
const BG6 = `${NE5} Be7 7. g4 Bg6`;
const tree = [
  row(NE5, [reply('h6', 0.06, 1 / 1270), reply('Be7', 0.07, 1 / 1062)]),
  row(`${NE5} h6 7. g4`, [reply('Bh7', 0.92, 1 / 1380, { ours: ['h4'] })]),
  row(`${NE5} Be7 7. g4`, [reply('Bg6', 0.79, 1 / 1349, { ours: ['h4'] })]),
  row(`${BG6} 8. h4`, [reply('h5', 0.41, 1 / 3262, { ours: ['Nxg6'] })]),
  row(`${BG6} 8. h4 h5 9. Nxg6`, [reply('fxg6', 0.99, 1 / 3300, { ours: ['g5'] })]),
];
const answers = (g5: number) => [move(`${NE5} h6 7. g4`, 0.4), move(`${NE5} h6 7. g4 Bh7 8. h4`, 0.6), move(`${NE5} Be7 7. g4`, 0.4), move(`${BG6} 8. h4`, 0.5), move(`${BG6} 8. h4 h5 9. Nxg6`, 0.3), move(`${BG6} 8. h4 h5 9. Nxg6 fxg6 10. g5`, g5)];

test('top down: a common reply under a clickable line rides in it; one the measure drills keeps the line up to it drilled', () => {
  const rows = judge(tree, answers(3.2));
  // 7... Bh7 is common by the guide (92%, 1 in 1,380) and its answer easy: it rides in 6... h6's line; neither is unclear.
  const bh7 = by(rows, `${NE5} h6 7. g4 Bh7`);
  assert.deepEqual([bh7.drill, bh7.unclear, bh7.rides?.head, bh7.rides?.before], [false, undefined, `${NE5} h6`, 'drill: common']);
  assert.deepEqual([by(rows, `${NE5} h6`).drill, by(rows, `${NE5} h6`).unclear, by(rows, `${NE5} h6`).carries], [false, undefined, 0]);
  // 7... Bg6 is mid (3.2) at 1 in 1,349: drilled by the measure, and 6... Be7 above it with it.
  const bg6 = by(rows, `${NE5} Be7 7. g4 Bg6`);
  assert.deepEqual([bg6.drill, bg6.rides, bg6.under], [true, undefined, undefined]);
  const be7 = by(rows, `${NE5} Be7`);
  assert.deepEqual([be7.drill, be7.unclear, be7.carries], [true, undefined, 3], '7... Bg6, and 8... h5 and 9... fxg6 below it (10. g5 is within their next three too)');
  assert.ok(judgeRowText(be7).includes(`CARRIES 3 (top down): drilled, the line up to 3 replies that stay drilled below: ${BG6}: the measure drills it (mid 3.2 on g5, reached 1 in 1,349)`), judgeRowText(be7));
  assert.ok(!rows.some((r) => (r.unclear ?? []).some((u) => /two readings/.test(u))), 'the cause "the two readings differ" is gone');
  // judge --check: 6... h6 is a cut it asks for; 7... Bh7 rides with it, listed apart for the same round.
  const check = judgeCheck(rows, []);
  assert.deepEqual(check.cuts.map((r) => r.path.at(-1)), ['h6']);
  assert.deepEqual(check.rides.map((r) => r.path.at(-1)), ['Bh7']);
  const text = judgeCheckText(check, { id: 'x' } as unknown as Chapter);
  assert.ok(text.includes('SAY   drilled, rides in a clickable line above: 1'), text);
  assert.ok(text.includes(`; rides in ${NE5} h6; alone: drill: common`), text);
  // Control: with 7... Bg6's answer easy, 6... Be7 is a clickable line too and 7... Bg6 rides in it.
  const easy = judge(tree, answers(0.6));
  assert.deepEqual([by(easy, `${NE5} Be7`).drill, by(easy, `${NE5} Be7 7. g4 Bg6`).drill, by(easy, `${NE5} Be7 7. g4 Bg6`).rides?.head], [false, false, `${NE5} Be7`]);
});

test('top down: a reply unclear on the measure stays drilled under a clickable line, one unclear on the guide alone rides', () => {
  // 7... Bg6 not common (1 in 2,500), easy, with Practical 7 points above every other move (the measure does not see a
  // sacrifice): unclear on the measure, drilled, and 6... Be7 with it.
  const rare = [tree[0]!, tree[1]!, row(`${NE5} Be7 7. g4`, [reply('Bg6', 0.79, 1 / 2500, { ours: ['h4'] })])];
  const practical = [{ line: lineOf(sansOf(BG6)), candidates: [{ san: 'h4', value: 70 }, { san: 'Bd3', value: 63 }] }];
  const near = judge(rare, answers(0.5), { practical, next: (p) => (p.join(' ') === sansOf(BG6).join(' ') ? 'h4' : undefined) });
  assert.deepEqual([by(near, BG6).drill, by(near, `${NE5} Be7`).drill], [true, true]);
  assert.ok(by(near, BG6).unclear?.some((u) => u.startsWith('Practical has h4 7.0 above every other move asked')), by(near, BG6).unclear?.join('; '));
  // Control: without Practical's gap both are clickable lines.
  const plain = judge(rare, answers(0.5));
  assert.deepEqual([by(plain, BG6).drill, by(plain, `${NE5} Be7`).drill], [false, false]);
  // A common reply 9% at its position (within 2 points of 10%, on the guide alone) with a mid answer met under mid's bar: rides.
  const guide = judge([row(NE5, [reply('h6', 0.06, 1 / 1270)]), row(`${NE5} h6 7. g4`, [reply('Bh7', 0.09, 1 / 1500, { ours: ['h4'] })])], [move(`${NE5} h6 7. g4`, 0.4), move(`${NE5} h6 7. g4 Bh7 8. h4`, 0.6)]);
  assert.deepEqual([by(guide, `${NE5} h6 7. g4 Bh7`).drill, by(guide, `${NE5} h6 7. g4 Bh7`).easyUnclear?.length], [false, 1]);
});

test("his deeper line keeps the reply above it, and the end of a deeper line of his is kept with it (B2 b, c)", () => {
  // 6... h6 a session's reply, a clickable line by the measure; below it his line with two moves of ours (deep).
  const rows = [
    row(NE5, [reply('h6', 0.06, 1 / 1270)]),
    row(`${NE5} h6 7. g4`, [reply('Bh7', 0.5, 1 / 6000, { owner: true, ours: ['h4'] })]),
    row(`${NE5} h6 7. g4 Bh7 8. h4`, [reply('Bd6', 0.6, 1 / 10000, { owner: true, ours: ['Qf3'] })]),
  ];
  const moves = [move(`${NE5} h6 7. g4`, 0.4), move(`${NE5} h6 7. g4 Bh7 8. h4`, 0.5), move(`${NE5} h6 7. g4 Bh7 8. h4 Bd6 9. Qf3`, 0.5)];
  const j = judge(rows, moves);
  assert.deepEqual([by(j, `${NE5} h6 7. g4 Bh7`).his, by(j, `${NE5} h6 7. g4 Bh7 8. h4 Bd6`).his], ['deep', 'end']);
  // 6... h6 carries his line: drilled, not "cut with everything below".
  assert.deepEqual([by(j, `${NE5} h6`).drill, by(j, `${NE5} h6`).holds?.[0]], [true, `${NE5} h6 7. g4 Bh7: his own line`]);
  const check = judgeCheck(j, []);
  assert.deepEqual(check.cuts, []);
  assert.deepEqual(check.hisDeep.map((r) => r.path.at(-1)), ['Bh7']);
  // The end of his deeper line: the row and the check say the same, kept.
  assert.deepEqual(check.kept.map((r) => r.path.at(-1)), ['Bd6']);
  assert.ok(judgeRowText(by(j, `${NE5} h6 7. g4 Bh7 8. h4 Bd6`)).includes('THE END OF HIS DEEPER LINE (PLAN.md §5.242)'));
  assert.ok(!judgeRowText(by(j, `${NE5} h6 7. g4 Bh7 8. h4 Bd6`)).includes('HIS SINGLE-MOVE BRANCH'));
  // Control: below a session's reply (not his; drilled by the measure, mid at 1 in 4,000) the single-move branch of his is
  // judged as any other and listed as a cut.
  const session = judge([rows[0]!, row(`${NE5} h6 7. g4`, [reply('Bh7', 0.5, 1 / 4000, { ours: ['h4'] })]), rows[2]!], [moves[0]!, move(`${NE5} h6 7. g4 Bh7 8. h4`, 3.5), moves[2]!]);
  assert.equal(by(session, `${NE5} h6 7. g4 Bh7 8. h4 Bd6`).his, 'single');
  assert.ok(judgeCheck(session, []).cuts.some((r) => r.path.at(-1) === 'Bd6'));
});

test('a reply whose line ends in a note, or that a note of another order leads into, is kept, never a cut (B1)', () => {
  const at = '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3';
  const rows = [row(at, [reply('a6', 0.04, 1 / 3000, { ours: ['Nf3'] }), reply('Nbd7', 0.04, 1 / 3000, { ours: ['Nf3'] }), reply('h6', 0.04, 1 / 3000, { ours: ['Nf3'] })])];
  const moves = [move(`${at} a6 5. Nf3`, 0.3), move(`${at} Nbd7 5. Nf3`, 0.3), move(`${at} h6 5. Nf3`, 0.3)];
  const j = judge(rows, moves, {
    notes: [{ path: sansOf(`${at} a6 5. Nf3`), line: `${at} a6 5. Nf3`, to: '1. Nc3 d5 2. d4 Nf6 3. Bf4 a6 4. e3 Bf5 5. Nf3' }],
    noteTargets: [{ to: sansOf(`${at} Nbd7 5. Nf3`), line: '1. Nc3 d5 2. d4 Nf6 3. Bf4 Nbd7 4. e3 Bf5' }],
  });
  assert.match(by(j, `${at} a6`).kept ?? '', /its line ends in a "transposes to" note/);
  assert.match(by(j, `${at} Nbd7`).kept ?? '', /leads into it: cut, that line would end on the opponent's move/);
  // 4% at its position: the width rule keeps them too.
  assert.deepEqual([by(j, `${at} a6`).width?.kind, by(j, `${at} Nbd7`).width?.kind, by(j, `${at} h6`).width?.kind], ['kept', 'kept', 'clickable']);
  const check = judgeCheck(j, []);
  assert.deepEqual(check.cuts.map((r) => r.path.at(-1)), ['h6'], 'control: a reply with no note is a cut');
  assert.deepEqual(check.kept.map((r) => r.path.at(-1)), ['a6', 'Nbd7']);
  assert.ok(judgeRowText(by(j, `${at} a6`)).includes('KEPT FOR A NOTE (PLAN.md §5.242)'));
  // A note whose own line goes with the cut does not keep it.
  const own = judge(rows, moves, { noteTargets: [{ to: sansOf(`${at} h6 5. Nf3`), line: 'x', notePath: sansOf(`${at} h6 5. Nf3 Nbd7`) }] });
  assert.equal(by(own, `${at} h6`).kept, undefined);
});

const chapterOf = (id: string, moves: string): Chapter => {
  const p = parseChapterFile(`[Event "T: ${id}"]\n[ChapterName "${id}"]\n\n${moves} *\n`, id);
  if (!p.ok) throw new Error(p.reason);
  return p.chapter;
};

test('noteTargets: where the study\'s notes lead into a chapter; check sees a note with moves below it', () => {
  const main = chapterOf('chMain01', '1. d4 d5 2. c4 e6 3. Nc3 (3. Nf3 c6) 3... Nf6 4. Bg5');
  const side = chapterOf('chSide001', '1. d4 Nf6 2. c4 e6 3. Nc3 d5 { transposes to 1. d4 d5 2. c4 e6 3. Nc3 Nf6 }');
  const t = noteTargets([main, side], main);
  assert.deepEqual(t.map((x) => [x.to.join(' '), x.notePath]), [['d4 d5 c4 e6 Nc3 Nf6', undefined]]);
  assert.match(t[0]!.line, /\(chapter chSide001\)$/);
  // A note in the tools' form on a move with moves below it is stale (the bb4 batch's 4... a6 with 5. Qf3 below).
  const stale = chapterOf('chMain01', '1. d4 d5 2. c4 e6 { transposes to 1. d4 e6 2. c4 d5 } 3. Nc3');
  assert.deepEqual(transposeNotes([stale]).below.map((n) => n.line), ['1. d4 d5 2. c4 e6']);
  // Control: words of his that mention a transposition inside a comment are no such note.
  assert.deepEqual(transposeNotes([chapterOf('chMain01', '1. d4 d5 2. c4 e6 { This often transposes to the QGD. } 3. Nc3')]).below, []);
});

test('deepenedIn: a version that made a reply deep against the version before (his depth from his own commits, B2 a)', () => {
  const single = chapterOf('chMain01', '1. d4 d5 2. c4 e6 3. Nc3');
  const deep = chapterOf('chMain01', '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5');
  assert.equal(deepenedIn(deep, single, sansOf('1. d4 d5 2. c4 e6')), true);
  assert.equal(deepenedIn(deep, deep, sansOf('1. d4 d5 2. c4 e6')), false, 'control: deep before already');
  assert.equal(deepenedIn(single, undefined, sansOf('1. d4 d5 2. c4 e6')), false, 'control: single');
});

test('the floor of the likely replies at a line\'s last move, from audit.json (B4)', () => {
  const at = '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 c6 5. Nf3 e6 6. Ne5 Nbd7 7. g4 Bg6 8. h4';
  const likely = (san: string, reach: number): JudgeRow => ({ path: [...sansOf(at), san], line: `${at} ${san}`, share: 0.3, reachAll: reach, common: false, owner: false, single: false, stand: 'not in the chapter', end: true, verdict: 'clickable', drill: false, carries: 0, practical: [] });
  const rows = [likely('h5', 1 / 9000), likely('h6', 1 / 243406)];
  assert.deepEqual(judgeCheck(rows, []).likely.map((r) => r.path.at(-1)), ['h5']);
  assert.deepEqual(judgeCheck(rows, [], undefined, { likelyOneIn: 300000 }).likely.map((r) => r.path.at(-1)), ['h5', 'h6'], 'control: a lower floor');
});

test('lint --stands: the marked proof line of the same reply beside a kept critical line is no finding (B3)', () => {
  const c = chapterOf('chMain01', '1. d4 d5 2. c4 e6 3. Nc3 { (3... c5 4. cxd5 exd5 5. Nf3) (3... c5 4. dxc5? d4) (3... a6 4. e4?) }');
  const at = nodeAtSans(c, sansOf('1. d4 d5 2. c4 e6 3. Nc3'))!;
  const up = nodeAtSans(c, sansOf('1. d4 d5 2. c4 e6'))!;
  const text = at.node.comments[0]!;
  assert.equal(proofLine(text, at.path, at.pos, up.pos, 1, [0]), true);
  assert.equal(proofLine(text, at.path, at.pos, up.pos, 2, [0]), false, 'control: another reply');
  assert.equal(proofLine(text, at.path, at.pos, up.pos, 0, [1]), false, 'control: the line with no mark');
});

test('paths are shown as given or relative, never with the user folder (B5)', () => {
  assert.equal(shownPath('w/judge.json', '/work'), join('w', 'judge.json'));
  assert.equal(shownPath('/work/w/judge.json', '/work'), join('w', 'judge.json'));
  assert.equal(shownPath(join(homedir(), 'audit', 'x.json'), '/elsewhere'), join('~', 'audit', 'x.json'));
  assert.equal(shownPath('/data/anna/w.json', '/elsewhere', '/home/zed', 'anna'), '/data/<user>/w.json');
  assert.equal(pathFrom('/work/w', '/work/w/practical/p.json'), 'practical/p.json');
  assert.equal(pathFrom('/work/w', resolve('/other/p.json')), '../../other/p.json');
});

test('status: an exploration of a line above, the whole chapter\'s among them, covers a subtree (B8)', () => {
  const now = Date.parse('2026-12-01T12:00:00Z');
  const e = (name: string, line: string, days: number) => ({ name, chapter: 'k2kyJU1R', line, start: { name, chapter: 'k2kyJU1R', line, started: new Date(now - days * 86400000).toISOString() } });
  const all = [e('whole', '', 5), e('other', '1. Nc3 d5 2. d4 e6 3. Bf4', 1)];
  assert.equal(exploredLately(all as never, 'k2kyJU1R', '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5', now)?.name, 'whole');
  assert.equal(exploredLately([e('own', '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5', 2), ...all] as never, 'k2kyJU1R', '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5', now)?.name, 'own', 'its own first');
  assert.equal(exploredLately([e('old', '', 9)] as never, 'k2kyJU1R', '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5', now), undefined, 'control: older than 7 days');
  assert.equal(exploredLately([all[1]!] as never, 'k2kyJU1R', '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5', now), undefined, 'control: another subtree');
});

test("a verdict that comes from the walk's move of ours is named, for Practical before the round (B9)", () => {
  const at = '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 c6 5. Nf3 e6 6. Ne5 Bd6 7. g4 Bg6 8. h4 h5 9. Nxg6 fxg6 10. Bxd6 Qxd6 11. Qd3 Kf7 12. g5';
  const rows = [row(at, [reply('Nfd7', 0.56, 1 / 3881, { ours: [] })])];
  const rh3 = move(`${at} Nfd7 13. Rh3`, 4.7);
  const has = (p: readonly string[]) => p.length <= sansOf(at).length + 1;
  const j = judge(rows, [rh3], { walkMoves: [rh3], has });
  assert.equal(by(j, `${at} Nfd7`).walkMove, `${at} Nfd7 13. Rh3`);
  assert.ok(judgeRowText(by(j, `${at} Nfd7`)).includes("OUR MOVE FROM THE WALK (PLAN.md §5.242): its class (mid 4.7) comes from"), judgeRowText(by(j, `${at} Nfd7`)));
  assert.deepEqual(judgeCheck(j, []).walkMoves.map((r) => r.path.at(-1)), ['Nfd7']);
  // Control: the study's own move.
  assert.equal(by(judge(rows, [rh3], { has: () => true }), `${at} Nfd7`).walkMove, undefined);
});

// ---- the commands, over a scratch data repo ----

const script = new URL('../../../scripts/audit/audit.ts', import.meta.url).pathname;
const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const run = (...args: string[]) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env });
const git = (dir: string, ...args: string[]) => spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8', env }).stdout.trim();
const SID = 'Study001';

function repoWith(dir: string): { repo: string; write(moves: string): void; commit(message: string): string } {
  const repo = join(dir, 'data');
  const file = (path: string, text: string) => {
    mkdirSync(join(repo, path, '..'), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  file('repworks.json', '{ "format": 1 }\n');
  file(`studies/${SID}/study.json`, `${JSON.stringify({ format: 1, id: SID, name: 'Test', kind: 'repertoire', chapters: ['chMain01'] })}\n`);
  file(`notes/${SID}/audit.json`, `${JSON.stringify({ v: 1, study: SID, chapters: { chMain01: { depth: 4 } }, subtrees: {}, targets: {}, exceptions: [], flags: [] }, null, 2)}\n`);
  git(dir, 'init', '-q', repo);
  return {
    repo,
    write: (moves) => {
      const p = parseChapterFile(`[Event "Test: Main"]\n[StudyName "Test"]\n[ChapterName "Main"]\n[Orientation "white"]\n\n${moves} *\n`, 'chMain01');
      if (!p.ok) throw new Error(p.reason);
      file(`studies/${SID}/chMain01.pgn`, chapterFileText(p.chapter));
    },
    commit: (message) => {
      git(repo, 'add', '-A');
      git(repo, 'commit', '-q', '-m', message);
      return git(repo, 'rev-parse', '--short', 'HEAD');
    },
  };
}

test('judge: a reply of his he deepened on his device after his file reads deep, a session\'s deepening does not (B2 a)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-topdown-'));
  try {
    const inv = join(dir, 'inv.json');
    const diff = join(dir, 'diff.json');
    const r = (san: string, ours: string[]) => ({ san, share: 0.9, games: 0, reach: 0.36, reachAll: 0.36, ours, below: 0, single: ours.length === 1, common: true, owner: false, comment: '' });
    writeFileSync(inv, JSON.stringify({ rows: [{ chapter: 'chMain01', path: ['d4', 'd5', 'c4'], line: '1. d4 d5 2. c4', games: 0, reach: 0.4, reachAll: 0.4, replies: [r('e6', ['Nc3'])], uncovered: [] }], unknown: [], comments: { rows: [], unknown: [] } }));
    writeFileSync(diff, JSON.stringify({ engine: 'Stockfish 18 Lite', nodes: 1500000, replies: [{ path: sansOf('1. d4 d5 2. c4 e6'), hardest: { path: sansOf('1. d4 d5 2. c4 e6 3. Nc3'), line: '', pFind: 0.9, expLoss: 0.2, cls: 'easy', ours: 50, behind: 0, natural: [] } }], commentReplies: [], beyond: { replies: [], rows: [], unknown: [], answered: [] } }));
    const made = (deepener: string) => {
      const d = repoWith(join(dir, deepener.replace(/\W/g, '')));
      d.write('1. d4 d5 2. c4 e6 3. Nc3');
      d.commit('desktop: 1 study file');
      d.write('1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5');
      d.commit(deepener);
      d.write('1. d4 d5 2. c4 e6 3. Nc3');
      d.commit('session: a batch cut it');
      return run('judge', d.repo, '--study', SID, '--chapter', 'chMain01', '--inventory', inv, '--difficulty', diff);
    };
    const his = made('desktop: 1 study file, again');
    assert.ok(his.stdout.includes('0 from his original file, 1 deepened by his own commits, 0 from no base (--base not given), 0 as the chapter stands; 1 deep (kept)'), his.stdout + his.stderr);
    const session = made('session: deepened by a batch');
    assert.ok(session.stdout.includes('0 from his original file, 0 deepened by his own commits, 0 from no base (--base not given), 1 as the chapter stands; 0 deep (kept)'), session.stdout + session.stderr);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('apply stops where the ops remove the position a note leads to; --drop-notes drops it as before (B1)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-topdown-'));
  try {
    const d = repoWith(dir);
    d.write('1. d4 d5 2. c4 e6 (2... Nf6 3. Nc3 e6 { transposes to 1. d4 d5 2. c4 e6 3. Nc3 Nf6 }) 3. Nc3 (3. Nf3 Nf6 4. Nc3) 3... Nf6 4. Bg5');
    const base = d.commit('session: the study');
    assert.equal(run('lock', d.repo, '--study', SID, '--session', 'session_test', '--for', 'test', '--no-push').status, 0);
    const ops = join(dir, 'ops.json');
    writeFileSync(ops, JSON.stringify({ chapter: 'chMain01', cut: [{ at: '1. d4 d5 2. c4 e6 3. Nc3 Nf6', mode: 'node' }] }));
    const refused = run('apply', d.repo, '--study', SID, '--ops', ops, '--base', base);
    assert.equal(refused.status, 1, refused.stdout + refused.stderr);
    assert.ok(refused.stdout.includes('NOTHING WRITTEN: the ops remove the position 1 "transposes to" note(s) lead to'), refused.stdout);
    assert.ok(refused.stdout.includes('1. d4 d5 2. c4 Nf6 3. Nc3 e6 (Main)') || refused.stdout.includes('2... Nf6 3. Nc3 e6'), refused.stdout);
    assert.equal(git(d.repo, 'status', '--porcelain', 'studies'), '', 'nothing written');
    const dropped = run('apply', d.repo, '--study', SID, '--ops', ops, '--base', base, '--drop-notes');
    assert.equal(dropped.status, 0, dropped.stdout + dropped.stderr);
    assert.ok(dropped.stdout.includes('note dropped at'), dropped.stdout);
    // Control: a cut no note leads to is applied as before. 3. Nf3 beside 3. Nc3 is an alternative (§5.283), so since §5.284
    // apply refuses to take it out unless his word is behind it (--drop-alternatives).
    git(d.repo, 'checkout', '-q', '--', 'studies');
    writeFileSync(ops, JSON.stringify({ chapter: 'chMain01', cut: [{ at: '1. d4 d5 2. c4 e6 3. Nf3', mode: 'node' }] }));
    const branch = run('apply', d.repo, '--study', SID, '--ops', ops, '--base', base);
    assert.equal(branch.status, 1, branch.stdout + branch.stderr);
    assert.ok(branch.stdout.includes('NOTHING WRITTEN: the ops take 1 branch(es) out of a choice') && branch.stdout.includes('Nf3 (an alternative) after 1. d4 d5 2. c4 e6 (Main)'), branch.stdout);
    assert.equal(run('apply', d.repo, '--study', SID, '--ops', ops, '--base', base, '--drop-alternatives').status, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
