// The final test (PLAN.md §5.321), on a desktop viewport and an emulated phone: a White study whose 1... d5 lines
// are learned and whose 1... c5 has a move that isn't, and a checklist line for each. The first line's Test is open,
// the second's waits for its lines; each says how much of what is met there is known, and so do the list's head and
// the study page. Ten games from move 1: a misclick taken back, one move missed (ours shown, the game going on with
// it), the rest right: 9 of 10, the move missed with its line, its day and score on the checklist line, and "Learn
// it", a session of that move alone. A test left half-way goes on where it was.
import { test, expect, type Page } from '@playwright/test';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import type { NormalMove } from 'chessops/types';
import { lineToUci, planPicks, readPickStudy } from '../../scripts/checklist-pick-lib.ts';
import { positionKeyOf } from '../../src/core/chess/positionKey.ts';
import { standardUci } from '../../src/core/chess/uci.ts';
import { formatEvent, type KnownEvent } from '../../src/core/progress/events.ts';
import { repertoireCard } from '../../src/core/progress/cards.ts';
import { writeReplyFile } from '../../src/core/repertoire/replyFile.ts';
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

const SID = 'Rep1Test';
const CID = 'Ch1Final';
/** Every line learned: six through 1... d5 2. d4, six past other first moves. */
const LEARNED = [
  'Nc3 d5 d4 Nf6 Bf4', 'Nc3 d5 d4 e6 Bf4', 'Nc3 d5 d4 c6 Bf4', 'Nc3 d5 d4 Bf5 f3', 'Nc3 d5 d4 c5 e4', 'Nc3 d5 d4 g6 h4',
  'Nc3 e5 Nf3 Nc6 d4', 'Nc3 e5 Nf3 d6 d4', 'Nc3 g6 h4', 'Nc3 b6 e4', 'Nc3 a6 e4', 'Nc3 f5 e4',
];
/** 1... c5: its second move is new. */
const NEW = 'Nc3 c5 e4 Nc6 f4';

const walk = (sans: string) => {
  const pos = Chess.default();
  return sans.split(' ').map((san) => {
    const move = parseSan(pos, san) as NormalMove;
    const at = { key: positionKeyOf(pos), white: pos.turn === 'white', uci: standardUci(pos, move), n: pos.fullmoves, san };
    pos.play(move);
    return at;
  });
};
const pgn = (sans: string) => walk(sans).map((m) => (m.white ? `${m.n}. ${m.san}` : m.san)).join(' ');
/** Our move by the moves before it. */
const OURS = new Map([...LEARNED, NEW].flatMap((line) => walk(line).flatMap((m, i) => (m.white ? [[line.split(' ').slice(0, i).join(' '), m] as const] : []))));
/** A study's lines as one PGN tree: each line's moves from where it leaves the ones before it as a variation. */
function tree(lines: readonly string[][], ply = 0): string {
  const [first, ...others] = [...new Set(lines.filter((l) => l.length > ply).map((l) => l[ply]!))];
  if (!first) return '';
  const num = (san: string, always: boolean) => (ply % 2 === 0 ? `${ply / 2 + 1}. ${san}` : always ? `${(ply - 1) / 2 + 1}... ${san}` : san);
  const below = (san: string) => tree(lines.filter((l) => l[ply] === san), ply + 1);
  return `${num(first, true)} ${others.map((san) => `(${num(san, true)} ${below(san)})`).join(' ')} ${below(first)}`;
}

