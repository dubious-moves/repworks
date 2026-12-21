// The command's fixture for `audit.ts grow` and `compare` tests (auditGrow.test.ts, auditDepthTools.test.ts): a data repo
// with one chapter, a local explorer with made-up games, and practical.ts's stand-in with its table. Not a test file.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { Chess } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { makeSquare } from 'chessops/util';
import { fenKey } from '../../../src/core/explorer/search.ts';
import { chapterFileText } from '../../../src/core/pgn/write.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { positionAt } from '../../../scripts/audit/grow.ts';
import { sansOf } from '../../../scripts/audit/study.ts';

export const ROOT = new URL('../../../', import.meta.url).pathname;
export const AUDIT = join(ROOT, 'scripts', 'audit', 'audit.ts');
export const fen4 = (line: string) => fenKey(makeFen(positionAt(sansOf(line))!.toSetup()));

/** practical.ts's stand-in (REPWORKS_PRACTICAL): the rows of a table by position and depth, its report resumed as practical.ts resumes it. */
const STUB = `
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolvePosition } from ${JSON.stringify(join(ROOT, 'scripts', 'practical-lib.ts'))};
import { fenKey } from ${JSON.stringify(join(ROOT, 'src', 'core', 'explorer', 'search.ts'))};
const args = process.argv.slice(2);
const get = (k) => args[args.indexOf(k) + 1];
const depth = Number(get('--depth'));
const inputs = JSON.parse(readFileSync(get('--positions'), 'utf8'));
const table = JSON.parse(process.env.STUB_TABLE)[depth] ?? {};
const out = get('--out');
const report = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : { positions: [] };
let asked = 0;
for (const input of inputs) {
  const p = resolvePosition(input);
  if (report.positions.some((x) => fenKey(x.fen) === fenKey(p.fen) && p.candidates.every((c) => x.candidates.some((y) => y.san === c)))) continue;
  asked++;
  const rows = table[fenKey(p.fen)] ?? [];
  const cands = input.rows || !p.candidates.length ? [...rows] : rows.filter((r) => p.candidates.includes(r.san));
  report.positions.push({ label: p.label, line: p.line, fen: p.fen, key: 'stub' + depth, settings: '', autoRows: true, candidates: cands.map((c) => ({ state: 'value', depth, stopped: 'maxPly', games: 500, ...c })), requests: { explorer: 0, chessdb: 0, explorer429: 0, chessdb429: 0 }, seconds: 0, at: '' });
}
writeFileSync(out, JSON.stringify(report));
writeFileSync(get('--summary'), JSON.stringify({ positions: inputs.length, resumed: inputs.length - asked, asked, local: 0, explorer: 0, chessdb: 0, chessdbLimited: 0, code: 0 }));
appendFileSync(process.env.STUB_LOG, JSON.stringify({ depth, asked, inputs, reuse: args.flatMap((a, i) => (a === '--reuse' ? [args[i + 1]] : [])) }) + '\\n');
`;

