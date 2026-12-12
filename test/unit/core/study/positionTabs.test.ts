// Position tabs on the study page (PLAN.md §5.282): the first tab opened keeps the position left
// and goes on in a second; the active tab follows the moves shown, the others stay; closing the
// active tab makes its neighbour active; the record as stored, what can't be read left out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseChapterFile } from '../../../../src/core/pgn/parse.ts';
import { closeTab, follow, inChapters, MAX_TABS, openTab, placeOf, readTabs, selectTab, type PositionTabs } from '../../../../src/core/study/positionTabs.ts';

function chapter(cid: string, movetext: string, fen?: string) {
  const parsed = parseChapterFile(`[Event "Test"]\n[ChapterName "${cid}"]\n${fen ? `[FEN "${fen}"]\n[SetUp "1"]\n` : ''}\n${movetext} *\n`, cid);
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.chapter;
}

const MAIN = chapter('Main', '1. e4 c5 2. Nf3 d6 (2... Nc6 3. d4) 3. d4 cxd4');

test('a place is named by its move, its line in full beside it', () => {
  assert.deepEqual(placeOf(MAIN, []), { cid: 'Main', at: [], label: 'Start', line: '' });
  assert.deepEqual(placeOf(MAIN, ['e4', 'c5', 'Nf3']), { cid: 'Main', at: ['e4', 'c5', 'Nf3'], label: '2. Nf3', line: '1. e4 c5 2. Nf3' });
  assert.equal(placeOf(MAIN, ['e4', 'c5', 'Nf3', 'Nc6']).label, '2... Nc6');
  // A chapter from a FEN with Black to move: its own numbers.
  const black = chapter('Fen', '12... Nf6 13. e4', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 12');
  assert.equal(placeOf(black, ['Nf6']).label, '12... Nf6');
  assert.equal(placeOf(black, ['Nf6', 'e4']).label, '13. e4');
});

test('the first tab keeps the position left; the second follows the moves', () => {
  const start = placeOf(MAIN, ['e4', 'c5', 'Nf3', 'Nc6']);
  let t = openTab(undefined, start)!;
  assert.equal(t.tabs.length, 2);
  assert.equal(t.active, 1);
  const on = placeOf(MAIN, ['e4', 'c5', 'Nf3', 'd6', 'd4']);
  t = follow(t, on);
  assert.deepEqual(t.tabs.map((x) => x.label), ['2... Nc6', '3. d4']);
  // Where it is already: the same object, nothing to write.
  assert.equal(follow(t, placeOf(MAIN, ['e4', 'c5', 'Nf3', 'd6', 'd4'])), t);
  // A third: the second keeps its move.
  t = openTab(t, on)!;
  t = follow(t, placeOf(MAIN, ['e4']));
  assert.deepEqual(t.tabs.map((x) => x.label), ['2... Nc6', '3. d4', '1. e4']);
  assert.equal(t.active, 2);
});

test('at most nine tabs', () => {
  let t: PositionTabs | undefined = openTab(undefined, placeOf(MAIN, []));
  while (t!.tabs.length < MAX_TABS) t = openTab(t, placeOf(MAIN, []));
  assert.equal(openTab(t, placeOf(MAIN, [])), undefined);
});

test('a tab chosen; closing the active one makes its neighbour active; one left is none', () => {
  const p = (n: number) => ({ cid: 'Main', at: [], label: String(n), line: '' });
  const t: PositionTabs = { tabs: [p(1), p(2), p(3), p(4)], active: 2 };
  assert.equal(selectTab(t, 0)!.active, 0);
  assert.equal(selectTab(t, 4), undefined);
  assert.deepEqual(closeTab(t, 2), { tabs: [p(1), p(2), p(4)], active: 1 });
  assert.deepEqual(closeTab({ ...t, active: 0 }, 0), { tabs: [p(2), p(3), p(4)], active: 0 });
  assert.deepEqual(closeTab(t, 0), { tabs: [p(2), p(3), p(4)], active: 1 });
  assert.deepEqual(closeTab(t, 3), { tabs: [p(1), p(2), p(3)], active: 2 });
  assert.equal(closeTab({ tabs: [p(1), p(2)], active: 1 }, 0), undefined);
});

test('a deleted chapter’s tabs are left out', () => {
  const t: PositionTabs = { tabs: [{ cid: 'A', at: [], label: 'a', line: '' }, { cid: 'B', at: [], label: 'b', line: '' }, { cid: 'A', at: ['e4'], label: 'c', line: '' }], active: 2 };
  assert.equal(inChapters(t, ['A', 'B']), t);
  assert.deepEqual(inChapters(t, ['A']), { tabs: [t.tabs[0], t.tabs[2]], active: 1 });
  assert.equal(inChapters(t, ['B']), undefined);
});

test('the record as stored: what can’t be read is left out', () => {
  assert.deepEqual(readTabs(null), {});
  assert.deepEqual(readTabs('not json'), {});
  assert.deepEqual(readTabs('[]'), {});
  const good = { tabs: [{ cid: 'A', at: ['e4'], label: '1. e4', line: '1. e4' }, { cid: 'A', at: [] }], active: 1 };
  const read = readTabs(JSON.stringify({ s1: good, s2: { tabs: [{ cid: 'A', at: [] }] }, s3: { tabs: [{ cid: 1 }, { cid: 'A', at: [1] }] }, s4: { ...good, active: 7 } }));
  assert.deepEqual(Object.keys(read), ['s1', 's4']);
  assert.deepEqual(read.s1!.tabs[1], { cid: 'A', at: [], label: '', line: '' });
  assert.equal(read.s4!.active, 0);
});
