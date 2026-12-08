// The study page's Review panel (PLAN.md §5.216), on a desktop viewport and an emulated phone,
// over the fixture repertoire (Test repertoire, for Black: "Main line", 1. e4 c5 2. Nf3 d6
// (2... Nc6 3. d4) 3. d4 cxd4, and "Alapin", 1. e4 c5 2. c3 Nf6) with a session's list in the data
// repo: no panel without a list; the panel folded at first, its count; an item clicked goes to its
// move, in another chapter too; "Next open"; OK, taken back, a note; an item whose move is deleted
// says so; the answers in the device's log after a sync, and still there after a reload.
// Positions (§5.218): a removed line and the comment it was written into share a move and are one
// position, counted once; answered once (an event per item), taken back, one item answered on its
// own, a note on all; a position whose items are in two lists, under the first; "Changed since" on
// one item of a position while the other waits; "OK all open" after a confirmation, one taken back.
// "Look first" (§5.220): a marked position says so and comes first in its list; the heads count
// those still waiting; "Next open" goes to them first; "OK all open" leaves them waiting and says
// how many stay; answered, the mark stays on the row and leaves the counts.
// A summary first (§5.222): each position opens with what changed there as the chapter stands (a
// reply an older list took out and a newer one drilled again says so), or with the session's own
// sentence; a question's words under it; everything else under "Details", closed until opened; OK
// without opening it; the summary following an edit on the board; an entry with nothing to fold has
// no fold; and on the phone the summary wraps and the buttons stay in the row. Control (2026-11-28):
// with the fold open from the start, three of these tests fail.
// The session's words on a marked position (§5.225): every note there is shown whole outside the
// fold, under the summary, named when there are several, and not again inside it; an unmarked
// position keeps its note in the fold; on the phone the note wraps and the buttons follow it on
// one row. Control (2026-11-28): with the notes left in the fold, the new test fails.
// Priority levels (§5.265): a list's positions grouped by level, high first, each group headed with
// its open count; the heads count what is open by level; "Next open" goes high, medium, low; "OK all
// low" answers the low ones alone and "OK all open" leaves high waiting, each asking first and naming
// the counts; their answers carry which button gave them; an older list ("first" alone) reads as
// high and medium, with no "OK all low"; on the phone the heads and both buttons stay in the panel.
// "Look first" (above) is high since then: the tests of §5.220 and §5.225 read it so.
import { test, expect, type Page } from '@playwright/test';
import { writeReviewList, type ReviewList } from '../../src/core/study/reviewList.ts';
import { REPO, TOKEN } from '../support/syncWorld.ts';
import { clickSquare, openMoveMenu } from './board.ts';
import { serveGithub, world } from './github.ts';
import { serveSite, type SiteServer } from './server.ts';

let site: SiteServer;
test.beforeAll(async () => {
  site = await serveSite();
});
test.afterAll(async () => {
  await site.close();
});

const LIST: ReviewList = {
  v: 1,
  sid: 'Rep0Najd',
  name: 'batch-1',
  title: 'Sicilian batch 1',
  created: '2026-11-27T18:00:00.000Z',
  chapters: { Ch1Najdf: 'Main line', Ch2Alapn: 'Alapin' },
  items: [
    { id: 'Ch1Najdf.move.e4,c5,Nf3,d6', cid: 'Ch1Najdf', kind: 'move', at: ['e4', 'c5', 'Nf3', 'd6'], lead: '1. e4 c5 2. Nf3', part: 'd6', san: 'd6', detail: ['was: 1. e4 c5 2. Nf3 Nc6 3. d4', 'now: 1. e4 c5 2. Nf3 d6 3. d4 cxd4'] },
    { id: 'Ch1Najdf.added.e4,c5,Nf3,Nc6', cid: 'Ch1Najdf', kind: 'added', at: ['e4', 'c5', 'Nf3', 'Nc6'], lead: '1. e4 c5 2. Nf3', part: 'Nc6 3. d4', text: 'Kept as a side line for the move order.' },
    { id: 'Ch2Alapn.question.e4,c5,c3,Nf6', cid: 'Ch2Alapn', kind: 'question', at: ['e4', 'c5', 'c3', 'Nf6'], lead: '1. e4 c5 2. c3', part: 'Nf6', text: 'Drill 3. e5 Nd5 here, or leave it to the comment?' },
  ],
};

/** A chapter as long as a real one: the Main line, then the kings stepping aside and back 150 times. */
const LONG = `[Event "Test repertoire: Main line"]\n[Result "*"]\n[StudyName "Test repertoire"]\n[ChapterName "Main line"]\n[Orientation "black"]\n\n1. e4 c5 2. Nf3 d6 (2... Nc6 3. d4) 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Be2 e5 7. Nb3 Be7 8. O-O O-O ${Array.from({ length: 150 }, (_, i) => `${9 + 2 * i}. Kh1 Kh8 ${10 + 2 * i}. Kg1 Kg8`).join(' ')} *\n`;

// A batch split by priority, as a session did by hand. At 2. Nf3 a reply taken out and written into
// the comment: two items of one list. At 2. c3 the same, the removed line in the low list.
const BATCH: ReviewList = {
  v: 1,
  sid: 'Rep0Najd',
  name: 'batch-2',
  title: 'Sicilian batch 2',
  created: '2026-11-28T09:00:00.000Z',
  chapters: { Ch1Najdf: 'Main line', Ch2Alapn: 'Alapin' },
  items: [
    { id: 'Ch1Najdf.comment.e4,c5,Nf3', cid: 'Ch1Najdf', kind: 'comment', at: ['e4', 'c5', 'Nf3'], lead: '1. e4 c5', part: '2. Nf3', detail: ['added after the old text: (2... e6 3. d4)'] },
    { id: 'Ch1Najdf.removed.e4,c5,Nf3,e6', cid: 'Ch1Najdf', kind: 'removed', at: ['e4', 'c5', 'Nf3'], lead: '1. e4 c5 2. Nf3', part: 'e6 3. d4', san: 'e6', text: 'You never met it.' },
    { id: 'Ch2Alapn.question.e4,c5,c3,Nf6', cid: 'Ch2Alapn', kind: 'question', at: ['e4', 'c5', 'c3', 'Nf6'], lead: '1. e4 c5 2. c3', part: 'Nf6', text: 'Drill 3. e5 Nd5 here?' },
    { id: 'Ch2Alapn.comment.e4,c5,c3', cid: 'Ch2Alapn', kind: 'comment', at: ['e4', 'c5', 'c3'], lead: '1. e4 c5', part: '2. c3', detail: ['was: Solid.', 'now: Solid. (2... d5 3. exd5)'] },
  ],
};
const LOW: ReviewList = {
  ...BATCH,
  name: 'batch-2-low',
  title: 'Sicilian batch 2, low priority',
  created: '2026-11-28T08:59:00.000Z',
  items: [
    { id: 'Ch2Alapn.removed.e4,c5,c3,d5', cid: 'Ch2Alapn', kind: 'removed', at: ['e4', 'c5', 'c3'], lead: '1. e4 c5 2. c3', part: 'd5 3. exd5', san: 'd5' },
    { id: 'Ch1Najdf.glyphs.e4,c5,Nf3,d6', cid: 'Ch1Najdf', kind: 'glyphs', at: ['e4', 'c5', 'Nf3', 'd6'], lead: '1. e4 c5 2. Nf3', part: 'd6', detail: ['none → !'] },
    { id: 'Ch1Najdf.arrows.e4,c5,Nf3,d6,d4', cid: 'Ch1Najdf', kind: 'arrows', at: ['e4', 'c5', 'Nf3', 'd6', 'd4'], lead: '1. e4 c5 2. Nf3 d6', part: '3. d4', detail: ['added Gd4d5'] },
  ],
};

