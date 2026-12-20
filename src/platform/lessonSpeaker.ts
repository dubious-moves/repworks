// The lesson player's speech (PLAN.md §5.304) through the browser's Web Speech API: the `Speaker` port of
// src/core/lessons/speaker.ts. Nothing here throws: a browser without it (or with no voice) says nothing.
import type { Speaker, SpeakerVoice } from '../core/lessons/speaker.ts';

const has = (): boolean => typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined';

export const webSpeaker: Speaker = {
  available: has,
  voices(): SpeakerVoice[] {
    if (!has()) return [];
    try {
      return speechSynthesis.getVoices().map((v) => ({ name: v.name, lang: v.lang }));
    } catch {
      return [];
    }
  },
  onVoices(listener) {
    if (!has()) return () => {};
    try {
      speechSynthesis.addEventListener('voiceschanged', listener);
      return () => speechSynthesis.removeEventListener('voiceschanged', listener);
    } catch {
      return () => {};
    }
  },
  speak(text, options) {
    return new Promise((resolve) => {
      if (!has() || !text) return resolve();
      try {
        speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = options.rate;
        const voice = options.voice ? speechSynthesis.getVoices().find((v) => v.name === options.voice) : undefined;
        if (voice) {
          utterance.voice = voice;
          utterance.lang = voice.lang;
        }
        utterance.onend = () => resolve();
        utterance.onerror = () => resolve();
        speechSynthesis.speak(utterance);
      } catch {
        resolve();
      }
    });
  },
  stop() {
    if (!has()) return;
    try {
      speechSynthesis.cancel();
    } catch {
      // Nothing to stop.
    }
  },
};
