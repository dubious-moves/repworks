// A subtree's inventory (PLAN.md §5.219): every position below a line where the opponent is to
// move and the study drills a reply, with each reply's share of the games there, how often our
// games reach it (the product of the opponent's shares from the start, summed over every move
// order the study has to the position), what we play, and whether the line ends after our one
// move. Tags: C common (reached 1 in 2,000 games or more and 10% or more at its position), O the
// reply is in the owner's own file, S a single-move branch. Pure: the explorer's answers come in
// as a function, and a position it can't answer is listed, never counted as empty.
import { Chess } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { positionKeyOf, type PositionKey } from '../../src/core/chess/positionKey.ts';
import type { CompactExplorer } from '../../src/core/explorer/providers.ts';
import { fenKey } from '../../src/core/explorer/search.ts';
import type { Chapter } from '../../src/core/study/model.ts';
import type { Origin } from './commentlines.ts';
import { GUIDE_REACH, GUIDE_SHARE, lowestBar } from './difficulty.ts';
import { chapterName, isSingle, lineOf, nodeAtSans, sideOf, visits, type TreeNode } from './study.ts';

/** The games at a position by its FEN, or undefined when they are not known. */
export type Games = (fen: string) => CompactExplorer | undefined;

/**
 * Answers by position, whatever FEN names it: a FEN's move counters differ between two move
 * orders into one position (1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bb4 5. Bd3 Bxc3+ 6. bxc3 against
 * 2... e6 3. Bf4 Bb4 4. e3 Bxc3+ 5. bxc3 Nf6 6. Bd3), and an answer fetched by one order's FEN
 * was missing for the other's: a line's inventory listed its own position as unknown and asked
 * nothing (PLAN.md §5.236). Keyed by the FEN's first four fields, as the caches are.
 */
export class PositionMap<T> extends Map<string, T> {
  override get(fen: string): T | undefined {
    return super.get(fenKey(fen));
  }
  override has(fen: string): boolean {
    return super.has(fenKey(fen));
  }
  override set(fen: string, v: T): this {
    return super.set(fenKey(fen), v);
  }
  override delete(fen: string): boolean {
    return super.delete(fenKey(fen));
  }
}

export interface Reply {
  san: string;
  /** Its share of the games at the position, 0 to 1. */
  share: number;
  games: number;
  /** Reach by this move order alone, and over every order the study has. */
  reach: number;
  reachAll: number;
  /** What we play after it. */
  ours: string[];
  /** Our moves below it. */
  below: number;
  single: boolean;
  common: boolean;
  /** In one of the owner's own files. */
  owner: boolean;
  /** The first words of the comment on our move after it. */
  comment: string;
  /** Not in the chapter's moves: it stands only in a comment, as a clickable line (commentlines.ts). */
  inComment?: Origin;
}

export interface Row {
  chapter: string;
  path: string[];
  line: string;
  games: number;
  reach: number;
  reachAll: number;
  replies: Reply[];
  /** Replies played in 2% of the games or more that the study doesn't drill here; `elsewhere` when the position after them continues somewhere in the study. */
  uncovered: { san: string; share: number; games: number; elsewhere: boolean }[];
  /** A line's last move: our move with nothing after it (and no "transposes to" note). */
  end?: true;
  /** That last move is a comment line's, not the chapter's (PLAN.md §5.230). */
  commentEnd?: true;
}

