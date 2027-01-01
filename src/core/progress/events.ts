// Progress events: one JSON object per line (PLAN.md §4.4). Each device appends to its own
// files only. `n` counts up per device, so (device, n) is unique; `t` is the device's clock.
// Readers skip kinds they don't know, and compaction keeps those lines byte for byte.
import { parseTestCard } from './cards.ts';
import { LEAVE_OUT_MAX, misnumbered, nextNumber, normalLeaveOut } from '../games/leaveOut.ts';

/** FSRS grades: 1 Again, 2 Hard, 3 Good, 4 Easy. */
export type Grade = 1 | 2 | 3 | 4;

interface Base {
  v: 1;
  n: number;
  t: string;
}
export interface ReviewEvent extends Base {
  k: 'review';
  card: string;
  g: Grade;
  /** Time to answer, in milliseconds. */
  ms?: number;
  /** The wrong moves tried first, in standard UCI (PLAN.md §5.2). */
  w?: string[];
  /** 1 when a hint was shown. */
  h?: 1;
}
export interface SuspendEvent extends Base {
  k: 'suspend';
  card: string;
}
export interface UnsuspendEvent extends Base {
  k: 'unsuspend';
  card: string;
}
export interface ForgetEvent extends Base {
  k: 'forget';
  card: string;
}
/** A new move shown and played (§5.2): its learning step starts, and the daily limit counts it. */
export interface TaughtEvent extends Base {
  k: 'taught';
  card: string;
}
/** A mistake pinned for drilling (§5.8); pins never touch a card's FSRS state. */
export interface PinEvent extends Base {
  k: 'pin';
  card: string;
}
export interface UnpinEvent extends Base {
  k: 'unpin';
  card: string;
}
/** An answer in "Drill" or a drill of the pins: `ok` when right first time. Counted by a pin (§5.8) and by a mistake's retries (§5.341). */
export interface DrillEvent extends Base {
  k: 'drill';
  card: string;
  ok: boolean;
}
/** An answer in "Retry" (§5.341): `ok` when right first time. A kind of its own, since a pin's steps don't count it. */
export interface RetryEvent extends Base {
  k: 'retry';
  card: string;
  ok: boolean;
}
/**
 * An alternative move (§5.18, Chessable's): `card` names the move and its position, as a
 * repertoire card does; `on` saves it, `false` removes it. Played where the repertoire's own
 * move is asked, it is taken back for free. It never touches a card's schedule.
 */
export interface AltEvent extends Base {
  k: 'alt';
  card: string;
  on: boolean;
}
/** A storm or set answer's band (§5.41): `unknown` when nothing could grade the move. */
export type StormBand = 'great' | 'good' | 'ok' | 'bad' | 'blunder' | 'unknown';
export const STORM_BANDS: readonly StormBand[] = ['great', 'good', 'ok', 'bad', 'blunder', 'unknown'];
/**
 * A storm answer (§5.41): `card` names the position (`s|<positionKey>`) or the puzzle
 * (`z|<puzzleId>`: a Lichess id, letters and digits, or a mined one, `sim-` and eight hex, §5.299).
 * Answered well, it is done on every device for 60 days; the record is replayed from these. It never touches a repertoire card.
 */
export interface StormEvent extends Base {
  k: 'storm';
  card: string;
  b: StormBand;
  /** The move played, standard UCI. */
  u?: string;
  /** The win% given up, in tenths. */
  wp?: number;
  /** `set` for a set's first answer (an unhurried one, §21). */
  m?: 'set';
  /** The line's chapter: `<sid>/<cid>`. */
  c?: string;
}
// Phase 5's kinds (PLAN.md §5.53). Game cards are `m|<pid>` (mistake-lab's pid), plan cards
// `p|<positionKey>`; a dismissed position is `d|<key>`, a practice history entry `h|<id>`, a
// practice result's position `x|<key>`, a checklist line `c|<key>`.

/**
 * A card's FSRS state carried over from mistake-lab (D15): applied only to a card with no review
 * before it, so the site's own reviews win.
 */
