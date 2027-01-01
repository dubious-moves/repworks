// The day's mistakes retried once more, and those right twice in a row left out (PLAN.md §5.341, the
// owner's request, 2027-01-01), on a desktop viewport and an emulated phone: two mistakes made on the
// phone that morning, in the fixture repertoire of train.spec.ts.
import { test, expect, type Page } from '@playwright/test';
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
const C5 = 'r|rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -|c7c5';
const NC6 = 'r|rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq -|b8c6';

async function setUp(page: Page): Promise<FakeGit> {
  const { git, github } = world();
  const missed = [C5, NC6].map((card, i) => JSON.stringify({ v: 1, n: 901 + i, t: `2026-12-01T09:0${i}:00.000Z`, k: 'review', card, g: 1 })).join('\n');
  git.commitIfHead(git.head, 'phone: 2 events\n\nrepworks-sync: Phone001:902', new Map([['progress/Phone001/2026-12-01.jsonl', `${missed}\n`]]), []);
  await page.clock.install({ time: DAY });
  await serveGithub(page, github);
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  return git;
}

const asked = (page: Page) => expect(page.locator('.train-grid')).toHaveAttribute('data-phase', 'ask');
async function play(page: Page, from: string, to: string) {
  await clickSquare(page, from, 'black');
  await clickSquare(page, to, 'black');
}
const answers = {
  c5: (page: Page) => play(page, 'c7', 'c5'),
  nc6: (page: Page) => play(page, 'b8', 'c6'),
};
/** The move asked now, answered right; `n` is its place among the session's lines. */
async function right(page: Page, move: keyof typeof answers, n: string) {
  await expect(page.locator('.train-counters')).toContainText(n);
  await asked(page);
  await answers[move](page);
}

/** The events this device pushed, parsed. */
function pushed(git: FakeGit): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const [path, text] of git.textsOf()) {
    if (!path.startsWith('progress/') || path.startsWith('progress/Desktop1/') || path.startsWith('progress/Phone001/')) continue;
    for (const line of text.split('\n')) if (line) out.push(JSON.parse(line) as Record<string, unknown>);
  }
  return out.sort((a, b) => (a['n'] as number) - (b['n'] as number));
}

test('the moves missed in a retry are retried once more, and a mistake right twice in a row can be left out', async ({ page }) => {
  const git = await setUp(page);
  await page.goto(`${site.url}#/mistakes`);
  const today = page.getByRole('region', { name: "Today's mistakes" });
  await expect(today.locator('li')).toHaveCount(2);
  await expect(today.getByRole('checkbox')).not.toBeChecked();
  await expect(today).toContainText('Leave out those right twice in a row (0)');

  // Retry: c5 right, Nc6 missed, and asked again until right as before (§5.77).
  await today.getByRole('link', { name: 'Retry' }).click();
  await right(page, 'c5', '1 of 2');
  await expect(page.locator('.train-counters')).toContainText('2 of 2');
  await asked(page);
  await play(page, 'e7', 'e5');
  await play(page, 'b8', 'c6');
  await right(page, 'nc6', '3 of 3');
  const done = page.getByRole('region', { name: 'Session done' });
  await expect(done).toContainText('2 moves, 1 right first time');

  // The missed one alone, once more; the study, or the analysis board, and back keeps that round.
  await done.getByRole('button', { name: 'Retry the missed move' }).click();
  await expect(page.locator('.study-title')).toHaveText('Retry mistakes · the missed ones');
  await expect(page.locator('.train-counters')).toContainText('1 of 1');
  await asked(page);
  await page.locator('.mode-switch').getByRole('button', { name: 'Study' }).click();
  await expect(page).toHaveURL(/#\/study\//);
  await page.locator('.mode-switch').getByRole('button', { name: 'Train' }).click();
  await expect(page.locator('.study-title')).toHaveText('Retry mistakes · the missed ones');
  await expect(page.locator('.train-counters')).toContainText('1 of 1');
  // The walk starts again: the move asked before leaving may still be on the screen for an instant.
  await expect(page.locator('.train-grid')).not.toHaveAttribute('data-phase', 'ask');
  await asked(page);
  await play(page, 'e7', 'e5');
  await play(page, 'b8', 'c6');
  await right(page, 'nc6', '2 of 2');
  await expect(done).toContainText('1 move, 0 right first time');
  await done.getByRole('button', { name: 'Analyse' }).click();
  await expect(page).toHaveURL(/#\/analysis/);
  await page.goBack();
  await expect(page.locator('.study-title')).toHaveText('Retry mistakes · the missed ones');
  // Missed again: offered again. Right: no more.
  await done.getByRole('button', { name: 'Retry the missed move' }).click();
  await right(page, 'nc6', '1 of 1');
  await expect(done).toContainText('1 move, 1 right first time');
  await expect(done.getByRole('button', { name: /^Retry the/ })).toHaveCount(0);

  // Each right once by now; a drill counts as well. c5 twice, and left out once the switch is on.
  await done.getByRole('button', { name: 'Mistakes' }).click();
  await expect(today.locator('li').filter({ hasText: 'right once' })).toHaveCount(2);
  await today.getByRole('link', { name: 'Drill' }).click();
  await right(page, 'c5', '1 of 2');
  await expect(page.locator('.train-counters')).toContainText('2 of 2');
  await asked(page);
  await play(page, 'e7', 'e5');
  await play(page, 'b8', 'c6');
  await right(page, 'nc6', '3 of 3');
  await done.getByRole('button', { name: 'Mistakes' }).click();
  await expect(today.locator('li').nth(0)).toContainText('✓ right twice in a row');
  await expect(today.locator('li').nth(1)).not.toContainText('right');
  await today.getByRole('checkbox').check();
  await expect(today).toContainText('Leave out those right twice in a row (1)');
  await expect(today.getByRole('link', { name: 'Drill (1)' })).toBeVisible();
  await page.reload();
  await expect(today.getByRole('checkbox')).toBeChecked();
  for (let i = 0; i < 2; i++) {
    await today.getByRole('link', { name: 'Retry (1)' }).click();
    await right(page, 'nc6', '1 of 1');
    await expect(done).toContainText('1 move, 1 right first time');
    await done.getByRole('button', { name: 'Mistakes' }).click();
  }

  // Both right twice in a row: nothing to retry, until the switch is off.
  await expect(today).toContainText('nothing left to retry');
  await expect(today.getByRole('link', { name: 'Retry' })).toHaveCount(0);
  await page.goto(`${site.url}#/mistakes/retry`);
  await expect(done).toContainText('Every mistake of today is right twice in a row');
  await page.goto(`${site.url}#/mistakes`);
  await today.getByRole('checkbox').uncheck();
  await expect(today.getByRole('link', { name: 'Retry' })).toHaveText('Retry');

  // Kept as events, so the other device counts the same; the first answer of each round alone.
  await page.locator('.chip').click();
  await expect.poll(() => pushed(git).map((e) => `${e['k']} ${e['card'] === C5 ? 'c5' : 'Nc6'} ${e['ok']}`)).toEqual([
    'retry c5 true',
    'retry Nc6 false',
    'retry Nc6 false',
    'retry Nc6 true',
    'drill c5 true',
    'drill Nc6 false',
    'retry Nc6 true',
    'retry Nc6 true',
  ]);
});
