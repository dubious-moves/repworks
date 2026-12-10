// Edits to a chapter and a study (PLAN.md §4.6). Each returns a new value and leaves its input
// alone, sharing the subtrees it didn't touch, so undo is keeping the old value. Every edit
// keeps a chapter valid: legal moves from the start position, canonical SAN, distinct siblings.
import type { Position } from 'chessops/chess';
import { makeSan, parseSan } from 'chessops/san';
import type { Color } from 'chessops/types';
import { dedupeShapes, LICHESS_COMMENT_LIMIT, sanitizeComment } from '../pgn/comment.ts';
import { glyphGroup, mergeNags } from '../pgn/nags.ts';
import { NULL_SAN, playedLines } from '../repertoire/lines.ts';
import { makeFen } from 'chessops/fen';
import { writeChapter } from '../pgn/write.ts';
import { emptyNodeData, header, type Chapter, type MoveNode, type Shape, type StudyKind, type StudyMeta } from './model.ts';
import { liftStartingComments, lineThrough, nodeAt, positionAt, updateAt, type Path, type TreeNode } from './tree.ts';

export type Edit<T = Chapter> = { ok: true; value: T } | { ok: false; error: string };

const done = <T>(value: T): Edit<T> => ({ ok: true, value });
const fail = <T = Chapter>(error: string): Edit<T> => ({ ok: false, error });
const notFound = <T = Chapter>(path: Path): Edit<T> => fail<T>(`no move at ${path.join(' ') || 'the start'}`);

/**
 * Plays `san` after `path`. If that move is already there, nothing changes and its path comes
 * back; otherwise it is added after the existing moves (the main line if there are none).
 */
export function addMove(chapter: Chapter, path: Path, san: string): Edit<{ chapter: Chapter; path: Path }> {
  const pos = positionAt(chapter, path);
  if (!pos) return fail(`no move at ${path.join(' ') || 'the start'}`);
  const move = parseSan(pos, san);
  if (!move) return fail(`${san} is not a legal move here`);
  const canonical = makeSan(pos, move);
  const at = [...path, canonical];
  if (nodeAt(chapter, at)) return done({ chapter, path: at });
  const child: MoveNode = { san: canonical, ...emptyNodeData(), children: [] };
  const next = updateAt(chapter, path, (node) => ({ ...node, children: [...node.children, child] }));
  return next ? done({ chapter: next, path: at }) : notFound(path);
}

/** Plays `sans` one after another from `path`, following moves already there; the path reached. */
export function addLine(chapter: Chapter, path: Path, sans: readonly string[]): Edit<{ chapter: Chapter; path: Path }> {
  let out = { chapter, path };
  for (const san of sans) {
    const step = addMove(out.chapter, out.path, san);
    if (!step.ok) return step;
    out = step.value;
  }
  return done(out);
}

/** Deletes the move at `path` and everything after it. */
export function deletePath(chapter: Chapter, path: Path): Edit {
  if (path.length === 0) return fail('the start of a chapter cannot be deleted');
  if (!nodeAt(chapter, path)) return notFound(path);
  const san = path[path.length - 1];
  const next = updateAt(chapter, path.slice(0, -1), (node) => ({ ...node, children: liftStartingComments(node.children.filter((c) => c.san !== san)) }));
  return next ? done(next) : notFound(path);
}

function moveAmongSiblings(chapter: Chapter, path: Path, step: -1 | 1): Edit {
  if (path.length === 0 || !nodeAt(chapter, path)) return notFound(path);
  const san = path[path.length - 1];
  const next = updateAt(chapter, path.slice(0, -1), (node) => {
    const children = node.children.slice();
    const i = children.findIndex((c) => c.san === san);
    const j = i + step;
    if (j < 0 || j >= children.length) return node;
    [children[i], children[j]] = [children[j]!, children[i]!];
    return { ...node, children: liftStartingComments(children) };
  });
  return next ? done(next) : notFound(path);
}

/** One step up among its siblings; the first sibling continues the line it branches from. */
export const promote = (chapter: Chapter, path: Path) => moveAmongSiblings(chapter, path, -1);
/** One step down among its siblings: undoes promote. */
export const demote = (chapter: Chapter, path: Path) => moveAmongSiblings(chapter, path, 1);

