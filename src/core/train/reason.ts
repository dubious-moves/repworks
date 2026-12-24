// What a wrong move in training is told (PLAN.md §5.322): the best there is of what is known of it, so that
// every wrong move gets an answer. In this order: the sentence a session wrote for it (`why/`), a lesson's
// answer to exactly that move (§5.304), the repertoire's own ("our move with Black's pawn on c6, not c5",
// "our move, but too early"), and the opponent's best reply. Never our move by name: it is asked again. What
// names it waits until it is on the board (`then`). Pure.
import type { PositionKey } from '../chess/positionKey.ts';
import type { Lesson } from '../lessons/lesson.ts';
import type { RepertoireIndex } from '../repertoire/index.ts';
import { comesLater, differenceWords, ownElsewhere, squaresApart, squaresOf } from './nearby.ts';
import { namesMove, type WhyFile, type WhyPosition, type WhySize } from './why.ts';

export interface ReasonOf {
  index: RepertoireIndex;
  /** The study trained, and its side. */
  sid: string;
  side: 'white' | 'black';
  /** The position asked, with its move number. */
  key: PositionKey;
  moveNo: number;
  /** The move played, and ours there: standard UCI, and ours as SAN. */
  uci: string;
  ours: { uci: string; san: string };
  /** The study's reasons, one file a chapter. */
  why: readonly WhyFile[];
  lessons: readonly Lesson[];
}

export interface Look {
  key: PositionKey;
  /** The move played, right there. */
  uci: string;
  /** The moves to and with it. */
  path: string[];
  /** What differs, in words. */
  words: string;
  /** The sentence a session wrote for it. */
  text?: string;
  squares: string[];
}

export interface Reason {
  from: 'written' | 'lesson' | 'look' | 'early' | 'reply' | 'none';
  size?: WhySize;
  /** Said at once; empty when nothing is known but its size. */
  text: string;
  /** Said once our move is on the board. */
  then?: string;
  /** What the board plays after the wrong move. */
  line: string[];
  /** The look-alike where the move played is right. */
  look?: Look;
}

/** A study's entry for a position, while its move is still ours. */
export function whyAt(why: readonly WhyFile[], key: PositionKey, ours: string): WhyPosition | undefined {
  for (const f of why) {
    const at = f.positions.get(key);
    if (at?.ours === ours) return at;
  }
  return undefined;
}

/** What our move there is for: the study's first move's words, or another's of ours. */
export function whyFor(why: readonly WhyFile[], key: PositionKey, ours: string): string | undefined {
  const main = whyAt(why, key, ours)?.for;
  return main ?? why.map((f) => f.positions.get(key)?.others.get(ours)).find((t) => t !== undefined);
}

/** A FEN's position key without its en passant square: a lesson's FEN may name one no pawn can take on. */
const placeOf = (fen: string) => fen.split(' ').slice(0, 3).join(' ');

/** A lesson's answer to exactly this wrong move, where one of them asks this position. */
export function lessonSays(lessons: readonly Lesson[], key: PositionKey, uci: string): string | undefined {
  const place = placeOf(key);
  for (const l of lessons) {
    for (const s of l.steps) {
      if (!s.ask || placeOf(s.before) !== place) continue;
      const w = s.ask.wrong.find((x) => x.uci === uci);
      if (w) return w.text;
    }
  }
  return undefined;
}

/** "6...e5" or "7. dxe5": the opponent's first reply, by the move asked's number. */
export const numberedReply = (san: string, moveNo: number, side: 'white' | 'black'): string => (side === 'white' ? `${moveNo}...${san}` : `${moveNo + 1}. ${san}`);

/** The best reply said; nothing after a move about as good as ours. */
const replyWords = (line: readonly string[], size: WhySize | undefined, moveNo: number, side: 'white' | 'black'): string =>
  line.length && size !== 'good' ? `${side === 'white' ? 'Black' : 'White'}’s best reply is ${numberedReply(line[0]!, moveNo, side)}.` : '';

/** A reason with what was measured since: its size, and the best reply where the words don't say more. */
export function measuredReason(r: Reason, found: { size: WhySize; line: string[] }, moveNo: number, side: 'white' | 'black'): Reason {
  if (r.size) return r;
  const reply = r.line.length || r.from === 'written' || r.from === 'lesson' ? '' : replyWords(found.line, found.size, moveNo, side);
  const text = [r.text, reply].filter(Boolean).join(' ');
  return { ...r, size: found.size, text, line: r.line.length ? r.line : found.line, from: r.from === 'none' && reply ? 'reply' : r.from };
}

const joined = (words: readonly string[]): string => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)!}`);

/** Differences named: more than two say nothing at a glance. */
const MOST_NAMED = 2;

export function reasonFor(of: ReasonOf): Reason {
  const at = whyAt(of.why, of.key, of.ours.uci);
  const known = at?.wrong.get(of.uci);
  const line = known?.line ?? [];
  const lesson = lessonSays(of.lessons, of.key, of.uci);
  const lessonNames = lesson !== undefined && namesMove(lesson, of.ours.san, of.side);
  const look = lookFor(of, known?.twin);
  const reply = replyWords(line, known?.size, of.moveNo, of.side);
  const withReply = (text: string) => (reply ? `${text} ${reply}` : text);
  const near = look && look.words && look.squares.length <= 2;
  const said: Pick<Reason, 'from' | 'text'> = known?.text
    ? { from: 'written', text: known.text }
    : lesson !== undefined && !lessonNames
      ? { from: 'lesson', text: lesson }
      : near
        ? { from: 'look', text: withReply(`Our move with ${look.words}.`) }
        : comesLater(of.index, of.sid, of.key, of.uci)
          ? { from: 'early', text: withReply('Our move, but too early.') }
          : look?.words
            ? { from: 'look', text: withReply(`Our move with ${look.words}.`) }
            : reply
              ? { from: 'reply', text: reply }
              : { from: 'none', text: '' };
  const then = known?.then ?? (lessonNames ? lesson : undefined) ?? whyFor(of.why, of.key, of.ours.uci);
  return { ...said, line, ...(known?.size ? { size: known.size } : {}), ...(then ? { then } : {}), ...(look ? { look } : {}) };
}

/** The look-alike a session named, while the move is still ours there; else the nearest the repertoire has. */
function lookFor(of: ReasonOf, named: { key: PositionKey; text?: string } | undefined): Look | undefined {
  const places = named && of.index.positions.get(named.key)?.own.get(of.uci)?.filter((o) => o.sid === of.sid);
  const shown = (key: PositionKey, path: string[], squares: string[]): Look => {
    const words = differenceWords(of.key, key, of.side);
    return { key, uci: of.uci, path, squares, words: words.length <= MOST_NAMED ? joined(words) : '' };
  };
  if (named && places?.length) {
    const path = [...places].sort((a, b) => a.path.length - b.path.length)[0]!.path;
    return { ...shown(named.key, [...path], squaresApart(squaresOf(of.key), squaresOf(named.key)) ?? []), ...(named.text ? { text: named.text } : {}) };
  }
  const e = ownElsewhere(of.index, of.sid, of.key, of.uci);
  return e && shown(e.key, [...e.at.path], e.squares);
}
