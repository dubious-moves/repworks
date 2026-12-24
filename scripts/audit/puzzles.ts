// Puzzles mined from games (PLAN.md §5.298, the batch puzzles-h2-2026-12-19): the rules of Lichess's puzzle generator
// (lichess-puzzler's `generator.py`: `analyze_position`, `cook_advantage`, `cook_mate`, `is_valid_attack`) on a game's
// positions, the plain themes of its tagger, and a difficulty from Maia's chance of finding the solution. Pure: the
// engine is passed in, its node count fixed by the caller, so a puzzle is the same on every run.
//
// - **A candidate**: after a move, the side to move (the solver) is clearly better than before it: its win chance by
//   Lichess's curve up by `drop` points (lichess-puzzler: 0.6 on its -1..1 scale, 30 points here), to at least `minCp`;
//   not already far ahead before the move (`tooWinningCp`), not already up in material; under `clearCp` only where the
//   solver is down material (the gain is a winning back). A mate in `mateSoon` or fewer after such a jump is a mate
//   candidate (lichess-puzzler takes a mate without the jump; here every puzzle follows a move that gave up a lot).
// - **The solution**: the solver's best move at each step, each an only move (the best's win chance `onlyGap` points
//   above the second's, lichess-puzzler's 0.7, 35 points; a mate in one where the second move does not win as well,
//   its `is_valid_mate_in_one`), the opponent's best reply
//   between; it ends where the solver's best is no longer an only move (the gain is secured), and a line whose
//   advantage falls under `minCp` on the way is no puzzle. A mate's every move of the solver mates soonest and alone.
//   The trailing reply and any last move with no second legal move are trimmed off.
// - **Not a puzzle**: one move of the solver's that is not a mate (a material grab), and a recapture on the square the
//   mistake landed on after which the solution wins nothing more (only a recapture).
import { Chess, castlingSide, normalizeMove, type Position } from 'chessops/chess';
import { attacks, between, ray } from 'chessops/attacks';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSan } from 'chessops/san';
import type { Color, Move, NormalMove, Role, Square } from 'chessops/types';
import { makeSquare, opposite, parseSquare, parseUci, squareFile, squareRank } from 'chessops/util';
import { positionKeyOf } from '../../src/core/chess/positionKey.ts';
import type { Score } from '../../src/core/engine/uci.ts';
import { whiteShare } from '../../src/core/engine/winning.ts';

/** An engine line: its score from White's side and its first move (UCI as engines write it: castling e1g1). */
export interface EngineLine {
  score: Score;
  move: string;
}

export interface PuzzleEngine {
  /** A position's score from White's side at the scan's node count (every position of every game). */
  scan(fen: string): Promise<Score>;
  /** The best `n` lines, best first, at the solution's node count (the candidates only). */
  best(fen: string, n: number): Promise<EngineLine[]>;
  /**
   * A hard-puzzle run's gate (§5.302), asked of a candidate's position before its solution is searched (the caller
   * finds the solver's likely first move as cheaply as it can): false refuses it as `easy first move`, unsolved. None:
   * every candidate solved.
   */
  hardEnough?(fen: string): Promise<boolean>;
  /**
   * A cheap first look at a mistake tried beside a game's move (`branchesOf`, §5.302): its position scanned at a small
   * node count; the full scan only where the solver gains `jump` points of win chance on the position before (its full
   * scan) and stands at `win` or more. A skip is counted as `prescreen`. None: every mistake tried is scanned in full.
   */
  prescan?: { scan(fen: string): Promise<Score>; jump: number; win: number };
}

export interface PuzzleRules {
  /** The solver's win chance up by this many points across the opponent's move (Lichess's curve, 0 to 100). */
  drop: number;
  /** The solver's score after the move, at least (centipawns), and all through the solution. */
  minCp: number;
  /** Under this the solver must be down material at the puzzle's start. */
  clearCp: number;
  /** Over this before the move, the solver was already winning: no puzzle. */
  tooWinningCp: number;
  /** An only move: the best's win chance this many points above the second's. */
  onlyGap: number;
  /** A mate in one is an only move where the second move's win chance is at most this (lichess-puzzler: 0.6 on -1..1). */
  mateSecond: number;
  /** A mate in this many moves or fewer is a mate puzzle. */
  mateSoon: number;
  /** At most this many plies in a solution (a guard). */
  maxPlies: number;
}

export const LICHESS_RULES: PuzzleRules = { drop: 30, minCp: 200, clearCp: 400, tooWinningCp: 300, onlyGap: 35, mateSecond: 80, mateSoon: 15, maxPlies: 21 };

/* ------------------------------------------------------------------ scores and material */

/** A score from a side's view as one number: centipawns, a mate as ±(100,000 less its moves). */
export function povCp(score: Score, side: Color): number {
  const sign = side === 'white' ? 1 : -1;
  if (score.mate !== undefined) {
    if (score.mate === 0) return 0;
    return sign * Math.sign(score.mate) * (100_000 - Math.abs(score.mate));
  }
  return sign * score.cp;
}

/** A side's win chance, 0 to 100, by Lichess's curve. */
export const winOf = (score: Score, side: Color): number => (side === 'white' ? whiteShare(score) : 100 - whiteShare(score));

/** The mate a side gives (moves), when the score is one for it. */
export const mateFor = (score: Score, side: Color): number | undefined => (score.mate !== undefined && score.mate !== 0 && Math.sign(score.mate) === (side === 'white' ? 1 : -1) ? Math.abs(score.mate) : undefined);

export const VALUE: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };

/** A side's material less the other's (pawn 1, knight and bishop 3, rook 5, queen 9). */
export function materialDiff(pos: Position, side: Color): number {
  let d = 0;
  for (const sq of pos.board.occupied) {
    const p = pos.board.get(sq)!;
    d += (p.color === side ? 1 : -1) * VALUE[p.role];
  }
  return d;
}

/* ------------------------------------------------------------------ positions and moves */

export const posOf = (fen: string): Position => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
export const fenOf = (pos: Position): string => makeFen(pos.toSetup());

/** An engine's UCI as a move of this position (castling as chessops has it), or undefined when it is not legal. */
export function moveOf(pos: Position, uci: string): Move | undefined {
  const m = parseUci(uci);
  if (!m) return undefined;
  const n = normalizeMove(pos, m);
  return pos.isLegal(n) ? n : undefined;
}

