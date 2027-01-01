// The training screen (PLAN.md §5.7), on a desktop viewport and an emulated phone, with the fake
// GitHub holding the fixture repertoire (a Black Sicilian: 1... c5 reviewed before, 2... d6
// suspended) and Playwright's clock set to a day when 1... c5 is due. The home screen's counts; a
// session that auto-plays, asks the due move, takes a wrong move back, accepts the right one,
// teaches the new lines and suspends a move; a reload in the middle that carries on; the review
// events reaching the fake repo; and the taught moves asked again after their learning step.
import { test, expect, type Page } from '@playwright/test';
import type { FakeGit } from '../support/fakeGit.ts';
import { REPO, TOKEN } from '../support/syncWorld.ts';
import { clickSquare, comment, openMoveMenu } from './board.ts';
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
const NC6 = 'r|rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq -|b8c6';
const NF6 = 'r|rnbqkbnr/pp1ppppp/8/2p5/4P3/2P5/PP1P1PPP/RNBQKBNR b KQkq -|g8f6';

async function setUp(page: Page): Promise<FakeGit> {
  const { git, github } = world();
  await page.clock.install({ time: DAY });
  await serveGithub(page, github);
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  return git;
}

const feedback = (page: Page) => page.locator('.train-feedback');
/** Whether the device's log in IndexedDB holds an event for `card`: then a reload finds the answer. */
const logged = (page: Page, card: string) =>
  page.evaluate(
    (c) =>
      new Promise<boolean>((resolve) => {
        const open = indexedDB.open('repworks');
        open.onerror = () => resolve(false);
        open.onsuccess = () => {
          const req = open.result.transaction('log').objectStore('log').getAll();
          req.onerror = () => resolve(false);
          req.onsuccess = () => {
            resolve((req.result as { raw: string }[]).some((e) => e.raw.includes(c)));
            open.result.close();
          };
        };
      }),
    card,
  );
