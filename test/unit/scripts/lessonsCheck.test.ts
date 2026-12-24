// The lessons' check (PLAN.md §5.304, scripts/lessons/check-lib.ts): which files, the parser's refusals as
// errors, the anchors against the study, the sizes, and each "your move" graded by an engine (a fake one
// here): NOT BEST, CLOSE and NOT WORSE. Idea lessons (§5.311): the cards against the deck, the mistake lines by
// what tempts, and a deck's cards with the lessons that teach each.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { parseLesson, type Lesson } from '../../../src/core/lessons/lesson.ts';
import type { Score } from '../../../src/core/engine/uci.ts';
import { chapterKeys, checkFile, deckCoverage, engineFindings, findingLine, ideaCardFindings, ideaMistakeFindings, lessonFiles, mistakeFrequencyFindings, mistakeLineFindings, mistakesByIdeaRule, repertoireMoves, staticFindings, wrongMovesPlayed, type Search } from '../../../scripts/lessons/check-lib.ts';
import { AFTER_E6, CARD_D4, CARD_D4_TEXT, CARD_E3, CARD_E3_TEXT, DECK_SID, LESSON_LINE, lessonText } from '../../support/lessonFixture.ts';

const chapter = (cid: string, moves: string) => {
  const r = parseChapterFile(`[Event "x"]\n[ChapterName "${cid}"]\n[Orientation "white"]\n\n${moves} *\n`, cid);
  if (!r.ok) throw new Error(r.reason);
  return r.chapter;
};
const own = chapter('Ch1Jobav', LESSON_LINE);
const other = chapter('Ch2Other', '1. Nc3 d5 2. e4');
const lesson = (over: Record<string, unknown> = {}): Lesson => {
  const r = parseLesson(lessonText(over), { sid: 'Rep1Jobv', id: 'bishop-out-first' });
  if (!r.ok) throw new Error(r.errors.join('; '));
  return r.value;
};

test('the lesson files of a checkout, of a study or a lesson', () => {
  const files = new Map([
    ['lessons/Rep1Jobv/a.json', 'A'],
    ['lessons/Rep1Jobv/b.json', 'B'],
    ['lessons/Rep2Othr/c.json', 'C'],
    ['lessons/Rep2Othr/Bad Name.json', 'D'],
    ['puzzles/Rep1Jobv.json', 'E'],
  ]);
  assert.deepEqual(lessonFiles(files.keys(), (p) => files.get(p)).map((f) => f.path), ['lessons/Rep1Jobv/a.json', 'lessons/Rep1Jobv/b.json', 'lessons/Rep2Othr/c.json']);
  assert.deepEqual(lessonFiles(files.keys(), (p) => files.get(p), { study: 'Rep1Jobv', lesson: 'b' }).map((f) => [f.sid, f.id, f.text]), [['Rep1Jobv', 'b', 'B']]);
});

test('the parser’s refusals are errors; the anchors against the study; the sizes', () => {
  const bad = checkFile({ path: 'lessons/Rep1Jobv/bishop-out-first.json', sid: 'Rep1Jobv', id: 'bishop-out-first', text: lessonText({ title: '' }) }, [own]);
  assert.deepEqual(bad.findings, [{ level: 'error', text: 'title must be a text of 1 to 120 characters' }]);
  assert.deepEqual(checkFile({ path: 'x', sid: 'Rep1Jobv', id: 'bishop-out-first', text: lessonText() }, undefined).findings, [{ level: 'error', text: 'study Rep1Jobv is not in the checkout' }]);
  // The fixture: its anchor in its chapter; five steps, one under the six a lesson has.
  assert.deepEqual(staticFindings(lesson(), [own, other]).map(findingLine), ['  WARNING: 5 steps: a lesson has 6 to 15']);
  const afterE4 = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/2N5/PPPP1PPP/R1BQKBNR b KQkq -';
  const nowhere = '8/8/8/8/8/8/8/K6k w - -';
  const texts = staticFindings(lesson({ chapter: 'Ch9Nones', anchors: [afterE4, nowhere] }), [own, other]).map((f) => `${f.level}: ${f.text}`);
  assert.deepEqual(texts.slice(0, 3), [
    'error: chapter Ch9Nones is not in study Rep1Jobv',
    `warning: anchor ${afterE4} is a position of chapter "Ch2Other", not of the lesson's own`,
    `error: anchor ${nowhere} is no position of study Rep1Jobv: the lesson would show under no checklist line`,
  ]);
  const long = lesson({ steps: [{ moves: '1. e4', text: 'x'.repeat(281) }] });
  assert.deepEqual(staticFindings({ ...long, anchors: [AFTER_E6 as never] }, [own]).map((f) => f.text), [
    '1 steps: a lesson has 6 to 15',
    'no "your move" step: a lesson ends with the positions he missed, asked',
    "the text is 281 characters: over 280 it no longer fits under a phone's board",
  ]);
});

