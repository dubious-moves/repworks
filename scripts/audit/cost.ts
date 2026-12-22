// What a change costs (PLAN.md §5.236): every question to the owner says how many positions with a
// move of ours stand below a move, that is what goes if the move changes, counting a position once
// and not counting one that another move order or a "transposes to" note still reaches. Three
// sessions wrote their own scripts for it; `audit.ts cost` prints it, with the lines below the move to
// their ends and which of the positions are his own moves (his original file: its moves and its
// comments' clickable lines).
//
// The study is read as positions joined by moves, over every chapter and move order: a line that
// ends in a "transposes to" note stands on the position its note names, so whatever continues from
// there is reached through it. Changing our move at a position changes it wherever the position
// stands (one position, one move), so the move is taken out of that graph, and what the study's
// starts still reach without it stays. Pure: the chapters and his files come in.
import type { Position } from 'chessops/chess';
import { positionKeyOf, type PositionKey } from '../../src/core/chess/positionKey.ts';
import { playedLines } from '../../src/core/repertoire/lines.ts';
import type { Chapter } from '../../src/core/study/model.ts';
import { startPosition } from '../../src/core/study/tree.ts';
import { chapterName, isTransposeNote, lineOf, nodeAtSans, sideOf, visits, type Visit } from './study.ts';

