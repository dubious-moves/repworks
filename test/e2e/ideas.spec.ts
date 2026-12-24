// Idea cards (PLAN.md §5.128), on a desktop viewport and an emulated phone: a small French Advance
// deck (test/fixtures/ideas, public opening knowledge) imported as a reference study, its cards
// made from the ☰ menu, then asked from the study's Train button on the home, switched to Show
// first: each new card shown first, then asked; a side line's move answered with its comment (Again), the answer found, a `!`
// move beside the first right (Good), Show and the owner's grade (Hard), and the card missed asked
// again at the end, ungraded. The events synced, then the cards removed from the same menu. And
// Guess first, the default (§5.247): every card asked at once, new ones too, the switch kept on the
// device.
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { buildImport, readImport } from '../../src/core/import/plan.ts';
import { FakeGit } from '../support/fakeGit.ts';
import { FakeGithub } from '../support/fakeGithub.ts';
import { fixtureFiles, REPO, TOKEN } from '../support/syncWorld.ts';
import { clickSquare, studyMenu } from './board.ts';
import { serveGithub } from './github.ts';
import { serveSite, type SiteServer } from './server.ts';

let site: SiteServer;
test.beforeAll(async () => {
  site = await serveSite();
});
test.afterAll(async () => {
  await site.close();
});

const DECK = readFileSync(new URL('../fixtures/ideas/french-advance.pgn', import.meta.url), 'utf8');
// Rule cards (§5.246): a rule of thumb as a card, and a card that names it.
const RULES = readFileSync(new URL('../fixtures/ideas/french-advance-rules.pgn', import.meta.url), 'utf8');
// A rule's pool (§5.254): the same deck with a pool chapter for rule 1.
const POOL = readFileSync(new URL('../fixtures/ideas/french-advance-pool.pgn', import.meta.url), 'utf8');

/** The fixture repo with the deck imported as a reference study, as the Import screen would write it. */
function deckWorld(text = DECK, name = 'French Advance ideas') {
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const built = buildImport(readImport(text), { name, kind: 'reference', source: { kind: 'file', name: 'french-advance.pgn' }, sides: new Map() }, { random, taken: new Set(['Rep0Najd']), now: '2026-10-20T08:00:00.000Z' });
  if (!built.ok) throw new Error(built.error);
  const files = fixtureFiles();
  for (const [path, text] of built.files) files.set(path, text);
  const git = new FakeGit(files);
  const github = new FakeGithub(git, { repo: REPO, branch: 'main', token: TOKEN });
  const meta = built.studies[0]!.meta;
  return { git, github, sid: meta.id, cids: meta.chapters };
}

async function play(page: Page, from: string, to: string) {
  await clickSquare(page, from, 'black');
  await clickSquare(page, to, 'black');
}

