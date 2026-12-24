// What a comment shows against what is drilled (PLAN.md §5.324): the positions of 2026-12-23 that no check named, as they
// stood in the owner's 1. Nc3 repertoire.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { drilledAndShown, otherThanDrilled } from '../../../scripts/audit/shown.ts';
import { wordFindings } from '../../../scripts/audit/words.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import type { Chapter } from '../../../src/core/study/model.ts';

function chapter(movetext: string, id = 'chMain01'): Chapter {
  const p = parseChapterFile(`[Event "x"]\n[ChapterName "${id}"]\n[Orientation "white"]\n\n${movetext} *\n`, id);
  if (!p.ok) throw new Error(p.reason);
  return p.chapter;
}
const whole = (...c: Chapter[]) => drilledAndShown(c).whole.map((d) => d.text);
const other = (...c: Chapter[]) => otherThanDrilled(c).map((o) => `${o.kind}: ${o.shown} for ${o.drilled.join('/')}`);

test('a clickable line drilled whole below its move is named, one that goes on past it only counted', () => {
  // 1. Nc3 e6 2. d4 d6 3. e4 Be7 4. Bd3: 4... Nd7 5. f4 is drilled, the other two are not.
  const e6 = chapter('1. Nc3 e6 2. d4 d6 3. e4 Be7 4. Bd3 {(4... Nd7 5. f4) (4... Bd7 5. f4) (4... a6 5. f4)} Nd7 5. f4');
  assert.deepEqual(whole(e6), ['(4... Nd7 5. f4)']);
  const found = drilledAndShown([e6]).whole[0]!;
  assert.deepEqual([found.line, found.index], ['1. Nc3 e6 2. d4 d6 3. e4 Be7 4. Bd3', 0]);
  // A longer one, whole; a line one move longer than the drilled ones shows something they do not.
  const c5 = chapter('1. Nc3 d5 2. d4 c5 3. e4 e6 4. exd5 exd5 5. Bb5+ Nc6 6. dxc5 {(6... Bxc5 7. Qxd5 Qe7+ 8. Nge2) (6... Bxc5 7. Qxd5 Qe7+ 8. Nge2 Be6)} Bxc5 7. Qxd5 Qe7+ 8. Nge2');
  const both = drilledAndShown([c5]);
  assert.deepEqual([both.whole.map((d) => d.text), both.further.map((d) => d.text)], [['(6... Bxc5 7. Qxd5 Qe7+ 8. Nge2)'], ['(6... Bxc5 7. Qxd5 Qe7+ 8. Nge2 Be6)']]);
});

test('a line beside the commented move is read there: his alternative 8. h4 beside "8. h4?!"', () => {
  const at = '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 Nc6 6. O-O-O a6 7. g4 h6';
  const c = chapter(`${at} 8. Nge2 {Not the usual move, but a useful one. While h4 is playable, we'd have to find some difficult moves: (8. h4?! e5 9. g5 Bg4 10. Qg2).} (8. h4 e5 9. g5 Bg4 10. Qg2) 8... b5 9. h4`);
  assert.deepEqual(whole(c), ['(8. h4?! e5 9. g5 Bg4 10. Qg2)']);
  assert.deepEqual(other(c), ['marked: h4?! for Nge2/h4']);
  // The mark alone is a fault too, where the line is not drilled to its end; with no 8. h4 drilled there is none.
  assert.deepEqual(other(chapter(`${at} 8. Nge2 {(8. h4?! e5 9. g5 Bg4 10. Qg2)} (8. h4 b5 9. g5) 8... b5 9. h4`)), ['marked: h4?! for Nge2/h4']);
  assert.deepEqual(other(chapter(`${at} 8. Nge2 {(8. h4?! e5 9. g5 Bg4 10. Qg2)} b5 9. h4`)), []);
});

test('another move than the drilled one, in a line and in words, in the same tree', () => {
  const c = chapter('1. Nc3 d5 2. d4 Nf6 3. Bf4 a6 4. e3 c5 5. dxc5 Nc6 6. a3 e5 7. Bg5 d4 8. Na4 Qa5+ 9. c3 {Against ...Ne4, b4 hits the queen at once, then cxd4; Bh4 fails both times. (9... Ne4 10. b4 Qc7 11. Bh4? Be7 12. Bxe7)} dxc3 (9... Ne4 10. exd4) 10. b4');
  assert.deepEqual(other(c), ['line: b4 for exd4', 'sentence: b4 for exd4']);
  // 1. Nc3 e5: the line stands on Black's move and starts in its place.
  const e5 = chapter('1. Nc3 e5 2. Nf3 Nc6 3. d4 e4 4. Nxe4 d5 5. Ned2 Nf6 6. e3 Bd6 {Same approach applies to Bg4: (6... Bg4 7. Be2 Bd6 8. c4)} (6... Bg4 7. c4) 7. c4');
  assert.deepEqual(other(e5), ['line: Be2 for c4']);
});

