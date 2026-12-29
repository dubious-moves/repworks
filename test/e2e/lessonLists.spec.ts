// The lesson lists by chapter (PLAN.md §5.320), on a desktop viewport and an emulated phone: a White repertoire study
// of three chapters with lessons in each, and a checklist of three lines, the first won at every level. The home counts
// the new lessons of the first line not finished that has any, and its link opens the checklist at that line. The study
// page's Lessons list stands in parts by chapter, the study's order: folded but for the one holding the lesson opened
// last, each with its count and what is new, "all done" once they are. A lesson across chapters (§5.327) stands in a
// part of its own, first, and on no checklist line, though it has a position on each and names a card.
import { test, expect, type Page } from '@playwright/test';
import { makeFen } from 'chessops/fen';
import { lineToUci, nextN, planPicks, readPickStudy } from '../../scripts/checklist-pick-lib.ts';
import { positionKey } from '../../src/core/chess/positionKey.ts';
import { parseUciMove } from '../../src/core/chess/uci.ts';
import { formatEvent, type KnownEvent } from '../../src/core/progress/events.ts';
import { positionOf } from '../../src/core/storm/walk.ts';
import { AFTER_E6, LESSON_CID, LESSON_LINE, LESSON_SID, lessonText } from '../support/lessonFixture.ts';
import { REPO, TOKEN } from '../support/syncWorld.ts';
import { selectLine } from './board.ts';
import { serveGithub, world } from './github.ts';
import { serveSite, type SiteServer } from './server.ts';

let site: SiteServer;
test.beforeAll(async () => {
  site = await serveSite();
});
test.afterAll(async () => {
  await site.close();
});

const E5 = 'Ch2e5Nf3';
const C5 = 'Ch3c5d4x';
const WON = '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6';
const LINE_E5 = '1. Nc3 e5 2. Nf3';
const LINE_C5 = '1. Nc3 c5 2. d4';

const keyAt = (line: string) => {
  const pos = positionOf('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')!;
  for (const uci of lineToUci(line)) pos.play(parseUciMove(pos, uci)!);
  return positionKey(makeFen(pos.toSetup()));
};
const chapter = (name: string, line: string) => `[Event "1. Nc3: ${name}"]\n[StudyName "1. Nc3 test"]\n[ChapterName "${name}"]\n[Orientation "white"]\n\n${line} *\n`;
const lesson = (id: string, cid: string, title: string, anchor: string, over: Record<string, unknown> = {}): [string, string] => [
  `lessons/${LESSON_SID}/${id}.json`,
  lessonText({ id, chapter: cid, title, anchors: [anchor], cards: ['Deck1Ide/Card1Ide'], source: 'a test deck', steps: [{ moves: '1. Nc3', text: 'The first move.' }, { text: 'And that is all.' }], ...over }),
];

async function setUp(page: Page, more: [string, string][] = []) {
  const { git, github } = world();
  const files = new Map([
    [`studies/${LESSON_SID}/study.json`, JSON.stringify({ format: 1, id: LESSON_SID, name: '1. Nc3 test', kind: 'repertoire', chapters: [LESSON_CID, E5, C5] }, null, 2) + '\n'],
    [`studies/${LESSON_SID}/${LESSON_CID}.pgn`, chapter('Jobava simplified', LESSON_LINE)],
    [`studies/${LESSON_SID}/${E5}.pgn`, chapter('1... e5', '1. Nc3 e5 2. Nf3 Nc6 3. d4')],
    [`studies/${LESSON_SID}/${C5}.pgn`, chapter('1... c5', '1. Nc3 c5 2. d4 cxd4 3. Qxd4')],
    // Ids against the chapters' order: the parts follow the study, not them.
    lesson('idea-31-c5', C5, 'Push past the c-pawn', keyAt(LINE_C5)),
    lesson('idea-32-e6', LESSON_CID, 'e3 once the bishop is out', AFTER_E6),
    lesson('idea-33-e5', E5, 'The knight before the d-pawn', keyAt(LINE_E5)),
    lesson('idea-34-e5', E5, 'Then d4 at once', keyAt(LINE_E5)),
    ...more,
  ]);
  const all = new Map([...git.textsOf(), ...files]);
  const plan = planPicks(all, readPickStudy(all, LESSON_SID), 'white', 'Desktop1', [WON, LINE_E5, LINE_C5].map(lineToUci), '2026-12-19T09:00:00.000Z');
  if (!plan.file || plan.refused.length) throw new Error('a pick was refused');
  // The first line won at every level.
  let n = nextN(new Map([...all, plan.file]), 'Desktop1');
  const wins = (['easy', 'medium', 'hard'] as const).map((preset, i) => formatEvent({ v: 1, n: n++, t: `2026-12-19T10:0${i}:00.000Z`, k: 'practice', card: `x|${keyAt(WON)}`, res: 'win', preset } as KnownEvent));
  files.set(plan.file[0], `${plan.file[1]}${wins.join('\n')}\n`);
  git.commitIfHead(git.head, 'three chapters, their lessons and a checklist', files, []);
  await serveGithub(page, github);
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
}

