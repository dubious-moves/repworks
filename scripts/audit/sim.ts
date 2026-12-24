// Two systems compared by simulated games (PLAN.md §5.297, the batch sim-h2-2026-12-18): from every position where the
// two systems' moves of ours differ (a root), weighted by how often the games reach it, games are played with our side
// on the system's own moves, the opponent's moves drawn from the games' shares where a position has enough games and
// from Maia's policy where it has not, and past a line's end both sides as Maia at one rating and temperature, to mate,
// a draw rule or a judge after a fixed number of plies. Pure: the players (the games, Maia, the judge) are passed in.
//
// Common random numbers: every random draw is a function of the game's seed, the position, how often the game has met
// it and the side's stream, never of the move number. The two systems play with the same seeds, so a game that meets
// the same position in both goes on alike (a transposition gives the same game), and the difference between them has a
// small standard error. Inside the repertoire a choice's main move (its first branch) is played; its alternatives are
// not (`alternatives` names the roots that have one, for a run of its own).
import { Chess, type Position } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSan, parseSan } from 'chessops/san';
import { positionKeyOf } from '../../src/core/chess/positionKey.ts';
import type { Chapter } from '../../src/core/study/model.ts';
import { startPosition } from '../../src/core/study/tree.ts';
import { lineText } from '../../src/core/study/search.ts';
import { sideOf, visits, type Colour } from './study.ts';

/** A system's moves of ours by position (main move first, as the tree has them), and the positions it answers their moves at. */
export interface Book {
  side: Colour;
  /** Our moves (SAN, as chessops writes them) at each position, the main move first. */
  ours: Map<string, string[]>;
  /** Positions with the opponent to move where the system goes on with at least one of their moves (a line goes on there). */
  goesOn: Set<string>;
}

/**
 * A system's book from its chapters: every chapter of the side, `first` (a chapter id) read first so that its main
 * move is the main move where another chapter has the position too. Comment lines are not the system's moves.
 */
export function bookOf(chapters: readonly Chapter[], side: Colour = 'white', first?: string): Book {
  const ordered = [...chapters.filter((c) => c.id === first), ...chapters.filter((c) => c.id !== first)].filter((c) => sideOf(c) === side);
  const ours = new Map<string, string[]>();
  const goesOn = new Set<string>();
  for (const c of ordered) {
    for (const v of visits(c)) {
      const key = positionKeyOf(v.before);
      if (!v.ours) {
        goesOn.add(key);
        continue;
      }
      const move = parseSan(v.before, v.node.san);
      if (!move) continue;
      const san = makeSan(v.before, move);
      const at = ours.get(key);
      if (!at) ours.set(key, [san]);
      else if (!at.includes(san)) at.push(san);
    }
  }
  return { side, ours, goesOn };
}

/** A system's book from the chapter it is compared by: every chapter of that chapter's side, that chapter read first. */
export const bookFrom = (chapters: readonly Chapter[], chapter: Chapter): Book => bookOf(chapters, sideOf(chapter), chapter.id);

/** A score or a share of points from White's side (0 to 1) as our side's. */
export const sideScore = (white: number, side: Colour): number => (side === 'white' ? white : 1 - white);

/** Our side's share of the points in the games at a position (0 to 1). */
export const gamesScore = (g: { total: number; white: number; draws: number }, side: Colour): number => sideScore((g.white + g.draws / 2) / g.total, side);

/** A distribution of moves (SAN), most likely first. */
export type Dist = { san: string; p: number }[];

/** The games at a position: each move's count (undefined: not known, as past the index's plies). */
export type GamesAt = { total: number; white: number; draws: number; black: number; moves: { san: string; games: number }[] } | undefined;

export interface Players {
  games(fen: string): Promise<GamesAt>;
  /** Maia's policy and the side to move's expected score (0 to 1), at a rating for both sides. */
  maia(pos: Position, elo: number, before: readonly string[]): Promise<{ policy: Dist; value: number }>;
  /** White's win chance (0 to 1) by the judge, and its words ("+0.42 at 100,000 nodes"). */
  judge(fen: string): Promise<{ white: number; text: string }>;
}

