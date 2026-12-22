// Two or more systems compared on whole subtrees (PLAN.md §5.289): `audit.ts compare`. The table the batch
// bf5-systems-2026-12-15 put together by hand with its own scripts: at each decision, our move in each system with
// Practical, the prepared score and the games; the first positions of ours below it by reach, each with our move's
// Practical value, prepared score and own score in the games, weighted by reach; the line ends that score badly; the
// drilled replies the judge counts; and what switching costs. Pure: the inventories, the games and Practical's rows come in.
import { Chess } from 'chessops/chess';
import { positionKeyOf } from '../../src/core/chess/positionKey.ts';
import { lineText } from '../../src/core/study/search.ts';
import type { Chapter } from '../../src/core/study/model.ts';
import { oneIn, type Inventory } from './inventory.ts';
import { nodeAtSans, visits } from './study.ts';
import { replyName, RISK_DEFAULTS, type Risk } from './risk.ts';
import { eloText, type EloRead } from './equalelo.ts';

const bare = (s: string) => s.replace(/[+#!?]/g, '');

/** One position of ours below a decision: the line to it, our move there, and how often it is reached (every move order). */
export interface OurPosition {
  path: string[];
  line: string;
  ours: string;
  reach: number;
  key: string;
}

/**
 * The positions of ours below a line (to and with our move at the decision), the most reached first, each position once
 * whatever orders of the subtree reach it (its reach is the inventory's, over every order the study has).
 */
export function positionsBelow(chapter: Chapter, inv: Inventory, below: readonly string[]): OurPosition[] {
  const seen = new Map<string, OurPosition>();
  // A position's reach: every reply of the subtree that reaches it, the orders that end in a note there among them.
  const reach = new Map<string, number>();
  for (const row of inv.rows) {
    for (const r of row.replies) {
      const path = [...row.path, r.san];
      if (path.length <= below.length || !below.every((s, i) => bare(s) === bare(path[i]!))) continue;
      const at = nodeAtSans(chapter, path);
      if (!at) continue;
      const key = positionKeyOf(at.pos);
      const own = Number.isFinite(r.reachAll) ? r.reachAll : r.reach;
      if (Number.isFinite(own)) reach.set(key, (reach.get(key) ?? 0) + own);
      if (r.ours.length && !seen.has(key)) seen.set(key, { path, line: `${row.line} ${r.san}`, ours: r.ours[0]!, reach: 0, key });
    }
  }
  for (const p of seen.values()) p.reach = reach.get(p.key) ?? Number.NaN;
  return [...seen.values()].sort((a, b) => (b.reach || 0) - (a.reach || 0));
}

/** A mean over positions weighted by their reach, of those that have the value; how many had it. */
export function weighted<T extends { reach: number }>(list: readonly T[], value: (x: T) => number | undefined): { mean?: number; valued: number; of: number } {
  let w = 0;
  let sum = 0;
  let valued = 0;
  for (const x of list) {
    const v = value(x);
    if (v === undefined || !Number.isFinite(v) || !(x.reach > 0)) continue;
    w += x.reach;
    sum += x.reach * v;
    valued++;
  }
  return { ...(w > 0 ? { mean: sum / w } : {}), valued, of: list.length };
}

/** Every position where a chapter has a move of ours, by position. */
export function oursIn(chapter: Chapter): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const v of visits(chapter)) if (v.ours && !out.has(positionKeyOf(v.before))) out.set(positionKeyOf(v.before), v.path);
  return out;
}

/** What a judge file (`round`'s judge-N.json) counts: the drilled replies, and of them those whose hardest of our next three moves is hard or mid. */
export function judgeCounts(rows: readonly { stand?: string; hardest?: { cls?: string }; drill?: boolean }[]): { drilled: number; hard: number; mid: number; wants: number } {
  const drilled = rows.filter((r) => r.stand === 'drilled');
  return { drilled: drilled.length, hard: drilled.filter((r) => r.hardest?.cls === 'hard').length, mid: drilled.filter((r) => r.hardest?.cls === 'mid').length, wants: rows.filter((r) => r.stand !== 'drilled' && r.stand !== 'not there' && r.drill).length };
}

/** deeprep's `eval` score line ("Score 63.9% ±0.9 over 546,341 games"), as the report's row writes it. */
export function deepScore(text: string): string | undefined {
  const m = /Score\s+([\d.]+)%\s*(?:±\s*([\d.]+))?\s*over\s+([\d,]+)\s+games/.exec(text);
  return m ? `${m[1]}%${m[2] ? ` ±${m[2]}` : ''} on ${m[3]}` : undefined;
}

