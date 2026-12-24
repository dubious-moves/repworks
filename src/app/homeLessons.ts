// The home's next line with lessons (PLAN.md §5.320): each checklist's first line that is not finished (a win at
// every level) and has new lessons on it, by the same list the line itself shows.
import { computed } from '@preact/signals';
import { completedPresets, PRESET_ORDER, type ShownLine } from '../core/games/checklist.ts';
import type { Lesson } from '../core/lessons/lesson.ts';
import { nextLessonLine } from '../core/lessons/lists.ts';
import { checklistViews, type ChecklistView } from './checklist.ts';
import { ideasReady, lessonsOfLine } from './ideas.ts';
import { lessonsWaitingNow } from './lessons.ts';
import { practiceResults } from './repertoireCheck.ts';

export interface LineWithLessons {
  view: ChecklistView;
  line: ShownLine;
  lessons: Lesson[];
}

/** One line a checklist, in the checklists' order; none until the idea cards are read (a lesson can stand on a line by its card alone). */
function nextLines(waiting: ReadonlySet<Lesson>): LineWithLessons[] {
  if (!waiting.size || !ideasReady.value) return [];
  const won = new Map<string, { res: string; preset?: string }[]>();
  for (const r of practiceResults.value) won.set(r.key, [...(won.get(r.key) ?? []), r]);
  const finished = (l: ShownLine) => l.gone || completedPresets(won.get(l.v.leafKey) ?? []).size === PRESET_ORDER.length;
  return checklistViews.value.flatMap((view) => {
    const next = nextLessonLine(view.lines, finished, (l) => lessonsOfLine({ sid: view.sid, side: view.color, line: l.v.lineUci }), waiting);
    return next ? [{ view, ...next }] : [];
  });
}

/** The home's: by the new lessons it doesn't name itself. */
export const linesWithLessons = computed(() => nextLines(new Set(lessonsWaitingNow.value.later)));

/** The checklist's (§5.328): by every lesson new or due again. That line's lessons stand open there, the others' folded. */
export const currentLessonLines = computed(() => {
  const { fresh, due, later } = lessonsWaitingNow.value;
  return nextLines(new Set([...fresh, ...due, ...later]));
});
