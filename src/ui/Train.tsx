// The training screen (PLAN.md §5.7): the board first; under it the feedback line, the line's
// name and the comments of the move reached; one primary action per state, and the day's
// counters. The screen stays on while a session runs (Screen Wake Lock).
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useWakeLock } from './wakeLock.ts';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { chessgroundDests, chessgroundMove } from 'chessops/compat';
import { normalizeMove, type Position } from 'chessops/chess';
import { makeUci, parseSquare, parseUci } from 'chessops/util';
import type { Key } from '@lichess-org/chessground/types';
import { isNormal, type Role, type SquareName } from 'chessops/types';
import { standardUci } from '../core/chess/uci.ts';
import { analyseFrom, entryKey, open } from '../app/mode.ts';
import { commentId, endPreview, preview, stepPreview } from '../app/preview.ts';
import { beginTraining } from '../app/state.ts';
import { dataVersion } from '../app/sync.ts';
import { decidingNow, timeOffset } from '../app/time.ts';
import { goOnMs, moveMs, PACE_NAMES, paceSettings } from '../app/pace.ts';
import { analyseSession, command, configureSession, leaveSession, linesMode, quizzedLater, resumeSession, seekSequence, isGraded, leaveForStudy, mistakesOf, pinMissed, press, queueOf, quizComments, readLine, readingAt, session, sessionProblem, studyAt, setPace, setAutoNext, setSelfGrade, setSpeech, speech, trainData, twinMarkAt, undoSuspend, type SessionKind, type SessionView, type TrainData } from '../app/train.ts';
import { endTwin, hintTwin, playTwin, twinAsk } from '../app/twinAsk.ts';
import { browsedComment, browseStep, canBrowse, endBrowse, playTrainMove, pressKey } from '../app/trainLines.ts';
import { plyLimitMove, saveTrainPrefs, trainPrefs } from '../app/trainPrefs.ts';
import type { Line, RepertoireIndex } from '../core/repertoire/index.ts';
import type { Mode } from '../core/app/fsm.ts';
import { pressOf } from '../core/train/showGrade.ts';
import { holdMediaKeys } from '../platform/mediaKeys.ts';
import { canSpeak } from '../platform/speech.ts';
import type { Note } from '../core/train/trainer.ts';
import { header } from '../core/study/model.ts';
import { nodeAt, positionAt, startPosition } from '../core/study/tree.ts';
import { lineThrough } from '../core/train/browse.ts';
import { studyLine, walkPlace } from '../core/train/pools.ts';
import { Board } from './Board.tsx';
import { MissLessons } from './Lessons.tsx';
import { AfterMiss } from './AfterMiss.tsx';
import { useBoardMirror } from './boardMirror.ts';
import { BoardNote } from './BoardLink.tsx';
import { ModeSwitch } from './ModeSwitch.tsx';
import { CommentText, endPreviewOnBoard, PreviewBar, previewBoard } from './CommentText.tsx';
import { firstNewLine, LineList, nextLine } from './LineList.tsx';
import { setMark } from '../app/lineMarks.ts';
import { openTrainSettings } from './TrainSettings.tsx';
import { Back, Stuck } from './Back.tsx';
import { LineReader } from './Read.tsx';
import { phone } from './phone.ts';
import { FloatingMenu } from './MoveMenu.tsx';
import { asideLastMove, CommentOffer } from './CommentOffer.tsx';

const ASKING = new Set(['ask', 'teach', 'wrong', 'shown']);
/** On the Chessnut Move, a sequence stepped through (← →): only the move stopped on this long is driven (ms). */
const BOARD_STEP_MS = 1000;
const COMMENTS_SHOWN = new Set(['teach', 'wrong', 'shown', 'lineDone']);

/**
 * What the feedback line says (§5.7): only what asks something of the user (§5.17). "Your move"
 * and "Correct" say nothing: the board shows both. `shownRetry`: show and grade is retrying a
 * line's mistakes, which the line says throughout, so the board going back isn't taken for a new line.
 */
export function noteText(note: Note | undefined, shownRetry = false): string {
  if (!note) return '';
  if (shownRetry) {
    switch (note.kind) {
      case 'retryMistakes':
        return `Not a new line: ${note.count === 1 ? 'your mistake' : `your ${note.count} mistakes`} again`;
      case 'retry':
        return 'Your mistake again: show it';
      case 'shown':
        return `Your mistake again: ${note.san}`;
    }
  }
  switch (note.kind) {
    case 'yourMove':
    case 'correct':
      return '';
    case 'newTry':
      return 'New move: find it';
    case 'sequence':
      return note.count === 1 ? 'New move: watch it, then play it' : `${note.count} new moves: watch them, then play them`;
    case 'played':
      return 'That’s the move: it comes back soon';
    case 'wrong':
      return 'Not in your repertoire: try again';
    case 'shown':
      return `Play ${note.san}`;
    case 'newMove':
      return `New move: play ${note.san}`;
    case 'taught':
      if (note.branch) return note.alternative ? `Alternative line: ${note.san}, new move found` : `${note.san}: your other branch, new move found`;
      return note.found ? `New move found: ${note.san}` : `New move learned: ${note.san}`;
    case 'alsoPlays':
      return 'Also in your repertoire. It has another move here too: find it';
    case 'otherBranch':
      if (note.alternative) return note.ok ? `Alternative line: ${note.san}, followed` : `Alternative line: ${note.san}, followed; it comes back when you choose it again`;
      return note.ok ? `${note.san}: your other branch, followed` : `${note.san}: your other branch, followed; it comes back soon`;
    case 'backToMain':
      return 'Back at the choice: play the main line’s move';
    case 'alternative':
      return `${note.san}: a good alternative, but your repertoire plays something else: try again`;
    case 'altSaved':
      return `${note.san} saved as an alternative: try again`;
    case 'misclick':
      return `${note.san} taken back as a misclick: try again`;
    case 'suspended':
      return `${note.san} will always be played for you`;
    case 'retryMistakes':
      return `${note.count === 1 ? 'Your mistake' : `Your ${note.count} mistakes`} again: each right ${note.need === 1 ? 'once' : `${note.need} times in a row`}`;
    case 'retry':
      return note.need === 1 ? 'Your mistake again: find it' : `Your mistake again: ${note.streak} of ${note.need} right in a row`;
    case 'repeat':
      return `The line again: ${note.pass} of ${note.of}`;
    case 'missedAgain':
      return 'Missed earlier: once more';
    case 'replay':
      return 'The line again: nothing graded';
    case 'aside':
      return `${note.important ? 'Important line' : 'Line'} from the comments${note.of > 1 ? ` · ${note.n} of ${note.of}` : ''}`;
    case 'asideWrong':
      return 'Not the comment’s move: try again';
    case 'asideAlso':
      return 'The comments play that here too, in another line: find this one’s';
  }
}

/** The moves so far, numbered from the chapter's start (`1. e4 c5 2. Nf3`). */
export function numbered(start: Position, path: readonly string[]): string {
  let n = start.fullmoves;
  let turn = start.turn;
  const out: string[] = [];
  path.forEach((san, i) => {
    if (turn === 'white') out.push(`${n}. ${san}`);
    else out.push(i === 0 ? `${n}... ${san}` : san);
    if (turn === 'black') n++;
    turn = turn === 'white' ? 'black' : 'white';
  });
  return out.join(' ');
}

/** The last move of `path`, numbered (`5. Nf3`, `5... Nc6`). */
function lastMoveNamed(start: Position, path: readonly string[]): string {
  const i = path.length - 1;
  const black = (i + (start.turn === 'black' ? 1 : 0)) % 2 === 1;
  const n = start.fullmoves + Math.floor((i + (start.turn === 'black' ? 1 : 0)) / 2);
  return `${n}${black ? '...' : '.'} ${path[i]}`;
}

/** Analyse: the analysis board at the session's position, the session kept for this entry. */
const analyse = () => {
  const board = analyseSession();
  if (board) analyseFrom(board);
};

