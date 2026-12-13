// A checklist line's idea cards (PLAN.md §5.271): the enrolled idea cards whose position lies on the
// study side's lines through the position the checklist line ends in (§5.267's lines: its lead-up as
// the study plays it, and everything below), by any move order. A rule's pool matches by any of its
// positions, and its review there asks the position that matches. A card whose positions are not on
// these lines is one of them only when a session linked it to a position that is (§5.276). Pure.
import { Chess } from 'chessops/chess';
import { positionKey, positionKeyOf, type PositionKey } from '../chess/positionKey.ts';
import type { CardState } from '../progress/replay.ts';
import { leavesThrough } from '../games/leaveOut.ts';
import type { Occurrence, RepertoireIndex } from '../repertoire/index.ts';
import { drawOrder, ideaQueue, type Idea } from './cards.ts';
import type { IdeaLink } from './links.ts';
import type { QueueDay } from '../games/deck.ts';

/**
 * The positions a checklist line covers: every position the study side's moves reach on its lead-up
 * and below its end (the end itself, and a leaf's), and the start. `inSide` says whether a chapter is
 * of the checklist's side. `leaveOut` (§5.285): the opponent's moves (`leaveOutKeys`) whose positions
 * below the end are left out, and whether the first move below the end is the opponent's.
 */
export function branchPositions(index: RepertoireIndex, sid: string, end: PositionKey, inSide: (cid: string) => boolean, leaveOut?: { keys: ReadonlySet<string>; opponentFirst: boolean }): Set<PositionKey> {
  const out = new Set<PositionKey>();
  const at = (index.reached.get(end) ?? []).filter((o) => o.sid === sid && inSide(o.cid));
  if (!at.length) return out;
  out.add(positionKeyOf(Chess.default()));
  const byChapter = new Map<string, Occurrence[]>();
  for (const o of at) byChapter.set(o.cid, [...(byChapter.get(o.cid) ?? []), o]);
  const startsWith = (path: readonly string[], prefix: readonly string[]) => prefix.every((san, i) => path[i] === san);
  for (const [key, reachedBy] of index.reached) {
    if (out.has(key)) continue;
    // `o.path` is the way to the node of the move that reaches `key`: on the way into the end, or at or below it.
    // Below the end, a way through one of the opponent's moves left out (§5.285) doesn't count.
    const kept = (o: Occurrence, a: Occurrence) => !leaveOut || !leavesThrough(o.path, a.path.length, (i) => (i - a.path.length) % 2 === (leaveOut.opponentFirst ? 0 : 1), leaveOut.keys);
    if (reachedBy.some((o) => o.sid === sid && byChapter.get(o.cid)?.some((a) => (o.path.length >= a.path.length ? startsWith(o.path, a.path) && kept(o, a) : startsWith(a.path, o.path))))) out.add(key);
  }
  return out;
}

const keysOf = (idea: Idea) => (idea.pool ?? [idea]).map((i) => positionKey(i.fen));

/** The deck's cards that have a position among `positions`, in the deck's order. */
export function ideasOn(deck: readonly Idea[], positions: ReadonlySet<PositionKey>): Idea[] {
  if (!positions.size) return [];
  return deck.filter((idea) => keysOf(idea).some((k) => positions.has(k)));
}

/** A card on a checklist line, and how: by a position of its own, or linked to one by a session (§5.276). */
export interface OnLine {
  idea: Idea;
  via: 'position' | 'link';
  /** The link's reason. */
  why?: string;
}

/**
 * The deck's cards on a line: those with a position among `positions`, and those a session linked
 * to one (`links`, a repertoire study's), in the deck's order.
 */
export function ideasOnLine(deck: readonly Idea[], positions: ReadonlySet<PositionKey>, links: readonly IdeaLink[] = []): OnLine[] {
  if (!positions.size) return [];
  const out: OnLine[] = [];
  for (const idea of deck) {
    if (keysOf(idea).some((k) => positions.has(k))) {
      out.push({ idea, via: 'position' });
      continue;
    }
    const link = links.find((l) => l.deck === idea.sid && l.cid === idea.cid && positions.has(l.key));
    if (link) out.push({ idea, via: 'link', ...(link.why ? { why: link.why } : {}) });
  }
  return out;
}

/**
 * The position a review draws (`drawIdea`'s order), the first of the order that is among `positions`:
 * a rule's card asks where it holds on the checklist line, not at another of its pool's positions.
 */
export function drawOn(idea: Idea, reviews: number, positions: ReadonlySet<PositionKey>): Idea {
  const pool = idea.pool;
  if (!pool || pool.length < 2) return idea;
  const order = drawOrder(idea.card, pool.length);
  for (let i = 0; i < pool.length; i++) {
    const at = pool[order[(Math.max(0, reviews) + i) % pool.length]!]!;
    if (positions.has(positionKey(at.fen))) return at;
  }
  return pool[order[Math.max(0, reviews) % pool.length]!]!;
}

/** How far a checklist line's idea cards are learned: cards reviewed, those never reviewed, and those due today. */
export interface IdeaProgress {
  cards: number;
  learned: number;
  toLearn: number;
  due: number;
}

export function ideaProgress(ideas: readonly Idea[], states: ReadonlyMap<string, CardState>, day: QueueDay): IdeaProgress {
  const q = ideaQueue(ideas, states, day, Number.MAX_SAFE_INTEGER);
  return { cards: ideas.length, learned: ideas.length - q.fresh.length, toLearn: q.fresh.length, due: q.due.length };
}
