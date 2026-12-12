// A line found inside one study (the owner's request of 2026-11-24, PLAN.md §5.210): moves typed
// from the start, numbered or not ("1. Nc3 d5 2. d4", "1.Nc3 d5 2.d4", "Nc3 d5 d4"), or a FEN, and
// the places in the study's chapters that reach them. The line itself first, played in that order
// (the open chapter before the others), then the chapters that reach its position by another
// order (D10's key, as the search page's). When no chapter reaches it, how far the study follows
// the line, so the move where it leaves is the one shown. Pure: the chapters as read, a query.
//
// A run of moves that starts anywhere in a line (the owner's request of 2026-12-12, §5.210): "7. g4
// h6 8. Nf3", "6... Qd6 7. Qh4", "g5 Nh5 e4". Every chapter's tree (main line and variations, not
// the moves written in comments) is walked for the places that play the run's moves one after the
// other; a move number, when given, must be the move's own. Listed after the line's own places.
import { Chess } from 'chessops/chess';
import { positionKeyOf } from '../chess/positionKey.ts';
import type { Position } from 'chessops/chess';
import type { Chapter, MoveNode } from './model.ts';
import { lineText, queryPosition, type ReachOf } from './search.ts';
import { transpositions } from './transpositions.ts';
import { startPosition, type Path } from './tree.ts';

export interface LineChapter {
  cid: string;
  /** The chapter's name. */
  name: string;
  chapter: Chapter;
}

export interface LineHit {
  cid: string;
  name: string;
  /** The place in the chapter: the moves from its start. */
  path: Path;
  /** `path` as movetext. */
  line: string;
  /** `line`: the moves as typed; `position`: the same position by another order; `partial`: as far as the chapter follows the line; `run`: the moves as a run inside a line. */
  how: 'line' | 'position' | 'partial' | 'run';
  /** For `partial`, how many of the line's moves the chapter plays. */
  moves?: number;
}

/** A place where a run of moves is played: the line from the chapter's start to the run's last move. */
export interface RunHit extends LineHit {
  how: 'run';
  /** The index in `path` of the run's first move. */
  from: number;
  /** The line's moves before the run, as movetext ("1. Nc3 d5 … 6. Bd3"), and the run's ("6... Qd6 7. Qh4"). */
  before: string;
  run: string;
}

/** At most this many runs listed; the rest counted. */
export const RUN_HITS = 50;

export interface FoundLine {
  /** The line read, as movetext ("1. Nc3 d5 2. d4"), or the FEN as typed. */
  line: string;
  /** Its moves, in the chapters' spelling; none for a FEN. */
  sans: string[];
  /** The chapters' places at it: the line's own first, then other orders. */
  hits: LineHit[];
  /** When no chapter reaches it: the chapter that follows the line furthest, at its last move there. */
  partial?: LineHit;
  /** The places that play the moves as a run anywhere in a line, after `hits`, at most RUN_HITS. */
  runs: RunHit[];
  /** How many more runs there are than listed. */
  runsMore: number;
  /** Whether the text read as moves from the start (or a FEN); when not, it was read as a run alone. */
  fromStart: boolean;
  /** The moves read as a run, as movetext ("7. g4 h6 8. Nf3", "g5 Nh5 e4"); absent for a FEN. */
  run?: string;
}

/**
 * The places in `chapters` (one study's, in its order) for `query`; undefined when the query
 * doesn't read as moves from the start, a FEN or a run of moves. `current` (the open chapter) comes
 * first among equals. A chapter that plays the line in its own order is listed by that place only.
 * Moves are also looked for as a run anywhere in a line (`runs`), after the line's own places.
 */
