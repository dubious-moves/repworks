// The chapter view (PLAN.md §4.11, D21), laid out as Qchess's study page: the board, and a panel
// with the notation, the conflicts at the move shown and the move buttons. On the stage (from
// 1150px, the owner's option B) the engine and the explorer sit left of the board, the move
// shown's comment under it where there's room, and the notation has the right to itself; the
// chapter is picked in the head, "+" beside it. On the phone:
// the board, the move buttons, the notation, then the tools; the study's and the chapter's ⚙ and
// "+" sit in the ☰ menu (§5.88). The head's switch goes to training as Qchess's Move Trainer
// does. Play a move to extend a line or branch from it; a move's other edits are in its menu
// (right-click or long-press) and the comment dialog.
import { explanationOrigin } from '../core/ideas/cards.ts';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { signal } from '@preact/signals';
import { makeFen } from 'chessops/fen';
import { makeSan, parseSan } from 'chessops/san';
import { parseSquare } from 'chessops/util';
import { chessgroundDests, chessgroundMove } from 'chessops/compat';
import { normalizeMove } from 'chessops/chess';
import type { Key } from '@lichess-org/chessground/types';
import type { Move, Role } from 'chessops/types';
import { afterEdits, at, chapter, conflictsHere, doc, edit, feedback, flipBoard, move, play, problem, redoEdit, resolve, SCRATCH, side, study, undoEdit } from '../app/editor.ts';
import { AnalysisFen, AnalysisHead, AnalysisOpening } from './Analysis.tsx';
import { open } from '../app/mode.ts';
import { archiveStudy } from '../app/studies.ts';
import { left, trainingFrom } from '../app/train.ts';
import { endPreview, enterCommentLines, preview, previewOf, previewPosition, stepPreview, switchPreviewLine } from '../app/preview.ts';
import { deleteWritten, draft, endDraft, playWritten, startDraft, writingLine } from '../app/lineWrite.ts';
import { lineHistory } from '../core/repertoire/lines.ts';
import { isKeptMarker, parseTextConflict, type OpenConflict } from '../core/merge/markers.ts';
import type { Brush, Chapter } from '../core/study/model.ts';
import { setShapes } from '../core/study/ops.ts';
import { pathKey } from '../core/study/notation.ts';
import { nodeAt, positionAt, positionsTo, samePath, type Path } from '../core/study/tree.ts';
import { Board } from './Board.tsx';
import { addAlternative, altAdding, AltAdding } from './MoveCard.tsx';
import { CommentDialog, LineMenu, MoveMenu } from './MoveMenu.tsx';
import { ContinuationDialog } from './ContinuationDialog.tsx';
import { exportChapterPgn, StudyMenu, StudyMenuButton } from './StudyMenu.tsx';
import { FindLineDialog, openFindLine } from './FindLine.tsx';
import { BranchPicker, branchOpen, chooseBranch, closeBranches, stepOn } from './BranchPicker.tsx';
import { CommentPanel, Notation } from './Notation.tsx';
import { DraftBar, endPreviewOnBoard, PreviewBar, previewBoard } from './CommentText.tsx';
import { ModeSwitch } from './ModeSwitch.tsx';
import { openChapterSettings, openManageChapters, openNewChapter, openStudySettings } from './StudyDialogs.tsx';
import { TranspositionList } from './Transpositions.tsx';
import { ReviewPanel } from './ReviewPanel.tsx';
import { Known } from './Known.tsx';
import { LessonsPanel } from './Lessons.tsx';
import { Explorer, type Look } from './Explorer.tsx';
import { EnginePanel, EvalBar, useEngineArrows } from './Engine.tsx';
import { AnalysisExplain, explainArrows } from './Explain.tsx';
import { analysePosition, setThreat, threat } from '../app/engine.ts';
import { lc0Position } from '../app/lc0.ts';
import { Back, Stuck } from './Back.tsx';
import { NEW_TAB_TITLE, PositionTabs } from './PositionTabs.tsx';
import { newTab, showTab, tabsHere } from '../app/positionTabs.ts';