export interface Inventory {
  rows: Row[];
  /**
   * The different positions after a drilled reply. The rows count by line, so a position reached
   * by two move orders inside the subtree is two replies there and one here.
   */
  distinct?: number;
  /** Positions the explorer's answer was missing for: the counts above them are not to be trusted. */
  unknown: string[];
  /**
   * Positions the local index has no games for because they lie past the plies it keeps of each
   * game (PLAN.md §5.236): a known limit, not a missing answer. Each with the most it can be reached
   * (`bound`, over every move order, an unknown share taken as all the games) and whether a decision
   * could hang on it (`hangs`). Absent: none, or an inventory made before 2026-11-30.
   */
  past?: PastPosition[];
  /** The subtree's first moves. */
  prefix?: string[];
  /** The line as it stood when the inventory was made (study.ts lineStamp, PLAN.md §5.239); absent in a file made before. */
  stamp?: string;
  /** The ways into the line as they stood (`reachStamp`, PLAN.md §5.243); absent in a file made before. */
  reachStamp?: string;
  /**
   * By line (PLAN.md §5.244): `lineStamp` of every line at and below the prefix, by study.ts `lineKey`, and `reachStamp` of
   * audit.json's subtrees at or below it, by their line: the judge cutting a whole chapter's inventory to one subtree reads
   * that subtree's own. Absent in a file made before.
   */
  lineStamps?: Record<string, string>;
  reachStamps?: Record<string, string>;
  /**
   * The replies that stand only in the comments of the subtree, as clickable lines, and the
   * subtree's line ends (commentlines.ts): counted as above, on the chapter with its comment lines
   * put in as moves. Its rows hold only those replies (`inComment`), and the line ends (`end`) with
   * what no line has. Absent: an inventory made before 2026-11-29, or without them.
   */
  comments?: { rows: Row[]; unknown: string[] };
  /** His alternatives ("[ALTERNATIVE]", PLAN.md §5.255) read as not drilled, each in full with its chapter; absent: none, or a file made before. */
  alternatives?: string[];
}

/** A position past the local index's plies (PLAN.md §5.236). */
export interface PastPosition {
  fen: string;
  /** Where the study has it first, in full from move 1, with the chapter's name. */
  line: string;
  /** Its ply as the FEN numbers it (the index's count). */
  ply: number;
  /** The most it can be reached: its reach over every move order with each unknown share taken as 1. */
  bound: number;
  /** A decision could hang on it: `bound` is at or above pastSafe(). */
  hangs: boolean;
}

/**
 * Under this reach a position past the index decides nothing (PLAN.md §5.236): the lowest bar any
 * reading drills at (`lowestBar`: the hard bar and the mid bar, both 1 in 5,000 since 2026-12-01,
 * §5.240). Strict since 2026-12-01 (§5.241): no unclear zone under a mid or hard bar (a quarter under it
 * from §5.236 to §5.241, 1 in 6,667).
 * A reply there can only be reached less than the position itself, so under this bound every reply
 * at it and below is judged by reach as a clickable line would be, whatever its share; the judge
 * reads an unknown reach so already. A function: the hard bar is a setting.
 */
export const pastSafe = (): number => lowestBar();

/** The rule, as the tools print it under the positions past the index. */
export const pastRule = (): string => `A known limit of the local index (it keeps each game's first plies only), not a missing answer: shares and reach at and below such a position are not known ("?"). The rule (PLAN.md §5.236, §5.241): a position that can be reached less than ${oneIn(pastSafe())} games at most (every unknown share taken as all the games) is under every bar (the lowest is ${oneIn(lowestBar())}; strict, §5.241), so the measure drills none of its replies (one drilled there stays, a session's call, unless audit.json's limits decide: PLAN.md §5.316); one reached more could carry a decision: HANGS ON IT, judged by hand (Lichess's explorer, --explorer lichess).`;

const isBelow = (path: readonly string[], prefix: readonly string[]) => prefix.every((s, i) => path[i] === s);
const parseFenPosition = (fen: string) => {
  const setup = parseFen(fen);
  if (setup.isErr) return undefined;
  const pos = Chess.fromSetup(setup.value);
  return pos.isErr ? undefined : pos.value;
};
const oursBelow = (n: TreeNode, ours: boolean): number => n.children.reduce((a, c) => a + (ours ? 1 : 0) + oursBelow(c, !ours), 0);
const gamesOfMove = (ex: CompactExplorer, san: string): number => {
  const m = ex.moves.find((x) => x.san === san);
  return m ? (m.white ?? 0) + (m.draws ?? 0) + (m.black ?? 0) : 0;
};

interface Edge {
  from: PositionKey;
  to: PositionKey;
  san: string;
  /** The opponent's move: it carries a share. Ours is always played. */
  theirs: boolean;
  /** The position it is played from, as a FEN (for the explorer). */
  fen: string;
}

/**
 * The study as positions joined by moves, whatever chapter and move order they are in: a line that
 * ends in a "transposes to" note reaches the position its note names, so what is reached that way
 * flows on through the place where the position continues.
 */
