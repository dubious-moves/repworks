// Practical eval: deepening a root position's rows in lockstep rounds (PLAN.md §5.21).
//
// Ported from q_extension `src/pe/rounds.js` at c26242f (github.com/skAeglund/q_extension, by the
// same owner), behaviour unchanged, under this repo's GPL-3.0-or-later.
//
// Deeper values drift upwards (search.ts, myNode), so the table only compares rows at one depth.
// Every row finishes a round before any row starts the next: round 1 is each row's direct replies,
// and each later round adds a full move (depth 1, 3, 5 below the row). A round's values are
// published together when the last row finishes it; only round 1 is published row by row, so the
// first values appear fast.
//
// Pure like search.ts: the provider comes from `makeProvider`, so Node tests can drive it.
//
// o = {
//   rootFen, opts,                          opts as for evaluateRow, plus maxPly
//   makeProvider(san, isAborted, counts)    a provider for one row; its requests must be dropped
//                                           once isAborted() is true, and each explorer call must
//                                           bump counts.hits (cache) or counts.misses (a request)
//                                           and call counts.onCount
//   budget: { limit, spent }                the root's explorer budget, if any
//   onResult(san, res), onError(san, e)     res as from evaluateRow, plus `final`, `complete` and
//                                           `stopped`
//   isStale()                               true once the root is no longer wanted
// }
//
// A row is `complete` when a deeper search could not change it (nothing was cut off by depth). The
// table stops when every row is complete, at maxPly, or on the budget:
//   - before a round, if the remaining budget can't roughly pay for it. The estimate is the explorer
//     calls the last round says a deeper one adds (`asks`), scaled by the share of its own new
//     positions the cache didn't have, so a revisit whose positions are cached still goes deeper.
//   - in a round's first moments (PLAN.md §5.318, not q_extension's): the same sum with the round's
//     own cache misses, once there are SAMPLE of them. A revisit whose last round is cached and whose
//     next one isn't is stopped there, not after minutes of requests for a round it can't finish.
//     Half paid for, a round is carried to its end, up to OVERRUN times the budget, since the
//     estimate can't know every switch: a round one request short was thrown away after 84 s.
//   - during a round, if a request is refused. The round is abandoned and every row stays at the
//     last round they all completed; the abandoned round's responses are cached, so coming back
//     finishes it cheaply.
// Either way the last completed round is re-sent as final, with `stopped` saying why.
//
// A row added later (a click) catches up round by round to the table's depth, published as it
// goes, and then joins the round in progress. A row removed (a right-click) stops at once, and the
// round no longer waits for it.

import { BudgetOut } from './limiter.ts';
import { evaluateRow, fenKey, PE_DEFAULTS, type PeError, type RowResult, type SearchOptions, type SearchProvider } from './search.ts';

export interface CacheCounts {
  hits?: number;
  misses?: number;
  /** Called after each bump of either (§5.318): the round judges its cost as the cache answers. */
  onCount?(): void;
}

export interface Budget {
  limit: number;
  spent: number;
  /** While a round runs: requests are refused from here, not from `limit` (§5.318). */
  hard?: number;
}

export interface RootSearchOptions {
  rootFen: string;
  opts?: Partial<SearchOptions>;
  makeProvider(san: string, isAborted: () => boolean, counts: CacheCounts): SearchProvider;
  budget?: Budget;
  onResult(san: string, res: RowResult): void;
  onError(san: string, e: unknown): void;
  isStale?: () => boolean;
}

/** A round's cost so far (§5.318): what the page says while it waits. */
export interface RoundProgress {
  /** The round's depth. */
  depth: number;
  /** Explorer requests it has made or queued, and how many it is expected to make in all. */
  asked: number;
  expected: number;
}

/** Cache misses in a round before it is judged by them. */
const SAMPLE = 6;
/** How far past the budget a round under way may go to be finished. */
const OVERRUN = 1.5;

export interface RootSearch {
  add(sans: readonly string[] | undefined): void;
  /** Returns whether the row was still running. */
  remove(san: string): boolean;
  /** The round in progress, or null before the first and once stopped. */
  progress(): RoundProgress | null;
  /** Resolves once the rounds, and any rows added after they stopped, have settled. */
  done(): Promise<void>;
}

