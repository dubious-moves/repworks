// The analysis board's head (PLAN.md §5.35), and the FEN to start from under its board, and "Add to a chapter…": the
// line from the board's start to the move shown, into a chapter that reaches that start (the one
// the board was opened from first, then the repertoire's), as a variation, synced like any edit.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { makeFen } from 'chessops/fen';
import { addToChapter, targetsFor, type Target } from '../app/analysis.ts';
import { at, chapter, feedback, goTo, openScratch, side } from '../app/editor.ts';
import { checkSequence, saveSequence, sourceMistake, type CheckResult } from '../app/sequence.ts';
import type { Chapter } from '../core/study/model.ts';
import { goBack, mode, open } from '../app/mode.ts';
import { sequenceAsked } from '../app/preview.ts';
import type { BackMode, Mode } from '../core/app/fsm.ts';
import { positionAt, positionsTo, startPosition } from '../core/study/tree.ts';
import { beforeOf } from '../core/maia/history.ts';
import { rememberLead } from '../app/practice.ts';
import { loadOpenings, openingBook } from '../app/openings.ts';
import { openingLabel, openingOfLine } from '../core/openings/names.ts';
import { Back } from './Back.tsx';
import { RankSelect } from './Rank.tsx';
import { cardRank } from '../app/games.ts';
import { gameCard } from '../core/progress/cards.ts';
import type { CardRank } from '../core/progress/events.ts';

/** Where the board was opened from, when it can't go back to it (opened from a link): the storm, the chapter's move, or the list. */
function parent(): Mode {
  const m = mode.peek();
  if (m.name === 'analysis' && m.back) return m.back;
  if (m.name === 'analysis' && m.from) return { name: 'chapter', sid: m.from.sid, cid: m.from.cid, at: m.from.at };
  return { name: 'list' };
}
const back = () => goBack(parent());

/** The page the board goes back to, named on its button. */
export function backTo(m: BackMode): string {
  switch (m.name) {
    case 'storm':
    case 'checklistStorm':
      return 'Back to the storm';
    case 'train':
    case 'learn':
    case 'checklistTrain':
    case 'checklistTwins':
    case 'checklistMissed':
    case 'show':
    case 'difficult':
    case 'practice':
      return 'Back to training';
    case 'play':
      return 'Back to the quiz';
    case 'read':
      return 'Back to the line';
    case 'games':
      return m.id ? 'Back to the game' : 'Back to the games';
    case 'gamesReview':
    case 'checklistMistakes':
      return 'Back to the game cards';
    case 'ideas':
    case 'checklistIdeas':
      return 'Back to the idea cards';
    case 'playOn':
      return 'Back to the game';
    case 'history':
      return 'Back to the review';
    case 'checklist':
      return 'Back to the checklist';
    case 'chapter':
      return 'Back to the study';
    default:
      return 'Back';
  }
}

/**
 * The opening's name under the board (§5.181): the last named position on the line shown, from
 * the bundled list, whatever the move order. Nothing where the line has no name.
 */
export function AnalysisOpening() {
  const c = chapter.value;
  const line = at.value;
  const book = openingBook.value;
  useEffect(loadOpenings, []);
  const named = useMemo(() => (c && book ? openingOfLine(book, startPosition(c), line) : undefined), [c, book, line]);
  if (!named) return null;
  return (
    <p class="opening-name muted" data-testid="opening-name">
      {openingLabel(named.opening)}
    </p>
  );
}

/** The FEN to start from, under the board: a long line of text has no place in the head. The position shown's is copied from the ☰ menu (§5.87), as on a study. */
export function AnalysisFen() {
  const c = chapter.value;
  const [fen, setFen] = useState('');
  const start = c ? positionAt(c, []) : undefined;
  return (
    <form
      class="fen-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (fen.trim() && openScratch(fen.trim())) setFen('');
      }}
    >
      <input aria-label="FEN" placeholder={start ? makeFen(start.toSetup()) : 'Paste a FEN'} value={fen} onInput={(e) => setFen(e.currentTarget.value)} />
      <button type="submit" class="secondary" disabled={!fen.trim()}>
        Set up
      </button>
      <button type="button" class="secondary" title="A new board from the start position" onClick={() => openScratch('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')}>
        New
      </button>
    </form>
  );
}

