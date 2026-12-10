// Storm answers in the progress log (PLAN.md §5.41): the event kind, what is done and missed, the
// deal order, and the record. lichessable's retention rule (dev/check-storm.js section 15) and its
// record's denominators (section 9 of its second half), read from events.
//
// Controls re-run on this port (2026-10-07), each failing exactly the named assertions:
// - the draw sorting misses first (hardest first, the rule §14.15 reversed) → "the deal order";
// - `unknown` counted as graded → "the record's denominators".
// Controls for the spread (2026-10-08), each failing exactly the named assertions:
// - `drawOrder` on the raw count instead of the bucket → "reach is a bucket";
// - `takeSpread` reduced to `queue.shift()` → both "the spread" tests;
// - the recent window unioned into `dealt` (one tier) → "the spread: recent is a preference".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatEvent, parseLog, type KnownEvent } from '../../../../src/core/progress/events.ts';
import { toDeviceEvents, type DeviceEvent } from '../../../../src/core/progress/replay.ts';
import { stormCard, puzzleCard } from '../../../../src/core/progress/cards.ts';
import type { PositionKey } from '../../../../src/core/chess/positionKey.ts';
import { STORM as C } from '../../../../src/core/storm/config.ts';
import { drawOrder, noteRecent, reachBucket, stormAnswer, stormHistories, stormHistory, takeSpread } from '../../../../src/core/storm/store.ts';
import { averageWp, foundShare, recordOver, scopeProgress, stormRecord } from '../../../../src/core/storm/record.ts';

const DAY = 86_400_000;
const KEY = 'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq -' as PositionKey;

test('the storm kind: read, written in a fixed order, bad fields refused, an old reader skipping it', () => {
  const line = '{"v":1,"n":4,"t":"2026-10-07T10:00:00.000Z","k":"storm","card":"s|' + KEY + '","b":"good","u":"g1f3","wp":34,"m":"set","c":"S1/c1"}';
  const { lines, problems } = parseLog(line);
  assert.deepEqual(problems, []);
  const e = lines[0]!.event as KnownEvent;
  assert.deepEqual(e, { v: 1, n: 4, t: '2026-10-07T10:00:00.000Z', k: 'storm', card: 's|' + KEY, b: 'good', u: 'g1f3', wp: 34, m: 'set', c: 'S1/c1' });
  assert.equal(formatEvent(e), line);
  const bad = (fields: string) => parseLog('{"v":1,"n":1,"t":"2026-10-07T10:00:00.000Z","k":"storm",' + fields + '}').problems.length;
  assert.equal(bad('"card":"r|x|e2e4","b":"good"'), 1);
  assert.equal(bad('"card":"z|AbC12","b":"fine"'), 1);
  assert.equal(bad('"card":"z|AbC12","b":"good","u":"e9e4"'), 1);
  assert.equal(bad('"card":"z|AbC12","b":"good","wp":2.5'), 1);
  assert.equal(bad('"card":"z|AbC12","b":"good","m":"storm"'), 1);
  assert.equal(bad('"card":"z|AbC12","b":"good","c":"nochapter"'), 1);
  assert.equal(bad('"card":"z|AbC12","b":"blunder"'), 0);
  // A reader that doesn't know the kind (v 2, say) keeps the line and skips it.
  const later = parseLog('{"v":2,"n":5,"t":"2026-10-07T10:00:00.000Z","k":"storm","card":"s|x","b":"new"}');
  assert.deepEqual([later.problems.length, later.lines[0]!.event], [0, undefined]);
  assert.deepEqual(stormAnswer(stormCard(KEY), 'bad', { uci: 'a2a3', wp: 12.34, chapter: 'S1/c1' }), { k: 'storm', card: 's|' + KEY, b: 'bad', u: 'a2a3', wp: 123, c: 'S1/c1' });
  assert.deepEqual(stormAnswer(puzzleCard('AbC12'), 'great', { set: true }), { k: 'storm', card: 'z|AbC12', b: 'great', m: 'set' });
});

