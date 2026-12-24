// The check of a session's lessons (PLAN.md §5.304), the part with no process in it: which files, what
// the parser refuses, what reads but is likely wrong (an anchor no position of the study has, a step's
// text too long for a phone, a lesson too short or too long), and each "your move" graded by an engine
// given as a function (Stockfish at fixed nodes in `check.ts`, a fake in the tests). Since §5.306: a move of
// ours shown as a line to learn must be the repertoire's (else it is a mistake line, marked so), a step after
// a mistake line starts afresh from a FEN, and a mistake line shows a wrong move he played twice or more in
// training (once could be a slip of the mouse). Since §5.311, an idea lesson (one that names idea cards): each
// card is a card of a deck in the checkout, its position one of the lesson's "your move" steps with the card's
// answer; and its mistake lines show a move that is tempting (he played it twice, the card shows it as a side
// line, or Maia plays it 15% or more), since he cannot have made a mistake in a line he has not learned yet.
import { Chess, type Position } from 'chessops/chess';
import type { NormalMove } from 'chessops/types';
import { makeUci } from 'chessops/util';
import { parseFen } from 'chessops/fen';
import { makeSan, parseSan } from 'chessops/san';
import { positionKeyOf } from '../../src/core/chess/positionKey.ts';
import { classifyPath } from '../../src/core/data/layout.ts';
import { isIdeaLesson, numberedSan, parseLesson, type Lesson } from '../../src/core/lessons/lesson.ts';
import { teachesCard } from '../../src/core/lessons/ideas.ts';
import { isDeckChapter, makesIdeaCard, readIdea } from '../../src/core/ideas/cards.ts';
import { header } from '../../src/core/study/model.ts';
import { whiteShare } from '../../src/core/engine/winning.ts';
import type { Score } from '../../src/core/engine/uci.ts';
import type { Chapter } from '../../src/core/study/model.ts';
import { startPosition } from '../../src/core/study/tree.ts';
import { chapterName, visits } from '../audit/study.ts';

export type Level = 'error' | 'warning' | 'note';
export interface Finding {
  level: Level;
  /** The step, 0-based, when the finding is a step's. */
  step?: number;
  text: string;
}

export interface LessonFile {
  path: string;
  sid: string;
  id: string;
  text: string;
}

/** The lesson files of a checkout's paths, of one study or lesson when asked. */
export function lessonFiles(paths: Iterable<string>, read: (path: string) => string | undefined, only: { study?: string; lesson?: string } = {}): LessonFile[] {
  const out: LessonFile[] = [];
  for (const path of paths) {
    const where = classifyPath(path);
    if (where.kind !== 'lesson') continue;
    if (only.study && where.sid !== only.study) continue;
    if (only.lesson && where.id !== only.lesson) continue;
    const text = read(path);
    if (text !== undefined) out.push({ path, sid: where.sid, id: where.id, text });
  }
  return out.sort((a, b) => (a.path < b.path ? -1 : 1));
}

/** Every position of a chapter (its start and each move's, variations included), by key. */
export function chapterKeys(chapter: Chapter): Set<string> {
  const keys = new Set<string>();
  const start = startPosition(chapter);
  if (start) keys.add(positionKeyOf(start));
  for (const v of visits(chapter)) keys.add(positionKeyOf(v.after));
  return keys;
}

/** The steps a lesson is meant to have (the skill's 6 to 15), and the longest text that reads well under a phone's board. */
export const STEPS_MIN = 6;
export const STEPS_MAX = 15;
export const TEXT_LONG = 280;
/** In how many chapters a lesson's anchors lie, no one having them all, before it is one across chapters: two are often one branch in two chapters. */
export const SPANS = 3;

