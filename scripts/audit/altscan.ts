// Where an alternative line would fit (PLAN.md §5.284; the owner, 2026-12-13: "I think we should scan for positions where it
// makes sense to add alternative lines", and "The alternative lines don't have to reach an exact transposition - but the
// alternative moves should follow the same plans"; rules.md, "Alternative lines"). A report that writes nothing to the study:
//
// - Positions of ours on the drilled lines from move N (`fromMove`, 7: middlegame plan positions, not early decisions),
//   reached 1 in 5,000 or more, where another move of ours is about as good as ours: Stockfish (the fixed-node screen
//   engine) within `sfGap` (0.15) and Practical (the study's own settings) within `practicalGap` (2 points). A move he played
//   there in training (his misses) is weighed whatever Stockfish's order, and marked HIS MISS.
// - The same-plan test: our next three moves in each branch, the main line's from the chapter and the alternative's after
//   the chapter's own replies where they are legal (else ChessDB's best, else Stockfish's), our own moves the chapter's where
//   the branch reaches a position of the chapter, else ChessDB's best, else Stockfish's. Each move read as its piece and
//   destination square (a pawn move as its file and rank); SAME PLAN where two of the three are shared or the branches
//   transpose, OTHER PLAN otherwise.
// - Black's likely replies after the alternative (10%+ by the explorer, or reached 1 in 5,000, and Stockfish's own reply):
//   each with Stockfish after our best answer, against the same reply after the main move where it is legal there, else the
//   main move's own value. ONLY AGAINST ONE ORDER where one costs us `cost` (0.30) or more (rule 14: g4 first allows ...Qd6
//   and a forced queen trade).
// - A verdict: PROPOSE (with the line as it would be added), NO: NOT EQUAL, NO: OTHER PLAN, NO: ONLY AGAINST ONE ORDER.
//
// Pure: the chapter and the ports (engines, explorer, Practical, his misses) in, the findings out.
import type { Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { makeSan, parseSan } from 'chessops/san';
import { makeSquare } from 'chessops/util';
import { positionKeyOf, type PositionKey } from '../../src/core/chess/positionKey.ts';
import type { Chapter } from '../../src/core/study/model.ts';
import { startPosition } from '../../src/core/study/tree.ts';
import { lineOf, sideOf, visits, type TreeNode } from './study.ts';
import { CONFLICT_DEFAULTS, conflictOf, enginesGap, RISK_DEFAULTS, refutedBy } from './risk.ts';

export interface AltSettings {
  /** The first move number looked at (`audit.json`'s `alternatives.fromMove`). */
  fromMove: number;
  /** Practical: the alternative within this many points of ours (`alternatives.practicalGap`). */
  practicalGap: number;
  /** Stockfish: within this many pawns of ours (`alternatives.sfGap`). */
  sfGap: number;
  /** Positions reached 1 in this many games or more; a reply likely from the same bar. */
  oneIn: number;
  /** A reply is likely from this share at its position. */
  share: number;
  /** A reply after the alternative costing us this many pawns more than after the main move: ONLY AGAINST ONE ORDER. */
  cost: number;
  /** Stockfish's lines at a position of ours (the candidates). */
  lines: number;
  /** The refutation rule's numbers (audit.json's grow.risk refuteGap, refuteAt; his rule of 2026-12-16). */
  refuteGap: number;
  refuteAt: number;
  /** The exchange rate's numbers (audit.json's grow.conflict; his rule of 2026-12-16). */
  conflict?: { rate?: number; flag?: number };
  /** His ChessDB tie-break's bars (audit.json's grow.cdbTie; 2026-12-21). */
  cdbTie?: { gap?: number; gapBad?: number };
}

export const ALT_DEFAULTS: AltSettings = { fromMove: 7, practicalGap: 2, sfGap: 0.15, oneIn: 5000, share: 0.1, cost: 0.3, lines: 4, refuteGap: RISK_DEFAULTS.refuteGap, refuteAt: RISK_DEFAULTS.refuteAt };

export type AltVerdict = 'PROPOSE' | 'NO: NOT EQUAL' | 'NO: OTHER PLAN' | 'NO: ONLY AGAINST ONE ORDER' | 'NO: REFUTED';

export interface PracticalAsk {
  /** The moves to the position from move 1, as practical.ts's `--positions` takes them. */
  moves: string;
  fen: string;
  candidates: string[];
}

export interface AltPorts {
  /** Stockfish at a fixed node count: its best lines' first moves, best first, in centipawns for the side to move; `moves` searches only those. */
  sf(pos: Position, o?: { lines?: number; moves?: readonly string[] }): Promise<{ san: string; cp: number }[]>;
  /** Practical (0 to 100) for each candidate, keyed by the position's fenKey, then the SAN; undefined where it gives no value. */
  practical(asks: readonly PracticalAsk[]): Promise<Map<string, Map<string, number | undefined>>>;
  /** ChessDB's best move at a position (SAN), undefined when it has none. */
  chessdbBest(pos: Position): Promise<string | undefined>;
  /** ChessDB's moves at a position with their scores, centipawns for the side to move, best first (the refutation rule); undefined when it has none. */
  chessdbScores?(pos: Position): Promise<{ san: string; cp: number }[] | undefined>;
  /** The explorer's replies at a position: each with its share (0 to 1) and games; undefined when not known. */
  replies(pos: Position): Promise<{ san: string; share: number; games: number }[] | undefined>;
  /** The reach (0 to 1, every move order) of the position where the move at `path` (to and with our move) is played. */
  reach(path: readonly string[]): number | undefined;
  /** The moves he played in training in place of ours at a position of ours, with how often. */
  missed(pos: Position): readonly { san: string; n: number }[];
  /** The fenKey of a position, as the Practical answers are keyed. */
  fenKey(fen: string): string;
}

export interface PlanMove {
  san: string;
  /** Piece and destination: "Nf3", "Ph4", "O-O". */
  key: string;
  /** The chapter's move, the main branch's reply played on the alternative's, the engines' past the chapter, the alternative itself. */
  from: 'chapter' | 'reply' | 'chessdb' | 'stockfish' | 'candidate';
}

export interface PlanTest {
  /** Every ply of each branch from the position, ours and the replies. */
  mainPlies: PlanMove[];
  altPlies: PlanMove[];
  /** Our three moves in each. */
  main: PlanMove[];
  alt: PlanMove[];
  /** The keys of ours both share. */
  shared: string[];
  /** Where the alternative's branch meets the main branch: the ply of each (0-based) and the main line there from move 1. */
  transposes?: { altPly: number; mainPly: number; line: string };
  same: boolean;
}

export interface ReplyCheck {
  san: string;
  /** Its share after the alternative (NaN when only Stockfish names it). */
  share: number;
  games: number;
  from: 'explorer' | 'stockfish';
  /** Our best answer and our value after it, in pawns. */
  answer?: string;
  value?: number;
  /** The same against the main move: the same reply where it is legal there, else the main move's own value. */
  against?: { value: number; how: 'same reply' | 'main move'; answer?: string };
  /** `against.value − value`: what the alternative's order costs us against this reply. */
  cost?: number;
  only: boolean;
}

export interface AltCandidate {
  /** The path to and with our move (the main move) in the chapter. */
  path: string[];
  /** The moves before our move, from move 1. */
  line: string;
  /** The line to and with the main move, from move 1. */
  mainLine: string;
  /** "8. Nf3" and "8. h4". */
  mainLabel: string;
  altLabel: string;
  main: string;
  alt: string;
  reach: number;
  /** In pawns, ours. */
  sf: { main: number; alt: number };
  practical: { main?: number; alt?: number };
  hisMiss?: number;
  /** REFUTED (his rule of 2026-12-16), in words: the main move, the alternative. */
  refuted?: { main?: string; alt?: string };
  /** CONFLICT (his rule of 2026-12-16, about 14:30 UTC): the engines' best 4+ win points better than the main move, in words. */
  conflict?: string;
  /**
   * CDB TIE (his rule of 2026-12-21; grow.ts `cdbTieOf`): ChessDB has the alternative ahead of the main move by the tie-break's
   * bar while Practical has them within 3: by his rule it would be the main move, not an alternative; in words.
   */
  cdbTie?: string;
  plan?: PlanTest;
  replies?: ReplyCheck[];
  verdict: AltVerdict;
  why: string;
  /** For PROPOSE: the moves as they would be added, from the position, and the line from move 1. */
  proposed?: { sans: string[]; line: string; transposesTo?: string };
}

export interface AltScan {
  settings: AltSettings;
  /** Positions of ours looked at (from move N, reached at the bar). */
  looked: number;
  early: number;
  rare: number;
  unknown: number;
  candidates: AltCandidate[];
}

const bare = (s: string) => s.replace(/[+#!?]/g, '');
const label = (pos: Position, san: string) => `${pos.fullmoves}${pos.turn === 'white' ? '.' : '...'} ${san}`;
const pawns = (cp: number) => `${cp >= 0 ? '+' : ''}${(cp / 100).toFixed(2)}`;
const ROLE: Record<string, string> = { pawn: 'P', knight: 'N', bishop: 'B', rook: 'R', queen: 'Q', king: 'K' };

/** A move as its piece and destination square (a pawn move as its file and rank); castling as itself. */
export function planKey(pos: Position, san: string): string {
  const b = bare(san);
  if (b.startsWith('O-O')) return b;
  const m = parseSan(pos, b);
  if (!m || !('from' in m)) return b;
  const role = pos.board.getRole(m.from);
  return `${ROLE[role ?? 'pawn']}${makeSquare(m.to)}`;
}

function play(pos: Position, san: string): Position | undefined {
  const m = parseSan(pos, san);
  if (!m) return undefined;
  const after = pos.clone();
  after.play(m);
  return after;
}

/** The chapter's positions with the node at each (the first visit), the start's at the root. */
function positionsOf(chapter: Chapter): Map<PositionKey, TreeNode> {
  const out = new Map<PositionKey, TreeNode>();
  const start = startPosition(chapter);
  if (start) out.set(positionKeyOf(start), chapter.root);
  for (const v of visits(chapter)) {
    const k = positionKeyOf(v.after);
    const had = out.get(k);
    if (!had || (!had.children.length && v.node.children.length)) out.set(k, v.node);
  }
  return out;
}

async function bestFor(pos: Position, ports: AltPorts): Promise<{ san: string; from: 'chessdb' | 'stockfish' } | undefined> {
  const db = await ports.chessdbBest(pos);
  if (db && parseSan(pos, db)) return { san: makeSan(pos, parseSan(pos, db)!), from: 'chessdb' };
  const sf = (await ports.sf(pos, { lines: 1 }))[0];
  return sf ? { san: sf.san, from: 'stockfish' } : undefined;
}

/**
 * The same-plan test at a position of ours (§5.284): the main branch by the chapter (past its end, or into a "transposes to"
 * note, by the chapter's position there, else the engines), the alternative's after the chapter's replies where legal.
 */
export async function planTest(chapter: Chapter, at: { pos: Position; node: TreeNode; main: string; alt: string }, ports: AltPorts): Promise<PlanTest> {
  const places = positionsOf(chapter);
  // A line's end (a "transposes to" note, or the chapter's last move) goes on where the chapter has the position.
  const nodeAt = (pos: Position, node: TreeNode | undefined) => (node?.children.length ? node : (places.get(positionKeyOf(pos)) ?? node));
  const walk = async (first: string, theirs?: readonly PlanMove[]) => {
    const plies: PlanMove[] = [];
    const keys: PositionKey[] = [];
    const wanted = (theirs ?? []).filter((_, i) => i % 2 === 1);
    let pos = at.pos;
    let node: TreeNode | undefined = at.node;
    let ours = 0;
    for (let ply = 0; ply < 5; ply++) {
      const here = nodeAt(pos, node);
      const want = ply % 2 === 1 ? wanted[(ply - 1) / 2]?.san : undefined;
      let move: PlanMove | undefined;
      if (ply === 0) move = { san: first, key: planKey(pos, first), from: theirs ? 'candidate' : 'chapter' };
      else if (here?.children[0]) move = { san: here.children[0].san, key: planKey(pos, here.children[0].san), from: 'chapter' };
      else if (want && parseSan(pos, want)) move = { san: makeSan(pos, parseSan(pos, want)!), key: planKey(pos, want), from: 'reply' };
      else {
        const b = await bestFor(pos, ports);
        if (b) move = { san: b.san, key: planKey(pos, b.san), from: b.from };
      }
      if (!move) break;
      const after = play(pos, move.san);
      if (!after) break;
      const san = move.san;
      plies.push(move);
      node = here?.children.find((c) => bare(c.san) === bare(san));
      pos = after;
      keys.push(positionKeyOf(pos));
      if (ply % 2 === 0 && ++ours === 3) break;
    }
    return { plies, keys };
  };
  const m = await walk(at.main);
  // On the alternative's branch, Black's reply is the chapter's at a position of the chapter (it has transposed), else the
  // main branch's reply where it is legal.
  const a = await walk(at.alt, m.plies);
  const main = m.plies.filter((_, i) => i % 2 === 0);
  const alt = a.plies.filter((_, i) => i % 2 === 0);
  const altKeys = new Set(alt.map((x) => x.key));
  const shared = [...new Set(main.map((x) => x.key))].filter((k) => altKeys.has(k));
  let transposes: PlanTest['transposes'];
  for (let i = 0; i < a.keys.length && !transposes; i++) {
    const j = m.keys.indexOf(a.keys[i]!);
    if (j >= 0) transposes = { altPly: i, mainPly: j, line: lineOf(chapter, [...pathOf(chapter, at.node), ...m.plies.slice(0, j + 1).map((x) => x.san)]) };
  }
  return { mainPlies: m.plies, altPlies: a.plies, main, alt, shared, ...(transposes ? { transposes } : {}), same: transposes !== undefined || shared.length >= 2 };
}

const pathMemo = new WeakMap<TreeNode, string[]>();
/** The moves from the chapter's start to a node. */
function pathOf(chapter: Chapter, node: TreeNode): string[] {
  if (node === chapter.root) return [];
  const had = pathMemo.get(node);
  if (had) return had;
  for (const v of visits(chapter)) pathMemo.set(v.node, v.path);
  return pathMemo.get(node) ?? [];
}

/** Black's likely replies after the alternative, each against the main move (§5.284, rule 14). */
export async function replyChecks(at: { pos: Position; main: string; alt: string; reach: number }, ports: AltPorts, s: AltSettings): Promise<ReplyCheck[]> {
  const afterAlt = play(at.pos, at.alt);
  const afterMain = play(at.pos, at.main);
  if (!afterAlt || !afterMain) return [];
  const known = (await ports.replies(afterAlt)) ?? [];
  const likely: { san: string; share: number; games: number; from: 'explorer' | 'stockfish' }[] = known.filter((r) => r.share >= s.share || at.reach * r.share >= 1 / s.oneIn).map((r) => ({ ...r, from: 'explorer' as const }));
  const own = (await ports.sf(afterAlt, { lines: 1 }))[0];
  if (own && !likely.some((r) => bare(r.san) === bare(own.san))) likely.push({ san: own.san, share: known.find((r) => bare(r.san) === bare(own.san))?.share ?? Number.NaN, games: known.find((r) => bare(r.san) === bare(own.san))?.games ?? 0, from: 'stockfish' });
  const mainOwn = (await ports.sf(afterMain, { lines: 1 }))[0];
  const mainValue = mainOwn ? -mainOwn.cp : undefined;
  const out: ReplyCheck[] = [];
  for (const r of likely) {
    const pa = play(afterAlt, r.san);
    if (!pa) continue;
    const best = (await ports.sf(pa, { lines: 1 }))[0];
    const pm = play(afterMain, r.san);
    const same = pm ? (await ports.sf(pm, { lines: 1 }))[0] : undefined;
    const against = same ? { value: same.cp, how: 'same reply' as const, answer: same.san } : mainValue !== undefined ? { value: mainValue, how: 'main move' as const } : undefined;
    const cost = best && against ? against.value - best.cp : undefined;
    out.push({ san: r.san, share: r.share, games: r.games, from: r.from, ...(best ? { answer: best.san, value: best.cp } : {}), ...(against ? { against } : {}), ...(cost !== undefined ? { cost } : {}), only: cost !== undefined && cost >= s.cost * 100 });
  }
  return out;
}

/** The scan over a chapter's drilled positions of ours at or below `prefix`. */
export async function scanAlternatives(chapter: Chapter, prefix: readonly string[], ports: AltPorts, settings: Partial<AltSettings> = {}): Promise<AltScan> {
  const s: AltSettings = { ...ALT_DEFAULTS, ...settings };
  const side = sideOf(chapter);
  const seen = new Set<PositionKey>();
  const spots: { path: string[]; pos: Position; node: TreeNode; main: string; own: string[]; reach: number }[] = [];
  let early = 0;
  let rare = 0;
  let unknown = 0;
  for (const v of visits(chapter)) {
    if (!v.ours || v.parent.children[0] !== v.node || v.path.length <= prefix.length || !prefix.every((x, i) => v.path[i] === x)) continue;
    if (v.before.turn !== side) continue;
    const k = positionKeyOf(v.before);
    if (seen.has(k)) continue;
    seen.add(k);
    if (v.before.fullmoves < s.fromMove) {
      early++;
      continue;
    }
    const reach = ports.reach(v.path);
    if (reach === undefined || Number.isNaN(reach)) {
      unknown++;
      continue;
    }
    if (reach < 1 / s.oneIn) {
      rare++;
      continue;
    }
    spots.push({ path: v.path, pos: v.before, node: v.parent, main: v.node.san, own: v.parent.children.map((c) => bare(c.san)), reach });
  }
  // 1. Stockfish: the moves within the gap of ours, and the moves he played in training whatever their place.
  const first = await Promise.all(
    spots.map(async (sp) => {
      const top = await ports.sf(sp.pos, { lines: s.lines });
      let main = top.find((t) => bare(t.san) === bare(sp.main))?.cp;
      if (main === undefined) main = (await ports.sf(sp.pos, { moves: [sp.main] }))[0]?.cp;
      const misses = new Map(ports.missed(sp.pos).filter((m) => parseSan(sp.pos, m.san)).map((m) => [bare(m.san), m.n]));
      const cands: { san: string; cp: number; miss?: number }[] = [];
      for (const t of top) if (!sp.own.includes(bare(t.san)) && main !== undefined && Math.abs(t.cp - main) <= s.sfGap * 100) cands.push({ san: t.san, cp: t.cp });
      for (const [san, n] of misses) {
        if (sp.own.includes(san)) continue;
        const had = cands.find((c) => bare(c.san) === san);
        if (had) {
          had.miss = n;
          continue;
        }
        const cp = top.find((t) => bare(t.san) === san)?.cp ?? (await ports.sf(sp.pos, { moves: [makeSan(sp.pos, parseSan(sp.pos, san)!)] }))[0]?.cp;
        if (cp !== undefined) cands.push({ san: makeSan(sp.pos, parseSan(sp.pos, san)!), cp, miss: n });
      }
      // The refutation rule (his rule of 2026-12-16): Stockfish's lines and ChessDB's scores at the position.
      const cdb = ports.chessdbScores ? await ports.chessdbScores(sp.pos) : undefined;
      return { sp, main, cands, top, cdb };
    }),
  );
  // CONFLICT (his rule of 2026-12-16, about 14:30 UTC): the engines' best (ChessDB's, Stockfish's) against the main move, in
  // win points, set against Practical's lead where Practical valued both (a candidate); else his to weigh.
  const conflictOfMain = (f: (typeof first)[number], pr: Map<string, number | undefined> | undefined): string | undefined => {
    const out: string[] = [];
    for (const x of [...new Set([f.cdb?.[0]?.san, f.top[0]?.san].filter((v): v is string => v !== undefined && bare(v) !== bare(f.sp.main)))]) {
      const cm = f.cdb?.find((m) => bare(m.san) === bare(f.sp.main));
      const cx = f.cdb?.find((m) => bare(m.san) === bare(x));
      const sx = f.top.find((t) => bare(t.san) === bare(x))?.cp;
      const gap = enginesGap({ ...(cm && cx ? { cdb: { ours: cm.cp, best: cx.cp, bestSan: x } } : {}), ...(f.main !== undefined && sx !== undefined ? { sf: { ours: f.main, best: sx, bestSan: x } } : {}) });
      if (!gap) continue;
      const a = pr?.get(f.sp.main);
      const b = pr?.get(x);
      const dec = conflictOf(gap.points, a !== undefined && b !== undefined ? a - b : undefined, { ...CONFLICT_DEFAULTS, ...(s.conflict ?? {}) });
      if (dec.flag) out.push(`${dec.take ? 'the engines\' move to take: ' : ''}${x} ${gap.points.toFixed(1)} win points better than ${f.sp.main} (${gap.text}); Practical ${a !== undefined && b !== undefined ? `${(a - b).toFixed(1)} for ${f.sp.main}` : `has no value for ${x}: his to weigh`}`);
    }
    return out.length ? out.join('; ') : undefined;
  };
  const refutedOf = (f: (typeof first)[number], san: string, cp: number | undefined): string | undefined => {
    const c = f.cdb?.find((x) => bare(x.san) === bare(san));
    const best = f.top[0];
    return refutedBy(san, {
      ...(c && f.cdb?.[0] ? { cdb: { ours: c.cp, best: f.cdb[0].cp, bestSan: f.cdb[0].san } } : {}),
      ...(cp !== undefined && best ? { sf: { ours: cp, best: Math.max(best.cp, cp), bestSan: best.san } } : {}),
    }, s.refuteGap, s.refuteAt);
  };
  // 2. Practical, one run for every position with a candidate.
  const asks: PracticalAsk[] = first.filter((f) => f.cands.length && f.main !== undefined).map((f) => ({ moves: lineOf(chapter, f.sp.path.slice(0, -1)), fen: makeFen(f.sp.pos.toSetup()), candidates: [f.sp.main, ...f.cands.map((c) => c.san)] }));
  const practical = asks.length ? await ports.practical(asks) : new Map<string, Map<string, number | undefined>>();
  const out: AltCandidate[] = [];
  for (const f of first) {
    if (f.main === undefined) continue;
    const pr = practical.get(ports.fenKey(makeFen(f.sp.pos.toSetup())));
    for (const c of f.cands) {
      const base = {
        path: f.sp.path,
        line: lineOf(chapter, f.sp.path.slice(0, -1)),
        mainLine: lineOf(chapter, f.sp.path),
        mainLabel: label(f.sp.pos, f.sp.main),
        altLabel: label(f.sp.pos, c.san),
        main: f.sp.main,
        alt: c.san,
        reach: f.sp.reach,
        sf: { main: f.main / 100, alt: c.cp / 100 },
        practical: { ...(pr?.get(f.sp.main) !== undefined ? { main: pr.get(f.sp.main)! } : {}), ...(pr?.get(c.san) !== undefined ? { alt: pr.get(c.san)! } : {}) },
        ...(c.miss ? { hisMiss: c.miss } : {}),
      };
      const mainRef = refutedOf(f, f.sp.main, f.main);
      const mainConflict = mainRef ? undefined : conflictOfMain(f, pr);
      if (mainConflict) Object.assign(base, { conflict: mainConflict });
      // His ChessDB tie-break (2026-12-21), the same bars as grow: the alternative ChessDB's better by 15 cp (10 where its
      // best is at 0.00 or under) within 3 at Practical, Stockfish not 0.30 against it.
      {
        const cm = f.cdb?.find((m) => bare(m.san) === bare(f.sp.main))?.cp;
        const cx = f.cdb?.find((m) => bare(m.san) === bare(c.san))?.cp;
        const a = pr?.get(f.sp.main);
        const b = pr?.get(c.san);
        const t = { gap: 15, gapBad: 10, ...(s.cdbTie ?? {}) };
        const bestCdb = f.cdb?.length ? Math.max(...f.cdb.map((m) => m.cp)) : undefined;
        const bar = bestCdb !== undefined && bestCdb <= 0 ? t.gapBad : t.gap;
        if (cm !== undefined && cx !== undefined && a !== undefined && b !== undefined && a - b < 3 && cx - cm >= bar && f.main - c.cp < 30) {
          Object.assign(base, { cdbTie: `ChessDB ${c.san} ${pawns(cx)} against ${f.sp.main} ${pawns(cm)} (${cx - cm} cp, the bar ${bar}), Practical ${a.toFixed(1)} against ${b.toFixed(1)}: by his tie-break (2026-12-21) ${base.altLabel} would be the main move` });
        }
      }
      const altRef = refutedOf(f, c.san, c.cp);
      if (mainRef || altRef) Object.assign(base, { refuted: { ...(mainRef ? { main: mainRef } : {}), ...(altRef ? { alt: altRef } : {}) } });
      if (altRef) {
        out.push({ ...base, verdict: 'NO: REFUTED', why: `${base.altLabel} is refuted (his rule of 2026-12-16): ${altRef}` });
        continue;
      }
      const sfGap = Math.abs(c.cp - f.main) / 100;
      if (sfGap > s.sfGap + 1e-9) {
        out.push({ ...base, verdict: 'NO: NOT EQUAL', why: `Stockfish ${pawns(f.main)} for ${base.mainLabel}, ${pawns(c.cp)} for ${base.altLabel}: ${sfGap.toFixed(2)} apart, over ${s.sfGap.toFixed(2)}` });
        continue;
      }
      if (base.practical.main === undefined || base.practical.alt === undefined) {
        out.push({ ...base, verdict: 'NO: NOT EQUAL', why: `Practical gave no value for ${[base.practical.main === undefined ? base.mainLabel : '', base.practical.alt === undefined ? base.altLabel : ''].filter(Boolean).join(' and ')}: not shown to be equal` });
        continue;
      }
      const pGap = Math.abs(base.practical.alt - base.practical.main);
      if (pGap > s.practicalGap + 1e-9) {
        out.push({ ...base, verdict: 'NO: NOT EQUAL', why: `Practical ${base.practical.main.toFixed(1)} for ${base.mainLabel}, ${base.practical.alt.toFixed(1)} for ${base.altLabel}: ${pGap.toFixed(1)} apart, over ${s.practicalGap}` });
        continue;
      }
      const plan = await planTest(chapter, { pos: f.sp.pos, node: f.sp.node, main: f.sp.main, alt: c.san }, ports);
      if (!plan.same) {
        out.push({ ...base, plan, verdict: 'NO: OTHER PLAN', why: `our next three moves share ${plan.shared.length} of 3 (${plan.shared.join(', ') || 'none'}), and the branches do not transpose` });
        continue;
      }
      const replies = await replyChecks({ pos: f.sp.pos, main: f.sp.main, alt: c.san, reach: f.sp.reach }, ports, s);
      const only = replies.filter((r) => r.only);
      if (only.length) {
        out.push({ ...base, plan, replies, verdict: 'NO: ONLY AGAINST ONE ORDER', why: only.map((r) => `${r.san} costs us ${((r.cost ?? 0) / 100).toFixed(2)} more after ${base.altLabel} than ${r.against?.how === 'same reply' ? `the same reply after ${base.mainLabel}` : `${base.mainLabel} against Black's best`}`).join('; ') });
        continue;
      }
      const altPath = plan.transposes ? plan.altPlies.slice(0, plan.transposes.altPly + 1) : plan.altPlies;
      const sans = altPath.map((x) => x.san);
      out.push({
        ...base,
        plan,
        replies,
        verdict: 'PROPOSE',
        why: `about as good (Stockfish ${sfGap.toFixed(2)} apart, Practical ${pGap.toFixed(1)}), the same plan, and no likely reply works only against it`,
        proposed: { sans, line: lineOf(chapter, [...f.sp.path.slice(0, -1), ...sans]), ...(plan.transposes ? { transposesTo: plan.transposes.line } : {}) },
      });
    }
  }
  const rank = (c: AltCandidate) => (c.hisMiss ? 0 : 2) + (c.verdict === 'PROPOSE' ? 0 : 1);
  out.sort((a, b) => rank(a) - rank(b) || b.reach - a.reach);
  return { settings: s, looked: spots.length, early, rare, unknown, candidates: out };
}

const oneInText = (reach: number) => (reach > 0 ? `1 in ${Math.round(1 / reach).toLocaleString('en')}` : 'never');
const plyText = (plies: readonly PlanMove[], start: Position) => {
  let pos = start;
  const words: string[] = [];
  for (const [i, m] of plies.entries()) {
    words.push(`${pos.turn === 'white' || i === 0 ? `${pos.fullmoves}${pos.turn === 'white' ? '.' : '...'} ` : ''}${m.san}${m.from === 'chessdb' || m.from === 'stockfish' ? `°` : ''}`);
    pos = play(pos, m.san) ?? pos;
  }
  return words.join(' ');
};

/** The report as text: a head with the settings and counts, then a block a candidate (his misses first, then PROPOSE). */
export function altScanText(scan: AltScan, chapter: Chapter, chapterLabel: string, positionAt: (path: readonly string[]) => Position): string {
  const s = scan.settings;
  const by = (v: AltVerdict) => scan.candidates.filter((c) => c.verdict === v).length;
  const out: string[] = [];
  out.push(
    `Alternatives (PLAN.md §5.283, §5.284) in ${chapterLabel}: positions of ours from move ${s.fromMove}, reached ${oneInText(1 / s.oneIn)} or more, where another move is about as good (Stockfish within ${s.sfGap.toFixed(2)}, Practical within ${s.practicalGap}); ${scan.looked} position(s) looked at (${scan.early} before move ${s.fromMove}, ${scan.rare} rarer, ${scan.unknown} of unknown reach, left out).`,
    `${scan.candidates.length} candidate(s): ${by('PROPOSE')} PROPOSE, ${by('NO: NOT EQUAL')} NO: NOT EQUAL, ${by('NO: OTHER PLAN')} NO: OTHER PLAN, ${by('NO: ONLY AGAINST ONE ORDER')} NO: ONLY AGAINST ONE ORDER, ${by('NO: REFUTED')} NO: REFUTED; ${scan.candidates.filter((c) => c.refuted?.main).length} with the main move REFUTED (both engines 0.50+ behind their best and at 0.00 or under); ${scan.candidates.filter((c) => c.hisMiss).length} HIS MISS (he played it in training). The same-plan test: our next three moves in each branch as piece and square, SAME PLAN at two of three or a transposition; ° marks a move past the chapter (ChessDB's best, else Stockfish's). A likely reply: ${100 * s.share}%+ or reached ${oneInText(1 / s.oneIn)}, and Stockfish's own; ONLY AGAINST ONE ORDER at ${s.cost.toFixed(2)}+ worse for us than after the main move. Nothing is added before his OK (rules.md, "Alternative lines").`,
  );
  for (const c of scan.candidates) {
    const pos = positionAt(c.path.slice(0, -1));
    out.push('');
    out.push(`${c.hisMiss ? 'HIS MISS · ' : ''}${c.verdict}  ${c.altLabel} beside ${c.mainLabel} at ${c.line || 'the start'} (reached ${oneInText(c.reach)})`);
    out.push(`    Stockfish ${pawns(c.sf.main * 100)} / ${pawns(c.sf.alt * 100)}; Practical ${c.practical.main?.toFixed(1) ?? '–'} / ${c.practical.alt?.toFixed(1) ?? '–'} (${c.mainLabel} / ${c.altLabel})`);
    if (c.hisMiss) out.push(`    his training: played ${c.altLabel} for ${c.mainLabel} ${c.hisMiss} time(s)`);
    if (c.refuted?.main) out.push(`    REFUTED: the main move ${c.mainLabel} (his rule of 2026-12-16): ${c.refuted.main}`);
    if (c.conflict) out.push(`    CONFLICT: the main move ${c.mainLabel} (his rule of 2026-12-16, a high item): ${c.conflict}`);
    if (c.cdbTie) out.push(`    CDB TIE (a high item): ${c.cdbTie}`);
    if (c.plan) {
      out.push(`    ${c.plan.same ? 'SAME PLAN' : 'OTHER PLAN'}: ${c.plan.shared.length} of 3 of our moves shared (${c.plan.shared.join(', ') || 'none'})${c.plan.transposes ? `; transposes to ${c.plan.transposes.line}` : ''}`);
      out.push(`      main: ${plyText(c.plan.mainPlies, pos)}`);
      out.push(`      alt:  ${plyText(c.plan.altPlies, pos)}`);
    }
    for (const r of c.replies ?? []) {
      const share = Number.isNaN(r.share) ? (r.from === 'stockfish' ? "Stockfish's reply" : '') : `${(100 * r.share).toFixed(0)}%${r.from === 'stockfish' ? ", Stockfish's reply" : ''}`;
      out.push(`    after ${c.altLabel} ${r.san} (${share}): ${r.answer ?? '–'} ${r.value !== undefined ? pawns(r.value) : '–'}; ${r.against ? (r.against.how === 'same reply' ? `after ${c.mainLabel} ${r.san} ${r.against.answer ?? ''} ${pawns(r.against.value)}` : `${c.mainLabel} against Black's best ${pawns(r.against.value)}`) : '–'}${r.cost !== undefined ? `: costs ${(r.cost / 100).toFixed(2)}` : ''}${r.only ? ' ONLY AGAINST ONE ORDER' : ''}`);
    }
    out.push(`    ${c.verdict === 'PROPOSE' ? 'why' : 'no'}: ${c.why}`);
    if (c.proposed) out.push(`    add: ${c.proposed.line}${c.proposed.transposesTo ? ` (transposes to ${c.proposed.transposesTo})` : ''}`);
  }
  return out.join('\n');
}

/** The proposals as notes in the shape `chapter-diff --review --notes` reads (§5.216): a question at the main move, his misses high. */
export function altScanNotes(scan: AltScan): { moves: string; text: string; priority: 'high' | 'medium' }[] {
  return scan.candidates
    .filter((c) => c.verdict === 'PROPOSE' && c.proposed)
    .map((c) => {
      const moves = c.mainLine;
      const plan = c.plan!;
      const replies = (c.replies ?? []).map((r) => `${r.san}${Number.isNaN(r.share) ? '' : ` ${(100 * r.share).toFixed(0)}%`} ${r.cost !== undefined ? `${(r.cost / 100).toFixed(2)}` : '–'}`).join(', ');
      const text = `Alternative proposed (PLAN.md §5.283): ${c.proposed!.line}${c.proposed!.transposesTo ? ` (transposes to ${c.proposed!.transposesTo})` : ''}, beside ${c.mainLabel}. Stockfish ${pawns(c.sf.main * 100)} / ${pawns(c.sf.alt * 100)}, Practical ${c.practical.main!.toFixed(1)} / ${c.practical.alt!.toFixed(1)}; the same plan (${plan.shared.join(', ') || 'a transposition'}${plan.transposes ? ', the branches transpose' : ''}); no likely reply works only against it (what each costs after ${c.altLabel}: ${replies || 'none known'}).${c.hisMiss ? ` You played ${c.altLabel} here in training ${c.hisMiss} time(s).` : ''} OK adds it as an alternative, trained as one review item with the main move.`;
      return { moves, text, priority: c.hisMiss ? ('high' as const) : ('medium' as const) };
    });
}
