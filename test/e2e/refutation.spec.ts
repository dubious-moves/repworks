// A wrong move refuted in a comment (PLAN.md §5.295, the owner, 2026-12-17), on a desktop viewport and
// an emulated phone, with the fixture repertoire (a Black Sicilian, 1... c5 due on the day): 1. e4's
// comment refutes 1... e5 with a line from it marked ?!. Played, 1... e5 stays on the board and the line
// plays on to its end, where it waits; ← steps back, Escape (Back on the phone) returns to 1... c5 asked,
// the move still a wrong one. A wrong move no comment refutes is only taken back, as before.
import { test, expect, type Page } from '@playwright/test';
import { REPO, TOKEN } from '../support/syncWorld.ts';
import { clickSquare } from './board.ts';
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
const CH1 = 'studies/Rep0Najd/Ch1Najdf.pgn';

async function setUp(page: Page): Promise<void> {
  const { git, github } = world();
  const text = git.textsOf().get(CH1)!.replace('1. e4 c5', '1. e4 { Not 1... e5: (1... e5?! 2. Nf3 Nc6 3. Bb5) gives White the Spanish. } 1... c5');
  git.commitIfHead(git.head, 'A refutation in a comment', new Map([[CH1, text]]), []);
  await page.clock.install({ time: DAY });
  await serveGithub(page, github);
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
}

const play = async (page: Page, from: string, to: string) => {
  await clickSquare(page, from, 'black');
  await clickSquare(page, to, 'black');
};
const bar = (page: Page) => page.locator('.preview-bar');

test('a wrong move a comment refutes: its line played on from the wrong move, stepped, and left back to the move asked', async ({ page }) => {
  await walkOnce(page);
  await setUp(page);
  await page.goto(`${site.url}#/train`);
  const grid = page.locator('.train-grid');
  await expect(grid).toHaveAttribute('data-phase', 'ask');

  // 1... e5: the comment's line from it, played on to its end, where it waits.
  await play(page, 'e7', 'e5');
  await expect(grid).toHaveAttribute('data-phase', 'wrong');
  await expect(bar(page)).toContainText('Refuted in the comment:');
  await expect(bar(page).locator('strong')).toHaveText('e5 Nf3 Nc6 Bb5', { timeout: 10_000 });
  await page.waitForTimeout(1500);
  await expect(bar(page).locator('strong')).toHaveText('e5 Nf3 Nc6 Bb5');

  // Stepped back by ← (◀ on the phone), then back to the move asked.
  if (test.info().project.name === 'desktop') await page.keyboard.press('ArrowLeft');
  else await page.getByRole('button', { name: 'Previous move in the line' }).click();
  await expect(bar(page).locator('strong')).toHaveText('e5 Nf3 Nc6');
  if (test.info().project.name === 'desktop') await page.keyboard.press('Escape');
  else await bar(page).getByRole('button', { name: 'Back' }).click();
  await expect(bar(page)).toHaveCount(0);
  await expect(grid).toHaveAttribute('data-phase', 'wrong');
  // 1... a6, refuted nowhere: taken back, as before (a second wrong move: the move asked is shown).
  await play(page, 'a7', 'a6');
  await expect(grid).toHaveAttribute('data-phase', 'shown');
  await expect(bar(page)).toHaveCount(0);
  await play(page, 'c7', 'c5');
  await expect(grid).not.toHaveAttribute('data-phase', 'shown');
});
