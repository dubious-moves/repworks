// An idea deck made for one chapter of a study with several (PLAN.md §5.246, "A deck for one chapter of a
// study"): audit.json's deck.chapters reads the deck check's repertoire from those chapters alone, and a move
// the explorer lists that leads into them by another order (one a chapter only notes as transposing) is added
// as a leaf with its share, so scripts/ideas/tree.ts passes its games on where it merges the position. Without
// deck.chapters the repertoire is what it always was. Synthetic lines; a stand-in server answers as the local
// explorer, nothing asks the network, no engine runs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { Chess, type Position } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import { positionKeyOf } from '../../../src/core/chess/positionKey.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { chapterFileText } from '../../../src/core/pgn/write.ts';
import type { Chapter } from '../../../src/core/study/model.ts';
import { parseAuditState } from '../../../scripts/audit/state.ts';
import { nodeAtSans, sansOf, visits } from '../../../scripts/audit/study.ts';
import { readRepertoire } from '../../../scripts/ideas/tree.ts';

const AUDIT = new URL('../../../scripts/audit/audit.ts', import.meta.url).pathname;
const ENV = { ...process.env, LICHESS_TOKEN: '', REPWORKS_EXPLORER: '', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const SID = 'Study001';
const key4 = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

function chapter(id: string, name: string, movetext: string): Chapter {
  const parsed = parseChapterFile(`[Event "Test: ${name}"]\n[StudyName "Test"]\n[ChapterName "${name}"]\n[Orientation "white"]\n\n${movetext} *\n`, id);
  if (!parsed.ok) throw new Error(parsed.reason);
  assert.deepEqual(parsed.notes, [], `the test's own PGN is legal: ${name}`);
  return parsed.chapter;
}

// 1... Nc6 2. Nf3 is kept only as a note: 2... e5 transposes into the main line. 1... d6 2. Nf3 ends too; its 2... e5 would
// transpose into 2... d6, but the explorer has no game of it there.
const MAIN = chapter('chMain01', 'Main', '1. e4 e5 (1... Nc6 2. Nf3 { 2... e5 transposes to 1. e4 e5 2. Nf3 Nc6 }) (1... d6 2. Nf3) 2. Nf3 Nc6 (2... d6 3. d4) 3. Bc4 Bc5 (3... Nf6 4. d3) 4. c3');
const SIDE = chapter('chSide01', 'Side', '1. d4 d5 2. c4');

const after = (sans: string): Position => {
  const pos = Chess.default();
  for (const san of sansOf(sans)) pos.play(parseSan(pos, san)!);
  return pos;
};

// The explorer's games where the test fixes them; elsewhere each move the chapters play there 10 times, a line's end none.
const GAMES = new Map<string, Record<string, number>>([
  [key4(makeFen(after('1. e4').toSetup())), { e5: 60, Nc6: 20, d6: 20 }],
  [key4(makeFen(after('1. e4 e5 2. Nf3').toSetup())), { Nc6: 70, d6: 30 }],
  [key4(makeFen(after('1. e4 Nc6 2. Nf3').toSetup())), { e5: 28, d6: 50, d5: 22 }],
  [key4(makeFen(after('1. e4 d6 2. Nf3').toSetup())), { Nf6: 40, e5: 0 }],
]);

async function standIn(chapters: readonly Chapter[]): Promise<{ address: string; close(): Promise<void> }> {
  const played = new Map<string, Set<string>>();
  for (const c of chapters) for (const v of visits(c)) played.set(key4(makeFen(v.before.toSetup())), (played.get(key4(makeFen(v.before.toSetup()))) ?? new Set()).add(v.node.san));
  const server: Server = createServer((req: IncomingMessage, res: ServerResponse) => {
    const u = new URL(req.url ?? '/', 'http://x');
    if (u.pathname === '/info') return res.end(JSON.stringify({ id: 'test.pgn@1', source: 'test.pgn', created: '2026-12-03T00:00:00Z', filter: { speeds: ['blitz', 'rapid', 'classical'], ratings: [1600, 1800, 2000, 2200, 2500] }, plies: 40, minGames: 1, positions: 1, games: 1 }));
    if (u.pathname === '/lichess') {
      const fen = u.searchParams.get('fen') ?? '';
      const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
      const counts = GAMES.get(key4(fen)) ?? Object.fromEntries([...(played.get(key4(fen)) ?? [])].map((san) => [san, 10]));
      const moves = Object.entries(counts).map(([san, n]) => ({ uci: makeUci(parseSan(pos, san)!), san, white: n, draws: 0, black: 0 }));
      return res.end(JSON.stringify({ white: moves.reduce((t, m) => t + m.white, 0), draws: 0, black: 0, moves }));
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

/** A data repo with both chapters, audit.json naming the stand-in and `deck`. */
function studyRepo(dir: string, explorer: string, deck?: Record<string, unknown>): string {
  const repo = join(dir, 'data');
  const file = (path: string, text: string) => {
    mkdirSync(join(repo, path, '..'), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  file('repworks.json', '{ "format": 1 }\n');
  file(`studies/${SID}/study.json`, `${JSON.stringify({ format: 1, id: SID, name: 'Test', kind: 'repertoire', chapters: [MAIN.id, SIDE.id] })}\n`);
  for (const c of [MAIN, SIDE]) file(`studies/${SID}/${c.id}.pgn`, chapterFileText(c));
  file(`notes/${SID}/audit.json`, `${JSON.stringify({ v: 1, study: SID, chapters: { chMain01: { depth: 2 }, chSide01: { depth: 2 } }, subtrees: {}, targets: {}, exceptions: [], flags: [], explorer, ...(deck ? { deck } : {}) })}\n`);
  spawnSync('git', ['-C', repo, 'init', '-q', '-b', 'main'], { env: ENV });
  spawnSync('git', ['-C', repo, 'add', '-A'], { env: ENV });
  spawnSync('git', ['-C', repo, 'commit', '-q', '-m', 'session: the study'], { env: ENV });
  return repo;
}

function run(args: string[]): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const c = spawn(process.execPath, [AUDIT, ...args], { env: ENV });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => c.kill('SIGKILL'), 60_000);
    c.stdout.on('data', (d) => (stdout += d));
    c.stderr.on('data', (d) => (stderr += d));
    c.on('close', (status) => {
      clearTimeout(timer);
      resolve({ status, stdout, stderr });
    });
  });
}

const readRep = (file: string): Chapter => {
  const p = parseChapterFile(readFileSync(file, 'utf8'), 'rep00000');
  if (!p.ok) throw new Error(p.reason);
  return p.chapter;
};

test('parseAuditState: deck.chapters is a non-empty list of chapter ids when given', () => {
  const base = { v: 1, study: SID, chapters: { chMain01: { depth: 2 } }, subtrees: {}, targets: {}, exceptions: [], flags: [] };
  const read = (chapters: unknown) => parseAuditState(JSON.stringify({ ...base, deck: { study: 'Deck0001', depth: 6, chapters } }));
  const ok = read(['chMain01']);
  assert.ok(ok.ok, JSON.stringify(ok));
  assert.deepEqual(ok.ok && ok.state.deck?.chapters, ['chMain01']);
  for (const bad of [[], [''], 'chMain01', [3]]) assert.deepEqual(read(bad), { ok: false, errors: ['deck.chapters must be a list of chapter ids'] }, JSON.stringify(bad));
  // Control: a deck without it is read as before.
  assert.ok(parseAuditState(JSON.stringify({ ...base, deck: { study: 'Deck0001', depth: 6 } })).ok);
});

// The repertoire `rep` wrote for this study before deck.chapters existed (both chapters, every Black move past the trunk with its
// share), as the code of that day wrote it (2026-12-03).
const BEFORE = `[Event "Test (merged)"]
[ChapterName "Test (merged)"]
[Orientation "white"]

1. e4 (1. d4 d5 { 100% } 2. c4) 1... e5 { 60% } (1... Nc6 { 20% } 2. Nf3 { 2... e5 transposes to 1. e4 e5 2. Nf3 Nc6 }) (1... d6 { 20% } 2. Nf3) 2. Nf3 Nc6 { 70% } (2... d6 { 30% } 3. d4) 3. Bc4 Bc5 { 50% } (3... Nf6 { 50% } 4. d3) 4. c3
`;

test('rep with deck.chapters: that chapter alone, its shares, and a leaf for a move order it only notes; without it, as before', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-deck-chapters-'));
  const srv = await standIn([MAIN, SIDE]);
  try {
    // Without deck.chapters: both chapters, no leaf added, byte for byte as before.
    const all = studyRepo(join(dir, 'all'), srv.address, { study: 'Deck0001', depth: 6 });
    const wrote = await run(['rep', all, '--study', SID, '--cache', join(dir, 'cache-all'), '--out', join(dir, 'all.pgn')]);
    assert.equal(wrote.status, 0, wrote.stdout + wrote.stderr);
    assert.equal(readFileSync(join(dir, 'all.pgn'), 'utf8'), BEFORE);
    const whole = readRep(join(dir, 'all.pgn'));
    assert.ok(nodeAtSans(whole, sansOf('1. d4 d5 2. c4')), 'the other chapter is in it');
    assert.equal(nodeAtSans(whole, sansOf('1. e4 Nc6 2. Nf3 e5')), undefined, 'no move order added');

    // With deck.chapters naming the main chapter.
    const one = studyRepo(join(dir, 'one'), srv.address, { study: 'Deck0001', depth: 6, chapters: ['chMain01'] });
    const got = await run(['rep', one, '--study', SID, '--cache', join(dir, 'cache-one'), '--out', join(dir, 'one.pgn')]);
    assert.equal(got.status, 0, got.stdout + got.stderr);
    assert.match(got.stdout, /\(chMain01 alone, deck\.chapters; 1 move order\(s\) they only note added with their shares\)/);
    const rep = readRep(join(dir, 'one.pgn'));
    assert.equal(nodeAtSans(rep, sansOf('1. d4')), undefined, 'the other chapter is not in it');
    const at = (line: string) => nodeAtSans(rep, sansOf(line))?.node;
    // 1. e4 is the trunk now (the chapter's only first move): no share; the replies to it carry theirs.
    assert.deepEqual([at('1. e4')!.comments, at('1. e4 e5')!.comments, at('1. e4 Nc6')!.comments, at('1. e4 e5 2. Nf3 Nc6')!.comments], [[], ['60%'], ['20%'], ['70%']]);
    // The note's move order, a leaf with its share; the explorer's moves that lead nowhere in the chapter, or with no games, are not added.
    const stub = at('1. e4 Nc6 2. Nf3 e5')!;
    assert.deepEqual([stub.comments, stub.children.length], [['28%'], 0]);
    assert.equal(at('1. e4 Nc6 2. Nf3 d6'), undefined);
    assert.equal(at('1. e4 Nc6 2. Nf3 d5'), undefined);
    assert.equal(at('1. e4 d6 2. Nf3 e5'), undefined, 'no games: no leaf');
    assert.equal(at('1. e4 d6 2. Nf3 Nf6'), undefined);
    assert.deepEqual(at('1. e4 Nc6 2. Nf3')!.comments, ['2... e5 transposes to 1. e4 e5 2. Nf3 Nc6'], 'the note is kept');

    // tree.ts merges the leaf's position with the chapter's own: its reach is the two orders' sum (0.6 × 0.7 + 0.2 × 0.28),
    // and it flows on below (3... Bc5, 10 of 20 games there).
    const tree = readRepertoire(readFileSync(join(dir, 'one.pgn'), 'utf8'));
    const reach = (line: string) => tree.positions.get(positionKeyOf(after(line)))!.reach;
    assert.ok(Math.abs(reach('1. e4 e5 2. Nf3 Nc6') - (0.6 * 0.7 + 0.2 * 0.28)) < 1e-9, String(reach('1. e4 e5 2. Nf3 Nc6')));
    assert.ok(Math.abs(reach('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5') - 0.5 * (0.6 * 0.7 + 0.2 * 0.28)) < 1e-9);
    assert.deepEqual(tree.positions.get(positionKeyOf(after('1. e4 e5 2. Nf3 Nc6')))!.paths.sort(), ['1. e4 Nc6 2. Nf3 e5', '1. e4 e5 2. Nf3 Nc6']);
  } finally {
    await srv.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('deck.chapters naming a chapter the study lacks: rep fails, check --deck is not run, each naming it', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-deck-chapters-'));
  const srv = await standIn([MAIN, SIDE]);
  try {
    const repo = studyRepo(dir, srv.address, { study: 'Deck0001', depth: 6, chapters: ['chMain01', 'chNope01'] });
    const rep = await run(['rep', repo, '--study', SID, '--cache', join(dir, 'cache'), '--out', join(dir, 'rep.pgn')]);
    assert.equal(rep.status, 2, rep.stdout + rep.stderr);
    assert.match(rep.stderr, /audit\.json's deck\.chapters names chNope01, which the study does not have/);
    const check = await run(['check', repo, '--study', SID, '--deck', '--cache', join(dir, 'cache')]);
    assert.equal(check.status, 1, check.stdout + check.stderr);
    assert.match(check.stdout, /not run: audit\.json's deck\.chapters names chNope01, which the study does not have\./);
  } finally {
    await srv.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
