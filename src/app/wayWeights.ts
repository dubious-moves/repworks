// The ways into a route pool's meeting, weighted by the games (PLAN.md §5.262): each way's reach in
// the explorer's games (Lichess's or the local index, at the explorer's own filter), measured in the
// background through the explorer worker (its limiter and IndexedDB cache) and kept on this device
// by pool, its ways and the filter. Training never waits for it: a pool with no weights kept walks
// its ways in equal turns, offline too, and a lookup that fails (offline, no Lichess login) stops the
// measuring until the next time the training data is read.
import { offlineMode } from '../platform/offline.ts';
import type { FromWorker, ToWorker } from '../core/explorer/service.ts';
import type { RepertoireIndex } from '../core/repertoire/index.ts';
import { startPosition } from '../core/study/tree.ts';
import { poolReach, wayId, wayWeights, withWayWeights, type GamesAt, type RoutePool } from '../core/train/pools.ts';
import type { Chapter } from '../core/study/model.ts';
import { onWorker, postToWorker, prefs } from './explorer.ts';
import { lichessToken } from './lichess.ts';

const KEY = 'repworks-way-weights';
/** A pool's weights are measured again after this long: the games move on. */
const MAX_AGE_MS = 60 * 86_400_000;

interface Kept {
  /** The explorer's filter they were measured with. */
  filter: string;
  pools: Record<string, { ways: string[]; reach: (number | null)[]; at: number }>;
}

const filterKey = () => {
  const p = prefs.peek();
  return `${[...p.speeds].sort().join(',')}|${[...p.ratings].sort((a, b) => a - b).join(',')}|${p.local}`;
};

function load(): Kept {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Kept | null;
    if (kept && kept.filter === filterKey() && kept.pools && typeof kept.pools === 'object') return kept;
  } catch {
    // none kept
  }
  return { filter: filterKey(), pools: {} };
}

function save(kept: Kept): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    // kept for this page only
  }
}

const idsOf = (pool: RoutePool) => pool.ways.map(wayId);
const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** The index with the weights kept on this device for its pools (those whose ways are as measured). */
export function withKeptWeights(index: RepertoireIndex): RepertoireIndex {
  if (!index.pools) return index;
  const kept = load();
  return withWayWeights(index, (pool) => {
    const k = kept.pools[pool.card];
    return k && same(k.ways, idsOf(pool)) ? wayWeights(k.reach.map((r) => (r === null ? undefined : r))) : undefined;
  });
}

type Reply = Extract<FromWorker, { type: 'practiceGames' }>;
let nextId = 700_000_000;
const waiting = new Map<number, (r: Reply) => void>();
let listening = false;

function lookup(fen: string): Promise<Awaited<ReturnType<GamesAt>>> {
  if (!listening) {
    listening = true;
    onWorker((r) => {
      if (r.type !== 'practiceGames') return;
      const w = waiting.get(r.id);
      waiting.delete(r.id);
      w?.(r);
    });
  }
  const p = prefs.peek();
  const id = nextId++;
  return new Promise((resolve, reject) => {
    waiting.set(id, (r) => {
      if ('error' in r) return reject(new Error(r.error.message));
      const total = r.games.total;
      resolve({ total, moves: total ? r.games.moves.map((m) => ({ uci: m.uci, san: m.san, share: (m.white + m.draws + m.black) / total })) : [] });
    });
    postToWorker({ type: 'practiceGames', id, fen, speeds: [...p.speeds], ratings: [...p.ratings] } satisfies ToWorker);
  });
}

let running = false;

/**
 * Measures the pools with no weights kept (or older than two months, or whose ways changed), one
 * after another, and calls `changed` when any were kept. Never while offline or with no explorer to
 * ask (no Lichess login and no local index); one run at a time.
 */
export async function measureWayWeights(index: RepertoireIndex, chapters: ReadonlyMap<string, Chapter>, changed: () => void): Promise<void> {
  // Lichess's explorer wants a login; the local index doesn't. With neither, nothing to ask.
  if (running || !index.pools || offlineMode() || !(lichessToken() || prefs.peek().local)) return;
  const now = Date.now();
  const kept = load();
  const todo = [...index.pools.pools.values()].filter((pool) => {
    const k = kept.pools[pool.card];
    return pool.ways.length > 1 && !(k && same(k.ways, idsOf(pool)) && now - k.at < MAX_AGE_MS);
  });
  if (todo.length === 0) return;
  running = true;
  const memo = new Map<string, Promise<Awaited<ReturnType<GamesAt>>>>();
  const games: GamesAt = (fen) => {
    let p = memo.get(fen);
    if (!p) memo.set(fen, (p = lookup(fen)));
    return p;
  };
  let any = false;
  try {
    for (const pool of todo) {
      if (offlineMode()) break;
      const reach = await poolReach(pool, (way) => {
        const c = chapters.get(`${way.sid}/${way.cid}`);
        return c ? startPosition(c) : undefined;
      }, games);
      const fresh = load();
      fresh.pools[pool.card] = { ways: idsOf(pool), reach: reach.map((r) => (r === undefined ? null : r)), at: Date.now() };
      save(fresh);
      any = true;
    }
  } catch {
    // Offline, no login, a refusal: the rest waits for the next time.
  } finally {
    running = false;
  }
  if (any) changed();
}
