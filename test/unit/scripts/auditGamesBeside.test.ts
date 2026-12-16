// The games' own result beside Practical in pass 1, GAMES DISAGREE, and the siblings' move at the screen (PLAN.md §5.259):
// the games' line from an explorer answer (our side, both colours, ratings only from Lichess), the marker's bars and its
// controls, the reading's clause with no verdict changed, the siblings' move found and read at d3 (SIBLING), and `moves`
// end to end against a stand-in local explorer and a stand-in practical.ts. Made-up positions only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Chess, type Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import type { CompactExplorer } from '../../../src/core/explorer/providers.ts';
import { fenKey } from '../../../src/core/explorer/search.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { chapterFileText } from '../../../src/core/pgn/write.ts';
import type { PracticalPosition } from '../../../scripts/audit/judge.ts';
import {
  disagreeText,
  GAMES_DISAGREE,
  gamesDisagree,
  gamesHeadText,
  gamesRead,
  gamesText,
  moveRows,
  movesMarkdown,
  movesText,
  screenPositions,
  siblingRead,
  type MoveFlag,
  type MoveRow,
} from '../../../scripts/audit/moves.ts';
import { siblingMoves } from '../../../scripts/audit/siblings.ts';
import { parseAuditState } from '../../../scripts/audit/state.ts';
import { sansOf } from '../../../scripts/audit/study.ts';

const ROOT = new URL('../../../', import.meta.url).pathname;
const AUDIT = join(ROOT, 'scripts', 'audit', 'audit.ts');
const posAfter = (line: string): Position => {
  const p = Chess.default();
  for (const s of sansOf(line)) p.play(parseSan(p, s)!);
  return p;
};
const fen4 = (line: string) => fenKey(makeFen(posAfter(line).toSetup()));

type Move = { san: string; white: number; draws: number; black: number; rating?: number };
const answer = (moves: Move[]): CompactExplorer => ({
  total: moves.reduce((a, m) => a + m.white + m.draws + m.black, 0),
  white: moves.reduce((a, m) => a + m.white, 0),
  draws: moves.reduce((a, m) => a + m.draws, 0),
  black: moves.reduce((a, m) => a + m.black, 0),
  moves: moves.map((m) => ({ uci: '', san: m.san, white: m.white, draws: m.draws, black: m.black, games: m.white + m.draws + m.black, ...(m.rating !== undefined ? { rating: m.rating } : {}) })),
});

/* ---- the games' line ---- */

test('the games\' own result: our side\'s score (wins plus half the draws), the games, the players\' rating; White and Black to move', () => {
  const ex = answer([{ san: 'e4', white: 600, draws: 200, black: 200, rating: 2010 }, { san: 'd4+', white: 300, draws: 100, black: 600, rating: 1930 }]);
  // White to move after 1. Nc3 d5: our score is White's.
  const w = gamesRead(ex, '1. Nc3 d5', ['e4', 'd4', 'e4', 'Nf3'], true);
  assert.deepEqual(w.candidates.map((c) => [c.san, c.games, c.score, c.rating]), [['e4', 1000, 70, 2010], ['d4', 1000, 35, 1930], ['Nf3', 0, undefined, undefined]]);
  assert.equal(gamesText(w), 'games: e4 70.0% (1,000 games, rating 2010); d4 35.0% (1,000 games, rating 1930); Nf3 - (0 games)');
  // Black to move (a Black repertoire): our score is Black's.
  const b = gamesRead(ex, '1. Nc3', ['e4'], true);
  assert.equal(b.candidates[0]!.score, 30);
  // A local index records no ratings: none shown, and the line says so.
  const local = gamesRead(ex, '1. Nc3 d5', ['e4'], false);
  assert.equal(local.candidates[0]!.rating, undefined);
  assert.equal(gamesText(local), 'games (ratings not available from the local index (it records no ratings)): e4 70.0% (1,000 games)');
  // No answer for the position: said, never read as no games.
  assert.match(gamesText(gamesRead(undefined, '1. Nc3 d5', ['e4'], true))!, /^games: no explorer answer for the position/);
});