/**
 * The risk over a list of positions (risk.ts; the owner, 2026-12-15: common replies that all stay good over a mix of
 * great and mediocre): the common replies after our move under the bad line (how many, after how many of the moves, of
 * how many common replies), and the spread between the best and the worst common reply weighted by reach. `valued`: the
 * positions whose report lists the replies.
 */
export function riskOver<T extends { reach: number; risk?: Risk }>(list: readonly T[]): { under: number; at: number; common: number; valued: number; of: number; spread: ReturnType<typeof weighted>; worst: ReturnType<typeof weighted> } {
  const had = list.filter((x) => x.risk);
  return {
    under: had.reduce((s, x) => s + x.risk!.under, 0),
    at: had.filter((x) => x.risk!.under > 0).length,
    common: had.reduce((s, x) => s + x.risk!.common.length, 0),
    valued: had.length,
    of: list.length,
    spread: weighted(list, (x) => x.risk?.spread),
    worst: weighted(list, (x) => x.risk?.worst.v),
  };
}

/* ------------------------------------------------------------------ depth (PLAN.md §5.308, the owner, 2026-12-21) */

/**
 * How deep a system is below a decision: its line ends (the drilled lines' last moves of ours, a line into a note followed to
 * where its position goes on, §5.310), the reach of each by the measure deep mode grows by (growrun.ts `lineEnds`: the games' shares, Maia's where the games after
 * our move are thin), and the move numbers they end at. The owner, 2026-12-21, after 5. Ne2's "17 positions of ours against
 * 58" for 5. Bd3: "mostly because it's super shallow? It doesn't cover nearly the same depth as Bd3."
 */
export interface Depth {
  ends: number;
  /** The line ends' reach: the median, and the 10th percentile (a tenth of them are reached less). */
  median?: number;
  p10?: number;
  /** The move numbers of the line ends: the median, the deepest. */
  moveMedian?: number;
  deepest?: number;
  /** Line ends with a share by Maia on the way (the games under the thin bar). */
  maia: number;
  /** Line ends past a "transposes to" note, where the position goes on (§5.310); absent when none. */
  noted?: number;
}

/** The tolerance of the depth check (audit.json's `compare.depth`): the median reach `reach` times apart, the median line end `moves` moves apart. */
export const DEPTH_TOLERANCE = { reach: 2, moves: 1 };

const quantile = (sorted: readonly number[], p: number): number => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))))]!;

/** The move number a line to and with a move ends at, by its plies from move 1. */
export const moveNumberOf = (plies: number): number => Math.ceil(plies / 2);

/** A system's depth from its line ends (each its reach, its plies from move 1, and whether Maia gave a share on the way). */
export function depthOf(ends: readonly { reach: number; plies: number; maia: boolean; noted?: boolean }[]): Depth {
  const reach = ends.map((e) => e.reach).filter((r) => r > 0 && Number.isFinite(r)).sort((a, b) => a - b);
  const moves = ends.map((e) => moveNumberOf(e.plies)).sort((a, b) => a - b);
  return {
    ends: ends.length,
    ...(reach.length ? { median: quantile(reach, 0.5), p10: quantile(reach, 0.1) } : {}),
    ...(moves.length ? { moveMedian: quantile(moves, 0.5), deepest: moves.at(-1)! } : {}),
    maia: ends.filter((e) => e.maia).length,
    ...(ends.some((e) => e.noted) ? { noted: ends.filter((e) => e.noted).length } : {}),
  };
}

const oneInText = (r: number | undefined) => (r !== undefined && r > 0 ? `1 in ${Math.round(1 / r).toLocaleString('en')}` : '-');

/** A depth in words: "14 line ends; reach median 1 in 3,800, 10% under 1 in 9,100; move 8 median, 14 deepest; 3 by Maia". */
export function depthText(d: Depth | undefined): string {
  if (!d) return '-';
  if (!d.ends) return 'no line end';
  return `${d.ends} line end(s); reach median ${oneInText(d.median)}, a tenth under ${oneInText(d.p10)}; move ${d.moveMedian ?? '-'} median, ${d.deepest ?? '-'} deepest${d.maia ? `; ${d.maia} with a share by Maia` : ''}${d.noted ? `; ${d.noted} past a "transposes to" note, where the position goes on` : ''}`;
}

/**
 * Whether two systems' depths differ beyond the tolerance, and which is the shallower: undefined where they meet it. The
 * reach first (the measure `grow --deep-like` aims at), then the move numbers. A system with no line end below the decision
 * against one with some is unequal.
 */