test('idea cards made for a study, asked from its Train button, and removed', async ({ page, isMobile }) => {
  const { git, github, sid, cids } = deckWorld();
  await serveGithub(page, github);
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('button.chip')).toHaveText(/^synced/);
  await page.evaluate((h) => (location.hash = h), `#/study/${sid}/${cids[1]}`);
  await expect(page.locator('.cg-wrap')).toBeVisible();
  await studyMenu(page, 'Make idea cards');
  await expect(page.getByText('3 idea cards made')).toBeVisible();

  await page.evaluate(() => (location.hash = '#/'));
  await expect(page.getByTestId('home-ideas')).toContainText('Ideas: 0 due · 3 new');
  await page.getByRole('link', { name: 'Train French Advance ideas' }).click();
  const card = page.getByTestId('idea-card');
  // Guess first by default: switched to Show first, the new card in front is shown, nothing answered on it.
  await expect(card).toHaveAttribute('data-phase', 'asking');
  await page.getByRole('group', { name: 'New cards' }).getByRole('button', { name: 'Show first' }).click();

  // A new card: shown first, its explanation, arrows and side lines, then asked.
  await expect(card).toHaveAttribute('data-phase', 'learn');
  await expect(card).toHaveAttribute('data-card', `i|${sid}|${cids[1]}`);
  const explanation = card.getByTestId('idea-explanation');
  await expect(explanation).toContainText('A pawn chain is weakest at its base');
  // At the start the explanation is the move's comment: said once, not twice.
  await expect(card.getByText('A pawn chain is weakest at its base')).toHaveCount(1);
  await expect(card.locator('.read-side-lines')).toContainText('(3... b6) Playable');
  await expect(card.locator('.cg-wrap')).toHaveClass(/orientation-black/);
  await page.getByRole('button', { name: /^Ask me( \(Space\))?$/ }).click();
  await expect(card).toHaveAttribute('data-phase', 'asking');
  await expect(page.getByTestId('idea-question')).toHaveText("White's pawns on d4 and e5 cramp you. Which pawn break attacks them?");
  await expect(card).not.toContainText('A pawn chain is weakest');
  // The kind would name the answer's kind (a break: a pawn moves): it waits for the back.
  await expect(card.locator('.train-counters')).not.toContainText('break');
  // A side line's move: its comment, not the answer, Again.
  await play(page, 'b7', 'b6');
  await expect(page.getByTestId('idea-feedback')).toContainText('b6 isn’t the answer (Again)');
  await expect(page.getByTestId('idea-feedback')).toContainText('Playable, to trade the bad bishop');
  await play(page, 'c7', 'c5');
  await expect(card).toHaveAttribute('data-phase', 'back');
  await expect(page.getByTestId('idea-result')).toHaveText('c5: right, after b6. Recorded: Again.');
  await expect(card.locator('.train-counters')).toContainText('· break');
  // The back opens at the move played, not the start, the board still Black's; c5 has no arrows, so the start's stay.
  await expect(card.locator('.read-move')).toContainText('3... c5');
  await expect(card.locator('.cg-wrap')).toHaveClass(/orientation-black/);
  await expect(card.locator('cg-container svg.cg-shapes line')).toHaveCount(1);
  // The explanation is on the back at the move played, above its comments (§5.246: it was off screen until ←), in view beside the board.
  await expect(explanation).toContainText('A pawn chain is weakest at its base');
  if (!isMobile) await expect(explanation).toBeInViewport();
  // A move with arrows of its own shows its own; the explanation stays.
  await page.getByRole('button', { name: 'End of the line' }).click();
  await expect(card.locator('cg-container svg.cg-shapes line')).toHaveCount(2);
  await expect(card.locator('.read-comments')).toContainText('A second piece on d4.');
  await expect(explanation).toContainText('A pawn chain is weakest at its base');
  // On a phone Next is under the board's controls, seen without a scroll; beside the board, in the panel.
  await expect(card.locator(isMobile ? '.train-board' : '.train-panel').getByRole('button', { name: /^Next( \(Space\))?$/ })).toBeInViewport();
  await page.getByRole('button', { name: /^Next( \(Space\))?$/ }).click();

  // A first move marked ! beside the main one is right too: Good.
  await expect(card).toHaveAttribute('data-card', `i|${sid}|${cids[2]}`);
  await page.getByRole('button', { name: /^Ask me( \(Space\))?$/ }).click();
  await play(page, 'c8', 'd7');
  await expect(page.getByTestId('idea-result')).toHaveText('Bd7: right. Recorded: Good.');
  // The back goes through the move played; the main line is one of the other moves at the start.
  await expect(card.locator('.read-move')).toContainText('5... Bd7');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(card.locator('.read-side-lines')).toContainText('(5... Qb6 6. a3 c4)');
  await page.getByRole('button', { name: /^Next( \(Space\))?$/ }).click();

  // Show, then the owner's grade.
  await expect(card).toHaveAttribute('data-card', `i|${sid}|${cids[3]}`);
  await page.getByRole('button', { name: /^Ask me( \(Space\))?$/ }).click();
  await page.getByRole('button', { name: /^Show( \(Space\))?$/ }).click();
  await expect(page.getByTestId('idea-result')).toHaveText('Shown. The answer: Bd7.');
  // A key's hint beside a button's words, but not where a finger presses it (§5.329).
  await expect(page.locator('.key-hint').first()).toBeVisible({ visible: !isMobile });
  // Shown: the back at the start, the explanation there too, and still there along the line.
  await expect(explanation).toContainText('Not yet: after ...Nxd4 Nxd4 Qxd4');
  await page.getByRole('button', { name: 'Next move' }).click();
  await expect(card.locator('.read-move')).toContainText('7... Bd7');
  await expect(explanation).toContainText('Not yet: after ...Nxd4 Nxd4 Qxd4');
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(card.locator('.read-side-lines')).toContainText('(7... Nxd4?? 8. Nxd4 Qxd4? 9. Bb5+)');
  await expect(page.getByRole('button', { name: /^Easy/ })).toBeInViewport();
  await page.getByRole('button', { name: /^Hard/ }).click();

  // The card missed: asked again at the end, not graded.
  await expect(card).toHaveAttribute('data-card', `i|${sid}|${cids[1]}`);
  await expect(card).toContainText('again, not graded');
  await play(page, 'c7', 'c5');
  await expect(page.getByTestId('idea-result')).toHaveText('c5: right.');
  await page.getByRole('button', { name: /^Next( \(Space\))?$/ }).click();
  await expect(page.getByTestId('ideas-done')).toContainText('3 cards answered: 0 easy, 1 good, 1 hard, 1 again');

  // Train again: every card, due or not; none is due today, so all are practice, nothing recorded.
  await page.getByRole('button', { name: 'Train again' }).click();
  await expect(card).toHaveAttribute('data-card', `i|${sid}|${cids[1]}`);
  await expect(card).toContainText('practice, not recorded');
  await page.getByRole('button', { name: /^Show( \(Space\))?$/ }).click();
  await page.getByRole('button', { name: /^Good/ }).click();
  await expect(card).toHaveAttribute('data-card', `i|${sid}|${cids[2]}`);
  await expect(card).toContainText('practice, not recorded');
  await play(page, 'c8', 'd7');
  await expect(page.getByTestId('idea-result')).toHaveText('Bd7: right. Practice: Good, not recorded.');

  await page.evaluate((h) => (location.hash = h), `#/study/${sid}/${cids[1]}`);
  await expect(page.locator('.cg-wrap')).toBeVisible();
  await studyMenu(page, 'Remove the idea cards');
  await page.locator('button.chip').click();
  const log = () =>
    [...git.textsOf()]
      .filter(([p]) => p.startsWith('progress/'))
      .map(([, t]) => t)
      .join('');
  await expect.poll(log, { timeout: 15_000 }).toContain(`"k":"idea","card":"i|${sid}|${cids[3]}","on":false`);
  expect(log()).toContain(`"k":"idea","card":"i|${sid}|${cids[1]}","on":true`);
  expect(log()).not.toContain(`"card":"i|${sid}|${cids[0]}"`);
  expect(log()).toMatch(new RegExp(`"k":"review","card":"i\\|${sid}\\|${cids[1]}","g":1,"ms":\\d+,"w":\\["b7b6"\\]`));
  expect(log().split(`"card":"i|${sid}|${cids[2]}","g":3`).length, 'practice is not recorded').toBe(2);
  expect(log()).toContain(`"card":"i|${sid}|${cids[3]}","g":2`);
});

