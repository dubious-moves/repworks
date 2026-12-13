// The same move in similar positions (PLAN.md §5.243; the owner, 2026-12-01, rules.md section 2: "Unless there's a move
// that performs significantly better, we should try to respond with the same move or move order in similar positions",
// and "we need to explain why when we choose different options in a similar position"). A report that writes nothing:
//
// - Siblings: at a position with Black to move where two or more replies have an answer of ours (drilled, or the first
//   move of ours in a clickable line of the comment there), the replies grouped by our answer. Each reply outside the
//   largest group is read against the group's move: legal there? reaching a position the study has by another order
//   (TRANSPOSES: only a move order differs)? Practical for both where a report has them; Stockfish with --sf; and whether
//   the comment on our move gives a reason.
// - Twins: positions of ours in two lines, not siblings, with the same pieces of ours on the same squares and Black's
//   set-up differing by little (`TWIN_RULE`), met with different moves.
//
// A reply met with a choice (two moves of ours, PLAN.md §5.283) plays each branch (§5.284): where one of them is the largest
// group's move, the reply is counted in that group and read as no sibling.
//
// Pure: chapters, games and numbers in, findings out.
import type { Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { makeSquare } from 'chessops/util';
import { positionKeyOf, type PositionKey } from '../../src/core/chess/positionKey.ts';
import { fenKey } from '../../src/core/explorer/search.ts';
import type { Chapter } from '../../src/core/study/model.ts';
import { oneIn, type Games } from './inventory.ts';
import { chapterRef } from '../../src/core/repertoire/lines.ts';
import { chapterName, isTransposeNote, lineOf, sideOf, visits, type Colour } from './study.ts';
import { untouchedAt } from './untouched.ts';

/** A gap at Practical of this many points or less is too little by itself to break a pattern (rules.md section 2, the coordinator's reading). */
export const SAME_GAP = 3;
/** Stockfish: the group's move this far behind ours (pawns), or this far under 0 for us, is not playable. */
export const LOSING_PAWNS = 1;

export type SiblingKind = 'NOT PLAYABLE' | 'BETTER BY' | 'TRANSPOSES' | 'SAME MOVE POSSIBLE' | 'NOT MEASURED';

export interface Answered {
  /** The reply's path (to and with Black's move). */
  path: string[];
  san: string;
  /** Our answer. */
  ours: string;
  share: number;
  reachAll: number;
  /** The reply stands only in a comment (a clickable line), at this move. */
  inComment?: string;
  /** The comment on our answer. */
  comment: string;
  /** The comment on our move before the reply (where the reply often stands as a clickable line), and that move's line. */
  before?: { comment: string; line: string };
  /** The line to and with our answer, from move 1. */
  lineOurs: string;
}

export interface SiblingFinding {
  /** The position's path (Black to move) and line. */
  at: string[];
  line: string;
  /** Our answers there with their replies, the largest first. */
  groups: { move: string; replies: string[] }[];
  /** The largest group's move. */
  move: string;
  reply: Answered;
  legal: boolean;
  /** Playing the group's move after the reply reaches this line of the study (another order). */
  transposesTo?: string;
  /** Practical: ours and the group's move after the reply, from one report entry. */
  practical?: { ours: number; other: number; gap: number; depth: number; source: string };
  /** Stockfish (pawns, our side's): ours and the group's move. */
  sf?: { ours: number; other: number };
  /** The games after the reply: our side's score after each move, and how many. */
  played?: { ours?: { score: number; games: number }; other?: { score: number; games: number } };
  /** The sentence of our comment that gives a reason, and how it was read. */
  reason?: { sentence: string; how: string };
  /** A sentence with "not" alone, or one naming a move without a word of cause: shown, not counted as a reason. */
  maybe?: string;
  /** How the maybe was read, when it names the reply in words only (§5.245: "the knight leaves f6"). */
  maybeHow?: string;
  kind: SiblingKind;
  /** The repertoire's side (the chapter's Orientation): the side Stockfish's and the games' numbers are from (§5.255). */
  side?: Colour;
  /** The reply captures and our answer takes back on that square (§5.244): no difference worth a line, listed apart. */
  recapture?: true;
  /** The reply's line is at or below his work in progress (audit.json's untouched). */
  untouched?: string;
}

const bare = (s: string) => s.replace(/[+#!?]/g, '');
// A colon before a capital ends a sentence too (§5.244): a comment's parts were joined by the clickable line between them
// ("…develop with Nf3: (8... Qb6 9. Nf3) Against ...Qa5, …"), and with the line left out they read as one sentence.
const sentencesOf = (text: string): string[] => text.replace(/\s+/g, ' ').split(/(?<=[.!?:])\s+(?=[A-Z(])/).map((s) => s.trim()).filter(Boolean);

/**
 * Whether our comment gives a reason for not playing `other` (how its words are read): a sentence that names the other
 * move (its SAN, as a word) together with a word of contrast or cause ("not", "unlike", "instead", "rather", "than",
 * "because", "since", "so", "first", "before", "here"), or a sentence with a word of contrast alone ("unlike", "as
 * against", "instead of", "rather than", "in place of", "compared"). The clickable lines in parentheses are left out
 * before the sentences are read. A sentence that names the other move without such a word ("Nf3 comes next.") or one with
 * "not" alone is shown as a maybe, never counted. With `reply` (the comment on our move before the reply, §5.244), only the
 * sentences that name the reply are read; there, a sentence that names the reply and our answer (`o.ours`) with a word of cause
 * is a reason too ("If Black stops it with ...h6, g4 is our first option.", §5.245). A sentence that names the reply in
 * words only (`o.piece`: "the knight leaves f6") is a maybe, never a reason: it names no move of ours and no cause.
 */
export function reasonIn(
  comment: string,
  other: string,
  reply?: string,
  o: { ours?: string; piece?: { role: string; from: string } } = {},
): { reason?: { sentence: string; how: string }; maybe?: string; maybeHow?: string } {
  const nameRe = (san: string) => new RegExp(`(^|[^A-Za-z0-9])(\\d+\\.+\\s*)?${bare(san).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9])`);
  const names = nameRe(other);
  // Since §5.244: "against" is a word of cause only as Practical's comparison ("68.7 against 59.9 for 4. e3"): read
  // alone, "Against ...Nc6, g5" was a reason for ...Bd6, and the comment before the reply lists its answers that way
  // ("Against ...Qa5, Ne4; against ...Nc6, Nd4"), which says what, not why. A rule named ("by deck rule 2", "rule 10")
  // is a reason by itself: his word of 2026-12-01 evening, the comment names the rule where siblings differ by design.
  const why = /\b(not|unlike|instead|rather|than|because|since|so|first|before|here)\b|n't\b|\d against \d/i;
  const contrast = /\b(unlike|as against|instead of|rather than|in place of|compared)\b/i;
  const rule = /\b(?:deck )?rules? \d+\b/i;
  let prose = comment;
  for (let i = 0; i < 5; i++) prose = prose.replace(/\([^()]*\)/g, ' ');
  // In the comment on our move before the reply (`reply` given), only the sentences that name the reply speak of it.
  const all = sentencesOf(prose);
  const s = reply === undefined ? all : all.filter((x) => nameRe(reply).test(x));
  const named = s.find((x) => names.test(x) && why.test(x));
  if (named) return { reason: { sentence: named, how: `names ${bare(other)}, "${named.match(why)![0].toLowerCase()}"` } };
  // The reply and our answer to it in one sentence, with a word of cause: why ours there and not the siblings' move (§5.245).
  const oursNamed = reply !== undefined && o.ours ? s.find((x) => nameRe(o.ours!).test(x) && why.test(x)) : undefined;
  if (oursNamed) return { reason: { sentence: oursNamed, how: `names ${bare(reply!)} and ${bare(o.ours!)}, "${oursNamed.match(why)![0].toLowerCase()}"` } };
  const versus = s.find((x) => contrast.test(x));
  if (versus) return { reason: { sentence: versus, how: `"${versus.match(contrast)![0].toLowerCase()}"` } };
  const byRule = s.find((x) => rule.test(x));
  if (byRule) return { reason: { sentence: byRule, how: `names a rule, "${byRule.match(rule)![0]}"` } };
  const maybe = s.find((x) => names.test(x)) ?? s.find((x) => /\bnot\b/i.test(x));
  if (maybe) return { maybe };
  // The reply in words: its piece leaving its square ("the knight leaves f6", "the f6-knight moves"). Shown only.
  if (reply !== undefined && o.piece) {
    const { role, from } = o.piece;
    const leaves = '(?:leaves|moves|goes|jumps|retreats|is gone|has gone|has left)';
    const words = new RegExp(`\\b${role}\\b[^.;:]*?\\b${leaves}\\b[^.;:]*?\\b${from}\\b|\\b${role}\\b[^.;:]*?\\b(?:on|from) ${from}\\b[^.;:]*?\\b${leaves}\\b|\\b${from}[- ]${role}\\b[^.;:]*?\\b${leaves}\\b`, 'i');
    const said = all.find((x) => words.test(x));
    if (said) return { maybe: said, maybeHow: `names ${bare(reply)} in words ("${said.match(words)![0]}"), no move of ours and no word of cause, not counted` };
  }
  return {};
}

export interface SiblingsIn {
  /** The chapter with its comment lines put in as moves (commentlines.ts graftComments) and where each added move was written. */
  chapter: Chapter;
  origin: ReadonlyMap<string, { line: string }>;
  prefix: readonly string[];
  /** Every chapter of the study as it stands (for "the study has it by another order"). */
  chapters: readonly Chapter[];
  games: Games;
  reach(path: readonly string[]): number;
  /** Practical's two values after a reply, from one report (undefined: no report has both). */
  practical?(fen: string, ours: string, other: string): { ours: number; other: number; depth: number; source: string } | undefined;
  /** Stockfish's two scores (pawns, our side's) when asked (--sf). */
  sf?: ReadonlyMap<string, { ours: number; other: number }>;
  untouched?: readonly { line: string; path: readonly string[] }[];
}

/** Where each position of the study stands (the first place a visit reaches it), any chapter. */
export function studyPlaces(chapters: readonly Chapter[]): Map<PositionKey, { chapter: Chapter; path: string[] }> {
  const out = new Map<PositionKey, { chapter: Chapter; path: string[] }>();
  for (const c of chapters) for (const v of visits(c)) if (!out.has(positionKeyOf(v.after))) out.set(positionKeyOf(v.after), { chapter: c, path: v.path });
  return out;
}

/** The key Stockfish's answers are kept under in `SiblingsIn.sf`. */
export const sfKey = (fen: string, ours: string, other: string) => `${fen}|${bare(ours)}|${bare(other)}`;

interface AnsweredAt {
  path: string[];
  san: string;
  ours: string;
  pos: Position;
  comment: string;
  /** The comment on our move before the reply, when there is one. */
  before?: { comment: string; line: string };
  /** The reply's piece (its name in words) and the square it leaves: for a comment that names the reply in words. */
  piece?: { role: string; from: string };
  /** The reply captures and our answer takes back on its square. */
  recapture: boolean;
  /** Every move of ours after the reply, bare: more than one where the reply is met with a choice (§5.283), the first the main move. */
  choice: string[];
}

/** Whether a reply is met with `move`: its main move, or a branch of its choice (§5.284: every branch of a choice is drilled). */
const answers = (r: Pick<AnsweredAt, 'choice'>, move: string): boolean => r.choice.includes(move);

interface Group {
  at: string[];
  before: Position;
  /** Our answers with their replies, the largest first (on a tie, the one whose replies are played most). */
  groups: { move: string; replies: string[] }[];
  answered: AnsweredAt[];
}

/** The positions with Black to move at or below `prefix` where two or more replies are met with different moves of ours. */
function groupsOf(chapter: Chapter, prefix: readonly string[], games: Games): Group[] {
  const out: Group[] = [];
  const seen = new Set<string>();
  for (const v of visits(chapter)) {
    if (v.ours || !prefix.every((s, i) => v.path[i] === s) || v.path.length <= prefix.length) continue;
    const at = v.path.slice(0, -1);
    const id = at.join(' ');
    if (seen.has(id)) continue;
    seen.add(id);
    const beforeText = 'san' in v.parent ? v.parent.comments.filter((t) => !isTransposeNote(t)).join(' ') : '';
    const before = beforeText.trim() ? { comment: beforeText, line: lineOf(chapter, at) } : undefined;
    const answered: AnsweredAt[] = v.parent.children.filter((c) => c.children.length > 0).flatMap((r) => {
      const m = parseSan(v.before, r.san);
      if (!m) return [];
      const pos = v.before.clone();
      pos.play(m);
      const back = parseSan(pos, r.children[0]!.san);
      const recapture = 'to' in m && 'to' in (back ?? {}) && r.san.includes('x') && r.children[0]!.san.includes('x') && (back as { to: number }).to === m.to;
      const role = 'from' in m ? v.before.board.getRole(m.from) : undefined;
      const piece = role && 'from' in m ? { role, from: makeSquare(m.from) } : undefined;
      return [{ path: [...at, r.san], san: r.san, ours: r.children[0]!.san, pos, comment: r.children[0]!.comments.join(' '), ...(before ? { before } : {}), ...(piece ? { piece } : {}), recapture, choice: r.children.map((c) => bare(c.san)) }];
    });
    if (answered.length < 2) continue;
    const by = new Map<string, string[]>();
    for (const r of answered) by.set(bare(r.ours), [...(by.get(bare(r.ours)) ?? []), r.san]);
    // A reply met with a choice (§5.283) whose alternative is the largest group's move plays that move too (§5.284): counted there.
    const largest = () => [...by.entries()].sort((a, b) => b[1].length - a[1].length)[0]![0];
    for (const r of answered) {
      const top = largest();
      const own = bare(r.ours);
      if (own === top || !answers(r, top)) continue;
      by.set(own, by.get(own)!.filter((x) => x !== r.san));
      if (!by.get(own)!.length) by.delete(own);
      by.set(top, [...by.get(top)!, r.san]);
    }
    if (by.size < 2) continue;
    const ex = games(makeFen(v.before.toSetup()));
    const shareOf = (san: string) => {
      const m = ex?.moves.find((x) => x.san === san);
      return m && ex?.total ? ((m.white ?? 0) + (m.draws ?? 0) + (m.black ?? 0)) / ex.total : 0;
    };
    const weight = (g: { replies: string[] }) => g.replies.reduce((a, r) => a + shareOf(r), 0);
    const groups = [...by.entries()].map(([move, replies]) => ({ move, replies })).sort((a, b) => b.replies.length - a.replies.length || weight(b) - weight(a));
    out.push({ at, before: v.before, groups, answered });
  }
  return out;
}

/** The share of a reply in the games at its position (NaN when they are not known). */
function shareAt(games: Games, before: Position, san: string): number {
  const ex = games(makeFen(before.toSetup()));
  if (!ex) return Number.NaN;
  if (!ex.total) return 0;
  const m = ex.moves.find((x) => x.san === san);
  return m ? ((m.white ?? 0) + (m.draws ?? 0) + (m.black ?? 0)) / ex.total : 0;
}

/** The positions after each reply at a position where siblings differ (our move next): their games give each move's score. */
export function siblingPositions(o: Pick<SiblingsIn, 'chapter' | 'prefix' | 'games'>): string[] {
  return groupsOf(o.chapter, o.prefix, o.games).flatMap((g) => g.answered.map((r) => makeFen(r.pos.toSetup())));
}

/** The positions where a sibling's answer differs from its group's move and that move is legal: what the command asks Stockfish about (--sf). */
export function siblingAsks(o: Pick<SiblingsIn, 'chapter' | 'prefix' | 'games'>): { fen: string; pos: Position; ours: string; other: string }[] {
  return groupsOf(o.chapter, o.prefix, o.games).flatMap((g) => {
    const move = g.groups[0]!.move;
    return g.answered.filter((r) => !answers(r, move) && !r.recapture && parseSan(r.pos, move)).map((r) => ({ fen: makeFen(r.pos.toSetup()), pos: r.pos, ours: r.ours, other: move }));
  });
}

/**
 * The siblings' move where ours differs from it (PLAN.md §5.259, for `moves`' screen): keyed by the position after the reply
 * (fenKey; our move next), the group's move where it is legal there and the replies it answers, in words: where two
 * replies or more are met with it, more than with ours. A capture met by the recapture is left out, as `siblings` lists it apart.
 */
export function siblingMoves(o: Pick<SiblingsIn, 'chapter' | 'prefix' | 'games'>): Map<string, { ours: string; move: string; text: string }> {
  const out = new Map<string, { ours: string; move: string; text: string }>();
  for (const g of groupsOf(o.chapter, o.prefix, o.games)) {
    const top = g.groups[0]!;
    // A pattern: two replies or more met with the move, more than with ours (one against one is no pattern to keep).
    if (top.replies.length < 2) continue;
    const ply = g.at.length;
    const named = top.replies.map((r) => `${Math.floor(ply / 2) + 1}${ply % 2 ? '...' : '.'} ${r}`);
    const words = named.length > 1 ? `${named.slice(0, -1).join(', ')} and ${named.at(-1)}` : named[0]!;
    for (const r of g.answered.filter((x) => !answers(x, top.move) && !x.recapture && (g.groups.find((y) => y.move === bare(x.ours))?.replies.length ?? 0) < top.replies.length)) {
      const m = parseSan(r.pos, top.move);
      if (!m) continue;
      const k = fenKey(makeFen(r.pos.toSetup()));
      if (!out.has(k)) out.set(k, { ours: r.ours, move: top.move, text: `${words} at ${lineOf(o.chapter, g.at) || 'the start'}` });
    }
  }
  return out;
}

export function siblingFindings(o: SiblingsIn): SiblingFinding[] {
  const side = sideOf(o.chapter);
  const places = studyPlaces(o.chapters);
  const out: SiblingFinding[] = [];
  for (const g of groupsOf(o.chapter, o.prefix, o.games)) {
    const move = g.groups[0]!.move;
    for (const r of g.answered.filter((x) => !answers(x, move))) {
      const fen = makeFen(r.pos.toSetup());
      const played = parseSan(r.pos, move);
      let transposesTo: string | undefined;
      if (played) {
        const after = r.pos.clone();
        after.play(played);
        const p = places.get(positionKeyOf(after));
        if (p) transposesTo = `${lineOf(p.chapter, p.path)}${p.chapter.id === o.chapter.id ? '' : ` ${chapterRef(chapterName(p.chapter))}`}`;
      }
      const pr = played ? o.practical?.(fen, r.ours, move) : undefined;
      const sf = played ? o.sf?.get(sfKey(fen, r.ours, move)) : undefined;
      // The comment on our answer first, then the one on our move before the reply, its sentences that name the reply (§5.244).
      const own = reasonIn(r.comment, move);
      const prior = r.before && !own.reason ? reasonIn(r.before.comment, move, r.san, { ours: r.ours, ...(r.piece ? { piece: r.piece } : {}) }) : {};
      const reason = own.reason ?? (prior.reason ? { ...prior.reason, how: `${prior.reason.how}, in the comment at ${r.before!.line}` } : undefined);
      const maybe = reason ? undefined : (own.maybe ?? prior.maybe);
      const maybeHow = reason || own.maybe ? undefined : prior.maybeHow;
      const losing = sf !== undefined && (sf.ours - sf.other >= LOSING_PAWNS || sf.other <= -LOSING_PAWNS);
      const gap = pr ? pr.ours - pr.other : undefined;
      const kind: SiblingKind = !played || losing ? 'NOT PLAYABLE' : gap !== undefined && gap > SAME_GAP ? 'BETTER BY' : transposesTo ? 'TRANSPOSES' : gap !== undefined ? 'SAME MOVE POSSIBLE' : 'NOT MEASURED';
      const origin = o.origin.get(r.path.join(' '));
      const untouched = o.untouched ? untouchedAt(o.untouched, r.path) : undefined;
      const ex = o.games(fen);
      const scored = (san: string) => {
        const m = ex?.moves.find((x) => bare(x.san) === bare(san));
        const n = m ? (m.white ?? 0) + (m.draws ?? 0) + (m.black ?? 0) : 0;
        return m && n ? { score: (100 * ((side === 'white' ? (m.white ?? 0) : (m.black ?? 0)) + (m.draws ?? 0) / 2)) / n, games: n } : undefined;
      };
      const po = scored(r.ours);
      const pm = scored(move);
      out.push({
        at: g.at,
        line: lineOf(o.chapter, g.at),
        groups: g.groups,
        move,
        reply: { path: r.path, san: r.san, ours: r.ours, share: shareAt(o.games, g.before, r.san), reachAll: o.reach(r.path), ...(origin ? { inComment: origin.line } : {}), comment: r.comment, ...(r.before ? { before: r.before } : {}), lineOurs: lineOf(o.chapter, [...r.path, r.ours]) },
        legal: played !== undefined,
        ...(transposesTo ? { transposesTo } : {}),
        ...(pr ? { practical: { ...pr, gap: gap! } } : {}),
        ...(sf ? { sf } : {}),
        ...(po || pm ? { played: { ...(po ? { ours: po } : {}), ...(pm ? { other: pm } : {}) } } : {}),
        ...(reason ? { reason } : {}),
        ...(maybe ? { maybe } : {}),
        ...(maybe && maybeHow ? { maybeHow } : {}),
        kind,
        side,
        ...(r.recapture ? { recapture: true as const } : {}),
        ...(untouched ? { untouched } : {}),
      });
    }
  }
  return out;
}

/** The order the coordinator reads: TRANSPOSES and SAME MOVE POSSIBLE with no reason in the comment first, then the rest; most reached first in each. */
export function rankSiblings(f: readonly SiblingFinding[]): SiblingFinding[] {
  const tier = (x: SiblingFinding) => (x.untouched ? 9 : x.recapture ? 8 : (x.kind === 'TRANSPOSES' || x.kind === 'SAME MOVE POSSIBLE') && !x.reason ? 0 : x.kind === 'NOT MEASURED' && !x.reason ? 1 : 2);
  return [...f].sort((a, b) => tier(a) - tier(b) || (b.reply.reachAll || 0) - (a.reply.reachAll || 0));
}

/* ------------------------------------------------------------------ twins */

/**
 * Nearly the same position (the measure proposed for his rule, PLAN.md §5.243): our side to move, every piece of ours on
 * the same square, and Black's set-up differing in at most `pieces` pieces (a piece on another square, or one there in one
 * position only; castling, king and rook, counts as one) and `pawns` pawns. With 2 and 1 his pair of 2026-12-01 is a twin
 * (castled or not, the knight on c6 or d7, the c-pawn on c7 or c6). And Black's set-ups have more in common than apart:
 * the pieces and pawns off their first squares that stand on the same squares in both are at least `more` more than
 * those that differ (his pair: d5, e6, Bf5 and Nh6 against three). Without that last part the early positions of the
 * study, where Black has made two or three moves, were twins of each other by the dozen (185 pairs on the main chapter,
 * the most reached all at moves 3 and 4).
 */
export const TWIN_RULE = { pieces: 2, pawns: 1, more: 1 };

export interface TwinSide {
  /** The position's path (our move next), the line to and with our move there, and the move. */
  path: string[];
  line: string;
  move: string;
  reachAll: number;
  comment: string;
  /** A sentence of the comment on our move that gives a reason, as for siblings. */
  reason?: { sentence: string; how: string };
  /** Our move stands in a comment's clickable line, at this move (§5.244). */
  inComment?: string;
}

export interface Twin {
  a: TwinSide;
  b: TwinSide;
  /** How the opponent's set-up differs, in words ("castled; N c6/d7; P c7/c6"). */
  differs: string;
  /** The opponent's colour, whose set-up `differs` describes (§5.255: White's in a repertoire for Black, not "Black"). */
  theirs?: Colour;
  /** Black's pieces and pawns off their first squares on the same squares in both. */
  common: number;
  /** Practical at each side, ours against the other's move there, from one report each. */
  practical?: { a?: { ours: number; other: number; depth: number }; b?: { ours: number; other: number; depth: number } };
  untouched?: string;
}

const SQ = 'abcdefgh';
const sqName = (s: number) => `${SQ[s % 8]}${Math.floor(s / 8) + 1}`;
type Placed = { role: string; square: number };

function placed(pos: Position, colour: Colour): Placed[] {
  const out: Placed[] = [];
  for (const s of pos.board[colour]) out.push({ role: pos.board.getRole(s)!, square: s });
  return out;
}

const LETTER: Record<string, string> = { pawn: 'P', knight: 'N', bishop: 'B', rook: 'R', queen: 'Q', king: 'K' };

/** How two of Black's set-ups differ, by piece: pieces and pawns counted apart, castling (king and rook) one piece; and what they share off the first squares. Undefined when the rule is passed. */
export function setUpDiff(a: Position, b: Position, colour: Colour, rule = TWIN_RULE): { pieces: number; pawns: number; common: number; words: string } | undefined {
  const pa = placed(a, colour);
  const pb = placed(b, colour);
  const words: string[] = [];
  let pieces = 0;
  let pawns = 0;
  const castled = (p: Placed[]) => {
    const k = p.find((x) => x.role === 'king')?.square;
    const back = colour === 'white' ? 0 : 56;
    return k === back + 6 && p.some((x) => x.role === 'rook' && x.square === back + 5) ? 'short' : k === back + 2 && p.some((x) => x.role === 'rook' && x.square === back + 3) ? 'long' : undefined;
  };
  const ca = castled(pa);
  const cb = castled(pb);
  let ra = pa;
  let rb = pb;
  if (ca !== cb) {
    pieces++;
    words.push(`castled ${ca ?? 'not'}/${cb ?? 'not'}`);
    // The king and the rook it castled with (or would have, from its corner) are that one difference.
    const back = colour === 'white' ? 0 : 56;
    const wing = ca ?? cb!;
    const drop = (p: Placed[], c: string | undefined) => p.filter((x) => x.role !== 'king' && !(x.role === 'rook' && x.square === back + (c ? (wing === 'short' ? 5 : 3) : wing === 'short' ? 7 : 0)));
    ra = drop(pa, ca);
    rb = drop(pb, cb);
  }
  for (const role of ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king']) {
    const sa = ra.filter((x) => x.role === role).map((x) => x.square);
    const sb = rb.filter((x) => x.role === role).map((x) => x.square);
    const onlyA = sa.filter((s) => !sb.includes(s));
    const onlyB = sb.filter((s) => !sa.includes(s));
    const n = Math.max(onlyA.length, onlyB.length);
    if (!n) continue;
    if (role === 'pawn') pawns += n;
    else pieces += n;
    words.push(`${LETTER[role]} ${onlyA.map(sqName).join(',') || '-'}/${onlyB.map(sqName).join(',') || '-'}`);
    if (pieces > rule.pieces || pawns > rule.pawns) return undefined;
  }
  if (pieces > rule.pieces || pawns > rule.pawns) return undefined;
  const first = (p: Placed) => {
    const rank = Math.floor(p.square / 8);
    const back = colour === 'white' ? 0 : 7;
    const pawnRank = colour === 'white' ? 1 : 6;
    const file = p.square % 8;
    if (p.role === 'pawn') return rank === pawnRank;
    if (rank !== back) return false;
    return ({ rook: [0, 7], knight: [1, 6], bishop: [2, 5], queen: [3], king: [4] } as Record<string, number[]>)[p.role]!.includes(file);
  };
  const common = pa.filter((x) => !first(x) && pb.some((y) => y.role === x.role && y.square === x.square)).length;
  if (common < pieces + pawns + rule.more) return undefined;
  return { pieces, pawns, common, words: words.join('; ') };
}

export interface TwinsIn {
  chapter: Chapter;
  prefix: readonly string[];
  reach(path: readonly string[]): number;
  practical?(fen: string, ours: string, other: string): { ours: number; other: number; depth: number; source: string } | undefined;
  untouched?: readonly { line: string; path: readonly string[] }[];
  rule?: typeof TWIN_RULE;
  /** The chapter has its comment lines put in (graftComments): where each added move was written. A pair with both sides in comment lines is left out (§5.244). */
  origin?: ReadonlyMap<string, { line: string }>;
}

/** Twins in the chapter's drilled positions at or below `prefix` (one side of each pair there). Siblings (one parent) and the same position (twoMoves) are left out. */
export function twins(o: TwinsIn): Twin[] {
  const side = sideOf(o.chapter);
  const theirs: Colour = side === 'white' ? 'black' : 'white';
  const ours: { path: string[]; pos: Position; move: string; comment: string; key: string; inComment?: string }[] = [];
  const seen = new Set<string>();
  for (const v of visits(o.chapter)) {
    if (!v.ours) continue;
    const at = v.path.slice(0, -1).join(' ');
    if (seen.has(at)) continue;
    seen.add(at);
    const white = placed(v.before, side).map((p) => `${p.role}${p.square}`).sort().join(',');
    const inComment = o.origin?.get(v.path.join(' '))?.line;
    ours.push({ path: v.path.slice(0, -1), pos: v.before, move: v.node.san, comment: v.node.comments.filter((c) => !isTransposeNote(c)).join(' '), key: white, ...(inComment ? { inComment } : {}) });
  }
  const byKey = new Map<string, typeof ours>();
  for (const p of ours) byKey.set(p.key, [...(byKey.get(p.key) ?? []), p]);
  const inPrefix = (p: readonly string[]) => o.prefix.every((s, i) => p[i] === s);
  const out: Twin[] = [];
  for (const list of byKey.values()) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i]!;
        const b = list[j]!;
        if (bare(a.move) === bare(b.move)) continue;
        if (!inPrefix(a.path) && !inPrefix(b.path)) continue;
        if (a.inComment && b.inComment) continue;
        if (positionKeyOf(a.pos) === positionKeyOf(b.pos)) continue;
        // Siblings: the positions after two replies at one position.
        if (a.path.length === b.path.length && a.path.slice(0, -1).join(' ') === b.path.slice(0, -1).join(' ')) continue;
        const d = setUpDiff(a.pos, b.pos, theirs, o.rule ?? TWIN_RULE);
        if (!d) continue;
        const sideOfTwin = (x: typeof a, other: typeof a): TwinSide => {
          const { reason } = reasonIn(x.comment, other.move);
          return { path: x.path, line: lineOf(o.chapter, [...x.path, x.move]), move: x.move, reachAll: o.reach(x.path), comment: x.comment, ...(reason ? { reason } : {}), ...(x.inComment ? { inComment: x.inComment } : {}) };
        };
        const pa = o.practical?.(makeFen(a.pos.toSetup()), a.move, b.move);
        const pb = o.practical?.(makeFen(b.pos.toSetup()), b.move, a.move);
        const untouched = o.untouched ? (untouchedAt(o.untouched, a.path) ?? untouchedAt(o.untouched, b.path)) : undefined;
        out.push({ a: sideOfTwin(a, b), b: sideOfTwin(b, a), differs: d.words, theirs, common: d.common, ...(pa || pb ? { practical: { ...(pa ? { a: pa } : {}), ...(pb ? { b: pb } : {}) } } : {}), ...(untouched ? { untouched } : {}) });
      }
    }
  }
  const reached = (t: Twin) => (t.a.reachAll || 0) + (t.b.reachAll || 0);
  return out.sort((x, y) => Number(Boolean(x.untouched)) - Number(Boolean(y.untouched)) || Number(inLine(x)) - Number(inLine(y)) || Number(Boolean(x.a.reason || x.b.reason)) - Number(Boolean(y.a.reason || y.b.reason)) || reached(y) - reached(x));
}

