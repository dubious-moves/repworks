// A checklist line's idea cards (PLAN.md §5.271), on a desktop viewport and an emulated phone, with
// the fixture repertoire (a Black Sicilian) and a three-card idea deck imported as a reference study:
// a card at 1.e4 (the Alapin line's lead-up), one at 2.c3 (its end) and one at 2.Nf3 (another line).
// The Alapin added to the checklist; its "Idea cards" folded on the line show 0/2 and 2 to learn
// (the third card is on another line); the session asks the two, and its end goes back to the
// checklist, now 2/2, all learned. And a card linked by a session (§5.276, `idea-links/<study>.json`): the
// third card, at 2.Nf3, linked to the Alapin's 2.c3 with a reason, is on the line too, listed as linked.
// And show and grade (§5.334): started from the fold, 2 and 4 alone, the answer played, its line stepped by 1 and Space, the reviews in the repo; switched by 1 and back.
import { test, expect, type Page } from '@playwright/test';
import { buildImport, readImport } from '../../src/core/import/plan.ts';
import { FakeGit } from '../support/fakeGit.ts';
import { FakeGithub } from '../support/fakeGithub.ts';
import { fixtureFiles, REPO, TOKEN } from '../support/syncWorld.ts';
import { clickSquare, selectLine, studyMenu } from './board.ts';
import { serveGithub } from './github.ts';
import { walkOnce } from './prefs.ts';
import { serveSite, type SiteServer } from './server.ts';

let site: SiteServer;
test.beforeAll(async () => {
  site = await serveSite();
});
test.afterAll(async () => {
  await site.close();
});

const card = (name: string, fen: string, kind: string, question: string, moves: string) =>
  `[Event "Ideas: Sicilian"]\n[ChapterName "${name}"]\n[Orientation "black"]\n[FEN "${fen}"]\n[SetUp "1"]\n[IdeaKind "${kind}"]\n[IdeaQuestion "${question}"]\n[IdeaSource "test deck"]\n\n{ ${name} } ${moves} *\n`;
