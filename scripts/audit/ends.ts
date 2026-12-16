// The ends of a chapter's drilled lines and how our side scores there (PLAN.md §5.243; the owner's rule of 2026-12-01,
// rules.md section 3: "In general, we don't want to end on a position where white scores badly, we should at least try
// to either find a earlier deviation or extend until the score is decent", and of the bar: "if black scores better than
// white" = bad). An end is the position after our last drilled move (no move after it, no "transposes to" note). Its
// score is our side's in the explorer's games there (wins and half the draws); BAD under `bad` on `minGames` games or
// more, FEW GAMES under that floor. For a BAD end the path from the subtree's root shows where the score falls, after
// which move of Black's, and the deepest move of ours above which it still holds (where an earlier deviation is looked
// for). With Practical's prepared score of our last move (`--prepared`): THE PLAYERS where it is decent though the games
// are bad (extend the line or say the plan), THE POSITION where both are bad (an earlier deviation). Pure.
import { eloText, type EloRead } from './equalelo.ts';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import type { CompactExplorer } from '../../src/core/explorer/providers.ts';
import type { Chapter } from '../../src/core/study/model.ts';
import { oneIn, type Games } from './inventory.ts';
import { isTransposeNote, lineOf, nodeAtSans, sideOf, visits, type Colour } from './study.ts';
import { untouchedAt } from './untouched.ts';

/** The bars (audit.json's `ends`): BAD under `bad`% on `minGames` games or more; the prepared score decent from `prepared`%. */
export interface EndsRule {
  bad: number;
  minGames: number;
  prepared: number;
}

/** His bar (50: "if black scores better than white"), a floor of 100 games so that a handful does not flag, and 52 for decent (the coordinator's number). */
export const ENDS_DEFAULT: EndsRule = { bad: 50, minGames: 100, prepared: 52 };

/** The bars the summary counts (he asked how much each flags). */
export const SUMMARY_BARS = [48, 50, 52, 54] as const;

export type EndKind = 'BAD' | 'OK' | 'FEW GAMES' | 'PAST THE INDEX' | 'NOT KNOWN';

/** One move of a BAD end's path: the score of our side after it, in the games. */
export interface EndStep {
  san: string;
  /** The line to and with this move, from move 1. */
  line: string;
  ours: boolean;
  score?: number;
  games?: number;
}

export interface EndRow {
  path: string[];
  line: string;
  /** Over every move order the study has into the end, as the judge counts a reply (NaN when a share on the way is not known). */
  reachAll: number;
  games?: number;
  /** Our side's score in the games at the end, 0 to 100. */
  score?: number;
  kind: EndKind;
  /** The untouched line it lies at or below (audit.json's `untouched`): listed apart, never BAD. */
  untouched?: string;
  /** For a BAD end: the path from the subtree's root. */
  steps?: EndStep[];
  /** The deepest move of ours on the path after which our side still scores `bad` or more (on `minGames` games): where to look for an earlier deviation. */
  holds?: EndStep;
  /** The move of Black's after which it falls under the bar for good (the first under it below `holds`). */
  falls?: EndStep;
  /** Our last move at equal Elo (Lichess's games and ratings); `byEqual`: it decided the kind, not the games' own score. */
  equal?: EloRead;
  byEqual?: true;
  /** Practical's numbers for our last move (`--prepared`), and the reading. */
  practical?: { value?: number; prep?: number; games?: number; depth?: number; source?: string; reading: 'THE PLAYERS' | 'THE POSITION' | 'NOT RUN' };
}

const gamesOf = (x: { white?: number; draws?: number; black?: number }) => (x.white ?? 0) + (x.draws ?? 0) + (x.black ?? 0);
/** Our side's score in a set of games, 0 to 100 (undefined with no games). */
export function scoreOf(x: { white?: number; draws?: number; black?: number }, side: Colour): number | undefined {
  const n = gamesOf(x);
  if (!n) return undefined;
  const wins = side === 'white' ? (x.white ?? 0) : (x.black ?? 0);
  return (100 * (wins + (x.draws ?? 0) / 2)) / n;
}

/** Every end of a drilled line at or below `prefix`: our last move, with nothing after it and no "transposes to" note. */
export function lineEnds(chapter: Chapter, prefix: readonly string[]): string[][] {
  const out: string[][] = [];
  for (const v of visits(chapter)) {
    if (!v.ours || v.node.children.length || v.node.comments.some(isTransposeNote)) continue;
    if (prefix.every((s, i) => v.path[i] === s)) out.push(v.path);
  }
  return out;
}

