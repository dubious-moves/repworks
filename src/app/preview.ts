// A line from a comment shown on the board (PLAN.md §5.12): the chapter view, the Read view, the
// training screen and the game cards' trainer (a card's note, §5.91) each preview one at a time. A
// preview changes nothing else; it ends on Escape, a click on the board, its Back button, another
// move shown in the chapter view, or another screen.
import { effect, signal } from '@preact/signals';
import type { Position } from 'chessops/chess';
import { firstCursor, playedLines, stepCursor, switchLine, type Cursor, type PlayedLine } from '../core/repertoire/lines.ts';
import { at } from './editor.ts';
import { mode } from './mode.ts';

export type PreviewOwner = 'chapter' | 'read' | 'train' | 'games' | 'ideas';

export interface Preview {
  owner: PreviewOwner;
  /** The comment previewed: its node's path key and its text (`commentId`). */
  key: string;
  lines: PlayedLine[];
  cursor: Cursor;
  /**
   * An engine's line (§5.31) rather than a comment's: the chapter view can add it. A refutation
   * (§5.295): a comment's line shown in training after the wrong move it starts with. A miss (§5.322):
   * what the opponent answers a wrong move with, played and taken back by itself, with no bar of its own.
   * Explain (§5.342): a line of Claude's explanation, which no comment holds.
   */
  source?: 'engine' | 'refutation' | 'miss' | 'explain';
}

/** A comment's identity: its node's path key and its text. */
export const commentId = (nodeKey: string, text: string) => `${nodeKey}#${text}`;

export const preview = signal<Preview | undefined>(undefined);

/**
 * Set by the bar's "Sequence…" (§5.201) just before the analysis board opens on the line: the
 * board opens its "Save as a sequence" dialog at once, and clears it.
 */
export const sequenceAsked = signal(false);

export function showLine(owner: PreviewOwner, key: string, lines: PlayedLine[], cursor: Cursor, source?: Preview['source']): void {
  preview.value = { owner, key, lines, cursor, ...(source ? { source } : {}) };
}

export function endPreview(): void {
  preview.value = undefined;
}

let playing: ReturnType<typeof setTimeout> | undefined;

/**
 * The preview shown plays itself on (§5.295), a move every `ms`, to its line's end, where it stays,
 * or, with `backMs`, ends after that long. Any other change to it (a step by hand, its end, another line)
 * stops the playing.
 */
export function playPreviewOn(ms: number, backMs?: number): void {
  if (playing !== undefined) clearTimeout(playing);
  playing = undefined;
  const from = preview.peek();
  if (!from) return;
  const line = from.lines[from.cursor.line];
  if (!line) return;
  const atEnd = from.cursor.ply >= line.ucis.length;
  if (atEnd && backMs === undefined) return;
  playing = setTimeout(() => {
    playing = undefined;
    if (preview.peek() !== from) return;
    if (atEnd) return endPreview();
    preview.value = { ...from, cursor: { line: from.cursor.line, ply: from.cursor.ply + 1 } };
    playPreviewOn(ms, backMs);
  }, atEnd ? backMs : ms);
}

/** The preview of `owner`, if one is shown. */
export const previewOf = (owner: PreviewOwner): Preview | undefined => (preview.value?.owner === owner ? preview.value : undefined);

/** ← or → through the comment's lines; stepping back before the first move ends the preview. */
export function stepPreview(dir: 1 | -1): void {
  const p = preview.peek();
  if (!p) return;
  const next = stepCursor(p.lines, p.cursor, dir);
  preview.value = next ? { ...p, cursor: next } : undefined;
}

/**
 * ↓ or ↑ to the next or previous line of the comment, at its first move, as between a move's
 * branches; ↓ on the last line stays, ↑ on the first ends the preview (↓ entered it).
 */
export function switchPreviewLine(dir: 1 | -1): void {
  const p = preview.peek();
  if (!p) return;
  const next = switchLine(p.lines, p.cursor, dir);
  if (next) preview.value = { ...p, cursor: next };
  else if (dir === -1) preview.value = undefined;
}

/**
 * Line jumping (q_extension v1.13.1): → on a line's last move enters the first line of that move's
 * comments, the first comment that has one. False when none does.
 */
export function enterCommentLines(owner: PreviewOwner, nodeKey: string, comments: readonly string[], after: Position | undefined, before: Position | undefined): boolean {
  if (!after) return false;
  for (const text of comments) {
    const lines = playedLines(text, after, before);
    const cursor = firstCursor(lines);
    if (cursor) {
      showLine(owner, commentId(nodeKey, text), lines, cursor);
      return true;
    }
  }
  return false;
}

/** The position shown, and the move that reached it. */
export function previewPosition(p: Preview): { position: Position; uci: string } {
  const line = p.lines[p.cursor.line]!;
  return { position: line.positions[p.cursor.ply]!, uci: line.ucis[p.cursor.ply - 1]! };
}

// Another screen, or another move shown in the chapter view, ends a preview.
effect(() => {
  void mode.value.name;
  preview.value = undefined;
});
effect(() => {
  void at.value;
  if (preview.peek()?.owner === 'chapter') preview.value = undefined;
});
