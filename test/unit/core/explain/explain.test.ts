// Explain (PLAN.md §5.342): what Claude is told, its answer read and tested sentence by sentence, and the whole run with
// Stockfish, Maia and Claude stood in for. The claims' words have their own tests (test/unit/scripts/why.test.ts); here
// those Explain adds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeFen } from 'chessops/fen';
import type { Position } from 'chessops/chess';
import { engineUci, play, positionClaim, type Searching } from '../../../../src/core/explain/claims.ts';
import { piecesNamed, readAnswer, readShapes, sentenceProblems, sentenceText, type Tested } from '../../../../src/core/explain/answer.ts';
import { FULL, readLimits, spent, usedWords } from '../../../../src/core/explain/limits.ts';
import { engineLine, numberedLine, pageText, SYSTEM } from '../../../../src/core/explain/prompt.ts';
import { explain, NothingHeld, type ExplainPorts, type Step } from '../../../../src/core/explain/run.ts';

/** Blackburne's trap: 4. Nxe5 Qg5. */
const B = play('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4');
const fen = (p: Position) => makeFen(p.toSetup());
const uci = (p: Position, line: string) => {
  const q = p.clone();
  return line.split(' ').map((san) => {
    const u = engineUci(q, san);
    q.play(play(san, q) && parse(q, san));
    return u;
  });
};
function parse(q: Position, san: string) {
  for (const [from, tos] of q.allDests()) for (const to of tos) if (engineUci(q, san) === `${sq(from)}${sq(to)}` || (san.startsWith('O-O') && q.board.getRole(from) === 'king' && Math.abs(from - to) > 1)) return { from, to };
  throw new Error(san);
}
const sq = (n: number) => 'abcdefgh'[n & 7]! + ((n >> 3) + 1);

/** Stockfish stood in for: lines by position, White's centipawns; any other move there 300 worse for the mover, any other position its first move at 0. */
const BOOK: [string, number, string][] = [
  ['', 110, 'Nxd4 exd4 O-O'],
  ['Nxe5', -60, 'Qg5 Bxf7+ Kd8 O-O Qxe5'],
  ['Nxe5 Qg5', -60, 'Bxf7+ Kd8 O-O Qxe5'],
  ['Nxe5 Qg5 Nxf7', -500, 'Qxg2 Rf1 Qxe4+'],
  ['Nxd4', 100, 'exd4 O-O'],
  ['Nxd4 exd4', 100, 'O-O Nf6'],
];
const book = new Map(BOOK.map(([moves, cp, pv]) => [fen(play(moves, B)), { cp, pv: uci(play(moves, B), pv) }]));
const asked: string[] = [];
const search: Searching = async (f, o) => {
  asked.push(`${f}|${o.moves?.join(' ') ?? ''}`);
  const known = book.get(f);
  const white = f.split(' ')[1] === 'w';
  if (o.moves) return [{ score: { cp: known?.pv[0] === o.moves[0] ? known!.cp : (known?.cp ?? 0) + (white ? -300 : 300) }, pv: o.moves }];
  return [{ score: { cp: known?.cp ?? 0 }, pv: known?.pv ?? [] }];
};
const on: Tested = { before: B, good: 'Nxd4', weak: 'Nxe5', side: 'white', search };

const GOOD = { text: 'After 4. Nxe5 Qg5 the queen hits the unguarded knight on e5 and the g2-pawn.', claims: ['hit W>Qg5 e5 Qg5', 'hit W>Qg5 g2 Qg5', 'loose W>Qg5 e5'], line: 'Nxe5 Qg5' };
const PLAIN = { text: '4. Nxd4 takes the knight on d4 first.', claims: ['on B d4=n'], line: 'Nxd4 exd4' };
const read = (...sentences: unknown[]) => readAnswer({ look: [], sentences, draw: [] })!;
const problems = async (s: { text: string; claims: string[]; line: string }) => (await sentenceProblems(read(s).sentences[0]!, on)).join(' | ');

