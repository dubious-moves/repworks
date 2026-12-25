// The games and their cards (PLAN.md §5.51–§5.55), on a desktop viewport and an emulated phone:
// mistake-lab's Gist faked with three analysed games (two mistakes, one with the analyzer's tactic),
// Lichess's export with one more game, and the fake engine scripted for the mistakes' positions.
// The games are read, one is opened, and the day's three cards are answered: a mistake with the
// best move (Easy), one with a blunder then the best move (Again), and the tactic through its two
// lines (Easy); the reviews synced. The engine's line after a move (PLAN.md §6, item 1): shown after
// the right move at a press and hidden; after the blunder at once, at the reply, stepped, extended
// past its end, branched by a move on the board, and stepped back before the move to try again;
// a move tried again while the line's end is searched, judged ahead of that search (§5.151); a
// move played while the card's lines take long, judged within the judge's six seconds (§5.209).
// The games' own explorer (§6, item 4): the games by position, filtering the list, and the opening
// name titling a practice game from there. "Hide time trouble" (§6, item 5): the queen's gambit
// game's mistake was made with 40 s left after 5 s spent. Then (§5.56) a mistake made into a sequence on the analysis
// board, checked against the fake engine's lines, saved in the mistake's place and drilled.
import { test, expect, type Page } from '@playwright/test';
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import type { FakeGit } from '../support/fakeGit.ts';
import { REPO, TOKEN } from '../support/syncWorld.ts';
import { gamesPath } from '../../src/core/data/layout.ts';
import { planGamesFiles } from '../../src/core/games/dataFile.ts';
import { readGamesFile } from '../../src/core/games/record.ts';
import { clickSquare } from './board.ts';
import { commands, fakeEngine, SLOW } from './engine.ts';
import { serveGithub, world } from './github.ts';
import { serveSite, type SiteServer } from './server.ts';

/** The position after `sans`, as the app writes it, and its first four fields (the fake engine's key). */
function after(sans: string[]): { fen: string; key: string } {
  const pos = Chess.default();
  for (const san of sans) pos.play(parseSan(pos, san)!);
  const fen = makeFen(pos.toSetup());
  return { fen, key: fen.split(' ').slice(0, 4).join(' ') };
}

const G1 = 'e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5'.split(' ');
const G2 = 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O'.split(' ');
const G1_AT = after(G1.slice(0, 6));
const G2_AT = after(G2.slice(0, 6));
const G2_G4 = after([...G2.slice(0, 6), 'g4']);
const G2_LINE_END = after([...G2.slice(0, 6), 'g4', 'Nxg4', 'e3']);
const G2_BRANCH = after([...G2.slice(0, 6), 'g4', 'Nxg4', 'h3']);
const TACTIC_FEN = 'r1bqk1nr/pppnppbp/3p2p1/8/2BPP3/5N2/PPP2PPP/RNBQK2R w KQkq - 2 5';
const SEQ_AT = after([...G1.slice(0, 6), 'Nxd4', 'exd4']);
const G2_A3 = after([...G2.slice(0, 6), 'a3']);
const G1_H3 = after([...G1.slice(0, 6), 'h3']);

const ENGINE_LINES: Record<string, [number, number, string][]> = {
  [G1_AT.key]: [
    [1, 60, 'f3d4 e5d4'],
    [2, 20, 'e1g1 g8f6'],
    [3, 10, 'c2c3 d4f3'],
  ],
  [G2_AT.key]: [
    [1, 40, 'g1f3 f8e7'],
    [2, 35, 'c1g5 f8e7'],
    [3, 30, 'e2e3 f8e7'],
  ],
  [G2_G4.key]: [[1, 350, 'f6g4 e2e3']],
  [G2_LINE_END.key]: [[1, 300, 'g4e3 f2e3']],
  [G2_BRANCH.key]: [[1, 400, 'g4f6 g1f3']],
  [SEQ_AT.key]: [
    [1, 30, 'e1g1 g8f6'],
    [2, 20, 'd2d3 g8f6'],
    [3, -50, 'c2c3 d4c3'],
  ],
  [G2_A3.key]: [[1, -20, 'f8e7 g1f3']],
  // A move that isn't the clear best is checked by one deeper search of the best, the line close
  // behind it, the move played and the game's own (§5.287, §5.319).
  [`${G1_AT.key}|f3d4 f3e5`]: [
    [1, 60, 'f3d4 e5d4'],
    [2, -600, 'f3e5 d8g5'],
  ],
  [`${G1_AT.key}|f3d4 e1g1 f3e5`]: [
    [1, 60, 'f3d4 e5d4'],
    [2, 20, 'e1g1 g8f6'],
    [3, -600, 'f3e5 d8g5'],
  ],
  [`${G1_AT.key}|f3d4 h2h3 f3e5`]: [
    [1, 60, 'f3d4 e5d4'],
    [2, -20, 'h2h3 g8f6 e1g1'],
    [3, -600, 'f3e5 d8g5'],
  ],
  [`${G2_AT.key}|g1f3 c1g5 g2g4`]: [
    [1, 40, 'g1f3 f8e7'],
    [2, 35, 'c1g5 f8e7'],
    [3, -350, 'g2g4 f6g4 e2e3'],
  ],
  [`${G2_AT.key}|g1f3 c1g5 a2a3`]: [
    [1, 40, 'g1f3 f8e7'],
    [2, 35, 'c1g5 f8e7'],
    [3, 20, 'a2a3 f8e7 g1f3'],
  ],
  [G1_H3.key]: [[1, -20, 'g8f6 e1g1']],
};

