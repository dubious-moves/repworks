// Training (PLAN.md §5.7): the repertoire index, the replayed card states and today's queue, read
// from the working view; and the session, which runs the trainer (src/core/train/trainer.ts)
// with the app's timers and records each answer at once, so a session can be stopped, reloaded
// or continued on the other device with nothing saved beyond the log.
import { signal } from '@preact/signals';
import type { Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import type { Mode } from '../core/app/fsm.ts';
import { chapterPath, classifyPath } from '../core/data/layout.ts';
import { parseChapterFile } from '../core/pgn/parse.ts';
import { checklistListCard, testCard, type CardId } from '../core/progress/cards.ts';
import { parseLog, type TestEvent } from '../core/progress/events.ts';
import { readProgress } from '../core/progress/files.ts';
import { DEFAULT_PARAMS } from '../core/progress/fsrs.ts';
import { Replay, toDeviceEvents, type CardState, type DeviceEvent } from '../core/progress/replay.ts';
import { combineIndex, indexChapter, type ChapterIndexing, type Line, type RepertoireIndex } from '../core/repertoire/index.ts';
import { lineRanks, parsePriorityFile, type PriorityFile, type RankOf } from '../core/repertoire/priorityFile.ts';
import { parseReplyFile } from '../core/repertoire/replyFile.ts';
import { twinPairs, twinsPlan, type TwinMark, type TwinsPlan } from '../core/train/twins.ts';
import { parseWhyFile, type WhyFile } from '../core/train/why.ts';
import { header, type Chapter, type StudyKind } from '../core/study/model.ts';
import { lineTail } from '../core/storm/sources.ts';
import { parseStudyMeta, reconcileChapterOrder } from '../core/study/studyMeta.ts';
import { lineThrough, startPosition } from '../core/study/tree.ts';
import { outerStart, ucisFromStart, type PlayedLine } from '../core/repertoire/lines.ts';
import { positionKeyOf, type PositionKey } from '../core/chess/positionKey.ts';
import { branchPositions } from '../core/ideas/branch.ts';
import { linesOf, pickedOf } from '../core/games/checklist.ts';
import { leaveOutKeys, normalLeaveOut } from '../core/games/leaveOut.ts';
import { parseIdeaLinks, type IdeaLink } from '../core/ideas/links.ts';
import { parseMinedPuzzles, type MinedPuzzle } from '../core/puzzles/mined.ts';
import { parseLesson, type Lesson } from '../core/lessons/lesson.ts';
import { parseLessonOrder, type LineOrder } from '../core/lessons/order.ts';
import { cardLine, drillLines, retryLines, settled, todaysMistakes, type Mistake } from '../core/train/mistakes.ts';
import { pinsOf, type PinState } from '../core/train/pins.ts';
import { alternativesOf } from '../core/train/alternatives.ts';
import { lineMarksOf, markLines } from '../core/train/paused.ts';
import { walkPlace, withPools, withPoolStates } from '../core/train/pools.ts';
import { branchAllPlan, branchPlan, branchProgress, checklistLines, difficultPlan, findLine, learnPlan, notedPositions, pickedPlan, repliesBelow, type BranchProgress, type ChecklistLines, type ReplyBelow } from '../core/train/browse.ts';
import { Chess } from 'chessops/chess';
import { parseUciMove, standardUci } from '../core/chess/uci.ts';
import { dueLeft, interactivePlan, newPastLimit, pastLimit, planSession, withoutAnswered, type SessionPlan } from '../core/train/plan.ts';
import { ShowGrade, type Press, type ShowGradeEffect } from '../core/train/showGrade.ts';
import { todaysQueue, type DailyQueue, type Day } from '../core/train/queue.ts';
import { SETTINGS_FILE, trainSettings, type TrainSettings } from '../core/train/settings.ts';
import { studyMoves, type StudyMoves } from '../core/train/stats.ts';
import { quizLinesOf, type QuizLine } from '../core/train/commentQuiz.ts';
import { Trainer, type Note, type Summary, type TrainerCommand, type TrainerEffect, type TrainerOptions, type TrainerView } from '../core/train/trainer.ts';
import type { IdbStore } from '../platform/idbStore.ts';
import { say, stopSpeaking } from '../platform/speech.ts';
import { sessionSpeech } from '../core/board/speech.ts';
import { boardLink } from './boardLink.ts';
import { boardPrefs } from './boardPrefs.ts';
import { verdictSound } from './sound.ts';
import { moveMs, pausesOf, paceSettings, savePaceSettings, type Pace } from './pace.ts';
import { decidingNow } from './time.ts';
import { saveTrainPrefs, trainPrefs, type TrainPrefs } from './trainPrefs.ts';

/** The device's day: from its last local midnight to the next. */
export function dayOf(now: number): Day {
  const d = new Date(now);
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
  return { start, end, now };
}

export interface TrainData {
  index: RepertoireIndex;
  states: Map<string, CardState>;
  settings: TrainSettings;
  /** Repertoire chapters by `sid/cid`. */
  chapters: Map<string, Chapter>;
  studyNames: Map<string, string>;
  /** Studies on the archive page: read for their names, never indexed, so in no session. */
  archived: Set<string>;
  /** How long the index took to build, in ms (§5.1's live check reads it in the debug panel). */
  indexMs: number;
  /** Every event of a card, in replay order (mistakes and pins read them, §5.8). */
  eventsOf(card: string): readonly DeviceEvent[];
  /** Pinned mistakes, pinned or retired, by card. */
  pins: Map<string, PinState>;
  /** Moves saved as alternatives (§5.18). */
  alternatives: Set<CardId>;
  /** Line marks (§5.70) that cover no line any more: kept, and counted in the debug panel. */
  orphanMarks: string[];
  /** Each line's place in its study's review order (§5.251), from `priority/<sid>.json`. */
  rankOf: RankOf;
  /** The studies with a review order that can be read. */
  ranked: Set<string>;
  /** Idea cards a session linked to positions of each repertoire study (§5.276), from `idea-links/<sid>.json`. */
  ideaLinks: Map<string, IdeaLink[]>;
  /** Puzzles mined from simulated games of each repertoire study (§5.299), from `puzzles/<sid>.json`. */
  minedPuzzles: Map<string, MinedPuzzle[]>;
  /** What couldn't be read of those files: a file skipped, or puzzles left out (the storm's Puzzles card says it). */
  minedNotes: string[];
  /** How often each reply is played at a study's positions (§5.321), from `replies/<sid>.json`: as read, or why it can't be. */
  replies: Map<string, ReturnType<typeof parseReplyFile>>;
  /** The reasons a session wrote for wrong moves (§5.322), from `why/<sid>/<cid>.json`, by `sid/cid`. */
  why: Map<string, WhyFile>;
  /** The lessons a session made for each study (§5.304), from `lessons/<sid>/<id>.json`. */
  lessons: Map<string, Lesson[]>;
  /** The order to watch a line's lessons in (§5.329), from `lesson-order/<sid>.json`. */
  lessonOrders: Map<string, LineOrder[]>;
  /** The lesson files that can't be read, each with its first problem (the study's Lessons list says it). */
  lessonNotes: Map<string, string[]>;
}

/** Each chapter file's parse and index part, kept while its text is the same (§5.1). */
const parts = new Map<string, { text: string; chapter?: Chapter; part: ChapterIndexing }>();
/** Each mined puzzles file as last read, kept while its text is the same: checking one plays every puzzle's moves. */
const minedRead = new Map<string, { text: string; read: ReturnType<typeof parseMinedPuzzles> }>();
/** Each reply shares file as last read (§5.321), kept while its text is the same. */
const repliesRead = new Map<string, { text: string; read: ReturnType<typeof parseReplyFile> }>();
/** Each file of reasons as last read (§5.322), kept while its text is the same. */
const whyRead = new Map<string, { text: string; read: ReturnType<typeof parseWhyFile> }>();
/** Each lesson file as last read, kept while its text is the same: reading one plays every step. */
const lessonRead = new Map<string, { text: string; read: ReturnType<typeof parseLesson> }>();

export async function loadTraining(store: IdbStore): Promise<TrainData> {
  // The events not sent before the files: a sync that ends between the two moves them from the one to
  // the other, and read the other way round they were in neither. Read twice, they count once (§5.341).
  const unsent = await store.unsentEvents();
  const files = await store.read((p) => p.startsWith('studies/') || p.startsWith('progress/') || p.startsWith('priority/') || p.startsWith('idea-links/') || p.startsWith('puzzles/') || p.startsWith('replies/') || p.startsWith('why/') || p.startsWith('lessons/') || p.startsWith('lesson-order/') || p === SETTINGS_FILE);
  const settings = trainSettings(files.get(SETTINGS_FILE));

  const began = performance.now();
  const metas: { sid: string; name: string; kind: string; archived: boolean; cids: string[] }[] = [];
  const present = new Map<string, string[]>();
  const priorities = new Map<string, PriorityFile>();
  const ideaLinks = new Map<string, IdeaLink[]>();
  const minedPuzzles = new Map<string, MinedPuzzle[]>();
  const minedNotes: string[] = [];
  const replies: TrainData['replies'] = new Map();
  const why: TrainData['why'] = new Map();
  const lessons = new Map<string, Lesson[]>();
  const lessonOrders = new Map<string, LineOrder[]>();
  const lessonNotes = new Map<string, string[]>();
  for (const [path, text] of files) {
    const where = classifyPath(path);
    if (where.kind === 'priority') {
      // One that can't be read leaves its study's reviews by recall (§5.251).
      const read = parsePriorityFile(text);
      if (read.ok) priorities.set(where.sid, read.value);
    } else if (where.kind === 'idea-links') {
      // One that can't be read links no card (§5.276).
      const read = parseIdeaLinks(text);
      if (read.ok) ideaLinks.set(where.sid, read.value.links);
    } else if (where.kind === 'puzzles') {
      // One that can't be read deals none of its puzzles, and is never rewritten (§5.299).
      let kept = minedRead.get(path);
      if (kept?.text !== text) minedRead.set(path, (kept = { text, read: parseMinedPuzzles(text, where.sid) }));
      const read = kept.read;
      if (!read.ok) minedNotes.push(`${path} can't be read (${read.errors[0]}): its puzzles are left out`);
      else {
        minedPuzzles.set(where.sid, read.value.puzzles);
        if (read.value.problems.length) minedNotes.push(`${path}: ${read.value.problems.length} puzzle(s) can't be read and are left out (${read.value.problems[0]})`);
      }
    } else if (where.kind === 'replies') {
      // One that can't be read gives no shares (§5.321), and is never rewritten.
      let kept = repliesRead.get(path);
      if (kept?.text !== text) repliesRead.set(path, (kept = { text, read: parseReplyFile(text, where.sid) }));
      replies.set(where.sid, kept.read);
    } else if (where.kind === 'why') {
      // One that can't be read gives no reasons (§5.322), and is never rewritten.
      let kept = whyRead.get(path);
      if (kept?.text !== text) whyRead.set(path, (kept = { text, read: parseWhyFile(text, where.sid, where.cid) }));
      if (kept.read.ok) why.set(`${where.sid}/${where.cid}`, kept.read.value);
    } else if (where.kind === 'lesson-order') {
      // One that can't be read orders nothing (§5.329).
      const read = parseLessonOrder(text);
      if (read.ok) lessonOrders.set(where.sid, read.value.lines);
    } else if (where.kind === 'lesson') {
      // One that can't be read is left out, named on its study's Lessons list, and never rewritten (§5.304).
      let kept = lessonRead.get(path);
      if (kept?.text !== text) lessonRead.set(path, (kept = { text, read: parseLesson(text, { sid: where.sid, id: where.id }) }));
      const read = kept.read;
      if (read.ok) lessons.set(where.sid, [...(lessons.get(where.sid) ?? []), read.value]);
      else lessonNotes.set(where.sid, [...(lessonNotes.get(where.sid) ?? []), `${path} can't be read (${read.errors[0]}): it is left out`]);
    } else if (where.kind === 'study') {
      const meta = parseStudyMeta(text, where.sid);
      if (meta.ok) metas.push({ sid: where.sid, name: meta.value.name, kind: meta.value.kind, archived: !!meta.value.archived, cids: meta.value.chapters });
    } else if (where.kind === 'chapter') present.set(where.sid, [...(present.get(where.sid) ?? []), where.cid]);
  }
  // Studies by name, chapters in their study's order: the index's order.
  metas.sort((a, b) => a.name.localeCompare(b.name) || (a.sid < b.sid ? -1 : 1));
  const chapters = new Map<string, Chapter>();
  const studyNames = new Map<string, string>();
  const archived = new Set<string>();
  const indexing: ChapterIndexing[] = [];
  const seen = new Set<string>();
  for (const meta of metas) {
    studyNames.set(meta.sid, meta.name);
    if (meta.archived) archived.add(meta.sid);
    if (meta.kind !== 'repertoire' || meta.archived) continue;
    for (const cid of reconcileChapterOrder(meta.cids, present.get(meta.sid) ?? [])) {
      const path = chapterPath(meta.sid, cid);
      const text = files.get(path)!;
      seen.add(path);
      let cached = parts.get(path);
      if (cached?.text !== text) {
        const parsed = parseChapterFile(text, cid);
        cached = parsed.ok ? { text, chapter: parsed.chapter, part: indexChapter(meta.sid, parsed.chapter) } : { text, part: { ok: false, sid: meta.sid, cid, reason: parsed.reason } };
        parts.set(path, cached);
      }
      if (cached.chapter) chapters.set(`${meta.sid}/${cid}`, cached.chapter);
      indexing.push(cached.part);
    }
  }
  for (const path of parts.keys()) if (!seen.has(path)) parts.delete(path);
  for (const path of minedRead.keys()) if (!files.has(path)) minedRead.delete(path);
  for (const path of repliesRead.keys()) if (!files.has(path)) repliesRead.delete(path);
  for (const path of whyRead.keys()) if (!files.has(path)) whyRead.delete(path);
  for (const path of lessonRead.keys()) if (!files.has(path)) lessonRead.delete(path);
  const indexMs = performance.now() - began;

  const params = { ...DEFAULT_PARAMS, retention: settings.retention };
  const replay = new Replay(params);
  replay.add(readProgress(files).events);
  const device = await store.device();
  if (device) replay.add(toDeviceEvents(device.id, parseLog(unsent.map((e) => e.raw).join('\n')).lines));
  const eventsOf = (card: string) => replay.eventsOf(card);
  // Paused and must-learn lines (§5.70) are marked on the index the queue, the plan and the list read.
  const marked = markLines(combineIndex(indexing), lineMarksOf(replay.states.keys(), eventsOf));
  const orphans = marked.orphans;
  // Route pools (§5.260): read from the study as it stands, each with its state from the log.
  // The ways into each pool weighted by the games where this device has measured them (§5.262).
  const pooled = withPools(marked.index, settings.routePoolMoves);
  const index = wayWeights ? wayWeights.kept(pooled) : pooled;
  const states = withPoolStates(replay.states, index.pools, eventsOf, params);
  return { index, states, settings, chapters, studyNames, archived, indexMs, eventsOf, pins: pinsOf(replay.states.keys(), eventsOf), alternatives: alternativesOf(replay.states.keys(), eventsOf), orphanMarks: orphans, rankOf: lineRanks(priorities), ranked: new Set(priorities.keys()), ideaLinks, minedPuzzles, minedNotes, replies, why, lessons, lessonOrders, lessonNotes };
}

/** The training data of the working view, read again whenever it changes (home, chapter view, debug). */
/**
 * The pools' ways weighted by the games (§5.262), from app/wayWeights.ts, which main.ts hands in
 * (it reads the explorer): the weights kept on this device, and the measuring behind training.
 */
let wayWeights: { kept(index: RepertoireIndex): RepertoireIndex; measure(index: RepertoireIndex, chapters: ReadonlyMap<string, Chapter>, changed: () => void): Promise<void> } | undefined;
export function useWayWeights(w: typeof wayWeights): void {
  wayWeights = w;
}

export const trainData = signal<TrainData | undefined>(undefined);
/**
 * One reading at a time, and at most one more after it: a change during a reading reads again once
 * it ends, however many came. Each reading holds every file and a new index while it runs, and on a
 * phone lines paused one after another started a reading each before the last had ended, until the
 * page ran out of memory (2026-12-19).
 */
let running: Promise<void> | undefined;
let again = false;
export function refreshTrainData(store: IdbStore): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      try {
        const data = await loadTraining(store);
        if (again) continue;
        trainData.value = data;
        // The pools' ways weighted by the games, measured behind training (§5.262), read again once kept.
        if (wayWeights) void wayWeights.measure(data.index, data.chapters, () => void refreshTrainData(store));
      } catch {
        // The home card and the move panel go without; a session says why.
      }
    } while (again);
    // In the same turn as the last check of `again`: a change after it starts a reading of its own.
    running = undefined;
  })();
  return running;
}

