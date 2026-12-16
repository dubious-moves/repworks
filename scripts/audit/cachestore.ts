// The explorer's and ChessDB's answers kept between sessions (PLAN.md §5.219). A session's cache
// folder (scripts/practical.ts's: explorer.jsonl and chessdb.jsonl, one `{k, t, v}` record a line,
// appended as answers come in) is gone with its container, and a cold cache costs hours of explorer
// requests at 16 a minute. So the records live in a store in a repo for sessions (the testing data
// repo, the owner's choice of 2026-11-28): `audit-cache/<explorer|chessdb>/<0-f>.jsonl`, one record
// a key (the newest), sorted by key in sixteen files by the key's hash, so two sessions' additions
// merge as a union, a file stays far under GitHub's size limit, and a commit holds only what is
// new. `pull` adds the store's records to a cache folder; `push` adds a folder's to the store and
// drops what is too old to be read again. Stockfish's answers (a --sf-cache folder) are kept
// beside them, in a form of their own (below, §5.227).
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FoundLine, KeptAnswer } from './engine.ts';
import { chessdbRateLimited } from '../../src/core/explorer/providers.ts';
import { eachLine, writeLines } from '../cachefile.ts';

export const STORES = ['explorer', 'chessdb'] as const;
export type Store = (typeof STORES)[number];

/**
 * How long a record is kept: an explorer answer 90 days (the audit's own tools read one that old;
 * Practical asks again after 30), a ChessDB answer 7 (its clients ask again after that).
 */
export const KEEP_DAYS: Record<Store, number> = { explorer: 90, chessdb: 7 };
const DAY = 24 * 3600 * 1000;

export interface Rec {
  k: string;
  t: number;
  /** The record as written. */
  line: string;
}

/** The records of a file's text; a line that is no record (cut short by a stopped run) is skipped. */
export function records(text: string): Rec[] {
  const out: Rec[] = [];
  for (const line of text.split('\n')) {
    if (!line) continue;
    try {
      const r = JSON.parse(line) as { k?: unknown; t?: unknown };
      if (typeof r.k === 'string' && typeof r.t === 'number') out.push({ k: r.k, t: r.t, line });
    } catch {
      // not a record
    }
  }
  return out;
}

/** One record a key: the newest. */
export function newest(recs: Iterable<Rec>): Map<string, Rec> {
  const out = new Map<string, Rec>();
  for (const r of recs) {
    const had = out.get(r.k);
    if (!had || had.t < r.t) out.set(r.k, r);
  }
  return out;
}

export const shardOf = (key: string): string => createHash('sha1').update(key).digest('hex')[0]!;

/**
 * ChessDB's rate-limit refusal kept as an answer (`{"status":"rate limit exceeded"}`, before §5.234):
 * no answer, dropped wherever it is met, so an older real answer stands.
 */
export function isRefusal(store: Store, r: Rec): boolean {
  if (store !== 'chessdb' || !/limit|exceed|too many/i.test(r.line)) return false;
  try {
    return chessdbRateLimited(200, (JSON.parse(r.line) as { v?: unknown }).v);
  } catch {
    return false;
  }
}

function readStore(storeDir: string, store: Store): Rec[] {
  const dir = join(storeDir, store);
  if (!existsSync(dir)) return [];
  const out: Rec[] = [];
  for (const f of readdirSync(dir).filter((x) => /^[0-9a-f]\.jsonl$/.test(x))) eachLine(join(dir, f), (line) => out.push(...records(line)));
  return out;
}

/** A cache folder's records of a store, read line by line (a folder's file can pass Node's longest string: cachefile.ts). */
function readCache(cacheDir: string, store: Store): Rec[] {
  const file = join(cacheDir, `${store}.jsonl`);
  const out: Rec[] = [];
  if (existsSync(file)) eachLine(file, (line) => out.push(...records(line)));
  return out;
}

/**
 * The store's records a cache folder lacks, or has older, appended to it. Returns how many, by store,
 * and `refused`: ChessDB refusals dropped (the store's not pulled; the folder's file rewritten without its own).
 */
export function pull(storeDir: string, cacheDir: string): Record<Store, number> & { refused: number } {
  const added = { explorer: 0, chessdb: 0, refused: 0 };
  mkdirSync(cacheDir, { recursive: true });
  for (const store of STORES) {
    const mine = readCache(cacheDir, store);
    const bad = mine.filter((r) => isRefusal(store, r));
    if (bad.length) writeLines(join(cacheDir, `${store}.jsonl`), mine.filter((r) => !isRefusal(store, r)).map((r) => r.line));
    const theirs = readStore(storeDir, store);
    const good = theirs.filter((r) => !isRefusal(store, r));
    added.refused += bad.length + theirs.length - good.length;
    const local = newest(mine.filter((r) => !isRefusal(store, r)));
    const fresh = [...newest(good).values()].filter((r) => (local.get(r.k)?.t ?? -Infinity) < r.t);
    for (let i = 0; i < fresh.length; i += 10_000) appendFileSync(join(cacheDir, `${store}.jsonl`), fresh.slice(i, i + 10_000).map((r) => `${r.line}\n`).join(''));
    added[store] = fresh.length;
  }
  return added;
}

