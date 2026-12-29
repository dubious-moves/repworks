// Lessons (PLAN.md §5.304), on a desktop viewport and an emulated phone: a White repertoire chapter whose
// study has a lesson in `lessons/<sid>/<id>.json` and a checklist line through the lesson's anchor. The
// home's card names it new; the study page's Lessons list opens it; its steps are stepped through (a move
// played into the position, filled squares, dimmed pieces drawn faded, a hidden piece off the board); a
// "your move" step graded (the wrong move's own answer and the hint, then the right move); Speak through
// a fake speech port; the `lesson` events synced; and the lesson opened from the checklist line too. A
// lesson file the app can't read is named on the study's list and never rewritten.
import { test, expect, type Page } from '@playwright/test';
import { lineToUci, nextN, planPicks, readPickStudy } from '../../scripts/checklist-pick-lib.ts';
import { formatEvent, type KnownEvent } from '../../src/core/progress/events.ts';
import type { FakeGit } from '../support/fakeGit.ts';
import { AFTER_E6, LESSON_CID, LESSON_LINE, LESSON_SID, lessonText } from '../support/lessonFixture.ts';
import { REPO, TOKEN } from '../support/syncWorld.ts';
import { clickSquare, selectLine } from './board.ts';
import { serveGithub, world } from './github.ts';
import { serveSite, type SiteServer } from './server.ts';

let site: SiteServer;
test.beforeAll(async () => {
  site = await serveSite();
});
test.afterAll(async () => {
  await site.close();
});

/** The browser's speech replaced by one that records what it is asked to say. */
async function fakeSpeech(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const said: string[] = [];
    (window as unknown as { __said: string[] }).__said = said;
    class Utterance {
      text: string;
      rate = 1;
      voice: unknown = null;
      lang = '';
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }
    const synth = {
      getVoices: () => [{ name: 'Test voice', lang: 'en-GB' }],
      speak(u: Utterance) {
        said.push(u.text);
        setTimeout(() => u.onend?.(), 30);
      },
      cancel() {},
      addEventListener() {},
      removeEventListener() {},
    };
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: Utterance, configurable: true });
  });
}

async function setUp(page: Page, extra: [string, string][] = []): Promise<FakeGit> {
  const { git, github } = world();
  const files = new Map([
    [`studies/${LESSON_SID}/study.json`, JSON.stringify({ format: 1, id: LESSON_SID, name: 'Jobava', kind: 'repertoire', chapters: [LESSON_CID] }, null, 2) + '\n'],
    [`studies/${LESSON_SID}/${LESSON_CID}.pgn`, `[Event "Jobava: Simplified"]\n[StudyName "Jobava"]\n[ChapterName "Jobava simplified"]\n[Orientation "white"]\n\n${LESSON_LINE} *\n`],
    [`lessons/${LESSON_SID}/bishop-out-first.json`, lessonText()],
    ...extra,
  ]);
  // The checklist line 1. Nc3 d5 2. d4, picked by the fixture's desktop device.
  const all = new Map([...git.textsOf(), ...files]);
  const plan = planPicks(all, readPickStudy(all, LESSON_SID), 'white', 'Desktop1', [lineToUci('1. Nc3 d5 2. d4')], '2026-12-19T09:00:00.000Z');
  if (!plan.file || plan.refused.length) throw new Error('the pick was refused');
  // Its move missed in training once, 4. e3: a lesson made from his misses is named on the home (§5.320).
  const n = nextN(new Map([...all, plan.file]), 'Desktop1');
  const miss = formatEvent({ v: 1, n, t: '2026-12-19T09:05:00.000Z', k: 'review', card: `r|${AFTER_E6}|e2e3`, g: 1 } as KnownEvent);
  files.set(plan.file[0], `${plan.file[1]}${miss}\n`);
  git.commitIfHead(git.head, 'a Jobava chapter, its lesson and a checklist line', files, []);
  await fakeSpeech(page);
  await serveGithub(page, github);
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  return git;
}