test('the drilled move is found by another move order and in another chapter', () => {
  const shown = '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 e6 5. Nf3 h6 6. Bd3 Bxd3 7. cxd3 {(7... Bd6 8. Qb3) (7... c6 8. e4)}';
  const drilled = '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 c6 5. Nf3 h6 6. Bd3 Bxd3 7. cxd3 e6 8. O-O';
  const [f] = otherThanDrilled([chapter(shown), chapter(drilled, 'chOther1')]);
  assert.deepEqual([f?.text, f?.shown, f?.drilled, f?.drilledAt], ['(7... c6 8. e4)', 'e4', ['O-O'], drilled]);
  assert.deepEqual(other(chapter(shown)), []);
});

test('no fault: a branch of a choice, a mistake shown as one, a try beside the drilled move, the answer named before the reply', () => {
  const tree = (comment: string, rest: string) => chapter(`1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 {${comment}} ${rest}`);
  assert.deepEqual(other(tree('(4... a6 5. Nf3 c5 6. a3)', 'a6 5. g4 (5. Nf3)')), []);
  assert.deepEqual(other(tree('(4... a6 5. Bd3?! c5)', 'a6 5. g4')), []);
  assert.deepEqual(other(tree('(4... a6 5. g4 (5. Nf3 c5))', 'a6 5. g4')), []);
  assert.deepEqual(other(tree('Nf3 against ...Bd6, g4 against the rest.', 'Bd6 5. Nf3 (4... a6 5. g4)')), []);
  // Where the commented move was played, another first move is a comparison he sees; after an opponent's move, "!?" says so.
  assert.deepEqual(other(chapter('1. Nc3 d5 2. d4 {(2. e4 dxe4 3. Nxe4)} Nf6 3. Bf4')), []);
  assert.deepEqual(other(chapter('1. Nc3 d5 2. d4 Nf6 {(3. Bg5!? Nbd7 4. Nf3)} 3. Bf4')), []);
  // A sentence with another move's number speaks of a later position, and a comment with no line there says nothing.
  assert.deepEqual(other(tree('Against 6... a6, Nf3.', 'a6 5. g4')), []);
  assert.deepEqual(other(tree('Against ...a6, Nf3.', 'a6 5. g4')), ['sentence: Nf3 for g4']);
});

/* ------------------------------------------------------------------ what the words say (words.ts) */

const words = (...c: Chapter[]) => wordFindings(c).map((w) => `${w.kind}: ${w.text}`);

test('a piece named by a square it does not stand on, and what "only" says of a square', () => {
  const g6 = '1. Nc3 d5 2. d4 Bf5 3. f3 Nf6 4. g4 Bg6 5. g5 Ng8 6. h4 h6 7. e4';
  // The bishop on g6 looks at e4 too; with a pawn on f5 or the bishop at home the sentence is true.
  assert.deepEqual(words(chapter(`${g6} {The knight went back to g8, so only the d5-pawn hits e4: e4 now.}`)), ['hits: only the d5-pawn hits e4']);
  assert.deepEqual(words(chapter('1. Nc3 d5 2. d4 g6 3. e4 {Only the d5-pawn can hit e4, so only the d5-pawn can hit e4.}')), []);
  const h4 = '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 c5 5. Nb5 Na6 6. c3 Bd7 7. a4 Be7 8. Bd3 c4 9. Bb1 O-O 10. h4';
  assert.deepEqual(words(chapter(`${h4} {Next Qc2, lining up with the bishop on h7, then g4 and g5. (10... Qb6 11. Qc2)}`)), ['piece: bishop on h7']);
  assert.deepEqual(words(chapter(`${h4} {Next Qc2, lining up with the bishop on b1; the b5-knight hits c7, the h7-pawn is the target.}`)), []);
  assert.deepEqual(words(chapter(`${h4} {The b1-bishop hits g7.}`)), ['hits: b1-bishop hits g7']);
});

test('a move said to answer every reply, where the study drills another answer to one it does not name', () => {
  const at = '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 a6 5. g4';
  const tree = (comment: string) => chapter(`${at} {${comment}} h6 (5... c5 6. g5) (5... Bd6 6. Qf3) 6. h4`);
  assert.deepEqual(words(tree('g5 next, as against everything. Qf3 first against ...Bd6.')), ['everything: g5 next, as against everything.']);
  assert.match(wordFindings([tree('g5 next, as against everything. Qf3 first against ...Bd6.')])[0]!.why, /h6 is met by h4$/);
  assert.deepEqual(words(tree('h4 first against ...h6, Qf3 against ...Bd6, g5 against everything else.')), []);
});
