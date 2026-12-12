// The Read and Interactive views (PLAN.md §5.10), on a desktop viewport and an emulated phone,
// with the fake GitHub holding the fixture repertoire (Main line: 1. e4 c5 2. Nf3 d6 (2... Nc6
// 3. d4) 3. d4 cxd4, a comment on 2. Nf3). A line read through from the chapter view and back; a
// line played with one wrong move and the other line's move, which the walk follows; nothing
// recorded. Then the transposition badges and copy continuation (§5.11).
import { test, expect, type Page } from '@playwright/test';
import type { FakeGit } from '../support/fakeGit.ts';
import { REPO, TOKEN } from '../support/syncWorld.ts';
import { clickSquare, comment, openMoveMenu, studyMenu } from './board.ts';
import { serveGithub, world } from './github.ts';
import { serveSite, type SiteServer } from './server.ts';

/** The trainer asks for a move: the feedback line says nothing for it (§5.17), so the phase tells. */
const asked = (page: Page) => expect(page.locator('.train-grid')).toHaveAttribute('data-phase', 'ask');

let site: SiteServer;
test.beforeAll(async () => {
  site = await serveSite();
});
test.afterAll(async () => {
  await site.close();
});

async function setUp(page: Page): Promise<FakeGit> {
  const { git, github } = world();
  await page.clock.install({ time: new Date('2026-12-01T10:00:00Z') });
  await serveGithub(page, github);
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  return git;
}

/** A view opened from the move menu at the move shown (the ⋯ button: the big buttons are gone). */
async function fromMenu(page: Page, name: string) {
  await openMoveMenu(page);
  await page.getByRole('menuitem', { name }).click();
}

/** The Read view of the line through the move shown (no longer in the move menu since §5.90; training opens it). */
async function readFromHere(page: Page) {
  const path = await page.locator('.notation .move.current').getAttribute('data-path');
  const [, sid, cid] = /#\/study\/([^/]+)\/([^/?]+)/.exec(page.url())!;
  await page.evaluate((h) => (location.hash = h), `#/read/${sid}/${cid}?at=${path!.split(' ').join(',')}`);
}

/** Progress files this device wrote (the fixture's devices excluded). */
const ownProgress = (git: FakeGit) => [...git.textsOf().keys()].filter((p) => p.startsWith('progress/') && !p.startsWith('progress/Desktop1/') && !p.startsWith('progress/Phone001/'));

