// The owner's three rules for a comment's clickable lines (PLAN.md §5.223; scripts/audit/clickables.ts):
// a line shows a likely continuation (under 5% only when critical), the lines stand in order of
// importance, and a bad move of ours carries its mark. On made-up answers of the games, Maia, the
// engine and the measure, with the two comments the owner named among the cases; the likelihood
// against the app's own search; the command and lint over a scratch data repo.
//
// Controls run on this file (2026-11-28), each undone after it failed the test named:
// - replyWeights letting the games count under 10 of them → "the likelihood is the search's own" and "his first comment";
// - the UNLIKELY limit set to 0 → "his first comment" (9... Qb6 no longer flagged);
// - the obvious-move test dropped (an only move most players find counts) → "his first comment" (9... gxh4 turned critical);
// - the cost floor set to 0 → "the order" (an easy line no longer sorted by likelihood alone);
// - the marks read from the game review's win% instead of the eval bar's → "his second comment" (??, not ?);
// - a line that starts with our move counted as quizzed → "his second comment";
// - a position without games read as no games → "a position the cache lacks";
// - two lines for one reply compared with each other → "the order is judged for a line that stays";
// - the order judged for a line that goes out → the same test;
// - the moves after a move not to play judged as answers → "his second comment".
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
import { evaluateRow, type SearchProvider } from '../../../src/core/explorer/search.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { chapterFileText } from '../../../src/core/pgn/write.ts';
import { checkComment, checkText, count, countsText, markFor, moveFacts, nearLimit, noCounts, replyWeights, standsAsIs, sweepReport, weightOf, weightText, type CommentCheck, type CommentIn, type Deps, type Games, type MaiaMoveP } from '../../../scripts/audit/clickables.ts';
import type { Rated } from '../../../scripts/audit/difficulty.ts';
import type { Ask, FoundLine } from '../../../scripts/audit/engine.ts';
import { sansOf } from '../../../scripts/audit/study.ts';

/* ---- a comment at the end of a line, and made-up answers ---- */

const play = (line: string): { pos: Position; trail: string[]; last: string } => {
  const pos = Chess.default();
  const trail: string[] = [];
  let last = '';
  for (const san of sansOf(line)) {
    trail.push(makeFen(pos.toSetup()));
    pos.play(parseSan(pos, san)!);
    last = san;
  }
  return { pos, trail, last };
};
const fenAfter = (line: string): string => makeFen(play(line).pos.toSetup());

/** The comment on the last move of `line` (ours when White made it), with the chapter's moves below it. */
function commentAt(line: string, text: string, next: string[] = []): CommentIn {
  const sans = sansOf(line);
  const { pos: after, trail } = play(line);
  const before = play(sans.slice(0, -1).join(' ')).pos;
  return { text, after, before, side: 'white', trail, played: sans.at(-1)!, next };
}

const rated = (pFind: number, expLoss: number, natural: [string, number, number][] = []): Rated => ({ pFind, expLoss, cls: expLoss >= 5 ? 'hard' : expLoss >= 3 ? 'mid' : 'easy', ours: 60, behind: 0, natural: natural.map(([san, p, loss]) => ({ san, p, loss })) });

interface Fake {
  /** By the line that reaches the position: the games there. */
  games?: Record<string, Games>;
  maia?: Record<string, [string, number][]>;
  /** The engine's moves there, best first, scores in centipawns from White's side. Every move the check may name must be listed. */
  engine?: Record<string, [string, number][]>;
  /** The measure for a move of ours: "<the line to the position> | <move>". */
  rate?: Record<string, Rated>;
}

/** Deps from tables keyed by the line that reaches a position; an engine or measure question the table lacks fails the test. */
function fake(f: Fake): Deps & { asked: { rate: string[]; search: number } } {
  const byFen = <T>(table: Record<string, T> | undefined) => new Map(Object.entries(table ?? {}).map(([line, v]) => [fenAfter(line), v]));
  const games = byFen(f.games);
  const maia = byFen(f.maia);
  const engine = byFen(f.engine);
  const rate = new Map(Object.entries(f.rate ?? {}).map(([k, v]) => [`${fenAfter(k.split('|')[0]!)}|${k.split('|')[1]!.trim()}`, v]));
  const asked = { rate: [] as string[], search: 0 };
  return {
    asked,
    nodes: 1000,
    games: (fen) => Promise.resolve(games.get(fen)),
    maia: (pos) => Promise.resolve((maia.get(makeFen(pos.toSetup())) ?? []).map(([san, prob]): MaiaMoveP => ({ san, prob }))),
    search(a: Ask): Promise<FoundLine[]> {
      asked.search++;
      const table = engine.get(a.fen);
      if (!table) throw new Error(`the test has no engine answer at ${a.fen}`);
      const pos = Chess.fromSetup(parseFen(a.fen).unwrap()).unwrap();
      const lines = table.map(([san, cp]) => {
        const move = parseSan(pos, san);
        if (!move || !isNormal(move)) throw new Error(`not a move at ${a.fen}: ${san}`);
        return { score: { cp }, pv: [standardUci(pos, move)], depth: 20 };
      });
      const wanted = a.moves ? lines.filter((l) => a.moves!.includes(l.pv[0]!)) : lines;
      if (a.moves && wanted.length !== a.moves.length) throw new Error(`the test's engine lacks a move of ${a.moves.join(' ')} at ${a.fen}`);
      // The best for the side to move first, as the engine prints them.
      const sign = pos.turn === 'white' ? 1 : -1;
      return Promise.resolve(wanted.sort((x, y) => sign * (y.score.cp - x.score.cp)).slice(0, a.lines ?? 1));
    },
    rate(pos, _before, ours) {
      const key = `${makeFen(pos.toSetup())}|${ours}`;
      asked.rate.push(ours);
      const hit = rate.get(key);
      if (!hit) throw new Error(`the test has no measure for ${ours} at ${key}`);
      return Promise.resolve(hit);
    },
  };
}

const kinds = (c: CommentCheck) => c.findings.map((f) => `${f.kind}${f.line !== undefined ? ` ${c.lines.find((l) => l.index === f.line)!.sans[0]}` : ''}`);

/* ---- the likelihood ---- */

