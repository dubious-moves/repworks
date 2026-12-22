// The Lichess explorer and ChessDB for the audit's tools (PLAN.md §5.219): the app's own clients
// (core/explorer/providers.ts: 16 explorer requests a minute, three ChessDB lookups in flight),
// over the folder scripts/practical.ts keeps its cache in, so an inventory, a screen and a
// Practical run share every answer. Offline, a position the cache doesn't hold is reported as
// missing, never read as "no games": a tool that counts must say what it could not see.
//
// With `local` (PLAN.md §5.232) the explorer is the owner's local index (q_extension's
// `explorerdb serve`), asked directly: no token, no limiter. Its answers are kept in the same cache
// folder under keys of their own, `local|<index id>|<fen>#<filter>` (explorer-source.ts), so they
// are never read as Lichess's or as another index's, and cache-pull/cache-push carry both. An index's
// answer never changes for its id, so a kept one is read whatever its age. A position past the
// plies the index counts (no moves there, where Lichess's explorer has some) is missing, as one the
// cache lacks: never "no games". ChessDB is the same whichever explorer is asked.
import { DEFAULT_PREFS } from '../../src/core/explorer/prefs.ts';
import { CHESSDB_URL, compactExplorer, createProviders, EXPLORER_BASE, filterHash, localExplorerUrl, TTL, type CompactExplorer, type ExplorerFilter, type Http, type ProviderStats } from '../../src/core/explorer/providers.ts';
import { LICHESS_RATE, OWN_BURST } from '../../src/core/explorer/limiter.ts';
import { fenKey, type ChessdbAnswer, type ChessdbLine } from '../../src/core/explorer/search.ts';
import { chessdbInFlightFromEnv, createFileCache, limiterFile } from '../practical-lib.ts';
import type { Compacted } from '../cachefile.ts';
import { localCacheKey, pastIndex, plyOf, sourceText, type ExplorerSource, type LocalIndex } from '../explorer-source.ts';
import { createGate, gateEnv, isLocalUrl, localGate, type Gate, type GateOptions } from '../local-gate.ts';

/** The owner's filter: the app's default (blitz, rapid and classical; ratings 1600 to 2500). */
export const FILTER: ExplorerFilter = { speeds: [...DEFAULT_PREFS.speeds], ratings: [...DEFAULT_PREFS.ratings] };

export interface Lookups {
  /** The games at a position; undefined when it is not in the cache and nothing may be asked. */
  explorer(fen: string): Promise<CompactExplorer | undefined>;
  /** ChessDB's moves at a position; undefined as for the explorer. `fresh`: asked again whatever the cache holds (after an exploration, §5.220). */
  chessdb(fen: string, fresh?: boolean): Promise<ChessdbAnswer | undefined>;
  /** ChessDB's stored line from a position: its length in plies is how deep the best move's score is backed up from. */
  chessdbLine(fen: string, fresh?: boolean): Promise<ChessdbLine | undefined>;
  /** The positions that could not be read, by lookup. */
  missing(): { explorer: string[]; chessdb: string[] };
  /** Of the explorer's missing, those past the local index's plies (none with Lichess's). */
  pastIndex(): string[];
  /** Where the games come from, as a report's settings name it. */
  source: ExplorerSource;
  sourceText: string;
  stats(): ProviderStats;
  /** What was read from the cache folder and what was asked, by lookup, over the positions looked up (each once). */
  counts(): LookupCounts;
  /** ChessDB rate-limit refusals found in the cache folder's file and skipped (§5.234). */
  refused(): number;
  /** The cache folder's stores compacted as they were opened (cachefile.ts), for the command to say. */
  compacted(): Compacted[];
  /** Keeps the limiter's state for the next run. */
  close(): void;
  /** What looking these positions up in the explorer will do, read from the cache folder before anything is asked (§5.255). */
  plan(fens: readonly string[]): Promise<LookupPlan>;
  /** The positions (by fenKey) asked over the network so far, by lookup. */
  asked(kind: 'explorer' | 'chessdb'): ReadonlySet<string>;
}