/** A move as standard UCI (castling e1g1, as Lichess and its puzzles write it). */
export function stdUci(pos: Position, move: Move): string {
  const side = castlingSide(pos, move);
  if (side && 'from' in move) return `${makeSquare(move.from)}${side === 'h' ? 'g' : 'c'}${makeSquare(move.from)[1]}`;
  const m = move as NormalMove;
  return `${makeSquare(m.from)}${makeSquare(m.to)}${m.promotion ? m.promotion[0] === 'k' ? 'n' : m.promotion[0] : ''}`;
}

/** The score of a position with no move to make (mate or stalemate), from White's side; undefined when there are moves. */
export function terminalScore(pos: Position): Score | undefined {
  if (pos.isCheckmate()) return { mate: pos.turn === 'white' ? -1 : 1 };
  if (pos.isStalemate() || pos.isInsufficientMaterial()) return { cp: 0 };
  return undefined;
}

/* ------------------------------------------------------------------ the candidates */

export type Skip = 'too winning' | 'up in material' | 'not clear' | 'no jump' | 'one legal move';

/**
 * Whether the position after a move is a candidate: `before` and `after` are the scans of the positions before and
 * after it (White's side). `mate` when the solver mates soon, `advantage` when it jumps, else why not.
 */
export function candidate(after: Position, before: Score, now: Score, r: PuzzleRules = LICHESS_RULES): { kind: 'mate' | 'advantage' } | { skip: Skip } {
  const solver = after.turn;
  if (legalCount(after) < 2) return { skip: 'one legal move' };
  const prev = povCp(before, solver);
  const score = povCp(now, solver);
  const mate = mateFor(now, solver);
  if (prev > r.tooWinningCp) return { skip: 'too winning' };
  if (materialDiff(after, solver) > 0) return { skip: 'up in material' };
  // Every puzzle follows a move that gave up a lot, a mate too (lichess-puzzler takes a mate without the jump).
  if (!(winOf(now, solver) > winOf(before, solver) + r.drop)) return { skip: 'no jump' };
  if (mate !== undefined && mate <= r.mateSoon) return { kind: 'mate' };
  if (score < r.minCp) return { skip: 'no jump' };
  if (score < r.clearCp && materialDiff(after, solver) > -1) return { skip: 'not clear' };
  return { kind: 'advantage' };
}

export function legalCount(pos: Position): number {
  let n = 0;
  for (const d of pos.allDests().values()) n += d.size();
  return n;
}

/* ------------------------------------------------------------------ the solution */

interface Step {
  /** The move played (standard UCI) and its SAN. */
  uci: string;
  san: string;
  /** The best line's score (White's side) and whether a second legal move existed. */
  score: Score;
  second: boolean;
}

/**
 * Whether the solver's best is an only move: no second move, or the second clearly worse (`onlyGap`). A mate in one
 * (lichess-puzzler's `is_valid_mate_in_one`): only where the second move does not win as well (its win chance at most
 * `mateSecond`); where the second is a mate in one too, the best move that does not mate decides (`'mates'`: ask again).
 */
export function onlyMove(lines: readonly EngineLine[], solver: Color, r: PuzzleRules = LICHESS_RULES): boolean | 'mates' {
  const [a, b] = lines;
  if (!a) return false;
  if (!b) return true;
  if (mateFor(a.score, solver) === 1) {
    if (mateFor(b.score, solver) === 1) return 'mates';
    if (winOf(b.score, solver) <= r.mateSecond) return true;
  }
  return winOf(a.score, solver) > winOf(b.score, solver) + r.onlyGap;
}

/** The mating moves in one of a position. */
export function matesInOne(pos: Position): number {
  let n = 0;
  for (const [from, tos] of pos.allDests()) {
    for (const to of tos) {
      const q = pos.clone();
      const m = { from, to, ...(pos.board.get(from)?.role === 'pawn' && (squareRank(to) === 0 || squareRank(to) === 7) ? { promotion: 'queen' as const } : {}) };
      q.play(m);
      if (q.isCheckmate()) n++;
    }
  }
  return n;
}

/** `onlyMove` with the engine asked again where two moves mate in one: the best move that does not mate must not win too. */
async function onlyMoveAt(pos: Position, lines: readonly EngineLine[], solver: Color, e: PuzzleEngine, r: PuzzleRules): Promise<boolean> {
  const o = onlyMove(lines, solver, r);
  if (o !== 'mates') return o;
  const more = await e.best(fenOf(pos), matesInOne(pos) + 1);
  const last = more[more.length - 1];
  return !(last && mateFor(last.score, solver) !== 1 && winOf(last.score, solver) > r.mateSecond);
}

async function advantageLine(pos: Position, solver: Color, e: PuzzleEngine, r: PuzzleRules, seen: Set<string>, depth: number): Promise<Step[] | null> {
  if (depth >= r.maxPlies) return [];
  const key = positionKeyOf(pos);
  if (seen.has(key)) return null;
  if (terminalScore(pos)) return [];
  const lines = await e.best(fenOf(pos), pos.turn === solver ? 2 : 1);
  const best = lines[0];
  if (!best) return [];
  if (pos.turn === solver && !(await onlyMoveAt(pos, lines, solver, e, r))) return [];
  if (povCp(best.score, solver) < r.minCp) return null;
  const move = moveOf(pos, best.move);
  if (!move) return null;
  const step: Step = { uci: stdUci(pos, move), san: makeSan(pos, move), score: best.score, second: lines.length > 1 };
  const next = pos.clone();
  next.play(move);
  const rest = await advantageLine(next, solver, e, r, new Set([...seen, key]), depth + 1);
  return rest === null ? null : [step, ...rest];
}

