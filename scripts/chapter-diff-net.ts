// The net change list (PLAN.md §5.224): what still waits for the owner between two commits of one
// data repo checkout, when many commits lie between them, the sessions' and his own device's
// interleaved. Two things are left out of chapter-diff.ts's list, and said, never dropped silently:
//
// - his own: the last commit between the two sides that changed the thing an item is about was not
//   a session's (`isSessionCommit`, the audit's own test). An edit of his is his answer, as the
//   panel's "Changed since" has it; an edit of his that a session changed again is listed.
//   A move a session's commit brought is his too where `audit.ts moves` and `cost` read it as his (audit/whose.ts,
//   §5.310): copied from a chapter where he made it (audit.json's `copied`), in his original file, a decision of his. A part
//   is his only when every move of it is; one that is partly his stays listed, and what of it is his is said.
// - answered: his latest answer to an item of the same chapter, kind and path, in any list of the
//   study that is or was in the repo (a removed list read from the commit before its removal), is
//   OK, and what that list said of the chapter as it then stood still holds now (`stillShown`: a
//   comment's text, a part's lines, the move first, arrows, glyphs and order as they are now; not
//   the "was:" text or what it said of the old side). A No, or a note alone, never leaves an item out.
//
// And `--line`: only the items at or below a line (or any of several), so a list can cover one
// subtree, or a few of its branches.
//
// The rules (`netFilter`, `onLine`) read the history through `NetSources`; `gitSources` gives them
// a checkout's, read with git and never written.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseChapterFile } from '../src/core/pgn/parse.ts';
import { readProgress } from '../src/core/progress/files.ts';
import type { DeviceEvent } from '../src/core/progress/replay.ts';
import { countChanges } from '../src/core/study/diff.ts';
import { header, type Chapter, type NodeData, type Shape } from '../src/core/study/model.ts';
import { answerOf, movedOn, parseReviewList, positionKey, reviewCard, type Answer, type ReviewItem, type ReviewList } from '../src/core/study/reviewList.ts';
import { lineText } from '../src/core/study/search.ts';
import { nodeAt, startPosition, type Path } from '../src/core/study/tree.ts';
import { isSessionCommit } from './audit/ops.ts';
import { reviewList, type ChapterReport, type Item, type Report, type Version } from './chapter-diff-lib.ts';
import { git } from './data-repo.ts';
import { readTree } from './read-tree.ts';

export interface NetCommit {
  hash: string;
  subject: string;
  body: string;
  author: string;
  /** Its parents' hashes (two for a merge). */
  parents: string[];
}

/** A chapter's history between the two sides. */
export interface ChapterHistory {
  /** The commits after the old side, up to the new one, that touched the chapter's file: newest first. */
  commits: NetCommit[];
  /** The chapter at a revision; undefined where its file isn't there. */
  at(rev: string): Chapter | undefined;
  /** The new side's last commit. */
  head: string;
  /** The chapter as the new side has it. */
  final: Chapter | undefined;
  /** The new side is the checkout's own files and they differ from its last commit: work not committed yet, a session's own. */
  uncommitted: boolean;
}

/** A list of the study as it is now or was before its removal. */
export interface PastList {
  list: ReviewList;
  /** "in the repo", "removed in 04e139e". */
  where: string;
}

export interface NetSources {
  history(cid: string): ChapterHistory;
  /** Every list of the study that is or was in the repo, one version a name: the newest. */
  lists: PastList[];
  /** The device logs' answer events. */
  events: DeviceEvent[];
  /** Whose a move of a chapter is on the new side, as `audit.ts moves` reads it (whose.ts): `his` in words, absent for a session's. */
  whose?(cid: string): ((path: Path) => { his?: string }) | undefined;
}

/** A part that stays listed though some of its moves are his (§5.310): of our side's moves, how many are his, and the lines of those a session made. */
export interface PartlyHis {
  chapter: string;
  cid?: string;
  line: string;
  his: number;
  ours: number;
  /** How the first of his reads. */
  how: string;
  sessions: string[];
}