test('read: a line stepped through with its comments, then back to the chapter at the move', async ({ page, isMobile }) => {
  await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf`);
  await page.locator('.move[data-path="e4"]').click({ position: { x: 6, y: 8 } }); // the move, not its +1
  await readFromHere(page);
  await expect(page).toHaveURL(/#\/read\/Rep0Najd\/Ch1Najdf\?at=e4$/);
  await expect(page.locator('.study-title')).toHaveText('Read · Main line');
  const move = page.locator('.read-move');
  await expect(move).toContainText('1. e4');
  await expect(move).toContainText('1 / 6');

  const next = async () => (isMobile ? page.getByRole('button', { name: 'Next move' }).click() : page.keyboard.press('ArrowRight'));
  await next();
  await next();
  await expect(move).toContainText('2. Nf3');
  await expect(page.locator('.read-comments')).toHaveText('A made-up comment');
  await next();
  await expect(move).toContainText('2... d6');
  await expect(page.locator('.read-comments')).toHaveText('No comment.');
  await page.getByRole('button', { name: 'End of the line' }).click();
  await expect(move).toContainText('3... cxd4');
  await expect(page.getByRole('button', { name: 'Next move' })).toBeDisabled();
  // A move of the line picked from the list.
  await page.locator('.read-step', { hasText: 'Nf3' }).click();
  await expect(move).toContainText('2. Nf3');
  // Analyse (the owner's request, 2026-10-16): the board at the move read, and back to it.
  await page.getByRole('button', { name: 'Analyse', exact: true }).click();
  await expect(page).toHaveURL(/#\/analysis\?.*line=e4,c5,Nf3,d6,d4,cxd4&show=3&.*back=/);
  await expect(page.locator('.notation .move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3');
  await page.getByRole('button', { name: '← Back to the line' }).click();
  await expect(page).toHaveURL(/#\/read\/Rep0Najd\/Ch1Najdf\?at=e4&from=3$/);
  await expect(move).toContainText('2. Nf3');

  if (isMobile) await page.getByRole('button', { name: 'Edit' }).click();
  else await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/#\/study\/Rep0Najd\/Ch1Najdf\?at=e4,c5,Nf3$/);
  await expect(page.locator('.move.current')).toHaveText('Nf3');

  // From a variation's move, the line goes through it.
  await page.locator('.move[data-path="e4 c5 Nf3 Nc6"]').click();
  await readFromHere(page);
  await expect(move).toContainText('2... Nc6');
  await expect(move).toContainText('4 / 5');
});

test('play: every own move asked, a wrong move taken back, the other line followed, nothing recorded', async ({ page }) => {
  const git = await setUp(page);
  const before = ownProgress(git).map((p) => git.textsOf().get(p));
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf`);
  await fromMenu(page, 'Quiz from here');
  await expect(page).toHaveURL(/#\/play\/Rep0Najd\/Ch1Najdf$/);
  await expect(page.locator('.study-title')).toHaveText('Play · Main line');
  await expect(page.locator('.cg-wrap')).toHaveClass(/orientation-black/);
  const feedback = page.locator('.train-feedback');
  const play = async (from: string, to: string) => {
    await clickSquare(page, from, 'black');
    await clickSquare(page, to, 'black');
  };

  // 1. e4 by the opponent; 1... c5 asked even though it isn't due. A wrong move goes back.
  await asked(page);
  await play('e7', 'e5');
  await expect(feedback).toHaveText('Not in your repertoire: try again');
  await play('c7', 'c5');
  // 2... d6 is suspended in the training data, and asked here all the same. 2... Nc6 is the
  // other line's move: right, and the walk follows it to 3. d4.
  await asked(page);
  await expect(page.locator('.train-line')).toContainText('1. e4 c5 2. Nf3');
  await play('b8', 'c6');
  await expect(page.getByRole('region', { name: 'Session done' })).toContainText('2 moves, 1 right first time');
  await expect(page.getByRole('button', { name: 'Skip line' })).toHaveCount(0);

  // Nothing reaches the data repo.
  await page.locator('.chip').click();
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  expect(ownProgress(git).map((p) => git.textsOf().get(p))).toEqual(before);

  // Back to the chapter at the line's last move.
  await page.getByRole('button', { name: 'Back to the chapter' }).click();
  await expect(page).toHaveURL(/#\/study\/Rep0Najd\/Ch1Najdf\?at=e4,c5,Nf3,Nc6,d4$/);
});

test('quiz from the move menu, from the move shown; read the line from the end', async ({ page, isMobile }) => {
  await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf?at=e4,c5,Nf3`);
  await expect(page.locator('.move.current')).toHaveText('Nf3');
  const nf3 = page.locator('.move[data-path="e4 c5 Nf3"]');
  if (isMobile) await openMoveMenu(page);
  else await nf3.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Quiz from here' }).click();
  await expect(page).toHaveURL(/#\/play\/Rep0Najd\/Ch1Najdf\?at=e4,c5,Nf3$/);
  const feedback = page.locator('.train-feedback');
  await asked(page);
  await page.getByRole('button', { name: 'Hint' }).click();
  await expect(feedback).toHaveText('Play d6');
  await clickSquare(page, 'd7', 'black');
  await clickSquare(page, 'd6', 'black');
  await asked(page);
  await clickSquare(page, 'c5', 'black');
  await clickSquare(page, 'd4', 'black');
  await expect(page.getByRole('region', { name: 'Session done' })).toContainText('2 moves, 1 right first time');
  await page.getByRole('button', { name: 'Read the line' }).click();
  await expect(page.locator('.read-move')).toContainText('2. Nf3');
  await page.getByRole('button', { name: 'Quiz from here' }).click();
  await expect(page).toHaveURL(/#\/play\/Rep0Najd\/Ch1Najdf\?at=e4,c5,Nf3$/);
});

test('where the line branches, stepping on opens the list of moves: chosen with ↑ ↓ and →, or by a tap', async ({ page, isMobile }) => {
  await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf?at=e4,c5,Nf3`);
  await expect(page.locator('.move.current')).toHaveText('Nf3');
  const list = page.getByRole('listbox', { name: 'Choose the line' });
  const current = page.locator('.move.current');
  if (isMobile) {
    await page.getByRole('button', { name: 'Next move' }).click();
    await expect(list.getByRole('option')).toHaveText(['2...d6', '2...Nc6']);
    await list.getByRole('option', { name: '2...Nc6' }).click();
    await expect(list).toHaveCount(0);
    await expect(current).toHaveAttribute('data-path', 'e4 c5 Nf3 Nc6');
    // ▶ again on the list goes along the move chosen: the main line's first.
    await page.getByRole('button', { name: 'Previous move' }).click();
    await page.getByRole('button', { name: 'Next move' }).click();
    await expect(list).toBeVisible();
    await page.getByRole('button', { name: 'Next move' }).click();
    await expect(current).toHaveAttribute('data-path', 'e4 c5 Nf3 d6');
    return;
  }
  await page.keyboard.press('ArrowRight');
  await expect(list.getByRole('option')).toHaveText(['2...d6', '2...Nc6']);
  await expect(list.getByRole('option', { selected: true })).toHaveText('2...d6');
  await expect(current).toHaveAttribute('data-path', 'e4 c5 Nf3');
  await page.keyboard.press('ArrowDown');
  await expect(list.getByRole('option', { selected: true })).toHaveText('2...Nc6');
  await page.keyboard.press('ArrowRight');
  await expect(list).toHaveCount(0);
  await expect(current).toHaveAttribute('data-path', 'e4 c5 Nf3 Nc6');
  // No branch: → steps on as before.
  await page.keyboard.press('ArrowRight');
  await expect(current).toHaveAttribute('data-path', 'e4 c5 Nf3 Nc6 d4');
  // Escape and ← close the list where it stands; Enter goes along the main line.
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowRight');
  await expect(list).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(list).toHaveCount(0);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowLeft');
  await expect(list).toHaveCount(0);
  await expect(current).toHaveAttribute('data-path', 'e4 c5 Nf3');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(current).toHaveAttribute('data-path', 'e4 c5 Nf3 d6');
});

