// Where storm positions come from (PLAN.md §5.40), ported from lichessable's shipped
// `stormFrontiers`, `stormDecisions`, `stormUncoveredMoves` and the scope filters
// (DESIGN-intuition-storm.md §4 stage 0, §14.18, §14.21, §19, §28), over the repertoire's
// chapters instead of a Chessable course's variations. Pure.
//
// - A **frontier** is the position a line ends on: past it the repertoire says nothing. Its side is
//   the chapter's. Lines shorter than `minVarPlies` and lines from a set-up position (a fragment no
//   real game passes through) make none; an end lines of both sides reach is ambiguous and left
//   out; an end where another line of the same side goes on is not an end (§14.18).
// - A **decision point** is a position where the opponent is to move that a line passes through,
//   with the replies the repertoire covers there (§19); the explorer's other replies are its gaps.
import type { Position } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { isNormal, type Color } from 'chessops/types';
import { positionKeyOf, type PositionKey } from '../chess/positionKey.ts';
import { standardUci } from '../chess/uci.ts';
import { header, type Chapter, type MoveNode, type RootNode } from '../study/model.ts';
import { startPosition } from '../study/tree.ts';
import { leavesThrough, type LeaveOutKeys } from '../games/leaveOut.ts';
import type { StormConfig } from './config.ts';
import { fenOf, sanToUci, positionOf, START_FEN } from './walk.ts';

const START_KEY = positionKeyOf(positionOf(START_FEN)!);

export interface LinePly {
  /** The position the move is played in, and its key. */
  before: string;
  key: PositionKey;
  uci: string;
  san: string;
  mover: Color;
}

/** A root-to-leaf line of a repertoire chapter, with its positions. */
export interface StormLine {
  sid: string;
  cid: string;
  /** The chapter's name, for a card's label. */
  name: string;
  side: Color;
  path: string[];
  plies: LinePly[];
  /** The position after the last move, and its key. */
  end: string;
  endKey: PositionKey;
  /** False for a chapter from a set-up position. */
  fromStart: boolean;
}

export interface LineRef {
  sid: string;
  cid: string;
  path: readonly string[];
}

/** A line's key, `sid/cid/path`: what the spread (lichessable §30) counts as one line end. */
export const lineRefKey = (r: LineRef): string => `${r.sid}/${r.cid}/${r.path.join(' ')}`;

/**
 * The plies `from`…`to` of a line from the start, numbered: "6. Be2 e5 7. Nb3", or "6... e5 7. Nb3"
 * when it starts on Black's move. What tells two line ends of one chapter apart on a card.
 */
export function numberedMoves(path: readonly string[], from = 0, to = path.length): string {
  const out: string[] = [];
  for (let i = Math.max(0, from); i < Math.min(to, path.length); i++) {
    const n = Math.floor(i / 2) + 1;
    if (i % 2 === 0) out.push(`${n}. ${path[i]}`);
    else out.push(i === from ? `${n}... ${path[i]}` : path[i]!);
  }
  return out.join(' ');
}

/** A line's last `plies` moves (one more to start on White's), numbered, with "…" when the line is longer. */
export function lineTail(path: readonly string[], plies = 4, to = path.length): string {
  const end = Math.min(to, path.length);
  let from = Math.max(0, end - plies);
  if (from % 2 === 1) from--;
  const moves = numberedMoves(path, from, end);
  return from > 0 ? `…${moves}` : moves;
}

const sideOf = (c: Chapter): Color | undefined => {
  const o = header(c, 'Orientation');
  return o === 'white' || o === 'black' ? o : undefined;
};

/** Every line of the given repertoire chapters (a chapter with no side or no legal start makes none). */
export function stormLines(chapters: readonly { sid: string; chapter: Chapter }[]): StormLine[] {
  const out: StormLine[] = [];
  for (const { sid, chapter } of chapters) {
    const side = sideOf(chapter);
    const start = startPosition(chapter);
    if (!side || !start) continue;
    const fromStart = positionKeyOf(start) === START_KEY;
    const name = header(chapter, 'ChapterName') || header(chapter, 'Event') || chapter.id;
    const walk = (node: RootNode | MoveNode, pos: Position, path: string[], plies: LinePly[]) => {
      let walked = 0;
      for (const child of node.children) {
        const move = parseSan(pos, child.san);
        if (!move || !isNormal(move)) continue;
        const before = fenOf(pos);
        const ply: LinePly = { before, key: positionKeyOf(pos), uci: standardUci(pos, move), san: child.san, mover: pos.turn };
        const after = pos.clone();
        after.play(move);
        walked++;
        walk(child, after, [...path, child.san], [...plies, ply]);
      }
      if (path.length > 0 && walked === 0) out.push({ sid, cid: chapter.id, name, side, path, plies, end: fenOf(pos), endKey: positionKeyOf(pos), fromStart });
    };
    walk(chapter.root, start, [], []);
  }
  return out;
}

/** Positions each side's lines stand on (every ply's `before`): the walk's re-entry stop (§14.18.4). */
export type Coverage = Record<Color, Set<PositionKey>>;