export function mistakesOf(data: TrainData, now: number): Mistake[] {
  return todaysMistakes(data.index, data.eventsOf, dayOf(now));
}

/** The day's mistakes Retry and Drill ask (§5.341): all, or those not yet right twice in a row. */
export function mistakesToRetry(data: TrainData, now: number): Mistake[] {
  const all = mistakesOf(data, now);
  return trainPrefs.value.skipSettled ? all.filter((m) => !settled(m)) : all;
}

/** Pinned cards still in the repertoire, and those due now. */
export function pinnedOf(data: TrainData, now: number): { pinned: CardId[]; due: CardId[] } {
  const pinned = [...data.pins].filter(([card, p]) => p.pinned && data.index.cards.has(card as CardId)).map(([card]) => card as CardId);
  return { pinned, due: pinned.filter((c) => data.pins.get(c)!.due <= now) };
}

/** Difficult lines (§5.124) at `now`: the plan, whose lines the home card counts. */
export function difficultOf(data: TrainData, now: number): SessionPlan {
  return difficultPlan(data.index, data.states, data.settings, dayOf(now));
}

export function queueOf(data: TrainData, now: number, scope?: string): DailyQueue {
  return todaysQueue(data.index, data.states, data.settings, dayOf(now), scope === undefined ? {} : { scope });
}

