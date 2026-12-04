// When each study was last opened on this device (PLAN.md §5.252), for the home's order: any page
// of one study (the study, its training, its idea cards, its checklist, its coverage) opens it, and
// so does importing it. Kept in localStorage, per device, like the theme: nothing is synced.
import { effect, signal } from '@preact/signals';
import { readOpened, stampOpened, type OpenedAt } from '../core/study/recency.ts';
import { mode } from './mode.ts';

const KEY = 'repworks.study-opened';

function read(): OpenedAt {
  try {
    return readOpened(localStorage.getItem(KEY));
  } catch {
    return {};
  }
}

/** When each study was last opened on this device, by its ID. */
export const studyOpened = signal<OpenedAt>(read());

/** `sids` opened now. */
export function noteStudiesOpened(sids: readonly string[]): void {
  if (sids.length === 0) return;
  const next = stampOpened(studyOpened.peek(), sids, Date.now());
  studyOpened.value = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Kept for this page only.
  }
}

/** Every page of one study notes it opened, as it is shown. */
export function trackStudyOpens(): void {
  // Another tab's opens, so its home is in the same order.
  addEventListener('storage', (e) => {
    if (e.key === KEY) studyOpened.value = read();
  });
  // Noted on coming to a study's pages, not again at each move stepped through on them.
  let shown: string | undefined;
  effect(() => {
    const m = mode.value as { sid?: unknown };
    const sid = typeof m.sid === 'string' && m.sid ? m.sid : undefined;
    if (sid && sid !== shown) noteStudiesOpened([sid]);
    shown = sid;
  });
}
