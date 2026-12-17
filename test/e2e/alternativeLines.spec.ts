// Alternative lines (PLAN.md §5.283), on a desktop viewport and an emulated phone, over the fixture
// repertoire's "Main line" (Black: 1. e4 c5 2. Nf3 d6 (2... Nc6 3. d4) 3. d4 cxd4), where 2... Nc6
// is a second move of Black's at the node: folded in the notation until ▸ or the board goes into
// it, and marked "alt" in the explorer's games tab and in its Study tab. With 2... d6 not suspended (the
// fixture suspends it, which takes it out of the choice), 2... Nc6 is an alternative never chosen: not
// new material, "Alternative" in the line list (the owner, 2026-12-13); kept to its end, its other lines come next
// (§5.293).
import { test, expect, type Page } from '@playwright/test';
import { REPO, TOKEN } from '../support/syncWorld.ts';
import { clickSquare } from './board.ts';
import { fakeExplorer, lichessLogin, serveExplorer } from './explorer.ts';
import { FakeGit } from '../support/fakeGit.ts';
import { FakeGithub } from '../support/fakeGithub.ts';
import { fixtureFiles } from '../support/syncWorld.ts';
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

test('an alternative never chosen is not new material: out of the counts, "Alternative" in the line list', async ({ page }) => {
  await lichessLogin(page);
  // The fixture without its suspend of 2... d6: d6 is the main move, Nc6 its alternative.
  const files = fixtureFiles();
  for (const [path, text] of files) if (path.startsWith('progress/')) files.set(path, text.split('\n').filter((l) => !l.includes('"suspend"')).join('\n'));
  const github = new FakeGithub(new FakeGit(files), { repo: REPO, branch: 'main', token: TOKEN });
  await serveGithub(page, github);
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  await page.goto(`${site.url}#/`);
  // New: 2... d6 and 3... cxd4 on the main line, 2... Nf6 in the Alapin; not 2... Nc6.
  await expect(page.locator('.train-card h2')).toHaveText('Train: 1 due · 3 new');
  await page.goto(`${site.url}#/train/Rep0Najd`);
  await expect(page.locator('.train-grid')).toHaveAttribute('data-phase', 'ask');
  const list = page.getByRole('complementary', { name: 'Lines to train' });
  await expect(list.getByRole('button', { name: /Show lines/ })).toHaveAttribute('aria-expanded', 'false');
  await list.getByRole('button', { name: /Show lines/ }).click();
  const main = list.locator('.line-list-chapter').first();
  await expect(main).toContainText('Main line');
  await expect(main).toContainText('1 alt');
  await expect(main).toContainText('Learn 0/1');
  const rows = list.locator('.line-list-line');
  await expect(rows.nth(1)).toContainText('2... Nc6 3. d4');
  await expect(rows.nth(1)).toContainText('Alternative');
});

// "Back to the main line" (§5.290, the owner, 2026-12-16): in training, the alternative played at a choice is marked as one,
// and the walk can go back to the choice for the main line's move, from anywhere on it until the next line.
test('an alternative played in training is marked, and "Back to the main line" asks the main move at the choice', async ({ page }) => {
  await lichessLogin(page);
  await page.clock.install({ time: new Date('2026-12-01T10:00:00Z') });
  await page.addInitScript(() => {
    if (localStorage.getItem('repworks.trainPrefs') === null) localStorage.setItem('repworks.trainPrefs', JSON.stringify({ repetitions: 1, mistakeRetries: 0 }));
  });
  // Every move of ours learned, 2... d6 not suspended: 2... d6 the main move, 2... Nc6 its alternative.
  const files = fixtureFiles();
  for (const [path] of files) if (path.startsWith('progress/')) files.delete(path);
  const after = 'rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq -';
  const cards = [
    'r|rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -|c7c5',
    `r|${after}|d7d6`,
    `r|${after}|b8c6`,
    'r|rnbqkbnr/pp2pppp/3p4/2p5/3PP3/5N2/PPP2PPP/RNBQKB1R b KQkq -|c5d4',
  ];
  files.set('progress/Desktop1/2026-11-01.jsonl', cards.map((card, i) => JSON.stringify({ v: 1, n: i + 1, t: '2026-11-01T10:00:00.000Z', k: 'review', card, g: 3, ms: 2000 })).join('\n') + '\n');
  const github = new FakeGithub(new FakeGit(files), { repo: REPO, branch: 'main', token: TOKEN });
  await serveGithub(page, github);
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  await page.goto(`${site.url}#/train/Rep0Najd/Ch1Najdf?at=e4,c5,Nf3,d6,d4,cxd4`);
  const phase = page.locator('.train-grid');
  const feedback = page.locator('.train-feedback');
  const offMain = page.getByTestId('train-off-main');
  const play = async (from: string, to: string) => {
    await clickSquare(page, from, 'black');
    await clickSquare(page, to, 'black');
  };
  await expect(phase).toHaveAttribute('data-phase', 'ask');
  await play('c7', 'c5');
  await expect(page.locator('.train-line')).toContainText('2. Nf3');
  await expect(phase).toHaveAttribute('data-phase', 'ask');
  await expect(offMain).toHaveCount(0);
  // The alternative: marked, in the note and in the panel, to the line's end.
  await play('b8', 'c6');
  await expect(offMain).toContainText('Alternative line from 2... Nc6: not the main line');
  await expect(phase).toHaveClass(/off-main/);
  await expect(page.getByRole('region', { name: 'Session done' })).toBeVisible();
  await expect(offMain).toBeVisible();
  // Back to the choice: the main move asked, then the main line to its end; the mark gone.
  await offMain.getByRole('button', { name: 'Back to the main line' }).click();
  await expect(phase).toHaveAttribute('data-phase', 'ask');
  await expect(feedback).toHaveText('Back at the choice: play the main line’s move');
  await expect(phase).not.toHaveClass(/off-main/);
  await expect(offMain).toHaveCount(0);
  await play('d7', 'd6');
  await expect(page.locator('.train-line')).toContainText('3. d4');
  await expect(phase).toHaveAttribute('data-phase', 'ask');
  await play('c5', 'd4');
  await expect(page.getByRole('region', { name: 'Session done' })).toBeVisible();
  await expect(offMain).toHaveCount(0);
});