test('nets counts the material once the captures are over; gain counts it where it stands', async () => {
  const at = (p: string) => play(p.split('>')[1] ?? '', p.startsWith('W') ? play('Nxe5', B) : B);
  const claim = async (c: string) => (await positionClaim(c, { at, side: 'white', search }))![0];
  // 4. Nxd4 is a knight up for a moment only: 4...exd4 takes back.
  assert.equal(await claim('gain B B>Nxd4 3'), true);
  assert.equal(await claim('nets B B>Nxd4 3'), false);
  assert.equal(await claim('nets B W 1'), true);
  assert.equal(await positionClaim('ours B Nf3', { at, side: 'white', search }), undefined);
});

test('a sentence that holds has no problem; its line is played and said in numbers', async () => {
  assert.equal(await problems(GOOD), '');
  assert.equal(sentenceText(read(GOOD).sentences[0]!, B), `${GOOD.text} (4. Nxe5 Qg5)`);
  assert.equal(numberedLine(play('Nxe5', B), ['Qg5', 'Nxf7', 'Qxg2']), '4...Qg5 5. Nxf7 Qxg2');
});

test('what a sentence is refused for', async () => {
  const but = (patch: Partial<typeof GOOD>) => problems({ ...GOOD, ...patch });
  assert.match(await but({ claims: [...GOOD.claims, 'pin W f7'] }), /false claim "pin W f7": no pin/);
  assert.match(await but({ claims: [] }), /no claim under it/);
  assert.match(await but({ text: 'The queen hits e5 and h8.' }), /h8 is named, and no claim or line has it/);
  assert.match(await but({ text: 'The bishop on e5 is hit.' }), /no bishop stands on e5/);
  assert.match(await but({ text: 'The knight on e5 is pinned.' }), /"pinned" needs a claim: pin/);
  assert.match(await but({ text: 'Then 4...Qg5 wins a pawn on g2.' }), /needs a claim: nets/);
  assert.match(await but({ text: 'It is 16% worse.' }), /a number that is no move/);
  assert.match(await but({ text: 'Then 9...Qxh1 comes.' }), /is not played from here/);
  assert.match(await but({ text: 'x'.repeat(200) }), /characters/);
  // Its line: an illegal move, and a mistake in it that isn't shown as one.
  assert.match(await but({ line: 'Nxe5 Qg6' }), /Qg6 is not legal after 4. Nxe5/);
  assert.match(await but({ line: 'Nxe5 Qg5 Nxf7 Qxg2' }), /5. Nxf7 is a mistake there .*the best is Bxf7\+/);
  assert.equal(await but({ line: 'Nxe5 Qg5 Nxf7? Qxg2' }), '');
  // A position there is none of.
  assert.match((await sentenceProblems(read(GOOD).sentences[0]!, { ...on, weak: undefined })).join(), /no such position here/);
});

test('pieces named with their square, the answer read, the arrows', () => {
  assert.deepEqual(piecesNamed('The f6-knight and the pawn on g2, a knight on d5 and the e4 pawn').map((p) => `${p.role} ${p.square}`), ['knight f6', 'pawn e4', 'pawn g2', 'knight d5']);
  assert.equal(readAnswer('words'), undefined);
  assert.equal(readAnswer({ text: 'no list' }), undefined);
  assert.deepEqual(readAnswer({ sentences: [{ text: ' ', claims: [] }, { text: 'a  b', claims: ['x', 3], line: '4. Nxe5 Qg5' }] }), { look: [], sentences: [{ text: 'a b', claims: ['x'], line: ['Nxe5', 'Qg5'] }], draw: [] });
  assert.deepEqual(readShapes(['Gf3d4', 'Re5', 'Re4', 'Gh5h6', 'Xa1', 'Gd4d4'], B), [
    { brush: 'green', orig: 'f3', dest: 'd4' },
    { brush: 'red', orig: 'e5' },
    { brush: 'red', orig: 'e4' },
  ]);
});