/* ---- GAMES DISAGREE ---- */

const pr = (gap: number, other = 'd4') => ({ ours: 50, other, otherValue: 50 - gap, gap, candidates: [] });
const rowOf = (moves: Move[], o: Partial<MoveRow> = {}): Pick<MoveRow, 'reading' | 'p5' | 'p7' | 'games'> => ({
  reading: 'CHANGE?',
  p7: pr(-4),
  games: gamesRead(answer(moves), '1. Nc3 d5', ['e4', 'd4'], true),
  ...o,
});
const OURS_BETTER: Move[] = [{ san: 'e4', white: 1100, draws: 500, black: 400, rating: 2010 }, { san: 'd4', white: 900, draws: 500, black: 600, rating: 1930 }];

test('GAMES DISAGREE: Practical prefers the other by more than a point, the games ours by 1+ point on 100+ games each, 2+ standard errors', () => {
  const d = gamesDisagree(rowOf(OURS_BETTER));
  assert.ok(d);
  assert.equal(d.favours, 'ours');
  assert.equal(d.points, 67.5 - 57.5);
  assert.equal(d.ratingGap, 80);
  assert.ok(d.z > 2);
  assert.equal(disagreeText(d), 'GAMES DISAGREE (the games\' own scores, not rating-adjusted: no equal Elo for both): the games favour ours, e4, 67.5% on 2,000 games, against Practical\'s d4, 57.5% on 2,000 (10.0 points, 7.7 standard errors); d4\'s players rate 80 points lower on average (1930 against 2010). The reading stays on Practical; ask rather than decide (PLAN.md §5.259).');
  // The other way round: Practical prefers ours (a row read again, gap +4) and the games the other.
  const back = gamesDisagree(rowOf(OURS_BETTER, { reading: 'CLOSE', p7: pr(4) }));
  assert.equal(back, undefined, 'the games favour ours there too: they agree');
  const swapped: Move[] = [{ ...OURS_BETTER[1]!, san: 'e4' }, { ...OURS_BETTER[0]!, san: 'd4' }];
  const rev = gamesDisagree(rowOf(swapped, { reading: 'CLOSE', p7: pr(4) }));
  assert.equal(rev?.favours, 'other');
  assert.match(disagreeText(rev!), /the games favour Practical's d4, 67\.5% .* against ours, e4, 57\.5% .*; e4's players rate 80 points lower on average \(1930 against 2010\)/);
  // A local index: the gap not known, said so.
  const local = gamesDisagree({ ...rowOf(OURS_BETTER), games: gamesRead(answer(OURS_BETTER), '1. Nc3 d5', ['e4', 'd4'], false) });
  assert.match(disagreeText(local!, false), /\(10\.0 points, 7\.7 standard errors\) \(ratings not available from the local index/);
});

test('GAMES DISAGREE controls: KEEP, a gap not read, Practical within a point, too few games, a margin under a point, noise, the games agreeing', () => {
  assert.equal(gamesDisagree(rowOf(OURS_BETTER, { reading: 'KEEP' })), undefined);
  assert.equal(gamesDisagree(rowOf(OURS_BETTER, { p7: { ...pr(-4), gap: Number.NaN, unread: 'UNVALUED' } })), undefined);
  assert.equal(gamesDisagree(rowOf(OURS_BETTER, { p7: pr(-1) })), undefined);
  assert.equal(gamesDisagree(rowOf(OURS_BETTER, { p7: undefined, p5: undefined })), undefined);
  // 99 games of one: too few.
  assert.equal(gamesDisagree(rowOf([{ san: 'e4', white: 70, draws: 9, black: 20 }, OURS_BETTER[1]!])), undefined);
  assert.ok(gamesDisagree(rowOf([{ san: 'e4', white: 71, draws: 9, black: 20 }, OURS_BETTER[1]!])), 'at 100 games it reads');
  // 0.5 points apart on a million games: past 2 standard errors, under the margin.
  assert.equal(gamesDisagree(rowOf([{ san: 'e4', white: 505000, draws: 0, black: 495000 }, { san: 'd4', white: 500000, draws: 0, black: 500000 }])), undefined);
  // 10 points apart on 100 games each: over the margin, under 2 standard errors (noise).
  assert.equal(gamesDisagree(rowOf([{ san: 'e4', white: 55, draws: 0, black: 45 }, { san: 'd4', white: 45, draws: 0, black: 55 }])), undefined);
  // The games agree with Practical (d4 better).
  assert.equal(gamesDisagree(rowOf([OURS_BETTER[1]!, { ...OURS_BETTER[0]!, san: 'd4' }].map((m, i) => ({ ...m, san: i ? 'd4' : 'e4' })))), undefined);
  // The bars are the caller's: 20 points asked, 10 found.
  assert.equal(gamesDisagree(rowOf(OURS_BETTER), { ...GAMES_DISAGREE, points: 20 }), undefined);
});

test('moveRows: the games\' line and the clause on a CHANGE? row, the verdict unchanged; the table differs only by the new lines and the marker', () => {
  const flag: MoveFlag = { before: '1. Nc3 d5', ours: 'e4', where: 'tree', sources: [{ kind: 'FLAG', text: '0.60 behind' }], others: ['d4'], reach: 0.05 };
  const report = (depth: number): PracticalPosition[] => [{ line: '1. Nc3 d5', fen: makeFen(posAfter('1. Nc3 d5').toSetup()), candidates: [{ san: 'e4', value: 50, depth, stopped: 'maxPly' }, { san: 'd4', value: 55, depth, stopped: 'maxPly' }] }];
  const ex = answer(OURS_BETTER);
  const without = moveRows([flag], { report5: report(5), report7: report(7) });
  const withGames = moveRows([flag], { report5: report(5), report7: report(7), games: () => ex, ratings: true });
  assert.equal(without[0]!.reading, 'CHANGE?');
  assert.equal(withGames[0]!.reading, 'CHANGE?', 'no verdict changes');
  assert.ok(withGames[0]!.disagree);
  assert.ok(withGames[0]!.why.startsWith(without[0]!.why), 'the clause is added after the reading\'s words');
  assert.match(withGames[0]!.why, / GAMES DISAGREE \(the games' own scores, not rating-adjusted: no equal Elo for both\): the games favour ours, e4, 67\.5% on 2,000 games/);
  const head = { chapter: 'Test', moves: 1, settings: ['s'] };
  const a = movesText(without, head).split('\n');
  const b = movesText(withGames, head).split('\n');
  assert.ok(b.some((l) => l.includes('[GAMES DISAGREE]')));
  assert.ok(b.includes('        games: e4 67.5% (2,000 games, rating 2010); d4 57.5% (2,000 games, rating 1930)'));
  // Take out the games' line, the marker and the clause: the table is as it was.
  const back = b.filter((l) => !l.startsWith('        games: ')).map((l) => l.replace('  [GAMES DISAGREE]', '').replace(/ GAMES DISAGREE \(.*$/, ''));
  assert.deepEqual(back, a);
  const md = movesMarkdown(withGames, head);
  assert.match(md, /\| Results \(prepared, prior, games\) \| ChessDB \| System move \| Reach \| Why \| Games \(score, games, rating\) \|\n/);
  assert.match(md, /\| CHANGE\? \*\*GAMES DISAGREE\*\* \|/);
  assert.match(md, /\| e4 67\.5% \(2,000 games, rating 2010\); d4 57\.5% \(2,000 games, rating 1930\) \|\n/);
  assert.match(gamesHeadText(withGames, GAMES_DISAGREE, true), /at 1 row\(s\)\. GAMES DISAGREE on a CHANGE\?, ASK or CLOSE row .* by 1\+ points on 100\+ games each, the difference 2\+ standard errors .*: 1 row\(s\); no flag or reading changes\. Each candidate's score at equal Elo in brackets.*: 0 candidate\(s\) have one, 0 ELO; GAMES DISAGREE reads it where both moves have it, else the games' own scores and says so\.$/);
  // A row with nothing to settle (a MARK alone) gets no games' line.
  assert.equal(moveRows([{ ...flag, sources: [{ kind: 'MARK', text: 'm' }], others: [] }], { games: () => ex })[0]!.games, undefined);
});

test('audit.json\'s screen: siblingGap above 0, gamesDisagree { points above 0, games 1 or more, z 0 or more }', () => {
  const base = { v: 1, study: 'Study001', chapters: {}, subtrees: {}, targets: {}, exceptions: [], flags: [] };
  const ok = (screen: unknown) => parseAuditState(JSON.stringify({ ...base, screen })).ok;
  assert.ok(ok({ practicalGap: 3, siblingGap: 1.5, gamesDisagree: { points: 2, games: 200, z: 2.5 } }));
  assert.ok(ok({ gamesDisagree: {} }));
  assert.ok(!ok({ siblingGap: 0 }));
  assert.ok(!ok({ gamesDisagree: { points: 0 } }));
  assert.ok(!ok({ gamesDisagree: { games: 0 } }));
  assert.ok(!ok({ gamesDisagree: { z: -1 } }));
  assert.ok(!ok({ gamesDisagree: 3 }));
});

/* ---- the siblings' move at the screen ---- */

const chapterOf = (pgn: string) => {
  const parsed = parseChapterFile(`[Event "Test: Main"]\n[StudyName "Test"]\n[ChapterName "Main"]\n[Orientation "white"]\n\n${pgn}\n`, 'chMain01');
  assert.ok(parsed.ok);
  return parsed.chapter;
};

test('the siblings\' move: where two replies or more are met with it, more than with ours, and it is legal; one against one is no pattern', () => {
  const ch = chapterOf('1. Nc3 d5 (1... e5 2. e4) (1... c5 2. e4) (1... Nf6 2. d4) 2. e4 *');
  const got = siblingMoves({ chapter: ch, prefix: [], games: () => undefined });
  assert.deepEqual([...got.entries()], [[fen4('1. Nc3 Nf6'), { ours: 'd4', move: 'e4', text: '1... d5, 1... e5 and 1... c5 at 1. Nc3' }]]);
  assert.equal(siblingMoves({ chapter: chapterOf('1. Nc3 d5 (1... Nf6 2. d4) 2. e4 *'), prefix: [], games: () => undefined }).size, 0);
  // Two against two: no pattern either.
  assert.equal(siblingMoves({ chapter: chapterOf('1. Nc3 d5 (1... e5 2. e4) (1... c5 2. d4) (1... Nf6 2. d4) 2. e4 *'), prefix: [], games: () => undefined }).size, 0);
});

test('the screen asks the siblings\' move beside ours; SIBLING from a point above ours at d3, both read', () => {
  assert.deepEqual(screenPositions([{ before: '1. Nc3 Nf6', ours: 'd4', extra: ['e4'] }, { before: '1. Nc3 Nf6', ours: 'd4', extra: ['e4'] }]).map((p) => p.candidates), [['d4', 'e4']]);
  const L = '1. Nc3 Nf6';
  const sib = { move: 'e4', text: '1... d5, 1... e5 and 1... c5 at 1. Nc3' };
  const rep = (e4: Partial<PracticalPosition['candidates'][number]>): PracticalPosition[] => [{ line: L, fen: makeFen(posAfter(L).toSetup()), candidates: [{ san: 'd4', value: 50, depth: 3, stopped: 'maxPly' }, { san: 'e4', value: 51, depth: 3, stopped: 'maxPly', ...e4 }] }];
  assert.deepEqual(siblingRead(rep({}), L, 'd4', sib), { others: ['e4'], text: 'the siblings\' move: 1... d5, 1... e5 and 1... c5 at 1. Nc3 are met with e4; Practical d3: e4 51.0 against ours d4 50.0 (1.0 ahead; the bar 1)' });
  assert.equal(siblingRead(rep({ value: 50.9 }), L, 'd4', sib), undefined);
  assert.equal(siblingRead(rep({ value: 55, unvalued: 0.5 }), L, 'd4', sib), undefined, 'UNVALUED is not read');
  assert.equal(siblingRead(rep({}), L, 'd4', sib, { gap: 2 }), undefined);
  assert.equal(siblingRead(rep({}), L, 'e4', sib), undefined, 'ours is the siblings\' move');
});

/* ---- moves end to end ---- */

async function serve(handle: (req: IncomingMessage, res: ServerResponse) => void): Promise<{ address: string; close(): Promise<void> }> {
  const server: Server = createServer(handle);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  return {
    address: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: () => {
      server.closeAllConnections();
      return new Promise<void>((r) => server.close(() => r()));
    },
  };
}

function runAsync(args: string[], env: NodeJS.ProcessEnv, ms = 150_000): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const c = spawn(process.execPath, args, { env });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => c.kill('SIGKILL'), ms);
    c.stdout.on('data', (d) => (stdout += d));
    c.stderr.on('data', (d) => (stderr += d));
    c.on('close', (status) => {
      clearTimeout(timer);
      resolve({ status, stdout, stderr });
    });
  });
}

