// The end card (PLAN.md §5.314): everything rules.md section 3 weighs for one line end, in one view. The owner, 2026-12-22:
// "I think that "where to end" a line is a decision that needs to consider many factors that can't be put in a script as hard
// coded rules": rarity, the evaluation, sharpness, how hard the moves after it are, familiar ideas from other branches, and
// whether one plan answers most of what the opponent plays there.
//
// It gives facts and never a verdict: no score, no rank, no word on where to end. `judge` and `grow` do not read it. A number
// that is not known says so, and a value Practical marks as not to be read (UNVALUED) is never shown as a number.
// Pure: positions and numbers in, facts and text out; audit.ts `endcard` gathers them.
import { makeSquare } from 'chessops';
import type { Position } from 'chessops/chess';
import { makeSan, parseSan } from 'chessops/san';
import { isNormal, type NormalMove } from 'chessops/types';
import { positionKeyOf } from '../../src/core/chess/positionKey.ts';
import { chapterRef } from '../../src/core/repertoire/lines.ts';
import type { Chapter } from '../../src/core/study/model.ts';
import { captureGain, passTurn } from '../../src/core/chess/vision.ts';
import { THIN_GAMES } from './compare.ts';
import type { Cost } from './cost.ts';
import { eloText, type EloRead } from './equalelo.ts';
import { oneIn } from './inventory.ts';
import type { MissRow } from './misses.ts';
import { ANSWERS_WIN, choiceText, ONE_PLAN_WORDS, onePlanText, pawnsOf, practicalBest, replyText, searchWords, toPlayText, unreadText, type Choice, type OnePlan, type ToPlay } from './oneplan.ts';
import { readable, type PracticalSearch } from './practicalread.ts';
import { castledWing, comingAt, contactsAt, contactText } from './storms.ts';
import { chapterName, lineOf, visits, type Colour } from './study.ts';

