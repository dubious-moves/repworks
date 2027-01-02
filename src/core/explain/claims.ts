// What a sentence about a move claims, and whether it is so (PLAN.md §5.322, §5.342): a claim is a word, a position and
// what is said of it, tested on the board and with Stockfish. Shared by the sentences sessions write (scripts/why/, which
// adds the words about a study) and by Explain (the app, and scripts/explain/), so both are held to the same test.
//
// A position is a base (which ones there are is the caller's: B before the move, O after the good one, W after the wrong
// one …), then `>` and moves with commas. The words:
//   legal P                 the moves can be played          check P | mate P
//   on P d1=R,c6=-          what stands there (FEN letters, - for nothing)
//   hit P e5 Nf3,Bg3        these pieces hit (or guard) it   only P c7 b Qd8   exactly these of that side (- for none)
//   loose P d4              can be taken, unguarded          pin P f6 | nopin P f6   pinned to king, queen or rook
//   nopawn P h w|b|both     no pawn of that side on the file
//   good P Nf3 [2]          within so many win% of the engine's best       bad P Nf3 5    at least so many under it
//   clear P Nf3 5           the best, by so many win%                       win P >=60     our win% there
//   gain P P2 1             our material there, against P (in pawns; negative: at least so much lost)
//   nets P P2 1             the same once the captures on the engine's line from P2 are over, so that no exchange is counted halfway
//   mateafter P             the engine sees a mate for the side that moved last
//   same P P2               one position
// Pure: the engine is passed in.
import { attacks, between } from 'chessops/attacks';
import { Chess, type Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import type { Color, Role } from 'chessops/types';
import { makeSquare, makeUci, parseSquare, roleToChar } from 'chessops/util';
import { positionKeyOf } from '../chess/positionKey.ts';
import { parseUciMove } from '../chess/uci.ts';
import { winOf } from '../train/why.ts';
import type { Score } from '../engine/uci.ts';

export interface SearchLine {
  /** From White's side. */
  score: Score;
  /** UCI as the engine writes it. */
  pv: readonly string[];
}
export type Searching = (fen: string, o: { lines?: number; moves?: string[] }) => Promise<readonly SearchLine[]>;

export interface Verdict {
  claim: string;
  ok: boolean;
  how: string;
}

const NAME: Record<Role, string> = { pawn: '', knight: 'N', bishop: 'B', rook: 'R', queen: 'Q', king: 'K' };
const VALUE: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 100 };

export const sansIn = (text: string): string[] =>
  text
    .replace(/\d+\.(\.\.)?/g, ' ')
    .split(/[\s,]+/)
    .filter(Boolean);

/** The position after SANs from the start (or `from`); throws at an illegal one. */
export function play(text: string, from: Position = Chess.default()): Position {
  const pos = from.clone();
  for (const san of sansIn(text)) {
    const move = parseSan(pos, san);
    if (!move) throw new Error(`${san} is not legal in "${text}"`);
    pos.play(move);
  }
  return pos;
}

/** The pieces of a side that hit a square ("Nf3", "e4" for a pawn). */
export function hitters(pos: Position, square: string, color: Color): string[] {
  const to = parseSquare(square);
  if (to === undefined) throw new Error(`${square} is no square`);
  const out: string[] = [];
  for (const from of pos.board[color]) {
    const piece = pos.board.get(from)!;
    if (attacks(piece, from, pos.board.occupied).has(to)) out.push(NAME[piece.role] + makeSquare(from));
  }
  return out;
}

const standing = (pos: Position, square: string): string => {
  const piece = pos.board.get(parseSquare(square)!);
  if (!piece) return '-';
  const c = roleToChar(piece.role);
  return piece.color === 'white' ? c.toUpperCase() : c;
};

/** What a piece on a square is pinned to by a slider: its king, or a piece worth more than the pinner. */
export function pinnedTo(pos: Position, square: string): string | undefined {
  const sq = parseSquare(square)!;
  const piece = pos.board.get(sq);
  if (!piece) return undefined;
  const them: Color = piece.color === 'white' ? 'black' : 'white';
  for (const from of pos.board[them]) {
    const by = pos.board.get(from)!;
    if (!['bishop', 'rook', 'queen'].includes(by.role) || !attacks(by, from, pos.board.occupied).has(sq)) continue;
    for (const to of pos.board[piece.color]) {
      const behind = pos.board.get(to)!;
      if (to === sq || !between(from, to).has(sq) || between(from, to).intersect(pos.board.occupied).size() !== 1) continue;
      if (behind.role === 'king' || VALUE[behind.role] > VALUE[by.role]) return `${NAME[by.role]}${makeSquare(from)} pins it to ${NAME[behind.role]}${makeSquare(to)}`;
    }
  }
  return undefined;
}

/** A side's material over the other's, in pawns. */
export const materialFor = (pos: Position, side: Color): number => {
  let n = 0;
  for (const c of ['white', 'black'] as const) for (const s of pos.board[c]) if (pos.board.get(s)!.role !== 'king') n += (c === side ? 1 : -1) * VALUE[pos.board.get(s)!.role];
  return n;
};

