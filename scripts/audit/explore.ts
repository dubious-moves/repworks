// cdbexplore for the repertoire audit (PLAN.md §5.220). q_extension's tools/cdbexplore.mjs builds
// ChessDB's own tree below a PGN's line ends and the close decisions of the repertoire's side, so
// ChessDB's evals there rest on more than one search. This module is what the audit needs around
// it: the PGN the tool wants (the opponent's moves carrying their share of the games, the lines
// that end in a "transposes to" note left out), its record and log read back as a report the next
// worker finds in the data repo (`notes/<sid>/cdbexplore/<name>.md` and `.json`), and the time
// before which a cached ChessDB answer is stale. Pure: chapters, texts and answers in.
import { Chess, type Position } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { ChildNode, defaultGame, makePgn, Node, type PgnNodeData } from 'chessops/pgn';
import { makeSan, parseSan } from 'chessops/san';
import type { CompactExplorer } from '../../src/core/explorer/providers.ts';
import { fenKey, type ChessdbAnswer } from '../../src/core/explorer/search.ts';
import { header, type Chapter } from '../../src/core/study/model.ts';
import { lineText } from '../../src/core/study/search.ts';
import { startPosition } from '../../src/core/study/tree.ts';
import { chapterName, nodeAtSans, sansOf, sideOf, visits, type Colour, type TreeNode } from './study.ts';

export const exploreDir = (sid: string) => `notes/${sid}/cdbexplore/`;
export const EXPLORE_NAME = /^[a-z0-9][a-z0-9-]{0,79}$/;

