// `audit.ts grow` as it runs (PLAN.md §5.289), apart from the command line so tests drive it with made-up answers: the
// growing loop (the most reached positions first, a batch at a time, each move chosen by grow.ts `chooseMove` with whatever
// it still needs asked), and the deciding loop (the judge on the tree, then on the result as it would be written, until it
// names nothing; then the line ends that score badly carried on, his rules of 2026-12-01 and 2026-12-13).
//
// Everything that asks is a port: Practical, the games, Stockfish, the judge. Pure but for them.
import { makeFen } from 'chessops/fen';
import { makeSan, parseSan } from 'chessops/san';
import { positionKeyOf } from '../../src/core/chess/positionKey.ts';
import type { CompactExplorer } from '../../src/core/explorer/providers.ts';
import { oneIn } from './inventory.ts';
import { winPct } from '../../src/core/games/extract.ts';
import {
  assignPaths,
  chooseMove,
  costAfter,
  drilledBy,
  edgeId,
  intoStudy,
  keyAfter,
  lineOfPath,
  pending,
  positionAt,
  readReplies,
  refutationText,
  rowsByEdge,
  rowsOf,
  settle,
  shownAs,
  siblingOf,
  treeLines,
  treeReplies,
  unread,
  type GrowNode,
  type GrowSettings,
  type GrowTree,
  type Judged,
  type LinesIn,
  type ReportCandidate,
  type Row,
  type ScreenTop,
  type TreeLines,
} from './grow.ts';
import { prepared, riskOf, worstLine, worstLineText, type PreparedNode } from './risk.ts';
import type { Chapter, MoveNode, RootNode } from '../../src/core/study/model.ts';
import type { Place } from './notes.ts';
import { isTransposeNote, nodeAtSans, sideOf, visits, type Colour } from './study.ts';
import { SINGLES_FINDING } from './singles.ts';