let n = 0;
const ev = (device: string, card: string, b: string, t: number, extra = ''): DeviceEvent =>
  toDeviceEvents(device, parseLog(`{"v":1,"n":${++n},"t":"${new Date(t).toISOString()}","k":"storm","card":"${card}","b":"${b}"${extra}}`).lines)[0]!;

test('done: answered well on any device, for 60 days; a later miss brings it back', () => {
  const now = Date.UTC(2026, 9, 7);
  const card = stormCard(KEY);
  assert.deepEqual(stormHistory([ev('phone', card, 'great', now - DAY)], now, C), { done: true, misses: 0, answers: 1, last: now - DAY });
  assert.equal(stormHistory([ev('phone', card, 'good', now - 61 * DAY)], now, C).done, false);
  assert.equal(stormHistory([ev('desk', card, 'good', now - 2 * DAY), ev('phone', card, 'blunder', now - DAY)], now, C).done, false);
  assert.equal(stormHistory([ev('desk', card, 'ok', now - 2 * DAY)], now, C).done, false);
  // Near the epoch: a clean answer at t 0 is no answer (lichessable's zero-tombstone trap, §29).
  assert.equal(stormHistory([ev('desk', card, 'good', 0)], 1000, C).done, false);
});

test('misses: answers since the last clean one, unknown aside', () => {
  const now = Date.UTC(2026, 9, 7);
  const card = puzzleCard('AbC12');
  const h = stormHistory([ev('d', card, 'blunder', now - 5), ev('d', card, 'unknown', now - 4), ev('d', card, 'ok', now - 3)], now, C);
  assert.deepEqual([h.done, h.misses, h.answers], [false, 2, 3]);
  const all = stormHistories([card, 'r|x|e2e4', stormCard(KEY)], (c) => (c === card ? [ev('d', card, 'bad', now - 1)] : []), now, C);
  assert.deepEqual([...all.keys()], [card, stormCard(KEY)]);
});

test('the deal order: done left out, unseen first, misses to the back, then deepened, then reach', () => {
  const h = new Map([
    ['s|done', { done: true, misses: 0, answers: 1 }],
    ['s|missed2', { done: false, misses: 2, answers: 2 }],
    ['s|missed1', { done: false, misses: 1, answers: 1 }],
  ]);
  const items = [{ card: 's|done' }, { card: 's|missed2' }, { card: 's|missed1' }, { card: 's|new', games: 40 }, { card: 's|newdeep', deep: true }, { card: 's|newreach', games: 5000 }];
  assert.deepEqual(
    drawOrder(items, h, () => 0.5).map((i) => i.card),
    ['s|newdeep', 's|newreach', 's|new', 's|missed1', 's|missed2'],
  );
});

test('reach is a bucket: one line end’s exact count no longer deals its positions in a row', () => {
  assert.deepEqual([reachBucket(0, 4), reachBucket(9, 4), reachBucket(10, 4), reachBucket(999, 4), reachBucket(1e6, 4), reachBucket(null, 4), reachBucket(undefined, 4)], [0, 0, 1, 2, 4, 4, 4]);
  // Two line ends of 1,234 and 1,567 games: one bucket, so the random term mixes their positions.
  const items = [
    { card: 's|a1', games: 1567 },
    { card: 's|a2', games: 1567 },
    { card: 's|a3', games: 1567 },
    { card: 's|b1', games: 1234 },
    { card: 's|b2', games: 1234 },
  ];
  const dice = [0.9, 0.7, 0.5, 0.1, 0.3];
  let i = 0;
  assert.deepEqual(
    drawOrder(items, new Map(), () => dice[i++]!).map((x) => x.card),
    ['s|b1', 's|b2', 's|a3', 's|a2', 's|a1'],
  );
  // Unknown is the top bucket (lichessable §14.19): not recorded is never "no games".
  assert.deepEqual(drawOrder([{ card: 's|few', games: 3 }, { card: 's|unknown' }], new Map(), () => 0.5).map((x) => x.card), ['s|unknown', 's|few']);
});

