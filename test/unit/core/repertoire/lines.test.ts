// Clickable lines in comments and line jumping (PLAN.md §5.12). The cases were first rebuilt from
// the plan; q_extension's own harness cases (`test/harness.js` at c26242f, "clickable lines in
// training comments") are ported below on the same line and comments, with real positions where
// the harness had stand-in FENs (§5.20).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseChapterFile } from '../../../../src/core/pgn/parse.ts';
import { chapterRef, chapterRefs, cursorAt, firstCursor, foldedTo, lastCursor, lineAsSequence, lineHistory, lineStart, parseCommentLines, playedLines, playLine, sansFromStart, stepComments, stepCursor, switchLine } from '../../../../src/core/repertoire/lines.ts';
import { makeFen } from 'chessops/fen';
import type { Chapter } from '../../../../src/core/study/model.ts';
import { nodeAt, positionAt, positionsTo, startPosition } from '../../../../src/core/study/tree.ts';

function chapter(movetext: string, headers = ''): Chapter {
  const parsed = parseChapterFile(`[Event "Test"]\n${headers}\n${movetext} *\n`, 'Chapter1');
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.chapter;
}

/** The lines of the first comment on the move at `path`, played. */
function linesAt(c: Chapter, path: string[]) {
  const text = nodeAt(c, path)!.comments[0]!;
  return playedLines(text, positionAt(c, path)!, path.length ? positionAt(c, path.slice(0, -1)) : undefined);
}

test('a line at the same ply starts after the commented move', () => {
  const c = chapter('1. e4 c5 2. Nf3 { Main: (2... d6 3. d4 cxd4) }');
  const [line] = linesAt(c, ['e4', 'c5', 'Nf3']);
  assert.deepEqual(line!.sans, ['d6', 'd4', 'cxd4']);
  assert.deepEqual(line!.ucis, ['d7d6', 'd2d4', 'c5d4']);
  assert.equal(line!.positions.length, 4);
});

test('a line before the move replaces it', () => {
  const c = chapter('1. e4 c5 2. Nf3 { Or (2. c3 Nf6 3. e5) }');
  const [line] = linesAt(c, ['e4', 'c5', 'Nf3']);
  assert.deepEqual(line!.sans, ['c3', 'Nf6', 'e5']);
  // Black's move commented, the line at White's next move: after it.
  const q = chapter('1. e4 c5 2. Nf3 d6 { (3. d4 cxd4) }');
  assert.deepEqual(linesAt(q, ['e4', 'c5', 'Nf3', 'd6'])[0]!.sans, ['d4', 'cxd4']);
});

test('where each move is written, and what a line is made of', () => {
  const text = 'Better (7.Bc4!? Qa5 $14 8. 0-0) than (see 5. Nf3), or (2...Nc6 3. Bb5+ a6!).';
  const lines = parseCommentLines(text);
  assert.equal(lines.length, 2);
  const [a, b] = lines;
  assert.deepEqual({ number: a!.number, turn: a!.turn }, { number: 7, turn: 'white' });
  assert.deepEqual(a!.moves.map((m) => m.san), ['Bc4', 'Qa5', 'O-O']);
  // The text of each move: no number, no glyph.
  assert.deepEqual(a!.moves.map((m) => text.slice(m.from, m.to)), ['Bc4', 'Qa5', '0-0']);
  assert.equal(text.slice(a!.from, a!.to), '(7.Bc4!? Qa5 $14 8. 0-0)');
  assert.deepEqual({ number: b!.number, turn: b!.turn }, { number: 2, turn: 'black' });
  assert.deepEqual(b!.moves.map((m) => text.slice(m.from, m.to)), ['Nc6', 'Bb5+', 'a6']);
  assert.deepEqual(b!.moves.map((m) => m.san), ['Nc6', 'Bb5', 'a6']);
});

test('remarks in parentheses stay text', () => {
  for (const text of ['(with braces typed as parens)', '(see 5. Nf3)', '(2)', '(10...)', '(1. is best)', '(1. a4x)', '()', 'no group 1. e4 at all', '(5. Nf3 (6. Nc3))']) {
    const lines = parseCommentLines(text);
    // A group inside a line is read on its own (§5.217): the line, then the one written in it.
    if (text === '(5. Nf3 (6. Nc3))') assert.deepEqual(lines.map((l) => l.moves.map((m) => m.san)), [['Nf3'], ['Nc3']], text);
    else assert.deepEqual(lines, [], text);
  }
});

test('a first move that is illegal: no move to show, and the lines skip it', () => {
  const c = chapter('1. e4 c5 2. Nf3 { (2... Qxh2) then (2... e6 3. d4) and (2... Nc6 3. Bxf7) }');
  const lines = linesAt(c, ['e4', 'c5', 'Nf3']);
  assert.deepEqual(lines.map((l) => l.sans), [[], ['e6', 'd4'], ['Nc6']]);
  assert.deepEqual(firstCursor(lines), { line: 1, ply: 1 });
  assert.equal(cursorAt(lines, 0, 0), undefined);
  // A move past the legal ones is clamped to the last legal one.
  assert.deepEqual(cursorAt(lines, 2, 1), { line: 2, ply: 1 });
});

