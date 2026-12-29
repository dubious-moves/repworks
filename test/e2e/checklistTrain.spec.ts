// A checklist line's repertoire lines (PLAN.md §5.267), on a desktop viewport and an emulated
// phone, with the fixture repertoire (a Black Sicilian: 1... c5 due on the day set, 2... d6
// suspended): the Alapin added to the checklist from the line list's ⋯; on the checklist page its
// "Repertoire lines" unfolded, 0 of 1 learned, 1 to learn; Learn opens a session of that line
// alone (1... c5 reviewed, then the line again with 2... Nf6 taught), whose end goes back to the checklist, now 1 of 1.
import { test, expect, type Page } from '@playwright/test';
import { REPO, TOKEN } from '../support/syncWorld.ts';
import { clickSquare, comment, selectLine } from './board.ts';
import { serveGithub, world } from './github.ts';
import { serveSite, type SiteServer } from './server.ts';
import { walkOnce } from './prefs.ts';

let site: SiteServer;
test.beforeAll(async () => {
  site = await serveSite();
});
test.afterAll(async () => {
  await site.close();
});

const DAY = new Date('2026-12-01T10:00:00Z');

async function play(page: Page, from: string, to: string) {
  await clickSquare(page, from, 'black');
  await clickSquare(page, to, 'black');
}

