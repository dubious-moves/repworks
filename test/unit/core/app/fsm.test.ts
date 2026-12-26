// The app's modes and their addresses (PLAN.md §4.11), undo and redo, and moving through a
// chapter.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modeHash, pageOf, parseHash, transition, type Mode } from '../../../../src/core/app/fsm.ts';
import { record, redo, startHistory, undo, UNDO_LIMIT } from '../../../../src/core/app/history.ts';
import { nearest, step } from '../../../../src/core/study/navigate.ts';
import { parseChapterFile } from '../../../../src/core/pgn/parse.ts';

test('hashes parse to modes, and modes write back to the same hash', () => {
  const cases: [string, Mode][] = [
    ['', { name: 'list' }],
    ['#/', { name: 'list' }],
    ['#/import', { name: 'import' }],
    ['#/conflicts', { name: 'conflicts' }],
    ['#/archive', { name: 'archive' }],
    ['#/lesson/Rep0Najd/bishop-out-first', { name: 'lesson', sid: 'Rep0Najd', id: 'bishop-out-first' }],
    ['#/lesson/Rep0Najd/bishop-out-first?of=Rep0Najd&side=black&line=e2e4,c7c5', { name: 'lesson', sid: 'Rep0Najd', id: 'bishop-out-first', on: { sid: 'Rep0Najd', side: 'black', line: ['e2e4', 'c7c5'] } }],
    ['#/lesson/Rep0Najd/bishop-out-first/cards', { name: 'lessonIdeas', sid: 'Rep0Najd', id: 'bishop-out-first' }],
    ['#/lesson/Rep0Najd/bishop-out-first/cards?all=1', { name: 'lessonIdeas', sid: 'Rep0Najd', id: 'bishop-out-first', all: true }],
    ['#/train', { name: 'train' }],
    ['#/train/Rep0Najd', { name: 'train', sid: 'Rep0Najd' }],
    ['#/train/Rep0Najd/Ch1Najdf?at=e4,c5', { name: 'train', sid: 'Rep0Najd', cid: 'Ch1Najdf', at: ['e4', 'c5'] }],
    ['#/train/Rep0Najd/Ch1Najdf?at=e4,c5&pick', { name: 'train', sid: 'Rep0Najd', cid: 'Ch1Najdf', at: ['e4', 'c5'], pick: true }],
    ['#/train/Rep0Najd/Ch1Najdf?at=&pick', { name: 'train', sid: 'Rep0Najd', cid: 'Ch1Najdf', at: [], pick: true }],
    ['#/learn/Rep0Najd/Ch1Najdf', { name: 'learn', sid: 'Rep0Najd', cid: 'Ch1Najdf' }],
    ['#/coverage/Rep0Najd', { name: 'coverage', sid: 'Rep0Najd' }],
    ['#/analysis', { name: 'analysis' }],
    ['#/analysis?fen=8%2F8%2F8%2F8%2F8%2F8%2F8%2FK6k%20w%20-%20-%200%201', { name: 'analysis', fen: '8/8/8/8/8/8/8/K6k w - - 0 1' }],
    [
      '#/analysis?fen=rnbqkbnr%2Fpppppppp%2F8%2F8%2F4P3%2F8%2FPPPP1PPP%2FRNBQKBNR%20b%20KQkq%20-%200%201&from=Rep0Najd/Ch1Najdf&at=e4',
      { name: 'analysis', fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1', from: { sid: 'Rep0Najd', cid: 'Ch1Najdf', at: ['e4'] } },
    ],
    ['#/analysis?fen=8%2F8%2F8%2F8%2F8%2F8%2F8%2FK6k%20w%20-%20-%200%201&seq=abc123XY_17', { name: 'analysis', fen: '8/8/8/8/8/8/8/K6k w - - 0 1', seq: 'abc123XY_17' }],
    ['#/analysis?fen=8%2F8%2F8%2F8%2F8%2F8%2F8%2FK6k%20w%20-%20-%200%201&seq=*', { name: 'analysis', fen: '8/8/8/8/8/8/8/K6k w - - 0 1', seq: '*' }],
    // From a checklist drill's review: the sequence belongs to the line (§5.273).
    [
      '#/analysis?fen=8%2F8%2F8%2F8%2F8%2F8%2F8%2FK6k%20w%20-%20-%200%201&seq=*&side=black&checklist=rnbqkb1r%2Fpp1ppppp%2F5n2%2F2p5%2F4P3%2F2P5%2FPP1P1PPP%2FRNBQKBNR%20w%20KQkq%20-&preset=easy',
      { name: 'analysis', fen: '8/8/8/8/8/8/8/K6k w - - 0 1', seq: '*', side: 'black', checklist: { leaf: 'rnbqkb1r/pp1ppppp/5n2/2p5/4P3/2P5/PP1P1PPP/RNBQKBNR w KQkq -', preset: 'easy' } },
    ],
    // From a storm: the move that reached the card as the board's line, shown after it, and the way back.
    [
      '#/analysis?fen=8%2F8%2F8%2F8%2F8%2F8%2F8%2FK6k%20w%20-%20-%200%201&line=Ka2,Kg2&show=1&side=black&back=%23%2Fstorm%2FRep0Najd%2FCh1Najdf%3Fat%3De4%2Cc5',
      { name: 'analysis', fen: '8/8/8/8/8/8/8/K6k w - - 0 1', line: ['Ka2', 'Kg2'], show: 1, side: 'black', back: { name: 'storm', sid: 'Rep0Najd', cid: 'Ch1Najdf', at: ['e4', 'c5'] } },
    ],
    ['#/analysis?fen=8%2F8%2F8%2F8%2F8%2F8%2F8%2FK6k%20w%20-%20-%200%201&line=Ka2&back=%23%2Fstorm', { name: 'analysis', fen: '8/8/8/8/8/8/8/K6k w - - 0 1', line: ['Ka2'], back: { name: 'storm' } }],
    // From training, a game, a line read: the page it goes back to, whatever it is.
    ['#/analysis?line=e4,c5&show=2&back=%23%2Ftrain%2FRep0Najd%2FCh1Najdf%3Fat%3De4%2Cc5', { name: 'analysis', line: ['e4', 'c5'], back: { name: 'train', sid: 'Rep0Najd', cid: 'Ch1Najdf', at: ['e4', 'c5'] } }],
    ['#/analysis?back=%23%2Fgames%2Fabcd1234%3Fply%3D12', { name: 'analysis', back: { name: 'games', id: 'abcd1234', ply: 12 } }],
    ['#/analysis?back=%23%2Fread%2FRep0Najd%2FCh1Najdf%3Fat%3De4%26from%3D0', { name: 'analysis', back: { name: 'read', sid: 'Rep0Najd', cid: 'Ch1Najdf', at: ['e4'], from: 0 } }],
    ['#/analysis?back=%23%2Fmistakes%2Fdrill', { name: 'analysis', back: { name: 'practice', run: 'drill' } }],
    ['#/practice?fen=8%2F8%2F8%2F8%2F8%2F8%2F8%2FK6k%20w%20-%20-%200%201&side=black', { name: 'playOn', fen: '8/8/8/8/8/8/8/K6k w - - 0 1', side: 'black' }],
    ['#/practice?fen=8%2F8%2F8%2F8%2F8%2F8%2F8%2FK6k%20w%20-%20-%200%201', { name: 'playOn', fen: '8/8/8/8/8/8/8/K6k w - - 0 1' }],
    ['#/games/history/rev_1790000000000_ab12cd', { name: 'history', id: 'rev_1790000000000_ab12cd' }],
    ['#/repertoire-check', { name: 'repCheck' }],
    ['#/progress', { name: 'progress' }],
    ['#/endgames', { name: 'endgames' }],
    ['#/endgames/lucena', { name: 'endgames', id: 'lucena' }],
    // Search (§5.166): its words in the address, a FEN's slashes and a line's dots encoded.
    ['#/search', { name: 'search' }],
    ['#/search?q=najdorf%20bg5', { name: 'search', q: 'najdorf bg5' }],
    ['#/search?q=1.e4%20c5%202.Nf3', { name: 'search', q: '1.e4 c5 2.Nf3' }],
    ['#/search?q=1K1k4%2F1P6%2F8%2F8%2F8%2F8%2Fr7%2F2R5%20w%20-%20-', { name: 'search', q: '1K1k4/1P6/8/8/8/8/r7/2R5 w - -' }],
    ['#/difficult', { name: 'difficult' }],
    ['#/checklist', { name: 'checklists' }],
    ['#/checklist?sid=Rep0Najd', { name: 'checklists', sid: 'Rep0Najd' }],
    ['#/checklist?sid=Rep0Najd&side=black', { name: 'checklists', sid: 'Rep0Najd', side: 'black' }],
    ['#/checklist?sid=Rep0Najd&side=black&line=e2e4,c7c5', { name: 'checklists', sid: 'Rep0Najd', side: 'black', line: ['e2e4', 'c7c5'] }],
    ['#/checklist/Rep0Najd?side=black&line=e2e4,c7c5,g1f3&preset=hard', { name: 'checklist', sid: 'Rep0Najd', side: 'black', line: ['e2e4', 'c7c5', 'g1f3'], preset: 'hard' }],
    ['#/checklist/Rep0Najd?side=black&line=e2e4,c7c5&preset=medium&retry=fl_1_ab', { name: 'checklist', sid: 'Rep0Najd', side: 'black', line: ['e2e4', 'c7c5'], preset: 'medium', retry: 'fl_1_ab' }],
    ['#/checklist/Rep0Najd/train?side=black&line=e2e4,c7c5', { name: 'checklistTrain', sid: 'Rep0Najd', side: 'black', line: ['e2e4', 'c7c5'] }],
    ['#/checklist/Rep0Najd/ideas?side=black&line=e2e4,c7c5', { name: 'checklistIdeas', sid: 'Rep0Najd', side: 'black', line: ['e2e4', 'c7c5'] }],
    ['#/checklist/Rep0Najd/mistakes?side=black&line=e2e4,c7c5', { name: 'checklistMistakes', sid: 'Rep0Najd', side: 'black', line: ['e2e4', 'c7c5'] }],
    ['#/checklist/Rep0Najd/train?side=black&line=e2e4,c7c5&all=1', { name: 'checklistTrain', sid: 'Rep0Najd', side: 'black', line: ['e2e4', 'c7c5'], all: true }],
    ['#/checklist/Rep0Najd/ideas?side=black&line=e2e4,c7c5&show=1', { name: 'checklistIdeas', sid: 'Rep0Najd', side: 'black', line: ['e2e4', 'c7c5'], show: true }],
    ['#/checklist/Rep0Najd/ideas?side=black&line=e2e4,c7c5&all=1&show=1', { name: 'checklistIdeas', sid: 'Rep0Najd', side: 'black', line: ['e2e4', 'c7c5'], all: true, show: true }],
    ['#/checklist/Rep0Najd/ideas?side=black&line=e2e4,c7c5&all=1', { name: 'checklistIdeas', sid: 'Rep0Najd', side: 'black', line: ['e2e4', 'c7c5'], all: true }],
    ['#/checklist/Rep0Najd/mistakes?side=black&line=e2e4,c7c5&all=1', { name: 'checklistMistakes', sid: 'Rep0Najd', side: 'black', line: ['e2e4', 'c7c5'], all: true }],
    ['#/checklist/Rep0Najd/twins?side=white&line=b1c3,d7d5', { name: 'checklistTwins', sid: 'Rep0Najd', side: 'white', line: ['b1c3', 'd7d5'] }],
    ['#/checklist/Rep0Najd/test?side=white&line=b1c3,d7d5', { name: 'checklistTest', sid: 'Rep0Najd', side: 'white', line: ['b1c3', 'd7d5'] }],
    ['#/checklist/Rep0Najd/test?side=white', { name: 'checklistTest', sid: 'Rep0Najd', side: 'white' }],
    ['#/checklist/Rep0Najd/missed?side=black&line=e2e4,c7c5', { name: 'checklistMissed', sid: 'Rep0Najd', side: 'black', line: ['e2e4', 'c7c5'] }],
    ['#/checklist/Rep0Najd/missed?side=black', { name: 'checklistMissed', sid: 'Rep0Najd', side: 'black' }],
    ['#/checklist/Rep0Najd/storm?side=black&line=e2e4,c7c5', { name: 'checklistStorm', sid: 'Rep0Najd', side: 'black', line: ['e2e4', 'c7c5'] }],
    ['#/checklist/Rep0Najd/storm?side=black&line=e2e4,c7c5&go=set', { name: 'checklistStorm', sid: 'Rep0Najd', side: 'black', line: ['e2e4', 'c7c5'], go: 'set' }],
    ['#/show', { name: 'show' }],
    ['#/show/Rep0Najd', { name: 'show', sid: 'Rep0Najd' }],
    ['#/mistakes', { name: 'mistakes' }],
    ['#/mistakes/retry', { name: 'practice', run: 'retry' }],
    ['#/mistakes/drill', { name: 'practice', run: 'drill' }],
    ['#/pinned', { name: 'practice', run: 'pinned' }],
    ['#/pinned/all', { name: 'practice', run: 'pins' }],
    ['#/study/Rep0Najd', { name: 'chapter', sid: 'Rep0Najd' }],
    ['#/study/Rep0Najd/Ch1Najdf', { name: 'chapter', sid: 'Rep0Najd', cid: 'Ch1Najdf' }],
    ['#/study/Rep0Najd/Ch1Najdf?at=e4,c5,Nf3', { name: 'chapter', sid: 'Rep0Najd', cid: 'Ch1Najdf', at: ['e4', 'c5', 'Nf3'] }],
    ['#/study/Rep0Najd/Ch1Najdf?at=O-O,exd8%3DQ%2B', { name: 'chapter', sid: 'Rep0Najd', cid: 'Ch1Najdf', at: ['O-O', 'exd8=Q+'] }],
    ['#/read/Rep0Najd/Ch1Najdf', { name: 'read', sid: 'Rep0Najd', cid: 'Ch1Najdf', at: [] }],
    ['#/read/Rep0Najd/Ch1Najdf?at=e4,c5', { name: 'read', sid: 'Rep0Najd', cid: 'Ch1Najdf', at: ['e4', 'c5'] }],
    ['#/play/Rep0Najd/Ch1Najdf?at=e4', { name: 'play', sid: 'Rep0Najd', cid: 'Ch1Najdf', at: ['e4'] }],
    ['#/play/Rep0Najd/Ch1Najdf?at=e4,c5&from=1', { name: 'play', sid: 'Rep0Najd', cid: 'Ch1Najdf', at: ['e4', 'c5'], from: 1 }],
    ['#/read/Rep0Najd/Ch1Najdf?from=0', { name: 'read', sid: 'Rep0Najd', cid: 'Ch1Najdf', at: [] }],
  ];
  for (const [hash, mode] of cases) {
    assert.deepEqual(parseHash(hash), mode, hash);
    assert.deepEqual(parseHash(modeHash(mode)), mode);
  }
  assert.equal(modeHash({ name: 'chapter', sid: 'Rep0Najd', cid: 'Ch1Najdf', at: [] }), '#/study/Rep0Najd/Ch1Najdf');
  // A search with no words, or words the address can't read, is the empty search.
  assert.deepEqual(parseHash('#/search?q='), { name: 'search' });
  assert.deepEqual(parseHash('#/search?q=%E0%A4%A'), { name: 'search' });
  assert.equal(modeHash({ name: 'search', q: 'a&b=c #d' }), '#/search?q=a%26b%3Dc%20%23d');
  assert.deepEqual(parseHash('#/search?q=a%26b%3Dc%20%23d'), { name: 'search', q: 'a&b=c #d' });
  // Anything else is the list: unknown pages, malformed IDs, a path with a stray character.
  for (const hash of ['#/mistakes/other', '#/pinned/x', '#/train/short', '#/train/Rep0Najd/x', '#/train/Rep0Najd/Ch1Najdf', '#/learn/Rep0Najd', '#/coverage', '#/coverage/bad', '#/nope', '#/study/short', '#/study/Rep0Najd/bad', '#/study/Rep0Najd/Ch1Najdf/x', '#/read/Rep0Najd', '#/play/Rep0Najd/bad', '#/endgames/Bad_Id', '#/endgames/a/b']) assert.deepEqual(parseHash(hash), { name: 'list' }, hash);
  assert.deepEqual(parseHash('#/study/Rep0Najd/Ch1Najdf?at=e4,<script>'), { name: 'chapter', sid: 'Rep0Najd', cid: 'Ch1Najdf' });
  // `back` names any page but the board itself, and none it can't read; a bad line is left out whole.
  assert.deepEqual(parseHash('#/analysis?back=%23%2Fanalysis%3Ffen%3Dx'), { name: 'analysis' });
  assert.deepEqual(parseHash('#/analysis?back=%23%2Fnope'), { name: 'analysis' });
  assert.deepEqual(parseHash('#/analysis?back=https%3A%2F%2Fexample.com'), { name: 'analysis' });
  assert.deepEqual(parseHash('#/analysis?line=e4,<x>&show=1'), { name: 'analysis' });
  assert.deepEqual(parseHash('#/analysis?line=e4,e5&show=2'), { name: 'analysis', line: ['e4', 'e5'] });
  // A checklist drill's old address (its place in a list kept on the device) opens that study's list (§5.130).
  assert.deepEqual(parseHash('#/checklist/Rep0Najd/3?preset=hard'), { name: 'checklists', sid: 'Rep0Najd' });
  assert.deepEqual(parseHash('#/checklist/Rep0Najd?side=black&line=e2e4,e9e5'), { name: 'checklists' });
  // A line that can't be read, or without its side, opens the study's list.
  assert.deepEqual(parseHash('#/checklist?sid=Rep0Najd&side=black&line=e2e4,e9e5'), { name: 'checklists', sid: 'Rep0Najd', side: 'black' });
  assert.deepEqual(parseHash('#/checklist?sid=Rep0Najd&line=e2e4'), { name: 'checklists', sid: 'Rep0Najd' });
});

test('the analysis board’s checklist line: a position key, or none (§5.273)', () => {
  assert.deepEqual(parseHash('#/analysis?seq=*&checklist=nonsense&preset=easy'), { name: 'analysis', seq: '*' });
  assert.deepEqual(parseHash('#/analysis?checklist=8%2F8%2F8%2F8%2F8%2F8%2F8%2FK6k%20w%20-%20-&preset=extreme'), { name: 'analysis', checklist: { leaf: '8/8/8/8/8/8/8/K6k w - -' } });
});

test('transitions: open, back, a missing chapter, the move shown', () => {
  const chapter: Mode = { name: 'chapter', sid: 'Rep0Najd', cid: 'Ch1Najdf', at: ['e4'] };
  assert.deepEqual(transition({ name: 'list' }, { type: 'open', mode: chapter }), chapter);
  assert.deepEqual(transition(chapter, { type: 'back' }), { name: 'list' });
  assert.deepEqual(transition({ name: 'conflicts' }, { type: 'back' }), { name: 'list' });
  assert.deepEqual(transition({ name: 'train', sid: 'Rep0Najd' }, { type: 'back' }), { name: 'list' });
  assert.deepEqual(transition({ name: 'train' }, { type: 'at', path: ['e4'] }), { name: 'train' });
  assert.equal(transition(chapter, { type: 'missing', chapters: ['Ch2Alapn', 'Ch1Najdf'] }), chapter);
  assert.deepEqual(transition(chapter, { type: 'missing', chapters: ['Ch2Alapn'] }), { name: 'chapter', sid: 'Rep0Najd', cid: 'Ch2Alapn' });
  assert.deepEqual(transition({ name: 'chapter', sid: 'Rep0Najd' }, { type: 'missing', chapters: ['Ch2Alapn'] }), { name: 'chapter', sid: 'Rep0Najd', cid: 'Ch2Alapn' });
  assert.deepEqual(transition(chapter, { type: 'missing', chapters: [] }), { name: 'list' });
  assert.deepEqual(transition({ name: 'list' }, { type: 'missing', chapters: [] }), { name: 'list' });
  assert.deepEqual(transition(chapter, { type: 'at', path: ['e4', 'c5'] }), { ...chapter, at: ['e4', 'c5'] });
  assert.deepEqual(transition({ name: 'import' }, { type: 'at', path: ['e4'] }), { name: 'import' });
});

test('undo and redo walk the history; a new edit drops what was undone', () => {
  let h = startHistory('a');
  h = record(h, 'b');
  h = record(h, 'c');
  h = undo(h);
  assert.equal(h.present, 'b');
  h = undo(h);
  assert.equal(h.present, 'a');
  assert.equal(undo(h), h);
  h = redo(h);
  assert.equal(h.present, 'b');
  h = record(h, 'd');
  assert.deepEqual(h, { past: ['a', 'b'], present: 'd', future: [] });
  assert.equal(redo(h), h);
  let long = startHistory(0);
  for (let i = 1; i <= UNDO_LIMIT + 10; i++) long = record(long, i);
  assert.equal(long.past.length, UNDO_LIMIT);
  assert.equal(long.past[0], 10);
});

test('the notation keys move along lines and between variations', () => {
  const parsed = parseChapterFile('[Event "x"]\n\n1. e4 e5 (1... c5 2. Nf3) (1... e6) 2. Nf3 Nc6 *', 'Chapter1');
  assert.ok(parsed.ok);
  const c = parsed.chapter;
  assert.deepEqual(step(c, [], 'next'), ['e4']);
  assert.deepEqual(step(c, ['e4'], 'next'), ['e4', 'e5']);
  assert.deepEqual(step(c, ['e4', 'e5'], 'down'), ['e4', 'c5']);
  assert.deepEqual(step(c, ['e4', 'c5'], 'down'), ['e4', 'e6']);
  assert.deepEqual(step(c, ['e4', 'e6'], 'down'), ['e4', 'e6']);
  assert.deepEqual(step(c, ['e4', 'e6'], 'up'), ['e4', 'c5']);
  assert.deepEqual(step(c, ['e4', 'c5'], 'end'), ['e4', 'c5', 'Nf3']);
  assert.deepEqual(step(c, ['e4', 'c5', 'Nf3'], 'prev'), ['e4', 'c5']);
  assert.deepEqual(step(c, ['e4', 'c5', 'Nf3'], 'next'), ['e4', 'c5', 'Nf3']);
  assert.deepEqual(step(c, ['e4'], 'end'), ['e4', 'e5', 'Nf3', 'Nc6']);
  assert.deepEqual(step(c, ['e4', 'e5'], 'start'), []);
  assert.deepEqual(step(c, [], 'prev'), []);
  assert.deepEqual(step(c, [], 'up'), []);
  // A path that is gone (a sync deleted it) falls back to what remains of it.
  assert.deepEqual(nearest(c, ['e4', 'd5', 'exd5']), ['e4']);
  assert.deepEqual(step(c, ['e4', 'd5'], 'next'), ['e4']);
});

test('the games’ addresses (§5.54, §5.55): the list, a game at a ply, the review; anything else the list', () => {
  const cases: [string, Mode][] = [
    ['#/games', { name: 'games' }],
    ['#/games/review', { name: 'gamesReview' }],
    ['#/migrate', { name: 'migrate' }],
    ['#/games/AbCd1234', { name: 'games', id: 'AbCd1234' }],
    ['#/games/chesscom_1234567?ply=31', { name: 'games', id: 'chesscom_1234567', ply: 31 }],
  ];
  for (const [hash, m] of cases) {
    assert.deepEqual(parseHash(hash), m, hash);
    assert.equal(modeHash(m), hash);
  }
  assert.deepEqual(parseHash('#/games/a%2Fb'), { name: 'games' });
  assert.deepEqual(parseHash('#/games/a/b'), { name: 'games' });
});

test('pages for the app’s ← (the owner’s request, 2026-10-08): a study’s chapters, training, the storm and the analysis board are one page each', () => {
  const page = (hash: string) => pageOf(parseHash(hash));
  assert.equal(page('#/study/Rep0Najd/Ch1Najdf?at=e4'), page('#/study/Rep0Najd/Ch2Alapn'));
  assert.notEqual(page('#/study/Rep0Najd'), page('#/study/Ref0Cour'));
  assert.equal(page('#/train'), page('#/train/Rep0Najd/Ch1Najdf?at=e4,c5'));
  assert.equal(page('#/learn/Rep0Najd/Ch1Najdf'), page('#/show'));
  assert.equal(page('#/storm'), page('#/storm/Rep0Najd/Ch1Najdf'));
  assert.equal(page('#/analysis?fen=8%2F8%2F8%2F8%2F8%2F8%2F8%2FK6k%20w%20-%20-%200%201'), page('#/analysis'));
  assert.equal(page('#/read/Rep0Najd/Ch1Najdf?at=e4'), page('#/read/Rep0Najd/Ch1Najdf?at=e4,c5'));
  assert.notEqual(page('#/read/Rep0Najd/Ch1Najdf'), page('#/play/Rep0Najd/Ch1Najdf'));
  assert.notEqual(page('#/games'), page('#/games/GameOne1'));
  assert.notEqual(page('#/games'), page('#/games/review'));
  assert.notEqual(page('#/'), page('#/mistakes'));
});