const lessonLines = (git: FakeGit) =>
  [...git.textsOf()]
    .filter(([p]) => p.startsWith('progress/'))
    .flatMap(([, t]) => t.split('\n'))
    .filter((l) => l.includes('"k":"lesson"'));

test('a lesson: new on the home, opened from the study page, stepped through, its "your move" graded, spoken, synced', async ({ page }) => {
  const git = await setUp(page);
  // The home names it new.
  const home = page.getByTestId('home-lessons');
  await expect(home).toContainText('1 new');
  await expect(home.getByTestId('lesson-row')).toHaveAttribute('data-mark', 'new');

  // The study page's Lessons list.
  await page.evaluate((h) => (location.hash = h), `#/study/${LESSON_SID}/${LESSON_CID}`);
  const panel = page.getByTestId('lessons-panel');
  await expect(panel.getByTestId('lessons-new')).toHaveText('1 new');
  await panel.locator('summary').click();
  await panel.getByRole('link', { name: 'The bishop goes out first' }).click();
  await expect(page).toHaveURL(new RegExp(`#/lesson/${LESSON_SID}/bishop-out-first$`));

  const lesson = page.getByTestId('lesson');
  const text = page.getByTestId('lesson-text');
  await expect(lesson).toHaveAttribute('data-step', '0');
  await expect(text).toHaveText('The Jobava London. After 2...Nf6 the dark-squared bishop comes out first.');
  await expect(page.getByTestId('lesson-count')).toHaveText('Step 1 of 5');
  await expect(page.getByTestId('lesson-back')).toBeDisabled();
  // Speak, through the fake port: the step's words, then a step's own speech.
  await page.getByTestId('lesson-speak').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __said: string[] }).__said)).toContain('The Jobava London. After Knight f6 the dark-squared bishop comes out first.');
  await page.keyboard.press('ArrowRight');
  await expect(lesson).toHaveAttribute('data-step', '1');
  await expect(text).toHaveText('3. Bf4: out before e3 shuts it in.');
  await expect.poll(() => page.evaluate(() => (window as unknown as { __said: string[] }).__said)).toContain('Bishop f4. Out before e3 shuts it in.');
  // The move played, its square filled.
  await expect(page.locator('cg-board square.lesson-mark')).toHaveCount(1);
  await page.getByTestId('lesson-speak').click();

  // Focus: every piece but three drawn faded, off the board's own position.
  await page.getByTestId('lesson-next').click();
  await expect(lesson).toHaveAttribute('data-step', '2');
  await expect(page.getByTestId('board-ghosts').locator('piece')).toHaveCount(29);
  await expect(page.locator('cg-board piece')).toHaveCount(3);

  // "Your move": forward waits; a wrong move gets its own answer and the hint; the right one goes on.
  await page.getByTestId('lesson-next').click();
  await expect(lesson).toHaveAttribute('data-step', '3');
  await expect(page.getByTestId('lesson-count')).toHaveText('Step 4 of 5 · your move');
  await expect(page.getByTestId('lesson-next')).toBeDisabled();
  await expect(page.getByTestId('board-ghosts')).toHaveCount(0);
  await clickSquare(page, 'g2', 'white');
  await clickSquare(page, 'g4', 'white');
  const feedback = page.getByTestId('lesson-feedback');
  await expect(feedback).toContainText('g4 isn’t it. 4. g4 drops a pawn: 4...Nxg4.');
  await expect(page.getByTestId('lesson-hint')).toHaveText('Hint: Free the light-squared bishop.');
  // Taken back: the pawn is on g2 again.
  await expect(page.locator('cg-board piece.pawn.white')).toHaveCount(8);
  await expect.poll(() => page.locator('cg-board piece.pawn.white').evaluateAll((els) => els.map((e) => (e as HTMLElement & { cgKey?: string }).cgKey).sort())).toContain('g2');
  await clickSquare(page, 'e2', 'white');
  await clickSquare(page, 'e3', 'white');
  await expect(feedback).toContainText('e3 is right, on another try.');
  await expect(page.getByTestId('lesson-next')).toBeEnabled();

  // The last step: goes on from the answer; a hidden piece is off the board. The lesson is done.
  await page.getByTestId('lesson-next').click();
  await expect(text).toHaveText('4...Bd6 offers a trade of bishops.');
  await expect(page.locator('cg-board piece.rook.black')).toHaveCount(1);
  await expect(page.getByTestId('lesson-done')).toContainText('1 of your moves missed the first time.');
  await expect(page.getByTestId('lesson-done')).toContainText('Again in 3 days');

  // Synced: started, the move missed (Nb5 first), done with one miss.
  await page.locator('.chip').click();
  await expect.poll(() => lessonLines(git).length, { timeout: 15_000 }).toBeGreaterThanOrEqual(3);
  const lines = lessonLines(git);
  expect(lines.some((l) => l.includes('"card":"n|Rep1Jobv|bishop-out-first","a":"start"'))).toBe(true);
  expect(lines.some((l) => l.includes('"a":"move","s":3,"ok":false,"u":"g2g4"'))).toBe(true);
  expect(lines.some((l) => l.includes('"a":"done","m":1'))).toBe(true);

  // Done: no longer on the home; the study's list says when it comes back.
  await page.evaluate(() => (location.hash = '#/'));
  await expect(page.getByRole('heading', { name: 'Studies' })).toBeVisible();
  await expect(page.getByTestId('home-lessons')).toHaveCount(0);
  await page.evaluate((h) => (location.hash = h), `#/study/${LESSON_SID}/${LESSON_CID}`);
  await page.getByTestId('lessons-panel').locator('summary').click();
  await expect(page.getByTestId('lesson-mark')).toHaveText('done · again in 3 days');
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(wide).toBeLessThanOrEqual(0);
});

