// Puzzles mined from games (scripts/audit/puzzles.ts, PLAN.md §5.298): Lichess's puzzler rules on made-up games with a
// fake engine (a table of scores and lines by position), the refusals, the themes on small set positions, the rating
// fit and the ids. No Stockfish, no Maia.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import type { Score } from '../../../src/core/engine/uci.ts';
import { positionKeyOf } from '../../../src/core/chess/positionKey.ts';
import { appFile, branchesOf, candidate, features, matesInOne, solve, fitRating, materialDiff, onlyMove, onlyRecapture, povCp, puzzleId, puzzlesOf, ratingOf, solveChance, stdUci, themesOf, type EngineLine, type PuzzleEngine } from '../../../scripts/audit/puzzles.ts';

const pos = (fen: string) => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
const key = (fen: string) => positionKeyOf(pos(fen));

/** A game from a FEN: its positions and its moves as UCI. */
function game(fen: string, sans: string[]): { fens: string[]; ucis: string[] } {
  const p = pos(fen);
  const fens = [makeFen(p.toSetup())];
  const ucis: string[] = [];
  for (const san of sans) {
    const m = parseSan(p, san)!;
    assert.ok(m, `${san} in ${makeFen(p.toSetup())}`);
    ucis.push(stdUci(p, m));
    p.play(m);
    fens.push(makeFen(p.toSetup()));
  }
  return { fens, ucis };
}

/** A fake engine: scans and lines by position key; a position not listed scans 0 and has no lines. Counts its searches. */
function fake(scans: Record<string, Score>, lines: Record<string, EngineLine[]>): PuzzleEngine & { searched: number } {
  const e = {
    searched: 0,
    scan: async (fen: string) => scans[key(fen)] ?? { cp: 0 },
    best: async (fen: string, n: number) => {
      e.searched++;
      return (lines[key(fen)] ?? []).slice(0, n);
    },
  };
  return e;
}