const BRUSH_NAMES: Brush[] = ['green', 'red', 'blue', 'yellow'];

/** Position tabs (§5.282): t opens one at the move shown, 1 to 9 show one. */
const TAB_KEYS: Record<string, () => void> = {
  t: () => void newTab(),
  ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => [String(n), () => showTab(n - 1)])),
};

/** The stage's width (app.css, from 1150px), where the engine and the explorer sit left of the board. */
const stageQuery = typeof matchMedia === 'function' ? matchMedia('(min-width: 1150px)') : undefined;
const stage = signal(stageQuery?.matches ?? false);
stageQuery?.addEventListener('change', (e) => (stage.value = e.matches));

function boardState(c: Chapter, path: Path) {
  const pos = positionAt(c, path)!;
  let lastMove: [Key, Key] | undefined;
  if (path.length) {
    const before = positionAt(c, path.slice(0, -1))!;
    const m = parseSan(before, path[path.length - 1]!);
    if (m) lastMove = chessgroundMove(m) as [Key, Key];
  }
  return { pos, fen: makeFen(pos.toSetup()), dests: chessgroundDests(pos) as Map<Key, Key[]>, lastMove, check: pos.isCheck() };
}

/**
 * Line jumping (§5.12): → on the last move of a line enters the first line written in its
 * comments. False when the move has a continuation or no line to enter.
 */
function jumpIntoComment(): boolean {
  const c = chapter.peek();
  return !!c && !nodeAt(c, at.peek())?.children.length && enterLinesHere();
}

/** ↓ enters the first line written in the move's comments, as it would choose a branch. */
function enterLinesHere(): boolean {
  const c = chapter.peek();
  const path = at.peek();
  const node = c && nodeAt(c, path);
  if (!c || !node) return false;
  return enterCommentLines('chapter', pathKey(path), node.comments, positionAt(c, path), path.length ? positionAt(c, path.slice(0, -1)) : explanationOrigin(c));
}

