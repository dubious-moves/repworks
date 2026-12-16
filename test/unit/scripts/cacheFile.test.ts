// A cache folder's stores read line by line and compacted (scripts/cachefile.ts; PLAN.md §5.289, the batch
// h4-plan-2026-12-16: a 537 MB chessdb.jsonl passed Node's longest string, and every command that read it stopped).
import assert from 'node:assert/strict';
import { closeSync, existsSync, mkdtempSync, openSync, readFileSync, rmSync, statSync, writeFileSync, writeSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { compactedText, compactStore, eachLine, filterLines, readStoreFile, STORE_MAX_AGE } from '../../../scripts/cachefile.ts';
import { createFileCache } from '../../../scripts/practical-lib.ts';
import { TTL } from '../../../src/core/explorer/providers.ts';

const DAY = 24 * 3600 * 1000;
const rec = (k: string, t: number, v: unknown) => JSON.stringify({ k, t, v });

test('every line read in order, whatever the chunk: a line across two chunks, a long line, no newline at the end, a start offset', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-cachefile-'));
  try {
    const file = join(dir, 'x.jsonl');
    const lines = ['a', 'bé', 'x'.repeat(50), '', 'ü'.repeat(7), 'last'];
    writeFileSync(file, lines.join('\n'));
    for (const chunk of [1, 2, 3, 7, 64, 8 << 20]) {
      const got: string[] = [];
      const bytes = eachLine(file, (l) => got.push(l), 0, chunk);
      assert.deepEqual(got, lines.filter(Boolean), `chunk ${chunk}`);
      assert.equal(bytes, statSync(file).size);
    }
    const tail: string[] = [];
    eachLine(file, (l) => tail.push(l), Buffer.byteLength('a\nbé\n'), 5);
    assert.deepEqual(tail, ['x'.repeat(50), 'ü'.repeat(7), 'last']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a store compacted: each key\'s last good record, a refusal and an unreadable ChessDB age dropped, an explorer answer kept at any age; every read the same', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-cachefile-'));
  try {
    const now = Date.UTC(2026, 11, 16);
    const good = { status: 'ok', moves: [{ uci: 'e7e5', san: 'e5', score: -30 }] };
    const newer = { status: 'ok', moves: [{ uci: 'e7e5', san: 'e5', score: -20 }] };
    const refused = { status: 'rate limit exceeded', moves: [] };
    writeFileSync(join(dir, 'chessdb.jsonl'), [
      rec('pos1', now - 3 * DAY, good),
      rec('pos1', now - 2 * DAY, newer),
      rec('pos1', now - DAY, refused),
      rec('pos2', now - 8 * DAY, good),
      rec('ask|pos3', now - 2 * DAY, { status: 'ok' }),
      '{"k":"cut',
      rec('pos4', now - 6 * DAY, good),
    ].join('\n') + '\n');
    writeFileSync(join(dir, 'explorer.jsonl'), [rec('e1', now - 400 * DAY, { total: 1 }), rec('e1', now - 300 * DAY, { total: 2 }), rec('e2', now, { total: 3 })].join('\n') + '\n');
    const before = createFileCache(dir, () => now, { compactBytes: Infinity });
    const ask = async (c: typeof before) => Promise.all([
      c.get('chessdb', 'pos1', TTL.chessdb), c.get('chessdb', 'pos2', TTL.chessdb), c.get('chessdb', 'ask|pos3', TTL.analyse), c.get('chessdb', 'pos4', TTL.chessdb),
      c.get('explorer', 'e1', Infinity), c.get('explorer', 'e2', TTL.explorer),
    ]);
    const was = await ask(before);
    assert.deepEqual(was, [newer, undefined, undefined, good, { total: 2 }, { total: 3 }]);
    const c = compactStore(dir, 'chessdb', now)!;
    assert.deepEqual({ lines: c.lines, kept: c.kept, duplicates: c.duplicates, refused: c.refused, old: c.old, bad: c.bad }, { lines: 7, kept: 3, duplicates: 1, refused: 1, old: 1, bad: 1 });
    const e = compactStore(dir, 'explorer', now)!;
    assert.deepEqual({ kept: e.kept, duplicates: e.duplicates, old: e.old }, { kept: 2, duplicates: 1, old: 0 }, 'an explorer answer is read with no age limit (a local index): kept');
    assert.equal(readFileSync(join(dir, 'chessdb.jsonl'), 'utf8').split('\n').filter(Boolean).length, 3);
    assert.deepEqual(await ask(createFileCache(dir, () => now)), was, 'every read returns the same');
    assert.ok(c.bytesAfter < c.bytesBefore);
    assert.match(compactedText(c, 'cache'), /chessdb\.jsonl in cache: 7 line\(s\), .* → 3 record\(s\), .*dropped 1 older record\(s\) of a key answered again, 1 older than any read asks \(7 days\), 1 rate-limit refusal\(s\), 1 line\(s\) cut short/);
    assert.equal(STORE_MAX_AGE.chessdb, 7 * DAY);
    // Compacted again: nothing more to drop.
    const again = compactStore(dir, 'chessdb', now)!;
    assert.deepEqual([again.kept, again.duplicates, again.old], [3, 0, 0]);
    assert.equal(compactStore(join(dir, 'none'), 'chessdb', now), undefined);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a store past the size given is compacted as it is opened, and said; records another process appended after the reading are kept', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-cachefile-'));
  try {
    const now = Date.UTC(2026, 11, 16);
    const lines = Array.from({ length: 200 }, (_, i) => rec('same', now - DAY + i, { status: 'ok', i }));
    writeFileSync(join(dir, 'chessdb.jsonl'), lines.join('\n') + '\n');
    const small = createFileCache(dir, () => now, { compactBytes: 1 << 30 });
    assert.equal(small.compacted().length, 0, 'under the size: read, not compacted');
    const c = createFileCache(dir, () => now, { compactBytes: 1000 });
    assert.equal(c.compacted().length, 1);
    assert.equal(c.compacted()[0]!.kept, 1);
    assert.deepEqual(await c.get('chessdb', 'same', TTL.chessdb), { status: 'ok', i: 199 });
    // Another process appends between the reading and the writing: what it appended is kept.
    const path = join(dir, 'chessdb.jsonl');
    writeFileSync(path, lines.join('\n') + '\n');
    const read = readStoreFile(path, 'chessdb');
    appendFileSync(path, rec('late', now, { status: 'ok' }) + '\n');
    const done = compactStore(dir, 'chessdb', now, read)!;
    assert.equal(done.kept, 2);
    assert.match(readFileSync(path, 'utf8'), /"k":"late"/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a file\'s lines filtered and written back a block at a time; none kept, the file goes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-cachefile-'));
  try {
    const path = join(dir, 'f.jsonl');
    writeFileSync(path, 'a\nb\nc\n');
    assert.deepEqual(filterLines(path, (l) => l !== 'b'), { kept: 2, dropped: 1 });
    assert.equal(readFileSync(path, 'utf8'), 'a\nc\n');
    assert.deepEqual(filterLines(path, () => true), { kept: 2, dropped: 0 });
    assert.deepEqual(filterLines(path, () => false), { kept: 0, dropped: 2 });
    assert.equal(existsSync(path), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a store larger than Node\'s longest string is read (the 537 MB chessdb.jsonl of 2026-12-16)', { timeout: 120_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-cachefile-'));
  try {
    const now = Date.UTC(2026, 11, 16);
    const path = join(dir, 'chessdb.jsonl');
    // 0x1fffffe8 characters is Node's longest string; the file is past it, one key answered again and again.
    const line = Buffer.from(rec('pos', now - DAY, { status: 'ok', pad: 'p'.repeat(4000) }) + '\n');
    const block = Buffer.concat(Array.from({ length: 256 }, () => line));
    const fd = openSync(path, 'w');
    let size = 0;
    while (size <= 0x1fffffe8) size += writeSync(fd, block);
    writeSync(fd, Buffer.from(rec('last', now, { status: 'ok' }) + '\n'));
    closeSync(fd);
    assert.ok(statSync(path).size > 0x1fffffe8);
    assert.throws(() => readFileSync(path, 'utf8'), /longer than|ERR_STRING_TOO_LONG/, 'what stopped every command');
    const c = createFileCache(dir, () => now);
    assert.deepEqual(await c.get('chessdb', 'last', TTL.chessdb), { status: 'ok' });
    assert.equal(c.compacted().length, 1, 'past the size: compacted as it was opened');
    assert.ok(statSync(path).size < 10_000);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a store of good records past the size is left as it is, and said; written once the share that can go is reached (the batch h4-deep-2026-12-16)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-cachefile-'));
  try {
    const now = Date.UTC(2026, 11, 16);
    const path = join(dir, 'chessdb.jsonl');
    const good = Array.from({ length: 100 }, (_, i) => rec(`pos${i}`, now - DAY, { status: 'ok', i }));
    writeFileSync(path, good.join('\n') + '\n');
    const before = statSync(path).mtimeMs;
    const size = statSync(path).size;
    // 0 can go: never written again, whatever the size.
    const c = createFileCache(dir, () => now, { compactBytes: 1000 });
    assert.equal(c.compacted().length, 1);
    const left = c.compacted()[0]!;
    assert.equal(left.written, false);
    assert.equal(statSync(path).size, size);
    assert.equal(statSync(path).mtimeMs, before, 'not written');
    assert.match(compactedText(left, 'cache'), /100 line\(s\), .*not compacted: 0 line\(s\) could go \(0%\), nothing to drop; it is read line by line/);
    assert.equal(compactStore(dir, 'chessdb', now)!.written, false, 'cache-pull and cache-push: nothing to drop, nothing written');
    // 5 of 105 can go (under 10%): left at an open, written by cache-pull/push (any at all).
    appendFileSync(path, good.slice(0, 5).join('\n') + '\n');
    const some = createFileCache(dir, () => now, { compactBytes: 1000 }).compacted()[0]!;
    assert.equal(some.written, false);
    assert.match(compactedText(some, 'cache'), /not compacted: 5 line\(s\) could go \(5%\), under the 10% that is worth writing the file again/);
    // 20 of 120 (17%): written at the open.
    appendFileSync(path, good.slice(0, 15).join('\n') + '\n');
    const done = createFileCache(dir, () => now, { compactBytes: 1000 }).compacted()[0]!;
    assert.equal(done.written, true);
    assert.equal(done.kept, 100);
    assert.equal(statSync(path).size, size);
    assert.equal(createFileCache(dir, () => now, { compactBytes: 1000 }).compacted()[0]!.written, false, 'and the next open leaves it');
    appendFileSync(path, good[0] + '\n');
    assert.equal(compactStore(dir, 'chessdb', now)!.written, true, 'cache-pull and cache-push: one line to drop is enough');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