test('the page: whose move, what is asked, the lines with his material', () => {
  const place = (name: string, pos: Position) => ({ name, pos, lines: [] });
  const page = (patch: object) => pageText({ side: 'white', before: place('B', B), good: { san: 'Nxd4', place: place('O', play('Nxd4', B)) }, weak: { san: 'Nxe5', place: place('W', play('Nxe5', B)) }, ask: 'weak', repertoire: false, lost: 16, you: true, ...patch });
  assert.match(page({}), /^He plays White, and it is his move in B: call him "you"\. He played 4\. Nxe5\. Explain why it is weaker than 4\. Nxd4\. It costs about 16 points/);
  assert.match(page({ you: false }), /call the players White and Black/);
  assert.match(page({ lost: 3 }), /a small difference/);
  assert.match(page({ ask: 'good', repertoire: true }), /Explain why 4\. Nxd4 \(the move of his own repertoire, chosen on purpose\) is the right move/);
  assert.equal(engineLine(B, { score: { cp: 110 }, pv: uci(B, 'Nxd4 exd4 O-O') }, 'white'), '(1.1 pawns, winning chances 60 of 100) 4. Nxd4 [+3] exd4 [0] 5. O-O');
  assert.match(engineLine(B, { score: { mate: -2 }, pv: [] }, 'white'), /mate against him in 2/);
  // It is on Windows' command line with the form.
  assert.ok(SYSTEM.length < 15_000);
});

/** Claude stood in for: its answers in turn; what it was asked. */
function ports(...answers: unknown[]): ExplainPorts & { prompts: string[]; steps: Step[] } {
  const prompts: string[] = [];
  const steps: Step[] = [];
  return {
    prompts,
    steps,
    search,
    likely: async (pos) => (fen(pos) === fen(B) ? [{ san: 'Nxe5', share: 39 }, { san: 'Nxd4', share: 26 }] : undefined),
    claude: async (ask) => (prompts.push(ask.prompt), answers[prompts.length - 1]),
    step: (s) => void steps.push(s),
  };
}
const answer = (...sentences: unknown[]) => ({ look: [], sentences, draw: ['Re5'] });

test('a mistake explained: asked once when every sentence holds, no search twice', async () => {
  asked.length = 0;
  const p = ports(answer(GOOD, PLAIN));
  const r = await explain({ before: B, played: 'Nxe5', you: true }, p);
  assert.deepEqual([r.ask, r.good, r.weak, r.asked, r.refused, r.sentences.length], ['weak', 'Nxd4', 'Nxe5', 1, 0, 2]);
  assert.equal(r.text, `${GOOD.text} (4. Nxe5 Qg5) ${PLAIN.text} (4. Nxd4 exd4)`);
  assert.deepEqual(r.shapes, [{ brush: 'red', orig: 'e5' }]);
  assert.deepEqual(p.steps, ['looking', 'asking', 'testing']);
  assert.match(p.prompts[0]!, /Nxe5 39%, Nxd4 26%/);
  assert.equal(new Set(asked).size, asked.length);
});

test('the best move, with the one that tempts; a move as good as the best; the repertoire’s move is the good one', async () => {
  const best = await explain({ before: B, you: false }, ports(answer(PLAIN)));
  assert.deepEqual([best.ask, best.good, best.weak], ['good', 'Nxd4', 'Nxe5']);
  const played = await explain({ before: B, played: 'Nxd4', you: false }, ports(answer(PLAIN)));
  assert.deepEqual([played.ask, played.good], ['good', 'Nxd4']);
  // His repertoire's 4. Nxe5 is not called weak, whatever Stockfish says.
  const p = ports(answer({ text: '4. Nxe5 takes a pawn.', claims: ['on O e5=N', 'nets B O 1'], line: 'Nxe5' }));
  const own = await explain({ before: B, played: 'Nxe5', own: 'Nxe5', you: true }, p);
  assert.deepEqual([own.ask, own.good, own.weak], ['good', 'Nxe5', undefined]);
  // And it is the one his own move is compared with.
  const against = await explain({ before: B, played: 'Nxe5', own: 'Nxd4', you: true }, ports(answer(PLAIN)));
  assert.deepEqual([against.ask, against.good, against.weak], ['weak', 'Nxd4', 'Nxe5']);
  assert.match(p.prompts[0]!, /his own repertoire, chosen on purpose/);
});

