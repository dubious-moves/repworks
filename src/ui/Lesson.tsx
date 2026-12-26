// A lesson (PLAN.md §5.304): a session's step-by-step lesson, played like a short video. Each step is a
// position (its move played into it with animation), arrows and circles, squares filled, pieces dimmed or
// hidden, and a short text under the board, read aloud when Speak is on. A "your move" step waits for a
// move on the board: right, it is played and the lesson goes on; wrong, it is taken back with the
// lesson's own answer to that move or a plain "not this one", and the hint; Show gives the answer.
// A step of a mistake line (PLAN.md §5.306) is shown as one: a red banner naming the wrong move over the
// text, the board framed in red with the move marked red, its dots red, and its first words say so.
// ◀ ▶, the arrow keys or a swipe step through; Play steps on by itself at the pace chosen (after the
// words are said, with Speak on), and waits at a "your move" step. Show and grade's two keys, a Bluetooth ring's,
// go through it as well (PLAN.md §5.336): 2 on, 4 back, and at a "your move" 2 shows and then knows it, 4 misses it. Opening it, finishing it and each
// "your move" answered are `lesson` events, synced as the rest. An idea lesson (PLAN.md §5.311) ends by
// handing over to the idea cards it teaches: back to the cards it was opened from, or a session of its own
// cards (made first, when they are not idea cards yet).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { chessgroundDests } from 'chessops/compat';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import type { Role } from 'chessops/types';
import type { Key } from '@lichess-org/chessground/types';
import { boardUci, fenWithout, isIdeaLesson, piecesOn, type Lesson } from '../core/lessons/lesson.ts';
import { answer, back, boardAt, canBack, canForward, finished, forward, goTo, misses, press, reveal, startPlayer, stepMs, type Pace, type PlayerState } from '../core/lessons/player.ts';
import { daysUntil, markWords } from '../core/lessons/progress.ts';
import { sayMoves, stepWords } from '../core/lessons/speaker.ts';
import { pressOf } from '../core/train/showGrade.ts';
import { holdMediaKeys } from '../platform/mediaKeys.ts';
import type { AskVerdict } from '../core/lessons/lesson.ts';
import { ideasOfLesson, lessonById, lessonPrefs, lessonSpeaker, progressOf, recordLessonDone, recordLessonMove, recordLessonStart, saveLessonPrefs, sayStep, stopSaying } from '../app/lessons.ts';
import { ideaChaptersOf, ideasDeck, ideasReady, lessonIdeaProgress, nextLessonOnLine, setIdeaCards, startIdeaCards } from '../app/ideas.ts';
import { goBack, openedFrom } from '../app/mode.ts';
import { modeHash, type LessonLine } from '../core/app/fsm.ts';
import { decidingNow } from '../app/time.ts';
import { trainData } from '../app/train.ts';
import { Back, Stuck } from './Back.tsx';
import { Board } from './Board.tsx';
import { useWakeLock } from './wakeLock.ts';

export function LessonScreen(props: { sid: string; id: string; on?: LessonLine }) {
  const data = trainData.value;
  const lesson = lessonById(props.sid, props.id);
  if (!data) return <p class="muted">Opening…</p>;
  if (!lesson) {
    return (
      <Stuck parent={{ name: 'chapter', sid: props.sid }}>
        This lesson isn’t here: it may have been removed, or its file can’t be read (the study’s Lessons list says which).
      </Stuck>
    );
  }
  // A lesson changed by a sync starts again from its first step.
  return <Player key={`${lesson.study}/${lesson.id}/${lesson.steps.length}/${lesson.created}`} lesson={lesson} on={props.on} />;
}

const positionOf = (fen: string) => {
  const setup = parseFen(fen);
  return setup.isOk ? Chess.fromSetup(setup.value).unwrap() : undefined;
};

/** How long the board rests on a step's start before its move is played, after a jump to it. */
const BEFORE_MS = 250;
/** A FEN's pieces and side to move: what the board shows of it, whatever its counters. */
const placed = (fen: string) => fen.split(' ', 2).join(' ');