/**
 * What an explorer look-up of some positions will do (PLAN.md §5.255), each position once: answered from the cache folder,
 * asked, or (from the cache alone) missing. The cache folder keeps a local index's answers under keys of their own (§5.232),
 * never read for Lichess's explorer nor Lichess's for an index: `localOnly` counts, by index id, the positions Lichess's
 * explorer will be asked for (or lacks, offline) that the folder holds from a local index; `lichessOnly`, reading a local
 * index, those it lacks that the folder holds from Lichess's.
 */
export interface LookupPlan {
  cached: number;
  ask: number;
  missing: number;
  localOnly: { id: string; n: number }[];
  lichessOnly: number;
  /** Lichess's requests a minute, when Lichess's explorer will be asked. */
  rate?: number;
}

/** Positions looked up, each counted once: answered from the cache folder, or asked (§5.233). */
export interface LookupCounts {
  explorer: { cache: number; asked: number };
  chessdb: { cache: number; asked: number };
}

const TIMEOUT_MS = 30_000;
// A caller's own signal (the local gate's, timed from when it sends) is kept; else Lichess's, ChessDB's and a local server's requests are timed here.
export const nodeHttp = ((url: string, init?: Parameters<Http>[1] & { signal?: AbortSignal }) => {
  const timed = !init?.signal && (url.startsWith(EXPLORER_BASE) || url.startsWith(CHESSDB_URL) || isLocalUrl(url));
  return fetch(url, timed ? { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) } : init) as unknown as ReturnType<Http>;
}) as Http;

/** Lichess's rate-limit refusals in a row (a minute waited after each) after which a command stops: another process, or another tool, is using the token's allowance. */
export const LICHESS_REFUSALS = 5;

/**
 * Lichess's explorer asked as the local one is (PLAN.md §5.309; the batch swap-ne2-2026-12-21: `moves --since` sat about 5
 * minutes with one connection to explorer.lichess.org open and nothing said): each request timed by a timer of its own from
 * when it is sent (30 s), tried again after 2, 5 and 15 s where no answer comes or the server answers 5xx, then the command
 * stops, the request named. A 429 is passed on (the client's limiter waits a minute and asks again), but not without end:
 * after LICHESS_REFUSALS in a row the command stops too. `stopped` on the error: words, not a stack, and exit 2.
 */
export function lichessHttp(base: Http, o: GateOptions = {}): Http {
  const gate = createGate((url, init) => base(url, init as Parameters<Http>[1]), { again: (status) => status >= 500, ...o });
  let refused = 0;
  const stop = (words: string) => Object.assign(new Error(`${words} Run the same command again: it resumes from the cache.`), { stopped: true });
  return async (url, init) => {
    if (!url.startsWith(EXPLORER_BASE)) return base(url, init);
    let res: Awaited<ReturnType<Http>>;
    try {
      res = await gate.http(url, init);
    } catch (e) {
      throw stop(`Lichess's explorer stopped answering: ${String((e as Error)?.message ?? e)}.`);
    }
    refused = res.status === 429 ? refused + 1 : 0;
    if (refused > LICHESS_REFUSALS) throw stop(`Lichess's explorer refused ${refused} requests in a row for its rate limit (HTTP 429), a minute waited after each: something else is using the token's allowance.`);
    return res;
  };
}

const DAY = 24 * 3600 * 1000;

