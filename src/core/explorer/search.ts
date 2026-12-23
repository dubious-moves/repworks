// Practical eval: the search and the metric (PLAN.md §5.21).
//
// Ported from q_extension `src/pe/search.js` at c26242f (github.com/skAeglund/q_extension, by the
// same owner), behaviour unchanged, under this repo's GPL-3.0-or-later. Its comments are kept;
// "the panel" and "the page" there are Qchess's explorer panel, here the site's (§5.23).
//
// Pure: no fetch, no timers. Everything the search needs from the outside world comes through the
// provider passed in, so Node tests can drive it with fake data.
//
//   provider.explorer(fen, info) -> { total, moves: [{ uci, san, games, white, draws, black }] }
//   provider.chessdb(fen, info)  -> { status: 'ok' | 'unknown' | 'checkmate' | 'stalemate' | ...,
//                                     moves: [{ uci, san, score }] }   score: cp, side to move
//   provider.child(fen, san)     -> the FEN after playing `san`
//   provider.analyse(fen, san?)  optional, fire and forget: ask ChessDB to analyse a position it
//                                doesn't know, or a move it has no eval for
//   provider.maia(fen, info)     optional: Maia's policy, [{ san, prob }], or null when
//                                unavailable. Used only with opts.maia.
//
// info = { reach, plies }: the node's probability of being reached, and the iteration's depth. The
// search doesn't need either answered differently; the worker uses them to order and budget
// requests. A provider may reject with `e.budget` to end deepening.
//
// All values are win% (0-100) for the side to move at the root - "me". Evals are converted to win%
// before anything is averaged, because centipawns are not linear in practical outcome.
//
// Every node returns an object rather than a bare number, so a second metric rides along the same
// tree walk: the prepared score (`prep`, below), built from the explorer's white/draws/black counts
// the search already has in hand.
//
// Prepared score. The explorer's own results include every later mistake by the side that played a
// move. The prepared split recomputes them as if I play the Practical choice at each of my turns,
// while opponents keep their real replies. Same tree, same weights, same move choices; only the
// leaves differ: game results, shrunk towards the Practical value by `prepPriorGames` pseudo-games
// (see leafSplit). It is kept as { w, d, b } fractions in White/Black terms, as the panel's bars
// draw it. `prior` is the share of it that rests on the Practical value rather than on games. It
// never picks, prunes or orders anything, and never calls the provider: with opts.prep off the
// requests are exactly the same.

export interface ExplorerMove {
  uci: string;
  san: string;
  games: number;
  white: number;
  draws: number;
  black: number;
}

export interface ExplorerAnswer {
  total: number;
  white?: number;
  draws?: number;
  black?: number;
  moves: ExplorerMove[];
}

export interface ChessdbMove {
  uci: string;
  san: string;
  /** Centipawns from the side to move; a mate is ±(30000 − plies). */
  score: number;
  /**
   * Moves ChessDB has scored in the position after this one: its note's first number (`! (05-01)`,
   * the second being how many of those are good replies). 0 when it hasn't looked at the replies,
   * so the score is one engine estimate, never backed up from them. Absent for a tablebase note,
   * or an answer cached before it was read (§5.139).
   */
  replies?: number;
}

export interface ChessdbAnswer {
  status: string;
  moves?: ChessdbMove[];
  /** When it was fetched (the providers' cache). */
  t?: number;
  /** It agreed with the ask before it, at least TTL.settle earlier: ChessDB has stopped revising it. */
  settled?: boolean;
}

/** ChessDB's best line from a position (`querypv`, §5.139). */
export interface ChessdbLine {
  /** Its length in plies: how deep the best move's score is backed up from; 0 with no line. */
  depth: number;
  /** Its first move, in ChessDB's UCI (castling e1g1). */
  uci?: string;
  /** When it was fetched (the providers' cache). */
  t?: number;
}

export interface MaiaMove {
  san: string;
  prob: number;
}

export interface SearchInfo {
  reach: number;
  plies: number;
  /** The moves (SAN) from the root position to this node's position, the row's own first: what a Maia that reads the line needs (§5.190). */
  moves?: string[];
}

type Maybe<T> = T | null | undefined;

export interface SearchProvider {
  explorer(fen: string, info: SearchInfo): Maybe<ExplorerAnswer> | Promise<Maybe<ExplorerAnswer>>;
  chessdb(fen: string, info: SearchInfo): Maybe<ChessdbAnswer> | Promise<Maybe<ChessdbAnswer>>;
  child(fen: string, san: string): string;
  analyse?: (fen: string, san?: string) => unknown;
  maia?: (fen: string, info: SearchInfo) => Maybe<MaiaMove[]> | Promise<Maybe<MaiaMove[]>>;
}

/** An error a provider or the limiter may throw; the flags say what kind. */
export type PeError = Error & { budget?: boolean; cancelled?: boolean; status?: number; retry?: boolean; source?: string; rateLimited?: boolean };

