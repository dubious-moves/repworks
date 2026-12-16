// PLAN.md §5.284: the audit reads a second move of ours as an alternative (§5.283), never as a fault (check's count, moves'
// TWO, apply's guard, siblings), and the scan `audit.ts alternatives` for positions where an alternative would fit: the
// equal test, the same-plan test on his example (8. Nf3 Nbd7 9. h4 beside 8. h4 Nbd7 9. Nf3) and on a move of another plan,
// ONLY AGAINST ONE ORDER on the rule-14 position (7. g4 allows 7... Qd6), his training misses, the notes for a review list.
// Lines of his 1.Nc3 repertoire, which may be quoted here. Fakes for every engine, explorer and Practical.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess, type Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { fenKey } from '../../../src/core/explorer/search.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import type { Chapter } from '../../../src/core/study/model.ts';
import { altScanNotes, altScanText, planKey, scanAlternatives, type AltPorts } from '../../../scripts/audit/altscan.ts';
import { rankSiblings, siblingFindings } from '../../../scripts/audit/siblings.ts';
import { parseAuditState } from '../../../scripts/audit/state.ts';
import { sansOf } from '../../../scripts/audit/study.ts';
import { lostBranches, studyChoices, twoMovesNotChoice } from '../../../scripts/audit/studychoices.ts';

const chapterOf = (moves: string, id = 'chMain01', name = 'Main', side = 'white'): Chapter => {
  const p = parseChapterFile(`[Event "Test: ${name}"]\n[StudyName "Test"]\n[ChapterName "${name}"]\n[Orientation "${side}"]\n\n${moves} *\n`, id);
  if (!p.ok) throw new Error(p.reason);
  return p.chapter;
};
const posAfter = (line: string): Position => {
  const p = Chess.default();
  for (const s of sansOf(line)) p.play(parseSan(p, s)!);
  return p;
};
const keyOf = (pos: Position) => fenKey(makeFen(pos.toSetup()));
const keyAfter = (line: string) => keyOf(posAfter(line));

/* ---- the choices as the audit reads them ---- */

test('check: a choice is listed as alternatives, never counted; two moves by two chapters or two orders still count', () => {
  const h6 = '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 Bxf4 6. Qxf4 c6 7. g4 h6';
  const main = chapterOf(`${h6} 8. Nf3 (8. h4 Nbd7 9. Nf3) Nbd7 9. h4`);
  const choices = studyChoices([main]);
  assert.deepEqual(choices.map((c) => [c.line, c.main, c.alternatives]), [[h6, 'Nf3', ['h4']]]);
  const two = twoMovesNotChoice([main]);
  assert.equal(two.two.length, 0, 'the choice is no fault');
  // Two chapters, each its own move at one position (D3): not a choice in the app's sense, counted.
  const other = chapterOf(`${h6} 8. Bd3`, 'chOther1', 'Other');
  const d3 = twoMovesNotChoice([chapterOf(`${h6} 8. Nf3 Nbd7 9. h4`), other]);
  assert.deepEqual(d3.two.map((t) => t.moves), [['Nf3', 'Bd3']]);
  assert.equal(d3.keys.size, 1);
  // A choice met again by another chapter playing one of its branches: the same choice, not counted.
  const again = twoMovesNotChoice([main, chapterOf(`${h6} 8. h4 Nbd7 9. Nf3`, 'chOther2', 'Again')]);
  assert.equal(again.two.length, 0);
  // But a third move elsewhere that no choice holds is counted.
  const third = twoMovesNotChoice([main, other]);
  assert.deepEqual(third.two.map((t) => t.moves.sort()), [['Bd3', 'Nf3', 'h4']]);
  // Black's own two moves at one node are no choice of ours (the opponent's branches).
  assert.deepEqual(studyChoices([chapterOf('1. Nc3 d5 (1... e5 2. Nf3) 2. d4')]), []);
  // A Black chapter: two moves of Black's at a node are its choice.
  assert.deepEqual(studyChoices([chapterOf('1. e4 c5 (1... e5 2. Nf3) 2. Nf3', 'chBlack1', 'B', 'black')]).map((c) => [c.main, c.alternatives]), [['c5', ['e5']]]);
});