/* ------------------------------------------------------------------ text */

const pct = (x: number) => (Number.isNaN(x) ? '?' : `${(100 * x).toFixed(1)}%`);
/** A side by name, as the texts say it: "White", "Black". */
export const colourName = (c: Colour): string => (c === 'white' ? 'White' : 'Black');

export function siblingText(f: SiblingFinding): string {
  const groups = f.groups.map((g) => `${g.move} (${g.replies.join(', ')})`).join('; ');
  const head = `${f.kind === 'BETTER BY' ? `BETTER BY ${f.practical!.gap.toFixed(1)}` : f.kind}${f.reason ? '' : ' (no reason in the comment)'}: ${f.reply.lineOurs} where the siblings play ${f.move} [${f.reply.san} ${pct(f.reply.share)}, ${oneIn(f.reply.reachAll)}${f.reply.inComment ? `, in a comment at ${f.reply.inComment}` : ''}]`;
  const out = [head, `    at ${f.line || 'the start'}: ${groups}`];
  out.push(`    ${f.move} after ${f.reply.san}: ${f.legal ? 'legal' : 'ILLEGAL'}${f.transposesTo ? `; TRANSPOSES to ${f.transposesTo}` : f.legal ? '; reaches no position of the study' : ''}`);
  if (f.practical) out.push(`    Practical: ${f.reply.ours} ${f.practical.ours.toFixed(1)}, ${f.move} ${f.practical.other.toFixed(1)} (${f.practical.gap >= 0 ? `ours ${f.practical.gap.toFixed(1)} ahead` : `${f.move} ${(-f.practical.gap).toFixed(1)} ahead`}; depth ${f.practical.depth}, ${f.practical.source === 'lichess' ? "Lichess's explorer" : 'the local index'})`);
  else if (f.legal) out.push('    Practical: no report has both (--ask asks them)');
  const sc = (x?: { score: number; games: number }) => (x ? `${x.score.toFixed(1)}% on ${x.games.toLocaleString('en')}` : 'no games');
  if (f.played) out.push(`    games (${colourName(f.side ?? 'white')}'s score, ours): ${f.reply.ours} ${sc(f.played.ours)}, ${f.move} ${sc(f.played.other)}`);
  if (f.sf) out.push(`    Stockfish (pawns, ${colourName(f.side ?? 'white')}'s side, ours): ${f.reply.ours} ${f.sf.ours >= 0 ? '+' : ''}${f.sf.ours.toFixed(2)}, ${f.move} ${f.sf.other >= 0 ? '+' : ''}${f.sf.other.toFixed(2)}`);
  out.push(f.reason ? `    reason in the comment (${f.reason.how}): "${f.reason.sentence}"` : f.maybe ? `    no reason found; ${f.maybeHow ? `a sentence that ${f.maybeHow}` : 'a sentence with "not" or the move named'}: "${f.maybe}"` : `    no reason in the comment${f.reply.before ? ` on ${f.reply.ours} or at ${f.reply.before.line}` : ''}`);
  if (f.untouched) out.push(`    UNTOUCHED: at or below ${f.untouched} (his work in progress): listed, not judged`);
  return out.join('\n');
}


