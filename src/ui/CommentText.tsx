// A comment with its lines clickable (PLAN.md §5.12): each move of a `(7. Bc4 Qa5)` group is a
// link (words written in the group are plain text, `--` a pass) that previews the position on the board; ← → step through the comment's lines, and the bar
// under the board (◀ ▶ Back) does the same with no keyboard. Used in the chapter view, the Read
// view and the training screen.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { makeFen } from 'chessops/fen';
import type { Position } from 'chessops/chess';
import { parseUci } from 'chessops/util';
import type { Key } from '@lichess-org/chessground/types';
import { endPreview, previewOf, previewPosition, sequenceAsked, showLine, stepPreview, type Preview, type PreviewOwner } from '../app/preview.ts';
import { analyseFrom } from '../app/mode.ts';
import { playLine } from '../app/editor.ts';
import { cursorAt, foldedTo, lineAsSequence, parseCommentLines, playedLines, sansFromStart, type PlayedLine } from '../core/repertoire/lines.ts';

export interface CommentPositions {
  /** The commented move's position (the start, for a comment before the first move). */
  after: Position;
  /** The position before the move; none at the start. */
  before: Position | undefined;
}

type Piece = { text: string } | { text: string; line: number; move: number };
/**
 * Plain text, or a run of a line group (its moves clickable), or a line left out. Words written in
 * a line are plain; they and the line's runs carry the index of the outermost line drawn around
 * them (`of`), so a folded line drops them, its branches with it.
 */
type Segment = { text: string; of?: number } | { group: Piece[]; of: number } | { masked: true };

/**
 * The comment cut into text and lines. With the lines played (`played`), a line that fits neither
 * position stays text, as in q_extension; without them every group is drawn as a line. A line's
 * words are plain text between runs of the line, so they read as the comment around it, and so is
 * a remark in parentheses inside it; a branch written inside it is a line of its own (§5.217).
 * `top[i]` is the outermost line drawn around line i (itself for a line of the comment).
 */
function segments(text: string, played: readonly PlayedLine[] | undefined, hidden?: (line: PlayedLine) => boolean): { parts: Segment[]; top: number[] } {
  const lines = parseCommentLines(text);
  // What each character is: the outermost and the innermost line drawn around it, the move it is
  // part of, whether it is left out. Lines come outermost first, so an inner one overwrites.
  const outer = new Int32Array(text.length).fill(-1);
  const own = new Int32Array(text.length).fill(-1);
  const move = new Int32Array(text.length).fill(-1);
  const mask = new Int32Array(text.length).fill(-1);
  const top: number[] = [];
  lines.forEach((line, i) => {
    top[i] = i;
    if (played && !played[i]?.placed) return;
    if (mask[line.from] !== -1) return;
    top[i] = outer[line.from] === -1 ? i : outer[line.from]!;
    for (let c = line.from; c < line.to; c++) {
      if (outer[c] === -1) outer[c] = i;
      own[c] = i;
      move[c] = -1;
    }
    if (played && hidden?.(played[i]!)) return void mask.fill(i, line.from, line.to);
    for (const plain of [...line.words, ...line.groups]) own.fill(-1, plain.from, plain.to);
    line.moves.forEach((m, j) => move.fill(j, m.from, m.to));
  });
  const parts: Segment[] = [];
  let group: Piece[] = [];
  let groupOf = -1;
  const flush = (of: number) => {
    if (group.length) parts.push({ group, of });
    group = [];
  };
  for (let c = 0; c < text.length; ) {
    let e = c + 1;
    while (e < text.length && outer[e] === outer[c] && own[e] === own[c] && move[e] === move[c] && mask[e] === mask[c]) e++;
    // A run of one line goes on over its moves; anything else ends it.
    if (group.length && (own[c] !== groupOf || mask[c] !== -1)) flush(top[groupOf]!);
    if (mask[c] !== -1) parts.push({ masked: true });
    else if (own[c] === -1) parts.push(outer[c] === -1 ? { text: text.slice(c, e) } : { text: text.slice(c, e), of: outer[c]! });
    else {
      groupOf = own[c]!;
      group.push(move[c] === -1 ? { text: text.slice(c, e) } : { text: text.slice(c, e), line: groupOf, move: move[c]! });
    }
    c = e;
  }
  if (group.length) flush(top[groupOf]!);
  return { parts, top };
}