const DECK = [
  card('1. Fight for the centre', 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', 'break', 'White has played e4. How do you contest d4?', '1... c5 2. Nf3 d6'),
  card('2. Develop against the Alapin', 'rnbqkbnr/pp1ppppp/8/2p5/4P3/2P5/PP1P1PPP/RNBQKBNR b KQkq - 0 2', 'placement', 'White has played c3. Which piece develops?', '2... Nf6'),
  card('3. Develop against the Open', 'rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2', 'structure', 'White has played Nf3. What supports the centre?', '2... d6'),
].join('\n');

function deckWorld(links?: (deck: string, cids: string[]) => unknown) {
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const built = buildImport(readImport(DECK), { name: 'Sicilian ideas', kind: 'reference', source: { kind: 'file', name: 'sicilian.pgn' }, sides: new Map() }, { random, taken: new Set(['Rep0Najd']), now: '2026-10-20T08:00:00.000Z' });
  if (!built.ok) throw new Error(built.error);
  const files = fixtureFiles();
  for (const [path, text] of built.files) files.set(path, text);
  const meta = built.studies[0]!.meta;
  if (links) files.set('idea-links/Rep0Najd.json', JSON.stringify(links(meta.id, meta.chapters)));
  const git = new FakeGit(files);
  const github = new FakeGithub(git, { repo: REPO, branch: 'main', token: TOKEN });
  return { git, github, sid: meta.id, cids: meta.chapters };
}

const play = async (page: Page, from: string, to: string) => {
  await clickSquare(page, from, 'black');
  await clickSquare(page, to, 'black');
};

/** The Alapin on the checklist and the deck's three cards made; the line's "Idea cards" fold. */
async function lineWithCards(page: Page, sid: string, cid: string) {
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  await page.evaluate(() => (location.hash = '#/train/Rep0Najd'));
  const list = page.getByRole('complementary', { name: 'Lines to train' });
  await list.getByRole('button', { name: /Show lines/ }).click();
  await list.getByRole('button', { name: 'Alapin', exact: true }).click();
  const row = list.locator('.line-list-row').filter({ hasText: 'Nf6' });
  await row.getByRole('button', { name: 'Line menu' }).click();
  await row.getByRole('button', { name: 'Add to the checklist' }).click();
  await expect(page.getByTestId('line-list-said')).toHaveText('Added to the checklist: it stays when the list is made again');
  await page.evaluate((h) => (location.hash = h), `#/study/${sid}/${cid}`);
  await expect(page.locator('.cg-wrap')).toBeVisible();
  await studyMenu(page, 'Make idea cards');
  await expect(page.getByText('3 idea cards made')).toBeVisible();
  await page.evaluate(() => (location.hash = '#/checklist?sid=Rep0Najd&side=black'));
  const line = page.locator('[data-testid="checklist-study"][data-study="Rep0Najd"][data-side="black"]').getByTestId('checklist-line');
  await selectLine(line);
  return line.getByTestId('checklist-ideas');
}

test('a checklist line’s idea cards: the enrolled cards on its lines folded on it, learned in a session that ends back on the checklist', async ({ page }) => {
  await walkOnce(page);
  const { github, sid, cids } = deckWorld();
  await serveGithub(page, github);
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);

  // The Alapin added to the checklist from the line list's ⋯.
  await page.evaluate(() => (location.hash = '#/train/Rep0Najd'));
  const list = page.getByRole('complementary', { name: 'Lines to train' });
  await list.getByRole('button', { name: /Show lines/ }).click();
  await list.getByRole('button', { name: 'Alapin', exact: true }).click();
  const row = list.locator('.line-list-row').filter({ hasText: 'Nf6' });
  await row.getByRole('button', { name: 'Line menu' }).click();
  await row.getByRole('button', { name: 'Add to the checklist' }).click();
  await expect(page.getByTestId('line-list-said')).toHaveText('Added to the checklist: it stays when the list is made again');

  // Before the deck's cards are made: no idea cards on the line.
  await page.evaluate(() => (location.hash = '#/checklist?sid=Rep0Najd&side=black'));
  const section = page.locator('[data-testid="checklist-study"][data-study="Rep0Najd"][data-side="black"]');
  await expect(section.getByTestId('checklist-line')).toHaveCount(1);
  await selectLine(section.getByTestId('checklist-line'));
  await expect(section.getByTestId('checklist-branch')).toBeVisible();
  await expect(section.getByTestId('checklist-ideas')).toHaveCount(0);

  await page.evaluate((h) => (location.hash = h), `#/study/${sid}/${cids[0]}`);
  await expect(page.locator('.cg-wrap')).toBeVisible();
  await studyMenu(page, 'Make idea cards');
  await expect(page.getByText('3 idea cards made')).toBeVisible();

  await page.evaluate(() => (location.hash = '#/checklist?sid=Rep0Najd&side=black'));
  const ideas = section.getByTestId('checklist-ideas');
  // Two of the three cards have a position on the Alapin line's lines (1.e4 on its way in, 2.c3 at its end).
  await expect(ideas.getByTestId('checklist-ideas-count')).toHaveText('0/2');
  await expect(ideas.getByTestId('checklist-ideas-left')).toHaveText('2 to learn');
  await expect(ideas.getByTestId('checklist-ideas-train')).toBeHidden();
  await ideas.locator('summary').click();
  await expect(ideas.getByTestId('checklist-ideas-train')).toHaveText('Learn');
  await ideas.getByTestId('checklist-ideas-train').click();

  await expect(page).toHaveURL(/#\/checklist\/Rep0Najd\/ideas\?side=black&line=e2e4,c7c5,c2c3,g8f6$/);
  await expect(page.locator('.study-title')).toHaveText('Checklist idea cards · Test repertoire');
  const cardEl = page.getByTestId('idea-card');
  await expect(cardEl).toHaveAttribute('data-card', `i|${sid}|${cids[0]}`);
  await expect(cardEl.locator('.train-counters')).toContainText('1 of 2');
  await play(page, 'c7', 'c5');
  await expect(page.getByTestId('idea-result')).toContainText('c5: right');
  await page.getByRole('button', { name: /^Next( \(Space\))?$/ }).click();
  await expect(cardEl).toHaveAttribute('data-card', `i|${sid}|${cids[1]}`);
  await expect(cardEl.locator('.train-counters')).toContainText('2 of 2');
  await play(page, 'g8', 'f6');
  await page.getByRole('button', { name: /^Next( \(Space\))?$/ }).click();

  // Done: the third card was never asked. Back to the checklist, where the line's count stands as the session left it.
  const done = page.getByTestId('ideas-done');
  await expect(done).toContainText('2 cards answered');
  await done.getByTestId('back-to-checklist').click();
  await expect(page).toHaveURL(/#\/checklist\?sid=Rep0Najd&side=black&line=e2e4,c7c5,c2c3,g8f6$/);
  await expect(ideas.getByTestId('checklist-ideas-count')).toHaveText('2/2');
  await expect(ideas.getByTestId('checklist-ideas-left')).toHaveText('all learned');

  // Nothing due: no Learn or Review, but Review all asks every card (§5.275), the ones not due as practice.
  await ideas.locator('summary').click();
  await expect(ideas.getByTestId('checklist-ideas-train')).toHaveCount(0);
  await expect(ideas).toContainText('Nothing due.');
  await ideas.getByTestId('checklist-ideas-all').click();
  await expect(page).toHaveURL(/#\/checklist\/Rep0Najd\/ideas\?side=black&line=e2e4,c7c5,c2c3,g8f6&all=1$/);
  await expect(cardEl).toHaveAttribute('data-card', `i|${sid}|${cids[0]}`);
  await expect(cardEl.locator('.train-counters')).toContainText('1 of 2');
  await play(page, 'c7', 'c5');
  await page.getByRole('button', { name: /^Next( \(Space\))?$/ }).click();
  await expect(cardEl).toHaveAttribute('data-card', `i|${sid}|${cids[1]}`);
  await play(page, 'g8', 'f6');
  await page.getByRole('button', { name: /^Next( \(Space\))?$/ }).click();
  await expect(done).toContainText('2 cards answered');
  await expect(done).toContainText('The ones not due were practice');
  await done.getByTestId('back-to-checklist').click();
  await expect(page).toHaveURL(/#\/checklist\?sid=Rep0Najd&side=black&line=e2e4,c7c5,c2c3,g8f6$/);
});

test('a card a session linked to a position on the line is on the line, listed as linked with its reason', async ({ page }) => {
  await walkOnce(page);
  const reason = 'The same pile-up on the centre against any second move.';
  const { github, sid, cids } = deckWorld((deck, c) => ({
    format: 1,
    links: [
      { deck, cid: c[2], at: '1. e4 c5 2. c3', why: reason },
      // An entry the app can't read is left out, the rest still read.
      { deck, cid: c[1], at: '1. e4 e4', why: 'illegal' },
    ],
  }));
  await serveGithub(page, github);
  const ideas = await lineWithCards(page, sid, cids[0]!);
  // The two by position, and the third by its link.
  await expect(ideas.getByTestId('checklist-ideas-count')).toHaveText('0/3');
  await ideas.locator('summary').click();
  const cards = ideas.getByTestId('checklist-ideas-list').locator('li');
  await expect(cards).toHaveCount(3);
  await expect(cards.nth(0)).toHaveAttribute('data-via', 'position');
  await expect(cards.nth(2)).toHaveAttribute('data-via', 'link');
  await expect(cards.nth(2)).toContainText(`3. Develop against the Open · linked: ${reason}`);
  // The session asks all three.
  await ideas.getByTestId('checklist-ideas-train').click();
  await expect(page.getByTestId('idea-card').locator('.train-counters')).toContainText('1 of 3');
});

test('show and grade from the checklist: 2 shows and knows, 4 misses, the missed card back at the end; 1 and Play the moves switch', async ({ page, isMobile }) => {
  await walkOnce(page);
  const { git, github, sid, cids } = deckWorld();
  await serveGithub(page, github);
  const ideas = await lineWithCards(page, sid, cids[0]!);
  await ideas.locator('summary').click();
  await ideas.getByTestId('checklist-ideas-show').click();
  await expect(page).toHaveURL(/#\/checklist\/Rep0Najd\/ideas\?side=black&line=e2e4,c7c5,c2c3,g8f6&show=1$/);

  const cardEl = page.getByTestId('idea-card');
  const presses = page.getByRole('group', { name: 'Show and grade' });
  const result = page.getByTestId('idea-result');
  await expect(cardEl).toHaveAttribute('data-card', `i|${sid}|${cids[0]}`);
  await expect(presses.getByRole('button')).toHaveText(['Show (2)', 'Missed it (4)']);
  await expect(presses).toBeInViewport({ ratio: 1 });
  const asked = await presses.boundingBox();
  // The board takes no move.
  await play(page, 'c7', 'c5');
  await expect(cardEl).toHaveAttribute('data-phase', 'asking');
  await expect(cardEl.locator('.cg-wrap piece.black.pawn')).toHaveCount(8);
  await page.keyboard.press('2');
  await expect(cardEl).toHaveAttribute('data-phase', 'back');
  await expect(result).toHaveText(/Shown\. The answer: c5\./);
  await expect(presses.getByRole('button')).toHaveText(['Knew it (2)', 'Missed it (4)']);
  // On a phone the keys stay in one place, right under the board.
  if (isMobile) expect(Math.abs((await presses.boundingBox())!.y - asked!.y)).toBeLessThan(2);
  // The answer is played on the board; 1 and Space step its line on and back, a button in focus or not, the card staying.
  const at = cardEl.locator('.read-move');
  await expect(at).toHaveText(/^1\.\.\. c5\s+1 \/ 3$/);
  await expect(cardEl.locator('.cg-wrap square.last-move')).toHaveCount(2);
  await page.keyboard.press('1');
  await expect(at).toHaveText(/^2\. Nf3\s+2 \/ 3$/);
  await page.getByRole('button', { name: 'Next move' }).click();
  await expect(at).toHaveText(/3 \/ 3$/);
  await page.keyboard.press(' ');
  await expect(at).toHaveText(/2 \/ 3$/);
  await page.keyboard.press(' ');
  await page.keyboard.press(' ');
  await expect(at).toHaveText(/^Start\s+0 \/ 3$/);
  await expect(cardEl).toHaveAttribute('data-card', `i|${sid}|${cids[0]}`);
  await page.keyboard.press('2');

  // Missed before it is shown: recorded, and the card stays to be read.
  await expect(cardEl).toHaveAttribute('data-card', `i|${sid}|${cids[1]}`);
  await page.keyboard.press('4');
  await expect(result).toHaveText(/Missed\. Recorded: Again\. The answer: Nf6\./);
  await expect(at).toHaveText(/^2\.\.\. Nf6/);
  await expect(presses.getByRole('button')).toHaveText(['Next (2)']);
  await presses.getByRole('button', { name: 'Next' }).click();

  // Back at the end, ungraded. Played for a change, then by the keys again: "1".
  await expect(cardEl.locator('.train-counters')).toContainText('3 of 3 · again, not graded');
  await page.getByTestId('idea-play-moves').click();
  await expect(presses).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Show( \(Space\))?$/ })).toBeVisible();
  await page.keyboard.press('1');
  await presses.getByRole('button', { name: 'Show' }).click();
  await expect(cardEl).toHaveAttribute('data-phase', 'back');
  await presses.getByRole('button', { name: 'Knew it' }).click();

  const done = page.getByTestId('ideas-done');
  await expect(done).toContainText('2 cards answered: 0 easy, 1 good, 0 hard, 1 again');
  await done.getByTestId('back-to-checklist').click();
  await expect(ideas.getByTestId('checklist-ideas-count')).toHaveText('2/2');

  await expect(ideas.getByTestId('checklist-ideas-left')).toHaveText('all learned');
  // The two grades, once each: the retry recorded nothing.
  const log = () =>
    [...git.textsOf()]
      .filter(([p]) => p.startsWith('progress/'))
      .flatMap(([, t]) => t.split('\n').filter((l) => l.includes('"k":"review","card":"i|')))
      .map((l) => /"card":"([^"]+)","g":(\d)/.exec(l)!.slice(1));
  await page.locator('button.chip').click();
  await expect.poll(log, { timeout: 15_000 }).toEqual([
    [`i|${sid}|${cids[0]}`, '3'],
    [`i|${sid}|${cids[1]}`, '1'],
  ]);

  // Nothing waiting: every card, as practice.
  await ideas.locator('summary').click();
  await ideas.getByTestId('checklist-ideas-show').click();
  await expect(page).toHaveURL(/&all=1&show=1$/);
  await expect(cardEl.locator('.train-counters')).toContainText('1 of 2 · practice, not recorded');
  await expect(presses.getByRole('button')).toHaveText(['Show (2)', 'Missed it (4)']);
});
