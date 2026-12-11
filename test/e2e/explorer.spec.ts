// The explorer panel (PLAN.md §5.23), on a desktop viewport and an emulated phone, with a fake
// Lichess explorer and ChessDB and the fixture repertoire (Main line: 1. e4 c5 2. Nf3 d6 …, and
// Alapin: 1. e4 c5 2. c3 Nf6, both Black's).
import { test, expect, type Page } from '@playwright/test';
import { CH1, REPO, TOKEN } from '../support/syncWorld.ts';
import { clickSquare, openMoveMenu, studyMenu } from './board.ts';
import { fakeExplorer, lichessLogin, serveExplorer, serveLocalExplorer, type FakeExplorer } from './explorer.ts';
import { serveGithub, world } from './github.ts';
import { serveSite, type SiteServer } from './server.ts';

let site: SiteServer;
test.beforeAll(async () => {
  site = await serveSite();
});
test.afterAll(async () => {
  await site.close();
});

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';
const AFTER_C5 = 'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -';
const AFTER_NF3_C5 = 'rnbqkbnr/pp1ppppp/8/2p5/8/5N2/PPPPPPPP/RNBQKB1R w KQkq -';

function positions(): FakeExplorer {
  const fake = fakeExplorer();
  fake.games.set(START, [
    { san: 'e4', white: 300, draws: 200, black: 100, averageRating: 2101 },
    { san: 'd4', white: 120, draws: 120, black: 60 },
    { san: 'c4', white: 40, draws: 40, black: 20 },
  ]);
  fake.evals.set(START, [
    ['e4', 30],
    ['d4', 25, 20],
    ['Nf3', 20, 0],
  ]);
  fake.games.set(AFTER_C5, [
    { san: 'Nf3', white: 50, draws: 30, black: 20 },
    { san: 'c3', white: 20, draws: 20, black: 10 },
  ]);
  fake.evals.set(AFTER_C5, [
    ['Nf3', 33],
    ['c3', 15],
  ]);
  fake.games.set(AFTER_NF3_C5, [
    { san: 'c4', white: 40, draws: 30, black: 30 },
    { san: 'e4', white: 30, draws: 20, black: 20 },
  ]);
  return fake;
}

async function setUp(page: Page, options: { login?: boolean; edit?: (pgn: string) => string } = {}): Promise<FakeExplorer> {
  const { git, github } = world();
  if (options.edit) git.commitIfHead(git.head, 'Edited', new Map([[CH1, options.edit(git.textsOf().get(CH1)!)]]), []);
  if (options.login !== false) await lichessLogin(page);
  await serveGithub(page, github);
  const fake = await serveExplorer(page, positions());
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  return fake;
}

const panel = (page: Page) => page.getByRole('region', { name: 'Explorer' });
const rows = (page: Page) => panel(page).locator('.ex-row .ex-san');

