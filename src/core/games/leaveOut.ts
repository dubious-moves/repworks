// A checklist line's left-out moves (PLAN.md §5.285): the opponent's moves a line's practice never
// plays and its repertoire lines, idea cards and storm leave out below its end, so a line can cover
// the branches that avoid a transposition into another line (the owner's example: every branch
// where Black never trades with ...Bxf4). A move is written in SAN and matched whatever its
// disambiguation or check sign: a piece's move by the piece, the square and whether it captures
// (Bxf4, Nd7 for Nbd7 and Nfd7 alike), a pawn's as written (exd5, e5, e8=Q), castling as O-O or
// O-O-O. Pure.

/** The most moves a line leaves out. */
export const LEAVE_OUT_MAX = 12;

const PIECE = /^([KQRBN])[a-h]?[1-8]?(x?)([a-h][1-8])$/;
const PAWN = /^([a-h])(?:(x)([a-h]))?([1-8])(?:=?([QRBN]))?$/;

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

/** The moves as matched, those that aren't moves left out. */
export function leaveOutKeys(sans: readonly string[]): Set<string> {
  const out = new Set<string>();
  for (const s of sans) {
    const k = leaveOutKey(s);
    if (k) out.add(k);
  }
  return out;
}

/** Whether `san` is one of the moves left out (`keys`, from `leaveOutKeys`). */
export const leftOut = (keys: ReadonlySet<string>, san: string): boolean => keys.size > 0 && keys.has(leaveOutKey(san) ?? '');

/**
 * Whether a line leaves its checklist line through a move left out: one of the opponent's moves at
 * or after `from` in `path` (SAN) is one of `keys`. `opponentAt(i)` says whose move `path[i]` is.
 */
export function leavesThrough(path: readonly string[], from: number, opponentAt: (i: number) => boolean, keys: ReadonlySet<string>): boolean {
  if (!keys.size) return false;
  for (let i = from; i < path.length; i++) if (opponentAt(i) && leftOut(keys, path[i]!)) return true;
  return false;
}

/**
 * The list as kept: each move in its shortest spelling, written once, at most `LEAVE_OUT_MAX`;
 * undefined when one isn't a move in SAN.
 */
export function normalLeaveOut(sans: readonly string[]): string[] | undefined {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const s of sans) {
    const k = leaveOutKey(s);
    if (!k) return undefined;
    if (seen.has(k) || out.length >= LEAVE_OUT_MAX) continue;
    seen.add(k);
    out.push(k);
  }
  return out;
}