test('a line is placed by its number and side alone; one that fits neither position is text', () => {
  // (2. d6 3. d4) is numbered for the position before 2. Nf3, so it starts there, where d6 isn't
  // legal: q_extension's clStartFen never looks at the moves. (5. e5) fits neither: text.
  const c = chapter('1. e4 c5 2. Nf3 { (2. d6 3. d4) and (5. e5) }');
  const lines = linesAt(c, ['e4', 'c5', 'Nf3']);
  assert.deepEqual(lines.map((l) => [l.placed, l.sans]), [[true, []], [false, []]]);
  assert.equal(firstCursor(lines), undefined);
  const q = chapter('1. e4 c5 2. Nf3 { (2. d4 cxd4) }');
  assert.deepEqual(linesAt(q, ['e4', 'c5', 'Nf3'])[0]!.sans, ['d4', 'cxd4']);
});

// q_extension's harness: the test study's line as its training walks it, with the comments of the
// live study plus the harness's own (a remark, a line that fits nowhere, illegal moves).
test('q_extension’s harness: the clickable lines of its training line', () => {
  const c = chapter(
    '1. Nf3 d5 { A remark (see the other chapter) and (4. e4 e5) that fits nowhere } 2. c4 d4 3. g3 c5 { Test of clickable line at the same ply: (3... Nc6 4. Bg2 e5 5. d3) } ' +
      '4. b4 cxb4 5. a3 { Test of clickable line before the move: (5... b6 6. Bg2 Bb7 7. axb4) } bxa3 { Illegal on: (6. Bg2 Qxh7 7. Nc3) } ' +
      '6. Bg2 { Either (6... Qa5 7. O-O), (6... Qxh7) or (6... Nc6 7. Qa4) }',
  );
  const line = ['Nf3', 'd5', 'c4', 'd4', 'g3', 'c5', 'b4', 'cxb4', 'a3', 'bxa3', 'Bg2'];
  const at = (n: number) => linesAt(c, line.slice(0, n + 1));
  const fenAfter = (l: ReturnType<typeof at>[number], ply: number) => makeFen(l.positions[ply]!.toSetup());
  // A remark in parentheses and a line that fits neither position stay plain.
  assert.deepEqual(parseCommentLines(nodeAt(c, line.slice(0, 2))!.comments[0]!).length, 1);
  assert.deepEqual(at(1).map((l) => l.placed), [false]);
  // Same ply: the line replaces the commented move (starts before 3... c5).
  const [same] = at(5);
  assert.deepEqual(same!.sans, ['Nc6', 'Bg2', 'e5', 'd3']);
  assert.equal(fenAfter(same!, 4), 'r1bqkbnr/ppp2ppp/2n5/4p3/2Pp4/3P1NP1/PP2PPBP/RNBQK2R b KQkq - 0 5');
  assert.deepEqual(same!.ucis.at(-1), 'd2d3');
  // Before the move: the line continues from the commented position.
  const [before] = at(8);
  assert.deepEqual(before!.sans, ['b6', 'Bg2', 'Bb7', 'axb4']);
  assert.equal(before!.positions[1]!.turn, 'white');
  assert.equal(before!.positions[1]!.fullmoves, 6);
  // Moves from the first illegal one on are not played (struck through in the comment).
  const [illegal] = at(9);
  assert.deepEqual([illegal!.placed, illegal!.sans], [true, ['Bg2']]);
  // On the last move: three lines, the middle one illegal from its first move. → runs on through
  // them, past the one that can't be played, and stays at the end; ← retraces it and leaves.
  const last = at(10);
  assert.deepEqual(last.map((l) => l.sans), [['Qa5', 'O-O'], [], ['Nc6', 'Qa4']]);
  const walk = [firstCursor(last)!];
  for (let i = 0; i < 4; i++) walk.push(stepCursor(last, walk.at(-1)!, 1)!);
  assert.deepEqual(walk, [
    { line: 0, ply: 1 },
    { line: 0, ply: 2 },
    { line: 2, ply: 1 },
    { line: 2, ply: 2 },
    { line: 2, ply: 2 },
  ]);
  const back = [walk[3]!];
  for (let i = 0; i < 3; i++) back.push(stepCursor(last, back.at(-1)!, -1)!);
  assert.deepEqual(back, [
    { line: 2, ply: 2 },
    { line: 2, ply: 1 },
    { line: 0, ply: 2 },
    { line: 0, ply: 1 },
  ]);
  assert.equal(stepCursor(last, { line: 0, ply: 1 }, -1), undefined);
  // A click into the second line also runs back into the first.
  assert.deepEqual(stepCursor(last, cursorAt(last, 2, 0)!, -1), { line: 0, ply: 2 });
});