/** Each study's moves by stage (§5.169), counted once for the data read: the home's cards ask for one each. */
const studyMovesBy = new WeakMap<TrainData, Map<string, StudyMoves>>();
export function studyMovesOf(data: TrainData, sid: string): StudyMoves | undefined {
  let all = studyMovesBy.get(data);
  if (!all) studyMovesBy.set(data, (all = studyMoves(data.index, data.states)));
  return all.get(sid);
}

/** A pace chosen in the session's menu; the settings dialog sets the speed of "custom" and the pauses. */
export function setPace(p: Pace): void {
  savePaceSettings({ ...paceSettings.peek(), pace: p });
  applyPace();
}

/** The pace and pauses now set, from the next move played for the user. */
export function applyPace(): void {
  trainer?.setPace(moveMs(), pausesOf());
}

/**
 * A drill of some of its moves only (§5.341): those missed in the one before, retried once more.
 * In no address: a reload starts the whole drill again.
 */
interface Only {
  only?: CardId[];
}
/** A session's kind as its address has it: what the one left is known by. */
const sessionKey = (of: SessionKind): string => JSON.stringify(of, (k, v: unknown) => (k === 'only' ? undefined : v));

/**
 * What a session walks: today's queue (everything, or one study), or the day's mistakes, retried
 * from their lines' start or drilled from the lead-in, or the pinned mistakes (due, or all).
 */
export type SessionKind =
  | { kind: 'queue'; scope?: string }
  | { kind: 'show'; scope?: string }
  | ({ kind: 'retry' } & Only)
  | ({ kind: 'drill' } & Only)
  | ({ kind: 'pinned'; all: boolean } & Only)
  /** A line picked from the list (§5.16): every own move asked; due ones graded, new ones taught. */
  | { kind: 'line'; sid: string; cid: string; at: string[] }
  /** A chapter's lines with new moves, learned past the daily limit (§5.16). */
  | { kind: 'learn'; sid: string; cid: string }
  /** A checklist line's look-alikes (§5.322), both positions of a pair asked one after the other; nothing graded. */
  | { kind: 'twins'; sid: string; side: 'white' | 'black'; line: string[] }
  /** A checklist line's lines (§5.267): every line of the study's side through its end, due moves reviewed and new lines learned. */
  | { kind: 'branch'; sid: string; side: 'white' | 'black'; line: string[]; all?: true }
  /** The moves missed in the latest final test of a checklist line, or of everything learned (§5.321), drilled; nothing graded. */
  | ({ kind: 'missed'; sid: string; side: 'white' | 'black'; line?: string[] } & Only)
  /** Difficult lines (§5.124): the lines through difficult moves, asked due or not; only due moves graded. */
  | { kind: 'difficult' }
  /** The Interactive view (§5.10): a chapter's line through a move, every own move asked, nothing recorded. */
  | { kind: 'play'; sid: string; cid: string; at: string[]; from?: number };

export interface SessionView {
  of: SessionKind;
  scope?: string;
  /** Show and grade (§5.9): on for #/show, and toggled during any session (§5.16). */
  selfGrade: boolean;
  data: TrainData;
  plan: SessionPlan;
  /** The line on the board, and the chapter it is in. */
  line?: Line;
  chapter?: Chapter;
  /**
   * The line on the board goes by a way into a route pool's meeting (§5.260, §5.262): the way walked,
   * of how many, and whether this walk is the pool's one review.
   */
  pool?: { route: number; routes: number; graded: boolean };
  side: 'white' | 'black';
  /** The moves on the board, and the position they reach. */
  path: string[];
  position?: Position;
  arrow?: string;
  note?: Note;
  phase: string;
  number: number;
  total: number;
  /** At a line's end: the line that comes next in the session (§5.17). */
  upcoming?: Line;
  /** Stopped at the ply limit (§5.194): the limit, and the line's moves past it. */
  limit?: { ply: number; past: number };
  /** At a line's end, held or the session's: "Again" walks the line once more, nothing graded (§5.199). */
  canReplay?: true;
  /** Show sequence, while shown: the plies it spans. */
  sequence?: { from: number; to: number };
  /**
   * On an alternative line taken at a choice (§5.290), until the next line: the moves to and with it; "Back to the main line".
   * `then`: its other lines walked next (§5.293); `of`: one of those lines, with no way back.
   */
  offMain?: TrainerView['offMain'];
  /** A line walked again (repetitions), and the mistakes retried at a walk's end (§5.77). */
  pass?: { n: number; of: number };
  retry?: { left: number; streak: number; need: number };
  /** The lines from the comments offered on this walk, how many "Quiz lines" plays at its end, whether one can be quizzed now, the one on the board, and the session's count (§5.98). */
  comments?: TrainerView['comments'];
  endQuiz?: number;
  canQuiz?: true;
  aside?: TrainerView['aside'];
  asides?: TrainerView['asides'];
  /** After a wrong move, the move "Save as alternative" saves; an alternative just saved (§5.18). */
  wrongMove?: string;
  /** The wrong move just played, marked on the board for a moment after it is taken back (§5.158); `n` counts them. */
  miss?: { uci: string; n: number };
  /** Who played the last move on the board: the Chessnut Move lights the user's own right move green (§5.192). */
  lastBy?: 'opponent' | 'auto' | 'user' | 'preview';
  savedAlt?: string;
  /** Show and grade's Space (§5.114): the alternatives saved for the move asked or shown, drawn in blue until the board moves. */
  alts?: { uci: string; san: string }[];
  /** The planned asks and teaches not answered yet. */
  dueLeft: number;
  newLeft: number;
  /** With a ply limit (§5.194): of `dueLeft`, the moves past it on their lines, which the walks stop short of. */
  pastLimit?: number;
  /** The same of `newLeft` (§5.326): the new moves the walks stop short of, which stay new. */
  newPastLimit?: number;
  /** The last card suspended, for its undo. */
  suspended?: { card: CardId; san: string };
  /** The last move answered wrong, or in retry and drill the mistake on the board, which can be pinned (§5.8). */
  missed?: CardId;
  /** Moves asked and answered, and how many right first time (retry and drill record no reviews). */
  answers: number;
  right: number;
  /** The moves not right first time, in the order met: a drill's end offers them once more (§5.341). */
  failed: CardId[];
  done?: Summary;
  /** Bumped on every effect, so the board is set again even when its position is the same. */
  tick: number;
}

export const session = signal<SessionView | undefined>(undefined);
/** Loading, or why a session couldn't start. */
export const sessionProblem = signal<string | undefined>(undefined);

let trainer: Trainer | undefined;
let shower: ShowGrade | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let recordEvent: ((event: Parameters<IdbStore['record']>[0]) => Promise<void>) | undefined;
/** The cards the session asked or taught and that were answered: they are not asked again in it. */
let answered = new Set<string>();
/** The cards pinned in this session: retry and drill don't offer them again (their lines come back). */
let pinnedNow = new Set<string>();

/**
 * A checklist line's repertoire lines (§5.267): the study's lines of that side through the
 * position its moves (UCI, from the start) reach; none when a move is illegal.
 */
export function branchLines(data: TrainData, of: { sid: string; side: 'white' | 'black'; line: readonly string[] }): Line[] {
  return branchOf(data, of)?.lines ?? [];
}

const branchCache = new WeakMap<TrainData, Map<string, ChecklistLines | undefined>>();
/**
 * A checklist line's lines with those it reaches by a note (§5.303), kept per reading of the data: the
 * page's folds (lines, idea cards, the other lines' "from item N") all read it.
 */
export function branchOf(data: TrainData, of: { sid: string; side: 'white' | 'black'; line: readonly string[] }): ChecklistLines | undefined {
  let byLine = branchCache.get(data);
  if (!byLine) branchCache.set(data, (byLine = new Map()));
  const k = `${of.sid}|${of.side}|${of.line.join(' ')}`;
  if (byLine.has(k)) return byLine.get(k);
  const end = branchEnd(data, of);
  const cl = end ? checklistLines(data.index, of.sid, end.key, end.inSide, leaveOutKeys(leaveOutAt(data, of.sid, of.side, end.key))) : undefined;
  byLine.set(k, cl);
  return cl;
}

