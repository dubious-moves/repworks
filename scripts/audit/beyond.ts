// The walk past the study's moves (PLAN.md §5.230): what the judge needs so that one run on a
// batch's result names every reply it would drill, or that is still to measure, at once.
//
// The judge read a comment's line only as far as it was written, and the replies at a newly drilled
// position that no comment showed only as "to measure": the batches of 2026-11-29 took 3 to 5 rounds
// of apply and check per new drilled line, and both second readers still found a hard only move the
// judge never listed (11... g5 12. Bxg5 at a drilled position; 10... Nxd5 11. Bxd7+ at a position
// the batch had just made drilled). So from every place where the study stops, the replies it does
// not have are followed and measured here:
// - at every position of the subtree with its comment lines put in where the opponent is to move
//   (drilled, inside a comment line, a line's end, a comment line's end): each reply of 2% or more
//   that neither the chapter nor a comment line has, and that does not lead into a position the study
//   continues from, when it is reached within the lowest bar's unclear zone or more (§5.240: a quarter
//   under the lowest reach at which the measure drills, 1 in 6,667 with both bars at 1 in 5,000), and at the chapter's own line ends also when it is played 10% or more there (a
//   likely reply in no line: shown in a comment with our move, by clickables' rule for a line's last
//   move; a comment line shows one continuation, as far as it is written);
// - after a reply of a comment line that has no move of ours after it: our move.
// Our move after such a reply is the measure's engine's best (one search at the measure's nodes),
// rated by the measure itself. The walk goes on below it (the explorer's replies at the next
// position, the same bar) while the reply is reached that often or more and either fewer than three
// of our moves stand between it and where the study stopped (the measure's "next three"), or our move
// was not easy, or the reply is common; at most eight of our moves deep. Reach only falls along a
// line, so nothing below a reply under the bar can be drilled.
//
// Pure but for what comes in: the explorer's answers, the engine's best move and the measure.
import type { Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { makeSan, parseSan } from 'chessops/san';
import type { CompactExplorer } from '../../src/core/explorer/providers.ts';
import type { Chapter } from '../../src/core/study/model.ts';
import { startPosition } from '../../src/core/study/tree.ts';
import { GUIDE_REACH, GUIDE_SHARE, type Measure, type MoveRow } from './difficulty.ts';
import { pastSafe, type PastPosition } from './inventory.ts';
import { lineOf } from './study.ts';

/** Where the walk met a reply: where the study stops, or below a reply the walk found itself. */
export type Met = 'drilled' | 'comment' | 'line end' | 'comment end' | 'beyond';

export interface BeyondReply {
  /** The line up to the reply, SANs from the chapter's start. */
  path: string[];
  line: string;
  share: number;
  games: number;
  reachAll: number;
  met: Met;
  /** Our move after it, the measure's engine's best, rated in `Beyond.rows`. */
  ours?: string;
  /** Why the walk has no move of ours after it. */
  none?: string;
  /** The reply with our move as a clickable line in a comment at its position: "(11... g5 12. Bxg5)". */
  shown?: string;
  /**
   * Our move reaches a position the study drills by another order or in another chapter (§5.239): the
   * study's move there, taken in place of the engine's, and where the position continues. A "transposes
   * to" note after our move, never a copy.
   */
  to?: string;
}

/** A reply the walk did not follow: it reaches a position the study drills elsewhere (§5.239). Where its line stands it takes a "transposes to" note. */
export interface TransposedReply {
  path: string[];
  line: string;
  share: number;
  reachAll: number;
  to: string;
}

export interface Beyond {
  replies: BeyondReply[];
  rows: MoveRow[];
  /** Positions whose explorer answer was missing: the walk did not go on below them. */
  unknown: string[];
  /**
   * Positions past the local index's plies (PLAN.md §5.236) where the walk stopped: a known limit,
   * not a missing answer. The walk only asks a position reached at the lowest bar's unclear zone or more, so a decision
   * hangs on each. Absent in a file made before 2026-11-30.
   */
  past?: PastPosition[];
  /** The comment replies with no move of ours after them that the walk answered (their rows are in `rows`). */
  answered: string[][];
  /** Replies reached at the walk's floor or more that lead into a position the study drills elsewhere (§5.239; absent in a file made before). */
  transposed?: TransposedReply[];
  /**
   * With the width rule (§5.238): the replies of the walk it stopped at (our move measured, nothing
   * below), the places below a narrow reply of the chapter it did not walk, and the rule it went by
   * (written by `audit.ts difficulty`, which `judge` compares with its own).
   */
  narrowed?: number;
  skipped?: number;
  width?: { narrow: number; wide: number; oneIn: number; floor?: number; keep?: readonly string[] };
  /**
   * The reach the walk went down to (§5.240): the lowest bar's unclear zone when it was made (1 in
   * 6,667 with the hard bar at 1 in 5,000). Absent in a file made before: it went to 1 in 20,000 (the
   * hard bar then), a superset of what a walk at a rarer bar's zone needs.
   */
  floor?: number;
}

/** A place where the study stops with the opponent to move, and the replies there that the study does not have. */
export interface Frontier {
  path: string[];
  reachAll: number;
  met: Exclude<Met, 'beyond'>;
  replies: readonly { san: string; share: number; games: number }[];
}

/** A reply of a comment line with nothing of ours after it: our move there is the walk's. */
export interface OpenReply {
  path: string[];
  reachAll: number;
  share: number;
}

export const WALK_SHARE = 0.02;
export const NEXT_THREE = 3;
export const WALK_DEPTH = 8;
/** The plies after our first move that a reply's next three moves of ours reach (plies 3 and 5 below it). */
export const NEXT_PLIES = 4;

export interface WalkIn {
  /** The chapter with its comment lines put in (commentlines.ts `graftComments`). */
  chapter: Chapter;
  frontiers: readonly Frontier[];
  open?: readonly OpenReply[];
  games(fen: string): Promise<CompactExplorer | undefined>;
  /** The measure's engine's best move at a position, as SAN; undefined when it gives none. */
  best(pos: Position): Promise<string | undefined>;
  measure: Measure;
  /** Whether the study continues from this position somewhere (by any chapter and move order): judged there, not walked. */
  continued(pos: Position): boolean;
  each?(row: MoveRow): void;
  /** Whether a position the explorer has no answer for lies past the local index's plies (asked after its answer came back empty). */
  isPast?(fen: string): boolean;
  /**
   * The width rule (PLAN.md §5.238): whether the judge will make a reply of the walk a clickable line
   * (narrow, not common, not kept), given its line, share and reach. Such a reply's line shows it and our
   * move after it: our move is found and measured (its difficulty marks the comment), and the walk goes
   * no deeper below it.
   */
  narrow?(path: readonly string[], share: number, reach: number): boolean;
  /** Whether a place the study stops lies below a reply of the chapter the width rule makes a clickable line: not walked. */
  below?(path: readonly string[]): boolean;
  /** Where the study continues a position (§5.239), in words, with the size of what stands below it there; undefined when nowhere. */
  transposes?(pos: Position): { to: string; size: number } | undefined;
  /** Our moves where the study continues the position after `path`, `plies` deep, measured as the line's next (notes.ts measureOn). */
  follow?(path: readonly string[], pos: Position, before: readonly string[], plies: number): Promise<MoveRow[]>;
  /** Where the walk is, for the progress line: the place it starts from, of how many. */
  at?(index: number, of: number, line: string): void;
}

/** Our legal moves at a position, as SAN (a pawn reaching the last rank promotes to a queen only). */
function legalSans(pos: Position): string[] {
  const out: string[] = [];
  for (const [from, dests] of pos.allDests()) {
    for (const to of dests) {
      const piece = pos.board.get(from);
      const last = piece?.role === 'pawn' && (to >> 3 === 7 || to >> 3 === 0);
      out.push(makeSan(pos, { from, to, ...(last ? { promotion: 'queen' as const } : {}) }));
    }
  }
  return out;
}

const fenOf = (p: Position) => makeFen(p.toSetup());
/** A move with its number as a comment's line writes it: "11... g5" first, "12. Bxg5", and a black move after a white one bare. */
const numbered = (p: Position, san: string, first: boolean) => (p.turn === 'white' ? `${p.fullmoves}. ${san}` : first ? `${p.fullmoves}... ${san}` : san);

export async function walkBeyond(o: WalkIn): Promise<Beyond> {
  const start = startPosition(o.chapter);
  if (!start) throw new Error('the chapter has no start position');
  const replies: BeyondReply[] = [];
  const rows: MoveRow[] = [];
  const unknown = new Set<string>();
  const past: PastPosition[] = [];
  const answered: string[][] = [];
  const lineAt = (path: readonly string[]) => lineOf(o.chapter, path);
  const at = (path: readonly string[]): { pos: Position; before: string[] } | undefined => {
    const pos = start.clone();
    const before: string[] = [];
    for (const san of path) {
      const move = parseSan(pos, san);
      if (!move) return undefined;
      before.push(fenOf(pos));
      pos.play(move);
    }
    return { pos, before };
  };

  const ours = async (path: string[], pos: Position, before: string[], reach: number, share: number, depth: number, reply?: BeyondReply, stop = false): Promise<void> => {
    if (pos.isEnd()) {
      if (reply) reply.none = 'the game is over';
      return;
    }
    // A move of ours into a position the study drills by another order or in another chapter (§5.239): the study's move, not the engine's.
    let into: { san: string; to: string; size: number } | undefined;
    if (o.transposes) {
      for (const san of legalSans(pos)) {
        const m = parseSan(pos, san);
        if (!m) continue;
        const after = pos.clone();
        after.play(m);
        const t = o.transposes(after);
        if (t && (!into || t.size > into.size)) into = { san, ...t };
      }
    }
    const san = into?.san ?? (await o.best(pos.clone()));
    const move = san === undefined ? undefined : parseSan(pos, san);
    if (!san || !move) {
      if (reply) reply.none = 'the engine gave no move';
      return;
    }
    const played = makeSan(pos, move);
    if (reply) {
      reply.ours = played;
      if (into) reply.to = into.to;
    }
    const rated = await o.measure.rate(pos.clone(), [...before], played);
    const row: MoveRow = { path: [...path, played], line: lineAt([...path, played]), ...rated };
    rows.push(row);
    o.each?.(row);
    if (into) {
      // Measured on where the study continues, as far as the reply's next three moves reach; the walk goes no deeper here.
      const after = pos.clone();
      after.play(move);
      for (const r of (await o.follow?.([...path, played], after, [...before, fenOf(pos)], NEXT_PLIES)) ?? []) {
        rows.push(r);
        o.each?.(r);
      }
      if (stop) narrowed++;
      return;
    }
    const d = depth + 1;
    const common = reach >= GUIDE_REACH && share >= GUIDE_SHARE;
    if (stop) {
      narrowed++;
      return;
    }
    // As far as a verdict can hang on (§5.240): the lowest bar's unclear zone.
    if (!(reach >= pastSafe()) || d >= WALK_DEPTH) return;
    if (!(d < NEXT_THREE || rated.cls !== 'easy' || common)) return;
    const after = pos.clone();
    after.play(move);
    if (after.isEnd() || o.continued(after)) return;
    const fen = fenOf(after);
    const ex = await o.games(fen);
    if (!ex) {
      if (o.isPast?.(fen)) {
        const parts = fen.split(' ');
        past.push({ fen, line: lineAt([...path, played]), ply: (Number(parts[5] ?? 1) - 1) * 2 + (parts[1] === 'b' ? 1 : 0), bound: reach, hangs: !(reach < pastSafe()) });
      } else unknown.add(fen);
      return;
    }
    const next = ex.moves.map((m) => {
      const n = (m.white ?? 0) + (m.draws ?? 0) + (m.black ?? 0);
      return { san: m.san, share: ex.total ? n / ex.total : 0, games: n };
    });
    await theirs([...path, played], after, [...before, fenOf(pos)], reach, d, 'beyond', next);
  };

  const theirs = async (path: string[], pos: Position, before: string[], reach: number, depth: number, met: Met, list: Frontier['replies']): Promise<void> => {
    for (const r of list) {
      if (!(r.share >= WALK_SHARE)) continue;
      const rr = reach * r.share;
      // A likely reply under the bar is listed at the chapter's own line ends only (clickables' rule for a line's last move); a comment line shows one continuation, as far as it is written.
      const likely = met === 'line end' && r.share >= GUIDE_SHARE;
      if (!(rr >= pastSafe()) && !likely) continue;
      const move = parseSan(pos, r.san);
      if (!move) continue;
      const after = pos.clone();
      after.play(move);
      if (o.continued(after)) {
        // Not walked: judged where the study continues it. Named, for the note where its line stands (§5.239).
        const t = o.transposes?.(after);
        if (t) {
          const tpath = [...path, makeSan(pos, move)];
          transposed.push({ path: tpath, line: lineAt(tpath), share: r.share, reachAll: rr, to: t.to });
        }
        continue;
      }
      const rpath = [...path, makeSan(pos, move)];
      const reply: BeyondReply = { path: rpath, line: lineAt(rpath), share: r.share, games: r.games, reachAll: rr, met };
      replies.push(reply);
      await ours(rpath, after, [...before, fenOf(pos)], rr, r.share, depth, reply, o.narrow?.(rpath, r.share, rr) ?? false);
      if (reply.ours) reply.shown = `(${numbered(pos, rpath.at(-1)!, true)} ${numbered(after, reply.ours, false)})`;
    }
  };

  let narrowed = 0;
  let skipped = 0;
  const transposed: TransposedReply[] = [];
  const places = o.frontiers.length + (o.open?.length ?? 0);
  let placed = 0;
  for (const f of o.frontiers) {
    o.at?.(++placed, places, lineAt(f.path));
    const here = at(f.path);
    if (!here || Number.isNaN(f.reachAll)) continue;
    if (o.below?.(f.path)) {
      skipped++;
      continue;
    }
    await theirs(f.path, here.pos, here.before, f.reachAll, 0, f.met, f.replies);
  }
  for (const r of o.open ?? []) {
    o.at?.(++placed, places, lineAt(r.path));
    const here = at(r.path);
    if (!here || Number.isNaN(r.reachAll)) continue;
    if (o.below?.(r.path)) {
      skipped++;
      continue;
    }
    const n = rows.length;
    await ours(r.path, here.pos, here.before, r.reachAll, r.share, 0);
    if (rows.length > n) answered.push(r.path);
  }
  return { replies, rows, unknown: [...unknown], ...(past.length ? { past } : {}), answered, ...(o.transposes ? { transposed } : {}), ...(o.narrow || o.below ? { narrowed, skipped } : {}) };
}

/**
 * The places where the walk starts, from an inventory made with its comments (inventory.ts,
 * commentlines.ts): every row's replies that no line of the chapter or a comment has and that do not
 * lead into a position the study continues from; `inComment(path)` says whether a position lies
 * inside a comment line.
 */
export function frontiersOf(rows: readonly { path: string[]; reachAll: number; end?: true; commentEnd?: true; uncovered: readonly { san: string; share: number; games: number; elsewhere: boolean }[] }[], has: (path: readonly string[]) => boolean, inComment: (path: readonly string[]) => boolean): Frontier[] {
  const seen = new Map<string, Frontier>();
  for (const r of rows) {
    const id = r.path.join(' ');
    const replies = r.uncovered.filter((m) => !m.elsewhere && !has([...r.path, m.san])).map((m) => ({ san: m.san, share: m.share, games: m.games }));
    const met: Frontier['met'] = r.commentEnd ? 'comment end' : r.end ? 'line end' : inComment(r.path) ? 'comment' : 'drilled';
    const was = seen.get(id);
    if (!was) seen.set(id, { path: r.path, reachAll: r.reachAll, met, replies });
    else if (was.met === 'drilled' && met !== 'drilled') was.met = met;
  }
  return [...seen.values()].filter((f) => f.replies.length);
}
