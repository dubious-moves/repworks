// Studies as Qchess's (PLAN.md §5.15), on a desktop viewport and an emulated phone: the study
// cards; a study made with no import, renamed, its chapter renamed and turned, a chapter added
// and deleted, then the study deleted from its card, each checked in the fake data repo; and
// Qchess's switch between training and the study: a session left for the study at the move on
// the board, the line edited there, and the session taken up again with the edit in its plan and
// nothing asked twice.
//
// How far a study is learned (PLAN.md §5.169): the bar and its words on a repertoire study's card.
// Controls run (2026-11-12), each failing "a study's card says how far it is learned":
// - every card given the whole repertoire's moves (`studyMoves` keyed by one name for all): the
//   test repertoire reads "2 of 5 moves started" for "2 of 4";
// - the bar raised over the card's link (`position: relative; z-index: 1`): a click on the bar
//   no longer opens the study.
import { test, expect, type Page } from '@playwright/test';
import { FakeGit } from '../support/fakeGit.ts';
import { FakeGithub } from '../support/fakeGithub.ts';
import { fixtureFiles, REPO, TOKEN } from '../support/syncWorld.ts';
import { chapterSettings, clickSquare, newChapter, studyMenu } from './board.ts';
import { serveGithub, world } from './github.ts';
import { serveSite, type SiteServer } from './server.ts';
import { walkOnce } from './prefs.ts';

/** The trainer asks for a move: the feedback line says nothing for it (§5.17), so the phase tells. */
const asked = (page: Page) => expect(page.locator('.train-grid')).toHaveAttribute('data-phase', 'ask');

let site: SiteServer;
test.beforeAll(async () => {
  site = await serveSite();
});
test.afterAll(async () => {
  await site.close();
});

const DAY = new Date('2026-12-01T10:00:00Z');
const C5 = 'r|rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -|c7c5';
const CXD4 = 'r|rnbqkbnr/pp2pppp/3p4/2p5/3PP3/5N2/PPP2PPP/RNBQKB1R b KQkq -|c5d4';
const NF6_NAJDORF = 'r|rnbqkbnr/pp2pppp/3p4/8/3NP3/8/PPP2PPP/RNBQKB1R b KQkq -|g8f6';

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

/** The events this device pushed, parsed. */
function pushed(git: FakeGit): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const [path, text] of git.textsOf()) {
    if (!path.startsWith('progress/') || path.startsWith('progress/Desktop1/') || path.startsWith('progress/Phone001/')) continue;
    for (const line of text.split('\n')) if (line) out.push(JSON.parse(line) as Record<string, unknown>);
  }
  return out.sort((a, b) => (a['n'] as number) - (b['n'] as number));
}

const card = (page: Page, name: string) => page.locator('.study-card').filter({ has: page.getByRole('link', { name, exact: true }) });