async function mateLine(pos: Position, solver: Color, e: PuzzleEngine, r: PuzzleRules, depth: number): Promise<Step[] | null> {
  if (pos.isCheckmate()) return [];
  if (pos.isEnd() || depth >= r.maxPlies) return null;
  let best: EngineLine | undefined;
  let second = false;
  if (pos.turn === solver) {
    const lines = await e.best(fenOf(pos), 2);
    best = lines[0];
    second = lines.length > 1;
    if (!best || mateFor(best.score, solver) === undefined) return null;
    if (!(await onlyMoveAt(pos, lines, solver, e, r))) return null;
  } else {
    best = (await e.best(fenOf(pos), 1))[0];
    if (!best) return null;
  }
  const move = moveOf(pos, best.move);
  if (!move) return null;
  const step: Step = { uci: stdUci(pos, move), san: makeSan(pos, move), score: best.score, second };
  const next = pos.clone();
  next.play(move);
  const rest = await mateLine(next, solver, e, r, depth + 1);
  return rest === null ? null : [step, ...rest];
}

export interface Solution {
  kind: 'mate' | 'advantage';
  /** Standard UCI and SAN, the solver's move first. */
  moves: string[];
  sans: string[];
  /** The last solver move's best score (White's side). */
  end: Score;
}

export type Refusal = 'no line' | 'one move' | 'only a recapture' | 'repeats' | 'easy first move';

/**
 * The solution from the solver's position (after the mistake), by the kind `candidate` gave; `seen` holds the game's
 * positions before it (a line back into one is a repetition, no puzzle). `lastTo` is the square the mistake landed on.
 */
export async function solve(fen: string, kind: 'mate' | 'advantage', e: PuzzleEngine, r: PuzzleRules = LICHESS_RULES, seen: ReadonlySet<string> = new Set(), lastTo?: string): Promise<Solution | { refused: Refusal }> {
  const pos = posOf(fen);
  const solver = pos.turn;
  if (e.hardEnough && !(await e.hardEnough(fen))) return { refused: 'easy first move' };
  let steps = kind === 'mate' ? await mateLine(pos, solver, e, r, 0) : await advantageLine(pos, solver, e, r, new Set(seen), 0);
  if (!steps) return { refused: 'no line' };
  if (kind === 'advantage') {
    while (steps.length && (steps.length % 2 === 0 || !steps[steps.length - 1]!.second)) steps = steps.slice(0, -1);
  }
  if (!steps.length) return { refused: 'no line' };
  const solution: Solution = { kind, moves: steps.map((s) => s.uci), sans: steps.map((s) => s.san), end: steps[steps.length - 1]!.score };
  if (kind === 'advantage' && steps.length === 1) return { refused: 'one move' };
  if (kind === 'advantage' && lastTo && onlyRecapture(pos, solution, lastTo)) return { refused: 'only a recapture' };
  return solution;
}

/** The first move takes back on the square the mistake landed on, and the rest of the line wins no more material. */
export function onlyRecapture(start: Position, s: Solution, lastTo: string): boolean {
  if (s.moves[0]!.slice(2, 4) !== lastTo) return false;
  if (!start.board.occupied.has(parseSquare(lastTo) ?? -1)) return false;
  const solver = start.turn;
  const p = start.clone();
  p.play(moveOf(p, s.moves[0]!)!);
  const afterRecapture = materialDiff(p, solver);
  for (const uci of s.moves.slice(1)) p.play(moveOf(p, uci)!);
  return !p.isCheckmate() && materialDiff(p, solver) <= afterRecapture;
}

/* ------------------------------------------------------------------ a game's puzzles */

export interface Found {
  /** The ply of the mistake in the game's moves (1: its first move). */
  ply: number;
  /** The position before the mistake, the mistake (standard UCI and SAN), and the solver's position. */
  previousFen: string;
  previousMove: string;
  previousSan: string;
  fen: string;
  solver: Color;
  kind: 'mate' | 'advantage';
  moves: string[];
  sans: string[];
  /** The solver's win chance before and after the mistake (the scan), and the solution's end (centipawns, the solver's side). */
  winBefore: number;
  winAfter: number;
  endCp: number;
  /** A mistake tried beside the game's own move (`branchesOf`): Maia's chance of it at the rating asked. */
  chance?: number;
}

export interface GameScan {
  found: Found[];
  /** Positions scanned, candidates probed, and why candidates were refused. */
  scanned: number;
  probed: number;
  refused: Record<string, number>;
  /** Moves after which the side to move gained `drop` points or more but which made no candidate, by the reason. */
  skipped: Record<string, number>;
  /** The game's scans, centipawns from White's side (a mate as ±(100,000 less its moves)). */
  scores: number[];
}

export type Probe = Map<string, Promise<Solution | { refused: Refusal }>>;

/** One move tried: the position before it and its scan, the move (UCI), the scan after it. A puzzle, or why not. */
async function tryMove(beforeFen: string, beforeScore: Score, uci: string, afterFen: string, afterScore: Score, seen: ReadonlySet<string>, e: PuzzleEngine, r: PuzzleRules, probe: Probe, out: GameScan): Promise<Omit<Found, 'ply'> | undefined> {
  const after = posOf(afterFen);
  if (after.isEnd()) return undefined;
  const c = candidate(after, beforeScore, afterScore, r);
  if ('skip' in c) {
    if (c.skip !== 'no jump' && winOf(afterScore, after.turn) > winOf(beforeScore, after.turn) + r.drop) out.skipped[c.skip] = (out.skipped[c.skip] ?? 0) + 1;
    return undefined;
  }
  const key = positionKeyOf(after);
  let p = probe.get(key);
  if (!p) {
    out.probed++;
    p = solve(afterFen, c.kind, e, r, seen, uci.slice(2, 4));
    probe.set(key, p);
  }
  const s = await p;
  if ('refused' in s) {
    out.refused[s.refused] = (out.refused[s.refused] ?? 0) + 1;
    return undefined;
  }
  const before = posOf(beforeFen);
  const mistake = moveOf(before, uci)!;
  return {
    previousFen: beforeFen,
    previousMove: stdUci(before, mistake),
    previousSan: makeSan(before, mistake),
    fen: afterFen,
    solver: after.turn,
    kind: s.kind,
    moves: s.moves,
    sans: s.sans,
    winBefore: winOf(beforeScore, after.turn),
    winAfter: winOf(afterScore, after.turn),
    endCp: povCp(s.end, after.turn),
  };
}

const scoreNumber = (s: Score): number => povCp(s, 'white');
const blank = (n: number): GameScan => ({ found: [], scanned: n, probed: 0, refused: {}, skipped: {}, scores: [] });