/**
 * The path of an end from `from` (a path of the chapter above it) down: the score of our side after each move, read from
 * the games at the position before it (Black's moves: that move's games) and at the position after it (ours: the games
 * there), so nothing is asked beyond the positions of the study with Black to move.
 */
export function endPath(chapter: Chapter, path: readonly string[], from: readonly string[], games: Games): EndStep[] {
  const side = sideOf(chapter);
  const start = nodeAtSans(chapter, [])?.pos;
  if (!start) return [];
  const pos = start.clone();
  const steps: EndStep[] = [];
  for (let i = 0; i < path.length; i++) {
    const san = path[i]!;
    const move = parseSan(pos, san);
    if (!move) break;
    const ours = pos.turn === side;
    const beforeFen = makeFen(pos.toSetup());
    pos.play(move);
    if (i < from.length) continue;
    let stats: { white?: number; draws?: number; black?: number } | undefined;
    if (ours) stats = games(makeFen(pos.toSetup()));
    else stats = games(beforeFen)?.moves.find((m) => m.san === san);
    const score = stats ? scoreOf(stats, side) : undefined;
    steps.push({ san, line: lineOf(chapter, path.slice(0, i + 1)), ours, ...(score !== undefined ? { score } : {}), ...(stats ? { games: gamesOf(stats) } : {}) });
  }
  return steps;
}

/** Where a BAD path holds and where it falls: the deepest move of ours at `bad` or more on `minGames` games, and the first move of Black's under the bar after it. */
export function holdsAndFalls(steps: readonly EndStep[], rule: EndsRule): { holds?: EndStep; falls?: EndStep } {
  const decent = (s: EndStep) => s.score !== undefined && s.score >= rule.bad && (s.games ?? 0) >= rule.minGames;
  let at = -1;
  steps.forEach((s, i) => {
    if (s.ours && decent(s)) at = i;
  });
  const holds = at >= 0 ? steps[at] : undefined;
  const falls = steps.slice(at + 1).find((s) => !s.ours && s.score !== undefined && s.score < rule.bad);
  return { ...(holds ? { holds } : {}), ...(falls ? { falls } : {}) };
}

export interface EndsIn {
  chapter: Chapter;
  ends: readonly (readonly string[])[];
  games: Games;
  reach(path: readonly string[]): number;
  /** The root each end's path is read from: its subtree's line, else the --line, else move 1. */
  rootOf(path: readonly string[]): readonly string[];
  /** The local index's limit: a position past the plies it keeps. */
  past(fen: string): boolean;
  untouched?: readonly { line: string; path: readonly string[] }[];
  rule: EndsRule;
  /**
   * Our last move at equal Elo, from Lichess's games and ratings (equalelo.ts; the owner, 2026-12-16): where it has one on
   * `minGames` of Lichess's games, it decides BAD in place of the games' own score, and the row says so.
   */
  equal?(path: readonly string[]): EloRead | undefined;
}

export function endRows(o: EndsIn): EndRow[] {
  const side = sideOf(o.chapter);
  const rows = o.ends.map((path): EndRow => {
    const at = nodeAtSans(o.chapter, path)!;
    const fen = makeFen(at.pos.toSetup());
    const ex: CompactExplorer | undefined = o.games(fen);
    const untouched = o.untouched ? untouchedAt(o.untouched, path) : undefined;
    const score = ex ? scoreOf(ex, side) : undefined;
    const n = ex ? gamesOf(ex) : undefined;
    const eq = o.equal?.(path);
    const byEqual = eq?.equal !== undefined && eq.games >= o.rule.minGames ? eq.equal : undefined;
    const judged = byEqual ?? score;
    const kind: EndKind = !ex ? (o.past(fen) ? 'PAST THE INDEX' : 'NOT KNOWN') : (n ?? 0) < o.rule.minGames ? 'FEW GAMES' : judged !== undefined && judged < o.rule.bad && !untouched ? 'BAD' : 'OK';
    const row: EndRow = { path: [...path], line: lineOf(o.chapter, path), reachAll: o.reach(path), ...(n !== undefined ? { games: n } : {}), ...(score !== undefined ? { score } : {}), kind, ...(untouched ? { untouched } : {}), ...(eq ? { equal: eq } : {}), ...(byEqual !== undefined ? { byEqual: true } : {}) };
    if (kind === 'BAD') {
      row.steps = endPath(o.chapter, path, o.rootOf(path), o.games);
      Object.assign(row, holdsAndFalls(row.steps, o.rule));
    }
    return row;
  });
  const order: Record<EndKind, number> = { BAD: 0, OK: 1, 'FEW GAMES': 2, 'PAST THE INDEX': 3, 'NOT KNOWN': 4 };
  return rows.sort((a, b) => order[a.kind] - order[b.kind] || (a.score ?? 101) - (b.score ?? 101) || (b.reachAll || 0) - (a.reachAll || 0));
}

