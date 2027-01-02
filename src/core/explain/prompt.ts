// What Claude is told and asked for (PLAN.md §5.342): the rules, the form of the answer, and the page of facts about one
// move, worked out here so that nothing rests on picturing the board. Pure.
import type { Position } from 'chessops/chess';
import { makeSan } from 'chessops/san';
import type { Color } from 'chessops/types';
import { look, lookText } from '../chess/vision.ts';
import { parseUciMove } from '../chess/uci.ts';
import { materialFor, winFor, type SearchLine } from './claims.ts';

/** The longest sentence, in characters, and the most of them. */
export const TEXT_MAX = 170;
export const SENTENCES_MAX = 4;
/** Lines Claude may have looked up before it answers. */
export const LOOKS_MAX = 4;

export const SYSTEM = `You explain one chess move to a club player rated about 2000 on Lichess. He sees the board; he wants the reason, in two or three short sentences.

A page of facts comes with the move: the board, what attacks and guards what, Stockfish's lines, and how often people play the moves. Take every fact from that page. Do not picture the board from memory: you misread boards, and a program tests every sentence against the board and Stockfish before he sees it. A sentence with one false or unproven thing in it is thrown away.

HOW TO EXPLAIN
- Say the one reason that decides it, in the first sentence: what the move allows, gives up or overlooks, or what it wins, stops or prepares. Then how that happens, move by move. Then, if it helps, what the better move does about it. Stop there.
- Be concrete: name the piece, the square and the move. "It weakens the kingside" is worthless; "After 14. g4 no pawn can guard f4 again, and the knight comes there" is useful.
- Explain the cause, not the symptom. If a tactic works, say what makes it work (the undefended piece, the pin, the overloaded guard).
- The difference in the lines must really be that reason. If both moves allow the same thing, it is not the reason.
- Each sentence must be understood without the others: one that fails its test is left out.
- Plain words, as to a friend at the board. No engine numbers, percentages or the word "engine". No dashes. At most ${TEXT_MAX} characters a sentence, at most ${SENTENCES_MAX} sentences.
- Write a move with its number: "14. g4", "14...Nxe5". A move in the text must be playable where you say it is.
- Where the page says a move is from his own repertoire, it was chosen on purpose: say what it is for, never that another is better.

POSITIONS
B is the position before the move. O is after the good move. W is after the weaker move (only where the page has one). Add moves with > and commas: W>Nxe5,dxe5 is the weaker move, then ...Nxe5, then dxe5.

CLAIMS
Under each sentence list claims that together prove it. Every square, piece and capture the sentence speaks of must be in a claim or in its line. The claims:
  legal P                the moves can be played
  check P | mate P       the side to move is in check, or mated
  on P d1=R,c6=-         what stands there: FEN letters, capitals White, - for an empty square
  hit P e5 Nf3,Bg3       these pieces attack or guard e5 (a pawn is its square alone: d4). Yours and theirs alike
  only P c7 b Qd8        of that side (w or b) exactly these pieces attack or guard it; - for none
  loose P d4             the piece on d4 can be taken and nothing guards it
  pin P f6 | nopin P f6  it is pinned to its king or to a more valuable piece
  nopawn P h w           no pawn of that side (w, b or both) on the file
  good P Nf3 2           the move is within 2 points of winning chances of the best there
  bad P Nf3 5            it is at least 5 points worse than the best there
  clear P Nf3 5          it is the best there, by at least 5 points
  nets P P2 1            from P to P2, once the captures are over, the player who moves in B is at least 1 pawn up on before; -1 for at least a pawn down. A pawn is 1, a knight or bishop 3, a rook 5, a queen 9
  mateafter P            the side that has just moved has a forced mate
These words need their claim: "pinned" needs pin; "undefended", "unguarded", "hanging" and "loose" need loose or only; "mate" needs mate or mateafter; "wins" or "loses" a pawn, a piece or the exchange needs nets; "forced", "only move" needs clear.

LINE
Each sentence may have a line he can play through on the board: moves from B, beginning with the good or the weaker move, without numbers: "g4 Nxg4 Qxg4 Bxf4". At most ten moves, ending where the point is visible. Every move in it after the first must be a sensible one. Where you show a mistake by the other side on purpose, write ? after it. Leave it empty where no line is needed.

DRAW
Up to four arrows or circles on position B: G, R, B or Y, then one square (a circle) or two (an arrow from a piece standing there): "Re5f3", "Gd4". G is the good move or plan, R the danger, Y a key square. May be empty.

LOOK
If the page leaves the reason unclear, ask for up to ${LOOKS_MAX} positions first, each as above ("W>Nxe5", "B>h3,Bh5"): leave sentences empty and put them in look. You get Stockfish's line and the facts there, once. Ask only for what would change the explanation, for example "why not simply retake". Otherwise leave look empty.`;

/** The answer's form, which Claude Code holds Claude to. */
export const SCHEMA = {
  type: 'object',
  properties: {
    look: { type: 'array', items: { type: 'string' } },
    sentences: {
      type: 'array',
      items: {
        type: 'object',
        properties: { text: { type: 'string' }, claims: { type: 'array', items: { type: 'string' } }, line: { type: 'string' } },
        required: ['text', 'claims', 'line'],
        additionalProperties: false,
      },
    },
    draw: { type: 'array', items: { type: 'string' } },
  },
  required: ['look', 'sentences', 'draw'],
  additionalProperties: false,
} as const;

