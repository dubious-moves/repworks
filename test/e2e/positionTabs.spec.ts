// Position tabs on the study page (PLAN.md §5.282), on a desktop viewport and an emulated phone,
// over the fixture repertoire (Test repertoire: "Main line", 1. e4 c5 2. Nf3 d6 (2... Nc6 3. d4)
// 3. d4 cxd4, and "Alapin", 1. e4 c5 2. c3 Nf6): no tabs until ⧉; the first tab keeps the
// position left while the second follows the moves; a third in the other chapter; each shown
// again by a click (and by its number's key on a desktop), in its chapter at its move; kept over
// a reload; the study opened again from its card at the active tab; closing the active tab shows
// its neighbour; one left, the row goes.
import { test, expect, type Page } from '@playwright/test';
import { REPO, TOKEN } from '../support/syncWorld.ts';
import { serveGithub, world } from './github.ts';
import { serveSite, type SiteServer } from './server.ts';

let site: SiteServer;
test.beforeAll(async () => {
  site = await serveSite();
});
test.afterAll(async () => {
  await site.close();
});

async function setUp(page: Page): Promise<void> {
  await serveGithub(page, world().github);
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
}

const MAIN = /#\/study\/Rep0Najd\/Ch1Najdf/;
const tabs = (page: Page) => page.getByRole('tablist', { name: 'Position tabs' });
const tab = (page: Page, n: number) => tabs(page).getByRole('tab').nth(n - 1);
const current = (page: Page) => page.locator('.notation .move.current');

test('position tabs: one kept while another follows, across chapters, shown again at their moves', async ({ page, isMobile }) => {
  await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf?at=e4,c5,Nf3,Nc6,d4`);
  await expect(current(page)).toHaveText(/d4/);
  await expect(tabs(page)).toHaveCount(0);

  // ⧉: two tabs at 3. d4, the second shown.
  await page.locator('.controls').getByRole('button', { name: 'New tab' }).click();
  await expect(tabs(page).getByRole('tab')).toHaveCount(2);
  await expect(tab(page, 2)).toHaveAttribute('aria-selected', 'true');
  await expect(tabs(page).getByRole('tab')).toHaveText(['13. d4', '23. d4']);
  await expect(page.locator('.controls').getByRole('button', { name: 'New tab' })).toHaveCount(0);

  // The second follows the moves; the first stays.
  await page.locator('.notation .move[data-path="e4 c5 Nf3 d6 d4 cxd4"]').click();
  await expect(tabs(page).getByRole('tab')).toHaveText(['13. d4', '23... cxd4']);
  await expect(tab(page, 1)).toHaveAttribute('title', 'Main line: 1. e4 c5 2. Nf3 Nc6 3. d4 (1)');

  // A third, in the other chapter: the second keeps 3... cxd4.
  await tabs(page).getByRole('button', { name: 'New tab' }).click();
  await expect(tab(page, 3)).toHaveAttribute('aria-selected', 'true');
  await page.getByLabel('Chapter', { exact: true }).selectOption({ label: 'Alapin' });
  await expect(page).toHaveURL(/#\/study\/Rep0Najd\/Ch2Alapn/);
  await page.locator('.notation .move[data-path="e4 c5 c3 Nf6"]').click();
  await expect(tabs(page).getByRole('tab')).toHaveText(['1Main line3. d4', '2Main line3... cxd4', '32... Nf6']);
  // From the Alapin, the other tabs name their chapter.
  await expect(tab(page, 1).locator('.position-tab-chapter')).toHaveText('Main line');
  await expect(tab(page, 3).locator('.position-tab-chapter')).toHaveCount(0);

  // The first again: its chapter, at its move.
  if (isMobile) await tab(page, 1).click();
  else await page.keyboard.press('1');
  await expect(page).toHaveURL(/#\/study\/Rep0Najd\/Ch1Najdf\?at=e4,c5,Nf3,Nc6,d4$/);
  await expect(current(page)).toHaveText(/d4/);
  await expect(tab(page, 1)).toHaveAttribute('aria-selected', 'true');
  await expect(tabs(page).getByRole('tab')).toHaveText(['13. d4', '23... cxd4', '3Alapin2... Nf6']);

  // The second, in the same chapter; then the third, back in the Alapin.
  await tab(page, 2).click();
  await expect(page).toHaveURL(/#\/study\/Rep0Najd\/Ch1Najdf\?at=e4,c5,Nf3,d6,d4,cxd4$/);
  await expect(current(page)).toHaveText(/cxd4/);
  if (isMobile) await tab(page, 3).click();
  else await page.keyboard.press('3');
  await expect(page).toHaveURL(/#\/study\/Rep0Najd\/Ch2Alapn\?at=e4,c5,c3,Nf6$/);
  await expect(current(page)).toHaveText(/Nf6/);
  await expect(tabs(page).getByRole('tab')).toHaveText(['1Main line3. d4', '2Main line3... cxd4', '32... Nf6']);

  // Kept over a reload.
  await page.reload();
  await expect(current(page)).toHaveText(/Nf6/);
  await expect(tab(page, 3)).toHaveAttribute('aria-selected', 'true');
  await expect(tabs(page).getByRole('tab')).toHaveCount(3);

  // Left for the home and opened again from its card: at the active tab, not the first chapter's start.
  await page.goto(`${site.url}#/`);
  await page.locator('.study-card-title', { hasText: 'Test repertoire' }).click();
  await expect(page).toHaveURL(/#\/study\/Rep0Najd\/Ch2Alapn\?at=e4,c5,c3,Nf6$/);
  await expect(current(page)).toHaveText(/Nf6/);
  await expect(tabs(page).getByRole('tab')).toHaveText(['1Main line3. d4', '2Main line3... cxd4', '32... Nf6']);

  // The active tab closed: the one before it shown. One left: no row, ⧉ back.
  await tabs(page).getByRole('button', { name: 'Close tab 3' }).click();
  await expect(page).toHaveURL(/#\/study\/Rep0Najd\/Ch1Najdf\?at=e4,c5,Nf3,d6,d4,cxd4$/);
  await expect(tab(page, 2)).toHaveAttribute('aria-selected', 'true');
  await tabs(page).getByRole('button', { name: 'Close tab 1' }).click();
  await expect(tabs(page)).toHaveCount(0);
  await expect(page).toHaveURL(MAIN);
  await expect(current(page)).toHaveText(/cxd4/);
  await expect(page.locator('.controls').getByRole('button', { name: 'New tab' })).toBeVisible();

  // t opens them again on a desktop.
  if (!isMobile) {
    await page.keyboard.press('t');
    await expect(tabs(page).getByRole('tab')).toHaveText(['13... cxd4', '23... cxd4']);
  }
});