const TITLES = { retry: 'Retry mistakes', drill: 'Drill mistakes', pinned: 'Drill pinned', show: 'Show and grade', difficult: 'Difficult lines', twins: 'Look-alikes', missed: 'Missed in the test' } as const;

export function TrainScreen(props: { of: SessionKind }) {
  const key = JSON.stringify(props.of);
  useEffect(() => {
    // Come back to (from the analysis board, say): the session as it was left. Else a new one.
    const entry = entryKey();
    if (!resumeSession(props.of, entry)) void beginTraining(props.of);
    return () => leaveSession(entry);
  }, [key]);
  const s = session.value;
  const running = !!s && !s.done;
  // The session's end, or another session, ends a preview of a comment's line.
  useEffect(() => endPreview, [key, running]);
  useWakeLock(running);
  // Nothing to train yet, and new data arrives (a sync just after setup): look again.
  const version = dataVersion.value;
  const empty = !!s?.done && s.plan.lines.length === 0;
  // …or the time travelled to changes (§5.17).
  const offset = timeOffset.value;
  useEffect(() => {
    if (empty) void beginTraining(props.of);
  }, [version, offset]);

  const showing = running && s.selfGrade;
  // Read when a key arrives, not when the listener was added: the listener is replaced in an effect,
  // after the screen is drawn, so a 2 pressed just after 1 would otherwise reach the old one.
  const showingNow = useRef(showing);
  showingNow.current = showing;
  const runningNow = useRef(running);
  runningNow.current = running;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const showing = showingNow.current;
      const target = e.target as HTMLElement | null;
      // Never swallowed in a text field, and a held key is one press. The line read takes its own keys.
      if ((target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) || readingAt.peek() !== undefined) return;
      // A line from a comment on the board takes ← → and Escape first (§5.12), at a session's end too.
      if (preview.peek()?.owner === 'train' && (e.key === 'Escape' || e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        if (e.key === 'Escape') return endPreview();
        // At a line's end outside show and grade, across every comment of the line (§5.200).
        if (!browseStep(e.key === 'ArrowLeft' ? -1 : 1)) stepPreview(e.key === 'ArrowLeft' ? -1 : 1);
        return;
      }
      // ← → at a line's end outside show and grade browse the comments' lines (§5.200), at the session's end too.
      if (!showing && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && browseStep(e.key === 'ArrowLeft' ? -1 : 1)) return e.preventDefault();
      if (!runningNow.current) return;
      // A look-alike asked beside a miss (§5.322): Space shows its move, Escape goes on with the line.
      if (twinAsk.peek()) {
        if (e.key === 'Escape') endTwin();
        else if (e.key === ' ' && !(target && target.tagName === 'BUTTON')) hintTwin();
        else return;
        return e.preventDefault();
      }
      if (e.key === 'Escape') command('stop');
      else if (showing && !e.repeat && pressOf(e.key)) pressKey(pressOf(e.key)!);
      // "1" switches a session to show and grade, as in Chessable (§5.16).
      else if (!showing && !e.repeat && e.key === '1') setSelfGrade(true);
      else if (!showing && e.key === ' ' && !(target && target.tagName === 'BUTTON')) command('hint');
      // Backspace: the last wrong move was a misclick (nothing when there is none).
      else if (!showing && e.key === 'Backspace') command('misclick');
      else return;
      e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // The ring's buttons, when they arrive as media keys rather than key events (§5.9).
  useEffect(() => {
    if (!showing) return;
    const keys = holdMediaKeys({ onNext: () => pressKey('next'), onPrevious: () => pressKey('wrong') });
    return () => keys.stop();
  }, [showing]);

  if (sessionProblem.value) {
    const p = props.of;
    return <Stuck parent={p.kind === 'play' ? { name: 'chapter', sid: p.sid, cid: p.cid, at: p.at } : p.kind === 'branch' || p.kind === 'twins' || p.kind === 'missed' ? checklistOf(p) : { name: 'list' }}>{sessionProblem.value}</Stuck>;
  }
  if (!s) return <p class="muted">Reading the repertoire…</p>;
  const of = s.of;
  const chapterName = (sid: string, cid: string) => {
    const c = s.data.chapters.get(`${sid}/${cid}`);
    return c ? (header(c, 'ChapterName') ?? cid) : cid;
  };
  const title =
    of.kind === 'queue'
      ? `Training · ${s.scope ? (s.data.studyNames.get(s.scope) ?? s.scope) : 'Whole repertoire'}`
      : of.kind === 'line'
        ? `Line · ${chapterName(of.sid, of.cid)}`
        : of.kind === 'learn'
          ? `Learn · ${chapterName(of.sid, of.cid)}`
      : of.kind === 'branch'
        ? `Checklist lines${of.all ? ' (all)' : ''} · ${s.data.studyNames.get(of.sid) ?? of.sid}`
      : of.kind === 'play'
        ? `Play · ${s.chapter ? (header(s.chapter, 'ChapterName') ?? of.cid) : of.cid}`
        : (of.kind === 'pinned' && of.all ? 'Drill all pins' : TITLES[of.kind]) + ('only' in of && of.only ? ' · the missed ones' : '');
  // Opened from a link: the Interactive view goes up to its chapter, at the move on the board.
  // A checklist line's lines go back to the checklist, its study unfolded (§5.267).
  const parent: Mode = of.kind === 'play' ? { name: 'chapter', sid: of.sid, cid: of.cid, at: s.path.length ? s.path : of.at } : of.kind === 'branch' || of.kind === 'twins' || of.kind === 'missed' ? checklistOf(of) : { name: 'list' };
  // Qchess's switch: the line on the board, in its study, editable; "Train" there takes this up again.
  // With no line on the board, the study the screen is about (§5.16).
  const toStudy = () => {
    const there = leaveForStudy() ?? studyOf(s);
    if (there) open(there);
  };
  const data = trainData.value ?? s.data;
  const listed = of.kind === 'queue' || of.kind === 'show' || of.kind === 'line' || of.kind === 'learn';
  const read = readingAt.value;
  return (
    <div class="train">
      <div class="chapter-head">
        <Back parent={parent} />
        <div class="titles">
          <span class="study-title">{title}</span>
        </div>
        <button type="button" class="icon" aria-label="Training settings" title="Training settings" onClick={openTrainSettings}>
          ⚙
        </button>
        <ModeSwitch current="train" {...(s.line || studyOf(s) ? { onStudy: toStudy } : {})} />
      </div>
      {/* The frame the study's shares on a wide screen, so the board stays put on Study ↔ Train. */}
      <div class="train-frame">
        <div class={`train-body${listed ? ' with-list' : ''}`}>
          {listed && <Lines data={data} scope={s.scope} active={s.line && { sid: studyLine(s.line).sid, cid: studyLine(s.line).cid, path: studyLine(s.line).path }} nothing={!!s.done && s.plan.lines.length === 0} started={running ? key : undefined} />}
          {/* A line's or a session's end keeps the board on its last position (§5.17). */}
          <div class="train-main">{read !== undefined && s.line && s.chapter ? <ReadInSession s={s} line={s.line} ply={read} /> : s.done && !(s.position && s.plan.lines.length > 0) ? <Done s={s} /> : <Session s={s} />}</div>
        </div>
      </div>
    </div>
  );
}

/** The session's end: on a card, or under the board kept at the last position (`inline`). */
/** `nextNear`: "Next line" is under the board (a phone's, beside the feedback line), not here. */
function Done(props: { s: SessionView; inline?: boolean; nextNear?: boolean }) {
  const { done, plan, of } = props.s;
  const cls = props.inline ? 'train-done train-done-inline' : 'card train-done';
  if (!done) return null;
  if (of.kind === 'play') {
    return (
      <section class={cls} aria-label="Session done">
        <h2>Line played</h2>
        <p>
          {props.s.answers} move{props.s.answers === 1 ? '' : 's'}, {props.s.right} right first time. Nothing recorded: training keeps its schedule.
        </p>
        <div class="actions">
          <button type="button" onClick={() => void beginTraining(of)}>
            Play again
          </button>
          <button type="button" class="secondary" onClick={() => open({ name: 'read', sid: of.sid, cid: of.cid, at: of.at, ...(of.from === undefined ? {} : { from: of.from }) })}>
            Read the line
          </button>
          <button type="button" class="secondary" onClick={() => open({ name: 'chapter', sid: of.sid, cid: of.cid, at: props.s.path.length ? props.s.path : of.at })}>
            Back to the chapter
          </button>
        </div>
      </section>
    );
  }
  // Show and grade records its grades; retry, drill and the pins never do.
  const practice = !isGraded(of);
  if (of.kind === 'difficult' && plan.lines.length === 0) {
    return (
      <section class={cls} aria-label="Session done">
        <h2>No difficult moves</h2>
        <p>A move is difficult after two lapses, or when it keeps being missed (FSRS difficulty 7 or more). None is now.</p>
        <div class="actions">
          <button type="button" onClick={() => open({ name: 'train' })}>
            Today's queue
          </button>
          <button type="button" class="secondary" onClick={() => open({ name: 'list' })}>
            Home
          </button>
        </div>
      </section>
    );
  }
  if (of.kind === 'branch' && plan.lines.length === 0) {
    return (
      <section class={cls} aria-label="Session done" data-testid="branch-nothing">
        <h2>Nothing to learn or review</h2>
        <p>{of.all ? 'No line through this checklist line has a move to ask yet.' : 'Every line through this checklist line is learned, and none is due today.'}</p>
        <div class="actions">
          <BackToChecklist of={of} />
          <button type="button" class="secondary" onClick={() => open({ name: 'list' })}>
            Home
          </button>
        </div>
      </section>
    );
  }
  if (!practice && plan.lines.length === 0) return <NothingToTrain s={props.s} />;
  const after = of.kind === 'line' ? nextLine(trainData.value ?? props.s.data, props.s.scope, { sid: of.sid, cid: of.cid, path: of.at }) : undefined;
  // "Again" (§5.199): the last line once more, nothing graded; the session started afresh is then
  // "Train again".
  const lineAgain = !practice && props.s.canReplay && plan.lines.length > 0;
  // A drill's misses once more (§5.341), as often as some are left.
  const drill = of.kind === 'retry' || of.kind === 'drill' || of.kind === 'pinned' || of.kind === 'missed' ? of : undefined;
  const failed = drill ? props.s.failed : [];
  const ofToday = of.kind === 'retry' || of.kind === 'drill';
  const settledToday = ofToday && plan.lines.length === 0 ? mistakesOf(props.s.data, Date.now()).length : 0;
  return (
    <section class={cls} aria-label="Session done">
      <h2>{plan.lines.length === 0 ? 'Nothing to practise now' : of.kind === 'line' ? 'Line done' : 'Session done'}</h2>
      {practice && plan.lines.length > 0 && (
        <p>
          {props.s.answers} move{props.s.answers === 1 ? '' : 's'}, {props.s.right} right first time. Nothing graded: these moves keep their schedule.
        </p>
      )}
      {settledToday > 0 && <p>Every mistake of today is right twice in a row, and those are left out. The switch is on the mistakes page.</p>}
      {of.kind === 'difficult' && plan.lines.length > 0 && (
        <p>
          {done.lines} line{done.lines === 1 ? '' : 's'} · {props.s.answers} move{props.s.answers === 1 ? '' : 's'} asked, {props.s.right} right first time · {done.reviews} due graded, the rest practice
        </p>
      )}
      {!practice && of.kind !== 'difficult' && plan.lines.length > 0 && (
        <p>
          {done.lines} line{done.lines === 1 ? '' : 's'} · {done.reviews} move{done.reviews === 1 ? '' : 's'} reviewed, {done.good} right first time · {done.taught} new
          {done.suspended > 0 && <> · {done.suspended} always played for you</>}
          {props.s.asides && (
            <>
              {' '}
              · {props.s.asides.lines} line{props.s.asides.lines === 1 ? '' : 's'} from the comments, {props.s.asides.right} of {props.s.asides.moves} moves found first time
            </>
          )}
        </p>
      )}
      {!practice && <MissLessons />}
      {after && trainPrefs.value.lineEnd === 'go' && <GoingOn line={after.line} number={after.number} data={trainData.value ?? props.s.data} from={props.s.line} />}
      <div class="actions">
        {after && !props.nextNear && <NextLineButton line={after.line} />}
        {(of.kind === 'branch' || of.kind === 'twins' || of.kind === 'missed') && <BackToChecklist of={of} />}
        {lineAgain && <AgainButton />}
        {drill && failed.length > 0 && (
          <button type="button" onClick={() => void beginTraining({ ...drill, only: failed })} title="Only the moves that weren’t right first time">
            {failed.length === 1 ? 'Retry the missed move' : `Retry the ${failed.length} missed moves`}
          </button>
        )}
        <button type="button" class={after || lineAgain || failed.length > 0 || of.kind === 'branch' || of.kind === 'twins' || of.kind === 'missed' ? 'secondary' : undefined} onClick={() => void beginTraining(of)}>
          {!lineAgain && (practice || of.kind === 'line' || of.kind === 'difficult') ? 'Again' : 'Train again'}
        </button>
        {props.inline && props.s.line && (
          <button type="button" class="secondary" onClick={() => readLine(props.s.path.length)} title="Step through the whole line and its comments">
            Read
          </button>
        )}
        {props.inline && props.s.position && (
          <button type="button" class="secondary" onClick={analyse} title="The analysis board at this position">
            Analyse
          </button>
        )}
        {of.kind === 'difficult' && (
          <button type="button" class="secondary" onClick={() => open({ name: 'train' })}>
            Today's queue
          </button>
        )}
        {(of.kind === 'line' || of.kind === 'learn') && (
          <button type="button" class="secondary" onClick={() => open({ name: 'train', sid: of.sid })}>
            Today's queue
          </button>
        )}
        {(!practice || ofToday) && (
          <button type="button" class="secondary" onClick={() => open({ name: 'mistakes' })}>
            Mistakes
          </button>
        )}
        <button type="button" class="secondary" onClick={() => open({ name: 'list' })}>
          Home
        </button>
      </div>
    </section>
  );
}

type OfChecklist = Extract<SessionKind, { kind: 'branch' | 'twins' | 'missed' }>;
/** The checklist at the line a session was opened from (§5.267, §5.326). */
const checklistOf = (of: OfChecklist): Mode => ({ name: 'checklists', sid: of.sid, side: of.side, ...(of.line ? { line: of.line } : {}) });

/** Back to the checklist a checklist line's lines were opened from, at that line. */
function BackToChecklist(props: { of: OfChecklist }) {
  return (
    <button type="button" data-testid="back-to-checklist" onClick={() => open(checklistOf(props.of))}>
      Back to the checklist
    </button>
  );
}

/**
 * Show sequence: steps within the moves shown (← → Home End), and "Play it" (Enter) to replay them
 * from their start.
 */
function SequenceControls(props: { s: SessionView; seq: { from: number; to: number } }) {
  const { from, to } = props.seq;
  const at = props.s.path.length;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      // A comment's line on the board takes the arrows first (§5.12).
      if (e.defaultPrevented || (target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.closest('dialog')))) return;
      if (e.key === 'Enter' && !(target && target.tagName === 'BUTTON')) {
        e.preventDefault();
        return command('ready');
      }
      const ply = e.key === 'ArrowLeft' ? at - 1 : e.key === 'ArrowRight' ? at + 1 : e.key === 'Home' ? from : e.key === 'End' ? to : undefined;
      if (ply === undefined) return;
      e.preventDefault();
      seekSequence(ply);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [at, from, to]);
  return (
    <>
      <span class="train-seq-nav" role="group" aria-label="Step through the sequence">
        <button type="button" class="secondary" aria-label="Sequence start" title="Sequence start (Home)" disabled={at <= from} onClick={() => seekSequence(from)}>
          ⏮
        </button>
        <button type="button" class="secondary" aria-label="Back" title="Back (←)" disabled={at <= from} onClick={() => seekSequence(at - 1)}>
          ◀
        </button>
        <button type="button" class="secondary" aria-label="Forward" title="Forward (→)" disabled={at >= to} onClick={() => seekSequence(at + 1)}>
          ▶
        </button>
        <button type="button" class="secondary" aria-label="Sequence end" title="Sequence end (End)" disabled={at >= to} onClick={() => seekSequence(to)}>
          ⏭
        </button>
      </span>
      <button type="button" onClick={() => command('ready')} title="Play the sequence from its start (Enter)">
        Play it
      </button>
    </>
  );
}

