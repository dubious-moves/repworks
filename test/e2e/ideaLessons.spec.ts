// Idea lessons (PLAN.md §5.311), on a desktop viewport and an emulated phone: a White repertoire chapter, an
// idea deck of two cards, and a lesson of the repertoire study that names the first card (its "your move" at
// the card's position). The lesson first: counted on the home on its checklist line (§5.320), on the study's list and the
// deck's, never due again; its end makes its idea card, then hands over to a session of its own cards, the
// card's back showing the lesson's summary with the card's long text folded. And the cards first: a new card
// offers its lesson before the guess, the lesson's end comes back to the card, a miss names the lesson, a
// lesson only anchored at the position is named beside it, and a card no lesson teaches is as it was. And the
// deck's overview (§5.315): its lessons rule by rule, the next one to watch, its text folded under them.
import { test, expect, type Page } from '@playwright/test';
import { lineToUci, planPicks, readPickStudy } from '../../scripts/checklist-pick-lib.ts';
import { AFTER_E6, CARD_D4, CARD_E3, DECK_SID, deckFiles, LESSON_CID, LESSON_LINE, LESSON_SID, lessonText, OVERVIEW, overviewText } from '../support/lessonFixture.ts';
import { REPO, TOKEN } from '../support/syncWorld.ts';
import { clickSquare, selectLine, studyMenu } from './board.ts';
import { serveGithub, world } from './github.ts';
import { serveSite, type SiteServer } from './server.ts';

let site: SiteServer;
test.beforeAll(async () => {
  site = await serveSite();
});
test.afterAll(async () => {
  await site.close();
});

const IDEA = 'idea-01-e3';
const SUMMARY = 'Once the bishop is out, e3 no longer shuts it in.';
const ideaLesson = () => lessonText({ id: IDEA, title: 'e3 once the bishop is out', summary: SUMMARY, source: 'idea card 1 of Jobava ideas', cards: [`${DECK_SID}/${CARD_E3}`] });

async function setUp(page: Page, extra: [string, string][] = []) {
  const { git, github } = world();
  const files = new Map([
    [`studies/${LESSON_SID}/study.json`, JSON.stringify({ format: 1, id: LESSON_SID, name: 'Jobava', kind: 'repertoire', chapters: [LESSON_CID] }, null, 2) + '\n'],
    [`studies/${LESSON_SID}/${LESSON_CID}.pgn`, `[Event "Jobava: Simplified"]\n[StudyName "Jobava"]\n[ChapterName "Jobava simplified"]\n[Orientation "white"]\n\n${LESSON_LINE} *\n`],
    ...deckFiles(),
    [`lessons/${LESSON_SID}/${IDEA}.json`, ideaLesson()],
    ...extra,
  ]);
  const all = new Map([...git.textsOf(), ...files]);
  const plan = planPicks(all, readPickStudy(all, LESSON_SID), 'white', 'Desktop1', [lineToUci('1. Nc3 d5 2. d4')], '2026-12-19T09:00:00.000Z');
  if (!plan.file || plan.refused.length) throw new Error('the pick was refused');
  files.set(plan.file[0], plan.file[1]);
  git.commitIfHead(git.head, 'a Jobava chapter, an idea deck, its lesson and a checklist line', files, []);
  await serveGithub(page, github);
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  return git;
}

/** The fixture lesson stepped to its end: its "your move" answered e3. */
async function finish(page: Page) {
  const lesson = page.getByTestId('lesson');
  await expect(lesson).toHaveAttribute('data-step', '0');
  for (const step of ['1', '2', '3']) {
    await page.getByTestId('lesson-next').click();
    await expect(lesson).toHaveAttribute('data-step', step);
  }
  await clickSquare(page, 'e2', 'white');
  await clickSquare(page, 'e3', 'white');
  await expect(page.getByTestId('lesson-feedback')).toContainText('e3 is right.');
  await page.getByTestId('lesson-next').click();
  await expect(lesson).toHaveAttribute('data-step', '4');
  await expect(page.getByTestId('lesson-done')).toContainText('Lesson done.');
}