test('a lesson by show and grade’s two keys (§5.336): 2 on, 4 back, a "your move" shown then known, or missed; the ring’s media keys too', async ({ page }) => {
  // The media keys' handlers, kept where the test can press them.
  await page.addInitScript(() => {
    const held: Record<string, (() => void) | null> = {};
    (window as unknown as { __media: typeof held }).__media = held;
    navigator.mediaSession.setActionHandler = (name: string, f: unknown) => void (held[name] = f as (() => void) | null);
  });
  const media = (name: string) => page.evaluate((n) => (window as unknown as { __media: Record<string, (() => void) | null> }).__media[n]?.(), name);
  const git = await setUp(page);
  await page.evaluate((h) => (location.hash = h), `#/lesson/${LESSON_SID}/bishop-out-first`);
  const lesson = page.getByTestId('lesson');
  const feedback = page.getByTestId('lesson-feedback');
  const at = (n: number) => expect(lesson).toHaveAttribute('data-step', String(n));
  await at(0);
  await page.keyboard.press('2');
  await at(1);
  await page.keyboard.press('4');
  await at(0);
  await media('nexttrack');
  await at(1);
  await media('previoustrack');
  await at(0);
  for (const n of [1, 2, 3]) {
    await page.keyboard.press('2');
    await at(n);
  }
  // "Your move": 2 shows the answer, on the board; the step waits for the word.
  await page.keyboard.press('2');
  await expect(feedback).toContainText('The move: e3. Did you have it?');
  await at(3);
  await expect(page.getByTestId('lesson-next')).toBeDisabled();
  await expect(page.getByTestId('lesson-missed')).toBeVisible();
  // 2 again: known, and on to the end; there 2 has nowhere to go from the study's lesson.
  await page.keyboard.press('2');
  await at(4);
  await expect(page.getByTestId('lesson-done')).toContainText('Every move right the first time.');
  await page.keyboard.press('2');
  await at(4);
  // Again: 4 at once counts it missed, and it stays to be read; the next press goes on.
  await page.getByRole('button', { name: 'Again from the start' }).click();
  await at(0);
  for (const n of [1, 2, 3]) {
    await page.keyboard.press('2');
    await at(n);
  }
  await page.keyboard.press('4');
  await expect(feedback).toContainText('The move: e3.');
  await expect(page.getByTestId('lesson-knew')).toHaveCount(0);
  await at(3);
  await page.keyboard.press('2');
  await at(4);
  await expect(page.getByTestId('lesson-done')).toContainText('1 of your moves missed the first time.');
  // Both words in the log, once each.
  await page.locator('.chip').click();
  await expect.poll(() => lessonLines(git).filter((l) => l.includes('"a":"done"')).length, { timeout: 15_000 }).toBe(2);
  expect(lessonLines(git).filter((l) => l.includes('"a":"move"')).map((l) => l.includes('"s":3,"ok":true'))).toEqual([true, false]);
  // Left: the media keys are let go.
  await page.evaluate(() => (location.hash = '#/'));
  await expect(page.getByRole('heading', { name: 'Studies' })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __media: Record<string, unknown> }).__media['nexttrack'])).toBeNull();
});