async function setUp(page: Page) {
  const { git, github } = world();
  const text = tree([...LEARNED, NEW].map((l) => l.split(' ')));
  const files = new Map([
    [`studies/${SID}/study.json`, JSON.stringify({ format: 1, id: SID, name: '1. Nc3 test', kind: 'repertoire', chapters: [CID] }, null, 2) + '\n'],
    [`studies/${SID}/${CID}.pgn`, `[Event "1. Nc3: Main"]\n[StudyName "1. Nc3 test"]\n[ChapterName "Main"]\n[Orientation "white"]\n\n${text} *\n`],
    [`replies/${SID}.json`, writeReplyFile({ study: SID, made: '2026-12-20T09:00:00Z', ratings: [1600, 1800], speeds: ['blitz'], positions: new Map([[walk('Nc3 d5')[1]!.key, new Map([['d5', 0.5], ['c5', 0.25], ['e5', 0.1], ['g6', 0.05]])]]) })],
  ]);
  const all = new Map([...git.textsOf(), ...files]);
  const plan = planPicks(all, readPickStudy(all, SID), 'white', 'Desktop1', ['1. Nc3 d5 2. d4', '1. Nc3 c5 2. e4'].map(lineToUci), '2026-12-19T09:00:00.000Z');
  if (!plan.file || plan.refused.length) throw new Error('a pick was refused');
  let n = Math.max(0, ...[...plan.file[1].matchAll(/"n":(\d+)/g)].map((m) => Number(m[1]))) + 1;
  const cards = new Set(LEARNED.flatMap((l) => walk(l).filter((m) => m.white).map((m) => repertoireCard(m.key, m.uci))));
  const taught = [...cards].map((card) => formatEvent({ v: 1, n: n++, t: '2026-12-19T10:00:00.000Z', k: 'taught', card } as KnownEvent));
  files.set(plan.file[0], `${plan.file[1]}${taught.join('\n')}\n`);
  git.commitIfHead(git.head, 'a study, its replies, a checklist and what is learned', files, []);
  await page.addInitScript(() => localStorage.setItem('repworks.paceSettings', JSON.stringify({ pace: 'custom', customMs: 100, lookMs: 100 })));
  await serveGithub(page, github);
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
}

const go = (page: Page, hash: string) => page.evaluate((h) => (location.hash = h), hash);
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
const grid = (page: Page) => page.locator('.final-test .train-grid');
/** The moves on the board, as "Nc3 d5 d4". */
const played = async (page: Page) => (await page.getByTestId('final-test-moves').innerText()).replace(/\d+\.\s*/g, '').trim();
const asked = async (page: Page, g: number) => {
  await expect(grid(page)).toHaveAttribute('data-game', String(g));
  await expect(grid(page)).toHaveAttribute('data-phase', 'ask');
  return OURS.get(await played(page))!;
};
async function play(page: Page, uci: string) {
  await clickSquare(page, uci.slice(0, 2), 'white');
  await clickSquare(page, uci.slice(2, 4), 'white');
}
/** Plays game `g` to its end, every move right. */
async function rightThrough(page: Page, g: number) {
  for (;;) {
    const phase = () => page.evaluate(() => {
      const at = document.querySelector<HTMLElement>('.final-test .train-grid');
      return at ? `${at.dataset.game} ${at.dataset.phase}` : 'done';
    });
    await expect.poll(phase).toMatch(new RegExp(`^${g} ask$|^${g + 1} |^done$`));
    if ((await phase()) !== `${g} ask`) return;
    const before = await played(page);
    await play(page, OURS.get(before)!.uci);
    await expect.poll(async () => (await phase()) !== `${g} ask` || (await played(page)) !== before).toBe(true);
  }
}

