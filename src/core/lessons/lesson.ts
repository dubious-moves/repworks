// Lessons (PLAN.md §5.304): a step-by-step lesson made by a session from the owner's training misses,
// shown in the app like a short educational video: a position, a move played into it, arrows, circles,
// highlighted squares, pieces dimmed or hidden, a short text (and its own words to speak), and "your
// move" steps graded on the board. One file a lesson, `lessons/<study id>/<lesson id>.json` in the data
// repo, written only by a session (`.claude/skills/mistake-lessons`, checked by `scripts/lessons/check.ts`),
// read by the app, never written by it. The format (DECISIONS.md, 2026-12-20):
//
//   { "version": 1, "id": "<lesson id>", "study": "<sid>", "chapter": "<cid>",
//     "title": "…", "summary": "one line", "side": "white" | "black",
//     "anchors": ["<position key>", …], "source": "your misses at …", "created": "YYYY-MM-DD",
//     "cards": ["<deck study id>/<chapter id>", …]?,   an idea lesson (PLAN.md §5.311): the idea cards it teaches
//     "general": true?,       a lesson across chapters (PLAN.md §5.327): on no checklist line, first on the study's list
//     "steps": [ {
//        "fen": "<FEN>"?,            the position set afresh; else the previous step's end (the start for the first)
//        "moves": "5. Bf4 Nh5"?,     SAN played on from there without animation (move numbers may be written)
//        "move": "Bxf4"?,            one SAN played into it with animation: the step's move
//        "arrows": ["Gc1f4", …]?,    [%cal]'s spelling: a colour letter (G, R, B, Y) and two squares
//        "circles": ["Rf4", …]?,     [%csl]'s: a colour letter and a square
//        "highlight": ["f4", …]?,    squares filled
//        "dim": ["a1", …]?  or  "focus": ["c1", "f4"]?   pieces shown faded; focus: every piece but these
//        "hide": ["b2", …]?,         pieces taken off the board for the step
//        "text": "…",                shown under the board: short and plain, moves in SAN
//        "speech": "…"?,             what is spoken in its place, when it should read differently
//        "ask": { "moves": ["Bxf4", …], "hint": "…"?, "wrong": { "Nf3": "why not", … }? }?
//                                    "your move": played on the board, right when one of `moves`; the
//                                    lesson goes on from the first of them
//        "mistake": true?            a step of a mistake line: a wrong move of ours and what it leads to,
//                                    shown so that it can't be taken for a line to learn (PLAN.md §5.306)
//     }, … ] }
//
// A mistake line is a run of steps marked `mistake`, a step with a `fen` starting a new one. Each run
// plays a move of the lesson's side, its first such move the mistake it shows ("9. g5"), named on the
// player's banner over every step of the run; a "your move" step is never part of one.
//
// An idea lesson (PLAN.md §5.311, DECISIONS.md 2026-12-22) is made from an idea deck's cards, not from his
// misses: it names them in `cards`, each card's position one of its "your move" steps. The app offers it
// before a new card is asked and on the card's back, and hands over to the cards at its end; the cards are
// its spaced review, so it has no ladder of its own (`progress.ts`).
//
// Any problem refuses the whole lesson (only a session writes it, so a lesson shown in part would be
// a lesson the session never checked); every problem is named. Pure.
import { Chess, normalizeMove, type Position } from 'chessops/chess';
import { makeBoardFen, makeFen, parseFen } from 'chessops/fen';
import { makeSan, parseSan } from 'chessops/san';
import type { SquareName } from 'chessops/types';
import { makeSquare, parseSquare } from 'chessops/util';
import { isId } from '../study/ids.ts';
import type { Brush, Shape } from '../study/model.ts';
import type { Parsed } from '../study/studyMeta.ts';
import { positionKeyOf, type PositionKey } from '../chess/positionKey.ts';

