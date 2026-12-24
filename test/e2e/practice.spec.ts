// Practice (PLAN.md §5.57), on a desktop viewport and an emulated phone: a game played on from the
// start against the fake explorer (a Lichess login on the device), with the fake engine judging the
// user's moves (a blunder among them), stopped after five moves; its review (stepped through, the
// key move's card, badge and eval, its best move, best line and refutation, a retry, saved as a
// practice mistake), the history entry after a reload, and the events synced.
// Then an advantage card from mistake-lab's Gist, drilled in the game cards' session: the user's
// move lets the advantage fall to +0.6, which ends the drill as a collapse, graded Again.
// Then (PLAN.md §6, item 2) a game as Black from 1.e4 against the test repertoire (1...c5 2.Nf3 d6
// 3.d4 cxd4): 2...e6 taken back ("isn't your repertoire"), the hint, 2...d6 played; a premove
// (3...cxd4) set while the opponent thinks and played after its move; the page reloaded and the game
// resumed; its review showing the corrected deviation. Then (§6, item 3) a game from an Italian
// position where 4.Bxf7+ Kxf7 5.Ng5+ is a tactic: played and stopped, the tactic detected by the
// scan on the fake engine, tried on the board, discarded and back, saved and synced.
// Then (§5.323) the user's clock: chosen, run after its free seconds, stopped while the page is hidden
// and over a reload, the increment, and the game lost on time.
import { test, expect, type Page } from '@playwright/test';
import { Chess } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import type { FakeGit } from '../support/fakeGit.ts';
import { REPO, TOKEN } from '../support/syncWorld.ts';
import { clickSquare } from './board.ts';
import { commands, fakeEngine, SLOW } from './engine.ts';
import { fakeExplorer, lichessLogin, serveExplorer } from './explorer.ts';
import { serveGithub, world } from './github.ts';
import { serveSite, type SiteServer } from './server.ts';

function after(sans: string[]): { fen: string; key: string } {
  const pos = Chess.default();
  for (const san of sans) pos.play(parseSan(pos, san)!);
  const fen = makeFen(pos.toSetup());
  return { fen, key: fen.split(' ').slice(0, 4).join(' ') };
}

// The game: 1.e4 c5 2.Nf3 d6 3.d4? (the engine wanted Bb5+) cxd4 4.Nxd4 Nf6 5.Nc3 a6.
const GAME = ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6'];
const BEFORE_D4 = after(GAME.slice(0, 4));
const AFTER_D4 = after(GAME.slice(0, 5));
const ADV = 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Nb8 d4 Nbd7'.split(' ');
const PEAK = after(ADV.slice(0, 18));
const ITALIAN = 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
const fenKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ');
function from(fen: string, sans: string[]): { fen: string; key: string } {
  const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
  for (const san of sans) pos.play(parseSan(pos, san)!);
  const f = makeFen(pos.toSetup());
  return { fen: f, key: fenKey(f) };
}
const T1 = from(ITALIAN, ['Bxf7+']);
const T2 = from(ITALIAN, ['Bxf7+', 'Kxf7']);
const T3 = from(ITALIAN, ['Bxf7+', 'Kxf7', 'Ng5+']);
const T4 = from(ITALIAN, ['Bxf7+', 'Kxf7', 'Ng5+', 'Ke8']);
// §5.136: 3.Nc3 isn't among the first search's three lines and the position after it scores low
// (a blunder); the deeper search of those moves and Nc3 puts it close behind the best.
const TWO_KNIGHTS = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
const AFTER_NC3 = from(TWO_KNIGHTS, ['Nc3']);
const RECHECKED = 'f1b5 f1c4 d2d4 b1c3';

