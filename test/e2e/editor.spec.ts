// The study editor in a real browser (PLAN.md §4.11), on a desktop viewport and an emulated
// phone: open a chapter, move through it, add a variation on the board, comment, add a glyph,
// draw an arrow in draw mode, clear it by a left click, undo and redo, and check the PGN that reaches the (fake) data repo.
// Then the conflicts view and resolving a conflict.
import { test, expect, type Page } from '@playwright/test';
import type { FakeGit } from '../support/fakeGit.ts';
import { REPO, TOKEN } from '../support/syncWorld.ts';
import { chapterSettings, clickSquare, drawInDrawMode, newChapter, openMoveMenu, studyMenu } from './board.ts';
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

async function setUp(page: Page, git?: FakeGit): Promise<FakeGit> {
  const w = world();
  const g = git ?? w.git;
  const { FakeGithub } = await import('../support/fakeGithub.ts');
  await serveGithub(page, git ? new FakeGithub(g, { repo: REPO, branch: 'main', token: TOKEN }) : w.github);
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  return g;
}

async function sync(page: Page, git: FakeGit, until: (text: string) => boolean) {
  await page.locator('.chip').click();
  await expect.poll(() => until(git.textsOf().get(CHAPTER) ?? '')).toBe(true);
}

test('open a chapter, move through it, and edit it: variation, comment, glyph, arrow, undo and redo', async ({ page, isMobile }) => {
  const git = await setUp(page);
  await page.getByRole('link', { name: 'Test repertoire', exact: true }).click();
  // The study opens at its first chapter, from Black's side.
  await expect(page).toHaveURL(/#\/study\/Rep0Najd\/Ch1Najdf$/);
  await expect(page.getByLabel('Chapter', { exact: true })).toHaveValue('Ch1Najdf');
  await expect(page.locator('.cg-wrap')).toHaveClass(/orientation-black/);
  await expect(page.locator('.notation')).toContainText('A made-up comment');

  // Moving through the moves: a click, and the controls (and keys on the desktop).
  await page.locator('.move[data-path="e4 c5 Nf3"]').click();
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3');
  await expect(page).toHaveURL(/\?at=e4,c5,Nf3$/);
  // Nf3 branches: ▶ opens the list of moves (the branch picker), ▶ again goes along the main line.
  await page.getByRole('button', { name: 'Next move' }).click();
  await expect(page.getByRole('listbox', { name: 'Choose the line' })).toBeVisible();
  await page.getByRole('button', { name: 'Next move' }).click();
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 d6');
  if (!isMobile) {
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 Nc6');
    await page.keyboard.press('Home');
    await expect(page.locator('.move.current')).toHaveAttribute('data-path', '');
    await page.keyboard.press('End');
    await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 d6 d4 cxd4');
  }

  // A new variation: 2... e6 instead of 2... d6, played on the board.
  await page.locator('.move[data-path="e4 c5 Nf3"]').click();
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3');
  await clickSquare(page, 'e7', 'black');
  await clickSquare(page, 'e6', 'black');
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 e6');
  // Both are Black's second moves at the node: alternatives (§5.283), 2... Nc6 folded, 2... e6 open with the board in it.
  await expect(page.locator('.notation .variation')).toHaveText(['▸ 2... Nc6 alternative · 2 moves', '▾2... e6']);

  // A comment and a glyph on it, in the dialog the move's menu opens (a right-click).
  await openMoveMenu(page, 'e4 c5 Nf3 e6');
  await page.getByRole('menuitem', { name: 'Comment' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Comment on this move').fill('The {Taimanov} way');
  await dialog.getByRole('button', { name: 'Good move' }).click();
  await expect(dialog.getByRole('button', { name: 'Good move' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.move.current')).toContainText('e6!');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.notation')).toContainText('The Taimanov way');

  // An arrow, and a circle by a tap (draw mode on touch, right-drag and right-click with a mouse).
  await drawInDrawMode(page, 'd7', 'd5', 'black', 'red');
  await drawInDrawMode(page, 'd4', 'd4', 'black', 'green');
  // Drawing didn't move a piece.
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 e6');

  await sync(page, git, (t) => t.includes('e6!'));
  expect(git.textsOf().get(CHAPTER)).toBe(
    '[Event "Test repertoire: Main line"]\n[Result "*"]\n[StudyName "Test repertoire"]\n[ChapterName "Main line"]\n[Orientation "black"]\n\n' +
      '1. e4 c5 2. Nf3 { A made-up comment } { [%csl Gd4][%cal Gd2d4] } 2... d6 (2... Nc6 3. d4) (2... e6! { The Taimanov way } { [%csl Gd4][%cal Rd7d5] }) 3. d4 cxd4 *\n',
  );

  // Undo takes the circle back, then the arrow; redo brings the arrow again.
  await studyMenu(page, 'Undo');
  await studyMenu(page, 'Undo');
  await studyMenu(page, 'Redo');
  await sync(page, git, (t) => t.includes('{ [%cal Rd7d5] }'));
  expect(git.textsOf().get(CHAPTER)).toContain('(2... e6! { The Taimanov way } { [%cal Rd7d5] })');
  expect(git.commits.get(git.head)!.message).toMatch(/^desktop: 1 study file/);

  // A left click on an empty square clears the move's arrows, as on Lichess; undo brings them back.
  const arrows = page.locator('cg-container svg.cg-shapes g[cgHash]');
  await expect(arrows).toHaveCount(1);
  await clickSquare(page, 'a5', 'black');
  await expect(arrows).toHaveCount(0);
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 e6');
  await sync(page, git, (t) => t.includes('(2... e6! { The Taimanov way })'));
  await studyMenu(page, 'Undo');
  await expect(arrows).toHaveCount(1);
});

test('branches to comment lines: the lines after a move go into its comment, clickable there; undo brings them back', async ({ page }) => {
  const git = await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf?at=e4,c5,Nf3`);
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3');
  await openMoveMenu(page, 'e4 c5 Nf3');
  await page.getByRole('menuitem', { name: 'Branches to clickable lines' }).click();
  await expect(page.locator('.notation .move[data-path="e4 c5 Nf3 d6"]')).toHaveCount(0);
  const lines = page.locator('.notation .comment-line');
  await expect(lines).toHaveCount(2);
  // Folded to their first moves until clicked.
  await expect(lines).toHaveText(['(2... d6)', '(2... Nc6)']);
  await lines.first().locator('.line-move').click();
  await expect(lines.first()).toHaveText(/^\(2\.\.\. d6 3\. d4 cxd4/);
  await sync(page, git, (t) => /2\. Nf3 \{ A made-up comment \(2\.\.\. d6 3\. d4 cxd4[^)]*\) \(2\.\.\. Nc6[^)]*\) \}/.test(t));
  // The menu shows it only on a move with more than one move after it.
  await studyMenu(page, 'Undo');
  await expect(page.locator('.notation .move[data-path="e4 c5 Nf3 d6"]')).toBeVisible();
  await openMoveMenu(page, 'e4 c5');
  await expect(page.getByRole('menuitem', { name: 'Branches to clickable lines' })).toHaveCount(0);
});

test('line actions: promote, make main line, delete from here', async ({ page }) => {
  const git = await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf?at=e4,c5,Nf3,Nc6`);
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 Nc6');
  await openMoveMenu(page, 'e4 c5 Nf3 Nc6');
  // The second of two moves can be promoted; it isn't the main line.
  await expect(page.getByRole('menuitem')).toHaveText(['Comment', 'Start a clickable line', 'Promote', 'Make main line', 'Delete from here', 'Copy line as PGN', 'Copy branch as PGN', 'Copy continuation', 'Lc0 vs Maia continuation', 'Quiz from here', 'Always play this for me', 'Add alternative…']);
  await page.getByRole('menuitem', { name: 'Make main line' }).click();
  await expect(page.locator('.notation .pair .move[data-path="e4 c5 Nf3 Nc6"]')).toBeVisible();
  await expect(page.locator('.notation .variation')).toHaveText(['▾2... d6 3. d4 cxd4']);
  await expect(page.locator('.notation .pair .move[data-path="e4 c5 Nf3 Nc6 d4"]')).toBeVisible();
  // Now first and on the main line: neither promote nor make main line. The ⋯ button opens the
  // menu of the move shown.
  await openMoveMenu(page);
  await expect(page.getByRole('menuitem')).toHaveText(['Comment', 'Start a clickable line', 'Delete from here', 'Copy line as PGN', 'Copy branch as PGN', 'Copy continuation', 'Lc0 vs Maia continuation', 'Quiz from here', 'Always play this for me', 'Add alternative…']);
  await page.getByRole('menuitem', { name: 'Delete from here' }).click();
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3');
  await expect(page.locator('.notation')).not.toContainText('Nc6');
  await sync(page, git, (t) => !t.includes('Nc6'));
  expect(git.textsOf().get(CHAPTER)).toContain('2. Nf3 { A made-up comment } { [%csl Gd4][%cal Gd2d4] } 2... d6 3. d4 cxd4 *');
});

test('the comment dialog: Escape drops the draft, Ctrl+Enter saves, glyphs clear, the start takes a comment', async ({ page }) => {
  const git = await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf?at=e4,c5,Nf3,d6`);
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 d6');
  const dialog = page.getByRole('dialog');

  // A right-click on another move shows that move and opens its menu; Escape closes the menu.
  await openMoveMenu(page, 'e4 c5');
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);

  // Escape drops a draft, and the keys don't move along the line behind the dialog.
  await openMoveMenu(page);
  await page.getByRole('menuitem', { name: 'Comment' }).click();
  await dialog.getByRole('textbox').fill('dropped');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.notation')).not.toContainText('dropped');
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5');

  // Ctrl+Enter saves; the comment opens again with its text, and a glyph is cleared.
  await openMoveMenu(page);
  await page.getByRole('menuitem', { name: 'Comment' }).click();
  await dialog.getByRole('textbox').fill('kept');
  await dialog.getByRole('button', { name: 'Mistake' }).click();
  await dialog.getByRole('textbox').press('Control+Enter');
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.notation')).toContainText('kept');
  await expect(page.locator('.move.current')).toContainText('c5?');
  await openMoveMenu(page);
  await page.getByRole('menuitem', { name: 'Comment' }).click();
  await expect(dialog.getByRole('textbox')).toHaveValue('kept');
  await dialog.getByRole('button', { name: 'Clear glyphs' }).click();
  await expect(page.locator('.move.current')).not.toContainText('c5?');
  await dialog.getByRole('button', { name: 'Cancel' }).click();

  // The start's menu holds only the comment before the first move.
  await page.locator('.notation .move.start').click({ button: 'right' });
  await expect(page.getByRole('menuitem')).toHaveText(['Comment', 'Start a clickable line', 'Quiz from here']);
  await page.getByRole('menuitem', { name: 'Comment' }).click();
  await expect(dialog.getByRole('heading')).toHaveText('Comment before the first move');
  await expect(dialog.getByRole('group', { name: 'Glyphs' })).toHaveCount(0);
  await dialog.getByRole('textbox').fill('Before it all');
  await dialog.getByRole('button', { name: 'Save' }).click();

  await sync(page, git, (t) => t.includes('Before it all'));
  expect(git.textsOf().get(CHAPTER)).toContain('{ Before it all }\n1. e4 c5 { kept } 2. Nf3');
});

test('chapters: add one, rename it, change its side, move it, and delete it', async ({ page }) => {
  const git = await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch2Alapn`);
  await newChapter(page, 'Smith-Morra', 'white');
  // A new ID, not the chapter it was added from.
  await expect(page.getByLabel('Chapter', { exact: true })).not.toHaveValue('Ch2Alapn');
  await expect(page.getByLabel('Chapter', { exact: true }).locator('option:checked')).toHaveText('Smith-Morra');
  const cid = await page.getByLabel('Chapter', { exact: true }).inputValue();
  await expect(page.locator('.cg-wrap')).toHaveClass(/orientation-white/);
  // Its first move, then a sync.
  await clickSquare(page, 'e2', 'white');
  await clickSquare(page, 'e4', 'white');
  await expect(page.locator('.notation')).toContainText('1. e4');
  await page.locator('.chip').click();
  await expect.poll(() => git.textsOf().get(`studies/Rep0Najd/${cid}.pgn`) ?? '').toContain('1. e4');
  expect(git.textsOf().get(`studies/Rep0Najd/${cid}.pgn`)).toBe('[Event "Test repertoire: Smith-Morra"]\n[Result "*"]\n[StudyName "Test repertoire"]\n[ChapterName "Smith-Morra"]\n[Orientation "white"]\n\n1. e4 *\n');
  expect(JSON.parse(git.textsOf().get('studies/Rep0Najd/study.json')!).chapters).toEqual(['Ch1Najdf', 'Ch2Alapn', cid]);
  // Rename and side, saved together; Cancel changes nothing.
  let dialog = await chapterSettings(page);
  await dialog.getByLabel('Chapter name').fill('Not this');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByLabel('Chapter', { exact: true }).locator('option:checked')).toHaveText('Smith-Morra');
  dialog = await chapterSettings(page);
  await expect(dialog.getByLabel('Chapter name')).toHaveValue('Smith-Morra');
  await dialog.getByLabel('Chapter name').fill('Morra');
  await dialog.getByLabel('Black').check();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.cg-wrap')).toHaveClass(/orientation-black/);
  await expect(page.getByLabel('Chapter', { exact: true }).locator('option:checked')).toHaveText('Morra');
  // Moved up one place.
  dialog = await chapterSettings(page);
  await expect(dialog).toContainText('Chapter 3 of 3');
  await expect(dialog.getByRole('button', { name: 'Move down' })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Move up' }).click();
  await expect(dialog).toContainText('Chapter 2 of 3');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByLabel('Chapter', { exact: true }).locator('option')).toHaveText(['Main line', 'Morra', 'Alapin']);
  // Delete, after asking: back to the study's first chapter.
  dialog = await chapterSettings(page);
  page.once('dialog', (d) => {
    expect(d.message()).toBe('Delete the chapter “Morra”?');
    void d.accept();
  });
  await dialog.getByRole('button', { name: 'Delete chapter' }).click();
  await expect(page.getByLabel('Chapter', { exact: true })).toHaveValue('Ch1Najdf');
  await page.locator('.chip').click();
  await expect.poll(() => git.textsOf().has(`studies/Rep0Najd/${cid}.pgn`)).toBe(false);
  expect(JSON.parse(git.textsOf().get('studies/Rep0Najd/study.json')!).chapters).toEqual(['Ch1Najdf', 'Ch2Alapn']);
});

test('the conflicts view lists every marker; resolving one is an edit that syncs', async ({ page }) => {
  const { git } = world();
  const conflicted =
    '[Event "Test repertoire: Main line"]\n[Result "*"]\n[StudyName "Test repertoire"]\n[ChapterName "Main line"]\n[Orientation "black"]\n\n' +
    '1. e4 c5 2. Nf3 { <<<<<<< phone 2026-10-06\nphone text\n=======\ndesktop text\n>>>>>>> desktop 2026-10-06 } 2... d6 (2... Nc6 { <<<<<<< kept: deleted on desktop 2026-10-06 } 3. d4 a6) 3. d4 cxd4 *\n';
  git.commitIfHead(git.head, 'phone: 1 study file\n\nrepworks-sync: Phone001:9', new Map([[CHAPTER, conflicted]]), []);
  await setUp(page, git);
  await expect(page.getByRole('link', { name: '2 open conflicts' })).toBeVisible();
  await page.getByRole('link', { name: '2 open conflicts' }).click();
  await expect(page.locator('.conflicts li')).toHaveCount(2);
  await expect(page.locator('.conflicts')).toContainText('Test repertoire · Main line · e4 c5 Nf3');
  await expect(page.locator('.conflicts')).toContainText('a line kept after a delete');

  await page.getByRole('button', { name: 'Test repertoire · Main line · e4 c5 Nf3', exact: false }).first().click();
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3');
  await expect(page.locator('.conflict-box')).toContainText('phone 2026-10-06: phone text');
  await page.getByRole('button', { name: 'Keep both' }).click();
  await expect(page.locator('.notation')).toContainText('phone text desktop text'.replace(' desktop', '\ndesktop').split('\n')[0]!);

  await page.locator('.move[data-path="e4 c5 Nf3 Nc6"]').click();
  await page.getByRole('button', { name: 'Keep the line' }).click();
  await expect(page.locator('.conflict-box')).toHaveCount(0);
  await sync(page, git, (t) => !t.includes('<<<<<<<'));
  expect(git.textsOf().get(CHAPTER)).toContain('2. Nf3 { phone text\ndesktop text } 2... d6 (2... Nc6 3. d4 a6) 3. d4 cxd4 *');
  await page.goto(`${site.url}#/conflicts`);
  await expect(page.locator('.card')).toContainText('No open conflicts.');
});

test('an unreadable chapter is shown without editing, and never rewritten', async ({ page }) => {
  const { git } = world();
  git.commitIfHead(git.head, 'claude: 1 study file', new Map([['studies/Rep0Najd/Ch2Alapn.pgn', '[Event "x"]\n[FEN "not a fen"]\n\n1. e4 *\n']]), []);
  await setUp(page, git);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch2Alapn`);
  await expect(page.getByRole('alert')).toContainText("This chapter can't be read, so the app never rewrites it");
  await expect(page.locator('cg-board')).toHaveCount(0);
});

test('a move lands on the squares pressed after the board has moved down the page', async ({ page }) => {
  await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf?at=e4,c5,Nf3,Nc6,d4`);
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 Nc6 d4');
  // A press on an empty square makes chessground note where the board is.
  await clickSquare(page, 'h4', 'black');
  // Something opens above the board (a banner, say): no scroll, no resize of the board.
  await page.evaluate(() => {
    const block = document.createElement('div');
    block.style.height = '60px';
    document.querySelector('main.content')!.prepend(block);
  });
  await clickSquare(page, 'c5', 'black');
  await clickSquare(page, 'd4', 'black');
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 Nc6 d4 cxd4');
});

