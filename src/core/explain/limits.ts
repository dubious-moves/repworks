// How much of the owner's Claude plan is used (PLAN.md §5.342), as Claude Code says it after each answer, and whether
// anything more may be asked: nothing that could be billed beside the plan. Shared by the helper, which decides, and the
// app, which shows it. Pure: the time is passed in.

export interface PlanWindow {
  /** How full, 0 to 1. */
  used: number;
  /** When it starts again, ms. */
  resets: number;
}
export interface Limits {
  windows: Record<string, PlanWindow>;
  /** The last request was past the plan: no more until this time, ms. */
  pastUntil?: number;
}

/** A window this full is not asked into. */
export const FULL = 0.97;

const WORD: Record<string, string> = { five_hour: 'five-hour', seven_day: 'weekly' };
const nameOf = (window: string) => WORD[window] ?? window.replaceAll('_', ' ');
const clock = (ms: number) => new Date(ms).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' });

/** Why nothing may be asked now, or undefined. */
export function spent(l: Limits | undefined, now: number): string | undefined {
  if (!l) return undefined;
  if (l.pastUntil !== undefined && l.pastUntil > now) return `The last answer was past your plan’s limit, so it may have counted as paid extra usage. Nothing more is asked until ${clock(l.pastUntil)}.`;
  for (const [name, w] of Object.entries(l.windows)) {
    if (w.used >= FULL && w.resets > now) return `Your plan’s ${nameOf(name)} limit is ${Math.round(w.used * 100)}% used: nothing is asked until it starts again, ${clock(w.resets)}.`;
  }
  return undefined;
}

/** Claude Code's `rate_limit_event`, read onto what was known. */
export function readLimits(info: unknown, was: Limits | undefined, now: number): Limits {
  const i = (info ?? {}) as { resetsAt?: unknown; isUsingOverage?: unknown; unifiedWindows?: unknown };
  const windows: Limits['windows'] = { ...was?.windows };
  for (const [name, w] of Object.entries((i.unifiedWindows ?? {}) as Record<string, { utilization?: unknown; resetsAt?: unknown }>)) {
    if (typeof w?.utilization === 'number' && typeof w.resetsAt === 'number') windows[name] = { used: w.utilization, resets: w.resetsAt * 1000 };
  }
  if (i.isUsingOverage !== true) return { windows };
  // Past the plan: until the window named starts again, or an hour when none is.
  return { windows, pastUntil: typeof i.resetsAt === 'number' ? i.resetsAt * 1000 : now + 3_600_000 };
}

/** "five-hour limit 15% used, weekly limit 56% used"; '' when nothing is known. */
export const usedWords = (l: Limits | undefined): string =>
  Object.entries(l?.windows ?? {})
    .map(([name, x]) => `${nameOf(name)} limit ${Math.round(x.used * 100)}% used`)
    .join(', ');
