// PLAN.md §5.243: the owner's two rules of 2026-12-01 as commands (`audit.ts ends`: a line does not end where White scores
// badly; `audit.ts siblings`: the same move in similar positions), audit.json's `untouched`, and the faults the batches of
// 2026-12-01 found: paths printed whole, `judge` on a line the chapter lacks, a note of another chapter, an extension that
// ends single-move branches, `lint --since` on an appended comment, ORDER by reply, the likely reply beside drilled ones,
// CRLF in audit.json, the stamp of the ways into a line. Lines of his 1.Nc3 repertoire, which may be quoted here. Each with
// a control.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Chess, type Position } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { isNormal } from 'chessops/types';
import { standardUci } from '../../../src/core/chess/uci.ts';
import type { CompactExplorer } from '../../../src/core/explorer/providers.ts';
import { fenKey } from '../../../src/core/explorer/search.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { chapterFileText } from '../../../src/core/pgn/write.ts';
import type { Chapter } from '../../../src/core/study/model.ts';
import { checkComment, type CommentIn, type Deps } from '../../../scripts/audit/clickables.ts';
import { classOf, type MoveRow, type Rated } from '../../../scripts/audit/difficulty.ts';
import type { Ask, FoundLine } from '../../../scripts/audit/engine.ts';
import { ENDS_DEFAULT, endRows, endsSummary, holdsAndFalls, lineEnds, preparedReading, scoreOf, summaryText, type EndStep } from '../../../scripts/audit/ends.ts';
import { reachStamp, type Inventory, type Row } from '../../../scripts/audit/inventory.ts';
import { judgeCheck, judgeRows, WIDTH_DEFAULT, type JudgeIn } from '../../../scripts/audit/judge.ts';
import { blanked, keptPart } from '../../../scripts/audit/lint.ts';
import { noteTargets } from '../../../scripts/audit/notes.ts';
import { scrubPaths } from '../../../scripts/audit/paths.ts';
import { practicalBook } from '../../../scripts/audit/practicalread.ts';
import { rankSiblings, reasonIn, setUpDiff, siblingFindings, twins } from '../../../scripts/audit/siblings.ts';
import { lineOf as studyLine, nodeAtSans, sansOf } from '../../../scripts/audit/study.ts';
import { untouchedAt, untouchedPaths } from '../../../scripts/audit/untouched.ts';

const chapterOf = (moves: string, id = 'chMain01', name = 'Main'): Chapter => {
  const p = parseChapterFile(`[Event "Test: ${name}"]\n[StudyName "Test"]\n[ChapterName "${name}"]\n[Orientation "white"]\n\n${moves} *\n`, id);
  if (!p.ok) throw new Error(p.reason);
  return p.chapter;
};
const posAfter = (line: string): Position => {
  const p = Chess.default();
  for (const s of sansOf(line)) p.play(parseSan(p, s)!);
  return p;
};
const fenAfter = (line: string) => makeFen(posAfter(line).toSetup());
/** Games by the line that reaches a position: its total and its moves with white/draws/black. */
const gamesFrom = (table: Record<string, { w: number; d: number; b: number; moves?: Record<string, [number, number, number]> }>) => {
  const m = new Map(Object.entries(table).map(([line, g]) => [fenKey(fenAfter(line)), { total: g.w + g.d + g.b, white: g.w, draws: g.d, black: g.b, moves: Object.entries(g.moves ?? {}).map(([san, [w, d, b]]) => ({ san, uci: '', white: w, draws: d, black: b, games: w + d + b })) } as unknown as CompactExplorer]));
  return (fen: string) => m.get(fenKey(fen));
};

/* ---- ends ---- */

const CK = '1. Nc3 d5 2. d4 c6 3. Bf4 Nd7 4. e4 dxe4 5. Nxe4';
const NE5 = '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 c6 5. Nf3 Nbd7 6. Ne5';

