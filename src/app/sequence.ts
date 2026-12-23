// A sequence saved from the analysis board (PLAN.md §5.56, mistake-lab's sequence conversion): the
// board opened on a mistake's position (`#/analysis?fen=…&seq=<pid>`) or on a practice game's key
// move (`seq=*`); the lines built there checked against Stockfish's lines at each position where
// the user moves (three lines, the game trainer's depth), then saved as a tactic (`saved`). Made
// from a mistake card, it replaces that card (`drop`), as mistake-lab's does.
import { gameCard } from '../core/progress/cards.ts';
import type { CardRank } from '../core/progress/events.ts';
import { moverScore, type MoverLine } from '../core/games/grade.ts';
import { sequenceItem, sequenceLines, sequenceSaved, validateSequence, type ChecklistLink, type SequenceMove, type SequenceNote } from '../core/games/saved.ts';
import { positionOf } from '../core/storm/walk.ts';
import { makeFen } from 'chessops/fen';
import { startPosition } from '../core/study/tree.ts';
import { header, type Chapter, type MoveNode } from '../core/study/model.ts';
import { parseSan } from 'chessops/san';
import { gameDeck, recordSaved, savedDeck } from './games.ts';
import { recordEvent } from './state.ts';
import { analyseForGrade } from './stormEngine.ts';
import { smallDevice } from './device.ts';

/** The most positions checked; the rest are listed as unverified. */
const MAX_CHECKED = 12;

export interface SequenceCheck {
  startFen: string;
  color: 'white' | 'black';
  lines: SequenceMove[][];
  warnings: SequenceNote[];
  unverified: SequenceNote[];
  duplicate: boolean;
}

export type CheckResult = { ok: true; check: SequenceCheck } | { ok: false; error: string };

const narrow = smallDevice;

/** The board's lines, checked by Stockfish; `progress` hears each position as it is asked. */
export async function checkSequence(c: Chapter, progress: (done: number, of: number) => void = () => undefined): Promise<CheckResult> {
  const start = startPosition(c)?.clone();
  if (!start) return { ok: false, error: 'the board’s start position can’t be read' };
  // The drill asks the first move: it starts where the board's side is to move (mistake-lab's
  // rule). A board that starts a move earlier (the storm's: the move that led there) starts after
  // it, when it is the only one.
  const color = header(c, 'Orientation') === 'black' ? 'black' : header(c, 'Orientation') === 'white' ? 'white' : start.turn;
  let root: { children: readonly MoveNode[] } = c.root;
  let lead: string[] = [];
  if (start.turn !== color) {
    const only = root.children.length === 1 ? root.children[0]! : undefined;
    const move = only && parseSan(start, only.san);
    if (!only || !move) return { ok: false, error: `A sequence starts with your move (${color}): the board starts with ${start.turn} to move, so play a single ${start.turn} move first, then the lines from there.` };
    start.play(move);
    root = only;
    lead = [only.san];
  }
  const startFen = makeFen(start.toSetup());
  const lines = sequenceLines(startFen, root, color).map((l) => l.map((m) => ({ ...m, path: [...lead, ...m.path] })));
  if (!lines.length || !lines[0]![0]?.user) return { ok: false, error: 'Play the sequence on the board first: the lines you build become the drill (branches become its other lines).' };
  const fens = [...new Set(lines.flatMap((l) => l.filter((m) => m.user).map((m) => m.before)))];
  const pvs = new Map<string, MoverLine[]>();
  for (const [i, fen] of fens.slice(0, MAX_CHECKED).entries()) {
    progress(i, Math.min(fens.length, MAX_CHECKED));
    const pos = positionOf(fen);
    const a = await analyseForGrade(fen, 3, narrow() ? 16 : 18, 8000);
    if (pos && a) pvs.set(fen, a.lines.filter((l) => l.pv.length).map((l) => ({ move: l.pv[0]!, cp: moverScore(l.score, pos.turn) })));
  }
  const { warnings, unverified } = validateSequence(lines, (fen) => pvs.get(fen));
  return { ok: true, check: { startFen, color, lines, warnings, unverified, duplicate: sequenceSaved(savedDeck.value, startFen, lines[0]!) } };
}

/** The mistake card a sequence replaces, when the board was opened from one in the deck. */
export function sourceMistake(seq: string | undefined) {
  if (!seq || seq === '*') return undefined;
  const c = gameDeck.value.find((d) => d.item.pid === seq);
  return c?.item.kind === 'mistake' ? c.item : undefined;
}

/**
 * Saves the checked sequence at the rank chosen (§5.171); from a mistake, that card is dropped.
 * A sequence made in a checklist drill's review belongs to that line (`checklist`, §5.273), as one
 * made from a mistake of a line's belongs to the mistake's line. Returns the new card.
 */
export async function saveSequence(check: SequenceCheck, seq: string | undefined, rank: CardRank = 'normal', checklist?: ChecklistLink): Promise<string | undefined> {
  const source = sourceMistake(seq);
  const now = Date.now();
  const link: ChecklistLink | undefined = source?.checklist ? { leaf: source.checklist, ...(source.preset ? { preset: source.preset } : {}) } : checklist;
  const item = sequenceItem({ startFen: check.startFen, color: check.color, lines: check.lines, wpDrop: source?.wpDrop ?? 0, now, rand: Math.random().toString(36).slice(2, 7), ...(source ? { from: source.pid } : {}), ...(link ? { checklist: link } : {}) });
  if (!item || sequenceSaved(savedDeck.value, check.startFen, check.lines[0]!)) return undefined;
  const t = new Date(now).toISOString();
  const card = gameCard(item.pid);
  await recordSaved(card, { ...item }, rank);
  if (source) await recordEvent({ t, k: 'drop', card: gameCard(source.pid), on: true });
  return card;
}
