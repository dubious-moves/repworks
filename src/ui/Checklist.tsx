// The variation checklist (PLAN.md §5.62, §5.130): every repertoire study's lines that matter most,
// each side of a study a block of its own, folded, with its progress (the most recently drilled
// first); unfolded, its lines, each with its opening name, its moves, its share, its end on a small
// board at the right (a move hovered or tapped: its position) and its three difficulties (Easy,
// Medium, Hard: the opponent's strength), checked off by a win, the last five attempts' score on
// each chip; a line taken out (✕) is replaced from the reserve. One line is selected at a time
// (§5.340), and only it shows what else it has: its lessons, repertoire lines, idea cards, storm
// and the rest. The drill: the line's lead-up played from the start
// (your moves asked, the opponent's played; a move off your prep is refused), then a game from its
// end against the level's opponent, won by mate or Claim victory. Lines added by hand (§5.142, from
// the study's ☰ menu or a line's ⋯ in the line list) follow the made list's, marked "added", and
// stay when the list is made again; their ✕ takes them off. A line's "Leave out moves" (§5.285)
// keeps the opponent's moves it never meets below its end; Reorder puts the lines in an order of
// the owner's own.
import { signal, useComputed } from '@preact/signals';
import { Fragment, type ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { makeSanAndPlay } from 'chessops/san';
import { parseSquare } from 'chessops/util';
import type { Key } from '@lichess-org/chessground/types';
import { analyseFrom, entryKey, open } from '../app/mode.ts';
import { chapterNameAt, checklistMaia, checklistViews, dismissFailed, excludeLine, failedLines, generating, leaveOutProblem, makeChecklist, MAIA_MAX, MAIA_MIN, restoreExcluded, saveOrder, setChecklistMaia, setLeaveOut, stopChecklist, touch, unpickLine, type ChecklistView } from '../app/checklist.ts';
import { openingNameOf } from '../app/games.ts';
import { lichessToken } from '../app/lichess.ts';
import { leavePractice, parkPractice, practice, practiceMove, premoveUci, startPractice, takeUpPractice } from '../app/practice.ts';
import { practiceResults } from '../app/repertoireCheck.ts';
import { ideaProgressOf, lessonsOfLine, startIdeaCards } from '../app/ideas.ts';
import { BranchLessons } from './Lessons.tsx';
import { branchNotesOf, branchPositionsOf, branchProgressOf, branchReplies, lastTestOf, leaveOutAt, trainData, twinsOf, type BranchNote } from '../app/train.ts';
import { leaveOutKeys, leaveOutText, leaveOutWords, leftOut, nextNumber } from '../core/games/leaveOut.ts';
import { completedPresets, linesOf, PRESET_ORDER, PRESETS, presetOpen, presetStats, RANK_SPEEDS, type ChecklistGap, type Preset, type ShownLine } from '../core/games/checklist.ts';
import type { Color } from '../core/games/record.ts';
import { parseUciMove } from '../core/chess/uci.ts';
import { keyFen, positionKeyOf } from '../core/chess/positionKey.ts';
import { checklistCard } from '../core/progress/cards.ts';
import { ROUND_POSITIONS } from '../core/train/twins.ts';
import { numberedSan, type FailedLine } from '../core/games/failedLines.ts';
import { positionOf } from '../core/storm/walk.ts';
import type { BoardProps } from './Board.tsx';
import { MiniBoard } from './CommentOffer.tsx';
import { ClockChooser, MoveBoard, PracticeBoard } from './Practice.tsx';
import { BoardNote } from './BoardLink.tsx';
import { winRateColor } from './RepertoireCheck.tsx';
import { forgetFinished, knownShare, percent } from '../app/finalTest.ts';
import { passes } from '../core/train/finalTest.ts';
import { statusOf } from '../core/train/queue.ts';
import { isoDay } from './day.ts';
import { Back, Stuck } from './Back.tsx';
import { BranchStorm } from './ChecklistStorm.tsx';
import { checklistCards, checklistMistakesNow } from '../app/games.ts';
import { leafKeyOfLine } from '../core/games/checklistMistakes.ts';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** The lead-up left for the analysis board: its entry and the move it was at. */
let leadLeft: { entry: string; k: number } | undefined;

/** "1. e4 e5 2. Nf3 Nc6", from the start. */
function lineText(sans: readonly string[]): string {
  return sans.map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${s}` : s)).join(' ');
}

/* ------------------------------------------------------------------ the page */

const OPEN_KEY = 'repworks-checklist-open';
/** The blocks unfolded, kept for this tab. */
const unfolded = signal<Set<string>>(
  (() => {
    try {
      return new Set(JSON.parse(sessionStorage.getItem(OPEN_KEY) ?? '[]') as string[]);
    } catch {
      return new Set<string>();
    }
  })(),
);
function setUnfolded(k: string, on: boolean): void {
  const next = new Set(unfolded.peek());
  if (on) next.add(k);
  else next.delete(k);
  unfolded.value = next;
  try {
    sessionStorage.setItem(OPEN_KEY, JSON.stringify([...next]));
  } catch {
    // this page only
  }
}

const FOLDS_KEY = 'repworks-checklist-lessons';
/** The lines whose lessons he opened (true) or closed (false) himself, kept for this tab (§5.328). Read as a line is drawn, so no signal. */
const lessonFolds = new Map<string, boolean>(
  (() => {
    try {
      return JSON.parse(sessionStorage.getItem(FOLDS_KEY) ?? '[]') as [string, boolean][];
    } catch {
      return [];
    }
  })(),
);
function keepLessonFold(k: string, on: boolean): void {
  lessonFolds.set(k, on);
  try {
    sessionStorage.setItem(FOLDS_KEY, JSON.stringify([...lessonFolds]));
  } catch {
    // this page only
  }
}

const SELECTED_KEY = 'repworks-checklist-selected';
/** The line selected (§5.340), as `lineId` has it: its options show, no other line's do. One on the page, kept for this tab. */
const selected = signal<string | undefined>(
  (() => {
    try {
      return sessionStorage.getItem(SELECTED_KEY) ?? undefined;
    } catch {
      return undefined;
    }
  })(),
);
function select(id: string | undefined): void {
  selected.value = id;
  try {
    if (id) sessionStorage.setItem(SELECTED_KEY, id);
    else sessionStorage.removeItem(SELECTED_KEY);
  } catch {
    // this page only
  }
}
/** A checklist line by its block and its moves. */
const lineId = (sid: string, side: Color, lineUci: readonly string[]): string => `${sid}|${side}|${lineUci.join(' ')}`;

/** The line whose small board shows a move and not its end: its id, and the move (its index in the line). */
const previewed = signal<{ id: string; ply: number } | undefined>(undefined);

/** The line the page was opened at (§5.320), until the page is left: its lessons stand open. */
const openedAt = signal<string | undefined>(undefined);

/**
 * The line last tapped on this page and how far down the screen it stood: coming back from what it opened (a
 * lesson, its cards, a game) finds it there again (§5.326). By the line, not the page's scroll: a lesson watched
 * or a fold closed since changes the page's length above it.
 */
let leftAt: { entry: string; line: string; top: number } | undefined;

/** `#/checklist`: every study's checklist; `sid` (and `side`) unfolded on arrival, at `line` when given. */
export function ChecklistScreen(props: { sid?: string; side?: Color; line?: string[] }) {
  const views = checklistViews.value;
  const at = props.line?.join(' ');
  useEffect(() => {
    // Back at the page he left: its line where it was.
    const kept = leftAt?.entry === entryKey() ? leftAt : undefined;
    const back = () => {
      const line = kept && document.querySelector(`.checklist-block [data-place="${kept.line}"]`);
      if (line) scrollBy(0, line.getBoundingClientRect().top - kept.top);
      return !!line;
    };
    if (!props.sid) return void requestAnimationFrame(back);
    const v = views.filter((x) => x.sid === props.sid && (!props.side || x.color === props.side));
    for (const x of v) setUnfolded(`${x.sid}|${x.color}`, true);
    openedAt.value = props.side && props.line && lineId(props.sid, props.side, props.line);
    // The line it is opened at is the one selected; back at the page he left, the one he had selected stays.
    if (openedAt.value && !kept) select(openedAt.value);
    requestAnimationFrame(() => {
      if (back()) return;
      const line = at && document.querySelector(`[data-study="${props.sid}"][data-side="${props.side}"] [data-line="${at}"]`);
      if (line) line.scrollIntoView({ block: 'start' });
      else document.querySelector(`[data-study="${props.sid}"]`)?.scrollIntoView({ block: 'nearest' });
    });
    return () => {
      openedAt.value = undefined;
    };
  }, [props.sid, props.side, at, views.length > 0]);
  // A tap anywhere but a line's move ends the preview (a phone has no hover to leave).
  useEffect(() => {
    const off = (e: Event) => {
      if (!(e.target as Element | null)?.closest?.('.checklist-move')) previewed.value = undefined;
    };
    document.addEventListener('click', off);
    return () => {
      document.removeEventListener('click', off);
      previewed.value = undefined;
    };
  }, []);
  return (
    <div
      class="games checklists"
      onClickCapture={(e) => {
        const line = (e.target as Element).closest<HTMLElement>('[data-place]');
        if (line) leftAt = { entry: entryKey(), line: line.dataset['place']!, top: line.getBoundingClientRect().top };
      }}
    >
      <div class="chapter-head">
        <Back parent={{ name: 'list' }} />
        <div class="titles">
          <span class="study-title">Variation checklist</span>
        </div>
      </div>
      <p class="muted">Each study’s most likely lines, by the explorer’s games at 1600–2500. Win a line at Easy, then Medium, then Hard, to check it off.</p>
      <p class="muted">Add a line of your own from a study’s ☰ menu (the line to the move shown) or a line’s ⋯ in the line list: it stays when the list is made again.</p>
      {!lichessToken() && <p class="muted">The explorer needs the Lichess login: without it every line is weighted the same.</p>}
      <MaiaSettings />
      {!trainData.value ? (
        <p class="muted">Reading the repertoire…</p>
      ) : views.length === 0 ? (
        <p class="muted">No repertoire study yet.</p>
      ) : (
        views.map((v) => <StudyBlock key={`${v.sid}|${v.color}`} view={v} />)
      )}
    </div>
  );
}

function MaiaSettings() {
  const maia = checklistMaia.value;
  return (
    <div class="games-filters checklist-maia" role="group" aria-label="Opponent strength">
      <span class="muted">Maia’s rating:</span>
      {PRESET_ORDER.map((p) => (
        <label key={p}>
          {PRESETS[p].label}{' '}
          <input type="number" min={MAIA_MIN} max={MAIA_MAX} step={25} value={maia[p]} onChange={(e) => setChecklistMaia(p, Number((e.target as HTMLInputElement).value))} />
        </label>
      ))}
    </div>
  );
}

function StudyBlock(props: { view: ChecklistView }) {
  const v = props.view;
  const k = `${v.sid}|${v.color}`;
  const gen = generating.value;
  const mine = gen?.sid === v.sid && gen.color === v.color;
  const isOpen = mine || unfolded.value.has(k);
  const pct = v.progress && v.progress.total ? Math.round((v.progress.done / v.progress.total) * 100) : v.progress ? 0 : undefined;
  return (
    <section class="card checklist-block" data-testid="checklist-study" data-study={v.sid} data-side={v.color}>
      <button type="button" class="checklist-head" aria-expanded={isOpen} onClick={() => setUnfolded(k, !isOpen)}>
        <span class="checklist-fold" aria-hidden="true">
          {isOpen ? '▾' : '▸'}
        </span>
        <span class="checklist-study">
          {v.name} <span class="muted">({v.color})</span>
        </span>
        {pct === undefined ? (
          <span class="muted">not made</span>
        ) : (
          <span class="checklist-progress" title={`${v.progress!.done}/${v.progress!.total} wins: every line at Easy, Medium and Hard is 100%`} data-testid="checklist-progress">
            <span class="checklist-bar">
              <span style={{ width: `${pct}%`, background: winRateColor(pct / 100) }} />
            </span>
            {pct}%
          </span>
        )}
      </button>
      {isOpen && <StudyBody view={v} />}
    </section>
  );
}

function StudyBody(props: { view: ChecklistView }) {
  const v = props.view;
  const list = v.list;
  const [ply, setPly] = useState(list?.ply ?? 10);
  const [count, setCount] = useState(list?.count ?? 10);
  const gen = generating.value;
  const mine = gen?.sid === v.sid && gen.color === v.color;
  const results = practiceResults.value;
  // The idea cards are read with the list, so a line selected has its own at once.
  useEffect(() => startIdeaCards(), []);
  // Reordering (§5.285): the lines moved here, saved as one `order` event.
  const [draft, setDraft] = useState<ShownLine[] | undefined>(undefined);
  const move = (i: number, by: number) => {
    if (!draft || i + by < 0 || i + by >= draft.length) return;
    const next = draft.slice();
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    setDraft(next);
  };
  return (
    <div class="checklist-body">
      <StudyTest view={v} />
      <div class="games-filters">
        <label>
          Lines{' '}
          <input type="number" min={1} max={50} value={count} onChange={(e) => setCount(Math.max(1, Math.min(50, Number((e.target as HTMLInputElement).value) || 10)))} />
        </label>
        <label>
          Plies{' '}
          <select value={ply} onChange={(e) => setPly(Number((e.target as HTMLSelectElement).value))}>
            {[0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20].map((p) => (
              <option key={p} value={p}>
                {p === 0 ? 'full' : p}
              </option>
            ))}
          </select>
        </label>
        <button type="button" disabled={!!gen} onClick={() => void makeChecklist(v.sid, v.color, ply, count)}>
          {mine ? `Asking the explorer… ${gen.calls}` : list ? 'Make again' : 'Make'}
        </button>
        {mine && (
          <button type="button" class="secondary" onClick={stopChecklist}>
            Stop
          </button>
        )}
      </div>
      {list && (
        <p class="muted">
          {v.lines.length} line{v.lines.length === 1 ? '' : 's'}
          {v.picked.length ? ` (${v.picked.length} added by you)` : ''}, made {isoDay(list.made)}
          {list.calls !== undefined ? ` (${list.calls} positions asked${list.cut ? ', cut short' : ''})` : ''}.
        </p>
      )}
      {!list && v.picked.length > 0 && (
        <p class="muted">
          {v.picked.length} line{v.picked.length === 1 ? '' : 's'} added by you; Make adds the most likely lines to {v.picked.length === 1 ? 'it' : 'them'}.
        </p>
      )}
      {v.lines.length > 1 && !draft && (
        <p class="actions">
          <button type="button" class="link" data-testid="checklist-reorder" title="Put the lines in an order of your own: synced, and kept when the list is made again" onClick={() => setDraft(v.lines.slice())}>
            Reorder
          </button>
          {v.ordered && <span class="muted">In your order.</span>}
        </p>
      )}
      {draft ? (
        <>
          <ol class="checklist-lines checklist-reorder" data-testid="checklist-reorder-list">
            {draft.map((l, i) => (
              <li key={l.v.leafKey} data-testid="checklist-reorder-line">
                <span class="checklist-reorder-text">
                  {(openingNameOf(l.v.leafFen) || chapterNameAt(v.sid, l.v.leafKey)) && <strong class="checklist-name">{openingNameOf(l.v.leafFen) || chapterNameAt(v.sid, l.v.leafKey)}</strong>} <span class="muted">{lineText(l.v.lineSan)}</span>
                </span>
                <span class="checklist-reorder-moves">
                  <button type="button" class="secondary" aria-label="Move up" title="Move up" disabled={i === 0} onClick={() => move(i, -1)}>
                    ↑
                  </button>
                  <button type="button" class="secondary" aria-label="Move down" title="Move down" disabled={i === draft.length - 1} onClick={() => move(i, 1)}>
                    ↓
                  </button>
                </span>
              </li>
            ))}
          </ol>
          <div class="actions">
            <button
              type="button"
              data-testid="checklist-reorder-save"
              onClick={() => {
                saveOrder(v, draft);
                setDraft(undefined);
              }}
            >
              Save order
            </button>
            <button type="button" class="secondary" onClick={() => setDraft(undefined)}>
              Cancel
            </button>
            {v.ordered && (
              <button
                type="button"
                class="link"
                title="Back to the list’s own order: the made list’s lines, then those added by hand"
                onClick={() => {
                  saveOrder(v, []);
                  setDraft(undefined);
                }}
              >
                Reset order
              </button>
            )}
          </div>
        </>
      ) : (
        v.lines.length > 0 && (
          <ol class="checklist-lines">
            {v.lines.map((l, i) => (
              <Line key={l.v.leafKey} n={i + 1} line={l} view={v} results={results.filter((r) => r.key === l.v.leafKey)} />
            ))}
          </ol>
        )
      )}
      {v.paused > 0 && (
        <p class="muted" data-testid="checklist-paused">
          {v.paused} paused line{v.paused === 1 ? '' : 's'} hidden: unpause {v.paused === 1 ? 'it' : 'them'} to bring {v.paused === 1 ? 'it' : 'them'} back.
        </p>
      )}
      {list && (
        <>
          <Excluded view={v} />
          {list.gaps.length > 0 && (
            <details>
              <summary>Replies the study doesn’t cover ({list.gaps.length})</summary>
              <ul class="repcheck-list">
                {list.gaps.map((g) => (
                  <GapRow key={g.lineUci.join(' ')} gap={g} view={v} />
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </div>
  );
}

/** The lines of this list taken out, and Restore all: back in their places at once (the list keeps them). */
function Excluded(props: { view: ChecklistView }) {
  const n = props.view.excluded.length;
  if (!n) return null;
  return (
    <p class="muted">
      {n} line{n === 1 ? '' : 's'} taken out.{' '}
      <button type="button" class="link" onClick={() => restoreExcluded(props.view.excluded)}>
        Restore all
      </button>
    </p>
  );
}

/** The move of this line shown on its small board (its index), or none: its end. Read so, a move hovered draws its own line alone again. */
const useShownPly = (id: string) => useComputed(() => (previewed.value?.id === id ? previewed.value.ply : undefined)).value;

/** A line's moves, each shown on its small board while hovered, or once tapped. */
function Moves(props: { id: string; lineSan: readonly string[] }) {
  const p = useShownPly(props.id);
  return (
    <span class="checklist-moves" onMouseLeave={() => previewed.peek()?.id === props.id && (previewed.value = undefined)}>
      {props.lineSan.map((san, i) => (
        <Fragment key={i}>
          <span class="checklist-move-n">
            {i % 2 === 0 && <span class="muted">{i / 2 + 1}. </span>}
            <span
              class={`checklist-move${p === i ? ' shown' : ''}`}
              data-ply={i}
              onMouseEnter={() => (previewed.value = { id: props.id, ply: i })}
              onClick={() => (previewed.value = { id: props.id, ply: i })}
            >
              {san}
            </span>
          </span>{' '}
        </Fragment>
      ))}
    </span>
  );
}

/**
 * The position a line ends in on a small board (§5.340), or the one after the move hovered or tapped; `popup`: only
 * that one, over what follows the moves (an uncovered reply's row has no board of its own).
 */
function LineBoard(props: { id: string; lineUci: readonly string[]; color: Color; popup?: boolean }) {
  const positions = useMemo(() => {
    const pos = positionOf(START)!;
    const out: Position[] = [];
    for (const uci of props.lineUci) {
      const m = parseUciMove(pos, uci);
      if (!m) break;
      pos.play(m);
      out.push(pos.clone());
    }
    return out;
  }, [props.lineUci.join(' ')]);
  const p = useShownPly(props.id) ?? (props.popup ? -1 : positions.length - 1);
  const shown = positions[p];
  if (!shown) return null;
  return (
    <div class={`checklist-preview${props.popup ? ' popup' : ''}`} data-testid="checklist-preview" data-fen={makeFen(shown.toSetup())}>
      <MiniBoard position={shown} orientation={props.color} lastMove={squares(props.lineUci[p]!)} />
    </div>
  );
}

function squares(uci: string): [Key, Key] | undefined {
  return parseSquare(uci.slice(0, 2)) === undefined || parseSquare(uci.slice(2, 4)) === undefined ? undefined : [uci.slice(0, 2) as Key, uci.slice(2, 4) as Key];
}

/** The element's page scrolled so that it stands where it stood, once what `change` does is drawn. */
function heldInPlace(el: Element, change: () => void): void {
  const top = el.getBoundingClientRect().top;
  change();
  requestAnimationFrame(() => scrollBy(0, el.getBoundingClientRect().top - top));
}

function Line(props: { n: number; line: ShownLine; view: ChecklistView; results: { res: string; preset?: string }[] }) {
  const { v, gone, added } = props.line;
  const view = props.view;
  const done = completedPresets(props.results);
  const stats = presetStats(props.results);
  const name = openingNameOf(v.leafFen) || chapterNameAt(view.sid, v.leafKey);
  const place = `${view.sid}|${view.color}|${v.leafKey}`;
  const id = lineId(view.sid, view.color, v.lineUci);
  const isSelected = useComputed(() => selected.value === id).value && !gone;
  const li = useRef<HTMLLIElement>(null);
  // A click on its name or its board selects the line, or closes it; one on its moves, which shows them on the board, never closes it.
  const pick = (e: Event) => {
    const onMove = !!(e.target as Element).closest('.checklist-moves');
    if (gone || (isSelected && onMove)) return;
    // The line selected before closes, maybe above this one: this one stays under the pointer.
    heldInPlace(li.current!, () => select(isSelected ? undefined : id));
  };
  const head = (
    <>
      <span class="muted">{props.n}.</span> {name && <strong class="checklist-name">{name}</strong>} {added !== 'only' && <span class="muted">{(v.cumProb * 100).toFixed(1)}%</span>}{' '}
      {added && (
        <span class="checklist-added" data-testid="checklist-added" title="Added by you: it stays when the list is made again">
          added
        </span>
      )}{' '}
      {props.line.paused && (
        <span class="muted" data-testid="checklist-line-paused" title="Its lines are paused in training (the line list's ⋯ unpauses them); the checklist drills it all the same">
          paused in training
        </span>
      )}
    </>
  );
  return (
    <li ref={li} data-testid="checklist-line" data-line={v.lineUci.join(' ')} data-place={place} class={`checklist-item${gone ? ' gone' : isSelected ? ' selected' : ''}`}>
      <div class="checklist-item-text" onClick={pick}>
        {gone ? (
          <div class="checklist-line-head">{head}</div>
        ) : (
          <button type="button" class="checklist-line-head" aria-expanded={isSelected} title={isSelected ? 'Close it' : 'Its lessons, repertoire lines, idea cards, storm and saved mistakes'}>
            {head}
            <span class="checklist-fold" aria-hidden="true">
              {isSelected ? '▾' : '▸'}
            </span>
          </button>
        )}
        <div class="checklist-line">{gone ? <s>{lineText(v.lineSan)}</s> : <Moves id={id} lineSan={v.lineSan} />}</div>
        {!gone && (view.leaveOut.get(v.leafKey)?.length ?? 0) > 0 && (
          <p class="muted checklist-leaveout-note" data-testid="checklist-leaveout">
            {view.color === 'white' ? 'Black' : 'White'} never plays {view.leaveOut.get(v.leafKey)!.map((m) => leaveOutText(m, view.color)).join(', ')} below its end
          </p>
        )}
      </div>
      {gone ? (
        added ? (
          <p class="muted">
            No longer in the study ·{' '}
            <button type="button" class="link" onClick={() => unpickLine(view, props.line)}>
              Take it out
            </button>
          </p>
        ) : (
          <p class="muted">No longer in the study · Make again</p>
        )
      ) : (
        <>
          <div class="checklist-item-board" onClick={pick}>
            <LineBoard id={id} lineUci={v.lineUci} color={view.color} />
          </div>
          <div class="checklist-item-levels">
            <div class="actions">
              {PRESET_ORDER.map((p) => {
                const st = stats[p];
                const isOpen = presetOpen(p, done);
                return (
                  <button
                    key={p}
                    type="button"
                    class={`preset-chip${done.has(p) ? ' done' : ''}`}
                    disabled={!isOpen}
                    style={st.n ? { background: winRateColor(st.rate), color: '#fff' } : undefined}
                    title={st.n ? `${st.wins}/${st.n} of the last ${st.n}` : isOpen ? 'Not tried yet' : `Win ${PRESETS[PRESET_ORDER[PRESET_ORDER.indexOf(p) - 1]!].label} first`}
                    onClick={() => {
                      touch(view.sid, view.color);
                      open({ name: 'checklist', sid: view.sid, side: view.color, line: v.lineUci, preset: p });
                    }}
                  >
                    {done.has(p) ? '✓ ' : ''}
                    {PRESETS[p].label}
                    {st.n ? ` ${st.wins}/${st.n}` : ''}
                  </button>
                );
              })}
              <TestButton view={view} line={props.line} />
              <button
                type="button"
                class="link"
                aria-label="Take this line out"
                title={added ? 'Take this line out of the checklist' : 'Take this line out: the next line takes its place'}
                onClick={() => {
                  if (added) {
                    if (confirm(`Take this line out of the checklist?\n\n${lineText(v.lineSan)}\n\nYou added it; add it again from the study.`)) unpickLine(view, props.line);
                  } else if (confirm(`Take this line out?\n\n${lineText(v.lineSan)}\n\nThe next line takes its place.`)) excludeLine(v);
                }}
              >
                ✕
              </button>
            </div>
            <LastTest of={{ sid: view.sid, side: view.color, line: v.lineUci }} />
          </div>
          <LineOptions view={view} line={props.line} shown={isSelected} />
        </>
      )}
    </li>
  );
}

/**
 * What the line selected has beside its difficulties (§5.340): its left-out moves, lessons, repertoire lines, look-alikes,
 * idea cards, storm, saved mistakes and failed lines. Drawn when it is first selected; hidden after that, not taken down,
 * so its folds come back as he left them and a gather of its storm goes on while he looks at another line.
 */
function LineOptions(props: { view: ChecklistView; line: ShownLine; shown: boolean }) {
  const { view, line, shown } = props;
  const drawn = useRef(false);
  drawn.current ||= shown;
  if (!drawn.current) return null;
  return (
    <div class="checklist-options" data-testid="checklist-options" hidden={!shown}>
      <LeaveOut view={view} line={line} />
      <ItemLessons view={view} line={line} />
      <BranchLines view={view} line={line} />
      <LookAlikes view={view} line={line} />
      <BranchIdeas view={view} line={line} />
      <BranchStorm view={view} line={line} />
      <BranchMistakes view={view} line={line} />
      <FailedLines view={view} line={line} />
    </div>
  );
}

/**
 * A line's final test (§5.321), beside its difficulties: open when every line below its end is learned, however
 * few games they give. Green once its last test passed.
 */
function TestButton(props: { view: ChecklistView; line: ShownLine }) {
  const data = trainData.value;
  const view = props.view;
  const lineUci = props.line.v.lineUci;
  const at = lineUci.join(' ');
  const p = useMemo(() => (data ? branchProgressOf(data, { sid: view.sid, side: view.color, line: lineUci }) : undefined), [data, view.sid, view.color, at]);
  const last = useMemo(() => (data ? lastTestOf(data, { sid: view.sid, side: view.color, line: lineUci })?.event : undefined), [data, view.sid, view.color, at]);
  if (!p || p.lines === 0) return null;
  const passed = !!last && passes(last);
  return (
    <button
      type="button"
      class={`preset-chip${passed ? ' done' : ''}`}
      data-testid="checklist-test"
      disabled={p.toLearn > 0}
      style={passed ? { background: winRateColor(1), color: '#fff' } : undefined}
      title={p.toLearn > 0 ? `Learn its ${p.toLearn === 1 ? 'last line' : `${p.toLearn} lines left`} first` : 'Ten short games from move 1: about half of them come into this line, the rest into others you have learned'}
      onClick={() => {
        touch(view.sid, view.color);
        forgetFinished();
        open({ name: 'checklistTest', sid: view.sid, side: view.color, line: [...lineUci] });
      }}
    >
      {passed ? '✓ ' : ''}Test
    </button>
  );
}

/** The last final test's day and score (§5.321); nothing before the first. */
function LastTest(props: { of: { sid: string; side: Color; line?: readonly string[] } }) {
  const data = trainData.value;
  const last = data && lastTestOf(data, props.of);
  if (!last) return null;
  const { g, ok } = last.event;
  return (
    <p class="muted checklist-tested" data-testid="checklist-tested">
      {passes(last.event) ? 'Final test passed' : 'Last final test'} {isoDay(last.t)}: {ok} of {g} without a miss
    </p>
  );
}

/**
 * The head of a study's list (§5.321): how much of what its games ask for is known, and one test over
 * everything learned. Nothing before the first move is learned.
 */
function StudyTest(props: { view: ChecklistView }) {
  const data = trainData.value;
  const { sid, color } = props.view;
  const any = useMemo(() => !!data?.index.lines.some((l) => l.sid === sid && l.cards.some((c) => statusOf(data.states.get(c)) !== 'fresh')), [data, sid]);
  if (!data || !any) return null;
  const share = knownShare(data, { sid, side: color });
  return (
    <div class="checklist-study-test" data-testid="checklist-study-test">
      {share !== undefined && (
        <p data-testid="study-known">
          You know <strong>{percent(share)}</strong> of what you meet in all of {props.view.name}.
        </p>
      )}
      <div class="actions">
        <button
          type="button"
          class="secondary"
          data-testid="checklist-test-all"
          title="Ten short games from move 1 over everything you have learned in this study"
          onClick={() => {
            touch(sid, color);
            forgetFinished();
            open({ name: 'checklistTest', sid, side: color });
          }}
        >
          Test everything learned
        </button>
      </div>
      <LastTest of={{ sid, side: color }} />
    </div>
  );
}

/**
 * A line's left-out moves (§5.285), folded: the opponent's moves it never meets below its end, so
 * it can cover the branches that avoid a transposition into another line. Its practice opponent
 * never plays one while it has another move; its repertoire lines, idea cards and storm leave out
 * the lines through one. With its number (§5.337), a move is left out only as the next one after the
 * end. Added from the moves its lines play there, next or at any point, or typed in SAN; ✕ plays one again.
 */
function LeaveOut(props: { view: ChecklistView; line: ShownLine }) {
  const { view, line } = props;
  const data = trainData.value;
  const lineUci = line.v.lineUci;
  const out = view.leaveOut.get(line.v.leafKey) ?? [];
  const [opened, setOpened] = useState(false);
  const [text, setText] = useState('');
  const [msg, setMsg] = useState<string | undefined>(undefined);
  const replies = useMemo(() => (data && opened ? branchReplies(data, { sid: view.sid, side: view.color, line: lineUci }) : []), [data, opened, view.sid, view.color, lineUci.join(' ')]);
  const keys = leaveOutKeys(out);
  const number = nextNumber(lineUci.length, view.color);
  const opp = view.color === 'white' ? 'Black' : 'White';
  const offers = [
    {
      id: 'next',
      label: 'As its next move:',
      moves: replies.filter((r) => r.next > 0 && !leftOut(keys, r.san, true)).sort((a, b) => b.next - a.next).map((r) => ({ move: number + r.san, lines: r.next })),
    },
    { id: 'offer', label: 'At any point:', moves: replies.filter((r) => !leftOut(keys, r.san, false)).map((r) => ({ move: r.san, lines: r.lines })) },
  ];
  const save = (moves: readonly string[]) => void setLeaveOut(view, line, moves).then(setMsg);
  return (
    <details class="checklist-branch checklist-leaveout" data-testid="checklist-leaveout-fold" onToggle={(e) => setOpened((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>
        <span>Leave out moves</span>{' '}
        <span class="muted" data-testid="checklist-leaveout-summary">
          {out.length ? out.map((m) => leaveOutText(m, view.color)).join(', ') : 'none'}
        </span>
      </summary>
      <p class="muted">
        {opp}’s moves this line never meets, for a branch that another line has or that transposes into one. Its practice opponent plays none of them while it has another move; its repertoire lines, idea cards and storm leave out the lines through one. Bxf4 is any bishop taking on f4, at any point below the end. {leaveOutText(`${number}Bxf4`, view.color)} is the next move alone: the same move later is still met.
      </p>
      {out.length > 0 && (
        <div class="actions">
          {out.map((m) => (
            <button key={m} type="button" class="preset-chip done" data-testid="checklist-leaveout-move" title={`Let ${opp} play ${leaveOutText(m, view.color)} again`} onClick={() => save(out.filter((x) => x !== m))}>
              {leaveOutText(m, view.color)} ✕
            </button>
          ))}
        </div>
      )}
      {offers.map(
        (o) =>
          o.moves.length > 0 && (
            <div key={o.id} class="actions">
              <span class="muted">{o.label}</span>
              {o.moves.slice(0, 16).map((r) => (
                <button key={r.move} type="button" class="preset-chip" data-testid={`checklist-leaveout-${o.id}`} title={`${opp} plays it${o.id === 'next' ? ' next' : ''} in ${r.lines} of this line’s repertoire lines: leave it out`} onClick={() => save([...out, r.move])}>
                  + {leaveOutText(r.move, view.color)} <span class="muted">({r.lines})</span>
                </button>
              ))}
            </div>
          ),
      )}
      <form
        class="actions"
        onSubmit={(e) => {
          e.preventDefault();
          const moves = leaveOutWords(text);
          if (!moves.length) return;
          const problem = leaveOutProblem(view, line, [...out, ...moves]);
          if (problem) return setMsg(problem);
          setText('');
          save([...out, ...moves]);
        }}
      >
        <input type="text" class="checklist-leaveout-input" placeholder="Bxf4" value={text} aria-label={`A move of ${opp}’s to leave out, in SAN`} onInput={(e) => setText((e.target as HTMLInputElement).value)} />
        <button type="submit" class="secondary">
          Leave out
        </button>
      </form>
      {msg && (
        <p class="muted" data-testid="checklist-leaveout-msg">
          {msg}
        </p>
      )}
    </details>
  );
}

/**
 * The review buttons of a checklist fold (§5.275): Learn, Review or Learn and review for what is new or due
 * (none with nothing to do), and **Review all**, everything the fold holds that has been learned, due or not.
 */
function ReviewButtons(props: { id: string; toLearn: number; due: number; learned: number; title: string; go: (all: boolean) => void; children?: ComponentChildren }) {
  const { toLearn, due } = props;
  const work = toLearn + due;
  return (
    <div class="actions">
      {work > 0 && (
        <button type="button" data-testid={`${props.id}-train`} title={props.title} onClick={() => props.go(false)}>
          {toLearn && due ? 'Learn and review' : toLearn ? 'Learn' : 'Review'}
        </button>
      )}
      <button
        type="button"
        class="secondary"
        data-testid={`${props.id}-all`}
        disabled={props.learned === 0}
        title={props.learned === 0 ? 'Nothing is learned yet: Learn comes first' : 'Everything learned here, due or not (what is not due is an early review); its end comes back here'}
        onClick={() => props.go(true)}
      >
        Review all
      </button>
      {props.children}
      {work === 0 && <span class="muted">Nothing due.</span>}
    </div>
  );
}

/**
 * A checklist line's repertoire lines (§5.267), folded: how many of the study's lines through its
 * end are still to learn and due, by chapter when unfolded, and a session that learns and reviews
 * them (its end comes back here).
 */
function BranchLines(props: { view: ChecklistView; line: ShownLine }) {
  const data = trainData.value;
  const view = props.view;
  const lineUci = props.line.v.lineUci;
  const p = useMemo(() => (data ? branchProgressOf(data, { sid: view.sid, side: view.color, line: lineUci }) : undefined), [data, view.sid, view.color, lineUci.join(' ')]);
  const list = view.lines.map((l) => l.v.lineUci.join(' ')).join('|');
  const notes = useMemo(() => (data ? branchNotesOf(data, { sid: view.sid, side: view.color, line: lineUci }, view.lines.map((l) => l.v.lineUci)) : []), [data, view.sid, view.color, lineUci.join(' '), list]);
  if (!data || !p || p.lines === 0) return null;
  const known = knownShare(data, { sid: view.sid, side: view.color, line: lineUci });
  const pct = Math.round((p.learned / p.lines) * 100);
  const chapterName = (sid: string, cid: string) => data?.chapters.get(`${sid}/${cid}`)?.headers.find(([h]) => h === 'ChapterName')?.[1] ?? cid;
  return (
    <details class="checklist-branch" data-testid="checklist-branch">
      <summary>
        <span>Repertoire lines</span>{' '}
        <span class="checklist-progress" title={`${p.learned} of ${p.lines} lines through this line’s end learned`}>
          <span class="checklist-bar">
            <span style={{ width: `${pct}%`, background: winRateColor(pct / 100) }} />
          </span>
          <span data-testid="checklist-branch-count">
            {p.learned}/{p.lines}
          </span>
        </span>{' '}
        <span class="muted" data-testid="checklist-branch-left">
          {p.toLearn ? `${p.toLearn} to learn` : 'all learned'}
          {p.due ? ` · ${p.due} due` : ''}
        </span>
        {known !== undefined && (
          <span class="muted checklist-known" data-testid="checklist-known" title="Of the moves you need below this line’s end, those you know, each counted by how often it comes up in games">
            You know {percent(known)} of what you meet here
          </span>
        )}
      </summary>
      {p.chapters.length > 1 && (
        <ul class="checklist-branch-chapters">
          {p.chapters.map((c) => (
            <li key={c.cid}>
              {chapterName(c.sid, c.cid)}{' '}
              <span class="muted">
                {c.lines - c.toLearn}/{c.lines} learned{c.toLearn ? ` · ${c.toLearn} to learn` : ''}
                {c.due ? ` · ${c.due} due` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
      {notes.length > 0 && <BranchNotes notes={notes} />}
      {p.paused > 0 && (
        <p class="muted">
          {p.paused} paused line{p.paused === 1 ? '' : 's'} left out.
        </p>
      )}
      {p.optional > 0 && (
        <p class="muted" data-testid="checklist-branch-optional">
          {p.optional} alternative line{p.optional === 1 ? '' : 's'} left out of the count: learned by choosing {p.optional === 1 ? 'it' : 'them'} at the choice in training.
        </p>
      )}
      <ReviewButtons
        id="checklist-branch"
        toLearn={p.toLearn}
        due={p.due}
        learned={p.learned}
        title="Every line of the study through this line’s end: the due moves reviewed, the new lines learned; its end comes back here"
        go={(all) => {
          touch(view.sid, view.color);
          open({ name: 'checklistTrain', sid: view.sid, side: view.color, line: [...lineUci], ...(all ? { all: true as const } : {}) });
        }}
      />
    </details>
  );
}

/**
 * A checklist line's look-alikes (§5.322), once its lines are learned: its positions that differ from another he
 * knows by one move of the opponent's and want a different answer, asked one after the other, ten or so at a time.
 */
function LookAlikes(props: { view: ChecklistView; line: ShownLine }) {
  const data = trainData.value;
  const view = props.view;
  const lineUci = props.line.v.lineUci;
  const of = { sid: view.sid, side: view.color, line: lineUci };
  const at = lineUci.join(' ');
  const n = useMemo(() => {
    const p = data && branchProgressOf(data, of);
    return data && p && p.lines > 0 && p.toLearn === 0 ? twinsOf(data, of) : 0;
  }, [data, view.sid, view.color, at]);
  if (!n) return null;
  return (
    <p class="checklist-twins" data-testid="checklist-twins">
      <button
        type="button"
        class="secondary"
        title="Positions that look alike and want different moves, one after the other, what differs circled; nothing is graded"
        onClick={() => {
          touch(view.sid, view.color);
          open({ name: 'checklistTwins', sid: view.sid, side: view.color, line: [...lineUci] });
        }}
      >
        Look-alikes
      </button>{' '}
      <span class="muted">
        {n} positions{n > ROUND_POSITIONS ? `, about ${ROUND_POSITIONS} at a time` : ''}
      </span>
    </p>
  );
}

/**
 * Where a checklist line's lines reached by a note come from (§5.303): per note, its lines and positions,
 * the other checklist line that has them as its own (or their chapter), and where the note leads.
 */
function BranchNotes(props: { notes: BranchNote[] }) {
  const lines = props.notes.reduce((a, n) => a + n.lines + n.paused, 0);
  const positions = props.notes.reduce((a, n) => a + n.positions, 0);
  const s = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  return (
    <div class="checklist-noted" data-testid="checklist-branch-noted">
      <p class="muted" title="Lines another order of moves reaches, followed past a note: the same lines and moves as in their own place, trained once">
        Includes {s(lines, 'line')} ({s(positions, 'position')}) by transposition:
      </p>
      <ul class="checklist-branch-chapters">
        {props.notes.map((n, i) => (
          <li key={i} data-testid="checklist-branch-note">
            {s(n.lines, 'line')}
            {n.paused ? ` (+${n.paused} paused)` : ''}, {s(n.positions, 'position')} from {n.item ? <strong>checklist line {n.item}</strong> : n.chapter}
            <br />
            <span class="muted">
              {n.at} → {n.to}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * A checklist line's lessons (§5.304), first: those whose anchor is a position of its lines (as its idea cards
 * find theirs), and those that name one of its idea cards (§5.311: a card a session linked to the line too).
 * Open while any waits on the line the page was opened at (§5.328, §5.340): the home's link and "Back to the checklist".
 */
function ItemLessons(props: { view: ChecklistView; line: ShownLine }) {
  const { view, line } = props;
  const id = lineId(view.sid, view.color, line.v.lineUci);
  const on = { sid: view.sid, side: view.color, line: line.v.lineUci };
  return <BranchLessons lessons={lessonsOfLine(on)} on={on} current={openedAt.value === id} kept={() => lessonFolds.get(id)} onKeep={(on) => keepLessonFold(id, on)} />;
}

/**
 * A checklist line's idea cards (§5.271), folded: the enrolled idea cards with a position on the
 * lines above, how many are learned, new and due, and a session that learns and reviews them (its
 * end comes back here). Nothing shown when no enrolled card is on those lines.
 */
function BranchIdeas(props: { view: ChecklistView; line: ShownLine }) {
  const view = props.view;
  const lineUci = props.line.v.lineUci;
  const data = trainData.value;
  // The line's positions are found once for the data; the cards are matched on each render (the signals read inside).
  const positions = useMemo(() => (data ? branchPositionsOf(data, { sid: view.sid, side: view.color, line: lineUci }) : undefined), [data, view.sid, view.color, lineUci.join(' ')]);
  const p = positions && ideaProgressOf({ sid: view.sid, side: view.color, line: lineUci }, positions);
  if (!p || p.cards === 0) return null;
  const pct = Math.round((p.learned / p.cards) * 100);
  const go = (all: boolean, show = false) => {
    touch(view.sid, view.color);
    open({ name: 'checklistIdeas', sid: view.sid, side: view.color, line: [...lineUci], ...(all ? { all: true as const } : {}), ...(show ? { show: true as const } : {}) });
  };
  return (
    <details class="checklist-branch checklist-ideas" data-testid="checklist-ideas">
      <summary>
        <span>Idea cards</span>{' '}
        <span class="checklist-progress" title={`${p.learned} of ${p.cards} idea cards with a position on this line’s lines learned`}>
          <span class="checklist-bar">
            <span style={{ width: `${pct}%`, background: winRateColor(pct / 100) }} />
          </span>
          <span data-testid="checklist-ideas-count">
            {p.learned}/{p.cards}
          </span>
        </span>{' '}
        <span class="muted" data-testid="checklist-ideas-left">
          {p.toLearn ? `${p.toLearn} to learn` : 'all learned'}
          {p.due ? ` · ${p.due} due` : ''}
        </span>
      </summary>
      <p class="muted">The idea cards of your decks with a position on this line’s lines, its lead-up included and the lines it reaches by transposition, and those a session linked to one of them.</p>
      <ul class="checklist-branch-chapters" data-testid="checklist-ideas-list">
        {p.onLine.map(({ idea, via, why }) => (
          <li key={idea.card} data-via={via}>
            {idea.name}
            {via === 'link' && (
              <span class="muted" title={why ?? 'Linked to this part of the repertoire by a session'}>
                {' '}
                · linked{why ? `: ${why}` : ''}
              </span>
            )}
          </li>
        ))}
      </ul>
      <ReviewButtons
        id="checklist-ideas"
        toLearn={p.toLearn}
        due={p.due}
        learned={p.learned}
        title="The idea cards with a position on these lines: the due ones reviewed, the new ones learned; its end comes back here"
        go={(all) => go(all)}
      >
        <button
          type="button"
          class="secondary"
          data-testid="checklist-ideas-show"
          title="Think of the move, show the answer, and say whether you knew it, by two keys (2 and 4, or the ring): the due cards and the new ones, or every card as practice when none waits"
          onClick={() => go(p.toLearn + p.due === 0, true)}
        >
          Show and grade
        </button>
      </ReviewButtons>
    </details>
  );
}

/** A saved item's move as the list names it: "4… Na5" (a tactic: where it starts). */
function savedMove(item: { fenBefore: string; kind: string; san?: string }): string {
  const [, turn, , , , full] = item.fenBefore.split(' ');
  const n = parseInt(full ?? '1', 10) || 1;
  const at = `${n}${turn === 'b' ? '…' : '.'}`;
  return item.kind === 'mistake' && item.san ? `${at} ${item.san}` : item.kind === 'mistake' ? `from ${at}` : `tactic from ${at}`;
}

const LEVELS = ['easy', 'medium', 'hard', 'storm'] as const;
/** A level's name on the page: a drill's, or the line's storm (§5.326). */
const levelName = (l: string): string => (l === 'storm' ? 'Storm' : (PRESETS[l as Preset]?.label ?? l));

/**
 * A checklist line's saved mistakes (§5.273), folded: the game cards saved from games drilled for it
 * (Easy, Medium or Hard), how many are learned and due, what they are, and a session over them alone
 * (its end comes back here). Nothing shown until one is saved.
 */
function BranchMistakes(props: { view: ChecklistView; line: ShownLine }) {
  const view = props.view;
  const lineUci = props.line.v.lineUci;
  const leaf = props.line.v.leafKey;
  // The cards are matched on each render: the signals read inside change as a mistake is saved or reviewed.
  const cards = checklistCards(leaf);
  if (cards.length === 0) return null;
  const p = checklistMistakesNow(leaf);
  const pct = Math.round((p.learned / p.cards) * 100);
  return (
    <details class="checklist-branch checklist-mistakes" data-testid="checklist-mistakes">
      <summary>
        <span>Saved mistakes</span>{' '}
        <span class="checklist-progress" title={`${p.learned} of ${p.cards} saved cards from this line’s drills and storm learned`}>
          <span class="checklist-bar">
            <span style={{ width: `${pct}%`, background: winRateColor(pct / 100) }} />
          </span>
          <span data-testid="checklist-mistakes-count">
            {p.learned}/{p.cards}
          </span>
        </span>{' '}
        <span class="muted" data-testid="checklist-mistakes-left">
          {p.toLearn ? `${p.toLearn} to learn` : 'all learned'}
          {p.due ? ` · ${p.due} due` : ''}
        </span>
      </summary>
      <p class="muted" data-testid="checklist-mistakes-levels">
        Saved from this line’s drills and its storm:{' '}
        {LEVELS.filter((l) => p.byPreset[l]).map((l) => `${levelName(l)} ${p.byPreset[l]}`).concat(p.byPreset['other'] ? [`other ${p.byPreset['other']}`] : []).join(' · ')}.
      </p>
      <ul class="checklist-branch-chapters" data-testid="checklist-mistakes-list">
        {cards.map((c) => (
          <li key={c.card}>
            {savedMove(c.item)} <span class="muted">{'preset' in c.item && c.item.preset ? levelName(c.item.preset) : ''}</span>
          </li>
        ))}
      </ul>
      <ReviewButtons
        id="checklist-mistakes"
        toLearn={p.toLearn}
        due={p.due}
        learned={p.learned}
        title="The mistakes saved from this line’s drills and its storm, apart from your other game cards: the due ones, then the new; its end comes back here"
        go={(all) => {
          touch(view.sid, view.color);
          if (leafKeyOfLine(lineUci)) open({ name: 'checklistMistakes', sid: view.sid, side: view.color, line: [...lineUci], ...(all ? { all: true as const } : {}) });
        }}
      />
    </details>
  );
}

/**
 * A checklist line's failed lines (§5.208): drills lost, each with where it was lost, its level
 * and tries; Retry plays its game again (Exact retry) at its level, ✕ takes it out unwon.
 */
function FailedLines(props: { view: ChecklistView; line: ShownLine }) {
  const v = props.line.v;
  const list = failedLines.value.get(v.leafKey);
  if (!list?.length) return null;
  const view = props.view;
  return (
    <div class="checklist-failed" data-testid="checklist-failed">
      <span class="muted">Failed lines ({list.length}): win one by Exact retry to clear it.</span>
      <ul>
        {list.map((f) => {
          const preset = (f.preset in PRESETS ? f.preset : 'easy') as Preset;
          const at = f.at !== undefined ? numberedSan(v.leafFen, f.moves, f.at) : undefined;
          return (
            <li key={f.g} data-testid="checklist-failed-line" data-g={f.g}>
              <span class="checklist-failed-level">{PRESETS[preset].label}</span> {at ? <>lost at <strong>{at}</strong></> : <>lost after {Math.ceil(f.moves.length / 2)} move{Math.ceil(f.moves.length / 2) === 1 ? '' : 's'}</>}
              <span class="muted">
                {' '}
                · {f.tries} {f.tries === 1 ? 'try' : 'tries'} · {isoDay(f.t)}
              </span>{' '}
              <button
                type="button"
                class="link"
                data-testid="checklist-failed-retry"
                title="The lost game again from the line’s end: the opponent repeats its moves until you play a new one"
                onClick={() => {
                  touch(view.sid, view.color);
                  open({ name: 'checklist', sid: view.sid, side: view.color, line: v.lineUci, preset, retry: f.g });
                }}
              >
                Retry
              </button>{' '}
              <button type="button" class="link" aria-label="Take this failed line out" title="Take this failed line out without winning it" onClick={() => confirm('Take this failed line out without winning it?') && dismissFailed(v.leafKey, f.g)}>
                ✕
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Where the study reaches the position a reply is played from: its chapter and move path ([] its start). */
function chapterBefore(sid: string, color: Color, lineUci: readonly string[]): { cid: string; at: string[] } | undefined {
  const data = trainData.peek();
  if (!data) return undefined;
  const side = (cid: string) => data.chapters.get(`${sid}/${cid}`)?.headers.find(([h]) => h === 'Orientation')?.[1];
  if (lineUci.length <= 1) {
    for (const k of data.chapters.keys()) {
      const [s, cid] = k.split('/') as [string, string];
      if (s === sid && side(cid) === color) return { cid, at: [] };
    }
    return undefined;
  }
  const pos = positionOf(START)!;
  for (const uci of lineUci.slice(0, -1)) pos.play(parseUciMove(pos, uci)!);
  const at = data.index.reached.get(positionKeyOf(pos))?.find((o) => o.sid === sid && side(o.cid) === color);
  return at ? { cid: at.cid, at: [...at.path] } : undefined;
}

function GapRow(props: { gap: ChecklistGap; view: ChecklistView }) {
  const g = props.gap;
  const v = props.view;
  const where = chapterBefore(v.sid, v.color, g.lineUci);
  const id = `${v.sid}|${v.color}|gap|${g.lineUci.join(' ')}`;
  return (
    <li>
      <span class="checklist-line checklist-gap-moves">
        <Moves id={id} lineSan={g.lineSan} />
        <LineBoard id={id} lineUci={g.lineUci} color={v.color} popup />
      </span>{' '}
      <span class="muted">· {Math.round(g.reachProb * 100)}%</span>{' '}
      <span class="actions">
        {where && (
          <button type="button" class="link" title="The chapter at the position, to add a move against this reply" onClick={() => open({ name: 'chapter', sid: v.sid, cid: where.cid, at: where.at })}>
            Open the chapter
          </button>
        )}{' '}
        <button type="button" class="link" onClick={() => open({ name: 'playOn', fen: g.afterFen, side: v.color })}>
          Practise
        </button>
      </span>
    </li>
  );
}

/* ------------------------------------------------------------------ the drill */

/** `#/checklist/<sid>?side=…&line=…&preset=…`: the line's lead-up, then the game from its end. */
export function ChecklistDrill(props: { sid: string; side: Color; line: string[]; preset: Preset; retry?: string }) {
  const v = useMemo(() => linesOf([{ m: props.line.join(' '), p: 0 }])[0], [props.line.join(' ')]);
  // A failed line's retry (§5.208): its game from the line's end, the lead-up skipped; kept once
  // found, so the review stays when a win clears it.
  const failedNow = props.retry && v ? failedLines.value.get(v.leafKey)?.find((f) => f.g === props.retry) : undefined;
  const failedRef = useRef<FailedLine | undefined>(undefined);
  if (failedNow) failedRef.current = failedNow;
  const failed = failedRef.current;
  // Come back to from the analysis board (the owner's request, 2026-10-16): the game played on, or
  // the lead-up at the move it was left at.
  const [entry] = useState(entryKey);
  const [resumed] = useState(() => !!v && takeUpPractice(entry));
  const [k, setK] = useState(() => {
    const was = leadLeft;
    leadLeft = undefined;
    return (resumed || props.retry) && v ? v.lineUci.length : was?.entry === entry ? was.k : 0;
  });
  const [note, setNote] = useState<string | undefined>(undefined);
  const color = props.side;
  const maiaElo = checklistMaia.value[props.preset];
  const data = trainData.value;
  const leftOutHere = data && v ? leaveOutAt(data, props.sid, color, v.leafKey) : [];
  const fenAt = (n: number) => {
    const pos = positionOf(START)!;
    for (const uci of v!.lineUci.slice(0, n)) pos.play(parseUciMove(pos, uci)!);
    return makeFen(pos.toSetup());
  };
  const inLeadUp = !!v && k < v.lineUci.length;
  const fen = v ? fenAt(Math.min(k, v.lineUci.length)) : START;
  const turn = positionOf(fen)?.turn;
  // A premove while the lead-up's opponent move waits, played once it is on the board (into the
  // game when the line ends there). The user's move as this render has it, for the effect and the
  // board's events.
  const [pre, setPre] = useState<{ from: string; to: string } | undefined>(undefined);
  const userMove = useRef<(uci: string) => void>(() => undefined);
  const now = useRef({ fen, turn });
  now.current = { fen, turn };
  // The opponent's moves of the lead-up, played after 0.4 s; at the end, the game starts.
  useEffect(() => {
    if (!v) return;
    if (!inLeadUp) {
      if (resumed && practice.peek()) return;
      if (props.retry && !failed) return;
      const p = PRESETS[props.preset];
      const retry = failed ? { retry: failed.moves, failedLine: { card: checklistCard(v.leafKey), g: failed.g } } : {};
      const now = trainData.peek();
      const leaveOut = now ? leaveOutAt(now, props.sid, color, v.leafKey) : [];
      startPractice({ kind: 'checklist', fen: v.leafFen, color, silent: true, title: lineText(v.lineSan), opponent: { ratings: [...p.ratings], speeds: [...RANK_SPEEDS], maiaElo, precision: p.precision, guard: p.guard, prepared: p.prepared }, preset: props.preset, leaf: v.leafKey, before: v.lineUci.map((_, n) => keyFen(fenAt(n))!.key), lead: v.lineUci.map((_, n) => fenAt(n)).slice(-7), ...retry, ...(leaveOut.length ? { leaveOut } : {}) });
      const uci = pre && premoveUci(v.leafFen, pre);
      setPre(undefined);
      if (uci) void practiceMove(uci);
      return;
    }
    if (turn !== color) {
      const t = setTimeout(() => setK(k + 1), 400);
      return () => clearTimeout(t);
    }
    const uci = pre && premoveUci(fen, pre);
    setPre(undefined);
    if (uci) userMove.current(uci);
    return undefined;
  }, [k, v, !!failed]);
  const leading = useRef({ on: inLeadUp, k });
  leading.current = { on: inLeadUp, k };
  // Left for another page (the analysis board, say): the lead-up's move, or the game, kept for this entry.
  useEffect(
    () => () => {
      if (!leading.current.on) return parkPractice(entry);
      leavePractice();
      leadLeft = { entry, k: leading.current.k };
    },
    [],
  );
  if (!v) return <Stuck parent={{ name: 'checklists', sid: props.sid }}>That checklist line can’t be played from the start.</Stuck>;
  const back = (
    <div class="chapter-head">
      <Back parent={{ name: 'checklists', sid: props.sid, side: props.side, line: props.line }} />
      <div class="titles">
        <span class="study-title">
          Checklist · {PRESETS[props.preset].label}
          {props.retry ? ' · failed line' : ''}
        </span>
      </div>
    </div>
  );
  if (!inLeadUp && practice.value)
    return (
      <div class="games">
        {back}
        <PracticeBoard />
      </div>
    );
  if (props.retry && !failed)
    return trainData.value ? <Stuck parent={{ name: 'checklists', sid: props.sid, side: props.side, line: props.line }}>That failed line is cleared (or not synced here yet).</Stuck> : <p class="muted">Reading the repertoire…</p>;
  const onMove = (uci: string) => {
    if (turn !== color) return;
    if (uci !== v.lineUci[k]) {
      const pos = positionOf(fen);
      const move = pos && parseUciMove(pos, uci);
      setNote(`${pos && move ? makeSanAndPlay(pos.clone(), move) : uci} isn’t your prep here: try again.`);
      return;
    }
    setNote(undefined);
    setK(k + 1);
  };
  userMove.current = onMove;
  const premove: BoardProps['premove'] = {
    color,
    current: pre ? [pre.from as Key, pre.to as Key] : undefined,
    onSet: (from, to) => {
      // Told of after the opponent's move has come: played now, as it would have been.
      if (now.current.turn !== color) return setPre({ from, to });
      const uci = premoveUci(now.current.fen, { from, to });
      if (uci) userMove.current(uci);
    },
    onUnset: () => setPre(undefined),
  };
  const p = PRESETS[props.preset];
  return (
    <div class="games">
      {back}
      <div class="train-grid checklist-drill" data-step={k} data-premove={pre ? pre.from + pre.to : ''} data-testid="checklist-drill">
        <MoveBoard fen={fen} orientation={color} movable={turn === color} lastUci={k ? v.lineUci[k - 1] : undefined} onMove={onMove} premove={premove} mirror />
        <div class="train-panel">
          <p class="train-counters">{lineText(v.lineSan)}</p>
          <p class="feedback train-feedback" role="status" data-testid="checklist-feedback">
            {note ?? (turn === color ? 'Your move: play your prep' : 'The opponent plays the line…')}
          </p>
          <ClockChooser />
          <BoardNote />
          <p class="muted" data-testid="checklist-opponent">
            Then a game from the line’s end: the explorer’s games at {p.ratings[0]}–{p.ratings[p.ratings.length - 1]}, then Maia {maiaElo}.
            {leftOutHere.length > 0 && ` ${color === 'white' ? 'Black' : 'White'} never plays ${leftOutHere.map((m) => leaveOutText(m, color)).join(', ')} (left out).`}
          </p>
          <div class="actions train-actions">
            <button
              type="button"
              class="secondary"
              title="The analysis board at this position; ← comes back to the drill"
              onClick={() => analyseFrom({ fen: START, ...(k ? { line: v.lineSan.slice(0, k), show: k } : {}), side: color })}
            >
              Analyse
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
