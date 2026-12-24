// Two systems compared by simulated games (scripts/audit/sim.ts, PLAN.md §5.297): the book a system plays from, the
// seeded draws (common random numbers), a game inside and past the repertoire, the roots where two systems differ with
// their reach over every order, and the paired numbers. Small made-up chapters and fake players: no engine, no Maia.
// A chapter drilled from Black's side (§5.332): the book, the scores and the report from Black's side.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Chess, type Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { makeSan, parseSan } from 'chessops/san';
import { parseGames } from '../../../src/core/pgn/parse.ts';
import type { Chapter } from '../../../src/core/study/model.ts';
import { allocate, bookFrom, bookOf, calibRows, drawFor, findRoots, gamesDist, gamesScore, paired, pick, playGame, summarize, tempered, unit, weighted, type CalRec, type Dist, type GamesAt, type Players, type Rec } from '../../../scripts/audit/sim.ts';

function chapter(pgn: string, id = 'c1', side?: 'white' | 'black'): Chapter {
  const g = parseGames(`[Event "x"]\n[ChapterName "${id}"]\n${side ? `[Orientation "${side}"]\n` : ''}\n${pgn} *\n`, () => id)[0]!;
  assert.ok(g.ok);
  return g.chapter;
}

const fenAfter = (line: string): string => {
  const p = Chess.default();
  for (const san of line.split(/\s+/).filter((t) => t && !/^\d+\./.test(t))) p.play(parseSan(p, san)!);
  return makeFen(p.toSetup());
};
const keyOf = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

/** Fake players: the games from a table by position key, Maia's top move from a list per key (else the first legal move), the judge a constant. */
function fakes(o: { games?: Record<string, GamesAt>; maia?: Record<string, Dist>; judge?: number; value?: number } = {}): Players & { maiaAsked: string[] } {
  const maiaAsked: string[] = [];
  return {
    maiaAsked,
    games: async (fen) => o.games?.[keyOf(fen)],
    maia: async (pos: Position) => {
      const fen = makeFen(pos.toSetup());
      maiaAsked.push(fen);
      const listed = o.maia?.[keyOf(fen)];
      if (listed) return { policy: listed, value: o.value ?? 0.5 };
      // Every legal move, in a fixed order, the first likeliest.
      const moves: string[] = [];
      for (const [from, tos] of pos.allDests()) for (const to of tos) moves.push(makeSan(pos, { from, to }));
      moves.sort();
      return { policy: moves.map((san, i) => ({ san, p: i === 0 ? 0.9 : 0.1 / (moves.length - 1) })), value: o.value ?? 0.5 };
    },
    judge: async () => ({ white: o.judge ?? 0.6, text: 'judged' }),
  };
}

test('bookOf: our moves by position, the main move first and a choice\'s alternative after it; the positions their moves go on from', () => {
  const c = chapter('1. e4 e5 (1... c5 2. Nf3 (2. c3) d6) 2. Nf3 Nc6');
  const b = bookOf([c], 'white');
  assert.deepEqual(b.ours.get(keyOf(makeFen(Chess.default().toSetup()))), ['e4']);
  assert.deepEqual(b.ours.get(keyOf(fenAfter('1. e4 c5'))), ['Nf3', 'c3']);
  assert.ok(b.goesOn.has(keyOf(fenAfter('1. e4'))));
  assert.ok(b.goesOn.has(keyOf(fenAfter('1. e4 c5 2. Nf3'))));
  // 2. c3 ends the line: no reply of theirs is drilled after it.
  assert.ok(!b.goesOn.has(keyOf(fenAfter('1. e4 c5 2. c3'))));
});

test('draws: the same seed, position and meeting give the same draw; another of any gives another', () => {
  assert.equal(drawFor(5, 'k', 1, 'theirs'), drawFor(5, 'k', 1, 'theirs'));
  assert.notEqual(drawFor(5, 'k', 1, 'theirs'), drawFor(6, 'k', 1, 'theirs'));
  assert.notEqual(drawFor(5, 'k', 1, 'theirs'), drawFor(5, 'k', 2, 'theirs'));
  assert.notEqual(drawFor(5, 'k', 1, 'theirs'), drawFor(5, 'k', 1, 'ours'));
  // Spread over [0, 1).
  const xs = Array.from({ length: 4000 }, (_, i) => unit(`x${i}`));
  const m = xs.reduce((s, x) => s + x, 0) / xs.length;
  assert.ok(Math.abs(m - 0.5) < 0.02, `mean ${m}`);
  assert.ok(xs.every((x) => x >= 0 && x < 1));
});

