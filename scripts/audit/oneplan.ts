// One plan or many (PLAN.md §5.314; the owner, 2026-12-22: "It can also be a good idea to end a variation when the opponent
// has many plausible moves but we can respond to most with a similar plan"). At a place where a line ends or could end: the
// opponent's likely replies with their likelihood, our best answer to each, how many of them one move of ours answers, and
// the replies the chapter has no answer to.
//
// Facts for a session to weigh, never a verdict: nothing here says where a line should end, and no command that cuts, keeps or
// grows reads it. The two measures are counted apart and never added up: Practical over the moves of one search, Stockfish at a
// fixed node count. A value Practical marks as not to be read (UNVALUED) is never shown as a number: two reports of 2026-12-22
// quoted such values as real ones.
//
// "Answers" is a description with its number beside it: within `ANSWERS_PRACTICAL` points of the best row read (the "close" of
// rules.md section 2), or giving up `ANSWERS_WIN` win% or less against the engine's best (under the app's first band, where a
// move carries no mark). "One move" is one move by its name: two moves that carry one plan in another order count as two, so
// the smallest set of moves that answers all is said beside it.
// Pure: positions, games' weights and numbers in, findings and text out.
import type { Position } from 'chessops/chess';
import { makeSan, parseSan } from 'chessops/san';
import { UNLIKELY, weightText, type Weight, type Weights } from './clickables.ts';
import { readable, type PracticalSearch } from './practicalread.ts';
import { SAME_GAP } from './siblings.ts';

/** A move of ours within this many Practical points of the best row read answers the reply. */
export const ANSWERS_PRACTICAL = SAME_GAP;
/** A move of ours that gives up this many win% or less at Stockfish answers the reply. */
export const ANSWERS_WIN = 5;
/** A reply from this likelihood is likely (his "for a <5% likely", rules.md section 4). */
export const LIKELY = UNLIKELY;
/** How many moves of ours are tried against every reply. */
export const MOVES_TRIED = 8;