export function coverage(lines: readonly StormLine[]): Coverage {
  const cont: Coverage = { white: new Set(), black: new Set() };
  for (const l of lines) for (const p of l.plies) cont[l.side].add(p.key);
  return cont;
}

export interface Frontier {
  key: PositionKey;
  fen: string;
  side: Color;
  /** Lines ending here: the draw's weight. */
  n: number;
  /** Up to three line names. */
  names: string[];
  lines: LineRef[];
  /** The line's last move and the position it was played in (the invented line's seed, §20). */
  lastUci: string;
  lastSan: string;
  lastFen: string;
}

export interface FrontierSet {
  frontiers: Frontier[];
  cont: Coverage;
  /** Ends left out because another line goes on from them (§14.18). */
  covered: number;
  /** Ends left out because lines of both sides reach them. */
  ambiguous: number;
}

export function frontiers(lines: readonly StormLine[], c: StormConfig): FrontierSet {
  const cont = coverage(lines);
  const byEnd = new Map<PositionKey, { f: Frontier; w: number; b: number }>();
  for (const l of lines) {
    if (l.plies.length < c.minVarPlies || !l.fromStart) continue;
    let e = byEnd.get(l.endKey);
    const last = l.plies[l.plies.length - 1]!;
    if (!e) {
      e = { f: { key: l.endKey, fen: l.end, side: l.side, n: 0, names: [], lines: [], lastUci: last.uci, lastSan: last.san, lastFen: last.before }, w: 0, b: 0 };
      byEnd.set(l.endKey, e);
    }
    e.f.n++;
    if (l.side === 'white') e.w++;
    else e.b++;
    e.f.lines.push({ sid: l.sid, cid: l.cid, path: l.path });
    if (e.f.names.length < 3 && !e.f.names.includes(l.name)) e.f.names.push(l.name);
  }
  const out: Frontier[] = [];
  let covered = 0;
  let ambiguous = 0;
  for (const { f, w, b } of byEnd.values()) {
    if (w && b) {
      ambiguous++;
      continue;
    }
    f.side = w ? 'white' : 'black';
    if (cont[f.side].has(f.key)) {
      covered++;
      continue;
    }
    out.push(f);
  }
  return { frontiers: out, cont, covered, ambiguous };
}

export interface DecisionPoint {
  key: PositionKey;
  fen: string;
  /** The repertoire's side: the user, who answers the reply. */
  side: Color;
  n: number;
  names: string[];
  lines: LineRef[];
  /** The opponent's replies the repertoire plays here, standard UCI. */
  covered: Set<string>;
}

/** Positions with the opponent to move that a line passes, with the replies it covers (§19). */
export function decisions(lines: readonly StormLine[]): { points: DecisionPoint[]; cont: Coverage } {
  const cont = coverage(lines);
  const byPos = new Map<PositionKey, DecisionPoint & { mixed: boolean }>();
  for (const l of lines) {
    for (const p of l.plies) {
      if (p.mover === l.side) continue; // the user's own move: a choice, not a gap
      let e = byPos.get(p.key);
      if (!e) byPos.set(p.key, (e = { key: p.key, fen: p.before, side: l.side, n: 0, names: [], lines: [], covered: new Set(), mixed: false }));
      if (e.side !== l.side) {
        e.mixed = true;
        continue;
      }
      e.covered.add(p.uci);
      if (!l.fromStart) continue;
      e.n++;
      e.lines.push({ sid: l.sid, cid: l.cid, path: l.path });
      if (e.names.length < 3 && !e.names.includes(l.name)) e.names.push(l.name);
    }
  }
  const points: DecisionPoint[] = [];
  for (const e of byPos.values()) {
    if (e.mixed || !e.n) continue;
    const { mixed: _mixed, ...point } = e;
    points.push(point);
  }
  return { points, cont };
}

export interface ExplorerReply {
  san: string;
  white?: number;
  draws?: number;
  black?: number;
}

export interface Uncovered {
  uci: string;
  san: string;
  games: number;
  /** Percent of the position's games. */
  share: number;
}

/**
 * The replies the repertoire doesn't answer at a decision point (§19): read by SAN (the
 * explorer's UCI writes castling as king-takes-rook), over both floors, most played first.
 */
export function uncoveredMoves(point: Pick<DecisionPoint, 'fen' | 'covered'>, moves: readonly ExplorerReply[], total: number, c: StormConfig): Uncovered[] {
  const pos = positionOf(point.fen);
  if (!pos) return [];
  const out: Uncovered[] = [];
  for (const m of moves) {
    const games = (m.white || 0) + (m.draws || 0) + (m.black || 0);
    if (!games) continue;
    const uci = m.san ? sanToUci(pos, m.san) : undefined;
    if (!uci || point.covered.has(uci)) continue;
    if (games < c.uncMinGames) continue;
    const share = total > 0 ? (games / total) * 100 : 0;
    if (share < c.uncMinShare) continue;
    out.push({ uci, san: m.san, games, share });
  }
  out.sort((a, b) => b.games - a.games);
  return out.slice(0, c.uncMaxPerPosition);
}

