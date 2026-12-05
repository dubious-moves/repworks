// Paused lines and a study prioritized (PLAN.md §5.70), on a desktop viewport and an emulated
// phone, with the fixture repertoire (a Black Sicilian: 1... c5 due, 2... d6 suspended, three new
// moves). A line paused from the line list shows ⏸ and leaves the home screen's new moves; picked,
// it is practised with nothing recorded, and Unpause brings it back. A chapter paused and unpaused
// as a whole. The study prioritized from the fake explorer (2. Nf3 70%, 2. c3 30%; 1. d4 40%
// uncovered): two lines kept, the Alapin paused, then added back by "Add the next 10".
import { test, expect, type Locator, type Page } from '@playwright/test';
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import { fakeExplorer, lichessLogin, serveExplorer } from './explorer.ts';
import type { FakeGit } from '../support/fakeGit.ts';
import { REPO, TOKEN } from '../support/syncWorld.ts';
import { clickSquare } from './board.ts';
import { serveGithub, world } from './github.ts';
import { serveSite, type SiteServer } from './server.ts';

let site: SiteServer;
test.beforeAll(async () => {
  site = await serveSite();
});
test.afterAll(async () => {
  await site.close();
});

const DAY = new Date('2026-12-01T10:00:00Z');
const ALAPIN = 'l|Rep0Najd|Ch2Alapn|e4 c5 c3 Nf6';

async function setUp(page: Page): Promise<FakeGit> {
  const { git, github } = world();
  await page.clock.install({ time: DAY });
  await serveGithub(page, github);
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  return git;
}

function pushed(git: FakeGit): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const [path, text] of git.textsOf()) {
    if (!path.startsWith('progress/') || path.startsWith('progress/Desktop1/') || path.startsWith('progress/Phone001/')) continue;
    for (const line of text.split('\n')) if (line) out.push(JSON.parse(line) as Record<string, unknown>);
  }
  return out.sort((a, b) => (a['n'] as number) - (b['n'] as number));
}

async function sync(page: Page) {
  await page.locator('.chip').click();
  await expect(page.locator('.chip')).toHaveText(/^synced/);
}

/**
 * The list, opened. A session that starts folds it, on a wide screen too, an effect after its first
 * move is asked: `started` (a session just started) waits for that fold first, or it could come
 * after the list was opened.
 */
async function lines(page: Page, started = false): Promise<Locator> {
  const list = page.getByRole('complementary', { name: 'Lines to train' });
  if (started) await expect(list.getByRole('button', { name: /Show lines/ })).toHaveAttribute('aria-expanded', 'false');
  if (!started) {
    if ((await list.getByRole('button', { name: /Show lines/ }).count()) > 0) await list.getByRole('button', { name: /Show lines/ }).click();
    return list;
  }
  // A session starting folds the list (Train.tsx's `Lines`), and one taken up on arrival can start a
  // frame after the screen is drawn, folding a click made in that frame: clicked until it stays open.
  const head = list.locator('.train-list-head');
  await expect(async () => {
    if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click();
    await expect(head).toHaveAttribute('aria-expanded', 'true', { timeout: 1000 });
  }).toPass();
  return list;
}

const asked = (page: Page) => expect(page.locator('.train-grid')).toHaveAttribute('data-phase', 'ask');

test('a line paused from the list: ⏸, out of the new moves, practised with nothing recorded, unpaused', async ({ page }) => {
  const git = await setUp(page);
  await expect(page.locator('.train-card h2')).toHaveText('Train: 1 due · 3 new');

  await page.goto(`${site.url}#/train/Rep0Najd`);
  await asked(page);
  const list = await lines(page, true);
  await list.getByRole('button', { name: 'Alapin', exact: true }).click();
  const row = list.locator('.line-list-row').filter({ hasText: 'Nf6' });
  await row.getByRole('button', { name: 'Line menu' }).click();
  await row.getByRole('button', { name: 'Pause' }).click();
  await expect(row.locator('.dot-paused')).toBeVisible();
  await expect(row).toContainText('Paused');
  const alapin = list.locator('.line-list-chapter').filter({ hasText: 'Alapin' });
  await expect(alapin).toContainText('1 paused');
  await expect(alapin.getByRole('button', { name: /Learn/ })).toHaveCount(0);
  // The mark stored before the sync is asked for, or it would wait for the next one.
  await expect(page.locator('.chip')).toHaveText('1 change waiting');
  await sync(page);
  expect(pushed(git).map((e) => [e['k'], e['card'], e['mark']])).toEqual([['line', ALAPIN, 'paused']]);

  // Picked, it is practised: its moves asked (a new one shown), nothing recorded.
  await row.locator('.line-list-line').click();
  await expect(page.locator('.train-paused')).toContainText('Paused: practice only');
  // 1... c5 is asked (auto-play off for a line picked, §5.113); the move never learned is shown, as
  // a new move is, but nothing is recorded for it.
  await expect(page.locator('.train-grid')).toHaveAttribute('data-phase', 'ask');
  await clickSquare(page, 'c7', 'black');
  await clickSquare(page, 'c5', 'black');
  await expect(page.locator('.train-feedback')).toHaveText('New move: play Nf6');
  await clickSquare(page, 'g8', 'black');
  await clickSquare(page, 'f6', 'black');
  // Walked a second time (Repetitions, 2 by default: §5.77), c5 and Nf6 asked; still nothing recorded.
  await expect(page.locator('.train-feedback')).toHaveText('The line again: 2 of 2');
  await expect(page.locator('.train-grid')).toHaveAttribute('data-phase', 'ask');
  await clickSquare(page, 'c7', 'black');
  await clickSquare(page, 'c5', 'black');
  // 2. c3 played for the opponent first: the ask still shown for c5 would pass at once.
  await expect(page.locator('.train-line')).toContainText('2. c3');
  await expect(page.locator('.train-grid')).toHaveAttribute('data-phase', 'ask');
  await clickSquare(page, 'g8', 'black');
  await clickSquare(page, 'f6', 'black');
  await expect(page.getByRole('region', { name: 'Session done' })).toContainText('Line done');
  await sync(page);
  expect(pushed(git)).toHaveLength(1);

  await page.locator('.train-paused').getByRole('button', { name: 'Unpause' }).click();
  await expect(page.locator('.train-paused')).toContainText('Unpaused');
  await expect(page.locator('.chip')).toHaveText('1 change waiting');
  await sync(page);
  expect(pushed(git).map((e) => [e['k'], e['card'], e['mark']])).toEqual([
    ['line', ALAPIN, 'paused'],
    ['line', ALAPIN, 'none'],
  ]);
});