export const LESSON_FORMAT = 1;
/** A lesson's id: its file's name, lower-case letters, digits and dashes. */
export const LESSON_ID = /^[a-z0-9][a-z0-9-]{0,59}$/;
export const isLessonId = (id: unknown): id is string => typeof id === 'string' && LESSON_ID.test(id);
export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** The most steps a lesson holds, and the longest texts: the check warns long before these. */
export const MAX_STEPS = 80;
export const MAX_TEXT = 1000;
export const MAX_SPEECH = 1500;

export interface LessonMove {
  san: string;
  /** Standard UCI. */
  uci: string;
}

export interface LessonAsk {
  /** The moves that are right, the lesson's own first: it goes on from that one. */
  moves: LessonMove[];
  hint?: string;
  /** A wrong move's own answer, by its UCI, with its SAN. */
  wrong: { san: string; uci: string; text: string }[];
}

/** A move a step plays (its `moves`, then its `move`), from the position before it. */
export interface PlayedMove extends LessonMove {
  /** The FEN before the move. */
  from: string;
}

/** A step of a mistake line: the wrong move of ours the run shows. */
export interface LessonMistake {
  /** The wrong move with its number, as the banner names it: "9. g5", "12...Qb6". */
  label: string;
  san: string;
  uci: string;
  /** The FEN the wrong move is played from. */
  from: string;
  /** The run's first step: where its words are said to be a mistake. */
  first: boolean;
}

export interface LessonStep {
  /** The position the step starts from: its `fen`, else where the step before ended (the start for the first). */
  start: string;
  /** The position the step starts at, its `moves` played: the step's move is played from here. */
  before: string;
  /** The move played into it with animation. */
  move?: LessonMove;
  /** The position at rest: after the move; `before` for a "your move" step until it is answered. */
  shown: string;
  /** The position the next step goes on from: `shown`, or after a "your move" step's first move. */
  end: string;
  /** The last move to mark: the step's move, else the last of its `moves`. */
  lastMove?: [SquareName, SquareName];
  shapes: Shape[];
  highlight: SquareName[];
  dim: SquareName[];
  hide: SquareName[];
  text: string;
  speech?: string;
  ask?: LessonAsk;
  /** Every move the step plays, its `moves` then its `move` (not a "your move" answer). */
  played: PlayedMove[];
  /** Set on a step of a mistake line. */
  mistake?: LessonMistake;
}

/** An idea card a lesson teaches: its deck's study and its chapter. */
export interface LessonCard {
  sid: string;
  cid: string;
}

export interface Lesson {
  version: 1;
  id: string;
  study: string;
  chapter: string;
  title: string;
  summary: string;
  side: 'white' | 'black';
  anchors: PositionKey[];
  source: string;
  created: string;
  /** The idea cards it teaches (§5.311): none for a lesson made from his misses. */
  cards: LessonCard[];
  /** It covers several chapters (§5.327): no branch's lesson, so on no checklist line; first on the study's list, in a part of its own. */
  general?: true;
  steps: LessonStep[];
}

/** An idea lesson (§5.311): one that names the idea cards it teaches. */
export const isIdeaLesson = (lesson: Lesson): boolean => lesson.cards.length > 0;
/** The most cards a lesson names. */
export const MAX_CARDS = 12;

const KEYS = new Set(['version', 'id', 'study', 'chapter', 'title', 'summary', 'side', 'anchors', 'source', 'created', 'cards', 'general', 'steps']);
const STEP_KEYS = new Set(['fen', 'moves', 'move', 'arrows', 'circles', 'highlight', 'dim', 'focus', 'hide', 'text', 'speech', 'ask', 'mistake']);
const ASK_KEYS = new Set(['moves', 'hint', 'wrong']);
const BRUSH: Record<string, Brush> = { G: 'green', R: 'red', B: 'blue', Y: 'yellow' };
const ARROW = /^([GRBY])([a-h][1-8])([a-h][1-8])$/;
const CIRCLE = /^([GRBY])([a-h][1-8])$/;
const SQUARE = /^[a-h][1-8]$/;
const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
/** A position key: a FEN's first four fields. */
const KEY = /^[1-8pnbrqkPNBRQK/]+ [wb] (-|[KQkqA-Ha-h]+) (-|[a-h][36])$/;