test('a wide screen: the engine and explorer left of the board, the comment under it, the notation right, the chapter picked in the head', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the phone keeps one column');
  await page.setViewportSize({ width: 1400, height: 800 });
  await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf`);
  const board = (await page.locator('.cv-board .board').boundingBox())!;
  for (const sel of ['.cv-board .board', '.cv-panel', '.cv-side']) {
    const box = (await page.locator(sel).boundingBox())!;
    expect(box.y + box.height, sel).toBeLessThanOrEqual(800);
    expect(box.x + box.width, sel).toBeLessThanOrEqual(1400);
  }
  // Option B (2026-10-11): the engine and the explorer on the left, the notation alone on the right.
  for (const sel of ['.cv-side .engine', '.cv-side .explorer']) expect((await page.locator(sel).boundingBox())!.x, sel).toBeLessThan(board.x);
  expect((await page.locator('.cv-panel .notation').boundingBox())!.x).toBeGreaterThan(board.x + board.width);
  await expect(page.locator('.cv-panel .explorer, .cv-panel .engine')).toHaveCount(0);
  // The main line as running text: a pair's moves on the line of the one before.
  const pairs = page.locator('.cv-panel .notation .pair');
  const first = (await pairs.nth(0).boundingBox())!;
  const second = (await pairs.nth(1).boundingBox())!;
  expect(Math.abs(second.y - first.y)).toBeLessThan(4);
  // The move shown's comment under the board, in the room it leaves: none at the default size,
  // which fills the height; a smaller board leaves it room.
  const panel = page.getByRole('region', { name: 'Comment' });
  await expect(page.locator('.cv-comment')).toBeHidden();
  await page.evaluate(() => localStorage.setItem('repworks-board-size', '480'));
  await page.reload();
  await page.locator('.move[data-path="e4 c5 Nf3"]').click({ position: { x: 6, y: 8 } });
  await expect(panel).toContainText('A made-up comment');
  const small = (await page.locator('.cv-board .board').boundingBox())!;
  expect((await panel.boundingBox())!.y).toBeGreaterThan(small.y + small.height);
  await page.keyboard.press('ArrowLeft');
  await expect(panel).toContainText('No comment on this move.');
  await panel.getByRole('button', { name: 'Edit comment' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  // The chapter in the head with its place among them; picked, the select lets go of the keys.
  const head = page.locator('.chapter-head');
  await expect(head.locator('.chapter-count')).toHaveText('1 / 2');
  await expect(head.getByRole('button', { name: 'New chapter' })).toBeVisible();
  await head.getByLabel('Chapter', { exact: true }).selectOption({ label: 'Alapin' });
  await expect(page).toHaveURL(/#\/study\/Rep0Najd\/Ch2Alapn/);
  await expect(head.locator('.chapter-count')).toHaveText('2 / 2');
  await expect(head.getByLabel('Chapter', { exact: true })).not.toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4');
  await expect(head.getByLabel('Chapter', { exact: true })).toHaveValue('Ch2Alapn');
});