let site: SiteServer;
test.beforeAll(async () => {
  site = await serveSite({
    engine: fakeEngine(SLOW, {
      // Five lines, for the review's deepening at MultiPV 5 (§5.288); the judges' searches read the first three.
      [BEFORE_D4.key]: [
        [1, 80, 'f1b5 c8d7'],
        [2, 70, 'c2c3 g8f6'],
        [3, 60, 'b1c3 g8f6'],
        [4, 50, 'd2d3 g8f6'],
        [5, 40, 'h2h3 g8f6'],
      ],
      // Black to move after 3.d4: +1.5 for Black.
      [AFTER_D4.key]: [[1, 150, 'c5d4 f3d4']],
      // 3.d4 searched again with the three lines' moves (§5.136): still a blunder.
      [`${BEFORE_D4.key}|f1b5 c2c3 b1c3 d2d4`]: [
        [1, 80, 'f1b5 c8d7'],
        [2, 70, 'c2c3 g8f6'],
        [3, 60, 'b1c3 g8f6'],
        [4, -150, 'd2d4 c5d4'],
      ],
      // Retries in the review, outside the deepened five lines: compared with the best and the close second (§5.319).
      [`${BEFORE_D4.key}|f1b5 c2c3 g2g3`]: [
        [1, 80, 'f1b5 c8d7'],
        [2, 70, 'c2c3 g8f6'],
        [3, -20, 'g2g3 g8f6'],
      ],
      [`${BEFORE_D4.key}|f1b5 c2c3 a2a3`]: [
        [1, 80, 'f1b5 c8d7'],
        [2, 70, 'c2c3 g8f6'],
        [3, 0, 'a2a3 g8f6'],
      ],
      // The tactic: 4.Bxf7+ the only good move, Kxf7 forced, 5.Ng5+ the only good move again, then nothing unique.
      [fenKey(ITALIAN)]: [
        [1, 700, 'c4f7 e8f7 f3g5'],
        [2, 0, 'd2d3 g8f6'],
        [3, -50, 'e1g1 g8f6'],
      ],
      [T1.key]: [
        [1, -600, 'e8f7 f3g5'],
        [2, -900, 'e8f8 d2d4'],
        [3, -950, 'e8e7 d2d4'],
      ],
      [T2.key]: [
        [1, 650, 'f3g5 f7e8'],
        [2, 100, 'd2d4 c5d4'],
        [3, 50, 'd1e2 d7d6'],
      ],
      [T3.key]: [
        [1, -650, 'f7e8 d1h5'],
        [2, -2000, 'f7f8 d1f3'],
        [3, -2000, 'f7g6 d1g4'],
      ],
      [T4.key]: [
        [1, 300, 'd1f3 g8f6'],
        [2, 290, 'd1h5 g7g6'],
        [3, 280, 'b1c3 g8f6'],
      ],
      [fenKey(TWO_KNIGHTS)]: [
        [1, 40, 'f1b5 a7a6'],
        [2, 35, 'f1c4 g8f6'],
        [3, 25, 'd2d4 e5d4'],
      ],
      [AFTER_NC3.key]: [[1, 120, 'g8f6 f1b5']],
      [`${fenKey(TWO_KNIGHTS)}|${RECHECKED}`]: [
        [1, 40, 'f1b5 a7a6'],
        [2, 35, 'f1c4 g8f6'],
        [3, 30, 'b1c3 g8f6'],
        [4, 25, 'd2d4 e5d4'],
      ],
      [PEAK.key]: [
        [1, 60, 'd2d4 b8d7'],
        [2, 50, 'd2d3 b8d7'],
        [3, 40, 'a2a4 c8b7'],
      ],
      // The depth before the last puts a third line 0.60 higher: a retry's grade changes as it is checked.
    }, false, { 3: 60 }, { [`${BEFORE_D4.key}|f1b5 c2c3 g2g3`]: 3000, [`${BEFORE_D4.key}|f1b5 c2c3 a2a3`]: 12_000 }),
  });
});
test.afterAll(async () => {
  await site.close();
});

const players = { white: { user: { name: 'Me', id: 'me' }, rating: 1800 }, black: { user: { name: 'Rival', id: 'rival' }, rating: 1850 } };
const GAMES = {
  version: 2,
  usernames: ['me'],
  games: [{ id: 'GameAdv1', rated: true, speed: 'rapid', createdAt: 1_790_000_000_000, status: 'resign', winner: 'black', players, opening: { name: 'Ruy Lopez' }, moves: ADV.join(' '), analysis: ADV.map((_, i) => ({ eval: i < 14 ? 30 : 400 })) }],
};

