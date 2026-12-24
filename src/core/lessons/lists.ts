// The lesson lists by chapter, and the home's next line with lessons (PLAN.md §5.320). He learns chapter by
// chapter, branch by branch: a study's list stands in parts, one a chapter, the part he works in open, and the
// home points at one line of his checklist instead of counting every chapter's new lessons. A lesson across chapters
// (`general`, §5.327) belongs to no branch: it is on no checklist line, and stands first here, in a part of its own. Pure.
import type { Lesson } from './lesson.ts';
import type { LessonProgress } from './progress.ts';

/** A chapter's lessons on a study's list. */
export interface LessonPart {
  /** The chapter as `<sid>/<cid>`; undefined for the lessons across chapters, and for those whose chapter is not among the given ones. */
  chapter?: string;
  /** The lessons across chapters (§5.327). */
  general?: true;
  /** Its lessons, in the order given. */
  lessons: Lesson[];
  fresh: number;
  due: number;
  /** Every one done, none due again. */
  done: boolean;
  /** The part he works in: the one holding the lesson opened last; the first part when none was opened. */
  open: boolean;
}

/** The part of the lessons across chapters, beside the chapters' own keys (`<sid>/<cid>`). */
const GENERAL = 'general';

/** The lessons of a branch: those across chapters left out (§5.327), whatever their positions and cards. */
export const branchLessons = (lessons: readonly Lesson[]): Lesson[] => lessons.filter((l) => !l.general);

/**
 * A list of lessons in parts: those across chapters first, then by chapter, in the order of `chapters`
 * (`<sid>/<cid>`); those of any other chapter last, as one part.
 */
export function lessonParts(lessons: readonly Lesson[], chapters: readonly string[], progressOf: (l: Lesson) => LessonProgress): LessonPart[] {
  const known = new Set(chapters);
  const by = new Map<string | undefined, Lesson[]>();
  for (const l of lessons) {
    const own = `${l.study}/${l.chapter}`;
    const key = l.general ? GENERAL : known.has(own) ? own : undefined;
    const list = by.get(key);
    if (list) list.push(l);
    else by.set(key, [l]);
  }
  let latest = -Infinity;
  let working: string | undefined;
  const parts: LessonPart[] = [];
  for (const chapter of [GENERAL, ...known, undefined]) {
    const list = by.get(chapter);
    if (!list) continue;
    if (!parts.length) working = chapter;
    const part: LessonPart = { ...(chapter === GENERAL ? { general: true as const } : chapter !== undefined ? { chapter } : {}), lessons: list, fresh: 0, due: 0, done: true, open: false };
    for (const l of list) {
      const p = progressOf(l);
      if (p.mark === 'new') part.fresh++;
      if (p.mark === 'due') part.due++;
      if (p.mark !== 'done') part.done = false;
      if (p.lastOpened !== undefined && p.lastOpened > latest) {
        latest = p.lastOpened;
        working = chapter;
      }
    }
    parts.push(part);
  }
  for (const part of parts) part.open = (part.general ? GENERAL : part.chapter) === working;
  return parts;
}

/**
 * The first line of a checklist, in its order, that is not finished and has a lesson of `waiting` on it, with those
 * lessons. A line unfinished with its lessons all opened is passed: what is left there is its cards, lines and games.
 */
export function nextLessonLine<L>(lines: readonly L[], finished: (line: L) => boolean, lessonsOf: (line: L) => readonly Lesson[], waiting: ReadonlySet<Lesson>): { line: L; lessons: Lesson[] } | undefined {
  if (!waiting.size) return undefined;
  for (const line of lines) {
    if (finished(line)) continue;
    const lessons = lessonsOf(line).filter((l) => waiting.has(l));
    if (lessons.length) return { line, lessons };
  }
  return undefined;
}