test("the likelihood is the search's own: the games from 100, the games with Maia from 10, Maia alone under 10", async () => {
  const maia: MaiaMoveP[] = [{ san: 'A', prob: 0.2 }, { san: 'B', prob: 0.3 }, { san: 'C', prob: 0.5 }];
  const games = (a: number, b: number): Games => ({ total: a + b, moves: [{ san: 'A', games: a }, { san: 'B', games: b }] });
  // 100 games or more: the share of the games; Maia changes nothing.
  const many = replyWeights(games(80, 20), maia)!;
  assert.equal(many.by, 'games');
  assert.deepEqual(many.moves.map((m) => [m.san, m.share]), [['A', 0.8], ['B', 0.2], ['C', 0]]);
  assert.equal(weightText(many, weightOf(many, 'A')), '80% (80 of 100 games; Maia 20%)');
  // 40 games: Maia as 20 x (1 - 40/100) = 12 games, spread 0.2 / 0.3 / 0.5.
  const some = replyWeights(games(30, 10), maia)!;
  assert.equal(some.by, 'games and Maia');
  assert.ok(Math.abs(weightOf(some, 'C').share - 6 / 52) < 1e-12 && Math.abs(weightOf(some, 'A').share - 32.4 / 52) < 1e-12);
  assert.equal(weightText(some, weightOf(some, 'C')), '12% (0 of 40 games with Maia 50%)');
  // Nine games, as at the owner's example: Maia alone, whatever the nine games played.
  const few = replyWeights(games(9, 0), maia)!;
  assert.equal(few.by, 'Maia');
  assert.deepEqual(few.moves.map((m) => [m.san, m.share]), [['C', 0.5], ['B', 0.3], ['A', 0.2]]);
  assert.equal(weightText(few, weightOf(few, 'A')), '20% (Maia; 9 of 9 games)');
  // A move neither has is at 0; under 100 games with no Maia nothing is known.
  assert.equal(weightOf(few, 'Z').share, 0);
  assert.equal(replyWeights(games(30, 10), null), undefined);
  assert.equal(replyWeights(games(300, 100), null)!.by, 'games');

  // The same shares as the app's search gives its replies (core/explorer/search.ts), for each regime.
  for (const [a, b] of [[80, 20], [30, 10], [6, 2], [9, 0], [60, 39]] as const) {
    const provider: SearchProvider = {
      explorer: (fen: string) => (fen === 'row' ? { total: a + b, white: a, draws: 0, black: b, moves: [{ uci: 'a', san: 'A', games: a, white: a, draws: 0, black: 0 }, { uci: 'b', san: 'B', games: b, white: 0, draws: 0, black: b }] } : null),
      chessdb: (fen: string) => (fen === 'row' ? { status: 'ok', moves: [{ uci: 'a', san: 'A', score: -100 }, { uci: 'b', san: 'B', score: 0 }, { uci: 'c', san: 'C', score: 100 }] } : null),
      child: (fen: string, san: string) => (fen === 'root w - -' ? 'row' : `${fen}/${san}`),
      maia: (fen: string) => (fen === 'row' ? maia : null),
    } as unknown as SearchProvider;
    const row = await evaluateRow(provider, 'root w - -', 'R', 1, { maia: true });
    const mine = replyWeights(games(a, b), maia)!;
    assert.equal(row.state, 'value');
    for (const r of row.replies ?? []) assert.ok(Math.abs(r.share - weightOf(mine, r.san).share) < 1e-12, `${a}+${b} games, ${r.san}: the search ${r.share}, the check ${weightOf(mine, r.san).share}`);
    assert.equal((row.replies ?? []).length, mine.moves.filter((m) => m.share > 0).length);
  }
});

/* ---- rule 1 and rule 2: the owner's first comment ---- */

const G4 = '1. Nc3 d5 2. d4 Nf6 3. Bf4 c6 4. e3 Bg4 5. f3 Bh5 6. h4 h6 7. Bd3 g5 8. Bxb8 Rxb8 9. g4';
const G4_TEXT = 'g4 hits the h5-bishop (Stockfish +3.3): (9... Qb6 10. gxh5) (9... gxh4 10. gxh5) (9... Bg6 10. Bxg6 fxg6 11. hxg5)';
// His panel there: 9 of 9 games and 93% by Maia for the bishop's retreat, 0.7% and 0.1% for the other two.
const G4_PANEL: Fake = {
  games: { [G4]: { total: 9, moves: [{ san: 'Bg6', games: 9 }] } },
  maia: { [G4]: [['Bg6', 0.926], ['Qd6', 0.037], ['Qc7', 0.019], ['gxh4', 0.007], ['Bxg4', 0.004], ['Nxg4', 0.002], ['Qb6', 0.0014]] },
  engine: {
    [G4]: [['Qb6', 330], ['gxh4', 335], ['Bg6', 340]],
    [`${G4} Qb6`]: [['gxh5', 330], ['Na4', 325]],
    [`${G4} gxh4`]: [['gxh5', 335], ['Rxh4', 150]],
    [`${G4} Bg6`]: [['Bxg6', 340], ['hxg5', 300]],
    [`${G4} Bg6 10. Bxg6 fxg6`]: [['hxg5', 340], ['Qd3', 320]],
  },
  rate: {
    [`${G4} Qb6 | gxh5`]: rated(0.48, 0.5, [['Na4', 0.3, 1]]),
    [`${G4} gxh4 | gxh5`]: rated(0.95, 0.9, [['Rxh4', 0.04, 22]]),
    [`${G4} Bg6 | Bxg6`]: rated(0.7, 1.1),
    [`${G4} Bg6 10. Bxg6 fxg6 | hxg5`]: rated(0.8, 0.6),
  },
};

