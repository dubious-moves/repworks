// A study's checklist following notes (PLAN.md §5.303), the scripts' side: `checklist-pick.ts --list --notes`
// (scripts/checklist-notes-lib.ts) reads each picked line's own lines, what its notes add and where they lead,
// and the overlaps; `ideas/links.ts check` names a link that adds nothing now (the card found by its own
// position past a note on every checklist line the link is on), keeps it, and exits 0 for it alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildImport, readImport } from '../../../src/core/import/plan.ts';
import { parseIdeaLinks, writeIdeaLinks } from '../../../src/core/ideas/links.ts';
import { studiesFromFiles } from '../../../src/core/repertoire/files.ts';
import { readTree } from '../../../scripts/read-tree.ts';
import { cloudDevice } from '../../../scripts/storm/data.ts';
import { lineToUci, planPicks, readPickStudy } from '../../../scripts/checklist-pick-lib.ts';
import { notesReport, readChecklist, redundantLinks } from '../../../scripts/checklist-notes-lib.ts';
import { deckCards } from '../../../scripts/ideas/links-lib.ts';

const FIXTURE = join(import.meta.dirname, '..', '..', 'fixtures', 'data-repo');
const SID = 'Rep0Najd';
const NOW = '2026-12-19T10:00:00.000Z';
const head = (name: string) => `[Event "Test repertoire: ${name}"]\n[Result "*"]\n[StudyName "Test repertoire"]\n[ChapterName "${name}"]\n[Orientation "black"]\n\n`;
// 2... Nc6's line ends at 4. Nxd4, where the Alapin chapter, by 2. d4 cxd4 3. Nf3 Nc6, goes on.
const MAIN = `${head('Main line')}1. e4 c5 2. Nf3 d6 (2... Nc6 3. d4 cxd4 4. Nxd4 { transposes to 2. d4 cxd4 3. Nf3 Nc6 4. Nxd4 }) 3. d4 cxd4 *\n`;
const OTHER = `${head('By 2. d4')}1. e4 c5 2. d4 cxd4 3. Nf3 Nc6 4. Nxd4 Nf6 5. Nc3 (5. Bd3 e5) 5... e5 *\n`;

const card = (name: string, fen: string, moves: string) =>
  `[Event "Ideas: test"]\n[ChapterName "${name}"]\n[Orientation "black"]\n[FEN "${fen}"]\n[SetUp "1"]\n[IdeaKind "placement"]\n[IdeaQuestion "What do you play?"]\n[IdeaSource "test deck"]\n\n{ Why. } ${moves} *\n`;
const DECK = [
  // After 5. Nc3, past the note: on the line's lines by its own position once notes are followed.
  card('A. Hit the knight', 'r1bqkb1r/pp1ppppp/2n2n2/8/3NP3/2N5/PPP2PPP/R1BQKB1R b KQkq - 2 5', '5... e5'),
  // A French position, on no line: its link stays needed.
  card('B. Break the chain', 'rnbqkbnr/ppp2ppp/4p3/3pP3/3P4/8/PPP2PPP/RNBQKBNR b KQkq - 0 3', '3... c5'),
].join('\n');

