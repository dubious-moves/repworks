// A review list (PLAN.md §5.216): what a reviewing session changed in a study's chapters and what
// it asks, as items the study page shows, each at a move. The session writes the list as one file
// of the data repo, `review/<sid>/<name>.json`, which no device ever writes; the owner's answers
// are `answer` events in his device's log (core/progress/events.ts), the latest per item deciding.
// So no file has two writers and nothing is merged. Pure: the file's text, the log's events.
import type { DeviceEvent } from '../progress/replay.ts';
import type { Chapter } from './model.ts';
import { nodeAt } from './tree.ts';

export const REVIEW_FORMAT = 1;

/**
 * What an item is about: `move` my move at a position changed, `reply` the opponent's main reply
 * did, `added` and `removed` a part that came or went, `comment`, `arrows`, `glyphs`, `order` (side
 * lines in another order) a move's own, `question` something the session asks at a move.
 */
export const ITEM_KINDS = ['move', 'reply', 'added', 'removed', 'comment', 'arrows', 'glyphs', 'order', 'question'] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

/**
 * How much an item needs the owner (§5.265): `high` a decision that is really his (what §5.220 called
 * "look first"), `medium` a change he should see, `low` what he may wave through ("OK all low").
 */
export const PRIORITIES = ['high', 'medium', 'low'] as const;
export type Priority = (typeof PRIORITIES)[number];

export interface ReviewItem {
  /** Its name within the list: letters, digits and `.,+#=-`, so a card ID can carry it. */
  id: string;
  /** The chapter. */
  cid: string;
  kind: ItemKind;
  /** The move the app opens at: the item's own, or for a removed part the last move still there. */
  at: string[];
  /** The line as text, in two parts: up to the change, and the change itself ("8. h4"). */
  lead: string;
  part: string;
  /** More to read under it: the old line, a part's other lines, a comment's texts. */
  detail?: string[];
  /** The session's own words on it. */
  text?: string;
  /** For `move` and `reply` the move now first at the position; for `removed` the move taken away. */
  san?: string;
  /**
   * "Look first" (§5.220): the session's mark on what the owner should read before the rest (a move
   * of his changed, a judgement call, a question). Its position is shown first in its list and is
   * left waiting by "OK all open". Only ever `true`; a version before this one reads past it.
   */
  first?: true;
  /**
   * The session's own summary of what changed at the item's position (§5.222): one sentence, what
   * and why, every move with its number. The panel shows it first, in place of the one it would
   * compute. A version before this one reads past it.
   */
  summary?: string;
  /**
   * A changed move made one position (§5.233): the move of ours that went, folded into the item of the
   * move that came in its place (a `move` or `added` item one move below where it stood). The chapter
   * has moved on from the item when that move is back at its position, as from a removed part. A
   * version before this one reads past it.
   */
  went?: string;
  /**
   * Its priority (§5.265). Optional, so a list made before reads as it did: without it, `first: true`
   * reads as high and an item with neither as medium (not marked, but not known to be low). A list
   * made since writes it on every item, and `first: true` beside high, so an older app still marks
   * those. A version before this one reads past it.
   */
  priority?: Priority;
}

/** An item's priority as read (§5.265): its own, else high where marked "look first", else medium; marked "look first", never under high. */
export const itemPriority = (item: Pick<ReviewItem, 'priority' | 'first'>): Priority => (item.first ? 'high' : (item.priority ?? 'medium'));

/** The higher of priorities: a position's is the highest of its items'. */
export const highest = (levels: readonly Priority[]): Priority => PRIORITIES.find((p) => levels.includes(p)) ?? 'medium';

export interface ReviewList {
  v: typeof REVIEW_FORMAT;
  sid: string;
  /** The file's name without `.json`: lower-case letters, digits and dashes. */
  name: string;
  /** What the panel calls it: "Jobava batch 4". */
  title: string;
  /** When it was made (ISO 8601). */
  created: string;
  /** What was compared, for the reader of the file: "repworks-data@4f2a91c", "repworks-data@9b0c11d". */
  from?: string;
  to?: string;
  /** The chapters' names when it was made, by id. */
  chapters: Record<string, string>;
  items: ReviewItem[];
}

