// What the guide and the difficulty measure say about each reply of a subtree, side by side
// (PLAN.md §5.219, §5.221): `audit.ts judge` prints it, `audit.ts rejudge` compares it with the
// chapter as it stands. A suggestion, never a verdict: sharp lines, key ideas and the owner's own
// lines are judged by hand. Pure: the inventory, the measure's rows, the screen's rows and
// Practical's reports come in.
//
// Two readings of the guide are shown, since the rules don't say which holds (the replay of batch
// 3, 2026-11-28): **by the letter** each reply is judged alone, so a common reply is drilled
// whatever stands above it; **top down** a reply the judge makes a clickable line carries
// everything below it in that line. A row that the letter would drill and that sits under such a
// reply is marked, and so is the reply that would have to be drilled to carry it.
import { GUIDE_REACH, GUIDE_SHARE, HARD_REACH, MID_REACH, verdict, type MoveRow } from './difficulty.ts';
import { oneIn, type Inventory } from './inventory.ts';
import { sansOf } from './study.ts';

/** The screen's marks (audit.ts screen): ours 0.50 or more behind the engine's best is a FLAG, 0.25 to 0.50 NEAR. */
export const FLAG_CP = 50;
export const NEAR_CP = 25;
/** Beyond this for either move (pawns, either way) a flag wants a deeper search before Practical: a million nodes misjudge won positions. */
export const DECIDED_CP = 150;
/** Practical's value this far above every other candidate makes a move a judgement whatever its class. */
export const PRACTICAL_JUDGEMENT = 5;

export type ScreenMark = 'FLAG' | 'NEAR' | '';
export const screenMark = (behindCp: number): ScreenMark => (behindCp >= FLAG_CP ? 'FLAG' : behindCp >= NEAR_CP ? 'NEAR' : '');

/**
 * What a flagged row needs before Practical (the replay's 10. Qb3: 1.61 ahead at a million nodes,
 * 0.32 at depth 26): scores from our side, in centipawns. Both moves winning: the system test
 * first, since either wins. The evaluation beyond 1.5 either way: a deep engine check first.
 */
export function flagAdvice(oursCp: number, bestCp: number): string {
  if (oursCp >= DECIDED_CP && bestCp >= DECIDED_CP) return 'both moves win (beyond +1.5): the system test first, then cv.ts engine --depth 24 before Practical';
  if (Math.abs(oursCp) >= DECIDED_CP || Math.abs(bestCp) >= DECIDED_CP) return 'the evaluation is beyond 1.5: cv.ts engine --depth 24 before Practical';
  return '';
}

/** One row of `audit.ts screen --out`, as far as the judge reads it. */
export interface ScreenRow {
  line: string;
  behind: number;
  /** The engine's best moves with their scores: "Bd3 +0.22". */
  top: string[];
  /** Those of them 0.25 or more ahead of ours: the other candidates for Practical. */
  ahead?: string[];
}

/** The engine's moves that are `NEAR_CP` or more ahead of ours (scores in centipawns from our side), best first: what Practical is asked about beside our move. */
export function movesAhead(oursCp: number, top: readonly { san: string; cp: number }[]): string[] {
  return top.filter((t) => t.cp - oursCp >= NEAR_CP).map((t) => t.san);
}

/** One position of a scripts/practical.ts report, as far as the judge reads it. */
export interface PracticalPosition {
  line: string;
  candidates: { san: string; state?: string; value?: number; games?: number }[];
}

export interface PracticalGap {
  /** The line up to our move. */
  line: string;
  ours: string;
  value: number;
  /** The best of the other candidates the run was asked about. */
  other: string;
  otherValue: number;
  /** Ours minus the best other, in points. */
  gap: number;
}

