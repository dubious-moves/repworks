// The faults the batches on the owner's PC met in the audit's tools, fixed (PLAN.md §5.236): a line's
// inventory with a second move order into it, an inventory that served only its own line, positions
// past the local index's plies read as missing answers (inventory, judge, check --deck), what a change
// costs, whose a move of the tree is, a Practical gap that rests on the model alone, lines --sf
// flagging a move shown as what not to play, lines --line without --chapter, and a scratch clone for
// a batch prepared while the owner edits. A stand-in server answers as the local explorer, with the
// games made up from the chapter's own moves; nothing here asks the network.
//
// Controls run on this file (2026-11-30), each undone after it failed the test named:
// - PositionMap.get by the whole FEN (as the plain Map fetchAll returned) → "a second move order into the line";
// - narrowInventory refusing a wider inventory → "a whole chapter's inventory serves a line";
// - splitPast keeping every unknown position → "past the index: counted and named, exit 0";
// - pastSafe() made 1.1 (nothing hangs) → "a position past the index that could carry a decision";
// - costOf keeping the move asked about in the graph → "what a change costs";
// - ownerMoves without the comments' lines → "whose a move is";
// - modelOnly with the bar at 1.01 → "MODEL ONLY";
// - lines --sf without the mark's test → "lines --sf: no FLAG on a move marked";
// - the scratch marker ignored by heldHere → "a scratch clone".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { Chess } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import type { CompactExplorer } from '../../../src/core/explorer/providers.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { chapterFileText } from '../../../src/core/pgn/write.ts';
import type { Chapter } from '../../../src/core/study/model.ts';
import { costOf, costText, moveKey, ownerMoves } from '../../../scripts/audit/cost.ts';
import { HARD_REACH, MID_REACH } from '../../../scripts/audit/difficulty.ts';
import { inventory, inventoryText, narrowInventory, pastSafe, PositionMap, positionsNeeded, splitPast } from '../../../scripts/audit/inventory.ts';
import { modelOnly, modelOnlyText, moveRows, moveWho, moveWriter, movesText, type MoveFlag } from '../../../scripts/audit/moves.ts';
import { NODES } from '../../../scripts/audit/difficulty.ts';
import { sansOf, visits } from '../../../scripts/audit/study.ts';

const ROOT = new URL('../../../', import.meta.url).pathname;
const AUDIT = join(ROOT, 'scripts', 'audit', 'audit.ts');
const key4 = (fen: string) => fen.split(' ').slice(0, 4).join(' ');
const ENV = { ...process.env, LICHESS_TOKEN: '', REPWORKS_EXPLORER: '', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };

function chapter(id: string, name: string, movetext: string, orientation = 'white'): Chapter {
  const parsed = parseChapterFile(`[Event "Test: ${name}"]\n[StudyName "Test"]\n[ChapterName "${name}"]\n[Orientation "${orientation}"]\n\n${movetext} *\n`, id);
  if (!parsed.ok) throw new Error(parsed.reason);
  assert.deepEqual(parsed.notes, [], `the test's own PGN is legal: ${name}`);
  return parsed.chapter;
}

/** Games made up from the chapters: every legal move once, a move the chapters play there `weight` times. */
function gamesFrom(chapters: readonly Chapter[], weight = 100): (fen: string) => CompactExplorer {
  const played = new Map<string, Set<string>>();
  for (const c of chapters) for (const v of visits(c)) played.set(key4(makeFen(v.before.toSetup())), (played.get(key4(makeFen(v.before.toSetup()))) ?? new Set()).add(v.node.san));
  return (fen) => {
    const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
    const moves = [...pos.allDests()].flatMap(([from, tos]) => [...tos].map((to) => ({ from, to })));
    const list = moves.map((m) => {
      const san = makeSan(pos, m);
      const n = played.get(key4(fen))?.has(san) ? weight : 1;
      return { uci: makeUci(m), san, white: n, draws: 0, black: 0 };
    });
    return { total: list.reduce((a, m) => a + m.white, 0), white: list.reduce((a, m) => a + m.white, 0), draws: 0, black: 0, moves: list } as unknown as CompactExplorer;
  };
}

