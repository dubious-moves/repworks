// Lessons (PLAN.md §5.304): the lessons a session made, read with the training data (`trainData.lessons`,
// refreshed by every sync), their progress from the `lesson` events on `n|<sid>|<id>`, the events the
// player records, the speech port and the player's settings (per device, in localStorage).
import { computed, signal } from '@preact/signals';
import type { Lesson } from '../core/lessons/lesson.ts';
import { lessonCard, lessonOrder, lessonProgress, lessonsAt, lessonsForMisses, lessonsWaiting, type LessonProgress } from '../core/lessons/progress.ts';
import { keyFen } from '../core/chess/positionKey.ts';
import { SILENT, type Speaker } from '../core/lessons/speaker.ts';
import { PACE_FACTOR, type Pace } from '../core/lessons/player.ts';
import { recordEvent } from './state.ts';
import { decidingNow } from './time.ts';
import { trainData } from './train.ts';

// ---- The speech port: set by the composition root (the Web Speech API), faked by nothing else.
let speaker: Speaker = SILENT;
export function useLessonSpeaker(s: Speaker): void {
  speaker = s;
}
export const lessonSpeaker = (): Speaker => speaker;

// ---- The player's settings, per device.
export interface LessonPrefs {
  /** Steps read aloud: off by default. */
  speak: boolean;
  /** The chosen voice's name; the browser's own when unset or gone. */
  voice?: string;
  /** Speech's rate, 0.5 to 2. */
  rate: number;
  /** Autoplay's pace. */
  pace: Pace;
}
export const DEFAULT_LESSON_PREFS: LessonPrefs = { speak: false, rate: 1, pace: 'normal' };
const KEY = 'repworks.lessonPrefs';

/** The stored settings, each field checked: an unknown value is the default. */
export function parseLessonPrefs(raw: string | null): LessonPrefs {
  let v: Record<string, unknown> = {};
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) v = parsed as Record<string, unknown>;
  } catch {
    // The defaults.
  }
  const out: LessonPrefs = {
    speak: v['speak'] === true,
    rate: typeof v['rate'] === 'number' && v['rate'] >= 0.5 && v['rate'] <= 2 ? v['rate'] : DEFAULT_LESSON_PREFS.rate,
    pace: typeof v['pace'] === 'string' && v['pace'] in PACE_FACTOR ? (v['pace'] as Pace) : DEFAULT_LESSON_PREFS.pace,
  };
  if (typeof v['voice'] === 'string' && v['voice']) out.voice = v['voice'];
  return out;
}

function readPrefs(): LessonPrefs {
  try {
    return parseLessonPrefs(localStorage.getItem(KEY));
  } catch {
    return { ...DEFAULT_LESSON_PREFS };
  }
}
export const lessonPrefs = signal<LessonPrefs>(readPrefs());
export function saveLessonPrefs(next: LessonPrefs): void {
  lessonPrefs.value = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Kept for this visit only.
  }
}

/** Says a step's words when speech is on; resolves when said, stopped, or after a generous bound (a voice that never ends). */
export function sayStep(text: string): Promise<void> {
  const p = lessonPrefs.peek();
  if (!p.speak || !speaker.available()) return Promise.resolve();
  const bound = 4000 + (text.length * 110) / p.rate;
  return Promise.race([speaker.speak(text, { rate: p.rate, ...(p.voice ? { voice: p.voice } : {}) }), new Promise<void>((resolve) => setTimeout(resolve, bound))]);
}
export const stopSaying = (): void => speaker.stop();

// ---- The lessons and their progress.
/** Every study's lessons, the newest first. */
export const allLessons = computed<Lesson[]>(() => {
  const data = trainData.value;
  if (!data) return [];
  const out: Lesson[] = [];
  for (const [sid, list] of data.lessons) if (!data.archived.has(sid)) out.push(...list);
  return lessonOrder(out);
});

export function lessonsOf(sid: string): Lesson[] {
  return lessonOrder(trainData.value?.lessons.get(sid) ?? []);
}
export function lessonById(sid: string, id: string): Lesson | undefined {
  return trainData.value?.lessons.get(sid)?.find((l) => l.id === id);
}
export function lessonNotesOf(sid: string): string[] {
  return trainData.value?.lessonNotes.get(sid) ?? [];
}

/** A lesson's progress now (time travel's now, as the queue's). */
export function progressOf(l: Lesson): LessonProgress {
  return lessonProgress(trainData.value?.eventsOf(lessonCard(l.study, l.id)) ?? [], decidingNow());
}

/** The lessons with an anchor among some positions (a checklist line's), newest first. */
export function lessonsOnPositions(sid: string, positions: ReadonlySet<string>): Lesson[] {
  return lessonsAt(lessonsOf(sid), positions);
}

/** The lessons that teach a move missed in the last 12 hours: a training session's end names them. */
export function lessonsForMissesNow(): Lesson[] {
  const data = trainData.value;
  if (!data) return [];
  return lessonsForMisses(allLessons.value, data.eventsOf, decidingNow() - 12 * 3_600_000, (fen) => keyFen(fen)?.key ?? fen);
}

/** The lessons new or due across studies: the home's mark. */
export const lessonsWaitingNow = computed(() => lessonsWaiting(allLessons.value, progressOf));

// ---- The events.
export function recordLessonStart(l: Lesson): Promise<void> {
  return recordEvent({ t: new Date().toISOString(), k: 'lesson', card: lessonCard(l.study, l.id), a: 'start' });
}
export function recordLessonMove(l: Lesson, step: number, ok: boolean, uci: string | undefined): Promise<void> {
  return recordEvent({ t: new Date().toISOString(), k: 'lesson', card: lessonCard(l.study, l.id), a: 'move', s: step, ok, ...(uci ? { u: uci } : {}) });
}
export function recordLessonDone(l: Lesson, missed: number): Promise<void> {
  return recordEvent({ t: new Date().toISOString(), k: 'lesson', card: lessonCard(l.study, l.id), a: 'done', m: missed });
}
