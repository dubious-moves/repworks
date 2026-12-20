// A study's chapters walked for the repertoire audit (PLAN.md §5.219), and the checks every batch
// must pass before it is pushed. Pure: chapters in, findings out. "Ours" is the side the chapter is
// drilled from (its Orientation header), "theirs" the opponent's.
import type { Position } from 'chessops/chess';
import { makeSan, parseSan } from 'chessops/san';
import { positionKeyOf, type PositionKey } from '../../src/core/chess/positionKey.ts';
import type { ImportNote } from '../../src/core/pgn/parse.ts';
import { chapterRef, chapterRefs, playedLines } from '../../src/core/repertoire/lines.ts';
import { header, type Chapter, type MoveNode, type RootNode } from '../../src/core/study/model.ts';
import { lineText } from '../../src/core/study/search.ts';
import { startPosition } from '../../src/core/study/tree.ts';

export type Colour = 'white' | 'black';
export type TreeNode = RootNode | MoveNode;

export const chapterName = (c: Chapter): string => header(c, 'ChapterName') ?? c.id;
/** The side a chapter is drilled from. */
export const sideOf = (c: Chapter): Colour => (header(c, 'Orientation') === 'black' ? 'black' : 'white');

/** SAN moves from text with or without move numbers: "1. Nc3 d5 2. d4", "1.Nc3 d5 2.d4", "Nc3 d5 d4". */
export function sansOf(text: string): string[] {
  return text
    .replace(/\d+\.(\.\.)?/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/[!?]+$/, ''))
    .filter(Boolean);
}

/** A chapter by its id, or its name (any case). */
export function findChapter(chapters: readonly Chapter[], wanted: string): Chapter | undefined {
  const fold = (t: string) => t.trim().toLowerCase();
  return chapters.find((c) => c.id === wanted) ?? chapters.find((c) => fold(chapterName(c)) === fold(wanted));
}

export interface Visit {
  chapter: Chapter;
  node: MoveNode;
  parent: TreeNode;
  /** The moves from the chapter's start, the node's own last. */
  path: string[];
  before: Position;
  after: Position;
  /** Whether the node's move is ours. */
  ours: boolean;
}

/** Every move of a chapter, parents before children, in the tree's order. */
export function* visits(chapter: Chapter): Generator<Visit> {
  const start = startPosition(chapter);
  if (!start) return;
  const side = sideOf(chapter);
  function* walk(parent: TreeNode, pos: Position, path: string[]): Generator<Visit> {
    for (const node of parent.children) {
      const move = parseSan(pos, node.san);
      if (!move) continue;
      const after = pos.clone();
      after.play(move);
      const here = [...path, node.san];
      yield { chapter, node, parent, path: here, before: pos, after, ours: pos.turn === side };
      yield* walk(node, after, here);
    }
  }
  yield* walk(chapter.root, start, []);
}

/** A path of a chapter as text from its first move: "1. Nc3 d5 2. d4". */
export function lineOf(chapter: Chapter, path: readonly string[]): string {
  const start = startPosition(chapter);
  return start ? lineText(start, path) : path.join(' ');
}

/** The node at a path given as SANs (as written or canonical), and the positions around it. */
export function nodeAtSans(chapter: Chapter, sans: readonly string[]): { node: TreeNode; path: string[]; pos: Position } | undefined {
  const pos = startPosition(chapter);
  if (!pos) return undefined;
  let node: TreeNode = chapter.root;
  const path: string[] = [];
  for (const san of sans) {
    const move = parseSan(pos, san);
    if (!move) return undefined;
    const want = makeSan(pos, move);
    const next: MoveNode | undefined = node.children.find((c) => {
      const m = parseSan(pos, c.san);
      return m !== undefined && makeSan(pos, m) === want;
    });
    if (!next) return undefined;
    pos.play(move);
    path.push(next.san);
    node = next;
  }
  return { node, path, pos };
}

export const isTransposeNote = (text: string) => /transpos/i.test(text);

const NOTE_MOVE = String.raw`(?:\d+\.(?:\.\.)?\s*)?(?:O-O-O|O-O|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?)[+#]?[!?]*`;
const NOTE_HEAD = new RegExp(String.raw`transposes to\s+${NOTE_MOVE}(?:\s+${NOTE_MOVE})*`);

