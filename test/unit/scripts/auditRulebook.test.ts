// PLAN.md §5.330: a study's rules.md is read whole by every batch, so `audit.ts check` says when it has grown long.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RULES_MAX, rulesTooLong } from '../../../scripts/audit/state.ts';

test('rulesTooLong: silent up to the limit, counted in bytes, and naming the file over it', () => {
  assert.equal(rulesTooLong('JX3v8kXM', ''), undefined);
  assert.equal(rulesTooLong('JX3v8kXM', 'a'.repeat(RULES_MAX)), undefined);
  assert.match(rulesTooLong('JX3v8kXM', 'a'.repeat(RULES_MAX + 1)) ?? '', /^notes\/JX3v8kXM\/rules\.md is 60 KB/);
  // Two bytes a letter: under the limit in letters, over it on disk.
  assert.match(rulesTooLong('JX3v8kXM', 'é'.repeat(40_000)) ?? '', /is 80 KB/);
});
