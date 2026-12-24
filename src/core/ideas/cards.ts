// Idea cards (PLAN.md §5.128): one chapter of an idea deck is one card, `i|<sid>|<cid>`, enrolled
// for a whole study by `idea` events (as plan cards' `plan` events, §5.61) and read from the
// chapter as written: its `IdeaQuestion` asked at its position, turned to its `Orientation`; the
// comment before the first move the explanation, with its arrows; the main line the idea played
// out; a side line where it fails, or another playable move. The overview chapter (`IdeaKind
// "overview"`, the rules of thumb of the decks made before 2026-12-03) makes no card. A rule of
// thumb is a card of its own since then (§5.246): `IdeaKind "rule"`, its rule in `IdeaRule`, its
// number in `IdeaRuleNo`; every other card names the rule it hangs on by that number, and the app
// shows the rule on its back. An explanation's lines may be written from the game's first move
// (`explanationOrigin`): a rule card shows the positions of the repertoire where it holds and where
// it gives way. Pure.
//
// One rule, many positions (§5.248, the owner, 2026-12-03): a rule card heads a pool of positions,
// the one card scheduled, each review drawing another position (`drawIdea`). Nothing is pooled
// automatically (§5.249): a pool is written by a session as a pool chapter (§5.254, `IdeaKind "pool"`,
// the rule's `IdeaRuleNo`, from move 1), each move of ours marked `!` a position asked, its comment and
// arrows the explanation. The cards naming a rule stay cards of their own.
import { Chess, type Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { makeSan, parseSan } from 'chessops/san';
import type { Move } from 'chessops/types';
import { positionKey, type PositionKey } from '../chess/positionKey.ts';
import { gameQueue, type QueueDay } from '../games/deck.ts';
import { ideaCard, parseIdeaCard, type CardId } from '../progress/cards.ts';
import type { Grade } from '../progress/events.ts';
import type { CardState, DeviceEvent } from '../progress/replay.ts';
import { SUFFIX } from '../pgn/nags.ts';
import { emptyNodeData, header, type Chapter, type MoveNode, type Shape } from '../study/model.ts';
import { startPosition } from '../study/tree.ts';

/** The kinds a deck's chapters carry (the skill's deck format). */
export const IDEA_KINDS = ['rule', 'motif', 'pool', 'overview', 'structure', 'break', 'placement', 'maneuver', 'king', 'exchange', 'tactic', 'trap', 'move-order', 'endgame'] as const;

/** A chapter of an idea deck: it has an `IdeaKind`. */
export const isDeckChapter = (chapter: Chapter) => !!header(chapter, 'IdeaKind')?.trim();

/** A chapter that makes a card: a deck's chapter other than the overview and a rule's pool. */
export const makesIdeaCard = (chapter: Chapter) => isDeckChapter(chapter) && !['overview', 'pool'].includes(header(chapter, 'IdeaKind')!.trim());

/** A deck's overview: its rules of thumb as one text, which makes no card. */
export const isOverviewChapter = (chapter: Chapter) => header(chapter, 'IdeaKind')?.trim() === 'overview';

/** A rule's pool written out (§5.254): `IdeaKind "pool"`. */
export const isPoolChapter = (chapter: Chapter) => header(chapter, 'IdeaKind')?.trim() === 'pool';

/** The kinds that state a rule and own a pool of positions: a rule of thumb (§5.246) and a tactical motif (§5.248). */
export const RULE_KINDS: readonly string[] = ['rule', 'motif'];

/** A rule of thumb as a card (§5.246), or a tactical motif (§5.248): `IdeaKind "rule"` or `"motif"`. */
export const isRuleCard = (chapter: Chapter) => RULE_KINDS.includes(header(chapter, 'IdeaKind')?.trim() ?? '');

/**
 * Where a deck chapter's explanation's lines may start besides the card's own position (§5.12's
 * `before`, which a comment before the first move otherwise lacks): the game's start, so that a line
 * written from move 1, `(1. e4 d5 2. exd5 … 9. d3 Bg4)`, shows a position of the repertoire away from
 * the card's (a rule card's "where it holds, where it gives way"). Undefined for any other chapter.
 */
export const explanationOrigin = (chapter: Chapter): Position | undefined => (isDeckChapter(chapter) ? Chess.default() : undefined);

/** A rule a card hangs on, as its back shows it. */
export interface IdeaRule {
  /** Its number (`IdeaRuleNo`). */
  no: string;
  text: string;
  /** The rule card's chapter, when the study has it. */
  cid?: string;
  /** A tactical motif (`IdeaKind "motif"`), not a rule of thumb. */
  motif?: true;
}

/** The rules of a deck's chapters, by number: each rule card's `IdeaRule`. */
export function deckRules(chapters: readonly Chapter[]): Map<string, IdeaRule> {
  const out = new Map<string, IdeaRule>();
  for (const c of chapters) {
    const no = header(c, 'IdeaRuleNo')?.trim();
    const text = header(c, 'IdeaRule')?.trim();
    if (isRuleCard(c) && no && text && !out.has(no)) out.set(no, { no, text, cid: c.id, ...(header(c, 'IdeaKind')?.trim() === 'motif' ? { motif: true as const } : {}) });
  }
  return out;
}

/** The idea cards enrolled (the latest `idea` event of each deciding). */
export function ideaEnrolments(cards: Iterable<string>, eventsOf: (card: string) => readonly DeviceEvent[]): Set<CardId> {
  const out = new Set<CardId>();
  for (const card of cards) {
    if (!card.startsWith('i|')) continue;
    let on = false;
    for (const e of eventsOf(card)) if (e.event?.k === 'idea') on = e.event.on;
    if (on) out.add(card as CardId);
  }
  return out;
}

/** The enrolled cards of one study. */
export const enrolledIn = (enrolled: ReadonlySet<CardId>, sid: string) => [...enrolled].filter((c) => parseIdeaCard(c)?.sid === sid);

export interface Idea {
  card: CardId;
  sid: string;
  cid: string;
  name: string;
  kind: string;
  question: string;
  /** The side the board is turned to: the deck's side. */
  side: 'white' | 'black';
  /** The card's position. */
  fen: string;
  /** The comment before the first move, and its arrows and circles. */
  explanation: string[];
  shapes: Shape[];
  /** The moves that answer the card (SAN): its first move unless marked `?` or `??`, and the first moves marked `!` or `!!` beside it. */
  answers: string[];
  /** Answered by the owner's own grade: the card's side isn't to move, or no move answers it. */
  selfGraded: boolean;
  /** The rule of thumb on its back: a rule card's own (`IdeaRule`), else the one it hangs on (`IdeaRuleNo`), when the deck has it. */
  rule?: IdeaRule;
  chapter: Chapter;
  /**
   * A rule card's pool (§5.248): every position the rule is asked at, the rule card's own first, each
   * an `Idea` whose `card` is the rule card's (`poolOf`). Every position of a pool carries the same
   * array. Read from the rule's pool chapters (§5.254).
   */
  pool?: readonly Idea[];
  /** This position's place in its rule's pool (0: the rule card's own). */
  at?: number;
  /** A pool position's way in: the moves from the pool chapter's start to it (from move 1 when it has no FEN). */
  way?: readonly string[];
}

const keysCache = new WeakMap<Idea, readonly PositionKey[]>();
/** The keys of a card's positions, a rule's pool all of them. Kept per card: a checklist asks them for each of its lines (§5.326). */
export function ideaKeys(idea: Idea): readonly PositionKey[] {
  let keys = keysCache.get(idea);
  if (!keys) keysCache.set(idea, (keys = (idea.pool ?? [idea]).map((i) => positionKey(i.fen))));
  return keys;
}

const marked = (node: MoveNode, nags: readonly number[]) => node.nags.some((n) => nags.includes(n));

/**
 * A deck's chapter as a card, or undefined for the overview, a chapter of no deck, or one whose
 * position can't be set up. `rules` are the deck's (`deckRules`), for the rule a card hangs on.
 */
export function readIdea(sid: string, chapter: Chapter, rules?: ReadonlyMap<string, IdeaRule>): Idea | undefined {
  if (!makesIdeaCard(chapter)) return undefined;
  const start = startPosition(chapter);
  if (!start) return undefined;
  const orientation = header(chapter, 'Orientation');
  const side = orientation === 'white' || orientation === 'black' ? orientation : start.turn;
  const [first, ...others] = chapter.root.children;
  const answers = [...(first && !marked(first, [2, 4]) ? [first.san] : []), ...others.filter((n) => marked(n, [1, 3])).map((n) => n.san)];
  const no = header(chapter, 'IdeaRuleNo')?.trim();
  const own = isRuleCard(chapter) ? header(chapter, 'IdeaRule')?.trim() : undefined;
  const motif = header(chapter, 'IdeaKind')?.trim() === 'motif';
  const rule: IdeaRule | undefined = own ? { no: no ?? '', text: own, cid: chapter.id, ...(motif ? { motif: true as const } : {}) } : no ? rules?.get(no) : undefined;
  return {
    card: ideaCard(sid, chapter.id),
    sid,
    cid: chapter.id,
    name: header(chapter, 'ChapterName') ?? chapter.id,
    kind: header(chapter, 'IdeaKind')!.trim(),
    question: header(chapter, 'IdeaQuestion')?.trim() || 'What is the idea here?',
    side,
    fen: makeFen(start.toSetup()),
    explanation: [...chapter.root.startingComments, ...chapter.root.comments].map((c) => c.trim()).filter(Boolean),
    shapes: chapter.root.shapes,
    answers,
    selfGraded: start.turn !== side || answers.length === 0,
    ...(rule ? { rule } : {}),
    chapter,
  };
}

/**
 * The deck: the enrolled cards whose chapters are found, in the studies' and chapters' order given. An
 * enrolled rule card with a pool chapter (§5.254) heads its pool; every other card is a card of its own.
 */
export function ideaDeck(enrolled: ReadonlySet<CardId>, studies: Iterable<{ sid: string; chapters: readonly Chapter[] }>): Idea[] {
  const out: Idea[] = [];
  for (const { sid, chapters } of studies) {
    const rules = deckRules(chapters);
    const pools = chapters.filter(isPoolChapter);
    for (const chapter of chapters) {
      if (!enrolled.has(ideaCard(sid, chapter.id))) continue;
      const idea = readIdea(sid, chapter, rules);
      if (!idea) continue;
      const no = isRuleCard(chapter) ? idea.rule?.no : undefined;
      const mine = no && rules.get(no)?.cid === chapter.id ? pools.filter((c) => header(c, 'IdeaRuleNo')?.trim() === no) : [];
      out.push(mine.length ? poolOf(idea, mine.flatMap((c) => poolPositions(sid, c, idea))) : idea);
    }
  }
  return out;
}

/**
 * The positions a pool chapter holds (§5.254): at each move of ours marked `!` (or `!!`), the position
 * before it, asked as a card of the rule. Its answers are the moves of ours marked so there; another move
 * of ours at that position is a side line (one marked `?`, a tempting mistake, with its comment). The
 * marked move's comment and arrows are the position's explanation; its own line goes on as the main line.
 * The question is "White has just played 7. d4. What do we play, and why?" from the move before.
 */
export function poolPositions(sid: string, pool: Chapter, rule: Idea): Idea[] {
  const start = startPosition(pool);
  if (!start) return [];
  const out: Idea[] = [];
  const walk = (pos: Position, children: readonly MoveNode[], path: string[], previous: { pos: Position; san: string } | undefined) => {
    const asked = pos.turn === rule.side ? children.filter((n) => marked(n, [1, 3])) : [];
    if (asked.length) {
      const [first] = asked;
      const others = children.filter((n) => n !== first);
      const question = previous ? `${previous.pos.turn === 'white' ? 'White' : 'Black'} has just played ${previous.pos.fullmoves}${previous.pos.turn === 'white' ? '.' : '...'} ${previous.san}. What do we play, and why?` : 'What do we play here, and why?';
      const fen = makeFen(pos.toSetup());
      const chapter: Chapter = {
        id: `${pool.id}~${out.length + 1}`,
        headers: [
          ['ChapterName', header(pool, 'ChapterName') ?? rule.name],
          ['Orientation', rule.side],
          ['FEN', fen],
          ['SetUp', '1'],
          ['IdeaKind', rule.kind],
          ['IdeaQuestion', question],
          ...(rule.rule?.no ? [['IdeaRuleNo', rule.rule.no] as [string, string]] : []),
        ],
        // The explanation stands before the move, as a deck chapter's does; the move keeps its line.
        root: { ...emptyNodeData(), comments: [...first!.startingComments, ...first!.comments], shapes: first!.shapes, children: [{ ...first!, comments: [], startingComments: [], shapes: [] }, ...others] },
      };
      const idea = readIdea(sid, chapter, rule.rule?.no ? new Map([[rule.rule.no, rule.rule]]) : undefined);
      if (idea) out.push({ ...idea, cid: pool.id, ...(header(pool, 'FEN') ? {} : { way: path }) });
    }
    for (const n of children) {
      const move = parseSan(pos, n.san);
      if (!move) continue;
      const next = pos.clone();
      next.play(move);
      walk(next, n.children, [...path, n.san], { pos, san: n.san });
    }
  };
  walk(start, pool.root.children, [], undefined);
  return out;
}

const keyOfFen = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

/**
 * A rule card with a pool (§5.248): itself first, then `positions`, one position once, each scheduled
 * as the rule card.
 */
export function poolOf(head: Idea, positions: readonly Idea[]): Idea {
  const pool: Idea[] = [];
  const seen = new Set<string>();
  for (const i of [head, ...positions]) {
    const key = keyOfFen(i.fen);
    if (seen.has(key)) continue;
    seen.add(key);
    pool.push({ ...i, card: head.card, at: pool.length, pool });
  }
  return pool[0]!;
}

/** Moves from the game's start as a comment's line (§5.12), `(1. e4 e6 2. d4)`: a pool position's way in, to step through on the board. */
export function wayText(sans: readonly string[]): string {
  return `(${sans.map((san, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${san}` : san)).join(' ')})`;
}

/**
 * The order a rule's pool is drawn in (§5.248): the rule card's own position first, then the others
 * in an order fixed by the card (a shuffle seeded from its id, so the same on every device), so each
 * review draws another position until the pool comes round again.
 */
export function drawOrder(card: string, size: number): number[] {
  const rest = Array.from({ length: Math.max(0, size - 1) }, (_, i) => i + 1);
  let h = 2166136261;
  for (let i = 0; i < card.length; i++) h = Math.imul(h ^ card.charCodeAt(i), 16777619);
  const next = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [rest[i], rest[j]] = [rest[j]!, rest[i]!];
  }
  return size > 0 ? [0, ...rest] : [];
}

/** The position a review draws: the `reviews`-th of the pool's order (a card with no pool is itself). */
export function drawIdea(idea: Idea, reviews: number): Idea {
  const pool = idea.pool;
  if (!pool || pool.length < 2) return idea;
  const order = drawOrder(idea.card, pool.length);
  return pool[order[Math.max(0, reviews) % pool.length]!]!;
}

/** The position after this one in its pool's order: a retry asks the rule again elsewhere. */
export function nextDraw(idea: Idea): Idea {
  const pool = idea.pool;
  if (!pool || pool.length < 2 || idea.at === undefined) return idea;
  const order = drawOrder(idea.card, pool.length);
  return pool[order[(order.indexOf(idea.at) + 1) % pool.length]!]!;
}

/** Today's idea cards: due first (the earliest first), then new ones in the deck's order within the daily limit. */
export function ideaQueue(deck: readonly Idea[], states: ReadonlyMap<string, CardState>, day: QueueDay, newPerDay: number): { due: Idea[]; fresh: Idea[]; waiting: number; startedToday: number } {
  return gameQueue(deck, states, day, newPerDay);
}

/** What a move played on the card's position is. */
export type IdeaAnswer =
  | { kind: 'right'; san: string }
  /** One of the card's side lines, not an answer: its moves and comments are shown. */
  | { kind: 'side'; san: string; node: MoveNode }
  /** A move the card doesn't have: just not the answer. */
  | { kind: 'none'; san: string };

export function judgeIdeaMove(idea: Idea, pos: Position, move: Move): IdeaAnswer {
  const san = makeSan(pos, move);
  if (idea.answers.includes(san)) return { kind: 'right', san };
  const node = idea.chapter.root.children.find((n) => n.san === san);
  return node ? { kind: 'side', san, node } : { kind: 'none', san };
}

/** A side line from `pos` as a comment's line (§5.12): `(7... Nxd4?? 8. Nxd4 Qxd4?)`, then its comments, so it opens on the board. */
export function sideLineText(pos: Position, node: MoveNode): string {
  const p = pos.clone();
  const moves: string[] = [];
  const comments: string[] = [];
  let n: MoveNode | undefined = node;
  while (n) {
    const move = parseSan(p, n.san);
    if (!move) break;
    const number = p.turn === 'white' ? `${p.fullmoves}. ` : moves.length === 0 ? `${p.fullmoves}... ` : '';
    moves.push(`${number}${n.san}${n.nags.map((g) => SUFFIX[g] ?? '').join('')}`);
    comments.push(...[...n.startingComments, ...n.comments].map((c) => c.trim()).filter(Boolean));
    p.play(move);
    n = n.children[0];
  }
  return `(${moves.join(' ')})${comments.length ? ` ${comments.join(' ')}` : ''}`;
}

/** The grade a move gives: right the first time is Good, anything else Again. */
export const moveGrade = (rightFirstTime: boolean): Grade => (rightFirstTime ? 3 : 1);
