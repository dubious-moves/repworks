// Explain (PLAN.md §5.342), on desktop and the emulated phone, with the helper on the PC and Stockfish faked: switched on in
// the engine's settings; a move on the analysis board explained, a sentence that fails its test corrected and one that
// fails again left out, a line played through and the arrows shown; the helper not there, a run given up; and a saved
// mistake's explanation kept as the card's note, synced.
import { test, expect, type Page } from '@playwright/test';
import { Chess, type Position } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import type { FakeGit } from '../support/fakeGit.ts';
import { REPO, TOKEN } from '../support/syncWorld.ts';
import { clickSquare } from './board.ts';
import { fakeEngine } from './engine.ts';
import { serveTablebase } from './explorer.ts';
import { serveGithub, world } from './github.ts';
import { serveSite, type SiteServer } from './server.ts';

/** Blackburne's trap: 4. Nxe5 Qg5. */
const MOVES = 'e4 e5 Nf3 Nc6 Bc4 Nd4'.split(' ');
function after(...sans: string[]): string {
  const pos = Chess.default();
  for (const san of [...MOVES, ...sans]) pos.play(parseSan(pos, san)!);
  return makeFen(pos.toSetup());
}
const key = (fen: string) => fen.split(' ').slice(0, 4).join(' ');
/** The engine's lines, the mover's centipawns (as many as Explain asks for: a search waits for each); any other position: its first legal moves, level. */
const LINES: Record<string, [number, number, string][]> = {
  [key(after())]: [
    [1, 110, 'f3d4 e5d4 e1g1'],
    [2, 60, 'e1g1 d4f3'],
    [3, -60, 'f3e5 d8g5'],
  ],
  [key(after('Nxe5'))]: [
    [1, 60, 'd8g5 c4f7 e8d8'],
    [2, -80, 'd8e7 f2f4'],
  ],
  [key(after('Nxd4'))]: [
    [1, -110, 'e5d4 e1g1'],
    [2, -300, 'd7d5 c4b5'],
  ],
  // The game card's check of the move played against the others.
  [`${key(after())}|f3d4 e1g1 f3e5`]: [
    [1, 110, 'f3d4 e5d4'],
    [2, 60, 'e1g1 d4f3'],
    [3, -60, 'f3e5 d8g5'],
  ],
};
function anyLine(fen: string): [number, number, string][] {
  const pos: Position = Chess.fromSetup(parseFen(fen.split(' ').length < 6 ? `${fen} 0 1` : fen).unwrap()).unwrap();
  const moves = [...pos.allDests()].flatMap(([from, tos]) => [...tos].map((to) => makeUci({ from, to })));
  return moves.slice(0, 3).map((uci, i) => [i + 1, 0, uci]);
}

let site: SiteServer;
test.beforeAll(async () => {
  site = await serveSite({ engine: fakeEngine(50, LINES, true), engineLines: anyLine });
});
test.afterAll(async () => {
  await site.close();
});

const QUEEN = { text: 'After 4. Nxe5 Qg5 the queen hits the unguarded knight on e5 and the g2-pawn.', claims: ['hit W>Qg5 e5 Qg5', 'hit W>Qg5 g2 Qg5', 'loose W>Qg5 e5'], line: 'Nxe5 Qg5' };
const TAKES = { text: '4. Nxd4 takes the knight on d4 before it does anything.', claims: ['on B d4=n'], line: 'Nxd4 exd4' };
const FALSE = { text: 'The knight on d4 is pinned.', claims: ['pin B d4'], line: '' };

interface Helper {
  asked: { system: string; prompt: string; model: string }[];
  /** What it answers, in turn; `wait`: never. */
  answers: ('wait' | object)[];
}
async function serveHelper(page: Page, ...answers: Helper['answers']): Promise<Helper> {
  const h: Helper = { asked: [], answers };
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'content-type': 'application/json' };
  const limits = { windows: { five_hour: { used: 0.15, resets: 2_000_000_000_000 }, seven_day: { used: 0.56, resets: 2_000_000_000_000 } } };
  await page.route('http://localhost:9338/**', async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    if (request.url().endsWith('/info')) return route.fulfill({ status: 200, headers, body: JSON.stringify({ helper: 1, ok: true, version: '2.1.358', plan: 'pro' }) });
    h.asked.push(request.postDataJSON() as Helper['asked'][number]);
    const answer = h.answers[h.asked.length - 1];
    if (answer === 'wait') return;
    await route.fulfill({ status: 200, headers, body: JSON.stringify({ ok: true, answer, model: 'claude-sonnet', tokens: { in: 1, out: 1 }, ms: 1, limits }) });
  });
  return h;
}
const answer = (...sentences: object[]) => ({ look: [], sentences, draw: ['Rd8g5'] });

