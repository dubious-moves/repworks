// Puzzles from the games that played the repertoire's lines (PLAN.md §5.47, §5.48), on a desktop
// viewport and an emulated phone: a White repertoire chapter 26 plies deep, a fake dataset (its
// meta.json, an index that lists three real puzzles at every position of the chapter, and the
// real bodies cut from the published set), the size said before a collect, the collect, puzzles
// dealt in a storm with the disguise, one solved through the opponent's replies and one missed,
// the review, the answers synced as `z|` events, and puzzles in a focused storm (§5.125).
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { Chess } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { makeUci } from 'chessops/util';
import { parseSan } from 'chessops/san';
import { positionKey } from '../../src/core/chess/positionKey.ts';
import type { FakeGit } from '../support/fakeGit.ts';
import { REPO, TOKEN } from '../support/syncWorld.ts';
import { clickSquare } from './board.ts';
import { fakeExplorer, lichessLogin, serveExplorer } from './explorer.ts';
import { serveGithub, world } from './github.ts';
import { serveSite, type SiteServer } from './server.ts';

let site: SiteServer;
test.beforeAll(async () => {
  site = await serveSite();
});
test.afterAll(async () => {
  await site.close();
});

const FIX = new URL('../fixtures/puzzles/', import.meta.url);
const BODIES = readFileSync(new URL('puzzles-0a1.ndjson', FIX), 'utf8');
const META = readFileSync(new URL('meta.json', FIX), 'utf8');
/** The White-to-move puzzles of the fixture, their solutions in UCI. */
const SOLUTIONS: Record<string, string[]> = {
  '0bwf2': ['h4e7', 'b4e7', 'f3g4', 'c3b2', 'c1b2'],
  '16JA8': ['h3h8'],
  '1ERqy': ['e2e4', 'e7g5', 'e5d5'],
};
const LINE = '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3 Nbd7 7. Rc1 c6 8. Bd3 dxc4 9. Bxc4 Nd5 10. Bxe7 Qxe7 11. O-O Nxc3 12. Rxc3 e5 13. Qc2 exd4';

/** Every position of the line, keyed: the fake index lists the puzzles at each. */
function lineKeys(): string[] {
  const pos = Chess.default();
  const keys = [positionKey(makeFen(pos.toSetup()))];
  for (const san of LINE.replace(/\d+\./g, '').split(/\s+/).filter(Boolean)) {
    pos.play(parseSan(pos, san)!);
    keys.push(positionKey(makeFen(pos.toSetup())));
  }
  return keys;
}

interface World {
  git: FakeGit;
  requests: { url: string; auth: string | undefined; method: string }[];
}

async function setUp(page: Page): Promise<World> {
  const { git, github } = world();
  git.commitIfHead(
    git.head,
    'a deep chapter',
    new Map([
      ['studies/Rep1Qgdx/study.json', JSON.stringify({ format: 1, id: 'Rep1Qgdx', name: 'QGD', kind: 'repertoire', chapters: ['Ch1Ortho'] }, null, 2) + '\n'],
      ['studies/Rep1Qgdx/Ch1Ortho.pgn', `[Event "QGD: Orthodox"]\n[StudyName "QGD"]\n[ChapterName "Orthodox"]\n[Orientation "white"]\n\n${LINE} *\n`],
    ]),
    [],
  );
  await lichessLogin(page);
  await page.addInitScript(() => localStorage.getItem('repworks-storm') ?? localStorage.setItem('repworks-storm', JSON.stringify({ deepen: false })));
  await serveGithub(page, github);
  await serveExplorer(page, fakeExplorer());
  const requests: World['requests'] = [];
  const index = JSON.stringify(Object.fromEntries(lineKeys().map((k) => [k, Object.keys(SOLUTIONS).map((id) => [id, 1600, 'w', 14, 30, [23]])])));
  await page.route('https://skaeglund.github.io/puzzle-explorer-data/**', async (route) => {
    const r = route.request();
    const url = new URL(r.url());
    requests.push({ url: url.pathname, auth: r.headers()['authorization'], method: r.method() });
    const body = url.pathname.endsWith('meta.json') ? META : url.pathname.includes('/index/') ? index : BODIES;
    await route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'text/plain' }, body });
  });
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  return { git, requests };
}

async function play(page: Page, ucis: string[]) {
  const side = (await page.locator('.storm-card').getAttribute('data-side')) as 'white' | 'black';
  for (const [i, uci] of ucis.entries()) {
    // Each move after the opponent's reply: the puzzle's plies played so far are 2 per move.
    await expect(page.locator('.storm-card')).toHaveAttribute('data-step', String(2 * i));
    await expect(page.locator('.storm-card')).toHaveAttribute('data-phase', 'solving');
    await clickSquare(page, uci.slice(0, 2), side);
    await clickSquare(page, uci.slice(2, 4), side);
  }
}
const userMoves = (ucis: string[]) => ucis.filter((_, i) => i % 2 === 0);

