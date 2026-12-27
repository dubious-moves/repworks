// Why a wrong move is wrong (PLAN.md §5.322), on a desktop viewport and an emulated phone, with the fixture
// repertoire (a Black Sicilian, 1... c5 due on the day). A sentence written for 1... e5: said at once under the
// board, the answer to it played on the board and taken back by itself, what 1... c5 is for once it is played; no
// button moves. 1... d6, which nobody wrote about: ours a move later, and measured by Stockfish on the device.
import { test, expect, type Page } from '@playwright/test';
import { REPO, TOKEN } from '../support/syncWorld.ts';
import { clickSquare } from './board.ts';
import { fakeEngine } from './engine.ts';
import { serveGithub, world } from './github.ts';
import { walkOnce } from './prefs.ts';
import { serveSite, type SiteServer } from './server.ts';

const DAY = new Date('2026-12-01T10:00:00Z');
const E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -';
const LAST = 'rnbqkbnr/pp2pppp/3p4/2p5/3PP3/5N2/PPP2PPP/RNBQKB1R b KQkq -';
const AFTER_D6 = 'rnbqkbnr/ppp1pppp/3p4/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -';
const AFTER_C5 = 'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq -';

let site: SiteServer;
test.beforeAll(async () => {
  site = await serveSite({ engine: fakeEngine(200, { [AFTER_D6]: [[1, 90, 'd2d4 g8f6']], [AFTER_C5]: [[1, 20, 'g1f3 d7d6']] }) });
});
test.afterAll(async () => {
  await site.close();
});

const WHY = {
  version: 1,
  study: 'Rep0Najd',
  chapter: 'Ch1Najdf',
  positions: { [E4]: { ours: 'c7c5', for: 'The c-pawn takes aim at d4.', wrong: { e7e5: { size: 'playable', line: 'Nf3 Nc6', text: '2. Nf3 hits the e5-pawn at once.' } } }, [LAST]: { ours: 'c5d4', for: 'The c-pawn goes for a centre pawn.', wrong: { e7e5: { size: 'weaker', line: 'dxe5', text: 'It gives White the d-file.' } } } },
};

async function setUp(page: Page, more: [string, string][] = []): Promise<void> {
  const { git, github } = world();
  git.commitIfHead(git.head, 'Reasons', new Map([['why/Rep0Najd/Ch1Najdf.json', JSON.stringify(WHY)], ...more]), []);
  await page.clock.install({ time: DAY });
  await serveGithub(page, github);
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  await page.goto(`${site.url}#/train`);
  await expect(page.locator('.train-grid')).toHaveAttribute('data-phase', 'ask');
}
const play = async (page: Page, from: string, to: string, side: 'white' | 'black' = 'black') => {
  await clickSquare(page, from, side);
  await clickSquare(page, to, side);
};
const note = (page: Page) => page.getByTestId('why-note');
const hintAt = async (page: Page) => Math.round((await page.getByRole('button', { name: 'Hint' }).boundingBox())!.y);

test('a wrong move with a sentence: said at once, its answer played and taken back, and what ours is for once it is played', async ({ page }) => {
  await walkOnce(page);
  await setUp(page);
  const was = await hintAt(page);
  await expect(note(page)).toHaveText('');

  await play(page, 'e7', 'e5');
  await expect(note(page)).toHaveText('e5: Playable. 2. Nf3 hits the e5-pawn at once.');
  // White's knight comes out on the board, and goes back.
  const knight = page.locator('.train-board cg-board piece.white.knight');
  await expect.poll(async () => page.locator('.train-board cg-board square.last-move').count()).toBeGreaterThan(0);
  await expect(knight).toHaveCount(2);
  await expect(page.locator('.preview-bar')).toHaveCount(0);
  expect(await hintAt(page)).toBe(was);

  // A click on the board takes the answer back at once; ours is asked again, and then said to be for something.
  await page.locator('.train-board cg-board').click({ position: { x: 5, y: 5 } });
  await play(page, 'c7', 'c5');
  await expect(note(page)).toHaveText('The c-pawn takes aim at d4.');
});

test('a wrong move nobody wrote about: the repertoire’s own words, measured on the device', async ({ page }) => {
  await walkOnce(page);
  await setUp(page);
  await play(page, 'd7', 'd6');
  await expect(note(page)).toHaveText('d6: Weaker. Our move, but too early. White’s best reply is 2. d4.', { timeout: 10_000 });
  await expect(page.locator('.train-grid')).toHaveAttribute('data-phase', 'wrong');
});

test('the last move of a line: what it is for stays under the board when the line is done', async ({ page }) => {
  await walkOnce(page);
  await setUp(page);
  await page.goto(`${site.url}#/play/Rep0Najd/Ch1Najdf?at=e4,c5,Nf3,d6,d4,cxd4&from=5`);
  await expect(page.locator('.train-grid')).toHaveAttribute('data-phase', 'ask');
  await play(page, 'e7', 'e5');
  await expect(note(page)).toHaveText('e5: Weaker. It gives White the d-file.');
  await page.locator('.train-board cg-board').click({ position: { x: 5, y: 5 } });
  await play(page, 'c5', 'd4');
  await expect(page.locator('.train-grid')).toHaveAttribute('data-phase', 'done');
  await expect(note(page)).toHaveText('The c-pawn goes for a centre pawn.');
});

// The board gives castling as the king taking its rook, the file as the king's two squares.
test('a wrong castling is told why, as any wrong move is', async ({ page }) => {
  const at = 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq -';
  const why = { version: 1, study: 'Rep2Cast', chapter: 'Ch1Casts', positions: { [at]: { ours: 'c2c3', for: 'The c-pawn makes ready for d4.', wrong: { e1g1: { size: 'playable', line: 'Nf6', text: 'The king can wait: the centre comes first.' } } } } };
  await walkOnce(page);
  await setUp(page, [
    ['studies/Rep2Cast/study.json', JSON.stringify({ format: 1, id: 'Rep2Cast', name: 'Italian test', kind: 'repertoire', chapters: ['Ch1Casts'] }, null, 2) + '\n'],
    ['studies/Rep2Cast/Ch1Casts.pgn', '[Event "Italian test: Main"]\n[StudyName "Italian test"]\n[ChapterName "Main"]\n[Orientation "white"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 *\n'],
    ['why/Rep2Cast/Ch1Casts.json', JSON.stringify(why)],
  ]);
  await page.goto(`${site.url}#/play/Rep2Cast/Ch1Casts?at=e4,e5,Nf3,Nc6,Bc4,Bc5,c3&from=6`);
  await expect(page.locator('.train-grid')).toHaveAttribute('data-phase', 'ask');
  await play(page, 'e1', 'g1', 'white');
  await expect(note(page)).toHaveText('O-O: Playable. The king can wait: the centre comes first.');
  await expect(page.locator('.train-grid')).toHaveAttribute('data-phase', 'wrong');
});