const bare = (s: string) => s.replace(/[+#!?]/g, '');
const same = (a: string, b: string) => bare(a) === bare(b);

export type Measure = 'Practical' | 'Stockfish';

/** How the chapter answers a reply today. */
export interface Stands {
  kind: 'drilled' | 'comment' | 'sentence' | 'another order' | 'none';
  /** Our answer(s): more than one where the reply is met with a choice. */
  ours: string[];
  /** The line of the study the position stands on, for `another order`. */
  where?: string;
}

/** One move of ours at Stockfish: from our side. */
export interface EngineRow {
  san: string;
  /** Centipawns, from our side. */
  cp: number;
  /** What it gives up against the engine's best, in win%. */
  loss: number;
}

/** The engine's first moves at a position of ours, by what each gives up. */
export interface Choice {
  within: number;
  of: number;
  /** What the second move gives up against the first, in win%; absent with one legal move. */
  second?: number;
}

/** One move of ours by the difficulty measure (difficulty.ts): the chance to find it, what the natural wrong moves cost. */
export interface ToPlay {
  san: string;
  pFind: number;
  expLoss: number;
  cls: string;
}

export interface PlanReply {
  san: string;
  /** The line to and with the reply, from move 1. */
  line: string;
  /** The position after it, our move next. */
  pos: Position;
  weight: Weight;
  stands: Stands;
  /** The search read for it (`searchesAt`), when a report has one. */
  practical?: PracticalSearch;
  /** Stockfish's rows, the best first; every move tried is among them once asked. */
  engine?: EngineRow[];
  /** How sharp the position is at Stockfish: of its first `of` moves, how many give up `ANSWERS_WIN` win% or less, and what the second gives up. */
  choice?: Choice;
  /** Our answer there (the chapter's, else the best by Practical, else by Stockfish) by the audit's measure of difficulty. */
  toPlay?: ToPlay;
  /** Our moves' own results in the games after it. */
  games?: { san: string; score: number; games: number }[];
}

/** The replies to list: the likely ones, and what the chapter shows or drills whatever its likelihood; and what is left. */
export function likelyReplies(w: Weights | undefined, shown: readonly string[], min = LIKELY): { list: Weight[]; rest: { moves: number; share: number } } {
  const all = w?.moves ?? [];
  const list = all.filter((m) => m.share >= min || shown.some((s) => same(s, m.san)));
  for (const s of shown) if (!list.some((m) => same(m.san, s))) list.push({ san: s, share: 0, games: 0 });
  const rest = all.filter((m) => !list.some((x) => same(x.san, m.san)));
  return { list, rest: { moves: rest.length, share: rest.reduce((a, m) => a + m.share, 0) } };
}

/** Practical's best row for a reply: read rows only, and only where there are two to compare. */
export function practicalBest(s: PracticalSearch | undefined): { san: string; value: number } | undefined {
  const rows = (s?.rows ?? []).filter(readable);
  if (rows.length < 2) return undefined;
  const best = rows.reduce((a, b) => (b.value! > a.value! ? b : a));
  return { san: best.san, value: best.value! };
}

export const engineBest = (r: Pick<PlanReply, 'engine'>): EngineRow | undefined => r.engine?.[0];

/**
 * The moves of ours to try against every reply: the best answers to each by either measure and the chapter's own, those that
 * serve the likelier replies first, at most `MOVES_TRIED`.
 */
export function movesToTry(replies: readonly PlanReply[], max = MOVES_TRIED): string[] {
  const score = new Map<string, { san: string; n: number; share: number }>();
  for (const r of replies) {
    const own = [...r.stands.ours, practicalBest(r.practical)?.san, engineBest(r)?.san].filter((x): x is string => x !== undefined);
    for (const san of new Set(own.map(bare))) {
      const at = score.get(san) ?? { san, n: 0, share: 0 };
      score.set(san, { san, n: at.n + 1, share: at.share + r.weight.share });
    }
  }
  return [...score.values()].sort((a, b) => b.share - a.share || b.n - a.n).slice(0, max).map((x) => x.san);
}

/**
 * A move of ours by its name at another position, as the board writes it there; undefined where it is not that move: not
 * legal, or a capture by name with nothing to take (13. Bxe5 is no answer where 13. Be5 is only a step).
 */
export function moveThere(pos: Position, san: string): string | undefined {
  const m = parseSan(pos, san);
  if (!m) return undefined;
  const written = makeSan(pos, m);
  return written.includes('x') === san.includes('x') ? written : undefined;
}

export type Answer =
  | { state: 'answers'; text: string }
  | { state: 'short'; text: string }
  | { state: 'illegal' }
  | { state: 'not measured'; text: string };

/** The engine's first moves as a `Choice`; `rows` the best first. */
export function choiceOf(rows: readonly EngineRow[]): Choice | undefined {
  if (!rows.length) return undefined;
  return { within: rows.filter((r) => r.loss <= ANSWERS_WIN).length, of: rows.length, ...(rows[1] ? { second: rows[1].loss } : {}) };
}

/** Whether `move` answers the reply by one measure, with its number. */
export function answers(r: PlanReply, move: string, by: Measure): Answer {
  const there = moveThere(r.pos, move);
  if (!there) return { state: 'illegal' };
  if (by === 'Practical') {
    const row = r.practical?.rows.find((c) => same(c.san, there));
    if (row && !readable(row)) return { state: 'not measured', text: unreadText(row) };
    const best = practicalBest(r.practical);
    if (!row || !best) return { state: 'not measured', text: !r.practical ? 'no report' : !row ? 'not asked there' : 'no second row to compare' };
    const behind = best.value - row.value!;
    return behind <= ANSWERS_PRACTICAL ? { state: 'answers', text: row.value!.toFixed(1) } : { state: 'short', text: `${row.value!.toFixed(1)}, ${best.san} ${best.value.toFixed(1)}` };
  }
  const row = r.engine?.find((c) => same(c.san, there));
  const best = engineBest(r);
  if (!row || !best) return { state: 'not measured', text: 'not asked' };
  return row.loss <= ANSWERS_WIN ? { state: 'answers', text: pawnsOf(row.cp) } : { state: 'short', text: `${pawnsOf(row.cp)}, ${best.san} ${pawnsOf(best.cp)}` };
}

/** A row Practical has no value to read for, in words, never with its number. */
export function unreadText(c: { unvalued?: number; reason?: string; state?: string; value?: number }): string {
  if ((c.unvalued ?? 0) > 0 && typeof c.value === 'number') return `UNVALUED ${Math.round(100 * c.unvalued!)}%, not to be read`;
  return `no value${c.reason ? ` (${c.reason})` : ''}`;
}

/** Centipawns from our side as pawns: "+1.02", "mate in 5" ("mated in 5" when it is ours that falls). */
export function pawnsOf(cp: number): string {
  if (Math.abs(cp) >= 9000) return `${cp > 0 ? 'mate' : 'mated'} in ${10000 - Math.abs(cp)}`;
  return `${cp > 0 ? '+' : cp < 0 ? '-' : ''}${(Math.abs(cp) / 100).toFixed(2)}`;
}

export interface MoveCount {
  move: string;
  answers: { san: string; share: number; text: string }[];
  short: { san: string; text: string }[];
  illegal: string[];
  notMeasured: { san: string; text: string }[];
  /** The likelihood of the replies it answers, added up. */
  share: number;
}

export interface PlanCount {
  by: Measure;
  /** The replies this measure can be read for. */
  measured: string[];
  /** The replies with nothing to read, each with why. */
  unread: { san: string; text: string }[];
  /** Every move tried, the one that answers the most replies first. */
  moves: MoveCount[];
  /** The fewest moves that answer every measured reply between them, when three or fewer do. */
  cover?: string[];
}

/** Why a reply has no best by a measure. */
function unreadReply(r: PlanReply, by: Measure): string | undefined {
  if (by === 'Stockfish') return r.engine?.length ? undefined : 'not asked';
  if (practicalBest(r.practical)) return undefined;
  if (!r.practical) return 'no report has the position';
  const read = r.practical.rows.filter(readable);
  const un = r.practical.rows.filter((c) => !readable(c));
  if (read.length === 1) return `only ${read[0]!.san} to read there${un.length ? ` (${un.map((c) => `${c.san}: ${unreadText(c)}`).join('; ')})` : ''}, nothing to compare it with`;
  return un.map((c) => `${c.san}: ${unreadText(c)}`).join('; ') || 'no row';
}

/** The count of one measure over the replies. */
export function planCount(replies: readonly PlanReply[], moves: readonly string[], by: Measure): PlanCount {
  const unread = replies.flatMap((r) => {
    const why = unreadReply(r, by);
    return why ? [{ san: r.san, text: why }] : [];
  });
  const read = replies.filter((r) => !unread.some((u) => u.san === r.san));
  const counts = moves.map((move): MoveCount => {
    const c: MoveCount = { move, answers: [], short: [], illegal: [], notMeasured: [], share: 0 };
    for (const r of read) {
      const a = answers(r, move, by);
      if (a.state === 'answers') {
        c.answers.push({ san: r.san, share: r.weight.share, text: a.text });
        c.share += r.weight.share;
      } else if (a.state === 'short') c.short.push({ san: r.san, text: a.text });
      else if (a.state === 'illegal') c.illegal.push(r.san);
      else c.notMeasured.push({ san: r.san, text: a.text });
    }
    return c;
  }).sort((a, b) => b.answers.length - a.answers.length || b.share - a.share);
  const cover = fewest(counts, read.map((r) => r.san));
  return { by, measured: read.map((r) => r.san), unread, moves: counts, ...(cover ? { cover } : {}) };
}

/** The fewest moves (three at most) that answer every reply of `of` between them; on a tie, those that answer the most play. */
function fewest(counts: readonly MoveCount[], of: readonly string[]): string[] | undefined {
  if (!of.length) return undefined;
  const has = counts.map((c) => new Set(c.answers.map((a) => a.san)));
  const all = (ix: readonly number[]) => of.every((s) => ix.some((i) => has[i]!.has(s)));
  for (const size of [1, 2, 3]) {
    const found: number[][] = [];
    const pick = (from: number, ix: number[]) => {
      if (ix.length === size) {
        if (all(ix)) found.push(ix);
        return;
      }
      for (let i = from; i < counts.length; i++) pick(i + 1, [...ix, i]);
    };
    pick(0, []);
    if (found.length) {
      const share = (ix: number[]) => ix.reduce((a, i) => a + counts[i]!.share, 0);
      return found.sort((a, b) => share(b) - share(a))[0]!.map((i) => counts[i]!.move);
    }
  }
  return undefined;
}

export interface OnePlan {
  /** The place, from move 1. */
  line: string;
  weights?: Weights;
  replies: PlanReply[];
  rest: { moves: number; share: number };
  counts: PlanCount[];
  /** The likely replies with no answer of ours in the chapter, the likeliest first. */
  unanswered: { san: string; share: number }[];
}

export function onePlan(o: { line: string; weights?: Weights; replies: PlanReply[]; rest: { moves: number; share: number }; measures?: readonly Measure[] }): OnePlan {
  const moves = movesToTry(o.replies);
  return {
    line: o.line,
    ...(o.weights ? { weights: o.weights } : {}),
    replies: o.replies,
    rest: o.rest,
    counts: (o.measures ?? ['Practical', 'Stockfish']).map((by) => planCount(o.replies, moves, by)),
    unanswered: o.replies.filter((r) => r.stands.kind === 'none' && r.weight.share >= LIKELY).map((r) => ({ san: r.san, share: r.weight.share })),
  };
}

/* ------------------------------------------------------------------ text */

/** A move with its number at a ply: "8... Nc6", "9. g5". */
export function numbered(pos: Position, san: string): string {
  return `${pos.fullmoves}${pos.turn === 'white' ? '.' : '...'} ${san}`;
}
/** A reply named by its own number (its position is the one after it). */
export function replyText(r: Pick<PlanReply, 'pos' | 'san'>): string {
  return r.pos.turn === 'white' ? `${r.pos.fullmoves - 1}... ${r.san}` : `${r.pos.fullmoves}. ${r.san}`;
}
/** A move of ours after a reply, as written there (its check sign, its number). */
const oursText = (r: PlanReply, san: string): string => {
  const m = parseSan(r.pos, san);
  return numbered(r.pos, m ? makeSan(r.pos, m) : san);
};

/** Which run a value comes from: "d5, local index, 2026-12-18". */
export const searchWords = (s: Pick<PracticalSearch, 'depth' | 'source' | 'at'>): string => `d${s.depth}, ${s.source.startsWith('local') ? 'local index' : 'Lichess'}${s.at ? `, ${s.at.slice(0, 10)}` : ''}`;

const standsText = (r: PlanReply): string => {
  const s = r.stands;
  const ours = s.ours.map((m) => oursText(r, m)).join(' or ');
  switch (s.kind) {
    case 'drilled':
      return `drilled: ${ours}`;
    case 'comment':
      return `a clickable line: ${ours}`;
    case 'sentence':
      return `a sentence: ${ours}`;
    case 'another order':
      return `answered by another move order: ${ours}, at ${s.where}`;
    case 'none':
      return s.ours.length ? ours : 'NO ANSWER in the chapter';
  }
};

/** How many of the engine's first moves hold, in words: an only move is said to be one. */
export const choiceText = (c: Choice): string => (c.of <= 1 ? 'one legal move' : `${c.within} of the engine's first ${c.of} moves within ${ANSWERS_WIN} win% of the best${c.within === 1 ? ` (an only move: the second gives up ${c.second!.toFixed(1)})` : ''}`);
export const toPlayText = (t: Pick<ToPlay, 'pFind' | 'expLoss' | 'cls'>): string => `found by ${pct(t.pFind)}, the natural wrong moves cost ${t.expLoss.toFixed(1)} win% (${t.cls})`;

const THREE = 3;
const pct = (x: number) => `${Math.round(100 * x)}%`;

/** One reply's block: likelihood, the chapter's answer, the best answers by each measure. */
export function replyBlock(r: PlanReply, w: Weights | undefined, reports = true): string[] {
  const out = [`  ${replyText(r)}  ${w ? weightText(w, r.weight) : 'likelihood not known'}  ${standsText(r)}`];
  const s = r.practical;
  if (s) {
    const read = s.rows.filter(readable).sort((a, b) => b.value! - a.value!);
    const un = s.rows.filter((c) => !readable(c));
    const own = r.stands.ours;
    const shown = read.filter((c, i) => i < THREE || own.some((m) => same(m, c.san)));
    out.push(`      Practical (${searchWords(s)}${s.panel ? '' : '; only named moves were asked'}): ${[...shown.map((c) => `${oursText(r, c.san)} ${c.value!.toFixed(1)}`), ...un.map((c) => `${oursText(r, c.san)} ${unreadText(c)}`)].join('; ') || 'no row'}`);
  } else if (reports) out.push('      Practical: no report has the position');
  if (r.engine?.length) {
    const own = r.stands.ours;
    const shown = r.engine.filter((c, i) => i < THREE || own.some((m) => same(m, c.san)));
    out.push(`      Stockfish: ${shown.map((c) => `${oursText(r, c.san)} ${pawnsOf(c.cp)}${c.loss >= 0.5 ? ` (-${c.loss.toFixed(0)} win%)` : ''}`).join('; ')}`);
  }
  if (r.choice || r.toPlay) out.push(`      to play it: ${[...(r.choice ? [choiceText(r.choice)] : []), ...(r.toPlay ? [`${oursText(r, r.toPlay.san)} ${toPlayText(r.toPlay)}`] : [])].join('; ')}`);
  if (r.games?.length) out.push(`      the games: ${r.games.slice(0, THREE).map((g) => `${oursText(r, g.san)} ${g.score.toFixed(1)}% on ${g.games.toLocaleString('en')}${g.games < 20 ? ' THIN' : ''}`).join('; ')}`);
  return out;
}

const listWords = (xs: readonly string[]) => xs.join(', ');

/** The replies with nothing to read, those with one reason together. */
function unreadWords(c: PlanCount, name: (san: string) => string): string {
  const by = new Map<string, string[]>();
  for (const u of c.unread) by.set(u.text, [...(by.get(u.text) ?? []), name(u.san)]);
  return [...by].map(([why, names]) => `${names.join(', ')} (${why})`).join('; ');
}

export function countText(c: PlanCount, replies: readonly PlanReply[]): string[] {
  const name = (san: string) => replyText(replies.find((r) => r.san === san)!);
  const n = replies.length;
  if (!c.measured.length) return [`  By ${c.by}: nothing to read against any of the ${n} replies (${replies.some((r) => (c.by === 'Practical' ? r.practical : r.engine)) ? unreadWords(c, name) : c.by === 'Practical' ? 'no report has one of the positions; --ask asks them' : 'not asked'}).`];
  const out = [`  By ${c.by}, ${c.measured.length} of the ${n} replies read:`];
  for (const m of c.moves.filter((x) => x.answers.length).slice(0, 4)) {
    const parts = [
      `answers ${m.answers.length} of ${c.measured.length} (${pct(m.share)} of Black's play): ${listWords(m.answers.map((a) => name(a.san)))}`.replace("Black's", replies[0]!.pos.turn === 'white' ? "Black's" : "White's"),
      ...(m.short.length ? [`falls short against ${m.short.map((a) => `${name(a.san)} (${a.text})`).join(', ')}`] : []),
      ...(m.illegal.length ? [`not possible after ${listWords(m.illegal.map(name))}`] : []),
      ...(m.notMeasured.length ? [`not measured against ${m.notMeasured.map((a) => `${name(a.san)} (${a.text})`).join(', ')}`] : []),
    ];
    out.push(`    ${m.move} ${parts.join('; ')}`);
  }
  if (!c.moves.some((x) => x.answers.length)) out.push('    no move tried answers any of them');
  out.push(c.cover ? `    fewest moves that answer all ${c.measured.length}: ${c.cover.length} (${c.cover.join(', ')})` : `    no three of the moves tried answer all ${c.measured.length} between them`);
  if (c.unread.length) out.push(`    not read: ${unreadWords(c, name)}`);
  return out;
}

export function onePlanText(p: OnePlan): string {
  if (!p.replies.length) return '  No likely reply is known here.';
  const black = p.replies[0]!.pos.turn === 'white' ? 'Black' : 'White';
  return [
    // With no report at any of them, the count below says so once.
    ...p.replies.flatMap((r) => replyBlock(r, p.weights, p.replies.some((x) => x.practical))),
    ...(p.rest.moves ? [`  the rest: ${p.rest.moves} move(s), ${pct(p.rest.share)} of ${black}'s play together, each under ${pct(LIKELY)}`] : []),
    ...p.counts.flatMap((c) => countText(c, p.replies)),
    p.unanswered.length ? `  Likely replies the chapter does not answer: ${p.unanswered.map((u) => `${replyText(p.replies.find((r) => r.san === u.san)!)} (${pct(u.share)})`).join(', ')}` : '  Every likely reply has an answer in the chapter.',
  ].join('\n');
}

/** What the words mean, once at the head of a report. */
export const ONE_PLAN_WORDS = `One plan or many: the replies of ${pct(LIKELY)} or more, and those the chapter shows, with their likelihood as the explorer panel weighs a reply (the games from 100 at the position, the games with Maia from 10, Maia alone under 10). A move of ours "answers" a reply when it is within ${ANSWERS_PRACTICAL} points of the best row Practical can be read for in one search, or gives up ${ANSWERS_WIN} win% or less at Stockfish; the two are counted apart. A move is counted by its name, so one plan played in two orders counts as two moves. UNVALUED: Practical says its value is not to be read, so no number is given.`;
