// A line found inside one study (PLAN.md §5.210): the owner's own line, typed with and without a
// space after the move numbers; the line itself before another order; the open chapter first; how
// far the study follows a line no chapter reaches; a FEN; what doesn't read as a line.
//
// Controls run on this file (2026-11-24):
// - the line matched by its position only (no walk of the chapter's own moves) → every test but
//   the FEN's (no hit is the line's own, and no partial);
// - `current` ignored → "the open chapter first" and the partial's chapter;
// - typed SAN kept as typed (no makeSan) → "the chapters' spelling".
//
// Runs of moves anywhere in a line (2026-12-12). Controls run on this file:
// - the move number not checked against the ply → "a numbered run" (5. e3 g6 found);
// - the line's own place not left out of the runs → "a Black move first" (1. d4 listed) and "the cap"
//   (60 runs, not 59);
// - check marks compared as written → "the same move" and "check marks and castling".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseChapterFile } from '../../../../src/core/pgn/parse.ts';
import { findLine, readRun, RUN_HITS, sameMove, type LineChapter } from '../../../../src/core/study/findLine.ts';

function chapter(cid: string, name: string, movetext: string, fen?: string): LineChapter {
  const parsed = parseChapterFile(`[Event "Test"]\n[ChapterName "${name}"]\n${fen ? `[FEN "${fen}"]\n[SetUp "1"]\n` : ''}\n${movetext} *\n`, cid);
  if (!parsed.ok) throw new Error(parsed.reason);
  return { cid, name, chapter: parsed.chapter };
}

const STUDY: LineChapter[] = [
  chapter('Other', 'Other order', '1. d4 d5 2. Nc3 Nf6 3. Bf4 c6 4. e3 g6 5. h4'),
  chapter('Jobava', 'Jobava London', '1. Nc3 d5 2. d4 Nf6 (2... c6 3. Bf4) 3. Bf4 c6 (3... e6 4. Nb5) 4. e3 g6 (4... Bf5 5. f3) 5. h4 h5 6. Nf3'),
  chapter('Again', 'Again', '1. Nc3 d5 2. d4 Nf6 3. Bf4 c6 4. e3 g6 5. h4 Bg7'),
  chapter('Check', 'Checks', '1. e4 d5 2. exd5 Qxd5 3. Nc3 Qa5 4. d4 Nf6 5. Nf3 c6 6. Bc4 Bf5 7. Bd2 e6 8. Nd5 Qd8 9. Nxf6+ gxf6 10. O-O'),
];

const brief = (q: string, current?: string) => {
  const r = findLine(STUDY, q, current);
  if (!r) return undefined;
  return { line: r.line, hits: r.hits.map((h) => `${h.how} ${h.cid} @ ${h.line}`), ...(r.partial ? { partial: `${r.partial.cid} @ ${r.partial.line} (${r.partial.moves})` } : {}) };
};

const OWNER = '1. Nc3 d5 2. d4 Nf6 3. Bf4 c6 4. e3 g6 5. h4';

test('the owner’s line, with a space after the numbers or without, or none at all', () => {
  const expected = {
    line: OWNER,
    hits: [`line Jobava @ ${OWNER}`, `line Again @ ${OWNER}`, `position Other @ 1. d4 d5 2. Nc3 Nf6 3. Bf4 c6 4. e3 g6 5. h4`],
  };
  assert.deepEqual(brief(OWNER), expected);
  assert.deepEqual(brief('1.Nc3 d5 2.d4 Nf6 3.Bf4 c6 4.e3 g6 5.h4'), expected);
  assert.deepEqual(brief('Nc3 d5 d4 Nf6 Bf4 c6 e3 g6 h4'), expected);
  assert.deepEqual(brief('  1 .  Nc3   d5 2.d4 Nf6 3...Bf4 c6 4.e3 g6 5.h4 '), expected);
  // Its place is the h4 move, by its path from the start.
  assert.deepEqual(findLine(STUDY, OWNER)!.hits[0]!.path, ['Nc3', 'd5', 'd4', 'Nf6', 'Bf4', 'c6', 'e3', 'g6', 'h4']);
});