/**
 * Where a "transposes to" note stands in a comment: "transposes to" with its moves and the chapter reference after them, if
 * any. A comment op `append` writes a note after his text in one comment (the batch h2-swap-2026-12-19), so a rewrite or a
 * drop touches this part only. The whole comment where no moves follow "transposes to" (prose, read as a note as before).
 */
export function noteSpan(text: string): { from: number; to: number } {
  const m = NOTE_HEAD.exec(text);
  if (!m) return { from: 0, to: text.length };
  let to = m.index + m[0].length;
  const ref = chapterRefs(text).find((r) => r.from >= to && /^\s*$/.test(text.slice(to, r.from)));
  if (ref) to = ref.to;
  return { from: m.index, to };
}

/** A comment with its note's part put in place of `now` (or taken out, `now` empty: undefined when nothing else is left). */
export function withNote(text: string, now: string): string | undefined {
  const { from, to } = noteSpan(text);
  const out = `${text.slice(0, from).replace(/\s+$/, '')}${now ? `${from ? ' ' : ''}${now}` : ''}${text.slice(to)}`.trim();
  return out || undefined;
}

/**
 * A single-move branch (rules.md section 3, PLAN.md §5.228): the opponent's move with one move of
 * ours after it and nothing drilled after that. A line that ends in a "transposes to" note goes on
 * elsewhere and is none.
 */
export const isSingle = (reply: TreeNode): boolean => reply.children.length === 1 && reply.children[0]!.children.length === 0 && !reply.children[0]!.comments.some(isTransposeNote);
const count = (n: TreeNode): number => n.children.reduce((s, c) => s + 1 + count(c), 0);
const flat = (s: string) => s.replace(/\s+/g, ' ').trim();

/* ------------------------------------------------------------------ the checks */

export interface TwoMoves {
  /** Positions where it is our move and the study plays one. */
  positions: number;
  /** Those met with more than one move, anywhere in the study: each with a line that reaches it. */
  two: { line: string; chapter: string; moves: string[] }[];
}

/** One position, one move of ours: over every chapter, whatever the move order. */
export function twoMoves(chapters: readonly Chapter[]): TwoMoves {
  const seen = new Map<PositionKey, { line: string; chapter: string; moves: Set<string> }>();
  for (const chapter of chapters) {
    for (const v of visits(chapter)) {
      if (!v.ours) continue;
      const key = positionKeyOf(v.before);
      const at = seen.get(key) ?? { line: lineOf(chapter, v.path.slice(0, -1)), chapter: chapterName(chapter), moves: new Set<string>() };
      at.moves.add(v.node.san);
      seen.set(key, at);
    }
  }
  const two = [...seen.values()].filter((s) => s.moves.size > 1).map((s) => ({ line: s.line, chapter: s.chapter, moves: [...s.moves] }));
  return { positions: seen.size, two };
}

export interface ClickableLines {
  comments: number;
  lines: number;
  full: number;
  partial: number;
  dead: number;
  /** The lines that don't play in full: the commented move's line, the line as written, how far it played. */
  bad: { chapter: string; line: string; text: string; played: number; of: number }[];
  /** Groups in parentheses that are no line at all (prose, or a line the reader can't start), "(chapter …)" apart. */
  prose: { chapter: string; line: string; text: string }[];
}

/** Every clickable line of every comment, played as the app plays it. */
export function clickableLines(chapters: readonly Chapter[]): ClickableLines {
  const out: ClickableLines = { comments: 0, lines: 0, full: 0, partial: 0, dead: 0, bad: [], prose: [] };
  for (const chapter of chapters) {
    for (const v of visits(chapter)) {
      for (const text of v.node.comments) {
        out.comments++;
        const played = playedLines(text, v.after, v.before);
        const spans: [number, number][] = [];
        for (const p of played) {
          out.lines++;
          spans.push([p.line.from, p.line.to]);
          const of = p.line.moves.length;
          const got = p.ucis.length;
          if (got === of) out.full++;
          else {
            if (got > 0) out.partial++;
            else out.dead++;
            out.bad.push({ chapter: chapterName(chapter), line: lineOf(chapter, v.path), text: text.slice(p.line.from, p.line.to), played: got, of });
          }
        }
        // A group that is neither a line nor inside one: prose in parentheses, which the rules keep out.
        // A chapter reference, and whatever it holds, is a name (§5.263).
        for (const r of chapterRefs(text)) spans.push([r.from, r.to]);
        for (const m of text.matchAll(/\(([^()]*)\)/g)) {
          const from = m.index;
          if (spans.some(([a, b]) => from >= a && from < b)) continue;
          out.prose.push({ chapter: chapterName(chapter), line: lineOf(chapter, v.path), text: m[0] });
        }
      }
    }
  }
  return out;
}

