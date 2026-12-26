// Idea cards (PLAN.md §5.128): the enrolments from the `idea` events, the enrolled studies'
// chapters read from the working copies (again whenever the data or the enrolments change), the
// deck and today's queue within the daily limit of new idea cards, and the session, which records
// each grade at once as a `review` of `i|<sid>|<cid>`. A rule's card asks the position of its pool
// that its review draws (§5.248), and All positions is a pass over the pool, the session left for it
// kept to go back to.
import { computed, effect, signal } from '@preact/signals';
import type { Position } from 'chessops/chess';
import type { NormalMove } from 'chessops/types';
import { standardUci } from '../core/chess/uci.ts';
import { drawOn, ideaProgress, ideasOnLine, type IdeaProgress, type OnLine } from '../core/ideas/branch.ts';
import { drawIdea, enrolledIn, ideaDeck, ideaEnrolments, ideaQueue, judgeIdeaMove, isOverviewChapter, makesIdeaCard, type Idea } from '../core/ideas/cards.ts';
import type { Chapter } from '../core/study/model.ts';
import { askIdea, gradeIdea, ideaPositions, leaveIdea, nextIdea, playIdea, practiseIdeas, pressIdea, setIdeaMode, showIdea, startIdeas, type IdeaMode, type IdeaReview, type IdeaSession } from '../core/ideas/session.ts';
import { cardRef, cardsOfLesson } from '../core/lessons/ideas.ts';
import { overviewLessons, type RuleLessons } from '../core/lessons/overview.ts';
import type { Lesson } from '../core/lessons/lesson.ts';
import { inOrder, nextOnLine, orderAlong, positionsAlong } from '../core/lessons/order.ts';
import { ideaCard, parseIdeaCard, type CardId } from '../core/progress/cards.ts';
import type { Grade } from '../core/progress/events.ts';
import { studiesFromFiles, type StudyChapters } from '../core/repertoire/files.ts';
import { allLessons, lessonsOnPositions, progressOf } from './lessons.ts';
import { localStore, recordEvent, recordEvents } from './state.ts';
import { dataVersion } from './sync.ts';
import { decidingNow } from './time.ts';
import { branchPositionsOf, dayOf, trainData } from './train.ts';

/**
 * A deck's overview as its lessons, rule by rule (§5.315); none for any other chapter, and none when no lesson
 * teaches its rules. The cards are the study's chapters by name; an enrolled one's positions are known too, so a
 * lesson that names no card is found by its anchor.
 */
export function overviewLessonsOf(sid: string, chapter: Chapter, chapters: readonly { id: string; name: string }[]): RuleLessons[] {
  if (!isOverviewChapter(chapter)) return [];
  const keys = new Map(ideasDeck.value.filter((i) => i.sid === sid).map((i) => [cardRef(i).cid, cardRef(i).keys]));
  return overviewLessons(chapter, chapters.map((c) => ({ sid, cid: c.id, name: c.name, keys: keys.get(c.id) ?? [] })), allLessons.value);
}

/** The idea cards enrolled. */
export const ideaEnrolled = computed(() => {
  const data = trainData.value;
  if (!data) return new Set<CardId>();
  // An archived study's idea cards wait: they are not enrolled while it is on the archive page.
  const enrolled = ideaEnrolments(data.states.keys(), data.eventsOf);
  return data.archived.size ? new Set([...enrolled].filter((c) => !data.archived.has(parseIdeaCard(c)!.sid))) : enrolled;
});

/** The studies holding enrolled cards, as last read, with what they were read for (the data's version and the studies). */
const ideaRead = signal<{ id: string; studies: StudyChapters[] } | undefined>(undefined);
const readId = computed(() => `${dataVersion.value}|${[...new Set([...ideaEnrolled.value].map((c) => parseIdeaCard(c)!.sid))].sort().join(',')}`);
/** The enrolled studies are read for the data as it is now. */
export const ideasReady = computed(() => !!trainData.value && ideaRead.value?.id === readId.value);