test('tempered and pick: a low temperature sharpens, 1 leaves it, and a draw walks the distribution in order', () => {
  const d: Dist = [{ san: 'a', p: 0.6 }, { san: 'b', p: 0.3 }, { san: 'c', p: 0.1 }];
  assert.deepEqual(tempered(d, 1), d);
  const t = tempered(d, 0.5);
  assert.ok(Math.abs(t[0]!.p - 0.36 / 0.46) < 1e-9);
  assert.equal(tempered(d, 0)[0]!.san, 'a');
  assert.equal(pick(d, 0.0), 'a');
  assert.equal(pick(d, 0.59), 'a');
  assert.equal(pick(d, 0.61), 'b');
  assert.equal(pick(d, 0.95), 'c');
  assert.equal(pick([], 0.5), undefined);
});

test('gamesDist: the shares of the games, the most played first, ties by move', () => {
  const d = gamesDist({ total: 40, white: 20, draws: 10, black: 10, moves: [{ san: 'Nf6', games: 10 }, { san: 'e5', games: 20 }, { san: 'c5', games: 10 }, { san: 'a6', games: 0 }] });
  assert.deepEqual(d.map((m) => m.san), ['e5', 'Nf6', 'c5']);
  assert.ok(Math.abs(d[0]!.p - 0.5) < 1e-12);
});

const S = { elo: 2000, temp: 1, plies: 4, minGames: 20 };

test('playGame: our book move, their move from the games where there are enough, Maia where thin, and Maia past the line end to the judge', async () => {
  const c = chapter('1. e4 e5 (1... c5 2. Nf3) 2. Nf3');
  const book = bookOf([c]);
  const start = { fen: makeFen(Chess.default().toSetup()), before: [] };
  const p = fakes({ games: { [keyOf(fenAfter('1. e4'))]: { total: 100, white: 50, draws: 0, black: 50, moves: [{ san: 'c5', games: 100 }] } }, judge: 0.7, value: 0.4 });
  const g = await playGame(start, book, 1, S, p);
  assert.deepEqual(g.sans.slice(0, 3), ['e4', 'c5', 'Nf3']);
  assert.equal(g.book, 3);
  assert.equal(g.left, 'line end');
  assert.equal(g.maiaInBook, 0);
  assert.equal(g.ending, 'judged');
  assert.equal(g.sans.length, 3 + S.plies);
  assert.equal(g.score, 0.7);
  // Maia's value is the side to move's: Black's after 7 plies, so ours is 1 less it.
  assert.ok(Math.abs(g.maiaScore! - 0.6) < 1e-12);
  // Thin games: their move is Maia's.
  const thin = fakes({ games: { [keyOf(fenAfter('1. e4'))]: { total: 5, white: 5, draws: 0, black: 0, moves: [{ san: 'c5', games: 5 }] } }, maia: { [keyOf(fenAfter('1. e4'))]: [{ san: 'e5', p: 1 }] } });
  const g2 = await playGame(start, book, 1, S, thin);
  assert.deepEqual(g2.sans.slice(0, 3), ['e4', 'e5', 'Nf3']);
  assert.equal(g2.maiaInBook, 1);
});

test('playGame: a move of theirs the book does not answer leaves it "at their move"', async () => {
  const c = chapter('1. e4 e5 2. Nf3');
  const p = fakes({ games: { [keyOf(fenAfter('1. e4'))]: { total: 100, white: 50, draws: 0, black: 50, moves: [{ san: 'd5', games: 100 }] } } });
  const g = await playGame({ fen: makeFen(Chess.default().toSetup()), before: [] }, bookOf([c]), 3, S, p);
  assert.equal(g.left, 'their move');
  assert.equal(g.book, 2);
  assert.equal(g.leftFen, fenAfter('1. e4 d5'));
});