export function runAsync(args: string[], env: NodeJS.ProcessEnv, ms = 150_000): Promise<{ status: number | null; stdout: string; stderr: string }> {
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

/** A data repo with one chapter, a local explorer with made-up games, and the stand-in's table: the fixture of the command's test (and of a run by hand with the judge). */
/**
 * Beside the named shapes: `movetext` (the chapter's moves in its place), `games` (more games by line), `studies` (more
 * studies of the data repo, each one chapter: their id, name and moves), `corrections` (notes/<sid>/corrections.md) and
 * `message` (the commit's: "session: the study" by default).
 */
export async function growFixture(dir: string, o: { badEnd?: boolean; choice?: boolean; branch?: boolean; plain?: boolean; rootNote?: boolean; movetext?: string; games?: Record<string, Record<string, number>>; studies?: { sid: string; name: string; movetext: string }[]; corrections?: string; message?: string } = {}) {
  const games: Record<string, Record<string, number>> = {
    '1. d4': { d5: 600, Nf6: 400 },
    '1. d4 d5 2. c4': { e6: 600, c6: 300, dxc4: 100 },
    '1. d4 d5 2. c4 e6 3. Nc3': { Nf6: 800, c6: 200 },
    '1. d4 d5 2. c4 c6 3. Nf3': { Nf6: 1000 },
    // A line end that scores badly (`badEnd`): 4. Nc3 after 2... c6 3. Nf3 Nf6, White 40% on 1,000 games, its only reply in
    // the games 4... e6 (4%, narrow: our move alone, in a comment) until the deciding loop carries the end on by it.
    ...(o.badEnd ? { '1. d4 d5 2. c4 c6 3. Nf3 Nf6 4. Nc3': { e6: 40 }, '1. d4 d5 2. c4 c6 3. Nf3 Nf6 4. Nc3 e6 5. Bg5': { Be7: 500 } } : {}),
    // `branch`: after his alternative 2. c4, 2... Nf6 (30%) is met by 3. Nf3, the position of the main branch's line end.
    ...(o.branch ? { '1. d4 d5 2. c4': { e6: 500, Nf6: 300, c6: 200 } } : {}),
    // `plain` (§5.296): the replies after the study's one move 2. Nf3, which its line meets with 2... Nf6 3. c4.
    ...(o.plain ? { '1. d4 d5 2. Nf3': { Nf6: 700, c5: 200, e6: 100 } } : {}),
    // `rootNote` (polish-bb4-2026-12-20): the root 1. d4 d5 2. Nf3 Nf6 is met by 1... Nf6 2. Nf3 d5 as well, by a note.
    ...(o.rootNote ? { '1. d4 d5 2. Nf3': { Nf6: 700, c5: 200, e6: 100 }, '1. d4 Nf6 2. Nf3': { d5: 500, g6: 500 }, '1. d4 d5 2. Nf3 Nf6 3. Bf4': { e6: 600, c5: 400 } } : {}),
    ...(o.games ?? {}),
  };
  // Games the moves listed do not account for (the total above their sum), and White's share of the results: by line.
  const totals: Record<string, { total: number; white: number }> = o.badEnd ? { '1. d4 d5 2. c4 c6 3. Nf3 Nf6 4. Nc3': { total: 1000, white: 0.4 } } : {};
  const byFen = new Map(Object.entries(games).map(([line, v]) => [fen4(line), v]));
  const totalsByFen = new Map(Object.entries(totals).map(([line, v]) => [fen4(line), v]));
  const server: Server = createServer((req, res) => {
    const u = new URL(req.url ?? '/', 'http://x');
    if (u.pathname === '/info') return res.end(JSON.stringify({ id: 'grow-test@1', source: 'test.pgn', created: '2026-12-15T00:00:00Z', filter: { speeds: ['blitz', 'rapid', 'classical'], ratings: [1600, 1800, 2000, 2200, 2500] }, plies: 40, minGames: 1, positions: 1, games: 1 }));
    const pos = parseFen(u.searchParams.get('fen') ?? '');
    const at = pos.isOk ? Chess.fromSetup(pos.value).unwrap() : undefined;
    const hit = byFen.get(fenKey(u.searchParams.get('fen') ?? ''));
    const moves = Object.entries(hit ?? {}).map(([san, n]) => {
      const m = at ? parseSan(at, san) : undefined;
      return { uci: m && 'from' in m ? `${makeSquare(m.from)}${makeSquare(m.to)}` : '', san, white: Math.round(n * 0.55), draws: 0, black: n - Math.round(n * 0.55), averageRating: 2000 };
    });
    const t = totalsByFen.get(fenKey(u.searchParams.get('fen') ?? ''));
    const total = t?.total ?? moves.reduce((a, m) => a + m.white + m.black, 0);
    const w = t?.white ?? 0.55;
    return res.end(JSON.stringify({ white: Math.round(total * w), draws: 0, black: total - Math.round(total * w), moves }));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const env = { ...process.env, LICHESS_TOKEN: '', REPWORKS_EXPLORER: '', REPWORKS_EXIT_WATCHDOG_MS: '', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
  const repo = join(dir, 'data');
  const sid = 'Study001';
  const file = (path: string, text: string) => {
    mkdirSync(join(repo, path, '..'), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  // Today: 2. Nf3 against 1... d5. The system: 2. c4.
  // `choice`: two moves of ours after 1... d5 (a choice, §5.283), 2. Nf3 and 2. Bf4.
  // `branch`: the shape of oo-replies-2026-12-17 (5... c5 6. g4, his alternative 6. O-O-O with his lines below it, and 6.
  // O-O-O Nc6 7. g4 meeting 6. g4 Nc6 7. O-O-O, a line end): a choice after 1... d5, 2. Nf3 (main, ending on 3. c4) and his
  // 2. c4 with 2... e6 3. Nc3 and 2... Nf6 3. Nf3, the position of 2. Nf3 Nf6 3. c4.
  const movetext = o.movetext !== undefined
    ? o.movetext
    : o.rootNote
    ? '1. d4 d5 (1... Nf6 2. Nf3 d5 {transposes to 1. d4 d5 2. Nf3 Nf6}) 2. Nf3 Nf6 3. c4 e6 4. Nc3'
    : o.branch
    ? '1. d4 d5 (1... Nf6 2. c4) 2. Nf3 (2. c4 {Not sure: Nf3 or c4?} e6 (2... Nf6 3. Nf3) 3. Nc3 {Against ...Nf6, Bg5.}) Nf6 3. c4 {...e6 is met by Nc3.}'
    : o.choice ? '1. d4 d5 (1... Nf6 2. c4) 2. Nf3 (2. Bf4 Nf6 3. e3) Nf6 3. c4' : '1. d4 d5 (1... Nf6 2. c4) 2. Nf3 Nf6 3. c4';
  const parsed = parseChapterFile(`[Event "Test: Main"]\n[StudyName "Test"]\n[ChapterName "Main"]\n[Orientation "white"]\n\n${movetext} *\n`, 'chMain01');
  if (!parsed.ok) throw new Error(parsed.reason);
  file('repworks.json', '{ "format": 1 }\n');
  file(`studies/${sid}/study.json`, `${JSON.stringify({ format: 1, id: sid, name: 'Test', kind: 'repertoire', chapters: ['chMain01'] })}\n`);
  file(`studies/${sid}/chMain01.pgn`, chapterFileText(parsed.chapter));
  file(`notes/${sid}/audit.json`, `${JSON.stringify({ v: 1, study: sid, chapters: { chMain01: { depth: 2 } }, subtrees: {}, targets: {}, exceptions: [], flags: [], explorer: address, practical: ['--no-equal'] })}\n`);
  if (o.corrections !== undefined) file(`notes/${sid}/corrections.md`, o.corrections);
  for (const st of o.studies ?? []) {
    const cid = `ch${st.sid.slice(0, 6)}`;
    const p = parseChapterFile(`[Event "${st.name}: Main"]\n[StudyName "${st.name}"]\n[ChapterName "Main"]\n[Orientation "white"]\n\n${st.movetext} *\n`, cid);
    if (!p.ok) throw new Error(p.reason);
    file(`studies/${st.sid}/study.json`, `${JSON.stringify({ format: 1, id: st.sid, name: st.name, kind: 'repertoire', chapters: [cid] })}\n`);
    file(`studies/${st.sid}/${cid}.pgn`, chapterFileText(p.chapter));
  }
  spawnSync('git', ['-C', repo, 'init', '-q'], { env });
  spawnSync('git', ['-C', repo, 'add', '-A'], { env });
  spawnSync('git', ['-C', repo, 'commit', '-q', '-m', o.message ?? 'session: the study'], { env });
  const stub = join(dir, 'stub-practical.mjs');
  writeFileSync(stub, STUB);
  const table = {
    5: {
      [fen4('1. d4 d5')]: [{ san: 'c4', value: 58, cdb: 20 }, { san: 'Nf3', value: 54, cdb: 15 }],
      [fen4('1. d4 d5 2. c4 e6')]: [{ san: 'Nc3', value: 57, cdb: 20 }, { san: 'Nf3', value: 56, cdb: 20 }],
      [fen4('1. d4 d5 2. c4 c6')]: [{ san: 'Nf3', value: 57, cdb: 20 }],
      [fen4('1. d4 d5 2. c4 dxc4')]: [{ san: 'e3', value: 56, cdb: 20 }],
      [fen4('1. d4 d5 2. c4 Nf6')]: [{ san: 'Nc3', value: 57, cdb: 20 }, { san: 'Nf3', value: 56, cdb: 20 }],
      [fen4('1. d4 d5 2. c4 e6 3. Nc3 Nf6')]: [{ san: 'Bg5', value: 58, cdb: 20 }],
      [fen4('1. d4 d5 2. c4 e6 3. Nc3 c6')]: [{ san: 'e4', value: 57, cdb: 20 }],
      [fen4('1. d4 d5 2. c4 c6 3. Nf3 Nf6')]: [{ san: 'Nc3', value: 56, cdb: 20 }],
      [fen4('1. d4 d5 2. c4 c6 3. Nf3 Nf6 4. Nc3 e6')]: [{ san: 'Bg5', value: 55, cdb: 20 }],
      [fen4('1. d4 d5 2. c4 c6 3. Nf3 Nf6 4. Nc3 e6 5. Bg5 Be7')]: [{ san: 'e3', value: 54, cdb: 20 }],
      [fen4('1. d4 d5 2. Nf3 Nf6')]: [{ san: 'Bf4', value: 58, cdb: 20 }, { san: 'c4', value: 57, cdb: 20 }],
      [fen4('1. d4 d5 2. Nf3 c5')]: [{ san: 'e3', value: 56, cdb: 20 }],
      [fen4('1. d4 d5 2. Nf3 e6')]: [{ san: 'Bf4', value: 56, cdb: 20 }],
      [fen4('1. d4 d5 2. Nf3 Nf6 3. Bf4 e6')]: [{ san: 'e3', value: 57, cdb: 20 }],
      [fen4('1. d4 d5 2. Nf3 Nf6 3. Bf4 c5')]: [{ san: 'e3', value: 56, cdb: 20 }],
    },
    7: { [fen4('1. d4 d5 2. c4 e6')]: [{ san: 'Nc3', value: 57.5, cdb: 20 }, { san: 'Nf3', value: 56, cdb: 20 }] },
  };
  const log = join(dir, 'stub.log');
  return { repo, sid, env: { ...env, REPWORKS_PRACTICAL: stub, STUB_TABLE: JSON.stringify(table), STUB_LOG: log }, log, close: () => {
    server.closeAllConnections();
    return new Promise<void>((r) => server.close(() => r()));
  } };
}