/** The study a checklist line's lines are scoped to: its own, unless a note leads into another study's (§5.303). */
export const branchStudyScope = (cl: ChecklistLines | undefined, sid: string): string | undefined => (cl && cl.lines.some((l) => l.sid !== sid) ? undefined : sid);

/** The opponent's moves below a checklist line's end on the lines it keeps (§5.285): what may be left out next. */
export function branchReplies(data: TrainData, of: { sid: string; side: 'white' | 'black'; line: readonly string[] }): ReplyBelow[] {
  const end = branchEnd(data, of);
  return end ? repliesBelow(data.index, of.sid, end.key, end.inSide, leaveOutKeys(leaveOutAt(data, of.sid, of.side, end.key))) : [];
}

const leaveOutCache = new WeakMap<TrainData, Map<string, Map<string, string[]>>>();
/**
 * The opponent's moves a checklist line leaves out (§5.285): those of the lines picked for the side
 * whose end is `leafKey` (two picks into one position are one line, a move the wider way when they differ), as kept; none for a line not picked.
 */
export function leaveOutAt(data: TrainData, sid: string, side: 'white' | 'black', leafKey: string): string[] {
  let bySide = leaveOutCache.get(data);
  if (!bySide) leaveOutCache.set(data, (bySide = new Map()));
  let at = bySide.get(`${sid}|${side}`);
  if (!at) {
    at = new Map();
    const events: { color: 'white' | 'black'; m: string; on: boolean; x?: string[] }[] = [];
    for (const e of data.eventsOf(checklistListCard(sid))) if (e.event?.k === 'pick') events.push(e.event);
    for (const p of pickedOf(events, side)) {
      const leaf = p.x.length ? linesOf([{ m: p.m, p: 0 }])[0]?.leafKey : undefined;
      if (leaf) at.set(leaf, normalLeaveOut([...(at.get(leaf) ?? []), ...p.x])!);
    }
    bySide.set(`${sid}|${side}`, at);
  }
  return at.get(leafKey) ?? [];
}

/** The position a checklist line ends in, and whether a chapter is of its side; none when a move is illegal. */
export function branchEnd(data: TrainData, of: { sid: string; side: 'white' | 'black'; line: readonly string[] }) {
  const pos = Chess.default();
  for (const uci of of.line) {
    const move = parseUciMove(pos, uci);
    if (!move) return undefined;
    pos.play(move);
  }
  const inSide = (cid: string) => {
    const c = data.chapters.get(`${of.sid}/${cid}`);
    return (c && header(c, 'Orientation') === 'black' ? 'black' : 'white') === of.side;
  };
  return { key: positionKeyOf(pos), inSide, opponentFirst: pos.turn !== of.side };
}

/** The positions a checklist line's lines pass through (§5.271): where its idea cards are looked for. */
export function branchPositionsOf(data: TrainData, of: { sid: string; side: 'white' | 'black'; line: readonly string[] }): ReadonlySet<PositionKey> {
  return positionsOf(data, of).all;
}

const positionsCache = new WeakMap<TrainData, Map<string, { own: ReadonlySet<PositionKey>; all: ReadonlySet<PositionKey>; noted: ReadonlyMap<PositionKey, number> }>>();
/** A checklist line's positions (§5.271): its own lines', and with those its notes lead to (§5.303), each part's; kept per reading. */
function positionsOf(data: TrainData, of: { sid: string; side: 'white' | 'black'; line: readonly string[] }) {
  let byLine = positionsCache.get(data);
  if (!byLine) positionsCache.set(data, (byLine = new Map()));
  const k = `${of.sid}|${of.side}|${of.line.join(' ')}`;
  const known = byLine.get(k);
  if (known) return known;
  const end = branchEnd(data, of);
  const own = end ? branchPositions(data.index, of.sid, end.key, end.inSide, { keys: leaveOutKeys(leaveOutAt(data, of.sid, of.side, end.key)), opponentFirst: end.opponentFirst }) : new Set<PositionKey>();
  // And those its notes lead to (§5.303): a card there is one of its cards with no link.
  const cl = branchOf(data, of);
  const noted = new Map(cl?.parts.length ? [...notedPositions(data.index, cl)].filter(([p]) => !own.has(p)) : []);
  const out = { own, all: noted.size ? new Set([...own, ...noted.keys()]) : own, noted };
  byLine.set(k, out);
  return out;
}

/** A note a checklist line follows (§5.303), as its page says it. */
export interface BranchNote {
  /** Its lines taken in: active, and paused. */
  lines: number;
  paused: number;
  /** The positions it adds (none of the line's own). */
  positions: number;
  /** Where the note is: the last moves of the line ending in it. */
  at: string;
  /** Where it leads: the home's last moves. */
  to: string;
  /** The chapter the home is in. */
  chapter: string;
  /** The other checklist line (its place in the list, from 1) whose own lines hold it, if one does. */
  item?: number;
}

/**
 * The notes a checklist line follows (§5.303): per note, the lines and positions it brings, where it
 * is and where it leads, and the other line of the list (`list`, the page's lines in order) that has
 * them as its own.
 */
export function branchNotesOf(data: TrainData, of: { sid: string; side: 'white' | 'black'; line: readonly string[] }, list: readonly (readonly string[])[]): BranchNote[] {
  const cl = branchOf(data, of);
  if (!cl?.parts.length) return [];
  const { noted } = positionsOf(data, of);
  const mine = of.line.join(' ');
  return cl.parts.map((part, j) => {
    const item = list.findIndex((m) => m.join(' ') !== mine && branchOf(data, { sid: of.sid, side: of.side, line: m })?.own.has(part.lines[0]!) === true);
    const chapter = data.chapters.get(`${part.home.sid}/${part.home.cid}`);
    return {
      lines: part.lines.filter((l) => !l.paused).length,
      paused: part.lines.filter((l) => l.paused).length,
      positions: [...noted.values()].filter((p) => p === j).length,
      at: lineTail(part.from.path, 2),
      to: lineTail(part.home.path, 4),
      chapter: (chapter && header(chapter, 'ChapterName')) || part.home.cid,
      ...(item >= 0 ? { item: item + 1 } : {}),
    };
  });
}

/** How far a checklist line's lines are learned, now (§5.267), those reached by a note counted once with them (§5.303). */
export function branchProgressOf(data: TrainData, of: { sid: string; side: 'white' | 'black'; line: readonly string[] }): BranchProgress {
  const cl = branchOf(data, of);
  return branchProgress(data.index, data.states, data.settings, dayOf(decidingNow()), cl?.lines ?? [], branchStudyScope(cl, of.sid), cl);
}

/** How many positions of a checklist line have a look-alike he has learned too (§5.322). */
export function twinsOf(data: TrainData, of: { sid: string; side: 'white' | 'black'; line: readonly string[] }): number {
  const pairs = twinPairs(data.index, data.states, { sid: of.sid, side: of.side, lines: branchOf(data, of)?.lines ?? [], from: of.line.length });
  return new Set(pairs.flatMap((p) => [p.a.card, p.b.card])).size;
}
/** Which of a checklist line's look-alike sessions comes next, on this device: each done, the next one. */
const twinRoundKey = (of: { sid: string; side: string; line: readonly string[] }) => `repworks.twins.${of.sid}.${of.side}.${of.line.join('')}`;
function twinRound(of: Extract<SessionKind, { kind: 'twins' }>): number {
  try {
    return Number(localStorage.getItem(twinRoundKey(of))) || 0;
  } catch {
    return 0;
  }
}
function twinRoundDone(of: Extract<SessionKind, { kind: 'twins' }>): void {
  try {
    localStorage.setItem(twinRoundKey(of), String(twinRound(of) + 1));
  } catch {
    // The same ones again next time.
  }
}
/** In a look-alike session: what sets the position on the board apart from the one asked before it. */
export function twinMarkAt(s: SessionView): TwinMark | undefined {
  return s.of.kind === 'twins' && s.position ? (s.plan as TwinsPlan).marks?.get(positionKeyOf(s.position)) : undefined;
}

/** The latest final test of a checklist line, or of everything learned (§5.321), from every device's log. */
export function lastTestOf(data: TrainData, of: { sid: string; side: 'white' | 'black'; line?: readonly string[] }): { event: TestEvent; t: number } | undefined {
  let last: { event: TestEvent; t: number } | undefined;
  for (const { event, t } of data.eventsOf(testCard(of.sid, of.side, of.line))) if (event?.k === 'test') last = { event, t };
  return last;
}
/** The moves missed in it that the repertoire still plays, each with a line through it. */
function testMissesOf(data: TrainData, of: { sid: string; side: 'white' | 'black'; line?: readonly string[] }) {
  return (lastTestOf(data, of)?.event.x ?? []).flatMap((c) => {
    const at = cardLine(data.index, c as CardId);
    return at ? [{ card: c as CardId, ...at }] : [];
  });
}

