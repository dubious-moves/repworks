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
import type { Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { playedLines } from '../../src/core/repertoire/lines.ts';
import type { Origin } from './commentlines.ts';
import { oneIn, type Inventory, type Row } from './inventory.ts';
import { singlesText, type SinglesAt } from './singles.ts';
import { sansOf } from './study.ts';
import type { Chapter } from '../../src/core/study/model.ts';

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
   * given doesn't (an inventory of another version). `not in the chapter`: a reply reached 1 in
   * 20,000 games or more (by its own reach, §5.228; 10% at the position before) at a drilled
   * position, or at a line's last move, that the study has nowhere (in no comment line either):
   * judged by the guide alone, to be measured. `in a comment`: the reply stands only
   * in a comment, as a clickable line (or inside one), and is judged as a drilled one is
   * (commentlines.ts, PLAN.md §5.226).
   */
  stand: 'drilled' | 'not there' | 'not in the chapter' | 'in a comment';
  /** For a reply in a comment: the commented move and the line as written. */
  comment?: Origin;
  /** For a reply not in the chapter: it is played at a line's last move. */
  end?: true;
  /** What audit.ts clickables says of the line it stands in, in a word (UNLIKELY, CRITICAL, ABSENT, ok), when its file was given. */
  clickables?: string;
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
  /** The inventory's replies in comments and line ends (`Inventory.comments`); their hardest moves are in `hardest` too. */
  comments?: readonly Row[];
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

/**
 * The bar for a reply the study has nowhere to be listed as `not in the chapter` (§5.228): its own
 * reach, 1 in 20,000 games or more (the lowest reach at which the measure drills a reply), whatever
 * its share at the position. Until 2026-11-29 it was 10% at the position everywhere, and the
 * comparison of two prepared batches found replies of 7.1% and 9.6% at common positions that no
 * one measured. The inventory lists the replies of 2% or more; that floor stays.
 */
export const NOT_IN_CHAPTER_REACH = HARD_REACH;

/**
 * Every reply of the inventory judged, in the inventory's order, with the replies reached 1 in
 * 20,000 or more that the study doesn't have; then the replies in comments, judged the same way,
 * and those reached as often at a line's last move that no comment line has.
 */
export function judgeRows(o: JudgeIn): JudgeRow[] {
  const rows: JudgeRow[] = [];
  const inComments = new Set((o.comments ?? []).flatMap((r) => r.replies.map((x) => [...r.path, x.san].join(' '))));
  for (const r of o.inv.rows) {
    for (const x of r.replies) {
      const path = [...r.path, x.san];
      const h = o.hardest.get(path.join(' '));
      const v = h ? verdict(x.reachAll, x.share, h.cls) : x.common ? 'drill: common' : undefined;
      rows.push({ path, line: o.lineOf(path), share: x.share, reachAll: x.reachAll, common: x.common, owner: x.owner, single: x.single, stand: o.has(path) ? 'drilled' : 'not there', ...(h ? { hardest: h } : {}), ...(v ? { verdict: v } : {}), drill: v !== undefined && v !== 'clickable', carries: 0, practical: [] });
    }
    for (const m of r.uncovered) {
      const reach = r.reachAll * m.share;
      if (!(reach >= NOT_IN_CHAPTER_REACH) || m.elsewhere || inComments.has([...r.path, m.san].join(' '))) continue;
      const path = [...r.path, m.san];
      const v = guideVerdict(reach, m.share);
      rows.push({ path, line: o.lineOf(path), share: m.share, reachAll: reach, common: v === 'drill: common', owner: false, single: false, stand: 'not in the chapter', verdict: v, drill: v === 'drill: common', carries: 0, practical: [] });
    }
  }
  for (const r of o.comments ?? []) {
    for (const x of r.replies) {
      const path = [...r.path, x.san];
      const h = o.hardest.get(path.join(' '));
      const v = h ? verdict(x.reachAll, x.share, h.cls) : x.common ? 'drill: common' : undefined;
      rows.push({ path, line: o.lineOf(path), share: x.share, reachAll: x.reachAll, common: x.common, owner: x.owner, single: x.single, stand: 'in a comment', ...(x.inComment ? { comment: x.inComment } : {}), ...(h ? { hardest: h } : {}), ...(v ? { verdict: v } : {}), drill: v !== undefined && v !== 'clickable', carries: 0, practical: [] });
    }
    if (!r.end) continue;
    for (const m of r.uncovered) {
      const reach = r.reachAll * m.share;
      if (!(reach >= NOT_IN_CHAPTER_REACH) || m.elsewhere) continue;
      const path = [...r.path, m.san];
      const v = guideVerdict(reach, m.share);
      rows.push({ path, line: o.lineOf(path), share: m.share, reachAll: reach, common: v === 'drill: common', owner: false, single: false, stand: 'not in the chapter', end: true, verdict: v, drill: v === 'drill: common', carries: 0, practical: [] });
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
  if (r.comment) out.push(`        IN A COMMENT on ${r.comment.line}: ${r.comment.text.replace(/\s*\n\s*/g, ' ')}${r.clickables ? ` (clickables: ${r.clickables})` : ''}`);
  if (r.stand === 'not in the chapter') out.push(`        NOT IN THE CHAPTER (${(100 * r.share).toFixed(1)}% at its position)${r.end ? ", at the line's last move and in no comment line" : ''}: before it is added anywhere, audit.ts difficulty --moves "${r.line} <our move>" and judge it like any other reply${r.clickables ? ` (clickables: ${r.clickables})` : ''}`);
  if (r.test) out.push(`        TEST FIRST: ${r.test.ours} is ${r.test.behind.toFixed(2)} behind ${r.test.against[0]} at the screen: to Practical against ${r.test.against.join(' and ')} before this branch becomes a clickable line`);
  for (const g of r.practical) {
    const judgement = g.gap >= PRACTICAL_JUDGEMENT && h !== undefined && h.cls !== 'hard';
    out.push(`        Practical: ${g.ours} ${g.value.toFixed(1)} against ${g.other} ${g.otherValue.toFixed(1)} (${g.gap >= 0 ? '+' : ''}${g.gap.toFixed(1)}) at ${g.line}${judgement ? ` | A JUDGEMENT whatever the class: ${PRACTICAL_JUDGEMENT} or more above every other move asked` : ''}`);
  }
  return out.join('\n');
}

/* ------------------------------------------------------------------ the judge as a check of a batch's result */

/**
 * `audit.ts judge --check` (§5.228): the judge on a batch's result, as a check with targets. The
 * comparison of two prepared batches (2026-11-29) found that one side never ran the judge on its own
 * result, and one command would have named five of its differences. A miss:
 * - a reply in a comment that the judge would drill (target 0). A common reply under a reply that
 *   is itself a clickable line is the top-down reading's while the owner has not chosen (rules.md
 *   section 3); a hard or mid one is drilled under both readings, so it counts either way;
 * - a reply the study has nowhere that the guide calls common (target 0);
 * - a position with three or more single-move branches (target 0).
 * To say why in the batch's report, not a miss: a reply not in the chapter that the measure would
 * drill if hard or mid (measured? the note gives its numbers), a drilled reply the measure makes a
 * clickable line (a cut it asks for: made, or the reason said; the owner's own lines and replies
 * under a clickable are left out), and a position with two single-move branches.
 */
export interface JudgeCheck {
  inComment: JudgeRow[];
  notInChapter: JudgeRow[];
  findings: SinglesAt[];
  toMeasure: JudgeRow[];
  cuts: JudgeRow[];
  pairs: SinglesAt[];
  ok: boolean;
}

export function judgeCheck(rows: readonly JudgeRow[], singles: readonly SinglesAt[]): JudgeCheck {
  const inComment = rows.filter((r) => r.stand === 'in a comment' && r.drill && (!r.under || r.verdict !== 'drill: common'));
  const notInChapter = rows.filter((r) => r.stand === 'not in the chapter' && r.verdict === 'drill: common');
  const findings = singles.filter((s) => s.kind === 'FINDING');
  const toMeasure = rows.filter((r) => r.stand === 'not in the chapter' && r.verdict !== 'drill: common' && r.verdict !== 'clickable');
  const cuts = rows.filter((r) => r.stand === 'drilled' && r.verdict === 'clickable' && !r.owner && !r.under);
  const pairs = singles.filter((s) => s.kind === 'JUDGEMENT');
  return { inComment, notInChapter, findings, toMeasure, cuts, pairs, ok: inComment.length + notInChapter.length + findings.length === 0 };
}

export function judgeCheckText(c: JudgeCheck, chapter: Chapter): string {
  const out: string[] = [];
  const row = (r: JudgeRow) => `        ${r.line} (${(100 * r.share).toFixed(1)}%, ${oneIn(r.reachAll)}): ${r.verdict ?? 'not measured'}${r.hardest ? `; ${r.hardest.cls}, expected loss ${r.hardest.expLoss.toFixed(1)}` : ''}${r.comment ? `; in the comment on ${r.comment.line}` : ''}`;
  const part = (miss: boolean, name: string, target: string, list: readonly string[]) => {
    out.push(`${miss ? (list.length ? 'MISS' : 'ok  ') : 'SAY '}  ${name}: ${list.length}${target}`);
    for (const x of list) out.push(x);
  };
  out.push('== the judge as a check of the result (judge --check):');
  part(true, 'replies in a comment the judge would drill', ' (target 0; a hard or mid one under a clickable line counts: drilled under both readings)', c.inComment.map(row));
  part(true, 'replies not in the chapter the guide calls common', ' (target 0)', c.notInChapter.map(row));
  part(true, 'positions with three or more single-move branches', ' (target 0)', c.findings.map((s) => `        ${singlesText(s, chapter)}`));
  part(false, 'replies not in the chapter to measure (drilled if hard or mid)', ': the report gives each one its numbers, or it is measured now', c.toMeasure.map(row));
  part(false, 'drilled replies the measure makes a clickable line', ': a cut it asks for, made or the reason said in the report (his own lines left out)', c.cuts.map(row));
  part(false, 'positions with two single-move branches', ': a judgement, each named in the report with its reason', c.pairs.map((s) => `        ${singlesText(s, chapter)}`));
  out.push(c.ok ? 'Every target of the judge is met.' : 'The judge MISSED a target: drill what it names, or explain each one to the owner in the report and the list ("look first").');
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
  /** It stands in a comment of the chapter now, as a clickable line (or inside one): where. */
  comment?: Origin;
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
  /**
   * The replies that stand only in the chapter's comments now (PLAN.md §5.226), how many, and
   * those the judge would drill that the study does not continue after (by any move order), not
   * already in `missing`, in the tree's order. Undefined when the judge's rows have none (made
   * without the comments).
   */
  inComments?: { replies: number; drills: RejudgedReply[] };
  /** Replies in a comment before the batch that the judge would drill and that are neither drilled nor in a comment now (with `withComments` only). */
  goneFromComments?: RejudgedReply[];
}

/**
 * A subtree as it stood before its batch, judged by today's rules and compared with the chapter
 * now (§5.221): until 2026-11-28 the inventory counted a position's reach over one chapter's
 * drilled move orders only, so replies were cut as rare that are common by today's count.
 * `before` and `now` are the judge's rows for the two versions; `drilledNow` says whether the
 * study still continues after a reply, by any move order.
 */
export function rejudged(o: { before: readonly JudgeRow[]; now: readonly JudgeRow[]; drilledNow(path: readonly string[]): boolean; removals?: readonly Removal[]; lineOf(path: readonly string[]): string; withComments?: boolean }): Rejudged {
  const inCommentNow = new Map(o.now.filter((r) => r.stand === 'in a comment' && r.comment).map((r) => [r.path.join(' '), r.comment!]));
  const were = o.before.filter((r) => r.stand === 'drilled' || r.stand === 'not there');
  const drills = were.filter((r) => r.drill);
  const gone = drills.filter((r) => !o.drilledNow(r.path));
  const starts = (path: readonly string[], head: readonly string[]) => head.length <= path.length && head.every((s, i) => path[i] === s);
  const missing = gone.map((row): RejudgedReply => {
    const above = gone.filter((g) => g !== row && g.path.length < row.path.length && starts(row.path, g.path)).sort((a, b) => a.path.length - b.path.length)[0];
    // The removal of the reply itself, or else the deepest removed part it stood in.
    const held = (o.removals ?? []).filter((x) => x.text && starts(row.path, x.path)).sort((a, b) => b.path.length - a.path.length)[0];
    const comment = inCommentNow.get(row.path.join(' '));
    return { row, ...(above ? { below: above.line } : {}), ...(held ? { words: { list: held.list, text: held.text!, of: o.lineOf(held.path) } } : {}), ...(comment ? { comment } : {}) };
  });
  const drilledRows = o.now.filter((r) => r.stand === 'drilled');
  const listed = new Set(missing.map((m) => m.row.path.join(' ')));
  const commentRows = o.now.filter((r) => r.stand === 'in a comment');
  const inComments = o.withComments
    ? { replies: commentRows.length, drills: commentRows.filter((r) => r.drill && !listed.has(r.path.join(' ')) && !o.drilledNow(r.path)).map((row): RejudgedReply => ({ row, ...(row.comment ? { comment: row.comment } : {}) })) }
    : undefined;
  const lost = o.withComments ? o.before.filter((r) => r.stand === 'in a comment' && r.drill && !inCommentNow.has(r.path.join(' ')) && !o.drilledNow(r.path)).map((row): RejudgedReply => ({ row })) : [];
  return { replies: were.length, unmeasured: were.filter((r) => !r.hardest).length, drills: drills.length, missing, otherWay: drilledRows.filter((r) => r.verdict === 'clickable').length, now: drilledRows.length, ...(inComments ? { inComments } : {}), ...(lost.length ? { goneFromComments: lost } : {}) };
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
  if (m.comment) out.push(`   IN A COMMENT today, on ${m.comment.line}: ${m.comment.text.replace(/\s*\n\s*/g, ' ')}`);
  return out.join('\n');
}

/* ------------------------------------------------------------------ the judge and clickables on one line */

/**
 * Where a comment's lines stand in the chapter: per line (by its index in the comment), the moves
 * from the chapter's start to its first move (`start`) and to its last (`path`). `at` is the
 * commented move's path, `after` and `before` the positions after and before it.
 */
export interface LinePlace {
  index: number;
  start: string[];
  path: string[];
}

export function linePlaces(text: string, at: readonly string[], after: Position, before: Position | undefined): LinePlace[] {
  const fen = (p: Position) => makeFen(p.toSetup());
  return playedLines(text, after, before).flatMap((p, index) => {
    if (!p.placed || !p.positions.length) return [];
    const outer = p.lead?.positions[0] ?? p.positions[0]!;
    const start = [...(fen(outer) === fen(after) ? at : at.slice(0, -1)), ...(p.lead?.sans ?? [])];
    return [{ index, start, path: [...start, ...p.sans] }];
  });
}

/** Whether a reply (its path) is one of the opponent's moves a line shows. */
const inLine = (place: LinePlace, reply: readonly string[]) => reply.length > place.start.length && reply.length <= place.path.length && reply.every((s, i) => place.path[i] === s);

/** A comment as audit.ts clickables checked it, as far as the judge reads it: where it is, its lines' places, its findings. */
export interface CheckedComment {
  at: string[];
  places: readonly LinePlace[];
  findings: readonly { kind: string; line?: number; san?: string }[];
}

/**
 * The judge's rows with what audit.ts clickables says of the line each stands in, in a word: for a
 * reply in a comment, UNLIKELY or CRITICAL (the line's first move is under 5% likely) or NOT KNOWN,
 * else "ok"; for a reply of 10% or more at a line's last move that no line has, ABSENT when
 * clickables says so. Two tools, one line: whether it is shown at all is clickables', whether it is
 * drilled instead the judge's.
 */
export function nameClickables(rows: JudgeRow[], comments: readonly CheckedComment[]): void {
  for (const r of rows) {
    if (r.stand === 'in a comment') {
      const words = new Set<string>();
      for (const c of comments) {
        for (const p of c.places) {
          if (!inLine(p, r.path)) continue;
          const kinds = c.findings.filter((f) => f.line === p.index && ['UNLIKELY', 'CRITICAL', 'NOT KNOWN'].includes(f.kind)).map((f) => f.kind);
          words.add(kinds.length ? [...new Set(kinds)].join(' ') : 'ok');
        }
      }
      if (words.size) r.clickables = [...words].join(', ');
    } else if (r.stand === 'not in the chapter' && r.end) {
      const at = r.path.slice(0, -1).join(' ');
      const san = r.path.at(-1);
      if (comments.some((c) => c.at.join(' ') === at && c.findings.some((f) => f.kind === 'ABSENT' && f.san === san))) r.clickables = 'ABSENT';
    }
  }
}

/**
 * What the judge says of a comment's line, in a word, for audit.ts clickables: DRILL when it would
 * drill a reply the line shows, "clickable (top down)" when it would only by the letter (every such
 * reply sits under one the judge makes a clickable line), else "clickable"; undefined when it has no
 * row for one.
 */
export function judgeWord(rows: readonly JudgeRow[], place: LinePlace): string | undefined {
  const mine = rows.filter((r) => r.stand === 'in a comment' && inLine(place, r.path));
  if (!mine.length) return undefined;
  const drilled = mine.filter((r) => r.drill);
  return drilled.some((r) => !r.under) ? 'DRILL' : drilled.length ? 'clickable (top down)' : 'clickable';
}