test('a chapter paused as a whole and unpaused; the home screen counts the paused lines', async ({ page }) => {
  const git = await setUp(page);
  await page.goto(`${site.url}#/train/Rep0Najd`);
  await asked(page);
  const list = await lines(page, true);
  const main = list.locator('.line-list-chapter').filter({ hasText: 'Main line' });
  await main.getByRole('button', { name: 'Chapter menu' }).click();
  await list.getByRole('button', { name: 'Pause all lines' }).click();
  await expect(main).toContainText('2 paused');
  await expect(list.locator('.line-list-row .dot-paused')).toHaveCount(2);

  await page.goto(`${site.url}#/`);
  // 1... c5 is on the Alapin line too, so it is still due; 2... Nc6 and 3... cxd4 are held.
  await expect(page.locator('.train-card h2')).toHaveText('Train: 1 due · 1 new · 2 paused');

  await page.goto(`${site.url}#/train/Rep0Najd`);
  await asked(page);
  const again = await lines(page, true);
  const head = again.locator('.line-list-chapter').filter({ hasText: 'Main line' });
  await head.getByRole('button', { name: 'Chapter menu' }).click();
  await again.getByRole('button', { name: 'Unpause all lines' }).click();
  await expect(head).not.toContainText('paused');
  await sync(page);
  const marks = pushed(git).map((e) => [e['card'], e['mark']]);
  expect(marks).toEqual([
    ['l|Rep0Najd|Ch1Najdf|e4 c5 Nf3 d6 d4 cxd4', 'paused'],
    ['l|Rep0Najd|Ch1Najdf|e4 c5 Nf3 Nc6 d4', 'paused'],
    ['l|Rep0Najd|Ch1Najdf|e4 c5 Nf3 d6 d4 cxd4', 'none'],
    ['l|Rep0Najd|Ch1Najdf|e4 c5 Nf3 Nc6 d4', 'none'],
  ]);
});

const at = (sans: string[]) => {
  const pos = Chess.default();
  for (const s of sans) pos.play(parseSan(pos, s)!);
  return pos;
};
const fourFields = (sans: string[]) => makeFen(at(sans).toSetup()).split(' ').slice(0, 4).join(' ');
const games = (sans: string[], san: string, n: number) => ({ san, uci: makeUci(parseSan(at(sans), san)!), white: n / 2, draws: 0, black: n / 2 });

