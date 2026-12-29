// Where lessons show (PLAN.md §5.304): the study page's Lessons list (folded, its new ones counted, in
// parts by chapter with the one he works in open, §5.320, the lessons across chapters first, which are on no
// checklist line, §5.327), a
// checklist line's lessons (those whose anchor is on its lines, before its idea cards: his order is
// ideas, then lines, then storm and practice, and a lesson teaches the ideas he missed), and the home's
// card of the lessons new or due again, until opened. Each row opens the lesson. Idea lessons (§5.311,
// made from an idea deck's cards) come first on a list, as a course in their order; an idea deck's own page
// lists the lessons that teach its cards, and its overview shows them rule by rule in place of its text (§5.315); the home counts the new ones of one checklist line, the first not
// finished that has any (§5.320), and doesn't name each.
import { useState } from 'preact/hooks';
import { modeHash, type LessonLine } from '../core/app/fsm.ts';
import { isIdeaLesson, type Lesson } from '../core/lessons/lesson.ts';
import { markWords } from '../core/lessons/progress.ts';
import type { LessonPart } from '../core/lessons/lists.ts';
import { numberedMoves } from '../core/storm/sources.ts';
import { header } from '../core/study/model.ts';
import { linesWithLessons } from '../app/homeLessons.ts';
import { lessonNotesOf, lessonPartsOn, lessonsForMissesNow, lessonsWaitingNow, progressOf } from '../app/lessons.ts';
import type { RuleLessons } from '../core/lessons/overview.ts';
import { decidingNow } from '../app/time.ts';
import { trainData } from '../app/train.ts';

