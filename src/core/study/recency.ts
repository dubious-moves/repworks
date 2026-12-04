// The home's studies by recency (PLAN.md §5.252, the owner's request of 2026-12-04): the study
// opened last first. When each study was last opened is kept per device (localStorage), as
// `{ "<sid>": <ms since the epoch> }`; a study never opened on the device comes after the others,
// by name.

/** When each study was last opened on this device, by its ID. */
export type OpenedAt = Readonly<Record<string, number>>;

/** How many studies are remembered: the oldest beyond it are forgotten (a deleted study's too). */
export const OPENED_KEPT = 200;

/** The record as stored; anything that can't be read is an empty one, a bad entry left out. */
export function readOpened(raw: string | null): Record<string, number> {
  if (!raw) return {};
  try {
    const v: unknown = JSON.parse(raw);
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    const out: Record<string, number> = {};
    for (const [sid, t] of Object.entries(v)) if (typeof t === 'number' && Number.isFinite(t)) out[sid] = t;
    return out;
  } catch {
    return {};
  }
}

/** The record with `sids` opened at `now`, at most `OPENED_KEPT` of them, the latest kept. */
export function stampOpened(opened: OpenedAt, sids: readonly string[], now: number): Record<string, number> {
  const next: Record<string, number> = { ...opened };
  for (const sid of sids) next[sid] = now;
  const entries = Object.entries(next);
  if (entries.length <= OPENED_KEPT) return next;
  return Object.fromEntries(entries.sort((a, b) => b[1] - a[1]).slice(0, OPENED_KEPT));
}

/** The rows, the one opened last first; those never opened after them, by name. */
export function byRecency<T extends { id: string; name: string }>(rows: readonly T[], opened: OpenedAt): T[] {
  const at = (r: T) => (Object.hasOwn(opened, r.id) ? opened[r.id]! : -Infinity);
  return [...rows].sort((a, b) => {
    const ta = at(a);
    const tb = at(b);
    return ta !== tb ? (tb > ta ? 1 : -1) : a.name.localeCompare(b.name);
  });
}
