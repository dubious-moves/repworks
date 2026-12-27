// A checklist line's left-out moves (PLAN.md §5.285): the opponent's moves a line's practice never
// plays and its repertoire lines, idea cards and storm leave out below its end, so a line can cover
// the branches that avoid a transposition into another line (the owner's example: every branch
// where Black never trades with ...Bxf4). A move is written in SAN and matched whatever its
// disambiguation or check sign: a piece's move by the piece, the square and whether it captures
// (Bxf4, Nd7 for Nbd7 and Nfd7 alike), a pawn's as written (exd5, e5, e8=Q), castling as O-O or
// O-O-O. Written so, it is left out at any point below the end. Written with its number (5...Bd6,
// 5.Nf3; §5.337), only as the opponent's next move after the end, so a line can leave a branch to
// another line and still meet the same move later. Pure.
import type { Color } from 'chessops/types';

/** The most moves a line leaves out. */
export const LEAVE_OUT_MAX = 12;

const PIECE = /^([KQRBN])[a-h]?[1-8]?(x?)([a-h][1-8])$/;
const PAWN = /^([a-h])(?:(x)([a-h]))?([1-8])(?:=?([QRBN]))?$/;
const NUMBERED = /^(\d{1,3})(\.{3}|…|\.)([^.…].*)$/;

/**
 * A move as matched: `B x f4` for a piece (no disambiguation), `exd5` or `e8=Q` for a pawn,
 * `O-O`/`O-O-O`; undefined for what isn't a move in SAN.
 */
export function leaveOutKey(san: string): string | undefined {
  const s = san.trim().replace(/[+#!?]+$/, '').replace(/^0-0(-0)?$/, (m) => m.replace(/0/g, 'O'));
  if (s === 'O-O' || s === 'O-O-O') return s;
  const p = PIECE.exec(s);
  if (p) return `${p[1]}${p[2]}${p[3]}`;
  const q = PAWN.exec(s);
  if (q) {
    const [, from, x, file, rank, promo] = q;
    if (x && (!file || Math.abs(file.charCodeAt(0) - from!.charCodeAt(0)) !== 1)) return undefined;
    return `${x ? `${from}x${file}` : from}${rank}${promo ? `=${promo}` : ''}`;
  }
  return undefined;
}

/** A move of the list read: as matched, and its number (`5...`, `5.`) when only the next move is meant. */
function readMove(text: string): { key: string; number?: string } | undefined {
  const m = NUMBERED.exec(text.trim());
  const key = leaveOutKey(m ? m[3]! : text);
  if (key === undefined) return undefined;
  return m ? { key, number: `${Number(m[1])}${m[2] === '.' ? '.' : '...'}` } : { key };
}

/** The moves left out, as matched: at any point below the line's end, and only as the opponent's next move after it. */
export interface LeaveOutKeys {
  any: ReadonlySet<string>;
  next: ReadonlySet<string>;
}

/** The moves as matched, those that aren't moves left out. */
export function leaveOutKeys(moves: readonly string[]): LeaveOutKeys {
  const any = new Set<string>();
  const next = new Set<string>();
  for (const text of moves) {
    const m = readMove(text);
    if (m) (m.number ? next : any).add(m.key);
  }
  return { any, next };
}

/** Whether there is any move left out at all. */
export const leavesAny = (keys: LeaveOutKeys): boolean => keys.any.size > 0 || keys.next.size > 0;

/** Whether `san` is one of the moves left out (`keys`, from `leaveOutKeys`); `next`: it is the opponent's first move after the line's end. */
export function leftOut(keys: LeaveOutKeys, san: string, next: boolean): boolean {
  if (!keys.any.size && !(next && keys.next.size)) return false;
  const k = leaveOutKey(san);
  return k !== undefined && (keys.any.has(k) || (next && keys.next.has(k)));
}

/**
 * Whether a line leaves its checklist line through a move left out: one of the opponent's moves at
 * or after `from` in `path` (SAN) is one of `keys`. `opponentAt(i)` says whose move `path[i]` is.
 * `moved`: the opponent has moved between the checklist line's end and `from` (a stretch reached by
 * a note, §5.303), so its first move here is no longer the next one.
 */
export function leavesThrough(path: readonly string[], from: number, opponentAt: (i: number) => boolean, keys: LeaveOutKeys, moved = false): boolean {
  if (!leavesAny(keys)) return false;
  let next = !moved;
  for (let i = from; i < path.length; i++) {
    if (!opponentAt(i)) continue;
    if (leftOut(keys, path[i]!, next)) return true;
    next = false;
  }
  return false;
}

/**
 * The list as kept: each move in its shortest spelling (`Bxf4`, `5...Bd6`), written once, at most
 * `LEAVE_OUT_MAX`; one left out at any point is not kept as the next move too. Undefined when one
 * isn't a move in SAN.
 */
export function normalLeaveOut(moves: readonly string[]): string[] | undefined {
  const read = moves.map(readMove);
  const any = new Set(read.flatMap((m) => (m && !m.number ? [m.key] : [])));
  const out: string[] = [];
  const seen = new Set<string>();
  for (const m of read) {
    if (!m) return undefined;
    if (seen.has(m.key) || (m.number && any.has(m.key)) || out.length >= LEAVE_OUT_MAX) continue;
    seen.add(m.key);
    out.push(`${m.number ?? ''}${m.key}`);
  }
  return out;
}

/** Of the list, the moves left out at the opponent's turn: all at its next move after the line's end (`next`), later those left out at any point. */
export const leftOutNow = (moves: readonly string[], next: boolean): string[] => moves.filter((text) => next || !NUMBERED.test(text));

/** The number of the opponent's next move after `plies` moves from the start, as the list has it: `5...` for Black's, `5.` for White's. `side` is ours. */
export function nextNumber(plies: number, side: Color): string {
  const ply = plies % 2 === (side === 'white' ? 1 : 0) ? plies : plies + 1;
  return `${Math.floor(ply / 2) + 1}${side === 'white' ? '...' : '.'}`;
}

/** The first move of the list whose number isn't the opponent's next move's after `plies` moves from the start; undefined when each fits. */
export function misnumbered(moves: readonly string[], plies: number, side: Color): string | undefined {
  const at = nextNumber(plies, side);
  return moves.find((text) => (readMove(text)?.number ?? at) !== at);
}

/** A move of the list without its number. */
export const unnumbered = (text: string): string => text.replace(NUMBERED, '$3');

/** The list for another way into the same end: its next moves by the number they have after `plies` moves. */
export const renumbered = (moves: readonly string[], plies: number, side: Color): string[] => moves.map((text) => (NUMBERED.test(text) ? `${nextNumber(plies, side)}${unnumbered(text)}` : text));

/** The moves of a text, apart: `5. Nf3, Bxf4` is two. */
export const leaveOutWords = (text: string): string[] => text.replace(/(\d)\s*(\.{3}|…|\.)\s*/g, '$1$2').split(/[\s,;]+/).filter(Boolean);

/** A move of the list as shown: `…Bxf4` for Black's and `Nf3` for White's; the next move with its number, `5...Bd6` and `5. Nf3`. `side` is ours. */
export const leaveOutText = (text: string, side: Color): string => (NUMBERED.test(text) ? text.replace(NUMBERED, (_, n: string, dots: string, san: string) => (dots === '.' ? `${n}. ${san}` : `${n}...${san}`)) : side === 'white' ? `…${text}` : text);
