// Puzzles mined from simulated games (PLAN.md §5.299): the file `puzzles/<sid>.json` read and checked,
// a mined puzzle made ready as a Lichess one is, the scope filter (a chapter's by `chapter`, a
// position's by `anchor`), the one pool with Lichess's puzzles, "what Black threatens" behind its
// setting, and the id space (`sim-` and eight hex, apart from Lichess's ids, in the log's `z|` cards).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyPath, minedPuzzlesPath } from '../../../../src/core/data/layout.ts';
import { validateDataRepo } from '../../../../src/core/data/validate.ts';
import { formatEvent, parseLog } from '../../../../src/core/progress/events.ts';
import { inPlaces, isMinedId, minedReady, parseMinedPuzzles, puzzlePool, type MinedPuzzle } from '../../../../src/core/puzzles/mined.ts';
import type { ReadyPuzzle } from '../../../../src/core/puzzles/puzzles.ts';
import { deleteStudy } from '../../../../src/core/study/manage.ts';
import { stormAnswer } from '../../../../src/core/storm/store.ts';
import { readTree } from '../../../../scripts/read-tree.ts';
import { join } from 'node:path';

/** White mates on the back rank after Black's knight went astray (Ra8#). */
export const WHITE: MinedPuzzle = {
  id: 'sim-0a1b2c3d',
  fen: '6k1/5ppp/8/8/8/8/3n1PPP/R5K1 w - - 1 30',
  moves: ['a1a8'],
  previousFen: '6k1/5ppp/8/8/8/1n6/5PPP/R5K1 b - - 0 29',
  previousMove: 'b3d2',
  rating: 1050,
  themes: ['mate', 'mateIn1', 'oneMove', 'backRankMate'],
  color: 'w',
  anchor: 'rnbqkbnr/pppppppp/8/8/8/2N5/PPPPPPPP/R1BQKBNR b KQkq -',
  chapter: 'Ch1Jobav',
  ply: 58,
};
/** Black threatens the same back-rank mate (Ra1#) after White's king stepped to g1. */
export const BLACK: MinedPuzzle = {
  id: 'sim-4e5f6a7b',
  fen: 'r5k1/5ppp/8/8/8/8/5PPP/6K1 b - - 1 30',
  moves: ['a8a1'],
  previousFen: 'r5k1/5ppp/8/8/8/8/5PPP/7K w - - 0 30',
  previousMove: 'h1g1',
  rating: 1100,
  themes: ['mate', 'mateIn1', 'oneMove', 'backRankMate'],
  color: 'b',
  anchor: 'rnbqkbnr/ppp1pppp/8/3p4/8/2N5/PPPPPPPP/R1BQKBNR w KQkq -',
  chapter: 'Ch1Jobav',
  ply: 59,
};
const fileOf = (puzzles: unknown[], extra: Record<string, unknown> = {}) => JSON.stringify({ version: 1, study: 'Rep1Jobv', batch: 'puzzles-test', puzzles, ...extra });

test('a merged file (§5.302): batch may be a list of names, and each entry may name its own', () => {
  const read = parseMinedPuzzles(fileOf([{ ...WHITE, batch: 'run-2' }, BLACK], { batch: ['run-1', 'run-2'] }), 'Rep1Jobv');
  assert.ok(read.ok);
  assert.deepEqual(read.value.batch, ['run-1', 'run-2']);
  assert.deepEqual(read.value.puzzles.map((p) => p.batch), ['run-2', undefined]);
  assert.deepEqual(read.value.problems, []);
  const errors = (text: string) => {
    const r = parseMinedPuzzles(text, 'Rep1Jobv');
    return r.ok ? r.value.problems : r.errors;
  };
  assert.deepEqual(errors(fileOf([], { batch: [] })), ['batch must be a name or a list of names']);
  assert.deepEqual(errors(fileOf([], { batch: ['run-1', ''] })), ['batch must be a name or a list of names']);
  assert.deepEqual(errors(fileOf([{ ...WHITE, batch: 3 }])), ['puzzles[0]: batch must be a name']);
});

test('the file: both colours read as written; an entry that does not read is left out and named', () => {
  const read = parseMinedPuzzles(fileOf([WHITE, BLACK]), 'Rep1Jobv');
  assert.ok(read.ok);
  assert.deepEqual(read.value.puzzles, [WHITE, BLACK]);
  assert.deepEqual(read.value.problems, []);
  assert.equal(read.value.batch, 'puzzles-test');

  const bad = parseMinedPuzzles(
    fileOf([
      { ...WHITE, id: '0bwf2' },
      { ...WHITE, id: 'sim-XYZ12345' },
      { ...WHITE, color: 'b' },
      { ...WHITE, moves: ['a1a8', 'g8h8'] },
      { ...WHITE, moves: ['e2e4'] },
      { ...WHITE, anchor: 'not a key' },
      { ...WHITE, chapter: 'k2k' },
      { ...WHITE, ply: -1 },
      { ...WHITE, rating: '1050' },
      { ...WHITE, previousMove: undefined },
      'a string',
      WHITE,
      WHITE,
    ]),
  );
  assert.ok(bad.ok);
  assert.deepEqual(bad.value.puzzles, [WHITE]);
  assert.deepEqual(bad.value.problems, [
    'puzzles[0]: id must be sim- and eight hex characters',
    'puzzles[1]: id must be sim- and eight hex characters',
    'puzzles[2]: color "b" is not the side to move in fen',
    'puzzles[3]: moves do not replay from fen',
    'puzzles[4]: moves do not replay from fen',
    'puzzles[5]: anchor must be a position key',
    'puzzles[6]: chapter must be a chapter id',
    'puzzles[7]: ply must be a whole number',
    'puzzles[8]: rating must be a number',
    'puzzles[9]: previousMove must be a UCI move',
    'puzzles[10]: not an object',
    'puzzles[12]: sim-0a1b2c3d again',
  ]);
});