/** A position's scan: none for a position with no move (its score is known), else the engine's, kept by position in `memo`. */
export function scanOf(fen: string, e: PuzzleEngine, memo?: Map<string, Promise<Score>>): Promise<Score> {
  const pos = posOf(fen);
  const t = terminalScore(pos);
  if (t) return Promise.resolve(t);
  if (!memo) return e.scan(fen);
  const key = positionKeyOf(pos);
  let p = memo.get(key);
  if (!p) memo.set(key, (p = e.scan(fen)));
  return p;
}

/**
 * Every puzzle in a game: `fens[0]` its start and `ucis[i]` the move from `fens[i]` to `fens[i + 1]`. `probe` (shared
 * across games) keeps each solver position's solution, so a position met again costs nothing.
 */
export async function puzzlesOf(fens: readonly string[], ucis: readonly string[], e: PuzzleEngine, r: PuzzleRules = LICHESS_RULES, probe: Probe = new Map(), memo?: Map<string, Promise<Score>>): Promise<GameScan> {
  const scores: Score[] = [];
  for (const fen of fens) scores.push(await scanOf(fen, e, memo));
  const out = blank(fens.length);
  out.scores = scores.map(scoreNumber);
  const seen = new Set<string>();
  for (let i = 1; i < fens.length; i++) {
    seen.add(positionKeyOf(posOf(fens[i - 1]!)));
    const f = await tryMove(fens[i - 1]!, scores[i - 1]!, ucis[i - 1]!, fens[i]!, scores[i]!, seen, e, r, probe, out);
    if (f) out.found.push({ ply: i, ...f });
  }
  return out;
}

/**
 * Mistakes tried beside a game's own moves: at each position where `side` moves (within `maxPly` plies of the start) and
 * the other side is not already winning (`tooWinningCp`), each move `alternatives` names (the game's own move left out)
 * is played and judged as a mistake would be. Each puzzle carries the alternative's chance.
 */
export async function branchesOf(fens: readonly string[], ucis: readonly string[], side: Color, alternatives: (fen: string, i: number) => Promise<{ uci: string; p: number }[]>, e: PuzzleEngine, r: PuzzleRules = LICHESS_RULES, probe: Probe = new Map(), memo?: Map<string, Promise<Score>>, maxPly = Infinity): Promise<GameScan & { tried: number }> {
  const out = { ...blank(0), tried: 0 };
  const seen = new Set<string>();
  for (let i = 0; i < fens.length && i < maxPly; i++) {
    const fen = fens[i]!;
    const pos = posOf(fen);
    seen.add(positionKeyOf(pos));
    if (pos.turn !== side || pos.isEnd()) continue;
    const here = await scanOf(fen, e, memo);
    out.scanned++;
    if (povCp(here, opposite(side)) > r.tooWinningCp) continue;
    for (const alt of await alternatives(fen, i)) {
      if (alt.uci === ucis[i]) continue;
      const m = moveOf(pos, alt.uci);
      if (!m) continue;
      const next = pos.clone();
      next.play(m);
      const afterFen = fenOf(next);
      out.tried++;
      if (e.prescan && !next.isEnd()) {
        const quick = await e.prescan.scan(afterFen);
        const w = winOf(quick, next.turn);
        if (w < winOf(here, next.turn) + e.prescan.jump || w < e.prescan.win) {
          out.skipped['prescreen'] = (out.skipped['prescreen'] ?? 0) + 1;
          continue;
        }
      }
      out.scanned++;
      const f = await tryMove(fen, here, stdUci(pos, m), afterFen, await scanOf(afterFen, e, memo), seen, e, r, probe, out);
      if (f) out.found.push({ ply: i + 1, ...f, chance: alt.p });
    }
  }
  return out;
}

/** A batch's PGN event by who solves: the repertoire's own side to play, or what the other side threatens. */
export const pgnEvent = (solver: Color, ours: Color): string => {
  const name = solver === 'white' ? 'White' : 'Black';
  return solver === ours ? `${name} to play` : `${name} threatens: ${name} to play`;
};

/* ------------------------------------------------------------------ themes */

const isSlider = (r: Role) => r === 'bishop' || r === 'rook' || r === 'queen';

/** Squares of `side`'s pieces that attack `sq`. */
const attackersOf = (pos: Position, sq: Square, side: Color) => pos.kingAttackers(sq, side, pos.board.occupied);

/** The positions of a puzzle: index 0 the solver's position, then after each move. */
export function linePositions(fen: string, moves: readonly string[]): { positions: Position[]; played: Move[] } {
  const positions = [posOf(fen)];
  const played: Move[] = [];
  for (const uci of moves) {
    const p = positions[positions.length - 1]!.clone();
    const m = moveOf(p, uci);
    if (!m) break;
    played.push(m);
    p.play(m);
    positions.push(p);
  }
  return { positions, played };
}

/** A target worth forking or uncovering: the king, a piece worth more than the attacker, or one no one defends. */
function worthy(pos: Position, sq: Square, by: Role): boolean {
  const t = pos.board.get(sq);
  if (!t) return false;
  if (t.role === 'king') return true;
  if (t.role === 'pawn') return false;
  return VALUE[t.role] > VALUE[by] || attackersOf(pos, sq, t.color).isEmpty();
}

/**
 * The plain themes of a puzzle, named as Lichess's tagger names them (the app's theme list): mate and its length and
 * patterns, fork, pin, skewer, discovered attack, double check, hanging piece, trapped piece, capturing the defender,
 * sacrifice, promotion, an attack on the castled king (kingside or queenside attack), advantage or crushing, and the
 * length (one move, short, long, very long).
 */
