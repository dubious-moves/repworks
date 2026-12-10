// Idea cards' session (PLAN.md §5.128): today's cards of every idea deck, or of one study from its
// Train button. A card asks its question at its position, turned to the deck's side; a move
// answers it (right the first time Good, wrong Again), or Show turns it over and the owner grades
// it. Its back is the chapter read through (the Read view's body): the explanation and its
// arrows, the main line stepped or played at the pace, and the side lines at each move as a
// comment's lines. Guess first (the default, §5.247), every card is asked at once and its back read
// after the guess; Show first, a new card is shown, then asked (the switch in the head, per device). Keys: Space or Enter for Show, Ask me
// and Next; 1–4 for a grade; ← → through the line. A rule's card asks one position of its pool
// a review (§5.248), its way in from move 1 shown when it comes from one of the rule's lines; All
// positions, on its back, asks every position of the pool in turn, then goes back to the cards.
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { chessgroundDests } from 'chessops/compat';
import { normalizeMove } from 'chessops/chess';
import { isNormal, type Role } from 'chessops/types';
import { parseSquare } from 'chessops/util';
import type { Key } from '@lichess-org/chessground/types';
import { allPositionsNow, askIdeaNow, backToCards, beginBranchIdeas, beginIdeas, branchIdeas, branchScope, practiseBranchIdeas, type IdeaBranch, gradeIdeaNow, ideaMode, ideaSession, ideasDeck, ideasReady, nextIdeaNow, playIdeaMove, practiseAllIdeas, removeIdeaCard, setIdeaModeNow, showIdeaNow, startIdeaCards } from '../app/ideas.ts';
import { analyseFrom } from '../app/mode.ts';
import { modeHash } from '../core/app/fsm.ts';
import { commentId, endPreview } from '../app/preview.ts';
import { studies } from '../app/state.ts';
import { moveMs, paceSettings } from '../app/pace.ts';
import { Chess } from 'chessops/chess';
import { RULE_KINDS, sideLineText, wayText, type Idea } from '../core/ideas/cards.ts';
import { needsGrade, type IdeaRun, type IdeaSession } from '../core/ideas/session.ts';
import type { Grade } from '../core/progress/events.ts';
import { positionOf } from '../core/storm/walk.ts';
import { lineThrough } from '../core/study/tree.ts';
import { Back } from './Back.tsx';
import { Board } from './Board.tsx';
import { CommentText, endPreviewOnBoard, PreviewBar, previewBoard } from './CommentText.tsx';
import { LineReader } from './Read.tsx';
import { useWakeLock } from './wakeLock.ts';

const GRADE_WORD = { 1: 'Again', 2: 'Hard', 3: 'Good', 4: 'Easy' } as const;

export function IdeasScreen(props: { sid?: string; branch?: IdeaBranch; all?: boolean }) {
  const { branch } = props;
  const sid = branch ? branch.sid : props.sid;
  // A checklist line's idea cards (§5.271) are a session of their own, its end back on the checklist.
  // "Review all" (§5.275) is the same practice as Train again, from the start; its session is its own.
  const scope = branch ? branchScope(branch, props.all) : sid;
  const ready = ideasReady.value;
  const s = ideaSession.value;
  useEffect(() => startIdeaCards(), []);
  // Once a visit, when the cards are read: the session left here goes on (back from the analysis
  // board), any other starts afresh. One that found no cards begins again when they are read anew:
  // cards made just before (their events land a moment after the menu says so), or a sync.
  const [begun, setBegun] = useState(false);
  useEffect(() => {
    if (!ready) return;
    const now = ideaSession.peek();
    if (begun && !(now && !now.run && !now.steps.length)) return;
    setBegun(true);
    if (!now?.run || now.scope !== scope) (branch ? (props.all ? practiseBranchIdeas(branch, scope) : beginBranchIdeas(branch)) : beginIdeas(sid));
  }, [ready, scope]);
  useWakeLock(!!s?.run);
  const name = sid ? studies.value.find((x) => x.id === sid)?.name : undefined;
  return (
    <div class="train ideas">
      <div class="chapter-head">
        <Back parent={branch ? { name: 'checklists', sid: branch.sid, side: branch.side } : sid ? { name: 'chapter', sid } : { name: 'list' }} />
        <div class="titles">
          <span class="study-title">{branch ? 'Checklist idea cards' : 'Ideas'}{name ? ` · ${name}` : ''}</span>
        </div>
        <ReadOrTrain />
      </div>
      {!begun || !s ? <p class="muted">Opening…</p> : s.run ? <Card key={`${s.index}`} s={s} run={s.run} /> : <Done s={s} sid={sid} {...(branch ? { branch } : {})} />}
    </div>
  );
}