export function depthUnequal(a: Depth, b: Depth, tol: { reach: number; moves: number } = DEPTH_TOLERANCE): { shallower: 'a' | 'b'; why: string[] } | undefined {
  const why: string[] = [];
  let shallower: 'a' | 'b' | undefined;
  if (!a.ends !== !b.ends) return { shallower: a.ends ? 'b' : 'a', why: ['one has no line end below the decision'] };
  if (a.median !== undefined && b.median !== undefined) {
    const ratio = Math.max(a.median, b.median) / Math.min(a.median, b.median);
    if (ratio > tol.reach) {
      why.push(`the median reach ${oneInText(a.median)} against ${oneInText(b.median)}, ${ratio.toFixed(1)} times apart (the bar ${tol.reach})`);
      shallower = a.median > b.median ? 'a' : 'b';
    }
  }
  if (a.moveMedian !== undefined && b.moveMedian !== undefined && Math.abs(a.moveMedian - b.moveMedian) > tol.moves) {
    why.push(`the median line end move ${a.moveMedian} against ${b.moveMedian}, ${Math.abs(a.moveMedian - b.moveMedian)} moves apart (the bar ${tol.moves})`);
    shallower ??= a.moveMedian < b.moveMedian ? 'a' : 'b';
  }
  return why.length ? { shallower: shallower!, why } : undefined;
}

/** One pair of systems of unequal depth at a decision: the shallower, the deeper, and why. */
export interface DepthPair {
  decision: number;
  shallower: string;
  deeper: string;
  why: string[];
}

/** Every pair of systems of unequal depth, decision by decision (the systems with a move there). */
export function depthPairs(systems: readonly SystemColumn[], decisions: number, tol: { reach: number; moves: number } = DEPTH_TOLERANCE): DepthPair[] {
  const out: DepthPair[] = [];
  for (let i = 0; i < decisions; i++) {
    for (let x = 0; x < systems.length; x++) for (let y = x + 1; y < systems.length; y++) {
      const a = systems[x]!.decisions[i]?.depth;
      const b = systems[y]!.decisions[i]?.depth;
      if (!a || !b) continue;
      const u = depthUnequal(a, b, tol);
      if (u) out.push({ decision: i, shallower: u.shallower === 'a' ? systems[x]!.name : systems[y]!.name, deeper: u.shallower === 'a' ? systems[y]!.name : systems[x]!.name, why: u.why });
    }
  }
  return out;
}

/**
 * The words under the table where depth is unequal (PLAN.md §5.308): at each decision, each pair with both depths side by
 * side and why, that this is no verdict, and the command that grows the shallower as deep as the deeper.
 */
export function depthNotice(decisions: readonly string[], systems: readonly SystemColumn[], pairs: readonly DepthPair[], command: (p: DepthPair) => string): string[] {
  if (!pairs.length) return [];
  const out: string[] = [];
  for (const p of pairs) {
    const at = (name: string) => systems.find((s) => s.name === name)?.decisions[p.decision];
    out.push(
      `DEPTH UNEQUAL at ${decisions[p.decision]}: ${p.shallower} (${at(p.shallower)?.move ?? '-'}: ${depthText(at(p.shallower)?.depth)}) against ${p.deeper} (${at(p.deeper)?.move ?? '-'}: ${depthText(at(p.deeper)?.depth)}); ${p.why.join('; ')}.`,
      `  NOT A VERDICT: no count of theory below this decision is compared (the rows marked NOT COMPARABLE), and a deep score or a backed-up score of trees of unlike depth differs by depth as well. Grow ${p.shallower} as deep as ${p.deeper}, then compare again:`,
      `  ${command(p)}`,
    );
  }
  return out;
}

/* ------------------------------------------------------------------ one search for the moves compared (PLAN.md §5.309, §5.310) */

/** A report's row as the one-search rule reads it: `practicalValued` says whether Practical's value may be read. */
export interface SearchRow {
  san: string;
  value?: number;
  state?: string;
  unvalued?: number;
  /** In an entry two runs filled: when the row's run was (practical-lib.ts mergeReport). */
  searched?: string;
}

/**
 * One search over every move compared at a position: of the reports' entries there at one depth (`entries`, the newest
 * first), the newest that has a row for each of `sans`; one where every row can be read comes before one where a row is
 * UNVALUED. An entry two runs filled counts only where the rows read come from one of them. Undefined: no search has them all, and no two rows are set side by side ("two rows are only compared on one
 * search"; until §5.310 `compare` read each system's move from the newest report that had it, so 8. Rg3's 78.3 from the study's
 * report stood beside 8. Bg3's 79.4 from the scratch's, where one search has 78.3 and 76.5).
 */
