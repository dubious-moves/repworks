// A checklist line's left-out moves and the checklist's order (PLAN.md §5.285), on a desktop viewport
// and an emulated phone, with the fixture repertoire (a Black Sicilian: 2.Nf3 d6 3.d4 cxd4, 2.Nf3 Nc6
// 3.d4, 2.c3 Nf6) and two lines added by hand on another device (1.e4 c5, and the Alapin): on the
// checklist page, 1.e4 c5's "Leave out moves" offers White's moves of its lines (2.Nf3 and 3.d4 in
// two, 2.c3 in one); 2.Nf3 left out, its repertoire lines are the Alapin's alone (0/1, not 0/3) and
// the line says so; 3.d4 typed in and taken out again; a move that isn't SAN refused. Its Easy drill
// says what is left out, and the opponent plays 2.c3 (the explorer's 30%) where 2.Nf3 has 70%. The
// lines reordered (the Alapin first), kept after a reload; both synced as `pick` (with `x`) and `order`.
import { test, expect, type Page } from '@playwright/test';
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import { REPO, TOKEN } from '../support/syncWorld.ts';
import type { FakeGit } from '../support/fakeGit.ts';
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

const key = (sans: string[]) => {
  const pos = Chess.default();
  for (const s of sans) pos.play(parseSan(pos, s)!);
  return makeFen(pos.toSetup()).split(' ').slice(0, 4).join(' ');
};
const uci = (sans: string[], san: string) => {
  const pos = Chess.default();
  for (const s of sans) pos.play(parseSan(pos, s)!);
  return makeUci(parseSan(pos, san)!);
};
const progress = (git: FakeGit) => [...git.textsOf()].filter(([p]) => p.startsWith('progress/')).map(([, t]) => t).join('');

async function sync(page: Page) {
  await page.locator('button.chip').click();
  await expect(page.locator('button.chip')).toHaveText(/^synced/);
}

async function block(page: Page) {
  const b = page.locator('[data-testid="checklist-study"][data-study="Rep0Najd"][data-side="black"]');
  const head = b.locator('.checklist-head');
  await expect(async () => {
    if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click();
    await expect(head).toHaveAttribute('aria-expanded', 'true', { timeout: 1000 });
  }).toPass();
  return b;
}

