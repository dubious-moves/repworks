// The risk of a move of ours (PLAN.md §5.289; the owner, 2026-12-15: "In most cases, I'd rather have a branch where all
// common moves are good for us (53-58%), than to have a branch with a mix of great and mediocre 65% & 47%~."; and on
// 2026-12-16, of his own example: "the trap is the most common continuation (40%) ... although the raw score of the other
// moves are lower - they might increase with depth. So I'd have to see the deep scores before making a final decision.
// And I'd have to know the worst-case line(s)."). Practical's value is an expectation over the replies: it cannot tell a
// move whose common replies all stay good from one with a common reply where we end under 50%. So a move is also read
// reply by reply, at two depths, neither of them the raw score of the games after one move:
//
// - **At the choice** (`riskOf` on a Practical report's replies, which costs no request more): each reply's share and
//   Practical's value after it, which is itself a search with our move chosen at every turn of ours to the report's
//   depth. A choice turns on it only at depth 7 (grow.ts).
// - **After preparation** (`prepared`): once the lines below are there (a grown tree, or the study), each reply's score is
//   backed up through them: after a reply we have a move for, the score of that move, which is in turn the mean of its
//   own replies' scores by their shares, down to the last move prepared, where Practical's value of it stands (it looks
//   its own depth further). A reply nothing is prepared for keeps the report's value. `worstLine` follows the common
//   reply where we score lowest, level by level: the worst-case line, with its numbers.
//
// The common replies: 10% of the replies or more, or 5%+ where the reply is still reached at the judge's lowest bar (met
// as often as a likely one deeper in the tree; under 5% the comment rules call a reply unlikely, and its value rests on
// too few games to carry a choice). The worst of them, the best, the spread, and how many are under 50%.
//
// The weakness is a common reply under 50% (`bad`): rules.md section 1, "one whose edge rests on a trap while another
// common reply is under 50%"; a trap carried by the most common reply is none in itself. `clearlySafer(a, b)`: b's worst
// common reply is under 50, and a's is `margin` (3) points or more above it. Three, because the audit reads a Practical
// difference under 3 as no difference everywhere else (the close-call margin), and a reply's value is that same measure
// one move on, on a share of the games: it cannot be read finer than the move's own. `trap` names an edge that rests on
// one reply (it carries more than half of the edge over 50% and is 10 or more above another common reply that is under
// 50): a description for the call, never a rule by itself.
// Pure: replies and prepared positions in, the measure out.

export interface RiskNumbers {
  /** A reply of this share or more is common. */
  share: number;
  /** A reply of this share or more is common where it is reached at the judge's lowest bar. */
  minShare: number;
  /** Points a worst common reply must be above another's to be clearly better. */
  margin: number;
  /** A common reply at this value or more is good (his "53-58%"): counted in the reports, no rule. */
  good: number;
  /** Under this a common reply is a weakness: what a clearly safer move is safer than, and what `compare` counts. */
  bad: number;
  /** Points the reply that carries the edge must be above the worst other common reply for the edge to be trap-driven. */
  spread: number;
  /** The part of the edge over 50% one reply must carry (more than this). */
  part: number;
  /**
   * REFUTED (the owner, 2026-12-16: "I don't think the risk is worth it when there are other decent alternatives"): a move
   * of ours both engines put `refuteGap` centipawns or more behind their best and at `refuteAt` or below (centipawns, our
   * side) is never chosen on Practical alone; a move the engines keep is taken where one is within `refuteWithin` points
   * of Practical's top.
   */
  refuteGap: number;
  refuteAt: number;
  refuteWithin: number;
}
/** An engine's read of our move at a position, centipawns from our side: ours, and its best with its move when known. */
export interface EngineRead {
  ours: number;
  best: number;
  bestSan?: string;
}

/**
 * REFUTED (the owner, 2026-12-16): both engines, or the one that has an eval where the other has none, put our move `gap`
 * centipawns or more behind their best and at `at` or under (our side). The words, or undefined: not refuted, or no eval.
 * grow.ts `refutation`, moves.ts `refutedAt`, `compare` and `alternatives` read the rule here.
 */
