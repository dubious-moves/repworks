// Why a wrong move is wrong (PLAN.md §5.322): `why/<sid>/<cid>.json`, one file a chapter, written only by a
// session (scripts/why/), read by the app, never written by it:
//   { "version": 1, "study": "<sid>", "chapter": "<cid>", "positions": {
//     "<position key>": {
//       "ours": "e1c1",             our move the entry was made for: when the study plays another now, it is skipped
//       "for": "…"?,                what our move is for: shown once it is on the board (a miss answered, a move taught)
//       "others": { "h2h4": "…" }?, the same for each other move of ours the study has there (an alternative, §5.283)
//       "wrong": { "g2g4": {
//         "size": "good" | "playable" | "weaker" | "mistake" ?,   how much weaker, worked out by the script (win% at fixed nodes)
//         "line": "e5 dxe5 Nxe5"?,  what the board can play after the wrong move, the opponent's best reply first
//         "text": "…"?,             shown at once: about the wrong move, never naming ours (he is asked again)
//         "then": "…"?,             in place of `for` after this wrong move
//         "twin": { "line": "1. Nc3 d5 …", "text": "…"? }?   the look-alike where the move is right, to and with it, and why it is
//                                   right there: said when this position is asked again after it (§5.338), never naming our move here
//       } }?
//     } } }
// An entry that can't be read is left out and named; a file that can't be read is never rewritten. Pure.
import type { Position } from 'chessops/chess';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { makeSan, parseSan } from 'chessops/san';
import { isNormal } from 'chessops/types';
import { positionKeyOf, type PositionKey } from '../chess/positionKey.ts';
import { parseUciMove, standardUci } from '../chess/uci.ts';
import type { Parsed } from '../study/studyMeta.ts';

export const WHY_FORMAT = 1;

export const WHY_SIZES = ['good', 'playable', 'weaker', 'mistake'] as const;
export type WhySize = (typeof WHY_SIZES)[number];

/** The longest texts, in characters: two or three lines on a phone. */
export const WHY_MAX = 120;

export interface WhyWrong {
  size?: WhySize;
  /** SANs after the wrong move. */
  line: string[];
  text?: string;
  then?: string;
  twin?: { key: PositionKey; uci: string; line: string; text?: string };
}
export interface WhyPosition {
  key: PositionKey;
  /** Standard UCI. */
  ours: string;
  for?: string;
  /** What each other move of ours there is for, by its standard UCI. */
  others: Map<string, string>;
  wrong: Map<string, WhyWrong>;
}
export interface WhyFile {
  study: string;
  chapter: string;
  positions: Map<PositionKey, WhyPosition>;
  /** Entries left out, and why. */
  problems: string[];
}

/** How much weaker a move is, by the win% it loses against ours (Lichess's curve). */
export const sizeOf = (lost: number): WhySize => (lost <= 2 ? 'good' : lost <= 5 ? 'playable' : lost <= 10 ? 'weaker' : 'mistake');

/** Win% for the side a score is seen from (Lichess's curve). */
export const winOf = (s: { cp?: number | null; mate?: number | null }): number => (s.mate != null ? (s.mate > 0 ? 100 : 0) : 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1000, Math.min(1000, s.cp ?? 0)))) - 1));

/** A move written with its number: Black's "6...e5" (or "...e5"), White's "7. d4". */
const BLACKS = /\d+\.\.\.\s*\S+|\.\.\.\s*\S+/g;
const WHITES = /\d+\.(?!\.)\s*\S+/g;

/**
 * Whether a text names a move of ours (its SAN without x, + and #), the opponent's moves left out: with White those
 * written with "...", with Black those with a number and one dot. A pawn move is named by its square alone only where it stands as a move ("8. d4", "play d4"), which this reads as naming too.
 */