test('playGame: a mate ends the game, scored for our side', async () => {
  // Fool's mate: our book walks into it, and we (White) are mated.
  const c = chapter('1. f3 e5 2. g4');
  const p = fakes({
    games: {
      [keyOf(fenAfter('1. f3'))]: { total: 100, white: 0, draws: 0, black: 100, moves: [{ san: 'e5', games: 100 }] },
      [keyOf(fenAfter('1. f3 e5 2. g4'))]: { total: 100, white: 0, draws: 0, black: 100, moves: [{ san: 'Qh4#', games: 100 }] },
    },
  });
  const book = bookOf([c]);
  book.goesOn.add(keyOf(fenAfter('1. f3 e5 2. g4')));
  const g = await playGame({ fen: makeFen(Chess.default().toSetup()), before: [] }, book, 1, S, p);
  assert.equal(g.ending, 'mate');
  assert.equal(g.score, 0);
});

test('playGame: the same seed plays the same game, and two books that meet one position go on alike from it', async () => {
  // Two orders into one position: 1. Nf3 Nf6 2. g3 and 1. g3 Nf6 2. Nf3; both books stop there.
  const a = bookOf([chapter('1. Nf3 Nf6 2. g3')]);
  const b = bookOf([chapter('1. g3 Nf6 2. Nf3')]);
  const p = fakes({
    games: {
      [keyOf(fenAfter('1. Nf3'))]: { total: 100, white: 50, draws: 0, black: 50, moves: [{ san: 'Nf6', games: 100 }] },
      [keyOf(fenAfter('1. g3'))]: { total: 100, white: 50, draws: 0, black: 50, moves: [{ san: 'Nf6', games: 100 }] },
    },
    maia: {},
  });
  const start = { fen: makeFen(Chess.default().toSetup()), before: [] };
  const s = { ...S, temp: 1, plies: 10 };
  const ga = await playGame(start, a, 42, s, p);
  const ga2 = await playGame(start, a, 42, s, p);
  const gb = await playGame(start, b, 42, s, p);
  assert.deepEqual(ga.sans, ga2.sans);
  assert.deepEqual(ga.sans.slice(3), gb.sans.slice(3));
  assert.notDeepEqual(ga.sans.slice(0, 3), gb.sans.slice(0, 3));
});

test('playGame: a threefold repetition is a draw', async () => {
  // Maia's top move shuffles the knights back and forth.
  const k = (line: string) => keyOf(fenAfter(line));
  const maia: Record<string, Dist> = {
    [k('')]: [{ san: 'Nf3', p: 1 }],
    [k('1. Nf3')]: [{ san: 'Nf6', p: 1 }],
    [k('1. Nf3 Nf6')]: [{ san: 'Ng1', p: 1 }],
    [k('1. Nf3 Nf6 2. Ng1')]: [{ san: 'Ng8', p: 1 }],
  };
  const g = await playGame({ fen: makeFen(Chess.default().toSetup()), before: [] }, undefined, 1, { ...S, temp: 1, plies: 40 }, fakes({ maia }));
  assert.equal(g.ending, 'threefold');
  assert.equal(g.score, 0.5);
  assert.equal(g.sans.length, 8);
});

test('findRoots: where the main moves differ, reached over both orders, the shared moves walked and the rest left alike', async () => {
  // A plays 3. c4, B 3. Bf4 at one position reached by two orders: 1... Nf6 2. d4 d5 and 1... d5 2. d4 Nf6.
  const a = bookOf([chapter('1. Nf3 Nf6 (1... d5 2. d4 Nf6 3. c4) 2. d4 d5 3. c4')]);
  const b = bookOf([chapter('1. Nf3 Nf6 (1... d5 2. d4 Nf6 3. Bf4) 2. d4 d5 3. Bf4')]);
  const games: Record<string, GamesAt> = {
    [keyOf(fenAfter('1. Nf3'))]: { total: 100, white: 50, draws: 0, black: 50, moves: [{ san: 'Nf6', games: 60 }, { san: 'd5', games: 30 }, { san: 'c5', games: 10 }] },
    [keyOf(fenAfter('1. Nf3 Nf6 2. d4'))]: { total: 100, white: 50, draws: 0, black: 50, moves: [{ san: 'd5', games: 50 }, { san: 'e6', games: 50 }] },
    [keyOf(fenAfter('1. Nf3 d5 2. d4'))]: { total: 100, white: 50, draws: 0, black: 50, moves: [{ san: 'Nf6', games: 80 }, { san: 'c6', games: 20 }] },
  };
  const w = await findRoots([a, b], Chess.default(), fakes({ games }), { elo: 2000, minGames: 20, minReach: 0 });
  assert.equal(w.roots.length, 1);
  const r = w.roots[0]!;
  assert.deepEqual(r.moves, [['c4'], ['Bf4']]);
  // 0.6 × 0.5 + 0.3 × 0.8
  assert.ok(Math.abs(r.reach - 0.54) < 1e-12, `reach ${r.reach}`);
  // The likeliest order names it.
  assert.equal(r.line, '1. Nf3 Nf6 2. d4 d5');
  assert.ok(Math.abs(w.same + r.reach + w.dropped - 1) < 1e-12);
});