test('the file: one the app cannot read at all is refused whole, with why (never fatal, never rewritten)', () => {
  const errors = (text: string, sid?: string) => {
    const r = parseMinedPuzzles(text, sid);
    return r.ok ? [] : r.errors;
  };
  assert.match(errors('{ not json')[0]!, /^not JSON/);
  assert.deepEqual(errors('[]'), ['not a JSON object']);
  assert.deepEqual(errors(fileOf([], { version: 2 })), ['version must be 1, found 2']);
  assert.deepEqual(errors(fileOf([]), 'Rep2Othr'), ['says it is study Rep1Jobv, not Rep2Othr']);
  assert.deepEqual(errors(fileOf([], { batch: '' })), ['batch must be a name or a list of names']);
  assert.deepEqual(errors(fileOf([], { puzzles: {} })), ['puzzles must be a list']);
});

test('the path: puzzles/<sid>.json is its own kind, deleted with its study', () => {
  assert.equal(minedPuzzlesPath('Rep1Jobv'), 'puzzles/Rep1Jobv.json');
  assert.deepEqual(classifyPath('puzzles/Rep1Jobv.json'), { kind: 'puzzles', sid: 'Rep1Jobv' });
  assert.deepEqual(classifyPath('puzzles/Rep1Jobv.txt'), { kind: 'other' });
  assert.deepEqual(classifyPath('puzzles/x/Rep1Jobv.json'), { kind: 'other' });
  assert.deepEqual([...deleteStudy('Rep1Jobv', ['puzzles/Rep1Jobv.json', 'puzzles/Rep2Othr.json', 'studies/Rep1Jobv/study.json']).keys()].sort(), ['puzzles/Rep1Jobv.json', 'studies/Rep1Jobv/study.json']);
});