test('a lesson opened from a checklist line holding its anchor, Show on its "your move"; a file the app cannot read named, never rewritten', async ({ page }, testInfo) => {
  const broken = `lessons/${LESSON_SID}/broken.json`;
  const brokenText = '{ "version": 1, "id": "broken" ';
  const git = await setUp(page, [[broken, brokenText]]);
  await page.evaluate(() => (location.hash = '#/checklist?sid=Rep1Jobv&side=white'));
  const item = page.locator('[data-testid="checklist-study"][data-study="Rep1Jobv"][data-side="white"]').getByTestId('checklist-line').first();
  await selectLine(item);
  const box = item.getByTestId('checklist-lessons');
  await expect(box.getByTestId('checklist-lessons-new')).toHaveText('1 new');
  // Before the lines and the idea cards.
  const folds = await item.locator('details.checklist-branch').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
  expect(folds.indexOf('checklist-lessons')).toBeLessThan(folds.indexOf('checklist-branch'));
  await box.locator('summary').click();
  await box.getByRole('link', { name: 'The bishop goes out first' }).click();
  const lesson = page.getByTestId('lesson');
  await expect(lesson).toHaveAttribute('data-step', '0');
  // A dot past the "your move" step goes only as far as it; back to the start.
  await page.getByRole('button', { name: 'Step 5' }).click();
  await expect(lesson).toHaveAttribute('data-step', '3');
  await page.getByRole('button', { name: 'First step' }).click();
  await expect(lesson).toHaveAttribute('data-step', '0');
  if (testInfo.project.name === 'phone') {
    // A swipe to the left steps on, one to the right back.
    const swipe = (dx: number) =>
      page.getByTestId('lesson-text').evaluate((el, d) => {
        const at = el.getBoundingClientRect();
        const touch = (x: number) => new Touch({ identifier: 1, target: el, clientX: x, clientY: at.top + 5 });
        el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [touch(at.left + 150)], changedTouches: [touch(at.left + 150)] }));
        el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [touch(at.left + 150 + d)] }));
      }, dx);
    await swipe(-120);
    await expect(lesson).toHaveAttribute('data-step', '1');
    await swipe(120);
    await expect(lesson).toHaveAttribute('data-step', '0');
  }
  // Play with Speak on: on once each step's words are said, waiting at the "your move" step.
  await page.getByTestId('lesson-speak').click();
  await page.getByTestId('lesson-play').click();
  await expect(lesson).toHaveAttribute('data-step', '3', { timeout: 15_000 });
  await expect(page.getByTestId('lesson-play')).toHaveText('Pause');
  await page.waitForTimeout(1500);
  await expect(lesson).toHaveAttribute('data-step', '3');
  // Show: the answer, and Play goes on to the end.
  await page.getByTestId('lesson-show').click();
  await expect(page.getByTestId('lesson-feedback')).toContainText('The move: e3.');
  await expect(lesson).toHaveAttribute('data-step', '4', { timeout: 10_000 });
  await expect(page.getByTestId('lesson-done')).toContainText('1 of your moves missed the first time.');
  await expect(page.getByTestId('lesson-play')).toHaveText('Play');
  // The broken file: named on the study's list, left out, never rewritten.
  await page.evaluate((h) => (location.hash = h), `#/study/${LESSON_SID}/${LESSON_CID}`);
  await page.getByTestId('lessons-panel').locator('summary').click();
  await expect(page.getByTestId('lesson-row')).toHaveCount(1);
  await expect(page.getByTestId('lesson-note')).toContainText(`${broken} can't be read`);
  expect([...git.textsOf()].find(([p]) => p === broken)?.[1]).toBe(brokenText);
  expect(AFTER_E6).toContain(' w KQkq -');
});

