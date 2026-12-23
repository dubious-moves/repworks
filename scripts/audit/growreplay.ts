// A grown tree replayed (PLAN.md §5.289, speed): `audit.ts grow`'s growing loop run again on a kept tree.json(.gz), every
// asker answered from what the tree recorded (Practical's rows at depth 5 and 7, the screen, Stockfish on the contenders,
// the games after each move of ours as its replies give them, the notes into the study), so nothing is asked and nothing
// searched. It says how many positions each part asked, whether the replay chose the same move at every position, and
// what the asking costs in wall time at a recorded run's own rates (grow-parts.txt: seconds a position at Practical depth
// 5 and 7, a screen, a contender's search), with the parts one after another (grow before 2026-12-16) and with Stockfish
// beside Practical (since). A measure of the loop's schedule, on the owner's own tree, not a run.
//
//   node scripts/audit/growreplay.ts <tree.json[.gz]> [--force "<line> => <move>"]… [--prefer "<line> => <move>"]…
//     [--batch 24] [--rates d5,d7,screen,sf] [--json] [--md replay.md [--title T] [--checkout DIR] [--regrow-dir W]]
//
// Since PLAN.md §5.308: replay.md ends with the command that grows the tree again (`grow --regrow`, the tree's study,
// chapter, root and system, its folder as --reuse-from; --checkout the data repo, ../repworks-data by default, and
// --regrow-dir the work folder): below the root's move only his discussed moves are kept, deep mode by itself.
//
// Since PLAN.md §5.307 (the grow fix of 2026-12-21): the replay reads the recorded Practical with Maia's rows too, lists each
// ask the recorded run never had (the rules changed: a row not read now goes to Maia's re-ask, depth 7 and Stockfish) with
// the stand-in it used, and runs the lost-row check on the recorded calls; --md writes all of it as a report.
//
// `--rates`: seconds a position at depth 5 and 7, a screen and a contender's search (Bg5's grow-parts.txt in
// h4-plan-2026-12-16 by default: 16.4, 20.0, 2.3, 2.1). Exit 0; 2 on a bad argument.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { positionKeyOf } from '../../src/core/chess/positionKey.ts';
import type { CompactExplorer } from '../../src/core/explorer/providers.ts';
import { growSettings, lostRows, newTree, positionAt, GROW_DEFAULTS, type GrowNode, type GrowNumbers, type GrowTree, type ReportCandidate, type Row } from './grow.ts';
import type { Limits } from './judge.ts';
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

/** An answer the recorded run never asked for (the rules changed, PLAN.md §5.307): what a real run would ask, and the stand-in the replay used. */
export interface ReplayNeed {
  line: string;
  kind: 'd5' | 'd7' | 'sf' | 'maia';
  moves: string[];
  /** What the replay answered in its place: depth 5's row for depth 7, the screen's line for Stockfish, depth 5's rows for Maia's re-ask (returned unchanged), nothing for depth 5. */
  standIn: string;
}

export interface Replayed {
  tree: GrowTree;
  events: ReplayEvent[];
  /** Positions where the replay chose another move than the tree recorded (its answers alone, the recorded order). */
  differs: { line: string; recorded: string; replayed: string; was: { rule: string; flags: string[] }; now: { rule: string; flags: string[]; why: string; numbers: string }; reach: number }[];
  same: number;
  /** The answers asked that the recorded run did not have, by position. */
  needs: ReplayNeed[];
  /** The lost-row check (the owner, 2026-12-21) on the recorded calls: rows a recorded choice does not say why it did not take. */
  lostBefore: { line: string; move: string; rule: string; lost: { san: string; why: string }[] }[];
}