/** What a session storms: the whole repertoire, a study, a chapter, or the lines through a position (§14.21, §28). */
export type StormScope =
  | { kind: 'all' }
  | { kind: 'study'; sid: string }
  | { kind: 'chapter'; sid: string; cid: string }
  /**
   * The lines through a position; `sid` and `side` keep to one study's chapters of one side (a
   * checklist line's, §5.272); `leaveOut` (`leaveOutKeys`, §5.285) leaves out a line through one of
   * those moves of the opponent's after the position.
   */
  | { kind: 'position'; key: PositionKey; sid?: string; side?: Color; leaveOut?: LeaveOutKeys };

/** Whether a line is in the scope; for a position, whether it stands on it (a line's end counts). */
export function lineInScope(l: StormLine, s: StormScope): boolean {
  switch (s.kind) {
    case 'all':
      return true;
    case 'study':
      return l.sid === s.sid;
    case 'chapter':
      return l.sid === s.sid && l.cid === s.cid;
    case 'position': {
      if ((s.sid !== undefined && l.sid !== s.sid) || (s.side !== undefined && l.side !== s.side)) return false;
      const at = l.plies.findIndex((p) => p.key === s.key);
      if (at < 0) return l.endKey === s.key;
      return !s.leaveOut || !leavesThrough(l.path, at, (i) => l.plies[i]!.mover !== l.side, s.leaveOut);
    }
  }
}

/**
 * The frontiers and decision points of the lines in scope. Coverage stays the whole repertoire's:
 * a walk out of a chapter's line into another chapter's still re-enters the repertoire. A
 * position scope keeps the frontiers and decision points past the position (at it or after it).
 */
export function inScope<T extends { lines: LineRef[]; key: PositionKey }>(items: readonly T[], lines: readonly StormLine[], s: StormScope): T[] {
  if (s.kind === 'all') return items.slice();
  const after = scopeAfter(lines, s);
  // By its position first: a set look-up, where a line's name is written out (the checklist asks this for each of its lines, §5.326).
  const near = after ? items.filter((it) => after.has(it.key)) : items;
  if (!near.length) return [];
  const keep = new Set<string>();
  for (const l of lines) if (lineInScope(l, s)) keep.add(l.sid + '/' + l.cid + '/' + l.path.join(' '));
  return near.filter((it) => it.lines.some((r) => keep.has(r.sid + '/' + r.cid + '/' + r.path.join(' '))));
}

/**
 * A position scope's places: the positions of its lines at the scope's position or after it (a
 * line's end included); undefined for the other scopes, which have no "after". What a position
 * scope keeps of the frontiers and decision points, and of the puzzles' anchors (§5.274).
 */
export function scopeAfter(lines: readonly StormLine[], s: StormScope): Set<PositionKey> | undefined {
  if (s.kind !== 'position') return undefined;
  const after = new Set<PositionKey>();
  for (const l of lines) {
    if (!lineInScope(l, s)) continue;
    const at = l.plies.findIndex((p) => p.key === s.key);
    if (at >= 0) for (const p of l.plies.slice(at)) after.add(p.key);
    after.add(l.endKey);
  }
  return after;
}

/**
 * Each chapter's stored positions per line (§5.116): how far it is behind its share, a chapter's
 * share being in proportion to its lines. A position counts once for every chapter among its lines.
 */
export function chapterShare(lines: readonly Pick<StormLine, 'sid' | 'cid'>[], stored: readonly { lines: readonly LineRef[] }[]): (r: LineRef) => number {
  const lineCount = new Map<string, number>();
  for (const l of lines) lineCount.set(l.sid + '/' + l.cid, (lineCount.get(l.sid + '/' + l.cid) ?? 0) + 1);
  const storedCount = new Map<string, number>();
  for (const p of stored) for (const c of new Set(p.lines.map((r) => r.sid + '/' + r.cid))) storedCount.set(c, (storedCount.get(c) ?? 0) + 1);
  return (r) => (storedCount.get(r.sid + '/' + r.cid) ?? 0) / Math.max(1, lineCount.get(r.sid + '/' + r.cid) ?? 0);
}

/** How far behind an item is: its chapter furthest behind, by `share`. */
export const behind = (it: { lines: readonly LineRef[] }, share: (r: LineRef) => number): number => it.lines.reduce((m, r) => Math.min(m, share(r)), Infinity);

/**
 * The next item from the chapter furthest behind its share (§5.116), removed from the pool: `pick`
 * chooses among that chapter's items (and any as far behind).
 */
export function drawBalanced<T extends { lines: readonly LineRef[] }>(pool: T[], share: (r: LineRef) => number, pick: (among: T[]) => T): T | null {
  if (!pool.length) return null;
  const low = pool.reduce((m, it) => Math.min(m, behind(it, share)), Infinity);
  const it = pick(pool.filter((x) => behind(x, share) === low));
  pool.splice(pool.indexOf(it), 1);
  return it;
}
