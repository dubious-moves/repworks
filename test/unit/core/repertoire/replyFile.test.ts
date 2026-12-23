// How often each reply is played (PLAN.md §5.321): `replies/<sid>.json`, written and read back, and what
// is not read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { PositionKey } from '../../../../src/core/chess/positionKey.ts';
import { parseReplyFile, writeReplyFile, type ReplyFile } from '../../../../src/core/repertoire/replyFile.ts';

const A = 'rnbqkbnr/pppppppp/8/8/8/2N5/PPPPPPPP/R1BQKBNR b KQkq -' as PositionKey;
const B = 'rnbqkbnr/ppp1pppp/8/3p4/3P4/2N5/PPP1PPPP/R1BQKBNR b KQkq -' as PositionKey;
const file: ReplyFile = {
  study: 'Study001',
  made: '2026-12-23T20:00:00.000Z',
  ratings: [1600, 1800],
  speeds: ['blitz', 'rapid'],
  positions: new Map([
    [A, new Map([['d5', 0.349], ['e5', 0.211]])],
    [B, new Map([['Nf6', 0.5]])],
  ]),
};
const text = writeReplyFile(file);
const changed = (from: string, to: string) => parseReplyFile(text.replace(from, to));
const errorsOf = (r: ReturnType<typeof parseReplyFile>) => (r.ok ? [] : r.errors);

test('the file is written a line a position and read back as it was', () => {
  assert.equal(
    text,
    [
      '{',
      '  "version": 1,',
      '  "study": "Study001",',
      '  "made": "2026-12-23T20:00:00.000Z",',
      '  "ratings": [1600,1800],',
      '  "speeds": ["blitz","rapid"],',
      '  "positions": {',
      `    "${A}": {"d5":0.349,"e5":0.211},`,
      `    "${B}": {"Nf6":0.5}`,
      '  }',
      '}',
      '',
    ].join('\n'),
  );
  const read = parseReplyFile(text, 'Study001');
  assert.ok(read.ok);
  assert.deepEqual(read.value, file);
  const none = parseReplyFile(writeReplyFile({ ...file, positions: new Map() }), 'Study001');
  assert.ok(none.ok);
  assert.equal(none.value.positions.size, 0);
  // Three figures: a rare reply keeps its size, and the file stays small.
  assert.match(writeReplyFile({ ...file, positions: new Map([[A, new Map([['a5', 0.000123456], ['d5', 0.349149]])]]) }), /\{"a5":0\.000123,"d5":0\.349\}/);
});

test('a file of a newer version, another study, or with anything that is no share is not read', () => {
  assert.deepEqual(errorsOf(parseReplyFile('{')).length, 1);
  assert.deepEqual(errorsOf(parseReplyFile('[]')), ['not a JSON object']);
  assert.deepEqual(errorsOf(changed('"version": 1', '"version": 2')), ['version must be 1, found 2']);
  assert.deepEqual(errorsOf(parseReplyFile(text, 'Study002')), ['says it is study Study001, not Study002']);
  assert.match(errorsOf(changed('0.349', '1.2'))[0]!, /a share from 0 to 1/);
  assert.match(errorsOf(changed('0.349', '-0.1'))[0]!, /a share from 0 to 1/);
  assert.match(errorsOf(changed('0.349', '"0.3"'))[0]!, /a share from 0 to 1/);
  assert.match(errorsOf(changed('"d5"', '"d5; x"'))[0]!, /each reply must be a move/);
  assert.match(errorsOf(changed('0.349', '0.9'))[0]!, /add up to more than 1/);
  assert.match(errorsOf(changed(A, 'not a position'))[0]!, /not a position key/);
  assert.deepEqual(errorsOf(changed('"2026-12-23T20:00:00.000Z"', '"today"')), ['made must be a UTC time']);
  // Castling, a promotion and a check are moves too.
  assert.ok(changed('{"d5":0.349,"e5":0.211}', '{"O-O":0.1,"O-O-O+":0.1,"exd8=Q#":0.1,"N1f3":0.1,"Rae8":0.1}').ok);
});
