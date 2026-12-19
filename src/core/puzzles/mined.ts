// Puzzles mined from simulated games (PLAN.md §5.298, §5.299): `puzzles/<repertoire sid>.json` in the
// data repo, written only by a batch (`scripts/audit/puzzlerun.ts app-export`), read by the app with
// the study, never written or merged by it. A batch replaces the file whole, or adds its puzzles to it
// (`app-export --merge`, §5.302): then `batch` is the list of the batches whose puzzles it holds, oldest
// first, and each entry may name its own (`"batch"`). The owner's format (2026-12-19, "Yes, as proposed"):
//
//   { "version": 1, "study": "<sid>", "batch": "<batch name>" | ["<batch name>", …],
//     "puzzles": [ { "id": "sim-<8 hex>", "fen", "moves": [UCI…], "previousFen", "previousMove",
//                    "rating", "themes": [Lichess's names], "color": "w"|"b", "anchor": "<position key>",
//                    "chapter": "<cid>", "ply" }, … ] }
//
// Each entry is puzzle-explorer-data's body (`PuzzleBody`: `fen` the solver's position, `moves[0]` the
// solver's move) with the index entry's fields beside it, so `readyPuzzle` takes it as it takes a
// Lichess puzzle. `color` solves; `ply` is the game's ply at the puzzle; `anchor` the last repertoire
// position the game passed, `chapter` its chapter. An id is `sim-` and eight hex characters, which a
// Lichess id (five letters and digits) can never be, so `z|sim-…` cards keep apart from Lichess's.
//
// The pool (the owner's word of 2026-12-19, "Join the same pool"): mined puzzles join Lichess's in the
// storm at the same share, filtered by the scope as Lichess's are (`inPlaces`). A puzzle the opponent
// solves ("what Black threatens" in a White repertoire, his "Yes, behind a setting") is dealt only with
// that setting on; Lichess's stay the repertoire side's. Pure.
import type { Color } from 'chessops/types';
import { isId } from '../study/ids.ts';
import type { Parsed } from '../study/studyMeta.ts';
import { positionOf } from '../storm/walk.ts';
import { puzzlePlies, readyPuzzle, type ReadyPuzzle } from './puzzles.ts';

export const MINED_FORMAT = 1;
/** A mined puzzle's id: `sim-` and eight hex. */
export const MINED_ID = /^sim-[0-9a-f]{8}$/;
export const isMinedId = (id: string): boolean => MINED_ID.test(id);

export interface MinedPuzzle {
  id: string;
  fen: string;
  moves: string[];
  previousFen: string;
  previousMove: string;
  rating: number;
  themes: string[];
  color: 'w' | 'b';
  anchor: string;
  /** The chapter id (without the study's). */
  chapter: string;
  ply: number;
  /** The batch that mined it, in a file that holds more than one (§5.302). */
  batch?: string;
}

export interface MinedFile {
  version: 1;
  study: string;
  /** The batch that wrote the file, or the batches whose puzzles it holds (a merged file, §5.302), oldest first. */
  batch: string | string[];
  puzzles: MinedPuzzle[];
  /** Entries left out, and why. */
  problems: string[];
}

const isName = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
/** A position key: a FEN's first four fields. */
const KEY = /^[1-8pnbrqkPNBRQK/]+ [wb] (-|[KQkqA-Ha-h]+) (-|[a-h][36])$/;

/** One entry's problem, or undefined when it reads. */
function entryProblem(e: Record<string, unknown>): string | undefined {
  const id = e['id'];
  if (typeof id !== 'string' || !isMinedId(id)) return 'id must be sim- and eight hex characters';
  if (typeof e['fen'] !== 'string' || !positionOf(e['fen'])) return 'fen is not a legal position';
  if (!Array.isArray(e['moves']) || !e['moves'].length || !e['moves'].every((m) => typeof m === 'string' && UCI.test(m))) return 'moves must be a list of UCI moves';
  if (typeof e['previousFen'] !== 'string' || !positionOf(e['previousFen'])) return 'previousFen is not a legal position';
  if (typeof e['previousMove'] !== 'string' || !UCI.test(e['previousMove'])) return 'previousMove must be a UCI move';
  if (typeof e['rating'] !== 'number' || !Number.isFinite(e['rating'])) return 'rating must be a number';
  if (!Array.isArray(e['themes']) || !e['themes'].every((t) => typeof t === 'string')) return 'themes must be a list of names';
  if (e['color'] !== 'w' && e['color'] !== 'b') return 'color must be "w" or "b"';
  if (typeof e['anchor'] !== 'string' || !KEY.test(e['anchor'])) return 'anchor must be a position key';
  if (typeof e['chapter'] !== 'string' || !/^[A-Za-z0-9]{8}$/.test(e['chapter'])) return 'chapter must be a chapter id';
  if (typeof e['ply'] !== 'number' || !Number.isInteger(e['ply']) || e['ply'] < 0) return 'ply must be a whole number';
  if (e['batch'] !== undefined && !isName(e['batch'])) return 'batch must be a name';
  const turn = e['fen'].split(' ')[1];
  if (turn !== e['color']) return `color "${e['color']}" is not the side to move in fen`;
  if (!puzzlePlies({ fen: e['fen'], moves: e['moves'] as string[] })) return 'moves do not replay from fen';
  return undefined;
}