export function CommentText(props: {
  text: string;
  owner: PreviewOwner;
  /** The comment's identity (`commentId`). */
  id: string;
  /** Read when a move is clicked; undefined when the node's positions can't be worked out. */
  positions: () => CommentPositions | undefined;
  /** Before the preview starts (the chapter view shows the commented move first). */
  onOpen?: () => void;
  /** A line left out of the text, as `(…)`: training's lines from the comments still to be quizzed (§5.98). */
  hidden?: (line: PlayedLine) => boolean;
  /**
   * Each line of more than one move shown to its first, `(8... Qxd4)`, until it is clicked or
   * previewed (the chapter view's notation, the owner's request, 2026-11-26).
   */
  fold?: boolean;
  /**
   * A right-click (long-press on the phone) on a move of a line: the chapter view's line menu,
   * "Line to moves" (§5.235). Without it the press goes to what holds the comment.
   */
  onMenu?: (line: number, move: number, e: MouseEvent) => void;
  /** What its lines are, when they are no comment's (Explain's, §5.342). */
  source?: Preview['source'];
}) {
  // Played once per comment, so a line that fits neither position is text and the moves past
  // the legal ones are struck through (q_extension's rules). Only for a comment with a group.
  const played = useMemo(() => {
    if (!props.text.includes('(') || !parseCommentLines(props.text).length) return undefined;
    const at = props.positions();
    return at ? playedLines(props.text, at.after, at.before) : undefined;
  }, [props.text, props.id]);
  const { parts, top } = useMemo(() => segments(props.text, played, props.hidden), [props.text, played, props.hidden]);
  const shown = previewOf(props.owner);
  const mine = shown?.key === props.id ? shown.cursor : undefined;
  // The lines unfolded: once clicked or previewed (stepped into with the keys), they stay open.
  // Kept by their place among the comment's outermost lines, which a branch written into one
  // (§5.217) doesn't change.
  const [unfolded, setUnfolded] = useState<ReadonlySet<number>>(new Set());
  const place = (line: number) => top.slice(0, top[line] ?? line).filter((t, i) => t === i).length;
  const unfold = (line: number) => setUnfolded((u) => (u.has(place(line)) ? u : new Set([...u, place(line)])));
  useEffect(() => {
    if (props.fold && mine) unfold(mine.line);
  }, [props.fold, mine?.line, top]);
  // The last move shown of each folded line, by its index.
  const folds = useMemo(() => {
    const out = new Map<number, number>();
    if (!props.fold || !played) return out;
    parseCommentLines(props.text).forEach((line, i) => {
      // A branch folds with the line it is written in.
      if (top[i] !== i) return;
      const to = foldedTo(line);
      // A line whose first move isn't legal stays whole: it can't be opened by a click.
      if (to !== undefined && played[i]?.placed && (played[i]?.ucis.length ?? 0) > to && !unfolded.has(place(i))) out.set(i, to);
    });
    return out;
  }, [props.fold, props.text, played, unfolded, top]);
  if (!parts.some((p) => 'group' in p || 'masked' in p)) return <>{props.text}</>;
  const open = (line: number, move: number) => (e: Event) => {
    e.stopPropagation();
    const at = props.positions();
    if (!at) return;
    const lines = playedLines(props.text, at.after, at.before);
    // A move past the legal ones does nothing (q_extension).
    if (move >= (lines[line]?.ucis.length ?? 0)) return;
    const cursor = cursorAt(lines, line, move);
    if (!cursor) return;
    if (props.fold) unfold(line);
    props.onOpen?.();
    showLine(props.owner, props.id, lines, cursor, props.source);
  };
  const piece = (p: Piece, i: number) => {
    if (!('line' in p)) return <span key={i}>{p.text}</span>;
    if (played && p.move >= (played[p.line]?.ucis.length ?? 0)) {
      return (
        <span key={i} class="line-move bad" title="Not a legal move here">
          {p.text}
        </span>
      );
    }
    return (
      <span
        key={i}
        class={`line-move${mine && mine.line === p.line && mine.ply === p.move + 1 ? ' current' : ''}`}
        role="button"
        tabIndex={0}
        onClick={open(p.line, p.move)}
        onContextMenu={
          props.onMenu &&
          ((e: MouseEvent) => {
            e.preventDefault();
            e.stopPropagation();
            props.onMenu!(p.line, p.move, e);
          })
        }
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), open(p.line, p.move)(e))}
      >
        {p.text}
      </span>
    );
  };
  // A folded line: its text (a lead-in word included) up to the last move shown, then its closing bracket.
  const folded = (line: number, to: number, i: number) => {
    const pieces = parts.flatMap((p): Piece[] => ('of' in p && p.of === line ? ('group' in p ? p.group : [{ text: p.text }]) : []));
    const end = pieces.findIndex((x) => 'line' in x && x.line === line && x.move === to);
    const whole = parseCommentLines(props.text)[line]!;
    const close = props.text[whole.to - 1] === ')' ? ')' : '';
    return (
      <span key={i} class="comment-line folded" title={`Show the line: ${props.text.slice(whole.from, whole.to)}`}>
        {pieces.slice(0, end + 1).map(piece)}
        <span>{close}</span>
      </span>
    );
  };
  const drawn = new Set<number>();
  return (
    <>
      {parts.map((p, i) => {
        const of = 'of' in p ? p.of : undefined;
        if (of !== undefined && folds.has(of)) {
          // Drawn once, where the line begins; its other runs and words are left out.
          if (drawn.has(of)) return null;
          drawn.add(of);
          return folded(of, folds.get(of)!, i);
        }
        return 'masked' in p ? (
          <span key={i} class="comment-line masked" title="A line from the comments, still to be quizzed">
            (…)
          </span>
        ) : 'group' in p ? (
          <span key={i} class="comment-line">
            {p.group.map(piece)}
          </span>
        ) : (
          <span key={i}>{p.text}</span>
        );
      })}
    </>
  );
}

