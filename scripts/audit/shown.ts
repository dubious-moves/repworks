// What a comment shows against what the study drills (PLAN.md §5.324), two faults no check looked for until 2026-12-23:
//
// 1. DRILLED AND SHOWN: a clickable line whose every move is also drilled, right below the commented move (or beside it, an
//    alternative). His rule of 2026-12-13 (rules.md section 4): "If an old clickable line is now drilled, the clickable line
//    (and related text probably) should always be removed." A line that goes on past the drilled moves shows something they
//    do not: it is counted (`further`), no fault. A branch inside a line is read on its own.
// 2. ANOTHER MOVE: a comment that shows, unmarked, another move of ours than the study drills at that same position, by any
//    move order of any chapter: he learns two answers to one position. Every drilled branch of a choice counts as the drilled
//    move (choices.ts). No fault: a move marked ?!, ? or ?? (shown as what not to play), and a line that sets the other move
//    beside the drilled one in the reader's sight: it starts where the commented move was played ("9. g4!? e5 …" at 9. Nf3),
//    or before it with the move marked "!?" ("8. exd5!? …" at 7... e6: said to be another try), or it branches off a line that
//    plays the drilled move there. The other way round is a fault too (`marked`): a move the study drills, marked as bad in a
//    comment (his alternative 8. h4 beside "8. h4?!").
//    The words are read in one form only, the reply and our answer side by side: "Against ...Ne4, b4 hits the queen" where
//    10. exd4 is drilled (`sentence`). The looser reader of `judge --check` (sentence.ts) was tried here on 2026-12-23: 15
//    sentences of the repertoire, none a fault (a move of a later position, a comparison, a move said not to be played).
//
// Pure: chapters in, findings out. Nothing is judged: which side is right (the comment or the drilled move) is a session's.
import type { Position } from 'chessops/chess';
import { makeSan, makeSanAndPlay, parseSan } from 'chessops/san';
import { positionKeyOf, type PositionKey } from '../../src/core/chess/positionKey.ts';
import { NULL_SAN, playedLines, sansFromStart, type PlayedLine } from '../../src/core/repertoire/lines.ts';
import type { Chapter } from '../../src/core/study/model.ts';
import { mistakeMark } from './clickables.ts';
import { chapterName, lineOf, sideOf, visits, type TreeNode, type Visit } from './study.ts';

export interface DrilledShown {
  cid: string;
  chapter: string;
  /** The commented move's line, from move 1. */
  line: string;
  /** The clickable line as written, parentheses included, and which of the comment's lines it is. */
  text: string;
  index: number;
}

export interface OtherMove {
  cid: string;
  chapter: string;
  line: string;
  /** What the comment shows there: the clickable line as written, or the sentence. */
  text: string;
  kind: 'line' | 'marked' | 'sentence';
  /** The position both speak of, as the comment reaches it. */
  at: string;
  /** The comment's move there, and the drilled one(s) with a line that drills it. */
  shown: string;
  drilled: string[];
  drilledAt: string;
}