test('paired, weighted and allocate: the means, the paired standard error and the weights by reach', () => {
  const p = paired([1, 0, 1, 1], [1, 0, 0, 1]);
  assert.deepEqual(p.means, [75, 50]);
  assert.equal(p.diff, 25);
  assert.ok(Math.abs(p.diffSe - 25) < 1e-9);
  const w = weighted([{ reach: 3, p: { ...p, diff: 10, diffSe: 2 } }, { reach: 1, p: { ...p, diff: -10, diffSe: 4 } }]);
  assert.ok(Math.abs(w.diff - 5) < 1e-12);
  assert.ok(Math.abs(w.diffSe - Math.sqrt((0.75 * 2) ** 2 + (0.25 * 4) ** 2)) < 1e-12);
  assert.deepEqual(allocate([0.5, 0.3, 0.2, 0.001], 1000, 20), [500, 300, 200, 20]);
});

test('summarize pairs a root\'s games by seed and leaves an unpaired seed out', () => {
  const root = { key: 'k', fen: makeFen(Chess.default().toSetup()), line: '', before: [], reach: 0.1, moves: [['e4'], ['d4']] };
  const rec = (system: string, seed: number, score: number): Rec => ({ label: 'm', root: 'k', system, i: seed, seed, sans: [], book: 0, left: 'never', maiaInBook: 0, ending: 'judged', score });
  const s = summarize([root], [rec('A', 1, 1), rec('B', 1, 0), rec('A', 2, 1), rec('B', 2, 1), rec('A', 3, 0)], ['A', 'B']);
  assert.equal(s.rows[0]!.p.n, 2);
  assert.equal(s.diff, 50);
});

test('calibRows: the mean gap to the games\' score by setting, and the spread net of the simulation\'s noise', () => {
  const r = (setting: string, pos: number, score: number, gamesScore: number): CalRec => ({ setting, elo: 2000, temp: Number(setting), pos, line: '', games: 500, gamesScore, score });
  const rows = calibRows([r('0.5', 0, 1, 0.5), r('0.5', 0, 0, 0.5), r('0.5', 1, 1, 0.6), r('0.5', 1, 1, 0.6), r('1', 0, 0.5, 0.5), r('1', 0, 0.5, 0.5)]);
  const half = rows.find((x) => x.setting === '0.5')!;
  assert.ok(Math.abs(half.bias - 20) < 1e-9, `bias ${half.bias}`);
  assert.equal(rows.find((x) => x.setting === '1')!.bias, 0);
  assert.ok(half.netRmse <= half.rmse);
});

test('playGame: the opponent\'s rating apart (theirElo) is asked of Maia for their moves, in the book where thin and past its end; ours keep elo', async () => {
  const c = chapter('1. e4 e5 2. Nf3');
  const asked: { side: string; elo: number }[] = [];
  const base = fakes();
  const p: Players = { ...base, maia: async (pos, elo, before) => (asked.push({ side: pos.turn, elo }), base.maia(pos, elo, before)) };
  const g = await playGame({ fen: makeFen(Chess.default().toSetup()), before: [] }, bookOf([c]), 2, { ...S, elo: 2400, theirElo: 1200, plies: 6 }, p);
  assert.equal(g.sans[0], 'e4');
  // Their first move came from Maia (no games), at their rating.
  assert.equal(asked[0]!.side, 'black');
  const theirs = asked.slice(0, -1).filter((a) => a.side === 'black').map((a) => a.elo);
  const ours = asked.slice(0, -1).filter((a) => a.side === 'white').map((a) => a.elo);
  assert.ok(theirs.length > 0 && theirs.every((e) => e === 1200));
  assert.ok(ours.every((e) => e === 2400));
});

/* ------------------------------------------------------------------ a repertoire for Black (§5.332) */