export function oneSearch<C extends SearchRow, P extends { candidates: readonly C[] }>(entries: readonly P[], sans: readonly string[], valued: (c: C) => boolean): { entry: P; row(san: string): C } | undefined {
  const all = entries.flatMap((entry) => {
    const rows = new Map(entry.candidates.map((c) => [bare(c.san), c] as const));
    const read = sans.flatMap((s) => rows.get(bare(s)) ?? []);
    const runs = new Set(read.filter(valued).map((c) => c.searched));
    return sans.length && read.length === sans.length && runs.size <= 1 ? [{ entry, row: (san: string) => rows.get(bare(san))! }] : [];
  });
  return all.find((x) => sans.every((s) => valued(x.row(s)))) ?? all[0];
}

/** One decision in one system, as far as it was measured. */
export interface DecisionCell {
  move?: string;
  /** How often the decision is reached, over every move order the system's chapters have (a note's order among them). */
  reach?: number;
  d5?: number;
  d7?: number;
  /** The depths at which the one search over the systems' moves has our move UNVALUED (not read). */
  unread?: number[];
  prepared?: number;
  gamesScore?: number;
  games?: number;
  /** Our move at equal Elo, from Lichess's games and ratings (equalelo.ts). */
  equal?: EloRead;
  /** By band (--bands): our move's read in each, and over the first N positions. */
  bands?: BandCell[];
  cdb?: number;
  sf?: number;
  /** REFUTED (his rule of 2026-12-16): both engines (ChessDB, Stockfish with --sf) have our move 0.50+ behind their best and at 0.00 or under; the words. */
  refuted?: string;
  /** CONFLICT (his rule of 2026-12-16, about 14:30 UTC): the engines' move 4+ win points better, against Practical's lead; TAKE where the gap is as large. */
  conflict?: string;
  positions: number;
  /** How deep the system is below the decision (PLAN.md §5.308): its line ends, their reach and move numbers. */
  depth?: Depth;
  /** Our move's risk at the decision, after preparation (each reply's score backed up through the lines below it), and the ply of the reply after it. */
  risk?: Risk;
  replyPly?: number;
  /** Our move's score at depth: backed up through the positions of ours below it (`positions`, `reported` of them with a Practical report). */
  atDepth?: { value: number; positions: number; reported: number };
  /** The worst-case line below our move, with its numbers (risk.ts worstLineText). */
  worstLine?: string;
  /** `games`: over the positions with `thin` games or more; `thinLeft`: those with fewer, left out (no verdict reads them). */
  first: { n: number; practical: ReturnType<typeof weighted>; prepared: ReturnType<typeof weighted>; games: ReturnType<typeof weighted>; thinLeft?: number; equal?: ReturnType<typeof weighted>; eloFlags?: number; risk?: ReturnType<typeof riskOver> }[];
  ends?: { bad: number; of: number };
  judged?: ReturnType<typeof judgeCounts>;
  deep?: string;
}

export interface SystemColumn {
  name: string;
  /** Positions of ours in the chapter. */
  positions: number;
  decisions: DecisionCell[];
  /** Against the first system: the positions of ours that go, his among them, his original file's moves and comments that go, and the deck check's lines that differ. */
  cost?: { gone: number; his: number; fileMoves?: number; fileComments?: number; deck?: string[]; other?: string };
  /** The study and chapter the system is read in, where the systems are read in more than one (`--system "Name=<checkout>#<sid>/<cid>"`). */
  where?: string;
}

const n1 = (x: number | undefined, unit = '') => (x === undefined || !Number.isFinite(x) ? '-' : `${x.toFixed(1)}${unit}`);
const pawns = (cp: number | undefined) => (cp === undefined ? '-' : `${cp > 0 ? '+' : ''}${(cp / 100).toFixed(2)}`);
const mean = (w: ReturnType<typeof weighted>, unit = '') => (w.mean === undefined ? '-' : `${w.mean.toFixed(1)}${unit}${w.valued < w.of ? ` (${w.valued} of ${w.of})` : ''}`);

/**
 * Games under this many are thin (the owner, 2026-12-16: "each reply has <20 games. So the win-rate information isn't very
 * trustworthy at that point"): a win rate on them is shown marked and read by nothing.
 */
export const THIN_GAMES = 20;