/** An item left out, and why. */
export interface LeftOut {
  reason: 'his' | 'answered';
  chapter: string;
  cid?: string;
  /** The item's kind as the review list has it (`move`, `comment`, …), `header`, or `chapter` for a new chapter. */
  kind: string;
  /** The line to the move the item is about, in full from move 1 ("the start" at the root). */
  line: string;
  /** What the item is: its part, for a part added or removed. */
  part?: string;
  /** His own: the commit that last changed it. */
  commit?: { hash: string; subject: string };
  /** His own though a session's commit brought it (§5.310): how `audit.ts moves` reads its first move. */
  whose?: string;
  /** Answered: the list, where it was read, and when he answered. */
  list?: string;
  where?: string;
  answered?: string;
  /** The note he gave with his OK: words for the session, said with the item left out. */
  note?: string;
  /** The position it is at (§5.218), for counting. */
  position: string;
}

export interface NetResult {
  report: Report;
  left: LeftOut[];
  /** Listed parts with moves of his in them. */
  partly: PartlyHis[];
  /** What remains, as the review list counts it. */
  kept: { items: number; positions: number };
}

const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
const shapeKey = (s: Shape) => `${s.brush}${s.orig}${s.dest ?? ''}`;

/** The move an item is about, as a path: a part's first move, the move now first at a position, or the move whose comment, arrows, glyphs or order changed. */
function ownPath(i: Item): Path | undefined {
  const ch = i.change;
  if (ch.kind === 'header') return undefined;
  if (ch.kind === 'main') return [...ch.path, ch.to];
  return ch.path;
}

/**
 * What an item is about, read from a version of its chapter, so two versions with the same value
 * agree on it: for a part or a changed first move, whether that move stands at its path and which
 * move is first there; for the rest, the move's comment, arrows, glyphs or side lines' order.
 */
export function probe(i: Item, wraps = false): (c: Chapter | undefined) => string {
  const ch = i.change;
  const at = (path: Path, read: (n: NodeData & { children: { san: string }[] }) => string) => (c: Chapter | undefined) => {
    const n = c && nodeAt(c, path);
    return n ? read(n) : '\u0000';
  };
  if (ch.kind === 'header') return (c) => (c ? (header(c, ch.name) ?? '\u0000') : '\u0000');
  if (ch.kind === 'added' || ch.kind === 'removed' || ch.kind === 'main') {
    const path = ch.kind === 'main' ? [...ch.path, ch.to] : ch.path;
    return (c) => {
      if (!c) return '\u0000';
      return `${nodeAt(c, path) ? '+' : '-'}|${nodeAt(c, path.slice(0, -1))?.children[0]?.san ?? ''}`;
    };
  }
  if (ch.kind === 'comment') return at(ch.path, (n) => [...n.startingComments, ...n.comments].map((t) => (wraps ? t : flat(t))).join('\n'));
  if (ch.kind === 'shapes') return at(ch.path, (n) => n.shapes.map(shapeKey).sort().join(' '));
  if (ch.kind === 'glyphs') return at(ch.path, (n) => [...n.nags].sort((a, b) => a - b).join(' '));
  return at(ch.path, (n) => n.children.map((c) => c.san).join(' '));
}

/**
 * Who last changed what `value` reads: the newest commit between the sides whose value differs from
 * every parent's (a merge that took one side's value didn't change it), preferring one that left it
 * as the new side has it. `session` for work not committed yet. Undefined when none is found: the
 * item stays.
 */
export function lastChange(h: ChapterHistory, value: (c: Chapter | undefined) => string): { session: boolean; commit?: NetCommit } | undefined {
  const final = value(h.final);
  if (h.uncommitted && value(h.at(h.head)) !== final) return { session: true };
  let fallback: NetCommit | undefined;
  for (const c of h.commits) {
    const v = value(h.at(c.hash));
    if (c.parents.some((p) => value(h.at(p)) === v)) continue;
    if (v === final) return { session: isSessionCommit(c), commit: c };
    fallback ??= c;
  }
  return fallback ? { session: isSessionCommit(fallback), commit: fallback } : undefined;
}

