// Alternative lines (PLAN.md §5.283), on a desktop viewport and an emulated phone, over the fixture
// repertoire's "Main line" (Black: 1. e4 c5 2. Nf3 d6 (2... Nc6 3. d4) 3. d4 cxd4), where 2... Nc6
// is a second move of Black's at the node: folded in the notation until ▸ or the board goes into
// it, and marked "alt" in the explorer's games tab and in its Study tab.
import { test, expect, type Page } from '@playwright/test';
import { REPO, TOKEN } from '../support/syncWorld.ts';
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

const AFTER_NF3 = 'rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq -';

async function setUp(page: Page): Promise<void> {
  await lichessLogin(page);
  await serveGithub(page, world().github);
  const fake = fakeExplorer();
  fake.games.set(AFTER_NF3, [
    { san: 'd6', white: 50, draws: 30, black: 40 },
    { san: 'Nc6', white: 40, draws: 30, black: 30 },
    { san: 'e6', white: 30, draws: 20, black: 20 },
  ]);
  await serveExplorer(page, fake);
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
}

const alt = (page: Page) => page.locator('.notation .variation.alt');
const inAlt = (page: Page) => page.locator('.notation .move[data-path="e4 c5 Nf3 Nc6 d4"]');

test('an alternative line is folded in the notation, opened by ▸ and by the board going into it', async ({ page }) => {
  await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf`);
  await expect(page.locator('.notation .move[data-path="e4 c5 Nf3 d6 d4 cxd4"]')).toBeVisible();
  // Folded: its first move, its size and ▸; nothing past its first move.
  await expect(alt(page)).toHaveClass(/folded/);
  await expect(alt(page)).toContainText('2... Nc6');
  await expect(alt(page).locator('.alt-tag')).toHaveText('alternative · 2 moves');
  await expect(inAlt(page)).toHaveCount(0);
  const toggle = alt(page).getByRole('button', { name: '▸' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(inAlt(page)).toBeVisible();
  await expect(alt(page)).not.toHaveClass(/folded/);
  await alt(page).getByRole('button', { name: '▾' }).click();
  await expect(inAlt(page)).toHaveCount(0);

  // The board into it unfolds it, while it is there (its ▾ can't fold it then).
  await alt(page).locator('.move[data-path="e4 c5 Nf3 Nc6"]').click();
  await expect(inAlt(page)).toBeVisible();
  await expect(alt(page).getByRole('button', { name: '▾' })).toBeDisabled();
  await page.locator('.notation .move[data-path="e4 c5 Nf3 d6"]').click();
  await expect(inAlt(page)).toHaveCount(0);
  // A link into it opens it too.
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf?at=e4,c5,Nf3,Nc6,d4`);
  await expect(page.locator('.notation .move.current')).toHaveText(/d4/);
  await expect(inAlt(page)).toBeVisible();
});

test('the explorer marks the alternative: in the games tab beside the main move, and in the Study tab', async ({ page }) => {
  await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf?at=e4,c5,Nf3`);
  const panel = page.getByRole('region', { name: 'Explorer' });
  const row = (san: string) => panel.locator('.ex-row', { has: page.locator('.ex-san', { hasText: new RegExp(`^${san}$`) }) }).first();
  await expect(row('Nc6')).toHaveClass(/covered/);
  await expect(row('Nc6')).toHaveClass(/alternative/);
  await expect(row('Nc6').locator('.ex-alt')).toHaveText('alt');
  await expect(row('d6')).toHaveClass(/covered/);
  await expect(row('d6')).not.toHaveClass(/alternative/);
  await expect(row('e6')).not.toHaveClass(/covered/);
  await panel.getByRole('tab', { name: 'Study' }).click();
  const study = panel.getByRole('list', { name: 'The study’s moves here' });
  await expect(study.locator('.ex-san')).toHaveText(['d6', 'Nc6']);
  await expect(study.locator('.ex-row').nth(1).locator('.ex-alt')).toHaveText('alt');
  await expect(study.locator('.ex-row').nth(0).locator('.ex-alt')).toHaveCount(0);
});