test('transposition badges: a new move order shows ⇄1 both ways and leads to the other; +1 leads to the other chapter', async ({ page, isMobile }) => {
  await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf`);
  await expect(page.locator('.notation')).toBeVisible();
  // 1. e4 is reached in the Alapin chapter too: a small +1, no ⇄.
  const e4 = page.locator('.move[data-path="e4"]');
  await expect(e4.locator('.xref')).toHaveText('+1');
  await expect(e4.locator('.badge')).toHaveCount(0);

  // A new variation from the start, 1. Nf3 c5 2. e4, reaches 1. e4 c5 2. Nf3's position.
  await page.locator('.move.start').click();
  for (const [from, to] of [['g1', 'f3'], ['c7', 'c5'], ['e2', 'e4']] as const) {
    await clickSquare(page, from, 'black');
    await clickSquare(page, to, 'black');
  }
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'Nf3 c5 e4');
  await expect(page.locator('.move[data-path="Nf3 c5 e4"] .badge')).toHaveText('⇄1');
  await expect(page.locator('.move[data-path="e4 c5 Nf3"] .badge')).toHaveText('⇄1');

  await page.locator('.move[data-path="Nf3 c5 e4"] .badges').click();
  const list = page.getByRole('menu', { name: 'Same position' });
  await expect(list.getByRole('menuitem')).toHaveText(['1. e4 c5 2. Nf3']);
  await list.getByRole('menuitem').click();
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3');
  await expect(list).toHaveCount(0);

  // The +1 on 1... c5 opens the Alapin at its 1... c5.
  await page.locator('.move[data-path="e4 c5"] .badges').click();
  await expect(list.getByRole('menuitem')).toHaveText(['Test repertoire · Alapin: 1. e4 c5']);
  if (!isMobile) {
    // The list takes the focus once it is placed, an effect after its items render.
    await expect(list.getByRole('menuitem')).toBeFocused();
    await page.keyboard.press('Enter');
  } else await list.getByRole('menuitem').click();
  await expect(page).toHaveURL(/#\/study\/Rep0Najd\/Ch2Alapn\?at=e4,c5$/);
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5');
});

test('copy continuation: from the variation’s first move to the end of its line', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'clipboard permissions are Chromium-only here');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf?at=e4,c5,Nf3,Nc6`);
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 Nc6');
  await openMoveMenu(page);
  await page.getByRole('menuitem', { name: 'Copy continuation' }).click();
  await expect(page.locator('.cv-board .feedback')).toHaveText('Continuation copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('2... Nc6 3. d4');
  // On the main line after the fork: from the main line's move at the fork.
  await page.locator('.move[data-path="e4 c5 Nf3 d6 d4 cxd4"]').click();
  await openMoveMenu(page);
  await page.getByRole('menuitem', { name: 'Copy continuation' }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('2... d6 3. d4 cxd4');
});

test('copy branch as PGN: the line to the move and every variation after it', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'clipboard permissions are Chromium-only here');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf?at=e4,c5,Nf3`);
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3');
  await openMoveMenu(page);
  await page.getByRole('menuitem', { name: 'Copy branch as PGN' }).click();
  await expect(page.locator('.cv-board .feedback')).toHaveText('Branch copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^1\. e4 c5 2\. Nf3 .*\(2\.\.\. Nc6 3\. d4\)/);
});

test('copy FEN: the board’s position from the ☰ menu (the owner’s request, 2026-10-08)', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'clipboard permissions are Chromium-only here');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf?at=e4,c5`);
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5');
  const after = 'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
  await studyMenu(page, 'Copy FEN');
  await expect(page.locator('.cv-board .feedback')).toHaveText('FEN copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(after);
  // The move menu has no Copy FEN since §5.90: the ☰ menu's copies the move shown.
  await page.locator('.move[data-path="e4 c5 Nf3"]').click();
  await studyMenu(page, 'Copy FEN');
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2');
  // The analysis board copies the position shown, not its start.
  await page.goto(`${site.url}#/analysis?fen=${encodeURIComponent(after)}`);
  await clickSquare(page, 'g1', 'white');
  await clickSquare(page, 'f3', 'white');
  await studyMenu(page, 'Copy FEN');
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2');
});