function Session(props: { s: SessionView }) {
  const s = props.s;
  const [promotion, setPromotion] = useState<{ orig: Key; dest: Key } | undefined>(undefined);
  const show = s.selfGrade;
  // A look-alike asked beside a miss (§5.322) has the board until it is answered or skipped.
  const twin = twinAsk.value;
  const asking = twin ? twin.state !== 'right' : ASKING.has(s.phase) && !show;
  const pos = twin ? twin.position : s.position;
  const playHere = twin ? playTwin : playTrainMove;
  const miss = twin ? twin.miss : s.miss;
  const board = useMemo(() => {
    if (!pos) return undefined;
    let lastMove: [Key, Key] | undefined;
    // The last move as the Chessnut Move lights it: castling as the king's two squares.
    let lastUci: string | undefined;
    if (!twin && s.chapter && s.path.length) {
      const start = startPosition(s.chapter);
      if (start) {
        for (const san of s.path.slice(0, -1)) start.play(parseSan(start, san)!);
        const m = parseSan(start, s.path[s.path.length - 1]!);
        if (m) {
          lastMove = chessgroundMove(m) as [Key, Key];
          lastUci = isNormal(m) ? standardUci(start, m) : undefined;
        }
      }
    }
    // A line from the comments (§5.98): its own last move, once one is played.
    if (!twin && s.aside && s.aside.ply > 0) {
      lastMove = asideLastMove(s);
      lastUci = lastMove?.join('');
    }
    return { fen: makeFen(pos.toSetup()), dests: chessgroundDests(pos) as Map<Key, Key[]>, lastMove, lastUci, check: pos.isCheck() };
    // The tick sets the board again after a takeback, to the same position.
  }, [pos, s.tick]);

  const onMove = (orig: Key, dest: Key) => {
    if (!pos) return;
    const piece = pos.board.get(parseSquare(orig)!);
    if (piece?.role === 'pawn' && (dest[1] === '8' || dest[1] === '1')) return setPromotion({ orig, dest });
    playHere(makeUci(normalizeMove(pos, { from: parseSquare(orig)!, to: parseSquare(dest)! })));
  };
  const promote = (role: Role) => {
    if (!promotion) return;
    playHere(makeUci({ from: parseSquare(promotion.orig)!, to: parseSquare(promotion.dest)!, promotion: role }));
    setPromotion(undefined);
  };

  const shownLine = previewBoard('train');  // Show and grade's lines mode at a line's end (§5.198).
  const lines = linesMode.value;
  const stepping = show && lines === 'on' && !s.done && s.phase === 'lineDone';
  const arrowUci = twin ? (twin.state === 'wrong' ? twin.ours.uci : undefined) : s.arrow;
  const arrow = arrowUci && !shownLine ? parseUci(arrowUci) : undefined;
  const sq = (n: number) => `${'abcdefgh'[n & 7]}${(n >> 3) + 1}` as SquareName;
  // A walk by another way (§5.262) finds each stretch's node in its own chapter.
  const nodeOf = (path: readonly string[]) => {
    const at = studyAt(s, path);
    return at.chapter ? nodeAt(at.chapter, at.path) : undefined;
  };
  const node = nodeOf(s.path);
  // At a line's end the study's arrows of its last move are drawn too (the owner's request,
  // 2026-10-09); before it they could give a move away.
  const atEnd = !!s.done || s.phase === 'lineDone';
  // Show and grade's Space (§5.114): the alternatives saved here, in blue.
  const alts = shownLine || twin ? [] : (s.alts ?? []).flatMap((a) => {
    const m = parseUci(a.uci);
    return m && 'from' in m ? [{ brush: 'blue' as const, orig: sq(m.from), dest: sq(m.to) }] : [];
  });
  // What sets a look-alike apart from the position before it, circled while it is asked.
  const mark = twin ? twin.mark : s.phase === 'ask' || s.phase === 'wrong' ? twinMarkAt(s) : undefined;
  const different = shownLine || !mark || twin?.state === 'right' ? [] : mark.squares.map((x) => ({ brush: 'yellow' as const, orig: x as SquareName }));
  const shapes = [...(arrow && 'from' in arrow ? [{ brush: 'green' as const, orig: sq(arrow.from), dest: sq(arrow.to) }] : []), ...alts, ...(atEnd && !shownLine && !twin ? (node?.shapes ?? []) : []), ...different];
  // The Chessnut Move follows the session's board (PLAN.md §5.192): its position driven, a move
  // made by hand played as one made here, the arrows lit as they are drawn, the user's own move
  // green once it is taken and a wrong one red until the move asked is played. A comment's line
  // stepped through on the screen is not followed: the board stays on the session's position,
  // taking no move.
  const lastUci = board?.lastUci;
  useBoardMirror(
    board
      ? {
          fen: board.fen,
          movable: asking && !shownLine,
          orientation: s.side,
          onMove: playHere,
          marks: {
            lastUci,
            arrows: shapes,
            played: shownLine ? undefined : miss ? { uci: miss.uci, brush: 'red' } : !twin && s.lastBy === 'user' && !show && lastUci ? { uci: lastUci, brush: 'green' } : undefined,
          },
          ...(s.phase === 'previewed' ? { delayMs: BOARD_STEP_MS } : {}),
        }
      : undefined,
  );
  // Comments of the move reached only where they are read (the owner's request, 2026-10-11): a
  // move taught or shown, after a wrong move, and at the line's end. While the moves go by and
  // one is asked they stay hidden: they came and went with each move, and could give it away.
  // Not while a line from the comments is on the board: the comment there writes its moves.
  // Browsing the comments' lines at a line's end (§5.200): the comments of the move browsed, named,
  // every line in them shown, those still to be quizzed too.
  const browsed = browsedComment(s);
  const browsing = linesMode.value === 'browse';
  const commentPath = browsed?.path ?? s.path;
  const commentNode = browsed ? nodeOf(browsed.path) : node;
  const comments = s.aside ? [] : s.done || COMMENTS_SHOWN.has(s.phase) ? (commentNode?.comments ?? []) : [];
  // A line of a comment shown that is still to be quizzed is left out of its text (§5.98).
  const quizzed = browsing ? undefined : quizzedLater(s);
  const browsable = !show && canBrowse(s);
  const start = s.chapter ? startPosition(s.chapter) : undefined;
  const moves = start ? numbered(start, s.path) : s.path.join(' ');
  const aside = s.aside;
  const asideMoves = aside && aside.ply > 0 ? numbered(aside.line.positions[0]!, aside.line.sans.slice(0, aside.ply)) : '';
  // A walk by another way, or on past a transposition (§5.262, §5.291): the chapter of the stretch on the board.
  const named = s.line?.via ? (studyAt(s, s.path).chapter ?? s.chapter) : s.chapter;
  const chapterName = named ? (header(named, 'ChapterName') ?? named.id) : '';
  const commentPositions = () => {
    const at = studyAt(s, commentPath);
    const was = commentPath.length ? studyAt(s, commentPath.slice(0, -1)) : undefined;
    const after = at.chapter && positionAt(at.chapter, at.path);
    return after ? { after, before: was?.chapter ? positionAt(was.chapter, was.path) : undefined } : undefined;
  };
  const browsedMove = browsed && start ? (browsed.path.length ? `After ${lastMoveNamed(start, browsed.path)}` : 'At the start') : '';

  // A line's end in Learn, the queue or show and grade (§5.17): the next line named, and "Next
  // line" when it waits for it. With lines from the comments to quiz it always waits, for "Next
  // line" or "Quiz lines" (§5.98), at the session's last line too.
  const endQuiz = !s.done && s.phase === 'lineDone' ? (s.endQuiz ?? 0) : 0;
  // Stopped at the ply limit (§5.194): "Continue" goes on past it, beside "Next line"; the
  // session's last line always waits there, for "Continue" or "Finish".
  const limit = !s.done && s.phase === 'lineDone' ? s.limit : undefined;
  const holding = (!s.done && s.phase === 'lineDone' && s.upcoming !== undefined && (s.of.kind === 'learn' || s.of.kind === 'queue' || s.of.kind === 'show' || s.of.kind === 'difficult' || s.of.kind === 'branch')) || endQuiz > 0 || !!limit;
  // Auto-next (§5.281): the lines from the comments are quizzed by themselves after the pause, so nothing waits for them.
  const autoNext = trainPrefs.value.lineEnd === 'go' && autoNextFor(s.of);
  const waits = holding && (trainPrefs.value.lineEnd === 'wait' || (endQuiz > 0 && !(autoNext && s.canQuiz)) || (!!limit && !s.upcoming));
  const nextLabel = s.upcoming ? 'Next line' : 'Finish';
  const continueButton = limit && (
    <button type="button" class="secondary train-continue" onClick={() => command('continue')} title={`On past the ply limit: this line's last ${limit.past === 1 ? 'move' : `${limit.past} moves`}`}>
      Continue
    </button>
  );
  const upcoming = s.upcoming && `Line ${lineNumber(s.data.index, s.upcoming)}${s.line && s.upcoming.cid !== s.line.cid ? ` · ${chapterNameOf(s, s.upcoming)}` : ''}`;
  // On a phone the button that goes on at a line's end is beside the feedback line, under the
  // board: in the panel it was below the fold (the owner's request, 2026-10-27). Hint keeps its
  // place in the panel, so nothing there moves.
  const nextNear = phone.value && waits;
  const of = s.of;
  const doneNext = phone.value && s.done && of.kind === 'line' ? nextLine(trainData.value ?? s.data, s.scope, { sid: of.sid, cid: of.cid, path: of.at }) : undefined;
  const hint = (
    <button type="button" disabled={twin ? twin.state !== 'ask' : s.phase !== 'ask' && s.phase !== 'wrong'} onClick={() => (twin ? hintTwin() : command('hint'))}>
      Hint
    </button>
  );
  return (
    <div class={`train-grid train-session${s.offMain ? ' off-main' : ''}`} data-phase={s.done ? 'done' : s.phase}>
      <div class="train-board" onPointerDown={shownLine ? endPreviewOnBoard : undefined}>
        {board && (
          <Board
            fen={shownLine?.fen ?? board.fen}
            orientation={s.side}
            turn={shownLine?.turn ?? pos!.turn}
            dests={asking && !shownLine ? board.dests : new Map()}
            lastMove={shownLine ? shownLine.lastMove : board.lastMove}
            check={shownLine?.check ?? board.check}
            shapes={shapes}
            drawMode={false}
            brush="green"
            onMove={onMove}
            miss={miss && !shownLine ? { uci: miss.uci, key: `${twin ? 'twin' : ''}${miss.n}` } : undefined}
            promotion={promotion && { dest: promotion.dest, onPick: (role) => (role ? promote(role) : setPromotion(undefined)) }}
          />
        )}
        <PreviewBar owner="train" side={s.side} />
        {/* One line, always its height, so the board never moves (§5.17). */}
        <div class="train-feedback-row">
        <p class={`feedback train-feedback note-${holding ? 'next' : (s.note?.kind ?? 'none')}${s.note?.kind === 'aside' && s.note.important ? ' important' : ''}${s.retry && !holding ? ' retrying' : ''}`} role="status">
          {s.done ? '' : twin ? `Look-alike ${twin.step} of 2: ${twin.state === 'right' ? 'right' : twin.state === 'wrong' ? 'play our move' : 'what do we play here?'}` : browsing ? `The comments’ lines${browsedMove ? ` · ${browsedMove}` : ''}: → the next move, ← the one before, Escape back to the line’s end` : stepping ? 'The comments’ lines: 2 the next move, 4 the one before; on from the last, back to the line’s end' : holding ? `${lines === 'armed' && show ? '4 again: step through the comments’ lines by 2 and 4 · ' : ''}${limit ? `Ply limit: ${limit.past} more move${limit.past === 1 ? '' : 's'} in this line` : 'Line done'}${upcoming ? ` · Next: ${upcoming}` : ''}` : s.alts ? (s.alts.length ? `Alternatives: ${s.alts.map((m) => m.san).join(', ')}` : 'No alternatives saved here') : noteText(s.note, show && !!s.retry)}
        </p>
        {/* On a phone the panel's buttons are below the fold: a misclick is taken back beside the note. */}
        {twin && (
          <button type="button" class="secondary train-misclick-near" data-testid="twin-skip-near" onClick={endTwin} title="On with the line; nothing here is graded">
            Skip
          </button>
        )}
        {!s.done && !twin && s.wrongMove && !show && (
          <button type="button" class="secondary train-misclick-near" onClick={() => command('misclick')} title={`A slip of the hand: ${s.wrongMove} isn’t counted as wrong`}>
            Misclick
          </button>
        )}
        {nextNear && continueButton}
        {nextNear && (
          <button type="button" class="train-next-near" onClick={() => command('next')}>
            {nextLabel}
          </button>
        )}
        {doneNext && <NextLineButton line={doneNext.line} near />}
        </div>
        <AfterMiss s={s} />
      </div>
      <div class="train-panel">
        <div class="train-counters-row">
        <p class="train-counters" aria-label="Left today">
          {s.of.kind === 'play' ? (
            <>
              {s.right} of {s.answers} right first time
            </>
          ) : isGraded(s.of) ? (
            <>
              <span>
                {s.dueLeft} due{s.pastLimit ? <span class="train-past-limit" title="Due moves past the ply limit: they stay due"> ({s.pastLimit} past the limit)</span> : null}
              </span>{' '}
              · <span>
                {s.newLeft} new{s.newPastLimit ? <span class="train-past-limit" title="New moves past the ply limit: they stay new"> ({s.newPastLimit} past the limit)</span> : null}
              </span>{' '}
              · line {s.number} of {s.total}
              {s.pass && <span class="train-pass"> · {s.pass.n} of {s.pass.of} times</span>}
              {s.retry && <span class="train-retry"> · mistakes left {s.retry.left}</span>}
            </>
          ) : (
            <>
              {s.number} of {s.total} · {s.right} of {s.answers} right
            </>
          )}
        </p>
        <CommentOffer s={s} />
        {usesLimit(s.of) && trainPrefs.value.plyLimit > 0 && <PlyLimitChip ply={trainPrefs.value.plyLimit} />}
        <TrainMenu graded={isGraded(s.of)} suspend={!s.done && asking && !aside} skip={!s.done && s.of.kind !== 'play' && s.of.kind !== 'line'} />
        </div>
        <p class="train-line">
          <strong>{chapterName}</strong> <span class="muted train-moves">{moves}</span>
          {s.pool && !aside && (
            <span class="muted train-route" data-testid="train-route" title="A transposition route: the ways into this position train as one card, the lines below it walked by one way in turn">
              {' '}
              · route {s.pool.route} of {s.pool.routes}
              {s.pool.graded ? ', one card' : ''}
            </span>
          )}
          {aside && (
            <span class="train-aside-moves">
              {' '}
              ({asideMoves || '…'})
            </span>
          )}
        </p>
        {s.offMain && start && <OffMain at={lastMoveNamed(start, s.offMain.path)} then={s.offMain.then} of={s.offMain.of} disabled={!!aside} />}
        {s.of.kind === 'line' && s.line?.paused && <PausedLine line={s.line} />}
        {s.done && <Done s={s} inline nextNear={!!doneNext} />}
        {/* The buttons stay as they are through a line (the owner's request, 2026-10-11): none
            comes or goes while the opponent moves or a comment shows, so none moves under a
            finger. Hint is greyed out when nothing is asked, and gives its place to "Next line";
            what a moment offers (an alternative, a pin, an undo) goes in a row after them. The
            comments come after the buttons, so their coming and going moves nothing above. */}
        {!s.done && (
        <div class="actions train-actions">
          {s.sequence && <SequenceControls s={s} seq={s.sequence} />}
          {show ? (
            <>
              <button type="button" class="press press-next" onClick={() => pressKey('next')}>
                {stepping ? 'Next move' : s.phase === 'shown' ? 'Knew it' : 'Show'} <span class="muted">(2)</span>
              </button>
              <button type="button" class="press press-wrong" onClick={() => pressKey('wrong')} title={s.phase === 'lineDone' && !stepping ? 'Twice: step through the comments’ lines by 2 and 4' : undefined}>
                {stepping ? 'Previous move' : 'Missed it'} <span class="muted">(4)</span>
              </button>
              <button type="button" class="secondary" disabled={!ASKING.has(s.phase)} onClick={() => press('alternatives')} title="The alternatives saved for this move, as blue arrows">
                Alternatives <span class="muted">(Space)</span>
              </button>
              {speech.value && (
                <button type="button" class="secondary" onClick={() => press('repeat')}>
                  Say again <span class="muted">(1)</span>
                </button>
              )}
            </>
          ) : waits ? (
            <>
              {nextNear ? (
                hint
              ) : (
                <>
                  <button type="button" onClick={() => command('next')}>
                    {nextLabel}
                  </button>
                  {continueButton}
                </>
              )}
              {endQuiz > 0 && (
                <button type="button" onClick={() => quizComments()} title="Play the lines from the comments met on this line on the board, one after another">
                  Quiz lines ({endQuiz})
                </button>
              )}
              {s.canReplay && <AgainButton />}
            </>
          ) : limit && !nextNear ? (
            continueButton
          ) : (
            hint
          )}
          {show ? (
            <button type="button" class="secondary" disabled={s.phase === 'shown'} onClick={() => setSelfGrade(false)} title="Back to playing the moves on the board">
              Play the moves
            </button>
          ) : (
            <button type="button" class="secondary" disabled={!!aside} onClick={() => setSelfGrade(true)} title="Show each move and grade it yourself, by 2 and 4">
              Show and grade <span class="muted">(1)</span>
            </button>
          )}
          <button type="button" class="secondary" disabled={!s.line} onClick={() => readLine(s.path.length)} title="Step through the whole line and its comments; the session waits">
            Read
          </button>
          <button type="button" class="secondary" onClick={analyse} title={asking && !aside && (s.phase === 'ask' || s.phase === 'wrong') ? 'The analysis board at this position; the move asked counts as hinted, and the session waits' : 'The analysis board at this position; the session waits'}>
            Analyse
          </button>
          <button type="button" class="secondary" onClick={() => command('stop')}>
            Stop
          </button>
        </div>
        )}
        {!s.done && ((show && waits && (!nextNear || s.canReplay)) || (show && limit && !nextNear) || (s.wrongMove && !show) || s.savedAlt || s.missed || s.suspended || aside) && (
        <div class="actions train-actions train-extra">
          {aside && (
            <button type="button" class="secondary" onClick={() => command('skipComment')} title="On to the next line from the comments, or back to where the line was">
              Skip this line
            </button>
          )}
          {show && waits && !nextNear && (
            <button type="button" onClick={() => command('next')}>
              {nextLabel}
            </button>
          )}
          {show && !nextNear && continueButton}
          {show && waits && s.canReplay && <AgainButton />}
          {twin && (
            <button type="button" class="secondary train-misclick-panel" data-testid="twin-skip" onClick={endTwin} title="On with the line; nothing here is graded (Escape)">
              Skip the look-alike
            </button>
          )}
          {s.wrongMove && !show && !twin && (
            <button type="button" class="secondary train-misclick-panel" onClick={() => command('misclick')} title={`A slip of the hand: ${s.wrongMove} isn’t counted as wrong (Backspace)`}>
              Misclick: take {s.wrongMove} back
            </button>
          )}
          {s.wrongMove && !show && !twin && (
            <button type="button" class="secondary" onClick={() => command('saveAlt')} title={`${s.wrongMove} is good too: never counted as wrong here again`}>
              Save {s.wrongMove} as alternative
            </button>
          )}
          {s.savedAlt && (
            <button type="button" class="secondary" onClick={() => command('unsaveAlt')}>
              Undo: {s.savedAlt} isn’t an alternative
            </button>
          )}
          {s.missed && (
            <button type="button" onClick={pinMissed}>
              Pin this mistake
            </button>
          )}
          {s.suspended && (
            <button type="button" class="secondary" onClick={undoSuspend}>
              Undo: ask {s.suspended.san} again
            </button>
          )}
        </div>
        )}
        {browsable && (
        <div class="actions train-actions train-browse-row">
          {browsing ? (
            <>
              <button type="button" class="secondary train-browse-prev" onClick={() => browseStep(-1)}>
                ← Previous move
              </button>
              <button type="button" class="secondary train-browse-next" onClick={() => browseStep(1)}>
                Next move →
              </button>
              <button type="button" class="secondary train-browse-end" onClick={endBrowse}>
                Back to the line’s end
              </button>
            </>
          ) : (
            <button type="button" class="secondary train-browse" onClick={() => browseStep(1)} title={trainPrefs.value.commentsAt === 'end' ? "Step through every clickable move in the comments at this line’s end (its whole line’s where its end has none), those still to quiz too, by ← and →; nothing is quizzed" : "Step through every clickable move in the comments of this line, those still to quiz too, by ← and →; nothing is quizzed"}>
              Browse the comments’ lines <span class="muted key-hint">(→)</span>
            </button>
          )}
        </div>
        )}
        {/* Auto-next variation (the settings' "At a line's end"), on the page: there for the whole session, so nothing moves. */}
        {!s.done && autoNextFor(s.of) && (
          <label class="train-auto-next" title="At a line's end, go on to the next line by itself; off: wait for “Next line”. Also in the training settings, “At a line's end”.">
            <input type="checkbox" name="auto-next" checked={trainPrefs.value.lineEnd === 'go'} onChange={(e) => setAutoNext(e.currentTarget.checked, holding && !limit ? (endQuiz > 0 ? (s.canQuiz ? 'quiz' : undefined) : 'next') : undefined)} /> Auto-next variation
          </label>
        )}
        <BoardNote />
        {comments.length > 0 && (
          <div class="train-comments">
            {comments.map((c, i) => (
              <p key={i}>
                <CommentText text={c} owner="train" id={commentId(commentPath.join(' '), c)} positions={commentPositions} hidden={quizzed} />
              </p>
            ))}
          </div>
        )}
        {show && canSpeak() && (
          <label class="train-speech">
            <input type="checkbox" checked={speech.value} onChange={(e) => setSpeech(e.currentTarget.checked)} /> Speak each move
          </label>
        )}
      </div>
    </div>
  );
}