/** The comparison as the bf5 report's table: a column a system, a block a decision, then the cost to learn. */
export function compareTable(decisions: readonly string[], systems: readonly SystemColumn[], thin = THIN_GAMES, sources: { games: string; ratings: string } = { games: 'the explorer', ratings: "Lichess's explorer" }, bands: readonly Band[] = [], bandFirst = 10, depthTol: { reach: number; moves: number } = DEPTH_TOLERANCE): string {
  const out: string[] = [];
  // Depth (PLAN.md §5.308): while two systems' depths differ beyond the tolerance, no count of theory is a verdict.
  const pairs = depthPairs(systems, decisions.length, depthTol);
  const unequalAt = (i: number) => pairs.some((p) => p.decision === i);
  const NC = ' (NOT COMPARABLE: DEPTH UNEQUAL)';
  const anyUnequal = pairs.length > 0;
  const row = (label: string, cells: readonly string[]) => out.push(`| ${label} | ${cells.join(' | ')} |`);
  out.push(`| | ${systems.map((s) => s.name).join(' | ')} |`, `|---|${systems.map(() => '---').join('|')}|`);
  const base = systems[0]!;
  row('Positions of ours in the chapter', systems.map((s) => `${s.positions.toLocaleString('en')}${s.where ? ` in ${s.where}` : ''}${s === base || s.where !== base.where ? '' : ` (${s.positions - base.positions >= 0 ? '+' : ''}${s.positions - base.positions})`}${anyUnequal ? NC : ''}`));
  decisions.forEach((line, i) => {
    const cell = (f: (d: DecisionCell) => string) => systems.map((s) => f(s.decisions[i]!));
    row(`**At ${line}**`, cell((d) => d.move ?? '-'));
    row('Reached (every move order into it)', cell((d) => (d.reach !== undefined && d.reach > 0 ? oneIn(d.reach) : '-')));
    row('Depth below it: the line ends, their reach (by the games, by Maia where thin), their move numbers', cell((d) => depthText(d.depth)));
    row(`Depth equal (the median reach within ${depthTol.reach} times, the median line end within ${depthTol.moves} move(s))`, systems.map((s) => {
      if (!s.decisions[i]?.depth) return '-';
      const mine = pairs.filter((p) => p.decision === i && (p.shallower === s.name || p.deeper === s.name));
      return mine.length ? `DEPTH UNEQUAL: ${mine.map((p) => (p.shallower === s.name ? `shallower than ${p.deeper}` : `deeper than ${p.shallower}`)).join(', ')}` : 'yes';
    }));
    const at = (d: DecisionCell, v: number | undefined, depth: number) => (v === undefined && d.unread?.includes(depth) ? 'UNVALUED' : n1(v));
    row("Practical d5 / d7 (each depth one search over every system's move here, named under the table)", cell((d) => `${at(d, d.d5, 5)} / ${at(d, d.d7, 7)}`));
    row(`Prepared, our move in the games (${sources.games})`, cell((d) => `${n1(d.prepared)}, ${d.games ? `${n1(d.gamesScore, '%')} on ${d.games.toLocaleString('en')}${d.games < thin ? ` (THIN: under ${thin} games, not read)` : ''}` : '-'}`));
    row(`Our move at equal Elo (${sources.ratings}: its games and ratings; ELO where the score leans on the rating gap)`, cell((d) => `${eloText(d.equal)}${d.equal && d.equal.games < thin ? ` (THIN: under ${thin} games, not read)` : ''}`));
    // By band (--bands): our move, then the first N positions of ours (weighted by reach; THIN cells left out).
    bands.forEach((b, k) => {
      row(`Band ${b.name} (${bandText(b)}): our move, raw ±SE, at equal Elo`, cell((d) => bandCellText(d.bands?.[k]?.read, thin)));
      row(`Band ${b.name}: first ${bandFirst}, raw / at equal Elo`, cell((d) => {
        const f = d.bands?.[k]?.first;
        return f ? `${mean(f.raw, '%')} / ${mean(f.equal, '%')}${f.thinLeft ? `; ${f.thinLeft} THIN left out` : ''}${f.elo ? `; ${f.elo} ELO` : ''}` : '-';
      }));
    });
    row('Stockfish 19, ChessDB', cell((d) => `${pawns(d.sf)}, ${pawns(d.cdb)}`));
    row('REFUTED (his rule of 2026-12-16: both engines 0.50+ behind their best and at 0.00 or under; ChessDB alone without --sf)', cell((d) => (d.move === undefined ? '-' : d.refuted ? `REFUTED: ${d.refuted}` : 'no')));
    row('CONFLICT (his rule of 2026-12-16: the engines\' gap in win points against Practical\'s lead, one to one; TAKE where the gap is as large)', cell((d) => (d.move === undefined ? '-' : d.conflict ? `CONFLICT: ${d.conflict}` : 'no')));
    const nc = unequalAt(i) ? NC : '';
    row('Our move, backed-up score (Practical through our own lines below: reads above the deep score and Practical, compare it only across systems)', cell((d) => (d.atDepth ? `${n1(d.atDepth.value)} over ${d.atDepth.positions} position(s) of ours${d.atDepth.reported < d.atDepth.positions ? ` (${d.atDepth.reported} with a report)` : ''}${nc}` : '-')));
    row(`Common replies after preparation: worst, spread, under ${RISK_DEFAULTS.bad}%`, cell((d) => (d.risk ? `${replyName(d.replyPly, d.risk.worst.san)} ${n1(d.risk.worst.v)} (${Math.round(100 * d.risk.worst.share)}%), ${d.risk.common.length > 1 ? n1(d.risk.spread) : 'the only one'}, ${d.risk.under} of ${d.risk.common.length}${d.risk.trap ? `; TRAP: ${replyName(d.replyPly, d.risk.trap.reply.san)} ${n1(d.risk.trap.reply.v)} carries ${d.risk.trap.part >= 1 ? 'all' : `${Math.round(100 * d.risk.trap.part)}%`} of the edge` : ''}` : '-')));
    row('Positions of ours below it', cell((d) => `${d.positions}${nc}`));
    for (const k of [0, 1]) {
      const n = base.decisions[i]!.first[k]?.n;
      if (n === undefined) continue;
      row(`First ${n}: Practical d5`, cell((d) => (d.first[k] ? mean(d.first[k]!.practical) : '-')));
      row(`First ${n}: prepared`, cell((d) => (d.first[k] ? mean(d.first[k]!.prepared) : '-')));
      row(`First ${n}: our move in the games (positions on ${thin}+ games)`, cell((d) => (d.first[k] ? `${mean(d.first[k]!.games, '%')}${d.first[k]!.thinLeft ? `; ${d.first[k]!.thinLeft} THIN left out` : ''}` : '-')));
      row(`First ${n}: our move at equal Elo (Lichess, positions on ${thin}+ of its games)`, cell((d) => (d.first[k]?.equal ? `${mean(d.first[k]!.equal!, '%')}${d.first[k]!.eloFlags ? `; ${d.first[k]!.eloFlags} ELO` : ''}` : '-')));
      row(`First ${n}: common replies under ${RISK_DEFAULTS.bad}%`, cell((d) => {
        const r = d.first[k]?.risk;
        return r && r.valued ? `${r.under} of ${r.common}${r.under ? `, after ${r.at} of our moves` : ''}${r.valued < r.of ? ` (${r.valued} of ${r.of})` : ''}` : '-';
      }));
      row(`First ${n}: worst common reply, spread`, cell((d) => (d.first[k]?.risk?.valued ? `${mean(d.first[k]!.risk!.worst)}, ${mean(d.first[k]!.risk!.spread)}` : '-')));
    }
    row('Worst-case line (the common reply where we score lowest, level by level)', cell((d) => d.worstLine ?? '-'));
    row('Line ends that score badly', cell((d) => (d.ends ? `${d.ends.bad} of ${d.ends.of}${nc}` : '-')));
    row('Drilled replies, hard / mid (the judge)', cell((d) => (d.judged ? `${d.judged.drilled}: ${d.judged.hard} / ${d.judged.mid}${d.judged.wants ? `, and ${d.judged.wants} more the judge wants` : ''}${nc}` : 'not given (--judged)')));
    row('Deep score (deeprep on held-out games: not rating-adjusted)', cell((d) => (d.deep ? `${d.deep}${nc}` : 'not given (--deep)')));
  });
  row('**Cost to learn**', systems.map(() => ''));
  row('Your positions that go', systems.map((s) => (s.cost?.other ? s.cost.other : s.cost ? `${s.cost.gone} (${s.cost.his} yours)${anyUnequal ? NC : ''}` : 'none')));
  row("Your original file's moves that go", systems.map((s) => (s.cost?.other ? 'not counted' : s.cost?.fileMoves === undefined ? (s.cost ? 'no original file' : 'none') : `${s.cost.fileMoves}${s.cost.fileComments ? ` (and ${s.cost.fileComments} of your comments)` : ''}`)));
  row('Deck check: lines that differ', systems.map((s) => (s.cost?.other ? 'not counted' : s.cost?.deck === undefined ? (s.cost ? 'not given (--deck-check)' : 'none') : s.cost.deck.length ? `${s.cost.deck.length}: ${s.cost.deck.map((l) => l.replace(/\|/g, '/').slice(0, 160)).join(' // ')}` : 'none')));
  return out.join('\n');
}