test('bookFrom: the side is the chapter\'s own; a chapter of the other side is no part of the book', () => {
  const black = chapter('1. e4 e5 2. Nf3 (2. Nc3 Nf6) 2... Nc6', 'b1', 'black');
  const white = chapter('1. e4 e5 2. Nf3 Nc6 3. Bb5', 'w1', 'white');
  const b = bookFrom([white, black], black);
  assert.equal(b.side, 'black');
  assert.deepEqual(b.ours.get(keyOf(fenAfter('1. e4'))), ['e5']);
  assert.deepEqual(b.ours.get(keyOf(fenAfter('1. e4 e5 2. Nc3'))), ['Nf6']);
  // White's moves are theirs: the start goes on, and none of them is a move of ours.
  assert.ok(b.goesOn.has(keyOf(makeFen(Chess.default().toSetup()))));
  assert.equal(b.ours.get(keyOf(makeFen(Chess.default().toSetup()))), undefined);
  // The White chapter's 3. Bb5 is not in it: our 2... Nc6 ends the line.
  assert.ok(!b.goesOn.has(keyOf(fenAfter('1. e4 e5 2. Nf3 Nc6'))));
  assert.equal(bookFrom([white, black], white).side, 'white');
  // The chapter it is asked by comes first: its move is the main one where another chapter has the position too.
  const other = chapter('1. e4 c5', 'b2', 'black');
  assert.deepEqual(bookFrom([black, other], other).ours.get(keyOf(fenAfter('1. e4'))), ['c5', 'e5']);
});

test('gamesScore: White\'s points for White, the rest for Black', () => {
  const g = { total: 100, white: 60, draws: 10 };
  assert.ok(Math.abs(gamesScore(g, 'white') - 0.65) < 1e-12);
  assert.ok(Math.abs(gamesScore(g, 'black') - 0.35) < 1e-12);
});

test('playGame with a Black book: White\'s moves drawn, ours from the book, the judge and Maia\'s value scored for Black', async () => {
  const c = chapter('1. e4 e5 2. Nf3 Nc6', 'b1', 'black');
  const start = { fen: makeFen(Chess.default().toSetup()), before: [] };
  const all = (san: string): GamesAt => ({ total: 100, white: 50, draws: 0, black: 50, moves: [{ san, games: 100 }] });
  const p = fakes({ games: { [keyOf(start.fen)]: all('e4'), [keyOf(fenAfter('1. e4 e5'))]: all('Nf3') }, judge: 0.7, value: 0.4 });
  const g = await playGame(start, bookFrom([c], c), 1, S, p);
  assert.deepEqual(g.sans.slice(0, 4), ['e4', 'e5', 'Nf3', 'Nc6']);
  assert.equal(g.book, 4);
  assert.equal(g.left, 'line end');
  // The judge gives White 0.7; it is White's move after 8 plies, so Maia's 0.4 is White's too.
  assert.ok(Math.abs(g.score - 0.3) < 1e-12);
  assert.ok(Math.abs(g.maiaScore! - 0.6) < 1e-12);
  // A mate of White's is our loss.
  const m = chapter('1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6', 'b2', 'black');
  const line = ['', '1. e4 e5', '1. e4 e5 2. Qh5 Nc6', '1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6'];
  const book = bookFrom([m], m);
  book.goesOn.add(keyOf(fenAfter(line[3]!)));
  const lost = await playGame(start, book, 1, S, fakes({ games: Object.fromEntries(line.map((l, i) => [keyOf(fenAfter(l)), all(['e4', 'Qh5', 'Bc4', 'Qxf7#'][i]!)])) }));
  assert.equal(lost.ending, 'mate');
  assert.equal(lost.score, 0);
});

test('playGame without a book: `side` says whose score it is, and whose rating is the opponent\'s', async () => {
  const start = { fen: makeFen(Chess.default().toSetup()), before: [] };
  assert.equal((await playGame(start, undefined, 1, S, fakes({ judge: 0.7 }))).score, 0.7);
  const asked: { side: string; elo: number }[] = [];
  const base = fakes({ judge: 0.7 });
  const p: Players = { ...base, maia: async (pos, elo, before) => (asked.push({ side: pos.turn, elo }), base.maia(pos, elo, before)) };
  const g = await playGame(start, undefined, 1, { ...S, side: 'black', elo: 2400, theirElo: 1200 }, p);
  assert.ok(Math.abs(g.score - 0.3) < 1e-12);
  assert.ok(asked.slice(0, -1).every((a) => a.elo === (a.side === 'black' ? 2400 : 1200)));
});

