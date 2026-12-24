// Puzzles mined from simulated games (PLAN.md §5.299), on a desktop viewport and an emulated phone: a
// White repertoire chapter whose study has `puzzles/<sid>.json` in the data repo (one White-to-solve
// puzzle and one Black threat). Ready with no collect and nothing asked of the Lichess dataset; the
// White one dealt in a storm with the disguise's words, solved, its `z|sim-…` answer synced and the
// puzzle retired; Black's threat dealt only once "What Black threatens" is on, the board turned to
// Black's side, "Black to move: what does Black threaten?", White's reply-less mate graded as a puzzle.
import { test, expect, type Page } from '@playwright/test';
import type { FakeGit } from '../support/fakeGit.ts';
import { REPO, TOKEN } from '../support/syncWorld.ts';
import { clickSquare } from './board.ts';
import { fakeExplorer, lichessLogin, serveExplorer } from './explorer.ts';
import { serveGithub, world } from './github.ts';
import { serveSite, type SiteServer } from './server.ts';

let site: SiteServer;
test.beforeAll(async () => {
  site = await serveSite();
});
test.afterAll(async () => {
  await site.close();
});

const LINE = '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6';
/** After 1. Nc3, and after 1. Nc3 d5: positions of the chapter. */
const AFTER_NC3 = 'rnbqkbnr/pppppppp/8/8/8/2N5/PPPPPPPP/R1BQKBNR b KQkq -';
const AFTER_D5 = 'rnbqkbnr/ppp1pppp/8/3p4/8/2N5/PPPPPPPP/R1BQKBNR w KQkq -';
const WHITE = { id: 'sim-0a1b2c3d', fen: '6k1/5ppp/8/8/8/8/3n1PPP/R5K1 w - - 1 30', moves: ['a1a8'], previousFen: '6k1/5ppp/8/8/8/1n6/5PPP/R5K1 b - - 0 29', previousMove: 'b3d2', rating: 1050, themes: ['mate', 'mateIn1', 'oneMove', 'backRankMate'], color: 'w', anchor: AFTER_NC3, chapter: 'Ch1Jobav', ply: 58 };
const BLACK = { id: 'sim-4e5f6a7b', fen: 'r5k1/5ppp/8/8/8/8/5PPP/6K1 b - - 1 30', moves: ['a8a1'], previousFen: 'r5k1/5ppp/8/8/8/8/5PPP/7K w - - 0 30', previousMove: 'h1g1', rating: 1100, themes: ['mate', 'mateIn1', 'oneMove', 'backRankMate'], color: 'b', anchor: AFTER_D5, chapter: 'Ch1Jobav', ply: 59 };

async function setUp(page: Page): Promise<{ git: FakeGit; dataset: string[] }> {
  const { git, github } = world();
  git.commitIfHead(
    git.head,
    'a Jobava chapter and its mined puzzles',
    new Map([
      ['studies/Rep1Jobv/study.json', JSON.stringify({ format: 1, id: 'Rep1Jobv', name: 'Jobava', kind: 'repertoire', chapters: ['Ch1Jobav'] }, null, 2) + '\n'],
      ['studies/Rep1Jobv/Ch1Jobav.pgn', `[Event "Jobava: Simplified"]\n[StudyName "Jobava"]\n[ChapterName "Jobava simplified"]\n[Orientation "white"]\n\n${LINE} *\n`],
      ['puzzles/Rep1Jobv.json', JSON.stringify({ version: 1, study: 'Rep1Jobv', batch: 'puzzles-e2e', puzzles: [WHITE, BLACK] }, null, 1) + '\n'],
    ]),
    [],
  );
  await lichessLogin(page);
  await page.addInitScript(() => localStorage.getItem('repworks-storm') ?? localStorage.setItem('repworks-storm', JSON.stringify({ deepen: false })));
  await serveGithub(page, github);
  await serveExplorer(page, fakeExplorer());
  const dataset: string[] = [];
  await page.route('https://skaeglund.github.io/puzzle-explorer-data/**', async (route) => {
    dataset.push(route.request().url());
    await route.fulfill({ status: 404, body: '' });
  });
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  return { git, dataset };
}

const progressHas = (git: FakeGit, text: string) => [...git.textsOf()].filter(([p]) => p.startsWith('progress/')).some(([, t]) => t.includes(text));