test('a mistake line (§5.306): a red banner naming the wrong move, the board framed red, its dots marked; gone at the fresh start after it', async ({ page }) => {
  const id = 'g4-drops-a-pawn';
  const text = lessonText({
    id,
    title: 'Not g4',
    steps: [
      { moves: '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6', text: 'The position.' },
      { move: 'g4', text: '4. g4? (you played it twice) drops a pawn:', mistake: true },
      { move: 'Nxg4', text: '4...Nxg4, and nothing comes back.', mistake: true },
      { fen: 'rnbqkb1r/ppp2ppp/4pn2/3p4/3P1B2/2N5/PPP1PPPP/R2QKBNR w KQkq - 0 4', text: 'Your move.', ask: { moves: ['e3'] } },
    ],
  });
  await setUp(page, [[`lessons/${LESSON_SID}/${id}.json`, text]]);
  await page.evaluate((h) => (location.hash = h), `#/lesson/${LESSON_SID}/${id}`);
  const lesson = page.getByTestId('lesson');
  await expect(lesson).toHaveAttribute('data-step', '0');
  await expect(page.getByTestId('lesson-mistake')).toHaveCount(0);
  await expect(page.locator('.train-board.lesson-mistake')).toHaveCount(0);
  // The run's dots marked from the start.
  await expect(page.locator('.lesson-dot.mistake')).toHaveCount(2);
  await page.getByTestId('lesson-next').click();
  await expect(lesson).toHaveAttribute('data-step', '1');
  await expect(page.getByTestId('lesson-mistake')).toHaveText('✗ Mistake: 4. g4? Not the repertoire’s move: here is what it leads to.');
  await expect(page.getByTestId('lesson-count')).toHaveText('Step 2 of 4 · a mistake');
  await expect(page.locator('.train-board.lesson-mistake .cg-wrap')).toHaveCSS('outline-style', 'solid');
  // Every step of the run says so, the black move too.
  await page.getByTestId('lesson-next').click();
  await expect(lesson).toHaveAttribute('data-step', '2');
  await expect(page.getByTestId('lesson-mistake')).toContainText('4. g4?');
  // The fresh start after it is no longer a mistake.
  await page.getByTestId('lesson-next').click();
  await expect(lesson).toHaveAttribute('data-step', '3');
  await expect(page.getByTestId('lesson-mistake')).toHaveCount(0);
  await expect(page.locator('.train-board.lesson-mistake')).toHaveCount(0);
});