export interface SnapshotEvent extends Base {
  k: 'snapshot';
  card: string;
  /** FSRS state: 0 new, 1 learning, 2 review, 3 relearning. */
  st: 0 | 1 | 2 | 3;
  stab: number;
  diff: number;
  reps: number;
  lapses: number;
  /** The interval set at the last review, in days. */
  sched: number;
  /** The last review's time. */
  last: string;
  /** The first review's time, when known (recidivism's transfer credit). */
  first?: string;
}
/** An item taken out of the deck (`on`), or back (`on: false`); with `line`, one tactic line (its UCI moves joined by commas). */
export interface DropEvent extends Base {
  k: 'drop';
  card: string;
  on: boolean;
  line?: string;
}
/** A drilled position missed again in a later game: an Again review at the game's time, once per card and game. */
export interface RelapseEvent extends Base {
  k: 'relapse';
  card: string;
  /** The game's id. */
  g: string;
  /** When the game was played. */
  at: string;
}
/** A plan card enrolled (`on`) or removed, with the side the board is turned to. */
export interface PlanEvent extends Base {
  k: 'plan';
  card: string;
  on: boolean;
  side: 'white' | 'black';
}
/** An idea card (§5.128, `i|<sid>|<cid>`) enrolled (`on`) or removed. */
export interface IdeaEvent extends Base {
  k: 'idea';
  card: string;
  on: boolean;
}
/** A position's repertoire deviations ignored (`on`), or shown again. */
export interface DismissEvent extends Base {
  k: 'dismiss';
  card: string;
  on: boolean;
}
/** A practice item made on the site (a sequence, a practice mistake): the item itself, since no game holds it. */
export interface SavedEvent extends Base {
  k: 'saved';
  card: string;
  item: Record<string, unknown>;
}
/** A finished practice game, slim (its start, moves and classifications): the history. */
export interface PlayedEvent extends Base {
  k: 'played';
  card: string;
  game: Record<string, unknown>;
}
/** A practice result at a position: the checklist's `preset` when a drill's. */
export interface PracticeEvent extends Base {
  k: 'practice';
  card: string;
  res: 'win' | 'draw' | 'loss';
  preset?: string;
  /** The final evaluation, White-relative centipawns. */
  cp?: number;
  /** The user's moves played. */
  mv?: number;
  /** A solved endgame's grade from the thinking time (§5.178): 2 hard, 3 good, 4 easy. */
  g?: 2 | 3 | 4;
  /** The user's thinking time over the try, in milliseconds (each move capped at a minute). */
  ms?: number;
}
/**
 * The user's own grade of an endgame's latest try at this position (§5.178), given after it: it
 * replaces the grade the `practice` event before it took from the thinking time.
 */
export interface GradeEvent extends Base {
  k: 'grade';
  card: string;
  g: 2 | 3 | 4;
}
/** A checklist line as the `checklist` event keeps it (§5.130): its moves from the start in UCI, spaced, and its share. */
export interface ChecklistLine {
  m: string;
  p: number;
}
/**
 * A study's variation checklist (§5.130), made on some device: `card` is the study (`t|<sid>`),
 * `color` the side it is made for (the latest per side is the study's list). Its lines, reserve and
 * the replies the study doesn't cover are kept as moves; everything else is derived from them.
 */
export interface ChecklistEvent extends Base {
  k: 'checklist';
  card: string;
  color: 'white' | 'black';
  /** Plies to a leaf; 0 for the end of the study's coverage. */
  ply: number;
  /** The number of lines asked for. */
  count: number;
  lines: ChecklistLine[];
  reserve: ChecklistLine[];
  gaps: ChecklistLine[];
  /** The positions the explorer was asked about. */
  calls?: number;
  /** Set when the walk was cut short by its size limit. */
  cut?: 1;
}
/** The marks a line can carry (§5.70): `none` clears one. */
export type LineMark = 'paused' | 'must' | 'none';
/**
 * A line paused (left out of learning and review) or marked must-learn (§5.70), or the mark
 * cleared: `card` is the line (`l|<sid>|<cid>|<moves>`), and the mark covers the lines extending it.
 */
export interface LineEvent extends Base {
  k: 'line';
  card: string;
  mark: LineMark;
}
/**
 * A game card's note (§5.91): a PGN comment on the card's position, its arrows and circles as
 * `[%cal …]` and `[%csl …]`, its lines as `(12. Bxf7+ Kxf7)`. The latest is the card's note; ''
 * removes it. Shown after the card is answered.
 */
export interface NoteEvent extends Base {
  k: 'note';
  card: string;
  text: string;
}
/**
 * The owner's answer to an item of a review list (§5.216): `card` names the item
 * (`v|<sid>|<list>|<item>`); `ok` accepted, `no` not, `open` taken back (or a note alone). The
 * latest per item decides.
 */
export interface AnswerEvent extends Base {
  k: 'answer';
  card: string;
  a: 'ok' | 'no' | 'open';
  note?: string;
  /** Given by a list's "OK all open" or "OK all low" (§5.265), not position by position. A version before this one reads past it. */
  by?: 'all-open' | 'all-low';
}
/**
 * A line added to a study side's checklist by hand (§5.142): its UCI moves from the start. It is
 * shown whatever Make again lists, until taken off (`on: false`); the latest per side and moves
 * decides.
 */
