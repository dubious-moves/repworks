// The final test (PLAN.md §5.321): short games from move 1, about half of them into one branch (a checklist
// line), the rest over whatever else is learned, so what is coming is not known. Each game is a way through
// the study by position: our move is asked at every turn, the opponent's is one of the study's replies.
// - Which games (`drawGames`): every way through the learned moves, each as likely as its replies are played
//   (`replies/<sid>.json`, those that lead to a move not learned left out), drawn without repeats. A game
//   ends where the study's line does, or before the first move not learned: a test never teaches.
// - Right is any move the repertoire plays there, whichever branch of a choice (§5.283); played off the game
//   drawn, the replies from there on are drawn as they come. A move saved as an alternative (§5.18) is taken
//   back for free. A wrong move counts the game as missed and is shown ours, and the game goes on with it,
//   unless it was a misclick (`misclick`, while ours is shown).
// - An answer is recorded as a review only for a card due today (`due`), its first answer in the test; the
//   schedule hears nothing else.
// Pure: the random numbers and the time come in, waits go out as effects.
import { Chess, type Position } from 'chessops/chess';
import { makeSan } from 'chessops/san';
import { positionKeyOf, type PositionKey } from '../chess/positionKey.ts';
import { parseUciMove, standardUci } from '../chess/uci.ts';
import { repertoireCard, type CardId } from '../progress/cards.ts';
import { grade } from './grade.ts';
import type { OurMove, Reply, StudyGraph } from './needed.ts';
import type { TrainerRecord } from './trainer.ts';

/** The games of a test. */
export const TEST_GAMES = 10;
/** The share of its games without a miss that passes a test. */
export const PASS_SHARE = 0.9;
export const passes = (r: { g: number; ok: number }): boolean => r.ok >= PASS_SHARE * r.g;
/** A reply never seen in the games counted can still come, once the played ones have. */
const LEAST_SHARE = 0.0005;
/** No line is longer; a study's positions can come round again. */
const MOST_PLIES = 120;
/** Ways listed at most: enough for any repertoire here, and a bound for one full of transpositions. */
const MOST_WAYS = 20_000;

/** The branch a test is of: the checklist line's end, and the opponent's moves it leaves out below it (§5.285). */
export interface TestBranch {
  key: PositionKey;
  /** `next`: it is the opponent's first move after the end (§5.337). */
  leavesOut(san: string, next: boolean): boolean;
}

export interface PlannedGame {
  /** Every move, in standard UCI, from the start of the game. */
  moves: string[];
  /** Whether it goes through the branch. */
  inBranch: boolean;
}

/** What a test may ask here: the move of ours that is played, learned and on a line not paused. */
const asked = (graph: StudyGraph, key: PositionKey): OurMove | undefined => {
  const m = graph.ours(key)[0];
  return m?.learned && !m.held ? m : undefined;
};
/** The replies a test plays: those after which there is a move to ask. */
const answerable = (graph: StudyGraph, key: PositionKey): Reply[] => graph.replies(key).filter((r) => asked(graph, r.to));

/** Every way through the learned moves, with how likely it is among them. */
export function testWays(graph: StudyGraph, branch?: TestBranch): (PlannedGame & { weight: number })[] {
  const start = positionKeyOf(Chess.default());
  const out: (PlannedGame & { weight: number })[] = [];
  const onWay = new Set<PositionKey>();
  // `next`: at the branch's end or below it, the opponent not having moved since.
  const walk = (key: PositionKey, moves: string[], weight: number, state: 'before' | 'next' | 'in' | 'left') => {
    if (out.length >= MOST_WAYS) return;
    const now = state === 'before' && key === branch?.key ? 'next' : state;
    const inBranch = now === 'next' || now === 'in';
    const end = () => {
      if (moves.length) out.push({ moves, inBranch, weight });
    };
    if (onWay.has(key) || moves.length >= MOST_PLIES) return end();
    onWay.add(key);
    if (graph.turn(key) === 'ours') {
      const m = asked(graph, key);
      if (m) walk(m.to, [...moves, m.uci], weight, now);
      else end();
    } else {
      const replies = answerable(graph, key);
      const all = replies.reduce((sum, r) => sum + Math.max(r.share, LEAST_SHARE), 0);
      for (const r of replies) walk(r.to, [...moves, r.uci], (weight * Math.max(r.share, LEAST_SHARE)) / all, !inBranch ? now : branch!.leavesOut(r.san, now === 'next') ? 'left' : 'in');
      if (!replies.length) end();
    }
    onWay.delete(key);
  };
  walk(start, [], 1, 'before');
  return out;
}

/** `n` of them drawn by weight, none twice, in the order drawn. */
function draw<T extends { weight: number }>(from: readonly T[], n: number, random: () => number): T[] {
  return from
    .map((way) => ({ way, at: -Math.log(1 - random()) / way.weight }))
    .sort((a, b) => a.at - b.at)
    .slice(0, Math.max(0, n))
    .map((x) => x.way);
}