/** Whether a local server's /info answers within a few seconds: said when a request to it fails. */
export async function infoAnswers(http: Http, address: string): Promise<boolean> {
  try {
    const res = await Promise.race([http(`${address}/info`), new Promise<never>((_, reject) => setTimeout(() => reject(new Error('slow')), 5000).unref())]);
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * `cacheDir`: a scripts/practical.ts cache folder. `token`: the Lichess token, '' for none.
 * `offline`: ask nothing, answer from the cache alone. `http`: a fake, in tests. `explorerDays`:
 * how old an explorer answer may be for the audit's counts (the clients' own 30 days when not
 * given). Only reading is stretched: an answer is stamped with the time it was fetched, so
 * Practical reads it by its own rule and a ChessDB answer is never older than its seven days.
 */
export function createLookups(o: { cacheDir: string; token: string; offline?: boolean; http?: Http; now?: () => number; sleep?: (ms: number) => Promise<void>; explorerDays?: number; local?: LocalIndex; gate?: GateOptions; filter?: ExplorerFilter }): Lookups {
  // The explorer's filter: his (FILTER) unless a band of ratings or speeds is asked (compare --bands, the owner, 2026-12-16).
  const F: ExplorerFilter = o.filter ?? FILTER;
  const now = o.now ?? Date.now;
  const file = createFileCache(o.cacheDir, now);
  const stretch = Math.max(0, (o.explorerDays ?? 0) * DAY - TTL.explorer);
  const cache: typeof file = { ...file, get: (store, key, ttl) => file.get(store, key, store === 'explorer' ? ttl + stretch : ttl) };
  const limiter = limiterFile(o.cacheDir);
  const stats: ProviderStats = {};
  // Which positions were asked over the network, by lookup: what the counts call asked; the rest came from the cache folder.
  const fetched = { explorer: new Set<string>(), chessdb: new Set<string>() };
  const seen = { explorer: new Map<string, boolean>(), chessdb: new Map<string, boolean>() };
  const http0 = lichessHttp(o.http ?? nodeHttp, { ...(o.http ? {} : gateEnv()), ...(o.sleep ? { sleep: o.sleep } : {}), ...o.gate });
  const watched: Http = (url, init) => {
    const board = /[?&](?:fen|board)=([^&]+)/.exec(url)?.[1];
    if (board) {
      const fen = fenKey(decodeURIComponent(board.replace(/\+/g, ' ')));
      if (url.startsWith(CHESSDB_URL)) fetched.chessdb.add(fen);
      else if (url.startsWith(EXPLORER_BASE)) fetched.explorer.add(fen);
    }
    return http0(url, init);
  };
  const tally = (kind: 'explorer' | 'chessdb', fen: string) => {
    const k = fenKey(fen);
    seen[kind].set(k, seen[kind].get(k) === true || fetched[kind].has(k));
  };
  const providers = createProviders({
    http: watched,
    cache,
    getToken: () => Promise.resolve(o.offline ? '' : o.token),
    now,
    sleep: o.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))),
    stats,
    ratePerMin: LICHESS_RATE,
    burst: OWN_BURST,
    ...(chessdbInFlightFromEnv() !== undefined ? { cdbInFlight: chessdbInFlightFromEnv() } : {}),
  });
  const saved = limiter.read();
  if (saved) providers.limiterRestore(saved);
  const missing = { explorer: new Set<string>(), chessdb: new Set<string>() };
  const past = new Set<string>();
  const local = o.local;
  // The positions the cache folder holds from a local index, by fenKey: each with the ids of the indexes (read once, on asking).
  let localIds: Map<string, Set<string>> | undefined;
  const localIdsOf = (k: string): ReadonlySet<string> | undefined => {
    if (!localIds) {
      localIds = new Map();
      const tail = `#${filterHash(F)}`;
      for (const key of file.keys('explorer')) {
        if (!key.startsWith('local|') || !key.endsWith(tail)) continue;
        const rest = key.slice('local|'.length, -tail.length);
        const cut = rest.lastIndexOf('|');
        if (cut <= 0) continue;
        const fk = rest.slice(cut + 1);
        const ids = localIds.get(fk) ?? new Set<string>();
        ids.add(rest.slice(0, cut));
        localIds.set(fk, ids);
      }
    }
    return localIds.get(k);
  };
  const lichessKey = (k: string) => `${k}#${filterHash(F)}`;
  // The local server's requests go through the gate (local-gate.ts): a few open at once, timed from sending, tried again after a pause.
  const gate: Gate | undefined = local?.address ? (o.http || o.gate ? createGate((u, init) => (o.http ?? nodeHttp)(u, init as Parameters<Http>[1]), o.gate) : localGate(local.address)) : undefined;
  const source: ExplorerSource = local ? { kind: 'local', index: local } : { kind: 'lichess' };
  /** The local index's answer: the cache's under its own key, else the server's (kept); past its plies: missing. */
  async function fromIndex(index: LocalIndex, fen: string): Promise<CompactExplorer | undefined> {
    const key = localCacheKey(index.id, fen, filterHash(F));
    const hit = (await cache.get('explorer', key, Infinity)) as CompactExplorer | undefined;
    if (hit) return hit;
    if (o.offline || !index.address) {
      missing.explorer.add(fen);
      // From the cache alone a position past the index's plies is known by its ply (§5.236): no answer was ever kept for it.
      if (index.plies !== undefined && plyOf(fen) >= index.plies) past.add(fen);
      return undefined;
    }
    let raw: unknown;
    stats.localRequests = (stats.localRequests ?? 0) + 1;
    fetched.explorer.add(fenKey(fen));
    try {
      const res = await gate!.http(localExplorerUrl(fen, F, index.address));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      raw = await res.json();
    } catch (e) {
      const why = String((e as Error)?.message ?? e);
      const up = await infoAnswers(o.http ?? nodeHttp, index.address);
      const status = /^HTTP \d+$/.test(why);
      throw new Error(`The local explorer at ${index.address} stopped answering (${why}). ${up ? `Its /info answered right after: the server is up, but ${status ? 'it answered this request with an error' : 'this request got no answer in four tries; it may be busy (another command asking it?) or stuck on this position'}.` : 'Its /info does not answer either.'} Nothing was asked of Lichess in its place: start it again and run the same command (it resumes from the cache).`);
    }
    if (pastIndex(raw, fen, index.plies)) {
      past.add(fen);
      missing.explorer.add(fen);
      return undefined;
    }
    const v = compactExplorer(raw);
    await cache.put('explorer', key, v);
    return v;
  }
  return {
    source,
    sourceText: sourceText(source),
    pastIndex: () => [...past],
    async explorer(fen) {
      if (local) {
        const v = await fromIndex(local, fen);
        if (v !== undefined || fetched.explorer.has(fenKey(fen))) tally('explorer', fen);
        return v;
      }
      if (o.offline) {
        // Straight from the cache, under the clients' own keys: nothing is queued behind the rate limit.
        const hit = (await cache.get('explorer', `${fenKey(fen)}#${filterHash(F)}`, TTL.explorer)) as CompactExplorer | undefined;
        if (!hit) missing.explorer.add(fen);
        else tally('explorer', fen);
        return hit;
      }
      try {
        const v = await providers.explorer(fen, F);
        tally('explorer', fen);
        return v;
      } catch (e) {
        if (!o.token && /no-token/.test(String((e as Error)?.message))) {
          missing.explorer.add(fen);
          return undefined;
        }
        throw e;
      }
    },
    async chessdb(fen, fresh) {
      if (o.offline) {
        const hit = (await cache.get('chessdb', fenKey(fen), TTL.chessdb)) as ChessdbAnswer | undefined;
        if (!hit) missing.chessdb.add(fen);
        else tally('chessdb', fen);
        return hit;
      }
      // maxAge 0: no cached answer is young enough, and the new one takes its place.
      const v = await providers.chessdb(fen, undefined, undefined, fresh ? 0 : undefined);
      tally('chessdb', fen);
      return v;
    },
    async chessdbLine(fen, fresh) {
      if (o.offline) {
        const hit = (await cache.get('chessdb', `pv|${fenKey(fen)}`, TTL.chessdb)) as ChessdbLine | undefined;
        if (!hit) missing.chessdb.add(fen);
        return hit;
      }
      return providers.chessdbLine(fen, undefined, undefined, fresh ? 0 : undefined);
    },
    missing: () => ({ explorer: [...missing.explorer], chessdb: [...missing.chessdb] }),
    counts: () => {
      const of = (m: Map<string, boolean>) => ({ cache: [...m.values()].filter((x) => !x).length, asked: [...m.values()].filter((x) => x).length });
      return { explorer: of(seen.explorer), chessdb: of(seen.chessdb) };
    },
    stats: () => stats,
    refused: () => file.refused(),
    compacted: () => file.compacted(),
    close: () => limiter.write(providers.limiterSnapshot()),
    asked: (kind) => fetched[kind],
    async plan(fens) {
      const keys = [...new Set(fens.map(fenKey))];
      const offline = o.offline === true || (local !== undefined && !local.address);
      let cached = 0;
      const rest: string[] = [];
      for (const k of keys) {
        const hit = local ? await cache.get('explorer', localCacheKey(local.id, k, filterHash(F)), Infinity) : await cache.get('explorer', lichessKey(k), TTL.explorer);
        if (hit !== undefined) cached++;
        else rest.push(k);
      }
      const byId = new Map<string, number>();
      let lichessOnly = 0;
      for (const k of rest) {
        if (!local) for (const id of localIdsOf(k) ?? []) byId.set(id, (byId.get(id) ?? 0) + 1);
        else if ((await cache.get('explorer', lichessKey(k), TTL.explorer)) !== undefined) lichessOnly++;
      }
      return {
        cached,
        ask: offline ? 0 : rest.length,
        missing: offline ? rest.length : 0,
        localOnly: [...byId].map(([id, n]) => ({ id, n })).sort((a, b) => b.n - a.n || a.id.localeCompare(b.id)),
        lichessOnly,
        ...(!local && !offline ? { rate: LICHESS_RATE } : {}),
      };
    },
  };
}

