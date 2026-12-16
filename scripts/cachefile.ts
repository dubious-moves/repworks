// A cache folder's stores read and kept small (PLAN.md §5.289, the batch h4-plan-2026-12-16). practical.ts's cache folder
// holds one append-only file a store (`explorer.jsonl`, `chessdb.jsonl`, one `{k, t, v}` record a line, the latest line for
// a key winning). Read whole as one string, a store stops every command once it passes Node's longest string (0x1fffffe8
// characters, 536,870,888): the owner's `chessdb.jsonl` reached 536,954,122 bytes on 2026-12-16. So a store is read line by
// line (`eachLine`), never as one string, and is compacted (`compactStore`): each key's last good record, what no read can
// use any longer dropped. The rule is the batch's own hand compaction (its `scripts/cdbcompact.py`):
//
// - a ChessDB rate-limit refusal kept as an answer (before §5.234) is no answer: dropped, so an older answer stands;
// - one record a key, the last (the reader keeps the last);
// - a ChessDB record older than the longest age any read asks it under (`TTL.chessdb`, 7 days; `TTL.analyse` and
//   `TTL.chessdbUnknown` are shorter) is read by nothing: dropped. An explorer record is kept whatever its age: the audit
//   reads a local index's answers with no age limit (lookups.ts).
//
// What any read returns is the same before and after.
import { closeSync, existsSync, fstatSync, openSync, readSync, renameSync, rmSync, statSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { chessdbRateLimited, TTL } from '../src/core/explorer/providers.ts';

export type CacheStore = 'explorer' | 'chessdb';
export const CACHE_STORES: readonly CacheStore[] = ['explorer', 'chessdb'];

/** The longest age any read asks of a store's records; past it a record is read by nothing. */
export const STORE_MAX_AGE: Record<CacheStore, number> = { explorer: Infinity, chessdb: Math.max(TTL.chessdb, TTL.analyse, TTL.chessdbUnknown) };

/** A store this size or more is compacted when a command opens it (bytes): well under Node's longest string, and a quick start. */
export const COMPACT_BYTES = 256 * 1024 * 1024;

/**
 * At an open, a store is written again only when this share of its lines or more can go (the batch h4-deep-2026-12-16: a
 * 306 MB store of good records stayed above `COMPACT_BYTES` after its compaction, 0 dropped, so every command that opened it
 * wrote 306 MB again). Under it the store is left as it is, and said: reading it line by line costs no more than its size.
 * As ChessDB's answers pass their 7 days, or answers are asked again, the share grows and the next open compacts it.
 * `cache-pull` and `cache-push` compact whenever anything at all can go, and never write a store when nothing can.
 */
export const COMPACT_SHARE = 0.1;

const CHUNK = 8 * 1024 * 1024;

/**
 * Every line of a file, in order, read a chunk at a time (never the file as one string): `fn` gets each line without its
 * newline, a last line without one included. Returns the bytes read. `from`: the byte to start at (a whole line's start).
 */
export function eachLine(path: string, fn: (line: string) => void, from = 0, chunk = CHUNK): number {
  const fd = openSync(path, 'r');
  let pos = from;
  let carry: Buffer = Buffer.alloc(0);
  try {
    const buf = Buffer.allocUnsafe(chunk);
    for (;;) {
      const n = readSync(fd, buf, 0, chunk, pos);
      if (n <= 0) break;
      pos += n;
      const data = carry.length ? Buffer.concat([carry, buf.subarray(0, n)]) : buf.subarray(0, n);
      let start = 0;
      for (let nl = data.indexOf(10, start); nl !== -1; nl = data.indexOf(10, start)) {
        if (nl > start) fn(data.toString('utf8', start, nl));
        start = nl + 1;
      }
      // What is left after the last newline is copied: `buf` is read into again.
      carry = Buffer.from(data.subarray(start));
    }
    if (carry.length) fn(carry.toString('utf8'));
  } finally {
    closeSync(fd);
  }
  return pos - from;
}

/** Lines written to a file a block at a time (never joined into one string): to a file beside it, then renamed over it. */
export function writeLines(path: string, lines: Iterable<string>): number {
  const tmp = `${path}.${process.pid}.tmp`;
  const fd = openSync(tmp, 'w');
  let bytes = 0;
  try {
    let block: string[] = [];
    let size = 0;
    const flush = () => {
      if (!block.length) return;
      const b = Buffer.from(block.join(''), 'utf8');
      writeSync(fd, b);
      bytes += b.length;
      block = [];
      size = 0;
    };
    for (const l of lines) {
      block.push(`${l}\n`);
      size += l.length + 1;
      if (size >= CHUNK) flush();
    }
    flush();
  } finally {
    closeSync(fd);
  }
  renameSync(tmp, path);
  return bytes;
}

/** A record as the reader keeps it. */
export interface CacheRecord {
  k: string;
  t: number;
  v: unknown;
}

/** A line as a record, or undefined: not one (cut short by a stopped run), or a ChessDB rate-limit refusal kept as an answer (`refused`). */
export function parseRecord(store: CacheStore, line: string): { rec?: CacheRecord; refused?: true } {
  let r: { k?: unknown; t?: unknown; v?: unknown };
  try {
    r = JSON.parse(line) as typeof r;
  } catch {
    return {};
  }
  if (typeof r.k !== 'string' || typeof r.t !== 'number') return {};
  if (store === 'chessdb' && chessdbRateLimited(200, r.v)) return { refused: true };
  return { rec: { k: r.k, t: r.t, v: r.v } };
}

/** A store's records, one a key (the last good one), read line by line; with what was skipped. */
export function readStoreFile(path: string, store: CacheStore): { recs: Map<string, CacheRecord>; lines: number; refused: number; bad: number; bytes: number } {
  const recs = new Map<string, CacheRecord>();
  let lines = 0;
  let refused = 0;
  let bad = 0;
  const bytes = existsSync(path)
    ? eachLine(path, (line) => {
      lines++;
      const got = parseRecord(store, line);
      if (got.refused) refused++;
      else if (!got.rec) bad++;
      else recs.set(got.rec.k, got.rec);
    })
    : 0;
  return { recs, lines, refused, bad, bytes };
}

export interface Compacted {
  store: CacheStore;
  /** Lines and bytes before, records and bytes after. */
  lines: number;
  bytesBefore: number;
  kept: number;
  bytesAfter: number;
  /** Older records of a key kept again later. */
  duplicates: number;
  /** ChessDB rate-limit refusals. */
  refused: number;
  /** Older than any read asks. */
  old: number;
  /** Lines that are no record. */
  bad: number;
  /** False: too little could go (under the share asked, or nothing), so the file was left as it was. */
  written: boolean;
  /** The share of lines asked for a write (0: anything at all). */
  minShare: number;
}

/** A compaction in words: what it kept and what it dropped. */
export function compactedText(c: Compacted, where: string): string {
  const mb = (b: number) => `${(b / 1e6).toFixed(1)} MB`;
  if (!c.written) {
    const drop = c.lines - c.kept;
    const pct = c.lines ? (100 * drop) / c.lines : 0;
    return `${c.store}.jsonl in ${where}: ${c.lines.toLocaleString('en')} line(s), ${mb(c.bytesBefore)}, not compacted: ${drop.toLocaleString('en')} line(s) could go (${pct < 1 && drop ? pct.toFixed(2) : Math.round(pct)}%), ${drop ? `under the ${Math.round(c.minShare * 100)}% that is worth writing the file again` : 'nothing to drop'}; it is read line by line, whatever its size, and is compacted once ${c.minShare ? `${Math.round(c.minShare * 100)}% of it` : 'anything'} can go.`;
  }
  return `${c.store}.jsonl in ${where}: ${c.lines.toLocaleString('en')} line(s), ${mb(c.bytesBefore)} → ${c.kept.toLocaleString('en')} record(s), ${mb(c.bytesAfter)}; dropped ${c.duplicates.toLocaleString('en')} older record(s) of a key answered again, ${c.old.toLocaleString('en')} older than any read asks (${c.store === 'chessdb' ? `${STORE_MAX_AGE.chessdb / 86_400_000} days` : 'none: an explorer answer is kept at any age'}), ${c.refused.toLocaleString('en')} rate-limit refusal(s), ${c.bad.toLocaleString('en')} line(s) cut short. What any read returns is the same.`;
}

/**
 * The records to keep of a store, from its records read: each key's last good one, those older than any read asks dropped.
 * Pure but for the clock given.
 */
export function keptRecords(store: CacheStore, recs: ReadonlyMap<string, CacheRecord>, now: number): { keep: CacheRecord[]; old: number } {
  const keep: CacheRecord[] = [];
  let old = 0;
  for (const r of recs.values()) {
    if (now - r.t >= STORE_MAX_AGE[store]) old++;
    else keep.push(r);
  }
  return { keep, old };
}

const recordLine = (r: CacheRecord) => JSON.stringify({ k: r.k, t: r.t, v: r.v });

/**
 * A store file written again with only what any read can use (the rule at the head of this file). `read`: the records as
 * already read (createFileCache's), to save a second reading. Records appended while it ran (another process using the
 * same folder) are read from where the reading stopped and kept. Undefined: no such file. Written only when something
 * can go, and at least `minShare` of the lines (`written: false` otherwise, the file untouched).
 */
export function compactStore(dir: string, store: CacheStore, now: number, read?: ReturnType<typeof readStoreFile>, o: { minShare?: number } = {}): Compacted | undefined {
  const path = join(dir, `${store}.jsonl`);
  if (!existsSync(path)) return undefined;
  const got = read ?? readStoreFile(path, store);
  const recs = new Map(got.recs);
  // What another process appended since the reading: read on from where it stopped, until the file holds still.
  let at = got.bytes;
  let lines = got.lines;
  let refused = got.refused;
  let bad = got.bad;
  for (let i = 0; i < 5; i++) {
    const size = statSync(path).size;
    if (size <= at) break;
    at += eachLine(path, (line) => {
      lines++;
      const p = parseRecord(store, line);
      if (p.refused) refused++;
      else if (!p.rec) bad++;
      else recs.set(p.rec.k, p.rec);
    }, at);
  }
  const { keep, old } = keptRecords(store, recs, now);
  const minShare = o.minShare ?? 0;
  const drop = lines - keep.length;
  const written = drop > 0 && drop >= minShare * lines;
  const bytesAfter = written
    ? writeLines(path, (function* () {
      for (const r of keep) yield recordLine(r);
    })())
    : at;
  return { store, lines, bytesBefore: at, kept: keep.length, bytesAfter, duplicates: lines - refused - bad - recs.size, refused, old, bad, written, minShare };
}

/** The size of a store file in bytes (0 when there is none). */
export function storeBytes(dir: string, store: CacheStore): number {
  const path = join(dir, `${store}.jsonl`);
  if (!existsSync(path)) return 0;
  const fd = openSync(path, 'r');
  try {
    return fstatSync(fd).size;
  } finally {
    closeSync(fd);
  }
}

/** A file's lines kept where `keep` says so, read and written a block at a time; how many were kept and dropped. */
export function filterLines(path: string, keep: (line: string) => boolean): { kept: number; dropped: number } {
  let kept = 0;
  let dropped = 0;
  const out: string[] = [];
  // Kept lines are collected as separate strings (no one string of them all), then written a block at a time.
  eachLine(path, (line) => {
    if (keep(line)) {
      out.push(line);
      kept++;
    } else dropped++;
  });
  if (dropped) {
    if (out.length) writeLines(path, out);
    else rmSync(path, { force: true });
  }
  return { kept, dropped };
}
