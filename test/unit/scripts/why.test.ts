// The reasons' sentences and their claims (PLAN.md §5.322): the batch file read, claims true and false on the
// board and the study, what a sentence may not do, and the numbers' line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeUci } from 'chessops/util';
import { parseSan } from 'chessops/san';
import { entryProblems, parseBatch, testClaims, type SearchFen } from '../../../scripts/why/claims.ts';
import { lostBy, shownLine } from '../../../scripts/why/numbers.ts';
import { play, whyStudy } from '../../../scripts/why/study.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';

const parsed = parseChapterFile('[Orientation "white"]\n\n1. Nc3 d5 2. d4 { Or later: (2... e6 3. e4) } Nf6 3. Bf4 c5 4. e3 *\n', 'Chapter1');
if (!parsed.ok) throw new Error(parsed.reason);
const st = whyStudy('Study001', [parsed.chapter]);
/** Every move worth the same, but 2...e5, which is worse. */
const search: SearchFen = async (_fen, o) => [{ score: { cp: o.moves?.[0] === 'e7e5' ? 300 : 0 }, pv: o.moves ?? ['a7a6'], depth: 1 }] as never;

const BATCH = `# a remark
@ 1. Nc3 d5 | d4
for: The pawn takes the centre.
= on O d4=P ; ours O>Nf6 Bf4
x e3: 2...e5 takes the centre.
= hit W>e5 d4 e5
then: Now 2...e5 loses a pawn.
= gain O O>e5,dxe5 1
twin: 1. Nc3 d5 2. d4 Nf6 3. Bf4 c5 4. e3 | There it guards the d-pawn.
= hit T d4 e3
`;

test('a batch is read with each sentence’s claims, and its claims tested', async () => {
  const { entries, problems } = parseBatch(BATCH, 'one.txt');
  assert.deepEqual(problems, []);
  const e = entries[0]!;
  assert.equal(e.ours, 'd4');
  assert.deepEqual(entryProblems(st, e), []);
  const w = e.wrong[0]!;
  for (const s of [e.for, w.now, w.then, w.twin]) for (const v of await testClaims(st, e, w, s!.claims, search)) assert.ok(v.ok, `${v.claim}: ${v.how}`);
});

test('a claim that is not true, or can’t be read, fails', async () => {
  const e = parseBatch(BATCH, 'one.txt').entries[0]!;
  const w = e.wrong[0]!;
  const verdict = async (claim: string) => (await testClaims(st, e, w, [claim], search))[0]!.ok;
  assert.equal(await verdict('ours O>Nf6 Nf3'), false);
  // A move in a comment's line is ours too.
  assert.equal(await verdict('ours O>e6 e4'), true);
  assert.equal(await verdict('on O d4=p'), false);
  assert.equal(await verdict('legal O>Nxd4'), false);
  assert.equal(await verdict('good O e6'), true);
  assert.equal(await verdict('bad O e5'), true);
  assert.equal(await verdict('loose O>Nf6 d5'), false);
  assert.equal(await verdict('later Bf4 100'), true);
  assert.equal(await verdict('sounds nice'), false);
  // A capture by a piece pinned to its king is none.
  assert.equal(await verdict('loose ~>e4,d5,Nc3,dxe4,d4,e6,a3,Bb4 e4'), false);
});

test('what a sentence may not do', () => {
  const problems = (line: string) => entryProblems(st, parseBatch(`@ 1. Nc3 d5 | d4\n${line}\n= legal W`, 'x').entries[0]!).join('; ');
  assert.match(problems('x e3: Better is 2. d4 at once.'), /names our move/);
  assert.match(problems('x e3: 2...Bg7 comes.'), /is not played from here/);
  assert.match(problems('x e3: It is worth -0.40.'), /a number/);
  assert.match(problems(`x e3: ${'long '.repeat(30)}`), /characters/);
  assert.match(problems('x d4: Ours.'), /the study plays it there/);
  assert.match(problems('x e3: 2...e5 takes the centre.\n= legal W\ntwin: 1. Nc3 d5 2. d4 Nf6 3. Bf4 c5 4. e3 | There it guards d4.'), /twin: it names our move d4/);
  assert.match(entryProblems(st, parseBatch('@ 1. Nc3 d5 | e4', 'x').entries[0]!).join(), /not e4/);
});

test('a study of Black’s: its moves, the words that name them, and what is lost, all from Black’s side', async () => {
  const chapter = parseChapterFile('[Orientation "black"]\n\n1. a3 e5 2. h3 { Or: (2. b3 d5) } d5 3. b4 e4 *\n', 'Chapter1');
  if (!chapter.ok) throw new Error(chapter.reason);
  const black = whyStudy('Study002', [chapter.chapter]);
  const batch = (said: string) => parseBatch(`@ 1. a3 e5 2. h3 | d5\nfor: Now 3. b4 is met by 3...e4.\n= ours O>b4 e4 ; gain O O>c4,dxc4 1 ; later e4 100 ; ours ~>a3,e5,b3 d5\nx a5: ${said}\n= bad B a5`, 'x').entries[0]!;
  assert.deepEqual(entryProblems(black, batch('White takes the centre with 3. d4.')), []);
  assert.match(entryProblems(black, batch('Only 2...d5 takes the centre.')).join(), /names our move/);
  // White's own pawn move to d5 is not ours.
  assert.deepEqual(entryProblems(black, batch('After 3. d4 comes 4. d5.')), []);
  const e = batch('White takes the centre with 3. d4.');
  // Scores are White's: 2...a5 leaves White more.
  const by: SearchFen = async (_fen, o) => [{ score: { cp: o.moves?.[0] === 'a7a5' ? 300 : 0 }, pv: o.moves ?? ['d7d5'], depth: 1 }] as never;
  for (const [s, w] of [[e.for!, undefined], [e.wrong[0]!.now!, e.wrong[0]!]] as const) for (const v of await testClaims(black, e, w, s.claims, by)) assert.ok(v.ok, `${v.claim}: ${v.how}`);
  const won = async (claim: string) => (await testClaims(black, e, undefined, [claim], async () => [{ score: { cp: 300 }, pv: ['d7d5'], depth: 1 }] as never))[0]!.ok;
  assert.equal(await won('win O <=30'), true);
  assert.equal(await won('win O >=60'), false);
});

test('the line shown after a wrong move goes on through captures, and the loss is ours', () => {
  const after = play('1. Nc3 d5 2. e4');
  const pv: string[] = [];
  const pos = after.clone();
  for (const san of ['dxe4', 'Nxe4', 'Qd5', 'd3']) {
    const m = parseSan(pos, san)!;
    pv.push(makeUci(m));
    pos.play(m);
  }
  assert.deepEqual(shownLine(after, pv), ['dxe4', 'Nxe4']);
  const l = (cp: number) => ({ score: { cp }, pv: [], depth: 1 }) as never;
  assert.ok(lostBy(l(100), l(0), 'white') > 8);
  assert.ok(lostBy(l(100), l(0), 'black') < -8);
});