/** The prepared score's reading (in points, 0 to 100) against the bar for decent. */
export const preparedReading = (prep: number | undefined, rule: EndsRule): 'THE PLAYERS' | 'THE POSITION' | 'NOT RUN' => (prep === undefined ? 'NOT RUN' : prep >= rule.prepared ? 'THE PLAYERS' : 'THE POSITION');

export interface EndsSummary {
  ends: number;
  untouched: number;
  /** With games at or over the floor (untouched left out). */
  counted: number;
  bad: number;
  few: number;
  unknown: number;
  past: number;
  /** BAD at each bar of SUMMARY_BARS. */
  at: Record<number, number>;
}

export function endsSummary(rows: readonly EndRow[], rule: EndsRule): EndsSummary {
  const mine = rows.filter((r) => !r.untouched);
  const counted = mine.filter((r) => (r.games ?? 0) >= rule.minGames && r.score !== undefined);
  const at: Record<number, number> = {};
  for (const b of SUMMARY_BARS) at[b] = counted.filter((r) => r.score! < b).length;
  return { ends: rows.length, untouched: rows.length - mine.length, counted: counted.length, bad: mine.filter((r) => r.kind === 'BAD').length, few: mine.filter((r) => r.kind === 'FEW GAMES').length, unknown: mine.filter((r) => r.kind === 'NOT KNOWN').length, past: mine.filter((r) => r.kind === 'PAST THE INDEX').length, at };
}

export const summaryText = (s: EndsSummary, rule: EndsRule): string =>
  `SUMMARY: ${s.ends} line end(s)${s.untouched ? ` (${s.untouched} in his work in progress, listed apart)` : ''}; ${s.counted} with ${rule.minGames} games or more; BAD at the bar (under ${rule.bad}%): ${s.bad}; at ${SUMMARY_BARS.map((b) => `${b}%: ${s.at[b]}`).join(', ')}; FEW GAMES ${s.few}${s.past ? `; PAST THE INDEX ${s.past}` : ''}${s.unknown ? `; NOT KNOWN ${s.unknown}` : ''}.`;

const pct = (x: number | undefined) => (x === undefined ? '?' : `${x.toFixed(1)}%`);
const gamesText = (n: number | undefined) => (n === undefined ? '?' : n.toLocaleString('en'));

export function endRowText(r: EndRow): string {
  const head = `${r.kind.padEnd(14)} ${pct(r.score).padStart(6)} on ${gamesText(r.games).padStart(7)} games, ${oneIn(r.reachAll).padEnd(14)} ${r.line}`;
  const out = [head];
  if (r.equal) out.push(`        our last move: ${eloText(r.equal)}${r.byEqual ? `; the kind read at equal Elo` : ''}`);
  if (r.untouched) out.push(`        UNTOUCHED: at or below ${r.untouched} (his work in progress, audit.json's untouched): not judged`);
  if (r.practical) {
    const p = r.practical;
    out.push(
      p.reading === 'NOT RUN'
        ? '        Practical: NOT RUN (no report has our last move here; --dir asks it, at depth 7 with the study\'s flags)'
        : `        Practical ${p.value?.toFixed(1) ?? '?'}, prepared ${pct(p.prep)} on ${gamesText(p.games)} games (depth ${p.depth}, ${p.source === 'lichess' ? "Lichess's explorer" : p.source}): ${p.reading}${p.reading === 'THE PLAYERS' ? ' (the prepared score is decent though the games are bad: extend the line or say the plan)' : ' (both bad: look for an earlier deviation)'}`,
    );
  }
  if (r.steps) {
    out.push(`        the path${r.holds ? `; holds to ${r.holds.line}` : '; holds nowhere on it'}${r.falls ? `; falls after Black's ${r.falls.san}` : ''}:`);
    for (const s of r.steps) out.push(`          ${s === r.holds ? 'HOLDS ' : s === r.falls ? 'FALLS ' : '      '}${s.ours ? 'ours ' : 'Black'} ${s.san.padEnd(7)} ${pct(s.score).padStart(6)} on ${gamesText(s.games)}`);
  }
  return out.join('\n');
}
