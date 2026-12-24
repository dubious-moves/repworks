// What the guide and the difficulty measure say about each reply of a subtree, side by side
// (PLAN.md §5.219, §5.221): `audit.ts judge` prints it, `audit.ts rejudge` compares it with the
// chapter as it stands. A suggestion, never a verdict: sharp lines, key ideas and the owner's own
// lines are judged by hand. Pure: the inventory, the measure's rows, the screen's rows and
// Practical's reports come in.
//
// Top down (the owner, 2026-11-30; the tool since PLAN.md §5.242): "A reply that is a clickable line
// carries what is below it: the replies under it are part of that line and are not judged one by one,
// however common one of them is by its own share and reach. As always, a continuation that is sharp,
// hard to find or a key idea is drilled, and then the line up to it is too." A reply the guide alone
// drills under a clickable line rides in it; one the measure drills (hard or mid at its bar, or unclear
// on the measure) stays drilled, and so does every reply above it on its line. Until §5.242 the two
// readings differing made both replies unclear, so drilled.
import { GUIDE_REACH, GUIDE_SHARE, HARD, HARD_REACH, HARD_REACH_BEFORE, lowestBar, MID, MID_REACH, PRACTICAL_REACH, verdict, type Class, type MoveRow } from './difficulty.ts';
import type { BeyondReply, Met } from './beyond.ts';
import type { Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { playedLines } from '../../src/core/repertoire/lines.ts';
import type { Origin } from './commentlines.ts';
import { oneIn, type Inventory, type Row } from './inventory.ts';
import { SINGLES_FINDING, singlesText, type SinglesAt } from './singles.ts';
import { nodeAtSans, sansOf } from './study.ts';
import type { Chapter } from '../../src/core/study/model.ts';
import { WON_CP } from './engine.ts';
import { markFor, UNLIKELY } from './clickables.ts';
import { notesUnder } from './notes.ts';
import { SACRIFICE_POINTS } from './sacrifice.ts';
import { practicalValued } from '../../src/core/explorer/search.ts';

/** The screen's marks (audit.ts screen): ours 0.50 or more behind the engine's best is a FLAG, 0.25 to 0.50 NEAR. */
export const FLAG_CP = 50;
export const NEAR_CP = 25;
/** Beyond this for either move (pawns, either way) a flag wants a deeper search before Practical: a million nodes misjudge won positions. */
export const DECIDED_CP = 150;
/**
 * Practical's value this far above every other candidate makes a move a judgement whatever its class, where the move is met
 * 1 in 5,000 games or more (`PRACTICAL_REACH`); met more rarely it moves nothing either way, and where the line ends is a
 * session's judgement (the owner, 2026-12-22; §5.313).
 */
export const PRACTICAL_JUDGEMENT = 5;
/**
 * What makes a drill-or-clickable decision unclear, so that it is drilled with no round spent on it
 * (PLAN.md §5.231): the hardest of our next three moves within 1 of a class limit (3 or 5) where
 * that class would drill the reply; a reach within a quarter under the guide's 1 in 2,000, or a share
 * within 2 points under the guide's 10% (the mid and hard bars are strict since 2026-12-01, §5.241:
 * a move of ours met more rarely than its bar makes no reply unclear); Practical rating our move 5 or
 * more above every other asked where the measure calls it easy or mid (`practicalKeeps`). The two readings of the guide
 * differing was a cause from §5.231 to §5.242: top down holds since (`topDown`).
 */
export const UNCLEAR_LOSS = 1;
export const UNCLEAR_REACH = 0.75;
export const UNCLEAR_SHARE = 0.08;

/**
 * The width rule (the owner, 2026-11-30, after the first pass 2 batch tripled "Jobava: 2...c5": "it's
 * definitely too 'wide' drilling 2-4% variations in an already rare sideline"; rules.md section 3,
 * PLAN.md §5.238). A reply played under `narrow`% at its position is never drilled for difficulty
 * alone (the measure's hard or mid at its reach, or unclear, so drilled): it is a clickable line that
 * shows our move. One of `narrow`% to under `wide`% is drilled for difficulty only where its position
 * is reached 1 in `oneIn` games or more (all orders). One of `wide`% or more is judged as before, and
 * so is a common reply whatever its share. Read top down: what stands below a reply the rule makes a
 * clickable line goes into that line with it. Kept whatever it says: his own lines (the inventory's
 * O), his exceptions, and the lines he names in `keep` (a reply or a move of ours, and everything
 * below it), with the replies above them that carry them. The numbers are the study's (audit.json
 * `width`), these when absent.
 */
export interface WidthRule {
  /** Percent. */
  narrow: number;
  /** Percent. */
  wide: number;
  /** The reach bar for a reply from `narrow` to under `wide`, as 1 in this many games. */
  oneIn: number;
  /**
   * The floor by reach (PLAN.md §5.239): a reply reached 1 in `floor` games or more is never narrow by
   * the rule, whatever its share (2... g6 at 1. Nc3 d5 2. d4 is 1.0% there and reached 1 in 376): judged
   * as before the rule. Absent: no floor (the rule as the owner set it on 2026-11-30).
   */
  floor?: number;
  /** Lines from move 1 he keeps drilled (audit.json `width.keep`). */
  keep?: readonly string[];
  /** His exceptions (audit.json `exceptions`): his decision on the reply stands. */
  exceptions?: readonly string[];
}
/**
 * What the limits on rarity and width do (PLAN.md §5.316): the hard bar, the mid bar and the width rule. `inform` (the
 * owner, 2026-12-23: the remaining fixed limits only inform and no longer decide): each is a number on the row; a reply
 * only such a limit speaks against stands as it is, drilled or not, as A SESSION'S CALL, and none is a cut. `decide`: as
 * from 2026-11-30 until then, for a study whose audit.json says so (`"limits": "decide"`).
 */
export type Limits = 'inform' | 'decide';
export const WIDTH_DEFAULT: WidthRule = { narrow: 5, wide: 10, oneIn: 5000 };

/** The rule's numbers in words, for a command's head. */
export const widthWords = (w: WidthRule): string => `a reply under ${w.narrow}% at its position is never drilled for difficulty alone; ${w.narrow}% to under ${w.wide}% only where reached ${oneIn(1 / w.oneIn)} or more; ${w.wide}% or more as before${w.floor ? `; none is narrow that is reached ${oneIn(1 / w.floor)} or more (the floor)` : ''}`;

/** Why the width rule would make a reply a clickable line without its floor (its share and reach), or undefined. */
function narrowBy(share: number, reach: number, w: WidthRule): string | undefined {
  if (!(share >= 0)) return undefined;
  const at = `${(100 * share).toFixed(1)}% at its position`;
  if (share < w.narrow / 100) return `narrow, ${at}`;
  if (share < w.wide / 100 && reach < 1 / w.oneIn) return `${at}, reached ${oneIn(reach)}, under ${oneIn(1 / w.oneIn)}`;
  return undefined;
}

/** Whether the floor keeps a reply out of the rule (§5.239): narrow by its share, reached 1 in `floor` or more. Said where it is used. */
export function widthFloor(share: number, reach: number, w: WidthRule): string | undefined {
  if (!w.floor || !(reach >= 1 / w.floor)) return undefined;
  const why = narrowBy(share, reach, w);
  return why ? `${why}, but reached ${oneIn(reach)}, at or above the floor of ${oneIn(1 / w.floor)}: not narrow (the width rule's floor)` : undefined;
}

/** Why the width rule makes a reply a clickable line (its share and reach), or undefined: a common reply, one wide enough, one of unknown share, one at or above the floor. */
export function widthReason(share: number, reach: number, w: WidthRule): string | undefined {
  if (w.floor && reach >= 1 / w.floor) return undefined;
  return narrowBy(share, reach, w);
}

/**
 * The width rule's word on a row (§5.238). `clickable`: the rule makes it a clickable line; `under`:
 * it stands below one, and rides in that line (`head`); `kept`: the rule would make it a clickable
 * line and it is kept (his own, or named). `was`: the judge drilled it (or, for a head, something
 * below it; or it was still to measure) before the rule, so the rule changed something here. `before`:
 * what the judge said without the rule.
 */
export interface WidthWord {
  kind: 'clickable' | 'under' | 'kept';
  text: string;
  head?: string;
  was: boolean;
  before?: string;
  /** For a head: how many replies below it the judge drilled before the rule. */
  rides?: number;
}

export type ScreenMark = 'FLAG' | 'NEAR' | 'WON' | '';
/**
 * The screen's mark for our move `behindCp` behind the engine's best. With `oursCp` (our move's own
 * score from our side) at WON_CP or more, a gap that would be a FLAG or NEAR is `WON` instead: no
 * finding, since the position stays won by a wide margin either way and at a million nodes two
 * winning moves are often apart by the search's noise (PLAN.md §5.230).
 */
export const screenMark = (behindCp: number, oursCp = -Infinity): ScreenMark => {
  const mark: ScreenMark = behindCp >= FLAG_CP ? 'FLAG' : behindCp >= NEAR_CP ? 'NEAR' : '';
  return mark && oursCp >= WON_CP ? 'WON' : mark;
};

/**
 * `lines --sf`'s word on a move of ours in a comment's line that is `gap` pawns behind the engine's best
 * (§5.236, §5.239), by the bands `lint` and `clickables` mark a move by (PLAN.md §5.310; `markFor` on the same
 * search): FLAG where the win% it gives up (`drop`) earns a mark, over 5. A move marked ?!, ? or ?? is shown as what
 * not to play, no flag; one that wins too (ours at WON_CP or more, from our side) is WON, no flag, as the screen has it.
 * Until then FLAG was 0.50 pawns behind, and a move 0.54 and 3.7 win% behind failed one tool unmarked and the
 * other marked (the batch simplify-bb4-2026-12-22, fault 3).
 */
export function behindText(san: string, mark: string, gap: number, bestSan: string, oursCp: number, drop: number): string {
  const needs = markFor(drop);
  if (gap < 0.3 && needs === '') return '';
  const by = `${drop.toFixed(1)} win%`;
  const tail = mark
    ? ` (${by}; marked ${mark}: shown as what not to play, no flag; its mark's strength is lint's MARK/CLAIM)`
    : needs === ''
      ? ` (${by}: no band gives it a mark, no flag)`
      : oursCp >= WON_CP ? ` WON (ours wins too, ${(oursCp / 100).toFixed(2)}: no flag)` : ` FLAG (${by}: ${needs} by the bands)`;
  return ` | ${san}${mark} is ${gap.toFixed(2)} behind ${bestSan}${tail}`;
}

/** What the screen prints under a WON row. */
export const WON_TEXT = `WON: not a finding. Ours wins too (${(WON_CP / 100).toFixed(2)} or more for us at this node count), and the gap between two winning moves at a million nodes is often the search's noise (2026-11-29: three such rows were level, or nearly, at depth 22). Look only if the choice matters (the system test, the move players find), and then with cv.ts engine --depth 22.`;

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
  /** FLAG, NEAR, WON or '' (absent in a file made before 2026-11-30). */
  mark?: ScreenMark;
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
  /** The position, as practical.ts writes it: a report keeps one entry a position, whichever move order asked first (§5.255). */
  fen?: string;
  /** `prepScore` (0 to 1, the side to move's) and `prior` as scripts/practical-lib.ts writes them. */
  candidates: { san: string; state?: string; value?: number; games?: number; prepScore?: number; prior?: number; unvalued?: number; depth?: number; complete?: boolean; stopped?: string; reason?: string }[];
  /** The local index the games came from (`local:<id>`); absent: Lichess's. */
  source?: string;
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
  /** The reach our move is met at: the reply's own, or for a move deeper down that of the reply just before it (§5.312). */
  met?: number;
}

/**
 * Whether Practical's word on our move drills a reply: PRACTICAL_JUDGEMENT or more above every other move asked, and the
 * move met 1 in 5,000 games or more (`PRACTICAL_REACH`, as a hard move is counted), or the reply drilled already. Met more
 * rarely it decides nothing (§5.313; the owner, 2026-12-22: "I'm not sure we should have a such "black and white" approach
 * to this"): what is drilled stays, what stands in a comment stays there, and the row names it as a session's call.
 */