test('Guess first, the default, asks a new card at once; Show first shows it first; the choice kept on the device', async ({ page }) => {
  const { github, sid, cids } = deckWorld();
  await serveGithub(page, github);
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('button.chip')).toHaveText(/^synced/);
  await page.evaluate((h) => (location.hash = h), `#/study/${sid}/${cids[1]}`);
  await expect(page.locator('.cg-wrap')).toBeVisible();
  await studyMenu(page, 'Make idea cards');
  await expect(page.getByText('3 idea cards made')).toBeVisible();
  await page.evaluate((h) => (location.hash = h), `#/ideas/${sid}`);
  const card = page.getByTestId('idea-card');
  const modes = page.getByRole('group', { name: 'New cards' });

  // Guess first by default: the new card is asked at once, its answer not shown, then its back after the guess.
  await expect(modes.getByRole('button', { name: 'Guess first' })).toHaveAttribute('aria-pressed', 'true');
  await expect(card).toHaveAttribute('data-phase', 'asking');
  await expect(page.getByTestId('idea-question')).toHaveText("White's pawns on d4 and e5 cramp you. Which pawn break attacks them?");
  await expect(card).not.toContainText('A pawn chain is weakest');
  await play(page, 'c7', 'c5');
  await expect(page.getByTestId('idea-result')).toHaveText('c5: right. Recorded: Good.');
  await expect(card.getByTestId('idea-explanation')).toContainText('A pawn chain is weakest at its base');
  await page.getByRole('button', { name: /^Next( \(Space\))?$/ }).click();
  await expect(card).toHaveAttribute('data-card', `i|${sid}|${cids[2]}`);
  await expect(card).toHaveAttribute('data-phase', 'asking');
  await expect(card).toContainText('new');

  // Show first, while nothing is answered: the card is shown first; back to Guess first: asked.
  await modes.getByRole('button', { name: 'Show first' }).click();
  await expect(card).toHaveAttribute('data-phase', 'learn');
  await modes.getByRole('button', { name: 'Guess first' }).click();
  await expect(card).toHaveAttribute('data-phase', 'asking');

  // Show first kept on the device: a new visit shows the new card first.
  await modes.getByRole('button', { name: 'Show first' }).click();
  await page.reload();
  await expect(page.getByRole('group', { name: 'New cards' }).getByRole('button', { name: 'Show first' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('idea-card')).toHaveAttribute('data-phase', 'learn');
});

test('a rule card: its rule, and lines from move 1 to where it holds and gives way; a card that names it shows the rule; Read keeps the explanation', async ({ page, isMobile }) => {
  // A name long enough to reach its card's buttons on the home (§5.326).
  const { github, sid, cids } = deckWorld(RULES, 'French rule ideas for the Advance, main lines and sidelines');
  await serveGithub(page, github);
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('button.chip')).toHaveText(/^synced/);
  // On the home its name keeps clear of the card's buttons, which stand in the card's corner (§5.326).
  const home = page.locator('.study-card').filter({ hasText: 'French rule ideas' });
  await expect(home).toBeVisible();
  const under = await home.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el.querySelector('.study-card-title')!);
    const buttons = el.querySelector('.study-card-actions')!.getBoundingClientRect();
    return [...range.getClientRects()].some((r) => r.right > buttons.left && r.top < buttons.bottom && r.bottom > buttons.top);
  });
  expect(under).toBe(false);
  await expect(page.getByRole('link', { name: 'remote spike' })).toBeVisible();
  await page.evaluate((h) => (location.hash = h), `#/study/${sid}/${cids[0]}`);
  await expect(page.locator('.cg-wrap')).toBeVisible();
  // The test pages' links are the home's, not under every board; the deck's explanation tells its lines whole, where a
  // comment's lines are folded to their first move: from move 1, each would read "(1. e4)" (§5.326).
  await expect(page.getByRole('link', { name: 'remote spike' })).toHaveCount(0);
  await expect(page.locator('.comment', { hasText: 'The chain' }).first()).toContainText('(1. e4 e6 2. d4 d5 3. e5 c5 4. c3 Nc6 5. Nf3 Qb6)');
  await studyMenu(page, 'Make idea cards');
  await expect(page.getByText('2 idea cards made')).toBeVisible();
  await page.evaluate((h) => (location.hash = h), `#/ideas/${sid}`);
  const card = page.getByTestId('idea-card');
  const modes = page.getByRole('group', { name: 'New cards' });
  await expect(modes.getByRole('button', { name: 'Guess first' })).toHaveAttribute('aria-pressed', 'true');

  // Asked like any card: neither the rule nor its kind while it asks.
  await expect(card).toHaveAttribute('data-card', `i|${sid}|${cids[0]}`);
  await expect(card).toHaveAttribute('data-phase', 'asking');
  await expect(page.getByTestId('idea-question')).toHaveText('White has just played 3. e5. What do we play, and why?');
  await expect(card).not.toContainText('hit its base');
  await expect(card.locator('.train-counters')).not.toContainText('rule');
  await play(page, 'c7', 'c5');
  await expect(page.getByTestId('idea-result')).toHaveText('c5: right. Recorded: Good.');
  await expect(card.locator('.train-counters')).toContainText('· rule');
  await expect(page.getByTestId('idea-rule')).toHaveText('Rule of thumb 1: Against the d4-e5 chain, hit its base at once: ...c5, then ...Nc6 and ...Qb6 on d4.');
  // Its explanation at the move played, with the lines from move 1: one previews where the rule gives way.
  const explanation = card.getByTestId('idea-explanation');
  await expect(card.locator('.read-move')).toContainText('3... c5');
  await expect(explanation).toContainText('Where it gives way');
  await explanation.locator('.line-move', { hasText: 'Bd7' }).click();
  await expect(page.locator('.preview-bar')).toContainText('Bd7');
  await page.locator('.preview-bar').getByRole('button', { name: 'Back' }).click();
  await expect(page.locator('.preview-bar')).toHaveCount(0);
  await page.getByRole('button', { name: /^Next( \(Space\))?$/ }).click();

  // The card that names rule 1 shows it on its back, with a way to the rule's card.
  await expect(card).toHaveAttribute('data-card', `i|${sid}|${cids[1]}`);
  await page.getByRole('button', { name: /^Show( \(Space\))?$/ }).click();
  await expect(page.getByTestId('idea-rule')).toContainText('The rule 1: Against the d4-e5 chain');
  await expect(page.getByTestId('idea-rule').getByRole('link', { name: 'Its card' })).toHaveAttribute('href', `#/study/${sid}/${cids[0]}`);
  await expect(card.getByTestId('idea-explanation')).toContainText('Take on d4 first');

  // The Read view of a deck chapter: the explanation at every move, its lines from move 1 clickable.
  await page.evaluate((h) => (location.hash = h), `#/read/${sid}/${cids[0]}?at=c5,c3,Nc6`);
  const read = page.getByTestId('idea-explanation');
  await expect(page.locator('.read-move')).toContainText('4... Nc6');
  await expect(page.locator('.read-comments')).toContainText('A second piece on d4.');
  await expect(read).toContainText('Where it holds');
  await read.locator('.line-move', { hasText: 'Qb6' }).first().click();
  await expect(page.locator('.preview-bar')).toContainText('Qb6');
  if (!isMobile) await expect(read).toBeInViewport();
});