test('ends: our score at each line end, BAD under the bar on enough games, FEW GAMES under the floor, worst first; the path holds and falls', () => {
  const ch = chapterOf(`1. Nc3 d5 2. d4 c6 (2... Nf6 3. Bf4 Bf5 4. e3 c6 5. Nf3 Nbd7 6. Ne5 Nxe5 7. dxe5 Nd7 8. Bd3) 3. Bf4 Nd7 (3... Bf5 4. f3) 4. e4 dxe4 5. Nxe4`);
  assert.deepEqual(lineEnds(ch, []).map((p) => studyLine(ch, p)), ['1. Nc3 d5 2. d4 c6 3. Bf4 Nd7 4. e4 dxe4 5. Nxe4', '1. Nc3 d5 2. d4 c6 3. Bf4 Bf5 4. f3', `${NE5} Nxe5 7. dxe5 Nd7 8. Bd3`]);
  const games = gamesFrom({
    [CK]: { w: 8000, d: 1970, b: 9231 }, // 46.8%
    '1. Nc3 d5 2. d4 c6 3. Bf4 Bf5 4. f3': { w: 30, d: 0, b: 20 }, // 50 games: few
    [`${NE5} Nxe5 7. dxe5 Nd7 8. Bd3`]: { w: 190, d: 22, b: 210 }, // 47.6%
    [NE5]: { w: 13000, d: 4000, b: 9755, moves: { Nxe5: [4500, 900, 5018] } },
    '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 c6 5. Nf3 Nbd7': { w: 28000, d: 3000, b: 30000 },
    [`${NE5} Nxe5 7. dxe5`]: { w: 2600, d: 470, b: 2914, moves: { Nd7: [1300, 280, 1642] } },
    '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 c6 5. Nf3': { w: 200000, d: 30000, b: 202401, moves: { Nbd7: [33000, 6000, 33266] } },
    '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 c6': { w: 40000, d: 5000, b: 40475 },
  });
  const root = sansOf('1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3');
  const rows = endRows({ chapter: ch, ends: lineEnds(ch, []), games, reach: () => 1 / 1600, rootOf: (p) => (p[3] === 'Nf6' ? root : []), past: () => false, rule: ENDS_DEFAULT });
  assert.deepEqual(rows.map((r) => [r.kind, r.score?.toFixed(1), r.games]), [['BAD', '46.8', 19201], ['BAD', '47.6', 422], ['FEW GAMES', '60.0', 50]]);
  const ne5 = rows[1]!;
  assert.equal(ne5.holds?.line, NE5, 'the deepest move of ours still at 50% or more: where an earlier deviation is looked for');
  assert.equal(ne5.falls?.san, 'Nxe5', "it falls after Black's 6... Nxe5");
  assert.deepEqual(ne5.steps!.map((s) => s.san), ['c6', 'Nf3', 'Nbd7', 'Ne5', 'Nxe5', 'dxe5', 'Nd7', 'Bd3'], 'from the subtree\'s root down');
  // The summary at each bar, his and the three beside it.
  const s = endsSummary(rows, ENDS_DEFAULT);
  assert.deepEqual([s.ends, s.counted, s.bad, s.few, s.at[48], s.at[50], s.at[52], s.at[54]], [3, 2, 2, 1, 2, 2, 2, 2]);
  assert.ok(summaryText(s, ENDS_DEFAULT).startsWith('SUMMARY: 3 line end(s); 2 with 100 games or more; BAD at the bar (under 50%): 2; at 48%: 2, 50%: 2, 52%: 2, 54%: 2; FEW GAMES 1'), summaryText(s, ENDS_DEFAULT));
  // Control: the same games under a bar of 46 flag nothing; his work in progress is listed apart and never BAD.
  assert.deepEqual(endRows({ chapter: ch, ends: lineEnds(ch, []), games, reach: () => 0.001, rootOf: () => [], past: () => false, rule: { ...ENDS_DEFAULT, bad: 46 } }).map((r) => r.kind), ['OK', 'OK', 'FEW GAMES']);
  const untouched = untouchedPaths(ch, ['1. Nc3 d5 2. d4 c6 3. Bf4 Nd7']);
  const apart = endRows({ chapter: ch, ends: lineEnds(ch, []), games, reach: () => 0.001, rootOf: () => [], past: () => false, rule: ENDS_DEFAULT, untouched });
  assert.deepEqual(apart.map((r) => [r.kind, r.untouched ?? '']), [['BAD', ''], ['OK', '1. Nc3 d5 2. d4 c6 3. Bf4 Nd7'], ['FEW GAMES', '']]);
  assert.equal(endsSummary(apart, ENDS_DEFAULT).untouched, 1);
  // A position past the local index's plies says so; one the cache lacks is not known.
  assert.deepEqual(endRows({ chapter: ch, ends: lineEnds(ch, []), games: () => undefined, reach: () => Number.NaN, rootOf: () => [], past: (f) => fenKey(f) === fenKey(fenAfter(CK)), rule: ENDS_DEFAULT }).map((r) => r.kind).sort(), ['NOT KNOWN', 'NOT KNOWN', 'PAST THE INDEX']);
});

test('ends: the prepared score decides the reading, 52 for decent; scores and holds by hand', () => {
  assert.equal(preparedReading(52.0, ENDS_DEFAULT), 'THE PLAYERS');
  assert.equal(preparedReading(51.9, ENDS_DEFAULT), 'THE POSITION');
  assert.equal(preparedReading(undefined, ENDS_DEFAULT), 'NOT RUN');
  assert.equal(scoreOf({ white: 1, draws: 2, black: 1 }, 'white'), 50);
  assert.equal(scoreOf({ white: 3, draws: 0, black: 1 }, 'black'), 25);
  const step = (san: string, ours: boolean, score: number, games = 1000): EndStep => ({ san, line: san, ours, score, games });
  // A decent move of ours on too few games does not hold.
  const h = holdsAndFalls([step('e3', true, 53), step('c6', false, 51), step('Nf3', true, 52, 40), step('Nbd7', false, 49), step('Bd3', true, 47)], ENDS_DEFAULT);
  assert.deepEqual([h.holds?.san, h.falls?.san], ['e3', 'Nbd7']);
});

/* ---- siblings ---- */

const NC6 = '1. Nc3 d5 2. d4 Nc6 3. Bf4 e6 4. e3';
const SIBS = chapterOf(`1. Nc3 d5 2. d4 Nc6 3. Bf4 e6 4. e3 Nf6 (4... Bd7 5. Nf3) (4... Bb4 5. Bd3 { Against ...Bb4 the bishop goes to d3 first, not Nf3: the pin on c3 asks for it. }) (4... a6 5. Bd3 { Nf3 comes next. }) (4... Bd6 5. Qg4) 5. Nf3 Bd6 6. Bd3`);