/** A lesson as a row: its title (the link), its mark, and its summary (left out by `short`). `on`: the checklist line it stands under. */
function LessonRow(props: { lesson: Lesson; short?: boolean; on?: LessonLine }) {
  const l = props.lesson;
  const p = progressOf(l);
  return (
    <li class={`lesson-row mark-${p.mark}`} data-testid="lesson-row" data-lesson={l.id} data-mark={p.mark}>
      <a class="lesson-row-link" href={modeHash({ name: 'lesson', sid: l.study, id: l.id, ...(props.on ? { on: props.on } : {}) })}>
        {l.title}
      </a>{' '}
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
/** "3 new · 1 due again"; empty with neither. */
const waitingWords = (fresh: number, due: number) => [fresh ? `${fresh} new` : '', due ? `${due} due again` : ''].filter(Boolean).join(' · ');

function LessonRows(props: { lessons: readonly Lesson[]; on?: LessonLine }) {
  return (
    <ul class="lesson-list">
      {props.lessons.map((l) => (
        <LessonRow key={`${l.study}/${l.id}`} lesson={l} {...(props.on ? { on: props.on } : {})} />
      ))}
    </ul>
  );
}

/** A chapter's lessons on the study's list (§5.320): folded unless he works in it, its count and what waits in its head. */
function ChapterLessons(props: { part: LessonPart }) {
  const { part } = props;
  const chapter = part.chapter && trainData.value?.chapters.get(part.chapter);
  const words = part.done ? 'all done' : waitingWords(part.fresh, part.due);
  return (
    <details class="lesson-part" data-testid="lesson-part" data-chapter={part.chapter} data-general={part.general} open={part.open}>
      <summary>
        <span data-testid="lesson-part-name">{part.general ? 'Across chapters' : (chapter && header(chapter, 'ChapterName')) || 'Other lessons'}</span> <span class="muted">{part.lessons.length}</span>
        {words && (
          <>
            <span class="muted"> · </span>
            <span class={part.done ? 'muted' : 'lesson-new'} data-testid="lesson-part-state">
              {words}
            </span>
          </>
        )}
      </summary>
      <LessonRows lessons={part.lessons} />
    </details>
  );
}

/** The study page's Lessons (§5.304): folded, opened by its head; by chapter when they are of several; nothing when the study has none. */
export function LessonsPanel(props: { sid: string }) {
  const parts = lessonPartsOn(props.sid);
  const notes = lessonNotesOf(props.sid);
  if (!parts.length && !notes.length) return null;
  const total = parts.reduce((n, p) => n + p.lessons.length, 0);
  const fresh = parts.reduce((n, p) => n + p.fresh, 0);
  return (
    <details class="lessons-panel" data-testid="lessons-panel">
      <summary>
        <span>Lessons</span> <span class="muted">{total}</span>
        {fresh > 0 && (
          <span class="lesson-new" data-testid="lessons-new">
            {' '}
            {fresh} new
          </span>
        )}
      </summary>
      {parts.length === 1 ? <LessonRows lessons={parts[0]!.lessons} /> : parts.map((p) => <ChapterLessons key={p.general ? 'general' : (p.chapter ?? '')} part={p} />)}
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

/**
 * A checklist line's lessons (§5.304); nothing when there are none. Open while any waits on the line the page was opened
 * at (`current`, §5.340), else folded; one he opened or closed himself (`kept`) stays so.
 */
export function BranchLessons(props: { lessons: readonly Lesson[]; on: LessonLine; current: boolean; kept: () => boolean | undefined; onKeep: (open: boolean) => void }) {
  const lessons = props.lessons;
  if (!lessons.length) return null;
  const fresh = lessons.filter((l) => progressOf(l).mark === 'new').length;
  const due = lessons.filter((l) => progressOf(l).mark === 'due').length;
  const unfolded = () => props.kept() ?? (props.current && fresh + due > 0);
  return (
    <details
      class="checklist-branch checklist-lessons"
      data-testid="checklist-lessons"
      open={unfolded()}
      onToggle={(e) => {
        // Not his own doing when it is as the page has it: a fold drawn open says so too.
        const { open } = e.currentTarget as HTMLDetailsElement;
        if (open !== unfolded()) props.onKeep(open);
      }}
    >
      <summary>
        <span>Lessons</span> <span class="muted">{lessons.length}</span>
        {(fresh > 0 || due > 0) && (
          <span class="lesson-new" data-testid="checklist-lessons-new">
            {' '}
            {waitingWords(fresh, due)}
          </span>
        )}
      </summary>
      <p class="muted">{lessons.some(isIdeaLesson) ? 'Lessons on this line’s ideas, and on your misses in it: watch them before its idea cards and lines.' : 'Lessons made from your misses at positions of this line’s lines: watch them before its idea cards and lines.'}</p>
      <LessonRows lessons={lessons} on={props.on} />
    </details>
  );
}

/**
 * The home's lessons (§5.304): those made from his misses that are new, and those due again, until opened. And the new
 * ones on his checklist (§5.320), counted: for each checklist, its first line not finished that has any. The others,
 * further down the list or in a chapter he hasn't started, are on the study's own list.
 */
export function HomeLessons() {
  const { fresh, due } = lessonsWaitingNow.value;
  const lines = linesWithLessons.value;
  if (!fresh.length && !due.length && !lines.length) return null;
  const isNew = new Set([...fresh, ...lines.flatMap((x) => x.lessons)]);
  return (
    <section class="card home-lessons" data-testid="home-lessons" aria-label="Lessons">
      <div class="card-head">
        <h2>
          Lessons <span class="lesson-new">{waitingWords(isNew.size, due.length)}</span>
        </h2>
      </div>
      {fresh.length + due.length > 0 && (
        <>
          <p class="muted">Made from your training misses: {count(fresh.length + due.length, 'lesson')} to watch.</p>
          <LessonRows lessons={[...fresh, ...due]} />
        </>
      )}
      {lines.map(({ view, line, lessons }) => (
        <p key={`${view.sid}|${view.color}`} class="home-line-lessons" data-testid="home-line-lessons">
          <a href={modeHash({ name: 'checklists', sid: view.sid, side: view.color, line: line.v.lineUci })}>
            {count(lessons.length, 'new lesson')} on {numberedMoves(line.v.lineSan)}
          </a>{' '}
          <span class="muted">· the next line on the checklist of “{view.name}” with lessons to watch.</span>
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
      <LessonRows lessons={lessons} />
    </div>
  );
}
