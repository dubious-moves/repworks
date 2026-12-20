// Where lessons show (PLAN.md §5.304): the study page's Lessons list (folded, its new ones counted), a
// checklist line's lessons (those whose anchor is on its lines, before its idea cards: his order is
// ideas, then lines, then storm and practice, and a lesson teaches the ideas he missed), and the home's
// card of the lessons new or due again, until opened. Each row opens the lesson.
import { modeHash } from '../core/app/fsm.ts';
import type { Lesson } from '../core/lessons/lesson.ts';
import { markWords } from '../core/lessons/progress.ts';
import { lessonNotesOf, lessonsForMissesNow, lessonsOf, lessonsOnPositions, lessonsWaitingNow, progressOf } from '../app/lessons.ts';
import { decidingNow } from '../app/time.ts';

/** A lesson as a row: its title (the link), its mark, and its summary. */
function LessonRow(props: { lesson: Lesson }) {
  const l = props.lesson;
  const p = progressOf(l);
  return (
    <li class={`lesson-row mark-${p.mark}`} data-testid="lesson-row" data-lesson={l.id} data-mark={p.mark}>
      <a href={modeHash({ name: 'lesson', sid: l.study, id: l.id })}>{l.title}</a>{' '}
      <span class={`lesson-mark mark-${p.mark}`} data-testid="lesson-mark">
        {markWords(p, decidingNow())}
      </span>
      <br />
      <span class="muted">{l.summary}</span>
    </li>
  );
}

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;

/** The study page's Lessons (§5.304): folded, opened by its head; nothing when the study has none. */
export function LessonsPanel(props: { sid: string }) {
  const lessons = lessonsOf(props.sid);
  const notes = lessonNotesOf(props.sid);
  if (!lessons.length && !notes.length) return null;
  const fresh = lessons.filter((l) => progressOf(l).mark === 'new').length;
  return (
    <details class="lessons-panel" data-testid="lessons-panel">
      <summary>
        <span>Lessons</span> <span class="muted">{lessons.length}</span>
        {fresh > 0 && (
          <span class="lesson-new" data-testid="lessons-new">
            {' '}
            {fresh} new
          </span>
        )}
      </summary>
      <ul class="lesson-list">
        {lessons.map((l) => (
          <LessonRow key={l.id} lesson={l} />
        ))}
      </ul>
      {notes.map((n) => (
        <p key={n} class="muted lesson-note" data-testid="lesson-note">
          {n}
        </p>
      ))}
    </details>
  );
}

/** A checklist line's lessons (§5.304): those with an anchor on its lines; nothing when there are none. */
export function BranchLessons(props: { sid: string; positions: ReadonlySet<string> | undefined }) {
  if (!props.positions) return null;
  const lessons = lessonsOnPositions(props.sid, props.positions);
  if (!lessons.length) return null;
  const fresh = lessons.filter((l) => progressOf(l).mark === 'new').length;
  const due = lessons.filter((l) => progressOf(l).mark === 'due').length;
  return (
    <details class="checklist-branch checklist-lessons" data-testid="checklist-lessons" open={fresh > 0 || due > 0}>
      <summary>
        <span>Lessons</span> <span class="muted">{lessons.length}</span>
        {(fresh > 0 || due > 0) && (
          <span class="lesson-new" data-testid="checklist-lessons-new">
            {' '}
            {[fresh ? `${fresh} new` : '', due ? `${due} due again` : ''].filter(Boolean).join(' · ')}
          </span>
        )}
      </summary>
      <p class="muted">Lessons made from your misses at positions of this line’s lines: watch them before its idea cards and lines.</p>
      <ul class="lesson-list">
        {lessons.map((l) => (
          <LessonRow key={l.id} lesson={l} />
        ))}
      </ul>
    </details>
  );
}

/** The home's lessons (§5.304): the new ones and those due again, until opened; nothing otherwise. */
export function HomeLessons() {
  const { fresh, due } = lessonsWaitingNow.value;
  if (!fresh.length && !due.length) return null;
  return (
    <section class="card home-lessons" data-testid="home-lessons" aria-label="Lessons">
      <div class="card-head">
        <h2>
          Lessons <span class="lesson-new">{[fresh.length ? `${fresh.length} new` : '', due.length ? `${due.length} due again` : ''].filter(Boolean).join(' · ')}</span>
        </h2>
      </div>
      <p class="muted">Made from your training misses: {count(fresh.length + due.length, 'lesson')} to watch.</p>
      <ul class="lesson-list">
        {[...fresh, ...due].map((l) => (
          <LessonRow key={`${l.study}/${l.id}`} lesson={l} />
        ))}
      </ul>
    </section>
  );
}

/** At a training session's end (§5.304): the lessons that teach a move missed in the last hours; nothing when none. */
export function MissLessons() {
  const lessons = lessonsForMissesNow();
  if (!lessons.length) return null;
  return (
    <div class="miss-lessons" data-testid="miss-lessons">
      <p>{lessons.length === 1 ? 'A lesson teaches a move you missed:' : 'Lessons teach moves you missed:'}</p>
      <ul class="lesson-list">
        {lessons.map((l) => (
          <LessonRow key={`${l.study}/${l.id}`} lesson={l} />
        ))}
      </ul>
    </div>
  );
}