// Two move orders into one position: 6. bxc3 after 2... Nf6 (a capture: the clock at 0) and 6. Bd3 after 2... e6 (the clock at 2).
const TWO_ORDERS = '1. Nc3 d5 2. d4 Nf6 (2... e6 3. Bf4 Bb4 4. e3 Bxc3+ 5. bxc3 Nf6 6. Bd3 O-O 7. Nf3 c5 8. O-O) 3. Bf4 e6 4. e3 Bb4 5. Bd3 Bxc3+ 6. bxc3 O-O { transposes to 1. Nc3 d5 2. d4 e6 3. Bf4 Bb4 4. e3 Bxc3+ 5. bxc3 Nf6 6. Bd3 O-O }';
const LINE = sansOf('1. Nc3 d5 2. d4 e6 3. Bf4 Bb4 4. e3 Bxc3+ 5. bxc3 Nf6 6. Bd3 O-O');

test('a second move order into the line: the answers are found by position, whatever the FEN\'s counters', () => {
  const c = chapter('chMain01', 'Main', TWO_ORDERS);
  const made = gamesFrom([c]);
  // The answers as the command fetches them: for the FENs positionsNeeded names, kept by position.
  const fetched = new PositionMap<CompactExplorer>();
  const byFen = new Map<string, CompactExplorer>();
  for (const fen of positionsNeeded([c], c, LINE)) {
    fetched.set(fen, made(fen));
    byFen.set(fen, made(fen));
  }
  // The fault: by the whole FEN, the line's own position before 6... O-O (clock 2) is not the one fetched (clock 0).
  const before = inventory([c], c, LINE, (fen) => byFen.get(fen));
  assert.equal(before.unknown.length, 1, 'the fault as the batch met it');
  const inv = inventory([c], c, LINE, (fen) => fetched.get(fen));
  assert.deepEqual(inv.unknown, []);
  assert.ok(inv.rows.length >= 1, 'the subtree counts its positions');
  // Its reach over every order is more than by the line's own order alone: the other order is counted.
  assert.ok(inv.rows[0]!.reachAll > inv.rows[0]!.reach * 1.05, JSON.stringify(inv.rows[0]));
  assert.equal(fetched.get('rnbqk2r/ppp2ppp/4pn2/3p4/3P1B2/2PBP3/P1P2PPP/R2QK1NR b KQkq - 0 99') !== undefined, true, 'any counters name the position');
});

test("a whole chapter's inventory serves a line: cut to it, its reach as counted", () => {
  const c = chapter('chMain01', 'Main', TWO_ORDERS);
  const games = gamesFrom([c]);
  const whole = inventory([c], c, [], games);
  const line = inventory([c], c, LINE, games);
  const cut = narrowInventory(whole, LINE)!;
  assert.ok(cut);
  assert.deepEqual(cut.prefix, LINE);
  assert.deepEqual(cut.rows.map((r) => [r.path.join(' '), r.reachAll.toFixed(9)]), line.rows.map((r) => [r.path.join(' '), r.reachAll.toFixed(9)]));
  assert.equal(cut.distinct, undefined, "the wider count of different positions is not passed off as the line's");
  assert.equal(narrowInventory(line, []), undefined, "a line's inventory serves no wider line");
  assert.equal(narrowInventory(line, sansOf('1. Nc3 d5 2. d4 Nf6')), undefined, 'nor another line');
  assert.equal(narrowInventory(line, LINE), line);
});