test('an idea lesson first: counted on the home, listed on the study and the deck, its end makes its card and hands over to it; the card’s back shows the summary, its long text folded', async ({ page }) => {
  await setUp(page);
  // The home counts it on its checklist line and names no row for it.
  const home = page.getByTestId('home-lessons');
  await expect(home).toContainText('1 new');
  await expect(home.getByTestId('home-line-lessons').getByRole('link')).toHaveText('1 new lesson on 1. Nc3 d5 2. d4');
  await expect(home.getByTestId('lesson-row')).toHaveCount(0);

  // The deck's own page lists the lesson that teaches its card; so does the repertoire study's.
  await page.evaluate((h) => (location.hash = h), `#/study/${DECK_SID}/${CARD_E3}`);
  const onDeck = page.getByTestId('lessons-panel');
  await onDeck.locator('summary').click();
  await expect(onDeck.getByTestId('lesson-row')).toHaveAttribute('data-lesson', IDEA);
  await page.evaluate((h) => (location.hash = h), `#/study/${LESSON_SID}/${LESSON_CID}`);
  const panel = page.getByTestId('lessons-panel');
  await panel.locator('summary').click();
  await expect(panel.getByTestId('lesson-kind')).toHaveText('· 1 idea card');

  // The checklist line holding its anchor: first of its folds, said to be about the line's ideas.
  await page.evaluate(() => (location.hash = '#/checklist?sid=Rep1Jobv&side=white'));
  const line = page.locator('[data-testid="checklist-study"][data-study="Rep1Jobv"][data-side="white"]').getByTestId('checklist-line').first();
  await selectLine(line);
  const box = line.getByTestId('checklist-lessons');
  await box.locator('summary').click();
  await expect(box).toContainText('Lessons on this line’s ideas');
  await box.getByRole('link', { name: 'e3 once the bishop is out' }).click();
  await expect(page).toHaveURL(new RegExp(`#/lesson/${LESSON_SID}/${IDEA}\\?of=Rep1Jobv&side=white&line=`));

  // Before its end: one line names what it teaches (no idea card made yet, so no link).
  await expect(page.getByTestId('lesson-cards-line')).toHaveText('Teaches 1 idea card.');
  await finish(page);
  // No ladder: nothing about days. Its card is not an idea card yet: made here, then the hand-over.
  const done = page.getByTestId('lesson-done');
  await expect(done).not.toContainText('Again in');
  await expect(page.getByTestId('lesson-to-cards')).toHaveCount(0);
  await page.getByTestId('lesson-make-cards').click();
  await expect(page.getByTestId('lesson-make-cards')).toHaveCount(0);
  await expect(page.getByTestId('lesson-cards')).toContainText('Its 1 idea card keeps it fresh: it comes back on its own schedule (1 new).');
  await page.getByTestId('lesson-to-cards').click();
  await expect(page).toHaveURL(new RegExp(`#/lesson/${LESSON_SID}/${IDEA}/cards$`));

  // Its own cards: the one card, asked; the lesson is done, so nothing is offered before the guess.
  const card = page.getByTestId('idea-card');
  await expect(card).toHaveAttribute('data-card', `i|${DECK_SID}|${CARD_E3}`);
  await expect(card).toHaveAttribute('data-phase', 'asking');
  await expect(page.locator('.study-title')).toHaveText('Lesson idea cards · e3 once the bishop is out');
  await expect(page.getByTestId('idea-lesson-offer')).toHaveCount(0);
  await clickSquare(page, 'e2', 'white');
  await clickSquare(page, 'e3', 'white');
  await expect(card).toHaveAttribute('data-phase', 'back');
  await expect(page.getByTestId('idea-result')).toContainText('e3: right. Recorded: Good.');
  // Its back: the lesson's summary, the way into it, and the card's own text folded under it.
  await expect(page.getByTestId('idea-lesson-summary')).toHaveText(SUMMARY);
  await expect(page.getByTestId('idea-lesson-open')).toHaveText('▶ Lesson: e3 once the bishop is out');
  await expect(page.getByTestId('idea-lesson').locator('.lesson-mark')).toHaveText('done');
  const explanation = page.getByTestId('idea-explanation');
  await expect(explanation).toBeHidden();
  await page.getByTestId('idea-explanation-fold').locator('summary').click();
  await expect(explanation).toContainText('The dark-squared bishop is out, so e3 no longer shuts it in');
  // Its end: back to the lesson it came from.
  await page.getByRole('button', { name: /^Next( \(Space\))?$/ }).click();
  await expect(page.getByTestId('ideas-done')).toContainText('1 card answered: 0 easy, 1 good');
  await page.getByTestId('back-to-lesson').click();
  await expect(page).toHaveURL(new RegExp(`#/lesson/${LESSON_SID}/${IDEA}\\?of=Rep1Jobv&side=white&line=`));
  // Opened again, with its card reviewed and not due: the line offers practice.
  await expect(page.getByTestId('lesson-cards-line')).toHaveText('Teaches 1 idea card: practise it.');

  // Done for good: gone from the home, "done" on the list.
  await page.evaluate(() => (location.hash = '#/'));
  await expect(page.getByRole('heading', { name: 'Studies' })).toBeVisible();
  await expect(page.getByTestId('home-lessons')).toHaveCount(0);
  await page.evaluate((h) => (location.hash = h), `#/study/${LESSON_SID}/${LESSON_CID}`);
  await page.getByTestId('lessons-panel').locator('summary').click();
  await expect(page.getByTestId('lesson-mark')).toHaveText('done');
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(wide).toBeLessThanOrEqual(0);
});