/** The sessions whose line's end goes on by itself or waits (§5.17): the toggle "Auto-next variation" is theirs. */
function autoNextFor(of: SessionKind): boolean {
  return of.kind === 'learn' || of.kind === 'queue' || of.kind === 'show' || of.kind === 'difficult' || of.kind === 'branch';
}

/** The sessions a ply limit stops (§5.194): the queue's, show and grade, difficult lines, a line picked, Learn. */
function usesLimit(of: SessionKind): boolean {
  return of.kind === 'queue' || of.kind === 'show' || of.kind === 'difficult' || of.kind === 'line' || of.kind === 'learn' || of.kind === 'branch';
}

/** The ply limit set (§5.194): a chip in the counters' row, opening the settings; ✕ takes it off, from the next line. */
function PlyLimitChip(props: { ply: number }) {
  return (
    <span class="ply-limit-chip">
      <button type="button" class="ply-limit-set" onClick={openTrainSettings} title={`Each line stops ${plyLimitMove(props.ply)} (ply ${props.ply}): change it in the training settings`}>
        Ply limit {props.ply}
      </button>
      <button
        type="button"
        class="ply-limit-off"
        aria-label="Take the ply limit off"
        title="Take the ply limit off, from the next line"
        onClick={() => {
          saveTrainPrefs({ ...trainPrefs.peek(), plyLimit: 0 });
          configureSession();
        }}
      >
        ✕
      </button>
    </span>
  );
}