export function ChapterView() {
  const s = study.value;
  const c = chapter.value;
  const path = at.value;
  const [drawMode, setDrawMode] = useState(false);
  const [brush, setBrush] = useState<Brush>('green');
  const [promotion, setPromotion] = useState<{ orig: Key; dest: Key } | undefined>(undefined);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.closest('dialog'))) return;
      const ctrl = e.ctrlKey || e.metaKey;
      // A line from a comment on the board takes ← →, ↑ ↓ between its lines, and Escape (§5.12).
      if (preview.peek()?.owner === 'chapter' && !ctrl) {
        const step: Record<string, () => void> = {
          ArrowLeft: () => stepPreview(-1),
          ArrowRight: () => stepPreview(1),
          ArrowUp: () => switchPreviewLine(-1),
          ArrowDown: () => switchPreviewLine(1),
          Escape: endPreview,
        };
        if (step[e.key]) {
          e.preventDefault();
          return step[e.key]!();
        }
      }
      // Where the line branches, → opens the list of moves that go on (Qchess's), ↑ ↓ choose.
      const picking = branchOpen();
      const keys: Record<string, () => void> = {
        ArrowLeft: () => (picking ? closeBranches() : move('prev')),
        ArrowRight: () => void (stepOn() || jumpIntoComment()),
        ArrowUp: () => void (chooseBranch(-1) || move('up')),
        // A move whose comment has a line: ↓ enters it, ahead of the next variation.
        ArrowDown: () => void (chooseBranch(1) || enterLinesHere() || move('down')),
        ...(picking ? { Enter: () => void stepOn(), Escape: closeBranches } : {}),
        ...(altAdding.peek() ? { Escape: () => (altAdding.value = undefined) } : {}),
        // A line being started (§5.217) is given up; L starts one on the move shown.
        ...(draft.peek() ? { Escape: endDraft } : {}),
        ...(doc.peek() ? { l: () => startDraft(at.peek()) } : {}),
        Home: () => move('start'),
        End: () => move('end'),
        w: () => setThreat(!threat.peek()),
        // The analysis board turns round, as on Lichess (§5.134).
        ...(study.peek()?.sid === SCRATCH ? { f: flipBoard } : { '/': openFindLine, ...TAB_KEYS }),
      };
      if (ctrl && e.key.toLowerCase() === 'z') (e.shiftKey ? redoEdit : undoEdit)();
      else if (ctrl && e.key.toLowerCase() === 'y') redoEdit();
      else if (!ctrl && keys[e.key]) keys[e.key]!();
      else return;
      e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // Picking an alternative (§5.18) shows the position before the own move, and nothing is written to the chapter.
  const adding = altAdding.value && samePath(altAdding.value, path) ? path : undefined;
  useEffect(() => {
    if (altAdding.peek() && !samePath(altAdding.peek()!, path)) altAdding.value = undefined;
  }, [path]);
  const board = useMemo(() => (c ? boardState(c, adding ? adding.slice(0, -1) : path) : undefined), [c, path, adding]);
  // What the engine and the explorer look at: the board's position (§5.31), or a comment's line
  // previewed on it, move by move (the owner's request, 2026-11-26). An engine's own line previewed
  // leaves them where they were, so its lines don't change under it.
  const shownPreview = previewOf('chapter');
  const lastLook = useRef<Look | undefined>(undefined);
  const look = useMemo((): Look | undefined => {
    if (!c || !board) return undefined;
    if (shownPreview?.source === 'engine' && lastLook.current) return lastLook.current;
    if (shownPreview && shownPreview.source !== 'engine') {
      const l = shownPreview.lines[shownPreview.cursor.line]!;
      const positions = lineHistory(l, shownPreview.cursor.ply, positionsTo(c, path));
      if (positions.length) return { positions, san: l.sans[shownPreview.cursor.ply - 1], line: true };
    }
    const to = adding ? adding.slice(0, -1) : path;
    return { positions: positionsTo(c, to), san: to.at(-1), line: false };
  }, [c, board, shownPreview]);
  lastLook.current = look;
  // The engine, and at nothing once the page is left; Lc0 reads the moves that led there (§5.143).
  useEffect(() => analysePosition(look?.positions.at(-1)), [look]);
  useEffect(() => () => analysePosition(undefined), []);
  useEffect(() => lc0Position(look?.positions), [look]);
  useEffect(() => () => lc0Position(undefined), []);
  const arrows = useEngineArrows();
  /** The explorer's position when a line is followed; otherwise it reads the chapter's. */
  const followed = look?.line ? look : undefined;
  const analysed = look?.positions.at(-1);

  // Another chapter opens at the board, wherever the page was scrolled.
  useEffect(() => scrollTo({ top: 0 }), [s?.sid, s?.cid]);

  if (!s) return problem.value ? <Stuck parent={{ name: 'list' }}>{problem.value}</Stuck> : <p class="muted">Opening…</p>;
  const node = c ? nodeAt(c, path) : undefined;
  const shownLine = previewBoard('chapter');

  // A comment's line on the board of a chapter that can be edited, or one being started: a move
  // played goes into the comment (§5.217), from the line's position rather than the chapter's.
  const writing = writingLine();
  const starting = !!draft.value;
  const linePos = writing && shownPreview ? previewPosition(shownPreview).position : undefined;
  const lineDests = linePos ? (chessgroundDests(linePos) as Map<Key, Key[]>) : undefined;
  const onMove = (orig: Key, dest: Key) => {
    if (!board) return;
    const pos = linePos ?? board.pos;
    const from = parseSquare(orig)!;
    const to = parseSquare(dest)!;
    const piece = pos.board.get(from);
    if (piece?.role === 'pawn' && (dest[1] === '8' || dest[1] === '1')) return setPromotion({ orig, dest });
    submit(normalizeMove(pos, { from, to }));
  };
  const submit = (m: Move) => {
    if (!board) return;
    if (writing) playWritten(makeSan(linePos ?? board.pos, m));
    else if (adding) addAlternative(adding, m);
    else play(makeSan(board.pos, m));
  };
  const promote_ = (role: Role) => {
    if (!board || !promotion) return;
    submit({ from: parseSquare(promotion.orig)!, to: parseSquare(promotion.dest)!, promotion: role });
    setPromotion(undefined);
  };

  const studySettings = () => openStudySettings({ sid: s.sid, name: s.meta.name, kind: s.meta.kind, chapters: s.chapters.length, archived: !!s.meta.archived });
  // Qchess's switch: back to the session left for the study, or training from here.
  const train = async () => {
    await afterEdits(async () => undefined);
    open(trainingFrom({ sid: s.sid, cid: s.cid, at: at.peek(), kind: s.meta.kind }));
  };
  const waiting = !!left.value;
  const trainTitle = s.meta.archived ? 'Archived: bring the study back to train it' : waiting ? 'Back to the training session' : s.meta.kind === 'repertoire' ? 'Train the line shown' : 'Play the line from this move';
  // The analysis board (§5.35): the same view over a chapter on this device only.
  const scratch = s.sid === SCRATCH;
  const framed = !!(c && board);
  const index = s.chapters.findIndex((ch) => ch.id === s.cid);
  const wide = stage.value;

  return (
    <div class={`chapter-view${c && board ? ' has-frame' : ''}${waiting ? ' session-waiting' : ''}${scratch ? ' scratch' : ''}`}>
      {scratch ? <AnalysisHead /> : <div class="chapter-head">
        <Back parent={{ name: 'list' }} />
        {/* The study, then the chapter, picked in the head: on the phone under the study's name, on
            the stage beside it with its place among them (the owner's choice of the design
            canvas's option B, 2026-10-11). With a chapter open, the ☰ menu holds the study's and
            the chapter's settings and New chapter (§5.88), and the stage's head a "+" too. */}
        <div class="titles">
          <span class="study-title">
            {s.meta.name}
            {!framed && (
              <button type="button" class="icon" aria-label="Study settings" title="Study settings" onClick={studySettings}>
                ⚙
              </button>
            )}
          </span>
          <div class="chapter-pick">
            {s.chapters.length > 0 && (
              <select
                aria-label="Chapter"
                value={s.cid}
                onChange={(e) => {
                  // Picked, the select lets go of the keys: ← → step through the new chapter's moves.
                  e.currentTarget.blur();
                  open({ name: 'chapter', sid: s.sid, cid: e.currentTarget.value });
                }}
              >
                {s.chapters.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.name}
                  </option>
                ))}
              </select>
            )}
            {s.chapters.length > 1 && index >= 0 && (
              <span class="chapter-count muted">
                {index + 1} / {s.chapters.length}
              </span>
            )}
            {!framed && s.cid && (
              <button type="button" class="icon" aria-label="Chapter settings" title="Chapter settings" onClick={() => openChapterSettings(s.sid, s.cid)}>
                ⚙
              </button>
            )}
            {/* With a chapter open, "+" stays in the head on the stage only; the phone's is in ☰ (§5.88). */}
            <button type="button" class={`icon${framed ? ' chapter-new' : ''}`} aria-label="New chapter" title="New chapter" onClick={openNewChapter}>
              +
            </button>
          </div>
        </div>
        <ModeSwitch current="study" onTrain={() => void train()} trainTitle={trainTitle} trainOff={!!s.meta.archived} />
      </div>}
      {problem.value && (
        <p class="warn" role="alert">
          {problem.value}
        </p>
      )}
      {s.meta.archived && (
        <p class="muted archived-note" data-testid="archived-note">
          Archived: in no training or search. <a href="#/archive">The archive</a>{' '}
          <button type="button" class="secondary" onClick={() => void archiveStudy(s.sid, false)}>
            Bring back
          </button>
        </p>
      )}
      {c && board && (
        <div class="cv-frame">
          <div class="cv-grid">
            {/* The stage's left (option B): the engine and the explorer, the notation having the right to itself. */}
            {wide && (
              <div class="cv-side">
                <EnginePanel board={analysed} tablebase={scratch} />
                <Explorer chapter={c} path={path} {...(followed ? { look: followed } : {})} />
              </div>
            )}
            {/* A press on the board ends a preview, except where its moves are written (§5.217). */}
            <div class="cv-board" onPointerDown={shownLine && !writing ? endPreviewOnBoard : undefined}>
              <Board
                fen={shownLine?.fen ?? board.fen}
                orientation={side.value}
                turn={shownLine?.turn ?? board.pos.turn}
                dests={!doc.value ? new Map() : shownLine ? (lineDests ?? new Map()) : board.dests}
                lastMove={shownLine ? shownLine.lastMove : board.lastMove}
                check={shownLine?.check ?? board.check}
                shapes={shownLine || adding || starting ? [] : (node?.shapes ?? [])}
                drawMode={drawMode}
                brush={brush}
                onMove={onMove}
                onShapes={(shapes) => edit((ch) => setShapes(ch, at.peek(), shapes))}
                autoShapes={(shownLine && !followed) || drawMode ? [] : scratch && !shownLine ? [...arrows, ...explainArrows(board.pos)] : arrows}
                promotion={promotion && { dest: promotion.dest, onPick: (role) => (role ? promote_(role) : setPromotion(undefined)) }}
              />
              <EvalBar orientation={side.value} />
              <PreviewBar owner="chapter" side={side.value} board={board.fen} {...(writing && shownLine ? { onDelete: deleteWritten } : {})} />
              {starting && !shownLine && <DraftBar after={path.length ? path[path.length - 1]! : undefined} onBack={endDraft} />}
              <p class="feedback" role="status">
                {feedback.value ?? ''}
              </p>
              <AltAdding />
              {scratch && <AnalysisOpening />}
              {scratch && <AnalysisFen />}
              {wide && <CommentPanel />}
            </div>
            <div class="cv-panel">
              {!scratch && <PositionTabs />}
              {!wide && <EnginePanel board={analysed} tablebase={scratch} />}
              <Notation chapter={c} />
              {scratch && <AnalysisExplain />}
              {!scratch && (
                <div class="cv-tools">
                  {doc.value && <Conflicts />}
                </div>
              )}
              {!scratch && <ReviewPanel />}
              {!scratch && <Known sid={s.sid} chapter={c} />}
              {!scratch && <LessonsPanel sid={s.sid} />}
              {!wide && <Explorer chapter={c} path={path} {...(followed ? { look: followed } : {})} />}
              {drawMode && (
                <div class="brushes" role="radiogroup" aria-label="Colour">
                  {BRUSH_NAMES.map((b) => (
                    <button key={b} type="button" role="radio" aria-checked={brush === b} aria-label={b} class={`brush brush-${b}${brush === b ? ' on' : ''}`} onClick={() => setBrush(b)} />
                  ))}
                  <span class="muted">Drag for an arrow, tap for a circle; again to remove.</span>
                </div>
              )}
              <div class="controls">
                <StudyMenuButton />
                <button type="button" aria-label="Start" onClick={() => move('start')}>
                  ⏮
                </button>
                <button type="button" aria-label="Previous move" onClick={() => move('prev')}>
                  ◀
                </button>
                <button type="button" aria-label="Next move" onClick={() => void stepOn()}>
                  ▶
                </button>
                <button type="button" aria-label="End of the line" onClick={() => move('end')}>
                  ⏭
                </button>
                {!scratch && !tabsHere.value && (
                  <button type="button" aria-label="New tab" title={NEW_TAB_TITLE} onClick={() => void newTab()}>
                    ⧉
                  </button>
                )}
                <button type="button" aria-pressed={drawMode} aria-label="Draw mode" class={`touch-only${drawMode ? ' on' : ''}`} onClick={() => setDrawMode(!drawMode)}>
                  ✎
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Outside the frame, whose size containment would place a fixed menu inside it. */}
      <MoveMenu />
      <LineMenu />
      {c && board && (
        <StudyMenu
          fen={shownLine?.fen ?? board.fen}
          {...(scratch ? {} : { study: { findLine: openFindLine, settings: studySettings, chapterSettings: () => openChapterSettings(s.sid, s.cid), manageChapters: () => openManageChapters(s.sid), exportPgn: exportChapterPgn, newChapter: openNewChapter } })}
        />
      )}
      {!scratch && <FindLineDialog />}
      <BranchPicker />
      <TranspositionList />
      <CommentDialog />
      <ContinuationDialog />
    </div>
  );
}

