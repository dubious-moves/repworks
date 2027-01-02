// One explanation from start to end (PLAN.md §5.342): Stockfish finds the good move and what the weaker one loses, Maia
// says what people play, Claude is asked with the page of facts, may have a few positions looked up, and every sentence it
// writes is tested; what fails goes back to it once, and what fails again is left out. Pure: Stockfish, Maia and Claude
// are passed in, by the app and by scripts/explain/try.ts.
import { makeFen } from 'chessops/fen';
import { makeSan, parseSan } from 'chessops/san';
import type { Position } from 'chessops/chess';
import type { Shape } from '../study/model.ts';
import { parseUciMove } from '../chess/uci.ts';
import { engineUci, winFor, type SearchLine, type Searching } from './claims.ts';
import { placeAt, readAnswer, readShapes, sentenceProblems, sentenceText, type Answer, type Sentence, type Tested } from './answer.ts';
import { LOOKS_MAX, lookedText, pageText, repairText, SCHEMA, SYSTEM, type Likely, type Page, type Place } from './prompt.ts';

export interface ClaudeAsk {
  system: string;
  prompt: string;
  schema: unknown;
}

export interface ExplainPorts {
  search: Searching;
  /** What people play at a position, most likely first; undefined when Maia is not on. */
  likely(pos: Position): Promise<readonly Likely[] | undefined>;
  /** Claude's answer as JSON; throws with words to show when there is none. */
  claude(ask: ClaudeAsk): Promise<unknown>;
  step?(s: Step): void;
}

export type Step = 'looking' | 'asking' | 'more' | 'testing' | 'repairing';

export interface ExplainAsk {
  /** The position before the move. */
  before: Position;
  /** The move to explain (SAN); none: the best move there. */
  played?: string | undefined;
  /** The repertoire's own move there (SAN), which is then the good one. */
  own?: string | undefined;
  /** The rating Maia is asked at, for the words. */
  elo?: number | undefined;
  /** The move is the reader's own, so he is "you"; else the players are White and Black. */
  you: boolean;
}

export interface Explained {
  before: string;
  good: string;
  weak?: string;
  ask: 'weak' | 'good';
  sentences: Sentence[];
  /** The sentences with their lines, as a card's note holds them. */
  text: string;
  shapes: Shape[];
  /** Sentences left out, each with what was wrong. */
  dropped: { text: string; problems: string[] }[];
  /** How many of the first answer's sentences the test refused. */
  refused: number;
  /** How many times Claude was asked. */
  asked: number;
}

/** A move this close to the best, in points of winning chances, is as good. */
export const AS_GOOD = 2;
/** A tempting move is worth comparing with when it loses this much. */
export const TEMPTS_LOSS = 5;

/** No sentence held. */
export class NothingHeld extends Error {
  readonly dropped: Explained['dropped'];
  constructor(dropped: Explained['dropped']) {
    super('Nothing Claude said passed the test.');
    this.name = 'NothingHeld';
    this.dropped = dropped;
  }
}

