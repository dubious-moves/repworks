// `audit.ts pools` (PLAN.md §5.261): the study's route pools as the app finds them (§5.260), read with
// the app's own index and `findPools` over every repertoire study of the study's side, the lines that
// end at a position drilled elsewhere but do not pool and why, and the copies: positions continued in
// two places (`continuedTwice`'s grouping), each with what every move order would be as a route if its
// continuation were cut at the meeting, and the order proposed as the home. Pure: studies in, a report out.
import type { Position } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import type { Color } from 'chessops/types';
import { positionKeyOf } from '../../src/core/chess/positionKey.ts';
import type { LineMark } from '../../src/core/progress/events.ts';
import type { StudyChapters } from '../../src/core/repertoire/files.ts';
import { combineIndex, indexChapter, type ChapterIndexing, type Line, type RepertoireIndex } from '../../src/core/repertoire/index.ts';
import { header, type Chapter, type MoveNode, type RootNode } from '../../src/core/study/model.ts';
import { startPosition } from '../../src/core/study/tree.ts';
import { markLines } from '../../src/core/train/paused.ts';
import { findPools, occurrenceId, routeCandidates, wayMoves, wayWeights, type Pools, type RouteCandidate, type RoutePool, type Way } from '../../src/core/train/pools.ts';
import { chapterName, continuedTwiceAt, lineOf, nodeAtSans } from './study.ts';

