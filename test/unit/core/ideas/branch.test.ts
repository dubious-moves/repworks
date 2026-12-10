// A checklist line's idea cards (PLAN.md §5.271), over the French Advance deck written for the tests
// (test/fixtures/ideas) and a small Black French repertoire: the positions a checklist line's lines
// pass through (its lead-up, everything below, the end itself, by the side's chapters only), the
// enrolled cards with a position among them (a rule's pool by any of its positions), the position
// a rule's review draws there, and the progress.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { positionKey, positionKeyOf } from '../../../../src/core/chess/positionKey.ts';
import { branchPositions, drawOn, ideaProgress, ideasOn } from '../../../../src/core/ideas/branch.ts';
import { deckRules, ideaDeck, poolOf, readIdea, type Idea } from '../../../../src/core/ideas/cards.ts';
import { readImport } from '../../../../src/core/import/plan.ts';
import { parseChapterFile } from '../../../../src/core/pgn/parse.ts';
import { ideaCard } from '../../../../src/core/progress/cards.ts';
import { newCard, State } from '../../../../src/core/progress/fsrs.ts';
import type { CardState } from '../../../../src/core/progress/replay.ts';
import { indexStudies } from '../../../../src/core/repertoire/index.ts';
import type { Chapter } from '../../../../src/core/study/model.ts';
import { DAY } from '../../../support/reviewHistory.ts';

const SID = 'IdeasFra';
const chapters = (file: string, prefix: string): Chapter[] => readImport(readFileSync(new URL(`../../../fixtures/ideas/${file}`, import.meta.url), 'utf8')).chapters.map((c, i) => ({ ...c.chapter, id: `${prefix}${i}` }));
const DECK = chapters('french-advance.pgn', 'Chapter');
const RULES = chapters('french-advance-rules.pgn', 'Rule');
// The deck's cards: 1 the chain (3.e5, Black to move), 2 the queen (5.Nf3), 3 the trap (7.cxd4).
const [, chain, queen, trap] = DECK.map((c) => readIdea(SID, c)) as Idea[];

function chapter(cid: string, side: 'white' | 'black', moves: string): Chapter {
  const parsed = parseChapterFile(`[Orientation "${side}"]\n[ChapterName "${cid}"]\n\n${moves} *\n`, cid);
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.chapter;
}

const REP = 'Rep00001';
const ix = indexStudies([
  {
    sid: REP,
    kind: 'repertoire',
    chapters: [
      chapter('Black', 'black', '1. e4 e6 2. d4 d5 3. e5 (3. Nc3 Bb4) 3... c5 4. c3 Nc6 5. Nf3 (5. dxc5 Bxc5) 5... Qb6 6. Bd3 cxd4 7. cxd4 Bd7'),
      // The other side's chapter holds the same positions, and some of its own.
      chapter('White', 'white', '1. e4 e6 2. d4 d5 3. e5 c5 4. c3 Nc6 5. Nf3 Bd7 (5... a6 6. Bd3) (5... Qb6 6. Bd3 cxd4 7. cxd4 Bd7)'),
    ],
  },
]);
const inBlack = (cid: string) => cid === 'Black';

function after(sans: string) {
  const pos = Chess.default();
  for (const san of sans.split(' ')) pos.play(parseSan(pos, san)!);
  return positionKeyOf(pos);
}

const KEY = (i: Idea) => positionKey(i.fen);

test('the positions a checklist line covers: its lead-up, everything below it, the end itself, by the side’s chapters only', () => {
  // The line ends at 4. c3: the chain card is on its way in, the queen and trap cards are below.
  const c3 = branchPositions(ix, REP, after('e4 e6 d4 d5 e5 c5 c3'), inBlack);
  for (const idea of [chain!, queen!, trap!]) assert.ok(c3.has(KEY(idea)), idea.cid);
  // The start is its lead-up, and so is the position at the end (a leaf has no move from it).
  assert.ok(c3.has(positionKeyOf(Chess.default())));
  assert.ok(c3.has(after('e4 e6 d4 d5 e5 c5 c3')));
  // 3. Nc3 is another branch: not on this line's lines.
  assert.ok(!c3.has(after('e4 e6 d4 d5 Nc3')));
  // Ending in 5. Nf3 Qb6 6. Bd3: the queen card (before 5... Qb6) is its lead-up, the trap (after 7. cxd4) below.
  const bd3 = branchPositions(ix, REP, after('e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 Bd3'), inBlack);
  assert.ok(bd3.has(KEY(queen!)) && bd3.has(KEY(trap!)) && bd3.has(KEY(chain!)));
  // Ending in 7... Bd7 (a leaf): everything on the way in.
  assert.ok(branchPositions(ix, REP, after('e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 Bd3 cxd4 cxd4 Bd7'), inBlack).has(KEY(trap!)));
});

