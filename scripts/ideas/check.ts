// The deck's check, for the opening-ideas skill (PLAN.md §5.128): an idea deck is a PGN file of
// chapters, one idea each, in the format the owner approved: headers `ChapterName`, `Orientation`,
// `FEN`/`SetUp`, `IdeaKind`, `IdeaQuestion`, `IdeaSource`; the comment before the first move is the
// explanation, with its arrows; the main line plays the idea out; a side line marked `?` shows where
// it fails. Every chapter is read by the site's own parser and must come back unchanged from its
// writer; every arrow must start on a piece (or where an earlier arrow of the same comment ends, a
// route). A card's answers are its first move and any first move marked `!` beside it; an unmarked
// side line is a playable move that isn't the answer. Two cards that start at the same position are
// one card asked twice: a warning.
//
// The repertoire is right by definition (the owner, 2026-10-20: its moves were chosen for practical
// eval, ease of learning, transpositions and recurring moves). Where the deck's side is to move at
// a position of the repertoire, the repertoire's move is the answer and the main line's move, it is
// never marked `?`, and it isn't graded; another move of ours there is a side line (why not
// there?) that never grades better than the repertoire's. Every other move of the deck's side is graded by Stockfish on the storm's scale: unmarked
// moves must be at worst `ok`, a `?` must be `bad` or worse, a `??` a blunder, a `!` great, and a
// card's answer beyond the repertoire the best move or as good.
//
// A card is a decision a player could get wrong (the owner, 2026-10-24, after the first decks asked
// where a piece went when it had one sensible square). So the check also fails a card whose answer
// is the only sensible move (unless Maia misses it: then it is the one move that saves us), whose
// question names the answer's square, or names the piece that moves when that leaves one sensible
// move or Maia then finds it `GIVEN_AWAY` of the time (decide.ts). It warns on a card Maia finds
// unprompted and one under the floor (`aboveFloor`, or `rare`). The deck's size is set by coverage
// (the owner, 2026-12-03, §5.246): every relevant decision of the repertoire (`isRelevant`) has a
// card, or stands on a card's main line or a rule card's line; one that has none is a warning in a
// deck with rule cards, and only counted in an older deck. `cards` (a warning above) and `maxCards`
// (an error above) are overrides; there is no cap of their own any more (was 12, never 15). `noFloor` (the
// owner, 2026-12-19, for the Jobava deck: "there's no need for a cap"): no card is warned for a rare position;
// the coverage still reads the relevant decisions by the default floor, which says what needs a card, not what may have one.
//
// A rule of thumb is a card (§5.246): `IdeaKind "rule"`, the rule in `IdeaRule`, its number in
// `IdeaRuleNo`, at a position of the repertoire where the rule decides, its explanation showing, as
// lines from the game's first move, the positions where it holds and where it gives way. Its point
// is the rule, so it is never refused for being natural (one sensible move, or Maia finds it); it must
// still be the repertoire's move, its lines must play and keep to the repertoire, and every other
// card names the rule it hangs on by its number.
//
// A card never asks the very next move of another card's line (the owner, 2026-10-25, after
// 3. Bf4 cxd4 and then 4. cxd4 Qb6 came as two cards): a card at the position after another
// card's answer and the opponent's reply (its main line's, or the repertoire's for most of the
// games) is an error, one card teaching both; one further down another card's main line, a warning.
import type { Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import type { Color } from 'chessops/types';
import { isNormal } from 'chessops/types';
import { makeSquare, parseSquare } from 'chessops/util';
import { Chess } from 'chessops/chess';
import { positionKeyOf } from '../../src/core/chess/positionKey.ts';
import { playedLines } from '../../src/core/repertoire/lines.ts';
import { standardUci } from '../../src/core/chess/uci.ts';
import { parseGames } from '../../src/core/pgn/parse.ts';
import { LICHESS_COMMENT_LIMIT } from '../../src/core/pgn/comment.ts';
import { writeChapter } from '../../src/core/pgn/write.ts';
import { STORM, type Band } from '../../src/core/storm/config.ts';
import { grade as band, wpLoss } from '../../src/core/storm/grade.ts';
import { header, type Chapter, type MoveNode, type Shape } from '../../src/core/study/model.ts';
import { startPosition } from '../../src/core/study/tree.ts';
import { aboveFloor, cardDecision, decisions, FLOOR, GIVEN_AWAY, isRelevant, MISSED, namedMovers, namedSquares, NATURAL, nextDecisions, RELEVANT, transposingMoves, type Policy } from './decide.ts';
import { cpOf, positionOf, scoreText, type Engine } from './engine.ts';
import type { Repertoire } from './tree.ts';

export const KINDS = ['rule', 'motif', 'pool', 'overview', 'structure', 'break', 'placement', 'maneuver', 'king', 'exchange', 'tactic', 'trap', 'move-order', 'endgame'] as const;

export interface Graded {
  san: string;
  uci: string;
  /** From the mover's side, centipawns (mates as ±(10000 − distance)). */
  cp: number;
  bestSan: string;
  bestCp: number;
  /** Win% given up against the best move. */
  loss: number;
  band: Band;
  pv: string[];
}

/** Each move graded against the position's best at `depth`, from the mover's side. */
export async function gradeMoves(engine: Engine, pos: Position, sans: readonly string[], depth: number): Promise<Graded[]> {
  const fen = makeFen(pos.toSetup());
  const sign = pos.turn === 'white' ? 1 : -1;
  const best = await engine.search(fen, { depth, lines: 1 });
  const top = best.lines[0];
  if (!top) return [];
  const bestCp = cpOf(top.score) * sign;
  const out: Graded[] = [];
  for (const san of sans) {
    const move = parseSan(pos, san);
    if (!move || !isNormal(move)) throw new Error(`${san} is not legal in ${fen}`);
    const uci = standardUci(pos, move);
    const own = uci === top.pv[0] ? best : await engine.search(fen, { depth, lines: 1, moves: [uci] });
    const line = own.lines[0]!;
    const cp = cpOf(line.score) * sign;
    const loss = wpLoss(bestCp, cp, STORM) ?? 0;
    out.push({ san, uci, cp, bestSan: top.san[0] ?? '?', bestCp, loss, band: band(loss, STORM), pv: line.san });
  }
  return out;
}

export interface Finding {
  chapter: string;
  level: 'error' | 'warning';
  text: string;
}

const STORM_ORDER: readonly Band[] = ['great', 'good', 'ok', 'bad', 'blunder'];

const glyphs = (n: MoveNode) => n.nags.map((x) => ({ 1: '!', 2: '?', 3: '!!', 4: '??', 5: '!?', 6: '?!' })[x] ?? '').join('');

function arrowProblems(pos: Position, shapes: readonly Shape[]): string[] {
  const out: string[] = [];
  const ends = new Set<string>();
  for (const s of shapes) {
    if (!s.dest) continue;
    if (s.orig === s.dest) out.push(`arrow ${s.orig}${s.dest} goes nowhere`);
    else if (!pos.board.get(parseSquare(s.orig)) && !ends.has(s.orig)) out.push(`arrow ${s.orig}-${s.dest} starts on an empty square`);
    ends.add(s.dest);
  }
  return out;
}

/** Our moves at a position of the repertoire (as UCI), or undefined where it has none. */
function repertoireMoves(rep: Repertoire | undefined, pos: Position): Map<string, string> | undefined {
  const at = rep?.positions.get(positionKeyOf(pos));
  if (!at?.ours || !at.moves.length) return undefined;
  const out = new Map<string, string>();
  for (const m of at.moves) {
    const move = parseSan(pos, m.san);
    if (move && isNormal(move)) out.set(standardUci(pos, move), m.san);
  }
  return out;
}

/** A rule card's line in its explanation, played from where it starts: the positions it passes, by key. */
interface RuleLine {
  text: string;
  keys: string[];
}

/** The lines of a deck chapter's explanation, each played from the card's position or, written from move 1, the game's start (the app's `explanationOrigin`). */
function explanationLines(ch: Chapter, start: Position): { text: string; ok: boolean; keys: string[]; problem?: string }[] {
  const out: { text: string; ok: boolean; keys: string[]; problem?: string }[] = [];
  for (const c of [...ch.root.startingComments, ...ch.root.comments]) {
    for (const l of playedLines(c, start, Chess.default())) {
      const text = c.slice(l.line.from, l.line.to);
      if (!l.placed) out.push({ text, ok: false, keys: [], problem: 'starts neither at the card’s position nor at move 1: it stays text in the app' });
      else if (l.sans.length < l.line.moves.length) out.push({ text, ok: false, keys: [], problem: `its move ${l.line.moves[l.sans.length]?.san ?? '?'} is not legal there` });
      else out.push({ text, ok: true, keys: (l.lead ? [...l.lead.positions, ...l.positions] : l.positions).map(positionKeyOf) });
    }
  }
  return out;
}

/** Where a line from the explanation leaves the repertoire, read against it: a position it doesn't have, or a move of ours it doesn't play. */
/**
 * A pool chapter's own findings (§5.254): each move of ours marked `!` is a position the app asks, so it
 * stands where we are to move in the repertoire and is the repertoire's move; every other move of ours
 * on its lines is the repertoire's too, unless marked `?`, `?!` or `??` (a tempting mistake beside a
 * marked move). A move of the opponent's marked `!` is no position (warned), and a marked move with no
 * comment leaves its position with no explanation (warned). The positions asked, by key.
 */
async function poolProblems(ch: Chapter, start: Position, side: Color | undefined, rep: Repertoire | undefined, err: (t: string) => void, warn: (t: string) => void): Promise<string[]> {
  const keys: string[] = [];
  const walk = (pos: Position, children: readonly MoveNode[], line: string[]) => {
    const ours = repertoireMoves(rep, pos);
    for (const node of children) {
      const move = parseSan(pos, node.san);
      if (!move) continue;
      const mark = glyphs(node);
      const where = [...line, `${node.san}${mark}`].join(' ');
      const asked = node.nags.includes(1) || node.nags.includes(3);
      const inRepertoire = ours && isNormal(move) ? ours.has(standardUci(pos, move)) : false;
      if (pos.turn === side) {
        if (asked) {
          if (!keys.includes(positionKeyOf(pos))) keys.push(positionKeyOf(pos));
          if (![...node.startingComments, ...node.comments].join('').trim()) warn(`${where}: a position the pool asks, with no comment on the move to explain it`);
        }
        if (rep && !mark.includes('?')) {
          if (!rep.positions.get(positionKeyOf(pos))) err(`${where}: the pool's line has left the repertoire before this move: the position isn't in it`);
          else if (!inRepertoire) err(`${where}: the repertoire plays ${[...(ours?.values() ?? [])].join(' or ') || 'nothing'} here; a pool's moves of ours are the repertoire's, or marked ? as a mistake`);
        }
      } else if (asked) warn(`${where}: the opponent's move marked ${mark}: in a pool only our moves marked ! are asked; leave the glyph off`);
      const next = pos.clone();
      next.play(move);
      walk(next, node.children, [...line, node.san]);
    }
  };
  walk(start, ch.root.children, []);
  if (!keys.length) err('a pool chapter marks no move of ours with !: it asks no position');
  return keys;
}

function offRepertoire(rep: Repertoire, text: string, keys: readonly string[]): string | undefined {
  for (const [i, key] of keys.entries()) {
    const at = rep.positions.get(key);
    if (!at) return `${text} leaves the repertoire after its move ${i}: the position isn't in it`;
    const next = keys[i + 1];
    if (next !== undefined && at.ours && at.moves.length && !at.next.some((m) => m.key === next && at.moves.some((x) => x.san === m.san))) return `${text} leaves the repertoire at its move ${i + 1}: the repertoire plays ${at.moves.map((m) => m.san).join(' or ')} there`;
  }
  return undefined;
}

/** What the coverage says (§5.246): the relevant decisions, and those with no card, no card's main line and no rule card's line through them. */
export interface Coverage {
  relevant: number;
  uncovered: { path: string; reach: number; found: number; ours: string[] }[];
  rare?: number;
}

export function coverageText(c: Coverage, rules: number): string {
  const pct = (x: number) => `${(x * 100).toFixed(x < 0.01 ? 1 : 0)}%`;
  const floor = c.rare !== undefined ? `${pct(c.rare)} reach or more` : `${pct(RELEVANT)} reach or more, or ${pct(FLOOR)} or more where Maia finds ours under ${pct(MISSED)}`;
  const head = `coverage: ${c.relevant} relevant decision(s) of the repertoire (${floor}, neither natural nor forced), ${c.relevant - c.uncovered.length} covered by a card, a card's main line or a rule card's line`;
  if (!c.uncovered.length) return `${head}.`;
  return `${head}; ${c.uncovered.length} not${rules ? ' (each a warning above)' : ' (a deck without rule cards, made before 2026-12-03: counted, not warned)'}:\n${c.uncovered.map((u) => `  reach ${pct(u.reach)}, Maia finds ${u.ours.join('/')} ${pct(u.found)}: ${u.path}`).join('\n')}`;
}

export async function checkDeck(
  text: string,
  o: { engine?: Engine; policy?: Policy; depth: number; rep?: Repertoire; cards?: number; maxCards?: number; rare?: number; noFloor?: boolean; log?: (line: string) => void },
): Promise<{ findings: Finding[]; chapters: number; onRepertoire: number; cards: number; rules: number; coverage?: Coverage }> {
  const findings: Finding[] = [];
  let onRepertoire = 0;
  let cards = 0;
  let n = 0;
  const parsed = parseGames(text, () => `c${++n}`);
  const starts = new Map<string, string>();
  // Each card's position, the positions of our next move in its line, and those further down its main line.
  const lines: { label: string; key: string; next: Map<string, string>; later: Map<string, string> }[] = [];
  // The rule cards by number, with their lines; the cards that name a rule.
  const rules = new Map<string, { label: string; lines: RuleLine[] }>();
  const hanging: { label: string; no: string; key: string }[] = [];
  const unnumbered: string[] = [];
  const overviews: string[] = [];
  // The pool chapters (§5.254): the rule each names, and the positions it asks.
  const pools: { label: string; no: string; keys: string[] }[] = [];
  for (const [i, p] of parsed.entries()) {
    if (!p.ok) {
      findings.push({ chapter: `#${i + 1}`, level: 'error', text: p.reason });
      continue;
    }
    const ch = p.chapter;
    const label = `#${i + 1} ${header(ch, 'ChapterName') ?? '(no ChapterName)'}`;
    const err = (t: string) => findings.push({ chapter: label, level: 'error', text: t });
    const warn = (t: string) => findings.push({ chapter: label, level: 'warning', text: t });
    // Is the card a decision, and does its question give the answer away?
    const decision = async (start: Position): Promise<number | undefined> => {
      const first = ch.root.children[0];
      if (!first || glyphs(first).includes('?')) return undefined;
      const answers = [first.san, ...ch.root.children.slice(1).filter((n) => glyphs(n).includes('!') && !glyphs(n).includes('?')).map((n) => n.san)];
      const question = header(ch, 'IdeaQuestion') ?? '';
      const squares = namedSquares(question);
      for (const san of answers) {
        const move = parseSan(start, san);
        if (move && isNormal(move) && squares.includes(makeSquare(move.to))) err(`the question names ${makeSquare(move.to)}, where the answer ${san} goes: let the board ask it`);
      }
      // A move that only changes the move order reaches the repertoire too, yet the app would call it wrong.
      const swaps = o.rep && o.rep.side === start.turn ? [...transposingMoves(o.rep, start).values()] : [];
      for (const [san, ...order] of swaps) warn(`${san} only changes the move order (${san} ${order.join(' ')} reaches the repertoire): a player who plays it has found the idea, and the card would call it wrong; choose another position`);
      if (!o.engine && !o.policy) return undefined;
      const given = namedMovers(question, start, first.san);
      const d = await cardDecision(start, [...answers, ...swaps.map((s) => s[0]!)], { engine: o.engine, policy: o.policy, depth: o.depth, given });
      const pct = (x: number) => `${Math.round(x * 100)}%`;
      const maia = d.found === undefined ? '' : `; Maia plays ${answers.join(' or ')} ${pct(d.found)} here (likeliest ${d.top})`;
      o.log?.(`  ${label}: sensible moves ${d.sensible?.join(' ') ?? '?'}${given ? `; the named pieces' sensible moves ${d.pieceSensible?.join(' ') ?? '?'} of ${d.pieceMoves}, Maia ${d.foundGivenPiece === undefined ? '?' : pct(d.foundGivenPiece)} among them` : ''}${maia}`);
      // The one move that saves us is a lesson when players miss it, not when they find it anyway.
      const missed = d.found !== undefined && d.found < 0.5;
      // One sensible move is a decision still when it isn't the answer (the repertoire is right where Stockfish disagrees).
      const only = (moves: string[] | undefined) => moves !== undefined && moves.every((m) => answers.includes(m));
      // A rule card's point is the rule: one sensible move, or a move Maia finds, is no fault of it (§5.246).
      if (isRule) {
        if (given && d.foundGivenPiece !== undefined && d.foundGivenPiece >= GIVEN_AWAY) err(`the question names the piece that moves, and then the answer is plain: Maia plays ${first.san} ${pct(d.foundGivenPiece)} of the named pieces' moves; ask without naming them`);
        return d.found;
      }
      if (only(d.sensible) && !missed) err(`${first.san} is the only sensible move here${maia}: nothing to decide; say it in the rules of thumb, not on a card`);
      else if (given && d.foundGivenPiece !== undefined && d.foundGivenPiece >= GIVEN_AWAY) err(`the question names the piece that moves, and then the answer is plain: Maia plays ${first.san} ${pct(d.foundGivenPiece)} of the named pieces' moves; ask without naming them`);
      else if (given && only(d.pieceSensible) && (d.foundGivenPiece === undefined || d.foundGivenPiece >= 0.5)) err(`the question names the piece that moves, and it has one sensible move (${first.san}, of ${d.pieceMoves}); ask without naming it`);
      else if (d.found !== undefined && d.found >= NATURAL) warn(`Maia plays ${first.san} ${pct(d.found)} here unprompted: a player finds it anyway; a card should be a move one could miss`);
      return d.found;
    };
    for (const note of p.notes) {
      if (note.kind === 'illegal') err(`illegal move ${note.san} after "${note.path.join(' ')}" (cut)`);
      if (note.kind === 'long-comment') err(`a comment of ${note.length} characters; Lichess keeps ${LICHESS_COMMENT_LIMIT}`);
    }
    const kind = header(ch, 'IdeaKind');
    // A tactical motif is a rule card of its own kind (§5.248): its pattern in IdeaRule, its positions as lines.
    const isRule = kind === 'rule' || kind === 'motif';
    const side = header(ch, 'Orientation') as Color | undefined;
    if (!header(ch, 'ChapterName')) err('no ChapterName');
    if (side !== 'white' && side !== 'black') err('Orientation is not white or black');
    if (!kind || !(KINDS as readonly string[]).includes(kind)) err(`IdeaKind "${kind ?? ''}" is not one of ${KINDS.join(', ')}`);
    const isPool = kind === 'pool';
    // Neither an overview nor a rule's pool is a card: no question, no position of its own.
    const isCard = kind !== 'overview' && !isPool;
    if (isCard && !header(ch, 'IdeaQuestion')) err('no IdeaQuestion');
    if (isPool && header(ch, 'IdeaQuestion')) warn('a pool chapter asks no question of its own: each position it marks is asked "What do we play, and why?" after the move before it');
    // repworks makes no idea card of an overview chapter: only the rules of thumb are one.
    if (kind === 'overview' && (header(ch, 'IdeaQuestion') || ch.root.children.length)) warn('an overview chapter makes no card, yet this one asks a question or has moves: give it another kind');
    if (!header(ch, 'IdeaSource')) err('no IdeaSource');
    // The rule cards and the rules the other cards hang on (§5.246).
    const ruleText = header(ch, 'IdeaRule')?.trim();
    const ruleNo = header(ch, 'IdeaRuleNo')?.trim();
    if (isRule) {
      if (!ruleText) err('a rule card states its rule in IdeaRule');
      else if (ruleText.length > 200) warn(`its rule is ${ruleText.length} characters: a rule is short (about 100), one condition a player can see on the board; the sub-cases go on the cards`);
      if (!ruleNo) err('a rule card has its number in IdeaRuleNo, by which the cards that apply or break it name it');
      else if (rules.has(ruleNo)) err(`two rule cards numbered ${ruleNo} (the other is ${rules.get(ruleNo)!.label})`);
    } else if (isPool) {
      if (ruleText) warn('IdeaRule on a pool chapter: the rule is stated on its rule card; the pool names it by IdeaRuleNo');
      if (!ruleNo) err('a pool chapter names its rule card by IdeaRuleNo');
    } else if (ruleText) warn('IdeaRule on a card that is no rule card: only a rule card states a rule; this card names the one it hangs on by IdeaRuleNo');
    if (kind === 'overview') overviews.push(label);
    if (isCard && !ch.root.comments.join('').trim()) err('no explanation (a comment before the first move)');
    const again = parseGames(writeChapter(ch), () => 'x')[0];
    if (!again?.ok || writeChapter(again.chapter) !== writeChapter(ch)) err('does not come back unchanged from the site’s writer');
    const start = startPosition(ch);
    if (!start) {
      err('the start position is not legal');
      continue;
    }
    // The explanation's lines (§5.12), from the card's position or from move 1, must play; a rule card's show where it holds and gives way.
    const explained = explanationLines(ch, start);
    for (const l of explained) if (!l.ok) err(`the explanation's line ${l.text} ${l.problem}`);
    if (isRule) {
      if (!explained.some((l) => l.ok)) err('a rule card shows, as lines in its explanation (from move 1, or from its position), the positions of the repertoire where its rule holds and where it gives way: it has none');
      const repHere = o.rep && o.rep.side === side ? o.rep : undefined;
      if (repHere) for (const l of explained) {
        const off = l.ok ? offRepertoire(repHere, l.text, l.keys) : undefined;
        if (off) err(`the rule's line ${off}: a rule shows the repertoire's own positions`);
      }
      if (ruleNo && !rules.has(ruleNo)) rules.set(ruleNo, { label, lines: explained.filter((l) => l.ok) });
    }
    if (isPool) {
      const asked = await poolProblems(ch, start, side, o.rep && o.rep.side === side ? o.rep : undefined, err, warn);
      if (ruleNo) pools.push({ label, no: ruleNo, keys: asked });
    }
    // The rules of thumb make no card: several may stand at the opening's start.
    if (isCard) {
      const key = positionKeyOf(start);
      if (!isRule) {
        if (ruleNo) hanging.push({ label, no: ruleNo, key });
        else unnumbered.push(label);
      }
      const twin = starts.get(key);
      if (twin) warn(`starts at the same position as ${twin}: merge them (one card, both side lines)`);
      else starts.set(key, label);
      if (o.rep?.positions.has(key)) onRepertoire++;
      cards++;
      const at = o.rep && o.rep.side === side ? o.rep.positions.get(key) : undefined;
      if (isRule && side && start.turn !== side) err('a rule card asks our move where the rule decides: here the other side is to move');
      if (isRule && o.rep && o.rep.side === side && !(at?.ours && at.moves.length)) err('a rule card stands at a position of the repertoire where we are to move and the rule decides: this one is not in the repertoire');
      if (side && start.turn === side) {
        const found = await decision(start);
        if (at && !o.noFloor && !aboveFloor(at.reach, found, o.rare)) warn(`the card's position is reached in ${(at.reach * 100).toFixed(1)}% of games${found === undefined ? '' : `, and Maia finds the answer ${Math.round(found * 100)}% of the time`}: under the floor (${o.rare !== undefined ? `${(o.rare * 100).toFixed(1)}%` : `${RELEVANT * 100}%, or ${FLOOR * 100}% where Maia misses it`}), too rare to drill; a rule card's line or a side line can carry it`);
        const next = new Map<string, string>();
        const later = new Map<string, string>();
        const first = ch.root.children[0];
        if (first && !glyphs(first).includes('?')) {
          if (o.rep?.side === side) for (const n of nextDecisions(o.rep, key, first.san)) next.set(n.key, n.sans.join(' '));
          const pos = start.clone();
          const sans: string[] = [];
          for (let node: MoveNode | undefined = first; node; node = node.children[0]) {
            const m = parseSan(pos, node.san);
            if (!m) break;
            pos.play(m);
            sans.push(node.san);
            if (pos.turn === side) (sans.length === 2 ? next : later).set(positionKeyOf(pos), sans.join(' '));
          }
        }
        lines.push({ label, key, next, later });
      } else if (o.rep?.positions.get(key) && !o.noFloor && !aboveFloor(o.rep.positions.get(key)!.reach, undefined, o.rare)) warn(`the card's position is reached in ${(o.rep.positions.get(key)!.reach * 100).toFixed(1)}% of games: under the floor, too rare to drill`);
    }
    const rep = o.rep && o.rep.side === side ? o.rep : undefined;
    for (const t of arrowProblems(start, ch.root.shapes)) warn(`at the start: ${t}`);
    if (isCard && !ch.root.shapes.length) warn('no arrow or circle at the start');
    const walk = async (pos: Position, children: readonly MoveNode[], line: string[], main: boolean) => {
      const ours = repertoireMoves(rep, pos);
      for (const [k, node] of children.entries()) {
        const move = parseSan(pos, node.san);
        if (!move) continue;
        const next = pos.clone();
        next.play(move);
        const here = [...line, node.san];
        for (const t of arrowProblems(next, node.shapes)) warn(`after ${here.join(' ')}: ${t}`);
        const mark = glyphs(node);
        const where = `${here.join(' ')}${mark}${k > 0 ? ' (side line)' : ''}`;
        // The card's answers: its first move, unless marked ?, and any first move marked ! beside it.
        const answer = !line.length && (k === 0 ? !mark.includes('?') : mark.includes('!') && !mark.includes('?'));
        const inRepertoire = ours && isNormal(move) ? ours.has(standardUci(pos, move)) : false;
        const theirs = ours ? [...ours.values()].join(' or ') : '';
        if (ours && side && pos.turn === side) {
          if (inRepertoire && mark.includes('?')) err(`${where} is the repertoire's move, marked ${mark}: the deck teaches the repertoire, never calls its move a mistake`);
          else if (!inRepertoire && answer) err(`${where} answers the card, but the repertoire plays ${theirs} here: the answer is the repertoire's move`);
          else if (!inRepertoire && main && k === 0) err(`the main line leaves the repertoire at ${where}: it plays ${theirs} here`);
        }
        if (o.engine && side) {
          const [g] = await gradeMoves(o.engine, pos, [node.san], o.depth);
          if (g) {
            const detail = `${g.band}, gives up ${g.loss.toFixed(1)}% (${scoreText({ cp: g.cp })} against ${g.bestSan} ${scoreText({ cp: g.bestCp })}, mover's view)`;
            o.log?.(`  ${label}: ${where}: ${detail}${inRepertoire ? ' (the repertoire’s move)' : ''}`);
            if (ours && pos.turn === side && !inRepertoire && !mark.includes('?')) {
              // Another square shown beside the repertoire's move is fine (why not there?), a better one is not.
              const [r] = await gradeMoves(o.engine, pos, [ours.values().next().value!], o.depth);
              if (r && STORM_ORDER.indexOf(g.band) < STORM_ORDER.indexOf(r.band)) warn(`${where} grades ${g.band}, better than the repertoire's ${r.san} (${r.band}): the deck teaches the repertoire's move and offers no better one; leave it out`);
            }
            if (pos.turn === side && !inRepertoire) {
              if (!ours && !line.length && k === 0 && g.band !== 'great') warn(`the card's move ${where} is ${detail}: beyond the repertoire, its answer should be the best move or as good`);
              if (mark.includes('!') && !mark.includes('?') && g.band !== 'great') err(`${where} is marked ${mark} but is ${detail}`);
              else if (mark.includes('??') && g.band !== 'blunder') err(`${where} is marked ?? but is ${detail}`);
              else if (mark === '?' && g.band !== 'bad' && g.band !== 'blunder') err(`${where} is marked ? but is ${detail}`);
              else if (mark === '?!' && (g.band === 'great' || g.band === 'good')) warn(`${where} is marked ?! but is ${detail}`);
              else if (!mark.includes('?') && (g.band === 'bad' || g.band === 'blunder')) err(`${where} is not a good move for the deck's side: ${detail}`);
            } else if (pos.turn !== side && g.band === 'blunder' && !mark.includes('?')) {
              warn(`the opponent's ${where} is a blunder (${detail}); mark it ? if the line shows a trap, or give a better reply`);
            }
          }
        }
        await walk(next, node.children, here, main && k === 0);
      }
    };
    await walk(start, ch.root.children, [], true);
  }
  for (const b of lines) {
    for (const a of lines) {
      if (a === b) continue;
      const soon = a.next.get(b.key);
      const far = a.later.get(b.key);
      if (soon) findings.push({ chapter: b.label, level: 'error', text: `its position comes right after ${a.label}'s answer, in the same line (${soon}): one card, not two; keep the one worth more, and let its explanation and main line say the other move` });
      else if (far) findings.push({ chapter: b.label, level: 'warning', text: `its position is on ${a.label}'s main line (${far}): that card plays its answer already; one card, its explanation saying both, unless the opponent's moves on the way are real choices` });
    }
  }
  // The rules and the cards that hang on them (§5.246).
  const deckWide = (level: Finding['level'], t: string, chapter = 'the deck') => findings.push({ chapter, level, text: t });
  if (rules.size) {
    for (const h of hanging) {
      const r = rules.get(h.no);
      if (!r) deckWide('error', `it names rule ${h.no} (IdeaRuleNo), and no rule card has that number`, h.label);
      else if (!r.lines.some((l) => l.keys.includes(h.key)) && !pools.some((q) => q.no === h.no && q.keys.includes(h.key))) deckWide('warning', `its position is on none of rule ${h.no}'s lines: the rule card shows, as a line, each position where it holds and gives way (${r.label})`, h.label);
    }
    for (const u of unnumbered) deckWide('warning', 'names no rule (IdeaRuleNo): every card applies or breaks one of the rules', u);
    for (const v of overviews) deckWide('warning', 'an overview chapter in a deck of rule cards: the rules are cards now, and an overview only says them again; leave it out', v);
  }
  for (const q of pools) if (!rules.has(q.no)) deckWide('error', `a pool of rule ${q.no} (IdeaRuleNo), and no rule card has that number`, q.label);
  // The size: set by coverage; `cards` and `maxCards` only where they are given (the owner's word for one deck).
  if (o.maxCards !== undefined && cards > o.maxCards) deckWide('error', `${cards} cards, more than the ${o.maxCards} set for this deck (--max-cards)`);
  else if (o.cards !== undefined && cards > o.cards) deckWide('warning', `${cards} cards, more than the ${o.cards} asked for (--cards)`);
  let coverage: Coverage | undefined;
  if (o.rep && o.policy) {
    const covered = new Set<string>();
    for (const l of lines) {
      covered.add(l.key);
      for (const k of [...l.next.keys(), ...l.later.keys()]) covered.add(k);
    }
    for (const r of rules.values()) for (const l of r.lines) for (const k of l.keys) covered.add(k);
    for (const q of pools) for (const k of q.keys) covered.add(k);
    const ds = await decisions(o.rep, { policy: o.policy, depth: o.depth, minReach: Math.min(FLOOR, o.rare ?? FLOOR) });
    const relevant = ds.filter((d) => isRelevant(d, o.rare));
    // A decision right after a covered one, in the same line, rides on its card (one card per stretch of a line).
    for (const d of relevant) if (covered.has(d.key)) for (const nx of nextDecisions(o.rep, d.key)) covered.add(nx.key);
    const open: typeof relevant = [];
    let forced = 0;
    for (const d of relevant) {
      if (covered.has(d.key)) continue;
      // Forced (one sensible move that Maia finds half the time or more) is a clause of a rule, not a card: asked of the engine only
      // here, and only in a deck of rule cards (an older deck's coverage is only counted: no searches spent on it).
      if (o.engine && rules.size && d.found >= MISSED) {
        const c = await cardDecision(positionOf(d.fen), d.ours, { engine: o.engine, depth: o.depth });
        if (c.sensible && c.sensible.length <= 1) {
          forced++;
          continue;
        }
      }
      open.push(d);
    }
    coverage = { relevant: relevant.length - forced, uncovered: open.map((d) => ({ path: d.path, reach: d.reach, found: d.found, ours: d.ours })), ...(o.rare !== undefined ? { rare: o.rare } : {}) };
    if (rules.size) for (const u of coverage.uncovered) deckWide('warning', `a relevant decision with no card: ${u.path} (reach ${(u.reach * 100).toFixed(1)}%, Maia finds ${u.ours.join('/')} ${Math.round(u.found * 100)}%): a card for it, or a rule card's line through it`);
  }
  return { findings, chapters: parsed.length, onRepertoire, cards, rules: rules.size, ...(coverage ? { coverage } : {}) };
}