test('the line itself before another order', () => {
  // The transposing chapter comes first in the study, and is listed after the line's own.
  assert.deepEqual(brief('1.d4 d5 2.Nc3 Nf6 3.Bf4')!.hits, ['line Other @ 1. d4 d5 2. Nc3 Nf6 3. Bf4', 'position Jobava @ 1. Nc3 d5 2. d4 Nf6 3. Bf4', 'position Again @ 1. Nc3 d5 2. d4 Nf6 3. Bf4']);
  // A side line of a chapter is found as well as its main line.
  assert.deepEqual(brief('1.Nc3 d5 2.d4 Nf6 3.Bf4 c6 4.e3 Bf5 5.f3')!.hits, ['line Jobava @ 1. Nc3 d5 2. d4 Nf6 3. Bf4 c6 4. e3 Bf5 5. f3']);
});

test('the open chapter first', () => {
  assert.deepEqual(brief(OWNER, 'Again')!.hits, [`line Again @ ${OWNER}`, `line Jobava @ ${OWNER}`, `position Other @ 1. d4 d5 2. Nc3 Nf6 3. Bf4 c6 4. e3 g6 5. h4`]);
  assert.deepEqual(brief('1.d4 d5 2.Nc3 Nf6 3.Bf4', 'Again')!.hits[0], 'line Other @ 1. d4 d5 2. Nc3 Nf6 3. Bf4');
});

test('the chapters’ spelling: a check, a needless file, 0-0 and a trailing !', () => {
  const found = 'line Check @ 1. e4 d5 2. exd5 Qxd5 3. Nc3 Qa5 4. d4 Nf6 5. Nf3 c6 6. Bc4 Bf5 7. Bd2 e6 8. Nd5 Qd8 9. Nxf6+ gxf6 10. O-O';
  assert.deepEqual(brief('1.e4 d5 2.exd5 Qxd5 3.Nbc3 Qa5 4.d4 Nf6 5.Ngf3 c6 6.Bc4 Bf5 7.Bd2 e6 8.Nd5 Qd8 9.Nxf6 gxf6 10.0-0!')!.hits, [found]);
  assert.deepEqual(brief('1.e4 d5 2.exd5 Qxd5 3.Nc3 Qa5 4.d4 Nf6 5.Nf3 c6 6.Bc4 Bf5 7.Bd2 e6 8.Nd5 Qd8 9.Nxf6+ gxf6 10.O-O')!.hits, [found]);
});

test('a line no chapter reaches: how far the study follows it', () => {
  assert.deepEqual(brief('1.Nc3 d5 2.d4 Nf6 3.Bf4 c6 4.e3 g6 5.h3'), { line: '1. Nc3 d5 2. d4 Nf6 3. Bf4 c6 4. e3 g6 5. h3', hits: [], partial: 'Jobava @ 1. Nc3 d5 2. d4 Nf6 3. Bf4 c6 4. e3 g6 (8)' });
  // The open chapter first among those that follow it as far.
  assert.equal(findLine(STUDY, '1.Nc3 d5 2.d4 Nf6 3.Bf4 c6 4.e3 g6 5.h3', 'Again')!.partial!.cid, 'Again');
  // Not one move of it: nothing.
  assert.deepEqual(brief('1.c4'), { line: '1. c4', hits: [] });
});

test('a FEN, and what isn’t a line', () => {
  const r = findLine(STUDY, 'rnb1kbnr/ppp1pppp/8/q7/8/2N5/PPPP1PPP/R1BQKBNR w KQkq - 2 4');
  assert.deepEqual(r!.hits.map((h) => `${h.how} ${h.cid} @ ${h.line}`), ['position Check @ 1. e4 d5 2. exd5 Qxd5 3. Nc3 Qa5']);
  assert.equal(findLine(STUDY, 'jobava'), undefined);
  // Moves not legal from the start are read as a run (§5.210, 2026-12-12); at move 1 none is found.
  assert.deepEqual(findLine(STUDY, '1.Nc3 d5 2.Ke2')!.runs, []);
  assert.equal(findLine(STUDY, ''), undefined);
});

