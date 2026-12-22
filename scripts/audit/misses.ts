// The moves of a chapter the owner gets wrong in repertoire training (PLAN.md §5.250): read from
// every device's progress log, the repertoire move cards (`r|<position key>|<uci>`) of the chapter's
// moves of ours, each with how often it was missed, forgotten after once known, and what was played
// in its place; beside it whether the idea deck has the position as a card or on a card's lines.
// Pure: the events and the chapters come in, rows and text go out.
import { Chess, type Position } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { makeSan, parseSan } from 'chessops/san';
import { isNormal, type NormalMove } from 'chessops/types';
import { positionKeyOf } from '../../src/core/chess/positionKey.ts';
import { parseUciMove, standardUci } from '../../src/core/chess/uci.ts';
import type { DeviceEvent } from '../../src/core/progress/replay.ts';
import { header, type Chapter } from '../../src/core/study/model.ts';
import { lineOf, sansOf, visits, type TreeNode } from './study.ts';

export interface MissRow {
  /** The card: `r|<position key>|<uci>`. */
  card: string;
  /** The line from move 1 to and with the move (the shortest the chapter has). */
  line: string;
  reviews: number;
  /** Reviews graded 1 (Again). */
  missed: number;
  /** Misses after a review graded 3 or 4: forgotten once known. */
  lapses: number;
  /** The last five grades, oldest first ("13113"). */
  recent: string;
  /** The last miss, ms since the epoch. */
  lastMiss?: number;
  /** The wrong moves tried first (the review's `w`), in SAN, with their counts. */
  instead: { san: string; n: number }[];
  /** Where the idea deck has the position: "card 13b", "line of 12", or undefined. */
  deck?: string;
}

/** Listed when missed twice and in a third of its reviews or more, or forgotten twice and missed in a tenth or more. */
export interface MissRule {
  minMissed: number;
  minRate: number;
  minLapses: number;
  minLapseRate: number;
}
export const MISS_RULE: MissRule = { minMissed: 2, minRate: 1 / 3, minLapses: 2, minLapseRate: 0.1 };

export const listed = (r: MissRow, rule: MissRule = MISS_RULE): boolean =>
  r.reviews > 0 && ((r.missed >= rule.minMissed && r.missed / r.reviews >= rule.minRate) || (r.lapses >= rule.minLapses && r.missed / r.reviews >= rule.minLapseRate));

function startOf(chapter: Chapter): Position | undefined {
  const fen = header(chapter, 'FEN');
  if (!fen) return Chess.default();
  const setup = parseFen(fen);
  if (setup.isErr) return undefined;
  const pos = Chess.fromSetup(setup.value);
  return pos.isOk ? pos.value : undefined;
}

/** Every comment's clickable line from move 1, "(1. e4 d5 …)", as SANs. */
function commentLines(root: TreeNode): string[][] {
  const out: string[][] = [];
  const walk = (n: TreeNode) => {
    for (const c of n.comments) for (const m of c.matchAll(/\((1\.\s[^()]*)\)/g)) out.push(sansOf(m[1]!));
    for (const ch of n.children) walk(ch);
  };
  walk(root);
  return out;
}

/**
 * The idea deck's positions: each card's own (its FEN) by the card's number (the chapter name's
 * part before the first "."), and every position before a move on its lines, its comments' lines
 * from move 1 included.
 */
export function deckPositions(deck: readonly Chapter[]): { card: Map<string, string>; line: Map<string, string> } {
  const card = new Map<string, string>();
  const line = new Map<string, string>();
  for (const c of deck) {
    const no = (header(c, 'ChapterName') ?? c.id).split('.')[0]!.trim();
    const start = startOf(c);
    if (!start) continue;
    if (header(c, 'FEN')) card.set(positionKeyOf(start), no);
    for (const v of visits(c)) {
      const k = positionKeyOf(v.before);
      if (!line.has(k)) line.set(k, no);
    }
    for (const sans of commentLines(c.root)) {
      const pos = Chess.default();
      for (const san of sans) {
        const move = parseSan(pos, san);
        if (!move) break;
        const k = positionKeyOf(pos);
        if (!line.has(k)) line.set(k, no);
        pos.play(move);
      }
    }
  }
  return { card, line };
}

/** A repertoire move's card: castling as the cards spell it (e1c1), not as chessops does (e1a1). */
export const moveCard = (before: Position, move: NormalMove): string => `r|${positionKeyOf(before)}|${standardUci(before, move)}`;