export function refutedBy(san: string, e: { cdb?: EngineRead; sf?: EngineRead }, gap = 50, at = 0): string | undefined {
  const says = (x: EngineRead) => x.best - x.ours >= gap && x.ours <= at;
  if (!e.cdb && !e.sf) return undefined;
  if ((e.cdb && !says(e.cdb)) || (e.sf && !says(e.sf))) return undefined;
  const p = (cp: number) => `${cp > 0 ? '+' : ''}${(cp / 100).toFixed(2)}`;
  const one = (name: string, x: EngineRead | undefined, none: string) => (x ? `${name} ${x === e.cdb ? `${san} ` : ''}${p(x.ours)} against its best${x.bestSan ? ` ${x.bestSan}` : ''} ${p(x.best)}` : none);
  return [one('ChessDB', e.cdb, 'ChessDB no eval'), one('Stockfish 19', e.sf, 'Stockfish not asked')].join(', ');
}

/**
 * CONFLICT (the owner, 2026-12-16, about 14:30 UTC: "the difference between 75% vs 69% practical eval is not bigger than
 * +0.7 vs 0.0 chessdb"): the engines and Practical weighed by one exchange rate. Each engine's eval of our move and of its
 * best move goes through Lichess's win-chance curve (`winFromCp`, the app's); the engines' gap is the smaller of ChessDB's
 * and Stockfish 19's (both must agree), or one alone where the other has none. `rate`: Practical points one win point is
 * worth (1, one to one); `flag`: the engines' gap in win points from which a choice is never silent (4, about 0.45 pawns
 * from 0.00: the win points, not the pawns, so the same weight at any eval).
 */
export const CONFLICT_DEFAULTS = { rate: 1, flag: 4 };
export type ConflictNumbers = typeof CONFLICT_DEFAULTS;

const winOf = (cp: number) => (cp >= 29000 ? 100 : cp <= -29000 ? 0 : 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1));

/** The engines' gap between their best move and ours, in win points (the smaller engine's), with their move and the evals in words. */
export function enginesGap(e: { cdb?: EngineRead; sf?: EngineRead }): { points: number; move: string | undefined; text: string } | undefined {
  const each = [e.cdb ? { name: 'ChessDB', x: e.cdb } : undefined, e.sf ? { name: 'Stockfish 19', x: e.sf } : undefined].filter((v): v is { name: string; x: EngineRead } => v !== undefined);
  if (!each.length) return undefined;
  const p = (cp: number) => `${cp > 0 ? '+' : ''}${(cp / 100).toFixed(2)}`;
  const gaps = each.map((v) => ({ ...v, points: Math.max(0, winOf(v.x.best) - winOf(v.x.ours)) }));
  const points = Math.min(...gaps.map((g) => g.points));
  const move = e.cdb?.bestSan ?? e.sf?.bestSan;
  return { points, move, text: gaps.map((g) => `${g.name} ${g.x.bestSan ?? 'its best'} ${p(g.x.best)} against ${p(g.x.ours)} (${g.points.toFixed(1)} win points)`).join(', ') };
}

/**
 * Practical's lead of our move over the engines' move (`lead`, points; undefined when Practical has no value for theirs)
 * against the engines' gap: `take` where the gap in win points, at `rate`, is as large as the lead or larger (and at least
 * `flag`); `flag` where it is `flag` or more whatever the lead (CONFLICT, a high item for his list, never a silent keep).
 */
export function conflictOf(gap: number, lead: number | undefined, n: ConflictNumbers = CONFLICT_DEFAULTS): { take: boolean; flag: boolean } {
  const flag = gap >= n.flag;
  return { flag, take: flag && lead !== undefined && gap * n.rate >= lead };
}

export const RISK_DEFAULTS: RiskNumbers = { share: 0.1, minShare: 0.05, margin: 3, good: 53, bad: 50, spread: 10, part: 0.5, refuteGap: 50, refuteAt: 0, refuteWithin: 5 };