export interface Pushed {
  /** Records in the store after the push. */
  kept: number;
  /** New keys, and keys with a newer answer. */
  added: number;
  /** Dropped as too old. */
  dropped: number;
  /** ChessDB refusals dropped, from the store and the folders (§5.234). */
  refused: number;
}

/**
 * The store with the cache folders' records added: one record a key, the newest; records older
 * than the store keeps are dropped; every shard written sorted by key. Returns the counts by store.
 */
export function push(storeDir: string, cacheDirs: readonly string[], now: number): Record<Store, Pushed> {
  const out = {} as Record<Store, Pushed>;
  for (const store of STORES) {
    const read = [...readStore(storeDir, store), ...cacheDirs.flatMap((d) => readCache(d, store))];
    const good = read.filter((r) => !isRefusal(store, r));
    const before = newest(readStore(storeDir, store).filter((r) => !isRefusal(store, r)));
    const all = newest(good);
    const keep = [...all.values()].filter((r) => now - r.t < KEEP_DAYS[store] * DAY);
    const dir = join(storeDir, store);
    mkdirSync(dir, { recursive: true });
    const shards = new Map<string, Rec[]>();
    for (const r of keep) shards.set(shardOf(r.k), [...(shards.get(shardOf(r.k)) ?? []), r]);
    for (const hex of '0123456789abcdef') {
      const file = join(dir, `${hex}.jsonl`);
      const recs = (shards.get(hex) ?? []).sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0));
      if (recs.length) writeLines(file, recs.map((r) => r.line));
      else rmSync(file, { force: true });
    }
    out[store] = { kept: keep.length, added: keep.filter((r) => (before.get(r.k)?.t ?? -Infinity) < r.t).length, dropped: all.size - keep.length, refused: read.length - good.length };
  }
  return out;
}

// ---- Stockfish's answers (§5.227) ----
//
// A `--sf-cache` folder holds one file an answer, `<key>.json` holding `{ b, t, v }` (engine.ts:
// `answerKey`, `KeptAnswer`). The store keeps them under `audit-cache/stockfish/<build>/<0-f>.tsv`,
// a build's folder by the build that searched them (so a session pulls only its own builds', and an
// old build's go as they age), sixteen files by the key's first digit, each sorted by key, one line
// an answer: `<key>\t<day>\t<line>\t<line>…`, a line `<depth> <score> <pv…>` with the score `c35`
// (centipawns) or `m-3` (a mate), from White's side as kept: about two thirds of the folder's JSON,
// some 200 bytes an answer, so a sweep of a study (a few thousand searches) is about a megabyte,
// which git stores compressed and as deltas from one push to the next (PLAN.md §5.227). An answer never changes for its key, so the store keeps the first
// it got and only adds; it drops what was searched more than SF_KEEP_DAYS ago, which a run that
// needs it again searches and pushes again.

/** How long a Stockfish answer is kept in the store: by then the build or the questions have moved on. */
export const SF_KEEP_DAYS = 180;
export const SF_STORE = 'stockfish';

/** An answer's lines as the store writes them (tab-separated). */
export function encodeLines(lines: readonly FoundLine[]): string {
  return lines.map((l) => [l.depth, l.score.mate !== undefined ? `m${l.score.mate}` : `c${l.score.cp}`, ...l.pv].join(' ')).join('\t');
}

/** The lines of a store record's tail; undefined for text that is not one. */
export function decodeLines(fields: readonly string[]): FoundLine[] | undefined {
  const out: FoundLine[] = [];
  for (const f of fields) {
    const [depth, score, ...pv] = f.split(' ');
    const n = Number(score?.slice(1));
    if (!/^\d+$/.test(depth ?? '') || !/^[cm]-?\d+$/.test(score ?? '') || !pv.length) return undefined;
    out.push({ score: score![0] === 'm' ? { mate: n } : { cp: n }, pv, depth: Number(depth) });
  }
  return out;
}

interface SfRec {
  key: string;
  day: number;
  /** The line as written: `<key>\t<day>\t<lines>`. */
  line: string;
}

const KEY = /^[0-9a-f]{40}$/;

function readSfShards(dir: string): Map<string, SfRec> {
  const out = new Map<string, SfRec>();
  if (!existsSync(dir)) return out;
  for (const f of readdirSync(dir).filter((x) => /^[0-9a-f]\.tsv$/.test(x))) {
    for (const line of readFileSync(join(dir, f), 'utf8').split('\n')) {
      const [key, day, ...rest] = line.split('\t');
      if (!key || !KEY.test(key) || !/^\d+$/.test(day ?? '') || !decodeLines(rest)) continue;
      const had = out.get(key);
      if (!had || Number(day) < had.day) out.set(key, { key, day: Number(day), line });
    }
  }
  return out;
}