export function twinText(t: Twin): string {
  const pr = (p?: { ours: number; other: number; depth: number }, ours?: string, other?: string) => (p ? `Practical ${ours} ${p.ours.toFixed(1)}, ${other} ${p.other.toFixed(1)} (depth ${p.depth})` : 'Practical: no report has both');
  return [
    `TWIN${t.a.reason || t.b.reason ? '' : ' (no reason in either comment)'}: ${t.a.move} against ${t.b.move}; ${colourName(t.theirs ?? 'black')} differs: ${t.differs}; ${t.common} in common`,
    `    A ${oneIn(t.a.reachAll)}: ${t.a.line}${t.a.inComment ? ` (in a comment at ${t.a.inComment})` : ''}; ${pr(t.practical?.a, t.a.move, t.b.move)}${t.a.reason ? `; reason (${t.a.reason.how}): "${t.a.reason.sentence}"` : ''}`,
    `    B ${oneIn(t.b.reachAll)}: ${t.b.line}${t.b.inComment ? ` (in a comment at ${t.b.inComment})` : ''}; ${pr(t.practical?.b, t.b.move, t.a.move)}${t.b.reason ? `; reason (${t.b.reason.how}): "${t.b.reason.sentence}"` : ''}`,
    ...(t.untouched ? [`    UNTOUCHED: at or below ${t.untouched} (his work in progress)`] : []),
  ].join('\n');
}

