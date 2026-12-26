// The Read view (PLAN.md §5.10), after Qchess's: a chapter's line through a move, to the end of
// the main line below it, stepped through with ← and →. The board with the study's arrows, the
// move and its comments in large text; no editing. "Quiz from here" opens the Interactive view
// at the move shown; Escape or "Edit" goes back to the chapter at it. The training screen reads
// the line on its board with the same body (`LineReader`).
import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { chessgroundMove } from 'chessops/compat';
import type { Key } from '@lichess-org/chessground/types';
import { analyseFrom, entryKey, keepHere, mode, open } from '../app/mode.ts';
import { commentId, endPreview, enterCommentLines, preview, stepPreview, switchPreviewLine } from '../app/preview.ts';
import { localStore } from '../app/state.ts';
import { dataVersion } from '../app/sync.ts';
import { chapterPath } from '../core/data/layout.ts';
import { glyphSymbol } from '../core/pgn/nags.ts';
import { parseChapterFile } from '../core/pgn/parse.ts';
import { explanationOrigin, isDeckChapter, sideLineText } from '../core/ideas/cards.ts';
import { header, type Chapter, type Shape } from '../core/study/model.ts';
import { lineThrough, nodeAt, positionAt, startPosition } from '../core/study/tree.ts';
import { pathKey } from '../core/study/notation.ts';
import { Board } from './Board.tsx';
import { CommentText, endPreviewOnBoard, PreviewBar, previewBoard } from './CommentText.tsx';
import { Back, Stuck } from './Back.tsx';
import { phone } from './phone.ts';

type Loaded = { chapter: Chapter; line: string[] } | { problem: string };

/** Each move of a line as written in a book: `1. e4`, `1... c5`, from the chapter's start. */
function labels(chapter: Chapter, line: readonly string[]): string[] {
  const start = startPosition(chapter);
  if (!start) return [...line];
  let n = start.fullmoves;
  let turn = start.turn;
  return line.map((san) => {
    const label = turn === 'white' ? `${n}. ${san}` : `${n}... ${san}`;
    if (turn === 'black') n++;
    turn = turn === 'white' ? 'black' : 'white';
    return label;
  });
}

export function ReadView(props: { sid: string; cid: string; at: string[]; from?: number }) {
  const { sid, cid } = props;
  const atKey = props.at.join(',');
  const [loaded, setLoaded] = useState<Loaded | undefined>(undefined);
  const [ply, setPly] = useState(props.from ?? props.at.length);
  const version = dataVersion.value;

  // The move to start from is the address's when the entry is opened or come back to; the view's
  // own rewrites of its entry (below) aren't moves to go to: keys pressed since would be undone.
  const entry = entryKey();
  useEffect(() => setPly(props.from ?? props.at.length), [sid, cid, atKey, entry]);
  useEffect(() => {
    let live = true;
    const store = localStore();
    if (!store) return;
    const path = chapterPath(sid, cid);
    void store.read((p) => p === path).then((files) => {
      if (!live) return;
      const text = files.get(path);
      if (text === undefined) return setLoaded({ problem: 'That chapter isn’t on this device.' });
      const parsed = parseChapterFile(text, cid);
      if (!parsed.ok) return setLoaded({ problem: `This chapter can't be read: ${parsed.reason}.` });
      const line = lineThrough(parsed.chapter, props.at);
      if (!line) return setLoaded({ problem: 'That move isn’t in the chapter any more.' });
      setLoaded({ chapter: parsed.chapter, line });
    });
    return () => void (live = false);
  }, [sid, cid, atKey, version]);

  const ok = loaded && 'chapter' in loaded ? loaded : undefined;
  const shown = Math.min(ply, ok ? ok.line.length : 0);
  const path = ok ? ok.line.slice(0, shown) : [];
  const toChapter = () => open({ name: 'chapter', sid, cid, at: path });
  // The move read is the address's (replaced, as a chapter's move shown is), so coming back to
  // this entry, from the analysis board or any page, finds it.
  useEffect(() => {
    if (!ok || mode.peek().name !== 'read') return;
    keepHere({ name: 'read', sid, cid, at: props.at, from: shown });
  }, [shown, !!ok]);

  if (!loaded) return <p class="muted">Opening…</p>;
  if (!ok) return <Stuck parent={{ name: 'chapter', sid, cid }}>{'problem' in loaded ? loaded.problem : ''}</Stuck>;
  return (
    <div class="train read">
      <div class="chapter-head">
        <Back parent={{ name: 'chapter', sid, cid, at: path }} />
        <div class="titles">
          <span class="study-title">Read · {header(ok.chapter, 'ChapterName') ?? cid}</span>
        </div>
      </div>
      <LineReader chapter={ok.chapter} line={ok.line} ply={shown} onPly={setPly} onEscape={toChapter} explanation={isDeckChapter(ok.chapter)}>
        <button type="button" onClick={() => open({ name: 'play', sid, cid, at: props.at, from: shown })}>
          Quiz from here
        </button>
        <button type="button" class="secondary" onClick={toChapter}>
          Edit
        </button>
        <button
          type="button"
          class="secondary"
          title="The analysis board at this move; ← comes back here"
          onClick={() => {
            const start = startPosition(ok.chapter);
            if (!start) return;
            analyseFrom({ fen: makeFen(start.toSetup()), ...(ok.line.length ? { line: [...ok.line], show: shown } : {}), side: header(ok.chapter, 'Orientation') === 'black' ? 'black' : 'white' });
          }}
        >
          Analyse
        </button>
      </LineReader>
    </div>
  );
}