test("siblings: his example at 4. e3 grouped by our answer; each reply outside the largest group read against it", () => {
  const games = gamesFrom({ [NC6]: { w: 1000, d: 0, b: 0, moves: { Nf6: [300, 0, 0], Bd7: [100, 0, 0], Bb4: [150, 0, 0], a6: [140, 0, 0], Bd6: [310, 0, 0] } }, [`${NC6} Bd6`]: { w: 5, d: 0, b: 5, moves: { Qg4: [3, 0, 1], Nf3: [10, 0, 10] } } });
  const practical = (fen: string, ours: string, other: string) => (fenKey(fen) === fenKey(fenAfter(`${NC6} a6`)) && ours === 'Bd3' && other === 'Nf3' ? { ours: 58.6, other: 58.2, depth: 7, source: 'lichess' } : fenKey(fen) === fenKey(fenAfter(`${NC6} Bb4`)) ? { ours: 60, other: 52, depth: 7, source: 'lichess' } : undefined);
  const f = siblingFindings({ chapter: SIBS, origin: new Map(), prefix: [], chapters: [SIBS], games, reach: () => 1 / 1500, practical });
  const at4 = f.filter((x) => x.line === NC6);
  assert.deepEqual(at4[0]!.groups, [{ move: 'Nf3', replies: ['Nf6', 'Bd7'] }, { move: 'Bd3', replies: ['Bb4', 'a6'] }, { move: 'Qg4', replies: ['Bd6'] }], "the largest group first; on a tie, the one whose replies are played most (Nf6 and Bd7: 40% against Bb4 and a6's 29%)");
  const by = (san: string) => at4.find((x) => x.reply.san === san)!;
  assert.deepEqual([by('Bb4').kind, by('Bb4').reason?.how], ['BETTER BY', 'names Nf3, "first"'], 'Practical 8 points apart, and the comment says why');
  assert.deepEqual([by('a6').kind, by('a6').reason, by('a6').maybe], ['SAME MOVE POSSIBLE', undefined, 'Nf3 comes next.'], 'naming the move is not a reason by itself');
  assert.deepEqual([by('Bd6').kind, by('Bd6').legal, by('Bd6').played?.ours?.score, by('Bd6').played?.other?.games], ['NOT MEASURED', true, 75, 20]);
  // 4... Nf6 5. Nf3 Bd6 6. Bd3: at 5. Nf3 one reply only, nothing to group.
  assert.equal(f.filter((x) => x.line !== NC6).length, 0);
  // The coordinator's order: SAME MOVE POSSIBLE with no reason first, then NOT MEASURED, the rest after.
  assert.deepEqual(rankSiblings(f).map((x) => x.reply.san), ['a6', 'Bd6', 'Bb4']);
});

test('siblings: TRANSPOSES where the group\'s move reaches a position the study has; NOT PLAYABLE where it is illegal', () => {
  // 4... Bd7 5. Bd3 is the position of 3... Bd7 4. e3 e6 5. Bd3: only the order differs.
  const t = chapterOf('1. Nc3 d5 2. d4 Nc6 3. Bf4 e6 (3... Bd7 4. e3 e6 5. Bd3) 4. e3 Nf6 (4... Bd7 5. Nf3) (4... a6 5. Bd3) 5. Bd3');
  const ft = siblingFindings({ chapter: t, origin: new Map(), prefix: [], chapters: [t], games: () => undefined, reach: () => Number.NaN });
  assert.deepEqual(ft.map((x) => [x.reply.san, x.kind, x.transposesTo]), [['Bd7', 'TRANSPOSES', '1. Nc3 d5 2. d4 Nc6 3. Bf4 Bd7 4. e3 e6 5. Bd3']]);
  // Control: without the other order, the same move reaches no position of the study.
  const n = chapterOf('1. Nc3 d5 2. d4 Nc6 3. Bf4 e6 4. e3 Nf6 (4... Bd7 5. Nf3) (4... a6 5. Bd3) 5. Bd3');
  assert.deepEqual(siblingFindings({ chapter: n, origin: new Map(), prefix: [], chapters: [n], games: () => undefined, reach: () => Number.NaN }).map((x) => x.kind), ['NOT MEASURED']);
  // Illegal: dxe5 is no move after 5... Ne4.
  const il = chapterOf('1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 Nc6 5. Nb5 e5 (5... Ne4 6. Bd3) 6. dxe5');
  const fi = siblingFindings({ chapter: il, origin: new Map(), prefix: [], chapters: [il], games: () => undefined, reach: () => Number.NaN });
  assert.deepEqual(fi.map((x) => [x.reply.san, x.kind, x.legal]), [['Ne4', 'NOT PLAYABLE', false]]);
});

test('reasonIn: a sentence naming the other move with a word of cause or contrast, or a contrast alone; lines in parentheses left out', () => {
  assert.equal(reasonIn('Bd3 goes, since Nf3 allows ...Bg4.', 'Nf3').reason?.how, 'names Nf3, "since"');
  assert.equal(reasonIn('Unlike the lines with ...Nf6, the queen comes out.', 'Nf3').reason?.how, '"unlike"');
  assert.deepEqual(reasonIn('Develop: (5... Nf6 6. Nf3 Be7) and castle.', 'Nf3'), {}, 'a move in a clickable line is no reason');
  assert.equal(reasonIn('Do not take on c6.', 'Nf3').maybe, 'Do not take on c6.');
  // Control: another move named.
  assert.equal(reasonIn('Nf6 is met by e5, not by Bd3.', 'Nf3').reason, undefined);
});

