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

/** A move of ours in a position of the study, or one of the opponent's with its share of the games. */
export interface OurMove {
  uci: string;
  san: string;
  card: CardId;
  /** The position it leads to. */
  to: PositionKey;
  learned: boolean;
  /** Every line it lies on is paused (§5.70). */
  held: boolean;
}
export interface Reply {
  uci: string;
  san: string;
  to: PositionKey;
  share: number;
}

/** One side of a study by position, over every chapter and move order. */
export interface StudyGraph {
  /** Our moves there, the one played first: a learned one, else the first in the study's order not paused. */
  ours(key: PositionKey): OurMove[];
  /** The replies the study has there. */
  replies(key: PositionKey): Reply[];
  turn(key: PositionKey): 'ours' | 'theirs';
  /** Where the games start: the game's start, or, in a study with no chapter from there, each chapter's own. */
  roots: PositionKey[];
}

/** A study's moves for one side (`w` or `b`), each position worked out once. */
export function studyGraph(index: RepertoireIndex, states: States, of: { sid: string; side: string }, replies: ReadonlyMap<PositionKey, Shares>): StudyGraph {
  const learned = learnedOf(index, states);
  const held = heldCards(index);
  const at = (places: readonly Occurrence[]) => places.find((o) => o.sid === of.sid);
  const turn = (key: PositionKey) => (turnOf(key) === of.side ? 'ours' : 'theirs');
  const movesAt = (key: PositionKey) => {
    const moves = index.positions.get(key);
    return [...((turn(key) === 'ours' ? moves?.own : moves?.opponent) ?? [])].flatMap(([uci, places]) => {
      const o = at(places);
      const to = o && nodeKey(index, o.sid, o.cid, o.path);
      return o && to !== undefined ? [{ uci, san: o.san, to, at: o }] : [];
    });
  };
  const ourMemo = new Map<PositionKey, OurMove[]>();
  const replyMemo = new Map<PositionKey, Reply[]>();
  const ours = (key: PositionKey) => {
    let out = ourMemo.get(key);
    if (!out) {
      const rank = (m: OurMove) => (m.learned ? 0 : 2) + (m.held ? 1 : 0);
      out = movesAt(key).map(({ uci, san, to }) => {
        const card = repertoireCard(key, uci);
        return { uci, san, to, card, learned: learned(card), held: held.has(card) };
      });
      ourMemo.set(key, out.sort((a, b) => rank(a) - rank(b)));
    }
    return out;
  };
  const repliesAt = (key: PositionKey) => {
    let out = replyMemo.get(key);
    if (!out) {
      const moves = movesAt(key);
      const shares = sharesOf(moves.map((m) => m.san), replies.get(key));
      replyMemo.set(key, (out = moves.map(({ uci, san, to }, i) => ({ uci, san, to, share: shares[i]! }))));
    }
    return out;
  };
  const roots = movesAt(START).length ? [START] : [...index.positions.keys()].filter((key) => movesAt(key).some((m) => m.at.path.length === 1));
  return { ours, replies: repliesAt, turn, roots };
}

/**
 * How often games reach each position when we play the study (1 every game, 0 never), from its roots; or
 * from one position on (`from`), every game counted as reaching it. `skip`: replies left out; `next`: it
 * is the opponent's first move from there (§5.337).
 */
export function reachOf(graph: StudyGraph, from?: PositionKey, skip: (san: string, next: boolean) => boolean = () => false): Map<PositionKey, number> {
  const first = from !== undefined && graph.turn(from) === 'ours' ? graph.ours(from)[0]?.to : from;
  const onFrom = (key: PositionKey): { to: PositionKey; share: number }[] =>
    graph.turn(key) === 'ours' ? graph.ours(key).slice(0, 1).map((m) => ({ to: m.to, share: 1 })) : graph.replies(key).filter((r) => !skip(r.san, key === first));
  const roots = from === undefined ? graph.roots : [from];
  // Every position after those that lead to it, so that its reach is whole when it is passed on.
  const order: PositionKey[] = [];
  const ways = new Map<PositionKey, { to: PositionKey; share: number }[]>();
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
  return reach;
}

/** Our positions among `reach`, the most met first, each with how often; a study's own start left out. */
export function neededAt(graph: StudyGraph, reach: ReadonlyMap<PositionKey, number>): NeededMove[] {
  const out: NeededMove[] = [];
  for (const [key, r] of reach) {
    const ours = graph.turn(key) === 'ours' ? graph.ours(key)[0] : undefined;
    if (ours && r > 0 && !graph.roots.includes(key)) out.push({ key, card: ours.card, reach: r, learned: ours.learned });
  }
  return out.sort((a, b) => b.reach - a.reach);
}

/** Our positions of a study that games reach, the most met first, each with how often. */
export function neededMoves(index: RepertoireIndex, states: States, sid: string, replies: ReadonlyMap<PositionKey, Shares>): NeededMove[] {
  return [...sidesOf(index, sid)]
    .flatMap((side) => {
      const graph = studyGraph(index, states, { sid, side }, replies);
      return neededAt(graph, reachOf(graph));
    })
    .sort((a, b) => b.reach - a.reach);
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