export function themesOf(fen: string, moves: readonly string[], kind: 'mate' | 'advantage', endCp: number, previousMove?: string): string[] {
  const { positions, played } = linePositions(fen, moves);
  const start = positions[0]!;
  const solver = start.turn;
  const enemy = opposite(solver);
  const out = new Set<string>();
  const solverIdx = played.map((_, i) => i).filter((i) => i % 2 === 0);
  const n = solverIdx.length;
  const last = positions[positions.length - 1]!;
  if (kind === 'mate' && last.isCheckmate()) {
    out.add('mate');
    if (n >= 1 && n <= 5) out.add(`mateIn${n}`);
    const k = last.board.kingOf(enemy);
    const lastMove = played[played.length - 1] as NormalMove;
    const mater = last.board.get(lastMove.to);
    if (k !== undefined && mater) {
      const home = enemy === 'white' ? 0 : 7;
      const own = last.board[enemy];
      const forward = squareRank(k) === home ? [...attacks({ role: 'king', color: enemy }, k, last.board.occupied)].filter((s) => squareRank(s) !== home) : [];
      if (squareRank(k) === home && (mater.role === 'rook' || mater.role === 'queen') && squareRank(lastMove.to) === home && forward.length && forward.every((s) => own.has(s))) out.add('backRankMate');
      const around = [...attacks({ role: 'king', color: enemy }, k, last.board.occupied)];
      if (mater.role === 'knight' && around.every((s) => own.has(s))) out.add('smotheredMate');
    }
  } else out.add(endCp >= 600 ? 'crushing' : 'advantage');
  out.add(n <= 1 ? 'oneMove' : n === 2 ? 'short' : n === 3 ? 'long' : 'veryLong');

  for (const i of solverIdx) {
    const before = positions[i]!;
    const after = positions[i + 1]!;
    const m = played[i]! as NormalMove;
    const isLastSolver = i === solverIdx[solverIdx.length - 1];
    const piece = after.board.get(castlingSide(before, m) ? (m.from + (m.to > m.from ? 2 : -2)) : m.to);
    if (m.promotion) out.add('promotion');
    const k0 = after.board.kingOf(after.turn);
    if (k0 !== undefined && attackersOf(after, k0, solver).size() >= 2) out.add('doubleCheck');
    if (!piece) continue;
    const to = castlingSide(before, m) ? m.from + (m.to > m.from ? 2 : -2) : m.to;
    // Fork: the moved piece attacks two worthy targets, and is not simply lost where it stands.
    if (!isLastSolver && piece.role !== 'king') {
      const hit = [...attacks(piece, to, after.board.occupied)].filter((s) => after.board[enemy].has(s) && worthy(after, s, piece.role));
      const attackers = [...attackersOf(after, to, enemy)];
      const safe = attackers.every((s) => VALUE[after.board.get(s)!.role] >= VALUE[piece.role] || after.board.get(s)!.role === 'king') && (attackers.length === 0 || !attackersOf(after, to, solver).isEmpty() || hit.some((s) => after.board.get(s)!.role === 'king'));
      if (hit.length >= 2 && safe) out.add('fork');
    }
    // Discovered attack: another slider of ours now reaches a worthy target through the square the piece left.
    if (!castlingSide(before, m)) {
      for (const s of after.board[solver]) {
        const sp = after.board.get(s)!;
        if (s === to || !isSlider(sp.role)) continue;
        const now = attacks(sp, s, after.board.occupied);
        const was = attacks(sp, s, before.board.occupied);
        for (const t of now) {
          if (was.has(t) || !after.board[enemy].has(t)) continue;
          if (!between(s, t).has(m.from)) continue;
          if (worthy(after, t, sp.role)) out.add('discoveredAttack');
        }
      }
    }
    // Pin and skewer: a slider of ours lined up on two of theirs.
    if (isSlider(piece.role)) {
      for (const t of attacks(piece, to, after.board.occupied)) {
        const front = after.board.get(t);
        if (!front || front.color !== enemy) continue;
        const beyond = [...ray(to, t)].filter((s) => between(to, s).has(t) && !between(t, s).intersects(after.board.occupied) && after.board.get(s)?.color === enemy && attacks(piece, to, after.board.occupied.without(t)).has(s));
        const back = beyond[0];
        if (back === undefined) continue;
        const bp = after.board.get(back)!;
        // Pin: the front piece shields the king or a piece worth more, and we take the front piece later.
        if ((bp.role === 'king' || VALUE[bp.role] > VALUE[front.role]) && front.role !== 'king') {
          if (solverIdx.some((j) => j > i && (played[j] as NormalMove).to === t)) out.add('pin');
        }
        // Skewer: the front piece is worth more (or is the king); it moves away and we take what stood behind.
        if (front.role === 'king' || VALUE[front.role] > VALUE[bp.role]) {
          const reply = played[i + 1] as NormalMove | undefined;
          const next = played[i + 2] as NormalMove | undefined;
          if (reply && reply.from === t && next && next.to === back) out.add('skewer');
        }
      }
    }
    // Capturing the defender: we take a piece that defended another, and take that one next.
    if (before.board[enemy].has(m.to)) {
      const next = played[i + 2] as NormalMove | undefined;
      if (next && before.board[enemy].has(next.to) && next.to !== m.to) {
        const def = before.board.get(m.to)!;
        if (attacks(def, m.to, before.board.occupied).has(next.to)) out.add('capturingDefender');
      }
    }
    // Trapped piece: a piece of theirs we take later had, before their last move, nowhere safe to go.
    if (i >= 2 && before.board[enemy].has(m.to)) {
      const victim = before.board.get(m.to)!;
      const prev = positions[i - 1]!;
      const was = played[i - 1] as NormalMove;
      if (victim.role !== 'pawn' && victim.role !== 'king' && was.to !== m.to && prev.board.get(m.to)?.role === victim.role) {
        const escapes = [...prev.dests(m.to)];
        const unsafe = (dest: Square) => {
          const q = prev.clone();
          q.play({ from: m.to, to: dest });
          const at = [...attackersOf(q, dest, solver)];
          return at.length > 0 && (attackersOf(q, dest, enemy).isEmpty() || at.some((s) => VALUE[q.board.get(s)!.role] < VALUE[victim.role]));
        };
        // Not where their king was in check (a fork's second move takes what the check left), and somewhere to go.
        if (!prev.isCheck() && escapes.length > 0 && escapes.every(unsafe) && !attackersOf(prev, m.to, solver).isEmpty()) out.add('trappedPiece');
      }
    }
  }
  // Hanging piece: the first move takes a piece no one defended, not one the mistake just traded off.
  const m0 = played[0] as NormalMove | undefined;
  if (m0) {
    const taken = start.board.get(m0.to);
    if (taken && taken.color === enemy && taken.role !== 'pawn' && attackersOf(start, m0.to, enemy).isEmpty() && previousMove?.slice(2, 4) !== makeSquare(m0.to)) out.add('hangingPiece');
  }
  // Sacrifice: at some point in the line we are two or more points down on where we started.
  const d0 = materialDiff(start, solver);
  for (let i = 2; i < positions.length; i += 2) if (materialDiff(positions[i]!, solver) <= d0 - 2) out.add('sacrifice');
  // An attack on the king: half the solver's moves give check, or it mates; by the king's wing.
  const checks = solverIdx.filter((i) => positions[i + 1]!.isCheck()).length;
  if (out.has('mate') || checks * 2 >= n) {
    const k = start.board.kingOf(enemy);
    if (k !== undefined && checks > 0) {
      const f = squareFile(k);
      if (f >= 5) out.add('kingsideAttack');
      else if (f <= 2) out.add('queensideAttack');
    }
  }
  return [...out];
}

