// Pass 1 of the audit, the moves (PLAN.md §5.231): one table of every move of ours in a chapter
// that a script flags, with every number beside it, so a session judges only those and spends no
// rounds gathering them. `audit.ts moves` fills it: the Stockfish screen (FLAG, and NEAR where the
// position is reached about 1 in 1,000 games or more), ChessDB's own best 0.30 or more ahead (the
// sweep cdbexplore's reports use), the `WEAK` and `MARK` moves of ours inside comment lines
// (`audit.ts clickables`), then Practical with Maia head to head with the alternative (depth 5,
// depth 7 when close), ChessDB's depth, the system test, and whether the move is the owner's own or
// one he decided. The reading in the last column is a suggestion in the rules' terms (rules.md
// section 2); the judgement is the session's. Pure: what was gathered comes in.
//
// Also flagged (PLAN.md §5.232), by the owner's other agreed triggers for a close call (rules.md
// section 2, "What makes a close call"; closecalls.ts): RATE, another move scoring 3 points or more
// higher over 100+ games each with ChessDB at most 3 win% lower; CRITICAL, our answer to a reply
// played in 10% of the games or more after which we score under 45% (100+ games) or ChessDB gives
// us 0.00 or less; TWO, the same position met with another move of ours elsewhere in the study.
// And beside Practical, each candidate's results (§5.232): the prepared score from our side (wins
// plus half the draws), the share of it resting on the Practical value (prior) and the games behind
// it. The readings stay on the Practical value (rules.md section 2). The mean of the Practical value
// and the prepared score, shown here from §5.232, was taken out by the owner's word (§5.237).
import { CONFLICT_DEFAULTS, conflictOf, enginesGap, refutedBy, type ConflictNumbers } from './risk.ts';
import { SYSTEM_GAIN, SYSTEM_REACH, type SystemTest } from './systemtest.ts';
import { practicalGap, type PracticalPosition } from './judge.ts';
import type { DepthRow } from './explore.ts';
import { depthText } from './explore.ts';
import { writerWords, type Whose } from './clickables.ts';
import { isSessionCommit, type CommitInfo } from './ops.ts';
import { oneIn } from './inventory.ts';
import { fenKey, practicalValued, UNVALUED_MAX } from '../../src/core/explorer/search.ts';
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { sansOf } from './study.ts';
import type { CompactExplorer } from '../../src/core/explorer/providers.ts';
import { NO_RATINGS } from '../explorer-source.ts';
import { eloText, type EloRead } from './equalelo.ts';

/**
 * Where a flag comes from: the screen (Stockfish, and Practical at d3 since §5.256, the siblings' move ahead there since §5.259),
 * ChessDB's sweep, or clickables on a comment line.
 */
export type MoveSource = 'FLAG' | 'NEAR' | 'PRACTICAL' | 'SIBLING' | 'CDB' | 'WEAK' | 'MARK' | 'RATE' | 'CRITICAL' | 'TWO';

/** A NEAR row is a flag of pass 1 only where a gain would count: reached about 1 in 1,000 games or more (the system test's bar). */
export const NEAR_REACH = SYSTEM_REACH;
/** Practical within this many points: depth 7 decides (rules.md section 2). */
export const CLOSE_POINTS = SYSTEM_GAIN;
/** Ours within this of the best other at Practical: it holds. */
export const HOLDS_POINTS = 1;
/** An edge that rests on no games (rules.md section 2: "watch for a Practical edge resting on no games"). */
export const FEW_GAMES = 10;
export const MANY_GAMES = 50;

export interface MoveFlag {
  /** The line to the position, from move 1 (empty before the first move). */
  before: string;
  /** Our move there. */
  ours: string;
  /** The line to and with our move, written in full ("… 10. c4"); absent: `before` and `ours` are joined. */
  line?: string;
  /** A move of the chapter's tree, or a move of ours inside a comment's clickable line. */
  where: 'tree' | 'comment';
  /** For a comment line: the commented move's line. */
  comment?: string;
  /** What flagged it, each with its numbers in words. */
  sources: { kind: MoveSource; text: string }[];
  /** The alternatives to ask Practical about, best first. */
  others: string[];
  /** The position's reach over every move order (the inventory's), when known. */
  reach?: number;
  system?: SystemTest;
  /** Whose it is when his (his own move, a decision of his), in words. Only a decision (`decidedBy`) keeps it from being changed (§5.241). */
  his?: string;
  /**
   * His own moves of ours below it in the chapter (§5.241): a change would remove a deeper continuation
   * of his, so it is a question to him with `audit.ts cost`'s numbers, not a change a session makes.
   */
  hisBelow?: number;
  /** His moves of ours below it that were not discussed (§5.258): they go with a change like a session's, the change marked for his review list. */
  hisNotDiscussed?: number;
  /** Whose the comment is (a comment line), or the move (a move of the tree, §5.236), in words ("his (…)", "a session's (…)", "unknown writer (…)"). */
  writer?: string;
}

/** The line to and with our move, in full. */
const full = (f: Pick<MoveFlag, 'before' | 'ours' | 'line'>) => f.line ?? `${f.before ? `${f.before} ` : ''}${f.ours}`;

const key = (f: Pick<MoveFlag, 'before' | 'ours'>) => `${f.before}|${f.ours.replace(/[+#!?]/g, '')}`;

