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
import { createFileCache, limiterFile } from '../practical-lib.ts';
import { localCacheKey, pastIndex, sourceText, type ExplorerSource, type LocalIndex } from '../explorer-source.ts';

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
  /** Keeps the limiter's state for the next run. */
  close(): void;
}

const TIMEOUT_MS = 30_000;
export const nodeHttp: Http = (url, init) => {
  const timed = url.startsWith(EXPLORER_BASE) || url.startsWith(CHESSDB_URL) || /^https?:\/\/(localhost|127\.|\[::1\])/.test(url);
  return fetch(url, timed ? { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) } : init) as unknown as ReturnType<Http>;
};

const DAY = 24 * 3600 * 1000;

/**
 * `cacheDir`: a scripts/practical.ts cache folder. `token`: the Lichess token, '' for none.
 * `offline`: ask nothing, answer from the cache alone. `http`: a fake, in tests. `explorerDays`:
 * how old an explorer answer may be for the audit's counts (the clients' own 30 days when not
 * given). Only reading is stretched: an answer is stamped with the time it was fetched, so
 * Practical reads it by its own rule and a ChessDB answer is never older than its seven days.
 */
export function createLookups(o: { cacheDir: string; token: string; offline?: boolean; http?: Http; now?: () => number; sleep?: (ms: number) => Promise<void>; explorerDays?: number; local?: LocalIndex }): Lookups {
  const now = o.now ?? Date.now;
  const file = createFileCache(o.cacheDir, now);
  const stretch = Math.max(0, (o.explorerDays ?? 0) * DAY - TTL.explorer);
  const cache: typeof file = { ...file, get: (store, key, ttl) => file.get(store, key, store === 'explorer' ? ttl + stretch : ttl) };
  const limiter = limiterFile(o.cacheDir);
  const stats: ProviderStats = {};
  const providers = createProviders({
    http: o.http ?? nodeHttp,
    cache,
    getToken: () => Promise.resolve(o.offline ? '' : o.token),
    now,
    sleep: o.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))),
    stats,
    ratePerMin: LICHESS_RATE,
    burst: OWN_BURST,
  });
  const saved = limiter.read();
  if (saved) providers.limiterRestore(saved);
  const missing = { explorer: new Set<string>(), chessdb: new Set<string>() };
  const past = new Set<string>();
  const http = o.http ?? nodeHttp;
  const local = o.local;
  const source: ExplorerSource = local ? { kind: 'local', index: local } : { kind: 'lichess' };
  /** The local index's answer: the cache's under its own key, else the server's (kept); past its plies: missing. */
  async function fromIndex(index: LocalIndex, fen: string): Promise<CompactExplorer | undefined> {
    const key = localCacheKey(index.id, fen, filterHash(FILTER));
    const hit = (await cache.get('explorer', key, Infinity)) as CompactExplorer | undefined;
    if (hit) return hit;
    if (o.offline || !index.address) {
      missing.explorer.add(fen);
      return undefined;
    }
    let raw: unknown;
    stats.localRequests = (stats.localRequests ?? 0) + 1;
    try {
      const res = await http(localExplorerUrl(fen, FILTER, index.address));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      raw = await res.json();
    } catch (e) {
      throw new Error(`The local explorer at ${index.address} stopped answering (${(e as Error)?.message ?? e}). Nothing was asked of Lichess in its place: start it again and run the same command.`);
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
      if (local) return fromIndex(local, fen);
      if (o.offline) {
        // Straight from the cache, under the clients' own keys: nothing is queued behind the rate limit.
        const hit = (await cache.get('explorer', `${fenKey(fen)}#${filterHash(FILTER)}`, TTL.explorer)) as CompactExplorer | undefined;
        if (!hit) missing.explorer.add(fen);
        return hit;
      }
      try {
        return await providers.explorer(fen, FILTER);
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
        return hit;
      }
      // maxAge 0: no cached answer is young enough, and the new one takes its place.
      return providers.chessdb(fen, undefined, undefined, fresh ? 0 : undefined);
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
    stats: () => stats,
    close: () => limiter.write(providers.limiterSnapshot()),
  };
}
