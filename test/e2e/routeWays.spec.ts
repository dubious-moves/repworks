// The drilled way as one of a route pool's ways (PLAN.md §5.262), on a desktop viewport and an
// emulated phone: a Black study with the owner's example, 4. Nf3 e5 5. Nc3 Nf6 drilled with two lines
// below it (6. Bb5 Bd6 and 6. Bc4 e4) and the short route 4. Nc3 Nf6 5. Nf3 e5 into the same position.
// Both lines below the meeting are due: the first is walked by the drilled way, its two moves asked as
// the pool's one card; the second by the short route, its moves played on the board on the way, nothing
// of the pool asked again. One review of the pool is pushed, and one of each move below.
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

const SID = 'Ways0Scn';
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
const PRE = 'e4 d5 exd5 c6 dxc6 Nxc6';
const POOL = poolCard('black', positionKeyOf(position(`${PRE} Nf3 e5 Nc3 Nf6`)));
const BD6 = card(`${PRE} Nf3 e5 Nc3 Nf6 Bb5 Bd6`);
const E4 = card(`${PRE} Nf3 e5 Nc3 Nf6 Bc4 e4`);
const KNOWN = ['e4 d5', 'e4 d5 exd5 c6', PRE, `${PRE} Nf3 e5`, `${PRE} Nf3 e5 Nc3 Nf6`, `${PRE} Nc3 Nf6`, `${PRE} Nc3 Nf6 Nf3 e5`].map(card);

const PGN = `[Event "Ways: Accepted"]\n[Result "*"]\n[StudyName "Ways"]\n[ChapterName "Accepted"]\n[Orientation "black"]\n\n1. e4 d5 2. exd5 c6 3. dxc6 Nxc6 4. Nf3 (4. Nc3 Nf6 5. Nf3 e5) 4... e5 5. Nc3 Nf6 6. Bb5 (6. Bc4 e4) 6... Bd6 *\n`;

function files(): Map<string, string> {
  const out = fixtureFiles();
  out.set(`studies/${SID}/study.json`, `${JSON.stringify({ format: 1, id: SID, name: 'Ways', kind: 'repertoire', chapters: ['ChAcc001'], source: { kind: 'file', name: 'made-up.pgn', imported: '2026-09-01T12:00:00.000Z' } }, null, 2)}\n`);
  out.set(`studies/${SID}/ChAcc001.pgn`, PGN);
  let n = 1000;
  const line = (o: Record<string, unknown>) => `${JSON.stringify({ v: 1, n: ++n, ...o })}\n`;
  // The ways' moves and the moves before them known for months; the two moves below the meeting
  // reviewed once on 2026-11-20, due since.
  const log = [
    ...['2026-09-01', '2026-10-01', '2026-11-15'].flatMap((d) => KNOWN.map((c) => line({ t: `${d}T10:00:00.000Z`, k: 'review', card: c, g: 4 }))),
    ...[BD6, E4].map((c) => line({ t: '2026-11-20T10:00:00.000Z', k: 'review', card: c, g: 3 })),
  ];
  out.set('progress/Desktop1/2026-11-20.jsonl', log.join(''));
  return out;
}

function pushed(git: FakeGit): unknown[][] {
  const out: Record<string, unknown>[] = [];
  for (const [path, text] of git.textsOf()) {
    if (!path.startsWith('progress/') || path.startsWith('progress/Desktop1/') || path.startsWith('progress/Phone001/')) continue;
    for (const l of text.split('\n')) if (l) out.push(JSON.parse(l) as Record<string, unknown>);
  }
  return out.sort((a, b) => (a['n'] as number) - (b['n'] as number)).map((e) => [e['k'], e['card'], e['g']]);
}

const phase = (page: Page) => page.locator('.train-grid');

test('two lines below a meeting position: one walked by the drilled way, one by the short route, the pool graded once', async ({ page }) => {
  await walkOnce(page);
  const git = new FakeGit(files());
  await page.clock.install({ time: new Date('2026-12-07T10:00:00Z') });
  await serveGithub(page, new FakeGithub(git, { repo: REPO, branch: 'main', token: TOKEN }));
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);

  await page.goto(`${site.url}#/train/${SID}`);
  await expect(phase(page)).toHaveAttribute('data-phase', 'ask');
  // The list marks the short route as the pool's second way.
  const list = page.getByRole('complementary', { name: 'Lines to train' });
  if ((await list.getByRole('button', { name: /Show lines/ }).count()) > 0) await list.getByRole('button', { name: /Show lines/ }).click();
  await expect(list.getByTestId('line-route')).toHaveText([' · route 2 of 2']);
  if ((await list.getByRole('button', { name: /Hide lines/ }).count()) > 0 && (await list.getByRole('button', { name: /Hide lines/ }).isVisible())) await list.getByRole('button', { name: /Hide lines/ }).click();

  // The first line by the drilled way: 4... e5 and 5... Nf6 asked as the pool's one card, then 6... Bd6.
  await expect(phase(page)).toHaveAttribute('data-phase', 'ask');
  await expect(page.getByTestId('train-route')).toContainText('route 1 of 2, one card');
  await expect(page.locator('.train-line')).toContainText('4. Nf3');
  await clickSquare(page, 'e7', 'black');
  await clickSquare(page, 'e5', 'black');
  await expect(page.locator('.train-line')).toContainText('5. Nc3');
  await clickSquare(page, 'g8', 'black');
  await clickSquare(page, 'f6', 'black');
  await expect(page.locator('.train-line')).toContainText('6. Bb5');
  await clickSquare(page, 'f8', 'black');
  await clickSquare(page, 'd6', 'black');

  // The second by the short route: its moves on the board, 6... e4 the one asked.
  await page.getByRole('button', { name: 'Next line' }).click();
  await expect(page.getByTestId('train-route')).toHaveText(/route 2 of 2$/);
  await expect(page.locator('.train-line')).toContainText('4. Nc3 Nf6 5. Nf3 e5 6. Bc4');
  await expect(phase(page)).toHaveAttribute('data-phase', 'ask');
  await clickSquare(page, 'e5', 'black');
  await clickSquare(page, 'e4', 'black');

  const done = page.getByRole('region', { name: 'Session done' });
  await expect(done).toContainText('2 lines');
  await page.locator('.chip').click();
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  await expect.poll(() => pushed(git)).toEqual([
    ['review', POOL, 3],
    ['review', BD6, 3],
    ['review', E4, 3],
  ]);
});