/**
 * Who moved a chapter on from a list's item (§5.227), so the item no longer describes it (the
 * panel's "changed in the chapter since", `movedOn`): the last commit after the list was written
 * that made it so, by `lastChange` and the audit's own test, `isSessionCommit`. `h` is the
 * chapter's history from the commit that last wrote the list. `unknown` when no commit in that
 * history did (the list not committed, or the history not at hand).
 */
export function movedBy(h: ChapterHistory, item: ReviewItem): 'session' | 'his' | 'unknown' {
  const by = lastChange(h, (c) => (movedOn(item, c) ? 'moved' : 'stands'));
  return by === undefined ? 'unknown' : by.session ? 'session' : 'his';
}

/** An item of the report as the review list writes it (the list's own rules, one item at a time); undefined for a header. */
function asReviewItem(r: Report, c: ChapterReport, i: Item | undefined, now: Version): ReviewItem | undefined {
  const made = reviewList({ ...r, chapters: [{ ...c, items: i ? [i] : [] }] }, now, { name: 'net', created: '' });
  return made.ok ? made.list.items[0] : undefined;
}

const LETTER: Record<Shape['brush'], string> = { green: 'G', red: 'R', blue: 'B', yellow: 'Y' };
const entries = (i: ReviewItem, head: string) => (i.detail ?? []).filter((d) => d.startsWith(head)).map((d) => d.slice(head.length));
const after = (d: string | undefined) => (d === undefined ? undefined : d.slice(d.lastIndexOf(' → ') + 3));

/**
 * Whether what an answered item said of the chapter as it then stood still holds of the chapter
 * now: an OK accepts that state, not the old side the list was made from. A comment's text now; a
 * part's moves and its other lines; the move first now (an item's id already holds it); arrows,
 * glyphs and order as they are now. Its "was:" text, or a remark about the old side ("the old move
 * is gone" against "stays as a side line"), is no difference.
 */
export function stillShown(past: ReviewItem, current: ReviewItem, chapter: Chapter | undefined): boolean {
  if (past.kind !== current.kind) return false;
  const node = chapter && nodeAt(chapter, past.at);
  switch (past.kind) {
    case 'move':
    case 'reply':
      return past.san === current.san;
    case 'added':
    case 'removed':
      return past.part === current.part && JSON.stringify(entries(past, 'also: ')) === JSON.stringify(entries(current, 'also: '));
    case 'comment': {
      if (!node) return false;
      const text = flat([...node.startingComments, ...node.comments].join('\n'));
      const now = entries(past, 'now: ')[0];
      if (now !== undefined) return flat(now === '(none)' ? '' : now) === text;
      const added = entries(past, 'added after the old text: ')[0];
      return added !== undefined && text.endsWith(flat(added));
    }
    case 'arrows': {
      if (!node) return false;
      const have = new Set(node.shapes.map((sh) => `${LETTER[sh.brush]}${sh.orig}${sh.dest ?? ''}`));
      const words = past.detail?.[0] ?? '';
      const listed = (word: string) => (new RegExp(`${word} ([^,]+)`).exec(words)?.[1] ?? '').split(' ').filter(Boolean);
      return listed('added').every((x) => have.has(x)) && !listed('removed').some((x) => have.has(x));
    }
    case 'glyphs':
    case 'order':
      return after(past.detail?.[0]) === after(current.detail?.[0]);
    default:
      return false;
  }
}

/**
 * His latest answers to an item with this one's id (chapter, kind, path) in any list, with the item
 * each answered and its list: several when they came at one moment (a position whose items are in
 * two lists is answered once, an event an item).
 */