/** A name for an exploration from what it covers: the subtree's moves, or the chapter's name. */
export function exploreName(chapter: Chapter, line: string): string {
  const slug = (s: string) => s.toLowerCase().replace(/\d+\.(\.\.)?/g, ' ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return (line.trim() ? slug(line) : slug(chapterName(chapter)) || chapter.id.toLowerCase()).slice(0, 80);
}

const isJoin = (n: TreeNode & { comments?: string[] }) => !n.children.length && (n.comments ?? []).some((t) => /transposes to|continues in/.test(t));

export interface ExplorePgn {
  text: string;
  /** Positions where the opponent is to move and a share was written. */
  shared: number;
  /** Positions whose games are not known: their moves carry no share, and the tool's order by reach is off. */
  missing: string[];
  /** Lines left out: they end in a "transposes to" note, and their position is explored where it continues. */
  dropped: number;
  /** Line ends in the file. */
  ends: number;
}

/**
 * A chapter, or the subtree below `prefix` with the moves that lead to it, as the PGN cdbexplore
 * reads: `[White "Repertoire"]` (or Black) names the repertoire's side, every move of the opponent
 * carries its share of the games at its position (`{ 27.3% }`), so the tool explores the most
 * reached positions first; comments, glyphs and arrows are left out, and so is a line that ends in
 * a "transposes to" note. `RepworksChapter` and `RepworksLine` say what it was made from.
 */
export function explorePgn(o: { study: string; chapter: Chapter; prefix: readonly string[]; games: (fen: string) => CompactExplorer | undefined }): ExplorePgn {
  const { chapter, prefix } = o;
  const start = startPosition(chapter);
  if (!start) throw new Error(`${chapterName(chapter)}: its start position can't be read`);
  const side = sideOf(chapter);
  const out: ExplorePgn = { text: '', shared: 0, missing: [], dropped: 0, ends: 0 };
  const game = defaultGame<PgnNodeData>(() => new Map());
  const line = lineText(start, prefix);
  game.headers = new Map([
    ['Event', `${o.study}: ${chapterName(chapter)}${line ? `, ${line}` : ''}`],
    ['White', side === 'white' ? 'Repertoire' : '?'],
    ['Black', side === 'black' ? 'Repertoire' : '?'],
    ['Result', '*'],
    ['Orientation', side],
    ['RepworksChapter', chapter.id],
    ['RepworksLine', line],
    ...(header(chapter, 'FEN') ? ([['FEN', header(chapter, 'FEN')!], ['SetUp', '1']] as [string, string][]) : []),
  ]);
  const walk = (from: TreeNode, to: Node<PgnNodeData>, pos: Chess, depth: number) => {
    // On the way to the subtree, only the move that leads there; below it, every move but the joins.
    const kept = depth < prefix.length ? from.children.filter((c) => c.san === prefix[depth]) : from.children.filter((c) => !isJoin(c));
    out.dropped += depth < prefix.length ? 0 : from.children.length - kept.length;
    if (!kept.length) {
      out.ends++;
      return;
    }
    const theirs = pos.turn !== side;
    const fen = makeFen(pos.toSetup());
    const ex = theirs ? o.games(fen) : undefined;
    if (theirs && !ex) out.missing.push(fen);
    if (theirs && ex) out.shared++;
    for (const c of kept) {
      const move = parseSan(pos, c.san);
      if (!move) continue;
      const san = makeSan(pos, move);
      const m = ex?.moves.find((x) => x.san === san);
      const share = ex ? (100 * ((m?.white ?? 0) + (m?.draws ?? 0) + (m?.black ?? 0))) / Math.max(1, ex.total) : undefined;
      const child = new ChildNode<PgnNodeData>({ san, ...(share !== undefined ? { comments: [`${share.toFixed(1)}%`] } : {}) });
      to.children.push(child);
      const next = pos.clone();
      next.play(move);
      walk(c, child, next, depth + 1);
    }
  };
  walk(chapter.root, game.moves, start.clone(), 0);
  out.text = makePgn(game);
  return out;
}

/**
 * One line that ends at a position, for an exploration on demand: the moves to the position, and
 * when a decision of ours there hangs on ChessDB's eval, each candidate as a move from it (the
 * first the main line, the others as variations), so the positions after them are the line ends
 * the tool deepens. Undefined when a move is not legal.
 */
export function linePgn(o: { moves: readonly string[]; candidates?: readonly string[]; side: Colour; event: string }): string | undefined {
  const pos = Chess.default();
  const game = defaultGame<PgnNodeData>(() => new Map());
  game.headers = new Map([['Event', o.event], ['White', o.side === 'white' ? 'Repertoire' : '?'], ['Black', o.side === 'black' ? 'Repertoire' : '?'], ['Result', '*'], ['Orientation', o.side], ['RepworksLine', lineText(Chess.default(), o.moves)]]);
  let at: Node<PgnNodeData> = game.moves;
  for (const san of o.moves) {
    const move = parseSan(pos, san);
    if (!move) return undefined;
    const child = new ChildNode<PgnNodeData>({ san: makeSan(pos, move) });
    at.children.push(child);
    at = child;
    pos.play(move);
  }
  for (const san of o.candidates ?? []) {
    const move = parseSan(pos, san);
    if (!move) return undefined;
    at.children.push(new ChildNode<PgnNodeData>({ san: makeSan(pos, move) }));
  }
  return makePgn(game);
}

/**
 * Several positions in one file for cdbexplore, as `linePgn` writes one: the lines merged into one tree (a move met by two
 * lines written once), each line's candidates at its end. grow's `--explore-out` (the SHARP positions, his rule of
 * 2026-12-16). Undefined where a line or a candidate does not play.
 */
export function linesPgn(o: { lines: readonly { moves: readonly string[]; candidates?: readonly string[] }[]; side: Colour; event: string }): string | undefined {
  const game = defaultGame<PgnNodeData>(() => new Map());
  game.headers = new Map([['Event', o.event], ['White', o.side === 'white' ? 'Repertoire' : '?'], ['Black', o.side === 'black' ? 'Repertoire' : '?'], ['Result', '*'], ['Orientation', o.side]]);
  const childOf = (at: Node<PgnNodeData>, san: string) => {
    let child = at.children.find((c) => c.data.san === san);
    if (!child) {
      child = new ChildNode<PgnNodeData>({ san });
      at.children.push(child);
    }
    return child;
  };
  for (const line of o.lines) {
    const pos = Chess.default();
    let at: Node<PgnNodeData> = game.moves;
    for (const san of line.moves) {
      const move = parseSan(pos, san);
      if (!move) return undefined;
      at = childOf(at, makeSan(pos, move));
      pos.play(move);
    }
    for (const san of line.candidates ?? []) {
      const move = parseSan(pos, san);
      if (!move) return undefined;
      childOf(at, makeSan(pos, move));
    }
  }
  return makePgn(game);
}

/* ------------------------------------------------------------------ the tool's record and log */

interface Scored {
  san: string;
  /** Centipawns for the side to move at the position. */
  score: number;
}
interface Seen {
  best: Scored;
  mine: Scored | null;
  rival: Scored | null;
  /** ChessDB's stored line from the position, in plies. */
  line: number;
}
/** One explored position in cdbexplore's `<name>.explore.json`. */
export interface Target {
  fen: string;
  /** "[0.52%] 1.Nc3 d5 2.d4": the tool's own form. */
  line: string;
  reason: string;
  reach?: number | null;
  before: Seen;
  after: Seen | null;
  stopped?: string;
  requests?: number;
  ms?: number;
  at: string;
}

export function parseRecord(text: string | undefined): Target[] {
  if (!text) return [];
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return [];
  }
  const targets = (raw as { targets?: Record<string, Target> } | null)?.targets;
  if (typeof targets !== 'object' || targets === null) return [];
  return Object.values(targets).filter((t) => t && typeof t.fen === 'string' && typeof t.line === 'string' && typeof t.at === 'string' && t.before?.best !== undefined);
}