/** A reply after a candidate of ours, as a Practical report lists it: its share, and Practical's value after it (percent, ours). */
export interface ReplyValue {
  san: string;
  share: number;
  v: number;
  /** Our move after it, as the search chose it. */
  move?: string;
}

export interface Risk {
  /** The common replies, the most played first. */
  common: ReplyValue[];
  worst: ReplyValue;
  best: ReplyValue;
  /** Best less worst, over the common replies. */
  spread: number;
  /** Common replies under `bad`. */
  under: number;
  /** The edge rests on one reply: that reply, the part of the edge over 50% it carries, and the worst of the other common replies. */
  trap?: { reply: ReplyValue; part: number; other: ReplyValue };
}

/**
 * A candidate's risk from its replies. `reach`: how often the position where we move is reached; `bar`: the judge's lowest
 * bar as a reach (1 in 5,000 is 0.0002). Undefined: the report lists no reply with a value, or none is common.
 */
export function riskOf(replies: readonly ReplyValue[] | undefined, o: { reach?: number; bar?: number; numbers?: Partial<RiskNumbers> } = {}): Risk | undefined {
  const n = { ...RISK_DEFAULTS, ...(o.numbers ?? {}) };
  const valued = (replies ?? []).filter((r) => Number.isFinite(r.v) && r.share > 0);
  const common = valued
    .filter((r) => r.share >= n.share || (r.share >= n.minShare && o.reach !== undefined && o.bar !== undefined && o.reach * r.share >= o.bar))
    .sort((a, b) => b.share - a.share);
  if (!common.length) return undefined;
  const worst = common.reduce((a, b) => (b.v < a.v ? b : a));
  const best = common.reduce((a, b) => (b.v > a.v ? b : a));
  const out: Risk = { common, worst, best, spread: best.v - worst.v, under: common.filter((r) => r.v < n.bad).length };
  const edge = valued.reduce((s, r) => s + r.share * (r.v - 50), 0);
  const carrier = common.reduce((a, b) => (b.share * (b.v - 50) > a.share * (a.v - 50) ? b : a));
  const others = common.filter((r) => r !== carrier);
  if (edge > 0 && others.length) {
    const part = (carrier.share * (carrier.v - 50)) / edge;
    const other = others.reduce((a, b) => (b.v < a.v ? b : a));
    // The reply that carries the edge is itself the great one, and another common reply is a weakness (under 50).
    if (part > n.part && carrier.v - other.v >= n.spread && other.v < n.bad) out.trap = { reply: carrier, part, other };
  }
  return out;
}

/** Whether `a` is clearly safer than `b`: b's worst common reply is under `bad` (50), and a's is `margin` or more above it. */
export function clearlySafer(a: Risk | undefined, b: Risk | undefined, numbers: Partial<RiskNumbers> = {}): boolean {
  const n = { ...RISK_DEFAULTS, ...numbers };
  return a !== undefined && b !== undefined && b.worst.v < n.bad && a.worst.v - b.worst.v >= n.margin;
}

const pct = (x: number) => `${Math.round(100 * x)}%`;
const v1 = (x: number) => x.toFixed(1);

/** A reply with its move number: `ply` is the reply's (0 for White's first move). */
export const replyName = (ply: number | undefined, san: string): string => (ply === undefined ? `...${san}` : `${Math.floor(ply / 2) + 1}${ply % 2 ? '...' : '.'} ${san}`);

