// Look-alikes (PLAN.md §5.322), on a desktop viewport and an emulated phone: a White study whose 2... e6 wants 3. e4
// and whose 2... Nf6 wants 3. Bf4, all learned. 3. Bf4 against 2... e6, once put right, is asked for in both, the
// one where it was right first, what differs circled, and the line goes on by itself; Skip goes on with it at once;
// a second time in the session it isn't asked. With a sentence written for the pair (§5.338), why the other one's move
// was right there is said back at the position missed; a tap opens it on a phone. And the checklist line's own
// session, from its button.
import { test, expect, type Page } from '@playwright/test';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import type { NormalMove } from 'chessops/types';
import { lineToUci, planPicks, readPickStudy } from '../../scripts/checklist-pick-lib.ts';
import { positionKeyOf } from '../../src/core/chess/positionKey.ts';
import { standardUci } from '../../src/core/chess/uci.ts';
import { formatEvent, type KnownEvent } from '../../src/core/progress/events.ts';
import { repertoireCard } from '../../src/core/progress/cards.ts';
import { REPO, TOKEN } from '../support/syncWorld.ts';
import { clickSquare, selectLine } from './board.ts';
import { fakeEngine } from './engine.ts';
import { serveGithub, world } from './github.ts';
import { serveSite, type SiteServer } from './server.ts';

let site: SiteServer;
test.beforeAll(async () => {
  site = await serveSite({ engine: fakeEngine(100, {}) });
});
test.afterAll(async () => {
  await site.close();
});

const SID = 'Rep1Twin';
const CID = 'Ch1Twins';
const LINES = ['Nc3 d5 d4 e6 e4 Bb4 e5', 'Nc3 d5 d4 Nf6 Bf4'];
const walk = (sans: string) => {
  const pos = Chess.default();
  return sans.split(' ').map((san) => {
    const move = parseSan(pos, san) as NormalMove;
    const at = { key: positionKeyOf(pos), white: pos.turn === 'white', uci: standardUci(pos, move) };
    pos.play(move);
    return at;
  });
};

async function setUp(page: Page, why?: string) {
  const { git, github } = world();
  const files = new Map([
    [`studies/${SID}/study.json`, JSON.stringify({ format: 1, id: SID, name: '1. Nc3 test', kind: 'repertoire', chapters: [CID] }, null, 2) + '\n'],
    [`studies/${SID}/${CID}.pgn`, `[Event "1. Nc3: Main"]\n[StudyName "1. Nc3 test"]\n[ChapterName "Main"]\n[Orientation "white"]\n\n1. Nc3 d5 2. d4 e6 (2... Nf6 3. Bf4) 3. e4 Bb4 4. e5 *\n`],
  ]);
  const all = new Map([...git.textsOf(), ...files]);
  const plan = planPicks(all, readPickStudy(all, SID), 'white', 'Desktop1', [lineToUci('1. Nc3 d5 2. d4')], '2026-12-19T09:00:00.000Z');
  if (!plan.file || plan.refused.length) throw new Error('a pick was refused');
  let n = Math.max(0, ...[...plan.file[1].matchAll(/"n":(\d+)/g)].map((m) => Number(m[1]))) + 1;
  const cards = new Set(LINES.flatMap((l) => walk(l).filter((m) => m.white).map((m) => repertoireCard(m.key, m.uci))));
  const taught = [...cards].map((card) => formatEvent({ v: 1, n: n++, t: '2026-12-19T10:00:00.000Z', k: 'taught', card } as KnownEvent));
  files.set(plan.file[0], `${plan.file[1]}${taught.join('\n')}\n`);
  if (why) {
    const twin = { line: '1. Nc3 d5 2. d4 Nf6 3. Bf4', text: why };
    files.set(`why/${SID}/${CID}.json`, JSON.stringify({ version: 1, study: SID, chapter: CID, positions: { [walk('Nc3 d5 d4 e6 e4').at(-1)!.key]: { ours: 'e2e4', wrong: { c1f4: { size: 'playable', twin } } } } }));
  }
  git.commitIfHead(git.head, 'a study, a checklist line and what is learned', files, []);
  await page.addInitScript(() => localStorage.setItem('repworks.paceSettings', JSON.stringify({ pace: 'custom', customMs: 100, lookMs: 100 })));
  await serveGithub(page, github);
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
}

const go = (page: Page, hash: string) => page.evaluate((h) => (location.hash = h), hash);
const play = async (page: Page, from: string, to: string) => {
  await clickSquare(page, from, 'white');
  await clickSquare(page, to, 'white');
};
const grid = (page: Page) => page.locator('.train-grid');
const moves = (page: Page) => page.locator('.train-moves');
const feedback = (page: Page) => page.locator('.train-feedback');
const twinNote = (page: Page) => page.getByTestId('twin-note');
const boxAt = async (page: Page) => Math.round((await page.locator('.train-board').boundingBox())!.height);
const circles = (page: Page) => page.locator('.train-board svg circle');

