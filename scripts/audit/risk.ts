// The risk of a move of ours (PLAN.md §5.289; the owner, 2026-12-15: "In most cases, I'd rather have a branch where all
// common moves are good for us (53-58%), than to have a branch with a mix of great and mediocre 65% & 47%~."). Practical's
// value is an expectation over the replies: it cannot tell a move whose common replies all stay good from one whose edge
// rests on a trap while the other common replies are mediocre. So each candidate is also read reply by reply, on what a
// Practical report already holds (`--replies`: each reply's share, and Practical's value of the position after it with our
// move chosen there, the same measure as the choice), which costs no request more:
//
// - the common replies: 10% of the replies or more, or 5%+ where the reply is still reached at the judge's lowest bar (a
//   reply met as often as a likely one deeper in the tree; under 5% the comment rules call a reply unlikely, and its value
//   rests on too few games to carry a choice);
// - the worst common reply, the best, and the spread between them; how many are under 50%;
// - trap-driven: one common reply carries more than half of the move's edge over 50% and is 10 points or more above
//   another common reply that is not good (under 53%, the low end of his "53-58%"). Under 53 and not under 50: on the
//   numbers kept for his own example (4. Bg5 at 1. Nc3 d5 2. d4 Bf5 3. f3 Nf6: 4... e6 at 78, the other common replies
//   at 50.6 to 52.3) no reply is under 50, and it is the trap he named.
//
// `clearlySafer(a, b)`: b's worst common reply is not good, and a's is `margin` (3) points or more above it. Three, because
// the audit reads a Practical difference under 3 as no difference everywhere else (the close-call margin), and a reply's
// value is that same measure one move on, on a share of the games: it cannot be read finer than the move's own.
// Pure: a report's replies in, the measure out.

export interface RiskNumbers {
  /** A reply of this share or more is common. */
  share: number;
  /** A reply of this share or more is common where it is reached at the judge's lowest bar. */
  minShare: number;
  /** Points a worst common reply must be above another's to be clearly better. */
  margin: number;
  /** A common reply at this value or more is good (his "53-58%"). */
  good: number;
  /** Under this a common reply is bad (counted by `compare`). */
  bad: number;
  /** Points the reply that carries the edge must be above the worst other common reply for the edge to be trap-driven. */
  spread: number;
  /** The part of the edge over 50% one reply must carry (more than this). */
  part: number;
}
export const RISK_DEFAULTS: RiskNumbers = { share: 0.1, minShare: 0.05, margin: 3, good: 53, bad: 50, spread: 10, part: 0.5 };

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
    // The reply that carries the edge is itself the great one: a main reply at 55 beside one at 52 is no trap.
    if (part > n.part && carrier.v - other.v >= n.spread && other.v < n.good) out.trap = { reply: carrier, part, other };
  }
  return out;
}

/** Whether `a` is clearly safer than `b`: b's worst common reply is not good, and a's is `margin` or more above it. */
export function clearlySafer(a: Risk | undefined, b: Risk | undefined, numbers: Partial<RiskNumbers> = {}): boolean {
  const n = { ...RISK_DEFAULTS, ...numbers };
  return a !== undefined && b !== undefined && b.worst.v < n.good && a.worst.v - b.worst.v >= n.margin;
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
  return `worst common reply ${replyName(ply, risk.worst.san)} ${v1(risk.worst.v)} (${pct(risk.worst.share)})${one ? ', the only one' : `, spread ${v1(risk.spread)} over ${risk.common.length}`}, ${risk.under} under ${n.bad}${risk.trap ? `; TRAP: ${replyName(ply, risk.trap.reply.san)} (${pct(risk.trap.reply.share)}, ${v1(risk.trap.reply.v)}) carries ${risk.trap.part >= 1 ? 'all' : pct(risk.trap.part)} of its edge over 50` : ''}`;
}