export interface PickEvent extends Base {
  k: 'pick';
  card: string;
  color: 'white' | 'black';
  m: string;
  on: boolean;
  /**
   * The opponent's moves the line leaves out below its end (§5.285), in SAN as `normalLeaveOut`
   * keeps them: its practice never plays one, its repertoire lines, idea cards and storm leave out
   * the lines through one. One with its number (`5...Bd6`, §5.337) is left out only as the opponent's
   * next move after `m`; a version before that form reads past the event, and keeps the `pick` before it.
   * Changed by a new `pick` with `on: true`. A version before this one reads past it.
   */
  x?: string[];
}
/**
 * The order of a study side's checklist (§5.285): its lines' moves (UCI from the start) as the
 * owner put them; a line named nowhere follows them in its own place. The latest per side decides.
 */
export interface OrderEvent extends Base {
  k: 'order';
  card: string;
  color: 'white' | 'black';
  lines: string[];
}
/** A game card's priority in review (the owner's request of 2026-11-12): `normal` when it has none. */
export type CardRank = 'high' | 'normal' | 'low';
export const CARD_RANKS: readonly CardRank[] = ['high', 'normal', 'low'];
/**
 * A game card (`m|…`, a sequence included) or a plan card (`p|…`) ranked: due cards of a higher
 * rank are asked first, then new ones. The latest per card decides; `normal` clears it.
 */
export interface RankEvent extends Base {
  k: 'rank';
  card: string;
  p: CardRank;
}
/**
 * A course endgame's score (PLAN.md §5.175, synced): Stockfish's verdict on one chapter, kept as the
 * `CourseScore` it is (`sc`, `v: 3`), on the card `e|<chapter start's key>`. The latest of a card decides.
 */
export interface CourseScoreEvent extends Base {
  k: 'cscore';
  card: string;
  sc: Record<string, unknown>;
}
/** A course drill taken off the list (`on`, the card `e|<key>`) or put back; the latest decides. */
export interface CourseDrillEvent extends Base {
  k: 'cdrill';
  card: string;
  on: boolean;
}
/**
 * A course drill's own goal, chosen by the user (PLAN.md §5.193, card `e|<key>`): `g` is
 * `{ hold }` (a draw's moves) or `{ until }` (a win's end), `{}` the course's own again. The latest decides.
 */
export interface CourseGoalEvent extends Base {
  k: 'cgoal';
  card: string;
  g: Record<string, unknown>;
}
/**
 * A checklist line's failed line (PLAN.md §5.208), card `c|<leaf>`, named by `g` (the lost game's
 * id): opened with `m` (the game's moves from the line's end, UCI, spaced), `preset` and `at` (the
 * losing move's index in `m`, when one was found); a try not won is `on` with no `m`; `on: false`
 * clears it (a try won, or taken out).
 */
export interface FailedEvent extends Base {
  k: 'failed';
  card: string;
  g: string;
  on: boolean;
  m?: string;
  preset?: string;
  at?: number;
}
/**
 * A lesson (§5.304, card `n|<sid>|<lesson id>`): `start` when it is opened, `done` when its last step is
 * reached (`m` the "your move" steps missed on the first try in that pass), `move` a "your move" step
 * answered (`s` its index, `ok` right the first try, `u` the first move played, standard UCI). A version
 * before this one reads past it.
 */
export interface LessonEvent extends Base {
  k: 'lesson';
  card: string;
  a: 'start' | 'done' | 'move';
  s?: number;
  ok?: boolean;
  u?: string;
  m?: number;
}
/**
 * A final test finished (§5.321), card `y|<sid>|<w|b>|<moves>` (`testCard`): `g` its games, `ok` those without
 * a miss, `x` the repertoire moves missed, each once. The latest of a card is the one shown and drilled.
 */
export interface TestEvent extends Base {
  k: 'test';
  card: string;
  g: number;
  ok: number;
  x: string[];
}
export type KnownEvent =
  | ReviewEvent
  | SuspendEvent
  | UnsuspendEvent
  | ForgetEvent
  | TaughtEvent
  | PinEvent
  | UnpinEvent
  | DrillEvent
  | RetryEvent
  | AltEvent
  | StormEvent
  | SnapshotEvent
  | DropEvent
  | RelapseEvent
  | PlanEvent
  | IdeaEvent
  | DismissEvent
  | SavedEvent
  | PlayedEvent
  | PracticeEvent
  | LineEvent
  | NoteEvent
  | ChecklistEvent
  | PickEvent
  | OrderEvent
  | RankEvent
  | CourseScoreEvent
  | CourseDrillEvent
  | CourseGoalEvent
  | GradeEvent
  | FailedEvent
  | AnswerEvent
  | LessonEvent
  | TestEvent;