const bare = (s: string) => s.replace(/[+#!?]/g, '');
const samePosition = (a: Position, b: Position) => JSON.stringify(a.toSetup()) === JSON.stringify(b.toSetup());
/** Where the outermost line starts, as a path of the chapter: after the commented move, or before it. */
const startPath = (v: Visit, p: PlayedLine): string[] => (samePosition(p.lead?.positions[0] ?? p.positions[0]!, v.after) ? v.path : v.path.slice(0, -1));

/** How many of `sans` stand in the tree below `node`, one after another. */
function drilledPlies(node: TreeNode, sans: readonly string[]): number {
  let n = node;
  for (let i = 0; i < sans.length; i++) {
    const next = n.children.find((c) => bare(c.san) === bare(sans[i]!));
    if (!next) return i;
    n = next;
  }
  return sans.length;
}

/**
 * The clickable lines (two moves or more) drilled whole below the same move, and how many lines start on a drilled reply and
 * answer it but go on past what is drilled.
 */
export function drilledAndShown(chapters: readonly Chapter[]): { whole: DrilledShown[]; further: DrilledShown[] } {
  const whole: DrilledShown[] = [];
  const further: DrilledShown[] = [];
  for (const chapter of chapters) {
    for (const v of visits(chapter)) {
      for (const text of v.node.comments) {
        playedLines(text, v.after, v.before).forEach((p, index) => {
          const lead = p.lead?.sans ?? [];
          if (!p.placed || p.sans.length < 2 || p.sans.length < p.line.moves.length || p.sans.includes(NULL_SAN) || lead.includes(NULL_SAN)) return;
          const from = samePosition(p.lead?.positions[0] ?? p.positions[0]!, v.after) ? v.node : v.parent;
          const n = drilledPlies(from, sansFromStart(p)) - lead.length;
          const found: DrilledShown = { cid: chapter.id, chapter: chapterName(chapter), line: lineOf(chapter, v.path), text: text.slice(p.line.from, p.line.to), index };
          if (n === p.sans.length) whole.push(found);
          else if (n >= 2) further.push(found);
        });
      }
    }
  }
  return { whole, further };
}

/** What the study plays at a position of ours: every branch, and a line that drills one. */
interface Drilled {
  sans: string[];
  line: string;
}

/** Every position with a move of ours: the moves drilled there (all branches of a choice), and a line that drills one. */
export function drilledMoves(chapters: readonly Chapter[]): Map<PositionKey, Drilled> {
  const out = new Map<PositionKey, Drilled>();
  for (const chapter of chapters) {
    for (const v of visits(chapter)) {
      if (!v.ours) continue;
      const key = positionKeyOf(v.before);
      const at = out.get(key);
      if (!at) out.set(key, { sans: [v.node.san], line: lineOf(chapter, v.path) });
      else if (!at.sans.some((s) => bare(s) === bare(v.node.san))) at.sans.push(v.node.san);
    }
  }
  return out;
}

/** The comments that show another move of ours than the study drills at the same position, or mark the drilled one as bad. */
export function otherThanDrilled(chapters: readonly Chapter[]): OtherMove[] {
  const drilled = drilledMoves(chapters);
  const out: OtherMove[] = [];
  for (const chapter of chapters) {
    const side = sideOf(chapter);
    for (const v of visits(chapter)) {
      const here = { cid: chapter.id, chapter: chapterName(chapter), line: lineOf(chapter, v.path) };
      const before = positionKeyOf(v.before);
      for (const text of v.node.comments) {
        const lines = playedLines(text, v.after, v.before);
        // The positions where a line of this comment plays the drilled move: a branch off it is a comparison, in sight.
        const right = new Set<PositionKey>();
        lines.forEach((p) =>
          p.sans.forEach((san, i) => {
            const pos = p.positions[i]!;
            if (san === NULL_SAN || pos.turn !== side) return;
            const key = positionKeyOf(pos);
            if (!mistakeMark(p.line.moves[i]?.glyph) && drilled.get(key)?.sans.some((s) => bare(s) === bare(san))) right.add(key);
          }),
        );
        for (const p of lines) {
          for (let i = 0; i < p.sans.length; i++) {
            const pos = p.positions[i]!;
            const san = p.sans[i]!;
            if (san === NULL_SAN) break;
            if (pos.turn !== side) continue;
            const key = positionKeyOf(pos);
            const at = drilled.get(key);
            const marked = mistakeMark(p.line.moves[i]?.glyph);
            const same = at?.sans.some((s) => bare(s) === bare(san)) ?? false;
            const kind = at && marked && same ? 'marked' : at && !marked && !same && key !== before && !right.has(key) && !(i === 0 && !p.lead && p.line.moves[0]?.glyph === '!?') ? 'line' : undefined;
            if (at && kind) out.push({ ...here, text: text.slice(p.line.from, p.line.to), kind, at: lineOf(chapter, [...startPath(v, p), ...(p.lead?.sans ?? []), ...p.sans.slice(0, i)]), shown: `${san}${p.line.moves[i]?.glyph ?? ''}`, drilled: at.sans, drilledAt: at.line });
            // Past a move not to play, or one the study does not play, the line is no longer the study's.
            if (marked || (at && !same)) break;
          }
        }
        if (!v.ours) continue;
        for (const w of answersInWords(text, v.after)) {
          const at = drilled.get(w.key);
          if (!at || at.sans.some((s) => bare(s) === bare(w.ours))) continue;
          out.push({ ...here, text: w.text, kind: 'sentence', at: lineOf(chapter, [...v.path, w.reply]), shown: w.ours, drilled: at.sans, drilledAt: at.line });
        }
      }
    }
  }
  return out;
}

const MOVE = String.raw`(?:O-O-O|O-O|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8]|[a-h][1-8])[+#]?`;
const REPLY = String.raw`(?:(\d+)\s*)?(?:\.\.\.|…)\s*(${MOVE})`;
const REPLIES = String.raw`${REPLY}(?:(?:,\s*|,?\s+(?:or|and)\s+)${REPLY})*`.replace(/\((?!\?)/g, '(?:');
const ANSWERED = new RegExp(String.raw`(${MOVE}\s+)?\bagainst\s+(${REPLIES})\s*[,:]\s*(?:(\d+)\.\s*)?(${MOVE})(?![A-Za-z0-9])`, 'gi');

/**
 * The answers a comment gives in words, each reply with our answer right after it: "Against ...Ne4, b4 hits the queen",
 * "against ...a6 or ...h6, 8. Nf3". "g4 against ...O-O, a3 against the rest" gives its answer first and is not read. A reply
 * not legal after the commented move, or an answer not legal after the reply, says nothing here, nor does one with another
 * move's number (the sentence speaks of a later position). The clickable lines are left out: they are read as lines.
 */
function answersInWords(text: string, after: Position): { reply: string; ours: string; key: PositionKey; text: string }[] {
  let prose = text;
  for (let i = 0; i < 5; i++) prose = prose.replace(/\([^()]*\)/g, ' ');
  const out: { reply: string; ours: string; key: PositionKey; text: string }[] = [];
  for (const m of prose.matchAll(ANSWERED)) {
    if (m[1]) continue;
    for (const r of m[2]!.matchAll(new RegExp(REPLY, 'g'))) {
      const pos = after.clone();
      if (r[1] && Number(r[1]) !== pos.fullmoves) continue;
      const move = parseSan(pos, r[2]!);
      if (!move) continue;
      const reply = makeSanAndPlay(pos, move);
      if (m[3] && Number(m[3]) !== pos.fullmoves) continue;
      const answer = parseSan(pos, m[4]!);
      if (answer) out.push({ reply, ours: makeSan(pos, answer), key: positionKeyOf(pos), text: m[0] });
    }
  }
  return out;
}