test('a checklist line’s repertoire lines: their progress folded on the line, learned and reviewed in a session that ends back on the checklist', async ({ page }) => {
  await walkOnce(page);
  const { github } = world();
  await page.clock.install({ time: DAY });
  await serveGithub(page, github);
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);

  // The Alapin added to the checklist from the line list's ⋯.
  await page.evaluate(() => (location.hash = '#/train/Rep0Najd'));
  const list = page.getByRole('complementary', { name: 'Lines to train' });
  await list.getByRole('button', { name: /Show lines/ }).click();
  await list.getByRole('button', { name: 'Alapin', exact: true }).click();
  const row = list.locator('.line-list-row').filter({ hasText: 'Nf6' });
  await row.getByRole('button', { name: 'Line menu' }).click();
  await row.getByRole('button', { name: 'Add to the checklist' }).click();
  await expect(page.getByTestId('line-list-said')).toHaveText('Added to the checklist: it stays when the list is made again');

  await page.evaluate(() => (location.hash = '#/checklist?sid=Rep0Najd&side=black'));
  const section = page.locator('[data-testid="checklist-study"][data-study="Rep0Najd"][data-side="black"]');
  const line = section.getByTestId('checklist-line');
  await expect(line).toHaveCount(1);
  await selectLine(line);
  const branch = line.getByTestId('checklist-branch');
  await expect(branch.getByTestId('checklist-branch-count')).toHaveText('0/1');
  await expect(branch.getByTestId('checklist-branch-left')).toHaveText('1 to learn');
  // Folded: the button shows once unfolded.
  await expect(branch.getByTestId('checklist-branch-train')).toBeHidden();
  await branch.locator('summary').click();
  await expect(branch.getByTestId('checklist-branch-train')).toHaveText('Learn');
  await branch.getByTestId('checklist-branch-train').click();

  await expect(page).toHaveURL(/#\/checklist\/Rep0Najd\/train\?side=black&line=e2e4,c7c5,c2c3,g8f6$/);
  await expect(page.locator('.study-title')).toHaveText('Checklist lines · Test repertoire');
  // 1... c5 is due: asked; then 2... Nf6 taught. Nothing of the main line.
  await expect(page.locator('.train-grid')).toHaveAttribute('data-phase', 'ask');
  await play(page, 'c7', 'c5');
  // The review stops short of the new move, as the queue's does; the new line follows.
  await expect(page.locator('.train-feedback')).toHaveText(/^Line done · Next: /);
  await page.getByRole('button', { name: 'Next line' }).click();
  await expect(page.locator('.train-feedback')).toHaveText('New move: play Nf6');
  await play(page, 'g8', 'f6');
  const done = page.getByRole('region', { name: 'Session done' });
  await expect(done).toContainText('1 move reviewed, 1 right first time · 1 new');
  await done.getByTestId('back-to-checklist').click();

  await expect(page).toHaveURL(/#\/checklist\?sid=Rep0Najd&side=black&line=e2e4,c7c5,c2c3,g8f6$/);
  await expect(branch.getByTestId('checklist-branch-count')).toHaveText('1/1');
  await expect(branch.getByTestId('checklist-branch-left')).toHaveText('all learned');

  // Nothing due and nothing new: no Learn or Review, but Review all asks every learned move (§5.275).
  await branch.locator('summary').click();
  await expect(branch.getByTestId('checklist-branch-train')).toHaveCount(0);
  await expect(branch).toContainText('Nothing due.');
  await expect(branch.getByTestId('checklist-branch-all')).toBeEnabled();
  await branch.getByTestId('checklist-branch-all').click();
  await expect(page).toHaveURL(/#\/checklist\/Rep0Najd\/train\?side=black&line=e2e4,c7c5,c2c3,g8f6&all=1$/);
  await expect(page.locator('.study-title')).toHaveText('Checklist lines (all) · Test repertoire');
  await expect(page.locator('.train-grid')).toHaveAttribute('data-phase', 'ask');
  await play(page, 'c7', 'c5');
  // 2. c3 played in reply, then 2... Nf6 asked.
  await expect(page.locator('main')).toContainText('1. e4 c5 2. c3');
  await play(page, 'g8', 'f6');
  const again = page.getByRole('region', { name: 'Session done' });
  await expect(again).toContainText('2 moves reviewed, 2 right first time');
  await again.getByTestId('back-to-checklist').click();
  await expect(page).toHaveURL(/#\/checklist\?sid=Rep0Najd&side=black&line=e2e4,c7c5,c2c3,g8f6$/);
});

test('Auto-next variation in a checklist line’s session (§5.281): the line’s end does not wait for its lines from the comments; they are quizzed by themselves, then the next line', async ({ page }) => {
  await walkOnce(page);
  await page.addInitScript(() => localStorage.setItem('repworks.trainPrefs', JSON.stringify({ lineEnd: 'go' })));
  const { github } = world();
  await page.clock.install({ time: DAY });
  await serveGithub(page, github);
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  // A line from the comments at 1... c5, starting with White's move.
  await page.goto(`${site.url}#/study/Rep0Najd/Ch2Alapn?at=e4,c5`);
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5');
  await comment(page, 'Also (2. Nc3 Nc6)');

  await page.evaluate(() => (location.hash = '#/train/Rep0Najd'));
  const list = page.getByRole('complementary', { name: 'Lines to train' });
  await list.getByRole('button', { name: /Show lines/ }).click();
  await list.getByRole('button', { name: 'Alapin', exact: true }).click();
  const row = list.locator('.line-list-row').filter({ hasText: 'Nf6' });
  await row.getByRole('button', { name: 'Line menu' }).click();
  await row.getByRole('button', { name: 'Add to the checklist' }).click();
  await page.evaluate(() => (location.hash = '#/checklist?sid=Rep0Najd&side=black'));
  const line = page.locator('[data-testid="checklist-study"][data-study="Rep0Najd"][data-side="black"]').getByTestId('checklist-line');
  await selectLine(line);
  const branch = line.getByTestId('checklist-branch');
  await branch.locator('summary').click();
  await branch.getByTestId('checklist-branch-train').click();

  await expect(page.getByRole('checkbox', { name: 'Auto-next variation' })).toBeChecked();
  await expect(page.locator('.train-grid')).toHaveAttribute('data-phase', 'ask');
  await play(page, 'c7', 'c5');
  // No "Next line" or "Quiz lines" to press: after the pause, 2. Nc3 is played and 2... Nc6 asked.
  await expect(page.getByRole('button', { name: /^Quiz lines/ })).toHaveCount(0);
  await expect(page.locator('.train-line')).toContainText('(2. Nc3', { timeout: 10_000 });
  await expect(page.locator('.train-grid')).toHaveAttribute('data-phase', 'ask');
  await play(page, 'b8', 'c6');
  // Then the next line by itself.
  await expect(page.locator('.train-feedback')).toHaveText('New move: play Nf6', { timeout: 10_000 });
});
