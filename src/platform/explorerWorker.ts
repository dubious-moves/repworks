// The explorer worker (PLAN.md §5.22): a module worker per tab, owning every Lichess explorer and
// ChessDB request of the tab. Its logic is core's (src/core/explorer/service.ts); this wires it to
// fetch, the IndexedDB cache, the clock and the page, and (§5.34) to Maia's worker through a port
// the page hands over (`maiaPort`), as q_extension's background asked the tab for Maia.
import { createExplorerService, type ToWorker } from '../core/explorer/service.ts';
import type { MaiaMove } from '../core/explorer/search.ts';
import { CHESSDB_URL } from '../core/explorer/providers.ts';
import type { FromMaia } from '../core/maia/protocol.ts';
import { createExplorerCache } from './explorerCache.ts';

type FromPage = ToWorker | { type: 'maiaPort'; port: MessagePort | null } | { type: 'offline'; on: boolean };
const scope = self as unknown as { postMessage(m: unknown): void; onmessage: ((e: MessageEvent<FromPage>) => void) | null };

// q_extension's MAIA_TIMEOUT_MS: the first answer may include loading the model.
const MAIA_TIMEOUT_MS = 30_000;
let port: MessagePort | null = null;
let nextId = 1;
const waiting = new Map<number, (moves: MaiaMove[] | null) => void>();

function setPort(p: MessagePort | null): void {
  for (const w of waiting.values()) w(null);
  waiting.clear();
  port?.close();
  port = p;
  if (!p) return;
  p.onmessage = (e: MessageEvent<FromMaia>) => {
    const m = e.data;
    if (m.type !== 'answer' && m.type !== 'error') return;
    const w = waiting.get(m.id);
    if (!w) return;
    waiting.delete(m.id);
    w(m.type === 'answer' ? m.policy.map((x) => ({ san: x.san, prob: x.prob })) : null);
  };
}

function askMaia(fen: string, elo: number, before?: string[]): Promise<MaiaMove[] | null> {
  const p = port;
  if (!p) return Promise.resolve(null);
  const id = nextId++;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      waiting.delete(id);
      resolve(null);
    }, MAIA_TIMEOUT_MS);
    waiting.set(id, (moves) => {
      clearTimeout(timer);
      resolve(moves);
    });
    p.postMessage({ type: 'ask', id, fen, elo, ...(before?.length ? { before } : {}) });
  });
}

// A request that never settles would hold the explorer's single lane for good, and the panel would
// say "Asking…" from then on: an explorer answer (Lichess's or a local one's) not come in 30 s is given up
// (the panel then offers Retry). The game exports are left alone: a long one takes its time.
// ChessDB answers in a third of a second and is asked twice more, so a lookup that hangs is given up
// sooner: at 30 s each, one held a whole Practical round for up to a minute and a half (§5.318).
const TIMEOUT_MS = 30_000;
const CHESSDB_TIMEOUT_MS = 10_000;
const timeoutOf = (url: string) => (url.startsWith(CHESSDB_URL) ? CHESSDB_TIMEOUT_MS : url.startsWith('https://lichess.org/') ? undefined : TIMEOUT_MS);

// Offline mode (PLAN.md §5.203), as the page says: nothing is asked, kept answers still serve.
let offline = false;

const service = createExplorerService({
  http: (url, init) => (offline ? Promise.reject(new TypeError('Offline mode is on')) : fetch(url, timeoutOf(url) ? { ...init, signal: AbortSignal.timeout(timeoutOf(url)!) } : init)),
  cache: createExplorerCache(),
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  post: (m) => scope.postMessage(m),
  maia: askMaia,
});

scope.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'maiaPort') return setPort(m.port);
  if (m.type === 'offline') {
    offline = m.on;
    return;
  }
  service.handle(m);
};

// What a running Practical search waits for, said while it waits (§5.318); nothing when none runs.
setInterval(() => service.handle({ type: 'tick' }), 2000);