function latestAnswers(sid: string, id: string, lists: readonly PastList[], byCard: ReadonlyMap<string, DeviceEvent[]>): { answer: Answer; item: ReviewItem; list: PastList }[] {
  let best: { answer: Answer; item: ReviewItem; list: PastList }[] = [];
  for (const l of lists) {
    const item = l.list.items.find((x) => x.id === id);
    if (!item) continue;
    const answer = answerOf(byCard.get(reviewCard(sid, l.list.name, id)) ?? []);
    if (!answer) continue;
    const t = best[0]?.answer.t;
    if (t === undefined || answer.t > t) best = [{ answer, item, list: l }];
    else if (answer.t === t) best.push({ answer, item, list: l });
  }
  return best;
}

/**
 * The moves an item brings, on the new side: an added part's, each once, or the move now first at a position. Undefined for any
 * other item, and for one whose move stood in the chapter before the commit that last changed it (a session that
 * makes a side line of his the first move brings no move: the change is the session's).
 */
function broughtBy(i: Item, h: ChapterHistory, last: ReturnType<typeof lastChange>): Path[] | undefined {
  const ch = i.change;
  if ((ch.kind !== 'added' && ch.kind !== 'main') || !last || !h.final) return undefined;
  const path = ownPath(i)!;
  const before = last.commit ? last.commit.parents : [h.head];
  if (before.some((p) => {
    const was = h.at(p);
    return was !== undefined && nodeAt(was, path) !== undefined;
  })) return undefined;
  if (ch.kind === 'main') return [path];
  const top = nodeAt(h.final, path);
  if (!top) return undefined;
  const out: Path[] = [];
  const walk = (n: { children: { san: string; children: unknown[] }[] }, at: Path) => {
    out.push(at);
    for (const c of n.children) walk(c as Parameters<typeof walk>[0], [...at, c.san]);
  };
  walk(top, path);
  return out;
}

/** The line to a path, in full from move 1. */
function lineTo(chapter: Chapter | undefined, path: Path): string {
  if (!path.length) return 'the start';
  const start = chapter && startPosition(chapter);
  return start ? lineText(start, path) : path.join(' ');
}

/**
 * The report without what the owner has settled: his own edits, and what he answered OK as it
 * still stands. Every item it leaves out is in `left`, with its reason.
 */