function dataRepo() {
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const built = buildImport(readImport(DECK), { name: 'Test ideas', kind: 'reference', source: { kind: 'file', name: 'x.pgn' }, sides: new Map() }, { random, taken: new Set([SID]), now: NOW });
  if (!built.ok) throw new Error(built.error);
  const files = readTree(FIXTURE);
  files.set(`studies/${SID}/Ch1Najdf.pgn`, MAIN);
  files.set(`studies/${SID}/Ch2Alapn.pgn`, OTHER);
  for (const [path, text] of built.files) files.set(path, text);
  const meta = built.studies[0]!.meta;
  // The checklist: 1. e4 c5 2. Nf3, and 2. d4 cxd4 3. Nf3 Nc6 4. Nxd4 (the note's home).
  const dev = cloudDevice(files, () => 0.5, NOW);
  const plan = planPicks(files, readPickStudy(files, SID), 'black', dev.id, [lineToUci('1. e4 c5 2. Nf3'), lineToUci('1. e4 c5 2. d4 cxd4 3. Nf3 Nc6 4. Nxd4')], NOW);
  assert.deepEqual(plan.refused, []);
  for (const f of [plan.file, dev.file]) if (f) files.set(f[0], f[1]);
  files.set(`idea-links/${SID}.json`, writeIdeaLinks([
    { deck: meta.id, cid: meta.chapters[0]!, at: '1. e4 c5 2. Nf3', why: 'Linked to cover the note into 2. d4.' },
    { deck: meta.id, cid: meta.chapters[1]!, at: '1. e4 c5 2. Nf3', why: 'The same break idea.' },
  ]));
  return { files, deck: meta.id, cids: meta.chapters };
}

test('--notes: a picked line’s own lines, what its note adds, where it leads, and the overlap it makes', () => {
  const { files } = dataRepo();
  const list = readChecklist(files, SID, 'black');
  assert.equal(list.items.length, 2);
  const [nf3, home] = list.items;
  assert.equal(nf3!.cl.own.size, 2);
  assert.equal(nf3!.cl.noted.size, 2);
  assert.equal(home!.cl.noted.size, 0);
  const text = notesReport(list);
  assert.match(text, /1\. 1\. e4 c5 2\. Nf3\n {5}own: 2 lines, \d+ positions\n {5}by notes: \+2 lines, \+\d+ positions, in 1 note\(s\)/);
  assert.match(text, /note at …2\.\.\. Nc6 3\. d4 cxd4 4\. Nxd4 → …2\.\.\. cxd4 3\. Nf3 Nc6 4\. Nxd4 \[By 2\. d4\]: 2 lines, \d+ positions; in item 2/);
  assert.match(text, /items 1 and 2: 3 lines \(2 by a note; 4 and 3 in all\), item 2 whole in item 1/);
});

test('links check: the link made to cover the note is named redundant and kept; the other is needed', () => {
  const { files, deck, cids } = dataRepo();
  const parsed = parseIdeaLinks(files.get(`idea-links/${SID}.json`)!);
  assert.ok(parsed.ok);
  const ideas = deckCards(studiesFromFiles(files).studies).map((c) => c.idea);
  const redundant = redundantLinks([readChecklist(files, SID, 'black')], ideas, parsed.value.links);
  // On line 1 past its note; on line 2 (whose lead-up, by 2... Nc6, passes 2. Nf3) below its own end.
  assert.deepEqual(redundant.map((r) => [r.link.cid, r.items, r.pastNote]), [[cids[0], [1, 2], true]]);
  // The command: named under "redundant (kept)", exit 0, the file untouched.
  const dir = mkdtempSync(join(tmpdir(), 'checklist-notes-'));
  for (const [path, text] of files) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  const r = spawnSync('node', [fileURLToPath(new URL('../../../scripts/ideas/links.ts', import.meta.url)), 'check', dir, '--study', SID], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /redundant \(kept\): 1 link\(s\)/);
  assert.match(r.stdout, new RegExp(`A\\. Hit the knight \\(${deck}/${cids[0]}\\) at 1\\. e4 c5 2\\. Nf3: checklist line 1, 2, past a note`));
  assert.equal(readTree(dir).get(`idea-links/${SID}.json`), files.get(`idea-links/${SID}.json`));
  // And the pick tool's report runs on the same repo.
  const n = spawnSync('node', [fileURLToPath(new URL('../../../scripts/checklist-pick.ts', import.meta.url)), dir, '--study', SID, '--list', '--notes'], { encoding: 'utf8' });
  assert.equal(n.status, 0, n.stderr);
  assert.match(n.stdout, /2 checklist line\(s\), notes followed/);
});