export const practicalKeeps = (g: Pick<PracticalGap, 'gap' | 'met'>, r: Pick<JudgeRow, 'reachAll'> & Partial<Pick<JudgeRow, 'stand'>>): boolean => g.gap >= PRACTICAL_JUDGEMENT && ((g.met ?? r.reachAll) >= PRACTICAL_REACH || r.stand === 'drilled');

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
   * A drilled reply of his (`owner`), by what stands below it (the owner, 2026-12-01, §5.241): `deep`
   * with two or more of our moves drilled below it on some line, kept drilled whatever a bar or the
   * width rule says ("if I've made somewhat deep continuations, it's probably because I think that the
   * position deserves it"); `single` otherwise, judged as a session's reply is; `end` (§5.242): a single one
   * below a deeper line of his that the judge reads as a clickable line, so the end of that kept line, kept with
   * it. Absent for a reply not drilled: one of his there is kept as before.
   */
  his?: 'deep' | 'single' | 'end';
  /**
   * His moves are not absolute (the owner, 2026-12-06: "Don't treat any of "my moves" as absolute unless we've discussed
   * them"; PLAN.md §5.258): a drilled reply of his not discussed (`undiscussed`) is judged as a session's, his deeper line
   * no longer kept for being his, and a change to it is listed apart (HIS, NOT DISCUSSED) for his review list; one
   * discussed keeps the reading of §5.241 and §5.242, with where it was discussed (`discussed`). Neither is set when
   * the study reads his moves as absolute (audit.json's `his.absolute`).
   */
  undiscussed?: true;
  discussed?: string;
  /** He named it (audit.json `exceptions`, or `width.keep` at or above it): kept whatever the verdict. */
  named?: string;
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
  /** At or below a line of his work in progress (audit.json's untouched, PLAN.md §5.243): kept as it stands, counted by no check. */
  untouched?: string;
  /** For a reply in a comment: the commented move and the line as written. */
  comment?: Origin;
  /** For a reply not in the chapter: it is played at a line's last move. */
  end?: true;
  /** For a reply the walk past the study's moves found (beyond.ts): where it met it, and our move after it that it measured; `to`: our move reaches a position the study drills elsewhere (§5.239). */
  beyond?: { met: Met; ours?: string; none?: string; oursLine?: string; shown?: string; to?: string };
  /**
   * A reply not in the chapter that a sentence of the comment on our move before it shows, with our answer (§5.256: "7... Bxc3+
   * is met by 8. bxc3"): shown, as a clickable line would show it; listed apart by `judge --check`, not as a likely reply to show.
   */
  sentence?: { text: string; ours: string };
  /**
   * Its line ends in a "transposes to" note within its next three moves (§5.239). `to`: where the
   * position continues, and our moves there were measured as the line's next (PAST A NOTE). Without
   * `to`: not followed (ENDS IN A NOTE): the judge neither cuts it nor counts it, and says why.
   */
  note?: { lines: string[]; to?: string[]; why?: string };
  /**
   * The hardest of our next three moves that the reach where it is met leaves out (§5.230): a hard
   * move met less than 1 in 20,000 games, or a mid one less than 1 in 5,000, after a reply below this
   * one. It does not make this reply hard or mid; shown when it is harder than the one that counts.
   */
  rare?: { row: MoveRow; reach: number; after: string };
  /** Our next three moves after it with the reach each is met at (§5.239): the unclear test reads each, not the hardest alone. Absent: judged from the hardest map (a file made before). */
  next?: NextMove[];
  /** What audit.ts clickables says of the line it stands in, in a word (UNLIKELY, CRITICAL, ABSENT, ok), when its file was given. */
  clickables?: string;
  hardest?: MoveRow;
  /** By the letter: this reply alone. Undefined when the measure has no row for it and it is not common. */
  verdict?: string;
  /**
   * Whether it is drilled: the letter would drill it, or the decision is unclear (`unclear`), and
   * an unclear one is drilled (the owner, 2026-11-29: "lean toward having it drillable whenever the
   * decision is unclear"; PLAN.md §5.231).
   */
  drill: boolean;
  /** Why the decision is unclear, each in words with its numbers, on a row the letter alone would not drill. */
  unclear?: string[];
  /** Unclear with an easy answer (§5.240): why it is unclear; a clickable line, not drilled (UNCLEAR, EASY ANSWER). */
  easyUnclear?: string[];
  /** A hard move of ours met under the hard bar and at the bar before (1 in 20,000), on a reply not drilled (§5.240): in words. */
  belowBar?: string;
  /** Practical has our move 5 or more above every other one, met more rarely than 1 in 5,000, and nothing else settles the reply (§5.313): in words. It stands as it is; where the line ends is a session's judgement. */
  rarePractical?: string;
  /**
   * The limits inform (§5.316): a limit on rarity or width is all that speaks against drilling this reply; the limit with its
   * numbers, in words. It stands as it is: drilled stays drilled, a reply not drilled is not asked for. Never set where the
   * limits decide, nor on a reply kept anyway (his deeper line, one he named, one kept for a note).
   */
  limit?: string;
  /** Beside it, a fact for that judgement: the sacrifice or the hard decision among our next three moves, in words. */
  decision?: string;
  /** The topmost reply above it that the judge makes a clickable line (once the lines up to the drilled replies are drilled): this one is part of that line. */
  under?: string;
  /**
   * Top down (§5.242): a reply the guide alone would drill (common, or near the guide) that stands under a clickable
   * line rides in it, not drilled; `before`, what the judge said of it alone.
   */
  rides?: { head: string; before: string };
  /** How many replies below it stay drilled (the measure's, his, kept by a note) and so drill this one, a clickable line by itself (§5.242). */
  carries: number;
  /** Those replies, each with why it stays drilled: the line up to them is drilled too. */
  holds?: string[];
  /**
   * Kept whatever the measure says, with the reason (§5.242): its line ends in a "transposes to" note (cut, the line
   * it leads to would read rarer than it is), or a note of another move order leads into it (cut, that line would end
   * on the opponent's move and its note be dropped).
   */
  kept?: string;
  /**
   * The class comes from a move of ours that the walk chose (the engine's), not in the study (§5.242): the verdict
   * hangs on it, so it is settled at Practical before the round. The move's line.
   */
  walkMove?: string;
  /** Our first move after it, when the screen has it 0.25 or more behind and the branch is about to become a clickable line. */
  test?: { ours: string; behind: number; against: string[] };
  practical: PracticalGap[];
  /** The width rule's word (§5.238), where it applies. */
  width?: WidthWord;
  /** The width rule's floor kept this reply out of the rule (§5.239): narrow by its share, reached 1 in the floor or more. */
  floor?: string;
  /**
   * The judge drills it and our move after it was never set against others by Practical (§5.238):
   * a move the study does not have yet (the walk's, which is the engine's, or a comment line's).
   * Practical with named candidates before the ops are written.
   */
  noPractical?: string;
}

/** A reply above the inventory's line (its own reply, or one on the way to it), for the width rule: a narrow one makes the whole subtree one clickable line. */
export interface AboveReply {
  path: string[];
  line: string;
  share: number;
  reachAll: number;
  common: boolean;
  owner: boolean;
}

export interface JudgeIn {
  inv: Inventory;
  /**
   * Every move of ours the measure rated: the difficulty file's rows (the chapter's and the comment
   * lines') and the walk's. Given, a reply's hardest of its next three is read from them, each move
   * counted at the reach where it is met (`countedHardest`, §5.230), whether the reply is drilled, in
   * a comment or found by the walk. Absent: the `hardest` map as it came (a file made before).
   */
  moves?: readonly MoveRow[];
  /** The walk past the study's moves (beyond.ts): its replies replace the inventory's "not in the chapter", each measured. */
  beyond?: readonly BeyondReply[];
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
  /** The width rule (§5.238); absent, not applied (a caller that judges by today's rules passes it, the defaults at least). */
  width?: WidthRule;
  /** Whether the bars and the width rule decide or only inform (§5.316); absent: they decide, as before it. The commands pass it. */
  limits?: Limits;
  /** The replies above the inventory's line, when known (a whole chapter's inventory cut to a line). */
  above?: readonly AboveReply[];
  /**
   * The subtree's lines that end in a "transposes to" note (§5.239), each with where it continues
   * (`to`), our moves there being in `moves`. `notesWhy`: why none was followed (a difficulty file made
   * before), each then ENDS IN A NOTE.
   */
  notes?: readonly { path: readonly string[]; line: string; to?: string }[];
  notesWhy?: string;
  /**
   * The depth of a reply of his as he made it (§5.241, the coordinator's correction of 2026-12-01): from his original
   * file, else the chapter at the batch's base; undefined where neither has it, and the chapter as it stands decides.
   * So a line of his loses its last reply at most once: what a batch made of the replies below one does not make it single.
   */
  madeDepth?: (path: readonly string[]) => 'deep' | 'single' | undefined;
  /**
   * His moves not absolute (§5.258): where each of his rows was discussed (corrections.md, audit.json's exceptions or
   * width.keep, a review list he answered), undefined where not. Absent: his moves read as absolute, as before §5.258.
   */
  discussed?: (path: readonly string[]) => string | undefined;
  /** The reach of the replies past a note or a transposition where the study continues (difficulty's `followReach`). */
  reach?: readonly { path: readonly string[]; reachAll: number }[];
  /**
   * Where the study's "transposes to" notes lead into this chapter (§5.242, `noteTargets` in notes.ts): `to`, the
   * position the note names; `notePath`, the note's own line where it is in this chapter. A reply on the way to `to`
   * is kept, unless the note's own line goes with it.
   */
  noteTargets?: readonly { to: readonly string[]; line: string; notePath?: readonly string[] }[];
  /** The walk's own moves of ours (difficulty's beyond rows): a class that comes from one of them is named (§5.242). */
  walkMoves?: readonly { path: readonly string[] }[];
  /**
   * A sentence of the comment on our move before a reply the chapter does not have that names the reply and our answer
   * (§5.256, sentence.ts `shownInSentence`); `walk` is the walk's move there, when it found one.
   */
  sentence?: (path: readonly string[], walk?: string) => { sentence: string; ours: string } | undefined;
  /** The points a move of ours gives up, by the line to and with it (sacrifice.ts `givenUpAt`; §5.312). Absent: no sacrifice is known. */
  givesUp?: (path: readonly string[]) => number;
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
  const valued = p.candidates.filter(practicalValued);
  const mine = valued.find((c) => bare(c.san) === bare(ours));
  const others = valued.filter((c) => c !== mine);
  if (!mine || !others.length) return undefined;
  const best = others.reduce((a, b) => (b.value! > a.value! ? b : a));
  return { line, ours: mine.san, value: mine.value!, other: best.san, otherValue: best.value!, gap: mine.value! - best.value! };
}

/**
 * The bar for a reply the study has nowhere to be listed as `not in the chapter` (§5.228): its own
 * reach, at the lowest bar or more (the lowest reach at which the measure drills a reply: 1 in 5,000
 * since 2026-12-01, §5.240; 1 in 20,000 before), whatever
 * its share at the position. Until 2026-11-29 it was 10% at the position everywhere, and the
 * comparison of two prepared batches found replies of 7.1% and 9.6% at common positions that no
 * one measured. The inventory lists the replies of 2% or more; that floor stays.
 */
export const notInChapterReach = (): number => lowestBar();

/**
 * How far the walk past the study's moves goes: the lowest bar itself (§5.241; the bars are strict, so
 * nothing under it can hang). Its unclear zone, a quarter under it, from §5.240 to §5.241.
 */
export const walkFloor = (): number => lowestBar();

const RANK: Record<Class, number> = { easy: 0, mid: 1, hard: 2 };

/**
 * A reply's hardest of our next three moves (plies 1, 3 and 5 below it, on any line through it),
 * each move counted at the reach where it is met: the reach of the reply just before it (§5.230).
 * A hard move counts where that is 1 in 20,000 games or more, a mid one from 1 in 5,000, an easy one
 * always: the bars at which the measure drills. Until 2026-11-30 every move counted at the reply's
 * own reach, so a reply was drilled for a hard move three moves down behind a rarer reply, which was
 * itself too rare to drill: 8... Qb2 (1 in 10,297) for 10. Qc1 behind 9... Kd8 (1 in 25,742) in the
 * batch catchup-nf6-bf5, asked for while the line stood in a comment and a cut once drilled.
 * `cls` is undefined when no move of ours is rated below the reply.
 */
export function countedHardest(reply: readonly string[], reach: number, moves: readonly MoveRow[], reachOf: (path: readonly string[]) => number | undefined): { hardest?: MoveRow; cls?: Class; rare?: { row: MoveRow; reach: number; after: string[] }; next?: NextMove[] } {
  const mine = moves.filter((m) => m.path.length > reply.length && m.path.length <= reply.length + 5 && reply.every((s, i) => m.path[i] === s));
  if (!mine.length) return {};
  const met = (m: MoveRow) => (m.path.length === reply.length + 1 ? reach : (reachOf(m.path.slice(0, -1)) ?? reach));
  const counts = (m: MoveRow) => (m.cls === 'hard' ? met(m) >= HARD_REACH : m.cls === 'mid' ? met(m) >= MID_REACH : true);
  const harder = (a: MoveRow, b: MoveRow) => (b.expLoss > a.expLoss ? b : a);
  const kept = mine.filter(counts);
  const left = mine.filter((m) => !counts(m));
  const hardest = kept.length ? kept.reduce(harder) : undefined;
  const top = left.length ? left.reduce(harder) : undefined;
  const cls: Class = hardest ? (RANK[hardest.cls] > 0 ? hardest.cls : 'easy') : 'easy';
  const next = mine.map((m): NextMove => ({ path: m.path, expLoss: m.expLoss, cls: m.cls, met: met(m) }));
  return { ...(hardest ? { hardest } : {}), cls, ...(top && (!hardest || top.expLoss > hardest.expLoss) ? { rare: { row: top, reach: met(top), after: top.path.slice(0, -1) } } : {}), next };
}

/** One of our next three moves after a reply (§5.239): its line, its numbers, and the reach where it is met. */
export interface NextMove {
  path: string[];
  expLoss: number;
  cls: Class;
  met: number;
}

const near = (x: number, bar: number) => x < bar && x >= bar * UNCLEAR_REACH;

/** The reach from which a move of its class counts (`countedHardest`): the hard bar, the mid bar, always for an easy one. */
const ownBar = (cls: Class): number => (cls === 'hard' ? HARD_REACH : cls === 'mid' ? MID_REACH : 0);

/**
 * The class an unclear reply's answer has (§5.240): the hardest of our next three moves that counts
 * (`hardest`: met at or above its own class's bar). Until §5.241 a move met within a quarter under its
 * bar raised it; the bars are strict since. Undefined ("?") with no move of ours counted.
 */
