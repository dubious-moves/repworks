// The faults the first live run of `audit.ts grow` found on the owner's PC (the batch h4-plan-2026-12-16, its report's
// section 6; PLAN.md §5.289), each with the case that showed it. The positions are the batch's own (his 1. Nc3
// repertoire, which may be quoted here: DECISIONS.md, 2026-11-28), the numbers its calls.json's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reusablePool, type Engines } from '../../../scripts/audit/engine.ts';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { positionKeyOf } from '../../../src/core/chess/positionKey.ts';
import type { CompactExplorer } from '../../../src/core/explorer/providers.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import type { Chapter } from '../../../src/core/study/model.ts';
import { chooseMove, growSettings, newTree, positionAt, readReplies, type ChooseIn, type Row } from '../../../scripts/audit/grow.ts';
import { lineEnds, spreadOf, spreadText } from '../../../scripts/audit/growrun.ts';
import { sansOf } from '../../../scripts/audit/study.ts';
import { bandCellText, bandOrderText, bandText, compareTable, parseBands, THIN_GAMES, type DecisionCell, type SystemColumn } from '../../../scripts/audit/compare.ts';
import { eloRead, eloText } from '../../../scripts/audit/equalelo.ts';
import { disagreeText, gamesDisagree, type GamesCandidate } from '../../../scripts/audit/moves.ts';
import type { PracticalRead } from '../../../scripts/audit/moves.ts';
import { ENDS_DEFAULT, endRows, endRowText } from '../../../scripts/audit/ends.ts';

function chapterFrom(movetext: string): Chapter {
  const parsed = parseChapterFile(`[Event "T: C"]\n[StudyName "T"]\n[ChapterName "C"]\n[Orientation "white"]\n\n${movetext}\n`, 'ch');
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.chapter;
}

test('a pool quit between a command\'s steps is made again when a later step asks, its counts kept (the sf19 pool grow quit after its first loop)', async () => {
  let made = 0;
  const fake = (): Engines => {
    made++;
    let quit = false;
    let searched = 0;
    return {
      name: () => Promise.resolve('fake'),
      search: () => {
        if (quit) return Promise.reject(new Error('the sf19 engines were quit: no more searches'));
        searched++;
        return Promise.resolve([]);
      },
      counts: () => ({ cached: 1, searched }),
      quit: () => {
        quit = true;
      },
    };
  };
  const pool = reusablePool(fake);
  assert.equal(made, 0, 'made when first asked');
  await pool.get().search({ fen: 'x', nodes: 1 });
  pool.quit();
  await pool.get().search({ fen: 'x', nodes: 1 });
  await pool.get().search({ fen: 'x', nodes: 1 });
  assert.equal(made, 2);
  assert.deepEqual(pool.counts(), { cached: 2, searched: 3 }, 'over both pools');
  pool.quit();
  pool.quit();
  assert.deepEqual(pool.counts(), { cached: 2, searched: 3 });
});

/* ------------------------------------------------------------------ the rules of a choice (report section 6, step 2) */

/** Rows as calls.json's numbers give them: [san, value, games, ChessDB (centipawns, ours)]. */
type R = [string, number, number, number?];
const rows = (list: readonly R[]): Row[] => list.map(([san, value, games, cdb]) => ({ san, value, said: value, games, ...(cdb !== undefined ? { cdb } : {}) }));
const sf = (o: Record<string, number>) => new Map(Object.entries(o));
/** chooseMove driven as the command drives it, every need given from the fixture. */
function choose(o: ChooseIn, give: { rows7: Row[]; sf: Record<string, number> }) {
  let input = { ...o };
  const asked: string[] = [];
  for (let i = 0; i < 6; i++) {
    const res = chooseMove(input);
    if ('chosen' in res) return { ...res.chosen, asked };
    if (res.needs.d5) throw new Error(`asked d5 ${res.needs.d5.join(',')}`);
    if (res.needs.d7) {
      asked.push(`d7 ${res.needs.d7.join(',')}`);
      input = { ...input, rows7: res.needs.d7.map((san) => give.rows7.find((r) => r.san === san) ?? { san, games: 0, short: 'not in the fixture' }) };
    }
    if (res.needs.sf) {
      asked.push(`sf ${res.needs.sf.join(',')}`);
      input = { ...input, sf: sf({ ...Object.fromEntries(res.needs.sf.map((m) => [m, 0])), ...give.sf }) };
    }
  }
  throw new Error('chooseMove kept asking');
}