export function AnalysisHead() {
  const c = chapter.value;
  const [adding, setAdding] = useState(false);
  // Opened by a comment line's "Sequence…" (§5.201): its dialog at once.
  const [saving, setSaving] = useState(() => sequenceAsked.peek());
  useEffect(() => {
    sequenceAsked.value = false;
  }, []);
  const m = mode.value;
  const seq = m.name === 'analysis' ? m.seq : undefined;
  const link = m.name === 'analysis' ? m.checklist : undefined;
  const line = at.value;
  return (
    <div class="chapter-head analysis-head">
      <Back parent={parent()} />
      <div class="titles">
        <span class="study-title">Analysis board</span>
      </div>
      {m.name === 'analysis' && m.back && (
        <button type="button" class="primary storm-back" title={`${backTo(m.back)}, where you left it`} onClick={back}>
          ← {backTo(m.back)}
        </button>
      )}
      <button type="button" disabled={!line.length} title={line.length ? 'Add the line to the move shown to a chapter' : 'Play a move first'} onClick={() => setAdding(true)}>
        Add to a chapter…
      </button>
      <button
        type="button"
        class="secondary"
        disabled={!c}
        title="Play the game on from the move shown against the database, Maia and Stockfish, as the side the board is seen from"
        onClick={() => {
          const pos = c && positionAt(c, line);
          if (pos && c) {
            const fen = makeFen(pos.toSetup());
            rememberLead(fen, beforeOf(positionsTo(c, line)));
            open({ name: 'playOn', fen, side: side.peek() });
          }
        }}
      >
        Practise
      </button>
      <button type="button" class="secondary" disabled={!c?.root.children.length} title={c?.root.children.length ? 'Save the lines on the board as a drill: the main line first, each branch another line' : 'Play the sequence on the board first'} onClick={() => setSaving(true)}>
        Save as a sequence…
      </button>
      {adding && c && <AddDialog targets={targetsFor(c)} sans={line} onClose={() => setAdding(false)} />}
      {saving && c && <SequenceDialog chapter={c} seq={seq} {...(link ? { checklist: link } : {})} onClose={() => setSaving(false)} />}
    </div>
  );
}