test('export PGN: the ☰ menu downloads the open chapter as its file, an edit not yet synced included', async ({ page }) => {
  const git = await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf?at=e4,c5`);
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5');
  const stored = git.textsOf().get('studies/Rep0Najd/Ch1Najdf.pgn')!;
  const first = page.waitForEvent('download');
  await studyMenu(page, 'Export PGN');
  const download = await first;
  expect(download.suggestedFilename()).toMatch(/^[^\\/:*?"<>|]+ - [^\\/:*?"<>|]+\.pgn$/);
  const text = async (d: typeof download) => (await d.createReadStream()).toArray().then((cs) => Buffer.concat(cs).toString('utf8'));
  expect(await text(download)).toBe(stored);
  await expect(page.locator('.cv-board .feedback')).toHaveText('PGN exported');
  // A move just played is in the file at once.
  await clickSquare(page, 'g2', 'black');
  await clickSquare(page, 'g3', 'black');
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 g3');
  const second = page.waitForEvent('download');
  await studyMenu(page, 'Export PGN');
  expect(await text(await second)).toContain('2. g3');
});

test('the ☰ menu: the explorer, undo and redo, Copy FEN, the study’s own; the bar keeps the moves (the owner’s notes, 2026-10-10)', async ({ page, isMobile }) => {
  await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf?at=e4,c5`);
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5');
  // ⧉ opens position tabs (§5.282).
  const bar = page.locator('.cv-panel .controls');
  const shown = await bar.getByRole('button').evaluateAll((bs) => bs.filter((b) => (b as HTMLElement).offsetParent).map((b) => b.getAttribute('aria-label')));
  expect(shown).toEqual(['More', 'Start', 'Previous move', 'Next move', 'End of the line', 'New tab', ...(isMobile ? ['Draw mode'] : [])]);
  await expect(page.getByLabel('FEN of the position shown')).toHaveCount(0);

  const more = page.getByRole('button', { name: 'More', exact: true });
  const menu = page.getByRole('menu', { name: 'More' });
  await more.click();
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  await expect(menu.getByRole('menuitemcheckbox')).toHaveAccessibleName('Explorer');
  await expect(menu.getByRole('menuitem')).toHaveText([/^↶Undo/, /^↷Redo/, 'Copy FEN', /^Find a line…/, 'Analyse from here', 'Storm from here', 'Practise from here', 'Add to the checklist', '+New chapter…', 'Chapter settings…', 'Manage chapters…', '⤓Export PGN', 'Study settings…']);
  await expect(menu.getByRole('menuitem', { name: 'Undo' })).toBeDisabled();
  await expect(menu.getByRole('menuitem', { name: 'Redo' })).toBeDisabled();
  // ☰ again closes it, as Escape does; the keys move along the line again afterwards.
  await more.click();
  await expect(menu).toHaveCount(0);
  await more.click();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(more).toHaveAttribute('aria-expanded', 'false');

  // A move played can be undone from it, then redone.
  await clickSquare(page, 'g2', 'black');
  await clickSquare(page, 'g3', 'black');
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 g3');
  await studyMenu(page, 'Undo');
  await expect(page.locator('.notation .move[data-path="e4 c5 g3"]')).toHaveCount(0);
  await studyMenu(page, 'Redo');
  await expect(page.locator('.notation .move[data-path="e4 c5 g3"]')).toHaveCount(1);

  // The study's own (§5.88): with a chapter open the head holds no ⚙, the ☰ menu does; "+" stays
  // in the head on a wide screen only (the owner's notes, 2026-10-11). The chapter is picked there.
  const head = page.locator('.chapter-head');
  await expect(head.getByRole('button', { name: /settings/ })).toHaveCount(0);
  await expect(head.getByRole('button', { name: 'New chapter' })).toBeVisible({ visible: !isMobile });
  await expect(head.getByLabel('Chapter', { exact: true })).toBeVisible();
  if (isMobile) {
    // ←, the picker and Study | Train in one row: their bottom edges level (§5.89).
    const bottoms = await Promise.all(
      [head.locator('.back'), head.getByLabel('Chapter', { exact: true }), head.locator('.mode-switch')].map(async (l) => {
        const b = (await l.boundingBox())!;
        return Math.round(b.y + b.height);
      }),
    );
    expect(Math.max(...bottoms) - Math.min(...bottoms)).toBeLessThanOrEqual(1);
  } else {
    await expect(head.locator('.chapter-count')).toBeVisible();
  }
  for (const item of ['Chapter settings', 'Study settings', 'New chapter'] as const) {
    await studyMenu(page, item);
    const dialog = page.getByRole('dialog', { name: item });
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
  }
});