/** A SAN as the engine writes its move (castling as the king's two squares). */
export function engineUci(pos: Position, san: string): string {
  const move = parseSan(pos, san);
  if (!move) throw new Error(`${san} is not legal there`);
  const u = makeUci(move);
  const castle: Record<string, string> = { e1h1: 'e1g1', e1a1: 'e1c1', e8h8: 'e8g8', e8a8: 'e8c8' };
  return 'from' in move && pos.board.get(move.from)?.role === 'king' ? (castle[u] ?? u) : u;
}

const fenOf = (p: Position) => makeFen(p.toSetup());

/** A side's win% by a score. */
export const winFor = (l: SearchLine, color: Color): number => {
  const white = winOf({ cp: l.score.cp ?? null, mate: l.score.mate ?? null });
  return color === 'white' ? white : 100 - white;
};

/** The position once the captures, promotions and answers to check on the engine's line are over (ten plies at most). */
export async function settled(pos: Position, search: Searching): Promise<Position> {
  const p = pos.clone();
  for (let plies = 0; plies < 10; ) {
    if (p.isEnd()) return p;
    const pv = (await search(fenOf(p), {}))[0]?.pv ?? [];
    let moved = false;
    for (const uci of pv) {
      const move = parseUciMove(p, uci);
      if (!move || plies >= 10) return p;
      const takes = p.board.get(move.to)?.color === (p.turn === 'white' ? 'black' : 'white');
      if (!takes && !move.promotion && !p.isCheck()) return p;
      p.play(move);
      plies++;
      moved = true;
    }
    if (!moved) return p;
  }
  return p;
}

/** Where a claim's positions are, whose side "our" is, and the engine. */
export interface ClaimOn {
  at(position: string): Position;
  side: Color;
  search: Searching;
}

/** One claim tested, `undefined` for a word that isn't one of these; throws where its position or squares can't be read. */
export async function positionClaim(claim: string, on: ClaimOn): Promise<[boolean, string] | undefined> {
  const { at, side } = on;
  const [word, ...a] = claim.trim().split(/\s+/);
  const pos = () => at(a[0]!);
  const best = async (p: Position, o: { lines?: number; moves?: string[] } = {}): Promise<readonly SearchLine[]> => {
    const l = await on.search(fenOf(p), o);
    if (!l.length) throw new Error('Stockfish gave no line');
    return l;
  };
  switch (word) {
    case 'legal':
      pos();
      return [true, 'legal'];
    case 'check':
      return [pos().isCheck(), 'check'];
    case 'mate':
      return [pos().isCheckmate(), 'mate'];
    case 'on': {
      const p = pos();
      const said = a[1]!.split(',').map((x) => x.split('=') as [string, string]);
      return [said.every(([s, c]) => standing(p, s) === c), said.map(([s]) => `${s} ${standing(p, s)}`).join(', ')];
    }
    case 'hit': {
      const p = pos();
      const all = [...hitters(p, a[1]!, 'white'), ...hitters(p, a[1]!, 'black')];
      return [a[2]!.split(',').every((x) => all.includes(x)), `${a[1]} hit by ${all.join(', ') || 'nothing'}`];
    }
    case 'only': {
      const all = hitters(pos(), a[1]!, a[2] === 'w' ? 'white' : 'black').sort();
      return [all.join() === (a[3] === '-' ? '' : a[3]!.split(',').sort().join()), `${a[1]}: ${all.join(', ') || 'none'}`];
    }
    case 'loose': {
      const p = pos();
      const piece = p.board.get(parseSquare(a[1]!)!);
      if (!piece) return [false, `${a[1]} is empty`];
      const them: Color = piece.color === 'white' ? 'black' : 'white';
      // A piece pinned to its king hits nothing: only what may take counts.
      const to = p.clone();
      to.turn = them;
      const by = hitters(p, a[1]!, them).filter((x) => to.dests(parseSquare(x.slice(-2))!).has(parseSquare(a[1]!)!));
      const guards = hitters(p, a[1]!, piece.color);
      return [by.length > 0 && !guards.length, `hit by ${by.join(', ') || 'nothing'}, guarded by ${guards.join(', ') || 'nothing'}`];
    }
    case 'pin':
    case 'nopin': {
      const to = pinnedTo(pos(), a[1]!);
      return [(word === 'pin') === !!to, to ?? 'no pin'];
    }
    case 'nopawn': {
      const p = pos();
      const file = 'abcdefgh'.indexOf(a[1]!);
      const has = (c: Color) => [...p.board.pieces(c, 'pawn')].some((s) => s % 8 === file);
      const sides: Color[] = a[2] === 'both' ? ['white', 'black'] : [a[2] === 'w' ? 'white' : 'black'];
      return [!sides.some(has), `${a[1]}-file: ${(['white', 'black'] as const).filter(has).join(' and ') || 'no'} pawns`];
    }
    case 'good':
    case 'bad': {
      const p = pos();
      const top = (await best(p))[0]!;
      const it = (await best(p, { moves: [engineUci(p, a[1]!)] }))[0]!;
      const lost = winFor(top, p.turn) - winFor(it, p.turn);
      const n = Number(a[2] ?? 2);
      return [word === 'good' ? lost <= n : lost >= n, `${a[1]} ${lost.toFixed(1)} win% under the best`];
    }
    case 'clear': {
      const p = pos();
      const l = await best(p, { lines: 2 });
      const by = l[1] ? winFor(l[0]!, p.turn) - winFor(l[1], p.turn) : 100;
      const first = l[0]!.pv[0] === engineUci(p, a[1]!);
      return [first && by >= Number(a[2] ?? 5), `${first ? 'the best' : `the best is ${l[0]!.pv[0]}`}, by ${by.toFixed(1)}`];
    }
    case 'win': {
      const v = winFor((await best(pos()))[0]!, side);
      const m = /^(>=|<=)(\d+)$/.exec(a[1]!)!;
      return [m[1] === '>=' ? v >= Number(m[2]) : v <= Number(m[2]), `our win% ${v.toFixed(0)}`];
    }
    case 'mateafter': {
      const p = pos();
      const s = (await best(p))[0]!.score;
      const forWhite = s.mate !== undefined && s.mate > 0;
      return [s.mate !== undefined && forWhite === (p.turn === 'black'), s.mate === undefined ? 'no mate seen' : `mate in ${Math.abs(s.mate)}`];
    }
    case 'gain':
    case 'nets': {
      const end = word === 'nets' ? await settled(at(a[1]!), on.search) : at(a[1]!);
      const d = materialFor(end, side) - materialFor(pos(), side);
      const n = Number(a[2]);
      return [n >= 0 ? d >= n : d <= n, `material ${d >= 0 ? '+' : ''}${d}`];
    }
    case 'same':
      return [positionKeyOf(pos()) === positionKeyOf(at(a[1]!)), 'compared'];
    default:
      return undefined;
  }
}