/** The variation a move belongs to: the nearest move on its path that isn't its parent's first. */
export function variationStart(chapter: Chapter, path: Path): Path | undefined {
  for (let n = path.length; n > 0; n--) {
    const parent = nodeAt(chapter, path.slice(0, n - 1));
    if (parent && parent.children[0]?.san !== path[n - 1]) return path.slice(0, n);
  }
  return undefined;
}

/** Makes every move on `path` its parent's first, so the path becomes the main line. */
export function makeMainline(chapter: Chapter, path: Path): Edit {
  if (!nodeAt(chapter, path)) return notFound(path);
  let next: Chapter | undefined = chapter;
  for (let n = 1; n <= path.length && next; n++) {
    const san = path[n - 1];
    next = updateAt(next, path.slice(0, n - 1), (node) => {
      const i = node.children.findIndex((c) => c.san === san);
      if (i <= 0) return node;
      const children = node.children.slice();
      const [moved] = children.splice(i, 1);
      return { ...node, children: liftStartingComments([moved!, ...children]) };
    });
  }
  return next ? done(next) : notFound(path);
}

const isOwn = (comment: string) => !comment.startsWith('[%anno');

/** The owner's comment on a node: the first one that isn't marked as another author's. */
export const ownComment = (node: TreeNode): string | undefined => node.comments.find(isOwn);

/**
 * Sets the owner's comment, sanitized as Lichess would; an empty text removes it. Other
 * authors' comments are left as they are.
 */
export function setComment(chapter: Chapter, path: Path, text: string): Edit {
  const clean = sanitizeComment(text).text;
  const next = updateAt(chapter, path, (node) => {
    const comments = node.comments.slice();
    const i = comments.findIndex(isOwn);
    if (clean === '') {
      if (i >= 0) comments.splice(i, 1);
    } else if (i >= 0) comments[i] = clean;
    else comments.push(clean);
    return { ...node, comments };
  });
  return next ? done(next) : notFound(path);
}

/**
 * One comment's text replaced where it stands (a line written into it from the board, PLAN.md
 * §5.217): the comment of the node, before or after its move, whose text is `old`. Sanitized as
 * Lichess would; an empty text removes the comment.
 */
export function replaceComment(chapter: Chapter, path: Path, old: string, text: string): Edit {
  const clean = sanitizeComment(text).text;
  let found = false;
  const next = updateAt(chapter, path, (node) => {
    const swap = (list: readonly string[]) => {
      const i = found ? -1 : list.indexOf(old);
      if (i < 0) return list.slice();
      found = true;
      return clean === '' ? [...list.slice(0, i), ...list.slice(i + 1)] : [...list.slice(0, i), clean, ...list.slice(i + 1)];
    };
    const comments = swap(node.comments);
    return { ...node, comments, startingComments: swap(node.startingComments) };
  });
  if (!next) return notFound(path);
  return found ? done(next) : fail('the comment has changed');
}

/** Glyphs in Lichess's order: the move assessment, the position assessment, observations, others. */
function orderGlyphs(nags: readonly number[]): number[] {
  const of = (g: ReturnType<typeof glyphGroup>) => nags.filter((n) => glyphGroup(n) === g);
  const move = of('move');
  const position = of('position');
  return [...move.slice(-1), ...position.slice(-1), ...new Set(of('observation')), ...new Set(of('other'))];
}

/** Sets a move's glyphs: one move assessment and one position assessment at most (the last given). */
export function setNags(chapter: Chapter, path: Path, nags: readonly number[]): Edit {
  if (path.length === 0) return fail('glyphs belong to moves');
  const next = updateAt(chapter, path, (node) => ({ ...node, nags: orderGlyphs(nags) }));
  return next ? done(next) : notFound(path);
}

/** Lichess's glyph toggle: the same glyph again removes it; another of its group replaces it. */
export function toggleGlyph(chapter: Chapter, path: Path, nag: number): Edit {
  const node = nodeAt(chapter, path);
  if (!node || path.length === 0) return path.length === 0 ? fail('glyphs belong to moves') : notFound(path);
  const group = glyphGroup(nag);
  let nags: number[];
  if (node.nags.includes(nag)) nags = node.nags.filter((n) => n !== nag);
  else if (group === 'move' || group === 'position') nags = [...node.nags.filter((n) => glyphGroup(n) !== group), nag];
  else nags = [nag, ...node.nags]; // Lichess puts a new observation first
  return setNags(chapter, path, nags);
}