let reading = 0;
async function readIdeaStudies(id: string): Promise<void> {
  const mine = ++reading;
  const sids = new Set(id.split('|')[1]!.split(',').filter(Boolean));
  const store = localStore();
  if (!sids.size || !store) {
    ideaRead.value = { id, studies: [] };
    return;
  }
  const files = await store.read((p) => p.startsWith('studies/') && sids.has(p.split('/')[1]!));
  if (mine !== reading) return;
  // Read again on every change of the data (a line paused, a review): parsed only when a file changed.
  const same = lastRead && lastRead.files.size === files.size && [...files].every(([p, t]) => lastRead!.files.get(p) === t);
  if (!same) lastRead = { files, studies: studiesFromFiles(files).studies };
  ideaRead.value = { id, studies: lastRead!.studies };
}
let lastRead: { files: ReadonlyMap<string, string>; studies: StudyChapters[] } | undefined;

let started = false;
/** Reads the enrolled studies now, and again when the data or the enrolments change. */
export function startIdeaCards(): void {
  if (started) return;
  started = true;
  let last = '';
  effect(() => {
    const id = readId.value;
    if (id === last) return;
    last = id;
    void readIdeaStudies(id);
  });
}

/** Every enrolled card whose chapter is found, in the study list's and the chapters' order. */
export const ideasDeck = computed<Idea[]>(() => ideaDeck(ideaEnrolled.value, ideaRead.value?.studies ?? []));

/** Today's idea cards, of every study or one. */
export function ideaQueueNow(sid?: string, now: number = decidingNow()) {
  const data = trainData.value;
  const deck = sid ? ideasDeck.value.filter((i) => i.sid === sid) : ideasDeck.value;
  return ideaQueue(deck, data?.states ?? new Map(), dayOf(now), data?.settings.newIdeasPerDay ?? 5);
}

/** The chapters of a study that make idea cards, in its order. */
export async function ideaChaptersOf(sid: string): Promise<string[]> {
  const store = localStore();
  if (!store) return [];
  const files = await store.read((p) => p.startsWith(`studies/${sid}/`));
  return studiesFromFiles(files).studies.flatMap((st) => st.chapters.filter(makesIdeaCard).map((c) => c.id));
}

/**
 * The study's ☰ menu: every chapter that makes a card enrolled (the ones not yet), or every card
 * removed. What was done, for the feedback line.
 */
export async function enrolStudy(sid: string, on: boolean): Promise<string> {
  const enrolled = new Set(enrolledIn(ideaEnrolled.peek(), sid).map((c) => parseIdeaCard(c)!.cid));
  if (!on) {
    await setIdeaCards(sid, [...enrolled], false);
    return `${enrolled.size} idea card${enrolled.size === 1 ? '' : 's'} removed`;
  }
  const cids = (await ideaChaptersOf(sid)).filter((cid) => !enrolled.has(cid));
  if (!cids.length) return enrolled.size ? `No new chapters: all ${enrolled.size} are idea cards` : 'No chapter here makes an idea card: none has an IdeaKind header other than overview';
  await setIdeaCards(sid, cids, true);
  return `${cids.length} idea card${cids.length === 1 ? '' : 's'} made: the study’s Train button on the home page asks them`;
}

/** Enrols a study's chapters as idea cards (`on`), or removes them. */
export function setIdeaCards(sid: string, cids: readonly string[], on: boolean): Promise<void> {
  const t = new Date().toISOString();
  return recordEvents(cids.map((cid) => ({ t, k: 'idea' as const, card: ideaCard(sid, cid), on })));
}

/* ------------------------------------------------------------------ the session */

/** `showGrade`: answered by show and grade's two keys, not by moves (a checklist line's cards, §5.334). */
type ScopedSession = IdeaSession & { scope?: string; showGrade?: true };
/** The session; in a pass over a rule's positions, the one it was started from (`paused`), to go back to. */
export const ideaSession = signal<(ScopedSession & { paused?: ScopedSession }) | undefined>(undefined);

/** How many reviews a card has had: which of a rule's positions its next review draws (§5.248). */
function reviewsOf(card: string): number {
  const data = trainData.peek();
  if (!data) return 0;
  let n = 0;
  for (const e of data.eventsOf(card)) if (e.event?.k === 'review') n++;
  return n;
}
const drawn = (ideas: readonly Idea[]) => ideas.map((i) => drawIdea(i, reviewsOf(i.card)));