/** The opponent's move inside the repertoire: the games' shares where the position has `minGames`, else Maia's policy. */
export async function theirDist(p: Players, pos: Position, fen: string, before: readonly string[], elo: number, minGames: number): Promise<{ dist: Dist; from: 'games' | 'maia' }> {
  const g = await p.games(fen);
  if (g && g.total >= minGames) {
    const dist = gamesDist(g);
    if (dist.length) return { dist, from: 'games' };
  }
  return { dist: (await p.maia(pos, elo, before)).policy, from: 'maia' };
}

/** The games' moves as shares, the most played first (SAN breaks ties), so a draw picks the same move whoever asks. */
export function gamesDist(g: NonNullable<GamesAt>): Dist {
  const moves = g.moves.filter((m) => m.games > 0);
  const sum = moves.reduce((s, m) => s + m.games, 0);
  return moves
    .map((m) => ({ san: m.san, p: m.games / sum }))
    .sort((a, b) => b.p - a.p || (a.san < b.san ? -1 : 1));
}

/** A distribution at a temperature: p^(1/T) renormalized (T 1 as it is; near 0 the top move). */
export function tempered(d: Dist, temp: number): Dist {
  if (temp === 1 || !d.length) return d;
  if (temp <= 0.01) return [{ san: d[0]!.san, p: 1 }];
  const w = d.map((m) => Math.pow(m.p, 1 / temp));
  const z = w.reduce((s, x) => s + x, 0);
  return d.map((m, i) => ({ san: m.san, p: w[i]! / z }));
}

/** The move a draw `u` (0 to 1) picks from a distribution, in its order. */
export function pick(d: Dist, u: number): string | undefined {
  if (!d.length) return undefined;
  const z = d.reduce((s, m) => s + m.p, 0);
  let r = u * z;
  for (const m of d) {
    r -= m.p;
    if (r < 0) return m.san;
  }
  return d[d.length - 1]!.san;
}

