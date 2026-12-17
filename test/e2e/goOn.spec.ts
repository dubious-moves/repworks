// A review walk past a transposition (PLAN.md §5.291, the owner, 2026-12-17), on a desktop viewport and
// an emulated phone: a White study whose "Réti" chapter's line ends in a "transposes to" note into its
// "QGD" chapter, with too many own moves to pool. Its last move due, the walk goes on past the note along
// the QGD's line to its end, as a copy of that line under the note would, the moves there played as they
// stand, and the chapter named where the board is. One review is pushed.
import { test, expect } from '@playwright/test';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import type { NormalMove } from 'chessops/types';
import { positionKeyOf } from '../../src/core/chess/positionKey.ts';
import { standardUci } from '../../src/core/chess/uci.ts';
import { repertoireCard } from '../../src/core/progress/cards.ts';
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

const SID = 'GoOn0Stu';
function card(sans: string): string {
  const pos = Chess.default();
  const moves = sans.split(' ');
  for (const san of moves.slice(0, -1)) pos.play(parseSan(pos, san)!);
  return repertoireCard(positionKeyOf(pos), standardUci(pos, parseSan(pos, moves.at(-1)!) as NormalMove));
}
const QGD = 'd4 Nf6 c4 e6 Nf3 d5 Nc3 Be7 Bg5 O-O e3';
const RETI = 'Nf3 Nf6 c4 e6 Nc3 d5 d4';
const D4 = card(RETI);
const KNOWN = [...QGD.split(' ').keys()].filter((i) => i % 2 === 0).map((i) => card(QGD.split(' ').slice(0, i + 1).join(' ')));
const KNOWN_RETI = [0, 2, 4].map((i) => card(RETI.split(' ').slice(0, i + 1).join(' ')));

const chapterPgn = (name: string, moves: string) => `[Event "GoOn: ${name}"]\n[Result "*"]\n[StudyName "GoOn"]\n[ChapterName "${name}"]\n[Orientation "white"]\n\n${moves} *\n`;

function files(): Map<string, string> {
  const out = fixtureFiles();
  out.set(`studies/${SID}/study.json`, `${JSON.stringify({ format: 1, id: SID, name: 'GoOn', kind: 'repertoire', chapters: ['ChQgd001', 'ChRet001'], source: { kind: 'file', name: 'made-up.pgn', imported: '2026-09-01T12:00:00.000Z' } }, null, 2)}\n`);
  out.set(`studies/${SID}/ChQgd001.pgn`, chapterPgn('QGD', '1. d4 Nf6 2. c4 e6 3. Nf3 d5 4. Nc3 Be7 5. Bg5 O-O 6. e3'));
  out.set(`studies/${SID}/ChRet001.pgn`, chapterPgn('Réti', '1. Nf3 Nf6 2. c4 e6 3. Nc3 d5 4. d4 { transposes to 1. d4 Nf6 2. c4 e6 3. Nf3 d5 4. Nc3 (chapter QGD) }'));
  let n = 1000;
  const line = (o: Record<string, unknown>) => `${JSON.stringify({ v: 1, n: ++n, ...o })}\n`;
  // Every move known for months; 4. d4 of the Réti reviewed once on 2026-11-20, due since.
  const log = [
    ...['2026-09-01', '2026-10-01', '2026-11-15'].flatMap((d) => [...KNOWN, ...KNOWN_RETI].map((c) => line({ t: `${d}T10:00:00.000Z`, k: 'review', card: c, g: 4 }))),
    line({ t: '2026-11-20T10:00:00.000Z', k: 'review', card: D4, g: 3 }),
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

test('a line ending in a "transposes to" note is walked on past it, along the drilled line to its end', async ({ page }) => {
  await walkOnce(page);
  const git = new FakeGit(files());
  await page.clock.install({ time: new Date('2026-12-17T10:00:00Z') });
  await serveGithub(page, new FakeGithub(git, { repo: REPO, branch: 'main', token: TOKEN }));
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);

  await page.goto(`${site.url}#/train/${SID}`);
  const phase = page.locator('.train-grid');
  await expect(phase).toHaveAttribute('data-phase', 'ask');
  await expect(page.locator('.train-line')).toContainText('Réti');
  await expect(page.locator('.train-line')).toContainText('3. Nc3 d5');
  await clickSquare(page, 'd2', 'white');
  await clickSquare(page, 'd4', 'white');

  // On past the note: the QGD's moves, played as they stand, to its end, the chapter named there.
  await expect(page.locator('.train-line')).toContainText('4. d4 Be7 5. Bg5 O-O 6. e3');
  await expect(page.locator('.train-line strong')).toHaveText('QGD');
  const done = page.getByRole('region', { name: 'Session done' });
  await expect(done).toContainText('1 line');
  await page.locator('.chip').click();
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  await expect.poll(() => pushed(git)).toEqual([['review', D4, 3]]);
});