const bare = (s: string) => s.replace(/[+#!?]/g, '');
const other = (c: Colour): Colour => (c === 'white' ? 'black' : 'white');
const pct = (x: number) => (x > 0 && x < 0.01 ? 'under 1%' : `${Math.round(100 * x)}%`);

/* ------------------------------------------------------------------ is the position settled? */

export interface Settled {
  /** The opponent is in check. */
  check: boolean;
  /** Our last move took something. */
  captured: boolean;
  /** The opponent's captures that lose nothing (the gain in points, by exchange on the square). */
  theirs: { san: string; gain: number }[];
  /** What we would win by a capture if it were our move again. */
  ours: { san: string; gain: number }[];
  /** A pawn storm on our castled wing (storms.ts). */
  contact?: string;
  coming: string[];
  castled: 'king' | 'queen' | undefined;
}

function captures(pos: Position, min: number): { san: string; gain: number }[] {
  const out: { san: string; gain: number }[] = [];
  for (const [from, dests] of pos.allDests()) for (const to of dests) {
    const move: NormalMove = { from, to };
    const theirs = pos.board[pos.turn === 'white' ? 'black' : 'white'].has(to);
    const enPassant = to === pos.epSquare && pos.board.getRole(from) === 'pawn';
    if (!theirs && !enPassant) continue;
    const promotes = pos.board.getRole(from) === 'pawn' && (to < 8 || to >= 56);
    const played: NormalMove = promotes ? { ...move, promotion: 'queen' } : move;
    const gain = captureGain(pos, played);
    if (gain >= min) out.push({ san: makeSan(pos, played), gain });
  }
  return out.sort((a, b) => b.gain - a.gain || a.san.localeCompare(b.san));
}

/** What is still open at the end, from the board alone: `before` the position before our last move, `after` the end. */
export function settledAt(before: Position, san: string, after: Position, side: Colour): Settled {
  const m = parseSan(before, san);
  const passed = passTurn(after);
  const contact = contactsAt(after, side);
  return {
    check: after.isCheck(),
    captured: /x/.test(m && isNormal(m) ? makeSan(before, m) : san),
    theirs: captures(after, 0),
    ours: passed ? captures(passed, 1) : [],
    ...(contact.length ? { contact: contactText(contact, side) } : {}),
    coming: comingAt(after, side).map((c) => `${c.pawn}-${c.to}`),
    castled: castledWing(after, side),
  };
}

/* ------------------------------------------------------------------ familiar ideas */

/** One drilled answer of ours: the reply it meets, and where. */
export interface DrilledAnswer {
  reply: string;
  ours: string;
  key: string;
  before: Position;
  chapter: Chapter;
  path: readonly string[];
}

/** Every drilled move of ours that answers a move of the opponent's, once a position and answer. */
export function drilledAnswers(chapters: readonly Chapter[]): DrilledAnswer[] {
  const out: DrilledAnswer[] = [];
  const seen = new Set<string>();
  for (const c of chapters) for (const v of visits(c)) {
    if (!v.ours || v.path.length < 2) continue;
    const key = positionKeyOf(v.before);
    const id = `${key}|${bare(v.node.san)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ reply: v.path.at(-2)!, ours: v.node.san, key, before: v.before, chapter: c, path: v.path });
  }
  return out;
}

/** The squares on which two positions differ. */
export function squaresApart(a: Position, b: Position): number {
  let n = 0;
  for (let sq = 0; sq < 64; sq++) {
    const x = a.board.get(sq);
    const y = b.board.get(sq);
    if (x?.role !== y?.role || x?.color !== y?.color) n++;
  }
  return n;
}

export interface Familiar {
  /** The reply with its number: "8... Be7". */
  name: string;
  reply: string;
  ours: string;
  /** Drilled positions elsewhere where the same reply is met by the same move, and by another. */
  same: number;
  otherwise: { ours: string; n: number }[];
  /** The most alike of `same`: its line and the squares apart. */
  nearest?: { line: string; apart: number };
}

/** Where the study drills the same answer to the same reply elsewhere: `pos` the position after the reply. */
export function familiarAt(drilled: readonly DrilledAnswer[], name: string, reply: string, ours: string, pos: Position, from?: Chapter): Familiar {
  const key = positionKeyOf(pos);
  const met = drilled.filter((d) => d.key !== key && bare(d.reply) === bare(reply));
  const same = met.filter((d) => bare(d.ours) === bare(ours));
  const by = new Map<string, number>();
  for (const d of met) if (bare(d.ours) !== bare(ours)) by.set(bare(d.ours), (by.get(bare(d.ours)) ?? 0) + 1);
  const near = same.map((d) => ({ d, apart: squaresApart(d.before, pos) })).sort((a, b) => a.apart - b.apart || a.d.path.length - b.d.path.length)[0];
  return {
    name,
    reply,
    ours,
    same: same.length,
    otherwise: [...by].map(([san, n]) => ({ ours: san, n })).sort((a, b) => b.n - a.n),
    ...(near ? { nearest: { line: `${lineOf(near.d.chapter, near.d.path)}${from && near.d.chapter.id !== from.id ? ` ${chapterRef(chapterName(near.d.chapter))}` : ''}`, apart: near.apart } } : {}),
  };
}

/* ------------------------------------------------------------------ the card */

/** One of our last moves on the way to the end, the end's own last. */
export interface EndStep {
  /** "8. h4". */
  move: string;
  /** Our side's score in the games after it, and how many. */
  score?: number;
  games?: number;
  equal?: EloRead;
  /** The search read for it, and the row of our move in it. */
  practical?: PracticalSearch;
  san: string;
  /** Stockfish: our score after it, what it gives up, the best move there. */
  cp?: number;
  loss?: number;
  best?: string;
  bestCp?: number;
  choice?: Choice;
  /** Points the opponent can win on the board after it (sacrifice.ts), when any. */
  gaveUp: number;
  toPlay?: ToPlay;
  /** The training record of its card. */
  training?: Pick<MissRow, 'reviews' | 'missed' | 'lapses' | 'recent' | 'lastMiss' | 'instead'>;
  /** The idea deck's card at the position. */
  deck?: string;
}

export interface EndCard {
  line: string;
  side: Colour;
  /** drilled: an end of a drilled line; within: a drilled line goes on below it; comment; not in the study. */
  stands: 'a drilled line ends here' | 'drilled, and goes on' | "in a comment's clickable line" | 'NOT IN THE STUDY';
  /** Whose the last move is, what he decided on it, and what else holds for the line (a choice, paused, untouched). */
  notes: string[];
  reach: number;
  /** The likelihood of the opponent's last move at its position (games' share). */
  lastReply?: { san: string; share: number; games: number };
  steps: EndStep[];
  /** Stockfish at the end: our score, and its line. */
  engine?: { cp: number; line: string };
  /** What the study shows after the end: each line's end, and our score there. */
  after: { line: string; from: 'drilled' | 'comment'; cp?: number; score?: number; games?: number }[];
  plan: OnePlan;
  familiar: Familiar[];
  /** The opponent's last move beside its alternatives: our answer to each. */
  beside: { reply: string; ours: string }[];
  deckAfter: { reply: string; card: string }[];
  settled: Settled;
  cost: Pick<Cost, 'counts'> | undefined;
  /** Going on: a move of ours against each likely reply not drilled yet; `joins`: the drilled line its position is on. */
  going: { reply: string; share: number; ours?: string; joins?: string; reach: number }[];
  evidence: string[];
}

const scoreWords = (score: number | undefined, games: number | undefined): string => (score === undefined || !games ? 'no games' : `${score.toFixed(1)}% on ${games.toLocaleString('en')}${games < THIN_GAMES ? ' THIN' : ''}`);

/** Our move's row in a search, against the best of the others; a value not to be read is said to be that. */
export function practicalWords(s: PracticalSearch | undefined, san: string): string {
  if (!s) return 'no report';
  const row = s.rows.find((c) => bare(c.san) === bare(san));
  if (!row) return 'not asked';
  const prep = row.prepScore !== undefined && readable(row) ? `, prepared ${(100 * row.prepScore).toFixed(1)}%` : '';
  const best = practicalBest({ ...s, rows: s.rows.filter((c) => c !== row).concat(row) });
  const others = s.rows.filter((c) => c !== row && readable(c)).sort((a, b) => b.value! - a.value!);
  const un = s.rows.filter((c) => c !== row && !readable(c));
  const beside = [...others.slice(0, 2).map((c) => `${c.san} ${c.value!.toFixed(1)}`), ...un.map((c) => `${c.san} ${unreadText(c)}`)];
  const own = readable(row) ? `${row.value!.toFixed(1)}${best && bare(best.san) === bare(san) ? ' (the best row read)' : ''}` : unreadText(row);
  return `${own}${prep}${beside.length ? `; beside it ${beside.join(', ')}` : '; asked alone'} (${searchWords(s)})`;
}

const cdbOf = (s: PracticalSearch | undefined, san: string): number | undefined => s?.rows.find((c) => bare(c.san) === bare(san))?.cdb;

/** ChessDB's eval (from White's side, a mate as ±(30000 − plies)) from ours. */
function cdbWords(cp: number, side: Colour): string {
  const own = side === 'white' ? cp : -cp;
  return Math.abs(own) >= 29000 ? pawnsOf(Math.sign(own) * (10000 - Math.ceil((30000 - Math.abs(own)) / 2))) : pawnsOf(own);
}

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

function stepText(s: EndStep, side: Colour): string[] {
  const cdb = cdbOf(s.practical, s.san);
  return [
    `  ${s.move}`,
    `      the games: ${scoreWords(s.score, s.games)}${s.equal ? `; ${eloText(s.equal)}` : ''}`,
    `      Practical: ${practicalWords(s.practical, s.san)}${cdb !== undefined ? `; ChessDB ${cdbWords(cdb, side)}` : ''}`,
    ...(s.cp !== undefined ? [`      Stockfish: ${pawnsOf(s.cp)}${s.best && bare(s.best) !== bare(s.san) ? `, ${s.best} ${pawnsOf(s.bestCp!)} (ours gives up ${s.loss!.toFixed(1)} win%)` : ', its first move'}`] : []),
  ];
}

const hardText = (s: EndStep): string => {
  const parts = [
    ...(s.choice ? [`${choiceText(s.choice)}${s.loss !== undefined && s.loss > ANSWERS_WIN ? `, ours not among them` : ''}`] : []),
    ...(s.toPlay ? [toPlayText(s.toPlay)] : []),
    ...(s.gaveUp > 0 ? [`it leaves ${s.gaveUp} point(s) to be taken on the board`] : []),
  ];
  return `  ${s.move}  ${parts.join('; ') || 'not measured'}`;
};

const trainingText = (s: EndStep): string => {
  const t = s.training;
  const deck = s.deck ? `; idea deck: ${s.deck}` : '';
  if (!t) return `  ${s.move}  no review yet${deck}`;
  return `  ${s.move}  missed ${t.missed} of ${t.reviews} review(s)${t.lapses ? `, ${t.lapses} after it was known` : ''}, last grades ${t.recent}${t.lastMiss ? `, last miss ${day(t.lastMiss)}` : ''}${t.instead.length ? `, played instead ${t.instead.slice(0, 3).map((x) => `${x.san} (${x.n})`).join(', ')}` : ''}${deck}`;
};

function settledText(s: Settled, side: Colour): string[] {
  const them = side === 'white' ? 'Black' : 'White';
  const gain = (x: { san: string; gain: number }) => `${x.san} (${x.gain > 0 ? `wins ${x.gain}` : 'an even trade'})`;
  return [
    `  ${them} ${s.check ? 'is in check' : 'is not in check'}; our last move ${s.captured ? 'took something' : 'took nothing'}; our king ${s.castled ? `is castled (${s.castled}side)` : 'is not castled'}`,
    `  ${them}'s captures that lose nothing: ${s.theirs.length ? s.theirs.map(gain).join(', ') : 'none'}`,
    `  what we threaten to win by a capture: ${s.ours.length ? s.ours.map((x) => `${x.san} (${x.gain})`).join(', ') : 'nothing'}`,
    ...(s.contact ? [`  a pawn storm in contact: ${s.contact}`] : []),
    ...(s.coming.length ? [`  a pawn one move from contact: ${s.coming.join(', ')}`] : []),
  ];
}

const AFTER_SHOWN = 8;

export function endCardText(c: EndCard): string {
  const them = c.side === 'white' ? 'Black' : 'White';
  const out: string[] = [`== ${c.line}`, `  ${c.stands}${c.notes.length ? `; ${c.notes.join('; ')}` : ''}`];
  out.push('', 'Rarity', `  ${Number.isNaN(c.reach) ? 'its reach is not known (a share on the way is missing)' : c.reach > 0 ? `met ${oneIn(c.reach)} games` : 'no game reaches it (a move on the way is in none of the games there)'}, over every move order${c.lastReply ? `; ${them}'s last move ${c.lastReply.san} is ${pct(c.lastReply.share)} of ${c.lastReply.games.toLocaleString('en')} games at its position` : ''}`);
  out.push('', 'Score and evaluation, our last moves', ...c.steps.flatMap((s) => stepText(s, c.side)));
  if (c.engine) out.push(`  at the end, Stockfish: ${pawnsOf(c.engine.cp)}, its line ${c.engine.line}`);
  if (c.after.length) {
    out.push('  what the study shows after it:');
    for (const a of c.after.slice(0, AFTER_SHOWN)) out.push(`      ${a.from === 'comment' ? 'clickable' : 'drilled'}: ${a.line}${a.cp !== undefined ? `  ${pawnsOf(a.cp)}` : ''}  ${scoreWords(a.score, a.games)}`);
    if (c.after.length > AFTER_SHOWN) out.push(`      and ${c.after.length - AFTER_SHOWN} more line(s)`);
  } else out.push('  the study shows nothing after it');
  out.push('', 'Sharpness and difficulty of our last moves', ...c.steps.map(hardText));
  out.push('', `One plan or many: ${them}'s replies`, onePlanText(c.plan));
  out.push('', 'His training', ...c.steps.map(trainingText));
  out.push('', 'Familiar ideas');
  if (c.beside.length) {
    const by = new Map<string, string[]>();
    for (const b of c.beside) by.set(b.ours, [...(by.get(b.ours) ?? []), b.reply]);
    out.push(`  beside ${them}'s last move, the chapter plays: ${[...by].map(([ours, rs]) => `${ours} after ${rs.join(', ')}`).join('; ')}`);
  }
  for (const f of c.familiar.filter((x) => x.same)) {
    out.push(`  ${f.ours} against ${f.name}: drilled against ${bare(f.reply)} at ${f.same} other position(s), the most alike ${f.nearest!.line} (${f.nearest!.apart} squares differ)${f.otherwise.length ? `; elsewhere ${bare(f.reply)} is met by ${f.otherwise.slice(0, 3).map((o) => `${o.ours} (${o.n})`).join(', ')}` : ''}`);
  }
  const unknown = c.familiar.filter((x) => !x.same);
  if (unknown.length) out.push(`  drilled as the answer to that move nowhere else: ${unknown.map((f) => `${f.ours} against ${f.name}${f.otherwise.length ? ` (${bare(f.reply)} is met by ${f.otherwise.slice(0, 2).map((o) => `${o.ours} (${o.n})`).join(', ')})` : ''}`).join('; ')}`);
  if (c.deckAfter.length) out.push(`  idea cards after it: ${c.deckAfter.map((d) => `${d.reply}: ${d.card}`).join('; ')}`);
  if (!c.beside.length && !c.familiar.length) out.push('  nothing to compare');
  out.push('', 'Is it settled?', ...settledText(c.settled, c.side));
  out.push('', 'The cost');
  const k = c.cost?.counts;
  out.push(k && k.below ? `  ending here takes ${k.go} drilled position(s) of ours out (${k.hisGo} his own), ${k.stay} below it stay by another order` : '  nothing is drilled below it');
  if (c.going.length) {
    const fresh = c.going.filter((g) => !g.joins);
    const sum = fresh.reduce((a, g) => a + g.reach, 0);
    out.push(`  going on one move against each likely reply not drilled yet: ${fresh.length} new position(s)${fresh.length && !Number.isNaN(sum) ? `, met ${oneIn(sum)} games together` : ''}${fresh.length < c.going.length ? `; ${c.going.length - fresh.length} more reach a position drilled already` : ''}`);
    for (const g of c.going) out.push(`      ${g.reply} ${pct(g.share)}${Number.isNaN(g.reach) ? '' : `, ${oneIn(g.reach)}`}: ${g.ours ?? 'no answer known'}${g.joins ? `, which joins ${g.joins}` : ''}`);
  } else out.push('  every likely reply is drilled already');
  out.push('', 'How good the evidence is', ...c.evidence.map((e) => `  ${e}`));
  return out.join('\n');
}

/** What backs the card and what is missing, line by line. */
export function evidenceOf(c: Pick<EndCard, 'steps' | 'plan'>, engine?: string): string[] {
  const out: string[] = [];
  const end = c.steps.at(-1);
  out.push(`the games at the end: ${end?.games ? `${end.games.toLocaleString('en')}${end.games < THIN_GAMES ? ', THIN: their score decides nothing' : ''}` : 'none known'}`);
  const w = c.plan.weights;
  out.push(w ? `the replies are weighed by ${w.by === 'games' ? 'the games' : w.by === 'Maia' ? `Maia alone (${w.total} games there)` : `the games and Maia (${w.total} games there)`}` : 'the replies could not be weighed (no games, and Maia not asked)');
  const searches = [...c.steps.map((s) => s.practical), ...c.plan.replies.map((r) => r.practical)].filter((s): s is PracticalSearch => s !== undefined);
  const unread = searches.reduce((n, s) => n + s.rows.filter((r) => !readable(r)).length, 0);
  const lackSteps = c.steps.filter((s) => !s.practical).map((s) => s.move);
  const lack = c.plan.replies.filter((r) => !practicalBest(r.practical)).map(replyText);
  out.push(`Practical: ${searches.length} search(es) read, ${unread} row(s) in them not to be read (UNVALUED or no value)${lackSteps.length ? `; none for our ${lackSteps.join(', ')}` : ''}${lack.length ? `; none that compares two moves after ${lack.join(', ')}` : ''}`);
  if (engine) out.push(`the engine: ${engine}`);
  return out;
}

export const END_CARD_HEAD = `End cards (PLAN.md §5.314; rules.md section 3, "Where a line ends is judged, not counted"). Facts for a session to weigh: nothing here says where a line should end, and judge and grow do not read it. Scores and evaluations are from our side. ${ONE_PLAN_WORDS}`;

/** A card (or a plan) as JSON: positions and report paths (a PC's folders) left out, and a value not to be read kept apart from the values (`said`), never as one. */
export function cardJson(x: unknown): unknown {
  return JSON.parse(JSON.stringify(x, (key, v: unknown) => {
    if (key === 'pos' || key === 'before' || key === 'file') return undefined;
    if (v && typeof v === 'object' && 'san' in v && 'state' in v && 'value' in v && !readable(v as Parameters<typeof readable>[0])) {
      const { value, prepScore, ...rest } = v as unknown as Record<string, unknown>;
      return { ...rest, notToBeRead: true, said: { value, ...(prepScore !== undefined ? { prepScore } : {}) } };
    }
    return v;
  }));
}