const isText = (v: unknown, max: number): v is string => typeof v === 'string' && v.trim() !== '' && v.length <= max;

function positionOf(fen: string): Position | undefined {
  const setup = parseFen(fen);
  if (setup.isErr) return undefined;
  const pos = Chess.fromSetup(setup.value);
  return pos.isOk ? pos.value : undefined;
}
const fenOf = (pos: Position): string => makeFen(pos.toSetup());

/** A move's SAN played in `pos` (which it changes), or why it can't be. */
function play(pos: Position, san: string): LessonMove | string {
  const move = parseSan(pos, san);
  if (!move || !('from' in move)) return `${san} is not a legal move in ${fenOf(pos)}`;
  const uci = standardUci(pos, move.from, move.to, move.promotion);
  const out = { san: makeSan(pos, move), uci };
  pos.play(move);
  return out;
}

/** UCI with castling as the king's two squares (chessops writes the king takes its rook). */
function standardUci(pos: Position, from: number, to: number, promotion?: string): string {
  const piece = pos.board.get(from);
  let dest = to;
  if (piece?.role === 'king' && pos.board.get(to)?.role === 'rook' && pos.board.get(to)?.color === piece.color) {
    dest = (to > from ? from + 2 : from - 2) as number;
  }
  return `${makeSquare(from)}${makeSquare(dest)}${promotion ? { queen: 'q', rook: 'r', bishop: 'b', knight: 'n', king: 'k', pawn: 'p' }[promotion] : ''}`;
}

/** A SAN move list's tokens: move numbers ("5.", "5...", "5…") left out. */
export function sanTokens(moves: string): string[] {
  return moves
    .split(/\s+/)
    .map((t) => t.replace(/^\d+\.+(…)?/, '').replace(/^\d+…/, ''))
    .filter((t) => t !== '');
}

/** The squares of a list, or why it isn't one. */
function squares(v: unknown, what: string): SquareName[] | string {
  if (!Array.isArray(v) || !v.every((s) => typeof s === 'string' && SQUARE.test(s))) return `${what} must be a list of squares`;
  return [...new Set(v as SquareName[])];
}