/** Guess first: every card asked at once, the default. Show first: a new card's answer shown, then asked. */
function ReadOrTrain() {
  const mode = ideaMode.value;
  const pick = (m: typeof mode, label: string, title: string) => (
    <button type="button" aria-pressed={mode === m} title={title} onClick={mode === m ? undefined : () => setIdeaModeNow(m)}>
      {label}
    </button>
  );
  return (
    <div class="mode-switch" role="group" aria-label="New cards">
      {pick('train', 'Guess first', 'Every card asks at once, new ones too: guess, then read the explanation')}
      {pick('read', 'Show first', 'A new card shows its answer, arrows and line first, then asks')}
    </div>
  );
}

/** The end of a pass over a rule's positions: how it went, and back to the cards. */
function PositionsDone(props: { s: IdeaSession }) {
  const counts = { 1: 0, 2: 0, 3: 0, 4: 0 };
  for (const g of props.s.results.values()) counts[g]++;
  const n = props.s.results.size;
  const paused = ideaSession.value?.paused;
  return (
    <section class="card" data-testid="ideas-positions-done">
      <h2>All positions done</h2>
      <p>
        {n} position{n === 1 ? '' : 's'} answered: {counts[4]} easy, {counts[3]} good, {counts[2]} hard, {counts[1]} again. Practice: nothing recorded, the rule keeps its schedule.
      </p>
      <div class="actions">
        {paused ? (
          <button type="button" onClick={backToCards}>
            Back to the cards
          </button>
        ) : (
          <a class="button" href="#/">
            Home
          </a>
        )}
      </div>
    </section>
  );
}

function Done(props: { s: IdeaSession; sid?: string | undefined; branch?: IdeaBranch }) {
  if (props.s.positionsOf !== undefined) return <PositionsDone s={props.s} />;
  const counts = { 1: 0, 2: 0, 3: 0, 4: 0 };
  for (const g of props.s.results.values()) counts[g]++;
  const n = props.s.results.size;
  const sid = props.sid;
  const branch = props.branch;
  const all = branch ? branchIdeas(branch).ideas.length : ideasDeck.value.filter((i) => !sid || i.sid === sid).length;
  const practised = props.s.steps.some((st) => st.practice);
  return (
    <section class="card" data-testid="ideas-done">
      <h2>{props.s.steps.length ? 'Done for now' : branch ? 'Nothing to learn or review' : 'No idea cards for today'}</h2>
      <p>
        {n} card{n === 1 ? '' : 's'} answered{n ? `: ${counts[4]} easy, ${counts[3]} good, ${counts[2]} hard, ${counts[1]} again` : ''}.
        {practised && ' The ones not due were practice: they keep their schedule.'}
      </p>
      {!all && branch && <p class="muted">No enrolled idea card has a position on this checklist line’s lines.</p>}
      {!all && !branch && <p class="muted">Idea cards are made from an idea deck’s ☰ menu: Make idea cards. New ones come up within the day’s limit (Training settings).</p>}
      {all > 0 && !props.s.steps.length && (
        <p class="muted">
          None of the {all} is due. Train again goes through them all; the ones not due are practice, nothing recorded.
        </p>
      )}
      <div class="actions">
        {branch ? (
          <a class="button" data-testid="back-to-checklist" href={modeHash({ name: 'checklists', sid: branch.sid, side: branch.side })}>
            Back to the checklist
          </a>
        ) : (
          <a class="button" href="#/">
            Home
          </a>
        )}
        {all > 0 && (
          <button type="button" class="secondary" title="Every card, due or not: the ones not due are practice, nothing recorded" onClick={() => (branch ? practiseBranchIdeas(branch, ideaSession.peek()?.scope) : practiseAllIdeas(sid))}>
            Train again
          </button>
        )}
      </div>
    </section>
  );
}