test('twins: his pair of 2026-12-01 (11. Qe2 and 11. Qd2) is one; the same pair met with one move, or Black far apart, is none', () => {
  const A = '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 e6 5. Nf3 Bd6 6. Ne5 O-O 7. g4 Bxe5 8. dxe5 Nxg4 9. f3 Nh6 10. h4 Nc6';
  const B = '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 c6 5. Nf3 e6 6. Ne5 Bd6 7. g4 Bxe5 8. dxe5 Nxg4 9. f3 Nh6 10. h4 Nd7';
  assert.deepEqual(setUpDiff(posAfter(A), posAfter(B), 'black'), { pieces: 2, pawns: 1, common: 4, words: 'castled short/not; P c7/c6; N c6/d7' });
  const ch = (bMove: string) => chapterOf(`1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 e6 (4... c6 5. Nf3 e6 6. Ne5 Bd6 7. g4 Bxe5 8. dxe5 Nxg4 9. f3 Nh6 10. h4 Nd7 11. ${bMove}) 5. Nf3 Bd6 6. Ne5 O-O 7. g4 Bxe5 8. dxe5 Nxg4 9. f3 Nh6 10. h4 Nc6 11. Qe2`);
  const old = twins({ chapter: ch('Qd2'), prefix: [], reach: () => 1 / 4000 });
  assert.deepEqual(old.map((t) => [t.a.move, t.b.move, t.differs]), [['Qe2', 'Qd2', 'castled short/not; P c7/c6; N c6/d7']]);
  assert.equal(old[0]!.a.line, `${A} 11. Qe2`);
  // Control: both 11. Qe2, as the study has it now.
  assert.deepEqual(twins({ chapter: ch('Qe2'), prefix: [], reach: () => 1 / 4000 }), []);
  // Control: the early positions, where Black has made two moves, are not twins of each other (more apart than in common).
  assert.equal(setUpDiff(posAfter('1. Nc3 d5 2. d4 Nf6 3. Bf4 e6'), posAfter('1. Nc3 d5 2. d4 Nc6 3. Bf4 Nf6'), 'black'), undefined);
});

test('practicalBook: two moves read from one report entry only, the deepest and newest first', () => {
  const fen = fenAfter(`${NC6} Bd7`);
  const p = (depth: number, at: string, c: [string, number][], source?: string) => ({ fen, key: JSON.stringify({ depth }), at, ...(source ? { source } : {}), candidates: c.map(([san, value]) => ({ san, value })) });
  const book = practicalBook([p(5, '2026-12-01T10:00', [['Nb5', 63], ['Nf3', 57]]), p(7, '2026-12-01T09:00', [['Nb5', 64.5], ['Nf3', 58.2]]), p(7, '2026-12-01T11:00', [['Nf3', 58.0]], 'local:x')]);
  const r = book.read(fen, ['Nb5', 'Nf3'])!;
  assert.deepEqual([r.depth, r.candidates.map((c) => c.value)], [7, [64.5, 58.2]]);
  assert.equal(book.read(fen, ['Nf3'])!.source, 'local:x', 'one move: the newest of the deepest');
  assert.equal(book.read(fen, ['Bd3', 'Nf3']), undefined, 'control: no entry has both');
});

/* ---- the faults ---- */

test('scrubPaths: the working directory dropped, the home folder as ~, a user name in a path replaced, in each form Windows writes', () => {
  const s = (t: string) => scrubPaths(t, '/c/Users/sam/repworks', '/c/Users/sam', 'sam');
  assert.equal(s('Scratch clone of /c/Users/sam/repworks-data at 1234567 in /c/Users/sam/scratch-x: no remote'), 'Scratch clone of ../repworks-data at 1234567 in ../scratch-x: no remote', 'beside the working directory');
  assert.equal(s('Cache: C:\\Users\\sam\\cache\\a (12 answers)'), 'Cache: ..\\cache\\a (12 answers)'.replace('..\\', '../'));
  assert.equal(scrubPaths('Cache: /c/Users/sam/cache/a', '/d/work/repworks', '/c/Users/sam', 'sam'), 'Cache: ~/cache/a', 'under the home folder, elsewhere than the work');
  assert.equal(s('Report: C:/Users/sam/repworks/work/p.json'), 'Report: work/p.json');
  assert.equal(s('node scripts/practical.ts --cache /c/Users/sam/cache/a --out /d/data/sam/x.json'), 'node scripts/practical.ts --cache ../cache/a --out /d/data/<user>/x.json');
  // Control: text with no path, and a word that holds the name, stand as they are.
  assert.equal(s('1. Nc3 d5: Samisch-like, 3 positions'), '1. Nc3 d5: Samisch-like, 3 positions');
  assert.equal(scrubPaths('wrote /home/u/repworks/w/x.json', '/home/u/repworks', '/home/u', 'u'), 'wrote w/x.json');
});

/** A reply row for judgeRows. */
const reply = (san: string, share: number, reachAll: number, ours: string[] = ['Bd3'], single = ours.length === 1) => ({ san, share, games: 100, reach: reachAll, reachAll, ours, below: 1, single, common: false, owner: false, comment: '' });
const row = (line: string, replies: ReturnType<typeof reply>[]): Row => ({ chapter: 'Main', path: sansOf(line), line, games: 1000, reach: 0, reachAll: 0, replies, uncovered: [] }) as Row;
const move = (line: string, expLoss: number): MoveRow => ({ path: sansOf(line), line, pFind: 0.5, expLoss, cls: classOf(expLoss), ours: 50, behind: 0, natural: [] });
const lineText = (p: readonly string[]) => p.map((s, i) => (i % 2 ? s : `${i / 2 + 1}. ${s}`)).join(' ');
const judge = (rows: Row[], moves: MoveRow[], more: Partial<JudgeIn> = {}) => judgeRows({ inv: { rows, unknown: [] } as Inventory, hardest: new Map(), moves, has: () => true, next: () => undefined, lineOf: lineText, width: WIDTH_DEFAULT, ...more });
const by = (rows: ReturnType<typeof judge>, line: string) => rows.find((r) => r.path.join(' ') === sansOf(line).join(' '))!;