/** "14. g4 Nxg4 15. Qxg4", from a position. */
export function numberedLine(from: Position, sans: readonly string[]): string {
  let { turn, fullmoves } = from;
  return sans
    .map((san, i) => {
      const out = turn === 'white' ? `${fullmoves}. ${san}` : i === 0 ? `${fullmoves}...${san}` : san;
      if (turn === 'black') fullmoves++;
      turn = turn === 'white' ? 'black' : 'white';
      return out;
    })
    .join(' ');
}

const pawns = (n: number) => `${n > 0 ? '+' : ''}${n}`;

/** An engine line in numbered SAN, the material for `side` beside each capture, and what it is worth to `side`. */
export function engineLine(from: Position, l: SearchLine, side: Color, most = 12): string {
  const pos = from.clone();
  const start = materialFor(pos, side);
  let out = '';
  let before = start;
  for (const [i, uci] of l.pv.slice(0, most).entries()) {
    const move = parseUciMove(pos, uci);
    if (!move) break;
    const number = pos.turn === 'white' ? `${pos.fullmoves}. ` : i === 0 ? `${pos.fullmoves}...` : '';
    const san = makeSan(pos, move);
    pos.play(move);
    const now = materialFor(pos, side);
    out += ` ${number}${san}${now !== before ? ` [${pawns(now - start)}]` : ''}`;
    before = now;
  }
  const s = l.score;
  const mine = side === 'white' ? 1 : -1;
  const worth = s.mate !== undefined ? `mate ${s.mate * mine > 0 ? 'for him' : 'against him'} in ${Math.abs(s.mate)}` : `${((s.cp * mine) / 100).toFixed(1)} pawns`;
  return `(${worth}, winning chances ${winFor(l, side).toFixed(0)} of 100)${out}`;
}

export interface Likely {
  /** SAN, and how many in a hundred play it. */
  san: string;
  share: number;
}

export interface Place {
  /** Its name: B, O, W, or a position looked up. */
  name: string;
  pos: Position;
  lines: readonly SearchLine[];
  likely?: readonly Likely[] | undefined;
}

export interface Page {
  side: Color;
  before: Place;
  /** The good move, and the weaker one it is compared with. */
  good: { san: string; place: Place };
  weak?: { san: string; place: Place } | undefined;
  /** What is asked: why the weaker move (his) is wrong, or why the good one is good. */
  ask: 'weak' | 'good';
  /** The good move is his repertoire's. */
  repertoire: boolean;
  /** Winning chances lost by the weaker move, of 100. */
  lost?: number | undefined;
  /** The rating Maia was asked at. */
  elo?: number | undefined;
  /** The reader is the one to move in B. */
  you: boolean;
}

function placeText(p: Place, title: string, side: Color, elo: number | undefined): string {
  const out = [`=== ${p.name}: ${title}`, lookText(look(p.pos, side), side)];
  out.push(`Stockfish, for him (in [brackets]: his material against ${p.name}, in pawns):`);
  out.push(...(p.lines.length ? p.lines.map((l, i) => `  ${i + 1}. ${engineLine(p.pos, l, side)}`) : ['  none']));
  if (p.likely?.length) out.push(`What people rated ${elo} play here: ${p.likely.map((m) => `${m.san} ${m.share}%`).join(', ')}.`);
  return out.join('\n');
}

/** The facts about a move, as Claude reads them. */
export function pageText(p: Page): string {
  const b = p.before.pos;
  const num = (san: string) => numberedLine(b, [san]);
  const mover = p.side === 'white' ? 'White' : 'Black';
  const head: string[] = [p.you ? `He plays ${mover}, and it is his move in B: call him "you".` : `${mover} is to move in B; "he" below is ${mover}. In your sentences call the players White and Black, never "you".`];
  const good = `${num(p.good.san)}${p.repertoire ? ' (the move of his own repertoire, chosen on purpose)' : ''}`;
  if (p.ask === 'weak' && p.weak) {
    head.push(`He played ${num(p.weak.san)}. Explain why it is weaker than ${good}.`);
    if (p.lost !== undefined) head.push(`It costs about ${p.lost.toFixed(0)} points of winning chances${p.lost < 5 ? ': a small difference, so say no more than that it is a little weaker' : ''}.`);
  } else {
    head.push(`Explain why ${good} is the right move here.`);
    if (p.weak) head.push(`The tempting move it is compared with: ${num(p.weak.san)}${p.lost !== undefined ? `, about ${p.lost.toFixed(0)} points of winning chances worse` : ''}.`);
  }
  const parts = [head.join(' '), placeText(p.before, 'before the move', p.side, p.elo)];
  if (p.weak) parts.push(placeText(p.weak.place, `after the weaker move ${num(p.weak.san)}`, p.side, p.elo));
  parts.push(placeText(p.good.place, `after the good move ${num(p.good.san)}`, p.side, p.elo));
  return parts.join('\n\n');
}

export const lookedText = (places: readonly Place[], unread: readonly string[], side: Color): string =>
  [
    'The positions you asked for:',
    ...places.map((p) => `=== ${p.name}\n${lookText(look(p.pos, side), side)}\nStockfish, for him: ${p.lines[0] ? engineLine(p.pos, p.lines[0], side) : 'none'}`),
    ...unread.map((u) => `=== ${u}`),
    'Now answer: no more positions can be looked up.',
  ].join('\n\n');

export const repairText = (answer: unknown, problems: readonly string[]): string =>
  [
    'Your answer was:',
    JSON.stringify(answer),
    'The test found:',
    ...problems.map((p) => `- ${p}`),
    'Write the whole answer again. Keep the sentences that passed as they are. Correct the others by what the test found; if that shows your reason was wrong, give the right one; leave out what can not be proven. Look must be empty.',
  ].join('\n');