const runs = (q: string, current?: string) => findLine(STUDY, q, current)!.runs.map((h) => `${h.cid} @ ${h.before ? `${h.before} ` : ''}[${h.run}]`);

test('reading a run: numbers, a Black move first, numbers that disagree', () => {
  assert.deepEqual(readRun('7. g4 h6 8. Nf3'), { sans: ['g4', 'h6', 'Nf3'], ply: 12, parity: 0, text: '7. g4 h6 8. Nf3' });
  assert.deepEqual(readRun('6... Qd6 7. Qh4'), { sans: ['Qd6', 'Qh4'], ply: 11, parity: 1, text: '6... Qd6 7. Qh4' });
  assert.deepEqual(readRun('6.…Qd6 7.Qh4'), readRun('6... Qd6 7. Qh4'));
  assert.deepEqual(readRun('…Qd6 Qh4'), { sans: ['Qd6', 'Qh4'], parity: 1, text: '... Qd6 Qh4' });
  assert.deepEqual(readRun('g5 Nh5 e4'), { sans: ['g5', 'Nh5', 'e4'], text: 'g5 Nh5 e4' });
  assert.deepEqual(readRun('Qxf4 0-0! g4'), { sans: ['Qxf4', 'O-O', 'g4'], text: 'Qxf4 O-O g4' });
  assert.deepEqual(readRun('10.0-0-0 Kb8'), { sans: ['O-O-O', 'Kb8'], ply: 18, parity: 0, text: '10. O-O-O Kb8' });
  assert.equal(readRun('7. g4 8. Nf3'), undefined);
  assert.equal(readRun('6... Qd6 Qh4 7. Nf3'), undefined);
  assert.equal(readRun('jobava'), undefined);
  assert.equal(readRun(''), undefined);
});

test('the same move: check marks, a needless or missing file, a capture unmarked', () => {
  assert.ok(sameMove('Nxf6', 'Nxf6+'));
  assert.ok(sameMove('Nxf6+', 'Nxf6'));
  assert.ok(sameMove('Nd2', 'Nbd2'));
  assert.ok(sameMove('Ngf3', 'Nf3'));
  assert.ok(sameMove('Nf6', 'Nxf6'));
  assert.ok(sameMove('e8Q', 'e8=Q+'));
  assert.ok(!sameMove('Nbd2', 'Nfd2'));
  assert.ok(!sameMove('d5', 'exd5'));
  assert.ok(!sameMove('Bf4', 'Nf4'));
});

test('a numbered run: found at its own move number only, in every chapter that plays it', () => {
  assert.deepEqual(runs('4. e3 g6 5. h4'), [
    'Other @ 1. d4 d5 2. Nc3 Nf6 3. Bf4 c6 [4. e3 g6 5. h4]',
    'Jobava @ 1. Nc3 d5 2. d4 Nf6 3. Bf4 c6 [4. e3 g6 5. h4]',
    'Again @ 1. Nc3 d5 2. d4 Nf6 3. Bf4 c6 [4. e3 g6 5. h4]',
  ]);
  assert.deepEqual(runs('5. e3 g6'), []);
  // The hit's place: the run's last move, by its path from the start; the full line.
  const hit = findLine(STUDY, '4. e3 g6 5. h4', 'Jobava')!.runs[0]!;
  assert.deepEqual(hit.path, ['Nc3', 'd5', 'd4', 'Nf6', 'Bf4', 'c6', 'e3', 'g6', 'h4']);
  assert.equal(hit.line, OWNER);
  assert.equal(hit.from, 6);
});