export const PE_DEFAULTS = {
  replyThreshold: 0.03, // replies with at least this share are recursed into
  minGames: 50, // without Maia, an opponent node with fewer games is a leaf
  skipExplorerBelow: 10, // without Maia, below a move with fewer games: no explorer call
  explorerFree: false, // the explorer costs nothing (a local index): ask it everywhere,
  // so neither games bound below skips it
  maia: false, // Maia fills in thin positions (the provider must have .maia)
  maiaElo: 2150,
  maiaUntil: 100, // Maia weighs in below this many games...
  maiaOnlyBelow: 10, // ...and alone below this many
  maiaWeight: 20, // Maia's weight in pseudo-games, just above maiaOnlyBelow
  maiaOnly: false, // Maia's predictions alone, no explorer at all: the preview
  // background.js runs while the Lichess search deepens
  alpha: 4, // smoothing: w = games + alpha / k over the k used replies
  reachFloor: 0.02, // nodes below this reach are not expanded
  maxPly: 6, // deepening cap, from the root: the row move is ply 1
  ownMargin: 5, // my candidates: within this many win% points of the best
  ownMaxCandidates: 3,
  compareReachMin: 0.1, // my alternatives are compared only on lines reached this often
  preferBestWithin: 1, // keep the ChessDB best unless another beats it by more
  pickLast: false, // my last move in a line (no shallower depth to compare at) also a practical
  // pick: its candidates compared at full depth, on the human replies below each (a measurement)
  prep: true, // compute the prepared split alongside the Practical value
  prepPriorGames: 50, // k: games' worth of trust in the Practical value at a leaf
  riskAversion: 0.05, // lambda of riskMean at opponent nodes; 0: the plain mean
};

export type SearchOptions = typeof PE_DEFAULTS;

// ChessDB encodes mate as +-(30000 - plies). Anything this large is a mate score.
const MATE_THRESHOLD = 29000;