async function play(page: Page, from: string, to: string) {
  await clickSquare(page, from, 'black');
  await clickSquare(page, to, 'black');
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

test('train: the counts, a due move asked, a wrong move taken back, new lines taught, a suspend, a reload', async ({ page }) => {
  await walkOnce(page);
  const git = await setUp(page);
  await expect(page.locator('.train-card h2')).toHaveText('Train: 1 due · 3 new');
  await page.locator('.train-card').getByRole('link', { name: 'Train' }).click();
  await expect(page).toHaveURL(/#\/train$/);
  await expect(page.locator('.cg-wrap')).toHaveClass(/orientation-black/);

  // 1. e4 is played for the user; 1... c5 is due and asked. A wrong move goes back.
  await asked(page);
  await expect(page.locator('.train-line')).toContainText('1. e4');
  await expect(page.locator('.train-counters')).toContainText('1 due · 3 new');
  await play(page, 'e7', 'e5');
  await expect(feedback(page)).toHaveText('Not in your repertoire: try again');
  await expect(page.locator('cg-board piece.black.pawn')).toHaveCount(8);
  // The wrong move's square marked for a moment, then gone (§5.158).
  await expect(page.getByTestId('board-miss')).toHaveAttribute('data-square', 'e5');
  await expect(page.getByTestId('board-miss')).toBeVisible();
  await expect(page.getByTestId('board-miss')).toBeHidden({ timeout: 3000 });
  // ? lists the screen's keys; Escape closes the list, not the session (§5.158).
  await page.keyboard.press('?');
  const keys = page.getByTestId('keys-help');
  await expect(keys).toBeVisible();
  await expect(keys.locator('h3').first()).toHaveText('Training');
  await expect(keys).toContainText('A misclick: take the wrong move back, not counted');
  await page.keyboard.press('Escape');
  await expect(keys).toBeHidden();
  await expect(page.locator('.train-grid')).toHaveAttribute('data-phase', 'wrong');
  await play(page, 'c7', 'c5');
  await expect(page.getByTestId('board-miss')).toHaveCount(0);
  // The line's end waits for "Next line" (the default, "At a line's end: wait").
  await expect(feedback(page)).toHaveText(/^Line done · Next: /);
  await page.waitForTimeout(1500);
  await expect(page.locator('.train-grid')).toHaveAttribute('data-phase', 'lineDone');
  await page.getByRole('button', { name: 'Next line' }).click();

  // The first new line: 2. Nf3, then 2... d6 (suspended) played for the user, 3. d4, and the new
  // move 3... cxd4 shown with its arrow.
  await expect(feedback(page)).toHaveText('New move: play cxd4');
  await expect(page.locator('.train-line')).toContainText('1. e4 c5 2. Nf3 d6 3. d4');
  await expect(page.locator('.train-counters')).toContainText('0 due · 3 new');
  await play(page, 'c5', 'd4');
  await expect(feedback(page)).toHaveText(/^Line done · Next: /);

  // A reload in the middle carries on from the log: c5 and cxd4 are answered, Nc6 comes next. The
  // answer is written to IndexedDB just after it is shown: the reload waits for it.
  await expect.poll(() => logged(page, CXD4)).toBe(true);
  await page.reload();
  await expect(feedback(page)).toHaveText('New move: play Nc6');
  await expect(page.locator('.train-counters')).toContainText('0 due · 2 new');
  // "Always play this for me", from the ⋯ menu: recorded, the move played, and an undo offered.
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: 'Always play this for me' }).click();
  await expect(page.getByRole('button', { name: 'Undo: ask Nc6 again' })).toBeVisible();
  // The pace is chosen in the same menu, and stays chosen.
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitemradio', { name: /relaxed/ }).click();
  await page.getByRole('button', { name: 'More' }).click();
  await expect(page.getByRole('menuitemradio', { name: /relaxed/ })).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Next line' }).click();

  // The Alapin line: 1. e4 c5 played (both answered), 2. c3, then 2... Nf6 taught.
  await expect(feedback(page)).toHaveText('New move: play Nf6');
  await play(page, 'g8', 'f6');
  await expect(page.getByRole('region', { name: 'Session done' })).toContainText('2 lines');

  // The events reach the data repo with the next sync.
  await page.locator('.chip').click();
  await expect.poll(() => pushed(git).length).toBe(4);
  const events = pushed(git);
  expect(events.map((e) => [e['k'], e['card']])).toEqual([
    ['review', C5],
    ['taught', CXD4],
    ['suspend', NC6],
    ['taught', NF6],
  ]);
  expect(events[0]).toMatchObject({ g: 1, w: ['e7e5'] });
  expect(typeof events[0]!['ms']).toBe('number');

  // Back home: nothing due now; the taught moves come back after their learning step.
  await page.getByRole('button', { name: 'Home' }).click();
  await expect(page.locator('.train-card h2')).toHaveText('Train: 0 due · 0 new');
  await expect(page.locator('.train-card')).toContainText('2 more today from');
  await page.clock.fastForward('04:01:00');
  await page.reload();
  await expect(page.locator('.train-card h2')).toHaveText('Train: 2 due · 0 new');
  await page.locator('.train-card').getByRole('link', { name: 'Train' }).click();
  await asked(page);
  await expect(page.locator('.train-line')).toContainText('1. e4 c5 2. Nf3 d6 3. d4');
  await play(page, 'c5', 'd4');
  await page.getByRole('button', { name: 'Next line' }).click();
  // Right first time: the feedback line stays quiet (§5.17), and the Alapin's Nf6 is asked next.
  await expect(page.locator('.train-line')).toContainText('2. c3');
  await asked(page);
  await expect(feedback(page)).toHaveText('');
});

test('Auto-next variation, on the training page: off by default; turned on at a line’s end it goes on, and the next line’s end goes on by itself; off again, it waits', async ({ page }) => {
  await walkOnce(page);
  await setUp(page);
  await page.locator('.train-card').getByRole('link', { name: 'Train' }).click();
  const toggle = page.getByRole('checkbox', { name: 'Auto-next variation' });
  await expect(toggle).not.toBeChecked();
  await asked(page);
  await play(page, 'c7', 'c5');
  await expect(feedback(page)).toHaveText(/^Line done · Next: /);
  // Turned on while the line's end waits: on to the next line now, and kept for the device.
  await toggle.check();
  await expect(feedback(page)).toHaveText('New move: play cxd4');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('repworks.trainPrefs') ?? '{}').lineEnd)).toBe('go');
  await play(page, 'c5', 'd4');
  // The line's end goes on by itself, no "Next line" pressed.
  await expect(feedback(page)).toHaveText('New move: play Nc6', { timeout: 10_000 });
  await toggle.uncheck();
  await play(page, 'b8', 'c6');
  await expect(feedback(page)).toHaveText(/^Line done · Next: /);
  await page.waitForTimeout(2000);
  await expect(page.locator('.train-grid')).toHaveAttribute('data-phase', 'lineDone');
  await expect(page.getByRole('button', { name: 'Next line' })).toBeVisible();
});