/** The positions as a list under the table: what "first N" weighed. */
export function firstText(name: string, line: string, list: readonly (OurPosition & { practical?: number; prepared?: number; gamesScore?: number; games?: number; eq?: EloRead; risk?: Risk })[]): string {
  return [`${name}, below ${line}: ${list.length} position(s) shown, the most reached first`, ...list.map((p, i) => `  ${i + 1}. ${oneIn(p.reach)}  ${lineText(Chess.default(), [...p.path, p.ours])}: Practical d5 ${n1(p.practical)}, prepared ${n1(p.prepared)}, games ${p.games ? `${n1(p.gamesScore, '%')} on ${p.games.toLocaleString('en')}${p.games < THIN_GAMES ? ' (THIN)' : ''}` : '-'}; ${eloText(p.eq)}${p.risk ? `; worst common reply ${replyName(p.path.length + 1, p.risk.worst.san)} ${n1(p.risk.worst.v)} (${Math.round(100 * p.risk.worst.share)}%)${p.risk.common.length > 1 ? `, spread ${n1(p.risk.spread)}` : ''}${p.risk.trap ? ', TRAP' : ''}` : ''}`)].join('\n');
}

/* ------------------------------------------------------------------ bands (the owner, 2026-12-16, about 09:00 UTC) */