// practical.ts's part of the contract (as in auditPracticalScreen.test.ts): a report entry a position, values from STUB_TABLE.
const STUB = `
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolvePosition } from ${JSON.stringify(join(ROOT, 'scripts', 'practical-lib.ts'))};
import { fenKey } from ${JSON.stringify(join(ROOT, 'src', 'core', 'explorer', 'search.ts'))};
const args = process.argv.slice(2);
const get = (k) => args[args.indexOf(k) + 1];
const depth = Number(get('--depth'));
const inputs = JSON.parse(readFileSync(get('--positions'), 'utf8'));
const table = JSON.parse(process.env.STUB_TABLE)[depth] ?? {};
const out = get('--out');
const report = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : { positions: [] };
for (const input of inputs) {
  const p = resolvePosition(input);
  const rows = table[fenKey(p.fen)] ?? [];
  const cands = input.rows ? [...rows] : rows.filter((r) => p.candidates.includes(r.san));
  for (const c of p.candidates) if (!cands.some((x) => x.san === c)) cands.push({ san: c, value: 50 });
  report.positions.push({ label: p.label, line: p.line, fen: p.fen, key: 'stub' + depth, settings: '', autoRows: !!input.rows, candidates: cands.map((c) => ({ state: 'value', depth, stopped: 'maxPly', ...c })), requests: { explorer: 0, chessdb: 0, explorer429: 0, chessdb429: 0, local: 0 }, seconds: 0, at: '' });
}
writeFileSync(out, JSON.stringify(report));
const n = inputs.length;
writeFileSync(get('--summary'), JSON.stringify({ positions: n, resumed: 0, asked: n, local: 0, explorer: 0, chessdb: 0, chessdbLimited: 0, code: 0 }));
appendFileSync(process.env.STUB_LOG, JSON.stringify({ depth, inputs }) + '\\n');
`;

