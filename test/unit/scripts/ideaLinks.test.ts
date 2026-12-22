// Idea links (PLAN.md §5.276), the session's tool (scripts/ideas/links.ts): a data repo with the fixture
// Black Sicilian and a two-card idea deck, one card on the repertoire's lines (the Alapin) and one off
// them (a French pawn break), whose explanation names an Alapin line. `scan` says which is unplaced, what
// its explanation's line reaches and where the other card of its rule sits; `add` checks each entry (the
// card, the moves, the position on the lines, a reason) and writes the file in one stable form, not
// twice, nothing on --dry-run or an error; `scan` then lists the card as linked, and `check` names a link
// gone stale.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildImport, readImport } from '../../../src/core/import/plan.ts';
import { fixtureFiles } from '../../support/syncWorld.ts';

const card = (name: string, fen: string, kind: string, no: string, comment: string, moves: string) =>
  `[Event "Ideas: test"]\n[ChapterName "${name}"]\n[Orientation "black"]\n[FEN "${fen}"]\n[SetUp "1"]\n[IdeaKind "${kind}"]\n[IdeaQuestion "What do you play?"]\n[IdeaSource "test deck"]\n[IdeaRuleNo "${no}"]\n\n{ ${comment} } ${moves} *\n`;
const DECK = [
  card('A. Break against the French chain', 'rnbqkbnr/ppp2ppp/4p3/3pP3/3P4/8/PPP2PPP/RNBQKBNR b KQkq - 0 3', 'break', '1', 'The same break as against the Alapin: (1. e4 c5 2. c3 Nf6).', '3... c5'),
  card('B. Meet the Alapin', 'rnbqkbnr/pp1ppppp/8/2p5/4P3/2P5/PP1P1PPP/RNBQKBNR b KQkq - 0 2', 'placement', '1', 'Develop at once.', '2... Nf6'),
].join('\n');

const SCRIPT = fileURLToPath(new URL('../../../scripts/ideas/links.ts', import.meta.url));

function dataRepo() {
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const built = buildImport(readImport(DECK), { name: 'Test ideas', kind: 'reference', source: { kind: 'file', name: 'x.pgn' }, sides: new Map() }, { random, taken: new Set(['Rep0Najd']), now: '2026-12-10T08:00:00.000Z' });
  if (!built.ok) throw new Error(built.error);
  const files = fixtureFiles();
  for (const [path, text] of built.files) files.set(path, text);
  const dir = mkdtempSync(join(tmpdir(), 'idea-links-'));
  for (const [path, text] of files) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  const meta = built.studies[0]!.meta;
  return { dir, deck: meta.id, cids: meta.chapters };
}

const run = (...args: string[]) => spawnSync('node', [SCRIPT, ...args], { encoding: 'utf8' });

