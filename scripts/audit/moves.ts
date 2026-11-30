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
// plus half the draws), the share of it resting on the Practical value (prior), the games behind it,
// and the plain mean of the Practical value and that score. The readings stay on the Practical
// value (rules.md section 2: the owner and the coordinator agreed to measure the mean first); a row
// where the mean would read differently, the gap moving 3 points or more, is marked MEAN.
import { SYSTEM_GAIN, SYSTEM_REACH, type SystemTest } from './systemtest.ts';
import { practicalGap, type PracticalPosition } from './judge.ts';
import type { DepthRow } from './explore.ts';
import { depthText } from './explore.ts';
import { writerWords, type Whose } from './clickables.ts';
import { isSessionCommit, type CommitInfo } from './ops.ts';
import { oneIn } from './inventory.ts';

/** Where a flag comes from: the screen, ChessDB's sweep, or clickables on a comment line. */
export type MoveSource = 'FLAG' | 'NEAR' | 'CDB' | 'WEAK' | 'MARK' | 'RATE' | 'CRITICAL' | 'TWO';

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
  /** Why it is not to be changed unasked: his own move, a decision of his. */
  his?: string;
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
  }
  return [...out.values()];
}

/** A flag that Practical settles: a move to keep or change. A MARK alone is a mark to put on a move shown as what not to play. */
export const toSettle = (f: MoveFlag) => f.others.length > 0 && f.sources.some((s) => s.kind !== 'MARK');

/** The positions file for `audit.ts practical`: our move first, then the alternatives. */
export function practicalPositions(list: readonly MoveFlag[]): { moves: string; candidates: string[]; label: string }[] {
  return list.filter(toSettle).map((f) => ({ moves: f.before, candidates: [f.ours, ...f.others], label: `pass 1: ${f.sources.map((s) => s.kind).join('+')} ${full(f)}` }));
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
  /** The plain mean of the Practical value and the prepared score. */
  mean?: number;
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
}

/** The gap the mean reading gives that is "reading differently": the readings' own close margin. */
export const MEAN_SHIFT = SYSTEM_GAIN;

