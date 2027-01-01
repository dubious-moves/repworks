// Time travel and the per-device training settings (PLAN.md §5.17).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import type { NormalMove } from 'chessops/types';
import { positionKeyOf } from '../../../src/core/chess/positionKey.ts';
import { standardUci } from '../../../src/core/chess/uci.ts';
import { repertoireCard } from '../../../src/core/progress/cards.ts';
import type { KnownEvent } from '../../../src/core/progress/events.ts';
import { Replay } from '../../../src/core/progress/replay.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { indexStudies } from '../../../src/core/repertoire/index.ts';
import { todaysQueue } from '../../../src/core/train/queue.ts';
import { DEFAULT_TRAIN } from '../../../src/core/train/settings.ts';
import { dayOf, optionsFor, type SessionKind } from '../../../src/app/train.ts';
import { decidingNow, offsetLabel, setTimeOffset, timeOffset } from '../../../src/app/time.ts';
import { DEFAULT_PACE, moveMs, parsePace, pausesOf } from '../../../src/app/pace.ts';
import { DEFAULT_PREFS, parsePrefs, plyLimitMove } from '../../../src/app/trainPrefs.ts';
import { shiftedClock } from '../../../src/platform/browser.ts';
import { asDevice, iso } from '../../support/reviewHistory.ts';

const HOUR = 3_600_000;

test('the deciding clock runs the offset ahead of the real one; sleeps are real', () => {
  setTimeOffset(4 * HOUR);
  assert.equal(timeOffset.peek(), 4 * HOUR);
  const before = Date.now();
  const now = decidingNow();
  assert.ok(now - before >= 4 * HOUR && now - Date.now() <= 4 * HOUR);
  setTimeOffset(-5);
  assert.equal(timeOffset.peek(), 0, 'never behind now');
  setTimeOffset(0);
  let offset = 1000;
  const clock = shiftedClock(() => offset);
  assert.ok(Math.abs(clock.now() - Date.now() - 1000) < 50);
  offset = 0;
  assert.ok(Math.abs(clock.now() - Date.now()) < 50);
});

test('the banner says the offset as it was chosen', () => {
  assert.equal(offsetLabel(HOUR), '+1 hour');
  assert.equal(offsetLabel(24 * HOUR), '+1 day');
  assert.equal(offsetLabel(168 * HOUR), '+1 week');
  assert.equal(offsetLabel(72 * HOUR), '+3 days');
  assert.equal(offsetLabel(5 * HOUR), '+5 hours');
  assert.equal(offsetLabel(1.5 * HOUR), '+90 minutes');
});

test('time travel: a move taught now is due at +4 hours, and its review recorded at the real time is an early one', () => {
  const parsed = parseChapterFile('[Orientation "white"]\n\n1. e4 e5 *\n', 'Chapter1');
  assert.ok(parsed.ok);
  const ix = indexStudies([{ sid: 'Study001', kind: 'repertoire', chapters: [parsed.chapter] }]);
  const e4 = repertoireCard(positionKeyOf(Chess.default()), standardUci(Chess.default(), parseSan(Chess.default(), 'e4') as NormalMove));
  const real = Date.UTC(2026, 11, 1, 9);
  const taught: KnownEvent = { v: 1, n: 1, t: iso(real), k: 'taught', card: e4 };
  const replay = new Replay();
  replay.add(asDevice('dev1', [taught]));
  // At the real time the move waits for its step; at +4 hours, the day's bounds and the step move.
  assert.equal(todaysQueue(ix, replay.states, DEFAULT_TRAIN, dayOf(real + 60_000)).due.length, 0);
  const ahead = dayOf(real + 60_000 + 4 * HOUR);
  assert.deepEqual(todaysQueue(ix, replay.states, DEFAULT_TRAIN, ahead).due.map((d) => d.card), [e4]);
  // A day ahead, the move taught counts to the real day only: the shifted day has room again.
  assert.equal(todaysQueue(ix, replay.states, DEFAULT_TRAIN, dayOf(real + 24 * HOUR)).taughtToday, 0);
  // Answered right a minute after it was taught (the real time): stability is FSRS's first Good.
  const early = new Replay();
  early.add(asDevice('dev1', [taught, { v: 1, n: 2, t: iso(real + 60_000), k: 'review', card: e4, g: 3 }]));
  const onTime = new Replay();
  onTime.add(asDevice('dev1', [taught, { v: 1, n: 2, t: iso(real + 4 * HOUR), k: 'review', card: e4, g: 3 }]));
  const a = early.states.get(e4)!.card;
  const b = onTime.states.get(e4)!.card;
  assert.equal(a.lastReview, real + 60_000);
  assert.ok(a.due! < b.due!, 'scheduled from the real time of the answer');
});

