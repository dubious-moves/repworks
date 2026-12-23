// Growing a system's subtree under the audit's own rules (PLAN.md §5.289): `audit.ts grow`. Comparing two systems meant a
// batch writing its own tree builder (bf5-systems-2026-12-15: both trees built twice, six rounds of apply and judge for one
// of them, the close-call rules applied by hand as forced moves). Here the growing is one command:
//
// - our move at a position is chosen by `chooseMove`, which holds every rule of rules.md section 2 a tool can apply (below),
//   and says what it still needs asked (a named candidate at depth 5, the contenders at depth 7, Stockfish) rather than
//   deciding short of it;
// - the opponent's replies come from the explorer's games after our move, with the judge's own shares, bars and width rule
//   (`replyKind`), the most reached position first, so a budget stops it with the most reached part done;
// - one position is one node, whatever move orders reach it: a second order adds its reach and is written as a note;
// - the drilled replies are the judge's (`drilledBy` reads its rows), and the comments are written in the house style from
//   its verdicts (`treeLines`): a clickable line, a sentence, a "transposes to" note.
//
// Pure: positions, rows and games come in, a tree, a choice or lines go out. The command (audit.ts) asks Practical, the
// explorer, ChessDB and Stockfish, and runs the judge.
import { Chess, type Position } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSan, parseSan } from 'chessops/san';
import { positionKeyOf } from '../../src/core/chess/positionKey.ts';
import type { CompactExplorer } from '../../src/core/explorer/providers.ts';
import { PE_DEFAULTS, UNVALUED_MAX } from '../../src/core/explorer/search.ts';
import { lineText } from '../../src/core/study/search.ts';
import { UNLIKELY } from './clickables.ts';
import { GUIDE_REACH, GUIDE_SHARE, MID, lowestBar } from './difficulty.ts';
import { oneIn } from './inventory.ts';
import { LIKELY_ONE_IN, widthReason, WIDTH_DEFAULT, type Limits, type WidthRule } from './judge.ts';
import { FLAG_CP } from './judge.ts';
import { WON_CP } from './engine.ts';
import { WALK_SHARE } from './beyond.ts';
import type { PositionKey } from '../../src/core/chess/positionKey.ts';
import { parseGames } from '../../src/core/pgn/parse.ts';
import { writeChapter } from '../../src/core/pgn/write.ts';
import type { Chapter, MoveNode, RootNode } from '../../src/core/study/model.ts';
import { placesOf } from './notes.ts';
import { applyOps, type Ops } from './ops.ts';
import { chapterName, isTransposeNote, lineOf, nodeAtSans, sansOf, transposeNotes, visits } from './study.ts';
import { clearlySafer, conflictOf, CONFLICT_DEFAULTS, enginesGap, replyName, riskOf, riskText, RISK_DEFAULTS, type ReplyValue } from './risk.ts';