/* ------------------------------------------------------------------ difficulty */

/**
 * Maia's chance of finding a solution at one rating: the product over the solver's moves of the probability Maia gives
 * the solution's move (at a mate's last move, any mating move). `probs[i]` is that probability at the solver's i-th move.
 */
export const solveChance = (probs: readonly number[]): number => probs.reduce((a, b) => a * b, 1);

/** A rating estimate's features: the logit of the first move's chance and of the rest's, averaged over the ratings asked. */
export function features(byElo: readonly { elo: number; probs: readonly number[] }[]): { first: number; rest: number; moves: number } {
  const lg = (p: number) => {
    const q = Math.min(0.999, Math.max(0.001, p));
    return Math.log(q / (1 - q));
  };
  const n = byElo.length || 1;
  return {
    first: byElo.reduce((s, r) => s + lg(r.probs[0] ?? 1), 0) / n,
    rest: byElo.reduce((s, r) => s + lg(solveChance(r.probs.slice(1))), 0) / n,
    moves: byElo[0]?.probs.length ?? 0,
  };
}

export interface RatingFit {
  /** rating = a + b·first + c·rest + d·moves (least squares on Lichess puzzles of known rating). */
  a: number;
  b: number;
  c: number;
  d: number;
  n: number;
  /** On the puzzles it was fitted to: the correlation, and the mean absolute error in rating points. */
  r: number;
  mae: number;
  /** The second form (§5.302): a coefficient for each of RATING_TERMS, used where a puzzle has its terms. */
  v2?: TermsFit;
}

export const ratingOf = (f: { first: number; rest: number; moves: number }, fit: RatingFit): number => Math.round(fit.a + fit.b * f.first + fit.c * f.rest + fit.d * f.moves);

/* ------------------------------------------------------------------ the rating's second form (§5.302) */

/**
 * The shape of a solution, from the board alone: how many of the solver's moves are quiet (neither a capture nor a
 * check), whether the first is, the share of the solver's moves that check, and the log of the legal moves at the start.
 */
export function lineShape(fen: string, moves: readonly string[]): { quiet: number; firstQuiet: number; checks: number; legal: number } {
  const { positions, played } = linePositions(fen, moves);
  let quiet = 0;
  let firstQuiet = 0;
  let checks = 0;
  let n = 0;
  for (let i = 0; i < played.length; i += 2) {
    const p = positions[i]!;
    const m = played[i]! as NormalMove;
    n++;
    const capture = p.board[opposite(p.turn)].has(m.to) || (p.board.get(m.from)?.role === 'pawn' && squareFile(m.from) !== squareFile(m.to));
    const check = positions[i + 1]!.isCheck();
    if (check) checks++;
    if (!capture && !check) {
      quiet++;
      if (i === 0) firstQuiet = 1;
    }
  }
  return { quiet, firstQuiet, checks: n ? checks / n : 0, legal: Math.log(Math.max(1, legalCount(positions[0]!))) };
}

/** The terms of the second form, in order (the coefficients of a fit follow them). */
export const RATING_TERMS = ['one', 'first', 'rest', 'moves', 'first1100', 'first2600', 'whole1100', 'whole2600', 'least1100', 'least2600', 'quiet', 'firstQuiet', 'checks', 'legal', 'mate', 'movesSquared'] as const;
/** The ratings Maia is asked at for the second form. */
export const RATING_ELOS = [1100, 1400, 1700, 2000, 2300, 2600];

/**
 * The second form's terms of a puzzle: `first` and `rest` as `features` has them (over the ratings up to 2300), the
 * logit of the first move's chance, of the whole line's and of its least likely move at 1100 and 2600, the line's shape,
 * whether it mates, and the number of the solver's moves (and its square). Undefined when Maia was not asked at 1100
 * and 2600.
 */
export function ratingTerms(byElo: readonly { elo: number; probs: readonly number[] }[], shape: ReturnType<typeof lineShape>, mate: boolean): number[] | undefined {
  const lg = (p: number) => {
    const q = Math.min(0.999, Math.max(0.001, p));
    return Math.log(q / (1 - q));
  };
  const lo = byElo.find((e) => e.elo === 1100);
  const hi = byElo.find((e) => e.elo === 2600);
  if (!lo || !hi || !lo.probs.length || !hi.probs.length) return undefined;
  const f = features(byElo.filter((e) => e.elo <= 2300));
  return [1, f.first, f.rest, f.moves, lg(lo.probs[0]!), lg(hi.probs[0]!), lg(solveChance(lo.probs)), lg(solveChance(hi.probs)), lg(Math.min(...lo.probs)), lg(Math.min(...hi.probs)), shape.quiet, shape.firstQuiet, shape.checks, shape.legal, mate ? 1 : 0, f.moves * f.moves];
}