function Card(props: { s: IdeaSession; run: IdeaRun }) {
  const { s, run } = props;
  const idea = run.step.idea;
  const grading = needsGrade(run);
  // A line previewed ends with the card.
  useEffect(() => endPreview, []);
  // Space or Enter: Show, Ask me or Next; 1–4: a grade.
  const latest = useRef({ run, grading });
  latest.current = { run, grading };
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(target.tagName)) return;
      const { run: r, grading: g } = latest.current;
      let act: (() => void) | undefined;
      if (e.key === ' ' || e.key === 'Enter') act = r.phase === 'asking' ? showIdeaNow : r.phase === 'learn' ? askIdeaNow : g ? undefined : nextIdeaNow;
      else if (g && /^[1-4]$/.test(e.key)) act = () => gradeIdeaNow(Number(e.key) as Grade);
      if (!act) return;
      e.preventDefault();
      act();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  const pool = idea.pool && idea.pool.length > 1 ? idea.pool : undefined;
  const pass = s.positionsOf !== undefined;
  const counter = (
    <p class="train-counters">
      {pass && 'All positions · '}
      {s.index + 1} of {s.steps.length}
      {/* Which of the rule's positions this is: no giveaway, and it says the rule has more. */}
      {pool && !pass ? ` · position ${(idea.at ?? 0) + 1} of ${pool.length}` : ''}
      {/* The kind names the answer's kind ("break": a pawn moves), so it waits for the back, as the chapter's name does. */}
      {run.phase !== 'asking' ? ` · ${idea.kind}` : ''}
      {run.step.isNew && !run.step.retry ? ' · new' : ''}
      {run.step.retry ? ' · again, not graded' : run.step.practice ? ' · practice, not recorded' : ''}
    </p>
  );
  const actions = (
    <>
      <a class="button secondary" href={`#/study/${idea.sid}/${idea.cid}`}>
        Open the chapter
      </a>
      {run.phase !== 'asking' && pool && !pass && (
        <button type="button" class="secondary" data-testid="idea-all-positions" title="Every position of this rule in turn, as practice (nothing recorded), then back to the cards" onClick={allPositionsNow}>
          All {pool.length} positions
        </button>
      )}
      {run.phase !== 'asking' && (
        <button type="button" class="secondary" title="The analysis board at the card's position" onClick={() => analyseFrom({ fen: idea.fen, side: idea.side })}>
          Analyse
        </button>
      )}
      {pass ? (
        ideaSession.value?.paused && (
          <button type="button" class="secondary" title="Leave this pass: back to the cards where they were left" onClick={backToCards}>
            Back to the cards
          </button>
        )
      ) : (
        <button type="button" class="secondary" title={pool ? 'Take this rule out, with all its positions (the study’s ☰ menu makes it again)' : 'Take this card out (the study’s ☰ menu makes it again)'} onClick={removeIdeaCard}>
          {pool ? 'Remove the rule' : 'Remove the card'}
        </button>
      )}
    </>
  );
  return (
    <div class="idea-card" data-testid="idea-card" data-phase={run.phase} data-card={idea.card} data-chapter={idea.chapter.id}>
      {run.phase === 'asking' ? <Asking s={s} run={run} counter={counter} actions={actions} /> : <Answer run={run} grading={grading} counter={counter} actions={actions} />}
    </div>
  );
}

/** The question at the card's position: a move or Show. */
function Asking(props: { s: IdeaSession; run: IdeaRun; counter: ComponentChildren; actions: ComponentChildren }) {
  const { run } = props;
  const idea = run.step.idea;
  const pos = useMemo(() => positionOf(idea.fen)!, [idea.fen]);
  const [promotion, setPromotion] = useState<{ orig: Key; dest: Key } | undefined>(undefined);
  const shown = previewBoard('ideas');
  const movable = !idea.selfGraded && !shown;
  const send = (orig: Key, dest: Key, role?: Role) => {
    const move = normalizeMove(pos, { from: parseSquare(orig)!, to: parseSquare(dest)!, ...(role ? { promotion: role } : {}) });
    if (isNormal(move)) playIdeaMove(pos, move);
  };
  const onMove = (orig: Key, dest: Key) => {
    const piece = pos.board.get(parseSquare(orig)!);
    if (piece?.role === 'pawn' && (dest[1] === '8' || dest[1] === '1')) return setPromotion({ orig, dest });
    send(orig, dest);
  };
  const answer = run.answer;
  return (
    <div class="train-grid">
      <div class="train-board" onPointerDown={shown ? endPreviewOnBoard : undefined}>
        <Board
          // A wrong move is taken back: the board is set again to the card's position.
          key={run.wrong.length}
          fen={shown?.fen ?? idea.fen}
          orientation={idea.side}
          turn={shown?.turn ?? pos.turn}
          dests={movable ? (chessgroundDests(pos) as Map<Key, Key[]>) : new Map()}
          lastMove={shown?.lastMove}
          check={shown?.check ?? pos.isCheck()}
          shapes={[]}
          drawMode={false}
          brush="green"
          onMove={onMove}
          promotion={promotion && { dest: promotion.dest, onPick: (role) => (setPromotion(undefined), role && send(promotion.orig, promotion.dest, role)) }}
        />
        <PreviewBar owner="ideas" side={idea.side} />
      </div>
      <div class="train-panel">
        {props.counter}
        <p class="idea-question" data-testid="idea-question">
          {idea.question}
        </p>
        <Way idea={idea} />
        <p class="muted">{idea.selfGraded ? `${pos.turn === 'white' ? 'White' : 'Black'} is to move. Think it through, then Show.` : `Play your move, or Show.`}</p>
        {answer && answer.kind !== 'right' && (
          <div class="feedback idea-wrong" role="status" data-testid="idea-feedback">
            <p>
              <strong>{answer.san}</strong> isn’t the answer{run.graded === 1 ? ' (Again)' : ''}. Try again, or Show.
            </p>
            {answer.kind === 'side' && (
              <p>
                <CommentText text={sideLineText(pos, answer.node)} owner="ideas" id={commentId('idea-side', answer.san)} positions={() => ({ after: pos, before: undefined })} />
              </p>
            )}
          </div>
        )}
        <div class="actions">
          <button type="button" onClick={showIdeaNow}>
            Show <span class="muted">(Space)</span>
          </button>
        </div>
        <div class="actions train-actions">{props.actions}</div>
      </div>
    </div>
  );
}