/** What the parser doesn't refuse but a session should look at: the anchors against the study, the sizes. */
export function staticFindings(lesson: Lesson, chapters: readonly Chapter[]): Finding[] {
  const out: Finding[] = [];
  const own = chapters.find((c) => c.id === lesson.chapter);
  if (!own) out.push({ level: 'error', text: `chapter ${lesson.chapter} is not in study ${lesson.study}` });
  const ownKeys = own ? chapterKeys(own) : new Set<string>();
  const others = chapters.filter((c) => c !== own).map((c) => ({ c, keys: chapterKeys(c) }));
  for (const a of lesson.anchors) {
    if (ownKeys.has(a)) continue;
    const elsewhere = others.find((o) => o.keys.has(a));
    if (elsewhere) out.push({ level: 'warning', text: `anchor ${a} is a position of chapter "${chapterName(elsewhere.c)}", not of the lesson's own` });
    else out.push({ level: 'error', text: `anchor ${a} is no position of study ${lesson.study}: the lesson would show under no checklist line` });
  }
  // Across chapters or of one branch (§5.327): a checklist line shows every lesson with a position on it, so one over several chapters is marked.
  const all = [...(own ? [{ c: own, keys: ownKeys }] : []), ...others];
  const holding = all.filter((o) => lesson.anchors.some((a) => o.keys.has(a)));
  const whole = all.find((o) => lesson.anchors.every((a) => o.keys.has(a)));
  if (!lesson.general && !whole && holding.length >= SPANS) out.push({ level: 'error', text: `ACROSS CHAPTERS: its anchors lie in ${holding.length} chapters (${holding.map((o) => chapterName(o.c)).join(', ')}) and no one chapter has them all: mark it "general": true, or it stands under the checklist lines of every branch` });
  if (lesson.general && whole) out.push({ level: 'error', text: `"general", but chapter "${chapterName(whole.c)}" has all its anchors: it is a branch's lesson, and marked it is on no checklist line` });
  if (lesson.steps.length < STEPS_MIN || lesson.steps.length > STEPS_MAX) out.push({ level: 'warning', text: `${lesson.steps.length} steps: a lesson has ${STEPS_MIN} to ${STEPS_MAX}` });
  if (!lesson.steps.some((s) => s.ask)) out.push({ level: 'warning', text: 'no "your move" step: a lesson ends with the positions he missed, asked' });
  lesson.steps.forEach((s, i) => {
    if (s.text.length > TEXT_LONG) out.push({ level: 'warning', step: i, text: `the text is ${s.text.length} characters: over ${TEXT_LONG} it no longer fits under a phone's board` });
    if (s.ask && !lesson.anchors.some((a) => a === keyOf(s.shown)) && !ownKeys.has(keyOf(s.shown))) out.push({ level: 'note', step: i, text: '"your move" at a position the chapter does not have' });
  });
  return out;
}

const keyOf = (fen: string): string => {
  const setup = parseFen(fen);
  return setup.isOk ? positionKeyOf(Chess.fromSetup(setup.value).unwrap()) : fen;
};

/** A line the engine gave: its first move and its score from White's side. */
export interface EngineLine {
  pv: string[];
  score: Score;
}
/** Searches a position: `lines` best lines, or only `moves` (UCI). */
export type Search = (fen: string, o: { lines?: number; moves?: string[] }) => Promise<EngineLine[]>;

/** How much worse than the best a right move may be, in win points (Lichess's curve, the mover's side): a note above `CLOSE`, an error above `WRONG`. */
export const CLOSE = 3;
export const WRONG = 8;
/** How much worse than the answer a wrong move with its own answer should be, in win points. */
export const WORSE = 5;

const pct = (score: Score, white: boolean) => (white ? whiteShare(score) : 100 - whiteShare(score));

/** The repertoire's moves (UCI) at each position of some chapters, by key: a lesson teaches them (the opening-ideas rule, "the repertoire is right"). */
export function repertoireMoves(chapters: readonly Chapter[]): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const c of chapters) {
    for (const v of visits(c)) {
      if (!v.ours) continue;
      const move = parseSan(v.before, v.node.san);
      if (!move || !('from' in move)) continue;
      const key = positionKeyOf(v.before);
      const uci = makeUci(normalUci(v.before, move));
      out.set(key, (out.get(key) ?? new Set()).add(uci));
    }
  }
  return out;
}

/** Castling as the king's two squares, as a lesson's moves are kept. */
function normalUci(pos: Position, move: NormalMove): NormalMove {
  const piece = pos.board.get(move.from);
  if (piece?.role === 'king' && pos.board.get(move.to)?.role === 'rook' && pos.board.get(move.to)?.color === piece.color) return { from: move.from, to: move.to > move.from ? move.from + 2 : move.from - 2 };
  return move;
}