test('his first comment: the reply nobody plays is UNLIKELY, the one nearly everyone plays comes first', async () => {
  const check = await checkComment(commentAt(G4, G4_TEXT), fake(G4_PANEL));
  assert.deepEqual(check.lines.map((l) => [l.first!.san, l.first!.words]), [
    ['Qb6', '0.1% (Maia; 0 of 9 games)'],
    ['gxh4', '0.7% (Maia; 0 of 9 games)'],
    ['Bg6', '93% (Maia; 9 of 9 games)'],
  ]);
  assert.deepEqual(kinds(check), ['UNLIKELY Qb6', 'UNLIKELY gxh4', 'ORDER Bg6']);
  // Taking the bishop is the engine's only move after 9... gxh4, and nearly everyone plays it: not one "we have to find".
  assert.match(check.findings[1]!.text, /our 10\. gxh5 is easy \(found by 95%, expected loss 0\.9\), the engine's second move gives up \d+ win% but most players find ours/);
  assert.match(check.findings[2]!.text, /^9\.\.\. Bg6 \(93%\) stands after 9\.\.\. Qb6 \(0\.1%\)/);
  assert.deepEqual(check.stand.map((s) => s.text), ['(9... Bg6 10. Bxg6 fxg6 11. hxg5)']);
  assert.deepEqual(check.out.map((s) => s.text), ['(9... gxh4 10. gxh5)', '(9... Qb6 10. gxh5)']);
  assert.equal(standsAsIs(check), false);
  const text = checkText('the head', G4_TEXT, check);
  assert.ok(text.includes('   UNLIKELY  (9... Qb6 10. gxh5) | 9... Qb6 0.1% (Maia; 0 of 9 games)'), text);
  assert.ok(text.includes('      out: (9... Qb6 10. gxh5)   [9... Qb6 0.1% (Maia; 0 of 9 games)]'), text);
});

test('under 5% a line stays only when it is critical: a hard move of ours, an only move, or the opponent holding by an only move', async () => {
  // The measure calls our answer hard.
  const hard = await checkComment(commentAt(G4, G4_TEXT), fake({ ...G4_PANEL, rate: { ...G4_PANEL.rate, [`${G4} gxh4 | gxh5`]: rated(0.3, 14.2, [['Rxh4', 0.5, 22]]) } }));
  assert.deepEqual(kinds(hard), ['UNLIKELY Qb6', 'CRITICAL gxh4', 'ORDER Bg6']);
  assert.match(hard.findings[1]!.text, /our 10\. gxh5 is hard to find \(found by 30%, the natural Rxh4 gives up 22 win%; expected loss 14\.2\)\. A judgement: mark it "look first"/);
  assert.deepEqual(hard.stand.map((s) => s.text), ['(9... Bg6 10. Bxg6 fxg6 11. hxg5)', '(9... gxh4 10. gxh5)']);
  assert.deepEqual(hard.out.map((s) => s.text), ['(9... Qb6 10. gxh5)']);
  assert.match(hard.stand[1]!.note, /CRITICAL, a judgement/);
  // Easy by the measure, and the engine's second move gives up 10 win% or more while a third of the players miss ours.
  const only = await checkComment(commentAt(G4, G4_TEXT), fake({ ...G4_PANEL, rate: { ...G4_PANEL.rate, [`${G4} gxh4 | gxh5`]: rated(0.66, 2.9) } }));
  assert.deepEqual(kinds(only), ['UNLIKELY Qb6', 'CRITICAL gxh4', 'ORDER Bg6']);
  assert.match(only.findings[1]!.text, /our 10\. gxh5 is an only move \(the engine's second move, Rxh4, gives up \d+ win%; found by 66%\)/);
  // The opponent's rare move is the one move that holds, and the line ends level.
  const holds: Fake = { ...G4_PANEL, engine: { ...G4_PANEL.engine, [G4]: [['Qb6', 20], ['Bg6', 340], ['gxh4', 345]], [`${G4} Qb6`]: [['gxh5', 20], ['Na4', 10]], [`${G4} Qb6 10. gxh5`]: [['Qxb2', 20]] } };
  const level = await checkComment(commentAt(G4, G4_TEXT), fake(holds));
  assert.equal(kinds(level)[0], 'CRITICAL Qb6');
  assert.match(level.findings[0]!.text, /the opponent holds only by 9\.\.\. Qb6 \(their second move, Bg6, gives up \d+ win%\), and the line ends level \(\+0\.20, our win chance 52%\)/);
  // The same only move, but the line ends with us well ahead: not "survives".
  const ahead = await checkComment(commentAt(G4, G4_TEXT), fake({ ...holds, engine: { ...holds.engine, [`${G4} Qb6 10. gxh5`]: [['Qxb2', 150]] } }));
  assert.equal(kinds(ahead)[0], 'UNLIKELY Qb6');
  assert.match(ahead.findings[0]!.text, /is an only move of theirs, but the line does not end level/);
});

test('the order: likelihood times what a wrong answer costs, never counted below 3; easy lines by likelihood alone', async () => {
  const at = '1. e4 e5 2. Nf3';
  const text = 'Three replies: (2... Nf6 3. Nxe5) (2... d6 3. d4) (2... Nc6 3. Bb5)';
  const base: Fake = {
    games: { [at]: { total: 1000, moves: [{ san: 'Nc6', games: 500 }, { san: 'Nf6', games: 300 }, { san: 'd6', games: 200 }] } },
    engine: { [`${at} Nf6`]: [['Nxe5', 40], ['d4', 30]], [`${at} d6`]: [['d4', 50], ['Bc4', 45]], [`${at} Nc6`]: [['Bb5', 30], ['Bc4', 28]] },
    rate: { [`${at} Nf6 | Nxe5`]: rated(0.5, 1), [`${at} d6 | d4`]: rated(0.6, 0.2), [`${at} Nc6 | Bb5`]: rated(0.4, 2.9) },
  };
  // All easy: by likelihood alone, whatever their costs under the floor (0.2 against 2.9).
  const easy = await checkComment(commentAt(at, text, ['Nc6']), fake(base));
  assert.deepEqual(kinds(easy), ['ORDER Nc6']);
  assert.match(easy.findings[0]!.text, /^2\.\.\. Nc6 \(50%\) stands after 2\.\.\. Nf6 \(30%\)/);
  assert.deepEqual(easy.stand.map((s) => s.text), ['(2... Nc6 3. Bb5)', '(2... Nf6 3. Nxe5)', '(2... d6 3. d4)']);
  // A hard line moves ahead when it is likely enough: 20% x 9 against 50% x 3 and 30% x 3.
  const hard = await checkComment(commentAt(at, text, ['Nc6']), fake({ ...base, rate: { ...base.rate, [`${at} d6 | d4`]: rated(0.2, 9) } }));
  assert.deepEqual(hard.stand.map((s) => s.text), ['(2... d6 3. d4)', '(2... Nc6 3. Bb5)', '(2... Nf6 3. Nxe5)']);
  assert.match(hard.findings.find((f) => f.kind === 'ORDER')!.text, /2\.\.\. d6 \(20%, a wrong answer costs 9\.0 win%\) stands after 2\.\.\. Nf6 \(30%\)/);
  // In order, and within a quarter of each other either way: nothing to say, and the lines stand as they are.
  const close = await checkComment(commentAt(at, '(2... Nc6 3. Bb5) (2... d6 3. d4) (2... Nf6 3. Nxe5)', ['Nc6']), fake({ ...base, games: { [at]: { total: 1000, moves: [{ san: 'Nc6', games: 500 }, { san: 'Nf6', games: 260 }, { san: 'd6', games: 240 }] } } }));
  assert.deepEqual(kinds(close), []);
  assert.equal(standsAsIs(close), true, 'no finding, so the lines stay as written');
  const inOrder = await checkComment(commentAt(at, '(2... Nc6 3. Bb5) (2... Nf6 3. Nxe5) (2... d6 3. d4)', ['Nc6']), fake(base));
  assert.deepEqual(kinds(inOrder), []);
  assert.equal(standsAsIs(inOrder), true);
  // One likely line: no order to judge, and the measure is not asked.
  const one = fake(base);
  assert.deepEqual(kinds(await checkComment(commentAt(at, 'One reply: (2... Nc6 3. Bb5)', ['Nc6']), one)), []);
  assert.deepEqual(one.asked.rate, []);
});

test('the order is judged for a line that stays; one reply shown in two lines is never compared with itself', async () => {
  const at = '1. e4 e5 2. Nf3';
  const games: Fake['games'] = { [at]: { total: 1000, moves: [{ san: 'Nc6', games: 700 }, { san: 'Nf6', games: 230 }, { san: 'd6', games: 46 }, { san: 'f5', games: 24 }] } };
  const engine: Fake['engine'] = {
    [at]: [['Nc6', 30], ['Nf6', 35], ['d6', 50], ['f5', 90]],
    [`${at} Nf6`]: [['Nxe5', 40], ['d4', 30]], [`${at} d6`]: [['d4', 50], ['Bc4', 45]], [`${at} Nc6`]: [['Bb5', 30], ['Bc4', 28]], [`${at} f5`]: [['Nxe5', 90], ['d4', 80]],
    [`${at} Nc6 3. Bb5 a6`]: [['Ba4', 30], ['Bxc6', 25]], [`${at} Nc6 3. Bb5 Nf6`]: [['O-O', 30], ['d3', 25]],
  };
  const rate: Fake['rate'] = {
    [`${at} Nf6 | Nxe5`]: rated(0.5, 1), [`${at} d6 | d4`]: rated(0.6, 0.2), [`${at} f5 | Nxe5`]: rated(0.4, 2), [`${at} Nc6 | Bb5`]: rated(0.4, 1),
    [`${at} Nc6 3. Bb5 a6 | Ba4`]: rated(0.8, 0.5), [`${at} Nc6 3. Bb5 Nf6 | O-O`]: rated(0.3, 6),
  };
  // Two lines under 5%, the rarer first: both come out (the likelier of them just under the limit), and their order is nothing to report.
  const rare = await checkComment(commentAt(at, '(2... f5 3. Nxe5) (2... d6 3. d4)', ['Nc6']), fake({ games, engine, rate }));
  assert.deepEqual(kinds(rare), ['UNLIKELY f5', 'UNLIKELY d6']);
  assert.ok(rare.findings[1]!.text.endsWith('Just under the limit of 5%: a judgement.'), rare.findings[1]!.text);
  assert.ok(!rare.findings[0]!.text.includes('Just under'), rare.findings[0]!.text);
  // The main reply in two lines, the second with the harder move: one reply, so no order between them.
  const twice = await checkComment(commentAt(at, '(2... Nc6 3. Bb5 a6 4. Ba4) (2... Nc6 3. Bb5 Nf6 4. O-O)', ['d6']), fake({ games, engine, rate }));
  assert.deepEqual(kinds(twice), []);
  // After a lesser reply they move ahead of it together, as written.
  const moved = await checkComment(commentAt(at, '(2... Nf6 3. Nxe5) (2... Nc6 3. Bb5 a6 4. Ba4) (2... Nc6 3. Bb5 Nf6 4. O-O)', ['d6']), fake({ games, engine, rate }));
  assert.deepEqual(kinds(moved), ['ORDER Nc6']);
  assert.deepEqual(moved.stand.map((s) => s.text), ['(2... Nc6 3. Bb5 a6 4. Ba4)', '(2... Nc6 3. Bb5 Nf6 4. O-O)', '(2... Nf6 3. Nxe5)']);
});

/* ---- rule 3: the owner's second comment ---- */

const BH2 = '1. Nc3 d5 2. d4 Nf6 3. Bf4 c6 4. e3 Bg4 5. f3 Bh5 6. h4 Bg6 7. g4 h5 8. g5 Nfd7 9. Nge2 e6 10. Bh2';
const BEFORE_BH2 = BH2.replace(' 10. Bh2', '');
const BH2_TEXT = 'Bh2 is found by 6% of 2000 players (Maia), and the natural Ng3 throws the edge away (Stockfish +1.0 against -0.2): (10. Ng3 Be7 11. e4)';
// The comment's own numbers: +1.0 for the bishop's retreat, -0.2 after the knight move.
const BH2_ENGINE: Fake = { engine: { [BEFORE_BH2]: [['Bh2', 100], ['a3', 70], ['Ng3', -20]], [`${BEFORE_BH2} 10. Ng3 Be7`]: [['e4', -20], ['Qd2', -25]] } };

test('his second comment: the move not to play needs the mark its win% gives', async () => {
  // The eval bar's win%: 59.1 at +1.0, 48.2 at -0.2: 10.9 given up, a mistake. (The game review's steeper curve: 64.0 and 47.1, 16.9, a blunder.)
  assert.deepEqual([0, 5, 5.1, 10, 10.1, 15, 15.1, 40].map(markFor), ['', '', '?!', '?!', '?', '?', '??', '??']);
  assert.deepEqual([4.1, 4, 9.5, 12, 15.9, 16].map(nearLimit), [5, undefined, 10, undefined, 15, undefined]);
  const check = await checkComment(commentAt(BH2, BH2_TEXT), fake(BH2_ENGINE));
  assert.deepEqual(kinds(check), ['MARK Ng3']);
  const line = check.lines[0]!;
  assert.equal(line.notToPlay, true);
  assert.equal(line.quizzed, false, 'the trainer never quizzes a line that starts with our own move');
  assert.equal(line.own[0]!.needs, '?');
  assert.equal(line.own[0]!.needsReview, '??', "16.9 as the game review counts win%");
  assert.match(check.findings[0]!.text, /^10\. Ng3 has no mark and gives up 10\.9 win% \(-0\.20 against Bh2 \+1\.00; 16\.9 as the app's game review counts win%, which would say \?\?\), within 1 of the limit of 10: a judgement: \?\. The trainer never quizzes a line that starts with our own move: here the mark is for the reader\.$/);
  assert.equal(check.findings[0]!.asked, undefined);
  assert.deepEqual(check.stand.map((s) => s.text), ['(10. Ng3? Be7 11. e4)']);
  // With the ?! he put on it himself: another mark than its win% gives.
  const his = await checkComment(commentAt(BH2, BH2_TEXT.replace('10. Ng3 ', '10. Ng3?! ')), fake(BH2_ENGINE));
  assert.match(his.findings[0]!.text, /^10\. Ng3 has \?! and gives up 10\.9 win%/);
  assert.deepEqual(his.stand.map((s) => s.text), ['(10. Ng3? Be7 11. e4)']);
  // The right mark: nothing to say.
  assert.deepEqual(kinds(await checkComment(commentAt(BH2, BH2_TEXT.replace('10. Ng3 ', '10. Ng3?? ')), fake(BH2_ENGINE))), ['MARK Ng3'], '?? is another mark than its win% gives');
  assert.deepEqual(kinds(await checkComment(commentAt(BH2, BH2_TEXT.replace('10. Ng3 ', '10. Ng3? ')), fake(BH2_ENGINE))), []);
  // The move gives up 5 or less: no band gives it a mark, and the comment's claim is the finding.
  const fine: Fake = { engine: { ...BH2_ENGINE.engine, [BEFORE_BH2]: [['Bh2', 100], ['a3', 95], ['Ng3', 85]] } };
  const claim = await checkComment(commentAt(BH2, BH2_TEXT), fake(fine));
  assert.deepEqual(kinds(claim), ['CLAIM Ng3']);
  assert.match(claim.findings[0]!.text, /^10\. Ng3 stands where the repertoire plays another move \(what not to play\) and gives up 1\.\d win%.*no band gives it a mark\. If the comment says the move is bad, that claim is what to look at, not the missing mark\.$/);
  assert.equal(standsAsIs(claim), true);
  const marked = await checkComment(commentAt(BH2, BH2_TEXT.replace('10. Ng3 ', '10. Ng3?! ')), fake(fine));
  assert.match(marked.findings[0]!.text, /^10\. Ng3 is marked \?! and gives up/);
  // What follows the move not to play is the proof, not our answers: a weak later move of ours there is not this check's (audit.ts lines --sf reads it).
  const proof: Fake = { engine: { ...BH2_ENGINE.engine, [`${BEFORE_BH2} 10. Ng3 Be7`]: [['Qd2', 40], ['Nb5', 30], ['e4', -150]] } };
  assert.deepEqual(kinds(await checkComment(commentAt(BH2, BH2_TEXT), fake(proof))), ['MARK Ng3']);
});

test('a bad move of ours the trainer may ask: unmarked in a line that starts with the opponent’s move, or in a branch of one', async () => {
  const at = '1. e4 e5 2. Nf3';
  const games: Fake['games'] = { [at]: { total: 1000, moves: [{ san: 'Nc6', games: 900 }, { san: 'd6', games: 100 }] } };
  const engine: Fake['engine'] = {
    [`${at} Nc6`]: [['Bb5', 40], ['Bc4', 35], ['Ng5', -150]],
    [`${at} Nc6 3. Bb5 a6`]: [['Ba4', 40], ['Bxc6', 30]],
  };
  // The line shows the knight sortie as what goes wrong, and says so only in words.
  // The tool cannot tell that from a weak answer of ours: WEAK, with what holds either way.
  const check = await checkComment(commentAt(at, 'Not the sortie: (2... Nc6 3. Ng5 Qxg5)', ['Nc6']), fake({ games, engine }));
  assert.deepEqual(kinds(check), ['WEAK Nc6']);
  assert.equal(check.lines[0]!.quizzed, true);
  assert.equal(check.findings[0]!.asked, true);
  assert.match(check.findings[0]!.text, /^3\. Ng5 has no mark and gives up .* \?\? by the bands\. If the line shows what not to play, the move needs that mark \(as it stands the trainer may ask it as the answer\); if it is our answer there, the answer is what to look at\.$/);
  assert.equal(standsAsIs(check), true, 'no mark is put on a move that may be meant as the answer');
  // Marked: out of training, and nothing to say.
  const marked = await checkComment(commentAt(at, 'Not the sortie: (2... Nc6 3. Ng5?? Qxg5)', ['Nc6']), fake({ games, engine }));
  assert.deepEqual(kinds(marked), []);
  assert.equal(marked.lines[0]!.quizzed, false);
  assert.equal(marked.lines[0]!.notToPlay, true);
  // A branch is read from the start of the line it is written in: the unmarked sortie inside the good line is asked too.
  const branch = await checkComment(commentAt(at, '(2... Nc6 3. Bb5 (3. Ng5 Qxg5) 3... a6 4. Ba4)', ['Nc6']), fake({ games, engine }));
  assert.deepEqual(kinds(branch), ['MARK Ng5']);
  assert.equal(branch.findings[0]!.asked, true);
  assert.match(branch.findings[0]!.text, /: \?\?\. As it stands the trainer may ask this move as the answer\.$/);
  assert.deepEqual(branch.lines.map((l) => [l.starts, l.from, l.quizzed, l.notToPlay ?? false]), [['theirs', 'after', true, false], ['ours', 'branch', true, true]]);
  assert.deepEqual(branch.stand.map((s) => s.text), ['(2... Nc6 3. Bb5 (3. Ng5?? Qxg5) 3... a6 4. Ba4)'], 'the fix shows in the line the branch is written in');
});

test('two winning moves: our answer behind the best while both win by two pawns or more is WON, no finding (PLAN.md §5.230)', async () => {
  // catchup-nf6-bf5's lint: 11. Qf3 +2.25 against 11. Ne2 +2.95 at the tool's node count, 3.1 win% apart at depth 22.
  const at = '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 c6 5. Nf3 e6 6. Ne5 Bd6 7. g4 Bg6 8. h4 h6 9. Nxg6 fxg6 10. Bd3';
  const games: Fake['games'] = { [at]: { total: 1000, moves: [{ san: 'Kf7', games: 800 }, { san: 'Bxf4', games: 200 }] } };
  const won = await checkComment(commentAt(at, '(10... Kf7 11. Qf3)', ['Kf7']), fake({ games, engine: { [`${at} Kf7`]: [['Ne2', 295], ['Qf3', 225]] } }));
  assert.deepEqual(kinds(won), ['WON Kf7']);
  assert.match(won.findings[0]!.text, /^11\. Qf3 has no mark and gives up 5\.\d win% .*; but it wins too \(\+2\.25, 2\.00 or more for us\): NOT A FINDING\./);
  const total = noCounts();
  count(total, won);
  assert.equal(total.withFinding, 0, 'no comment to look at');
  assert.ok(countsText(total).includes('1 WON (a move of ours behind another while both win by 2 or more: not a finding)'), countsText(total));
  // Ours under two pawns: the same gap is WEAK, as before.
  const weak = await checkComment(commentAt(at, '(10... Kf7 11. Qf3)', ['Kf7']), fake({ games, engine: { [`${at} Kf7`]: [['Ne2', 250], ['Qf3', 150]] } }));
  assert.deepEqual(kinds(weak), ['WEAK Kf7']);
});

/* ---- what the check could not see, and what it adds ---- */

test('a position the cache lacks is said, never guessed; a likely reply with no line at a line’s end is named', async () => {
  const at = '1. e4 e5 2. Nf3';
  const text = '(2... Nf6 3. Nxe5) (2... Nc6 3. Bb5)';
  const engine: Fake['engine'] = { [`${at} Nf6`]: [['Nxe5', 40], ['d4', 30]], [`${at} Nc6`]: [['Bb5', 30], ['Bc4', 28]] };
  const dark = await checkComment(commentAt(at, text), fake({ engine }));
  assert.deepEqual(kinds(dark), ['NOT KNOWN Nf6', 'NOT KNOWN Nc6']);
  assert.match(dark.findings[0]!.text, /^2\.\.\. Nf6: the games at its position are not known/);
  assert.deepEqual(dark.lines.map((l) => l.first!.words), ['not known', 'not known']);
  assert.equal(standsAsIs(dark), true, 'nothing is moved or dropped on what is not known');
  // Under 100 games Maia is needed: without its answer the likelihood is not known either.
  const thin = await checkComment(commentAt(at, text), fake({ engine, games: { [at]: { total: 40, moves: [{ san: 'Nc6', games: 40 }] } } }));
  assert.deepEqual(kinds(thin), ['NOT KNOWN Nf6', 'NOT KNOWN Nc6']);
  // At a line's last move (nothing drilled below): a reply of 10% or more with no line is information.
  const rate: Fake['rate'] = { [`${at} Nf6 | Nxe5`]: rated(0.5, 1), [`${at} Nc6 | Bb5`]: rated(0.5, 1) };
  const games: Fake['games'] = { [at]: { total: 1000, moves: [{ san: 'Nc6', games: 500 }, { san: 'Nf6', games: 300 }, { san: 'd6', games: 150 }, { san: 'f5', games: 50 }] } };
  const leaf = await checkComment(commentAt(at, '(2... Nc6 3. Bb5) (2... Nf6 3. Nxe5)'), fake({ engine, games, rate }));
  assert.deepEqual(kinds(leaf), ['ABSENT']);
  assert.match(leaf.findings[0]!.text, /^2\.\.\. d6 is 15% \(150 of 1,000 games\) at this line's last move and the comment has no line for it/);
  // With the reply drilled below, the comment is not the place for it.
  assert.deepEqual(kinds(await checkComment(commentAt(at, '(2... Nc6 3. Bb5) (2... Nf6 3. Nxe5)', ['d6']), fake({ engine, games, rate }))), []);
  // A later move of the opponent's that Maia has under 5%: information.
  const later = await checkComment(commentAt(at, '(2... Nc6 3. Bb5 f5 4. d3)', ['d6']), fake({ engine: { ...engine, [`${at} Nc6 3. Bb5 f5`]: [['d3', 60], ['Nc3', 55]] }, games, maia: { [`${at} Nc6 3. Bb5`]: [['a6', 0.7], ['Nf6', 0.25], ['f5', 0.02]] } }));
  assert.deepEqual(kinds(later), ['LATER Nc6']);
  assert.match(later.findings[0]!.text, /^3\.\.\. f5 inside the line is 2\.0% by Maia alone .* the likeliest is a6, 70%\.$/);
  // A plan written with passes is not judged.
  const plan = await checkComment(commentAt(at, 'The plan: (2... -- 3. d4 -- 4. Nc3)', ['Nc6']), fake({ games }));
  assert.deepEqual([plan.lines[0]!.plan, kinds(plan)], [true, []]);
});

test('a move against the engine’s two best, compared within one search', async () => {
  const at = '1. e4 e5';
  const deps = fake({ engine: { [at]: [['Nf3', 40], ['Bc4', 30], ['Ke2', -200]] } });
  const pos = play(at).pos;
  const best = (await moveFacts(deps.search, pos, 'Nf3', 1000))!;
  assert.deepEqual([best.best, best.second, best.dropReview, best.dropBar], ['Nf3', 'Bc4', 0, 0]);
  assert.equal(deps.asked.search, 1, 'the best move needs no second search');
  const second = (await moveFacts(deps.search, pos, 'Bc4', 1000))!;
  assert.ok(second.dropBar > 0.8 && second.dropBar < 1, String(second.dropBar));
  assert.equal(second.gap, second.dropBar);
  const bad = (await moveFacts(deps.search, pos, 'Ke2', 1000))!;
  assert.equal(deps.asked.search, 4, 'a move outside the two best is searched beside the best');
  assert.deepEqual([bad.best, bad.bestScore, bad.playedScore, markFor(bad.dropBar)], ['Nf3', '+0.40', '-2.00', '??']);
  assert.equal(await moveFacts(deps.search, pos, 'Qh7', 1000), undefined, 'not a move there');
});

/* ---- the report ---- */

test("the sweep's report: the counts by chapter and subtree, each comment with whose text it is", async () => {
  const first = await checkComment(commentAt(G4, G4_TEXT), fake(G4_PANEL));
  const second = await checkComment(commentAt(BH2, BH2_TEXT.replace('10. Ng3 ', '10. Ng3?! ')), fake(BH2_ENGINE));
  const fineText = '(2... Nc6 3. Bb5)';
  const fine = await checkComment(commentAt('1. e4 e5 2. Nf3', fineText, ['Nc6']), fake({ games: { '1. e4 e5 2. Nf3': { total: 1000, moves: [{ san: 'Nc6', games: 900 }] } }, engine: { '1. e4 e5 2. Nf3 Nc6': [['Bb5', 30], ['Bc4', 28]] } }));
  const total = [first, second, fine].reduce(count, noCounts());
  assert.equal(countsText(total), "3 comment(s) with 5 clickable line(s): 2 UNLIKELY, 0 CRITICAL (a judgement each), 1 ORDER, 1 MARK, 0 WEAK, 0 CLAIM; 2 comment(s) to look at. Information: 0 likely replies with no line at a line's last move, 0 later move(s) of the opponent's under 5% by Maia.");
  const row = (line: string, text: string, check: CommentCheck, by: 'owner' | 'session', subtree: string) => ({ cid: 'c1', chapter: 'Main', subtree, line, path: sansOf(line), text, whose: { by, how: by === 'owner' ? "his device's commit abc1234" : 'def5678, "session: batch 5"' }, lineWhose: {}, check });
  const report = sweepReport({ title: 'The sweep', intro: ['What it is.'], settings: 'one\ntwo', comments: [row(G4, G4_TEXT, first, 'session', '1. Nc3 d5 2. d4 Nf6 3. Bf4 c6'), row(BH2, BH2_TEXT, second, 'owner', '1. Nc3 d5 2. d4 Nf6 3. Bf4 c6'), row('1. e4 e5 2. Nf3', fineText, fine, 'session', '1. e4 e5')] });
  assert.ok(report.startsWith('# The sweep\n\nWhat it is.\n\n## How it was measured\n\n- one\n- two\n'), report);
  assert.ok(report.includes('| **The study** | 3 | 5 | 2 | 2 | 0 | 1 | 1 | 0 | 0 | 0 | 0 | 0 |'), report);
  assert.ok(report.includes('| 1. Nc3 d5 2. d4 Nf6 3. Bf4 c6 | 2 | 4 | 2 | 2 | 0 | 1 | 1 | 0 | 0 | 0 | 0 | 0 |'), report);
  assert.ok(report.includes('| 1. e4 e5 | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |'), report);
  assert.ok(report.includes("Of the 2 comments to look at, 1 are the owner's own text (a change there is only ever a proposal to him) and 1 a session's."), report);
  // Every comment with a finding in full from move 1, as it stands and as it should stand; the one without is not listed.
  assert.ok(report.includes(`**${G4}**\n\n- The text is a session's (def5678, "session: batch 5").\n- As it stands: ${G4_TEXT}\n`), report);
  assert.ok(report.includes('  1. `(9... Bg6 10. Bxg6 fxg6 11. hxg5)` (9... Bg6 93% (Maia; 9 of 9 games))\n  - out: `(9... gxh4 10. gxh5)`'), report);
  assert.ok(report.includes(`**${BH2}**\n\n- The text is HIS OWN (his device's commit abc1234): a change is a proposal to him.`), report);
  assert.ok(!report.includes('**1. e4 e5 2. Nf3**'), report);
});

/* ---- the command and lint, over a scratch data repo ---- */

const script = new URL('../../../scripts/audit/audit.ts', import.meta.url).pathname;
const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const run = (...args: string[]) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env });

test('the commands: clickables reads a study and writes nothing to it; whose text; lint --since holds a batch to the rules', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-clickables-'));
  try {
    const repo = join(dir, 'data');
    const sid = 'Study001';
    const git = (...args: string[]) => spawnSync('git', ['-C', repo, ...args], { encoding: 'utf8', env }).stdout.trim();
    const file = (path: string, text: string) => {
      mkdirSync(join(repo, path, '..'), { recursive: true });
      writeFileSync(join(repo, path), text);
    };
    const write = (movetext: string) => {
      const parsed = parseChapterFile(`[Event "Test: Main"]\n[StudyName "Test"]\n[ChapterName "Main"]\n[Orientation "white"]\n\n${movetext} *\n`, 'chMain01');
      if (!parsed.ok) throw new Error(parsed.reason);
      file(`studies/${sid}/chMain01.pgn`, chapterFileText(parsed.chapter));
    };
    const commit = (message: string) => {
      git('add', '-A');
      git('commit', '-q', '-m', message);
      return git('rev-parse', '--short', 'HEAD');
    };
    mkdirSync(repo);
    file('repworks.json', '{ "format": 1 }\n');
    file(`studies/${sid}/study.json`, `${JSON.stringify({ format: 1, id: sid, name: 'Test', kind: 'repertoire', chapters: ['chMain01'] })}\n`);
    write('1. e4 e5 2. Nf3 { The knight first. } 2... Nc6 3. Bb5 { His own words: (3... a6 4. Ba4) }');
    git('init', '-q');
    const first = commit('desktop: 1 study file');
    // A session's batch: a comment with a line that starts with the opponent's move, and one that shows what not to play.
    write('1. e4 e5 2. Nf3 { The knight first: (2... d6 3. d4) } 2... Nc6 3. Bb5 { His own words: (3... a6 4. Ba4) Not the bishop to c4: (3. Bc4 Nf6) }');
    const batch = commit('session: batch 1');
    const cache = join(dir, 'cache');
    mkdirSync(cache);
    const before = readFileSync(join(repo, `studies/${sid}/chMain01.pgn`), 'utf8');

    // Offline with an empty cache: no likelihood is known, and the command says so for every such line; the marks are still checked.
    const out = join(dir, 'c.json');
    const md = join(dir, 'c.md');
    const ran = run('clickables', repo, '--study', sid, '--cache', cache, '--offline', '--nodes', '20000', '--out', out, '--md', md);
    assert.equal(ran.status, 1, ran.stdout + ran.stderr);
    assert.ok(ran.stdout.includes(`1. e4 e5 2. Nf3  (Main)  [a session's: ${batch}, "session: batch 1"]`), ran.stdout);
    assert.ok(ran.stdout.includes('   NOT KNOWN (2... d6 3. d4) | 2... d6 not known'), ran.stdout);
    assert.ok(ran.stdout.includes('NOT KNOWN: 2... d6: the games at its position are not known (not in the cache, and nothing was asked)'), ran.stdout);
    assert.ok(ran.stdout.includes('(3. Bc4 Nf6) | what not to play'), ran.stdout);
    assert.match(ran.stdout, /2 comment\(s\) with 3 clickable line\(s\): 0 UNLIKELY, 0 CRITICAL \(a judgement each\), 0 ORDER, \d MARK, \d WEAK, \d CLAIM, 2 NOT KNOWN/);
    assert.ok(ran.stdout.includes("NOT COMPLETE: the explorer's answer is missing for 2 position(s)"), ran.stdout);
    assert.equal(readFileSync(join(repo, `studies/${sid}/chMain01.pgn`), 'utf8'), before, 'nothing of the study is written');
    assert.equal(git('status', '--porcelain'), '');
    // Whose text: the comment the session changed is the session's; in it, the line that was there before is his.
    const data = JSON.parse(readFileSync(out, 'utf8')) as { counts: { comments: number }; comments: { line: string; whose: { by: string }; lineWhose: Record<string, { by: string; how: string }> }[] };
    assert.equal(data.counts.comments, 2);
    const bb5 = data.comments.find((c) => c.line === '1. e4 e5 2. Nf3 Nc6 3. Bb5')!;
    assert.equal(bb5.whose.by, 'session');
    assert.deepEqual(Object.values(bb5.lineWhose).map((w) => w.by), ['unknown', 'session']);
    assert.equal(bb5.lineWhose['0']!.how, `there since the chapter's first commit (${first}, his device's: "desktop: 1 study file"), and in neither his original file nor any session's ops under notes/${sid}/ (0 file(s)): written before the data repo, by him or an earlier session; treated as his`);
    const report = readFileSync(md, 'utf8');
    assert.ok(report.includes('**NOT COMPLETE**'), report);
    assert.ok(report.includes('**1. e4 e5 2. Nf3**'), report);

    // Only what the batch wrote or changed.
    const since = run('clickables', repo, '--study', sid, '--cache', cache, '--offline', '--nodes', '20000', '--since', first, '--findings');
    assert.ok(since.stdout.includes(`The clickable lines of 2 comment(s) new or changed since ${first}`), since.stdout);
    // The judge's word on a line (PLAN.md §5.226), from its file: DRILL where it would drill a reply the line shows.
    const judged = join(dir, 'j.json');
    const reply = { line: '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6', share: 0.5, reachAll: 0.1, common: true, owner: false, single: true, verdict: 'drill: common', drill: true, carries: 0, practical: [] };
    writeFileSync(judged, JSON.stringify({ chapter: 'chMain01', rows: [{ ...reply, path: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'], stand: 'in a comment' }, { ...reply, line: '1. e4 e5 2. Nf3 d6', path: ['e4', 'e5', 'Nf3', 'd6'], stand: 'in a comment', verdict: 'clickable', drill: false }] }));
    const named = run('clickables', repo, '--study', sid, '--cache', cache, '--offline', '--nodes', '20000', '--judge', judged);
    assert.ok(named.stdout.includes('(3... a6 4. Ba4) | 3... a6 not known | judge: DRILL'), named.stdout);
    assert.ok(named.stdout.includes('(2... d6 3. d4) | 2... d6 not known | judge: clickable'), named.stdout);
    assert.ok(named.stdout.includes('(3. Bc4 Nf6) | what not to play\n'), 'a line that shows none of the judge\'s replies gets no word');
    // lint --since: without a cache the rules were not checked, and that is a finding; with one, each broken rule is.
    const bare = run('lint', repo, '--study', sid, '--since', first);
    assert.equal(bare.status, 1, bare.stdout + bare.stderr);
    assert.ok(bare.stdout.includes("NOT RUN: the clickable lines' rules (likely lines, their order, the marks) were not checked: give --cache DIR"), bare.stdout);
    const held = run('lint', repo, '--study', sid, '--since', first, '--cache', cache, '--offline', '--nodes', '20000');
    assert.equal(held.status, 1, held.stdout + held.stderr);
    assert.ok(held.stdout.includes('NOT KNOWN: 2... d6: the games at its position are not known'), held.stdout);
    assert.ok(held.stdout.includes('     in the comment at 1. e4 e5 2. Nf3\n'), held.stdout);
    assert.ok(held.stdout.includes("NOT COMPLETE: the explorer's answer is missing for 2 position(s)"), held.stdout);
    // Nothing new since the batch: nothing to hold.
    const clean = run('lint', repo, '--study', sid, '--since', batch);
    assert.equal(clean.status, 0, clean.stdout + clean.stderr);

    // Whose text, as far as the history and the notes tell (PLAN.md §5.230). His original file has a sentence that a
    // session's later commit kept inside its own comment; a session's ops kept under notes/ hold the line that came in
    // with his device's first commit.
    file(`notes/${sid}/audit.json`, `${JSON.stringify({ v: 1, study: sid, chapters: { chMain01: { depth: 0, owner: [{ file: 'orig.pgn', missingMoves: 0, missingComments: 0 }] } }, subtrees: {}, targets: {}, exceptions: [], flags: [] })}\n`);
    file(`notes/${sid}/orig.pgn`, '[Event "Test: Main"]\n\n1. e4 e5 2. Nf3 { The knight comes first here. } 2... Nc6 3. Bb5 *\n');
    file(`notes/${sid}/batches/old/ops.json`, `${JSON.stringify([{ op: 'comment', at: '1. e4 e5 2. Nf3 Nc6 3. Bb5', text: 'His own words: (3... a6 4. Ba4)' }])}\n`);
    write('1. e4 e5 2. Nf3 { The knight comes first here. A session added this: (2... d6 3. d4) } 2... Nc6 3. Bb5 { His own words: (3... a6 4. Ba4) Not the bishop to c4: (3. Bc4 Nf6) }');
    const second = commit('session: batch 2');
    const whoseOut = join(dir, 'w.json');
    run('clickables', repo, '--study', sid, '--cache', cache, '--offline', '--nodes', '20000', '--out', whoseOut);
    type WhoseFile = { comments: { line: string; whose: { by: string; how: string }; lineWhose: Record<string, { by: string; how: string }> }[] };
    const w = JSON.parse(readFileSync(whoseOut, 'utf8')) as WhoseFile;
    const nf3 = w.comments.find((c) => c.line === '1. e4 e5 2. Nf3')!;
    assert.equal(nf3.whose.by, 'owner', 'his sentence is in it, whatever a session added');
    assert.equal(nf3.whose.how, `his sentence from his original file is in it ("The knight comes first here."); the rest is a session's (${second}, "session: batch 2")`);
    const bb5Now = w.comments.find((c) => c.line === '1. e4 e5 2. Nf3 Nc6 3. Bb5')!;
    assert.deepEqual(bb5Now.lineWhose['0'], { by: 'session', how: `word for word in a session's ops (batches/old/ops.json); it reached the repo with his device's commit ${first}` });
    // A shallow checkout cuts the history: said so, and how to fetch it, rather than guessed.
    const shallow = join(dir, 'shallow');
    spawnSync('git', ['clone', '-q', '--depth', '1', `file://${repo}`, shallow], { env });
    run('clickables', shallow, '--study', sid, '--cache', cache, '--offline', '--nodes', '20000', '--out', whoseOut);
    const cut = (JSON.parse(readFileSync(whoseOut, 'utf8')) as WhoseFile).comments.find((c) => c.line === '1. e4 e5 2. Nf3 Nc6 3. Bb5')!;
    assert.equal(cut.lineWhose['0']!.by, 'unknown');
    assert.match(cut.lineWhose['0']!.how, /^held by the oldest commit of the chapter that this shallow checkout has \([0-9a-f]{7}\): the history is cut there; fetch it whole/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