test('another line’s positions, and the other side’s chapters, are not on the line', () => {
  // 5. dxc5 is a branch of Black's chapter: it never reaches the queen's or trap's positions below it.
  const dxc5 = branchPositions(ix, REP, after('e4 e6 d4 d5 e5 c5 c3 Nc6 dxc5'), inBlack);
  assert.ok(dxc5.has(KEY(chain!)), 'its lead-up');
  assert.ok(!dxc5.has(KEY(trap!)) && !dxc5.has(KEY(queen!)));
  // A position only the white chapter reaches (5... a6) is on a white line and on none of Black's.
  const a6 = after('e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 a6');
  assert.ok(branchPositions(ix, REP, a6, (cid) => cid === 'White').size > 0);
  assert.equal(branchPositions(ix, REP, a6, inBlack).size, 0);
  // Another study has none of it.
  assert.equal(branchPositions(ix, 'Other001', after('e4 e6'), inBlack).size, 0);
});

test('the cards on a line: the deck’s cards with a position among them, a rule’s pool by any of its positions', () => {
  const rules = deckRules(RULES);
  const [rule] = RULES.map((c) => readIdea(SID, c, rules)) as Idea[];
  const pooled = poolOf(rule!, [queen!, trap!]);
  const deck = [chain!, queen!, trap!, pooled].filter((x, i, a) => a.findIndex((y) => y.card === x.card) === i);
  const trapOnly = branchPositions(ix, REP, after('e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 Bd3 cxd4'), inBlack);
  assert.deepEqual(ideasOn(deck, trapOnly).map((i) => i.cid), [chain!.cid, queen!.cid, trap!.cid, rule!.cid].filter((c) => deck.some((d) => d.cid === c)), 'the lead-up and the position below; the pool by its trap position');
  // Off the line: the 3. Nc3 branch has none of the cards.
  assert.deepEqual(ideasOn(deck, branchPositions(ix, REP, after('e4 e6 d4 d5 Nc3 Bb4'), inBlack)), [], 'the 3. Nc3 branch holds none of the cards');
  assert.deepEqual(ideasOn(deck, new Set()), []);
});

test('a rule’s review on a line is asked where the rule holds on it, not at another position of its pool', () => {
  const rules = deckRules(RULES);
  const [rule] = RULES.map((c) => readIdea(SID, c, rules)) as Idea[];
  const pooled = poolOf(rule!, [queen!, trap!]);
  const here = new Set([KEY(trap!)]);
  for (let reviews = 0; reviews < 6; reviews++) assert.equal(KEY(drawOn(pooled, reviews, here)), KEY(trap!), `review ${reviews}`);
  // Two of its positions on the line: both come round.
  const two = new Set([KEY(trap!), KEY(queen!)]);
  assert.deepEqual(new Set([0, 1, 2, 3].map((r) => KEY(drawOn(pooled, r, two)))), two);
  // A card with no pool is itself; a pool with none of its positions on the line is drawn as ever.
  assert.equal(drawOn(chain!, 3, here), chain);
  assert.ok(pooled.pool!.includes(drawOn(pooled, 1, new Set())));
});

test('the progress: cards reviewed, never reviewed, and due today', () => {
  const day = { start: Date.UTC(2026, 11, 8, 23), end: Date.UTC(2026, 11, 8, 23) + DAY };
  const state = (due: number): CardState => ({ card: { ...newCard(), state: State.review, stability: 3, difficulty: 5, reps: 1, lastReview: due - 3 * DAY, due }, suspended: false, reviews: 1 });
  const states = new Map<string, CardState>([
    [ideaCard(SID, chain!.cid), state(day.start - DAY)],
    [ideaCard(SID, queen!.cid), state(day.start + 5 * DAY)],
  ]);
  assert.deepEqual(ideaProgress([chain!, queen!, trap!], states, day), { cards: 3, learned: 2, toLearn: 1, due: 1 });
  assert.deepEqual(ideaProgress([], states, day), { cards: 0, learned: 0, toLearn: 0, due: 0 });
});

test('the deck of enrolled cards still reads as a deck here (a smoke test of the helpers together)', () => {
  const enrolled = new Set([ideaCard(SID, chain!.cid), ideaCard(SID, trap!.cid)]);
  const deck = ideaDeck(enrolled, [{ sid: SID, chapters: DECK }]);
  const on = ideasOn(deck, branchPositions(ix, REP, after('e4 e6 d4 d5 e5 c5 c3'), inBlack));
  assert.deepEqual(on.map((i) => i.cid), [chain!.cid, trap!.cid]);
});