/**
 * Each "your move" graded: its right moves against the engine's best, its named wrong moves against the answer.
 * `repertoire`: the study's moves by position; an answer that is the repertoire's move is taught whatever the
 * engine says, so its NOT BEST is a warning (for the audit to weigh), not an error.
 */
export async function engineFindings(lesson: Lesson, search: Search, repertoire: ReadonlyMap<string, ReadonlySet<string>> = new Map()): Promise<{ findings: Finding[]; graded: { step: number; best: string; bestPct: number; moves: { san: string; pct: number; right: boolean }[] }[] }> {
  const findings: Finding[] = [];
  const graded: { step: number; best: string; bestPct: number; moves: { san: string; pct: number; right: boolean }[] }[] = [];
  for (const [i, step] of lesson.steps.entries()) {
    if (!step.ask) continue;
    const white = step.shown.split(' ')[1] === 'w';
    const top = await search(step.shown, { lines: 3 });
    if (!top.length) {
      findings.push({ level: 'error', step: i, text: 'the engine gave no move here (mate or stalemate?)' });
      continue;
    }
    const bestPct = pct(top[0]!.score, white);
    const best = top[0]!.pv[0]!;
    const of = async (uci: string): Promise<number> => {
      const found = top.find((l) => l.pv[0] === uci);
      if (found) return pct(found.score, white);
      const only = await search(step.shown, { moves: [uci] });
      return only[0] ? pct(only[0].score, white) : 0;
    };
    const moves: { san: string; pct: number; right: boolean }[] = [];
    for (const m of step.ask.moves) {
      const p = await of(m.uci);
      moves.push({ san: m.san, pct: p, right: true });
      const loss = bestPct - p;
      const bestSan = sanOf(step.shown, best);
      const ours = repertoire.get(keyOf(step.shown))?.has(m.uci);
      if (loss > WRONG) findings.push({ level: ours ? 'warning' : 'error', step: i, text: `NOT BEST: ${m.san} is ${loss.toFixed(1)} win points under ${bestSan} by the engine${ours ? " (the repertoire's move: the lesson teaches it; never call it best, and name it to the audit)" : ''}` });
      else if (loss > CLOSE) findings.push({ level: 'warning', step: i, text: `CLOSE: ${bestSan} is ${loss.toFixed(1)} win points above ${m.san}; accept it too, or say why not` });
    }
    const answerPct = moves[0]!.pct;
    for (const w of step.ask.wrong) {
      const p = await of(w.uci);
      moves.push({ san: w.san, pct: p, right: false });
      if (answerPct - p < WORSE) findings.push({ level: 'warning', step: i, text: `NOT WORSE: ${w.san} is ${(answerPct - p).toFixed(1)} win points under the answer: a wrong move should lose clearly, or its answer should say why it is wrong all the same` });
    }
    graded.push({ step: i, best: sanOf(step.shown, best), bestPct, moves });
  }
  return { findings, graded };
}

function sanOf(fen: string, uci: string): string {
  const setup = parseFen(fen);
  if (setup.isErr) return uci;
  const pos = Chess.fromSetup(setup.value).unwrap();
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const files = 'abcdefgh';
  const sq = (s: string) => files.indexOf(s[0]!) + 8 * (Number(s[1]) - 1);
  const promo = ({ q: 'queen', r: 'rook', b: 'bishop', n: 'knight' } as const)[uci[4] as 'q'];
  const move = { from: sq(from), to: sq(to), ...(promo ? { promotion: promo } : {}) };
  // chessops reads castling as the king taking its rook.
  const king = pos.board.get(move.from);
  const castle = king?.role === 'king' && Math.abs(move.to - move.from) === 2 ? { from: move.from, to: move.to > move.from ? move.from + 3 : move.from - 4 } : move;
  return pos.isLegal(castle) ? makeSan(pos, castle) : uci;
}

/** A file read and checked without an engine: the parser's refusals, else the static findings. */
export function checkFile(file: LessonFile, chapters: readonly Chapter[] | undefined): { lesson?: Lesson; findings: Finding[] } {
  const read = parseLesson(file.text, { sid: file.sid, id: file.id });
  if (!read.ok) return { findings: read.errors.map((text) => ({ level: 'error' as const, text })) };
  if (!chapters) return { lesson: read.value, findings: [{ level: 'error', text: `study ${file.sid} is not in the checkout` }] };
  return { lesson: read.value, findings: staticFindings(read.value, chapters) };
}