interface Row {
  san: string;
  results: Record<number, RowResult>;
  depth: number;
  chain: Promise<void>;
  complete?: boolean;
  removed?: boolean;
  failed?: unknown;
  roundErr?: PeError;
  shownFinal?: boolean;
}

export function createRootSearch(o: RootSearchOptions): RootSearch {
  const opts: SearchOptions = { ...PE_DEFAULTS, ...(o.opts || {}) };
  const maxDepth = Math.max(1, (opts.maxPly || 2) - 1);
  const isStale = o.isStale || (() => false);
  const order: Row[] = []; // rows in the order they were asked for
  const bySan = new Map<string, Row>();
  let common = 0; // the last round every row completed
  let finished: string | null = null; // once stopped: the reason ('' when every row is complete)
  let abort = { aborted: false };
  let counts: CacheCounts = { hits: 0, misses: 0 };
  let running = 0; // the depth of the round in progress, 0 for none
  let room = Infinity; // the budget left when it began
  const known = new Set<string>(); // positions the explorer was asked for, in any round
  let calls = 0; // this round's explorer calls,
  let settled = 0; // those answered,
  let fresh = 0; // and those for positions no round had asked for
  let doomed = false; // it can't be paid for: given up
  let loop: Promise<void> | null = null;
  const tails: Promise<void>[] = [];

  const NEVER = { aborted: false }; // round 1 is never abandoned: every row gets a value

  function publish(row: Row, d: number, extra: Partial<RowResult>) {
    const res = row.results[d];
    if (!res || isStale() || row.removed) return;
    const out = { ...res, ...extra };
    row.shownFinal = !!out.final;
    o.onResult(row.san, out);
  }

  // What to say about a row published at depth d while the table is running or stopped.
  function status(row: Row, d: number): Partial<RowResult> {
    if (row.complete && d === row.depth) return { final: true, complete: true };
    if (finished !== null && d >= common) return finished ? { final: true, stopped: finished } : { final: true };
    return { final: false };
  }

  /** The share of this round's new positions the cache didn't have; its other calls are asked before them, and cached. */
  function missRate(): number {
    const misses = counts.misses || 0;
    const told = Math.max(misses, (counts.hits || 0) + misses - (calls - fresh));
    return told ? misses / told : 0;
  }

  /** The new positions the round after `D` opens, by what its rows said at `D`. */
  const asksAfter = (D: number) => order.reduce((s, r) => s + (r.failed || (r.complete && r.depth <= D) ? 0 : r.results[D]?.asks || 0), 0);

  /** The requests the round in progress is expected to make in all: those made, and its share of what is still to ask. */
  function expected(): number {
    const misses = counts.misses || 0;
    return misses + Math.ceil(Math.max(0, asksAfter(running - 2) - fresh) * missRate());
  }

  // Judged once the cache has answered for every call so far, so on a wave of calls, not on its
  // first few; and no more once half the budget has been waited for.
  function judge() {
    const misses = counts.misses || 0;
    if (running <= 1 || doomed || misses < SAMPLE || (counts.hits || 0) + misses < calls) return;
    if (misses - (calls - settled) >= room / 2 || expected() <= room) return;
    doomed = true;
    abort.aborted = true;
  }

  function iterate(row: Row, d: number): Promise<void> {
    const ab = d === 1 ? NEVER : abort;
    const inner = o.makeProvider(row.san, () => ab.aborted || !!row.removed, counts);
    const mine = counts;
    const provider: SearchProvider = {
      ...inner,
      explorer(fen, info) {
        if (doomed && d > 1) return Promise.reject(BudgetOut());
        if (mine !== counts) return inner.explorer(fen, info);
        const key = fenKey(fen);
        calls++;
        if (!known.has(key)) {
          known.add(key);
          fresh++;
        }
        const count = () => {
          if (mine === counts) settled++;
        };
        const p = Promise.resolve(inner.explorer(fen, info));
        p.then(count, count);
        return p;
      },
    };
    return evaluateRow(provider, o.rootFen, row.san, d, opts).then((res) => {
      row.results[d] = res;
      row.depth = d;
      // Never complete while likely replies went unvalued (§5.245): "nothing deeper to search" would
      // read as a finished value resting on the replies ChessDB happened to list.
      if (res.state !== 'value' || (res.frontier === 0 && !(res.unvalued! > 0))) row.complete = true;
      // Round 1, and catching up to a depth the table already shows, go out at once. A deeper
      // value waits for its round, so rows are only ever compared like with like.
      if (d === 1 || d <= common) publish(row, d, status(row, d));
    });
  }

  function upTo(row: Row, D: number): Promise<void> {
    row.chain = row.chain.then(function step(): Promise<void> | void {
      if (isStale() || row.removed || row.failed || row.roundErr || row.complete || row.depth >= D) return;
      const d = row.depth ? row.depth + 2 : 1;
      return iterate(row, d).then(step, (e: PeError) => {
        if (row.removed) return; // taken out by the user; not an error
        if (!row.depth) {
          // No value at all: an error for this row only.
          row.failed = e;
          if (!isStale() && !(e && e.cancelled)) o.onError(row.san, e);
          return;
        }
        // Later rounds: the rest of this round is pointless now.
        row.roundErr = e;
        abort.aborted = true;
      });
    });
    return row.chain;
  }

  // Waits for every row, including ones added while it waits.
  let added = 0;
  function settle(D: number): Promise<void> {
    const list = order.slice();
    const seen = added;
    return Promise.all(list.map((r) => upTo(r, D))).then(() => {
      if (added > seen) return settle(D);
    });
  }

  function lastAtOrBelow(row: Row, d: number): number {
    for (let x = Math.min(d, row.depth); x >= 1; x -= 2) if (row.results[x]) return x;
    return 0;
  }

  function stop(reason: string, needs = 0) {
    finished = reason;
    running = 0;
    if (o.budget) delete o.budget.hard;
    for (const r of order) {
      if (r.failed) continue;
      const d = lastAtOrBelow(r, common);
      if (!d || (r.shownFinal && r.complete)) continue;
      if (r.complete && d === r.depth) publish(r, d, { final: true, complete: true });
      else publish(r, d, reason ? { final: true, stopped: reason, ...(needs ? { needs } : {}) } : { final: true });
    }
  }

  function round(D: number): Promise<void> {
    if (isStale()) return Promise.resolve();
    abort = { aborted: false };
    counts = { hits: 0, misses: 0, onCount: judge };
    calls = settled = fresh = 0;
    doomed = false;
    running = D;
    room = o.budget ? o.budget.limit - o.budget.spent : Infinity;
    if (o.budget) o.budget.hard = Math.ceil(o.budget.limit * OVERRUN);
    return settle(D).then(() => {
      if (isStale()) return;
      const errs = order.map((r) => r.roundErr).filter((e): e is PeError => !!e);
      if (doomed) return stop('budget', expected());
      if (errs.length) return stop(errs.some((e) => e.budget) ? 'budget' : 'error');
      common = D;
      const live = order.filter((r) => !r.complete && !r.failed);
      if (!live.length) return stop('');
      if (D + 2 > maxDepth) return stop('maxPly');
      if (o.budget) {
        const est = Math.ceil(asksAfter(D) * missRate());
        if (est > o.budget.limit - o.budget.spent) return stop('budget', est);
      }
      // The round's values, held back until now. Round 1 went out row by row.
      if (D > 1) for (const r of order) if (r.depth === D) publish(r, D, status(r, D));
      return round(D + 2);
    });
  }

  function add(sans: readonly string[] | undefined) {
    for (const san of sans || []) {
      // A row asked for again is left alone, unless it failed: then this is the cell's "Click to
      // retry", and it starts afresh.
      const old = bySan.get(san);
      if (old && !old.failed) continue;
      if (old) remove(san);
      const row: Row = { san, results: {}, depth: 0, chain: Promise.resolve() };
      bySan.set(san, row);
      order.push(row);
      added++;
      if (finished === '' && loop) {
        // Stopped only because every row was complete: a newcomer can still go deeper, so the
        // rounds start again from the table's depth, which it catches up to.
        finished = null;
        const from = Math.max(common, 1);
        loop = loop.then(() => round(from));
      } else if (finished !== null) {
        // The table has stopped: bring the newcomer to the table's depth, then finish it.
        tails.push(
          upTo(row, Math.max(common, 1)).then(() => {
            const d = lastAtOrBelow(row, common || 1);
            if (!d || row.shownFinal) return;
            // Short of the table's depth only if a request failed or the budget ran out.
            const short = d < common && !(row.complete && d === row.depth);
            publish(row, d, short ? { final: true, stopped: row.roundErr && !row.roundErr.budget ? 'error' : 'budget' } : status(row, d));
          }),
        );
      }
    }
    // Not before there is a row: rounds over no rows would "finish" at once, and every row added
    // after that would stop at depth 1. A new position's first request is empty when its table has
    // no evals or games yet (a rare line), and the rows follow with the next render.
    if (!loop && order.length) loop = round(1);
  }

  /*
   * The user took a row out. Its waiting requests are dropped (isAborted), the round no longer
   * waits for it, and it is left out of the budget estimate. Adding it again starts it afresh.
   * Returns whether it was still running.
   */
  function remove(san: string): boolean {
    const row = bySan.get(san);
    if (!row) return false;
    bySan.delete(san);
    order.splice(order.indexOf(row), 1);
    row.removed = true;
    return !row.shownFinal && !row.failed;
  }

  return {
    add,
    remove,
    progress: () => (running && finished === null ? { depth: running, asked: counts.misses || 0, expected: expected() } : null),
    // As the original: no extra step after the tails, so the preview's gate sees the same order.
    done: () => (loop || Promise.resolve()).then(() => Promise.all(tails)) as unknown as Promise<void>,
  };
}