export function unclearClass(r: Pick<JudgeRow, 'hardest' | 'next'>): Class | undefined {
  return r.hardest?.cls;
}

/**
 * Unclear with an easy answer is a clickable line, not drilled (the owner, 2026-12-01: "Yes, take both
 * changes"; §5.240): the reasons, where the reply's class (`unclearClass`) is easy and Practical does
 * not have our move PRACTICAL_JUDGEMENT (5) or more above every other move asked (the measure does not
 * see a sacrifice: his rule of 2026-11-28, kept whatever the class; met more rarely than 1 in 5,000 it keeps only what is drilled, §5.313). Undefined where it stays drilled.
 */
export function easyUnclear(r: Pick<JudgeRow, 'hardest' | 'next' | 'practical' | 'reachAll'> & Partial<Pick<JudgeRow, 'stand'>>, why: readonly string[]): string[] | undefined {
  if (!why.length || unclearClass(r) !== 'easy') return undefined;
  if (r.practical.some((g) => practicalKeeps(g, r))) return undefined;
  return [...why];
}

/**
 * Why the decision on a reply the letter would not drill is unclear (see `UNCLEAR_LOSS`), in words
 * with the numbers; empty when it is clear. `reachOf` gives the reach a deeper move of ours is met
 * at (the reply just before it), as `countedHardest` counts it. Not for a reply still to measure.
 */
export function unclearReasons(r: Pick<JudgeRow, 'drill' | 'verdict' | 'hardest' | 'rare' | 'reachAll' | 'share' | 'practical' | 'path' | 'next' | 'decision'> & Partial<Pick<JudgeRow, 'stand'>>, reachOf: (path: readonly string[]) => number | undefined = () => undefined): string[] {
  if (r.drill || r.verdict === undefined || r.verdict.startsWith('to measure')) return [];
  const out: string[] = [];
  const h = r.hardest;
  const metOf = (m: Pick<MoveRow, 'path'>) => (m.path.length === r.path.length + 1 ? r.reachAll : (reachOf(m.path.slice(0, -1)) ?? r.reachAll));
  // Each of our next three moves (§5.239), not the hardest alone: which move is the hardest changes once a
  // line is drilled or a deeper move changes, and the verdict with it (6... c5 7. Nb5 in "Jobava: rare
  // replies", 2026-12-01: 7. Nb5 at 2.2 met 1 in 4,682 read unclear only while it was the hardest).
  const moves: NextMove[] = r.next ?? (h ? [{ path: h.path, expLoss: h.expLoss, cls: h.cls, met: metOf(h) }] : []);
  const says = new Set<string>();
  const add = (text: string) => {
    if (!says.has(text)) out.push(text);
    says.add(text);
  };
  for (const m of [...moves].sort((a, b) => b.expLoss - a.expLoss)) {
    const on = ` on ${m.path.at(-1)}`;
    if (m.expLoss < MID && m.expLoss >= MID - UNCLEAR_LOSS && m.met >= MID_REACH && m.met >= ownBar(m.cls)) add(`expected loss ${m.expLoss.toFixed(1)}${on}, within ${UNCLEAR_LOSS} of mid (${MID}), and a mid reply is drilled from ${oneIn(MID_REACH)}${m.path.length > r.path.length + 1 ? ` (met ${oneIn(m.met)})` : ''}`);
    // Met at or above its own class's bar too (§5.240, the coordinator's recommendation, 2026-12-01): a move too rare to count for its own class makes no reply unclear.
    if (m.expLoss < HARD && m.expLoss >= HARD - UNCLEAR_LOSS && m.met >= HARD_REACH && m.met >= ownBar(m.cls)) add(`expected loss ${m.expLoss.toFixed(1)}${on}, within ${UNCLEAR_LOSS} of hard (${HARD}), and a hard reply is drilled from ${oneIn(HARD_REACH)}${m.path.length > r.path.length + 1 ? ` (met ${oneIn(m.met)})` : ''}`);
  }
  if (r.share >= GUIDE_SHARE && near(r.reachAll, GUIDE_REACH)) out.push(`reached ${oneIn(r.reachAll)}, within a quarter of the guide's ${oneIn(GUIDE_REACH)}, at ${(100 * r.share).toFixed(0)}%`);
  if (r.reachAll >= GUIDE_REACH && r.share < GUIDE_SHARE && r.share >= UNCLEAR_SHARE) out.push(`played ${(100 * r.share).toFixed(1)}%, within ${Math.round(100 * (GUIDE_SHARE - UNCLEAR_SHARE))} points of the guide's ${100 * GUIDE_SHARE}%, reached ${oneIn(r.reachAll)}`);
  // A mid or hard move met within a quarter under its bar made a reply unclear until 2026-12-01; the bars are strict since
  // (the owner: "Yes, strict 1 in 5,000"; §5.241): such a move makes no reply drilled or unclear.
  const big = r.practical.find((g) => practicalKeeps(g, r));
  // No move counted (each met under its own class's bar) but one of them a sacrifice or hard (`decision`): what is drilled there
  // stays ("a rare line stays drilled where we are expected to make a sacrifice or a hard decision", 2026-12-22).
  const word = h ? (h.cls !== 'hard' ? h.cls : undefined) : r.stand === 'drilled' && r.decision !== undefined ? 'too rare to count' : undefined;
  if (big && word) out.push(`Practical has ${big.ours} ${big.gap.toFixed(1)} above every other move asked (${big.value.toFixed(1)} against ${big.other} ${big.otherValue.toFixed(1)}) where the measure calls it ${word}`);
  return out;
}

/**
 * Every reply of the inventory judged, in the inventory's order, with the replies reached 1 in
 * 20,000 or more that the study doesn't have; then the replies in comments, judged the same way,
 * and those reached as often at a line's last move that no comment line has. With the walk past the
 * study's moves (`beyond`), its replies, each measured, take the place of the latter two kinds.
 */