test('clickable lines: preview a comment’s line, step through its lines, and back out', async ({ page, isMobile }) => {
  await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf?at=e4,c5,Nf3,d6`);
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 d6');
  // A line replacing 2... d6, a remark, and a line after it.
  await comment(page, 'Or (2... e6 3. d4) (see below), then (3. d4 cxd4 4. Nxd4)');
  const written = page.locator('.notation .comment', { hasText: 'see below' });
  // Folded to their first moves; a line opens once clicked or stepped into, and stays open.
  await expect(written.locator('.comment-line')).toHaveText(['(2... e6)', '(3. d4)']);
  await expect(written.locator('.line-move')).toHaveText(['e6', 'd4']);

  const bar = page.getByRole('group', { name: 'Line from the comment' });
  const next = async () => (isMobile ? bar.getByRole('button', { name: 'Next move in the line' }).click() : page.keyboard.press('ArrowRight'));
  const prev = async () => (isMobile ? bar.getByRole('button', { name: 'Previous move in the line' }).click() : page.keyboard.press('ArrowLeft'));
  await written.locator('.line-move', { hasText: 'e6' }).click();
  await expect(bar).toContainText('From the comment: e6');
  await expect(written.locator('.line-move.current')).toHaveText('e6');
  await expect(written.locator('.line-move')).toHaveText(['e6', 'd4', 'd4']);
  // The move shown in the notation stays the commented one; the board shows the line.
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 d6');
  await expect(page.locator('cg-board square.last-move')).toHaveCount(2);
  await next();
  await expect(bar).toContainText('From the comment: e6 d4');
  // On from the line's end into the next line, skipping the remark.
  await next();
  await expect(bar).toContainText('From the comment: d4');
  await expect(written.locator('.line-move.current')).toHaveText('d4');
  await expect(written.locator('.line-move')).toHaveText(['e6', 'd4', 'd4', 'cxd4', 'Nxd4']);
  await next();
  await next();
  await expect(bar).toContainText('From the comment: d4 cxd4 Nxd4');
  await next();
  await expect(bar).toContainText('From the comment: d4 cxd4 Nxd4');
  await prev();
  await prev();
  await prev();
  await expect(bar).toContainText('From the comment: e6 d4');
  if (isMobile) await bar.getByRole('button', { name: 'Back' }).click();
  else await page.keyboard.press('Escape');
  await expect(bar).toHaveCount(0);
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 d6');

  // A press on the board doesn't go back in a chapter that can be edited: a move there is written
  // into the line (§5.217). Another move of the chapter does.
  await written.locator('.line-move', { hasText: 'Nxd4' }).click();
  await expect(bar).toContainText('From the comment: d4 cxd4 Nxd4');
  await clickSquare(page, 'a4', 'black');
  await expect(bar).toBeVisible();
  await page.locator('.notation .move[data-path="e4 c5 Nf3"]').click();
  await expect(bar).toHaveCount(0);
});

test('clickable lines: a branch written inside a line is clickable, folds with its line, and is stepped into (§5.217)', async ({ page, isMobile }) => {
  await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf?at=e4,c5,Nf3,d6`);
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 d6');
  await comment(page, 'Or (2... e6 3. d4 (3. c3 d5 (a remark)) 3... cxd4), see below');
  const written = page.locator('.notation .comment', { hasText: 'see below' });
  // Folded to the line's first move, its branch with it.
  await expect(written.locator('.comment-line')).toHaveText(['(2... e6)']);
  const bar = page.getByRole('group', { name: 'Line from the comment' });
  const next = async () => (isMobile ? bar.getByRole('button', { name: 'Next move in the line' }).click() : page.keyboard.press('ArrowRight'));
  const prev = async () => (isMobile ? bar.getByRole('button', { name: 'Previous move in the line' }).click() : page.keyboard.press('ArrowLeft'));
  await written.locator('.line-move', { hasText: 'e6' }).click();
  // Opened: the line's moves and the branch's are moves to click; the remark is text.
  await expect(written.locator('.line-move')).toHaveText(['e6', 'd4', 'c3', 'd5', 'cxd4']);
  await expect(written).toHaveText('Or (2... e6 3. d4 (3. c3 d5 (a remark)) 3... cxd4), see below');
  // → follows the line past its branch, then runs on into the branch, shown from the line's start.
  await next();
  await next();
  await expect(bar).toContainText('From the comment: e6 d4 cxd4');
  await next();
  await expect(bar).toContainText('From the comment: e6 c3');
  await expect(written.locator('.line-move.current')).toHaveText('c3');
  await next();
  await expect(bar).toContainText('From the comment: e6 c3 d5');
  // ← from the branch's first move is the move it left.
  await prev();
  await prev();
  await expect(bar).toContainText('From the comment: e6');
  await expect(written.locator('.line-move.current')).toHaveText('e6');
  if (!isMobile) {
    // ↓ on the move a branch replaces enters the branch, ↑ comes back.
    await next();
    await expect(bar).toContainText('From the comment: e6 d4');
    await page.keyboard.press('ArrowDown');
    await expect(bar).toContainText('From the comment: e6 c3');
    await page.keyboard.press('ArrowUp');
    await expect(bar).toContainText('From the comment: e6 d4');
  }
  // A click on a move of the branch shows it.
  await written.locator('.line-move', { hasText: 'd5' }).click();
  await expect(bar).toContainText('From the comment: e6 c3 d5');
});