test('the cards first: a new card offers its lesson before the guess, the lesson’s end comes back to it; a miss names the lesson; a card no lesson teaches is as it was', async ({ page }) => {
  // A second lesson, made from his misses: anchored at the first card's position, naming no card.
  await setUp(page, [[`lessons/${LESSON_SID}/bishop-out-first.json`, lessonText()]]);
  await page.evaluate((h) => (location.hash = h), `#/study/${DECK_SID}/${CARD_E3}`);
  await expect(page.locator('.cg-wrap')).toBeVisible();
  await studyMenu(page, 'Make idea cards');
  await expect(page.getByText('2 idea cards made')).toBeVisible();

  await page.evaluate((h) => (location.hash = h), `#/ideas/${DECK_SID}`);
  const card = page.getByTestId('idea-card');
  await expect(card).toHaveAttribute('data-card', `i|${DECK_SID}|${CARD_E3}`);
  await expect(card).toHaveAttribute('data-phase', 'asking');
  // The offer names no title (it would give the answer away): the lesson that names the card, 5 steps.
  const offer = page.getByTestId('idea-lesson-offer');
  await expect(offer).toContainText('New card. A lesson teaches it step by step (5 steps), then you come back here.');
  await expect(offer).not.toContainText('e3');
  await page.getByTestId('idea-lesson-first').click();
  await expect(page).toHaveURL(new RegExp(`#/lesson/${LESSON_SID}/${IDEA}$`));
  await finish(page);
  // Opened from the cards: its end goes back to them, to the same card, still to answer.
  await expect(page.getByTestId('lesson-to-cards')).toHaveCount(0);
  await expect(page.getByTestId('lesson-back-to-cards')).toBeVisible();
  // By show and grade's key, as by the button (§5.336).
  await page.keyboard.press('2');
  await expect(page).toHaveURL(new RegExp(`#/ideas/${DECK_SID}$`));
  await expect(card).toHaveAttribute('data-card', `i|${DECK_SID}|${CARD_E3}`);
  await expect(card).toHaveAttribute('data-phase', 'asking');
  // The lesson that names the card is done: nothing more is offered (the other lesson at this position is on its back).
  await expect(page.getByTestId('idea-lesson-offer')).toHaveCount(0);

  // A miss names the lesson that teaches the card.
  await clickSquare(page, 'g2', 'white');
  await clickSquare(page, 'g4', 'white');
  await expect(page.getByTestId('idea-feedback')).toContainText('g4 isn’t the answer (Again)');
  await expect(page.getByTestId('idea-missed-lesson').getByRole('link')).toHaveAttribute('href', `#/lesson/${LESSON_SID}/${IDEA}`);
  await expect(page.getByTestId('idea-lesson-offer')).toHaveCount(0);
  await clickSquare(page, 'e2', 'white');
  await clickSquare(page, 'e3', 'white');
  await expect(card).toHaveAttribute('data-phase', 'back');
  // The back: the naming lesson's summary; the lesson only anchored here named beside it.
  await expect(page.getByTestId('idea-lesson-summary')).toHaveText(SUMMARY);
  await expect(page.getByTestId('idea-lesson-also')).toHaveText('A lesson on this position: The bishop goes out first');
  await expect(page.getByTestId('idea-explanation')).toBeHidden();

  // The second card: no lesson teaches it, so no offer, and its explanation is shown as ever.
  await page.getByRole('button', { name: /^Next( \(Space\))?$/ }).click();
  await expect(card).toHaveAttribute('data-card', `i|${DECK_SID}|${CARD_D4}`);
  await expect(page.getByTestId('idea-lesson-offer')).toHaveCount(0);
  await clickSquare(page, 'd2', 'white');
  await clickSquare(page, 'd4', 'white');
  await expect(card).toHaveAttribute('data-phase', 'back');
  await expect(page.getByTestId('idea-lesson')).toHaveCount(0);
  await expect(page.getByTestId('idea-explanation-fold')).toHaveCount(0);
  await expect(page.getByTestId('idea-explanation')).toContainText('d4 holds the centre before the bishop comes out.');
  expect(AFTER_E6).toContain(' w KQkq -');
});