/**
 * The session's "⋯" menu (the owner's request, 2026-10-11): what is seldom pressed, out of the
 * buttons under the board: "Always play this for me", "Skip line" and the pace (its custom speed and pauses are in the training settings).
 */
function TrainMenu(props: { graded: boolean; suspend: boolean; skip: boolean }) {
  const [at, setAt] = useState<{ x: number; y: number; above: number; opener: Element } | undefined>(undefined);
  const close = () => setAt(undefined);
  const run = (f: () => void) => () => {
    close();
    f();
  };
  return (
    <>
      <button
        type="button"
        class="secondary train-more"
        aria-label="More"
        aria-haspopup="menu"
        aria-expanded={Boolean(at)}
        title="Always play this for me, Skip line, the pace"
        onClick={(e) => {
          if (at) return close();
          const r = e.currentTarget.getBoundingClientRect();
          setAt({ x: r.right, y: r.bottom, above: r.top, opener: e.currentTarget });
        }}
      >
        ⋯
      </button>
      {at && (
        <FloatingMenu at={at} label="More" onClose={close}>
          {props.graded && (
            <button type="button" role="menuitem" disabled={!props.suspend} onClick={run(() => command('suspend'))}>
              <span class="menu-check" aria-hidden="true" />
              Always play this for me
            </button>
          )}
          {props.skip && (
            <button type="button" role="menuitem" onClick={run(() => command('skipLine'))}>
              <span class="menu-check" aria-hidden="true" />
              Skip line
            </button>
          )}
          {(props.graded || props.skip) && <hr class="menu-sep" role="separator" />}
          <span class="menu-heading">Pace</span>
          {PACE_NAMES.map((p) => (
            <button key={p} type="button" role="menuitemradio" aria-checked={paceSettings.value.pace === p} onClick={run(() => setPace(p))}>
              <span class="menu-check" aria-hidden="true">{paceSettings.value.pace === p ? '✓' : ''}</span>
              {p} <kbd>{moveMs({ ...paceSettings.value, pace: p })} ms</kbd>
            </button>
          ))}
        </FloatingMenu>
      )}
    </>
  );
}