test('the panel: Qchess’s rows, sorted by eval, a row clicked plays its move, and it turns off', async ({ page }) => {
  const fake = await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf`);
  // White to move: the best eval for White first, the novelty (ChessDB's Nf3) in its place, c4
  // (no eval) last.
  await expect(rows(page)).toHaveText(['e4', 'd4', 'Nf3', 'c4']);
  const e4 = panel(page).locator('.ex-row', { hasText: 'e4' }).first();
  await expect(e4).toHaveClass(/covered/);
  // The Alapin plays 1. e4 too.
  await expect(e4.locator('.ex-rep')).toHaveText('1');
  await expect(e4.locator('.ex-eval')).toHaveText('+0.30');
  await expect(e4.locator('.ex-share')).toHaveText('60%');
  await expect(e4.locator('.ex-count')).toHaveText('600');
  await expect(e4.locator('.ex-white')).toHaveText('50%');
  await expect(e4).toHaveAttribute('title', 'Average rating: 2101');
  await expect(panel(page).locator('.ex-row.novelty')).toHaveText(/Nf3.*novelty/);
  // ChessDB's best line here is 30 plies deep, from e4; it hasn't looked at the replies to Nf3:
  // that eval is shallow, light and italic, its title saying why (§5.139).
  const nf3Eval = panel(page).locator('.ex-row', { hasText: 'Nf3' }).locator('.ex-eval');
  await expect(nf3Eval).toHaveClass(/shallow/);
  await expect(nf3Eval).toHaveAttribute('title', /^Shallow: ChessDB hasn’t looked at the replies to this move/);
  await expect(nf3Eval).toHaveCSS('font-style', 'italic');
  const d4Eval = panel(page).locator('.ex-row', { hasText: 'd4' }).locator('.ex-eval');
  await expect(d4Eval).not.toHaveClass(/shallow/);
  await expect(d4Eval).toHaveAttribute('title', 'ChessDB’s eval, backed up from the 20 replies it knows to this move');
  await expect(e4.locator('.ex-eval')).not.toHaveClass(/shallow/);
  await expect(e4.locator('.ex-eval')).toHaveAttribute('title', 'ChessDB’s eval, from its best line here: 30 plies deep');
  expect(fake.requests.filter((r) => r.url.includes('action=querypv'))).toHaveLength(1);
  await expect(panel(page).locator('.ex-total .ex-count')).toHaveText('1k');
  // The bars line up whatever the counts' lengths (600, 1k): the count has one width (Qchess's).
  const lefts = await panel(page).locator('.ex-bar:not(.ex-novelty)').evaluateAll((bars) => bars.map((b) => Math.round(b.getBoundingClientRect().left)));
  expect(lefts.length).toBeGreaterThan(2);
  expect(new Set(lefts).size).toBe(1);
  const asked = fake.requests.filter((r) => r.url.startsWith('https://explorer.lichess.org/lichess'));
  expect(asked).toHaveLength(1);
  expect(asked[0]!.auth).toBe('Bearer lip_e2e');
  expect(asked[0]!.url).toContain('speeds=blitz,rapid,classical&ratings=1600,1800,2000,2200,2500');

  // Sorted by popularity instead: c4 among the games, the novelty after them.
  await panel(page).getByRole('combobox', { name: 'Sort' }).selectOption('popularity');
  await expect(rows(page)).toHaveText(['e4', 'd4', 'c4', 'Nf3']);
  // The menu lets go of the keys once an option is picked: ↑ ↓ ← → go on to the moves.
  await expect(panel(page).getByRole('combobox', { name: 'Sort' })).not.toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.move.current')).not.toHaveAttribute('data-path', '');
  await expect(panel(page).getByRole('combobox', { name: 'Sort' })).toHaveValue('popularity');
  await page.keyboard.press('Home');
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', '');
  // The column titles sort too, and the menu follows.
  await panel(page).getByRole('button', { name: 'Eval', exact: true }).click();
  await expect(rows(page)).toHaveText(['e4', 'd4', 'Nf3', 'c4']);
  await expect(panel(page).getByRole('combobox', { name: 'Sort' })).toHaveValue('eval');
  await panel(page).getByRole('button', { name: 'Games', exact: true }).click();
  await expect(rows(page)).toHaveText(['e4', 'd4', 'c4', 'Nf3']);
  await expect(panel(page).getByRole('combobox', { name: 'Sort' })).toHaveValue('popularity');

  // A click on d4 plays it, as a variation of the chapter.
  await panel(page).locator('.ex-row', { hasText: 'd4' }).first().click();
  await expect(page.locator('.move.current')).toHaveText(/d4/);

  // Off: no panel, remembered after a reload.
  await studyMenu(page, 'Explorer');
  await expect(panel(page)).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.notation')).toBeVisible();
  await expect(panel(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await expect(page.getByRole('menuitemcheckbox', { name: 'Explorer' })).toHaveAttribute('aria-checked', 'false');
  await page.keyboard.press('Escape');
});

test('ChessDB’s best line here only 4 plies deep: every eval shallow, said in its title and in the settings', async ({ page }) => {
  const fake = await setUp(page);
  fake.lines.set(START, 4);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf`);
  await expect(rows(page)).toHaveText(['e4', 'd4', 'Nf3', 'c4']);
  await expect(panel(page).locator('.ex-eval.shallow')).toHaveCount(3);
  await expect(panel(page).locator('.ex-row', { hasText: 'e4' }).first().locator('.ex-eval')).toHaveAttribute('title', /^Shallow: ChessDB’s best line here is only 4 plies deep/);
  await expect(panel(page).locator('.ex-row', { hasText: 'c4' }).locator('.ex-eval')).toHaveText('?');
  await panel(page).getByRole('button', { name: 'Explorer settings' }).click();
  await expect(page.getByText(/is shallow: ChessDB’s best line from the position is under ten plies/)).toBeVisible();
});

test('no games here: ChessDB’s moves are the rows, said above them; with ChessDB not knowing it either, that is said', async ({ page }) => {
  const fake = await setUp(page);
  // After 1. e4 c5 2. Nf3: no games; ChessDB knows two moves.
  const afterNf3 = 'rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq -';
  fake.evals.set(afterNf3, [
    ['d6', -30],
    ['Nc6', -25],
  ]);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf?at=e4,c5,Nf3`);
  await expect(rows(page)).toHaveText(['Nc6', 'd6']);
  await expect(panel(page).locator('.explorer-note')).toHaveText('No games here: ChessDB’s moves.');
  await expect(panel(page).locator('.ex-row.novelty')).toHaveCount(2);
  // After 2... d6: neither has anything.
  await page.locator('.move[data-path="e4 c5 Nf3 d6"]').click();
  await expect(panel(page).locator('.explorer-note')).toHaveText('No games here, and ChessDB doesn’t know this position.');
  await expect(rows(page)).toHaveCount(0);
});

test('tabs: Lichess, Masters and Study (§5.162); Masters asks Lichess’s masters with no filter; no ChessDB tab', async ({ page }) => {
  const fake = await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf`);
  await expect(rows(page)).toHaveText(['e4', 'd4', 'Nf3', 'c4']);
  await expect(panel(page).getByRole('tab')).toHaveText(['Lichess', 'Masters', 'Study']);
  await panel(page).getByRole('tab', { name: 'Masters' }).click();
  await expect.poll(() => fake.requests.some((r) => r.url.startsWith('https://explorer.lichess.org/masters?fen='))).toBe(true);
  expect(fake.requests.find((r) => r.url.includes('/masters'))!.url).not.toContain('speeds=');
});