const BUILD = /^[a-z0-9]+-[0-9a-f]{16}-[a-z0-9]+$/;

/**
 * The store's answers of these builds (engine.ts `buildOf`) that a `--sf-cache` folder lacks,
 * written into it. Returns how many, by build.
 */
export function pullStockfish(storeDir: string, cacheDir: string, builds: readonly string[]): Record<string, number> {
  const out: Record<string, number> = {};
  mkdirSync(cacheDir, { recursive: true });
  for (const b of builds) {
    out[b] = 0;
    for (const r of readSfShards(join(storeDir, SF_STORE, b)).values()) {
      const file = join(cacheDir, `${r.key}.json`);
      if (existsSync(file)) continue;
      const [, , ...rest] = r.line.split('\t');
      writeFileSync(file, JSON.stringify({ b, t: r.day, v: decodeLines(rest)! } satisfies KeptAnswer));
      out[b]++;
    }
  }
  return out;
}

export interface SfPushed {
  /** Builds in the store after the push. */
  builds: number;
  kept: number;
  added: number;
  dropped: number;
  /** The store's size on disk, in bytes. */
  bytes: number;
}

/** The store with the `--sf-cache` folders' answers added, one a key (the first kept), what is too old dropped. */
export function pushStockfish(storeDir: string, cacheDirs: readonly string[], now: number): SfPushed {
  const root = join(storeDir, SF_STORE);
  const byBuild = new Map<string, Map<string, SfRec>>();
  if (existsSync(root)) for (const b of readdirSync(root).filter((x) => BUILD.test(x))) byBuild.set(b, readSfShards(join(root, b)));
  let added = 0;
  for (const dir of cacheDirs) {
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir)) {
      const key = f.slice(0, -'.json'.length);
      if (!f.endsWith('.json') || !KEY.test(key)) continue;
      let a: KeptAnswer;
      try {
        a = JSON.parse(readFileSync(join(dir, f), 'utf8')) as KeptAnswer;
      } catch {
        continue; // half written by a stopped run
      }
      // An answer kept before builds were in the key (a bare list) is no build's: left out.
      if (!a || typeof a !== 'object' || Array.isArray(a) || typeof a.b !== 'string' || !BUILD.test(a.b) || !Number.isInteger(a.t) || !Array.isArray(a.v)) continue;
      const recs = byBuild.get(a.b) ?? new Map<string, SfRec>();
      byBuild.set(a.b, recs);
      if (recs.has(key)) continue;
      recs.set(key, { key, day: a.t, line: [key, a.t, encodeLines(a.v)].join('\t').replace(/\t$/, '') });
      added++;
    }
  }
  const floor = Math.floor(now / DAY) - SF_KEEP_DAYS;
  let kept = 0;
  let dropped = 0;
  let bytes = 0;
  let builds = 0;
  for (const [b, recs] of byBuild) {
    const keep = [...recs.values()].filter((r) => r.day > floor);
    dropped += recs.size - keep.length;
    kept += keep.length;
    const dir = join(root, b);
    if (!keep.length) {
      rmSync(dir, { recursive: true, force: true });
      continue;
    }
    builds++;
    mkdirSync(dir, { recursive: true });
    for (const hex of '0123456789abcdef') {
      const file = join(dir, `${hex}.tsv`);
      const lines = keep.filter((r) => r.key[0] === hex).sort((x, y) => (x.key < y.key ? -1 : 1));
      if (!lines.length) {
        rmSync(file, { force: true });
        continue;
      }
      const text = lines.map((r) => `${r.line}\n`).join('');
      writeFileSync(file, text);
      bytes += Buffer.byteLength(text);
    }
  }
  return { builds, kept, added, dropped, bytes };
}

/**
 * The folders of a comma list, each with a leading "~" made the home folder (PLAN.md §5.230): the
 * shell expands "~" only at the start of a word, so `--sf-cache ~/a,~/b,~/c` reached cache-push as
 * "/root/a,~/b,~/c", and two of three folders were pushed as empty without a word. `missing`: the
 * folders that do not exist, which the command refuses.
 */
export function folderList(text: string, home: string, exists: (dir: string) => boolean): { dirs: string[]; missing: string[] } {
  const dirs = text
    .split(',')
    .map((d) => d.trim())
    .filter(Boolean)
    .map((d) => (d === '~' ? home : d.startsWith('~/') || d.startsWith('~\\') ? join(home, d.slice(2)) : d));
  return { dirs, missing: dirs.filter((d) => d.startsWith('~') || !exists(d)) };
}
