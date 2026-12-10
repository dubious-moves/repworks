// Idea links (PLAN.md §5.276): `idea-links/<sid>.json` read (an entry the app can't read left out and
// named, a file it can't read refused), the position its moves reach, written in one stable form, the
// path classified; and a card linked to a position on a checklist line found on it, by a position of
// its own first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { positionKeyOf } from '../../../../src/core/chess/positionKey.ts';
import { classifyPath, ideaLinksPath } from '../../../../src/core/data/layout.ts';
import { branchPositions, ideasOnLine } from '../../../../src/core/ideas/branch.ts';
import { readIdea, type Idea } from '../../../../src/core/ideas/cards.ts';
import { parseIdeaLinks, positionAfter, writeIdeaLinks } from '../../../../src/core/ideas/links.ts';
import { readImport } from '../../../../src/core/import/plan.ts';
import { parseChapterFile } from '../../../../src/core/pgn/parse.ts';
import { indexStudies } from '../../../../src/core/repertoire/index.ts';
import type { Chapter } from '../../../../src/core/study/model.ts';

const after = (sans: string) => {
  const pos = Chess.default();
  for (const san of sans.split(' ')) pos.play(parseSan(pos, san)!);
  return positionKeyOf(pos);
};

test('the position moves reach: numbers optional, comments ignored, an illegal move or none gives nothing', () => {
  assert.equal(positionAfter('1. e4 c5 2. c3'), after('e4 c5 c3'));
  assert.equal(positionAfter('e4 c5 c3'), after('e4 c5 c3'));
  assert.equal(positionAfter('1. e4 e5 2. Nf3 {the Spanish} 2... Nc6'), after('e4 e5 Nf3 Nc6'));
  assert.equal(positionAfter('1. e4 e4'), undefined);
  assert.equal(positionAfter('  '), undefined);
});

test('the file read: its entries, those left out named, and a file that is not the format refused', () => {
  const text = JSON.stringify({
    format: 1,
    links: [
      { deck: 'IdeasFra', cid: 'Chapter1', at: '1. e4 c5 2. c3', why: ' the bishop rule ' },
      { deck: 'IdeasFra', cid: 'Chapter1', at: 'e4 c5 c3', why: 'again' },
      { deck: 'IdeasFra', cid: 'Chapter2', at: '1. e4 e4', why: 'illegal' },
      { deck: 'bad id', cid: 'Chapter3', at: '1. e4' },
      { deck: 'IdeasFra', cid: 'Chapter3', at: '1. e4' },
      'nonsense',
    ],
  });
  const read = parseIdeaLinks(text);
  assert.ok(read.ok);
  assert.deepEqual(read.value.links.map((l) => [l.deck, l.cid, l.at, l.why, l.key]), [
    ['IdeasFra', 'Chapter1', '1. e4 c5 2. c3', 'the bishop rule', after('e4 c5 c3')],
    ['IdeasFra', 'Chapter3', '1. e4', '', after('e4')],
  ]);
  assert.equal(read.value.problems.length, 4);
  assert.match(read.value.problems.join('\n'), /same card and position/);
  assert.match(read.value.problems.join('\n'), /illegal move/);
  assert.match(read.value.problems.join('\n'), /deck must be a study id/);
  assert.equal(parseIdeaLinks('{').ok, false);
  assert.equal(parseIdeaLinks('{"format":2,"links":[]}').ok, false);
  assert.equal(parseIdeaLinks('{"format":1}').ok, false);
});

test('written in one stable form, and read back', () => {
  const links = [{ deck: 'IdeasFra', cid: 'Chapter1', at: '1. e4 c5 2. c3', why: 'a reason' }];
  const text = writeIdeaLinks(links);
  assert.equal(text, '{\n  "format": 1,\n  "links": [\n    {\n      "deck": "IdeasFra",\n      "cid": "Chapter1",\n      "at": "1. e4 c5 2. c3",\n      "why": "a reason"\n    }\n  ]\n}\n');
  const read = parseIdeaLinks(text);
  assert.ok(read.ok);
  assert.deepEqual(read.value.links.map(({ deck, cid, at, why }) => ({ deck, cid, at, why })), links);
});