test('apply guard: a branch of a choice taken out while its position stays is lost; a line cut whole above it is not', () => {
  const was = [chapterOf('1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 c5 (4... Bd6 5. Bg3 (5. Qf3 O-O) O-O) 5. Nf3')];
  assert.deepEqual(lostBranches(was, [chapterOf('1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 c5 (4... Bd6 5. Bg3 O-O) 5. Nf3')]).map((b) => [b.move, b.main]), [['Qf3', false]]);
  assert.deepEqual(lostBranches(was, [chapterOf('1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 c5 (4... Bd6 5. Qf3 O-O) 5. Nf3')]).map((b) => [b.move, b.main]), [['Bg3', true]], 'the main move taken out, the alternative left alone, is a lost branch too');
  assert.deepEqual(lostBranches(was, [chapterOf('1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 c5 5. Nf3')]), [], 'the reply 4... Bd6 cut whole: its choice went with it');
  assert.deepEqual(lostBranches(was, was), []);
});

test('siblings: a reply met with a choice whose alternative is the pattern move plays it; no finding', () => {
  // 4... Nf6, 4... a6 met with 5. Nf3; 4... Bd7 with 5. Bd3 (main) or 5. Nf3 (alternative): it plays the pattern move too.
  const ch = chapterOf('1. Nc3 d5 2. d4 Nc6 3. Bf4 e6 4. e3 Nf6 (4... a6 5. Nf3) (4... Bd7 5. Bd3 (5. Nf3)) 5. Nf3');
  const f = siblingFindings({ chapter: ch, origin: new Map(), prefix: [], chapters: [ch], games: () => undefined, reach: () => Number.NaN });
  assert.deepEqual(f, []);
  // Control: without the alternative, 5. Bd3 against 4... Bd7 is a sibling to read.
  const c = chapterOf('1. Nc3 d5 2. d4 Nc6 3. Bf4 e6 4. e3 Nf6 (4... a6 5. Nf3) (4... Bd7 5. Bd3) 5. Nf3');
  const g = siblingFindings({ chapter: c, origin: new Map(), prefix: [], chapters: [c], games: () => undefined, reach: () => Number.NaN });
  assert.deepEqual(rankSiblings(g).map((x) => [x.reply.san, x.move]), [['Bd7', 'Nf3']]);
});

/* ---- the scan ---- */

const H6 = '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 Bxf4 6. Qxf4 c6 7. g4 h6';
const A6 = '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 Bxf4 6. Qxf4 a6';

interface Fakes {
  /** Stockfish by the line reaching a position: its lines, best first, cp for the side to move. */
  sf: Record<string, [string, number][]>;
  practical?: Record<string, Record<string, number>>;
  chessdb?: Record<string, string>;
  replies?: Record<string, [string, number][]>;
  missed?: Record<string, [string, number][]>;
}

function portsOf(f: Fakes): AltPorts & { asked: { practical: number; sf: number } } {
  const byKey = <T>(t: Record<string, T> = {}) => new Map(Object.entries(t).map(([line, v]) => [keyAfter(line), v]));
  const sf = byKey(f.sf);
  const practical = byKey(f.practical);
  const chessdb = byKey(f.chessdb);
  const replies = byKey(f.replies);
  const missed = byKey(f.missed);
  const asked = { practical: 0, sf: 0 };
  return {
    asked,
    async sf(pos, o = {}) {
      asked.sf++;
      const lines = sf.get(keyOf(pos)) ?? [];
      const picked = o.moves ? lines.filter(([san]) => o.moves!.includes(san)) : lines.slice(0, o.lines ?? 1);
      return picked.map(([san, cp]) => ({ san, cp }));
    },
    async practical(asks) {
      asked.practical++;
      return new Map(asks.map((a) => [fenKey(a.fen), new Map(a.candidates.map((c) => [c, practical.get(fenKey(a.fen))?.[c]]))]));
    },
    async chessdbBest(pos) {
      return chessdb.get(keyOf(pos));
    },
    async replies(pos) {
      return replies.get(keyOf(pos))?.map(([san, share]) => ({ san, share, games: Math.round(share * 1000) }));
    },
    reach: () => 0.004,
    missed: (pos) => (missed.get(keyOf(pos)) ?? []).map(([san, n]) => ({ san, n })),
    fenKey,
  };
}