test('a plan move that is Practical\'s own top is the plan move, not the siblings\' move (H2, 7. h4 Qd6 8. Qxd6)', () => {
  // H2 at 1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 Bxf4 6. Qxf4 O-O 7. h4 Qd6: --prefer Qxd6 (d7 57.8, the top) gave way
  // to the siblings' 8. h5 (55.5). Depth 5's rows and ChessDB as calls-H2-d1.json; the Stockfish numbers of the rows made up
  // where the report gives only the screen's (h5 +0.39, Nf3 +0.31): neither engine has a row 0.30 above Qxd6.
  const at = '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 Bxf4 6. Qxf4 O-O 7. h4 Qd6';
  const rows5 = rows([['Nge2', 55.5, 3, 19], ['Qxd6', 55.2, 26, 23], ['Nf3', 54.9, 0, 21], ['h5', 54.7, 3, 28], ['Qf3', 53.3, 32, -18], ['Qg5', 52.4, 0]]);
  const give = { rows7: rows([['Qxd6', 57.8, 26, 23], ['h5', 55.5, 3, 28], ['Nge2', 55.3, 3, 19], ['Nf3', 55.0, 0, 21]]), sf: { Qxd6: 25, h5: 39, Nge2: 20, Nf3: 31 } };
  const prefer = { move: 'Qxd6', reason: 'The queen trade, measured in H2.' };
  const sibling = { move: 'h5', text: `8... Nbd7 and 8... c5 at ${at}` };
  const got = choose({ rows5, prefer, sibling }, give);
  assert.equal(got.move, 'Qxd6');
  assert.equal(got.rule, 'the plan move', 'the row names the plan');
  assert.match(got.why, /^The queen trade, measured in H2\. Practical d7: Qxd6 57\.8, the top/);
  assert.ok(got.flags.includes('SIBLING DIFFERS'), 'our move is not the siblings\': its comment says why');
  // A transposition that is the top is not given up for the siblings' move either.
  const t = choose({ rows5, sibling, transposes: [{ move: 'Qxd6', to: 'a line we play' }] }, give);
  assert.deepEqual([t.move, t.rule], ['Qxd6', 'a transposition']);
  // With an engine clearly for a row near the top over it, the plan move gives way.
  const against = choose({ rows5, prefer }, { ...give, sf: { ...give.sf, h5: 70 } });
  assert.notEqual(against.rule, 'the plan move');
});