const bare = (s: string) => s.replace(/[+#!?]/g, '');
const same = (a: string, b: string) => bare(a) === bare(b);

/* ------------------------------------------------------------------ the numbers of a choice */

/**
 * The numbers of the choice (rules.md section 2; each the coordinator's or the tools' reading where he gave none, in
 * audit.json's `grow` to change): Practical within `close` points is a close call (the 3 points of the system test and of
 * the sibling rule); a named candidate (the siblings' move, a plan move, a transposition) up to `contend` behind at depth 5
 * is still asked at depth 7 (the bf5 batch's depth 7 moved a gap by up to 2.2); an engine is clearly for a move from
 * `engineGap` centipawns (ChessDB's sweep bar, 0.30); a pick on under `few` games gives way to one on `many` or more;
 * `risk`: risk.ts's numbers (the common replies, the margin of a clearly safer move, what is good and bad).
 */
export const GROW_DEFAULTS = { close: 3, contend: 5, engineGap: 30, few: 10, many: 50, thin: 20, contenders: 5, risk: RISK_DEFAULTS, sharp: { only: 100, tactic: 50 }, conflict: CONFLICT_DEFAULTS, cdbTie: { gap: 15, gapBad: 10 } };
export type GrowNumbers = typeof GROW_DEFAULTS;

/** One candidate at one depth, from our side: Practical's value where it may be read, what it said where not, and the results beside it. */
export interface Row {
  san: string;
  /** Practical's value, read: a value, at the depth asked, not resting on unvalued replies. */
  value?: number;
  /** What Practical said where it is not read (UNVALUED, short of its depth). */
  said?: number;
  /** The share of its likely replies with no ChessDB value (§5.245); from UNVALUED_MAX the value is not read. */
  unvalued?: number;
  /** Why it is not read, in words. */
  short?: string;
  games: number;
  /** The prepared score, in percent. */
  prep?: number;
  /** ChessDB's eval of the move, centipawns from our side. */
  cdb?: number;
  /** The replies after it of 2% or more, each with Practical's value after it (the report's `--replies`): what risk.ts reads. */
  replies?: ReplyValue[];
  /** Its value is Practical's with Maia's replies (practical.ts --maia-only), put in for a row Practical did not read (`withMaia`). */
  by?: 'maia';
  /** What Practical said before Maia's value was put in, in words. */
  maiaWas?: string;
}

/** A candidate as scripts/practical-lib.ts reports it, as far as a row reads it. */
export interface ReportCandidate {
  san: string;
  state?: string;
  reason?: string;
  value?: number;
  depth?: number;
  complete?: boolean;
  stopped?: string;
  unvalued?: number;
  games?: number;
  prepScore?: number;
  cdb?: number;
  replies?: readonly { san: string; share: number; v: number; move?: string | null }[];
}

/** A report's candidates as rows, from our side (`white`: we are White; ChessDB's eval is written from White's). */
export function rowsOf(candidates: readonly ReportCandidate[], white: boolean, depth: number): Row[] {
  return candidates.map((c) => {
    const said = typeof c.value === 'number' ? c.value : undefined;
    const short = c.state !== undefined && c.state !== 'value'
      ? `${c.state}${c.reason ? ` (${c.reason})` : ''}`
      : said === undefined
        ? 'no value'
        : c.stopped && c.stopped !== 'maxPly'
          ? `not complete (stopped: ${c.stopped})`
          : typeof c.depth === 'number' && c.depth < depth && !c.complete
            ? `not complete (d${c.depth} of d${depth})`
            : (c.unvalued ?? 0) >= UNVALUED_MAX
              ? `UNVALUED ${Math.round(100 * c.unvalued!)}%`
              : undefined;
    return {
      san: c.san,
      ...(short === undefined && said !== undefined ? { value: said } : {}),
      ...(said !== undefined ? { said } : {}),
      ...((c.unvalued ?? 0) > 0 ? { unvalued: c.unvalued! } : {}),
      ...(short ? { short } : {}),
      games: c.games ?? 0,
      ...(typeof c.prepScore === 'number' ? { prep: 100 * c.prepScore } : {}),
      ...(typeof c.cdb === 'number' ? { cdb: white ? c.cdb : -c.cdb } : {}),
      ...(c.replies?.some((r) => r.share >= 0.02 && Number.isFinite(r.v)) ? { replies: c.replies.filter((r) => r.share >= 0.02 && Number.isFinite(r.v)).map((r) => ({ san: r.san, share: r.share, v: r.v, ...(r.move ? { move: r.move } : {}) })) } : {}),
    };
  });
}

export type Rule =
  | 'forced'
  | 'Practical'
  | 'the engines decide'
  | 'the plan move'
  | 'a transposition'
  | "the siblings' move"
  | 'the data-backed move'
  | 'the safer move'
  | 'ChessDB decides'
  | 'Stockfish decides'
  | 'Stockfish, no row'
  | 'Practical with Maia'
  | 'the engines outweigh Practical'
  | 'ChessDB breaks the tie';

/** The Stockfish screen's row at the position (audit.ts moves' own search: 1,000,000 nodes, three lines), centipawns from our side. */
export interface ScreenTop {
  san: string;
  cp: number;
}

export interface ChooseIn {
  /** Depth 5 over the panel's rows and every candidate named so far. */
  rows5: readonly Row[];
  /** Depth 7 on the contenders, once asked. */
  rows7?: readonly Row[];
  /** The system's move here, whatever the measures say: chosen, its numbers logged beside the reason. */
  forced?: { move: string; reason: string };
  /** A plan move of the system: kept against an edge under `close` where no engine is clearly against it. */
  prefer?: { move: string; reason: string };
  /** The candidates after which the position continues in the study or the tree already (less theory, rules.md section 1). */
  transposes?: readonly { move: string; to: string }[];
  /** The move the sibling replies are met with (two or more of them), and those replies in words. */
  sibling?: { move: string; text: string };
  /** Stockfish 19's score of a candidate, centipawns from our side, once asked. */
  sf?: ReadonlyMap<string, number>;
  /** The screen's best moves at the position; absent: not screened. */
  screen?: readonly ScreenTop[];
  /** Stockfish's best where Practical has no row at all. */
  best?: string;
  /**
   * Practical at depth 5 with Maia's likelihood for the replies (practical.ts --maia-only), asked where Practical has no row
   * or its top rests on UNVALUED replies, before the engines decide (his rule of 2026-12-16: "practical eval should have
   * more weight than raw Stockfish"); [] when it was asked and gave nothing.
   */
  rowsMaia?: readonly Row[];
  /** The position, for the sharpness test (checks, captures, the side to move in check). */
  fen?: string;
  /** Where we are, for the risk of each candidate (risk.ts): how often the position is reached, the judge's lowest bar as a reach, and the ply of the reply after our move. */
  at?: { reach: number; bar: number; ply: number };
  numbers?: Partial<GrowNumbers>;
}

export interface Chosen {
  move: string;
  rule: Rule;
  /** The decision in words, with the numbers that decide. */
  why: string;
  /** Every number gathered, as calls.json keeps it. */
  numbers: string;
  /**
   * CLOSE: decided inside `close` points (by fit, an engine, the siblings) or the top leads by less; ASK: a judgement the
   * measures point two ways on, for the batch and his list; SIBLING DIFFERS: our move is not the siblings', so its comment
   * says why; FLAG: the screen has our move 0.50 or more behind its best, settled at Practical; RISK: chosen as the safer
   * move over Practical's pick, at depth 7; ASK also where our move has a common reply under 50 and a candidate within
   * `contend` is clearly safer; TRAP: our move's edge rests on one reply while another common reply is under 50 (a name
   * for the call). After the tree is grown (growrun.ts `riskAfter`): UNDER 50, a common reply where we score under 50
   * once the lines below are counted; RISK UNPROVEN, a RISK choice the scores at depth do not bear out.
   */
  flags: string[];
  /** The risk of our move and of the candidates beside it (risk.ts): the worst common reply and the spread, in words and as numbers. */
  risk?: { text: string; worst?: number; spread?: number; under?: number };
  /** The move Practical would have picked alone, where another rule decided. */
  practical?: string;
  /**
   * The engines' best reply to our move (his rule of 2026-12-16): ChessDB's first, else Stockfish 19's, whatever its share,
   * with our side's eval after it (centipawns) and how many of the games after our move found it. Named in the risk
   * (`REFUTATION`) where it is worse for us than the worst common reply: a reply that can happen, not a common one.
   */
  refutation?: { san: string; cp: number; by: string; found?: number; of?: number };
  /** The rows the decision weighed (the contenders it compared, and the rows its words name with a reason): the lost-row check reads it. */
  weighed?: string[];
}

/** The engines' best reply in words, as the risk names it: "REFUTATION 9... Nxd4: found by 2 of 22, ChessDB +1.31 for Black". */
export function refutationText(ply: number | undefined, r: NonNullable<Chosen['refutation']>, white: boolean): string {
  const them = white ? 'Black' : 'White';
  const eval_ = r.cp <= 0 ? `${pawn(-r.cp)} for ${them}` : `${pawn(r.cp)} for us`;
  return `REFUTATION ${replyName(ply, r.san)}: ${r.of !== undefined ? `found by ${(r.found ?? 0).toLocaleString('en')} of ${r.of.toLocaleString('en')}` : 'no games after our move'}, ${r.by} ${eval_}`;
}

/** What `chooseMove` needs asked before it decides: nothing is decided short of it. */
export interface Needs {
  /** Candidates to add at depth 5 (named beside the panel's rows). */
  d5?: string[];
  /** The contenders at depth 7. */
  d7?: string[];
  /** Stockfish on these moves. */
  sf?: string[];
  /** Stockfish's best at the position (Practical has no row). */
  best?: true;
  /** Practical with Maia's replies (no row, or the top UNVALUED). */
  maia?: true;
}

/**
 * SHARP (the owner, 2026-12-16: "Only in critical / sharp lines would we let pure chessdb/stockfish dictate the moves
 * completely"): a position where the engines may decide alone, by a stated test on the Stockfish screen's lines (our side):
 * - an only move: the best leads the second by `only` centipawns or more (100), or the screen has one line;
 * - a tactic: the best is a check, a capture or a promotion and leads the second by `tactic` or more (50);
 * - we are in check.
 * The words, or undefined: not sharp (a move resting on the engines there is ENGINE ONLY).
 */
export function sharpness(fen: string | undefined, screen: readonly ScreenTop[] | undefined, n: { only: number; tactic: number } = GROW_DEFAULTS.sharp): string | undefined {
  const pos = fen ? Chess.fromSetup(parseFen(fen).unwrap()).unwrap() : undefined;
  if (pos?.isCheck()) return 'we are in check';
  const [a, b] = screen ?? [];
  if (!a) return undefined;
  if (!b) return `an only move: the screen has ${a.san} alone`;
  const gap = a.cp - b.cp;
  if (gap >= n.only) return `an only move: ${a.san} ${pawn(a.cp)}, ${pawn(gap).replace('+', '')} above ${b.san} ${pawn(b.cp)}`;
  const m = pos ? parseSan(pos, a.san) : undefined;
  const forcing = /[+#x=]/.test(a.san) || (m !== undefined && pos !== undefined && 'to' in m && pos.board.get(m.to) !== undefined);
  if (forcing && gap >= n.tactic) return `a tactic: ${a.san} (a check, capture or promotion) ${pawn(a.cp)}, ${pawn(gap).replace('+', '')} above ${b.san} ${pawn(b.cp)}`;
  return undefined;
}

/** A choice that rests on the engines alone marked: SHARP where the position passes the test, else ENGINE ONLY (his rule of 2026-12-16). */
function engineMarked(c: Chosen, o: Pick<ChooseIn, 'fen' | 'screen' | 'rowsMaia'>, n: { only: number; tactic: number }): Chosen {
  const sharp = sharpness(o.fen, o.screen, n);
  // What Practical with Maia's replies made of the move chosen (`withMaia` names the rest).
  const m = o.rowsMaia?.length ? find(o.rowsMaia, c.move) : undefined;
  const maia = o.rowsMaia?.length ? (m?.value !== undefined ? '' : ` Practical with Maia's replies ${m ? `does not read ${c.move} either (${m.short ?? v1(m.said)})` : `has no row for ${c.move}`}.`) : o.rowsMaia ? " Practical with Maia's replies gave no row either." : '';
  return sharp
    ? { ...c, why: `${c.why}${maia} SHARP (${sharp}): the engines may decide here (his rule of 2026-12-16); explore it deeply (grow --explore-out).`, flags: [...new Set([...c.flags, 'SHARP'])] }
    : { ...c, why: `${c.why}${maia} ENGINE ONLY: the move rests on the engines alone, acceptable in a trial, never in the repertoire (his rule of 2026-12-16): explore it, or decide it by hand.`, flags: [...new Set([...c.flags, 'ENGINE ONLY'])] };
}

const v1 = (x: number | undefined) => (x === undefined ? '-' : x.toFixed(1));
const pawn = (cp: number | undefined) => (cp === undefined ? '?' : `${cp > 0 ? '+' : ''}${(cp / 100).toFixed(2)}`);
const find = (rows: readonly Row[] | undefined, san: string) => rows?.find((r) => same(r.san, san));

/** How far a row stands under a value, in words: never "NaN" (the batch h4-plan-2026-12-16: "g4 was NaN under"), a row Practical does not read said as such. */
export function underText(top: number, r: Row | undefined): string {
  if (!r) return 'not a row Practical gave';
  if (r.value !== undefined) return `${v1(top - r.value)} under`;
  if (r.said !== undefined) return `${v1(top - r.said)} under and not read (${r.short ?? 'no value'})`;
  return `not valued (${r.short ?? 'no value'})`;
}

/** Every number of a position in one line: Practical at each depth, the games, ChessDB, Stockfish. */
export function numbersText(o: Pick<ChooseIn, 'rows5' | 'rows7' | 'sf' | 'screen'>): string {
  const rowText = (r: Row) => `${r.san} ${v1(r.value ?? r.said)}${r.short ? ` (${r.short})` : ''}`;
  const by = (rows: readonly Row[]) => [...rows].sort((a, b) => (b.value ?? b.said ?? -1) - (a.value ?? a.said ?? -1));
  const out: string[] = [];
  if (o.rows7?.length) out.push(`Practical d7 ${by(o.rows7).map(rowText).join(', ')}`);
  out.push(`Practical d5 ${by(o.rows5).map(rowText).join(', ')}`);
  const named = o.rows7?.length ? by(o.rows7) : by(o.rows5).slice(0, 5);
  out.push(`games ${named.map((r) => `${r.san} ${r.games.toLocaleString('en')}${r.prep !== undefined ? ` (prepared ${v1(r.prep)})` : ''}`).join(', ')}`);
  if (named.some((r) => r.cdb !== undefined)) out.push(`ChessDB ${named.map((r) => `${r.san} ${pawn(r.cdb)}`).join(', ')}`);
  if (o.sf?.size) out.push(`Stockfish 19 ${[...o.sf].map(([san, cp]) => `${san} ${pawn(cp)}`).join(', ')}`);
  else if (o.screen?.length) out.push(`Stockfish 19 (the screen) ${o.screen.map((t) => `${t.san} ${pawn(t.cp)}`).join(', ')}`);
  return out.join('; ');
}

/**
 * REFUTED (the owner, 2026-12-16, "Add refutation rule"; his words on the case: "I saw that the dubious 9. O-O-O was chosen
 * here, despite the -1.25 chessdb eval. The refutation can be hard to spot, but 2 people out of 22 found it and I don't
 * think the risk is worth it when there are other decent alternatives"): a move of ours both engines put `gap` centipawns
 * or more behind their best and at `at` or below, from our side. ChessDB reads the rows' evals (its best: the best row's);
 * Stockfish 19 the screen's lines and the moves searched by name (its best: the best of them). Where one engine has no
 * eval, the other decides alone; where ChessDB already keeps the move, no Stockfish is needed. `need-sf`: Stockfish must
 * be asked for the move by name (it is not in the screen's lines) before anything is decided.
 */
export function refutation(san: string, o: { rows5: readonly Row[]; sf?: ReadonlyMap<string, number>; screen?: readonly ScreenTop[] }, gap = RISK_DEFAULTS.refuteGap, at = RISK_DEFAULTS.refuteAt): { state: 'yes' | 'no' | 'need-sf'; text: string } {
  const row = find(o.rows5, san);
  const cdbRows = o.rows5.filter((r) => r.cdb !== undefined);
  const cdbBest = cdbRows.length ? cdbRows.reduce((a, b) => (b.cdb! > a.cdb! ? b : a)) : undefined;
  const cdbSays = row?.cdb !== undefined && cdbBest ? cdbBest.cdb! - row.cdb >= gap && row.cdb <= at : undefined;
  const cdbText = row?.cdb !== undefined && cdbBest ? `ChessDB ${bare(san)} ${pawn(row.cdb)} against its best ${cdbBest.san} ${pawn(cdbBest.cdb)}` : 'ChessDB no eval';
  if (cdbSays === false) return { state: 'no', text: cdbText };
  const sfOf = (m: string) => (o.sf ? [...o.sf].find(([k]) => same(k, m))?.[1] : undefined) ?? o.screen?.find((t) => same(t.san, m))?.cp;
  const mine = sfOf(san);
  if (mine === undefined) return { state: 'need-sf', text: cdbText };
  const all = [...(o.screen ?? []).map((t) => ({ san: t.san, cp: t.cp })), ...[...(o.sf ?? [])].map(([k, cp]) => ({ san: k, cp }))].filter((x) => Number.isFinite(x.cp));
  const best = all.reduce((a, b) => (b.cp > a.cp ? b : a), { san, cp: mine });
  const sfSays = best.cp - mine >= gap && mine <= at;
  const text = `${cdbText}, Stockfish 19 ${pawn(mine)} against its best ${best.san} ${pawn(best.cp)}`;
  return { state: sfSays ? 'yes' : 'no', text };
}

/**
 * Our move at a position, by the rules of rules.md section 2 in the order a batch applied them by hand (the calls of
 * bf5-systems-2026-12-15), or what must be asked first:
 *
 * 1. A forced move (the system's own, `--force`) is taken, with its reason and what the measures said beside it.
 * 2. Where Practical's top rests 25%+ on replies ChessDB gives no value (UNVALUED), its gap is not read: of the rows
 *    within `contend` of it, ChessDB's best; Stockfish's where it is clearly for another and ChessDB is not clearly
 *    against that one (level, or shallow). An unvalued row under a readable top is simply not read.
 * 3. Practical at depth 5 decides alone where its top leads every other row by `close` or more, the named candidates (the
 *    siblings' move, a plan move, a transposition) by `contend` or more, and the screen has it under 0.50 behind.
 * 4. Else the contenders go to depth 7 and to Stockfish, and at depth 7:
 *    - a top on under `few` games gives way to the best row on `many` or more ("an edge resting on no games");
 *    - a row within `close` of the top that both ChessDB and Stockfish have `engineGap` or more above it is taken (the
 *      engines decide);
 *    - a plan move, a move that transposes into lines we play, then the siblings' move is kept within `close` of the
 *      top where neither engine has it `engineGap` or more below and no row near the top is clearly safer than it;
 *    - a row within `close` of the top that is clearly safer than it (risk.ts: the top's worst common reply is under 50,
 *      and this row's is 3 or more above it) is taken where neither engine is clearly against it (the safer move). Both
 *      read at depth 7 only: Practical's value after each reply with our moves chosen to that depth, never the games'
 *      raw score after one move; `riskAfter` reads the choice again on the grown lines;
 *    - else the top;
 *    - then his ChessDB tie-break (2026-12-21), which the plan, data-backed and siblings' moves give way to: of the rows within
 *      `close` of the top, ChessDB's best where it leads our choice by `cdbTie.gap` (`gapBad` at 0.00 or under) and
 *      Stockfish does not have it `engineGap` below ours; a row near the top still not read that Stockfish is clearly for.
 * 5. The risk of the move chosen is kept with it, whatever the rule: ASK where it has a common reply under 50 and a
 *    candidate within `contend` of it is clearly safer (outside `close` the choice is his), TRAP where its edge rests on
 *    one reply. At depth 5 a row within `contend` of a top it is clearly safer than is a contender (asked at depth 7), as
 *    a named candidate is.
 */
export function chooseMove(o: ChooseIn): { chosen: Chosen } | { needs: Needs } {
  const got = chooseMoveBase(o);
  if (!('chosen' in got)) return got;
  const weighed = weighEngines(o, got.chosen);
  if (!('chosen' in weighed)) return weighed;
  // The lost-row check (the owner, 2026-12-21): a row the call does not say why it was not taken is a high item.
  return { chosen: markLost(weighed.chosen, lostRows(o, weighed.chosen, o.numbers?.contend ?? GROW_DEFAULTS.contend)) };
}

/**
 * CONFLICT (the owner, 2026-12-16, about 14:30 UTC: "This decision should've at least been flagged (high prio). exf4 is a
 * full pawn better in evaluation ... the difference between 75% vs 69% practical eval is not bigger than +0.7 vs 0.0
 * chessdb"): the choice set against the engines' moves by one exchange rate (risk.ts `enginesGap`, `conflictOf`). A
 * row's gap over ours in win points is the smaller engine's (each engine's eval of it against its eval of ours). Where
 * that gap is as large as Practical's lead of ours over it (depth 7 where both were asked there, else depth 5), the
 * engines' move is taken; where it is smaller but `flag` or more, ours is kept: CONFLICT either way, a high item for his
 * list. A forced move is only flagged; a plan or siblings' move is named as the system's and weighed like any other. A
 * choice the engines made, a REFUTED, SHARP or ENGINE ONLY one, is left as it is. Every other row the engines read is
 * weighed (ChessDB's best and Stockfish's best may differ): of those whose gap is as large as Practical's lead, the best
 * at Practical is taken.
 */
function weighEngines(o: ChooseIn, c: Chosen): { chosen: Chosen } | { needs: Needs } {
  // A refuted move kept for want of one within 5 (REFUTED with ASK) is weighed here too: the exchange rate may settle it.
  const refutedKept = c.flags.includes('REFUTED') && c.flags.includes('ASK');
  if (['ChessDB decides', 'Stockfish decides', 'Stockfish, no row', 'the engines decide'].includes(c.rule) || c.flags.some((f) => ['SHARP', 'ENGINE ONLY'].includes(f)) || (c.flags.includes('REFUTED') && !refutedKept)) return { chosen: c };
  const n = { ...GROW_DEFAULTS.conflict, ...(o.numbers?.conflict ?? {}) };
  const sfOf = (m: string) => (o.sf ? [...o.sf].find(([k]) => same(k, m))?.[1] : undefined) ?? o.screen?.find((t) => same(t.san, m))?.cp;
  const mine = find(o.rows5, c.move);
  // Stockfish on our move by name where the screen's lines lack it and some row has a Stockfish eval to set it against.
  if (sfOf(c.move) === undefined && o.rows5.some((r) => !same(r.san, c.move) && sfOf(r.san) !== undefined)) return { needs: { sf: [c.move] } };
  const sfMine = sfOf(c.move);
  // A row Practical does not read competes on what it said (the owner, 2026-12-21).
  const practicalOf = (rows: readonly Row[] | undefined, a: string, b: string) => {
    const x = effOf(find(rows, a));
    const y = effOf(find(rows, b));
    return x !== undefined && y !== undefined ? { a: x, b: y } : undefined;
  };
  // Depth 5's lead, on Maia's re-ask where it reads both and Practical's own does not (§5.309: one search for both).
  const at5 = (a: string, b: string) => {
    const x = find(o.rowsMaia, a)?.value;
    const y = find(o.rowsMaia, b)?.value;
    const unread = find(o.rows5, a)?.value === undefined || find(o.rows5, b)?.value === undefined;
    return unread && x !== undefined && y !== undefined ? { a: x, b: y } : practicalOf(o.rows5, a, b);
  };
  // Every other row the engines read, weighed against ours: its gap in win points (each engine's eval of that move against
  // its eval of ours, the smaller engine's) and Practical's lead of ours over it (depth 7 where both were asked there).
  const weighed = o.rows5.filter((r) => !same(r.san, c.move)).flatMap((r) => {
    const sfR = sfOf(r.san);
    const gap = enginesGap({
      ...(mine?.cdb !== undefined && r.cdb !== undefined ? { cdb: { ours: mine.cdb, best: r.cdb, bestSan: r.san } } : {}),
      ...(sfMine !== undefined && Number.isFinite(sfMine) && sfR !== undefined && Number.isFinite(sfR) ? { sf: { ours: sfMine, best: sfR, bestSan: r.san } } : {}),
    });
    if (!gap) return [];
    const d7 = practicalOf(o.rows7, c.move, r.san);
    const read = d7 ?? at5(c.move, r.san);
    return [{ r, gap, read, d: d7 ? 7 : 5, lead: read ? read.a - read.b : undefined }];
  });
  const flagged = weighed.filter((w) => conflictOf(w.gap.points, w.lead, n).flag).sort((a, b) => b.gap.points - a.gap.points);
  if (!flagged.length) return { chosen: c };
  const takeable = flagged.filter((w) => conflictOf(w.gap.points, w.lead, n).take).sort((a, b) => (b.r.value ?? -Infinity) - (a.r.value ?? -Infinity) || b.gap.points - a.gap.points);
  const system = c.rule === 'forced' ? 'the system move (--force)' : c.rule === 'the plan move' ? 'the plan move' : c.rule === "the siblings' move" ? "the siblings' move" : undefined;
  const one = (w: (typeof flagged)[number]) => `the engines have ${w.r.san} ${w.gap.points.toFixed(1)} win points better (${w.gap.text}), Practical ${w.lead === undefined ? `has no value for ${w.r.san}` : `has ${bare(c.move)} ${w.lead >= 0 ? `${w.lead.toFixed(1)} ahead` : `${(-w.lead).toFixed(1)} behind`} at depth ${w.d} (${w.read!.a.toFixed(1)} against ${w.read!.b.toFixed(1)})`}`;
  const head = `CONFLICT (his rule of 2026-12-16: one Practical point for ${n.rate === 1 ? 'one win point' : `${n.rate} win point(s)`}): ${system ? `${bare(c.move)} is ${system}; ` : ''}`;
  const take = takeable[0];
  if (take && c.rule !== 'forced') {
    return { chosen: { move: take.r.san, rule: 'the engines outweigh Practical', why: `${head}${one(take)}: the engines' gap is as large as Practical's lead or larger, so ${take.r.san} is taken.${flagged.length > 1 ? ` Also: ${flagged.filter((w) => w !== take).map(one).join('; ')}.` : ''} ${bare(c.move)} had been chosen by ${c.rule}: ${c.why}`, numbers: c.numbers, flags: [...new Set(['CONFLICT', 'CLOSE', ...c.flags.filter((f) => !['CLOSE', 'SIBLING DIFFERS', ...(refutedKept ? ['ASK'] : [])].includes(f))])], practical: refutedKept ? c.move : (c.practical ?? c.move), weighed: [...new Set([...(c.weighed ?? []), c.move, ...flagged.map((w) => w.r.san)])] } };
  }
  return { chosen: { ...c, weighed: [...new Set([...(c.weighed ?? []), ...flagged.map((w) => w.r.san)])], why: `${c.why} ${head}${flagged.map(one).join('; ')}: ${take ? "the engines' gap is as large or larger, but the move is forced" : flagged.every((w) => w.lead !== undefined) ? "Practical's lead is larger" : 'Practical has no value for the engines\' move: his to weigh'}, so ${bare(c.move)} stays; a high item for his list.`, flags: [...new Set([...c.flags, 'CONFLICT'])] } };
}

/** A row's number as the rules read it: Practical's value where it may be read, else what it said (an UNVALUED row competes on that, never dropped: the owner, 2026-12-21). */
export const effOf = (r: Row | undefined): number | undefined => r?.value ?? r?.said;

/**
 * Practical with Maia's replies (practical.ts --maia-only) put with depth 5's rows (the owner, 2026-12-21: the re-ask feeds
 * the ordinary rules): a row Practical did not read takes Maia's value where Maia's run reads it (`by: 'maia'`); one Maia's
 * run returns unchanged, or does not list, stays as it was and is named; a row only Maia's run lists is added. The ne2 batch
 * (ne2-5th-b-2026-12-20, 8. b4): with the study's Maia on, the replies below a move of under `maiaOnlyBelow` games (10) are
 * Maia's already, so the re-ask is the same search and returns the row unchanged; what such a row lacks is ChessDB's values.
 */
export function withMaia(rows5: readonly Row[], rowsMaia: readonly Row[] | undefined): { rows: Row[]; valued: Row[]; unchanged: Row[]; missing: Row[]; words: string } {
  if (!rowsMaia) return { rows: [...rows5], valued: [], unchanged: [], missing: [], words: '' };
  const valued: Row[] = [];
  const unchanged: Row[] = [];
  const missing: Row[] = [];
  const rows = rows5.map((r) => {
    if (r.value !== undefined) return r;
    const m = find(rowsMaia, r.san);
    if (m?.value !== undefined) {
      const { short: _short, ...rest } = r;
      const x: Row = { ...rest, value: m.value, said: m.value, by: 'maia', ...(m.unvalued !== undefined ? { unvalued: m.unvalued } : {}), ...(m.replies ? { replies: m.replies } : {}), maiaWas: r.said === undefined ? (r.short ?? 'no value') : `${v1(r.said)} ${r.short ?? 'not read'}` };
      if (m.unvalued === undefined) delete x.unvalued;
      valued.push(x);
      return x;
    }
    if (r.said === undefined) return r;
    if (m) unchanged.push(r);
    else missing.push(r);
    return r;
  });
  for (const m of rowsMaia) if (m.value !== undefined && !find(rows5, m.san)) rows.push({ ...m, by: 'maia' });
  const cause = (r: Row) => (r.games < PE_DEFAULTS.maiaOnlyBelow ? `: on ${r.games} game(s) its replies are Maia's already (under ${PE_DEFAULTS.maiaOnlyBelow}), so the re-ask is the same search; what it lacks is ChessDB's values below it (an exploration, or ChessDB's analysis)` : ': what it lacks is ChessDB\'s values below it (an exploration, or ChessDB\'s analysis)');
  const words = [
    valued.length ? `Practical with Maia's replies (practical.ts --maia-only) values ${valued.map((r) => `${r.san} ${v1(r.value)} (was ${r.maiaWas})`).join(', ')}` : '',
    ...unchanged.map((r) => `the re-ask with Maia's replies returned ${r.san} unchanged (${v1(r.said)}, ${r.short ?? 'not read'})${cause(r)}`),
    missing.length ? `the re-ask with Maia's replies has no row for ${missing.map((r) => `${r.san} (${v1(r.said)}, ${r.short ?? 'not read'})`).join(', ')}` : '',
  ].filter(Boolean);
  return { rows, valued, unchanged, missing, words: words.length ? `${words.join('; ')}.` : '' };
}

/**
 * His ChessDB tie-break (the owner, 2026-12-21: "When multiple moves have similar practical evaluation but one move has better
 * chessdb, the move with chessdb is probably the better alternative, especially when our position is bad (<0 eval)"): of the
 * rows within `close` of the top at Practical (each read at the deepest depth it has, an UNVALUED row by what Practical said),
 * ChessDB's best, where it leads `ours` by `gap` centipawns or more (`gapBad` where ChessDB has its best at 0.00 or under) and
 * Stockfish does not have it `engineGap` or more below ours. Undefined: no such row.
 */
export function cdbTieOf(field: readonly Row[], ours: string, sf: (san: string) => number | undefined, n: { gap: number; gapBad: number; engineGap: number }): { row: Row; lead: number; bar: number; text: string } | undefined {
  const mine = find(field, ours);
  const withCdb = field.filter((r) => r.cdb !== undefined);
  if (mine?.cdb === undefined || !withCdb.length) return undefined;
  const best = withCdb.reduce((a, b) => (b.cdb! > a.cdb! ? b : a));
  if (same(best.san, ours)) return undefined;
  const lead = best.cdb! - mine.cdb;
  const bar = best.cdb! <= 0 ? n.gapBad : n.gap;
  if (lead < bar) return undefined;
  const a = sf(ours);
  const b = sf(best.san);
  if (a !== undefined && b !== undefined && Number.isFinite(a) && Number.isFinite(b) && a - b >= n.engineGap) return undefined;
  return { row: best, lead, bar, text: `ChessDB ${best.san} ${pawn(best.cdb)} against ${bare(ours)} ${pawn(mine.cdb)}, ${lead} cp ahead (the bar ${bar}${best.cdb! <= 0 ? ', ChessDB\'s best at 0.00 or under' : ''}), Stockfish 19 ${pawn(b)} against ${pawn(a)}` };
}

function chooseMoveBase(o: ChooseIn): { chosen: Chosen } | { needs: Needs } {
  const n = { ...GROW_DEFAULTS, ...(o.numbers ?? {}) };
  const rn = { ...RISK_DEFAULTS, ...(n.risk ?? {}) };
  const tieN = { ...GROW_DEFAULTS.cdbTie, ...(n.cdbTie ?? {}), engineGap: n.engineGap };
  const eff = (r: Row) => effOf(r)!;
  // The risk of a candidate: from depth 7's replies where it was asked there (`deep`), else depth 5's.
  const riskIn = { ...(o.at ? { reach: o.at.reach, bar: o.at.bar } : {}), numbers: rn };
  // The named candidates: each must have a row at depth 5 before anything is read.
  const named = [o.forced?.move, o.prefer?.move, o.sibling?.move, ...(o.transposes ?? []).map((t) => t.move)].filter((m): m is string => m !== undefined);
  const lacking = [...new Set(named.map(bare))].filter((m) => !find(o.rows5, m));
  if (lacking.length) return { needs: { d5: lacking } };
  const sfOf = (san: string) => (o.sf ? [...o.sf].find(([k]) => same(k, san))?.[1] : undefined);
  /** Stockfish 19 on a move: searched by name, else the screen's line. */
  const sfAny = (san: string) => sfOf(san) ?? o.screen?.find((t) => same(t.san, san))?.cp;

  // Practical with Maia's replies (his rule of 2026-12-16), asked where Practical has no row or a row it does not read is
  // within `contend` of the top; its values feed the ordinary rules (the owner, 2026-12-21), never the top taken alone.
  const said0 = o.rows5.filter((r) => effOf(r) !== undefined);
  const first5 = said0.length ? said0.reduce((a, b) => (eff(b) > eff(a) ? b : a)) : undefined;
  const unreadNear = first5 ? said0.filter((r) => r.value === undefined && eff(first5) - eff(r) < n.contend) : [];
  if (!o.forced && (!first5 || unreadNear.length) && !o.rowsMaia) return { needs: { maia: true } };
  const maia = withMaia(o.rows5, o.forced ? undefined : o.rowsMaia);
  const rows5 = maia.rows;
  const numbers = () => `${numbersText(o)}${o.rowsMaia?.length ? `; Practical with Maia ${o.rowsMaia.map((r) => `${r.san} ${r.value !== undefined ? v1(r.value) : `${v1(r.said)} (${r.short ?? 'not read'})`}`).join(', ')}` : ''}`;
  const maiaWords = maia.words ? ` ${maia.words}` : '';
  const riskAt = (san: string, deep = true) => riskOf((deep ? find(o.rows7, san)?.replies : undefined) ?? find(rows5, san)?.replies, riskIn);
  const saferThan = (a: string, b: string, deep = true) => clearlySafer(riskAt(a, deep), riskAt(b, deep), rn);
  const riskWords = (san: string, deep = true) => `${san}: ${riskText(riskAt(san, deep), o.at?.ply, rn)}`;
  /** The choice with its risk: the numbers, the words for it and the rows beside it, TRAP where its edge rests on one reply, ASK where a row near it is clearly safer. */
  const withRisk = (c: Chosen, beside: readonly string[]): { chosen: Chosen } => {
    const mine = riskAt(c.move);
    const others = [...new Set(beside.map(bare))].filter((m) => !same(m, c.move) && riskAt(m));
    if (!mine && !others.length) return { chosen: c };
    const out: Chosen = { ...c, risk: { text: [riskWords(c.move), ...others.map((m) => riskWords(m))].join('; '), ...(mine ? { worst: mine.worst.v, spread: mine.spread, under: mine.under } : {}) } };
    const v5 = (san: string) => find(rows5, san)?.value;
    const safer = c.rule === 'the safer move' ? [] : rows5.filter((r) => r.value !== undefined && !same(r.san, c.move) && (v5(c.move) ?? -Infinity) - r.value < n.contend && saferThan(r.san, c.move)).sort((a, b) => riskAt(b.san)!.worst.v - riskAt(a.san)!.worst.v);
    if (safer.length) out.flags = [...new Set([...out.flags, 'ASK'])];
    if (mine?.trap) {
      const t = mine.trap;
      out.flags = [...new Set([...out.flags, 'TRAP'])];
      out.why += ` Its edge rests on one reply: ${replyName(o.at?.ply, t.reply.san)} (${Math.round(100 * t.reply.share)}%, ${v1(t.reply.v)}) carries ${t.part >= 1 ? 'all' : `${Math.round(100 * t.part)}%`} of its edge over 50, and ${replyName(o.at?.ply, t.other.san)} (${Math.round(100 * t.other.share)}%) is at ${v1(t.other.v)}.`;
    }
    if (safer.length) {
      const s = safer[0]!;
      out.why += ` ${s.san} is clearly safer (its worst common reply ${v1(riskAt(s.san)!.worst.v)} against ${v1(mine!.worst.v)})${v5(c.move) === undefined ? '' : v5(c.move)! >= s.value! ? `, ${v1(v5(c.move)! - s.value!)} under it at Practical d5` : `, ${v1(s.value! - v5(c.move)!)} above it at Practical d5`}: his to weigh on the scores at depth and the worst-case lines (rules.md section 1).`;
    }
    return { chosen: out };
  };

  /**
   * One row's lead over another on one search (PLAN.md §5.309; the batch swap-ne2-2026-12-21, fault 4): a value of Maia's
   * re-ask is another search's than Practical's own, so where one of the two is Maia's and Maia's run reads both, the lead is
   * the lead there. 11. g4's 73.8 with Maia's replies stood 3.2 over 11. h4's 70.6 without them and was taken alone; Maia's
   * run had h4 at 76.9, and depth 7 has it 6.1 ahead.
   */
  const maiaValue = (san: string) => (o.forced ? undefined : find(o.rowsMaia, san)?.value);
  const likeLead = (a: Row, b: Row): number => {
    const x = maiaValue(a.san);
    const y = maiaValue(b.san);
    return (a.by === 'maia') !== (b.by === 'maia') && x !== undefined && y !== undefined ? x - y : eff(a) - eff(b);
  };
  const said = rows5.filter((r) => effOf(r) !== undefined);
  const top5said = o.rows5.filter((r) => r.said !== undefined).reduce<Row | undefined>((a, b) => (!a || b.said! > a.said! ? b : a), undefined);

  if (o.forced) {
    const f = find(o.rows5, o.forced.move)!;
    const lead = top5said && f.said !== undefined && !same(top5said.san, f.san) ? top5said.said! - f.said : 0;
    // His ChessDB tie-break read beside a forced move: the move stays, flagged CLOSE where the tie-break would take another.
    const topF = said.length ? said.reduce((a, b) => (eff(b) > eff(a) ? b : a)) : undefined;
    const tie = topF ? cdbTieOf(said.filter((r) => eff(topF) - eff(r) < n.close || same(r.san, f.san)), f.san, sfAny, tieN) : undefined;
    const tieWords = tie ? ` His ChessDB tie-break (2026-12-21) would take ${tie.row.san} (${tie.text}); the move is forced, so it stays: CLOSE.` : '';
    return withRisk({ move: f.san, rule: 'forced', why: `${o.forced.reason}${top5said && !same(top5said.san, f.san) ? ` Measured, not chosen: Practical d5 has ${top5said.san} ${v1(top5said.said)} against ${f.san} ${v1(f.said)}.` : ''}${tieWords}`, numbers: numbers(), flags: [...(lead >= n.close ? ['ASK'] : []), ...(tie ? ['CLOSE'] : [])], ...(top5said && !same(top5said.san, f.san) ? { practical: top5said.san } : tie ? { practical: tie.row.san } : {}), weighed: said.map((r) => r.san) }, top5said ? [top5said.san] : []);
  }
  const sharpN = { ...GROW_DEFAULTS.sharp, ...(n.sharp ?? {}) };
  if (!said.length) {
    // No row with a value: no games here and no move of ChessDB's, and Maia's re-ask none either. Stockfish's best, said as a judgement.
    if (!o.best) return { needs: { best: true } };
    return { chosen: engineMarked({ move: o.best, rule: 'Stockfish, no row', why: `Practical has no row here (no games at the position and no move of ChessDB's): Stockfish 19's best, ${o.best}. A judgement, not a measured choice.`, numbers: numbers(), flags: ['ASK'] }, o, sharpN) };
  }
  const cdbGap = (a: Row, b: Row) => (a.cdb !== undefined && b.cdb !== undefined ? a.cdb - b.cdb : undefined);
  const sfGap = (a: Row, b: Row) => {
    const x = sfOf(a.san);
    const y = sfOf(b.san);
    return x !== undefined && y !== undefined ? x - y : undefined;
  };
  const needSf = (rows: readonly Row[]) => rows.filter((r) => sfOf(r.san) === undefined).map((r) => r.san);

  // 3. The rows at depth 5, a row Practical does not read by what it said (never dropped: the owner, 2026-12-21).
  const top5 = said.reduce((a, b) => (eff(b) > eff(a) ? b : a));
  const topUnread = top5.value === undefined;
  // REFUTED (his rule of 2026-12-16, `refutation`): Practical's top that both engines refute is never chosen on Practical
  // alone; a plan move that is refuted is not kept.
  const refuted = (san: string) => refutation(san, o, rn.refuteGap, rn.refuteAt);
  {
    const pr = o.prefer ? find(rows5, o.prefer.move) : undefined;
    const ask = [top5, ...(pr && pr !== top5 ? [pr] : [])].filter((r) => refuted(r.san).state === 'need-sf').map((r) => r.san);
    if (ask.length) return { needs: { sf: ask } };
    if (pr && refuted(pr.san).state === 'yes') {
      const got = chooseMove({ ...o, prefer: undefined });
      if ('needs' in got) return got;
      const c = got.chosen;
      return { chosen: { ...c, why: `${c.why} REFUTED: the plan move ${pr.san} (${o.prefer!.reason}) is not kept: ${refuted(pr.san).text} (his rule of 2026-12-16: never on Practical alone).`, flags: [...new Set([...c.flags, 'REFUTED', 'ASK'])], weighed: [...new Set([...(c.weighed ?? []), pr.san])] } };
    }
  }
  const topRefuted = refuted(top5.san).state === 'yes';
  // The moves the engines keep within `refuteWithin` of a refuted top: contenders (depth 7 decides among them).
  let kept: Row[] = [];
  if (topRefuted) {
    const near = said.filter((r) => r !== top5 && eff(top5) - eff(r) < rn.refuteWithin).sort((a, b) => eff(b) - eff(a));
    const ask = near.filter((r) => refuted(r.san).state === 'need-sf').map((r) => r.san);
    if (ask.length) return { needs: { sf: ask } };
    kept = near.filter((r) => refuted(r.san).state === 'no');
    if (!kept.length) {
      const other = said.filter((r) => r !== top5 && refuted(r.san).state !== 'yes').sort((a, b) => eff(b) - eff(a))[0];
      return withRisk({ move: top5.san, rule: 'Practical', why: `Practical d5: ${top5.san} ${v1(eff(top5))}${topUnread ? ` (${top5.short ?? 'not read'})` : ''}. REFUTED: ${refuted(top5.san).text}; no move the engines keep is within ${rn.refuteWithin} of it at Practical${other ? ` (the best, ${other.san} ${v1(eff(other))}, is ${v1(eff(top5) - eff(other))} under)` : ''}: his to weigh (his rule of 2026-12-16).${maiaWords}`, numbers: numbers(), flags: ['REFUTED', 'ASK'], ...(other ? { practical: other.san } : {}), weighed: said.filter((r) => eff(top5) - eff(r) < rn.refuteWithin).map((r) => r.san) }, other ? [other.san] : []);
    }
  }
  const isNamed = (r: Row) => named.some((m) => same(m, r.san)) && !(o.forced && same(o.forced.move, r.san));
  // A top on a handful of games: the rows with games behind it are contenders (the data-backed rule reads them at depth 7).
  const dataBacked5 = top5.games < n.few ? (said.filter((r) => r.games >= Math.max(n.few, n.thin) && eff(top5) - eff(r) < n.close).sort((a, b) => eff(b) - eff(a))[0] ?? said.filter((r) => r.games >= n.many).sort((a, b) => eff(b) - eff(a))[0]) : undefined;
  // The screen's best, where it has the provisional choice 0.50 or more behind (a FLAG, unless ours wins by two pawns): a candidate.
  const screenBest = o.screen?.[0];
  const topAtScreen = o.screen?.find((t) => same(t.san, top5.san));
  const flagged = screenBest !== undefined && !same(screenBest.san, top5.san) && (topAtScreen === undefined || (screenBest.cp - topAtScreen.cp >= FLAG_CP && topAtScreen.cp < WON_CP));
  if (flagged && topAtScreen !== undefined && !find(rows5, screenBest.san)) return { needs: { d5: [screenBest.san] } };
  const flagRow = flagged && topAtScreen !== undefined ? find(rows5, screenBest.san) : undefined;
  // A top Practical does not read: its lead is not read either, so the rows within `contend` of what it said are contenders
  // (rule 2's set); else those within `close`. A row it does not read is one by the same bars as a readable one.
  const bar = topUnread ? n.contend : n.close;
  const contenders = [...new Set([
    top5,
    ...said.filter((r) => eff(top5) - eff(r) < bar),
    // Near it, or above it, on Maia's run where one of the two values is Maia's: depth 7 reads both on one search.
    ...said.filter((r) => r !== top5 && likeLead(top5, r) < bar),
    ...said.filter((r) => isNamed(r) && eff(top5) - eff(r) < n.contend),
    // A row clearly safer than the top (its worst common reply against the top's, which is under 50): depth 7 reads both.
    ...said.filter((r) => r !== top5 && r.value !== undefined && eff(top5) - eff(r) < n.contend && saferThan(r.san, top5.san, false)),
    ...(dataBacked5 ? [dataBacked5] : []),
    ...kept.slice(0, 2),
  ])].sort((a, b) => eff(b) - eff(a)).slice(0, topUnread ? Math.max(n.contenders, 6) : n.contenders);
  if (topRefuted && !contenders.some((r) => kept.includes(r))) contenders.splice(contenders.length - 1, 1, kept[0]!);
  const flags: string[] = flagRow ? ['FLAG'] : [];
  const flagWords = flagRow ? ` The screen has ${top5.san} ${((screenBest!.cp - topAtScreen!.cp) / 100).toFixed(2)} behind ${screenBest!.san}; Practical has ${screenBest!.san} ${v1(effOf(flagRow))}.` : '';
  /** Rows within `contend` of the choice that both engines have ahead of it, not among those weighed: said why in words (the lost-row check reads them). */
  const aside = (move: string, weighed: readonly string[]): { words: string; sans: string[] } => {
    const mine = find(rows5, move);
    if (!mine) return { words: '', sans: [] };
    const out = rows5.filter((r) => !same(r.san, move) && !weighed.some((w) => same(w, r.san)) && effOf(r) !== undefined && eff(mine) - eff(r) < n.contend && enginesAhead(r, mine, sfAny));
    return { words: out.length ? ` Not contenders: ${out.map((r) => `${r.san} (Practical d5 ${v1(eff(r))}${r.value === undefined ? `, ${r.short ?? 'not read'}` : ''}, ${eff(top5) - eff(r) >= bar ? `${v1(eff(top5) - eff(r))} under the top, outside ${bar}` : `past the ${n.contenders} contenders`}; both engines have it ahead of ${bare(move)}: ChessDB ${pawn(r.cdb)} against ${pawn(mine.cdb)}, Stockfish 19 ${pawn(sfAny(r.san))} against ${pawn(sfAny(move))})`).join('; ')}.` : '', sans: out.map((r) => r.san) };
  };
  if (contenders.length === 1 && !topUnread) {
    const second = said.filter((r) => r !== top5).sort((a, b) => eff(b) - eff(a))[0];
    const differs = o.sibling && !same(o.sibling.move, top5.san);
    const by = top5.by === 'maia';
    const side = aside(top5.san, [top5.san]);
    return withRisk({ move: top5.san, rule: by ? 'Practical with Maia' : 'Practical', why: `Practical d5${by ? " with Maia's replies" : ''}: ${top5.san} ${v1(top5.value)}${second ? `, ${v1(top5.value! - eff(second))} above ${second.san} ${v1(eff(second))}${second.value === undefined ? ` (${second.short ?? 'not read'})` : ''}` : ', the only row'}.${differs ? ` The siblings' move ${o.sibling!.move} (${o.sibling!.text}) is ${underText(top5.value!, find(rows5, o.sibling!.move))}.` : ''}${flagWords}${maiaWords}${side.words}`, numbers: numbers(), flags: [...flags, ...(differs ? ['SIBLING DIFFERS'] : [])], weighed: [top5.san, ...side.sans] }, second ? [second.san] : []);
  }

  // 4. Depth 7 and Stockfish on the contenders, asked together (the command runs them side by side: the same searches,
  // Stockfish's no longer waiting for Practical's).
  const lack7 = contenders.filter((r) => !find(o.rows7, r.san)).map((r) => r.san);
  const sfAsk = needSf(contenders);
  if (lack7.length) return { needs: { d7: contenders.map((r) => r.san), ...(sfAsk.length ? { sf: sfAsk } : {}) } };
  if (sfAsk.length) return { needs: { sf: sfAsk } };
  // Each contender read at the deepest depth that reads it: depth 7's value, else depth 5's (Maia's included), else what
  // Practical said (depth 7's, then 5's). None is dropped (the owner, 2026-12-21: 8. Qd2, UNVALUED, never reached depth 7).
  const any7 = contenders.some((r) => find(o.rows7, r.san)?.value !== undefined);
  const depthOfRow = new Map<string, 5 | 7>();
  const read0 = contenders.map((r): Row => {
    const x = find(o.rows7, r.san);
    const pick = (row: Row, d: 5 | 7) => {
      depthOfRow.set(bare(row.san), d);
      return { ...row, cdb: row.cdb ?? r.cdb, games: row.games || r.games };
    };
    if (any7 && x?.value !== undefined) return pick(x, 7);
    if (r.value !== undefined) return pick(r, 5);
    if (any7 && x?.said !== undefined) return pick(x, 7);
    return pick(r, 5);
  });
  // A top only Maia's re-ask reads (depth 7 did not) is set against the others on Maia's run too, where it reads them.
  const lead0 = read0.reduce((a, b) => (eff(b) > eff(a) ? b : a));
  const rows0 = lead0.by !== 'maia' ? read0 : read0.map((r): Row => {
    const m = r.by === 'maia' ? undefined : find(o.rowsMaia, r.san);
    if (m?.value === undefined) return r;
    depthOfRow.set(bare(r.san), 5);
    const { short: _short, ...rest } = r;
    return { ...rest, value: m.value, said: m.value, by: 'maia', ...(m.replies ? { replies: m.replies } : {}) };
  });
  const d = any7 && lead0.by !== 'maia' ? 7 : 5;
  const dOf = (r: Row) => depthOfRow.get(bare(r.san)) ?? 5;
  const top0 = rows0.reduce((a, b) => (eff(b) > eff(a) ? b : a));
  // A refuted contender is never chosen while one the engines keep is there (his rule of 2026-12-16); each contender has
  // Stockfish by now.
  const gone = rows0.filter((r) => refuted(r.san).state === 'yes');
  const rows = gone.length && gone.length < rows0.length ? rows0.filter((r) => !gone.includes(r)) : rows0;
  const top = rows.reduce((a, b) => (eff(b) > eff(a) ? b : a));
  const refutedWords = rows !== rows0 ? ` REFUTED, so not chosen (his rule of 2026-12-16: never on Practical alone): ${gone.map((r) => `${r.san} (Practical d${dOf(r)} ${v1(eff(r))}; ${refuted(r.san).text})`).join('; ')}.` : '';
  const weighedAll = rows0.map((r) => r.san);
  const readText = (r: Row) => `${r.san} ${v1(eff(r))}${dOf(r) !== d ? ` (d${dOf(r)})` : ''}${r.value === undefined ? ` (${r.short ?? 'not read'})` : r.by === 'maia' ? " (with Maia's replies)" : ''}`;
  // `wrapped`: `why` holds an earlier call's words, its notes (the screen, REFUTED, Maia's) already in them.
  const out = (r: Row, rule: Rule, why: string, extra: string[] = [], practicalTop = top0, wrapped = false): { chosen: Chosen } => {
    const differs = o.sibling && !same(o.sibling.move, r.san);
    // CLOSE (to look at) only where the choice moved off Practical's top, or off the siblings' move while that was within
    // `close` of ours (the batch h4-plan-2026-12-16: 104 of F's 236 positions were CLOSE, most of them the top kept with a
    // row within 3, which calls.json's numbers show and no batch needs to read again).
    const sibRow = differs ? rows.find((x) => same(x.san, o.sibling!.move)) : undefined;
    const close = r !== top || top !== top0 || (sibRow && effOf(sibRow) !== undefined && eff(r) - eff(sibRow) < n.close);
    const lastRefuted = rows0.length === gone.length && gone.includes(r);
    const side = aside(r.san, weighedAll);
    // A choice Practical makes on Maia's values is named so (the source of the value that decided).
    const ruleNow: Rule = rule === 'Practical' && r.by === 'maia' ? 'Practical with Maia' : rule;
    return withRisk({ move: r.san, rule: ruleNow, why: wrapped ? `${why}${side.words && !why.includes(side.words) ? side.words : ''}` : `${why}${flagWords}${refutedWords}${lastRefuted ? ` REFUTED: ${refuted(r.san).text}; every contender is: his to weigh.` : ''}${maiaWords}${side.words}`, numbers: numbers(), flags: [...new Set([...flags, ...(close ? ['CLOSE'] : []), ...extra, ...(differs ? ['SIBLING DIFFERS'] : []), ...(refutedWords ? ['REFUTED'] : []), ...(lastRefuted ? ['REFUTED', 'ASK'] : [])])], ...(r === practicalTop ? {} : { practical: practicalTop.san }), weighed: [...weighedAll, ...side.sans] }, rows0.map((x) => x.san));
  };

  // 2, generalised. Practical's top at the deciding depth rests 25%+ on replies ChessDB gives no value (UNVALUED), Maia's
  // re-ask included: its gap is not read, and the engines decide among the rows within `contend` of what it said (rules.md
  // section 2; the bf5 batch's rule: ChessDB's best, Stockfish where ChessDB is level or it clearly disagrees). A move still
  // not read when chosen rests on the engines: ENGINE ONLY, or SHARP by the stated test (his rule of 2026-12-16).
  if (top.value === undefined) {
    const set = rows.filter((r) => eff(top) - eff(r) < n.contend).sort((a, b) => eff(b) - eff(a));
    const head = `Practical's top is not read (${top.san} ${v1(eff(top))} ${top.short ?? 'not read'} at depth ${dOf(top)}; PLAN.md §5.245)`;
    const sf = (r: Row) => sfOf(r.san) ?? -Infinity;
    const byCdb = [...set].sort((a, b) => (b.cdb ?? -Infinity) - (a.cdb ?? -Infinity) || sf(b) - sf(a) || eff(b) - eff(a));
    const first = byCdb[0]!;
    const sibNear = (r: Row) => {
      const x = o.sibling && !same(o.sibling.move, r.san) ? find(rows, o.sibling.move) ?? find(rows5, o.sibling.move) : undefined;
      return x !== undefined && effOf(x) !== undefined && Math.abs(eff(r) - eff(x)) < n.close;
    };
    const done = (r: Row, rule: Rule, why: string): { chosen: Chosen } => {
      const side = aside(r.san, weighedAll);
      const c: Chosen = { move: r.san, rule, why: `${head}: ${why}${same(r.san, top.san) ? ` ${r.san} is also Practical's top on what it said.` : ''}${refutedWords}${maiaWords}${side.words}`, numbers: numbers(), flags: [...(!same(top.san, r.san) || sibNear(r) ? ['CLOSE'] : []), ...(o.sibling && !same(o.sibling.move, r.san) ? ['SIBLING DIFFERS'] : []), ...(refutedWords ? ['REFUTED'] : [])], ...(same(top.san, r.san) ? {} : { practical: top.san }), weighed: [...weighedAll, ...side.sans] };
      return { chosen: r.value === undefined ? engineMarked(c, o, sharpN) : c };
    };
    // Stockfish clearly for another row that ChessDB does not clearly have under its best: ChessDB is level or shallow there.
    const bySf = [...set].sort((a, b) => sf(b) - sf(a));
    const other = bySf[0]!;
    if (other !== first && sf(other) - sf(first) >= n.engineGap && (first.cdb === undefined || other.cdb === undefined || first.cdb - other.cdb < n.engineGap)) return done(other, 'Stockfish decides', `ChessDB is level or close (${first.san} ${pawn(first.cdb)}, ${other.san} ${pawn(other.cdb)}), and Stockfish 19 has ${other.san} ${pawn(sfOf(other.san))} against ${first.san} ${pawn(sfOf(first.san))}.`);
    if (first.cdb === undefined) return done(bySf[0]!, 'Stockfish decides', `ChessDB has no eval of these rows: Stockfish 19's first, ${bySf[0]!.san} ${pawn(sfOf(bySf[0]!.san))}.`);
    const second = byCdb[1];
    return done(first, 'ChessDB decides', `ChessDB's best of the rows within ${n.contend} of it, ${first.san} ${pawn(first.cdb)}${second ? ` (then ${second.san} ${pawn(second.cdb)})` : ''}; Practical ${set.map(readText).join(', ')}; Stockfish 19 ${set.map((r) => `${r.san} ${pawn(sfOf(r.san))}`).join(', ')}.`);
  }

  // The readable rows decide by the ordinary rules; the rows near the top Practical does not read are weighed after them,
  // by his ChessDB tie-break and Stockfish (below).
  const readable = rows.filter((r) => r.value !== undefined);
  const gap = (r: Row) => top.value! - eff(r);
  const within = readable.filter((r) => r !== top && gap(r) < n.close);
  const forIt = (r: Row) => (cdbGap(r, top) ?? -Infinity) >= n.engineGap && (sfGap(r, top) ?? -Infinity) >= n.engineGap;
  const against = (r: Row) => (cdbGap(top, r) ?? -Infinity) >= n.engineGap || (sfGap(top, r) ?? -Infinity) >= n.engineGap;
  const engines = (r: Row) => `ChessDB ${r.san} ${pawn(r.cdb)} against ${top.san} ${pawn(top.cdb)}, Stockfish 19 ${pawn(sfOf(r.san))} against ${pawn(sfOf(top.san))}`;
  const at = (r: Row) => `Practical d${d} ${top.san} ${v1(top.value)}, ${readText(r)} (${v1(gap(r))} under)`;
  // Risk among the rows near the top (the top and those within `close` of it): a row no engine is clearly against that is clearly safer than `r`.
  const field = [top, ...within];
  // Read at depth 7 only: both rows' replies from the depth 7 report.
  const risk7 = (san: string) => (d === 7 ? riskOf(find(o.rows7, san)?.replies, riskIn) : undefined);
  const safer7 = (a: string, b: string) => clearlySafer(risk7(a), risk7(b), rn);
  const saferOf = (r: Row) => field.filter((x) => x !== r && !against(x) && safer7(x.san, r.san)).sort((a, b) => riskAt(b.san)!.worst.v - riskAt(a.san)!.worst.v || b.value! - a.value!)[0];
  const worstOf = (r: Row) => riskAt(r.san)?.worst.v;
  // A row the engines put clearly above `r` (either engine `engineGap` or more), among the top and the rows within `close` of it.
  const enginesAbove = (r: Row) => field.find((x) => x !== r && ((cdbGap(x, r) ?? -Infinity) >= n.engineGap || (sfGap(x, r) ?? -Infinity) >= n.engineGap));
  /** A named move kept within `close` of the top (the top itself included) where no engine is clearly against it and no row near the top is clearly safer. */
  const keep = (m: string | undefined, strict = false) => {
    const r = m === undefined ? undefined : readable.find((x) => same(x.san, m));
    return r && gap(r) < n.close && !(strict ? enginesAbove(r) : against(r)) && !saferOf(r) ? r : undefined;
  };
  const cascade = (): { chosen: Chosen } => {
    // A plan move first (the batch h4-plan-2026-12-16: a --prefer that was Practical's own top lost to the siblings' move, and
    // the data-backed rule overrode another): kept within `close` of the top, the top included, where neither engine has a
    // row near the top clearly above it. Before the data-backed rule, the engines' rule, a transposition and the siblings.
    const plan = keep(o.prefer?.move, true);
    if (plan) return out(plan, 'the plan move', `${o.prefer!.reason} ${plan === top ? `Practical d${d}: ${plan.san} ${v1(plan.value)}, the top${within.length ? `; ${within.map(readText).join(', ')} within ${n.close}` : ''}` : `${at(plan)}: an edge under ${n.close}`}, and neither engine has a row near the top clearly above it (${plan === top ? within.map((r) => engines(r)).join('; ') || `ChessDB ${pawn(plan.cdb)}, Stockfish 19 ${pawn(sfOf(plan.san))}` : engines(plan)}).`);
    // An edge resting on no games (rules.md section 2: "prefer the data-backed move and Stockfish's best"; the batch
    // h4-plan-2026-12-16: 8. Bd3 on 108 games, 7.3 under the top on 9, was taken over two rows 0.6 under it on 14 and 20 games
    // that both engines preferred): the best row on `few` or more games within `close` of the top; else the best on `many` or
    // more that neither engine has clearly below the top, his to weigh where it is `close` or more under.
    if (top.games < n.few) {
      // Never a row on under `thin` games (the owner, 2026-12-16: "each reply has <20 games. So the win-rate information
      // isn't very trustworthy at that point"): those are no data to back a move with.
      const backedBy = Math.max(n.few, n.thin);
      const near = readable.filter((r) => r !== top && r.games >= backedBy && gap(r) < n.close).sort((a, b) => b.value! - a.value! || b.games - a.games)[0];
      if (near) return out(near, 'the data-backed move', `${top.san}'s edge rests on ${top.games} game(s) (${at(near)}; ${near.san} has ${near.games.toLocaleString('en')}): the best row on ${backedBy} or more games within ${n.close} of the top, the data-backed move (rules.md section 2).`);
      const far = readable.filter((r) => r !== top && r.games >= Math.max(n.many, n.thin) && !against(r)).sort((a, b) => b.value! - a.value!)[0];
      if (far) return out(far, 'the data-backed move', `${top.san}'s edge rests on ${top.games} game(s) (${at(far)}; ${far.san} has ${far.games.toLocaleString('en')}), no row on ${backedBy} or more games is within ${n.close} of it, and neither engine has ${far.san} clearly below it (${engines(far)}): the data-backed move (rules.md section 2).${gap(far) >= n.close ? ' His to weigh: the gap is wide.' : ''}`, gap(far) >= n.close ? ['ASK'] : []);
    }
    // The engines decide: they are clearly for a row within `close` of the top (both `engineGap` or more above it). Of the
    // rows near the top that neither engine has clearly below that row, Practical's best is taken (the batch
    // h4-plan-2026-12-16: g4 was taken over the top h4 while Nge2, 0.5 above g4 at depth 7, was not clearly below it at either engine).
    const lifted = within.filter(forIt).sort((a, b) => b.value! - a.value!)[0];
    if (lifted) {
      const notBelow = (r: Row) => (cdbGap(lifted, r) ?? -Infinity) < n.engineGap && (sfGap(lifted, r) ?? -Infinity) < n.engineGap;
      const best = field.filter((r) => r !== top && notBelow(r)).sort((a, b) => b.value! - a.value!)[0] ?? lifted;
      return out(best, 'the engines decide', best === lifted
        ? `${at(lifted)}: an edge under ${n.close}, and both engines are clearly for ${lifted.san} (${engines(lifted)}).`
        : `${at(best)}: an edge under ${n.close}. Both engines are clearly for ${lifted.san} over ${top.san} (${engines(lifted)}); of the rows near the top that neither has clearly below ${lifted.san}, Practical's best is ${best.san} (${v1(best.value)} against ${lifted.san} ${v1(lifted.value)}; ChessDB ${pawn(best.cdb)} against ${pawn(lifted.cdb)}, Stockfish 19 ${pawn(sfOf(best.san))} against ${pawn(sfOf(lifted.san))}).`);
    }
    const moved = (o.transposes ?? []).map((t) => ({ t, r: keep(t.move) })).filter((x): x is { t: { move: string; to: string }; r: Row } => x.r !== undefined).sort((a, b) => b.r.value! - a.r.value!)[0];
    if (moved) return out(moved.r, 'a transposition', `${moved.r.san} transposes to ${moved.t.to}: lines we already play (low theory, rules.md section 1). ${at(moved.r)}: an edge under ${n.close}, and neither engine is clearly against it (${engines(moved.r)}).`);
    const sib = keep(o.sibling?.move);
    if (sib) return out(sib, "the siblings' move", `The siblings' move: ${o.sibling!.text} are met with ${sib.san}. ${at(sib)}: an edge under ${n.close}, too little by itself to break a pattern (rules.md section 2), and neither engine is clearly against it (${engines(sib)}).`);
    const second = rows.filter((r) => r !== top).sort((a, b) => eff(b) - eff(a))[0];
    const lost = [o.prefer?.move, ...(o.transposes ?? []).map((t) => t.move), o.sibling?.move].filter((m): m is string => m !== undefined && !same(m, top.san)).filter((m, i, list) => list.findIndex((x) => same(x, m)) === i).map((m) => {
      const r = rows.find((x) => same(x.san, m));
      const safer = r && r.value !== undefined && gap(r) < n.close && !against(r) ? saferOf(r) : undefined;
      return r ? `${r.san} is ${v1(gap(r))} under${r.value === undefined ? ` and not read (${r.short ?? 'no value'})` : ''}${against(r) && gap(r) < n.close ? `, and an engine is clearly against it (${engines(r)})` : ''}${safer ? `, and ${safer.san} is clearly safer (worst common reply ${v1(worstOf(safer))} against ${v1(worstOf(r))})` : ''}` : `${m} was ${underText(eff(top5), find(rows5, m))} at depth 5`;
    });
    // The safer move: within `close` of the top, its worst common reply clearly above the top's, which is under 50.
    const safe = within.filter((r) => !against(r) && safer7(r.san, top.san)).sort((a, b) => worstOf(b)! - worstOf(a)! || b.value! - a.value!)[0];
    if (safe) {
      const planLost = o.prefer && same(o.prefer.move, top.san) ? ` The plan move ${top.san} gives way (--force keeps it).` : '';
      return out(safe, 'the safer move', `Risk (rules.md section 1; his words of 2026-12-15: a branch where all common replies are good over a mix of great and mediocre). ${at(safe)}: an edge under ${n.close}. ${riskWords(top.san)}. ${riskWords(safe.san)}: ${v1(worstOf(safe)! - worstOf(top)!)} better, clearly (${rn.margin}+), and ${top.san}'s is under ${rn.bad}. Read on Practical's depth 7 after each reply; the scores at depth follow once the lines below are grown. Neither engine is clearly against ${safe.san} (${engines(safe)}).${lost.length ? ` ${lost.join('; ')}.` : ''}${planLost}`, ['RISK']);
    }
    return out(top, 'Practical', `Practical d${d}${top.by === 'maia' ? " with Maia's replies" : ''}: ${top.san} ${v1(top.value)}${second ? ` against ${readText(second)}` : ''}${lost.length ? `; ${lost.join('; ')}` : ''}.`);
  };
  const base = cascade();
  const c = base.chosen;
  // His ChessDB tie-break (the owner, 2026-12-21), before the plan, data-backed and siblings' rules: of the rows within
  // `close` of the top (a row Practical does not read by what it said), ChessDB's best where it leads ours by the bar and
  // Stockfish does not have it `engineGap` or more below ours.
  const tieField = rows.filter((r) => eff(top) - eff(r) < n.close);
  const tie = cdbTieOf(tieField, c.move, sfAny, tieN);
  if (tie) {
    const r = rows.find((x) => same(x.san, tie.row.san))!;
    const was = c.rule === 'the plan move' ? `The plan move ${c.move} (${o.prefer?.reason ?? ''}) gives way` : c.rule === "the siblings' move" ? `The siblings' move ${c.move} (${o.sibling?.text ?? ''} are met with it) gives way` : `${c.move} (${c.rule}) gives way`;
    const why = `His ChessDB tie-break (2026-12-21: "When multiple moves have similar practical evaluation but one move has better chessdb, the move with chessdb is probably the better alternative, especially when our position is bad"): within ${n.close} of the top at Practical (${tieField.map(readText).join(', ')}), ${tie.text}. ${was}: ${c.why}`;
    const got = out(r, 'ChessDB breaks the tie', why, ['CLOSE'], top, true);
    return r.value === undefined ? { chosen: engineMarked(got.chosen, o, sharpN) } : got;
  }
  // Rule 2's second clause, generalised: a row near the top Practical does not read that Stockfish is clearly for (`engineGap`
  // or more above ours) and ChessDB is not clearly against.
  const unread = tieField.filter((r) => r.value === undefined && !same(r.san, c.move));
  const mineRow = rows.find((x) => same(x.san, c.move));
  const bySf = mineRow ? unread.filter((r) => (sfGap(r, mineRow) ?? -Infinity) >= n.engineGap && !((cdbGap(mineRow, r) ?? -Infinity) >= n.engineGap)).sort((a, b) => sfOf(b.san)! - sfOf(a.san)!)[0] : undefined;
  if (bySf && mineRow) {
    const got = out(bySf, 'Stockfish decides', `${bySf.san} is within ${n.close} of the top on what Practical said (${readText(bySf)}), not read, and Stockfish 19 is clearly for it (${pawn(sfOf(bySf.san))} against ${c.move} ${pawn(sfOf(c.move))}), ChessDB not clearly against it (${pawn(bySf.cdb)} against ${pawn(mineRow.cdb)}). ${c.move} had been chosen by ${c.rule}: ${c.why}`, ['CLOSE'], top, true);
    return { chosen: engineMarked(got.chosen, o, sharpN) };
  }
  return base;
}

/** Both engines have `r` ahead of `mine` by any margin: ChessDB's evals and Stockfish 19's (searched by name, else the screen's), each known for both. */
function enginesAhead(r: Row, mine: Row, sf: (san: string) => number | undefined): boolean {
  const a = sf(r.san);
  const b = sf(mine.san);
  return r.cdb !== undefined && mine.cdb !== undefined && r.cdb > mine.cdb && a !== undefined && b !== undefined && Number.isFinite(a) && Number.isFinite(b) && a > b;
}

/**
 * LOST ROW (the owner, 2026-12-21, after 8. b4 and 8. Qd2 were lost without a word: "This "grow" tool doesn't seem to do the
 * job correctly"): a row the call does not say why it was not taken, where another row (one Practical does not read
 * included) was the top on what Practical said at depth 5, or both engines had it ahead of the choice by any margin while it
 * was within `contend` of it at Practical. A row the call weighed (`weighed`: the contenders it compared, and the rows its
 * words name with a reason) is said why. A forced move is his: no row is lost to it. An older call with no `weighed` is read
 * by what it asked: the rows at depth 7, Maia's rows where Maia decided, the rows the engines' rule names.
 */
export function lostRows(o: { rows5?: readonly Row[]; rows7?: readonly Row[]; rowsMaia?: readonly Row[]; sf?: ReadonlyMap<string, number> | Readonly<Record<string, number>>; screen?: readonly ScreenTop[] }, c: Chosen, contend = GROW_DEFAULTS.contend): { san: string; why: string }[] {
  if (c.rule === 'forced' || !o.rows5?.length) return [];
  const sfMap = o.sf instanceof Map ? o.sf : new Map(Object.entries(o.sf ?? {}));
  const sf = (san: string) => [...sfMap].find(([k]) => same(k, san))?.[1] ?? o.screen?.find((t) => same(t.san, san))?.cp;
  const explained = (san: string) => {
    if (same(san, c.move)) return true;
    if (c.weighed) return c.weighed.some((w) => same(w, san));
    if (o.rows7?.some((r) => same(r.san, san))) return true;
    if (c.rule === 'Practical with Maia') return o.rowsMaia?.some((r) => same(r.san, san) && r.value !== undefined) ?? false;
    if (['ChessDB decides', 'Stockfish decides', 'the engines decide', 'the engines outweigh Practical'].includes(c.rule)) return new RegExp(`(^|[\\s(,;])${bare(san).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s),;:]`).test(c.why);
    return false;
  };
  // Maia's values in place of the rows Practical did not read, as the rules read them.
  const rows = withMaia(o.rows5, o.rowsMaia).rows.filter((r) => effOf(r) !== undefined);
  if (!rows.length) return [];
  const out: { san: string; why: string }[] = [];
  const top = rows.reduce((a, b) => (effOf(b)! > effOf(a)! ? b : a));
  const mine = find(rows, c.move);
  if (!explained(top.san)) out.push({ san: top.san, why: `${top.san} was the top on what Practical said at depth 5 (${v1(effOf(top))}${top.value === undefined ? `, ${top.short ?? 'not read'}` : top.by === 'maia' ? ", with Maia's replies" : ''})` });
  if (mine && effOf(mine) !== undefined) {
    for (const r of rows) {
      if (same(r.san, c.move) || out.some((x) => same(x.san, r.san)) || explained(r.san)) continue;
      if (effOf(mine)! - effOf(r)! >= contend || !enginesAhead(r, mine, sf)) continue;
      out.push({ san: r.san, why: `both engines have ${r.san} ahead of ${bare(c.move)} (ChessDB ${pawn(r.cdb)} against ${pawn(mine.cdb)}, Stockfish 19 ${pawn(sf(r.san))} against ${pawn(sf(c.move))}) and it was within ${contend} at Practical d5 (${v1(effOf(r))}${r.value === undefined ? `, ${r.short ?? 'not read'}` : ''} against ${v1(effOf(mine))})` });
    }
  }
  return out;
}

/** The lost-row check on a node's call: LOST ROW in its flags and its words, a high item (the owner, 2026-12-21). */
export function markLost(c: Chosen, lost: readonly { san: string; why: string }[]): Chosen {
  if (!lost.length) return c;
  return { ...c, why: `${c.why} LOST ROW (a high item): ${lost.map((x) => x.why).join('; ')}; the call does not say why ${lost.length > 1 ? 'they were' : 'it was'} not taken.`, flags: [...new Set([...c.flags, 'LOST ROW'])] };
}

/* ------------------------------------------------------------------ the tree */

/** A reply after our move at a node: its share of the games there, the reach it is met at, and where it leads. */
export interface GrowReply {
  san: string;
  /** The position after it (the key of a node, when the tree has one there). */
  key: string;
  share: number;
  games: number;
  reach: number;
  /** The tree has a node at `key` and this reply is one of the orders into it. */
  to?: true;
  /** It reaches a position the study continues from (another order, any chapter): where, as a note writes it. */
  note?: string;
  /** Its share is Maia's likelihood, the games after our move being under the thin bar (deep mode); absent: the games'. */
  by?: 'maia';
}

export type NodeKind = 'full' | 'shown';

/**
 * One position where we move, whatever orders reach it. `full`: reached at the lowest bar or more by a reply of 2% or
 * more, and not below a reply the width rule makes a clickable line (where the limits decide, §5.316): its replies are grown. `shown`: our move alone, for
 * a line or a sentence in the comment (a narrow reply; a likely reply under the bar; the depth asked).
 */
export interface GrowNode {
  key: string;
  /** The order it is written by (`assignPaths`: a drilled order first, then the most reached): the moves from move 1. */
  path: string[];
  line: string;
  fen: string;
  /** Every reply of the tree that reaches it: the parent's key and the reply. */
  from: { key: string; san: string }[];
  reach: number;
  kind: NodeKind;
  rows5?: Row[];
  rows7?: Row[];
  /** Practical with Maia's replies, where asked (no row, or the top UNVALUED; his rule of 2026-12-16). */
  rowsMaia?: Row[];
  sf?: Record<string, number>;
  screen?: ScreenTop[];
  best?: string;
  sibling?: { move: string; text: string };
  transposes?: { move: string; to: string }[];
  chosen?: Chosen;
  /** The replies of 2% or more after our move, once it is chosen and the games there are read; absent: not read yet. */
  replies?: GrowReply[];
  /** Why its replies are not grown: the depth asked, no games after our move (past a local index's plies), the game over, the study. */
  stop?: string;
  /**
   * Where the study continues the position after our move (another order, any chapter), as a note writes it: the line ends
   * on our move with one "transposes to" note, and its replies are the study's (the batch h4-plan-2026-12-16: H2's 6. h4
   * Bxf4 7. Qxf4 reached decision 1's position, and each reply got a note of its own).
   */
  into?: string;
  /** Reached by a reply whose share is Maia's likelihood (deep mode, the games under the thin bar). */
  by?: 'maia';
  /**
   * Our move's scores at depth, once the lines below are grown (growrun.ts `riskAfter`, risk.ts `prepared`): its score
   * backed up through the tree, the positions of ours counted in, the common reply where we score lowest after preparation,
   * the spread and how many are under 50, and the worst-case line with its numbers.
   */
  deep?: { value: number; positions: number; worst?: { san: string; share: number; v: number; below: boolean; elsewhere?: boolean }; spread?: number; under?: number; line?: string };
}

export interface GrowTree {
  v: 1;
  study: string;
  chapter: string;
  system: string;
  /** The line to the root, where we move, and its reach over every move order the study has. */
  root: string;
  rootKey: string;
  rootReach: number;
  /** What the numbers rest on: another source or other settings are another tree, never resumed. */
  stamp: string;
  nodes: Record<string, GrowNode>;
  /** Positions Practical was asked about so far, for the budget and the report. */
  asked: number;
  /**
   * Lines of the study kept as they stand (`grow --keep-below`) that end on the opponent's move (PLAN.md §5.309): the position
   * after it, the line and its reach. Each is a node of its own, whatever the bars, whose move ends the line on ours.
   */
  ends?: { key: string; path: string[]; reach: number }[];
}

export interface GrowSettings {
  /** The lowest reach at which the measure drills a reply (the bars: 1 in 5,000). */
  floor: number;
  width: WidthRule;
  /** Whether the width rule decides (a narrow reply is `shown`) or only informs (grown like any other; PLAN.md §5.316); absent: decides, as a tree grown before. */
  limits?: Limits;
  /** A likely reply (10% or more) under the bar is shown with our move where reached 1 in this many or more (audit.json's likely.oneIn). */
  likelyOneIn: number;
  /** Our moves below the root, at most. */
  depth: number;
  numbers: GrowNumbers;
  /**
   * Deep mode (`--deep-like`, the owner, 2026-12-16): `floor` is then the reach the existing system's lines end at, and
   * where the games after our move are under `thin` a reply's share is Maia's likelihood (`maia`: the model and rating).
   */
  deep?: { thin: number; maia: string };
  /** The judge's lowest bar, for risk's common replies (deep mode grows below it); absent: `floor`. */
  bar?: number;
}

export const growSettings = (o: Partial<GrowSettings> = {}): GrowSettings => ({ floor: lowestBar(), width: WIDTH_DEFAULT, likelyOneIn: LIKELY_ONE_IN, depth: 10, numbers: GROW_DEFAULTS, ...o });

/**
 * What a reply becomes in the tree, by the judge's own numbers: `full` where it is one the walk past the study's moves
 * would follow (2% or more, reached at the lowest bar or more) and the width rule does not make it a clickable line;
 * `shown` (our move only) where the width rule does, or where it is a likely reply (10% or more) under the bar reached
 * 1 in `likelyOneIn` or more, which the comment shows with our move; else nothing. Where the limits inform (§5.316) a narrow
 * reply is `full` like any other; the floor stays, as how far grow searches.
 */
export function replyKind(share: number, reach: number, s: GrowSettings): NodeKind | undefined {
  const common = reach >= GUIDE_REACH && share >= GUIDE_SHARE;
  if (share >= WALK_SHARE && reach >= s.floor) return s.limits !== 'inform' && !common && widthReason(share, reach, s.width) !== undefined ? 'shown' : 'full';
  if (share >= GUIDE_SHARE && reach >= 1 / s.likelyOneIn) return 'shown';
  return undefined;
}

/** The position after a line from the standard start; undefined when a move does not play. */
export function positionAt(sans: readonly string[]): Position | undefined {
  const pos = Chess.default();
  for (const san of sans) {
    const m = parseSan(pos, san);
    if (!m) return undefined;
    pos.play(m);
  }
  return pos;
}

/** A line as the chapter writes it, each move canonical; undefined when one does not play. */
export function canonical(sans: readonly string[]): string[] | undefined {
  const pos = Chess.default();
  const out: string[] = [];
  for (const san of sans) {
    const m = parseSan(pos, san);
    if (!m) return undefined;
    out.push(makeSan(pos, m));
    pos.play(m);
  }
  return out;
}

const START = Chess.default();
export const lineOfPath = (path: readonly string[]): string => lineText(START, [...path]);
const fenOf = (p: Position) => makeFen(p.toSetup());

/** A move with its number as a comment's line writes it: "5... a6" first, then "6. h4". */
const numbered = (ply: number, san: string, first: boolean) => (ply % 2 === 0 ? `${ply / 2 + 1}. ${san}` : first ? `${(ply - 1) / 2 + 1}... ${san}` : san);

export function newTree(o: { study: string; chapter: string; system: string; root: readonly string[]; reach: number; stamp: string }): GrowTree {
  const path = canonical(o.root);
  const pos = path && positionAt(path);
  if (!path || !pos) throw new Error(`the root does not play from move 1: ${o.root.join(' ')}`);
  const key = positionKeyOf(pos);
  const node: GrowNode = { key, path, line: lineOfPath(path), fen: fenOf(pos), from: [], reach: o.reach, kind: 'full' };
  return { v: 1, study: o.study, chapter: o.chapter, system: o.system, root: node.line, rootKey: key, rootReach: o.reach, stamp: o.stamp, nodes: { [key]: node }, asked: 0 };
}

/** A reply as the drilled set names it, whatever order its position is written by: the position before our move, and the reply. */
export const edgeId = (parent: string, san: string): string => `${parent}|${bare(san)}`;

/** Our moves from the root to a node, the node's own included. */
export const depthOf = (tree: GrowTree, node: GrowNode): number => (node.path.length - tree.nodes[tree.rootKey]!.path.length) / 2 + 1;

/** The reach of every node again, from the root down: a node's is the sum over the replies that reach it (every order of the tree). */
export function reaches(tree: GrowTree): void {
  const root = tree.nodes[tree.rootKey]!;
  const own = new Map((tree.ends ?? []).map((e) => [e.key, e.reach]));
  // Positions only get deeper along a line, so a pass in the order of the shortest way in is enough but for a node whose
  // longer order feeds a shorter one's child; a few passes settle those.
  for (let pass = 0; pass < 4; pass++) {
    const into = new Map<string, number>();
    for (const n of Object.values(tree.nodes)) for (const r of n.replies ?? []) if (r.to) into.set(r.key, (into.get(r.key) ?? 0) + n.reach * r.share);
    let moved = false;
    for (const n of Object.values(tree.nodes)) {
      const reach = n === root ? tree.rootReach : Math.max(into.get(n.key) ?? 0, own.get(n.key) ?? 0);
      if (Math.abs(reach - n.reach) > 1e-15) moved = true;
      n.reach = reach;
      for (const r of n.replies ?? []) r.reach = n.reach * r.share;
    }
    if (!moved) break;
  }
}

/** The nodes still to choose a move at, the most reached first. */
export const pending = (tree: GrowTree): GrowNode[] => Object.values(tree.nodes).filter((n) => !n.chosen && (n.reach > 0 || n.key === tree.rootKey || tree.ends?.some((e) => e.key === n.key))).sort((a, b) => b.reach - a.reach);

/**
 * The study's lines that end on the opponent's move put into the tree (`ends`, PLAN.md §5.309): a node where the tree has
 * none, our move alone (`shown`), chosen by the same rules as any other; its parent's replies are its siblings where the
 * tree has the parent. Put again on a resumed run, nothing changes.
 */
export function withEnds(tree: GrowTree, ends: readonly { path: readonly string[]; reach: number }[]): void {
  tree.ends = [];
  const byLine = new Map(Object.values(tree.nodes).map((n) => [n.path.join(' '), n]));
  for (const e of ends) {
    const pos = positionAt(e.path);
    if (!pos) continue;
    const path = [...e.path];
    const key = positionKeyOf(pos);
    tree.ends.push({ key, path, reach: e.reach });
    const parent = byLine.get(path.slice(0, -2).join(' '));
    const from = parent?.chosen && same(parent.chosen.move, path.at(-2)!) ? [{ key: parent.key, san: path.at(-1)! }] : [];
    tree.nodes[key] ??= { key, path, line: lineOfPath(path), fen: fenOf(pos), from, reach: e.reach, kind: 'shown' };
  }
}

/** Why a line end's move is not written (it stays on the opponent's move): no move chosen, or one resting on the engines alone; undefined: written. */
export function endLeft(node: GrowNode | undefined): string | undefined {
  const c = node?.chosen;
  if (!node || !c) return 'no move chosen (the budget stopped before it)';
  const games = (node.rows5 ?? []).reduce((a, r) => a + r.games, 0);
  const none = games === 0 ? 'no game at the position, and ' : '';
  if (c.rule === 'Stockfish, no row') return `${none}engines only: Practical has no row there (${c.move} is Stockfish 19's best)`;
  if (c.flags.includes('ENGINE ONLY')) return `${none}engines only: ${c.move} (${c.rule}) rests on them alone; explore it, or decide it by hand`;
  return undefined;
}

/** The line ends whose move is written: roots of their own beside the tree's. */
const endRoots = (tree: GrowTree): GrowNode[] => (tree.ends ?? []).flatMap((e) => {
  const n = tree.nodes[e.key];
  if (!n || endLeft(n) !== undefined) return [];
  // Written at the study's own line, whatever order of the tree reaches the position.
  n.path = [...e.path];
  n.line = lineOfPath(e.path);
  return [n];
});

/** The key of the position after our move at a node; undefined when it does not play. */
export function keyAfter(node: GrowNode): string | undefined {
  const pos = positionAt(node.path);
  const m = pos && node.chosen ? parseSan(pos, node.chosen.move) : undefined;
  if (!pos || !m) return undefined;
  pos.play(m);
  return positionKeyOf(pos);
}

/**
 * Each chosen node whose move leads into a position the study continues from (`place`): the line ends on our move with a
 * "transposes to" note, its replies being the study's (read again from a tree an older run grew). Returns those changed.
 */
export function intoStudy(tree: GrowTree, place: (key: string) => string | undefined): GrowNode[] {
  const out: GrowNode[] = [];
  for (const n of Object.values(tree.nodes)) {
    if (!n.chosen || n.into !== undefined) continue;
    const k = keyAfter(n);
    const there = k === undefined ? undefined : place(k);
    if (there === undefined) continue;
    n.into = there;
    if (n.replies !== undefined) {
      n.replies = [];
      n.stop = `transposes to ${there}`;
    }
    out.push(n);
  }
  return out;
}
/** The nodes with a move whose replies are still to read (just chosen, or made `full` by another order). */
export const unread = (tree: GrowTree): GrowNode[] => Object.values(tree.nodes).filter((n) => n.chosen && n.replies === undefined);

/**
 * The move the sibling replies are met with at a node (rules.md section 2, as siblings.ts reads a pattern: two replies or
 * more with the same answer, more than any other answer has). `others`: the other replies at the position before the
 * reply that already have an answer, in the tree (chosen before this one: the most reached first) and in the study.
 * Undefined: no pattern, or its move is not legal here. `ply`: the reply's; `at`: the line before it.
 */
export function siblingOf(pos: Position, ply: number, at: string, others: readonly { san: string; ours: string }[]): { move: string; text: string } | undefined {
  const by = new Map<string, string[]>();
  for (const x of others) by.set(bare(x.ours), [...new Set([...(by.get(bare(x.ours)) ?? []), x.san])]);
  const groups = [...by].sort((a, b) => b[1].length - a[1].length);
  const top = groups[0];
  if (!top || top[1].length < 2 || (groups[1] && groups[1][1].length === top[1].length)) return undefined;
  const m = parseSan(pos, top[0]);
  if (!m) return undefined;
  const namedReplies = top[1].map((r) => `${Math.floor(ply / 2) + 1}${ply % 2 ? '...' : '.'} ${r}`);
  const words = namedReplies.length > 1 ? `${namedReplies.slice(0, -1).join(', ')} and ${namedReplies.at(-1)}` : namedReplies[0]!;
  return { move: makeSan(pos, m), text: `${words} at ${at || 'the start'}` };
}

/**
 * The replies after our move at a node, read from the games there: every reply of 2% or more (the inventory's floor), with
 * the position it reaches. A `shown` node has none (our move alone is written); nor has one past the depth asked, with no
 * games after our move, or with the game over (`stop` says which).
 */
export function readReplies(tree: GrowTree, node: GrowNode, games: CompactExplorer | undefined, s: GrowSettings, likely?: readonly { san: string; prob: number }[]): void {
  const pos = positionAt(node.path);
  const move = pos && node.chosen ? parseSan(pos, node.chosen.move) : undefined;
  if (!pos || !move) throw new Error(`the move chosen does not play at ${node.line}: ${node.chosen?.move}`);
  pos.play(move);
  node.replies = [];
  delete node.stop;
  if (node.into !== undefined) {
    node.stop = `transposes to ${node.into}`;
    return;
  }
  if (node.kind === 'shown') return;
  if (pos.isEnd()) node.stop = 'the game is over';
  else if (depthOf(tree, node) >= s.depth) node.stop = `the depth asked (${s.depth} of our moves from the root)`;
  if (node.stop) return;
  // Deep mode: under the thin bar the games' shares are not read; Maia's likelihood is the share (marked `by: 'maia'`).
  if (s.deep && (!games || games.total < s.deep.thin) && likely?.length) {
    for (const m of likely) {
      const reply = parseSan(pos, m.san);
      if (!reply || m.prob < WALK_SHARE) continue;
      const after = pos.clone();
      after.play(reply);
      if (after.isEnd()) continue;
      const san = makeSan(pos, reply);
      const g = games?.moves.find((x) => same(x.san, san));
      node.replies.push({ san, key: positionKeyOf(after), share: m.prob, games: g ? (g.white ?? 0) + (g.draws ?? 0) + (g.black ?? 0) : 0, reach: node.reach * m.prob, by: 'maia' });
    }
    node.replies.sort((a, b) => b.share - a.share);
    if (!node.replies.length) node.stop = 'no reply of 2% or more by Maia';
    return;
  }
  if (!games || !games.total) node.stop = games ? 'no games after our move' : 'the games after our move are not known (past a local index\'s plies, or not answered)';
  if (node.stop || !games) return;
  for (const m of games.moves) {
    const g = (m.white ?? 0) + (m.draws ?? 0) + (m.black ?? 0);
    const share = g / games.total;
    const reply = parseSan(pos, m.san);
    if (!reply || share < WALK_SHARE) continue;
    const after = pos.clone();
    after.play(reply);
    if (after.isEnd()) continue;
    node.replies.push({ san: makeSan(pos, reply), key: positionKeyOf(after), share, games: g, reach: node.reach * share });
  }
  node.replies.sort((a, b) => b.share - a.share);
}

/**
 * Every reply read so far given its place, by the reach it is met at now (`reaches` first): into a position the study
 * continues from, a note (`place`); into a node the tree has, one more order into it; else a new node by `replyKind`. A
 * `shown` node a reply now reaches as `full` is grown (its replies read again). Returns whether anything changed: reach
 * flows on through what was linked, so the caller runs `reaches` and this again until it does not.
 */
export function link(tree: GrowTree, s: GrowSettings, place: (key: string) => string | undefined): boolean {
  let changed = false;
  for (const node of Object.values(tree.nodes).sort((a, b) => b.reach - a.reach)) {
    if (!node.chosen) continue;
    for (const r of node.replies ?? []) {
      const kind = replyKind(r.share, r.reach, s);
      const had = tree.nodes[r.key];
      if (r.to) {
        if (kind === 'full' && had && had.kind === 'shown') {
          had.kind = 'full';
          delete had.replies;
          changed = true;
        }
        continue;
      }
      if (r.note !== undefined) continue;
      const there = place(r.key);
      if (there !== undefined) {
        if (kind !== undefined || r.share >= UNLIKELY) {
          r.note = there;
          changed = true;
        }
        continue;
      }
      if (had) {
        if (kind === undefined && r.share < UNLIKELY) continue;
        r.to = true;
        if (!had.from.some((f) => f.key === node.key && same(f.san, r.san))) had.from.push({ key: node.key, san: r.san });
        if (kind === 'full' && had.kind === 'shown') {
          had.kind = 'full';
          delete had.replies;
        }
        changed = true;
        continue;
      }
      if (kind === undefined) continue;
      const path = [...node.path, node.chosen.move, r.san];
      const pos = positionAt(path);
      if (!pos) continue;
      tree.nodes[r.key] = { key: r.key, path, line: lineOfPath(path), fen: fenOf(pos), from: [{ key: node.key, san: r.san }], reach: r.reach, kind, ...(r.by ? { by: r.by } : {}) };
      r.to = true;
      changed = true;
    }
  }
  return changed;
}

/** `reaches` and `link` until nothing moves (a second order into a node raises the reach of what is below it). */
export function settle(tree: GrowTree, s: GrowSettings, place: (key: string) => string | undefined): void {
  for (let i = 0; i < 20; i++) {
    reaches(tree);
    if (!link(tree, s, place)) break;
  }
  reaches(tree);
}

/**
 * The order each node is written by, from the root down: of the replies that reach it from a node written in the tree, a
 * drilled one first (so that a note never leads to a position only a comment has), then the most reached. With no
 * `drilled`, the most reached. Returns the nodes written in the tree: the root, and those a drilled reply reaches.
 */
export function assignPaths(tree: GrowTree, drilled?: ReadonlySet<string>): Set<string> {
  const root = tree.nodes[tree.rootKey]!;
  const ends = endRoots(tree);
  const inTree = new Set<string>([root.key, ...ends.map((n) => n.key)]);
  const done = new Set<string>(inTree);
  const queue: GrowNode[] = [root, ...ends];
  // Breadth first, the most reached node first at each depth.
  while (queue.length) {
    const node = queue.shift()!;
    if (!node.chosen) continue;
    const kids = (node.replies ?? []).filter((r) => r.to && tree.nodes[r.key]).sort((a, b) => b.reach - a.reach);
    for (const r of kids) {
      const kid = tree.nodes[r.key]!;
      const isDrilled = drilled ? drilled.has(edgeId(node.key, r.san)) && inTree.has(node.key) : inTree.has(node.key);
      if (done.has(kid.key)) {
        // A drilled order found after a comment's order had named it: the drilled one writes it.
        if (isDrilled && !inTree.has(kid.key)) {
          inTree.add(kid.key);
          kid.path = [...node.path, node.chosen.move, r.san];
          kid.line = lineOfPath(kid.path);
          queue.push(kid);
        }
        continue;
      }
      done.add(kid.key);
      if (isDrilled) inTree.add(kid.key);
      kid.path = [...node.path, node.chosen.move, r.san];
      kid.line = lineOfPath(kid.path);
      queue.push(kid);
    }
  }
  return inTree;
}

/* ------------------------------------------------------------------ the tree as lines for apply */

/** Whether a reply is the order its node is written by. */
const isHome = (tree: GrowTree, node: GrowNode, r: GrowReply): boolean => {
  const to = tree.nodes[r.key];
  return r.to === true && to !== undefined && to.path.length === node.path.length + 2 && same(to.path.at(-1)!, r.san) && same(to.path.at(-2)!, node.chosen?.move ?? '') && to.path.slice(0, -2).join(' ') === node.path.join(' ');
};

export interface LinesIn {
  tree: GrowTree;
  /** The replies drilled, by `edgeId`. */
  drilled: ReadonlySet<string>;
  /** `all`: every reply of the tree as a move and no comment (the chapter the judge first reads). */
  all?: boolean;
  /** What a non-drilled reply is in the comment: a clickable line, a sentence, or left out. */
  shown?(node: GrowNode, r: GrowReply): 'line' | 'sentence' | 'none';
  /** The cost of a wrong answer after a reply (the measure's expected loss of our move there), for the lines' order. */
  cost?(node: GrowNode, r: GrowReply): number | undefined;
  /** A sentence for our move at a node, by the line to and with it: the batch's own words in place of the tool's. */
  sentences?: Readonly<Record<string, string>>;
  /**
   * A reply the study drills there already, where what stands is kept (`grow --keep-below`, §5.296): not drilled by the
   * tree, it is left out of our move's comment (no line, sentence or note for a move the study has as a move).
   */
  standing?(node: GrowNode, r: GrowReply): boolean;
}

/** The tool's own sentence where our move is not the siblings' (rules.md section 2: "we need to explain why"): the numbers, no claim beyond them. */
export function siblingSentence(node: GrowNode): string | undefined {
  const c = node.chosen;
  if (!c || !node.sibling || !c.flags.includes('SIBLING DIFFERS') || c.rule === 'forced') return undefined;
  const both = (rows: readonly Row[] | undefined) => (find(rows, c.move)?.value !== undefined && find(rows, node.sibling!.move)?.value !== undefined ? rows : undefined);
  const rows = both(node.rows7) ?? both(node.rows5);
  if (!rows) return `${bare(c.move)} here, not ${bare(node.sibling.move)} as against the sibling replies.`;
  return `${bare(c.move)} here, not ${bare(node.sibling.move)} as against the sibling replies: Practical has ${find(rows, c.move)!.value!.toFixed(1)} against ${find(rows, node.sibling.move)!.value!.toFixed(1)}.`;
}

export interface TreeLines {
  lines: string[];
  /** Positions of ours written in the tree, the drilled replies and the notes among them. */
  ours: number;
  drilled: number;
  notes: number;
  sentences: { line: string; text: string; auto: boolean }[];
  /**
   * Orders of the tree whose move leads to the position another order's move leads to, written there: the line ends on our
   * move with one "transposes to" note (`line`: to and with our move; `to`: the other order's, as the note writes it).
   */
  joined: { line: string; to: string }[];
}

/**
 * The tree as PGN movetext for `apply`'s `lines`, one line a leaf, from move 1, each with its comments (a move met by two
 * lines carries the same comment in both). `assignPaths` first. The comment on our move: a sentence where the batch gave
 * one or our move is not the siblings', then a sentence for each rare easy reply ("5... h5 is met by 6. Bd3."), then the
 * clickable lines `(5... a6 6. h4)` by likelihood times what a wrong answer costs (clickables' ORDER rule: the cost never
 * counted below the mid limit). A drilled reply into a position the study or another order of the tree continues from
 * ends in a "transposes to" note (apply writes its text again); so does a shown one where our move would end the line.
 */
export function treeLines(o: LinesIn): TreeLines {
  const { tree } = o;
  const lines: string[] = [];
  const said: TreeLines['sentences'] = [];
  const seen = new Set<string>();
  let drilled = 0;
  let notes = 0;
  const joined: TreeLines['joined'] = [];
  const drills = (node: GrowNode, r: GrowReply) => o.all === true || o.drilled.has(edgeId(node.key, r.san));
  // Two orders of the tree whose moves lead to one position (the batch h4-deep-2026-12-16: 6. h4 Bxf4 7. Qxf4 c5 8. h5 and
  // 6. h4 c5 7. h5 Bxf4 8. Qxf4): the position after our move is written below one of them, the one that is home to most of
  // the drilled replies there (the first written, on a tie), and the other ends on our move with one note into it, not a
  // note on each reply. Read from the written nodes alone, so the note never leads to a position only a comment has.
  const homeAfter = new Map<string, { node: GrowNode; home: number }>();
  {
    const written = new Set<string>();
    const order: GrowNode[] = [];
    const dfs = (node: GrowNode) => {
      if (!node.chosen || written.has(node.key)) return;
      written.add(node.key);
      order.push(node);
      for (const r of node.replies ?? []) if (drills(node, r) && isHome(tree, node, r)) dfs(tree.nodes[r.key]!);
    };
    dfs(tree.nodes[tree.rootKey]!);
    for (const n of endRoots(tree)) dfs(n);
    for (const node of order) {
      if (node.into !== undefined) continue;
      const kids = (node.replies ?? []).filter((r) => drills(node, r) && (r.note !== undefined || tree.nodes[r.key]?.chosen));
      if (!kids.length) continue;
      const after = keyAfter(node);
      if (after === undefined) continue;
      const home = kids.filter((r) => isHome(tree, node, r)).length;
      const had = homeAfter.get(after);
      if (!had || home > had.home) homeAfter.set(after, { node, home });
    }
  }
  const text = (moves: readonly { san: string; comment: string; note?: string }[]) => moves.map((m, i) => `${i % 2 === 0 ? `${i / 2 + 1}. ` : ''}${m.san}${m.comment ? ` {${m.comment}}` : ''}${m.note ? ` {${m.note}}` : ''}`).join(' ');
  const walk = (node: GrowNode, before: { san: string; comment: string; note?: string }[]) => {
    if (!node.chosen) return;
    const first = !seen.has(node.key);
    seen.add(node.key);
    const move = node.chosen.move;
    const ply = node.path.length;
    const at = lineOfPath([...node.path, move]);
    const after = node.into === undefined ? keyAfter(node) : undefined;
    const other = after === undefined ? undefined : homeAfter.get(after)?.node;
    if (other && other.key !== node.key) {
      // Another order of the tree continues the position after our move: one note on our move, the line's end.
      const to = lineOfPath([...other.path, other.chosen!.move]);
      const own = o.sentences?.[at];
      const sentence = own ?? siblingSentence(node);
      if (first && sentence && !o.all) said.push({ line: at, text: sentence, auto: own === undefined });
      if (first) joined.push({ line: at, to });
      notes++;
      lines.push(text([...before, { san: move, comment: o.all ? '' : sentence ?? '', note: `transposes to ${to}` }]));
      return;
    }
    const kids: { r: GrowReply; kind: 'drill' | 'note' }[] = [];
    const inLines: { r: GrowReply; text: string; weight: number }[] = [];
    const inWords: string[] = [];
    const noted: GrowReply[] = [];
    for (const r of node.replies ?? []) {
      const to = r.to ? tree.nodes[r.key] : undefined;
      const isDrilled = drills(node, r);
      if (!isDrilled && o.standing?.(node, r)) continue;
      const how = o.shown?.(node, r) ?? (r.share >= UNLIKELY ? 'line' : 'none');
      const weight = r.share * Math.max(o.cost?.(node, r) ?? 0, MID);
      if (r.note !== undefined) {
        if (isDrilled) kids.push({ r, kind: 'note' });
        else if (!o.all && how !== 'none' && r.share >= UNLIKELY) noted.push(r);
        continue;
      }
      if (!to?.chosen) continue;
      if (isDrilled) kids.push({ r, kind: isHome(tree, node, r) ? 'drill' : 'note' });
      else if (o.all) continue;
      else if (how === 'line') inLines.push({ r, text: `(${numbered(ply + 1, r.san, true)} ${numbered(ply + 2, to.chosen.move, false)})`, weight });
      else if (how === 'sentence') inWords.push(`${numbered(ply + 1, r.san, true)} is met by ${numbered(ply + 2, to.chosen.move, false)}.`);
    }
    // A reply into the study that is not drilled is a sentence in our move's comment ("3... Nf6 transposes to …"), but
    // not where our move ends the line: the study reads a line end's "transposes to" as the note of that end (and apply
    // would drop it, the position after our move continuing nowhere). There the reply is written, with its note.
    if (kids.length) inWords.unshift(...noted.map((r) => `${numbered(ply + 1, r.san, true)} transposes to ${r.note}.`));
    else kids.push(...noted.map((r) => ({ r, kind: 'note' as const })));
    const own = o.sentences?.[at];
    const auto = own === undefined ? siblingSentence(node) : undefined;
    const sentence = own ?? auto;
    if (first && sentence && !o.all) said.push({ line: at, text: sentence, auto: own === undefined });
    const comment = o.all ? '' : [sentence ?? '', ...inWords, inLines.sort((a, b) => b.weight - a.weight || b.r.share - a.r.share).map((l) => l.text).join(' ')].filter(Boolean).join(' ');
    // Our move leads into the study: one note on it, the line's end (in a comment of its own, as apply writes it again).
    const me = [...before, { san: move, comment, ...(node.into !== undefined ? { note: `transposes to ${node.into}` } : {}) }];
    if (node.into !== undefined) notes++;
    if (!kids.length) {
      lines.push(text(me));
      return;
    }
    for (const k of kids) {
      if (k.kind === 'note') {
        notes++;
        lines.push(text([...me, { san: k.r.san, comment: `transposes to ${k.r.note ?? lineOfPath(tree.nodes[k.r.key]!.path)}` }]));
        continue;
      }
      drilled++;
      walk(tree.nodes[k.r.key]!, [...me, { san: k.r.san, comment: '' }]);
    }
  };
  const root = tree.nodes[tree.rootKey]!;
  walk(root, root.path.map((san) => ({ san, comment: '' })));
  for (const n of endRoots(tree)) if (!seen.has(n.key)) walk(n, n.path.map((san) => ({ san, comment: '' })));
  return { lines, ours: seen.size, drilled, notes, sentences: said, joined };
}

/** Every reply of the tree with the path it has as the tree stands (`assignPaths`): what the judge's rows are matched against. */
export function treeReplies(tree: GrowTree): { node: GrowNode; reply: GrowReply; path: string[]; edge: string }[] {
  const out: { node: GrowNode; reply: GrowReply; path: string[]; edge: string }[] = [];
  for (const node of Object.values(tree.nodes)) {
    if (!node.chosen) continue;
    for (const reply of node.replies ?? []) if (reply.to || reply.note !== undefined) out.push({ node, reply, path: [...node.path, node.chosen.move, reply.san], edge: edgeId(node.key, reply.san) });
  }
  return out;
}

/** A judge's row as far as the drilled set and the comments read it (judge.ts JudgeRow). */
export interface Judged {
  path: readonly string[];
  drill: boolean;
  stand?: string;
  share?: number;
  next?: readonly { cls: string; expLoss: number; path: readonly string[] }[];
  hardest?: { cls: string; expLoss: number; path?: readonly string[] };
}

const joined = (path: readonly string[]) => path.map(bare).join(' ');

/**
 * The replies of the tree the judge drills, from its rows (matched by their paths as the tree stands): every row it would
 * drill that is a reply of the tree, and every reply above it on its line (a drilled line is whole from the root).
 * `had`: those drilled before, kept (a reply once drilled is not taken back by a later reading).
 */
export function drilledBy(tree: GrowTree, rows: readonly Judged[], had: ReadonlySet<string> = new Set()): Set<string> {
  const byPath = new Map(treeReplies(tree).map((x) => [joined(x.path), x.edge]));
  const root = tree.nodes[tree.rootKey]!.path.length;
  const out = new Set(had);
  for (const r of rows) {
    if (!r.drill || !byPath.has(joined(r.path))) continue;
    for (let k = root + 2; k <= r.path.length; k += 2) {
      const up = byPath.get(joined(r.path.slice(0, k)));
      if (up) out.add(up);
    }
  }
  return out;
}

/** The judge's rows by the tree's replies (`edgeId`), for the comments: how a reply not drilled is shown, and what a wrong answer after it costs. */
export function rowsByEdge<T extends Judged>(tree: GrowTree, rows: readonly T[]): Map<string, T> {
  const byPath = new Map(treeReplies(tree).map((x) => [joined(x.path), x.edge]));
  const out = new Map<string, T>();
  for (const r of rows) {
    const e = byPath.get(joined(r.path));
    if (e && !out.has(e)) out.set(e, r);
  }
  return out;
}

/** What a reply the judge does not drill is in the comment on our move before it (rules.md section 4): a line where likely (5%+) or one of our next moves is hard (critical by the measure), a sentence where rare and easy. */
export function shownAs(r: GrowReply, row: Judged | undefined): 'line' | 'sentence' | 'none' {
  const hard = (row?.next ?? []).some((m) => m.cls === 'hard') || row?.hardest?.cls === 'hard';
  if (r.share >= UNLIKELY || hard) return 'line';
  return r.share >= WALK_SHARE ? 'sentence' : 'none';
}

/** The measure's expected loss of our first move after a reply, from the judge's row (its next moves), for the lines' order. */
export function costAfter(row: Judged | undefined): number | undefined {
  const firstLen = row ? row.path.length + 1 : 0;
  const first = row?.next?.find((m) => m.path.length === firstLen);
  return first?.expLoss ?? (row?.hardest?.path?.length === firstLen ? row.hardest.expLoss : undefined);
}

/* ------------------------------------------------------------------ calls */

export interface Call {
  system: string;
  /** The line to the position where we move, from move 1. */
  line: string;
  move: string;
  /** In the drilled tree, in a comment's line or sentence, or grown and not written. */
  where: 'tree' | 'comment' | 'not written';
  rule: string;
  numbers: string;
  decision: string;
  flags: string[];
  reach: string;
  /** The move Practical alone would have picked, where another rule decided. */
  practical?: string;
  /** Our move's risk at the choice and that of the candidates beside it (risk.ts; Practical after each reply), in words; our move's worst common reply and the spread over them. */
  risk?: string;
  worst?: number;
  spread?: number;
  /** After preparation (the tree below counted in): our move's score at depth, its worst common reply there, and the worst-case line with its numbers. */
  deep?: string;
  deepScore?: number;
  deepWorst?: number;
  worstLine?: string;
  /** The engines' best reply to our move in words (his rule of 2026-12-16), whatever its share. */
  refutation?: string;
  /** How the reply into the position was weighed: by the games, or by Maia's likelihood where they were thin (deep mode). */
  share: 'games' | 'Maia';
  source: string;
}

const r1 = (x: number) => Math.round(10 * x) / 10;
/**
 * A node's scores at depth as a call keeps them. The backed-up score is Practical's values backed up through our own
 * choices below the move: it reads above deeprep's deep score and above Practical at the decision (the batch
 * h4-plan-2026-12-16: F 63.8 backed up, 57.7 deeprep's deep score, 54.1 Practical d7 at the decisions), so it is named
 * apart and never set beside either as the same measure.
 */
function deepCall(n: GrowNode): Pick<Call, 'deep' | 'deepScore' | 'deepWorst' | 'worstLine'> {
  const d = n.deep!;
  const w = d.worst;
  return {
    deep: `backed-up score ${d.value.toFixed(1)} over ${d.positions} position(s) of ours below${w ? `; worst common reply after preparation ${replyName(n.path.length + 1, w.san)} ${w.v.toFixed(1)} (${Math.round(100 * w.share)}%${w.below ? '' : w.elsewhere ? ', into lines the study has' : ', nothing prepared below it'}), spread ${(d.spread ?? 0).toFixed(1)}, ${d.under ?? 0} under 50` : '; no common reply listed'}`,
    deepScore: r1(d.value),
    ...(w ? { deepWorst: r1(w.v) } : {}),
    ...(d.line ? { worstLine: d.line } : {}),
  };
}

/** Where each node's move is written (`assignPaths`' result): in the tree, in the comment of a node in the tree, or nowhere. */
export function writtenAt(tree: GrowTree, inTree: ReadonlySet<string>): Map<string, Call['where']> {
  const out = new Map<string, Call['where']>();
  for (const k of inTree) out.set(k, 'tree');
  for (const node of Object.values(tree.nodes)) {
    if (!inTree.has(node.key) || !node.chosen) continue;
    for (const r of node.replies ?? []) if (r.to && !out.has(r.key)) out.set(r.key, 'comment');
  }
  return out;
}

/** Every choice of the tree, the most reached first: what calls.json keeps (the shape of the bf5 batch's, the rule and the numbers on every row). */
export function callsOf(tree: GrowTree, where: ReadonlyMap<string, Call['where']>): Call[] {
  return Object.values(tree.nodes)
    .filter((n) => n.chosen)
    .sort((a, b) => b.reach - a.reach)
    .map((n) => ({ system: tree.system, line: n.line, move: n.chosen!.move, where: where.get(n.key) ?? 'not written', rule: n.chosen!.rule, numbers: n.chosen!.numbers, decision: n.chosen!.why, flags: n.chosen!.flags, reach: oneIn(n.reach), ...(n.chosen!.practical ? { practical: n.chosen!.practical } : {}), ...(n.chosen!.risk ? { risk: n.chosen!.risk.text, ...(n.chosen!.risk.worst !== undefined ? { worst: Math.round(10 * n.chosen!.risk.worst) / 10, spread: Math.round(10 * (n.chosen!.risk.spread ?? 0)) / 10 } : {}) } : {}), ...(n.deep ? deepCall(n) : {}), ...(n.chosen!.refutation ? { refutation: refutationText(n.path.length + 1, n.chosen!.refutation, n.path.length % 2 === 0) } : {}), share: n.by === 'maia' ? 'Maia' : 'games', source: 'audit.ts grow' }));
}

/* ------------------------------------------------------------------ the subtree a system cuts, and the notes into it */

/** A subtree moved whole: a note elsewhere led into the subtree the system cuts, so that note's line takes what stood below its position. */
export interface Moved {
  /** The note's line, from move 1, and its chapter's name: where the subtree stands now. */
  to: string;
  chapter: string;
  /** Where it stood, in the subtree cut. */
  from: string;
  /** Moves moved with it. */
  moves: number;
  /** A comment on the move before the note that names a transposition: his words may no longer hold, for the batch to read. */
  check?: string;
  /** How the order met the subtree: by a "transposes to" note, or by position alone (its line ended where the subtree went on). */
  by: 'note' | 'position';
}

export interface Based {
  /** The ops that make the base, by chapter id: the cuts, and each note's line cut and written again with its subtree. */
  ops: Ops[];
  /** The study with them applied and its notes written again: what the tree is grown against. */
  chapters: Chapter[];
  moved: Moved[];
  /** Notes that would still be dropped (their position continues nowhere, and no subtree could be moved to them). */
  lost: string[];
  errors: string[];
  /** The notes (and orders by position) into the position the system is grown from: they keep leading there, to the system. */
  intoRoot: string[];
}

const sizeOf = (n: { children: readonly MoveNode[] }): number => n.children.reduce((a, c) => a + 1 + sizeOf(c), 0);

/** A subtree as PGN movetext under another line to its position: the moves and comments below `from`, re-rooted under `to`. */
export function rerooted(chapter: Chapter, from: readonly string[], to: readonly string[]): string | undefined {
  const hit = nodeAtSans(chapter, from);
  if (!hit) return undefined;
  const mk = (san: string): MoveNode => ({ san, children: [], comments: [], shapes: [], nags: [], startingComments: [] });
  const root: RootNode = { children: [], comments: [], shapes: [], nags: [], startingComments: [] };
  let cur: RootNode | MoveNode = root;
  for (const san of to) {
    const n = mk(san);
    cur.children = [n];
    cur = n;
  }
  cur.children = structuredClone(hit.node.children);
  return writeChapter({ id: chapter.id, headers: [], root }).trim().replace(/\s*\*\s*$/, '');
}

/**
 * The study as the system leaves it before anything is grown: `cuts` (moves of ours in `chapter`, with all below them)
 * taken out, and every "transposes to" note of the study that led into what was cut given the subtree that stood below
 * its position, whole, with its comments (bf5-systems-2026-12-15 did this by hand for the ...c6 lines; `apply` refuses a
 * cut that drops a note). Of several notes into one position the first takes the subtree (the same chapter first, then the
 * shortest line); `apply` writes the others to it. Repeated while a moved subtree's own notes led into what was cut.
 */
export function cutAndReroot(chapters: readonly Chapter[], chapter: Chapter, cuts: readonly (readonly string[])[], below: readonly (readonly string[])[] = []): Based {
  const errors: string[] = [];
  const opsBy = new Map<string, Ops>();
  const opsOf = (c: Chapter) => {
    if (!opsBy.has(c.id)) opsBy.set(c.id, { chapter: c.id, cut: [], lines: [] });
    return opsBy.get(c.id)!;
  };
  // `below`: moves of ours whose subtree goes and that stay themselves, with their comments (a choice's branch grown again
  // below it, the batch oo-replies-2026-12-17): the choice stands.
  for (const b of below) opsOf(chapter).cut!.push({ at: lineOf(chapter, b), mode: 'children' });
  for (const cut of cuts) opsOf(chapter).cut!.push({ at: lineOf(chapter, cut), mode: 'node' });
  const deadBefore = new Set(transposeNotes(chapters).dead.map((n) => `${n.chapter}|${n.line}`));
  const places = placesOf(chapters);
  const moved: Moved[] = [];
  /**
   * The positions the system is grown from (the batches polish-bb4-2026-12-20 and polish-c5-2026-12-20: at 4... Bb4 the cut of
   * 5. Bd3 handed its subtree to the note of 2... e6 3. Bf4 Bb4 4. e3 Nf6, which leads into the root itself, and the root went
   * on there): the position before each cut and after each `below` branch. A note or an order into one keeps leading there,
   * to what is grown; it takes no subtree. One inside what is cut still does.
   */
  const open = new Set<PositionKey>();
  for (const p of [...cuts.map((c) => c.slice(0, -1)), ...below]) {
    const at = nodeAtSans(chapter, p);
    if (at) open.add(positionKeyOf(at.pos));
  }
  const homes = { open };
  const build = (): Chapter[] => chapters.map((c) => {
    const ops = opsBy.get(c.id);
    if (!ops) return c;
    const done = applyOps(c, ops);
    errors.push(...done.errors.map((e) => `${chapterName(c)}: ${e}`));
    return done.chapter;
  });
  let now = build();
  /**
   * The orders that met what was cut by position alone (the batch h4-plan-2026-12-16: 6... c6 7. g4 O-O met 7. g4 c6 that
   * way and was left ending on the opponent's move): a line end with no note whose position went on in the study before the
   * cuts, at another place, and goes on nowhere now.
   */
  const orphans = (chs: readonly Chapter[]) => orphansOf(places, chs, open);
  const orphansBefore = new Set(orphans(chapters).map((n) => `${n.chapter}|${n.line}`));
  for (let pass = 0; pass < 6; pass++) {
    const dead = [
      ...transposeNotes(now, false, [], homes).dead.filter((n) => !deadBefore.has(`${n.chapter}|${n.line}`)).map((n) => ({ ...n, by: 'note' as const })),
      ...orphans(now).filter((n) => !orphansBefore.has(`${n.chapter}|${n.line}`)),
    ];
    if (!dead.length) break;
    // Each dead note: where its position stood in the study as it was.
    const byKey = new Map<string, { c: Chapter; path: string[]; line: string; by: 'note' | 'position' }[]>();
    for (const n of dead) {
      const c = now.find((x) => chapterName(x) === n.chapter);
      const at = c ? nodeAtSans(c, sansOf(n.line)) : undefined;
      if (!c || !at) continue;
      const key = positionKeyOf(at.pos);
      byKey.set(key, [...(byKey.get(key) ?? []), { c, path: at.path, line: n.line, by: n.by }]);
    }
    let any = false;
    for (const [key, notes] of byKey) {
      const was = places.get(key as PositionKey);
      if (!was) continue;
      const home = [...notes].sort((a, b) => Number(b.c.id === chapter.id) - Number(a.c.id === chapter.id) || a.path.length - b.path.length)[0]!;
      const original = chapters.find((x) => x.id === home.c.id)!;
      const text = rerooted(was.chapter, was.path, home.path);
      if (!text) continue;
      const ops = opsOf(original);
      ops.cut!.push({ at: lineOf(original, home.path), mode: 'node' });
      ops.lines!.push(text);
      // His moves in what moves stay his (PLAN.md §5.309): apply records where the subtree stood.
      ops.copied = [...(ops.copied ?? []), { from: was.chapter.id, at: lineOf(was.chapter, was.path), to: lineOf(original, home.path), below: true }];
      const parent = nodeAtSans(original, home.path.slice(0, -1));
      const says = parent && 'comments' in parent.node ? parent.node.comments.find((t) => isTransposeNote(t)) : undefined;
      moved.push({ to: home.line, chapter: chapterName(original), from: lineOf(was.chapter, was.path), moves: sizeOf(nodeAtSans(was.chapter, was.path)!.node), ...(says ? { check: `${lineOf(original, home.path.slice(0, -1))}: "${says.replace(/\s+/g, ' ').slice(0, 200)}"` } : {}), by: home.by });
      any = true;
    }
    if (!any) break;
    errors.length = 0;
    now = build();
  }
  const fixed = structuredClone(now);
  const after = transposeNotes(fixed, true, [], homes);
  // The notes and orders that keep leading into a root, for grow.md.
  const intoRoot: string[] = [];
  for (const c of fixed) for (const v of visits(c)) {
    if (v.node.children.length || !open.has(positionKeyOf(v.after))) continue;
    const note = 'comments' in v.node ? v.node.comments.find((t) => isTransposeNote(t)) : undefined;
    const itself = c.id === chapter.id && [...cuts.map((x) => x.slice(0, -1)), ...below].some((x) => x.join(' ') === v.path.join(' '));
    if (note || !itself) intoRoot.push(`${lineOf(c, v.path)}${c.id === chapter.id ? '' : ` (${chapterName(c)})`}${note ? `: "${note.replace(/\s+/g, ' ').slice(0, 200)}"` : ', by position'}`);
  }
  const lost = [
    ...after.dead.filter((n) => !deadBefore.has(`${n.chapter}|${n.line}`)).map((n) => `${n.line} (${n.chapter}): "${n.was}"`),
    ...orphans(fixed).filter((n) => !orphansBefore.has(`${n.chapter}|${n.line}`)).map((n) => `${n.line} (${n.chapter}): an order that met what is cut by position, with no note`),
  ];
  return { ops: [...opsBy.values()].map((o) => ({ chapter: o.chapter, ...(o.cut?.length ? { cut: o.cut } : {}), ...(o.lines?.length ? { lines: o.lines } : {}), ...(o.copied?.length ? { copied: o.copied } : {}) })), chapters: fixed, moved, lost, errors, intoRoot };
}

/**
 * The orders that met a position by position alone and lost it (the batch h4-plan-2026-12-16: 6... c6 7. g4 O-O met 7. g4
 * c6 that way): a line end with no note whose position went on in the study before (`places`, `placesOf` of it), at another
 * place, and goes on nowhere in `chs`.
 */
export function orphansOf(places: ReturnType<typeof placesOf>, chs: readonly Chapter[], open: ReadonlySet<PositionKey> = new Set()): { chapter: string; line: string; by: 'position' }[] {
  const nowPlaces = placesOf(chs);
  const out: { chapter: string; line: string; by: 'position' }[] = [];
  for (const c of chs) for (const v of visits(c)) {
    if (v.node.children.length || ('comments' in v.node && v.node.comments.some((t) => isTransposeNote(t)))) continue;
    const key = positionKeyOf(v.after);
    const was = places.get(key);
    if (!was || nowPlaces.has(key) || open.has(key) || (was.chapter.id === c.id && was.path.join(' ') === v.path.join(' '))) continue;
    out.push({ chapter: chapterName(c), line: lineOf(c, v.path), by: 'position' });
  }
  return out;
}

/** The orders a change leaves meeting nothing (`orphansOf`), those already so before it left out: what `apply` refuses. */
export function newOrphans(before: readonly Chapter[], after: readonly Chapter[]): { chapter: string; line: string }[] {
  const places = placesOf(before);
  const had = new Set(orphansOf(places, before).map((n) => `${n.chapter}|${n.line}`));
  return orphansOf(places, after).filter((n) => !had.has(`${n.chapter}|${n.line}`));
}

/**
 * A tree grown below a branch of a choice (two moves of ours at the root, PLAN.md §5.283 and §5.284; the batch
 * oo-replies-2026-12-17): the branch's move stays in the study with his comment, which a line giving it another would make
 * `apply` refuse, so the lines carry no comment on it and the tree's comment there is appended after his (an op `append`).
 * `branch`: the moves from move 1 to and with the branch's move.
 */
export function onBranch(ops: readonly Ops[], chapter: string, branch: readonly string[]): Ops[] {
  const said: string[] = [];
  const out = ops.map((o) => {
    if (o.chapter !== chapter || !o.lines?.length) return o;
    return {
      ...o,
      lines: o.lines.map((text) => {
        const game = parseGames(`\n${text} *\n`, () => 'line')[0];
        // A line that does not read: apply says so.
        if (!game?.ok) return text;
        const at = nodeAtSans(game.chapter, branch);
        if (!at || !at.path.length || !at.node.comments.length) return text;
        const t = at.node.comments.join(' ').trim();
        if (t && !said.includes(t)) said.push(t);
        at.node.comments = [];
        return writeChapter({ id: chapter, headers: [], root: game.chapter.root }).trim().replace(/\s*\*\s*$/, '');
      }),
    };
  });
  return said.length ? withMore(out, chapter, { comments: said.map((t) => ({ at: lineOfPath(branch), append: t })) }) : out;
}

/**
 * A tree grown below what stands, kept (`grow --keep-below`, PLAN.md §5.296; the batch h2-sidelines-2026-12-18): the lines
 * add to the study's moves below `top` (the branch's or the root's move, from move 1) and change none of them. On a move the
 * study has (`standing`, the chapter as the ops' cuts leave it), the tree's comment is appended after his where his text
 * does not hold it already, and a "transposes to" note is dropped where his line goes on below it; so `apply` takes the
 * lines without refusing "another comment".
 */
export function onStanding(ops: readonly Ops[], chapter: string, standing: Chapter, top: readonly string[]): Ops[] {
  const appends = new Map<string, string[]>();
  const out = ops.map((o) => {
    if (o.chapter !== chapter || !o.lines?.length) return o;
    return {
      ...o,
      lines: o.lines.map((text) => {
        const game = parseGames(`\n${text} *\n`, () => 'line')[0];
        if (!game?.ok) return text;
        let changed = false;
        const walk = (n: { children: MoveNode[] }, path: string[]) => {
          for (const c of n.children) {
            const here = [...path, c.san];
            const his = here.length >= top.length && top.every((x, i) => here[i] === x) ? nodeAtSans(standing, here) : undefined;
            if (his && c.comments.length) {
              const hisText = his.node.comments.join('\n');
              if (c.comments.join('\n') !== hisText) {
                for (const t of c.comments) {
                  const note = isTransposeNote(t);
                  if (note && his.node.children.length) continue;
                  if (hisText.includes(t.trim())) continue;
                  const at = lineOfPath(here);
                  const had = appends.get(at) ?? [];
                  if (!had.includes(t.trim())) appends.set(at, [...had, t.trim()]);
                }
                c.comments = [];
                changed = true;
              }
            }
            walk(c, here);
          }
        };
        walk(game.chapter.root, []);
        return changed ? writeChapter({ id: chapter, headers: [], root: game.chapter.root }).trim().replace(/\s*\*\s*$/, '') : text;
      }),
    };
  });
  return appends.size ? withMore(out, chapter, { comments: [...appends].map(([at, ts]) => ({ at, append: ts.join(' ') })) }) : out;
}

/** The base's ops with a tree's lines put into its chapter's: what `apply` takes for the whole system. */
export function withLines(base: readonly Ops[], chapter: string, lines: readonly string[]): Ops[] {
  const out = base.map((o) => ({ ...o, ...(o.lines ? { lines: [...o.lines] } : {}) }));
  let mine = out.find((o) => o.chapter === chapter);
  if (!mine) {
    mine = { chapter };
    out.unshift(mine);
  }
  mine.lines = [...(mine.lines ?? []), ...lines];
  return out;
}

/** Ops applied to a study in memory as `apply` does it on one base: each chapter's ops, then its notes written again. */
export function applied(chapters: readonly Chapter[], ops: readonly Ops[]): { chapters: Chapter[]; errors: string[]; dead: string[] } {
  const errors: string[] = [];
  const deadBefore = new Set(transposeNotes(chapters).dead.map((n) => `${n.chapter}|${n.line}`));
  const out = chapters.map((c) => {
    let now = c;
    for (const o of ops.filter((x) => x.chapter === c.id)) {
      const done = applyOps(now, o);
      errors.push(...done.errors.map((e) => `${chapterName(c)}: ${e}`));
      now = done.chapter;
    }
    return now === c ? c : now;
  });
  const fixed = structuredClone(out);
  // As apply: only the chapters the ops name have their notes written again (the batch h2-apply-2026-12-16).
  const named = new Set(chapters.filter((c) => ops.some((o) => o.chapter === c.id || o.chapter === chapterName(c))).map((c) => c.id));
  const dead = transposeNotes(out).dead;
  transposeNotes(fixed, true, [], { only: named });
  return { chapters: fixed, errors, dead: dead.filter((n) => !deadBefore.has(`${n.chapter}|${n.line}`)).map((n) => `${n.line} (${n.chapter})`) };
}

/* ------------------------------------------------------------------ two decisions linked: the earlier one judged again */

/**
 * A reply the judge drills that stands in a comment of our move before it: the line drilled up to and with our answer the
 * comment gives (a clickable line `(9... Re8 10. Nf3)`, its moves through our last; or a sentence "9... Re8 is met by 10.
 * Nf3."), and the comment's piece that goes (an op `replace` with ""). Undefined: the comment names no answer to it. The
 * batch h4-deep-2026-12-16: 9... Re8 (1 in 4,442) in a comment of decision 1's tree became drillable once decision 2's
 * 6. h4 Bxf4 7. Qxf4 led into it.
 */
export function drillFromComment(chapter: Chapter, path: readonly string[]): { line: string; at: string; replace: [string, string] } | undefined {
  const hit = nodeAtSans(chapter, path.slice(0, -1));
  const reply = path.at(-1);
  if (!hit || !reply || !('comments' in hit.node)) return undefined;
  const before = hit.path;
  const at = lineOf(chapter, before);
  const legal = (moves: readonly string[]) => (positionAt([...before, ...moves]) ? moves : undefined);
  for (const c of hit.node.comments) {
    for (const m of c.matchAll(/\s?\(([^()]*)\)/g)) {
      const sans = sansOf(m[1]!);
      if (!sans.length || !same(sans[0]!, reply)) continue;
      const moves = legal(sans.slice(0, sans.length - (sans.length % 2)));
      if (moves && moves.length >= 2 && c.split(m[0]).length === 2) return { line: lineOf(chapter, [...before, ...moves]), at, replace: [m[0], ''] };
    }
    const esc = bare(reply).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const said = c.match(new RegExp(`\\s?\\d+\\.(?:\\.\\.)?\\s*${esc}[+#]? is met by \\d+\\.(?:\\.\\.)?\\s*([^\\s]+?)\\.(?=\\s|$)`));
    if (said) {
      const moves = legal([reply, said[1]!]);
      if (moves && c.split(said[0]).length === 2) return { line: lineOf(chapter, [...before, ...moves]), at, replace: [said[0], ''] };
    }
  }
  return undefined;
}

/** Ops with more lines and comment ops for a chapter, added after what they hold (a copy). */
export function withMore(base: readonly Ops[], chapter: string, more: { lines?: readonly string[]; comments?: Ops['comments'] }): Ops[] {
  const out = base.map((o) => ({ ...o, ...(o.lines ? { lines: [...o.lines] } : {}), ...(o.comments ? { comments: [...o.comments] } : {}) }));
  let mine = out.find((o) => o.chapter === chapter);
  if (!mine) {
    mine = { chapter };
    out.push(mine);
  }
  if (more.lines?.length) mine.lines = [...(mine.lines ?? []), ...more.lines];
  if (more.comments?.length) mine.comments = [...(mine.comments ?? []), ...more.comments];
  return out;
}