function graph(chapters: readonly Chapter[]): { into: Map<PositionKey, Edge[]>; roots: Set<PositionKey> } {
  const edges = new Map<string, Edge>();
  const roots = new Set<PositionKey>();
  for (const c of chapters) {
    for (const v of visits(c)) {
      if (v.path.length === 1) roots.add(positionKeyOf(v.before));
      const from = positionKeyOf(v.before);
      const id = `${from}|${v.node.san}`;
      if (!edges.has(id)) edges.set(id, { from, to: positionKeyOf(v.after), san: v.node.san, theirs: !v.ours, fen: makeFen(v.before.toSetup()) });
    }
  }
  const into = new Map<PositionKey, Edge[]>();
  for (const e of edges.values()) into.set(e.to, [...(into.get(e.to) ?? []), e]);
  return { into, roots };
}

/** The positions of the subtree where the opponent is to move and the study has a reply. */
function insideOf(chapter: Chapter, prefix: readonly string[]): Set<PositionKey> {
  const inside = new Set<PositionKey>();
  for (const v of visits(chapter)) if (!v.ours && isBelow(v.path.slice(0, -1), prefix)) inside.add(positionKeyOf(v.before));
  return inside;
}

/**
 * The positions whose games an inventory of `prefix` in `chapter` needs: the subtree's own (where
 * the opponent is to move), and every position with the opponent to move on any way into them, by
 * any chapter and move order. `ends`: the line ends that get a row (their own games, and the ways
 * into them).
 */
export function positionsNeeded(chapters: readonly Chapter[], chapter: Chapter, prefix: readonly string[], ends: readonly (readonly string[])[] = []): string[] {
  const at = nodeAtSans(chapter, prefix);
  if (!at) throw new Error(`no such line in ${chapterName(chapter)}: ${prefix.join(' ')}`);
  const { into } = graph(chapters);
  const fens = new Set<string>();
  // A line end has a row of its own, with its reach over every order: the ways into it are needed
  // as those into a position with a reply are (a line end that another move order reaches, as
  // 1. Nc3 d5 2. d4 Nf6 3. Bf4 c5 4. e3 cxd4 5. exd4 e6 6. Nb5 by 2... e6, was left "?").
  const endKeys: PositionKey[] = [];
  for (const end of ends) {
    const e = nodeAtSans(chapter, end);
    if (!e) continue;
    fens.add(makeFen(e.pos.toSetup()));
    endKeys.push(positionKeyOf(e.pos));
  }
  for (const v of visits(chapter)) if (!v.ours && isBelow(v.path.slice(0, -1), at.path)) fens.add(makeFen(v.before.toSetup()));
  const seen = new Set<PositionKey>();
  const back = (key: PositionKey) => {
    if (seen.has(key)) return;
    seen.add(key);
    for (const e of into.get(key) ?? []) {
      if (e.theirs) fens.add(e.fen);
      back(e.from);
    }
  };
  for (const key of insideOf(chapter, at.path)) back(key);
  for (const key of endKeys) back(key);
  return [...fens];
}

/**
 * A stamp of what the reach of a line's positions rests on (PLAN.md §5.243): every position with the opponent to move on any
 * way into the subtree, by any chapter and move order (the positions `positionsNeeded` lists). The line's own stamp
 * (study.ts lineStamp) covers its moves and comments; a move order into it added or cut elsewhere changes this one, and a
 * walk or inventory made before reads STALE in the judge. "<positions>:<hash>".
 */