/** The growing loop on a recorded tree's answers; `force`/`prefer` as the recorded run had them, by the line where we move. */
export async function replay(recorded: GrowTree, o: { force?: Record<string, string>; prefer?: Record<string, string>; batch?: number; white?: boolean } = {}): Promise<Replayed> {
  type Stamp = { floor?: number; width?: number[]; limits?: Limits; likely?: number; depth?: number; numbers?: GrowNumbers; forces?: { at: string; move: string }[]; prefers?: { at: string; move: string }[] };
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
    // A tree grown before §5.316 has none: the width rule decided there.
    ...(stamp.limits ? { limits: stamp.limits } : {}),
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
  const needs: ReplayNeed[] = [];
  const need = (n: GrowNode, kind: ReplayNeed['kind'], moves: string[], standIn: string) => {
    if (!moves.length) return;
    const had = needs.find((x) => x.line === n.line && x.kind === kind);
    if (had) had.moves = [...new Set([...had.moves, ...moves])];
    else needs.push({ line: n.line, kind, moves, standIn });
  };
  const timed = async <T>(kind: ReplayEvent['kind'], n: number, ms: number, work: () => T): Promise<T> => {
    const start = performance.now();
    await new Promise((r) => setTimeout(r, ms));
    const got = work();
    events.push({ kind, n, start, end: performance.now() });
    return got;
  };
  const keyOfFen = (fen: string) => fen.split(' ').slice(0, 4).join(' ');
  const inRows = (rows: readonly Row[] | undefined, san: string) => rows?.find((x) => bare(x.san) === bare(san));
  const ports: GrowPorts = {
    // What the recorded run asked is answered from it; a candidate it never asked (the rules changed) is listed as a need,
    // and answered in the meantime by a stand-in: depth 5's row for depth 7, nothing for depth 5.
    practical: (asks, depth) => timed(depth === 5 ? 'd5' : 'd7', asks.length, 40, () => new Map(asks.map((a) => {
      const r = byKey.get(a.node.key);
      const had = (depth === 5 ? r?.rows5 : r?.rows7) ?? [];
      const missing = a.candidates.filter((c) => !inRows(had, c));
      const fill = depth === 7 ? missing.flatMap((c) => {
        const x = inRows(r?.rows5, c);
        return x ? [{ ...x }] : [];
      }) : [];
      need(a.node, depth === 5 ? 'd5' : 'd7', missing, depth === 7 ? "depth 5's row in its place" : 'no row');
      if (depth === 5 && !r?.rows5) need(a.node, 'd5', ["the panel's rows"], 'no row');
      return [a.node.key, [...(depth === 7 ? had.filter((x) => a.candidates.some((c) => bare(c) === bare(x.san))) : had), ...fill].map((x) => candidateOf(x, depth, white))] as const;
    }))),
    // Practical with Maia's replies: the recorded run's, else listed as a need and answered by depth 5's rows (the re-ask
    // returning them unchanged, as it did for 8. b4 on under 10 games).
    practicalMaia: (asks) => timed('d5', asks.length, 20, () => new Map(asks.map((a) => {
      const r = byKey.get(a.node.key);
      if (r?.rowsMaia) return [a.node.key, r.rowsMaia.map((x) => candidateOf(x, 5, white))] as const;
      need(a.node, 'maia', ["the panel's rows"], "depth 5's rows, as if returned unchanged");
      return [a.node.key, (r?.rows5 ?? []).map((x) => candidateOf(x, 5, white))] as const;
    }))),
    games: (fen) => Promise.resolve(gamesAfter.get(keyOfPosition(fen))),
    screen: (fen) => timed('screen', 1, 4, () => byFen.get(keyOfFen(fen))?.screen ?? []),
    sf: (fen, sans) => timed('sf', sans.length, 4, () => {
      const r = byFen.get(keyOfFen(fen));
      const of = (s: string) => r?.sf?.[s] ?? Object.entries(r?.sf ?? {}).find(([k]) => bare(k) === bare(s))?.[1];
      const missing = sans.filter((s) => of(s) === undefined);
      if (r) need(r, 'sf', missing, "the screen's line where it has the move, else none");
      return new Map(sans.flatMap((s) => {
        const v = of(s) ?? r?.screen?.find((t) => bare(t.san) === bare(s))?.cp;
        return v === undefined ? [] : [[s, v] as const];
      }));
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
  for (const n of Object.values(tree.nodes).sort((a, b) => b.reach - a.reach)) {
    const was = byKey.get(n.key)?.chosen;
    if (!n.chosen || !was) continue;
    if (bare(was.move) === bare(n.chosen.move)) same++;
    else differs.push({ line: n.line, recorded: was.move, replayed: n.chosen.move, was: { rule: was.rule, flags: was.flags }, now: { rule: n.chosen.rule, flags: n.chosen.flags, why: n.chosen.why, numbers: n.chosen.numbers }, reach: n.reach });
  }
  const contend = settings.numbers.contend ?? GROW_DEFAULTS.contend;
  const lostBefore = Object.values(recorded.nodes).filter((n) => n.chosen).sort((a, b) => b.reach - a.reach).flatMap((n) => {
    const lost = lostRows({ ...(n.rows5 ? { rows5: n.rows5 } : {}), ...(n.rows7 ? { rows7: n.rows7 } : {}), ...(n.rowsMaia ? { rowsMaia: n.rowsMaia } : {}), ...(n.sf ? { sf: n.sf } : {}), ...(n.screen ? { screen: n.screen } : {}) }, n.chosen!, contend);
    return lost.length ? [{ line: n.line, move: n.chosen!.move, rule: n.chosen!.rule, lost }] : [];
  });
  return { tree, events, differs, same, needs, lostBefore };
}

/**
 * The command that grows the replayed tree again on the PC (PLAN.md §5.308): the batch ne2-regrow-2026-12-21 ran the
 * command replay.md gave by hand, `grow` on below the root's move, and it regrew nothing (every move of the study below was
 * kept as forced). `--regrow` keeps only his discussed moves there; deep mode comes by itself where another system is
 * played at the root; the recorded tree's folder is read for its kept reports.
 */
export function regrowCommand(recorded: Pick<GrowTree, 'study' | 'chapter' | 'system' | 'root'>, o: { checkout?: string; dir?: string; reuseFrom?: string; cache?: string; sfCache?: string; ortNode?: string } = {}): string {
  const q = (x: string) => `"${x.replace(/"/g, '\\"')}"`;
  return [
    'node scripts/audit/audit.ts grow', o.checkout ?? '../repworks-data', '--study', recorded.study, '--chapter', recorded.chapter, '--line', q(recorded.root), '--system', q(recorded.system),
    '--regrow', '--dir', o.dir ?? '<work folder>', '--cache', o.cache ?? '~/cache/a', '--sf-cache', o.sfCache ?? '~/cache/sf', '--ort-node', o.ortNode ?? '~/ort',
    ...(o.reuseFrom ? ['--reuse-from', o.reuseFrom] : []),
  ].join(' ');
}

/**
 * The replay as a report (PLAN.md §5.307): each choice that changes (the position, the old move and rule, the new move,
 * rule, flags, words and numbers; provisional where the replay stood in for an answer the recorded run never had), the asks
 * a real run would make, the positions the recorded tree had below a changed move (the replay does not grow there: no game
 * after a new move was recorded), and the lost-row check on the recorded calls and on the replayed ones.
 */
export function replayMarkdown(recorded: GrowTree, got: Replayed, o: { title: string; source: string; intro?: readonly string[]; where?: ReadonlyMap<string, string>; regrow?: Parameters<typeof regrowCommand>[1] }): string {
  const chosenNow = Object.values(got.tree.nodes).filter((n) => n.chosen);
  const recordedChosen = Object.values(recorded.nodes).filter((n) => n.chosen);
  const nowKeys = new Set(chosenNow.map((n) => n.key));
  const gone = recordedChosen.filter((n) => !nowKeys.has(n.key)).sort((a, b) => b.reach - a.reach);
  const needsAt = (line: string) => got.needs.filter((x) => x.line === line);
  const kinds = (k: ReplayNeed['kind']) => got.needs.filter((x) => x.kind === k);
  const lostNow = chosenNow.filter((n) => n.chosen!.flags.includes('LOST ROW'));
  const oneIn = (r: number) => (r > 0 ? `1 in ${Math.round(1 / r).toLocaleString('en')}` : 'not reached');
  const what: Record<ReplayNeed['kind'], string> = { d5: 'Practical d5 on', d7: 'Practical d7 on', sf: 'Stockfish 19 (1,000,000 nodes) on', maia: "Practical with Maia's replies (--maia-only) on" };
  const out: string[] = [
    `# ${o.title}`,
    '',
    ...(o.intro ?? []),
    '',
    `- **Recorded tree**: ${o.source} (${recorded.system}, from ${recorded.root}; ${recordedChosen.length} position(s) chosen).`,
    `- **Replayed**: ${chosenNow.length} position(s) chosen; the same move at ${got.same}, another at ${got.differs.length}. ${gone.length} recorded position(s) lie below a changed move (or are no longer reached) and are not replayed.`,
    `- **Asks the recorded run never had**: ${new Set(got.needs.map((x) => x.line)).size} position(s): Maia's re-ask at ${kinds('maia').length}, depth 7 at ${kinds('d7').length}, Stockfish at ${kinds('sf').length}, depth 5 at ${kinds('d5').length}. The replay stood in for each (depth 7: depth 5's row; Stockfish: the screen's line; Maia: depth 5's rows, as if returned unchanged); a choice that rests on a stand-in is marked provisional.`,
    `- **LOST ROW**: ${got.lostBefore.length} of the recorded calls leave a row with no word of why; ${lostNow.length} of the replayed ones.`,
    '',
    `## The choices that change (${got.differs.length}, the most reached first)`,
    '',
  ];
  for (const d of got.differs) {
    const n = needsAt(d.line);
    out.push(`### ${d.line} **${d.recorded} → ${d.replayed}**`, '');
    out.push(`- Reached ${oneIn(d.reach)}${o.where?.get(d.line) ? `, written in the ${o.where.get(d.line)}` : ''}. Was: ${d.recorded} by ${d.was.rule}${d.was.flags.length ? ` [${d.was.flags.join(', ')}]` : ''}. Now: ${d.replayed} by ${d.now.rule}${d.now.flags.length ? ` [${d.now.flags.join(', ')}]` : ''}.${n.length ? ` **Provisional**: ${n.map((x) => `${x.kind === 'maia' ? "Maia's re-ask" : `${x.kind} ${x.moves.join(', ')}`} not recorded`).join('; ')}.` : ' Every answer it reads was recorded.'}`);
    out.push(`- Words: ${d.now.why}`);
    out.push(`- Numbers: ${d.now.numbers}`, '');
  }
  out.push(`## Asks a real run makes (${got.needs.length}, by position)`, '');
  const byLine = new Map<string, ReplayNeed[]>();
  for (const x of got.needs) byLine.set(x.line, [...(byLine.get(x.line) ?? []), x]);
  for (const [line, list] of byLine) out.push(`- ${line}: ${list.map((x) => `${what[x.kind]} ${x.moves.join(', ')} (stood in: ${x.standIn})`).join('; ')}${got.differs.some((d) => d.line === line) ? ' — **its choice changes**' : ''}.`);
  out.push('', `## Below a changed move (${gone.length}: recorded, not replayed)`, '');
  out.push(...(gone.length ? gone.map((n) => `- ${n.line} ${n.chosen!.move} (${oneIn(n.reach)})`) : ['- none']));
  out.push('', `## LOST ROW in the recorded calls (${got.lostBefore.length})`, '');
  out.push(...(got.lostBefore.length ? got.lostBefore.map((l) => `- ${l.line} **${l.move}** (${l.rule}): ${l.lost.map((x) => x.why).join('; ')}${got.differs.some((d) => d.line === l.line) ? ' — its choice changes in the replay' : ''}.`) : ['- none']));
  out.push('', `## LOST ROW in the replayed calls (${lostNow.length})`, '');
  out.push(...(lostNow.length ? lostNow.map((n) => `- ${n.line} **${n.chosen!.move}**: ${n.chosen!.why.slice(n.chosen!.why.indexOf('LOST ROW'))}`) : ['- none']));
  const rootMove = recorded.nodes[recorded.rootKey]?.chosen?.move;
  out.push(
    '',
    '## To grow it again (PLAN.md §5.308)',
    '',
    `Below the root's move only his discussed moves stay (\`--regrow\`: corrections.md, audit.json's exceptions or width.keep, a review list he answered); every other move below is chosen again by the rules, and grow.md names his it did not keep. Where another system is played at the root, the tree is grown as deep as it by itself (grow.md's head says which, and whether the depth was met). Where the study plays another move than ${rootMove ?? 'the recorded one'} at the root, give \`--cut "<the root> <that move>" --force "${recorded.root} => ${rootMove ?? '<the move>'}: <the reason>"\` in place of --regrow.`,
    '',
    '```',
    regrowCommand(recorded, { reuseFrom: dirname(o.source), ...(o.regrow ?? {}) }),
    '```',
  );
  return `${out.join('\n')}\n`;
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
  const md = value('--md');
  // Where each recorded choice was written (the calls.json beside the tree): in the tree, or in a comment.
  const callsFile = [join(dirname(file), 'calls.json'), join(dirname(file), 'calls.json.gz')].find((f) => existsSync(f));
  const where = new Map<string, string>();
  if (callsFile) {
    const raw = readFileSync(callsFile);
    for (const c of JSON.parse((callsFile.endsWith('.gz') ? gunzipSync(raw) : raw).toString('utf8')) as { line: string; where: string }[]) where.set(c.line, c.where);
  }
  // The command to grow it again (PLAN.md §5.308): --checkout (the data repo, ../repworks-data) and --regrow-dir (its work folder).
  const regrow = { ...(value('--checkout') ? { checkout: value('--checkout')! } : {}), ...(value('--regrow-dir') ? { dir: value('--regrow-dir')! } : {}) };
  if (md) writeFileSync(md, replayMarkdown(recorded, got, { title: value('--title') ?? `grow replayed: ${recorded.system}`, source: file, where, regrow }));
  const t = wallTimes(got.events, rates);
  const min = (s: number) => `${(s / 60).toFixed(1)} min`;
  if (args.includes('--json')) process.stdout.write(`${JSON.stringify({ same: got.same, differs: got.differs, rates, ...t }, null, 1)}\n`);
  else {
    process.stdout.write([
      `${recorded.system}: ${Object.values(got.tree.nodes).filter((n) => n.chosen).length} position(s) chosen in the replay (${Object.values(recorded.nodes).filter((n) => n.chosen).length} recorded); the same move at ${got.same}, another at ${got.differs.length}`,
      ...got.differs.map((d) => `  ${d.line}: recorded ${d.recorded} (${d.was.rule}), replayed ${d.replayed} (${d.now.rule}${d.now.flags.length ? `; ${d.now.flags.join(', ')}` : ''})`),
      `asks the recorded run never had: ${got.needs.length} (${new Set(got.needs.map((x) => x.line)).size} position(s)); LOST ROW: ${got.lostBefore.length} recorded call(s), ${Object.values(got.tree.nodes).filter((n) => n.chosen?.flags.includes('LOST ROW')).length} replayed`,
      `asked: Practical d5 ${t.byKind.d5.units} position(s) in ${t.byKind.d5.calls} run(s), d7 ${t.byKind.d7.units} in ${t.byKind.d7.calls}; screens ${t.byKind.screen.units}; Stockfish on contenders ${t.byKind.sf.units} move(s)`,
      `at ${rates.d5} s a position at d5, ${rates.d7} at d7, ${rates.screen} a screen, ${rates.sf} a contender: the parts one after another ${min(t.sequential)}; Stockfish beside Practical ${min(t.overlapped)} (${(100 * (1 - t.overlapped / t.sequential)).toFixed(0)}% less)`,
    ].join('\n') + '\n');
  }
}