export function netFilter(r: Report, old: Version, now: Version, sources: NetSources, options: { wraps?: boolean } = {}): NetResult {
  const sid = now.sid;
  if (sid === undefined) throw new Error('the net list is for a study in a data repo');
  const byCard = new Map<string, DeviceEvent[]>();
  for (const e of sources.events) {
    if (e.event?.k !== 'answer') continue;
    byCard.set(e.event.card, [...(byCard.get(e.event.card) ?? []), e]);
  }
  for (const list of byCard.values()) list.sort((a, b) => a.t - b.t || a.n - b.n);
  const chapterOf = (v: Version, cid: string | undefined) => v.chapters.find((c) => c.cid === cid)?.chapter;

  const left: LeftOut[] = [];
  const partly: PartlyHis[] = [];
  const keptPositions = new Set<string>();
  let keptItems = 0;
  const chapters: ChapterReport[] = [];
  for (const c of r.chapters) {
    // A chapter gone has no id on the new side, and no item in a list.
    if (c.cid === undefined || c.state === 'same' || c.state === 'gone') {
      chapters.push(c);
      continue;
    }
    const h = sources.history(c.cid);
    // Why an item (or a new or gone chapter) is left out; undefined: it stays.
    let whose: ReturnType<NonNullable<NetSources['whose']>>;
    const verdict = (value: (ch: Chapter | undefined) => string, item: ReviewItem | undefined, i?: Item): Pick<LeftOut, 'reason' | 'commit' | 'whose' | 'list' | 'where' | 'answered' | 'note'> | undefined => {
      const last = lastChange(h, value);
      const by = last?.commit ? { commit: { hash: last.commit.hash, subject: last.commit.subject } } : {};
      if (last && !last.session) return { reason: 'his', ...by };
      const moves = i && broughtBy(i, h, last);
      if (moves && (whose ??= sources.whose?.(c.cid!))) {
        const read = moves.map((path) => ({ path, his: whose!(path).his }));
        const first = read.find((m) => m.his !== undefined);
        if (first && read.every((m) => m.his !== undefined)) return { reason: 'his', ...by, whose: first.his! };
        // Ours: the moves at the plies of the side the chapter trains.
        const start = h.final && startPosition(h.final);
        const ours = read.filter((m) => (start?.turn === 'black' ? m.path.length % 2 === 0 : m.path.length % 2 === 1) === ((c.mine ?? 'white') === 'white'));
        const mine = ours.filter((m) => m.his !== undefined);
        if (mine.length) partly.push({ chapter: c.name, cid: c.cid!, line: lineTo(h.final, moves[0]!), his: mine.length, ours: ours.length, how: mine[0]!.his!, sessions: ours.filter((m) => m.his === undefined).map((m) => lineTo(h.final, m.path)) });
      }
      if (!item) return undefined;
      // Every answer of the latest moment an OK, and what each accepted still so.
      const got = latestAnswers(sid, item.id, sources.lists, byCard);
      if (!got.length || !got.every((g) => g.answer.a === 'ok' && stillShown(g.item, item, chapterOf(now, c.cid)))) return undefined;
      const g = got[0]!;
      const note = got.map((x) => x.answer.note).find(Boolean);
      return { reason: 'answered', list: got.map((x) => x.list.list.name).join(', '), where: got.map((x) => x.list.where).join(', '), answered: new Date(g.answer.t).toISOString(), ...(note ? { note } : {}) };
    };
    if (c.state === 'new') {
      const item = asReviewItem(r, c, undefined, now);
      const why = verdict((ch) => (ch ? '+' : '-'), item);
      if (why) left.push({ ...why, chapter: c.name, cid: c.cid, kind: 'chapter', line: 'a new chapter', position: `${c.cid}|` });
      else {
        chapters.push(c);
        if (item) (keptItems++, keptPositions.add(positionKey(item)));
      }
      continue;
    }
    const items: Item[] = [];
    for (const i of c.items) {
      const item = asReviewItem(r, c, i, now);
      const why = verdict(probe(i, options.wraps), item, i);
      if (!why) {
        items.push(i);
        if (item) (keptItems++, keptPositions.add(positionKey(item)));
        continue;
      }
      const path = ownPath(i) ?? [];
      const ch = i.change;
      const part = ch.kind === 'added' || ch.kind === 'removed' ? `${ch.moves} move${ch.moves === 1 ? '' : 's'}${ch.lines.length > 1 ? `, ${ch.lines.length} lines` : ''}` : undefined;
      left.push({
        ...why,
        chapter: c.name,
        cid: c.cid,
        kind: item?.kind ?? i.kind,
        line: ch.kind === 'header' ? ch.name : lineTo(ch.kind === 'removed' ? chapterOf(old, c.cid) : chapterOf(now, c.cid), path),
        ...(part ? { part } : {}),
        position: item ? positionKey(item) : `${c.cid}|header`,
      });
    }
    chapters.push({ ...c, items, counts: countChanges({ changes: items.map((i) => i.change), start: undefined, mine: c.mine ?? 'white' }) });
  }
  return { report: { ...r, chapters }, left, partly, kept: { items: keptItems, positions: keptPositions.size } };
}

/**
 * The items at or below any of the lines (each its SANs from the start): a part whose first move is
 * there, a move now first there, a comment, arrows, glyphs or order of a move there. Headers and
 * chapters new or gone are no line's, and a chapter with nothing left on the lines is dropped; the
 * open questions (`--mark`) on the lines stay. An item on two of the lines (one below the other) is
 * listed once.
 */
