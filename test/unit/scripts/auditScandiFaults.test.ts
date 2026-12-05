// The faults the Scandi Gambit audit's sessions met in the audit's tools, fixed (PLAN.md §5.255): his alternative lines
// ("[ALTERNATIVE]") read as drilled; the explorer asked for positions cached from a local index with no word why; long
// look-ups with little said; `cost`'s note on every call; one position by two move orders run once by Practical and read
// NOT RUN the second time; UNVALUED read as NOT RUN; ChessDB's stale answers said to be asked again while they were read
// from memory; `siblings` saying "Black" for White's pieces. Synthetic lines only (the Scandi study is private); nothing here
// asks the network: a stand-in answers as the local explorer, a fake answers as ChessDB.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { Chess } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import { filterHash, type CompactExplorer, type Http } from '../../../src/core/explorer/providers.ts';
import { fenKey } from '../../../src/core/explorer/search.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { chapterFileText } from '../../../src/core/pgn/write.ts';
import type { Chapter } from '../../../src/core/study/model.ts';
import { alternativeLines, alternativesText, dropAlternatives } from '../../../scripts/audit/alternatives.ts';
import { inventory, inventoryText } from '../../../scripts/audit/inventory.ts';
import { createLookups, FILTER, planText } from '../../../scripts/audit/lookups.ts';
import { chessdbCountsText, lineFenKey, moveRows, movesText, practicalPositions, practicalRead, type MoveFlag } from '../../../scripts/audit/moves.ts';
import { fetchAll } from '../../../scripts/audit/parts.ts';
import { siblingText, twins, twinText, type SiblingFinding } from '../../../scripts/audit/siblings.ts';
import { nodeAtSans, sansOf, visits } from '../../../scripts/audit/study.ts';
import type { PracticalPosition } from '../../../scripts/audit/judge.ts';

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

/** A local explorer on a port of its own, its games made up from the chapters. */
async function standIn(chapters: readonly Chapter[]): Promise<{ address: string; close(): Promise<void> }> {
  const made = gamesFrom(chapters);
  const server: Server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const u = new URL(req.url ?? '/', 'http://x');
    if (u.pathname === '/info') return res.end(JSON.stringify({ id: 'test.pgn@1', source: 'test.pgn', created: '2026-12-05T00:00:00Z', filter: { speeds: ['blitz', 'rapid', 'classical'], ratings: [1600, 1800, 2000, 2200, 2500] }, plies: 40, minGames: 1, positions: 1, games: 1 }));
    if (u.pathname === '/lichess') {
      const a = made(u.searchParams.get('fen') ?? '') as unknown as { white: number; moves: unknown[] };
      return res.end(JSON.stringify({ white: a.white, draws: 0, black: 0, moves: a.moves }));
    }
    res.end('{}');
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  return {
    address: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: () => {
      server.closeAllConnections();
      return new Promise<void>((r) => server.close(() => r()));
    },
  };
}

function run(args: string[], ms = 90_000): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const c = spawn(process.execPath, args, { env: ENV });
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

