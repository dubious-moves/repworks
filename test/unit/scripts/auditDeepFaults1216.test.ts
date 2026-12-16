// The faults the batch h4-deep-2026-12-16 found in grow, compare and the cache (PLAN.md §5.289, its report's section 7).
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { lastLines, runOwn, wordsText } from '../../../scripts/exit.ts';
import { homeFlag } from '../../../scripts/audit/paths.ts';

test('a ~ the shell left in a flag is the home folder: at the start, in a list, after Name=; nothing else touched', () => {
  const h = '/home/x';
  assert.equal(homeFlag('~/ort', h), '/home/x/ort');
  assert.equal(homeFlag('~\\ort', h), '/home/x\\ort');
  assert.equal(homeFlag('~', h), '/home/x');
  assert.equal(homeFlag('~/a,~/b', h), '/home/x/a,/home/x/b');
  assert.equal(homeFlag('Now=~/scratch', h), 'Now=/home/x/scratch');
  assert.equal(homeFlag('1. Nc3 d5 => d4: ~5 points', h), '1. Nc3 d5 => d4: ~5 points');
  assert.equal(homeFlag('~user/x', h), '~user/x');
  assert.equal(homeFlag('a/~/b', h), 'a/~/b');
});

test('a child\'s last words kept for its failure line: stderr passed on and kept, an ignored stdout kept too (grow lost practical.ts\'s "Cannot find module")', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-words-'));
  try {
    const child = join(dir, 'child.mjs');
    writeFileSync(child, `process.stdout.write('table row\\nCannot find module on stdout\\n'); process.stderr.write('Cannot find module \\'onnxruntime-node\\'\\nRequire stack:\\n- ~/ort/x.js\\n'); process.exitCode = 1;\n`);
    const r = await runOwn([child], { name: 'child.mjs', stdio: ['ignore', 'ignore', 'inherit'], ms: 0, tail: 8 });
    assert.equal(r.status, 1);
    assert.deepEqual(r.words, ["Cannot find module 'onnxruntime-node'", 'Require stack:', '- ~/ort/x.js', 'table row', 'Cannot find module on stdout']);
    assert.equal(r.stdout, '', 'an ignored stdout is not handed back');
    assert.match(wordsText(r), /^ Its last words: "Cannot find module 'onnxruntime-node'" \/ "Require stack:"/);
    const piped = await runOwn([child], { name: 'child.mjs', stdio: ['ignore', 'pipe', 'inherit'], ms: 0, tail: 2 });
    assert.match(piped.stdout, /table row/, 'a piped stdout is handed back as before');
    assert.deepEqual(piped.words, ['Require stack:', '- ~/ort/x.js'], 'stderr only, its last lines');
    const none = await runOwn([child], { name: 'child.mjs', stdio: ['ignore', 'ignore', 'inherit'], ms: 0 });
    assert.equal(none.words, undefined);
    assert.equal(wordsText(none), '');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the last lines of a stream, a line cut across chunks joined', () => {
  const t = lastLines(2);
  t.push('a\nb');
  t.push('c\n\nd\r\n');
  t.push('e');
  assert.deepEqual(t.lines(), ['d', 'e']);
});