test('the pace: defaults, the old preset kept, each field checked, the custom speed and pauses', () => {
  assert.deepEqual(parsePace(null), DEFAULT_PACE);
  assert.deepEqual(parsePace('not json'), DEFAULT_PACE);
  assert.equal(parsePace(null, 'fast').pace, 'fast');
  assert.equal(parsePace(null, 'sprint').pace, 'normal');
  assert.equal(moveMs(parsePace(JSON.stringify({ pace: 'fastest' }))), 250);
  const custom = parsePace(JSON.stringify({ pace: 'custom', customMs: 180, lineEndMs: 1500, lookMs: 400 }));
  assert.equal(moveMs(custom), 180);
  assert.deepEqual(pausesOf(custom), { lineEndMs: 1500, lookMs: 400 });
  // Out of range, fractional or mistyped: the default (a pause: unset).
  assert.deepEqual(parsePace(JSON.stringify({ pace: 'custom', customMs: 20, lineEndMs: 99999, lookMs: 1.5 })), { pace: 'custom', customMs: DEFAULT_PACE.customMs });
  assert.deepEqual(pausesOf(parsePace(JSON.stringify({ lineEndMs: '900' }))), {});
});

test('the per-device settings: defaults, each field checked', () => {
  assert.deepEqual(parsePrefs(null), DEFAULT_PREFS);
  assert.deepEqual(parsePrefs('not json'), DEFAULT_PREFS);
  const stored = { newMoves: 'sequence', sequenceLength: 8, lineEnd: 'go', startQueue: 'start', startLearn: 'first', autoPlayQueue: 'session', autoPlayLearn: 'off', repetitions: 3, mistakeRetries: 0, comments: 'important', commentsAt: 'line', plyLimit: 14, reviewOrder: 'priority', skipSettled: true };
  assert.deepEqual(parsePrefs(JSON.stringify(stored)), stored);
  assert.deepEqual(parsePrefs(JSON.stringify({ autoPlayQueue: 'always', autoPlayLearn: 1, startQueue: 3, sequenceLength: 0, repetitions: 0, mistakeRetries: 1.5, comments: 'some' })), DEFAULT_PREFS);
  // Where a line branches from the last: the queue's only (§5.121).
  assert.deepEqual(parsePrefs(JSON.stringify({ startQueue: 'branch', startLearn: 'branch' })), { ...DEFAULT_PREFS, startQueue: 'branch' });
  // Lines from the comments quizzed in review by default (§5.98).
  assert.equal(DEFAULT_PREFS.comments, 'all');
  // From the comments at the line's end by default (§5.286, the owner, 2026-12-14); anything else read so.
  assert.equal(DEFAULT_PREFS.commentsAt, 'end');
  assert.equal(parsePrefs(JSON.stringify({ commentsAt: 'middle' })).commentsAt, 'end');
  // Repetitions 2 and mistakes retried twice in a row by default (the owner's request, 2026-10-08).
  assert.equal(DEFAULT_PREFS.repetitions, 2);
  assert.equal(DEFAULT_PREFS.mistakeRetries, 2);
  // Reviews by recall unless set to by priority (§5.251, the owner, 2026-12-05); anything else read as by recall.
  assert.equal(DEFAULT_PREFS.reviewOrder, 'recall');
  assert.equal(parsePrefs(JSON.stringify({ reviewOrder: 'random' })).reviewOrder, 'recall');
  assert.equal(parsePrefs(JSON.stringify({ reviewOrder: 'priority' })).reviewOrder, 'priority');
  // Every mistake retried unless he leaves out those right twice in a row (§5.341).
  assert.equal(DEFAULT_PREFS.skipSettled, false);
  assert.equal(parsePrefs(JSON.stringify({ skipSettled: 'yes' })).skipSettled, false);
});