function AddDialog(props: { targets: Target[]; sans: readonly string[]; onClose(): void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | undefined>(undefined);
  const [pick, setPick] = useState(0);
  useEffect(() => {
    if (!ref.current!.open) ref.current!.showModal();
  }, []);
  const add = async () => {
    const t = props.targets[pick];
    if (!t) return;
    const r = await addToChapter(t, props.sans);
    if (!r.ok) return setError(r.error);
    feedback.value = undefined;
    props.onClose();
    open({ name: 'chapter', sid: t.sid, cid: t.cid, at: r.path });
  };
  return (
    <dialog ref={ref} class="study-dialog" aria-labelledby="dialog-add-line" onCancel={(e) => (e.preventDefault(), props.onClose())}>
      <form class="form" method="dialog" noValidate onSubmit={(e) => (e.preventDefault(), void add())}>
        <h2 id="dialog-add-line">Add to a chapter</h2>
        <p>
          <strong>{props.sans.join(' ')}</strong>, from the board’s start.
        </p>
        {props.targets.length === 0 ? (
          <p class="muted">No chapter reaches the board’s start position. Open the board from a chapter’s move (its menu: Analyse from here) to add lines to it.</p>
        ) : (
          <fieldset>
            <legend>Into</legend>
            {props.targets.map((t, i) => (
              <label key={`${t.sid}/${t.cid}`} class="check">
                <input type="radio" name="target" checked={pick === i} onChange={() => setPick(i)} /> {t.label}
              </label>
            ))}
          </fieldset>
        )}
        {error && (
          <p class="warn" role="alert">
            {error}
          </p>
        )}
        <div class="dialog-buttons">
          <span class="spacer" />
          <button type="button" class="secondary" onClick={props.onClose}>
            Cancel
          </button>
          <button type="submit" class="primary" disabled={!props.targets.length}>
            Add
          </button>
        </div>
      </form>
    </dialog>
  );
}

/** Saves the board's lines as a sequence (§5.56), once Stockfish has checked them. */
function SequenceDialog(props: { chapter: Chapter; seq: string | undefined; checklist?: { leaf: string; preset?: string }; onClose(): void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [result, setResult] = useState<CheckResult | undefined>(undefined);
  const [progress, setProgress] = useState<[number, number]>([0, 0]);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (!ref.current!.open) ref.current!.showModal();
    let live = true;
    void checkSequence(props.chapter, (d, of) => live && setProgress([d, of])).then((r) => live && setResult(r));
    return () => {
      live = false;
    };
  }, []);
  const source = sourceMistake(props.seq);
  // The sequence takes the mistake's priority (§5.171): it stands for that card.
  const [rank, setRank] = useState<CardRank>(() => (source ? cardRank(gameCard(source.pid)) : 'normal'));
  const check = result?.ok ? result.check : undefined;
  const show = (path: readonly string[]) => {
    goTo(path);
    props.onClose();
  };
  const userMoves = check ? check.lines[0]!.filter((mv) => mv.user).length : 0;
  return (
    <dialog ref={ref} class="study-dialog" aria-labelledby="dialog-sequence" data-testid="sequence-dialog" onCancel={(e) => (e.preventDefault(), props.onClose())}>
      <form
        class="form"
        method="dialog"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (check) void saveSequence(check, props.seq, rank, props.checklist).then((card) => card && setSaved(true));
        }}
      >
        <h2 id="dialog-sequence">Save as a sequence</h2>
        {!result && (
          <p class="muted" role="status">
            Stockfish is checking the lines{progress[1] ? `: position ${progress[0] + 1} of ${progress[1]}` : ''}…
          </p>
        )}
        {result && !result.ok && <p class="warn">{result.error}</p>}
        {check && !saved && (
          <>
            <p>
              <strong data-testid="sequence-main">{check.lines[0]!.map((mv) => mv.san).join(' ')}</strong>
            </p>
            <p>
              {userMoves} move{userMoves === 1 ? '' : 's'} to find{check.lines.length > 1 ? ` · ${check.lines.length - 1} other line${check.lines.length > 2 ? 's' : ''}` : ''}
            </p>
            {check.warnings.length > 0 && (
              <ul class="warn" data-testid="sequence-warnings">
                {check.warnings.map((w, i) => (
                  <li key={i}>
                    <button type="button" class="link" title="Show it on the board" onClick={() => show(w.path)}>
                      {w.text}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {check.unverified.length > 0 && <p class="muted">Not checked: {check.unverified.map((u) => u.text).join(', ')}</p>}
            {check.duplicate && <p class="warn">This sequence is already saved.</p>}
            {source && <p class="muted">Saving takes the mistake ({source.san}) out of the game cards: the sequence stands for it.</p>}
            <p>
              <RankSelect value={rank} onPick={setRank} />
            </p>
          </>
        )}
        {saved && (
          <p role="status" data-testid="sequence-saved">
            Saved: the sequence is in your game cards.
          </p>
        )}
        <div class="dialog-buttons">
          <span class="spacer" />
          {saved ? (
            <>
              <button type="button" class="secondary" onClick={props.onClose}>
                Close
              </button>
              <a class="button" href="#/games">
                {props.seq ? 'Back to the games' : 'To the games'}
              </a>
            </>
          ) : (
            <>
              <button type="button" class="secondary" onClick={props.onClose}>
                Cancel
              </button>
              <button type="submit" class="primary" disabled={!check || check.duplicate}>
                {check?.warnings.length ? 'Save anyway' : 'Save'}
              </button>
            </>
          )}
        </div>
      </form>
    </dialog>
  );
}