test('Claude looks something up once, and the sentence that fails goes back to it once', async () => {
  const bad = { ...PLAIN, claims: ['on B d4=N'] };
  const p = ports({ look: ['W>Qg5', 'W>Qh3'], sentences: [], draw: [] }, answer(GOOD, bad), answer(GOOD, PLAIN));
  const r = await explain({ before: B, played: 'Nxe5', you: true }, p);
  assert.deepEqual([r.asked, r.refused, r.sentences.length, r.dropped.length], [3, 1, 2, 0]);
  assert.match(p.prompts[1]!, /=== W>Qg5\n/);
  assert.match(p.prompts[1]!, /=== W>Qh3: .*not legal/);
  assert.match(p.prompts[2]!, /sentence 1: passed\n- sentence 2: false claim "on B d4=N": d4 n/);
  assert.deepEqual(p.steps, ['looking', 'asking', 'more', 'asking', 'testing', 'repairing', 'testing']);
});

test('what fails again is left out; a worse second answer is not taken; nothing that holds is said so', async () => {
  const bad = { ...PLAIN, claims: ['on B d4=N'] };
  const r = await explain({ before: B, played: 'Nxe5', you: true }, ports(answer(GOOD, bad), answer(GOOD, bad)));
  assert.deepEqual([r.sentences.length, r.dropped.map((d) => d.problems)], [1, [['false claim "on B d4=N": d4 n']]]);
  const first = await explain({ before: B, played: 'Nxe5', you: true }, ports(answer(GOOD, bad), answer(bad)));
  assert.equal(first.sentences[0]!.text, GOOD.text);
  await assert.rejects(explain({ before: B, played: 'Nxe5', you: true }, ports(answer(bad), answer(bad))), (e) => e instanceof NothingHeld && e.dropped.length === 1);
  await assert.rejects(explain({ before: B, played: 'Nxe5', you: true }, ports('no')), /could not be read/);
  await assert.rejects(explain({ before: play('1. f3 e5 2. g4 Qh4'), you: true }, ports()), /over/);
});

test('the plan’s limits: a full window, or an answer past the plan, and nothing more is asked', () => {
  const now = Date.UTC(2027, 0, 2, 12);
  const soon = now / 1000 + 3600;
  const info = (used: number, over = false) => ({ status: 'allowed', resetsAt: soon, isUsingOverage: over, unifiedWindows: { five_hour: { utilization: used, resetsAt: soon }, seven_day: { utilization: 0.55, resetsAt: soon } } });
  const l = readLimits(info(0.08), undefined, now);
  assert.equal(usedWords(l), 'five-hour limit 8% used, weekly limit 55% used');
  assert.equal(spent(l, now), undefined);
  assert.match(spent(readLimits(info(FULL), l, now), now)!, /five-hour limit is 97% used/);
  assert.equal(spent(readLimits(info(FULL), l, now), now + 3_700_000), undefined);
  const over = readLimits(info(0.5, true), l, now);
  assert.match(spent(over, now)!, /paid extra usage/);
  assert.equal(spent(over, now + 3_700_000), undefined);
  assert.deepEqual(readLimits(undefined, l, now), l);
  assert.equal(usedWords(undefined), '');
  assert.equal(spent(undefined, now), undefined);
});
