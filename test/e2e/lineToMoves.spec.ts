// A comment's line made moves of the chapter (PLAN.md §5.235), on a desktop viewport and an
// emulated phone: a right-click (the phone's long-press) on a move of a folded line opens the line
// menu, "Line to moves" adds the whole line with its branch to the notation and takes it out of
// the comment, the file reaches the (fake) data repo, and undo brings the comment back.
import { test, expect, type Page } from '@playwright/test';
import type { FakeGit } from '../support/fakeGit.ts';
import { REPO, TOKEN } from '../support/syncWorld.ts';
import { comment, studyMenu } from './board.ts';
import { serveGithub, world } from './github.ts';
import { serveSite, type SiteServer } from './server.ts';

let site: SiteServer;
test.beforeAll(async () => {
  site = await serveSite();
});
test.afterAll(async () => {
  await site.close();
});

const CHAPTER = 'studies/Rep0Najd/Ch1Najdf.pgn';
const D6 = 'e4 c5 Nf3 d6';

async function setUp(page: Page): Promise<FakeGit> {
  const w = world();
  await serveGithub(page, w.github);
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf?at=e4,c5,Nf3,d6`);
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', D6);
  return w.git;
}

test('a comment’s line made moves from its menu: the whole line, its branch a variation, out of the comment; undo', async ({ page }) => {
  const git = await setUp(page);
  await comment(page, 'The Moscow: (3. Bb5+ Bd7 4. Bxd7+ (4. a4 Nc6) 4... Qxd7) is solid.');
  const written = page.locator('.notation .comment', { hasText: 'Moscow' });
  await expect(written).toHaveText('The Moscow: (3. Bb5+) is solid.');
  await expect(page.locator(`.notation .move[data-path="${D6} Bb5+"]`)).toHaveCount(0);

  // A press on the line's move opens the line menu, with the whole line; not the move's menu.
  await written.locator('.line-move', { hasText: 'Bb5+' }).click({ button: 'right' });
  const menu = page.getByRole('menu', { name: 'Line' });
  await expect(menu).toContainText('(3. Bb5+ Bd7 4. Bxd7+ (4. a4 Nc6) 4... Qxd7)');
  await expect(page.getByRole('menu', { name: 'Move' })).toHaveCount(0);
  await menu.getByRole('menuitem', { name: 'Line to moves' }).click();
  await expect(menu).toHaveCount(0);

  // The moves are the notation's, the branch a variation; the board shows the move pressed.
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', `${D6} Bb5+`);
  for (const p of ['Bb5+ Bd7 Bxd7+ Qxd7', 'Bb5+ Bd7 a4 Nc6']) await expect(page.locator(`.notation .move[data-path="${D6} ${p}"]`)).toBeVisible();
  await expect(written).toHaveText('The Moscow: is solid.');
  await expect(page.locator('.notation .comment-line')).toHaveCount(0);
  await expect(page.locator('p.feedback')).toContainText('6 moves added');
  await page.locator('.chip').click();
  await expect.poll(() => git.textsOf().get(CHAPTER) ?? '').toMatch(/2\.\.\. d6 \{ The Moscow: is solid\. \} (\(2\.\.\. Nc6 3\. d4\) )?3\. d4 \(3\. Bb5\+ Bd7 4\. Bxd7\+ \(4\. a4 Nc6\) 4\.\.\. Qxd7\)/);

  // Undo: the comment as it was, the moves gone.
  await studyMenu(page, 'Undo');
  await expect(written).toHaveText('The Moscow: (3. Bb5+) is solid.');
  await expect(page.locator(`.notation .move[data-path="${D6} Bb5+"]`)).toHaveCount(0);
});

test('a line with a pass is refused and nothing changes', async ({ page }) => {
  await setUp(page);
  await comment(page, 'A plan: (3. -- Nf6 4. -- g6) and (3. c3 Nf6)');
  const written = page.locator('.notation .comment', { hasText: 'A plan' });
  await written.locator('.line-move', { hasText: 'Nf6' }).first().click({ button: 'right' });
  await page.getByRole('menu', { name: 'Line' }).getByRole('menuitem', { name: 'Line to moves' }).click();
  await expect(page.locator('p.feedback')).toHaveText('Not made moves: a line with a pass (--) can’t be made moves');
  await expect(written).toHaveText('A plan: (3. -- Nf6) and (3. c3)');
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', D6);
});

test('the line menu from the comment under the board', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the comment under the board is a wide screen’s');
  await page.setViewportSize({ width: 1400, height: 800 });
  await setUp(page);
  await page.evaluate(() => localStorage.setItem('repworks-board-size', '480'));
  await page.reload();
  await comment(page, 'A plan: (3. -- Nf6 4. -- g6) and (3. c3 Nf6)');
  const stage = page.getByRole('region', { name: 'Comment' });
  await expect(stage).toContainText('A plan: (3. -- Nf6 4. -- g6) and (3. c3 Nf6)');
  await stage.locator('.line-move', { hasText: 'c3' }).click({ button: 'right' });
  await page.getByRole('menu', { name: 'Line' }).getByRole('menuitem', { name: 'Line to moves' }).click();
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', `${D6} c3`);
  await expect(page.locator(`.notation .move[data-path="${D6} c3 Nf6"]`)).toBeVisible();
  await page.locator(`.notation .move[data-path="${D6}"]`).click();
  await expect(stage).toContainText('A plan: (3. -- Nf6 4. -- g6) and');
  await expect(stage.locator('.line-move')).toHaveText(['--', 'Nf6', '--', 'g6']);
});