export function reachStamp(chapters: readonly Chapter[], chapter: Chapter, prefix: readonly string[]): string {
  const keys = [...new Set(positionsNeeded(chapters, chapter, prefix).map(fenKey))].sort();
  let h = 0x811c9dc5;
  for (const ch of keys.join('\n')) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${keys.length}:${h.toString(16).padStart(8, '0')}`;
}

/**
 * The inventory of the subtree below `prefix` (SANs from the chapter's start). `ends`: line ends to
 * give a row each, with what is played there (`end`), whether the study has a reply there or not.
 */
export function inventory(chapters: readonly Chapter[], chapter: Chapter, prefix: readonly string[], games: Games, owner: readonly Chapter[] = [], ends: readonly (readonly string[])[] = []): Inventory {
  const at = nodeAtSans(chapter, prefix);
  if (!at) throw new Error(`no such line in ${chapterName(chapter)}: ${prefix.join(' ')}`);
  const unknown = new Set<string>();
  const shareAt = (fen: string, san: string): number => {
    const ex = games(fen);
    if (!ex) {
      unknown.add(fen);
      return Number.NaN;
    }
    return ex.total ? gamesOfMove(ex, san) / ex.total : 0;
  };

  // Reach over every move order: a position's reach is the sum over the moves into it.
  const { into, roots } = graph(chapters);
  const memo = new Map<PositionKey, number>();
  const walking = new Set<PositionKey>();
  const reachOf = (key: PositionKey): number => {
    const known = memo.get(key);
    if (known !== undefined) return known;
    if (walking.has(key)) return 0;
    walking.add(key);
    let r = roots.has(key) ? 1 : 0;
    for (const e of into.get(key) ?? []) r += reachOf(e.from) * (e.theirs ? shareAt(e.fen, e.san) : 1);
    walking.delete(key);
    memo.set(key, r);
    return r;
  };

  const continued = new Set<PositionKey>();
  for (const c of chapters) for (const v of visits(c)) if (v.node.children.length) continued.add(positionKeyOf(v.after));
  const ownerPaths = new Set<string>();
  for (const o of owner) for (const v of visits(o)) ownerPaths.add(v.path.join(' '));

  const rows: Row[] = [];
  const seen = new Set<string>();
  const endKeys = new Set(ends.map((e) => e.join(' ')));
  const sideOfChapter = sideOf(chapter);
  const afterReplies = new Set<PositionKey>();
  // Reach by this line's own order: the product of the opponent's shares along it.
  const along: number[] = [1];
  for (const v of visits(chapter)) {
    const depth = v.path.length - 1;
    const onWay = isBelow(v.path, at.path.slice(0, v.path.length)) || isBelow(v.path, at.path);
    if (!onWay) continue;
    const fen = makeFen(v.before.toSetup());
    along[depth + 1] = (along[depth] ?? Number.NaN) * (v.ours ? 1 : shareAt(fen, v.node.san));
    if (v.ours || !isBelow(v.path.slice(0, -1), at.path)) continue;
    const here = v.path.slice(0, -1);
    const id = here.join(' ');
    if (seen.has(id)) continue;
    seen.add(id);
    const ex = games(fen);
    if (!ex) unknown.add(fen);
    const reach = along[depth] ?? Number.NaN;
    const all = reachOf(positionKeyOf(v.before));
    const replies: Reply[] = v.parent.children.map((child) => {
      const played = parseSan(v.before, child.san);
      if (played) {
        const after = v.before.clone();
        after.play(played);
        afterReplies.add(positionKeyOf(after));
      }
      const share = ex ? (ex.total ? gamesOfMove(ex, child.san) / ex.total : 0) : Number.NaN;
      const single = isSingle(child);
      return {
        san: child.san,
        share,
        games: ex ? gamesOfMove(ex, child.san) : 0,
        reach: reach * share,
        reachAll: all * share,
        ours: child.children.map((c) => c.san),
        below: oursBelow(child, true),
        single,
        common: all * share >= GUIDE_REACH && share >= GUIDE_SHARE,
        owner: ownerPaths.has([...here, child.san].join(' ')),
        comment: (child.children[0]?.comments ?? []).join(' ').replace(/\s+/g, ' ').slice(0, 60),
      };
    });
    const uncovered = (ex?.moves ?? [])
      .filter((m) => !replies.some((r) => r.san === m.san))
      .map((m) => {
        const n = gamesOfMove(ex!, m.san);
        const after = v.before.clone();
        const move = parseSan(after, m.san);
        if (move) after.play(move);
        return { san: m.san, share: ex!.total ? n / ex!.total : 0, games: n, elsewhere: move !== undefined && continued.has(positionKeyOf(after)) };
      })
      .filter((m) => m.share >= 0.02);
    rows.push({ chapter: chapterName(chapter), path: here, line: lineOf(chapter, here), games: ex?.total ?? 0, reach, reachAll: all, replies, uncovered, ...(endKeys.has(id) ? { end: true as const } : {}) });
  }
  // The line ends with no reply in the study: what is played there, and nothing drilled.
  for (const end of ends) {
    const id = end.join(' ');
    if (seen.has(id) || !isBelow(end, at.path)) continue;
    seen.add(id);
    const e = nodeAtSans(chapter, end);
    if (!e) continue;
    const fen = makeFen(e.pos.toSetup());
    const ex = games(fen);
    if (!ex) unknown.add(fen);
    // Reach along the line's own order: the opponent's shares from the start.
    const start = nodeAtSans(chapter, [])!.pos;
    let reach = 1;
    for (const san of end) {
      const move = parseSan(start, san)!;
      if (start.turn !== sideOfChapter) reach *= shareAt(makeFen(start.toSetup()), san);
      start.play(move);
    }
    const uncovered = (ex?.moves ?? [])
      .map((m) => {
        const n = gamesOfMove(ex!, m.san);
        const after = e.pos.clone();
        const move = parseSan(after, m.san);
        if (move) after.play(move);
        return { san: m.san, share: ex!.total ? n / ex!.total : 0, games: n, elsewhere: move !== undefined && continued.has(positionKeyOf(after)) };
      })
      .filter((m) => m.share >= 0.02);
    rows.push({ chapter: chapterName(chapter), path: e.path, line: lineOf(chapter, e.path), games: ex?.total ?? 0, reach, reachAll: reachOf(positionKeyOf(e.pos)), replies: [], uncovered, end: true });
  }
  return { rows, distinct: afterReplies.size, unknown: [...unknown], prefix: at.path };
}

/**
 * The reach of the position after `path` of `chapter` over every move order the study `chapters`
 * has, and the order of `path` itself, whatever else stands in `chapter` (PLAN.md §5.239). For a
 * reply in a comment, `chapter` is the chapter with its comment lines put in and `chapters` the study
 * without them: its reach is then what it will be once drilled along its own line. Counted over every
 * comment line of the subtree, as the comments' inventory was until 2026-12-01, a reply read 1 in
 * 1,948 in a comment and 1 in 3,495 once drilled (6... O-O after 1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3
 * Bb4 5. Bd3 Nc6 6. Nf3), and the judge's verdict flipped between two rounds. NaN when a share on the
 * way is not known.
 */
export function reachVia(chapters: readonly Chapter[], games: Games): (chapter: Chapter, path: readonly string[]) => number {
  const { into, roots } = graph(chapters);
  const side = new Map<string, 'white' | 'black'>();
  const shareOf = (fen: string, san: string): number => {
    const ex = games(fen);
    return ex ? (ex.total ? gamesOfMove(ex, san) / ex.total : 0) : Number.NaN;
  };
  return (chapter, path) => {
    const start = nodeAtSans(chapter, [])?.pos;
    if (!start) return Number.NaN;
    const ours = side.get(chapter.id) ?? sideOf(chapter);
    side.set(chapter.id, ours);
    // The path's own edges laid over the study's.
    const extra = new Map<PositionKey, Edge[]>();
    const begin = positionKeyOf(start);
    const pos = start.clone();
    for (const san of path) {
      const move = parseSan(pos, san);
      if (!move) return Number.NaN;
      const from = positionKeyOf(pos);
      const fen = makeFen(pos.toSetup());
      const theirs = pos.turn !== ours;
      pos.play(move);
      const to = positionKeyOf(pos);
      if (!(into.get(to) ?? []).some((e) => e.from === from && e.san === san)) extra.set(to, [...(extra.get(to) ?? []), { from, to, san, theirs, fen }]);
    }
    const memo = new Map<PositionKey, number>();
    const walking = new Set<PositionKey>();
    const of = (key: PositionKey): number => {
      const known = memo.get(key);
      if (known !== undefined) return known;
      if (walking.has(key)) return 0;
      walking.add(key);
      let r = roots.has(key) || key === begin ? 1 : 0;
      for (const e of [...(into.get(key) ?? []), ...(extra.get(key) ?? [])]) r += of(e.from) * (e.theirs ? shareOf(e.fen, e.san) : 1);
      walking.delete(key);
      memo.set(key, r);
      return r;
    };
    return of(positionKeyOf(pos));
  };
}

/**
 * The most each position can be reached, over every move order the study has: the inventory's reach
 * with every unknown share taken as 1 (the games all going that way). A bound, never a count.
 */
export function reachBound(chapters: readonly Chapter[], games: Games): (key: PositionKey) => number {
  const { into, roots } = graph(chapters);
  const memo = new Map<PositionKey, number>();
  const walking = new Set<PositionKey>();
  const share = (fen: string, san: string) => {
    const ex = games(fen);
    return ex ? (ex.total ? gamesOfMove(ex, san) / ex.total : 0) : 1;
  };
  const of = (key: PositionKey): number => {
    const known = memo.get(key);
    if (known !== undefined) return known;
    if (walking.has(key)) return 0;
    walking.add(key);
    let r = roots.has(key) ? 1 : 0;
    for (const e of into.get(key) ?? []) r += of(e.from) * (e.theirs ? share(e.fen, e.san) : 1);
    walking.delete(key);
    memo.set(key, Math.min(1, r));
    return memo.get(key)!;
  };
  return of;
}

/**
 * The unknown positions split (PLAN.md §5.236): those past the local index's plies (`isPast`), each
 * with where the study has it, its ply and its bound, and the rest, still missing answers.
 */
export function splitPast(chapters: readonly Chapter[], unknown: readonly string[], isPast: (fen: string) => boolean, games: Games): { unknown: string[]; past: PastPosition[] } {
  const rest: string[] = [];
  const past: PastPosition[] = [];
  const seen = new Set<string>();
  const bound = reachBound(chapters, games);
  const where = new Map<PositionKey, string>();
  for (const c of chapters) for (const v of visits(c)) if (!where.has(positionKeyOf(v.before))) where.set(positionKeyOf(v.before), `${lineOf(c, v.path.slice(0, -1)) || '(the start)'} (${chapterName(c)})`);
  for (const fen of unknown) {
    const k = fenKey(fen);
    if (seen.has(k)) continue;
    seen.add(k);
    if (!isPast(fen)) {
      rest.push(fen);
      continue;
    }
    const setup = parseFenPosition(fen);
    const key = setup ? positionKeyOf(setup) : undefined;
    const b = key ? bound(key) : Number.NaN;
    const parts = fen.trim().split(/\s+/);
    const ply = (Math.max(1, Number(parts[5] ?? 1)) - 1) * 2 + (parts[1] === 'b' ? 1 : 0);
    past.push({ fen, line: (key && where.get(key)) ?? fen, ply, bound: b, hangs: !(b < pastSafe()) });
  }
  return { unknown: rest, past };
}

/** The positions past the index as the tools print them: a line each, the rule once. */
export function pastText(past: readonly PastPosition[], what = 'position(s)'): string {
  if (!past.length) return '';
  const hang = past.filter((p) => p.hangs).length;
  return [
    `PAST THE INDEX: ${past.length} ${what} at ply ${Math.min(...past.map((p) => p.ply))} or deeper${hang ? `; ${hang} reached enough that A DECISION HANGS ON IT` : '; no decision hangs on them'}. ${pastRule()}`,
    ...past.map((p) => `   ${p.hangs ? 'HANGS ON IT ' : ''}${p.line} | ply ${p.ply} | reached at most ${oneIn(p.bound)}`),
  ].join('\n');
}

/** "1 in 2,113", "-" for every game, "0" for none, "?" when it is not known. */
export function oneIn(x: number): string {
  if (Number.isNaN(x)) return '?';
  return x >= 1 ? '-' : x > 0 ? `1 in ${Math.round(1 / x).toLocaleString('en')}` : '0';
}

/** The inventory as a table: a block a position, a row a reply. */
export function inventoryText(inv: Inventory, exceptions: readonly string[] = []): string {
  const out: string[] = [];
  let replies = 0;
  let single = 0;
  const excepted = new Set(exceptions.map((e) => e.replace(/\s+/g, ' ').trim()));
  for (const r of inv.rows) {
    out.push('', `${r.line} | ${r.games.toLocaleString('en')} games | ${oneIn(r.reach)}${r.reachAll > r.reach * 1.05 ? ` (all orders ${oneIn(r.reachAll)})` : ''}`);
    for (const x of r.replies) {
      replies++;
      if (x.single) single++;
      const tags = `${x.common ? 'C' : ' '}${x.owner ? 'O' : ' '}${x.single ? 'S' : ' '}`;
      const share = Number.isNaN(x.share) ? '  ?' : (100 * x.share).toFixed(0).padStart(3);
      out.push(`   ${tags} ${x.san.padEnd(7)} ${share}% ${x.games.toLocaleString('en').padStart(9)}g ${oneIn(x.reachAll).padStart(14)}  -> ${x.ours.length ? `${x.ours.join('/').padEnd(7)} ${x.single ? 'single' : `${x.below} below`}` : 'a note: the line ends here'}`);
    }
    const open = r.uncovered.filter((m) => !m.elsewhere);
    if (open.length) out.push(`   not drilled: ${open.map((m) => `${m.san} ${(100 * m.share).toFixed(0)}% ${m.games}g${excepted.has(`${r.line} ${m.san}`) ? ' (the owner’s exception)' : ''}`).join(', ')}`);
  }
  // Counted by line, as the ledger counts: a position that two move orders of the subtree reach is there twice.
  const twice = inv.distinct === undefined ? 0 : replies - inv.distinct;
  out.push('', `positions ${inv.rows.length}, replies ${replies}, single-move ${single} (by line${twice > 0 ? `: ${twice} of the replies lead to a position another line of the subtree also reaches, so ${inv.distinct} different positions after a reply` : ''})`);
  if (inv.unknown.length) out.push(`NOT COMPLETE: the explorer's answer is missing for ${inv.unknown.length} position(s); shares and reach above them are not known. Run without --offline (LICHESS_TOKEN) to fetch them.`);
  if (inv.past?.length) out.push(pastText(inv.past));
  if (inv.comments) out.push('', commentsText(inv.comments));
  return out.join('\n').replace(/^\n/, '');
}

