// A study's checklist lines as the app reads them, following notes (PLAN.md §5.303): for each line picked,
// its own lines, the lines it reaches by a note (where each note leads, and from which line), the positions
// both reach, and which lines two checklist lines now share. Read only: the report of `checklist-pick.ts
// --list --notes` and the redundant links of `ideas/links.ts check`.
import { Chess } from 'chessops/chess';
import type { Color } from 'chessops/types';
import { positionKey, positionKeyOf, type PositionKey } from '../src/core/chess/positionKey.ts';
import { parseUciMove } from '../src/core/chess/uci.ts';
import { leaveOutKeys } from '../src/core/games/leaveOut.ts';
import { branchPositions } from '../src/core/ideas/branch.ts';
import type { Idea } from '../src/core/ideas/cards.ts';
import type { IdeaLink } from '../src/core/ideas/links.ts';
import { DEFAULT_PARAMS } from '../src/core/progress/fsrs.ts';
import { readProgress } from '../src/core/progress/files.ts';
import { Replay } from '../src/core/progress/replay.ts';
import { indexStudies, type Line, type RepertoireIndex } from '../src/core/repertoire/index.ts';
import { header, type Chapter } from '../src/core/study/model.ts';
import { checklistLines, notedPositions, type ChecklistLines } from '../src/core/train/browse.ts';
import { lineMarksOf, markLines } from '../src/core/train/paused.ts';
import { currentPicked, readStudies, sanLine } from './checklist-pick-lib.ts';

export interface ChecklistItem {
  /** Its place in the list, from 1. */
  n: number;
  /** Its moves from the start, UCI. */
  m: string[];
  /** The opponent's moves it leaves out (§5.285). */
  x: string[];
  key: PositionKey;
  cl: ChecklistLines;
  /** The positions of its own lines (§5.271's reading). */
  own: Set<PositionKey>;
  /** The positions it reaches by notes only, with the part each was first met in. */
  noted: Map<PositionKey, number>;
}

export interface Checklist {
  sid: string;
  name: string;
  color: Color;
  index: RepertoireIndex;
  chapters: Map<string, Chapter>;
  items: ChecklistItem[];
  /** The time the walk took over every item, in ms (the notes followed and the positions read). */
  ms: number;
}

/** The position a line of UCI moves reaches and whose turn it is; undefined when a move is illegal. */
function endOf(m: readonly string[]) {
  const pos = Chess.default();
  for (const uci of m) {
    const move = parseUciMove(pos, uci);
    if (!move) return undefined;
    pos.play(move);
  }
  return { key: positionKeyOf(pos), turn: pos.turn };
}

/** The checklist of a study side, read from a data repo's files as a device would (paused lines marked from every device's progress). */
export function readChecklist(files: ReadonlyMap<string, string>, sid: string, color: Color): Checklist {
  const studies = readStudies(files);
  const study = studies.find((s) => s.sid === sid);
  if (!study) throw new Error(`no study ${sid} in the checkout`);
  const replay = new Replay(DEFAULT_PARAMS);
  replay.add(readProgress(files).events);
  const index = markLines(indexStudies(studies), lineMarksOf(replay.states.keys(), (card) => replay.eventsOf(card))).index;
  const chapters = new Map<string, Chapter>();
  for (const s of studies) for (const c of s.chapters) chapters.set(`${s.sid}/${c.id}`, c);
  const inSide = (cid: string) => (header(chapters.get(`${sid}/${cid}`)!, 'Orientation') === 'black' ? 'black' : 'white') === color;
  const began = performance.now();
  const items: ChecklistItem[] = [];
  currentPicked(files, sid, color).forEach((p, i) => {
    const m = p.m.split(' ').filter(Boolean);
    const end = endOf(m);
    if (!end) return;
    const keys = leaveOutKeys(p.x);
    const cl = checklistLines(index, sid, end.key, inSide, keys);
    const own = branchPositions(index, sid, end.key, inSide, { keys, opponentFirst: end.turn !== color });
    const noted = new Map([...notedPositions(index, cl)].filter(([k]) => !own.has(k)));
    items.push({ n: i + 1, m, x: p.x, key: end.key, cl, own, noted });
  });
  return { sid, name: study.name, color, index, chapters, items, ms: performance.now() - began };
}

/** Moves from the start as movetext, the last `tail` plies only when given ("…3. Bf4 e6 4. e3 a6"). */
export function movesText(sans: readonly string[], tail?: number): string {
  const from = tail === undefined ? 0 : Math.max(0, sans.length - tail);
  const out = sans.slice(from).map((san, j) => {
    const i = from + j;
    return i % 2 === 0 ? `${i / 2 + 1}. ${san}` : j === 0 ? `${Math.floor(i / 2) + 1}... ${san}` : san;
  });
  return `${from > 0 ? '…' : ''}${out.join(' ')}`;
}

/** The first item (other than `not`) whose own lines hold `line`. */
export function ownerOf(list: Checklist, line: Line, not?: ChecklistItem): ChecklistItem | undefined {
  return list.items.find((it) => it !== not && it.cl.own.has(line));
}