export const LIST_NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;
const ITEM_ID = /^[A-Za-z0-9.,+#=-]{1,400}$/;
const SAN = /^[A-Za-z0-9+#=-]{2,8}$/;

export type ReadList = { ok: true; list: ReviewList } | { ok: false; error: string };

const isText = (x: unknown): x is string => typeof x === 'string';

/** A list file read strictly: one it can't read in full is not shown in part (and is never rewritten: no device writes these). */
export function parseReviewList(text: string): ReadList {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'not JSON' };
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ok: false, error: 'not a JSON object' };
  const o = raw as Record<string, unknown>;
  if (o['v'] !== REVIEW_FORMAT) return { ok: false, error: `v must be ${REVIEW_FORMAT}, found ${JSON.stringify(o['v'])}` };
  for (const f of ['sid', 'name', 'title', 'created']) if (!isText(o[f]) || !o[f]) return { ok: false, error: `${f} must be a non-empty string` };
  if (!LIST_NAME.test(o['name'] as string)) return { ok: false, error: 'name must be lower-case letters, digits and dashes' };
  const chapters = o['chapters'];
  if (typeof chapters !== 'object' || chapters === null || Array.isArray(chapters) || !Object.values(chapters).every(isText)) return { ok: false, error: 'chapters must map chapter ids to names' };
  if (!Array.isArray(o['items'])) return { ok: false, error: 'items must be a list' };
  const items: ReviewItem[] = [];
  const seen = new Set<string>();
  for (const [i, x] of (o['items'] as unknown[]).entries()) {
    const where = `item ${i + 1}`;
    if (typeof x !== 'object' || x === null) return { ok: false, error: `${where} is not an object` };
    const it = x as Record<string, unknown>;
    if (!isText(it['id']) || !ITEM_ID.test(it['id'])) return { ok: false, error: `${where}: id must be letters, digits and .,+#=-` };
    if (seen.has(it['id'])) return { ok: false, error: `${where}: id ${it['id']} twice` };
    seen.add(it['id']);
    if (!isText(it['cid']) || !it['cid']) return { ok: false, error: `${where}: cid must be a chapter id` };
    if (!ITEM_KINDS.includes(it['kind'] as ItemKind)) return { ok: false, error: `${where}: kind must be one of ${ITEM_KINDS.join(', ')}` };
    if (!Array.isArray(it['at']) || !it['at'].every((s) => isText(s) && SAN.test(s))) return { ok: false, error: `${where}: at must be a list of moves` };
    if (!isText(it['lead']) || !isText(it['part'])) return { ok: false, error: `${where}: lead and part must be strings` };
    const item: ReviewItem = { id: it['id'], cid: it['cid'], kind: it['kind'] as ItemKind, at: it['at'] as string[], lead: it['lead'], part: it['part'] };
    if (it['detail'] !== undefined) {
      if (!Array.isArray(it['detail']) || !it['detail'].every(isText)) return { ok: false, error: `${where}: detail must be a list of strings` };
      item.detail = it['detail'] as string[];
    }
    if (it['text'] !== undefined) {
      if (!isText(it['text'])) return { ok: false, error: `${where}: text must be a string` };
      item.text = it['text'];
    }
    if (it['summary'] !== undefined) {
      if (!isText(it['summary'])) return { ok: false, error: `${where}: summary must be a string` };
      if (it['summary'].trim()) item.summary = it['summary'].trim();
    }
    if (it['san'] !== undefined) {
      if (!isText(it['san']) || !SAN.test(it['san'])) return { ok: false, error: `${where}: san must be a move` };
      item.san = it['san'];
    }
    if (it['first'] !== undefined) {
      if (typeof it['first'] !== 'boolean') return { ok: false, error: `${where}: first must be true or false` };
      if (it['first']) item.first = true;
    }
    if (it['priority'] !== undefined) {
      if (!PRIORITIES.includes(it['priority'] as Priority)) return { ok: false, error: `${where}: priority must be one of ${PRIORITIES.join(', ')}` };
      item.priority = it['priority'] as Priority;
    }
    if (it['went'] !== undefined) {
      if (!isText(it['went']) || !SAN.test(it['went']) || !(it['at'] as string[]).length) return { ok: false, error: `${where}: went must be a move, below the item's position` };
      item.went = it['went'];
    }
    items.push(item);
  }
  const list: ReviewList = { v: REVIEW_FORMAT, sid: o['sid'] as string, name: o['name'] as string, title: o['title'] as string, created: o['created'] as string, chapters: chapters as Record<string, string>, items };
  if (isText(o['from'])) list.from = o['from'];
  if (isText(o['to'])) list.to = o['to'];
  return { ok: true, list };
}