/** Sets a node's circles and arrows, circles first as PGN carries them, without duplicates. */
export function setShapes(chapter: Chapter, path: Path, shapes: readonly Shape[]): Edit {
  const unique = dedupeShapes(shapes);
  const ordered = [...unique.filter((s) => !s.dest), ...unique.filter((s) => s.dest)];
  const next = updateAt(chapter, path, (node) => ({ ...node, shapes: ordered }));
  return next ? done(next) : notFound(path);
}

// The seven-tag roster, which Lichess's export puts first and in this order.
const ROSTER = ['Event', 'Site', 'Date', 'Round', 'White', 'Black', 'Result'];
// These decide the moves' meaning; changing them is a different chapter.
const FIXED = new Set(['FEN', 'SetUp', 'Variant']);

/** Sets a header in place, or adds it where Lichess's export would put it. */
export function setHeader(chapter: Chapter, name: string, value: string): Edit {
  if (FIXED.has(name)) return fail(`${name} can't be changed: it would change what the moves mean`);
  if (!/^[A-Za-z0-9][A-Za-z0-9_+#=:-]*$/.test(name)) return fail(`${name} is not a valid header name`);
  const headers = chapter.headers.slice();
  const i = headers.findIndex(([k]) => k === name);
  if (i >= 0) headers[i] = [name, value];
  else {
    const rank = ROSTER.indexOf(name);
    const at = rank < 0 ? headers.length : headers.findIndex(([k]) => ROSTER.indexOf(k) < 0 || ROSTER.indexOf(k) > rank);
    headers.splice(at < 0 ? headers.length : at, 0, [name, value]);
  }
  return done({ ...chapter, headers });
}

export function removeHeader(chapter: Chapter, name: string): Edit {
  if (FIXED.has(name)) return fail(`${name} can't be removed: it would change what the moves mean`);
  return done({ ...chapter, headers: chapter.headers.filter(([k]) => k !== name) });
}

/** The side the chapter is for. */
export const setOrientation = (chapter: Chapter, color: Color) => setHeader(chapter, 'Orientation', color);

/** Renames a chapter: ChapterName, and Event when it was the "Study: Chapter" Lichess writes. */
export function renameChapter(chapter: Chapter, studyName: string, name: string): Edit {
  const clean = name.trim();
  if (!clean) return fail('a chapter needs a name');
  const old = header(chapter, 'ChapterName');
  let next = setHeader(chapter, 'ChapterName', clean);
  if (next.ok && old !== undefined && header(chapter, 'Event') === `${studyName}: ${old}`) next = setHeader(next.value, 'Event', `${studyName}: ${clean}`);
  return next;
}

/** A new, empty chapter, with the headers a Lichess export of it would carry. */
export function newChapter(id: string, studyName: string, name: string, orientation: Color, fen?: string): Edit {
  const headers: [string, string][] = [
    ['Event', `${studyName}: ${name}`],
    ['Result', '*'],
    ['StudyName', studyName],
    ['ChapterName', name],
  ];
  if (fen) headers.push(['FEN', fen], ['SetUp', '1']);
  headers.push(['Orientation', orientation]);
  const chapter: Chapter = { id, headers, root: { ...emptyNodeData(), children: [] } };
  if (fen && !positionAt(chapter, [])) return fail('that FEN is not a legal position');
  return done(chapter);
}

/** The moves from the start to `path` as PGN movetext, for copying. */
export function linePgn(chapter: Chapter, path: Path): string {
  const pos = positionAt(chapter, []);
  if (!pos || !nodeAt(chapter, path)) return '';
  return numberedMoves(pos, path);
}

/**
 * Copy branch as PGN (the owner's request, 2026-10-16): the line from the start to the move at
 * `path` and every move after it, variations included, as PGN in Lichess's dialect, with the
 * comments, glyphs and shapes they carry. Variations before the move are left out; of the
 * headers only FEN and SetUp are kept, which a non-standard start needs to be read back.
 */
export function branchPgn(chapter: Chapter, path: Path): string {
  if (!nodeAt(chapter, path)) return '';
  const prune = (node: TreeNode, rest: Path): TreeNode => {
    if (!rest.length) return node;
    const next = node.children.find((c) => c.san === rest[0])!;
    return { ...node, children: [prune(next, rest.slice(1)) as MoveNode] };
  };
  const headers = chapter.headers.filter(([k]) => k === 'FEN' || k === 'SetUp');
  return writeChapter({ ...chapter, headers, root: prune(chapter.root, path) });
}

/** Moves as bare SAN numbered from `pos` (`4... c5 5. d4 cxd4`); `pos` is played through. */
function numberedMoves(pos: Position, moves: readonly string[], glyphs?: readonly string[]): string {
  const parts: string[] = [];
  for (const [i, san] of moves.entries()) {
    const number = pos.fullmoves;
    const written = san + (glyphs?.[i] ?? '');
    if (pos.turn === 'white') parts.push(`${number}. ${written}`);
    else parts.push(i === 0 ? `${number}... ${written}` : written);
    pos.play(parseSan(pos, san)!);
  }
  return parts.join(' ');
}

/**
 * Copy continuation (PLAN.md §5.11, q_extension's): the moves from the branch the move at `path`
 * is on (its nearest ancestor-or-self with a sibling; the chapter's start when there is none) to
 * the end of the line, following first children, numbered from the branch's position.
 */
export function continuation(chapter: Chapter, path: Path): string {
  const line = lineThrough(chapter, path);
  if (!line) return '';
  let from = 0;
  for (let i = path.length; i >= 1; i--) {
    if (nodeAt(chapter, path.slice(0, i - 1))!.children.length > 1) {
      from = i - 1;
      break;
    }
  }
  const pos = positionAt(chapter, line.slice(0, from));
  return pos ? numberedMoves(pos, line.slice(from)) : '';
}

/**
 * Branches to clickable lines (the owner's request, 2026-10-14): every line after the move at
 * `path` is written into its comment as a clickable line (PLAN.md §5.12), numbered from the
 * move's position with each move's glyph, and the moves after it are deleted. One line for each
 * move after it; where a line branches further on, the branches are written inside it as PGN
 * writes variations, `(17. f3 b5 18. e4 (18. a4 b4) 18... e6)` (the owner's choice, 2026-11-27,
 * §5.217; before that, one line per end, each from the move's position). Comments, shapes and
 * other glyphs on those moves are not kept: `dropped` counts the moves that had any.
 */
export function branchesToComment(chapter: Chapter, path: Path): Edit<{ chapter: Chapter; dropped: number }> {
  const node = nodeAt(chapter, path);
  if (path.length === 0 || !node) return notFound(path);
  if (node.children.length === 0) return fail('no moves after this one');
  let dropped = 0;
  // A line from `pos`: `first`, then the first move after each move, the others there in
  // parentheses after the move they replace; a move after a branch, or a line's first, is numbered.
  const line = (pos: Position, first: MoveNode): string => {
    const parts: string[] = [];
    let numbered = true;
    for (let n: MoveNode | undefined = first, others: readonly MoveNode[] = []; n; ) {
      if (n.comments.length || n.shapes.length || n.startingComments.length || n.nags.some((g) => !MOVE_GLYPH[g])) dropped++;
      const written = n.san + glyphOf(n);
      parts.push(pos.turn === 'white' ? `${pos.fullmoves}. ${written}` : numbered ? `${pos.fullmoves}... ${written}` : written);
      for (const other of others) parts.push(`(${line(pos.clone(), other)})`);
      numbered = others.length > 0;
      pos.play(parseSan(pos, n.san)!);
      others = n.children.slice(1);
      n = n.children[0];
    }
    return parts.join(' ');
  };
  const text = node.children.map((child) => `(${line(positionAt(chapter, path)!, child)})`).join(' ');
  const own = ownComment(node);
  const comment = own ? `${own} ${text}` : text;
  if (sanitizeComment(comment).tooLong) return fail(`the lines are over ${LICHESS_COMMENT_LIMIT.toLocaleString('en')} characters for one comment`);
  const withComment = setComment(chapter, path, comment);
  if (!withComment.ok) return withComment;
  const next = updateAt(withComment.value, path, (n) => ({ ...n, children: [] }));
  return next ? done({ chapter: next, dropped }) : notFound(path);
}

/**
 * A comment's clickable line made moves of the chapter (the owner's request, 2026-11-30, PLAN.md
 * §5.235), the way back of `branchesToComment`: the line `line` of the comment `text` on the move
 * at `path` (its index among `playedLines`), with the branches written inside it, is played into
 * the tree from where it starts (the move's position, or the one before for a line that replaces
 * the move), following the moves already there and adding the others as variations after them,
 * and its group leaves the comment. A move's glyph (`Nf6?!`) goes on the move unless it has a move
 * glyph already; the words written after a move in the line (§5.96), and a remark in parentheses
 * there, are appended to that move's comment. A line pressed inside another is taken with the
 * outermost line around it, since a branch's way in is that line's moves. Refused for a line with
 * a pass (`--`), a move that isn't legal, or a branch that has no place: nothing changes. `at` is
 * the path of the line's move `move` (0-based; its first by default), `added` the moves new to the tree.
 */
export function commentLineToMoves(chapter: Chapter, path: Path, text: string, line: number, move = 0): Edit<{ chapter: Chapter; at: Path; added: number }> {
  const after = positionAt(chapter, path);
  if (!after) return notFound(path);
  const before = path.length ? positionAt(chapter, path.slice(0, -1)) : undefined;
  const lines = playedLines(text, after, before);
  if (!lines[line]) return fail('that line is no longer in the comment');
  let top = line;
  while (lines[top]!.line.parent) top = lines[top]!.line.parent!.line;
  // The line and the lines written directly inside it, theirs too (a line in a remark stays words).
  const members = [top];
  for (let k = 0; k < members.length; k++) {
    for (const g of lines[members[k]!]!.line.groups) {
      const j = lines.findIndex((l) => l.line.from === g.from);
      if (j >= 0) members.push(j);
    }
  }
  members.sort((a, b) => a - b);
  const isMember = new Set(members);
  for (const i of members) {
    const l = lines[i]!;
    if (!l.placed) return fail(`${text.slice(l.line.from, l.line.to)} doesn’t start at a position here: edit the comment’s text instead`);
    if (l.line.moves.some((m) => m.san === NULL_SAN)) return fail('a line with a pass (--) can’t be made moves');
    if (l.ucis.length < l.line.moves.length) return fail(`${l.line.moves[l.ucis.length]!.san} in the line isn’t a legal move`);
  }
  const outer = lines[top]!.line;
  const head = text.slice(0, outer.from).trimEnd();
  const tail = text.slice(outer.to).trimStart();
  const rest = `${head}${head && tail && !/^[,.;:)]/.test(tail) ? ' ' : ''}${tail}`;
  const removed = replaceComment(chapter, path, text, rest);
  if (!removed.ok) return removed;
  let ch = removed.value;
  let added = 0;
  const afterFen = makeFen(after.toSetup());
  // paths[i][k]: the tree's path after line i's first k moves.
  const paths = new Map<number, Path[]>();
  for (const i of members) {
    const l = lines[i]!;
    const start = l.parent ? paths.get(l.parent.line)?.[l.parent.ply] : makeFen(l.positions[0]!.toSetup()) === afterFen ? path : path.slice(0, -1);
    if (!start) return fail('a branch of the line has no place in it');
    const walk: Path[] = [start];
    for (const san of l.sans) {
      const from = walk.at(-1)!;
      const step = addMove(ch, from, san);
      if (!step.ok) return step;
      if (step.value.chapter !== ch) added++;
      ch = step.value.chapter;
      walk.push(step.value.path);
    }
    paths.set(i, walk);
    // Glyphs on the moves, and the words after each move (a remark there too) on its comment.
    const notes = new Map<number, string[]>();
    const runs = [...l.line.words, ...l.line.groups.filter((g) => !members.some((j) => isMember.has(j) && lines[j]!.line.from === g.from))].sort((a, b) => a.from - b.from);
    for (const r of runs) {
      const k = l.line.moves.findLastIndex((m) => m.to <= r.from);
      if (k >= 0) notes.set(k, [...(notes.get(k) ?? []), text.slice(r.from, r.to)]);
    }
    for (const [k, m] of l.line.moves.entries()) {
      const at = walk[k + 1]!;
      const nag = m.glyph ? GLYPH_NAG[m.glyph] : undefined;
      if (nag) {
        const n = nodeAt(ch, at)!;
        const glyphed = setNags(ch, at, mergeNags(n.nags, [nag]));
        if (!glyphed.ok) return glyphed;
        ch = glyphed.value;
      }
      const words = notes.get(k)?.join(' ').replace(/^[\s,;:.]+/, '').replace(/\s+/g, ' ').trim();
      if (words) {
        const own = ownComment(nodeAt(ch, at)!);
        const comment = own ? `${own} ${words}` : words;
        if (sanitizeComment(comment).tooLong) return fail(`the words after ${m.san} would take its comment over ${LICHESS_COMMENT_LIMIT.toLocaleString('en')} characters`);
        const commented = setComment(ch, at, comment);
        if (!commented.ok) return commented;
        ch = commented.value;
      }
    }
  }
  const shown = paths.get(line)!;
  return done({ chapter: ch, at: shown[Math.min(move + 1, shown.length - 1)]!, added });
}

// The move glyphs a comment line carries on its moves (`b5!`); the others have no place there.
const MOVE_GLYPH: Readonly<Record<number, string>> = { 1: '!', 2: '?', 3: '!!', 4: '??', 5: '!?', 6: '?!' };
const GLYPH_NAG: Readonly<Record<string, number>> = { '!': 1, '?': 2, '!!': 3, '??': 4, '!?': 5, '?!': 6 };
const glyphOf = (n: MoveNode) => n.nags.map((g) => MOVE_GLYPH[g]).find(Boolean) ?? '';

// Study level: study.json and the chapter headers that repeat it.

/** Renames a study: study.json and, in the same commit, every chapter's StudyName (and Event). */
export function renameStudy(meta: StudyMeta, chapters: readonly Chapter[], name: string): Edit<{ meta: StudyMeta; chapters: Chapter[] }> {
  const clean = name.trim();
  if (!clean) return fail('a study needs a name');
  const renamed: Chapter[] = [];
  for (const chapter of chapters) {
    let next = setHeader(chapter, 'StudyName', clean);
    const chapterName = header(chapter, 'ChapterName');
    if (next.ok && chapterName !== undefined && header(chapter, 'Event') === `${meta.name}: ${chapterName}`) next = setHeader(next.value, 'Event', `${clean}: ${chapterName}`);
    if (!next.ok) return fail(next.error);
    renamed.push(next.value);
  }
  return done({ meta: { ...meta, name: clean }, chapters: renamed });
}

export const setKind = (meta: StudyMeta, kind: StudyKind): StudyMeta => ({ ...meta, kind });

/** Archived, or back in the lists: the flag is written only while it is on. */
export function setArchived(meta: StudyMeta, on: boolean): StudyMeta {
  const { archived: _, ...rest } = meta;
  return on ? { ...rest, archived: true } : rest;
}

/** Puts the chapters in the given order; the order must name exactly the study's chapters. */
export function reorderChapters(meta: StudyMeta, order: readonly string[]): Edit<StudyMeta> {
  const same = order.length === meta.chapters.length && new Set(order).size === order.length && order.every((c) => meta.chapters.includes(c));
  return same ? done({ ...meta, chapters: [...order] }) : fail('the new order must list each chapter once');
}

export const addChapterToStudy = (meta: StudyMeta, cid: string): StudyMeta => (meta.chapters.includes(cid) ? meta : { ...meta, chapters: [...meta.chapters, cid] });
export const removeChapterFromStudy = (meta: StudyMeta, cid: string): StudyMeta => ({ ...meta, chapters: meta.chapters.filter((c) => c !== cid) });

/**
 * Drawing a shape, as chessground's right-drag does: one with the same ends goes, and comes back
 * in the new colour if the colour differs. The phone's draw mode draws through this.
 */
export function toggleShape(shapes: readonly Shape[], shape: Shape): Shape[] {
  const sameEnds = (s: Shape) => s.orig === shape.orig && s.dest === shape.dest;
  const similar = shapes.find(sameEnds);
  const rest = shapes.filter((s) => !sameEnds(s));
  return similar && similar.brush === shape.brush ? rest : [...rest, shape];
}