test('an unnumbered run: at any move; the open chapter first', () => {
  assert.deepEqual(runs('e3 g6 h4', 'Again'), [
    'Again @ 1. Nc3 d5 2. d4 Nf6 3. Bf4 c6 [4. e3 g6 5. h4]',
    'Other @ 1. d4 d5 2. Nc3 Nf6 3. Bf4 c6 [4. e3 g6 5. h4]',
    'Jobava @ 1. Nc3 d5 2. d4 Nf6 3. Bf4 c6 [4. e3 g6 5. h4]',
  ]);
  // A run whose moves are also legal from the start, where no chapter plays them: the runs alone.
  const r = findLine(STUDY, 'e3 g6')!;
  assert.equal(r.line, '1. e3 g6');
  assert.deepEqual(r.hits, []);
  assert.equal(r.partial, undefined);
  assert.equal(r.runs.length, 3);
});

test('a Black move first, and a run inside a variation', () => {
  assert.deepEqual(runs('3... e6 4. Nb5'), ['Jobava @ 1. Nc3 d5 2. d4 Nf6 3. Bf4 [3... e6 4. Nb5]']);
  assert.deepEqual(runs('…e6 Nb5'), ['Jobava @ 1. Nc3 d5 2. d4 Nf6 3. Bf4 [3... e6 4. Nb5]']);
  // A Black move asked for: not White's same move.
  assert.deepEqual(runs('...d4'), []);
  // White's d4 anywhere but at the line's own place (1. d4 in Other).
  assert.deepEqual(runs('d4', 'Jobava'), ['Jobava @ 1. Nc3 d5 [2. d4]', 'Again @ 1. Nc3 d5 [2. d4]', 'Check @ 1. e4 d5 2. exd5 Qxd5 3. Nc3 Qa5 [4. d4]']);
  // A variation's run that leaves it into the main line's moves after: 4... Bf5 5. f3 only.
  assert.deepEqual(runs('Bf5 f3'), ['Jobava @ 1. Nc3 d5 2. d4 Nf6 3. Bf4 c6 4. e3 [4... Bf5 5. f3]']);
});

test('no hit across a variation boundary', () => {
  // "3. Bf4 c6 (3... e6": c6 and e6 stand side by side in the movetext, but neither follows the other.
  assert.deepEqual(runs('c6 e6'), []);
  // 2. d4 Nf6 (2... c6): Nf6 and c6 are both Black's second move.
  assert.deepEqual(runs('Nf6 c6'), []);
  // The variation's own move then the main line's next: 2... c6 is followed by 3. Bf4, not 3... c6.
  assert.deepEqual(runs('2... c6 3. Bf4 c6'), []);
});

test('check marks and castling, as written or not', () => {
  const expected = ['Check @ 1. e4 d5 2. exd5 Qxd5 3. Nc3 Qa5 4. d4 Nf6 5. Nf3 c6 6. Bc4 Bf5 7. Bd2 e6 8. Nd5 Qd8 [9. Nxf6+ gxf6 10. O-O]'];
  assert.deepEqual(runs('9. Nxf6 gxf6 10. 0-0'), expected);
  assert.deepEqual(runs('Nxf6+ gxf6 O-O'), expected);
  assert.deepEqual(runs('9.Nxf6+ gxf6 10.O-O!'), expected);
});

test('the line first, then the runs; the cap', () => {
  // Moves from the start that the study plays: the line's own places as before, no run repeating them.
  const r = findLine(STUDY, OWNER)!;
  assert.equal(r.hits.length, 3);
  assert.deepEqual(r.runs, []);
  // 60 places that play Nf3 Nf6, the first the line's own: 50 runs listed, 9 counted.
  const cycle = Array.from({ length: 60 }, (_, i) => `${2 * i + 1}. Nf3 Nf6 ${2 * i + 2}. Ng1 Ng8`).join(' ');
  const many = [chapter('Many', 'Many', cycle)];
  const found = findLine(many, 'Nf3 Nf6')!;
  assert.deepEqual(found.hits.map((h) => h.how), ['line']);
  assert.equal(found.runs.length, RUN_HITS);
  assert.equal(found.runsMore, 9);
  assert.equal(found.runs[0]!.run, '3. Nf3 Nf6');
});
