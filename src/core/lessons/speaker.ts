// The lesson player's speech (PLAN.md §5.304): a port, so core stays pure and the tests can fake it. The
// browser's Web Speech API implements it (src/platform/lessonSpeaker.ts); a browser without it says
// nothing, and the text stays on the screen.

export interface SpeakerVoice {
  /** The voice's name, as the browser gives it: how a chosen voice is kept. */
  name: string;
  lang: string;
}

export interface Speaker {
  /** Whether anything can be said here at all. */
  available(): boolean;
  /** The voices the browser offers (may be empty until it has loaded them). */
  voices(): SpeakerVoice[];
  /** Called when the voices change (they arrive late in Chrome); returns its removal. */
  onVoices(listener: () => void): () => void;
  /** Says the text, cutting off whatever was being said; resolves when it is said, stopped or can't be. */
  speak(text: string, options: { voice?: string; rate: number }): Promise<void>;
  stop(): void;
}

/** A speaker that says nothing: before the composition root sets one, and in a browser without speech. */
export const SILENT: Speaker = {
  available: () => false,
  voices: () => [],
  onVoices: () => () => {},
  speak: () => Promise.resolve(),
  stop: () => {},
};

/** What a step says aloud: its own speech, else its text with the moves read as words. */
export function spokenText(text: string, speech: string | undefined): string {
  return speech ?? sayMoves(text);
}

const PIECE: Record<string, string> = { K: 'King', Q: 'Queen', R: 'Rook', B: 'Bishop', N: 'Knight' };

/**
 * SAN in a text read as words, as a voice would stumble on it: "5...Nh5" as "Knight h5", "Bxf4" as
 * "Bishop takes f4", "O-O" as "castles", "+" as "check". Move numbers are left out.
 */
export function sayMoves(text: string): string {
  return text
    .replace(/\b\d+\s*(\.\.\.|…|\.)\s*(?=[KQRBNa-hO])/g, '')
    .replace(/\bO-O-O\b[+#]?/g, 'castles long')
    .replace(/\bO-O\b[+#]?/g, 'castles')
    .replace(/\b([KQRBN])([a-h]?[1-8]?)(x?)([a-h][1-8])(=[QRBN])?([+#]?)/g, (_m, p: string, from: string, x: string, to: string, promo: string | undefined, check: string) => [PIECE[p], from, x ? 'takes' : '', to, promo ? `promotes to ${PIECE[promo[1]!]}` : '', check === '+' ? 'check' : check === '#' ? 'mate' : ''].filter(Boolean).join(' '))
    .replace(/\b([a-h])x([a-h][1-8])(=[QRBN])?([+#]?)/g, (_m, f: string, to: string, promo: string | undefined, check: string) => [f, 'takes', to, promo ? `promotes to ${PIECE[promo[1]!]}` : '', check === '+' ? 'check' : check === '#' ? 'mate' : ''].filter(Boolean).join(' '))
    .replace(/\b([a-h][1-8])(=[QRBN])?([+#])/g, (_m, to: string, promo: string | undefined, check: string) => [to, promo ? `promotes to ${PIECE[promo[1]!]}` : '', check === '+' ? 'check' : 'mate'].filter(Boolean).join(' '))
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * What a lesson step says aloud: its words, said to be a mistake at the first step of a mistake line
 * (PLAN.md §5.306), as the banner over the board shows it to the eye.
 */
export function stepWords(step: { text: string; speech?: string; mistake?: { label: string; first: boolean } }): string {
  const words = spokenText(step.text, step.speech);
  return step.mistake?.first ? `A mistake, not to play: ${sayMoves(step.mistake.label)}. ${words}` : words;
}
