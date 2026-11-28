// A position's summary in the Review panel (PLAN.md §5.222): one or two sentences that say what
// changed at a move, shown before everything else the entry holds. It tells the state as it stands,
// read against the chapter, across every list that has items at the position: a reply an older
// list took out and a newer one put back is "drilled again", not "removed". A summary the session
// wrote (an item's `summary`) wins over the computed one. Pure: the lists' items and the chapter.
import type { Position } from 'chessops/chess';
import { parseCommentLines, playedLines } from '../repertoire/lines.ts';
import type { Chapter } from './model.ts';
import { positionHead, type ReviewItem, type ReviewList } from './reviewList.ts';
import { lineText } from './search.ts';
import { nodeAt, positionAt, samePath } from './tree.ts';

/** An item with the list it is in. */
export interface SummaryEntry {
  item: ReviewItem;
  list: ReviewList;
}

export interface PositionSummary {
  /** The sentences; '' when the position holds nothing but questions (their own words are shown). */
  text: string;
  /** The session wrote it; otherwise it is computed from the items and the chapter. */
  own: boolean;
}

const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
/** A move without its check mark and glyphs, for a comment's text against a SAN. */
const bare = (san: string) => san.replace(/[+#!?]+$/, '');
/** "A", "A and B", "A, B and C". */
const joined = (xs: readonly string[]) => (xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** An item's change with its move number: "h6 9. Bxf6" after a lead that ends "8. b4" is "8... h6 9. Bxf6". */
export function numbered(lead: string, part: string): string {
  if (!part || /^\d+\./.test(part)) return part;
  const last = [...lead.matchAll(/(\d+)\.(?:\.\.)?(?=\s)/g)].at(-1);
  return last ? `${last[1]}... ${part}` : part;
}

/** The moves of a line written as text, each with its number: "1. e4 c5 2. Nf3" is "1. e4", "1... c5", "2. Nf3". */
function movesOf(line: string): { san: string; label: string }[] {
  const out: { san: string; label: string }[] = [];
  let n = '';
  let black = false;
  let fresh = false;
  for (const token of line.split(/\s+/).filter(Boolean)) {
    const num = /^(\d+)\.(\.\.)?$/.exec(token);
    if (num) {
      n = num[1]!;
      black = num[2] !== undefined;
      fresh = true;
      continue;
    }
    // A move with no number before it is Black's, after White's.
    const blacks = fresh ? black : true;
    out.push({ san: token, label: n ? `${n}${blacks ? '...' : '.'} ${token}` : token });
    fresh = false;
  }
  return out;
}

/** A line of a comment that answers the commented move: its first move, its moves, and as text. */
interface ReplyLine {
  san: string;
  sans: string[];
  label: string;
}

/** The lines of a comment that start at the commented move's position (the opponent's replies there), branches apart. */
function replyLines(text: string, after: Position | undefined, before: Position | undefined): ReplyLine[] {
  if (!after || !text) return [];
  return playedLines(text, after, before)
    .filter((l) => l.placed && !l.parent && l.sans.length > 0 && l.line.number === after.fullmoves && l.line.turn === after.turn)
    .map((l) => ({ san: l.sans[0]!, sans: l.sans, label: lineText(after, l.sans) }));
}

/** Whether a comment's text holds a line that starts with a move, read by the text alone. */
const holdsLine = (text: string, san: string) => parseCommentLines(text).some((l) => !l.parent && l.moves[0] !== undefined && bare(l.moves[0].san) === bare(san));

/** A comment's words without its lines. */
function prose(text: string): string {
  let out = text;
  for (const l of parseCommentLines(text).filter((x) => !x.parent).reverse()) out = out.slice(0, l.from) + ' ' + out.slice(l.to);
  return flat(out);
}

/** What a comment item says: the text before, the text now, or what was added after the old text. */
function commentOf(item: ReviewItem): { was?: string; now?: string; added?: string } {
  const take = (label: string) => item.detail?.find((d) => d.startsWith(label))?.slice(label.length);
  const was = take('was: ');
  const now = take('now: ');
  const added = take('added after the old text: ');
  return { ...(was !== undefined ? { was } : {}), ...(now !== undefined && now !== '(none)' ? { now } : {}), ...(added !== undefined ? { added } : {}) };
}

/** Every text a comment item carries, for "did a list write this line into the comment". */
const commentTexts = (item: ReviewItem) => Object.values(commentOf(item));

/**
 * What changed at a position, as it stands. `items` are the position's (one chapter, one move),
 * `chapter` theirs as the page has it (undefined: gone, or not read), `lists` every list of the
 * study in the order shown, the newest first.
 */
export function positionSummary(items: readonly SummaryEntry[], chapter: Chapter | undefined, lists: readonly ReviewList[]): PositionSummary {
  const age = (l: ReviewList) => {
    const i = lists.indexOf(l);
    return i < 0 ? lists.length : i;
  };
  const byAge = [...items].sort((a, b) => age(a.list) - age(b.list));
  const newest = byAge[0]?.list;
  // The session's own summary, when the newest list at this position has one: an older list's was
  // written before the newer list changed the position again.
  const own = byAge.find((e) => e.list === newest && e.item.summary)?.item.summary;
  if (own) return { text: own, own: true };

  const changes = byAge.filter((e) => e.item.kind !== 'question');
  const first = changes[0];
  if (!first) return { text: '', own: false };
  const { cid, at } = first.item;
  const head = positionHead(changes.map((e) => e.item));
  const node = chapter && nodeAt(chapter, at);
  if (!node) return { text: `${numbered(head.lead, head.part) || 'This position'} is no longer in the chapter.`, own: false };
  const after = positionAt(chapter, at);
  const before = at.length ? positionAt(chapter, at.slice(0, -1)) : undefined;
  const comment = [...node.startingComments, ...node.comments].join('\n').trim();
  const lines = replyLines(comment, after, before);
  /** "an earlier list" when a newer one has items here too; the list the position is under otherwise. */
  const which = (l: ReviewList) => (l === newest ? 'this list' : 'an earlier list');
  /** The chapter's own line from a reply, as many moves as `count`. */
  const drilledLine = (san: string, count: number, fallback: string) => {
    const sans: string[] = [];
    for (let n = node.children.find((c) => c.san === san); n && sans.length < Math.max(1, count); n = n.children[0]) sans.push(n.san);
    return after && sans.length ? lineText(after, sans) : fallback;
  };
  const out: string[] = [];

  // My move, then the opponent's main reply.
  for (const kind of ['move', 'reply'] as const) {
    const e = changes.find((x) => x.item.kind === kind);
    if (!e || !at.length) continue;
    const now = numbered(e.item.lead, e.item.part);
    const was = e.item.detail?.find((d) => d.startsWith('was: '));
    const old = was ? movesOf(was.slice(5))[at.length - 1]?.label : undefined;
    const kept = e.item.detail?.includes('the old move stays as a side line') === true;
    const who = kind === 'move' ? 'My move' : 'The main reply';
    const top = nodeAt(chapter, at.slice(0, -1))?.children[0]?.san;
    if (top === at[at.length - 1]) out.push(`${who} is now ${now}${old ? `, in place of ${old}${kept ? ', which stays as a side line' : ''}` : ''}.`);
    else out.push(`${who} was changed to ${now}${old ? ` from ${old}` : ''}; the chapter now plays ${now.replace(/\S+$/, top ?? '?')} first.`);
  }

  // The replies taken out of the drilled lines: where each is now.
  const asLine: string[] = [];
  const gone: string[] = [];
  const again = new Map<string, string[]>();
  const told = new Set<string>();
  for (const e of changes.filter((x) => x.item.kind === 'removed')) {
    const partMoves = movesOf(e.item.part).map((m) => m.san);
    const san = e.item.san ?? partMoves[0];
    if (!san || told.has(san)) continue;
    told.add(san);
    const label = numbered(e.item.lead, e.item.part);
    if (node.children.some((c) => c.san === san)) {
      const wrote = changes.some((x) => x.item.kind === 'comment' && commentTexts(x.item).some((t) => holdsLine(t, san)));
      const why = `${which(e.list)} had ${wrote ? 'made % a clickable line' : 'taken % out'}`;
      again.set(why, [...(again.get(why) ?? []), drilledLine(san, partMoves.length, label)]);
      continue;
    }
    const drilled = [partMoves, ...(e.item.detail ?? []).filter((d) => d.startsWith('also: ')).map((d) => movesOf(d.slice(6)).slice(at.length).map((m) => m.san))];
    const fits = (l: ReplyLine) => drilled.some((d) => l.sans.every((s, i) => d[i] === undefined || d[i] === s));
    const line = lines.find((l) => l.san === san && fits(l)) ?? lines.find((l) => l.san === san);
    if (line) asLine.push(fits(line) ? line.label : `${line.label} (the drilled line was ${label})`);
    else gone.push(label);
  }
  if (asLine.length) out.push(`${joined(asLine)} ${asLine.length === 1 ? 'is now a clickable line' : 'are now clickable lines'} in the comment, no longer drilled.`);
  if (gone.length) out.push(`${joined(gone)} ${gone.length === 1 ? 'was' : 'were'} removed.`);
  for (const [why, labels] of again) out.push(`${joined(labels)} ${labels.length === 1 ? 'is' : 'are'} drilled again (${labels.length === 1 ? why.replace('%', 'it') : why.replace('%', 'them').replace('a clickable line', 'clickable lines')}).`);

  // The parts added: drilled, and "again" when another list had taken the move out.
  const addedSeen = new Set<string>();
  for (const e of changes.filter((x) => x.item.kind === 'added')) {
    if (addedSeen.has(e.item.part)) continue;
    addedSeen.add(e.item.part);
    if (!at.length) {
      out.push(`${e.item.part}.`);
      continue;
    }
    const more = (e.item.detail ?? []).filter((d) => d.startsWith('also: ')).length;
    const label = `${numbered(e.item.lead, e.item.part)}${more ? ` (and ${more} more line${more === 1 ? '' : 's'})` : ''}`;
    const up = at.slice(0, -1);
    const san = at[at.length - 1]!;
    const taker = lists.find((l) => l !== e.list && l.items.some((i) => i.kind === 'removed' && i.cid === cid && i.san === san && samePath(i.at, up)));
    if (!taker) {
      out.push(`Added, drilled: ${label}.`);
      continue;
    }
    const wrote = lists.some((l) => l.items.some((i) => i.kind === 'comment' && i.cid === cid && samePath(i.at, up) && commentTexts(i).some((t) => holdsLine(t, san))));
    out.push(`${label} is drilled again (${age(taker) > age(e.list) ? 'an earlier' : 'a later'} list had ${wrote ? 'made it a clickable line' : 'taken it out'}).`);
  }

  // The comment: from what it was before the oldest list here to what the chapter has now.
  const comments = changes.filter((x) => x.item.kind === 'comment');
  const oldest = comments[comments.length - 1];
  if (oldest) {
    const o = commentOf(oldest.item);
    let was: string | undefined;
    if (o.added !== undefined) {
      // The old text was kept and more written after it: the old text is what stood before that.
      const full = flat(comments.length > 1 ? (commentOf(comments[comments.length - 2]!.item).was ?? comment) : comment);
      const tail = flat(o.added);
      // No text now: what was kept is gone with it, whatever it read.
      was = !full ? tail : full.endsWith(tail) ? full.slice(0, full.length - tail.length).trim() : full;
    } else was = o.was;
    const fromHere = which(oldest.list);
    if (!was && !comment) out.push(`The comment ${fromHere} added is gone again.`);
    else if (!was) {
      const extra = lines.filter((l) => !told.has(l.san)).map((l) => l.label);
      out.push(`New comment${extra.length ? `, ${asLine.length ? 'also ' : ''}with the clickable line${extra.length === 1 ? '' : 's'} ${joined(extra)}` : ''}.`);
    } else if (!comment) out.push('The comment was removed.');
    else {
      const old = replyLines(was, after, before);
      const left = [...new Set(old.map((l) => l.san))].filter((san) => !lines.some((l) => l.san === san));
      const came = [...new Set(lines.map((l) => l.san))].filter((san) => !old.some((l) => l.san === san));
      // A line that left the comment because its reply is drilled now, said once (a removed item may have said it).
      const drilledNow = left.filter((san) => !told.has(san) && node.children.some((c) => c.san === san)).map((san) => drilledLine(san, old.find((l) => l.san === san)!.sans.length, old.find((l) => l.san === san)!.label));
      if (drilledNow.length) out.push(`${joined(drilledNow)} ${drilledNow.length === 1 ? 'is drilled now, no longer a clickable line' : 'are drilled now, no longer clickable lines'} in the comment.`);
      const dropped = left.filter((san) => !told.has(san) && !node.children.some((c) => c.san === san)).map((san) => old.find((l) => l.san === san)!.label);
      if (dropped.length) out.push(`The comment no longer shows ${joined(dropped)}.`);
      const fresh = came.filter((san) => !told.has(san)).map((san) => lines.find((l) => l.san === san)!.label);
      if (fresh.length) out.push(`New clickable line${fresh.length === 1 ? '' : 's'} in the comment: ${joined(fresh)}.`);
      // Its words: said only when no line came or went, since the words around a line change with it.
      const sameLines = old.length === lines.length && old.every((l) => lines.some((m) => m.label === l.label));
      if (!left.length && !came.length && (prose(was) !== prose(comment) || !sameLines)) out.push('The comment changed.');
      else if (!out.length && flat(was) === flat(comment)) out.push('The comment reads as it did before these lists.');
    }
  }

  if (changes.some((x) => x.item.kind === 'arrows')) out.push('Arrows changed.');
  const glyph = changes.find((x) => x.item.kind === 'glyphs');
  if (glyph) out.push(`The glyph changed${glyph.item.detail?.[0] ? ` (${glyph.item.detail[0]})` : ''}.`);
  if (changes.some((x) => x.item.kind === 'order')) out.push('The side lines are in another order.');
  return { text: out.join(' ') || 'The comment changed.', own: false };
}