/** A move's risk in words: "worst common reply 4... h6 51.0 (17%), spread 27.1 over 3, 0 under 50; TRAP: 4... e6 (39%, 78.1) carries 89% of its edge". */
export function riskText(risk: Risk | undefined, ply?: number, numbers: Partial<RiskNumbers> = {}): string {
  const n = { ...RISK_DEFAULTS, ...numbers };
  if (!risk) return 'not measured (the report lists no common reply with a value)';
  const one = risk.common.length === 1;
  const met = risk.worst.move ? `, met by ${replyName(ply === undefined ? undefined : ply + 1, risk.worst.move)}` : '';
  return `worst common reply ${replyName(ply, risk.worst.san)} ${v1(risk.worst.v)} (${pct(risk.worst.share)}${met})${one ? ', the only one' : `, spread ${v1(risk.spread)} over ${risk.common.length}`}, ${risk.under} under ${n.bad}${risk.trap ? `; TRAP: ${replyName(ply, risk.trap.reply.san)} (${pct(risk.trap.reply.share)}, ${v1(risk.trap.reply.v)}) carries ${risk.trap.part >= 1 ? 'all' : pct(risk.trap.part)} of its edge over 50` : ''}`;
}

/* ------------------------------------------------------------------ after preparation: the scores at depth */

/** A position of ours with a move prepared: the move, Practical's value of it, the report's replies after it, and where each leads in what is prepared. */
export interface PreparedNode {
  key: string;
  /** Our move there. */
  move: string;
  /** Practical's value of our move (its own depth from here), where a report has it. */
  value?: number;
  /**
   * The replies after our move as a report lists them; `child`: the position after the reply, where we have a move
   * prepared; `elsewhere`: the reply leads into lines prepared outside what is read here (a note into the study from a
   * grown tree), so the report's value stands for it and the line says so.
   */
  replies: readonly (ReplyValue & { child?: string; elsewhere?: boolean })[];
  /** The ply of the reply after our move (0 is White's first move). */
  ply: number;
}

/** A reply with our score after it once the lines below are counted. */
export interface PreparedReply extends ReplyValue {
  /** The report's own value after the reply, where it had one. */
  shallow?: number;
  /** Whether `v` is backed up from a move prepared after the reply. */
  below: boolean;
  child?: string;
  /** The reply leads into lines prepared outside what is read here. */
  elsewhere?: boolean;
}

export interface Prepared {
  /** Our move's score at depth: the mean of its replies' scores by their shares, or Practical's value where no reply is listed. */
  value: number;
  /** The replies, each with our score after it at depth (`v`). */
  replies: PreparedReply[];
  /** Positions of ours below this one that the score counts in. */
  positions: number;
}

/**
 * The scores at depth, bottom up: a reply we have a move for takes that move's score, one we have none for keeps the
 * report's value; a move's score is the mean of its replies' by their shares (Practical's own value where the report
 * lists no reply). A position that leads back into itself counts as not prepared there.
 */
export function prepared(nodes: ReadonlyMap<string, PreparedNode>): Map<string, Prepared> {
  const out = new Map<string, Prepared | undefined>();
  const open = new Set<string>();
  const below = new Map<string, Set<string>>();
  const visit = (key: string): Prepared | undefined => {
    if (out.has(key)) return out.get(key);
    const node = nodes.get(key);
    if (!node || open.has(key)) return undefined;
    open.add(key);
    const replies: PreparedReply[] = [];
    const under = new Set<string>();
    for (const r of node.replies) {
      const kid = r.child !== undefined ? visit(r.child) : undefined;
      const shallow = Number.isFinite(r.v) ? r.v : undefined;
      const v = kid?.value ?? shallow;
      if (v === undefined || !(r.share > 0)) continue;
      if (kid) {
        under.add(r.child!);
        for (const k of below.get(r.child!) ?? []) under.add(k);
      }
      replies.push({ san: r.san, share: r.share, v, ...(r.move ? { move: r.move } : {}), ...(shallow !== undefined ? { shallow } : {}), below: kid !== undefined, ...(kid ? { child: r.child! } : {}), ...(!kid && r.elsewhere ? { elsewhere: true } : {}) });
    }
    open.delete(key);
    const weight = replies.reduce((s, r) => s + r.share, 0);
    // The last move prepared: Practical's own value of it stands, where a report has it.
    const mean = weight > 0 ? replies.reduce((s, r) => s + r.share * r.v, 0) / weight : undefined;
    const value = replies.some((r) => r.below) ? mean : (node.value ?? mean);
    below.set(key, under);
    const res = value === undefined || !Number.isFinite(value) ? undefined : { value, replies, positions: under.size };
    out.set(key, res);
    return res;
  };
  for (const key of nodes.keys()) visit(key);
  return new Map([...out].filter((e): e is [string, Prepared] => e[1] !== undefined));
}