test('clickable lines: a group opening with Or or Not is a line, and a remark naming a move is not (§5.175)', async ({ page, isMobile }) => {
  await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf?at=e4,c5,Nf3,d6`);
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 d6');
  await comment(page, '(Or 2...e6 3.d4 cxd4 4.Nxd4.) (Not 3.d3 since then 3...Nf6 is easy) (this is not 2...e6 at all)');
  const written = page.locator('.notation .comment', { hasText: 'at all' });
  // The first line replaces 2...d6; the second starts at 3.d4's ply, after the commented move, and one is no line.
  await expect(written.locator('.comment-line')).toHaveText(['(Or 2...e6)', '(Not 3.d3)']);
  const bar = page.getByRole('group', { name: 'Line from the comment' });
  await written.locator('.line-move', { hasText: 'e6' }).click();
  await expect(bar).toContainText('From the comment: e6');
  await written.locator('.line-move', { hasText: 'd3' }).click();
  await expect(written.locator('.line-move')).toHaveText(['e6', 'd4', 'cxd4', 'Nxd4', 'd3', 'Nf6']);
  await written.locator('.line-move', { hasText: 'Nf6' }).click();
  await expect(bar).toContainText('From the comment: d3 Nf6');
  if (isMobile) await bar.getByRole('button', { name: 'Back' }).click();
  else await page.keyboard.press('Escape');
  await expect(bar).toHaveCount(0);
});

test('clickable lines: a note naming a chapter whose name holds parentheses shows the name as text, the line beside it clickable (§5.263)', async ({ page }) => {
  await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf?at=e4,c5,Nf3,d6`);
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 d6');
  // Before §5.263, "(2... d6, e6, Nc6)" in the name was read as a line replacing 2...d6.
  await comment(page, 'Or (3. d4). Transposes to 1. e4 c5 2. Nf3 d6 (chapter Other second moves (2... d6, e6, Nc6))');
  const written = page.locator('.notation .comment', { hasText: 'Other second moves' });
  await expect(written).toContainText('(chapter Other second moves (2... d6, e6, Nc6))');
  await expect(written.locator('.comment-line')).toHaveText(['(3. d4)']);
  await expect(written.locator('.line-move')).toHaveText(['d4']);
});