test('a comment before the first move starts at the chapter’s start, a set-up position too', () => {
  const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
  const c = chapter('{ Try (1... e5 2. Nf3) } 1... c5', `[SetUp "1"]\n[FEN "${fen}"]`);
  const lines = playedLines(c.root.comments[0]!, startPosition(c)!, undefined);
  assert.deepEqual(lines[0]!.sans, ['e5', 'Nf3']);
  const line = parseCommentLines('(1... e5)')[0]!;
  assert.equal(makeFen(lineStart(line, startPosition(c)!, undefined)!.toSetup()), fen);
});

test('line jumping: end to end through a comment’s lines, and out before the first', () => {
  const c = chapter('1. e4 c5 2. Nf3 { (2... d6 3. d4) or (2... Qxh2) or (2... Nc6 3. d4 cxd4) }');
  const lines = linesAt(c, ['e4', 'c5', 'Nf3']);
  const walk = [firstCursor(lines)!];
  for (;;) {
    const next = stepCursor(lines, walk.at(-1)!, 1)!;
    if (next.line === walk.at(-1)!.line && next.ply === walk.at(-1)!.ply) break;
    walk.push(next);
  }
  assert.deepEqual(walk, [
    { line: 0, ply: 1 },
    { line: 0, ply: 2 },
    { line: 2, ply: 1 },
    { line: 2, ply: 2 },
    { line: 2, ply: 3 },
  ]);
  assert.deepEqual(stepCursor(lines, { line: 2, ply: 1 }, -1), { line: 0, ply: 2 });
  assert.equal(stepCursor(lines, { line: 0, ply: 1 }, -1), undefined);
});