test('sounds (§5.159): off until turned on in Settings; then a wrong move buzzes and a move sounds', async ({ page }) => {
  // Count the notes started and the vibrations asked for: headless Chromium plays nothing.
  await page.addInitScript(() => {
    const w = window as unknown as { notes: number; buzzes: number };
    w.notes = 0;
    w.buzzes = 0;
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (this: OscillatorNode, ...a: Parameters<typeof start>) {
      w.notes++;
      return start.apply(this, a);
    };
    navigator.vibrate = () => (w.buzzes++, true);
  });
  const counts = () => page.evaluate(() => [(window as unknown as { notes: number }).notes, (window as unknown as { buzzes: number }).buzzes]);
  await walkOnce(page);
  await setUp(page);
  // Off: a wrong move is silent.
  await page.goto(`${site.url}#/train`);
  await asked(page);
  await play(page, 'e7', 'e5');
  await expect(feedback(page)).toHaveText('Not in your repertoire: try again');
  expect(await counts()).toEqual([0, 0]);
  // On, in Settings: the switch plays one note, kept on this device.
  await page.goto(`${site.url}#/`);
  await page.reload();
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  await page.locator('details.settings > summary').click();
  await page.getByLabel(/Sounds:/).check();
  await expect.poll(counts).toEqual([1, 0]);
  await page.reload();
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  await page.locator('details.settings > summary').click();
  await expect(page.getByLabel(/Sounds:/)).toBeChecked();
  await page.goto(`${site.url}#/train`);
  await asked(page);
  const [before] = await counts();
  await play(page, 'e7', 'e5');
  await expect.poll(async () => (await counts())[1]).toBe(1);
  const [afterWrong] = await counts();
  expect(afterWrong!).toBeGreaterThan(before!);
  // The right move: the board goes one ply on, a knock.
  await play(page, 'c7', 'c5');
  await expect.poll(async () => (await counts())[0]).toBeGreaterThan(afterWrong!);
  expect((await counts())[1]).toBe(1);
});