test('a deck’s overview shows its rules’ lessons, its text folded; without a lesson it is the text as ever', async ({ page }) => {
  const study = JSON.stringify({ format: 1, id: DECK_SID, name: 'Jobava ideas', kind: 'reference', chapters: [OVERVIEW, 'Overvie2', CARD_E3, CARD_D4] }, null, 2) + '\n';
  await setUp(page, [
    [`studies/${DECK_SID}/study.json`, study],
    [`studies/${DECK_SID}/${OVERVIEW}.pgn`, overviewText('Where the pieces go.\n1. The bishop first, then e3.\n2. d4 against ...d5.')],
    [`studies/${DECK_SID}/Overvie2.pgn`, overviewText('Plans.\n7. The g-pawn runs.')],
  ]);
  await page.evaluate((h) => (location.hash = h), `#/study/${DECK_SID}/${OVERVIEW}`);
  const list = page.getByTestId('overview-lessons');
  await expect(list).toContainText('1 lesson, one idea each · 1 new');
  // Rule 1 has a lesson; rule 2 has none and takes no room.
  await expect(list.getByTestId('overview-rule')).toHaveCount(1);
  await expect(list.getByTestId('overview-rule')).toContainText('Rule 1');
  // Titles alone, each lesson's sentence by a button.
  await expect(list.getByTestId('lesson-row')).toContainText('e3 once the bishop is out');
  await expect(list).not.toContainText(SUMMARY);
  await page.getByTestId('overview-sentences').click();
  await expect(list.getByTestId('lesson-row')).toContainText(SUMMARY);
  await page.getByTestId('overview-sentences').click();
  await expect(list).not.toContainText(SUMMARY);
  // The text is a tap away, whole.
  const text = page.getByTestId('overview-text');
  await expect(text.locator('.comment')).toBeHidden();
  await text.locator('summary').click();
  await expect(text.locator('.comment')).toContainText('2. d4 against ...d5.');
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(wide).toBeLessThanOrEqual(0);

  // The next one to watch; done, nothing is new and no button is left.
  await expect(page.getByTestId('overview-next')).toHaveText('▶ Start: e3 once the bishop is out');
  await page.getByTestId('overview-next').click();
  await expect(page).toHaveURL(new RegExp(`#/lesson/${LESSON_SID}/${IDEA}$`));
  await finish(page);
  await page.evaluate((h) => (location.hash = h), `#/study/${DECK_SID}/${OVERVIEW}`);
  await expect(list.getByTestId('lesson-mark')).toHaveText('done');
  await expect(page.getByTestId('overview-next')).toHaveCount(0);

  // An overview none of whose rules has a lesson reads as it did.
  await page.evaluate((h) => (location.hash = h), `#/study/${DECK_SID}/Overvie2`);
  await expect(page.locator('.notation .comment').first()).toContainText('7. The g-pawn runs.');
  await expect(list).toHaveCount(0);
  await expect(page.getByTestId('overview-text')).toHaveCount(0);
});