const bare = (s: string) => s.replace(/[+#!?]/g, '');

/**
 * The moves of ours in the owner's original files, by position and move (whatever the move order):
 * those of the file's tree and those of its comments' clickable lines. Each with where it stands, in
 * words. Keyed `<position key>|<move without marks>`.
 */
export function ownerMoves(files: readonly Chapter[], side: 'white' | 'black'): Map<string, string> {
  const out = new Map<string, string>();
  for (const f of files) {
    for (const v of visits(f)) {
      if (v.ours) {
        const k = moveKey(v.before, v.node.san);
        if (!out.has(k)) out.set(k, 'in his original file');
      }
      for (const text of v.node.comments) {
        for (const p of playedLines(text, v.after, v.before)) {
          if (!p.placed) continue;
          p.sans.forEach((san, i) => {
            const pos = p.positions[i];
            if (!pos || pos.turn !== side || san === '--') return;
            const k = moveKey(pos, san);
            if (!out.has(k)) out.set(k, `in a comment's line of his original file, at ${lineOf(f, v.path)}`);
          });
        }
      }
    }
  }
  return out;
}

export const moveKey = (pos: Position, san: string) => `${positionKeyOf(pos)}|${bare(san)}`;

export interface CostPosition {
  /** The line to the position and our move there, in full from move 1. */
  line: string;
  ours: string;
  /** Another way into it without the move (a line from a start, in full), when the study has one: it stays. */
  otherWay?: string;
  /** His own move there: where it stands in his original file. */
  his?: string;
}

export interface Cost {
  chapter: string;
  /** The move asked about, as its line in full. */
  move: string;
  /** Whether it is ours (then it is itself the first thing that changes). */
  ours: boolean;
  /** Its own move again when it is his. */
  his?: string;
  /** The lines below it to their ends, in full; a line that ends in a "transposes to" note says so. */
  lines: string[];
  /** The positions strictly below it with a move of ours, each once. */
  positions: CostPosition[];
  counts: {
    /** Positions below it with a move of ours, each once. */
    below: number;
    /** Of them, still reached by another move order or a "transposes to" note. */
    stay: number;
    /** Of them, gone if the move changes: the cost. */
    go: number;
    /** His own moves among those that go, and among all below. */
    hisGo: number;
    hisBelow: number;
    /** The comments below it (with what they show), which go with their moves. */
    comments: number;
  };
}

/** Moves without numbers from a position: "1. Nc3 d5 2. d4", "4... e6 5. e3". */
function numbered(start: Position, sans: readonly string[]): string {
  let full = start.fullmoves;
  let white = start.turn === 'white';
  const out: string[] = [];
  sans.forEach((san, i) => {
    if (white) out.push(`${full}. ${san}`);
    else out.push(i === 0 ? `${full}... ${san}` : san);
    if (!white) full++;
    white = !white;
  });
  return out.join(' ');
}

/** The study's positions joined by its moves, walked once for any number of costs (PLAN.md §5.310). */
export interface CostIndex {
  /** From each position, its moves: each with the position it reaches, in the study's order. */
  edges: Map<PositionKey, { san: string; to: PositionKey }[]>;
  starts: { key: PositionKey; pos: Position }[];
  /** Each chapter's moves, in its order. */
  visits: Map<Chapter, { v: Visit; from: PositionKey }[]>;
}

export function costIndex(chapters: readonly Chapter[]): CostIndex {
  const out: CostIndex = { edges: new Map(), starts: [], visits: new Map() };
  for (const c of chapters) {
    const s = startPosition(c);
    if (s && !out.starts.some((x) => x.key === positionKeyOf(s))) out.starts.push({ key: positionKeyOf(s), pos: s });
    const list: { v: Visit; from: PositionKey }[] = [];
    for (const v of visits(c)) {
      const from = positionKeyOf(v.before);
      const to = positionKeyOf(v.after);
      list.push({ v, from });
      const moves = out.edges.get(from) ?? [];
      if (!moves.some((e) => e.to === to)) moves.push({ san: v.node.san, to });
      out.edges.set(from, moves);
    }
    out.visits.set(c, list);
  }
  return out;
}

/**
 * The cost of changing the move at `path` (SANs from the chapter's start, to and with the move) of
 * `chapter`, over the whole study `chapters`. `owner`: ownerMoves of his original files. `index`: the
 * study's, made once for several costs.
 */
export function costOf(chapters: readonly Chapter[], chapter: Chapter, path: readonly string[], owner: ReadonlyMap<string, string> = new Map(), whose?: (path: readonly string[]) => string | undefined, index: CostIndex = costIndex(chapters)): Cost {
  const at = nodeAtSans(chapter, path);
  if (!at || !at.path.length) throw new Error(`no such move in ${chapterName(chapter)}: ${path.join(' ')}`);
  const up = nodeAtSans(chapter, at.path.slice(0, -1))!;
  const cutSan = bare(at.path.at(-1)!);
  const side = sideOf(chapter);
  const ours = up.pos.turn === side;

  // The study's positions joined by its moves, the move asked about left out; what its starts still reach.
  const { edges, starts } = index;
  const cutFrom = positionKeyOf(up.pos);
  const way = new Map<PositionKey, string>();
  for (const s of starts) {
    if (way.has(s.key)) continue;
    const sans = new Map<PositionKey, string[]>([[s.key, []]]);
    const queue = [s.key];
    way.set(s.key, '');
    while (queue.length) {
      const k = queue.shift()!;
      for (const e of edges.get(k) ?? []) {
        if (way.has(e.to) || (k === cutFrom && bare(e.san) === cutSan)) continue;
        const next = [...sans.get(k)!, e.san];
        sans.set(e.to, next);
        way.set(e.to, numbered(s.pos, next));
        queue.push(e.to);
      }
    }
  }

  const below = (p: readonly string[]) => p.length > at.path.length && at.path.every((x, i) => p[i] === x);
  const lines: string[] = [];
  const positions = new Map<PositionKey, CostPosition>();
  let comments = 0;
  const moves = index.visits.get(chapter) ?? [...visits(chapter)].map((v) => ({ v, from: positionKeyOf(v.before) }));
  for (const { v, from: k } of moves) {
    if (!(below(v.path) || v.path.length === at.path.length && v.path.every((x, i) => x === at.path[i]))) continue;
    if (below(v.path) && v.node.comments.some((t) => t.trim() && !isTransposeNote(t))) comments++;
    if (!v.node.children.length) {
      const note = v.node.comments.find(isTransposeNote);
      lines.push(`${lineOf(chapter, v.path)}${note ? ` {${note.replace(/\s+/g, ' ').trim()}}` : ''}`);
    }
    if (!v.ours || !below(v.path)) continue;
    if (positions.has(k)) continue;
    const other = way.get(k);
    // His original file first (by position and move), else whose the move of the chapter is (§5.239: his device's commits, no known writer).
    const his = owner.get(moveKey(v.before, v.node.san)) ?? whose?.(v.path);
    positions.set(k, { line: lineOf(chapter, v.path), ours: v.node.san, ...(other !== undefined ? { otherWay: other } : {}), ...(his ? { his } : {}) });
  }
  const list = [...positions.values()];
  const go = list.filter((p) => p.otherWay === undefined);
  const hisMove = ours ? (owner.get(moveKey(up.pos, at.path.at(-1)!)) ?? whose?.(at.path)) : undefined;
  return {
    chapter: chapterName(chapter),
    move: lineOf(chapter, at.path),
    ours,
    ...(hisMove ? { his: hisMove } : {}),
    lines,
    positions: list,
    counts: { below: list.length, stay: list.length - go.length, go: go.length, hisGo: go.filter((p) => p.his).length, hisBelow: list.filter((p) => p.his).length, comments },
  };
}

/** The cost as text: the counts first, then the lines to their ends, then the positions that stay and those that go. */
export function costText(c: Cost): string {
  const n = c.counts;
  const head = `${c.move} (${c.chapter}): ${c.ours ? `our move${c.his ? `, HIS OWN (${c.his})` : ''}; if it changes, it goes, and` : "the opponent's move; if it goes,"} ${n.go} position(s) with a move of ours below it go with it (${n.hisGo} of them his own). Below it in the chapter: ${n.below} position(s) with a move of ours, each counted once; ${n.stay} of them still reached by another move order or a "transposes to" note, so they stay; ${n.hisBelow} his own (his original file, its moves and its comments' lines; else his decisions, his device's commits, or no known writer, as audit.ts moves reads it). ${n.comments} comment(s) below it.`;
  const out = [head, '', `Lines below it to their ends (${c.lines.length}):`, ...c.lines.map((l) => `  ${l}`)];
  const go = c.positions.filter((p) => p.otherWay === undefined);
  const stay = c.positions.filter((p) => p.otherWay !== undefined);
  out.push('', `Go (${go.length}):`, ...go.map((p) => `  ${p.line}${p.his ? `  HIS (${p.his})` : ''}`));
  out.push('', `Stay, reached otherwise (${stay.length}):`, ...stay.map((p) => `  ${p.line}${p.his ? `  HIS (${p.his})` : ''}\n      also by ${p.otherWay || '(the start)'}`));
  return out.join('\n');
}