test('the panel keeps its height between positions, and its handle resizes it, kept after a reload', async ({ page, isMobile }) => {
  // The handle is the panel's under 1150px; on the stage the explorer fills the left side (option B).
  if (!isMobile) await page.setViewportSize({ width: 1100, height: 720 });
  await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf`);
  await expect(rows(page)).toHaveText(['e4', 'd4', 'Nf3', 'c4']);
  const height = async () => Math.round((await panel(page).boundingBox())!.height);
  const before = await height();
  // Half the panel, less the engine's bar (§5.31): about 220 px on this 720 px tall screen.
  expect(before).toBeGreaterThanOrEqual(200);
  // Moving on: the same height while the next position is asked, and once it has answered.
  await page.getByRole('button', { name: 'Next move' }).click();
  expect(await height()).toBe(before);
  await page.getByRole('button', { name: 'Next move' }).click();
  await expect(rows(page)).toHaveText(['Nf3', 'c3']);
  expect(await height()).toBe(before);
  // Dragged down by 60 px: 60 px shorter (up makes it taller, as far as the notation leaves room).
  const grip = panel(page).getByRole('separator', { name: 'Explorer height' });
  await grip.scrollIntoViewIfNeeded();
  const g = (await grip.boundingBox())!;
  const x = g.x + g.width / 2;
  const y = g.y + g.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 30, { steps: 3 });
  await page.mouse.move(x, y + 60, { steps: 3 });
  await page.mouse.up();
  await expect.poll(height).toBe(before - 60);
  await page.reload();
  await expect(rows(page)).not.toHaveCount(0);
  expect(await height()).toBe(before - 60);
  // The arrow keys too; a double-click goes back to the default.
  await grip.focus();
  await page.keyboard.press('ArrowUp');
  await expect.poll(height).toBe(before - 36);
  await grip.dblclick();
  await expect(panel(page)).not.toHaveAttribute('style', /--ex-height/);
  if (isMobile) return;
  // On the stage: left of the board, as tall as its side allows, with no handle.
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(page.locator('.cv-side .explorer')).toBeVisible();
  await expect(grip).toBeHidden();
  const side = (await page.locator('.cv-side').boundingBox())!;
  const box = (await panel(page).boundingBox())!;
  expect(Math.round(box.y + box.height)).toBe(Math.round(side.y + side.height));
});

test('a move other repertoire chapters play is marked, and its list opens the other chapter there', async ({ page }) => {
  await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf`);
  await page.locator('.move[data-path="e4 c5"]').click({ position: { x: 6, y: 8 } });
  await expect(rows(page)).toHaveText(['Nf3', 'c3']);
  // The chapter plays Nf3 here; the Alapin plays c3.
  await expect(panel(page).locator('.ex-row', { hasText: 'Nf3' })).toHaveClass(/covered/);
  const mark = panel(page).locator('.ex-row', { hasText: 'c3' }).locator('.ex-rep');
  await expect(mark).toHaveText('1');
  await mark.click();
  await page.getByRole('menuitem', { name: /Alapin/ }).click();
  await expect(page).toHaveURL(/#\/study\/Rep0Najd\/Ch2Alapn/);
  await expect(page.locator('.move.current')).toHaveText(/c3/);
});

test('a move whose position the chapter reaches by another order is covered, marked ⇄, and its mark leads there', async ({ page }) => {
  // 1. Nf3 c5, where 2. e4 isn't played but reaches the main line's 1. e4 c5 2. Nf3.
  await setUp(page, { edit: (pgn) => pgn.replace('1. e4 c5', '1. e4 (1. Nf3 c5) 1... c5') });
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf`);
  await page.locator('.move[data-path="Nf3 c5"]').click({ position: { x: 6, y: 8 } });
  await expect(rows(page)).toHaveText(['c4', 'e4']);
  const e4 = panel(page).locator('.ex-row', { hasText: 'e4' });
  await expect(e4).toHaveClass(/covered/);
  await expect(e4).toHaveClass(/transposed/);
  await expect(panel(page).locator('.ex-row', { hasText: 'c4' })).not.toHaveClass(/covered/);
  await e4.locator('.ex-tr').click();
  await page.getByRole('menuitem', { name: '1. e4 c5 2. Nf3' }).click();
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3');
});

test('no Lichess login: the games tab says so and offers it, with ChessDB’s moves under it', async ({ page }) => {
  const fake = await setUp(page, { login: false });
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf`);
  await expect(panel(page).getByText(/needs a Lichess login/)).toBeVisible();
  await expect(panel(page).getByRole('button', { name: 'Log in with Lichess' })).toBeVisible();
  expect(fake.requests.filter((r) => r.url.startsWith('https://explorer.lichess.org'))).toHaveLength(0);
  await expect(rows(page)).toHaveText(['e4', 'd4', 'Nf3']);
  await expect(panel(page).locator('.ex-count')).toHaveCount(0);
});

test('Lichess asks to slow down: the panel says it waits', async ({ page }) => {
  const fake = await setUp(page);
  fake.refuse.push(429);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf`);
  await expect(panel(page).getByText(/Lichess asked to slow down/)).toBeVisible();
});

test('the settings: the filter changed is what Lichess is asked', async ({ page }) => {
  const fake = await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf`);
  await expect(rows(page)).toHaveText(['e4', 'd4', 'Nf3', 'c4']);
  await panel(page).getByRole('button', { name: 'Explorer settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Explorer settings' });
  await expect(dialog.locator('.explorer-stats')).toContainText('This tab: 1 Lichess requests (0 refused for speed)');
  await dialog.getByRole('button', { name: 'Bullet' }).click();
  await dialog.getByRole('button', { name: '1600' }).click();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => fake.requests.filter((r) => r.url.startsWith('https://explorer.lichess.org/lichess')).at(-1)?.url).toContain('speeds=blitz,rapid,classical,bullet&ratings=1800,2000,2200,2500');
  // The panel fits the screen (the phone's included).
  const wide = await page.evaluate(() => [...document.querySelectorAll('.explorer, .explorer *')].filter((e) => e.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5).map((e) => `${e.tagName}.${e.className} ${Math.round(e.getBoundingClientRect().right)}`).slice(0, 8));
  expect(wide).toEqual([]);
});

const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -';
const AFTER_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -';

