// The notation as Qchess's study page lays it out (PLAN.md §4.11, D21): the main line in rows of
// two moves under a move number, broken by its comments and its variations, each on rows of
// their own. A variation runs inline; where it forks, every continuation becomes a branch on its
// own indented line, the first one first. Moves are numbered as Qchess numbers them: "N." before
// each White move, "N..." before a Black move only at the start of a line or a branch.
// A variation or a branch starting with an alternative of the chapter's side (§5.283: not the first
// of two moves of ours or more at a node) is marked, for the view to fold.
import { glyphSymbol } from '../pgn/nags.ts';
import { isAlternative } from '../repertoire/choices.ts';
import { header, type Chapter, type MoveNode } from './model.ts';
import { startPosition, type Path } from './tree.ts';

export interface Move {
  path: Path;
  key: string;
  san: string;
  glyphs: string;
}

/** A main-line cell: a move, a gap ("…", the row was broken), or nothing (the line ended). */
export type Cell = Move | 'gap' | 'none';

export type Row =
  | { kind: 'pair'; number: number; white: Cell; black: Cell }
  | { kind: 'comment'; path: Path; text: string }
  | { kind: 'variation'; line: Line };

export type Inline = ({ kind: 'move'; number: string | undefined } & Move) | { kind: 'comment'; path: Path; text: string };

/** A variation, or a branch of one: its moves and comments, then its branches where it forks. */
export interface Line {
  depth: number;
  items: Inline[];
  branches: Line[];
  /** Starts with an alternative of the chapter's side (§5.283). */
  alternative?: true;
  /** The moves in it, its branches' included. */
  moves: number;
}

/** A path as one string, for keys and lookups. */
export const pathKey = (path: Path) => path.join(' ');

const moveOf = (node: MoveNode, path: Path): Move => ({ path, key: pathKey(path), san: node.san, glyphs: node.nags.map(glyphSymbol).join('') });

export function notation(chapter: Chapter): Row[] {
  const side = header(chapter, 'Orientation');
  const pos = startPosition(chapter);
  let ply = pos ? (pos.fullmoves - 1) * 2 + (pos.turn === 'white' ? 1 : 2) : 1;
  const rows: Row[] = chapter.root.comments.map((text) => ({ kind: 'comment', path: [], text }));
  let row: Extract<Row, { kind: 'pair' }> | undefined;
  const close = (black: Cell) => {
    if (!row) return;
    if (row.black === 'none') row.black = black;
    rows.push(row);
    row = undefined;
  };
  let path: Path = [];
  let siblings = chapter.root.children.slice(1);
  for (let node = chapter.root.children[0]; node; node = node.children[0]) {
    const before = path;
    path = [...path, node.san];
    const white = ply % 2 === 1;
    const number = Math.ceil(ply / 2);
    if (node.startingComments.length) {
      close('gap');
      for (const text of node.startingComments) rows.push({ kind: 'comment', path, text });
    }
    if (white) {
      close('gap');
      row = { kind: 'pair', number, white: moveOf(node, path), black: 'none' };
    } else {
      row ??= { kind: 'pair', number, white: 'gap', black: 'none' };
      row.black = moveOf(node, path);
    }
    if (!white || node.comments.length || siblings.length) close('gap');
    for (const text of node.comments) rows.push({ kind: 'comment', path, text });
    // Siblings are the first move's: an alternative when the chapter's side plays them.
    for (const v of siblings) rows.push({ kind: 'variation', line: line(v, ply, before, 0, isAlternative(1, 2, mover(ply), side), side) });
    siblings = node.children.slice(1);
    ply++;
  }
  close('none');
  return rows;
}

/** Who plays the move at `ply` (1 is White's first move). */
const mover = (ply: number) => (ply % 2 === 1 ? 'white' : 'black');

function line(start: MoveNode, startPly: number, before: Path, depth: number, alternative = false, side?: string): Line {
  const made = (l: Omit<Line, 'moves' | 'alternative'>): Line => {
    const moves = l.items.filter((t) => t.kind === 'move').length + l.branches.reduce((n, b) => n + b.moves, 0);
    return alternative ? { ...l, moves, alternative: true } : { ...l, moves };
  };
  const items: Inline[] = [];
  let node = start;
  let ply = startPly;
  let path = before;
  for (;;) {
    path = [...path, node.san];
    for (const text of node.startingComments) items.push({ kind: 'comment', path, text });
    const white = ply % 2 === 1;
    const number = white ? `${(ply + 1) / 2}.` : ply === startPly ? `${ply / 2}...` : undefined;
    items.push({ kind: 'move', number, ...moveOf(node, path) });
    for (const text of node.comments) items.push({ kind: 'comment', path, text });
    if (node.children.length > 1) {
      const at = path;
      const n = node.children.length;
      return made({ depth, items, branches: node.children.map((c, i) => line(c, ply + 1, at, depth + 1, isAlternative(i, n, mover(ply + 1), side), side)) });
    }
    const next = node.children[0];
    if (!next) return made({ depth, items, branches: [] });
    node = next;
    ply++;
  }
}
