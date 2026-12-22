// The change list between two versions of a study's chapters (PLAN.md §5.214): the versions'
// chapters paired, each pair's diff (core/study/diff.ts), and the list as Markdown or JSON, every
// line written in full from the chapter's start and, when the new version is a study in a data
// repo, every item a link that opens the app at that move. Nothing here reads a file: the CLI
// (chapter-diff.ts) gives it the versions as read.
import { Chess, type Position } from 'chessops/chess';
import { makeSan, parseSan } from 'chessops/san';
import { modeHash } from '../src/core/app/fsm.ts';
import { positionKeyOf } from '../src/core/chess/positionKey.ts';
import { chapterName } from '../src/core/import/plan.ts';
import { GLYPHS } from '../src/core/pgn/nags.ts';
import { sameShape } from '../src/core/pgn/comment.ts';
import { readProgress } from '../src/core/progress/files.ts';
import type { DeviceEvent } from '../src/core/progress/replay.ts';
import { countChanges, diffChapters, markedLine, splitLine, type Change, type DiffCounts, type Part } from '../src/core/study/diff.ts';
import { header, type Chapter, type MoveNode, type Shape } from '../src/core/study/model.ts';
import { answerOf, defaultPriority, highest, itemId, itemState, LIST_NAME, orderedByPosition, positionKey, positionsOf, PRIORITIES, REVIEW_FORMAT, reviewCard, sharedAnswer, type Answer, type AnswerBy, type ItemKind, type ItemState, type LevelCounts, type Priority, type ReviewItem, type ReviewList, type ReviewPosition } from '../src/core/study/reviewList.ts';
import { lineText, queryPosition } from '../src/core/study/search.ts';
import { nodeAt, startPosition, type Path } from '../src/core/study/tree.ts';

export const SITE = 'https://dubious-moves.github.io/repworks/';

export interface VersionChapter {
  name: string;
  /** In a data repo: the chapter's id. */
  cid?: string;
  chapter: Chapter;
}

/** One side of the comparison: a PGN file's games, or a study of a data repo at a commit or as checked out. */
export interface Version {
  /** How the list names it: "delivered.pgn", "repworks-data@0d0faa1, study asdf". */
  label: string;
  /** In a data repo: the study's id and name. */
  sid?: string;
  study?: string;
  chapters: VersionChapter[];
}

export function versionChapters(chapters: readonly Chapter[], ids: boolean): VersionChapter[] {
  return chapters.map((chapter, i) => ({ name: chapterName(chapter.headers, i), ...(ids ? { cid: chapter.id } : {}), chapter }));
}

export interface Pair {
  name: string;
  old?: VersionChapter;
  now?: VersionChapter;
}

const fold = (s: string) => s.trim().toLowerCase();

/**
 * The chapters of two versions, paired: by id when both are the same study of a data repo, then
 * by name (any case); and, between two different sources, when one chapter is left on each side,
 * those two (a file's single game against a study's chapter, whatever the file calls it). Within
 * one study an id is the chapter, so a chapter left over there is new or gone. In the new
 * version's order, the old one's unpaired chapters last.
 */
export function pairChapters(old: Version, now: Version): Pair[] {
  const left = [...old.chapters];
  const take = (pick: (c: VersionChapter) => boolean) => {
    const i = left.findIndex(pick);
    return i < 0 ? undefined : left.splice(i, 1)[0];
  };
  const sameStudy = old.sid !== undefined && old.sid === now.sid;
  const pairs: Pair[] = now.chapters.map((c) => ({ name: c.name, now: c }));
  if (sameStudy) for (const p of pairs) p.old = take((c) => c.cid === p.now!.cid);
  for (const p of pairs) p.old ??= take((c) => fold(c.name) === fold(p.name));
  const open = pairs.filter((p) => !p.old);
  if (!sameStudy && open.length === 1 && left.length === 1) open[0]!.old = left.pop();
  return [...pairs, ...left.map((c) => ({ name: c.name, old: c }))];
}

/** A change as the list gives it: the lines as text, and where to open the app. */
export interface Item {
  kind: Change['kind'];
  /** The move the item is at, as a full line; for a part, its main line with the part marked. */
  line: string;
  /** `line` in two: what leads to the change, and the change. */
  lead: string;
  part: string;
  /** The app's address of the item: the move itself, or for a removed part the last move still there. */
  link?: string;
  /** What `link` opens at, when it isn't the item's own move. */
  linkAt?: string;
  change: Change;
  /** A part's other lines, each in full; the moves an added part's comments are at. */
  lines?: string[];
  comments?: { at: string; text: string }[];
  elsewhere?: string[];
  /** For a changed first move: the old line and the new one, each to its end. */
  was?: string;
  now?: string;
  /** For a comment that kept its old text and got more after it: what was added. */
  appended?: string;
}

export interface ChapterReport {
  name: string;
  sid?: string;
  cid?: string;
  /** `changed`, `same`, `new` (only in the new version) or `gone` (only in the old one). */
  state: 'changed' | 'same' | 'new' | 'gone';
  /** A new or gone chapter's moves. */
  moves?: number;
  link?: string;
  mine?: 'white' | 'black';
  counts?: DiffCounts;
  items: Item[];
  /** Comments of the new version holding the mark (`--mark`): the open questions. */
  marked: { line: string; link?: string; text: string }[];
}

export interface Report {
  old: string;
  now: string;
  chapters: ChapterReport[];
}

export interface ReportOptions {
  /** The site the links open (SITE); '' for no links. */
  site?: string;
  /** Report a comment whose only change is its white space. */
  wraps?: boolean;
  /** List the new version's comments holding this text. */
  mark?: string;
}

const countMoves = (nodes: readonly MoveNode[]): number => nodes.reduce((n, c) => n + 1 + countMoves(c.children), 0);