test('a lesson over three chapters is marked general; one that a chapter has whole is not (§5.327)', () => {
  const key = (line: string) => [...chapterKeys(chapter('Ch0Whole', line))].at(-1)!;
  const [d5, e5, c5] = ['1. Nc3 d5 2. d4', '1. Nc3 e5 2. Nf3', '1. Nc3 c5 2. d4'].map(key);
  const chapters = [own, chapter('Ch3KnigE', '1. Nc3 e5 2. Nf3 Nc6'), chapter('Ch4SiciC', '1. Nc3 c5 2. d4 cxd4')];
  const across = (over: Record<string, unknown>, of = chapters) => staticFindings(lesson(over), of).filter((f) => /ACROSS|"general"/.test(f.text)).map((f) => `${f.level}: ${f.text}`);
  assert.deepEqual(across({ anchors: [d5, e5, c5] }), ['error: ACROSS CHAPTERS: its anchors lie in 3 chapters (Ch1Jobav, Ch3KnigE, Ch4SiciC) and no one chapter has them all: mark it "general": true, or it stands under the checklist lines of every branch']);
  assert.deepEqual(across({ anchors: [d5, e5, c5], general: true }), []);
  // Two chapters are often one branch in two; a chapter that has every anchor makes it that chapter's, however many share some.
  assert.deepEqual(across({ anchors: [d5, e5] }), []);
  assert.deepEqual(across({ anchors: [d5, e5, c5] }, [...chapters, chapter('Ch5AllOf', '1. Nc3 d5 (1... e5 2. Nf3) (1... c5 2. d4) 2. d4')]), []);
  assert.deepEqual(across({ anchors: [d5], general: true }), ['error: "general", but chapter "Ch1Jobav" has all its anchors: it is a branch\'s lesson, and marked it is on no checklist line']);
});

/** An engine that gives each first move its score (centipawns from White's side). */
function fake(scores: Record<string, number>): Search {
  const line = (uci: string) => ({ pv: [uci], score: { cp: scores[uci]! } as Score });
  return async (_fen, o) => (o.moves ? o.moves.map(line) : Object.keys(scores).sort((a, b) => scores[b]! - scores[a]!).slice(0, o.lines ?? 1).map(line));
}