export const KNOWN_KINDS = ['review', 'suspend', 'unsuspend', 'forget', 'taught', 'pin', 'unpin', 'drill', 'retry', 'alt', 'storm', 'snapshot', 'drop', 'relapse', 'plan', 'idea', 'dismiss', 'saved', 'played', 'practice', 'line', 'note', 'checklist', 'pick', 'order', 'rank', 'cscore', 'cdrill', 'cgoal', 'grade', 'failed', 'answer', 'lesson', 'test'] as const;

/** A line as read. `event` is set for the kinds this code knows; `raw` is always the line itself. */
export interface LogLine {
  n: number;
  t: string;
  k: string;
  event?: KnownEvent;
  raw: string;
}

export interface LineProblem {
  /** 1-based line number in the file. */
  line: number;
  text: string;
  reason: string;
}

const UCI_LINE = /^[a-h][1-8][a-h][1-8][qrbn]?( [a-h][1-8][a-h][1-8][qrbn]?)*$/;
function isChecklistLine(x: unknown): x is ChecklistLine {
  if (typeof x !== 'object' || x === null) return false;
  const { m, p } = x as Record<string, unknown>;
  return typeof m === 'string' && UCI_LINE.test(m) && typeof p === 'number' && p >= 0 && p <= 1;
}

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

/** Reads a progress file. A line that won't parse is reported and skipped, never fatal. */
export function parseLog(text: string): { lines: LogLine[]; problems: LineProblem[] } {
  const lines: LogLine[] = [];
  const problems: LineProblem[] = [];
  text.split('\n').forEach((raw, index) => {
    if (raw.trim() === '') return;
    const problem = (reason: string) => problems.push({ line: index + 1, text: raw.length > 200 ? `${raw.slice(0, 200)}…` : raw, reason });
    let o: Record<string, unknown>;
    try {
      const value: unknown = JSON.parse(raw);
      if (typeof value !== 'object' || value === null || Array.isArray(value)) return problem('not a JSON object');
      o = value as Record<string, unknown>;
    } catch {
      return problem('not JSON');
    }
    const { n, t, k, v } = o;
    if (!Number.isSafeInteger(n) || (n as number) < 1) return problem('n must be a positive integer');
    if (typeof t !== 'string' || !ISO.test(t)) return problem('t must be a UTC time like 2026-10-05T14:03:12.345Z');
    if (typeof k !== 'string' || k === '') return problem('k must name the kind');
    const line: LogLine = { n: n as number, t, k, raw };
    if (v === 1 && (KNOWN_KINDS as readonly string[]).includes(k)) {
      const event = knownEvent(o);
      if (typeof event === 'string') return problem(event);
      line.event = event;
    }
    lines.push(line);
  });
  return { lines, problems };
}