test('mined puzzles: ready with the study, dealt and solved, retired; Black’s threats only with the setting on, the board on Black’s side', async ({ page }) => {
  const w = await setUp(page);
  await page.goto(`${site.url}#/storm/Rep1Jobv`);
  const card = page.getByRole('region', { name: 'Puzzles' });
  // The setting is off: White's puzzle alone is ready, with no collect.
  await expect(card.getByTestId('puzzle-count')).toContainText('1 ready (1 from simulated games)');
  await card.getByLabel('Share of cards').selectOption('100');
  await page.getByRole('button', { name: 'Start storm' }).click();
  const storm = page.locator('.storm-card');
  await expect(storm).toHaveAttribute('data-card', `z|${WHITE.id}`);
  await expect(storm).toHaveAttribute('data-side', 'white');
  // The disguise: the same words as a position's, no rating.
  await expect(page.getByTestId('storm-verdict')).toContainText('Find a good move');
  await expect(storm).not.toContainText('rated');
  await clickSquare(page, 'a1', 'white');
  await clickSquare(page, 'a8', 'white');
  await expect(page.getByTestId('storm-verdict')).toContainText('Solved');
  await expect(page.getByTestId('puzzle-facts')).toContainText('Puzzle from simulated games · rated about 1050');
  // Nothing else to deal: Black's threat stays out with the setting off.
  await expect(page.getByTestId('storm-summary')).toBeVisible({ timeout: 10_000 });
  await page.locator('.chip').click();
  await expect.poll(() => progressHas(w.git, `"card":"z|${WHITE.id}","b":"great"`), { timeout: 15_000 }).toBe(true);
  expect(w.dataset).toEqual([]);

  // Solved: retired (60 days, on every device). The setting turned on: Black's threat joins.
  await page.goto(`${site.url}#/storm/Rep1Jobv`);
  await page.reload();
  await expect(card.getByTestId('puzzle-count')).toContainText('0 ready');
  await expect(page.getByRole('button', { name: 'Start storm' })).toBeDisabled();
  await page.locator('details.storm-settings > summary').click();
  await page.getByTestId('storm-threats').check();
  await expect(card.getByTestId('puzzle-count')).toContainText('1 ready (1 from simulated games, 1 of them your opponent’s threats)');
  await page.getByRole('button', { name: 'Start storm' }).click();
  await expect(storm).toHaveAttribute('data-card', `z|${BLACK.id}`);
  await expect(storm).toHaveAttribute('data-side', 'black');
  await expect(storm.locator('.cg-wrap')).toHaveClass(/orientation-black/);
  await expect(page.getByTestId('storm-verdict')).toContainText('Black to move: what does Black threaten?');
  await clickSquare(page, 'a8', 'black');
  await clickSquare(page, 'a1', 'black');
  await expect(page.getByTestId('storm-verdict')).toContainText('Solved');
  await expect(page.getByTestId('puzzle-facts')).toContainText('The opponent’s threat, from simulated games');
  await expect(page.getByTestId('storm-summary')).toBeVisible({ timeout: 10_000 });
  await page.locator('.chip').click();
  await expect.poll(() => progressHas(w.git, `"card":"z|${BLACK.id}","b":"great"`), { timeout: 15_000 }).toBe(true);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(wide).toBeLessThanOrEqual(0);
  expect(w.dataset).toEqual([]);
});

test('a checklist line with puzzles and no positions (§5.326): the storm says what it starts with, and starts', async ({ page }) => {
  await setUp(page);
  await page.goto(`${site.url}#/checklist/Rep1Jobv/storm?side=white&line=b1c3`);
  // Black's threat is not dealt with the setting off, so it is not counted either.
  await expect(page.getByTestId('storm-puzzles-only')).toContainText('1 puzzle to start with');
  await expect(page.getByRole('button', { name: 'Start storm' })).toBeEnabled();
  await page.getByRole('button', { name: 'Start storm' }).click();
  await expect(page.locator('.storm-card')).toHaveAttribute('data-card', `z|${WHITE.id}`);
});

test('mined puzzles: a file the app cannot read is skipped with a note, the storm still opens', async ({ page }) => {
  const { git, github } = world();
  git.commitIfHead(
    git.head,
    'a broken puzzles file',
    new Map([
      ['studies/Rep1Jobv/study.json', JSON.stringify({ format: 1, id: 'Rep1Jobv', name: 'Jobava', kind: 'repertoire', chapters: ['Ch1Jobav'] }, null, 2) + '\n'],
      ['studies/Rep1Jobv/Ch1Jobav.pgn', `[Event "Jobava: Simplified"]\n[StudyName "Jobava"]\n[ChapterName "Jobava simplified"]\n[Orientation "white"]\n\n${LINE} *\n`],
      ['puzzles/Rep1Jobv.json', '{ "version": 1, "study": "Rep1Jobv", '],
    ]),
    [],
  );
  await lichessLogin(page);
  await serveGithub(page, github);
  await serveExplorer(page, fakeExplorer());
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  await page.goto(`${site.url}#/storm/Rep1Jobv`);
  const card = page.getByRole('region', { name: 'Puzzles' });
  await expect(card.getByTestId('puzzle-count')).toContainText('0 ready');
  await expect(card).toContainText("puzzles/Rep1Jobv.json can't be read");
  // Never rewritten by the app.
  expect([...git.textsOf()].find(([p]) => p === 'puzzles/Rep1Jobv.json')?.[1]).toBe('{ "version": 1, "study": "Rep1Jobv", ');
});