test('moves: the siblings\' move asked at d3 and SIBLING on to d5 and d7; the games\' line and GAMES DISAGREE from a local index; the siblings\' move added to a flag', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-games-'));
  // The local index: 1. Nc3 Nf6 with d4 (ours) scoring 70% on 2,000 games and e4 55% on 2,000; every other position empty.
  const atNf6 = { white: 2100, draws: 800, black: 1100, moves: [{ uci: 'd2d4', san: 'd4', white: 1200, draws: 400, black: 400 }, { uci: 'e2e4', san: 'e4', white: 900, draws: 400, black: 700 }] };
  const srv = await serve((req, res) => {
    const u = new URL(req.url ?? '/', 'http://x');
    if (u.pathname === '/info') return res.end(JSON.stringify({ id: 'test.pgn@1', source: 'test.pgn', created: '2026-12-06T00:00:00Z', filter: { speeds: ['blitz', 'rapid', 'classical'], ratings: [1600, 1800, 2000, 2200, 2500] }, plies: 30, minGames: 1, positions: 1, games: 1 }));
    if (u.pathname === '/lichess') return res.end(JSON.stringify(fenKey(u.searchParams.get('fen') ?? '') === fen4('1. Nc3 Nf6') ? atNf6 : { white: 0, draws: 0, black: 0, moves: [] }));
    res.end('{}');
  });
  try {
    const env = { ...process.env, LICHESS_TOKEN: '', REPWORKS_EXPLORER: '', REPWORKS_EXIT_WATCHDOG_MS: '', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
    const repo = join(dir, 'data');
    const sid = 'Study001';
    const file = (path: string, text: string) => {
      mkdirSync(join(repo, path, '..'), { recursive: true });
      writeFileSync(join(repo, path), text);
    };
    file('repworks.json', '{ "format": 1 }\n');
    file(`studies/${sid}/study.json`, `${JSON.stringify({ format: 1, id: sid, name: 'Test', kind: 'repertoire', chapters: ['chMain01'] })}\n`);
    file(`studies/${sid}/chMain01.pgn`, chapterFileText(chapterOf('1. Nc3 d5 (1... e5 2. e4) (1... c5 2. e4) (1... Nf6 2. d4) 2. e4 *')));
    file(`notes/${sid}/audit.json`, `${JSON.stringify({ v: 1, study: sid, chapters: { chMain01: { depth: 2 } }, subtrees: {}, targets: {}, exceptions: [], flags: [], explorer: srv.address, practical: ['--no-equal'] })}\n`);
    spawnSync('git', ['-C', repo, 'init', '-q'], { env });
    spawnSync('git', ['-C', repo, 'add', '-A'], { env });
    spawnSync('git', ['-C', repo, 'commit', '-q', '-m', 'session: the study'], { env });
    const stub = join(dir, 'stub-practical.mjs');
    writeFileSync(stub, STUB);
    const run = async (name: string, table: unknown, extra: string[] = []) => {
      const log = join(dir, `${name}.log`);
      const work = join(dir, name);
      const got = await runAsync([AUDIT, 'moves', repo, '--study', sid, '--chapter', 'chMain01', '--cache', join(dir, 'cache'), '--sf-cache', join(dir, 'sf'), '--dir', work, '--chessdb-offline', '--nodes', '20000', '--engines', '2', ...extra], { ...env, REPWORKS_PRACTICAL: stub, STUB_TABLE: JSON.stringify(table), STUB_LOG: log });
      assert.ok(got.status === 0 || got.status === 1, got.stderr);
      const runs = readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { depth: number; inputs: { moves: string; candidates: string[] }[] });
      return { runs, text: readFileSync(join(work, 'moves.txt'), 'utf8'), md: readFileSync(join(work, 'moves.md'), 'utf8'), json: JSON.parse(readFileSync(join(work, 'moves.json'), 'utf8')) as { rows: MoveRow[] } };
    };

    // 1. e4 (the siblings' move) 2 points above ours at d3: SIBLING, on to d5 and d7, where it leads by 5: CHANGE?. The games favour d4.
    const at = fen4('1. Nc3 Nf6');
    const a = await run('a', { 3: { [at]: [{ san: 'd4', value: 50 }, { san: 'e4', value: 52 }] }, 5: { [at]: [{ san: 'd4', value: 50 }, { san: 'e4', value: 55 }] }, 7: { [at]: [{ san: 'd4', value: 50 }, { san: 'e4', value: 55 }] } });
    assert.deepEqual(a.runs[0]!.inputs.find((p) => p.moves === '1. Nc3 Nf6')!.candidates, ['d4', 'e4'], 'the siblings\' move asked beside ours at d3');
    assert.deepEqual(a.runs[0]!.inputs.find((p) => p.moves === '1. Nc3 d5')!.candidates, ['e4'], 'ours is the siblings\' move there: nothing added');
    assert.ok(a.runs.some((r) => r.depth === 5 && r.inputs.some((p) => p.moves === '1. Nc3 Nf6' && p.candidates.includes('e4'))));
    assert.ok(a.runs.some((r) => r.depth === 7 && r.inputs.some((p) => p.moves === '1. Nc3 Nf6')));
    assert.match(a.text, /CHANGE\? \| 1\. Nc3 Nf6 2\. d4 {2}\[GAMES DISAGREE\]/);
    assert.match(a.text, /flagged: SIBLING the siblings' move: 1\.\.\. d5, 1\.\.\. e5 and 1\.\.\. c5 at 1\. Nc3 are met with e4; Practical d3: e4 52\.0 against ours d4 50\.0 \(2\.0 ahead; the bar 1\)/);
    assert.match(a.text, /\n {8}games \(ratings not available from the local index \(it records no ratings\)\): d4 70\.0% \(2,000 games\); e4 55\.0% \(2,000 games\)\n/);
    assert.match(a.text, /reading: .* GAMES DISAGREE \(the games' own scores, not rating-adjusted: no equal Elo for both\): the games favour ours, d4, 70\.0% on 2,000 games, against Practical's e4, 55\.0% on 2,000 \(15\.0 points, 10\+ standard errors\) \(ratings not available from the local index/);
    assert.match(a.text, /The siblings' move \(§5\.259\): at 1 move\(s\) of ours .*SIBLING where it is 1\+ points above ours: 1 flagged\./);
    assert.match(a.text, /Games beside the results \(§5\.259\): .* at 1 row\(s\)\. GAMES DISAGREE .*: 1 row\(s\); no flag or reading changes\./);
    assert.match(a.md, /\| CHANGE\? \*\*GAMES DISAGREE\*\* \|/);
    const row = a.json.rows.find((r) => r.ours === 'd4')!;
    assert.equal(row.disagree?.favours, 'ours');
    assert.deepEqual(row.games?.candidates.map((c) => [c.san, c.games]), [['d4', 2000], ['e4', 2000]]);

    // 2. g3 4 points above ours at d3 (PRACTICAL), the siblings' move behind (no SIBLING): it is still added to the flag (finding c).
    const b = await run('b', { 3: { [at]: [{ san: 'd4', value: 50 }, { san: 'e4', value: 49 }, { san: 'g3', value: 54 }] } });
    assert.doesNotMatch(b.text, /SIBLING the siblings' move/);
    assert.ok(b.runs.some((r) => r.depth === 5 && r.inputs.some((p) => p.moves === '1. Nc3 Nf6' && p.candidates.join(' ') === 'd4 g3 e4')), JSON.stringify(b.runs.filter((r) => r.depth === 5)));
    // The bars from the command line: GAMES DISAGREE needs 20 points here, so none; the head says the bar.
    const c = await run('c', { 3: { [at]: [{ san: 'd4', value: 50 }, { san: 'e4', value: 52 }] }, 5: { [at]: [{ san: 'd4', value: 50 }, { san: 'e4', value: 55 }] }, 7: { [at]: [{ san: 'd4', value: 50 }, { san: 'e4', value: 55 }] } }, ['--games-disagree', '20,100,2', '--sibling-gap', '2']);
    assert.doesNotMatch(c.text, /\[GAMES DISAGREE\]/);
    assert.match(c.text, /by 20\+ points on 100\+ games each/);
    assert.match(c.text, /\(2\.0 ahead; the bar 2\)/);
  } finally {
    await srv.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