export function findLine(chapters: readonly LineChapter[], query: string, current?: string, reachOf: ReachOf = (c) => transpositions(c).reach): FoundLine | undefined {
  const asked = queryPosition(query);
  const run = asked?.fen ? undefined : readRun(query);
  const ordered = [...chapters.filter((c) => c.cid === current), ...chapters.filter((c) => c.cid !== current)];
  if (!asked) {
    if (!run) return undefined;
    const { runs, runsMore } = findRuns(ordered, run, []);
    return { line: run.text, sans: run.sans, hits: [], runs, runsMore, fromStart: false, run: run.text };
  }
  const sans = asked.sans ?? [];
  const initial = positionKeyOf(Chess.default());
  const lines: LineHit[] = [];
  const others: LineHit[] = [];
  let partial: LineHit | undefined;
  for (const c of ordered) {
    const start = startPosition(c.chapter);
    if (!start) continue;
    // The line's own moves, as far as the chapter plays them (a chapter from the start only).
    let played = 0;
    if (sans.length && positionKeyOf(start) === initial) {
      let node = c.chapter.root;
      for (const san of sans) {
        const next = node.children.find((child) => child.san === san);
        if (!next) break;
        node = next;
        played++;
      }
    }
    if (sans.length && played === sans.length) {
      lines.push({ cid: c.cid, name: c.name, path: sans, line: lineText(start, sans), how: 'line' });
      continue;
    }
    const paths = positionKeyOf(start) === asked.key ? [[] as Path] : reachOf(c.chapter).get(asked.key);
    if (paths?.length) {
      others.push({ cid: c.cid, name: c.name, path: paths[0]!, line: lineText(start, paths[0]!), how: 'position' });
      continue;
    }
    if (played > (partial?.moves ?? 0)) {
      const path = sans.slice(0, played);
      partial = { cid: c.cid, name: c.name, path, line: lineText(start, path), how: 'partial', moves: played };
    }
  }
  const hits = [...lines, ...others];
  const { runs, runsMore } = run ? findRuns(ordered, run, lines) : { runs: [], runsMore: 0 };
  return { line: asked.line, sans, hits, ...(hits.length || runs.length || !partial ? {} : { partial }), runs, runsMore, fromStart: true, ...(run ? { run: run.text } : {}) };
}

/** Moves typed as a run: their SAN as typed, and where the first must be when that is said. */
export interface RunQuery {
  /** The moves, as typed but for 0-0 (O-O) and a trailing ! or ?. */
  sans: string[];
  /** The first move's ply counted from the game's start (0: White's first move), from a move number. */
  ply?: number;
  /** The first move's side, from "…" with no number: 1 when it is Black's. */
  parity?: 0 | 1;
  /** The run as movetext. */
  text: string;
}