const go = (page: Page, hash: string) => page.evaluate((h) => (location.hash = h), hash);
const lineAt = (page: Page, line: string) => page.locator(`[data-line="${lineToUci(line).join(' ')}"]`);
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

test('the home counts the next line’s new lessons and opens it; the study’s list by chapter, the one he works in open', async ({ page }) => {
  await setUp(page);
  // Four lessons are new. The first line is finished, so its lesson isn't counted; the third line's isn't yet.
  const home = page.getByTestId('home-lessons');
  await expect(home.getByRole('heading')).toHaveText('Lessons 2 new');
  const row = home.getByTestId('home-line-lessons');
  await expect(row).toHaveCount(1);
  await expect(row.getByRole('link')).toHaveText(`2 new lessons on ${LINE_E5}`);
  await expect(home.getByTestId('lesson-row')).toHaveCount(0);
  await noSideScroll(page);

  // The study page, nothing opened yet: the first chapter's part open.
  await go(page, `#/study/${LESSON_SID}/${LESSON_CID}`);
  const panel = page.getByTestId('lessons-panel');
  await expect(panel.getByTestId('lessons-new')).toHaveText('4 new');
  await panel.locator('summary').first().click();
  const parts = panel.getByTestId('lesson-part');
  await expect(parts.getByTestId('lesson-part-name')).toHaveText(['Jobava simplified', '1... e5', '1... c5']);
  await expect(parts.getByTestId('lesson-part-state')).toHaveText(['1 new', '2 new', '1 new']);
  await expect(panel.locator('[data-testid="lesson-part"][open]')).toHaveAttribute('data-chapter', `${LESSON_SID}/${LESSON_CID}`);
  await expect(panel.getByRole('link', { name: 'Push past the c-pawn' })).toBeHidden();
  await noSideScroll(page);

  // The home's link: the checklist at that line, marked, its lessons unfolded.
  await go(page, '#/');
  await row.getByRole('link').click();
  await expect(page).toHaveURL(/#\/checklist\?sid=Rep1Jobv&side=white&line=b1c3,e7e5,g1f3$/);
  const line = page.locator('.checklist-lines li.selected');
  await expect(line).toHaveCount(1);
  await expect(line).toHaveAttribute('data-line', 'b1c3 e7e5 g1f3');
  await expect(line).toBeInViewport();
  await expect(line.getByTestId('lesson-row')).toHaveCount(2);

  // One of them watched: the 1... e5 part is the one open now.
  await line.getByRole('link', { name: 'The knight before the d-pawn' }).click();
  await page.getByTestId('lesson-next').click();
  await expect(page.getByTestId('lesson-done')).toBeVisible();
  await go(page, `#/study/${LESSON_SID}/${LESSON_CID}`);
  await panel.locator('summary').first().click();
  await expect(panel.locator('[data-testid="lesson-part"][open]')).toHaveCount(1);
  await expect(panel.locator('[data-testid="lesson-part"][open]').getByTestId('lesson-part-name')).toHaveText('1... e5');
  await expect(parts.getByTestId('lesson-part-state')).toHaveText(['1 new', '1 new', '1 new']);
  await go(page, '#/');
  await expect(row.getByRole('link')).toHaveText(`1 new lesson on ${LINE_E5}`);

  // Both watched: the part says so, and the home goes on to the next line though this one isn't won yet.
  await go(page, `#/lesson/${LESSON_SID}/idea-34-e5`);
  await page.getByTestId('lesson-next').click();
  await expect(page.getByTestId('lesson-done')).toBeVisible();
  await go(page, '#/');
  await expect(row.getByRole('link')).toHaveText(`1 new lesson on ${LINE_C5}`);
  await go(page, `#/study/${LESSON_SID}/${LESSON_CID}`);
  await panel.locator('summary').first().click();
  await expect(parts.getByTestId('lesson-part-state')).toHaveText(['1 new', 'all done', '1 new']);
});

test('a lesson across chapters: first on the study’s list, in a part of its own; on no checklist line, and not on the home', async ({ page }) => {
  const title = 'Moves 2 and 3 against everything';
  await setUp(page, [lesson('idea-00-all', LESSON_CID, title, AFTER_E6, { general: true, anchors: [AFTER_E6, keyAt(LINE_E5), keyAt(LINE_C5)] })]);
  // The home counts the line's own two, as without it.
  await expect(page.getByTestId('home-line-lessons').getByRole('link')).toHaveText(`2 new lessons on ${LINE_E5}`);

  // On the checklist: each line's own lessons, never this one.
  await go(page, `#/checklist?sid=${LESSON_SID}&side=white&line=b1c3,e7e5,g1f3`);
  const line = page.locator('.checklist-lines li.selected');
  await expect(line.getByTestId('lesson-row')).toHaveCount(2);
  for (const l of [WON, LINE_C5, LINE_E5]) await selectLine(lineAt(page, l));
  await expect(page.getByTestId('checklist-lessons')).toHaveCount(3);
  await expect(page.locator('.checklist-lines [data-lesson="idea-00-all"]')).toHaveCount(0);

  // On the study page: its own part, first, open while no lesson has been opened.
  await go(page, `#/study/${LESSON_SID}/${LESSON_CID}`);
  const panel = page.getByTestId('lessons-panel');
  await panel.locator('summary').first().click();
  const parts = panel.getByTestId('lesson-part');
  await expect(parts.getByTestId('lesson-part-name')).toHaveText(['Across chapters', 'Jobava simplified', '1... e5', '1... c5']);
  await expect(parts.first()).toHaveAttribute('open', '');
  await noSideScroll(page);

  // Watched there, it is done, and the checklist line still has its own two new.
  await parts.first().getByRole('link', { name: title }).click();
  await page.getByTestId('lesson-next').click();
  await expect(page.getByTestId('lesson-done')).toBeVisible();
  await go(page, `#/study/${LESSON_SID}/${LESSON_CID}`);
  await panel.locator('summary').first().click();
  await expect(parts.getByTestId('lesson-part-state').first()).toHaveText('all done');
  await go(page, '#/');
  await expect(page.getByTestId('home-line-lessons').getByRole('link')).toHaveText(`2 new lessons on ${LINE_E5}`);
});

test('from a long checklist and back (§5.326): a lesson opens at its top, and the list comes back where it was left', async ({ page, isMobile }) => {
  await setUp(page);
  // A window lower than the list, its middle line well down the page and more below it; its other lesson keeps its fold open.
  await page.setViewportSize({ width: isMobile ? 412 : 1100, height: 420 });
  await go(page, `#/checklist?sid=${LESSON_SID}&side=white`);
  const line = lineAt(page, LINE_E5);
  const link = line.getByRole('link', { name: 'The knight before the d-pawn' });
  await selectLine(line);
  await line.getByTestId('checklist-lessons').locator('summary').click();
  await expect(link).toBeVisible();
  await line.evaluate((e) => e.scrollIntoView());
  const scrolled = () => page.evaluate(() => Math.round(window.scrollY));
  const left = await scrolled();
  expect(left).toBeGreaterThan(200);
  const top = async () => Math.round((await line.boundingBox())!.y);
  const was = await top();
  // A finger's height for the lesson's link on a touch screen.
  if (isMobile) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(30);
  // Tapped by script: a click would scroll the link into view first, and the place with it.
  await link.evaluate((e) => (e as HTMLElement).click());
  await expect(page.getByTestId('lesson')).toBeVisible();
  expect(await scrolled()).toBe(0);
  await page.locator('a.back').first().click();
  await expect(line).toBeVisible();
  await expect.poll(async () => Math.abs((await top()) - was)).toBeLessThanOrEqual(2);
});

test('only the line selected shows its options (§5.340); selected again it closes, another takes its place, and it stays so in this tab', async ({ page, isMobile }) => {
  await setUp(page);
  await page.setViewportSize({ width: isMobile ? 412 : 1100, height: 420 });
  await go(page, `#/checklist?sid=${LESSON_SID}&side=white`);
  const options = page.locator('[data-testid="checklist-options"]:visible');
  const shown = async (line?: string) => {
    await expect(options).toHaveCount(line ? 1 : 0);
    for (const l of [WON, LINE_E5, LINE_C5]) {
      await expect(lineAt(page, l).locator('.checklist-line-head'), l).toHaveAttribute('aria-expanded', String(l === line));
      if (l === line) await expect(lineAt(page, l).getByTestId('checklist-options')).toBeVisible();
    }
  };
  // None is selected yet; every line has its end on a small board at its right.
  await expect(page.getByTestId('checklist-line')).toHaveCount(3);
  await shown();
  for (const l of [WON, LINE_E5, LINE_C5]) {
    const [text, board] = [await lineAt(page, l).locator('.checklist-line').boundingBox(), await lineAt(page, l).getByTestId('checklist-preview').boundingBox()];
    expect(board!.x).toBeGreaterThanOrEqual(text!.x + text!.width);
    expect(board!.width).toBeGreaterThan(100);
  }
  await noSideScroll(page);

  // Its name selects a line; another, further down, takes its place and stays where it was tapped.
  await lineAt(page, WON).locator('.checklist-line-head').click();
  await shown(WON);
  await noSideScroll(page);
  const e5 = lineAt(page, LINE_E5);
  await e5.evaluate((e) => scrollBy(0, e.getBoundingClientRect().top - 100));
  const was = (await e5.boundingBox())!.y;
  await e5.locator('.checklist-line-head').click();
  await shown(LINE_E5);
  await expect.poll(async () => Math.abs((await e5.boundingBox())!.y - was)).toBeLessThanOrEqual(2);
  await expect(e5.getByTestId('checklist-lessons-new')).toHaveText('2 new');
  await expect(e5.getByTestId('checklist-lessons')).toHaveJSProperty('open', false);

  // A move selects its line too, and never closes it; the board does, as the name.
  const c5 = lineAt(page, LINE_C5);
  await c5.locator('.checklist-move').first().click();
  await shown(LINE_C5);
  await c5.locator('.checklist-move').nth(1).click();
  await shown(LINE_C5);
  await c5.locator('.checklist-item-board').click();
  await shown();
  await c5.locator('.checklist-item-board').click();
  await shown(LINE_C5);

  // A fold opened stays open, and the line selected, over a lesson watched, a reload and another line looked at.
  const fold = c5.getByTestId('checklist-lessons');
  await fold.locator('summary').click();
  await fold.getByRole('link', { name: 'Push past the c-pawn' }).click();
  await page.getByTestId('lesson-next').click();
  await expect(page.getByTestId('lesson-done')).toBeVisible();
  await page.locator('a.back').first().click();
  await shown(LINE_C5);
  await expect(fold).toHaveJSProperty('open', true);
  await page.reload();
  await shown(LINE_C5);
  await expect(fold).toHaveJSProperty('open', true);
  await e5.locator('.checklist-line-head').click();
  await shown(LINE_E5);
  await c5.locator('.checklist-line-head').click();
  await shown(LINE_C5);
  await expect(fold).toHaveJSProperty('open', true);
});

test('the checklist opened at a line (§5.340): that line selected and its lessons open, another’s folded; back at it, the line he had selected', async ({ page }) => {
  await setUp(page);
  await go(page, `#/checklist?sid=${LESSON_SID}&side=white&line=${lineToUci(LINE_C5).join(',')}`);
  const lessons = (line: string) => lineAt(page, line).getByTestId('checklist-lessons');
  await expect(page.locator('.checklist-lines li.selected')).toHaveAttribute('data-line', lineToUci(LINE_C5).join(' '));
  await expect(lessons(LINE_C5)).toHaveJSProperty('open', true);
  await expect(page.getByTestId('checklist-options')).toHaveCount(1);
  await selectLine(lineAt(page, LINE_E5));
  await expect(lessons(LINE_E5)).toHaveJSProperty('open', false);
  await lessons(LINE_E5).locator('summary').click();
  await lessons(LINE_E5).getByRole('link', { name: 'Then d4 at once' }).click();
  await expect(page.getByTestId('lesson')).toBeVisible();
  await page.locator('a.back').first().click();
  await expect(page.locator('.checklist-lines li.selected')).toHaveAttribute('data-line', lineToUci(LINE_E5).join(' '));
});

test('the next lesson at a lesson’s end (§5.329): the checklist line’s own, in its playing order, to the last; one page for ←', async ({ page }) => {
  await setUp(page, [
    lesson('idea-35-e5', E5, 'The bishop looks at f7', keyAt(LINE_E5)),
    [`lesson-order/${LESSON_SID}.json`, JSON.stringify({ format: 1, lines: [{ line: '1. Nc3 e5', lessons: ['idea-34-e5', 'idea-33-e5'] }] })],
  ]);
  const at = `#/checklist?sid=${LESSON_SID}&side=white&line=${lineToUci(LINE_E5).join(',')}`;
  await go(page, at);
  const line = page.locator('.checklist-lines li.selected');
  // The order's first, then the ones it doesn't name.
  await expect(line.locator('[data-lesson] a')).toHaveText(['Then d4 at once', 'The knight before the d-pawn', 'The bishop looks at f7']);
  await line.getByRole('link', { name: 'Then d4 at once' }).click();
  const next = page.getByTestId('lesson-next-on-line');
  const finish = async (id: string) => {
    await expect(page.getByTestId('lesson')).toHaveAttribute('data-lesson', id);
    await expect(next).toHaveCount(0);
    await page.getByTestId('lesson-next').click();
    await expect(page.getByTestId('lesson-done')).toBeVisible();
  };
  await finish('idea-34-e5');
  await expect(next).toHaveText('Next lesson: The knight before the d-pawn');
  await noSideScroll(page);
  await next.click();
  await finish('idea-33-e5');
  await expect(next).toHaveText('Next lesson: The bishop looks at f7');
  // By show and grade's key too (§5.336).
  await page.keyboard.press('2');
  await finish('idea-35-e5');
  // The last: no other line's lesson, though 1... c5 has one new.
  await expect(page.getByTestId('lesson-last-on-line')).toBeVisible();
  await expect(next).toHaveCount(0);
  // ← goes back to the checklist at once, not through the lessons watched.
  await page.locator('a.back').first().click();
  await expect(page).toHaveURL(new RegExp(`${at.replace('?', '\\?')}$`));
  await expect(line.getByTestId('lesson-mark')).toHaveText(['done', 'done', 'done']);

  // Opened again, those done are passed over: none is left. From the study's list there is no line, so no next.
  await line.locator('summary', { hasText: 'Lessons' }).click();
  await line.getByRole('link', { name: 'Then d4 at once' }).click();
  await finish('idea-34-e5');
  await expect(page.getByTestId('lesson-last-on-line')).toBeVisible();
  await go(page, `#/lesson/${LESSON_SID}/idea-31-c5`);
  await finish('idea-31-c5');
  await expect(page.getByTestId('lesson-last-on-line')).toHaveCount(0);
});
