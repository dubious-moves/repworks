// The sentences and their claims (PLAN.md §5.322). A sentence about a move goes to the app only when each thing it
// says has been tested: of forty first drafts twelve held a false claim, seven of them about the repertoire itself.
// So a batch is a text file, `notes/<sid>/why/<name>.txt` in the data repo, each sentence with its claims under it:
//
//   @ 1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 Nc6 | O-O-O     the line to the position | our move there
//   for: With the rook on d1, 6...e5 now loses the d5-pawn.          what our move is for
//   = on O d1=R ; good O>e5 dxe5 ; gain O O>e5,dxe5,Nxe5,Bxe5,Bxe5,Nxd5 1
//   x g4: 6...e5! 7. dxe5 Nxe5 hits the queen and the g4-pawn.       a wrong move, and what is said at once
//   = good W e5 ; hit W>e5,dxe5,Nxe5 f3 Ne5
//   then: …                                                          said once our move is on the board, in place of `for`
//   twin: 1. Nc3 … 5. Qf3 c5 6. g4 | There no knight stands on c6.   the look-alike where the move is right, and why it is right
//                                                                    there: said when, after it, this position is asked again (§5.338)
//   = on T c6=-
//   # a remark
//
// A claim is a word, a position, and what is said of it. A position is B (before our move), O (after it), W (after the
// wrong move), T (the look-alike after its move) or ~ (the game's start), then `>` and moves with commas:
//   legal P                 the moves can be played          check P | mate P
//   on P d1=R,c6=-          what stands there (FEN letters, - for nothing)
//   hit P e5 Nf3,Bg3        these pieces hit (or guard) it   only P c7 b Qd8   exactly these of that side (- for none)
//   loose P d4              can be taken, unguarded          pin P f6 | nopin P f6   pinned to king, queen or rook
//   nopawn P h w|b|both     no pawn of that side on the file
//   ours P Nf3 | notours P Nf3    what the study plays there, on a line or in a comment (notours: something else)
//   later Nf3 50            our move later on at least that share (%) of the study's lines through O
//   good P Nf3 [2]          within so many win% of the engine's best       bad P Nf3 5    at least so many under it
//   clear P Nf3 5           the best, by so many win%                       win P >=60     our win% there
//   gain P P2 1             our material there, against P (in pawns; negative: at least so much lost)
//   mateafter P             the engine sees a mate for the side that moved last
//   same P P2               one position
import { attacks, between } from 'chessops/attacks';
import { Chess, type Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import type { Color, Role } from 'chessops/types';
import { makeSquare, makeUci, parseSquare, roleToChar } from 'chessops/util';
import type { FoundLine } from '../audit/engine.ts';
import { positionKeyOf } from '../../src/core/chess/positionKey.ts';
import { namesMove, winOf, WHY_MAX } from '../../src/core/train/why.ts';
import { play, sansIn, type WhyStudy } from './study.ts';

export interface Said {
  text: string;
  claims: string[];
}
export interface WrongSaid {
  san: string;
  now?: Said;
  then?: Said;
  twin?: Said & { line: string };
}
export interface Entry {
  /** Where it is written: "file:line". */
  at: string;
  /** A saved mistake's position (saved.ts), in place of a line from the start. */
  start?: Position;
  before: string;
  ours: string;
  for?: Said;
  wrong: WrongSaid[];
}

/** A batch's entries; what can't be read is a problem. */
export function parseBatch(text: string, file: string): { entries: Entry[]; problems: string[] } {
  const entries: Entry[] = [];
  const problems: string[] = [];
  let entry: Entry | undefined;
  let wrong: WrongSaid | undefined;
  let said: Said | undefined;
  text.split('\n').forEach((raw, i) => {
    const line = raw.trim();
    const at = `${file}:${i + 1}`;
    if (!line || line.startsWith('#')) return;
    const m = /^(@|=|for:|then:|twin:|x\s+(\S+?):)\s*(.*)$/.exec(line);
    if (!m) return void problems.push(`${at}: not read: ${line.slice(0, 60)}`);
    const [, head, san, rest] = m as unknown as [string, string, string | undefined, string];
    if (head === '@') {
      const [before, ours] = rest.split('|').map((t) => t.trim());
      if (!ours) return void problems.push(`${at}: "@ line | our move" is wanted`);
      entries.push((entry = { at, before: before!, ours, wrong: [] }));
      wrong = said = undefined;
      return;
    }
    if (!entry) return void problems.push(`${at}: before the first @`);
    if (head === '=') {
      if (!said) return void problems.push(`${at}: a claim with no sentence above it`);
      said.claims.push(...rest.split(';').map((c) => c.trim()).filter(Boolean));
      return;
    }
    if (san) {
      entry.wrong.push((wrong = { san }));
      if (rest) wrong.now = said = { text: rest, claims: [] };
      return;
    }
    if (head === 'for:') entry.for = said = { text: rest, claims: [] };
    else if (!wrong) problems.push(`${at}: ${head} belongs under a wrong move`);
    else if (head === 'then:') wrong.then = said = { text: rest, claims: [] };
    else {
      const [l, ...t] = rest.split('|');
      wrong.twin = { line: l!.trim(), text: t.join('|').trim(), claims: [] };
      said = wrong.twin;
    }
  });
  return { entries, problems };
}

const NAME: Record<Role, string> = { pawn: '', knight: 'N', bishop: 'B', rook: 'R', queen: 'Q', king: 'K' };
const VALUE: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 100 };