/**
 * A line read through (§5.10): the board with the study's arrows, the move and its comments in
 * large text, the line's moves to click, ← → Home End; Escape calls `onEscape`. The Read view's
 * body, the training screen's Read (the owner's request, 2026-10-09), and an idea card's back
 * (§5.128), which adds a head above the move, the side lines branching at the move shown as a
 * comment's lines (§5.12), Play, which steps the line at `playMs` a move, its own `orientation`, and
 * `carryShapes`: the line's first move shows the start's arrows and circles with its own (the
 * card's arrows stay on after its answer is played). `explanation` (an idea deck's chapter, §5.246):
 * the comment before the first move, the idea's explanation, stays above the move's comments at
 * every move, so the back opened at the move played still says why; its lines may start from the
 * game's first move (`explanationOrigin`). `children` are the actions. `primary` is what goes on, under the board on a
 * phone; `primaryFirst`, right under it, above the line's steps (show and grade's keys, which stay in one place, §5.334).
 * `stepKeys`: 1 and Space step as → and ← do (show and grade again).
 */
export function LineReader(props: { chapter: Chapter; line: readonly string[]; ply: number; onPly(ply: number): void; onEscape(): void; head?: ComponentChildren; sideLines?: boolean; playMs?: number; orientation?: 'white' | 'black'; carryShapes?: boolean; explanation?: boolean | 'folded'; primary?: ComponentChildren; primaryFirst?: boolean; stepKeys?: boolean; children?: ComponentChildren }) {
  const { chapter, line } = props;
  const last = line.length;
  const shown = Math.max(0, Math.min(props.ply, last));
  const path = line.slice(0, shown);
  // Where a comment's lines start: after the move and before it; before the first move, a deck chapter's explanation also from the game's start.
  const positionsAt = (p: readonly string[]) => ({ after: positionAt(chapter, p)!, before: p.length ? positionAt(chapter, p.slice(0, -1)) : explanationOrigin(chapter) });

  // The keys read the latest step through a ref: an effect re-registered after each render would
  // let a quick Escape leave at the move before.
  // Line jumping (§5.12): → on the line's last move, or ↓ on any, enters the first line of its comments.
  const jump = () => {
    const node = nodeAt(chapter, path);
    const at = positionsAt(path);
    return !!node && enterCommentLines('read', pathKey(path), [...node.startingComments, ...node.comments], at.after, at.before);
  };
  const latest = useRef({ last, jump, shown, onPly: props.onPly, onEscape: props.onEscape, stepKeys: props.stepKeys });
  latest.current = { last, jump, shown, onPly: props.onPly, onEscape: props.onEscape, stepKeys: props.stepKeys };
  // Listening before the reader is first painted: a key pressed as soon as it shows isn't lost.
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      const { last: end, jump: enter, shown: at, onPly: step, onEscape: leave, stepKeys } = latest.current;
      const plain = stepKeys && !e.ctrlKey && !e.metaKey && !e.altKey;
      const key = plain && e.key === '1' ? 'ArrowRight' : plain && e.key === ' ' ? 'ArrowLeft' : e.key;
      // A line from a comment on the board takes ← → and Escape first.
      const previewing = preview.peek()?.owner === 'read';
      const keys: Record<string, () => void> = previewing
        ? { ArrowLeft: () => stepPreview(-1), ArrowRight: () => stepPreview(1), ArrowUp: () => switchPreviewLine(-1), ArrowDown: () => switchPreviewLine(1), Escape: endPreview }
        : {
            ArrowLeft: () => step(Math.max(0, at - 1)),
            ArrowRight: () => void (at === end ? enter() : step(at + 1)),
            // ↓ enters the first line of the move's comments, wherever the move is.
            ArrowDown: () => void enter(),
            Home: () => step(0),
            End: () => step(end),
            Escape: leave,
          };
      const run = keys[key];
      if (!run) return;
      e.preventDefault();
      run();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (preview.peek()?.owner === 'read') endPreview();
    };
  }, []);

  const board = useMemo(() => {
    const pos = positionAt(chapter, path);
    if (!pos) return undefined;
    let lastMove: [Key, Key] | undefined;
    if (path.length) {
      const before = positionAt(chapter, path.slice(0, -1))!;
      const m = parseSan(before, path[path.length - 1]!);
      if (m) lastMove = chessgroundMove(m) as [Key, Key];
    }
    return { pos, fen: makeFen(pos.toSetup()), lastMove };
  }, [chapter, line, shown]);
  const names = useMemo(() => labels(chapter, line), [chapter, line]);

  const node = nodeAt(chapter, path);
  // The explanation, pinned: at the start it is the move's comments, so they aren't said twice.
  const pinned = props.explanation ? [...chapter.root.startingComments, ...chapter.root.comments].filter((c) => c.trim()) : [];
  const comments = node && !(pinned.length && shown === 0) ? [...node.startingComments, ...node.comments] : [];
  const glyphs = node && path.length ? node.nags.map(glyphSymbol).join('') : '';
  const side = props.orientation ?? (header(chapter, 'Orientation') === 'black' ? 'black' : 'white');
  const shapes = props.carryShapes && shown === 1 ? withStart(node?.shapes ?? [], chapter.root.shapes) : (node?.shapes ?? []);
  const shownLine = previewBoard('read');
  const go = (n: number) => {
    setPlaying(false);
    endPreview();
    props.onPly(n);
  };
  const positions = () => positionsAt(path);
  // Play: a move every `playMs`, to the line's end; any step taken stops it.
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    if (shown >= last) return setPlaying(false);
    const timer = setTimeout(() => props.onPly(shown + 1), props.playMs);
    return () => clearTimeout(timer);
  }, [playing, shown, last]);
  // The other moves at the position shown (the next main move's siblings), each as a comment's line.
  const sides = props.sideLines && node && board ? node.children.filter((c) => c.san !== line[shown]).map((c) => sideLineText(board.pos, c)) : [];
  const sidePositions = () => ({ after: positionAt(chapter, path)!, before: undefined });

  const pinnedText = pinned.map((c, i) => (
    <p key={i}>
      <CommentText text={c} owner="read" id={commentId(pathKey([]), c)} positions={() => positionsAt([])} />
    </p>
  ));

  // What goes on (an idea card's Next or grades): under the board on a phone, where the panel's buttons are below the fold.
  const near = props.primary && phone.value ? <div class="actions read-near">{props.primary}</div> : null;

  return (
    <div class="train-grid">
      <div class="train-board" onPointerDown={shownLine ? endPreviewOnBoard : undefined}>
        {board && (
          <Board
            fen={shownLine?.fen ?? board.fen}
            orientation={side}
            turn={shownLine?.turn ?? board.pos.turn}
            dests={new Map()}
            lastMove={shownLine ? shownLine.lastMove : board.lastMove}
            check={shownLine?.check ?? board.pos.isCheck()}
            shapes={shownLine ? [] : shapes}
            drawMode={false}
            brush="green"
            onMove={() => undefined}
          />
        )}
        <PreviewBar owner="read" side={side} />
        {props.primaryFirst && near}
        <div class="controls read-controls">
          <button type="button" aria-label="Start" disabled={shown === 0} onClick={() => go(0)}>
            ⏮
          </button>
          <button type="button" aria-label="Previous move" title={props.stepKeys ? 'Previous move (Space)' : undefined} disabled={shown === 0} onClick={() => go(shown - 1)}>
            ◀
          </button>
          <button type="button" aria-label="Next move" title={props.stepKeys ? 'Next move (1)' : undefined} disabled={shown === last} onClick={() => go(shown + 1)}>
            ▶
          </button>
          <button type="button" aria-label="End of the line" disabled={shown === last} onClick={() => go(last)}>
            ⏭
          </button>
          {props.playMs !== undefined && (
            <button type="button" aria-label={playing ? 'Pause' : 'Play the line'} title={playing ? 'Pause' : 'Play the line at the pace'} disabled={shown === last && !playing} onClick={() => (playing ? setPlaying(false) : (endPreview(), setPlaying(true)))}>
              {playing ? '⏸' : '▶▶'}
            </button>
          )}
        </div>
        {!props.primaryFirst && near}
      </div>
      <div class="train-panel">
        {props.head}
        {pinned.length > 0 &&
          (props.explanation === 'folded' ? (
            // A lesson's summary stands in its place (an idea card's back, §5.311): the card's own text a tap away.
            <details class="read-explanation-fold" data-testid="idea-explanation-fold">
              <summary>The card’s full text</summary>
              <div class="read-explanation" data-testid="idea-explanation" aria-label="The idea">
                {pinnedText}
              </div>
            </details>
          ) : (
            <div class="read-explanation" data-testid="idea-explanation" aria-label="The idea">
              {pinnedText}
            </div>
          ))}
        <p class="read-move" aria-live="polite">
          {shown === 0 ? 'Start' : names[shown - 1]}
          {glyphs && <span class="glyphs">{glyphs}</span>}
          <span class="muted read-count">
            {' '}
            {shown} / {last}
          </span>
        </p>
        {!(pinned.length && shown === 0) && (
          <div class="read-comments" aria-label="Comments">
            {comments.length ? (
              comments.map((c, i) => (
                <p key={i}>
                  <CommentText text={c} owner="read" id={commentId(pathKey(path), c)} positions={positions} />
                </p>
              ))
            ) : (
              <p class="muted">No comment.</p>
            )}
          </div>
        )}
        {sides.length > 0 && (
          <div class="read-side-lines" aria-label="Other moves here">
            {sides.map((text, i) => (
              <p key={`${shown}-${i}`}>
                <CommentText text={text} owner="read" id={commentId(`${pathKey(path)}#side${i}`, text)} positions={sidePositions} />
              </p>
            ))}
          </div>
        )}
        <p class="read-line" aria-label="The line">
          {names.map((name, i) => (
            <span key={i}>
              <button type="button" class={`read-step${i + 1 === shown ? ' current' : ''}`} aria-current={i + 1 === shown ? 'true' : undefined} onClick={() => go(i + 1)}>
                {/* A Black move after a White one goes without its number, as in a book. */}
                {name.includes('...') && i > 0 ? line[i] : name}
              </button>{' '}
            </span>
          ))}
        </p>
        <div class="actions">
          {!phone.value && props.primary}
          {props.children}
        </div>
      </div>
    </div>
  );
}

/** A move's own arrows and circles, then the start's that it doesn't draw itself (the card's, kept on at its answer). */
function withStart(own: readonly Shape[], start: readonly Shape[]): Shape[] {
  const key = (s: Shape) => `${s.orig}${s.dest ?? ''}`;
  const drawn = new Set(own.map(key));
  return [...own, ...start.filter((s) => !drawn.has(key(s)))];
}
