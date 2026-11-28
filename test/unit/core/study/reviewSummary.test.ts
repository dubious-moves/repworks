// A position's summary in the Review panel (PLAN.md §5.222): what changed at a move, as the chapter
// stands, across every list with items there. The first test is the owner's own example of
// 2026-11-28 (lines of his 1.Nc3 repertoire, quoted by his word): two lists stacked on 8. b4, the
// older one having made two replies clickable lines, the newer one having drilled them again.
//
// Controls run on this file (2026-11-28):
// - a removed reply told as "removed" whatever the chapter has → "the owner's example";
// - the comment read from the newest item's "now", not from the chapter → "the owner's example"
//   (its last assertion: his own edit of the comment);
// - the comment's base taken from the newest list, not the oldest → "the owner's example";
// - "the comment changed" said whenever its words differ → "the comment: said only for what the
//   replies do not explain";
// - the session's summary taken from any list → "a summary the session wrote wins";
// - `numbered` taking the lead's first number → "every move with its number".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseChapterFile } from '../../../../src/core/pgn/parse.ts';
import { itemId, itemState, type ItemKind, type ReviewItem, type ReviewList } from '../../../../src/core/study/reviewList.ts';
import { numbered, positionSummary, type SummaryEntry } from '../../../../src/core/study/reviewSummary.ts';

const CID = 'k2kyJU1R';
function chapter(movetext: string) {
  const parsed = parseChapterFile(`[Event "Test"]\n[ChapterName "Jobava simplified"]\n[Orientation "white"]\n\n${movetext} *\n`, CID);
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.chapter;
}

const list = (name: string, created: string, items: ReviewItem[]): ReviewList => ({ v: 1, sid: 'JX3v8kXM', name, title: name, created, chapters: { [CID]: 'Jobava simplified' }, items });
/** An item at a line: `at` is the line's moves, `lead` and `part` as chapter-diff writes them. */
function item(kind: ItemKind, lead: string, part: string, more: Partial<ReviewItem> = {}): ReviewItem {
  const sans = (text: string) => text.split(/\s+/).filter((t) => t && !/^\d+\.(\.\.)?$/.test(t));
  const path = [...sans(lead), ...(kind === 'removed' ? [] : sans(part).slice(0, 1))];
  const san = kind === 'removed' ? sans(part)[0]! : undefined;
  return { id: itemId(CID, kind, san ? [...path, san] : path), cid: CID, kind, at: path, lead, part, ...(san ? { san } : {}), ...more };
}
const entries = (...lists: ReviewList[]): SummaryEntry[] => lists.flatMap((l) => l.items.map((i) => ({ item: i, list: l })));
const at = (all: SummaryEntry[], line: string) => all.filter((e) => e.item.at.join(' ') === line);

// ---- The owner's example ----

const B4 = '1. Nc3 d5 2. d4 Nf6 3. Bf4 a6 4. e3 c5 5. dxc5 Nc6 6. a3 e5 7. Bg5 Be6';
const B4_AT = 'Nc3 d5 d4 Nf6 Bf4 a6 e3 c5 dxc5 Nc6 a3 e5 Bg5 Be6 b4';
const THREE = 'b4 holds the c5-pawn. Against ...h6, take on f6 at once: Bh4 runs into ...g5.\n(8... h6 9. Bxf6) (8... d4 9. exd4) (8... a5 9. Nf3)';
const ONE = 'b4 holds the c5-pawn. Against ...a5, Nf3: (8... a5 9. Nf3)';
const WHY = '11% at this position, about 1 in 14,276 games over all move orders. Now a clickable on 8.b4.';
/** The older list: both replies out of the drilled lines, written into a new comment. */
const LOW = list('priority-low', '2026-11-27T21:39:59Z', [
  item('comment', B4, '8. b4', { detail: [`now: ${THREE}`] }),
  item('removed', `${B4} 8. b4`, 'h6 9. Bxf6', { text: WHY }),
  item('removed', `${B4} 8. b4`, 'd4 9. exd4', { text: WHY }),
]);
/** The newer list: both drilled again (each its own position), and out of the comment. */
const DIFFICULTY = list('difficulty', '2026-11-28T00:11:51Z', [
  item('comment', B4, '8. b4', { detail: [`was: ${THREE}`, `now: ${ONE}`] }),
  item('added', `${B4} 8. b4`, 'h6 9. Bxf6', { text: 'Back as drilled. 9.Bxf6 is hard.' }),
  item('added', `${B4} 8. b4`, 'd4 9. exd4', { text: 'Back as drilled. 9.exd4 is hard.' }),
]);
const AFTER_LOW = chapter(`${B4} 8. b4 { ${THREE} }`);
const TODAY = chapter(`${B4} 8. b4 { ${ONE} } 8... h6 (8... d4 9. exd4) 9. Bxf6`);