async function setUp(page: Page, on = true): Promise<FakeGit> {
  await serveTablebase(page);
  const w = world();
  await serveGithub(page, w.github);
  if (on) await page.addInitScript(() => localStorage.setItem('repworks-explain', JSON.stringify({ on: true })));
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  return w.git;
}

async function trap(page: Page): Promise<void> {
  await page.goto(`${site.url}#/analysis`);
  await page.getByLabel('FEN').fill(after());
  await page.getByRole('button', { name: 'Set up' }).click();
  await expect(page.getByLabel('FEN')).toHaveAttribute('placeholder', after());
  await clickSquare(page, 'f3', 'white');
  await clickSquare(page, 'e5', 'white');
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', 'Nxe5');
}

test('switched on in the engine’s settings, a move on the analysis board explained: tested, corrected, its line and arrows on the board', async ({ page }) => {
  await setUp(page, false);
  const helper = await serveHelper(page, answer(QUEEN, FALSE), answer(QUEEN, TAKES, FALSE));
  await trap(page);
  const explain = page.getByTestId('explain');
  await expect(explain).toHaveCount(0);

  // The settings: the switch is taken at once, the helper tested.
  await page.getByRole('button', { name: 'Engine settings' }).click();
  const choice = page.getByTestId('explain-choice');
  await choice.getByRole('checkbox').check();
  await choice.getByRole('button', { name: 'Test' }).click();
  await expect(choice.getByRole('status')).toHaveText('Claude Code 2.1.358 answers, signed in with the pro plan.');
  await page.getByRole('button', { name: 'Cancel' }).click();

  await explain.getByRole('button', { name: 'Explain 4. Nxe5' }).click();
  await expect(explain).toHaveAttribute('data-state', 'done');
  await expect(explain.locator('.explain-title')).toHaveText('4. Nxe5, and why 4. Nxd4 is better');
  await expect(explain.locator('.explain-text')).toHaveText([`${QUEEN.text} (4. Nxe5 Qg5)`, `${TAKES.text} (4. Nxd4 exd4)`]);
  await expect(explain.locator('.explain-refused summary')).toHaveText('1 sentence left out: not proven');
  await expect(explain.locator('.explain-foot')).toContainText('By Claude (Sonnet), just now.');
  await expect(explain.locator('.explain-foot')).toContainText('five-hour limit 15% used, weekly limit 56% used');
  // What Claude was told: the facts, then what the test found.
  expect(helper.asked).toHaveLength(2);
  expect(helper.asked[0]!.model).toBe('sonnet');
  expect(helper.asked[0]!.prompt).toContain('He played 4. Nxe5. Explain why it is weaker than 4. Nxd4.');
  expect(helper.asked[1]!.prompt).toContain('sentence 2: false claim "pin B d4": no pin');

  // Its line on the board, and no move of it written anywhere.
  await explain.getByRole('button', { name: 'Qg5' }).click();
  await expect(page.locator('.preview-bar')).toContainText('Explained: Nxe5 Qg5');
  await page.keyboard.press('Escape');
  await expect(page.locator('.preview-bar')).toHaveCount(0);
  // The arrows, on the position before the move.
  const arrows = page.locator('.cv-board cg-container svg.cg-shapes line');
  await expect(arrows).toHaveCount(0);
  await explain.getByRole('button', { name: 'Arrows' }).click();
  await expect(arrows).toHaveCount(1);
  await expect(page.locator('.move.current')).toHaveAttribute('data-path', '');
  await explain.getByRole('button', { name: 'Hide the arrows' }).click();
  await expect(arrows).toHaveCount(0);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await explain.getByRole('button', { name: 'Close' }).click();
  await expect(explain).toHaveAttribute('data-state', 'none');
});

