// The requests a script sends to the owner's local explorer (q_extension's `explorerdb serve`,
// PLAN.md §5.232, §5.233): a few at a time, each timed from when it is sent, tried again after a
// pause when it gets no answer, every answer kept for the run, and a message that says which request
// failed, how long it waited and how many were open when the command stops.
//
// Why (§5.233): `moves` stopped twice in its comment-lines stage with "stopped answering (The
// operation was aborted due to timeout)" while the server was fine. The tools sent every request at
// once (an inventory's positions, a chapter's comments, Practical's rounds: hundreds side by side,
// Node's fetch opening a connection for each), the server answered them one after another, and the
// 30 s of each request ran while it waited in that line. Maia and Stockfish do not hold up the event
// loop (Stockfish runs in child processes; a Maia inference left a 5 ms timer on time), so the line
// was the cause. Now at most LOCAL_IN_FLIGHT requests are open; the rest wait here, untimed.
//
// One gate an address, shared by every caller in the process (lookups, Practical's search), so the
// cap holds whoever asks. Not in src/core: the app's local provider keeps its own way (§5.25).
import type { Http, HttpResponse } from '../src/core/explorer/providers.ts';

/** Requests open against the local server at once. */
export const LOCAL_IN_FLIGHT = 4;
/** An answer not come in this long, from the moment the request was sent, is given up. */
export const LOCAL_TIMEOUT_MS = 30_000;
/** The pauses before each new try of a request that got no answer: three more tries, then the command stops. */
export const LOCAL_PAUSES_MS: readonly number[] = [2_000, 5_000, 15_000];
/** Answers kept in memory for the run (the index does not change under a run): about 2 KB each. */
const KEPT_MAX = 60_000;

export interface GateStats {
  /** Requests sent (each try counted). */
  sent: number;
  /** Answers given from memory: the same URL asked again in this run. */
  kept: number;
  /** Tries that got no answer in time, or no connection. */
  failedTries: number;
  /** The most requests open at once, and the most waiting in the gate at once. */
  maxOpen: number;
  maxWaiting: number;
  /** The longest an answer took, from sending, in ms. */
  slowest: number;
}

export interface Gate {
  http: Http;
  stats(): GateStats;
}

export interface GateOptions {
  inFlight?: number;
  timeoutMs?: number;
  pausesMs?: readonly number[];
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  /** A status read as no answer and tried again after the pauses (a remote server's 5xx); absent: every status is an answer. */
  again?: (status: number) => boolean;
}

class GaveUp extends Error {}

/** What a request asked for, in words: the position for a /lichess query, else the path. */
export function requestWords(url: string): string {
  const q = url.indexOf('?');
  const path = url.replace(/^https?:\/\/[^/]+/, '').split('?')[0] ?? '';
  const fen = q >= 0 ? new URLSearchParams(url.slice(q + 1)).get('fen') : null;
  return fen ? `the games at ${fen} (${path})` : path || url;
}

const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/**
 * A gate in front of `base` for the local server's requests. `base` is called with an AbortSignal
 * (Node's fetch honours it); an answer is read whole inside the slot and its time, so a slow body is
 * timed too, and handed on as an HttpResponse whose json() is ready.
 */