/**
 * A test's games: `n`, or as many as there are different ones. With a branch, four to six of ten go into it
 * (more when little else is learned, fewer when it has fewer lines), in no order that tells which.
 */
export function drawGames(graph: StudyGraph, branch: TestBranch | undefined, random: () => number, n = TEST_GAMES): PlannedGame[] {
  const ways = testWays(graph, branch);
  let picked: PlannedGame[];
  if (!branch) picked = draw(ways, n, random);
  else {
    const inside = ways.filter((w) => w.inBranch);
    const outside = ways.filter((w) => !w.inBranch);
    if (!inside.length) return [];
    const half = Math.round(n / 2) - 1 + Math.min(2, Math.floor(random() * 3));
    const most = Math.min(inside.length, Math.max(half, n - outside.length));
    picked = [...draw(inside, most, random), ...draw(outside, n - most, random)];
  }
  const games = picked.map(({ moves, inBranch }) => ({ moves, inBranch }));
  for (let i = games.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(random() * (i + 1)));
    [games[i], games[j]] = [games[j]!, games[i]!];
  }
  return games;
}

/** A move missed: the moves before it, the one played and the repertoire's. */
export interface TestMiss {
  card: CardId;
  path: string[];
  played: string;
  ours: string;
  /** The games it was missed in, from 1. */
  games: number[];
}

export interface TestResult {
  games: number;
  clean: number;
  missed: TestMiss[];
}

export type TestPhase =
  /** The opponent's move, or one always played for the user, comes after a wait. */
  | 'wait'
  | 'ask'
  /** A wrong move was taken back: ours is shown, and played after a look. */
  | 'missed'
  | 'gameDone'
  | 'done';

export type TestEffect =
  /** Send `{ type: 'tick', id }` after a move's pace, a look, or a look at a mistake; a tick with another id is ignored. */
  | { type: 'wait'; for: 'move' | 'look' | 'mistake'; id: number }
  | { type: 'record'; event: Extract<TrainerRecord, { k: 'review' }> }
  | { type: 'done'; result: TestResult };

export type TestCommand = { type: 'start'; now: number } | { type: 'tick'; id: number; now: number } | { type: 'move'; uci: string; now: number } | { type: 'misclick'; now: number };

export interface TestView {
  phase: TestPhase;
  /** The game on the board, from 1, and how many there are. */
  game: number;
  games: number;
  /** Games finished without a miss. */
  clean: number;
  /** Whether this game has a miss. */
  missedHere: boolean;
  path: string[];
  position: Position;
  /** The last move on the board, standard UCI, and whose it was. */
  last?: { uci: string; by: 'user' | 'other' };
  /** In `missed`: ours, and the wrong move. */
  shown?: { uci: string; san: string; wrong: { uci: string; san: string } };
  /** A saved alternative just taken back. */
  alternative?: string;
}

export interface TestSetup {
  graph: StudyGraph;
  games: readonly PlannedGame[];
  random(): number;
  /** Whether an answer on this card is a review today. */
  due(card: CardId): boolean;
  /** Moves saved as alternatives, and moves always played for the user. */
  alternatives: ReadonlySet<string>;
  suspended(card: CardId): boolean;
}

export class FinalTestRun {
  private readonly setup: TestSetup;
  private phase: TestPhase = 'wait';
  private at = 0;
  private clean = 0;
  private position: Position = Chess.default();
  private key: PositionKey = positionKeyOf(this.position);
  private path: string[] = [];
  /** Still on the game as drawn. */
  private asDrawn = true;
  private ucis: string[] = [];
  private missedHere = false;
  private readonly missed = new Map<CardId, TestMiss>();
  /** The cards answered: a card is recorded once. */
  private readonly answered = new Set<CardId>();
  private last: TestView['last'];
  private wrong: { uci: string; san: string; ms: number } | undefined;
  private alternative: string | undefined;
  private since = 0;
  private timer = 0;

  // Written out: the core's TypeScript is erasable (no parameter properties).
  constructor(setup: TestSetup) {
    this.setup = setup;
  }

  get view(): TestView {
    const out: TestView = { phase: this.phase, game: Math.min(this.at + 1, this.setup.games.length), games: this.setup.games.length, clean: this.clean, missedHere: this.missedHere, path: [...this.path], position: this.position };
    if (this.last) out.last = this.last;
    const ours = this.phase === 'missed' ? asked(this.setup.graph, this.key) : undefined;
    if (ours && this.wrong) out.shown = { uci: ours.uci, san: ours.san, wrong: { uci: this.wrong.uci, san: this.wrong.san } };
    if (this.alternative) out.alternative = this.alternative;
    return out;
  }

  get result(): TestResult {
    return { games: this.setup.games.length, clean: this.clean, missed: [...this.missed.values()] };
  }