/**
 * Guess first (Train: every card asked at once, the default since §5.247) or Show first (Read: a
 * new card shown, then asked), per device.
 */
const MODE_KEY = 'repworks.ideaMode';
function readMode(): IdeaMode {
  try {
    if (localStorage.getItem(MODE_KEY) === 'read') return 'read';
  } catch {
    // Storage blocked: the default.
  }
  return 'train';
}
export const ideaMode = signal<IdeaMode>(readMode());
/** Read or Train, from the card in front when nothing is answered on it yet. */
export function setIdeaModeNow(m: IdeaMode): void {
  ideaMode.value = m;
  try {
    localStorage.setItem(MODE_KEY, m);
  } catch {
    // Kept for this page only.
  }
  const s = ideaSession.peek();
  if (s) put(setIdeaMode(s, m, Date.now()));
}

const record = (r: IdeaReview | undefined) => {
  if (r) void recordEvent({ t: new Date().toISOString(), k: 'review', card: r.card, g: r.g, ms: Math.round(r.ms), ...(r.w ? { w: r.w } : {}) });
};
const put = (s: IdeaSession) => {
  const now = ideaSession.peek();
  const scope = now?.scope;
  ideaSession.value = { ...s, ...(scope ? { scope } : {}), ...(now?.showGrade ? { showGrade: true } : {}), ...(now?.paused ? { paused: now.paused } : {}) };
};

/** Today's cards of every study (or one), from the first. */
export function beginIdeas(scope?: string): void {
  const q = ideaQueueNow(scope);
  ideaSession.value = { ...startIdeas({ due: drawn(q.due), fresh: drawn(q.fresh) }, Date.now(), ideaMode.peek()), ...(scope ? { scope } : {}) };
}

/** Train again: every card of every study (or one), due or not; the ones not due are practice. */
export function practiseAllIdeas(scope?: string): void {
  const deck = scope ? ideasDeck.value.filter((i) => i.sid === scope) : ideasDeck.value;
  const states = trainData.value?.states ?? new Map();
  const q = ideaQueueNow(scope);
  ideaSession.value = { ...practiseIdeas(drawn(deck), { due: drawn(q.due), fresh: drawn(q.fresh) }, (c) => (states.get(c)?.card.state ?? 0) !== 0, Date.now(), ideaMode.peek()), ...(scope ? { scope } : {}) };
}

/** Every position of the rule in front, in turn, as practice (§5.248); the session is kept to go back to. */
export function allPositionsNow(): void {
  const s = ideaSession.peek();
  const idea = s?.run?.step.idea;
  if (!s || !idea?.pool || s.positionsOf !== undefined) return;
  const { paused: _, ...from } = s;
  ideaSession.value = { ...ideaPositions(idea, Date.now(), ideaMode.peek()), ...(s.scope ? { scope: s.scope } : {}), ...(s.showGrade ? { showGrade: true } : {}), paused: from };
}

/** Back from a pass over a rule's positions to the cards, where they were left. */
export function backToCards(): void {
  const s = ideaSession.peek();
  // Show and grade as it stands now: it may have been switched during the pass.
  if (s?.paused) ideaSession.value = withShowGrade(s.paused, !!s.showGrade);
}

/* ------------------------------------------------------------------ a checklist line's idea cards (§5.271) */

/** A checklist line: its study's side and its moves from the start (UCI). */
export interface IdeaBranch {
  sid: string;
  side: 'white' | 'black';
  line: readonly string[];
}

/** The session's scope for a checklist line's idea cards; one opened as show and grade is a session of its own (§5.334). */
export const branchScope = (of: IdeaBranch, all = false, show = false) => `branch:${of.sid}:${of.side}:${of.line.join(',')}${all ? ':all' : ''}${show ? ':show' : ''}`;