/** The pieces of a side that hit a square ("Nf3", "e4" for a pawn). */
export function hitters(pos: Position, square: string, color: Color): string[] {
  const to = parseSquare(square);
  if (to === undefined) throw new Error(`${square} is no square`);
  const out: string[] = [];
  for (const from of pos.board[color]) {
    const piece = pos.board.get(from)!;
    if (attacks(piece, from, pos.board.occupied).has(to)) out.push(NAME[piece.role] + makeSquare(from));
  }
  return out;
}
const standing = (pos: Position, square: string): string => {
  const piece = pos.board.get(parseSquare(square)!);
  if (!piece) return '-';
  const c = roleToChar(piece.role);
  return piece.color === 'white' ? c.toUpperCase() : c;
};
/** What a piece on a square is pinned to by a slider: its king, or a piece worth more than the pinner. */
export function pinnedTo(pos: Position, square: string): string | undefined {
  const sq = parseSquare(square)!;
  const piece = pos.board.get(sq);
  if (!piece) return undefined;
  const them: Color = piece.color === 'white' ? 'black' : 'white';
  for (const from of pos.board[them]) {
    const by = pos.board.get(from)!;
    if (!['bishop', 'rook', 'queen'].includes(by.role) || !attacks(by, from, pos.board.occupied).has(sq)) continue;
    for (const to of pos.board[piece.color]) {
      const behind = pos.board.get(to)!;
      if (to === sq || !between(from, to).has(sq) || between(from, to).intersect(pos.board.occupied).size() !== 1) continue;
      if (behind.role === 'king' || VALUE[behind.role] > VALUE[by.role]) return `${NAME[by.role]}${makeSquare(from)} pins it to ${NAME[behind.role]}${makeSquare(to)}`;
    }
  }
  return undefined;
}
const material = (pos: Position, side: Color): number => {
  let n = 0;
  for (const c of ['white', 'black'] as const) for (const s of pos.board[c]) if (pos.board.get(s)!.role !== 'king') n += (c === side ? 1 : -1) * VALUE[pos.board.get(s)!.role];
  return n;
};

export type SearchFen = (fen: string, o: { lines?: number; moves?: string[] }) => Promise<FoundLine[]>;
export interface Verdict {
  claim: string;
  ok: boolean;
  how: string;
}