test('the Qchess sample: the line in 6... Nbd7’s comment, and the remark before the first move', () => {
  const text = readFileSync(new URL('../../../fixtures/pgn/qchess-sample.pgn', import.meta.url), 'utf8');
  // The file holds several games: the first.
  const parsed = parseChapterFile(text.split(/\n\s*\n(?=\[)/)[0]!, 'Chapter1');
  assert.ok(parsed.ok);
  const c = parsed.chapter;
  assert.deepEqual(parseCommentLines(c.root.comments.join(' ')), []);
  const path = ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6', 'Bg5', 'Nbd7'];
  const lines = linesAt(c, path);
  assert.deepEqual(lines.map((l) => l.sans), [['Bc4', 'Qa5']]);
});

test('playLine stops at the first illegal move', () => {
  const line = parseCommentLines('(1. e4 e5 2. Ke3 Nc6)')[0]!;
  const c = chapter('1. e4');
  assert.deepEqual(playLine(line, startPosition(c)!).sans, ['e4', 'e5']);
});

test('words written in a line are text, and the line goes on at the next move number', () => {
  const text = '( 12.Ng5 Ndf6 taking the e6-pawn under control, as a5 would 13.Nxe6 Bxe6 14.dxe6 d5!)';
  const [line] = parseCommentLines(text);
  assert.ok(line);
  assert.deepEqual({ number: line.number, turn: line.turn }, { number: 12, turn: 'white' });
  // a5 in the words is not a move: the words go on to the next number.
  assert.deepEqual(line.moves.map((m) => m.san), ['Ng5', 'Ndf6', 'Nxe6', 'Bxe6', 'dxe6', 'd5']);
  assert.deepEqual(line.words.map((w) => text.slice(w.from, w.to)), ['taking the e6-pawn under control, as a5 would']);
  // A line still starts with a move; words after the number make a remark.
  assert.deepEqual(parseCommentLines('(1. is best) (1. e4 is best)').map((l) => [l.moves.map((m) => m.san), l.words.length]), [[['e4'], 1]]);
  // Played: the words change nothing.
  const c = chapter('1. e4 e5 { (2. Nf3 Nc6 the main line 3. Bb5) }');
  assert.deepEqual(linesAt(c, ['e4', 'e5'])[0]!.sans, ['Nf3', 'Nc6', 'Bb5']);
});

test('null moves: one side’s plan, move after move', () => {
  const text = '(7.-- Bg7, 8.-- O-O, and 9.-- a5)';
  const [line] = parseCommentLines(text);
  assert.ok(line);
  assert.deepEqual(line.moves.map((m) => m.san), ['--', 'Bg7', '--', 'O-O', '--', 'a5']);
  assert.deepEqual(line.moves.map((m) => text.slice(m.from, m.to)), ['--', 'Bg7', '--', 'O-O', '--', 'a5']);
  assert.deepEqual(line.words.map((w) => text.slice(w.from, w.to)), [',', ', and']);
  // From White's 7th move, Black's moves only.
  const fen = 'rnbqkb1r/pppppp1p/5np1/8/2PP4/2N5/PP2PPPP/R1BQKBNR w KQkq - 0 7';
  const c = chapter('{ (7.-- Bg7, 8.-- O-O, and 9.-- a5) } 7. e4', `[SetUp "1"]\n[FEN "${fen}"]`);
  const [played] = playedLines(c.root.comments[0]!, startPosition(c)!, undefined);
  assert.deepEqual(played!.sans, ['--', 'Bg7', '--', 'O-O', '--', 'a5']);
  assert.deepEqual(played!.ucis.filter((u) => u === '0000').length, 3);
  assert.equal(makeFen(played!.positions.at(-1)!.toSetup()), 'rnbq1rk1/1pppppbp/5np1/p7/2PP4/2N5/PP2PPPP/R1BQKBNR w KQ - 0 10');
  // Stepping passes over the passes: each step a black move, and back out before the first.
  const one = [played!];
  const walk = [firstCursor(one)!];
  for (let i = 0; i < 3; i++) walk.push(stepCursor(one, walk.at(-1)!, 1)!);
  assert.deepEqual(walk.map((c) => c.ply), [2, 4, 6, 6]);
  assert.deepEqual(stepCursor(one, { line: 0, ply: 4 }, -1), { line: 0, ply: 2 });
  assert.equal(stepCursor(one, { line: 0, ply: 2 }, -1), undefined);
  // A pass clicked shows the move after it; one at a line's end is shown.
  assert.deepEqual(cursorAt(one, 0, 2), { line: 0, ply: 4 });
  const end = playedLines('(7... Bg7 --)', startPosition(chapter('{ x } 7. e4', `[SetUp "1"]\n[FEN "${fen.replace(' w ', ' b ')}"]`))!, undefined);
  assert.deepEqual(stepCursor(end, { line: 0, ply: 1 }, 1), { line: 0, ply: 2 });
  // Not out of check: the line stops there.
  const check = chapter('1. e4 e5 2. Qh5 Nc6 3. Qxf7+ { (3... -- Kxf7) }');
  assert.deepEqual(linesAt(check, ['e4', 'e5', 'Qh5', 'Nc6', 'Qxf7+'])[0]!.sans, []);
});

test('↓ ↑ between a comment’s lines, at each line’s first move', () => {
  const c = chapter('1. e4 c5 2. Nf3 { (2... d6 3. d4) or (2... Qxh2) or (2... Nc6 3. d4 cxd4) }');
  const lines = linesAt(c, ['e4', 'c5', 'Nf3']);
  assert.deepEqual(switchLine(lines, { line: 0, ply: 2 }, 1), { line: 2, ply: 1 });
  assert.equal(switchLine(lines, { line: 2, ply: 3 }, 1), undefined);
  assert.deepEqual(switchLine(lines, { line: 2, ply: 3 }, -1), { line: 0, ply: 1 });
  assert.equal(switchLine(lines, { line: 0, ply: 2 }, -1), undefined);
});

test('a move keeps its glyph, written on it or standing after it, and the number printed before it', () => {
  const [line] = parseCommentLines('(7. Bc4! Qa5?! 8. O-O $1 b5 !? 9. Bb3 ?? Words 9... Ne4 $14)');
  assert.deepEqual(line!.moves.map((m) => [m.san, m.glyph ?? '']), [['Bc4', '!'], ['Qa5', '?!'], ['O-O', '!'], ['b5', '!?'], ['Bb3', '??'], ['Ne4', '']]);
  assert.deepEqual(line!.moves.map((m) => (m.printed ? `${m.printed.number}${m.printed.turn === 'white' ? '.' : '...'}` : '')), ['7.', '', '8.', '', '9.', '9...']);
  // A glyph on a move with one already is text; the move's place leaves its glyph out.
  const text = '(3. Bb5+! Bd7 !!)';
  const [b] = parseCommentLines(text);
  assert.deepEqual(b!.moves.map((m) => [text.slice(m.from, m.to), m.glyph ?? '']), [['Bb5+', '!'], ['Bd7', '!!']]);
});

test('lead-in words: a group opening with Or, Not, The quicker… before its first number is a line (§5.175)', () => {
  const text = [
    '(Or 1...Ke4 2.Qaa4+ Ke3 3.Qbb3+ ...)',
    '(Not 3.Rge8 since then 3...Kxe8 wins.)',
    '(Stopping 7.Ra7+ due to 7...Kxa7.)',
    '(The quicker 2.Qae5+ Kf3 3.Qbe2 mate doesn’t follow the method ...)',
    '(And not 4.Kf2? Kd3)',
    '(Instead 5.a4 is a mistake)',
    '(Better, 6.Bb5)',
    '(Also possible is 2.Kd2 Kd7)',
  ].join(' ');
  const lines = parseCommentLines(text);
  assert.deepEqual(
    lines.map((l) => [l.number, l.turn, l.moves.map((m) => m.san)]),
    [
      [1, 'black', ['Ke4', 'Qaa4', 'Ke3', 'Qbb3']],
      [3, 'white', ['Rge8', 'Kxe8']],
      [7, 'white', ['Ra7', 'Kxa7']],
      [2, 'white', ['Qae5', 'Kf3', 'Qbe2']],
      [4, 'white', ['Kf2', 'Kd3']],
      [5, 'white', ['a4']],
      [6, 'white', ['Bb5']],
      [2, 'white', ['Kd2', 'Kd7']],
    ],
  );
  // The moves are where they are written, with no lead-in and no full stop.
  assert.deepEqual(lines[2]!.moves.map((m) => text.slice(m.from, m.to)), ['Ra7+', 'Kxa7']);
  assert.deepEqual(lines[2]!.words.map((w) => text.slice(w.from, w.to)), ['due to', '.']);
  // The group is the whole parenthesis, so it is drawn as one line with its lead-in as text.
  assert.equal(text.slice(lines[0]!.from, lines[0]!.to), '(Or 1...Ke4 2.Qaa4+ Ke3 3.Qbb3+ ...)');
});

test('lead-in words: a remark that merely contains a move stays text', () => {
  for (const text of [
    '(this is not 5. Nf3)',
    '(see 5. Nf3)',
    '(the idea is 5. Nf3)',
    '(Black resigns after 5.Nf3)',
    '(Not a bad idea: 5.Nf3 e5 6.Nc3 Nc6 7.d3)', // "a bad" is not a lead-in
    '(Or maybe the best way is 5.Nf3)', // five lead-in words and "way"
    '(Or something 5.Nf3)',
    '(Or)',
    '(Not 5)',
  ]) assert.deepEqual(parseCommentLines(text), [], text);
  // Without lead-ins (training's quiz) a group opens with its number only, as q_extension reads it.
  assert.deepEqual(parseCommentLines('(Or 1...Ke4 2.Qaa4+) (3.Rg2 Kf3)', false).map((l) => l.moves.map((m) => m.san)), [['Rg2', 'Kf3']]);
});

test('lead-in words: placed by number and side alone, so a remark naming a move of another ply stays text', () => {
  // 2...d6 commented: "Or 2...Nc6" replaces it (before the move's own position is 2...), "Not 5.Bb5" fits neither.
  const c = chapter('1. e4 e5 2. Nf3 d6 { Black could play (Or 2...Nc6 3.Bb5 a6) but (not 5.Bb5) is nonsense. }');
  const lines = linesAt(c, ['e4', 'e5', 'Nf3', 'd6']);
  assert.equal(lines.length, 2);
  assert.equal(lines[0]!.placed, true);
  assert.deepEqual(lines[0]!.sans, ['Nc6', 'Bb5', 'a6']);
  assert.equal(lines[1]!.placed, false);
});

test('show and grade’s lines mode walks every comment’s lines, one comment after another (§5.198)', () => {
  const c = chapter('1. e4 c5 2. Nf3 { First (2... d6 3. d4) } { No moves here } { Second (2... Nc6) and (2... e6) }');
  const path = ['e4', 'c5', 'Nf3'];
  const node = nodeAt(c, path)!;
  const all = node.comments.map((t) => playedLines(t, positionAt(c, path)!, positionAt(c, path.slice(0, -1))));
  assert.deepEqual(lastCursor(all[2]!), { line: 1, ply: 1 });
  assert.equal(lastCursor(all[1]!), undefined);
  const walk = [stepComments(all, undefined, 1)!];
  for (;;) {
    const next = stepComments(all, walk.at(-1), 1);
    if (!next) break;
    walk.push(next);
  }
  assert.deepEqual(walk, [
    { comment: 0, cursor: { line: 0, ply: 1 } },
    { comment: 0, cursor: { line: 0, ply: 2 } },
    { comment: 2, cursor: { line: 0, ply: 1 } },
    { comment: 2, cursor: { line: 1, ply: 1 } },
  ]);
  // Back over the comment with no line to the first comment's last move, and nowhere before its first.
  assert.deepEqual(stepComments(all, walk[2], -1), walk[1]);
  assert.equal(stepComments(all, walk[0], -1), undefined);
  assert.equal(stepComments(all, undefined, -1), undefined);
  assert.equal(stepComments([[]], undefined, 1), undefined);
});

test('a comment line as a sequence: its start and moves, cut at a pass, only with a move of the side to ask (§5.201)', () => {
  const c = chapter('1. e4 c5 2. Nf3 d6 {(3. d4 cxd4 4. Nxd4) (2... e6 3. d4 d5) (3.-- Nf6 4. d4) (3. d4)}');
  const [after, same, pass, one] = linesAt(c, ['e4', 'c5', 'Nf3', 'd6']);
  const afterD6 = makeFen(positionAt(c, ['e4', 'c5', 'Nf3', 'd6'])!.toSetup());
  // Black's drill from White's move: d4 plays first, cxd4 is asked.
  assert.deepEqual(lineAsSequence(after!, 'black'), { fen: afterD6, sans: ['d4', 'cxd4', 'Nxd4'] });
  assert.deepEqual(lineAsSequence(after!, 'white'), { fen: afterD6, sans: ['d4', 'cxd4', 'Nxd4'] });
  // A line replacing the move starts before it.
  assert.deepEqual(lineAsSequence(same!, 'black'), { fen: makeFen(positionAt(c, ['e4', 'c5', 'Nf3'])!.toSetup()), sans: ['e6', 'd4', 'd5'] });
  // A pass ends it: nothing before it here.
  assert.equal(lineAsSequence(pass!, 'white'), undefined);
  // One opponent's move holds nothing to ask; as White, it is the move asked.
  assert.equal(lineAsSequence(one!, 'black'), undefined);
  assert.deepEqual(lineAsSequence(one!, 'white'), { fen: afterD6, sans: ['d4'] });
  assert.equal(lineAsSequence(playLine(after!.line, undefined), 'black'), undefined);
});

test('a line previewed: the positions from the start to its move, through the chapter to where it starts', () => {
  const c = chapter('1. e4 c5 2. Nf3 { (2... d6 3. d4) (2. Nc3 Nc6) }');
  const path = ['e4', 'c5', 'Nf3'];
  const [after, replaces] = linesAt(c, path);
  const to = positionsTo(c, path);
  // After the commented move: its four positions, then the line's.
  const h = lineHistory(after!, 2, to);
  assert.equal(h.length, 6);
  assert.deepEqual(h.slice(0, 4).map((p) => makeFen(p.toSetup())), to.map((p) => makeFen(p.toSetup())));
  assert.equal(makeFen(h[5]!.toSetup()), makeFen(after!.positions[2]!.toSetup()));
  // Replacing it: the chapter's first three, then the line's start and its move.
  const r = lineHistory(replaces!, 1, to);
  assert.equal(r.length, 4);
  assert.equal(makeFen(r[2]!.toSetup()), makeFen(to[2]!.toSetup()));
  // A ply past the legal moves is clamped; a line starting nowhere in `to` is its own.
  assert.equal(lineHistory(after!, 9, to).length, 6);
  assert.equal(lineHistory(after!, 1, []).length, 2);
});

test('a folded line shows its first move, past passes; one of one move folds nothing', () => {
  const [a, b, one, pass] = parseCommentLines('(8... Qxd4 9. Nb5 Qb4+) (Or 3. d4 cxd4) (3. d4) (3. -- Nf6 4. -- g6)');
  assert.equal(foldedTo(a!), 0);
  assert.equal(foldedTo(b!), 0);
  assert.equal(foldedTo(one!), undefined);
  assert.equal(foldedTo(pass!), 1);
  assert.equal(foldedTo(parseCommentLines('(3. -- Nf6)')[0]!), undefined);
});

// Branches written inside a line (PLAN.md §5.217, the owner's choice of 2026-11-27).
test('a group inside a line is its branch: read on its own, placed where the line has its number and side', () => {
  const text = 'Main idea (2... Nc6 3. Bb5 (3. Bc4 Bc5 4. c3) 3... a6 (3... Nf6 4. O-O) 4. Ba4) end';
  const parsed = parseCommentLines(text);
  assert.deepEqual(parsed.map((l) => l.moves.map((m) => m.san)), [['Nc6', 'Bb5', 'a6', 'Ba4'], ['Bc4', 'Bc5', 'c3'], ['Nf6', 'O-O']]);
  // Each branch knows the line it is written in and how many of its moves come before it.
  assert.deepEqual(parsed.map((l) => l.parent), [undefined, { line: 0, after: 2 }, { line: 0, after: 3 }]);
  assert.equal(text.slice(parsed[0]!.from, parsed[0]!.to), '(2... Nc6 3. Bb5 (3. Bc4 Bc5 4. c3) 3... a6 (3... Nf6 4. O-O) 4. Ba4)');
  assert.deepEqual(parsed[0]!.groups.map((g) => text.slice(g.from, g.to)), ['(3. Bc4 Bc5 4. c3)', '(3... Nf6 4. O-O)']);
  // A move's text starts at its printed number.
  assert.deepEqual(parsed[0]!.moves.map((m) => text.slice(m.start, m.to)), ['2... Nc6', '3. Bb5', '3... a6', '4. Ba4']);
  const c = chapter(`1. e4 e5 2. Nf3 { ${text} }`);
  const lines = linesAt(c, ['e4', 'e5', 'Nf3']);
  assert.deepEqual(lines.map((l) => [l.placed, l.sans]), [[true, ['Nc6', 'Bb5', 'a6', 'Ba4']], [true, ['Bc4', 'Bc5', 'c3']], [true, ['Nf6', 'O-O']]]);
  // 3. Bc4 replaces 3. Bb5 (the position after one move of the line), 3... Nf6 replaces 3... a6.
  assert.deepEqual(lines.map((l) => l.parent), [undefined, { line: 0, ply: 1 }, { line: 0, ply: 2 }]);
  assert.deepEqual(lines.map(sansFromStart), [['Nc6', 'Bb5', 'a6', 'Ba4'], ['Nc6', 'Bc4', 'Bc5', 'c3'], ['Nc6', 'Bb5', 'Nf6', 'O-O']]);
  assert.equal(makeFen(lines[2]!.positions[0]!.toSetup()), makeFen(lines[0]!.positions[2]!.toSetup()));
  assert.equal(lines[2]!.lead!.positions.length, 2);
});

test('branches: a remark inside a line is text, a branch of a branch, a continuation, and one that fits nowhere', () => {
  // The remark doesn't end the line, and isn't a line.
  const remark = parseCommentLines('(2... Nc6 (the main move) 3. Bb5 a6)');
  assert.deepEqual(remark.map((l) => l.moves.map((m) => m.san)), [['Nc6', 'Bb5', 'a6']]);
  assert.equal(remark[0]!.groups.length, 1);
  const c = chapter('1. e4 e5 2. Nf3 { (2... Nc6 3. Bb5 (3. Bc4 Bc5 (3... Nf6 4. Ng5) 4. c3) (3... a6 is the main line) (7. Qh5)) }');
  const lines = linesAt(c, ['e4', 'e5', 'Nf3']);
  assert.deepEqual(lines.map((l) => [l.placed, l.sans]), [[true, ['Nc6', 'Bb5']], [true, ['Bc4', 'Bc5', 'c3']], [true, ['Nf6', 'Ng5']], [true, ['a6']], [false, []]]);
  // A branch of a branch leads through both; a group numbered for the move after the line's last goes on from it.
  assert.deepEqual(lines[2]!.parent, { line: 1, ply: 1 });
  assert.deepEqual(sansFromStart(lines[2]!), ['Nc6', 'Bc4', 'Nf6', 'Ng5']);
  assert.deepEqual(lines[3]!.parent, { line: 0, ply: 2 });
  // A branch numbered for a position the line hasn't reached where it is written is no branch;
  // it is then placed as a line of the comment, here at the commented move's position.
  const early = chapter('1. e4 e5 2. Nf3 { (2... Nc6 (3... a6) 3. Bb5) and (2... d6 (2... Nf6 3. Nxe5) 3. d4) }');
  const el = linesAt(early, ['e4', 'e5', 'Nf3']);
  assert.deepEqual(el.map((l) => [l.placed, l.parent, l.sans]), [
    [true, undefined, ['Nc6', 'Bb5']],
    [false, undefined, []],
    [true, undefined, ['d6', 'd4']],
    [true, { line: 2, ply: 0 }, ['Nf6', 'Nxe5']],
  ]);
  // A line in a remark is a line of the comment, as before; unbalanced brackets make no group.
  assert.deepEqual(parseCommentLines('(see also (2... d6 3. d4) here) and (2... Nc6').map((l) => [l.moves.map((m) => m.san), l.parent]), [[['d6', 'd4'], undefined]]);
  assert.deepEqual(parseCommentLines(':) (2... d6) :)').map((l) => l.moves.length), [1]);
});

test('branches: → runs on through them as written, ← from a branch’s first move is the move it left, ↓ ↑ into and out of one', () => {
  const c = chapter('1. e4 e5 2. Nf3 { (2... Nc6 3. Bb5 (3. Bc4 Bc5) (3. d4) 3... a6) (2... d6) }');
  const lines = linesAt(c, ['e4', 'e5', 'Nf3']);
  const walk = [firstCursor(lines)!];
  for (let i = 0; i < 6; i++) walk.push(stepCursor(lines, walk.at(-1)!, 1)!);
  assert.deepEqual(walk.map((x) => `${x.line}:${x.ply}`), ['0:1', '0:2', '0:3', '1:1', '1:2', '2:1', '3:1']);
  // Back from a branch's first move: the move before it in the line it left.
  assert.deepEqual(stepCursor(lines, { line: 1, ply: 1 }, -1), { line: 0, ply: 1 });
  assert.deepEqual(stepCursor(lines, { line: 2, ply: 1 }, -1), { line: 0, ply: 1 });
  // A line of the comment still runs back into the line written before it.
  assert.deepEqual(stepCursor(lines, { line: 3, ply: 1 }, -1), { line: 2, ply: 1 });
  // A branch from a line's start goes back as the line's first move does: out.
  const first = linesAt(chapter('1. e4 e5 2. Nf3 { (2... Nc6 (2... d6 3. d4) 3. Bb5) }'), ['e4', 'e5', 'Nf3']);
  assert.deepEqual(first[1]!.parent, { line: 0, ply: 0 });
  assert.equal(stepCursor(first, { line: 1, ply: 1 }, -1), undefined);
  // ↓ on the move a branch replaces enters it, then the next at the same move; past them, the next line.
  assert.deepEqual(switchLine(lines, { line: 0, ply: 2 }, 1), { line: 1, ply: 1 });
  assert.deepEqual(switchLine(lines, { line: 1, ply: 2 }, 1), { line: 2, ply: 1 });
  assert.deepEqual(switchLine(lines, { line: 0, ply: 3 }, 1), { line: 3, ply: 1 });
  assert.equal(switchLine(lines, { line: 3, ply: 1 }, 1), undefined);
  // ↑ from a branch: the branch before it at the same move, then the move they replace.
  assert.deepEqual(switchLine(lines, { line: 2, ply: 1 }, -1), { line: 1, ply: 1 });
  assert.deepEqual(switchLine(lines, { line: 1, ply: 2 }, -1), { line: 0, ply: 2 });
  // ↑ from a line of the comment: the line before it, not a branch of that one.
  assert.deepEqual(switchLine(lines, { line: 3, ply: 1 }, -1), { line: 0, ply: 1 });
  assert.equal(switchLine(lines, { line: 0, ply: 3 }, -1), undefined);
});

test('branches: the history and the sequence go from the outermost line’s start, and a branch folds with its line', () => {
  const c = chapter('1. e4 e5 2. Nf3 { (2... Nc6 3. Bb5 (3. Bc4 Bc5) 3... a6) (2... d6 (2... Nf6)) (2... f5) }');
  const path = ['e4', 'e5', 'Nf3'];
  const lines = linesAt(c, path);
  const history = lineHistory(lines[1]!, 2, positionsTo(c, path));
  // Start, e4, e5, Nf3, then Nc6, Bc4, Bc5.
  assert.equal(history.length, 7);
  assert.equal(makeFen(history.at(-1)!.toSetup()), makeFen(lines[1]!.positions[2]!.toSetup()));
  assert.equal(makeFen(history[4]!.toSetup()), makeFen(lines[0]!.positions[1]!.toSetup()));
  assert.deepEqual(lineAsSequence(lines[1]!, 'white'), { fen: makeFen(positionAt(c, path)!.toSetup()), sans: ['Nc6', 'Bc4', 'Bc5'] });
  // A line of one move folds when a branch is written after it; one with nothing after it doesn't.
  const parsed = parseCommentLines(nodeAt(c, path)!.comments[0]!);
  assert.deepEqual([foldedTo(parsed[0]!), foldedTo(parsed[2]!), foldedTo(parsed[4]!)], [0, 0, undefined]);
});

test('a chapter reference is a name: its parentheses, numbers and commas are never a line (§5.263)', () => {
  const name = 'Other first moves (1... d5, g6, d6, b6, f5, Nc6)';
  const note = `transposes to 1. e4 e5 2. Nf3 ${chapterRef(name)}`;
  assert.equal(note, 'transposes to 1. e4 e5 2. Nf3 (chapter Other first moves (1... d5, g6, d6, b6, f5, Nc6))', 'a name whose parentheses pair is written as it is');
  assert.deepEqual(parseCommentLines(note), []);
  assert.deepEqual(chapterRefs(note).map((r) => note.slice(r.from, r.to)), ['(chapter Other first moves (1... d5, g6, d6, b6, f5, Nc6))']);
  // A note written before, in the same form, reads the same: and a line beside a reference is read as before.
  const c = chapter('1. e4 c5 2. Nf3 { Main: (2... d6 3. d4 cxd4) or (2... Nc6 3. d4) transposes to 1. e4 c5 2. Nf3 Nc6 (Chapter Side lines (2... Nc6, e6)). }');
  assert.deepEqual(linesAt(c, ['e4', 'c5', 'Nf3']).map((l) => l.sans), [['d6', 'd4', 'cxd4'], ['Nc6', 'd4']]);
  // Inside a line, a reference is a remark of it: the line goes on after it.
  const inside = parseCommentLines('(2... d6 3. d4 (chapter Open (3... cxd4, Nf6)) 3... cxd4)');
  assert.equal(inside.length, 1);
  assert.deepEqual(inside[0]!.moves.map((m) => m.san), ['d6', 'd4', 'cxd4']);
  // Any other remark holding a line keeps it as before: only the word "chapter" opens a reference.
  assert.deepEqual(parseCommentLines('(see the main chapter (2... d6 3. d4))').map((l) => l.moves.map((m) => m.san)), [['d6', 'd4']]);
  // A name whose parentheses don't pair is written with brackets, so the reference is one group.
  assert.equal(chapterRef('Sicilian (2... d6 3. d4'), '(chapter Sicilian [2... d6 3. d4)');
  assert.equal(chapterRef('Main) (1. e4 e5'), '(chapter Main] [1. e4 e5)');
  for (const odd of ['Sicilian (2... d6 3. d4', 'Main) (1. e4 e5', 'A (b) c (d']) assert.deepEqual(parseCommentLines(`transposes to 1. e4 ${chapterRef(odd)} (1... c5 2. Nf3)`).map((l) => l.moves.length), [2], odd);
});