/** A capture met by the recapture (§5.244): one line, listed apart from the entries. */
export const recaptureText = (f: SiblingFinding) => `${f.reply.lineOurs} where the siblings play ${f.move} [${f.reply.san} ${pct(f.reply.share)}, ${oneIn(f.reply.reachAll)}]`;

/** A twin with one side in a comment's clickable line (§5.244), listed after the drilled pairs. */
export const inLine = (t: Twin): boolean => Boolean(t.a.inComment || t.b.inComment);

export function siblingCounts(f: readonly SiblingFinding[], t: readonly Twin[]): string {
  const back = f.filter((x) => !x.untouched && x.recapture).length;
  const live = f.filter((x) => !x.untouched && !x.recapture);
  const apart = f.filter((x) => x.untouched).length;
  const by = (k: SiblingKind) => live.filter((x) => x.kind === k).length;
  const noReason = live.filter((x) => !x.reason).length;
  return `COUNTS: ${new Set(live.map((x) => x.at.join(' '))).size} position(s) where siblings are met with different moves, ${live.length} reply(ies) outside the largest group: TRANSPOSES ${by('TRANSPOSES')}, SAME MOVE POSSIBLE ${by('SAME MOVE POSSIBLE')}, BETTER BY (more than ${SAME_GAP}) ${by('BETTER BY')}, NOT PLAYABLE ${by('NOT PLAYABLE')}, NOT MEASURED ${by('NOT MEASURED')}; ${noReason} with no reason in the comment. ${back} capture(s) met by the recapture, apart (no difference worth a line). TWINS ${t.filter((x) => !x.untouched && !inLine(x)).length} (${t.filter((x) => !x.untouched && !inLine(x) && !x.a.reason && !x.b.reason).length} with no reason in either comment)${t.some(inLine) ? `, and ${t.filter((x) => !x.untouched && inLine(x)).length} with one side in a comment's clickable line, apart` : ''}.${apart || t.some((x) => x.untouched) ? ` Apart, in his work in progress: ${apart} sibling(s), ${t.filter((x) => x.untouched).length} twin(s).` : ''}`;
}