/** The conflicts at the move shown, resolved where they stand. */
function Conflicts() {
  const path = at.value;
  const here = conflictsHere.value.filter((x) => samePath(x.path, path));
  if (!here.length) return null;
  return (
    <section class="node-panel" aria-label="Conflicts at this move">
      {here.map((x, i) => (
        <ConflictBox key={`${x.index}-${x.starting}-${i}`} conflict={x} />
      ))}
    </section>
  );
}

function ConflictBox(props: { conflict: OpenConflict }) {
  const x = props.conflict;
  if (isKeptMarker(x.comment)) {
    return (
      <div class="conflict-box" role="group" aria-label="Conflict">
        <p>
          <strong>Kept after a delete.</strong> {x.comment.replace(/^<{7} kept: /, '')}: the other device edited inside this line.
        </p>
        <div class="actions">
          <button type="button" onClick={() => resolve(x, { kind: 'keep' })}>
            Keep the line
          </button>
          <button type="button" onClick={() => resolve(x, { kind: 'delete' })}>
            Delete it
          </button>
        </div>
      </div>
    );
  }
  const sides = parseTextConflict(x.comment);
  return <TextConflict conflict={x} ours={sides?.ours} theirs={sides?.theirs} labels={sides ? [sides.oursLabel, sides.theirsLabel] : undefined} />;
}