test('an edge on a handful of games gives way to the best row on 20+ games within 3 of the top, never over a plan move (H1, 7. Nf3 b6 and 7... c5)', () => {
  // 1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 Bxf4 6. Qxf4 O-O 7. Nf3 b6 (calls-H1-d1.json): the old rule took 8. Bd3
  // (55.9, 108 games) over the top O-O-O (63.2, 9 games), passing over h4 (62.6, 14) and g4 (62.6, 20) that both engines
  // preferred to Bd3. Ne5's depth 7 and the Stockfish numbers of h4, O-O-O and Ne5 made up where the report gives none.
  const b6 = choose(
    { rows5: rows([['O-O-O', 62.0, 9, 60], ['h4', 61.5, 14, 42], ['g4', 61.2, 20, 59], ['Ne5', 59.1, 22, 24], ['Nb5', 58.5, 38, -6], ['Bd3', 56.0, 108, 4], ['Be2', 54.5, 60], ['h3', 53.9, 40]]) },
    { rows7: rows([['O-O-O', 63.2, 9, 60], ['h4', 62.6, 14, 42], ['g4', 62.6, 20, 59], ['Ne5', 60.0, 22, 24], ['Bd3', 55.9, 108, 4]]), sf: { 'O-O-O': 59, h4: 53, g4: 77, Ne5: 30, Bd3: 11 } },
  );
  assert.equal(b6.rule, 'the data-backed move');
  // h4's 14 games are under the thin bar (20, the owner's word of 2026-12-16: "each reply has <20 games. So the win-rate
  // information isn't very trustworthy"): g4, on 20, is the row with games behind it.
  assert.equal(b6.move, 'g4');
  assert.ok(!b6.asked.some((a) => a.includes('Bd3')), 'Bd3, 6.0 under at depth 5, is no contender: rows on 10+ games are near the top');
  assert.match(b6.why, /O-O-O's edge rests on 9 game\(s\).*the best row on 20 or more games within 3 of the top/);
  // 7... c5: h4, the plan move, is the top itself (63.2 on 9 games): it stands.
  const c5 = choose(
    { rows5: rows([['g4', 61.6, 22, 19], ['h4', 59.8, 9, 53], ['dxc5', 59.7, 62, 0], ['O-O-O', 58.4, 32, -18], ['Be2', 56.1, 19, 2]]), prefer: { move: 'h4', reason: 'His line: 7... c5 8. h4 Nc6 9. h5 h6 10. O-O-O.' } },
    { rows7: rows([['h4', 63.2, 9, 53], ['dxc5', 62.5, 62, 0], ['g4', 62.0, 22, 19], ['O-O-O', 59.0, 32, -18]]), sf: { h4: 61, dxc5: -7, g4: 45, 'O-O-O': 20 } },
  );
  assert.deepEqual([c5.move, c5.rule], ['h4', 'the plan move']);
  // No row on 10+ games within 3: the best on 50+ that neither engine has clearly below the top, his to weigh (ASK).
  const far = choose({ rows5: rows([['Bxb8', 66, 1, 20], ['Nxc5', 62, 2339, 25]]) }, { rows7: rows([['Bxb8', 66, 1, 20], ['Nxc5', 62, 2339, 25]]), sf: { Bxb8: 10, Nxc5: 15 } });
  assert.deepEqual([far.move, far.rule], ['Nxc5', 'the data-backed move']);
  assert.ok(far.flags.includes('ASK'));
  // The ASK compared the top with itself ("ChessDB O-O-O +0.60 against O-O-O +0.60"): each move against the other now.
  assert.match(far.why, /ChessDB Nxc5 \+0\.25 against Bxb8 \+0\.20, Stockfish 19 \+0\.15 against \+0\.10/);
  assert.doesNotMatch(far.why, /ChessDB (\S+) \S+ against \1 /);
  // One the engines have clearly below the top is not taken: the top stands.
  const below = choose({ rows5: rows([['Bxb8', 66, 1, 90], ['Nxc5', 60, 2339, 25]]) }, { rows7: rows([['Bxb8', 66, 1, 90], ['Nxc5', 60, 2339, 25]]), sf: { Bxb8: 90, Nxc5: 15 } });
  assert.equal(below.move, 'Bxb8');
});

test('the engines decide: Practical\'s best of the rows they do not have clearly below their favourite (F, 5. e3 Bd6 6. Nge2)', () => {
  // F at 1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. f3 e6 5. e3 Bd6 (live-check/F's tree.json and calls.json): the engines are clearly
  // for g4 over the top h4, but Nge2 is 0.5 above g4 at depth 7 and neither engine has it 0.30 below g4. bf5's tree played Nge2.
  const got = choose(
    { rows5: rows([['Nge2', 58.4, 13170, -1], ['h4', 58.1, 759, -32], ['g4', 56.5, 18644, 1], ['Bxd6', 53.7, 5536, 0], ['Bg5', 53.6, 1917, -51], ['Bg3', 52.3, 1485, -26]]) },
    { rows7: rows([['h4', 58.8, 759, -32], ['Nge2', 58.7, 13170, -1], ['g4', 58.2, 18644, 1]]), sf: { Nge2: -13, h4: -36, g4: 5 } },
  );
  assert.deepEqual([got.move, got.rule, got.practical], ['Nge2', 'the engines decide', 'h4']);
  assert.match(got.why, /Both engines are clearly for g4 over h4 .*Practical's best is Nge2 \(58\.7 against g4 58\.2/);
  // With Nge2 clearly below g4 at one engine, g4 is taken as before.
  const below = choose(
    { rows5: rows([['Nge2', 58.4, 13170, -1], ['h4', 58.1, 759, -32], ['g4', 56.5, 18644, 1]]) },
    { rows7: rows([['h4', 58.8, 759, -32], ['Nge2', 58.7, 13170, -1], ['g4', 58.2, 18644, 1]]), sf: { Nge2: -30, h4: -36, g4: 5 } },
  );
  assert.equal(below.move, 'g4');
});

test('the words of a choice: a siblings\' move Practical does not read is said so, never "NaN under"; CLOSE only off the top or off a siblings\' move near it (F, 6. h4 h5 7. Bd3)', () => {
  // F at 1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. f3 e6 5. e3 Bb4 6. h4 h5 (live-check/F's calls.json): "g4 was NaN under at depth 5",
  // and CLOSE on Practical's top kept with a row within 3.
  const unvalued: Row = { san: 'g4', said: 33.4, unvalued: 0.7, short: 'UNVALUED 70%', games: 0 };
  const got = choose(
    { rows5: [...rows([['Bd3', 54.0, 483, 0], ['a3', 53.1, 41, -16], ['Qd2', 52.5, 97, -10], ['Ne2', 52.3, 132, -18], ['Be2', 50.7, 60]]), unvalued], sibling: { move: 'g4', text: '6... h6 and 6... Nbd7 at 1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. f3 e6 5. e3 Bb4 6. h4' } },
    { rows7: rows([['Bd3', 54.5, 483, 0], ['Ne2', 53.6, 132, -18], ['a3', 53.3, 41, -16], ['Qd2', 52.6, 97, -10]]), sf: { Bd3: 4, a3: -18, Qd2: -8, Ne2: -33 } },
  );
  assert.equal(got.move, 'Bd3');
  assert.doesNotMatch(got.why, /NaN/);
  assert.match(got.why, /g4 was 20\.6 under and not read \(UNVALUED 70%\) at depth 5/);
  assert.deepEqual(got.flags, ['SIBLING DIFFERS'], 'the top kept, the siblings\' move not near it: no CLOSE');
  // Taken off the top (the engines decide): CLOSE.
  const off = choose({ rows5: rows([['Nf3', 60, 5000, 20], ['Bd3', 58.5, 4000, 60]]) }, { rows7: rows([['Nf3', 60.5, 5000, 20], ['Bd3', 59, 4000, 60]]), sf: { Nf3: 10, Bd3: 55 } });
  assert.deepEqual([off.move, off.flags], ['Bd3', ['CLOSE']]);
  // The top kept while the siblings' move is within 3 of it (an engine against it): CLOSE, the batch reads it.
  const sib = choose({ rows5: rows([['Nf3', 60, 5000, 20], ['Bd3', 58.5, 4000, 25]]), sibling: { move: 'Bd3', text: 'x' } }, { rows7: rows([['Nf3', 60.5, 5000, 20], ['Bd3', 59, 4000, 25]]), sf: { Nf3: 50, Bd3: 5 } });
  assert.deepEqual([sib.move, sib.flags], ['Nf3', ['CLOSE', 'SIBLING DIFFERS']]);
});

/* ------------------------------------------------------------------ deep mode (the owner, 2026-12-16) */

test('deep mode: under the thin bar a reply\'s share is Maia\'s likelihood, marked; at or over it the games\'', () => {
  const s = growSettings({ floor: 1 / 1_000_000, deep: { thin: 20, maia: 'Maia test' } });
  const tree = newTree({ study: 's', chapter: 'c', system: 'H', root: sansOf('1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 Bxf4 6. Qxf4 O-O'), reach: 0.001, stamp: 'x' });
  const root = tree.nodes[tree.rootKey]!;
  root.chosen = { move: 'Nf3', rule: 'forced', why: '', numbers: '', flags: [] };
  const ex = (moves: Record<string, number>, total: number) => ({ total, white: total, draws: 0, black: 0, moves: Object.entries(moves).map(([san, n]) => ({ uci: '', san, white: n, draws: 0, black: 0 })) }) as unknown as CompactExplorer;
  const maia = [{ san: 'b6', prob: 0.4 }, { san: 'c5', prob: 0.3 }, { san: 'Nbd7', prob: 0.25 }, { san: 'a6', prob: 0.01 }];
  // 14 games after 7. Nf3 (his words: "after 7. Nf3 8. h4 each reply has <20 games"): Maia's shares, each reply marked.
  readReplies(tree, root, ex({ b6: 9, c5: 5 }, 14), s, maia);
  assert.deepEqual(root.replies!.map((r) => [r.san, r.share, r.games, r.by]), [['b6', 0.4, 9, 'maia'], ['c5', 0.3, 5, 'maia'], ['Nbd7', 0.25, 0, 'maia']], 'a6 under 2% is no reply');
  // 20 games or more: the games'.
  readReplies(tree, root, ex({ b6: 12, c5: 8 }, 20), s, maia);
  assert.deepEqual(root.replies!.map((r) => [r.san, r.share, r.by]), [['b6', 0.6, undefined], ['c5', 0.4, undefined]]);
  // Not in deep mode: Maia is never read, whatever the games.
  readReplies(tree, root, ex({ b6: 9, c5: 5 }, 14), growSettings({}), maia);
  assert.ok(root.replies!.every((r) => r.by === undefined));
});

test('deep mode: the line ends of an existing system by the same measure, and the floor they give', async () => {
  // Today's 7. g4 tree, made up: its replies after 7. g4 by the games (100 games), one deeper level by Maia (8 games).
  const ch = chapterFrom('1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 Bxf4 6. Qxf4 O-O 7. g4 c5 (7... Nfd7 8. h4 { transposes to 1. Nc3 }) 8. g5 Nfd7 9. h4 (9. Nf3) *');
  const key = (line: string) => positionKeyOf(positionAt(sansOf(line))!);
  const games = new Map([[key('1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 Bxf4 6. Qxf4 O-O 7. g4'), { total: 100, white: 50, draws: 0, black: 50, moves: [{ uci: '', san: 'c5', white: 30, draws: 0, black: 30 }, { uci: '', san: 'Nfd7', white: 20, draws: 0, black: 20 }] }]]);
  const asked: string[] = [];
  const ends = await lineEnds(ch, sansOf('1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 Bxf4 6. Qxf4 O-O 7. g4'), 0.01, {
    games: async (fen) => games.get(positionKeyOf(Chess.fromSetup(parseFen(fen).unwrap()).unwrap())) as unknown as CompactExplorer | undefined,
    likely: async (_fen, path) => {
      asked.push(path.join(' '));
      return [{ san: 'Nfd7', prob: 0.5 }];
    },
  }, 20);
  // 7... Nfd7 ends in a note: no end. 7... c5 (60% by the games) 8. g5 Nfd7 (50% by Maia): two ends, 9. h4 and 9. Nf3.
  assert.deepEqual(ends.map((e) => [e.line, +e.reach.toFixed(6), e.maia]), [['1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 Bxf4 6. Qxf4 O-O 7. g4 c5 8. g5 Nfd7 9. h4', 0.003, true], ['1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 Bxf4 6. Qxf4 O-O 7. g4 c5 8. g5 Nfd7 9. Nf3', 0.003, true]]);
  assert.equal(asked.length, 1, 'Maia asked where the games are thin, once');
  const s = spreadOf([0.003, 0.001, 0.0002, 0.00001]);
  assert.deepEqual(s && [s.n, s.lowest, s.median, s.highest], [4, 0.00001, 0.001, 0.003]);
  assert.match(spreadText(s), /^4 line end\(s\): lowest 1 in 100,000, .*median 1 in 1,000/);
});

test('compare: a win rate on under 20 games is marked THIN and read by nothing (the owner, 2026-12-16)', () => {
  const cell = (games: number, thinLeft?: number): DecisionCell => ({ move: 'h4', d5: 62, d7: 63, prepared: 62, gamesScore: 70, games, positions: 5, first: [{ n: 10, practical: { mean: 60, valued: 10, of: 10 }, prepared: { mean: 61, valued: 10, of: 10 }, games: { mean: 55, valued: 7, of: 10 }, ...(thinLeft ? { thinLeft } : {}) }] });
  const table = compareTable(['1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 Bxf4 6. Qxf4 O-O 7. Nf3 b6'], [{ name: 'Now', positions: 10, decisions: [cell(500)] }, { name: 'H1', positions: 12, decisions: [cell(14, 3)] }]);
  assert.match(table, /\| Prepared, our move in the games \(the explorer\) \| 62\.0, 70\.0% on 500 \| 62\.0, 70\.0% on 14 \(THIN: under 20 games, not read\) \|/);
  assert.match(table, /\| First 10: our move in the games \(positions on 20\+ games\) \| 55\.0% \(7 of 10\) \| 55\.0% \(7 of 10\); 3 THIN left out \|/);
  assert.equal(THIN_GAMES, 20);
});

/* ------------------------------------------------------------------ equal Elo (the owner, 2026-12-16, about 08:45 UTC) */

test('equal Elo: the score with the rating gap taken out, ELO where it leans on the gap, the source named', () => {
  // A move whose players outrate their opponents by 60: Lichess 58% on 1,000 games; the replies after it rated 1990.
  const child = (rating: number, total = 1000) => ({ total, white: 500, draws: 100, black: 400, moves: [{ uci: '', san: 'x', white: 500, draws: 100, black: 400, games: total, rating }] }) as unknown as CompactExplorer;
  const m = { uci: '', san: 'g4', white: 530, draws: 100, black: 370, games: 1000, rating: 2050 };
  const r = eloRead(m, child(1990), 'w')!;
  assert.ok(Math.abs(r.raw - 58) < 1e-9);
  assert.ok(r.equal! < 56 && r.equal! > 50, String(r.equal));
  assert.equal(Math.round(r.gap!), 60);
  assert.equal(r.elo, true, 'a 60-point gap on 1,000 games leans on the rating');
  assert.match(eloText(r), /^Lichess 58\.0% on 1,000, at equal Elo 5\d\.\d% \(its players \+60\) ELO$/);
  // Rated alike: no ELO; the same score.
  const even = eloRead(m, child(2050), 'w')!;
  assert.ok(Math.abs(even.equal! - 58) < 0.01 && !even.elo);
  // A small gap on few games: within the noise, no ELO.
  const few = eloRead({ ...m, white: 11, draws: 2, black: 7, games: 20 }, child(2010, 20), 'w')!;
  assert.ok(few.equal !== undefined && !few.elo, JSON.stringify(few));
  // No rating (a local index's answer): no number, said so.
  const local = eloRead({ uci: '', san: 'g4', white: 530, draws: 100, black: 370, games: 1000 }, child(1990), 'w')!;
  assert.equal(local.equal, undefined);
  assert.match(eloText(local), /equal Elo not available \(no rating\)/);
  assert.match(eloText(undefined, 'no LICHESS_TOKEN, nothing cached'), /^equal Elo not available \(no LICHESS_TOKEN, nothing cached\)$/);
  // For Black: the mover's own score.
  const b = eloRead({ uci: '', san: 'c5', white: 400, draws: 100, black: 500, games: 1000, rating: 1950 }, child(2010), 'b')!;
  assert.ok(Math.abs(b.raw - 55) < 1e-9);
  assert.ok(b.equal! > 55, 'Black outrated by 60: better at equal Elo');
});

test('compare: our move at equal Elo beside the games, each source named; the first N at equal Elo with its ELO count; deeprep not rating-adjusted', () => {
  const eq = { raw: 58, games: 1996, equal: 54.5, gap: 45, se: 1.1, elo: true };
  const cell: DecisionCell = { move: 'g4', d5: 57, d7: 58, gamesScore: 58, games: 1996, equal: eq, positions: 3, first: [{ n: 10, practical: { mean: 60, valued: 10, of: 10 }, prepared: { mean: 61, valued: 10, of: 10 }, games: { mean: 56, valued: 10, of: 10 }, equal: { mean: 53.2, valued: 8, of: 10 }, eloFlags: 4 }] };
  const table = compareTable(['1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 Bxf4 6. Qxf4 O-O'], [{ name: 'Now', positions: 10, decisions: [cell] }, { name: 'H2', positions: 9, decisions: [{ ...cell, move: 'h4', equal: { raw: 57.4, games: 431, equal: 57.0, gap: 5, se: 2.3 } }] }], 20, { games: 'the local index', ratings: "Lichess's explorer" });
  assert.match(table, /\| Prepared, our move in the games \(the local index\) \|/);
  assert.match(table, /\| Our move at equal Elo \(Lichess's explorer: its games and ratings; ELO where the score leans on the rating gap\) \| Lichess 58\.0% on 1,996, at equal Elo 54\.5% \(its players \+45\) ELO \| Lichess 57\.4% on 431, at equal Elo 57\.0% \(its players \+5\) \|/);
  assert.match(table, /\| First 10: our move at equal Elo \(Lichess, positions on 20\+ of its games\) \| 53\.2% \(8 of 10\); 4 ELO \|/);
  assert.match(table, /\| Deep score \(deeprep on held-out games: not rating-adjusted\) \|/);
});

test('GAMES DISAGREE reads equal Elo where both moves have it, and says so; else the games\' own scores, said so', () => {
  const cand = (san: string, score: number, eq?: { equal: number; games: number; se: number }): GamesCandidate => ({ san, games: 2000, score, wins: 0, draws: 0, losses: 0, ...(eq ? { eq: { raw: score, games: eq.games, equal: eq.equal, se: eq.se } } : {}) });
  const p7: PracticalRead = { candidates: [], ours: 50, other: 'd4', otherValue: 55, gap: -5, depth: 7 } as unknown as PracticalRead;
  // The games' own scores favour ours by 10, but at equal Elo the two are level: no disagreement left.
  const level = gamesDisagree({ reading: 'CHANGE?', p7, games: { ratings: true, candidates: [cand('e4', 67.5, { equal: 60, games: 1500, se: 1.2 }), cand('d4', 57.5, { equal: 59.8, games: 1500, se: 1.2 })] } });
  assert.equal(level, undefined, 'the gap was the ratings');
  const still = gamesDisagree({ reading: 'CHANGE?', p7, games: { ratings: true, candidates: [cand('e4', 67.5, { equal: 63, games: 1500, se: 1.2 }), cand('d4', 57.5, { equal: 58, games: 1500, se: 1.2 })] } })!;
  assert.deepEqual([still.basis, +still.points.toFixed(1)], ['equal Elo', 5]);
  assert.match(disagreeText(still), /^GAMES DISAGREE \(at equal Elo, Lichess's games and ratings\): the games favour ours, e4, 63\.0% on 1,500 games, against Practical's d4, 58\.0% on 1,500/);
  const raw = gamesDisagree({ reading: 'CHANGE?', p7, games: { ratings: false, candidates: [cand('e4', 67.5), cand('d4', 57.5, { equal: 58, games: 1500, se: 1.2 })] } })!;
  assert.equal(raw.basis, 'the games');
  assert.match(disagreeText(raw, false), /^GAMES DISAGREE \(the games' own scores, not rating-adjusted: no equal Elo for both\)/);
});

test('a line end read at equal Elo where it is had: BAD by it, said on the row', () => {
  const ch = chapterFrom('1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 Bxf4 6. Qxf4 O-O 7. g4 *');
  const ends = [sansOf('1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 Bxf4 6. Qxf4 O-O 7. g4')];
  const ex = { total: 2000, white: 1030, draws: 200, black: 770, moves: [] } as unknown as CompactExplorer;
  const base = { chapter: ch, ends, games: () => ex, reach: () => 0.001, rootOf: () => [], past: () => false, rule: ENDS_DEFAULT };
  assert.equal(endRows(base)[0]!.kind, 'OK', '56.5% in the games');
  const rows = endRows({ ...base, rule: { ...ENDS_DEFAULT, bad: 56 }, equal: () => ({ raw: 57.9, games: 2136, equal: 54.2, gap: 36, se: 1, elo: true }) });
  assert.deepEqual([rows[0]!.kind, rows[0]!.byEqual], ['BAD', true]);
  assert.match(endRowText(rows[0]!), /our last move: Lichess 57\.9% on 2,136, at equal Elo 54\.2% \(its players \+36\) ELO; the kind read at equal Elo/);
  // Under the bar's games at Lichess: the games' own score decides.
  assert.equal(endRows({ ...base, rule: { ...ENDS_DEFAULT, bad: 56 }, equal: () => ({ raw: 57.9, games: 40, equal: 50, se: 5 }) })[0]!.kind, 'OK');
});

/* ------------------------------------------------------------------ bands (the owner, 2026-12-16, about 09:00 UTC) */

test('compare --bands: the bands parsed, our move by band with its standard error, THIN, and where the systems\' order changes', () => {
  const bands = parseBands('default');
  assert.deepEqual(bands.map((b) => [b.name, b.speeds?.join(',') ?? '', b.ratings?.join(',') ?? '', b.source ?? '']), [
    ['all', '', '', ''],
    ['1600-1999', '', '1600,1800', ''],
    ['2000+', '', '2000,2200,2500', ''],
    ['slow1800', 'rapid,classical', '1800,2000,2200,2500', ''],
  ]);
  assert.deepEqual(parseBands('2000+=2000,2200,2500|localhost:9338')[0], { name: '2000+', ratings: [2000, 2200, 2500], source: 'localhost:9338' }, 'a band read from a local index built for it');
  assert.throws(() => parseBands('x=1700'), /Lichess's groups/);
  assert.throws(() => parseBands('x=fast@2000'), /speeds are/);
  assert.equal(bandText(bands[3]!), "rapid/classical 1800,2000,2200,2500, Lichess's explorer");
  // The live numbers of 2026-12-16 (Lichess's explorer) at 1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 Bxf4 6. Qxf4 O-O.
  const read = (raw: number, se: number, games: number, equal: number, elo = false) => ({ raw, se, games, equal, ...(elo ? { elo } : {}) });
  const byBand = (g4: ReturnType<typeof read>[], h4: ReturnType<typeof read>[]): SystemColumn[] => [
    { name: 'Now', positions: 1, decisions: [{ move: 'g4', positions: 1, first: [], bands: bands.map((b, k) => ({ name: b.name, read: g4[k]! })) }] },
    { name: 'H2', positions: 1, decisions: [{ move: 'h4', positions: 1, first: [], bands: bands.map((b, k) => ({ name: b.name, read: h4[k]! })) }] },
  ];
  const systems = byBand(
    [read(57.9, 1.0, 2136, 54.2, true), read(58.5, 1.6, 916, 56.6), read(57.5, 1.4, 1220, 54.6, true), read(66.2, 3.6, 157, 62.8)],
    [read(57.6, 2.3, 449, 58.4), read(53.1, 2.9, 272, 54.1), read(64.4, 3.5, 177, 63.2), read(73.7, 6.9, 38, 69.3)],
  );
  const table = compareTable(['1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 Bxf4 6. Qxf4 O-O'], systems, 20, undefined, bands, 10);
  assert.match(table, /\| Band 2000\+ \(2000,2200,2500, Lichess's explorer\): our move, raw ±SE, at equal Elo \| 57\.5% ±1\.4 on 1,220, at equal Elo 54\.6% ELO \| 64\.4% ±3\.5 on 177, at equal Elo 63\.2% \|/);
  const lines = bandOrderText(['1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 Bxf4 6. Qxf4 O-O'], systems, bands, 20);
  assert.match(lines[1]!, /all: H2 58\.4 > Now 54\.2; 1600-1999: Now 56\.6 > H2 54\.1; 2000\+: H2 63\.2 > Now 54\.6; slow1800: H2 69\.3 > Now 62\.8\. THE ORDER CHANGES in 1600-1999 \(against all\)\./);
  // A THIN cell is shown, never ordered: under 20 games.
  assert.match(bandCellText(read(73.7, 6.9, 18, 69.3), 20), /THIN \(under 20 games, not read\)$/);
  const thin = byBand([read(57.9, 1, 2136, 54.2), read(1, 1, 1, 1), read(1, 1, 1, 1), read(1, 1, 1, 1)], [read(57.6, 2.3, 449, 58.4), read(1, 1, 5, 99), read(1, 1, 5, 99), read(1, 1, 5, 99)]);
  assert.match(bandOrderText(['x'], thin, bands, 20)[1]!, /1600-1999: no system on enough games/);
});