export interface JudgeRow {
  /** The line up to the reply. */
  path: string[];
  line: string;
  share: number;
  reachAll: number;
  common: boolean;
  owner: boolean;
  single: boolean;
  /**
   * `drilled`: the reply is in the chapter. `not there`: the inventory has it and the chapter
   * given doesn't (an inventory of another version). `not in the chapter`: a reply of 10% or more
   * at a drilled position that the study has nowhere: judged by the guide alone, to be measured.
   */
  stand: 'drilled' | 'not there' | 'not in the chapter';
  hardest?: MoveRow;
  /** By the letter: this reply alone. Undefined when the measure has no row for it and it is not common. */
  verdict?: string;
  /** Whether the letter would drill it. */
  drill: boolean;
  /** The topmost reply above it that the judge makes a clickable line: by the top-down reading this one rides in that line. */
  under?: string;
  /** How many replies below it the letter would drill, when it is itself a clickable line. */
  carries: number;
  /** Our first move after it, when the screen has it 0.25 or more behind and the branch is about to become a clickable line. */
  test?: { ours: string; behind: number; against: string[] };
  practical: PracticalGap[];
}

export interface JudgeIn {
  inv: Inventory;
  /** The measure's hardest of our next three moves, by the reply's path joined with spaces. */
  hardest: ReadonlyMap<string, MoveRow>;
  /** Whether the chapter has the line. */
  has(path: readonly string[]): boolean;
  /** The chapter's first move after a line (SANs as written or as the chapter has them), when it has the line and a move below it. */
  next(path: readonly string[]): string | undefined;
  lineOf(path: readonly string[]): string;
  screen?: readonly ScreenRow[];
  practical?: readonly PracticalPosition[];
}

/** The guide alone, for a reply the measure has no line for. */
export function guideVerdict(reach: number, share: number): string {
  if (reach >= GUIDE_REACH && share >= GUIDE_SHARE) return 'drill: common';
  if (reach >= MID_REACH) return 'to measure: drilled if hard or mid';
  if (reach >= HARD_REACH) return 'to measure: drilled if hard';
  return 'clickable';
}