test('Analyse (the owner’s request, 2026-10-16): the board at the move asked, counted as hinted, and back to the session as it was, by ← and by the browser’s Back', async ({ page }) => {
  await walkOnce(page);
  await setUp(page);
  await page.locator('.train-card').getByRole('link', { name: 'Train' }).click();
  await expect(page).toHaveURL(/#\/train$/);
  await asked(page);
  await expect(page.locator('.train-counters')).toContainText('1 due · 3 new');
  const analyse = page.locator('.train-actions').getByRole('button', { name: 'Analyse', exact: true });
  await analyse.click();
  // The line from its start, at the move on the board, from the user's side.
  await expect(page).toHaveURL(/#\/analysis\?.*line=e4&.*side=black&back=%23%2Ftrain/);
  await expect(page.locator('.notation .move.current')).toHaveAttribute('data-path', 'e4');
  await expect(page.locator('.cg-wrap')).toHaveClass(/orientation-black/);
  await page.getByRole('button', { name: '← Back to training' }).click();
  await expect(page).toHaveURL(/#\/train$/);
  // The same session, the move asked now shown (it counts as hinted), its arrow on the board.
  await expect(page.locator('.train-grid')).toHaveAttribute('data-phase', 'shown');
  await expect(page.locator('.train-counters')).toContainText('1 due · 3 new');
  await expect(page.locator('.train-line')).toContainText('1. e4');
  await play(page, 'c7', 'c5');
  await expect(feedback(page)).toHaveText(/^Line done · Next: /);
  // At the line's end, by the browser's Back: still there, and Next line goes on.
  await analyse.click();
  // The line's end, where the board is: 2. Nf3 d6 played on after the move answered.
  await expect(page).toHaveURL(/#\/analysis\?.*line=e4,c5,Nf3,d6&/);
  await expect(page.locator('.notation .move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 d6');
  await page.goBack();
  await expect(page).toHaveURL(/#\/train$/);
  await expect(page.locator('.train-grid')).toHaveAttribute('data-phase', 'lineDone');
  await expect(page.locator('.train-counters')).toContainText('0 due · 3 new');
  // …and forward to the board, and back again.
  await page.goForward();
  await expect(page).toHaveURL(/#\/analysis\?/);
  await page.goBack();
  await expect(page.locator('.train-grid')).toHaveAttribute('data-phase', 'lineDone');
  await page.getByRole('button', { name: 'Next line' }).click();
  await expect(page.locator('.train-line')).toContainText('2. Nf3');
});

test('on a phone the buttons keep their place through a line, whatever the feedback line and the counters say', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'on a desktop the buttons are beside the board, not under it');
  await walkOnce(page, { mistakeRetries: 2 });
  await setUp(page);
  await page.locator('.train-card').getByRole('link', { name: 'Train' }).click();
  await asked(page);
  // Hint's top, from the board's, read in one go with the feedback line's text.
  const place = () =>
    page.evaluate(() => {
      const hint = [...document.querySelectorAll('.train-actions button')].find((b) => b.textContent === 'Hint')!;
      return { text: document.querySelector('.train-feedback')!.textContent, y: hint.getBoundingClientRect().top - document.querySelector('cg-board')!.getBoundingClientRect().top };
    });
  const { y } = await place();
  await play(page, 'e7', 'e5');
  await expect.poll(place).toEqual({ text: 'Not in your repertoire: try again', y });
  await play(page, 'c7', 'c5');
  // At the line's end the mistake is asked again: the longest note, and a counter added.
  await expect(feedback(page)).toHaveText('Your mistake again: each right 2 times in a row');
  await expect.poll(place).toEqual({ text: 'Your mistake again: each right 2 times in a row', y });
  await expect(page.locator('.train-counters')).toContainText('mistakes left 1');
  await asked(page);
  await expect.poll(place).toEqual({ text: 'Your mistake again: 0 of 2 right in a row', y });
});

test('on a phone "Next line" is under the board, beside the feedback line, and Hint keeps its place', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'on a desktop the buttons are beside the board');
  await walkOnce(page);
  await setUp(page);
  await page.locator('.train-card').getByRole('link', { name: 'Train' }).click();
  await asked(page);
  const hint = page.locator('.train-actions').getByRole('button', { name: 'Hint' });
  const before = (await hint.boundingBox())!.y;
  await play(page, 'c7', 'c5');
  await expect(feedback(page)).toHaveText(/^Line done · Next: /);
  const next = page.locator('.train-feedback-row').getByRole('button', { name: 'Next line' });
  await expect(next).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Next line' })).toHaveCount(1);
  // Hint keeps the place "Next line" had in the panel, greyed out: nothing there moved.
  await expect(hint).toBeDisabled();
  expect((await hint.boundingBox())!.y).toBe(before);
  await next.click();
  await expect(feedback(page)).toHaveText('New move: play cxd4');
});

test('train one study from the study list and Escape stops', async ({ page, isMobile }) => {
  await setUp(page);
  await page.getByRole('link', { name: 'Train Test repertoire' }).click();
  await expect(page).toHaveURL(/#\/train\/Rep0Najd$/);
  await expect(page.locator('.study-title')).toHaveText('Training · Test repertoire');
  await asked(page);
  if (!isMobile) {
    // Space for Hint.
    await page.keyboard.press(' ');
    await expect(feedback(page)).toHaveText('Play c5');
    await page.keyboard.press('Escape');
  } else {
    await page.getByRole('button', { name: 'Hint' }).click();
    await expect(feedback(page)).toHaveText('Play c5');
    await page.getByRole('button', { name: 'Stop' }).click();
  }
  await expect(page.getByRole('region', { name: 'Session done' })).toContainText('0 moves reviewed');
  await page.getByRole('button', { name: 'Train again' }).click();
  await asked(page);
});

test('the chapter view shows the move’s card and toggles its suspend; the debug panel lists conflicting moves', async ({ page }) => {
  const git = await setUp(page);
  await page.locator('details.debug > summary').click();
  await expect(page.locator('.repertoire-stats')).toContainText('5 cards · 3 lines');
  await expect(page.locator('.repertoire-conflicts li')).toHaveText(['Test repertoire: e4 c5 Nf3 → d6, Nc6']);

  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf`);
  // The card is in the move's menu (§5.90): where it stands, and its items.
  const note = page.getByRole('menu', { name: 'Move' }).locator('.menu-note');
  await openMoveMenu(page, 'e4 c5');
  await expect(note).toContainText('Due');
  await expect(note).toContainText('2 reviews');
  await expect(note).toContainText('Also met in 1 other place');
  await page.keyboard.press('Escape');
  // White's move makes no card here (a Black chapter).
  await openMoveMenu(page, 'e4 c5 Nf3');
  await expect(note).toHaveCount(0);
  await expect(page.getByRole('menuitem', { name: 'Add alternative…' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await openMoveMenu(page, 'e4 c5 Nf3 d6');
  await expect(note).toContainText('Always played for you');
  await page.getByRole('menuitem', { name: 'Ask me this move again' }).click();
  await openMoveMenu(page);
  await expect(note).toContainText('New: not learned yet');
  await page.getByRole('menuitem', { name: 'Always play this for me' }).click();
  await openMoveMenu(page);
  await expect(note).toContainText('Always played for you');
  await page.keyboard.press('Escape');
  await page.locator('.chip').click();
  await expect.poll(() => pushed(git).map((e) => e['k'])).toEqual(['unsuspend', 'suspend']);
});

test('mistakes: fail a move, pin it, see it, retry and drill it with nothing graded; the pin comes due after 30 minutes', async ({ page }) => {
  const git = await setUp(page);
  await expect(page.locator('.train-card h2')).toHaveText('Train: 1 due · 3 new');
  await page.goto(`${site.url}#/train`);
  await asked(page);
  await play(page, 'e7', 'e5');
  await expect(feedback(page)).toHaveText('Not in your repertoire: try again');
  await play(page, 'c7', 'c5');
  await page.getByRole('button', { name: 'Pin this mistake' }).click();
  await expect(page.getByRole('button', { name: 'Pin this mistake' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Stop' }).click();
  await page.getByRole('button', { name: 'Mistakes' }).click();

  const today = page.getByRole('region', { name: "Today's mistakes" });
  await expect(today.locator('li')).toHaveCount(1);
  await expect(today.locator('li')).toContainText('Main line 1. e4 c5');
  await expect(today.locator('li')).toContainText('tried e5');
  await expect(today.getByRole('button', { name: 'Unpin' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Pinned' }).locator('li')).toContainText('0 of 3 clean');

  // Retry: from the line's start, 1. e4 played, 1... c5 asked.
  await today.getByRole('link', { name: 'Retry' }).click();
  await expect(page.locator('.study-title')).toHaveText('Retry mistakes');
  await asked(page);
  await play(page, 'c7', 'c5');
  await expect(page.getByRole('region', { name: 'Session done' })).toContainText('1 move, 1 right first time');

  // The pin comes due 30 minutes after it was made, and its drill is recorded.
  await page.clock.fastForward('00:31:00');
  await page.goto(`${site.url}#/`);
  await page.getByRole('link', { name: 'Drill pinned (1)' }).click();
  await expect(page.locator('.study-title')).toHaveText('Drill pinned');
  await asked(page);
  await play(page, 'c7', 'c5');
  await expect(page.getByRole('region', { name: 'Session done' })).toContainText('1 move, 1 right first time');

  // The drill is recorded on this device (its count read from the store), then synced: a sync
  // asked for before the drill's event is stored would push the others alone (a race under load).
  await page.goto(`${site.url}#/mistakes`);
  await expect(page.getByRole('region', { name: 'Pinned' }).locator('li')).toContainText('1 of 3 clean');
  await page.locator('.chip').click();
  await expect.poll(() => pushed(git).map((e) => e['k'])).toEqual(['review', 'pin', 'retry', 'drill']);
  // The retry counts for the mistake (§5.341), not for the pin.
  expect(pushed(git)[3]).toMatchObject({ card: C5, ok: true });
});

test('mistakes: a mistake not pinned can be pinned while it is retried (§5.110)', async ({ page }) => {
  const git = await setUp(page);
  await page.goto(`${site.url}#/train`);
  await asked(page);
  await play(page, 'e7', 'e5');
  await play(page, 'c7', 'c5');
  await page.getByRole('button', { name: 'Stop' }).click();
  await page.goto(`${site.url}#/mistakes/retry`);
  await expect(page.locator('.study-title')).toHaveText('Retry mistakes');
  await asked(page);
  await page.getByRole('button', { name: 'Pin this mistake' }).click();
  await expect(page.getByRole('button', { name: 'Pin this mistake' })).toHaveCount(0);
  await play(page, 'c7', 'c5');
  await expect(page.getByRole('region', { name: 'Session done' })).toContainText('1 move, 1 right first time');
  await page.locator('.chip').click();
  await expect.poll(() => pushed(git).map((e) => e['k'])).toEqual(['review', 'pin', 'retry']);
  expect(pushed(git)[1]).toMatchObject({ card: C5 });
});

test('show and grade: a session run with 2 and 4 only, its review events checked', async ({ page }) => {
  // The queue goes on by itself at a line's end here (§5.17's "go on"); train.spec.ts covers "wait".
  await page.addInitScript(() => localStorage.setItem('repworks.trainPrefs', JSON.stringify({ lineEnd: 'go' })));
  const git = await setUp(page);
  await expect(page.locator('.train-card h2')).toHaveText('Train: 1 due · 3 new');
  await page.getByRole('link', { name: 'Show and grade' }).click();
  await expect(page).toHaveURL(/#\/show$/);
  await expect(page.locator('.study-title')).toHaveText('Show and grade');

  // 1. e4 is played for the user; 1... c5 is due. 4 shows it and marks it missed, the next press
  // grades it Again and plays on. The board never takes a move.
  await asked(page);
  await page.keyboard.press('4');
  await expect(feedback(page)).toHaveText('Play c5');
  await expect(page.getByRole('button', { name: 'Knew it (2)' })).toBeVisible();
  await page.keyboard.press('2');
  await expect(feedback(page)).toHaveText('That’s the move: it comes back soon');

  // At the line's end the missed c5 is shown again (the owner's request, 2026-10-19), said to be
  // the mistake and not a new line: the board back to 1. e4, the line's number the same. Known
  // once is enough, and nothing is graded again.
  await expect(feedback(page)).toHaveText('Not a new line: your mistake again');
  await expect(feedback(page)).toHaveClass(/retrying/);
  await expect(page.locator('.train-counters')).toContainText('line 1 of');
  await expect(page.locator('.train-counters')).toContainText('mistakes left 1');
  await asked(page);
  await expect(feedback(page)).toHaveText('Your mistake again: show it');
  await expect(page.locator('.train-line')).toContainText('1. e4');
  await expect(page.locator('.train-line')).not.toContainText('c5');
  await page.keyboard.press('2');
  await expect(feedback(page)).toHaveText('Your mistake again: c5');
  await page.keyboard.press('2');

  // The new moves are shown and learned by two presses each, with no grade.
  for (const expected of ['New move: play cxd4', 'New move: play Nc6', 'New move: play Nf6']) {
    await expect(feedback(page)).toHaveText(expected);
    await expect(feedback(page)).not.toHaveClass(/retrying/);
    await page.keyboard.press('2');
    await page.keyboard.press('2');
  }
  await expect(page.getByRole('region', { name: 'Session done' })).toContainText('1 move reviewed, 0 right first time · 3 new');

  await page.locator('.chip').click();
  await expect.poll(() => pushed(git).length).toBe(4);
  const events = pushed(git);
  expect(events.map((e) => [e['k'], e['card']])).toEqual([
    ['review', C5],
    ['taught', CXD4],
    ['taught', NC6],
    ['taught', NF6],
  ]);
  expect(events[0]).toMatchObject({ g: 1 });
  expect(events[0]!['w']).toBeUndefined();
});

test('a line’s comments: folded list at the start, hidden while asked, shown after a wrong move and at the end, where their lines step by keys', async ({ page }) => {
  await walkOnce(page);
  await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf?at=e4`);
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4');
  await comment(page, 'Here (1... e6 2. d4)');
  await page.locator('.move[data-path="e4 c5 Nf3 d6 d4 cxd4"]').click({ position: { x: 6, y: 8 } });
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 d6 d4 cxd4');
  await comment(page, 'Then (4. Nxd4 Nf6 5. Nc3)');

  // The session starts with the line list folded (the owner's request, 2026-10-11).
  await page.goto(`${site.url}#/train/Rep0Najd/Ch1Najdf?at=e4,c5,Nf3,d6,d4,cxd4`);
  await asked(page);
  const list = page.getByRole('complementary', { name: 'Lines to train' });
  await expect(list.getByRole('button', { name: /Show lines/ })).toHaveAttribute('aria-expanded', 'false');

  // 1... c5 asked: 1. e4's comment stays hidden; a wrong move shows it.
  const comments = page.locator('.train-comments');
  await expect(comments).toHaveCount(0);
  await play(page, 'e7', 'e5');
  await expect(feedback(page)).toHaveText('Not in your repertoire: try again');
  await expect(comments).toContainText('Here');
  await play(page, 'c7', 'c5');
  await expect(feedback(page)).toHaveText('New move: play cxd4');
  await play(page, 'c5', 'd4');

  // The line's end: its last move's comment, a line in it previewed and stepped by ← → and left by Escape.
  await expect(page.getByRole('region', { name: 'Session done' })).toBeVisible();
  await expect(comments).toContainText('Then');
  const bar = page.getByRole('group', { name: 'Line from the comment' });
  await comments.locator('.line-move', { hasText: 'Nf6' }).click();
  await expect(bar).toContainText('From the comment: Nxd4 Nf6');
  await page.keyboard.press('ArrowRight');
  await expect(bar).toContainText('From the comment: Nxd4 Nf6 Nc3');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(bar).toContainText('From the comment: Nxd4');
  await expect(bar).not.toContainText('Nf6');
  await page.keyboard.press('Escape');
  await expect(bar).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Session done' })).toBeVisible();
});

test('show and grade’s lines mode (§5.198): at a line’s end 4 twice steps through every clickable move of the comments by 2 and 4, then 2 goes on', async ({ page }) => {
  await walkOnce(page);
  await setUp(page);
  await page.goto(`${site.url}#/study/Rep0Najd/Ch1Najdf?at=e4`);
  await page.locator('.move[data-path="e4 c5 Nf3 d6"]').click({ position: { x: 6, y: 8 } });
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'e4 c5 Nf3 d6');
  // Lines that start with the user's own move: never quizzed, so all clickable.
  await comment(page, 'Also (2... Nc6 3. d4) and (2... e6)');

  await page.goto(`${site.url}#/show`);
  const grid = page.locator('.train-grid');
  // 2 until the first line's end.
  await expect(async () => {
    if ((await grid.getAttribute('data-phase')) !== 'lineDone') await page.keyboard.press('2');
    await expect(grid).toHaveAttribute('data-phase', 'lineDone', { timeout: 500 });
  }).toPass();
  await expect(page.locator('.train-line')).toContainText('2. Nf3 d6');
  const comments = page.locator('.train-comments');
  await expect(comments).toContainText('Also');
  const bar = page.getByRole('group', { name: 'Line from the comment' });
  const current = comments.locator('.line-move.current');

  // One 4 says what a second does; the second shows the first clickable move.
  await page.keyboard.press('4');
  await expect(feedback(page)).toHaveText(/^4 again: step through the comments’ lines/);
  await expect(bar).toHaveCount(0);
  await page.keyboard.press('4');
  await expect(bar).toContainText('From the comment: Nc6');
  await expect(current).toHaveText('Nc6');
  await expect(page.getByRole('button', { name: 'Next move (2)' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Previous move (4)' })).toBeVisible();

  // 2 on through the line and into the next one; 4 back; 4 at the first move stays.
  await page.keyboard.press('2');
  await expect(current).toHaveText('d4');
  await page.keyboard.press('2');
  await expect(current).toHaveText('e6');
  await page.keyboard.press('4');
  await expect(current).toHaveText('d4');
  await page.keyboard.press('4');
  await page.keyboard.press('4');
  await expect(current).toHaveText('Nc6');
  await expect(grid).toHaveAttribute('data-phase', 'lineDone');

  // On from the last move: back to the line's end; the next 2 goes on to the next line.
  for (let i = 0; i < 3; i++) await page.keyboard.press('2');
  await expect(bar).toHaveCount(0);
  await expect(grid).toHaveAttribute('data-phase', 'lineDone');
  await expect(feedback(page)).toHaveText(/^Line done/);
  await page.keyboard.press('2');
  await expect(grid).not.toHaveAttribute('data-phase', 'lineDone');
});