/** Lines that end on the opponent's move with no "transposes" note: a drilled line ends on ours. */
export function theirLeaves(chapters: readonly Chapter[]): { chapter: string; line: string }[] {
  const out: { chapter: string; line: string }[] = [];
  for (const chapter of chapters) {
    for (const v of visits(chapter)) {
      if (v.ours || v.node.children.length) continue;
      if (!v.node.comments.some(isTransposeNote)) out.push({ chapter: chapterName(chapter), line: lineOf(chapter, v.path) });
    }
  }
  return out;
}

export interface OwnerCheck {
  moves: number;
  missingMoves: string[];
  comments: number;
  missingComments: { line: string; text: string }[];
}

/**
 * Every move and comment of the owner's own file still in the chapter. A move under a missing
 * move is missing too; a comment counts as there when its text (spaces apart) is inside one of
 * the move's comments, so text added after his doesn't hide it.
 */
export function ownerCheck(owner: Chapter, now: Chapter): OwnerCheck {
  const out: OwnerCheck = { moves: 0, missingMoves: [], comments: 0, missingComments: [] };
  const walk = (a: TreeNode, b: TreeNode | undefined, path: string[]) => {
    for (const c of a.children) {
      out.moves++;
      const here = [...path, c.san];
      const m = b?.children.find((y) => y.san === c.san);
      if (!m) {
        out.missingMoves.push(lineOf(owner, here));
        walk(c, undefined, here);
        continue;
      }
      for (const text of c.comments) {
        out.comments++;
        if (!m.comments.some((u) => flat(u).includes(flat(text)))) out.missingComments.push({ line: lineOf(owner, here), text: flat(text) });
      }
      walk(c, m, here);
    }
  };
  walk(owner.root, now.root, []);
  return out;
}

export interface NoteFinding {
  chapter: string;
  line: string;
  was: string;
  /** What the note should say; undefined when the position continues nowhere. */
  now?: string;
  /**
   * The note names a line of its own study that is no longer there, and its position goes on only in another repertoire
   * study of the side (`now` leads there). Never fine as it stands (the batch h2-sidelines-2026-12-18): `apply` refuses a
   * cut that makes one, as it refuses a note into nowhere.
   */
  away?: true;
}

interface Continuation {
  chapter: Chapter;
  index: number;
  path: string[];
  size: number;
}

/** Where each position continues: every node with moves below it, by the position it reaches. */
function continuations(chapters: readonly Chapter[]): Map<PositionKey, Continuation[]> {
  const out = new Map<PositionKey, Continuation[]>();
  chapters.forEach((chapter, index) => {
    for (const v of visits(chapter)) {
      if (!v.node.children.length) continue;
      const key = positionKeyOf(v.after);
      out.set(key, [...(out.get(key) ?? []), { chapter, index, path: v.path, size: count(v.node) }]);
    }
  });
  return out;
}

/**
 * The line ends of ours with no note (our move last, nothing below it), by the position they reach: where a note leads when
 * the study continues its position nowhere (the batch oo-replies-2026-12-17: 6. O-O-O Nc6 7. g4 meets 6. g4 Nc6 7. O-O-O,
 * a line end of the study, and its note was read as leading nowhere). Places with moves below them come first (`transposeNotes`).
 */
function lineEnds(chapters: readonly Chapter[]): Map<PositionKey, Continuation[]> {
  const out = new Map<PositionKey, Continuation[]>();
  chapters.forEach((chapter, index) => {
    for (const v of visits(chapter)) {
      if (v.node.children.length || !v.ours || v.node.comments.some(isTransposeNote)) continue;
      const key = positionKeyOf(v.after);
      out.set(key, [...(out.get(key) ?? []), { chapter, index, path: v.path, size: 0 }]);
    }
  });
  return out;
}