/** A pool position's way in from move 1 (§5.248), a line to step through on the board. */
function Way(props: { idea: Idea }) {
  const way = props.idea.way;
  if (!way?.length) return null;
  return (
    <p class="idea-way muted" data-testid="idea-way">
      The line:{' '}
      <CommentText text={wayText(way)} owner="ideas" id={commentId('idea-way', props.idea.fen)} positions={() => ({ after: Chess.default(), before: undefined })} />
    </p>
  );
}

/**
 * The card's back (or a new card's first showing): the chapter read through, from its start; after
 * a right move, through that move and at it, so the board stays where the move left it. The
 * explanation stays above the move's comments at every move, and the start's arrows are drawn with
 * the move's own at the first move (§5.246: after a right move it was off screen until ←).
 */
function Answer(props: { run: IdeaRun; grading: boolean; counter: ComponentChildren; actions: ComponentChildren }) {
  const { run, grading } = props;
  const idea: Idea = run.step.idea;
  const answer = run.answer;
  const played = run.phase === 'back' && answer?.kind === 'right' ? answer.san : undefined;
  const line = useMemo(() => (played && lineThrough(idea.chapter, [played])) || (lineThrough(idea.chapter, []) ?? []), [idea.chapter, played]);
  const [ply, setPly] = useState(played ? 1 : 0);
  const head = (
    <>
      {props.counter}
      <h2 class="idea-name">{idea.name}</h2>
      <p class="idea-question muted">{idea.question}</p>
      <Way idea={idea} />
      {/* The rule of thumb: a rule card's own, or the one this card applies or breaks (§5.246); a tactical motif's the same way (§5.248). */}
      {idea.rule && (
        <p class="idea-rule" data-testid="idea-rule">
          <strong>{RULE_KINDS.includes(idea.kind) ? (idea.rule.motif ? 'Motif' : 'Rule of thumb') : idea.rule.motif ? 'The motif' : 'The rule'}{idea.rule.no ? ` ${idea.rule.no}` : ''}:</strong> {idea.rule.text}
          {!RULE_KINDS.includes(idea.kind) && idea.rule.cid && (
            <>
              {' '}
              <a href={`#/study/${idea.sid}/${idea.rule.cid}`}>Its card</a>
            </>
          )}
        </p>
      )}
      {run.phase === 'back' && (
        <p class="feedback idea-result" role="status" data-testid="idea-result">
          {answer?.kind === 'right' ? (run.wrong.length ? `${answer.san}: right, after ${run.wrong.map((w) => w.san).join(', ')}.` : `${answer.san}: right.`) : run.wrong.length ? `Shown after ${run.wrong.map((w) => w.san).join(', ')}.` : 'Shown.'}
          {run.graded !== undefined && (run.step.practice ? ` Practice: ${GRADE_WORD[run.graded]}, not recorded.` : ` Recorded: ${GRADE_WORD[run.graded]}.`)}
          {idea.answers.length > 0 && answer?.kind !== 'right' && ` The answer: ${idea.answers.join(' or ')}.`}
        </p>
      )}
    </>
  );
  return (
    <LineReader
      chapter={idea.chapter}
      line={line}
      ply={ply}
      onPly={setPly}
      onEscape={() => undefined}
      head={head}
      sideLines
      playMs={moveMs(paceSettings.value) * 2}
      orientation={idea.side}
      carryShapes
      explanation
      primary={
        run.phase === 'learn' ? (
          <button type="button" onClick={askIdeaNow}>
            Ask me <span class="muted">(Space)</span>
          </button>
        ) : grading ? (
          <div class="actions grade-row" role="group" aria-label="Grade">
            {([1, 2, 3, 4] as const).map((g) => (
              <button key={g} type="button" class={g === 1 ? 'secondary' : ''} onClick={() => gradeIdeaNow(g)}>
                {GRADE_WORD[g]} <span class="muted">({g})</span>
              </button>
            ))}
          </div>
        ) : (
          <button type="button" onClick={nextIdeaNow}>
            Next <span class="muted">(Space)</span>
          </button>
        )
      }
    >
      {props.actions}
    </LineReader>
  );
}
