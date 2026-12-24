// The user's clock in a practice game (PLAN.md §5.323): the controls the owner plays online, on his
// side alone. The opponent answers at once, which would take away the thinking done on its time, so
// a turn's first seconds are free: the clock runs from `freeMs` after the opponent's move. Pure: the
// time a turn has taken is passed in.

export interface TimeControl {
  baseMs: number;
  incMs: number;
  /** A turn's free seconds: about a third of an opponent's average think at this control (Lichess, 1700 to 2300, after move 8: 23.5 s at 15+10, 10.4 s at 5+5). */
  freeMs: number;
}

export const CONTROLS = {
  '15+10': { baseMs: 900_000, incMs: 10_000, freeMs: 8_000 },
  '5+5': { baseMs: 300_000, incMs: 5_000, freeMs: 3_000 },
} as const satisfies Record<string, TimeControl>;
export type ClockId = keyof typeof CONTROLS;
export const CLOCK_IDS = Object.keys(CONTROLS) as ClockId[];
export const isClockId = (v: unknown): v is ClockId => typeof v === 'string' && Object.hasOwn(CONTROLS, v);

/** The clock of a game: what it showed when the turn began, and what the turn has taken since (its free seconds included). */
export interface GameClock {
  id: ClockId;
  left: number;
  used: number;
}

export const newClock = (id: ClockId): GameClock => ({ id, left: CONTROLS[id].baseMs, used: 0 });

/** `ms` more of the turn gone. */
export const spend = (c: GameClock, ms: number): GameClock => ({ ...c, used: c.used + Math.max(0, ms) });

/** What the clock shows: never under zero. */
export const leftOf = (c: GameClock): number => Math.max(0, c.left - Math.max(0, c.used - CONTROLS[c.id].freeMs));

/** What is left of the turn's free seconds. */
export const freeOf = (c: GameClock): number => Math.max(0, CONTROLS[c.id].freeMs - c.used);

/** How long until the flag falls, the user not moving. */
export const untilFlag = (c: GameClock): number => freeOf(c) + leftOf(c);

/** A turn begun again (a move taken back): the time it took stays taken. */
export const newTurn = (c: GameClock): GameClock => ({ id: c.id, left: leftOf(c), used: 0 });

/** The user's move made: the increment added. */
export const afterMove = (c: GameClock): GameClock => ({ id: c.id, left: leftOf(c) + CONTROLS[c.id].incMs, used: 0 });

/** Short of time, by Lichess's rule: an eighth of the start, 10 s at least and a minute at most. */
export const isLow = (c: GameClock): boolean => leftOf(c) <= Math.min(60_000, Math.max(10_000, CONTROLS[c.id].baseMs / 8));

/** "14:07"; under ten seconds with its tenths, "0:09.4". */
export function clockText(ms: number): string {
  if (ms < 10_000) return `0:0${(Math.floor(ms / 100) / 10).toFixed(1)}`;
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** A kept game's clock read back; undefined when it can't be read. */
export function readClock(v: unknown): GameClock | undefined {
  const c = v as Partial<GameClock> | null | undefined;
  if (typeof c !== 'object' || c === null || !isClockId(c.id)) return undefined;
  if (!Number.isFinite(c.left) || !Number.isFinite(c.used) || c.left! < 0 || c.used! < 0) return undefined;
  return { id: c.id, left: c.left!, used: c.used! };
}
