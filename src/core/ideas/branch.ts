// A checklist line's idea cards (PLAN.md §5.271): the enrolled idea cards whose position lies on the
// study side's lines through the position the checklist line ends in (§5.267's lines: its lead-up as
// the study plays it, and everything below), by any move order. A rule's pool matches by any of its
// positions, and its review there asks the position that matches. Nothing is curated: a card
// elsewhere in the study (a rule whose positions are not on these lines) is not one of them. Pure.
import { positionKey, type PositionKey } from '../chess/positionKey.ts';
import type { CardState } from '../progress/replay.ts';
import type { Occurrence, RepertoireIndex } from '../repertoire/index.ts';
import { drawOrder, ideaQueue, type Idea } from './cards.ts';
import type { QueueDay } from '../games/deck.ts';

/**
 * The positions a checklist line covers: those the study side's moves are played from on its lead-up
 * and below its end, and the end itself (a leaf has no move from it). `inSide` says whether a chapter
 * is of the checklist's side.
 */
export function branchPositions(index: RepertoireIndex, sid: string, end: PositionKey, inSide: (cid: string) => boolean): Set<PositionKey> {
  const out = new Set<PositionKey>();
  const at = (index.reached.get(end) ?? []).filter((o) => o.sid === sid && inSide(o.cid));
  if (!at.length) return out;
  out.add(end);
  const byChapter = new Map<string, Occurrence[]>();
  for (const o of at) byChapter.set(o.cid, [...(byChapter.get(o.cid) ?? []), o]);
  const startsWith = (path: readonly string[], prefix: readonly string[]) => prefix.every((san, i) => path[i] === san);
  for (const [key, moves] of index.positions) {
    if (out.has(key)) continue;
    // `o.path` is the way to the node of the move played from `key`.
    const played = [...moves.own.values(), ...moves.opponent.values()].flat();
    for (const o of played) {
      if (o.sid !== sid) continue;
      const ends = byChapter.get(o.cid);
      if (!ends) continue;
      // Below the end (the move is played from it or from a position under it), or on the way into it.
      if (ends.some((a) => (o.path.length > a.path.length && startsWith(o.path, a.path)) || (o.path.length <= a.path.length && startsWith(a.path, o.path)))) {
        out.add(key);
        break;
      }
    }
  }
  return out;
}

const keysOf = (idea: Idea) => (idea.pool ?? [idea]).map((i) => positionKey(i.fen));

/** The deck's cards that have a position among `positions`, in the deck's order. */
export function ideasOn(deck: readonly Idea[], positions: ReadonlySet<PositionKey>): Idea[] {
  if (!positions.size) return [];
  return deck.filter((idea) => keysOf(idea).some((k) => positions.has(k)));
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
