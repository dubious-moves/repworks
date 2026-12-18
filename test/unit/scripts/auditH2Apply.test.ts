// The faults the batch h2-apply-2026-12-16 found (PLAN.md §5.289, its report's sections 4 and 7): apply and check took a note's
// home in a paused chapter and wrote a chapter the ops did not name; grow could not extend a line past the games, and its stop
// ended in a libuv assertion on Windows; practical.ts stopped on a transient Windows file error.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { chapterFileText } from '../../../src/core/pgn/write.ts';
import type { Chapter } from '../../../src/core/study/model.ts';
import { transposeNotes } from '../../../scripts/audit/study.ts';

const ROOT = new URL('../../../', import.meta.url).pathname;
const AUDIT = join(ROOT, 'scripts', 'audit', 'audit.ts');
const ENV = { ...process.env, LICHESS_TOKEN: '', REPWORKS_EXPLORER: '', REPWORKS_EXIT_WATCHDOG_MS: '', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };

function chapter(id: string, name: string, movetext: string): Chapter {
  const parsed = parseChapterFile(`[Event "Trials: ${name}"]\n[StudyName "Trials"]\n[ChapterName "${name}"]\n[Orientation "white"]\n\n${movetext} *\n`, id);
  if (!parsed.ok) throw new Error(parsed.reason);
  assert.deepEqual(parsed.notes, [], `the test's own PGN is legal: ${name}`);
  return parsed.chapter;
}

function run(file: string, args: readonly string[], env: NodeJS.ProcessEnv = ENV): Promise<{ status: number | null; stdout: string; stderr: string }> {
  const c = spawn(process.execPath, [file, ...args], { env });
  let stdout = '';
  let stderr = '';
  c.stdout.on('data', (d) => (stdout += d));
  c.stderr.on('data', (d) => (stderr += d));
  return new Promise((resolve) => c.on('close', (status) => resolve({ status, stdout, stderr })));
}