/** How a note's home is chosen (`transposeNotes`): which places are paused, and which chapters' notes are read. */
export interface NoteHomes {
  /** Whether every line of the chapter through `path` is paused (the progress log's line marks, as the app reads them). */
  paused?: (chapter: Chapter, path: readonly string[]) => boolean;
  /** Only these chapters' notes are read (and fixed); every chapter is still a place a note may lead to. */
  only?: ReadonlySet<string>;
  /**
   * Positions a system is about to be grown from (`grow`'s root, the batches polish-bb4 and polish-c5 of 2026-12-20): with
   * the cut made they go on nowhere yet, and a note into one keeps leading there, to what is grown. Left as it stands.
   */
  open?: ReadonlySet<PositionKey>;
}

/**
 * Where a note in `from` leads, of the places its position continues: one whose lines are not all
 * paused (the trial study, 2026-12-16: H1, paused whole, was taken over H2 for H2's own notes), then
 * the note's own chapter (in `apply`, the chapter being applied to), then the most moves below it,
 * then the earliest chapter, then the shortest line.
 */
function best(list: readonly Continuation[], from: Chapter, homes: NoteHomes): Continuation | undefined {
  const paused = new Map(list.map((c) => [c, homes.paused?.(c.chapter, c.path) ?? false]));
  const rank = (c: Continuation) => [paused.get(c) ? 1 : 0, c.chapter === from ? 0 : 1, -c.size, c.index, c.path.length];
  return [...list].sort((a, b) => {
    const x = rank(a);
    const y = rank(b);
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i]! - y[i]!;
    return 0;
  })[0];
}

/**
 * Every leaf's "transposes to" note against where its position really continues (`best`: a place
 * not paused, the note's own chapter, the most moves below it, the earliest chapter, the shortest
 * line); "(chapter X)" when that is another chapter. `fix` rewrites the stale ones and drops the dead
 * ones, in place, in the chapters `homes.only` names (every chapter when unset).
 *
 * `others`: the chapters of the data repo's other studies a note may lead into, the caller's to choose (audit.ts gives the
 * repertoire studies, not archived: a reference study, as an old compare study, trains nothing, so a note into it leads
 * nowhere the app drills); of them only the chapters of the note's own side are read.
 */
export function transposeNotes(chapters: readonly Chapter[], fix = false, others: readonly Chapter[] = [], homes: NoteHomes = {}): { notes: number; stale: NoteFinding[]; dead: NoteFinding[]; below: NoteFinding[]; elsewhere: number } {
  const conts = continuations(chapters);
  let ends: ReturnType<typeof lineEnds> | undefined;
  // Notes into another study of the data repo (the batch polish-h2-2026-12-16: a trial study's notes into Jobava simplified
  // were read as continuing nowhere, or rewritten to a chapter of the trial): a note that names a chapter of another study
  // where its position goes on is left as it stands. A note that names a line of its own study (no chapter, or one of this
  // study's) is read here, whatever goes on elsewhere (the batch h2-sidelines-2026-12-18: a note whose named line a cut took
  // away passed as "into another study" because an old compare study still went on from its position): where its position
  // now goes on only in another study, it is stale (`away`), never fine.
  const here = new Set(chapters.map((c) => chapterName(c)));
  let otherConts: ReturnType<typeof continuations> | undefined;
  const thereOf = (key: PositionKey, side: Colour): Continuation[] => {
    if (!others.length) return [];
    otherConts ??= continuations(others);
    return (otherConts.get(key) ?? []).filter((c) => sideOf(c.chapter) === side);
  };
  const named = (was: string) => chapterRefs(was).map((r) => was.slice(r.from + 1, r.to - 1).replace(/^chapter\s+/, '').trim());
  const elsewhere = (key: PositionKey, was: string, side: Colour): boolean => {
    const there = thereOf(key, side);
    return there.length > 0 && named(was).some((n) => !here.has(n) && there.some((c) => chapterName(c.chapter) === n));
  };
  const out = { notes: 0, stale: [] as NoteFinding[], dead: [] as NoteFinding[], below: [] as NoteFinding[], elsewhere: 0 };
  for (const chapter of chapters) {
    if (homes.only && !homes.only.has(chapter.id)) continue;
    for (const v of visits(chapter)) {
      // A note in the tools' own form on a move with moves below it (§5.242): the line goes on here, so the note is stale
      // (a line it named was cut, or moves were added below it). Said, never fixed: which of the two goes is a judgement.
      if (v.node.children.length) {
        const k = v.node.comments.findIndex((t) => /^\s*transposes to 1\./.test(t));
        if (k >= 0) out.below.push({ chapter: chapterName(chapter), line: lineOf(chapter, v.path), was: v.node.comments[k]! });
        continue;
      }
      const i = v.node.comments.findIndex((t) => /transposes to/.test(t));
      if (i < 0) continue;
      out.notes++;
      const whole = v.node.comments[i]!;
      // The note's own part: his text beside it in the same comment stays (h2-swap-2026-12-19).
      const span = noteSpan(whole);
      const was = whole.slice(span.from, span.to);
      const put = (now: string) => {
        const t = withNote(whole, now);
        if (t === undefined) v.node.comments.splice(i, 1);
        else v.node.comments[i] = t;
      };
      const key = positionKeyOf(v.after);
      if (elsewhere(key, was, sideOf(chapter))) {
        out.elsewhere++;
        continue;
      }
      // Where the position goes on; else a line end of ours with no note there (an order into a position the study drills
      // and ends: the note leads to that end, never dropped as leading nowhere).
      const to = best(conts.get(key) ?? [], chapter, homes) ?? best((ends ??= lineEnds(chapters)).get(key) ?? [], chapter, homes);
      const where = { chapter: chapterName(chapter), line: lineOf(chapter, v.path), was };
      // Not in this study, but in another repertoire study of the side: the line the note named is gone (h2-sidelines).
      const away = to ? undefined : best(thereOf(key, sideOf(chapter)), chapter, {});
      if (away) {
        const now = `transposes to ${lineOf(away.chapter, away.path)} ${chapterRef(chapterName(away.chapter))}`;
        out.stale.push({ ...where, now, away: true });
        if (fix) put(now);
        continue;
      }
      if (!to && homes.open?.has(key)) continue;
      if (!to) {
        out.dead.push(where);
        if (fix) put('');
        continue;
      }
      const now = `transposes to ${lineOf(to.chapter, to.path)}${to.chapter === chapter ? '' : ` ${chapterRef(chapterName(to.chapter))}`}`;
      if (flat(was) === now) continue;
      out.stale.push({ ...where, now });
      if (fix) put(now);
    }
  }
  return out;
}

