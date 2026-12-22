// The owner's three rules for the clickable lines of a comment (2026-11-28; PLAN.md §5.223, the
// repertoire's rules.md section 4), as a check a tool can run on every comment of a study:
//
// 1. A line shows a likely continuation. The likelihood of the opponent's move a line starts with
//    is what the explorer panel shows at that position, weighed as Practical's search weighs a
//    reply (core/explorer/search.ts, `replyNode`): the move's share of the games from 100 games,
//    the games with Maia as up to 20 pseudo-games from 10 to 99, Maia alone under 10. Under 5% a
//    line is UNLIKELY unless it is CRITICAL, in the owner's two senses: a move of ours in it is an
//    only move (the difficulty measure calls it hard, or the engine's second move gives up 10 win%
//    or more, and not nearly everyone finds it), or the opponent holds the balance only by an only
//    move of theirs. What passes as critical is a judgement.
// 2. The lines stand in order of importance: likelihood times what a natural wrong answer of ours
//    costs in the line (the measure's expected loss for the hardest of our moves there, never
//    counted below the "mid" limit, so easy lines sort by likelihood alone). ORDER when not.
// 3. A bad move of ours carries its mark: the app's own bands for a game's moves
//    (core/games/grade.ts, `classifyWpDrop`): over 5 and up to 10 win% given up is ?!, up to 15 ?,
//    more ??, on the eval bar's win% (Lichess's curve: the audit's own scale, on which these three
//    limits are Lichess's inaccuracy, mistake and blunder). The app's game review counts win% on a
//    steeper curve, by which nearly every move not to play of the study came out ??; its number
//    and mark are printed beside, for the owner to choose. MARK for a move shown as what not to play that needs
//    a mark it does not have, or has another; CLAIM for one that gives up 5 or less; WEAK for any
//    other move of ours that gives up more than 5: the tool cannot tell a move not to play that is
//    named so only in words from an answer of ours that is weak, and either is to be looked at.
//
// Pure: the games, Maia, the engine and the measure come in (`Deps`). Nothing is guessed: a
// position whose games are not known makes its lines NOT KNOWN.
import type { Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { makeSan, parseSan } from 'chessops/san';
import { isNormal } from 'chessops/types';
import { parseUciMove, standardUci } from '../../src/core/chess/uci.ts';
import { moveKey, PE_DEFAULTS } from '../../src/core/explorer/search.ts';
import { classifyWpDrop, judgeMove, moverScore } from '../../src/core/games/grade.ts';
import { NULL_SAN, playedLines, type CommentMove, type PlayedLine } from '../../src/core/repertoire/lines.ts';
import { MID, type Rated } from './difficulty.ts';
import { pawns, winPct, WON_CP, type Ask, type FoundLine } from './engine.ts';
import type { Colour } from './study.ts';

/** Under this likelihood a line is shown only when it is critical (the owner: "for a <5% likely"). */
export const UNLIKELY = 0.05;
/** An only move: the engine's second move gives up this much win% (the eval bar's) or more. */
export const ONLY_GAP = 10;
/** An only move that Maia has this share of players finding is not one "we have to find": a recapture, a piece taken, an attacked piece moved away. */
export const OBVIOUS = 0.75;
/** A likelihood this close under the limit is said to be a judgement. */
export const JUST_UNDER = 0.045;
/** "Stay equal": our win chance at the line's end is at most this (the eval bar's win%). */
export const LEVEL = 55;
/** The cost of a line is never counted below this (the measure's "mid" limit): easy lines sort by likelihood alone. */
export const COST_FLOOR = MID;
/** Two lines are out of order only when the later is this many times as important as the earlier. */
export const ORDER_SLACK = 1.25;
/** A win% within this of a band's limit is a judgement. */
export const NEAR_LIMIT = 1;
/** A likely reply at a line's last move that the comment has no line for (information). */
export const ABSENT_SHARE = 0.1;
/** The engine's nodes for each search. */
export const NODES = 1_000_000;

/* ------------------------------------------------------------------ the likelihood */

export interface Games {
  total: number;
  moves: readonly { san: string; games: number }[];
}
export interface MaiaMoveP {
  san: string;
  prob: number;
}
export type By = 'games' | 'games and Maia' | 'Maia';

export interface Weight {
  san: string;
  /** The likelihood, 0 to 1. */
  share: number;
  games: number;
  /** Maia's own likelihood, when Maia was asked and lists the move. */
  maia?: number;
}

export interface Weights {
  by: By;
  /** The games at the position. */
  total: number;
  /** Every move the games or Maia have, the likeliest first. */
  moves: Weight[];
}

/** What decides at a position with this many games: the search's own limits. */
export const byGames = (total: number): By => (total >= PE_DEFAULTS.maiaUntil ? 'games' : total >= PE_DEFAULTS.maiaOnlyBelow ? 'games and Maia' : 'Maia');

/**
 * The opponent's replies at a position, weighed as the search weighs them (`replyNode` in
 * core/explorer/search.ts, Maia on): `games` are the explorer's under the owner's filter, `maia`
 * Maia's policy there (needed under 100 games). Undefined when Maia is needed and has nothing.
 */
export function replyWeights(games: Games, maia: readonly MaiaMoveP[] | null): Weights | undefined {
  const by = byGames(games.total);
  if (by !== 'games' && !maia?.length) return undefined;
  const gamesOn = by !== 'Maia';
  const K = by === 'games' ? 0 : by === 'Maia' ? 1 : PE_DEFAULTS.maiaWeight * Math.max(0, 1 - games.total / PE_DEFAULTS.maiaUntil);
  const cands = new Map<string, { san: string; games: number; prob?: number }>();
  for (const m of games.moves) cands.set(moveKey(m.san), { san: m.san, games: m.games });
  let probSum = 0;
  for (const m of maia ?? []) {
    const c = cands.get(moveKey(m.san)) ?? { san: m.san, games: 0 };
    c.prob = m.prob;
    cands.set(moveKey(m.san), c);
    probSum += m.prob;
  }
  const denom = (gamesOn ? games.total : 0) + K * probSum;
  if (!(denom > 0)) return undefined;
  const moves = [...cands.values()]
    .map((c) => ({ san: c.san, share: ((gamesOn ? c.games : 0) + K * (c.prob ?? 0)) / denom, games: c.games, ...(c.prob !== undefined ? { maia: c.prob } : {}) }))
    .sort((a, b) => b.share - a.share || b.games - a.games);
  return { by, total: games.total, moves };
}

/** One move's weight; a move neither the games nor Maia have is at 0 (Maia lists nothing under 0.1%). */
export function weightOf(w: Weights, san: string): Weight {
  return w.moves.find((m) => moveKey(m.san) === moveKey(san)) ?? { san, share: 0, games: 0 };
}

const pct = (share: number): string => {
  const v = 100 * share;
  return v > 0 && v < 0.1 ? 'under 0.1%' : `${v >= 10 ? v.toFixed(0) : v.toFixed(1)}%`;
};

/** A weight in words: "93% (Maia; 9 of 9 games)", "41% (of 1,240 games)". */
export function weightText(w: Weights, m: Weight): string {
  const n = (x: number) => x.toLocaleString('en');
  if (w.by === 'games') return `${pct(m.share)} (${n(m.games)} of ${n(w.total)} games${m.maia !== undefined ? `; Maia ${pct(m.maia)}` : ''})`;
  if (w.by === 'Maia') return `${pct(m.share)} (Maia; ${n(m.games)} of ${n(w.total)} games)`;
  return `${pct(m.share)} (${n(m.games)} of ${n(w.total)} games with Maia ${pct(m.maia ?? 0)})`;
}

/* ------------------------------------------------------------------ the marks */

export type Mark = '' | '?!' | '?' | '??';
const LIMITS = [5, 10, 15] as const;

/** The mark a move gets by the win% it gives up (grade.ts's bands). */
export function markFor(wpDrop: number): Mark {
  const c = classifyWpDrop(wpDrop, false);
  return c === 'inaccuracy' ? '?!' : c === 'mistake' ? '?' : c === 'blunder' ? '??' : '';
}

/** The band limit a number is within `NEAR_LIMIT` of, if any. */
export const nearLimit = (wpDrop: number): number | undefined => LIMITS.find((l) => Math.abs(wpDrop - l) < NEAR_LIMIT);

/** A glyph as a mistake's mark: `?!`, `?`, `??`; anything else (`!`, `!?`, none) is none. */
export const mistakeMark = (glyph: string | undefined): Mark => (glyph === '?!' || glyph === '?' || glyph === '??' ? glyph : '');

export interface MoveFacts {
  /** The engine's best move and its second, as SAN. */
  best: string;
  second?: string;
  /** Win% (the eval bar's) from the mover's side: after the best move, the second, the move played. */
  bestWin: number;
  secondWin?: number;
  playedWin: number;
  /** What the second move gives up against the best (the eval bar's win%); undefined with one legal move. */
  gap?: number;
  /** What the move played gives up against the best: on the eval bar's win% (the marks' scale), and as the app's game review counts it. */
  dropBar: number;
  dropReview: number;
  /** Scores from White's side, as text: the best move's and the played one's. */
  bestScore: string;
  playedScore: string;
  /** The move played's score from the mover's side, in centipawns (a mate ±10,000): `WON` from WON_CP (§5.230). */
  playedCp?: number;
  /** The best move's, the same way and from the same search. */
  bestCp?: number;
}

/**
 * A move against the engine's two best at its position, the moves compared within one search
 * (a score from another search can be off by more than a band: grade.ts's recheck).
 */
export async function moveFacts(search: (a: Ask) => Promise<FoundLine[]>, pos: Position, san: string, nodes: number): Promise<MoveFacts | undefined> {
  const move = parseSan(pos, san);
  if (!move || !isNormal(move)) return undefined;
  const fen = makeFen(pos.toSetup());
  const mover = pos.turn;
  const played = makeSan(pos, move);
  const sanOf = (l: FoundLine) => {
    const m = parseUciMove(pos, l.pv[0]!);
    return m ? makeSan(pos, m) : l.pv[0]!;
  };
  const top = await search({ fen, nodes, lines: 2 });
  if (!top[0]) return undefined;
  let pair = top;
  if (!top.some((l) => sanOf(l) === played)) pair = await search({ fen, nodes, lines: 2, moves: [top[0].pv[0]!, standardUci(pos, move)] });
  const mine = pair.find((l) => sanOf(l) === played);
  const best = pair[0];
  if (!mine || !best) return undefined;
  const judged = judgeMove(pair.map((l) => ({ move: sanOf(l), cp: moverScore(l.score, mover) })), played, undefined);
  if (!judged) return undefined;
  const bestWin = winPct(top[0].score, mover);
  return {
    best: sanOf(top[0]),
    ...(top[1] ? { second: sanOf(top[1]), secondWin: winPct(top[1].score, mover), gap: bestWin - winPct(top[1].score, mover) } : {}),
    bestWin,
    playedWin: winPct(mine.score, mover),
    dropBar: sanOf(best) === played ? 0 : Math.max(0, winPct(best.score, mover) - winPct(mine.score, mover)),
    dropReview: judged.exactBest ? 0 : judged.wpDrop,
    bestScore: pawns(best.score),
    playedScore: pawns(mine.score),
    playedCp: moverScore(mine.score, mover),
    bestCp: moverScore(best.score, mover),
  };
}

/** A WON finding's words: what the move gives up, and why that is no finding (§5.230). */
const wonText = (head: string, playedScore: string) =>
  `${head}; but it wins too (${playedScore}, ${(WON_CP / 100).toFixed(2)} or more for us): NOT A FINDING. At a fixed node count the gap between two winning moves is often the search's noise (three times on 2026-11-29, each level or nearly at depth 22). Look only if the choice between them matters (the system test, the move players find), and then with a deep search (cv.ts engine --depth 22).`;

/** A score as `pawns` writes it, from White's side ("+2.30", "-#3"), in centipawns from `side`'s; undefined when it is not one. */
export function sideCp(text: string, side: Colour): number | undefined {
  const mate = /^(-?)#(\d+)$/.exec(text.trim());
  const cp = mate ? (mate[1] ? -10000 : 10000) : Number.parseFloat(text) * 100;
  if (!Number.isFinite(cp)) return undefined;
  return side === 'white' ? cp : -cp;
}

/**
 * The WON rule (§5.230) on a check made elsewhere: a run of clickables kept in a file (`moves
 * --clickables`), made before the rule or by an older build, can hold a WEAK where our move scores
 * +2.00 or more itself. Each such finding becomes WON, in the words a run now writes; returns how many.
 * The score is the move's own from the check (`playedCp`, or its `playedScore` from White's side).
 */
export function wonAgain(check: CommentCheck, side: Colour): number {
  let n = 0;
  for (const f of check.findings) {
    if (f.kind !== 'WEAK') continue;
    const own = check.lines.find((l) => l.index === f.line)?.own.find((m) => f.text.startsWith(`${m.label} `));
    const facts = own?.facts;
    const cp = facts ? (facts.playedCp ?? sideCp(facts.playedScore, side)) : undefined;
    if (!facts || cp === undefined || cp < WON_CP) continue;
    const head = f.text.replace(/: [^:]* by the bands\..*$/s, '');
    f.kind = 'WON';
    f.text = wonText(head, facts.playedScore);
    delete f.asked;
    n++;
  }
  return n;
}

/* ------------------------------------------------------------------ one comment */

export type Kind = 'UNLIKELY' | 'CRITICAL' | 'ORDER' | 'MARK' | 'WEAK' | 'CLAIM' | 'ABSENT' | 'LATER' | 'NOT KNOWN' | 'WON';
/** The kinds that break one of the three rules, or may (WEAK); CRITICAL is a judgement to look at, ABSENT, LATER and WON are information. */
export const RULE_KINDS: readonly Kind[] = ['UNLIKELY', 'ORDER', 'MARK', 'WEAK', 'CLAIM'];
export const KINDS: readonly Kind[] = ['UNLIKELY', 'CRITICAL', 'ORDER', 'MARK', 'WEAK', 'CLAIM', 'ABSENT', 'LATER', 'NOT KNOWN', 'WON'];

export interface Finding {
  kind: Kind;
  /** The line it is about (its index among the comment's lines), when it is about one. */
  line?: number;
  text: string;
  /** A MARK or WEAK on a move the trainer may ask as the answer today: the line is quizzed and the move has no mark. */
  asked?: true;
  /** For ABSENT: the reply. */
  san?: string;
  /** What audit.ts judge says of the reply, in a word, when its file was given (ABSENT: the guide's verdict). */
  judge?: string;
}

export interface OwnMove {
  /** The move's index in the line. */
  at: number;
  san: string;
  /** "10. Ng3": the move with its number. */
  label: string;
  glyph?: string;
  facts?: MoveFacts;
  rated?: Rated;
  /** The mark its win% gives, on the eval bar's scale (the one that holds) and on the game review's. */
  needs?: Mark;
  needsReview?: Mark;
}

export interface LineCheck {
  index: number;
  /** As written, parentheses included. */
  text: string;
  sans: string[];
  /** Whether every move of it is legal. */
  plays: boolean;
  starts: 'theirs' | 'ours';
  from: 'after' | 'before' | 'branch';
  /** For a branch: the line it is written in. */
  parent?: number;
  /** A plan (it holds passes): not judged. */
  plan?: true;
  /** Shown as what not to play: it starts with a move of ours where the repertoire plays another, or holds a move of ours marked as a mistake. */
  notToPlay?: true;
  /**
   * Whether the trainer may quiz it as it stands (core/train/commentQuiz.ts): the line, or the
   * outermost line a branch is written in, starts with the opponent's move, and no move of ours on
   * the way is marked ?!, ? or ??. (The trainer has more rules: a line the repertoire holds is not asked.)
   */
  quizzed: boolean;
  /** The opponent's move it starts with, and its likelihood (none: NOT KNOWN). */
  first?: { label: string; san: string; weight?: Weight; by?: By; total?: number; words: string };
  unlikely?: true;
  critical?: string[];
  /** Why an unlikely line is not critical, in numbers. */
  notCritical?: string;
  /** The measure's expected loss for the hardest of our moves in the line, and likelihood times max(it, the floor). */
  cost?: number;
  importance?: number;
  own: OwnMove[];
  /** The line as it should stand: its marks put right. Undefined: as it is. */
  fixed?: string;
  /**
   * What audit.ts judge says of the replies the line shows, in a word, when its file was given
   * (PLAN.md §5.226): DRILL when it would drill one of them instead, else "clickable". This tool
   * says whether the line is shown at all; the judge whether a shown line is drilled instead.
   */
  judge?: string;
}

export interface CommentCheck {
  lines: LineCheck[];
  findings: Finding[];
  /** The lines as they should stand, in order: the reply lines by importance, the unlikely ones out, the marks put right. */
  stand: { text: string; note: string }[];
  out: { text: string; note: string }[];
}

export interface CommentIn {
  text: string;
  /** The commented move's position, the one before it, and the side the chapter is drilled from. */
  after: Position;
  before: Position;
  side: Colour;
  /** The FENs of the positions from the chapter's start up to `before`, `before` last: what led to `after`. */
  trail: readonly string[];
  /** The commented move, and the moves the chapter has below it. */
  played: string;
  next: readonly string[];
  /**
   * The part of the text that is his (lint --since: the comment as it stood before the batch, or as he edited it since;
   * lint.ts keptPart), `[from, to)`. ORDER ranges over the lines outside it only (§5.244): a session's line goes after
   * his text, never into it, so it is not asked to stand before his lines.
   */
  kept?: { from: number; to: number };
}

export interface Deps {
  /** The games at a position under the owner's filter; undefined: not known (never read as none). */
  games(fen: string): Promise<Games | undefined>;
  /** Maia's policy at a position (the panel's model and rating), given the positions before it. */
  maia(pos: Position, before: readonly string[]): Promise<MaiaMoveP[]>;
  /** The engine at a fixed node count (Stockfish 19). */
  search(a: Ask): Promise<FoundLine[]>;
  /** The difficulty measure for one move of ours. */
  rate(pos: Position, before: readonly string[], ours: string): Promise<Rated>;
  nodes?: number;
}

const numbered = (pos: Position, san: string, glyph = ''): string => `${pos.fullmoves}${pos.turn === 'white' ? '.' : '...'} ${san}${glyph}`;
const same = (a: Position, b: Position): boolean => makeFen(a.toSetup()) === makeFen(b.toSetup());
const fenOf = (p: Position): string => makeFen(p.toSetup());

/** A comment's text with the marks of some moves put right: `fixes` by the move's own object. */
function withMarks(text: string, from: number, to: number, fixes: ReadonlyMap<CommentMove, Mark>): string {
  const edits: { at: number; cut: number; put: string }[] = [];
  for (const [m, mark] of fixes) {
    if (m.to < from || m.to > to) continue;
    const written = /^[!?]+/.exec(text.slice(m.to))?.[0] ?? '';
    // A glyph standing apart from its move ("Nf6 $6") is left: said in the finding, fixed by hand.
    if (m.glyph && !written) continue;
    edits.push({ at: m.to, cut: written.length, put: mark });
  }
  let out = text.slice(from, to);
  for (const e of edits.sort((a, b) => b.at - a.at)) out = out.slice(0, e.at - from) + e.put + out.slice(e.at - from + e.cut);
  return out;
}

/**
 * One comment against the three rules. The measure is asked only where a rule needs it (an
 * unlikely line, or two lines whose order is in question); the engine for every move of ours.
 */
export async function checkComment(c: CommentIn, deps: Deps): Promise<CommentCheck> {
  const nodes = deps.nodes ?? NODES;
  const played = playedLines(c.text, c.after, c.before);
  const findings: Finding[] = [];
  const lines: LineCheck[] = [];
  /** The FENs that led to position `i` of a line. */
  const beforeOf = (p: PlayedLine, i: number): string[] => {
    const outer = p.lead?.positions[0] ?? p.positions[0]!;
    const base = same(outer, c.after) ? c.trail : c.trail.slice(0, -1);
    return [...base, ...(p.lead?.positions ?? []).map(fenOf), ...p.positions.slice(0, i).map(fenOf)];
  };
  const weightsAt = new Map<string, Promise<{ weights?: Weights; why?: string }>>();
  const weights = (pos: Position, before: readonly string[]) => {
    const fen = fenOf(pos);
    let got = weightsAt.get(fen);
    if (!got) {
      got = (async () => {
        const games = await deps.games(fen);
        if (!games) return { why: 'the games at its position are not known (not in the cache, and nothing was asked)' };
        // Maia beside the games too where they decide alone: the panel shows both.
        const maia = await deps.maia(pos, before);
        const w = replyWeights(games, maia);
        return w ? { weights: w } : { why: `Maia has no answer at its position, and the ${games.total} games there are too few to stand alone` };
      })();
      weightsAt.set(fen, got);
    }
    return got;
  };

  played.forEach((p, index) => {
    const text = c.text.slice(p.line.from, p.line.to);
    if (!p.placed || !p.positions.length || !p.sans.length) return;
    const start = p.positions[0]!;
    const from = p.parent ? 'branch' : same(start, c.after) ? 'after' : 'before';
    const starts = start.turn === c.side ? 'ours' : 'theirs';
    const outer = p.lead?.positions[0] ?? start;
    const line: LineCheck = { index, text, sans: p.sans, plays: p.ucis.length === p.line.moves.length, starts, from, ...(p.parent ? { parent: p.parent.line } : {}), quizzed: outer.turn !== c.side, own: [] };
    if (p.sans.includes(NULL_SAN)) {
      line.plan = true;
      line.quizzed = false;
    }
    lines.push(line);
  });

  await Promise.all(
    lines.map(async (line) => {
      const p = played[line.index]!;
      if (line.plan) return;
      // Our moves: each against the engine's best.
      for (let i = 0; i < p.sans.length; i++) {
        const pos = p.positions[i]!;
        if (pos.turn !== c.side) continue;
        const m = p.line.moves[i]!;
        const own: OwnMove = { at: i, san: p.sans[i]!, label: numbered(pos, p.sans[i]!), ...(m.glyph ? { glyph: m.glyph } : {}) };
        const facts = await moveFacts(deps.search, pos, p.sans[i]!, nodes);
        if (facts) {
          own.facts = facts;
          own.needs = markFor(facts.dropBar);
          own.needsReview = markFor(facts.dropReview);
        }
        line.own.push(own);
      }
      // What not to play: the line starts with a move of ours where the repertoire (or the line it branches from) plays another, or one of ours is marked.
      const firstOwn = line.own[0];
      if (line.starts === 'ours' && firstOwn) {
        const instead = line.from === 'before' ? [c.played] : line.from === 'after' ? c.next : [played[p.parent!.line]!.sans[p.parent!.ply]].filter((s): s is string => !!s);
        if (instead.length && !instead.some((s) => moveKey(s) === moveKey(firstOwn.san))) line.notToPlay = true;
      }
      if (line.own.some((o) => mistakeMark(o.glyph))) line.notToPlay = true;
      // The marks on the way in count for a branch as the trainer reads it: from the start of the outermost line.
      const marked = (l: LineCheck): boolean => l.own.some((o) => mistakeMark(o.glyph));
      if (marked(line)) line.quizzed = false;
      if (line.starts === 'theirs') {
        const got = await weights(p.positions[0]!, beforeOf(p, 0));
        const label = numbered(p.positions[0]!, p.sans[0]!);
        if (!got.weights) {
          line.first = { label, san: p.sans[0]!, words: 'not known' };
          findings.push({ kind: 'NOT KNOWN', line: line.index, text: `${label}: ${got.why}` });
        } else {
          const w = weightOf(got.weights, p.sans[0]!);
          line.first = { label, san: p.sans[0]!, weight: w, by: got.weights.by, total: got.weights.total, words: weightText(got.weights, w) };
          if (w.share < UNLIKELY) line.unlikely = true;
        }
      }
    }),
  );

  // The measure, where a rule needs it: for an unlikely line (is a move of ours hard?), and for the lines whose order is in question.
  const group = (l: LineCheck) => `${l.parent ?? ''}|${fenOf(played[l.index]!.positions[0]!)}`;
  const replies = lines.filter((l) => l.starts === 'theirs' && !l.plan && l.first?.weight);
  const groups = new Map<string, LineCheck[]>();
  for (const l of replies) groups.set(group(l), [...(groups.get(group(l)) ?? []), l]);
  const wantsCost = new Set<LineCheck>();
  for (const g of groups.values()) if (g.length > 1) for (const l of g) wantsCost.add(l);
  for (const l of replies) if (l.unlikely) wantsCost.add(l);
  // One at a time: Maia answers one question at a time, and the measure's own searches fill the cores.
  for (const line of wantsCost) {
    const p = played[line.index]!;
    // The cost: the hardest of our first three moves in the line; in an unlikely line every move of ours is measured (is one of them hard?).
    const mine = line.own.filter((o) => !mistakeMark(o.glyph));
    for (const own of line.unlikely ? mine : mine.slice(0, 3)) own.rated = await deps.rate(p.positions[own.at]!, beforeOf(p, own.at), own.san);
    const rated = mine.slice(0, 3).map((o) => o.rated?.expLoss).filter((x): x is number => x !== undefined);
    line.cost = rated.length ? Math.max(...rated) : 0;
    line.importance = line.first!.weight!.share * Math.max(line.cost, COST_FLOOR);
  }

  // Rule 1: under 5% only when critical.
  for (const line of replies.filter((l) => l.unlikely)) {
    const p = played[line.index]!;
    const reasons: string[] = [];
    const tried: string[] = [];
    for (const own of line.own.filter((o) => !mistakeMark(o.glyph))) {
      const r = own.rated;
      const f = own.facts;
      const found = r ? `found by ${(100 * r.pFind).toFixed(0)}%` : 'not measured';
      const gap = f?.gap !== undefined ? Math.max(0, f.gap) : undefined;
      const natural = r?.natural[0] ? `, the natural ${r.natural[0].san} gives up ${r.natural[0].loss.toFixed(0)} win%` : '';
      const onlyByEngine = f !== undefined && f.gap !== undefined && f.gap >= ONLY_GAP && f.dropBar <= 5 && (r?.pFind ?? 0) < OBVIOUS;
      if (r?.cls === 'hard') reasons.push(`our ${own.label} is hard to find (${found}${natural}; expected loss ${r.expLoss.toFixed(1)})`);
      else if (onlyByEngine) reasons.push(`our ${own.label} is an only move (the engine's second move, ${f.second}, gives up ${gap!.toFixed(0)} win%; ${found})`);
      else tried.push(`our ${own.label} is ${r ? `${r.cls} (${found}, expected loss ${r.expLoss.toFixed(1)})` : 'not measured'}${gap !== undefined ? `, the engine's second move gives up ${gap.toFixed(0)} win%${gap >= ONLY_GAP && (r?.pFind ?? 0) >= OBVIOUS ? ' but most players find ours' : ''}` : ''}`);
    }
    // The opponent holds only by only moves: one of theirs in the line is the one move that holds, not an obvious one, and the line ends level.
    const theirs: string[] = [];
    for (let i = 0; i < p.sans.length; i++) {
      const pos = p.positions[i]!;
      if (pos.turn === c.side) continue;
      const f = await moveFacts(deps.search, pos, p.sans[i]!, nodes);
      if (!f || f.gap === undefined || f.gap < ONLY_GAP || f.dropBar > 5) continue;
      const likely = i === 0 ? line.first!.weight!.share : ((await deps.maia(pos, beforeOf(p, i))).find((m) => moveKey(m.san) === moveKey(p.sans[i]!))?.prob ?? 0);
      if (likely >= OBVIOUS) continue;
      theirs.push(`${numbered(pos, p.sans[i]!)} (their second move, ${f.second}, gives up ${f.gap.toFixed(0)} win%)`);
    }
    if (theirs.length) {
      const end = p.positions.at(-1)!;
      const found = end.isEnd() ? undefined : (await deps.search({ fen: fenOf(end), nodes }))[0];
      const ours = found ? winPct(found.score, c.side) : undefined;
      if (ours !== undefined && ours <= LEVEL) reasons.push(`the opponent holds only by ${theirs.join(' and ')}, and the line ends level (${pawns(found!.score)}, our win chance ${ours.toFixed(0)}%)`);
      else tried.push(`${theirs.join(' and ')} ${theirs.length > 1 ? 'are only moves' : 'is an only move'} of theirs, but the line does not end level (${found ? `${pawns(found.score)}, our win chance ${ours!.toFixed(0)}%` : 'the game is over'})`);
    }
    if (reasons.length) {
      line.critical = reasons;
      findings.push({ kind: 'CRITICAL', line: line.index, text: `${line.first!.label} is ${line.first!.words}, and the line may stay: ${reasons.join('; ')}. A judgement: mark it "look first", and the comment says why the line is there.` });
    } else {
      line.notCritical = tried.join('; ') || 'no move of ours in it';
      const just = line.first!.weight!.share >= JUST_UNDER ? ` Just under the limit of ${100 * UNLIKELY}%: a judgement.` : '';
      findings.push({ kind: 'UNLIKELY', line: line.index, text: `${line.first!.label} is ${line.first!.words}, and nothing in the line is critical (${line.notCritical}): the line comes out, or the comment says what makes it critical.${just}` });
    }
  }

  // A later move of the opponent's in a reply line, by Maia alone (information).
  for (const line of replies) {
    const p = played[line.index]!;
    for (let i = 1; i < p.sans.length; i++) {
      const pos = p.positions[i]!;
      if (pos.turn === c.side) continue;
      const maia = await deps.maia(pos, beforeOf(p, i));
      if (!maia.length) continue;
      const prob = maia.find((m) => moveKey(m.san) === moveKey(p.sans[i]!))?.prob ?? 0;
      if (prob < UNLIKELY) findings.push({ kind: 'LATER', line: line.index, text: `${numbered(pos, p.sans[i]!)} inside the line is ${pct(prob)} by Maia alone (the games there were not asked); the likeliest is ${maia[0]!.san}, ${pct(maia[0]!.prob)}.` });
    }
  }

  // A branch is read by the trainer from the start of the line it is written in: a marked move of ours on the way in keeps it out too.
  for (const line of lines) {
    const p = played[line.index]!;
    for (let up = p.parent; up && line.quizzed; up = played[up.line]!.parent) {
      const ply = up.ply;
      if (lines.find((l) => l.index === up!.line)?.own.some((o) => o.at < ply && mistakeMark(o.glyph))) line.quizzed = false;
    }
  }

  // Rule 3: the marks.
  const outermost = (l: LineCheck): number => {
    let at = l.index;
    for (let up = played[at]!.parent; up; up = played[at]!.parent) at = up.line;
    return at;
  };
  const fixes = new Map<CommentMove, Mark>();
  for (const line of lines) {
    const p = played[line.index]!;
    line.own.forEach((own, k) => {
      const f = own.facts;
      if (!f || own.needs === undefined) return;
      const has = mistakeMark(own.glyph);
      const move = p.line.moves[own.at]!;
      const near = nearLimit(f.dropBar);
      const numbers = `gives up ${f.dropBar.toFixed(1)} win% (${f.playedScore} against ${f.best} ${f.bestScore}; ${f.dropReview.toFixed(1)} as the app's game review counts win%${own.needsReview !== own.needs ? `, which would say ${own.needsReview || 'no mark'}` : ''})${near !== undefined ? `, within ${NEAR_LIMIT} of the limit of ${near}: a judgement` : ''}`;
      // The move a line is about when it shows what not to play: its first move of ours, or the marked one.
      const about = line.notToPlay && (has !== '' || (line.starts === 'ours' && k === 0));
      // Inside a line that shows what not to play from its first move (never quizzed), only that move and the marked ones are judged: what follows is the proof, read by audit.ts lines --sf.
      const top = lines.find((l) => l.index === outermost(line))!;
      if (top.starts === 'ours' && top.notToPlay && has === '' && !(line === top && k === 0)) return;
      if (own.needs !== '' && has !== own.needs) {
        const how = has ? `has ${has}` : own.glyph ? `has ${own.glyph}` : 'has no mark';
        const asked = !has && line.quizzed;
        if (about) {
          // Shown as what not to play: the mark is missing, or another than its win% gives.
          fixes.set(move, own.needs);
          const which = has ? '' : asked ? ' As it stands the trainer may ask this move as the answer.' : line.starts === 'ours' && line.parent === undefined ? ' The trainer never quizzes a line that starts with our own move: here the mark is for the reader.' : '';
          findings.push({ kind: 'MARK', line: line.index, text: `${own.label} ${how} and ${numbers}: ${own.needs}.${which}`, ...(asked ? { asked: true as const } : {}) });
        } else if ((f.playedCp ?? -Infinity) >= WON_CP) {
          // Our move wins by a wide margin too: at the fixed node count the gap between two winning moves is no finding (§5.230).
          findings.push({ kind: 'WON', line: line.index, text: wonText(`${own.label} ${how} and ${numbers}`, f.playedScore) });
        } else {
          // Nothing but the words can say whether the move is shown as bad or meant as our answer.
          findings.push({ kind: 'WEAK', line: line.index, text: `${own.label} ${how} and ${numbers}: ${own.needs} by the bands. If the line shows what not to play, the move needs that mark${asked ? ' (as it stands the trainer may ask it as the answer)' : ''}; if it is our answer there, the answer is what to look at.`, ...(asked ? { asked: true as const } : {}) });
        }
      } else if (own.needs === '' && about) {
        findings.push({ kind: 'CLAIM', line: line.index, text: `${own.label} ${has ? `is marked ${has}` : "stands where the repertoire plays another move (what not to play)"} and ${numbers}: no band gives it a mark. If the comment says the move is bad, that claim is what to look at${has ? '' : ', not the missing mark'}.` });
      }
    });
  }
  // A branch's fix shows in the line it is written in too.
  for (const line of lines) {
    const p = played[line.index]!;
    const fixed = withMarks(c.text, p.line.from, p.line.to, fixes);
    if (fixed !== line.text) line.fixed = fixed;
  }

  // Rule 2: the order, among the lines that start with the opponent's move at one position.
  const inKept = (l: LineCheck) => c.kept !== undefined && played[l.index]!.line.from >= c.kept.from && played[l.index]!.line.to <= c.kept.to;
  for (const all of groups.values()) {
    const g = all.filter((l) => !inKept(l));
    if (g.length < 2) continue;
    if (lines.some((l) => l.starts === 'theirs' && !l.plan && !l.first?.weight && group(l) === group(g[0]!))) continue;
    // The most important line that stays (likely, or critical) and stands after a lesser one with another first move, and the first such line before it.
    // Lines for the same reply are one reply shown twice: never compared with each other.
    const stays = (l: LineCheck) => !l.unlikely || !!l.critical;
    // One rule, by reply (PLAN.md §5.243): a reply's importance is the most important of its lines (its likelihood times the
    // largest cost of a natural wrong answer any of its lines shows), so a second, easier line of a reply (7... Qd6 8. Qd4
    // Nf3+ beside 7... Qd6 8. Qd4 f6 9. Nb5) never makes the reply read as less important: compared line by line, the order
    // lint asked for in one round it asked to turn over in the next (pass2-small-nine, 7... Qd6 and 7... Nd7 at 7. Bf4).
    const ofReply = (x: LineCheck) => Math.max(...g.filter((y) => stays(y) && moveKey(y.first!.san) === moveKey(x.first!.san)).map((y) => y.importance ?? 0), x.importance ?? 0);
    const costOf = (x: LineCheck) => Math.max(...g.filter((y) => moveKey(y.first!.san) === moveKey(x.first!.san)).map((y) => y.cost ?? 0));
    let worst: { early: LineCheck; late: LineCheck } | undefined;
    for (let j = 1; j < g.length; j++) {
      const late = g[j]!;
      if (!stays(late)) continue;
      const b = ofReply(late);
      const i = g.findIndex((x, k) => k < j && moveKey(x.first!.san) !== moveKey(late.first!.san) && b > ORDER_SLACK * ofReply(x));
      if (i >= 0 && (!worst || b > ofReply(worst.late))) worst = { early: g[i]!, late };
    }
    if (worst) {
      const say = (l: LineCheck) => `${l.first!.label} (${pct(l.first!.weight!.share)}${costOf(l) > COST_FLOOR ? `, a wrong answer costs ${costOf(l).toFixed(1)} win%` : ''})`;
      findings.push({ kind: 'ORDER', line: worst.late.index, text: `${say(worst.late)} stands after ${say(worst.early)}: the line he most needs to know comes first, by likelihood times what a natural wrong answer of ours costs (never counted below ${COST_FLOOR}).` });
    }
  }

  // A likely reply at a drilled line's last move that the comment has no line for (information).
  if (c.after.turn !== c.side && !c.next.length) {
    const here = replies.filter((l) => l.from === 'after');
    if (here.length) {
      const got = await weights(c.after, c.trail);
      for (const m of got.weights?.moves ?? []) {
        if (m.share < ABSENT_SHARE || here.some((l) => moveKey(l.first!.san) === moveKey(m.san))) continue;
        findings.push({ kind: 'ABSENT', san: m.san, text: `${numbered(c.after, m.san)} is ${weightText(got.weights!, m)} at this line's last move and the comment has no line for it (a plain recapture or castling may have its sentence instead).` });
      }
    }
  }

  // As they should stand: per position the reply lines by importance (the unlikely ones out), then the lines that start with our move, where they are.
  const stand: { text: string; note: string }[] = [];
  const out: { text: string; note: string }[] = [];
  const top = lines.filter((l) => l.parent === undefined);
  const order = (l: LineCheck) => l.importance ?? l.first?.weight?.share ?? 0;
  const placed = new Set<LineCheck>();
  for (const l of top) {
    if (placed.has(l)) continue;
    if (l.starts !== 'theirs' || l.plan || !l.first?.weight) {
      placed.add(l);
      stand.push({ text: l.fixed ?? l.text, note: l.plan ? 'a plan: not judged' : l.starts === 'ours' ? (l.notToPlay ? 'what not to play: with its sentence' : 'our move: with its sentence') : 'likelihood not known: where it is' });
      continue;
    }
    const g = top.filter((x) => x.starts === 'theirs' && !x.plan && x.first?.weight && group(x) === group(l));
    // By importance where the order is a finding; as written where it is not (lines within the slack of each other stay).
    const moved = findings.some((f) => f.kind === 'ORDER' && g.some((x) => x.index === f.line));
    // A reply shown in two lines moves as one, by the more important of them.
    const ofReply = (x: LineCheck) => Math.max(...g.filter((y) => moveKey(y.first!.san) === moveKey(x.first!.san)).map(order));
    for (const x of moved ? [...g].sort((a, b) => ofReply(b) - ofReply(a)) : g) {
      placed.add(x);
      const note = `${x.first!.label} ${x.first!.words}${(x.cost ?? 0) > COST_FLOOR ? `; a wrong answer costs ${x.cost!.toFixed(1)} win%` : ''}`;
      if (x.unlikely && !x.critical) out.push({ text: x.text, note });
      else stand.push({ text: x.fixed ?? x.text, note: x.critical ? `${note}; CRITICAL, a judgement: ${x.critical.join('; ')}` : note });
    }
  }
  findings.sort((a, b) => (a.line ?? Infinity) - (b.line ?? Infinity) || KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind));
  return { lines, findings, stand, out };
}

/* ------------------------------------------------------------------ the output */

/** Whether the lines stand as they should: nothing out, no mark to put right, the same order. */
export function standsAsIs(check: CommentCheck): boolean {
  const top = check.lines.filter((l) => l.parent === undefined).map((l) => l.text);
  return !check.out.length && check.stand.length === top.length && check.stand.every((s, i) => s.text === top[i]);
}

/** One comment's check as text: the comment, each line with its likelihood and findings, the lines as they should stand. */
export function checkText(head: string, text: string, check: CommentCheck): string {
  const out = [head, `   {${text.replace(/\s*\n\s*/g, ' / ')}}`];
  for (const l of check.lines) {
    const mine = check.findings.filter((f) => f.line === l.index);
    const tag = mine.filter((f) => f.kind !== 'LATER').map((f) => f.kind).join(' ') || (mine.length ? 'LATER' : 'ok');
    const about = l.plan ? 'a plan (passes): not judged' : l.first ? `${l.first.label} ${l.first.words}` : l.notToPlay ? 'what not to play' : 'starts with our move';
    out.push(`   ${tag.padEnd(9)} ${l.parent !== undefined ? 'branch ' : ''}${l.text.replace(/\s*\n\s*/g, ' ')} | ${about}${l.plays ? '' : ' | DOES NOT PLAY IN FULL'}${l.judge ? ` | judge: ${l.judge}` : ''}`);
    for (const f of mine) out.push(`      ${f.kind}: ${f.text}`);
  }
  for (const f of check.findings.filter((x) => x.line === undefined)) out.push(`   ${f.kind}: ${f.text}${f.judge ? ` (judge: ${f.judge})` : ''}`);
  if (!standsAsIs(check)) {
    out.push('   as they should stand:');
    for (const s of check.stand) out.push(`      ${s.text.replace(/\s*\n\s*/g, ' ')}   [${s.note}]`);
    for (const s of check.out) out.push(`      out: ${s.text.replace(/\s*\n\s*/g, ' ')}   [${s.note}]`);
  }
  return out.join('\n');
}

export type Counts = Record<Kind, number> & { comments: number; lines: number; withFinding: number };

export const noCounts = (): Counts => ({ comments: 0, lines: 0, withFinding: 0, UNLIKELY: 0, CRITICAL: 0, ORDER: 0, MARK: 0, WEAK: 0, CLAIM: 0, ABSENT: 0, LATER: 0, 'NOT KNOWN': 0, WON: 0 });

/** A comment's findings counted; `withFinding` counts it when a rule is broken or a judgement is to be looked at. */
export function count(into: Counts, check: CommentCheck): Counts {
  into.comments++;
  into.lines += check.lines.length;
  for (const f of check.findings) into[f.kind]++;
  if (check.findings.some((f) => f.kind !== 'LATER' && f.kind !== 'ABSENT' && f.kind !== 'WON')) into.withFinding++;
  return into;
}

export const countsText = (c: Counts): string =>
  `${c.comments} comment(s) with ${c.lines} clickable line(s): ${c.UNLIKELY} UNLIKELY, ${c.CRITICAL} CRITICAL (a judgement each), ${c.ORDER} ORDER, ${c.MARK} MARK, ${c.WEAK} WEAK, ${c.CLAIM} CLAIM${c['NOT KNOWN'] ? `, ${c['NOT KNOWN']} NOT KNOWN` : ''}; ${c.withFinding} comment(s) to look at. Information: ${c.ABSENT} likely repl${c.ABSENT === 1 ? 'y' : 'ies'} with no line at a line's last move, ${c.LATER} later move(s) of the opponent's under ${100 * UNLIKELY}% by Maia${c.WON ? `, ${c.WON} WON (a move of ours behind another while both win by ${WON_CP / 100} or more: not a finding)` : ''}.`;

/** What the check stands on, for the head of its output. */
export function settingsText(o: { engine: string; nodes: number; measure: string; measureNodes: number; maiaElo: number; explorer?: string }): string {
  return [
    ...(o.explorer ? [`Games: ${o.explorer}.`] : []),
    `Likelihood: the move's share of the games from ${PE_DEFAULTS.maiaUntil} games at its position (the owner's filter), the games with Maia as up to ${PE_DEFAULTS.maiaWeight} games from ${PE_DEFAULTS.maiaOnlyBelow} to ${PE_DEFAULTS.maiaUntil - 1}, Maia alone under ${PE_DEFAULTS.maiaOnlyBelow}; Maia 3 (23M, reading the line) at ${o.maiaElo}, as the explorer panel and Practical.`,
    `UNLIKELY: under ${100 * UNLIKELY}% and not critical. CRITICAL (a judgement, "look first"): a move of ours in the line is hard (the difficulty measure, ${o.measure} at ${o.measureNodes.toLocaleString('en')} nodes) or an only move (the engine's second move gives up ${ONLY_GAP} win% or more, and Maia has under ${100 * OBVIOUS}% of players finding ours), or the opponent holds only by an only move of theirs and the line ends level (our win chance ${LEVEL}% or less).`,
    `ORDER: the lines at one position by likelihood times what a natural wrong answer of ours costs (the measure's expected loss for the hardest of our first three moves in the line, never below ${COST_FLOOR}); out of order from a factor of ${ORDER_SLACK}, for a line that stays.`,
    `MARK: a move of ours shown as what not to play (it stands where the repertoire plays another move, or is marked) by the win% it gives up against the engine's best, on the app's bands for a game's moves (over 5 ?!, over 10 ?, over 15 ??) and the eval bar's win%, with the game review's steeper win% beside it; CLAIM: such a move that gives up 5 or less; WEAK: any other move of ours in a line that gives up more than 5 (a move not to play named so only in words, or a weak answer). ${o.engine} at ${o.nodes.toLocaleString('en')} nodes, one thread, the two moves in one search.`,
    `ABSENT and LATER are information, not one of the three rules.`,
  ].join('\n');
}

/* ------------------------------------------------------------------ the sweep's report */

export interface Whose {
  /** Whose text: the owner's own, or a session's. */
  by: 'owner' | 'session' | 'unknown';
  /** How that is known: his original file, his device's commit, a session's commit, or older than the history at hand. */
  how: string;
}

/** Whose a comment is, as a row says it: "his (…)", "a session's (…)", or "unknown writer (…)", never a guess (§5.233). */
export function writerWords(w: Whose): string {
  return w.by === 'owner' ? `his (${w.how})` : w.by === 'session' ? `a session's (${w.how})` : `unknown writer (${w.how})`;
}

export interface SweepComment {
  cid: string;
  chapter: string;
  subtree: string;
  /** The commented move's line, in full from move 1, and as SANs. */
  line: string;
  path: string[];
  text: string;
  whose: Whose;
  /** Per line of the comment (by its index), whose it is. */
  lineWhose: Record<number, Whose>;
  check: CommentCheck;
}

export const whoseText = (w: Whose): string => (w.by === 'owner' ? `HIS OWN (${w.how}): a change is a proposal to him` : w.by === 'session' ? `a session's (${w.how})` : `of no known writer (${w.how}): treated as his, a change is a proposal to him`);

/** The sweep as a file for the owner and the next session: the counts by chapter and subtree, then every comment with a finding. */
export function sweepReport(o: { title: string; intro: string[]; settings: string; comments: readonly SweepComment[] }): string {
  const out = [`# ${o.title}`, '', ...o.intro, '', '## How it was measured', '', ...o.settings.split('\n').map((l) => `- ${l}`), ''];
  const total = noCounts();
  const rows: string[] = [];
  const keys: string[] = [];
  const by = new Map<string, { chapter: string; subtree: string; counts: Counts }>();
  for (const c of o.comments) {
    const key = `${c.cid}|${c.subtree}`;
    if (!by.has(key)) {
      by.set(key, { chapter: c.chapter, subtree: c.subtree, counts: noCounts() });
      keys.push(key);
    }
    count(by.get(key)!.counts, c.check);
    count(total, c.check);
  }
  const row = (name: string, c: Counts) => `| ${name} | ${c.comments} | ${c.lines} | ${c.withFinding} | ${c.UNLIKELY} | ${c.CRITICAL} | ${c.ORDER} | ${c.MARK} | ${c.WEAK} | ${c.CLAIM} | ${c['NOT KNOWN']} | ${c.ABSENT} | ${c.LATER} |`;
  let chapter = '';
  for (const key of keys) {
    const g = by.get(key)!;
    if (g.chapter !== chapter) {
      chapter = g.chapter;
      const sum = noCounts();
      for (const c of o.comments.filter((x) => x.chapter === chapter)) count(sum, c.check);
      rows.push(row(`**${chapter}**`, sum));
    }
    if (g.subtree) rows.push(row(g.subtree, g.counts));
  }
  out.push('## Counts', '', '| Chapter, subtree | Comments with lines | Lines | Comments to look at | UNLIKELY | CRITICAL | ORDER | MARK | WEAK | CLAIM | NOT KNOWN | ABSENT (info) | LATER (info) |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|', row('**The study**', total), ...rows, '');
  const mine = (c: SweepComment) => c.check.findings.some((f) => f.kind !== 'LATER' && f.kind !== 'ABSENT');
  const owner = o.comments.filter((c) => mine(c) && c.whose.by === 'owner').length;
  const unknown = o.comments.filter((c) => mine(c) && c.whose.by === 'unknown').length;
  out.push(`Of the ${total.withFinding} comments to look at, ${owner} are the owner's own text (a change there is only ever a proposal to him)${unknown ? `, ${unknown} have no known writer (the reason with each: a shallow checkout, or a text from before the data repo in neither his original file nor a session's kept ops; treated as his)` : ''} and ${total.withFinding - owner - unknown} a session's.`, '');
  out.push('## The comments to look at', '');
  chapter = '';
  let subtree = '';
  for (const c of o.comments.filter(mine)) {
    if (c.chapter !== chapter) {
      chapter = c.chapter;
      subtree = '';
      out.push(`### ${chapter}`, '');
    }
    if (c.subtree !== subtree) {
      subtree = c.subtree;
      if (subtree) out.push(`#### ${subtree}`, '');
    }
    out.push(`**${c.line}**`, '', `- The text is ${whoseText(c.whose)}.`, `- As it stands: ${c.text.replace(/\s*\n\s*/g, ' ')}`);
    for (const l of c.check.lines) {
      const fs = c.check.findings.filter((f) => f.line === l.index);
      const about = l.plan ? 'a plan: not judged' : l.first ? `${l.first.label} ${l.first.words}` : l.notToPlay ? 'what not to play' : 'starts with our move';
      const w = c.lineWhose[l.index];
      out.push(`- ${l.parent !== undefined ? 'Branch ' : ''}\`${l.text.replace(/\s*\n\s*/g, ' ')}\`: ${about}${fs.length ? '' : '. No finding'}${w && w.by !== c.whose.by ? `. This line is ${whoseText(w)}` : ''}${l.judge ? `. The judge: ${l.judge}` : ''}.`);
      for (const f of fs) out.push(`  - **${f.kind}**: ${f.text}`);
    }
    for (const f of c.check.findings.filter((x) => x.line === undefined)) out.push(`- **${f.kind}**: ${f.text}${f.judge ? ` The judge: ${f.judge}.` : ''}`);
    if (!standsAsIs(c.check)) {
      out.push('- As the lines should stand:');
      c.check.stand.forEach((s, i) => out.push(`  ${i + 1}. \`${s.text.replace(/\s*\n\s*/g, ' ')}\` (${s.note})`));
      for (const s of c.check.out) out.push(`  - out: \`${s.text.replace(/\s*\n\s*/g, ' ')}\` (${s.note})`);
    } else out.push('- The lines stand as they should: nothing to move, drop or mark.');
    out.push('');
  }
  return `${out.join('\n').trimEnd()}\n`;
}