// An alternative's other lines (§5.293, the owner, 2026-12-17): an alternative taken and kept walks its other lines next.
test('an alternative kept to its end: its other line comes next, marked as one of its lines', async ({ page }) => {
  await lichessLogin(page);
  await page.clock.install({ time: new Date('2026-12-01T10:00:00Z') });
  await page.addInitScript(() => {
    if (localStorage.getItem('repworks.trainPrefs') === null) localStorage.setItem('repworks.trainPrefs', JSON.stringify({ repetitions: 1, mistakeRetries: 0, lineEnd: 'wait' }));
  });
  // 2... Nc6 with two lines below it: 3. d4 cxd4 and 3. Bb5 g6, neither move of ours there learned. The main
  // line's moves due: the day's review walks it, 2... d6 its home (§5.293).
  const files = fixtureFiles();
  for (const [path] of files) if (path.startsWith('progress/')) files.delete(path);
  const pgn = 'studies/Rep0Najd/Ch1Najdf.pgn';
  files.set(pgn, files.get(pgn)!.replace('(2... Nc6 3. d4)', '(2... Nc6 3. d4 (3. Bb5 g6) 3... cxd4)'));
  const after = 'rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq -';
  const cards = [
    'r|rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -|c7c5',
    `r|${after}|d7d6`,
    `r|${after}|b8c6`,
    'r|rnbqkbnr/pp2pppp/3p4/2p5/3PP3/5N2/PPP2PPP/RNBQKB1R b KQkq -|c5d4',
  ];
  files.set('progress/Desktop1/2026-11-01.jsonl', cards.map((card, i) => JSON.stringify({ v: 1, n: i + 1, t: '2026-11-01T10:00:00.000Z', k: 'review', card, g: 3, ms: 2000 })).join('\n') + '\n');
  const github = new FakeGithub(new FakeGit(files), { repo: REPO, branch: 'main', token: TOKEN });
  await serveGithub(page, github);
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  await page.goto(`${site.url}#/train/Rep0Najd`);
  const phase = page.locator('.train-grid');
  const offMain = page.getByTestId('train-off-main');
  const play = async (from: string, to: string) => {
    await clickSquare(page, from, 'black');
    await clickSquare(page, to, 'black');
  };
  await expect(phase).toHaveAttribute('data-phase', 'ask');
  await expect(page.locator('.train-line')).toContainText('1. e4');
  await play('c7', 'c5');
  await expect(page.locator('.train-line')).toContainText('2. Nf3');
  await expect(phase).toHaveAttribute('data-phase', 'ask');
  // The alternative, then its first line's new move taught.
  await play('b8', 'c6');
  await expect(offMain).toContainText('Alternative line from 2... Nc6: not the main line');
  await expect(phase).toHaveAttribute('data-phase', 'teach');
  await play('c5', 'd4');
  // At its end: its other line comes next, and "Back to the main line" is still there.
  await expect(phase).toHaveAttribute('data-phase', 'lineDone');
  await expect(offMain).toContainText('Alternative line from 2... Nc6: not the main line · next, its 1 other line');
  await expect(offMain.getByRole('button', { name: 'Back to the main line' })).toBeVisible();
  await page.getByRole('button', { name: 'Next line' }).first().click();
  await expect(offMain).toContainText('Alternative line from 2... Nc6: its lines, 1 of 1');
  await expect(offMain.getByRole('button')).toHaveCount(0);
  await expect(phase).toHaveClass(/off-main/);
  await expect(phase).toHaveAttribute('data-phase', 'teach');
  await expect(page.locator('.train-line')).toContainText('3. Bb5');
  await play('g7', 'g6');
  await expect(phase).toHaveAttribute('data-phase', 'lineDone');
  await expect(offMain).toContainText('its lines, 1 of 1');
});