test('a note of another chapter keeps the position it leads to going: the most reached reply there is kept (fault 3)', () => {
  const E5 = '1. Nc3 d5 2. d4 c6 3. Bf4 g6 4. e4 Bg7 5. e5';
  const main = chapterOf(`${E5} f6 (5... e6 6. Nf3) (5... Bf5 6. Qd2) 6. Qd2`);
  const g6 = chapterOf('1. Nc3 d5 2. d4 g6 3. e4 c6 4. e5 Bg7 5. Bf4 { transposes to 1. Nc3 d5 2. d4 c6 3. Bf4 g6 4. e4 Bg7 5. e5 (chapter Main) }', 'chG6ab01', 'Jobava: ...g6 setups');
  const targets = noteTargets([main, g6], main);
  assert.deepEqual(targets.map((t) => [t.to.join(' '), t.line]), [[sansOf(E5).join(' '), '1. Nc3 d5 2. d4 g6 3. e4 c6 4. e5 Bg7 5. Bf4 (chapter Jobava: ...g6 setups)']]);
  // Three easy replies the judge would cut, as pass2-small-nine found (20.7%, 1 in 6,440, and two rarer).
  const rows = [row(E5, [reply('f6', 0.207, 1 / 6440, ['Qd2']), reply('e6', 0.12, 1 / 11000, ['Nf3']), reply('Bf5', 0.11, 1 / 16000, ['Qd2'])])];
  const moves = [move(`${E5} f6 6. Qd2`, 1.6), move(`${E5} e6 6. Nf3`, 0.5), move(`${E5} Bf5 6. Qd2`, 0.5)];
  const j = judge(rows, moves, { noteTargets: targets });
  assert.deepEqual(['f6', 'e6', 'Bf5'].map((s) => by(j, `${E5} ${s}`).kept !== undefined), [true, false, false], 'the most reached reply is kept, the others may go');
  const check = judgeCheck(j, []);
  assert.deepEqual([check.kept.map((r) => r.path.at(-1)), check.cuts.map((r) => r.path.at(-1))], [['f6'], ['e6', 'Bf5']]);
  // Control: without the note all three are cuts.
  assert.deepEqual(judgeCheck(judge(rows, moves), []).cuts.map((r) => r.path.at(-1)), ['f6', 'e6', 'Bf5']);
});

test('an extension that ends a single-move branch is kept where the cut would leave three at its position (fault 4)', () => {
  const QG4 = '1. Nc3 d5 2. d4 Nc6 3. Bf4 e6 4. e3 Bd6 5. Qg4';
  const rows = [
    row(QG4, [reply('Qf6', 0.3, 1 / 2000, ['Bxd6'], false), reply('g6', 0.3, 1 / 2000, ['Qf3']), reply('Kf8', 0.2, 1 / 3000, ['Nb5'])]),
    row(`${QG4} Qf6 6. Bxd6`, [reply('cxd6', 1, 1 / 3725, ['Qg3'])]),
  ];
  const moves = [move(`${QG4} Qf6 6. Bxd6 cxd6 7. Qg3`, 0.5), move(`${QG4} g6 6. Qf3`, 0.5), move(`${QG4} Kf8 6. Nb5`, 0.5), move(`${QG4} Qf6 6. Bxd6`, 0.5)];
  const j = judge(rows, moves);
  assert.ok(by(j, `${QG4} Qf6 6. Bxd6 cxd6`).kept?.includes('would have 3 single-move branches'), by(j, `${QG4} Qf6 6. Bxd6 cxd6`).kept);
  const check = judgeCheck(j, []);
  assert.deepEqual([check.cuts.some((r) => r.path.at(-1) === 'cxd6'), check.kept.some((r) => r.path.at(-1) === 'cxd6')], [false, true]);
  // Control: with two single-move branches only after the cut, it may go.
  const two = [row(QG4, [reply('Qf6', 0.3, 1 / 2000, ['Bxd6'], false), reply('g6', 0.3, 1 / 2000, ['Qf3'])]), rows[1]!];
  assert.equal(by(judge(two, moves), `${QG4} Qf6 6. Bxd6 cxd6`).kept, undefined);
});