/** The enrolled idea cards on a checklist line's lines (by a position of their own or a link), how each is, and those lines' positions. */
export function branchIdeas(of: IdeaBranch, known?: ReturnType<typeof branchPositionsOf>): { ideas: Idea[]; onLine: OnLine[]; positions: ReturnType<typeof branchPositionsOf> } {
  const data = trainData.value;
  if (!data) return { ideas: [], onLine: [], positions: new Set() };
  const positions = known ?? branchPositionsOf(data, of);
  // The cards with a position on the line, and those a session linked to one (§5.276).
  const onLine = ideasOnLine(ideasDeck.value, positions, data.ideaLinks.get(of.sid));
  return { ideas: onLine.map((o) => o.idea), onLine, positions };
}

/** A checklist line's lessons (§5.304): by its positions, and by its idea cards once they are read; in the order to watch them where a session wrote one (§5.329). */
export function lessonsOfLine(of: IdeaBranch): Lesson[] {
  const data = trainData.value;
  if (!data || !allLessons.value.length) return [];
  const positions = branchPositionsOf(data, of);
  const lessons = lessonsOnPositions(of.sid, positions, ideasReady.value ? branchIdeas(of, positions).ideas : []);
  const orders = data.lessonOrders.get(of.sid);
  return orders ? inOrder(lessons, of.sid, orderAlong(orders, positionsAlong(of.line))) : lessons;
}

/** The lesson to watch after this one on the checklist line it was opened from (§5.329); undefined past the last, or while the cards are being read. */
export const nextLessonOnLine = (of: IdeaBranch, current: Lesson): Lesson | undefined => (ideasReady.value ? nextOnLine(lessonsOfLine(of), current, (l) => progressOf(l).mark === 'done') : undefined);

/** How far a checklist line's idea cards are learned, now; undefined while the cards are being read. */
export function ideaProgressOf(of: IdeaBranch, positions: ReturnType<typeof branchPositionsOf>): (IdeaProgress & { onLine: OnLine[] }) | undefined {
  const data = trainData.value;
  if (!data || !ideasReady.value) return undefined;
  const { ideas, onLine } = branchIdeas(of, positions);
  return { ...ideaProgress(ideas, data.states, dayOf(decidingNow())), onLine };
}

/**
 * A checklist line's idea cards: the due ones, then every new one past the daily limit (the user
 * picked them), each rule asked at a position of the line's; `show`, by show and grade (§5.334).
 */
export function beginBranchIdeas(of: IdeaBranch, show = false): void {
  const { ideas, positions } = branchIdeas(of);
  const q = ideaQueue(ideas, trainData.value?.states ?? new Map(), dayOf(decidingNow()), Number.MAX_SAFE_INTEGER);
  const on = (list: readonly Idea[]) => list.map((i) => drawOn(i, reviewsOf(i.card), positions));
  ideaSession.value = { ...startIdeas({ due: on(q.due), fresh: on(q.fresh) }, Date.now(), ideaMode.peek()), scope: branchScope(of, false, show), ...(show ? { showGrade: true as const } : {}) };
}

/**
 * Train again on a checklist line's idea cards: every one, due or not; the ones not due are practice.
 * `scope` is the session's own (the screen's, to tell it from another on the same line); `show`, by show and grade.
 */
export function practiseBranchIdeas(of: IdeaBranch, scope = branchScope(of), show = false): void {
  const { ideas, positions } = branchIdeas(of);
  const states = trainData.value?.states ?? new Map();
  const q = ideaQueue(ideas, states, dayOf(decidingNow()), Number.MAX_SAFE_INTEGER);
  const on = (list: readonly Idea[]) => list.map((i) => drawOn(i, reviewsOf(i.card), positions));
  ideaSession.value = { ...practiseIdeas(on(ideas), { due: on(q.due), fresh: on(q.fresh) }, (c) => (states.get(c)?.card.state ?? 0) !== 0, Date.now(), ideaMode.peek()), scope, ...(show ? { showGrade: true as const } : {}) };
}

/* ------------------------------------------------------------------ a lesson's idea cards (§5.311) */

/** The session's scope for a lesson's idea cards. */
export const lessonScope = (lesson: { sid: string; id: string }, all = false) => `lesson:${lesson.sid}:${lesson.id}${all ? ':all' : ''}`;