/** FNV-1a over a text, then a mix: a draw in [0, 1) that depends on the text alone. */
export function unit(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** The draw for a side's move: the game's seed, the position, the times the game has met it before, the stream. */
export const drawFor = (seed: number, key: string, met: number, stream: string): number => unit(`${seed}|${key}|${met}|${stream}`);

export interface SimSettings {
  /** Maia's rating, both sides (and the opponent inside the repertoire where the games are thin). */
  elo: number;
  /** The opponent's rating apart, inside the repertoire and past its end (puzzles, PLAN.md §5.298: a weak opponent's slips). */
  theirElo?: number;
  /** Maia's temperature past the line end (both sides, or ours where `theirTemp` is given). */
  temp: number;
  /** The opponent's temperature past the line end, when it differs (1: as people blunder). */
  theirTemp?: number;
  /** Plies past the line end before the judge decides. */
  plies: number;
  /** Games a position needs for its shares to be read (fewer: Maia's policy). */
  minGames: number;
  /** At most this many plies inside the repertoire (a guard; a book is never this deep). */
  maxBook?: number;
  /** Our side in a game without a book (the calibration's; White by default). A book's own side goes before it. */
  side?: Colour;
}

export type Left = 'line end' | 'their move' | 'never';
export type Ending = 'mate' | 'stalemate' | 'threefold' | 'fifty moves' | 'material' | 'judged';

export interface Game {
  seed: number;
  /** The moves from the root (SAN). */
  sans: string[];
  /** Plies played inside the repertoire. */
  book: number;
  /** How the repertoire was left: at a line's end (our move made, no reply drilled), at a move of theirs it does not answer, or never. */
  left: Left;
  /** The position where it was left (the opponent's move made, or ours). */
  leftFen?: string;
  /** Moves of theirs inside the repertoire drawn from Maia (thin games) rather than the games. */
  maiaInBook: number;
  ending: Ending;
  /** Our score, 0 to 1 (the judge's win chance where judged). */
  score: number;
  /** Where judged: the judge's words, and Maia's own value for our side at the same position. */
  judge?: string;
  maiaScore?: number;
}

export interface Start {
  fen: string;
  /** The positions that led to it, oldest first (FENs), for a Maia that reads them. */
  before: string[];
}

/**
 * One game from a start, our side on `book` (no book: Maia from the start, as the calibration plays), seeded by `seed`.
 * The score is our side's.
 */
export async function playGame(start: Start, book: Book | undefined, seed: number, s: SimSettings, p: Players): Promise<Game> {
  const pos = Chess.fromSetup(parseFen(start.fen).unwrap()).unwrap();
  const side: Colour = book?.side ?? s.side ?? 'white';
  const before = [...start.before];
  const met = new Map<string, number>();
  const sans: string[] = [];
  let inBook = book !== undefined;
  let left: Left = book ? 'never' : 'line end';
  let leftFen: string | undefined = book ? undefined : start.fen;
  let bookPlies = 0;
  let past = 0;
  let maiaInBook = 0;
  const ours = (x: number) => sideScore(x, side);
  const end = (ending: Ending, white: number, extra: Partial<Game> = {}): Game => ({ seed, sans, book: bookPlies, left, ...(leftFen ? { leftFen } : {}), maiaInBook, ending, score: ours(white), ...extra });
  const leave = (how: Left, fen: string) => {
    inBook = false;
    left = how;
    leftFen = fen;
  };
  for (;;) {
    const key = positionKeyOf(pos);
    const seen = (met.get(key) ?? 0) + 1;
    met.set(key, seen);
    if (pos.isCheckmate()) return end('mate', pos.turn === 'white' ? 0 : 1);
    if (pos.isStalemate()) return end('stalemate', 0.5);
    if (pos.isInsufficientMaterial()) return end('material', 0.5);
    if (seen >= 3) return end('threefold', 0.5);
    if (pos.halfmoves >= 100) return end('fifty moves', 0.5);
    const fen = makeFen(pos.toSetup());
    if (inBook && bookPlies >= (s.maxBook ?? 300)) leave('line end', fen);
    if (!inBook && past >= s.plies) {
      const j = await p.judge(fen);
      const m = await p.maia(pos, s.elo, before);
      const maiaWhite = pos.turn === 'white' ? m.value : 1 - m.value;
      return end('judged', j.white, { judge: j.text, maiaScore: ours(maiaWhite) });
    }
    let san: string | undefined;
    if (inBook && book) {
      if (pos.turn === side) {
        san = book.ours.get(key)?.[0];
        if (!san) leave(sans.length ? 'their move' : 'line end', fen);
      } else if (!book.goesOn.has(key)) leave('line end', fen);
      else {
        const t = await theirDist(p, pos, fen, before, s.theirElo ?? s.elo, s.minGames);
        if (t.from === 'maia') maiaInBook++;
        san = pick(t.dist, drawFor(seed, key, seen, 'theirs'));
      }
    }
    if (!inBook) {
      const temp = pos.turn !== side && s.theirTemp !== undefined ? s.theirTemp : s.temp;
      const m = await p.maia(pos, pos.turn !== side && s.theirElo !== undefined ? s.theirElo : s.elo, before);
      san = pick(tempered(m.policy, temp), drawFor(seed, key, seen, pos.turn === side ? 'ours' : 'theirs'));
    }
    const move = san !== undefined ? parseSan(pos, san) : undefined;
    if (!move) return end('judged', (await p.judge(fen)).white, { judge: 'no move to play' });
    sans.push(makeSan(pos, move));
    before.push(fen);
    pos.play(move);
    if (inBook) bookPlies++;
    else past++;
  }
}

/* ------------------------------------------------------------------ the roots */

export interface Root {
  /** The position where the systems' moves of ours differ. */
  key: string;
  fen: string;
  /** The most likely line into it from the start, as text from move 1. */
  line: string;
  before: string[];
  /** How often a game of ours reaches it (over every order), 0 to 1. */
  reach: number;
  /** Each system's moves there (main first; none where its line ends). */
  moves: string[][];
}

export interface RootWalk {
  roots: Root[];
  /** Reach of the games that leave both systems at the same place (no difference there). */
  same: number;
  /** Reach not followed: under `minReach` on the way. */
  dropped: number;
  /** Positions of theirs whose shares came from Maia (thin games). */
  maiaShares: number;
}

/**
 * Every position where the systems' main moves of ours differ, walked from the start over every order: our side on
 * the moves both systems share, their side over the games' shares (Maia's policy where thin), each root's reach
 * summed over its orders. A walk stops at a root, where both systems leave the repertoire, and under `minReach`.
 */
export async function findRoots(books: readonly Book[], start: Position, p: Players, o: { elo: number; minGames: number; minReach: number; maxPlies?: number }): Promise<RootWalk> {
  const side = books[0]!.side;
  type At = { pos: Position; reach: number; best: number; line: string[]; before: string[] };
  let frontier = new Map<string, At>([[positionKeyOf(start), { pos: start.clone(), reach: 1, best: 1, line: [], before: [] }]]);
  const roots = new Map<string, Root>();
  const startFen = makeFen(start.toSetup());
  let same = 0;
  let dropped = 0;
  let maiaShares = 0;
  const inSome = (key: string, turnOurs: boolean) => (turnOurs ? books.some((b) => b.ours.has(key)) : books.some((b) => b.goesOn.has(key)));
  for (let ply = 0; frontier.size && ply < (o.maxPlies ?? 200); ply++) {
    const next = new Map<string, At>();
    const add = (pos: Position, reach: number, from: At, san: string, fen: string) => {
      const key = positionKeyOf(pos);
      const have = next.get(key);
      const best = from.best * (reach / from.reach);
      if (!have) next.set(key, { pos, reach, best, line: [...from.line, san], before: [...from.before, fen] });
      else {
        have.reach += reach;
        if (best > have.best) Object.assign(have, { best, line: [...from.line, san], before: [...from.before, fen] });
      }
    };
    for (const [key, at] of frontier) {
      const fen = makeFen(at.pos.toSetup());
      if (at.pos.turn === side) {
        const moves = books.map((b) => b.ours.get(key) ?? []);
        const mains = moves.map((m) => m[0]);
        if (mains.every((m) => m === undefined)) {
          same += at.reach;
          continue;
        }
        if (mains.some((m) => m !== mains[0])) {
          const r = roots.get(key);
          if (r) r.reach += at.reach;
          else roots.set(key, { key, fen, line: lineText(Chess.fromSetup(parseFen(startFen).unwrap()).unwrap(), at.line), before: at.before, reach: at.reach, moves });
          continue;
        }
        const move = parseSan(at.pos, mains[0]!)!;
        const after = at.pos.clone();
        after.play(move);
        add(after, at.reach, at, mains[0]!, fen);
      } else {
        if (!inSome(key, false)) {
          same += at.reach;
          continue;
        }
        const t = await theirDist(p, at.pos, fen, at.before, o.elo, o.minGames);
        if (t.from === 'maia') maiaShares++;
        let rest = at.reach;
        for (const m of t.dist) {
          const reach = at.reach * m.p;
          rest -= reach;
          const move = parseSan(at.pos, m.san);
          if (!move) continue;
          const after = at.pos.clone();
          after.play(move);
          const k = positionKeyOf(after);
          if (!inSome(k, true)) same += reach;
          else if (reach < o.minReach) dropped += reach;
          else add(after, reach, at, m.san, fen);
        }
        same += Math.max(0, rest);
      }
    }
    frontier = next;
  }
  for (const at of frontier.values()) dropped += at.reach;
  return { roots: [...roots.values()].sort((a, b) => b.reach - a.reach), same, dropped, maiaShares };
}

/* ------------------------------------------------------------------ the numbers */

export interface Paired {
  n: number;
  /** Each system's mean score, in points (0 to 100). */
  means: number[];
  /** Each system's standard error, in points. */
  ses: number[];
  /** The first system less the second, and its standard error by pairs (common random numbers). */
  diff: number;
  diffSe: number;
}

/** Scores of the same seeds under two systems, as points. */
export function paired(a: readonly number[], b: readonly number[]): Paired {
  const n = Math.min(a.length, b.length);
  const mean = (x: readonly number[]) => x.slice(0, n).reduce((s, v) => s + v, 0) / n;
  const se = (x: readonly number[]) => {
    const m = mean(x);
    return n > 1 ? Math.sqrt(x.slice(0, n).reduce((s, v) => s + (v - m) ** 2, 0) / (n - 1) / n) : NaN;
  };
  const d = a.slice(0, n).map((v, i) => v - b[i]!);
  return { n, means: [mean(a) * 100, mean(b) * 100], ses: [se(a) * 100, se(b) * 100], diff: mean(d) * 100, diffSe: se(d) * 100 };
}

/** Roots' paired numbers weighted by reach: each system's weighted score and the difference, with standard errors. */
export function weighted(rows: readonly { reach: number; p: Paired }[]): Paired & { reach: number } {
  const live = rows.filter((r) => r.p.n > 1);
  const total = live.reduce((s, r) => s + r.reach, 0);
  const w = live.map((r) => r.reach / total);
  const sum = (f: (r: (typeof live)[number]) => number) => live.reduce((s, r, i) => s + w[i]! * f(r), 0);
  const se = (f: (r: (typeof live)[number]) => number) => Math.sqrt(live.reduce((s, r, i) => s + (w[i]! * f(r)) ** 2, 0));
  return {
    n: live.reduce((s, r) => s + r.p.n, 0),
    reach: total,
    means: [sum((r) => r.p.means[0]!), sum((r) => r.p.means[1]!)],
    ses: [se((r) => r.p.ses[0]!), se((r) => r.p.ses[1]!)],
    diff: sum((r) => r.p.diff),
    diffSe: se((r) => r.p.diffSe),
  };
}

/**
 * Games for each root, about proportional to its reach (at least `min`), `total` in all: the allocation that makes the
 * weighted difference's standard error smallest when the roots' spreads are alike.
 */
export function allocate(reaches: readonly number[], total: number, min: number): number[] {
  const sum = reaches.reduce((s, r) => s + r, 0);
  return reaches.map((r) => Math.max(min, Math.round((total * r) / sum)));
}


/* ------------------------------------------------------------------ records and summaries */

export interface Rec extends Game {
  label: string;
  root: string;
  system: string;
  i: number;
}

export interface CalRec {
  setting: string;
  elo: number;
  temp: number;
  pos: number;
  line: string;
  games: number;
  gamesScore: number;
  score: number;
  maiaScore?: number;
}

/** By setting: the mean of (simulated - games) over positions, and the spread of the per-position gap net of the simulation's own noise. */
export function calibRows(recs: readonly CalRec[]): { setting: string; elo: number; temp: number; n: number; positions: number; bias: number; rmse: number; netRmse: number; maiaBias: number }[] {
  const by = new Map<string, CalRec[]>();
  for (const r of recs) by.set(r.setting, [...(by.get(r.setting) ?? []), r]);
  return [...by.entries()].map(([setting, rs]) => {
    const pos = new Map<number, CalRec[]>();
    for (const r of rs) pos.set(r.pos, [...(pos.get(r.pos) ?? []), r]);
    const gaps: number[] = [];
    const noise: number[] = [];
    const mgaps: number[] = [];
    for (const g of pos.values()) {
      const m = g.reduce((s, r) => s + r.score, 0) / g.length;
      const v = g.length > 1 ? g.reduce((s, r) => s + (r.score - m) ** 2, 0) / (g.length - 1) : 0;
      gaps.push(m - g[0]!.gamesScore);
      noise.push(v / g.length);
      const mm = g.filter((r) => r.maiaScore !== undefined);
      if (mm.length) mgaps.push(mm.reduce((s, r) => s + r.maiaScore!, 0) / mm.length - g[0]!.gamesScore);
    }
    const mean = (x: number[]) => x.reduce((s, v) => s + v, 0) / (x.length || 1);
    const ms = mean(gaps.map((g) => g * g));
    return { setting, elo: rs[0]!.elo, temp: rs[0]!.temp, n: rs.length, positions: pos.size, bias: mean(gaps) * 100, rmse: Math.sqrt(ms) * 100, netRmse: Math.sqrt(Math.max(0, ms - mean(noise))) * 100, maiaBias: mean(mgaps) * 100 };
  });
}

/** Each root's pairs (system 0 against system 1) and the weighted whole. */
export function summarize(roots: readonly Root[], recs: readonly Rec[], names: readonly string[]): Paired & { reach: number; rows: { root: Root; p: Paired }[] } {
  const rows = roots.map((root) => {
    const by = names.map((n) => new Map(recs.filter((r) => r.root === root.key && r.system === n).map((r) => [r.seed, r.score])));
    const seeds = [...by[0]!.keys()].filter((s) => by[1]!.has(s)).sort((a, b) => a - b);
    return { root, reach: root.reach, p: paired(seeds.map((s) => by[0]!.get(s)!), seeds.map((s) => by[1]!.get(s)!)) };
  });
  return { ...weighted(rows), rows };
}

/** A game as PGN movetext from its start: "7. h4 Nc6 8. h5 …". */
export function movetext(start: Start, sans: readonly string[]): string {
  return lineText(Chess.fromSetup(parseFen(start.fen).unwrap()).unwrap(), sans);
}

/** A chapter's start, for the root walk. */
export const chapterStart = (c: Chapter): Position | undefined => startPosition(c);