/**
 * Read within a session (the owner's request, 2026-10-09): the line on the board, its whole
 * length, read as the Read view reads it; the session waits, and "Back to training" (or Escape)
 * takes it up where it was.
 */
function ReadInSession(props: { s: SessionView; line: Line; ply: number }) {
  const close = () => readLine(undefined);
  // A walk by another way (§5.262) reads the stretch at the move read, in its own chapter.
  const place = walkPlace(props.line, props.ply);
  const chapter = props.line.via ? props.s.data.chapters.get(`${place.line.sid}/${place.line.cid}`) : props.s.chapter;
  if (!chapter) return null;
  return (
    <LineReader chapter={chapter} line={place.line.path} ply={place.n} onPly={(n) => readLine(n - place.n + props.ply)} onEscape={close}>
      <button type="button" onClick={close}>
        Back to training
      </button>
      <button type="button" class="secondary" onClick={analyse} title="The analysis board at the move read; the session waits">
        Analyse
      </button>
    </LineReader>
  );
}

/** A line's number in its chapter, as the line list numbers it (Qchess's "Line 14"). */
function lineNumber(index: RepertoireIndex, walked: Line): number {
  const line = studyLine(walked);
  let n = 0;
  for (const l of index.lines) {
    if (l.sid !== line.sid || l.cid !== line.cid) continue;
    n++;
    if (l === line) return n;
  }
  return n;
}

