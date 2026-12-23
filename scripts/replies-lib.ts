// What scripts/replies.ts works out (PLAN.md §5.321), apart from reading, asking and writing: each reply's
// share of the games at the positions where the opponent moves in a study, the most met first. Pure.
import type { PositionKey } from '../src/core/chess/positionKey.ts';
import type { CompactExplorer } from '../src/core/explorer/providers.ts';
import type { RepertoireIndex } from '../src/core/repertoire/index.ts';
import type { Shares } from '../src/core/repertoire/replyFile.ts';
import { reachOf, sidesOf, studyGraph } from '../src/core/train/needed.ts';

/** Fewer games than this say nothing (the owner, 2026-12-16): the position is left out, its replies split evenly. */
export const MIN_GAMES = 20;
/** A position met more rarely than this is left out too: its shares change nothing a reader shows. */
export const FLOOR = 1 / 100_000;

export interface Counted {
  /** The file's positions, the most met first. */
  positions: Map<PositionKey, Shares>;
  /** Positions with no answer, met at least once in 1 / FLOOR games, the most met first. */
  missing: { key: PositionKey; reach: number }[];
  /** Positions with an answer of under MIN_GAMES games, and those left out as hardly ever met. */
  thin: number;
  rare: number;
}

/** `answer`: the games at a position, undefined when not known. */
export function countReplies(index: RepertoireIndex, sid: string, answer: (key: PositionKey) => Pick<CompactExplorer, 'total' | 'moves'> | undefined): Counted {
  const known = new Map<PositionKey, Shares>();
  const unknown: PositionKey[] = [];
  let thin = 0;
  for (const [key, moves] of index.positions) {
    const sans = [...moves.opponent.values()].flatMap((places) => places.find((o) => o.sid === sid)?.san ?? []);
    if (!sans.length) continue;
    const games = answer(key);
    if (!games) unknown.push(key);
    else if (games.total < MIN_GAMES) thin++;
    else {
      const by = new Map(games.moves.map((m) => [m.san, m.games ?? 0]));
      known.set(key, new Map(sans.map((san) => [san, (by.get(san) ?? 0) / games.total])));
    }
  }
  const reach = new Map<PositionKey, number>();
  for (const side of sidesOf(index, sid)) for (const [key, r] of reachOf(studyGraph(index, new Map(), { sid, side }, known))) reach.set(key, Math.max(reach.get(key) ?? 0, r));
  const byReach = (keys: Iterable<PositionKey>) => [...keys].map((key) => ({ key, reach: reach.get(key) ?? 0 })).filter((p) => p.reach >= FLOOR).sort((a, b) => b.reach - a.reach);
  const met = byReach(known.keys());
  return { positions: new Map(met.map((p) => [p.key, known.get(p.key)!])), missing: byReach(unknown), thin, rare: known.size - met.length };
}