/** One step read from the position the one before ended at; `pos` is left at the step's end. */
function readStep(raw: unknown, i: number, from: string): { step: LessonStep; mistake?: true; fresh?: boolean } | { error: string } {
  const at = `steps[${i}]`;
  const err = (e: string) => ({ error: `${at}: ${e}` });
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return err('not an object');
  const o = raw as Record<string, unknown>;
  const stray = Object.keys(o).filter((k) => !STEP_KEYS.has(k));
  if (stray.length) return err(`unknown field${stray.length > 1 ? 's' : ''} ${stray.join(', ')}`);
  let start = from;
  if (o['fen'] !== undefined) {
    if (typeof o['fen'] !== 'string' || !positionOf(o['fen'])) return err('fen is not a legal position');
    start = o['fen'];
  }
  const pos = positionOf(start)!;
  let lastMove: [SquareName, SquareName] | undefined;
  const playedMoves: PlayedMove[] = [];
  if (o['moves'] !== undefined) {
    if (typeof o['moves'] !== 'string' || !sanTokens(o['moves']).length) return err('moves must be SAN moves, as "5. Bf4 Nh5"');
    for (const san of sanTokens(o['moves'])) {
      const from = fenOf(pos);
      const played = play(pos, san);
      if (typeof played === 'string') return err(`moves: ${played}`);
      playedMoves.push({ ...played, from });
      lastMove = [played.uci.slice(0, 2) as SquareName, played.uci.slice(2, 4) as SquareName];
    }
  }
  const before = fenOf(pos);
  let move: LessonMove | undefined;
  if (o['move'] !== undefined) {
    if (typeof o['move'] !== 'string' || sanTokens(o['move']).length !== 1) return err('move must be one SAN move');
    const played = play(pos, sanTokens(o['move'])[0]!);
    if (typeof played === 'string') return err(`move: ${played}`);
    playedMoves.push({ ...played, from: before });
    move = played;
    lastMove = [played.uci.slice(0, 2) as SquareName, played.uci.slice(2, 4) as SquareName];
  }
  const shown = fenOf(pos);
  if (!isText(o['text'], MAX_TEXT)) return err(`text must be a text of 1 to ${MAX_TEXT} characters`);
  if (o['speech'] !== undefined && !isText(o['speech'], MAX_SPEECH)) return err(`speech must be a text of 1 to ${MAX_SPEECH} characters`);

  const shapes: Shape[] = [];
  if (o['arrows'] !== undefined) {
    if (!Array.isArray(o['arrows'])) return err('arrows must be a list, as ["Gc1f4"]');
    for (const a of o['arrows']) {
      const m = typeof a === 'string' ? ARROW.exec(a) : null;
      if (!m || m[2] === m[3]) return err(`arrows: ${JSON.stringify(a)} is not a colour letter (G, R, B or Y) and two squares`);
      shapes.push({ brush: BRUSH[m[1]!]!, orig: m[2] as SquareName, dest: m[3] as SquareName });
    }
  }
  if (o['circles'] !== undefined) {
    if (!Array.isArray(o['circles'])) return err('circles must be a list, as ["Rf4"]');
    for (const c of o['circles']) {
      const m = typeof c === 'string' ? CIRCLE.exec(c) : null;
      if (!m) return err(`circles: ${JSON.stringify(c)} is not a colour letter (G, R, B or Y) and a square`);
      shapes.push({ brush: BRUSH[m[1]!]!, orig: m[2] as SquareName });
    }
  }
  const lists: Record<'highlight' | 'dim' | 'focus' | 'hide', SquareName[]> = { highlight: [], dim: [], focus: [], hide: [] };
  for (const name of ['highlight', 'dim', 'focus', 'hide'] as const) {
    if (o[name] === undefined) continue;
    const read = squares(o[name], name);
    if (typeof read === 'string') return err(read);
    lists[name] = read;
  }
  if (o['dim'] !== undefined && o['focus'] !== undefined) return err('dim and focus can not both be given');
  const shownPos = positionOf(shown)!;
  const occupied = (sq: SquareName) => shownPos.board.get(parseSquare(sq)!) !== undefined;
  for (const name of ['dim', 'hide'] as const) {
    const empty = lists[name].filter((sq) => !occupied(sq));
    if (empty.length) return err(`${name}: no piece on ${empty.join(', ')}`);
  }
  if (lastMove && lists.hide.some((sq) => sq === lastMove![1])) return err(`hide: ${lastMove[1]} holds the piece just moved`);
  let dim = lists.dim;
  if (o['focus'] !== undefined) {
    const keep = new Set(lists.focus);
    dim = [];
    for (const sq of shownPos.board.occupied) {
      const name = makeSquare(sq);
      if (!keep.has(name)) dim.push(name);
    }
  }
  const hidden = new Set(lists.hide);
  dim = dim.filter((sq) => !hidden.has(sq));

  if (o['mistake'] !== undefined && o['mistake'] !== true) return err('mistake must be true (or left out)');
  let ask: LessonAsk | undefined;
  let end = shown;
  if (o['ask'] !== undefined) {
    if (o['mistake'] === true) return err('ask: a "your move" step is never part of a mistake line (leave mistake out)');
    const a = o['ask'];
    if (typeof a !== 'object' || a === null || Array.isArray(a)) return err('ask must be an object');
    const ao = a as Record<string, unknown>;
    const strayAsk = Object.keys(ao).filter((k) => !ASK_KEYS.has(k));
    if (strayAsk.length) return err(`ask: unknown field${strayAsk.length > 1 ? 's' : ''} ${strayAsk.join(', ')}`);
    if (move) return err('ask: a "your move" step plays no move of its own (put it in moves, or in the step before)');
    if (lists.hide.length) return err('ask: a "your move" step hides no piece (the move must be found on the board as it is)');
    if (!Array.isArray(ao['moves']) || !ao['moves'].length || !ao['moves'].every((m) => typeof m === 'string')) return err('ask: moves must be a list of SAN moves');
    const moves: LessonMove[] = [];
    for (const san of ao['moves'] as string[]) {
      const played = play(positionOf(shown)!, san.trim());
      if (typeof played === 'string') return err(`ask: ${played}`);
      if (moves.some((m) => m.uci === played.uci)) return err(`ask: ${played.san} twice`);
      moves.push(played);
    }
    if (ao['hint'] !== undefined && !isText(ao['hint'], MAX_TEXT)) return err(`ask: hint must be a text of 1 to ${MAX_TEXT} characters`);
    const wrong: LessonAsk['wrong'] = [];
    if (ao['wrong'] !== undefined) {
      if (typeof ao['wrong'] !== 'object' || ao['wrong'] === null || Array.isArray(ao['wrong'])) return err('ask: wrong must be an object of a SAN move to its answer');
      for (const [san, text] of Object.entries(ao['wrong'] as Record<string, unknown>)) {
        const played = play(positionOf(shown)!, san.trim());
        if (typeof played === 'string') return err(`ask: wrong: ${played}`);
        if (moves.some((m) => m.uci === played.uci)) return err(`ask: wrong: ${played.san} is one of the right moves`);
        if (!isText(text, MAX_TEXT)) return err(`ask: wrong: ${san}'s answer must be a text of 1 to ${MAX_TEXT} characters`);
        wrong.push({ ...played, text });
      }
    }
    ask = { moves, wrong, ...(ao['hint'] !== undefined ? { hint: ao['hint'] as string } : {}) };
    const next = positionOf(shown)!;
    play(next, moves[0]!.san);
    end = fenOf(next);
  }
  return {
    step: {
      start,
      before,
      ...(move ? { move } : {}),
      shown,
      end,
      ...(lastMove ? { lastMove } : {}),
      shapes,
      highlight: lists.highlight,
      dim,
      hide: lists.hide,
      text: o['text'] as string,
      ...(o['speech'] !== undefined ? { speech: o['speech'] as string } : {}),
      ...(ask ? { ask } : {}),
      played: playedMoves,
    },
    ...(o['mistake'] === true ? { mistake: true, fresh: o['fen'] !== undefined } : {}),
  };
}

