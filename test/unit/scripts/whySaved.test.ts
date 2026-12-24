// Notes for saved mistakes (PLAN.md §5.322): the batch file read, the note as the card keeps it, its arrows checked, and claims at a card's position.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commentOf, drawProblems, parseSaved } from '../../../scripts/why/saved.ts';
import { testClaims, textProblems, type Entry } from '../../../scripts/why/claims.ts';
import { play, positionOf, whyStudy } from '../../../scripts/why/study.ts';

const TEXT = `# a remark
@ m|_practice_1_18 | Nf3
note: Nf3 hits e5. After 3. Bc4 Nf6 it is hit in turn.
draw: Gg1f3 Gf3e5 Re5
= hit O e5 Nf3 ; on B e5=p
= notthere
@ nonsense
`;
const FEN = 'rnbqkbnr/pppp1ppp/8/4p3/8/2N5/PPPPPPPP/R1BQKBNR w KQkq - 0 2';

test('a batch: its cards, words, arrows and claims; what can’t be read is named', () => {
  const { notes, problems } = parseSaved(TEXT, 'a.txt');
  assert.equal(notes.length, 1);
  assert.deepEqual(notes[0], { at: 'a.txt:2', card: 'm|_practice_1_18', ours: 'Nf3', text: 'Nf3 hits e5. After 3. Bc4 Nf6 it is hit in turn.', draw: ['Gg1f3', 'Gf3e5', 'Re5'], claims: ['hit O e5 Nf3', 'on B e5=p', 'notthere'] });
  assert.deepEqual(problems, ['a.txt:7: "@ m|<card> | the move" is wanted']);
  assert.equal(commentOf(notes[0]!), 'Nf3 hits e5. After 3. Bc4 Nf6 it is hit in turn. [%csl Re5][%cal Gg1f3,Gf3e5]');
});

test('an arrow starts on a piece, or where an earlier one took it; claims are tested from the card’s position', async () => {
  const note = parseSaved(TEXT, 'a.txt').notes[0]!;
  const start = positionOf(FEN);
  const places = [start, play('Nf3', start)];
  assert.deepEqual(drawProblems(note, places), []);
  assert.deepEqual(drawProblems({ ...note, draw: ['Gf5f6', 'X'] }, places), ['draw: Gf5f6 starts on an empty square', 'draw: X is no arrow or circle']);
  assert.deepEqual(textProblems('note', { text: 'After 2...Nf6 3. Qh6 we are better.', claims: ['x'] }, places), ['note: "2...Nf6 3. Qh6" is not played from here']);
  const entry: Entry = { at: 'a.txt:2', before: '', start, ours: 'Nf3', wrong: [] };
  const search = () => Promise.reject(new Error('no engine here'));
  const got = await testClaims(whyStudy('Study001', []), entry, { san: 'e4' }, ['hit O e5 Nf3', 'on B e5=p', 'on W e4=P', 'hit B e5 Nf3', 'on ~ e7=p,e5=-'], search);
  assert.deepEqual(got.map((v) => v.ok), [true, true, true, false, true]);
});
