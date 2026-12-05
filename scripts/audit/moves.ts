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

/** Where a flag comes from: the screen (Stockfish, and Practical at d3 since §5.256), ChessDB's sweep, or clickables on a comment line. */
export type MoveSource = 'FLAG' | 'NEAR' | 'PRACTICAL' | 'CDB' | 'WEAK' | 'MARK' | 'RATE' | 'CRITICAL' | 'TWO';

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

/** The screen's positions: every position with a move of ours, once (two move orders into it are one, their moves together). */
export function screenPositions(list: readonly { before: string; ours: string }[]): ScreenPosition[] {
  const out: ScreenPosition[] = [];
  const at = new Map<string, number>();
  for (const f of list) {
    const k = lineFenKey(f.before) ?? `line ${f.before}`;
    const i = at.get(k);
    if (i === undefined) {
      at.set(k, out.length);
      out.push({ moves: f.before, candidates: [f.ours], rows: true, label: `screen: ${f.before || 'the start'}` });
      continue;
    }
    const p = out[i]!;
    if (!p.candidates.some((x) => bare(x) === bare(f.ours))) p.candidates.push(f.ours);
  }
  return out;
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
  reading: Reading;
  why: string;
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
  const read = readingOf(f, p5, p7);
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
    return { reading: rare ? 'KEEP' : 'CHANGE?', why: `${at(r, d)}, ${reached}; the system move is ${sys}. ${rare ? `Under about 1 in 1,000 the system move is played unless the other follows an idea card.` : `${r.other} is not the system move: a change needs an idea card, or this gain where the position is reached about 1 in 1,000 or more; mark it "look first".`}${hisWords}` };
  }
  return { reading: 'CHANGE?', why: `${at(r, d)}, ${reached}${sys ? `; ${r.other} is the system move` : '; no system move stands out'}: ${CLOSE_POINTS}+ at depth 7. Change it, unless the repertoire's fit says otherwise.${hisWords}` };
}

/** The flags with what was gathered for each, read. */
export function moveRows(list: readonly MoveFlag[], o: { report5?: readonly PracticalPosition[]; report7?: readonly PracticalPosition[]; chessdb?: ReadonlyMap<string, DepthRow[]> }): MoveRow[] {
  return list.map((f) => {
    const p5 = o.report5 ? practicalRead(f, o.report5) : undefined;
    const p7 = o.report7 ? practicalRead(f, o.report7) : undefined;
    const cdb = o.chessdb?.get(key(f));
    const read = reading(f, p5, p7);
    return { ...f, ...(p5 ? { p5 } : {}), ...(p7 ? { p7 } : {}), ...(cdb ? { chessdb: cdb } : {}), ...read };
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
    out.push(`${r.reading.padEnd(7)} | ${full(r)}${r.where === 'comment' ? `  (in the comment on ${r.comment})` : ''}${model ? '  [MODEL ONLY]' : ''}`);
    out.push(`        flagged: ${r.sources.map((s) => `${s.kind} ${s.text}`).join('; ')}`);
    if (r.others.length) out.push(`        Practical: depth 5 ${pr(r.p5)}; depth 7 ${pr(r.p7)}`);
    if (model) out.push(`        ${model}`);
    const results = resultsText(r);
    if (results) out.push(`        ${results}`);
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
  const out = [`# Pass 1, the moves: ${head.chapter}`, '', `${head.moves} move(s) of ours screened; ${rows.length} flagged: ${readingCounts(rows)}.`, '', ...head.settings.map((s) => `- ${s}`), ...(rows.some((r) => r.p5 || r.p7) ? [`- Model only: ${modelOnlyCount(rows)}.`] : []), '', '| Reading | Line, our move | Flagged by | Practical d5 | Practical d7 | Results (prepared, prior, games) | ChessDB | System move | Reach | Why |', '|---|---|---|---|---|---|---|---|---|---|'];
  for (const r of sorted) {
    const cdb = (r.chessdb ?? []).map((c) => `${c.san || 'best'} ${c.cp === undefined ? '?' : (c.cp / 100).toFixed(2)}${c.shallow ? ' SHALLOW' : ''}`).join(', ');
    const model = modelOnlyText(r);
    out.push(`| ${r.reading}${model ? ' **MODEL ONLY**' : ''} | ${cell(`${r.line ? r.line.replace(/(\S+)$/, '**$1**') : `${r.before} **${r.ours}**`}${r.where === 'comment' ? ` (comment on ${r.comment})` : ''}`)} | ${cell(r.sources.map((s) => `${s.kind} ${s.text}`).join('; '))} | ${cell(pr(r.p5))} | ${cell(pr(r.p7))} | ${cell(resultsText(r)?.replace(/^results /, '') ?? '-')} | ${cell(cdb || '-')} | ${cell(r.system?.system ?? '-')} | ${r.reach === undefined ? '?' : oneIn(r.reach)} | ${cell(`${model ? `${model}. ` : ''}${r.his ? `${r.his}. ` : ''}${r.writer && !r.his ? `${r.where === 'comment' ? 'The comment' : 'The move'}: ${r.writer}. ` : ''}${r.why}`)} |`);
  }
  if (head.named?.length) out.push('', `## Named by the Practical screen, not flagged on their own (${head.named.length})`, '', ...head.named.map((n) => `- ${cell(n.line)}: ${cell(n.text)}`));
  return `${out.join('\n')}\n`;
}

const SAN = /^(?:[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8](?:=[QRBN])?|[a-h][1-8](?:=[QRBN])?|O-O-O|O-O)(?![\w-])/;
const norm = (s: string) => s.replace(/(\d+)\.\s*\.\.\s*/g, '$1... ').replace(/(\d+)\.(?!\.)\s*/g, '$1. ').replace(/[+#!?]+/g, '').replace(/\s+/g, ' ').trim();

/**
 * Whether a text (corrections.md, the owner's decisions) names a move's line: the line to the move
 * and the move, written in full from move 1, and not only as the start of a longer line (a
 * correction about 5. Nb5 does not name 4. e3 on its way).
 */
export function namedIn(text: string, line: string): boolean {
  const t = norm(text);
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