test('a mate in one after a blunder: found, the solver\'s position, the mistake before it, one move', async () => {
  const start = makeFen(Chess.default().toSetup());
  const g = game(start, ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6']);
  const e = fake({ [key(g.fens[5]!)]: { cp: 30 }, [key(g.fens[6]!)]: { mate: 1 } }, { [key(g.fens[6]!)]: [{ score: { mate: 1 }, move: 'h5f7' }, { score: { cp: 40 }, move: 'h5e5' }] });
  const s = await puzzlesOf(g.fens, g.ucis, e);
  assert.equal(s.found.length, 1);
  const p = s.found[0]!;
  assert.equal(p.kind, 'mate');
  assert.equal(p.solver, 'white');
  assert.equal(p.ply, 6);
  assert.equal(p.previousSan, 'Nf6');
  assert.equal(p.previousMove, 'g8f6');
  assert.equal(p.fen, g.fens[6]);
  assert.deepEqual(p.moves, ['h5f7']);
  assert.deepEqual(p.sans, ['Qxf7#']);
  const t = themesOf(p.fen, p.moves, p.kind, p.endCp, p.previousMove);
  assert.ok(t.includes('mate') && t.includes('mateIn1') && t.includes('oneMove'), t.join(' '));
});

// Black's king walks into a knight fork: 1... Ke8 2. Nc7+ Kd7 3. Nxa8.
const FORK = 'r7/4k3/8/1N6/8/8/8/4K3 b - - 0 1';
function forkLines(nxa8Only: boolean): { g: ReturnType<typeof game>; scans: Record<string, Score>; lines: Record<string, EngineLine[]> } {
  const g = game(FORK, ['Ke8']);
  const after = (sans: string[]) => game(g.fens[1]!, sans).fens.at(-1)!;
  return {
    g,
    scans: { [key(g.fens[0]!)]: { cp: -150 }, [key(g.fens[1]!)]: { cp: 500 } },
    lines: {
      [key(g.fens[1]!)]: [{ score: { cp: 500 }, move: 'b5c7' }, { score: { cp: -150 }, move: 'e1d2' }],
      [key(after(['Nc7+']))]: [{ score: { cp: 500 }, move: 'e8d7' }],
      [key(after(['Nc7+', 'Kd7']))]: [{ score: { cp: 500 }, move: 'c7a8' }, { score: { cp: nxa8Only ? -200 : 450 }, move: 'e1d2' }],
      [key(after(['Nc7+', 'Kd7', 'Nxa8']))]: [{ score: { cp: 480 }, move: 'd7c8' }],
      [key(after(['Nc7+', 'Kd7', 'Nxa8', 'Kc8']))]: [{ score: { cp: 480 }, move: 'a8b6' }, { score: { cp: 470 }, move: 'e1d2' }],
    },
  };
}

test('a fork: each solver move an only move, the line ends where the gain is secured, the trailing reply trimmed', async () => {
  const { g, scans, lines } = forkLines(true);
  const s = await puzzlesOf(g.fens, g.ucis, fake(scans, lines));
  assert.equal(s.found.length, 1);
  const p = s.found[0]!;
  assert.equal(p.kind, 'advantage');
  assert.deepEqual(p.sans, ['Nc7+', 'Kd7', 'Nxa8']);
  assert.deepEqual(p.moves, ['b5c7', 'e8d7', 'c7a8']);
  assert.equal(p.endCp, 500);
  const t = themesOf(p.fen, p.moves, p.kind, p.endCp, p.previousMove);
  assert.ok(t.includes('fork') && t.includes('short') && t.includes('advantage'), t.join(' '));
});

test('one move of the solver that is no mate is no puzzle (a material grab); a second move that is no only move ends the line', async () => {
  const { g, scans, lines } = forkLines(false);
  const s = await puzzlesOf(g.fens, g.ucis, fake(scans, lines));
  assert.equal(s.found.length, 0);
  assert.equal(s.refused['one move'], 1);
});

test('a position met again in another game is solved once (the probe is shared)', async () => {
  const { g, scans, lines } = forkLines(true);
  const e = fake(scans, lines);
  const probe = new Map();
  await puzzlesOf(g.fens, g.ucis, e, undefined, probe);
  const once = e.searched;
  const again = await puzzlesOf(g.fens, g.ucis, e, undefined, probe);
  assert.equal(e.searched, once);
  assert.equal(again.found.length, 1);
  assert.equal(again.probed, 0);
});

test('branchesOf: a likely mistake tried beside the game\'s own move makes the puzzle, with its chance; the game\'s move is not tried again', async () => {
  const { scans, lines } = forkLines(true);
  // The game itself plays 1... Kf6 (no puzzle); Maia's alternatives at that position are Kf6 (the game's) and Ke8.
  const g = game(FORK, ['Kf6']);
  const asked: number[] = [];
  const s = await branchesOf(g.fens, g.ucis, 'black', async (_fen, i) => (asked.push(i), [{ uci: 'e7f6', p: 0.5 }, { uci: 'e7e8', p: 0.2 }]), fake(scans, lines));
  assert.deepEqual(asked, [0]);
  assert.equal(s.tried, 1);
  assert.equal(s.found.length, 1);
  assert.equal(s.found[0]!.previousSan, 'Ke8');
  assert.equal(s.found[0]!.chance, 0.2);
  assert.deepEqual(s.found[0]!.sans, ['Nc7+', 'Kd7', 'Nxa8']);
  // Where the other side is already winning, nothing is tried.
  const won = await branchesOf(g.fens, g.ucis, 'black', async () => [{ uci: 'e7e8', p: 0.2 }], fake({ ...scans, [key(FORK)]: { cp: 400 } }, lines));
  assert.equal(won.tried, 0);
});

test('candidate: too winning before, already up in material, no jump, under the clear bar without being down material', () => {
  const p = pos(FORK.replace(' b ', ' w '));
  // White (down the exchange) jumps from -150 to +500: a candidate.
  assert.deepEqual(candidate(p, { cp: -150 }, { cp: 500 }), { kind: 'advantage' });
  assert.deepEqual(candidate(p, { cp: 350 }, { cp: 900 }), { skip: 'too winning' });
  assert.deepEqual(candidate(p, { cp: 100 }, { cp: 250 }), { skip: 'no jump' });
  // A mate after the jump is a mate candidate; without the jump it is none.
  assert.deepEqual(candidate(p, { cp: 0 }, { mate: 3 }), { kind: 'mate' });
  assert.deepEqual(candidate(p, { cp: 280 }, { mate: 3 }), { skip: 'no jump' });
  // Up in material (White a rook against a knight): no puzzle, whatever the jump.
  const up = pos('n7/4k3/8/1R6/8/8/8/4K3 w - - 0 1');
  assert.equal(materialDiff(up, 'white'), 2);
  assert.deepEqual(candidate(up, { cp: -100 }, { cp: 700 }), { skip: 'up in material' });
  // Level material and only +300: not clear.
  const level = pos('n7/4k3/8/1N6/8/8/8/4K3 w - - 0 1');
  assert.deepEqual(candidate(level, { cp: -200 }, { cp: 300 }), { skip: 'not clear' });
});

test('onlyMove: no second move, a mate in one the second move does not match, or the best 35 points of win chance above the second', () => {
  assert.ok(onlyMove([{ score: { cp: 300 }, move: 'a' }], 'white'));
  // A mate in one: only where the second move does not win as well (lichess-puzzler's is_valid_mate_in_one); two mates
  // in one: the best move that does not mate decides, asked again ('mates').
  assert.equal(onlyMove([{ score: { mate: 1 }, move: 'a' }, { score: { mate: 1 }, move: 'b' }], 'white'), 'mates');
  assert.equal(onlyMove([{ score: { mate: 1 }, move: 'a' }, { score: { cp: 100 }, move: 'b' }], 'white'), true);
  assert.equal(onlyMove([{ score: { mate: 1 }, move: 'a' }, { score: { cp: 900 }, move: 'b' }], 'white'), false);
  assert.ok(onlyMove([{ score: { cp: 500 }, move: 'a' }, { score: { cp: -100 }, move: 'b' }], 'white'));
  assert.ok(!onlyMove([{ score: { cp: 400 }, move: 'a' }, { score: { cp: 0 }, move: 'b' }], 'white'));
  // From Black's side, the scores are White's.
  assert.ok(onlyMove([{ score: { cp: -500 }, move: 'a' }, { score: { cp: 100 }, move: 'b' }], 'black'));
  assert.ok(!onlyMove([{ score: { mate: 3 }, move: 'a' }, { score: { mate: 5 }, move: 'b' }], 'white'));
  assert.equal(povCp({ mate: -2 }, 'black'), 99_998);
});

test('onlyRecapture: taking back on the square the mistake landed on, and winning no more after it', () => {
  // Black's queen took on e5 (defended by d4); dxe5 takes it back and the line wins nothing more.
  const start = pos('4k3/8/8/4q3/8/8/8/4K3 w - - 0 1');
  const p = pos('4k3/8/8/4q3/3P4/8/8/4K3 w - - 0 1');
  assert.ok(onlyRecapture(p, { kind: 'advantage', moves: ['d4e5', 'e8d7', 'e1d2'], sans: [], end: { cp: 900 } }, 'e5'));
  // On another square it is no recapture.
  assert.ok(!onlyRecapture(p, { kind: 'advantage', moves: ['d4e5', 'e8d7', 'e1d2'], sans: [], end: { cp: 900 } }, 'd5'));
  void start;
});

test('themes: back-rank mate, smothered mate, skewer, discovered attack', () => {
  const back = themesOf('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', ['a1a8'], 'mate', 99_999);
  assert.ok(back.includes('backRankMate') && back.includes('mateIn1') && back.includes('kingsideAttack'), back.join(' '));
  const smothered = themesOf('6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1', ['g5f7'], 'mate', 99_999);
  assert.ok(smothered.includes('smotheredMate'), smothered.join(' '));
  const skewer = themesOf('4q3/8/4k3/8/8/8/8/KR6 w - - 0 1', ['b1e1', 'e6d6', 'e1e8'], 'advantage', 900);
  assert.ok(skewer.includes('skewer') && skewer.includes('crushing'), skewer.join(' '));
  const disc = themesOf('6k1/7q/8/8/8/3N4/8/1B4K1 w - - 0 1', ['d3e5', 'g8f8', 'b1h7'], 'advantage', 900);
  assert.ok(disc.includes('discoveredAttack'), disc.join(' '));
  assert.ok(!back.includes('fork'));
});

test('stdUci writes castling as Lichess does (e1g1)', () => {
  const p = pos('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  assert.equal(stdUci(p, parseSan(p, 'O-O')!), 'e1g1');
  assert.equal(stdUci(p, parseSan(p, 'O-O-O')!), 'e1c1');
  const q = pos('8/P7/8/8/8/8/8/k6K w - - 0 1');
  assert.equal(stdUci(q, parseSan(q, 'a8=N')!), 'a7a8n');
});

test('difficulty: the chance of the whole line, the features, and a least-squares fit that recovers a linear rule', () => {
  assert.equal(solveChance([0.5, 0.4]), 0.2);
  const f = features([{ elo: 1500, probs: [0.5, 0.5] }, { elo: 2000, probs: [0.5, 0.5] }]);
  assert.ok(Math.abs(f.first) < 1e-9);
  assert.equal(f.moves, 2);
  const rows = Array.from({ length: 40 }, (_, i) => {
    const ff = { first: Math.sin(i), rest: Math.cos(i * 1.7), moves: 1 + (i % 4) };
    return { f: ff, rating: 1500 - 200 * ff.first + 50 * ff.rest + 30 * ff.moves };
  });
  const fit = fitRating(rows);
  assert.ok(Math.abs(fit.a - 1500) < 1e-6 && Math.abs(fit.b + 200) < 1e-6 && Math.abs(fit.c - 50) < 1e-6 && Math.abs(fit.d - 30) < 1e-6, JSON.stringify(fit));
  assert.ok(fit.r > 0.999 && fit.mae < 1e-6);
  assert.equal(ratingOf({ first: 0, rest: 0, moves: 2 }, fit), 1560);
});

test('ids: sim- and eight hex, the same for the same position and move, apart from Lichess\'s five-character ids', () => {
  const a = puzzleId(FORK.replace(' b ', ' w '), 'b5c7');
  assert.match(a, /^sim-[0-9a-f]{8}$/);
  assert.equal(a, puzzleId(FORK.replace(' b ', ' w ').replace(' 0 1', ' 7 30'), 'b5c7'));
  assert.notEqual(a, puzzleId(FORK.replace(' b ', ' w '), 'e1d2'));
  assert.doesNotMatch(a, /^[A-Za-z0-9]{5}$/);
});

test('themes: a fork with check whose second move takes the piece is a fork, not a trapped piece', () => {
  const t = themesOf('r7/4k3/8/1N6/8/8/8/4K3 w - - 0 1'.replace('4k3', '8').replace('r7', 'r3k3'), ['b5c7', 'e8d7', 'c7a8'], 'advantage', 500);
  assert.ok(t.includes('fork'), t.join(' '));
  assert.ok(!t.includes('trappedPiece'), t.join(' '));
});

test('a mate in one with two mating moves is a puzzle only where the best move that does not mate wins nothing much', async () => {
  // Ra8# and Qd8# both mate in one; the best move that does not mate is +0.5 (a puzzle) or +9 (none).
  const fen = '6k1/5ppp/8/8/8/8/3Q4/R5K1 w - - 0 1';
  const two = [{ score: { mate: 1 }, move: 'a1a8' }, { score: { mate: 1 }, move: 'd2d8' }];
  const quiet = fake({}, { [key(fen)]: [...two, { score: { cp: 50 }, move: 'g1h1' }] });
  const s = await solve(fen, 'mate', quiet);
  assert.ok(!('refused' in s), JSON.stringify(s));
  const loud = fake({}, { [key(fen)]: [...two, { score: { cp: 900 }, move: 'd2d7' }] });
  assert.deepEqual(await solve(fen, 'mate', loud), { refused: 'no line' });
  assert.equal(matesInOne(pos(fen)), 2);
});

test('app-export (§5.299): both colours as "w"/"b", the anchors checked against the chapter as it stands, the rest dropped with why', async () => {
  const { parseMinedPuzzles } = await import('../../../src/core/puzzles/mined.ts');
  const keyA = 'rnbqkbnr/pppppppp/8/8/8/2N5/PPPPPPPP/R1BQKBNR b KQkq -';
  const keyGone = 'rnbqkbnr/pppppppp/8/8/6P1/2N5/PPPPPP1P/R1BQKBNR b KQkq -';
  const white = { id: 'sim-0a1b2c3d', fen: '6k1/5ppp/8/8/8/8/3n1PPP/R5K1 w - - 1 30', moves: ['a1a8'], previousFen: '6k1/5ppp/8/8/8/1n6/5PPP/R5K1 b - - 0 29', previousMove: 'b3d2', rating: 1049.6, themes: ['mate', 'mateIn1'], solver: 'white' as const, anchor: { key: keyA }, source: { ply: 58 } };
  const black = { id: 'sim-4e5f6a7b', fen: 'r5k1/5ppp/8/8/8/8/5PPP/6K1 b - - 1 30', moves: ['a8a1'], previousFen: 'r5k1/5ppp/8/8/8/8/5PPP/7K w - - 0 30', previousMove: 'h1g1', rating: 1100, themes: ['mate'], solver: 'black' as const, anchor: { key: keyA } };
  const { file, dropped } = appFile(
    [white, black, white, { ...white, id: 'sim-11111111', anchor: { key: keyGone } }, { ...white, id: 'sim-22222222', anchor: null }, { ...black, id: 'sim-33333333', solver: 'white' as const }],
    { study: 'Rep1Jobv', batch: 'puzzles-test', chapter: 'Ch1Jobav', keys: new Set([keyA]) },
  );
  assert.deepEqual(
    file.puzzles.map((p) => [p.id, p.color, p.anchor === keyA, p.chapter, p.ply, p.rating]),
    [
      ['sim-0a1b2c3d', 'w', true, 'Ch1Jobav', 58, 1050],
      // No ply in the source: the game's ply from the position's move number.
      ['sim-4e5f6a7b', 'b', true, 'Ch1Jobav', 59, 1100],
    ],
  );
  assert.deepEqual(dropped, [
    { id: 'sim-11111111', why: `its anchor ${keyGone} is no longer a position of the chapter` },
    { id: 'sim-22222222', why: 'no anchor: its game passed no position of the tree' },
    { id: 'sim-33333333', why: 'white solves but the position has Black to move' },
  ]);
  // The app reads what it writes, every puzzle.
  const read = parseMinedPuzzles(JSON.stringify(file), 'Rep1Jobv');
  assert.ok(read.ok);
  assert.equal(read.value.puzzles.length, 2);
  assert.deepEqual(read.value.problems, []);
  assert.deepEqual(Object.keys(file), ['version', 'study', 'batch', 'puzzles']);
  assert.deepEqual(Object.keys(file.puzzles[0]!), ['id', 'fen', 'moves', 'previousFen', 'previousMove', 'rating', 'themes', 'color', 'anchor', 'chapter', 'ply']);
});