/** The checklist line's lines, up to 2... e6, where 3. Bf4 is played and put right by 3. e4. */
async function mixUp(page: Page) {
  await go(page, `#/checklist/${SID}/train?side=white&line=b1c3,d7d5,d2d4&all=1`);
  for (const [before, from, to] of [[/^$/, 'b1', 'c3'], [/1\. Nc3 d5$/, 'd2', 'd4']] as const) {
    await expect(moves(page)).toHaveText(before);
    await expect(grid(page)).toHaveAttribute('data-phase', 'ask');
    await play(page, from, to);
  }
  await expect(moves(page)).toHaveText(/2\. d4 e6$/);
  await expect(grid(page)).toHaveAttribute('data-phase', 'ask');
  await play(page, 'c1', 'f4');
  await expect(page.getByTestId('why-note')).toContainText('Our move with');
  await expect(grid(page)).toHaveAttribute('data-phase', 'wrong');
  await play(page, 'e2', 'e4');
}

test('a miss with a look-alike: both asked, the other one first, and the line goes on', async ({ page }) => {
  await setUp(page);
  await mixUp(page);
  await expect(feedback(page)).toHaveText('Look-alike 1 of 2: what do we play here?');
  const height = await boxAt(page);
  await expect(twinNote(page)).toHaveText('Now Black’s pawn on e7, not e6, and Black’s knight on f6, not g8.');
  await expect(circles(page)).toHaveCount(4);
  // The other position's move is wrong here: ours is shown, and asked.
  await play(page, 'e2', 'e4');
  await expect(twinNote(page)).toContainText('e4: right in the other position.');
  await expect(feedback(page)).toHaveText('Look-alike 1 of 2: play our move');
  await play(page, 'c1', 'f4');
  await expect(feedback(page)).toHaveText('Look-alike 2 of 2: what do we play here?');
  await expect(twinNote(page)).toHaveText('Now Black’s pawn on e6, not e7, and Black’s knight on g8, not f6.');
  expect(await boxAt(page)).toBe(height);
  await play(page, 'e2', 'e4');
  await expect(moves(page)).toHaveText(/3\. e4 Bb4$/);
  await expect(page.getByTestId('twin-skip')).toHaveCount(0);
  await play(page, 'e4', 'e5');
});

test('back at the position missed: why the other one’s move was right there', async ({ page, isMobile }) => {
  const why = 'There the knight stood on f6, where it holds our king’s pawn back, so the bishop came out first and the pawn waited.';
  const now = 'Black’s pawn on e6, not e7, and Black’s knight on g8, not f6.';
  await setUp(page, why);
  await mixUp(page);
  await expect(feedback(page)).toHaveText('Look-alike 1 of 2: what do we play here?');
  await expect(twinNote(page)).toHaveText('Now Black’s pawn on e7, not e6, and Black’s knight on f6, not g8.');
  const height = await boxAt(page);
  await play(page, 'c1', 'f4');
  await expect(feedback(page)).toHaveText('Look-alike 2 of 2: what do we play here?');
  await expect(twinNote(page)).toHaveText(`${why} Now ${now}`);
  expect(await boxAt(page)).toBe(height);
  // A phone's box keeps its three lines; a tap opens the rest.
  const cut = () => twinNote(page).locator('p').evaluate((p) => p.scrollHeight > p.clientHeight);
  await expect.poll(cut).toBe(isMobile);
  if (isMobile) await twinNote(page).tap();
  await expect.poll(cut).toBe(false);
  // The other position's move again: the same words; another move: none.
  await play(page, 'c1', 'f4');
  await expect(twinNote(page)).toHaveText(`Bf4: right in the other position. ${why} Here: ${now}`);
  await expect.poll(cut).toBe(isMobile);
  await play(page, 'g1', 'f3');
  await expect(twinNote(page)).toHaveText(`Nf3: not our move. Here: ${now}`);
  await play(page, 'e2', 'e4');
  await expect(moves(page)).toHaveText(/3\. e4 Bb4$/);
});

test('Skip goes on with the line at once', async ({ page, isMobile }) => {
  await setUp(page);
  await mixUp(page);
  await page.getByTestId(isMobile ? 'twin-skip-near' : 'twin-skip').click();
  await expect(moves(page)).toHaveText(/3\. e4 Bb4$/);
  await expect(grid(page)).toHaveAttribute('data-phase', 'ask');
  await expect(feedback(page)).not.toContainText('Look-alike');
});

test('a checklist line’s look-alikes, once its lines are learned', async ({ page }) => {
  await setUp(page);
  await go(page, `#/checklist?sid=${SID}&side=white`);
  await selectLine(page.getByTestId('checklist-line'));
  const row = page.getByTestId('checklist-twins');
  await expect(row).toContainText('2 positions');
  await row.getByRole('button', { name: 'Look-alikes' }).click();
  for (const [i, words] of [undefined, /^Now Black’s .*, and Black’s .*\.$/].entries()) {
    await expect(page.locator('.train-counters')).toContainText(`${i + 1} of 2`);
    await expect(grid(page)).toHaveAttribute('data-phase', 'ask');
    if (words) {
      await expect(page.getByTestId('twin-mark')).toHaveText(words);
      await expect(circles(page)).toHaveCount(4);
    } else await expect(page.getByTestId('twin-mark')).toHaveCount(0);
    const e6 = (await moves(page).innerText()).trim().endsWith('e6');
    await play(page, e6 ? 'e2' : 'c1', e6 ? 'e4' : 'f4');
  }
  await expect(page.getByRole('heading', { name: 'Session done' })).toBeVisible();
  await page.getByTestId('back-to-checklist').click();
  await expect(row).toBeVisible();
});
