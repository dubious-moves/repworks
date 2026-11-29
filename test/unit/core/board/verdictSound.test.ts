// The sound a verdict gets on the Chessnut Move (PLAN.md §5.229): four recorded sounds for the
// storm's five bands. Controls (each run once, 2026-11-29, and each failed the test named):
// - 'ok' made silent instead of the mistake sound: "each band's sound" and "an inaccuracy and a
//   mistake share a sound";
// - 'bad' given the blunder sound: the same two;
// - `top` ignored: "the top move is the best move's sound, whatever its band".
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { verdictSoundFor } from '../../../../src/core/board/verdictSound.ts';

test('each band’s sound', () => {
  assert.equal(verdictSoundFor({ band: 'great' }), 'best');
  assert.equal(verdictSoundFor({ band: 'good' }), 'good');
  assert.equal(verdictSoundFor({ band: 'ok' }), 'mistake');
  assert.equal(verdictSoundFor({ band: 'bad' }), 'mistake');
  assert.equal(verdictSoundFor({ band: 'blunder' }), 'blunder');
});

test('an inaccuracy and a mistake share a sound', () => {
  assert.equal(verdictSoundFor({ band: 'ok' }), verdictSoundFor({ band: 'bad' }));
  assert.notEqual(verdictSoundFor({ band: 'bad' }), verdictSoundFor({ band: 'blunder' }));
});

test('the top move is the best move’s sound, whatever its band', () => {
  assert.equal(verdictSoundFor({ band: 'good', top: true }), 'best');
});

test('no verdict, no sound', () => {
  assert.equal(verdictSoundFor({ band: 'unknown' }), undefined);
  assert.equal(verdictSoundFor({ band: 'unanswered' }), undefined);
});
