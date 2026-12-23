// Where lessons show (PLAN.md §5.304): the study page's Lessons list (folded, its new ones counted), a
// checklist line's lessons (those whose anchor is on its lines, before its idea cards: his order is
// ideas, then lines, then storm and practice, and a lesson teaches the ideas he missed), and the home's
// card of the lessons new or due again, until opened. Each row opens the lesson. Idea lessons (§5.311,
// made from an idea deck's cards) come first on a list, as a course in their order; an idea deck's own page
// lists the lessons that teach its cards, and its overview shows them rule by rule in place of its text (§5.315); the home counts the new ones by study and doesn't name each.
import { useState } from 'preact/hooks';
import { modeHash } from '../core/app/fsm.ts';
import { isIdeaLesson, type Lesson } from '../core/lessons/lesson.ts';
import { markWords } from '../core/lessons/progress.ts';
import { lessonNotesOf, lessonsForMissesNow, lessonsOnPositions, lessonsShownOn, lessonsWaitingNow, progressOf } from '../app/lessons.ts';
import type { Idea } from '../core/ideas/cards.ts';
import type { RuleLessons } from '../core/lessons/overview.ts';
import { decidingNow } from '../app/time.ts';
import { trainData } from '../app/train.ts';

/** A lesson as a row: its title (the link), its mark, and its summary (left out by `short`). */
function LessonRow(props: { lesson: Lesson; short?: boolean }) {
  const l = props.lesson;
  const p = progressOf(l);
  return (
    <li class={`lesson-row mark-${p.mark}`} data-testid="lesson-row" data-lesson={l.id} data-mark={p.mark}>
      <a href={modeHash({ name: 'lesson', sid: l.study, id: l.id })}>{l.title}</a>{' '}
      <span class={`lesson-mark mark-${p.mark}`} data-testid="lesson-mark">
        {markWords(p, decidingNow())}
      </span>
      {isIdeaLesson(l) && !props.short && (
        <span class="lesson-kind muted" data-testid="lesson-kind">
          {' '}
          · {l.cards.length} idea card{l.cards.length === 1 ? '' : 's'}
        </span>
      )}
      {!props.short && (
        <>
          <br />
          <span class="muted">{l.summary}</span>
        </>
      )}
    </li>
  );
}

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;

/** The study page's Lessons (§5.304): folded, opened by its head; nothing when the study has none. */
export function LessonsPanel(props: { sid: string }) {
  const lessons = lessonsShownOn(props.sid);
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
          <LessonRow key={`${l.study}/${l.id}`} lesson={l} />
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

/**
 * A deck's overview (§5.315): the lessons that teach its rules, rule by rule, and the next one to watch. Their
 * titles alone, so it is not a wall of text again; each one's sentence shown by a button.
 */
export function OverviewLessons(props: { rules: readonly RuleLessons[] }) {
  const all = props.rules.flatMap((r) => r.lessons);
  const fresh = all.filter((l) => progressOf(l).mark === 'new');
  const next = fresh[0];
  const [sentences, setSentences] = useState(false);
  return (
    <div class="overview-lessons" data-testid="overview-lessons">
      <p>
        {count(all.length, 'lesson')}, one idea each{fresh.length > 0 && <span class="lesson-new"> · {fresh.length} new</span>}
      </p>
      {next && (
        <p>
          <a class="button primary" data-testid="overview-next" href={modeHash({ name: 'lesson', sid: next.study, id: next.id })}>
            ▶ {fresh.length === all.length ? 'Start' : 'Next'}: {next.title}
          </a>
        </p>
      )}
      <p>
        <button type="button" aria-pressed={sentences} data-testid="overview-sentences" onClick={() => setSentences(!sentences)}>
          {sentences ? 'Titles only' : 'Each idea in a sentence'}
        </button>
      </p>
      {props.rules.map((r) => (
        <section key={r.rule} aria-label={`Rule ${r.rule}`} data-testid="overview-rule">
          <h3>Rule {r.rule}</h3>
          <ul class="lesson-list">
            {r.lessons.map((l) => (
              <LessonRow key={`${l.study}/${l.id}`} lesson={l} short={!sentences} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** A checklist line's lessons (§5.304): those with an anchor on its lines; nothing when there are none. */
export function BranchLessons(props: { sid: string; positions: ReadonlySet<string> | undefined; ideas?: readonly Idea[] }) {
  if (!props.positions) return null;
  const lessons = lessonsOnPositions(props.sid, props.positions, props.ideas);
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
      <p class="muted">{lessons.some(isIdeaLesson) ? 'Lessons on this line’s ideas, and on your misses in it: watch them before its idea cards and lines.' : 'Lessons made from your misses at positions of this line’s lines: watch them before its idea cards and lines.'}</p>
      <ul class="lesson-list">
        {lessons.map((l) => (
          <LessonRow key={`${l.study}/${l.id}`} lesson={l} />
        ))}
      </ul>
    </details>
  );
}

/** The home's lessons (§5.304): the new ones and those due again, until opened; nothing otherwise. */
export function HomeLessons() {
  const { fresh, due, ideas } = lessonsWaitingNow.value;
  if (!fresh.length && !due.length && !ideas.size) return null;
  const ideaCount = [...ideas.values()].reduce((a, n) => a + n, 0);
  const names = trainData.value?.studyNames;
  return (
    <section class="card home-lessons" data-testid="home-lessons" aria-label="Lessons">
      <div class="card-head">
        <h2>
          Lessons <span class="lesson-new">{[fresh.length + ideaCount ? `${fresh.length + ideaCount} new` : '', due.length ? `${due.length} due again` : ''].filter(Boolean).join(' · ')}</span>
        </h2>
      </div>
      {fresh.length + due.length > 0 && (
        <>
          <p class="muted">Made from your training misses: {count(fresh.length + due.length, 'lesson')} to watch.</p>
          <ul class="lesson-list">
            {[...fresh, ...due].map((l) => (
              <LessonRow key={`${l.study}/${l.id}`} lesson={l} />
            ))}
          </ul>
        </>
      )}
      {/* The new idea lessons, by study: they are learned from the checklist lines and the study's list. */}
      {[...ideas].map(([sid, n]) => (
        <p key={sid} class="home-idea-lessons" data-testid="home-idea-lessons">
          <a href={modeHash({ name: 'chapter', sid })}>
            {count(n, 'new idea lesson')} · {names?.get(sid) ?? sid}
          </a>{' '}
          <span class="muted">on its checklist lines and its Lessons list, before the idea cards they teach.</span>
        </p>
      ))}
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