/** The rows of the chapters' moves of ours that have a review or a miss, most missed first. */
export function missesOf(chapters: readonly Chapter[], events: readonly DeviceEvent[], deck?: ReturnType<typeof deckPositions>, since?: number): MissRow[] {
  const ours = new Map<string, { line: string; plies: number; before: Position }>();
  for (const chapter of chapters) {
    for (const v of visits(chapter)) {
      if (!v.ours) continue;
      const move = parseSan(v.before, v.node.san);
      if (!move || !isNormal(move)) continue;
      const card = moveCard(v.before, move);
      const had = ours.get(card);
      if (!had || v.path.length < had.plies) ours.set(card, { line: lineOf(chapter, v.path), plies: v.path.length, before: v.before });
    }
  }
  const grades = new Map<string, { t: number; g: number; w?: string[] }[]>();
  for (const e of events) {
    const ev = e.event as { k?: string; card?: string; g?: number; w?: string[] } | undefined;
    if (!ev || ev.k !== 'review' || typeof ev.card !== 'string' || !ours.has(ev.card) || typeof ev.g !== 'number') continue;
    if (since !== undefined && e.t < since) continue;
    let list = grades.get(ev.card);
    if (!list) grades.set(ev.card, (list = []));
    list.push({ t: e.t, g: ev.g, w: ev.w });
  }
  const rows: MissRow[] = [];
  for (const [card, list] of grades) {
    list.sort((a, b) => a.t - b.t);
    const at = ours.get(card)!;
    let known = false;
    let lapses = 0;
    let missed = 0;
    let lastMiss: number | undefined;
    const instead = new Map<string, number>();
    for (const r of list) {
      if (r.g === 1) {
        missed++;
        lastMiss = r.t;
        if (known) lapses++;
      }
      if (r.g >= 3) known = true;
      for (const uci of r.w ?? []) {
        const m = parseUciMove(at.before, uci);
        const san = m ? makeSan(at.before, m) : uci;
        instead.set(san, (instead.get(san) ?? 0) + 1);
      }
    }
    const key = card.split('|')[1]!;
    const deckAt = deck?.card.has(key) ? `card ${deck.card.get(key)}` : deck?.line.has(key) ? `line of ${deck.line.get(key)}` : undefined;
    rows.push({
      card,
      line: at.line,
      reviews: list.length,
      missed,
      lapses,
      recent: list.slice(-5).map((r) => r.g).join(''),
      lastMiss,
      instead: [...instead].map(([san, n]) => ({ san, n })).sort((a, b) => b.n - a.n),
      deck: deckAt,
    });
  }
  rows.sort((a, b) => b.missed - a.missed || b.lapses - a.lapses || b.missed / b.reviews - a.missed / a.reviews || (a.line < b.line ? -1 : 1));
  return rows;
}

const day = (ms: number | undefined) => (ms === undefined ? '' : new Date(ms).toISOString().slice(0, 10));

/** The report: a head with the counts, then a row a move (listed ones only, unless `all`). */
export function missesText(rows: readonly MissRow[], moves: number, opts: { all?: boolean; deck?: string; rule?: MissRule } = {}): string {
  const rule = opts.rule ?? MISS_RULE;
  const shown = opts.all ? rows : rows.filter((r) => listed(r, rule));
  const reviews = rows.reduce((n, r) => n + r.reviews, 0);
  const head = [
    `${moves} move(s) of ours in the chapter(s); ${rows.length} reviewed, ${reviews} review(s); ${rows.filter((r) => r.missed).length} with a miss.`,
    opts.all
      ? 'Every reviewed move, most missed first.'
      : `Listed (${shown.length}): missed ${rule.minMissed}+ times and in ${Math.round(rule.minRate * 100)}%+ of its reviews, or forgotten ${rule.minLapses}+ times after once known and missed in ${Math.round(rule.minLapseRate * 100)}%+ (--all for every reviewed move).`,
    'missed/reviews · lapses (missed after a 3 or 4) · the last five grades, oldest first (1 = a miss) · the last miss · played instead · the idea deck' + (opts.deck ? ` (${opts.deck})` : ''),
  ];
  const body = shown.map((r) => {
    const instead = r.instead.length ? r.instead.map((x) => `${x.san}${x.n > 1 ? ` ×${x.n}` : ''}`).join(', ') : '-';
    return `${r.missed}/${r.reviews}\tL${r.lapses}\t${r.recent}\t${day(r.lastMiss) || '-'}\t${instead}\t${r.deck ?? (opts.deck ? 'not in the deck' : '-')}\n  ${r.line}`;
  });
  return [...head, '', ...body].join('\n');
}
