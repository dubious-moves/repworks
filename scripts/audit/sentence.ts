// A likely reply that a comment shows in a sentence (PLAN.md §5.256): "7... Bxc3+ is met by 8. bxc3" in the comment on our
// move before the reply shows the reply and our answer as well as the clickable line "(7... Bxc3+ 8. bxc3)" would, and the
// comment rules make a plain recapture a sentence. `judge --check` listed such a reply as not shown; `siblings` read such a
// sentence as a reason since §5.245. Pure: the comment and the position before the reply in, the sentence and our move out.
import type { Position } from 'chessops/chess';
import { makeSan, parseSan } from 'chessops/san';

const bare = (s: string) => s.replace(/[+#!?]/g, '');
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// As siblings reads them (§5.244), a colon before a capital ending a sentence too; but a move's number is no end ("7... Bxc3+",
// "met by 8. Nxc3"): a full stop after a digit and at most two more stops does not split.
const sentencesOf = (text: string): string[] => text.replace(/\s+/g, ' ').split(/(?<=[!?:;]|(?<!\d\.{0,2})\.)\s+(?=[A-Z(]|\d+\.)/).map((s) => s.trim()).filter(Boolean);
// A move as a word: a piece move, a capture, a pawn move, castling; its check sign and marks after it.
const SAN_WORD = /(^|[^A-Za-z0-9])((\d+)\s*(\.{1,3}|…)\s*)?(?:\.\.\.\s*)?([KQRBN][a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?|[a-h]x[a-h][1-8](?:=[QRBN])?|[a-h][1-8](?:=[QRBN])?|O-O-O|O-O)[+#]?[!?]*(?![A-Za-z0-9])/g;

export interface SentenceShown {
  /** The sentence as written (clickable lines in parentheses taken out). */
  sentence: string;
  /** Our answer it names, as the chapter writes SANs. */
  ours: string;
}

/**
 * Whether a sentence of `comment` names `reply` (played at `before`) and an answer of ours to it. The reply is named as a
 * word, with or without its number ("7... Bxc3+", "...Bxc3", "Bxc3"); our answer is a move legal after the reply named in
 * the same sentence, after the reply, and read as ours only where nothing else could be meant: written with our move's
 * number ("8. bxc3"), the walk's own move (`walk`), or a piece move or capture ("bxc3", "Nxd4"). A bare square ("e5") without
 * a number reads as a square, not a move ("the bishop that eyed e5"). A clickable line in parentheses is no sentence (the
 * comment lines read it as a line).
 */
export function shownInSentence(comment: string, before: Position, reply: string, walk?: string): SentenceShown | undefined {
  const move = parseSan(before, reply);
  if (!move) return undefined;
  const after = before.clone();
  after.play(move);
  if (after.isEnd()) return undefined;
  let prose = comment;
  for (let i = 0; i < 5; i++) prose = prose.replace(/\([^()]*\)/g, ' ');
  const replyRe = new RegExp(`(^|[^A-Za-z0-9])(\\d+\\s*\\.+\\s*)?(\\.\\.\\.\\s*)?${escape(bare(reply))}(?![A-Za-z0-9])`);
  const ourNumber = after.turn === 'white' ? new RegExp(`^${after.fullmoves}\\s*\\.$`) : new RegExp(`^${after.fullmoves}\\s*(\\.\\.\\.|…|\\.\\.)$`);
  for (const sentence of sentencesOf(prose)) {
    const at = replyRe.exec(sentence);
    if (!at) continue;
    const rest = sentence.slice(at.index + at[0].length);
    for (const m of rest.matchAll(SAN_WORD)) {
      const san = m[5]!;
      const ours = parseSan(after, san);
      if (!ours) continue;
      const written = makeSan(after, ours);
      const numbered = m[3] !== undefined && ourNumber.test(`${m[3]}${m[4]}`);
      const isWalk = walk !== undefined && bare(walk) === bare(written);
      const pieceOrCapture = /^[KQRBN]|x|^O-O/.test(san);
      if (numbered || isWalk || pieceOrCapture) return { sentence, ours: written };
    }
  }
  return undefined;
}