/** Starts a session: today's queue, the day's mistakes, or the pins. */
export async function startSession(store: IdbStore, record: (event: Parameters<IdbStore['record']>[0]) => Promise<void>, of: SessionKind): Promise<void> {
  away = undefined;
  stopTimer();
  trainer = undefined;
  shower = undefined;
  session.value = undefined;
  sessionProblem.value = undefined;
  readingAt.value = undefined;
  twinHold.value = false;
  recordEvent = record;
  // Taken up again from the study (§5.15), or a new session: either way nothing is left waiting.
  const resume = resuming === sessionKey(of) ? left.peek() : undefined;
  // A round of the missed ones is taken up as that round: its address doesn't name them.
  if (resume) of = resume.of;
  resuming = undefined;
  setLeft(undefined);
  answered = new Set(resume?.answered);
  pinnedNow = new Set();
  let data: TrainData;
  try {
    data = await loadTraining(store);
  } catch (error) {
    sessionProblem.value = `The repertoire couldn't be read: ${error instanceof Error ? error.message : String(error)}`;
    return;
  }
  // What is due is decided at the time travelled to (§5.17); the day's mistakes are the real day's records.
  const now = decidingNow();
  const scope = of.kind === 'queue' || of.kind === 'show' ? of.scope : undefined;
  let plan: SessionPlan;
  let index = data.index;
  let pausedPick = false;
  if (of.kind === 'play') {
    const played = await playPlan(store, of);
    if (typeof played === 'string') {
      sessionProblem.value = played;
      return;
    }
    ({ plan, index } = played);
    // The chapter may be a reference study's, which the training data leaves out.
    data = { ...data, chapters: new Map(data.chapters).set(`${of.sid}/${of.cid}`, played.chapter) };
  } else if (of.kind === 'queue' || of.kind === 'show') plan = planSession(data.index, queueOf(data, now, scope), data.states, trainPrefs.peek().reviewOrder === 'priority' ? data.rankOf : undefined);
  else if (of.kind === 'line') {
    const line = findLine(data.index, of.sid, of.cid, of.at);
    if (!line) {
      sessionProblem.value = 'That line isn’t in the repertoire any more: pick another from the list.';
      return;
    }
    plan = pickedPlan(data.index, data.states, data.settings, dayOf(now), line);
    // A paused line is practised (§5.70): nothing graded or taught on record.
    if (line.paused) pausedPick = true;
  } else if (of.kind === 'learn') plan = learnPlan(data.index, data.states, of.sid, of.cid);
  else if (of.kind === 'twins') plan = twinsPlan(data.index, data.states, { sid: of.sid, side: of.side, lines: branchOf(data, of)?.lines ?? [], from: of.line.length }, twinRound(of));
  else if (of.kind === 'branch') {
    const cl = branchOf(data, of);
    if (!cl?.lines.length) {
      sessionProblem.value = 'The study doesn’t reach the end of that checklist line any more.';
      return;
    }
    plan = (of.all ? branchAllPlan : branchPlan)(data.index, data.states, data.settings, dayOf(now), cl.lines, branchStudyScope(cl, of.sid), trainPrefs.peek().reviewOrder === 'priority' ? data.rankOf : undefined, cl);
  }
  else if ('only' in of && of.only) {
    const again = of.only.flatMap((card) => {
      const at = cardLine(data.index, card);
      return at ? [{ card, ...at }] : [];
    });
    plan = { lines: of.kind === 'retry' ? retryLines(again) : drillLines(again) };
  } else if (of.kind === 'missed') plan = { lines: drillLines(testMissesOf(data, of)) };
  else if (of.kind === 'difficult') plan = difficultOf(data, now);
  else if (of.kind === 'retry') plan = { lines: retryLines(mistakesToRetry(data, Date.now())) };
  else if (of.kind === 'drill') plan = { lines: drillLines(mistakesToRetry(data, Date.now())) };
  else {
    const { pinned, due } = pinnedOf(data, now);
    const cards = of.all ? pinned : due;
    plan = { lines: drillLines(cards.flatMap((card) => (cardLine(data.index, card) ? [{ card, ...cardLine(data.index, card)! }] : []))) };
  }
  if (resume && of.kind !== 'play') plan = withoutAnswered(plan, answered);
  // Retry and drill grade nothing: the card was graded Again today (§5.8, D16). The Interactive
  // view asks every own move of its line, whatever its card's state, and follows the line played.
  const grading = isGraded(of);
  const interactive = of.kind === 'play';
  const t = new Trainer({
    record: grading && !pausedPick,
    askOnly: !grading && !interactive,
    askAll: interactive,
    follow: interactive,
    // Retry, drill and the pins: a move missed again comes back until it is right (§5.77).
    repeatMissed: !grading && !interactive,
    selfGrade: of.kind === 'show',
    index,
    plan,
    states: interactive ? new Map() : data.states,
    startOf: (line) => {
      const c = data.chapters.get(`${line.sid}/${line.cid}`);
      return c ? startPosition(c) : undefined;
    },
    paceMs: moveMs(),
    pauses: pausesOf(),
    alternatives: data.alternatives,
    // In review, the lines from the comments along the line (§5.98): the queue's and a line picked.
    ...(of.kind === 'queue' || of.kind === 'line' || of.kind === 'difficult' || of.kind === 'branch' ? { commentLines: commentLinesOf(data) } : {}),
    ...optionsFor(of, trainPrefs.peek()),
  });
  trainer = t;
  shower = of.kind === 'show' ? new ShowGrade(t, speech.peek() ? { speech: true } : {}) : undefined;
  const view: SessionView = { of, selfGrade: of.kind === 'show', data, plan, side: 'white', path: [], phase: 'ready', number: 0, total: plan.lines.length, dueLeft: 0, newLeft: 0, answers: 0, right: 0, failed: [], tick: 0 };
  const listed = scope ?? (of.kind === 'line' || of.kind === 'learn' || of.kind === 'branch' || of.kind === 'twins' || of.kind === 'missed' ? of.sid : undefined);
  if (listed !== undefined) view.scope = listed;
  session.value = view;
  send({ type: 'start', now });
}

/** The lines from the comments a line's walk can quiz (§5.98), read from its chapter once a session. */
function commentLinesOf(data: TrainData): (line: Line) => readonly QuizLine[] {
  const known = new Map<Line, QuizLine[]>();
  return (line) => {
    let lines = known.get(line);
    if (!lines) {
      const of = (l: Line) => {
        const c = data.chapters.get(`${l.sid}/${l.cid}`);
        const side = c && header(c, 'Orientation') === 'black' ? 'black' : 'white';
        return c ? quizLinesOf(c, l.path, side, data.index) : [];
      };
      const parts = line.via?.parts;
      if (!parts) lines = of(line);
      else {
        // A walk by another way (§5.262): each stretch's lines from its own chapter, at the walk's plies.
        lines = [];
        parts.forEach((p, k) => {
          const to = (parts[k + 1]?.from ?? line.path.length) - p.from;
          for (const q of of(p.line)) if (q.ply >= p.at && q.ply <= p.at + to) lines!.push({ ...q, ply: q.ply - p.at + p.from, node: q.node - p.at + p.from });
        });
      }
      known.set(line, lines);
    }
    return lines;
  };
}

/**
 * The per-device settings a session runs with (§5.17): the queue's and show and grade's lines start
 * and auto-play as `startQueue` and `autoPlayQueue` say (a line picked or learned: `startLearn` and
 * `autoPlayLearn`, §5.113), and wait at their end or go on after two paces; Learn's lines wait at
 * their end or go on after four paces. A line learned is walked `repetitions` times, and a walk's
 * mistakes are asked again at its end (§5.77). In show and grade a review's mistakes are shown
 * again at its end, each until known once; Learn's are not (the owner's request, 2026-10-19).
 * Retry, drill, the pins and the Interactive view keep their own walk.
 */