/** A data repo with one study of `chapters`, in that order, and `paused` chapters paused whole in the progress log. */
function studyRepo(dir: string, chapters: readonly Chapter[], paused: readonly string[]): { repo: string; sid: string } {
  const repo = join(dir, 'data');
  const sid = 'Study001';
  const file = (path: string, text: string) => {
    mkdirSync(join(repo, path, '..'), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  file('repworks.json', '{ "format": 1 }\n');
  file(`studies/${sid}/study.json`, `${JSON.stringify({ format: 1, id: sid, name: 'Trials', kind: 'repertoire', chapters: chapters.map((c) => c.id) })}\n`);
  for (const c of chapters) file(`studies/${sid}/${c.id}.pgn`, chapterFileText(c));
  file(`notes/${sid}/audit.json`, `${JSON.stringify({ v: 1, study: sid, chapters: Object.fromEntries(chapters.map((c) => [c.id, { depth: 2 }])), subtrees: {}, targets: {}, exceptions: [], flags: [] })}\n`);
  // A line mark covers every line of its chapter whose moves start with the mark's (src/core/train/paused.ts): "Nc3" is all of it.
  file('progress/dev00001/2026-12-16.jsonl', paused.map((cid, i) => JSON.stringify({ v: 1, n: i + 1, t: '2026-12-16T12:14:04.722Z', k: 'line', card: `l|${sid}|${cid}|Nc3`, mark: 'paused' })).join('\n') + '\n');
  spawnSync('git', ['-C', repo, 'init', '-q', '-b', 'main'], { env: ENV });
  spawnSync('git', ['-C', repo, 'add', '-A'], { env: ENV });
  spawnSync('git', ['-C', repo, 'commit', '-q', '-m', 'session: the study'], { env: ENV });
  return { repo, sid };
}

/* ------------------------------------------------------------------ 4. a note's home, and the chapters apply writes */

// The case: H1 first in study order, every line paused, a copy of H2 with more below the meeting (7. h4 c5 8. h5 cxd4 ...); both
// reach it by 5... O-O 6. h4 Bxf4 7. Qxf4 too, ending in a note. H2's note points into H2; H1's into H2 (where it is drilled).
const P = '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3';
const AT = `${P} Bxf4 6. Qxf4 O-O 7. h4`;
const H1 = () => chapter('oHzctMH1', 'h4 plan: H1', `${P} Bxf4 (5... O-O 6. h4 Bxf4 7. Qxf4 {transposes to ${AT} (chapter h4 plan: H2)}) 6. Qxf4 O-O 7. h4 c5 8. h5 cxd4 9. exd4 Nc6 10. Nf3`);
const H2 = () => chapter('NNBKzmah', 'h4 plan: H2', `${P} Bxf4 (5... O-O 6. h4 Bxf4 7. Qxf4 {transposes to ${AT}}) 6. Qxf4 O-O 7. h4 c5 8. h5`);

test('a note\'s home: a place not paused, then the note\'s own chapter, then the most moves below it, then study order', () => {
  const paused = (c: Chapter) => c.id === 'oHzctMH1';
  // As before (no marks): H2's note is right by its own chapter now; H1's, by its own chapter, would point into H1.
  const plain = transposeNotes([H1(), H2()]);
  assert.deepEqual(plain.stale.map((n) => [n.chapter, n.now]), [['h4 plan: H1', `transposes to ${AT}`]]);
  // H1 paused: H2 is the home of both notes, whatever H1's size or place in the study.
  const marked = transposeNotes([H1(), H2()], false, [], { paused });
  assert.deepEqual([marked.stale, marked.dead], [[], []]);
  // The old order (the most moves below, then the first chapter) took H1 for H2's own note: the fault.
  const both = [H1(), H2()];
  const fixed = transposeNotes(both, true, [], { paused, only: new Set(['NNBKzmah']) });
  assert.deepEqual(fixed.stale, []);
  assert.match(both[1]!.root.children[0]!.children[0]!.children[0]!.children[0]!.children[0]!.children[0]!.children[0]!.children[0]!.children[0]!.children[1]!.children[0]!.children[0]!.children[0]!.comments[0]!, /^transposes to 1\. Nc3 .* 7\. h4$/);
  // Two places neither paused: the note's own chapter first.
  const twoLive = transposeNotes([H1(), H2()], false, [], {});
  assert.equal(twoLive.stale.length, 1, 'only H1\'s note, which names H2 though H1 goes on itself');
});

test('apply writes only the chapters its ops name; a note it would change in another chapter refuses it; check reads the paused chapter last', { timeout: 120_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-h2apply-'));
  try {
    const { repo, sid } = studyRepo(dir, [H1(), H2()], ['oHzctMH1']);
    const h1Text = readFileSync(join(repo, 'studies', sid, 'oHzctMH1.pgn'), 'utf8');
    // Ops naming H2 alone: one line added. H2's note stays pointing into H2, H1 is not written.
    const ops = join(dir, 'ops.json');
    writeFileSync(ops, JSON.stringify({ chapter: 'h4 plan: H2', lines: [`${AT} a6 8. h5`] }));
    const ok = await run(AUDIT, ['apply', repo, '--study', sid, '--ops', ops, '--dry-run']);
    assert.equal(ok.status, 0, ok.stdout + ok.stderr);
    assert.doesNotMatch(ok.stdout, /note rewritten/, 'no note pointed into the paused H1');
    assert.match(ok.stdout, /Dry run: would write 1 chapter file\(s\)/);
    // check: both notes right, H1 paused.
    const chk = await run(AUDIT, ['check', repo, '--study', sid]);
    assert.match(chk.stdout, /transposition notes.*2 notes \(0 into another repertoire study of the side, read there\), 0 pointing to the wrong place/);

    // Ops that cut H2's 7. h4: H1's note (into H2) would lead into H1 now, a chapter the ops do not name: refused, nothing written.
    const cut = join(dir, 'cut.json');
    writeFileSync(cut, JSON.stringify({ chapter: 'h4 plan: H2', cut: [{ at: AT, mode: 'node' }], lines: [`${AT.replace(/ 7\. h4$/, '')} 7. Nf3`] }));
    const no = await run(AUDIT, ['apply', repo, '--study', sid, '--ops', cut, '--dry-run']);
    assert.equal(no.status, 1, no.stdout + no.stderr);
    assert.match(no.stdout, /NOTHING WRITTEN: the ops would change 1 "transposes to" note\(s\) in chapters they do not name/);
    assert.match(no.stdout, /5\. Qf3 O-O 6\. h4 Bxf4 7\. Qxf4 \(h4 plan: H1\): "transposes to .*\(chapter h4 plan: H2\)" would become "transposes to .* 7\. h4"/);
    // Named (an entry with only its chapter): applied, both files written, H1's note rewritten into H1 and H2's into H1.
    writeFileSync(cut, JSON.stringify([{ chapter: 'h4 plan: H2', cut: [{ at: AT, mode: 'node' }], lines: [`${AT.replace(/ 7\. h4$/, '')} 7. Nf3`] }, { chapter: 'h4 plan: H1' }]));
    const yes = await run(AUDIT, ['apply', repo, '--study', sid, '--ops', cut, '--dry-run']);
    assert.equal(yes.status, 0, yes.stdout + yes.stderr);
    assert.match(yes.stdout, /note rewritten at .* \(h4 plan: H1\): transposes to .* 7\. h4$/m);
    assert.match(yes.stdout, /Dry run: would write 2 chapter file\(s\)/);
    assert.equal(readFileSync(join(repo, 'studies', sid, 'oHzctMH1.pgn'), 'utf8'), h1Text, 'a dry run writes nothing');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/* ------------------------------------------------------------------ 3. a write Windows refuses for a moment */

import { retrying, RETRY_PAUSES_MS, TRANSIENT_CODES } from '../../../scripts/fsretry.ts';

const refusal = (code: string, path = 'C:\\work\\since\\practical\\p3-screen_out.json') => Object.assign(new Error(`${code}: unknown error, open '${path}'`), { code, errno: -4094, syscall: 'open', path });

test('a write refused with UNKNOWN, EBUSY, EPERM or EACCES is tried again after a pause; another error at once; the last one thrown when the pauses run out', () => {
  assert.deepEqual([...TRANSIENT_CODES].sort(), ['EACCES', 'EBUSY', 'EPERM', 'EUNKNOWN', 'UNKNOWN']);
  // The PC's case: practical.ts's report refused twice (UNKNOWN, then EBUSY), then written.
  const slept: number[] = [];
  const told: string[] = [];
  let tries = 0;
  const out = retrying('writing p3-screen_out.json', () => {
    tries++;
    if (tries === 1) throw refusal('UNKNOWN');
    if (tries === 2) throw refusal('EBUSY');
    return 'written';
  }, { sleep: (ms) => slept.push(ms), told: (t) => told.push(t) });
  assert.equal(out, 'written');
  assert.deepEqual(slept, RETRY_PAUSES_MS.slice(0, 2));
  assert.deepEqual(told, ['note: writing p3-screen_out.json was refused (UNKNOWN, EBUSY) and went through on try 3 (a file held for a moment, as a virus scanner or the indexer does)']);
  // Never let go: every pause, then the last refusal, with how long it was tried.
  slept.length = 0;
  assert.throws(() => retrying('writing x', () => { throw refusal('EPERM'); }, { sleep: (ms) => slept.push(ms), told: () => assert.fail('not told') }), (e: Error & { code?: string }) => e.code === 'EPERM' && /tried 6 times over 3850 ms\)$/.test(e.message));
  assert.deepEqual(slept, [...RETRY_PAUSES_MS]);
  // Not transient (a folder that is not there): thrown at once, untouched.
  slept.length = 0;
  assert.throws(() => retrying('writing x', () => { throw refusal('ENOENT'); }, { sleep: (ms) => slept.push(ms) }), (e: Error) => !/tried/.test(e.message));
  assert.deepEqual(slept, []);
  // No refusal: nothing said.
  assert.equal(retrying('writing x', () => 1, { told: () => assert.fail('not told') }), 1);
});

test('practical.ts and audit.ts take every write, append and rename of theirs from the retrying helper, none from node:fs', () => {
  for (const f of ['scripts/practical.ts', 'scripts/practical-lib.ts', 'scripts/audit/audit.ts']) {
    const text = readFileSync(join(ROOT, f), 'utf8');
    const fromFs = /import \{([^}]*)\} from 'node:fs';/.exec(text)?.[1] ?? '';
    for (const name of ['writeFileSync', 'appendFileSync', 'renameSync']) assert.doesNotMatch(fromFs, new RegExp(`\\b${name}\\b`), `${f} imports ${name} from node:fs`);
    assert.match(text, /from '\.\.?\/(\.\.\/)?fsretry\.ts';/, f);
  }
});

/* ------------------------------------------------------------------ 1. a root past the games */

import { makeFen } from 'chessops/fen';
import { pastGamesText, reachPastGames } from '../../../scripts/audit/growrun.ts';
import { lineOfPath, positionAt } from '../../../scripts/audit/grow.ts';
import { sansOf } from '../../../scripts/audit/study.ts';
import type { CompactExplorer } from '../../../src/core/explorer/providers.ts';

// The first of the four line ends of report §3: his line ended on Black's 10... c6, and no game reaches 9... Nxg4.
const R1 = sansOf('1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3 O-O 6. h4 h6 7. g4 Bxf4 8. exf4 e5 9. dxe5 Nxg4 10. O-O-O c6');
const fenAt = (n: number) => makeFen(positionAt(R1.slice(0, n))!.toSetup());
const answer = (total: number, moves: [string, number][]): CompactExplorer => ({ total, white: total, draws: 0, black: 0, moves: moves.map(([san, n]) => ({ uci: '', san, games: n, white: n, draws: 0, black: 0 })) });

test('a root no game reaches: the line the games reach times Maia\'s likelihood of each opponent\'s move after it, as deep mode reads a reply under the thin bar', async () => {
  // The games reach 9. dxe5 (1 in 3,000 over every order), 12 games after it (under the thin bar of 20), none with 9... Nxg4.
  const upTo = R1.indexOf('Nxg4');
  const reachOf = (prefix: readonly string[]) => (prefix.length <= upTo ? 1 / 3000 : 0);
  const games = new Map<string, CompactExplorer>([[fenAt(upTo), answer(12, [['Nd7', 8], ['Qe7', 4]])]]);
  const maia = new Map<string, { san: string; prob: number }[]>([
    [fenAt(upTo), [{ san: 'Nd7', prob: 0.5 }, { san: 'Nxg4', prob: 0.25 }]],
    [fenAt(upTo + 2), [{ san: 'c6', prob: 0.4 }, { san: 'Nc6', prob: 0.3 }]],
  ]);
  const asked: string[] = [];
  const ports = { games: async (fen: string) => games.get(fen), likely: async (fen: string, path: readonly string[]) => (asked.push(lineOfPath(path)), maia.get(fen)) };
  const p = (await reachPastGames(R1, 'white', reachOf, ports, 20))!;
  assert.ok(Math.abs(p.reach - (1 / 3000) * 0.25 * 0.4) < 1e-15, String(p.reach));
  assert.deepEqual(p.games, { line: lineOfPath(R1.slice(0, upTo)), reach: 1 / 3000 });
  assert.deepEqual(p.steps.map((s) => [s.move, s.share, s.by]), [['9... Nxg4', 0.25, 'Maia'], ['10... c6', 0.4, 'Maia']]);
  assert.deepEqual(asked, [lineOfPath(R1.slice(0, upTo)), lineOfPath(R1.slice(0, upTo + 2))], 'Maia asked with the moves before');
  assert.equal(pastGamesText(p, 'Maia 3 (23M, with history) at 2000'), `no game reaches it: its reach is that of ${lineOfPath(R1.slice(0, upTo))} (1 in 3,000, the games) times 9... Nxg4 25.0% × 10... c6 40.0%, each Maia 3 (23M, with history) at 2000's likelihood, as deep mode reads a reply under the thin bar`);
  // 20 games or more where the move was played: the games' share there, Maia's after.
  games.set(fenAt(upTo), answer(40, [['Nd7', 30], ['Nxg4', 10]]));
  const q = (await reachPastGames(R1, 'white', reachOf, ports, 20))!;
  assert.deepEqual(q.steps.map((s) => [s.move, s.share, s.by]), [['9... Nxg4', 0.25, 'games'], ['10... c6', 0.4, 'Maia']]);
  // The games on the way not known: none (grow stops in words, as before).
  assert.equal(await reachPastGames(R1, 'white', () => Number.NaN, ports, 20), undefined);
  // Maia not to hand: none.
  assert.equal(await reachPastGames(R1, 'white', reachOf, { games: ports.games }, 20), undefined);
  // A move Maia gives no chance: reach 0 (grow says which).
  maia.set(fenAt(upTo + 2), [{ san: 'Nc6', prob: 1 }]);
  assert.equal((await reachPastGames(R1, 'white', reachOf, ports, 20))!.reach, 0);
});

/* ------------------------------------------------------------------ 2. a stop ends in words, what it opened let go in order */

test('grow stopped early (the games missing): exit 2 in words, no stack; the lookups, engines, Maia and fetch let go in order before Node ends', { timeout: 120_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-h2stop-'));
  try {
    const { repo, sid } = studyRepo(dir, [H2()], []);
    // audit.json as the trial study's: the flags every Practical run carries.
    const state = JSON.parse(readFileSync(join(repo, 'notes', sid, 'audit.json'), 'utf8'));
    writeFileSync(join(repo, 'notes', sid, 'audit.json'), `${JSON.stringify({ ...state, practical: ['--maia'] })}\n`);
    const root = `${P} Bxf4 6. Qxf4 O-O 7. h4 c5 8. h5 cxd4`;
    const r = await run(AUDIT, ['grow', repo, '--study', sid, '--chapter', 'h4 plan: H2', '--line', root, '--dir', join(dir, 'w'), '--cache', join(dir, 'cache'), '--offline'], { ...ENV, REPWORKS_EXIT_TRACE: '1' });
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.match(r.stderr, /grow: the reach of 1\. Nc3 .* 8\. h5 cxd4 is not known \(the games on a way into it are missing\): run without --offline/);
    assert.doesNotMatch(r.stderr, /\n\s+at /, 'no stack');
    const order = [...r.stderr.matchAll(/^exit: letting go of (.*)$/gm)].map((m) => m[1]);
    assert.deepEqual(order, ['the Practical runs it started (practical.ts)', "the lookups (the explorer, ChessDB, the local gate's timers)", "the engines' processes", "Maia's session", "fetch's open sockets"]);
    // The stop's words come before the ending, which comes last.
    assert.ok(r.stderr.indexOf('is not known') < r.stderr.indexOf('exit: letting go of'));
    // A refusal before any command runs (no such command) still exits 2 at once, nothing to let go.
    const u = await run(AUDIT, ['nosuch', repo, '--study', sid], { ...ENV, REPWORKS_EXIT_TRACE: '1' });
    assert.equal(u.status, 2);
    assert.doesNotMatch(u.stderr, /letting go/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

import { endOwnRuns, runOwn } from '../../../scripts/exit.ts';

test('a stop ends the Practical runs it started (runOwn\'s children) with their tree, and waits for them', { timeout: 30_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-ownruns-'));
  try {
    const child = join(dir, 'long.mjs');
    writeFileSync(child, 'setTimeout(() => {}, 60_000);\n');
    const t0 = Date.now();
    const running = runOwn([child], { name: 'long.mjs', ms: 0 });
    await new Promise((r) => setTimeout(r, 300));
    await endOwnRuns();
    const r = await running;
    assert.ok(Date.now() - t0 < 10_000, 'not left to run its minute');
    assert.notEqual(r.status, 0);
    await endOwnRuns(); // none left: at once
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
