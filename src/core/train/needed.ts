// The moves needed in games (PLAN.md §5.321): how often each position of ours comes up when we play the
// repertoire, and how much of what we need is learned.
// - How often (`neededMoves`): from the start of the game, our move played for certain, each reply of the
//   opponent's by its share of the games (`replies/<sid>.json`, ../repertoire/replyFile.ts), summed over
//   every move order the study has into a position. Replies the file does not count (too few games, or
//   added since) split what is left evenly, one part kept for any other move.
// - Where the study has two moves of ours in one position, the one learned is the one played, else the
//   first in the study's order that is not paused: one decision, answered by either.
// - Our first move, played before the opponent chose anything, is left out: it is met in every game.
// A paused position still counts as one met and not learned: pausing lines must not make the number better. Pure.
import { Chess } from 'chessops/chess';
import { positionKeyOf, type PositionKey } from '../chess/positionKey.ts';
import { repertoireCard, type CardId } from '../progress/cards.ts';
import type { CardState } from '../progress/replay.ts';
import type { Occurrence, RepertoireIndex } from '../repertoire/index.ts';
import type { Shares } from '../repertoire/replyFile.ts';
import { heldCards } from './paused.ts';
import { nodeKey } from './pools.ts';
import { knownCardsOf, statusOf } from './queue.ts';

type States = ReadonlyMap<string, CardState>;

export interface NeededMove {
  key: PositionKey;
  /** The move of ours there. */
  card: CardId;
  /** The share of games that reach it, 0 to 1. */
  reach: number;
  learned: boolean;
}

const START = positionKeyOf(Chess.default());
const turnOf = (key: string): string => key.split(' ')[1] ?? 'w';

/** A move he need not learn: taught or reviewed, of a chapter marked known, or always played for him. */
function learnedOf(index: RepertoireIndex, states: States): (card: CardId) => boolean {
  const known = knownCardsOf(index);
  return (card) => known.has(card) || states.get(card)?.suspended === true || statusOf(states.get(card)) !== 'fresh';
}

/** Each reply's share: as counted; those not counted split what is left, one part kept for any other move. */
function sharesOf(sans: readonly string[], counted: Shares | undefined): number[] {
  const missing = sans.filter((san) => counted?.get(san) === undefined).length;
  let left = 1;
  for (const share of counted?.values() ?? []) left -= share;
  return sans.map((san) => counted?.get(san) ?? Math.max(0, left) / (missing + 1));
}

/** The sides a study plays: `w`, `b`, or both, each worked out apart. */
export const sidesOf = (index: RepertoireIndex, sid: string): Set<string> => new Set(index.lines.flatMap((l) => (l.sid === sid && l.cards[0] ? [turnOf(l.cards[0].split('|')[1]!)] : [])));

export interface Reach {
  /** How often games reach each position when we play the study: 1 every game, 0 never. */
  reach: Map<PositionKey, number>;
  /** The move of ours each of our positions plays. */
  played: Map<PositionKey, CardId>;
  /** Where the games start. */
  roots: PositionKey[];
}

/** How often games reach each position of a study's chapters for one side (`w` or `b`). */
export function reachOf(index: RepertoireIndex, states: States, of: { sid: string; side: string }, replies: ReadonlyMap<PositionKey, Shares>): Reach {
  const learned = learnedOf(index, states);
  const held = heldCards(index);
  const at = (places: readonly Occurrence[]) => places.find((o) => o.sid === of.sid);
  // A position's moves in the study: ours where it is our turn, else the replies.
  const movesAt = (key: PositionKey) => {
    const moves = index.positions.get(key);
    return [...((turnOf(key) === of.side ? moves?.own : moves?.opponent) ?? [])].flatMap(([uci, places]) => (at(places) ? [{ card: repertoireCard(key, uci), at: at(places)! }] : []));
  };
  const played = new Map<PositionKey, CardId>();
  const onFrom = (key: PositionKey): { to: PositionKey; share: number }[] => {
    let moves = movesAt(key);
    let shares = [1];
    if (turnOf(key) === of.side) {
      const rank = (card: CardId) => (learned(card) ? 0 : 2) + (held.has(card) ? 1 : 0);
      moves = moves.sort((a, b) => rank(a.card) - rank(b.card)).slice(0, 1);
      if (moves[0]) played.set(key, moves[0].card);
    } else shares = sharesOf(moves.map((m) => m.at.san), replies.get(key));
    return moves.flatMap((m, i) => {
      const to = nodeKey(index, m.at.sid, m.at.cid, m.at.path);
      return to === undefined ? [] : [{ to, share: shares[i]! }];
    });
  };
  // From the game's start; in a study with no chapter from there, from each chapter's own.
  const roots = movesAt(START).length ? [START] : [...index.positions.keys()].filter((key) => movesAt(key).some((m) => m.at.path.length === 1));
  // Every position after those that lead to it, so that its reach is whole when it is passed on.
  const order: PositionKey[] = [];
  const ways = new Map<PositionKey, ReturnType<typeof onFrom>>();
  const visit = (key: PositionKey) => {
    if (ways.has(key)) return;
    const on = onFrom(key);
    ways.set(key, on);
    for (const w of on) visit(w.to);
    order.push(key);
  };
  roots.forEach(visit);
  const reach = new Map<PositionKey, number>(roots.map((key) => [key, 1]));
  for (const key of order.reverse()) for (const w of ways.get(key)!) reach.set(w.to, (reach.get(w.to) ?? 0) + (reach.get(key) ?? 0) * w.share);
  return { reach, played, roots };
}

/** Our positions of a study that games reach, the most met first, each with how often. */
export function neededMoves(index: RepertoireIndex, states: States, sid: string, replies: ReadonlyMap<PositionKey, Shares>): NeededMove[] {
  const learned = learnedOf(index, states);
  const out: NeededMove[] = [];
  for (const side of sidesOf(index, sid)) {
    const { reach, played, roots } = reachOf(index, states, { sid, side }, replies);
    for (const [key, r] of reach) {
      const card = played.get(key);
      if (card && r > 0 && !roots.includes(key)) out.push({ key, card, reach: r, learned: learned(card) });
    }
  }
  return out.sort((a, b) => b.reach - a.reach);
}

/**
 * Of the moves of ours that games ask for, the share learned, each counted by how often it is met: 0 to 1.
 * `also`: moves counted as learned too.
 */
export function neededShare(positions: readonly NeededMove[], also: ReadonlySet<CardId> = new Set()): number {
  let all = 0;
  let learned = 0;
  for (const p of positions) {
    all += p.reach;
    if (p.learned || also.has(p.card)) learned += p.reach;
  }
  return all > 0 ? learned / all : 0;
}