/** The board of a preview: its position and last move, or undefined when none is shown. */
export function previewBoard(owner: PreviewOwner): { fen: string; turn: 'white' | 'black'; lastMove: [Key, Key] | undefined; check: boolean } | undefined {
  const p = previewOf(owner);
  if (!p) return undefined;
  const { position, uci } = previewPosition(p);
  const m = parseUci(uci);
  const sq = (n: number) => `${'abcdefgh'[n & 7]}${(n >> 3) + 1}` as Key;
  const lastMove: [Key, Key] | undefined = m && 'from' in m ? [sq(m.from), sq(m.to)] : undefined;
  return { fen: makeFen(position.toSetup()), turn: position.turn, lastMove, check: position.isCheck() };
}

/** A click on the board itself (not the bar under it) ends a preview. */
export function endPreviewOnBoard(e: MouseEvent): void {
  if ((e.target as Element | null)?.closest('.board')) endPreview();
}

/**
 * Under the board while a line is previewed: where it is, and ◀ ▶ Back for the phone. A comment's
 * line can be made a sequence (§5.201) when `side`, the board's side, has a move in it to ask.
 * A branch is shown from the start of the line it is written in. Where the line is written from
 * the board (`onDelete`, §5.217), the move shown can be deleted with the rest of its line.
 */
export function PreviewBar(props: { owner: PreviewOwner; side?: 'white' | 'black'; board?: string; onDelete?: () => void }) {
  const p = previewOf(props.owner);
  // A miss's answer (§5.322) comes and goes by itself, its moves in the reason below: nothing moves.
  if (!p || p.source === 'miss') return null;
  const line = p.lines[p.cursor.line]!;
  const engine = p.source === 'engine';
  const lead = line.lead?.sans.length ?? 0;
  const shown = sansFromStart(line).slice(0, lead + p.cursor.ply);
  const seq = !engine && props.side ? lineAsSequence(line, props.side) : undefined;
  return (
    <div class="preview-bar" role="group" aria-label={engine ? 'Line from the engine' : p.source === 'explain' ? 'Line from the explanation' : 'Line from the comment'}>
      <span class="preview-moves">
        {engine ? 'Engine' : p.source === 'refutation' ? 'Refuted in the comment' : p.source === 'explain' ? 'Explained' : 'From the comment'}: <strong>{shown.join(' ')}</strong>
      </span>
      <span class="preview-buttons">
        <button type="button" aria-label="Previous move in the line" onClick={() => stepPreview(-1)}>
          ◀
        </button>
        <button type="button" aria-label="Next move in the line" onClick={() => stepPreview(1)}>
          ▶
        </button>
        {/* An engine line is added from the board's move: not one from a comment's line followed. */}
        {engine && props.owner === 'chapter' && (!props.board || (line.positions[0] && makeFen(line.positions[0].toSetup()) === props.board)) && (
          <button type="button" title="Add these moves to the chapter, from the board's move" onClick={() => playLine(shown)}>
            Add
          </button>
        )}
        {seq && props.side && (
          <button
            type="button"
            title={`Save the whole line (${seq.sans.join(' ')}) as a sequence to drill, as ${props.side}: it opens on the analysis board, checked by Stockfish`}
            onClick={() => {
              sequenceAsked.value = true;
              analyseFrom({ fen: seq.fen, line: seq.sans, show: Math.min(lead + p.cursor.ply, seq.sans.length), side: props.side });
            }}
          >
            Sequence…
          </button>
        )}
        {props.onDelete && (
          <button type="button" class="secondary" title="Delete this move and the rest of its line from the comment (undo brings it back)" onClick={props.onDelete}>
            Delete from here
          </button>
        )}
        <button type="button" class="secondary" onClick={endPreview}>
          Back
        </button>
      </span>
    </div>
  );
}

/**
 * Under the board while a line is being started on a move (§5.217): its first move, played on the
 * board, writes the line into the move's comment.
 */
export function DraftBar(props: { after: string | undefined; onBack: () => void }) {
  return (
    <div class="preview-bar" role="group" aria-label="New line in the comment">
      <span class="preview-moves">
        New line {props.after ? <>after <strong>{props.after}</strong></> : 'from the start'}: play its first move on the board
      </span>
      <span class="preview-buttons">
        <button type="button" class="secondary" onClick={props.onBack}>
          Back
        </button>
      </span>
    </div>
  );
}
