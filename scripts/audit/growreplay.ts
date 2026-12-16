// A grown tree replayed (PLAN.md §5.289, speed): `audit.ts grow`'s growing loop run again on a kept tree.json(.gz), every
// asker answered from what the tree recorded (Practical's rows at depth 5 and 7, the screen, Stockfish on the contenders,
// the games after each move of ours as its replies give them, the notes into the study), so nothing is asked and nothing
// searched. It says how many positions each part asked, whether the replay chose the same move at every position, and
// what the asking costs in wall time at a recorded run's own rates (grow-parts.txt: seconds a position at Practical depth
// 5 and 7, a screen, a contender's search), with the parts one after another (grow before 2026-12-16) and with Stockfish
// beside Practical (since). A measure of the loop's schedule, on the owner's own tree, not a run.
//
//   node scripts/audit/growreplay.ts <tree.json[.gz]> [--force "<line> => <move>"]… [--prefer "<line> => <move>"]…
//     [--batch 24] [--rates d5,d7,screen,sf] [--json]
//
// `--rates`: seconds a position at depth 5 and 7, a screen and a contender's search (Bg5's grow-parts.txt in
// h4-plan-2026-12-16 by default: 16.4, 20.0, 2.3, 2.1). Exit 0; 2 on a bad argument.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { positionKeyOf } from '../../src/core/chess/positionKey.ts';
import type { CompactExplorer } from '../../src/core/explorer/providers.ts';
import { growSettings, newTree, positionAt, type GrowNumbers, type GrowTree, type ReportCandidate, type Row } from './grow.ts';
import { growLoop, type GrowPorts } from './growrun.ts';
import { sansOf } from './study.ts';