/** A line from its position's main line down to its end. */
function toEnd(chapter: Chapter, path: Path): Path {
  let node: { children: MoveNode[] } | undefined = chapter.root;
  for (const san of path) node = node?.children.find((c) => c.san === san);
  const out = [...path];
  for (let next = node?.children[0]; next; next = next.children[0]) out.push(next.san);
  return out;
}

/** A path's last move with its number: "7. Qd2", "6... Be7". */
export function lastMove(start: Position, path: Path): string {
  const i = path.length - 1;
  const ply = i + (start.turn === 'black' ? 1 : 0);
  return `${start.fullmoves + Math.floor(ply / 2)}${ply % 2 ? '...' : '.'} ${path[i]}`;
}

const flat = (s: string) => s.replace(/\s+/g, ' ').trim();

/**
 * What `now` holds after `was`, when it begins with it (line wraps aside): a comment the owner's
 * text was kept in, with a session's lines added after it. Undefined when the old text changed.
 */
export function appended(was: string, now: string): string | undefined {
  const want = flat(was);
  if (!want || !flat(now).startsWith(want)) return undefined;
  for (let k = want.length; k <= now.length; k++) {
    const head = flat(now.slice(0, k));
    if (head === want) return now.slice(k).trim() || undefined;
    if (head.length > want.length) return undefined;
  }
  return undefined;
}

export function report(old: Version, now: Version, options: ReportOptions = {}): Report {
  const site = options.site ?? SITE;
  const chapters: ChapterReport[] = [];
  for (const pair of pairChapters(old, now)) {
    const ids = now.sid !== undefined && pair.now?.cid !== undefined && site !== '' ? { sid: now.sid, cid: pair.now.cid } : undefined;
    const link = (path: Path) => (ids ? site + modeHash({ name: 'chapter', sid: ids.sid, cid: ids.cid, ...(path.length ? { at: [...path] } : {}) }) : undefined);
    const base = { name: pair.name, ...(now.sid !== undefined && pair.now ? { sid: now.sid } : {}), ...(pair.now?.cid !== undefined ? { cid: pair.now.cid } : {}) };
    if (!pair.old || !pair.now) {
      const only = (pair.now ?? pair.old)!;
      chapters.push({ ...base, state: pair.now ? 'new' : 'gone', moves: countMoves(only.chapter.root.children), ...(pair.now && link([]) ? { link: link([])! } : {}), items: [], marked: [] });
      continue;
    }
    const d = diffChapters(pair.old.chapter, pair.now.chapter, { wraps: options.wraps ? 'keep' : 'ignore' });
    const start = d.start;
    const oldStart = startPosition(pair.old.chapter) ?? start;
    const text = (path: Path) => (start ? lineText(start, path) : path.join(' '));
    const items: Item[] = [];
    for (const change of d.changes) {
      if (change.kind === 'header') {
        items.push({ kind: 'header', line: change.name, lead: '', part: change.name, change });
        continue;
      }
      if (change.kind === 'added' || change.kind === 'removed') {
        const from = change.kind === 'added' ? start : oldStart;
        const mark = (line: Path) => (from ? markedLine(from, line, change.path.length - 1) : line.join(' '));
        const open = change.kind === 'added' ? change.path : change.path.slice(0, -1);
        const url = link(open);
        const [lead, part] = from ? splitLine(from, change.lines[0]!, change.path.length - 1) : ['', change.lines[0]!.join(' ')];
        items.push({
          kind: change.kind,
          line: mark(change.lines[0]!),
          lead,
          part,
          ...(url ? { link: url } : {}),
          ...(change.kind === 'removed' ? { linkAt: open.length && start ? lastMove(start, open) : 'the start' } : {}),
          change,
          lines: change.lines.slice(1).map(mark),
          comments: change.comments.map((c) => ({ at: from ? lastMove(from, c.path) : c.path[c.path.length - 1]!, text: c.text })),
          elsewhere: change.elsewhere.map((p) => ((change.kind === 'added' ? oldStart : start) ? lineText((change.kind === 'added' ? oldStart : start)!, p) : p.join(' '))),
        });
        continue;
      }
      if (change.kind === 'main') {
        const to = [...change.path, change.to];
        const was = toEnd(pair.old.chapter, [...change.path, change.from]);
        const next = toEnd(pair.now.chapter, to);
        const url = link(to);
        const [lead, part] = start ? splitLine(start, to, change.path.length) : ['', to.join(' ')];
        items.push({
          kind: 'main',
          line: start ? markedLine(start, to, change.path.length) : to.join(' '),
          lead,
          part,
          ...(url ? { link: url } : {}),
          change,
          was: oldStart ? markedLine(oldStart, was, change.path.length) : was.join(' '),
          now: start ? markedLine(start, next, change.path.length) : next.join(' '),
        });
        continue;
      }
      const url = link(change.path);
      const more = change.kind === 'comment' && change.from.length ? appended(change.from.join('\n'), change.to.join('\n')) : undefined;
      const [lead, part] = start && change.path.length ? splitLine(start, change.path, change.path.length - 1) : ['', change.path.length ? change.path.join(' ') : 'the start'];
      items.push({ kind: change.kind, line: change.path.length ? text(change.path) : 'the start', lead, part, ...(url ? { link: url } : {}), change, ...(more !== undefined ? { appended: more } : {}) });
    }
    const marked: ChapterReport['marked'] = [];
    if (options.mark) {
      const walk = (node: { children: MoveNode[] }, path: Path) => {
        for (const child of node.children) {
          const here = [...path, child.san];
          for (const t of [...child.startingComments, ...child.comments]) if (t.includes(options.mark!)) marked.push({ line: text(here), ...(link(here) ? { link: link(here)! } : {}), text: t });
          walk(child, here);
        }
      };
      for (const t of pair.now.chapter.root.comments) if (t.includes(options.mark)) marked.push({ line: 'the start', ...(link([]) ? { link: link([])! } : {}), text: t });
      walk(pair.now.chapter.root, []);
    }
    chapters.push({ ...base, state: items.length ? 'changed' : 'same', ...(link([]) ? { link: link([])! } : {}), mine: d.mine, counts: countChanges(d), items, marked });
  }
  return { old: old.label, now: now.label, chapters };
}