async function setUp(page: Page): Promise<{ git: FakeGit }> {
  const { git, github } = world();
  await serveGithub(page, github);
  // The opponent's moves: one move with its games at each position the game reaches.
  const ex = fakeExplorer();
  for (let i = 1; i < GAME.length; i += 2) {
    const at = after(GAME.slice(0, i));
    const pos = Chess.default();
    for (const san of GAME.slice(0, i)) pos.play(parseSan(pos, san)!);
    const move = parseSan(pos, GAME[i]!)!;
    ex.games.set(at.key, [{ san: GAME[i]!, uci: makeUci(move), white: 40, draws: 20, black: 40 }]);
  }
  await serveExplorer(page, ex);
  await lichessLogin(page);
  const cors = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
  await page.route('https://api.github.com/gists/**', (route) => route.fulfill({ status: 200, headers: { ...cors, etag: '"g1"' }, body: JSON.stringify({ files: { 'mistakelab_games.json': { size: 9, truncated: false, content: JSON.stringify(GAMES) } } }) }));
  await page.route('https://lichess.org/api/games/user/**', (route) => route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/x-ndjson' }, body: '' }));
  await page.addInitScript(() => localStorage.setItem('repworks-games', JSON.stringify({ gist: '0123456789abcdef0123' })));
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  return { git };
}

const progressLog = (git: FakeGit) =>
  [...git.textsOf()]
    .filter(([p]) => p.startsWith('progress/'))
    .map(([, t]) => t)
    .join('');

test('a practice game: played against the explorer, stopped, reviewed, kept in the history and synced', async ({ page, isMobile }) => {
  const { git } = await setUp(page);
  await page.evaluate(() => (location.hash = '#/practice?fen=' + encodeURIComponent('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')));
  const game = page.locator('.practice-game');
  await expect(game).toHaveAttribute('data-phase', 'user');
  for (let i = 0; i < GAME.length; i += 2) {
    const pos = Chess.default();
    for (const san of GAME.slice(0, i)) pos.play(parseSan(pos, san)!);
    const m = parseSan(pos, GAME[i]!)! as { from: number; to: number };
    const sq = (n: number) => 'abcdefgh'[n % 8]! + String(Math.floor(n / 8) + 1);
    await clickSquare(page, sq(m.from), 'white');
    await clickSquare(page, sq(m.to), 'white');
    // The opponent's reply from the database: two moves more.
    await expect(game).toHaveAttribute('data-moves', String(i + 2));
    await expect(game).toHaveAttribute('data-phase', 'user');
  }
  await expect(page.getByText(/Opponent: DB \(100\)/)).toBeVisible();
  // Take back (a misclick): the last move and the opponent's answer off, the user to move; played again.
  await game.getByTestId('practice-takeback').click();
  await expect(game).toHaveAttribute('data-moves', String(GAME.length - 2));
  await expect(game).toHaveAttribute('data-phase', 'user');
  await clickSquare(page, 'b1', 'white');
  await clickSquare(page, 'c3', 'white');
  await expect(game).toHaveAttribute('data-moves', String(GAME.length));
  await expect(game).toHaveAttribute('data-phase', 'user');
  // No move feedback while playing unless it is turned on (the owner's request, 2026-10-09).
  const moves = page.getByTestId('practice-moves');
  await expect(page.getByTestId('practice-feedback')).toHaveText(/^Your move/);
  await expect(moves.locator('.practice-cls')).toHaveCount(0);
  await page.getByTestId('practice-feedback-toggle').check();
  await expect(moves.locator('.practice-cls').first()).toBeVisible();
  // 3.d4, told worse than good, searched again deeper with the lines' moves: still a blunder.
  await expect(moves).toContainText('3. d4??');
  expect(commands(site.requests)).toContain(`go depth ${isMobile ? 20 : 22} movetime 15000 searchmoves f1b5 c2c3 b1c3 d2d4`);
  await page.getByTestId('practice-feedback-toggle').uncheck();
  await expect(moves.locator('.practice-cls')).toHaveCount(0);
  await page.getByRole('button', { name: 'Stop & review' }).click();

  const review = page.getByTestId('practice-review');
  await expect(review.getByTestId('practice-end')).toContainText('Stopped.');
  await expect(review.getByTestId('practice-accuracy')).toContainText('1 key move');
  await expect(review.getByTestId('practice-keys')).toContainText('d4');
  // The graph: White's light area from the bottom, the user being White.
  const graph = review.locator('.review-graph');
  await expect(graph).toHaveAttribute('data-color', 'white');
  await expect(graph.locator('.eval-area')).toHaveAttribute('d', / L[\d.]+,100 L[\d.]+,100 Z$/);
  // Analyse, and ← comes back to the review as it was (the owner's request, 2026-10-08).
  await review.locator('.review-actions').getByRole('button', { name: 'Analyse' }).click();
  await expect(page).toHaveURL(/#\/analysis\?/);
  await page.locator('.chapter-head .back').click();
  await expect(review.getByTestId('practice-end')).toContainText('Stopped.');
  await expect(review.getByTestId('practice-keys')).toContainText('d4');
  // The whole game stepped through: the review opens on the last move; ← → and Home step it.
  await expect(review).toHaveAttribute('data-at', '9');
  await page.keyboard.press('ArrowLeft');
  await expect(review).toHaveAttribute('data-at', '8');
  await page.keyboard.press('Home');
  await expect(review).toHaveAttribute('data-at', '-1');
  await review.getByRole('button', { name: 'Forward' }).click();
  await expect(review).toHaveAttribute('data-at', '0');
  // The key move: its card, its classification on the board, the eval bar from the judges.
  await review.getByTestId('practice-keys').getByRole('button', { name: 'd4' }).click();
  await expect(review).toHaveAttribute('data-at', '4');
  const card = review.getByTestId('review-move');
  await expect(card).toContainText('Blunder · 3. d4');
  await expect(review.getByTestId('board-badge')).toHaveAttribute('title', 'Blunder');
  // Its position deepened in the background since the review opened (§5.288): depth 24, five lines.
  await expect(card.getByTestId('review-deep')).toHaveText('Analysed to depth 24. d4 isn’t among its best 5.');
  expect(commands(site.requests)).toContain('go depth 24 movetime 300000');
  await expect(review.getByTestId('review-eval')).toHaveAttribute('aria-label', 'Eval −1.5');
  // Show best: the best move named, its arrow on the position before.
  await card.getByRole('button', { name: 'Show best' }).click();
  await expect(review).toHaveAttribute('data-view', 'best');
  await expect(card.getByTestId('review-best')).toContainText('Best: Bb5+');
  // Show line: the best move and the engine's line after it, stepped with →.
  await card.getByRole('button', { name: 'Show line' }).click();
  const line = review.getByTestId('engine-line');
  await expect(line).toContainText('Best line: 3. Bb5+');
  await expect(line.locator('.game-moves')).toContainText('3. Bb5+ Bd7');
  await expect(line).toHaveAttribute('data-idx', '0');
  await page.keyboard.press('ArrowRight');
  await expect(line).toHaveAttribute('data-idx', '1');
  await line.getByRole('button', { name: '← Back' }).click();
  // Show refutation: the move played and the opponent's answer, opened on the answer.
  await card.getByRole('button', { name: 'Show refutation' }).click();
  await expect(line).toContainText('Refutation of 3. d4');
  await expect(line.locator('.game-moves')).toContainText('3. d4 cxd4 4. Nxd4');
  await expect(line).toHaveAttribute('data-idx', '1');
  await line.getByRole('button', { name: '← Back' }).click();
  // Retry: the best move found.
  await card.getByRole('button', { name: '↺ Retry' }).click();
  await expect(review).toHaveAttribute('data-view', 'retry');
  await clickSquare(page, 'f1', 'white');
  await clickSquare(page, 'b5', 'white');
  await expect(review.getByTestId('practice-retry')).toHaveText('★ Best move!');
  await expect(review.getByTestId('board-badge')).toHaveAttribute('title', 'Best move');
  // Judged from the deep analysis, at once.
  await expect(review.getByTestId('review-retry')).toContainText('is the engine’s top choice. · depth 24');
  // A move outside the five lines: compared in one search with the best and the close second alone,
  // its grade shown as the search deepens, then the verdict (§5.319).
  const checkDepth = isMobile ? 20 : 22;
  await review.getByRole('button', { name: '↺ Try again' }).click();
  await clickSquare(page, 'g2', 'white');
  await clickSquare(page, 'g3', 'white');
  await expect(review.getByTestId('practice-retry')).toHaveText('g3: Stockfish is judging…');
  const soFar = review.getByTestId('grade-so-far');
  // The fake engine's phone check, of depth 20, has 19 before it.
  await expect(soFar).toContainText(`So far: ?! Inaccuracy · −5.6% depth ${checkDepth - 1} of ${checkDepth}`);
  await expect(review.getByTestId('board-badge')).toHaveAttribute('title', 'Inaccuracy');
  await expect(review.getByTestId('practice-retry')).toHaveText('? Mistake');
  await expect(soFar).toHaveCount(0);
  await expect(review.getByTestId('review-retry')).toContainText(`gives up 14.2% winning chances. · depth ${checkDepth}`);
  expect(commands(site.requests)).toContain(`go depth ${checkDepth} movetime 15000 searchmoves f1b5 c2c3 g2g3`);
  // Left before its check ends: the check is stopped, nothing waits for it.
  await review.getByRole('button', { name: '↺ Try again' }).click();
  await clickSquare(page, 'a2', 'white');
  await clickSquare(page, 'a3', 'white');
  await expect.poll(() => commands(site.requests).at(-1)).toBe(`go depth ${checkDepth} movetime 15000 searchmoves f1b5 c2c3 a2a3`);
  await page.keyboard.press('ArrowLeft');
  await expect(review).toHaveAttribute('data-at', '3');
  await expect.poll(() => commands(site.requests).filter((c) => c === 'stop' || c.endsWith('a2a3')).at(-1)).toBe('stop');
  await page.keyboard.press('ArrowRight');
  await expect(card).toContainText('Blunder · 3. d4');
  // Saved at the priority chosen beside it (§5.172), which stays beside "✓ Saved".
  await expect(card.getByRole('combobox', { name: 'Priority' })).toHaveValue('normal');
  await card.getByRole('combobox', { name: 'Priority' }).selectOption('high');
  await card.getByRole('button', { name: '💾 Save as a mistake' }).click();
  await expect(review).toContainText('Saved: it is in your game cards.');
  await expect(card.getByRole('button', { name: '✓ Saved' })).toBeDisabled();
  await expect(card.getByRole('combobox', { name: 'Priority' })).toHaveValue('high');
  await expect(review).toContainText('Kept in the history.');

  // The game card judged from the analysis saved with it: no search of its position.
  const sent = commands(site.requests).length;
  await page.evaluate(() => (location.hash = '#/games/review'));
  const gameCardEl = page.locator('.game-card');
  await expect(gameCardEl).toHaveAttribute('data-card', /^m\|_practice_\d+_4$/);
  await clickSquare(page, 'f1', 'white');
  await clickSquare(page, 'b5', 'white');
  await expect(page.getByTestId('game-feedback')).toHaveText('★ Best move!');
  await expect(page.getByTestId('game-best')).toContainText('Best: Bb5+ (Bb5+ Bd7)');
  await expect(page.getByTestId('game-best')).toContainText('checked at depth 24');
  expect(commands(site.requests).slice(sent).filter((c) => c.startsWith(`position fen ${BEFORE_D4.fen}`))).toEqual([]);

  // After a reload: the game in the list, its review reopened.
  await page.evaluate(() => (location.hash = '#/games'));
  await page.reload();
  const row = page.getByTestId('history-row');
  await expect(row).toContainText('Practice');
  await expect(row).toContainText('Stopped');
  await row.click();
  await expect(page).toHaveURL(/#\/games\/history\/rev_\d+_[a-z0-9]+$/);
  await expect(page.getByTestId('practice-keys')).toContainText('d4');

  await page.locator('.chip').click();
  await expect.poll(() => progressLog(git), { timeout: 15_000 }).toMatch(/"k":"played","card":"h\|rev_/);
  const log = progressLog(git);
  expect(log).toContain('"k":"practice","card":"x|rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -","res":"loss"');
  expect(log).toMatch(/"k":"saved","card":"m\|_practice_\d+_4","item":\{"kind":"mistake"/);
  expect(log).toMatch(/"k":"saved","card":"m\|_practice_\d+_4","item":\{"kind":"mistake".*"deep":\{"d":24,"e":"SF\d+F?","l":\[\{"u":"f1b5","s":80,"pv":\["f1b5","c8d7"\]\}/);
  expect(log).toMatch(/"k":"rank","card":"m\|_practice_\d+_4","p":"high"/);
});

test('an advantage card drilled in the game cards’ session: a collapse, graded Again', async ({ page }) => {
  const { git } = await setUp(page);
  await page.getByRole('link', { name: 'Games', exact: true }).click();
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByTestId('games-queue')).toContainText('0 due · 1 new today');
  await page.getByRole('link', { name: 'Review' }).click();
  const card = page.locator('.game-card');
  await expect(card).toHaveAttribute('data-card', 'm|GameAdv1_a19');
  await expect(card).toContainText('you were +4.0 at move 10');
  await clickSquare(page, 'd2', 'white');
  await clickSquare(page, 'd4', 'white');
  await expect(page.getByTestId('practice-end')).toContainText('The advantage is gone');
  await expect(page.getByTestId('practice-end')).toContainText('Recorded: Again');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByTestId('games-done')).toContainText('1 card answered: 0 easy, 0 good, 0 hard, 1 again');
  await page.locator('.chip').click();
  await expect.poll(() => progressLog(git), { timeout: 15_000 }).toContain('"k":"review","card":"m|GameAdv1_a19","g":1');
});

test('the user’s clock (§5.323): chosen, run on the user’s turns alone, kept over a reload, lost on time', async ({ page }) => {
  const { git } = await setUp(page);
  await page.clock.install();
  await page.evaluate(() => (location.hash = '#/practice?fen=' + encodeURIComponent('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')));
  const game = page.locator('.practice-game');
  const clock = page.getByTestId('practice-clock');
  const choice = page.getByTestId('practice-clock-choice');
  await expect(game).toHaveAttribute('data-phase', 'user');
  await expect(clock).toHaveCount(0);
  const seconds = async () => {
    const [m, s] = (await clock.innerText()).replace(/^in \d+ s\s*/, '').split(':');
    return Number(m) * 60 + Number(s);
  };
  await choice.getByRole('button', { name: '15+10' }).click();
  await expect(clock).toHaveText(/15:00$/);
  await choice.getByRole('button', { name: '5+5' }).click();
  await expect(clock).toHaveText(/^in \d s5:00$/);
  await expect(clock).toHaveAttribute('data-state', 'free');
  // The free seconds gone, it runs.
  await page.clock.fastForward(93_000);
  await expect(clock).toHaveAttribute('data-state', 'running');
  await expect.poll(seconds).toBeLessThanOrEqual(210);
  expect(await seconds()).toBeGreaterThan(195);
  // The page hidden: stopped, however long.
  const visible = (v: string) =>
    page.evaluate((v) => {
      Object.defineProperty(document, 'visibilityState', { value: v, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, v);
  await visible('hidden');
  await page.clock.fastForward(600_000);
  await visible('visible');
  expect(await seconds()).toBeGreaterThan(185);
  // Left for the analysis board and come back to by ←: stopped meanwhile too.
  await page.getByRole('button', { name: 'Analyse' }).click();
  await expect(page).toHaveURL(/#\/analysis\?/);
  await page.clock.fastForward(600_000);
  await page.locator('.chapter-head .back').click();
  await expect(clock).toHaveAttribute('data-state', 'running');
  expect(await seconds()).toBeGreaterThan(180);
  // A move: the increment, and no more choosing once it is made; the opponent's answer, and the turn's free seconds again.
  const before = await seconds();
  await clickSquare(page, 'e2', 'white');
  await clickSquare(page, 'e4', 'white');
  await expect(game).toHaveAttribute('data-moves', '2');
  await expect(game).toHaveAttribute('data-phase', 'user');
  await expect(choice).toHaveCount(0);
  await expect(clock).toHaveAttribute('data-state', 'free');
  const after = await seconds();
  expect(after).toBeGreaterThan(before - 15);
  expect(after).toBeLessThanOrEqual(before + 5);
  // A reload: resumed with the clock where it was.
  await page.reload();
  await expect(page.getByTestId('practice-resume')).toContainText('5+5, 3:');
  await page.clock.fastForward(600_000);
  await page.getByRole('button', { name: 'Resume' }).click();
  await expect(clock).toHaveText(/3:\d\d$/);
  // The time gone: a loss.
  await page.clock.fastForward(600_000);
  await expect(page.getByTestId('practice-end')).toContainText('Out of time. Counted as a loss.');
  await page.locator('.sync-chip').click();
  await expect.poll(async () => (await page.clock.runFor(1000), progressLog(git)), { timeout: 15_000 }).toMatch(/"k":"practice".*"res":"loss"/);
  // The choice kept for the next game.
  await page.getByRole('button', { name: 'Play again' }).click();
  await expect(clock).toHaveText(/5:00$/);
  await choice.getByRole('button', { name: 'Off' }).click();
  await expect(clock).toHaveCount(0);
});

test('voice input (§5.63): a move said and played, the opponent’s spoken, a move confirmed by yes', async ({ page }) => {
  // A recognizer the test speaks into, and speech that is only written down.
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    w['__spoken'] = [];
    w['__speaking'] = 0;
    w['SpeechRecognition'] = class {
      onresult: ((e: unknown) => void) | null = null;
      constructor() {
        w['__rec'] = this;
      }
      start() {}
      stop() {}
    };
    w['__say'] = (alts: string[]) => {
      const result = Object.assign(alts.map((t) => ({ transcript: t })), { isFinal: true });
      (w['__rec'] as { onresult(e: unknown): void }).onresult({ resultIndex: 0, results: { length: 1, 0: result } });
    };
    w['SpeechSynthesisUtterance'] = function (this: { text: string }, t: string) {
      this.text = t;
    };
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        speak(u: { text: string; onend?: () => void }) {
          (w['__spoken'] as string[]).push(u.text);
          w['__speaking'] = (w['__speaking'] as number) + 1;
          setTimeout(() => {
            w['__speaking'] = (w['__speaking'] as number) - 1;
            u.onend?.();
          }, 0);
        },
        cancel() {},
      },
    });
  });
  await setUp(page);
  await page.evaluate(() => (location.hash = '#/practice?fen=' + encodeURIComponent('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')));
  const game = page.locator('.practice-game');
  await expect(game).toHaveAttribute('data-phase', 'user');
  await page.getByTestId('voice').getByRole('button', { name: /Voice/ }).click();
  await expect(page.getByTestId('voice-note')).toHaveText('Listening');
  await page.evaluate(() => (window as unknown as { __say(a: string[]): void }).__say(['egg four', 'egg for']));
  await expect(game).toHaveAttribute('data-moves', '2');
  await expect.poll(() => page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken)).toContain('c, 5');

  await page.getByLabel('Confirm moves').check();
  await page.evaluate(() => (window as unknown as { __say(a: string[]): void }).__say(['night of three']));
  await expect(page.getByTestId('voice-note')).toHaveText('Nf3?');
  await expect.poll(() => page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken)).toContain('Knight f, 3?');
  await expect(game).toHaveAttribute('data-moves', '2');
  // Nothing is heard while the app speaks: the yes waits for the question to end.
  await expect.poll(() => page.evaluate(() => (window as unknown as { __speaking: number }).__speaking)).toBe(0);
  await page.evaluate(() => (window as unknown as { __say(a: string[]): void }).__say(['yes']));
  await expect(game).toHaveAttribute('data-moves', '4');
  await expect(page.getByTestId('practice-moves')).toContainText('2. Nf3');
});

test('practising from a position: the repertoire check, the hint, a premove, and the game resumed after a reload', async ({ page }) => {
  await setUp(page);
  const line = ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6', 'Be2'];
  const ex = fakeExplorer();
  for (let i = 2; i < line.length; i += 2) {
    const pos = Chess.default();
    for (const san of line.slice(0, i)) pos.play(parseSan(pos, san)!);
    ex.games.set(after(line.slice(0, i)).key, [{ san: line[i]!, uci: makeUci(parseSan(pos, line[i]!)!), white: 40, draws: 20, black: 40 }]);
  }
  await serveExplorer(page, ex);
  // The opponent's 3.d4 comes late, so a premove can be set while it thinks.
  const slow = after(line.slice(0, 4)).key;
  await page.route('https://explorer.lichess.org/**', async (route) => {
    const fen = new URL(route.request().url()).searchParams.get('fen') ?? '';
    if (route.request().method() !== 'OPTIONS' && fen.split(' ').slice(0, 4).join(' ') === slow) await new Promise((r) => setTimeout(r, 2500));
    await route.fallback();
  });
  await page.evaluate((fen) => (location.hash = '#/practice?fen=' + encodeURIComponent(fen)), after(['e4']).fen);
  const game = page.locator('.practice-game');
  await expect(game).toHaveAttribute('data-phase', 'user');
  const move = async (uci: string) => {
    await clickSquare(page, uci.slice(0, 2), 'black');
    await clickSquare(page, uci.slice(2, 4), 'black');
  };
  await move('c7c5');
  await expect(game).toHaveAttribute('data-moves', '2');
  await expect(game).toHaveAttribute('data-phase', 'user');
  // Analyse (the owner's request, 2026-10-16): the game's moves on the board; back, played on.
  await game.getByRole('button', { name: 'Analyse', exact: true }).click();
  await expect(page).toHaveURL(/#\/analysis\?.*line=c5,Nf3&.*back=%23%2Fpractice/);
  await page.getByRole('button', { name: '← Back to the game' }).click();
  await expect(game).toHaveAttribute('data-moves', '2');
  await expect(game).toHaveAttribute('data-phase', 'user');

  // Off the repertoire: taken back, the study move named; the hint points at it.
  await move('e7e6');
  await expect(page.getByTestId('practice-deviation')).toContainText('e6 isn’t your repertoire: the study move is d6');
  await expect(game).toHaveAttribute('data-moves', '2');
  const hint = page.getByRole('button', { name: 'Hint' });
  await hint.click();
  await hint.click();
  await expect(hint).toBeDisabled();
  await move('d7d6');
  await expect(page.getByTestId('practice-deviation')).toHaveCount(0);
  await expect(game).toHaveAttribute('data-moves', '3');

  // Taken back while the opponent thinks: its answer to the move taken back never lands.
  await expect(game).toHaveAttribute('data-phase', 'opponent');
  await game.getByTestId('practice-takeback').click();
  await expect(game).toHaveAttribute('data-moves', '2');
  await expect(game).toHaveAttribute('data-phase', 'user');
  await move('d7d6');
  await expect(game).toHaveAttribute('data-moves', '3');

  // A premove while the opponent thinks, played once it has moved.
  await expect(game).toHaveAttribute('data-phase', 'opponent');
  await move('c5d4');
  await expect(game).toHaveAttribute('data-premove', 'c5d4');
  await expect(game).toHaveAttribute('data-moves', '6');
  await expect(game).toHaveAttribute('data-premove', '');
  await expect(game).toHaveAttribute('data-phase', 'user');

  // A reload: the game offered again, and resumed where it was.
  await page.reload();
  const banner = page.getByTestId('practice-resume');
  await expect(banner).toContainText('6 moves played');
  await banner.getByRole('button', { name: 'Resume' }).click();
  await expect(game).toHaveAttribute('data-moves', '6');
  await expect(game).toHaveAttribute('data-phase', 'user');
  await move('g8f6');
  await expect(game).toHaveAttribute('data-moves', '8');
  await expect(game).toHaveAttribute('data-phase', 'user');
  await move('a7a6');
  await expect(game).toHaveAttribute('data-moves', '10');
  await expect(game).toHaveAttribute('data-phase', 'user');
  await page.getByRole('button', { name: 'Stop & review' }).click();
  const review = page.getByTestId('practice-review');
  await expect(review.getByTestId('practice-keys')).toContainText('d6 📖 corrected: you first tried e6');
  // Ended: nothing is offered again.
  await page.reload();
  await expect(page.getByTestId('practice-resume')).toHaveCount(0);
});

test('a move judged worse than good is searched again deeper with the lines’ moves, and told by that search', async ({ page, isMobile }) => {
  await setUp(page);
  const ex = fakeExplorer();
  ex.games.set(AFTER_NC3.key, [{ san: 'Nf6', uci: 'g8f6', white: 40, draws: 20, black: 40 }]);
  await serveExplorer(page, ex);
  await page.evaluate((fen) => (location.hash = '#/practice?fen=' + encodeURIComponent(fen)), TWO_KNIGHTS);
  const game = page.locator('.practice-game');
  await expect(game).toHaveAttribute('data-phase', 'user');
  await page.getByTestId('practice-feedback-toggle').check();
  await clickSquare(page, 'b1', 'white');
  await clickSquare(page, 'c3', 'white');
  await expect(game).toHaveAttribute('data-moves', '2');
  // The first search's lines and the position after said a blunder; the deeper search says excellent.
  await expect(page.getByTestId('practice-feedback')).toHaveText(/^Nc3: Excellent · −1\.4%/);
  await expect(page.getByTestId('practice-moves')).toContainText('3. Nc3!');
  expect(commands(site.requests)).toContain(`go depth ${isMobile ? 20 : 22} movetime 15000 searchmoves ${RECHECKED}`);
});

test('tactics detected after a practice game: found by the scan, tried, discarded and back, saved and synced', async ({ page }) => {
  const { git } = await setUp(page);
  const ex = fakeExplorer();
  ex.games.set(T1.key, [{ san: 'Kxf7', uci: 'e8f7', white: 40, draws: 20, black: 40 }]);
  ex.games.set(T3.key, [{ san: 'Ke8', uci: 'f7e8', white: 40, draws: 20, black: 40 }]);
  await serveExplorer(page, ex);
  await page.evaluate((fen) => (location.hash = '#/practice?fen=' + encodeURIComponent(fen)), ITALIAN);
  const game = page.locator('.practice-game');
  await expect(game).toHaveAttribute('data-phase', 'user');
  const move = async (uci: string) => {
    await clickSquare(page, uci.slice(0, 2), 'white');
    await clickSquare(page, uci.slice(2, 4), 'white');
  };
  await move('c4f7');
  await expect(game).toHaveAttribute('data-moves', '2');
  await expect(game).toHaveAttribute('data-phase', 'user');
  await move('f3g5');
  await expect(game).toHaveAttribute('data-moves', '4');
  await expect(game).toHaveAttribute('data-phase', 'user');
  await page.getByRole('button', { name: 'Stop', exact: true }).click();

  const found = page.getByTestId('detected-tactic');
  await expect(found).toHaveCount(1, { timeout: 20_000 });
  await expect(found).toContainText('4. Bxf7+');
  await expect(found).toContainText('✓ Found');
  await expect(found).toContainText('1 line');

  // Tried on the board: a wrong move, then the line through the opponent's reply.
  await found.getByRole('button', { name: 'Try' }).click();
  const solver = page.getByTestId('tactic-solver');
  await move('d2d3');
  await expect(page.getByTestId('tactic-feedback')).toHaveText('Not this one');
  await solver.getByRole('button', { name: 'Try again' }).click();
  await move('c4f7');
  await expect(solver).toHaveAttribute('data-step', '2');
  await expect(solver).toHaveAttribute('data-phase', 'asking');
  await move('f3g5');
  await expect(page.getByTestId('tactic-feedback')).toHaveText('Solved');
  await solver.getByRole('button', { name: 'Back to the review' }).click();

  await found.getByRole('button', { name: 'Discard' }).click();
  await found.getByRole('button', { name: 'Undo discard' }).click();
  await found.getByRole('combobox', { name: 'Priority' }).selectOption('low');
  await found.getByRole('button', { name: 'Save' }).click();
  await expect(found).toContainText('✓ Saved');
  await expect(found.getByRole('combobox', { name: 'Priority' })).toHaveValue('low');

  await page.locator('button.chip').click();
  await expect.poll(() => progressLog(git), { timeout: 15_000 }).toMatch(/"k":"saved","card":"m\|_practice_tactic_\d+_[a-z0-9]+_t6","item":\{"kind":"tactic"/);
  expect(progressLog(git)).toContain('"lines":[[{"uci":"c4f7","san":"Bxf7+","user":true},{"uci":"e8f7","san":"Kxf7","user":false},{"uci":"f3g5","san":"Ng5+","user":true}]]');
  expect(progressLog(git)).toMatch(/"k":"rank","card":"m\|_practice_tactic_\d+_[a-z0-9]+_t6","p":"low"/);
});
