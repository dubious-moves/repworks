// The pure parts of scripts/score-compare.ts (PLAN.md §5.294): the logistic fit and its folds, the
// sharpness of a position and where a line of play comes to rest.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pairZ, crossValidated, engineP, fitLogistic, logit, mean, pawnsOf, playLine, predictLogistic, settle, sharpness, sigmoid, solve, squaredErrors } from '../../../scripts/score-compare-lib.ts';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

test('solve: a small linear system', () => {
  const x = solve([[2, 1], [1, 3]], [5, 10]);
  assert.ok(Math.abs(x[0]! - 1) < 1e-9 && Math.abs(x[1]! - 3) < 1e-9);
});

test('fitLogistic finds the slope and intercept of data drawn from one', () => {
  const rows: number[][] = [];
  const y: number[] = [];
  // Expected outcomes as the target (a fit to soft labels recovers the generating curve exactly).
  for (let x = -4; x <= 4; x += 0.05) {
    rows.push([x]);
    y.push(sigmoid(0.7 * x - 0.2));
  }
  const w = fitLogistic(rows, y, 0);
  assert.ok(Math.abs(w[0]! + 0.2) < 1e-3, `intercept ${w[0]}`);
  assert.ok(Math.abs(w[1]! - 0.7) < 1e-3, `slope ${w[1]}`);
  assert.ok(Math.abs(predictLogistic(w, [1]) - sigmoid(0.5)) < 1e-3);
});

test('fitLogistic takes draws as half a point', () => {
  const w = fitLogistic([[0], [0], [0], [0]], [1, 0, 0.5, 0.5], 0);
  assert.ok(Math.abs(sigmoid(w[0]!) - 0.5) < 1e-6);
});

test('crossValidated predicts every row from folds that do not hold it, and beats no model on noise', () => {
  const rows: number[][] = [];
  const y: number[] = [];
  let s = 12345;
  const rand = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let i = 0; i < 600; i++) {
    const x = rand() * 4 - 2;
    rows.push([x]);
    y.push(rand() < sigmoid(1.5 * x) ? 1 : 0);
  }
  const p = crossValidated(rows, y, 10, 1);
  assert.ok(p.every((v) => v > 0 && v < 1));
  const model = mean(squaredErrors(p, y));
  const none = mean(squaredErrors(y.map(() => mean(y)), y));
  assert.ok(model < none - 0.03, `${model} against ${none}`);
  // The same folds again: the same numbers.
  assert.deepEqual(crossValidated(rows, y, 10, 1), p);
});

test('the engine as White\'s expected score, and its features', () => {
  assert.equal(engineP({ cp: 0 }), 0.5);
  assert.ok(engineP({ cp: 300 }) > 0.7 && engineP({ cp: -300 }) < 0.3);
  assert.ok(engineP({ mate: 3 }) > 0.95 && engineP({ mate: -3 }) < 0.05);
  assert.equal(pawnsOf({ cp: 5000 }), 10);
  assert.equal(pawnsOf({ mate: -2 }), -10);
  assert.ok(Math.abs(logit(0.75) + logit(0.25)) < 1e-12);
});

test('sharpness: a swing from the shallow search, or an only move', () => {
  assert.equal(sharpness({ cp: 20 }, { cp: 30 }, { cp: 10 }).sharp, false);
  const swing = sharpness({ cp: 0 }, { cp: 300 });
  assert.ok(swing.sharp && swing.swing > 10 && swing.gap === 0);
  const only = sharpness({ cp: 100 }, { cp: 110 }, { cp: -300 });
  assert.ok(only.sharp && only.gap >= 15 && only.swing < 10);
});

test('settle: a quiet line is its own settling; an exchange is played to its end', () => {
  assert.deepEqual(settle(START, ['e2e4', 'e7e5']), { plies: 0, fens: [START] });
  // 1. e4 d5 2. exd5 Qxd5 3. Nc3: the line starts loud (exd5), the recapture is loud, then Nc3 is quiet.
  const fen = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
  const s = settle(fen, ['e4d5', 'd8d5', 'b1c3', 'd5a5']);
  assert.equal(s.plies, 2);
  assert.equal(s.fens.length, 3);
  assert.equal(s.result, undefined);
  // The cap: never past `max` plies.
  assert.equal(settle(fen, ['e4d5', 'd8d5', 'b1c3'], 1).plies, 1);
});

test('settle: a check is loud, a mate ends the game with its result', () => {
  // Fool's mate, 1. f3 e5 2. g4 Qh4#: from after 2. g4, the line Qh4# is a check.
  const fen = 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2';
  const s = settle(fen, ['d8h4']);
  assert.equal(s.plies, 1);
  assert.equal(s.result, 0);
});

test('playLine: exactly so many plies, fewer where the line or the game ends', () => {
  assert.equal(playLine(START, ['e2e4', 'e7e5', 'g1f3'], 2).plies, 2);
  assert.equal(playLine(START, ['e2e4'], 5).plies, 1);
  const fen = 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2';
  const m = playLine(fen, ['d8h4', 'a2a3'], 2);
  assert.equal(m.plies, 1);
  assert.equal(m.result, 0);
});

test('pairZ: standard errors between two moves\' scores', () => {
  assert.equal(pairZ({ score: 0.5, games: 100 }, { score: 0.5, games: 100 }), 0);
  // 55% against 45% over 1000 games each: a gap of 10 points over a standard error of 2.2 points.
  const z = pairZ({ score: 0.55, games: 1000 }, { score: 0.45, games: 1000 });
  assert.ok(Math.abs(z - 0.1 / Math.sqrt(2 * 0.2475 / 1000)) < 1e-9 && z > 4.4);
  assert.equal(pairZ({ score: 0.45, games: 1000 }, { score: 0.55, games: 1000 }), -z);
  assert.equal(pairZ({ score: 1, games: 10 }, { score: 1, games: 10 }), 0);
});