async function setUp(page: Page, lists: boolean | ReviewList[], long: boolean | Record<string, string> = false) {
  const w = world();
  const files = (lists === true ? [LIST] : lists || []).map((l) => [`review/Rep0Najd/${l.name}.json`, writeReviewList(l)] as [string, string]);
  // The session's chapters with its lists: a long one, or each chapter's file by its id.
  const chapters = long === true ? { Ch1Najdf: LONG } : long || {};
  if (files.length) w.git.commitIfHead(w.git.head, 'session: a Sicilian batch', new Map([...files, ...Object.entries(chapters).map(([cid, text]) => [`studies/Rep0Najd/${cid}.pgn`, text] as [string, string])]), []);
  await serveGithub(page, w.github);
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  return w;
}

const panel = (page: Page) => page.locator('details.review-panel');
const item = (page: Page, n: number) => panel(page).locator('.review-item').nth(n);
const count = (page: Page) => page.getByTestId('review-count');

test('no list for the study: no panel', async ({ page }) => {
  await setUp(page, false);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf`);
  await expect(page.locator('.notation .move').first()).toBeVisible();
  await expect(panel(page)).toHaveCount(0);
});

test('a long chapter: the folded panel keeps its row under the notation, and opened its items can be reached (the owner’s report, 2026-11-27)', async ({ page }) => {
  await setUp(page, true, true);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf`);
  await expect(page.locator('.notation .move').nth(600)).toBeAttached();
  const head = panel(page).locator('> summary');
  await head.scrollIntoViewIfNeeded();
  await expect(head).toBeInViewport({ ratio: 1 });
  expect((await panel(page).boundingBox())!.height).toBeGreaterThanOrEqual(28);
  await head.click();
  await item(page, 0).locator('.review-go').click();
  await expect(page.locator('.notation .move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 d6');
  await item(page, 2).getByRole('button', { name: 'OK', exact: true }).scrollIntoViewIfNeeded();
  await expect(item(page, 2).getByRole('button', { name: 'OK', exact: true })).toBeInViewport({ ratio: 1 });
  // The notation keeps room of its own beside the open panel.
  expect((await page.locator('.cv-panel .notation').boundingBox())!.height).toBeGreaterThanOrEqual(120);
});