export function optionsFor(of: SessionKind, prefs: TrainPrefs): TrainerOptions {
  const common: TrainerOptions = {
    tryNew: prefs.newMoves === 'try',
    sequence: prefs.newMoves === 'sequence' ? prefs.sequenceLength : 0,
    repetitions: prefs.repetitions,
    retryMistakes: prefs.mistakeRetries,
  };
  switch (of.kind) {
    case 'queue':
      return { ...common, plyLimit: prefs.plyLimit, retryShown: true, autoPlay: prefs.autoPlayQueue, lineStart: prefs.startQueue, holdLineEnd: prefs.lineEnd === 'wait', comments: prefs.comments, commentsAt: prefs.commentsAt };
    case 'show':
      return { ...common, plyLimit: prefs.plyLimit, retryShown: true, autoPlay: prefs.autoPlayQueue, lineStart: prefs.startQueue, holdLineEnd: prefs.lineEnd === 'wait' };
    // Difficult lines walk as the queue's: its difficult moves are asked whatever auto-play says.
    case 'difficult':
      return { ...common, plyLimit: prefs.plyLimit, retryShown: true, autoPlay: prefs.autoPlayQueue, lineStart: prefs.startQueue, holdLineEnd: prefs.lineEnd === 'wait', comments: prefs.comments, commentsAt: prefs.commentsAt };
    case 'line':
      return { ...common, plyLimit: prefs.plyLimit, retryShown: true, autoPlay: prefs.autoPlayLearn, lineStart: prefs.startLearn, comments: prefs.comments, commentsAt: prefs.commentsAt };
    case 'learn':
      return { ...common, plyLimit: prefs.plyLimit, autoPlay: prefs.autoPlayLearn, lineStart: prefs.startLearn, holdLineEnd: prefs.lineEnd === 'wait', lineEndPaces: 4 };
    // Its reviews walk as the queue's, its new lines as Learn's (§5.267).
    case 'branch':
      return { ...common, plyLimit: prefs.plyLimit, retryShown: true, autoPlay: prefs.autoPlayQueue, lineStart: prefs.startQueue, holdLineEnd: prefs.lineEnd === 'wait', comments: prefs.comments, commentsAt: prefs.commentsAt };
    default:
      return {};
  }
}

/** The settings changed during a session: from the next move met. */
export function configureSession(): void {
  const s = session.peek();
  if (trainer && s) trainer.configure(optionsFor(s.of, trainPrefs.peek()));
  applyPace();
}

/**
 * Auto-next variation, the toggle on the training page (§5.281): a line's end goes on to the next
 * line by itself, its lines from the comments quizzed by themselves first; or it waits for "Next
 * line" (the training settings' "At a line's end"). Turned on while a line's end waits, it goes on
 * now (`now`: the lines from the comments to quiz, or the next line).
 */
export function setAutoNext(on: boolean, now: 'quiz' | 'next' | undefined): void {
  saveTrainPrefs({ ...trainPrefs.peek(), lineEnd: on ? 'go' : 'wait' });
  configureSession();
  if (!on || !now) return;
  if (now === 'quiz') quizComments();
  else command('next');
}

/** Sessions whose answers are graded and recorded: the queue's, lines picked from the list, and difficult lines' due moves. */
export function isGraded(of: SessionKind): boolean {
  return of.kind === 'queue' || of.kind === 'show' || of.kind === 'line' || of.kind === 'learn' || of.kind === 'difficult' || of.kind === 'branch';
}

/**
 * Show and grade on or off in the middle of a session (§5.16), as Chessable allows: the same
 * trainer, now driven by the two keys, or by moves again. Not while a move shown waits for its grade.
 */
export function setSelfGrade(on: boolean): void {
  const t = trainer;
  const s = session.peek();
  // Not in a line from the comments either: it is played on the board, not shown and graded.
  if (!t || !s || s.done || s.selfGrade === on || t.awaitingGrade || t.inAside) return;
  t.setSelfGrade(on);
  shower = on ? new ShowGrade(t, speech.peek() ? { speech: true } : {}) : undefined;
  const { alts: _, ...rest } = s;
  session.value = { ...rest, selfGrade: on, tick: s.tick + 1 };
}

/** Whether the board waits for a show-and-grade verdict (the toggle waits for it). */
export function awaitingGrade(): boolean {
  return trainer?.awaitingGrade ?? false;
}

/** The Interactive view's chapter, its own index (it may be a reference study's) and plan. */
async function playPlan(store: IdbStore, of: Extract<SessionKind, { kind: 'play' }>): Promise<{ plan: SessionPlan; index: RepertoireIndex; chapter: Chapter } | string> {
  const path = chapterPath(of.sid, of.cid);
  const text = (await store.read((p) => p === path)).get(path);
  if (text === undefined) return 'That chapter isn’t on this device.';
  const parsed = parseChapterFile(text, of.cid);
  if (!parsed.ok) return `This chapter can't be read: ${parsed.reason}.`;
  const part = indexChapter(of.sid, parsed.chapter);
  if (!part.ok) return `This chapter can't be played: ${part.reason}.`;
  const index = combineIndex([part]);
  const line = lineThrough(parsed.chapter, of.at);
  const plan = line && interactivePlan(index.lines, line, Math.min(of.from ?? of.at.length, line.length));
  if (!plan) return 'That move isn’t in the chapter any more.';
  return { plan, index, chapter: parsed.chapter };
}

function stopTimer() {
  if (timer !== undefined) clearTimeout(timer);
  timer = undefined;
  held = undefined;
  boardWait++;
}

/** Bumped whenever the timer is stopped: a tick left waiting for the Chessnut Move then sends nothing. */
let boardWait = 0;

/**
 * A tick that is due. While the line is read, or the board analysed, the session waits: the tick
 * comes when the reading ends, or the session is come back to. With the Chessnut Move following
 * the session's board (PLAN.md §5.192), the tick waits until the board shows the position on the
 * screen, so each move played for the user is seen played by the robot before the next one comes,
 * and a move is asked for on a board that is ready for it. `shows` answers at once when the board
 * isn't following (not linked, another position mirrored, a drive that didn't arrive, pieces the
 * set doesn't have): the session never waits on a board that needs the user.
 */
function tickDue(id: number, waited = false): void {
  if (readingAt.peek() !== undefined || away || twinHold.peek() || linesMode.peek() === 'on' || linesMode.peek() === 'browse') {
    held = id;
    return;
  }
  const pos = session.peek()?.position;
  if (waited || !pos || !boardLink.linked() || !boardLink.mirrored.peek()) return send({ type: 'tick', id, now: Date.now() });
  const mine = ++boardWait;
  void boardLink.shows(makeFen(pos.toSetup())).then(() => {
    if (mine === boardWait && trainer) tickDue(id, true);
  });
}

/**
 * Read within a session (the owner's request, 2026-10-09; the Read view's body, §5.10): the line on
 * the board read through from its start to its end, comments and arrows, at the ply shown. The
 * session waits meanwhile: a move due to be played is held until the reading ends.
 */
export const readingAt = signal<number | undefined>(undefined);
/** The tick that came while reading. */
let held: number | undefined;
export function readLine(ply: number | undefined): void {
  const s = session.peek();
  if (ply !== undefined && !s?.line) return;
  const was = readingAt.peek();
  readingAt.value = ply;
  if (ply === undefined && was !== undefined && held !== undefined) {
    const id = held;
    held = undefined;
    send({ type: 'tick', id, now: Date.now() });
  }
}

/** A command from the screen, with the time now. */
export function command(type: 'hint' | 'suspend' | 'skipLine' | 'stop' | 'next' | 'continue' | 'again' | 'ready' | 'saveAlt' | 'unsaveAlt' | 'misclick' | 'skipComment' | 'backToMain'): void {
  send({ type, now: Date.now() });
}
/** A line from the comments met quizzed now, the walk resuming after it; without a key, at a line's end, the lines on (§5.98). */
export function quizComments(key?: string): void {
  send(key === undefined ? { type: 'quizComments', now: Date.now() } : { type: 'quizComments', key, now: Date.now() });
}
/** A line from the comments offered: in "Quiz lines" at the line's end, or not (§5.98). */
export function pickComment(key: string, on: boolean): void {
  const t = trainer;
  // Nothing to play: the screen reads the offer again.
  if (t) apply(t, t.send({ type: 'pickComment', key, on }), true);
}
/** Show sequence: the board at a ply of the sequence shown. */
export function seekSequence(ply: number): void {
  send({ type: 'seek', ply, now: Date.now() });
}
let movePlayed: string | undefined;
let misses = 0;
export function playMove(uci: string): void {
  // As the trainer writes it: a board gives castling as the king taking its rook.
  const pos = session.peek()?.position;
  const move = pos && parseUciMove(pos, uci);
  movePlayed = move ? standardUci(pos, move) : uci;
  send({ type: 'move', uci, now: Date.now() });
  movePlayed = undefined;
}

/** Undoes the last suspend: the card is asked again from its next due day. */
export function undoSuspend(): void {
  const s = session.peek();
  if (!s?.suspended) return;
  void recordEvent?.({ t: new Date().toISOString(), k: 'unsuspend', card: s.suspended.card });
  const { suspended: _, ...rest } = s;
  session.value = { ...rest, tick: s.tick + 1 };
}

function pinned(s: SessionView, card: CardId): boolean {
  return pinnedNow.has(card) || s.data.pins.get(card)?.pinned === true;
}