test('the owner\'s example: two lists stacked on one move, the replies drilled again, the comment as it stands', () => {
  const lists = [DIFFICULTY, LOW];
  const here = at(entries(...lists), B4_AT);
  assert.equal(here.length, 4, 'the newer list\'s comment, and the older list\'s comment and two removals');
  // The two removals are "Changed since" in the panel: the chapter has both replies.
  assert.deepEqual(here.filter((e) => e.item.kind === 'removed').map((e) => itemState(e.item, undefined, TODAY)), ['moved', 'moved']);
  assert.deepEqual(positionSummary(here, TODAY, lists), {
    text: '8... h6 9. Bxf6 and 8... d4 9. exd4 are drilled again (an earlier list had made them clickable lines). New comment, with the clickable line 8... a5 9. Nf3.',
    own: false,
  });
  // The older list's items handed over first: the same, the lists' order decides which is newer.
  assert.equal(positionSummary([...here.filter((e) => e.list === LOW), ...here.filter((e) => e.list === DIFFICULTY)], TODAY, lists).text, positionSummary(here, TODAY, lists).text);

  // The older list alone, the chapter as it left it: his own sentence.
  assert.equal(
    positionSummary(at(entries(LOW), B4_AT), AFTER_LOW, [LOW]).text,
    '8... h6 9. Bxf6 and 8... d4 9. exd4 are now clickable lines in the comment, no longer drilled. New comment, also with the clickable line 8... a5 9. Nf3.',
  );
  // The replies added again, each its own position: "again", since another list had taken them out.
  assert.equal(positionSummary(at(entries(...lists), `${B4_AT} h6`), TODAY, lists).text, '8... h6 9. Bxf6 is drilled again (an earlier list had made it a clickable line).');
  assert.equal(positionSummary(at(entries(DIFFICULTY), `${B4_AT} h6`), TODAY, [DIFFICULTY]).text, 'Added, drilled: 8... h6 9. Bxf6.', 'no list took it out: added');

  // The chapter decides, not the lists: he takes 8... d4 out again, and writes the comment anew.
  const edited = chapter(`${B4} 8. b4 { Hold the pawn. (8... a5 9. Nf3) (8... d4 9. exd4) } 8... h6 9. Bxf6`);
  assert.equal(
    positionSummary(here, edited, lists).text,
    '8... d4 9. exd4 is now a clickable line in the comment, no longer drilled. 8... h6 9. Bxf6 is drilled again (an earlier list had made it a clickable line). New comment, also with the clickable line 8... a5 9. Nf3.',
  );
  // Neither drilled nor in the comment: removed.
  assert.equal(positionSummary(at(entries(LOW), B4_AT), chapter(`${B4} 8. b4 { ${ONE} }`), [LOW]).text, '8... h6 9. Bxf6 and 8... d4 9. exd4 were removed. New comment, with the clickable line 8... a5 9. Nf3.');
  // Put back by himself, one list: what this list had done.
  assert.equal(positionSummary(at(entries(LOW), B4_AT), TODAY, [LOW]).text, '8... h6 9. Bxf6 and 8... d4 9. exd4 are drilled again (this list had made them clickable lines). New comment, with the clickable line 8... a5 9. Nf3.');
  // The move itself gone from the chapter.
  assert.equal(positionSummary(here, chapter(B4), lists).text, '8. b4 is no longer in the chapter.');
  assert.equal(positionSummary(here, undefined, lists).text, '8. b4 is no longer in the chapter.');
  assert.equal(positionSummary(at(entries(...lists), `${B4_AT} h6`), AFTER_LOW, lists).text, '8... h6 9. Bxf6 is no longer in the chapter.');
});

// ---- Each kind ----

const LEAD = '1. Nc3 d5 2. d4 Nf6 3. Bf4 c6 4. e3';