test('findRoots for Black: White\'s first moves by the games\' shares, a root where Black\'s moves differ', async () => {
  const a = chapter('1. e4 e5 (1. d4 d5) 2. Nf3 Nc6', 'a', 'black');
  const b = chapter('1. e4 e5 (1. d4 d5) 2. Nf3 d6', 'b', 'black');
  const games: Record<string, GamesAt> = {
    [keyOf(makeFen(Chess.default().toSetup()))]: { total: 100, white: 50, draws: 0, black: 50, moves: [{ san: 'e4', games: 60 }, { san: 'd4', games: 40 }] },
    [keyOf(fenAfter('1. e4 e5'))]: { total: 100, white: 50, draws: 0, black: 50, moves: [{ san: 'Nf3', games: 50 }, { san: 'Bc4', games: 50 }] },
  };
  const w = await findRoots([bookFrom([a], a), bookFrom([b], b)], Chess.default(), fakes({ games }), { elo: 2000, minGames: 20, minReach: 0 });
  assert.deepEqual(w.roots.map((r) => [r.line, r.moves]), [['1. e4 e5 2. Nf3', [['Nc6'], ['d6']]]]);
  assert.ok(Math.abs(w.roots[0]!.reach - 0.3) < 1e-12);
});

test('simrun.ts: systems drilled from different sides are refused; a report on a Black chapter names Black\'s side in its games', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-simrun-'));
  try {
    const script = new URL('../../../scripts/audit/simrun.ts', import.meta.url).pathname;
    const env = { ...process.env, LICHESS_TOKEN: '', REPWORKS_EXPLORER: '' };
    const sim = (...args: string[]) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env });
    for (const side of ['white', 'black']) {
      const at = join(dir, side, 'studies', 'Study001');
      mkdirSync(at, { recursive: true });
      writeFileSync(join(at, 'study.json'), `${JSON.stringify({ format: 1, id: 'Study001', name: 'Test', kind: 'repertoire', chapters: ['chMain01'] })}\n`);
      writeFileSync(join(at, 'chMain01.pgn'), `[Event "Test: Main"]\n[Result "*"]\n[StudyName "Test"]\n[ChapterName "Main"]\n[Orientation "${side}"]\n\n1. e4 e5 2. Nf3 Nc6 *\n`);
    }
    const mixed = sim('roots', '--system', `A=${join(dir, 'white')}`, '--system', `B=${join(dir, 'black')}`, '--study', 'Study001', '--chapter', 'Main', '--cache', join(dir, 'cache'), '--out', join(dir, 'x.json'));
    assert.equal(mixed.status, 2, mixed.stdout + mixed.stderr);
    assert.ok(mixed.stderr.includes("the systems' chapters are drilled from different sides: A white, B black"), mixed.stderr);

    const fen = fenAfter('1. e4');
    const root = { key: keyOf(fen), fen, line: '1. e4', before: [], reach: 0.5, moves: [['e5'], ['c5']] };
    const rec = (system: string, seed: number, san: string): Rec => ({ label: 'main', root: root.key, system, i: seed, seed, sans: [san, 'Nf3'], book: 2, left: 'line end', maiaInBook: 0, ending: 'judged', score: 0.25, judge: '+1.00', maiaScore: 0.4 });
    writeFileSync(join(dir, 'games.jsonl'), ['A', 'B'].flatMap((s) => [1, 2, 3, 4, 5].map((i) => JSON.stringify(rec(s, i, s === 'A' ? 'e5' : 'c5')))).join('\n') + '\n');
    const report = (side?: string) => {
      writeFileSync(join(dir, 'roots.json'), JSON.stringify({ ...(side ? { side } : {}), systems: [{ name: 'A', where: 'a' }, { name: 'B', where: 'b' }], explorer: 'none', roots: [root] }));
      const r = sim('report', '--roots', join(dir, 'roots.json'), '--games', join(dir, 'games.jsonl'), '--cache', join(dir, 'cache'), '--pgn', join(dir, 'pgn'), '--out', join(dir, 'report.md'));
      assert.equal(r.status, 0, r.stdout + r.stderr);
      return readFileSync(join(dir, 'pgn', 'worst-A.pgn'), 'utf8');
    };
    assert.ok(report('black').includes('[White "games\' shares, Maia"]\n[Black "A (book), Maia"]'));
    assert.ok(report().includes('[White "A (book), Maia"]\n[Black "games\' shares, Maia"]'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