/** A legal first move that isn't the solution's and doesn't mate. */
function wrongMove(id: string): string {
  const body = BODIES.split('\n').filter(Boolean).map((l) => JSON.parse(l) as { id: string; fen: string }).find((b) => b.id === id)!;
  const pos = Chess.fromSetup(parseFen(body.fen).unwrap()).unwrap();
  for (const [from, dests] of pos.allDests()) {
    for (const to of dests) {
      if (pos.board.get(from)?.role === 'king') continue;
      const uci = makeUci({ from, to });
      const after = pos.clone();
      after.play({ from, to });
      if (uci !== SOLUTIONS[id]![0] && !after.isCheckmate() && !(pos.board.get(from)?.role === 'pawn' && (to >> 3 === 7 || to >> 3 === 0))) return uci;
    }
  }
  throw new Error('no wrong move');
}

test('puzzles: the size asked first, collected, dealt with the disguise, solved and missed, synced', async ({ page }) => {
  const w = await setUp(page);
  await page.goto(`${site.url}#/storm/Rep1Qgdx`);
  const card = page.getByRole('region', { name: 'Puzzles' });
  await expect(card.getByTestId('puzzle-count')).toContainText('0 ready · 0 found · 0 of');
  // Nothing is asked of the dataset before Collect.
  expect(w.requests).toHaveLength(0);
  await card.getByRole('button', { name: 'Collect puzzles…' }).click();
  await expect(card).toContainText('Best on Wi-Fi');
  expect(w.requests).toHaveLength(0);
  await card.getByRole('button', { name: /^Collect: about \d+ MB$/ }).click();
  await expect(card.getByTestId('puzzle-count')).toContainText('3 ready · 3 found');
  await expect(card).toContainText('3 puzzles found');
  await expect(card.getByRole('button', { name: 'Collected' })).toBeDisabled();
  expect(w.requests.every((r) => r.method === 'GET' && r.auth === undefined)).toBe(true);
  expect(w.requests.filter((r) => r.url.includes('/index/')).length).toBeGreaterThan(0);

  // Puzzles only: the share at 100%.
  await card.getByLabel('Share of cards').selectOption('100');
  await page.getByRole('button', { name: 'Start storm' }).click();
  await expect(page.locator('.storm-card')).toBeVisible();
  // The disguise: no rating, no depth, the same words as a position's.
  await expect(page.getByTestId('storm-verdict')).toContainText('Find a good move');
  await expect(page.locator('.storm-card .train-line')).not.toContainText('past the line');
  await expect(page.locator('.storm-card')).not.toContainText('rated');

  // The first: solved through the opponent's replies.
  const first = (await page.locator('.storm-card').getAttribute('data-card'))!.slice(2);
  await play(page, userMoves(SOLUTIONS[first]!));
  await expect(page.getByTestId('storm-verdict')).toContainText('Solved');
  await expect(page.getByTestId('puzzle-facts')).toContainText('rated');
  await expect(page.getByTestId('storm-points')).toHaveText('2');

  // The second: a wrong first move.
  await expect.poll(async () => (await page.locator('.storm-card').getAttribute('data-card'))!.slice(2)).not.toBe(first);
  const second = (await page.locator('.storm-card').getAttribute('data-card'))!.slice(2);
  await play(page, [wrongMove(second)]);
  await expect(page.getByTestId('storm-verdict')).toContainText('Not the solution');
  await expect(page.getByTestId('storm-points')).toHaveText('0');

  await page.getByRole('button', { name: /^End/ }).click();
  const rows = page.locator('.storm-row');
  await expect(rows.nth(0)).toContainText('Solved');
  await expect(rows.nth(1)).toContainText('Not the solution');
  await page.locator('.chip').click();
  await expect
    .poll(() => {
      const texts = [...w.git.textsOf()].filter(([p]) => p.startsWith('progress/')).map(([, t]) => t).join('');
      return [texts.includes(`"card":"z|${first}","b":"great"`), texts.includes(`"card":"z|${second}","b":"blunder"`)];
    }, { timeout: 15_000 })
    .toEqual([true, true]);

  // A focus deals no puzzles unless asked (§5.125). No position of this chapter is gathered, so its
  // chips can't be pressed: the focus is chosen in the kept settings.
  await page.evaluate(() => localStorage.setItem('repworks-storm', JSON.stringify({ deepen: false, focus: ['quiet'] })));
  await page.reload();
  const focus = page.getByTestId('storm-focus');
  await expect(page.getByRole('button', { name: 'Quiet storm' })).toBeDisabled();
  await focus.getByTestId('storm-focus-puzzles').check();
  await expect(focus).toContainText('Puzzles too, at 100% of cards');
  await page.getByRole('button', { name: 'Quiet storm' }).click();
  await expect(page.locator('.study-title')).toContainText('Quiet storm');
  await expect(page.locator('.storm-card')).toHaveAttribute('data-card', /^z\|/);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(wide).toBeLessThanOrEqual(0);

  // One colour (§5.195): the puzzles are solved as White, so Black alone has nothing to deal.
  await page.evaluate(() => localStorage.setItem('repworks-storm', JSON.stringify({ deepen: false })));
  await page.reload();
  const side = page.getByTestId('storm-side');
  await expect(side.locator('[data-side="white"]')).toHaveText(/^White[1-9]/);
  await expect(side.locator('[data-side="black"]')).toHaveText('Black0');
  await side.locator('[data-side="black"]').click();
  await expect(page.getByRole('button', { name: 'Start storm' })).toBeDisabled();
  await expect(page.getByTestId('storm-empty')).toHaveText(/^Nothing ready as Black/);
  await side.locator('[data-side="white"]').click();
  await page.getByRole('button', { name: 'Start storm' }).click();
  await expect(page.locator('.storm-card')).toHaveAttribute('data-side', 'white');
});