test('the likely reply beside drilled replies is named as at a line end: one reading whatever stands beside it (fault 7)', () => {
  const NF3 = '1. Nc3 d5 2. d4 Bf5 3. f3 c6 4. e4 dxe4 5. fxe4 Bg6 6. Nf3';
  const beyond = (met: 'drilled' | 'line end' | 'comment') => [{ path: sansOf(`${NF3} e6`), line: `${NF3} e6`, share: 0.58, games: 5000, reachAll: 1 / 4000, met, ours: 'Bd3' }];
  const rows = (met: 'drilled' | 'line end' | 'comment') => judge([row(NF3, met === 'line end' ? [] : [reply('Nd7', 0.13, 1 / 10855, ['e5'])])], [move(`${NF3} e6 7. Bd3`, 0.4), move(`${NF3} Nd7 7. e5`, 0.4)], { beyond: beyond(met) as never, has: (p) => p.length <= sansOf(NF3).length + 2 && p[sansOf(NF3).length] !== 'e6' });
  assert.deepEqual(judgeCheck(rows('drilled'), []).likely.map((r) => r.path.at(-1)), ['e6']);
  assert.deepEqual(judgeCheck(rows('line end'), []).likely.map((r) => r.path.at(-1)), ['e6']);
  // Control: inside a comment line it is that line's to show, not a likely reply in no line.
  assert.deepEqual(judgeCheck(rows('comment'), []).likely, []);
});

test("lint --since reads only what the batch wrote into a comment it appended to (fault 5)", () => {
  const his = 'Develop with 3. Nf3 Nf6 4. Bg5 next.';
  const kept = keptPart(`${his} Castle short after that.`, [his]);
  assert.deepEqual(kept, { from: 0, to: his.length });
  assert.equal(blanked(`${his} X.`, kept).trim(), 'X.');
  assert.equal(keptPart('All new.', [his]), undefined, 'control: nothing of his left');
});

test('ORDER is by reply: a second, easier line of a reply never turns the order over (fault 6)', async () => {
  const at = '1. e4 e5 2. Nf3';
  const play = (line: string) => {
    const pos = Chess.default();
    const trail: string[] = [];
    for (const san of sansOf(line)) {
      trail.push(makeFen(pos.toSetup()));
      pos.play(parseSan(pos, san)!);
    }
    return { pos, trail };
  };
  const commentAt = (text: string): CommentIn => ({ text, after: play(at).pos, before: play('1. e4 e5').pos, side: 'white', trail: play(at).trail, played: 'Nf3', next: ['d6'] });
  const games = new Map([[fenAfter(at), { total: 1000, moves: [{ san: 'Nc6', games: 170 }, { san: 'Nf6', games: 320 }, { san: 'd6', games: 510 }] }]]);
  const engine = new Map<string, [string, number][]>([[fenAfter(at), [['d6', 30], ['Nf6', 35], ['Nc6', 30]]], [fenAfter(`${at} Nc6`), [['Bb5', 30], ['Bc4', 28]]], [fenAfter(`${at} Nc6 3. Bb5 a6`), [['Ba4', 30], ['Bxc6', 25]]], [fenAfter(`${at} Nf6`), [['Nxe5', 40], ['d4', 30]]]]);
  const r = (pFind: number, expLoss: number): Rated => ({ pFind, expLoss, cls: classOf(expLoss), ours: 60, behind: 0, natural: [] });
  const rates = new Map([[`${fenAfter(`${at} Nc6`)}|Bb5`, r(0.4, 1)], [`${fenAfter(`${at} Nc6 3. Bb5 a6`)}|Ba4`, r(0.2, 20)], [`${fenAfter(`${at} Nc6`)}|Bc4`, r(0.6, 0.5)], [`${fenAfter(`${at} Nf6`)}|Nxe5`, r(0.5, 6)]]);
  const deps: Deps = {
    nodes: 1000,
    games: (fen) => Promise.resolve(games.get(fen) as never),
    maia: () => Promise.resolve([]),
    search(a: Ask): Promise<FoundLine[]> {
      const pos = Chess.fromSetup(parseFen(a.fen).unwrap()).unwrap();
      const table = engine.get(a.fen) ?? [];
      const lines = table.map(([san, cp]) => {
        const m = parseSan(pos, san)!;
        if (!isNormal(m)) throw new Error(san);
        return { score: { cp }, pv: [standardUci(pos, m)], depth: 20 };
      });
      const wanted = a.moves ? lines.filter((l) => a.moves!.includes(l.pv[0]!)) : lines;
      return Promise.resolve(wanted.slice(0, a.lines ?? 1));
    },
    rate: (pos, _before, ours) => Promise.resolve(rates.get(`${makeFen(pos.toSetup())}|${ours}`)!),
  };
  const kinds = (c: Awaited<ReturnType<typeof checkComment>>) => c.findings.filter((f) => f.kind === 'ORDER').map((f) => c.lines.find((l) => l.index === f.line)!.sans[0]);
  // 2... Nc6: 17% with a line whose wrong answer costs 20, and a second, easy line; 2... Nf6: 32% at 6. The Nc6 lines first: in order.
  const first = await checkComment(commentAt('(2... Nc6 3. Bb5 a6 4. Ba4) (2... Nc6 3. Bc4) (2... Nf6 3. Nxe5)'), deps);
  assert.deepEqual(kinds(first), [], 'compared line by line, 2... Nf6 (192) stood after the easy 2... Nc6 3. Bc4 (51) and was asked first');
  // Control: 2... Nf6 first, ORDER asks for 2... Nc6, and in that order it asks nothing.
  const turned = await checkComment(commentAt('(2... Nf6 3. Nxe5) (2... Nc6 3. Bb5 a6 4. Ba4) (2... Nc6 3. Bc4)'), deps);
  assert.deepEqual(kinds(turned), ['Nc6']);
  // §5.244: his text first, a session's lines appended after it (recut-nf6-e6): ORDER ranges over the lines after his text
  // only, so the session's 2... Nc6 lines are not asked to stand before his 2... Nf6.
  const hisText = '(2... Nf6 3. Nxe5)';
  const appended = `${hisText} (2... Nc6 3. Bb5 a6 4. Ba4) (2... Nc6 3. Bc4)`;
  assert.deepEqual(kinds(await checkComment({ ...commentAt(appended), kept: { from: 0, to: hisText.length } }, deps)), []);
  // Control: the session's own lines among themselves are still held to the order (2... Nc6's easy line first, then a 2... Nf6 of its own).
  const own = `${hisText} (2... Nf6 3. Nxe5) (2... Nc6 3. Bb5 a6 4. Ba4)`;
  assert.deepEqual(kinds(await checkComment({ ...commentAt(own), kept: { from: 0, to: hisText.length } }, deps)), ['Nc6']);
});