test('the settings stored before §5.113: one auto-play for both; from the start played, or asked (auto-play off there)', () => {
  const old = (v: object) => parsePrefs(JSON.stringify(v));
  assert.deepEqual(old({ autoPlay: 'session', startQueue: 'auto', startLearn: 'first' }), { ...DEFAULT_PREFS, autoPlayQueue: 'session', autoPlayLearn: 'session', startQueue: 'start', startLearn: 'first' });
  assert.deepEqual(old({ autoPlay: 'difficult', startQueue: 'first', startLearn: 'ask' }), { ...DEFAULT_PREFS, autoPlayQueue: 'difficult', autoPlayLearn: 'off', startQueue: 'first', startLearn: 'start' });
  assert.deepEqual(old({ startQueue: 'ask' }), { ...DEFAULT_PREFS, autoPlayQueue: 'off', startQueue: 'start' });
});

test('each session kind runs with its settings: the queue starts as set for it, the queue and Learn wait or go on, retry and the views keep their walk', () => {
  const prefs = { ...DEFAULT_PREFS, newMoves: 'try' as const, startQueue: 'start' as const, autoPlayQueue: 'session' as const, autoPlayLearn: 'off' as const, repetitions: 3, mistakeRetries: 1 };
  const common = { tryNew: true, sequence: 0, repetitions: 3, retryMistakes: 1, plyLimit: 0 };
  // The lines from the comments in review: the queue and a line picked (§5.98). Auto-play set apart
  // for the queue and for a line picked or learned (§5.113).
  assert.deepEqual(optionsFor({ kind: 'queue' }, prefs), { ...common, retryShown: true, autoPlay: 'session', lineStart: 'start', holdLineEnd: true, comments: 'all', commentsAt: 'end' });
  assert.deepEqual(optionsFor({ kind: 'show', scope: 's' }, prefs), { ...common, retryShown: true, autoPlay: 'session', lineStart: 'start', holdLineEnd: true });
  assert.equal(optionsFor({ kind: 'queue' }, { ...prefs, lineEnd: 'go' }).holdLineEnd, false);
  assert.deepEqual(optionsFor({ kind: 'line', sid: 's', cid: 'c', at: ['e4'] }, prefs), { ...common, retryShown: true, autoPlay: 'off', lineStart: 'start', comments: 'all', commentsAt: 'end' });
  // Show and grade retries a review's mistakes, not Learn's (the owner's request, 2026-10-19).
  assert.deepEqual(optionsFor({ kind: 'learn', sid: 's', cid: 'c' }, prefs), { ...common, autoPlay: 'off', lineStart: 'start', holdLineEnd: true, lineEndPaces: 4 });
  assert.deepEqual(optionsFor({ kind: 'learn', sid: 's', cid: 'c' }, { ...prefs, lineEnd: 'go' }).holdLineEnd, false);
  const sequence = optionsFor({ kind: 'queue' }, { ...prefs, newMoves: 'sequence', sequenceLength: 3 });
  assert.equal(sequence.tryNew, false);
  assert.equal(sequence.sequence, 3);
  const kinds: SessionKind[] = [{ kind: 'retry' }, { kind: 'drill' }, { kind: 'pinned', all: true }, { kind: 'play', sid: 's', cid: 'c', at: [] }];
  for (const kind of kinds) assert.deepEqual(optionsFor(kind, prefs), {});
});

test('the ply limit (§5.194): stored per device, off by default, out of range is off; given to the walking sessions only', () => {
  assert.equal(DEFAULT_PREFS.plyLimit, 0);
  assert.equal(parsePrefs(JSON.stringify({ plyLimit: 16 })).plyLimit, 16);
  for (const bad of [-1, 1.5, 'x', 999]) assert.equal(parsePrefs(JSON.stringify({ plyLimit: bad })).plyLimit, 0);
  const prefs = { ...DEFAULT_PREFS, plyLimit: 12 };
  const kinds: SessionKind[] = [{ kind: 'queue' }, { kind: 'show' }, { kind: 'difficult' }, { kind: 'line', sid: 's', cid: 'c', at: [] }, { kind: 'learn', sid: 's', cid: 'c' }];
  for (const k of kinds) assert.equal(optionsFor(k, prefs).plyLimit, 12, k.kind);
  for (const k of [{ kind: 'retry' }, { kind: 'drill' }, { kind: 'play', sid: 's', cid: 'c', at: [] }] as SessionKind[]) assert.equal(optionsFor(k, prefs).plyLimit, undefined, k.kind);
  assert.deepEqual([1, 2, 16, 21, 22, 23].map(plyLimitMove), ['after White’s 1st move', 'after Black’s 1st move', 'after Black’s 8th move', 'after White’s 11th move', 'after Black’s 11th move', 'after White’s 12th move']);
});