test('the study cards: their panel by kind, chapters, side and today’s moves; a card opens its study', async ({ page }) => {
  await setUp(page);
  const rep = card(page, 'Test repertoire');
  await expect(page.getByRole('region', { name: /^Repertoire/ }).locator('.study-card')).toHaveCount(1);
  await expect(page.getByRole('region', { name: /^Repertoire/ })).toContainText('Test repertoire');
  await expect(rep.locator('.study-card-meta')).toHaveText('2 chaptersBlack1 due · 3 new');
  await expect(rep.getByRole('link', { name: 'Train Test repertoire' })).toHaveAttribute('href', '#/train/Rep0Najd');
  // Anywhere on the card opens the study, but its buttons. (Its foot, with the bar of §5.169, is
  // under the fold on the phone: a click outside the window lands nowhere.)
  await rep.scrollIntoViewIfNeeded();
  const box = (await rep.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height - 8);
  await expect(page).toHaveURL(/#\/study\/Rep0Najd/);
  await expect(page.locator('.notation')).toContainText('1. e4');
});

test('a study’s card says how far it is learned: a bar of its mature, young and not started moves, and the same in words', async ({ page }) => {
  const files = fixtureFiles();
  // 1... c5, answered on 30 September and 5 October in the fixture, again on 25 October: mature
  // by December. 3... cxd4 taught yesterday: young. 2... d6 is suspended: left out.
  const log = 'progress/Desktop1/2026-10-05.jsonl';
  files.set(log, `${files.get(log)!}{"v":1,"n":9,"t":"2026-10-25T10:00:00.000Z","k":"review","card":"${C5}","g":3}\n{"v":1,"n":10,"t":"2026-11-30T10:00:00.000Z","k":"taught","card":"${CXD4}"}\n`);
  // A second repertoire study that plays 1... c5 too, and a reference study.
  const study = (id: string, name: string, kind: string) => `${JSON.stringify({ format: 1, id, name, kind, chapters: ['Ch1Onlyx'] }, null, 2)}\n`;
  files.set('studies/Rep1Kanx/study.json', study('Rep1Kanx', 'Kan', 'repertoire'));
  files.set('studies/Rep1Kanx/Ch1Onlyx.pgn', '[ChapterName "Kan"]\n[Orientation "black"]\n\n1. e4 c5 2. Nf3 e6 *\n');
  files.set('studies/Ref0Book/study.json', study('Ref0Book', 'A book', 'reference'));
  files.set('studies/Ref0Book/Ch1Onlyx.pgn', '[ChapterName "One"]\n[Orientation "black"]\n\n1. e4 c5 *\n');
  await page.clock.install({ time: DAY });
  await serveGithub(page, new FakeGithub(new FakeGit(files), { repo: REPO, branch: 'main', token: TOKEN }));
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);

  // The fixture's study: c5 mature, cxd4 young, Nc6 and Nf6 not started; d6 not counted.
  const rep = card(page, 'Test repertoire');
  await expect(rep.getByTestId('study-learned')).toHaveText('2 of 4 moves started · 1 mature');
  const bar = rep.getByRole('img', { name: '2 of 4 moves started · 1 mature: 1 mature, 1 young, 2 not started' });
  await expect(bar.locator('span')).toHaveCount(3);
  const widths = await bar.locator('span').evaluateAll((els) => els.map((el) => ({ of: el.className, width: el.getBoundingClientRect().width, colour: getComputedStyle(el).backgroundColor })));
  expect(widths.map((w) => w.of)).toEqual(['mature', 'young', 'fresh']);
  // A share's width is its count's: one, one and two of four.
  expect(Math.abs(widths[0]!.width - widths[1]!.width)).toBeLessThan(1);
  expect(widths[2]!.width / widths[0]!.width).toBeGreaterThan(1.9);
  expect(widths[2]!.width / widths[0]!.width).toBeLessThan(2.1);
  expect(new Set(widths.map((w) => w.colour)).size).toBe(3);
  // The bar inside the card, the card's counts as they were.
  const [cardBox, barBox] = [(await rep.boundingBox())!, (await bar.boundingBox())!];
  expect(barBox.x).toBeGreaterThanOrEqual(cardBox.x);
  expect(barBox.x + barBox.width).toBeLessThanOrEqual(cardBox.x + cardBox.width);
  await expect(rep.locator('.study-card-meta')).toHaveText(/^2 chaptersBlack\d+ due · \d+ new$/);

  // A move in two studies counts in both: the Kan's c5 is mature, its e6 not started (no young share).
  const kan = card(page, 'Kan');
  await expect(kan.getByTestId('study-learned')).toHaveText('1 of 2 moves started · 1 mature');
  await expect(kan.locator('.study-bar span')).toHaveCount(2);
  // A reference study has none.
  await expect(card(page, 'A book')).toBeVisible();
  await expect(card(page, 'A book').getByTestId('study-learned')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);

  // The bar is part of the card: a click on it opens the study.
  await bar.click({ force: true });
  await expect(page).toHaveURL(/#\/study\/Rep0Najd/);
});

test('a study made with no import, managed where Qchess has it, and deleted from its card', async ({ page }) => {
  const git = await setUp(page);

  // New study: a name, its kind, and a first chapter with its side.
  await page.getByRole('button', { name: '+ New study' }).click();
  let dialog = page.getByRole('dialog', { name: 'New study' });
  await dialog.getByRole('button', { name: 'Create study' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Please enter a study name.');
  await dialog.getByLabel('Study name').fill('Caro-Kann');
  await dialog.getByLabel('Reference').check();
  await dialog.getByLabel('First chapter').fill('Advance');
  await dialog.getByLabel('Black').check();
  await dialog.getByLabel('Study name').press('Enter');
  await expect(page).toHaveURL(/#\/study\/[A-Za-z0-9]{8}\/[A-Za-z0-9]{8}$/);
  const [, sid, cid] = /#\/study\/(\w{8})\/(\w{8})/.exec(page.url())!;
  await expect(page.locator('.cg-wrap')).toHaveClass(/orientation-black/);
  await expect(page.locator('.chapter-view .study-title').first()).toContainText('Caro-Kann');
  await clickSquare(page, 'e2', 'black');
  await clickSquare(page, 'e4', 'black');
  await clickSquare(page, 'c7', 'black');
  await clickSquare(page, 'c6', 'black');
  await expect(page.locator('.move[data-path="e4 c6"]')).toHaveText('c6');
  await sync(page);
  const files = () => git.textsOf();
  expect(JSON.parse(files().get(`studies/${sid}/study.json`)!)).toEqual({ format: 1, id: sid, name: 'Caro-Kann', kind: 'reference', chapters: [cid] });
  expect(files().get(`studies/${sid}/${cid}.pgn`)).toBe('[Event "Caro-Kann: Advance"]\n[Result "*"]\n[StudyName "Caro-Kann"]\n[ChapterName "Advance"]\n[Orientation "black"]\n\n1. e4 c6 *\n');

  // The study's settings (☰): renamed and made a repertoire, every chapter's StudyName with it.
  await studyMenu(page, 'Study settings');
  dialog = page.getByRole('dialog', { name: 'Study settings' });
  await expect(dialog.getByLabel('Study name')).toHaveValue('Caro-Kann');
  await expect(dialog.getByLabel('Reference')).toBeChecked();
  await dialog.getByLabel('Study name').fill('Caro-Kann Defence');
  await dialog.getByLabel('Repertoire').check();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.chapter-view .study-title').first()).toContainText('Caro-Kann Defence');
  // The chapter's ⚙: renamed and turned; a second chapter added.
  dialog = await chapterSettings(page);
  await dialog.getByLabel('Chapter name').fill('Advance 3. e5');
  await dialog.getByLabel('White').check();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('.cg-wrap')).toHaveClass(/orientation-white/);
  await newChapter(page, 'Exchange');
  await expect(page.getByLabel('Chapter', { exact: true }).locator('option')).toHaveText(['Advance 3. e5', 'Exchange']);
  await sync(page);
  const meta = JSON.parse(files().get(`studies/${sid}/study.json`)!) as { name: string; kind: string; chapters: string[] };
  expect(meta).toMatchObject({ name: 'Caro-Kann Defence', kind: 'repertoire' });
  expect(meta.chapters).toHaveLength(2);
  expect(files().get(`studies/${sid}/${cid}.pgn`)).toBe('[Event "Caro-Kann Defence: Advance 3. e5"]\n[Result "*"]\n[StudyName "Caro-Kann Defence"]\n[ChapterName "Advance 3. e5"]\n[Orientation "white"]\n\n1. e4 c6 *\n');
  // The new chapter is for the side of the chapter it was made from.
  expect(files().get(`studies/${sid}/${meta.chapters[1]}.pgn`)).toContain('[ChapterName "Exchange"]\n[Orientation "white"]');

  // The chapter deleted, after asking.
  dialog = await chapterSettings(page);
  page.once('dialog', (d) => void d.accept());
  await dialog.getByRole('button', { name: 'Delete chapter' }).click();
  await expect(page.getByLabel('Chapter', { exact: true }).locator('option')).toHaveText(['Advance 3. e5']);

  // Home: its card, then deleted from it; a refusal at the question keeps it.
  await page.locator('.chapter-head .back').click();
  const c = card(page, 'Caro-Kann Defence');
  await expect(c.locator('.study-card-meta')).toContainText('1 chapter');
  await expect(c.locator('.study-card-meta')).toContainText('White');
  page.once('dialog', (d) => void d.dismiss());
  await c.getByRole('button', { name: 'Delete Caro-Kann Defence' }).click();
  await expect(c).toBeVisible();
  page.once('dialog', (d) => {
    expect(d.message()).toBe('Delete the study “Caro-Kann Defence” and its 1 chapter?');
    void d.accept();
  });
  await c.getByRole('button', { name: 'Delete Caro-Kann Defence' }).click();
  await expect(c).toHaveCount(0);
  await expect(page.locator('.study-card')).toHaveCount(1);
  await sync(page);
  expect([...files().keys()].filter((p) => p.startsWith(`studies/${sid}/`))).toEqual([]);
  expect(files().has('studies/Rep0Najd/study.json')).toBe(true);
});

test('a new chapter from a FEN, from pasted PGN and from a PGN file', async ({ page }) => {
  const git = await setUp(page);
  await card(page, 'Test repertoire').getByRole('link', { name: 'Test repertoire', exact: true }).click();
  await expect(page.locator('.notation')).toContainText('1. e4');
  const options = page.getByLabel('Chapter', { exact: true }).locator('option');
  const before = await options.allTextContents();
  const start = async () => {
    await studyMenu(page, 'New chapter');
    return page.getByRole('dialog', { name: 'New chapter' });
  };

  // From FEN: a bad one is refused in the dialog, which stays open.
  let dialog = await start();
  await dialog.getByLabel('From FEN').check();
  await dialog.getByLabel('FEN', { exact: true }).fill('not a fen');
  await dialog.getByRole('button', { name: 'Create chapter' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('That FEN is not a legal position.');
  const fen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
  await dialog.getByLabel('FEN', { exact: true }).fill(fen);
  await dialog.getByLabel('Chapter name').fill('Pawn ending');
  await dialog.getByLabel('White').check();
  await dialog.getByRole('button', { name: 'Create chapter' }).click();
  await dialog.waitFor({ state: 'detached' });
  await expect(page.locator('.cg-wrap')).toHaveClass(/orientation-white/);
  await expect(options).toHaveText([...before, 'Pawn ending']);

  // From pasted PGN: a chapter per game, named by its headers.
  dialog = await start();
  await dialog.getByLabel('From PGN').check();
  await dialog.getByLabel('PGN', { exact: true }).fill('[ChapterName "London"]\n\n1. d4 d5 2. Bf4 *\n\n[ChapterName "English"]\n\n1. c4 e5 *\n');
  await dialog.getByRole('button', { name: 'Create chapter' }).click();
  await dialog.waitFor({ state: 'detached' });
  await expect(options).toHaveText([...before, 'Pawn ending', 'London', 'English']);
  await expect(page.locator('.notation')).toContainText('2. Bf4');

  // From a PGN file: read into the box, and the typed name wins for its one game.
  dialog = await start();
  await dialog.getByLabel('From PGN').check();
  await dialog.getByLabel('PGN file').setInputFiles({ name: 'scandi.pgn', mimeType: 'application/x-chess-pgn', buffer: Buffer.from('[Event "Casual"]\n\n1. e4 d5 2. exd5 Qxd5 *\n') });
  await expect(dialog.getByLabel('PGN', { exact: true })).toHaveValue(/exd5 Qxd5/);
  await dialog.getByLabel('Chapter name').fill('Scandinavian');
  await dialog.getByRole('button', { name: 'Create chapter' }).click();
  await dialog.waitFor({ state: 'detached' });
  await expect(options).toHaveText([...before, 'Pawn ending', 'London', 'English', 'Scandinavian']);

  await sync(page);
  const files = git.textsOf();
  const meta = JSON.parse(files.get('studies/Rep0Najd/study.json')!) as { chapters: string[] };
  const added = meta.chapters.slice(before.length).map((cid) => files.get(`studies/Rep0Najd/${cid}.pgn`)!);
  expect(added).toHaveLength(4);
  expect(added[0]).toContain(`[FEN "${fen}"]\n[SetUp "1"]\n[Orientation "white"]`);
  expect(added[1]).toContain('[ChapterName "London"]');
  expect(added[1]).toContain('1. d4 d5 2. Bf4 *');
  expect(added[3]).toContain('[ChapterName "Scandinavian"]');
  expect(added[3]).toContain('1. e4 d5 2. exd5 Qxd5 *');
});

test('several chapters at once: a PGN’s games turned, merged into one, and deleted (§5.140)', async ({ page }) => {
  const git = await setUp(page);
  await card(page, 'Test repertoire').getByRole('link', { name: 'Test repertoire', exact: true }).click();
  await expect(page.locator('.notation')).toContainText('1. e4');
  const options = page.getByLabel('Chapter', { exact: true }).locator('option');
  const before = await options.allTextContents();

  // A PGN of three games makes three chapters, as an import does.
  await studyMenu(page, 'New chapter');
  let dialog = page.getByRole('dialog', { name: 'New chapter' });
  await dialog.getByLabel('Black').check();
  await dialog.getByLabel('From PGN').check();
  await dialog.getByLabel('PGN', { exact: true }).fill('[Event "Game A"]\n\n1. e4 c5 2. Nf3 d6 { Najdorf next } *\n\n[Event "Game B"]\n\n1. e4 c5 2. Nf3 Nc6 *\n\n[Event "Game C"]\n\n1. e4 c5 2. c3 Nf6 *\n');
  await dialog.getByRole('button', { name: 'Create chapter' }).click();
  await dialog.waitFor({ state: 'detached' });
  await expect(options).toHaveText([...before, 'Game A', 'Game B', 'Game C']);

  await studyMenu(page, 'Manage chapters');
  dialog = page.getByRole('dialog', { name: 'Manage chapters' });
  const box = (name: string) => dialog.getByRole('checkbox', { name: new RegExp(`^${name} `) });
  await expect(dialog.getByText(`0 of ${before.length + 3} chapters chosen`)).toBeVisible();
  // A shift-click ticks the run from the box clicked before.
  await box('Game A').click();
  await box('Game C').click({ modifiers: ['Shift'] });
  await expect(box('Game B')).toBeChecked();
  await expect(dialog.getByText(`3 of ${before.length + 3} chapters chosen`)).toBeVisible();

  // Turned, then merged into the first of them, which opens.
  await dialog.getByRole('button', { name: 'For White' }).click();
  await expect(dialog.getByRole('status')).toHaveText('3 chapters for White.');
  await expect(box('Game B')).toHaveAccessibleName('Game B White');
  page.once('dialog', (d) => void d.accept());
  await dialog.getByRole('button', { name: 'Merge into one' }).click();
  await expect(dialog.getByRole('status')).toHaveText('Merged into “Game A”.');
  await expect(box('Game B')).toHaveCount(0);
  await expect(options).toHaveText([...before, 'Game A']);
  await expect(page.getByLabel('Chapter', { exact: true })).toHaveValue(await options.last().getAttribute('value') as string);
  await expect(page.locator('.cg-wrap')).toHaveClass(/orientation-white/);

  // Deleting asks first; refused, nothing goes.
  await box('Game A').click();
  await box(before[0]!).click();
  page.once('dialog', (d) => void d.dismiss());
  await dialog.getByRole('button', { name: 'Delete 2 chapters' }).click();
  await expect(options).toHaveText([...before, 'Game A']);
  await dialog.getByRole('button', { name: 'Done' }).click();
  await dialog.waitFor({ state: 'detached' });
  await sync(page);
  const files = git.textsOf();
  const meta = JSON.parse(files.get('studies/Rep0Najd/study.json')!) as { chapters: string[] };
  expect(meta.chapters).toHaveLength(before.length + 1);
  const merged = files.get(`studies/Rep0Najd/${meta.chapters[before.length]!}.pgn`)!;
  expect(merged).toContain('[Event "Game A"]');
  expect(merged).toContain('[Orientation "white"]');
  expect(merged).toContain('1. e4 c5 2. Nf3 (2. c3 Nf6) 2... d6 { Najdorf next } (2... Nc6) *');

  // From the study's settings this time: ticked again, and deleted.
  await studyMenu(page, 'Study settings');
  await page.getByRole('dialog', { name: 'Study settings' }).getByRole('button', { name: 'Chapters…' }).click();
  await box('Game A').click();
  await box(before[0]!).click();
  page.once('dialog', (d) => void d.accept());
  await dialog.getByRole('button', { name: 'Delete 2 chapters' }).click();
  await expect(dialog.getByRole('status')).toHaveText('2 chapters deleted.');
  await expect(options).toHaveText(before.slice(1));
  await dialog.getByRole('button', { name: 'Done' }).click();
  await dialog.waitFor({ state: 'detached' });
  await sync(page);
  const after = git.textsOf();
  expect(JSON.parse(after.get('studies/Rep0Najd/study.json')!)).toMatchObject({ chapters: meta.chapters.slice(1, before.length) });
  expect(after.has(`studies/Rep0Najd/${meta.chapters[0]!}.pgn`)).toBe(false);
  expect(after.has(`studies/Rep0Najd/${meta.chapters[before.length]!}.pgn`)).toBe(false);
});

test('a study renamed from its card, and deleted from its settings in the chapter view', async ({ page }) => {
  const git = await setUp(page);
  await card(page, 'Test repertoire').getByRole('button', { name: 'Settings of Test repertoire' }).click();
  let dialog = page.getByRole('dialog', { name: 'Study settings' });
  await dialog.getByLabel('Study name').fill('Sicilian');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(card(page, 'Sicilian')).toBeVisible();
  await card(page, 'Sicilian').getByRole('link', { name: 'Sicilian', exact: true }).click();
  await expect(page.locator('.notation')).toContainText('1. e4');
  await studyMenu(page, 'Study settings');
  dialog = page.getByRole('dialog', { name: 'Study settings' });
  page.once('dialog', (d) => void d.accept());
  await dialog.getByRole('button', { name: 'Delete study' }).click();
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.getByText('No studies yet: make one, or import one.')).toBeVisible();
  await sync(page);
  expect([...git.textsOf().keys()].filter((p) => p.startsWith('studies/'))).toEqual([]);
});

test('train ↔ study: the line on the board opened editable, edited, and the session taken up again', async ({ page }) => {
  // The queue goes on by itself at a line's end here (§5.17's "go on"); train.spec.ts covers "wait".
  await walkOnce(page, { lineEnd: 'go' });
  const git = await setUp(page);
  await page.locator('.train-card').getByRole('link', { name: 'Train' }).click();
  const feedback = page.locator('.train-feedback');
  await asked(page);
  await clickSquare(page, 'c7', 'black');
  await clickSquare(page, 'c5', 'black');
  await expect(feedback).toHaveText('New move: play cxd4');

  // Study: the chapter, at the move on the board, editable.
  await page.getByRole('group', { name: 'Study or train' }).getByRole('button', { name: 'Study' }).click();
  await expect(page).toHaveURL(/#\/study\/Rep0Najd\/Ch1Najdf\?at=e4,c5,Nf3,d6,d4$/);
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 d6 d4');
  await expect(page.getByRole('group', { name: 'Study or train' }).getByRole('button', { name: 'Study' })).toHaveAttribute('aria-pressed', 'true');
  // The line goes on: 3... cxd4 4. Nxd4 Nf6, a new move of the repertoire.
  await page.locator('.move[data-path="e4 c5 Nf3 d6 d4 cxd4"]').click();
  await clickSquare(page, 'f3', 'black');
  await clickSquare(page, 'd4', 'black');
  await clickSquare(page, 'g8', 'black');
  await clickSquare(page, 'f6', 'black');
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6');

  // Train: the session again, planned from the edited chapter; 1... c5, answered, isn't asked.
  await page.getByRole('group', { name: 'Study or train' }).getByRole('button', { name: 'Train' }).click();
  await expect(page).toHaveURL(/#\/train$/);
  await expect(feedback).toHaveText('New move: play cxd4');
  await expect(page.locator('.train-line')).toContainText('1. e4 c5 2. Nf3 d6 3. d4');
  await expect(page.locator('.train-counters')).toContainText('0 due · 4 new');
  await expect(page.locator('.train-grid')).toHaveAttribute('data-phase', 'teach');
  await clickSquare(page, 'c5', 'black');
  await clickSquare(page, 'd4', 'black');
  await expect(feedback).toHaveText('New move: play Nf6');
  await expect(page.locator('.train-line')).toContainText('3. d4 cxd4 4. Nxd4');
  await clickSquare(page, 'g8', 'black');
  await clickSquare(page, 'f6', 'black');
  await expect(feedback).toHaveText(/New move learned: Nf6|New move: play Nc6/);
  await sync(page);
  // One answer each: the review before the visit, the two moves taught after it.
  await expect.poll(() => pushed(git).map((e) => [e['k'], e['card']])).toEqual([
    ['review', C5],
    ['taught', CXD4],
    ['taught', NF6_NAJDORF],
  ]);
  expect(git.textsOf().get('studies/Rep0Najd/Ch1Najdf.pgn')).toContain('3. d4 cxd4 4. Nxd4 Nf6 *');
});

test('train ↔ study from the chapter view: a repertoire study selects the line shown, the Interactive view plays from the move shown', async ({ page }) => {
  await setUp(page);
  // Before the fork: the topmost line selected, waiting; nothing asked (§5.83).
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf?at=e4,c5,Nf3`);
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3');
  const sw = page.getByRole('group', { name: 'Study or train' });
  await expect(sw.getByRole('button', { name: 'Train' })).toHaveAttribute('title', 'Train the line shown');
  await sw.getByRole('button', { name: 'Train' }).click();
  await expect(page).toHaveURL(/#\/train\/Rep0Najd\/Ch1Najdf\?at=e4,c5,Nf3&pick$/);
  await expect(page.locator('.train-grid')).toHaveAttribute('data-phase', 'pick');
  await expect(page.locator('.train-line')).toContainText('Main line · Line 1');
  await expect(page.locator('.train-line')).toContainText('2. Nf3 d6 3. d4 cxd4');

  // Back to the study, onto the other branch: that line selected.
  await sw.getByRole('button', { name: 'Study' }).click();
  await expect(page).toHaveURL(/#\/study\/Rep0Najd\/Ch1Najdf\?at=e4,c5,Nf3$/);
  await page.locator('.move[data-path="e4 c5 Nf3 Nc6"]').click();
  await sw.getByRole('button', { name: 'Train' }).click();
  await expect(page.locator('.train-line')).toContainText('Main line · Line 2');
  await expect(page.locator('.train-grid')).toHaveAttribute('data-phase', 'pick');
  // Started only when asked: that line, picked as from the list.
  await page.getByRole('button', { name: 'Train this line' }).click();
  await expect(page).toHaveURL(/#\/train\/Rep0Najd\/Ch1Najdf\?at=e4,c5,Nf3,Nc6,d4$/);
  await asked(page);

  // Left for the study, and another line browsed: that line selected, not the session taken up again.
  await sw.getByRole('button', { name: 'Study' }).click();
  await expect(sw.getByRole('button', { name: 'Train' })).toHaveAttribute('title', 'Back to the training session');
  await page.locator('.move[data-path="e4 c5 Nf3 d6"]').click();
  await sw.getByRole('button', { name: 'Train' }).click();
  await expect(page).toHaveURL(/#\/train\/Rep0Najd\/Ch1Najdf\?at=e4,c5,Nf3,d6&pick$/);
  await expect(page.locator('.train-line')).toContainText('Main line · Line 1');

  // Quiz from here, to the study at the board's move, and Train: played again from that move.
  await page.goto(`${site.url}#/play/Rep0Najd/Ch2Alapn?at=e4`);
  await asked(page);
  await page.getByRole('group', { name: 'Study or train' }).getByRole('button', { name: 'Study' }).click();
  await expect(page).toHaveURL(/#\/study\/Rep0Najd\/Ch2Alapn\?at=e4$/);
  await expect(sw.getByRole('button', { name: 'Train' })).toHaveAttribute('title', 'Back to the training session');
  await page.locator('.move[data-path="e4 c5 c3"]').click();
  await sw.getByRole('button', { name: 'Train' }).click();
  await expect(page).toHaveURL(/#\/play\/Rep0Najd\/Ch2Alapn\?at=e4,c5,c3$/);
  await asked(page);
  await expect(page.locator('.train-line')).toContainText('1. e4 c5 2. c3');
});

// The home's studies by recency (PLAN.md §5.252): the one opened last first, kept across a reload.
// Control run (2026-12-04): the home's rows sorted by name again (`byRecency` not called) fails it
// at the first order checked.
test('the studies by recency: the one opened last comes first in its panel', async ({ page }) => {
  await setUp(page);
  const reference = page.getByRole('region', { name: /^Reference/ });
  const names = () => reference.locator('.study-card-title');
  const before = await names().allTextContents();
  const make = async (name: string) => {
    await page.getByRole('button', { name: '+ New study' }).click();
    const dialog = page.getByRole('dialog', { name: 'New study' });
    await dialog.getByLabel('Study name').fill(name);
    await dialog.getByLabel('Reference').check();
    await dialog.getByLabel('First chapter').fill('One');
    await dialog.getByLabel('Study name').press('Enter');
    await expect(page).toHaveURL(/#\/study\//);
    await page.locator('.chapter-head .back').click();
  };
  // Made (and so opened) Alpha, then Zulu: Zulu first, the studies never opened after them by name.
  await make('Alpha');
  await make('Zulu');
  await expect(names()).toHaveText(['Zulu', 'Alpha', ...[...before].sort((a, b) => a.localeCompare(b))]);
  // Alpha opened from its card: first.
  await card(page, 'Alpha').getByRole('link', { name: 'Alpha', exact: true }).click();
  await expect(page.locator('.chapter-view .study-title').first()).toContainText('Alpha');
  await page.locator('.chapter-head .back').click();
  await expect(names().first()).toHaveText('Alpha');
  await expect(names().nth(1)).toHaveText('Zulu');
  // Kept on the device across a reload.
  await page.reload();
  await expect(names().first()).toHaveText('Alpha');
  await expect(names().nth(1)).toHaveText('Zulu');
});
