// The line ends with a pawn storm under way (PLAN.md §5.258; the owner's rule of 2026-12-06, rules.md section 3: "In case
// of a pawn storm, we need to see it "resolved" or at least explain how it should be resolved"). The readings are the
// coordinator's and batch `setup-be3-2026-12-06`'s, sent to him as a question (recommended yes), his to change:
// - Under way at a line end (the position after our last drilled move): the kings castled on opposite wings (OPPOSITE
//   CASTLING), or a wing's pawns run at a castled king (PAWNS AT THE KING): the attacker's g- and h-pawns at a king on the
//   g- or h-file, its a-, b- and c-pawns at a king on the a-, b- or c-file, two of them on their fourth rank or further, or
//   one on its fifth or further. A king is castled on a wing when it stands on those files on its own first two ranks. Both
//   sides are read: our pawns at his king and his at ours (the repertoire's colour says which is ours).
// - Resolved: each comment line from that end (a likely reply and what follows) reaches a position where Stockfish holds:
//   its last two positions within half a pawn (SETTLES), or both 3.00 or more for one side (WON, the attack has won);
//   otherwise STILL MOVING. Every line SETTLES or WON: RESOLVED.
// - Explained: the end's comment says how it resolves in words (EXPLAINED): its prose, the clickable lines and every
//   bracketed group taken out, holds two sentences or more, and a word of a storm's resolution (see STORM_WORDS). A test of
//   the words' presence only: the batch reads what they say.
// - The verdict per end: RESOLVED, else EXPLAINED, else OPEN.
// Pure: Stockfish's scores are passed in.
import type { Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { makeSquare } from 'chessops/util';
import { playedLines } from '../../src/core/repertoire/lines.ts';
import type { Chapter } from '../../src/core/study/model.ts';
import { linePlaces } from './judge.ts';
import { lineOf, visits, isTransposeNote, type Colour } from './study.ts';

export type StormKind = 'OPPOSITE CASTLING' | 'PAWNS AT THE KING';

export interface StormRead {
  kinds: StormKind[];
  /** Why, in words: "our king c1, Black's g8"; "White's pawns g4, h5 at Black's king on g8". */
  why: string[];
}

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

/** The files a storm at a king on `wing` runs on: the a-, b- and c-pawns at a queen's-side king, the g- and h-pawns at a king's-side king (his words). */
const STORM_FILES: Record<Wing, number[]> = { queen: [0, 1, 2], king: [6, 7] };

/** `side`'s pawns on the storm files at a king on `wing`, with how far each has gone (its rank counted from its own side, 2 at the start). */
function stormPawns(pos: Position, side: Colour, wing: Wing): { square: string; rank: number }[] {
  const out: { square: string; rank: number }[] = [];
  for (const sq of pos.board.pieces(side, 'pawn')) {
    if (!STORM_FILES[wing].includes(sq % 8)) continue;
    const r = Math.floor(sq / 8) + 1;
    out.push({ square: makeSquare(sq), rank: side === 'white' ? r : 9 - r });
  }
  return out.sort((a, b) => a.square.localeCompare(b.square));
}

/** A storm under way: two of the pawns on their fourth rank or further, or one on its fifth or further. */
const storming = (pawns: readonly { rank: number }[]): boolean => pawns.filter((p) => p.rank >= 4).length >= 2 || pawns.some((p) => p.rank >= 5);

const name = (side: Colour) => (side === 'white' ? 'White' : 'Black');

/** Whether a pawn storm is under way in `pos`, and why; `ours` is the repertoire's colour (the words say "our" for it). */
export function stormAt(pos: Position, ours: Colour): StormRead {
  const kinds: StormKind[] = [];
  const why: string[] = [];
  const theirs: Colour = ours === 'white' ? 'black' : 'white';
  const kingText = (side: Colour) => {
    const k = pos.board.kingOf(side);
    return k === undefined ? '?' : makeSquare(k);
  };
  const wingOf = { [ours]: castledWing(pos, ours), [theirs]: castledWing(pos, theirs) } as Record<Colour, Wing | undefined>;
  if (wingOf[ours] && wingOf[theirs] && wingOf[ours] !== wingOf[theirs]) {
    kinds.push('OPPOSITE CASTLING');
    why.push(`our king ${kingText(ours)}, ${name(theirs)}'s ${kingText(theirs)}`);
  }
  for (const attacker of [ours, theirs] as const) {
    const defender: Colour = attacker === 'white' ? 'black' : 'white';
    const wing = wingOf[defender];
    if (!wing) continue;
    const pawns = stormPawns(pos, attacker, wing).filter((p) => p.rank >= 4);
    if (!storming(pawns)) continue;
    if (!kinds.includes('PAWNS AT THE KING')) kinds.push('PAWNS AT THE KING');
    why.push(`${attacker === ours ? 'our' : `${name(attacker)}'s`} pawns ${pawns.map((p) => p.square).join(', ')} at ${defender === ours ? 'our' : `${name(defender)}'s`} king on ${kingText(defender)}`);
  }
  return { kinds, why };
}

/** How a comment line ends: Stockfish over its last two positions. */
export type Settle = 'SETTLES' | 'WON' | 'STILL MOVING';

/** Within half a pawn over the last two positions: settles (his batch's reading). */
export const SETTLE_CP = 50;
/** 3.00 or more for one side on both: the attack has won. */
export const WON_STORM_CP = 300;

/** The reading of a line's last scores (centipawns from our side, a mate as ±(10000 − moves)), oldest first; two at least. */
export function settleOf(scores: readonly number[]): Settle {
  const [a, b] = scores.slice(-2);
  if (a === undefined || b === undefined) return 'STILL MOVING';
  if ((a >= WON_STORM_CP && b >= WON_STORM_CP) || (a <= -WON_STORM_CP && b <= -WON_STORM_CP)) return 'WON';
  return Math.abs(b - a) <= SETTLE_CP ? 'SETTLES' : 'STILL MOVING';
}

/**
 * The words of a storm's resolution (§5.258): one of them, in two sentences or more of the end's prose, reads as EXPLAINED.
 * Who is faster, the pawn break, a file opened or kept shut, a king safe or mated.
 */
export const STORM_WORDS = /\b(storms?|attack\w*|race|faster|slower|quicker|breaks?|lever|opens?|opened|opening|files?|mat(?:e|es|ing)|locks?|locked|blocks?|blocked|closes?|closed|exchang\w*|trades?|safe)\b/i;

/** The prose of a comment: its clickable lines and every bracketed group taken out. */
export function proseOf(text: string, after: Position, before: Position | undefined): string {
  const keep = text.split('');
  // A branch is written inside its line: the spans may nest, so they are blanked in place, not cut.
  for (const p of playedLines(text, after, before)) if (p.placed && p.sans.length) for (let i = p.line.from; i < p.line.to; i++) keep[i] = ' ';
  let out = keep.join('');
  for (let prev = ''; prev !== out; ) {
    prev = out;
    out = out.replace(/\([^()]*\)/g, ' ');
  }
  return out.replace(/\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Sentences of three words or more in a text. */
export function sentencesOf(prose: string): string[] {
  return prose
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.split(/\s+/).filter((w) => /[A-Za-z]/.test(w)).length >= 3);
}

/** Whether the end's comment explains how the storm resolves, and why it reads so (or why not). */
export function explains(prose: string): { explained: boolean; why: string } {
  const n = sentencesOf(prose).length;
  const word = prose.match(STORM_WORDS)?.[0];
  if (n >= 2 && word) return { explained: true, why: `${n} sentence(s) of prose, "${word}" among them` };
  if (!prose) return { explained: false, why: 'no prose' };
  return { explained: false, why: n < 2 ? `${n} sentence(s) of prose (two or more wanted)` : 'no word of how it resolves (storm, attack, break, file, faster, …)' };
}

/** A comment line from a storm end: its moves from move 1, and the positions whose scores decide it (its last three, the end's own among them when short). */
export interface StormLine {
  path: string[];
  line: string;
  fens: string[];
}

export interface StormEnd {
  path: string[];
  line: string;
  storm: StormRead;
  lines: StormLine[];
  explained: boolean;
  explainedWhy: string;
}

/**
 * Every end of a drilled line at or below `prefix` (our last move, nothing after it, no "transposes to" note), read for a
 * storm, with its comment's lines from the end (a line that starts after our last move, or deeper in such a line) and
 * whether its prose explains it. Ends with no storm are given too (`storm.kinds` empty), for the count.
 */
export function stormEnds(chapter: Chapter, prefix: readonly string[], ours: Colour, positions = 3): StormEnd[] {
  const out: StormEnd[] = [];
  for (const v of visits(chapter)) {
    if (!v.ours || v.node.children.length || v.node.comments.some(isTransposeNote)) continue;
    if (!prefix.every((s, i) => v.path[i] === s)) continue;
    const storm = stormAt(v.after, ours);
    const text = v.node.comments.join(' ');
    const played = playedLines(text, v.after, v.before);
    const lines: StormLine[] = [];
    const seen = new Set<string>();
    for (const place of linePlaces(text, v.path, v.after, v.before)) {
      if (place.start.length < v.path.length || !v.path.every((s, i) => place.start[i] === s) || place.path.length <= v.path.length) continue;
      const p = played[place.index]!;
      const all = [...(p.lead?.positions ?? []), ...p.positions];
      // From the end on: the end's position, then every position the line reaches.
      const fromEnd = all.slice(Math.max(0, all.length - (place.path.length - v.path.length) - 1));
      const key = place.path.join(' ');
      if (seen.has(key)) continue;
      seen.add(key);
      lines.push({ path: place.path, line: lineOf(chapter, place.path), fens: fromEnd.slice(-positions).map((x) => makeFen(x.toSetup())) });
    }
    const e = explains(proseOf(text, v.after, v.before));
    out.push({ path: v.path, line: lineOf(chapter, v.path), storm, lines, explained: e.explained, explainedWhy: e.why });
  }
  return out;
}

export type StormVerdict = 'RESOLVED' | 'EXPLAINED' | 'OPEN';

/** RESOLVED when it has lines and each settles or has won; else EXPLAINED when its prose says how; else OPEN. */
export function verdictOf(settles: readonly Settle[], explained: boolean): StormVerdict {
  if (settles.length && settles.every((s) => s !== 'STILL MOVING')) return 'RESOLVED';
  return explained ? 'EXPLAINED' : 'OPEN';
}

/** A score in pawns from our side as text: "+0.62", "-1.20", "#3", "-#2" (a mate from `cpOf`'s ±(10000 − moves)). */
export function oursText(cp: number): string {
  if (Math.abs(cp) >= 9000) return `${cp > 0 ? '' : '-'}#${10000 - Math.abs(cp)}`;
  const v = cp / 100;
  return v > 0 ? `+${v.toFixed(2)}` : v.toFixed(2);
}