test('ten games from move 1: the checklist’s Test, a misclick, a miss, the score on the line, and the move missed learned', async ({ page }) => {
  test.slow();
  await setUp(page);
  await go(page, `#/checklist?sid=${SID}&side=white`);
  const lines = page.getByTestId('checklist-line');
  await expect(lines).toHaveCount(2);
  const [d5, c5] = [lines.nth(0), lines.nth(1)];
  await expect(d5.getByTestId('checklist-test')).toBeEnabled();
  await selectLine(d5);
  await expect(d5.getByTestId('checklist-known')).toHaveText('You know 100% of what you meet here');
  await expect(c5.getByTestId('checklist-test')).toBeDisabled();
  await selectLine(c5);
  await expect(c5.getByTestId('checklist-known')).toHaveText('You know 0% of what you meet here');
  await expect(page.getByTestId('study-known')).toHaveText(/^You know \d\d% of what you meet in all of 1\. Nc3 test\.$/);
  await expect(page.getByTestId('checklist-tested')).toHaveCount(0);
  await noSideScroll(page);

  await d5.getByTestId('checklist-test').click();
  await expect(page).toHaveURL(/#\/checklist\/Rep1Test\/test\?side=white&line=b1c3,d7d5,d2d4$/);
  await expect(page.getByTestId('final-test-count')).toHaveText(/^Game 1 of 10/);
  await expect(page.locator('.study-title')).toHaveText('Final test');
  await noSideScroll(page);

  // A slip of the hand, taken back.
  await asked(page, 1);
  await play(page, 'a2a3');
  await expect(page.getByTestId('final-test-note')).toHaveText('Not a3: our move is Nc3');
  await page.getByRole('button', { name: 'Misclick' }).click();
  await asked(page, 1);
  expect(await played(page)).toBe('');

  // The first move right, the second missed: ours is shown, then played, and the game goes on.
  await play(page, 'b1c3');
  await expect.poll(() => played(page)).toMatch(/^Nc3 \w+$/);
  const at = await played(page);
  const ours = await asked(page, 1);
  await play(page, 'a2a3');
  await expect(page.getByTestId('final-test-note')).toHaveText(`Not a3: our move is ${ours.san}`);
  await expect(grid(page)).toHaveAttribute('data-phase', 'missed');
  await rightThrough(page, 1);

  // Left half-way, on another page, and back: the same test, at the same game.
  await asked(page, 2);
  await go(page, `#/checklist?sid=${SID}&side=white`);
  await d5.getByTestId('checklist-test').click();
  for (let g = 2; g <= 10; g++) await rightThrough(page, g);

  await expect(page.getByTestId('final-test-score')).toHaveText('9 of 10 without a miss');
  const done = page.getByTestId('final-test-done');
  await expect(done).toContainText('Passed.');
  const miss = done.getByTestId('final-test-miss');
  await expect(miss).toHaveCount(1);
  await expect(miss).toContainText(pgn(`${at} ${ours.san}`));
  await expect(miss).toContainText('You played a3');
  await noSideScroll(page);

  // Learn it: a session of that move alone, back to the checklist after.
  await done.getByTestId('final-test-learn').click();
  await expect(page).toHaveURL(/#\/checklist\/Rep1Test\/missed\?side=white&line=b1c3,d7d5,d2d4$/);
  await expect(page.locator('.train-grid')).toHaveAttribute('data-phase', 'ask');
  await expect(page.locator('main')).toContainText(pgn(at));

  // The day and the score on the line, kept over a reload.
  await go(page, `#/checklist?sid=${SID}&side=white`);
  await expect(d5.getByTestId('checklist-tested')).toHaveText(/^Final test passed \d{4}-\d\d-\d\d: 9 of 10 without a miss$/);
  await expect(d5.getByTestId('checklist-test')).toHaveText('✓ Test');
  await page.reload();
  await expect(d5.getByTestId('checklist-tested')).toBeVisible();

  // Everything learned: a test of its own.
  await page.getByTestId('checklist-test-all').click();
  await expect(page).toHaveURL(/#\/checklist\/Rep1Test\/test\?side=white$/);
  await expect(page.getByTestId('final-test-count')).toHaveText(/^Game 1 of 10/);
});

test('the study page says how much of the open chapter and of the study is known', async ({ page }) => {
  await setUp(page);
  await go(page, `#/study/${SID}/${CID}`);
  await expect(page.getByTestId('known')).toHaveText(/^You know (\d\d)% of what you meet in this chapter · \1% of the whole study$/);
  await noSideScroll(page);
});