/** A data repo with the chapters and an audit.json (no original file of his). */
function studyRepo(dir: string, chapters: readonly Chapter[], explorer?: string): { repo: string; sid: string } {
  const repo = join(dir, 'data');
  const sid = 'Study001';
  const file = (path: string, text: string) => {
    mkdirSync(join(repo, path, '..'), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  file('repworks.json', '{ "format": 1 }\n');
  file(`studies/${sid}/study.json`, `${JSON.stringify({ format: 1, id: sid, name: 'Test', kind: 'repertoire', chapters: chapters.map((c) => c.id) })}\n`);
  for (const c of chapters) file(`studies/${sid}/${c.id}.pgn`, chapterFileText(c));
  file(`notes/${sid}/audit.json`, `${JSON.stringify({ v: 1, study: sid, chapters: Object.fromEntries(chapters.map((c) => [c.id, { depth: 2 }])), subtrees: {}, targets: {}, exceptions: [], flags: [], ...(explorer ? { explorer } : {}) })}\n`);
  spawnSync('git', ['-C', repo, 'init', '-q', '-b', 'main'], { env: ENV });
  spawnSync('git', ['-C', repo, 'add', '-A'], { env: ENV });
  spawnSync('git', ['-C', repo, 'commit', '-q', '-m', 'session: the study'], { env: ENV });
  return { repo, sid };
}

// A repertoire for Black, as the Scandinavian is: 3... e6 the main move, 3... c6 his option beside it.
const MAIN = chapter('chMain01', 'Main', '1. e4 d5 2. exd5 Nf6 3. c4 e6 (3... c6 { [ALTERNATIVE] an option, not drilled } 4. dxc6 Nxc6 5. Nf3 e5) 4. dxe6 Bxe6 5. Nf3 Nc6', 'black');
// Another chapter: 2... Qxd5 drilled, 2... Nf6 in it his alternative, which reaches the position after 3. Nf3 of the main chapter.
const OTHER = chapter('chQxd501', 'Qxd5', '1. e4 d5 2. exd5 Qxd5 (2... Nf6 { [ALTERNATIVE] the main chapter\'s move, kept here as an option } 3. Nf3 Nxd5 4. d4 g6) 3. Nc3 Qa5 4. d4 Nf6', 'black');

test("his alternatives: found at their first move, taken out with what is below them, the one --line lies in kept", () => {
  assert.deepEqual(alternativeLines(MAIN).map((a) => [a.line, a.ours]), [['1. e4 d5 2. exd5 Nf6 3. c4 c6', true]]);
  const alt = dropAlternatives([MAIN, OTHER]);
  assert.deepEqual(alt.left.map((a) => a.line), ['1. e4 d5 2. exd5 Nf6 3. c4 c6', '1. e4 d5 2. exd5 Nf6']);
  const main = alt.chapters[0]!;
  assert.equal(nodeAtSans(main, sansOf('1. e4 d5 2. exd5 Nf6 3. c4 c6')), undefined, 'the alternative is gone');
  assert.ok(nodeAtSans(main, sansOf('1. e4 d5 2. exd5 Nf6 3. c4 e6 4. dxe6 Bxe6 5. Nf3 Nc6')), 'the main line stays');
  assert.ok(nodeAtSans(MAIN, sansOf('1. e4 d5 2. exd5 Nf6 3. c4 c6')), 'the chapter itself is not changed');
  // A line asked for inside one: that one is read as drilled, the others still not.
  const kept = dropAlternatives([MAIN, OTHER], { cid: 'chMain01', prefix: sansOf('1. e4 d5 2. exd5 Nf6 3. c4 c6 4. dxc6') });
  assert.equal(kept.kept?.line, '1. e4 d5 2. exd5 Nf6 3. c4 c6');
  assert.deepEqual(kept.left.map((a) => a.cid), ['chQxd501']);
  assert.ok(nodeAtSans(kept.chapters[0]!, sansOf('1. e4 d5 2. exd5 Nf6 3. c4 c6 4. dxc6 Nxc6')));
  const text = alternativesText(alt, MAIN, []);
  assert.match(text, /^ALTERNATIVES \(PLAN\.md §5\.255\): 2 line\(s\) of his marked "\[ALTERNATIVE\]" at their first move read as not drilled/);
  assert.match(text, /Here: 1\. e4 d5 2\. exd5 Nf6 3\. c4 c6\. 1 more elsewhere in the study\./);
  assert.match(alternativesText(kept, MAIN, sansOf('1. e4 d5 2. exd5 Nf6 3. c4 c6 4. dxc6')), /ALTERNATIVE READ AS DRILLED: the line asked about lies in his alternative 1\. e4 d5 2\. exd5 Nf6 3\. c4 c6 \(Main\)/);
  assert.equal(alternativesText(dropAlternatives([chapter('c1', 'Plain', '1. e4 d5', 'black')]), MAIN, []), '', 'nothing said where there are none');
});

test("the inventory without his alternatives: their replies are no gaps, and a reply answered only in one is a gap", () => {
  const games = gamesFrom([MAIN, OTHER]);
  const full = inventory([MAIN, OTHER], MAIN, [], games);
  const alt = dropAlternatives([MAIN, OTHER]);
  const main = alt.chapters[0]!;
  const read = inventory(alt.chapters, main, [], games);
  // The fault as met: the opponent's positions inside the alternative were rows, their replies on top of the gaps.
  assert.ok(full.rows.some((r) => r.line === '1. e4 d5 2. exd5 Nf6 3. c4 c6'), 'the fault: the alternative read as drilled');
  assert.ok(!read.rows.some((r) => r.line.startsWith('1. e4 d5 2. exd5 Nf6 3. c4 c6')), JSON.stringify(read.rows.map((r) => r.line)));
  // 3. Nf3 after 2... Nf6: answered only in the other chapter's alternative (3... Nxd5), so "elsewhere" hid a real gap.
  const at = (inv: typeof full) => inv.rows.find((r) => r.line === '1. e4 d5 2. exd5 Nf6')!.uncovered.find((m) => m.san === 'Nf3')!;
  assert.equal(at(full).elsewhere, true, 'the fault: covered elsewhere, by an alternative');
  assert.equal(at(read).elsewhere, false);
  assert.match(inventoryText(read), /1\. e4 d5 2\. exd5 Nf6 \|[^\n]*\n(?:[^\n]*\n)*?\s+not drilled: [^\n]*Nf3/);
});

test('inventory, siblings and cost against a study with alternatives: named in the head, left out, cost quiet on a study with no file of his', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-scandi-'));
  // Twins in a repertoire for Black: our pieces alike, White's castling and its d-pawn apart.
  const twinsChapter = chapter('chTwin01', 'Twins', '1. e4 d5 2. exd5 Qxd5 3. Nc3 Qa5 4. d4 (4. Nf3 Nf6 5. Bc4 c6 6. O-O e6) 4... Nf6 5. Nf3 c6 6. Bc4 Bf5', 'black');
  const srv = await standIn([MAIN, OTHER, twinsChapter]);
  try {
    const { repo, sid } = studyRepo(dir, [MAIN, OTHER, twinsChapter], srv.address);
    const cache = join(dir, 'cache');
    const inv = await run([AUDIT, 'inventory', repo, '--study', sid, '--chapter', 'chMain01', '--cache', cache, '--out', join(dir, 'inv.json')]);
    assert.equal(inv.status, 0, inv.stdout + inv.stderr);
    assert.match(inv.stdout, /ALTERNATIVES \(PLAN\.md §5\.255\): 2 line\(s\)/);
    assert.doesNotMatch(inv.stdout, /^1\. e4 d5 2\. exd5 Nf6 3\. c4 c6 \|/m, 'no row inside the alternative');
    const file = JSON.parse(readFileSync(join(dir, 'inv.json'), 'utf8')) as { alternatives: string[] };
    assert.deepEqual(file.alternatives, ['1. e4 d5 2. exd5 Nf6 3. c4 c6 (Main)', '1. e4 d5 2. exd5 Nf6 (Qxd5)']);
    // The look-up plan (fault 2, 3): said before the answers, from the cache or asked, and the progress counted by both.
    assert.match(inv.stderr, /explorer: \d+ position\(s\), 0 answered from the cache, \d+ to ask\./);
    const again = await run([AUDIT, 'inventory', repo, '--study', sid, '--chapter', 'chMain01', '--cache', cache]);
    assert.match(again.stderr, /explorer: (\d+) position\(s\), \1 answered from the cache\./, 'the second run: all from the cache');
    // The same positions asked of Lichess's explorer from the cache alone: those the folder holds from the local index named.
    const lichess = await run([AUDIT, 'inventory', repo, '--study', sid, '--chapter', 'chMain01', '--cache', cache, '--explorer', 'lichess', '--offline']);
    assert.match(lichess.stderr, /are in the cache from a local index only, local:test\.pgn@1 \(\d+\): never read as Lichess's \(PLAN\.md §5\.232, one source a batch\), so they stay missing\. A batch that reads that index from start to end reads its kept answers with --explorer local:<id>/);
    // His alternatives are no siblings; White's set-up, not Black's, differs in a repertoire for Black.
    const sib = await run([AUDIT, 'siblings', repo, '--study', sid, '--chapter', 'chTwin01']);
    assert.equal(sib.status, 0, sib.stdout + sib.stderr);
    assert.match(sib.stdout, /TWIN[^\n]*: Bf5 against e6; White differs: castled not\/short; P d4\/d2/);
    assert.match(sib.stdout, /Siblings: at a position with White to move/);
    assert.match(sib.stdout, /ALTERNATIVES \(PLAN\.md §5\.255\): 2 line\(s\)[^\n]*None at or below this line\./);
    // cost: no note of a missing original file, on any call.
    const cost = spawnSync(process.execPath, [AUDIT, 'cost', repo, '--study', sid, '--line', '1. e4 d5 2. exd5 Nf6 3. c4 e6'], { encoding: 'utf8', env: ENV });
    assert.equal(cost.status, 0, cost.stderr);
    assert.doesNotMatch(cost.stderr + cost.stdout, /names no original file/);
    assert.match(cost.stdout, /Lines below it to their ends/);
  } finally {
    await srv.close();
  }
});

test('siblings: the Stockfish line and the games name the side they are from', () => {
  const f = {
    at: [], line: '1. e4 d5 2. exd5 Nf6', groups: [{ move: 'Nxd5', replies: ['d4', 'Nf3'] }, { move: 'e6', replies: ['c4'] }], move: 'Nxd5',
    reply: { path: sansOf('1. e4 d5 2. exd5 Nf6 3. c4'), san: 'c4', ours: 'e6', share: 0.3, reachAll: 0.01, comment: '', lineOurs: '1. e4 d5 2. exd5 Nf6 3. c4 e6' },
    legal: false, kind: 'NOT PLAYABLE', side: 'black', sf: { ours: 0.2, other: -1.5 }, played: { ours: { score: 51, games: 900 } },
  } as unknown as SiblingFinding;
  const text = siblingText(f);
  assert.match(text, /Stockfish \(pawns, Black's side, ours\): e6 \+0\.20, Nxd5 -1\.50/);
  assert.match(text, /games \(Black's score, ours\): e6 51\.0% on 900/);
  // Twins read the opponent's colour off the chapter.
  const c = chapter('chT', 'T', '1. e4 d5 2. exd5 Qxd5 3. Nc3 Qa5 4. d4 (4. Nf3 Nf6 5. Bc4 c6 6. O-O e6) 4... Nf6 5. Nf3 c6 6. Bc4 Bf5', 'black');
  const tw = twins({ chapter: c, prefix: [], reach: () => 0 });
  assert.equal(tw.length, 1);
  assert.equal(tw[0]!.theirs, 'white');
  assert.match(twinText(tw[0]!), /White differs/);
});

test('fetchAll: a progress line every interval while answers come slowly, counting the cache and the asked', async () => {
  const lines: string[] = [];
  let asked = 0;
  const fens = ['a', 'b', 'c', 'd'].map((x) => `${x} w - - 0 1`);
  const out = await fetchAll(fens, (f) => new Promise<number>((r) => setTimeout(() => r(++asked), 60 * (fens.indexOf(f) + 1))), 'explorer', (s) => lines.push(s), { counts: () => ({ cache: 0, asked }), everyMs: 50 });
  assert.equal(out.size, 4);
  assert.ok(lines.length >= 3, `a line each interval: ${JSON.stringify(lines)}`);
  assert.match(lines[0]!, /^ {2}explorer: \d of 4 \(0 from the cache, \d asked\)$/);
});

test("the look-up plan: from the cache, asked, and the local index's answers never read as Lichess's", async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-plan-'));
  const now = Date.now();
  const fens = [Chess.default(), ...['e4', 'd4'].map((san) => {
    const p = Chess.default();
    p.play(parseSanStrict(p, san));
    return p;
  })].map((p) => makeFen(p.toSetup()));
  const h = filterHash(FILTER);
  const rec = (k: string) => JSON.stringify({ k, t: now, v: { total: 1, white: 1, draws: 0, black: 0, moves: [] } });
  // The start from Lichess's explorer; 1. e4 from the local index test@1 only; 1. d4 nowhere.
  writeFileSync(join(dir, 'explorer.jsonl'), `${rec(`${fenKey(fens[0]!)}#${h}`)}\n${rec(`local|test@1|${fenKey(fens[1]!)}#${h}`)}\n`);
  const lichess = await createLookups({ cacheDir: dir, token: 't', now: () => now }).plan(fens);
  assert.deepEqual(lichess, { cached: 1, ask: 2, missing: 0, localOnly: [{ id: 'test@1', n: 1 }], lichessOnly: 0, rate: 16 });
  assert.match(planText(lichess, 'explorer'), /^explorer: 3 position\(s\), 1 answered from the cache, 2 to ask of Lichess's explorer at 16 a minute \(about 1 min\)\. 1 of the positions to ask are in the cache from a local index only, local:test@1 \(1\)/);
  const offline = await createLookups({ cacheDir: dir, token: '', offline: true, now: () => now }).plan(fens);
  assert.equal(offline.missing, 2);
  assert.equal(offline.ask, 0);
  // Reading the index's kept answers (--explorer local:test@1): the start is Lichess's only, never read for it.
  const local = await createLookups({ cacheDir: dir, token: '', local: { id: 'test@1', address: '' }, now: () => now }).plan(fens);
  assert.deepEqual(local, { cached: 1, ask: 0, missing: 2, localOnly: [], lichessOnly: 1 });
  assert.match(planText(local), /1 of the positions the local index lacks are in the cache from Lichess's explorer only/);
});

function parseSanStrict(pos: Chess, san: string) {
  const m = [...pos.allDests()].flatMap(([from, tos]) => [...tos].map((to) => ({ from, to }))).find((x) => makeSan(pos, x) === san);
  if (!m) throw new Error(san);
  return m;
}

test("ChessDB's stale answers: dropped before the folder is read, they are asked; dropped after, they were read from memory", async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-stale-'));
  const now = Date.now();
  const fen = makeFen(Chess.default().toSetup());
  const record = `${JSON.stringify({ k: fenKey(fen), t: now - 60_000, v: { status: 'ok', moves: [{ uci: 'e2e4', san: 'e4', score: 30 }], t: now - 60_000 } })}\n`;
  const http = ((url: string) => Promise.resolve({ status: 200, ok: true, json: () => Promise.resolve(url.includes('queryall') ? { status: 'ok', moves: [{ uci: 'd2d4', san: 'd4', score: 35, rank: 2, note: '', winrate: '50' }] } : {}) })) as unknown as Http;
  writeFileSync(join(dir, 'chessdb.jsonl'), record);
  // The fault: the lookups opened, then the record dropped from the file (as `moves` did): still served, nothing asked.
  const early = createLookups({ cacheDir: dir, token: '', http, now: () => now, sleep: () => Promise.resolve() });
  writeFileSync(join(dir, 'chessdb.jsonl'), '');
  const served = await early.chessdb(fen);
  assert.equal(served?.moves?.[0]?.san, 'e4', 'the dropped answer read from memory');
  assert.equal(early.asked('chessdb').size, 0);
  // The fix's order: dropped first, then opened: asked, and counted as asked.
  writeFileSync(join(dir, 'chessdb.jsonl'), '');
  const late = createLookups({ cacheDir: dir, token: '', http, now: () => now, sleep: () => Promise.resolve() });
  const fresh = await late.chessdb(fen);
  assert.equal(fresh?.moves?.[0]?.san, 'd4');
  assert.ok(late.asked('chessdb').has(fenKey(fen)));
  assert.deepEqual(late.counts().chessdb, { cache: 0, asked: 1 });
});

test("ChessDB's counts in moves: every number named by what it counts", () => {
  const text = chessdbCountsText({ positions: 40, ours: 22, cache: 30, asked: 10, staleAsked: 6, staleHere: 6, unanswered: 0, offline: false, dropped: 85 });
  assert.equal(text, "ChessDB at 40 position(s) of the part (22 where we move, 18 where the opponent moves): 30 answered from the cache, 10 asked (6 because an exploration had made the cached answer stale, 4 not in the cache); dropped as stale before the run: 85 record(s) of the cache folder (any position, ChessDB's stored lines included), at 6 of the part's positions");
  assert.match(chessdbCountsText({ positions: 5, ours: 3, cache: 3, asked: 0, staleAsked: 0, staleHere: 2, unanswered: 2, offline: true, dropped: 2 }), /--chessdb-offline: nothing asked, 2 without an answer in the cache \(2 of the part's positions had theirs dropped as stale\)/);
});

// One position by two move orders: 1. e4 d5 2. exd5 Qxd5 3. Nc3 Qa5 4. d4 Nf6 and 4. Nf3 Nf6 5. d4 (transposed; the clocks differ).
const ORDER_A = '1. e4 d5 2. exd5 Qxd5 3. Nc3 Qa5 4. d4 Nf6 5. Nf3';
const ORDER_B = '1. e4 d5 2. exd5 Qxd5 3. Nc3 Qa5 4. Nf3 Nf6 5. d4';
const flag = (before: string, ours: string, others: string[], kind: MoveFlag['sources'][number]['kind'] = 'FLAG'): MoveFlag => ({ before, ours, where: 'tree', sources: [{ kind, text: 'test' }], others });

test('moves: one position by two move orders is one Practical position, and both rows read its result', () => {
  assert.equal(lineFenKey(ORDER_A), lineFenKey(ORDER_B), 'the same position');
  const a = flag(ORDER_A, 'c6', ['Bg4']);
  const b = flag(ORDER_B, 'c6', ['Bf5'], 'TWO');
  const positions = practicalPositions([a, b]);
  assert.equal(positions.length, 1, JSON.stringify(positions));
  assert.deepEqual(positions[0]!.candidates, ['c6', 'Bg4', 'Bf5']);
  assert.match(positions[0]!.label, /also TWO 1\. e4 d5 2\. exd5 Qxd5 3\. Nc3 Qa5 4\. Nf3 Nf6 5\. d4 c6 \(the same position by another move order\)/);
  // The report as practical.ts keeps it: one entry, the first order's line, the position's FEN.
  const pos = Chess.default();
  for (const san of sansOf(ORDER_A)) pos.play(parseSanStrict(pos, san));
  const report: PracticalPosition[] = [{ line: ORDER_A, fen: makeFen(pos.toSetup()), candidates: [{ san: 'c6', value: 60, games: 500 }, { san: 'Bg4', value: 58, games: 300 }, { san: 'Bf5', value: 52, games: 200 }] }];
  const rows = moveRows([a, b], { report5: report });
  assert.deepEqual(rows.map((r) => r.reading), ['KEEP', 'KEEP'], 'the second order no longer NOT RUN');
  assert.equal(rows[1]!.p5?.other, 'Bg4');
});

test('moves: an UNVALUED candidate shows what Practical said, read as UNVALUED, never NOT RUN', () => {
  const f = flag('1. e4 d5 2. exd5 Qxd5 3. Nc3', 'Qa5', ['Qd6']);
  const pos = Chess.default();
  for (const san of sansOf(f.before)) pos.play(parseSanStrict(pos, san));
  const report: PracticalPosition[] = [{ line: f.before, fen: makeFen(pos.toSetup()), candidates: [{ san: 'Qa5', value: 55.2, games: 900, unvalued: 0.4 }, { san: 'Qd6', value: 57.9, games: 700 }] }];
  const [row] = moveRows([f], { report5: report });
  assert.equal(row!.reading, 'UNVALUED');
  assert.match(row!.why, /Practical answered at depth 5 \(Qa5 55\.2 UNVALUED 40%, Qd6 57\.9\), but UNVALUED: Qa5 rests 40% on likely replies ChessDB gives no value/);
  const text = movesText([row!], { chapter: 'Test', moves: 1, settings: [] });
  assert.match(text, /1 flagged: 1 UNVALUED/);
  assert.match(text, /Practical: depth 5 Qa5 55\.2 UNVALUED 40%, Qd6 57\.9 \(no gap read: UNVALUED\)/);
  // Read at depth 7, unvalued at depth 5: the reading stands on depth 7, the other depth named.
  const report7: PracticalPosition[] = [{ ...report[0]!, candidates: [{ san: 'Qa5', value: 58, games: 900 }, { san: 'Qd6', value: 57.5, games: 700 }] }];
  const [both] = moveRows([f], { report5: report, report7 });
  assert.equal(both!.reading, 'KEEP');
  assert.match(both!.why, /Depth 5: UNVALUED: Qa5 rests 40%/);
});