test('validate-data: a good file passes; one that does not read is an error; a chapter not in the study is a warning', () => {
  const files = readTree(join(import.meta.dirname, '../../../fixtures/data-repo'));
  const sid = [...files.keys()].map((p) => classifyPath(p)).find((w) => w.kind === 'study')!;
  assert.equal(sid.kind, 'study');
  const s = (sid as { sid: string }).sid;
  const cid = [...files.keys()].map((p) => classifyPath(p)).find((w) => w.kind === 'chapter' && w.sid === s) as { cid: string };
  const good = JSON.stringify({ version: 1, study: s, batch: 'b', puzzles: [{ ...WHITE, chapter: cid.cid }] });
  files.set(minedPuzzlesPath(s), good);
  assert.deepEqual(validateDataRepo(files), { errors: [], warnings: [] });
  files.set(minedPuzzlesPath(s), JSON.stringify({ version: 1, study: s, batch: 'b', puzzles: [WHITE] }));
  assert.deepEqual(
    validateDataRepo(files).warnings.map((w) => w.message),
    [`chapter Ch1Jobav isn't in study ${s}: its puzzles are never dealt`],
  );
  files.set(minedPuzzlesPath(s), JSON.stringify({ version: 1, study: s, batch: 'b', puzzles: [{ ...WHITE, chapter: cid.cid, id: 'zz' }] }));
  assert.deepEqual(validateDataRepo(files).errors.map((e) => e.message), ["puzzles[0]: id must be sim- and eight hex characters: the app leaves the puzzle out"]);
  files.set(minedPuzzlesPath(s), '{');
  assert.match(validateDataRepo(files).errors[0]!.message, /^this version can't read it as mined puzzles \(not JSON/);
});

test('ready: a mined puzzle replays as a Lichess one, solver first; a threat where the chapter’s colour does not solve it', () => {
  const w = minedReady(WHITE, 'Rep1Jobv', 'Jobava simplified', 'white')!;
  assert.equal(w.chapter, 'Rep1Jobv/Ch1Jobav');
  assert.equal(w.anchor, WHITE.anchor);
  assert.equal(w.solver, 'white');
  assert.deepEqual(w.plies.map((p) => p.san), ['Ra8#']);
  assert.equal(w.rating, 1050);
  assert.equal(w.gamePly, 58);
  assert.equal(w.name, 'Jobava simplified');
  assert.equal(w.mined, true);
  assert.equal(w.threat, undefined);
  const b = minedReady(BLACK, 'Rep1Jobv', 'Jobava simplified', 'white')!;
  assert.equal(b.solver, 'black');
  assert.equal(b.threat, true);
  assert.deepEqual(b.plies.map((p) => p.san), ['Ra1#']);
  // In a Black repertoire the same puzzle is the repertoire side's own.
  assert.equal(minedReady(BLACK, 'Rep1Jobv', 'x', 'black')!.threat, undefined);
});

/** A Lichess puzzle as the device keeps it. */
const lichess = (id: string, chapter: string, anchor?: string): ReadyPuzzle => ({ id, fen: WHITE.fen, plies: [], solver: 'white', rating: 1500, themes: [], previousMove: '', previousFen: '', gameUrl: '', gamePly: 14, chapter, name: '', ...(anchor ? { anchor } : {}) });

test('the scope: a chapter’s by chapter, a position’s by anchor (a kept puzzle with no anchor by its chapter)', () => {
  const w = minedReady(WHITE, 'Rep1Jobv', 'J', 'white')!;
  assert.equal(inPlaces(w, { chapters: new Set(['Rep1Jobv/Ch1Jobav']) }), true);
  assert.equal(inPlaces(w, { chapters: new Set(['Rep1Jobv/Ch2Other']) }), false);
  assert.equal(inPlaces(w, { chapters: new Set(['Rep1Jobv/Ch1Jobav']), after: new Set([WHITE.anchor]) }), true);
  assert.equal(inPlaces(w, { chapters: new Set(['Rep1Jobv/Ch1Jobav']), after: new Set([BLACK.anchor]) }), false);
  assert.equal(inPlaces(lichess('0bwf2', 'Rep1Jobv/Ch1Jobav'), { chapters: new Set(['Rep1Jobv/Ch1Jobav']), after: new Set([BLACK.anchor]) }), true);
});

test('the pool: Lichess’s and the mined join one pool, in the scope, none done; the threats only with the setting on', () => {
  const w = minedReady(WHITE, 'Rep1Jobv', 'J', 'white')!;
  const b = minedReady(BLACK, 'Rep1Jobv', 'J', 'white')!;
  const l1 = lichess('0bwf2', 'Rep1Jobv/Ch1Jobav', WHITE.anchor);
  const l2 = lichess('16JA8', 'Rep2Othr/Ch9Other');
  const ch = { chapters: new Set(['Rep1Jobv/Ch1Jobav']) };
  const ids = (list: ReadyPuzzle[]) => list.map((p) => p.id);
  // Off by default: White's mined puzzle beside Lichess's, Black's threat left out.
  assert.deepEqual(ids(puzzlePool([l1, l2], [w, b], ch, new Set(), false)), ['0bwf2', 'sim-0a1b2c3d']);
  // On: the threat joins too.
  assert.deepEqual(ids(puzzlePool([l1, l2], [w, b], ch, new Set(), true)), ['0bwf2', 'sim-0a1b2c3d', 'sim-4e5f6a7b']);
  // Done (solved within 60 days, on any device): retired, mined or not.
  assert.deepEqual(ids(puzzlePool([l1], [w, b], ch, new Set(['sim-0a1b2c3d', '0bwf2']), true)), ['sim-4e5f6a7b']);
  // A position's scope: only the puzzles whose anchor is at or past it.
  assert.deepEqual(ids(puzzlePool([l1], [w, b], { ...ch, after: new Set([BLACK.anchor]) }, new Set(), true)), ['sim-4e5f6a7b']);
  // One id once.
  assert.deepEqual(ids(puzzlePool([], [w, w], ch, new Set(), false)), ['sim-0a1b2c3d']);
});

test('the id space: sim- and eight hex never a Lichess id; z|sim-… answers read and written by the log', () => {
  for (const id of ['sim-0a1b2c3d', 'sim-ffffffff']) assert.equal(isMinedId(id), true);
  for (const id of ['0bwf2', '16JA8', 'sim-0a1b2c3', 'sim-0A1B2C3D', 'sim-0a1b2c3d0', 'xsim-0a1b2c3d']) assert.equal(isMinedId(id), false);
  const base = { v: 1 as const, t: '2026-12-19T10:00:00.000Z' };
  const lines = [
    formatEvent({ ...base, n: 1, ...stormAnswer('z|sim-0a1b2c3d', 'great', { uci: 'a1a8', chapter: 'Rep1Jobv/Ch1Jobav' }) } as Parameters<typeof formatEvent>[0]),
    formatEvent({ ...base, n: 2, ...stormAnswer('z|0bwf2', 'blunder') } as Parameters<typeof formatEvent>[0]),
    '{"v":1,"n":3,"t":"2026-12-19T10:00:00.000Z","k":"storm","card":"z|sim-XYZ","b":"great"}',
  ];
  const { lines: read, problems } = parseLog(lines.join('\n'));
  assert.deepEqual(read.map((l) => (l.event?.k === 'storm' ? l.event.card : '')), ['z|sim-0a1b2c3d', 'z|0bwf2']);
  assert.deepEqual(problems.map((p) => p.line), [3]);
});
