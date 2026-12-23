// A deck's overview as its lessons (PLAN.md §5.315): the rules its text numbers, and each lesson once under
// the rule of the first card it names, or, naming none, of the first card whose position it teaches.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isOverviewChapter } from '../../../../src/core/ideas/cards.ts';
import type { Lesson } from '../../../../src/core/lessons/lesson.ts';
import { overviewLessons, rulesOf, type NumberedCard } from '../../../../src/core/lessons/overview.ts';
import { parseChapterFile } from '../../../../src/core/pgn/parse.ts';
import { overviewText } from '../../../support/lessonFixture.ts';

const chapterOf = (text: string) => {
  const r = parseChapterFile(text, 'Overview');
  if (!r.ok) throw new Error(r.reason);
  return r.chapter;
};
const overview = chapterOf(overviewText('Where the pieces go.\n1. Setup: Bf4, then e3.\n2. e4 when it can.\n8. Trade on d6.\n8b. Against ...Qc7 too.\n14. h4 against ...O-O.'));
const card = (cid: string, name: string, keys: string[] = []): NumberedCard => ({ sid: 'Deck', cid, name, keys });
const lesson = (id: string, cards: string[], anchors: string[] = []) => ({ id, study: 'Rep', anchors, cards: cards.map((cid) => ({ sid: 'Deck', cid })) }) as unknown as Lesson;
const ids = (rules: ReturnType<typeof overviewLessons>) => rules.map((r) => [r.rule, r.lessons.map((l) => l.id)]);

test('the rules an overview numbers: a sub-rule belongs to its rule, prose and move numbers inside a line are none', () => {
  assert.equal(isOverviewChapter(overview), true);
  assert.deepEqual(rulesOf(overview), ['1', '2', '8', '14']);
});

test('each lesson once, under the first of its cards, in the cards’ order; a rule without one is left out', () => {
  const cards = [card('c14b', '14b. The go-to'), card('c2', '2. e4 at once'), card('c1b', '1b. e3 now'), card('c1', '1. f3 first'), card('c8', '8. Trade', ['pos8']), card('c14', '14. h4', ['pos14']), card('text', 'No number')];
  const lessons = [
    lesson('b-go-to', ['c14b']),
    lesson('a-both', ['c2', 'c1b']),
    lesson('setup', ['c1']),
    lesson('missed', [], ['pos14', 'other']),
    lesson('elsewhere', [], ['other']),
    lesson('unnumbered', ['text']),
  ];
  assert.deepEqual(ids(overviewLessons(overview, cards, lessons)), [
    ['1', ['setup', 'a-both']],
    ['14', ['missed', 'b-go-to']],
  ]);
});

test('a card of a rule this overview does not have is another overview’s; no lessons, no rules', () => {
  assert.deepEqual(overviewLessons(overview, [card('c7', '7. g4')], [lesson('g4', ['c7'])]), []);
  assert.deepEqual(overviewLessons(overview, [card('c1', '1. f3')], []), []);
});