test('the spread: one card per line end before any comes round again, the head when nothing else', () => {
  const key = (t: { line: string }) => t.line;
  const q = [{ id: 1, line: 'A' }, { id: 2, line: 'A' }, { id: 3, line: 'B' }, { id: 4, line: '' }, { id: 5, line: 'C' }];
  const dealt = new Set<string>();
  const order: number[] = [];
  for (let t = takeSpread(q, key, dealt, new Set()); t; t = takeSpread(q, key, dealt, new Set())) {
    order.push(t.id);
    dealt.add(t.line);
  }
  // A, then B, then the unattributed card (an empty key never blocks), then C; A's second last.
  assert.deepEqual(order, [1, 3, 4, 5, 2]);
  assert.equal(takeSpread([], key, dealt, new Set()), undefined);
  // Every line dealt: the head, never withheld.
  const all = [{ id: 7, line: 'A' }, { id: 8, line: 'B' }];
  assert.equal(takeSpread(all, key, new Set(['A', 'B']), new Set())!.id, 7);
  assert.equal(all.length, 1);
});

test('the spread: recent is a preference behind this session’s rule, never a filter', () => {
  const key = (t: { line: string }) => t.line;
  // B was dealt in a recent session, A in this one: C first, then B (recent beats a repeat), then A.
  const q = () => [{ id: 1, line: 'A' }, { id: 2, line: 'B' }, { id: 3, line: 'C' }];
  const dealt = new Set(['A']);
  const recent = new Set(['B']);
  const a = q();
  assert.deepEqual([takeSpread(a, key, dealt, recent)!.id, takeSpread(a, key, dealt, recent)!.id, takeSpread(a, key, dealt, recent)!.id], [3, 2, 1]);
  // Everything recent: still dealt, in order.
  assert.equal(takeSpread(q(), key, new Set(), new Set(['A', 'B', 'C']))!.id, 1);
  // The window: an entry moved, not duplicated, the oldest out.
  assert.deepEqual(noteRecent(['a', 'b', 'c'], 'a', 3), ['b', 'c', 'a']);
  assert.deepEqual(noteRecent(['a', 'b', 'c'], 'd', 3), ['b', 'c', 'd']);
  assert.deepEqual(noteRecent(['a'], '', 3), ['a']);
});

test('the record’s denominators: positions and puzzles apart, unknown out, by chapter, sets marked', () => {
  const t = Date.UTC(2026, 9, 7);
  const events = [
    ev('d', 's|a', 'great', t, ',"wp":0,"c":"S1/c1"'),
    ev('d', 's|b', 'ok', t, ',"wp":80,"c":"S1/c1"'),
    ev('d', 's|c', 'unknown', t, ',"c":"S1/c2"'),
    ev('d', 's|d', 'good', t, ',"wp":40,"m":"set","c":"S1/c2"'),
    ev('d', 'z|P1', 'blunder', t, ',"c":"S1/c1"'),
    ev('d', 'z|P2', 'great', t - DAY),
  ];
  const r = stormRecord(events);
  assert.deepEqual([r.positions.answered, r.positions.graded, r.positions.found, r.positions.set], [4, 3, 2, 1]);
  assert.equal(foundShare(r.positions)!.toFixed(1), '66.7');
  assert.equal(averageWp(r.positions), 4);
  assert.deepEqual([r.puzzles.answered, r.puzzles.found], [2, 1]);
  assert.deepEqual(r.chapters.get('S1/c1')!.positions.bands, { great: 1, good: 0, ok: 1, bad: 0, blunder: 0, unknown: 0 });
  assert.equal(r.chapters.get('S1/c1')!.puzzles.answered, 1);
  assert.equal(stormRecord(events, t).puzzles.answered, 1);
  assert.equal(foundShare(stormRecord([]).positions), null);
});