/**
 * The file's text read; `sid`, when given, is the study its path names (a file naming another study
 * is not read). An entry that can't be read is left out and named in `problems`.
 */
export function parseMinedPuzzles(text: string, sid?: string): Parsed<MinedFile> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return { ok: false, errors: [`not JSON: ${String(error)}`] };
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ok: false, errors: ['not a JSON object'] };
  const o = raw as Record<string, unknown>;
  if (o['version'] !== MINED_FORMAT) return { ok: false, errors: [`version must be 1, found ${JSON.stringify(o['version'])}`] };
  if (typeof o['study'] !== 'string' || !isId(o['study'])) return { ok: false, errors: ['study must be a study id'] };
  if (sid !== undefined && o['study'] !== sid) return { ok: false, errors: [`says it is study ${o['study']}, not ${sid}`] };
  const batch = o['batch'];
  if (!isName(batch) && !(Array.isArray(batch) && batch.length > 0 && batch.every(isName))) return { ok: false, errors: ['batch must be a name or a list of names'] };
  if (!Array.isArray(o['puzzles'])) return { ok: false, errors: ['puzzles must be a list'] };
  const out: MinedFile = { version: 1, study: o['study'], batch: Array.isArray(batch) ? batch.slice() : batch, puzzles: [], problems: [] };
  const seen = new Set<string>();
  o['puzzles'].forEach((entry, i) => {
    const where = `puzzles[${i}]`;
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return void out.problems.push(`${where}: not an object`);
    const e = entry as Record<string, unknown>;
    const problem = entryProblem(e);
    if (problem) return void out.problems.push(`${where}: ${problem}`);
    const id = e['id'] as string;
    if (seen.has(id)) return void out.problems.push(`${where}: ${id} again`);
    seen.add(id);
    out.puzzles.push({
      id,
      fen: e['fen'] as string,
      moves: (e['moves'] as string[]).slice(),
      previousFen: e['previousFen'] as string,
      previousMove: e['previousMove'] as string,
      rating: Math.round(e['rating'] as number),
      themes: (e['themes'] as string[]).slice(),
      color: e['color'] as 'w' | 'b',
      anchor: e['anchor'] as string,
      chapter: e['chapter'] as string,
      ply: e['ply'] as number,
      ...(isName(e['batch']) ? { batch: e['batch'] } : {}),
    });
  });
  return { ok: true, value: out };
}

/**
 * A mined puzzle ready to deal, as a Lichess one is: its chapter `<sid>/<cid>`, its line's `name`,
 * `side` the repertoire's colour in that chapter (a puzzle the other colour solves is a threat).
 */
export function minedReady(m: MinedPuzzle, sid: string, name: string, side: Color): ReadyPuzzle | null {
  const p = readyPuzzle(
    { id: m.id, fen: m.fen, moves: m.moves, previousFen: m.previousFen, previousMove: m.previousMove, rating: m.rating, themes: m.themes },
    { id: m.id, rating: m.rating, color: m.color, ply: m.ply, startPly: m.ply, anchor: m.anchor, chapter: `${sid}/${m.chapter}`, name },
  );
  if (!p) return null;
  return { ...p, mined: true, ...(p.solver !== side ? { threat: true } : {}) };
}

/**
 * Where a scope's puzzles come from: the chapters of its lines and, for a position's, only the
 * anchors at or past that position. A puzzle kept before its anchor was recorded counts by its chapter.
 */
export interface Places {
  chapters: ReadonlySet<string>;
  after?: ReadonlySet<string>;
}
export const inPlaces = (p: { anchor?: string; chapter: string }, pl: Places): boolean => (pl.after && p.anchor ? pl.after.has(p.anchor) : pl.chapters.has(p.chapter));

/**
 * The puzzle pool of a scope (the owner's word, "Join the same pool"): the device's Lichess puzzles
 * and the mined ones together, in the scope, none done; a threat (the opponent solves) only with
 * `threats` on. One id once: a stored body first.
 */
export function puzzlePool(stored: readonly ReadyPuzzle[], mined: readonly ReadyPuzzle[], places: Places, done: ReadonlySet<string>, threats: boolean): ReadyPuzzle[] {
  const out: ReadyPuzzle[] = [];
  const seen = new Set<string>();
  for (const p of [...stored, ...mined]) {
    if (seen.has(p.id) || done.has(p.id) || !inPlaces(p, places) || (p.threat && !threats)) continue;
    seen.add(p.id);
    out.push(p);
  }
  return out;
}