/**
 * What a mistake line must be (PLAN.md §5.306), against the repertoire's moves by position:
 * - a move of the lesson's side in a step not marked `mistake` is the repertoire's move where the study has the
 *   position (else NOT THE REPERTOIRE, an error: shown unmarked it reads as a move to learn); at a position the
 *   study lacks, a warning (OFF THE STUDY);
 * - a mistake line's wrong move is not the repertoire's own move (an error);
 * - the step after a mistake line starts from a `fen` or is part of one (an error: it would go on from the
 *   mistake's position as if it were the repertoire's).
 */
export function mistakeLineFindings(lesson: Lesson, repertoire: ReadonlyMap<string, ReadonlySet<string>>): Finding[] {
  const out: Finding[] = [];
  const turn = lesson.side === 'white' ? 'w' : 'b';
  lesson.steps.forEach((s, i) => {
    if (s.mistake?.first) {
      const known = repertoire.get(keyOf(s.mistake.from));
      if (known?.has(s.mistake.uci)) out.push({ level: 'error', step: i, text: `the mistake line's move ${s.mistake.label} is the repertoire's own move there: a mistake line shows a move the repertoire does not play` });
    }
    const prev = lesson.steps[i - 1];
    if (prev?.mistake && !s.mistake && s.start === prev.end) out.push({ level: 'error', step: i, text: `goes on from the mistake line before it (${prev.mistake.label}): start it with a fen, or mark it mistake` });
    if (s.mistake) return;
    for (const m of s.played) {
      if (m.from.split(' ')[1] !== turn) continue;
      const known = repertoire.get(keyOf(m.from));
      const label = numberedSan(m.from, m.san);
      if (!known) out.push({ level: 'warning', step: i, text: `OFF THE STUDY: ${label} is played at a position the study lacks; if it is a mistake or goes on from one, mark the step mistake` });
      else if (!known.has(m.uci)) out.push({ level: 'error', step: i, text: `NOT THE REPERTOIRE: ${label} is not the repertoire's move here (${[...known].map((u) => sanOf(m.from, u)).join(', ')}): shown unmarked it reads as a move to learn; mark the step mistake` });
    }
  });
  return dedupe(out);
}

const dedupe = (fs: Finding[]): Finding[] => {
  const seen = new Set<string>();
  return fs.filter((f) => {
    const k = `${f.level}|${f.step}|${f.text}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

/** How often he must have played a wrong move in training for a lesson to show it as a mistake line. */
export const MISTAKE_MIN = 2;

/** His wrong moves in training by position key: each wrong move (standard UCI) with the reviews it was played in. */
export function wrongMovesPlayed(events: readonly { event?: unknown }[]): Map<string, Map<string, number>> {
  const out = new Map<string, Map<string, number>>();
  for (const e of events) {
    const ev = e.event as { k?: string; card?: string; w?: unknown } | undefined;
    if (!ev || ev.k !== 'review' || typeof ev.card !== 'string' || !ev.card.startsWith('r|') || !Array.isArray(ev.w)) continue;
    const key = ev.card.split('|')[1]!;
    let at = out.get(key);
    if (!at) out.set(key, (at = new Map()));
    for (const uci of new Set(ev.w.filter((u): u is string => typeof u === 'string').map(castleUci))) at.set(uci, (at.get(uci) ?? 0) + 1);
  }
  return out;
}

/** Castling written as the king taking its rook, read as the king's two squares (a lesson's spelling). */
const castleUci = (uci: string): string => ({ e1h1: 'e1g1', e1a1: 'e1c1', e8h8: 'e8g8', e8a8: 'e8c8' } as Record<string, string>)[uci] ?? uci;

/**
 * Each mistake line's wrong move against what he played in training (PLAN.md §5.306): played fewer than
 * `MISTAKE_MIN` times there, it is an error (ONCE, NEVER): once could be a slip of the mouse, and a lesson shows
 * only a mistake he makes. A note names the count of each.
 */
export function mistakeFrequencyFindings(lesson: Lesson, played: ReadonlyMap<string, ReadonlyMap<string, number>>, min = MISTAKE_MIN): Finding[] {
  const out: Finding[] = [];
  lesson.steps.forEach((s, i) => {
    if (!s.mistake?.first) return;
    const n = played.get(keyOf(s.mistake.from))?.get(s.mistake.uci) ?? 0;
    if (n >= min) out.push({ level: 'note', step: i, text: `mistake line ${s.mistake.label}: he played it in ${n} reviews` });
    else out.push({ level: 'error', step: i, text: `${n ? 'ONCE' : 'NEVER'}: he played ${s.mistake.label} ${n ? 'once' : 'never'} in training here; a lesson shows a mistake he made ${min} times or more (once could be a slip): leave it to a "your move" step's wrong answer` });
  });
  return out;
}