test('the record of a study or a chapter (the storm page’s scope): its chapters added up', () => {
  const t = Date.UTC(2026, 9, 7);
  const r = stormRecord([
    ev('d', 's|a', 'great', t, ',"wp":0,"c":"S1/c1"'),
    ev('d', 's|b', 'bad', t, ',"wp":120,"c":"S1/c2"'),
    ev('d', 's|c', 'good', t, ',"wp":20,"m":"set","c":"S2/c1"'),
    ev('d', 's|d', 'unknown', t, ',"c":"S1/c2"'),
    ev('d', 'z|P1', 'great', t, ',"c":"S1/c1"'),
    ev('d', 's|e', 'great', t),
  ]);
  const study = recordOver(r, (k) => k.startsWith('S1/'));
  assert.deepEqual([study.positions.answered, study.positions.graded, study.positions.found, study.positions.set], [3, 2, 1, 0]);
  assert.deepEqual(study.positions.bands, { great: 1, good: 0, ok: 0, bad: 1, blunder: 0, unknown: 1 });
  assert.equal(averageWp(study.positions), 6);
  assert.equal(study.puzzles.answered, 1);
  const other = recordOver(r, (k) => k === 'S2/c1');
  assert.deepEqual([other.positions.answered, other.positions.set, other.puzzles.answered], [1, 1, 0]);
  // An answer naming no chapter is the whole record's only.
  assert.equal(r.positions.answered, 5);
  assert.equal(recordOver(r, () => true).positions.answered, 4);
});

test('a set of positions\u2019 progress (a checklist line\u2019s storm, §5.272): asked, done, missed, and the last week apart', () => {
  const t = Date.UTC(2026, 11, 10);
  const events = [
    ev('d', 's|a', 'ok', t - 20 * DAY, ',"wp":80,"c":"S1/c1"'),
    ev('d', 's|a', 'great', t - 2 * DAY, ',"wp":0,"c":"S1/c1"'),
    ev('d', 's|b', 'blunder', t - DAY, ',"wp":300,"c":"S1/c1"'),
    ev('d', 's|c', 'good', t - 30 * DAY, ',"wp":20,"c":"S1/c2"'),
    ev('d', 's|d', 'great', t - DAY, ',"wp":0,"c":"S1/c3"'),
    ev('d', 'z|P1', 'great', t - DAY, ',"c":"S1/c1"'),
  ];
  const by = (card: string) => events.filter((e) => 'card' in (e.event as object) && (e.event as { card: string }).card === card);
  // Positions a, b, c, e of the line; d is another line's, a puzzle never counts.
  const p = scopeProgress(['s|a', 's|b', 's|c', 's|e'], by, t, C, 7 * DAY);
  assert.deepEqual([p.positions, p.asked, p.done, p.missed], [4, 3, 2, 1]);
  assert.deepEqual([p.all.answered, p.all.found, p.all.graded], [4, 2, 4]);
  assert.deepEqual([p.recent.answered, p.recent.found], [2, 1]);
  assert.equal(p.last, t - DAY);
  // A line's puzzles (§5.274): the `z|` cards' answers are the other half of the record, the positions' not counted in it.
  const pz = scopeProgress(['z|P1', 'z|P2'], by, t, C, 7 * DAY, 'puzzles');
  assert.deepEqual([pz.positions, pz.asked, pz.done, pz.all.answered, pz.all.found, pz.recent.answered], [2, 1, 1, 1, 1, 1]);
  assert.equal(scopeProgress(['s|a'], by, t, C, 7 * DAY, 'puzzles').all.answered, 0);
  // Nothing answered: no last time, empty rows.
  const none = scopeProgress(['s|x'], () => [], t, C, 7 * DAY);
  assert.deepEqual([none.asked, none.done, none.missed, none.all.answered, none.last], [0, 0, 0, 0, undefined]);
});