/** The inventory's replies in comments and its line ends (`Inventory.comments`) as a table, after the drilled ones. */
export function commentsText(c: NonNullable<Inventory['comments']>): string {
  const out = ["== in comments (the replies that stand only as clickable lines) and at the line ends (what is played after our last move)"];
  let replies = 0;
  let ends = 0;
  let open = 0;
  for (const r of c.rows) {
    const wide = r.end ? r.uncovered.filter((m) => !m.elsewhere && m.share >= GUIDE_SHARE) : [];
    if (r.end) ends++;
    if (!r.replies.length && !wide.length) continue;
    out.push('', `${r.line}${r.commentEnd ? " (a comment line's end)" : r.end ? ' (a line end)' : ''} | ${r.games.toLocaleString('en')} games | ${oneIn(r.reachAll)}`);
    for (const x of r.replies) {
      replies++;
      const share = Number.isNaN(x.share) ? '  ?' : (100 * x.share).toFixed(0).padStart(3);
      out.push(`   ${x.common ? 'C' : ' '}  ${x.san.padEnd(7)} ${share}% ${x.games.toLocaleString('en').padStart(9)}g ${oneIn(x.reachAll).padStart(14)}  in a comment on ${x.inComment?.line ?? '?'}`);
    }
    if (wide.length) {
      open++;
      out.push(`   in no line: ${wide.map((m) => `${m.san} ${(100 * m.share).toFixed(0)}% ${m.games}g`).join(', ')}`);
    }
  }
  const commentEnds = c.rows.filter((r) => r.commentEnd).length;
  out.push('', `in comments: ${replies} replies; line ends ${ends - commentEnds}${commentEnds ? ` and comment lines' ends ${commentEnds}` : ''}, ${open} position(s) with a reply of 10% or more that no line has (audit.ts judge judges them all)`);
  if (c.unknown.length) out.push(`NOT COMPLETE: the explorer's answer is missing for ${c.unknown.length} position(s) of the comments and line ends. Run without --offline (LICHESS_TOKEN) to fetch them.`);
  return out.join('\n');
}

/**
 * A wider inventory (a whole chapter's, or a line's above this one) cut to the subtree below
 * `prefix` (PLAN.md §5.236): its rows and its comments' rows at and below the line, reach and all as
 * they were counted (over every move order the study has, so another order into the line counts as
 * in the narrow one). Undefined when the inventory is not of the line or one above it. The unknown
 * and past positions are kept whole: which rows they touch is not recorded, and an inventory that
 * says less than it knows is never the safer error.
 */
export function narrowInventory(inv: Inventory, prefix: readonly string[]): Inventory | undefined {
  const from = inv.prefix ?? [];
  if (from.length > prefix.length || !isBelow(prefix, from)) return undefined;
  if (from.length === prefix.length) return inv;
  const keep = (r: Row) => isBelow(r.path, prefix) && r.path.length >= prefix.length;
  // The different positions after a reply are not recorded by row: the wider count is left out, not passed off as the line's.
  const { distinct: _wider, ...rest } = inv;
  return {
    ...rest,
    rows: inv.rows.filter(keep),
    prefix: [...prefix],
    ...(inv.comments ? { comments: { ...inv.comments, rows: inv.comments.rows.filter(keep) } } : {}),
  };
}
