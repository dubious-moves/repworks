// Position tabs on the study page (PLAN.md §5.282): the open study's tabs, kept in localStorage per
// device like the home's order (nothing is synced). The active tab follows the move shown; a tab
// chosen goes to its place, in the open chapter at once, in another chapter by opening it there;
// the study opened again from its card comes back at the active tab.
import { batch, computed, effect, signal } from '@preact/signals';
import { closeTab as closed, follow, inChapters, openTab as opened, placeOf, readTabs, selectTab, type PositionTabs, type TabsByStudy } from '../core/study/positionTabs.ts';
import { nearest } from '../core/study/navigate.ts';
import { nodeAt } from '../core/study/tree.ts';
import { at, chapter, SCRATCH, study } from './editor.ts';
import { keepHere, mode, open } from './mode.ts';

const KEY = 'repworks.position-tabs';

function read(): Record<string, PositionTabs> {
  try {
    return readTabs(localStorage.getItem(KEY));
  } catch {
    return {};
  }
}

const all = signal<TabsByStudy>(read());

addEventListener('storage', (e) => {
  if (e.key === KEY) all.value = read();
});

function write(sid: string, t: PositionTabs | undefined): void {
  const next: Record<string, PositionTabs> = { ...all.peek() };
  if (t) next[sid] = t;
  else delete next[sid];
  all.value = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Kept for this page only.
  }
}

/** The open study's tabs (none on the analysis board), those of deleted chapters left out. */
export const tabsHere = computed((): PositionTabs | undefined => {
  const s = study.value;
  const t = s && s.sid !== SCRATCH ? all.value[s.sid] : undefined;
  return t && s ? inChapters(t, s.chapters.map((c) => c.id)) : undefined;
});

// A study come back to with no chapter or move asked for (its card on the home page) opens at its
// active tab, where it was left, rather than at its first chapter's start, which would take that
// tab's place. A chapter or a move asked for (a link, Find a line, training's Study) is shown, and
// the active tab follows it.
let entered: string | undefined;
effect(() => {
  const m = mode.value;
  const sid = m.name === 'chapter' && m.sid !== SCRATCH ? m.sid : undefined;
  const coming = sid !== entered;
  entered = sid;
  if (!sid || !coming || m.name !== 'chapter' || m.cid || m.at) return;
  const t = all.peek()[sid];
  const tab = t?.tabs[t.active];
  if (tab) keepHere({ name: 'chapter', sid, cid: tab.cid, ...(tab.at.length ? { at: tab.at } : {}) });
});

/** The move shown as a tab's place, once its chapter is read and the move is in it. */
function here() {
  const s = study.peek();
  const c = chapter.peek();
  const path = at.peek();
  if (!s || !c || s.sid === SCRATCH || c.id !== s.cid || !nodeAt(c, path)) return undefined;
  return { sid: s.sid, place: placeOf(c, path) };
}

// The active tab follows the move shown. The tabs themselves are read without subscribing: a tab
// chosen must not be written over by the place being left before its own is shown.
effect(() => {
  void study.value;
  void chapter.value;
  void at.value;
  const h = here();
  const t = h && tabsHere.peek();
  if (!h || !t) return;
  const next = follow(t, h.place);
  if (next !== t) write(h.sid, next);
});

/** A new tab at the move shown; the tab left keeps its place. False at the most tabs. */
export function newTab(): boolean {
  const h = here();
  if (!h) return false;
  const next = opened(tabsHere.peek(), h.place);
  if (!next) return false;
  write(h.sid, next);
  return true;
}

/** Tab `i` (from 0) shown, at its place. */
export function showTab(i: number): void {
  const s = study.peek();
  const t = tabsHere.peek();
  const next = t && selectTab(t, i);
  if (!s || !next || i === t.active) return;
  goToTab(s.sid, next);
}

/** Tab `i` closed; the active one's neighbour shown when it was that. */
export function closeTab(i: number): void {
  const s = study.peek();
  const t = tabsHere.peek();
  if (!s || !t) return;
  const next = closed(t, i);
  if (next && i === t.active) goToTab(s.sid, next);
  else write(s.sid, next);
}

function goToTab(sid: string, t: PositionTabs): void {
  const tab = t.tabs[t.active]!;
  const c = chapter.peek();
  batch(() => {
    write(sid, t);
    if (c && c.id === tab.cid && study.peek()?.cid === tab.cid) at.value = nearest(c, tab.at);
    else open({ name: 'chapter', sid, cid: tab.cid, at: tab.at });
  });
}
