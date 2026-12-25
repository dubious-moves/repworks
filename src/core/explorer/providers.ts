// Practical eval: the Lichess explorer and ChessDB clients (PLAN.md §5.21).
//
// Ported from q_extension `src/pe/providers.js` and `src/pe/cache.js` (createMemoryCache) at
// c26242f (github.com/skAeglund/q_extension, by the same owner), behaviour unchanged, under this
// repo's GPL-3.0-or-later. Changes: HTTP, the clock and `sleep` are inputs with no default (core
// reads no clock and does no fetch), and the explorer also takes Lichess's masters database
// (§5.23), which has no speed or rating filter and is never the local explorer's.
//
// Politeness rules:
//   - Lichess explorer: one request in flight, a token bucket of `ratePerMin` (burst `burst`),
//     and a 60 s pause of every queued call on HTTP 429.
//   - ChessDB: at most CDB_IN_FLIGHT requests in flight, lookups and analysis requests together,
//     the Lichess search's lookups first and analysis requests last. A rate-limit refusal pauses
//     the lane CDB_PAUSE_MS, then CDB_SLOW_GAP_MS between requests for CDB_SLOW_MS (§5.333). A
//     position or move is asked to be analysed at most once a day.
//   - Waiting explorer calls go highest priority first (the search's reach), and each root
//     position has a request budget (see explorer()).
//   - A cache hit costs nothing: no token, no budget, no queue slot.

import { BudgetOut, Cancelled, createLimiter, createRateLimiter, HttpError, type LimiterSnapshot, type Now, type Sleep } from './limiter.ts';
import { fenKey, type ChessdbAnswer, type ChessdbLine, type ChessdbMove, type ExplorerAnswer, type PeError } from './search.ts';
import type { Budget, CacheCounts } from './rounds.ts';

export const EXPLORER_BASE = 'https://explorer.lichess.org';
export const EXPLORER_URL = EXPLORER_BASE + '/lichess';
export const CHESSDB_URL = 'https://www.chessdb.cn/cdb.php';
/**
 * Games by id, as PGN (§5.42): a simple request only. Lichess answers it with
 * `Access-Control-Allow-Origin: *`, but `/game/export`'s preflight answers 404, so no token or
 * non-safelisted header may go with these (checked live, 2026-10-06; PLAN.md §5.42).
 */
export const GAMES_EXPORT_URL = 'https://lichess.org/api/games/export/_ids?moves=true&tags=true&clocks=false&evals=false&opening=false&literate=false';
export const MASTERS_PGN_URL = EXPLORER_BASE + '/masters/pgn/';
/** At most this many ids in one export (Lichess's limit is 300). */
export const GAMES_EXPORT_MAX = 300;
const GAMES_PAUSE_MS = 60000;
const CDB_RETRIES = 2; // a lookup that fails on the network is tried twice more,
const CDB_RETRY_MS = 1500; // after 1.5 s and then 3 s

/*
 * With a local explorer, ChessDB is what a search waits on: one lookup per position, about 340 ms
 * each. Two in flight managed about 210 a minute. 150 lookups at 3 in flight (450 a minute) went
 * through without an error on 2026-09-28, so 3. ChessDB is a free service, so not more.
 */
export const CDB_IN_FLIGHT = 3;

/*
 * After a refusal (PLAN.md §5.333). ChessDB's published source (noobpwnftw/chessdb, web/cdb.php, read
 * 2026-12-25) counts an address's requests under a key that lives one second and refuses those over a
 * limit that falls from 1000 to 5 as its queues grow: a refusal is over within a second, whatever the
 * limit is. So the lane waits CDB_PAUSE_MS, not the 30 s it once did, and for CDB_SLOW_MS after it the
 * requests go out CDB_SLOW_GAP_MS apart, under the lowest limit there is. The pause still doubles while
 * refusals go on, for a limit that is not as the source has it.
 */
export const CDB_PAUSE_MS = 1200;
export const CDB_SLOW_GAP_MS = 220;
export const CDB_SLOW_MS = 120000;
/** Analysis requests can wait: a refusal of one holds the next ones this long, doubling to eight times it. */
export const ANALYSE_PAUSE_MS = 30000;

/**
 * The local explorer's requests open at once (PLAN.md §5.318), as scripts/local-gate.ts has it: the
 * server answers one after another, and those of a position left are dropped while they wait here.
 */
export const LOCAL_IN_FLIGHT = 4;

/*
 * ChessDB's rate limit (PLAN.md §5.234). It refuses with HTTP 429, or at HTTP 200 with a body such as
 * `{"status":"rate limit exceeded"}` (seen on the owner's PC, 2026-11-30, two Practical processes side
 * by side). Such a body was once cached as an answer, a position unknown to ChessDB for a day, and
 * Practical's values moved (65.5 for 72.7). A refusal is never an answer: never cached, and an answer
 * of that kind already in a cache is skipped on read. The lane pauses CDB_PAUSE_MS, doubled with each
 * refusal to a request sent after the last pause began (up to CDB_PAUSE_MAX_MS), and back to
 * CDB_PAUSE_MS after an answer; a refused request is asked again, at most CDB_LIMIT_RETRIES times, and
 * then fails with an error that says so (`rateLimited`). The test is q_extension's cdbexplore's
 * (`rateLimited()` in repgen/explore.mjs at a396b4d).
 */
