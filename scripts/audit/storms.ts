// A pawn storm that has reached us at a line's end (PLAN.md §5.258; the owner's rule of 2026-12-06, rules.md section 3,
// and his words on what "resolved" means, about 11:40 UTC: "I meant that when black has a successful pawn storm (it
// reaches our pawns) we need to clarify which way to take and blockade etc."). The readings, the coordinator's from his
// words, his to change:
// - Our wing: the wing our king is castled on (the a- to c-file, or the g- or h-file, on its own first two ranks); its
//   files are a, b, c for a king on the queen's side and f, g, h for one on the king's side. Our king not castled: no wing,
//   nothing read. "Ours" is the repertoire's colour.
// - Contact on our wing: an opponent's pawn and one of our pawns on our wing's files can take each other (they stand
//   diagonally next to each other; theirs against our d-pawn, ...c5 at d4, is a break in the centre, not this), or an
//   opponent's pawn attacks a piece of ours standing in front of the king (on our wing's files, on our first three ranks:
//   ...b4 hitting Nc3 after O-O-O). Rammed pawns (face to face, neither can take) are a blockade: no contact.
// - Coming: no contact, but an opponent's pawn one move from it (one step, or two from its starting square, onto a square
//   from which it would be in contact): a note, never a fault.
// - What a line must show at an end with contact: our answer and what follows, each comment line from the end continued
//   until no contact is left on our wing at its last position (SETTLED; otherwise STILL IN CONTACT); or a comment that says
//   which way to take or how to blockade (EXPLAINED: a sentence of the end's comment holding a word of taking or of the
//   blockade, see TAKE_WORDS, and a square or move on our wing, "a3", "axb4", "bxc3"). The verdict per end with contact:
//   CONTACT SETTLED (it has comment lines and each is SETTLED), else EXPLAINED, else OPEN.
// Pure; no engine is needed (the command shows Stockfish's eval at the end only with --sf).
import type { Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { makeSquare } from 'chessops/util';
import { playedLines } from '../../src/core/repertoire/lines.ts';
import type { Chapter } from '../../src/core/study/model.ts';
import { linePlaces } from './judge.ts';
import { lineOf, visits, isTransposeNote, type Colour } from './study.ts';

type Wing = 'queen' | 'king';

/** The wing a side's king is castled on: on the a- to c-file or the g- or h-file, on its own first two ranks (none in the centre, none up the board). */
export function castledWing(pos: Position, side: Colour): Wing | undefined {
  const k = pos.board.kingOf(side);
  if (k === undefined) return undefined;
  const file = k % 8;
  const rank = Math.floor(k / 8);
  const home = side === 'white' ? rank <= 1 : rank >= 6;
  if (!home) return undefined;
  if (file <= 2) return 'queen';
  if (file >= 6) return 'king';
  return undefined;
}

/** The files of a wing: a, b and c in front of a king on the queen's side, f, g and h in front of one on the king's side. */
export const WING_FILES: Record<Wing, readonly number[]> = { queen: [0, 1, 2], king: [5, 6, 7] };

const PIECE: Record<string, string> = { knight: 'N', bishop: 'B', rook: 'R', queen: 'Q', king: 'K' };
const other = (c: Colour): Colour => (c === 'white' ? 'black' : 'white');
const name = (c: Colour) => (c === 'white' ? 'White' : 'Black');
/** The squares a pawn of `side` on `sq` attacks. */
function pawnAttacks(sq: number, side: Colour): number[] {
  const f = sq % 8;
  const r = Math.floor(sq / 8) + (side === 'white' ? 1 : -1);
  if (r < 0 || r > 7) return [];
  return [f - 1, f + 1].filter((x) => x >= 0 && x <= 7).map((x) => r * 8 + x);
}

/** One contact: the opponent's pawn and what of ours it meets. */
export interface Contact {
  /** Their pawn's square. */
  pawn: string;
  /** Our pawn's or piece's square. */
  ours: string;
  /** "pawn", or the piece's letter ("N"). */
  what: string;
}

/** The contacts on our wing in `pos` (none when our king is not castled): see the head of this file. */
export function contactsAt(pos: Position, ours: Colour): Contact[] {
  const wing = castledWing(pos, ours);
  if (!wing) return [];
  const files = WING_FILES[wing];
  const theirs = other(ours);
  const out: Contact[] = [];
  const b = pos.board;
  const rankOf = (sq: number) => (ours === 'white' ? Math.floor(sq / 8) + 1 : 8 - Math.floor(sq / 8));
  for (const p of b.pieces(theirs, 'pawn')) {
    for (const t of pawnAttacks(p, theirs)) {
      const role = b.getRole(t);
      if (!role || b.getColor(t) !== ours) continue;
      if (!files.includes(t % 8)) continue;
      // Pawn for pawn: theirs diagonally next to one of ours on our wing's files (each can take the other). Their pawn
      // against our d-pawn (...c5 at d4) is a break in the centre, not a storm that reached the king's pawns.
      if (role === 'pawn') out.push({ pawn: makeSquare(p), ours: makeSquare(t), what: 'pawn' });
      // A piece in front of the king: on our wing's files, on our first three ranks.
      else if (rankOf(t) <= 3) out.push({ pawn: makeSquare(p), ours: makeSquare(t), what: PIECE[role]! });
    }
  }
  return out.sort((x, y) => x.pawn.localeCompare(y.pawn) || x.ours.localeCompare(y.ours));
}

/** Contacts as words: "Black's b4 against our Nc3; Black's a4 against our pawn b3". */
export function contactText(cs: readonly Contact[], ours: Colour): string {
  return cs.map((c) => `${name(other(ours))}'s ${c.pawn} against our ${c.what === 'pawn' ? `pawn ${c.ours}` : `${c.what}${c.ours}`}`).join('; ');
}

/**
 * The opponent's pawns one move from contact on our wing (none when there is contact already): each with the square it
 * would reach, by a step onto an empty square or two from its starting rank over an empty one.
 */
export function comingAt(pos: Position, ours: Colour): { pawn: string; to: string }[] {
  if (!castledWing(pos, ours) || contactsAt(pos, ours).length) return [];
  const theirs = other(ours);
  const b = pos.board;
  const dir = theirs === 'white' ? 8 : -8;
  const start = theirs === 'white' ? 1 : 6;
  const out: { pawn: string; to: string }[] = [];
  for (const p of b.pieces(theirs, 'pawn')) {
    const steps = [p + dir, ...(Math.floor(p / 8) === start ? [p + 2 * dir] : [])];
    for (const to of steps) {
      if (to < 0 || to > 63 || b.occupied.has(to)) break;
      const moved = pos.clone();
      moved.board.take(p);
      moved.board.set(to, { role: 'pawn', color: theirs });
      if (contactsAt(moved, ours).some((c) => c.pawn === makeSquare(to))) out.push({ pawn: makeSquare(p), to: makeSquare(to) });
    }
  }
  return out;
}

/**
 * The words of taking or of a blockade (§5.258): one of them in a sentence of the end's comment with a square or move on
 * our wing reads as EXPLAINED. Which way to take, the recapture, the pawn pushed past to lock, a file kept shut.
 */
export const TAKE_WORDS = /\b(takes?|taking|taken|captures?|capturing|recaptur\w*|exchang\w*|trades?|block\w*|blockad\w*|locks?|locked|closes?|closed|shut|bypass\w*|ignor\w*)\b/i;

/** The sentences of a comment, its bracketed commands ([%cal …]) taken out; its lines stay (a sentence may name our answer in one). */
export function sentencesOf(text: string): string[] {
  return text
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+(?=[A-Z(])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Whether the end's comment says which way to take or how to blockade on our wing, and why it reads so (or why not). */
export function explains(text: string, wing: Wing | undefined): { explained: boolean; why: string } {
  if (!wing) return { explained: false, why: 'our king not castled' };
  if (!text.trim()) return { explained: false, why: 'no comment' };
  const files = WING_FILES[wing].map((f) => 'abcdefgh'[f]).join('');
  const onWing = new RegExp(`(?:^|[^A-Za-z0-9])([NBRQK]?[a-h]?x?[${files}][1-8])(?![0-9])`);
  for (const s of sentencesOf(text)) {
    const word = s.match(TAKE_WORDS)?.[0];
    const square = s.match(onWing)?.[1];
    if (word && square) return { explained: true, why: `"${word}" and ${square} in one sentence` };
  }
  return { explained: false, why: `no sentence with a word of taking or blockading and a square on our wing (the ${files.split('').join(', ')}-files)` };
}

/** A comment line from an end: its moves from move 1, and the contact left at its last position. */
export interface StormLine {
  path: string[];
  line: string;
  /** The FEN of its last position. */
  last: string;
  left: Contact[];
  settled: boolean;
}

export interface StormEnd {
  path: string[];
  line: string;
  /** The FEN at the end. */
  fen: string;
  wing?: Wing;
  contacts: Contact[];
  coming: { pawn: string; to: string }[];
  lines: StormLine[];
  explained: boolean;
  explainedWhy: string;
  /** No contact at the end, but the drilled line met contact on our wing before it and its own moves settled it. */
  settledInLine: boolean;
}

export type StormVerdict = 'CONTACT SETTLED' | 'EXPLAINED' | 'OPEN';

/** CONTACT SETTLED when it has comment lines and each settles; else EXPLAINED when its comment says how; else OPEN. */
export function verdictOf(lines: readonly { settled: boolean }[], explained: boolean): StormVerdict {
  if (lines.length && lines.every((l) => l.settled)) return 'CONTACT SETTLED';
  return explained ? 'EXPLAINED' : 'OPEN';
}

/**
 * Every end of a drilled line at or below `prefix` (our last move, nothing after it, no "transposes to" note) with what it
 * shows on our castled wing: the contact at the end, the opponent's pawns one move from it, each comment line from the end
 * (a line that starts after our last move, or a branch deeper in one) with the contact left at its last position, whether
 * the comment explains it, and whether the drilled line met contact before its end and settled it itself.
 */
export function stormEnds(chapter: Chapter, prefix: readonly string[], ours: Colour): StormEnd[] {
  const out: StormEnd[] = [];
  // Contact met on the way, by path (a node is visited after its parent).
  const metOnWay = new Map<string, boolean>();
  for (const v of visits(chapter)) {
    const before = metOnWay.get(v.path.slice(0, -1).join(' ')) ?? false;
    const contacts = contactsAt(v.after, ours);
    metOnWay.set(v.path.join(' '), before || contacts.length > 0);
    if (!v.ours || v.node.children.length || v.node.comments.some(isTransposeNote)) continue;
    if (!prefix.every((s, i) => v.path[i] === s)) continue;
    const text = v.node.comments.join(' ');
    const lines: StormLine[] = [];
    if (contacts.length) {
      const played = playedLines(text, v.after, v.before);
      const seen = new Set<string>();
      for (const place of linePlaces(text, v.path, v.after, v.before)) {
        if (place.start.length < v.path.length || !v.path.every((s, i) => place.start[i] === s) || place.path.length <= v.path.length) continue;
        const key = place.path.join(' ');
        if (seen.has(key)) continue;
        seen.add(key);
        const last = played[place.index]!.positions.at(-1)!;
        const left = contactsAt(last, ours);
        lines.push({ path: place.path, line: lineOf(chapter, place.path), last: makeFen(last.toSetup()), left, settled: left.length === 0 });
      }
    }
    const wing = castledWing(v.after, ours);
    const e = explains(text, wing);
    out.push({ path: v.path, line: lineOf(chapter, v.path), fen: makeFen(v.after.toSetup()), ...(wing ? { wing } : {}), contacts, coming: comingAt(v.after, ours), lines, explained: e.explained, explainedWhy: e.why, settledInLine: !contacts.length && before });
  }
  return out;
}