/** The report: per item, its own lines and those its notes add, where each note leads, and the overlaps now. */
export function notesReport(list: Checklist): string {
  const out: string[] = [];
  const active = (ls: Iterable<Line>) => [...ls].filter((l) => !l.paused).length;
  const chapterName = (sid: string, cid: string) => header(list.chapters.get(`${sid}/${cid}`)!, 'ChapterName') ?? cid;
  out.push(`${list.name} (${list.sid}), ${list.color}: ${list.items.length} checklist line(s), notes followed (PLAN.md §5.303); the walk took ${Math.round(list.ms)} ms`);
  for (const it of list.items) {
    const own = [...it.cl.own];
    const noted = [...it.cl.noted.keys()];
    out.push('');
    out.push(`${String(it.n).padStart(3)}. ${sanLine(it.m)}${it.x.length ? `   (leaves out ${it.x.join(', ')})` : ''}`);
    out.push(`     own: ${active(own)} lines${own.length > active(own) ? ` (+${own.length - active(own)} paused)` : ''}, ${it.own.size} positions`);
    if (!noted.length) {
      out.push('     by notes: nothing');
      continue;
    }
    out.push(`     by notes: +${active(noted)} lines${noted.length > active(noted) ? ` (+${noted.length - active(noted)} paused)` : ''}, +${it.noted.size} positions, in ${it.cl.parts.length} note(s)`);
    it.cl.parts.forEach((part, j) => {
      const positions = [...it.noted.values()].filter((p) => p === j).length;
      const owners = [...new Set(part.lines.map((l) => ownerOf(list, l, it)?.n).filter((n): n is number => n !== undefined))];
      const from = it.cl.noted.has(part.from) ? ' (inside a noted line)' : '';
      out.push(`       - note at ${movesText(part.from.path, 4)}${from} → ${movesText(part.home.path, 4)} [${chapterName(part.home.sid, part.home.cid)}${part.home.sid !== list.sid ? `, study ${part.home.sid}` : ''}]: ${active(part.lines)} lines, ${positions} positions; ${owners.length ? `in item ${owners.join(', ')}` : 'in no other item'}`);
    });
  }
  // Overlaps: lines two items share now, and an item whose lines another holds whole.
  out.push('');
  out.push('Overlaps (active lines in both; "whole" when one item’s lines are all in the other):');
  let any = false;
  for (let a = 0; a < list.items.length; a++) {
    for (let b = a + 1; b < list.items.length; b++) {
      const A = list.items[a]!;
      const B = list.items[b]!;
      const la = new Set(A.cl.lines.filter((l) => !l.paused));
      const lb = B.cl.lines.filter((l) => !l.paused);
      const both = lb.filter((l) => la.has(l)).length;
      if (!both) continue;
      any = true;
      const wholeB = both === lb.length ? `, item ${B.n} whole in item ${A.n}` : '';
      const wholeA = both === la.size ? `, item ${A.n} whole in item ${B.n}` : '';
      const byNote = lb.filter((l) => la.has(l) && (A.cl.noted.has(l) || B.cl.noted.has(l))).length;
      out.push(`  items ${A.n} and ${B.n}: ${both} lines (${byNote} by a note; ${la.size} and ${lb.length} in all)${wholeB}${wholeA}`);
    }
  }
  if (!any) out.push('  none');
  const covered = new Set(list.items.flatMap((it) => it.cl.lines.filter((l) => !l.paused)));
  const side = list.index.lines.filter((l) => l.sid === list.sid && !l.paused && (header(list.chapters.get(`${l.sid}/${l.cid}`)!, 'Orientation') === 'black' ? 'black' : 'white') === list.color);
  out.push('');
  out.push(`The study's ${side.length} active ${list.color} lines: ${side.filter((l) => covered.has(l)).length} in some item, ${side.filter((l) => !covered.has(l)).length} in none.`);
  return out.join('\n');
}

/** A link whose card the checklist finds by its own position wherever the link would show it (§5.303). */
export interface RedundantLink {
  link: IdeaLink;
  name: string;
  /** The checklist lines the link's position is on (their place in the list), each finding the card by a position of its own. */
  items: number[];
  /** Found past a note in one of them at least: the link was there to cover the note. */
  pastNote: boolean;
}

/**
 * The links that add nothing now that notes are followed (§5.303): every checklist line whose positions hold
 * the link's position finds its card by a position of the card's own; a link on no checklist line is not named
 * (it may serve a line picked later). Named, never removed: the session or the owner decides.
 */
export function redundantLinks(lists: readonly Checklist[], ideas: readonly Idea[], links: readonly IdeaLink[]): RedundantLink[] {
  const out: RedundantLink[] = [];
  for (const link of links) {
    const idea = ideas.find((i) => i.sid === link.deck && i.cid === link.cid);
    if (!idea) continue;
    const keys = (idea.pool ?? [idea]).map((i) => positionKey(i.fen));
    const items: number[] = [];
    let pastNote = false;
    let needed = false;
    for (const list of lists) {
      for (const it of list.items) {
        if (!it.own.has(link.key) && !it.noted.has(link.key)) continue;
        items.push(it.n);
        const byOwn = keys.some((k) => it.own.has(k));
        const byNote = keys.some((k) => it.noted.has(k));
        if (!byOwn && !byNote) needed = true;
        if (!byOwn && byNote) pastNote = true;
      }
    }
    if (items.length && !needed) out.push({ link, name: idea.name, items, pastNote });
  }
  return out;
}
