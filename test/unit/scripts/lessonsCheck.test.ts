// The lessons' check (PLAN.md §5.304, scripts/lessons/check-lib.ts): which files, the parser's refusals as
// errors, the anchors against the study, the sizes, and each "your move" graded by an engine (a fake one
// here): NOT BEST, CLOSE and NOT WORSE.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { parseLesson, type Lesson } from '../../../src/core/lessons/lesson.ts';
import type { Score } from '../../../src/core/engine/uci.ts';
import { checkFile, engineFindings, findingLine, lessonFiles, mistakeFrequencyFindings, mistakeLineFindings, repertoireMoves, staticFindings, wrongMovesPlayed, type Search } from '../../../scripts/lessons/check-lib.ts';
import { AFTER_E6, LESSON_LINE, lessonText } from '../../support/lessonFixture.ts';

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