export function namesMove(text: string, san: string, side: 'white' | 'black'): boolean {
  const bare = (s: string) => s.replace(/[x+#!?=.,;:]/g, '');
  const want = bare(san);
  return text
    .replace(side === 'white' ? BLACKS : WHITES, ' ')
    .split(/[^A-Za-z0-9+#=x-]+/)
    .some((w) => bare(w) === want);
}

const positionOf = (key: string): Position | undefined => {
  const setup = parseFen(`${key} 0 1`);
  if (setup.isErr) return undefined;
  const pos = Chess.fromSetup(setup.value);
  return pos.isOk ? pos.value : undefined;
};

/** The position before a line's last move, and that move. */
function lastOf(moves: string): { key: PositionKey; uci: string } | undefined {
  const pos = Chess.default();
  let out: { key: PositionKey; uci: string } | undefined;
  for (const san of moves.replace(/\d+\.(\.\.)?/g, ' ').split(/\s+/).filter(Boolean)) {
    const move = parseSan(pos, san);
    if (!move || !isNormal(move)) return undefined;
    out = { key: positionKeyOf(pos), uci: standardUci(pos, move) };
    pos.play(move);
  }
  return out;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** `sid` and `cid` are the study and chapter its path names: a file naming others is not read. */
export function parseWhyFile(text: string, sid: string, cid: string): Parsed<WhyFile> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return { ok: false, errors: [`not JSON: ${String(error)}`] };
  }
  if (!isObject(raw)) return { ok: false, errors: ['not a JSON object'] };
  if (raw['version'] !== WHY_FORMAT) return { ok: false, errors: [`version must be ${WHY_FORMAT}, found ${JSON.stringify(raw['version'])}`] };
  if (raw['study'] !== sid || raw['chapter'] !== cid) return { ok: false, errors: [`it names ${String(raw['study'])}/${String(raw['chapter'])}, not ${sid}/${cid}`] };
  if (!isObject(raw['positions'])) return { ok: false, errors: ['positions must be an object'] };
  const out: WhyFile = { study: sid, chapter: cid, positions: new Map(), problems: [] };
  for (const [key, entry] of Object.entries(raw['positions'])) {
    const bad = (what: string) => void out.problems.push(`${key}: ${what}`);
    const pos = positionOf(key);
    if (!pos || positionKeyOf(pos) !== key) {
      bad('not a position key');
      continue;
    }
    if (!isObject(entry)) {
      bad('not an object');
      continue;
    }
    const uciOf = (v: unknown): string | undefined => {
      const move = typeof v === 'string' ? parseUciMove(pos, v) : undefined;
      return move && pos.isLegal(move) && standardUci(pos, move) === v ? v : undefined;
    };
    const words = (o: Record<string, unknown>, field: string, where = ''): string | undefined => {
      const v = o[field];
      if (v === undefined) return undefined;
      if (typeof v === 'string' && v.trim() && v.length <= WHY_MAX) return v.trim();
      bad(`${where}${field} must be 1 to ${WHY_MAX} characters`);
      return undefined;
    };
    const ours = uciOf(entry['ours']);
    if (!ours) {
      bad('ours must be a legal move in standard UCI');
      continue;
    }
    const at: WhyPosition = { key: key as PositionKey, ours, others: new Map(), wrong: new Map() };
    const forWords = words(entry, 'for');
    if (forWords) at.for = forWords;
    const others = entry['others'];
    if (others !== undefined && !isObject(others)) bad('others must be an object');
    for (const uci of Object.keys(isObject(others) ? others : {})) {
      const said = words(others as Record<string, unknown>, uci, 'others ');
      if (uciOf(uci) !== uci || uci === ours) bad(`others ${uci}: not a legal move other than ours`);
      else if (said) at.others.set(uci, said);
    }
    const oursSan = makeSan(pos, parseUciMove(pos, ours)!);
    const wrong = entry['wrong'];
    if (wrong !== undefined && !isObject(wrong)) bad('wrong must be an object');
    for (const [uci, w] of Object.entries(isObject(wrong) ? wrong : {})) {
      const where = `wrong ${uci}: `;
      const move = uciOf(uci) === uci && uci !== ours ? parseUciMove(pos, uci) : undefined;
      if (!move || !isObject(w)) {
        bad(`${where}not a legal move other than ours, or not an object`);
        continue;
      }
      const item: WhyWrong = { line: [] };
      if (w['size'] !== undefined) {
        if (WHY_SIZES.includes(w['size'] as WhySize)) item.size = w['size'] as WhySize;
        else bad(`${where}size must be one of ${WHY_SIZES.join(', ')}`);
      }
      if (w['line'] !== undefined) {
        const after = pos.clone();
        after.play(move);
        const sans = typeof w['line'] === 'string' ? w['line'].split(/\s+/).filter(Boolean) : [];
        const legal = sans.every((san) => {
          const m = parseSan(after, san);
          if (m) after.play(m);
          return !!m;
        });
        if (legal && sans.length) item.line = sans;
        else bad(`${where}line must be legal moves after it`);
      }
      const now = words(w, 'text', where);
      if (now && namesMove(now, oursSan, pos.turn)) bad(`${where}text names our move ${oursSan}`);
      else if (now) item.text = now;
      const then = words(w, 'then', where);
      if (then) item.then = then;
      if (w['twin'] !== undefined) {
        const t = isObject(w['twin']) ? w['twin'] : {};
        const last = typeof t['line'] === 'string' ? lastOf(t['line']) : undefined;
        const say = words(t, 'text', `${where}twin `);
        const names = say !== undefined && namesMove(say, oursSan, pos.turn);
        if (names) bad(`${where}twin text names our move ${oursSan}`);
        if (last && last.uci === uci && last.key !== key) item.twin = { ...last, line: t['line'] as string, ...(say && !names ? { text: say } : {}) };
        else bad(`${where}twin's line must be legal and end on this move, in another position`);
      }
      at.wrong.set(uci, item);
    }
    if (at.for || at.others.size || at.wrong.size) out.positions.set(at.key, at);
  }
  return { ok: true, value: out };
}
