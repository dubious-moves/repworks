// Look-alikes (PLAN.md §5.322): pairs of positions that look alike and ask different moves, both asked one
// after the other. Pure. No pair is found yet, so the session it plans is empty.
import type { CardState } from '../progress/replay.ts';
import type { Line, RepertoireIndex } from '../repertoire/index.ts';
import type { SessionPlan } from './plan.ts';

/** The session over the pairs with one position on `lines` (a checklist line's) and both learned. */
export function twinsPlan(_index: RepertoireIndex, _states: ReadonlyMap<string, CardState>, _lines: readonly Line[]): SessionPlan {
  return { lines: [] };
}