/** Weighted least squares (normal equations, Gaussian elimination; a whisker of ridge so a constant term never stalls it). */
export function leastSquares(X: readonly (readonly number[])[], y: readonly number[], w?: readonly number[]): number[] {
  const k = X[0]?.length ?? 0;
  const A = Array.from({ length: k }, () => new Array<number>(k + 1).fill(0));
  X.forEach((x, t) => {
    const wt = w?.[t] ?? 1;
    for (let i = 0; i < k; i++) {
      for (let j = 0; j < k; j++) A[i]![j]! += wt * x[i]! * x[j]!;
      A[i]![k]! += wt * x[i]! * y[t]!;
    }
  });
  for (let i = 1; i < k; i++) A[i]![i]! += 1e-6 * X.length;
  for (let c = 0; c < k; c++) {
    let p = c;
    for (let r = c + 1; r < k; r++) if (Math.abs(A[r]![c]!) > Math.abs(A[p]![c]!)) p = r;
    [A[c], A[p]] = [A[p]!, A[c]!];
    const piv = A[c]![c]! || 1e-12;
    for (let j = c; j <= k; j++) A[c]![j]! /= piv;
    for (let r = 0; r < k; r++) {
      if (r === c) continue;
      const f = A[r]![c]!;
      for (let j = c; j <= k; j++) A[r]![j]! -= f * A[c]![j]!;
    }
  }
  return A.map((row) => row[k]!);
}

export interface TermsFit {
  terms: readonly string[];
  coef: number[];
  n: number;
}

/** A rating by a fit of the second form, or by the first where the second has no terms (Maia not asked at 1100 and 2600). */
export function rateTerms(terms: readonly number[] | undefined, f: { first: number; rest: number; moves: number }, fit: RatingFit): number {
  if (fit.v2 && terms) return Math.round(terms.reduce((s, v, i) => s + v * (fit.v2!.coef[i] ?? 0), 0));
  return ratingOf(f, fit);
}

export interface BandCheck {
  /** Rated puzzles left out of the fit (k-fold), weighted to the natural mix. */
  n: number;
  mae: number;
  spearman: number;
  /** Of the puzzles estimated in the band: how many, and the share truly at `atLeast` or more and truly inside the band. */
  inBand: number;
  precision: number;
  inside: number;
  /** Of the puzzles truly in the band, the share estimated in it. */
  recall: number;
  /** The precision by the estimate's sub-band (100 points each), for a set with another mix of estimates. */
  bySub: { from: number; n: number; precision: number }[];
}

/** Spearman's rank correlation. */
export function spearman(a: readonly number[], b: readonly number[]): number {
  const rank = (v: readonly number[]) => {
    const r = new Array<number>(v.length);
    v.map((x, i) => [x, i] as const).sort((p, q) => p[0] - q[0]).forEach(([, i], k) => (r[i] = k));
    return r;
  };
  const ra = rank(a);
  const rb = rank(b);
  const m = (a.length - 1) / 2;
  let c = 0;
  let va = 0;
  let vb = 0;
  for (let i = 0; i < a.length; i++) {
    c += (ra[i]! - m) * (rb[i]! - m);
    va += (ra[i]! - m) ** 2;
    vb += (rb[i]! - m) ** 2;
  }
  return va && vb ? c / Math.sqrt(va * vb) : 0;
}

/**
 * How well estimates `pred` of puzzles truly rated `y` (weights `w`) find a band [lo, hi]: the precision (truly
 * `atLeast` or more) and the share inside, the recall, the mean absolute error and the rank correlation.
 */
export function bandCheck(pred: readonly number[], y: readonly number[], w: readonly number[], band: { lo: number; hi: number; atLeast: number }): BandCheck {
  const idx = pred.map((_, i) => i);
  const W = (is: number[]) => is.reduce((s, i) => s + w[i]!, 0);
  const inB = idx.filter((i) => pred[i]! >= band.lo && pred[i]! <= band.hi);
  const truly = idx.filter((i) => y[i]! >= band.lo && y[i]! <= band.hi);
  const share = (is: number[], f: (i: number) => boolean) => (W(is) ? (W(is.filter(f)) / W(is)) * 100 : 0);
  const bySub: BandCheck['bySub'] = [];
  for (let from = band.lo; from < band.hi; from += 100) {
    const is = inB.filter((i) => pred[i]! >= from && pred[i]! < from + 100);
    bySub.push({ from, n: is.length, precision: Math.round(share(is, (i) => y[i]! >= band.atLeast)) });
  }
  return {
    n: pred.length,
    mae: Math.round(W(idx) ? idx.reduce((s, i) => s + w[i]! * Math.abs(pred[i]! - y[i]!), 0) / W(idx) : 0),
    spearman: Math.round(spearman(pred, y) * 1000) / 1000,
    inBand: inB.length,
    precision: Math.round(share(inB, (i) => y[i]! >= band.atLeast)),
    inside: Math.round(share(inB, (i) => y[i]! >= band.lo && y[i]! <= band.hi)),
    recall: Math.round(share(truly, (i) => pred[i]! >= band.lo && pred[i]! <= band.hi)),
    bySub,
  };
}

/** Least squares over four coefficients (normal equations, Gaussian elimination). */
export function fitRating(rows: readonly { f: { first: number; rest: number; moves: number }; rating: number }[]): RatingFit {
  const X = rows.map((r) => [1, r.f.first, r.f.rest, r.f.moves]);
  const y = rows.map((r) => r.rating);
  const k = 4;
  const A = Array.from({ length: k }, (_, i) => Array.from({ length: k + 1 }, (_, j) => (j < k ? X.reduce((s, x) => s + x[i]! * x[j]!, 0) : X.reduce((s, x, t) => s + x[i]! * y[t]!, 0))));
  for (let c = 0; c < k; c++) {
    let p = c;
    for (let r = c + 1; r < k; r++) if (Math.abs(A[r]![c]!) > Math.abs(A[p]![c]!)) p = r;
    [A[c], A[p]] = [A[p]!, A[c]!];
    const piv = A[c]![c]! || 1e-12;
    for (let j = c; j <= k; j++) A[c]![j]! /= piv;
    for (let r = 0; r < k; r++) {
      if (r === c) continue;
      const f = A[r]![c]!;
      for (let j = c; j <= k; j++) A[r]![j]! -= f * A[c]![j]!;
    }
  }
  const [a, b, c, d] = A.map((row) => row[k]!) as [number, number, number, number];
  const fit = { a, b, c, d, n: rows.length, r: 0, mae: 0 };
  const pred = rows.map((r) => a + b * r.f.first + c * r.f.rest + d * r.f.moves);
  const my = y.reduce((s, v) => s + v, 0) / (y.length || 1);
  const mp = pred.reduce((s, v) => s + v, 0) / (pred.length || 1);
  const cov = pred.reduce((s, v, i) => s + (v - mp) * (y[i]! - my), 0);
  const vp = pred.reduce((s, v) => s + (v - mp) ** 2, 0);
  const vy = y.reduce((s, v) => s + (v - my) ** 2, 0);
  fit.r = vp && vy ? cov / Math.sqrt(vp * vy) : 0;
  fit.mae = pred.reduce((s, v, i) => s + Math.abs(v - y[i]!), 0) / (pred.length || 1);
  return fit;
}

