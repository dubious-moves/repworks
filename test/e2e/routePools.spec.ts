// Route pools (PLAN.md §5.260), on a desktop viewport and an emulated phone: a White study with the
// Queen's Gambit Declined drilled and two short ways into it after 3... d5 and 3... e6 (one own move
// each, 3. Nc3), both reviewed long ago. They are one card: the study's queue walks route 1, the
// pool's one review is pushed; weeks later the next review walks route 2. The line list says which
// lines are routes, and how many unique ends the chapter and the study have (§5.264). The moves the routes share with other lines are suspended, so only the pool is
// ever due. The QGD's own way into the meeting is the pool's first way (§5.262, route 1 of 3), its moves
// suspended here, so the routes are walked.
import { test, expect, type Page } from '@playwright/test';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import type { NormalMove } from 'chessops/types';
import { positionKeyOf } from '../../src/core/chess/positionKey.ts';
import { standardUci } from '../../src/core/chess/uci.ts';
import { poolCard, repertoireCard } from '../../src/core/progress/cards.ts';
import { FakeGit } from '../support/fakeGit.ts';
import { FakeGithub } from '../support/fakeGithub.ts';
import { fixtureFiles, REPO, TOKEN } from '../support/syncWorld.ts';
import { clickSquare } from './board.ts';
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

const SID = 'Pool0Qgd';
function position(sans: string) {
  const pos = Chess.default();
  for (const san of sans.split(' ').filter(Boolean)) pos.play(parseSan(pos, san)!);
  return pos;
}
function card(sans: string): string {
  const moves = sans.split(' ');
  const pos = position(moves.slice(0, -1).join(' '));
  return repertoireCard(positionKeyOf(pos), standardUci(pos, parseSan(pos, moves.at(-1)!) as NormalMove));
}
const POOL = poolCard('white', positionKeyOf(position('d4 d5 c4 e6 Nc3 Nf6')));
const ROUTES = [card('d4 Nf6 c4 e6 Nc3'), card('d4 Nf6 c4 d5 Nc3')];
const SHARED = ['d4', 'd4 d5 c4', 'd4 d5 c4 e6 Nc3', 'd4 d5 c4 e6 Nc3 Nf6 Bg5', 'd4 Nf6 c4'].map(card);

const pgn = (name: string, moves: string) => `[Event "Pools: ${name}"]\n[Result "*"]\n[StudyName "Pools"]\n[ChapterName "${name}"]\n[Orientation "white"]\n\n${moves} *\n`;

function files(): Map<string, string> {
  const out = fixtureFiles();
  out.set(`studies/${SID}/study.json`, `${JSON.stringify({ format: 1, id: SID, name: 'Pools', kind: 'repertoire', chapters: ['ChQgd001', 'ChInd001'], source: { kind: 'file', name: 'made-up.pgn', imported: '2026-11-01T12:00:00.000Z' } }, null, 2)}\n`);
  out.set(`studies/${SID}/ChQgd001.pgn`, pgn('QGD', '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5'));
  out.set(`studies/${SID}/ChInd001.pgn`, pgn('Indian', '1. d4 Nf6 2. c4 e6 (2... d5 3. Nc3 e6) 3. Nc3 d5'));
  // Numbered on from the fixture device's own events: a (device, n) seen twice keeps the first.
  let n = 1000;
  const line = (o: Record<string, unknown>) => `${JSON.stringify({ v: 1, n: ++n, ...o })}\n`;
  // Both routes reviewed on 2026-11-20 (due three days later); the shared moves always played.
  const log = [...ROUTES.map((c) => line({ t: '2026-11-20T10:00:00.000Z', k: 'review', card: c, g: 3 })), ...SHARED.map((c) => line({ t: '2026-11-20T10:00:00.000Z', k: 'suspend', card: c }))];
  out.set('progress/Desktop1/2026-11-20.jsonl', log.join(''));
  return out;
}

