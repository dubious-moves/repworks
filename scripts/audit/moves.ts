// Pass 1 of the audit, the moves (PLAN.md §5.231): one table of every move of ours in a chapter
// that a script flags, with every number beside it, so a session judges only those and spends no
// rounds gathering them. `audit.ts moves` fills it: the Stockfish screen (FLAG, and NEAR where the
// position is reached about 1 in 1,000 games or more), ChessDB's own best 0.30 or more ahead (the
// sweep cdbexplore's reports use), the `WEAK` and `MARK` moves of ours inside comment lines
// (`audit.ts clickables`), then Practical with Maia head to head with the alternative (depth 5,
// depth 7 when close), ChessDB's depth, the system test, and whether the move is the owner's own or
// one he decided. The reading in the last column is a suggestion in the rules' terms (rules.md
// section 2); the judgement is the session's. Pure: what was gathered comes in.
import { SYSTEM_GAIN, SYSTEM_REACH, type SystemTest } from './systemtest.ts';
import { practicalGap, type PracticalPosition } from './judge.ts';
import type { DepthRow } from './explore.ts';
import { depthText } from './explore.ts';
import { oneIn } from './inventory.ts';

/** Where a flag comes from: the screen, ChessDB's sweep, or clickables on a comment line. */
export type MoveSource = 'FLAG' | 'NEAR' | 'CDB' | 'WEAK' | 'MARK';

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
  }
  return [...out.values()];
}

/** A flag that Practical settles: a move to keep or change. A MARK alone is a mark to put on a move shown as what not to play. */
export const toSettle = (f: MoveFlag) => f.others.length > 0 && f.sources.some((s) => s.kind !== 'MARK');

/** The positions file for `audit.ts practical`: our move first, then the alternatives. */
export function practicalPositions(list: readonly MoveFlag[]): { moves: string; candidates: string[]; label: string }[] {
  return list.filter(toSettle).map((f) => ({ moves: f.before, candidates: [f.ours, ...f.others], label: `pass 1: ${f.sources.map((s) => s.kind).join('+')} ${full(f)}` }));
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
}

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
  return { ours: g.value, ...(oursGames !== undefined ? { oursGames } : {}), other: g.other, otherValue: g.otherValue, ...(otherGames !== undefined ? { otherGames } : {}), gap: g.gap };
}

/** The flags depth 7 is asked about: the other within 3 points of ours, or ahead (a change needs 3 or more at depth 7). */
export const toDepth7 = (list: readonly MoveFlag[], report5: readonly PracticalPosition[]): MoveFlag[] => list.filter((f) => {
  const r = practicalRead(f, report5);
  return r !== undefined && r.gap < CLOSE_POINTS;
});

export type Reading = 'KEEP' | 'CLOSE' | 'CHANGE?' | 'ASK' | 'MARK' | 'NOT RUN';

export interface MoveRow extends MoveFlag {
  p5?: PracticalRead;
  p7?: PracticalRead;
  /** ChessDB at the position: its best (san '') and each candidate, with how deep its score is. */
  chessdb?: DepthRow[];
  reading: Reading;
  why: string;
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
    return { ...f, ...(p5 ? { p5 } : {}), ...(p7 ? { p7 } : {}), ...(cdb ? { chessdb: cdb } : {}), ...reading(f, p5, p7) };
  });
}

export const flagKey = key;

const ORDER: Reading[] = ['CHANGE?', 'ASK', 'CLOSE', 'NOT RUN', 'KEEP', 'MARK'];

/** How many rows read each way, in the table's order. */
export function readingCounts(rows: readonly MoveRow[]): string {
  return ORDER.map((r) => [r, rows.filter((x) => x.reading === r).length] as const).filter(([, n]) => n > 0).map(([r, n]) => `${n} ${r}`).join(', ') || 'nothing flagged';
}

const pr = (x?: PracticalRead) => (x ? `${x.ours.toFixed(1)} vs ${x.other} ${x.otherValue.toFixed(1)} (${x.gap >= 0 ? '+' : ''}${x.gap.toFixed(1)}; games ${x.oursGames ?? '?'} / ${x.otherGames ?? '?'})` : '-');

/** The table as text: the rows that want a judgement first (CHANGE?, ASK, CLOSE), every number under each. */
export function movesText(rows: readonly MoveRow[], head: { chapter: string; moves: number; settings: string[] }): string {
  const out = [`Pass 1, the moves: ${head.chapter}. ${head.moves} move(s) of ours screened; ${rows.length} flagged: ${readingCounts(rows)}.`, ...head.settings, ''];
  const sorted = [...rows].sort((a, b) => ORDER.indexOf(a.reading) - ORDER.indexOf(b.reading));
  for (const r of sorted) {
    out.push(`${r.reading.padEnd(7)} | ${full(r)}${r.where === 'comment' ? `  (in the comment on ${r.comment})` : ''}`);
    out.push(`        flagged: ${r.sources.map((s) => `${s.kind} ${s.text}`).join('; ')}`);
    if (r.others.length) out.push(`        Practical: depth 5 ${pr(r.p5)}; depth 7 ${pr(r.p7)}`);
    for (const c of r.chessdb ?? []) out.push(`        ${depthText(c)}`);
    if (r.system) out.push(`        system: ${r.system.system ? `the system move is ${r.system.system}` : 'no system move stands out'} (${r.system.candidates.map((c) => `${c.san} ${c.neighbours} of ${r.system!.of}${c.transposes ? `, transposes to ${c.transposes}` : ''}`).join('; ')})`);
    out.push(`        reach: ${r.reach === undefined ? 'not known' : oneIn(r.reach)}${r.his ? `; ${r.his.toUpperCase()}` : ''}`);
    out.push(`        reading: ${r.why}`);
  }
  if (!rows.length) out.push('Nothing flagged: every move of ours holds against the screen, ChessDB and the comment lines.');
  return out.join('\n');
}

const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();

/** The same as one markdown table, for the batch's folder. */
export function movesMarkdown(rows: readonly MoveRow[], head: { chapter: string; moves: number; settings: string[] }): string {
  const sorted = [...rows].sort((a, b) => ORDER.indexOf(a.reading) - ORDER.indexOf(b.reading));
  const out = [`# Pass 1, the moves: ${head.chapter}`, '', `${head.moves} move(s) of ours screened; ${rows.length} flagged: ${readingCounts(rows)}.`, '', ...head.settings.map((s) => `- ${s}`), '', '| Reading | Line, our move | Flagged by | Practical d5 | Practical d7 | ChessDB | System move | Reach | Why |', '|---|---|---|---|---|---|---|---|---|'];
  for (const r of sorted) {
    const cdb = (r.chessdb ?? []).map((c) => `${c.san || 'best'} ${c.cp === undefined ? '?' : (c.cp / 100).toFixed(2)}${c.shallow ? ' SHALLOW' : ''}`).join(', ');
    out.push(`| ${r.reading} | ${cell(`${r.line ? r.line.replace(/(\S+)$/, '**$1**') : `${r.before} **${r.ours}**`}${r.where === 'comment' ? ` (comment on ${r.comment})` : ''}`)} | ${cell(r.sources.map((s) => `${s.kind} ${s.text}`).join('; '))} | ${cell(pr(r.p5))} | ${cell(pr(r.p7))} | ${cell(cdb || '-')} | ${cell(r.system?.system ?? '-')} | ${r.reach === undefined ? '?' : oneIn(r.reach)} | ${cell(`${r.his ? `${r.his}. ` : ''}${r.why}`)} |`);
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