test('the Practical column on the chapter’s moves: rows by rounds, green, a click, a long-press, the prepared bars', async ({ page }) => {
  const fake = await setUp(page);
  // After 1. e4, Black's move (the chapter is Black's): c5 and e5 picked, b6 (under 2%, no eval) not.
  fake.games.set(AFTER_E4, [
    { san: 'c5', white: 250, draws: 150, black: 200, averageRating: 1950 },
    { san: 'e5', white: 120, draws: 100, black: 80, averageRating: 1990 },
    { san: 'b6', white: 3, draws: 1, black: 1 },
  ]);
  fake.evals.set(AFTER_E4, [
    ['c5', -25],
    ['e5', -30],
  ]);
  // c5's players 50 below their opponents (the replies' ratings after it); none after e5.
  fake.games.set(AFTER_C5, [
    { san: 'Nf3', white: 50, draws: 30, black: 20, averageRating: 2000 },
    { san: 'c3', white: 20, draws: 20, black: 10, averageRating: 2000 },
  ]);
  fake.games.set(AFTER_E5, [{ san: 'Nf3', white: 150, draws: 100, black: 50 }]);
  fake.evals.set(AFTER_E5, [['Nf3', 40]]);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf`);
  await expect(rows(page)).toHaveText(['e4', 'd4', 'Nf3', 'c4']);
  // White's move here: no values, since the chapter is Black's.
  await expect(panel(page).locator('.ex-row .ex-prac').first()).toHaveText('');
  await page.locator('.move[data-path="e4"]').click({ position: { x: 6, y: 8 } });
  await expect(rows(page)).toHaveText(['c5', 'e5', 'b6']);
  const cell = (san: string) => panel(page).locator('.ex-row', { has: page.locator('.ex-san', { hasText: new RegExp(`^${san}$`) }) }).locator('.ex-prac');
  await expect(cell('c5')).toHaveText(/^\d+%$/);
  await expect(cell('e5')).toHaveText(/^\d+%$/);
  await expect(panel(page).locator('.ex-prac.best')).toHaveCount(1);
  await expect(cell('c5')).toHaveAttribute('title', /^Practical \d+%/);
  // b6 wasn't picked: a click computes it (too few games: –), without playing the move.
  await expect(cell('b6')).toHaveText('');
  await cell('b6').click();
  await expect(cell('b6')).toHaveText('–');
  await expect(page.locator('.move.current')).toHaveText(/e4/);
  // A tap on a value shows its details under the table.
  await cell('c5').click();
  await expect(panel(page).getByRole('status', { name: 'Practical: c5' })).toContainText(/Practical \d+%/);
  // A right-click (a long-press on the phone) leaves e5 out; again brings it back.
  await cell('e5').click({ button: 'right' });
  await expect(cell('e5')).toHaveText('×');
  await cell('e5').click({ button: 'right' });
  await expect(cell('e5')).toHaveText(/^\d+%$/);
  // The Score header switches the bars to the results at equal ratings, then to the prepared split,
  // itself at equal ratings where the games after the move have ratings (§5.126).
  await panel(page).getByRole('button', { name: 'Score' }).click();
  await panel(page).getByRole('button', { name: 'Equal Elo' }).click();
  await expect(panel(page).getByRole('button', { name: 'Prepared' })).toBeVisible();
  await expect(panel(page).locator('.ex-bar.prep')).toHaveCount(2);
  await expect(panel(page).locator('.ex-bar.prep').first()).toHaveAttribute('title', /^Prepared \d+ \/ \d+ \/ \d+/);
  const bar = (san: string) => panel(page).locator('.ex-row', { has: page.locator('.ex-san', { hasText: new RegExp(`^${san}$`) }) }).locator('.ex-bar');
  await expect(bar('c5')).toHaveAttribute('title', /At equal ratings: \d+% \(\d+% before\)\. The move’s players averaged 1950, their opponents 2000 \(−50\)/);
  await expect(bar('e5')).toHaveAttribute('title', /Not at equal ratings: no rated games after this move/);
  // Lichess's data, with the token, for the search too.
  expect(fake.requests.filter((r) => r.url.includes(encodeURIComponent('4p3/4P3')) && r.url.startsWith('https://explorer.lichess.org/lichess')).length).toBeGreaterThan(0);
});

const AFTER_D4 = 'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq -';

test('Equal Elo: each row’s results with its players’ rating gap taken out, from the replies after it; sorted by it; kept', async ({ page }) => {
  const fake = await setUp(page);
  // e4's players averaged 2101 against 2033 after it: 67% in the games, 60% at equal ratings on
  // Lichess's curve (0.72 of Elo's slope at 2000). d4's, 1980 against 2030: 60%, then 65%. Nothing
  // rated after c4.
  fake.games.set(START, [
    { san: 'e4', white: 300, draws: 200, black: 100, averageRating: 2101 },
    { san: 'd4', white: 120, draws: 120, black: 60, averageRating: 1980 },
    { san: 'c4', white: 40, draws: 40, black: 20, averageRating: 2050 },
  ]);
  fake.games.set(AFTER_E4, [
    { san: 'c5', white: 250, draws: 150, black: 0, averageRating: 2050 },
    { san: 'e5', white: 100, draws: 50, black: 50, averageRating: 2000 },
  ]);
  fake.games.set(AFTER_D4, [{ san: 'Nf6', white: 120, draws: 120, black: 60, averageRating: 2030 }]);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf`);
  await expect(rows(page)).toHaveText(['e4', 'd4', 'Nf3', 'c4']);
  const bar = (san: string) => panel(page).locator('.ex-row', { has: page.locator('.ex-san', { hasText: new RegExp(`^${san}$`) }) }).locator('.ex-bar');
  // The games' own scores, each with its 95% margin across the bar: e4 67% ±3 (600 games) is the
  // best; d4, 60% ±4, is below it by more than chance; c4, 60% ±7 over 100 games, can't be told
  // from it, so it is green too.
  await expect(bar('e4')).toHaveAttribute('title', /^Score: 67% for White, ±3 points \(95%\) over 600 games · its players averaged 2101\nGreen: the best score here, but 1 other move can’t be told from it\.$/);
  await expect(bar('d4')).toHaveAttribute('title', /\nBelow the best here \(e4, 67%\) by more than chance\.$/);
  await expect(bar('c4')).toHaveAttribute('title', /^Score: 60% for White, ±7 points \(95%\) over 100 games[^\n]*\nGreen: can’t be told from the best here \(e4, 67%\)/);
  await expect(panel(page).locator('.ex-bar.ex-top')).toHaveCount(2);
  await expect(bar('e4')).toHaveClass(/ex-top/);
  await expect(bar('c4')).toHaveClass(/ex-top/);
  await expect(bar('d4').locator('.ex-ci')).toHaveCount(1);
  // The margin is drawn at the score: 60% ± 4.2 from the left, as a share of the bar's width.
  const [box, ci] = await Promise.all([bar('d4').boundingBox(), bar('d4').locator('.ex-ci').boundingBox()]);
  expect(Math.abs((ci!.x - box!.x) / box!.width - (0.6 - 0.0423))).toBeLessThan(0.02);
  expect(Math.abs(ci!.width / box!.width - 2 * 0.0423)).toBeLessThan(0.02);
  await panel(page).getByRole('button', { name: 'Score' }).click();
  await expect(panel(page).getByRole('button', { name: 'Equal Elo' })).toBeVisible();
  await expect(bar('e4')).toHaveClass(/equal/);
  await expect(bar('e4')).toHaveAttribute('title', /^At equal ratings: 60% for White \(the games: 67%\)\nIts players averaged 2101, their opponents 2033 \(\+68\), which predicts 57% on Lichess’s curve \(0\.72 of Elo’s slope at these ratings\)\./);
  await expect(bar('d4')).toHaveAttribute('title', /^At equal ratings: 65% for White \(the games: 60%\)/);
  // At equal ratings d4 is the best, e4 5 points below with margins of ±4 and ±3: just beyond chance.
  await expect(bar('d4')).toHaveClass(/equal.*ex-top|ex-top.*equal/);
  await expect(bar('e4')).not.toHaveClass(/ex-top/);
  await expect(bar('e4')).toHaveAttribute('title', /\nIts margin: ±3 points \(95%\): the games’ chance and the correction’s\.\nBelow the best here \(d4, 65%\) by more than chance\.$/);
  await expect(bar('c4')).toHaveClass(/prep-raw/);
  await expect(bar('c4').locator('.ex-ci')).toHaveCount(0);
  await expect(bar('c4')).toHaveAttribute('title', /no rated games after this move/);
  // The positions after the moves were asked of the explorer, at the filter, with the token.
  for (const fen of [AFTER_E4, AFTER_D4]) expect(fake.requests.some((r) => r.url.startsWith('https://explorer.lichess.org/lichess') && r.url.includes(encodeURIComponent(fen.split(' ')[0]!)) && r.auth === 'Bearer lip_e2e')).toBe(true);
  // Sorted by score: by the scores at equal ratings (c4 by its games' own), ChessDB's novelty last.
  await panel(page).getByRole('combobox', { name: 'Sort' }).selectOption('score');
  await expect(rows(page)).toHaveText(['d4', 'c4', 'e4', 'Nf3']);
  // Kept on this device; the next click goes to Prepared (the Practical column is on), then back.
  await page.reload();
  await expect(panel(page).getByRole('button', { name: 'Equal Elo' })).toBeVisible();
  await expect(bar('e4')).toHaveClass(/equal/);
  await panel(page).getByRole('button', { name: 'Equal Elo' }).click();
  await panel(page).getByRole('button', { name: 'Prepared' }).click();
  await expect(panel(page).getByRole('button', { name: 'Score' })).toBeVisible();
  await expect(bar('e4')).not.toHaveClass(/equal|prep/);
});