test('scan: the Alapin card is on the lines, the French break is not; what a session judges it by', () => {
  const { dir, deck, cids } = dataRepo();
  const r = run('scan', dir, '--study', 'Rep0Najd');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /SUMMARY: 1 cards on its lines by a position of their own, 0 linked, 1 unplaced/);
  const unplaced = r.stdout.slice(r.stdout.indexOf('UNPLACED'), r.stdout.indexOf('ON THE LINES'));
  assert.match(unplaced, new RegExp(`${deck}/${cids[0]}  A\\. Break against the French chain`));
  assert.match(unplaced, /its explanation's lines reach: 1\. e4 c5 2\. c3 Nf6/);
  assert.match(unplaced, /its rule's other cards: B\. Meet the Alapin at 1\. e4 c5 2\. c3/);
  const placed = r.stdout.slice(r.stdout.indexOf('ON THE LINES'));
  assert.match(placed, /B\. Meet the Alapin[^\n]*\n\s+at: 1\. e4 c5 2\. c3/);
  const json = JSON.parse(run('scan', dir, '--study', 'Rep0Najd', '--json').stdout) as { placed: unknown[]; unplaced: unknown[] };
  assert.deepEqual([json.placed.length, json.unplaced.length], [1, 1]);
});

test('add: each entry checked, the file written once in one form; then scan lists the card linked and check is clean', () => {
  const { dir, deck, cids } = dataRepo();
  const file = join(dir, 'new.json');
  const attempt = (entries: unknown[]) => {
    writeFileSync(file, JSON.stringify(entries));
    return run('add', dir, '--study', 'Rep0Najd', '--file', file);
  };
  const path = join(dir, 'idea-links', 'Rep0Najd.json');
  const entry = { deck, cid: cids[0], at: '1. e4 c5 2. c3', why: 'The break holds against the Alapin as against the French chain.' };
  for (const [bad, message] of [
    [{ ...entry, cid: 'Nope0001' }, /no such card/],
    [{ ...entry, at: '1. e4 e4' }, /illegal/],
    [{ ...entry, at: '1. d4 d5' }, /none of Rep0Najd|none of Test repertoire|on none of/],
    [{ ...entry, why: '' }, /say why/],
  ] as const) {
    const r = attempt([bad]);
    assert.equal(r.status, 1, JSON.stringify(bad));
    assert.match(r.stderr, message);
    assert.ok(!existsSync(path), 'nothing written on an error');
  }
  assert.equal(run('add', dir, '--study', 'Rep0Najd', '--file', (writeFileSync(file, JSON.stringify([entry])), file), '--dry-run').status, 0);
  assert.ok(!existsSync(path), 'nothing written on --dry-run');
  const ok = attempt([entry]);
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /1 link\(s\) added to idea-links\/Rep0Najd\.json \(1 in all\)/);
  assert.equal(readFileSync(path, 'utf8'), `{\n  "format": 1,\n  "links": [\n    {\n      "deck": "${deck}",\n      "cid": "${cids[0]}",\n      "at": "1. e4 c5 2. c3",\n      "why": "${entry.why}"\n    }\n  ]\n}\n`);
  // The same card at the same position (another way of writing it) is not added twice.
  assert.match(attempt([{ ...entry, at: 'e4 c5 c3' }]).stdout, /0 link\(s\) added to idea-links\/Rep0Najd\.json \(1 in all\)/);
  const scanned = run('scan', dir, '--study', 'Rep0Najd');
  assert.match(scanned.stdout, /SUMMARY: 1 cards on its lines by a position of their own, 1 linked, 0 unplaced/);
  assert.match(scanned.stdout, /LINKED \(1\)[^]*linked at: 1\. e4 c5 2\. c3 — The break holds/);
  const checked = run('check', dir, '--study', 'Rep0Najd');
  assert.equal(checked.status, 0, checked.stdout);
  // The card gone from the deck: the link is stale, said, exit 1.
  const stale = JSON.parse(readFileSync(path, 'utf8')) as { links: { cid: string }[] };
  stale.links[0]!.cid = 'Gone0001';
  writeFileSync(path, JSON.stringify(stale));
  const gone = run('check', dir, '--study', 'Rep0Najd');
  assert.equal(gone.status, 1);
  assert.match(gone.stdout, /Gone0001[^\n]*the card is not in the decks/);
  // A study that is not a repertoire study of the repo stops at once.
  assert.equal(run('scan', dir, '--study', deck).status, 2);
  execFileSync('node', ['--version']);
});

test('check: a link whose way changed since the commit that wrote it is named, with its reason, and kept (PLAN.md §5.309)', () => {
  const { dir, deck, cids } = dataRepo();
  const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
  const git = (...a: string[]) => execFileSync('git', ['-C', dir, ...a], { env, encoding: 'utf8' });
  const file = join(dir, 'new.json');
  writeFileSync(file, JSON.stringify([{ deck, cid: cids[0], at: '1. e4 c5 2. c3', why: 'After ...Nf6 the break comes.' }]));
  assert.equal(run('add', dir, '--study', 'Rep0Najd', '--file', file).status, 0);
  assert.match(run('check', dir, '--study', 'Rep0Najd').stdout, /changed since: not checked \(no git history here\)/);
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'session: links');
  assert.match(run('check', dir, '--study', 'Rep0Najd').stdout, /changed since: none/);
  // The Alapin answer changes in every chapter that has it: the position stands, the link's reason may not.
  const folder = join(dir, 'studies', 'Rep0Najd');
  const chapters = readdirSync(folder).map((f) => join(folder, f)).filter((f) => f.endsWith('.pgn') && readFileSync(f, 'utf8').includes('2. c3'));
  assert.ok(chapters.length > 0);
  for (const c of chapters) writeFileSync(c, `[Event "x"]\n[ChapterName "Alapin"]\n[Orientation "black"]\n\n1. e4 c5 2. c3 d5 3. exd5 Qxd5 *\n`);
  git('commit', '-qam', 'session: 2... d5');
  const r = run('check', dir, '--study', 'Rep0Najd');
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /changed since \(kept\): 1 link\(s\)/);
  assert.match(r.stdout, /at "1\. e4 c5 2\. c3" \(written \d{4}-\d\d-\d\d, [0-9a-f]{7}\): after 1\. e4 c5 2\. c3 we played Nf6, now d5\. Its reason: "After \.\.\.Nf6 the break comes\."/);
});