/** An idea card as the check reads it: its deck's chapter, when the checkout has it. */
export type CardChapter = (sid: string, cid: string) => Chapter | undefined;

/**
 * An idea lesson's cards (PLAN.md §5.311): each is a chapter of a deck in the checkout that makes a card; its
 * position is one of the lesson's "your move" steps, whose right moves hold the card's answer (else the app
 * would offer the lesson on a card it does not teach); a right move the card does not accept is a warning (he
 * would be marked wrong on the card for a move the lesson took); a card's position that is a position of the
 * lesson's study is one of its anchors (a warning: the lesson would not show on the card's checklist line). A
 * card answered by his own grade (its side not to move) is only shown: a note.
 */
export function ideaCardFindings(lesson: Lesson, cardChapter: CardChapter, studyKeys: ReadonlySet<string> = new Set()): Finding[] {
  const out: Finding[] = [];
  for (const c of lesson.cards) {
    const name = `${c.sid}/${c.cid}`;
    const chapter = cardChapter(c.sid, c.cid);
    if (!chapter) {
      out.push({ level: 'error', text: `idea card ${name} is not in the checkout` });
      continue;
    }
    const idea = makesIdeaCard(chapter) ? readIdea(c.sid, chapter) : undefined;
    if (!idea) {
      out.push({ level: 'error', text: `${name} ("${chapterName(chapter)}") makes no idea card (${isDeckChapter(chapter) ? `its kind is ${header(chapter, 'IdeaKind')}` : 'no IdeaKind header'})` });
      continue;
    }
    const label = `card ${name} ("${idea.name}")`;
    const key = keyOf(idea.fen);
    const asked = lesson.steps.map((s, i) => ({ s, i })).filter(({ s }) => s.ask && keyOf(s.shown) === key);
    if (idea.selfGraded) {
      if (!lesson.steps.some((s) => keyOf(s.shown) === key || keyOf(s.before) === key)) out.push({ level: 'warning', text: `${label} is answered by his own grade, and its position is shown in no step` });
      else out.push({ level: 'note', text: `${label} is answered by his own grade: shown, not asked` });
      continue;
    }
    if (!asked.length) {
      out.push({ level: 'error', text: `${label}: its position is no "your move" step of the lesson (${idea.fen}); ask it, or take the card out of cards` });
      continue;
    }
    for (const { s, i } of asked) {
      const right = s.ask!.moves.map((m) => m.san);
      if (!idea.answers.some((a) => right.includes(a))) out.push({ level: 'error', step: i, text: `${label}: the lesson's answer here is ${right.join(' or ')}, the card's ${idea.answers.join(' or ')}` });
      else {
        const extra = right.filter((m) => !idea.answers.includes(m));
        if (extra.length) out.push({ level: 'warning', step: i, text: `${label}: the lesson also takes ${extra.join(', ')}, which the card does not (he would be marked wrong on the card)` });
      }
    }
    if (studyKeys.has(key) && !lesson.anchors.includes(key as never)) out.push({ level: 'warning', text: `${label}: its position is a position of study ${lesson.study} but no anchor: the lesson would not show on the card's checklist line` });
  }
  return out;
}

/** How often Maia must play a wrong move (its larger share at 2000 and 2200) for an idea lesson to show it as a mistake line. */
export const TEMPTING = 0.15;