/** The events this device pushed: kind, card and grade. */
function pushed(git: FakeGit): unknown[][] {
  const out: Record<string, unknown>[] = [];
  for (const [path, text] of git.textsOf()) {
    if (!path.startsWith('progress/') || path.startsWith('progress/Desktop1/') || path.startsWith('progress/Phone001/')) continue;
    for (const l of text.split('\n')) if (l) out.push(JSON.parse(l) as Record<string, unknown>);
  }
  return out.sort((a, b) => (a['n'] as number) - (b['n'] as number)).map((e) => [e['k'], e['card'], e['g']]);
}

const phase = (page: Page) => page.locator('.train-grid');

test('a route pool reviewed twice walks its two routes in turn, one review of the pool each time', async ({ page }) => {
  await walkOnce(page);
  const git = new FakeGit(files());
  await page.clock.install({ time: new Date('2026-12-07T10:00:00Z') });
  await serveGithub(page, new FakeGithub(git, { repo: REPO, branch: 'main', token: TOKEN }));
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);

  // The first review: route 2 (the first after the drilled way), 3. Nc3 after 1. d4 Nf6 2. c4 e6, asked as one card.
  await page.goto(`${site.url}#/train/${SID}`);
  await expect(phase(page)).toHaveAttribute('data-phase', 'ask');
  await expect(page.getByTestId('train-route')).toContainText('route 2 of 3, one card');
  await expect(page.locator('.train-line')).toContainText('2. c4 e6');
  // The list: the Indian chapter's two lines are routes of one pool.
  const list = page.getByRole('complementary', { name: 'Lines to train' });
  if ((await list.getByRole('button', { name: /Show lines/ }).count()) > 0) await list.getByRole('button', { name: /Show lines/ }).click();
  await expect(list.getByRole('button', { name: 'Indian' })).toHaveAttribute('aria-expanded', 'true');
  await expect(list.getByTestId('line-route')).toHaveText([' · route 2 of 3', ' · route 3 of 3']);
  // How the lines end (§5.264): the Indian chapter's both transpose, the study's one unique end is the QGD's.
  await expect(list.getByTestId('line-list-ends')).toHaveText('2 lines · 0 unique ends · 2 transpose, 2 pooled as routes');
  await expect(list.getByTestId('study-ends')).toHaveText('3 lines · 1 unique end · 2 transpose');
  if ((await list.getByRole('button', { name: /Hide lines/ }).count()) > 0 && (await list.getByRole('button', { name: /Hide lines/ }).isVisible())) await list.getByRole('button', { name: /Hide lines/ }).click();
  await clickSquare(page, 'b1', 'white');
  await clickSquare(page, 'c3', 'white');
  const done = page.getByRole('region', { name: 'Session done' });
  await expect(done).toContainText('1 line');
  await page.locator('.chip').click();
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  await expect.poll(() => pushed(git)).toEqual([['review', POOL, 3]]);

  // Months later the pool is due again: route 3, 3. Nc3 after 1. d4 Nf6 2. c4 d5, a miss first.
  await page.clock.setSystemTime(new Date('2027-06-01T10:00:00Z'));
  await page.goto(`${site.url}#/`);
  await page.reload();
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  await page.goto(`${site.url}#/train/${SID}`);
  await expect(phase(page)).toHaveAttribute('data-phase', 'ask');
  await expect(page.getByTestId('train-route')).toContainText('route 3 of 3, one card');
  await expect(page.locator('.train-line')).toContainText('2. c4 d5');
  await clickSquare(page, 'g1', 'white');
  await clickSquare(page, 'f3', 'white');
  await expect(page.locator('.train-feedback')).toHaveText('Not in your repertoire: try again');
  await clickSquare(page, 'b1', 'white');
  await clickSquare(page, 'c3', 'white');
  await expect(done).toContainText('1 line');
  await page.locator('.chip').click();
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  // One review of the pool each time, none of the routes' own moves.
  await expect.poll(() => pushed(git)).toEqual([
    ['review', POOL, 3],
    ['review', POOL, 1],
  ]);
});
