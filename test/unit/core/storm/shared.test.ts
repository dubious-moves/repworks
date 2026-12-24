// The storm's positions shared through the data repo (PLAN.md §5.102): a position as a line and
// back, the device's files by day and part, a merge into what is kept, and the overnight gather's
// explorer window.
//
// Controls run on this code (2026-10-12), each failing exactly the named assertions:
// - `sharedFiles` keeping the positions marked `from` → "the device's files";
// - `mergeShared` taking any Stockfish list over the kept one (no depth compared) → "a merge";
// - `explorerUntil` counting months from 1 (`% 12` without the + 1) → "the explorer's window".
// Controls run on the searches after moves (§5.161, 2026-11-10), each failing exactly the named
// assertions: `positionLine` leaving `after` out → "searches after moves"; `unionAfter` keeping
// ours whatever the depth → "searches after moves merged".
// Controls run on §5.331 (2026-12-24), each failing exactly the named assertions: `positionLine` writing
// version 1 → "a version the older app can't read"; `missingOwn` passing over a position kept as another
// device's → "the positions a rewrite would lose".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { positionKey } from '../../../../src/core/chess/positionKey.ts';
import { classifyPath } from '../../../../src/core/data/layout.ts';
import { explorerUntil, type StoredPosition } from '../../../../src/core/storm/harvest.ts';
import { mergeShared, missingOwn, parsePositionLine, parseSharedFile, positionLine, SHARE_PER_FILE, sharedFiles } from '../../../../src/core/storm/shared.ts';

const FEN = 'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';
const FEN2 = 'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
const DAY = 86_400_000;
const T0 = Date.UTC(2026, 9, 11, 22, 0);