const AFTER_E4_C5_NF3 = 'rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq -';

test('Equal Elo: a position after a move reached mostly by another order takes the opponents from the move that led here, or says why not', async ({ page }) => {
  const fake = await setUp(page);
  // 1.e4's players (1,000 games) averaged 2000; after it, c5 (600 games, 1950) and e5 (400, 2050).
  // The position after 1...c5 has 3,000 games, most by other orders, their White players 2100: its
  // opponents are taken as 2000 + 80% × (1950 − 1990) = 1968, not 2100. The 80%: e5's opponents
  // (known: no other way after it) are 48 above 1.e4's for its players' 60 above the average, and
  // the filter's prior is 0.8.
  fake.games.set(START, [
    { san: 'e4', white: 500, draws: 300, black: 200, averageRating: 2000 },
    { san: 'd4', white: 120, draws: 120, black: 60, averageRating: 1980 },
  ]);
  fake.games.set(AFTER_E4, [
    { san: 'c5', white: 250, draws: 150, black: 200, averageRating: 1950 },
    { san: 'e5', white: 150, draws: 100, black: 150, averageRating: 2050 },
  ]);
  fake.games.set(AFTER_C5, [{ san: 'Nf3', white: 1500, draws: 900, black: 600, averageRating: 2100 }]);
  fake.games.set(AFTER_E5, [{ san: 'Nf3', white: 200, draws: 100, black: 100, averageRating: 2048 }]);
  fake.games.set(AFTER_E4_C5_NF3, [{ san: 'd6', white: 4000, draws: 2000, black: 3000, averageRating: 2000 }]);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf`);
  await expect(rows(page)).toHaveText(['e4', 'd4', 'Nf3']);
  await panel(page).getByRole('button', { name: 'Score' }).click();
  await expect(panel(page).getByRole('button', { name: 'Equal Elo' })).toBeVisible();
  await page.locator('.move[data-path="e4"]').click({ position: { x: 6, y: 8 } });
  await expect(rows(page)).toHaveText(['c5', 'e5']);
  const bar = (san: string) => panel(page).locator('.ex-row', { has: page.locator('.ex-san', { hasText: new RegExp(`^${san}$`) }) }).locator('.ex-bar');
  await expect(bar('c5')).toHaveClass(/equal/);
  await expect(bar('c5')).toHaveAttribute(
    'title',
    [
      'At equal ratings: 48% for Black (the games: 46%)',
      'Its players averaged 1950, their opponents 1968 (−18), which predicts 48% on Lichess’s curve (0.66 of Elo’s slope at these ratings).',
      'The opponents’ rating is estimated: only 20% of the games after this move came through it, the rest by another move order. Taken as 1.e4’s players’ rating here (2000), plus 80% of these players’ −40 against this position’s average (1990): how far opponents follow their players here, fitted to 1 move here whose opponents are known, and the filter.',
      '40 / 25 / 35 after taking that out of the wins and losses · 600 games',
      'Its margin: ±4 points (95%): the games’ chance and the correction’s.',
      'Green: can’t be told from the best here (e5, 50%): the difference is within chance.',
    ].join('\n'),
  );
  await expect(bar('e5')).toHaveAttribute('title', /their opponents 2048 \(\+2\), which predicts 50% on Lichess’s curve \(0\.72 of Elo’s slope at these ratings\)\.\nThe opponents’ rating: the replies after this move\.\n/);
  // After 1...c5 the position itself came mostly by other orders (3,000 games, 600 by 1...c5), so
  // the move that led here can't stand in either: 2.Nf3 keeps the games' own bar, saying why.
  await page.locator('.move[data-path="e4 c5"]').click({ position: { x: 6, y: 8 } });
  await expect(rows(page).first()).toHaveText('Nf3');
  await expect(bar('Nf3')).toHaveClass(/prep-raw/);
  await expect(bar('Nf3')).toHaveAttribute('title', /^Not at equal ratings: most games after this move came by another move order/);
});

test('the local explorer: its address tested, then the Lichess tab answered by it with no login; Masters stays Lichess’s', async ({ page }) => {
  const fake = await setUp(page, { login: false });
  const local = await serveLocalExplorer(fake, new URL(site.url).origin);
  try {
    await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf`);
    await expect(panel(page).getByText(/needs a Lichess login/)).toBeVisible();
    await panel(page).getByRole('button', { name: 'Explorer settings' }).click();
    const dialog = page.getByRole('dialog', { name: 'Explorer settings' });
    // Nothing there first: the test says so.
    await dialog.locator('input[name="local"]').fill('127.0.0.1:1');
    await dialog.getByRole('button', { name: 'Test' }).click();
    await expect(dialog.getByRole('alert')).toContainText('nothing answers at http://127.0.0.1:1');
    await dialog.locator('input[name="local"]').fill(local.address);
    await dialog.getByRole('button', { name: 'Test' }).click();
    await expect(dialog.locator('.local-tested')).toContainText('Answers: lichess_db_standard_rated_2026-09.pgn.zst (made 2026-10-01) · its games: blitz, rapid; ratings 1800, 2000 · 12,345 positions, 67,890 games');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toHaveCount(0);

    // The games tab is the local explorer's, asked with no token.
    await expect(panel(page).getByRole('tab', { name: 'Local' })).toBeVisible();
    await expect(rows(page)).toHaveText(['e4', 'd4', 'Nf3', 'c4']);
    const asked = fake.requests.filter((r) => r.url.startsWith('local /lichess'));
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((r) => r.auth === undefined)).toBe(true);
    expect(asked[0]!.url).toContain('speeds=blitz,rapid,classical');
    expect(fake.requests.filter((r) => r.url.startsWith('https://explorer.lichess.org'))).toHaveLength(0);

    // Masters is Lichess's: it still needs the login.
    await panel(page).getByRole('tab', { name: 'Masters' }).click();
    await expect(panel(page).getByText(/needs a Lichess login/)).toBeVisible();
  } finally {
    await local.close();
  }
});