/**
 * The look-up plan in one line (§5.255), said before the answers are fetched: how many positions, how many from the cache,
 * how many asked (of Lichess's explorer, with the minutes at its rate), and those the cache folder holds only from the other
 * source, which are never read in its place (§5.232: a batch reads one source from start to end), with the way to read a
 * local index's kept answers when the batch reads that index throughout.
 */
export function planText(p: LookupPlan, what = 'explorer'): string {
  const total = p.cached + p.ask + p.missing;
  const parts = [`${what}: ${total} position(s), ${p.cached} answered from the cache`];
  if (p.ask) parts.push(`${p.ask} to ask${p.rate ? ` of Lichess's explorer at ${p.rate} a minute (about ${Math.max(1, Math.round(p.ask / p.rate))} min)` : ''}`);
  if (p.missing) parts.push(`${p.missing} not in the cache and not asked (from the cache alone)`);
  let line = `${parts.join(', ')}.`;
  const local = p.localOnly.reduce((a, x) => a + x.n, 0);
  if (local) {
    const ids = p.localOnly.map((x) => `local:${x.id} (${x.n})`).join(', ');
    line += ` ${local} of the ${p.ask ? 'positions to ask' : 'positions not in the cache'} are in the cache from a local index only, ${ids}: never read as Lichess's (PLAN.md §5.232, one source a batch), so ${p.ask ? 'they are asked' : 'they stay missing'}. A batch that reads that index from start to end reads its kept answers with --explorer local:<id> (no server needed; what it lacks is NOT COMPLETE, never asked of Lichess).`;
  }
  if (p.lichessOnly) line += ` ${p.lichessOnly} of the positions the local index lacks are in the cache from Lichess's explorer only: never read for a local index (PLAN.md §5.232).`;
  return line;
}
