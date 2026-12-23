// The file of reasons for wrong moves (PLAN.md §5.322): its frame, and what is refused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseWhyFile } from '../../../../src/core/train/why.ts';

test('a file of reasons reads for the study and chapter its path names, and no other', () => {
  const file = { version: 1, study: 'Study001', chapter: 'Chapter1', positions: { 'k w - -': { g4: { cost: 7 } } } };
  const read = (o: object | string) => parseWhyFile(typeof o === 'string' ? o : JSON.stringify(o), 'Study001', 'Chapter1');
  const ok = read(file);
  assert.ok(ok.ok);
  assert.deepEqual(ok.value.positions.get('k w - -')?.get('g4'), { cost: 7 });
  for (const bad of ['{', [], { ...file, version: 2 }, { ...file, study: 'Study002' }, { ...file, chapter: 'Chapter2' }, { ...file, positions: [] }, { ...file, positions: { k: { g4: 'no' } } }]) assert.equal(read(bad).ok, false, JSON.stringify(bad));
});