const bare = (s: string) => s.replace(/[+#!?]/g, '');
const same = (a: string, b: string) => bare(a) === bare(b);

/** One position for Practical: the node, the candidates named, and whether the panel's own rows are asked too. */
export interface PracticalAsk {
  node: GrowNode;
  candidates: string[];
  rows: boolean;
}

export interface GrowPorts {
  /** Practical at a depth, the study's flags: each node's candidates as the report has them (every row it holds for the position), by the node's key. */
  practical(asks: readonly PracticalAsk[], depth: 5 | 7): Promise<Map<string, ReportCandidate[]>>;
  /** Practical at depth 5 with Maia's likelihood for the replies (practical.ts --maia-only), the panel's rows: by the node's key. Absent: not asked (the engines decide, marked). */
  practicalMaia?(asks: readonly PracticalAsk[]): Promise<Map<string, ReportCandidate[]>>;
  /** The games at a position (the explorer under his filter); undefined when not known. */
  games(fen: string): Promise<CompactExplorer | undefined>;
  /** Deep mode: Maia's likelihood of each move at a position, `path` the moves to it from move 1 (its history). */
  likely?(fen: string, path: readonly string[]): Promise<{ san: string; prob: number }[] | undefined>;
  /** The Stockfish screen's best moves at a position, centipawns from our side. */
  screen(fen: string): Promise<ScreenTop[]>;
  /** Stockfish on named moves, centipawns from our side. */
  sf(fen: string, sans: readonly string[]): Promise<Map<string, number>>;
  /** The engines' best reply in the position after our move (ChessDB's first, else Stockfish's), our side's eval after it (his rule of 2026-12-16). */
  bestReply?(fen: string): Promise<{ san: string; cp: number; by: string } | undefined>;
  /** Where the study (with what the system cuts taken out) continues a position, as a note writes it. */
  place(key: string): string | undefined;
  /** The replies the study answers at a position with the opponent to move, each with our move after it (the root's siblings). */
  studyReplies(key: string): { san: string; ours: string }[];
  /** The tree kept after each batch, so an interrupted run resumes. */
  save(tree: GrowTree): void;
  note(text: string): void;
  now(): number;
}

export interface GrowOpts {
  settings: GrowSettings;
  /** By the position's key: the system's own move there, and a plan move kept against an edge under 3. */
  forced: ReadonlyMap<string, { move: string; reason: string }>;
  prefer: ReadonlyMap<string, { move: string; reason: string }>;
  /** We are White. */
  white: boolean;
  /** Positions a Practical run at most (24 by default): the most reached first, so a budget stops with the most reached part done. */
  batch: number;
  /** Stop asking after this time (the port's clock), or once this many positions were asked. */
  deadline?: number;
  maxAsked?: number;
}

/** The position after our move at a node, as a FEN. */
function fenAfter(node: GrowNode, move: string): string | undefined {
  const pos = positionAt(node.path);
  const m = pos ? parseSan(pos, move) : undefined;
  if (!pos || !m) return undefined;
  pos.play(m);
  return makeFen(pos.toSetup());
}

/** A report's rows put with the rows a node has: a row asked again replaces the old one. */
function merged(had: readonly Row[] | undefined, got: readonly Row[]): Row[] {
  return [...(had ?? []).filter((r) => !got.some((g) => same(g.san, r.san))), ...got];
}

/** The move the sibling replies are met with at a node as the tree stands: the other replies at the position before its reply that have an answer, in the tree and (at the root) in the study. */
export function siblingAt(tree: GrowTree, n: GrowNode, studyReplies: (key: string) => { san: string; ours: string }[]): { move: string; text: string } | undefined {
  const pos = positionAt(n.path);
  if (!pos || n.path.length < 2) return undefined;
  const reply = n.path.at(-1)!;
  const others: { san: string; ours: string }[] = [];
  if (n.key === tree.rootKey) {
    const before = positionAt(n.path.slice(0, -1));
    if (before) others.push(...studyReplies(positionKeyOf(before)).filter((x) => !same(x.san, reply)));
  }
  for (const f of n.from) {
    const parent = tree.nodes[f.key];
    for (const r of parent?.replies ?? []) {
      const kid = r.to ? tree.nodes[r.key] : undefined;
      if (kid?.chosen && kid.key !== n.key) others.push({ san: r.san, ours: kid.chosen.move });
    }
  }
  return siblingOf(pos, n.path.length - 1, lineOfPath(n.path.slice(0, -1)), others);
}

/**
 * The siblings read once more when the tree is grown: the most reached reply is chosen before its siblings are, so a
 * pattern (two or more of them met with one move) can form after it. Such a node is marked `SIBLING DIFFERS` (its comment
 * says why, the tool's sentence or the batch's), and `CLOSE` where Practical had the siblings' move within `close` of ours:
 * the rule would have kept it, so it is the batch's to settle (a `--prefer` and the tree grown again), never changed here.
 */
export function siblingsAfter(tree: GrowTree, studyReplies: (key: string) => { san: string; ours: string }[], close: number): GrowNode[] {
  const out: GrowNode[] = [];
  for (const n of Object.values(tree.nodes)) {
    const c = n.chosen;
    if (!c || c.rule === 'forced' || c.flags.includes('SIBLING DIFFERS')) continue;
    const sib = siblingAt(tree, n, studyReplies);
    if (!sib || same(sib.move, c.move) || (n.sibling && same(n.sibling.move, sib.move))) continue;
    n.sibling = sib;
    const rows = n.rows7?.some((r) => same(r.san, sib.move) && r.value !== undefined) ? n.rows7 : (n.rows5 ?? []);
    const ours = rows.find((r) => same(r.san, c.move))?.value;
    const theirs = rows.find((r) => same(r.san, sib.move))?.value;
    const near = ours !== undefined && theirs !== undefined && ours - theirs < close;
    c.flags = [...new Set([...c.flags, 'SIBLING DIFFERS', ...(near || theirs === undefined ? ['CLOSE'] : [])])];
    const their = rows.find((r) => same(r.san, sib.move));
    c.why = `${c.why} The siblings (chosen after it: ${sib.text}) are met with ${sib.move}${theirs !== undefined && ours !== undefined ? `, ${(ours - theirs).toFixed(1)} under ours at Practical` : their ? `, which Practical does not read here (${their.short ?? 'no value'})` : ', which Practical was not asked about here'}${near || theirs === undefined ? `: inside ${close}, the rule keeps the siblings' move; settle it with --prefer and grow again, or say why ours` : ''}.`;
    out.push(n);
  }
  return out;
}

/** The tree as positions with a move prepared (risk.ts): each chosen move with Practical's value and the report's replies (depth 7's where asked), a reply leading on where the tree has our move after it. */
export function preparedNodes(tree: GrowTree): Map<string, PreparedNode> {
  const out = new Map<string, PreparedNode>();
  for (const n of Object.values(tree.nodes)) {
    const c = n.chosen;
    if (!c) continue;
    const row7 = n.rows7?.find((r) => same(r.san, c.move));
    const row5 = n.rows5?.find((r) => same(r.san, c.move));
    const value = row7?.value ?? row5?.value;
    const replies = (row7?.replies ?? row5?.replies ?? []).map((r) => {
      const t = n.replies?.find((x) => same(x.san, r.san));
      const child = t?.to && tree.nodes[t.key]?.chosen ? t.key : undefined;
      return { ...r, ...(child ? { child } : {}), ...(!child && (t?.note !== undefined || n.into !== undefined) ? { elsewhere: true } : {}) };
    });
    out.set(n.key, { key: n.key, move: c.move, ...(value !== undefined ? { value } : {}), replies, ply: n.path.length + 1 });
  }
  return out;
}

/**
 * The risk read again on the grown lines (the owner, 2026-12-16: "they might increase with depth. So I'd have to see the
 * deep scores ... And I'd have to know the worst-case line(s)"): every move's score backed up through the tree below it
 * (risk.ts `prepared`), kept in `node.deep` with the common reply where we score lowest after preparation and the
 * worst-case line. Flags, set anew on every run: `UNDER 50`, a common reply where we score under 50 with the lines below
 * counted; `RISK UNPROVEN`, a move taken as the safer one whose worst common reply at depth is no longer 3 above the
 * worst the pick had at the choice (the pick's own lines are not grown: its scores at depth need its own tree).
 */
export function riskAfter(tree: GrowTree, s: GrowSettings): { under: GrowNode[]; unproven: GrowNode[] } {
  const numbers = s.numbers.risk;
  const nodes = preparedNodes(tree);
  const deep = prepared(nodes);
  const under: GrowNode[] = [];
  const unproven: GrowNode[] = [];
  for (const n of Object.values(tree.nodes)) {
    const c = n.chosen;
    if (!c) continue;
    c.flags = c.flags.filter((f) => f !== 'UNDER 50' && f !== 'RISK UNPROVEN' && f !== 'REFUTATION');
    delete n.deep;
    const d = deep.get(n.key);
    if (!d) continue;
    const at = { reach: n.reach, bar: s.bar ?? s.floor, numbers };
    const risk = riskOf(d.replies, at);
    const worst = risk ? d.replies.find((r) => r.san === risk.worst.san)! : undefined;
    const line = risk ? worstLineText(worstLine(n.key, nodes, deep, at)) : undefined;
    n.deep = { value: d.value, positions: d.positions, ...(risk && worst ? { worst: { san: worst.san, share: worst.share, v: worst.v, below: worst.below, ...(worst.elsewhere ? { elsewhere: true } : {}) }, spread: risk.spread, under: risk.under } : {}), ...(line ? { line } : {}) };
    if (risk && risk.under > 0) {
      c.flags.push('UNDER 50');
      under.push(n);
    }
    // The engines' best reply, at any share: named where it is worse for us than the worst common reply (or under 50 where
    // there is none), as a reply that can happen; the worst and the spread stay the common replies'.
    if (c.refutation && winPct(c.refutation.cp) < (n.deep.worst?.v ?? numbers.bad)) {
      c.flags.push('REFUTATION');
      n.deep.line = `${n.deep.line ? `${n.deep.line}; ` : ''}${refutationText(n.path.length + 1, c.refutation, n.path.length % 2 === 0)}`;
    }
    if (c.rule === 'the safer move' && c.practical) {
      const pick = riskOf(n.rows7?.find((r) => same(r.san, c.practical!))?.replies, at);
      if (!risk || !pick || risk.worst.v - pick.worst.v < numbers.margin) {
        c.flags.push('RISK UNPROVEN');
        unproven.push(n);
      }
    }
  }
  return { under, unproven };
}

/**
 * The growing loop: while a position is left to choose a move at and the budget holds, the most reached `batch` of them
 * are screened, asked at Practical (depth 5 over the panel's rows and the candidates named), chosen (with what
 * `chooseMove` still needs asked: a candidate at depth 5, the contenders at depth 7, Stockfish), their replies read from
 * the games after our move, and the tree settled (reach over every order of it). Returns why it stopped short, if it did.
 */
export async function growLoop(tree: GrowTree, ports: GrowPorts, o: GrowOpts): Promise<{ stopped?: string; chosen: number }> {
  let chosen = 0;
  const afterKeys = new Map<string, string>();
  const noteAfter = (n: GrowNode) => {
    const pos = positionAt(n.path);
    const m = pos && n.chosen ? parseSan(pos, n.chosen.move) : undefined;
    if (!pos || !m) return;
    pos.play(m);
    afterKeys.set(positionKeyOf(pos), lineOfPath([...n.path, n.chosen!.move]));
  };
  for (const n of Object.values(tree.nodes)) if (n.chosen) noteAfter(n);
  const dropped = new Map<string, Set<string>>();
  const isDropped = (n: GrowNode, san: string | undefined) => san !== undefined && [...(dropped.get(n.key) ?? [])].some((d) => same(d, san));

  const siblingFor = (n: GrowNode) => siblingAt(tree, n, ports.studyReplies);
  const transposesFor = (n: GrowNode) => {
    const pos = positionAt(n.path);
    if (!pos) return [];
    const out: { move: string; to: string }[] = [];
    for (const r of n.rows5 ?? []) {
      const m = parseSan(pos, r.san);
      if (!m) continue;
      const after = pos.clone();
      after.play(m);
      const key = positionKeyOf(after);
      const to = ports.place(key) ?? afterKeys.get(key);
      if (to !== undefined) out.push({ move: makeSan(pos, m), to });
    }
    return out;
  };

  // The budget inside a batch too (PLAN.md §5.307; the batch ne2-5th-b-2026-12-20: its first batch, the root's own
  // Practical search, ran 2 h 34 min past --minutes 75): read after each ask returns; a position chosen by then is kept
  // (saved with the tree), the rest stay to choose, their answers so far kept on their nodes.
  const overTime = () => o.deadline !== undefined && ports.now() >= o.deadline;
  const chooseBatch = async (nodes: GrowNode[]): Promise<boolean> => {
    // The screen (Stockfish) runs beside Practical's first run of the batch: nothing that run asks depends on it.
    const screened = Promise.all(nodes.map(async (n) => {
      n.screen ??= await ports.screen(n.fen);
    }));
    const named = (n: GrowNode) => [o.forced.get(n.key)?.move, o.prefer.get(n.key)?.move, siblingFor(n)?.move].filter((m): m is string => m !== undefined && !isDropped(n, m));
    const ask = async (list: readonly PracticalAsk[], depth: 5 | 7) => {
      if (!list.length) return;
      const got = await ports.practical(list, depth);
      for (const a of list) {
        const rows = rowsOf(got.get(a.node.key) ?? [], o.white, depth);
        if (depth === 5) a.node.rows5 = merged(a.node.rows5, rows);
        else a.node.rows7 = merged(a.node.rows7, rows.filter((r) => a.candidates.some((c) => same(c, r.san))));
        // A candidate named that Practical gave no row for (it does not play there): not asked again.
        for (const c of a.candidates) {
          if ((depth === 5 ? a.node.rows5 : a.node.rows7)!.some((r) => same(r.san, c))) continue;
          dropped.set(a.node.key, new Set([...(dropped.get(a.node.key) ?? []), c]));
          if (depth === 7) a.node.rows7 = [...(a.node.rows7 ?? []), { san: c, games: 0, short: 'no row at depth 7' }];
        }
      }
    };
    await Promise.all([screened, ask(nodes.filter((n) => !n.rows5).map((n) => ({ node: n, candidates: named(n), rows: true })), 5)]);
    for (let round = 0; round < 10; round++) {
      if (round > 0 && overTime()) return true;
      const need5: PracticalAsk[] = [];
      const need7: PracticalAsk[] = [];
      const needSf: { node: GrowNode; sans: string[] }[] = [];
      const needMaia: GrowNode[] = [];
      for (const n of [...nodes].sort((a, b) => b.reach - a.reach)) {
        if (n.chosen) continue;
        const forced = o.forced.get(n.key);
        if (forced && isDropped(n, forced.move)) throw new Error(`grow: the forced move ${forced.move} does not play at ${n.line} (Practical gave it no row)`);
        const prefer = o.prefer.get(n.key);
        const sibling = siblingFor(n);
        if (sibling && !isDropped(n, sibling.move)) n.sibling = sibling;
        else delete n.sibling;
        n.transposes = transposesFor(n);
        const res = chooseMove({
          rows5: n.rows5 ?? [],
          ...(n.rows7 ? { rows7: n.rows7 } : {}),
          ...(forced ? { forced } : {}),
          ...(prefer && !isDropped(n, prefer.move) ? { prefer } : {}),
          ...(n.sibling ? { sibling: n.sibling } : {}),
          transposes: n.transposes,
          ...(n.sf ? { sf: new Map(Object.entries(n.sf)) } : {}),
          ...(n.screen ? { screen: n.screen } : {}),
          ...(n.best ? { best: n.best } : {}),
          ...(n.rowsMaia ? { rowsMaia: n.rowsMaia } : {}),
          fen: n.fen,
          at: { reach: n.reach, bar: o.settings.bar ?? o.settings.floor, ply: n.path.length + 1 },
          numbers: o.settings.numbers,
        });
        if ('chosen' in res) {
          n.chosen = res.chosen;
          chosen++;
          noteAfter(n);
          continue;
        }
        if (res.needs.maia) {
          needMaia.push(n);
          continue;
        }
        const live = (list: string[] | undefined) => (list ?? []).filter((m) => !isDropped(n, m));
        if (live(res.needs.d5).length) need5.push({ node: n, candidates: live(res.needs.d5), rows: false });
        else if (res.needs.d5?.length) continue;
        if (res.needs.d7?.length) need7.push({ node: n, candidates: res.needs.d7, rows: false });
        if (res.needs.sf?.length) needSf.push({ node: n, sans: res.needs.sf });
        if (res.needs.best) n.best = n.screen?.[0]?.san ?? (await ports.screen(n.fen))[0]?.san ?? '';
      }
      if (nodes.every((n) => n.chosen)) break;
      if (needMaia.length) {
        const got = ports.practicalMaia ? await ports.practicalMaia(needMaia.map((n) => ({ node: n, candidates: [], rows: true }))) : undefined;
        for (const n of needMaia) n.rowsMaia = got ? rowsOf(got.get(n.key) ?? [], o.white, 5) : [];
      }
      await ask(need5, 5);
      // Depth 7 and Stockfish on the contenders side by side (chooseMove asks for both at once).
      await Promise.all([
        ask(need7, 7),
        ...needSf.map(async (x) => {
          const got = await ports.sf(x.node.fen, x.sans);
          x.node.sf = { ...(x.node.sf ?? {}), ...Object.fromEntries(x.sans.map((s) => [s, got.get(s) ?? [...got].find(([k]) => same(k, s))?.[1] ?? Number.NaN])) };
        }),
      ]);
    }
    const left = nodes.filter((n) => !n.chosen);
    if (left.length && overTime()) return true;
    if (left.length) throw new Error(`grow: no move could be chosen at ${left.map((n) => n.line).join('; ')}: Practical, the games or Stockfish gave no answer for what was asked`);
    return false;
  };

  // A move into a position the study continues from ends its line with one note (a tree an older run grew read again).
  intoStudy(tree, ports.place);
  for (;;) {
    settle(tree, o.settings, ports.place);
    intoStudy(tree, ports.place);
    const open = unread(tree);
    if (open.length) {
      await Promise.all(open.map(async (n) => {
        const fen = fenAfter(n, n.chosen!.move);
        const games = fen && n.kind === 'full' ? await ports.games(fen) : undefined;
        // Deep mode: under the thin bar Maia's likelihood gives the shares.
        const deep = o.settings.deep;
        const likely = deep && fen && n.kind === 'full' && n.into === undefined && (!games || games.total < deep.thin) && ports.likely ? await ports.likely(fen, [...n.path, n.chosen!.move]) : undefined;
        readReplies(tree, n, games, o.settings, likely);
        // The engines' best reply, whatever its share (his refutation rule of 2026-12-16): named in the risk where it is
        // worse for us than the worst common reply.
        if (ports.bestReply && fen && n.kind === 'full' && n.into === undefined && !n.chosen!.refutation) {
          const b = await ports.bestReply(fen);
          if (b) {
            const g = games?.moves.find((m) => same(m.san, b.san));
            n.chosen!.refutation = { ...b, ...(games ? { found: g ? (g.white ?? 0) + (g.draws ?? 0) + (g.black ?? 0) : 0, of: games.total } : {}) };
          }
        }
      }));
      continue;
    }
    const todo = pending(tree);
    if (!todo.length) return { chosen };
    if (o.deadline !== undefined && ports.now() >= o.deadline) return { chosen, stopped: `the time given: ${todo.length} position(s) not grown, the most reached ${oneIn(todo[0]!.reach)} (${todo[0]!.line})` };
    if (o.maxAsked !== undefined && tree.asked >= o.maxAsked) return { chosen, stopped: `the positions given (${o.maxAsked}): ${todo.length} position(s) not grown, the most reached ${oneIn(todo[0]!.reach)} (${todo[0]!.line})` };
    const batch = todo.slice(0, Math.max(1, Math.min(o.batch, o.maxAsked !== undefined ? o.maxAsked - tree.asked : o.batch)));
    ports.note(`grow: ${batch.length} position(s) of ${todo.length} to go, the most reached ${oneIn(batch[0]!.reach)} (${batch[0]!.line}); ${Object.values(tree.nodes).filter((n) => n.chosen).length} chosen so far`);
    const cut = await chooseBatch(batch);
    tree.asked += batch.length;
    ports.save(tree);
    if (cut) {
      const left = pending(tree);
      return { chosen, stopped: `the time given, inside a batch: ${batch.filter((n) => n.chosen).length} of its ${batch.length} position(s) chosen and kept, ${left.length} position(s) not grown, the most reached ${oneIn(left[0]!.reach)} (${left[0]!.line}); run again to go on` };
    }
  }
}

/* ------------------------------------------------------------------ the judge on the tree */

/** What one reading of the judge gives: its rows, and those of them the judge would add (a miss of `judge --check`, or since §5.316 a proposal: a reply in a comment or not in the chapter that it would drill). */
export interface Reading {
  rows: Judged[];
  misses: Judged[];
  ok: boolean;
  /** The check as the judge prints it. */
  text: string;
  /** The positions with two or more single-move branches (singles.ts), as the check counts them: three or more a finding. */
  singles?: readonly { path: readonly string[]; singles: readonly { reply: string; ours: string }[]; kind: 'FINDING' | 'JUDGEMENT' }[];
  /**
   * The drilled replies the check lists as cuts (the measure's, the rules of 2026-12-01: the hard bar and "unclear, easy
   * answer", the width rule's): made by `decide` unless kept (PLAN.md §5.307; the batch ne2-5th-b-2026-12-20 found three
   * left drilled while "every target is met"). Where the limits inform (§5.316) none rests on the hard bar, the mid bar or the
   * width rule alone.
   */
  cuts?: Judged[];
  /** The drilled replies only a limit on rarity or width speaks against (PLAN.md §5.316), in words: kept, for the report. */
  calls?: string[];
}

export interface DecidePorts {
  /**
   * The judge on the lines given, applied to the study in memory: `all`, the tree whole with no comment; else the result as
   * it would be written. `keep`: lines from move 1 read as kept by name (the replies carried on at a bad end, as the batch
   * puts them in width.keep), so the check does not list them as cuts.
   */
  judge(lines: TreeLines, all: boolean, keep?: readonly string[]): Promise<Reading>;
  /** The growing loop again, for the positions the deciding added. */
  grow(): Promise<void>;
  /** Our side's score in the games at a position (0 to 100) and how many, for the line ends. */
  score(fen: string, path?: readonly string[]): Promise<{ score: number; games: number; equal?: number; elo?: string } | undefined>;
  note(text: string): void;
}

export interface DecideOpts {
  settings: GrowSettings;
  /** The judge's rounds on the result, at most. */
  rounds: number;
  /** The batch's own sentences, by the line to and with our move. */
  sentences?: Readonly<Record<string, string>>;
  /** A line end is bad where we score under `bad`% on `minGames` games or more; a prepared score is decent from `prepared`%; a reply of `common` or more is carried on beside the likeliest. */
  ends: { bad: number; minGames: number; prepared: number; common: number; levels: number };
  /** Deep mode: every reply grown with its replies (`full`) is drilled, whatever the judge's bars; the judge adds what it names. */
  drillAll?: boolean;
  /** `grow --keep-below` (§5.296): a reply the study drills there already, left out of our move's comment where the tree does not drill it. */
  standing?: LinesIn['standing'];
}

export interface EndFound {
  /** The line to and with our last move. */
  line: string;
  score: number;
  games: number;
  /** At equal Elo (Lichess's games and ratings), which decided it where given; `elo` the read in words. */
  equal?: number;
  elo?: string;
  /** Practical's prepared score of our last move, when known. */
  prepared?: number;
  /** The replies carried on (drilled with our move after each), as lines from move 1; none: nothing to carry it on with. */
  carried: string[];
  why?: string;
}

export interface Decided {
  drilled: Set<string>;
  inTree: Set<string>;
  lines: TreeLines;
  rounds: number;
  last: Reading;
  /** The first reading: the judge on the whole tree. */
  first: Reading;
  /** The rows by the tree's replies, for the report and the comments. */
  rows: Map<string, Judged>;
  ends: EndFound[];
  /** The lines the applying batch puts in audit.json's width.keep (the replies carried on at a bad end). */
  keep: string[];
  /** Replies the judge names that the tree could not take in (their position is not below a move of the tree). */
  left: string[];
  /**
   * Single-move branches (rules.md section 3; pass 2's rule): `extended`, the branches extended by their most played reply
   * (as lines from move 1, to and with that reply), the most reached first, until the position has fewer than three;
   * `pairs`, the positions left with two (a judgement: each named with its reason by the batch); `not`, a branch that could
   * not be extended and why.
   */
  singles: { extended: string[]; pairs: string[]; not: string[] };
  /** The replies cut because the judge's own check listed them as cuts (each a line from move 1, with its reason). */
  cut: string[];
}

/** A reply the judge names that the tree has no node for: its node made (or its `shown` parent made full), to be grown. */
export function takeReply(tree: GrowTree, path: readonly string[]): boolean {
  const parent = Object.values(tree.nodes).find((n) => n.chosen && n.path.length === path.length - 2 && n.path.every((s, i) => same(s, path[i]!)) && same(n.chosen.move, path.at(-2)!));
  if (!parent) return false;
  if (parent.kind === 'shown') {
    parent.kind = 'full';
    delete parent.replies;
    return true;
  }
  const r = (parent.replies ?? []).find((x) => same(x.san, path.at(-1)!));
  if (!r || r.to || r.note !== undefined) return false;
  const full = [...parent.path, parent.chosen!.move, r.san];
  const pos = positionAt(full);
  if (!pos) return false;
  tree.nodes[r.key] ??= { key: r.key, path: full, line: lineOfPath(full), fen: makeFen(pos.toSetup()), from: [], reach: r.reach, kind: 'full', ...(r.by ? { by: r.by } : {}) };
  const kid = tree.nodes[r.key]!;
  if (!kid.from.some((f) => f.key === parent.key && same(f.san, r.san))) kid.from.push({ key: parent.key, san: r.san });
  r.to = true;
  return true;
}

/**
 * The drilled set and the lines: the judge reads the whole tree once (every reply as a move), its drilled replies are
 * written with the rest as lines and sentences, and the judge reads that result as `round` would, as often as it names a
 * reply to drill (one of the tree's is drilled; one the tree lacks is grown first). Then each line end that scores badly is
 * carried on by its likeliest reply and every reply of `common` or more, and the judge reads again.
 */
export async function decide(tree: GrowTree, ports: DecidePorts, o: DecideOpts): Promise<Decided> {
  assignPaths(tree);
  const first = await ports.judge(treeLines({ tree, drilled: new Set(), all: true }), true);
  let drilled = drilledBy(tree, first.rows);
  const rows = rowsByEdge(tree, first.rows);
  const keep = new Set<string>();
  const left = new Set<string>();
  const ends: EndFound[] = [];
  let rounds = 0;
  let last = first;
  let inTree = new Set<string>();
  let lines: TreeLines = { lines: [], ours: 0, drilled: 0, notes: 0, sentences: [], joined: [] };

  // Deep mode: the tree is drilled whole down to its floor (the comparison at equal depth), not cut back to the judge's bars.
  const fullEdges = () => treeReplies(tree).filter((x) => x.reply.note !== undefined || tree.nodes[x.reply.key]?.kind === 'full').map((x) => x.edge);
  const write = () => {
    if (o.drillAll) for (const e of fullEdges()) drilled.add(e);
    inTree = assignPaths(tree, drilled);
    lines = treeLines({
      tree,
      drilled,
      shown: (node, r) => shownAs(r, rows.get(edgeId(node.key, r.san))),
      cost: (node, r) => costAfter(rows.get(edgeId(node.key, r.san))),
      ...(o.sentences ? { sentences: o.sentences } : {}),
      ...(o.standing ? { standing: o.standing } : {}),
    });
  };

  const takeIn = (miss: Judged): boolean => takeReply(tree, miss.path);

  const readResult = async (): Promise<void> => {
    for (;;) {
      write();
      if (rounds >= o.rounds) return;
      rounds++;
      last = await ports.judge(lines, false, [...keep]);
      for (const [e, r] of rowsByEdge(tree, last.rows)) if (!rows.has(e)) rows.set(e, r);
      const before = drilled.size;
      drilled = drilledBy(tree, last.misses, drilled);
      const known = new Set(treeReplies(tree).map((x) => x.path.map(bare).join(' ')));
      let grown = false;
      for (const m of last.misses) {
        if (known.has(m.path.map(bare).join(' '))) continue;
        if (takeIn(m)) grown = true;
        else left.add(lineOfPath([...m.path]));
      }
      if (grown) {
        await ports.grow();
        assignPaths(tree, drilled);
        // What was grown is drilled where the judge named it.
        drilled = drilledBy(tree, last.misses, drilled);
      }
      ports.note(`grow: the judge on the result, round ${rounds}: ${last.misses.length} repl(y/ies) it would drill that were not; ${drilled.size - before} more drilled${grown ? ', positions grown for the rest' : ''}`);
      if (drilled.size === before && !grown) return;
    }
  };
  await readResult();

  // Single-move branches (rules.md section 3, pass 2's rule; the judge's check counts a position with SINGLES_FINDING or
  // more as a miss): at such a position the branches are extended by their most played reply, the most reached first,
  // until fewer are left; the judge keeps such an extension (judge.ts: "it ends the extension of a single-move branch").
  // Extended, not made clickable lines: the judge drilled each reply, and a reply it drills in a comment is a miss.
  const extended = new Set<string>();
  const notExtended = new Set<string>();
  const nodeOfPath = (path: readonly string[]) => {
    const pos = positionAt(path);
    return pos ? tree.nodes[positionKeyOf(pos)] : undefined;
  };
  const settleSingles = async (): Promise<boolean> => {
    let moved = false;
    for (const s of last.singles ?? []) {
      if (s.kind !== 'FINDING') continue;
      const branches = s.singles.map((b) => ({ b, node: nodeOfPath([...s.path, b.reply]) })).sort((x, y) => (y.node?.reach ?? 0) - (x.node?.reach ?? 0));
      let left = branches.length;
      for (const { b, node } of branches) {
        if (left < SINGLES_FINDING) break;
        const line = lineOfPath([...s.path, b.reply, b.ours]);
        if (!node?.chosen || !same(node.chosen.move, b.ours) || node.into !== undefined) {
          notExtended.add(`${line}: ${node?.into !== undefined ? 'it goes on in the study by a note' : 'not a position of the tree'}`);
          continue;
        }
        if (node.kind === 'shown') {
          // Its replies are read first (the next growing loop), then it is extended.
          node.kind = 'full';
          delete node.replies;
          moved = true;
          left--;
          continue;
        }
        const r = (node.replies ?? [])[0];
        if (!r) {
          notExtended.add(`${line}: ${node.stop ?? 'no reply of 2% or more in the games after it'}`);
          continue;
        }
        if (r.note === undefined && !r.to) takeIn({ path: [...node.path, node.chosen.move, r.san], drill: true });
        const kid = r.note === undefined ? tree.nodes[r.key] : undefined;
        if (kid?.kind === 'shown' && !kid.stop) {
          kid.kind = 'full';
          delete kid.replies;
        }
        if (!drilled.has(edgeId(node.key, r.san))) {
          drilled.add(edgeId(node.key, r.san));
          extended.add(lineOfPath([...node.path, node.chosen.move, r.san]));
          moved = true;
        }
        left--;
      }
    }
    return moved;
  };
  for (let i = 0; i < 3 && (await settleSingles()); i++) {
    await ports.grow();
    rounds = Math.max(0, rounds - 1);
    await readResult();
  }

  // The line ends that score badly (his rules of 2026-12-01 and 2026-12-13): carried on by the likeliest reply and every common one.
  for (let level = 0; level < o.ends.levels; level++) {
    let moved = false;
    for (const key of inTree) {
      const node = tree.nodes[key]!;
      // A line that goes on in the study by a note is no line end.
      if (!node.chosen || node.into !== undefined) continue;
      const kids = (node.replies ?? []).filter((r) => drilled.has(edgeId(node.key, r.san)));
      if (kids.length) continue;
      const fen = fenAfter(node, node.chosen.move);
      const s = fen ? await ports.score(fen, [...node.path, node.chosen.move]) : undefined;
      // At equal Elo where it is had (the owner, 2026-12-16: a win rate that leans on the rating gap is no measure of the line).
      if (!s || s.games < o.ends.minGames || (s.equal ?? s.score) >= o.ends.bad) continue;
      const line = lineOfPath([...node.path, node.chosen.move]);
      if (ends.some((e) => e.line === line)) continue;
      const prepared = (node.rows7 ?? []).find((r) => same(r.san, node.chosen!.move))?.prep ?? (node.rows5 ?? []).find((r) => same(r.san, node.chosen!.move))?.prep;
      const found: EndFound = { line, score: s.score, games: s.games, ...(s.equal !== undefined ? { equal: s.equal } : {}), ...(s.elo ? { elo: s.elo } : {}), ...(prepared !== undefined ? { prepared } : {}), carried: [] };
      ends.push(found);
      if (node.kind === 'shown') {
        node.kind = 'full';
        delete node.replies;
        moved = true;
        found.why = 'its replies are read first';
        continue;
      }
      const list = (node.replies ?? []).filter((r, i) => i === 0 || r.share >= o.ends.common);
      if (!list.length) {
        found.why = node.stop ?? 'no reply of 2% or more in the games';
        continue;
      }
      for (const r of list) {
        if (r.note !== undefined) continue;
        if (!r.to) takeIn({ path: [...node.path, node.chosen.move, r.san], drill: true });
        const kid = tree.nodes[r.key];
        if (kid?.kind === 'shown' && !kid.stop) {
          kid.kind = 'full';
          delete kid.replies;
        }
        drilled.add(edgeId(node.key, r.san));
        keep.add(lineOfPath([...node.path, node.chosen.move, r.san]));
        found.carried.push(lineOfPath([...node.path, node.chosen.move, r.san]));
        moved = true;
      }
    }
    if (!moved) break;
    await ports.grow();
    rounds = Math.max(0, rounds - 1);
    await readResult();
    for (let i = 0; i < 3 && (await settleSingles()); i++) {
      await ports.grow();
      rounds = Math.max(0, rounds - 1);
      await readResult();
    }
  }
  // The cuts the judge's own check lists (PLAN.md §5.307): made, unless the reply is kept (a bad end carried on, a single-move
  // branch extended, deep mode's whole tree); then the result read again. Twice at most: a reply the next reading drills
  // again stays drilled.
  const cut: string[] = [];
  if (!o.drillAll) {
    for (let i = 0; i < 2; i++) {
      const byPath = new Map(treeReplies(tree).map((x) => [x.path.map(bare).join(' '), x]));
      const keptLine = (path: readonly string[]) => [...keep, ...extended].some((k) => {
        const kk = k.split(' ').filter((t) => !/^\d+\.+$/.test(t)).map(bare);
        return kk.length <= path.length && kk.every((m, j) => m === bare(path[j]!));
      });
      const now = (last.cuts ?? []).flatMap((r) => {
        const x = byPath.get(r.path.map(bare).join(' '));
        return x && drilled.has(x.edge) && !keptLine(r.path) ? [{ x, r }] : [];
      });
      if (!now.length) break;
      for (const { x, r } of now) {
        drilled.delete(x.edge);
        cut.push(`${lineOfPath([...r.path])}${r.stand ? ` (${r.stand})` : ''}`);
      }
      ports.note(`grow: the judge's own check listed ${now.length} drilled repl(y/ies) as cuts: made (${now.map((c) => lineOfPath([...c.r.path])).join('; ')})`);
      rounds = Math.max(0, rounds - 1);
      await readResult();
    }
  }
  write();
  const pairs = (last.singles ?? []).map((s) => `${s.kind === 'FINDING' ? 'STILL A FINDING' : 'two'} at ${lineOfPath([...s.path])}: ${s.singles.map((b) => `${b.reply} ${b.ours}`).join('; ')}`);
  return { drilled, inTree, lines, rounds, last, first, rows, ends, keep: [...keep], left: [...left], singles: { extended: [...extended], pairs, not: [...notExtended] }, cut };
}

/* ------------------------------------------------------------------ how deep a system is (deep mode) */

/** One line end of a system: the line to and with our last move, its reach, and whether a share on the way was Maia's. */
export interface LineEnd {
  line: string;
  /** The plies from move 1 to and with our last move (its move number: half of it, rounded up). */
  plies: number;
  reach: number;
  maia: boolean;
  /** Past a "transposes to" note (`pastNotes`). */
  noted?: true;
}

/** A line that goes on elsewhere by a "transposes to" note: the position it reaches, the line to it and its reach. */
export interface NoteJump {
  key: string;
  path: string[];
  reach: number;
  maia: boolean;
}

type EndPorts = Pick<GrowPorts, 'games' | 'likely'>;

/**
 * The line ends below a node of a chapter, with the notes its lines end in: a note on our move, or on the opponent's (the
 * order that ends one move short, 9. Qd2 Nc6 {transposes to 8... Nc6 9. Qd2 O-O}). `path`: the line walked to it, its own
 * order kept, so a move number is the line's.
 */
async function walkEnds(node: MoveNode | RootNode, path: readonly string[], reach: number, maia: boolean, ports: EndPorts, thin: number, at: { end(e: LineEnd, key: string): void; jump(j: NoteJump): void }): Promise<void> {
  const pos = positionAt([...path]);
  if (!pos) return;
  const key = positionKeyOf(pos) as string;
  if (!node.children.length) {
    if ('san' in node && node.comments.some((t) => isTransposeNote(t))) at.jump({ key, path: [...path], reach, maia });
    else at.end({ line: lineOfPath([...path]), plies: path.length, reach, maia }, key);
    return;
  }
  const fen = makeFen(pos.toSetup());
  const games = await ports.games(fen);
  const thinHere = !games || games.total < thin;
  const likely = thinHere && ports.likely ? await ports.likely(fen, [...path]) : undefined;
  for (const reply of node.children) {
    const g = games?.moves.find((m) => same(m.san, reply.san));
    const share = !thinHere && games ? (g ? ((g.white ?? 0) + (g.draws ?? 0) + (g.black ?? 0)) / games.total : 0) : (likely?.find((m) => same(m.san, reply.san))?.prob ?? 0);
    const to = [...path, reply.san];
    if (!reply.children.length && reply.comments.some((t) => isTransposeNote(t))) {
      const after = positionAt(to);
      if (after) at.jump({ key: positionKeyOf(after) as string, path: to, reach: reach * share, maia: maia || thinHere });
    }
    for (const ours of reply.children) await walkEnds(ours, [...to, ours.san], reach * share, maia || thinHere, ports, thin, at);
  }
}

/**
 * The line ends past notes (PLAN.md §5.310): each position a note leads to followed where the study goes on from it (`places`,
 * notes.ts placesOf), as the judge's walk follows it (§5.239), once whatever number of notes lead there, its reach theirs
 * added up; notes met on the way followed in turn. Not followed: a position of the system itself (`own`), whose ends are
 * counted there. A note on our move (`side`) into a position the study goes on from nowhere is a line end; one on the
 * opponent's move into such a position is none.
 */
export async function pastNotes(side: Colour, jumps: readonly NoteJump[], places: ReadonlyMap<string, Place>, own: ReadonlySet<string>, ports: EndPorts, thin: number): Promise<LineEnd[]> {
  const out = new Map<string, LineEnd>();
  const done = new Set(own);
  const end = (e: LineEnd, key: string) => {
    const had = out.get(key);
    if (had) had.reach += e.reach;
    else if (!own.has(key)) out.set(key, { ...e, noted: true });
  };
  let now = [...jumps];
  while (now.length) {
    const next: NoteJump[] = [];
    const by = new Map<string, NoteJump>();
    for (const j of now) {
      if (done.has(j.key)) continue;
      const had = by.get(j.key);
      // The most reached order names the line; the reach is every order's.
      by.set(j.key, had ? { ...(j.reach > had.reach ? j : had), reach: had.reach + j.reach, maia: had.maia || j.maia } : j);
    }
    for (const j of by.values()) {
      done.add(j.key);
      const place = places.get(j.key);
      const at = place && nodeAtSans(place.chapter, place.path);
      const toMove = positionAt(j.path)?.turn;
      if (!at) {
        if (toMove !== undefined && toMove !== side) end({ line: lineOfPath(j.path), plies: j.path.length, reach: j.reach, maia: j.maia }, j.key);
        continue;
      }
      const to = { end, jump: (x: NoteJump) => void next.push(x) };
      // Our move to come there (the note stands on the opponent's move): each of ours in the study; else its replies.
      if (toMove === side) for (const m of at.node.children) await walkEnds(m, [...j.path, m.san], j.reach, j.maia, ports, thin, to);
      else await walkEnds(at.node, j.path, j.reach, j.maia, ports, thin, to);
    }
    now = next;
  }
  return [...out.values()];
}

/** Every position a chapter's lines at and below a line go on from or end at (one that ends in a note goes on elsewhere), by its key. */
function positionsUnder(chapter: Chapter, below: readonly string[]): Set<string> {
  const out = new Set<string>();
  for (const v of visits(chapter)) if (v.path.length >= below.length && below.every((x, i) => v.path[i] === x) && (v.node.children.length || !v.node.comments.some((t) => isTransposeNote(t)))) out.add(positionKeyOf(v.after) as string);
  return out;
}

/**
 * The line ends below a decision (`below`: the line to and with our move there) in a chapter as drilled, each with its
 * reach by the same measure deep mode grows by: `reach0` the position's (every move order), then each reply's share by
 * the games after our move where they are `thin` or more, else Maia's likelihood. The owner, 2026-12-16: "Both H1 and H2
 * needs to be extended similarly to the current 7. g4 for the comparison to make sense".
 *
 * A line that ends in a note goes on elsewhere: with `places` it is followed there (`pastNotes`, its ends marked
 * `noted`), without them it is no end. Until §5.310 no caller followed one, so a system that transposes at once (9. Qd2 in
 * the batch simplify-bb4-2026-12-22) had no line end, and `compare` called its complete tree too shallow.
 */
export async function lineEnds(chapter: Chapter, below: readonly string[], reach0: number, ports: EndPorts, thin: number, places?: ReadonlyMap<string, Place>): Promise<LineEnd[]> {
  const at = nodeAtSans(chapter, below);
  if (!at || !('san' in at.node)) return [];
  const out: LineEnd[] = [];
  const jumps: NoteJump[] = [];
  await walkEnds(at.node as MoveNode, at.path, reach0, false, ports, thin, { end: (e) => void out.push(e), jump: (j) => void jumps.push(j) });
  return places ? [...out, ...(await pastNotes(sideOf(chapter), jumps, places, positionsUnder(chapter, at.path), ports, thin))] : out;
}

/**
 * The positions whose games `lineEnds` will ask for past notes, for a caller that asks them ahead with a word on how many:
 * after each move of ours of every place the notes below `below` lead to, notes there followed in turn.
 */
export function notedFens(chapter: Chapter, below: readonly string[], places: ReadonlyMap<string, Place>): string[] {
  const done = positionsUnder(chapter, below);
  const fens = new Set<string>();
  const look = (c: Chapter, under: readonly string[], first: boolean): string[] => {
    const next: string[] = [];
    for (const v of visits(c)) {
      if (v.path.length < under.length || !under.every((x, i) => v.path[i] === x)) continue;
      if (!v.node.children.length && v.node.comments.some((t) => isTransposeNote(t))) next.push(positionKeyOf(v.after) as string);
      else if (!first && v.ours && v.node.children.length) fens.add(makeFen(v.after.toSetup()));
    }
    return next;
  };
  let now = look(chapter, below, true);
  while (now.length) {
    const next: string[] = [];
    for (const key of now) {
      const place = done.has(key) ? undefined : places.get(key);
      done.add(key);
      if (place) next.push(...look(place.chapter, place.path, false));
    }
    now = next;
  }
  return [...fens];
}

/** The notes the written tree's lines end in: a move of ours into a position of the study, a drilled reply into one. */
export function treeJumps(tree: GrowTree, inTree: ReadonlySet<string>, drilled: ReadonlySet<string>): NoteJump[] {
  const out: NoteJump[] = [];
  for (const k of inTree) {
    const n = tree.nodes[k]!;
    if (!n.chosen) continue;
    const maia = n.by === 'maia';
    const path = [...n.path, n.chosen.move];
    if (n.into !== undefined) {
      const key = keyAfter(n);
      if (key !== undefined) out.push({ key, path, reach: n.reach, maia });
      continue;
    }
    for (const r of n.replies ?? []) if (r.note !== undefined && drilled.has(edgeId(n.key, r.san))) out.push({ key: r.key, path: [...path, r.san], reach: r.reach, maia: maia || r.by === 'maia' });
  }
  return out;
}

/**
 * A deep tree's line ends as written (drilled whole: every reply into a `full` node or a note), each node's reach: the
 * measure `lineEnds` takes of the existing system, for grow.md's Depth and the aim at its median.
 */
export function deepEnds(tree: GrowTree): GrowNode[] {
  const { inTree, drilled } = deepWritten(tree);
  return lineEndNodes(tree, inTree, drilled);
}

/** A tree's line ends past the notes its lines end in, as written: `written` its nodes and drilled replies, else a deep tree's (drilled whole). */
export function treeNoted(tree: GrowTree, places: ReadonlyMap<string, Place>, ports: EndPorts, thin: number, written = deepWritten(tree)): Promise<LineEnd[]> {
  const own = new Set<string>();
  for (const k of written.inTree) {
    own.add(k);
    const after = tree.nodes[k]!.into === undefined ? keyAfter(tree.nodes[k]!) : undefined;
    if (after !== undefined) own.add(after);
  }
  return pastNotes(positionAt(tree.nodes[tree.rootKey]!.path)!.turn, treeJumps(tree, written.inTree, written.drilled), places, own, ports, thin);
}

function deepWritten(tree: GrowTree): { inTree: ReadonlySet<string>; drilled: ReadonlySet<string> } {
  const drilled = new Set(treeReplies(tree).filter((x) => x.reply.note !== undefined || tree.nodes[x.reply.key]?.kind === 'full').map((x) => x.edge));
  return { inTree: assignPaths(tree, drilled), drilled };
}

/** The written line ends of the tree itself: a line of the study ended on our move (`ends`, §5.309) is not one of them. */
export function lineEndNodes(tree: GrowTree, inTree: ReadonlySet<string>, drilled: ReadonlySet<string>): GrowNode[] {
  const own = new Set((tree.ends ?? []).map((e) => e.key));
  return [...inTree].map((k) => tree.nodes[k]!).filter((n) => n.chosen && n.into === undefined && !own.has(n.key) && !(n.replies ?? []).some((r) => drilled.has(edgeId(n.key, r.san))));
}

/**
 * The next floor when a deep tree's line ends' median is still above the target (the existing system's median): the floor
 * times target / median, at most 2.5 times lower a step, and lower still where the last step left the median where it
 * was (the median moves in jumps: h4-deep-2026-12-16's H2 read 3,703 at floors of 4,370 and 5,200). Undefined: the median
 * is within `tolerance` of the target (or under it), nothing to aim at.
 */
export function aimFloor(floor: number, median: number, target: number, lastMedian?: number, tolerance = 0.15): number | undefined {
  if (!(median > 0) || median <= target * (1 + tolerance)) return undefined;
  const stuck = lastMedian !== undefined && Math.abs(lastMedian - median) <= median * 0.02;
  return floor * Math.max(0.4, target / median) * (stuck ? 0.7 : 1);
}

/**
 * Deep mode's second aim (PLAN.md §5.309; the batch ne2-deep-2026-12-21, fault 1): `compare` reads two systems' depth by the
 * reach of their line ends and by the move they end at, and the floor can only meet the reach. A tree grown by the rules is
 * wide (21 line ends, move 9 at the median) where a hand-built one is narrow (9, move 12), at the same reach. So once the
 * reach is met, line ends are carried on narrowly, by their most played reply alone, the way such a system's own lines go:
 * as few as bring the median line end to move `goal`, the ones nearest to it first, the more reached of those first.
 *
 * `picks`: the ends to carry on by one move now. `met`: the median is there. `why`: it cannot be brought there: no end with a
 * reply left, or the median reach would fall under `lowest` (the reach bar), so the two bars cannot both be met.
 * `noted`: the ends past the tree's notes (`pastNotes`), counted in the medians, never carried on.
 */
export function narrowStep(ends: readonly GrowNode[], goal: number, lowest: number, noted: readonly Pick<LineEnd, 'plies' | 'reach'>[] = []): { met?: true; picks?: GrowNode[]; why?: string } {
  const moveOf = (n: GrowNode) => Math.ceil((n.path.length + 1) / 2);
  const all = ends.length + noted.length;
  const mid = Math.min(all - 1, Math.max(0, Math.round(0.5 * (all - 1))));
  const short = ends.filter((n) => moveOf(n) < goal);
  const need = short.length + noted.filter((e) => Math.ceil(e.plies / 2) < goal).length - mid;
  if (!all || need <= 0) return { met: true };
  const next = (n: GrowNode) => (n.replies ?? []).find((r) => r.note === undefined);
  const can = short.filter((n) => next(n) !== undefined).sort((a, b) => moveOf(b) - moveOf(a) || b.reach - a.reach);
  if (can.length < need) return { why: `${need} more line end(s) would have to reach move ${goal}, and only ${can.length} of the shorter ones have a reply to go on with (no games and no likelihood after the rest)` };
  const picks = can.slice(0, need);
  const after = spreadOf([...ends.map((n) => (picks.includes(n) ? next(n)!.reach : n.reach)), ...noted.map((e) => e.reach)])?.median;
  if (after !== undefined && after < lowest) return { why: `carrying ${need} line end(s) on by their most played reply would put the median reach at ${oneIn(after)}, past the reach bar (${oneIn(lowest)}): this tree is wide where the other system is narrow, and the two bars cannot both be met` };
  return { picks };
}

/** Line ends carried on by one move: each one's most played reply that leads into no note, to be answered and drilled (its position `full`). Returns the replies' lines. */
export function carryOn(tree: GrowTree, picks: readonly GrowNode[]): string[] {
  const out: string[] = [];
  for (const n of picks) {
    const r = (n.replies ?? []).find((x) => x.note === undefined);
    if (!r || !n.chosen) continue;
    const path = [...n.path, n.chosen.move, r.san];
    if (!r.to) takeReply(tree, path);
    const kid = tree.nodes[r.key];
    if (!kid) continue;
    if (kid.kind === 'shown') {
      kid.kind = 'full';
      delete kid.replies;
    }
    out.push(lineOfPath(path));
  }
  return out;
}

/** The reach a list of line ends is spread over: the lowest, the quartiles, the highest. */
export function spreadOf(reaches: readonly number[]): { n: number; lowest: number; q1: number; median: number; q3: number; highest: number } | undefined {
  const r = reaches.filter((x) => x > 0 && Number.isFinite(x)).sort((a, b) => a - b);
  if (!r.length) return undefined;
  const q = (p: number) => r[Math.min(r.length - 1, Math.max(0, Math.round(p * (r.length - 1))))]!;
  return { n: r.length, lowest: r[0]!, q1: q(0.25), median: q(0.5), q3: q(0.75), highest: r.at(-1)! };
}

/** A spread in words, each reach as 1 in N. */
export const spreadText = (s: ReturnType<typeof spreadOf>): string => (s ? `${s.n} line end(s): lowest ${oneIn(s.lowest)}, a quarter under ${oneIn(s.q1)}, median ${oneIn(s.median)}, a quarter over ${oneIn(s.q3)}, highest ${oneIn(s.highest)}` : 'no line end');

/* ------------------------------------------------------------------ a root past the games */

/** How a root no game reaches was given its reach (`reachPastGames`): the line the games reach, then Maia's likelihoods. */
export interface PastGames {
  reach: number;
  /** The longest part of the root's line the games reach (every move order), and its reach. */
  games: { line: string; reach: number };
  /** Each opponent's move after it, its share and what gave it: the games (`thin` or more at the position) or Maia. */
  steps: { line: string; move: string; share: number; by: 'games' | 'Maia' }[];
}

/**
 * The reach of a root no game reaches (the batch h2-apply-2026-12-16: four of his lines ended on Black's move past the
 * games, and grow refused each with "no game reaches it"), the way deep mode reads a reply under the thin bar: the longest
 * part of the root's line the games reach (`reachOf`, over every move order the study has), times each opponent's move
 * after it, by the games where the position has `thin` or more and the move was played, else Maia's likelihood (`likely`,
 * with the moves before). Undefined when the games on the way are not known (`reachOf` NaN) or Maia gives nothing; a move
 * Maia gives no chance makes the reach 0.
 */
export async function reachPastGames(path: readonly string[], side: 'white' | 'black', reachOf: (prefix: readonly string[]) => number, ports: Pick<GrowPorts, 'games' | 'likely'>, thin: number): Promise<PastGames | undefined> {
  if (!ports.likely) return undefined;
  let k = path.length;
  let base = reachOf(path);
  while (k > 0 && base === 0) base = reachOf(path.slice(0, --k));
  if (!(base > 0)) return undefined;
  const steps: PastGames['steps'] = [];
  let reach = base;
  for (let i = k; i < path.length; i++) {
    const pos = positionAt(path.slice(0, i));
    if (!pos) return undefined;
    if (pos.turn === side) continue;
    const fen = makeFen(pos.toSetup());
    const games = await ports.games(fen);
    const g = games?.moves.find((m) => same(m.san, path[i]!));
    const n = g ? (g.white ?? 0) + (g.draws ?? 0) + (g.black ?? 0) : 0;
    let share: number;
    let by: 'games' | 'Maia';
    if (games && games.total >= thin && n > 0) {
      share = n / games.total;
      by = 'games';
    } else {
      const likely = await ports.likely(fen, path.slice(0, i));
      if (!likely) return undefined;
      share = likely.find((m) => same(m.san, path[i]!))?.prob ?? 0;
      by = 'Maia';
    }
    steps.push({ line: lineOfPath(path.slice(0, i + 1)), move: `${Math.floor(i / 2) + 1}${i % 2 ? '...' : '.'} ${path[i]}`, share, by });
    reach *= share;
  }
  return { reach, games: { line: lineOfPath(path.slice(0, k)), reach: base }, steps };
}

/**
 * The reach of a line of the study below the root (PLAN.md §5.309, a line kept that ends on the opponent's move): the root's,
 * times each reply's share after it, by the games where the position has `thin` or more, else Maia's likelihood where it is
 * to be had, else what the games say. 0 where nothing gives a reply a share: the position is then asked last.
 */
export async function reachBelow(path: readonly string[], root: number, reach0: number, ports: Pick<GrowPorts, 'games' | 'likely'>, thin: number): Promise<number> {
  let reach = reach0;
  for (let i = root + 1; i < path.length && reach > 0; i += 2) {
    const pos = positionAt(path.slice(0, i));
    if (!pos) return 0;
    const fen = makeFen(pos.toSetup());
    const games = await ports.games(fen);
    const g = games?.moves.find((m) => same(m.san, path[i]!));
    const n = g ? (g.white ?? 0) + (g.draws ?? 0) + (g.black ?? 0) : 0;
    const byGames = games?.total ? n / games.total : 0;
    const likely = !games || games.total < thin ? await ports.likely?.(fen, path.slice(0, i)) : undefined;
    reach *= likely?.find((m) => same(m.san, path[i]!))?.prob ?? byGames;
  }
  return reach;
}

/** The words for grow.md's head and the run's note: how the root's reach was had past the games. */
export function pastGamesText(p: PastGames, maiaName: string): string {
  const maia = p.steps.filter((s) => s.by === 'Maia');
  return `no game reaches it: its reach is ${p.games.line ? `that of ${p.games.line} (${oneIn(p.games.reach)}, the games)` : 'from the start'} times ${p.steps.map((s) => `${s.move} ${(s.share * 100).toFixed(1)}%${s.by === 'Maia' ? '' : ' (the games)'}`).join(' × ')}${maia.length ? `, ${maia.length === p.steps.length ? 'each' : 'those not marked'} ${maiaName}'s likelihood` : ''}, as deep mode reads a reply under the thin bar`;
}
