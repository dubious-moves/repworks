// A move's score at equal Elo beside its score in the games, for the audit's tools (the owner, 2026-12-16, about 08:45 UTC:
// "If a win rate is connected to elo, it needs to be flagged. "Equal elo" should also be part of the comparison. In
// repworks, 7. h4 seem to perform significantly better than the rest."). The score is the app's own (PLAN.md §5.126,
// src/core/explorer/equal.ts `equalScore`): the move's results with the rating gap between its players and their opponents
// taken out, on Lichess's curve. A local index records no ratings, so the ratings, and the games they are averaged over,
// are always Lichess's explorer's (under his filter): a score at equal Elo is set beside Lichess's own score for the same
// games, never beside a local index's, and said so.
//
// `ELO` marks a score that leans on the rating gap: the games' score and the score at equal Elo differ by `points` or
// more, and by `z` or more of the score's standard error (its own wins, draws and losses). Pure.
import { equalScore, followPrior, isEqual, type EqualBefore } from '../../src/core/explorer/equal.ts';
import type { CompactExplorer } from '../../src/core/explorer/providers.ts';
import type { Side } from '../../src/core/explorer/search.ts';

/** When a games score leans on the rating gap: the two differ by `points`+ and by `z`+ standard errors of the games' score. */
export const ELO_FLAG = { points: 2, z: 2 };

export interface EloRead {
  /** The mover's score in Lichess's games (wins and half the draws), in percent, and how many. */
  raw: number;
  games: number;
  /** At equal Elo, in percent; absent with `missing`. */
  equal?: number;
  /** The players' average rating less their opponents'. */
  gap?: number;
  /** The games' score's standard error, in points. */
  se?: number;
  /** The score leans on the rating gap (ELO_FLAG). */
  elo?: boolean;
  /** Why there is no score at equal Elo: no rating (`unrated`), nothing rated after the move (`none`), most games after it by another order (`inflow`). */
  missing?: string;
}

/** A move's games and rating, as Lichess's explorer gives them. */
type Move = CompactExplorer['moves'][number] & { rating?: number };

/**
 * The read of `m` (a move at a position, the mover `turn`) from Lichess's answers: `child` the position after it, `before`
 * the position before when most games after it came by another order (equal.ts).
 */
export function eloRead(m: Move | undefined, child: CompactExplorer | undefined, turn: Side, before?: EqualBefore, bars = ELO_FLAG): EloRead | undefined {
  if (!m) return undefined;
  const white = m.white ?? 0;
  const draws = m.draws ?? 0;
  const black = m.black ?? 0;
  const games = white + draws + black;
  if (!games) return undefined;
  const wins = turn === 'w' ? white : black;
  const mean = (wins + draws / 2) / games;
  const raw = 100 * mean;
  const se = 100 * Math.sqrt(Math.max(0, (wins + draws / 4) / games - mean * mean) / games);
  const eq = equalScore({ white, draws, black, ...(typeof m.rating === 'number' ? { rating: m.rating } : {}) }, child, turn, before, 'lichess');
  if (!isEqual(eq)) return { raw, games, se, missing: eq };
  const equal = 100 * eq.score;
  const diff = Math.abs(raw - equal);
  return { raw, games, se, equal, gap: eq.gap, ...(diff >= bars.points && diff >= bars.z * se ? { elo: true } : {}) };
}

/** The position before, for a move whose position after has most of its games from another order: the reply that led here and the filter's prior. */
export function beforeOf(here: CompactExplorer, parent: CompactExplorer | undefined, led: string, ratings: readonly number[]): EqualBefore | undefined {
  const m = parent?.moves.find((x) => x.san === led) as Move | undefined;
  if (!m) return undefined;
  return { here, led: { san: led, games: m.games, ...(typeof m.rating === 'number' ? { rating: m.rating } : {}) }, known: [], prior: followPrior(ratings.length) };
}

const p1 = (x: number) => `${x.toFixed(1)}%`;
const signed = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(Math.round(n))}`;

/** A read in words, its source named: "Lichess 57.4% on 431, at equal Elo 55.0% (its players +31) ELO". */
export function eloText(r: EloRead | undefined, unavailable = 'not in Lichess\'s games'): string {
  if (!r) return `equal Elo not available (${unavailable})`;
  const base = `Lichess ${p1(r.raw)} on ${r.games.toLocaleString('en')}`;
  if (r.equal === undefined) return `${base}, equal Elo not available (${r.missing === 'unrated' ? 'no rating' : r.missing === 'inflow' ? 'most games after it came by another order' : 'nothing rated after it'})`;
  return `${base}, at equal Elo ${p1(r.equal)} (its players ${signed(r.gap ?? 0)})${r.elo ? ' ELO' : ''}`;
}