test('a line with words and null moves; ↓ enters a move’s lines, ↑ ↓ between them, ← → along', async ({ page, isMobile }) => {
  test.skip(isMobile, 'arrow keys: the desktop');
  await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf?at=e4,c5,Nf3,d6`);
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 d6');
  // 2... d6 has a variation below it (2... Nc6): ↓ takes the comment's line first.
  await comment(page, 'Plan (3. -- Nf6 4. -- g6, then 5. -- Bg7) or (3. d4 cxd4 the main line 4. Nxd4)');
  const written = page.locator('.notation .comment', { hasText: 'Plan' });
  // Folded past the first pass, to the first move played; the words are folded away with the rest.
  await expect(written.locator('.line-move')).toHaveText(['--', 'Nf6', 'd4']);
  await expect(written).not.toContainText('main line');

  const bar = page.getByRole('group', { name: 'Line from the comment' });
  const shown = bar.locator('strong');
  // Each step a move of the plan: the passes are stepped over.
  await page.keyboard.press('ArrowDown');
  await expect(shown).toHaveText('-- Nf6');
  await expect(written.locator('.line-move.current')).toHaveText('Nf6');
  await expect(written.locator('.line-move')).toHaveText(['--', 'Nf6', '--', 'g6', '--', 'Bg7', 'd4']);
  await expect(page.locator('cg-board square.last-move:visible')).toHaveCount(2);
  await page.keyboard.press('ArrowRight');
  await expect(shown).toHaveText('-- Nf6 -- g6');
  await page.keyboard.press('ArrowRight');
  await expect(shown).toHaveText('-- Nf6 -- g6 -- Bg7');
  await page.keyboard.press('ArrowLeft');
  await expect(shown).toHaveText('-- Nf6 -- g6');
  // ↓ the next line, at its first move; ↓ again stays; ↑ back to the first, ↑ out.
  await page.keyboard.press('ArrowDown');
  await expect(shown).toHaveText('d4');
  await expect(written.locator('.line-move.current')).toHaveText('d4');
  // Both open now; the words are the comment's own text, not the line's.
  await expect(written).toContainText('the main line');
  await expect(written.locator('.comment-line', { hasText: 'main line' })).toHaveCount(0);
  await expect(written.locator('.comment-line', { hasText: 'then' })).toHaveCount(0);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(shown).toHaveText('d4 cxd4 Nxd4');
  await page.keyboard.press('ArrowUp');
  await expect(shown).toHaveText('-- Nf6');
  await page.keyboard.press('ArrowUp');
  await expect(bar).toHaveCount(0);
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 d6');
});

test('line jumping: → on a line’s last move enters its comment’s line, in the chapter view and the Read view', async ({ page, isMobile }) => {
  test.skip(isMobile, 'arrow keys: the desktop');
  await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf?at=e4,c5,Nf3,d6,d4,cxd4`);
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 d6 d4 cxd4');
  await comment(page, 'Then (4. Nxd4 Nf6 5. Nc3)');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 d6 d4');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 d6 d4 cxd4');
  const bar = page.getByRole('group', { name: 'Line from the comment' });
  await expect(bar).toHaveCount(0);
  await page.keyboard.press('ArrowRight');
  await expect(bar).toContainText('From the comment: Nxd4');
  await page.keyboard.press('ArrowRight');
  await expect(bar).toContainText('From the comment: Nxd4 Nf6');
  // Back before the line's first move leaves it.
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(bar).toHaveCount(0);
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 d6 d4 cxd4');

  // The Read view: the line's end, then into the comment; Escape leaves the line, then the view.
  await readFromHere(page);
  await expect(page.locator('.read-move')).toContainText('3... cxd4');
  await expect(page.locator('.read-comments .line-move')).toHaveText(['Nxd4', 'Nf6', 'Nc3']);
  await page.keyboard.press('ArrowRight');
  await expect(bar).toContainText('From the comment: Nxd4');
  await expect(page.locator('.read-comments .line-move.current')).toHaveText('Nxd4');
  await page.keyboard.press('Escape');
  await expect(bar).toHaveCount(0);
  await expect(page).toHaveURL(/#\/read\//);
  // ↓ enters the line too, ↑ leaves it.
  await page.keyboard.press('ArrowDown');
  await expect(bar).toContainText('From the comment: Nxd4');
  await page.keyboard.press('ArrowUp');
  await expect(bar).toHaveCount(0);
  await expect(page).toHaveURL(/#\/read\//);
  await page.locator('.read-comments .line-move', { hasText: 'Nc3' }).click();
  await expect(bar).toContainText('From the comment: Nxd4 Nf6 Nc3');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/#\/study\/Rep0Najd\/Ch1Najdf\?at=e4,c5,Nf3,d6,d4,cxd4$/);
});
