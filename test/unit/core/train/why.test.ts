// The file of reasons for wrong moves (PLAN.md §5.322): what is read, what is left out, what is refused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { namesMove, parseWhyFile, sizeOf, winOf } from '../../../../src/core/train/why.ts';
import { whyFor } from '../../../../src/core/train/reason.ts';

// After 1. Nc3 d5: ours is 2. d4; 2. e3 was played.
const KEY = 'rnbqkbnr/ppp1pppp/8/3p4/8/2N5/PPPPPPPP/R1BQKBNR w KQkq -';
const file = (entry: object) => ({ version: 1, study: 'Study001', chapter: 'Chapter1', positions: { [KEY]: entry } });
const read = (o: object | string) => parseWhyFile(typeof o === 'string' ? o : JSON.stringify(o), 'Study001', 'Chapter1');

test('a file of reasons reads for the study and chapter its path names, and no other', () => {
  const good = file({ ours: 'd2d4', for: 'It stops 2...e5.', wrong: { e2e3: { size: 'weaker', line: 'e5 d4 exd4', text: 'It lets 2...e5 come.', then: 'Now 2...e5 loses a pawn.', twin: { line: '1. Nc3 e6 2. e3', text: 'There e5 is not on.' } } } });
  const ok = read(good);
  assert.ok(ok.ok);
  assert.deepEqual(ok.value.problems, []);
  const at = ok.value.positions.get(KEY as never)!;
  assert.equal(at.for, 'It stops 2...e5.');
  const wrong = at.wrong.get('e2e3')!;
  assert.deepEqual(wrong.line, ['e5', 'd4', 'exd4']);
  assert.equal(wrong.twin?.uci, 'e2e3');
  for (const bad of ['{', [], { ...good, version: 2 }, { ...good, study: 'Study002' }, { ...good, chapter: 'Chapter2' }, { ...good, positions: [] }]) assert.equal(read(bad).ok, false, JSON.stringify(bad));
});

test('what cannot be read of an entry is left out and named, the rest kept', () => {
  const problems = (entry: object) => {
    const r = read(file(entry));
    assert.ok(r.ok);
    return r.value.problems.join('\n');
  };
  assert.match(problems({ ours: 'd2d5' }), /ours must be a legal move/);
  assert.match(problems({ ours: 'd2d4', wrong: { d2d4: { size: 'weaker' } } }), /other than ours/);
  assert.match(problems({ ours: 'd2d4', wrong: { e2e3: { size: 'awful' } } }), /size must be/);
  assert.match(problems({ ours: 'd2d4', wrong: { e2e3: { line: 'e4 e5' } } }), /legal moves after it/);
  assert.match(problems({ ours: 'd2d4', wrong: { e2e3: { text: 'Play 2. d4 at once.' } } }), /names our move d4/);
  assert.match(problems({ ours: 'd2d4', wrong: { e2e3: { text: 'x'.repeat(121) } } }), /1 to 120 characters/);
  assert.match(problems({ ours: 'd2d4', wrong: { e2e3: { twin: { line: '1. Nc3 e6 2. e4' } } } }), /end on this move/);
  const kept = read(file({ ours: 'd2d4', wrong: { e2e3: { size: 'weaker', line: 'e4 e5' } } }));
  assert.ok(kept.ok);
  assert.equal(kept.value.positions.get(KEY as never)!.wrong.get('e2e3')!.size, 'weaker');
  // A look-alike's words are read while this position is asked again (§5.338): they don't name our move here either.
  const twin = read(file({ ours: 'd2d4', wrong: { e2e3: { twin: { line: '1. Nc3 e6 2. e3', text: 'There d4 comes later.' } } } }));
  assert.ok(twin.ok);
  assert.match(twin.value.problems.join(), /twin text names our move d4/);
  const { text, line } = twin.value.positions.get(KEY as never)!.wrong.get('e2e3')!.twin!;
  assert.deepEqual([text, line], [undefined, '1. Nc3 e6 2. e3'], 'the look-alike is still asked');
});

test('each other move of ours at a position has its own words', () => {
  const r = read(file({ ours: 'd2d4', for: 'It takes the centre.', others: { e2e4: 'It opens the bishop’s way.', d2d4: 'x', e2e5: 'x' } }));
  assert.ok(r.ok);
  const why = [r.value];
  assert.equal(whyFor(why, KEY as never, 'd2d4'), 'It takes the centre.');
  assert.equal(whyFor(why, KEY as never, 'e2e4'), 'It opens the bishop’s way.');
  assert.equal(whyFor(why, KEY as never, 'g2g3'), undefined);
  assert.match(r.value.problems.join('\n'), /others d2d4: not a legal move other than ours[\s\S]*others e2e5/);
  const alone = read(file({ ours: 'd2d4', others: { e2e4: 'It opens the bishop’s way.' } }));
  assert.equal(alone.ok && alone.value.positions.size, 1);
});

test('a text names our move by its SAN, not by the opponent’s move to the same square', () => {
  assert.equal(namesMove('Then 7...Nxe5 wins it.', 'Nxe5', 'white'), false);
  assert.equal(namesMove('Better is Nxe5+ now.', 'Ne5', 'white'), true);
  assert.equal(namesMove('The knight on e5 is loose.', 'Ne5', 'white'), false);
});

test('with Black, a move with its number and one dot is White’s, and one with three is ours', () => {
  assert.equal(namesMove('Then 7. Nxe5 wins it.', 'Nxe5', 'black'), false);
  assert.equal(namesMove('Then 7. Nxe5 wins it.', 'Nxe5', 'white'), true);
  assert.equal(namesMove('Better is 7...Nxe5 now.', 'Nxe5', 'black'), true);
  assert.equal(namesMove('Better is ...e5 now.', 'e5', 'black'), true);
  assert.equal(namesMove('After 7. d4 Nxe5 it is lost.', 'Nxe5', 'black'), true);
  // After 1. a3: ours is 1...e5; 1...h6 was played.
  const key = 'rnbqkbnr/pppppppp/8/8/8/P7/1PPPPPPP/RNBQKBNR b KQkq -';
  const said = (text: string) => {
    const r = read({ ...file({}), positions: { [key]: { ours: 'e7e5', wrong: { h7h6: { text } } } } });
    assert.ok(r.ok);
    return r.value.problems.join('\n');
  };
  assert.match(said('1...e5 takes the centre.'), /names our move e5/);
  assert.equal(said('It lets White play 2. e4 and 3. e5.'), '');
});

test('how much weaker is a word from the win% lost', () => {
  assert.deepEqual([0, 2, 2.1, 5, 7, 10, 10.1].map(sizeOf), ['good', 'good', 'playable', 'playable', 'weaker', 'weaker', 'mistake']);
  assert.equal(winOf({ cp: 0 }), 50);
  assert.equal(winOf({ mate: -3 }), 0);
});