export function judgeRows(o: JudgeIn): JudgeRow[] {
  const rows: JudgeRow[] = [];
  const inComments = new Set((o.comments ?? []).flatMap((r) => r.replies.map((x) => [...r.path, x.san].join(' '))));
  // The reach of every reply: the tree's, the comments', the walk's.
  const reaches = new Map<string, number>();
  for (const r of [...o.inv.rows, ...(o.comments ?? [])]) for (const x of r.replies) reaches.set([...r.path, x.san].join(' '), x.reachAll);
  for (const b of o.beyond ?? []) reaches.set(b.path.join(' '), b.reachAll);
  for (const x of o.reach ?? []) if (!reaches.has(x.path.join(' '))) reaches.set(x.path.join(' '), x.reachAll);
  const reachOf = (path: readonly string[]) => reaches.get(path.join(' '));
  const moves = o.moves;
  // The measure's word on a reply: counted at its own reach (§5.230) when the moves are given, else the hardest as it came.
  const measured = (path: readonly string[], reach: number, share: number, common: boolean): Pick<JudgeRow, 'hardest' | 'verdict' | 'rare' | 'next'> => {
    if (moves) {
      const c = countedHardest(path, reach, moves, reachOf);
      const v = c.cls ? verdict(reach, share, c.cls) : common ? 'drill: common' : undefined;
      return { ...(c.hardest ? { hardest: c.hardest } : {}), ...(v ? { verdict: v } : {}), ...(c.rare ? { rare: { row: c.rare.row, reach: c.rare.reach, after: o.lineOf(c.rare.after) } } : {}), ...(c.next ? { next: c.next } : {}) };
    }
    const h = o.hardest.get(path.join(' '));
    const v = h ? verdict(reach, share, h.cls) : common ? 'drill: common' : undefined;
    return { ...(h ? { hardest: h } : {}), ...(v ? { verdict: v } : {}) };
  };
  for (const r of o.inv.rows) {
    for (const x of r.replies) {
      const path = [...r.path, x.san];
      const m = measured(path, x.reachAll, x.share, x.common);
      rows.push({ path, line: o.lineOf(path), share: x.share, reachAll: x.reachAll, common: x.common, owner: x.owner, single: x.single, stand: o.has(path) ? 'drilled' : 'not there', ...m, drill: m.verdict !== undefined && m.verdict !== 'clickable', carries: 0, practical: [] });
    }
    if (o.beyond) continue;
    for (const m of r.uncovered) {
      const reach = r.reachAll * m.share;
      if (!(reach >= notInChapterReach()) || m.elsewhere || inComments.has([...r.path, m.san].join(' '))) continue;
      const path = [...r.path, m.san];
      const v = guideVerdict(reach, m.share);
      rows.push({ path, line: o.lineOf(path), share: m.share, reachAll: reach, common: v === 'drill: common', owner: false, single: false, stand: 'not in the chapter', verdict: v, drill: v === 'drill: common', carries: 0, practical: [] });
    }
  }
  for (const r of o.comments ?? []) {
    for (const x of r.replies) {
      const path = [...r.path, x.san];
      const m = measured(path, x.reachAll, x.share, x.common);
      rows.push({ path, line: o.lineOf(path), share: x.share, reachAll: x.reachAll, common: x.common, owner: x.owner, single: x.single, stand: 'in a comment', ...(x.inComment ? { comment: x.inComment } : {}), ...m, drill: m.verdict !== undefined && m.verdict !== 'clickable', carries: 0, practical: [] });
    }
    if (!r.end || o.beyond) continue;
    for (const m of r.uncovered) {
      const reach = r.reachAll * m.share;
      if (!(reach >= notInChapterReach()) || m.elsewhere) continue;
      const path = [...r.path, m.san];
      const v = guideVerdict(reach, m.share);
      rows.push({ path, line: o.lineOf(path), share: m.share, reachAll: reach, common: v === 'drill: common', owner: false, single: false, stand: 'not in the chapter', end: true, verdict: v, drill: v === 'drill: common', carries: 0, practical: [] });
    }
  }
  // The walk's replies, in its order (a reply, then what it found below it), each measured.
  for (const b of o.beyond ?? []) {
    // A walk made at a rarer bar (1 in 20,000 before §5.240) is a superset: what the walk would not list now is left out here too.
    if (!(b.reachAll >= walkFloor()) && !(b.met === 'line end' && b.share >= GUIDE_SHARE)) continue;
    const common = b.reachAll >= GUIDE_REACH && b.share >= GUIDE_SHARE;
    const m = measured(b.path, b.reachAll, b.share, common);
    const v = m.verdict ?? guideVerdict(b.reachAll, b.share);
    const end = b.met === 'line end' || b.met === 'comment end';
    rows.push({ path: b.path, line: b.line, share: b.share, reachAll: b.reachAll, common, owner: false, single: false, stand: 'not in the chapter', ...(end ? { end: true as const } : {}), beyond: { met: b.met, ...(b.ours ? { ours: b.ours, oursLine: o.lineOf([...b.path, b.ours]) } : {}), ...(b.none ? { none: b.none } : {}), ...(b.shown ? { shown: b.shown } : {}), ...(b.to ? { to: b.to } : {}) }, ...m, verdict: v, drill: v !== 'clickable' && !v.startsWith('to measure'), carries: 0, practical: [] });
  }
  // A reply the chapter does not have that a sentence of the comment before it shows with our answer (§5.256).
  if (o.sentence) {
    for (const r of rows) {
      if (r.stand !== 'not in the chapter') continue;
      const s = o.sentence(r.path, r.beyond?.ours);
      if (s) r.sentence = { text: s.sentence, ours: s.ours };
    }
  }
  // His drilled replies, deep or single (§5.241): deep where a drilled reply below it has a move of ours after it.
  for (const r of rows) {
    if (!r.owner || r.stand !== 'drilled') continue;
    const made = o.madeDepth?.(r.path);
    if (made) {
      r.his = made;
      continue;
    }
    const deep = o.inv.rows.some((ir) => ir.path.length > r.path.length && starts(ir.path, r.path) && ir.replies.some((x) => x.ours.length > 0 && o.has([...ir.path, x.san])));
    r.his = deep ? 'deep' : 'single';
  }
  // His moves not absolute (§5.258): each of his drilled replies discussed, or judged as a session's and listed apart.
  if (o.discussed) {
    for (const r of rows) {
      if (!r.owner || r.stand !== 'drilled') continue;
      const d = o.discussed(r.path);
      if (d) r.discussed = d;
      else r.undiscussed = true;
    }
  }
  // The lines that end in a note within a reply's next three moves (§5.239): followed where the position continues, or said.
  for (const r of rows) {
    if (r.stand !== 'drilled' && r.stand !== 'not there') continue;
    const under = notesUnder(r.path, o.notes ?? []);
    if (!under.length) continue;
    const lost = under.filter((n) => !n.to);
    r.note = { lines: under.map((n) => n.line), ...(lost.length || o.notesWhy ? { why: o.notesWhy ?? `${lost.map((n) => n.line).join('; ')}: the note's position continues nowhere in the study` } : { to: [...new Set(under.map((n) => n.to!))] }) };
  }
  // Kept for a note (§5.242): a drilled reply whose line ends in a note, or one a note of another order leads into.
  for (const r of rows) {
    if (r.stand !== 'drilled') continue;
    if (r.note) {
      r.kept = `its line ends in a "transposes to" note (${r.note.lines.join('; ')}): cut, the line it leads to would read rarer than it is`;
      continue;
    }
    const into = (o.noteTargets ?? []).find((t) => starts(t.to, r.path) && !(t.notePath && starts(t.notePath, r.path)));
    if (into) r.kept = `the "transposes to" note at ${into.line} leads into it: cut, that line would end on the opponent's move and its note be dropped`;
  }
  // An extension that ends a single-move branch (§5.243): the only drilled reply below a reply with one move of ours, at a
  // position where the cut would leave SINGLES_FINDING single-move branches or more. Cut, `judge --check` would ask for it
  // and then count the position as a finding: its two lists pulled against each other (pass2-nc6-four, 6... cxd6 7. Qg3 at
  // 1. Nc3 d5 2. d4 Nc6 3. Bf4 e6 4. e3 Bd6 5. Qg4 Qf6 6. Bxd6). Kept, as the extension the batch made for that rule.
  const rowAt = new Map(o.inv.rows.map((x) => [x.path.join(' '), x]));
  for (const r of rows) {
    if (r.stand !== 'drilled' || r.kept !== undefined || r.path.length < 3) continue;
    const ours = rowAt.get(r.path.slice(0, -1).join(' '));
    const above = rowAt.get(r.path.slice(0, -3).join(' '));
    if (!ours || !above || ours.replies.length !== 1) continue;
    const reply = above.replies.find((x) => x.san === r.path.at(-3));
    if (!reply || reply.ours.length !== 1) continue;
    const singles = above.replies.filter((x) => x.single && x !== reply).length + 1;
    if (singles < SINGLES_FINDING) continue;
    r.kept = `it ends the extension of a single-move branch at ${o.lineOf(above.path)}: cut, that position would have ${singles} single-move branches (a finding of the same check)`;
  }
  // The position a note leads to keeps going (§5.243): a note of this chapter or another (his g6 chapter's note at 5. Bf4 leads
  // to 5. e5 here) names a position that must continue in the study, so of the drilled replies there the most reached one is
  // kept when no other is; cut all, the note would lead to a line end, and apply refuses it.
  for (const t of o.noteTargets ?? []) {
    if (t.notePath && starts(t.notePath, t.to)) continue;
    const at = rows.filter((r) => r.stand === 'drilled' && r.path.length === t.to.length + 1 && starts(r.path, t.to));
    if (!at.length || at.some((r) => r.kept !== undefined)) continue;
    const most = [...at].sort((a, b) => (b.reachAll || 0) - (a.reachAll || 0) || b.share - a.share)[0]!;
    most.kept = `the "transposes to" note at ${t.line} leads to the position before it (${o.lineOf(t.to)}): the most reached reply there keeps that position going; cut every reply there, the note would lead to a line end and apply refuses it`;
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
      if (gap) r.practical.push({ ...gap, met: sans.length === r.path.length ? r.reachAll : (reachOf(sans) ?? r.reachAll) });
    }
  }
  // Where Practical has a move 5 or more ahead and the letter reads a clickable line: whether one of our next three moves is a
  // sacrifice or hard (his rule of 2026-12-22: such a line stays drilled, however rare), whatever `bars.practical` says.
  const gaps = (r: JudgeRow) => r.practical.filter((g) => g.gap >= PRACTICAL_JUDGEMENT);
  const rareGap = (r: JudgeRow) => gaps(r).filter((g) => (g.met ?? r.reachAll) < PRACTICAL_REACH);
  for (const r of rows) {
    const big = r.verdict === 'clickable' ? gaps(r) : [];
    const decision = big.length ? decisionIn(r, big, o) : undefined;
    if (decision) r.decision = decision;
  }
  // Unclear, and so drilled (§5.231): near a class limit or a reach bar, or Practical against the measure.
  for (const r of rows) {
    const why = unclearReasons(r, reachOf);
    const easy = easyUnclear(r, why);
    if (easy) r.easyUnclear = easy;
    else if (why.length) Object.assign(r, { unclear: why, drill: true });
  }
  // The ends of his deeper lines (§5.242): a single-move branch of his below a deeper line of his that the judge reads as a
  // clickable line (by the measure, or narrow by the width rule) is the end of that kept line, kept with it; so too below one
  // kept for a sacrifice, a hard decision or Practical's word on a rare move (§5.313).
  const readsAsLine = (a: JudgeRow) => (a.verdict === 'clickable' && (!a.drill || a.decision !== undefined || rareGap(a).length > 0)) || (o.width !== undefined && !a.common && a.verdict !== 'drill: common' && widthReason(a.share, a.reachAll, o.width) !== undefined);
  const deepRows = rows.filter((a) => a.his === 'deep' && !a.undiscussed && readsAsLine(a));
  for (const r of rows) if (r.his === 'single' && deepRows.some((a) => a.path.length < r.path.length && starts(r.path, a.path))) r.his = 'end';
  // The class from a move of ours the walk chose (§5.242): the verdict hangs on a move the study does not have.
  const walked = new Set((o.walkMoves ?? []).map((m) => m.path.join(' ')));
  for (const r of rows) {
    if (r.stand !== 'drilled' && r.stand !== 'in a comment') continue;
    const h = r.hardest;
    if (h && walked.has(h.path.join(' ')) && !o.has(h.path)) r.walkMove = h.line || o.lineOf(h.path);
  }
  // What the hard bar of 1 in 5,000 (§5.240) made a line that the bar before drilled: said on the row and listed apart by --check.
  const inform = o.limits === 'inform';
  for (const r of rows) {
    if (inform || r.drill || r.verdict !== 'clickable' || HARD_REACH <= HARD_REACH_BEFORE) continue;
    const m = (r.next ?? (r.hardest ? [{ path: r.hardest.path, expLoss: r.hardest.expLoss, cls: r.hardest.cls, met: r.reachAll }] : [])).find((x) => x.cls === 'hard' && x.met >= HARD_REACH_BEFORE && x.met < HARD_REACH);
    if (m) r.belowBar = `hard ${m.expLoss.toFixed(1)} on ${m.path.at(-1)}, met ${oneIn(m.met)}, under the hard bar of ${oneIn(HARD_REACH)}`;
  }
  // Where Practical's word on a rare move is all that speaks for drilling (§5.313): said as facts, nothing decided.
  for (const r of rows) {
    if (r.verdict !== 'clickable' || r.hardest?.cls === 'hard' || (r.stand !== 'drilled' && r.stand !== 'in a comment')) continue;
    const [g] = rareGap(r).sort((a, b) => b.gap - a.gap);
    if (!g || (r.unclear ?? []).some((u) => !u.startsWith('Practical has'))) continue;
    const pawn = r.decision === undefined && (o.givesUp?.([...sansOf(g.line), g.ours]) ?? 0) > 0;
    r.rarePractical = `Practical has ${g.ours} ${g.gap.toFixed(1)} above every other move asked (${g.value.toFixed(1)} against ${g.other} ${g.otherValue.toFixed(1)}), met ${oneIn(g.met ?? r.reachAll)}, more rarely than ${oneIn(PRACTICAL_REACH)}; ${r.decision ?? `no sacrifice of ${SACRIFICE_POINTS} points or more and no hard move among our next three`}${pawn ? ` (${g.ours} leaves a pawn to take)` : ''}`;
  }
  // The limits as information (§5.316): said on the row, nothing cut and nothing refused for one of them alone.
  if (inform) informLimits(rows, o.width);
  topDown(rows, inform ? undefined : o.width, o.above);
  for (const r of rows) {
    // The first move of ours in a branch that is about to become a clickable line.
    const first = o.next(r.path);
    if (first !== undefined && o.screen && (r.verdict === 'clickable' || r.width?.kind === 'clickable') && !r.drill && r.under === undefined) {
      const seen = o.screen.find((x) => x.line === o.lineOf([...r.path, first]));
      if (seen && seen.mark !== 'WON' && seen.behind * 100 >= NEAR_CP - 1e-9) r.test = { ours: first, behind: seen.behind, against: seen.ahead?.length ? seen.ahead : [(seen.top[0] ?? '').split(' ')[0] ?? ''] };
    }
  }
  // Practical never asked about our move after a reply the judge drills that the study does not have drilled yet (§5.238).
  for (const r of rows) {
    if (!r.drill || r.stand === 'drilled' || r.stand === 'not there') continue;
    const ours = r.beyond?.ours ?? o.next(r.path);
    if (ours === undefined) continue;
    const asked = (o.practical ?? []).some((p) => {
      const sans = sansOf(p.line);
      return sans.length === r.path.length && r.path.every((x, i) => bare(x) === bare(sans[i]!));
    });
    if (!asked) r.noPractical = ours;
  }
  // The same for a likely reply at a line's last move that the batch shows with the walk's move (§5.245, recut-nf6-e6
  // fault 1): the move is the engine's, written into the comment unless Practical is asked about it first.
  for (const r of rows) {
    if (r.drill || r.noPractical || r.stand !== 'not in the chapter' || !r.beyond?.ours || r.beyond.to || !shownAt(r.beyond.met) || r.share < GUIDE_SHARE) continue;
    const asked = (o.practical ?? []).some((p) => {
      const sans = sansOf(p.line);
      return sans.length === r.path.length && r.path.every((x, i) => bare(x) === bare(sans[i]!));
    });
    if (!asked) r.noPractical = r.beyond.ours;
  }
  return rows;
}

/**
 * The sacrifice or the hard decision among our next three moves after a reply (§5.312, §5.313), in words, or undefined: a move of
 * ours that gives up SACRIFICE_POINTS or more on the board, or one the measure calls hard, whatever reach it is met at (the
 * owner, 2026-12-22, of a line reached 1 in 35,661: "Should be drilled because we're expected to sacrifice the bishop -
 * not an easy decision to make on the fly"). `big`: Practical's gaps of 5 or more, whose moves are read too.
 */
function decisionIn(r: JudgeRow, big: readonly PracticalGap[], o: Pick<JudgeIn, 'givesUp' | 'lineOf'>): string | undefined {
  const paths = new Map<string, readonly string[]>();
  for (const p of [...big.map((g) => [...sansOf(g.line), g.ours]), ...(r.next ?? (r.hardest ? [r.hardest] : [])).map((m) => m.path)]) paths.set(p.map(bare).join(' '), p);
  for (const p of [...paths.values()].sort((a, b) => a.length - b.length)) {
    const points = o.givesUp?.(p) ?? 0;
    if (points >= SACRIFICE_POINTS) return `a sacrifice: ${o.lineOf(p)} gives up ${points} points`;
  }
  const hard = (r.next ?? (r.hardest ? [r.hardest] : [])).filter((m) => m.cls === 'hard').sort((a, b) => b.expLoss - a.expLoss)[0];
  return hard ? `a hard decision: ${o.lineOf(hard.path)}, expected loss ${hard.expLoss.toFixed(1)}` : undefined;
}

/** Whether an unclear cause is the measure's (a class limit, Practical against it) rather than the guide's (its reach or share): §5.242. */
export const measureCause = (why: string): boolean => why.startsWith('expected loss') || why.startsWith('Practical has');

/** The measure's own word on a reply (§5.242): hard or mid at its bar, by its counted hardest of our next three; undefined when it would not drill it alone. */
export function measureDrills(r: Pick<JudgeRow, 'hardest' | 'reachAll'>): string | undefined {
  const h = r.hardest;
  if (!h) return undefined;
  const at = `${h.cls} ${h.expLoss.toFixed(1)} on ${h.path.at(-1)}, reached ${oneIn(r.reachAll)}`;
  if (h.cls === 'hard' && r.reachAll >= HARD_REACH) return `the measure drills it (${at})`;
  if (h.cls === 'mid' && r.reachAll >= MID_REACH) return `the measure drills it (${at})`;
  return undefined;
}

/** Kept drilled whatever the measure says (§5.242): his deeper line and its ends, what he named, a reply kept for a note. */
const keptRow = (r: JudgeRow): boolean => r.stand === 'drilled' && (keptAsHis(r) || r.named !== undefined || r.kept !== undefined);

/** Why a reply holds the line up to it drilled (§5.242), or undefined: it is drilled by the measure, unclear on the measure, or kept. */
function holdsWhy(r: JudgeRow): string | undefined {
  if (r.width?.kind === 'under' || r.width?.kind === 'clickable') return undefined;
  if (keptRow(r)) return r.his === 'deep' || r.his === 'end' ? 'his own line' : r.named ? r.named : `kept: ${r.kept}`;
  if (!r.drill) return undefined;
  if (r.limit !== undefined && r.verdict === 'clickable') return `a session's call, drilled now (${r.limit})`;
  const m = measureDrills(r);
  if (m) return m;
  const u = (r.unclear ?? []).filter(measureCause);
  return u.length ? `unclear on the measure (${u.join('; ')})` : undefined;
}

/**
 * The rows weighed top down, in place, once the letter and the near misses have spoken: the width
 * rule first (§5.238: what stands below a narrow reply rides in its line, and carries nothing), then
 * top down (the owner, 2026-11-30; the tool since §5.242): a reply the measure drills below a clickable
 * line, one he keeps (his deeper lines, what he named) and one kept for a note stay drilled, and so does
 * every clickable reply above them on their line (`holds`, `carries`); a reply the guide alone drills
 * under a clickable line that is left rides in it (`rides`), not drilled. Until §5.242 the two readings
 * differing made both unclear, so drilled.
 */