test('the path is the repertoire study’s links', () => {
  assert.equal(ideaLinksPath('Rep0Najd'), 'idea-links/Rep0Najd.json');
  assert.deepEqual(classifyPath('idea-links/Rep0Najd.json'), { kind: 'idea-links', sid: 'Rep0Najd' });
  assert.deepEqual(classifyPath('idea-links/short.json'), { kind: 'other' });
  assert.deepEqual(classifyPath('idea-links/Rep0Najd/x.json'), { kind: 'other' });
});

// A linked card on a line: the French Advance deck against a Black repertoire.
const SID = 'IdeasFra';
const DECK = readImport(readFileSync(new URL('../../../fixtures/ideas/french-advance.pgn', import.meta.url), 'utf8')).chapters.map((c, i) => ({ ...c.chapter, id: `Chapter${i}` }));
const [, chain, queen] = DECK.map((c) => readIdea(SID, c)) as Idea[];
const repertoire = (moves: string): Chapter => {
  const parsed = parseChapterFile(`[Orientation "black"]\n[ChapterName "French"]\n\n${moves} *\n`, 'Black001');
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.chapter;
};

test('a card linked to a position on the line is on it, by its own position first; unlinked and elsewhere it is not', () => {
  // The Nc3 line has neither the chain's nor the queen's position (3. e5 is not played in it).
  const ix = indexStudies([{ sid: 'Rep00001', kind: 'repertoire', chapters: [repertoire('1. e4 e6 2. d4 d5 3. e5 (3. Nc3 Bb4 4. e5) 3... c5 4. c3 Nc6 5. Nf3 Qb6')] }]);
  const nc3 = branchPositions(ix, 'Rep00001', after('e4 e6 d4 d5 Nc3'), () => true);
  const links = parseIdeaLinks(JSON.stringify({ format: 1, links: [{ deck: SID, cid: queen!.cid, at: '1. e4 e6 2. d4 d5 3. Nc3 Bb4', why: 'the same pile-up idea' }] }));
  assert.ok(links.ok);
  assert.deepEqual(ideasOnLine([chain!, queen!], nc3), [], 'no position of either card is there');
  const on = ideasOnLine([chain!, queen!], nc3, links.value.links);
  assert.deepEqual(on.map((o) => [o.idea.cid, o.via, o.why]), [[queen!.cid, 'link', 'the same pile-up idea']]);
  // A line whose positions hold the card's own: found by position, not by link, even when linked.
  const c5 = branchPositions(ix, 'Rep00001', after('e4 e6 d4 d5 e5 c5'), () => true);
  assert.deepEqual(ideasOnLine([chain!, queen!], c5, links.value.links).map((o) => [o.idea.cid, o.via]), [[chain!.cid, 'position'], [queen!.cid, 'position']]);
  // A link at a position the line does not pass through does not bring the card.
  const e5 = branchPositions(ix, 'Rep00001', after('e4 e6 d4 d5 e5'), () => true);
  assert.deepEqual(ideasOnLine([queen!], e5, links.value.links.map((l) => ({ ...l, key: after('e4 e6 d4 d5 Nc3') }))).map((o) => o.via), ['position'], 'the queen card’s own position is below 3. e5');
  assert.deepEqual(ideasOnLine([queen!], new Set([after('e4')]), links.value.links), []);
});

test('a leaf is a position of the lines: a card linked to the end of a line is on the lines above it', () => {
  const ix = indexStudies([{ sid: 'Rep00001', kind: 'repertoire', chapters: [repertoire('1. e4 e6 2. d4 d5 3. Nc3 Bb4')] }]);
  const above = branchPositions(ix, 'Rep00001', after('e4 e6 d4'), () => true);
  assert.ok(above.has(after('e4 e6 d4 d5 Nc3 Bb4')), 'the leaf, below');
  assert.ok(above.has(positionKeyOf(Chess.default())), 'the start');
});