export const CDB_LIMIT_RETRIES = 10; // about three minutes of pauses
export const CDB_PAUSE_MAX_MS = 30000;

/** Whether ChessDB refused for its rate limit: HTTP 429, or a status that says so ('rate limit exceeded'). */
export function chessdbRateLimited(httpStatus: number, json: unknown): boolean {
  if (httpStatus === 429) return true;
  const st = json && typeof (json as { status?: unknown }).status === 'string' ? (json as { status: string }).status : '';
  return /rate.?limit|exceed|too many/i.test(st);
}

const DAY = 24 * 3600 * 1000;
export const TTL = {
  explorer: 30 * DAY,
  chessdb: 7 * DAY,
  chessdbUnknown: 1 * DAY, // ChessDB learns positions; ask again sooner
  analyse: 1 * DAY, // don't ask ChessDB to analyse the same thing twice a day
  // The panel shows a cached answer at once and asks again when it is older than this: ChessDB
  // adds moves and changes scores as it analyses, and a week-old answer had missed its two best
  // moves (2026-10-09). The searches keep the week: they ask hundreds of positions.
  panel: 60 * 60 * 1000,
  // ChessDB learns from being asked (`queryall`'s learn=1): a position it has hardly analysed
  // answers with a move or two, and with other scores and more moves seconds later. Measured
  // 2026-10-30: a lone 16.Re1 +0.56, +1.12 with two more moves 20 s on; 15.bxc3 shown +0.75 in the
  // panel, −0.44 on ChessDB a minute later. An answer is settled when an ask at least this long
  // after the one before agrees with it (`sameEvals`); the panel asks until it is (service.ts).
  settle: 15 * 1000,
  // After asking, look the position up again once this has passed: a queued position had evals
  // about 65 s later when measured (2026-09-25). Still unknown then, it is looked up again at this
  // interval for `recheckFor`, whenever a search needs it.
  recheck: 2 * 60 * 1000,
  recheckFor: 60 * 60 * 1000,
};

/** The response the clients read: what `fetch`'s Response has, and a fake's. */
export interface HttpResponse {
  status: number;
  ok: boolean;
  json(): Promise<unknown>;
  /** The body as text (the game exports' PGN). */
  text?(): Promise<string>;
  headers?: { forEach(callback: (value: string, key: string) => void): void };
}

export type Http = (url: string, init?: { headers?: Record<string, string>; cache?: 'no-store'; method?: 'GET' | 'POST'; body?: string }) => Promise<HttpResponse>;

/** Records are kept with the time they were stored; expiry is checked on read (the TTL is the caller's). */
export interface ExplorerCache {
  get(store: 'explorer' | 'chessdb', key: string, ttl: number): Promise<unknown>;
  put(store: 'explorer' | 'chessdb', key: string, value: unknown): Promise<void>;
  count?(): Promise<Record<string, number>>;
}

/** Which of Lichess's databases: its players' games (the filter applies) or the masters'. */
export type ExplorerDb = 'lichess' | 'masters';

export interface ExplorerFilter {
  speeds?: string[];
  ratings?: number[];
  /** `YYYY-MM`: games from then on. */
  since?: string;
  /** `YYYY-MM`: games up to then (an overnight gather's older passes, §5.102). */
  until?: string;
  db?: ExplorerDb;
  /** Also name this many top and recent games (the storm's walks, §5.42); never the local explorer's. */
  games?: number;
}

export function filterHash(f: ExplorerFilter | undefined): string {
  const g = f || {};
  const parts = [
    (g.speeds || []).slice().sort().join(','),
    (g.ratings || [])
      .slice()
      .sort((a, b) => a - b)
      .join(','),
    g.since || '',
  ];
  // Masters answers are another database's: their own key. Lichess's keep q_extension's.
  const games = (g.games ? '|g' + g.games : '') + (g.until ? '|u' + g.until : '');
  if (g.db === 'masters') return 'masters' + games;
  return parts.join('|') + games;
}

// `base` is the explorer to ask: Lichess's unless a local one (localExplorerUrl) is given.
export function explorerUrl(fen: string, f: ExplorerFilter, base?: string): string {
  if (f.db === 'masters' && !base) {
    return EXPLORER_BASE + '/masters?fen=' + encodeURIComponent(fenKey(fen)) + '&moves=30&topGames=' + (f.games || 0);
  }
  const n = f.games || 0;
  let q = 'variant=standard&fen=' + encodeURIComponent(fenKey(fen)) + '&speeds=' + (f.speeds || []).join(',') + '&ratings=' + (f.ratings || []).join(',') + '&moves=30&topGames=' + n + '&recentGames=' + n;
  if (f.since) q += '&since=' + f.since;
  if (f.until) q += '&until=' + f.until;
  return (base || EXPLORER_URL) + '?' + q;
}