let site: SiteServer;
test.beforeAll(async () => {
  site = await serveSite({ engine: fakeEngine(SLOW, ENGINE_LINES) });
});
test.afterAll(async () => {
  await site.close();
});

const players = { white: { user: { name: 'Me', id: 'me' }, rating: 1800 }, black: { user: { name: 'Rival', id: 'rival' }, rating: 1850 } };
const cps = (...v: number[]) => v.map((e) => ({ eval: e }));
const tm = (uci: string, san: string, isUser: boolean) => ({ uci, san, fen: '', isUser });
const GAMES = {
  version: 2,
  usernames: ['me'],
  games: [
    { id: 'GameOne1', rated: true, speed: 'blitz', createdAt: 1_790_000_000_000, status: 'resign', winner: 'black', players, opening: { name: 'Blackburne Shilling Gambit' }, moves: G1.join(' '), analysis: cps(20, 30, 20, 30, 25, 40, -600, -650), clocks: [180, 180, 178, 178, 175, 176, 170, 172], _clocksStamped: true },
    { id: 'GameTwo2', rated: true, speed: 'rapid', createdAt: 1_790_000_100_000, status: 'resign', winner: 'black', players, opening: { name: 'Queen’s Gambit Declined' }, moves: G2.join(' '), analysis: cps(20, 30, 20, 30, 25, 30, -250, -240, -250, -240), clocks: [60, 60, 55, 55, 45, 50, 40, 48, 35, 45], _clocksStamped: true },
    {
      id: 'GameTri3',
      rated: true,
      speed: 'blitz',
      createdAt: 1_790_000_200_000,
      status: 'resign',
      winner: 'white',
      players,
      moves: 'e4 d6 d4 Nf6 Nc3 g6 Bc4 Bg7 Nf3 Nbd7',
      analysis: cps(20, 20, 20, 20, 20, 20, 20, 20, 20, 20),
      tactics: [
        {
          startPly: 9,
          fenBefore: TACTIC_FEN,
          playerColor: 'white',
          moves: [tm('c4f7', 'Bxf7+', true), tm('e8f8', 'Kf8', false), tm('f3g5', 'Ng5', true)],
          alternativeLines: [[tm('c4f7', 'Bxf7+', true), tm('e8f7', 'Kxf7', false), tm('f3g5', 'Ng5+', true), tm('f7e8', 'Ke8', false), tm('g5e6', 'Ne6', true)]],
          wpSwing: 20,
          found: false,
        },
      ],
    },
  ],
};
const LICHESS_GAME = { id: 'LiGame01', rated: true, variant: 'standard', speed: 'bullet', createdAt: 1_790_000_300_000, status: 'mate', winner: 'white', players, moves: 'e4 e5 Qh5 Nc6 Bc4 Nf6 Qxf7#' };

interface World {
  git: FakeGit;
  requests: string[];
}