export function topDown(rows: JudgeRow[], width?: WidthRule, above?: readonly AboveReply[]): void {
  if (width) applyWidth(rows, width, above ?? []);
  const byPath = new Map(rows.map((r) => [r.path.join(' '), r]));
  const clickable = new Set(rows.filter((r) => (r.verdict === 'clickable' || r.width?.kind === 'clickable' || r.limit !== undefined) && !r.drill && !keptRow(r)));
  // The line up to what stays drilled is drilled too: every clickable reply above it on its line (never a narrow head of the width rule).
  const lifted = new Set<JudgeRow>();
  for (const r of rows) {
    const why = holdsWhy(r);
    if (!why) continue;
    for (let k = 1; k < r.path.length; k++) {
      const up = byPath.get(r.path.slice(0, k).join(' '));
      if (!up || !clickable.has(up) || up.width?.kind === 'clickable') continue;
      lifted.add(up);
      up.carries++;
      (up.holds ??= []).push(`${r.line}: ${why}`);
    }
  }
  for (const up of lifted) {
    clickable.delete(up);
    up.drill = true;
  }
  // What the guide alone drills under a clickable line left rides in it.
  for (const r of rows) {
    for (let k = 1; k < r.path.length; k++) {
      const up = byPath.get(r.path.slice(0, k).join(' '));
      if (!up || !clickable.has(up)) continue;
      r.under = up.line;
      if (r.drill) {
        r.rides = { head: up.line, before: r.unclear?.length ? `unclear, so drilled (${r.unclear.join('; ')})` : (r.verdict ?? 'not measured') };
        r.drill = false;
        delete r.unclear;
      }
      break;
    }
  }
}

/** A reply's depth in one version of a chapter (§5.241): deep with a reply below it that has a move of ours after it; undefined where the version lacks the reply. */
export function depthIn(chapter: Chapter, path: readonly string[]): 'deep' | 'single' | undefined {
  const at = nodeAtSans(chapter, path);
  if (!at) return undefined;
  return at.node.children.some((ours) => ours.children.some((reply) => reply.children.length > 0)) ? 'deep' : 'single';
}

/**
 * Whether a version of a chapter made a reply deep that the version before did not (§5.242): a reply below it with a
 * move of ours after it that `before` lacks. His own commits are read so (the depth as he made it is the deeper of
 * his original file and his own commits): a line he deepened on his device after his file stays deep.
 */
export function deepenedIn(after: Chapter, before: Chapter | undefined, path: readonly string[]): boolean {
  const at = nodeAtSans(after, path);
  if (!at) return false;
  for (const ours of at.node.children) for (const reply of ours.children) for (const next of reply.children) {
    if (!before || !nodeAtSans(before, [...at.path, ours.san, reply.san, next.san])) return true;
  }
  return false;
}

/** A row of his the judge changes (§5.258): read as a clickable line by the measure, a bar or the width rule, under one, or riding in one. */
export function hisChanged(r: JudgeRow): boolean {
  if (r.stand !== 'drilled') return false;
  if (r.rides !== undefined || r.under !== undefined) return true;
  if (r.width?.kind === 'clickable' || r.width?.kind === 'under') return true;
  return r.verdict === 'clickable' && !r.drill && !r.named && r.kept === undefined;
}

/** His and kept as his (§5.241): every reply of his but a drilled single-move branch, which is judged as a session's. */
export const keptAsHis = (r: Pick<JudgeRow, 'owner'> & Partial<Pick<JudgeRow, 'his' | 'undiscussed'>>): boolean => r.owner && r.his !== 'single' && !r.undiscussed;

const starts = (path: readonly string[], head: readonly string[]) => head.length <= path.length && head.every((s, i) => bare(path[i]!) === bare(s));

/** What the width rule leaves alone, in words: `named` set on the rows he named, in place; the word for each reply kept, or that carries one kept. */
function widthKeeps(rows: readonly JudgeRow[], w: WidthRule): (r: Pick<JudgeRow, 'path' | 'owner'> & Partial<Pick<JudgeRow, 'his' | 'kept'>>) => string | undefined {
  const keep = (w.keep ?? []).map((l) => sansOf(l)).filter((k) => k.length);
  const excepted = (w.exceptions ?? []).map((l) => sansOf(l)).filter((k) => k.length);
  const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && starts(a, b);
  // Named by him (§5.241): kept whatever the verdict, his single-move branches among them.
  for (const r of rows) {
    const named = excepted.some((e) => same(r.path, e)) ? 'his exception (audit.json exceptions)' : keep.some((k) => starts(r.path, k)) ? 'kept by name (audit.json width.keep)' : undefined;
    if (named) r.named = named;
  }
  // His own rows, the drilled ones and those the judge drills: the replies above them carry them, and are kept with them.
  // A single-move branch of his is judged as a session's (§5.241), and carries nothing.
  const his = rows.filter((r) => keptAsHis(r) && (r.stand === 'drilled' || r.drill)).map((r) => r.path);
  // Kept for a note (§5.242), and the replies above it with it.
  const noted = rows.filter((r) => r.kept !== undefined).map((r) => r.path);
  return (r) => {
    if (keptAsHis(r) || excepted.some((e) => same(r.path, e))) return 'his own';
    if (r.kept) return `kept for a note: ${r.kept}`;
    if (noted.some((h) => h.length > r.path.length && starts(h, r.path))) return 'it carries a line kept for a note';
    if (keep.some((k) => starts(r.path, k))) return 'kept by name (audit.json width.keep)';
    if (keep.some((k) => k.length > r.path.length && starts(k, r.path))) return 'it carries a line kept by name (audit.json width.keep)';
    if (his.some((h) => h.length > r.path.length && starts(h, r.path))) return 'it carries his own line';
    return undefined;
  };
}

/** The move of ours among a reply's next three that is hard or mid and met more rarely than its class's bar, the hardest one, in words (§5.316); undefined with none. */
function underBar(r: Pick<JudgeRow, 'path' | 'next' | 'rare'>): string | undefined {
  const moves: NextMove[] = r.next ?? (r.rare ? [{ path: r.rare.row.path, expLoss: r.rare.row.expLoss, cls: r.rare.row.cls, met: r.rare.reach }] : []);
  const m = moves.filter((x) => x.cls !== 'easy' && !(x.met >= ownBar(x.cls))).sort((a, b) => b.expLoss - a.expLoss)[0];
  if (!m) return undefined;
  const met = Number.isNaN(m.met) ? 'at a reach not known, so not counted at' : `${m.met > 0 ? oneIn(m.met) : 'in no game counted'}, more rarely than`;
  return `${m.cls} ${m.expLoss.toFixed(1)} on ${m.path.at(-1)}, met ${met} the ${m.cls} bar of ${oneIn(ownBar(m.cls))}`;
}

/**
 * The bars and the width rule as information (§5.316; the owner, 2026-12-23), in place, before top down: a reply that only one
 * of them speaks against gets it in words (`limit`) and stands as it is. By the bars: the letter reads a clickable line, and a
 * move of ours that is hard or mid is met under its bar. By the width: the letter (or an unclear decision) drills it, and it is
 * narrow; so too a reply below a narrow one that is not drilled. What the letter makes a line with every move easy is not
 * touched: that is the measure's word, no limit's.
 */
export function informLimits(rows: JudgeRow[], w?: WidthRule): void {
  const keptBy = w ? widthKeeps(rows, w) : undefined;
  const out: JudgeRow[] = [];
  for (const r of [...rows].sort((a, b) => a.path.length - b.path.length)) {
    const why: string[] = [];
    const stands = r.stand === 'drilled' || r.stand === 'not there';
    const bar = r.verdict === 'clickable' && !(r.drill && !stands) && !keptRow(r) ? underBar(r) : undefined;
    if (bar) why.push(bar);
    if (w && keptBy && !r.common && r.verdict !== 'drill: common') {
      const narrow = widthReason(r.share, r.reachAll, w);
      if (!narrow) {
        const floor = widthFloor(r.share, r.reachAll, w);
        if (floor) r.floor = floor;
      } else if (r.drill && !keptBy(r)) why.push(`${narrow} (the width rule); alone: ${r.unclear?.length ? `unclear, so drilled (${r.unclear.join('; ')})` : r.verdict}`);
    }
    const head = !stands && r.drill ? out.find((h) => h.path.length < r.path.length && starts(r.path, h.path)) : undefined;
    if (head && !why.length) why.push(`below ${head.line}, which only a limit leaves out; alone: ${r.unclear?.length ? 'unclear, so drilled' : r.verdict}`);
    if (!why.length) continue;
    r.limit = why.join('; ');
    r.drill = stands;
    if (!stands) {
      delete r.unclear;
      out.push(r);
    }
  }
}

/**
 * The width rule on the judge's rows (§5.238), in place: top down, the topmost reply the rule makes a
 * clickable line (`clickable`) and every row below it (`under`) are not drilled; a reply it would make
 * one that is kept says so (`kept`). Run after the letter and the near misses, before the rest of top
 * down: a narrow reply carries nothing, since what is below it rides in its line.
 */
export function applyWidth(rows: JudgeRow[], w: WidthRule, above: readonly AboveReply[] = []): void {
  const keptBy = widthKeeps(rows, w);
  const before = (r: JudgeRow) => (r.unclear?.length ? `unclear, so drilled (${r.unclear.join('; ')})` : (r.verdict ?? 'not measured'));
  const drilled = (r: JudgeRow) => r.drill || r.verdict?.startsWith('to measure') === true;
  // The heads, top down: a reply the rule makes a clickable line with no head above it. A reply above the line counts as one too.
  const heads = new Map<string, { line: string; row?: JudgeRow }>();
  for (const a of above) {
    if (a.common || a.owner || keptBy({ path: a.path, owner: a.owner }) || !widthReason(a.share, a.reachAll, w)) continue;
    if (![...heads.keys()].some((k) => starts(a.path, k.split(' ')))) heads.set(a.path.join(' '), { line: a.line });
  }
  const headOf = (path: readonly string[]) => {
    for (let k = 1; k < path.length; k++) {
      const h = heads.get(path.slice(0, k).join(' '));
      if (h) return h;
    }
    return undefined;
  };
  for (const r of [...rows].sort((a, b) => a.path.length - b.path.length)) {
    const head = headOf(r.path);
    if (head) {
      r.width = { kind: 'under', text: `below ${head.line}`, head: head.line, was: drilled(r), ...(drilled(r) ? { before: before(r) } : {}) };
      if (head.row?.width && drilled(r)) {
        head.row.width.was = true;
        head.row.width.rides = (head.row.width.rides ?? 0) + 1;
      }
      r.drill = false;
      delete r.unclear;
      continue;
    }
    const why = r.verdict === 'drill: common' || r.common ? undefined : widthReason(r.share, r.reachAll, w);
    if (!why) {
      // The floor (§5.239): named where it kept a reply out of the rule.
      const floor = r.verdict === 'drill: common' || r.common ? undefined : widthFloor(r.share, r.reachAll, w);
      if (floor) r.floor = floor;
      continue;
    }
    const kept = keptBy(r);
    if (kept) {
      r.width = { kind: 'kept', text: kept, was: drilled(r), before: before(r) };
      continue;
    }
    r.width = { kind: 'clickable', text: why, was: drilled(r), before: before(r) };
    r.drill = false;
    delete r.unclear;
    heads.set(r.path.join(' '), { line: r.line, row: r });
  }
  // A kept reply matters only where it is drilled, or something below it is.
  for (const r of rows) if (r.width?.kind === 'kept' && !r.width.was) r.width.was = rows.some((d) => d !== r && d.drill && d.path.length > r.path.length && starts(d.path, r.path));
}

/**
 * For the walk past the study's moves (§5.238): whether the judge will make a reply a clickable line by
 * the width rule (narrow, not common, not his, not at, above or below a line he keeps), and whether a
 * path lies below such a reply of the chapter (`replies`: the inventory's, with their shares and reach).
 * A reply above one of his own is left alone: the judge keeps it to carry his line.
 */
export function widthWalk(w: WidthRule, replies: readonly { path: readonly string[]; share: number; reachAll: number; common: boolean; owner: boolean }[]): { narrow(path: readonly string[], share: number, reach: number): boolean; below(path: readonly string[]): boolean } {
  const keep = [...(w.keep ?? []), ...(w.exceptions ?? [])].map((l) => sansOf(l)).filter((k) => k.length);
  const his = replies.filter((r) => r.owner).map((r) => r.path);
  const kept = (path: readonly string[]) => keep.some((k) => starts(path, k) || starts(k, path)) || his.some((h) => starts(h, path));
  const narrow = (path: readonly string[], share: number, reach: number) => !(reach >= GUIDE_REACH && share >= GUIDE_SHARE) && widthReason(share, reach, w) !== undefined && !kept(path);
  const heads = replies.filter((r) => !r.common && narrow(r.path, r.share, r.reachAll)).map((r) => r.path);
  return { narrow, below: (path) => heads.some((h) => path.length > h.length && starts(path, h)) };
}

/**
 * A reply the width rule makes a clickable line that the comment rules would not show as a line
 * (§5.239): under clickables' 5% likely and no move of ours in its next three hard, so not CRITICAL by
 * the measure (lint's UNLIKELY: the line comes out). Its answer goes in a sentence of the comment.
 * Where an only move makes it CRITICAL, lint says so; the judge cannot see that.
 */
export const isSentence = (r: Pick<JudgeRow, 'width' | 'share' | 'next' | 'hardest'>): boolean => r.width?.kind === 'clickable' && rareEasy(r);

/** Under clickables' 5% likely at its position and no move of ours in its next three hard: the comment rules make it a sentence. */
export const rareEasy = (r: Pick<JudgeRow, 'share' | 'next' | 'hardest'>): boolean => r.share >= 0 && r.share < UNLIKELY && !(r.next ?? (r.hardest ? [r.hardest] : [])).some((m) => m.cls === 'hard');