const EXAMPLE = chapterOf(`${H6} 8. Nf3 Nbd7 9. h4 b6 10. Bd3`);
const exampleFakes = (extra: Partial<Fakes> = {}): Fakes => ({
  sf: {
    [H6]: [['Nf3', 116], ['h4', 117], ['Bd3', 90]],
    [`${H6} 8. h4`]: [['Nbd7', -117]],
    [`${H6} 8. Nf3`]: [['Nbd7', -116]],
    [`${H6} 8. h4 Nbd7`]: [['Nf3', 117]],
    [`${H6} 8. Nf3 Nbd7`]: [['h4', 116]],
    [`${H6} 8. h4 Qa5`]: [['Nf3', 100]],
    [`${H6} 8. Nf3 Qa5`]: [['h4', 110]],
    ...extra.sf,
  },
  practical: { [H6]: { Nf3: 69.3, h4: 69.1, Bd3: 66 }, ...extra.practical },
  chessdb: { [`${H6} 8. h4 Nbd7`]: 'Nf3', ...extra.chessdb },
  replies: { [`${H6} 8. h4`]: [['Nbd7', 0.45], ['Qa5', 0.12], ['b6', 0.01]], ...extra.replies },
  ...(extra.missed ? { missed: extra.missed } : {}),
});

test('planKey: piece and destination square, a pawn move as its file and rank, castling as itself', () => {
  const p = posAfter(H6);
  assert.deepEqual([planKey(p, 'Nf3'), planKey(p, 'h4'), planKey(p, 'Bd3'), planKey(posAfter('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5'), 'O-O')], ['Nf3', 'Ph4', 'Bd3', 'O-O']);
});