/**
 * Positions that continue in more than one place of the study, by different move orders (a
 * position continues in one place only; chapters that share their first moves are one place).
 */
export function continuedTwice(chapters: readonly Chapter[]): { lines: string[] }[] {
  return continuedTwiceAt(chapters).map((g) => ({ lines: g.orders.map((c) => `${lineOf(c.chapter, c.path)}${chapters.length > 1 ? ` (${chapterName(c.chapter)})` : ''}`) }));
}

/** `continuedTwice`'s groups with their positions and move orders (each order once, by its moves; `audit.ts pools`, §5.261). */
export function continuedTwiceAt(chapters: readonly Chapter[]): { key: PositionKey; orders: { chapter: Chapter; path: string[] }[] }[] {
  const out: { key: PositionKey; orders: { chapter: Chapter; path: string[] }[] }[] = [];
  for (const [key, list] of continuations(chapters)) {
    const orders = new Map<string, Continuation>();
    for (const c of list) if (!orders.has(c.path.join(' '))) orders.set(c.path.join(' '), c);
    if (orders.size > 1) out.push({ key, orders: [...orders.values()].map((c) => ({ chapter: c.chapter, path: c.path })) });
  }
  return out;
}

/** What the parser cut or rewrote on reading the chapter files: none in a file the app wrote. */
export function readingNotes(chapters: readonly Chapter[], notes: ReadonlyMap<string, readonly ImportNote[]>): { illegal: string[]; other: string[] } {
  const out = { illegal: [] as string[], other: [] as string[] };
  for (const chapter of chapters) {
    for (const n of notes.get(chapter.id) ?? []) {
      const at = `${chapterName(chapter)}: ${lineOf(chapter, n.path)}`;
      if (n.kind === 'illegal') out.illegal.push(`${at} ${n.san}`);
      else if (n.kind === 'canonical') out.other.push(`${at} (written ${n.from})`);
      else if (n.kind === 'merged') out.other.push(`${at} (the same move twice)`);
    }
  }
  return out;
}

/* ------------------------------------------------------------------ the ledger's counts */

export interface SubtreeCount {
  /** The subtree's first moves, as text. */
  line: string;
  path: string[];
  /** Positions where the opponent is to move and the study drills a reply. */
  positions: number;
  replies: number;
  /** Replies answered by one move of ours, where the line then ends. */
  single: number;
  /** Our moves below. */
  ours: number;
}

