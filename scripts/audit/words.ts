// What a comment says in words, tested where a machine can (PLAN.md §5.324). The owner's corrections of wording
// (corrections.md, "Wording") name three kinds of false sentence a script can find:
//
// - `piece`: a piece named by a square it does not stand on, in the commented position or any the comment or the moves below
//   it reach. His "'c8-bishop on f5' reads wrong" (2026-11-27); found so in 2026-12-24: "lining up with the bishop on h7".
// - `hits`: "the d5-pawn hits e4", "only the d5-pawn hits e4", untrue on the board. His rule for e4 (2026-11-25) hangs on
//   those words: "nothing but the d5-pawn can hit e4"; a comment said it with Black's bishop on g6 looking at e4.
// - `everything`: a move said to answer every reply ("g5 next, as against everything", "against the other replies g4"),
//   where the study drills another answer to a reply the comment does not name.
//
// A finding is something to read, not a verdict: a comment may speak of another line's position ("f3 is for the lines with
// our e-pawn on e3"). So `check` lists them and holds no batch to a number. Pure.
import { attacks } from 'chessops/attacks';
import type { Position } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import type { Role } from 'chessops/types';
import { parseSquare } from 'chessops/util';
import { positionKeyOf } from '../../src/core/chess/positionKey.ts';
import { playedLines } from '../../src/core/repertoire/lines.ts';
import type { Chapter } from '../../src/core/study/model.ts';
import { drilledMoves } from './shown.ts';
import { chapterName, lineOf, visits, type TreeNode } from './study.ts';

export interface WordFinding {
  cid: string;
  chapter: string;
  line: string;
  kind: 'piece' | 'hits' | 'everything';
  /** The words at fault, and why. */
  text: string;
  why: string;
}

/** How many moves below the commented one its words may speak of. */
const BELOW = 6;
const PIECE = 'pawn|knight|bishop|rook|queen|king';
const SAN = String.raw`(?:O-O-O|O-O|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8]|[a-h][1-8])`;
const HITS = 'hits?|guards?|covers?|protects?|attacks?|defends?';
const STANDS = new RegExp(String.raw`\b([a-h][1-8])[- ](${PIECE})\b(?! ending)|\b(${PIECE}) on ([a-h][1-8])\b`, 'g');
const ONLY = new RegExp(String.raw`\bonly (?:the )?(?:([a-h][1-8])[- ])?(${PIECE}) (?:can )?(${HITS})(?: the)? ([a-h][1-8])\b`, 'g');
const HIT = new RegExp(String.raw`\b([a-h][1-8])[- ](${PIECE}) (?:still |also |now )?(?:${HITS})(?: the)? ([a-h][1-8])\b`, 'g');
const EVERYTHING = new RegExp(String.raw`\bagainst (?:everything(?: else)?|every other \w+|all (?:the )?(?:others|other \w+)|the (?:other (?:replies|moves)|others|rest))\b`, 'i');
const bare = (s: string) => s.replace(/[+#!?]/g, '');

function proseOf(text: string): string {
  let out = text;
  for (let i = 0; i < 5; i++) out = out.replace(/\([^()]*\)/g, ' ');
  return out.replace(/\s+/g, ' ');
}

function below(node: TreeNode, pos: Position, depth: number, out: Position[]): void {
  for (const child of node.children) {
    const move = parseSan(pos, child.san);
    if (!move) continue;
    const next = pos.clone();
    next.play(move);
    out.push(next);
    if (depth > 1) below(child, next, depth - 1, out);
  }
}

const standsOn = (p: Position, square: string, role: string) => p.board.get(parseSquare(square)!)?.role === role;
const reaches = (p: Position, from: number, to: string) => attacks(p.board.get(from)!, from, p.board.occupied).has(parseSquare(to)!);

export function wordFindings(chapters: readonly Chapter[]): WordFinding[] {
  const drilled = drilledMoves(chapters);
  const out: WordFinding[] = [];
  for (const chapter of chapters) {
    for (const v of visits(chapter)) {
      for (const text of v.node.comments) {
        const prose = proseOf(text);
        const say = (kind: WordFinding['kind'], words: string, why: string) => out.push({ cid: chapter.id, chapter: chapterName(chapter), line: lineOf(chapter, v.path), kind, text: words, why });
        const seen: Position[] = [v.before, v.after, ...playedLines(text, v.after, v.before).flatMap((l) => l.positions)];
        below(v.node, v.after, BELOW, seen);

        for (const m of prose.matchAll(STANDS)) {
          const [square, role] = m[1] ? [m[1], m[2]!] : [m[4]!, m[3]!];
          if (!seen.some((p) => standsOn(p, square, role))) say('piece', m[0], `no ${role} stands on ${square} here, in the comment's lines or in the moves below`);
        }
        for (const m of prose.matchAll(ONLY)) {
          const [, square, role, , to] = m as unknown as [string, string | undefined, Role, string, string];
          const alone = seen.some((p) =>
            (['white', 'black'] as const).some((color) => {
              const by = [...p.board[color]].filter((s) => reaches(p, s, to));
              return by.length === 1 && p.board.get(by[0]!)!.role === role && (square === undefined || by[0] === parseSquare(square));
            }),
          );
          if (!alone) say('hits', m[0], `another piece of that side reaches ${to} too, or the ${role} does not`);
        }
        for (const m of prose.matchAll(HIT)) {
          const [, square, role, to] = m as unknown as [string, string, string, string];
          if (seen.some((p) => standsOn(p, square, role)) && !seen.some((p) => standsOn(p, square, role) && reaches(p, parseSquare(square)!, to))) say('hits', m[0], `the ${square}-${role} does not reach ${to}`);
        }
        if (!v.ours) continue;
        const named = new Set([...prose.matchAll(new RegExp(String.raw`(?:\.\.\.|…)\s*(${SAN})`, 'g'))].map((m) => bare(m[1]!)));
        for (const part of prose.split(/(?<=[.;:])(?<!\.\.)(?<!\b\d+\.)\s/)) {
          if (!EVERYTHING.test(part)) continue;
          const answers = [...part.matchAll(new RegExp(String.raw`(?<![.…\w-]|\.\.\.\s)(${SAN})(?![\w-])`, 'g'))].map((m) => bare(m[1]!));
          if (!answers.length) continue;
          const other: string[] = [];
          for (const reply of v.node.children) {
            if (named.has(bare(reply.san))) continue;
            const move = parseSan(v.after, reply.san);
            if (!move) continue;
            const pos = v.after.clone();
            pos.play(move);
            const ours = drilled.get(positionKeyOf(pos))?.sans;
            const legal = answers.filter((a) => parseSan(pos, a));
            if (ours && legal.length && !ours.some((o) => legal.includes(bare(o)))) other.push(`${reply.san} is met by ${ours.join(' or ')}`);
          }
          if (other.length) say('everything', part.trim(), `drilled otherwise, and not named: ${other.join(', ')}`);
        }
      }
    }
  }
  return out;
}