export function createGate(base: (url: string, init?: Parameters<Http>[1] & { signal?: AbortSignal }) => Promise<HttpResponse>, o: GateOptions = {}): Gate {
  const inFlight = Math.max(1, o.inFlight ?? LOCAL_IN_FLIGHT);
  const timeoutMs = o.timeoutMs ?? LOCAL_TIMEOUT_MS;
  const pauses = o.pausesMs ?? LOCAL_PAUSES_MS;
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = o.now ?? Date.now;
  const stats: GateStats = { sent: 0, kept: 0, failedTries: 0, maxOpen: 0, maxWaiting: 0, slowest: 0 };
  let open = 0;
  const waiting: (() => void)[] = [];
  const kept = new Map<string, HttpResponse>();
  const going = new Map<string, Promise<HttpResponse>>();

  const slot = async (): Promise<void> => {
    if (open < inFlight) {
      open++;
    } else {
      await new Promise<void>((r) => {
        waiting.push(r);
        stats.maxWaiting = Math.max(stats.maxWaiting, waiting.length);
      });
    }
    stats.maxOpen = Math.max(stats.maxOpen, open);
  };
  const release = () => {
    const next = waiting.shift();
    if (next) next();
    else open--;
  };

  /** One try: sent when a slot is free, given up after timeoutMs from then. */
  async function once(url: string, init?: Parameters<Http>[1]): Promise<HttpResponse> {
    await slot();
    const sent = now();
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    stats.sent++;
    try {
      const answer = (async () => {
        const res = await base(url, { ...init, signal: controller.signal });
        if (o.again?.(res.status)) throw new GaveUp(`HTTP ${res.status}`);
        const body = res.ok ? await res.json() : undefined;
        return { status: res.status, ok: res.ok, json: () => Promise.resolve(body), ...(res.headers ? { headers: res.headers } : {}) } satisfies HttpResponse;
      })();
      const late = new Promise<never>((_, reject) => {
        const give = () => reject(new GaveUp(`no answer in ${secs(now() - sent)}`));
        // A timer that fires late had the event loop held (a long search's bookkeeping, a large file read): an answer may
        // have come in meanwhile and not been read yet. It gets as long again (at most 5 s) before the request is given up.
        timer = setTimeout(() => {
          const behind = now() - sent - timeoutMs;
          if (behind > 100) timer = setTimeout(give, Math.min(5_000, behind + 250));
          else give();
        }, timeoutMs);
      });
      const res = await Promise.race([answer, late]);
      stats.slowest = Math.max(stats.slowest, now() - sent);
      return res;
    } catch (e) {
      controller.abort();
      const counts = { open, waiting: waiting.length };
      throw Object.assign(e instanceof GaveUp ? e : new GaveUp(`no connection (${(e as Error)?.message ?? e})`), counts);
    } finally {
      if (timer) clearTimeout(timer);
      release();
    }
  }

  async function ask(url: string, init?: Parameters<Http>[1]): Promise<HttpResponse> {
    const started = now();
    const reasons: string[] = [];
    for (let attempt = 0; ; attempt++) {
      try {
        return await once(url, init);
      } catch (e) {
        stats.failedTries++;
        reasons.push((e as Error).message);
        if (attempt >= pauses.length) {
          const tries = attempt + 1;
          const at = e as GaveUp & { open?: number; waiting?: number };
          throw new Error(
            `${requestWords(url)}: ${reasons.at(-1)} (try ${tries} of ${tries}, ${secs(now() - started)} since the first${pauses.length ? `, pauses of ${pauses.map((p) => p / 1000).join(', ')} s between` : ''}); ` +
              `${at.open ?? open} request(s) were open against the server and ${at.waiting ?? waiting.length} waiting in the tools when it was given up (at most ${inFlight} open at once; the most waiting at once ${stats.maxWaiting}); ` +
              `the slowest answer this run took ${secs(stats.slowest)}`,
          );
        }
        await sleep(pauses[attempt]!);
      }
    }
  }

  const http: Http = (url, init) => {
    const hit = kept.get(url);
    if (hit) {
      stats.kept++;
      return Promise.resolve(hit);
    }
    const on = going.get(url);
    if (on) {
      stats.kept++;
      return on;
    }
    const p = ask(url, init).then((res) => {
      if (res.ok) {
        if (kept.size >= KEPT_MAX) kept.delete(kept.keys().next().value!);
        kept.set(url, res);
      }
      return res;
    });
    going.set(url, p);
    void p.then(
      () => going.delete(url),
      () => going.delete(url),
    );
    return p;
  };
  return { http, stats: () => ({ ...stats }) };
}

const gates = new Map<string, Gate>();
const nodeFetch = (url: string, init?: { signal?: AbortSignal }) => fetch(url, init) as unknown as Promise<HttpResponse>;

/**
 * The gate's times from the environment, for tests that stop a command in seconds:
 * REPWORKS_LOCAL_TIMEOUT_MS (an answer's time) and REPWORKS_LOCAL_PAUSES_MS (the pauses, comma-separated).
 */
export function gateEnv(env: NodeJS.ProcessEnv = process.env): GateOptions {
  const t = Number(env['REPWORKS_LOCAL_TIMEOUT_MS']);
  const p = (env['REPWORKS_LOCAL_PAUSES_MS'] ?? '').split(',').filter(Boolean).map(Number);
  return { ...(t > 0 ? { timeoutMs: t } : {}), ...(p.length && p.every((x) => x >= 0) ? { pausesMs: p } : {}) };
}

/** The process's gate for a local server's address, made on first use. */
export function localGate(address: string): Gate {
  let g = gates.get(address);
  if (!g) gates.set(address, (g = createGate(nodeFetch, gateEnv())));
  return g;
}

/** Whether a URL is a local server's (the gate's) rather than Lichess's or ChessDB's. */
export const isLocalUrl = (url: string): boolean => /^https?:\/\/(localhost|127\.|\[::1\])/.test(url);

/** Every gate's numbers, for a command's closing line. */
export function gateTotals(): GateStats | undefined {
  if (!gates.size) return undefined;
  const all = [...gates.values()].map((g) => g.stats());
  return all.reduce((a, b) => ({ sent: a.sent + b.sent, kept: a.kept + b.kept, failedTries: a.failedTries + b.failedTries, maxOpen: Math.max(a.maxOpen, b.maxOpen), maxWaiting: Math.max(a.maxWaiting, b.maxWaiting), slowest: Math.max(a.slowest, b.slowest) }));
}

/** The gate's numbers in one line. */
export function gateText(s: GateStats): string {
  return `local explorer: ${s.sent} request(s) sent, ${s.kept} answered again from memory, ${s.failedTries} try(ies) without an answer; at most ${s.maxOpen} open and ${s.maxWaiting} waiting at once; the slowest answer ${secs(s.slowest)}`;
}
