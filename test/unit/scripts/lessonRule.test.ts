// A lesson's written rule run over the study (PLAN.md §5.324), with the lesson of 2026-12-23 it found wider than its moves.
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { parseRule, runRule } from '../../../scripts/lessons/rule-check.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import type { Chapter } from '../../../src/core/study/model.ts';

function chapter(movetext: string): Chapter {
  const p = parseChapterFile(`[Event "x"]\n[ChapterName "x"]\n[Orientation "white"]\n\n${movetext} *\n`, 'chMain01');
  if (!p.ok) throw new Error(p.reason);
  return p.chapter;
}
const E5 = '1. Nc3 e5 2. Nf3 Nc6 3. d4 exd4 4. Nxd4 Nxd4 5. Qxd4';
const study = [chapter(`${E5} c5 (5... Nf6 6. e4 d6 7. Bf4 c5 8. Qe3) (5... d6 6. e4 c5 7. Qa4+) 6. Qd3`)];
const RULE = `# ...c5 hits our queen: Qd3 with the c1-bishop at home, Qe3 once it is on f4.\nbelow ${E5}\nonly last=c5 d4=Q\nQd3 if c1=B\nQe3 if f4=B`;

test('a rule is run over every position it speaks of: right, wrong, and the exception the lesson names', () => {
  const run = runRule(parseRule(RULE), study);
  assert.deepEqual([run.positions, run.right, run.wrong], [3, 2, [{ line: `${E5} d6 6. e4 c5`, says: 'Qd3', drilled: ['Qa4+'] }]]);
  const named = runRule(parseRule(`${RULE}\nbut ${E5} d6 6. e4 c5 | named on its last step`), study);
  assert.deepEqual([named.wrong, named.idle], [[], []]);
  assert.deepEqual(runRule(parseRule(`${RULE}\nQa4/Qd3 if d6=p\nbut ${E5} c5 | needless`), study).idle, [`${E5} c5`]);
});

test('its scope: move numbers, a position met by another order, a line the study does not reach', () => {
  const a6 = [chapter('1. Nc3 d5 2. d4 Nf6 (2... e6 3. Bf4 Nf6 4. e3 a6 5. g4) 3. Bf4 e6 4. e3 Bb4 5. Ne2 O-O 6. g4')];
  const at = '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3';
  assert.deepEqual(runRule(parseRule(`below ${at} moves 5\nNe2 if last=Bb4\ng4`), a6).positions, 2, 'the ...e6 order counts too');
  assert.equal(runRule(parseRule(`below ${at}\nNe2 if last=Bb4\ng4 if last=a6 or g8=k !b4=-`), a6).right, 3);
  assert.deepEqual(runRule(parseRule(`below 1. Nc3 c5\nd4`), a6).lost, ['1. Nc3 c5']);
});

test('what does not read is named with its line', () => {
  assert.throws(() => parseRule('below 1. Nc3\nplay g4 there'), /line 2, "play g4 there": not read/);
  assert.throws(() => parseRule('below 1. Nc3\ng4 if d9=b'), /"d9=b" is no condition/);
  assert.throws(() => parseRule('below 1. Nc3\nd4\nbut 1. Nc3 d5'), /where the lesson names it/);
  assert.throws(() => parseRule('below 1. Nc3'), /at least one move/);
});