const SAN = /^(?:[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h](?:x[a-h])?[1-8](?:=?[QRBN])?|O-O(?:-O)?)[+#]?$/;

/** The text as a run of moves: SAN with or without move numbers ("7. g4 h6 8. Nf3", "6... Qd6", "…Qd6 Qh4", "g5 Nh5"); undefined when it isn't one, or its numbers disagree. */
export function readRun(query: string): RunQuery | undefined {
  const q = query.trim().replace(/…/g, '...');
  if (!q || q.includes('/')) return undefined;
  const tokens = q
    .replace(/(?<![A-Za-z\d])(\d+)\s*(\.+)\s*/g, ' $1$2 ')
    .replace(/(^|\s)(\.{2,})(?=\S)/g, '$1$2 ')
    .split(/\s+/)
    .filter(Boolean);
  const sans: string[] = [];
  let ply: number | undefined;
  let parity: 0 | 1 | undefined;
  let marker: { n?: number; black: boolean } | undefined;
  for (const token of tokens) {
    const numbered = /^(\d+)(\.+)$/.exec(token);
    if (numbered) {
      marker = { n: Number(numbered[1]), black: numbered[2]!.length > 1 };
      continue;
    }
    if (/^\.{2,}$/.test(token)) {
      marker = { ...marker, black: true };
      continue;
    }
    const san = token.replace(/[!?]+$/, '').replace(/^0-0-0/, 'O-O-O').replace(/^0-0/, 'O-O');
    if (!SAN.test(san)) return undefined;
    const k = sans.length;
    sans.push(san);
    if (marker) {
      if (marker.n !== undefined) {
        if (marker.n < 1) return undefined;
        const first = 2 * (marker.n - 1) + (marker.black ? 1 : 0) - k;
        if (first < 0 || (ply !== undefined && ply !== first)) return undefined;
        ply = first;
      }
      const side = (((marker.black ? 1 : 0) - k) % 2 + 2) % 2 as 0 | 1;
      if (parity !== undefined && parity !== side) return undefined;
      parity = side;
      marker = undefined;
    }
  }
  if (!sans.length || sans.length > 80) return undefined;
  const black = (ply ?? parity ?? 0) % 2 === 1;
  const text = sans
    .map((san, i) => {
      if (ply === undefined) return i === 0 && black ? `... ${san}` : san;
      const at = ply + i;
      const n = Math.floor(at / 2) + 1;
      return at % 2 ? (i === 0 ? `${n}... ${san}` : san) : `${n}. ${san}`;
    })
    .join(' ');
  return { sans, ...(ply !== undefined ? { ply } : {}), ...(parity !== undefined ? { parity } : {}), text };
}

/** A SAN as compared: no check mark, no `=` before a promotion. */
const plain = (san: string) => san.replace(/[+#]+$/, '').replace('=', '');
const PIECE = /^([KQRBN])([a-h]?[1-8]?)x?([a-h][1-8])$/;

/** Whether a typed move is the chapter's: the same, or the same piece to the same square where one of them names no file or rank ("Nd2" for "Nbd2", "Nbd2" for a needless "Nd2", "Nf6" for "Nxf6"). */
export function sameMove(typed: string, san: string): boolean {
  const a = plain(typed);
  const b = plain(san);
  if (a === b) return true;
  const x = PIECE.exec(a);
  const y = PIECE.exec(b);
  return !!x && !!y && x[1] === y[1] && x[3] === y[3] && (!x[2] || !y[2]);
}

/** The places in `ordered` (the open chapter first) where `run`'s moves are played one after the other, by the chapter's order of moves; those at the line's own places left out. */
function findRuns(ordered: readonly LineChapter[], run: RunQuery, lines: readonly LineHit[]): { runs: RunHit[]; runsMore: number } {
  const runs: RunHit[] = [];
  let runsMore = 0;
  const own = new Set(lines.map((h) => `${h.cid} ${h.path.join(' ')}`));
  for (const c of ordered) {
    const start = startPosition(c.chapter);
    if (!start) continue;
    const offset = 2 * (start.fullmoves - 1) + (start.turn === 'black' ? 1 : 0);
    const stack: string[] = [];
    const found = (from: number) => {
      const path = [...stack];
      if (from === 0 && own.has(`${c.cid} ${path.join(' ')}`)) return;
      if (runs.length >= RUN_HITS) {
        runsMore++;
        return;
      }
      const texts = moveTexts(start, path, from);
      runs.push({ cid: c.cid, name: c.name, path, line: lineText(start, path), how: 'run', from, before: texts.slice(0, from).join(' '), run: texts.slice(from).join(' ') });
    };
    // The run's moves from `node` on (its i-th move at `node`), on every child that plays the next.
    const follow = (node: MoveNode, i: number, from: number) => {
      stack.push(node.san);
      if (i === run.sans.length - 1) found(from);
      else for (const child of node.children) if (sameMove(run.sans[i + 1]!, child.san)) follow(child, i + 1, from);
      stack.pop();
    };
    const walk = (node: MoveNode, depth: number) => {
      const ply = offset + depth;
      if ((run.ply === undefined || run.ply === ply) && (run.parity === undefined || run.parity === ply % 2) && sameMove(run.sans[0]!, node.san)) {
        stack.length = depth;
        follow(node, 0, depth);
      }
      stack.length = depth;
      stack.push(node.san);
      // Past the run's ply nothing below can start it.
      if (run.ply === undefined || ply < run.ply) for (const child of node.children) walk(child, depth + 1);
      stack.length = depth;
    };
    for (const child of c.chapter.root.children) walk(child, 0);
  }
  return { runs, runsMore };
}

/** Each move of `path` as movetext, numbered as `lineText` numbers it and again at `from` when Black's. */
function moveTexts(start: Position, path: Path, from: number): string[] {
  return path.map((san, i) => {
    const ply = i + (start.turn === 'black' ? 1 : 0);
    const n = start.fullmoves + Math.floor(ply / 2);
    return ply % 2 ? (i === 0 || i === from ? `${n}... ${san}` : san) : `${n}. ${san}`;
  });
}