test('reachStamp changes when a move order into the line is added elsewhere; untouchedAt finds his work in progress', () => {
  const line = '1. Nc3 d5 2. d4 e6 3. Bf4 Bb4 4. e3 Bxc3+ 5. bxc3 Nf6 6. Bd3 O-O';
  const one = chapterOf(`${line} 7. Nf3`);
  const two = chapterOf(`1. Nc3 d5 2. d4 e6 (2... Nf6 3. Bf4 e6 4. e3 Bb4 5. Bd3 Bxc3+ 6. bxc3 O-O { transposes to ${line} }) 3. Bf4 Bb4 4. e3 Bxc3+ 5. bxc3 Nf6 6. Bd3 O-O 7. Nf3`);
  const p = (c: Chapter) => nodeAtSans(c, sansOf('1. Nc3 d5 2. d4 e6 3. Bf4 Bb4'))!.path;
  assert.notEqual(reachStamp([one], one, p(one)), reachStamp([two], two, p(two)));
  // Control: a move elsewhere, on no way into the line.
  const three = chapterOf(`1. Nc3 d5 2. d4 e6 (2... c6 3. Bf4) 3. Bf4 Bb4 4. e3 Bxc3+ 5. bxc3 Nf6 6. Bd3 O-O 7. Nf3`);
  assert.equal(reachStamp([one], one, p(one)), reachStamp([three], three, p(three)));
  const u = untouchedPaths(one, [line, '1. e4 e5']);
  assert.deepEqual(u.map((x) => x.line), [line], 'a line the chapter lacks is left out');
  assert.equal(untouchedAt(u, sansOf(`${line} 7. Nf3`)), line);
  assert.equal(untouchedAt(u, sansOf('1. Nc3 d5 2. d4 e6 3. Bf4 Bb4 4. e3 Bxc3+ 5. bxc3 Nf6 6. Bd3')), undefined, 'control: above it');
});

/* ---- the commands, over a scratch data repo ---- */

const SIBS_TEXT = '1. Nc3 d5 2. d4 Nc6 3. Bf4 e6 4. e3 Nf6 (4... Bd7 5. Nf3) (4... Bb4 5. Bd3) (4... a6 5. Bd3) (4... Bd6 5. Qg4) 5. Nf3';

const script = new URL('../../../scripts/audit/audit.ts', import.meta.url).pathname;
const env: NodeJS.ProcessEnv = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
delete env['REPWORKS_EXPLORER'];
const run = (...args: string[]) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env });
const git = (dir: string, ...args: string[]) => spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8', env }).stdout.trim();
const SID = 'Study001';