export function onLine(r: Report, now: Version, lines: readonly (readonly string[])[]): Report {
  const below = (path: Path | undefined) => path !== undefined && lines.some((sans) => path.length >= sans.length && sans.every((s, k) => path[k] === s));
  const chapters: ChapterReport[] = [];
  for (const c of r.chapters) {
    if (c.state !== 'changed' && c.state !== 'same') continue;
    const items = c.items.filter((i) => below(ownPath(i)));
    const chapter = now.chapters.find((v) => v.cid === c.cid || (c.cid === undefined && v.name === c.name))?.chapter;
    const texts = lines.map((sans) => lineTo(chapter, [...sans]));
    const marked = c.marked.filter((m) => texts.some((text) => m.line === text || m.line.startsWith(`${text} `)));
    if (!items.length && !marked.length) continue;
    chapters.push({ ...c, state: items.length ? 'changed' : 'same', items, marked, counts: countChanges({ changes: items.map((i) => i.change), start: undefined, mine: c.mine ?? 'white' }) });
  }
  return { ...r, chapters };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const esc = (s: string) => s.replace(/([\\`*_[\]<>#|~])/g, '\\$1');

/** What the net list left out, by reason, each with its line in full: printed after the list. */
export function leftMarkdown(net: NetResult): string {
  const his = net.left.filter((l) => l.reason === 'his');
  const ok = net.left.filter((l) => l.reason === 'answered');
  const positions = (ls: readonly LeftOut[]) => new Set(ls.map((l) => l.position)).size;
  const out = [
    '## Left out (net)',
    '',
    `Listed: ${plural(net.kept.items, 'item')} at ${plural(net.kept.positions, 'position')}. Left out: ${plural(his.length, 'item')} at ${plural(positions(his), 'position')} as his own edits, ${plural(ok.length, 'item')} at ${plural(positions(ok), 'position')} answered OK and still as he accepted it.`,
    '',
  ];
  const item = (l: LeftOut) => `- ${esc(l.chapter)}, ${l.kind}: ${esc(l.line)}${l.part ? ` (${l.part})` : ''}`;
  if (his.length) {
    out.push(`### His own: the last change to it was his (${his.length})`, '');
    for (const l of his) out.push(`${item(l)}${l.commit ? ` · ${l.commit.hash.slice(0, 7)} "${esc(l.commit.subject)}"` : ''}${l.whose ? ` · brought by a session, his all the same: ${esc(l.whose)}` : ''}`);
    out.push('');
  }
  if (net.partly.length) {
    out.push(`### Listed, with moves of his in it (${net.partly.length})`, '');
    for (const p of net.partly) out.push(`- ${esc(p.chapter)}: ${esc(p.line)}: ${p.his} of its ${p.ours} moves of ours are his (the first: ${esc(p.how)}); a session's (${p.sessions.length}): ${p.sessions.map(esc).join('; ')}`);
    out.push('');
  }
  if (ok.length) {
    out.push(`### Answered OK, and still as he accepted it (${ok.length})`, '');
    for (const l of ok) {
      out.push(`${item(l)} · OK in ${l.list} (${l.where}), ${l.answered?.slice(0, 10)}`);
      if (l.note) out.push(`  - his note with the OK: ${esc(l.note)}`);
    }
    out.push('');
  }
  return out.join('\n');
}

// ---- A checkout's history, read with git ----

const pathOf = (sid: string, cid: string) => `studies/${sid}/${cid}.pgn`;

function show(dir: string, rev: string, path: string): string | undefined {
  try {
    return git(dir, 'show', `${rev}:${path}`);
  } catch {
    return undefined;
  }
}

/** Every file under a folder at a revision, by path: one `git cat-file --batch` for all of them. */
function filesAt(dir: string, rev: string, folder: string): Map<string, string> {
  const files = new Map<string, string>();
  const listed = git(dir, 'ls-tree', '-r', rev, '--', folder).split('\n').filter(Boolean);
  const blobs = listed.map((l) => /^\d+ blob ([0-9a-f]+)\t(.+)$/.exec(l)).filter((m): m is RegExpExecArray => m !== null);
  if (!blobs.length) return files;
  const out = execFileSync('git', ['-C', dir, 'cat-file', '--batch'], { input: blobs.map((m) => m[1]).join('\n') + '\n', maxBuffer: 1 << 30 });
  let at = 0;
  for (const m of blobs) {
    const eol = out.indexOf(10, at);
    const size = Number(out.subarray(at, eol).toString().split(' ')[2]);
    files.set(m[2]!, out.subarray(eol + 1, eol + 1 + size).toString('utf8'));
    at = eol + 1 + size + 1;
  }
  return files;
}

/**
 * The sources of a net list from a checkout: `from` the old side's revision, `to` the new side's
 * (undefined: the checkout as it is, its uncommitted work a session's own). Reads with git, writes
 * nothing.
 */
export function gitSources(dir: string, from: string, to: string | undefined, sid: string): NetSources {
  const head = to ?? 'HEAD';
  const parsed = new Map<string, Chapter | undefined>();
  const read = (text: string | undefined, cid: string) => {
    if (text === undefined) return undefined;
    const p = parseChapterFile(text, cid);
    return p.ok ? p.chapter : undefined;
  };
  const history = (cid: string): ChapterHistory => {
    const path = pathOf(sid, cid);
    const log = git(dir, 'log', '--topo-order', '--format=%x01%H%x00%P%x00%an%x00%s%x00%b', `${from}..${head}`, '--', path);
    const commits = log
      .split('\x01')
      .filter(Boolean)
      .map((rec) => {
        const [hash, parents, author, subject, body] = rec.split('\x00');
        return { hash: hash!.trim(), parents: (parents ?? '').split(' ').filter(Boolean), author: (author ?? '').trim(), subject: subject ?? '', body: body ?? '' };
      });
    const at = (rev: string) => {
      const key = `${rev}:${cid}`;
      if (!parsed.has(key)) parsed.set(key, read(show(dir, rev, path), cid));
      return parsed.get(key);
    };
    const own = to === undefined && existsSync(join(dir, path)) ? readFileSync(join(dir, path), 'utf8') : undefined;
    const uncommitted = to === undefined && own !== show(dir, head, path);
    return { commits, at, head, final: to === undefined ? read(own, cid) : at(to), uncommitted };
  };

  const folder = `review/${sid}`;
  const lists: PastList[] = [];
  const seen = new Set<string>();
  const take = (text: string | undefined, where: string) => {
    if (text === undefined) return;
    const r = parseReviewList(text);
    if (!r.ok || r.list.sid !== sid || seen.has(r.list.name)) return;
    seen.add(r.list.name);
    lists.push({ list: r.list, where });
  };
  const present = to === undefined ? (existsSync(join(dir, folder)) ? readdirSync(join(dir, folder)).map((f) => `${folder}/${f}`) : []) : git(dir, 'ls-tree', '--name-only', head, '--', `${folder}/`).split('\n').filter(Boolean);
  for (const p of present.filter((p) => p.endsWith('.json'))) take(to === undefined ? readFileSync(join(dir, p), 'utf8') : show(dir, head, p), 'in the repo');
  // Removed lists, the newest removal first: each as it stood in the commit before.
  const removed = git(dir, 'log', '--diff-filter=D', '--format=%x01%H', '--name-only', head, '--', `${folder}/`);
  for (const rec of removed.split('\x01').filter(Boolean)) {
    const [hash, ...paths] = rec.split('\n').map((s) => s.trim()).filter(Boolean);
    for (const p of paths.filter((p) => p.endsWith('.json'))) take(show(dir, `${hash}^`, p), `removed in ${hash!.slice(0, 7)}`);
  }

  const progress = to === undefined ? (existsSync(join(dir, 'progress')) ? readTree(dir, 'progress') : new Map<string, string>()) : filesAt(dir, head, 'progress');
  return { history, lists, events: readProgress(progress).events };
}