test('a rule’s pool: one card, a position drawn each review, All positions in turn, then back to the cards', async ({ page }) => {
  const { github, sid, cids } = deckWorld(POOL, 'French pool ideas');
  await serveGithub(page, github);
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('button.chip')).toHaveText(/^synced/);
  await page.evaluate((h) => (location.hash = h), `#/study/${sid}/${cids[0]}`);
  await expect(page.locator('.cg-wrap')).toBeVisible();
  await studyMenu(page, 'Make idea cards');
  // The pool chapter makes no card.
  await expect(page.getByText('2 idea cards made')).toBeVisible();
  await page.evaluate((h) => (location.hash = h), `#/ideas/${sid}`);
  const card = page.getByTestId('idea-card');

  // The first review asks the rule card's own position.
  await expect(card).toHaveAttribute('data-chapter', cids[0]!);
  await expect(card.locator('.train-counters')).toContainText('1 of 2 · position 1 of 4');
  await play(page, 'c7', 'c5');
  await expect(page.getByTestId('idea-result')).toHaveText('c5: right. Recorded: Good.');

  // All 4 positions, as practice.
  await page.getByTestId('idea-all-positions').click();
  await expect(card.locator('.train-counters')).toContainText('All positions · 1 of 4');
  await play(page, 'c7', 'c5');
  await expect(page.getByTestId('idea-result')).toHaveText('c5: right. Practice: Good, not recorded.');
  await page.getByRole('button', { name: /^Next( \(Space\))?$/ }).click();
  // A position of the pool chapter: its question, its way in, its explanation on the back.
  await expect(card).toHaveAttribute('data-card', `i|${sid}|${cids[0]}`);
  await expect(page.getByTestId('idea-question')).toHaveText('White has just played 5. Nf3. What do we play, and why?');
  await expect(page.getByTestId('idea-way')).toContainText('1. e4 e6 2. d4 d5 3. e5 c5 4. c3 Nc6 5. Nf3');
  await play(page, 'd8', 'b6');
  await expect(card.getByTestId('idea-explanation')).toContainText('The queen is the third piece on d4.');
  await expect(page.getByTestId('idea-rule')).toContainText('Rule of thumb 1: Against the d4-e5 chain');
  await page.getByRole('button', { name: /^Next( \(Space\))?$/ }).click();
  // The near-miss: the mistake beside it answered with its comment, then asked again at the end.
  await expect(page.getByTestId('idea-question')).toHaveText('White has just played 7. cxd4. What do we play, and why?');
  await play(page, 'c6', 'd4');
  await expect(page.getByTestId('idea-feedback')).toContainText('Qxd4 takes our queen');
  await play(page, 'c8', 'd7');
  await expect(card.getByTestId('idea-explanation')).toContainText('Here the rule gives way');
  await page.getByRole('button', { name: /^Next( \(Space\))?$/ }).click();
  await expect(page.getByTestId('idea-question')).toHaveText('White has just played 4. Nf3. What do we play, and why?');
  await play(page, 'b8', 'c6');
  await page.getByRole('button', { name: /^Next( \(Space\))?$/ }).click();
  await expect(card.locator('.train-counters')).toContainText('All positions · 5 of 5');
  await play(page, 'c8', 'd7');
  await page.getByRole('button', { name: /^Next( \(Space\))?$/ }).click();
  await expect(page.getByTestId('ideas-positions-done')).toContainText('4 positions answered: 0 easy, 3 good, 0 hard, 1 again.');

  // Back to the cards where they were left: the rule's back, then the card that names the rule, a card of its own.
  await page.getByRole('button', { name: 'Back to the cards' }).click();
  await expect(page.getByTestId('idea-result')).toHaveText('c5: right. Recorded: Good.');
  await page.getByRole('button', { name: /^Next( \(Space\))?$/ }).click();
  await expect(card).toHaveAttribute('data-card', `i|${sid}|${cids[1]}`);
  await expect(card.locator('.train-counters')).not.toContainText('position');
  await play(page, 'c5', 'd4');
  await page.getByRole('button', { name: /^Next( \(Space\))?$/ }).click();
  await expect(page.getByTestId('ideas-done')).toContainText('2 cards answered');

  // The next review draws another of the rule's positions (Train again draws as a review would).
  await page.getByRole('button', { name: 'Train again' }).click();
  await expect(card).toHaveAttribute('data-card', `i|${sid}|${cids[0]}`);
  await expect(card).toHaveAttribute('data-chapter', new RegExp(`^${cids[2]}~`));
  await expect(card.locator('.train-counters')).toContainText(/position [234] of 4/);
});

