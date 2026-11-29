// Which sound a verdict gets on the Chessnut Move (PLAN.md §5.229, the owner's request of
// 2026-11-29): four recorded sounds, one per kind of answer. Pure: the band in, the sound out; the
// files are played by src/platform/sound.ts.

/** The four sounds: the best (or a great) move, a good-enough one, an inaccuracy or a mistake, a blunder. */
export type VerdictSound = 'best' | 'good' | 'mistake' | 'blunder';

/** What the sound is chosen from: a storm verdict's band, whether the top move was played, a puzzle. */
export interface SoundedVerdict {
  /** The band ('great' … 'blunder', 'unknown', 'unanswered'). */
  band: string;
  /** The top move was played. */
  top?: boolean | undefined;
}

/**
 * The sound for a verdict: the best or a great move, a good one, an inaccuracy or a mistake (the
 * two bands the screen tells apart, one sound), a blunder. A puzzle's solution is a great move and
 * its miss a blunder, as the storm grades them. No sound for no verdict.
 */
export function verdictSoundFor(v: SoundedVerdict): VerdictSound | undefined {
  if (v.top) return 'best';
  switch (v.band) {
    case 'great':
      return 'best';
    case 'good':
      return 'good';
    case 'ok':
    case 'bad':
      return 'mistake';
    case 'blunder':
      return 'blunder';
    default:
      return undefined;
  }
}