/**
 * A clickable line by the judge's letter (the measure, the hard bar, unclear with an easy answer) that the comment rules
 * make a sentence (§5.244): the batches wrote a sentence against the judge's "clickable" (pass2-rare-replies, decision
 * 2), since the floor lifts such replies out of the width rule's "narrow" and its A SENTENCE no longer came. Not a reply
 * that rides in a line above or stands below a narrow one: it is in that line already.
 */
const asSentence = (r: Pick<JudgeRow, 'share' | 'next' | 'hardest'>, v: string): string => ((v === 'clickable' || v === 'clickable: unclear, easy answer') && rareEasy(r) ? `A SENTENCE: ${v === 'clickable' ? 'a clickable line by the measure' : v.slice('clickable: '.length)}, under ${100 * UNLIKELY}% at its position and no move of ours in its next three hard (the comment rules)` : v);

/** The verdict as the judge shows it: the width rule's where it applies and changed something, else the letter's. */
export function shownVerdict(r: Pick<JudgeRow, 'verdict' | 'width' | 'share' | 'next' | 'hardest'> & Partial<Pick<JudgeRow, 'easyUnclear' | 'drill' | 'rides' | 'holds' | 'kept' | 'his' | 'unclear' | 'limit'>>): string {
  const w = r.width;
  if (w?.was && w.kind === 'clickable') return `${isSentence(r) ? 'A SENTENCE' : 'clickable'}: ${w.text} (the width rule)`;
  if (w?.was && w.kind === 'under') return 'clickable: below a narrow reply (the width rule)';
  if (w?.was && w.kind === 'kept') return `drilled: ${w.text} (the width rule would make it a clickable line)`;
  if (r.rides) return 'clickable: rides in the line above (top down)';
  if (r.holds?.length && r.drill && (r.verdict === 'clickable' || r.verdict === undefined)) return `drill: the line up to ${r.holds.length === 1 ? 'a reply' : `${r.holds.length} replies`} drilled below`;
  if (r.kept && r.verdict === 'clickable') return 'drilled: kept for a note';
  if (r.his === 'end' && r.verdict === 'clickable') return 'drilled: the end of his deeper line';
  if (r.limit !== undefined) return r.drill ? "A SESSION'S CALL: drilled now" : "A SESSION'S CALL: not drilled now";
  if (r.easyUnclear && !r.drill) return asSentence(r, 'clickable: unclear, easy answer');
  // One reply, one reading (§5.245, recut-small-chapters fault 1): a reply the measure calls a line that is drilled as
  // unclear read `clickable` in its column while the line above said it CARRIES it and --check listed no cut.
  if (r.drill && r.unclear?.length && (r.verdict === 'clickable' || r.verdict === undefined)) return 'drill: unclear (UNCLEAR, SO DRILLED)';
  return asSentence(r, r.verdict ?? 'not measured');
}

/** What the width rule did to a set of rows, counted (§5.238). */
export interface WidthCount {
  /** Replies it made clickable lines, where it changed something; `drilledHeads` of them drilled in the chapter now. */
  heads: number;
  drilledHeads: number;
  /** Replies below those that the judge drilled before the rule; `drilledUnder` of them drilled in the chapter now. */
  under: number;
  drilledUnder: number;
  kept: number;
  /** The chapter's drilled replies (stand `drilled`), and of them those the rule leaves (not a head, not below one). */
  chapterDrilled: number;
  left: number;
  /** The chapter's drilled replies the rule makes a line or carries where the judge would not drill them anyway (the measure's own cuts): what makes the head's numbers add up (§5.239). */
  quiet: number;
  /** Rows the judge drills, before the rule and after it. */
  drillsBefore: number;
  drillsAfter: number;
}

/** Whether the judge drilled a row the width rule took: by the letter or unclear, or (a head) by carrying a reply below. */
const wasDrilled = (r: JudgeRow) => {
  const b = r.width?.before;
  return (b !== undefined && b !== 'clickable' && b !== 'not measured' && !b.startsWith('to measure')) || (r.width?.kind === 'clickable' && (r.width.rides ?? 0) > 0);
};

export function widthCount(rows: readonly JudgeRow[]): WidthCount {
  const inChapter = rows.filter((r) => r.stand === 'drilled');
  const gone = (r: JudgeRow) => r.width?.kind === 'clickable' || r.width?.kind === 'under';
  const heads = rows.filter((r) => r.width?.kind === 'clickable' && r.width.was);
  const under = rows.filter((r) => r.width?.kind === 'under' && r.width.was);
  const after = rows.filter((r) => r.drill).length;
  return {
    heads: heads.length,
    drilledHeads: heads.filter((r) => r.stand === 'drilled').length,
    under: under.length,
    drilledUnder: under.filter((r) => r.stand === 'drilled').length,
    kept: rows.filter((r) => r.width?.kind === 'kept' && r.width.was).length,
    chapterDrilled: inChapter.length,
    left: inChapter.filter((r) => !gone(r)).length,
    quiet: inChapter.filter((r) => gone(r) && !r.width?.was).length,
    drillsBefore: after + rows.filter((r) => gone(r) && wasDrilled(r)).length,
    drillsAfter: after,
  };
}

/** The count as the judge's head line. */
export function widthCountText(c: WidthCount, w: WidthRule, from: string): string {
  return `The width rule (${from}: ${widthWords(w)}): ${c.heads} repl${c.heads === 1 ? 'y' : 'ies'} made clickable lines (${c.drilledHeads} drilled in the chapter now), ${c.under} below them ride in those lines (${c.drilledUnder} drilled now)${c.kept ? `, ${c.kept} kept whatever it says (his own, or named)` : ''}; of the chapter's ${c.chapterDrilled} drilled replies it leaves ${c.left}${c.quiet ? ` (${c.chapterDrilled} = ${c.drilledHeads} + ${c.drilledUnder} it takes + ${c.quiet} it takes that the measure cuts anyway, listed under "drilled replies the measure makes a clickable line" or below them + ${c.left} left)` : ''}. The judge drills ${c.drillsAfter} replies (${c.drillsBefore} without the rule).`;
}

/** What needs his answer and what does not (§5.325; the owner, 2026-12-24), said where the limits inform. */
export const LONGER_SHORTER = 'Longer needs no review where the reason is good, shorter goes into his review list first (the owner, 2026-12-24; PLAN.md §5.325).';

/** The limits as the judge's head line, where they inform (§5.316). `from`: where that is said. */
export function limitsText(rows: readonly JudgeRow[], w: WidthRule, from: string): string {
  const drilled = rows.filter((r) => r.limit !== undefined && r.drill && !r.rides).length;
  const out = rows.filter((r) => r.limit !== undefined && !r.drill && !r.rides).length;
  return `The limits on rarity and width inform, they decide nothing (${from}; the owner, 2026-12-23; PLAN.md §5.316): the hard and mid bars above, and the width rule's numbers (narrow: under ${w.narrow}% at its position, or ${w.narrow}% to under ${w.wide}% and reached less than ${oneIn(1 / w.oneIn)}${w.floor ? `; not where reached ${oneIn(1 / w.floor)} or more, the floor` : ''}). Only such a limit speaks against ${drilled} repl${drilled === 1 ? 'y' : 'ies'} drilled now, which stay${drilled === 1 ? 's' : ''} (never a cut), and leaves out ${out} not drilled now: each A SESSION'S CALL. ${LONGER_SHORTER}`;
}

const pct = (x: number) => (Number.isNaN(x) ? '  ?' : (100 * x).toFixed(0).padStart(3));