function TextConflict(props: { conflict: OpenConflict; ours: string | undefined; theirs: string | undefined; labels: [string, string] | undefined }) {
  const [text, setText] = useState(props.conflict.comment);
  return (
    <div class="conflict-box" role="group" aria-label="Conflict">
      <p>
        <strong>Two versions of this comment.</strong>
      </p>
      {props.labels && (
        <>
          <p class="side">
            <span class="muted">{props.labels[0]}:</span> {props.ours}
          </p>
          <p class="side">
            <span class="muted">{props.labels[1]}:</span> {props.theirs}
          </p>
          <div class="actions">
            <button type="button" onClick={() => resolve(props.conflict, { kind: 'ours' })}>
              Keep {props.labels[0]}
            </button>
            <button type="button" onClick={() => resolve(props.conflict, { kind: 'theirs' })}>
              Keep {props.labels[1]}
            </button>
            <button type="button" onClick={() => resolve(props.conflict, { kind: 'both' })}>
              Keep both
            </button>
          </div>
        </>
      )}
      <label>
        Or write it yourself
        <textarea rows={4} value={text} onInput={(e) => setText(e.currentTarget.value)} />
      </label>
      <button type="button" onClick={() => resolve(props.conflict, { kind: 'text', text })}>
        Use this text
      </button>
    </div>
  );
}