export interface PreviewedSearchOptions extends RootSearchOptions {
  preview?: {
    makeProvider: RootSearchOptions['makeProvider'];
    onResult: RootSearchOptions['onResult'];
    onError: RootSearchOptions['onError'];
  } | null;
  previewAfter?: boolean;
}

/*
 * The Lichess search with a Maia preview beside it: a second search of the same rows with Maia's
 * predictions in place of games (opts.maiaOnly). It asks ChessDB and Maia only, so it deepens in
 * seconds where the explorer's rate limit takes minutes. The table shows one of the two, and the
 * user switches between them (the Prac header), so both run to their own end: neither stops
 * because the other got somewhere.
 *
 * The two share rows: a row added goes to both, a row removed (right-click) leaves both, and adding
 * it back starts both afresh.
 *
 * o = as for createRootSearch, plus
 *   preview: { makeProvider, onResult, onError } or null for no preview
 *   previewAfter: start the preview's rows only once the Lichess search has settled. For a local
 *     explorer: the preview was there because Lichess's rate limit is slow, and with the explorer
 *     free both searches wait on the same ChessDB lane. A preview lookup that has started holds a
 *     lane slot for its ~340 ms, so running both at once slows the real search down.
 */
export function createPreviewedSearch(o: PreviewedSearchOptions): RootSearch {
  const real = createRootSearch(o);
  const preview = !o.preview
    ? null
    : createRootSearch({
        rootFen: o.rootFen,
        // No prepared split: it is measured by game results, and the preview has none.
        opts: { ...o.opts, maiaOnly: true, prep: false },
        makeProvider: o.preview.makeProvider,
        ...(o.isStale ? { isStale: o.isStale } : {}),
        onResult: o.preview.onResult,
        onError: o.preview.onError,
      });

  const later = !!(preview && o.previewAfter);
  let held: string[] = []; // rows for the preview, waiting for the Lichess search
  let adds = 0;
  let gate: Promise<void> | null = null;

  // real.done() covers the rows it has at the time, so wait again if more came meanwhile.
  function settled(): Promise<void> {
    const seen = adds;
    return real.done().then(() => (adds !== seen ? settled() : undefined));
  }

  function hold(sans: readonly string[] | undefined) {
    for (const san of sans || []) if (held.indexOf(san) < 0) held.push(san);
    if (gate) return;
    gate = settled().then(() => {
      gate = null;
      const sans = held;
      held = [];
      if (sans.length) preview!.add(sans);
    });
  }

  return {
    add(sans) {
      adds++;
      real.add(sans);
      if (!preview) return;
      if (later) hold(sans);
      else preview.add(sans);
    },
    progress: () => real.progress(),
    remove(san) {
      const i = held.indexOf(san);
      if (i >= 0) held.splice(i, 1);
      if (preview) preview.remove(san);
      return real.remove(san);
    },
    done() {
      return Promise.all([real.done(), gate])
        .then(() => (preview ? preview.done() : undefined))
        .then(() => {});
    },
  };
}