test('alternatives: his example is SAME PLAN (the branches transpose), every likely reply holds: PROPOSE with the line as it would be added', async () => {
  const ports = portsOf(exampleFakes());
  const scan = await scanAlternatives(EXAMPLE, [], ports);
  assert.deepEqual([scan.early, scan.looked], [6, 4], '1. Nc3 to 6. Qxf4 are before move 7; 7. g4 to 10. Bd3 are looked at');
  const c = scan.candidates.find((x) => x.alt === 'h4')!;
  assert.equal(c.verdict, 'PROPOSE', c.why);
  assert.deepEqual([c.mainLabel, c.altLabel, c.sf, c.practical], ['8. Nf3', '8. h4', { main: 1.16, alt: 1.17 }, { main: 69.3, alt: 69.1 }]);
  assert.equal(c.plan!.same, true);
  assert.deepEqual(c.plan!.main.map((m) => m.key), ['Nf3', 'Ph4', 'Bd3']);
  assert.deepEqual(c.plan!.alt.map((m) => [m.san, m.from]), [['h4', 'candidate'], ['Nf3', 'chessdb'], ['Bd3', 'chapter']], 'our second move ChessDB’s, the third the chapter’s once it has transposed');
  assert.deepEqual(c.plan!.altPlies.filter((_, i) => i % 2 === 1).map((m) => [m.san, m.from]), [['Nbd7', 'reply'], ['b6', 'chapter']]);
  assert.equal(c.plan!.transposes?.line, `${H6} 8. Nf3 Nbd7 9. h4`);
  assert.deepEqual(c.proposed, { sans: ['h4', 'Nbd7', 'Nf3'], line: `${H6} 8. h4 Nbd7 9. Nf3`, transposesTo: `${H6} 8. Nf3 Nbd7 9. h4` });
  assert.deepEqual(c.replies!.map((r) => [r.san, r.from, r.cost, r.only]), [['Nbd7', 'explorer', -1, false], ['Qa5', 'explorer', 10, false]], 'b6 under 10% and under 1 in 5,000 (0.4% × 1%) is not likely');
  // Bd3 is 0.26 behind: no candidate at all.
  assert.equal(scan.candidates.some((x) => x.alt === 'Bd3'), false);
  assert.equal(ports.asked.practical, 1, 'one Practical run for every position');
  const notes = altScanNotes(scan);
  assert.equal(notes.length, 1);
  assert.equal(notes[0]!.moves, `${H6} 8. Nf3`);
  assert.equal(notes[0]!.priority, 'medium');
  assert.match(notes[0]!.text, /^Alternative proposed \(PLAN\.md §5\.283\): 1\. Nc3 .* 8\. h4 Nbd7 9\. Nf3 \(transposes to .* 8\. Nf3 Nbd7 9\. h4\), beside 8\. Nf3\./);
  const text = altScanText(scan, EXAMPLE, 'Main', (p) => posAfter(p.join(' ')));
  assert.match(text, /PROPOSE {2}8\. h4 beside 8\. Nf3 at 1\. Nc3/);
  assert.match(text, /alt: {2}8\. h4 Nbd7 9\. Nf3° b6 10\. Bd3/);
  assert.match(text, /add: 1\. Nc3 .* 8\. h4 Nbd7 9\. Nf3 \(transposes to/);
});

test('alternatives: a move as good but of another plan is NO: OTHER PLAN, both sequences shown', async () => {
  const fakes = exampleFakes({
    sf: { [H6]: [['Nf3', 116], ['Bd3', 110], ['h4', 60]] },
    practical: { [H6]: { Nf3: 69.3, Bd3: 68.4 } },
    chessdb: { [`${H6} 8. Bd3 Nbd7`]: 'Nge2', [`${H6} 8. Bd3 Nbd7 9. Nge2 b6`]: 'Rg1' },
  });
  const scan = await scanAlternatives(EXAMPLE, [], portsOf(fakes));
  const c = scan.candidates.find((x) => x.alt === 'Bd3')!;
  assert.equal(c.verdict, 'NO: OTHER PLAN', c.why);
  assert.deepEqual(c.plan!.alt.map((m) => m.key), ['Bd3', 'Ne2', 'Rg1']);
  assert.deepEqual(c.plan!.shared, ['Bd3'], 'one of three shared');
  assert.equal(c.plan!.transposes, undefined);
  assert.equal(c.replies, undefined, 'no reply asked once the plan differs');
  assert.deepEqual(altScanNotes(scan), []);
});

test('alternatives: not equal by Stockfish (his miss weighed all the same) or by Practical is NO: NOT EQUAL; HIS MISS first', async () => {
  // Practical 3 apart.
  const p = await scanAlternatives(EXAMPLE, [], portsOf(exampleFakes({ practical: { [H6]: { Nf3: 69.3, h4: 66.0 } } })));
  assert.equal(p.candidates[0]!.verdict, 'NO: NOT EQUAL');
  assert.match(p.candidates[0]!.why, /Practical 69\.3 for 8\. Nf3, 66\.0 for 8\. h4: 3\.3 apart, over 2/);
  // His miss: Bd3, 0.26 behind by Stockfish, weighed as a candidate because he played it in training, marked and first.
  const m = await scanAlternatives(EXAMPLE, [], portsOf(exampleFakes({ missed: { [H6]: [['Bd3', 3]] } })));
  assert.deepEqual(m.candidates.map((x) => [x.alt, x.verdict, x.hisMiss]), [['Bd3', 'NO: NOT EQUAL', 3], ['h4', 'PROPOSE', undefined]]);
  // His miss that is equal: PROPOSE, high, listed first.
  const h = await scanAlternatives(EXAMPLE, [], portsOf(exampleFakes({ missed: { [H6]: [['h4', 2]] } })));
  assert.deepEqual(h.candidates.map((x) => [x.alt, x.verdict, x.hisMiss]), [['h4', 'PROPOSE', 2]]);
  assert.equal(altScanNotes(h)[0]!.priority, 'high');
  assert.match(altScanNotes(h)[0]!.text, /You played 8\. h4 here in training 2 time\(s\)\./);
  assert.match(altScanText(h, EXAMPLE, 'Main', (x) => posAfter(x.join(' '))), /HIS MISS · PROPOSE {2}8\. h4/);
});

test('alternatives: the rule-14 position: 7. g4 allows 7... Qd6 and a forced queen trade, 7. Nf3 does not: NO: ONLY AGAINST ONE ORDER', async () => {
  const ch = chapterOf(`${A6} 7. Nf3 O-O 8. g4 b5 9. g5`);
  const fakes: Fakes = {
    sf: {
      [A6]: [['Nf3', 46], ['g4', 46], ['h4', 44]],
      [`${A6} 7. g4`]: [['Qd6', -40]],
      [`${A6} 7. Nf3`]: [['O-O', -46]],
      [`${A6} 7. g4 Qd6`]: [['Qxd6', 12]],
      [`${A6} 7. Nf3 Qd6`]: [['Qh4', 55]],
      [`${A6} 7. g4 O-O`]: [['Nf3', 46]],
      [`${A6} 7. Nf3 O-O`]: [['g4', 46]],
    },
    practical: { [A6]: { Nf3: 62.4, g4: 61.8, h4: 60 } },
    chessdb: { [`${A6} 7. g4 O-O`]: 'Nf3' },
    replies: { [`${A6} 7. g4`]: [['Qd6', 0.47], ['O-O', 0.2]] },
  };
  const scan = await scanAlternatives(ch, [], portsOf(fakes));
  const g4 = scan.candidates.find((x) => x.alt === 'g4')!;
  assert.equal(g4.plan!.same, true, 'the same plan: 7. g4 O-O 8. Nf3 transposes');
  assert.equal(g4.verdict, 'NO: ONLY AGAINST ONE ORDER', g4.why);
  const qd6 = g4.replies!.find((r) => r.san === 'Qd6')!;
  assert.deepEqual([qd6.answer, qd6.value, qd6.against, qd6.cost, qd6.only], ['Qxd6', 12, { value: 55, how: 'same reply', answer: 'Qh4' }, 43, true]);
  assert.equal(g4.replies!.find((r) => r.san === 'O-O')!.only, false);
  assert.match(g4.why, /Qd6 costs us 0\.43 more after 7\. g4 than the same reply after 7\. Nf3/);
  assert.equal(scan.candidates.find((x) => x.alt === 'h4')!.verdict, 'NO: NOT EQUAL', 'h4: Practical 2.4 behind');
  // Control: the same with ...Qd6 holding after g4 too: PROPOSE.
  const held = await scanAlternatives(ch, [], portsOf({ ...fakes, sf: { ...fakes.sf, [`${A6} 7. g4 Qd6`]: [['Qxd6', 40]] } }));
  assert.equal(held.candidates.find((x) => x.alt === 'g4')!.verdict, 'PROPOSE');
});

test('alternatives: from move N, the bar on reach, a line asked about; a reply Stockfish alone names is weighed', async () => {
  const ports = portsOf(exampleFakes());
  const later = await scanAlternatives(EXAMPLE, [], ports, { fromMove: 9 });
  assert.equal(later.candidates.length, 0, 'move 8 is before move 9');
  const rare = await scanAlternatives(EXAMPLE, [], { ...ports, reach: () => 1 / 6000 });
  assert.deepEqual([rare.rare, rare.candidates.length], [4, 0], 'under 1 in 5,000');
  const below = await scanAlternatives(EXAMPLE, sansOf(`${H6} 8. Nf3 Nbd7`), ports);
  assert.equal(below.candidates.length, 0, '8. Nf3 is above the line asked about');
  // Stockfish's own reply after the alternative, not in the explorer's: weighed and named.
  const own = await scanAlternatives(EXAMPLE, [], portsOf(exampleFakes({ sf: { [`${H6} 8. h4`]: [['Qb6', -110]], [`${H6} 8. h4 Qb6`]: [['Nf3', 80]], [`${H6} 8. Nf3 Qb6`]: [['b3', 120]] } })));
  const c = own.candidates.find((x) => x.alt === 'h4')!;
  assert.deepEqual(c.replies!.map((r) => [r.san, r.from, r.only]), [['Nbd7', 'explorer', false], ['Qa5', 'explorer', false], ['Qb6', 'stockfish', true]]);
  assert.equal(c.verdict, 'NO: ONLY AGAINST ONE ORDER');
});

test("audit.json's alternatives: read when well formed, refused otherwise", () => {
  const good = { v: 1, study: 'Study001', chapters: {}, subtrees: {}, targets: {}, exceptions: [], flags: [], alternatives: { fromMove: 9, practicalGap: 1.5, sfGap: 0.2 } };
  const read = parseAuditState(JSON.stringify(good));
  assert.equal(read.ok, true);
  assert.deepEqual(read.ok && read.state.alternatives, { fromMove: 9, practicalGap: 1.5, sfGap: 0.2 });
  const bad = parseAuditState(JSON.stringify({ ...good, alternatives: { fromMove: 0, sfGap: -1 } }));
  assert.equal(bad.ok, false);
  assert.ok(!bad.ok && bad.errors.some((e) => e.startsWith('alternatives must be')));
});

test('alternatives: an alternative both engines refute is NO: REFUTED, never proposed; a refuted main move is named (his rule of 2026-12-16)', async () => {
  // Made up: the main 8. Nf3 and 8. h4 both -0.60, the best 8. Bd3 at 0.00 (Stockfish and ChessDB alike).
  const fakes = exampleFakes({ sf: { [H6]: [['Bd3', 0], ['Nf3', -60], ['h4', -60]] } });
  const ports = portsOf(fakes);
  ports.chessdbScores = async (pos) => (keyOf(pos) === keyAfter(H6) ? [{ san: 'Bd3', cp: 0 }, { san: 'Nf3', cp: -60 }, { san: 'h4', cp: -62 }] : undefined);
  const scan = await scanAlternatives(EXAMPLE, [], ports);
  const c = scan.candidates.find((x) => x.alt === 'h4')!;
  assert.equal(c.verdict, 'NO: REFUTED');
  assert.match(c.why, /8\. h4 is refuted \(his rule of 2026-12-16\): ChessDB h4 -0\.62 against its best Bd3 \+?0\.00, Stockfish 19 -0\.60 against its best Bd3 \+?0\.00/);
  assert.match(c.refuted?.main ?? '', /^ChessDB Nf3 -0\.60/);
  const text = altScanText(scan, EXAMPLE, 'Main', (p) => posAfter(p.join(' ')));
  assert.match(text, /REFUTED: the main move 8\. Nf3 \(his rule of 2026-12-16\)/);
  assert.match(text, /1 NO: REFUTED; 1 with the main move REFUTED/);
  // ChessDB keeps h4 (0.30 behind): not refuted, whatever Stockfish says.
  ports.chessdbScores = async (pos) => (keyOf(pos) === keyAfter(H6) ? [{ san: 'Bd3', cp: 0 }, { san: 'Nf3', cp: -30 }, { san: 'h4', cp: -30 }] : undefined);
  const kept = (await scanAlternatives(EXAMPLE, [], ports)).candidates.find((x) => x.alt === 'h4')!;
  assert.notEqual(kept.verdict, 'NO: REFUTED');
  assert.equal(kept.refuted, undefined);
});

test('alternatives: the main move CONFLICT where the engines\' best is 4+ win points better (his rule of 2026-12-16, about 14:30 UTC)', async () => {
  // Made up: Stockfish has 8. Bd3 +2.00 against the main 8. Nf3 +1.16 (about 7 win points). Bd3 is no candidate (not within
  // 0.15 of Nf3), so Practical is not asked for it: his to weigh.
  const ports = portsOf(exampleFakes({ sf: { [H6]: [['Bd3', 200], ['h4', 117], ['Nf3', 116]] } }));
  const scan = await scanAlternatives(EXAMPLE, [], ports);
  const c = scan.candidates.find((x) => x.alt === 'h4')!;
  assert.equal(c.conflict, 'Bd3 7.1 win points better than Nf3 (Stockfish 19 Bd3 +2.00 against +1.16 (7.1 win points)); Practical has no value for Bd3: his to weigh');
  const text = altScanText(scan, EXAMPLE, 'Main', (p) => posAfter(p.join(' ')));
  assert.match(text, /CONFLICT: the main move 8\. Nf3 \(his rule of 2026-12-16, a high item\)/);
});