/** The enrolled idea cards a lesson teaches, in the deck's order. */
export const lessonIdeas = (lesson: Lesson): Idea[] => cardsOfLesson(lesson, ideasDeck.value);

/** How a lesson's idea cards are: how many, never reviewed, due today. */
export function lessonIdeaProgress(lesson: Lesson): IdeaProgress {
  return ideaProgress(lessonIdeas(lesson), trainData.value?.states ?? new Map(), dayOf(decidingNow()));
}

/** A lesson's idea cards: the due ones, then every new one past the daily limit (he just learned them in the lesson). */
export function beginLessonIdeas(lesson: Lesson): void {
  const q = ideaQueue(lessonIdeas(lesson), trainData.value?.states ?? new Map(), dayOf(decidingNow()), Number.MAX_SAFE_INTEGER);
  ideaSession.value = { ...startIdeas({ due: drawn(q.due), fresh: drawn(q.fresh) }, Date.now(), ideaMode.peek()), scope: lessonScope({ sid: lesson.study, id: lesson.id }) };
}

/** Train again on a lesson's idea cards: every one, due or not; the ones not due are practice. */
export function practiseLessonIdeas(lesson: Lesson, scope = lessonScope({ sid: lesson.study, id: lesson.id })): void {
  const ideas = lessonIdeas(lesson);
  const states = trainData.value?.states ?? new Map();
  const q = ideaQueue(ideas, states, dayOf(decidingNow()), Number.MAX_SAFE_INTEGER);
  ideaSession.value = { ...practiseIdeas(drawn(ideas), { due: drawn(q.due), fresh: drawn(q.fresh) }, (c) => (states.get(c)?.card.state ?? 0) !== 0, Date.now(), ideaMode.peek()), scope };
}

/* ------------------------------------------------------------------ show and grade (§5.334) */

const withShowGrade = ({ showGrade: _, ...s }: ScopedSession, on: boolean): ScopedSession => ({ ...s, ...(on ? { showGrade: true } : {}) });

/** Show and grade on or off, from the card in front: the same session, answered by the two keys or by moves. */
export function setIdeaShowGrade(on: boolean): void {
  const s = ideaSession.peek();
  if (s) ideaSession.value = { ...withShowGrade(s, on), ...(s.paused ? { paused: s.paused } : {}) };
}

/** A press of show and grade's two keys (§5.9's 2 and 4, and the ring's media keys). */
export function pressIdeaNow(press: 'next' | 'wrong'): void {
  const s = ideaSession.peek();
  if (!s?.showGrade) return;
  const { session, review } = pressIdea(s, press, Date.now());
  put(session);
  record(review);
}

export function endIdeas(): void {
  ideaSession.value = undefined;
}

export function askIdeaNow(): void {
  const s = ideaSession.peek();
  if (s) put(askIdea(s, Date.now()));
}

export function playIdeaMove(pos: Position, move: NormalMove): void {
  const s = ideaSession.peek();
  if (!s?.run) return;
  const { session, review } = playIdea(s, judgeIdeaMove(s.run.step.idea, pos, move), standardUci(pos, move), Date.now());
  put(session);
  record(review);
}

export function showIdeaNow(): void {
  const s = ideaSession.peek();
  if (s) put(showIdea(s));
}

export function gradeIdeaNow(g: Grade): void {
  const s = ideaSession.peek();
  if (!s) return;
  const { session, review } = gradeIdea(s, g, Date.now());
  put(session);
  record(review);
}

export function nextIdeaNow(): void {
  const s = ideaSession.peek();
  if (s) put(nextIdea(s, Date.now()));
}

/** Takes the card out (`idea`, `on: false`): the study's ☰ menu enrols it again. */
export function removeIdeaCard(): void {
  const s = ideaSession.peek();
  const run = s?.run;
  if (!s || !run) return;
  // The card scheduled: a rule's, whichever of its positions is in front (§5.248).
  void setIdeaCards(run.step.idea.sid, [parseIdeaCard(run.step.idea.card)!.cid], false);
  put(leaveIdea(s, Date.now(), true));
}
