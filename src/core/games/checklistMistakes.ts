// A checklist line's saved mistakes (PLAN.md §5.273): the game cards saved from a game drilled for
// the line (Easy, Medium or Hard), found by the leaf key the item carries, with how far they are
// learned and the session's queue over them alone. Pure.
import { Chess } from 'chessops/chess';
import { positionKeyOf } from '../chess/positionKey.ts';
import { parseUciMove } from '../chess/uci.ts';
import type { CardState } from '../progress/replay.ts';
import type { CardRank } from '../progress/events.ts';
import type { CardId } from '../progress/cards.ts';
import { gameQueue, isNew, type DeckCard, type QueueDay } from './deck.ts';

/** The leaf key of a checklist line given by its moves (UCI from the start): what a saved item carries; undefined when a move is illegal. */
export function leafKeyOfLine(line: readonly string[]): string | undefined {
  const pos = Chess.default();
  for (const uci of line) {
    const move = parseUciMove(pos, uci);
    if (!move) return undefined;
    pos.play(move);
  }
  return positionKeyOf(pos);
}

/** The deck's cards saved from games drilled for the checklist line whose leaf key is `leaf`. */
export const linkedCards = (deck: readonly DeckCard[], leaf: string): DeckCard[] => deck.filter((c) => 'checklist' in c.item && c.item.checklist === leaf);

export interface LineMistakes {
  /** The cards of the line, those reviewed at least once, and those never reviewed. */
  cards: number;
  learned: number;
  toLearn: number;
  /** Reviewed cards due today. */
  due: number;
  /** The cards by the level they were saved from (`easy`, `medium`, `hard`, `storm`; `other` for none). */
  byPreset: Record<string, number>;
}

/** How far the cards are learned on `day`, and how many are due. */
export function lineMistakes(cards: readonly DeckCard[], states: ReadonlyMap<string, CardState>, day: QueueDay): LineMistakes {
  const byPreset: Record<string, number> = {};
  let toLearn = 0;
  for (const c of cards) {
    if (isNew(states.get(c.card))) toLearn++;
    const p = 'preset' in c.item && c.item.preset ? c.item.preset : 'other';
    byPreset[p] = (byPreset[p] ?? 0) + 1;
  }
  const q = lineQueue(cards, states, day);
  return { cards: cards.length, learned: cards.length - toLearn, toLearn, due: q.due.length, byPreset };
}

/**
 * The session over the cards alone: the due ones first (by rank, then when they fell due), then every
 * new one, past the daily limit: the user saved them from games they chose to drill (as an idea
 * deck's cards are, §5.271), by rank then the size of the drop.
 */
export function lineQueue(cards: readonly DeckCard[], states: ReadonlyMap<string, CardState>, day: QueueDay, rank?: (card: CardId) => CardRank): { due: DeckCard[]; fresh: DeckCard[] } {
  const q = gameQueue(cards, states, day, Infinity, rank);
  return { due: q.due, fresh: q.fresh };
}

/**
 * "Review all" (§5.275): `lineQueue`'s cards, then every other card already learned, the one due
 * soonest first; suspended cards stay out. Reviewed early, a card is recorded as any early review is.
 */
export function lineQueueAll(cards: readonly DeckCard[], states: ReadonlyMap<string, CardState>, day: QueueDay, rank?: (card: CardId) => CardRank): DeckCard[] {
  const q = lineQueue(cards, states, day, rank);
  const asked = new Set([...q.due, ...q.fresh].map((c) => c.card));
  const rest = cards.filter((c) => !asked.has(c.card) && !isNew(states.get(c.card)) && !states.get(c.card)!.suspended);
  rest.sort((a, b) => (states.get(a.card)!.card.due ?? 0) - (states.get(b.card)!.card.due ?? 0));
  return [...q.due, ...q.fresh, ...rest];
}