test('a reply taken out: the comment\'s own line is shown, and said when it plays another move than the drilled line did', () => {
  const removed = list('a', '2026-11-28T10:00:00Z', [
    item('removed', `${LEAD} Bf5 5. f3`, 'e6 6. g4 Bg6 7. h4', { detail: [`also: ${LEAD} Bf5 5. f3 e6 6. g4 Bg6 7. Nge2`] }),
    item('removed', `${LEAD} Bf5 5. f3`, 'h6 6. g4'),
    item('removed', `${LEAD} Bf5 5. f3`, 'Nbd7 6. g4'),
  ]);
  // 5... e6 as drilled, cut short; 5... h6 with another move of mine; 5... Nbd7 by the part's other line.
  const now = chapter(`${LEAD} Bf5 5. f3 { (5... e6 6. g4 Bg6) (5... h6 6. e4) (5... Nbd7 6. g4 Bg6 7. h4) }`);
  assert.equal(
    positionSummary(entries(removed), now, [removed]).text,
    '5... e6 6. g4 Bg6, 5... h6 6. e4 (the drilled line was 5... h6 6. g4) and 5... Nbd7 6. g4 Bg6 7. h4 are now clickable lines in the comment, no longer drilled.',
  );
  // A part's other line is a drilled line too: the comment showing it differs from nothing.
  const also = chapter(`${LEAD} Bf5 5. f3 { (5... e6 6. g4 Bg6 7. Nge2) }`);
  assert.equal(positionSummary(entries(removed).slice(0, 1), also, [removed]).text, '5... e6 6. g4 Bg6 7. Nge2 is now a clickable line in the comment, no longer drilled.');
  // A line of the comment that replaces my move (it starts a ply earlier) is no reply: removed.
  const mine = chapter(`${LEAD} Bf5 5. f3 { Not the bishop: (5. Bd3 e6) }`);
  assert.equal(positionSummary(entries(removed).slice(1, 2), mine, [removed]).text, '5... h6 6. g4 was removed.');
  // Drilled again with no comment ever written for it: taken out, not made a line; the chapter's own line.
  const back = chapter(`${LEAD} Bf5 5. f3 h6 6. e4`);
  assert.equal(positionSummary(entries(removed).slice(1, 2), back, [removed]).text, '5... h6 6. e4 is drilled again (this list had taken it out).');
});

test('a part added: its moves, its other lines counted; a new chapter', () => {
  const l = list('a', '2026-11-28T10:00:00Z', [item('added', `${LEAD}`, 'Bg4 5. f3 Bh5 6. h4', { detail: [`also: ${LEAD} Bg4 5. f3 Bf5 6. g4`, 'comment at 6. h4: Against ...h6, Bd3.'] }), { id: `${CID}.added.`, cid: CID, kind: 'added', at: [], lead: '', part: 'A new chapter (66 moves)' }]);
  const now = chapter(`${LEAD} Bg4 5. f3 Bh5 (5... Bf5 6. g4) 6. h4`);
  assert.equal(positionSummary(entries(l).slice(0, 1), now, [l]).text, 'Added, drilled: 4... Bg4 5. f3 Bh5 6. h4 (and 1 more line).');
  assert.equal(positionSummary(entries(l).slice(1), now, [l]).text, 'A new chapter (66 moves).');
  // Another list had taken it out with no line in a comment.
  const older = list('older', '2026-11-27T10:00:00Z', [item('removed', LEAD, 'Bg4 5. f3')]);
  assert.equal(positionSummary(entries(l).slice(0, 1), now, [l, older]).text, '4... Bg4 5. f3 Bh5 6. h4 (and 1 more line) is drilled again (an earlier list had taken it out).');
});