/*
 * A local explorer (q_extension's tools/explorerdb.mjs serve) answers the same queries at
 * <address>/lichess and says which index it serves at <address>/info. The address is what the
 * user typed, e.g. "http://localhost:9337"; '' means none.
 */
export function localAddress(a: string | undefined): string {
  let s = String(a || '')
    .trim()
    .replace(/\/+$/, '');
  if (s && !/^https?:\/\//i.test(s)) s = 'http://' + s;
  return s;
}
export function localExplorerUrl(fen: string, f: ExplorerFilter, address: string): string {
  return explorerUrl(fen, f, localAddress(address) + '/lichess');
}

export interface LocalInfo {
  id: string;
  filter: unknown;
  [key: string]: unknown;
}

// What the local explorer at `address` serves (its /info), or an error saying why not.
export function localInfo(http: Http, address: string): Promise<LocalInfo> {
  const at = localAddress(address);
  if (!at) return Promise.reject(HttpError(0, 'no address'));
  return Promise.resolve()
    .then(() => http(at + '/info', { cache: 'no-store' }))
    .catch((e: unknown) => {
      throw HttpError(0, 'nothing answers at ' + at + ' (' + ((e as Error)?.message || e) + ')');
    })
    .then((res) => {
      if (!res.ok) throw HttpError(res.status, at + ' answered HTTP ' + res.status);
      return res.json().catch(() => null);
    })
    .then((j) => {
      const info = j as LocalInfo | null;
      if (!info || !info.id || !info.filter) throw HttpError(0, at + ' is not a local explorer (tools/explorerdb.mjs serve)');
      return info;
    });
}

interface RawExplorer {
  white?: number;
  draws?: number;
  black?: number;
  moves?: { uci: string; san: string; white?: number; draws?: number; black?: number; averageRating?: number }[];
}

export type CompactExplorer = Required<Pick<ExplorerAnswer, 'total' | 'white' | 'draws' | 'black'>> & {
  moves: (ExplorerAnswer['moves'][number] & { rating?: number })[];
  /** The ids of the games named (top games, then recent ones), when asked for. */
  gameIds?: string[];
};

// Only what the search needs: the counts per move and for the position also feed the prepared
// score (search.ts). The panel also shows a move's average rating (§5.23), so it is kept when the
// answer has one.
export function compactExplorer(json: unknown): CompactExplorer {
  const j = (json || {}) as RawExplorer & { topGames?: { id?: unknown }[]; recentGames?: { id?: unknown }[] };
  const total = (j.white || 0) + (j.draws || 0) + (j.black || 0);
  const named = [...(j.topGames || []), ...(j.recentGames || [])].map((g) => g?.id).filter((id): id is string => typeof id === 'string' && /^[A-Za-z0-9]{8}$/.test(id));
  const out: CompactExplorer = {
    total,
    white: j.white || 0,
    draws: j.draws || 0,
    black: j.black || 0,
    moves: (j.moves || []).map((m) => {
      const out: CompactExplorer['moves'][number] = {
        uci: m.uci,
        san: m.san,
        white: m.white || 0,
        draws: m.draws || 0,
        black: m.black || 0,
        games: (m.white || 0) + (m.draws || 0) + (m.black || 0),
      };
      if (typeof m.averageRating === 'number') out.rating = m.averageRating;
      return out;
    }),
  };
  if (j.topGames || j.recentGames) out.gameIds = [...new Set(named)];
  return out;
}

export function compactChessdb(json: unknown): ChessdbAnswer & { moves: NonNullable<ChessdbAnswer['moves']> } {
  const j = (json || {}) as { status?: string; moves?: { uci: string; san: string; score: unknown; note?: unknown }[] };
  return {
    status: j.status || 'unknown',
    moves: (j.moves || []).map((m) => {
      const out: ChessdbMove = { uci: m.uci, san: m.san, score: Number(m.score) };
      // `! (05-01)`: the replies ChessDB knows after the move, and the good ones among them.
      const note = typeof m.note === 'string' ? /\((\d+)-\d+\)/.exec(m.note) : null;
      if (note) out.replies = Number(note[1]);
      return out;
    }),
  };
}

/** `querypv`'s answer: the line's length in plies, and its first move; depth 0 when ChessDB has none. */
export function compactChessdbLine(json: unknown): ChessdbLine {
  const j = (json || {}) as { status?: string; depth?: unknown; pv?: unknown };
  const depth = j.status === 'ok' ? Number(j.depth) : 0;
  const first = Array.isArray(j.pv) && typeof j.pv[0] === 'string' ? j.pv[0] : undefined;
  return { depth: Number.isFinite(depth) ? depth : 0, ...(first ? { uci: first } : {}) };
}

/** Scores this close (centipawns) count as the same: ChessDB's own drift between two asks. */
export const SAME_CP = 10;

/** Two ChessDB answers that say the same: the same status, the same scored moves, each within SAME_CP. */
export function sameEvals(a: ChessdbAnswer, b: ChessdbAnswer): boolean {
  if (a.status !== b.status) return false;
  const scored = (x: ChessdbAnswer) => new Map((x.moves || []).filter((m) => Number.isFinite(m.score)).map((m) => [m.uci, m.score] as const));
  const ma = scored(a);
  const mb = scored(b);
  if (ma.size !== mb.size) return false;
  for (const [uci, score] of ma) {
    const other = mb.get(uci);
    if (other === undefined || Math.abs(other - score) > SAME_CP) return false;
  }
  return true;
}

export interface ProviderStats {
  explorerRequests?: number;
  explorer429?: number;
  chessdbRequests?: number;
  chessdb429?: number;
  /** ChessDB's rate-limit refusals (HTTP 429 or the body), each asked again after the lane's pause (§5.234). */
  chessdbLimited?: number;
  /** Requests given up on after CDB_LIMIT_RETRIES refusals: the caller failed with `rateLimited`. */
  chessdbGaveUp?: number;
  /** Refusals found in the cache (written before §5.234) and skipped, never read as an answer. */
  chessdbLimitedCached?: number;
  /**
   * Refusals of an analysis request (`queue`, `store`; PLAN.md §5.307): counted apart, never pausing the lookups' lane
   * (the batch ne2-5th-b-2026-12-20 met 750 refusals in one run while a lookup from elsewhere answered in a second).
   */
  chessdbAnalyseLimited?: number;
  /** Analysis requests not sent while the analysis pause held (fire and forget: asked again another time). */
  chessdbAnalyseSkipped?: number;
  chessdbAnalyse?: number;
  localRequests?: number;
  rateHeaders?: Record<string, string>;
  [key: string]: unknown;
}

/**
 * ctx (optional) = { priority, budget: { limit, spent }, exempt, counts }
 *   priority  higher is fetched first (the search passes the mass a node explains)
 *   budget    uncached requests allowed for one root position, shared by its rows; charged when
 *             a request is queued, refunded if it is dropped as stale
 *   exempt    charged but never refused - the first iteration, so every row gets a value
 *   counts    { hits, misses }, bumped per call, so the caller can tell how much of its work the
 *             cache is carrying
 * A cache hit, or joining a request already in flight, costs nothing.
 */
export interface ExplorerContext {
  priority?: number;
  budget?: Budget;
  exempt?: boolean;
  counts?: CacheCounts;
}

export interface ProvidersOptions {
  http: Http;
  cache: ExplorerCache;
  /** The token, or '' for none. */
  getToken(): Promise<string>;
  now: Now;
  sleep: Sleep;
  stats?: ProviderStats;
  ratePerMin?: number;
  burst?: number;
  /** The address of a local explorer, or a function returning it (it can change); '' for Lichess. */
  localExplorer?: string | (() => string);
  /** ChessDB lookups in flight, 1 to CDB_IN_FLIGHT (the default and the most): fewer when another process asks ChessDB too (§5.253). */
  cdbInFlight?: number;
  /** ChessDB refused a lookup for its rate limit: the lane waits this long (ms). */
  onChessdbPause?(ms: number): void;
}

/** The ChessDB lane's width: a whole number from 1 to CDB_IN_FLIGHT, else CDB_IN_FLIGHT. */
export const cdbLaneWidth = (n: number | undefined): number =>
  n !== undefined && Number.isInteger(n) && n >= 1 ? Math.min(n, CDB_IN_FLIGHT) : CDB_IN_FLIGHT;

export interface Providers {
  explorer(fen: string, filter: ExplorerFilter, isStale?: () => boolean, ctx?: ExplorerContext): Promise<CompactExplorer>;
  /** Games by Lichess id as one PGN text: one export at a time, no token (§5.42). */
  games(ids: readonly string[]): Promise<string>;
  /** A masters game's PGN. */
  mastersGame(id: string): Promise<string>;
  /** maxAge: a cached answer older than this (ms) is asked again. */
  chessdb(fen: string, isStale?: () => boolean, priority?: number, maxAge?: number): Promise<ChessdbAnswer>;
  /** ChessDB's best line's depth from a position (§5.139); maxAge as chessdb's. */
  chessdbLine(fen: string, isStale?: () => boolean, priority?: number, maxAge?: number): Promise<ChessdbLine>;
  analyse(fen: string, uci?: string | null): Promise<boolean>;
  testToken(token: string): Promise<{ ok: boolean; status: number }>;
  localInfo(address: string): Promise<LocalInfo>;
  pausedFor(): number;
  /** Requests in flight or waiting: ChessDB's and the local explorer's (§5.318). */
  pending(): { chessdb: number; local: number };
  /** How long ChessDB's lookups still wait after a rate-limit refusal (ms). */
  chessdbPausedFor(): number;
  sweep(): void;
  queued(): number;
  setRate(r: number): void;
  setBurst(b: number): void;
  limiterSnapshot(): LimiterSnapshot;
  limiterRestore(s: Partial<LimiterSnapshot> | null | undefined): void;
}

/**
 * A request shared by everyone who asked for it while it was on its way: its job (to raise its
 * priority) and its askers' staleness tests. It is dropped only once every asker has gone stale, so
 * the panel joining a position the Practical search queued keeps it when the search moves on.
 */
type Joined<T> = Promise<T> & { job?: { priority: number } | null; askers?: ((() => boolean) | undefined)[] };

export function createProviders(o: ProvidersOptions): Providers {
  const stats = o.stats || {};
  const lichess = createRateLimiter({ now: o.now, sleep: o.sleep, ratePerMin: o.ratePerMin, burst: o.burst });
  const cdbLane = createLimiter(cdbLaneWidth(o.cdbInFlight));
  const localLane = createLimiter(LOCAL_IN_FLIGHT);
  const sleep = o.sleep;
  let cdbPausedUntil = 0;
  let cdbPauseFrom = -Infinity; // when the last pause began
  let cdbStrikes = 0; // refusals since the last answer, counting one a pause
  let cdbSlowUntil = 0; // until then requests go out CDB_SLOW_GAP_MS apart,
  let cdbNext = 0; // the next one not before this
  // Analysis requests (`queue`, `store`) pause on their own (PLAN.md §5.307): a refusal of one never holds the lookups.
  let analysePausedUntil = 0;
  let analyseStrikes = 0;
  const bump = (k: keyof ProviderStats) => {
    stats[k] = ((stats[k] as number | undefined) || 0) + 1;
  };

  /** Resolves when a ChessDB request may go out: the pause over and, while slowed, its turn come. */
  function cdbTurn(): Promise<void> {
    const t = now();
    const at = Math.max(cdbPausedUntil, t < cdbSlowUntil ? cdbNext : 0);
    if (at > t) return sleep(at - t).then(cdbTurn);
    cdbNext = t + CDB_SLOW_GAP_MS;
    return Promise.resolve();
  }

  // A ChessDB request waits out a rate-limit pause in its lane slot, so nothing else goes out either
  // until the pause is over. Its answer's body is read here: a refusal (HTTP 429 or the body, §5.234)
  // pauses the lane and rejects with `rateLimited`, so no caller reads or caches it.
  function cdbFetch(url: string, kind: 'look' | 'analyse' = 'look'): Promise<unknown> {
    let sent = 0;
    return cdbTurn()
      .then(() => {
        sent = now();
        return o.http(url);
      })
      .then((res) => {
        if (res.status === 429) bump('chessdb429');
        else if (!res.ok) throw HttpError(res.status);
        return (res.status === 429 ? Promise.resolve(null) : res.json()).then((json) => {
          if (!chessdbRateLimited(res.status, json)) {
            if (kind === 'look') cdbStrikes = 0;
            else analyseStrikes = 0;
            return json;
          }
          cdbSlowUntil = now() + CDB_SLOW_MS;
          if (kind === 'analyse') {
            // An analysis request refused: no lookup pauses for it; the next ones wait out a pause of their own.
            bump('chessdbAnalyseLimited');
            analyseStrikes++;
            analysePausedUntil = now() + ANALYSE_PAUSE_MS * 2 ** Math.min(3, analyseStrikes - 1);
            const e = HttpError(429, 'ChessDB refused the analysis request for its rate limit');
            e.rateLimited = true;
            throw e;
          }
          bump('chessdbLimited');
          // Requests already on their way when a pause began are refused with it: one strike a pause.
          if (sent > cdbPauseFrom) {
            cdbStrikes++;
            cdbPauseFrom = now();
            cdbPausedUntil = now() + Math.min(CDB_PAUSE_MAX_MS, CDB_PAUSE_MS * 2 ** (cdbStrikes - 1));
            o.onChessdbPause?.(cdbPausedUntil - now());
          }
          const e = HttpError(429, 'ChessDB refused the request for its rate limit');
          e.rateLimited = true;
          throw e;
        });
      });
  }
  const inflight = new Map<string, Joined<unknown>>(); // identical concurrent requests share one fetch
  const asking = new Map<string, Promise<boolean>>(); // analysis requests on their way

  /** The request under `key` already on its way, joined by one more asker; or undefined. */
  function join<T>(key: string, isStale: (() => boolean) | undefined, priority: number | undefined): Joined<T> | undefined {
    const hit = inflight.get(key);
    if (!hit) return undefined;
    hit.askers?.push(isStale);
    if (hit.job && (priority || 0) > hit.job.priority) hit.job.priority = priority!;
    return hit as Joined<T>;
  }

  function once<T>(key: string, isStale: (() => boolean) | undefined, priority: number | undefined, make: (stale: () => boolean) => Joined<T>): Joined<T> {
    const hit = join<T>(key, isStale, priority);
    if (hit) return hit;
    const askers = [isStale];
    const p = make(() => askers.every((f) => !!f && f()));
    p.askers = askers;
    inflight.set(key, p);
    const clear = () => {
      inflight.delete(key);
    };
    p.then(clear, clear);
    return p;
  }

  function explorer(fen: string, filter: ExplorerFilter, isStale?: () => boolean, context?: ExplorerContext): Promise<CompactExplorer> {
    const ctx = context || {};
    // Masters is Lichess's even with a local explorer: the local index is a month of Lichess games.
    const local = filter.db === 'masters' || filter.games ? '' : localAddress(typeof o.localExplorer === 'function' ? o.localExplorer() : o.localExplorer);
    if (local) return localExplorer(local, fen, filter, isStale, ctx);
    const key = fenKey(fen) + '#' + filterHash(filter);
    const counts = ctx.counts || {};
    return o.cache.get('explorer', key, TTL.explorer).then((hit) => {
      const joined = hit ? undefined : join<CompactExplorer>('x' + key, isStale, ctx.priority);
      if (hit || joined) {
        counts.hits = (counts.hits || 0) + 1;
        counts.onCount?.();
        return (hit as CompactExplorer) || joined!;
      }
      counts.misses = (counts.misses || 0) + 1;
      const budget = ctx.budget;
      if (budget) {
        if (!ctx.exempt && budget.spent >= (budget.hard ?? budget.limit)) throw BudgetOut();
        budget.spent++;
      }
      counts.onCount?.();
      const p = once<CompactExplorer>('x' + key, isStale, ctx.priority, (stale) => {
        const out: { job: { priority: number } | null } = { job: null };
        const attempt = (): Promise<CompactExplorer> => {
          const scheduled = lichess.schedule(
            () =>
              o
                .getToken()
                .then((token) => {
                  if (!token) throw HttpError(0, 'no-token');
                  bump('explorerRequests');
                  return o.http(explorerUrl(fen, filter), { headers: { Authorization: 'Bearer ' + token } });
                })
                .then((res) => {
                  noteRateHeaders(res);
                  if (res.status === 429) {
                    bump('explorer429');
                    lichess.pause(60000);
                    const e = HttpError(429);
                    e.retry = true;
                    throw e;
                  }
                  if (!res.ok) throw HttpError(res.status);
                  return res.json().then((j) => {
                    const v = compactExplorer(j);
                    return o.cache.put('explorer', key, v).then(() => v);
                  });
                }),
            stale,
            out.job ? out.job.priority : ctx.priority,
          );
          out.job = scheduled.job;
          return scheduled.catch((e: PeError) => {
            // Re-queued only after this job has left the lane, so the retry waits out the pause
            // like everything else instead of deadlocking on itself.
            if (e && e.retry) return attempt();
            throw e;
          });
        };
        const shared = attempt() as Joined<CompactExplorer>;
        Object.defineProperty(shared, 'job', { get: () => out.job });
        return shared;
      });
      if (budget) {
        p.catch((e: PeError) => {
          if (e && e.cancelled) budget.spent--;
        });
      }
      return p;
    });
  }

  /*
   * The local explorer is asked directly: no token, no rate limit, no budget, since none of them
   * protect anything on your own machine. Its answers aren't cached either. The server answers in a
   * millisecond or two, and a cache would mix one index's counts with Lichess's under the same
   * key. For the budget estimate in rounds.ts an answer counts as a cache hit, since it costs no
   * Lichess request.
   */
  function localExplorer(address: string, fen: string, filter: ExplorerFilter, isStale: (() => boolean) | undefined, ctx: ExplorerContext): Promise<CompactExplorer> {
    const counts = ctx.counts || {};
    counts.hits = (counts.hits || 0) + 1;
    counts.onCount?.();
    const url = localExplorerUrl(fen, filter, address);
    return once<CompactExplorer>('l' + url, isStale, ctx.priority, (stale) => {
      const ask = () => {
        bump('localRequests');
        return Promise.resolve()
          .then(() => o.http(url))
          .catch((e: unknown) => {
            throw HttpError(0, 'local explorer not answering at ' + address + ' (' + ((e as Error)?.message || e) + ')');
        })
          .then((res) => {
            if (!res.ok) throw HttpError(res.status, 'local explorer');
            return res.json();
        })
          .then(compactExplorer);
      };
      return localLane(ask, stale, ctx.priority);
    });
  }

  // Recorded so the settings can show what Lichess says about its limit.
  function noteRateHeaders(res: HttpResponse) {
    if (!res || !res.headers || !res.headers.forEach) return;
    const seen: Record<string, string> = {};
    res.headers.forEach((v, k) => {
      if (/rate|retry/i.test(k)) seen[k] = v;
    });
    if (Object.keys(seen).length) stats.rateHeaders = seen;
  }

  function now() {
    return o.now();
  }

  // priority: among lookups waiting for the lane, higher goes first (createLimiter).
  function chessdb(fen: string, isStale?: () => boolean, priority?: number, maxAge?: number): Promise<ChessdbAnswer> {
    const key = fenKey(fen);
    return Promise.all([o.cache.get('chessdb', key, TTL.chessdb), o.cache.get('chessdb', 'ask|' + key, TTL.analyse)]).then((r) => {
      let hit = r[0] as (ChessdbAnswer & { t: number }) | undefined;
      const ask = r[1] as { t: number } | undefined;
      // A refusal cached before §5.234 is no answer: asked again.
      if (hit && chessdbRateLimited(200, hit)) {
        bump('chessdbLimitedCached');
        hit = undefined;
      }
      // Asked to analyse it: look again once ChessDB has had time to, so a later round or search
      // sees the new evals. A known position (a move was asked for) is looked up once more; an
      // unknown one until it is known, for a while.
      const asked = hit && ask && now() - Math.max(hit.t || 0, ask.t) >= TTL.recheck && (hit.status === 'ok' ? ask.t >= (hit.t || 0) : now() - ask.t < TTL.recheckFor);
      const young = maxAge === undefined || now() - (hit?.t || 0) < maxAge;
      if (hit && !asked && young && (hit.status === 'ok' || now() - hit.t < TTL.chessdbUnknown)) return hit;
      return cdbAsk<ChessdbAnswer>('c' + key, CHESSDB_URL + '?action=queryall&json=1&board=' + encodeURIComponent(fen), isStale, priority, (j) => {
        const v: ChessdbAnswer = compactChessdb(j);
        v.t = now();
        if (hit && v.t - (hit.t || 0) >= TTL.settle && sameEvals(hit, v)) v.settled = true;
        return o.cache.put('chessdb', key, v).then(() => v);
      });
    });
  }

  /*
   * ChessDB's best line from a position (`querypv`), for its depth (§5.139): how many plies its
   * best move's score is backed up from. The panel's alone; cached with the answers, asked again
   * when older than maxAge.
   */
  function chessdbLine(fen: string, isStale?: () => boolean, priority?: number, maxAge?: number): Promise<ChessdbLine> {
    const key = 'pv|' + fenKey(fen);
    return o.cache.get('chessdb', key, TTL.chessdb).then((r) => {
      const hit = r as ChessdbLine | undefined;
      if (hit && (maxAge === undefined || now() - (hit.t || 0) < maxAge)) return hit;
      return cdbAsk<ChessdbLine>('p' + key, CHESSDB_URL + '?action=querypv&json=1&board=' + encodeURIComponent(fen), isStale, priority, (j) => {
        const v = compactChessdbLine(j);
        v.t = now();
        return o.cache.put('chessdb', key, v).then(() => v);
      });
    });
  }

  /*
   * One ChessDB request on its lane, joined by the same ask while in flight, retried as cdbRetryable
   * says. A rate-limit refusal is asked again (after the lane's pause, which cdbFetch waits out) up to
   * CDB_LIMIT_RETRIES times, apart from the network's tries; then it fails, `rateLimited`.
   */
  function cdbAsk<T>(onceKey: string, url: string, isStale: (() => boolean) | undefined, priority: number | undefined, read: (json: unknown) => Promise<T>): Promise<T> {
    return once<T>(onceKey, isStale, priority, (stale) => {
      const out: { job: { priority: number } | null } = { job: null };
      function attempt(tries: number, limited: number): Promise<T> {
        const p = cdbLane(
          () => {
            bump('chessdbRequests');
            return cdbFetch(url).then(read);
          },
          stale,
          out.job ? out.job.priority : priority,
        );
        out.job = p.job;
        return p.catch((e: PeError) => {
          if (e?.rateLimited) {
            if (stale()) throw e;
            if (limited < CDB_LIMIT_RETRIES) return attempt(tries, limited + 1);
            bump('chessdbGaveUp');
            throw Object.assign(HttpError(429, `ChessDB refused ${limited + 1} times in a row for its rate limit (the last pause ${Math.round(Math.min(CDB_PAUSE_MAX_MS, CDB_PAUSE_MS * 2 ** Math.max(0, cdbStrikes - 1)) / 1000)} s)`), { rateLimited: true });
          }
          if (!cdbRetryable(e) || tries >= CDB_RETRIES || stale()) throw e;
          return sleep(CDB_RETRY_MS * (tries + 1)).then(() => attempt(tries + 1, limited));
        });
      }
      const p = attempt(0, 0) as Joined<T>;
      // A joined request's priority is raised through p.job: the one waiting now.
      Object.defineProperty(p, 'job', { get: () => out.job });
      return p;
    });
  }

  /*
   * A dropped connection is retried, not passed on: one failed lookup in a deeper round stops the
   * whole table ('error'). Seen live on 2026-09-28, the page's own ChessDB fetch failing with
   * ERR_CONNECTION_CLOSED once, while 150 lookups at 3 in flight (450 a minute) all went through: a
   * passing network fault, not a limit. A rate-limit refusal is cdbAsk's (§5.234). Other HTTP
   * errors under 500 are ChessDB's answer and final.
   */
  function cdbRetryable(e: PeError | undefined): boolean {
    return !!e && !e.cancelled && (!e.status || e.status >= 500);
  }

  /*
   * Ask ChessDB to analyse a position it doesn't know (`queue`), or one move from a position it
   * does know (`store`, uci in ChessDB's spelling: castling is e1g1). It analyses in the
   * background; the answer is 'ok', or nothing for a position it finds trivial. Resolves true when
   * a request was sent, false when it was asked already today. Not dropped when the search moves
   * on: the analysis is worth having anyway. Off unless the owner switches it on (D9).
   */
  function analyse(fen: string, uci?: string | null): Promise<boolean> {
    const key = fenKey(fen);
    const what = key + (uci ? '|' + uci : '');
    const going = asking.get(what);
    if (going) return going;
    const p = o.cache.get('chessdb', 'ask|' + what, TTL.analyse).then((done) => {
      if (done) return false;
      // While ChessDB refuses analysis requests, none is sent (not recorded as asked: asked again another time).
      if (analysePausedUntil > now()) {
        bump('chessdbAnalyseSkipped');
        return false;
      }
      return cdbLane(() => {
        if (analysePausedUntil > now()) {
          bump('chessdbAnalyseSkipped');
          return Promise.resolve(false);
        }
        bump('chessdbAnalyse');
        const url = CHESSDB_URL + '?action=' + (uci ? 'store' : 'queue') + '&json=1&board=' + encodeURIComponent(fen) + (uci ? '&move=move:' + uci : '');
        // A refusal rejects here (cdbFetch) and is not recorded as asked: asked again next time.
        return cdbFetch(url, 'analyse').then(() => {
          const t = { t: now() };
          // The position-level record is what chessdb() checks to know it should look again.
          return Promise.all([o.cache.put('chessdb', 'ask|' + what, t), uci ? o.cache.put('chessdb', 'ask|' + key, t) : null]).then(() => true);
        });
      }, undefined, -1); // after every lookup waiting (§5.333)
    });
    asking.set(what, p);
    const clear = () => {
      asking.delete(what);
    };
    p.then(clear, clear);
    return p;
  }

  // A token check that bypasses the cache: one request for the start position.
  function testToken(token: string): Promise<{ ok: boolean; status: number }> {
    return lichess
      .schedule(() => {
        bump('explorerRequests');
        const f = { speeds: ['blitz'], ratings: [2000] };
        return o.http(explorerUrl('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -', f), { headers: { Authorization: 'Bearer ' + token } });
      })
      .then((res) => {
        noteRateHeaders(res);
        if (res.status === 429) {
          bump('explorer429');
          lichess.pause(60000);
        }
        return { ok: res.ok, status: res.status };
      });
  }

  // The game exports: one at a time; a 429 pauses them a minute and the export is tried once more.
  const gameLane = createLimiter(1);
  let gamesPausedUntil = 0;
  function gameText(url: string, init?: Parameters<Http>[1], tried = 0): Promise<string> {
    return gameLane(() => {
      const wait = gamesPausedUntil - now();
      return (wait > 0 ? sleep(wait) : Promise.resolve()).then(() => {
        bump('gameRequests');
        return o.http(url, init);
      });
    }).then((res) => {
      if (res.status === 429) {
        gamesPausedUntil = now() + GAMES_PAUSE_MS;
        if (tried < 1) return gameText(url, init, tried + 1);
      }
      if (!res.ok || !res.text) throw HttpError(res.status);
      return res.text();
    });
  }
  function games(ids: readonly string[]): Promise<string> {
    const list = [...new Set(ids.filter((id) => /^[A-Za-z0-9]{8}$/.test(id)))].slice(0, GAMES_EXPORT_MAX);
    if (!list.length) return Promise.resolve('');
    // text/plain keeps it a simple request: no preflight, which this endpoint's sibling refuses.
    return gameText(GAMES_EXPORT_URL, { method: 'POST', body: list.join(','), headers: { 'Content-Type': 'text/plain' } });
  }
  function mastersGame(id: string): Promise<string> {
    if (!/^[A-Za-z0-9]{8}$/.test(id)) return Promise.reject(HttpError(0, 'not a game id'));
    return gameText(MASTERS_PGN_URL + id);
  }

  return {
    explorer,
    games,
    mastersGame,
    chessdb,
    chessdbLine,
    analyse,
    testToken,
    localInfo: (address) => localInfo(o.http, address),
    pausedFor: lichess.pausedFor,
    pending: () => ({ chessdb: cdbLane.pending(), local: localLane.pending() }),
    chessdbPausedFor: () => Math.max(0, cdbPausedUntil - now()),
    sweep: lichess.sweep,
    queued: lichess.queued,
    setRate: lichess.setRate,
    setBurst: lichess.setBurst,
    limiterSnapshot: lichess.snapshot,
    limiterRestore: lichess.restore,
  };
}

// Kept for the worker: a cancelled job's error.
export { Cancelled };

/** A memory-only cache with the same interface, for tests (q_extension's createMemoryCache). */
export function createMemoryCache(now: Now): ExplorerCache & { map: Map<string, { t: number; v: unknown }> } {
  const m = new Map<string, { t: number; v: unknown }>();
  return {
    get: (store, key, ttl) => {
      const rec = m.get(store + '|' + key);
      return Promise.resolve(rec && now() - rec.t < ttl ? rec.v : undefined);
    },
    put: (store, key, v) => {
      m.set(store + '|' + key, { t: now(), v });
      return Promise.resolve();
    },
    count: () => Promise.resolve({ size: m.size }),
    map: m,
  };
}