test('past the index: counted and named with the most it can be reached, exit 0; a missing answer stays NOT COMPLETE', () => {
  const c = chapter('chMain01', 'Main', '1. Nc3 d5 (1... e5 2. e4 Nf6 3. Nf3) 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Bd3 O-O 6. Nf3 c5 7. O-O');
  const made = gamesFrom([c], 1);
  // Ply 8 and on are past an index of 8 plies; one position of another line has no answer either.
  const plyOf = (fen: string) => (Number(fen.split(' ')[5]) - 1) * 2 + (fen.split(' ')[1] === 'b' ? 1 : 0);
  const other = key4('rnbqkbnr/pppp1ppp/8/4p3/4P3/2N5/PPPP1PPP/R1BQKBNR b KQkq - 0 2');
  const games = (fen: string) => (plyOf(fen) >= 8 || key4(fen) === other ? undefined : made(fen));
  const inv = inventory([c], c, [], games);
  const split = splitPast([c], inv.unknown, (fen) => plyOf(fen) >= 8, games);
  assert.equal(split.unknown.length, 1, 'ply 3 is a missing answer, not the index\'s limit');
  assert.deepEqual(split.past.map((p) => p.ply), [9, 11]);
  // Every share is about 1 in 20 here: at ply 9 the position is reached at most 1 in 20^4.
  for (const p of split.past) assert.ok(p.bound < pastSafe() && !p.hangs, JSON.stringify(p));
  assert.match(split.past[0]!.line, /^1\. Nc3 d5 2\. d4 Nf6 3\. Bf4 e6 4\. e3 Bd6 5\. Bd3 \(Main\)$/);
  const text = inventoryText({ ...inv, unknown: split.unknown, past: split.past });
  assert.match(text, /NOT COMPLETE: the explorer's answer is missing for 1 position/);
  assert.match(text, /PAST THE INDEX: 2 position\(s\) at ply 9 or deeper; no decision hangs on them/);
  assert.equal(pastSafe(), Math.min(HARD_REACH, MID_REACH), "the rule's bound is the lowest bar (strict since §5.241)");
});

test('a position past the index that could carry a decision: HANGS ON IT', () => {
  const c = chapter('chMain01', 'Main', '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Bd3 O-O 6. Nf3 c5 7. O-O');
  // The chapter's replies nearly every game: the deep position is reached often.
  const made = gamesFrom([c], 10_000);
  const games = (fen: string) => (Number(fen.split(' ')[5]) >= 5 ? undefined : made(fen));
  const inv = inventory([c], c, [], games);
  const split = splitPast([c], inv.unknown, (fen) => Number(fen.split(' ')[5]) >= 5, games);
  assert.ok(split.past.length && split.past.every((p) => p.hangs), JSON.stringify(split.past));
  assert.match(inventoryText({ ...inv, unknown: [], past: split.past }), /HANGS ON IT 1\. Nc3 d5/);
});

/** A server on a port of its own: the local explorer with games made up from the chapters, and plies of `plies`. */
async function standIn(chapters: readonly Chapter[], plies: number, weight = 100): Promise<{ address: string; close(): Promise<void>; asked: () => number }> {
  const made = gamesFrom(chapters, weight);
  // The index cuts each game at `plies`: a position the chapters reach only at that ply or later has no moves there, only `cut`
  // (the server knows its games, not the FEN's counters, which the explorer's request does not always carry).
  const plyAt = new Map<string, number>();
  for (const c of chapters) for (const v of visits(c)) for (const [pos, ply] of [[v.before, v.path.length - 1], [v.after, v.path.length]] as const) plyAt.set(key4(makeFen(pos.toSetup())), Math.min(plyAt.get(key4(makeFen(pos.toSetup()))) ?? Infinity, ply));
  let asked = 0;
  const server: Server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const u = new URL(req.url ?? '/', 'http://x');
    if (u.pathname === '/info') return res.end(JSON.stringify({ id: 'test.pgn@1', source: 'test.pgn', created: '2026-11-30T00:00:00Z', filter: { speeds: ['blitz', 'rapid', 'classical'], ratings: [1600, 1800, 2000, 2200, 2500] }, plies, minGames: 1, positions: 1, games: 1 }));
    if (u.pathname === '/lichess') {
      asked++;
      const fen = u.searchParams.get('fen') ?? '';
      if ((plyAt.get(key4(fen)) ?? 0) >= plies) return res.end(JSON.stringify({ white: 0, draws: 0, black: 0, moves: [], cut: 5 }));
      const a = made(fen) as unknown as { white: number; moves: unknown[] };
      return res.end(JSON.stringify({ white: a.white, draws: 0, black: 0, moves: a.moves }));
    }
    res.end('{}');
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  return {
    address: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    asked: () => asked,
    close: () => {
      server.closeAllConnections();
      return new Promise<void>((r) => server.close(() => r()));
    },
  };
}

/** A command run without blocking this process (the stand-in answers from it). */
function run(args: string[], env: NodeJS.ProcessEnv = ENV, ms = 90_000): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const c = spawn(process.execPath, args, { env });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => c.kill('SIGKILL'), ms);
    c.stdout.on('data', (d) => (stdout += d));
    c.stderr.on('data', (d) => (stderr += d));
    c.on('close', (status) => {
      clearTimeout(timer);
      resolve({ status, stdout, stderr });
    });
  });
}