/** One flag a move: the sources and alternatives of every flag on the same move put together, in the order first met. */
export function mergeFlags(list: readonly MoveFlag[]): MoveFlag[] {
  const out = new Map<string, MoveFlag>();
  for (const f of list) {
    const had = out.get(key(f));
    if (!had) {
      out.set(key(f), { ...f, sources: [...f.sources], others: [...new Set(f.others.filter((o) => o !== f.ours))] });
      continue;
    }
    had.sources.push(...f.sources.filter((s) => !had.sources.some((x) => x.kind === s.kind && x.text === s.text)));
    had.others = [...new Set([...had.others, ...f.others])].filter((o) => o.replace(/[+#!?]/g, '') !== had.ours.replace(/[+#!?]/g, ''));
    if (had.where === 'comment' && f.where === 'tree') Object.assign(had, { where: 'tree' as const, comment: undefined });
    had.reach ??= f.reach;
    had.system ??= f.system;
    had.his ??= f.his;
    had.writer ??= f.writer;
    had.hisBelow ??= f.hisBelow;
    had.hisNotDiscussed ??= f.hisNotDiscussed;
  }
  return [...out.values()];
}

/** A flag that Practical settles: a move to keep or change. A MARK alone is a mark to put on a move shown as what not to play. */
export const toSettle = (f: MoveFlag) => f.others.length > 0 && f.sources.some((s) => s.kind !== 'MARK');

/** The position after a line from move 1 (the standard start), as a FEN's first four fields; undefined when it does not play. */
export function lineFenKey(line: string): string | undefined {
  const pos = Chess.default();
  for (const san of sansOf(line)) {
    const m = parseSan(pos, san);
    if (!m) return undefined;
    pos.play(m);
  }
  return fenKey(makeFen(pos.toSetup()));
}

/**
 * The positions file for `audit.ts practical`: our move first, then the alternatives. One position once (§5.255): flags met
 * at one position by two move orders are one entry, their candidates together, as practical.ts keeps one entry a position in
 * its report (the second order read "already in the report", and its row NOT RUN).
 */
export function practicalPositions(list: readonly MoveFlag[]): { moves: string; candidates: string[]; label: string }[] {
  const out: { moves: string; candidates: string[]; label: string }[] = [];
  const at = new Map<string, number>();
  for (const f of list.filter(toSettle)) {
    const k = lineFenKey(f.before) ?? `line ${f.before}`;
    const i = at.get(k);
    const label = `${f.sources.map((s) => s.kind).join('+')} ${full(f)}`;
    if (i === undefined) {
      at.set(k, out.length);
      out.push({ moves: f.before, candidates: [f.ours, ...f.others], label: `pass 1: ${label}` });
      continue;
    }
    const p = out[i]!;
    for (const c of [f.ours, ...f.others]) if (!p.candidates.some((x) => bare(x) === bare(c))) p.candidates.push(c);
    p.label += `; also ${label} (the same position by another move order)`;
  }
  return out;
}

/* ------------------------------------------------------------------ the screen's second part: Practical at d3 (§5.256) */

/**
 * The owner, 2026-12-05: "Practical depth 1 should at least be part of the screening, or? Maybe depth 3 depending on the
 * speed. If nothing points toward a better move, we move on." Pass 1's screen runs Practical at d3 (the panel's d3, the
 * explorer settings the study's Practical runs carry) at every position with a move of ours, on the panel's own rows and our
 * move, and another candidate this many points or more above ours flags it (`PRACTICAL`), on to d5 and d7 as every flag goes.
 */
export const PRACTICAL_GAP = 3;
export const SCREEN_DEPTH = 3;

/** One position of the screen for practical.ts: the panel's own rows and our move(s) there (`rows`), one entry a position. */
export interface ScreenPosition {
  moves: string;
  candidates: string[];
  rows: true;
  label: string;
}

/**
 * The screen's positions: every position with a move of ours, once (two move orders into it are one, their moves together).
 * `extra` (§5.259): the siblings' move there, asked beside ours where the panel's rows lack it.
 */
export function screenPositions(list: readonly { before: string; ours: string; extra?: readonly string[] }[]): ScreenPosition[] {
  const out: ScreenPosition[] = [];
  const at = new Map<string, number>();
  for (const f of list) {
    const k = lineFenKey(f.before) ?? `line ${f.before}`;
    const i = at.get(k);
    if (i === undefined) at.set(k, out.length);
    const p = i === undefined ? out[out.push({ moves: f.before, candidates: [], rows: true, label: `screen: ${f.before || 'the start'}` }) - 1]! : out[i]!;
    for (const c of [f.ours, ...(f.extra ?? [])]) if (!p.candidates.some((x) => bare(x) === bare(c))) p.candidates.push(c);
  }
  return out;
}

/** The kept reports' rows are reused when at most this many days old (PLAN.md §5.266; audit.json's screen.reuseDays). */
export const REUSE_DAYS = 14;

/** What practical.ts says of a run in its --summary file (the parts `moves` reads). */
export interface PracticalSummary {
  resumed: number;
  asked: number;
  local: number;
  explorer: number;
  chessdb: number;
  chessdbLimited?: number;
  stoppedBy?: string;
  code?: number;
  /** §5.266: positions taken from kept reports, by file; those not, by why. */
  reused?: number;
  reusedFrom?: Record<string, number>;
  reuseMissed?: { none?: number; changed?: number; old?: number; short?: number };
  reuseDays?: number;
  reuseFiles?: number;
}

/**
 * How many of a screen's positions came from which kept report (§5.266), each named by its folder under the batch
 * folders (`recheck-a-2026-12-08/screen/nJDnyql7`), and why the others were not taken; ends with ", " when it says
 * anything (it sits between "already in the report" and "run"), empty when no kept report was read.
 */
export function reuseWords(sum: PracticalSummary, root: string): string {
  if (!sum.reuseFiles) return '';
  const norm = (p: string) => p.replace(/\\/g, '/');
  const r = norm(root).replace(/\/+$/, '');
  const folder = (file: string) => {
    const f = norm(file);
    const i = f.indexOf(`${r}/`);
    const rel = i >= 0 ? f.slice(i + r.length + 1) : f;
    return rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : rel;
  };
  const by = new Map<string, number>();
  for (const [file, n] of Object.entries(sum.reusedFrom ?? {})) by.set(folder(file), (by.get(folder(file)) ?? 0) + n);
  const from = [...by].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([f, n]) => `${f}: ${n}`).join('; ');
  const m = sum.reuseMissed ?? {};
  const not = [
    m.changed ? `${m.changed} changed since their report (a move asked differs)` : '',
    // Said apart, so that a count of one changed position never reads as the whole report (trial-ne2-2026-12-20).
    m.none ? `${m.none} in no kept report at these settings` : '',
    m.old ? `${m.old} older than ${sum.reuseDays} day(s)` : '',
    m.short ? `${m.short} with a row not done there` : '',
  ].filter(Boolean);
  return `${sum.reused ?? 0} from ${sum.reuseFiles} kept report(s)${from ? ` (${from})` : ''}${not.length ? `, not taken: ${not.join(', ')}` : ''}, `;
}

/**
 * The siblings' move at the screen (§5.259; the English audit's batches of 2026-12-06, findings b and c): at a position where
 * the study meets the other replies to Black's last move with another move than ours (siblings.ts), that move is a candidate
 * at d3 and at every flag there (so Practical and the system test weigh it), and it flags ours (`SIBLING`) where it is this
 * many points or more above ours at d3, under the PRACTICAL bar: his rule of 2026-12-01 keeps the siblings' move unless ours
 * is significantly better, and a lead under the PRACTICAL bar at d3 grew past it at d7. The readings stay on Practical.
 */
export const SIBLING_GAP = 1;

/** The siblings' move at a position where we move: the move, and the replies it answers there, in words. */
export interface SiblingMove {
  move: string;
  /** "1... d5, 1... e5 and 1... c5 at 1. Nc3". */
  text: string;
}

/** SIBLING: the siblings' move `gap` points or more above ours at the screen's depth, both read; undefined otherwise. */
export function siblingRead(report: readonly PracticalPosition[], before: string, ours: string, sib: SiblingMove, o: { gap?: number; depth?: number } = {}): { others: string[]; text: string } | undefined {
  const gap = o.gap ?? SIBLING_GAP;
  const depth = o.depth ?? SCREEN_DEPTH;
  if (bare(sib.move) === bare(ours)) return undefined;
  const k = lineFenKey(before);
  const p = report.find((x) => (x.fen !== undefined && k !== undefined ? fenKey(x.fen) === k : sameLine(x.line, before)));
  const mine = p?.candidates.find((c) => bare(c.san) === bare(ours));
  const theirs = p?.candidates.find((c) => bare(c.san) === bare(sib.move));
  if (!mine || !theirs || shortOf(mine, depth) || shortOf(theirs, depth)) return undefined;
  const lead = theirs.value! - mine.value!;
  if (lead < gap) return undefined;
  return { others: [theirs.san], text: `the siblings' move: ${sib.text} are met with ${theirs.san}; Practical d${depth}: ${theirs.san} ${theirs.value!.toFixed(1)} against ours ${mine.san} ${mine.value!.toFixed(1)} (${lead.toFixed(1)} ahead; the bar ${gap})` };
}

/** What the screen read at our move: a flag, a row it names but does not flag on its own, ours holding, or no answer. */
export type ScreenRead =
  | { kind: 'flag'; others: string[]; text: string }
  | { kind: 'named'; text: string }
  | { kind: 'holds' }
  | { kind: 'not run' };

type ReportCandidate = PracticalPosition['candidates'][number];

/** Why a row's value is not read at the screen's depth: short of it (an error, stopped by its budget), or UNVALUED (§5.245). */
function shortOf(c: ReportCandidate, depth: number): string | undefined {
  if (c.state !== undefined && c.state !== 'value') return `${c.state}${c.reason ? ` (${c.reason})` : ''}`;
  if (typeof c.value !== 'number') return 'no value';
  if (c.stopped && c.stopped !== 'maxPly') return `NOT COMPLETE (stopped: ${c.stopped}${typeof c.depth === 'number' ? ` at d${c.depth}` : ''})`;
  if (typeof c.depth === 'number' && c.depth < depth && !c.complete) return `NOT COMPLETE (d${c.depth} of d${depth})`;
  if ((c.unvalued ?? 0) >= UNVALUED_MAX) return `UNVALUED ${Math.round(100 * c.unvalued!)}%`;
  return undefined;
}

/**
 * The screen's reading of our move at its position in the d3 report: flagged where another candidate is `gap` points or more
 * above ours, both read; named (not flagged on its own) where ours, or an other that would lead by the gap, is not complete or
 * reads UNVALUED; else ours holds. Found by the position (one entry a position), by the line where a report has no FEN.
 */
export function screenRead(report: readonly PracticalPosition[], before: string, ours: string, o: { gap?: number; depth?: number } = {}): ScreenRead {
  const gap = o.gap ?? PRACTICAL_GAP;
  const depth = o.depth ?? SCREEN_DEPTH;
  const k = lineFenKey(before);
  const p = report.find((x) => (x.fen !== undefined && k !== undefined ? fenKey(x.fen) === k : sameLine(x.line, before)));
  if (!p) return { kind: 'not run' };
  const mine = p.candidates.find((c) => bare(c.san) === bare(ours));
  if (!mine) return { kind: 'named', text: `Practical d${depth} has no row for ours, ${ours}` };
  const v = (x: number) => x.toFixed(1);
  const mineShort = shortOf(mine, depth);
  if (mineShort) return { kind: 'named', text: `Practical d${depth}: ours, ${mine.san}${typeof mine.value === 'number' ? ` ${v(mine.value)}` : ''}, ${mineShort}: no gap read` };
  const others = p.candidates.filter((c) => c !== mine && typeof c.value === 'number');
  const leaders = others.filter((c) => !shortOf(c, depth) && c.value! - mine.value! >= gap).sort((a, b) => b.value! - a.value!);
  if (leaders.length) return { kind: 'flag', others: leaders.map((c) => c.san), text: `Practical d${depth}: ${leaders.map((c) => `${c.san} ${v(c.value!)}`).join(', ')} against ours ${mine.san} ${v(mine.value!)} (${v(leaders[0]!.value! - mine.value!)} ahead; the bar ${gap})` };
  const unread = others.filter((c) => shortOf(c, depth) && c.value! - mine.value! >= gap);
  if (unread.length) return { kind: 'named', text: `Practical d${depth}: ${unread.map((c) => `${c.san} ${v(c.value!)} ${shortOf(c, depth)}`).join(', ')} would lead ours ${mine.san} ${v(mine.value!)} by ${v(unread[0]!.value! - mine.value!)}, not read` };
  return { kind: 'holds' };
}

/** One candidate's numbers at one depth: the Practical value and the results beside it (all in points, our side). */
export interface CandidateRead {
  san: string;
  value?: number;
  /** The prepared score as an expected score, wins plus half the draws, in percent. */
  prep?: number;
  /** The share of the prepared score that rests on the Practical value rather than on games (0 to 1). */
  prior?: number;
  /** The games behind it: the move's games at the position. */
  games?: number;
  /** The value Practical gave where it is not read (`UNVALUED`, §5.245): shown, never a reading's number. */
  said?: number;
  /** The reach of its likely replies with no ChessDB value (§5.245), 0 to 1. */
  unvalued?: number;
}

/** Practical's numbers for a flag, at one depth: ours and the best other asked, with their games. */
export interface PracticalRead {
  ours: number;
  oursGames?: number;
  other: string;
  otherValue: number;
  otherGames?: number;
  /** Ours minus the best other, in points. */
  gap: number;
  /** Every candidate of the row at this depth, ours first: the value and the results beside it. */
  candidates?: CandidateRead[];
  /** The local index the games came from; absent: Lichess's. */
  source?: string;
  /**
   * Practical answered but its gap is not read (§5.255): a value rests on replies ChessDB alone listed (`UNVALUED`, §5.245).
   * What it said stays in `ours`, `otherValue` and `candidates` (NaN where it gave none); `gap` is NaN.
   */
  unread?: string;
}

const bare = (s: string) => s.replace(/[+#!?]/g, '');
const sameLine = (a: string, b: string) => a.replace(/\s+/g, ' ').replace(/(\d+)\.\s*/g, '$1. ').trim() === b.replace(/\s+/g, ' ').replace(/(\d+)\.\s*/g, '$1. ').trim();

/**
 * The flag's position in a Practical report, read as ours against the best other candidate. Found by the position (§5.255):
 * the report keeps one entry a position under the line that asked first, so a flag met by another move order reads it too;
 * by the line where the report has no FEN. A candidate whose value rests on replies ChessDB alone listed (`UNVALUED`, §5.245)
 * is not read: the gap is then not read either, and the read says what Practical said (`unread`).
 */
export function practicalRead(f: MoveFlag, report: readonly PracticalPosition[]): PracticalRead | undefined {
  const k = lineFenKey(f.before);
  const here = (x: PracticalPosition) => (x.fen !== undefined && k !== undefined ? fenKey(x.fen) === k : sameLine(x.line, f.before));
  const p = report.find((x) => here(x) && x.candidates.some((c) => bare(c.san) === bare(f.ours)));
  if (!p) return undefined;
  const mine = p.candidates.filter((c) => bare(c.san) === bare(f.ours));
  const candidates = [...mine, ...p.candidates.filter((c) => !mine.includes(c))].map(candidateRead);
  const g = practicalGap(p, f.ours, f.before);
  if (!g) {
    // Practical answered, but a value it gave rests on what ChessDB happened to list: shown as said, not read.
    const unvalued = p.candidates.filter((c) => typeof c.value === 'number' && (c.unvalued ?? 0) >= UNVALUED_MAX);
    if (!unvalued.length) return undefined;
    const said = p.candidates.filter((c) => typeof c.value === 'number' && (c.state === undefined || c.state === 'value'));
    const ours = said.find((c) => bare(c.san) === bare(f.ours));
    const others = said.filter((c) => c !== ours);
    const best = others.length ? others.reduce((a, b) => (b.value! > a.value! ? b : a)) : undefined;
    return {
      ours: ours?.value ?? Number.NaN,
      ...(ours?.games !== undefined ? { oursGames: ours.games } : {}),
      other: best?.san ?? '',
      otherValue: best?.value ?? Number.NaN,
      ...(best?.games !== undefined ? { otherGames: best.games } : {}),
      gap: Number.NaN,
      candidates,
      ...(p.source ? { source: p.source } : {}),
      unread: `UNVALUED: ${unvalued.map((c) => `${c.san} rests ${Math.round(100 * c.unvalued!)}% on likely replies ChessDB gives no value`).join(', ')} (not read from ${100 * UNVALUED_MAX}%, PLAN.md §5.245)`,
    };
  }
  const games = (san: string) => p.candidates.find((c) => bare(c.san) === bare(san))?.games;
  const oursGames = games(g.ours);
  const otherGames = games(g.other);
  return { ours: g.value, ...(oursGames !== undefined ? { oursGames } : {}), other: g.other, otherValue: g.otherValue, ...(otherGames !== undefined ? { otherGames } : {}), gap: g.gap, candidates, ...(p.source ? { source: p.source } : {}) };
}

/** A report's candidate as the table reads it. */
export function candidateRead(c: PracticalPosition['candidates'][number]): CandidateRead {
  const valued = practicalValued(c);
  const prep = typeof c.prepScore === 'number' ? c.prepScore * 100 : undefined;
  return {
    san: c.san,
    ...(valued ? { value: c.value! } : {}),
    ...(!valued && typeof c.value === 'number' ? { said: c.value } : {}),
    ...((c.unvalued ?? 0) > 0 ? { unvalued: c.unvalued! } : {}),
    ...(prep !== undefined ? { prep } : {}),
    ...(typeof c.prior === 'number' ? { prior: c.prior } : {}),
    ...(typeof c.games === 'number' ? { games: c.games } : {}),
  };
}

/** The flags depth 7 is asked about: the other within 3 points of ours, or ahead (a change needs 3 or more at depth 7). */
export const toDepth7 = (list: readonly MoveFlag[], report5: readonly PracticalPosition[]): MoveFlag[] => list.filter((f) => {
  const r = practicalRead(f, report5);
  return r !== undefined && !r.unread && r.gap < CLOSE_POINTS;
});

/** UNVALUED: Practical answered, but a value it gave rests on replies ChessDB alone listed (§5.245), so no gap is read (§5.255). */
export type Reading = 'KEEP' | 'CLOSE' | 'CHANGE?' | 'ASK' | 'MARK' | 'UNVALUED' | 'NOT RUN';

export interface MoveRow extends MoveFlag {
  p5?: PracticalRead;
  p7?: PracticalRead;
  /** ChessDB at the position: its best (san '') and each candidate, with how deep its score is. */
  chessdb?: DepthRow[];
  /** The games' own result for each candidate (§5.259); absent where the row has nothing to settle or no answer was had. */
  games?: GamesRead;
  /** The games prefer the other move than Practical does (§5.259): changes no flag and no verdict. */
  disagree?: GamesDisagree;
  /** REFUTED (his rule of 2026-12-16): both engines have our move 0.50+ behind their best and at 0.00 or under; the words. */
  refuted?: string;
  /** CONFLICT (his rule of 2026-12-16, about 14:30 UTC): the engines' gap in win points against Practical's lead; the words. */
  conflict?: string;
  /** CDB TIE (his rule of 2026-12-21): a candidate within 3 at Practical that ChessDB has ahead of ours by the bar; the words. */
  cdbTie?: string;
  reading: Reading;
  why: string;
}

/**
 * Our move refuted at a position (his rule of 2026-12-16; grow.ts `refutation` for the same rule in grow): both engines, or
 * the one that has an eval, put it `gap` centipawns or more behind their best and at `at` or under, from our side. ChessDB
 * from its depth rows (the position's best, `san` ''; White's side), Stockfish 19 from the screen (our move searched by name
 * where its three lines do not have it). Undefined: not refuted, or neither engine has it.
 */
export function refutedAt(o: { ours: string; white: boolean; chessdb?: readonly DepthRow[]; sf?: { ours: number; best: number; bestSan: string } }, gap = 50, at = 0): string | undefined {
  const sign = o.white ? 1 : -1;
  const best = o.chessdb?.find((r) => r.san === '')?.cp;
  const mine = o.chessdb?.find((r) => r.san !== '' && bare(r.san) === bare(o.ours))?.cp;
  return refutedBy(o.ours, { ...(best !== undefined && mine !== undefined ? { cdb: { ours: sign * mine, best: sign * best } } : {}), ...(o.sf ? { sf: o.sf } : {}) }, gap, at);
}

/**
 * CONFLICT (his rule of 2026-12-16, about 14:30 UTC; risk.ts `enginesGap`, `conflictOf`; grow.ts `weighEngines` for the
 * same in grow): each other candidate ChessDB has an eval of (and Stockfish, where it is the screen's best), its gap over
 * ours in win points against Practical's lead of ours over it. Undefined: no candidate's gap reaches `flag`. Else the words
 * and whether one is to be taken (its gap as large as the lead or larger).
 */
export function conflictAt(r: Pick<MoveRow, 'ours' | 'p5' | 'p7' | 'chessdb'>, white: boolean, sf: { ours: number; best: number; bestSan: string } | undefined, n: ConflictNumbers = CONFLICT_DEFAULTS): { words: string; take?: string } | undefined {
  const sign = white ? 1 : -1;
  const x = r.p7 ?? r.p5;
  const d = r.p7 ? 7 : 5;
  const mine = r.chessdb?.find((c) => c.san !== '' && bare(c.san) === bare(r.ours))?.cp;
  const valueOf = (san: string) => x?.candidates?.find((c) => bare(c.san) === bare(san))?.value;
  const ov = valueOf(r.ours) ?? x?.ours;
  const out = (r.chessdb ?? []).filter((c) => c.san !== '' && bare(c.san) !== bare(r.ours) && c.cp !== undefined).flatMap((c) => {
    const gap = enginesGap({
      ...(mine !== undefined ? { cdb: { ours: sign * mine, best: sign * c.cp!, bestSan: c.san } } : {}),
      ...(sf && bare(sf.bestSan) === bare(c.san) ? { sf: { ours: sf.ours, best: sf.best, bestSan: sf.bestSan } } : {}),
    });
    if (!gap) return [];
    const v = valueOf(c.san);
    const lead = ov !== undefined && Number.isFinite(ov) && v !== undefined && Number.isFinite(v) ? ov - v : undefined;
    const dec = conflictOf(gap.points, lead, n);
    return dec.flag ? [{ san: c.san, gap, lead, v, take: dec.take }] : [];
  }).sort((a, b) => b.gap.points - a.gap.points);
  if (!out.length) return undefined;
  const take = out.filter((w) => w.take).sort((a, b) => (b.v ?? -Infinity) - (a.v ?? -Infinity))[0];
  const words = `CONFLICT (his rule of 2026-12-16: one Practical point for ${n.rate === 1 ? 'one win point' : `${n.rate} win point(s)`}): ${out.map((w) => `the engines have ${w.san} ${w.gap.points.toFixed(1)} win points better (${w.gap.text}), Practical ${w.lead === undefined ? `has no value for ${w.san}` : `has ${r.ours} ${w.lead >= 0 ? `${w.lead.toFixed(1)} ahead` : `${(-w.lead).toFixed(1)} behind`} at depth ${d}`}`).join('; ')}`;
  return { words, ...(take ? { take: take.san } : {}) };
}

/**
 * His ChessDB tie-break (the owner, 2026-12-21: "When multiple moves have similar practical evaluation but one move has
 * better chessdb, the move with chessdb is probably the better alternative, especially when our position is bad (<0
 * eval)"; grow.ts `cdbTieOf` for the same in grow): of the candidates within `close` points of ours at Practical (depth 7
 * where asked, else 5; ours above them by less than `close`, or below), ChessDB's best, where it leads ours by `gap`
 * centipawns or more (`gapBad` where ChessDB has its best at 0.00 or under) and Stockfish (where the screen's best is that
 * move) does not have it `engineGap` or more below ours. Undefined: none.
 */
export function cdbTieAt(r: Pick<MoveRow, 'ours' | 'p5' | 'p7' | 'chessdb'>, white: boolean, sf: { ours: number; best: number; bestSan: string } | undefined, n: { gap: number; gapBad: number; engineGap: number; close: number } = { gap: 15, gapBad: 10, engineGap: 30, close: CLOSE_POINTS }): { words: string; take: string } | undefined {
  const sign = white ? 1 : -1;
  const x = r.p7 ?? r.p5;
  const d = r.p7 ? 7 : 5;
  const valueOf = (san: string) => x?.candidates?.find((c) => bare(c.san) === bare(san))?.value;
  const ov = valueOf(r.ours) ?? x?.ours;
  const mine = r.chessdb?.find((c) => c.san !== '' && bare(c.san) === bare(r.ours))?.cp;
  if (ov === undefined || !Number.isFinite(ov) || mine === undefined) return undefined;
  const near = (r.chessdb ?? []).filter((c) => c.san !== '' && bare(c.san) !== bare(r.ours) && c.cp !== undefined).flatMap((c) => {
    const v = valueOf(c.san);
    return v !== undefined && Number.isFinite(v) && ov - v < n.close ? [{ san: c.san, cp: sign * c.cp!, v }] : [];
  });
  const best = near.sort((a, b) => b.cp - a.cp)[0];
  if (!best || best.cp <= sign * mine) return undefined;
  const lead = best.cp - sign * mine;
  const bar = best.cp <= 0 ? n.gapBad : n.gap;
  if (lead < bar) return undefined;
  if (sf && bare(sf.bestSan) === bare(best.san) && sf.ours - sf.best >= n.engineGap) return undefined;
  const p = (cp: number) => `${cp > 0 ? '+' : ''}${(cp / 100).toFixed(2)}`;
  return { take: best.san, words: `CDB TIE (his rule of 2026-12-21: within ${n.close} at Practical, the better ChessDB is probably the better move): ChessDB ${best.san} ${p(best.cp)} against ${r.ours} ${p(sign * mine)}, ${lead} cp ahead (the bar ${bar}${best.cp <= 0 ? ", ChessDB's best at 0.00 or under" : ''}); Practical ${r.ours} ${ov.toFixed(1)} against ${best.san} ${best.v.toFixed(1)} at depth ${d}` };
}

/**
 * A REFUTED row read again: CHANGE? where another candidate within `within` points at Practical is not refuted by ChessDB
 * (its eval less than `gap` behind the best, or above `at`), else ASK; never KEEP, MODEL ONLY or not (his rule of 2026-12-16).
 */
export function refutedReading(r: Pick<MoveRow, 'p5' | 'p7' | 'chessdb' | 'his'>, words: string, white: boolean, within = 5, gap = 50, at = 0): { reading: Reading; why: string } {
  const x = r.p7 ?? r.p5;
  const d = r.p7 ? 7 : 5;
  const ours = x?.candidates?.[0];
  const sign = white ? 1 : -1;
  const best = r.chessdb?.find((c) => c.san === '')?.cp;
  const kept = (san: string) => {
    const cp = r.chessdb?.find((c) => c.san !== '' && bare(c.san) === bare(san))?.cp;
    return cp !== undefined && best !== undefined && !(sign * (best - cp) >= gap && sign * cp <= at);
  };
  const ov = ours?.value ?? x?.ours;
  const alt = (x?.candidates ?? []).slice(1).filter((c) => c.value !== undefined && ov !== undefined && Number.isFinite(ov) && ov - c.value < within && kept(c.san)).sort((a, b) => b.value! - a.value!)[0];
  const head = `REFUTED (his rule of 2026-12-16: never kept on Practical alone): ${words}.`;
  if (alt && !decidedBy(r.his)) return { reading: 'CHANGE?', why: `${head} ${alt.san} ${alt.value!.toFixed(1)} at depth ${d}, within ${within} of ours${ov !== undefined && Number.isFinite(ov) ? ` (${ov.toFixed(1)})` : ''}, and the engines keep it: change it.` };
  return { reading: 'ASK', why: `${head} ${alt ? `It is ${r.his}: a question to him; ${alt.san} ${alt.value!.toFixed(1)} at depth ${d} is within ${within} and kept by the engines.` : `No candidate the engines keep is within ${within} at Practical: his to weigh.`}` };
}

/* ------------------------------------------------------------------ the games' own result (§5.259) */

/** One candidate's games at the position, from the explorer's answer: the score from our side and the players' average rating. */
export interface GamesCandidate {
  san: string;
  games: number;
  /** Our side's score over them, wins plus half the draws, in percent; absent with no games. */
  score?: number;
  /** Our wins, the draws and our losses, for the standard error. */
  wins: number;
  draws: number;
  losses: number;
  /** The players' average rating in those games, as the explorer gives it (Lichess's; none from a local index). */
  rating?: number;
  /** The move at equal Elo, from Lichess's games and ratings whatever explorer the games above come from (equalelo.ts). */
  eq?: EloRead;
}

export interface GamesRead {
  /** Our move first, then every other candidate the row names. */
  candidates: GamesCandidate[];
  /** False: a local index, which records no ratings (§5.232). */
  ratings: boolean;
  /** No explorer answer for the position (not in the cache, or not asked). */
  missing?: true;
}

/** The side to move after a line from move 1 (the standard start). */
const turnAfter = (line: string): 'white' | 'black' => (sansOf(line).length % 2 === 0 ? 'white' : 'black');

/** The games' own result for each of `sans` at the position after `before`, from the explorer's answer there (undefined: none). */
export function gamesRead(ex: CompactExplorer | undefined, before: string, sans: readonly string[], ratings: boolean): GamesRead {
  const turn = turnAfter(before);
  const seen = new Set<string>();
  const candidates: GamesCandidate[] = [];
  for (const san of sans) {
    if (seen.has(bare(san))) continue;
    seen.add(bare(san));
    const m = ex?.moves.find((x) => bare(x.san) === bare(san));
    const wins = m ? (turn === 'white' ? (m.white ?? 0) : (m.black ?? 0)) : 0;
    const losses = m ? (turn === 'white' ? (m.black ?? 0) : (m.white ?? 0)) : 0;
    const draws = m?.draws ?? 0;
    const games = wins + draws + losses;
    candidates.push({ san, games, ...(games ? { score: (100 * (wins + draws / 2)) / games } : {}), wins, draws, losses, ...(ratings && typeof m?.rating === 'number' ? { rating: m.rating } : {}) });
  }
  return { candidates, ratings, ...(ex ? {} : { missing: true as const }) };
}

/**
 * When the games disagree with Practical (§5.259; the English audit's batches of 2026-12-06: at most of their CHANGE?/ASK
 * rows the games' own result pointed the other way, the Practical move's players rated well below): on a CHANGE?, ASK
 * or CLOSE row, Practical prefers one of ours and its best other and the games the other one, by `points` or more (the
 * readings' own margin: ours within 1 holds), on `games` or more each, the difference `z` standard errors or more (each
 * move's own spread of wins, draws and losses). `audit.json`'s `"screen": { "gamesDisagree": { "points", "games", "z" } }`,
 * `--games-disagree P,G,Z` for one run.
 */
export const GAMES_DISAGREE = { points: 1, games: 100, z: 2 };
export type DisagreeBars = typeof GAMES_DISAGREE;

export interface GamesDisagree {
  /** The move the games favour: ours or Practical's other. */
  favours: 'ours' | 'other';
  ours: GamesCandidate;
  other: GamesCandidate;
  /** Ours minus the other, in points of score. */
  points: number;
  /** The difference in standard errors. */
  z: number;
  /** Ours minus the other, the players' average ratings; absent where either is not known. */
  ratingGap?: number;
  /** What the scores are: at equal Elo (both moves have one on the bar's games, Lichess's), else the games' own. */
  basis: 'equal Elo' | 'the games';
}

const READ_AGAIN: readonly Reading[] = ['CHANGE?', 'ASK', 'CLOSE'];

/** The standard error of a move's score, in points: its own wins, draws and losses. */
function scoreSe(c: GamesCandidate): number {
  const n = c.games;
  const mean = (c.wins + c.draws / 2) / n;
  const variance = (c.wins + c.draws / 4) / n - mean * mean;
  return 100 * Math.sqrt(Math.max(variance, 0) / n);
}

/** Whether the games disagree with Practical on the row (see GAMES_DISAGREE); undefined where they do not, or cannot say. */
export function gamesDisagree(r: Pick<MoveRow, 'reading' | 'p5' | 'p7' | 'games'>, bars: DisagreeBars = GAMES_DISAGREE): GamesDisagree | undefined {
  if (!READ_AGAIN.includes(r.reading) || !r.games || r.games.missing) return undefined;
  const x = r.p7 ?? r.p5;
  if (!x || x.unread || !Number.isFinite(x.gap) || Math.abs(x.gap) <= HOLDS_POINTS) return undefined;
  const ours = r.games.candidates[0];
  const other = r.games.candidates.slice(1).find((c) => bare(c.san) === bare(x.other));
  if (!ours || !other) return undefined;
  // At equal Elo where both moves have it on the bar's games (the owner, 2026-12-16: a win rate that leans on the rating
  // gap is no measure); else the games' own scores, as before, and said so.
  const eqOk = (c: GamesCandidate) => c.eq?.equal !== undefined && c.eq.games >= bars.games;
  const equal = eqOk(ours) && eqOk(other);
  if (!equal && (ours.score === undefined || other.score === undefined || ours.games < bars.games || other.games < bars.games)) return undefined;
  const points = equal ? ours.eq!.equal! - other.eq!.equal! : ours.score! - other.score!;
  const se = equal ? Math.hypot(ours.eq!.se ?? 0, other.eq!.se ?? 0) : Math.hypot(scoreSe(ours), scoreSe(other));
  const z = se > 0 ? Math.abs(points) / se : Number.POSITIVE_INFINITY;
  const favours = points > 0 ? 'ours' : 'other';
  if (Math.abs(points) < bars.points || z < bars.z || favours === (x.gap > 0 ? 'ours' : 'other')) return undefined;
  return { favours, ours, other, points, z, basis: equal ? 'equal Elo' : 'the games', ...(ours.rating !== undefined && other.rating !== undefined ? { ratingGap: ours.rating - other.rating } : {}) };
}

const pct1 = (x: number) => `${x.toFixed(1)}%`;

/** The reading's clause for it: who the games favour, by how much, on how many games, and the players' rating gap. */
export function disagreeText(d: GamesDisagree, ratings = true): string {
  const [won, lost] = d.favours === 'ours' ? [d.ours, d.other] : [d.other, d.ours];
  const who = (c: GamesCandidate) => (c === d.ours ? `ours, ${c.san}` : `Practical's ${c.san}`);
  const gap = d.ratingGap === undefined
    ? ratings ? ' (a rating not known)' : ` (ratings ${NO_RATINGS})`
    : Math.round(d.ratingGap) === 0 ? '; their players rate alike on average' : `; ${lost.san}'s players rate ${Math.abs(Math.round(d.favours === 'ours' ? d.ratingGap : -d.ratingGap))} points ${(d.favours === 'ours' ? d.ratingGap : -d.ratingGap) > 0 ? 'lower' : 'higher'} on average (${Math.round(lost.rating!)} against ${Math.round(won.rating!)})`;
  if (d.basis === 'equal Elo') return `GAMES DISAGREE (at equal Elo, Lichess's games and ratings): the games favour ${who(won)}, ${pct1(won.eq!.equal!)} on ${won.eq!.games.toLocaleString('en')} games, against ${who(lost)}, ${pct1(lost.eq!.equal!)} on ${lost.eq!.games.toLocaleString('en')} (${Math.abs(d.points).toFixed(1)} points, ${d.z >= 10 ? '10+' : d.z.toFixed(1)} standard errors). The reading stays on Practical; ask rather than decide (PLAN.md §5.259).`;
  return `GAMES DISAGREE (the games' own scores, not rating-adjusted: no equal Elo for both): the games favour ${who(won)}, ${pct1(won.score!)} on ${won.games.toLocaleString('en')} games, against ${who(lost)}, ${pct1(lost.score!)} on ${lost.games.toLocaleString('en')} (${Math.abs(d.points).toFixed(1)} points, ${d.z >= 10 ? '10+' : d.z.toFixed(1)} standard errors)${gap}. The reading stays on Practical; ask rather than decide (PLAN.md §5.259).`;
}

/** One candidate's games: "e4 55.0% (1,234 games, rating 2010)". */
export function gamesCandidateText(c: GamesCandidate): string {
  const eq = c.eq ? ` [${eloText(c.eq)}]` : '';
  if (!c.games) return `${c.san} - (0 games)${eq}`;
  return `${c.san} ${pct1(c.score!)} (${c.games.toLocaleString('en')} games${c.rating !== undefined ? `, rating ${Math.round(c.rating)}` : ''})${eq}`;
}

/** The games' line under the results: every candidate, ours first. */
export function gamesText(g: GamesRead | undefined): string | undefined {
  if (!g) return undefined;
  if (g.missing) return 'games: no explorer answer for the position (not in the cache; --games-ask asks Lichess)';
  return `games${g.ratings ? '' : ` (ratings ${NO_RATINGS})`}: ${g.candidates.map(gamesCandidateText).join('; ')}`;
}

/** The head's line: what the games' line is, the marker's rule and how many rows it marks. */
export function gamesHeadText(rows: readonly MoveRow[], bars: DisagreeBars, ratings: boolean): string {
  const shown = rows.filter((r) => r.games && !r.games.missing).length;
  const missing = rows.filter((r) => r.games?.missing).length;
  return `Games beside the results (§5.259): each candidate's own score in the explorer's games at the position, from our side (wins plus half the draws), its games and its players' average rating (${ratings ? 'Lichess\'s' : `ratings ${NO_RATINGS}`}), at ${shown} row(s)${missing ? `; ${missing} with no explorer answer for the position` : ''}. GAMES DISAGREE on a CHANGE?, ASK or CLOSE row where Practical prefers one of ours and its best other and the games the other one, by ${bars.points}+ points on ${bars.games}+ games each, the difference ${bars.z}+ standard errors (audit.json's "screen": { "gamesDisagree": … }; --games-disagree P,G,Z): ${rows.filter((r) => r.disagree).length} row(s); no flag or reading changes. Each candidate's score at equal Elo in brackets, from Lichess's games and ratings (whatever explorer the games come from; ELO where a score leans on the rating gap, 2+ points and 2+ standard errors): ${rows.reduce((n, r) => n + (r.games?.candidates.filter((c) => c.eq?.equal !== undefined).length ?? 0), 0)} candidate(s) have one, ${rows.reduce((n, r) => n + (r.games?.candidates.filter((c) => c.eq?.elo).length ?? 0), 0)} ELO; GAMES DISAGREE reads it where both moves have it, else the games' own scores and says so.`;
}

/** Whether `his` (MoveFlag) says he decided the move by word: corrections.md or audit.json's exceptions (§5.241). */
export const decidedBy = (his: string | undefined): boolean => his !== undefined && (his.startsWith('named in') || his.startsWith('his decision'));

/**
 * What the numbers say, in rules.md's terms (section 2): Practical decides (depth 7 when close);
 * an edge that rests on no games is said to be one; another move than the system move needs an
 * idea card or 3 or more at depth 7 at a position reached about 1 in 1,000 games or more. A move he
 * decided by word is a question at most; one of his own is read as any built move (the owner,
 * 2026-12-01, §5.241), but a change that would remove his line below it is a question to him (`hisBelow`).
 * A suggestion: the session judges.
 */
export function reading(f: MoveFlag, p5?: PracticalRead, p7?: PracticalRead): { reading: Reading; why: string } {
  const base = readingOf(f, p5, p7);
  // His moves below it not discussed (§5.258): read as any built move, the change put in his review list, marked.
  const read = f.hisNotDiscussed && (base.reading === 'CHANGE?' || base.reading === 'CLOSE') ? { ...base, why: `${base.why} HIS, NOT DISCUSSED: ${f.hisNotDiscussed} move(s) of his below it, never discussed, would go with a change; read as any built move (the owner, 2026-12-06, PLAN.md §5.258), the change of high priority in his review list.` } : base;
  if (!f.hisBelow || decidedBy(f.his) || (read.reading !== 'CHANGE?' && read.reading !== 'CLOSE')) return read;
  const words = ` HIS LINE BELOW: ${f.hisBelow} move(s) of his own below it would go with a change, so a change is a question to him with audit.ts cost --line "${full(f)}"'s numbers, not a change a session makes (§5.241).`;
  return { reading: read.reading === 'CHANGE?' ? 'ASK' : read.reading, why: read.why + words };
}

function readingOf(f: MoveFlag, p5?: PracticalRead, p7?: PracticalRead): { reading: Reading; why: string } {
  // A depth whose gap is not read (UNVALUED) gives way to one that is; with none read, the row says what Practical said (§5.255).
  if (p7?.unread || p5?.unread) {
    const read5 = p5 && !p5.unread ? p5 : undefined;
    const read7 = p7 && !p7.unread ? p7 : undefined;
    if (read7 || read5) {
      const r = readingOf(f, read5, read7);
      const u = p7?.unread ? p7 : p5!;
      return { ...r, why: `${r.why} Depth ${u === p7 ? 7 : 5}: ${u.unread}.` };
    }
    const u = p7?.unread ? p7 : p5!;
    if (toSettle(f)) return { reading: 'UNVALUED', why: `Practical answered at depth ${u === p7 ? 7 : 5} (${saidText(u)}), but ${u.unread}: no gap is read. ChessDB's depth and the results below decide, or Practical again once ChessDB lists those replies (an exploration).` };
  }
  const r = p7 ?? p5;
  const at = (x: PracticalRead, d: number) => `${f.ours} ${x.ours.toFixed(1)} against ${x.other} ${x.otherValue.toFixed(1)} at depth ${d}`;
  const sys = f.system?.system;
  const decided = decidedBy(f.his);
  const hisWords = decided ? ` It is ${f.his}: never changed unasked, never asked twice.` : f.his ? ` It is ${f.his}: read as any built move (§5.241).` : '';
  if (!toSettle(f)) return { reading: 'MARK', why: 'a move shown as what not to play: its mark is what to put right (the comment line, pass 2), not a move to choose.' };
  if (!r) return { reading: 'NOT RUN', why: 'Practical has no answer for it (not run, or the candidates did not play).' };
  const d = p7 ? 7 : 5;
  const few = r.gap < 0 && (r.otherGames ?? 0) < FEW_GAMES && (r.oursGames ?? 0) >= MANY_GAMES;
  if (r.gap >= -HOLDS_POINTS || few) {
    const why = few ? `${at(r, d)}, and the other's edge rests on no games (${r.otherGames ?? 0} against ${r.oursGames}): the data-backed move stays.` : `ours holds: ${at(r, d)}.`;
    return { reading: 'KEEP', why: why + hisWords };
  }
  if (decided) return { reading: 'ASK', why: `${at(r, d)}.${hisWords} A question in the list only if the gap is real (${CLOSE_POINTS}+ at depth 7) and he has not answered it.` };
  if (r.gap > -CLOSE_POINTS) return { reading: 'CLOSE', why: `${at(r, d)}: within ${CLOSE_POINTS}; fit with the repertoire decides${sys ? ` (the system move is ${sys}${sys === f.ours ? ': ours' : ''})` : ''}. ${sys === f.ours ? 'Keep, unless an idea card backs the other.' : ''}${hisWords}`.trim() };
  if (!p7) return { reading: 'CLOSE', why: `${at(r, d)}: the other leads by ${CLOSE_POINTS}+ at depth 5; depth 7 decides (a change needs ${CLOSE_POINTS}+ there).${hisWords}` };
  const reached = f.reach === undefined ? 'its reach not known' : `reached ${oneIn(f.reach)} games`;
  if (sys && bare(sys) !== bare(r.other)) {
    const rare = f.reach !== undefined && f.reach < SYSTEM_REACH * 0.8;
    return { reading: rare ? 'KEEP' : 'CHANGE?', why: `${at(r, d)}, ${reached}; the system move is ${sys}. ${rare ? `Under about 1 in 1,000 the system move is played unless the other follows an idea card.` : `${r.other} is not the system move: a change needs an idea card, or this gain where the position is reached about 1 in 1,000 or more; give it high priority in the list.`}${hisWords}` };
  }
  return { reading: 'CHANGE?', why: `${at(r, d)}, ${reached}${sys ? `; ${r.other} is the system move` : '; no system move stands out'}: ${CLOSE_POINTS}+ at depth 7. Change it, unless the repertoire's fit says otherwise.${hisWords}` };
}

/**
 * The flags with what was gathered for each, read. `games` (§5.259): the explorer's answer at a flag's position, for the
 * games' own result of each candidate and GAMES DISAGREE (`disagree`, its bars; `ratings` false for a local index).
 */
export function moveRows(list: readonly MoveFlag[], o: { report5?: readonly PracticalPosition[]; report7?: readonly PracticalPosition[]; chessdb?: ReadonlyMap<string, DepthRow[]>; games?: (f: MoveFlag) => CompactExplorer | undefined; ratings?: boolean; disagree?: DisagreeBars; equal?: (f: MoveFlag, san: string) => EloRead | undefined; sf?: (f: MoveFlag) => { ours: number; best: number; bestSan: string } | undefined; refute?: { gap: number; at: number; within: number }; conflict?: ConflictNumbers; cdbTie?: { gap: number; gapBad: number }; engineGap?: number }): MoveRow[] {
  return list.map((f) => {
    const p5 = o.report5 ? practicalRead(f, o.report5) : undefined;
    const p7 = o.report7 ? practicalRead(f, o.report7) : undefined;
    const cdb = o.chessdb?.get(key(f));
    const white = turnAfter(f.before) === 'white';
    const rf = o.refute ?? { gap: 50, at: 0, within: 5 };
    const sfHere = o.sf?.(f);
    const refutedWords = toSettle(f) ? refutedAt({ ours: f.ours, white, ...(cdb ? { chessdb: cdb } : {}), ...(sfHere ? { sf: sfHere } : {}) }, rf.gap, rf.at) : undefined;
    const read0r = reading(f, p5, p7);
    // CONFLICT (his rule of 2026-12-16, about 14:30 UTC): never a silent KEEP where the engines' gap is 4+ win points; a
    // CHANGE? where it is as large as Practical's lead (an ASK where the move is his decision).
    const conflict = toSettle(f) && !refutedWords ? conflictAt({ ours: f.ours, ...(p5 ? { p5 } : {}), ...(p7 ? { p7 } : {}), ...(cdb ? { chessdb: cdb } : {}) }, white, sfHere, o.conflict) : undefined;
    const conflictRead = conflict
      ? conflict.take
        ? { reading: (decidedBy(f.his) ? 'ASK' : 'CHANGE?') as Reading, why: `${conflict.words}: the engines' gap is as large as Practical's lead or larger: ${conflict.take} in its place${decidedBy(f.his) ? ` (it is ${f.his}: a question to him)` : ''}, a high item for his list. ${read0r.why}` }
        : { reading: (read0r.reading === 'KEEP' || read0r.reading === 'CLOSE' ? 'ASK' : read0r.reading) as Reading, why: `${conflict.words}: Practical's lead is larger, so ours may stay, but never silently: a high item for his list. ${read0r.why}` }
      : undefined;
    // His ChessDB tie-break (2026-12-21): never a KEEP or a CLOSE where a candidate within 3 has ChessDB ahead by the bar;
    // a CHANGE? (an ASK where the move is his decision), as grow takes ChessDB's best there.
    const tie = toSettle(f) && !refutedWords && !conflictRead ? cdbTieAt({ ours: f.ours, ...(p5 ? { p5 } : {}), ...(p7 ? { p7 } : {}), ...(cdb ? { chessdb: cdb } : {}) }, white, sfHere, { ...(o.cdbTie ?? { gap: 15, gapBad: 10 }), engineGap: o.engineGap ?? 30, close: CLOSE_POINTS }) : undefined;
    const tieRead = tie && (read0r.reading === 'KEEP' || read0r.reading === 'CLOSE' || read0r.reading === 'UNVALUED')
      ? { reading: (decidedBy(f.his) ? 'ASK' : 'CHANGE?') as Reading, why: `${tie.words}: ${tie.take} in its place${decidedBy(f.his) ? ` (it is ${f.his}: a question to him)` : ''}. ${read0r.why}`, cdbTie: tie.words }
      : tie ? { ...read0r, why: `${read0r.why} ${tie.words}.`, cdbTie: tie.words } : undefined;
    const read = refutedWords ? { ...refutedReading({ p5, p7, chessdb: cdb, his: f.his } as Pick<MoveRow, 'p5' | 'p7' | 'chessdb' | 'his'>, refutedWords, white, rf.within, rf.gap, rf.at), refuted: refutedWords } : conflictRead ? { ...conflictRead, conflict: conflict!.words } : tieRead ?? read0r;
    const sans = [f.ours, ...f.others, ...((p7 ?? p5)?.candidates ?? []).map((c) => c.san)];
    const read0 = o.games && toSettle(f) ? gamesRead(o.games(f), f.before, sans, o.ratings ?? true) : undefined;
    const games = read0 && o.equal ? { ...read0, candidates: read0.candidates.map((c) => {
      const eq = o.equal!(f, c.san);
      return eq ? { ...c, eq } : c;
    }) } : read0;
    const row: MoveRow = { ...f, ...(p5 ? { p5 } : {}), ...(p7 ? { p7 } : {}), ...(cdb ? { chessdb: cdb } : {}), ...(games ? { games } : {}), ...read };
    const disagree = gamesDisagree(row, o.disagree);
    if (!disagree) return row;
    return { ...row, disagree, why: `${row.why} ${disagreeText(disagree, games!.ratings)}` };
  });
}

export const flagKey = key;

const ORDER: Reading[] = ['CHANGE?', 'ASK', 'CLOSE', 'UNVALUED', 'NOT RUN', 'KEEP', 'MARK'];

/** How many rows read each way, in the table's order. */
export function readingCounts(rows: readonly MoveRow[]): string {
  return ORDER.map((r) => [r, rows.filter((x) => x.reading === r).length] as const).filter(([, n]) => n > 0).map(([r, n]) => `${n} ${r}`).join(', ') || 'nothing flagged';
}

/**
 * A Practical gap that rests on the model alone (PLAN.md §5.236): at the depth the reading used, our
 * move and the other it is read against both carry a prior of MODEL_PRIOR or more, so their prepared
 * scores are the model's and the games behind them weigh next to nothing. The reading stays as it
 * is (rules.md section 2); the row says what it rests on, in a word nobody misses.
 */
export const MODEL_PRIOR = 0.9;

export function modelOnly(r: Pick<MoveRow, 'p5' | 'p7'>): { ours: CandidateRead; other: CandidateRead } | undefined {
  const x = r.p7 ?? r.p5;
  const cs = x?.candidates ?? [];
  const ours = cs[0];
  const other = cs.slice(1).find((c) => bare(c.san) === bare(x?.other ?? ''));
  if (!ours || !other || ours.prior === undefined || other.prior === undefined) return undefined;
  return ours.prior >= MODEL_PRIOR && other.prior >= MODEL_PRIOR ? { ours, other } : undefined;
}

/** The row's MODEL ONLY words: both sides' prior and games, and that the games do not carry the gap. */
export function modelOnlyText(r: Pick<MoveRow, 'p5' | 'p7'>): string | undefined {
  const m = modelOnly(r);
  if (!m) return undefined;
  const side = (c: CandidateRead) => `${c.san} prior ${(c.prior ?? 0).toFixed(2)}, ${c.games === undefined ? '? games' : `${c.games.toLocaleString('en')} games`}${c.prep === undefined ? '' : `, prepared ${c.prep.toFixed(1)}%`}`;
  return `MODEL ONLY: the gap rests on the model alone (${side(m.ours)}; ${side(m.other)}): the games behind it weigh next to nothing; read the games and the prepared scores before the gap`;
}

/** How many rows MODEL ONLY marks, said once in the head. */
export const modelOnlyCount = (rows: readonly MoveRow[]): string => `${rows.filter((r) => modelOnly(r)).length} row(s) MODEL ONLY (ours and the other both with a prior of ${MODEL_PRIOR} or more: Practical's gap rests on the model alone; the readings stay as they are)`;

const num1 = (x: number) => (Number.isNaN(x) ? '?' : x.toFixed(1));
/** What Practical said where its gap is not read: every candidate's value as given, the unvalued share beside it. */
const saidText = (x: PracticalRead) => (x.candidates ?? []).map((c) => `${c.san} ${c.value !== undefined ? c.value.toFixed(1) : c.said !== undefined ? c.said.toFixed(1) : '-'}${c.unvalued !== undefined && c.unvalued >= UNVALUED_MAX ? ` UNVALUED ${Math.round(100 * c.unvalued)}%` : ''}`).join(', ');
const pr = (x?: PracticalRead) => (!x ? '-' : x.unread ? `${saidText(x)} (no gap read: UNVALUED)` : `${num1(x.ours)} vs ${x.other} ${num1(x.otherValue)} (${x.gap >= 0 ? '+' : ''}${x.gap.toFixed(1)}; games ${x.oursGames ?? '?'} / ${x.otherGames ?? '?'})`);

/** One candidate's results: "Nc3 prep 54.1% (prior 0.31, 1,234 games)". */
export function candidateText(c: CandidateRead): string {
  const games = c.games === undefined ? '? games' : `${c.games.toLocaleString('en')} games`;
  if (c.prep === undefined) return `${c.san} prep - (${games})`;
  return `${c.san} prep ${c.prep.toFixed(1)}% (prior ${(c.prior ?? 0).toFixed(2)}, ${games})`;
}

/** The results at the depth the reading used: every candidate. */
export function resultsText(r: MoveRow): string | undefined {
  const x = r.p7 ?? r.p5;
  if (!x?.candidates?.length) return undefined;
  const d = r.p7 ? 7 : 5;
  return `results d${d}: ${x.candidates.map(candidateText).join('; ')}`;
}

/** The table as text: the rows that want a judgement first (CHANGE?, ASK, CLOSE), every number under each. */
/** The table's head: what was screened, how, and (§5.256) the screen's rows named but not flagged on their own. */
export interface MovesHead {
  chapter: string;
  moves: number;
  settings: string[];
  /** Practical d3's rows it names, not flagged on their own (not complete, UNVALUED): the line to our move and the words. */
  named?: { line: string; text: string }[];
}

/** The screen's named rows as lines of text, under their heading (none: nothing). */
export function namedLines(head: MovesHead): string[] {
  if (!head.named?.length) return [];
  return [`Named by the Practical screen, not flagged on their own (a row not complete or UNVALUED at its depth; PLAN.md §5.256): ${head.named.length}`, ...head.named.map((n) => `        ${n.line}: ${n.text}`)];
}

export function movesText(rows: readonly MoveRow[], head: MovesHead): string {
  const out = [`Pass 1, the moves: ${head.chapter}. ${head.moves} move(s) of ours screened; ${rows.length} flagged: ${readingCounts(rows)}.`, ...head.settings, ...(rows.some((r) => r.p5 || r.p7) ? [`Model only: ${modelOnlyCount(rows)}.`] : []), ''];
  const sorted = [...rows].sort((a, b) => ORDER.indexOf(a.reading) - ORDER.indexOf(b.reading));
  for (const r of sorted) {
    const model = modelOnlyText(r);
    out.push(`${r.reading.padEnd(7)} | ${full(r)}${r.where === 'comment' ? `  (in the comment on ${r.comment})` : ''}${r.refuted ? '  [REFUTED]' : ''}${r.conflict ? '  [CONFLICT]' : ''}${r.cdbTie ? '  [CDB TIE]' : ''}${model ? '  [MODEL ONLY]' : ''}${r.disagree ? '  [GAMES DISAGREE]' : ''}`);
    out.push(`        flagged: ${r.sources.map((s) => `${s.kind} ${s.text}`).join('; ')}`);
    if (r.others.length) out.push(`        Practical: depth 5 ${pr(r.p5)}; depth 7 ${pr(r.p7)}`);
    if (model) out.push(`        ${model}`);
    const results = resultsText(r);
    if (results) out.push(`        ${results}`);
    const games = gamesText(r.games);
    if (games) out.push(`        ${games}`);
    for (const c of r.chessdb ?? []) out.push(`        ${depthText(c)}`);
    if (r.system) out.push(`        system: ${r.system.system ? `the system move is ${r.system.system}` : 'no system move stands out'} (${r.system.candidates.map((c) => `${c.san} ${c.neighbours} of ${r.system!.of}${c.transposes ? `, transposes to ${c.transposes}` : ''}`).join('; ')})`);
    out.push(`        reach: ${r.reach === undefined ? 'not known' : oneIn(r.reach)}${r.his ? `; ${r.his.toUpperCase()}` : ''}`);
    if (r.writer) out.push(`        ${r.where === 'comment' ? 'the comment' : 'the move'}: ${r.writer}`);
    out.push(`        reading: ${r.why}`);
  }
  if (!rows.length) out.push('Nothing flagged: every move of ours holds against the screen, ChessDB and the comment lines.');
  const named = namedLines(head);
  if (named.length) out.push('', ...named);
  return out.join('\n');
}

const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();

/** The same as one markdown table, for the batch's folder. */
export function movesMarkdown(rows: readonly MoveRow[], head: MovesHead): string {
  const sorted = [...rows].sort((a, b) => ORDER.indexOf(a.reading) - ORDER.indexOf(b.reading));
  const out = [`# Pass 1, the moves: ${head.chapter}`, '', `${head.moves} move(s) of ours screened; ${rows.length} flagged: ${readingCounts(rows)}.`, '', ...head.settings.map((s) => `- ${s}`), ...(rows.some((r) => r.p5 || r.p7) ? [`- Model only: ${modelOnlyCount(rows)}.`] : []), '', '| Reading | Line, our move | Flagged by | Practical d5 | Practical d7 | Results (prepared, prior, games) | ChessDB | System move | Reach | Why | Games (score, games, rating) |', '|---|---|---|---|---|---|---|---|---|---|---|'];
  for (const r of sorted) {
    const cdb = (r.chessdb ?? []).map((c) => `${c.san || 'best'} ${c.cp === undefined ? '?' : (c.cp / 100).toFixed(2)}${c.shallow ? ' SHALLOW' : ''}`).join(', ');
    const model = modelOnlyText(r);
    out.push(`| ${r.reading}${r.refuted ? ' **REFUTED**' : ''}${r.conflict ? ' **CONFLICT**' : ''}${r.cdbTie ? ' **CDB TIE**' : ''}${model ? ' **MODEL ONLY**' : ''}${r.disagree ? ' **GAMES DISAGREE**' : ''} | ${cell(`${r.line ? r.line.replace(/(\S+)$/, '**$1**') : `${r.before} **${r.ours}**`}${r.where === 'comment' ? ` (comment on ${r.comment})` : ''}`)} | ${cell(r.sources.map((s) => `${s.kind} ${s.text}`).join('; '))} | ${cell(pr(r.p5))} | ${cell(pr(r.p7))} | ${cell(resultsText(r)?.replace(/^results /, '') ?? '-')} | ${cell(cdb || '-')} | ${cell(r.system?.system ?? '-')} | ${r.reach === undefined ? '?' : oneIn(r.reach)} | ${cell(`${model ? `${model}. ` : ''}${r.his ? `${r.his}. ` : ''}${r.writer && !r.his ? `${r.where === 'comment' ? 'The comment' : 'The move'}: ${r.writer}. ` : ''}${r.why}`)} | ${cell(gamesText(r.games)?.replace(/^games:? ?/, '') ?? '-')} |`);
  }
  if (head.named?.length) out.push('', `## Named by the Practical screen, not flagged on their own (${head.named.length})`, '', ...head.named.map((n) => `- ${cell(n.line)}: ${cell(n.text)}`));
  return `${out.join('\n')}\n`;
}

const SAN = /^(?:[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8](?:=[QRBN])?|[a-h][1-8](?:=[QRBN])?|O-O-O|O-O)(?![\w-])/;
const norm = (s: string) => s.replace(/(\d+)\.\s*\.\.\s*/g, '$1... ').replace(/(\d+)\.(?!\.)\s*/g, '$1. ').replace(/[+#!?]+/g, '').replace(/\s+/g, ' ').trim();

const plainTexts = new Map<string, string>();

/**
 * Whether a text (corrections.md, the owner's decisions) names a move's line: the line to the move
 * and the move, written in full from move 1, and not only as the start of a longer line (a
 * correction about 5. Nb5 does not name 4. e3 on its way).
 */
export function namedIn(text: string, line: string): boolean {
  // One text (corrections.md, a hundred thousand characters) is asked about every move of a chapter: made plain once
  // (§5.310). A few at a time: a copied chapter's study has its own beside this one's.
  let t = plainTexts.get(text);
  if (t === undefined) {
    if (plainTexts.size >= 8) plainTexts.clear();
    plainTexts.set(text, (t = norm(text)));
  }
  const l = norm(line);
  if (!l) return false;
  for (let i = t.indexOf(l); i >= 0; i = t.indexOf(l, i + 1)) {
    const rest = t.slice(i + l.length).replace(/^ (\d+\.(\.\.)? )?/, '');
    const before = t.slice(0, i);
    const next = t[i + l.length] ?? '';
    if ((i === 0 || /[\s("“]$/.test(before)) && !/[\w-]/.test(next) && !(next === ' ' && SAN.test(rest))) return true;
  }
  return false;
}

/**
 * Whose a move of the chapter's tree is by the data repo's history (PLAN.md §5.236), as clickables
 * reads a comment's: the chapter's versions newest first, each with whether it holds the move at
 * that place. The commit that brought it is the oldest of the newest run of versions that hold it:
 * a session's commit makes it a session's, his device's commit his. `unknown` when nothing tells:
 * not in any commit (an edit not yet committed), held back to where a shallow history is cut, or
 * there since the chapter's first commit; an unknown reads as his (rules.md: never changed unasked).
 */
export function moveWriter(versions: readonly { commit: CommitInfo; holds: boolean }[], shallow: boolean, workingTree = true): Whose {
  let first: CommitInfo | undefined;
  let whole = true;
  for (const v of versions) {
    if (!v.holds) {
      whole = false;
      break;
    }
    first = v.commit;
  }
  // A move no commit holds, read from the checkout as it stands, is the working tree's: the batch's own edit before its
  // commit (§5.244; answers-2026-12-01c, fault 3: `round` read 38 deeper lines of his against 37 after the commit). His
  // devices write through their sync, never into a session's checkout.
  if (!first) return workingTree ? { by: 'session', how: 'in the working tree only, in no commit yet: the batch\'s own edit, read as the session\'s' } : { by: 'unknown', how: 'in no commit of the chapter that the checkout holds' };
  const short = first.hash.slice(0, 7);
  if (whole && shallow) return { by: 'unknown', how: `held by the oldest commit of the chapter that this shallow checkout has (${short}): the history is cut there; fetch it whole (git fetch --depth=20000 origin main) and run again` };
  if (isSessionCommit(first)) return { by: 'session', how: `came in ${short}, "${first.subject.slice(0, 70)}"` };
  if (whole) return { by: 'unknown', how: `there since the chapter's first commit (${short}, his device's: "${first.subject.slice(0, 50)}") and not in his original file: written before the data repo, by him or an earlier session` };
  return { by: 'owner', how: `came in his device's commit ${short}` };
}

/** The row's `his` and `writer` for a move by its writer: his and an unknown writer read as his; a session's only says so. */
export function moveWho(w: Whose): Pick<MoveFlag, 'his' | 'writer'> {
  if (w.by === 'owner') return { his: `his own move (${w.how})`, writer: writerWords(w) };
  if (w.by === 'unknown') return { his: `a move of no known writer, read as his (${w.how})`, writer: writerWords(w) };
  return { writer: writerWords(w) };
}

/** ChessDB's part of `moves`, counted (§5.255): every count named by what it counts. */
export interface ChessdbCounts {
  /** The part's positions, each once, and of them those where we move. */
  positions: number;
  ours: number;
  /** Positions answered from the cache folder, and asked of ChessDB, this run. */
  cache: number;
  asked: number;
  /** Of the asked, those whose cached answer an exploration made stale (dropped before the run); of the part's positions, all such. */
  staleAsked: number;
  staleHere: number;
  /** Positions with no answer at the end. */
  unanswered: number;
  offline: boolean;
  /** Records dropped from the cache folder as stale before the run, any position, ChessDB's stored lines included. */
  dropped: number;
}

/**
 * The counts in words that match them (§5.255). Until then `moves` said "N asked (M of the chapter's positions had answers
 * dropped as stale)" beside "D cached answer(s) dropped": D counted records over the whole folder, M positions of the part,
 * and the dropped answers were still read from memory (the folder was loaded before the drop), so M asked again was 0.
 */
export function chessdbCountsText(c: ChessdbCounts): string {
  const out = [`ChessDB at ${c.positions} position(s) of the part (${c.ours} where we move, ${c.positions - c.ours} where the opponent moves): ${c.cache} answered from the cache, ${c.asked} asked${c.asked ? ` (${c.staleAsked} because an exploration had made the cached answer stale, ${c.asked - c.staleAsked} not in the cache)` : ''}`];
  if (c.offline) out.push(`--chessdb-offline: nothing asked, ${c.unanswered} without an answer in the cache${c.staleHere ? ` (${c.staleHere} of the part's positions had theirs dropped as stale)` : ''}`);
  else if (c.unanswered) out.push(`${c.unanswered} without an answer`);
  if (c.dropped) out.push(`dropped as stale before the run: ${c.dropped} record(s) of the cache folder (any position, ChessDB's stored lines included), at ${c.staleHere} of the part's positions`);
  return out.join('; ');
}