test('a session’s list: folded at first; an item goes to its move; answered in place, and the answers reach the log', async ({ page }) => {
  const w = await setUp(page, true);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf`);
  await expect(page.locator('.notation .move').first()).toBeVisible();

  // Folded until opened, with what waits.
  await expect(panel(page)).toHaveCount(1);
  await expect(panel(page)).not.toHaveAttribute('open', '');
  await expect(panel(page).locator('> summary')).toHaveText(/Review\s+3 positions open\s+of 3/);
  await expect(item(page, 0)).toBeHidden();
  await panel(page).locator('> summary').click();
  await expect(panel(page).locator('.review-list > summary')).toHaveText(/Sicilian batch 1\s+3 positions open of 3/);
  await expect(panel(page).locator('.review-chapter')).toHaveText(['Main line', 'Alapin']);
  await expect(item(page, 0)).toContainText('My move');
  await expect(item(page, 0).locator('.review-part')).toHaveText('d6');
  // Each opens with what changed; the session's note and the lines are under "Details".
  await expect(sum(page, 0)).toHaveText('My move is now 2... d6, in place of 2... Nc6.');
  await expect(sum(page, 1)).toHaveText('Added, drilled: 2... Nc6 3. d4.');
  await expect(item(page, 1).getByText('Kept as a side line for the move order.')).toBeHidden();
  await details(page, 1).locator('> summary').click();
  await expect(item(page, 1).getByText('Kept as a side line for the move order.')).toBeVisible();
  // A question is its own words, outside any fold.
  await expect(sum(page, 2)).toHaveCount(0);
  await expect(item(page, 2).getByText('Drill 3. e5 Nd5 here, or leave it to the comment?')).toBeVisible();
  await expect(details(page, 2)).toHaveCount(0);

  // "Next open" starts at the first; an item clicked goes to its move and is marked as the place.
  await panel(page).getByRole('button', { name: 'Next open' }).click();
  await expect(page).toHaveURL(/#\/study\/Rep0Najd\/Ch1Najdf\?at=e4,c5,Nf3,d6$/);
  await expect(page.locator('.notation .move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 d6');
  await expect(item(page, 0)).toHaveClass(/\bhere\b/);
  await item(page, 1).locator('.review-go').click();
  await expect(page.locator('.notation .move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 Nc6');
  await expect(item(page, 1)).toHaveClass(/\bhere\b/);
  await expect(item(page, 0)).not.toHaveClass(/\bhere\b/);

  // OK on the first: counted, shown, pressed.
  await item(page, 0).getByRole('button', { name: 'OK', exact: true }).click();
  await expect(count(page)).toHaveText('2 positions open');
  await expect(item(page, 0).locator('.review-state')).toHaveText('OK');
  await expect(item(page, 0).getByRole('button', { name: 'OK', exact: true })).toHaveAttribute('aria-pressed', 'true');

  // The other chapter's item: the board goes there, the panel stays as it was left. A note alone answers it.
  await item(page, 2).locator('.review-go').click();
  await expect(page).toHaveURL(/#\/study\/Rep0Najd\/Ch2Alapn\?at=e4,c5,c3,Nf6$/);
  await expect(page.locator('.notation .move.current')).toHaveAttribute('data-path', 'e4 c5 c3 Nf6');
  await expect(panel(page)).toHaveAttribute('open', '');
  await item(page, 2).getByRole('button', { name: 'Note' }).click();
  // Typed into the field, the keys are the note's, not the board's.
  await item(page, 2).getByLabel('Your note').pressSequentially('ask me later, f is fine');
  await item(page, 2).getByLabel('Your note').press('Enter');
  await expect(item(page, 2).locator('.review-note')).toHaveText('You: ask me later, f is fine');
  await expect(item(page, 2).locator('.review-state')).toHaveText('Noted');
  await expect(count(page)).toHaveText('1 position open');
  await expect(page.locator('.notation .move.current')).toHaveAttribute('data-path', 'e4 c5 c3 Nf6');

  // The side line deleted in the chapter: its item says the chapter changed, and nothing waits.
  await panel(page).getByRole('button', { name: 'Next open' }).click();
  await expect(page.locator('.notation .move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 Nc6');
  await openMoveMenu(page, 'e4 c5 Nf3 Nc6');
  await page.getByRole('menuitem', { name: 'Delete from here' }).click();
  await expect(item(page, 1).locator('.review-state')).toHaveText('Changed since');
  await expect(sum(page, 1)).toHaveText('2... Nc6 3. d4 is no longer in the chapter.');
  await expect(count(page)).toHaveText('all answered');
  await expect(panel(page).getByRole('button', { name: 'Next open' })).toHaveCount(0);

  // "No" with the note kept; the same button again takes the answer back, the note staying.
  await item(page, 2).getByRole('button', { name: 'No', exact: true }).click();
  await expect(item(page, 2).locator('.review-state')).toHaveText('No');
  await item(page, 2).getByRole('button', { name: 'No', exact: true }).click();
  await expect(item(page, 2).locator('.review-state')).toHaveText('Noted');

  // Synced: the answers are lines of this device's log, under each item's card.
  await page.locator('.chip').click();
  const log = () => [...w.git.textsOf()].filter(([p]) => p.startsWith('progress/')).map(([, t]) => t).join('');
  await expect.poll(() => (log().match(/"k":"answer"/g) ?? []).length, { timeout: 15_000 }).toBe(4);
  expect(log()).toContain('"k":"answer","card":"v|Rep0Najd|batch-1|Ch1Najdf.move.e4,c5,Nf3,d6","a":"ok"');
  expect(log()).toContain('"k":"answer","card":"v|Rep0Najd|batch-1|Ch2Alapn.question.e4,c5,c3,Nf6","a":"open","note":"ask me later, f is fine"');
  expect(log()).toContain('"a":"no","note":"ask me later, f is fine"');
  // The list itself is the session's: the device never wrote it.
  expect(w.git.textsOf().get('review/Rep0Najd/batch-1.json')).toBe(writeReviewList(LIST));

  // A reload: folded again, the answers as they were.
  await page.reload();
  await expect(panel(page)).not.toHaveAttribute('open', '');
  await expect(count(page)).toHaveText('all answered');
  await panel(page).locator('> summary').click();
  // Nothing waits, so the list inside is folded too: opened, the states are there.
  await panel(page).locator('.review-list > summary').click();
  await expect(panel(page).locator('.review-state')).toHaveText(['OK', 'Changed since', 'Noted']);
});

const list = (page: Page, n: number) => panel(page).locator('.review-list').nth(n);
/** A position's summary, and the fold that holds everything else it has. */
const sum = (page: Page, n: number) => item(page, n).locator('> .review-sum');
const details = (page: Page, n: number) => item(page, n).locator('> details.review-details');
const change = (page: Page, n: number, m: number) => item(page, n).locator('.review-change').nth(m);
/** A position's own row of buttons (each of its items has one too, once asked for). */
const answer = (page: Page, n: number) => item(page, n).getByRole('group', { name: 'Your answer', exact: true });
const log = (w: ReturnType<typeof world>) => [...w.git.textsOf()].filter(([p]) => p.startsWith('progress/')).map(([, t]) => t).join('');

test('items at one move are one position: counted and answered once, one of them on its own, changed since in part, its items in two lists', async ({ page }) => {
  const w = await setUp(page, [BATCH, LOW]);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf`);
  await expect(page.locator('.notation .move').first()).toBeVisible();
  await panel(page).locator('> summary').click();

  // Seven items at five positions. The low list's removed line is with its comment, under the newer list.
  await expect(panel(page).locator('> summary')).toHaveText(/Review\s+5 positions open\s+of 5/);
  await expect(list(page, 0).locator('> summary')).toHaveText(/Sicilian batch 2\s+3 positions open of 3/);
  await expect(list(page, 1).locator('> summary')).toHaveText(/Sicilian batch 2, low priority\s+2 positions open of 2/);
  await expect(panel(page).locator('.review-item')).toHaveCount(5);
  await expect(list(page, 0).locator('.review-item')).toHaveCount(3);

  // The position: the move as its head, and under "Details" the comment's change, the line taken out, the session's words.
  await expect(item(page, 0).locator('> .review-go .review-part')).toHaveText('2. Nf3');
  await expect(details(page, 0)).not.toHaveAttribute('open', '');
  await expect(change(page, 0, 0)).toBeHidden();
  await details(page, 0).locator('> summary').click();
  await expect(item(page, 0).locator('.review-change')).toHaveCount(2);
  await expect(change(page, 0, 0)).toContainText('Comment');
  await expect(change(page, 0, 0).getByText('added after the old text: (2... e6 3. d4)')).toBeVisible();
  await expect(change(page, 0, 1)).toContainText('Removed');
  await expect(change(page, 0, 1).locator('.review-part')).toHaveText('e6 3. d4');
  await expect(change(page, 0, 1)).toContainText('You never met it.');
  await item(page, 0).locator('> .review-go').click();
  await expect(page.locator('.notation .move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3');
  await expect(item(page, 0)).toHaveClass(/\bhere\b/);

  // One OK for both items; the same button takes both back.
  await answer(page, 0).getByRole('button', { name: 'OK', exact: true }).click();
  await expect(count(page)).toHaveText('4 positions open');
  await expect(item(page, 0).locator('> .review-state')).toHaveText('OK');
  await expect(answer(page, 0).getByRole('button', { name: 'OK', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await answer(page, 0).getByRole('button', { name: 'OK', exact: true }).click();
  await expect(count(page)).toHaveText('5 positions open');
  await expect(item(page, 0).locator('> .review-state')).toHaveCount(0);

  // One item on its own: No to the removed line leaves the comment waiting; OK to the comment, and nothing waits there.
  await details(page, 0).getByRole('button', { name: 'One by one' }).click();
  await item(page, 0).getByRole('group', { name: 'Your answer to Removed' }).getByRole('button', { name: 'No', exact: true }).click();
  await expect(change(page, 0, 1).locator('.review-state')).toHaveText('No');
  await expect(change(page, 0, 0).locator('.review-state')).toHaveCount(0);
  await expect(count(page)).toHaveText('5 positions open');
  await expect(answer(page, 0).getByRole('button', { name: 'No', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await item(page, 0).getByRole('group', { name: 'Your answer to Comment' }).getByRole('button', { name: 'OK', exact: true }).click();
  await expect(count(page)).toHaveText('4 positions open');
  await expect(item(page, 0).locator('.review-change .review-state')).toHaveText(['OK', 'No']);
  await expect(item(page, 0).locator('> .review-state')).toHaveCount(0);

  // A note on the position goes to both, each keeping its answer, and is said once.
  await details(page, 0).getByRole('button', { name: 'One by one' }).click();
  await answer(page, 0).getByRole('button', { name: 'Note' }).click();
  await item(page, 0).getByLabel('Your note').pressSequentially('see h6 too');
  await item(page, 0).getByLabel('Your note').press('Enter');
  await expect(item(page, 0).locator('.review-note')).toHaveText(['You: see h6 too']);
  await expect(item(page, 0).locator('.review-change .review-state')).toHaveText(['OK', 'No']);

  // The position whose items are in two lists: the comment of this list, the removed line of the other, named.
  await expect(item(page, 2).locator('> .review-go .review-part')).toHaveText('2. c3');
  await details(page, 2).locator('> summary').click();
  await expect(change(page, 2, 0).getByText('now: Solid. (2... d5 3. exd5)')).toBeVisible();
  await expect(change(page, 2, 1).locator('.review-part')).toHaveText('d5 3. exd5');
  await expect(change(page, 2, 1).locator('.review-from')).toHaveText('from Sicilian batch 2, low priority');
  await expect(change(page, 2, 0).locator('.review-from')).toHaveCount(0);

  // The removed reply played again in the chapter: that item says so, the comment still waits. OK then
  // answers the comment and leaves the edit as the other's answer.
  await item(page, 2).locator('> .review-go').click();
  await expect(page).toHaveURL(/#\/study\/Rep0Najd\/Ch2Alapn\?at=e4,c5,c3$/);
  await expect(page.locator('.notation .move.current')).toHaveAttribute('data-path', 'e4 c5 c3');
  await clickSquare(page, 'd7', 'black');
  await clickSquare(page, 'd5', 'black');
  await expect(page.locator('.notation .move.current')).toHaveAttribute('data-path', 'e4 c5 c3 d5');
  await expect(change(page, 2, 1).locator('.review-state')).toHaveText('Changed since');
  await expect(change(page, 2, 0).locator('.review-state')).toHaveCount(0);
  await expect(sum(page, 2)).toContainText('2... d5 is drilled again (an earlier list had made it a clickable line).');
  await expect(count(page)).toHaveText('4 positions open');
  await answer(page, 2).getByRole('button', { name: 'OK', exact: true }).click();
  await expect(count(page)).toHaveText('3 positions open');
  await expect(item(page, 2).locator('.review-change .review-state')).toHaveText(['OK', 'Changed since']);
  await expect(answer(page, 2).getByRole('button', { name: 'OK', exact: true })).toHaveAttribute('aria-pressed', 'true');

  // Synced: an event per item, each under its own list's card; none for the item the edit answered.
  await page.locator('.chip').click();
  await expect.poll(() => (log(w).match(/"k":"answer"/g) ?? []).length, { timeout: 15_000 }).toBe(9);
  expect(log(w)).toContain('"card":"v|Rep0Najd|batch-2|Ch1Najdf.comment.e4,c5,Nf3","a":"ok","note":"see h6 too"');
  expect(log(w)).toContain('"card":"v|Rep0Najd|batch-2|Ch1Najdf.removed.e4,c5,Nf3,e6","a":"no","note":"see h6 too"');
  expect(log(w)).toContain('"card":"v|Rep0Najd|batch-2|Ch2Alapn.comment.e4,c5,c3","a":"ok"');
  expect(log(w)).not.toContain('batch-2-low');

  // A reload: the same positions wait.
  await page.reload();
  await expect(count(page)).toHaveText('3 positions open');
});

test('"OK all open" on a list: asked first, every item still waiting under it answered, one taken back', async ({ page }) => {
  const w = await setUp(page, [BATCH, LOW]);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf`);
  await expect(page.locator('.notation .move').first()).toBeVisible();
  await panel(page).locator('> summary').click();
  await expect(count(page)).toHaveText('5 positions open');

  // Asked first: Cancel answers nothing.
  await list(page, 1).getByRole('button', { name: 'OK all open…' }).click();
  await expect(list(page, 1).getByRole('group', { name: 'OK all open' })).toContainText('OK for the 2 positions still open in this list (2 medium)? Each can be taken back.');
  await list(page, 1).getByRole('button', { name: 'Cancel' }).click();
  await expect(count(page)).toHaveText('5 positions open');
  await list(page, 1).getByRole('button', { name: 'OK all open…' }).click();
  await list(page, 1).getByRole('button', { name: 'OK all 2' }).click();
  await expect(count(page)).toHaveText('3 positions open');
  await expect(list(page, 1).locator('> summary')).toHaveText(/Sicilian batch 2, low priority\s+2 positions, all answered/);
  await expect(list(page, 1).locator('.review-item > .review-state')).toHaveText(['OK', 'OK']);
  await expect(list(page, 1).getByRole('button', { name: 'OK all open…' })).toHaveCount(0);

  // One of them taken back, as any answer: it waits again, and the list offers the button again.
  await answer(page, 3).getByRole('button', { name: 'OK', exact: true }).click();
  await expect(count(page)).toHaveText('4 positions open');
  await expect(list(page, 1).locator('> summary')).toHaveText(/1 position open of 2/);

  // The newer list: what waits under it, the other list's removed line at 2. c3 with it. An answer given before stays.
  await item(page, 1).getByRole('button', { name: 'No', exact: true }).click();
  await expect(count(page)).toHaveText('3 positions open');
  await list(page, 0).getByRole('button', { name: 'OK all open…' }).click();
  await list(page, 0).getByRole('button', { name: 'OK all 2' }).click();
  await expect(count(page)).toHaveText('1 position open');
  await expect(list(page, 0).locator('.review-item > .review-state')).toHaveText(['OK', 'No', 'OK']);

  await page.locator('.chip').click();
  await expect.poll(() => (log(w).match(/"k":"answer"/g) ?? []).length, { timeout: 15_000 }).toBe(8);
  expect(log(w)).toContain('"card":"v|Rep0Najd|batch-2-low|Ch2Alapn.removed.e4,c5,c3,d5","a":"ok"');
  expect(log(w)).toContain('"card":"v|Rep0Najd|batch-2|Ch2Alapn.question.e4,c5,c3,Nf6","a":"no"');
  expect((log(w).match(/"card":"v\|Rep0Najd\|batch-2\|Ch2Alapn.question[^\n]*"a":"ok"/g) ?? []).length).toBe(0);
});

// A batch as the audit writes it: one list, the session's marks on what to read first. The marked
// positions are the third and the fourth in the file.
const MARKED: ReviewList = {
  v: 1,
  sid: 'Rep0Najd',
  name: 'batch-6',
  title: 'Sicilian batch 6',
  created: '2026-11-28T12:00:00.000Z',
  chapters: { Ch1Najdf: 'Main line', Ch2Alapn: 'Alapin' },
  items: [
    { id: 'Ch1Najdf.glyphs.e4,c5,Nf3,d6', cid: 'Ch1Najdf', kind: 'glyphs', at: ['e4', 'c5', 'Nf3', 'd6'], lead: '1. e4 c5 2. Nf3', part: 'd6', detail: ['none → !'] },
    { id: 'Ch1Najdf.arrows.e4,c5,Nf3,d6,d4', cid: 'Ch1Najdf', kind: 'arrows', at: ['e4', 'c5', 'Nf3', 'd6', 'd4'], lead: '1. e4 c5 2. Nf3 d6', part: '3. d4', detail: ['added Gd4d5'] },
    { id: 'Ch1Najdf.comment.e4,c5,Nf3', cid: 'Ch1Najdf', kind: 'comment', at: ['e4', 'c5', 'Nf3'], lead: '1. e4 c5', part: '2. Nf3', detail: ['added after the old text: (2... e6 3. d4)'] },
    { id: 'Ch1Najdf.removed.e4,c5,Nf3,e6', cid: 'Ch1Najdf', kind: 'removed', at: ['e4', 'c5', 'Nf3'], lead: '1. e4 c5 2. Nf3', part: 'e6 3. d4', san: 'e6', text: 'Your line: found by 81% of 2000 players, so a clickable. A judgement.', first: true },
    { id: 'Ch1Najdf.question.e4,c5,Nf3,d6,d4,cxd4', cid: 'Ch1Najdf', kind: 'question', at: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4'], lead: '1. e4 c5 2. Nf3 d6 3. d4', part: 'cxd4', text: 'A rule for the next batches: "a recapture gets a sentence, not a line". Accept?', first: true },
  ],
};

test('"look first" (an older list, read as high since §5.265): marked positions come first under "High priority"; the heads count them; "Next open" goes to them first; "OK all open" leaves them waiting', async ({ page }) => {
  const w = await setUp(page, [MARKED]);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf`);
  await expect(page.locator('.notation .move').first()).toBeVisible();
  // Folded, the panel's head already says what is open by level: the marked ones high, the others medium.
  await expect(panel(page).locator('> summary')).toHaveText(/Review\s+4 positions open\s+of 4\s+· 2 high, 2 medium/);
  await panel(page).locator('> summary').click();
  await expect(list(page, 0).locator('> summary')).toHaveText(/Sicilian batch 6\s+4 positions open of 4\s+· 2 high, 2 medium/);

  // The two marked positions first, under "High priority"; the others after them, in the file's order.
  await expect(panel(page).locator('.review-item > .review-go .review-part')).toHaveText(['2. Nf3', 'cxd4', 'd6', '3. d4']);
  await expect(list(page, 0).locator('.review-level-head')).toHaveText([/High priority\s+2 open of 2/, /Medium priority\s+2 open of 2/]);
  await expect(panel(page).locator('.review-level[data-level="high"] .review-item')).toHaveCount(2);
  await expect(panel(page).locator('.review-item.is-high')).toHaveCount(2);
  // No "OK all low": an older list has nothing low.
  await expect(list(page, 0).getByRole('button', { name: 'OK all low…' })).toHaveCount(0);
  // The group's head is inside the panel on the phone too, not pushed off it.
  await expect(list(page, 0).locator('.review-level-head').first()).toBeInViewport({ ratio: 1 });

  // "Next open" from an unmarked position still goes to the marked ones first.
  await item(page, 3).locator('> .review-go').click();
  await expect(page.locator('.notation .move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 d6 d4');
  await panel(page).getByRole('button', { name: 'Next open' }).click();
  await expect(page.locator('.notation .move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3');
  await panel(page).getByRole('button', { name: 'Next open' }).click();
  await expect(page.locator('.notation .move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 d6 d4 cxd4');

  // "OK all open" answers the two unmarked positions only, and says so before it does.
  await list(page, 0).getByRole('button', { name: 'OK all open…' }).click();
  await expect(list(page, 0).getByRole('group', { name: 'OK all open' })).toContainText('OK for the 2 positions still open in this list (2 medium)? The 2 of high priority stay open. Each can be taken back.');
  await list(page, 0).getByRole('button', { name: 'OK all 2' }).click();
  await expect(count(page)).toHaveText('2 positions open');
  await expect(panel(page).locator('.review-item.is-waiting > .review-go .review-part')).toHaveText(['2. Nf3', 'cxd4']);
  await expect(list(page, 0).locator('> summary')).toHaveText(/2 positions open of 4\s+· 2 high$/);
  // Only marked positions wait: nothing is left for the button to answer.
  await expect(list(page, 0).getByRole('button', { name: 'OK all open…' })).toHaveCount(0);

  // A marked position answered: its mark stays on the row, the counts drop. Both answered: no count of them is left.
  await answer(page, 0).getByRole('button', { name: 'No', exact: true }).click();
  await expect(list(page, 0).locator('> summary')).toHaveText(/1 position open of 4\s+· 1 high$/);
  await expect(item(page, 0)).toHaveClass(/\bis-high\b/);
  await answer(page, 1).getByRole('button', { name: 'OK', exact: true }).click();
  await expect(count(page)).toHaveText('all answered');
  await expect(panel(page).locator('.review-levels')).toHaveCount(0);

  // Synced: the two "OK all" answers, the No for both items at 2. Nf3, the OK for the question.
  await page.locator('.chip').click();
  await expect.poll(() => (log(w).match(/"k":"answer"/g) ?? []).length, { timeout: 15_000 }).toBe(5);
  expect(log(w)).toContain('"card":"v|Rep0Najd|batch-6|Ch1Najdf.removed.e4,c5,Nf3,e6","a":"no"');
  expect(log(w)).toContain('"card":"v|Rep0Najd|batch-6|Ch1Najdf.glyphs.e4,c5,Nf3,d6","a":"ok"');
});

// Two lists stacked on 2. Nf3, as the owner's four were on 2026-11-28: the older one took two
// replies out of the drilled lines and wrote them into a new comment; the newer one drilled
// 2... Nc6 again and took its line out of the comment. In the Alapin the session wrote its own
// summary, and asks a question.
const STACK = {
  Ch1Najdf: `[Event "Test repertoire: Main line"]\n[Result "*"]\n[StudyName "Test repertoire"]\n[ChapterName "Main line"]\n[Orientation "black"]\n\n1. e4 c5 2. Nf3 { Develops. (2... e6 3. d4) } 2... d6 (2... Nc6 3. d4) 3. d4 cxd4 *\n`,
  Ch2Alapn: `[Event "Test repertoire: Alapin"]\n[Result "*"]\n[StudyName "Test repertoire"]\n[ChapterName "Alapin"]\n[Orientation "black"]\n\n1. e4 c5 2. c3 { Solid. (2... d5 3. exd5) } 2... Nf6 *\n`,
};
const OWN = '2... d5 3. exd5 is a clickable line now: it is reached about 1 in 14,000 games and easy to answer.';
const OLDER: ReviewList = {
  v: 1,
  sid: 'Rep0Najd',
  name: 'batch-7-low',
  title: 'Sicilian batch 7, low priority',
  created: '2026-11-28T13:00:00.000Z',
  chapters: { Ch1Najdf: 'Main line' },
  items: [
    { id: 'Ch1Najdf.comment.e4,c5,Nf3', cid: 'Ch1Najdf', kind: 'comment', at: ['e4', 'c5', 'Nf3'], lead: '1. e4 c5', part: '2. Nf3', detail: ['now: Develops. (2... e6 3. d4) (2... Nc6 3. d4)'] },
    { id: 'Ch1Najdf.removed.e4,c5,Nf3,e6', cid: 'Ch1Najdf', kind: 'removed', at: ['e4', 'c5', 'Nf3'], lead: '1. e4 c5 2. Nf3', part: 'e6 3. d4', san: 'e6', text: 'About 1 in 14,276 games over all move orders: under the guide, and not sharp or hard to find. Now a clickable on 2.Nf3.' },
    { id: 'Ch1Najdf.removed.e4,c5,Nf3,Nc6', cid: 'Ch1Najdf', kind: 'removed', at: ['e4', 'c5', 'Nf3'], lead: '1. e4 c5 2. Nf3', part: 'Nc6 3. d4', san: 'Nc6', text: 'About 1 in 14,588 games. Now a clickable on 2.Nf3.' },
  ],
};
const NEWER: ReviewList = {
  v: 1,
  sid: 'Rep0Najd',
  name: 'batch-7',
  title: 'Sicilian batch 7',
  created: '2026-11-28T14:00:00.000Z',
  chapters: { Ch1Najdf: 'Main line', Ch2Alapn: 'Alapin' },
  items: [
    { id: 'Ch1Najdf.comment.e4,c5,Nf3', cid: 'Ch1Najdf', kind: 'comment', at: ['e4', 'c5', 'Nf3'], lead: '1. e4 c5', part: '2. Nf3', detail: ['was: Develops. (2... e6 3. d4) (2... Nc6 3. d4)', 'now: Develops. (2... e6 3. d4)'] },
    { id: 'Ch1Najdf.added.e4,c5,Nf3,Nc6', cid: 'Ch1Najdf', kind: 'added', at: ['e4', 'c5', 'Nf3', 'Nc6'], lead: '1. e4 c5 2. Nf3', part: 'Nc6 3. d4', text: 'Back as drilled. 3. d4 is hard: found by 38% of 2000 players.' },
    { id: 'Ch2Alapn.comment.e4,c5,c3', cid: 'Ch2Alapn', kind: 'comment', at: ['e4', 'c5', 'c3'], lead: '1. e4 c5', part: '2. c3', detail: ['was: Solid.', 'now: Solid. (2... d5 3. exd5)'] },
    { id: 'Ch2Alapn.removed.e4,c5,c3,d5', cid: 'Ch2Alapn', kind: 'removed', at: ['e4', 'c5', 'c3'], lead: '1. e4 c5 2. c3', part: 'd5 3. exd5', san: 'd5', text: 'Found by 81% of 2000 players.', summary: OWN },
    { id: 'Ch2Alapn.question.e4,c5,c3,Nf6', cid: 'Ch2Alapn', kind: 'question', at: ['e4', 'c5', 'c3', 'Nf6'], lead: '1. e4 c5 2. c3', part: 'Nf6', text: 'Drill 3. e5 Nd5 here?' },
  ],
};

test('a summary first: what changed as the chapter stands, across two lists; the session’s own; the rest under "Details"; answered without opening it', async ({ page }) => {
  const w = await setUp(page, [NEWER, OLDER], STACK);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf`);
  await expect(page.locator('.notation .move').first()).toBeVisible();
  await panel(page).locator('> summary').click();
  // Main line: 2. Nf3, then 2... Nc6; Alapin: 2. c3, then the question.
  await expect(panel(page).locator('.review-item > .review-go .review-part')).toHaveText(['2. Nf3', 'Nc6 3. d4', '2. c3', 'Nf6']);

  // 2. Nf3, four items of two lists: 2... e6 is a line of the comment, 2... Nc6 is drilled again, not "removed".
  await expect(sum(page, 0)).toHaveText('2... e6 3. d4 is now a clickable line in the comment, no longer drilled. 2... Nc6 3. d4 is drilled again (an earlier list had made it a clickable line). New comment.');
  await expect(sum(page, 0)).toHaveAttribute('data-own', 'computed');
  // The reply added again, a position of its own: the same word for it.
  await expect(sum(page, 1)).toHaveText('2... Nc6 3. d4 is drilled again (an earlier list had made it a clickable line).');
  await expect(item(page, 1).locator('> .review-go .review-kind')).toHaveCount(0);
  // The session's own sentence in place of the computed one; a question as its words, with no fold.
  await expect(sum(page, 2)).toHaveText(OWN);
  await expect(sum(page, 2)).toHaveAttribute('data-own', 'session');
  await expect(sum(page, 3)).toHaveCount(0);
  await expect(item(page, 3).locator('> .review-question')).toHaveText('Drill 3. e5 Nd5 here?');
  await expect(details(page, 3)).toHaveCount(0);

  // Everything else is folded: closed, nothing of it shows; the buttons are outside it.
  await expect(panel(page).locator('details.review-details')).toHaveCount(3);
  await expect(panel(page).locator('details.review-details[open]')).toHaveCount(0);
  await expect(item(page, 0).locator('.review-change').first()).toBeHidden();
  await expect(item(page, 0).getByRole('button', { name: 'One by one' })).toBeHidden();
  await expect(item(page, 2).getByText('Found by 81% of 2000 players.')).toBeHidden();
  for (const name of ['OK', 'No', 'Note']) await expect(answer(page, 0).getByRole('button', { name, exact: true })).toBeVisible();

  // The summary wraps inside its entry, and nothing pushes the buttons off the row (the phone's width most of all).
  const box = async (l: ReturnType<typeof sum>) => (await l.boundingBox())!;
  const [entry, text, buttons] = [await box(item(page, 0)), await box(sum(page, 0)), await box(answer(page, 0))];
  expect(text.x).toBeGreaterThanOrEqual(entry.x);
  expect(text.x + text.width).toBeLessThanOrEqual(entry.x + entry.width + 0.5);
  expect(buttons.x + buttons.width).toBeLessThanOrEqual(entry.x + entry.width + 0.5);
  expect(await panel(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  // Centred, not scrolled to the nearest edge: an edge-aligned row can end a fraction of a pixel under the viewport.
  await answer(page, 0).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  for (const name of ['OK', 'No', 'Note']) await expect(answer(page, 0).getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });

  // Opened: the comment's was and now, each item with its note and its badges, "One by one".
  await details(page, 0).locator('> summary').click();
  await expect(item(page, 0).locator('.review-change')).toHaveCount(4);
  await expect(change(page, 0, 0).getByText('now: Develops. (2... e6 3. d4)', { exact: true })).toBeVisible();
  await expect(change(page, 0, 1).locator('.review-from')).toHaveText('from Sicilian batch 7, low priority');
  await expect(change(page, 0, 2).getByText('About 1 in 14,276 games over all move orders')).toBeVisible();
  await expect(change(page, 0, 3).locator('.review-state')).toHaveText('Changed since');
  await expect(item(page, 0).getByRole('button', { name: 'One by one' })).toBeVisible();
  await expect(expectedOrder(page)).resolves.toBe(true);
  await details(page, 0).locator('> summary').click();
  await expect(item(page, 0).locator('.review-change').first()).toBeHidden();

  // The summary follows the chapter: 2... e6 played on the board is drilled again too.
  await item(page, 0).locator('> .review-go').click();
  await expect(page.locator('.notation .move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3');
  await clickSquare(page, 'e7', 'black');
  await clickSquare(page, 'e6', 'black');
  await expect(page.locator('.notation .move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 e6');
  await expect(sum(page, 0)).toHaveText('2... e6 and 2... Nc6 3. d4 are drilled again (an earlier list had made them clickable lines). New comment.');

  // OK with the fold closed: the two comments' items; the two removals keep the edits as their answers.
  await answer(page, 0).getByRole('button', { name: 'OK', exact: true }).click();
  await expect(count(page)).toHaveText('3 positions open');
  await page.locator('.chip').click();
  await expect.poll(() => (log(w).match(/"k":"answer"/g) ?? []).length, { timeout: 15_000 }).toBe(2);
  expect(log(w)).toContain('"card":"v|Rep0Najd|batch-7|Ch1Najdf.comment.e4,c5,Nf3","a":"ok"');
  expect(log(w)).toContain('"card":"v|Rep0Najd|batch-7-low|Ch1Najdf.comment.e4,c5,Nf3","a":"ok"');
  // The lists are the session's: the device wrote neither.
  expect(w.git.textsOf().get('review/Rep0Najd/batch-7.json')).toBe(writeReviewList(NEWER));
});

/** In an entry: the line, then the summary, then the fold, then the buttons. */
const expectedOrder = (page: Page) =>
  item(page, 0).evaluate((el) => {
    const top = (sel: string) => el.querySelector(`:scope > ${sel}`)!.getBoundingClientRect().top;
    return top('.review-go') < top('.review-sum') && top('.review-sum') < top('.review-details') && top('.review-details') < top('.review-answer');
  });

// A batch whose marked positions carry a question in a change's note, as two lists of 2026-11-28 did:
// at 2. Nf3 two notes (the removed line's and the comment's), at 2. c3 one long note ending in what
// OK and No will do; 2... Nc6 is unmarked and keeps its note in the fold.
const SCALE = 'One sentence added to the comment on the knight move. A question about the marks, since your ?! and the eval bar disagree here: the bar takes 10-20% of win chance lost as an inaccuracy, the game review takes 5-10%, and on the review\'s scale this move is a mistake. OK keeps the eval bar\'s scale, and I then change your ?! on the knight move to ?; No with a note for the other scale or your own limits.';
const ASKING: ReviewList = {
  v: 1,
  sid: 'Rep0Najd',
  name: 'batch-8',
  title: 'Sicilian batch 8',
  created: '2026-11-28T16:00:00.000Z',
  chapters: { Ch1Najdf: 'Main line', Ch2Alapn: 'Alapin' },
  items: [
    { id: 'Ch1Najdf.comment.e4,c5,Nf3', cid: 'Ch1Najdf', kind: 'comment', at: ['e4', 'c5', 'Nf3'], lead: '1. e4 c5', part: '2. Nf3', detail: ['added after the old text: (2... e6 3. d4)'], text: 'A proposed rule: a reply under 5% is a clickable line. OK takes it; No with a note for your own wording.' },
    { id: 'Ch1Najdf.removed.e4,c5,Nf3,e6', cid: 'Ch1Najdf', kind: 'removed', at: ['e4', 'c5', 'Nf3'], lead: '1. e4 c5 2. Nf3', part: 'e6 3. d4', san: 'e6', text: 'No takes that line out of the comment and drills it again.', first: true },
    { id: 'Ch1Najdf.added.e4,c5,Nf3,Nc6', cid: 'Ch1Najdf', kind: 'added', at: ['e4', 'c5', 'Nf3', 'Nc6'], lead: '1. e4 c5 2. Nf3', part: 'Nc6 3. d4', text: 'Kept as a side line for the move order.' },
    { id: 'Ch2Alapn.comment.e4,c5,c3', cid: 'Ch2Alapn', kind: 'comment', at: ['e4', 'c5', 'c3'], lead: '1. e4 c5', part: '2. c3', detail: ['was: Solid.', 'now: Solid. Then 2... d5.'], text: SCALE, first: true },
  ],
};

test('a position marked "look first" shows the session\'s words outside the fold, whole, named when there are several; an unmarked one keeps them folded; the buttons follow the note', async ({ page }) => {
  const w = await setUp(page, [ASKING]);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf`);
  await expect(page.locator('.notation .move').first()).toBeVisible();
  await panel(page).locator('> summary').click();
  await expect(panel(page).locator('.review-item > .review-go .review-part')).toHaveText(['2. Nf3', '2. c3', 'Nc6 3. d4']);
  await expect(panel(page).locator('details.review-details[open]')).toHaveCount(0);

  // 2. Nf3: both notes under the summary with the fold closed, each under its item's name, in the position's order.
  const notes = item(page, 0).locator('> .review-words');
  await expect(notes).toHaveCount(2);
  await expect(notes.locator('.review-whose')).toHaveText(['Comment', 'Removed e6 3. d4']);
  await expect(notes.nth(0)).toBeVisible();
  await expect(notes.nth(1)).toContainText('No takes that line out of the comment and drills it again.');
  await expect(notes.nth(0)).toContainText('OK takes it; No with a note for your own wording.');
  expect(await item(page, 0).evaluate((el) => el.querySelector(':scope > .review-sum')!.getBoundingClientRect().top < el.querySelector(':scope > .review-words')!.getBoundingClientRect().top)).toBe(true);
  // Opened, "Details" has the rows and the comment's change, not the notes again.
  await details(page, 0).locator('> summary').click();
  await expect(item(page, 0).locator('.review-change')).toHaveCount(2);
  await expect(change(page, 0, 0).getByText('added after the old text: (2... e6 3. d4)')).toBeVisible();
  await expect(details(page, 0).locator('.review-text')).toHaveCount(0);
  await details(page, 0).locator('> summary').click();

  // 2. c3: one note, whole, with no name; the fold keeps the comment's was and now.
  const long = item(page, 1).locator('> .review-words');
  await expect(long).toHaveCount(1);
  await expect(long.locator('.review-whose')).toHaveCount(0);
  await expect(long).toHaveText(SCALE);
  await expect(details(page, 1).getByText('now: Solid. Then 2... d5.')).toBeHidden();
  await details(page, 1).locator('> summary').click();
  await expect(details(page, 1).getByText('now: Solid. Then 2... d5.')).toBeVisible();
  await expect(details(page, 1).locator('.review-text')).toHaveCount(0);
  await details(page, 1).locator('> summary').click();

  // 2... Nc6, unmarked: its note is in the fold, as before.
  await expect(item(page, 2).locator('> .review-words')).toHaveCount(0);
  await expect(item(page, 2).getByText('Kept as a side line for the move order.')).toBeHidden();
  await details(page, 2).locator('> summary').click();
  await expect(item(page, 2).getByText('Kept as a side line for the move order.')).toBeVisible();

  // The long note wraps inside its entry (the phone's width most of all), and the buttons come right after it, on one row.
  const box = async (l: ReturnType<typeof item>) => (await l.boundingBox())!;
  const [entry, text, buttons] = [await box(item(page, 1)), await box(long), await box(answer(page, 1))];
  expect(text.x).toBeGreaterThanOrEqual(entry.x);
  expect(text.x + text.width).toBeLessThanOrEqual(entry.x + entry.width + 0.5);
  expect(buttons.x + buttons.width).toBeLessThanOrEqual(entry.x + entry.width + 0.5);
  expect(buttons.y - (text.y + text.height)).toBeLessThan(60);
  const tops = await answer(page, 1).getByRole('button').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(1);
  expect(await panel(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await answer(page, 1).getByRole('button', { name: 'Note' }).scrollIntoViewIfNeeded();
  for (const name of ['OK', 'No', 'Note']) await expect(answer(page, 1).getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });
  await expect(long).toBeInViewport();

  // Answered on the spot: OK on 2. Nf3 goes to both its items.
  await answer(page, 0).getByRole('button', { name: 'OK', exact: true }).click();
  await page.locator('.chip').click();
  await expect.poll(() => (log(w).match(/"k":"answer"/g) ?? []).length, { timeout: 15_000 }).toBe(2);
  expect(log(w)).toContain('"card":"v|Rep0Najd|batch-8|Ch1Najdf.removed.e4,c5,Nf3,e6","a":"ok"');
});

// Priority levels (§5.265): a list as made since, every item with its level, in the file's order low
// first, so the grouping is the panel's. High: the question in the Alapin; medium: my move 2... d6;
// low: two comments and arrows.
const LEVELS: ReviewList = {
  v: 1,
  sid: 'Rep0Najd',
  name: 'batch-9',
  title: 'Sicilian batch 9',
  created: '2026-12-08T12:00:00.000Z',
  chapters: { Ch1Najdf: 'Main line', Ch2Alapn: 'Alapin' },
  items: [
    { id: 'Ch1Najdf.comment.e4,c5,Nf3', cid: 'Ch1Najdf', kind: 'comment', at: ['e4', 'c5', 'Nf3'], lead: '1. e4 c5', part: '2. Nf3', detail: ['added after the old text: (2... e6 3. d4)'], summary: 'One clickable line added to the comment on 2. Nf3: 2... e6 3. d4.', priority: 'low' },
    { id: 'Ch1Najdf.move.e4,c5,Nf3,d6', cid: 'Ch1Najdf', kind: 'move', at: ['e4', 'c5', 'Nf3', 'd6'], lead: '1. e4 c5 2. Nf3', part: 'd6', san: 'd6', detail: ['was: 1. e4 c5 2. Nf3 Nc6 3. d4', 'now: 1. e4 c5 2. Nf3 d6 3. d4 cxd4'], text: 'Practical and ChessDB prefer 2... d6, Stockfish by a little.', priority: 'medium' },
    { id: 'Ch1Najdf.arrows.e4,c5,Nf3,d6,d4', cid: 'Ch1Najdf', kind: 'arrows', at: ['e4', 'c5', 'Nf3', 'd6', 'd4'], lead: '1. e4 c5 2. Nf3 d6', part: '3. d4', detail: ['added Gd4d5'], priority: 'low' },
    { id: 'Ch2Alapn.question.e4,c5,c3,Nf6', cid: 'Ch2Alapn', kind: 'question', at: ['e4', 'c5', 'c3', 'Nf6'], lead: '1. e4 c5 2. c3', part: 'Nf6', text: 'Drill 3. e5 Nd5 here? I recommend yes: it is reached 1 in 300 games.', priority: 'high', first: true },
    { id: 'Ch2Alapn.comment.e4,c5,c3', cid: 'Ch2Alapn', kind: 'comment', at: ['e4', 'c5', 'c3'], lead: '1. e4 c5', part: '2. c3', detail: ['was: Solid.', 'now: Solid. (2... d5 3. exd5)'], summary: 'One clickable line added to the comment on 2. c3: 2... d5 3. exd5.', priority: 'low' },
  ],
};

test('priority levels: grouped high, medium, low with their open counts; the heads count by level; "Next open" by level; "OK all low" and "OK all open" ask first, and their answers say which', async ({ page }) => {
  const w = await setUp(page, [LEVELS]);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf`);
  await expect(page.locator('.notation .move').first()).toBeVisible();
  await expect(panel(page).locator('> summary')).toHaveText(/Review\s+5 positions open\s+of 5\s+· 1 high, 1 medium, 3 low/);
  await panel(page).locator('> summary').click();
  await expect(list(page, 0).locator('> summary')).toHaveText(/Sicilian batch 9\s+5 positions open of 5\s+· 1 high, 1 medium, 3 low/);

  // Grouped by level, high first, each group headed with its open count; within a level, by chapter, in the file's order.
  await expect(list(page, 0).locator('.review-level-head')).toHaveText([/High priority\s+1 open of 1/, /Medium priority\s+1 open of 1/, /Low priority\s+3 open of 3/]);
  await expect(panel(page).locator('.review-item > .review-go .review-part')).toHaveText(['Nf6', 'd6', '2. Nf3', '3. d4', '2. c3']);
  await expect(panel(page).locator('.review-level[data-level="low"] .review-chapter')).toHaveText(['Main line', 'Alapin']);
  await expect(panel(page).locator('.review-level[data-level="high"] .review-chapter')).toHaveText(['Alapin']);
  // A low position's summary stays as it is: one sentence, nothing added.
  await expect(item(page, 2).locator('> .review-sum')).toHaveText('One clickable line added to the comment on 2. Nf3: 2... e6 3. d4.');

  // "Next open" from a low position goes to the high one, then the medium, then the low ones.
  await item(page, 3).locator('> .review-go').click();
  await expect(page.locator('.notation .move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 d6 d4');
  await panel(page).getByRole('button', { name: 'Next open' }).click();
  await expect(page).toHaveURL(/#\/study\/Rep0Najd\/Ch2Alapn/);
  await expect(page.locator('.notation .move.current')).toHaveAttribute('data-path', 'e4 c5 c3 Nf6');
  await panel(page).getByRole('button', { name: 'Next open' }).click();
  await expect(page.locator('.notation .move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 d6');
  // The high one still waits: it comes before the low ones again.
  await panel(page).getByRole('button', { name: 'Next open' }).click();
  await expect(page.locator('.notation .move.current')).toHaveAttribute('data-path', 'e4 c5 c3 Nf6');

  // Both buttons, on one row inside the panel, the phone's too.
  for (const name of ['OK all open…', 'OK all low…']) await expect(list(page, 0).getByRole('button', { name })).toBeVisible();
  const tops = await list(page, 0).locator('.review-all button').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(1);
  expect(await panel(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);

  // "OK all low": asked first, Cancel answers nothing; then the three low positions alone.
  await list(page, 0).getByRole('button', { name: 'OK all low…' }).click();
  await expect(list(page, 0).getByRole('group', { name: 'OK all low' })).toContainText('OK for the 3 low-priority positions still open in this list? Each can be taken back.');
  await list(page, 0).getByRole('button', { name: 'Cancel' }).click();
  await expect(count(page)).toHaveText('5 positions open');
  await list(page, 0).getByRole('button', { name: 'OK all low…' }).click();
  await list(page, 0).getByRole('button', { name: 'OK all 3 low' }).click();
  await expect(count(page)).toHaveText('2 positions open');
  await expect(list(page, 0).locator('.review-level-head')).toHaveText([/High priority\s+1 open of 1/, /Medium priority\s+1 open of 1/, /Low priority\s+3, all answered/]);
  await expect(list(page, 0).locator('> summary')).toHaveText(/2 positions open of 5\s+· 1 high, 1 medium$/);
  await expect(panel(page).locator('.review-level[data-level="low"] .review-item > .review-state')).toHaveText(['OK', 'OK', 'OK']);
  await expect(list(page, 0).getByRole('button', { name: 'OK all low…' })).toHaveCount(0);

  // "OK all open": names what it answers by level and the high one it leaves.
  await list(page, 0).getByRole('button', { name: 'OK all open…' }).click();
  await expect(list(page, 0).getByRole('group', { name: 'OK all open' })).toContainText('OK for the 1 position still open in this list (1 medium)? The 1 of high priority stays open. Each can be taken back.');
  await list(page, 0).getByRole('button', { name: 'OK all 1' }).click();
  await expect(count(page)).toHaveText('1 position open');
  await expect(panel(page).locator('.review-item.is-waiting > .review-go .review-part')).toHaveText(['Nf6']);
  await expect(list(page, 0).getByRole('button', { name: 'OK all open…' })).toHaveCount(0);
  // The high one, answered position by position.
  await answer(page, 0).getByRole('button', { name: 'No', exact: true }).click();
  await expect(count(page)).toHaveText('all answered');

  // Synced: the low ones carry "all-low", the medium one "all-open", the high one no mark.
  await page.locator('.chip').click();
  await expect.poll(() => (log(w).match(/"k":"answer"/g) ?? []).length, { timeout: 15_000 }).toBe(5);
  expect((log(w).match(/"by":"all-low"/g) ?? []).length).toBe(3);
  expect(log(w)).toContain('"card":"v|Rep0Najd|batch-9|Ch1Najdf.arrows.e4,c5,Nf3,d6,d4","a":"ok","by":"all-low"');
  expect(log(w)).toContain('"card":"v|Rep0Najd|batch-9|Ch1Najdf.move.e4,c5,Nf3,d6","a":"ok","by":"all-open"');
  expect(log(w)).toMatch(/"card":"v\|Rep0Najd\|batch-9\|Ch2Alapn\.question\.e4,c5,c3,Nf6","a":"no"\}?\n/);
});
