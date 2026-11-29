// Sounds and a buzz on this device (PLAN.md §5.159): one switch, kept in localStorage like the
// theme, off until turned on. The board plays a move or a capture as one is made on it, the best
// move's burst its two notes, and a wrong move's mark its buzz (src/ui/Board.tsx).
import { signal } from '@preact/signals';
import type { VerdictSound } from '../core/board/verdictSound.ts';
import { buzz, playSound, playVerdict, type Sound } from '../platform/sound.ts';

const KEY = 'repworks-sound';

function load(): boolean {
  try {
    return localStorage.getItem(KEY) === 'on';
  } catch {
    return false;
  }
}

export const soundOn = signal(load());

export function setSoundOn(on: boolean): void {
  soundOn.value = on;
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // kept for this page only
  }
  // Turned on by a click: a moment the browser lets audio start, so the first sound isn't lost.
  if (on) playSound('move');
}

/** When a recorded verdict sound last played: the board's burst and mark keep quiet for a moment after it. */
let verdictAt = -Infinity;
const VERDICT_QUIET_MS = 1500;

/**
 * A verdict on the Chessnut Move (PLAN.md §5.229): one of four recorded sounds, whatever the
 * Settings' sounds switch says (it is the board's own setting, `verdictSounds`, which the caller
 * has checked). Counted from the board's linking, not the knock switch: someone moving pieces by
 * hand is not looking at the screen.
 */
export function verdictSound(s: VerdictSound): void {
  verdictAt = Date.now();
  playVerdict(s);
}

export function sound(s: Sound): void {
  if (!soundOn.peek()) return;
  // The recorded verdict sound has just said it: not the burst's notes or the buzz over it.
  if ((s === 'right' || s === 'wrong') && Date.now() - verdictAt < VERDICT_QUIET_MS) return;
  playSound(s);
  if (s === 'wrong') buzz();
}