function pos(fen: string, at: number, extra: Partial<StoredPosition> = {}): StoredPosition {
  const key = positionKey(fen);
  return {
    card: 's|' + key,
    key,
    fen,
    side: 'black',
    ply: 3,
    lines: [{ sid: 'S1234567', cid: 'c1234567', path: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'] }],
    names: ['Ruy'],
    arrived: { san: 'Bb5', uci: 'f1b5', before: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3' },
    scored: [
      { u: 'a7a6', s: -20, w: 48 },
      { u: 'g8f6', s: -25 },
    ],
    src: 'cdb',
    depth: 0,
    invented: false,
    unc: null,
    games: 1200,
    at,
    ...extra,
  };
}

test('a position as a line and back: everything but where it came from; a line this version can’t read is counted, not guessed', () => {
  const p = pos(FEN, T0, { maia: [{ elo: 1500, moves: [['a7a6', 0.41]] }], kind: 'hold', unc: { san: 'c3', share: 4, games: 30 } });
  const line = positionLine({ ...p, from: 'AbCd1234' });
  assert.ok(!line.includes('AbCd1234'));
  assert.ok(!line.includes('"card"'));
  assert.deepEqual(parsePositionLine(line), p);
  // The key comes from the FEN, never from the line.
  assert.equal(parsePositionLine(line.replace('"v":2', '"v":2,"key":"x"'))!.key, p.key);
  const { positions, unread } = parseSharedFile([line, '', '{"v":3,"fen":"x"}', 'not json', line.replace('"src":"cdb"', '"src":"lc0"')].join('\n'));
  assert.equal(positions.length, 1);
  assert.equal(unread, 3);
  assert.equal(parsePositionLine(line.replace(FEN, '8/8/8/8/8/8/8/8 w - - 0 1')), null);
});

test("the device's files: its own positions only, by the UTC day each was gathered, in order, a part to every SHARE_PER_FILE", () => {
  const many = Array.from({ length: SHARE_PER_FILE + 1 }, (_, i) => pos(FEN, T0 + DAY + i));
  const files = sharedFiles([pos(FEN2, T0 + 1000), pos(FEN, T0 + 10), pos(FEN, T0 + 20, { from: 'Other123' }), ...many], 'Dev12345');
  assert.deepEqual([...files.keys()], ['storm/Dev12345/2026-10-11.1.jsonl', 'storm/Dev12345/2026-10-12.1.jsonl', 'storm/Dev12345/2026-10-12.2.jsonl']);
  const first = parseSharedFile(files.get('storm/Dev12345/2026-10-11.1.jsonl')!).positions;
  assert.deepEqual(
    first.map((p) => p.at),
    [T0 + 10, T0 + 1000],
  );
  assert.equal(parseSharedFile(files.get('storm/Dev12345/2026-10-12.1.jsonl')!).positions.length, SHARE_PER_FILE);
  assert.equal(parseSharedFile(files.get('storm/Dev12345/2026-10-12.2.jsonl')!).positions.length, 1);
  for (const path of files.keys()) assert.deepEqual(classifyPath(path).kind, 'storm');
  // The same positions, the same text: nothing to push when nothing changed.
  assert.deepEqual(sharedFiles([pos(FEN, T0 + 10), pos(FEN2, T0 + 1000)], 'Dev12345').get('storm/Dev12345/2026-10-11.1.jsonl'), files.get('storm/Dev12345/2026-10-11.1.jsonl'));
});

test("a line's version (§5.331): written as a version the older app can't read, so it takes none in and drops none for them; version 1 read as before", () => {
  const p = pos(FEN, T0);
  const line = positionLine(p);
  assert.equal(JSON.parse(line).v, 2);
  assert.deepEqual(parsePositionLine(line.replace('"v":2', '"v":1')), p);
});

test('the positions a rewrite would lose (§5.331): those in the device’s own files its store lacks, or keeps as another device’s', () => {
  const [a, b] = [pos(FEN, T0), pos(FEN2, T0 + 1)];
  const files = new Map([...sharedFiles([a, b], 'Dev12345'), ...sharedFiles([pos(FEN2, T0)], 'Other123')]);
  const lost = (kept: StoredPosition[]) => missingOwn(files, sharedFiles(kept, 'Dev12345'), new Map(kept.map((p) => [p.card, p])), 'Dev12345').map((p) => p.card);
  assert.deepEqual(lost([a, b]), []);
  assert.deepEqual(lost([a]), [b.card]);
  assert.deepEqual(lost([a, { ...b, from: 'Other123' }]), [b.card]);
  assert.deepEqual(lost([]), [a.card, b.card]);
  // A better list of the same positions changes the text and loses none.
  assert.deepEqual(lost([a, { ...b, src: 'sf', depth: 24 }]), []);
});

test('a merge: one not kept comes in marked; one kept takes a better list and the Maia ratings it lacks, and stays its own', () => {
  const theirs = pos(FEN, T0, { src: 'sf', depth: 24, scored: [{ u: 'g8f6', s: -10 }], maia: [{ elo: 1100, moves: [['a7a6', 0.5]] }] });
  assert.equal(mergeShared(undefined, theirs, 'Other123')!.from, 'Other123');
  const mine = pos(FEN, T0 - 5, { maia: [{ elo: 1500, moves: [['g8f6', 0.3]] }] });
  const m = mergeShared(mine, theirs, 'Other123')!;
  assert.equal(m.from, undefined);
  assert.equal(m.at, T0 - 5);
  assert.deepEqual([m.src, m.depth, m.scored], ['sf', 24, [{ u: 'g8f6', s: -10 }]]);
  assert.deepEqual(
    m.maia!.map((r) => r.elo),
    [1100, 1500],
  );
  // Nothing better and nothing new: no change.
  assert.equal(mergeShared(m, theirs, 'Other123'), null);
  // A shallower Stockfish list, or ChessDB's, never replaces a deeper one.
  const deeper = pos(FEN, T0, { src: 'sf', depth: 26, maia: theirs.maia! });
  assert.equal(mergeShared(deeper, theirs, 'Other123'), null);
  assert.equal(mergeShared(theirs, pos(FEN, T0), 'Other123'), null);
});

test("the explorer's window: months back from now, across a year's turn; none for none back", () => {
  assert.equal(explorerUntil(Date.UTC(2026, 9, 12), 0), undefined);
  assert.equal(explorerUntil(Date.UTC(2026, 9, 12), 4), '2026-06');
  assert.equal(explorerUntil(Date.UTC(2026, 1, 1), 4), '2025-10');
  assert.equal(explorerUntil(Date.UTC(2026, 11, 31), 11), '2026-01');
  assert.equal(explorerUntil(Date.UTC(2026, 9, 12), 48), '2022-10');
});

test('searches after moves (§5.161): written and read back; a line without them reads as before; a malformed one is not guessed', () => {
  const after = [
    { u: 'h7h6', s: 35, d: 20 },
    { u: 'a7a5', s: -12, d: 22 },
  ];
  const p = pos(FEN, T0, { src: 'sf', depth: 24, after });
  const line = positionLine(p);
  assert.deepEqual(parsePositionLine(line), p);
  const { after: _, ...without } = p;
  assert.deepEqual(parsePositionLine(positionLine(without)), without);
  assert.ok(!positionLine(without).includes('"after"'));
  assert.equal(parsePositionLine(line.replace('"d":20', '"d":"20"')), null);
  // An empty list is the same as none.
  assert.deepEqual(parsePositionLine(line.replace(/"after":\[[^\]]*\]/, '"after":[]')), without);
});

test('searches after moves merged: each move’s deeper search, the rest kept; nothing new, no change', () => {
  const mine = pos(FEN, T0, { src: 'sf', depth: 24, after: [{ u: 'h7h6', s: 35, d: 20 }, { u: 'a7a5', s: -12, d: 22 }] });
  const theirs = pos(FEN, T0, { src: 'sf', depth: 24, after: [{ u: 'h7h6', s: 40, d: 21 }, { u: 'a7a5', s: 0, d: 20 }, { u: 'g7g5', s: 300, d: 20 }] });
  const m = mergeShared(mine, theirs, 'Other123')!;
  assert.deepEqual(
    [...m.after!].sort((a, b) => (a.u < b.u ? -1 : 1)),
    [
      { u: 'a7a5', s: -12, d: 22 },
      { u: 'g7g5', s: 300, d: 20 },
      { u: 'h7h6', s: 40, d: 21 },
    ],
  );
  assert.equal(mergeShared(m, theirs, 'Other123'), null);
  assert.equal(mergeShared(m, pos(FEN, T0, { src: 'sf', depth: 24 }), 'Other123'), null);
  // A position not kept here comes in with its searches.
  assert.deepEqual(mergeShared(undefined, theirs, 'Other123')!.after, theirs.after);
});

test('Maia ratings keep their model through a file; a better model\'s rating replaces another device\'s, never the other way (§5.191)', () => {
  const first = { elo: 1500, moves: [['a7a6', 0.4]] as [string, number][] };
  const big = { elo: 1500, moves: [['a7a6', 0.5]] as [string, number][], m: '23m' as const };
  const back = parsePositionLine(positionLine(pos(FEN, T0, { maia: [{ ...big, elo: 1100 }, first] })))!;
  assert.deepEqual(back.maia, [{ ...big, elo: 1100 }, first], 'the mark is written and read; an unmarked rating stays unmarked');
  const mine = pos(FEN, T0, { maia: [first] });
  const upgraded = mergeShared(mine, pos(FEN, T0, { maia: [big] }), 'Other123')!;
  assert.deepEqual(upgraded.maia, [big], 'the same number of ratings, a better one: changed');
  assert.equal(mergeShared(pos(FEN, T0, { maia: [big] }), pos(FEN, T0, { maia: [first] }), 'Other123'), null, 'a worse model\'s rating is not taken');
  assert.equal(mergeShared(mine, pos(FEN, T0, { maia: [{ ...first, moves: [['a7a5', 0.9]] }] }), 'Other123'), null, 'the same model: the local one stands');
});
