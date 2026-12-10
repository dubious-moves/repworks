// Archiving a study: on its card or in its settings, the study leaves the home's lists, every
// training (the queue, the today card, the storm) and the search, and is reached only from the
// archive page, where it opens to read, with Train off, and is brought back. The flag is the
// study.json's "archived": true, so it syncs. Both kinds: a repertoire study (trained) and a
// reference study (read only).
//
// Control run (2026-12-10): with `train.ts` indexing an archived study (the `meta.archived` test
// dropped), the first test fails where the home's Repertoire row still shows its due moves; with
// the search reading archived studies, it fails at "Alapin" found.
import { test, expect, type Page } from '@playwright/test';
import { FakeGit } from '../support/fakeGit.ts';
import { REPO, TOKEN } from '../support/syncWorld.ts';
import { serveGithub, world } from './github.ts';
import { serveSite, type SiteServer } from './server.ts';
import { studyMenu } from './board.ts';

let site: SiteServer;
test.beforeAll(async () => {
  site = await serveSite();
});
test.afterAll(async () => {
  await site.close();
});

const DAY = new Date('2026-12-01T10:00:00Z');

async function setUp(page: Page): Promise<FakeGit> {
  const { git, github } = world();
  await page.clock.install({ time: DAY });
  await serveGithub(page, github);
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  return git;
}

async function sync(page: Page) {
  await page.locator('.chip').click();
  await expect(page.locator('.chip')).toHaveText(/^synced/);
}

const card = (page: Page, name: string) => page.locator('.study-card').filter({ has: page.getByRole('link', { name, exact: true }) });
const metaOf = (git: FakeGit, sid: string) => JSON.parse(git.textsOf().get(`studies/${sid}/study.json`)!) as Record<string, unknown>;

test('a repertoire study archived: out of the lists, the training and the search; open from the archive, read only, brought back', async ({ page }) => {
  const git = await setUp(page);
  const pages = page.getByRole('navigation', { name: 'Pages' });
  // Before: a card with its moves due, a Train link, no Archive link.
  await expect(card(page, 'Test repertoire').locator('.study-card-meta')).toContainText('due');
  await expect(pages.getByRole('link', { name: /^Archive/ })).toHaveCount(0);
  await expect(page.getByTestId('today')).toContainText('Repertoire');

  await card(page, 'Test repertoire').getByRole('button', { name: 'Archive Test repertoire' }).click();
  await expect(page.locator('.study-card')).toHaveCount(0);
  await expect(page.getByText('Every study is archived')).toBeVisible();
  await expect(pages.getByRole('link', { name: /^Archive/ })).toContainText('1');
  // In no training: the today card has no repertoire row.
  await expect(page.getByTestId('today')).not.toContainText('Repertoire');
  // Not in the search.
  await pages.getByRole('link', { name: 'Search' }).click();
  await page.getByLabel('Search the studies').fill('alapin');
  await expect(page.getByText('No studies to search yet: the archived ones are left out.')).toBeVisible();
  await page.goBack();

  // It syncs as study.json's flag, and nothing else of the study changes.
  await sync(page);
  expect(metaOf(git, 'Rep0Najd')['archived']).toBe(true);

  // The archive page lists it; it opens to read.
  await pages.getByRole('link', { name: /^Archive/ }).click();
  await expect(page).toHaveURL(/#\/archive$/);
  await expect(page).toHaveTitle('Archive · Repworks');
  await expect(page.getByTestId('archive').locator('.study-card')).toHaveCount(1);
  await page.getByTestId('archive').getByRole('link', { name: 'Test repertoire', exact: true }).click();
  await expect(page).toHaveURL(/#\/study\/Rep0Najd/);
  await expect(page.locator('.notation')).toContainText('1. e4');
  await expect(page.getByTestId('archived-note')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Study or train' }).getByRole('button', { name: 'Train' })).toBeDisabled();

  // Brought back from the note: the card, its moves due and its Train link return.
  await page.getByTestId('archived-note').getByRole('button', { name: 'Bring back' }).click();
  await expect(page.getByTestId('archived-note')).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Study or train' }).getByRole('button', { name: 'Train' })).toBeEnabled();
  // ← goes back to the archive page it was opened from, which is now empty.
  await page.locator('.chapter-head .back').first().click();
  await expect(page).toHaveURL(/#\/archive$/);
  await expect(page.getByText('Nothing is archived.')).toBeVisible();
  await page.goto(`${site.url}#/`);
  await expect(card(page, 'Test repertoire').locator('.study-card-meta')).toContainText('due');
  await expect(page.getByTestId('today')).toContainText('Repertoire');
  await expect(pages.getByRole('link', { name: /^Archive/ })).toHaveCount(0);
  await sync(page);
  expect('archived' in metaOf(git, 'Rep0Najd')).toBe(false);
});

test('a reference study archived from its settings, brought back and deleted from the archive page', async ({ page }) => {
  const git = await setUp(page);
  await page.getByRole('button', { name: '+ New study' }).click();
  const made = page.getByRole('dialog', { name: 'New study' });
  await made.getByLabel('Study name').fill('Course');
  await made.getByLabel('Reference').check();
  await made.getByLabel('First chapter').fill('One');
  await made.getByLabel('Study name').press('Enter');
  await expect(page).toHaveURL(/#\/study\//);

  await studyMenu(page, 'Study settings');
  await page.getByRole('dialog', { name: 'Study settings' }).getByRole('button', { name: 'Archive…' }).click();
  // Archiving from inside the study goes home: the study is out of the list.
  await expect(page).toHaveURL(/#\/$/);
  await expect(card(page, 'Course')).toHaveCount(0);
  await page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: /^Archive/ }).click();
  const archive = page.getByTestId('archive');
  await expect(archive.locator('.study-card')).toHaveCount(1);
  await expect(archive.locator('.study-card-meta')).toContainText('Reference');
  await sync(page);
  const sid = [...git.textsOf().keys()].find((p) => p.endsWith('study.json') && git.textsOf().get(p)!.includes('"Course"'))!.split('/')[1]!;
  expect(metaOf(git, sid)['archived']).toBe(true);

  // Brought back from the archive page: in the Reference panel again.
  await archive.getByRole('button', { name: 'Bring back Course' }).click();
  await expect(page.getByText('Nothing is archived.')).toBeVisible();
  await page.locator('.chapter-head .back').first().click();
  await expect(page.getByRole('region', { name: /^Reference/ })).toContainText('Course');

  // Archived again, then deleted from the archive page.
  await card(page, 'Course').getByRole('button', { name: 'Archive Course' }).click();
  await page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: /^Archive/ }).click();
  page.once('dialog', (d) => void d.accept());
  await page.getByTestId('archive').getByRole('button', { name: 'Delete Course' }).click();
  await expect(page.getByText('Nothing is archived.')).toBeVisible();
});