function knownEvent(o: Record<string, unknown>): KnownEvent | string {
  const card = o['card'];
  if (typeof card !== 'string' || card === '') return 'card must be a card ID';
  const base = { v: 1 as const, n: o['n'] as number, t: o['t'] as string, card };
  switch (o['k']) {
    case 'review': {
      const g = o['g'];
      if (g !== 1 && g !== 2 && g !== 3 && g !== 4) return 'g must be a grade from 1 to 4';
      const ms = o['ms'];
      if (ms !== undefined && (typeof ms !== 'number' || !(ms >= 0))) return 'ms must be a non-negative number';
      const w = o['w'];
      if (w !== undefined && (!Array.isArray(w) || !w.every((m) => typeof m === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m)))) return 'w must be a list of moves in UCI';
      const h = o['h'];
      if (h !== undefined && h !== 1) return 'h must be 1 when present';
      const event: ReviewEvent = { ...base, k: 'review', g };
      if (ms !== undefined) event.ms = ms as number;
      if (w !== undefined) event.w = w as string[];
      if (h !== undefined) event.h = 1;
      return event;
    }
    case 'suspend':
      return { ...base, k: 'suspend' };
    case 'unsuspend':
      return { ...base, k: 'unsuspend' };
    case 'taught':
      return { ...base, k: 'taught' };
    case 'pin':
      return { ...base, k: 'pin' };
    case 'unpin':
      return { ...base, k: 'unpin' };
    case 'drill':
    case 'retry': {
      const ok = o['ok'];
      if (typeof ok !== 'boolean') return 'ok must be true or false';
      return { ...base, k: o['k'], ok };
    }
    case 'alt': {
      const on = o['on'];
      if (typeof on !== 'boolean') return 'on must be true or false';
      if (!/^r\|[^|]+\|[a-h][1-8][a-h][1-8][qrbn]?$/.test(card)) return 'card must be a move: r|<position>|<uci>';
      return { ...base, k: 'alt', on };
    }
    case 'storm': {
      if (!/^(s\|[^|]+|z\|([A-Za-z0-9]+|sim-[0-9a-f]{8}))$/.test(card)) return 'card must be a storm position (s|<position>) or a puzzle (z|<id>)';
      const b = o['b'];
      if (typeof b !== 'string' || !(STORM_BANDS as readonly string[]).includes(b)) return 'b must be a band: ' + STORM_BANDS.join(', ');
      const event: StormEvent = { ...base, k: 'storm', b: b as StormBand };
      const u = o['u'];
      if (u !== undefined) {
        if (typeof u !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(u)) return 'u must be a move in UCI';
        event.u = u;
      }
      const wp = o['wp'];
      if (wp !== undefined) {
        if (!Number.isSafeInteger(wp) || (wp as number) < 0 || (wp as number) > 1000) return 'wp must be tenths of a per cent, 0 to 1000';
        event.wp = wp as number;
      }
      const m = o['m'];
      if (m !== undefined) {
        if (m !== 'set') return 'm must be "set" when present';
        event.m = 'set';
      }
      const c = o['c'];
      if (c !== undefined) {
        if (typeof c !== 'string' || !/^[^/]+\/[^/]+$/.test(c)) return 'c must be <sid>/<cid>';
        event.c = c;
      }
      return event;
    }
    case 'snapshot': {
      if (!/^[mp]\|.+$/.test(card)) return 'card must be a game card (m|…) or a plan card (p|…)';
      const st = o['st'];
      if (st !== 0 && st !== 1 && st !== 2 && st !== 3) return 'st must be an FSRS state from 0 to 3';
      const nums: Record<string, number> = {};
      for (const f of ['stab', 'diff', 'reps', 'lapses', 'sched']) {
        const x = o[f];
        if (typeof x !== 'number' || !Number.isFinite(x) || x < 0) return `${f} must be a non-negative number`;
        nums[f] = x;
      }
      const last = o['last'];
      if (typeof last !== 'string' || !ISO.test(last)) return 'last must be a UTC time';
      const event: SnapshotEvent = { ...base, k: 'snapshot', st, stab: nums['stab']!, diff: nums['diff']!, reps: nums['reps']!, lapses: nums['lapses']!, sched: nums['sched']!, last };
      const first = o['first'];
      if (first !== undefined) {
        if (typeof first !== 'string' || !ISO.test(first)) return 'first must be a UTC time';
        event.first = first;
      }
      return event;
    }
    case 'drop': {
      const on = o['on'];
      if (typeof on !== 'boolean') return 'on must be true or false';
      const event: DropEvent = { ...base, k: 'drop', on };
      const line = o['line'];
      if (line !== undefined) {
        if (typeof line !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?(,[a-h][1-8][a-h][1-8][qrbn]?)*$/.test(line)) return 'line must be UCI moves joined by commas';
        event.line = line;
      }
      return event;
    }
    case 'relapse': {
      if (!card.startsWith('m|')) return 'card must be a game card (m|…)';
      const g = o['g'];
      if (typeof g !== 'string' || g === '') return 'g must name the game';
      const at = o['at'];
      if (typeof at !== 'string' || !ISO.test(at)) return 'at must be a UTC time';
      return { ...base, k: 'relapse', g, at };
    }
    case 'plan': {
      if (!card.startsWith('p|') || card.length < 3) return 'card must be a plan card (p|<position>)';
      const on = o['on'];
      if (typeof on !== 'boolean') return 'on must be true or false';
      const side = o['side'];
      if (side !== 'white' && side !== 'black') return 'side must be white or black';
      return { ...base, k: 'plan', on, side };
    }
    case 'idea': {
      if (!/^i\|[^|]+\|[^|]+$/.test(card)) return 'card must be an idea card (i|<sid>|<cid>)';
      const on = o['on'];
      if (typeof on !== 'boolean') return 'on must be true or false';
      return { ...base, k: 'idea', on };
    }
    case 'dismiss': {
      if (!card.startsWith('d|') || card.length < 3) return 'card must be a position (d|<position>)';
      const on = o['on'];
      if (typeof on !== 'boolean') return 'on must be true or false';
      return { ...base, k: 'dismiss', on };
    }
    case 'saved': {
      if (!card.startsWith('m|')) return 'card must be a game card (m|…)';
      const item = o['item'];
      if (typeof item !== 'object' || item === null || Array.isArray(item)) return 'item must be an object';
      return { ...base, k: 'saved', item: item as Record<string, unknown> };
    }
    case 'played': {
      if (!card.startsWith('h|')) return 'card must be a history entry (h|…)';
      const game = o['game'];
      if (typeof game !== 'object' || game === null || Array.isArray(game)) return 'game must be an object';
      return { ...base, k: 'played', game: game as Record<string, unknown> };
    }
    case 'practice': {
      if (!card.startsWith('x|') || card.length < 3) return 'card must be a position (x|<position>)';
      const res = o['res'];
      if (res !== 'win' && res !== 'draw' && res !== 'loss') return 'res must be win, draw or loss';
      const event: PracticeEvent = { ...base, k: 'practice', res };
      const preset = o['preset'];
      if (preset !== undefined) {
        if (typeof preset !== 'string' || preset === '') return 'preset must name the preset';
        event.preset = preset;
      }
      for (const f of ['cp', 'mv'] as const) {
        const x = o[f];
        if (x === undefined) continue;
        if (!Number.isSafeInteger(x)) return `${f} must be an integer`;
        event[f] = x as number;
      }
      const g = o['g'];
      if (g !== undefined) {
        if (g !== 2 && g !== 3 && g !== 4) return 'g must be 2, 3 or 4';
        event.g = g;
      }
      const ms = o['ms'];
      if (ms !== undefined) {
        if (!Number.isSafeInteger(ms) || (ms as number) < 0) return 'ms must be a non-negative integer';
        event.ms = ms as number;
      }
      return event;
    }
    case 'line': {
      if (!/^l\|[^|]+\|[^|]+\|\S+( \S+)*$/.test(card)) return 'card must be a line: l|<sid>|<cid>|<moves>';
      const mark = o['mark'];
      if (mark !== 'paused' && mark !== 'must' && mark !== 'none') return 'mark must be paused, must or none';
      return { ...base, k: 'line', mark };
    }
    case 'answer': {
      if (!/^v\|[^|]+\|[a-z0-9][a-z0-9-]{0,39}\|[A-Za-z0-9.,+#=-]{1,400}$/.test(card)) return 'card must be a review item (v|<sid>|<list>|<item>)';
      const a = o['a'];
      if (a !== 'ok' && a !== 'no' && a !== 'open') return 'a must be ok, no or open';
      const note = o['note'];
      if (note !== undefined && typeof note !== 'string') return 'note must be a string';
      const by = o['by'];
      if (by !== undefined && by !== 'all-open' && by !== 'all-low') return 'by must be all-open or all-low';
      return { ...base, k: 'answer', a, ...(note ? { note } : {}), ...(by ? { by } : {}) };
    }
    case 'lesson': {
      if (!/^n\|[A-Za-z0-9]{8}\|[a-z0-9][a-z0-9-]{0,59}$/.test(card)) return 'card must be a lesson (n|<sid>|<lesson id>)';
      const a = o['a'];
      if (a !== 'start' && a !== 'done' && a !== 'move') return 'a must be start, done or move';
      const event: LessonEvent = { ...base, k: 'lesson', a };
      if (a === 'move') {
        const s = o['s'];
        if (!Number.isSafeInteger(s) || (s as number) < 0) return 's must be a step index';
        if (typeof o['ok'] !== 'boolean') return 'ok must be true or false';
        event.s = s as number;
        event.ok = o['ok'];
        const u = o['u'];
        if (u !== undefined) {
          if (typeof u !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(u)) return 'u must be a move in UCI';
          event.u = u;
        }
      }
      if (a === 'done' && o['m'] !== undefined) {
        if (!Number.isSafeInteger(o['m']) || (o['m'] as number) < 0) return 'm must be a count';
        event.m = o['m'] as number;
      }
      return event;
    }
    case 'test': {
      if (!parseTestCard(card)) return 'card must be a test (y|<sid>|<w|b>|<moves>)';
      const { g, ok, x } = o;
      if (!Number.isSafeInteger(g) || (g as number) < 1) return 'g must be a positive integer';
      if (!Number.isSafeInteger(ok) || (ok as number) < 0 || (ok as number) > (g as number)) return 'ok must be a count of the games';
      if (!Array.isArray(x) || !x.every((c) => typeof c === 'string' && /^r\|[^|]+\|[a-h][1-8][a-h][1-8][qrbn]?$/.test(c))) return 'x must be a list of repertoire moves (r|<position>|<uci>)';
      return { ...base, k: 'test', g: g as number, ok: ok as number, x: [...(x as string[])] };
    }
    case 'note': {
      if (!card.startsWith('m|') || card.length < 3) return 'card must be a game card (m|…)';
      const text = o['text'];
      if (typeof text !== 'string') return 'text must be a string';
      return { ...base, k: 'note', text };
    }
    case 'checklist': {
      if (!card.startsWith('t|') || card.length < 3) return 'card must be a study (t|<sid>)';
      const color = o['color'];
      if (color !== 'white' && color !== 'black') return 'color must be white or black';
      const ply = o['ply'];
      if (!Number.isSafeInteger(ply) || (ply as number) < 0) return 'ply must be a non-negative integer';
      const count = o['count'];
      if (!Number.isSafeInteger(count) || (count as number) < 1) return 'count must be a positive integer';
      const lists: Record<'lines' | 'reserve' | 'gaps', ChecklistLine[]> = { lines: [], reserve: [], gaps: [] };
      for (const f of ['lines', 'reserve', 'gaps'] as const) {
        const x = o[f];
        if (!Array.isArray(x) || !x.every(isChecklistLine)) return `${f} must be a list of lines ({m: moves in UCI, p: a share})`;
        lists[f] = x.map((l: ChecklistLine) => ({ m: l.m, p: l.p }));
      }
      const event: ChecklistEvent = { ...base, k: 'checklist', color, ply: ply as number, count: count as number, ...lists };
      const calls = o['calls'];
      if (calls !== undefined) {
        if (!Number.isSafeInteger(calls) || (calls as number) < 0) return 'calls must be a non-negative integer';
        event.calls = calls as number;
      }
      const cut = o['cut'];
      if (cut !== undefined && cut !== 1) return 'cut must be 1 when present';
      if (cut === 1) event.cut = 1;
      return event;
    }
    case 'pick': {
      if (!card.startsWith('t|') || card.length < 3) return 'card must be a study (t|<sid>)';
      const color = o['color'];
      if (color !== 'white' && color !== 'black') return 'color must be white or black';
      const m = o['m'];
      if (typeof m !== 'string' || !UCI_LINE.test(m)) return 'm must be moves in UCI, spaced';
      const on = o['on'];
      if (typeof on !== 'boolean') return 'on must be true or false';
      const x = o['x'];
      if (x === undefined) return { ...base, k: 'pick', color, m, on };
      const kept = Array.isArray(x) && x.every((s) => typeof s === 'string') ? normalLeaveOut(x as string[]) : undefined;
      if (!kept || kept.length !== (x as string[]).length) return `x must be at most ${LEAVE_OUT_MAX} different moves in SAN`;
      const plies = m.split(' ').length;
      if (misnumbered(kept, plies, color)) return `a numbered move of x must be the opponent’s next after m (${nextNumber(plies, color)})`;
      return { ...base, k: 'pick', color, m, on, ...(kept.length ? { x: kept } : {}) };
    }
    case 'order': {
      if (!card.startsWith('t|') || card.length < 3) return 'card must be a study (t|<sid>)';
      const color = o['color'];
      if (color !== 'white' && color !== 'black') return 'color must be white or black';
      const lines = o['lines'];
      if (!Array.isArray(lines) || !lines.every((l) => typeof l === 'string' && UCI_LINE.test(l))) return 'lines must be a list of moves in UCI, spaced';
      return { ...base, k: 'order', color, lines: [...(lines as string[])] };
    }
    case 'rank': {
      if (!/^[mp]\|./.test(card)) return 'card must be a game card (m|…) or a plan card (p|…)';
      const p = o['p'];
      if (typeof p !== 'string' || !(CARD_RANKS as readonly string[]).includes(p)) return 'p must be high, normal or low';
      return { ...base, k: 'rank', p: p as CardRank };
    }
    case 'cscore': {
      if (!card.startsWith('e|') || card.length < 3) return 'card must be a course endgame (e|<position>)';
      const sc = o['sc'];
      if (typeof sc !== 'object' || sc === null || Array.isArray(sc)) return 'sc must be an object';
      if ((sc as Record<string, unknown>)['key'] !== card.slice(2)) return 'sc.key must be the card’s position';
      return { ...base, k: 'cscore', sc: sc as Record<string, unknown> };
    }
    case 'cdrill': {
      if (!card.startsWith('e|') || card.length < 3) return 'card must be a course endgame (e|<position>)';
      const on = o['on'];
      if (typeof on !== 'boolean') return 'on must be true or false';
      return { ...base, k: 'cdrill', on };
    }
    case 'cgoal': {
      if (!card.startsWith('e|') || card.length < 3) return 'card must be a course endgame (e|<position>)';
      const g = o['g'];
      if (typeof g !== 'object' || g === null || Array.isArray(g)) return 'g must be an object';
      return { ...base, k: 'cgoal', g: g as Record<string, unknown> };
    }
    case 'grade': {
      if (!card.startsWith('x|') || card.length < 3) return 'card must be a position (x|<position>)';
      const g = o['g'];
      if (g !== 2 && g !== 3 && g !== 4) return 'g must be 2, 3 or 4';
      return { ...base, k: 'grade', g };
    }
    case 'failed': {
      if (!card.startsWith('c|') || card.length < 3) return 'card must be a checklist line (c|<position>)';
      const g = o['g'];
      if (typeof g !== 'string' || g === '' || g.length > 80) return 'g must name the failed line';
      const on = o['on'];
      if (typeof on !== 'boolean') return 'on must be true or false';
      const event: FailedEvent = { ...base, k: 'failed', g, on };
      const m = o['m'];
      if (m !== undefined) {
        if (typeof m !== 'string' || !UCI_LINE.test(m)) return 'm must be moves in UCI, spaced';
        event.m = m;
        const preset = o['preset'];
        if (typeof preset !== 'string' || preset === '') return 'preset must name the preset';
        event.preset = preset;
        const at = o['at'];
        if (at !== undefined) {
          if (!Number.isSafeInteger(at) || (at as number) < 0 || (at as number) >= m.split(' ').length) return 'at must be a move of m';
          event.at = at as number;
        }
      }
      return event;
    }
    default:
      return { ...base, k: 'forget' };
  }
}

/** One event as a line, keys in a fixed order. */
export function formatEvent(event: KnownEvent): string {
  const o: Record<string, unknown> = { v: 1, n: event.n, t: event.t, k: event.k, card: event.card };
  if (event.k === 'review') {
    o['g'] = event.g;
    if (event.ms !== undefined) o['ms'] = event.ms;
    if (event.w !== undefined) o['w'] = event.w;
    if (event.h !== undefined) o['h'] = event.h;
  }
  if (event.k === 'drill' || event.k === 'retry') o['ok'] = event.ok;
  if (event.k === 'alt') o['on'] = event.on;
  if (event.k === 'snapshot') {
    Object.assign(o, { st: event.st, stab: event.stab, diff: event.diff, reps: event.reps, lapses: event.lapses, sched: event.sched, last: event.last });
    if (event.first !== undefined) o['first'] = event.first;
  }
  if (event.k === 'drop') {
    o['on'] = event.on;
    if (event.line !== undefined) o['line'] = event.line;
  }
  if (event.k === 'relapse') Object.assign(o, { g: event.g, at: event.at });
  if (event.k === 'plan') Object.assign(o, { on: event.on, side: event.side });
  if (event.k === 'dismiss' || event.k === 'idea') o['on'] = event.on;
  if (event.k === 'line') o['mark'] = event.mark;
  if (event.k === 'note') o['text'] = event.text;
  if (event.k === 'answer') {
    o['a'] = event.a;
    if (event.note) o['note'] = event.note;
    if (event.by) o['by'] = event.by;
  }
  if (event.k === 'lesson') {
    o['a'] = event.a;
    if (event.s !== undefined) o['s'] = event.s;
    if (event.ok !== undefined) o['ok'] = event.ok;
    if (event.u !== undefined) o['u'] = event.u;
    if (event.m !== undefined) o['m'] = event.m;
  }
  if (event.k === 'test') Object.assign(o, { g: event.g, ok: event.ok, x: event.x });
  if (event.k === 'checklist') {
    Object.assign(o, { color: event.color, ply: event.ply, count: event.count, lines: event.lines, reserve: event.reserve, gaps: event.gaps });
    if (event.calls !== undefined) o['calls'] = event.calls;
    if (event.cut !== undefined) o['cut'] = event.cut;
  }
  if (event.k === 'pick') {
    Object.assign(o, { color: event.color, m: event.m, on: event.on });
    if (event.x?.length) o['x'] = event.x;
  }
  if (event.k === 'order') Object.assign(o, { color: event.color, lines: event.lines });
  if (event.k === 'rank') o['p'] = event.p;
  if (event.k === 'cscore') o['sc'] = event.sc;
  if (event.k === 'cdrill') o['on'] = event.on;
  if (event.k === 'cgoal') o['g'] = event.g;
  if (event.k === 'saved') o['item'] = event.item;
  if (event.k === 'played') o['game'] = event.game;
  if (event.k === 'practice') {
    o['res'] = event.res;
    if (event.preset !== undefined) o['preset'] = event.preset;
    if (event.cp !== undefined) o['cp'] = event.cp;
    if (event.mv !== undefined) o['mv'] = event.mv;
    if (event.g !== undefined) o['g'] = event.g;
    if (event.ms !== undefined) o['ms'] = event.ms;
  }
  if (event.k === 'grade') o['g'] = event.g;
  if (event.k === 'failed') {
    Object.assign(o, { g: event.g, on: event.on });
    if (event.m !== undefined) o['m'] = event.m;
    if (event.preset !== undefined) o['preset'] = event.preset;
    if (event.at !== undefined) o['at'] = event.at;
  }
  if (event.k === 'storm') {
    o['b'] = event.b;
    if (event.u !== undefined) o['u'] = event.u;
    if (event.wp !== undefined) o['wp'] = event.wp;
    if (event.m !== undefined) o['m'] = event.m;
    if (event.c !== undefined) o['c'] = event.c;
  }
  return JSON.stringify(o);
}

/** A file from lines, in the order given, each kept exactly as it was read. */
export function writeLog(lines: readonly { raw: string }[]): string {
  return lines.map((l) => `${l.raw}\n`).join('');
}
