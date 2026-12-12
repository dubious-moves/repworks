// Position tabs on the study page (PLAN.md §5.282, the owner's request of 2026-12-12): positions in
// far-apart branches, or other chapters of the study, compared by switching between them. A tab is
// a place (a chapter and a move); the active tab follows the moves shown, the others stay where
// they were left until opened again. Kept per device (localStorage), per study, as
// `{ "<sid>": { "tabs": [{ "cid", "at", "label" }], "active": <index> } }`; nothing is synced.
import type { Position } from 'chessops/chess';
import { lineText } from './search.ts';
import type { Chapter } from './model.ts';
import { positionAt, startPosition, type Path } from './tree.ts';

export interface PositionTab {
  cid: string;
  /** The moves from the chapter's start; [] the start. */
  at: string[];
  /** The tab's name: the move ("12. Nf3", "12... Nf6") or "Start", made while it was shown. */
  label: string;
  /** Its moves as movetext, for the tab's tooltip: "1. e4 c5 2. Nf3". */
  line: string;
}

export interface PositionTabs {
  tabs: PositionTab[];
  active: number;
}

/** The tabs of each study, by its ID: a study has none until a tab is opened in it. */
export type TabsByStudy = Readonly<Record<string, PositionTabs>>;

/** At most this many tabs in a study: the keys 1 to 9 reach each. */
export const MAX_TABS = 9;

const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

function readTab(v: unknown): PositionTab | undefined {
  const t = v as Partial<PositionTab> | null;
  if (!t || typeof t !== 'object' || typeof t.cid !== 'string' || !strings(t.at)) return undefined;
  return { cid: t.cid, at: t.at, label: typeof t.label === 'string' ? t.label : '', line: typeof t.line === 'string' ? t.line : '' };
}

/** The record as stored; anything that can't be read is left out, a study with fewer than two tabs too. */
export function readTabs(raw: string | null): Record<string, PositionTabs> {
  if (!raw) return {};
  try {
    const v: unknown = JSON.parse(raw);
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    const out: Record<string, PositionTabs> = {};
    for (const [sid, entry] of Object.entries(v)) {
      const e = entry as Partial<PositionTabs> | null;
      if (!e || !Array.isArray(e.tabs)) continue;
      const tabs = e.tabs.map(readTab).filter((t): t is PositionTab => !!t).slice(0, MAX_TABS);
      if (tabs.length < 2) continue;
      const active = typeof e.active === 'number' && Number.isInteger(e.active) && e.active >= 0 && e.active < tabs.length ? e.active : 0;
      out[sid] = { tabs, active };
    }
    return out;
  } catch {
    return {};
  }
}

/** The tab for `path` of `chapter`: its label and line made from the chapter's moves. */
export function placeOf(chapter: Chapter, path: Path): PositionTab {
  const start = startPosition(chapter);
  const before: Position | undefined = path.length ? positionAt(chapter, path.slice(0, -1)) : undefined;
  const san = path.at(-1);
  const label = san && before ? `${before.fullmoves}${before.turn === 'white' ? '.' : '...'} ${san}` : 'Start';
  return { cid: chapter.id, at: [...path], label, line: start ? lineText(start, path) : path.join(' ') };
}

const samePlace = (a: PositionTab, b: PositionTab) =>
  a.cid === b.cid && a.label === b.label && a.line === b.line && a.at.length === b.at.length && a.at.every((san, i) => san === b.at[i]);

/** The active tab moved to `place` (the move shown): the same tabs when it is there already. */
export function follow(t: PositionTabs, place: PositionTab): PositionTabs {
  const now = t.tabs[t.active];
  if (!now || samePlace(now, place)) return t;
  return { tabs: t.tabs.map((tab, i) => (i === t.active ? place : tab)), active: t.active };
}

/**
 * A new tab at `place` (the move shown), made the active one: the tab left keeps its position.
 * With no tabs yet, the first two: the position left, and the new one. Undefined at `MAX_TABS`.
 */
export function openTab(t: PositionTabs | undefined, place: PositionTab): PositionTabs | undefined {
  if (!t) return { tabs: [place, place], active: 1 };
  if (t.tabs.length >= MAX_TABS) return undefined;
  const tabs = t.tabs.map((tab, i) => (i === t.active ? place : tab));
  return { tabs: [...tabs, place], active: tabs.length };
}

/** Tab `i` made the active one; undefined when there is none. */
export function selectTab(t: PositionTabs, i: number): PositionTabs | undefined {
  return i >= 0 && i < t.tabs.length ? { tabs: t.tabs, active: i } : undefined;
}

/**
 * Tab `i` closed: the active one, when it was that, its neighbour (the one before, else the one
 * after); undefined, no tabs at all, when one would be left.
 */
export function closeTab(t: PositionTabs, i: number): PositionTabs | undefined {
  if (i < 0 || i >= t.tabs.length) return t;
  const tabs = t.tabs.filter((_, j) => j !== i);
  if (tabs.length < 2) return undefined;
  const active = t.active > i || (t.active === i && i > 0) ? t.active - 1 : t.active;
  return { tabs, active: Math.min(active, tabs.length - 1) };
}

/** The tabs with those of chapters no longer in the study left out (undefined when fewer than two stay). */
export function inChapters(t: PositionTabs, cids: readonly string[]): PositionTabs | undefined {
  const keep = t.tabs.map((tab, i) => ({ tab, i })).filter((x) => cids.includes(x.tab.cid));
  if (keep.length === t.tabs.length) return t;
  if (keep.length < 2) return undefined;
  const active = keep.findIndex((x) => x.i === t.active);
  return { tabs: keep.map((x) => x.tab), active: active >= 0 ? active : 0 };
}
