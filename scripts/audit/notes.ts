// Past a "transposes to" note, and into a position the study drills by another move order (PLAN.md
// §5.239). A reply whose line ends in a note was judged on the moves before the note, so a line the
// judge drilled read as a cut once its note was written ("Jobava: rare replies" and the 3... Bf4 e6
// subtree, 2026-12-01); and the walk past the study's moves measured, as "past the study", moves the
// study does not play at a position it drills by another order or in another chapter (5. Bf4 f6 6. Qd2
// after 1. Nc3 d5 2. d4 g6 3. e4 c6 4. e5 Bg7, the main chapter's 3. Bf4 g6 4. e4 Bg7 5. e5). Here the
// study's own moves are followed from such a position, wherever it continues (any chapter, any
// order), and our moves there are measured as the next of the line's: a row's path is the line's own
// moves, then the moves where the position continues. Pure but for the measure.
import type { Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { makeSan, parseSan } from 'chessops/san';
import { positionKeyOf, type PositionKey } from '../../src/core/chess/positionKey.ts';
import type { Chapter } from '../../src/core/study/model.ts';
import type { Measure, MoveRow } from './difficulty.ts';
import { chapterRef } from '../../src/core/repertoire/lines.ts';
import { chapterName, isTransposeNote, lineOf, nodeAtSans, visits, type Colour, type TreeNode } from './study.ts';

/** Where the study continues a position: the place with the most moves below it, the first chapter on a tie (as study.ts transposeNotes names it). */
export interface Place {
  chapter: Chapter;
  path: string[];
  size: number;
}

const sizeOf = (n: TreeNode): number => n.children.reduce((a, c) => a + 1 + sizeOf(c), 0);

/** Every position the study continues from, with its place (the biggest, then the first). */
export function placesOf(chapters: readonly Chapter[]): Map<PositionKey, Place> {
  const out = new Map<PositionKey, Place>();
  for (const c of chapters) {
    for (const v of visits(c)) {
      if (!v.node.children.length) continue;
      const key = positionKeyOf(v.after);
      const size = sizeOf(v.node);
      const was = out.get(key);
      if (!was || size > was.size) out.set(key, { chapter: c, path: v.path, size });
    }
  }
  return out;
}

/**
 * The line ends of ours with no note (our move last, nothing below it), by the position they reach: a drilled position the
 * study continues nowhere. grow ends an order into one with a "transposes to" note, as into any drilled position (the batch
 * oo-replies-2026-12-17: 6. O-O-O Nc6 7. g4 met 6. g4 Nc6 7. O-O-O, a line end, and grew a second comment there); `placesOf`
 * comes first wherever it has the position. The first in study and tree order.
 */
export function lineEndsOf(chapters: readonly Chapter[]): Map<PositionKey, Place> {
  const out = new Map<PositionKey, Place>();
  for (const c of chapters) {
    for (const v of visits(c)) {
      if (v.node.children.length || !v.ours || v.node.comments.some(isTransposeNote)) continue;
      const key = positionKeyOf(v.after);
      if (!out.has(key)) out.set(key, { chapter: c, path: v.path, size: 0 });
    }
  }
  return out;
}

/** A place in words: its line from move 1, and its chapter when that is not `from`. */
export const placeText = (p: Place, from?: Chapter): string => `${lineOf(p.chapter, p.path)}${from && p.chapter.id === from.id ? '' : ` ${chapterRef(chapterName(p.chapter))}`}`;

/** The plies after a reply that its next three moves of ours can stand on (plies 1, 3 and 5 below it). */
export const WINDOW = 5;

export interface Followed {
  rows: (MoveRow & { via: string })[];
  /** Where the position continues; undefined when the study continues it nowhere. */
  to?: string;
}

/**
 * Our moves in the study after `pos`, wherever it continues, `plies` deep, each measured with the
 * line's own history (`before`: the FENs before `pos`, in order) and named by `path` (the line to
 * `pos`) and the moves there. A line there that ends in a note of its own is followed again, as long
 * as plies are left. `seen` keeps a cycle of notes from looping.
 */
export async function measureOn(o: { measure: Measure; places: ReadonlyMap<PositionKey, Place>; side: Colour; lineOf(path: readonly string[]): string; from?: Chapter }, path: readonly string[], pos: Position, before: readonly string[], plies: number, seen: Set<PositionKey> = new Set()): Promise<Followed> {
  const key = positionKeyOf(pos);
  const place = o.places.get(key);
  if (!place) return { rows: [] };
  const to = placeText(place, o.from);
  if (plies <= 0 || seen.has(key)) return { rows: [], to };
  seen.add(key);
  const at = nodeAtSans(place.chapter, place.path);
  if (!at) return { rows: [], to };
  const rows: Followed['rows'] = [];
  const walk = async (node: TreeNode, p: Position, line: string[], bef: string[], left: number): Promise<void> => {
    if (left <= 0) return;
    for (const child of node.children) {
      const move = parseSan(p, child.san);
      if (!move) continue;
      const san = makeSan(p, move);
      const here = [...line, san];
      if (p.turn === o.side) rows.push({ path: here, line: o.lineOf(here), via: to, ...(await o.measure.rate(p.clone(), bef, san)) });
      const after = p.clone();
      after.play(move);
      const next = [...bef, makeFen(p.toSetup())];
      if (!child.children.length && child.comments.some(isTransposeNote)) rows.push(...(await measureOn(o, here, after, next, left - 1, seen)).rows);
      else await walk(child, after, here, next, left - 1);
    }
  };
  await walk(at.node, pos.clone(), [...path], [...before], plies);
  return { rows, to };
}

/** A line of the subtree that ends in a "transposes to" note: its path, the position after it, the FENs before that. */
export interface NoteEnd {
  path: string[];
  pos: Position;
  before: string[];
}

/** The lines below `prefix` of a chapter that end in a "transposes to" note. */
export function noteEnds(chapter: Chapter, prefix: readonly string[]): NoteEnd[] {
  const out: NoteEnd[] = [];
  const fens = new Map<string, string[]>([['', []]]);
  for (const v of visits(chapter)) {
    const up = fens.get(v.path.slice(0, -1).join(' ')) ?? [];
    const mine = [...up, makeFen(v.before.toSetup())];
    fens.set(v.path.join(' '), mine);
    if (v.node.children.length || !v.node.comments.some(isTransposeNote)) continue;
    if (v.path.length < prefix.length || !prefix.every((s, i) => v.path[i] === s)) continue;
    out.push({ path: v.path, pos: v.after, before: mine });
  }
  return out;
}

/** What the difficulty file keeps of each note end (§5.239): where it continues, and how many of our moves were measured there. */
export interface NoteRecord {
  path: string[];
  line: string;
  /** Where the position continues; absent: nowhere in the study (a note to nowhere). */
  to?: string;
  rows: number;
}

/** The note ends within a reply's window: the line ends in a note at most four plies below it (or at the reply itself). */
export const notesUnder = <N extends { path: readonly string[] }>(reply: readonly string[], notes: readonly N[]): N[] => notes.filter((n) => n.path.length >= reply.length && n.path.length < reply.length + WINDOW && reply.every((s, i) => n.path[i] === s));

/** Where a "transposes to" note of the study leads into a chapter (§5.242). */
export interface NoteTarget {
  /** The position the note's line reaches, as the line in `chapter` where it continues. */
  to: string[];
  /** The note's line from move 1 (its chapter named when another). */
  line: string;
  /** The note's own line when it is in `chapter`. */
  notePath?: string[];
}

/**
 * Every "transposes to" note of the study (a line that ends in one) whose position continues in `chapter`
 * (§5.242): cutting a reply on the way to it would leave the note's line ending on the opponent's move,
 * and `apply` would drop the note. Pure.
 */
export function noteTargets(chapters: readonly Chapter[], chapter: Chapter): NoteTarget[] {
  const places = placesOf(chapters);
  const out: NoteTarget[] = [];
  for (const c of chapters) {
    for (const v of visits(c)) {
      if (v.node.children.length || !v.node.comments.some(isTransposeNote)) continue;
      const place = places.get(positionKeyOf(v.after));
      if (!place || place.chapter.id !== chapter.id) continue;
      out.push({ to: place.path, line: `${lineOf(c, v.path)}${c.id === chapter.id ? '' : ` ${chapterRef(chapterName(c))}`}`, ...(c.id === chapter.id ? { notePath: v.path } : {}) });
    }
  }
  return out;
}