async function setUp(page: Page, on: SiteServer = site): Promise<World> {
  const { git, github } = world();
  await serveGithub(page, github);
  const requests: string[] = [];
  const cors = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
  // Registered after the data repo's fake: Playwright tries the newest route first.
  await page.route('https://api.github.com/gists/**', async (route) => {
    requests.push(`gist ${route.request().headers()['authorization'] ?? 'no-token'}`);
    await route.fulfill({ status: 200, headers: { ...cors, etag: '"g1"' }, body: JSON.stringify({ updated_at: '2026-10-07T00:00:00Z', files: { 'mistakelab_games.json': { size: 9, truncated: false, content: JSON.stringify(GAMES) } } }) });
  });
  await page.route('https://lichess.org/api/games/user/**', async (route) => {
    requests.push(`lichess ${new URL(route.request().url()).pathname}`);
    await route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/x-ndjson' }, body: JSON.stringify(LICHESS_GAME) + '\n' });
  });
  await page.route('https://api.chess.com/**', (route) => route.abort('failed'));
  await page.addInitScript(() => localStorage.setItem('repworks-games', JSON.stringify({ gist: 'https://gist.github.com/me/0123456789abcdef0123', lichess: 'me' })));
  await page.goto(`${on.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  return { git, requests };
}

async function play(page: Page, uci: string) {
  await clickSquare(page, uci.slice(0, 2), 'white');
  await clickSquare(page, uci.slice(2, 4), 'white');
}

test('games read from the Gist and Lichess, a game opened, the day’s cards answered and synced', async ({ page }) => {
  const w = await setUp(page);
  await page.getByRole('link', { name: 'Games', exact: true }).click();
  await expect(page).toHaveURL(/#\/games$/);
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByTestId('games-status')).toContainText('Gist: 3 games read, 3 new or changed.');
  await expect(page.getByTestId('games-status')).toContainText('Lichess: 1 new games.');
  expect(w.requests).toContain('gist no-token');
  expect(w.requests).toContain('lichess /api/games/user/me');
  await expect(page.getByTestId('games-count')).toHaveText('4 of 4');
  await expect(page.getByTestId('games-queue')).toContainText('0 due · 3 new today');
  await expect(page.getByTestId('game-row').first()).toContainText('Rival');

  // One game: its moves, its mistake, and the board stepped to it.
  await page.getByTestId('game-row').filter({ hasText: 'Blackburne' }).click();
  await expect(page).toHaveURL(/#\/games\/GameOne1$/);
  await expect(page.getByTestId('game-moves')).toContainText('Nxe5');
  await expect(page.getByTestId('game-item')).toHaveText(/Mistake at move 4 \(Nxe5/);
  await page.getByTestId('game-item').getByRole('button', { name: /Mistake at move 4/ }).click();
  await expect(page.locator('.game-view')).toHaveAttribute('data-ply', '6');
  // Analyse: the game's moves on the board, at the ply shown; back to the game at it.
  await page.getByRole('button', { name: 'Analyse this position' }).click();
  await expect(page).toHaveURL(/#\/analysis\?.*show=6&.*back=%23%2Fgames%2FGameOne1%3Fply%3D6/);
  await page.getByRole('button', { name: '← Back to the game' }).click();
  await expect(page).toHaveURL(/#\/games\/GameOne1\?ply=6$/);
  await expect(page.locator('.game-view')).toHaveAttribute('data-ply', '6');
  await page.locator('.back').click();
  await expect(page).toHaveURL(/#\/games$/);

  // The day's cards.
  await page.getByRole('link', { name: 'Review' }).click();
  await expect(page).toHaveURL(/#\/games\/review$/);
  const card = page.locator('.game-card');
  await expect(card).toHaveAttribute('data-card', 'm|GameOne1_7');
  await expect(card).toContainText('Find a better move than Nxe5');
  // Analyse, and back to the card as it was.
  await card.getByRole('button', { name: 'Analyse', exact: true }).click();
  await expect(page).toHaveURL(/#\/analysis\?.*back=%23%2Fgames%2Freview/);
  await page.getByRole('button', { name: '← Back to the game cards' }).click();
  await expect(page).toHaveURL(/#\/games\/review$/);
  await expect(card).toHaveAttribute('data-card', 'm|GameOne1_7');
  await expect(card).toHaveAttribute('data-phase', 'asking');
  await play(page, 'f3d4');
  await expect(page.getByTestId('game-feedback')).toHaveText('★ Best move!');
  await expect(page.getByTestId('board-celebrate')).toHaveCount(1);
  await expect(page.getByTestId('board-badge')).toHaveAttribute('title', 'Best move');
  await expect(card).toContainText('Recorded: Easy');
  const line = page.getByTestId('engine-line');
  await page.getByRole('button', { name: 'Show the engine’s line' }).click();
  await expect(line).toContainText('4. Nxd4 exd4');
  await expect(line).toHaveAttribute('data-idx', '1');
  await page.getByRole('button', { name: 'Hide the line' }).click();
  await expect(line).toHaveCount(0);
  // Found, and tried again for another move: practice, the grade kept, Try again and Next stay.
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(card).toHaveAttribute('data-phase', 'asking');
  await expect(page.getByTestId('board-celebrate')).toHaveCount(0);
  await play(page, 'e1g1');
  await expect(card).toHaveAttribute('data-phase', /right|wrong/);
  await expect(page.getByTestId('game-feedback')).not.toHaveText(/Best move/);
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect(card).toContainText('Recorded: Easy');
  await page.getByRole('button', { name: 'Next' }).click();

  await expect(card).toHaveAttribute('data-card', 'm|GameTwo2_7');
  await play(page, 'g2g4');
  await expect(page.getByTestId('game-feedback')).toHaveText(/Blunder/);
  await expect(card).toContainText('Recorded: Again');
  // The refutation, at the opponent's reply; stepped on, then extended by a search at its end.
  await expect(line).toHaveText(/4\. g4 Nxg4 5\. e3/);
  await expect(line).toHaveAttribute('data-idx', '1');
  await page.keyboard.press('ArrowRight');
  await expect(line).toHaveAttribute('data-idx', '2');
  await page.keyboard.press('ArrowRight');
  await expect(line).toHaveText(/5\. e3 Nxe3 6\. fxe3/);
  await expect(line).toHaveAttribute('data-idx', '3');
  // A move of its own on the board: a branch, with the engine's line after it, at its reply.
  await line.getByRole('button', { name: 'Nxg4' }).click();
  await expect(line).toHaveAttribute('data-idx', '1');
  await play(page, 'h2h3');
  await expect(line).toContainText('(5. h3 Nf6 6. Nf3 )');
  await expect(line).toHaveAttribute('data-alt', '0');
  await expect(line).toHaveAttribute('data-idx', '3');
  // Back before the move: Try again.
  for (let i = 0; i < 4; i++) await line.getByRole('button', { name: 'Back a move' }).click();
  await expect(card).toHaveAttribute('data-phase', 'asking');
  await expect(line).toHaveCount(0);
  await play(page, 'g1f3');
  await expect(page.getByTestId('game-feedback')).toHaveText(/Best move/);
  await expect(card).toContainText('Recorded: Again');
  // Nf3, the best by a hair (Bg5, the game's move, 5 cp behind), checked deeper with the game's
  // move (§5.287): Bg5 within the card's own bar, so the card may be no mistake.
  await expect(page.getByTestId('game-best')).toContainText('checked at depth');
  await expect(page.getByTestId('game-move-fine')).toHaveText('The deeper search rates Bg5 only 0.7% behind the best: this card may not be a mistake (Drop takes it out).');
  await page.getByRole('button', { name: 'Next' }).click();

  // The tactic: the main line through the opponent's reply, then the other line from where it differs.
  await expect(card).toHaveAttribute('data-card', 'm|GameTri3_t9');
  await play(page, 'h2h3');
  await expect(page.getByTestId('game-feedback')).toHaveText('Not this one');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(card).toHaveAttribute('data-phase', 'asking');
  await play(page, 'c4f7');
  // Each wait is on the moves played (the reply included), not on the phase alone, which reads
  // "asking" before a move is taken too.
  await expect(card).toHaveAttribute('data-step', '2');
  await expect(card).toHaveAttribute('data-phase', 'asking');
  await play(page, 'f3g5');
  await expect(page.getByTestId('game-feedback')).toHaveText('Another line: the opponent answers differently.');
  await expect(card).toHaveAttribute('data-step', '2');
  await play(page, 'f3g5');
  await expect(card).toHaveAttribute('data-step', '4');
  await expect(card).toHaveAttribute('data-phase', 'asking');
  await play(page, 'g5e6');
  await expect(page.getByTestId('game-feedback')).toHaveText('Solved');
  await expect(card).toContainText('Recorded: Again');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByTestId('games-done')).toContainText('3 cards answered: 1 easy, 0 good, 0 hard, 2 again');

  // Synced: three reviews of game cards.
  await page.locator('.chip').click();
  await expect
    .poll(() => {
      const log = [...w.git.textsOf()].filter(([p]) => p.startsWith('progress/')).map(([, t]) => t).join('');
      return (log.match(/"k":"review","card":"m\|/g) ?? []).length;
    }, { timeout: 15_000 })
    .toBe(3);
  const log = [...w.git.textsOf()].filter(([p]) => p.startsWith('progress/')).map(([, t]) => t).join('');
  expect(log).toContain('"card":"m|GameOne1_7","g":4');
  expect(log).toContain('"card":"m|GameTwo2_7","g":1');
  expect(log).toContain('"card":"m|GameTri3_t9","g":1');
  await page.getByRole('link', { name: 'Back to the games' }).click();
  await expect(page.getByTestId('games-queue')).toContainText('0 due · 0 new today');
  // Nothing wider than the phone.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('the home counts today’s game cards from the deck as last read, after a reload too (§5.158)', async ({ page }) => {
  await setUp(page);
  // Never read on this device: no row, and Games says nothing more.
  await expect(page.getByTestId('today')).toBeVisible();
  await expect(page.getByTestId('today-games')).toHaveCount(0);
  await page.getByRole('link', { name: 'Games', exact: true }).click();
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByTestId('games-queue')).toContainText('0 due · 3 new today');
  await page.evaluate(() => (location.hash = '#/'));
  await expect(page.getByTestId('today-games')).toHaveText('Game cards 0 due · 3 new');
  await expect(page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: /^Games/ })).toHaveText('Games');
  // A reload reads no game: the count comes from the deck kept.
  await page.reload();
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  await expect(page.getByTestId('today-games')).toHaveText('Game cards 0 due · 3 new');
  await page.getByTestId('today-games').getByRole('link').click();
  await expect(page).toHaveURL(/#\/games\/review$/);
  await expect(page.locator('.game-card')).toHaveAttribute('data-card', 'm|GameOne1_7');
});

test('a move tried again is judged ahead of the engine line’s search, which starts again after (§5.151)', async ({ page, isMobile }) => {
  // The end of the line after the blunder takes 5 s to search here: the move tried next doesn't wait for it.
  const slow = await serveSite({ engine: fakeEngine(SLOW, ENGINE_LINES, false, undefined, { [G2_LINE_END.key]: 5000 }) });
  try {
    await setUp(page, slow);
    await page.getByRole('link', { name: 'Games', exact: true }).click();
    await page.getByRole('button', { name: 'Refresh' }).click();
    await expect(page.getByTestId('games-status')).toContainText('Gist: 3 games read');
    await page.getByRole('link', { name: 'Review' }).click();
    const card = page.locator('.game-card');
    await expect(card).toHaveAttribute('data-card', 'm|GameOne1_7');
    await play(page, 'f3d4');
    await expect(page.getByTestId('game-feedback')).toHaveText('★ Best move!');
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(card).toHaveAttribute('data-card', 'm|GameTwo2_7');
    await play(page, 'g2g4');
    await expect(page.getByTestId('game-feedback')).toHaveText(/Blunder/);
    await expect(page.getByTestId('engine-line')).toHaveText(/4\. g4 Nxg4 5\. e3/);
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(card).toHaveAttribute('data-phase', 'asking');
    await play(page, 'a2a3');
    await expect(page.getByTestId('game-feedback')).toHaveText('Good · −2.9%', { timeout: 3000 });
    // The line's end was being searched: stopped for the move, the move checked with the card's
    // best lines' moves and the game's own in one deeper search (§5.287), then the line's end searched again.
    const go = `go depth ${isMobile ? 16 : 18} movetime 8000`;
    const check = `go depth ${isMobile ? 20 : 22} movetime 15000 searchmoves g1f3 c1g5 a2a3`;
    const at = (cmds: string[]) => cmds.lastIndexOf(check);
    await expect.poll(() => commands(slow.requests).slice(at(commands(slow.requests)) - 5)).toEqual([
      `position fen ${G2_LINE_END.fen}`,
      go,
      'stop',
      'setoption name MultiPV value 3',
      `position fen ${G2_AT.fen}`,
      check,
      'setoption name MultiPV value 1',
      `position fen ${G2_LINE_END.fen}`,
      go,
    ]);
    // The position after a3 is never searched on its own: the check judged it.
    expect(commands(slow.requests).some((c) => c.startsWith(`position fen ${G2_A3.key} `))).toBe(false);
    await expect(card).toContainText('checked at depth');
  } finally {
    await slow.close();
  }
});

test('a move played while the card’s lines are still searched: the lines taken within the six seconds, then the check (§5.209, §5.287)', async ({ page, isMobile }) => {
  // The first card's lines would take 20 s here: h3, played at once, is judged from them as they
  // stand 3.5 s after it: not among them, it is checked with their moves in one deeper search
  // (§5.287), which judges it; the lines searched on after.
  const checkMoves = 'f3d4 h2h3 f3e5';
  const slow = await serveSite({ engine: fakeEngine(SLOW, ENGINE_LINES, false, undefined, { [G1_AT.key]: 20_000, [`${G1_AT.key}|${checkMoves}`]: SLOW }) });
  try {
    await setUp(page, slow);
    await page.getByRole('link', { name: 'Games', exact: true }).click();
    await page.getByRole('button', { name: 'Refresh' }).click();
    await expect(page.getByTestId('games-status')).toContainText('Gist: 3 games read');
    await page.getByRole('link', { name: 'Review' }).click();
    const card = page.locator('.game-card');
    await expect(card).toHaveAttribute('data-card', 'm|GameOne1_7');
    await expect.poll(() => commands(slow.requests)).toContain(`position fen ${G1_AT.fen}`);
    await play(page, 'h2h3');
    await expect(page.getByTestId('game-feedback')).toHaveText('Stockfish is judging…');
    const t0 = Date.now();
    await expect(page.getByTestId('game-feedback')).toHaveText('Checking deeper…', { timeout: 5000 });
    expect(Date.now() - t0).toBeGreaterThan(3000);
    // Nothing told or recorded before the check answers.
    await expect(card).not.toContainText('Recorded:');
    await expect(page.getByTestId('game-feedback')).toHaveText('Mistake · −11.4%', { timeout: 6000 });
    await expect(card).toContainText('Recorded: Again');
    const depth = isMobile ? 16 : 18;
    const check = `go depth ${isMobile ? 20 : 22} movetime 15000 searchmoves ${checkMoves}`;
    const at = (cmds: string[]) => cmds.indexOf(check);
    // The lines' search stopped, the check run, then the lines on.
    await expect.poll(() => commands(slow.requests).slice(at(commands(slow.requests)) - 4)).toEqual([
      `position fen ${G1_AT.fen}`,
      `go depth ${depth} movetime 8000`,
      'stop',
      `position fen ${G1_AT.fen}`,
      check,
      `position fen ${G1_AT.fen}`,
      `go depth ${depth} movetime 8000`,
    ]);
    expect(commands(slow.requests).some((c) => c.startsWith(`position fen ${G1_H3.key} `))).toBe(false);
  } finally {
    await slow.close();
  }
});

test('a move that isn’t the lines’ best, played once they are deep enough to compare it with: checked at once (§5.319)', async ({ page, isMobile }) => {
  // The card's lines reach the depth before the last after 3 s and end after 6 s: h3, played in between, is not in them.
  const slow = await serveSite({ engine: fakeEngine(SLOW, ENGINE_LINES, false, {}, { [G1_AT.key]: 6000, [`${G1_AT.key}|f3d4 h2h3 f3e5`]: 3000 }) });
  try {
    await setUp(page, slow);
    await page.getByRole('link', { name: 'Games', exact: true }).click();
    await page.getByRole('button', { name: 'Refresh' }).click();
    await expect(page.getByTestId('games-status')).toContainText('Gist: 3 games read');
    await page.getByRole('link', { name: 'Review' }).click();
    const card = page.locator('.game-card');
    await expect(card).toHaveAttribute('data-card', 'm|GameOne1_7');
    const lines = `go depth ${isMobile ? 16 : 18} movetime 8000`;
    await expect.poll(() => commands(slow.requests)).toContain(lines);
    await page.waitForTimeout(3300);
    await play(page, 'h2h3');
    await expect(page.getByTestId('game-feedback')).toHaveText('Checking deeper…', { timeout: 1500 });
    // The engine's command reaches the test's log a moment after the text shows.
    await expect
      .poll(() => {
        const cmds = commands(slow.requests);
        return cmds[cmds.indexOf(lines) + 1];
      })
      .toBe('stop');
    // The grade so far shown, nothing recorded from it.
    await expect(card.getByTestId('grade-so-far')).toContainText('So far: ? Mistake · −11.4%');
    await expect(card).not.toContainText('Recorded:');
    await expect(page.getByTestId('game-feedback')).toHaveText('Mistake · −11.4%');
    await expect(card.getByTestId('grade-so-far')).toHaveCount(0);
    await expect(card).toContainText('Recorded: Again');
  } finally {
    await slow.close();
  }
});

test('a mistake made into a sequence on the analysis board, checked, saved in its place and drilled (§5.56)', async ({ page }) => {
  const w = await setUp(page);
  await page.getByRole('link', { name: 'Games', exact: true }).click();
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByTestId('games-queue')).toContainText('0 due · 3 new today');
  await page.getByTestId('game-row').filter({ hasText: 'Blackburne' }).click();
  await page.getByTestId('game-item').getByRole('button', { name: 'Make a sequence' }).click();
  // The board from the player's side (the owner's request, 2026-10-08).
  await expect(page).toHaveURL(/#\/analysis\?fen=.*&seq=GameOne1_7&side=white&back=%23%2Fgames%2FGameOne1$/);

  // The refutation, and the castle that follows.
  for (const [from, to] of [['f3', 'd4'], ['e5', 'd4'], ['e1', 'g1']] as const) {
    await clickSquare(page, from, 'white');
    await clickSquare(page, to, 'white');
  }
  await expect(page.locator('.notation')).toContainText('O-O');
  await page.getByRole('button', { name: 'Save as a sequence…' }).click();
  const dialog = page.getByTestId('sequence-dialog');
  await expect(dialog.getByTestId('sequence-main')).toHaveText('Nxd4 exd4 O-O');
  await expect(dialog).toContainText('2 moves to find');
  // d3 is within 5 points of O-O there, and no line has it.
  await expect(dialog.getByTestId('sequence-warnings')).toContainText('d3 is as good');
  await expect(dialog).toContainText('takes the mistake (Nxe5) out');
  // The sequence takes the mistake's priority, Normal here; saved as High (§5.171).
  await expect(dialog.getByRole('combobox', { name: 'Priority' })).toHaveValue('normal');
  await dialog.getByRole('combobox', { name: 'Priority' }).selectOption('high');
  await dialog.getByRole('button', { name: 'Save anyway' }).click();
  await expect(dialog.getByTestId('sequence-saved')).toBeVisible();
  await dialog.getByRole('link', { name: 'Back to the games' }).click();
  // The mistake out, the sequence in.
  await expect(page.getByTestId('games-queue')).toContainText('0 due · 3 new today');

  await page.getByRole('link', { name: 'Review' }).click();
  const card = page.locator('.game-card');
  await expect(card).toHaveAttribute('data-card', /^m\|_practice_tactic_\d+_[a-z0-9]+_t6$/);
  await play(page, 'f3d4');
  await expect(card).toHaveAttribute('data-step', '2');
  await expect(card).toHaveAttribute('data-phase', 'asking');
  await play(page, 'e1g1');
  await expect(page.getByTestId('game-feedback')).toHaveText('Solved');
  await expect(card).toContainText('Recorded: Easy');

  await page.locator('.chip').click();
  await expect
    .poll(() => [...w.git.textsOf()].filter(([p]) => p.startsWith('progress/')).map(([, t]) => t).join(''), { timeout: 15_000 })
    .toMatch(/"k":"review","card":"m\|_practice_tactic_[^"]+","g":4/);
  const log = [...w.git.textsOf()].filter(([p]) => p.startsWith('progress/')).map(([, t]) => t).join('');
  expect(log).toContain('"k":"drop","card":"m|GameOne1_7","on":true');
  expect(log).toMatch(/"k":"saved","card":"m\|_practice_tactic_[^"]+","item":\{"kind":"tactic"/);
  expect(log).toMatch(/"k":"rank","card":"m\|_practice_tactic_[^"]+","p":"high"/);
});

test('a game card’s priority: set on the game’s page and on the card, High asked first, Low set on the card under review, synced (§5.171)', async ({ page }) => {
  const w = await setUp(page);
  await page.getByRole('link', { name: 'Games', exact: true }).click();
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByTestId('games-queue')).toContainText('0 due · 3 new today');
  // By the drop alone, Blackburne's mistake comes first; the queen's gambit's, set High, goes before it.
  await page.getByTestId('game-row').filter({ hasText: 'Queen’s Gambit' }).click();
  const select = page.getByTestId('game-item').getByRole('combobox', { name: 'Priority' });
  await expect(select).toHaveValue('normal');
  await select.selectOption('high');
  await expect(select).toHaveValue('high');
  await page.locator('.back').click();

  await page.getByRole('link', { name: 'Review' }).click();
  const card = page.locator('.game-card');
  await expect(card).toHaveAttribute('data-card', 'm|GameTwo2_7');
  const rank = card.getByTestId('rank');
  await expect(rank).toHaveAttribute('data-rank', 'high');
  await expect(rank.getByRole('button', { name: 'High' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(card).toHaveAttribute('data-card', 'm|GameOne1_7');
  // Low on the card under review: a session already dealt keeps its order.
  await rank.getByRole('button', { name: 'Low' }).click();
  await expect(rank).toHaveAttribute('data-rank', 'low');
  await expect(rank.getByRole('button', { name: 'Low' })).toHaveAttribute('aria-pressed', 'true');
  await expect(card).toHaveAttribute('data-card', 'm|GameOne1_7');

  await page.locator('.chip').click();
  await expect
    .poll(() => [...w.git.textsOf()].filter(([p]) => p.startsWith('progress/')).map(([, t]) => t).join(''), { timeout: 15_000 })
    .toContain('"k":"rank","card":"m|GameOne1_7","p":"low"');
  const log = [...w.git.textsOf()].filter(([p]) => p.startsWith('progress/')).map(([, t]) => t).join('');
  expect(log).toContain('"k":"rank","card":"m|GameTwo2_7","p":"high"');
  // Back on the game's page, the mistake shows Low.
  await page.evaluate(() => (location.hash = '#/games/GameOne1'));
  await expect(page.getByTestId('game-item').getByRole('combobox', { name: 'Priority' })).toHaveValue('low');
});

test('the games’ own explorer: moves and results by position, the list filtered, the opening name (§6)', async ({ page }) => {
  await setUp(page);
  await page.getByRole('link', { name: 'Games', exact: true }).click();
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByTestId('games-count')).toHaveText('4 of 4');
  const ex = page.getByTestId('games-explorer');
  await ex.locator('summary').click();
  const rows = ex.getByTestId('explorer-rows');
  await expect(rows.locator('tbody tr')).toHaveCount(2);
  await expect(rows.locator('tbody tr').first()).toContainText('e4');
  await expect(rows.locator('tbody tr').first()).toContainText('3');
  // Each move's score against what the two ratings predicted (§5.126): 1800 against 1850 here.
  await expect(rows.locator('th').last()).toHaveText('± Elo');
  const vs = rows.locator('tbody tr').first().locator('td.vs-expected');
  await expect(vs).toHaveText(/^([+−]\d+|0)$/);
  await expect(vs).toHaveAttribute('title', /^You scored \d+% in 3 games with both ratings, where the ratings predicted 43%: [+−]?\d+\. Performance \d+ against opponents averaging 1850\. Few games/);
  await rows.getByRole('button', { name: 'e4' }).click();
  await expect(page.getByTestId('games-count')).toHaveText('3 of 4 reaching the explorer’s position');
  await rows.getByRole('button', { name: 'e5' }).click();
  await expect(page.getByTestId('games-count')).toHaveText('2 of 4 reaching the explorer’s position');
  // Of the two games here, one carries an opening name.
  await expect(ex.getByTestId('explorer-name')).toHaveText('Blackburne Shilling Gambit');
  await expect(rows.locator('tbody tr')).toHaveCount(2);
  await ex.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByTestId('games-count')).toHaveText('3 of 4 reaching the explorer’s position');
  // The one game through 1... d6 carries no opening name: the bundled list's (§5.181).
  await rows.getByRole('button', { name: 'd6' }).click();
  await expect(page.getByTestId('games-count')).toHaveText('1 of 4 reaching the explorer’s position');
  await expect(ex.getByTestId('explorer-name')).toHaveText('Pirc Defense');
  // That game's own head names it by its moves.
  await page.getByTestId('game-row').click();
  await expect(page.getByTestId('game-opening')).toHaveText('Pirc Defense: Kholmov System');
  await page.locator('.back').click();
  await ex.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByTestId('games-count')).toHaveText('3 of 4 reaching the explorer’s position');
  await rows.getByRole('button', { name: 'e5' }).click();
  await ex.getByRole('button', { name: 'Practise from here' }).click();
  await expect(page.locator('.practice-game .train-counters')).toContainText('Practice · Blackburne Shilling Gambit');
  // Nothing wider than the phone.
  await page.goBack();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('Hide time trouble: the mistake marked, then left out of the counts and the game cards, kept on the device (§6)', async ({ page }) => {
  await setUp(page);
  await page.getByRole('link', { name: 'Games', exact: true }).click();
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByTestId('games-queue')).toContainText('0 due · 3 new today');
  const qgd = page.getByTestId('game-row').filter({ hasText: 'Queen’s Gambit Declined' });
  await expect(qgd).toContainText('1✗');
  await qgd.click();
  await expect(page.getByTestId('game-item')).toContainText('⏱');
  await page.locator('.back').click();
  const chip = page.locator('label.chip', { hasText: 'Hide time trouble' }).locator('input');
  await chip.check();
  await expect(page.getByTestId('games-queue')).toContainText('0 due · 2 new today');
  await expect(qgd).toContainText('—');
  // Kept (the setting is this device's; the test's start script writes the settings on every load, so no reload here).
  await page.evaluate(() => (location.hash = '#/'));
  await page.getByRole('link', { name: 'Games', exact: true }).click();
  await expect(chip).toBeChecked();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('repworks-games') ?? '{}').filters?.hideTimeTrouble)).toBe(true);
  await expect(page.getByTestId('games-queue')).toContainText('0 due · 2 new today');
  await chip.uncheck();
  await expect(page.getByTestId('games-queue')).toContainText('0 due · 3 new today');
});

test('a note on a game card: written on its position with a line and an arrow, shown once answered, its line on the board, synced (§5.91)', async ({ page }) => {
  const w = await setUp(page);
  await page.getByRole('link', { name: 'Games', exact: true }).click();
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByTestId('games-count')).toHaveText('4 of 4');
  await page.getByRole('link', { name: 'Review' }).click();
  const card = page.locator('.game-card');
  await expect(card).toHaveAttribute('data-card', 'm|GameOne1_7');
  // Not before the card is answered: it would give the move away.
  await expect(page.getByTestId('note-button')).toHaveCount(0);
  await play(page, 'f3d4');
  await expect(page.getByTestId('game-feedback')).toHaveText(/Best move/);
  await page.getByTestId('note-button').click();

  // The dialog's own board, at the card's position.
  const dialog = page.locator('dialog.note-dialog');
  await expect(dialog).toBeVisible();
  const at = async (sq: string) => {
    const box = (await dialog.locator('cg-board').boundingBox())!;
    const file = sq.charCodeAt(0) - 97;
    const rank = Number(sq[1]) - 1;
    return { x: box.x + ((file + 0.5) * box.width) / 8, y: box.y + ((7 - rank + 0.5) * box.height) / 8 };
  };
  const click = async (sq: string) => {
    const p = await at(sq);
    await page.mouse.click(p.x, p.y);
  };
  await dialog.getByTestId('note-text').fill('Nxe5? drops a piece:');
  // A line played on the board, into the words with its move numbers. Under a loaded machine the
  // dialog's board may not take moves yet when it shows (it was flaky in the full run): the knight
  // is picked up once it shows as selected, as a person would see it, then moved.
  await expect(async () => {
    await click('f3');
    await expect(dialog.locator('cg-board square.selected')).toHaveCount(1, { timeout: 500 });
  }).toPass();
  await click('e5');
  // Chessground reports a move a tick later (setTimeout): till then Black's pieces don't move.
  await expect(dialog.getByTestId('note-line')).toContainText('Line: 4. Nxe5');
  await click('d8');
  await click('g5');
  await expect(dialog.getByTestId('note-line')).toContainText('Line: 4. Nxe5 Qg5');
  await dialog.getByRole('button', { name: 'Add to the note' }).click();
  await expect(dialog.getByTestId('note-text')).toHaveValue('Nxe5? drops a piece: (4. Nxe5 Qg5)');
  // An arrow on the position: a right-drag, or ✎ on a touch screen.
  const toggle = dialog.getByRole('button', { name: 'Draw mode' });
  const touch = await toggle.isVisible();
  if (touch) await toggle.click();
  const a = await at('d8');
  const b = await at('g5');
  await page.mouse.move(a.x, a.y);
  await page.mouse.down({ button: touch ? 'left' : 'right' });
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up({ button: touch ? 'left' : 'right' });
  await expect(dialog.getByTestId('note-line')).toContainText('1 arrow or circle');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);

  // Shown under the board, its line clickable from the card's position, its arrow on request.
  const note = page.getByTestId('card-note');
  await expect(note).toHaveText('Nxe5? drops a piece: (4. Nxe5 Qg5)');
  await note.getByRole('button', { name: 'Qg5' }).click();
  await expect(page.locator('.preview-bar')).toContainText('From the comment: Nxe5 Qg5');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.preview-bar')).toContainText('From the comment: Nxe5');
  await page.keyboard.press('Escape');
  await expect(page.locator('.preview-bar')).toHaveCount(0);
  await page.getByTestId('note-arrows').click();
  await expect(page.locator('.train-board cg-container svg.cg-shapes line')).toHaveCount(1);
  await page.getByTestId('note-arrows').click();
  await expect(page.locator('.train-board cg-container svg.cg-shapes line')).toHaveCount(0);

  // Synced as one comment: the words, then the arrow as Lichess writes it.
  await page.locator('.chip').click();
  const notes = () => [...w.git.textsOf()].filter(([p]) => p.startsWith('progress/')).map(([, t]) => t).join('').match(/"k":"note".*/g) ?? [];
  await expect.poll(notes, { timeout: 15_000 }).toEqual(['"k":"note","card":"m|GameOne1_7","text":"Nxe5? drops a piece: (4. Nxe5 Qg5) [%cal Gd8g5]"}']);

  // Edited: the words come back as written; deleted, it is gone.
  await expect(page.getByTestId('note-button')).toHaveText('✎ Edit the note');
  await page.getByTestId('note-button').click();
  await expect(dialog.getByTestId('note-text')).toHaveValue('Nxe5? drops a piece: (4. Nxe5 Qg5)');
  await dialog.getByRole('button', { name: 'Delete the note' }).click();
  await expect(note).toHaveCount(0);
  await expect(page.getByTestId('note-arrows')).toHaveCount(0);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('the analyzer’s games converted into the data repo (§5.163): read with nothing set up, a later month after a sync, never written by the device', async ({ page }) => {
  const { git, github } = world();
  // What scripts/games-to-data.mjs writes for the three analysed games (one UTC month).
  const first = planGamesFiles(new Map(), readGamesFile(GAMES).games, gamesPath).write;
  expect([...first.keys()]).toEqual(['games/2026-09.jsonl']);
  git.commitIfHead(git.head, 'analyzer: 3 new game(s), 0 changed', first, []);
  await serveGithub(page, github);
  await page.route('https://api.chess.com/**', (route) => route.abort('failed'));
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  await page.getByRole('link', { name: 'Games', exact: true }).click();
  // No gist and no name on this device: the repo's games come in by themselves.
  await expect(page.getByTestId('games-count')).toHaveText('3 of 3');
  await expect(page.getByTestId('games-queue')).toContainText('0 due · 3 new today');
  await page.getByTestId('game-row').filter({ hasText: 'Blackburne' }).click();
  await expect(page.getByTestId('game-item')).toHaveText(/Mistake at move 4 \(Nxe5/);
  await page.goBack();
  // The analyzer's next run: a game of the next month, converted and pushed from elsewhere.
  const later = { ...GAMES, games: [{ ...GAMES.games[0]!, id: 'GameFou4', createdAt: Date.UTC(2026, 9, 2) }] };
  const next = planGamesFiles(git.textsOf(), readGamesFile(later).games, gamesPath).write;
  expect([...next.keys()]).toEqual(['games/2026-10.jsonl']);
  git.commitIfHead(git.head, 'analyzer: 1 new game(s), 0 changed', next, []);
  await page.reload();
  await expect(page.getByTestId('games-count')).toHaveText('4 of 4');
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByTestId('games-status')).toHaveText('Data repo: unchanged since the last read.');
  // The device's own commits (its device file at setup, its syncs) leave the games' files as written.
  expect(new Map([...git.textsOf()].filter(([path]) => path.startsWith('games/')))).toEqual(new Map([...first, ...next]));
});