// The Lichess curve - the same constant Qchess's own calculateWinningPercentage uses.
export function winFromCp(cp: number): number {
  if (cp >= MATE_THRESHOLD) return 100;
  if (cp <= -MATE_THRESHOLD) return 0;
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

export type Side = 'w' | 'b';

export function sideToMove(fen: string): Side {
  return String(fen || '').split(' ')[1] === 'b' ? 'b' : 'w';
}

// First four FEN fields: placement, side, castling, en passant. The move counters never split a
// cache entry.
export function fenKey(fen: string): string {
  return String(fen || '')
    .trim()
    .split(/\s+/)
    .slice(0, 4)
    .join(' ');
}

// A ChessDB score is from the side to move at `fen`. Flip it whenever that is not the root player.
// This is the easiest bug to make here, so it has its own tests.
export function scoreToRootWin(score: number, fen: string, rootSide: Side): number {
  const cp = sideToMove(fen) === rootSide ? score : -score;
  return winFromCp(cp);
}

// Castling is the one move the two APIs spell differently in UCI: the explorer uses king-takes-rook
// (e1h1), ChessDB the king's destination (e1g1). SAN agrees, so key on SAN with check/mate marks
// dropped.
export function moveKey(san: string): string {
  return String(san || '').replace(/[+#?!]+$/, '');
}

// Engine value of a position from ChessDB alone: the side to move plays its best move.
function engineWinOf(cdb: Maybe<ChessdbAnswer>, fen: string, rootSide: Side): number | null {
  if (!cdb) return null;
  if (cdb.status === 'checkmate') return sideToMove(fen) === rootSide ? 0 : 100;
  if (cdb.status === 'stalemate') return 50;
  if (cdb.status !== 'ok' || !cdb.moves || !cdb.moves.length) return null;
  let best = -Infinity;
  for (const m of cdb.moves) if (m.score > best) best = m.score;
  return scoreToRootWin(best, fen, rootSide);
}

interface EvalEntry {
  san: string;
  uci: string;
  score: number;
  win: number;
}

function evalMap(cdb: Maybe<ChessdbAnswer>, fen: string, rootSide: Side): Map<string, EvalEntry> {
  const m = new Map<string, EvalEntry>();
  if (!cdb || cdb.status !== 'ok' || !cdb.moves) return m;
  for (const x of cdb.moves) m.set(moveKey(x.san), { san: x.san, uci: x.uci, score: x.score, win: scoreToRootWin(x.score, fen, rootSide) });
  return m;
}

/* ------------------------------------------------------------ prepared score */

export interface Counts {
  w: number;
  d: number;
  b: number;
  n: number;
}

export interface Split {
  w: number;
  d: number;
  b: number;
}

function isCount(x: unknown): x is number {
  return typeof x === 'number' && isFinite(x) && x >= 0;
}

// A move's results as counts { w, d, b, n }, or null when they can't be trusted: a response whose
// white + draws + black doesn't add up to its games has no usable counts.
export function moveCounts(m: Maybe<Partial<ExplorerMove>>): Counts | null {
  if (!m || !isCount(m.white) || !isCount(m.draws) || !isCount(m.black)) return null;
  const n = m.white + m.draws + m.black;
  if (n !== m.games) return null;
  return { w: m.white, d: m.draws, b: m.black, n };
}

// A position's own results: its white/draws/black when present and consistent, else the sum over
// its moves. Never a refetch.
export function positionCounts(ex: Maybe<ExplorerAnswer>): Counts | null {
  if (!ex) return null;
  if (isCount(ex.white) && isCount(ex.draws) && isCount(ex.black) && ex.white + ex.draws + ex.black === ex.total) {
    return { w: ex.white, d: ex.draws, b: ex.black, n: ex.total };
  }
  const s = { w: 0, d: 0, b: 0, n: 0 };
  let any = false;
  for (const m of ex.moves || []) {
    const c = moveCounts(m);
    if (!c) continue;
    any = true;
    s.w += c.w;
    s.d += c.d;
    s.b += c.b;
    s.n += c.n;
  }
  return any ? s : null;
}

// Counts as fractions, or null when there are no games.
export function splitOf(c: Maybe<Counts>): Split | null {
  if (!c || !(c.n > 0)) return null;
  return { w: c.w / c.n, d: c.d / c.n, b: c.b / c.n };
}

// The draw rate a leaf with no games of its own borrows: this node's when it has games, else what
// it inherited.
function drawRateOf(c: Maybe<Counts>, inherited: number): number {
  return c && c.n > 0 ? c.d / c.n : inherited;
}

/*
 * A leaf's prepared split: its game results, shrunk towards a prior Q built from its Practical
 * value v (root win%). v is an expected score, so Q keeps the draw rate `dr` and puts the rest
 * where the expected score says: Q_w + Q_d / 2 = P_w. The clamp keeps both decisive shares in
 * [0, 1] near 0 and 100.
 *
 *   S = (N·E + k·Q) / (N + k),  prior = k / (N + k)   (1 with no games: S = Q)
 */
export function leafSplit(counts: Maybe<Counts>, v: number, rootSide: Side, dr: number, k: number): { prep: Split; prior: number; leafGames: number } {
  let pw = rootSide === 'b' ? 1 - v / 100 : v / 100;
  pw = Math.min(1, Math.max(0, pw));
  const d = Math.min(dr || 0, 2 * pw, 2 * (1 - pw));
  const qw = pw - d / 2;
  const q = { w: qw, d, b: 1 - qw - d };
  const n = counts && counts.n > 0 ? counts.n : 0;
  if (!n || !counts) return { prep: q, prior: 1, leafGames: 0 };
  const t = n + k;
  return {
    prep: { w: (counts.w + k * q.w) / t, d: (counts.d + k * q.d) / t, b: (counts.b + k * q.b) / t },
    prior: k / t,
    leafGames: n,
  };
}

export type RawSplit = Split & { n: number };

// Counts as the split plus its games, for result messages.
function rawOf(c: Maybe<Counts>): RawSplit | null {
  const s = splitOf(c);
  return s && c ? { w: s.w, d: s.d, b: s.b, n: c.n } : null;
}

// The root side's expected score from a split, as a fraction.
export function expectedScore(split: Maybe<Split>, rootSide: Side): number | null {
  if (!split) return null;
  return (rootSide === 'b' ? split.b : split.w) + split.d / 2;
}

/*
 * An opponent node's value: a risk-averse mean of its replies (the certainty equivalent under
 * exponential utility), with lambda per win% point:
 *
 *   -(1/lambda) ln( sum w_i exp(-lambda v_i) / sum w_i )
 *
 * lambda 0 is the plain weighted mean. Above it, replies good for me count for less than their
 * share and replies good for the opponent for more, so a position whose common reply is sound and
 * whose tail is blunders is worth less than its mean. Asked for on 2026-09-30: 82% of games at 48
 * and the rest at 82+ has a mean of 54, but the user would rather have a position whose common
 * replies all give 50-55. At lambda 0.05 that row is worth 51.2 and a 50/55 split 52.3. The mean
 * counts the blunders at the rate the whole rating filter makes them; they are the part that fades
 * against stronger or forewarned opponents. Shifted by the smallest value, so exp never
 * underflows.
 */
export function riskMean(items: readonly { w: number; v: number }[], lambda: number): number | null {
  let sw = 0;
  let swv = 0;
  let lo = Infinity;
  for (const x of items) {
    sw += x.w;
    swv += x.w * x.v;
    if (x.v < lo) lo = x.v;
  }
  if (!(sw > 0)) return null;
  if (!(lambda > 0)) return swv / sw;
  let se = 0;
  for (const x of items) se += x.w * Math.exp(-lambda * (x.v - lo));
  return lo - Math.log(se / sw) / lambda;
}

/** What a node of the search returns: a value, and what the result messages need of it. */
interface SearchNode {
  v: number;
  vm?: number;
  kind: 'leaf' | 'mean' | 'max';
  reason?: 'few-games' | 'no-eval';
  games?: number;
  engine?: number;
  own?: Counts | null;
  move?: string;
  /** How `move` was chosen (a my-node's), see `OwnPick`. */
  pick?: OwnPick;
  maia?: number;
  /** The share of this node's value, down its chosen line, that likely replies with no value were left out of (§5.245). */
  unv?: number;
  replies?: ReplyNode[];
  tailShare?: number;
  unexplained?: number;
  prep?: Split;
  prior?: number;
  leafGames?: number;
}

interface ReplyNode {
  san: string;
  share: number;
  games: number;
  g: number;
  mw: number;
  v: number;
  vm?: number;
  expanded: boolean;
  maiaOnly: boolean;
  cnt: Counts | null;
  move?: string | null;
  pick?: OwnPick;
  sub?: number;
  /** Its subtree's `unv`, when expanded. */
  subUnv?: number;
  prep?: Split;
  prior?: number;
  leafGames?: number;
}

/*
 * How my move after a reply was chosen:
 * - `switched`: compared on practical values, and a move other than ChessDB's best won by more than
 *   `preferBestWithin`;
 * - `kept`: compared, and ChessDB's best stood;
 * - `only`: no other move within `ownMargin` of ChessDB's best, so nothing to compare;
 * - `rare`: ChessDB's best, not compared: the line is reached less than `compareReachMin` of the time;
 * - `last`: ChessDB's best, not compared: the line's last move of mine (no shallower depth to compare
 *   at, and `pickLast` off), or no depth left at all.
 */
export type OwnPick = 'switched' | 'kept' | 'only' | 'rare' | 'last';

export interface Switch {
  path: string[];
  from: string;
  to: string;
  gain: number;
  reach: number;
}

interface SearchStats {
  positions: number;
  frontier: number;
  asks: number;
  switches: Switch[];
  analysing: number;
  maiaMissing: boolean;
  failed: unknown;
}

interface Up {
  counts?: Counts | null;
  dr?: number;
}

/*
 * value(pos, depthLeft, reach, leafWin) - expectimax over human replies.
 *
 * Opponent nodes: risk-averse mean of their replies' values (riskMean). My nodes: max over a few
 * candidates near the ChessDB best. Leaves: `leafWin`, the parent's ChessDB score for the move that
 * got here - already fetched, so a leaf never costs a request of its own.
 *
 * Provider calls carry { reach, plies } so the caller can order requests by the mass they explain,
 * and tell the first iteration from later ones.
 *
 * Every value `v` carries `vm` beside it: the same tree, the same choices of my moves, but plain
 * means at the opponent nodes. The tooltip shows it, so the effect of riskAversion can be seen.
 * Leaves have no `vm`; it is their `v`.
 *
 * One makeSearch is one iteration. Its stats:
 *   positions  opponent nodes visited (after the per-iteration memo)
 *   frontier   nodes a deeper iteration would open up; 0 means deepening is pointless
 *   asks       the explorer calls a deeper iteration would add, as far as this one can tell (§5.318): one for
 *              each reply of the frontier and one for each of my moves it would compare, none where the
 *              explorer is skipped. A switch to another of my moves adds more, which nothing knows yet
 *   switches   my-nodes where the practical pick differs from the ChessDB best
 *   analysing  positions and moves the search wanted an eval for and ChessDB had none; each is
 *              handed to provider.analyse, so a later search can use it
 */
function makeSearch(provider: SearchProvider, opts: SearchOptions, rootSide: Side, stats: SearchStats, plies: number, lead?: string) {
  // Per iteration, keyed by position and remaining depth: a transposition inside the row's tree is
  // searched once. Reach is not in the key; the first path to arrive decides the pruning.
  const memo = new Map<string, Promise<SearchNode>>();

  // Whether an opponent node reached by a move with this many games asks the explorer (opponentNodeRaw).
  const asksExplorer = (hint: number | undefined): boolean =>
    !opts.maiaOnly && (!!opts.explorerFree || hint == null || hint >= (!!opts.maia && typeof provider.maia === 'function' ? opts.maiaOnlyBelow : opts.skipExplorerBelow));

  // After the first failure the rest of the iteration is abandoned, rather than running on in the
  // background and spending requests on a result nobody will see.
  function guard(): Promise<never> | null {
    return stats.failed ? Promise.reject(stats.failed) : null;
  }
  function fail(e: unknown): never {
    if (!stats.failed) stats.failed = e;
    throw e;
  }

  // Only what the search would have used: a node it expands, or a reply it recurses into.
  const asked = new Set<string>();
  function analyse(pos: string, san?: string) {
    const k = fenKey(pos) + '|' + (san || '');
    if (asked.has(k)) return;
    asked.add(k);
    stats.analysing++;
    if (!provider.analyse) return;
    try {
      Promise.resolve(provider.analyse(pos, san)).catch(() => {});
    } catch {
      /* a hint, never a reason to fail the search */
    }
  }

  const K_PRIOR = opts.prepPriorGames;

  // Sets a leaf's prepared split from `counts`, valued at the leaf's own Practical value.
  // Arithmetic only: the counts are ones the search already fetched.
  function prepLeaf<T extends { v: number; prep?: Split; prior?: number; leafGames?: number }>(node: T, counts: Maybe<Counts>, dr: number): T {
    if (!opts.prep || node.v == null) return node;
    const s = leafSplit(counts, node.v, rootSide, dr, K_PRIOR);
    node.prep = s.prep;
    node.prior = s.prior;
    node.leafGames = s.leafGames;
    return node;
  }

  // hint: an upper bound on this position's games (the games of the opponent move that led here),
  // or undefined when unknown.
  // up: for the prepared score only - { counts, dr }: the results of that opponent move, and the
  // nearest ancestor's draw rate. Like reach, the memo ignores it: the first path to arrive
  // decides.
  function opponentNode(pos: string, depthLeft: number, reach: number, leafWin: number | null, path: string[], hint?: number, up?: Up): Promise<SearchNode> {
    const key = fenKey(pos) + '|' + depthLeft;
    const hit = memo.get(key);
    if (hit) return hit;
    const p = guard() || opponentNodeRaw(pos, depthLeft, reach, leafWin, path, hint, up || {});
    memo.set(key, p);
    return p;
  }

  /*
   * The opponent's reply distribution. Lichess games where there are enough of them; below
   * `maiaUntil` games, Maia's move probabilities fill in, as `K` pseudo-games spread by Maia's
   * policy, with K falling linearly from `maiaWeight` to 0 at `maiaUntil`. Below `maiaOnlyBelow`
   * games Maia alone decides - and when the move that led here already had fewer games than that,
   * the explorer isn't even asked, since this position can have no more games than that move.
   *
   * With `maiaOnly` the explorer is never asked and Maia alone weighs every reply: the same search,
   * with Maia standing in for the games everywhere. It costs ChessDB and Maia only, so it deepens
   * in seconds where Lichess's rate limit takes minutes.
   *
   * Without Maia (off, model not downloaded, or no answer) a node under `minGames` is a leaf, as
   * before. Below a move with under `skipExplorerBelow` games it is one without asking the
   * explorer either: valued by ChessDB, whatever the explorer would say.
   *
   * Both shortcuts take the move's games as a bound on the position's, and it is a loose one: a
   * position also collects games through other move orders. Replaying 135 of repgen's searches
   * (2026-09-27), skipping under 50 found more games in 16% of the positions skipped, up to 6,835
   * behind a 43-game move, and moved row values by up to 5.8 points. Under 10 the values moved by
   * at most 1.6 and saved 14% of requests, so keep the cut-offs low. With `explorerFree` (a local
   * explorer, which answers in a millisecond and has no rate limit) they save nothing, so the
   * explorer is always asked and a transposition's games count. ChessDB is asked either way.
   *
   * `maia` on the result is the share of the value that rests on Maia: each reply's Maia part of
   * its weight, plus its games part times its own subtree's Maia share.
   */
  function opponentNodeRaw(pos: string, depthLeft: number, reach: number, leafWin: number | null, path: string[], hint: number | undefined, up: Up): Promise<SearchNode> {
    stats.positions++;
    const info: SearchInfo = { reach, plies, ...(lead ? { moves: [lead, ...path] } : {}) };
    const useMaia = !!opts.maia && typeof provider.maia === 'function';
    const skipEx = !asksExplorer(hint);
    return Promise.all([skipEx ? null : provider.explorer(pos, info), provider.chessdb(pos, info)])
      .catch(fail)
      .then((r) => {
        const ex = r[0];
        const cdb = r[1];
        const total = ex ? ex.total : hint || 0;
        const wantMaia = useMaia && (!ex || total < opts.maiaUntil);
        const mp = wantMaia
          ? Promise.resolve()
              .then(() => provider.maia!(pos, info))
              .catch(() => null)
          : null;
        return Promise.resolve(mp).then((answer) => {
          const maia = answer && answer.length ? answer : null;
          if (wantMaia && !maia) stats.maiaMissing = true;
          return replyNode(pos, depthLeft, reach, leafWin, path, ex, cdb, total, maia, up);
        });
      });
  }

  function replyNode(
    pos: string,
    depthLeft: number,
    reach: number,
    leafWin: number | null,
    path: string[],
    ex: Maybe<ExplorerAnswer>,
    cdb: Maybe<ChessdbAnswer>,
    total: number,
    maia: MaiaMove[] | null,
    up: Up,
  ): SearchNode | Promise<SearchNode> {
    let engine = engineWinOf(cdb, pos, rootSide);
    if (engine == null) engine = leafWin;
    // Prepared score: this node's own results are the games through my move, already in hand.
    // With the explorer skipped (a Maia-only node), the move that led here stands in for them -
    // one ply early, but never a lookup of its own.
    const own = opts.prep ? positionCounts(ex) : null;
    const dr = drawRateOf(own, up.dr || 0);
    const leafCounts = ex ? own : up.counts;
    function leaf(reason: 'few-games' | 'no-eval'): SearchNode {
      return prepLeaf<SearchNode>({ v: engine as number, kind: 'leaf', reason, games: total, engine: engine as number, own }, leafCounts, drawRateOf(leafCounts, up.dr || 0));
    }
    if (!maia && (!ex || total < opts.minGames)) return leaf('few-games');
    const evals = evalMap(cdb, pos, rootSide);
    if (!evals.size) {
      if (cdb && cdb.status === 'unknown') analyse(pos);
      return leaf('no-eval');
    }

    // Games count unless Maia alone decides; K is Maia's weight in pseudo-games.
    const gamesOn = !!ex && !(maia && total < opts.maiaOnlyBelow);
    const K = !maia ? 0 : !gamesOn ? 1 : opts.maiaWeight * Math.max(0, 1 - total / opts.maiaUntil);
    const cands = new Map<string, { san: string; games: number; prob: number; cnt: Counts | null }>();
    function cand(san: string) {
      const key = moveKey(san);
      let c = cands.get(key);
      if (!c) cands.set(key, (c = { san, games: 0, prob: 0, cnt: null }));
      return c;
    }
    if (ex) {
      for (const m of ex.moves) {
        const c = cand(m.san);
        c.games = m.games;
        c.cnt = moveCounts(m);
      }
    }
    let probSum = 0;
    for (const m of maia || []) {
      cand(m.san).prob = m.prob;
      probSum += m.prob;
    }
    const denom = (gamesOn ? total : 0) + K * probSum;
    if (!(denom > 0)) return leaf('few-games');

    const all: { san: string; games: number; g: number; mw: number; share: number; cnt: Counts | null }[] = [];
    cands.forEach((c) => {
      const g = gamesOn ? c.games : 0;
      const mw = K * c.prob;
      if (g + mw <= 0) return;
      // cnt: the reply's real results, even where Maia alone sets its weight (1 to 9 games) - the
      // prepared score's empirical part is always real games.
      all.push({ san: c.san, games: c.games, g, mw, share: (g + mw) / denom, cnt: c.cnt });
    });
    for (const m of all) if (!evals.has(moveKey(m.san)) && m.share >= opts.replyThreshold) analyse(pos, m.san);
    // A likely reply ChessDB's list here lacks (PLAN.md §5.245): its list holds only what it has
    // explored, one move after a 2-ply line, while Maia gives 60% to a move it never names. Valued
    // from the position it leads to, as the expansion below reads it (the same request); one with
    // no value there either is counted as unvalued, and the row is never complete on the rest.
    const missing = evals.size ? all.filter((m) => !evals.has(moveKey(m.san)) && m.share >= opts.replyThreshold && reach * m.share >= opts.reachFloor) : [];
    const filled = missing.length
      ? Promise.all(
          missing.map((m) => {
            let next: string;
            try {
              next = provider.child(pos, m.san);
            } catch {
              return null;
            }
            return Promise.resolve(provider.chessdb(next, { reach: reach * m.share, plies }))
              .catch(fail)
              .then((c) => {
                const win = engineWinOf(c, next, rootSide);
                if (win != null) evals.set(moveKey(m.san), { san: m.san, uci: '', score: NaN, win });
              });
          }),
        )
      : null;
    return filled ? filled.then(valued) : valued();

    function valued(): SearchNode | Promise<SearchNode> {
      // Shares here, not reach: a node is searched again at other depths and for the moves compared, so its share of the
      // row is summed down the chosen line (`unv`, as the Maia share), never across the searches.
      let unvHere = 0;
      for (const m of missing) if (!evals.has(moveKey(m.san))) unvHere += m.share;
      // Replies with no ChessDB eval are left out of both numbers, so the two differ only in how
      // leaves are valued.
      const used = all.filter((m) => evals.has(moveKey(m.san)));
      if (!used.length) return { ...leaf('no-eval'), unv: unvHere };

      const k = used.length;
      let usedShare = 0;
      let tailShare = 0;
      // Heaviest replies first, so their requests are queued first.
      used.sort((a, b) => b.share - a.share);
      return Promise.all(
        used.map((m): ReplyNode | Promise<ReplyNode> => {
          const share = m.share;
          const childLeaf = evals.get(moveKey(m.san))!.win;
          usedShare += share;
          if (share < opts.replyThreshold) tailShare += share;
          const worth = share >= opts.replyThreshold && reach * share >= opts.reachFloor;
          const out: ReplyNode = { san: m.san, share, games: m.games, g: m.g, mw: m.mw, v: childLeaf, expanded: false, maiaOnly: m.g === 0, cnt: m.cnt };
          const rdr = drawRateOf(m.cnt, dr);
          if (!worth || depthLeft <= 1) {
            if (worth) {
              stats.frontier++; // only depth held it back
              if (asksExplorer(m.g)) stats.asks++;
            }
            return prepLeaf(out, m.cnt, rdr);
          }
          const next = provider.child(pos, m.san);
          // The positions below can have no more games than this move.
          return myNode(next, depthLeft - 1, reach * share, childLeaf, path.concat(m.san), m.g, { counts: m.cnt, dr: rdr }).then((n) => {
            out.v = n.v;
            out.vm = n.vm;
            out.expanded = true;
            out.move = n.move || null;
            if (n.pick) out.pick = n.pick;
            out.sub = n.maia || 0;
          out.subUnv = n.unv || 0;
            if (n.prep) {
              out.prep = n.prep;
              out.prior = n.prior;
              out.leafGames = n.leafGames;
            } else {
              // A my-node that ended the walk (no eval, or out of depth) is a leaf: its games are
              // this reply's.
              prepLeaf(out, m.cnt, rdr);
            }
            return out;
          });
        }),
      ).then((replies) => {
        let sw = 0;
        let swvm = 0;
        let swm = 0;
        let pw = 0;
        let pd = 0;
        let pb = 0;
        let pp = 0;
        let lg = 0;
        let prepOk = opts.prep;
        const items: { w: number; v: number }[] = [];
        for (const x of replies) {
          // Uniform smoothing belongs to the games; Maia is already a prior.
          const w = x.g + x.mw + (gamesOn ? opts.alpha / k : 0);
          const f = w > 0 ? x.mw / w : 0;
          sw += w;
          items.push({ w, v: x.v });
          swvm += w * (x.vm != null ? x.vm : x.v);
          // The Maia share and the prepared split stay linear: they say what the value rests on, and
          // what the games did, not how much it is worth to me.
          swm += w * (f + (1 - f) * (x.sub || 0));
          // The prepared split: the same weighted mean. Its prior share has no Maia term, because the
          // Maia part of a weight is already a reply valued at its prior.
          if (!x.prep) {
            prepOk = false;
            continue;
          }
          pw += w * x.prep.w;
          pd += w * x.prep.d;
          pb += w * x.prep.b;
          pp += w * x.prior!;
          lg += x.leafGames!;
        }
        const node: SearchNode = {
          v: riskMean(items, opts.riskAversion)!,
          vm: swvm / sw,
          kind: 'mean',
          games: total,
          engine: engine as number,
          replies,
          maia: swm / sw,
          unv: unvHere + replies.reduce((a, x) => a + x.share * (x.subUnv || 0), 0),
          tailShare,
          unexplained: Math.max(0, 1 - usedShare),
          own,
        };
        if (prepOk) {
          node.prep = { w: pw / sw, d: pd / sw, b: pb / sw };
          node.prior = pp / sw;
          node.leafGames = lg;
        }
        return node;
      });
    }
  }

  /*
   * My move: choose at equal depth, then value the choice at full depth.
   *
   * Deeper values drift upwards - every extra ply adds a human mean (never below the engine's best
   * reply) and another max over my moves - so candidates are only compared at one depth: one full
   * move shallower than this node's, which is exactly what the previous iteration searched the
   * ChessDB best to. That value is already cached, so the comparison costs requests only for the
   * alternatives. The winner is then searched to the full remaining depth; only a switch costs a
   * full-depth search of an alternative.
   *
   * A node reached for the first time (no shallower depth to compare at) keeps the ChessDB best,
   * and the next iteration re-picks on practical values.
   *
   * On a line reached less than `compareReachMin` of the time the ChessDB best stands at every
   * depth. The alternatives cost a request each and barely move the row: in the replay above this
   * saved 20% of requests, moving row values by 0.04 points on average.
   */
  function myNode(pos: string, depthLeft: number, reach: number, leafWin: number, path: string[], hint: number, up: Up): Promise<SearchNode> {
    if (depthLeft <= 0) return Promise.resolve({ v: leafWin, kind: 'leaf' });
    const g = guard();
    if (g) return g;
    return Promise.resolve(provider.chessdb(pos, { reach, plies }))
      .catch(fail)
      .then((cdb): SearchNode | Promise<SearchNode> => {
        const evals = evalMap(cdb, pos, rootSide);
        if (!evals.size) {
          if (cdb && cdb.status === 'unknown') analyse(pos);
          const e = engineWinOf(cdb, pos, rootSide);
          return { v: e == null ? leafWin : e, kind: 'leaf', reason: 'no-eval' };
        }
        const all = Array.from(evals.values()).sort((a, b) => b.win - a.win);
        const best = all[0]!;
        const within = all
          .slice(1)
          .filter((c) => best.win - c.win <= opts.ownMargin)
          .slice(0, Math.max(0, opts.ownMaxCandidates - 1));
        if (depthLeft <= 1) return { v: best.win, kind: 'leaf', move: best.san, pick: within.length ? 'last' : 'only' };
        const rare = reach < opts.compareReachMin;
        const alts = rare ? [] : within;
        const cmpDepth = depthLeft - 3;

        const deep = (c: EvalEntry) => opponentNode(provider.child(pos, c.san), depthLeft - 1, reach, c.win, path.concat(c.san), hint, up);
        // The prepared split follows the Practical choice, from its full-depth search. It is never
        // re-chosen by results: picking by the best empirical score would pick whichever move got
        // lucky in a small sample and then report that same luck.
        const done =
          (c: EvalEntry, pick: OwnPick) =>
          (n: SearchNode): SearchNode => {
            const r: SearchNode = { v: n.v, vm: n.vm != null ? n.vm : n.v, kind: 'max', move: c.san, pick, maia: n.maia || 0, unv: n.unv || 0 };
            if (n.prep) {
              r.prep = n.prep;
              r.prior = n.prior;
              r.leafGames = n.leafGames;
            }
            return r;
          };

        if (alts.length && cmpDepth < 1 && opts.pickLast) {
          const cands = [best, ...alts];
          return Promise.all(cands.map(deep)).then((res) => {
            const base = res[0]!.v;
            let pick = 0;
            for (let i = 1; i < res.length; i++) {
              if (res[i]!.v > res[pick]!.v && res[i]!.v - base > opts.preferBestWithin) pick = i;
            }
            if (pick) stats.switches.push({ path: path.slice(), from: best.san, to: cands[pick]!.san, gain: res[pick]!.v - base, reach });
            return done(cands[pick]!, pick ? 'switched' : 'kept')(res[pick]!);
          });
        }
        if (!alts.length || cmpDepth < 1) {
          if (alts.length) {
            stats.frontier++; // the next iteration compares them
            if (asksExplorer(hint)) stats.asks += alts.length;
          }
          return deep(best).then(done(best, !within.length ? 'only' : rare ? 'rare' : 'last'));
        }

        const cands = [best, ...alts];
        return Promise.all(cands.map((c) => opponentNode(provider.child(pos, c.san), cmpDepth, reach, c.win, path.concat(c.san), hint, up))).then((res) => {
          // Start from the ChessDB best and switch only for a clear practical gain, which damps
          // flips driven by sample noise.
          const base = res[0]!.v;
          let pick = 0;
          for (let i = 1; i < res.length; i++) {
            if (res[i]!.v > res[pick]!.v && res[i]!.v - base > opts.preferBestWithin) pick = i;
          }
          const chosen = cands[pick]!;
          if (pick) stats.switches.push({ path: path.slice(), from: best.san, to: chosen.san, gain: res[pick]!.v - base, reach });
          return deep(chosen).then(done(chosen, pick ? 'switched' : 'kept'));
        });
      });
  }

  return { opponentNode, myNode };
}

/**
 * From this reach of likely replies left with no value (§5.245: Maia's or the games' replies ChessDB lists no eval for,
 * here or at the position they lead to), a row's Practical is not read by the audit's tools: its value rests on the
 * replies ChessDB happened to list. My call: a quarter of the row (10. h3 of answers-2026-12-02, asked offline, left 10% with
 * no value where two positions were not in the cache; 10. Nxd5 there 86%).
 */
export const UNVALUED_MAX = 0.25;

/** Whether a reported candidate's Practical value may be read: a value, and not resting on what ChessDB happened to list. */
export function practicalValued(c: { value?: number; state?: string; unvalued?: number }): boolean {
  return typeof c.value === 'number' && (c.state === undefined || c.state === 'value') && !((c.unvalued ?? 0) >= UNVALUED_MAX);
}

export interface ReplyResult {
  san: string;
  share: number;
  v: number;
  expanded: boolean;
  move: string | null;
  /** How `move` was chosen; absent when there is no move. */
  pick?: OwnPick;
  maiaOnly: boolean;
  raw?: RawSplit | null;
  prep?: Split | null;
}

export interface RowResult {
  /** `excluded`: taken out by the user while it ran (the worker's message, not the search's). */
  state: 'value' | 'few' | 'none' | 'error' | 'excluded';
  reason?: string;
  fen?: string;
  depth?: number;
  value?: number;
  mean?: number;
  engine?: number;
  games?: number;
  positions?: number;
  frontier?: number;
  /** Explorer calls the next depth would add, as far as this one can tell (§5.318). */
  asks?: number;
  analysing?: number;
  maia?: number;
  maiaElo?: number | null;
  maiaMissing?: boolean;
  tailShare?: number;
  unexplained?: number;
  /** The row's share, down its chosen lines, of likely replies the search found no value for (§5.245): never complete while above 0. */
  unvalued?: number;
  replies?: ReplyResult[];
  switches?: Switch[];
  prep?: Split | null;
  prior?: number | null;
  leafGames?: number;
  raw?: RawSplit | null;
  // Set by the rounds (rounds.ts) and the worker.
  final?: boolean;
  complete?: boolean;
  stopped?: string;
  /** Stopped on the budget: the explorer requests the next depth would take, about (§5.318). */
  needs?: number;
}

/*
 * One table row at one depth: the position after my candidate `san`, with the opponent to move,
 * searched `plies` plies below it (1: the row's direct replies, valued by their one-shot ChessDB
 * evals).
 */
export function evaluateRow(provider: SearchProvider, rootFen: string, san: string, plies: number, options?: Partial<SearchOptions>): Promise<RowResult> {
  const opts: SearchOptions = { ...PE_DEFAULTS, ...(options || {}) };
  const rootSide = sideToMove(rootFen);
  const stats: SearchStats = { positions: 0, frontier: 0, asks: 0, switches: [], analysing: 0, maiaMissing: false, failed: null };
  let rowFen: string;
  try {
    rowFen = provider.child(rootFen, san);
  } catch {
    return Promise.resolve({ state: 'error', reason: 'Not a legal move here: ' + san });
  }
  const s = makeSearch(provider, opts, rootSide, stats, plies, san);
  return s.opponentNode(rowFen, plies, 1, null, []).then((n) => {
    const out: RowResult = {
      state: 'none',
      fen: rowFen,
      depth: plies,
      value: n.v,
      // The value with plain means at the opponent nodes (riskAversion 0), same choices.
      mean: n.vm != null ? n.vm : n.v,
      engine: n.engine!,
      games: n.games!,
      positions: stats.positions,
      frontier: stats.frontier,
      asks: stats.asks,
      analysing: stats.analysing,
      maia: n.maia || 0,
      maiaElo: opts.maia ? opts.maiaElo : null,
      maiaMissing: stats.maiaMissing,
      tailShare: n.tailShare || 0,
      unexplained: n.unexplained || 0,
      unvalued: n.unv || 0,
      replies: (n.replies || []).map((r) => {
        const x: ReplyResult = { san: r.san, share: r.share, v: r.v, expanded: r.expanded, move: r.move || null, maiaOnly: !!r.maiaOnly };
        if (r.move && r.pick) x.pick = r.pick;
        if (opts.prep) {
          x.raw = rawOf(r.cnt);
          x.prep = r.prep || null;
        }
        return x;
      }),
      // The heaviest few, for the tooltip.
      switches: stats.switches.sort((a, b) => b.reach - a.reach).slice(0, 3),
    };
    if (opts.prep) {
      // prep/prior: the row's prepared split and how much of it rests on the Practical value.
      // raw: the row position's own results in the search's own data, the like-for-like baseline
      // whatever database the panel shows.
      out.prep = n.prep || null;
      out.prior = n.prep ? n.prior! : null;
      out.leafGames = n.prep ? n.leafGames! : 0;
      out.raw = rawOf(n.own);
    }
    if (n.kind === 'mean') out.state = 'value';
    else if (n.reason === 'few-games') out.state = 'few';
    else out.state = 'none';
    if (out.value == null && out.state === 'value') out.state = 'none';
    return out;
  });
}