export interface LogRead {
  /** Runs started (each asks ChessDB about every position first). */
  runs: number;
  /** The last run's survey: the positions it picked, and those of them explored in the last days. */
  survey?: { targets: number; ends: number; decisions: number; recent: number };
  /** Positions the last run finished after its survey. */
  finished: number;
  /** "Time is up with N positions left", of the last run. */
  timeUp?: number;
  /** The last run reached its end ("Done: …"), with its pace line. */
  done?: string;
  /** Requests ChessDB refused for its rate limit, over every run in the log. */
  refused: number;
}

/** cdbexplore's `<name>.explore.log`, read for where the exploration stands. */
export function parseLog(text: string | undefined): LogRead {
  const out: LogRead = { runs: 0, finished: 0, refused: 0 };
  for (const raw of (text ?? '').split('\n')) {
    const l = raw.replace(/^\d\d:\d\d:\d\d /, '');
    if (l.startsWith('cdbexplore: ')) {
      out.runs++;
      delete out.survey;
      delete out.timeUp;
      delete out.done;
      out.finished = 0;
      continue;
    }
    const s = /^Survey: (\d+) positions? to explore \((\d+) line ends?, (\d+) decisions?\)(?:, (\d+) of them explored recently)?/.exec(l);
    if (s) {
      out.survey = { targets: Number(s[1]), ends: Number(s[2]), decisions: Number(s[3]), recent: Number(s[4] ?? 0) };
      out.finished = 0;
    } else if (/^ {2}\S+ after \d+m\d\ds, \d+ requests/.test(l)) out.finished++;
    else if (/^Time is up with (\d+) positions? left/.test(l)) out.timeUp = Number(/(\d+)/.exec(l)![1]);
    else if (l.startsWith('Done: ')) out.done = l.slice(6).replace(/\.$/, '');
    else if (l.startsWith('ChessDB refused a request')) out.refused++;
  }
  return out;
}

/** What is left of the last survey: the positions it picked that are not explored yet. Undefined before any survey. */
export function leftOf(log: LogRead): number | undefined {
  if (!log.survey) return undefined;
  if (log.timeUp !== undefined) return log.timeUp;
  return Math.max(0, log.survey.targets - log.survey.recent - log.finished);
}

/** "[0.52%] 1.Nc3 d5 2.d4 Nf6" as the owner reads lines: "1. Nc3 d5 2. d4 Nf6". */
export const fullLine = (toolLine: string) => toolLine.replace(/^\[[\d.]+%\]\s*/, '').replace(/(\d+)\.(?=[^.\s])/g, '$1. ').replace(/(\d+)\.\.\.(?=\S)/g, '$1... ');

const whiteCp = (score: number, fen: string) => (fen.split(' ')[1] === 'b' ? -score : score);
const MATE_FROM = 10000;
export function pawnsText(cp: number): string {
  if (Math.abs(cp) >= MATE_FROM) return cp > 0 ? '+M' : '-M';
  return `${cp >= 0 ? '+' : ''}${(cp / 100).toFixed(2)}`;
}
const seenText = (s: Scored, fen: string) => `${s.san} ${pawnsText(whiteCp(s.score, fen))}`;

export const MOVED_CP = 30;

/** A position where exploring changed what ChessDB says: its best move, or its eval by 0.30 or more. */
export function changed(t: Target): boolean {
  if (!t.after) return false;
  return t.after.best.san !== t.before.best.san || Math.abs(t.after.best.score - t.before.best.score) >= MOVED_CP;
}