function repoWith(dir: string, auditJson?: string): { repo: string; write(moves: string): void; commit(message: string): string } {
  const repo = join(dir, 'data');
  const file = (path: string, text: string) => {
    mkdirSync(join(repo, path, '..'), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  file('repworks.json', '{ "format": 1 }\n');
  file(`studies/${SID}/study.json`, `${JSON.stringify({ format: 1, id: SID, name: 'Test', kind: 'repertoire', chapters: ['chMain01'] })}\n`);
  file(`notes/${SID}/audit.json`, auditJson ?? `${JSON.stringify({ v: 1, study: SID, chapters: { chMain01: { depth: 4 } }, subtrees: {}, targets: {}, exceptions: [], flags: [] }, null, 2)}\n`);
  git(dir, 'init', '-q', repo);
  return {
    repo,
    write: (moves) => file(`studies/${SID}/chMain01.pgn`, chapterFileText(chapterOf(moves))),
    commit: (message) => {
      git(repo, 'add', '-A');
      git(repo, 'commit', '-q', '-m', message);
      return git(repo, 'rev-parse', '--short', 'HEAD');
    },
  };
}

test('judge on a line the chapter lacks says so in one sentence, exit 2, no stack (fault 2)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-sib-'));
  try {
    const d = repoWith(dir);
    d.write('1. d4 d5 2. c4 e6 3. Nc3');
    d.commit('session: the study');
    const inv = join(dir, 'inv.json');
    const diff = join(dir, 'diff.json');
    writeFileSync(inv, JSON.stringify({ rows: [], unknown: [], prefix: ['d4', 'd5', 'c4', 'c6'] }));
    writeFileSync(diff, JSON.stringify({ engine: 'x', nodes: 1500000, prefix: ['d4', 'd5', 'c4', 'c6'], replies: [] }));
    const r = run('judge', d.repo, '--study', SID, '--chapter', 'chMain01', '--inventory', inv, '--difficulty', diff);
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.ok(r.stderr.includes('no such line in Main: 1. d4 d5 2. c4 c6 (the difficulty file was made on it)'), r.stderr);
    assert.ok(!/\n\s+at /.test(r.stderr), 'no stack');
    // Control: a line it has.
    writeFileSync(diff, JSON.stringify({ engine: 'x', nodes: 1500000, prefix: ['d4', 'd5', 'c4'], replies: [] }));
    writeFileSync(inv, JSON.stringify({ rows: [], unknown: [], prefix: ['d4', 'd5', 'c4'] }));
    assert.ok(!run('judge', d.repo, '--study', SID, '--chapter', 'chMain01', '--inventory', inv, '--difficulty', diff).stderr.includes('no such line'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("check names audit.json's CRLF line ends and lf writes them as LF, nothing else changed (fault 8)", () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-sib-'));
  try {
    const json = `${JSON.stringify({ v: 1, study: SID, chapters: { chMain01: { depth: 4 } }, subtrees: {}, targets: {}, exceptions: [], flags: [] }, null, 2)}\n`;
    const d = repoWith(dir, json.replace(/\n/g, '\r\n'));
    d.write('1. d4 d5 2. c4 e6 3. Nc3');
    d.commit('session: the study');
    const checked = run('check', d.repo, '--study', SID);
    assert.ok(/MISS\s+audit\.json's line ends: notes\/Study001\/audit\.json has CRLF line ends/.test(checked.stdout), checked.stdout);
    const lf = run('lf', d.repo, '--study', SID);
    assert.equal(lf.status, 0, lf.stderr);
    assert.equal(readFileSync(join(d.repo, `notes/${SID}/audit.json`), 'utf8'), json);
    // Control: LF already, nothing written.
    assert.ok(run('lf', d.repo, '--study', SID).stdout.includes('LF already; nothing written'));
    assert.ok(/ok\s+audit\.json's line ends: LF/.test(run('check', d.repo, '--study', SID).stdout));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('lint --since: his old sentence in a comment the batch appended to is not read; what the batch wrote is (fault 5)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-sib-'));
  try {
    const d = repoWith(dir);
    d.write('1. d4 d5 2. c4 e6 3. Nc3 { Develop with 3... Nf6 4. Bg5 next. } 3... Nf6');
    const base = d.commit('desktop: 1 study file');
    d.write('1. d4 d5 2. c4 e6 3. Nc3 { Develop with 3... Nf6 4. Bg5 next. Castle short after that. } 3... Nf6');
    d.commit('session: appended');
    const clean = run('lint', d.repo, '--study', SID, '--since', base);
    assert.equal(clean.status, 0, clean.stdout + clean.stderr);
    assert.ok(clean.stdout.includes('keeps the text it had'), clean.stdout);
    // Control: the same moves outside parentheses written by the batch are a finding.
    d.write('1. d4 d5 2. c4 e6 3. Nc3 { Develop with 3... Nf6 4. Bg5 next. Then 4... Be7 5. e3 O-O. } 3... Nf6');
    d.commit('session: appended moves');
    const found = run('lint', d.repo, '--study', SID, '--since', base);
    assert.equal(found.status, 1, found.stdout);
    assert.ok(found.stdout.includes('moves outside parentheses: 4... Be7 5. e3 O-O'), found.stdout);
    assert.ok(!found.stdout.includes('3... Nf6 4. Bg5'), 'his sentence is not read');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('ends and siblings run over a chapter with nothing asked: ends says NOT KNOWN for a cache that lacks the games; siblings groups the replies', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-sib-'));
  try {
    const d = repoWith(dir);
    d.write(SIBS_TEXT);
    d.commit('session: the study');
    const cache = join(dir, 'cache');
    mkdirSync(cache);
    const ends = run('ends', d.repo, '--study', SID, '--chapter', 'chMain01', '--cache', cache, '--offline', '--explorer', 'lichess', '--out', join(dir, 'ends.json'));
    assert.equal(ends.status, 0, ends.stderr);
    assert.ok(ends.stdout.includes('SUMMARY: 5 line end(s); 0 with 100 games or more; BAD at the bar (under 50%): 0'), ends.stdout);
    assert.equal((JSON.parse(readFileSync(join(dir, 'ends.json'), 'utf8')) as { rows: { kind: string }[] }).rows.filter((r) => r.kind === 'NOT KNOWN').length, 5);
    const sib = run('siblings', d.repo, '--study', SID, '--chapter', 'chMain01', '--no-batches', '--out', join(dir, 'sib.json'));
    assert.equal(sib.status, 0, sib.stderr);
    assert.ok(sib.stdout.includes('at 1. Nc3 d5 2. d4 Nc6 3. Bf4 e6 4. e3: Nf3 (Nf6, Bd7); Bd3 (Bb4, a6); Qg4 (Bd6)'), sib.stdout);
    assert.ok(sib.stdout.includes('COUNTS: 1 position(s) where siblings are met with different moves, 3 reply(ies) outside the largest group'), sib.stdout);
    // His work in progress, listed apart.
    const json = `${JSON.stringify({ v: 1, study: SID, chapters: { chMain01: { depth: 4 } }, subtrees: {}, targets: {}, exceptions: [], flags: [], untouched: ['1. Nc3 d5 2. d4 Nc6 3. Bf4 e6 4. e3 Bd6'] }, null, 2)}\n`;
    writeFileSync(join(d.repo, `notes/${SID}/audit.json`), json);
    const apart = run('siblings', d.repo, '--study', SID, '--chapter', 'chMain01', '--no-batches');
    assert.ok(apart.stdout.includes('Apart, in his work in progress: 1 sibling(s)'), apart.stdout);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
