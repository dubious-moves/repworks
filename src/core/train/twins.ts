// Look-alikes (PLAN.md §5.322): positions of ours that differ in the opponent's pieces alone, by a move of
// theirs at most, and ask different moves of us, asked one after the other. A session over a checklist line's
// own: each position with one in the line that he has learned too. Nothing is graded. Pure.
import type { PositionKey } from '../chess/positionKey.ts';
import type { CardId } from '../progress/cards.ts';
import type { CardState } from '../progress/replay.ts';
import { optionalLines } from '../repertoire/choices.ts';
import type { Line, RepertoireIndex } from '../repertoire/index.ts';
import { cardLine, drillLines } from './mistakes.ts';
import { differenceWords, lookAlikePairs, MOST_NAMED, squaresApart, squaresOf, type LookAlikePair } from './nearby.ts';
import type { SessionPlan } from './plan.ts';
import { statusOf } from './queue.ts';

export interface TwinsOf {
  sid: string;
  side: 'white' | 'black';
  /** The checklist line's lines, and how many moves lead to its end: only positions from there on are its own. */
  lines: readonly Line[];
  from: number;
}

const keyOf = (card: CardId): PositionKey => card.split('|')[1] as PositionKey;

/** The checklist line's look-alikes, both learned, neither paused nor on an alternative's lines alone (§5.335). */
export function twinPairs(index: RepertoireIndex, states: ReadonlyMap<string, CardState>, of: TwinsOf): LookAlikePair[] {
  const among = new Set<string>();
  for (const l of of.lines) l.cards.forEach((c, i) => l.plies[i]! >= of.from && among.add(keyOf(c)));
  if (!among.size) return [];
  const walked = new Set<CardId>();
  const optional = optionalLines(index, (c) => statusOf(states.get(c)) !== 'fresh', (c) => states.get(c)?.suspended === true);
  for (const l of index.lines) if (l.sid === of.sid && !l.paused && !optional.has(l)) for (const c of l.cards) walked.add(c);
  const known = (card: CardId) => {
    const state = states.get(card);
    return walked.has(card) && !state?.suspended && statusOf(state) !== 'fresh';
  };
  return lookAlikePairs(index, of.sid, of.side === 'black' ? 'b' : 'w', { among, known });
}

/**
 * The pairs as sets, each position once: a position with two look-alikes makes a set of three. What is missed
 * most comes first, among the sets and in each; in a set the next is the last one's own look-alike where it has one left.
 */
export function twinSets(pairs: readonly LookAlikePair[], lapsesOf: (card: CardId) => number): CardId[][] {
  const next = new Map<CardId, CardId[]>();
  const add = (a: CardId, b: CardId) => void (next.get(a) ?? next.set(a, []).get(a)!).push(b);
  for (const { a, b } of pairs) {
    add(a.card, b.card);
    add(b.card, a.card);
  }
  const byLapses = (x: CardId, y: CardId) => lapsesOf(y) - lapsesOf(x) || (x < y ? -1 : 1);
  const left = new Set([...next.keys()].sort(byLapses));
  const out: CardId[][] = [];
  for (const first of left) {
    const set = [first];
    left.delete(first);
    for (;;) {
      const from = [set[set.length - 1]!, ...set].map((c) => next.get(c)!.filter((x) => left.has(x))).find((l) => l.length);
      if (!from) break;
      const card = from.sort(byLapses)[0]!;
      set.push(card);
      left.delete(card);
    }
    out.push(set);
  }
  return out;
}

/** What sets a position apart from the one asked before it. */
export interface TwinMark {
  squares: string[];
  words: string;
  /** How many differences the words name. */
  count: number;
}

export interface TwinsPlan extends SessionPlan {
  /** By position: every one but the first of its set. */
  marks: Map<PositionKey, TwinMark>;
}

/** A session is short: whole sets, up to about this many positions. The next one goes on from there. */
export const ROUND_POSITIONS = 10;

/** The sets dealt out into sessions, in their order. */
export function twinRounds(sets: readonly CardId[][]): CardId[][][] {
  const out: CardId[][][] = [];
  let n = ROUND_POSITIONS;
  for (const set of sets) {
    if (n + set.length > ROUND_POSITIONS && n > 0) {
      out.push([]);
      n = 0;
    }
    out[out.length - 1]!.push(set);
    n += set.length;
  }
  return out;
}

/** A session over a checklist line's look-alikes, set after set: the `round`th, past the last from the first again. */
export function twinsPlan(index: RepertoireIndex, states: ReadonlyMap<string, CardState>, of: TwinsOf, round = 0): TwinsPlan {
  const marks = new Map<PositionKey, TwinMark>();
  const rounds = twinRounds(twinSets(twinPairs(index, states, of), (card) => states.get(card)?.card.lapses ?? 0));
  const sets = rounds.length ? rounds[round % rounds.length]! : [];
  const items = sets.flatMap((set) =>
    set.flatMap((card, i) => {
      const at = cardLine(index, card);
      if (i) marks.set(keyOf(card), markOf(keyOf(set[i - 1]!), keyOf(card), of.side));
      return at ? [{ card, line: at.line, ply: at.ply }] : [];
    }),
  );
  return { lines: drillLines(items), marks };
}

/** How the position `there` differs from `here`: the squares, and the words. */
export function markOf(here: PositionKey, there: PositionKey, side: 'white' | 'black'): TwinMark {
  const words = differenceWords(here, there, side);
  return { squares: squaresApart(squaresOf(here), squaresOf(there)) ?? [], words: words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')}, and ${words.at(-1)!}`, count: words.length };
}

/** What differs, said after `why` the other one's move was right there (§5.338): a long list is left to the circles on the board. */
export function apartWords(lead: 'Now' | 'Here:', mark: TwinMark, why = ''): string {
  if (!why) return `${lead} ${mark.words}.`;
  return `${why} ${mark.count > MOST_NAMED ? 'What differs is circled.' : `${lead} ${mark.words}.`}`;
}