/** A move's SAN with its number, from the FEN before it: "9. g5", "12...Qb6". */
export function numberedSan(fen: string, san: string): string {
  const [, turn, , , , full] = fen.split(' ');
  const n = Number(full) || 1;
  return turn === 'b' ? `${n}...${san}` : `${n}. ${san}`;
}

/**
 * The mistake lines: runs of steps marked `mistake` (a step with a `fen` starts a new run), each named by
 * its first move of the lesson's side, which every step of the run carries. A run with no move of that side
 * shows no mistake of ours: an error, at its first step.
 */
function markMistakes(steps: LessonStep[], marks: ({ fresh: boolean } | undefined)[], side: 'white' | 'black'): string[] {
  const errors: string[] = [];
  const turn = side === 'white' ? 'w' : 'b';
  let i = 0;
  while (i < steps.length) {
    if (!marks[i]) {
      i++;
      continue;
    }
    let j = i + 1;
    while (j < steps.length && marks[j] && !marks[j]!.fresh) j++;
    const wrong = steps.slice(i, j).flatMap((s) => s.played).find((m) => m.from.split(' ')[1] === turn);
    if (!wrong) errors.push(`steps[${i}]: a mistake line shows a wrong move of ${side === 'white' ? 'White' : 'Black'}'s (the lesson's side), and this one plays none`);
    else for (let k = i; k < j; k++) steps[k]!.mistake = { label: numberedSan(wrong.from, wrong.san), san: wrong.san, uci: wrong.uci, from: wrong.from, first: k === i };
    i = j;
  }
  return errors;
}

