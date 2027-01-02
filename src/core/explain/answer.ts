// Claude's answer read and tested (PLAN.md §5.342): each sentence by its own words, its claims, and its line, so that what
// fails is known by what it says; and what is left written as a card's note is (§5.91). Pure: the engine is passed in.
import type { Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import type { Color, Role } from 'chessops/types';
import { parseSquare } from 'chessops/util';
import { pvToSan } from '../engine/uci.ts';
import type { Brush, Shape } from '../study/model.ts';
import { engineUci, play, positionClaim, testEach, winFor, wordProblems, type Searching } from './claims.ts';
import { numberedLine, SENTENCES_MAX, TEXT_MAX } from './prompt.ts';

export interface Sentence {
  text: string;
  claims: string[];
  /** SANs from B; a move the other side gets wrong on purpose ends in `?`. */
  line: string[];
}
export interface Answer {
  look: string[];
  sentences: Sentence[];
  draw: string[];
}

const strings = (x: unknown): string[] => (Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string').map((s) => s.trim()).filter(Boolean) : []);

/** The answer as it came, or undefined when it has no such form. */
export function readAnswer(json: unknown): Answer | undefined {
  if (!json || typeof json !== 'object') return undefined;
  const a = json as Record<string, unknown>;
  if (!Array.isArray(a['sentences'])) return undefined;
  const sentences = a['sentences'].flatMap((s: unknown): Sentence[] => {
    const x = (s ?? {}) as Record<string, unknown>;
    if (typeof x['text'] !== 'string' || !x['text'].trim()) return [];
    const line = typeof x['line'] === 'string' ? x['line'] : '';
    return [{ text: x['text'].trim().replace(/\s+/g, ' '), claims: strings(x['claims']), line: line.replace(/\d+\.(\.\.)?/g, ' ').split(/[\s,]+/).filter(Boolean) }];
  });
  return { look: strings(a['look']), sentences: sentences.slice(0, SENTENCES_MAX), draw: strings(a['draw']) };
}

/** What a sentence is tested on. */
export interface Tested {
  before: Position;
  good: string;
  weak?: string | undefined;
  side: Color;
  search: Searching;
}

const bare = (san: string) => san.replace(/[+#!?]/g, '');

/** The position a name stands for (B, O or W, then `>` and moves); throws at one that can't be had. */
export function placeAt(t: Tested, name: string): Position {
  const [base, moves = ''] = name.trim().split('>');
  if (base === 'B') return play(moves, t.before);
  if (base === 'O') return play(moves, play(t.good, t.before));
  if (base === 'W' && t.weak) return play(moves, play(t.weak, t.before));
  throw new Error(`${name}: no such position here`);
}

const ROLES: Record<string, Role> = { pawn: 'pawn', knight: 'knight', bishop: 'bishop', rook: 'rook', queen: 'queen', king: 'king' };
const PIECE = Object.keys(ROLES).join('|');

/** The pieces a text names with their squares: "the f6-knight", "the knight on f6". */
export function piecesNamed(text: string): { role: Role; square: string }[] {
  return [
    ...[...text.matchAll(new RegExp(String.raw`\b([a-h][1-8])[- ](${PIECE})\b`, 'g'))].map((m) => ({ role: ROLES[m[2]!]!, square: m[1]! })),
    ...[...text.matchAll(new RegExp(String.raw`\b(${PIECE}) on ([a-h][1-8])\b`, 'g'))].map((m) => ({ role: ROLES[m[1]!]!, square: m[2]! })),
  ];
}

/** Words that say something a claim can prove, and the claims that do. */
const NEEDS: { said: RegExp; claims: string[] }[] = [
  { said: /\bpin(s|ned|ning)?\b/i, claims: ['pin', 'nopin'] },
  { said: /\b(un(defended|guarded|protected)|hang(s|ing)?|loose|en prise)\b/i, claims: ['loose', 'only'] },
  { said: /\b(mates?|mated|mating|checkmate)\b/i, claims: ['mate', 'mateafter'] },
  { said: /\b(wins?|winning|loses?|losing|costs?|drops?|gives? up|gains?|nets?)\b[^.]{0,24}\b(pawns?|piece|knight|bishop|rook|queen|exchange|material)\b/i, claims: ['nets', 'gain'] },
  { said: /\b(forced|only move|nothing else|no other)\b/i, claims: ['clear', 'mateafter', 'mate', 'only', 'check'] },
];

/** How far under the best a line's move may be, in points of winning chances. */
export const LINE_LOOSE = 7;

/** What is wrong with a sentence, each said so that Claude can put it right; none: it is shown. */
export async function sentenceProblems(s: Sentence, t: Tested): Promise<string[]> {
  const out: string[] = [];
  const good = play(t.good, t.before);
  const weak = t.weak ? play(t.weak, t.before) : undefined;
  const places = [t.before, good, ...(weak ? [weak] : [])];

  // Its line: legal from B, and no move in it a mistake unless it says so.
  const lineEnds: Position[] = [];
  const pos = t.before.clone();
  for (const [i, said] of s.line.entries()) {
    const shown = said.endsWith('?');
    const san = bare(said);
    const move = parseSan(pos, san);
    if (!move) {
      out.push(`its line: ${said} is not legal after ${numberedLine(t.before, s.line.slice(0, i)) || 'B'}`);
      break;
    }
    if (i > 0 && !shown) {
      const fen = makeFen(pos.toSetup());
      const uci = engineUci(pos, san);
      const best = (await t.search(fen, {}))[0];
      const it = best?.pv[0] === uci ? best : (await t.search(fen, { moves: [uci] }))[0];
      if (!best || !it) out.push(`its line: ${said} could not be checked`);
      else {
        const lost = winFor(best, pos.turn) - winFor(it, pos.turn);
        if (lost > LINE_LOOSE) out.push(`its line: ${numberedLine(pos, [san])} is a mistake there (${lost.toFixed(0)} points); the best is ${sanOf(pos, best.pv[0])}`);
      }
    }
    pos.play(move);
    lineEnds.push(pos.clone());
  }

  out.push(...wordProblems(s.text, s.claims, TEXT_MAX, [...places, ...lineEnds]));

  // Its claims.
  const verdicts = await testEach(s.claims, (claim) => positionClaim(claim, { at: (p) => placeAt(t, p), side: t.side, search: t.search }));
  out.push(...verdicts.filter((v) => !v.ok).map((v) => `false claim "${v.claim}": ${v.how}`));

  // Each square it speaks of is in a claim or its line.
  const proof = `${s.claims.join(' ')} ${s.line.join(' ')} ${t.good} ${t.weak ?? ''}`;
  for (const sq of new Set(s.text.match(/(?<![a-z])[a-h][1-8](?!\d)|(?<=[NBRQKx])[a-h][1-8]/g) ?? [])) if (!proof.includes(sq)) out.push(`${sq} is named, and no claim or line has it`);

  // A piece named with its square stands there in one of its positions.
  const seen = [...places, ...lineEnds];
  for (const c of s.claims) {
    for (const p of c.split(/\s+/).slice(1)) {
      if (!/^[BOW](>|$)/.test(p)) continue;
      try {
        seen.push(placeAt(t, p));
      } catch {
        // Said already, as a false claim.
      }
    }
  }
  for (const p of piecesNamed(s.text)) if (!seen.some((x) => x.board.getRole(parseSquare(p.square)!) === p.role)) out.push(`no ${p.role} stands on ${p.square}`);

  // Words that need their own claim.
  const words = new Set(s.claims.map((c) => c.split(/\s+/)[0]!));
  for (const n of NEEDS) {
    const said = n.said.exec(s.text);
    if (said && !n.claims.some((c) => words.has(c))) out.push(`"${said[0]}" needs a claim: ${n.claims.join(' or ')}`);
  }
  return out;
}

const sanOf = (pos: Position, uci: string | undefined): string => (uci && pvToSan(pos, [uci])[0]) || '?';

const BRUSH: Record<string, Brush> = { G: 'green', R: 'red', B: 'blue', Y: 'yellow' };

/** The arrows and circles that can be drawn on B: an arrow starts at a piece there. */
export function readShapes(draw: readonly string[], before: Position): Shape[] {
  const out: Shape[] = [];
  for (const d of draw) {
    const m = /^([GRBY])([a-h][1-8])([a-h][1-8])?$/.exec(d.trim());
    if (!m || out.length >= 4) continue;
    if (m[3] && (m[3] === m[2] || !before.board.occupied.has(parseSquare(m[2]!)!))) continue;
    out.push({ brush: BRUSH[m[1]!]!, orig: m[2]!, ...(m[3] ? { dest: m[3] } : {}) } as Shape);
  }
  return out;
}

/** A sentence as a comment holds it: its words, then its line in parentheses, clickable (§5.12). */
export const sentenceText = (s: Pick<Sentence, 'text' | 'line'>, before: Position): string => `${s.text}${s.line.length ? ` (${numberedLine(before, s.line)})` : ''}`;