  send(c: TestCommand): TestEffect[] {
    switch (c.type) {
      case 'start':
        return this.setup.games.length ? this.begin(c.now) : this.finish();
      case 'tick':
        if (c.id !== this.timer) return [];
        if (this.phase === 'wait') return this.playOther(c.now);
        if (this.phase === 'missed') return this.goOn(c.now);
        if (this.phase === 'gameDone') return this.nextGame(c.now);
        return [];
      case 'move':
        return this.phase === 'ask' ? this.answer(c.uci, c.now) : [];
      case 'misclick':
        if (this.phase !== 'missed') return [];
        this.timer++;
        this.wrong = undefined;
        this.phase = 'ask';
        return [];
    }
  }

  private begin(now: number): TestEffect[] {
    this.position = Chess.default();
    this.key = positionKeyOf(this.position);
    this.path = [];
    this.ucis = [];
    this.asDrawn = true;
    this.missedHere = false;
    this.last = undefined;
    return this.turn(now);
  }

  private wait(what: 'move' | 'look' | 'mistake'): TestEffect {
    return { type: 'wait', for: what, id: ++this.timer };
  }

  /** What comes at the position on the board: our move asked, one played, or the game's end. */
  private turn(now: number): TestEffect[] {
    const { graph } = this.setup;
    if (this.path.length < MOST_PLIES) {
      if (graph.turn(this.key) === 'ours') {
        const m = asked(graph, this.key);
        if (m && this.setup.suspended(m.card)) {
          this.phase = 'wait';
          return [this.wait('move')];
        }
        if (m) {
          this.phase = 'ask';
          this.since = now;
          return [];
        }
      } else if (answerable(graph, this.key).length) {
        this.phase = 'wait';
        return [this.wait('move')];
      }
    }
    if (!this.missedHere) this.clean++;
    this.phase = 'gameDone';
    return [this.wait('look')];
  }

  private nextGame(now: number): TestEffect[] {
    this.at++;
    return this.at < this.setup.games.length ? this.begin(now) : this.finish();
  }

  private finish(): TestEffect[] {
    this.phase = 'done';
    return [{ type: 'done', result: this.result }];
  }

  /** The opponent's move, as drawn or else by the games' shares; or a move of ours always played. */
  private playOther(now: number): TestEffect[] {
    const { graph, games, random } = this.setup;
    let uci: string | undefined;
    if (graph.turn(this.key) === 'ours') uci = asked(graph, this.key)!.uci;
    else {
      const replies = answerable(graph, this.key);
      const drawn = this.asDrawn ? games[this.at]!.moves[this.path.length] : undefined;
      uci = replies.find((r) => r.uci === drawn)?.uci ?? draw(replies.map((r) => ({ uci: r.uci, weight: Math.max(r.share, LEAST_SHARE) })), 1, random)[0]!.uci;
    }
    this.play(uci, 'other');
    return this.turn(now);
  }

  private play(uci: string, by: 'user' | 'other'): void {
    const move = parseUciMove(this.position, uci)!;
    const next = this.position.clone();
    this.path.push(makeSan(this.position, move));
    next.play(move);
    this.position = next;
    this.key = positionKeyOf(next);
    if (this.asDrawn && this.setup.games[this.at]!.moves[this.ucis.length] !== uci) this.asDrawn = false;
    this.ucis.push(uci);
    this.last = { uci, by };
    this.alternative = undefined;
  }

  private answer(given: string, now: number): TestEffect[] {
    const move = parseUciMove(this.position, given);
    if (!move) return [];
    const uci = standardUci(this.position, move);
    const right = this.setup.graph.ours(this.key).find((m) => m.uci === uci);
    const ms = Math.max(0, now - this.since);
    if (right) {
      const out = this.record(right.card, ms);
      this.play(uci, 'user');
      return [...out, ...this.turn(now)];
    }
    const san = makeSan(this.position, move);
    if (this.setup.alternatives.has(repertoireCard(this.key, uci))) {
      this.alternative = san;
      return [];
    }
    this.alternative = undefined;
    this.wrong = { uci, san, ms };
    this.phase = 'missed';
    return [this.wait('mistake')];
  }

  /** The look at a mistake over: it is counted now, and our move played. */
  private goOn(now: number): TestEffect[] {
    const ours = asked(this.setup.graph, this.key)!;
    const wrong = this.wrong!;
    this.wrong = undefined;
    this.missedHere = true;
    const known = this.missed.get(ours.card);
    if (known) {
      if (!known.games.includes(this.at + 1)) known.games.push(this.at + 1);
    } else this.missed.set(ours.card, { card: ours.card, path: [...this.path], played: wrong.san, ours: ours.san, games: [this.at + 1] });
    const out = this.record(ours.card, wrong.ms, wrong.uci);
    this.play(ours.uci, 'other');
    return [...out, ...this.turn(now)];
  }

  /** A review, for a card due today and not yet answered in the test. */
  private record(card: CardId, ms: number, wrong?: string): TestEffect[] {
    if (this.answered.has(card)) return [];
    this.answered.add(card);
    if (!this.setup.due(card)) return [];
    return [{ type: 'record', event: { k: 'review', card, g: grade({ wrong: wrong ? 1 : 0, hint: false }), ms, ...(wrong ? { w: [wrong] } : {}) } }];
  }
}