test('columns hidden in the settings leave the rows, and come back', async ({ page }) => {
  await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf`);
  await expect(rows(page)).toHaveText(['e4', 'd4', 'Nf3', 'c4']);
  const e4 = panel(page).locator('.ex-row', { hasText: 'e4' }).first();
  await expect(e4.locator('.ex-count')).toHaveText('600');
  await panel(page).getByRole('button', { name: 'Explorer settings' }).click();
  let dialog = page.getByRole('dialog', { name: 'Explorer settings' });
  await dialog.getByLabel('Eval', { exact: true }).uncheck();
  await dialog.getByLabel('Games', { exact: true }).uncheck();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(e4.locator('.ex-eval')).toHaveCount(0);
  await expect(e4.locator('.ex-count')).toHaveCount(0);
  await expect(panel(page).locator('.explorer-head .ex-eval')).toHaveCount(0);
  // The share and the bar stay, the header's Games over the share alone; remembered after a reload.
  await expect(e4.locator('.ex-share')).toHaveText('60%');
  await expect(e4.locator('.ex-bar')).toBeVisible();
  await page.reload();
  await expect(rows(page)).toHaveText(['e4', 'd4', 'Nf3', 'c4']);
  await expect(panel(page).locator('.ex-row .ex-eval')).toHaveCount(0);
  await panel(page).getByRole('button', { name: 'Explorer settings' }).click();
  dialog = page.getByRole('dialog', { name: 'Explorer settings' });
  await dialog.getByLabel('Eval', { exact: true }).check();
  await dialog.getByLabel('Games', { exact: true }).check();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(panel(page).locator('.ex-row', { hasText: 'e4' }).first().locator('.ex-eval')).toHaveText('+0.30');
  await expect(panel(page).locator('.ex-row', { hasText: 'e4' }).first().locator('.ex-count')).toHaveText('600');
});

test('the Study tab (§5.162): the study’s moves here from every chapter, with the explorer’s columns, its lines and its chapters; one chapter opened in one click', async ({ page }) => {
  await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf`);
  await expect(rows(page)).toHaveText(['e4', 'd4', 'Nf3', 'c4']);
  await panel(page).getByRole('tab', { name: 'Study' }).click();
  await expect(panel(page).getByRole('tab', { name: 'Study' })).toHaveAttribute('aria-selected', 'true');
  await expect(panel(page).getByRole('tab', { name: 'Lichess' })).toHaveAttribute('aria-selected', 'false');
  // At the start: 1. e4 in both chapters, three lines (the main line's two and the Alapin's).
  const study = panel(page).getByRole('list', { name: 'The study’s moves here' });
  await expect(study.locator('.ex-san')).toHaveText(['e4']);
  const e4 = study.locator('.ex-row').first();
  await expect(e4).toHaveClass(/covered/);
  await expect(e4.locator('.ex-eval')).toHaveText('+0.30');
  await expect(e4.locator('.ex-share')).toHaveText('60%');
  await expect(e4.locator('.ex-lines')).toHaveText('3');
  await e4.locator('.ex-chapters').click();
  await expect(study.locator('.study-tab-chapters button')).toHaveText(['Main line (this chapter)', 'Alapin']);
  // A click on the row plays the move, as the explorer's rows do; then 1... c5.
  await e4.locator('.ex-san').click();
  await page.keyboard.press('ArrowRight');
  // After 1. e4 c5: the main line's 2. Nf3 (two lines) first, the Alapin's 2. c3 (one) after it.
  await expect(study.locator('.ex-san')).toHaveText(['Nf3', 'c3']);
  await expect(study.locator('.ex-row').nth(0).locator('.ex-lines')).toHaveText('2');
  await expect(study.locator('.ex-row').nth(0).locator('.ex-eval')).toHaveText('+0.33');
  await expect(study.locator('.ex-row').nth(1)).not.toHaveClass(/covered/);
  // One chapter: its name, and a click opens it at the move.
  await expect(study.locator('.ex-row').nth(1).locator('.ex-chapters')).toHaveText('Alapin');
  await study.locator('.ex-row').nth(1).locator('.ex-chapters').click();
  await expect(page).toHaveURL(/#\/study\/Rep0Najd\/Ch2Alapn/);
  await expect(page.locator('.move.current')).toHaveText(/c3/);
  // The tab is kept: after 2. c3, the Alapin's 2... Nf6.
  await expect(study.locator('.ex-san')).toHaveText(['Nf6']);
  // Back to the games: the explorer's own rows.
  await panel(page).getByRole('tab', { name: 'Lichess' }).click();
  await expect(panel(page).getByRole('list', { name: 'The study’s moves here' })).toHaveCount(0);
});

