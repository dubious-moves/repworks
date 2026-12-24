// A lesson's rule against every position it speaks of (PLAN.md §5.324). A summary is easily wider than the moves it covers
// ("when ...Bb4 pins the knight, Ne2"): second readers found that to be most of the faults in new lessons. Where the rule can
// be said in the form below, a session writes it down once, in the data repo's `notes/<study id>/lesson-rules/<lesson id>.txt`,
// and `check.ts` runs it over the study at every check: also when a move of the repertoire changed after the lesson was made.
//
//   # Against ...O-O, ...c6 and ...a6 g4, against everything else a3.        a remark
//   below 1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bb4 5. Ne2 moves 6             where it holds: our moves below this position (by
//                                                                            any order), of these numbers ("moves 5-7"; left
//                                                                            out: every move); several lines add up
//   only c3=N !g7=-                                                          of those, only where all of this is true
//   g4 if last=O-O or last=c6 or last=a6                                     the first line that fits gives the move
//   a3                                                                       no "if": in every other case
//   but 1. Nc3 … 9. h4 | the lesson names it on its third step               a position of ours the lesson itself excepts
//
// A condition: `d6=b` (a FEN letter, `-` for empty, `d6=b/q` for either), `last=Bb4` (the opponent's last move), `!` before
// it for "not"; conditions side by side must all hold, `or` parts groups. "Bd3/Qd3 if …" takes either move.
import type { Position } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { parseSquare, roleToChar } from 'chessops/util';
import { positionKeyOf } from '../../src/core/chess/positionKey.ts';
import type { Chapter } from '../../src/core/study/model.ts';
import { startPosition } from '../../src/core/study/tree.ts';
import { drilledMoves } from '../audit/shown.ts';
import { lineOf, sansOf, visits } from '../audit/study.ts';

type Condition = (pos: Position, last: string | undefined) => boolean;
export interface LessonRule {
  below: { line: string; from: number; to: number }[];
  only: Condition[];
  answers: { sans: string[]; when: Condition; text: string }[];
  but: string[];
}

const bare = (s: string) => s.replace(/[+#!?]/g, '');
const SAN = /^(?:O-O-O|O-O|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?)[+#]?$/;

function conditions(text: string): Condition {
  const groups = text.trim().split(/\s+or\s+/).map((g) => g.trim().split(/\s+/).map(one));
  return (pos, last) => groups.some((g) => g.every((c) => c(pos, last)));
}

function one(text: string): Condition {
  if (text.startsWith('!')) {
    const c = one(text.slice(1));
    return (pos, last) => !c(pos, last);
  }
  const [name, value] = text.split('=');
  if (name === 'last' && value && value.split('/').every((s) => SAN.test(s))) return (_, last) => last !== undefined && value.split('/').map(bare).includes(bare(last));
  const square = name === undefined ? undefined : parseSquare(name);
  if (square === undefined || !value || !/^(?:[pnbrqkPNBRQK-])(?:\/[pnbrqkPNBRQK-])*$/.test(value)) throw new Error(`"${text}" is no condition (d6=b, d6=-, last=Bb4, ! before it)`);
  return (pos) => {
    const piece = pos.board.get(square);
    const letter = !piece ? '-' : piece.color === 'white' ? roleToChar(piece.role).toUpperCase() : roleToChar(piece.role);
    return value.split('/').includes(letter);
  };
}

/** The rule of a file; throws with the line at fault. */
export function parseRule(text: string): LessonRule {
  const rule: LessonRule = { below: [], only: [], answers: [], but: [] };
  text.split('\n').forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    try {
      const below = /^below\s+(.*?)(?:\s+moves\s+(\d+)(?:-(\d+))?)?$/.exec(line);
      const answer = /^(\S+?)(?:\s+if\s+(.+))?$/.exec(line);
      if (below) rule.below.push({ line: below[1]!, from: Number(below[2] ?? 1), to: Number(below[3] ?? below[2] ?? Infinity) });
      else if (line.startsWith('only ')) rule.only.push(conditions(line.slice(5)));
      else if (line.startsWith('but ')) {
        const [at, why] = line.slice(4).split('|');
        if (!why?.trim()) throw new Error('"but <line> | <where the lesson names it>" is wanted');
        rule.but.push(at!.trim());
      } else if (answer && answer[1]!.split('/').every((s) => SAN.test(s))) rule.answers.push({ sans: answer[1]!.split('/').map(bare), when: answer[2] ? conditions(answer[2]) : () => true, text: line });
      else throw new Error('not read');
    } catch (e) {
      throw new Error(`line ${i + 1}, "${line.slice(0, 80)}": ${(e as Error).message}`);
    }
  });
  if (!rule.below.length || !rule.answers.length) throw new Error('a rule needs a "below" line and at least one move');
  return rule;
}

export interface RuleRun {
  /** Positions the rule speaks of, and those where it gives a move the study drills. */
  positions: number;
  right: number;
  /** Where it gives another. */
  wrong: { line: string; says: string; drilled: string[] }[];
  /** `but` lines the rule gets right by itself, or that name no such position. */
  idle: string[];
  /** A `below` line the study does not reach. */
  lost: string[];
}

export function runRule(rule: LessonRule, chapters: readonly Chapter[]): RuleRun {
  const drilled = drilledMoves(chapters);
  const keyOf = (line: string): string | undefined => {
    const pos = chapters[0] && startPosition(chapters[0])?.clone();
    if (!pos) return undefined;
    for (const san of sansOf(line)) {
      const move = parseSan(pos, san);
      if (!move) throw new Error(`${line}: ${san} can't be played`);
      pos.play(move);
    }
    return positionKeyOf(pos);
  };
  const roots = rule.below.map((b) => ({ ...b, key: keyOf(b.line) }));
  const but = new Map(rule.but.map((line) => [keyOf(line)!, line]));
  const reached = new Set<string>();
  const used = new Set<string>();
  const seen = new Set<string>();
  const out: RuleRun = { positions: 0, right: 0, wrong: [], idle: [], lost: [] };
  for (const chapter of chapters) {
    // The roots each path has gone through: a visit comes after its parent's.
    const through = new Map<string, Set<string>>();
    for (const v of visits(chapter)) {
      const key = positionKeyOf(v.before);
      const passed = new Set(through.get(v.path.slice(0, -1).join(' ')));
      for (const r of roots) if (r.key === key) passed.add(r.key);
      for (const r of roots) if (r.key === positionKeyOf(v.after)) reached.add(r.key);
      for (const k of passed) reached.add(k);
      through.set(v.path.join(' '), passed);
      if (!v.ours || seen.has(key)) continue;
      const n = v.before.fullmoves;
      if (!roots.some((r) => r.key !== undefined && passed.has(r.key) && n >= r.from && n <= r.to)) continue;
      const last = v.path.at(-2);
      if (!rule.only.every((c) => c(v.before, last))) continue;
      const answer = rule.answers.find((a) => a.when(v.before, last));
      if (!answer) continue;
      seen.add(key);
      out.positions++;
      const ours = drilled.get(key)!.sans;
      const right = ours.some((s) => answer.sans.includes(bare(s)));
      if (but.has(key) && !right) used.add(key);
      if (right || but.has(key)) out.right += right ? 1 : 0;
      else out.wrong.push({ line: lineOf(chapter, v.path.slice(0, -1)), says: answer.sans.join(' or '), drilled: ours });
    }
  }
  out.idle = [...but].filter(([k]) => !used.has(k)).map(([, line]) => line);
  out.lost = roots.filter((r) => r.key === undefined || !reached.has(r.key)).map((r) => r.line);
  return out;
}