/** Pins the last move answered wrong, or the mistake retried or drilled; it comes due for a drill 30 minutes later. */
export function pinMissed(): void {
  const s = session.peek();
  if (!s?.missed) return;
  pinnedNow.add(s.missed);
  void recordEvent?.({ t: new Date().toISOString(), k: 'pin', card: s.missed });
  const { missed: _, ...rest } = s;
  session.value = { ...rest, tick: s.tick + 1 };
}

/**
 * Analyse (the owner's request, 2026-10-16): the analysis board at the position on the board, the
 * line's moves from its chapter's start. The session waits for the history entry it runs on
 * (`leaveSession`), so ← (or the browser's Back) takes it up where it was. A move being asked
 * counts as hinted (it is shown on return), as Hint would: the engine and the explorer give it away.
 */
export function analyseSession(): AnalysisBoard | undefined {
  const s = session.peek();
  if (!s?.position) return undefined;
  if (!s.selfGrade && (s.phase === 'ask' || s.phase === 'wrong')) command('hint');
  const now = session.peek() ?? s;
  const read = readingAt.peek();
  const side = now.side;
  // A line from the comments on the board (§5.98): its position alone. Read in the session: the
  // move read. Else the line from its chapter's start, at the move on the board.
  const start = now.chapter ? startPosition(now.chapter) : undefined;
  if (now.aside || !start || !now.chapter) return { fen: makeFen(now.position!.toSetup()), side };
  const line = read !== undefined && now.line ? now.line.path : now.path;
  const shown = read !== undefined ? Math.min(read, line.length) : now.path.length;
  return { fen: makeFen(start.toSetup()), ...(line.length ? { line: [...line], show: shown } : {}), side };
}

/** Where the analysis board opens: its start, its main line, the moves of it shown, its side. */
export interface AnalysisBoard {
  fen: string;
  line?: string[];
  show?: number;
  side: 'white' | 'black';
}

/** The session left for another page (the analysis board, say), and the entry it ran on. */
let away: { key: string; entry: string } | undefined;

/**
 * The training screen gone, from the history entry `entry`: the session waits, a move due held,
 * to be taken up again if that entry is come back to (by ←, or the browser's Back or Forward).
 */
export function leaveSession(entry: string): void {
  const s = session.peek();
  if (!s) return endSession();
  away = { key: sessionKey(s.of), entry };
}

/**
 * The training screen opened for `of` on the history entry `entry`: true when the session left
 * there is taken up where it was (a move due meanwhile played now). Else any session left is let go.
 */
export function resumeSession(of: SessionKind, entry: string): boolean {
  const was = away;
  away = undefined;
  const s = session.peek();
  if (!was || !s || was.key !== sessionKey(of) || was.key !== sessionKey(s.of) || was.entry !== entry) {
    if (was) endSession();
    return false;
  }
  if (held !== undefined && readingAt.peek() === undefined && !twinHold.peek()) {
    const id = held;
    held = undefined;
    send({ type: 'tick', id, now: Date.now() });
  }
  session.value = { ...s, tick: s.tick + 1 };
  return true;
}

/** Leaves the screen: the timer stops; everything answered is already recorded. */
export function endSession(): void {
  away = undefined;
  stopTimer();
  readingAt.value = undefined;
  linesMode.value = undefined;
  twinHold.value = false;
  trainer = undefined;
  shower = undefined;
  stopSpeaking();
  session.value = undefined;
}

function send(c: TrainerCommand): void {
  const t = trainer;
  if (!t) return;
  if (shower && (c.type === 'tick' || c.type === 'stop' || c.type === 'skipLine' || c.type === 'next' || c.type === 'continue' || c.type === 'again')) {
    apply(t, c.type === 'tick' ? shower.tick(c.id, c.now) : shower.send(c));
    return;
  }
  apply(t, t.send(c));
}

/** A press of the show-and-grade keys (§5.9). */
export function press(p: Press): void {
  const t = trainer;
  if (!t || !shower) return;
  apply(t, shower.press(p, Date.now()));
}

/**
 * Show and grade's lines mode at a line's end (§5.198, `trainLines.ts`): `armed` after one 4
 * there, `on` while 2 and 4 step through the comments' lines. The session waits while it is on,
 * as when the line is read. `browse`: the comments' lines browsed at a line's end outside show and
 * grade (§5.200, `trainLines.ts`); the session waits as well.
 */
export const linesMode = signal<'armed' | 'on' | 'browse' | undefined>(undefined);

/**
 * A comment's line that is still to be quizzed (§5.98): left out of the comment's text, and out
 * of the lines mode.
 */
export function quizzedLater(s: SessionView): (l: PlayedLine) => boolean {
  const toQuiz = (s.comments ?? []).filter((c) => c.on && !c.done).map((c) => c.line);
  return (l) => {
    // A branch is quizzed from the start of the line it is written in (§5.217).
    const start = outerStart(l);
    if (!start || !l.positions.length || !toQuiz.length) return false;
    const key = positionKeyOf(start);
    const ucis = ucisFromStart(l);
    return toQuiz.some((q) => q.key.startsWith(`${key}|`) && q.ucis.every((u, i) => ucis[i] === u));
  };
}

/** A look-alike is asked beside the miss (§5.322, `twinAsk.ts`): the session waits until it is answered or skipped. */
export const twinHold = signal(false);

/** The tick held while the lines mode was on, played now that it is left (§5.198); while a look-alike was asked, too. */
export function releaseHeld(): void {
  if (held === undefined || !trainer || twinHold.peek() || linesMode.peek() === 'on' || linesMode.peek() === 'browse') return;
  const id = held;
  held = undefined;
  send({ type: 'tick', id, now: Date.now() });
}

/** Speech, per device: off by default (§5.2). */
const SPEECH_KEY = 'repworks.speech';
const readFlag = (key: string) => {
  try {
    return localStorage.getItem(key) === 'on';
  } catch {
    return false;
  }
};
export const speech = signal(readFlag(SPEECH_KEY));
export function setSpeech(on: boolean): void {
  speech.value = on;
  if (!on) stopSpeaking();
  try {
    localStorage.setItem(SPEECH_KEY, on ? 'on' : 'off');
  } catch {
    // Kept for this page only.
  }
}