const bare = (s: string) => s.replace(/[+#!?]/g, '');
const sameLine = (a: string, b: string) => a.replace(/\s+/g, ' ').replace(/(\d+)\.\s*/g, '$1. ').trim() === b.replace(/\s+/g, ' ').replace(/(\d+)\.\s*/g, '$1. ').trim();

/** The flag's position in a Practical report, read as ours against the best other candidate. */
export function practicalRead(f: MoveFlag, report: readonly PracticalPosition[]): PracticalRead | undefined {
  const p = report.find((x) => sameLine(x.line, f.before) && x.candidates.some((c) => bare(c.san) === bare(f.ours)));
  if (!p) return undefined;
  const g = practicalGap(p, f.ours, f.before);
  if (!g) return undefined;
  const games = (san: string) => p.candidates.find((c) => bare(c.san) === bare(san))?.games;
  const oursGames = games(g.ours);
  const otherGames = games(g.other);
  const mine = p.candidates.filter((c) => bare(c.san) === bare(f.ours));
  const candidates = [...mine, ...p.candidates.filter((c) => !mine.includes(c))].map(candidateRead);
  return { ours: g.value, ...(oursGames !== undefined ? { oursGames } : {}), other: g.other, otherValue: g.otherValue, ...(otherGames !== undefined ? { otherGames } : {}), gap: g.gap, candidates, ...(p.source ? { source: p.source } : {}) };
}

/** A report's candidate as the table reads it. */
export function candidateRead(c: PracticalPosition['candidates'][number]): CandidateRead {
  const valued = typeof c.value === 'number' && (c.state === undefined || c.state === 'value');
  const prep = typeof c.prepScore === 'number' ? c.prepScore * 100 : undefined;
  return {
    san: c.san,
    ...(valued ? { value: c.value! } : {}),
    ...(prep !== undefined ? { prep } : {}),
    ...(typeof c.prior === 'number' ? { prior: c.prior } : {}),
    ...(typeof c.games === 'number' ? { games: c.games } : {}),
    ...(valued && prep !== undefined ? { mean: (c.value! + prep) / 2 } : {}),
  };
}

/** The same read with each value replaced by its mean with the prepared score; undefined when ours or every other lacks one. */
export function meanRead(r: PracticalRead): PracticalRead | undefined {
  // practicalRead puts ours first.
  const cs = r.candidates ?? [];
  const ours = cs[0];
  if (!ours || ours.mean === undefined) return undefined;
  const others = cs.slice(1).filter((c) => c.mean !== undefined);
  if (!others.length) return undefined;
  const best = others.reduce((a, b) => (b.mean! > a.mean! ? b : a));
  return { ...r, ours: ours.mean, other: best.san, otherValue: best.mean!, ...(best.games !== undefined ? { otherGames: best.games } : {}), gap: ours.mean - best.mean! };
}

/** The flags depth 7 is asked about: the other within 3 points of ours, or ahead (a change needs 3 or more at depth 7). */
export const toDepth7 = (list: readonly MoveFlag[], report5: readonly PracticalPosition[]): MoveFlag[] => list.filter((f) => {
  const r = practicalRead(f, report5);
  return r !== undefined && r.gap < CLOSE_POINTS;
});

export type Reading = 'KEEP' | 'CLOSE' | 'CHANGE?' | 'ASK' | 'MARK' | 'NOT RUN';

/** How the row would read on the mean of the Practical value and the prepared score (measured, not used). */
export interface MeanReading {
  reading: Reading;
  /** Ours minus the best other on the mean, and that other. */
  gap: number;
  other: string;
  /** The mean's gap minus the Practical gap, in points. */
  shift: number;
  /** It reads differently, the gap moving MEAN_SHIFT points or more. */
  differs: boolean;
}

export interface MoveRow extends MoveFlag {
  p5?: PracticalRead;
  p7?: PracticalRead;
  /** ChessDB at the position: its best (san '') and each candidate, with how deep its score is. */
  chessdb?: DepthRow[];
  reading: Reading;
  why: string;
  /** The reading on the mean, where every number for it is there (§5.232). */
  mean?: MeanReading;
}

/** How the flag would read on the mean, at the depth the reading used. */
export function meanReading(f: MoveFlag, p5: PracticalRead | undefined, p7: PracticalRead | undefined, on: Reading): MeanReading | undefined {
  const r = p7 ?? p5;
  const m = r && meanRead(r);
  if (!r || !m || !toSettle(f)) return undefined;
  const read = reading(f, p7 ? undefined : m, p7 ? m : undefined).reading;
  const shift = m.gap - r.gap;
  return { reading: read, gap: m.gap, other: m.other, shift, differs: read !== on && Math.abs(shift) >= MEAN_SHIFT };
}

/**
 * What the numbers say, in rules.md's terms (section 2): Practical decides (depth 7 when close);
 * an edge that rests on no games is said to be one; another move than the system move needs an
 * idea card or 3 or more at depth 7 at a position reached about 1 in 1,000 games or more; a move of
 * the owner's own or one he decided is a question at most. A suggestion: the session judges.
 */
export function reading(f: MoveFlag, p5?: PracticalRead, p7?: PracticalRead): { reading: Reading; why: string } {
  const r = p7 ?? p5;
  const at = (x: PracticalRead, d: number) => `${f.ours} ${x.ours.toFixed(1)} against ${x.other} ${x.otherValue.toFixed(1)} at depth ${d}`;
  const sys = f.system?.system;
  const hisWords = f.his ? ` It is ${f.his}: never changed unasked, never asked twice.` : '';
  if (!toSettle(f)) return { reading: 'MARK', why: 'a move shown as what not to play: its mark is what to put right (the comment line, pass 2), not a move to choose.' };
  if (!r) return { reading: 'NOT RUN', why: 'Practical has no answer for it (not run, or the candidates did not play).' };
  const d = p7 ? 7 : 5;
  const few = r.gap < 0 && (r.otherGames ?? 0) < FEW_GAMES && (r.oursGames ?? 0) >= MANY_GAMES;
  if (r.gap >= -HOLDS_POINTS || few) {
    const why = few ? `${at(r, d)}, and the other's edge rests on no games (${r.otherGames ?? 0} against ${r.oursGames}): the data-backed move stays.` : `ours holds: ${at(r, d)}.`;
    return { reading: 'KEEP', why: why + hisWords };
  }
  if (f.his) return { reading: 'ASK', why: `${at(r, d)}.${hisWords} A question in the list only if the gap is real (${CLOSE_POINTS}+ at depth 7) and he has not answered it.` };
  if (r.gap > -CLOSE_POINTS) return { reading: 'CLOSE', why: `${at(r, d)}: within ${CLOSE_POINTS}; fit with the repertoire decides${sys ? ` (the system move is ${sys}${sys === f.ours ? ': ours' : ''})` : ''}. ${sys === f.ours ? 'Keep, unless an idea card backs the other.' : ''}`.trim() };
  if (!p7) return { reading: 'CLOSE', why: `${at(r, d)}: the other leads by ${CLOSE_POINTS}+ at depth 5; depth 7 decides (a change needs ${CLOSE_POINTS}+ there).` };
  const reached = f.reach === undefined ? 'its reach not known' : `reached ${oneIn(f.reach)} games`;
  if (sys && bare(sys) !== bare(r.other)) {
    const rare = f.reach !== undefined && f.reach < SYSTEM_REACH * 0.8;
    return { reading: rare ? 'KEEP' : 'CHANGE?', why: `${at(r, d)}, ${reached}; the system move is ${sys}. ${rare ? `Under about 1 in 1,000 the system move is played unless the other follows an idea card.` : `${r.other} is not the system move: a change needs an idea card, or this gain where the position is reached about 1 in 1,000 or more; mark it "look first".`}` };
  }
  return { reading: 'CHANGE?', why: `${at(r, d)}, ${reached}${sys ? `; ${r.other} is the system move` : '; no system move stands out'}: ${CLOSE_POINTS}+ at depth 7. Change it, unless the repertoire's fit says otherwise.` };
}

/** The flags with what was gathered for each, read. */
export function moveRows(list: readonly MoveFlag[], o: { report5?: readonly PracticalPosition[]; report7?: readonly PracticalPosition[]; chessdb?: ReadonlyMap<string, DepthRow[]> }): MoveRow[] {
  return list.map((f) => {
    const p5 = o.report5 ? practicalRead(f, o.report5) : undefined;
    const p7 = o.report7 ? practicalRead(f, o.report7) : undefined;
    const cdb = o.chessdb?.get(key(f));
    const read = reading(f, p5, p7);
    const mean = meanReading(f, p5, p7, read.reading);
    return { ...f, ...(p5 ? { p5 } : {}), ...(p7 ? { p7 } : {}), ...(cdb ? { chessdb: cdb } : {}), ...read, ...(mean ? { mean } : {}) };
  });
}

export const flagKey = key;

const ORDER: Reading[] = ['CHANGE?', 'ASK', 'CLOSE', 'NOT RUN', 'KEEP', 'MARK'];

/** How many rows read each way, in the table's order. */
export function readingCounts(rows: readonly MoveRow[]): string {
  return ORDER.map((r) => [r, rows.filter((x) => x.reading === r).length] as const).filter(([, n]) => n > 0).map(([r, n]) => `${n} ${r}`).join(', ') || 'nothing flagged';
}

/** The rows the mean would read differently, said once in the head. */
export function meanCounts(rows: readonly MoveRow[]): string {
  const read = rows.filter((r) => r.mean);
  const differ = read.filter((r) => r.mean!.differs);
  return `the mean of Practical and the prepared score read on ${read.length} row(s): ${differ.length} would read differently (MEAN), the readings stay on Practical`;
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

const pr = (x?: PracticalRead) => (x ? `${x.ours.toFixed(1)} vs ${x.other} ${x.otherValue.toFixed(1)} (${x.gap >= 0 ? '+' : ''}${x.gap.toFixed(1)}; games ${x.oursGames ?? '?'} / ${x.otherGames ?? '?'})` : '-');

const signed = (x: number) => `${x >= 0 ? '+' : ''}${x.toFixed(1)}`;

/** One candidate's results: "Nc3 prep 54.1% (prior 0.31, 1,234 games), mean 53.0". */
export function candidateText(c: CandidateRead): string {
  const games = c.games === undefined ? '? games' : `${c.games.toLocaleString('en')} games`;
  if (c.prep === undefined) return `${c.san} prep - (${games})`;
  return `${c.san} prep ${c.prep.toFixed(1)}% (prior ${(c.prior ?? 0).toFixed(2)}, ${games})${c.mean !== undefined ? `, mean ${c.mean.toFixed(1)}` : ''}`;
}

/** The results at the depth the reading used: every candidate, then how the mean reads. */
export function resultsText(r: MoveRow): string | undefined {
  const x = r.p7 ?? r.p5;
  if (!x?.candidates?.length) return undefined;
  const d = r.p7 ? 7 : 5;
  const mean = r.mean ? `; mean ${r.ours} against ${r.mean.other} ${signed(r.mean.gap)} (Practical ${signed(x.gap)}, ${signed(r.mean.shift)}): ${r.mean.differs ? `MEAN reads ${r.mean.reading}` : `reads ${r.mean.reading}`}` : '; the mean: not every number for it';
  return `results d${d}: ${x.candidates.map(candidateText).join('; ')}${mean}`;
}

/** The table as text: the rows that want a judgement first (CHANGE?, ASK, CLOSE), every number under each. */
export function movesText(rows: readonly MoveRow[], head: { chapter: string; moves: number; settings: string[] }): string {
  const out = [`Pass 1, the moves: ${head.chapter}. ${head.moves} move(s) of ours screened; ${rows.length} flagged: ${readingCounts(rows)}.`, ...head.settings, ...(rows.some((r) => r.mean) ? [`Results: ${meanCounts(rows)}.`] : []), ...(rows.some((r) => r.p5 || r.p7) ? [`Model only: ${modelOnlyCount(rows)}.`] : []), ''];
  const sorted = [...rows].sort((a, b) => ORDER.indexOf(a.reading) - ORDER.indexOf(b.reading));
  for (const r of sorted) {
    const model = modelOnlyText(r);
    out.push(`${r.reading.padEnd(7)} | ${full(r)}${r.where === 'comment' ? `  (in the comment on ${r.comment})` : ''}${r.mean?.differs ? `  [MEAN: ${r.mean.reading}]` : ''}${model ? '  [MODEL ONLY]' : ''}`);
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
  return out.join('\n');
}

const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();

/** The same as one markdown table, for the batch's folder. */
export function movesMarkdown(rows: readonly MoveRow[], head: { chapter: string; moves: number; settings: string[] }): string {
  const sorted = [...rows].sort((a, b) => ORDER.indexOf(a.reading) - ORDER.indexOf(b.reading));
  const out = [`# Pass 1, the moves: ${head.chapter}`, '', `${head.moves} move(s) of ours screened; ${rows.length} flagged: ${readingCounts(rows)}.`, '', ...head.settings.map((s) => `- ${s}`), ...(rows.some((r) => r.mean) ? [`- Results: ${meanCounts(rows)}.`] : []), ...(rows.some((r) => r.p5 || r.p7) ? [`- Model only: ${modelOnlyCount(rows)}.`] : []), '', '| Reading | Line, our move | Flagged by | Practical d5 | Practical d7 | Results (prepared, prior, games; mean) | ChessDB | System move | Reach | Why |', '|---|---|---|---|---|---|---|---|---|---|'];
  for (const r of sorted) {
    const cdb = (r.chessdb ?? []).map((c) => `${c.san || 'best'} ${c.cp === undefined ? '?' : (c.cp / 100).toFixed(2)}${c.shallow ? ' SHALLOW' : ''}`).join(', ');
    const model = modelOnlyText(r);
    out.push(`| ${r.reading}${r.mean?.differs ? ` (MEAN: ${r.mean.reading})` : ''}${model ? ' **MODEL ONLY**' : ''} | ${cell(`${r.line ? r.line.replace(/(\S+)$/, '**$1**') : `${r.before} **${r.ours}**`}${r.where === 'comment' ? ` (comment on ${r.comment})` : ''}`)} | ${cell(r.sources.map((s) => `${s.kind} ${s.text}`).join('; '))} | ${cell(pr(r.p5))} | ${cell(pr(r.p7))} | ${cell(resultsText(r)?.replace(/^results /, '') ?? '-')} | ${cell(cdb || '-')} | ${cell(r.system?.system ?? '-')} | ${r.reach === undefined ? '?' : oneIn(r.reach)} | ${cell(`${model ? `${model}. ` : ''}${r.his ? `${r.his}. ` : ''}${r.writer && !r.his ? `${r.where === 'comment' ? 'The comment' : 'The move'}: ${r.writer}. ` : ''}${r.why}`)} |`);
  }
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
export function moveWriter(versions: readonly { commit: CommitInfo; holds: boolean }[], shallow: boolean): Whose {
  let first: CommitInfo | undefined;
  let whole = true;
  for (const v of versions) {
    if (!v.holds) {
      whole = false;
      break;
    }
    first = v.commit;
  }
  if (!first) return { by: 'unknown', how: 'in no commit of the chapter that the checkout holds: an edit not yet committed' };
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