/** A paused line picked from the list (§5.70): practised, nothing recorded, with Unpause. */
function PausedLine(props: { line: Line }) {
  const [unpaused, setUnpaused] = useState(false);
  return (
    <p class="train-paused" role="note">
      {unpaused ? (
        'Unpaused: pick the line again to learn it.'
      ) : (
        <>
          Paused: practice only, nothing recorded.{' '}
          <button
            type="button"
            class="secondary"
            onClick={() => {
              setUnpaused(true);
              void setMark(props.line, 'none');
            }}
          >
            Unpause
          </button>
        </>
      )}
    </p>
  );
}

function chapterNameOf(s: SessionView, walked: Line): string {
  const line = studyLine(walked);
  const c = s.data.chapters.get(`${line.sid}/${line.cid}`);
  return c ? (header(c, 'ChapterName') ?? line.cid) : line.cid;
}

/**
 * At a picked line's end with "go on" (§5.17): the next line of the list opens after four paces,
 * "Next: Line 7 · Stop" meanwhile; Stop or Escape stays here.
 */
function GoingOn(props: { line: Line; number: number; data: TrainData; from: Line | undefined }) {
  const [stopped, setStopped] = useState(false);
  const { line } = props;
  useEffect(() => {
    if (stopped) return;
    const go = setTimeout(() => open({ name: 'train', sid: line.sid, cid: line.cid, at: [...line.path] }), goOnMs());
    const onKey = (e: KeyboardEvent) => {
      // Escape that ends a comment's line on the board stops nothing else.
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      setStopped(true);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(go);
      document.removeEventListener('keydown', onKey);
    };
  }, [stopped, line]);
  if (stopped) return null;
  const c = props.data.chapters.get(`${line.sid}/${line.cid}`);
  const other = props.from && (props.from.sid !== line.sid || props.from.cid !== line.cid);
  return (
    <p class="train-going" role="status">
      Next: Line {props.number}
      {other && c ? ` · ${header(c, 'ChapterName') ?? line.cid}` : ''}{' '}
      <button type="button" class="secondary" onClick={() => setStopped(true)}>
        Stop
      </button>
    </p>
  );
}

/** The study a screen with no line on the board opens on "Study": its chapter, or its study. */
function studyOf(s: SessionView): Mode | undefined {
  const of = s.of;
  if (of.kind === 'line' || of.kind === 'learn' || of.kind === 'play') return { name: 'chapter', sid: of.sid, cid: of.cid };
  if (s.scope) return { name: 'chapter', sid: s.scope };
  const first = s.data.index.lines[0];
  return first ? { name: 'chapter', sid: first.sid, cid: first.cid } : undefined;
}

/**
 * The line list beside the board (a wide screen) or under it, folded, on the phone (§5.16). A
 * session that starts folds it (the owner's request, 2026-10-11): `started` is the running
 * session's key; "Show lines" opens it again.
 */