const bare = (san: string) => san.replace(/[+#!?]/g, '');

/** Tests one sentence's claims. */
export async function testClaims(st: WhyStudy, e: Entry, w: WrongSaid | undefined, claims: readonly string[], search: SearchFen): Promise<Verdict[]> {
  const side = st.side;
  const at = (p: string): Position => {
    const [base, moves = ''] = p.split('>');
    const before = e.start ?? (base === '~' ? Chess.default() : play(e.before));
    const root = base === '~' ? Chess.default() : base === 'B' ? before : base === 'O' ? play(e.ours, before) : base === 'W' && w ? play(w.san, before) : base === 'T' && w?.twin ? play(w.twin.line) : undefined;
    if (root === undefined) throw new Error(`${p}: no such position here`);
    return play(moves, root);
  };
  const ownAt = (p: Position): string[] => (st.own.get(positionKeyOf(p)) ?? []).map((m) => bare(m.san));
  const uciOf = (pos: Position, san: string): string => {
    const move = parseSan(pos, san);
    if (!move) throw new Error(`${san} is not legal there`);
    const u = makeUci(move);
    // As the engine writes castling.
    const castle: Record<string, string> = { e1h1: 'e1g1', e1a1: 'e1c1', e8h8: 'e8g8', e8a8: 'e8c8' };
    return 'from' in move && pos.board.get(move.from)?.role === 'king' ? (castle[u] ?? u) : u;
  };
  const fenOf = (p: Position) => makeFen(p.toSetup());
  const winFor = (l: FoundLine, color: Color): number => {
    const s = l.score as { cp?: number; mate?: number };
    const white = winOf({ cp: s.cp ?? null, mate: s.mate ?? null });
    return color === 'white' ? white : 100 - white;
  };
  const one = async (claim: string): Promise<[boolean, string]> => {
    const [word, ...a] = claim.split(/\s+/);
    const pos = () => at(a[0]!);
    switch (word) {
      case 'legal':
        pos();
        return [true, 'legal'];
      case 'check':
        return [pos().isCheck(), 'check'];
      case 'mate':
        return [pos().isCheckmate(), 'mate'];
      case 'on': {
        const p = pos();
        const said = a[1]!.split(',').map((x) => x.split('=') as [string, string]);
        return [said.every(([s, c]) => standing(p, s) === c), said.map(([s]) => `${s} ${standing(p, s)}`).join(', ')];
      }
      case 'hit': {
        const p = pos();
        const all = [...hitters(p, a[1]!, 'white'), ...hitters(p, a[1]!, 'black')];
        return [a[2]!.split(',').every((x) => all.includes(x)), `${a[1]} hit by ${all.join(', ') || 'nothing'}`];
      }
      case 'only': {
        const all = hitters(pos(), a[1]!, a[2] === 'w' ? 'white' : 'black').sort();
        return [all.join() === (a[3] === '-' ? '' : a[3]!.split(',').sort().join()), `${a[1]}: ${all.join(', ') || 'none'}`];
      }
      case 'loose': {
        const p = pos();
        const piece = p.board.get(parseSquare(a[1]!)!);
        if (!piece) return [false, `${a[1]} is empty`];
        const them: Color = piece.color === 'white' ? 'black' : 'white';
        // A piece pinned to its king hits nothing: only what may take counts.
        const to = p.clone();
        to.turn = them;
        const by = hitters(p, a[1]!, them).filter((x) => to.dests(parseSquare(x.slice(-2))!).has(parseSquare(a[1]!)!));
        const guards = hitters(p, a[1]!, piece.color);
        return [by.length > 0 && !guards.length, `hit by ${by.join(', ') || 'nothing'}, guarded by ${guards.join(', ') || 'nothing'}`];
      }
      case 'pin':
      case 'nopin': {
        const to = pinnedTo(pos(), a[1]!);
        return [(word === 'pin') === !!to, to ?? 'no pin'];
      }
      case 'nopawn': {
        const p = pos();
        const file = 'abcdefgh'.indexOf(a[1]!);
        const has = (c: Color) => [...p.board.pieces(c, 'pawn')].some((s) => s % 8 === file);
        const sides: Color[] = a[2] === 'both' ? ['white', 'black'] : [a[2] === 'w' ? 'white' : 'black'];
        return [!sides.some(has), `${a[1]}-file: ${(['white', 'black'] as const).filter(has).join(' and ') || 'no'} pawns`];
      }
      case 'ours':
      case 'notours': {
        // Its drilled move, or one in a comment's line.
        const p = pos();
        const own = [...new Set([...ownAt(p), ...(st.inComments.get(positionKeyOf(p)) ?? [])])];
        return [own.length > 0 && own.includes(bare(a[1]!)) === (word === 'ours'), `ours there: ${own.join('/') || 'none'}`];
      }
      case 'later': {
        const key = positionKeyOf(at('B'));
        const lines = st.index.lines.filter((l) => !l.paused && l.cards.some((c) => c.startsWith(`r|${key}|`)));
        const with_ = lines.filter((l) => {
          const i = l.plies[l.cards.findIndex((c) => c.startsWith(`r|${key}|`))]!;
          return l.path.some((san, j) => j > i && (j - i) % 2 === 0 && bare(san) === bare(a[0]!));
        });
        const share = lines.length ? (100 * with_.length) / lines.length : 0;
        return [share >= Number(a[1] ?? 50), `${a[0]} on ${with_.length} of ${lines.length} lines`];
      }
      case 'good':
      case 'bad': {
        const p = pos();
        const best = (await search(fenOf(p), {}))[0]!;
        const it = (await search(fenOf(p), { moves: [uciOf(p, a[1]!)] }))[0]!;
        const lost = winFor(best, p.turn) - winFor(it, p.turn);
        const n = Number(a[2] ?? 2);
        return [word === 'good' ? lost <= n : lost >= n, `${a[1]} ${lost.toFixed(1)} win% under the best`];
      }
      case 'clear': {
        const p = pos();
        const l = await search(fenOf(p), { lines: 2 });
        const by = l[1] ? winFor(l[0]!, p.turn) - winFor(l[1], p.turn) : 100;
        const first = l[0]!.pv[0] === uciOf(p, a[1]!);
        return [first && by >= Number(a[2] ?? 5), `${first ? 'the best' : `the best is ${l[0]!.pv[0]}`}, by ${by.toFixed(1)}`];
      }
      case 'win': {
        const v = winFor((await search(fenOf(pos()), {}))[0]!, side);
        const m = /^(>=|<=)(\d+)$/.exec(a[1]!)!;
        return [m[1] === '>=' ? v >= Number(m[2]) : v <= Number(m[2]), `our win% ${v.toFixed(0)}`];
      }
      case 'mateafter': {
        const p = pos();
        const s = (await search(fenOf(p), {}))[0]!.score as { mate?: number };
        const forWhite = s.mate !== undefined && s.mate > 0;
        return [s.mate !== undefined && forWhite === (p.turn === 'black'), s.mate === undefined ? 'no mate seen' : `mate in ${Math.abs(s.mate)}`];
      }
      case 'gain': {
        const d = material(at(a[1]!), side) - material(pos(), side);
        const n = Number(a[2]);
        return [n >= 0 ? d >= n : d <= n, `material ${d >= 0 ? '+' : ''}${d}`];
      }
      case 'same':
        return [positionKeyOf(pos()) === positionKeyOf(at(a[1]!)), 'compared'];
      default:
        return [false, `no such claim: ${word}`];
    }
  };
  const out: Verdict[] = [];
  for (const claim of claims) {
    try {
      const [ok, how] = await one(claim);
      out.push({ claim, ok, how });
    } catch (err) {
      out.push({ claim, ok: false, how: (err as Error).message });
    }
  }
  return out;
}

/** What is wrong with a text by its own words: its length, a claim under it, engine numbers, and each run of moves played from one of `places` (or, with no jump, from one `earlier`). */
export function textProblems(what: string, s: Said, places: readonly Position[], earlier: readonly Position[] = []): string[] {
  const out: string[] = [];
  if (s.text.length > WHY_MAX) out.push(`${what}: ${s.text.length} characters, ${WHY_MAX} at most`);
  if (!s.claims.length) out.push(`${what}: no claim under it`);
  if (/[+-]\d\.\d|\d+(\.\d+)?%/.test(s.text)) out.push(`${what}: a number that is no move`);
  if (/[—–]|->/.test(s.text)) out.push(`${what}: a dash or an arrow`);
  // From one of its places, from what the opponent could have played just before ("3...c6"), or on from a run written before it.
  const from = [...places];
  for (const run of runsIn(s.text)) {
    const to = [...from.map((p) => playedFrom(p, run)), ...earlier.map((p) => playedFrom(p, run, 0))].find((p) => p);
    if (to) from.push(to);
    else out.push(`${what}: "${run.text}" is not played from here`);
  }
  return out;
}

/** What is wrong with an entry before any claim is tested: its lines, its moves, the words' own rules. */
export function entryProblems(st: WhyStudy, e: Entry): string[] {
  const out: string[] = [];
  let pos: Position;
  try {
    pos = play(e.before);
  } catch (err) {
    return [(err as Error).message];
  }
  const own = st.own.get(positionKeyOf(pos)) ?? [];
  if (!own.some((m) => bare(m.san) === bare(e.ours))) return [`the study plays ${own.map((m) => m.san).join(' or ') || 'nothing'} there, not ${e.ours}`];
  const say = (what: string, s: Said | undefined, places: Position[]) => {
    if (s?.text) out.push(...textProblems(what, s, places, earlier));
  };
  const after = pos.clone();
  after.play(parseSan(pos, e.ours)!);
  const line = sansIn(e.before);
  const earlier = [1, 2, 3].filter((n) => n <= line.length).map((n) => play(line.slice(0, -n).join(' ')));
  say('for', e.for, [pos, after]);
  for (const w of e.wrong) {
    const move = parseSan(pos, w.san);
    if (!move) {
      out.push(`x ${w.san}: not legal`);
      continue;
    }
    if (own.some((m) => bare(m.san) === bare(w.san))) out.push(`x ${w.san}: the study plays it there`);
    const bad = pos.clone();
    bad.play(move);
    if (w.now && namesMove(w.now.text, e.ours, st.side)) out.push(`x ${w.san}: it names our move ${e.ours}`);
    say(`x ${w.san}`, w.now, [bad, pos]);
    say(`x ${w.san}, then`, w.then, [pos, after, bad]);
    if (w.twin) {
      try {
        const sans = sansIn(w.twin.line);
        const there = play(sans.slice(0, -1).join(' '));
        if (bare(sans.at(-1)!) !== bare(w.san)) out.push(`x ${w.san}, twin: its line ends on ${sans.at(-1)}`);
        if (!(st.own.get(positionKeyOf(there)) ?? []).some((m) => bare(m.san) === bare(w.san))) out.push(`x ${w.san}, twin: not our move there`);
        if (namesMove(w.twin.text, e.ours, st.side)) out.push(`x ${w.san}, twin: it names our move ${e.ours}`);
        say(`x ${w.san}, twin`, w.twin, [there, play(w.twin.line)]);
      } catch (err) {
        out.push(`x ${w.san}, twin: ${(err as Error).message}`);
      }
    }
  }
  return out;
}

interface Run {
  text: string;
  number: number;
  black: boolean;
  sans: string[];
}
const MOVE = String.raw`(?:O-O-O|O-O|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?)[+#]?!?`;
const RUN = new RegExp(String.raw`(\d+)(\.\.\.|\.\s)\s*(${MOVE}(?:\s+(?:\d+\.\s*)?${MOVE})*)`, 'g');
/** The numbered moves a text writes. */
export function runsIn(text: string): Run[] {
  return [...text.matchAll(RUN)].map((m) => ({ text: m[0], number: Number(m[1]), black: m[2] === '...', sans: sansIn(m[3]!).map((s) => s.replace('!', '')) }));
}
/** The position a run ends in, played from a position or from one a legal move or two on (the text jumps to "10. Ne5" after "9...Qd6"). */
function playedFrom(from: Position, run: Run, deep = 2): Position | undefined {
  if (from.fullmoves === run.number && (from.turn === 'black') === run.black) {
    const p = from.clone();
    for (const san of run.sans) {
      const move = parseSan(p, san);
      if (!move) return undefined;
      p.play(move);
    }
    return p;
  }
  if (!deep || from.fullmoves > run.number) return undefined;
  for (const [f, tos] of from.allDests()) {
    for (const to of tos) {
      const p = from.clone();
      p.play({ from: f, to });
      const end = playedFrom(p, run, deep - 1);
      if (end) return end;
    }
  }
  return undefined;
}