/**
 * A lesson file's text read and every step played. `where`, when given, is what its path names: a file
 * naming another study or id is not read. Any problem refuses it, every one named.
 */
export function parseLesson(text: string, where?: { sid: string; id: string }): Parsed<Lesson> {
  const marks: ({ fresh: boolean } | undefined)[] = [];
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return { ok: false, errors: [`not JSON: ${String(error)}`] };
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ok: false, errors: ['not a JSON object'] };
  const o = raw as Record<string, unknown>;
  if (o['version'] !== LESSON_FORMAT) return { ok: false, errors: [`version must be 1, found ${JSON.stringify(o['version'])}`] };
  const errors: string[] = [];
  const stray = Object.keys(o).filter((k) => !KEYS.has(k));
  if (stray.length) errors.push(`unknown field${stray.length > 1 ? 's' : ''} ${stray.join(', ')}`);
  if (!isLessonId(o['id'])) errors.push('id must be lower-case letters, digits and dashes (at most 60)');
  else if (where && o['id'] !== where.id) errors.push(`says it is lesson ${o['id']}, not ${where.id}`);
  if (!isId(o['study'])) errors.push('study must be a study id');
  else if (where && o['study'] !== where.sid) errors.push(`says it is of study ${o['study']}, not ${where.sid}`);
  if (!isId(o['chapter'])) errors.push('chapter must be a chapter id');
  if (!isText(o['title'], 120)) errors.push('title must be a text of 1 to 120 characters');
  if (!isText(o['summary'], 300)) errors.push('summary must be a text of 1 to 300 characters');
  if (o['side'] !== 'white' && o['side'] !== 'black') errors.push('side must be "white" or "black"');
  if (!Array.isArray(o['anchors']) || !o['anchors'].length || !o['anchors'].every((a) => typeof a === 'string' && KEY.test(a) && positionOf(`${a} 0 1`))) errors.push('anchors must be a list of position keys (a FEN\'s first four fields), at least one');
  if (!isText(o['source'], 300)) errors.push('source must be a text of 1 to 300 characters');
  if (typeof o['created'] !== 'string' || !DAY.test(o['created'])) errors.push('created must be a day, YYYY-MM-DD');
  if (o['general'] !== undefined && o['general'] !== true) errors.push('general must be true (or left out)');
  const cards: LessonCard[] = [];
  if (o['cards'] !== undefined) {
    const list = o['cards'];
    if (!Array.isArray(list) || !list.length || list.length > MAX_CARDS || !list.every((c) => typeof c === 'string')) errors.push(`cards must be a list of 1 to ${MAX_CARDS} idea cards, each "<deck study id>/<chapter id>"`);
    else {
      for (const c of list as string[]) {
        const [sid, cid, ...more] = c.split('/');
        if (more.length || !isId(sid) || !isId(cid)) errors.push(`cards: ${JSON.stringify(c)} is not "<deck study id>/<chapter id>"`);
        else if (cards.some((x) => x.sid === sid && x.cid === cid)) errors.push(`cards: ${c} twice`);
        else cards.push({ sid, cid });
      }
    }
  }
  const steps: LessonStep[] = [];
  if (!Array.isArray(o['steps']) || !o['steps'].length || o['steps'].length > MAX_STEPS) errors.push(`steps must be a list of 1 to ${MAX_STEPS} steps`);
  else {
    let from = START_FEN;
    for (const [i, s] of o['steps'].entries()) {
      const read = readStep(s, i, from);
      if ('error' in read) {
        errors.push(read.error);
        break; // the steps after go on from this one's end
      }
      steps.push(read.step);
      marks.push(read.mistake ? { fresh: !!read.fresh } : undefined);
      from = read.step.end;
    }
    if (!errors.length && (o['side'] === 'white' || o['side'] === 'black')) errors.push(...markMistakes(steps, marks, o['side']));
  }
  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      version: 1,
      id: o['id'] as string,
      study: o['study'] as string,
      chapter: o['chapter'] as string,
      title: o['title'] as string,
      summary: o['summary'] as string,
      side: o['side'] as 'white' | 'black',
      anchors: [...new Set(o['anchors'] as PositionKey[])],
      source: o['source'] as string,
      created: o['created'] as string,
      cards,
      ...(o['general'] === true ? { general: true as const } : {}),
      steps,
    },
  };
}