/** One row as a line of text, and under it what top down, the screen and Practical add. */
export function judgeRowText(r: JudgeRow): string {
  const h = r.hardest;
  const tags = `${r.common ? 'C' : ' '}${r.owner ? 'O' : ' '}${r.single ? 'S' : ' '}`;
  const out = [`${(h?.cls ?? '?').padEnd(4)} ${(h ? h.expLoss.toFixed(1) : '?').padStart(5)} | ${r.stand.padEnd(18)} | ${tags} ${pct(r.share)}% ${oneIn(r.reachAll).padStart(13)} | ${shownVerdict(r).padEnd(34)} | ${r.line}${h ? ` | hardest ${h.path.at(-1)} (found by ${(100 * h.pFind).toFixed(0)}%)` : ''}`];
  const w = r.width;
  if (w?.was && w.kind === 'clickable') out.push(`        THE WIDTH RULE: ${w.text}: not drilled for difficulty alone; ${isSentence(r) ? `A SENTENCE: under ${100 * UNLIKELY}% and no move of ours in its next three hard, so the comment rules show it as no line (lint's UNLIKELY): a sentence in the comment on our move before it says our answer${h ? ` (${h.cls} ${h.expLoss.toFixed(1)} on ${h.path.at(-1)}, found by ${(100 * h.pFind).toFixed(0)}%)` : ''}, unless lint finds the line CRITICAL (an only move)` : `a clickable line that shows our move${h ? ` (${h.cls} ${h.expLoss.toFixed(1)} on ${h.path.at(-1)}, found by ${(100 * h.pFind).toFixed(0)}%: the comment marks where a natural move loses)` : ''}`}. Without the rule: ${w.before}${w.rides ? `; ${w.rides} repl${w.rides === 1 ? 'y' : 'ies'} below that the judge drilled ride in this line` : ''}`);
  if (w?.was && w.kind === 'under') out.push(`        UNDER A CLICKABLE (the width rule): rides in the clickable line at ${w.head}; not counted as drilled. Without the rule: ${w.before}`);
  if (w?.was && w.kind === 'kept') out.push(`        KEPT (the width rule would make it a clickable line): ${w.text}. Without the rule too: ${w.before}`);
  if (r.undiscussed && hisChanged(r)) out.push(`        HIS, NOT DISCUSSED (the owner, 2026-12-06): a move of his judged as any built move (PLAN.md §5.258); the change goes into his review list, marked, never applied silently`);
  if (r.his === 'deep' && !r.undiscussed && ((r.verdict === 'clickable' && !r.drill) || w?.kind === 'kept')) out.push(`        HIS DEEPER LINE (the owner, 2026-12-01): kept drilled whatever a bar or the width rule says; the ${w?.kind === 'kept' ? 'width rule' : 'measure'} reads it as a clickable line, so it can be a question to him, never a cut`);
  if (r.his === 'single' && !r.undiscussed && !r.named && (r.verdict === 'clickable' || w?.kind === 'clickable') && !r.drill) out.push(`        HIS SINGLE-MOVE BRANCH (the owner, 2026-12-01): judged as any other: a clickable line, extended, or kept with the reason (rules.md section 3)`);
  if (r.his === 'end' && (r.verdict === 'clickable' || w?.kind === 'kept' || w?.kind === 'clickable')) out.push(`        THE END OF HIS DEEPER LINE (PLAN.md §5.242): a single-move branch of his below a deeper line of his that the judge reads as a clickable line: kept with that line, never a cut`);
  if (r.kept && (r.verdict === 'clickable' || w?.kind === 'kept')) out.push(`        KEPT FOR A NOTE (PLAN.md §5.242): ${r.kept}. Not a cut, not a miss`);
  if (r.untouched) out.push(`        UNTOUCHED (PLAN.md §5.243): at or below ${r.untouched}, his work in progress (audit.json's untouched): kept as it stands, judged by no check`);
  if (r.walkMove) out.push(`        OUR MOVE FROM THE WALK (PLAN.md §5.242): its class (${r.hardest?.cls} ${r.hardest?.expLoss.toFixed(1)}) comes from ${r.walkMove}, the walk's (the engine's) move, which the study does not have: the verdict hangs on it, so settle that move at Practical before the round`);
  if (r.floor) out.push(`        THE FLOOR: ${r.floor}; judged as before the rule: ${r.unclear?.length ? 'unclear, so drilled' : (r.verdict ?? 'not measured')}`);
  if (r.note?.to) out.push(`        PAST A NOTE: ${r.note.lines.length === 1 ? 'its line ends' : `${r.note.lines.length} of its lines end`} in a "transposes to" note within its next three moves; measured on where the position continues: ${r.note.to.join('; ')}`);
  else if (r.note) out.push(`        ENDS IN A NOTE (not followed: ${r.note.why}): the judge neither cuts it nor counts it; judge it where the position continues`);
  if (r.noPractical) out.push(`        PRACTICAL NOT ASKED: ${r.noPractical} after it is the ${r.beyond?.ours ? "walk's (the engine's)" : "line's"} move, never set against others: audit.ts practical with named candidates before the ops are written`);
  if (r.rides) out.push(`        RIDES IN THE LINE AT ${r.rides.head} (top down, the owner, 2026-11-30): part of that clickable line, not judged alone. Alone: ${r.rides.before}`);
  if (r.carries && r.holds?.length) out.push(`        CARRIES ${r.carries} (top down): drilled, the line up to ${r.carries === 1 ? 'a reply that stays' : `${r.carries} replies that stay`} drilled below: ${r.holds.slice(0, 3).join('; ')}${r.holds.length > 3 ? `; and ${r.holds.length - 3} more` : ''}`);
  if (r.unclear?.length) out.push(`        UNCLEAR, SO DRILLED (the owner, 2026-11-29): ${r.unclear.join('; ')}`);
  if (r.limit !== undefined && !r.rides) out.push(`        A SESSION'S CALL (PLAN.md §5.316): ${r.limit}. It stands as it is (${r.stand}): the number informs, it neither drills nor cuts; ${r.drill ? 'where the line ends is judged, and ending it here goes into his review list first' : `drilled where there is a good reason, said in one sentence in the report, without asking him${rareEasy(r) ? '; shown, it is a sentence (the comment rules)' : ''}`} (PLAN.md §5.325)`);
  if (r.easyUnclear && !r.drill && !r.width?.was && r.limit === undefined) out.push(`        UNCLEAR, EASY ANSWER: A CLICKABLE LINE (the owner, 2026-12-01; drilled before): ${r.easyUnclear.join('; ')}`);
  if (r.belowBar && !r.drill && !r.width?.was) out.push(`        UNDER THE HARD BAR: ${r.belowBar}: a clickable line that shows our move (the owner, 2026-12-01; drilled at the bar of 1 in 20,000 before)`);
  if (r.rarePractical && !r.width?.was) out.push(`        A SESSION'S CALL (PLAN.md §5.313): ${r.rarePractical}. It stands as it is (${r.stand}): this number alone neither drills nor cuts it; where the line ends is judged, with its reason in one sentence`);
  if (r.comment) out.push(`        IN A COMMENT on ${r.comment.line}: ${r.comment.text.replace(/\s*\n\s*/g, ' ')}${r.clickables ? ` (clickables: ${r.clickables})` : ''}`);
  if (r.stand === 'not in the chapter' && r.beyond) out.push(`        ${beyondText(r)}${r.clickables ? ` (clickables: ${r.clickables})` : ''}`);
  else if (r.stand === 'not in the chapter') out.push(`        NOT IN THE CHAPTER (${(100 * r.share).toFixed(1)}% at its position)${r.end ? ", at the line's last move and in no comment line" : ''}: before it is added anywhere, audit.ts difficulty --moves "${r.line} <our move>" and judge it like any other reply${r.clickables ? ` (clickables: ${r.clickables})` : ''}`);
  if (r.rare) out.push(`        COUNTED AT ITS OWN REACH: ${r.rare.row.line} (${r.rare.row.cls} ${r.rare.row.expLoss.toFixed(1)}) is met ${oneIn(r.rare.reach)} games, after ${r.rare.after}: too rare for its class (hard from ${oneIn(HARD_REACH)}, mid from ${oneIn(MID_REACH)}), so ${r.limit !== undefined ? 'the letter does not call this reply' : 'it does not make this reply'} ${r.rare.row.cls}`);
  if (r.test) out.push(`        TEST FIRST: ${r.test.ours} is ${r.test.behind.toFixed(2)} behind ${r.test.against[0]} at the screen: to Practical against ${r.test.against.join(' and ')} before this branch becomes a clickable line`);
  for (const g of r.practical) {
    const judgement = practicalKeeps(g, r) && h !== undefined && h.cls !== 'hard';
    out.push(`        Practical: ${g.ours} ${g.value.toFixed(1)} against ${g.other} ${g.otherValue.toFixed(1)} (${g.gap >= 0 ? '+' : ''}${g.gap.toFixed(1)}) at ${g.line}${judgement ? ` | A JUDGEMENT whatever the class: ${PRACTICAL_JUDGEMENT} or more above every other move asked` : ''}`);
  }
  return out.join('\n');
}

const MET: Record<Met, string> = { drilled: 'at a drilled position', comment: 'inside a comment line', 'line end': "at the line's last move", 'comment end': "at a comment line's last move", beyond: 'below a reply the walk found' };

/**
 * Where a likely reply in no line is to be shown in the comment on our move before it (§5.243): at a line's last move, and as
 * much at a position where the study drills other replies. Read at line ends only, the judge's check on a batch's base missed
 * 6... e6 at 1. Nc3 d5 2. d4 Bf5 3. f3 c6 4. e4 dxe4 5. fxe4 Bg6 6. Nf3 (58%, 1 in 2,521), which round 1 named once the
 * replies beside it were cut (pass2-small-nine): one reading, whatever stands beside the reply.
 */
export const shownAt = (met: string): boolean => met === 'line end' || met === 'drilled';

/** What the walk found and measured for a reply the study has nowhere, and what the judge asks of it. */
export function beyondText(r: JudgeRow): string {
  const b = r.beyond!;
  const head = `NOT IN THE CHAPTER (${(100 * r.share).toFixed(1)}% at its position), ${MET[b.met]}, in no comment line`;
  if (!b.ours) return `${head}: no move of ours measured (${b.none ?? 'none'}); the guide alone`;
  if (b.to) return `${head}: our move ${b.ours} reaches a position the study drills: in the study by another order: ${b.to} (the study's move, not the engine's; measured on there): ${r.drill ? `DRILL ${b.oursLine ?? `${r.line} ${b.ours}`}, then a "transposes to" note, never a copy` : 'a clickable line at most, which can say where it goes on'}`;
  const said = r.drill
    ? `DRILL ${b.oursLine ?? `${r.line} ${b.ours}`}${r.under ? ' (by the letter: it stands under a clickable line)' : ''}`
    : r.sentence
      ? `shown in a sentence of the comment before it, with ${r.sentence.ours}: "${r.sentence.text}"`
      : shownAt(b.met) && r.share >= GUIDE_SHARE
      ? `a likely reply in no line: show it in the comment at its position with our move, ${b.shown ?? b.ours}`
      : 'a clickable line at most';
  return `${head}: our move ${b.ours} (the measure's engine's best), measured: ${said}`;
}

/* ------------------------------------------------------------------ the judge as a check of a batch's result */

/**
 * `audit.ts judge --check` (§5.228): the judge on a batch's result, as a check with targets. The
 * comparison of two prepared batches (2026-11-29) found that one side never ran the judge on its own
 * result, and one command would have named five of its differences. A miss:
 * - a reply in a comment that the judge would drill (target 0). A common reply under a reply that
 *   is itself a clickable line rides in it (top down, §5.242) and is no miss; a hard or mid one is
 *   drilled, and the line up to it, so it counts;
 * - a reply the study has nowhere that the guide calls common (target 0);
 * - a position with three or more single-move branches (target 0).
 * To say why in the batch's report, not a miss: a reply not in the chapter that the measure would
 * drill if hard or mid (measured? the note gives its numbers), a drilled reply the measure makes a
 * clickable line (a cut it asks for: into his review list first where the limits inform (§5.325), or the reason it stays
 * said; the owner's own lines and replies under a clickable are left out), and a position with two single-move branches.
 */
export interface JudgeCheck {
  inComment: JudgeRow[];
  notInChapter: JudgeRow[];
  findings: SinglesAt[];
  toMeasure: JudgeRow[];
  /** Replies of 10% or more at the chapter's own line ends that no line has and that are not drilled: each shown in a comment with our move (§5.230). */
  likely: JudgeRow[];
  /** The likely replies a sentence of the comment shows with our answer (§5.256): shown, listed apart. */
  sentences?: JudgeRow[];
  cuts: JudgeRow[];
  /** Drilled replies, not his, that the rules of 2026-12-01 make clickable lines (§5.240): the hard bar of 1 in 5,000, or unclear with an easy answer. Out of `cuts`. */
  bars: JudgeRow[];
  /** Drilled replies that only Practical's 5+ on a move met more rarely than 1 in 5,000 speaks for (§5.313): kept, never a cut; where each line ends is a session's judgement. */
  calls: JudgeRow[];
  /** The limits inform (§5.316): what the judge would drill is a session's to drill with a good reason (§5.325), not a miss; `limitCalls` and `limitOut` are given. */
  inform?: true;
  /** Drilled replies only a limit on rarity or width speaks against (§5.316): kept, never a cut; each a session's call. */
  limitCalls?: JudgeRow[];
  /** Replies not drilled that only such a limit leaves out (§5.316): a session's call; one it has a good reason to drill is drilled without asking him (§5.325). */
  limitOut?: JudgeRow[];
  /** Replies drilled in the chapter that the width rule makes clickable lines (§5.238): each cut with everything below it, into the comment's line. */
  narrow: JudgeRow[];
  /** His deeper lines (§5.241) that the measure or the width rule reads as a clickable line: kept, not cut without his answer; one a clickable line would serve can be a question in his list (§5.325). */
  hisDeep: JudgeRow[];
  /** Drilled replies that ride top down in a clickable line above (§5.242): they go with its cut, in one round. */
  rides: JudgeRow[];
  /** His drilled replies, not discussed, that the judge changes (§5.258): each into his review list, marked; also listed in the part that changes it. */
  hisNotDiscussed?: JudgeRow[];
  /** Drilled replies the judge reads as clickable lines that are kept (§5.242): for a note, or the end of his deeper line. Not a cut, not a miss. */
  kept: JudgeRow[];
  /** Replies whose class comes from a move of ours the walk chose (§5.242): settle that move at Practical before the round. */
  walkMoves: JudgeRow[];
  /** The floor of "likely replies at a line's last move" (§5.242): reached 1 in this many games or more; `under`, how many it leaves out. */
  likelyFloor?: { oneIn: number; under: number };
  pairs: SinglesAt[];
  /** The walk past the study's moves was not run (a difficulty file without `beyond`): the check cannot say it named every reply. */
  notRun?: string;
  ok: boolean;
}

/**
 * A miss: a reply in a comment, or one the study has nowhere, that the judge would drill (a common
 * one under a clickable line is the top-down reading's; a hard or mid one counts either way); a
 * position with three or more single-move branches; the walk not run. Where the limits inform (§5.316) the first two are
 * no miss: the judge asking for a reply is no reason by itself to drill it (§5.325), so a session reads each one.
 */
/** The floor of the likely replies at a line's last move (§5.242; audit.json `likely.oneIn`): the batches used 1 in 20,000. */
export const LIKELY_ONE_IN = 20000;

export function judgeCheck(rows: readonly JudgeRow[], singles: readonly SinglesAt[], notRun?: string, opts: { likelyOneIn?: number; limits?: Limits } = {}): JudgeCheck {
  const inform = opts.limits === 'inform';
  // Since 2026-11-29 an unclear reply is drilled (§5.231); since §5.242 a reply the guide alone drills under a clickable line rides in it, not drilled: every row the judge drills counts.
  const asked = (r: JudgeRow) => r.drill;
  const inComment = rows.filter((r) => r.stand === 'in a comment' && asked(r));
  const notInChapter = rows.filter((r) => r.stand === 'not in the chapter' && asked(r));
  const findings = singles.filter((s) => s.kind === 'FINDING');
  // What the width rule makes a clickable line, or carries into one, is neither measured nor shown on its own (§5.238).
  const toMeasure = rows.filter((r) => r.stand === 'not in the chapter' && !r.drill && r.verdict !== 'clickable' && !r.width?.was);
  const likelyAll = rows.filter((r) => r.stand === 'not in the chapter' && (r.beyond ? shownAt(r.beyond.met) : r.end) && !r.drill && r.verdict === 'clickable' && r.share >= GUIDE_SHARE && r.width?.kind !== 'under');
  // A floor by reach (§5.242): the batches reached 1 in 20,000 or more often, a plain recapture a sentence.
  const likelyOneIn = opts.likelyOneIn ?? LIKELY_ONE_IN;
  const likelyReached = likelyAll.filter((r) => r.reachAll >= 1 / likelyOneIn);
  // A sentence that names the reply and our answer shows it (§5.256): listed apart, not as one to show.
  const likely = likelyReached.filter((r) => !r.sentence);
  const sentences = likelyReached.filter((r) => r.sentence);
  // His single-move branches count as a session's (§5.241); his deeper lines, their ends, what he named and a reply kept for a note are kept (§5.242).
  const reads = (r: JudgeRow) => r.stand === 'drilled' && r.verdict === 'clickable' && !r.drill && !r.named && !r.under && !r.width?.was && !(r.note && !r.note.to);
  const kept = rows.filter((r) => (reads(r) || r.width?.kind === 'kept') && r.his !== 'deep' && (r.kept !== undefined || r.his === 'end'));
  const cut = rows.filter((r) => reads(r) && !keptAsHis(r) && r.kept === undefined);
  const bars = cut.filter((r) => r.easyUnclear || r.belowBar);
  const cuts = cut.filter((r) => !bars.includes(r));
  const calls = rows.filter((r) => r.stand === 'drilled' && r.drill && r.rarePractical !== undefined && !r.width?.was);
  const limitCalls = rows.filter((r) => r.stand === 'drilled' && r.drill && r.limit !== undefined && !calls.includes(r));
  const limitOut = rows.filter((r) => (r.stand === 'in a comment' || r.stand === 'not in the chapter') && !r.drill && r.limit !== undefined);
  const narrow = rows.filter((r) => r.stand === 'drilled' && r.width?.kind === 'clickable' && r.width.was && !r.under);
  const pairs = singles.filter((s) => s.kind === 'JUDGEMENT');
  const hisDeep = rows.filter((r) => r.stand === 'drilled' && r.his === 'deep' && !r.undiscussed && ((r.verdict === 'clickable' && !r.drill) || r.width?.kind === 'kept'));
  const rides = rows.filter((r) => r.stand === 'drilled' && r.rides !== undefined);
  const walkMoves = rows.filter((r) => r.walkMove !== undefined);
  const hisNotDiscussed = rows.filter((r) => r.undiscussed && hisChanged(r));
  return { inComment, notInChapter, findings, toMeasure, likely, sentences, cuts, bars, calls, ...(inform ? { inform: true as const, limitCalls, limitOut } : {}), narrow, hisDeep, rides, hisNotDiscussed, kept, walkMoves, likelyFloor: { oneIn: likelyOneIn, under: likelyAll.length - likelyReached.length }, pairs, ...(notRun ? { notRun } : {}), ok: (inform ? 0 : inComment.length + notInChapter.length) + findings.length === 0 && !notRun };
}

/** Every drilled reply the check reads as a clickable line, whichever rule makes it one: the cuts `grow` makes on its own tree (§5.307). Where the limits inform (§5.316) none rests on a bar or the width alone. */
export const checkCuts = (c: Pick<JudgeCheck, 'cuts' | 'bars' | 'narrow'>): JudgeRow[] => [...c.cuts, ...c.bars, ...c.narrow];

export function judgeCheckText(c: JudgeCheck, chapter: Chapter): string {
  const out: string[] = [];
  const row = (r: JudgeRow) => `        ${r.beyond?.oursLine ?? r.line} (${(100 * r.share).toFixed(1)}%, ${oneIn(r.reachAll)}): ${r.unclear?.length ? `drill: unclear (${r.unclear.join('; ')})` : shownVerdict(r)}${r.hardest ? `; ${r.hardest.cls}, expected loss ${r.hardest.expLoss.toFixed(1)} on ${r.hardest.path.at(-1)}` : ''}${r.comment ? `; in the comment on ${r.comment.line}` : ''}${r.beyond ? `; ${MET[r.beyond.met]}` : ''}${r.undiscussed && r.limit !== undefined ? '; HIS, NOT DISCUSSED (nothing changes while it stands; ending it is a question to him, §5.258)' : r.undiscussed ? '; HIS, NOT DISCUSSED (judged as any built move, into his review list, §5.258)' : r.his === 'single' ? '; HIS SINGLE-MOVE BRANCH (judged as any other, §5.241)' : r.his === 'end' ? '; THE END OF HIS DEEPER LINE (kept, §5.242)' : ''}`;
  const part = (miss: boolean, name: string, target: string, list: readonly string[]) => {
    out.push(`${miss ? (list.length ? 'MISS' : 'ok  ') : 'SAY '}  ${name}: ${list.length}${target}`);
    for (const x of list) out.push(x);
  };
  const addWords = "drill one without asking him where the reason is good, said in one sentence in the report with the moves added; that the judge asks for it is no reason by itself (the owner, 2026-12-24; PLAN.md §5.325)";
  const cutWords = 'a cut it asks for: it shortens a drilled line, so it goes into his review list first and is made after his answer, or the reason it stays is said in the report (the owner, 2026-12-24; PLAN.md §5.325)';
  out.push('== the judge as a check of the result (judge --check):');
  if (c.inform) part(false, 'replies in a comment the judge would drill', `: ${addWords}`, c.inComment.map(row));
  else part(true, 'replies in a comment the judge would drill', ' (target 0; an unclear one counts: drilled; one that rides top down in a clickable line above does not)', c.inComment.map(row));
  if (c.notRun) out.push(`MISS  the walk past the study's moves: NOT RUN (${c.notRun}): the replies the study has nowhere are named by the guide alone and not measured; run audit.ts difficulty with --inventory and --cache, then judge again`);
  if (c.inform) part(false, 'replies not in the chapter the judge would drill', `: each with the move named (measured by the walk past the study's moves); ${addWords}`, c.notInChapter.map(row));
  else part(true, 'replies not in the chapter the judge would drill', ' (target 0; measured by the walk past the study\'s moves, through to where our move is easy: drill each with the move named, or explain it)', c.notInChapter.map(row));
  part(true, 'positions with three or more single-move branches', ' (target 0)', c.findings.map((s) => `        ${singlesText(s, chapter)}`));
  part(false, 'replies not in the chapter to measure (drilled if hard or mid)', ': the report gives each one its numbers, or it is measured now', c.toMeasure.map(row));
  part(false, `likely replies (10% or more${c.likelyFloor ? `, reached ${oneIn(1 / c.likelyFloor.oneIn)} or more` : ''}) at a line's last move in no line (or beside the drilled replies at a position, §5.243)`, `${c.likelyFloor?.under ? ` (${c.likelyFloor.under} rarer left out, under audit.json's likely.oneIn)` : ''}: each shown in the comment there with our move (clickables' rule; a plain recapture is a sentence), or the reason said`, c.likely.map((r) => `${row(r)}${r.beyond?.shown ? `; show ${r.beyond.shown}` : ''}${r.noPractical ? `; PRACTICAL NOT ASKED: ${r.noPractical} is the walk's (the engine's) move: audit.ts practical with it and the other candidates named before it is written` : ''}`));
  if (c.sentences?.length) part(false, 'likely replies a sentence of the comment shows', ': the reply and our answer named in one sentence of the comment on our move before it (PLAN.md §5.256), as a clickable line would show them; nothing to do', c.sentences.map((r) => `${row(r)}; with ${r.sentence!.ours}: "${r.sentence!.text}"`));
  part(false, 'drilled replies the measure makes a clickable line', `: ${c.inform ? cutWords : 'a cut it asks for, made or the reason said in the report'} (his deeper lines left out; his single-move branches counted)`, c.cuts.map(row));
  if (c.inform) part(false, 'drilled replies unclear with an easy answer', `: ${cutWords}. His rule of 2026-12-01, no limit on rarity or width; once cut it stands in the comment on our move before it, as a clickable line that shows our move; his deeper lines are kept and not listed`, c.bars.map((r) => `${row(r)}; ${(r.easyUnclear ?? []).join('; ')}`));
  else part(false, 'drilled replies the rules of 2026-12-01 make a clickable line (the hard bar, unclear with an easy answer)', `: each cut with everything below it into the comment on our move before it, as a clickable line that shows our move (a sentence where the comment rules make it one); his deeper lines are kept and not listed, his single-move branches are; a reply you find sharp is named in the report's head as his to keep drilled, not drilled by you`, c.bars.map((r) => `${row(r)}; ${r.easyUnclear ? `unclear, easy answer (${r.easyUnclear.join('; ')})` : `under the hard bar (${r.belowBar})`}`));
  part(false, "drilled replies only Practical's word on a rare move of ours speaks for", `: kept, never a cut (the owner, 2026-12-22; PLAN.md §5.313): our move is 5 or more above every other but met more rarely than ${oneIn(PRACTICAL_REACH)}; where each line ends is the session's judgement, with its reason in one sentence${c.inform ? ', and one it would end sooner goes into his review list first (PLAN.md §5.325)' : ''}`, c.calls.map((r) => `${row(r)}; ${r.rarePractical}`));
  if (c.inform) {
    part(false, 'drilled replies only a limit on rarity or width speaks against', ": kept, never a cut (the owner, 2026-12-23; PLAN.md §5.316): the hard bar, the mid bar and the width rule are numbers; where each line ends is the session's judgement, and one it would end sooner goes into his review list first, with the reason (PLAN.md §5.325)", (c.limitCalls ?? []).map((r) => `${row(r)}; ${r.limit}`));
    part(false, 'replies not drilled that only a limit on rarity or width leaves out', ": a session's call; one it has a good reason to drill is drilled without asking him, the reason in one sentence in the report (PLAN.md §5.325)", (c.limitOut ?? []).map((r) => `${row(r)}; ${r.limit}`));
  } else part(false, 'drilled replies the width rule makes a clickable line', ': each cut with everything below it, into the comment on our move before it as a clickable line that shows our move (a natural move that loses marked); a narrow reply you find sharp is named in the report\'s head as his to keep drilled, not drilled by you', c.narrow.map((r) => `${row(r)}${r.width?.rides ? `; ${r.width.rides} drilled below it go with it` : ''}`));
  part(false, "his deeper lines the measure or the width rule reads as a clickable line", `: kept drilled, never cut${c.inform ? ' without his answer' : ''} (the owner, 2026-12-01: "if I've made somewhat deep continuations, it's probably because I think that the position deserves it"); ${c.inform ? "one a clickable line would serve can be a question in his review list, with the reason and what it saves (audit.ts cost), but not again about a line he decided without something new (PLAN.md §5.325)" : "one that looks unwarranted is a question to him in the report's head, with audit.ts cost's numbers"}`, c.hisDeep.map((r) => `${row(r)}${r.width?.kind === 'kept' ? ' (the width rule)' : ' (the measure)'}`));
  if (c.hisNotDiscussed?.length) part(false, 'his moves, not discussed, that the judge changes', `: his moves are not absolute unless discussed (the owner, 2026-12-06; PLAN.md §5.258): ${c.inform ? 'each change goes into his review list first, of high priority, and is made after his answer (PLAN.md §5.325)' : "each change made like a session's and put in his review list, of high priority, never applied silently"} (also listed in the part above that changes it)`, c.hisNotDiscussed.map(row));
  part(false, 'drilled, rides in a clickable line above', ': top down (the owner, 2026-11-30; PLAN.md §5.242): each goes with the cut of the line it rides in (named after it), in the same ' + (c.inform ? 'question to him' : 'round') + '; nothing to decide on its own', (c.rides ?? []).map((r) => `${row(r)}; rides in ${r.rides!.head}; alone: ${r.rides!.before}`));
  part(false, 'kept, not a cut (a note, the end of his deeper line)', ': kept whatever the measure says (PLAN.md §5.242); nothing to do', (c.kept ?? []).map((r) => `${row(r)}${r.kept ? `; kept for a note: ${r.kept}` : ''}`));
  part(false, 'verdicts that rest on a move of ours the walk chose', ': the class comes from the walk\'s (the engine\'s) move at a position the study has without a move of ours; settle that move at Practical (named candidates) before the round, or the verdict can turn once it is chosen (PLAN.md §5.242)', (c.walkMoves ?? []).map((r) => `${row(r)}; from ${r.walkMove}`));
  part(false, 'positions with two single-move branches', ': a judgement, each named in the report with its reason', c.pairs.map((s) => `        ${singlesText(s, chapter)}`));
  const proposed = c.inform ? c.inComment.length + c.notInChapter.length : 0;
  if (proposed) out.push(`${proposed} repl${proposed === 1 ? 'y' : 'ies'} the judge would add to what is drilled: a session's to drill, each with a good reason of its own (PLAN.md §5.325).`);
  const cutting = c.inform ? c.cuts.length + c.bars.length : 0;
  if (cutting) out.push(`${cutting} drilled repl${cutting === 1 ? 'y' : 'ies'} the judge would cut: for his review list, or kept with the reason said (PLAN.md §5.325).`);
  out.push(c.ok ? 'Every target of the judge is met.' : c.inform ? 'The judge MISSED a target: extend the single-move branches it names where the reason is good (no review needed), put one that should become a clickable line in his review list, or say why each stays, and run the walk where it was not run.' : 'The judge MISSED a target: drill what it names, or explain each one to the owner in the report and the list (high priority).');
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
  /** Drilled before and not now, with only a limit on rarity or width against them (§5.316): a session's call, neither drilled nor cut by the judge, so not in `drills`. */
  calls?: number;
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
  const drills = were.filter((r) => r.drill && r.limit === undefined);
  const calls = were.filter((r) => r.limit !== undefined && !o.drilledNow(r.path)).length;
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
  return { replies: were.length, unmeasured: were.filter((r) => !r.hardest).length, drills: drills.length, ...(calls ? { calls } : {}), missing, otherWay: drilledRows.filter((r) => (r.verdict === 'clickable' && r.limit === undefined) || r.width?.kind === 'clickable' || r.width?.kind === 'under').length, now: drilledRows.length, ...(inComments ? { inComments } : {}), ...(lost.length ? { goneFromComments: lost } : {}) };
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

/**
 * The lines by which `lint --stands` may name a CRITICAL the batch keeps at a comment (§5.238, §5.239):
 * the commented move's line from move 1, and the critical line's from move 1, to its first move (the
 * reply) and whole. `line`: the finding's line index in the comment.
 */
export function standsLines(text: string, at: readonly string[], after: Position, before: Position | undefined, line: number | undefined, lineOf: (path: readonly string[]) => string): string[] {
  const p = linePlaces(text, at, after, before).find((x) => x.index === line);
  return [lineOf(at), ...(p ? [lineOf(p.path.slice(0, p.start.length + 1)), lineOf(p.path)] : [])];
}

/**
 * A proof line beside a kept critical line (§5.242): the comment's line `index` has a move marked ?, ?? or ?! (our natural
 * move that loses) and starts with the same reply as one of the `critical` lines a batch keeps (`lint --stands`). Such a
 * line shows why the critical one is there; lint's UNLIKELY on it is no finding.
 */
export function proofLine(text: string, at: readonly string[], after: Position, before: Position | undefined, index: number, critical: readonly number[]): boolean {
  const played = playedLines(text, after, before);
  if (!played[index]?.line.moves.some((m) => m.glyph !== undefined && m.glyph.includes('?'))) return false;
  const places = linePlaces(text, at, after, before);
  const reply = (k: number) => {
    const p = places.find((x) => x.index === k);
    return p && p.path.length > p.start.length ? p.path.slice(0, p.start.length + 1).map(bare).join(' ') : undefined;
  };
  const mine = reply(index);
  return mine !== undefined && critical.some((k) => k !== index && reply(k) === mine);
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
 * drill a reply the line shows (an unclear one too, §5.231; one that rides top down is not drilled, §5.242),
 * else "clickable", with a word where only a limit on rarity or width leaves one out (§5.316); undefined when it has no row for one.
 */
export function judgeWord(rows: readonly JudgeRow[], place: LinePlace): string | undefined {
  const mine = rows.filter((r) => r.stand === 'in a comment' && inLine(place, r.path));
  if (!mine.length) return undefined;
  if (mine.some((r) => r.drill)) return 'DRILL';
  return mine.some((r) => r.limit !== undefined) ? "clickable (a session's call: only a limit leaves it out)" : 'clickable';
}