// ---- Markdown ----

const LETTER: Record<Shape['brush'], string> = { green: 'G', red: 'R', blue: 'B', yellow: 'Y' };
const shapeText = (s: Shape) => `${LETTER[s.brush]}${s.orig}${s.dest ?? ''}`;
const glyphText = (n: number) => GLYPHS[n]?.symbol ?? `$${n}`;
/** Text that Markdown would read as markup, escaped; a line's own "**" marks are written by this file and not passed through here. */
const esc = (s: string) => s.replace(/([\\`*_[\]<>#|~])/g, '\\$1');
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** A comment as a quote under a list item, its own line breaks kept. */
function quote(label: string, texts: readonly string[], indent = '  '): string[] {
  if (!texts.length) return [`${indent}- ${label}: (none)`];
  const out = [`${indent}- ${label}:`];
  texts.forEach((t, i) => {
    if (i) out.push(`${indent}  >`);
    for (const l of t.split('\n')) out.push(`${indent}  > ${esc(l)}`.trimEnd());
  });
  return out;
}

const open = (item: { link?: string; linkAt?: string }) => (item.link ? ` · [open${item.linkAt ? ` at ${item.linkAt}` : ''}](${item.link})` : '');

export function countsText(n: DiffCounts): string {
  const out: string[] = [];
  if (n.myMoves) out.push(plural(n.myMoves, 'move of mine changed', 'moves of mine changed'));
  if (n.replies) out.push(plural(n.replies, 'main reply changed', 'main replies changed'));
  if (n.added) out.push(`${plural(n.added, 'part')} added (${plural(n.addedMoves, 'move')})`);
  if (n.removed) out.push(`${plural(n.removed, 'part')} removed (${plural(n.removedMoves, 'move')})`);
  if (n.comments) out.push(plural(n.comments, 'comment changed', 'comments changed'));
  if (n.shapes) out.push(`arrows changed at ${plural(n.shapes, 'move')}`);
  if (n.glyphs) out.push(`glyphs changed at ${plural(n.glyphs, 'move')}`);
  if (n.order) out.push(`side lines reordered at ${plural(n.order, 'position')}`);
  if (n.headers) out.push(plural(n.headers, 'header changed', 'headers changed'));
  return out.join(', ') || 'no change';
}

export interface MarkdownOptions {
  /** A part's lines shown beyond its main one (0: all). */
  maxLines?: number;
}

export function markdown(r: Report, options: MarkdownOptions = {}): string {
  const max = options.maxLines ?? 8;
  const out: string[] = [`# What changed`, '', `From **${esc(r.old)}** to **${esc(r.now)}**.`, ''];
  const linked = r.chapters.some((c) => c.link);
  if (!linked) out.push('No links: the new version is a file, not a study in a data repo.', '');
  const same = r.chapters.filter((c) => c.state === 'same' && !c.marked.length).map((c) => c.name);
  for (const c of r.chapters) {
    if (c.state === 'same' && !c.marked.length) continue;
    out.push(`## ${esc(c.name)}${c.link ? ` · [open](${c.link})` : ''}`, '');
    if (c.state === 'new' || c.state === 'gone') {
      out.push(c.state === 'new' ? `A new chapter, ${plural(c.moves ?? 0, 'move')}.` : `Only in the old version (${plural(c.moves ?? 0, 'move')}).`, '');
      continue;
    }
    out.push(`${countsText(c.counts!)}.`, '');
    const mine = c.mine ?? 'white';
    const section = (title: string, items: Item[], each: (i: Item) => string[]) => {
      if (!items.length) return;
      out.push(`### ${title} (${items.length})`, '');
      for (const i of items) out.push(...each(i));
      out.push('');
    };
    const main = (i: Item) => {
      const ch = i.change as Extract<Change, { kind: 'main' }>;
      const notes = [ch.toKnown ? 'the new move was a side line before' : 'the new move is new', ch.fromKept ? 'the old one stays as a side line' : 'the old one is gone'];
      return [`- ${i.line}${open(i)}`, `  - was: ${i.was}`, `  - now: ${i.now}`, `  - ${notes.join('; ')}`];
    };
    section('My moves changed', c.items.filter((i) => i.kind === 'main' && (i.change as { side: string }).side === mine), main);
    section("The opponent's main reply changed", c.items.filter((i) => i.kind === 'main' && (i.change as { side: string }).side !== mine), main);
    const part = (i: Item) => {
      const p = i.change as { kind: 'added' | 'removed' } & Part;
      const lines = [`- ${i.line} (${plural(p.moves, 'move')}${p.lines.length > 1 ? `, ${p.lines.length} lines` : ''})${open(i)}`];
      const more = i.lines ?? [];
      const shown = max > 0 ? more.slice(0, max) : more;
      for (const l of shown) lines.push(`  - also: ${l}`);
      if (more.length > shown.length) lines.push(`  - and ${plural(more.length - shown.length, 'more line')} (--max-lines 0 lists all)`);
      for (const cm of i.comments ?? []) lines.push(...quote(`comment at ${cm.at}`, [cm.text]));
      if (p.shapes) lines.push(`  - arrows at ${plural(p.shapes, 'move')}`);
      for (const e of i.elsewhere ?? []) lines.push(p.kind === 'added' ? `  - the old version already reached this position by: ${e}` : `  - the position is still reached by: ${e}`);
      return lines;
    };
    section('Added', c.items.filter((i) => i.kind === 'added'), part);
    section('Removed', c.items.filter((i) => i.kind === 'removed'), part);
    section('Comments', c.items.filter((i) => i.kind === 'comment'), (i) => {
      const ch = i.change as Extract<Change, { kind: 'comment' }>;
      if (i.appended !== undefined) return [`- ${i.line}${open(i)}`, ...quote('added after the old text', [i.appended])];
      return [`- ${i.line}${open(i)}`, ...(ch.from.length ? quote('was', ch.from) : []), ...quote('now', ch.to)];
    });
    section('Arrows and glyphs', c.items.filter((i) => i.kind === 'shapes' || i.kind === 'glyphs'), (i) => {
      if (i.change.kind === 'shapes') {
        const { from, to } = i.change;
        const plus = to.filter((s) => !from.some((t) => sameShape(s, t))).map(shapeText);
        const minus = from.filter((s) => !to.some((t) => sameShape(s, t))).map(shapeText);
        return [`- ${i.line}${open(i)}: arrows ${[plus.length ? `added ${plus.join(' ')}` : '', minus.length ? `removed ${minus.join(' ')}` : ''].filter(Boolean).join(', ')}`];
      }
      const g = i.change as Extract<Change, { kind: 'glyphs' }>;
      return [`- ${i.line}${open(i)}: glyphs ${esc(g.from.map(glyphText).join(' ') || 'none')} → ${esc(g.to.map(glyphText).join(' ') || 'none')}`];
    });
    section('Side lines reordered', c.items.filter((i) => i.kind === 'order'), (i) => {
      const ch = i.change as Extract<Change, { kind: 'order' }>;
      return [`- after ${i.line}${open(i)}: ${esc(ch.from.join(', '))} → ${esc(ch.to.join(', '))}`];
    });
    section('Headers', c.items.filter((i) => i.kind === 'header'), (i) => {
      const ch = i.change as Extract<Change, { kind: 'header' }>;
      return [`- ${ch.name}: ${esc(ch.from ?? '(none)')} → ${esc(ch.to ?? '(none)')}`];
    });
    if (c.marked.length) {
      out.push(`### Open questions (${c.marked.length})`, '');
      for (const m of c.marked) out.push(`- ${m.line}${open(m)}`, ...quote('comment', [m.text]));
      out.push('');
    }
  }
  if (same.length) out.push(`Unchanged: ${same.map(esc).join(', ')}.`, '');
  return out.join('\n').replace(/\n+$/, '\n');
}

// ---- The review list (§5.216): the same changes as items the study page shows ----

/** A session's own words for the list: on a change (by the line of its move), or a question at a move. */
export interface Note {
  /** The chapter, by name or id; needed only when the line is in several. */
  chapter?: string;
  /** The move, as a line from the start: "1. Nc3 d5 2. d4 Bf5 3. f3". */
  moves: string;
  /** May be empty when the note carries only a summary of a changed move. */
  text: string;
  /** "Look first" (§5.220): the item the note goes to carries the mark, and its position is shown before the others. */
  first?: boolean;
  /** The position's summary in your words (§5.222): one sentence, what changed and why. The panel shows it first. */
  summary?: string;
  /**
   * The position's priority (§5.265): every item at the note's position takes it (the highest, where
   * notes there differ). Without one: high with `first`, else each item its kind's (`defaultPriority`).
   */
  priority?: Priority;
}

const plain = (marked: string) => marked.replaceAll('**', '');
const shapeWords = (from: readonly Shape[], to: readonly Shape[]) => {
  const plus = to.filter((s) => !from.some((t) => sameShape(s, t))).map(shapeText);
  const minus = from.filter((s) => !to.some((t) => sameShape(s, t))).map(shapeText);
  return [plus.length ? `added ${plus.join(' ')}` : '', minus.length ? `removed ${minus.join(' ')}` : ''].filter(Boolean).join(', ');
};

/** The move an item is about: its own, or for a removed part the move taken away. */
const ownPath = (i: ReviewItem): string[] => (i.kind === 'removed' && i.san ? [...i.at, i.san] : i.at);

export type MadeList = { ok: true; list: ReviewList } | { ok: false; error: string };

/**
 * A report as a review list for the study page: an item per change, with the session's notes on
 * the changes they name and the rest of them as questions at their moves. In the report's order
 * by position: the items at one move (a removed reply and the comment it was written into) are
 * next to each other, as the panel shows them (§5.218), so a list cut in two by hand keeps a
 * decision whole. The new version must be a study of a data repo (the items name its chapters by id).
 */
export function reviewList(r: Report, now: Version, options: { name: string; title?: string; created: string; notes?: readonly Note[] }): MadeList {
  if (now.sid === undefined) return { ok: false, error: 'a review list is for a study in a data repo: the new side is a file' };
  if (!LIST_NAME.test(options.name)) return { ok: false, error: `the list's name must be lower-case letters, digits and dashes (at most 40): ${options.name}` };
  const items: ReviewItem[] = [];
  const chapters: Record<string, string> = {};
  for (const c of r.chapters) {
    const cid = c.cid;
    if (cid === undefined || c.state === 'gone') continue;
    if (c.state === 'new') {
      chapters[cid] = c.name;
      items.push({ id: itemId(cid, 'added', []), cid, kind: 'added', at: [], lead: '', part: `A new chapter (${plural(c.moves ?? 0, 'move')})` });
      continue;
    }
    const mine = c.mine ?? 'white';
    for (const i of c.items) {
      const ch = i.change;
      if (ch.kind === 'header') continue;
      chapters[cid] = c.name;
      const detail: string[] = [];
      let kind: ItemKind;
      let at: string[];
      let san: string | undefined;
      if (ch.kind === 'main') {
        kind = ch.side === mine ? 'move' : 'reply';
        at = [...ch.path, ch.to];
        san = ch.to;
        detail.push(`was: ${plain(i.was ?? '')}`, `now: ${plain(i.now ?? '')}`, ch.fromKept ? 'the old move stays as a side line' : 'the old move is gone');
      } else if (ch.kind === 'added' || ch.kind === 'removed') {
        kind = ch.kind;
        at = ch.kind === 'added' ? [...ch.path] : ch.path.slice(0, -1);
        if (ch.kind === 'removed') san = ch.path[ch.path.length - 1];
        for (const l of i.lines ?? []) detail.push(`also: ${plain(l)}`);
        for (const cm of i.comments ?? []) detail.push(`comment at ${cm.at}: ${cm.text}`);
        for (const e of i.elsewhere ?? []) detail.push(ch.kind === 'added' ? `the old version already reached this position by: ${e}` : `the position is still reached by: ${e}`);
      } else {
        at = [...ch.path];
        if (ch.kind === 'comment') {
          kind = 'comment';
          if (i.appended !== undefined) detail.push(`added after the old text: ${i.appended}`);
          else detail.push(...(ch.from.length ? [`was: ${ch.from.join('\n')}`] : []), `now: ${ch.to.join('\n') || '(none)'}`);
        } else if (ch.kind === 'shapes') {
          kind = 'arrows';
          detail.push(shapeWords(ch.from, ch.to));
        } else if (ch.kind === 'glyphs') {
          kind = 'glyphs';
          detail.push(`${ch.from.map(glyphText).join(' ') || 'none'} → ${ch.to.map(glyphText).join(' ') || 'none'}`);
        } else {
          kind = 'order';
          detail.push(`${ch.from.join(', ')} → ${ch.to.join(', ')}`);
        }
      }
      items.push({ id: itemId(cid, kind, san !== undefined && kind === 'removed' ? [...at, san] : at), cid, kind, at, lead: i.lead, part: i.part, ...(detail.length ? { detail } : {}), ...(san !== undefined ? { san } : {}) });
    }
  }
  // A changed move is one position, at the move that came (§5.233): the part that went is folded into that move's item.
  const folded = foldChangedMoves(items, now, new Map(r.chapters.map((c) => [c.cid ?? '', c.mine ?? 'white'])));
  const newChapters = new Set(r.chapters.filter((c) => c.state === 'new' && c.cid !== undefined).map((c) => c.cid!));
  // The levels the notes give, by position (§5.265): the highest where several notes are at one.
  const given = new Map<string, Priority[]>();
  const give = (item: ReviewItem, note: Note) => {
    const level = note.first ? 'high' : note.priority;
    if (level) given.set(positionKey(item), [...(given.get(positionKey(item)) ?? []), level]);
  };
  for (const note of options.notes ?? []) {
    const named = note.chapter?.trim().toLowerCase();
    const within = now.chapters.filter((c) => c.cid !== undefined && (named === undefined ? true : c.cid === note.chapter || c.name.trim().toLowerCase() === named));
    // A chapter that starts from a FEN (an idea deck's card) has its moves read from there (PLAN.md §5.309; the batch
    // deck-ne2-2026-12-22): the note's "6. g4" on that chapter's start, or the whole line from move 1 through it.
    const own = within.flatMap((c) => {
      const sans = header(c.chapter, 'FEN') ? movesFrom(startPosition(c.chapter), note.moves) : undefined;
      return sans && (sans.length === 0 || nodeAt(c.chapter, sans) || items.some((i) => i.cid === c.cid && samePathList(ownPath(i), sans))) ? [{ c, sans }] : [];
    });
    const query = queryPosition(note.moves);
    const fromStart = query?.sans?.length ? { sans: query.sans, line: query.line } : undefined;
    // Without its chapter named, the line from move 1 is the repertoire's reading; a card's only where one card alone plays it.
    const card = own.length === 1 && (named !== undefined || !fromStart || !within.some((c) => !header(c.chapter, 'FEN') && nodeAt(c.chapter, fromStart.sans))) ? own[0] : undefined;
    if (!card && own.length > 1 && !fromStart) return { ok: false, error: `several chapters play ${note.moves} from their own start (${own.map((x) => x.c.name).join('; ')}): name the chapter` };
    const asked = card ? { sans: card.sans, line: lineText(startPosition(card.c.chapter)!, card.sans) || `the start of ${card.c.name}` } : fromStart;
    if (!asked) return { ok: false, error: `a note's moves don't read as a line from the start${within.length === 1 && header(within[0]!.chapter, 'FEN') ? `, nor from the start of the chapter ${within[0]!.name} as it stands` : ''}: ${note.moves}` };
    const sans = asked.sans;
    const holding = card ? [card.c] : within;
    // A note at the move that went goes to the move that came, where that part now stands.
    const about = items.filter((i) => holding.some((c) => c.cid === i.cid) && (samePathList(ownPath(i), sans) || folded.some((f) => f.into === i && f.cid === i.cid && samePathList(f.path, sans))));
    if (about.length) {
      // The change at that move: the note is its text (the first, when a move has several changes).
      const item = about[0]!;
      if (note.text.trim()) item.text = item.text ? `${item.text}\n${note.text}` : note.text;
      if (note.first) item.first = true;
      if (note.summary?.trim()) item.summary = note.summary.trim();
      give(item, note);
      continue;
    }
    if (!sans.length) return { ok: false, error: `nothing changed at ${asked.line}: a note there needs a move` };
    // A move of a new chapter is a changed move (the batch trial-ne2-2026-12-20: notes on a new chapter read as questions and
    // could not carry a summary alone): the note makes an item of its own there, a part added, with its words and summary.
    // A move the old chapters play too (their shared first moves) stays theirs unless the note names the new chapter.
    const inNew = holding.filter((c) => newChapters.has(c.cid!) && nodeAt(c.chapter, sans));
    const inOld = holding.filter((c) => !newChapters.has(c.cid!) && nodeAt(c.chapter, sans));
    if (inNew.length === 1 && !inOld.length) {
      const c = inNew[0]!;
      const start = startPosition(c.chapter);
      const [lead, part] = start ? splitLine(start, sans, sans.length - 1) : ['', sans.join(' ')];
      const id = itemId(c.cid!, 'added', sans);
      const summary = note.summary?.trim();
      const had = items.find((i) => i.id === id);
      const item: ReviewItem = had ?? { id, cid: c.cid!, kind: 'added', at: [...sans], lead, part, detail: [`in the new chapter ${c.name}`] };
      if (note.text.trim()) item.text = item.text ? `${item.text}\n${note.text}` : note.text;
      if (summary) item.summary = summary;
      if (note.first) item.first = true;
      if (!had) items.push(item);
      give(item, note);
      chapters[c.cid!] = c.name;
      continue;
    }
    if (!note.text.trim()) return { ok: false, error: `a note with a summary and no text must be at a changed move: ${asked.line} is none` };
    const inChapters = holding.filter((c) => nodeAt(c.chapter, sans));
    if (inChapters.length !== 1) return { ok: false, error: `${inChapters.length ? 'several chapters play' : 'no chapter plays'} ${asked.line}${note.chapter ? ` (chapter ${note.chapter})` : ''}: ${inChapters.length ? 'name the chapter' : 'a question needs a move of the new version'}` };
    const c = inChapters[0]!;
    const start = startPosition(c.chapter);
    const [lead, part] = start ? splitLine(start, sans, sans.length - 1) : ['', sans.join(' ')];
    const id = itemId(c.cid!, 'question', sans);
    const same = items.find((i) => i.id === id);
    const summary = note.summary?.trim();
    if (same) {
      same.text = `${same.text ?? ''}\n${note.text}`;
      if (note.first) same.first = true;
      if (summary) same.summary = summary;
      give(same, note);
    } else {
      const asked: ReviewItem = { id, cid: c.cid!, kind: 'question', at: [...sans], lead, part, text: note.text, ...(summary ? { summary } : {}), ...(note.first ? { first: true as const } : {}) };
      items.push(asked);
      give(asked, note);
    }
    chapters[c.cid!] = c.name;
  }
  // Every item carries its level (§5.265): its position's from the notes, else its kind's; "look first" beside high, for an older app.
  for (const item of items) {
    const levels = given.get(positionKey(item));
    item.priority = levels ? highest(levels) : defaultPriority(item.kind);
    if (item.priority === 'high') item.first = true;
    else delete item.first;
  }
  return { ok: true, list: { v: REVIEW_FORMAT, sid: now.sid, name: options.name, title: options.title?.trim() || options.name, created: options.created, from: r.old, to: r.now, chapters, items: orderedByPosition(items) } };
}

/**
 * Moves read from a chapter's own start position ("6. g4 Nxg4 7. Rg1" where its FEN has White to play move 6), or a whole line
 * from move 1 that passes through it: the moves after it, spelled as the chapters spell them. `[]`: the start itself (no
 * moves, or a line from move 1 that ends there). Undefined: they do not play.
 */
export function movesFrom(start: Position | undefined, text: string): string[] | undefined {
  if (!start) return undefined;
  const tokens = text.replace(/\d+\s*\.+/g, ' ').split(/\s+/).filter(Boolean).map((t) => t.replace(/[!?]+$/, '').replace(/^0-0-0/, 'O-O-O').replace(/^0-0/, 'O-O'));
  const play = (from: Position, moves: readonly string[]): string[] | undefined => {
    const pos = from.clone();
    const out: string[] = [];
    for (const t of moves) {
      const m = parseSan(pos, t);
      if (!m) return undefined;
      out.push(makeSan(pos, m));
      pos.play(m);
    }
    return out;
  };
  // Numbered from move 1, it is a line from the start of the game: the part past the chapter's own position.
  if (/^\s*1\s*\.(?!\d)/.test(text) && !(start.fullmoves === 1)) {
    const key = positionKeyOf(start);
    const pos = Chess.default();
    for (let k = 0; ; k++) {
      if (positionKeyOf(pos) === key) return play(start, tokens.slice(k));
      const m = k < tokens.length ? parseSan(pos, tokens[k]!) : undefined;
      if (!m) return undefined;
      pos.play(m);
    }
  }
  return play(start, tokens);
}

const samePathList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * A changed move (§5.233): the diff gives the move that came (a `move` or `reply` item where the
 * first move changed, else an `added` part) at the new move, and the part that went (a `removed`
 * item) at the position before it: two positions in the panel, each wanting a summary, for one
 * decision. The removed item is folded into the item of the move that came, so the list has one
 * position there: its line and its details go into that item's details ("went: …"), and it is taken
 * out of the list. Only where the side to move is the chapter's own (our move replaced by another):
 * under a changed first move, or beside the one part added at that position. Replies taken out (often
 * into the comment before them) stay as they are, a decision of their own beside that comment, and so
 * do several parts added at one position. Returns what was folded, so a note at the move that went
 * reaches the item.
 */
function foldChangedMoves(items: ReviewItem[], now: Version, mineOf: ReadonlyMap<string, 'white' | 'black'>): { cid: string; path: string[]; into: ReviewItem }[] {
  const out: { cid: string; path: string[]; into: ReviewItem }[] = [];
  const turnAt = (cid: string, at: readonly string[]) => {
    const c = now.chapters.find((x) => x.cid === cid);
    const start = c && startPosition(c.chapter);
    if (!start) return undefined;
    const flip = at.length % 2 === 1;
    return flip ? (start.turn === 'white' ? 'black' : 'white') : start.turn;
  };
  for (const r of [...items]) {
    if (r.kind !== 'removed' || r.san === undefined) continue;
    const below = items.filter((i) => i !== r && i.cid === r.cid && i.at.length === r.at.length + 1 && r.at.every((x, k) => i.at[k] === x));
    const main = below.find((i) => i.kind === 'move' || i.kind === 'reply');
    const added = below.filter((i) => i.kind === 'added');
    const mine = mineOf.get(r.cid) ?? 'white';
    if (turnAt(r.cid, r.at) !== mine) continue;
    const into = main ?? (added.length === 1 ? added[0] : undefined);
    if (!into) continue;
    into.detail = [...(into.detail ?? []), `went: ${plain(`${r.lead} ${r.part}`.trim())}`, ...(r.detail ?? []).map((d) => `went with it: ${d}`)];
    into.went = r.san;
    items.splice(items.indexOf(r), 1);
    out.push({ cid: r.cid, path: [...r.at, r.san], into });
  }
  return out;
}

// ---- The owner's answers, read back (§5.216) ----

export interface AnsweredItem {
  item: ReviewItem;
  state: ItemState;
  answer?: Answer;
  /** The item's line in full. */
  line: string;
}
/** The items at one move, as the panel shows and counts them (§5.218). */
export interface AnsweredPosition {
  cid: string;
  at: string[];
  /** The position's own line in full. */
  line: string;
  /** What its items say together: the first of no, noted, moved, open, ok that any of them has. */
  state: ItemState;
  /** An item still waits for the owner. */
  waiting: boolean;
  /** Its priority (§5.265): the highest of its items'. */
  level: Priority;
  /** Its level is high, what §5.220 called "look first". */
  first: boolean;
  /** The note every item answered carries, when it is one note (a position answered as one). */
  note?: string;
  /** Every answered item's answer was given by this button of a list (§5.265), not position by position. */
  by?: AnswerBy;
  /** Its items; `list` names the list of one that is in another list than the position is under. */
  items: (AnsweredItem & { list?: string })[];
}
export interface AnsweredList {
  list: ReviewList;
  /** Of its positions, those the app shows under a newer list that has an item there too (`answeredEach`). */
  shownUnder?: { list: string; positions: number }[];
  /** The list's own items. */
  items: AnsweredItem[];
  counts: Record<ItemState, number>;
  /** The positions under this list: one whose items are in several lists is under the first of them (the newest), and under no other. */
  positions: AnsweredPosition[];
  positionCounts: Record<ItemState, number>;
  /** Positions with an item still not answered: the panel's "open". */
  waiting: number;
  /**
   * The positions marked "look first" (§5.220): how many, and how many of them the owner corrected
   * (a No, a note, or his own edit in the chapter) or left unanswered.
   */
  first: { positions: number; corrected: number; open: number };
  /** The positions of each level, and those still waiting (§5.265). */
  levels: LevelCounts;
  /** Positions answered OK by a list's "OK all open" or "OK all low" (§5.265), and one by one. */
  oks: Record<AnswerBy | 'one', number>;
}

const fullLine = (i: { lead: string; part: string }) => `${i.lead}${i.lead && i.part ? ' ' : ''}${i.part}`;
const noCounts = (): Record<ItemState, number> => ({ open: 0, ok: 0, no: 0, noted: 0, moved: 0 });

/** The owner's answers from every device's log, by the review card they answer, the oldest first. */
function answersByCard(files: ReadonlyMap<string, string>): Map<string, DeviceEvent[]> {
  const byCard = new Map<string, DeviceEvent[]>();
  for (const e of readProgress(files).events) {
    if (e.event?.k !== 'answer') continue;
    byCard.set(e.event.card, [...(byCard.get(e.event.card) ?? []), e]);
  }
  for (const list of byCard.values()) list.sort((a, b) => a.t - b.t || a.n - b.n);
  return byCard;
}

/**
 * Each list with the owner's answers from every device's log, and whether the chapter has moved on
 * from an item (the owner edited it there: the edit is his answer). `files` are a data repo
 * checkout's (path → text), `lists` the lists as read, in the order the app shows them
 * (`newestFirst`), `chapters` the study's chapters by id.
 */
export function answered(lists: readonly ReviewList[], files: ReadonlyMap<string, string>, chapters: ReadonlyMap<string, Chapter>, byCard: ReadonlyMap<string, DeviceEvent[]> = answersByCard(files)): AnsweredList[] {
  const stand = (list: ReviewList, item: ReviewItem) => {
    const answer = answerOf(byCard.get(reviewCard(list.sid, list.name, item.id)) ?? []);
    return { state: itemState(item, answer, chapters.get(item.cid)), ...(answer ? { answer } : {}) };
  };
  return positionsOf(lists, stand).map(({ list, positions, open, levels }) => {
    const counts = noCounts();
    const items = list.items.map((item) => {
      const s = stand(list, item);
      counts[s.state]++;
      return { item, ...s, line: fullLine(item) };
    });
    const positionCounts = noCounts();
    const placed = positions.map((p: ReviewPosition): AnsweredPosition => {
      positionCounts[p.state]++;
      const given = p.items.filter((i) => i.answer);
      const { note } = sharedAnswer(given);
      const by = given[0]?.answer?.by;
      const shared = by && given.every((i) => i.answer?.by === by) ? by : undefined;
      return {
        cid: p.cid,
        at: p.at,
        line: fullLine(p),
        state: p.state,
        waiting: p.waiting,
        level: p.level,
        first: p.first,
        ...(note ? { note } : {}),
        ...(shared ? { by: shared } : {}),
        items: p.items.map((i) => ({ item: i.item, state: i.state, ...(i.answer ? { answer: i.answer } : {}), line: fullLine(i.item), ...(i.list !== list ? { list: i.list.name } : {}) })),
      };
    });
    const marked = placed.filter((p) => p.first);
    const oks: Record<AnswerBy | 'one', number> = { 'all-open': 0, 'all-low': 0, one: 0 };
    for (const p of placed) if (p.state === 'ok') oks[p.by ?? 'one']++;
    return { list, items, counts, positions: placed, positionCounts, waiting: open, first: { positions: marked.length, corrected: marked.filter((p) => corrected(p.state)).length, open: marked.filter((p) => p.state === 'open').length }, levels, oks };
  });
}

/**
 * The one rule a session counts a list by (PLAN.md §5.310), in `review-answers`, `tally`, `status` and the ledger: each list by
 * its own items, a position being its items at one move, whatever other lists are open. The app shows a position whose
 * items are in two lists once, under the newer; counted so, a list's numbers changed with the lists beside it (swap-ne2
 * was 17 positions to `tally` beside simplify-bb4 and 22 to `review-answers --list`, and a position took the other list's
 * level). `shownUnder` says how many of its positions the app has under which newer list. `lists` newest first.
 */
export function answeredEach(lists: readonly ReviewList[], files: ReadonlyMap<string, string>, chapters: ReadonlyMap<string, Chapter>): AnsweredList[] {
  const byCard = answersByCard(files);
  const newest = new Map<string, string>();
  return lists.map((list) => {
    const own = answered([list], files, chapters, byCard)[0]!;
    const under = new Map<string, number>();
    for (const p of own.positions) {
      const key = positionKey(p);
      const at = newest.get(key);
      if (at === undefined) newest.set(key, list.name);
      else under.set(at, (under.get(at) ?? 0) + 1);
    }
    return { ...own, ...(under.size ? { shownUnder: [...under].map(([name, positions]) => ({ list: name, positions })) } : {}) };
  });
}

/** "5 of them shown in the app under simplify-bb4", or '' when every position is under its own list. */
export const shownUnderWords = (l: Pick<AnsweredList, 'shownUnder'>): string => (l.shownUnder?.length ? `${l.shownUnder.map((u) => `${u.positions} of them shown in the app under ${u.list}`).join(', ')} (a newer list with an item there: counted in each)` : '');

/** A position the owner did not simply accept: a No, a note, or his own edit of it in the chapter. */
export const corrected = (state: ItemState): boolean => state === 'no' || state === 'noted' || state === 'moved';

const STATE_WORDS: Record<ItemState, string> = { open: 'not answered', ok: 'OK', no: 'No', noted: 'a note', moved: 'changed in the chapter since' };

/** An OK given by a list's button (§5.265), said after the position's line. */
const byWords = (p: AnsweredPosition) => (p.state === 'ok' && p.by ? ` (by "${p.by === 'all-low' ? 'OK all low' : 'OK all open'}")` : '');

/** The answers by position (§5.218): what needs the session first, a position's items under it when it has several; each with its level (§5.265); `now`: a line under each, where it stands now (audit/holders.ts, §5.310). */
export function answersMarkdown(lists: readonly AnsweredList[], now?: (l: AnsweredList, p: AnsweredPosition) => string): string {
  const out: string[] = ['# Review answers', ''];
  if (!lists.length) out.push('No review list for this study.', '');
  const plurals = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  for (const l of lists) {
    const c = l.positionCounts;
    const shown = l.positions.reduce((n, p) => n + p.items.length, 0);
    const partly = l.waiting - c.open;
    out.push(
      `## ${esc(l.list.title)} (${l.list.name})`,
      '',
      `${plurals(l.positions.length, 'position')} (${plurals(shown, 'item')}): ${c.ok} OK, ${c.no} No, ${c.noted} with a note only, ${c.moved} changed in the chapter since, ${c.open} not answered.${partly > 0 ? ` ${plurals(partly, 'more position')} answered in part: ${plurals(l.waiting, 'position')} still open in the app.` : ''}${l.shownUnder?.length ? ` ${shownUnderWords(l)}.` : ''}`,
      '',
    );
    out.push(`By priority: ${PRIORITIES.filter((v) => l.levels[v].positions).map((v) => `${l.levels[v].positions} ${v} (${l.levels[v].open} open)`).join(', ') || 'none'}.`, '');
    if (l.first.positions) out.push(`High ("look first"): ${plurals(l.first.positions, 'position')}, ${l.first.corrected} of them corrected (a No, a note or his own edit)${l.first.open ? `, ${l.first.open} not answered` : ''}.`, '');
    if (l.oks['all-open'] || l.oks['all-low']) out.push(`OK given position by position: ${l.oks.one}; by "OK all low": ${l.oks['all-low']}; by "OK all open": ${l.oks['all-open']} (marked below).`, '');
    for (const state of ['no', 'noted', 'moved', 'open', 'ok'] as const) {
      const of = l.positions.filter((p) => p.state === state);
      if (!of.length) continue;
      out.push(`### ${STATE_WORDS[state][0]!.toUpperCase()}${STATE_WORDS[state].slice(1)} (${of.length})`, '');
      for (const p of of) {
        const chapter = esc(l.list.chapters[p.cid] ?? p.cid);
        const one = p.items.length === 1 ? p.items[0]! : undefined;
        if (one) {
          out.push(`- [${p.level}] ${chapter}, ${one.item.kind}: ${one.line}${byWords(p)}`);
          if (one.answer?.note) out.push(...quote('note', [one.answer.note]));
          if (now) out.push(`  - ${esc(now(l, p))}`);
          continue;
        }
        out.push(`- [${p.level}] ${chapter}: ${p.line}${byWords(p)}`);
        // Each item's own word where they differ; one note given to the position is said once.
        const same = p.items.every((i) => i.state === p.state);
        for (const i of p.items) {
          const what = i.item.kind === 'removed' || i.item.kind === 'added' ? `: ${i.item.part}` : '';
          out.push(`  - ${i.item.kind}${what}${same ? '' : `, ${STATE_WORDS[i.state]}`}${i.list ? ` (list ${i.list})` : ''}`);
          if (i.answer?.note && i.answer.note !== p.note) out.push(...quote('note', [i.answer.note], '    '));
        }
        if (p.note) out.push(...quote('note', [p.note]));
        if (now) out.push(`  - ${esc(now(l, p))}`);
      }
      out.push('');
    }
  }
  return out.join('\n').replace(/\n+$/, '\n');
}