/** One step of a worst-case line: our move, the common reply where we score lowest after it, and our score after that reply at depth. */
export interface LineStep {
  ours: string;
  reply: string;
  share: number;
  /** Our score after the reply, at depth. */
  v: number;
  /** Whether a move of ours is prepared after the reply (the line goes on). */
  below: boolean;
  /** The reply leads into lines prepared outside what is read here. */
  elsewhere?: boolean;
  /** The reply's ply. */
  ply: number;
}

export interface WorstLine {
  steps: LineStep[];
  /** Our last move of the line, where the line prepared ends on a move of ours with no common reply listed, and its value. */
  end?: { ours: string; ply: number; value: number };
  /** The lowest score on the way down, and the reply it is after. */
  low?: { v: number; reply: string; ply: number };
}

/**
 * The worst-case line from a position of ours: after our move the common reply where we score lowest at depth, then our
 * move there and its worst common reply, as far as moves are prepared. `reach`: how often the first position is reached.
 */
export function worstLine(key: string, nodes: ReadonlyMap<string, PreparedNode>, deep: ReadonlyMap<string, Prepared>, o: { reach?: number; bar?: number; numbers?: Partial<RiskNumbers> } = {}): WorstLine {
  const steps: LineStep[] = [];
  let at: string | undefined = key;
  let reach = o.reach;
  let end: WorstLine['end'];
  const seen = new Set<string>();
  while (at !== undefined && !seen.has(at)) {
    seen.add(at);
    const node = nodes.get(at);
    const d = deep.get(at);
    if (!node || !d) break;
    const risk = riskOf(d.replies, { ...(reach !== undefined && o.bar !== undefined ? { reach, bar: o.bar } : {}), ...(o.numbers ? { numbers: o.numbers } : {}) });
    if (!risk) {
      if (steps.length) end = { ours: node.move, ply: node.ply - 1, value: d.value };
      break;
    }
    const w = d.replies.find((r) => r.san === risk.worst.san)!;
    steps.push({ ours: node.move, reply: w.san, share: w.share, v: w.v, below: w.below, ply: node.ply, ...(w.elsewhere ? { elsewhere: true } : {}) });
    if (reach !== undefined) reach *= w.share;
    at = w.below ? w.child : undefined;
  }
  const lowStep = steps.length ? steps.reduce((a, b) => (b.v < a.v ? b : a)) : undefined;
  return { steps, ...(end ? { end } : {}), ...(lowStep ? { low: { v: lowStep.v, reply: lowStep.reply, ply: lowStep.ply } } : {}) };
}

/** A worst-case line as text: "4. g4 Bg6 [93%: 59.2] 5. h4 h6 [31%: 52.1] 6. Bd3 [52.4]"; each bracket our score after that reply at depth. */
export function worstLineText(line: WorstLine): string {
  const out: string[] = [];
  for (const s of line.steps) {
    const ours = s.ply - 1;
    out.push(`${ours % 2 === 0 ? `${ours / 2 + 1}. ` : out.length ? '' : `${Math.floor(ours / 2) + 1}... `}${s.ours}`);
    out.push(`${s.ply % 2 === 0 ? `${s.ply / 2 + 1}. ` : ''}${s.reply} [${pct(s.share)}: ${v1(s.v)}${s.below ? '' : s.elsewhere ? ', into lines the study has, not counted here' : ', nothing prepared below'}]`);
  }
  if (line.end) out.push(`${line.end.ply % 2 === 0 ? `${line.end.ply / 2 + 1}. ` : ''}${line.end.ours} [${v1(line.end.value)}]`);
  return out.join(' ');
}