/** A data repo with the chapters and audit.json naming `explorer`; `owner` an original file of his for the first. */
function studyRepo(dir: string, explorer: string, chapters: readonly Chapter[], extra: Record<string, unknown> = {}, owner?: string): { repo: string; sid: string } {
  const repo = join(dir, 'data');
  const sid = 'Study001';
  const file = (path: string, text: string) => {
    mkdirSync(join(repo, path, '..'), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  file('repworks.json', '{ "format": 1 }\n');
  file(`studies/${sid}/study.json`, `${JSON.stringify({ format: 1, id: sid, name: 'Test', kind: 'repertoire', chapters: chapters.map((c) => c.id) })}\n`);
  for (const c of chapters) file(`studies/${sid}/${c.id}.pgn`, chapterFileText(c));
  const chs: Record<string, unknown> = Object.fromEntries(chapters.map((c) => [c.id, { depth: 2 }]));
  if (owner) {
    file(`notes/${sid}/original.pgn`, owner);
    chs[chapters[0]!.id] = { depth: 2, owner: [{ file: 'original.pgn', missingMoves: 0, missingComments: 0 }] };
  }
  file(`notes/${sid}/audit.json`, `${JSON.stringify({ v: 1, study: sid, chapters: chs, subtrees: {}, targets: {}, exceptions: [], flags: [], explorer, ...extra })}\n`);
  spawnSync('git', ['-C', repo, 'init', '-q', '-b', 'main'], { env: ENV });
  spawnSync('git', ['-C', repo, 'add', '-A'], { env: ENV });
  spawnSync('git', ['-C', repo, 'commit', '-q', '-m', 'session: the study'], { env: ENV });
  return { repo, sid };
}

test('inventory and judge against the local index: another order into the line asked for, past the index exit 0, a wider inventory cut to the line, HANGS ON IT exit 1', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-pc-inv-'));
  const c = chapter('chMain01', 'Main', TWO_ORDERS);
  // An index of 12 plies: the positions after 6. Bd3 / 6. bxc3 (ply 11) are in it, those after 7. Nf3 (ply 13) are past it.
  const srv = await standIn([c], 12, 10_000);
  try {
    const { repo, sid } = studyRepo(dir, srv.address, [c]);
    const cache = join(dir, 'cache');
    const line = '1. Nc3 d5 2. d4 e6 3. Bf4 Bb4 4. e3 Bxc3+ 5. bxc3 Nf6 6. Bd3 O-O';
    const lineInv = await run([AUDIT, 'inventory', repo, '--study', sid, '--chapter', 'chMain01', '--line', line, '--cache', cache, '--out', join(dir, 'line.json')]);
    assert.equal(lineInv.status, 0, lineInv.stdout + lineInv.stderr);
    assert.doesNotMatch(lineInv.stdout, /NOT COMPLETE/);
    assert.match(lineInv.stdout, /PAST THE INDEX: \d+ position\(s\) at ply 13 or deeper; \d+ reached enough that A DECISION HANGS ON IT/);
    const li = JSON.parse(readFileSync(join(dir, 'line.json'), 'utf8')) as { rows: unknown[]; past: { hangs: boolean }[] };
    assert.ok(li.rows.length >= 1 && li.past.length >= 1, 'the file is written, and names them');
    // The whole chapter's inventory, given to judge with a difficulty file of the line: cut to it.
    const whole = await run([AUDIT, 'inventory', repo, '--study', sid, '--chapter', 'chMain01', '--cache', cache, '--out', join(dir, 'whole.json')]);
    assert.equal(whole.status, 0, whole.stderr);
    const diff = { engine: 'test', nodes: NODES, prefix: sansOf(line), rows: [], replies: [], commentReplies: [], beyond: { replies: [], rows: [], unknown: [], answered: [] } };
    writeFileSync(join(dir, 'diff.json'), JSON.stringify(diff));
    const judged = await run([AUDIT, 'judge', repo, '--study', sid, '--chapter', 'chMain01', '--inventory', join(dir, 'whole.json'), '--difficulty', join(dir, 'diff.json')]);
    assert.match(judged.stdout, /The inventory of the whole chapter, cut to 1\. Nc3 d5 2\. d4 e6 3\. Bf4 Bb4 4\. e3 Bxc3\+ 5\. bxc3 Nf6 6\. Bd3 O-O: \d+ of its \d+ positions\./);
    assert.match(judged.stdout, /HANGS ON IT: \d+ position\(s\) past the local index's plies are reached often enough/);
    assert.equal(judged.status, 1, 'a decision hangs on one: judged by hand');
  } finally {
    await srv.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('check --deck from the local index: a move past its plies carries no share and is named, never a refusal', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-pc-deck-'));
  const c = chapter('chMain01', 'Main', '1. Nc3 d5 (1... e5 2. e4) 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Bd3 O-O 6. Nf3');
  const srv = await standIn([c], 6);
  try {
    const { repo, sid } = studyRepo(dir, srv.address, [c], { deck: { study: 'Deck0001', cards: 0, rare: 0.01, depth: 6 } });
    // An idea deck with no cards: the check runs, or names why its engine run failed; it is not refused for the explorer.
    mkdirSync(join(repo, 'studies', 'Deck0001'), { recursive: true });
    writeFileSync(join(repo, 'studies', 'Deck0001', 'study.json'), `${JSON.stringify({ format: 1, id: 'Deck0001', name: 'Deck', kind: 'repertoire', chapters: [] })}\n`);
    const got = await run([AUDIT, 'check', repo, '--study', sid, '--deck', '--cache', join(dir, 'cache')], ENV, 120_000);
    assert.doesNotMatch(got.stdout, /not run: the explorer's answer is missing/, got.stdout);
    assert.match(got.stdout, /move\(s\) of the opponent's past the local index's plies carry no share .*1\. Nc3 d5 2\. d4 Nf6 3\. Bf4 e6 4\. e3 Bd6/, got.stdout + got.stderr);
  } finally {
    await srv.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('what a change costs: the lines below a move, its positions once, those another order or a note still reaches left out, his own', () => {
  const c = chapter('chMain01', 'Main', TWO_ORDERS);
  // Changing 3. Bf4 after 2... Nf6: below it 5. Bd3 (ply 9) and 4. e3 stand only there, but the position after 6... O-O
  // continues in the 2... e6 line, and the note's line reaches nothing new: every position below goes except none reached otherwise.
  const bf4 = costOf([c], c, sansOf('1. Nc3 d5 2. d4 Nf6 3. Bf4'));
  assert.equal(bf4.ours, true);
  assert.deepEqual(bf4.positions.map((p) => p.ours), ['e3', 'Bd3', 'bxc3']);
  assert.deepEqual([bf4.counts.below, bf4.counts.stay, bf4.counts.go], [3, 0, 3]);
  assert.deepEqual(bf4.lines, ['1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bb4 5. Bd3 Bxc3+ 6. bxc3 O-O {transposes to 1. Nc3 d5 2. d4 e6 3. Bf4 Bb4 4. e3 Bxc3+ 5. bxc3 Nf6 6. Bd3 O-O}']);
  // Changing 3. Bf4 after 2... e6: 7. Nf3 and 8. O-O below it are still reached by 2... Nf6 and its note.
  const e6 = costOf([c], c, sansOf('1. Nc3 d5 2. d4 e6 3. Bf4'));
  assert.deepEqual(e6.positions.map((p) => [p.ours, p.otherWay !== undefined]), [['e3', false], ['bxc3', false], ['Bd3', false], ['Nf3', true], ['O-O', true]]);
  assert.deepEqual([e6.counts.below, e6.counts.stay, e6.counts.go], [5, 2, 3]);
  assert.match(e6.positions[3]!.otherWay!, /^1\. Nc3 d5 2\. d4 Nf6 3\. Bf4 e6 4\. e3 Bb4 5\. Bd3 Bxc3\+ 6\. bxc3 O-O$/);
  // His original file: 4. e3 in its moves, 7. Nf3 in a comment's line.
  const his = chapter('chMain01', 'Original', '1. Nc3 d5 2. d4 e6 3. Bf4 Bb4 4. e3 Bxc3+ 5. bxc3 Nf6 { (6. Bd3 O-O 7. Nf3) }');
  const owned = costOf([c], c, sansOf('1. Nc3 d5 2. d4 e6 3. Bf4'), ownerMoves([his], 'white'));
  assert.deepEqual(owned.positions.filter((p) => p.his).map((p) => [p.ours, p.his]), [['e3', 'in his original file'], ['bxc3', 'in his original file'], ['Bd3', "in a comment's line of his original file, at 1. Nc3 d5 2. d4 e6 3. Bf4 Bb4 4. e3 Bxc3+ 5. bxc3 Nf6"], ['Nf3', "in a comment's line of his original file, at 1. Nc3 d5 2. d4 e6 3. Bf4 Bb4 4. e3 Bxc3+ 5. bxc3 Nf6"]]);
  assert.deepEqual([owned.counts.hisBelow, owned.counts.hisGo], [4, 3]);
  assert.equal(owned.his, 'in his original file', '3. Bf4 itself is his');
  const text = costText(owned);
  assert.match(text, /our move, HIS OWN \(in his original file\); if it changes, it goes, and 3 position\(s\) with a move of ours below it go with it \(3 of them his own\)\. Below it in the chapter: 5 position\(s\)/);
  assert.match(text, /Stay, reached otherwise \(2\):\n {2}1\. Nc3 d5 2\. d4 e6 .*7\. Nf3  HIS/);
});

test('cost from the command line, with --json; lines --line without --chapter reads every chapter that has the line', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-pc-cost-'));
  try {
    const a = chapter('chAaaaa1', 'Jobava', '1. Nc3 d5 2. d4 Nf6 3. Bf4 { (3... e6 4. e3) }');
    const b = chapter('chBbbbb1', 'g6 setups', '1. Nc3 g6 2. e4 Bg7 3. d4 { (3... d6 4. Be3) } 3... c6 4. Be3');
    const { repo, sid } = studyRepo(dir, 'lichess', [a, b], {}, '[Event "x"]\n\n1. Nc3 g6 2. e4 Bg7 3. d4 *\n');
    const cost = spawnSync(process.execPath, [AUDIT, 'cost', repo, '--study', sid, '--line', '1. Nc3 g6 2. e4', '--json'], { encoding: 'utf8', env: ENV });
    assert.equal(cost.status, 0, cost.stderr);
    const json = JSON.parse(cost.stdout) as { costs: { chapter: string; counts: { below: number; go: number } }[] };
    assert.deepEqual(json.costs.map((c) => [c.chapter, c.counts.below, c.counts.go]), [['g6 setups', 2, 2]]);
    const lines = spawnSync(process.execPath, [AUDIT, 'lines', repo, '--study', sid, '--line', '1. Nc3 g6 2. e4 Bg7'], { encoding: 'utf8', env: ENV });
    assert.equal(lines.status, 0, lines.stderr);
    assert.match(lines.stdout, /1\. Nc3 g6 2\. e4 Bg7 3\. d4 {2}\(g6 setups\)/);
    const none = spawnSync(process.execPath, [AUDIT, 'lines', repo, '--study', sid, '--line', '1. Nc3 e5'], { encoding: 'utf8', env: ENV });
    assert.equal(none.status, 2);
    assert.match(none.stderr, /no such line in any chapter \(Jobava, g6 setups\): 1\. Nc3 e5/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("whose a move is: his original file's comment lines, else the commit that brought it; an unknown reads as his", () => {
  const his = chapter('chMain01', 'Original', '1. Nc3 d5 2. d4 Bf5 3. f3 Nf6 4. g4 Bg6 5. g5 Nh5 6. e4 dxe4 7. fxe4 { (7... e5 8. Nf3 exd4 9. Qxd4) }');
  const mine = ownerMoves([his], 'white');
  const now = chapter('chMain01', 'Main', '1. Nc3 d5 2. d4 Bf5 3. f3 Nf6 4. g4 Bg6 5. g5 Nh5 6. e4 dxe4 7. fxe4 e5 8. Nf3 exd4 9. Qxd4 Qxd4 10. Nxd4');
  const at = [...visits(now)].find((v) => v.node.san === 'Qxd4' && v.ours)!;
  // The chapter's 9. Qxd4, found in his file by its position and move, whatever the move order.
  assert.equal(mine.get(moveKey(at.before, 'Qxd4')), "in a comment's line of his original file, at 1. Nc3 d5 2. d4 Bf5 3. f3 Nf6 4. g4 Bg6 5. g5 Nh5 6. e4 dxe4 7. fxe4");
  const c = (subject: string, hash = 'abcdef1234') => ({ hash, subject, body: '', files: [] });
  // Newest first: the move held by the two newest versions, not the third: the second newest brought it.
  assert.deepEqual(moveWriter([{ commit: c('sync', '1111111aaa'), holds: true }, { commit: c('Edit Jobava', '2222222bbb'), holds: true }, { commit: c('older', '3333333ccc'), holds: false }], false), { by: 'owner', how: "came in his device's commit 2222222" });
  assert.equal(moveWriter([{ commit: c('session: batch 4', '2222222bbb'), holds: true }, { commit: c('older'), holds: false }], false).by, 'session');
  assert.match(moveWriter([{ commit: c('first upload'), holds: true }], false).how, /there since the chapter's first commit/);
  assert.match(moveWriter([{ commit: c('first upload'), holds: true }], true).how, /shallow checkout/);
  assert.deepEqual(moveWriter([], false).by, 'session', 'in the working tree only: the batch\'s own edit (§5.244)');
  assert.match(moveWho(moveWriter([{ commit: c('first upload'), holds: true }], false)).his!, /^a move of no known writer, read as his/);
  assert.equal(moveWho({ by: 'session', how: 'x' }).his, undefined);
  // The reading: an unknown writer's move reads as his, and his own as any built move since §5.241: CHANGE? stands.
  const flag: MoveFlag = { before: '1. e4 e5', ours: 'Nf3', where: 'tree', sources: [{ kind: 'FLAG', text: 'x' }], others: ['Bc4'], reach: 0.01, ...moveWho(moveWriter([{ commit: c('first upload'), holds: true }], false)) };
  const p = (ours: number, other: number) => [{ line: '1. e4 e5', candidates: [{ san: 'Nf3', value: ours, games: 100 }, { san: 'Bc4', value: other, games: 100 }] }];
  const [row] = moveRows([flag], { report5: p(50, 60), report7: p(50, 60) });
  assert.equal(row!.reading, 'CHANGE?');
  // With his line below it, a change is a question to him (§5.241); control above: none below, CHANGE?.
  assert.equal(moveRows([{ ...flag, hisBelow: 3 }], { report5: p(50, 60), report7: p(50, 60) })[0]!.reading, 'ASK');
  assert.match(movesText([row!], { chapter: 'x', moves: 1, settings: [] }), /the move: unknown writer \(there since/);
});

test('MODEL ONLY: both priors 0.9 or more, said on the row and counted in the head; the reading stays', () => {
  const flag: MoveFlag = { before: '1. Nc3 d5 2. d4 Bf5 3. f3 Nf6 4. g4 Bg6 5. g5 Nh5 6. e4 dxe4 7. fxe4 e5 8. Nf3 exd4', ours: 'Qxd4', where: 'tree', sources: [{ kind: 'CDB', text: 'x' }], others: ['Nxd4'], reach: 0.002 };
  const rep = (prior: number) => [{ line: flag.before, candidates: [{ san: 'Qxd4', value: 52, prepScore: 0.48, prior, games: 54 }, { san: 'Nxd4', value: 57, prepScore: 0.6, prior, games: 39 }] }];
  const [model] = moveRows([flag], { report5: rep(1), report7: rep(1) });
  assert.ok(modelOnly(model!));
  assert.equal(model!.reading, 'CHANGE?', 'the reading rule is not changed');
  assert.equal(modelOnlyText(model!), 'MODEL ONLY: the gap rests on the model alone (Qxd4 prior 1.00, 54 games, prepared 48.0%; Nxd4 prior 1.00, 39 games, prepared 60.0%): the games behind it weigh next to nothing; read the games and the prepared scores before the gap');
  const [games] = moveRows([flag], { report5: rep(0.3), report7: rep(0.3) });
  assert.equal(modelOnly(games!), undefined);
  const text = movesText([model!, games!], { chapter: 'x', moves: 2, settings: [] });
  assert.match(text, /^Model only: 1 row\(s\) MODEL ONLY \(ours and the other both with a prior of 0\.9 or more/m);
  assert.match(text, /\| 1\. Nc3 .* exd4 Qxd4 {2}\[MODEL ONLY\]\n/);
  assert.equal(text.match(/\[MODEL ONLY\]/g)?.length, 1);
});

test('lines --sf: no FLAG on a move marked as what not to play; an unmarked one behind still flagged', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-pc-lines-'));
  try {
    // 4. Nxe5? loses a piece to 4... Nxe5 (marked: no flag); the same move unmarked in a second line is flagged.
    const c = chapter('chMain01', 'Main', '1. e4 e5 2. Nf3 Nc6 3. Bc4 { (3... d6 4. Nxe5? Nxe5) (3... h6 4. Nxe5 Nxe5) } 3... Nf6');
    const { repo, sid } = studyRepo(dir, 'lichess', [c]);
    const got = spawnSync(process.execPath, [AUDIT, 'lines', repo, '--study', sid, '--sf', '--nodes', '50000'], { encoding: 'utf8', env: ENV, timeout: 120_000 });
    assert.equal(got.status, 0, got.stderr);
    assert.match(got.stdout, /Nxe5\? is \d+\.\d\d behind \S+ \(\d+\.\d win%; marked \?: shown as what not to play, no flag; its mark's strength is lint's MARK\/CLAIM\)/, got.stdout);
    assert.doesNotMatch(got.stdout, /Nxe5\? is [^|]*FLAG/);
    assert.match(got.stdout, /Nxe5 is \d+\.\d\d behind \S+ FLAG/, 'the same move unmarked, as our answer, is flagged');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a scratch clone: no remote, no lock taken or needed, apply writes there only; the real checkout untouched', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-pc-scratch-'));
  try {
    const c = chapter('chMain01', 'Main', '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3');
    const { repo, sid } = studyRepo(dir, 'lichess', [c]);
    // The real checkout with a remote, as on the PC.
    const bare = join(dir, 'remote.git');
    spawnSync('git', ['clone', '-q', '--bare', repo, bare], { env: ENV });
    spawnSync('git', ['-C', repo, 'remote', 'add', 'origin', bare], { env: ENV });
    const scratch = join(dir, 'scratch');
    const made = spawnSync(process.execPath, [AUDIT, 'scratch', repo, '--study', sid, '--to', scratch], { encoding: 'utf8', env: ENV });
    assert.equal(made.status, 0, made.stderr);
    assert.match(made.stdout, /no remote \(nothing can be pushed from it\)/);
    assert.equal(spawnSync('git', ['-C', scratch, 'remote'], { encoding: 'utf8' }).stdout.trim(), '', 'no remote to push to');
    const again = spawnSync(process.execPath, [AUDIT, 'scratch', repo, '--study', sid, '--to', scratch], { encoding: 'utf8', env: ENV });
    assert.equal(again.status, 2, 'never into a folder that exists');
    // lock refuses there; apply writes there without one.
    const lock = spawnSync(process.execPath, [AUDIT, 'lock', scratch, '--study', sid, '--session', 's1', '--for', 'b'], { encoding: 'utf8', env: ENV });
    assert.equal(lock.status, 2);
    assert.match(lock.stderr, /REFUSED: this checkout is a scratch clone of .* it takes no lock and pushes nothing/);
    const ops = join(dir, 'ops.json');
    writeFileSync(ops, JSON.stringify({ chapter: 'chMain01', comments: [{ at: '1. Nc3 d5 2. d4 Nf6 3. Bf4', set: 'The bishop first.' }] }));
    const applied = spawnSync(process.execPath, [AUDIT, 'apply', scratch, '--study', sid, '--ops', ops], { encoding: 'utf8', env: ENV });
    assert.equal(applied.status, 0, applied.stdout + applied.stderr);
    assert.match(applied.stdout, /A scratch clone of .*: written here only/);
    assert.match(readFileSync(join(scratch, 'studies', sid, 'chMain01.pgn'), 'utf8'), /The bishop first\./);
    assert.doesNotMatch(readFileSync(join(repo, 'studies', sid, 'chMain01.pgn'), 'utf8'), /The bishop first\./);
    // The real checkout still refuses apply without its own lock, and has no lock file.
    const real = spawnSync(process.execPath, [AUDIT, 'apply', repo, '--study', sid, '--ops', ops], { encoding: 'utf8', env: ENV });
    assert.equal(real.status, 2);
    assert.match(real.stderr, /REFUSED: no lock/);
    assert.equal(existsSync(join(repo, 'notes', sid, 'lock.json')), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