function Lines(props: { data: TrainData; scope?: string | undefined; active?: { sid: string; cid: string; path: readonly string[] } | undefined; nothing?: boolean; started?: string | undefined }) {
  const { data, scope, active, started } = props;
  const wide = typeof matchMedia === 'function' && matchMedia('(min-width: 1150px)').matches;
  const nothing = !!props.nothing;
  const [shown, setShown] = useState((wide && started === undefined) || nothing);
  useEffect(() => {
    if (nothing) setShown(true);
  }, [nothing]);
  useEffect(() => {
    if (started !== undefined) setShown(false);
  }, [started]);
  return (
    <aside class={`train-list${shown ? ' shown' : ''}`} aria-label="Lines to train">
      <button type="button" class="train-list-head" aria-expanded={shown} onClick={() => setShown(!shown)}>
        <span>{scope ? (data.studyNames.get(scope) ?? scope) : 'All lines'}</span>
        <span class="muted">{shown ? 'Hide' : 'Show'} lines</span>
      </button>
      {shown && <LineList data={data} {...(scope === undefined ? {} : { scope })} {...(active ? { active } : {})} />}
    </aside>
  );
}

/**
 * "Train" from the study (§5.83): the line through the move shown (the topmost, at a fork) selected
 * in the list, the board at that move, waiting: nothing starts until "Train this line", or another
 * line picked, or today's queue.
 */
export function TrainPick(props: { sid: string; cid: string; at: string[] }) {
  const { sid, cid, at } = props;
  const data = trainData.value;
  if (!data) return <p class="muted">Reading the repertoire…</p>;
  const line = lineThrough(data.index, sid, cid, at);
  const chapter = data.chapters.get(`${sid}/${cid}`);
  // The board at the move shown, or where it leaves the line chosen for it.
  let shared = 0;
  while (line && shared < at.length && line.path[shared] === at[shared]) shared++;
  const shownPath = at.slice(0, shared);
  const start = chapter ? startPosition(chapter) : undefined;
  const pos = chapter ? positionAt(chapter, shownPath) : undefined;
  let lastMove: [Key, Key] | undefined;
  if (chapter && shownPath.length) {
    const before = positionAt(chapter, shownPath.slice(0, -1));
    const m = before && parseSan(before, shownPath[shownPath.length - 1]!);
    if (m) lastMove = chessgroundMove(m) as [Key, Key];
  }
  const name = chapter ? (header(chapter, 'ChapterName') ?? cid) : cid;
  const go = () => line && open({ name: 'train', sid, cid, at: [...line.path] });
  return (
    <div class="train train-pick">
      <div class="chapter-head">
        <Back parent={{ name: 'chapter', sid, cid, at }} />
        <div class="titles">
          <span class="study-title">Training · {data.studyNames.get(sid) ?? sid}</span>
        </div>
        <button type="button" class="icon" aria-label="Training settings" title="Training settings" onClick={openTrainSettings}>
          ⚙
        </button>
        <ModeSwitch current="train" onStudy={() => open({ name: 'chapter', sid, cid, at })} />
      </div>
      <div class="train-frame">
        <div class="train-body with-list">
          <Lines data={data} scope={sid} active={line ? { sid, cid, path: line.path } : undefined} nothing={!line} />
          <div class="train-main">
            <div class="train-grid" data-phase="pick">
              <div class="train-board">
                {pos && (
                  <Board
                    fen={makeFen(pos.toSetup())}
                    orientation={chapter && header(chapter, 'Orientation') === 'black' ? 'black' : 'white'}
                    turn={pos.turn}
                    dests={new Map()}
                    lastMove={lastMove}
                    check={pos.isCheck()}
                    shapes={[]}
                    drawMode={false}
                    brush="green"
                    onMove={() => undefined}
                  />
                )}
                <p class="feedback train-feedback note-none" role="status">
                  {line ? 'Selected: start it when ready' : ''}
                </p>
              </div>
              <div class="train-panel">
                {line ? (
                  <p class="train-line">
                    <strong>
                      {name} · Line {lineNumber(data.index, line)}
                    </strong>{' '}
                    <span class="muted">{start ? numbered(start, line.path) : line.path.join(' ')}</span>
                  </p>
                ) : (
                  <p class="train-line">This chapter has no lines to train: pick one from the list, or train today's queue.</p>
                )}
                <div class="actions train-actions">
                  {line && (
                    <button type="button" onClick={go}>
                      Train this line
                    </button>
                  )}
                  <button type="button" class={line ? 'secondary' : undefined} onClick={() => open({ name: 'train', sid })}>
                    Today's queue
                  </button>
                  {pos && start && (
                    <button type="button" class="secondary" title="The analysis board at this position" onClick={() => analyseFrom({ fen: makeFen(start.toSetup()), ...(shownPath.length ? { line: shownPath, show: shownPath.length } : {}), side: chapter && header(chapter, 'Orientation') === 'black' ? 'black' : 'white' })}>
                      Analyse
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Nothing due and no room for new moves: say why, and what can still be done (§5.16). */
function NothingToTrain(props: { s: SessionView }) {
  const s = props.s;
  const data = trainData.value ?? s.data;
  const queue = queueOf(data, decidingNow(), s.scope);
  const next = firstNewLine(data, s.scope);
  const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return (
    <section class="card train-done" aria-label="Session done">
      <h2>Nothing to train now</h2>
      <p>
        No moves are due
        {queue.later.length > 0 && (
          <>
            {' '}
            until {clock(queue.later[0]!.due)} ({queue.later.length} then)
          </>
        )}
        .
        {next && queue.room === 0 && (
          <>
            {' '}
            Today's {data.settings.newPerDay} new moves are learned ({queue.taughtToday} taught today).
          </>
        )}{' '}
        Any line can still be trained from the list: due moves are graded, new ones taught, and the rest asked without changing their schedule.
      </p>
      <div class="actions">
        {next && (
          <button type="button" onClick={() => open({ name: 'train', sid: next.line.sid, cid: next.line.cid, at: [...next.line.path] })}>
            Learn the next line
          </button>
        )}
        <button type="button" class="secondary" onClick={openTrainSettings}>
          Daily limit…
        </button>
        <button type="button" class="secondary" onClick={() => open({ name: 'mistakes' })}>
          Mistakes
        </button>
        <button type="button" class="secondary" onClick={() => open({ name: 'list' })}>
          Home
        </button>
      </div>
    </section>
  );
}

/**
 * On an alternative line taken at a choice (§5.290, the owner, 2026-12-16): marked as one, with a way back to
 * the choice to play the main line's move, from anywhere on the alternative until the next line.
 */
/**
 * On an alternative taken at a choice (§5.290), with "Back to the main line"; at its end, how many of its
 * other lines come next (§5.293); on one of those, which of how many, with no way back.
 */
function OffMain(props: { at: string; then?: number | undefined; of?: { n: number; of: number } | undefined; disabled: boolean }) {
  const { then, of } = props;
  if (of)
    return (
      <p class="train-off-main" data-testid="train-off-main" role="note">
        <span>
          <strong>Alternative line</strong> from {props.at}: its lines, {of.n} of {of.of}
        </span>
      </p>
    );
  return (
    <p class="train-off-main" data-testid="train-off-main" role="note">
      <span>
        <strong>Alternative line</strong> from {props.at}: not the main line
        {then ? (
          <span data-testid="train-off-main-then">
            {' '}
            · next, its {then} other line{then === 1 ? '' : 's'}
          </span>
        ) : null}
      </span>
      <button type="button" class="secondary" disabled={props.disabled} onClick={() => command('backToMain')} title={then ? "Back to the position where you chose, to play the main line's move: the alternative's other lines are left out" : "Back to the position where you chose, to play the main line's move"}>
        Back to the main line
      </button>
    </p>
  );
}

/** "Again" at a line's end (§5.199): the line once more from its start, every move asked, nothing graded. */
function AgainButton() {
  return (
    <button type="button" class="secondary train-again" onClick={() => command('again')} title="This line once more from its start, every move asked: nothing graded">
      Again
    </button>
  );
}

/** "Next line" after a line trained from the line list or the chapter: the list's next one. */
function NextLineButton(props: { line: Line; near?: boolean }) {
  const { line } = props;
  return (
    <button type="button" class={props.near ? 'train-next-near' : undefined} onClick={() => open({ name: 'train', sid: line.sid, cid: line.cid, at: [...line.path] })}>
      Next line
    </button>
  );
}
