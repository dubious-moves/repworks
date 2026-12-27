// Our own moves from nearby (PLAN.md §5.322): a wrong move is often our own right move
// from a position close by, so the repertoire itself can say what a wrong move was. From the index
// alone, so it holds for a wrong move nobody foresaw and follows the study by itself:
// - `comesLater`: the move is ours here too, but a move or more later on a line ("our move, but too early");
// - `ownElsewhere`: the move is ours in a look-alike, a position at most one move of each side apart
//   ("our move with Black's pawn on c6, not c5");
// - `lookAlikePairs`: two positions of ours that differ in the opponent's pieces alone, by at most one
//   move of theirs, and are answered with different moves, each legal in the other: what is mixed up.
// One study at a time, and one side of it: a trial study's move is no answer in the repertoire's. Pure.
import type { PositionKey } from '../chess/positionKey.ts';
import { repertoireCard, type CardId } from '../progress/cards.ts';
import type { Line, Occurrence, RepertoireIndex } from '../repertoire/index.ts';

/** At most one move of each side apart: a move changes two squares. */
export const NEAR_SQUARES = 4;

/** The 64 squares of a position, a8 first: a piece's letter, or '.'. */
export function squaresOf(key: string): string[] {
  const out: string[] = [];
  for (const c of key.split(' ')[0]!) {
    if (c === '/') continue;
    if (c >= '1' && c <= '8') for (let i = 0; i < Number(c); i++) out.push('.');
    else out.push(c);
  }
  return out;
}
const squareName = (i: number): string => `${'abcdefgh'[i % 8]}${8 - Math.floor(i / 8)}`;
const indexOf = (square: string): number => (8 - Number(square[1])) * 8 + 'abcdefgh'.indexOf(square[0]!);

/** The squares two positions differ on; undefined past `max` of them. */
export function squaresApart(a: readonly string[], b: readonly string[], max = 64): string[] | undefined {
  const out: string[] = [];
  for (let i = 0; i < 64; i++) {
    if (a[i] === b[i]) continue;
    if (out.length === max) return undefined;
    out.push(squareName(i));
  }
  return out;
}

const NAMES: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

/** How far apart two squares are, a file counting for more than any ranks. */
const apart = (a: string, b: string): number => 8 * Math.abs(a.charCodeAt(0) - b.charCodeAt(0)) + Math.abs(Number(a[1]) - Number(b[1]));

/** Differences named beside other words: more than two say nothing at a glance. */
export const MOST_NAMED = 2;

/**
 * How the position `there` differs from `here`, in words, the opponent's pieces first: "Black's pawn on
 * c6, not c5", "no black knight on f6", "our knight on f3, not g1". A piece that changed squares is one difference.
 */
export function differenceWords(here: string, there: string, side: 'white' | 'black'): string[] {
  const a = squaresOf(here);
  const b = squaresOf(there);
  const gone = new Map<string, string[]>();
  const come = new Map<string, string[]>();
  const put = (m: Map<string, string[]>, piece: string, i: number) => void (m.get(piece) ?? m.set(piece, []).get(piece)!).push(squareName(i));
  for (let i = 0; i < 64; i++) {
    if (a[i] === b[i]) continue;
    if (a[i] !== '.') put(gone, a[i]!, i);
    if (b[i] !== '.') put(come, b[i]!, i);
  }
  const isOurs = (piece: string) => (piece === piece.toUpperCase()) === (side === 'white');
  const them = side === 'white' ? 'Black' : 'White';
  const out: string[] = [];
  const pieces = [...new Set([...come.keys(), ...gone.keys()])].sort((x, y) => Number(isOurs(x)) - Number(isOurs(y)) || 'pnbrqk'.indexOf(x.toLowerCase()) - 'pnbrqk'.indexOf(y.toLowerCase()));
  for (const piece of pieces) {
    // Each piece that came paired with the nearest one gone: a pawn with the pawn of its own file.
    const left = [...(gone.get(piece) ?? [])];
    const c = come.get(piece) ?? [];
    const g: (string | undefined)[] = c.map((to) => {
      const near = left.reduce((m, from) => (apart(from, to) < apart(m, to) ? from : m), left[0] ?? '');
      if (near) left.splice(left.indexOf(near), 1);
      return near || undefined;
    });
    g.push(...left);
    const name = NAMES[piece.toLowerCase()]!;
    const whose = isOurs(piece) ? 'our' : `${them}’s`;
    for (let i = 0; i < Math.max(c.length, g.length); i++) {
      if (c[i] && g[i]) out.push(`${whose} ${name} on ${c[i]}, not ${g[i]}`);
      else if (c[i]) out.push(`${whose} ${name} on ${c[i]}`);
      else out.push(isOurs(piece) ? `our ${name} gone from ${g[i]}` : `no ${them.toLowerCase()} ${name} on ${g[i]}`);
    }
  }
  return out;
}

/** A position of ours with its answers. */
export interface OwnPosition {
  key: PositionKey;
  squares: string[];
  /** Our moves there, by UCI, with a place each is played. */
  moves: Map<string, Occurrence>;
}