const bare = (s: string) => s.replace(/[+#!?]/g, '');

/** A recorded row as a report's candidate (rowsOf reads it back to the same row). */
export function candidateOf(r: Row, depth: 5 | 7, white: boolean): ReportCandidate {
  const unvalued = r.short?.startsWith('UNVALUED') ? (r.unvalued ?? 0.3) : r.unvalued;
  const said = r.value ?? r.said;
  const notRead = r.value === undefined && !r.short?.startsWith('UNVALUED');
  return {
    san: r.san,
    state: said === undefined || notRead ? 'error' : 'value',
    ...(notRead ? { reason: r.short ?? 'no value' } : {}),
    ...(said !== undefined && !notRead ? { value: said } : {}),
    depth,
    complete: true,
    games: r.games,
    ...(unvalued !== undefined ? { unvalued } : {}),
    ...(r.prep !== undefined ? { prepScore: r.prep / 100 } : {}),
    ...(r.cdb !== undefined ? { cdb: white ? r.cdb : -r.cdb } : {}),
    ...(r.replies ? { replies: r.replies.map((x) => ({ san: x.san, share: x.share, v: x.v, ...(x.move ? { move: x.move } : {}) })) } : {}),
  };
}

export interface ReplayEvent {
  kind: 'd5' | 'd7' | 'screen' | 'sf';
  /** Positions (Practical, a screen) or moves searched (Stockfish on the contenders). */
  n: number;
  start: number;
  end: number;
}

export interface Replayed {
  tree: GrowTree;
  events: ReplayEvent[];
  /** Positions where the replay chose another move than the tree recorded (its answers alone, the recorded order). */
  differs: { line: string; recorded: string; replayed: string }[];
  same: number;
}

/** The growing loop on a recorded tree's answers; `force`/`prefer` as the recorded run had them, by the line where we move. */
export async function replay(recorded: GrowTree, o: { force?: Record<string, string>; prefer?: Record<string, string>; batch?: number; white?: boolean } = {}): Promise<Replayed> {
  type Stamp = { floor?: number; width?: number[]; likely?: number; depth?: number; numbers?: GrowNumbers; forces?: { at: string; move: string }[]; prefers?: { at: string; move: string }[] };
  let stamp: Stamp = {};
  try {
    stamp = JSON.parse(recorded.stamp) as Stamp;
  } catch {
    // A tree made by hand (the tests): the default settings.
  }
  // The forced and plan moves as the recorded run had them (its stamp keeps them), unless given.
  const fromStamp = (list: { at: string; move: string }[] | undefined) => Object.fromEntries((list ?? []).map((x) => [x.at, x.move]));
  o = { ...o, force: o.force && Object.keys(o.force).length ? o.force : fromStamp(stamp.forces), prefer: o.prefer && Object.keys(o.prefer).length ? o.prefer : fromStamp(stamp.prefers) };
  const white = o.white ?? positionAt(sansOf(recorded.root))!.turn === 'white';
  const settings = growSettings({
    ...(stamp.floor ? { floor: 1 / stamp.floor } : {}),
    ...(stamp.width ? { width: { narrow: stamp.width[0]!, wide: stamp.width[1]!, oneIn: stamp.width[2]!, ...(stamp.width[3] ? { floor: stamp.width[3] } : {}) } } : {}),
    ...(stamp.likely ? { likelyOneIn: stamp.likely } : {}),
    ...(stamp.depth ? { depth: stamp.depth } : {}),
    ...(stamp.numbers ? { numbers: stamp.numbers } : {}),
  });
  const byKey = new Map(Object.values(recorded.nodes).map((n) => [n.key, n] as const));
  const byFen = new Map(Object.values(recorded.nodes).map((n) => [n.fen.split(' ').slice(0, 4).join(' '), n] as const));
  // The games after our move, from the replies the tree read there; the notes into the study, from the replies' notes.
  const gamesAfter = new Map<string, CompactExplorer>();
  const notes = new Map<string, string>();
  for (const n of Object.values(recorded.nodes)) {
    const pos = positionAt(n.path);
    const m = pos && n.chosen ? parseSan(pos, n.chosen.move) : undefined;
    if (!pos || !m) continue;
    pos.play(m);
    const reps = n.replies ?? [];
    for (const r of reps) if (r.note !== undefined) notes.set(r.key, r.note);
    if (n.into !== undefined) notes.set(positionKeyOf(pos), n.into);
    if (!reps.length) continue;
    const total = Math.round(reps[0]!.games / reps[0]!.share);
    gamesAfter.set(positionKeyOf(pos), { total, white: total, draws: 0, black: 0, moves: reps.map((r) => ({ uci: '', san: r.san, white: r.games, draws: 0, black: 0, games: r.games })) } as unknown as CompactExplorer);
  }
  const events: ReplayEvent[] = [];
  const timed = async <T>(kind: ReplayEvent['kind'], n: number, ms: number, work: () => T): Promise<T> => {
    const start = performance.now();
    await new Promise((r) => setTimeout(r, ms));
    const got = work();
    events.push({ kind, n, start, end: performance.now() });
    return got;
  };
  const keyOfFen = (fen: string) => fen.split(' ').slice(0, 4).join(' ');
  const ports: GrowPorts = {
    practical: (asks, depth) => timed(depth === 5 ? 'd5' : 'd7', asks.length, 40, () => new Map(asks.map((a) => {
      const r = byKey.get(a.node.key);
      return [a.node.key, ((depth === 5 ? r?.rows5 : r?.rows7) ?? []).map((x) => candidateOf(x, depth, white))] as const;
    }))),
    games: (fen) => Promise.resolve(gamesAfter.get(keyOfPosition(fen))),
    screen: (fen) => timed('screen', 1, 4, () => byFen.get(keyOfFen(fen))?.screen ?? []),
    sf: (fen, sans) => timed('sf', sans.length, 4, () => {
      const r = byFen.get(keyOfFen(fen));
      return new Map(sans.map((s) => [s, r?.sf?.[s] ?? Object.entries(r?.sf ?? {}).find(([k]) => bare(k) === bare(s))?.[1] ?? 0] as const));
    }),
    place: (k) => notes.get(k),
    studyReplies: () => [],
    save: () => undefined,
    note: () => undefined,
    now: () => 0,
  };
  const keyed = (m: Record<string, string> | undefined) => new Map(Object.entries(m ?? {}).map(([line, move]) => [positionKeyOf(positionAt(sansOf(line))!), { move, reason: 'as recorded' }] as const));
  const tree = newTree({ study: recorded.study, chapter: recorded.chapter, system: recorded.system, root: sansOf(recorded.root), reach: recorded.rootReach, stamp: recorded.stamp });
  await growLoop(tree, ports, { settings, forced: keyed(o.force), prefer: keyed(o.prefer), white, batch: o.batch ?? 24 });
  const differs: Replayed['differs'] = [];
  let same = 0;
  for (const n of Object.values(tree.nodes)) {
    const was = byKey.get(n.key)?.chosen?.move;
    if (!n.chosen || !was) continue;
    if (bare(was) === bare(n.chosen.move)) same++;
    else differs.push({ line: n.line, recorded: was, replayed: n.chosen.move });
  }
  return { tree, events, differs, same };
}

/** The position key of a FEN. */
function keyOfPosition(fen: string): string {
  return positionKeyOf(Chess.fromSetup(parseFen(fen).unwrap()).unwrap());
}

export interface Rates {
  d5: number;
  d7: number;
  screen: number;
  sf: number;
}

/**
 * The wall time of the events at the rates given (seconds a unit): the parts one after another, and with the events that
 * ran side by side in the replay (their times overlap) costing the longer of Practical's and Stockfish's.
 */
export function wallTimes(events: readonly ReplayEvent[], rates: Rates): { sequential: number; overlapped: number; byKind: Record<ReplayEvent['kind'], { calls: number; units: number; seconds: number }> } {
  const cost = (e: ReplayEvent) => e.n * rates[e.kind];
  const byKind = { d5: { calls: 0, units: 0, seconds: 0 }, d7: { calls: 0, units: 0, seconds: 0 }, screen: { calls: 0, units: 0, seconds: 0 }, sf: { calls: 0, units: 0, seconds: 0 } };
  for (const e of events) {
    byKind[e.kind].calls++;
    byKind[e.kind].units += e.n;
    byKind[e.kind].seconds += cost(e);
  }
  // Clusters of events whose times overlap: within one, Practical and Stockfish run side by side.
  const sorted = [...events].sort((a, b) => a.start - b.start);
  let overlapped = 0;
  let cluster: ReplayEvent[] = [];
  let until = -Infinity;
  const close = () => {
    if (!cluster.length) return;
    const practical = cluster.filter((e) => e.kind === 'd5' || e.kind === 'd7').reduce((a, e) => a + cost(e), 0);
    const stockfish = cluster.filter((e) => e.kind === 'screen' || e.kind === 'sf').reduce((a, e) => a + cost(e), 0);
    overlapped += Math.max(practical, stockfish);
    cluster = [];
  };
  for (const e of sorted) {
    if (e.start > until) {
      close();
      until = -Infinity;
    }
    cluster.push(e);
    until = Math.max(until, e.end);
  }
  close();
  return { sequential: events.reduce((a, e) => a + cost(e), 0), overlapped, byKind };
}

/* ------------------------------------------------------------------ the command */

if (import.meta.main) {
  const args = process.argv.slice(2);
  const many = (flag: string) => args.flatMap((a, i) => (a === flag ? [args[i + 1]!] : []));
  const value = (flag: string) => many(flag).at(-1);
  const file = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
  if (!file) {
    process.stderr.write('growreplay: give a tree.json or tree.json.gz (audit.ts grow\'s, from its --dir)\n');
    process.exit(2);
  }
  const raw = readFileSync(file);
  const recorded = JSON.parse((file.endsWith('.gz') ? gunzipSync(raw) : raw).toString('utf8')) as GrowTree;
  const moves = (flag: string) => Object.fromEntries(many(flag).map((x) => {
    const m = /^(.*?)\s*=>\s*([^:\s]+)/.exec(x);
    if (!m) {
      process.stderr.write(`growreplay: ${flag} takes "<line> => <move>": ${x}\n`);
      process.exit(2);
    }
    return [m[1]!, m[2]!];
  }));
  const [d5, d7, screen, sf] = (value('--rates') ?? '16.4,20.0,2.3,2.1').split(',').map(Number);
  const rates = { d5: d5!, d7: d7!, screen: screen!, sf: sf! };
  const got = await replay(recorded, { force: moves('--force'), prefer: moves('--prefer'), batch: Number(value('--batch') ?? 24) });
  const t = wallTimes(got.events, rates);
  const min = (s: number) => `${(s / 60).toFixed(1)} min`;
  if (args.includes('--json')) process.stdout.write(`${JSON.stringify({ same: got.same, differs: got.differs, rates, ...t }, null, 1)}\n`);
  else {
    process.stdout.write([
      `${recorded.system}: ${Object.values(got.tree.nodes).filter((n) => n.chosen).length} position(s) chosen in the replay (${Object.values(recorded.nodes).filter((n) => n.chosen).length} recorded); the same move at ${got.same}, another at ${got.differs.length}`,
      ...got.differs.map((d) => `  ${d.line}: recorded ${d.recorded}, replayed ${d.replayed}`),
      `asked: Practical d5 ${t.byKind.d5.units} position(s) in ${t.byKind.d5.calls} run(s), d7 ${t.byKind.d7.units} in ${t.byKind.d7.calls}; screens ${t.byKind.screen.units}; Stockfish on contenders ${t.byKind.sf.units} move(s)`,
      `at ${rates.d5} s a position at d5, ${rates.d7} at d7, ${rates.screen} a screen, ${rates.sf} a contender: the parts one after another ${min(t.sequential)}; Stockfish beside Practical ${min(t.overlapped)} (${(100 * (1 - t.overlapped / t.sequential)).toFixed(0)}% less)`,
    ].join('\n') + '\n');
  }
}