/** The board part of a FEN with some pieces taken off (a step's hidden and dimmed pieces), the rest of it kept. */
export function fenWithout(fen: string, off: readonly string[]): string {
  if (!off.length) return fen;
  const setup = parseFen(fen);
  if (setup.isErr) return fen;
  for (const sq of off) {
    const s = parseSquare(sq);
    if (s !== undefined) setup.value.board.take(s);
  }
  return [makeBoardFen(setup.value.board), ...fen.split(' ').slice(1)].join(' ');
}

/** The pieces on some squares of a FEN, as role and colour: a step's dimmed pieces, drawn faded over the board. */
export function piecesOn(fen: string, on: readonly string[]): { square: SquareName; role: string; color: 'white' | 'black' }[] {
  const setup = parseFen(fen);
  if (setup.isErr) return [];
  const out: { square: SquareName; role: string; color: 'white' | 'black' }[] = [];
  for (const sq of on) {
    const s = parseSquare(sq);
    const piece = s === undefined ? undefined : setup.value.board.get(s);
    if (piece) out.push({ square: sq as SquareName, role: piece.role, color: piece.color });
  }
  return out;
}

/** A "your move" answer: the right move it is, a wrong one with its own answer, or a wrong one. */
export type AskVerdict = { kind: 'right'; move: LessonMove } | { kind: 'wrong'; san: string; text?: string };

/** A move played at a "your move" step (standard UCI, either castling spelling read as the king's), graded. */
export function gradeAsk(step: LessonStep, uci: string): AskVerdict {
  const ask = step.ask;
  const pos = positionOf(step.shown);
  if (!ask || !pos) return { kind: 'wrong', san: uci };
  const right = ask.moves.find((m) => m.uci === uci);
  if (right) return { kind: 'right', move: right };
  const own = ask.wrong.find((w) => w.uci === uci);
  if (own) return { kind: 'wrong', san: own.san, text: own.text };
  return { kind: 'wrong', san: sanOfUci(pos, uci) };
}

function sanOfUci(pos: Position, uci: string): string {
  const from = parseSquare(uci.slice(0, 2));
  const to = parseSquare(uci.slice(2, 4));
  if (from === undefined || to === undefined) return uci;
  const promotion = ({ q: 'queen', r: 'rook', b: 'bishop', n: 'knight' } as const)[uci[4] as 'q'] ?? undefined;
  const move = normalizeMove(pos, { from, to, ...(promotion ? { promotion } : {}) });
  return pos.isLegal(move) ? makeSan(pos, move) : uci;
}

/**
 * A move made on the board at a step's shown position, as standard UCI (castling as the king's two
 * squares, whether the king was dropped on its rook or two squares over); undefined when not legal.
 */
export function boardUci(fen: string, orig: string, dest: string, promotion?: 'queen' | 'rook' | 'bishop' | 'knight'): string | undefined {
  const pos = positionOf(fen);
  const from = parseSquare(orig);
  const to = parseSquare(dest);
  if (!pos || from === undefined || to === undefined) return undefined;
  const move = normalizeMove(pos, { from, to, ...(promotion ? { promotion } : {}) });
  if (!('from' in move) || !pos.isLegal(move)) return undefined;
  return standardUci(pos, move.from, move.to, move.promotion);
}

/** The positions a lesson's steps show, by key: where it is, beside its anchors. */
export function lessonPositions(lesson: Lesson): Set<PositionKey> {
  const out = new Set<PositionKey>();
  for (const s of lesson.steps) for (const fen of [s.before, s.shown]) out.add(positionKeyOf(positionOf(fen)!));
  return out;
}