const bare = (s: string) => s.replace(/[+#!?]/g, '');

/** Practical's gap for our move at one position of a report: ours against the best other candidate asked. */
export function practicalGap(p: PracticalPosition, ours: string, line: string): PracticalGap | undefined {
  const valued = p.candidates.filter((c) => typeof c.value === 'number' && (c.state === undefined || c.state === 'value'));
  const mine = valued.find((c) => bare(c.san) === bare(ours));
  const others = valued.filter((c) => c !== mine);
  if (!mine || !others.length) return undefined;
  const best = others.reduce((a, b) => (b.value! > a.value! ? b : a));
  return { line, ours: mine.san, value: mine.value!, other: best.san, otherValue: best.value!, gap: mine.value! - best.value! };
}

/** Every reply of the inventory judged, in the inventory's order, and after them the replies of 10% or more the study doesn't have. */
export function judgeRows(o: JudgeIn): JudgeRow[] {
  const rows: JudgeRow[] = [];
  for (const r of o.inv.rows) {
    for (const x of r.replies) {
      const path = [...r.path, x.san];
      const h = o.hardest.get(path.join(' '));
      const v = h ? verdict(x.reachAll, x.share, h.cls) : x.common ? 'drill: common' : undefined;
      rows.push({ path, line: o.lineOf(path), share: x.share, reachAll: x.reachAll, common: x.common, owner: x.owner, single: x.single, stand: o.has(path) ? 'drilled' : 'not there', ...(h ? { hardest: h } : {}), ...(v ? { verdict: v } : {}), drill: v !== undefined && v !== 'clickable', carries: 0, practical: [] });
    }
    for (const m of r.uncovered) {
      if (m.share < GUIDE_SHARE || m.elsewhere) continue;
      const path = [...r.path, m.san];
      const reach = r.reachAll * m.share;
      const v = guideVerdict(reach, m.share);
      rows.push({ path, line: o.lineOf(path), share: m.share, reachAll: reach, common: v === 'drill: common', owner: false, single: false, stand: 'not in the chapter', verdict: v, drill: v === 'drill: common', carries: 0, practical: [] });
    }
  }
  // Top down: the topmost reply above a row that is itself a clickable line.
  const byPath = new Map(rows.map((r) => [r.path.join(' '), r]));
  for (const r of rows) {
    for (let k = 1; k < r.path.length; k++) {
      const above = byPath.get(r.path.slice(0, k).join(' '));
      if (!above || above.verdict !== 'clickable') continue;
      r.under = above.line;
      if (r.drill) above.carries++;
      break;
    }
  }
  const asked = (o.practical ?? []).map((p) => ({ p, sans: sansOf(p.line) }));
  for (const r of rows) {
    // Practical on our first move after the reply, and on the hardest of our next three.
    const hard = r.hardest?.path.slice(0, -1);
    for (const { p, sans } of asked) {
      const first = sans.length === r.path.length && r.path.every((x, i) => bare(x) === bare(sans[i]!));
      const hardest = hard !== undefined && sans.length === hard.length && hard.every((x, i) => bare(x) === bare(sans[i]!));
      if (!first && !hardest) continue;
      const ours = o.next(sans);
      const gap = ours === undefined ? undefined : practicalGap(p, ours, o.lineOf(sans));
      if (gap) r.practical.push(gap);
    }
    // The first move of ours in a branch that is about to become a clickable line.
    const first = o.next(r.path);
    if (first !== undefined && o.screen && r.verdict === 'clickable' && r.under === undefined) {
      const seen = o.screen.find((x) => x.line === o.lineOf([...r.path, first]));
      if (seen && seen.behind * 100 >= NEAR_CP - 1e-9) r.test = { ours: first, behind: seen.behind, against: seen.ahead?.length ? seen.ahead : [(seen.top[0] ?? '').split(' ')[0] ?? ''] };
    }
  }
  return rows;
}

const pct = (x: number) => (Number.isNaN(x) ? '  ?' : (100 * x).toFixed(0).padStart(3));

/** One row as a line of text, and under it what the readings, the screen and Practical add. */
export function judgeRowText(r: JudgeRow): string {
  const h = r.hardest;
  const tags = `${r.common ? 'C' : ' '}${r.owner ? 'O' : ' '}${r.single ? 'S' : ' '}`;
  const out = [`${(h?.cls ?? '?').padEnd(4)} ${(h ? h.expLoss.toFixed(1) : '?').padStart(5)} | ${r.stand.padEnd(18)} | ${tags} ${pct(r.share)}% ${oneIn(r.reachAll).padStart(13)} | ${(r.verdict ?? 'not measured').padEnd(34)} | ${r.line}${h ? ` | hardest ${h.path.at(-1)} (found by ${(100 * h.pFind).toFixed(0)}%)` : ''}`];
  if (r.drill && r.under) out.push(`        UNDER A CLICKABLE: by the letter this is drilled; top down it rides in the clickable line at ${r.under}`);
  if (r.carries) out.push(`        CARRIES ${r.carries}: by the letter ${r.carries === 1 ? 'a reply' : `${r.carries} replies`} below would be drilled, and this one with ${r.carries === 1 ? 'it' : 'them'}; top down all of it is one clickable line`);
  if (r.stand === 'not in the chapter') out.push(`        NOT IN THE CHAPTER: before it is added anywhere, audit.ts difficulty --moves "${r.line} <our move>" and judge it like any other reply`);
  if (r.test) out.push(`        TEST FIRST: ${r.test.ours} is ${r.test.behind.toFixed(2)} behind ${r.test.against[0]} at the screen: to Practical against ${r.test.against.join(' and ')} before this branch becomes a clickable line`);
  for (const g of r.practical) {
    const judgement = g.gap >= PRACTICAL_JUDGEMENT && h !== undefined && h.cls !== 'hard';
    out.push(`        Practical: ${g.ours} ${g.value.toFixed(1)} against ${g.other} ${g.otherValue.toFixed(1)} (${g.gap >= 0 ? '+' : ''}${g.gap.toFixed(1)}) at ${g.line}${judgement ? ` | A JUDGEMENT whatever the class: ${PRACTICAL_JUDGEMENT} or more above every other move asked` : ''}`);
  }
  return out.join('\n');
}

/* ------------------------------------------------------------------ a closed subtree judged again */

/** A removal a review list still holds: the reply taken away, as the line up to it, with the session's words on it. */
export interface Removal {
  list: string;
  path: string[];
  text?: string;
}

export interface RejudgedReply {
  row: JudgeRow;
  /** The topmost reply above it that is in the same list: it would come back with that one. */
  below?: string;
  /** What the batch said when it took it out, when a review list still holds the removal: of this reply, or of the part it stood in. */
  words?: { list: string; text: string; of: string };
}

export interface Rejudged {
  /** Replies drilled in the subtree before its batch. */
  replies: number;
  /** Those of them with no measure: the line ends at once in a "transposes to" note, and the reply is judged where its position continues. */
  unmeasured: number;
  /** Those the judge would drill today, by the letter. */
  drills: number;
  /** Of those, the ones not drilled now, in the tree's order. */
  missing: RejudgedReply[];
  /** The other way: replies drilled now that the judge makes a clickable line. A number only: the owner's own lines and his decisions are among them. */
  otherWay: number;
  /** Replies drilled in the subtree now. */
  now: number;
}

/**
 * A subtree as it stood before its batch, judged by today's rules and compared with the chapter
 * now (§5.221): until 2026-11-28 the inventory counted a position's reach over one chapter's
 * drilled move orders only, so replies were cut as rare that are common by today's count.
 * `before` and `now` are the judge's rows for the two versions; `drilledNow` says whether the
 * study still continues after a reply, by any move order.
 */
export function rejudged(o: { before: readonly JudgeRow[]; now: readonly JudgeRow[]; drilledNow(path: readonly string[]): boolean; removals?: readonly Removal[]; lineOf(path: readonly string[]): string }): Rejudged {
  const were = o.before.filter((r) => r.stand !== 'not in the chapter');
  const drills = were.filter((r) => r.drill);
  const gone = drills.filter((r) => !o.drilledNow(r.path));
  const starts = (path: readonly string[], head: readonly string[]) => head.length <= path.length && head.every((s, i) => path[i] === s);
  const missing = gone.map((row): RejudgedReply => {
    const above = gone.filter((g) => g !== row && g.path.length < row.path.length && starts(row.path, g.path)).sort((a, b) => a.path.length - b.path.length)[0];
    // The removal of the reply itself, or else the deepest removed part it stood in.
    const held = (o.removals ?? []).filter((x) => x.text && starts(row.path, x.path)).sort((a, b) => b.path.length - a.path.length)[0];
    return { row, ...(above ? { below: above.line } : {}), ...(held ? { words: { list: held.list, text: held.text!, of: o.lineOf(held.path) } } : {}) };
  });
  const drilledRows = o.now.filter((r) => r.stand === 'drilled');
  return { replies: were.length, unmeasured: were.filter((r) => !r.hardest).length, drills: drills.length, missing, otherWay: drilledRows.filter((r) => r.verdict === 'clickable').length, now: drilledRows.length };
}

/** One reply of the list as the owner reads it: the full line, its share and reach today, the class, the hardest of our next moves. */
export function rejudgedText(m: RejudgedReply): string {
  const r = m.row;
  const h = r.hardest;
  const measure = h ? `${h.cls} (expected loss ${h.expLoss.toFixed(1)}); the hardest of our next moves is ${h.line || h.path.at(-1)}, found by ${(100 * h.pFind).toFixed(0)}% of 2000 players` : 'not measured: the line ends in a "transposes to" note there';
  const out = [`${r.line} (${(100 * r.share).toFixed(0)}%, ${oneIn(r.reachAll)}): ${r.verdict ?? 'not measured'}; ${measure}`];
  if (r.under) out.push(`   top down it rides in the clickable line at ${r.under}: drilled by the letter only`);
  if (m.below) out.push(`   below ${m.below}, which is in this list too`);
  if (m.words) out.push(`   the batch's words${m.words.of === r.line ? '' : ` (on ${m.words.of}, the part it stood in)`}, list ${m.words.list}: ${m.words.text}`);
  return out.join('\n');
}