test('my move changed: the new move and the old one; the main reply; and the chapter moved on from it', () => {
  const l = list('a', '2026-11-28T10:00:00Z', [
    item('move', '1. Nc3 d5 2. d4 Bf5', '3. f3', { san: 'f3', detail: ['was: 1. Nc3 d5 2. d4 Bf5 3. e3', 'now: 1. Nc3 d5 2. d4 Bf5 3. f3 e6 4. e4', 'the old move stays as a side line'] }),
    item('reply', '1. Nc3 d5 2. d4 Bf5 3. f3', 'e6', { san: 'e6', detail: ['was: 1. Nc3 d5 2. d4 Bf5 3. f3 Nf6 4. g4', 'now: 1. Nc3 d5 2. d4 Bf5 3. f3 e6 4. e4', 'the old move is gone'] }),
  ]);
  const now = chapter('1. Nc3 d5 2. d4 Bf5 3. f3 (3. e3) 3... e6 4. e4');
  assert.equal(positionSummary(entries(l).slice(0, 1), now, [l]).text, 'My move is now 3. f3, in place of 3. e3, which stays as a side line.');
  assert.equal(positionSummary(entries(l).slice(1), now, [l]).text, 'The main reply is now 3... e6, in place of 3... Nf6.');
  // He put his old move first again: the item's move is a side line.
  const moved = chapter('1. Nc3 d5 2. d4 Bf5 3. e3 (3. f3 e6 4. e4)');
  assert.equal(positionSummary(entries(l).slice(0, 1), moved, [l]).text, 'My move was changed to 3. f3 from 3. e3; the chapter now plays 3. e3 first.');
  // With a comment written on the new move: both said, my move first.
  const both = list('b', '2026-11-28T10:00:00Z', [item('comment', '1. Nc3 d5 2. d4 Bf5', '3. f3', { detail: ['now: Prepares e4.'] }), l.items[0]!]);
  assert.equal(positionSummary(entries(both), chapter('1. Nc3 d5 2. d4 Bf5 3. f3 { Prepares e4. } (3. e3) 3... e6 4. e4'), [both]).text, 'My move is now 3. f3, in place of 3. e3, which stays as a side line. New comment.');
});

test('the comment: said only for what the replies do not explain; new and removed as they are', () => {
  const comment = (detail: string[], name = 'a', created = '2026-11-28T10:00:00Z') => list(name, created, [item('comment', LEAD, '5. Bd3', { detail })].map((i) => ({ ...i, at: [...i.at.slice(0, -1), 'Nbd7', 'Bd3'], lead: `${LEAD} Nbd7` })));
  const sum = (l: ReviewList[], movetext: string) => positionSummary(entries(...l), chapter(`${LEAD} Nbd7 5. Bd3 ${movetext}`), l).text;
  // Its words alone.
  const words = comment(['was: Develops.', 'now: Develops, and eyes h7.']);
  assert.equal(sum([words], '{ Develops, and eyes h7. }'), 'The comment changed.');
  // A line's own moves changed, the same reply.
  const line = comment(['was: (5... g6 6. h4)', 'now: (5... g6 6. Nf3)']);
  assert.equal(sum([line], '{ (5... g6 6. Nf3) }'), 'The comment changed.');
  // New, with and without lines; removed.
  assert.equal(sum([comment(['now: Develops.'])], '{ Develops. }'), 'New comment.');
  assert.equal(sum([comment(['now: (5... g6 6. h4) (5... e6 6. g4)'])], '{ (5... g6 6. h4) (5... e6 6. g4) }'), 'New comment, with the clickable lines 5... g6 6. h4 and 5... e6 6. g4.');
  assert.equal(sum([comment(['was: Develops.', 'now: (none)'])], ''), 'The comment was removed.');
  // A line left the comment because its reply is drilled now: said as that, and the words around it are not "changed".
  const left = comment(['was: Against ...g6, h4; against ...e6, g4.\n(5... g6 6. h4) (5... e6 6. g4)', 'now: Against ...e6, g4: (5... e6 6. g4)']);
  assert.equal(sum([left], '{ Against ...e6, g4: (5... e6 6. g4) } 5... g6 6. h4'), '5... g6 6. h4 is drilled now, no longer a clickable line in the comment.');
  // It left and is nowhere; and one that came with no reply taken out.
  assert.equal(sum([left], '{ Against ...e6, g4: (5... e6 6. g4) }'), 'The comment no longer shows 5... g6 6. h4.');
  const came = comment(['was: Develops.', 'now: Develops. (5... g6 6. h4)']);
  assert.equal(sum([came], '{ Develops. (5... g6 6. h4) }'), 'New clickable line in the comment: 5... g6 6. h4.');
  // Added after the old text, as chapter-diff writes it: the old text is what stood before.
  const after = comment(['added after the old text: (5... g6 6. h4)']);
  assert.equal(sum([after], '{ Develops.\n(5... g6 6. h4) }'), 'New clickable line in the comment: 5... g6 6. h4.');
  assert.equal(sum([comment(['added after the old text: Castle long next.'])], '{ Develops.\nCastle long next. }'), 'The comment changed.');
  assert.equal(sum([after], ''), 'The comment was removed.', 'the old text went with what was added');
  // Two lists: from before the older one to the chapter now. Written and taken away again; changed and changed back.
  const wrote = comment(['now: (5... g6 6. h4)'], 'older', '2026-11-27T10:00:00Z');
  const took = comment(['was: (5... g6 6. h4)', 'now: (none)']);
  assert.equal(sum([took, wrote], ''), 'The comment an earlier list added is gone again.');
  const there = comment(['was: Develops.', 'now: Develops, and eyes h7.'], 'older', '2026-11-27T10:00:00Z');
  const back = comment(['was: Develops, and eyes h7.', 'now: Develops.']);
  assert.equal(sum([back, there], '{ Develops. }'), 'The comment reads as it did before these lists.');
  // With a reply made a line of it, the comment's own change needs no sentence.
  const removed = list('r', '2026-11-28T10:00:00Z', [{ ...item('removed', `${LEAD} Nbd7 5. Bd3`, 'g6 6. h4') }, ...comment(['was: Develops.', 'now: Develops. Against ...g6, h4: (5... g6 6. h4)']).items]);
  assert.equal(sum([removed], '{ Develops. Against ...g6, h4: (5... g6 6. h4) }'), '5... g6 6. h4 is now a clickable line in the comment, no longer drilled.');
});