/** The ledger's count per subtree: every line cut at `depth` plies (shorter lines as they are). */
export function subtreeCounts(chapter: Chapter, depth: number): SubtreeCount[] {
  const side = sideOf(chapter);
  const start = startPosition(chapter);
  const firstTurn: Colour = start?.turn ?? 'white';
  const turnAt = (ply: number): Colour => (ply % 2 === 0 ? firstTurn : firstTurn === 'white' ? 'black' : 'white');
  const stats = (root: TreeNode, ply: number): Omit<SubtreeCount, 'line' | 'path'> => {
    const s = { positions: 0, replies: 0, single: 0, ours: 0 };
    const walk = (n: TreeNode, p: number) => {
      if (turnAt(p) !== side && n.children.length) {
        s.positions++;
        s.replies += n.children.length;
        for (const c of n.children) if (isSingle(c)) s.single++;
      }
      if (turnAt(p) === side) s.ours += n.children.length;
      for (const c of n.children) walk(c, p + 1);
    };
    walk(root, ply);
    return s;
  };
  const out: SubtreeCount[] = [];
  const walk = (n: TreeNode, path: string[]) => {
    if (path.length === depth || (path.length > 0 && !n.children.length)) {
      out.push({ line: lineOf(chapter, path), path, ...stats(n, path.length) });
      return;
    }
    for (const c of n.children) walk(c, [...path, c.san]);
  };
  walk(chapter.root, []);
  return out;
}

/** FNV-1a over a text, as 8 hex digits: a stamp, not a security hash. */
function fnv(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/**
 * A stamp of a line's subtree as the tools read it (PLAN.md §5.239): every move below `prefix` with its
 * comments, so a walk or an inventory file made on another version of the line reads as STALE in the
 * judge. "<moves>:<hash>".
 */
export function lineStamp(chapter: Chapter, prefix: readonly string[]): string {
  const parts: string[] = [];
  for (const v of visits(chapter)) {
    if (v.path.length < prefix.length || !prefix.every((s, i) => v.path[i] === s)) continue;
    parts.push(`${v.path.join(' ')}{${v.node.comments.join('|')}}`);
  }
  return `${parts.length}:${fnv(parts.join('\n'))}`;
}

/** The key a line is kept under in `lineStamps`: a hash of its moves (short, for a file of a whole chapter's lines). */
export const lineKey = (path: readonly string[]): string => fnv(path.join(' '));

/**
 * `lineStamp` of every line at and below `prefix`, by `lineKey` (PLAN.md §5.244): an inventory of a whole chapter keeps
 * them, so that the judge, cutting it to one subtree, compares that subtree as it stood with the chapter now. With the
 * whole chapter's stamp alone, one subtree applied made every other line read STALE (recut-main-rest, fault 1). One walk:
 * in the visits' order a line's moves are the run of visits from its own on.
 */
export function lineStamps(chapter: Chapter, prefix: readonly string[]): Record<string, string> {
  const parts: { path: string[]; text: string }[] = [];
  for (const v of visits(chapter)) {
    if (v.path.length < prefix.length || !prefix.every((s, i) => v.path[i] === s)) continue;
    parts.push({ path: v.path, text: `${v.path.join(' ')}{${v.node.comments.join('|')}}` });
  }
  const out: Record<string, string> = { [lineKey(prefix)]: `${parts.length}:${fnv(parts.map((p) => p.text).join('\n'))}` };
  parts.forEach((p, i) => {
    if (p.path.length === prefix.length) return;
    let j = i + 1;
    while (j < parts.length && parts[j]!.path.length > p.path.length && p.path.every((s, k) => parts[j]!.path[k] === s)) j++;
    out[lineKey(p.path)] = `${j - i}:${fnv(parts.slice(i, j).map((x) => x.text).join('\n'))}`;
  });
  return out;
}

/** A stamp of every chapter's moves (no comments): another line of the study changed since, which moves where a position continues. */
export function studyStamp(chapters: readonly Chapter[]): string {
  const parts: string[] = [];
  for (const c of chapters) for (const v of visits(c)) parts.push(`${c.id} ${v.path.join(' ')}`);
  return `${parts.length}:${fnv(parts.join('\n'))}`;
}