/** The file's text: one stable form, an item a line, so a list made again differs only where it changed. */
export function writeReviewList(list: ReviewList): string {
  const head = { v: list.v, sid: list.sid, name: list.name, title: list.title, created: list.created, ...(list.from !== undefined ? { from: list.from } : {}), ...(list.to !== undefined ? { to: list.to } : {}), chapters: list.chapters };
  const items = list.items.map((i) => `  ${JSON.stringify({ id: i.id, cid: i.cid, kind: i.kind, at: i.at, lead: i.lead, part: i.part, ...(i.detail?.length ? { detail: i.detail } : {}), ...(i.text ? { text: i.text } : {}), ...(i.summary ? { summary: i.summary } : {}), ...(i.san ? { san: i.san } : {}), ...(i.first ? { first: true } : {}), ...(i.went ? { went: i.went } : {}), ...(i.priority ? { priority: i.priority } : {}) })}`);
  return `${JSON.stringify(head).slice(0, -1)},"items":[\n${items.join(',\n')}${items.length ? '\n' : ''}]}\n`;
}

/** An item's id from what it is: the same change is the same item when a list is made again. */
export const itemId = (cid: string, kind: ItemKind, path: readonly string[]) => `${cid}.${kind}.${path.join(',')}`;

/** The card an item's answers are logged under: `v|<sid>|<list>|<item>`. */
export const reviewCard = (sid: string, name: string, id: string) => `v|${sid}|${name}|${id}`;
export const REVIEW_CARD = /^v\|[^|]+\|[a-z0-9][a-z0-9-]{0,39}\|[A-Za-z0-9.,+#=-]{1,400}$/;

/** Which button of a list answered many positions at once (§5.265). */
export const ANSWER_BY = ['all-open', 'all-low'] as const;
export type AnswerBy = (typeof ANSWER_BY)[number];

/** The owner's word on an item: accepted, not accepted, and anything he wrote. */
export interface Answer {
  a: 'ok' | 'no' | 'open';
  note?: string;
  /** Given by "OK all open" or "OK all low" on a list (§5.265), not position by position. */
  by?: AnswerBy;
  /** When, and on which device. */
  t: number;
  device: string;
}

/**
 * An item's answer: the latest `answer` event of its card, on any device. `open` with no note is no
 * answer (one taken back).
 */
export function answerOf(events: readonly DeviceEvent[]): Answer | undefined {
  let last: Answer | undefined;
  for (const e of events) {
    if (e.event?.k !== 'answer') continue;
    last = { a: e.event.a, ...(e.event.note ? { note: e.event.note } : {}), ...(e.event.by ? { by: e.event.by } : {}), t: e.t, device: e.device };
  }
  return last && (last.a !== 'open' || last.note) ? last : undefined;
}

/**
 * Whether the chapter has moved on from what an item says, so the item no longer describes it:
 * the move it is at is gone; my move there (or the main reply) is another now; a removed part's
 * first move is back, or the move that went where this one came (`went`). `chapter` undefined (the chapter is gone, or not read): gone too.
 */
export function movedOn(item: ReviewItem, chapter: Chapter | undefined): boolean {
  const node = chapter && nodeAt(chapter, item.at);
  if (!node) return true;
  if (item.kind === 'removed') return item.san !== undefined && node.children.some((c) => c.san === item.san);
  // The move that went, folded into this item (§5.233): back at its position, the item no longer says what the chapter does.
  if (item.went !== undefined && nodeAt(chapter, item.at.slice(0, -1))?.children.some((c) => c.san === item.went)) return true;
  if (item.kind === 'move' || item.kind === 'reply') {
    if (!item.at.length) return false;
    const parent = nodeAt(chapter, item.at.slice(0, -1));
    return parent?.children[0]?.san !== item.at[item.at.length - 1];
  }
  return false;
}

export type ItemState = 'open' | 'ok' | 'no' | 'noted' | 'moved';

/** Where an item stands: answered (the answer wins), else moved on from, else open. */
export function itemState(item: ReviewItem, answer: Answer | undefined, chapter: Chapter | undefined): ItemState {
  if (answer) return answer.a === 'open' ? 'noted' : answer.a;
  return movedOn(item, chapter) ? 'moved' : 'open';
}

// ---- Positions: the items at one move, answered as one (§5.218) ----

/**
 * One decision is often several items: a reply taken out of the drilled moves and written as a
 * line in the comment of the move before it is a `removed` item and a `comment` item at the same
 * move. Items of one chapter with the same `at` are a position: shown under one head, counted
 * once, answered once (an answer event per item, so the file and the log are as before).
 */
export const positionKey = (item: Pick<ReviewItem, 'cid' | 'at'>) => `${item.cid}|${item.at.join(',')}`;

/** The order of a position's items: what happened to the move itself, its comment, the lines that went and came, the rest, the session's question. */
const IN_POSITION: readonly ItemKind[] = ['move', 'reply', 'comment', 'removed', 'added', 'arrows', 'glyphs', 'order', 'question'];

/**
 * Entries (an item, with whatever is known of it) by position: the positions in the order their
 * first entry comes, a position's entries by kind and then as they came.
 */
export function byPosition<T extends { item: ReviewItem }>(entries: readonly T[]): T[][] {
  const groups = new Map<string, T[]>();
  for (const e of entries) {
    const key = positionKey(e.item);
    const group = groups.get(key);
    if (group) group.push(e);
    else groups.set(key, [e]);
  }
  // Array.prototype.sort is stable: entries of one kind stay as they came.
  return [...groups.values()].map((g) => g.sort((a, b) => IN_POSITION.indexOf(a.item.kind) - IN_POSITION.indexOf(b.item.kind)));
}

/** A list's items with each position's next to each other, as `chapter-diff.ts --review` writes them. */
export const orderedByPosition = (items: readonly ReviewItem[]): ReviewItem[] =>
  byPosition(items.map((item) => ({ item }))).flatMap((g) => g.map((e) => e.item));

/**
 * A position's own line, in two parts as an item's: what leads to its move, and the move. From an
 * item that is about the move itself; else from a removed part, whose lead ends with the move;
 * else the first item as it is (a part added there).
 */
export function positionHead(items: readonly ReviewItem[]): { lead: string; part: string } {
  const own = items.find((i) => i.kind !== 'added' && i.kind !== 'removed');
  if (own) return { lead: own.lead, part: own.part };
  const removed = items.find((i) => i.kind === 'removed');
  if (removed) {
    // "1. Nc3 d5 2. d4 g6 3. Bf4": the last move, with its number when it has one.
    const m = /^(.*?)\s*((?:\d+\.(?:\.\.)?\s+)?\S+)$/.exec(removed.lead.trim());
    return m ? { lead: m[1]!, part: m[2]! } : { lead: '', part: 'the start' };
  }
  const first = items[0];
  return { lead: first?.lead ?? '', part: first?.part ?? '' };
}

/** What a position's items say together, for a report: the first of No, a note, changed, open, OK that any of them has. */
const URGENCY: readonly ItemState[] = ['no', 'noted', 'moved', 'open', 'ok'];
export function positionState(states: readonly ItemState[]): ItemState {
  return URGENCY.find((s) => states.includes(s)) ?? 'open';
}

/** An item as it stands: its list (a position's items can be in several), its state, the owner's answer. */
export interface Placed {
  list: ReviewList;
  item: ReviewItem;
  state: ItemState;
  answer?: Answer;
}

export interface ReviewPosition {
  key: string;
  cid: string;
  at: string[];
  lead: string;
  part: string;
  /** Its items, from whichever list. */
  items: Placed[];
  /** `positionState` of its items. */
  state: ItemState;
  /** The state every item has, when they have the same. */
  common?: ItemState;
  /** An item still waits for the owner. */
  waiting: boolean;
  /** Its priority (§5.265): the highest of its items'. */
  level: Priority;
  /** Its level is high: what §5.220 called "look first". */
  first: boolean;
}

/** Positions of a level: how many, and how many still wait. */
export type LevelCounts = Record<Priority, { positions: number; open: number }>;
const noLevels = (): LevelCounts => ({ high: { positions: 0, open: 0 }, medium: { positions: 0, open: 0 }, low: { positions: 0, open: 0 } });

export interface ListPositions {
  list: ReviewList;
  /** By level (§5.265): high, then medium, then low, each level in the file's order. */
  positions: ReviewPosition[];
  /** Positions still waiting. */
  open: number;
  /** Positions of each level, and those of them still waiting. */
  levels: LevelCounts;
  /** Positions of high priority ("look first", §5.220), and those of them still waiting. */
  first: number;
  firstOpen: number;
}

/** The order lists are shown in: the newest first, then by name. */
export const newestFirst = (a: ReviewList, b: ReviewList) => (a.created < b.created ? 1 : a.created > b.created ? -1 : a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

/**
 * A study's lists as positions. `lists` in the order shown; `stand` gives an item's state and
 * answer. A position whose items are in several lists (a batch split by priority puts a removed
 * line in one and its comment in another) is one position, under the first list that has one of
 * its items, and under no other: every item is shown once.
 */
export function positionsOf(lists: readonly ReviewList[], stand: (list: ReviewList, item: ReviewItem) => { state: ItemState; answer?: Answer }): ListPositions[] {
  const placed: Placed[] = lists.flatMap((list) => list.items.map((item) => ({ list, item, ...stand(list, item) })));
  const out = new Map(lists.map((list) => [list, { list, positions: [] as ReviewPosition[], open: 0, levels: noLevels(), first: 0, firstOpen: 0 }]));
  for (const items of byPosition(placed)) {
    const first = items.reduce((a, b) => (lists.indexOf(b.list) < lists.indexOf(a.list) ? b : a));
    const states = items.map((i) => i.state);
    const waiting = states.includes('open');
    const common = states.every((s) => s === states[0]) ? states[0] : undefined;
    const of = out.get(first.list)!;
    const level = highest(items.map((i) => itemPriority(i.item)));
    const marked = level === 'high';
    of.positions.push({ key: positionKey(first.item), cid: first.item.cid, at: first.item.at, ...positionHead(items.map((i) => i.item)), items, state: positionState(states), ...(common ? { common } : {}), waiting, level, first: marked });
    of.levels[level].positions++;
    if (waiting) of.open++;
    if (waiting) of.levels[level].open++;
    if (marked) of.first++;
    if (marked && waiting) of.firstOpen++;
  }
  // Array.prototype.sort is stable: high, medium, low, each level as the file has them.
  for (const of of out.values()) of.positions.sort((a, b) => PRIORITIES.indexOf(a.level) - PRIORITIES.indexOf(b.level));
  return [...out.values()];
}

/**
 * What "OK all open" on a list answers (§5.220, §5.265): the items still waiting of the positions
 * under it that are not of high priority; with `only: 'low'` ("OK all low"), those of the low
 * positions alone. A high position stays open for the owner to read, its other items too: it is
 * answered as one. `levels`: the positions answered, by level; `kept`: the high ones left waiting.
 */
export function okAllTargets(positions: readonly ReviewPosition[], only?: 'low'): { items: Placed[]; positions: number; kept: number; levels: Record<Priority, number> } {
  const waiting = positions.filter((p) => p.waiting);
  const chosen = waiting.filter((p) => (only ? p.level === only : p.level !== 'high'));
  const levels: Record<Priority, number> = { high: 0, medium: 0, low: 0 };
  for (const p of chosen) levels[p.level]++;
  return { items: chosen.flatMap((p) => p.items.filter((i) => i.state === 'open')), positions: chosen.length, kept: waiting.filter((p) => p.level === 'high').length, levels };
}

/** Counts by level in words, the levels with none left out: "1 high, 1 medium, 23 low". */
export const levelWords = (n: Readonly<Record<Priority, number>>): string =>
  PRIORITIES.filter((p) => n[p] > 0)
    .map((p) => `${n[p]} ${p}`)
    .join(', ');

/**
 * The priority a review list gives an item a session wrote no level for (§5.265): a question high, a
 * change to a move or a line (my move, the main reply, a part added or removed) medium, the rest (a
 * comment, arrows, glyphs, an order of side lines) low.
 */
export const defaultPriority = (kind: ItemKind): Priority => (kind === 'question' ? 'high' : kind === 'move' || kind === 'reply' || kind === 'added' || kind === 'removed' ? 'medium' : 'low');

/**
 * The session's words a position shows outside its fold (§5.225): a question's always, since they
 * are what the owner answers; on a position marked "look first", every item's note as well, since a
 * note there may ask him something or say what his OK and No will do, and an OK given on the
 * summary alone would be read as his answer to it. `named`: the position shows more than one, so
 * each says whose it is. Elsewhere a note stays in the fold (§5.222).
 */
export function wordsOutside<T extends { item: ReviewItem }>(position: { first: boolean; items: readonly T[] }): { shown: T[]; named: boolean } {
  // `first`: the position's level is high (§5.265), what "look first" was.
  const shown = position.items.filter((i) => !!i.item.text && (position.first || i.item.kind === 'question'));
  return { shown, named: position.first && shown.length > 1 };
}

/**
 * The items a position's answer goes to: all but those the chapter has moved on from with no
 * answer given (the edit is their answer, and stays readable as one); all of them when it has
 * moved on from every one.
 */
export function answerTargets<T extends { state: ItemState }>(items: readonly T[]): T[] {
  const live = items.filter((i) => i.state !== 'moved');
  return live.length ? live : [...items];
}

/** What a position's buttons show: the answer its items share (`open` when they differ or have none), and the note they share. */
export function sharedAnswer(items: readonly { answer?: Answer }[]): { a: 'ok' | 'no' | 'open'; note?: string } {
  const a = items[0]?.answer?.a ?? 'open';
  const note = items[0]?.answer?.note;
  return { a: items.every((i) => (i.answer?.a ?? 'open') === a) ? a : 'open', ...(note && items.every((i) => i.answer?.note === note) ? { note } : {}) };
}