test('a study prioritized: ranked from the explorer, two lines kept, the third paused, then added back', async ({ page }) => {
  const { git, github } = world();
  await page.clock.install({ time: DAY });
  await serveGithub(page, github);
  const ex = fakeExplorer();
  ex.games.set(fourFields([]), [games([], 'e4', 600), games([], 'd4', 400)]);
  ex.games.set(fourFields(['e4', 'c5']), [games(['e4', 'c5'], 'Nf3', 700), games(['e4', 'c5'], 'c3', 300)]);
  await serveExplorer(page, ex);
  await lichessLogin(page);
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);

  await page.goto(`${site.url}#/train/Rep0Najd`);
  await asked(page);
  const list = await lines(page, true);
  await list.getByRole('group', { name: 'Priority' }).getByRole('button', { name: 'Prioritize…' }).click();
  const dialog = page.getByRole('dialog', { name: /Prioritize: Test repertoire/ });
  await dialog.getByRole('button', { name: 'Rank 3 lines' }).click();
  const rows = dialog.locator('.priority-table tbody tr');
  await expect(rows).toHaveCount(3);
  // 2. Nf3's two lines first (each 70%: Black's two answers there each keep the full reach), then the Alapin.
  await expect(rows.nth(0)).toContainText('Main line · Line 1');
  await expect(rows.nth(1)).toContainText('Main line · Line 2');
  await expect(rows.nth(2)).toContainText('Alapin · Line 1');
  await expect(rows.nth(2)).toContainText('30%');
  await expect(dialog.locator('.priority-gaps')).toContainText('1. d4');
  // No mark to change: Apply still saves the review order (§5.251).
  await expect(dialog.getByRole('button', { name: 'Apply: save the review order' })).toBeEnabled();
  // The checkboxes are drawn as checkboxes, not as 44 px text fields that hide whether they're ticked.
  const keepLearned = dialog.getByRole('checkbox', { name: /Keep lines already learned/ });
  expect((await keepLearned.boundingBox())!.width).toBeLessThan(30);
  // Unticked, the lines re-order from the same lookups: no Rank again.
  await keepLearned.uncheck();
  await expect(rows).toHaveCount(3);
  await keepLearned.check();

  await dialog.getByRole('slider', { name: 'Lines to keep' }).fill('2');
  await expect(dialog.locator('.priority-count')).toContainText('Lines to keep: 2 · 82% of your games here');
  await expect(rows.nth(2)).toContainText('→ paused');
  await dialog.getByRole('button', { name: 'Apply: pause 1' }).click();
  await expect(dialog).toContainText('Applied: 1 line changed');
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toHaveCount(0);

  const bar = (await lines(page)).getByRole('group', { name: 'Priority' });
  await expect(bar).toContainText('1 paused');
  await bar.getByRole('button', { name: 'Add the next 10' }).click();
  await expect(bar).not.toContainText('paused');
  await sync(page);
  expect(pushed(git).map((e) => [e['k'], e['card'], e['mark']])).toEqual([
    ['line', ALAPIN, 'paused'],
    ['line', ALAPIN, 'none'],
  ]);
});

test('prioritized review (§5.251): Apply saves the ranking as the review order, synced, and the day’s queue follows it', async ({ page }) => {
  const { git, github } = world();
  await page.clock.install({ time: DAY });
  await serveGithub(page, github);
  const ex = fakeExplorer();
  // 2. c3 is the likelier reply here, so the Alapin ranks first.
  ex.games.set(fourFields([]), [games([], 'e4', 600), games([], 'd4', 400)]);
  ex.games.set(fourFields(['e4', 'c5']), [games(['e4', 'c5'], 'c3', 700), games(['e4', 'c5'], 'Nf3', 300)]);
  await serveExplorer(page, ex);
  await lichessLogin(page);
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);

  // By recall (the default): 1... c5, due, is on both chapters, and the Main line comes first.
  await page.goto(`${site.url}#/train/Rep0Najd`);
  await asked(page);
  await expect(page.locator('.train-line strong')).toHaveText('Main line');

  const list = await lines(page, true);
  await list.getByRole('group', { name: 'Priority' }).getByRole('button', { name: 'Prioritize…' }).click();
  const dialog = page.getByRole('dialog', { name: /Prioritize: Test repertoire/ });
  await dialog.getByRole('button', { name: 'Rank 3 lines' }).click();
  await expect(dialog.locator('.priority-table tbody tr').nth(0)).toContainText('Alapin · Line 1');
  // Every line kept: Apply changes no mark, and saves the order.
  await dialog.getByRole('button', { name: 'Apply: save the review order' }).click();
  await expect(dialog).toContainText('Applied: 0 lines changed');
  await expect(dialog).toContainText('Saved as the review order.');
  await dialog.getByRole('button', { name: 'Done' }).click();
  await sync(page);
  const file = JSON.parse(git.textsOf().get('priority/Rep0Najd.json')!) as { format: number; sides: { black: { ratings: number[]; natural: boolean; lines: { cid: string; moves: string }[] } } };
  expect(file.format).toBe(1);
  expect(Object.keys(file.sides)).toEqual(['black']);
  expect(file.sides.black.natural).toBe(true);
  expect(file.sides.black.lines).toHaveLength(3);
  expect(file.sides.black.lines[0]).toEqual({ cid: 'Ch2Alapn', moves: 'e4 c5 c3 Nf6' });
  expect(pushed(git)).toHaveLength(0);

  // The day's queue made afresh, still by recall (the default): the Main line first.
  await page.reload();
  await asked(page);
  await expect(page.locator('.train-line strong')).toHaveText('Main line');

  // Set to "By priority" in the training settings: the Alapin, ranked first, comes first.
  await page.goto(`${site.url}#/`);
  await page.locator('.train-card').getByRole('button', { name: 'Training settings' }).click();
  const settings = page.getByRole('dialog', { name: 'Training settings' });
  await expect(settings.getByRole('combobox', { name: 'Review order' })).toHaveValue('recall');
  await settings.getByRole('combobox', { name: 'Review order' }).selectOption('priority');
  await settings.getByRole('button', { name: 'Save' }).click();
  await expect(settings).toHaveCount(0);
  await page.goto(`${site.url}#/train/Rep0Najd`);
  await asked(page);
  await expect(page.locator('.train-line strong')).toHaveText('Alapin');
});