const bareSan = (san: string) => san.replace(/[+#!?]/g, '');

/** The own moves the report counts pools at, beside the max, for the copies' summary. */
export const POOL_AT = [2, 3, 4] as const;

export interface PoolsIn {
  /** The data repo's studies, in the app's order (`studiesFromFiles`). */
  studies: readonly StudyChapters[];
  sid: string;
  /** --chapter: the chapters the report is about (all of the study's when absent). */
  cids?: readonly string[];
  max: number;
  /** The progress log's line marks (paused lines). */
  marks?: ReadonlyMap<string, LineMark>;
  /** Whether a move of the study (its path to and with the move) is the owner's or the quickstarter's. */
  his?: (chapter: Chapter, path: readonly string[]) => boolean;
  /** The games of a move order's last move, from the explorer's cache alone; undefined when it is not there. */
  played?: (chapter: Chapter, path: readonly string[]) => number | undefined;
  /** Counts only: no copies (check). */
  noCopies?: boolean;
  /**
   * The explorer's games at a position, from its cache alone (never asked): the ways' weights by the
   * games (§5.262); undefined where the cache has no answer.
   */
  games?: (fen: string) => { total: number; moves: readonly { uci: string; san: string; share: number }[] } | undefined;
  /** Filled with the positions the ways' weights read (the opponent's moves on every way), for a caller to look up. */
  wayFens?: Set<string>;
}

export interface RouteOut {
  line: string;
  /** Where it leaves the lines it shares moves with: the line to there, from move 1 ("the start" for none). */
  leaves: string;
  own: string;
  moves: number;
  /** In the study (and chapters) asked about. */
  here: boolean;
}

export interface WayOut extends RouteOut {
  /** The drilled way (§5.262: the moves to the meeting of the line that goes on from it) or a short route. */
  kind: 'drilled' | 'route';
  /** Its reach in the explorer's games (the opponent's moves' shares from move 1), when the cache had every answer. */
  reach?: number;
  /** Its share of the pool's walks: by the games, else equal. */
  share: number;
}

export interface PoolOut {
  at: string;
  routes: RouteOut[];
  /** Every way into the meeting, the drilled one first (§5.262): "route n of N" in the app. */
  ways: WayOut[];
  /** How the ways take turns: by the games (from the explorer's cache), or in equal turns and why. */
  turns: string;
}

export interface NotPooled {
  line: string;
  own: string;
  moves: number;
  /** over: more own moves than the max; shared: an own move another line plays, and one of its own; free: every move of its own part is another line's card, so it trains nothing of its own; paused. */
  kind: 'over' | 'shared' | 'free' | 'paused';
  why: string;
}

export interface OrderOut {
  line: string;
  home: boolean;
  /** His or the quickstarter's moves below the meeting on this order (undefined: not read). */
  his?: number;
  games?: number;
  /** As a route with the continuation cut at the meeting (the home kept): its own moves, where it leaves the others. */
  moves?: number;
  own?: string;
  leaves?: string;
  /** Whether it pools at each of POOL_AT and the max. */
  pools: Record<number, boolean>;
  /** The moves below it that cutting it would lose: positions nothing else in the study reaches once it is cut (0: none). */
  lost?: number;
  /** It trains nothing of its own once cut: no own move of its own, or each is another line's card (no pool needed). */
  free?: boolean;
  /** Why it does not pool at the max. */
  why?: string;
}

export interface CopyOut {
  at: string;
  orders: OrderOut[];
  rule: string;
}

export interface PoolsReport {
  study: { sid: string; name: string };
  side: Color;
  studies: { sid: string; name: string; chapters: number }[];
  max: number;
  lines: number;
  routes: number;
  /** Pools whose drilled way is a way (§5.262), in the study (and chapters) asked about. */
  drilled: number;
  pooledCards: number;
  pools: PoolOut[];
  notPooled: NotPooled[];
  overMax: number;
  paused: number;
  copies: CopyOut[];
  /** Positions continued in two places, as check counts them (the copies' positions below a meeting too). */
  continuedTwice: number;
  /** Of the orders the proposed homes would cut, how many pool at each of POOL_AT and the max. */
  poolAt: Record<number, number>;
  /** Of the orders cut, those that would train nothing of their own (at the max). */
  freeOrders: number;
  /** Of the orders cut, those whose cut would lose moves the home lacks. */
  losingOrders: number;
  cutOrders: number;
}

type Tree = RootNode | MoveNode;
const sideOfChapter = (c: Chapter): Color | undefined => {
  const o = header(c, 'Orientation');
  return o === 'white' || o === 'black' ? o : undefined;
};

/** A part of a line as movetext from its place in the chapter: "5. Be2 O-O 6. O-O", "5... O-O 6. Be2". */
export function segmentText(chapter: Chapter, path: readonly string[], from: number): string {
  const start = startPosition(chapter);
  const black0 = start?.turn === 'black' ? 1 : 0;
  const first = start?.fullmoves ?? 1;
  return path
    .slice(from)
    .map((san, k) => {
      const ply = from + k + black0;
      const n = first + Math.floor(ply / 2);
      return ply % 2 ? (k === 0 ? `${n}... ${san}` : san) : `${n}. ${san}`;
    })
    .join(' ');
}

export function poolsReport(input: PoolsIn): PoolsReport {
  const asked = input.studies.find((s) => s.sid === input.sid);
  if (!asked) throw new Error(`no study ${input.sid} in the data repo`);
  if (asked.kind !== 'repertoire') throw new Error(`${asked.name} (${asked.sid}) is a reference study: it makes no cards, so no pools`);
  const side = asked.chapters.map(sideOfChapter).find((s) => s !== undefined);
  if (!side) throw new Error(`${asked.name} (${asked.sid}) has no chapter with a side (Orientation)`);
  // The side's repertoire, as the app indexes it: repertoire studies in the app's order, their chapters of this side.
  const read = input.studies.filter((s) => s.kind === 'repertoire' && !s.archived).map((s) => ({ s, chapters: s.chapters.filter((c) => sideOfChapter(c) === side) })).filter((x) => x.chapters.length);
  const chapterAt = new Map<string, Chapter>();
  const names = new Map<string, string>();
  const parts = new Map<string, ChapterIndexing>();
  for (const { s, chapters } of read) {
    names.set(s.sid, s.name);
    for (const c of chapters) {
      chapterAt.set(`${s.sid}/${c.id}`, c);
      parts.set(`${s.sid}/${c.id}`, indexChapter(s.sid, c));
    }
  }
  const marks = input.marks ?? new Map<string, LineMark>();
  const indexOf = (changed: ReadonlyMap<string, ChapterIndexing> = new Map()): RepertoireIndex => markLines(combineIndex([...parts].map(([k, p]) => changed.get(k) ?? p)), marks).index;
  const inScope = (sid: string, cid: string) => sid === input.sid && (!input.cids || input.cids.includes(cid));
  const where = (sid: string, cid: string): string => {
    const c = chapterAt.get(`${sid}/${cid}`);
    const ch = c ? chapterName(c) : cid;
    return sid === input.sid ? `(${ch})` : `(study ${names.get(sid) ?? sid}, chapter ${ch})`;
  };
  const lineAt = (sid: string, cid: string, path: readonly string[], chapters = chapterAt): string => {
    const c = chapters.get(`${sid}/${cid}`);
    return `${path.length === 0 ? 'the start' : c ? lineOf(c, path) : path.join(' ')} ${where(sid, cid)}`;
  };

  const index = indexOf();
  const candidates = routeCandidates(index, true);
  const pools = findPools(index, input.max);
  const routeOut = (line: Line, from: number, cards: number, chapters = chapterAt): RouteOut => {
    const c = chapters.get(`${line.sid}/${line.cid}`)!;
    return { line: lineAt(line.sid, line.cid, line.path, chapters), leaves: lineAt(line.sid, line.cid, line.path.slice(0, from), chapters), own: segmentText(c, line.path, from), moves: cards, here: inScope(line.sid, line.cid) };
  };

  const lineEnds = new Set(index.lines.map((l) => `${l.sid}\t${l.cid}\t${l.path.join(' ')}`));
  const poolsOut: PoolOut[] = [];
  let routes = 0;
  let drilled = 0;
  const pooledCards = new Set<string>();
  const wayOut = (way: Way): Omit<WayOut, 'share'> => {
    const c = chapterAt.get(`${way.sid}/${way.cid}`)!;
    return { kind: way.kind, line: lineAt(way.sid, way.cid, way.path), leaves: lineAt(way.sid, way.cid, way.path.slice(0, way.from)), own: segmentText(c, way.path, way.from), moves: way.cards.length, here: inScope(way.sid, way.cid) };
  };
  /** The ways' turns (§5.262): by their reach in the games where the cache has every answer, else equal. */
  const turnsOf = (pool: RoutePool): { reach?: (number | undefined)[]; shares: number[]; turns: string } => {
    const equal = pool.ways.map(() => 1 / pool.ways.length);
    if (pool.ways.length < 2) return { shares: equal, turns: 'one way' };
    const reach = pool.ways.map((way) => {
      const c = chapterAt.get(`${way.sid}/${way.cid}`);
      const start = c && startPosition(c);
      if (!start) return undefined;
      let r: number | undefined = 1;
      for (const m of wayMoves(start, way)) {
        input.wayFens?.add(m.fen);
        const g = input.games?.(m.fen);
        if (!g) r = undefined;
        else if (r !== undefined) r *= g.total > 0 ? (g.moves.find((x) => x.uci === m.uci || bareSan(x.san) === bareSan(m.san))?.share ?? 0) : 0;
      }
      return r;
    });
    const weights = input.games ? wayWeights(reach) : undefined;
    if (weights) return { reach, shares: weights, turns: "by the games (the explorer's cache)" };
    const why = !input.games ? 'no --cache' : reach.some((r) => r === undefined) ? "the explorer's cache lacks a position on a way" : 'no way was played in the games';
    return { reach, shares: equal, turns: `in equal turns (${why})` };
  };
  for (const pool of pools.pools.values()) {
    if (!pool.ways.some((w) => inScope(w.sid, w.cid))) continue;
    // The meeting as the drilled line has it: an occurrence that goes on, the study's own first.
    const occs = (index.reached.get(pool.key) ?? []).filter((o) => !lineEnds.has(occurrenceId(o)));
    const home = occs.find((o) => o.sid === input.sid) ?? occs[0];
    const t = turnsOf(pool);
    poolsOut.push({
      at: home ? lineAt(home.sid, home.cid, home.path) : pool.key,
      routes: pool.routes.map((r) => routeOut(r.line, r.from, r.cards.length)),
      ways: pool.ways.map((w, i) => ({ ...wayOut(w), share: t.shares[i]!, ...(t.reach?.[i] !== undefined ? { reach: t.reach[i] } : {}) })),
      turns: t.turns,
    });
    for (const w of pool.ways) {
      if (!inScope(w.sid, w.cid)) continue;
      if (w.kind === 'route') routes++;
      else drilled++;
      for (const card of w.cards) pooledCards.add(card);
    }
  }

  // The moves on lines not paused, by node id: where a move another line plays is trained.
  const actives = new WeakMap<RepertoireIndex, Set<string>>();
  const activeOf = (ix: RepertoireIndex): Set<string> => {
    let set = actives.get(ix);
    if (set) return set;
    set = new Set();
    for (const l of ix.lines) if (!l.paused) for (let i = 1; i <= l.path.length; i++) set.add(`${l.sid}\t${l.cid}\t${l.path.slice(0, i).join(' ')}`);
    actives.set(ix, set);
    return set;
  };
  const whyNot = (c: RouteCandidate, p: Pools, ix: RepertoireIndex, max: number, chapters = chapterAt): { kind: NotPooled['kind']; why: string } => {
    if (c.line.paused) return { kind: 'paused', why: 'paused (the progress log): a paused line is no route' };
    // Nothing of its own: no own move past where it leaves the others, or each is a card another line plays (the drilled line's
    // move at the meeting, a move its neighbours play): it adds no card to drill, so it needs no pool.
    const active = activeOf(ix);
    const own = c.cards.filter((card) => (ix.cards.get(card) ?? []).every((o) => c.moves.has(occurrenceId(o)) || !active.has(occurrenceId(o))));
    if (own.length === 0) return { kind: 'free', why: c.cards.length ? `no move of its own: ${c.cards.length === 1 ? 'its own move is a card another line plays' : `its ${c.cards.length} own moves are cards other lines play`}, trained there` : "no own move past where it leaves the others: it adds nothing to drill" };
    if (c.cards.length > max) return { kind: 'over', why: `${c.cards.length} own moves, more than ${max}` };
    const onRoutes = new Set(c.moves);
    for (const r of p.routeOf.values()) for (let i = r.from; i < r.line.path.length; i++) onRoutes.add(`${r.line.sid}\t${r.line.cid}\t${r.line.path.slice(0, i + 1).join(' ')}`);
    for (const card of c.cards) {
      const other = (ix.cards.get(card) ?? []).find((o) => !onRoutes.has(occurrenceId(o)) && active.has(occurrenceId(o)));
      if (other) return { kind: 'shared', why: `its own move ${other.san} is played too on ${lineAt(other.sid, other.cid, other.path, chapters)}, which is no route: that move keeps its own schedule` };
    }
    return { kind: 'shared', why: 'an own move shared with a route that does not pool' };
  };
  const notPooled: NotPooled[] = [];
  for (const c of candidates) {
    if (!inScope(c.line.sid, c.line.cid) || pools.routeOf.has(c.line)) continue;
    const r = routeOut(c.line, c.from, c.cards.length);
    notPooled.push({ line: r.line, own: r.own, moves: c.cards.length, ...whyNot(c, pools, index, input.max) });
  }
  const lines = index.lines.filter((l) => inScope(l.sid, l.cid)).length;

  const report: PoolsReport = {
    study: { sid: asked.sid, name: asked.name },
    side,
    studies: read.map(({ s, chapters }) => ({ sid: s.sid, name: s.name, chapters: chapters.length })),
    max: input.max,
    lines,
    routes,
    drilled,
    pooledCards: pooledCards.size,
    pools: poolsOut,
    notPooled,
    overMax: notPooled.filter((n) => n.kind === 'over').length,
    paused: index.lines.filter((l) => l.paused && inScope(l.sid, l.cid)).length,
    copies: [],
    continuedTwice: 0,
    poolAt: {},
    freeOrders: 0,
    losingOrders: 0,
    cutOrders: 0,
  };
  if (input.noCopies) return report;

  // The copies: continuedTwice's groups in the study; a group whose every order goes on from another group's order is a copy's
  // position below its meeting (cut with it), so only the meetings are shown.
  const studyChapters = read.find((x) => x.s.sid === input.sid)?.chapters ?? [];
  const groups = continuedTwiceAt(studyChapters);
  report.continuedTwice = groups.length;
  const ordersAll = new Set(groups.flatMap((g) => g.orders.map((o) => o.path.join(' '))));
  const meetings = groups.filter((g) => g.orders.some((o) => !ordersAll.has(o.path.slice(0, -1).join(' '))) && g.orders.some((o) => !input.cids || input.cids.includes(o.chapter.id)));
  const ats = [...new Set([...POOL_AT, input.max])].sort((a, b) => a - b);
  for (const at of ats) report.poolAt[at] = 0;

  /** The study with every order but `home` cut at the meeting: each order's route as the app would find it. */
  const scenario = (orders: readonly { chapter: Chapter; path: string[] }[], home: number) => {
    const changed = new Map<string, ChapterIndexing>();
    const chapters = new Map(chapterAt);
    const cutLines: (string | undefined)[] = [];
    for (const [k, o] of orders.entries()) {
      if (k === home) continue;
      // Chapters that share their first moves are one place: the order is cut in each that has it.
      for (const c of studyChapters) {
        const key = `${input.sid}/${c.id}`;
        const now = chapters.get(key)!;
        if (!nodeAtSans(now, o.path)) continue;
        const copy = now === c ? structuredClone(c) : now;
        nodeAtSans(copy, o.path)!.node.children = [];
        chapters.set(key, copy);
        changed.set(key, indexChapter(input.sid, copy));
      }
      cutLines[k] = `${input.sid}\t${o.chapter.id}\t${o.path.join(' ')}`;
    }
    const ix = indexOf(changed);
    const cands = new Map(routeCandidates(ix, true).map((c) => [`${c.line.sid}\t${c.line.cid}\t${c.line.path.join(' ')}`, c]));
    const found = new Map(ats.map((at) => [at, findPools(ix, at)]));
    const out = orders.map((o, k): OrderOut => {
      if (k === home) return { line: lineAt(input.sid, o.chapter.id, o.path), home: true, pools: {} };
      const c = cands.get(cutLines[k]!);
      const order: OrderOut = { line: lineAt(input.sid, o.chapter.id, o.path), home: false, pools: {}, lost: lostBelow(o, ix) };
      if (!c) return { ...order, why: 'its end would not be drilled elsewhere' };
      for (const at of ats) order.pools[at] = found.get(at)!.routeOf.has(c.line);
      const r = routeOut(c.line, c.from, c.cards.length, chapters);
      Object.assign(order, { moves: c.cards.length, own: r.own, leaves: r.leaves });
      if (!order.pools[input.max]) {
        const w = whyNot(c, found.get(input.max)!, ix, input.max, chapters);
        order.why = w.why;
        if (w.kind === 'free') order.free = true;
      }
      return order;
    });
    return out;
  };
  // The moves below an order that cutting it would lose: positions its continuation reaches that nothing in the study reaches once cut.
  const lostBelow = (o: { chapter: Chapter; path: string[] }, ix: RepertoireIndex): number => {
    const at = nodeAtSans(o.chapter, o.path);
    if (!at) return 0;
    const walk = (node: Tree, pos: Position): number =>
      node.children.reduce((n, c) => {
        const move = parseSan(pos, c.san);
        if (!move) return n;
        const after = pos.clone();
        after.play(move);
        return n + ((ix.reached.get(positionKeyOf(after)) ?? []).some((x) => x.sid === input.sid) ? 0 : 1) + walk(c, after);
      }, 0);
    return walk(at.node, at.pos);
  };
  const below = (node: Tree, path: string[], chapter: Chapter): number => node.children.reduce((n, c) => n + (input.his!(chapter, [...path, c.san]) ? 1 : 0) + below(c, [...path, c.san], chapter), 0);

  for (const g of meetings) {
    const his = input.his ? g.orders.map((o) => below(nodeAtSans(o.chapter, o.path)!.node, o.path, o.chapter)) : undefined;
    const games = input.played ? g.orders.map((o) => input.played!(o.chapter, o.path)) : undefined;
    let left = g.orders.map((_, k) => k);
    let home: number | undefined;
    let rule = '';
    const tried = new Map<number, OrderOut[]>();
    const run = (k: number) => tried.get(k) ?? (tried.set(k, scenario(g.orders, k)), tried.get(k)!);
    if (his) {
      const most = Math.max(...his);
      const top = left.filter((k) => his[k] === most);
      if (top.length === 1 && most > 0) {
        home = top[0]!;
        rule = `the most of his or the quickstarter's moves below it (${most} against ${his.filter((_, k) => k !== home).join(', ')})`;
      } else left = top;
    }
    if (home === undefined) {
      const all = left.filter((k) => run(k).every((o) => o.home || o.pools[input.max] || o.free));
      if (all.length === 1) {
        home = all[0]!;
        rule = `the one whose other orders all pool at ${input.max} own move${input.max === 1 ? '' : 's'} or train nothing of their own${his ? " (his or the quickstarter's moves below each alike)" : ''}`;
      } else if (all.length > 1) left = all;
    }
    if (home === undefined && games && left.every((k) => games[k] !== undefined)) {
      const most = Math.max(...left.map((k) => games[k]!));
      const top = left.filter((k) => games[k] === most);
      if (top.length === 1) {
        home = top[0]!;
        rule = `the most played order in the explorer's cache (${most} games against ${left.filter((k) => k !== home).map((k) => games[k]).join(', ')})`;
      }
    }
    if (home === undefined && left.length > 1) {
      // The one whose others lose the fewest moves when cut (copies that grew apart: the fuller one stays).
      const loss = new Map(left.map((k) => [k, run(k).reduce((n, o) => n + (o.lost ?? 0), 0)]));
      const least = Math.min(...loss.values());
      const top = left.filter((k) => loss.get(k) === least);
      if (top.length === 1) {
        home = top[0]!;
        rule = `the one whose other orders lose the fewest moves when cut (${least} against ${left.filter((k) => k !== home).map((k) => loss.get(k)).join(', ')})`;
      } else left = top;
    }
    if (home === undefined) {
      home = left[0]!;
      rule = `the first in the study's order: nothing above decided between ${left.length}${games ? (left.some((k) => games[k] === undefined) ? " (the explorer's cache lacks an order)" : '') : ' (no --cache: the explorer not read)'}`;
    }
    const orders = run(home).map((o, k) => ({ ...o, ...(his ? { his: his[k]! } : {}), ...(games?.[k] !== undefined ? { games: games[k]! } : {}) }));
    report.copies.push({ at: lineAt(input.sid, g.orders[home]!.chapter.id, g.orders[home]!.path), orders, rule });
    for (const o of orders) {
      if (o.home) continue;
      report.cutOrders++;
      if (o.free) report.freeOrders++;
      if (o.lost) report.losingOrders++;
      for (const at of ats) if (o.pools[at]) report.poolAt[at]!++;
    }
  }
  return report;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The summary line: what a batch's report quotes before and after. */
export function poolsSummary(r: PoolsReport): string {
  return `${plural(r.lines, 'line')}, ${plural(r.routes, 'route')}, ${plural(r.drilled, 'drilled way')}, ${plural(r.pools.length, 'pool')}, ${plural(r.pooledCards, 'pooled card')}, ${plural(r.copies.length, 'copy', 'copies')} (${plural(r.continuedTwice, 'position')} continued twice), ${plural(r.overMax, 'route')} over the max (${r.max})`;
}

export function poolsText(r: PoolsReport, maxFrom: string): string {
  const out: string[] = [];
  out.push(`SUMMARY: ${poolsSummary(r)}`);
  out.push(`Route pools (PLAN.md §5.260 to §5.262) of ${r.study.name} (${r.study.sid}), routes of at most ${r.max} own moves (${maxFrom}); the side's repertoire read (${r.side}): ${r.studies.map((s) => `${s.name} (${s.sid}, ${plural(s.chapters, 'chapter')})`).join(', ')}.${r.paused ? ` ${plural(r.paused, 'paused line')} (the progress log).` : ''}`);
  out.push('', `== pools: ${r.pools.length}`);
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  for (const p of r.pools) {
    const drilled = p.ways.some((w) => w.kind === 'drilled');
    out.push(`POOL at ${p.at}: ${plural(p.ways.length, 'way')} (${drilled ? `the drilled way and ${plural(p.routes.length, 'route')}` : `${plural(p.routes.length, 'route')}, no drilled way`}), walked ${p.turns}`);
    p.ways.forEach((x, i) =>
      out.push(
        `  route ${i + 1}${x.kind === 'drilled' ? ' (the drilled way)' : ''}: ${x.line}`,
        `    own moves (${x.moves}): ${x.own}; it leaves the others after ${x.leaves}${x.here ? '' : ' (outside the chapters asked)'}; ${pct(x.share)} of the walks${x.reach !== undefined ? ` (reach ${x.reach.toPrecision(3)})` : ''}`,
      ),
    );
  }
  out.push('', `== lines that end at a position drilled elsewhere but do not pool: ${r.notPooled.length} (${r.overMax} over the max, ${r.notPooled.filter((n) => n.kind === 'shared').length} with an own move another line plays, ${r.notPooled.filter((n) => n.kind === 'free').length} with nothing of their own to drill, ${r.notPooled.filter((n) => n.kind === 'paused').length} paused)`);
  for (const n of r.notPooled) out.push(`${n.kind === 'over' ? 'OVER THE MAX' : n.kind === 'paused' ? 'PAUSED' : n.kind === 'free' ? 'NOTHING OF ITS OWN' : 'SHARED MOVE'}  ${n.line}`, `    own moves (${n.moves}): ${n.own}; ${n.why}`);
  out.push('', `== copies: ${r.copies.length} position(s) continued in two places, where the copies meet (${r.continuedTwice} positions continued twice in all, the copies' positions below a meeting counted too, as check counts them)`);
  out.push('Cut each order but the home to a "transposes to" note at the meeting, on the move shown (the opponent\'s, where it makes the meeting): the others become routes or train nothing of their own (pass-2-structure.md).');
  for (const c of r.copies) {
    out.push(`COPY at ${c.at}`, `  home: ${c.rule}`);
    for (const o of c.orders) {
      const facts = [o.his !== undefined ? `his or the quickstarter's moves below: ${o.his}` : '', o.games !== undefined ? `${o.games} games` : ''].filter(Boolean).join(', ');
      if (o.home) {
        out.push(`  HOME  ${o.line}${facts ? `; ${facts}` : ''}`);
        continue;
      }
      const pools = Object.entries(o.pools).filter(([, v]) => v).map(([k]) => Number(k));
      const at = o.moves === undefined ? '' : `a route of ${o.moves} own move${o.moves === 1 ? '' : 's'} (${o.own}) from after ${o.leaves}`;
      const verdict = o.pools[r.max] ? `POOLS at ${r.max}` : o.free ? `NOTHING OF ITS OWN: ${o.why}` : `DOES NOT POOL at ${r.max}: ${o.why}${pools.length ? `; pools at ${pools[0]}` : ''}`;
      out.push(`  cut   ${o.line}${facts ? `; ${facts}` : ''}`, `    if cut: ${at ? `${at}: ` : ''}${verdict}`);
      if (o.lost) out.push(`    LOSES ${o.lost} move${o.lost === 1 ? '' : 's'} below it that the home lacks: add them to the home first (cost shows them)`);
    }
  }
  if (r.copies.length) out.push('', `If cut at the proposed homes: of the ${r.cutOrders} orders cut, ${Object.entries(r.poolAt).map(([at, n]) => `${n} pool at ${at}`).join(', ')}; ${r.freeOrders} train nothing of their own (at ${r.max}); ${r.cutOrders - r.freeOrders - (r.poolAt[r.max] ?? 0)} stay lines of their own; ${r.losingOrders} would lose moves the home lacks (LOSES).`);
  return out.join('\n');
}