/** The UCI moves of the chapter's first `plies` plies: a checklist line ending there. */
function lineUcis(plies: number): string[] {
  const pos = Chess.default();
  const out: string[] = [];
  for (const san of LINE.replace(/\d+\./g, '').split(/\s+/).filter(Boolean).slice(0, plies)) {
    const m = parseSan(pos, san)!;
    out.push(makeUci(m));
    pos.play(m);
  }
  return out;
}

test('a checklist line’s storm (§5.274): its puzzles collected on its page from past the line only, dealt at the share set, their answers in its progress', async ({ page }) => {
  const w = await setUp(page);
  // The whole chapter's puzzle places, to compare with the line's.
  await page.goto(`${site.url}#/storm/Rep1Qgdx`);
  const chapterCount = (await page.getByRole('region', { name: 'Puzzles' }).getByTestId('puzzle-count').textContent()) ?? '';
  const chapterPlaces = Number(/of (\d+) positions/.exec(chapterCount)![1]);

  // A checklist line ending at ply 20 (10. Bxe7 Qxe7 11. O-O Nxc3 and so on, to 10...): the storm's page for it has the puzzles card.
  const line = lineUcis(20).join(',');
  await page.goto(`${site.url}#/checklist/Rep1Qgdx/storm?side=white&line=${line}`);
  await expect(page.getByTestId('storm-branch')).toContainText('A checklist line’s storm');
  const card = page.getByRole('region', { name: 'Puzzles' });
  const count = card.getByTestId('puzzle-count');
  await expect(count).toContainText('0 ready · 0 found · 0 of');
  // Only the positions at or past the line's end are the line's places: fewer than the chapter's.
  // (the count shown first may still be the chapter's, until the line's is read)
  const places = () => count.textContent().then((t) => Number(/of (\d+) positions/.exec(t ?? '')?.[1] ?? NaN));
  await expect.poll(places).toBeLessThan(chapterPlaces);
  expect(await places()).toBeGreaterThan(0);
  expect(w.requests).toHaveLength(0);
  await card.getByRole('button', { name: 'Collect puzzles…' }).click();
  await card.getByRole('button', { name: /^Collect: about \d+ MB$/ }).click();
  await expect(count).toContainText('3 ready · 3 found');
  // The progress card of the line: no puzzle answered yet, three ready.
  await expect(page.getByTestId('storm-line-puzzles-empty')).toContainText('3 puzzles ready');

  // Puzzles only (the share is the device's, as on the storm's page): a session of the line, one solved.
  await card.getByLabel('Share of cards').selectOption('100');
  await page.getByRole('button', { name: 'Start storm' }).click();
  await expect(page.locator('.storm-card')).toHaveAttribute('data-card', /^z\|/);
  const first = (await page.locator('.storm-card').getAttribute('data-card'))!.slice(2);
  await play(page, userMoves(SOLUTIONS[first]!));
  await expect(page.getByTestId('storm-verdict')).toContainText('Solved');
  await page.getByRole('button', { name: /^End/ }).click();
  await expect(page.getByTestId('storm-summary')).toContainText('answered');

  // The line's progress counts the puzzle: solved, 1 answer, 2 still ready (this one is done for now).
  await page.reload();
  const prog = page.getByTestId('storm-line-record');
  await expect(prog.getByTestId('storm-line-puzzles-accuracy')).toContainText('100% solved · 1 answer');
  await expect(prog.getByTestId('storm-line-puzzles-count')).toContainText('1 of 3 puzzles kept answered');
  await expect(prog.getByTestId('storm-line-puzzles-count')).toContainText('2 ready');
  // The chapter's own record is unchanged by being the line's too: its puzzles are answered there as well.
  await page.goto(`${site.url}#/storm/Rep1Qgdx`);
  await expect(page.getByRole('region', { name: 'Puzzles' }).getByTestId('puzzle-count')).toContainText('2 ready');
});