/**
 * An idea lesson's mistake lines (PLAN.md §5.311): he has not trained the line yet, so the wrong move shown is
 * one that tempts: he played it `MISTAKE_MIN` times or more all the same, a card the lesson names has it as a
 * side line at that position, or Maia at 2000 or 2200 plays it `TEMPTING` or more (`maia`: the larger share by
 * position key and UCI; not given, the line is NOT MEASURED, a warning). Anything else is UNCOMMON, an error.
 */
export function ideaMistakeFindings(lesson: Lesson, played: ReadonlyMap<string, ReadonlyMap<string, number>>, cardChapter: CardChapter, maia?: (fen: string, uci: string) => number | undefined): Finding[] {
  const out: Finding[] = [];
  const sideLines = new Map<string, Set<string>>();
  for (const c of lesson.cards) {
    const chapter = cardChapter(c.sid, c.cid);
    const idea = chapter && makesIdeaCard(chapter) ? readIdea(c.sid, chapter) : undefined;
    if (!idea) continue;
    const key = keyOf(idea.fen);
    for (const n of idea.chapter.root.children) if (!idea.answers.includes(n.san)) sideLines.set(key, (sideLines.get(key) ?? new Set()).add(n.san));
  }
  lesson.steps.forEach((s, i) => {
    if (!s.mistake?.first) return;
    const key = keyOf(s.mistake.from);
    const n = played.get(key)?.get(s.mistake.uci) ?? 0;
    const label = s.mistake.label;
    if (n >= MISTAKE_MIN) return void out.push({ level: 'note', step: i, text: `mistake line ${label}: he played it in ${n} reviews` });
    if (sideLines.get(key)?.has(s.mistake.san)) return void out.push({ level: 'note', step: i, text: `mistake line ${label}: the card shows it as a side line` });
    const share = maia?.(s.mistake.from, s.mistake.uci);
    if (share === undefined) return void out.push({ level: 'warning', step: i, text: `NOT MEASURED: mistake line ${label} is neither a move he played ${MISTAKE_MIN} times nor a card's side line; run with --maia to see whether it tempts (${Math.round(TEMPTING * 100)}% or more)` });
    const pct = Math.round(share * 100);
    if (share >= TEMPTING) out.push({ level: 'note', step: i, text: `mistake line ${label}: Maia plays it ${pct}% of the time` });
    else out.push({ level: 'error', step: i, text: `UNCOMMON: mistake line ${label}: he ${n ? 'played it once' : 'never played it'}, no card shows it, and Maia plays it ${pct}% of the time (under ${Math.round(TEMPTING * 100)}%); leave it to a "your move" step's wrong answer` });
  });
  return out;
}

/** A deck's cards and the lessons that teach each (PLAN.md §5.311): by name (`cards`), or by an anchor at its position. */
export interface CardCover {
  cid: string;
  name: string;
  kind: string;
  /** The lessons naming it, as `<study>/<id>`. */
  named: string[];
  /** Other lessons anchored at its position. */
  anchored: string[];
}

export function deckCoverage(sid: string, chapters: readonly Chapter[], lessons: readonly Lesson[]): CardCover[] {
  const out: CardCover[] = [];
  for (const chapter of chapters) {
    const idea = makesIdeaCard(chapter) ? readIdea(sid, chapter) : undefined;
    if (!idea) continue;
    const ref = { sid, cid: chapter.id, keys: [keyOf(idea.fen)] };
    const named = lessons.filter((l) => l.cards.some((c) => c.sid === sid && c.cid === chapter.id));
    const anchored = lessons.filter((l) => !named.includes(l) && teachesCard(l, ref));
    out.push({ cid: chapter.id, name: idea.name, kind: idea.kind, named: named.map((l) => `${l.study}/${l.id}`), anchored: anchored.map((l) => `${l.study}/${l.id}`) });
  }
  return out;
}

/** Whether a lesson's mistake lines are read by the idea lessons' rule. */
export const mistakesByIdeaRule = (lesson: Lesson): boolean => isIdeaLesson(lesson);

/** A finding as a report's line. */
export const findingLine = (f: Finding): string => `  ${f.level.toUpperCase()}${f.step === undefined ? '' : ` (step ${f.step + 1})`}: ${f.text}`;