const cache = new WeakMap<RepertoireIndex, Map<string, OwnPosition[]>>();
/** A study's positions of ours for the side to move in `key`, kept with the index. */
export function ownPositions(index: RepertoireIndex, sid: string, side: 'w' | 'b'): readonly OwnPosition[] {
  let known = cache.get(index);
  if (!known) cache.set(index, (known = new Map()));
  const k = `${sid}|${side}`;
  let out = known.get(k);
  if (!out) {
    out = [];
    for (const [key, here] of index.positions) {
      if (!here.own.size || key.split(' ')[1] !== side) continue;
      const moves = new Map<string, Occurrence>();
      for (const [uci, places] of here.own) {
        const at = places.filter((o) => o.sid === sid).sort((x, y) => x.path.length - y.path.length)[0];
        if (at) moves.set(uci, at);
      }
      if (moves.size) out.push({ key, squares: squaresOf(key), moves });
    }
    known.set(k, out);
  }
  return out;
}

const sideOf = (key: string): 'w' | 'b' => (key.split(' ')[1] === 'b' ? 'b' : 'w');

export interface Elsewhere {
  key: PositionKey;
  /** Where the move is played: the moves to and with it. */
  at: Occurrence;
  /** The squares the two positions differ on. */
  squares: string[];
}

/** The nearest position where `uci`, wrong at `key`, is our move: at most one move of each side apart. */
export function ownElsewhere(index: RepertoireIndex, sid: string, key: PositionKey, uci: string): Elsewhere | undefined {
  const here = squaresOf(key);
  const from = indexOf(uci.slice(0, 2));
  let best: Elsewhere | undefined;
  for (const p of ownPositions(index, sid, sideOf(key))) {
    const at = p.moves.get(uci);
    if (!at || p.key === key || p.squares[from] !== here[from]) continue;
    const squares = squaresApart(here, p.squares, NEAR_SQUARES);
    if (squares && (!best || squares.length < best.squares.length || (squares.length === best.squares.length && at.path.length < best.at.path.length))) best = { key: p.key, at, squares };
  }
  return best;
}

/** How far past the move asked a move still counts as too early. */
export const EARLY_MOVES = 3;

/**
 * The fewest moves of ours after which `uci`, played too early at `key`, is our move on a line of the
 * study, and that line to and with it; undefined past EARLY_MOVES.
 */
export function comesLater(index: RepertoireIndex, sid: string, key: PositionKey, uci: string): { moves: number; line: Line; ply: number } | undefined {
  const here = `r|${key}|`;
  let best: { moves: number; line: Line; ply: number } | undefined;
  for (const line of index.lines) {
    if (line.sid !== sid) continue;
    const i = line.cards.findIndex((c) => c.startsWith(here));
    if (i < 0) continue;
    for (let n = 1; n <= EARLY_MOVES && n < (best?.moves ?? EARLY_MOVES + 1) && i + n < line.cards.length; n++) {
      if (!line.cards[i + n]!.endsWith(`|${uci}`)) continue;
      best = { moves: n, line, ply: line.plies[i + n]! };
      break;
    }
  }
  return best;
}

export interface LookAlikePair {
  a: { key: PositionKey; card: CardId };
  b: { key: PositionKey; card: CardId };
  squares: string[];
}

/** Whether a position's piece stands on the move's first square and no piece of its side on its last: enough for "he could play it there too". */
const playable = (squares: readonly string[], uci: string, mover: string): boolean => {
  const to = squares[indexOf(uci.slice(2, 4))]!;
  return squares[indexOf(uci.slice(0, 2))] === mover && (to === '.' || (to === to.toUpperCase()) !== (mover === mover.toUpperCase()));
};

/**
 * The study's look-alikes (see above) for one side, `among` narrowing them: a pair counts when one of its
 * positions is in it, and `known` when both its cards are. The nearest first.
 */
export function lookAlikePairs(index: RepertoireIndex, sid: string, side: 'w' | 'b', of: { among: ReadonlySet<string>; known(card: CardId): boolean }): LookAlikePair[] {
  const card = (p: OwnPosition): CardId | undefined => [...p.moves.keys()].map((uci) => repertoireCard(p.key, uci)).find((c) => of.known(c));
  // Known ones alone, so that a large study compares few.
  const all = ownPositions(index, sid, side).flatMap((p) => (card(p) ? [{ p, card: card(p)! }] : []));
  const ours = (c: string) => c !== '.' && (c === c.toUpperCase()) === (side === 'w');
  // Our own pieces stand alike in both: only such positions are compared.
  const alike = new Map<string, typeof all>();
  for (const x of all) {
    const k = x.p.squares.map((c) => (ours(c) ? c : '.')).join('');
    const group = alike.get(k);
    if (group) group.push(x);
    else alike.set(k, [x]);
  }
  const out: LookAlikePair[] = [];
  for (const group of alike.values()) {
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const [a, b] = [group[i]!, group[j]!];
        if (!of.among.has(a.p.key) && !of.among.has(b.p.key)) continue;
        if ([...a.p.moves.keys()].some((u) => b.p.moves.has(u))) continue;
        const squares = squaresApart(a.p.squares, b.p.squares, NEAR_SQUARES);
        if (!squares) continue;
        const [ua, ub] = [a.card.split('|')[2]!, b.card.split('|')[2]!];
        if (!playable(b.p.squares, ua, a.p.squares[indexOf(ua.slice(0, 2))]!) || !playable(a.p.squares, ub, b.p.squares[indexOf(ub.slice(0, 2))]!)) continue;
        // The one of the branch first.
        const first = of.among.has(a.p.key);
        out.push({ a: { key: (first ? a : b).p.key, card: (first ? a : b).card }, b: { key: (first ? b : a).p.key, card: (first ? b : a).card }, squares });
      }
    }
  }
  return out.sort((x, y) => x.squares.length - y.squares.length);
}