test('a line leaving out 2.Nf3: its lines and its drill without it; the checklist reordered; both synced', async ({ page }) => {
  test.setTimeout(60_000);
  const { git, github } = world();
  // Two lines added by hand on another device: 1.e4 c5, then the Alapin.
  const t = new Date().toISOString();
  const picks = ['e2e4 c7c5', 'e2e4 c7c5 c2c3 g8f6'].map((m, i) => `{"v":1,"n":${900 + i},"t":"${t}","k":"pick","card":"t|Rep0Najd","color":"black","m":"${m}","on":true}\n`).join('');
  git.commitIfHead(git.head, 'phone: 2 events\n\nrepworks-sync: Phone001:901', new Map([['progress/Phone001/2026-12-13.jsonl', picks]]), []);
  const ex = fakeExplorer();
  const g = (sans: string[], san: string, n: number) => ({ san, uci: uci(sans, san), white: n / 2, draws: 0, black: n / 2 });
  ex.games.set(key(['e4', 'c5']), [g(['e4', 'c5'], 'Nf3', 700), g(['e4', 'c5'], 'c3', 300)]);
  await serveGithub(page, github);
  await serveExplorer(page, ex);
  await lichessLogin(page);
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('button.chip')).toHaveText(/^synced/);

  await page.evaluate(() => (location.hash = '#/checklist?sid=Rep0Najd&side=black'));
  const section = await block(page);
  const lines = section.getByTestId('checklist-line');
  await expect(lines).toHaveCount(2);
  const first = lines.nth(0);
  await expect(first.locator('.checklist-line')).toHaveText(/^1\. e4 c5\s*$/);
  await expect(first.getByTestId('checklist-branch-count')).toHaveText('0/3');
  await expect(first.getByTestId('checklist-leaveout')).toHaveCount(0);

  const fold = first.getByTestId('checklist-leaveout-fold');
  await expect(fold.getByTestId('checklist-leaveout-summary')).toHaveText('none');
  await fold.locator('summary').click();
  const offers = fold.getByTestId('checklist-leaveout-offer');
  await expect(offers).toHaveText([/^\+ Nf3 \(2\)$/, /^\+ d4 \(2\)$/, /^\+ c3 \(1\)$/]);
  await offers.nth(0).click();
  await expect(fold.getByTestId('checklist-leaveout-summary')).toHaveText('Nf3');
  await expect(first.getByTestId('checklist-leaveout')).toHaveText('White never plays Nf3 below its end');
  // Its repertoire lines: the Alapin's alone.
  await expect(first.getByTestId('checklist-branch-count')).toHaveText('0/1');
  // Offered now: the moves of the lines it keeps.
  await expect(offers).toHaveText([/^\+ c3 \(1\)$/]);

  // Typed in, then taken out again; a move that isn't SAN refused.
  const field = fold.getByRole('textbox');
  await field.fill('d4');
  await fold.getByRole('button', { name: 'Leave out', exact: true }).click();
  await expect(fold.getByTestId('checklist-leaveout-summary')).toHaveText('Nf3, d4');
  await fold.getByTestId('checklist-leaveout-move').filter({ hasText: 'd4' }).click();
  await expect(fold.getByTestId('checklist-leaveout-summary')).toHaveText('Nf3');
  await field.fill('Zz9');
  await field.press('Enter');
  await expect(fold.getByTestId('checklist-leaveout-msg')).toHaveText('Write each move in SAN, like Bxf4, e5 or O-O');
  await expect(field).toHaveValue('Zz9');
  await expect(fold.getByTestId('checklist-leaveout-summary')).toHaveText('Nf3');

  // Reordered: the Alapin first; Cancel first leaves the order as it was.
  await section.getByTestId('checklist-reorder').click();
  const rows = section.getByTestId('checklist-reorder-line');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).getByRole('button', { name: 'Move up' })).toBeDisabled();
  await rows.nth(0).getByRole('button', { name: 'Move down' }).click();
  await expect(rows.nth(0)).toContainText('1. e4 c5 2. c3 Nf6');
  await section.getByRole('button', { name: 'Cancel' }).click();
  await expect(lines.nth(0).locator('.checklist-line')).toHaveText(/^1\. e4 c5\s*$/);
  await section.getByTestId('checklist-reorder').click();
  await rows.nth(1).getByRole('button', { name: 'Move up' }).click();
  await section.getByTestId('checklist-reorder-save').click();
  await expect(lines).toHaveCount(2);
  await expect(lines.nth(0).locator('.checklist-line')).toHaveText(/^1\. e4 c5 2\. c3 Nf6/);
  await expect(lines.nth(1).locator('.checklist-line')).toHaveText(/^1\. e4 c5\s*$/);
  await expect(section).toContainText('In your order.');

  await sync(page);
  await expect.poll(() => progress(git)).toContain('"k":"pick","card":"t|Rep0Najd","color":"black","m":"e2e4 c7c5","on":true,"x":["Nf3"]');
  expect(progress(git)).toContain('"k":"order","card":"t|Rep0Najd","color":"black","lines":["e2e4 c7c5 c2c3 g8f6","e2e4 c7c5"]');
  await page.reload();
  await expect(page.locator('button.chip')).toHaveText(/^synced/);
  const after = await block(page);
  await expect(after.getByTestId('checklist-line').nth(0).locator('.checklist-line')).toHaveText(/^1\. e4 c5 2\. c3 Nf6/);
  const kept = after.getByTestId('checklist-line').nth(1);
  await expect(kept.getByTestId('checklist-leaveout')).toHaveText('White never plays Nf3 below its end');

  // The drill: told what is left out; the opponent never plays 2.Nf3, the explorer's 70%.
  await kept.getByRole('button', { name: 'Easy' }).click();
  await expect(page).toHaveURL(/#\/checklist\/Rep0Najd\?side=black&line=e2e4,c7c5&preset=easy$/);
  await expect(page.getByTestId('checklist-opponent')).toContainText('White never plays Nf3 (left out).');
  await expect(page.getByTestId('checklist-drill')).toHaveAttribute('data-step', '1');
  await clickSquare(page, 'c7', 'black');
  await clickSquare(page, 'c5', 'black');
  const game = page.locator('.practice-game');
  await expect(game).toHaveAttribute('data-moves', '1');
  await expect(game).toHaveAttribute('data-last', 'c2c3');
  await expect(game).toHaveAttribute('data-source', /^DB \(300\); Nf3 left out$/);
});