function apply(t: Trainer, effects: readonly ShowGradeEffect[], always = false): void {
  const s = session.peek();
  if (!s || (effects.length === 0 && !always)) return;
  const next: SessionView = { ...s, tick: s.tick + 1 };
  let suspendedCard: CardId | undefined;
  let newLine = false;
  for (const e of effects) {
    switch (e.type) {
      case 'line': {
        next.line = e.line;
        const way = e.ways?.[0];
        if (way) next.pool = { route: way.route, routes: way.routes, graded: way.cards.length > 0 };
        else delete next.pool;
        const c = s.data.chapters.get(`${e.line.sid}/${e.line.cid}`);
        if (c) next.chapter = c;
        next.side = c && header(c, 'Orientation') === 'black' ? 'black' : 'white';
        delete next.arrow;
        delete next.alts;
        delete next.suspended;
        delete next.missed;
        delete next.lastBy;
        newLine = true;
        break;
      }
      case 'play':
        delete next.arrow;
        delete next.alts;
        next.lastBy = e.by;
        break;
      case 'alternatives':
        // A second press takes them away again.
        if (s.alts) delete next.alts;
        else next.alts = e.moves;
        break;
      case 'arrow':
        if (e.uci) next.arrow = e.uci;
        else delete next.arrow;
        break;
      case 'note':
        next.note = e.note;
        // The undo stays offered until the next line.
        if (e.note.kind === 'suspended' && suspendedCard) next.suspended = { card: suspendedCard, san: e.note.san };
        break;
      case 'record': {
        const ev = e.event;
        const now = new Date().toISOString();
        if (ev.k === 'alt') {
          void recordEvent?.({ t: now, ...ev });
          break;
        }
        answered.add(ev.card);
        if (ev.k === 'suspend') suspendedCard = ev.card;
        void recordEvent?.(ev.k === 'review' ? { t: now, ...ev } : { t: now, k: ev.k, card: ev.card });
        break;
      }
      case 'wait':
        stopTimer();
        timer = setTimeout(() => {
          timer = undefined;
          tickDue(e.id);
        }, e.ms);
        break;
      case 'answer':
        answered.add(e.card);
        // Asked again (a mistake retried, a line's later pass, a missed move again): counted once, and pinned or drilled once.
        if (e.repeat) break;
        next.answers++;
        if (e.ok) {
          next.right++;
          if (isGraded(s.of)) delete next.missed;
        } else {
          next.failed = [...next.failed, e.card];
          if (isGraded(s.of) && !pinned(s, e.card)) next.missed = e.card;
        }
        // Retry's and Drill's answers are kept for the mistake's streak (§5.341), a drill's for its pin's steps too.
        if (s.of.kind === 'retry' || s.of.kind === 'drill' || s.of.kind === 'pinned') {
          void recordEvent?.({ t: new Date().toISOString(), k: s.of.kind === 'retry' ? 'retry' : 'drill', card: e.card, ok: e.ok });
        }
        break;
      case 'done':
        stopTimer();
        next.done = e.summary;
        if (s.of.kind === 'twins' && s.plan.lines.length) twinRoundDone(s.of);
        break;
      case 'say':
        if (speech.peek()) say(e.text);
        break;
      case 'takeback':
        delete next.lastBy;
        break;
      case 'lineDone':
        break;
    }
  }
  // On the Chessnut Move, with its speech on (PLAN.md §5.192): the moves played for the user and
  // what the feedback line asks, for a session followed on the board. Show and grade's own speech
  // says its moves already.
  if (boardPrefs.peek().speak && boardLink.linked() && !(shower && speech.peek())) {
    const words = sessionSpeech(effects, { shown: s.selfGrade });
    if (words) say(words);
  }
  const v = t.view;
  // Retry and drill: the mistake a line asks can be pinned from the line's start, as it is met.
  const asked = v.line?.ask[0];
  if (newLine && (s.of.kind === 'retry' || s.of.kind === 'drill') && asked && !pinned(s, asked)) next.missed = asked;
  next.phase = v.phase;
  // "Again" from the session's end (§5.199): running again until the line's end ends it once more.
  if (v.phase !== 'sessionDone') delete next.done;
  if (t.canReplay) next.canReplay = true;
  else delete next.canReplay;
  // At the session's end the trainer's view stays on the last line's moves, so the board and "back
  // to the chapter" stay at them (§5.17).
  next.path = v.path;
  if (v.position) next.position = v.position;
  next.number = v.number;
  next.total = v.total;
  if (v.upcoming) next.upcoming = v.upcoming.line;
  else delete next.upcoming;
  if (v.limit) next.limit = v.limit;
  else delete next.limit;
  if (v.sequence) next.sequence = v.sequence;
  else delete next.sequence;
  if (v.offMain) next.offMain = v.offMain;
  else delete next.offMain;
  if (v.pass) next.pass = v.pass;
  else delete next.pass;
  if (v.retry) next.retry = v.retry;
  else delete next.retry;
  if (v.wrongMove) next.wrongMove = v.wrongMove.san;
  else delete next.wrongMove;
  // Marked only by the move that was wrong, not by what the wrong move leaves in the view after.
  if (v.wrongMove && movePlayed === v.wrongMove.uci) {
    next.miss = { uci: movePlayed, n: ++misses };
    // On the Chessnut Move (PLAN.md §5.229): the mistake's recorded sound. A right move stays quiet, as its speech does.
    if (boardPrefs.peek().verdictSounds && boardLink.linked() && boardLink.mirrored.peek()) verdictSound('mistake');
  }
  else if (!v.wrongMove) delete next.miss;
  if (v.savedAlt) next.savedAlt = v.savedAlt.san;
  else delete next.savedAlt;
  for (const k of ['comments', 'endQuiz', 'canQuiz', 'aside', 'asides'] as const) {
    if (v[k]) (next as unknown as Record<string, unknown>)[k] = v[k];
    else delete next[k];
  }
  next.dueLeft = dueLeft(s.plan, answered);
  const limit = optionsFor(s.of, trainPrefs.peek()).plyLimit ?? 0;
  const past = pastLimit(s.plan, answered, limit);
  if (past > 0) next.pastLimit = past;
  else delete next.pastLimit;
  const newPast = newPastLimit(s.plan, answered, limit);
  if (newPast > 0) next.newPastLimit = newPast;
  else delete next.newPastLimit;
  next.newLeft = s.plan.lines.flatMap((l) => l.teach).filter((c) => !answered.has(c)).length;
  session.value = next;
}

// ---- train ↔ study (§5.15), as Qchess's switch between Move Trainer and Study mode ----------

/** A session left for the study, to take up again from there. Kept per tab, across reloads. */
export interface LeftSession {
  of: SessionKind;
  answered: string[];
  /** The line on the board when it was left: "Train" takes the session up only from it (§5.83). */
  line?: { sid: string; cid: string; path: string[] };
}
const LEFT_KEY = 'repworks.leftSession';
function readLeft(): LeftSession | undefined {
  try {
    const raw = sessionStorage.getItem(LEFT_KEY);
    return raw ? (JSON.parse(raw) as LeftSession) : undefined;
  } catch {
    return undefined;
  }
}
export const left = signal<LeftSession | undefined>(readLeft());
function setLeft(value: LeftSession | undefined): void {
  if (left.peek() === undefined && value === undefined) return;
  left.value = value;
  try {
    if (value) sessionStorage.setItem(LEFT_KEY, JSON.stringify(value));
    else sessionStorage.removeItem(LEFT_KEY);
  } catch {
    // Kept for this page only.
  }
}
/** The session asked for by the switch: the next start of the same kind takes it up again. */
let resuming: string | undefined;

/** The screen a session kind runs on. */
export function sessionMode(of: SessionKind): Mode {
  switch (of.kind) {
    case 'queue':
      return of.scope === undefined ? { name: 'train' } : { name: 'train', sid: of.scope };
    case 'show':
      return of.scope === undefined ? { name: 'show' } : { name: 'show', sid: of.scope };
    case 'retry':
    case 'drill':
      return { name: 'practice', run: of.kind };
    case 'pinned':
      return { name: 'practice', run: of.all ? 'pins' : 'pinned' };
    case 'play':
      return { name: 'play', sid: of.sid, cid: of.cid, at: of.at, ...(of.from === undefined ? {} : { from: of.from }) };
    case 'line':
      return { name: 'train', sid: of.sid, cid: of.cid, at: of.at };
    case 'learn':
      return { name: 'learn', sid: of.sid, cid: of.cid };
    case 'missed':
      return { name: 'checklistMissed', sid: of.sid, side: of.side, ...(of.line ? { line: of.line } : {}) };
    case 'twins':
      return { name: 'checklistTwins', sid: of.sid, side: of.side, line: of.line };
    case 'branch':
      return { name: 'checklistTrain', sid: of.sid, side: of.side, line: of.line, ...(of.all ? { all: true as const } : {}) };
    case 'difficult':
      return { name: 'difficult' };
  }
}

/**
 * The chapter and moves of the study for a walk's first moves: the line's own; for a walk by another
 * way into a meeting position (§5.262), each stretch in its own chapter, so its comments and arrows
 * are found there.
 */
export function studyAt(s: SessionView, path: readonly string[]): { chapter: Chapter | undefined; path: string[] } {
  const line = s.line;
  if (!line?.via) return { chapter: s.chapter, path: [...path] };
  const place = walkPlace(line, path.length);
  return { chapter: s.data.chapters.get(`${place.line.sid}/${place.line.cid}`), path: place.line.path.slice(0, place.n) };
}

/**
 * "Study" on the training screen: the chapter of the line on the board, at the move on the board,
 * editable. The session is kept, to be taken up again by "Train"; undefined when no line is on
 * the board yet.
 */
export function leaveForStudy(): Mode | undefined {
  const s = session.peek();
  if (!s || !s.line) return undefined;
  // A walk by another way (§5.262) opens the line of the study at the move it stands for.
  const place = walkPlace(s.line, s.path.length);
  const line = place.line;
  setLeft({ of: s.of, answered: [...answered], line: { sid: line.sid, cid: line.cid, path: [...line.path] } });
  return { name: 'chapter', sid: line.sid, cid: line.cid, at: line.path.slice(0, place.n) };
}

/**
 * "Train" in the chapter view. A session left for the study is taken up again while the move shown
 * is still on the line it left (or on that line as since extended): planned afresh from the
 * repertoire as it now is, less what it already answered. The Interactive view starts again from
 * the move shown. Otherwise a repertoire study's training opens with the line through the move
 * shown selected, waiting to be started (§5.83), and a reference study, which has no cards, is
 * played from the move shown.
 */
export function trainingFrom(here: { sid: string; cid: string; at: readonly string[]; kind: StudyKind }): Mode {
  const l = left.peek();
  if (l && l.of.kind !== 'play' && onLine(l, here)) {
    resuming = sessionKey(l.of);
    return sessionMode(l.of);
  }
  if (here.kind === 'repertoire' && l?.of.kind !== 'play') return { name: 'train', sid: here.sid, cid: here.cid, at: [...here.at], pick: true };
  return { name: 'play', sid: here.sid, cid: here.cid, at: [...here.at] };
}

/** Whether the move shown is on the line a session was left at: one path leads on to the other. */
function onLine(l: LeftSession, here: { sid: string; cid: string; at: readonly string[] }): boolean {
  if (!l.line) return true;
  if (l.line.sid !== here.sid || l.line.cid !== here.cid) return false;
  const n = Math.min(l.line.path.length, here.at.length);
  for (let i = 0; i < n; i++) if (l.line.path[i] !== here.at[i]) return false;
  return true;
}