test('each "your move" graded: the answer against the best, a named wrong move against the answer', async () => {
  // e3 best, g4 far worse: nothing to say.
  let r = await engineFindings(lesson(), fake({ e2e3: 30, g1f3: 25, a2a3: 10, g2g4: -150 }));
  assert.deepEqual(r.findings, []);
  assert.equal(r.graded[0]!.best, 'e3');
  assert.deepEqual(r.graded[0]!.moves.map((m) => [m.san, m.right]), [['e3', true], ['g4', false]]);
  // Another move clearly better: CLOSE; far better: NOT BEST.
  r = await engineFindings(lesson(), fake({ c3b5: 90, e2e3: 30, g1f3: 25, g2g4: -150 }));
  assert.deepEqual(r.findings.map((f) => f.text.split(':')[0]), ['CLOSE']);
  r = await engineFindings(lesson(), fake({ c3b5: 400, e2e3: 30, g1f3: 25, g2g4: -150 }));
  assert.deepEqual(r.findings.map((f) => [f.level, f.step, f.text.split(':')[0]]), [['error', 3, 'NOT BEST']]);
  // The repertoire's own move: taught whatever the engine says, so a warning.
  const rep = repertoireMoves([own]);
  assert.ok(rep.get(AFTER_E6)?.has('e2e3'));
  r = await engineFindings(lesson(), fake({ c3b5: 400, e2e3: 30, g1f3: 25, g2g4: -150 }), rep);
  assert.deepEqual(r.findings.map((f) => [f.level, f.text.split(':')[0]]), [['warning', 'NOT BEST']]);
  assert.match(r.findings[0]!.text, /the repertoire's move/);
  // The wrong move as good as the answer: NOT WORSE.
  r = await engineFindings(lesson(), fake({ e2e3: 30, g2g4: 28, g1f3: 25 }));
  assert.deepEqual(r.findings.map((f) => [f.level, f.text.split(':')[0]]), [['warning', 'NOT WORSE']]);
});

test('mistake lines (§5.306): a move of ours off the repertoire marked, a fresh start after one, a mistake he made twice', () => {
  const rep = repertoireMoves([own]);
  const at = (list: unknown[]) => lesson({ steps: list });
  const texts = (l: Lesson) => mistakeLineFindings(l, rep).map((f) => `${f.level} ${(f.step ?? -1) + 1}: ${f.text.split(':')[0]}`);
  // Unmarked: 4. g4 reads as a move to learn (an error); 5. Qd2 after it is at a position the study lacks.
  assert.deepEqual(texts(at([{ moves: '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6', text: 'x' }, { moves: '4. g4 Nxg4 5. Qd2', text: 'x' }])), ['error 2: NOT THE REPERTOIRE', 'warning 2: OFF THE STUDY']);
  // Marked, and the step after starts afresh: nothing to say. Going on from it unmarked: an error.
  const marked = [{ moves: '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6', text: 'x' }, { moves: '4. g4 Nxg4 5. Qd2', text: 'x', mistake: true }];
  const fresh = { fen: 'rnbqkb1r/ppp2ppp/4pn2/3p4/3P1B2/2N5/PPP1PPPP/R2QKBNR w KQkq - 0 4', text: 'Your move.', ask: { moves: ['e3'] } };
  assert.deepEqual(texts(at([...marked, fresh])), []);
  assert.deepEqual(texts(at([...marked, { text: 'On from there.' }])), ['error 3: goes on from the mistake line before it (4. g4)']);
  // A mistake line of the repertoire's own move: an error.
  assert.deepEqual(texts(at([{ moves: '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6', text: 'x' }, { move: 'e3', text: 'x', mistake: true }, fresh])), ["error 2: the mistake line's move 4. e3 is the repertoire's own move there"]);

  // How often he played it: by the review events' wrong moves at the position, a review counted once; castling read either way.
  const key = AFTER_E6;
  const review = (w: string[]) => ({ event: { k: 'review', card: `r|${key}|e2e3`, g: 1, w } });
  const played = wrongMovesPlayed([review(['g2g4', 'g2g4']), review(['g2g4', 'e1h1']), { event: { k: 'storm', card: `r|${key}|e2e3`, w: ['g2g4'] } }, { event: { k: 'review', card: 'r|x|e2e3', g: 3 } }]);
  assert.deepEqual([...played.get(key)!], [['g2g4', 2], ['e1g1', 1]]);
  const g4 = at([...marked, fresh]);
  assert.deepEqual(mistakeFrequencyFindings(g4, played).map((f) => [f.level, f.step, f.text]), [['note', 1, 'mistake line 4. g4: he played it in 2 reviews']]);
  assert.deepEqual(mistakeFrequencyFindings(g4, wrongMovesPlayed([review(['g2g4'])])).map((f) => [f.level, f.text.split(':')[0]]), [['error', 'ONCE']]);
  assert.deepEqual(mistakeFrequencyFindings(g4, new Map()).map((f) => [f.level, f.text.split(':')[0]]), [['error', 'NEVER']]);
});

// ---- Idea lessons (PLAN.md §5.311)

const deckChapter = (cid: string, text: string) => {
  const r = parseChapterFile(text, cid);
  if (!r.ok) throw new Error(r.reason);
  return r.chapter;
};
const deck = [deckChapter(CARD_E3, CARD_E3_TEXT), deckChapter(CARD_D4, CARD_D4_TEXT), chapter('Over1Ide', '1. Nc3')];
const cardChapter = (sid: string, cid: string) => (sid === DECK_SID ? deck.find((c) => c.id === cid) : undefined);
const E3 = `${DECK_SID}/${CARD_E3}`;
const D4 = `${DECK_SID}/${CARD_D4}`;

test('an idea lesson’s cards: in the checkout, a card each, its position asked with the card’s answer, anchored', () => {
  const keys = chapterKeys(own);
  const texts = (l: Lesson) => ideaCardFindings(l, cardChapter, keys).map((f) => `${f.level}${f.step === undefined ? '' : ` ${f.step + 1}`}: ${f.text}`);
  assert.equal(mistakesByIdeaRule(lesson()), false);
  assert.equal(mistakesByIdeaRule(lesson({ cards: [E3] })), true);
  // The fixture asks the first card's position with its answer, and anchors it: nothing to say.
  assert.deepEqual(texts(lesson({ cards: [E3] })), []);
  // A card the checkout lacks, a chapter that makes no card, a card whose position is never asked.
  assert.deepEqual(texts(lesson({ cards: [`${DECK_SID}/Card9Non`, `${DECK_SID}/Over1Ide`, D4] })), [
    `error: idea card ${DECK_SID}/Card9Non is not in the checkout`,
    `error: ${DECK_SID}/Over1Ide ("Over1Ide") makes no idea card (no IdeaKind header)`,
    `error: card ${D4} ("2. d4 against ...d5"): its position is no "your move" step of the lesson (rnbqkbnr/ppp1pppp/8/3p4/8/2N5/PPPPPPPP/R1BQKBNR w KQkq - 0 2); ask it, or take the card out of cards`,
  ]);
  // Another answer than the card's: an error; the card's and one more: a warning; the position no anchor: a warning.
  const asks = (moves: string[], anchors = [AFTER_E6]) => lesson({ cards: [E3], anchors, steps: [{ moves: '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6', text: 'x' }, { text: 'Your move.', ask: { moves } }] });
  assert.deepEqual(texts(asks(['Nf3'])), [`error 2: card ${E3} ("1. e3 after the bishop is out"): the lesson's answer here is Nf3, the card's e3`]);
  assert.deepEqual(texts(asks(['e3', 'Nf3'])), [`warning 2: card ${E3} ("1. e3 after the bishop is out"): the lesson also takes Nf3, which the card does not (he would be marked wrong on the card)`]);
  assert.deepEqual(texts(asks(['e3'], ['rnbqkbnr/ppp1pppp/8/3p4/8/2N5/PPPPPPPP/R1BQKBNR w KQkq -'])), [`warning: card ${E3} ("1. e3 after the bishop is out"): its position is a position of study Rep1Jobv but no anchor: the lesson would not show on the card's checklist line`]);
});

test('an idea lesson’s mistake lines: a move he played twice, a card’s side line, or one Maia plays; else UNCOMMON', () => {
  const start = { moves: '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6', text: 'x' };
  const fresh = { fen: `${AFTER_E6} 0 4`, text: 'Your move.', ask: { moves: ['e3'] } };
  const withMistake = (move: string, cards = [E3]) => lesson({ cards, steps: [start, { move, text: 'x', mistake: true }, fresh] });
  const texts = (l: Lesson, played = new Map<string, Map<string, number>>(), maia?: (fen: string, uci: string) => number | undefined) => ideaMistakeFindings(l, played, cardChapter, maia).map((f) => `${f.level} ${(f.step ?? -1) + 1}: ${f.text}`);
  // 4. g4: the card shows it as a side line.
  assert.deepEqual(texts(withMistake('g4')), ['note 2: mistake line 4. g4: the card shows it as a side line']);
  // 4. Nb5: no card shows it. He played it twice: fine. Else Maia decides, at 15%.
  assert.deepEqual(texts(withMistake('Nb5'), new Map([[AFTER_E6, new Map([['c3b5', 2]])]])), ['note 2: mistake line 4. Nb5: he played it in 2 reviews']);
  assert.deepEqual(texts(withMistake('Nb5')), ['warning 2: NOT MEASURED: mistake line 4. Nb5 is neither a move he played 2 times nor a card\'s side line; run with --maia to see whether it tempts (15% or more)']);
  const share = (p: number) => (fen: string, uci: string) => (fen === `${AFTER_E6} 0 4` && uci === 'c3b5' ? p : undefined);
  assert.deepEqual(texts(withMistake('Nb5'), new Map(), share(0.15)), ['note 2: mistake line 4. Nb5: Maia plays it 15% of the time']);
  assert.deepEqual(texts(withMistake('Nb5'), new Map([[AFTER_E6, new Map([['c3b5', 1]])]]), share(0.04)), ['error 2: UNCOMMON: mistake line 4. Nb5: he played it once, no card shows it, and Maia plays it 4% of the time (under 15%); leave it to a "your move" step\'s wrong answer']);
  // The side line counts only at its card's own position, and only for a card the lesson names.
  assert.deepEqual(texts(withMistake('g4', [D4]), new Map(), share(0)).map((t) => t.split(':')[1]), [' NOT MEASURED']);
});

test('a deck’s cards and the lessons that teach each: by name, or at its position', () => {
  const miss = lesson();
  const idea = { ...lesson({ cards: [D4] }), id: 'idea-1-d4', anchors: ['8/8/8/8/8/8/8/K6k w - -' as never] };
  assert.deepEqual(deckCoverage(DECK_SID, deck, [miss, idea]), [
    { cid: CARD_E3, name: '1. e3 after the bishop is out', kind: 'placement', named: [], anchored: ['Rep1Jobv/bishop-out-first'] },
    { cid: CARD_D4, name: '2. d4 against ...d5', kind: 'structure', named: ['Rep1Jobv/idea-1-d4'], anchored: [] },
  ]);
  assert.deepEqual(deckCoverage(DECK_SID, deck, []).map((r) => [r.named.length, r.anchored.length]), [[0, 0], [0, 0]]);
});
