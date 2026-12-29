// A checklist line follows notes (PLAN.md §5.303), on a desktop viewport and an emulated phone: the fixture
// repertoire (Black against 1. e4) written so that 1. e4 c5 2. Nf3 Nc6 3. d4 cxd4 4. Nxd4 ends in a note,
// where the other chapter, by 2. d4 cxd4 3. Nf3 Nc6 4. Nxd4, goes on. Two checklist lines: 2. Nf3, and the
// note's home. 2. Nf3's "Repertoire lines" count the two lines past its note with its own two, and say where
// they come from (checklist line 2); its "Idea cards" hold a card whose position is past the note, with no link.
import { test, expect } from '@playwright/test';
import { buildImport, readImport } from '../../src/core/import/plan.ts';
import { lineToUci, planPicks, readPickStudy } from '../../scripts/checklist-pick-lib.ts';
import { FakeGit } from '../support/fakeGit.ts';
import { FakeGithub } from '../support/fakeGithub.ts';
import { fixtureFiles, REPO, TOKEN } from '../support/syncWorld.ts';
import { selectLine, studyMenu } from './board.ts';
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

const SID = 'Rep0Najd';
const head = (name: string) => `[Event "Test repertoire: ${name}"]\n[Result "*"]\n[StudyName "Test repertoire"]\n[ChapterName "${name}"]\n[Orientation "black"]\n\n`;
const MAIN = `${head('Main line')}1. e4 c5 2. Nf3 Nc6 3. d4 (3. Bb5 g6) 3... cxd4 4. Nxd4 { transposes to 2. d4 cxd4 3. Nf3 Nc6 4. Nxd4 } *\n`;
const OTHER = `${head('By 2. d4')}1. e4 c5 2. d4 cxd4 3. Nf3 Nc6 4. Nxd4 Nf6 5. Nc3 (5. Bd3 e5) 5... e5 *\n`;
const DECK = `[Event "Ideas: Sicilian"]\n[ChapterName "Hit the knight"]\n[Orientation "black"]\n[FEN "r1bqkb1r/pp1ppppp/2n2n2/8/3NP3/2N5/PPP2PPP/R1BQKB1R b KQkq - 2 5"]\n[SetUp "1"]\n[IdeaKind "placement"]\n[IdeaQuestion "White has played Nc3. What hits the knight?"]\n[IdeaSource "test deck"]\n\n{ Hit the knight } 5... e5 *\n`;

function world() {
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const built = buildImport(readImport(DECK), { name: 'Sicilian ideas', kind: 'reference', source: { kind: 'file', name: 'sicilian.pgn' }, sides: new Map() }, { random, taken: new Set([SID]), now: '2026-12-19T08:00:00.000Z' });
  if (!built.ok) throw new Error(built.error);
  const files = fixtureFiles();
  files.set(`studies/${SID}/Ch1Najdf.pgn`, MAIN);
  files.set(`studies/${SID}/Ch2Alapn.pgn`, OTHER);
  for (const [path, text] of built.files) files.set(path, text);
  // The two checklist lines, picked by the fixture's desktop device as "Add to the checklist" writes them.
  const plan = planPicks(files, readPickStudy(files, SID), 'black', 'Desktop1', [lineToUci('1. e4 c5 2. Nf3'), lineToUci('1. e4 c5 2. d4 cxd4 3. Nf3 Nc6 4. Nxd4')], '2026-12-19T09:00:00.000Z');
  if (!plan.file || plan.refused.length) throw new Error('the picks were refused');
  files.set(plan.file[0], plan.file[1]);
  const git = new FakeGit(files);
  const meta = built.studies[0]!.meta;
  return { github: new FakeGithub(git, { repo: REPO, branch: 'main', token: TOKEN }), deck: meta.id, cid: meta.chapters[0]! };
}

test('a checklist line reaching lines by a note counts them, says where they come from, and holds their idea cards', async ({ page }) => {
  await walkOnce(page);
  const { github, deck, cid } = world();
  await serveGithub(page, github);
  await page.goto(`${site.url}#setup?repo=${encodeURIComponent(REPO)}&token=${TOKEN}&name=desktop`);
  await expect(page.locator('.chip')).toHaveText(/^synced/);
  await page.evaluate((h) => (location.hash = h), `#/study/${deck}/${cid}`);
  await expect(page.locator('.cg-wrap')).toBeVisible();
  await studyMenu(page, 'Make idea cards');
  await expect(page.getByText('1 idea card made')).toBeVisible();

  await page.evaluate(() => (location.hash = '#/checklist?sid=Rep0Najd&side=black'));
  const section = page.locator('[data-testid="checklist-study"][data-study="Rep0Najd"][data-side="black"]');
  const items = section.getByTestId('checklist-line');
  await expect(items).toHaveCount(2);
  // 2. Nf3: its own two lines (3. d4 into the note, 3. Bb5), and the two below the note's home.
  const nf3 = items.nth(0);
  await selectLine(nf3);
  const lines = nf3.getByTestId('checklist-branch');
  await expect(lines.getByTestId('checklist-branch-count')).toHaveText('0/4');
  await expect(lines.getByTestId('checklist-branch-left')).toHaveText('4 to learn');
  await lines.locator('summary').click();
  const noted = lines.getByTestId('checklist-branch-noted');
  await expect(noted).toContainText(/Includes 2 lines \(\d+ positions\) by transposition/);
  const note = noted.getByTestId('checklist-branch-note');
  await expect(note).toHaveCount(1);
  await expect(note).toContainText(/2 lines, \d+ positions from checklist line 2/);
  await expect(note).toContainText('…3. d4 cxd4 4. Nxd4 → …2. d4 cxd4 3. Nf3 Nc6 4. Nxd4');
  // The home's own checklist line: its lines are its own, no note to say.
  await selectLine(items.nth(1));
  const home = items.nth(1).getByTestId('checklist-branch');
  await expect(home.getByTestId('checklist-branch-count')).toHaveText('0/3');
  await home.locator('summary').click();
  await expect(home.getByTestId('checklist-branch-noted')).toHaveCount(0);

  // The card past the note, after 5. Nc3, is 2. Nf3's by its own position: no link.
  await selectLine(nf3);
  const ideas = nf3.getByTestId('checklist-ideas');
  await expect(ideas.getByTestId('checklist-ideas-count')).toHaveText('0/1');
  await ideas.locator('summary').click();
  const cards = ideas.getByTestId('checklist-ideas-list').locator('li');
  await expect(cards).toHaveCount(1);
  await expect(cards.nth(0)).toHaveAttribute('data-via', 'position');
  await expect(cards.nth(0)).toHaveText('Hit the knight');

  // Learn opens the session over them.
  await lines.getByTestId('checklist-branch-train').click();
  await expect(page).toHaveURL(/#\/checklist\/Rep0Najd\/train\?side=black&line=e2e4,c7c5,g1f3$/);
  await expect(page.locator('.study-title')).toHaveText('Checklist lines · Test repertoire');
  await expect(page.locator('.train-grid')).toBeVisible();
});