/**
 * A band of the games a score is read in: Lichess's explorer under a rating and speed filter, or another explorer (a local
 * index built for that band, `source`: an address or `local:<id>`). His words: "It's probably wise to compare different
 * rating bands ... For comparisons, it's also valuable to see if one branch performs better in rapid & classical
 * (1800+)."
 */
export interface Band {
  name: string;
  /** Absent: the study's filter (his). */
  speeds?: string[];
  ratings?: number[];
  /** Absent: Lichess's explorer. */
  source?: string;
}

/** The bands `--bands default` reads: all (his filter), 1600 to 1999, 2000 and over, rapid and classical at 1800 and over. */
export const DEFAULT_BANDS = 'all=all;1600-1999=1600,1800;2000+=2000,2200,2500;slow1800=rapid,classical@1800,2000,2200,2500';

const SPEEDS = new Set(['ultraBullet', 'bullet', 'blitz', 'rapid', 'classical', 'correspondence']);
const RATINGS = new Set([0, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500]);

/**
 * `--bands "name=spec;…"` (`default`: DEFAULT_BANDS). A spec is `all` (his filter), `ratings` (Lichess's groups, his
 * speeds: `2000,2200,2500`), or `speeds@ratings` (`rapid,classical@1800,2000,2200,2500`), and may end in `|<explorer>`
 * (an address or `local:<id>`: an index built for the band, read under its own filter). Throws on anything else.
 */
export function parseBands(text: string): Band[] {
  const spec = text.trim() === 'default' ? DEFAULT_BANDS : text;
  return spec.split(';').map((s) => s.trim()).filter(Boolean).map((part) => {
    const eq = part.indexOf('=');
    if (eq <= 0) throw new Error(`--bands: "${part}" is not name=spec`);
    const name = part.slice(0, eq).trim();
    const [filter, source] = part.slice(eq + 1).split('|').map((x) => x.trim()) as [string, string | undefined];
    const band: Band = { name, ...(source ? { source } : {}) };
    if (filter === 'all' || filter === '') return band;
    const [a, b] = filter.includes('@') ? filter.split('@') as [string, string] : [undefined, filter];
    if (a !== undefined) {
      const speeds = a.split(',').map((x) => x.trim()).filter(Boolean);
      if (!speeds.length || !speeds.every((x) => SPEEDS.has(x))) throw new Error(`--bands ${name}: speeds are ${[...SPEEDS].join(', ')}: ${a}`);
      band.speeds = speeds;
    }
    const ratings = b.split(',').map((x) => Number(x.trim()));
    if (!ratings.length || !ratings.every((r) => RATINGS.has(r))) throw new Error(`--bands ${name}: ratings are Lichess's groups ${[...RATINGS].join(', ')}: ${b}`);
    band.ratings = ratings;
    return band;
  });
}

/** A band in words: its filter and its source. */
export const bandText = (b: Band): string => `${b.speeds ? `${b.speeds.join('/')} ` : ''}${b.ratings ? b.ratings.join(',') : "his filter"}${b.source ? `, ${b.source}` : ", Lichess's explorer"}`;

/** One band's read of our move: Lichess's (or the band's explorer's) games, the raw score, at equal Elo where ratings are had. */
export interface BandCell {
  name: string;
  read?: EloRead;
  /** Over the first N positions: the raw score and at equal Elo weighted by reach, positions on `thin`+ games; how many thin left out. */
  first?: { raw: ReturnType<typeof weighted>; equal: ReturnType<typeof weighted>; thinLeft: number; elo: number };
}

/** A band's cell: "57.6% ±2.3 on 449, at equal Elo 58.4%" with THIN and ELO. */
export function bandCellText(r: EloRead | undefined, thin: number): string {
  if (!r) return '-';
  const thinWord = r.games < thin ? ` THIN (under ${thin} games, not read)` : '';
  return `${r.raw.toFixed(1)}% ±${(r.se ?? 0).toFixed(1)} on ${r.games.toLocaleString('en')}${r.equal !== undefined ? `, at equal Elo ${r.equal.toFixed(1)}%${r.elo ? ' ELO' : ''}` : r.missing === 'unrated' ? ', no ratings' : ''}${thinWord}`;
}