test('the best move explained; a run given up; the helper not there said in words; an explanation asked again is at hand', async ({ page }) => {
  await setUp(page);
  const helper = await serveHelper(page, 'wait', answer(TAKES));
  await trap(page);
  const explain = page.getByTestId('explain');
  await page.keyboard.press('ArrowLeft');
  const best = explain.getByRole('button', { name: 'Explain the best move here' });
  await best.click();
  await expect(explain.getByRole('status')).toHaveText('Claude is thinking…');
  await expect(best).toBeDisabled();
  await explain.getByRole('button', { name: 'Cancel' }).click();
  await expect(explain).toHaveAttribute('data-state', 'none');
  await best.click();
  await expect(explain.locator('.explain-title')).toHaveText('4. Nxd4');
  await expect(explain.locator('.explain-text')).toHaveText([`${TAKES.text} (4. Nxd4 exd4)`]);
  expect(helper.asked).toHaveLength(2);

  await page.unroute('http://localhost:9338/**');
  await page.route('http://localhost:9338/**', (route) => route.abort('connectionrefused'));
  await page.keyboard.press('ArrowRight');
  await explain.getByRole('button', { name: 'Explain 4. Nxe5' }).click();
  await expect(explain.getByRole('alert')).toContainText('The helper doesn’t answer at http://localhost:9338. Start it on this PC');
  // The one kept needs no helper.
  await page.keyboard.press('ArrowLeft');
  await best.click();
  await expect(explain.locator('.explain-title')).toHaveText('4. Nxd4');
});

const players = { white: { user: { name: 'Me', id: 'me' }, rating: 1800 }, black: { user: { name: 'Rival', id: 'rival' }, rating: 1850 } };
const GAMES = {
  version: 2,
  usernames: ['me'],
  games: [{ id: 'GameOne1', rated: true, speed: 'blitz', createdAt: 1_790_000_000_000, status: 'resign', winner: 'black', players, moves: [...MOVES, 'Nxe5', 'Qg5'].join(' '), analysis: [20, 30, 20, 30, 25, 40, -600, -650].map((e) => ({ eval: e })) }],
};

test('a game’s mistake explained once its card is answered, and kept as the card’s note, synced', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('repworks-games', JSON.stringify({ gist: '0123456789abcdef0123' })));
  await serveTablebase(page);
  const w = world();
  await serveGithub(page, w.github);
  // After the data repo's fake: Playwright tries the newest route first.
  await page.route('https://api.github.com/gists/**', (route) => route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json', etag: '"g1"' }, body: JSON.stringify({ updated_at: '2026-10-07T00:00:00Z', files: { 'mistakelab_games.json': { size: 9, truncated: false, content: JSON.stringify(GAMES) } } }) }));
  await page.addInitScript(() => localStorage.setItem('repworks-explain', JSON.stringify({ on: true })));
  const helper = await serveHelper(page, answer(QUEEN));
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  await page.getByRole('link', { name: 'Games', exact: true }).click();
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByTestId('games-count')).toHaveText('1 of 1');
  await page.getByRole('link', { name: 'Review' }).click();
  await expect(page.locator('.game-card')).toHaveAttribute('data-card', 'm|GameOne1_7');
  // Not before it is answered.
  await expect(page.getByTestId('explain')).toHaveCount(0);
  await clickSquare(page, 'f3', 'white');
  await clickSquare(page, 'd4', 'white');
  await expect(page.getByTestId('game-feedback')).toHaveText(/Best move/);
  const explain = page.getByTestId('explain');
  await expect(explain.getByRole('button')).toHaveText(['Explain 4. Nxe5', 'Why 4. Nxd4']);
  await explain.getByRole('button', { name: 'Explain 4. Nxe5' }).click();
  await expect(explain.locator('.explain-text')).toHaveText([`${QUEEN.text} (4. Nxe5 Qg5)`]);
  expect(helper.asked[0]!.prompt).toContain('He plays White, and it is his move in B: call him "you". He played 4. Nxe5.');
  await explain.getByRole('button', { name: 'Arrows' }).click();
  await expect(page.locator('.train-board cg-container svg.cg-shapes line')).toHaveCount(1);

  await explain.getByRole('button', { name: 'Keep as a note' }).click();
  await expect(page.getByTestId('card-note')).toHaveText(`${QUEEN.text} (4. Nxe5 Qg5)`);
  await expect(explain.getByRole('button', { name: 'Kept as the note' })).toBeDisabled();
  await page.locator('.chip').click();
  const notes = () => [...w.git.textsOf()].filter(([p]) => p.startsWith('progress/')).map(([, t]) => t).join('').match(/"k":"note".*/g) ?? [];
  await expect.poll(notes, { timeout: 15_000 }).toEqual([`"k":"note","card":"m|GameOne1_7","text":"${QUEEN.text} (4. Nxe5 Qg5) [%cal Rd8g5]"}`]);
});