// The same tab on the analysis board (§5.165), where no study is open: the whole repertoire's
// moves at the board's position, each chapter named with its study and opened there at the move.
// Control run on 2026-11-11: with the analysis board given the Study tab as before, the test
// fails at the tab's name ("Repertoire" not found; the tab read "The study plays nothing here.").
test('on the analysis board the tab is the repertoire’s: its moves here in every study and chapter, one opened at the move', async ({ page }) => {
  await setUp(page);
  await page.goto(`${site.url}#/analysis`);
  await expect(panel(page).getByRole('tab')).toHaveText(['Lichess', 'Masters', 'Repertoire']);
  await panel(page).getByRole('tab', { name: 'Repertoire' }).click();
  await expect(panel(page).getByRole('tab', { name: 'Repertoire' })).toHaveAttribute('aria-selected', 'true');
  // At the start: 1. e4, three lines in the repertoire's two chapters, each named with its study.
  const rep = panel(page).getByRole('list', { name: 'The repertoire’s moves here' });
  await expect(rep.locator('.ex-san')).toHaveText(['e4']);
  const e4 = rep.locator('.ex-row').first();
  await expect(e4.locator('.ex-lines')).toHaveText('3');
  await expect(e4.locator('.ex-eval')).toHaveText('+0.30');
  // Nothing is played on the board yet: no move of the repertoire's is the board's own.
  await expect(e4).not.toHaveClass(/covered/);
  await e4.locator('.ex-chapters').click();
  await expect(rep.locator('.study-tab-chapters button')).toHaveText(['Test repertoire · Main line', 'Test repertoire · Alapin']);
  // The row plays the move on the board; a move the repertoire doesn't have says so.
  await e4.locator('.ex-san').click();
  await expect(page.locator('.move.current')).toHaveText(/e4/);
  await expect(rep.locator('.ex-san')).toHaveText(['c5']);
  await page.goto(`${site.url}#/analysis?line=e4,e5`);
  await expect(panel(page).getByTestId('study-tab-none')).toHaveText('Your repertoire plays nothing here.');
  // After 1. e4 c5: the main line's 2. Nf3 (two lines), then the Alapin's 2. c3, which opens its
  // chapter at the move.
  await page.goto(`${site.url}#/analysis?line=e4,c5`);
  await expect(rep.locator('.ex-san')).toHaveText(['Nf3', 'c3']);
  await expect(rep.locator('.ex-row').nth(0).locator('.ex-lines')).toHaveText('2');
  await expect(rep.locator('.ex-row').nth(1).locator('.ex-chapters')).toHaveText('Test repertoire · Alapin');
  await rep.locator('.ex-row').nth(1).locator('.ex-chapters').click();
  await expect(page).toHaveURL(/#\/study\/Rep0Najd\/Ch2Alapn/);
  await expect(page.locator('.move.current')).toHaveText(/c3/);
  // In the study the tab is the study's again.
  await expect(panel(page).getByRole('tab')).toHaveText(['Lichess', 'Masters', 'Study']);
  await expect(panel(page).getByRole('list', { name: 'The study’s moves here' }).locator('.ex-san')).toHaveText(['Nf6']);
});

test('a comment’s line previewed: the explorer follows its moves, marks its transpositions, plays nothing there, and comes back (the owner, 2026-11-26, 2026-12-11)', async ({ page }) => {
  await setUp(page, { edit: (pgn) => pgn.replace('1. e4 c5', '1. e4 { Or (1. Nf3 c5 2. c4) } 1... c5') });
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf?at=e4,c5`);
  await expect(rows(page)).toHaveText(['Nf3', 'c3']);
  const written = page.locator('.notation .comment', { hasText: 'Or' });
  await expect(written.locator('.comment-line')).toHaveText('(1. Nf3)');
  await written.locator('.line-move', { hasText: 'Nf3' }).click();
  await written.locator('.line-move', { hasText: 'c5' }).click();
  const bar = page.getByRole('group', { name: 'Line from the comment' });
  await expect(bar).toContainText('From the comment: Nf3 c5');
  // After 1. Nf3 c5: its rows, and a click plays nothing. 2. e4 reaches the chapter's 1. e4 c5 2. Nf3:
  // covered and marked ⇄, as on the chapter's own moves (the owner, 2026-12-11); c4 is not.
  await expect(rows(page)).toHaveText(['c4', 'e4']);
  const e4 = panel(page).locator('.ex-row', { hasText: 'e4' });
  await expect(e4).toHaveClass(/covered/);
  await expect(e4).toHaveClass(/transposed/);
  await expect(panel(page).locator('.ex-row.covered')).toHaveCount(1);
  const moves = await page.locator('.notation .move').count();
  await panel(page).locator('.ex-row', { hasText: 'c4' }).first().click();
  await expect(bar).toContainText('From the comment: Nf3 c5');
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4');
  await expect(page.locator('.notation .move')).toHaveCount(moves);
  // Back to the board's move, then its start: the chapter's rows again, e4 covered.
  await page.keyboard.press('Escape');
  await expect(bar).toHaveCount(0);
  await page.keyboard.press('Home');
  await expect(rows(page)).toHaveText(['e4', 'd4', 'Nf3', 'c4']);
  await expect(panel(page).locator('.ex-row', { hasText: 'e4' }).first()).toHaveClass(/covered/);
});

test('a clickable line being written: a move whose position the chapter reaches is covered and marked ⇄, and its mark leads there (the owner, 2026-12-11)', async ({ page }) => {
  await setUp(page, { edit: (pgn) => pgn.replace('1. e4 c5', '1. e4 (1. Nf3) 1... c5') });
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf?at=Nf3`);
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'Nf3');
  await openMoveMenu(page, 'Nf3');
  await page.getByRole('menuitem', { name: 'Start a clickable line' }).click();
  // The chapter is Black's, seen from Black's side.
  await clickSquare(page, 'c7', 'black');
  await clickSquare(page, 'c5', 'black');
  await expect(page.getByRole('group', { name: 'Line from the comment' })).toContainText('From the comment: c5');
  await expect(rows(page)).toHaveText(['c4', 'e4']);
  const e4 = panel(page).locator('.ex-row', { hasText: 'e4' });
  await expect(e4).toHaveClass(/covered/);
  await expect(e4).toHaveClass(/transposed/);
  await expect(panel(page).locator('.ex-row', { hasText: 'c4' })).not.toHaveClass(/covered/);
  await e4.locator('.ex-tr').click();
  await page.getByRole('menuitem', { name: '1. e4 c5 2. Nf3' }).click();
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3');
});

test('a position shown, then reached again by another order: its kept answer is shown there too (the owner, 2026-11-29)', async ({ page }) => {
  await setUp(page);
  await page.goto(`${site.url}#/analysis`);
  const live = panel(page).locator('.explorer-rows:not(.stale) .ex-row .ex-san');
  await expect(live).toHaveText(['e4', 'd4', 'Nf3', 'c4']);
  // The start again at move 3 (other move counters, the same position): its rows, not the last
  // position's faded while it waits for an answer that was kept.
  await page.goto(`${site.url}#/analysis?line=Nf3,Nf6,Ng1,Ng8`);
  await expect(page.locator('.move.current')).toHaveText(/Ng8/);
  await expect(live).toHaveText(['e4', 'd4', 'Nf3', 'c4']);
  await expect(panel(page).locator('.explorer-rows.stale')).toHaveCount(0);
});