/* ------------------------------------------------------------------ ids */

/** FNV-1a 32 bits, as hex. */
function fnvHex(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * A mined puzzle's id: `sim-` and eight hex of its position and first move. Lichess's ids are five letters and digits,
 * so the dash and the length keep the two apart in `z|<id>` cards; the same position and move always give the same id.
 */
export const puzzleId = (fen: string, firstMove: string): string => `sim-${fnvHex(`${positionKeyOf(posOf(fen))}|${firstMove}`)}`;

/* ------------------------------------------------------------------ the app's file (§5.299) */

/** What `app-export` reads of a batch's puzzles.json entry (puzzlerun.ts's `Mined`). */
export interface BatchPuzzle {
  id: string;
  fen: string;
  moves: string[];
  previousFen: string;
  previousMove: string;
  rating: number;
  themes: string[];
  solver: 'white' | 'black';
  anchor: { key: string } | null;
  source?: { ply?: number };
}

/** One entry of `puzzles/<sid>.json` (the owner's format, 2026-12-19; core/puzzles/mined.ts reads it). */
export interface AppPuzzle {
  id: string;
  fen: string;
  moves: string[];
  previousFen: string;
  previousMove: string;
  rating: number;
  themes: string[];
  color: 'w' | 'b';
  anchor: string;
  chapter: string;
  ply: number;
  /** The batch that mined it (a merged file, §5.302). */
  batch?: string;
}

export interface AppFile {
  version: 1;
  study: string;
  /** One batch's name, or the batches a merged file holds, oldest first (§5.302). */
  batch: string | string[];
  puzzles: AppPuzzle[];
}

/**
 * The app's file from a batch's puzzles (both colours, in the order given): each kept only where its
 * anchor is a position of the chapter as it stands (`keys`) and its colour is the side to move in its
 * position; the rest dropped, each with why. One id once.
 */
export function appFile(list: readonly BatchPuzzle[], o: { study: string; batch: string; chapter: string; keys: ReadonlySet<string> }): { file: AppFile; dropped: { id: string; why: string }[] } {
  const puzzles: AppPuzzle[] = [];
  const dropped: { id: string; why: string }[] = [];
  const seen = new Set<string>();
  for (const p of list) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    const turn = p.fen.split(' ')[1];
    const color = p.solver === 'white' ? 'w' : 'b';
    if (turn !== color) {
      dropped.push({ id: p.id, why: `${p.solver} solves but the position has ${turn === 'w' ? 'White' : 'Black'} to move` });
      continue;
    }
    if (!p.anchor) {
      dropped.push({ id: p.id, why: 'no anchor: its game passed no position of the tree' });
      continue;
    }
    if (!o.keys.has(p.anchor.key)) {
      dropped.push({ id: p.id, why: `its anchor ${p.anchor.key} is no longer a position of the chapter` });
      continue;
    }
    const parts = p.fen.split(' ');
    const fromFen = 2 * (Number(parts[5]) - 1) + (turn === 'b' ? 1 : 0);
    const ply = typeof p.source?.ply === 'number' && Number.isInteger(p.source.ply) && p.source.ply >= 0 ? p.source.ply : Math.max(0, fromFen || 0);
    puzzles.push({ id: p.id, fen: p.fen, moves: p.moves.slice(), previousFen: p.previousFen, previousMove: p.previousMove, rating: Math.round(p.rating), themes: p.themes.slice(), color, anchor: p.anchor.key, chapter: o.chapter, ply });
  }
  return { file: { version: 1, study: o.study, batch: o.batch, puzzles }, dropped };
}

/**
 * A batch's file added to the one the data repo holds (`app-export --merge`, §5.302): the old puzzles kept, those of
 * `chapter` only where their anchor is still a position of it (`keys`; the rest dropped, each with why), then the new
 * ones not already there by id (`repeats`). `batch` becomes the list of the batches, oldest first, and each puzzle
 * names its own (an old entry with none takes the old file's batch where it named one).
 */
export function mergeAppFile(old: { study: string; batch: string | string[]; puzzles: readonly AppPuzzle[] }, fresh: AppFile, o: { chapter: string; keys: ReadonlySet<string> }): { file: AppFile; dropped: { id: string; why: string }[]; kept: number; added: number; repeats: string[] } {
  const oldBatches = Array.isArray(old.batch) ? old.batch : [old.batch];
  const freshBatch = Array.isArray(fresh.batch) ? fresh.batch[fresh.batch.length - 1]! : fresh.batch;
  const puzzles: AppPuzzle[] = [];
  const dropped: { id: string; why: string }[] = [];
  const ids = new Set<string>();
  for (const p of old.puzzles) {
    if (ids.has(p.id)) continue;
    if (p.chapter === o.chapter && !o.keys.has(p.anchor)) {
      dropped.push({ id: p.id, why: `its anchor ${p.anchor} is no longer a position of the chapter` });
      continue;
    }
    ids.add(p.id);
    const batch = p.batch ?? (oldBatches.length === 1 ? oldBatches[0] : undefined);
    puzzles.push({ ...p, ...(batch ? { batch } : {}) });
  }
  const kept = puzzles.length;
  const repeats: string[] = [];
  for (const p of fresh.puzzles) {
    if (ids.has(p.id)) {
      repeats.push(p.id);
      continue;
    }
    ids.add(p.id);
    puzzles.push({ ...p, batch: freshBatch });
  }
  const batches = [...new Set([...oldBatches, freshBatch])];
  return { file: { version: 1, study: fresh.study, batch: batches.length === 1 ? batches[0]! : batches, puzzles }, dropped, kept, added: puzzles.length - kept, repeats };
}