test('arrows, a glyph, the order of side lines; a question alone has no summary', () => {
  const l = list('a', '2026-11-28T10:00:00Z', [
    item('arrows', LEAD, 'Bf5', { detail: ['added Gd4d5'] }),
    item('glyphs', LEAD, 'Bf5', { detail: ['none → !'] }),
    item('order', LEAD, 'Bf5', { detail: ['e6, h6 → h6, e6'] }),
    item('question', LEAD, 'Bf5', { text: 'Drill 5. f3 here?' }),
    item('question', LEAD, 'Bg4', { text: 'And here?' }),
  ]);
  const now = chapter(`${LEAD} Bf5 (4... Bg4) 5. f3`);
  assert.equal(positionSummary(entries(l).slice(0, 4), now, [l]).text, 'Arrows changed. The glyph changed (none → !). The side lines are in another order.');
  assert.deepEqual(positionSummary(entries(l).slice(4), now, [l]), { text: '', own: false });
});

test('a summary the session wrote wins, when the newest list at the position has it', () => {
  const said = '8... h6 9. Bxf6 and 8... d4 9. exd4 are clickable lines now: each is reached about 1 in 14,000 games and easy to answer.';
  const low = { ...LOW, items: LOW.items.map((i, n) => (n === 1 ? { ...i, summary: said } : i)) };
  assert.deepEqual(positionSummary(at(entries(low), B4_AT), AFTER_LOW, [low]), { text: said, own: true });
  // A newer list changed the position since and wrote none: the older list's sentence is no longer true, so the computed one.
  const lists = [DIFFICULTY, low];
  const stacked = positionSummary(at(entries(...lists), B4_AT), TODAY, lists);
  assert.equal(stacked.own, false);
  assert.match(stacked.text, /^8\.\.\. h6 9\. Bxf6 and 8\.\.\. d4 9\. exd4 are drilled again/);
  // The newer list's own.
  const newer = { ...DIFFICULTY, items: DIFFICULTY.items.map((i, n) => (n === 0 ? { ...i, summary: 'Both drilled again: each is hard to find.' } : i)) };
  assert.deepEqual(positionSummary(at(entries(newer, low), B4_AT), TODAY, [newer, low]), { text: 'Both drilled again: each is hard to find.', own: true });
});

test('every move with its number: a change after White\'s move takes that move\'s number', () => {
  assert.equal(numbered('1. Nc3 d5 2. d4 Nf6 3. Bf4 a6 4. e3 c5 5. dxc5 Nc6 6. a3 e5 7. Bg5 Be6 8. b4', 'h6 9. Bxf6'), '8... h6 9. Bxf6');
  assert.equal(numbered('1. Nc3 d5 2. d4 Bf5', '3. f3'), '3. f3');
  assert.equal(numbered('1. Nc3', 'd5'), '1... d5');
  assert.equal(numbered('', '1. Nc3 d5'), '1. Nc3 d5');
  assert.equal(numbered('', '4... Nf6'), '4... Nf6', 'a chapter that starts with Black to move');
});