/** Claims tested one after the other; one that can't be read has failed. */
export async function testEach(claims: readonly string[], one: (claim: string) => Promise<[boolean, string] | undefined>): Promise<Verdict[]> {
  const out: Verdict[] = [];
  for (const claim of claims) {
    try {
      const [ok, how] = (await one(claim)) ?? [false, `no such claim: ${claim.split(/\s+/)[0]}`];
      out.push({ claim, ok, how });
    } catch (err) {
      out.push({ claim, ok: false, how: (err as Error).message });
    }
  }
  return out;
}

export interface Run {
  text: string;
  number: number;
  black: boolean;
  sans: string[];
}
const MOVE = String.raw`(?:O-O-O|O-O|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?)[+#]?!?`;
const RUN = new RegExp(String.raw`(\d+)(\.\.\.|\.\s)\s*(${MOVE}(?:\s+(?:\d+\.\s*)?${MOVE})*)`, 'g');
/** The numbered moves a text writes. */
export function runsIn(text: string): Run[] {
  return [...text.matchAll(RUN)].map((m) => ({ text: m[0], number: Number(m[1]), black: m[2] === '...', sans: sansIn(m[3]!).map((s) => s.replace('!', '')) }));
}

/** The position a run ends in, played from a position or from one a legal move or two on (the text jumps to "10. Ne5" after "9...Qd6"). */
export function playedFrom(from: Position, run: Run, deep = 2): Position | undefined {
  if (from.fullmoves === run.number && (from.turn === 'black') === run.black) {
    const p = from.clone();
    for (const san of run.sans) {
      const move = parseSan(p, san);
      if (!move) return undefined;
      p.play(move);
    }
    return p;
  }
  if (!deep || from.fullmoves > run.number) return undefined;
  for (const [f, tos] of from.allDests()) {
    for (const to of tos) {
      const p = from.clone();
      p.play({ from: f, to });
      const end = playedFrom(p, run, deep - 1);
      if (end) return end;
    }
  }
  return undefined;
}

/** What is wrong with a text by its own words: its length, a claim under it, engine numbers, and each run of moves played from one of `places` (or, with no jump, from one `earlier`). */
export function wordProblems(text: string, claims: readonly string[], most: number, places: readonly Position[], earlier: readonly Position[] = []): string[] {
  const out: string[] = [];
  if (text.length > most) out.push(`${text.length} characters, ${most} at most`);
  if (!claims.length) out.push('no claim under it');
  if (/[+-]\d\.\d|\d+(\.\d+)?%/.test(text)) out.push('a number that is no move');
  if (/[—–]|->/.test(text)) out.push('a dash or an arrow');
  // From one of its places, from what the opponent could have played just before ("3...c6"), or on from a run written before it.
  const from = [...places];
  for (const run of runsIn(text)) {
    const to = [...from.map((p) => playedFrom(p, run)), ...earlier.map((p) => playedFrom(p, run, 0))].find((p) => p);
    if (to) from.push(to);
    else out.push(`"${run.text}" is not played from here`);
  }
  return out;
}