/**
 * The systems' order at one decision in each band (by the score at equal Elo where every system has one, else the raw
 * score; a THIN cell left out), and the bands where it differs from the first band's: "where the systems' order changes".
 */
export function bandOrders(names: readonly string[], cells: readonly (readonly BandCell[])[], bands: readonly Band[], thin: number): { band: string; order: string; changes: boolean; by: 'equal Elo' | 'raw' }[] {
  const out: { band: string; order: string; changes: boolean; by: 'equal Elo' | 'raw' }[] = [];
  let first: string[] | undefined;
  bands.forEach((b, k) => {
    const reads = names.map((n, i) => ({ n, r: cells[i]?.[k]?.read })).filter((x) => x.r && x.r.games >= thin);
    const allEqual = reads.length > 0 && reads.every((x) => x.r!.equal !== undefined);
    const value = (x: (typeof reads)[number]) => (allEqual ? x.r!.equal! : x.r!.raw);
    const order = [...reads].sort((a, c) => value(c) - value(a)).map((x) => `${x.n} ${value(x).toFixed(1)}`).join(' > ');
    const ranked = [...reads].sort((a, c) => value(c) - value(a)).map((x) => x.n);
    first ??= ranked;
    // A change in the order of those read in both bands (one THIN in a band is left out, not read as a change).
    const both = (list: readonly string[], other: readonly string[]) => list.filter((n) => other.includes(n)).join('>');
    out.push({ band: b.name, order: order || 'none on enough games', changes: ranked.length > 1 && both(ranked, first) !== both(first, ranked), by: allEqual ? 'equal Elo' : 'raw' });
  });
  return out;
}

/**
 * `moves --bands` (PLAN.md §5.289, the batch h4-deep-2026-12-16): at one flagged position, each candidate in each band (raw
 * ±SE and at equal Elo, THIN under `thin` games), then the candidates' order by band and where it changes from the first.
 */
export function bandMovesText(line: string, ours: string, candidates: readonly { san: string; cells: readonly BandCell[] }[], bands: readonly Band[], thin = THIN_GAMES): string[] {
  const out = [`- At ${line} (ours ${ours}):`];
  bands.forEach((b, k) => out.push(`  - ${b.name} (${bandText(b)}): ${candidates.map((c) => `${c.san} ${bandCellText(c.cells[k]?.read, thin)}`).join('; ')}`));
  const orders = bandOrders(candidates.map((c) => c.san), candidates.map((c) => c.cells), bands, thin);
  const changed = orders.filter((o) => o.changes).map((o) => o.band);
  out.push(`  - Order: ${orders.map((o) => `${o.band}: ${o.order}${o.by === 'raw' ? ' (raw)' : ''}`).join('; ')}. ${changed.length ? `THE ORDER CHANGES in ${changed.join(', ')} (against ${bands[0]!.name}).` : 'The same order in every band.'}`);
  return out;
}

/** The lines under the table: at each decision, the systems' order in each band, and where it changes from the first band's. */
export function bandOrderText(decisions: readonly string[], systems: readonly SystemColumn[], bands: readonly Band[], thin = THIN_GAMES): string[] {
  const out = [`The systems' order by band (our move at the decision; at equal Elo where every system has it, else raw; THIN left out):`];
  decisions.forEach((line, i) => {
    const orders = bandOrders(systems.map((s) => s.name), systems.map((s) => s.decisions[i]?.bands ?? []), bands, thin);
    const changed = orders.filter((o) => o.changes).map((o) => o.band);
    out.push(`- At ${line}: ${orders.map((o) => `${o.band}: ${o.order}${o.by === 'raw' ? ' (raw)' : ''}`).join('; ')}. ${changed.length ? `THE ORDER CHANGES in ${changed.join(', ')} (against ${bands[0]!.name}).` : 'The same order in every band.'}`);
  });
  return out;
}

/** The lines under the table that name the search each decision's Practical numbers come from (PLAN.md §5.310). */
export function searchText(decisions: readonly string[], searches: readonly { depth: number; moves: readonly string[]; from?: { file?: string; at?: string; source?: string } }[][]): string[] {
  const out = [`Practical's searches (two rows are only compared on one search: each depth's numbers above come from the newest report entry that has every system's move at the position):`];
  decisions.forEach((line, i) => {
    out.push(`- At ${line}: ${(searches[i] ?? []).map((s) => `d${s.depth}, over ${s.moves.join(', ')}: ${s.from ? [s.from.file, s.from.at, s.from.source].filter(Boolean).join(', ') || 'a kept report' : `NO ONE SEARCH has ${s.moves.length > 1 ? 'them all' : 'it'}, so nothing is shown (--ask --dir <work folder> runs one)`}`).join('; ')}.`);
  });
  return out;
}
