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
//   nets P P2 1             the same once the captures on the engine's line from P2 are over
//   mateafter P             the engine sees a mate for the side that moved last
//   same P P2               one position
import { Chess, type Position } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import type { FoundLine } from '../audit/engine.ts';
import { play, positionClaim, sansIn, testEach, wordProblems, type Verdict } from '../../src/core/explain/claims.ts';
import { positionKeyOf } from '../../src/core/chess/positionKey.ts';
import { namesMove, WHY_MAX } from '../../src/core/train/why.ts';
import type { WhyStudy } from './study.ts';

export type { Verdict };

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

export type SearchFen = (fen: string, o: { lines?: number; moves?: string[] }) => Promise<FoundLine[]>;

const bare = (san: string) => san.replace(/[+#!?]/g, '');

/** Tests one sentence's claims: those of a position (src/core/explain/claims.ts), and those of the study. */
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
  const ofStudy = (claim: string): [boolean, string] | undefined => {
    const [word, ...a] = claim.split(/\s+/);
    switch (word) {
      case 'ours':
      case 'notours': {
        // Its drilled move, or one in a comment's line.
        const p = at(a[0]!);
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
      default:
        return undefined;
    }
  };
  return testEach(claims, async (claim) => ofStudy(claim) ?? positionClaim(claim, { at, side, search }));
}

/** What is wrong with a text by its own words (`wordProblems`), said of `what`. */
export const textProblems = (what: string, s: Said, places: readonly Position[], earlier: readonly Position[] = []): string[] =>
  wordProblems(s.text, s.claims, WHY_MAX, places, earlier).map((p) => `${what}: ${p}`);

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