test('a move played as faded pieces come back (§5.317): only the piece moved is animated, and quickly; a jump animates nothing', async ({ page }) => {
  const id = 'moves-only';
  const text = lessonText({
    id,
    title: 'Only the move',
    steps: [
      { moves: '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5', text: 'Three pieces look at e4.', focus: ['c3', 'e2', 'f2', 'd5', 'f5', 'f6'] },
      { move: 'e3', text: '4. e3 frees the bishop.' },
      { move: 'e6', text: '4...e6.', focus: ['e6', 'e3', 'd4'] },
      { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', text: 'The start again.' },
    ],
  });
  await setUp(page, [[`lessons/${LESSON_SID}/${id}.json`, text]]);
  await page.evaluate((h) => (location.hash = h), `#/lesson/${LESSON_SID}/${id}`);
  const lesson = page.getByTestId('lesson');
  await expect(lesson).toHaveAttribute('data-step', '0');
  await expect(page.locator('cg-board piece')).toHaveCount(6);
  // Steps on and watches every frame for 700 ms: the squares whose piece stood off its own square, and until when.
  const step = () =>
    page.evaluate(async () => {
      const board = document.querySelector('cg-board')!;
      const off = new Set<string>();
      let until = 0;
      document.querySelector<HTMLElement>('[data-testid="lesson-next"]')!.click();
      const from = performance.now();
      while (performance.now() - from < 700) {
        await new Promise(requestAnimationFrame);
        const b = board.getBoundingClientRect();
        for (const el of board.querySelectorAll<HTMLElement & { cgKey: string }>('piece:not(.fading)')) {
          const r = el.getBoundingClientRect();
          const x = (r.left - b.left) / (b.width / 8) - (el.cgKey.charCodeAt(0) - 97);
          const y = (r.top - b.top) / (b.height / 8) - (8 - Number(el.cgKey[1]));
          if (Math.abs(x) + Math.abs(y) < 0.05) continue;
          off.add(el.cgKey);
          until = performance.now() - from;
        }
      }
      return { off: [...off], until };
    });
  const e3 = await step();
  await expect(lesson).toHaveAttribute('data-step', '1');
  await expect(page.locator('cg-board piece')).toHaveCount(32);
  expect(e3.off).toEqual(['e3']);
  expect(e3.until).toBeLessThan(330);
  const e6 = await step();
  await expect(page.locator('cg-board piece')).toHaveCount(3);
  expect(e6.off).toEqual(['e6']);
  const start = await step();
  await expect(page.locator('cg-board piece')).toHaveCount(32);
  expect(start.off).toEqual([]);
});

test('▶ stays where it was tapped (§5.326): a step of one line, of three, and a mistake’s; the step on the board is the ringed dot', async ({ page }) => {
  const id = 'long-and-short';
  const text = lessonText({
    id,
    title: 'Long and short',
    steps: [
      { moves: '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6', text: 'Short.' },
      { text: 'A text that goes on for longer than the first, so that on a phone it takes three lines in all.' },
      { text: 'Short again.' },
      { move: 'g4', text: 'A pawn gone.', mistake: true },
      // The last step has the end's words over the buttons: not tapped through.
      { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', text: 'The end.' },
    ],
  });
  await setUp(page, [[`lessons/${LESSON_SID}/${id}.json`, text]]);
  await page.evaluate((h) => (location.hash = h), `#/lesson/${LESSON_SID}/${id}`);
  const lesson = page.getByTestId('lesson');
  const next = page.getByTestId('lesson-next');
  await expect(lesson).toHaveAttribute('data-step', '0');
  await expect(next).toBeVisible();
  const at = (await next.boundingBox())!.y;
  for (const step of ['1', '2', '3']) {
    await next.click();
    await expect(lesson).toHaveAttribute('data-step', step);
    // A mistake's banner over its words may take a few pixels more: still under the finger (the button is 44 high).
    expect(Math.abs((await next.boundingBox())!.y - at)).toBeLessThanOrEqual(step === '3' ? 10 : 1);
  }
  await expect(page.locator('.lesson-dot.at')).toHaveCount(1);
  await expect(page.locator('.lesson-dot.at')).not.toHaveCSS('box-shadow', 'none');
});