export interface Behind {
  /** The line to the position, in full. */
  line: string;
  ours: string;
  best: string;
  /** Centipawns from White's side. */
  oursCp: number;
  bestCp: number;
  /** How far ours is behind, in centipawns (for the side to move). */
  gap: number;
}

/**
 * Our moves that ChessDB now has 0.30 or more behind its best, over every position of the explored
 * PGN where we move: `answers` are ChessDB's, asked after the exploration. A position ChessDB has
 * no scored move for is skipped; `unknown` counts them.
 */
export function behindRows(pgn: Chapter, answers: (fen: string) => ChessdbAnswer | undefined): { rows: Behind[]; asked: number; unknown: number } {
  const start = startPosition(pgn);
  const side = sideOf(pgn);
  const rows: Behind[] = [];
  let asked = 0;
  let unknown = 0;
  if (!start) return { rows, asked, unknown };
  const seen = new Set<string>();
  const walk = (n: TreeNode, pos: Chess, path: string[]) => {
    if (pos.turn === side && n.children.length) {
      const fen = makeFen(pos.toSetup());
      if (!seen.has(fen)) {
        seen.add(fen);
        asked++;
        const moves = (answers(fen)?.moves ?? []).filter((m) => Number.isFinite(m.score));
        if (!moves.length) unknown++;
        else {
          const best = moves.reduce((a, b) => (b.score > a.score ? b : a));
          for (const c of n.children) {
            const move = parseSan(pos, c.san);
            const ours = move && moves.find((m) => m.san.replace(/[+#]/g, '') === makeSan(pos, move).replace(/[+#]/g, ''));
            if (!ours || best.score - ours.score < MOVED_CP) continue;
            rows.push({ line: lineText(start, path), ours: ours.san, best: best.san, oursCp: whiteCp(ours.score, fen), bestCp: whiteCp(best.score, fen), gap: best.score - ours.score });
          }
        }
      }
    }
    for (const c of n.children) {
      const move = parseSan(pos, c.san);
      if (!move) continue;
      const next = pos.clone();
      next.play(move);
      walk(c, next, [...path, c.san]);
    }
  };
  walk(pgn.root, start.clone(), []);
  return { rows: rows.sort((a, b) => b.gap - a.gap), asked, unknown };
}

/** The positions of an explored PGN where we move, for the sweep that asks ChessDB about each. */
export function ourPositions(pgn: Chapter): string[] {
  const out = new Set<string>();
  behindRows(pgn, (fen) => (out.add(fen), undefined));
  return [...out];
}

/** Where an exploration stands: `notes/<sid>/cdbexplore/<name>.json`, written with the report. */
export interface ExploreState {
  v: 1;
  name: string;
  /** What was explored: the chapter's id and the subtree's line ('' for the whole chapter), from the PGN's headers. */
  chapter?: string;
  line?: string;
  /** When the last position was explored (ISO); absent when none was. ChessDB answers cached before it are stale. */
  updated?: string;
  runs: number;
  /** Positions the last survey picked, explored in all, and left of the last survey. */
  targets: number;
  explored: number;
  left: number;
  /** A survey ran and nothing is left. */
  done: boolean;
  changed: number;
  behind: number;
  refused: number;
}

export function parseExploreState(text: string): ExploreState | undefined {
  try {
    const o = JSON.parse(text) as Partial<ExploreState> | null;
    if (!o || o.v !== 1 || typeof o.name !== 'string' || typeof o.left !== 'number' || typeof o.done !== 'boolean') return undefined;
    return o as ExploreState;
  } catch {
    return undefined;
  }
}

export interface ExploreReport {
  state: ExploreState;
  markdown: string;
}

/**
 * The report of one exploration, from the tool's record and log and the sweep of our moves:
 * positions explored and left; every position where ChessDB's best move changed or its eval moved
 * by 0.30 or more; every move of ours now 0.30 or more behind ChessDB's best. Every line in full
 * from move 1, scores from White's side in pawns.
 */
export function exploreReport(o: { name: string; what: string; chapter?: string; line?: string; record: readonly Target[]; log: LogRead; sweep?: { rows: readonly Behind[]; asked: number; unknown: number } }): ExploreReport {
  const { record, log } = o;
  const left = leftOf(log);
  const moved = record.filter(changed);
  const updated = record.map((t) => t.at).sort().at(-1);
  // Without the sweep, what the record itself shows: a decision explored whose move is behind.
  const fromRecord: Behind[] = record
    .filter((t) => t.after?.mine && t.after.best.score - t.after.mine.score >= MOVED_CP)
    .map((t) => ({ line: fullLine(t.line), ours: t.after!.mine!.san, best: t.after!.best.san, oursCp: whiteCp(t.after!.mine!.score, t.fen), bestCp: whiteCp(t.after!.best.score, t.fen), gap: t.after!.best.score - t.after!.mine!.score }));
  const behind = o.sweep ? o.sweep.rows : fromRecord;
  const state: ExploreState = {
    v: 1,
    name: o.name,
    ...(o.chapter !== undefined ? { chapter: o.chapter } : {}),
    ...(o.line !== undefined ? { line: o.line } : {}),
    ...(updated ? { updated } : {}),
    runs: log.runs,
    targets: log.survey?.targets ?? 0,
    explored: record.length,
    left: left ?? 0,
    done: left === 0,
    changed: moved.length,
    behind: behind.length,
    refused: log.refused,
  };
  const reach = (t: Target) => (typeof t.reach === 'number' ? `, reached ${(100 * t.reach).toFixed(2)}%` : '');
  const md: string[] = [
    `# cdbexplore: ${o.name}`,
    '',
    `${o.what} Written by \`audit.ts explore-report\` from the tool's own record and log (\`${o.name}.explore.json\`, \`${o.name}.explore.log\`); scores are ChessDB's, from White's side, in pawns; every line in full.`,
    '',
    `- **Stands:** ${log.survey === undefined ? 'no survey has run yet' : state.done ? 'finished: nothing is left to explore' : `not finished: ${state.left} position(s) left`}.`,
    `- Positions: the last survey picked ${state.targets}${log.survey ? ` (${log.survey.ends} line ends, ${log.survey.decisions} close decisions of ours)` : ''}; ${state.explored} explored in all; ${state.left} left.`,
    `- Runs: ${log.runs}${log.done ? `; the last one: ${log.done}` : ''}${log.refused ? `; ChessDB refused ${log.refused} request(s) for its rate limit` : ''}.`,
    `- Last position explored: ${updated ?? 'none'}. A ChessDB answer cached before that is stale; the audit's tools ask again.`,
    '',
    `## ChessDB's best move changed, or its eval moved by 0.30 or more (${moved.length})`,
    '',
    ...(moved.length ? moved.map((t) => `- ${fullLine(t.line) || '(the start)'} (${t.reason}${reach(t)}): best ${seenText(t.before.best, t.fen)} → ${seenText(t.after!.best, t.fen)}${t.before.mine && t.after!.mine ? `; ours ${seenText(t.before.mine, t.fen)} → ${seenText(t.after!.mine, t.fen)}` : ''}; stored line ${t.before.line} → ${t.after!.line} plies`) : ['None.']),
    '',
    `## Moves of ours 0.30 or more behind ChessDB's best (${behind.length})`,
    '',
    o.sweep
      ? `ChessDB asked afresh at the ${o.sweep.asked} position(s) of the explored file where we move${o.sweep.unknown ? ` (${o.sweep.unknown} it has no eval for)` : ''}. Treat each like a flag of \`audit.ts screen\`: a prompt for Practical, not a verdict.`
      : o.chapter === undefined
        ? 'One position explored on demand: its candidates are compared with `audit.ts chessdb --fresh`, not here.'
        : 'From the explored decisions only: ChessDB was not asked about the other positions (run explore-report without --no-sweep).',
    '',
    ...(behind.length ? behind.map((b) => `- ${b.line || '(the start)'}: ours ${b.ours} ${pawnsText(b.oursCp)}, ChessDB's best ${b.best} ${pawnsText(b.bestCp)} (${(b.gap / 100).toFixed(2)} behind)`) : ['None.']),
    '',
    `## Explored (${record.length})`,
    '',
    ...(record.length
      ? [...record].sort((a, b) => (b.reach ?? 0) - (a.reach ?? 0)).map((t) => `- ${fullLine(t.line) || '(the start)'} (${t.reason}${reach(t)}): ${t.after ? `best ${seenText(t.after.best, t.fen)}, stored line ${t.before.line} → ${t.after.line} plies` : 'ChessDB has no eval'}${t.stopped ? `; ${t.stopped}` : ''}`)
      : ['None yet.']),
    '',
  ];
  return { state, markdown: md.join('\n') };
}

/** The time before which a cached ChessDB answer is stale: the latest position explored, over every exploration of the study. */
export function chessdbFloor(states: readonly ExploreState[]): number | undefined {
  const times = states.map((s) => (s.updated ? Date.parse(s.updated) : NaN)).filter((t) => Number.isFinite(t));
  return times.length ? Math.max(...times) : undefined;
}

/**
 * What one exploration can have changed in ChessDB (§5.233): the positions it covers (at and under
 * its root, as `covers` tells by a position's key, its FEN's first four fields) up to the last
 * position it explored. An answer at such a position cached before that time is stale; any other
 * answer stands, whatever its age within ChessDB's own seven days.
 */
export interface ExploredArea {
  name: string;
  /** The last position explored (ms): answers cached before it, at a covered position, are stale. */
  updated: number;
  covers(fenKey: string): boolean;
}

/** Where an exploration's chapter was found: this study, or another study of the same data repo (named). */
export interface ExploredChapter {
  chapter: Chapter;
  /** The other study, "Name (id)"; absent: the study the command reads. */
  study?: string;
}

/** A position's key with every position one move past it (the candidates Practical and the depth rows ask about). */
function withMovesPast(positions: Iterable<Position>): Set<string> {
  const keys = new Set<string>();
  for (const p of positions) {
    keys.add(fenKey(makeFen(p.toSetup())));
    for (const [from, tos] of p.allDests()) {
      for (const to of tos) {
        const next = p.clone();
        next.play({ from, to, ...(p.board.get(from)?.role === 'pawn' && (to >> 3 === 7 || to >> 3 === 0) ? { promotion: 'queen' as const } : {}) });
        keys.add(fenKey(makeFen(next.toSetup())));
      }
    }
  }
  return keys;
}

/**
 * What each exploration can have changed (§5.233, §5.266): the positions at and under its root in its chapter as it
 * stands, and every position one move past one of them; for one explored on demand, the positions its record names
 * (`recordFens`) and one move past them. Since §5.266: an exploration that changed nothing (`changed: 0`: no best move
 * changed, no eval moved by 0.30 or more) makes nothing stale; one whose chapter is in another study of the same data
 * repo is read against that study's chapter (`find` looks in every study); only one whose chapter (or line) is nowhere
 * covers every position (the old rule), and its words say so.
 */
export function exploredAreasOf(states: readonly ExploreState[], find: (cid: string) => ExploredChapter | undefined, recordFens: (name: string) => readonly string[]): { areas: ExploredArea[]; words: string[] } {
  const words: string[] = [];
  const areas: ExploredArea[] = [];
  for (const st of states) {
    const updated = st.updated ? Date.parse(st.updated) : NaN;
    if (!Number.isFinite(updated)) continue;
    if (st.changed === 0) {
      words.push(`${st.name} (changed nothing in ChessDB: no answer stale)`);
      continue;
    }
    if (st.chapter === undefined) {
      const positions = recordFens(st.name).flatMap((f) => {
        const setup = parseFen(f);
        const pos = setup.isOk ? Chess.fromSetup(setup.value) : undefined;
        return pos?.isOk ? [pos.value] : [];
      });
      const keys = withMovesPast(positions);
      areas.push({ name: st.name, updated, covers: (k) => keys.has(k) });
      words.push(`${st.name} (on demand: ${positions.length} position(s))`);
      continue;
    }
    const found = find(st.chapter);
    const root = found && nodeAtSans(found.chapter, sansOf(st.line ?? ''));
    if (!found || !root) {
      areas.push({ name: st.name, updated, covers: () => true });
      words.push(found ? `${st.name} (its line is not in the chapter "${chapterName(found.chapter)}"${found.study ? ` of ${found.study}` : ''}: every position, the old rule)` : `${st.name} (its chapter ${st.chapter} is in no study of the data repo: every position, the old rule)`);
      continue;
    }
    const { chapter } = found;
    const under = [...visits(chapter)].filter((v) => root.path.every((san, i) => v.path[i] === san) && v.path.length > root.path.length);
    const keys = withMovesPast([root.pos, ...under.map((v) => v.before), ...under.map((v) => v.after)]);
    areas.push({ name: st.name, updated, covers: (k) => keys.has(k) });
    words.push(`${st.name} (${st.line ? st.line : `the chapter "${chapterName(chapter)}"`}${found.study ? ` of ${found.study}` : ''})`);
  }
  return { areas, words };
}

/** The position a ChessDB record of the cache folder is about: `<fen>`, `pv|<fen>`, `ask|<fen>` or `ask|<fen>|<uci>`. */
export const recordFen = (key: string): string => key.replace(/^(pv|ask)\|/, '').split('|')[0]!;

/**
 * The stale-record rule one line at a time (a cache file is read line by line, never as one string: cachefile.ts):
 * `keep(line)` is false for an exploration's covered position cached before its last explored position; `result()` says
 * how many each exploration dropped, the positions dropped (to count which of them are asked again) and how many stand.
 */
export function staleFilter(areas: readonly ExploredArea[]): { keep(line: string): boolean; result(): { dropped: { name: string; n: number }[]; fens: Set<string>; kept: number } } {
  const by = new Map<string, number>();
  const fens = new Set<string>();
  let kept = 0;
  return {
    keep: (line) => {
      if (!line) return false;
      let r: { k?: unknown; t?: unknown };
      try {
        r = JSON.parse(line) as { k?: unknown; t?: unknown };
      } catch {
        return false;
      }
      const t = r.t;
      if (typeof r.k === 'string' && typeof t === 'number') {
        const fen = recordFen(r.k);
        const area = areas.find((a) => t < a.updated && a.covers(fen));
        if (area) {
          by.set(area.name, (by.get(area.name) ?? 0) + 1);
          fens.add(fen);
          return false;
        }
      }
      kept++;
      return true;
    },
    result: () => ({ dropped: [...by].map(([name, n]) => ({ name, n })), fens, kept }),
  };
}

/** `staleFilter` over a text (the tests'): the records that stand, as text. */
export function staleRecords(text: string, areas: readonly ExploredArea[]): { text: string; dropped: { name: string; n: number }[]; fens: Set<string>; kept: number } {
  const f = staleFilter(areas);
  const lines = text.split('\n').filter((line) => f.keep(line));
  return { text: lines.length ? `${lines.join('\n')}\n` : '', ...f.result() };
}

/** A cache folder's ChessDB records with those older than `floor` taken out (every position: an exploration whose positions are not known). */
export function freshRecords(text: string, floor: number): { text: string; dropped: number } {
  let dropped = 0;
  const kept = text.split('\n').filter((line) => {
    if (!line) return false;
    try {
      const t = (JSON.parse(line) as { t?: unknown }).t;
      if (typeof t === 'number' && t < floor) {
        dropped++;
        return false;
      }
    } catch {
      return false;
    }
    return true;
  });
  return { text: kept.length ? `${kept.join('\n')}\n` : '', dropped };
}

/* ------------------------------------------------------------------ shallow evals */

/** rules.md's test: a stored line under this many plies is a shallow eval. */
export const SHALLOW_PLIES = 10;
/** … and so is one Stockfish disagrees with by this much (centipawns). */
export const DISAGREE_CP = 50;

export interface DepthRow {
  /** The move, or '' for the position itself (ChessDB's best there). */
  san: string;
  /** ChessDB's score from White's side, in centipawns; undefined when it has none. */
  cp?: number;
  /** The plies its score is backed up from: the stored line after the move, the move counted. */
  plies: number;
  /** Stockfish's score from White's side, when asked. */
  sfCp?: number;
  shallow: boolean;
  why: string[];
}

/** One row of the depth check: is ChessDB's score for this move deep enough to decide on? */
export function depthRow(san: string, cp: number | undefined, plies: number, sfCp?: number): DepthRow {
  const why: string[] = [];
  if (cp === undefined) why.push('ChessDB has no score for it');
  else if (plies < SHALLOW_PLIES) why.push(`its stored line is ${plies} plies, under ${SHALLOW_PLIES}`);
  if (cp !== undefined && sfCp !== undefined && Math.abs(cp - sfCp) >= DISAGREE_CP && Math.abs(cp) < MATE_FROM && Math.abs(sfCp) < MATE_FROM) why.push(`Stockfish disagrees by ${(Math.abs(cp - sfCp) / 100).toFixed(2)}`);
  return { san, ...(cp !== undefined ? { cp } : {}), plies, ...(sfCp !== undefined ? { sfCp } : {}), shallow: why.length > 0, why };
}

export const depthText = (r: DepthRow): string =>
  `${(r.san || '(best)').padEnd(8)} ChessDB ${r.cp === undefined ? '   ?  ' : pawnsText(r.cp).padStart(6)}, stored line ${String(r.plies).padStart(2)} plies${r.sfCp !== undefined ? `, Stockfish ${pawnsText(r.sfCp)}` : ''}${r.shallow ? `  SHALLOW: ${r.why.join('; ')}` : ''}`;

/* ------------------------------------------------------------------ the ledger's table */

/** An exploration asked for: written into audit.json when a session is started for it. */
export interface ExploreStart {
  name: string;
  chapter: string;
  /** The subtree's line; '' for the whole chapter. */
  line: string;
  started: string;
  /** The session that runs it. */
  session?: string;
}

export const EXPLORED_DAYS = 7;

export interface Exploration {
  name: string;
  chapter?: string;
  line?: string;
  start?: ExploreStart;
  state?: ExploreState;
}

/** Every exploration of a study: those asked for (audit.json) with what their sessions reported (the notes folder). */
export function explorations(starts: readonly ExploreStart[], states: readonly ExploreState[]): Exploration[] {
  const out = new Map<string, Exploration>();
  for (const s of starts) out.set(s.name, { name: s.name, chapter: s.chapter, line: s.line, start: s });
  for (const s of states) out.set(s.name, { ...(out.get(s.name) ?? { name: s.name }), ...(s.chapter !== undefined ? { chapter: s.chapter } : {}), ...(s.line !== undefined ? { line: s.line } : {}), state: s });
  return [...out.values()];
}

/** The latest exploration of a subtree, if one was started or reported in the last days. */
export function exploredLately(all: readonly Exploration[], chapter: string, line: string, now: number): Exploration | undefined {
  const when = (e: Exploration) => Math.max(e.start ? Date.parse(e.start.started) : 0, e.state?.updated ? Date.parse(e.state.updated) : 0);
  // An exploration of the line, or of a line above it (the whole chapter's among them), covers it (§5.242); the line's own
  // first, then the latest.
  const moves = (l: string) => l.trim().split(/\s+/).filter((x) => x && !/^\d+\.+$/.test(x)).map((x) => x.replace(/^\d+\.+/, ''));
  const mine = moves(line);
  const covers = (e: Exploration) => {
    const its = moves(e.line ?? '');
    return its.length <= mine.length && its.every((x, i) => x === mine[i]);
  };
  return all
    .filter((e) => e.chapter === chapter && covers(e) && now - when(e) < EXPLORED_DAYS * 24 * 3600 * 1000)
    .sort((a, b) => Number((b.line ?? '') === line) - Number((a.line ?? '') === line) || when(b) - when(a))[0];
}

export function explorationWords(e: Exploration): string {
  const s = e.state;
  if (!s) return `started ${e.start?.started.slice(0, 16).replace('T', ' ') ?? '?'} UTC, no report yet`;
  if (s.done) return `finished: ${s.explored} explored, 0 left`;
  return `not finished: ${s.explored} explored, ${s.left} left`;
}

export function exploredTable(all: readonly Exploration[], chapterNames: ReadonlyMap<string, string>): string {
  if (!all.length) return 'No exploration yet.';
  const cell = (s: string) => s.replace(/\|/g, '\\|');
  const what = (e: Exploration) => (e.line ? e.line : e.chapter ? `the chapter "${chapterNames.get(e.chapter) ?? e.chapter}"` : 'a position, on demand');
  const out = ['| Name | What | Started | Last position explored | Stands | ChessDB changed / ours behind | Report |', '|---|---|---|---|---|---|---|'];
  for (const e of [...all].sort((a, b) => (a.start?.started ?? a.state?.updated ?? '').localeCompare(b.start?.started ?? b.state?.updated ?? ''))) {
    out.push(`| ${e.name} | ${cell(what(e))} | ${e.start ? `${e.start.started.slice(0, 16).replace('T', ' ')}${e.start.session ? ` (${e.start.session})` : ''}` : 'by its own session'} | ${e.state?.updated?.slice(0, 16).replace('T', ' ') ?? 'none'} | ${explorationWords(e)} | ${e.state ? `${e.state.changed} / ${e.state.behind}` : ''} | ${e.state ? `\`cdbexplore/${e.name}.md\`` : ''} |`);
  }
  return out.join('\n');
}