const fenOf = (p: Position) => makeFen(p.toSetup());
const same = (a: string, b: string) => a.replace(/[+#]/g, '') === b.replace(/[+#]/g, '');

function after(pos: Position, san: string): Position {
  const move = parseSan(pos, san);
  if (!move) throw new Error(`${san} is not legal there.`);
  const p = pos.clone();
  p.play(move);
  return p;
}

/** Searches kept for one explanation: a position is searched once for as many lines as were asked, and a move among them not again. */
export function remembered(search: Searching): Searching {
  const whole = new Map<string, { lines: number; found: Promise<readonly SearchLine[]> }>();
  const some = new Map<string, Promise<readonly SearchLine[]>>();
  return async (fen, o) => {
    const at = whole.get(fen);
    if (!o.moves?.length) {
      const lines = o.lines ?? 1;
      if (at && at.lines >= lines) return at.found;
      const found = search(fen, { lines });
      whole.set(fen, { lines, found });
      return found;
    }
    const among = o.moves.length === 1 ? (await at?.found)?.find((l) => l.pv[0] === o.moves![0]) : undefined;
    if (among) return [among];
    const key = `${fen}|${o.moves.join(' ')}`;
    let found = some.get(key);
    if (!found) some.set(key, (found = search(fen, o)));
    return found;
  };
}

export async function explain(ask: ExplainAsk, ports: ExplainPorts): Promise<Explained> {
  const { before } = ask;
  const side = before.turn;
  if (before.isEnd()) throw new Error('The game is over here.');
  const step = ports.step ?? (() => undefined);
  const search = remembered(ports.search);
  step('looking');

  const top = await search(fenOf(before), { lines: 3 });
  const firstUci = top[0]?.pv[0];
  const firstMove = firstUci ? parseUciMove(before, firstUci) : undefined;
  if (!top[0] || !firstMove) throw new Error('Stockfish found nothing here.');
  const bestSan = makeSan(before, firstMove);
  const bestWin = winFor(top[0], side);
  const winOf = async (san: string): Promise<number> => {
    const uci = engineUci(before, san);
    const line = top.find((l) => l.pv[0] === uci) ?? (await search(fenOf(before), { moves: [uci] }))[0];
    if (!line) throw new Error('Stockfish could not judge the move.');
    return winFor(line, side);
  };
  const likely = await ports.likely(before);

  // The good move: the one played when it is as good as the repertoire's (which is right: the owner, 2026-10-20), or as
  // the best where the repertoire has none; else the repertoire's, or the best.
  const played = ask.played;
  const reference = ask.own ?? bestSan;
  const referenceWin = ask.own ? await winOf(ask.own) : bestWin;
  const playedWin = played !== undefined ? await winOf(played) : undefined;
  const wrong = played !== undefined && !same(played, reference) && referenceWin - playedWin! > AS_GOOD;
  const good = played !== undefined && !wrong ? played : reference;
  const goodWin = played !== undefined && !wrong ? playedWin! : referenceWin;
  let weak = wrong ? played : undefined;
  let lost = wrong ? goodWin - playedWin! : undefined;
  if (!weak) {
    // What tempts instead: the likeliest move that loses something, among the three people play most.
    for (const m of (likely ?? []).slice(0, 3)) {
      if (same(m.san, good)) continue;
      const by = goodWin - (await winOf(m.san));
      if (by < TEMPTS_LOSS) continue;
      weak = m.san;
      lost = by;
      break;
    }
  }

  const place = async (name: string, pos: Position, lines: number): Promise<Place> => ({
    name,
    pos,
    lines: pos.isEnd() ? [] : await search(fenOf(pos), { lines }),
    likely: pos.isEnd() ? undefined : await ports.likely(pos),
  });
  const page: Page = {
    side,
    before: { name: 'B', pos: before, lines: top, likely },
    good: { san: good, place: await place('O', after(before, good), 2) },
    weak: weak ? { san: weak, place: await place('W', after(before, weak), 2) } : undefined,
    ask: wrong ? 'weak' : 'good',
    repertoire: ask.own !== undefined && same(ask.own, good),
    lost,
    elo: ask.elo,
    you: ask.you,
  };
  const tested: Tested = { before, good, weak, side, search };

  let prompt = pageText(page);
  let asked = 0;
  const claude = async (): Promise<Answer> => {
    asked++;
    const answer = readAnswer(await ports.claude({ system: SYSTEM, prompt, schema: SCHEMA }));
    if (!answer) throw new Error('Claude’s answer could not be read.');
    return answer;
  };
  step('asking');
  let answer = await claude();

  if (!answer.sentences.length && answer.look.length) {
    step('more');
    const places: Place[] = [];
    const unread: string[] = [];
    for (const name of answer.look.slice(0, LOOKS_MAX)) {
      try {
        const pos = placeAt(tested, name);
        places.push({ name, pos, lines: pos.isEnd() ? [] : await search(fenOf(pos), {}) });
      } catch (e) {
        unread.push(`${name}: ${(e as Error).message}`);
      }
    }
    prompt = `${prompt}\n\n${lookedText(places, unread, side)}`;
    step('asking');
    answer = await claude();
  }

  // One after the other: an engine may take one search at a time.
  const check = async (a: Answer) => {
    const out: { s: Sentence; problems: string[] }[] = [];
    for (const s of a.sentences) out.push({ s, problems: await sentenceProblems(s, tested) });
    return out;
  };
  step('testing');
  let results = await check(answer);
  const refused = results.filter((r) => r.problems.length).length;
  if (!results.length || results.some((r) => r.problems.length)) {
    step('repairing');
    const problems = results.length ? results.flatMap((r, i) => (r.problems.length ? r.problems.map((p) => `sentence ${i + 1}: ${p}`) : [`sentence ${i + 1}: passed`])) : ['no sentence'];
    prompt = `${prompt}\n\n${repairText({ look: [], sentences: answer.sentences.map((s) => ({ ...s, line: s.line.join(' ') })), draw: answer.draw }, problems)}`;
    const second = await claude();
    step('testing');
    const again = await check(second);
    // The second answer, unless the first one had more that held.
    const held = (rs: typeof results) => rs.filter((r) => !r.problems.length).length;
    if (held(again) >= held(results)) {
      results = again;
      answer = second;
    }
  }
  const sentences = results.filter((r) => !r.problems.length).map((r) => r.s);
  const dropped = results.filter((r) => r.problems.length).map((r) => ({ text: r.s.text, problems: r.problems }));
  if (!sentences.length) throw new NothingHeld(dropped);
  return {
    before: fenOf(before),
    good,
    ...(weak ? { weak } : {}),
    ask: page.ask,
    sentences,
    text: sentences.map((s) => sentenceText(s, before)).join(' '),
    shapes: readShapes(answer.draw, before),
    dropped,
    refused,
    asked,
  };
}