function Player(props: { lesson: Lesson; on?: LessonLine | undefined }) {
  const { lesson, on } = props;
  const [s, setS] = useState<PlayerState>(startPlayer());
  const [playing, setPlaying] = useState(false);
  const [feedback, setFeedback] = useState<{ verdict: AskVerdict; at: number; key: number; uci: string } | undefined>(undefined);
  const [hint, setHint] = useState(false);
  const [doneShown, setDoneShown] = useState(false);
  const recorded = useRef({ start: false, done: false });
  const prefs = lessonPrefs.value;
  const step = lesson.steps[s.at]!;
  const askState = s.asks.get(s.at);
  useWakeLock(playing);

  // Opened: a `start`, once a pass.
  useEffect(() => {
    if (recorded.current.start) return;
    recorded.current.start = true;
    void recordLessonStart(lesson);
  }, []);
  // Speech stops when the page is left.
  useEffect(() => () => stopSaying(), []);

  // A step entered going forward: its move is played from the board as it stands; where the board
  // stands elsewhere (a jump, the first step), the step's start is shown a moment first. Decided in the
  // render that first shows the step, so the board never shows its end before its start.
  const view = useRef<{ at: number; fen: string; before: boolean }>({ at: -1, fen: '', before: false });
  const [, tick] = useState(0);
  if (view.current.at !== s.at) {
    const fwd = s.at > view.current.at;
    view.current = { at: s.at, fen: view.current.fen, before: !!step.move && fwd && placed(view.current.fen) !== placed(step.before) };
  }
  const before = view.current.before;
  const entered = useRef(-1);
  useEffect(() => {
    if (entered.current === s.at) return;
    entered.current = s.at;
    setFeedback(undefined);
    setHint(false);
    if (!view.current.before) return;
    const at = s.at;
    const timer = setTimeout(() => {
      if (view.current.at !== at) return;
      view.current.before = false;
      tick((n) => n + 1);
    }, BEFORE_MS);
    return () => clearTimeout(timer);
  }, [s.at]);

  // The step's words said when Speak is on; Play waits on them.
  const text = stepWords(step);
  const said = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    said.current = sayStep(text);
  }, [s.at, prefs.speak]);

  // The last step reached with nothing to answer: the pass is done, once. Recorded as the end is shown (a layout
  // effect): an effect after the paint is dropped when the page is left in that instant, and the lesson stayed "started".
  const isDone = finished(lesson, s);
  useLayoutEffect(() => {
    if (!isDone || recorded.current.done) return;
    recorded.current.done = true;
    setPlaying(false);
    void recordLessonDone(lesson, misses(s));
  }, [isDone]);

  // Play: on after the step's time, or once its words are said; waiting at a "your move" step and at the end.
  useEffect(() => {
    if (!playing) return;
    if (!canForward(lesson, s)) {
      if (!step.ask || ((askState?.solved || askState?.shown) && !askState.waits)) setPlaying(false);
      return;
    }
    let gone = false;
    const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
    const speaking = prefs.speak && lessonSpeaker().available();
    const wait = speaking ? Promise.all([said.current.then(() => sleep(700)), sleep(1200)]) : sleep(stepMs(step, prefs.pace) + (askState ? 800 : 0));
    void wait.then(() => {
      if (!gone) setS((x) => forward(lesson, x));
    });
    return () => {
      gone = true;
    };
  }, [playing, s.at, askState?.solved, askState?.shown, askState?.waits]);

  const go = (to: 'back' | 'forward' | 'start') => {
    stopSaying();
    setS((x) => (to === 'back' ? back(x) : to === 'start' ? goTo(lesson, x, 0) : forward(lesson, x)));
  };
  const again = () => {
    stopSaying();
    recorded.current = { start: true, done: false };
    void recordLessonStart(lesson);
    entered.current = -1;
    view.current = { at: -1, fen: view.current.fen, before: false };
    setDoneShown(false);
    setS(startPlayer());
  };

  const onMove = (orig: Key, dest: Key, role?: Role) => {
    if (!step.ask || askState?.solved || askState?.shown) return;
    const uci = boardUci(step.shown, orig, dest, role as 'queen' | undefined);
    if (!uci) return;
    const r = answer(lesson, s, uci);
    setS(r.state);
    setFeedback({ verdict: r.verdict, at: s.at, key: Date.now(), uci });
    if (r.first) void recordLessonMove(lesson, s.at, r.verdict.kind === 'right', uci);
    if (r.verdict.kind === 'right') void sayStep('Right.');
    else {
      setHint(true);
      void sayStep(r.verdict.text ?? 'Not this one.');
    }
  };
  const showAnswer = () => {
    if (!step.ask) return;
    const first = !askState || askState.tries === 0;
    setS((x) => reveal(x));
    if (first) void recordLessonMove(lesson, s.at, false, undefined);
  };

  // Show and grade's two keys (§5.336). Past the lesson's end, 2 goes where its end leads: back to the idea cards it
  // was opened from, or the line's next lesson.
  const onPress = (key: 'next' | 'wrong') => {
    const r = press(lesson, s, key);
    if (r.over) {
      if (fromIdeaCards(openedFrom())) return goBack({ name: 'lesson', sid: lesson.study, id: lesson.id });
      const next = on && ideasReady.peek() ? nextLessonOnLine(on, lesson) : undefined;
      if (!next) return;
      location.hash = modeHash({ name: 'lesson', sid: next.study, id: next.id, on });
      return scrollTo(0, 0);
    }
    if (r.told !== undefined) void recordLessonMove(lesson, s.at, r.told, undefined);
    stopSaying();
    setS(r.state);
    if (r.showed) said.current = sayStep(answerWords);
  };
  const answerWords = step.ask ? `${step.ask.moves.map((m) => sayMoves(m.san)).join(' or ')}.` : '';

  // Keys: ← → step, Space plays or pauses, H a hint; 2 and 4 as above, a held key one press; 1 says the step again.
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
    const ring = e.ctrlKey || e.metaKey || e.altKey ? undefined : pressOf(e.key);
    if (ring === 'next' || ring === 'wrong') {
      if (!e.repeat) onPress(ring);
    } else if (ring === 'repeat') {
      if (!e.repeat) said.current = sayStep(askState?.shown ? answerWords : text);
    } else if (e.key === 'ArrowRight') go('forward');
    else if (e.key === 'ArrowLeft') go('back');
    else if (e.key === 'Home') go('start');
    else if (e.key === ' ') setPlaying((p) => !p);
    else if (e.key === 'h' && step.ask) setHint(true);
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => keys.current(e);
    document.addEventListener('keydown', f);
    return () => document.removeEventListener('keydown', f);
  }, []);
  // The ring's buttons when they come as media keys rather than key events (§5.9).
  const pressed = useRef(onPress);
  pressed.current = onPress;
  useEffect(() => {
    const held = holdMediaKeys({ onNext: () => pressed.current('next'), onPrevious: () => pressed.current('wrong') });
    return () => held.stop();
  }, []);

  // A swipe across the page steps through; not one begun on the board while a move is asked.
  const swipe = useRef<{ x: number; y: number; board: boolean } | undefined>(undefined);
  const asking = !!step.ask && !askState?.solved && !askState?.shown;
  const onTouchStart = (e: TouchEvent) => {
    const t = e.touches[0];
    if (!t || e.touches.length > 1) return void (swipe.current = undefined);
    swipe.current = { x: t.clientX, y: t.clientY, board: !!(e.target as HTMLElement).closest?.('.cg-wrap') };
  };
  const onTouchEnd = (e: TouchEvent) => {
    const from = swipe.current;
    swipe.current = undefined;
    const t = e.changedTouches[0];
    if (!from || !t || (from.board && asking)) return;
    const dx = t.clientX - from.x;
    const dy = t.clientY - from.y;
    if (Math.abs(dx) < 50 || Math.abs(dy) > Math.abs(dx) * 0.7) return;
    go(dx < 0 ? 'forward' : 'back');
  };

  // The board: the step's position (its start while the move waits), hidden pieces off, dimmed ones faded.
  const shown = before && step.move ? { fen: step.before } : boardAt(step, askState);
  const fen = shown.fen;
  view.current.fen = fen;
  const pos = useMemo(() => positionOf(fen), [fen]);
  const off = useMemo(() => [...step.hide, ...step.dim], [step]);
  const boardFen = useMemo(() => fenWithout(fen, off), [fen, off]);
  const ghosts = useMemo(() => piecesOn(fen, step.dim), [fen, step]);
  const dests = asking && pos ? (chessgroundDests(pos) as Map<Key, Key[]>) : new Map<Key, Key[]>();
  const [promotion, setPromotion] = useState<{ orig: Key; dest: Key } | undefined>(undefined);
  const onBoardMove = (orig: Key, dest: Key) => {
    const piece = pos?.board.get(squareIndex(orig));
    if (piece?.role === 'pawn' && (dest[1] === '8' || dest[1] === '1')) return setPromotion({ orig, dest });
    onMove(orig, dest);
  };
  const wrong = feedback?.verdict.kind === 'wrong' && feedback.at === s.at ? feedback : undefined;
  const right = step.ask && askState?.solved;
  const progress = isDone && !doneShown ? progressOf(lesson) : undefined;

  return (
    <div class="train lesson" data-testid="lesson" data-step={s.at} data-lesson={lesson.id} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <div class="chapter-head">
        <Back parent={on ? { name: 'checklists', ...on } : { name: 'chapter', sid: lesson.study, cid: lesson.chapter }} />
        <div class="titles">
          <span class="study-title">Lesson · {lesson.title}</span>
        </div>
      </div>
      <div class="train-grid">
        <div class={`train-board${step.mistake ? ' lesson-mistake' : ''}`}>
          <Board
            fen={boardFen}
            wholeFen={fen}
            orientation={lesson.side}
            turn={pos?.turn ?? 'white'}
            dests={dests}
            lastMove={before ? undefined : (shown.lastMove as [Key, Key] | undefined)}
            check={!!pos?.isCheck()}
            shapes={before ? [] : step.shapes}
            drawMode={false}
            brush="green"
            onMove={onBoardMove}
            highlight={before ? [] : step.highlight}
            ghosts={ghosts}
            {...(wrong ? { miss: { uci: wrong.uci, key: String(wrong.key) } } : {})}
            {...(right ? { celebrate: { square: step.ask!.moves[0]!.uci.slice(2, 4), key: `${s.at}` } } : {})}
            promotion={promotion && { dest: promotion.dest, onPick: (role) => (setPromotion(undefined), role && onMove(promotion.orig, promotion.dest, role)) }}
          />
        </div>
        <div class="train-panel lesson-panel">
          <p class="lesson-count muted" data-testid="lesson-count">
            Step {s.at + 1} of {lesson.steps.length}
            {step.ask ? ' · your move' : step.mistake ? ' · a mistake' : ''}
          </p>
          <Dots lesson={lesson} s={s} onPick={(i) => setS((x) => goTo(lesson, x, i))} />
          <div class="lesson-words">
            {step.mistake && (
              <p class="lesson-mistake-banner" role="note" data-testid="lesson-mistake">
                <span class="lesson-mistake-x" aria-hidden="true">✗</span> Mistake: <strong>{step.mistake.label}?</strong> Not the repertoire’s move: here is what it leads to.
              </p>
            )}
            <p class={`lesson-text${step.ask ? ' lesson-ask' : ''}${step.mistake ? ' lesson-text-mistake' : ''}`} data-testid="lesson-text">
              {step.text}
            </p>
            {step.ask && (
              <div class="lesson-answer" role="status" data-testid="lesson-feedback">
                {askState?.solved ? (
                  <p class="lesson-right">
                    <strong>{feedback?.verdict.kind === 'right' && feedback.at === s.at ? feedback.verdict.move.san : step.ask.moves[0]!.san}</strong> is right{askState.firstOk ? '.' : ', on another try.'}
                    {step.ask.moves.length > 1 && ` ${step.ask.moves.map((m) => m.san).join(' and ')} are both good here.`}
                  </p>
                ) : askState?.shown ? (
                  <p>
                    The move: <strong>{step.ask.moves.map((m) => m.san).join(' or ')}</strong>.{askState.waits && ' Did you have it?'}
                  </p>
                ) : wrong ? (
                  <p class="lesson-wrong">
                    <strong>{wrong.verdict.kind === 'wrong' && wrong.verdict.san}</strong> isn’t it. {wrong.verdict.kind === 'wrong' && wrong.verdict.text ? wrong.verdict.text : 'Try again.'}
                  </p>
                ) : (
                  <p class="muted">{pos?.turn === 'white' ? 'White' : 'Black'} to move: play it on the board.</p>
                )}
                {hint && step.ask.hint && !askState?.solved && !askState?.shown && (
                  <p class="lesson-hint" data-testid="lesson-hint">
                    Hint: {step.ask.hint}
                  </p>
                )}
                {askState?.waits && (
                  <div class="actions" role="group" aria-label="Show and grade">
                    <button type="button" class="press press-next" data-testid="lesson-knew" onClick={() => onPress('next')}>
                      Knew it <span class="muted">(2)</span>
                    </button>
                    <button type="button" class="press press-wrong" data-testid="lesson-missed" onClick={() => onPress('wrong')}>
                      Missed it <span class="muted">(4)</span>
                    </button>
                  </div>
                )}
                {!askState?.solved && !askState?.shown && (
                  <div class="actions">
                    {step.ask.hint && !hint && (
                      <button type="button" class="secondary" onClick={() => setHint(true)}>
                        Hint
                      </button>
                    )}
                    <button type="button" class="secondary" data-testid="lesson-show" onClick={showAnswer}>
                      Show
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
          {isDone && !doneShown && progress && (
            <div class="lesson-done" role="status" data-testid="lesson-done">
              <p>
                <strong>Lesson done.</strong>{' '}
                {misses(s) ? `${misses(s)} of your moves missed the first time. ` : lesson.steps.some((x) => x.ask) ? 'Every move right the first time. ' : ''}
                {progress.dueAt !== undefined && `Again in ${daysUntil(progress.dueAt, decidingNow())} days (or any time).`}
              </p>
              {on && <NextOnLine lesson={lesson} on={on} />}
              <LessonCards lesson={lesson} done />
              <div class="actions">
                <button type="button" class={isIdeaLesson(lesson) ? 'secondary' : ''} onClick={again}>
                  Again from the start
                </button>
                <button type="button" class="secondary" onClick={() => setDoneShown(true)}>
                  Close
                </button>
              </div>
            </div>
          )}
          <div class="controls lesson-controls">
            <button type="button" aria-label="First step" onClick={() => go('start')} disabled={!canBack(s)}>
              ⏮
            </button>
            <button type="button" aria-label="Previous step" data-testid="lesson-back" onClick={() => go('back')} disabled={!canBack(s)}>
              ◀
            </button>
            <button type="button" aria-label="Next step" data-testid="lesson-next" onClick={() => go('forward')} disabled={!canForward(lesson, s)}>
              ▶
            </button>
            <button type="button" class="lesson-play" aria-pressed={playing} data-testid="lesson-play" title="Step on by itself at the pace chosen (Space); it waits at your moves" onClick={() => setPlaying(!playing)} disabled={!playing && !canForward(lesson, s)}>
              {playing ? 'Pause' : 'Play'}
            </button>
            <SpeakToggle />
          </div>
          <LessonSettings />
          {!(isDone && !doneShown) && <LessonCards lesson={lesson} />}
          <p class="muted lesson-source">
            {lesson.summary} <span class="lesson-source-from">From {lesson.source} · made {lesson.created} · {markWords(progressOf(lesson), decidingNow())}</span>
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * The next lesson of the checklist line this one was opened from (§5.329), in the line's order, those already done
 * passed over; at the last, that the line has no more. Nothing while the cards are being read: they decide the list.
 */
function NextOnLine(props: { lesson: Lesson; on: LessonLine }) {
  const next = nextLessonOnLine(props.on, props.lesson);
  if (!ideasReady.value) return null;
  return next ? (
    <p>
      <a class="button primary" data-testid="lesson-next-on-line" href={modeHash({ name: 'lesson', sid: next.study, id: next.id, on: props.on })} onClick={() => scrollTo(0, 0)}>
        Next lesson: {next.title}
      </a>
    </p>
  ) : (
    <p class="muted" data-testid="lesson-last-on-line">
      No more lessons to watch after this one on this checklist line.
    </p>
  );
}

/** The pages an idea-card session is shown on (`pageOf`): a lesson opened from one goes back to it. */
const fromIdeaCards = (page: string | undefined) => page === 'ideas' || page === 'checklistIdeas' || !!page?.startsWith('lessonIdeas ');

/**
 * A lesson's idea cards (§5.311): the hand-over. At the lesson's end (`done`): back to the idea cards it was
 * opened from, or a session of its own cards (those due and new; all of them as practice when none is), and
 * the cards it names that are not idea cards yet, made at a tap. Before the end, one line that names them.
 * Nothing for a lesson that teaches no card.
 */
function LessonCards(props: { lesson: Lesson; done?: boolean }) {
  const { lesson } = props;
  useEffect(() => startIdeaCards(), []);
  const ready = ideasReady.value;
  const { ideas, missing } = ideasOfLesson(lesson, ideasDeck.value);
  // The cards it names that are not enrolled: those whose chapters still make a card.
  const [makeable, setMakeable] = useState<{ sid: string; cid: string }[]>([]);
  const missingKey = missing.map((c) => `${c.sid}/${c.cid}`).join(' ');
  useEffect(() => {
    let gone = false;
    if (!ready || !missing.length) return setMakeable([]);
    void (async () => {
      const out: { sid: string; cid: string }[] = [];
      for (const sid of new Set(missing.map((c) => c.sid))) {
        const cids = new Set(await ideaChaptersOf(sid));
        out.push(...missing.filter((c) => c.sid === sid && cids.has(c.cid)));
      }
      if (!gone) setMakeable(out);
    })();
    return () => {
      gone = true;
    };
  }, [ready, missingKey]);
  if (!ready || (!ideas.length && !makeable.length)) return null;
  const p = lessonIdeaProgress(lesson);
  const waiting = p.toLearn + p.due;
  const cards = (n: number) => `${n} idea card${n === 1 ? '' : 's'}`;
  const hash = modeHash({ name: 'lessonIdeas', sid: lesson.study, id: lesson.id, ...(waiting ? {} : { all: true as const }) });
  const make = () => {
    for (const sid of new Set(makeable.map((c) => c.sid))) void setIdeaCards(sid, makeable.filter((c) => c.sid === sid).map((c) => c.cid), true);
  };
  if (!props.done) {
    return (
      <p class="muted lesson-cards-line" data-testid="lesson-cards-line">
        Teaches {cards(ideas.length + makeable.length)}
        {ideas.length > 0 && (
          <>
            : <a href={hash}>{waiting ? `${waiting} to learn or review` : ideas.length === 1 ? 'practise it' : 'practise them'}</a>
          </>
        )}
        .
      </p>
    );
  }
  const back = fromIdeaCards(openedFrom());
  return (
    <div class="lesson-cards" data-testid="lesson-cards">
      {ideas.length > 0 && (
        <p>
          {isIdeaLesson(lesson) ? 'Its ' : 'It teaches '}
          {cards(ideas.length)}
          {isIdeaLesson(lesson) ? (ideas.length === 1 ? ' keeps it fresh: it comes back on its own schedule' : ' keep it fresh: they come back on their own schedule') : ''}
          {waiting ? ` (${[p.toLearn ? `${p.toLearn} new` : '', p.due ? `${p.due} due` : ''].filter(Boolean).join(', ')})` : ''}.
        </p>
      )}
      <div class="actions">
        {back ? (
          <button type="button" data-testid="lesson-back-to-cards" onClick={() => goBack({ name: 'lesson', sid: lesson.study, id: lesson.id })}>
            Back to the idea cards
          </button>
        ) : (
          ideas.length > 0 && (
            <a class={`button${waiting ? '' : ' secondary'}`} data-testid="lesson-to-cards" href={hash}>
              {waiting ? `Now its ${cards(waiting)}` : `Practise its ${cards(ideas.length)}`}
            </a>
          )
        )}
        {makeable.length > 0 && (
          <button type="button" class={ideas.length || back ? 'secondary' : ''} data-testid="lesson-make-cards" title="Makes idea cards of the deck chapters this lesson teaches: they are asked like the rest, and come back on their own schedule" onClick={make}>
            Make its {cards(makeable.length)}
          </button>
        )}
      </div>
    </div>
  );
}

const squareIndex = (key: string) => (key.charCodeAt(0) - 97) + 8 * (Number(key[1]) - 1);

/** A dot a step, the "your move" ones marked; a dot past an unanswered "your move" can't be picked. */
function Dots(props: { lesson: Lesson; s: PlayerState; onPick(i: number): void }) {
  return (
    <ol class="lesson-dots" aria-label="Steps">
      {props.lesson.steps.map((step, i) => {
        const a = props.s.asks.get(i);
        const state = i === props.s.at ? 'at' : step.ask ? (a?.firstOk ? 'right' : a?.firstOk === false ? 'missed' : 'ask') : i < props.s.at ? 'seen' : '';
        return (
          <li key={i}>
            <button type="button" class={`lesson-dot ${state}${step.mistake ? ' mistake' : ''}`} aria-label={`Step ${i + 1}${step.ask ? ', your move' : step.mistake ? ', a mistake' : ''}`} aria-current={i === props.s.at ? 'step' : undefined} onClick={() => props.onPick(i)} />
          </li>
        );
      })}
    </ol>
  );
}

/** Speak on or off: off by default; not shown where the browser can't speak. */
function SpeakToggle() {
  const p = lessonPrefs.value;
  if (!lessonSpeaker().available()) return null;
  return (
    <button
      type="button"
      class={p.speak ? 'on' : ''}
      aria-pressed={p.speak}
      aria-label="Speak"
      data-testid="lesson-speak"
      title={p.speak ? 'Reading the steps aloud: tap to stop' : 'Read the steps aloud'}
      onClick={() => {
        if (p.speak) stopSaying();
        saveLessonPrefs({ ...p, speak: !p.speak });
      }}
    >
      {p.speak ? '🔊' : '🔈'}
    </button>
  );
}

const PACES: { pace: Pace; label: string }[] = [
  { pace: 'slow', label: 'Slow' },
  { pace: 'normal', label: 'Normal' },
  { pace: 'fast', label: 'Fast' },
];

/** The pace of Play, and the voice and its rate: per device. */
function LessonSettings() {
  const p = lessonPrefs.value;
  const speaker = lessonSpeaker();
  const [voices, setVoices] = useState(() => speaker.voices());
  useEffect(() => speaker.onVoices(() => setVoices(speaker.voices())), []);
  return (
    <details class="lesson-settings" data-testid="lesson-settings">
      <summary>Settings</summary>
      <label>
        Pace of Play{' '}
        <select value={p.pace} onChange={(e) => saveLessonPrefs({ ...p, pace: e.currentTarget.value as Pace })} data-testid="lesson-pace">
          {PACES.map((x) => (
            <option key={x.pace} value={x.pace}>
              {x.label}
            </option>
          ))}
        </select>
      </label>
      {speaker.available() ? (
        <>
          <label>
            Voice{' '}
            <select value={p.voice ?? ''} onChange={(e) => saveLessonPrefs({ ...p, ...(e.currentTarget.value ? { voice: e.currentTarget.value } : { voice: undefined }) } as typeof p)} data-testid="lesson-voice">
              <option value="">The browser’s own</option>
              {voices.map((v) => (
                <option key={v.name} value={v.name}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          </label>
          <label>
            Speech rate{' '}
            <input type="range" min="0.5" max="2" step="0.1" value={p.rate} onInput={(e) => saveLessonPrefs({ ...p, rate: Number(e.currentTarget.value) })} data-testid="lesson-rate" /> <span class="muted">{p.rate.toFixed(1)}×</span>
          </label>
        </>
      ) : (
        <p class="muted">This browser can’t read text aloud: the steps’ words stay on the screen.</p>
      )}
    </details>
  );
}
