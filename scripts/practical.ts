#!/usr/bin/env node
// The explorer panel's Practical values for chosen candidates at chosen positions (PLAN.md §5.211),
// a report that writes nothing to the repo: the app's own search (core/explorer/service.ts, with
// the config the app makes from its default settings), over Node's fetch, the app's limiter (16
// explorer requests a minute, a burst of 20), and a cache on disk outside the repo, so runs resume
// and candidates share subtrees.
//
//   node scripts/practical.ts --moves "1.Nc3 c5 2.d4 cxd4 3.Qxd4 Nc6" --candidates "Qh4,Qd1" \
//       --cache ~/.cache/repworks-practical --out practical.json [--depth 5]
//   node scripts/practical.ts --positions positions.json --cache <dir> --out practical.json
//       positions.json: [{ "moves": "1.Nc3 c5 2.d4", "candidates": ["cxd4"], "label": "..." },
//       { "fen": "<FEN>", "moves": "...", "candidates": "e4,d4" }]: `moves` from the start (or from
//       `fen`), with or without move numbers; `candidates` the side to move's (move numbers are
//       fine), none for the app's own rows (ChessDB's best within 5 win%, then the moves played in
//       2% of games or more); `"rows": true` with candidates: the app's rows and the candidates added
//       (PLAN.md §5.256, the screen of `audit.ts moves`). The Lichess token in LICHESS_TOKEN.
//   node scripts/practical.ts --report practical.json [--json] [--replies]
//       The table from a report file, asking nothing. --replies (here or with a run) adds each
//       candidate's replies of 2% or more with my move after each, labelled by how the search chose
//       it: switched (a practical pick over ChessDB's best), kept (compared, ChessDB's best stood),
//       only (no other move within the own margin), rare (ChessDB's best, not compared: the line is
//       under the compare floor), last (ChessDB's best, not compared: the line's last move).
//
// Depth: the panel's d1, d3, d5 (`--depth 5`, its default depth limit), d7 (`--depth 7`). The
// report file is resumed: a candidate already there at these settings is skipped (`--force` asks
// again); new ones are added. Flags for the explorer's settings (Explorer settings in the app):
// --speeds blitz,rapid,classical --ratings 1600,1800,2000,2200,2500 --recent --risk 0.05
// --reply-threshold 3 --min-games 50 --reach-floor 2 --own-margin 5 --own-candidates 3
// --prep-prior 50 --budget 60 (none by default: the app's 60 can stop a search short of the depth asked)
// --analyse (ask ChessDB to analyse unknown positions; off as in the app) --revisit [--revisit-wait 120] (with
// --analyse: a row that read none, ChessDB knowing nothing after the move, asked again once ChessDB has analysed it, about
// two minutes on; such a row in the report is asked again, not resumed; audit.ts passes it) --no-equal (no prepared
// score at equal ratings). Maia, off as in the app until it is switched on there: --maia
// [--maia-elo 1900] [--maia-model maia3-23m|maia3] (--maia-only: the panel's Maia preview, Maia's
// predictions in place of games) [--ort-node <folder with
// node_modules/onnxruntime-node>] [--threads 2]. Measurements (not in the app): --pick-last (my last
// move in a line a practical pick too), --compare-reach-min 3 (my moves compared on practical values
// on lines reached 3% of the time or more, in percent; the app's 10 by default: below it ChessDB's
// best stands; lines under --reach-floor are not searched at all).
//
// --explorer localhost:9337 (or REPWORKS_EXPLORER): the owner's local index of Lichess games
// (q_extension's `explorerdb serve`) in place of Lichess's explorer, as the app's local explorer
// (PLAN.md §5.232): no token, no limiter, no budget. Its /info is asked first; if it does not answer
// the run stops (exit 4), and it stops the same way when the server stops answering mid-run: never
// Lichess in its place. `--explorer lichess` asks Lichess's whatever REPWORKS_EXPLORER says. A local
// run's values are its own in the report (the settings key names the index), the prepared score
// at equal ratings is not available (the index records no ratings), and the positions past the
// index's plies are counted under the table. Its requests go through the gate (local-gate.ts,
// PLAN.md §5.233): at most 4 open, each timed from sending and tried again after a pause, every
// answer kept for the run; one that gets no answer in four tries stops the run (exit 4).
//
// `Explorer: …` is printed first. --summary FILE writes the run's counts at its end, however it ends
// (positions, those already in the report, those run, requests by kind, seconds, the exit code): `audit.ts
// moves` reads it for its table of parts, and it and `audit.ts practical` take the code from it (§5.256: on
// Windows a process its exit watchdog ended reads 1, whatever it set). The process exits with its code once its output is out.
//
// --reuse FILE (several times, or a comma list; `.json` or `.json.gz`) [--reuse-days 14]: other runs' kept reports, each
// with its inputs file beside it (`X.json` for `X_out.json`), PLAN.md §5.266: a position this report lacks is taken from
// one where everything that decides it is the same (the position, the settings key: depth, Maia, the settings, the
// explorer source; the same moves asked, with the app's rows or not; every row done; at most --reuse-days old, 0 no
// limit), and written into this report. Counted in --summary (`reused`, `reusedFrom` by file, `reuseMissed`).
import { existsSync, readFileSync } from 'node:fs';
import { writeFileSync } from './fsretry.ts';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join, relative, resolve, isAbsolute } from 'node:path';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import * as ort from 'onnxruntime-web';
import { DEFAULT_PREFS } from '../src/core/explorer/prefs.ts';
import { CDB_LIMIT_RETRIES, CDB_PAUSE_MAX_MS, CHESSDB_URL, EXPLORER_BASE, TTL, type Http } from '../src/core/explorer/providers.ts';
import { moveKey, PE_DEFAULTS, type MaiaMove, type RowResult } from '../src/core/explorer/search.ts';
import { createMaiaBatch, type MaiaBatch } from '../src/core/maia/batch.ts';
import { maiaEloFor } from '../src/core/maia/encode.ts';
import {
  createFileCache,
  createRunner,
  limiterFile,
  mergeReport,
  readKept,
  readReport,
  reportedRows,
  reusedRow,
  type KeptReport,
  type ReuseMiss,
  reportedSans,
  repliesText,
  NO_ROW,
  reportTable,
  resolvePosition,
  settingsKey,
  settingsText,
  type PositionInput,
  type Settings,
  watchLocal,
  chessdbInFlightFromEnv,
} from './practical-lib.ts';
import { EXPLORER_ENV, explorerSetting, openSource, sourceText, type LocalIndex } from './explorer-source.ts';
import { gateText, isLocalUrl, localGate } from './local-gate.ts';
import { infoAnswers } from './audit/lookups.ts';
import { closeFetch, exitWhenWritten, guardEarlyEnd, stepNoted } from './exit.ts';
import { homeFlag, scrubPaths } from './audit/paths.ts';
import { COMPACT_BYTES, compactedText } from './cachefile.ts';

// Paths relative or from ~ (PLAN.md §5.243): a batch keeps what this prints (Cache:, Report:, the echoed command).
const say = (s: string) => {
  stepNoted(s);
  return process.stderr.write(scrubPaths(s) + '\n');
};
// An early end is said, with code 13, never read as a clean run (§5.258): its work is no top-level await, so Node would end with 0.
guardEarlyEnd('practical.ts');
const args = process.argv.slice(2);
const flags = new Map<string, string>();
for (let i = 0; i < args.length; i++) {
  const a = args[i]!;
  if (!a.startsWith('--')) continue;
  const next = args[i + 1];
  if (next === undefined || next.startsWith('--')) flags.set(a.slice(2), 'true');
  // --reuse may be given several times (one path a flag: Git Bash converts a whole-argument path only), or as a comma list.
  // A `~` the shell left (a quoted value) is the home folder (paths.ts `homeFlag`, the batch h4-deep-2026-12-16).
  else if (a === '--reuse' && flags.has('reuse')) flags.set('reuse', `${flags.get('reuse')},${homeFlag(args[++i]!)}`);
  else flags.set(a.slice(2), homeFlag(args[++i]!));
}
const flag = (name: string, fallback: string): string => flags.get(name) ?? fallback;
const num = (name: string, fallback: number): number => {
  const v = Number(flag(name, String(fallback)));
  if (!Number.isFinite(v)) throw new Error(`--${name} takes a number`);
  return v;
};
const list = (name: string, fallback: readonly (string | number)[]): string[] => flag(name, fallback.join(',')).split(',').map((s) => s.trim()).filter(Boolean);

// --compare-reach-min in percent; the search's default (PE_DEFAULTS) leaves the settings as before, so
// earlier reports keep resuming.
function compareReachMinOf(): { compareReachMin?: number } {
  if (!flags.has('compare-reach-min')) return {};
  const pct = num('compare-reach-min', 10);
  if (pct < 0 || pct > 100) throw new Error('--compare-reach-min is a percentage, 0 to 100');
  const f = pct / 100;
  return Math.abs(f - PE_DEFAULTS.compareReachMin) < 1e-12 ? {} : { compareReachMin: f };
}

function settingsOf(): Settings {
  const depth = num('depth', 5);
  if (depth < 1 || depth % 2 !== 1) throw new Error('--depth is odd: 1, 3, 5, 7 (the panel’s d1, d3, d5, d7)');
  const ratings = list('ratings', DEFAULT_PREFS.ratings).map(Number);
  const maiaOn = flags.has('maia') || flags.has('maia-only');
  return {
    prefs: {
      ...DEFAULT_PREFS,
      speeds: list('speeds', DEFAULT_PREFS.speeds),
      ratings,
      recent: flags.has('recent'),
      riskAversion: num('risk', DEFAULT_PREFS.riskAversion),
      replyThreshold: num('reply-threshold', DEFAULT_PREFS.replyThreshold),
      minGames: num('min-games', DEFAULT_PREFS.minGames),
      reachFloor: num('reach-floor', DEFAULT_PREFS.reachFloor),
      ownMargin: num('own-margin', DEFAULT_PREFS.ownMargin),
      ownMaxCandidates: num('own-candidates', DEFAULT_PREFS.ownMaxCandidates),
      prepPriorGames: num('prep-prior', DEFAULT_PREFS.prepPriorGames),
      // --revisit asks ChessDB to analyse what it does not know, as --analyse does (the batch polish-h2-2026-12-16).
      analyse: flags.has('analyse') || flags.has('revisit'),
      preparedEqual: !flags.has('no-equal'),
      practicalMaia: maiaOn,
    },
    depth,
    budget: flags.has('budget') ? num('budget', 60) : Infinity,
    ...(flags.has('pick-last') ? { pickLast: true } : {}),
    ...compareReachMinOf(),
    maia: maiaOn ? { on: true, elo: num('maia-elo', maiaEloFor(ratings)), model: flag('maia-model', 'maia3-23m') === 'maia3' ? 'maia3' : 'maia3-23m', ...(flags.has('maia-only') ? { only: true } : {}) } : null,
  };
}

/* ------------------------------------------------------------------ Maia */

type Feeds = Record<string, { data: Float32Array; dims: number[] }>;
interface Session {
  run(feeds: Feeds): Promise<Record<string, { data: unknown }>>;
}

/**
 * onnxruntime-web by default; `--ort-node <folder>`: onnxruntime-node from that folder, several
 * times faster, for the 23M model only (onnxruntime-node 1.31 crashed loading the first model).
 */
function onnxSession(path: string, threads: number, node: boolean): Promise<Session> {
  const nodeDir = node ? flags.get('ort-node') : undefined;
  if (nodeDir) {
    const ortNode = createRequire(join(resolve(nodeDir), 'x.js'))('onnxruntime-node');
    return ortNode.InferenceSession.create(path, { intraOpNumThreads: threads }).then((sess: { run(f: Record<string, unknown>): Promise<Record<string, { data: unknown }>>; release?(): Promise<void> }) => {
      opened.push(sess);
      return { run: (f: Feeds) => sess.run(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, new ortNode.Tensor('float32', v.data, v.dims)]))) };
    });
  }
  ort.env.wasm.numThreads = threads;
  return ort.InferenceSession.create(readFileSync(path)).then((sess) => {
    opened.push(sess);
    return { run: (f: Feeds) => sess.run(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, new ort.Tensor('float32', v.data, v.dims)]))) };
  });
}

/** The ONNX sessions made, let go before the process ends (§5.239: exiting while their threads close made Node assert on Windows). */
const opened: { release?(): Promise<void> }[] = [];
const releaseSessions = async () => {
  for (const s of opened.splice(0)) await s.release?.().catch(() => undefined);
  // Fetch's keep-alive sockets too (§5.242), so that nothing is left closing when Node shuts down.
  await closeFetch();
};

/** The app's Maia worker in Node: the same batching, model and history. */
function maiaAsk(model: 'maia3-23m' | 'maia3', threads: number): (fen: string, elo: number, before?: string[]) => Promise<MaiaMove[] | null> {
  const history = model === 'maia3-23m';
  const session = onnxSession(join(import.meta.dirname, '..', 'vendor', 'maia', history ? 'maia3-23m.onnx' : 'maia3_simplified.onnx'), threads, history);
  const batch: MaiaBatch = createMaiaBatch({
    history,
    run: async (tokens, elos, n) => {
      const s = await session;
      const out = await s.run({
        tokens: { data: tokens, dims: [n, 64, history ? 96 : 12] },
        elo_self: { data: elos, dims: [n] },
        elo_oppo: { data: Float32Array.from(elos), dims: [n] },
      });
      return { moves: out['logits_move']!.data as Float32Array, values: out['logits_value']!.data as Float32Array };
    },
    defer: (fn) => setImmediate(fn),
  });
  return (fen, elo, before) => {
    const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
    return batch.ask(pos, elo, before).then(
      (a) => a.policy.map((m) => ({ san: m.san, prob: m.prob })),
      () => null,
    );
  };
}

/* ------------------------------------------------------------------ the run */

// As the explorer worker: an explorer or ChessDB answer not come in 30 s is given up (and retried by the providers).
const TIMEOUT_MS = 30_000;
// A local explorer is timed too: one that hangs stops the run instead of holding it.
const plain: Http = (url, init) => {
  const timed = url.startsWith(EXPLORER_BASE) || url.startsWith(CHESSDB_URL) || isLocalUrl(url);
  return fetch(url, timed ? { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) } : init) as unknown as ReturnType<Http>;
};
// The local server's queries go through the gate (local-gate.ts, §5.233): a few open at once, each timed from when it is
// sent and tried again after a pause, and every answer kept for the run (the search asks the same position again across
// its rounds and candidates, and the app's local provider keeps no answer). /info is asked plainly.
let gated: LocalIndex | undefined;
const http: Http = (url, init) => (gated && url.startsWith(`${gated.address}/lichess?`) ? localGate(gated.address).http(url, init) : plain(url, init));

/** The run's counts, written to --summary FILE at the end however it ends (§5.233). */
const totals = { positions: 0, resumed: 0, asked: 0, local: 0, explorer: 0, chessdb: 0, seconds: 0, chessdbLimited: 0, chessdbAnalyseLimited: 0, chessdbCachedRefusals: 0, stoppedBy: '', reused: 0, reusedFrom: {} as Record<string, number>, reuseMissed: { none: 0, changed: 0, old: 0, short: 0 } as Record<ReuseMiss, number>, reuseDays: 0, reuseFiles: 0, revisited: 0 };
const started = Date.now();

/** Exit status of a run the local explorer stopped, or ChessDB's rate limit (§5.234): audit.ts moves stops on it. */
const LOCAL_STOPPED = 4;

/** The local index, when one is asked for (--explorer, REPWORKS_EXPLORER), checked: it answers, or the run stops. */
async function localIndex(): Promise<LocalIndex | undefined> {
  const setting = explorerSetting([
    { value: flags.get('explorer'), from: '--explorer' },
    { value: process.env[EXPLORER_ENV], from: EXPLORER_ENV },
  ]);
  if (setting.kind === 'cached') throw Object.assign(new Error(`--explorer ${flags.get('explorer') ?? process.env[EXPLORER_ENV]}: Practical asks the local explorer itself; give its address (localhost:9337)`), { status: 2 });
  if (setting.kind === 'lichess') return undefined;
  try {
    const s = await openSource(setting, http);
    return s.kind === 'local' ? s.index : undefined;
  } catch (e) {
    throw Object.assign(e as Error, { status: LOCAL_STOPPED });
  }
}

function inputs(): PositionInput[] {
  const file = flags.get('positions');
  if (file) {
    const j = JSON.parse(readFileSync(file, 'utf8')) as PositionInput[] | { positions: PositionInput[] };
    return Array.isArray(j) ? j : j.positions;
  }
  if (!flags.has('moves') && !flags.has('fen')) throw new Error('--positions <file.json>, or --moves "<SAN line>" (and/or --fen) with --candidates');
  return [{ ...(flags.has('moves') ? { moves: flags.get('moves')! } : {}), ...(flags.has('fen') ? { fen: flags.get('fen')! } : {}), ...(flags.has('candidates') ? { candidates: flags.get('candidates')! } : {}), ...(flags.has('label') ? { label: flags.get('label')! } : {}) }];
}

const rowLine = (label: string, san: string, r: RowResult): string => {
  if (r.state !== 'value') return `  ${label}  ${san}: ${r.state}${r.reason ? ` (${r.reason})` : ''}`;
  const v = r.value!.toFixed(1);
  return `  ${label}  ${san}: d${r.depth} ${v}%${r.final ? (r.complete ? ' (final, complete)' : r.stopped ? ` (final, stopped: ${r.stopped})` : ' (final)') : ''}`;
};

async function main(): Promise<void> {
  if (flags.has('report')) {
    const report = readReport(flags.get('report')!);
    if (flags.has('json')) process.stdout.write(JSON.stringify(report, null, 2) + '\n');
    else process.stdout.write(reportTable(report.positions) + '\n' + (flags.has('replies') ? `\n${repliesText(report.positions)}\n` : ''));
    return;
  }
  const index = await localIndex();
  gated = index;
  say(`Explorer: ${sourceText(index ? { kind: 'local', index } : { kind: 'lichess' })}`);
  const settings: Settings = { ...settingsOf(), ...(index ? { explorer: index } : {}) };
  const token = process.env['LICHESS_TOKEN'] ?? '';
  if (!token && !index) say('No LICHESS_TOKEN: Lichess’s explorer needs one, and every row will say so.');
  const cacheDir = resolve(flag('cache', join(homedir(), '.cache', 'repworks-practical')));
  // Inside the repo by any spelling (a Windows path too): refused.
  const inRepo = relative(resolve(import.meta.dirname, '..'), cacheDir);
  if (!inRepo || (!inRepo.startsWith('..') && !isAbsolute(inRepo))) throw new Error('--cache is a folder outside the repo');
  const out = flags.get('out');
  const cache = createFileCache(cacheDir, () => Date.now());
  say(`Settings: ${settingsText(settings)}`);
  totals.chessdbCachedRefusals = cache.refused();
  for (const c of cache.compacted()) say(`Cache: ${c.written ? 'compacted' : 'past'} ${COMPACT_BYTES / 2 ** 20} MB: ${compactedText(c, cacheDir)}`);
  say(`Cache: ${cacheDir} (${cache.size()} answers${cache.refused() ? `; ${cache.refused()} ChessDB rate-limit refusal(s) in its file skipped, never read as answers` : ''})`);
  const maia = settings.maia ? maiaAsk(settings.maia.model, num('threads', 2)) : undefined;
  const watched = index ? watchLocal(http, index) : undefined;
  const runner = createRunner({
    http: watched?.http ?? http,
    ...(watched ? { pastIndex: watched.pastIndex } : {}),
    cache,
    now: () => Date.now(),
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    token,
    settings,
    ...(maia ? { maia } : {}),
    limiter: limiterFile(cacheDir),
    progress: (e) => {
      if (e.kind === 'row') say(rowLine(e.label, e.san, e.result));
      else if (e.kind === 'paused') say(`  Lichess asked to slow down (429): waiting ${Math.round(e.ms / 1000)} s`);
      else say(`  ${e.text}`);
    },
  });

  let report = out ? readReport(out) : { positions: [] };
  const key = settingsKey(settings);
  // Other runs' kept reports (§5.266, a batch folder's screen): a position not in this report is taken from one where
  // everything that decides it is the same (reusedRow), at most --reuse-days old (14; 0: no limit), and written here.
  const kept: KeptReport[] = (flags.get('reuse') ?? '').split(',').map((f) => f.trim()).filter(Boolean).flatMap((f) => {
    const k = readKept(f);
    if (!k) say(`Reuse: ${f} can't be read; nothing taken from it`);
    else if (!k.inputs) say(`Reuse: ${f} has no inputs file beside it (${f.replace(/_out\.json(\.gz)?$/, '.json')}): nothing taken from it, the moves asked there unknown`);
    return k?.inputs ? [k] : [];
  });
  const reuseDays = num('reuse-days', 14);
  if (reuseDays < 0) throw new Error('--reuse-days takes 0 or more (0: no age limit)');
  totals.reuseDays = reuseDays;
  totals.reuseFiles = kept.length;
  if (kept.length) say(`Reuse: ${kept.length} kept report(s), ${kept.reduce((a, k) => a + k.report.positions.length, 0)} position(s), rows at most ${reuseDays ? `${reuseDays} day(s)` : 'any number of days'} old`);
  const positions = inputs();
  const inputOf = new Map<string, PositionInput>();
  const done = [];
  // What this run read from the report (positions resumed) and what it asked, for --summary (audit.ts moves' table of its parts).
  totals.positions = positions.length;
  // A line every half minute while a position runs: the requests so far.
  let running = '';
  const t0 = Date.now();
  const ticker = setInterval(() => {
    if (!running) return;
    void runner.stats().then((s) => say(`  … ${running}: ${Math.round((Date.now() - t0) / 1000)} s, ${s.explorerRequests ?? 0} explorer and ${s.chessdbRequests ?? 0} ChessDB requests so far`));
  }, 30_000);
  try {
    for (const [i, input] of positions.entries()) {
      const p = resolvePosition(input);
      inputOf.set(p.fen, input);
      let have = flags.has('force') ? new Set<string>() : reportedSans(report, p.fen, key, { noneAgain: flags.has('revisit') });
      // The app's rows with the candidates (§5.256): resumed only where the report has the app's rows and every candidate.
      let rowsHad = !p.withRows || (!flags.has('force') && reportedRows(report, p.fen, key));
      const whole = p.candidates.length ? rowsHad && p.candidates.every((c) => have.has(moveKey(c))) : have.size > 0;
      // Not whole in this report, and nothing of it here: from a kept report where the same (a part here is resumed as before).
      if (!whole && !have.size && kept.length && !flags.has('force')) {
        const got = reusedRow(p, kept, { key, now: Date.now(), days: reuseDays });
        if ('row' in got) {
          report = mergeReport(report, got.row);
          if (out) writeFileSync(out, JSON.stringify(report, null, 2) + '\n');
          done.push(got.row);
          totals.reused++;
          totals.reusedFrom[got.from] = (totals.reusedFrom[got.from] ?? 0) + 1;
          say(`[${i + 1}/${positions.length}] ${p.label}: from ${got.from}`);
          continue;
        }
        totals.reuseMissed[got.miss]++;
      }
      have = flags.has('force') ? new Set<string>() : reportedSans(report, p.fen, key, { noneAgain: flags.has('revisit') });
      rowsHad = !p.withRows || (!flags.has('force') && reportedRows(report, p.fen, key));
      if (p.candidates.length) {
        const left = p.candidates.filter((c) => !have.has(moveKey(c)));
        if (!left.length && rowsHad) {
          say(`[${i + 1}/${positions.length}] ${p.label}: already in the report`);
          totals.resumed++;
          continue;
        }
        if (rowsHad) {
          // The app's rows are in the report: only the candidates it lacks are asked.
          p.candidates = left;
          delete p.withRows;
        }
      } else if (have.size) {
        say(`[${i + 1}/${positions.length}] ${p.label}: already in the report (the app's rows)`);
        totals.resumed++;
        continue;
      }
      say(`[${i + 1}/${positions.length}] ${p.label}: ${p.withRows ? `the app’s rows and ${p.candidates.join(', ')}` : p.candidates.length ? p.candidates.join(', ') : 'the app’s rows'}`);
      running = p.label;
      const r = await runner.evaluate(p);
      running = '';
      totals.asked++;
      totals.local += r.requests.local ?? 0;
      totals.explorer += r.requests.explorer;
      totals.chessdb += r.requests.chessdb;
      totals.chessdbLimited += r.requests.chessdbLimited ?? 0;
      totals.chessdbAnalyseLimited += r.requests.chessdbAnalyseLimited ?? 0;
      // ChessDB kept refusing for its rate limit (§5.234): a row's value is short of it, so nothing of this position is kept.
      if (r.requests.chessdbGaveUp) {
        totals.stoppedBy = 'chessdb';
        throw Object.assign(new Error(`ChessDB kept refusing for its rate limit (${p.label}: ${r.requests.chessdbGaveUp} request(s) refused ${CDB_LIMIT_RETRIES + 1} times in a row, the pauses growing to ${CDB_PAUSE_MAX_MS / 1000} s). Nothing of this position was kept; ${out ? `the report keeps the ${done.length} position(s) done before it` : 'nothing was written'}. Is another process asking ChessDB (one Practical process at a time)? Wait a while and run the same command: it resumes.`), { status: LOCAL_STOPPED });
      }
      if (!r.candidates.length) say(`  ${NO_ROW}`);
      say(`  done in ${r.seconds} s: ${r.requests.local !== undefined ? `${r.requests.local} local explorer, ` : ''}${r.requests.explorer} explorer and ${r.requests.chessdb} ChessDB requests${r.requests.explorer429 ? `, ${r.requests.explorer429} refused (429)` : ''}`);
      // The local explorer gone mid-run: its rows end in an error, or stop short on one (a shallower value). If the server
      // no longer answers, stop, keeping what was done before: never values from elsewhere, never a short one kept as final.
      const failed = r.candidates.filter((c) => c.state === 'error' || c.stopped === 'error');
      // A row whose request the gate gave up on (four tries) stops the run even while /info answers: a value short of it is not kept.
      const gaveUp = failed.filter((c) => /local explorer not answering/.test(c.reason ?? ''));
      const lost = index && failed.length ? (gaveUp.length ? gaveUp : await localIndex().then(() => [], () => failed)) : [];
      if (!lost.length) {
        done.push(r);
        report = mergeReport(report, r);
        if (out) writeFileSync(out, JSON.stringify(report, null, 2) + '\n');
      }
      if (lost.length) {
        const why = lost[0]!.reason ?? lost[0]!.stopped ?? '';
        const up = await infoAnswers(plain, index!.address);
        throw Object.assign(new Error(`The local explorer at ${index!.address} stopped answering (${p.label}: ${lost.map((c) => c.san).join(', ')}: ${why}). ${up ? 'Its /info answered right after: the server is up, but a request got no answer in four tries.' : 'Its /info does not answer either.'} Nothing was asked of Lichess in its place; ${out ? `the report keeps the ${done.length} position(s) done before it` : 'nothing was written'}. Start the server again and run the same command: it resumes.`), { status: LOCAL_STOPPED });
      }
    }
    // --revisit (the batch polish-h2-2026-12-16: 15 of 22 positions past the games read "none" at every candidate, ChessDB
    // knowing nothing after our move, so "Practical with Maia" had nothing to decide by): the positions ChessDB did not know
    // were queued for its analysis (--analyse), and ChessDB has evals there about a minute later; the rows that read none
    // are asked again once that has passed (the providers look a queued position up again after TTL.recheck), as the
    // app's panel shows them on a later look.
    if (flags.has('revisit')) {
      const again = done.map((r) => ({ r, sans: r.candidates.filter((c) => c.state === 'none').map((c) => c.san) })).filter((x) => x.sans.length);
      if (again.length) {
        const wait = Math.max(TTL.recheck, 1000 * num('revisit-wait', TTL.recheck / 1000)) + 5_000;
        say(`Revisit: ${again.reduce((n, x) => n + x.sans.length, 0)} row(s) at ${again.length} position(s) read none (ChessDB knew nothing after the move); asked to analyse, looked at again in ${Math.round(wait / 1000)} s`);
        await new Promise((r) => setTimeout(r, wait));
        for (const x of again) {
          // The position as it was asked (its moves are Maia's history), with only the rows that read none.
          const p = resolvePosition({ ...(inputOf.get(x.r.fen) ?? { fen: x.r.fen }), candidates: x.sans, rows: false });
          running = p.label;
          const r = await runner.evaluate(p);
          running = '';
          totals.chessdb += r.requests.chessdb;
          totals.explorer += r.requests.explorer;
          const now = r.candidates.filter((c) => c.state !== 'none').length;
          totals.revisited += now;
          say(`Revisit: ${p.label}: ${now} of ${x.sans.length} row(s) valued now${now ? ` (${r.candidates.filter((c) => c.state !== 'none').map((c) => `${c.san} ${typeof c.value === 'number' ? c.value.toFixed(1) : c.state}`).join(', ')})` : ''}`);
          report = mergeReport(report, r);
          const k: number = done.indexOf(x.r);
          done[k] = { ...x.r, candidates: [...x.r.candidates.filter((c) => !x.sans.includes(c.san)), ...r.candidates] };
          if (out) writeFileSync(out, JSON.stringify(report, null, 2) + '\n');
        }
      } else say('Revisit: no row read none');
    }
  } finally {
    clearInterval(ticker);
  }
  if (flags.has('json')) process.stdout.write(JSON.stringify(done, null, 2) + '\n');
  else {
    const shown = done.length ? done : report.positions.filter((p) => p.key === key);
    process.stdout.write(`${settingsText(settings)}\n\n${reportTable(shown)}\n${flags.has('replies') ? `\n${repliesText(shown)}\n` : ''}`);
  }
  if (out && existsSync(out)) say(`Report: ${out}`);
}

// Ends with its code once the output is out, whatever is still open (§5.233).
const closing = (code: number) => {
  const g = gated ? localGate(gated.address).stats() : undefined;
  if (g?.sent) say(gateText(g));
  // How to tell the run was clean (§5.234): 0 refusals. Each was asked again; none is in the values.
  say(`ChessDB rate limit: ${totals.chessdbLimited} refusal(s) this run, each asked again after a pause (0 in a clean run)${totals.chessdbAnalyseLimited ? `; ${totals.chessdbAnalyseLimited} of its analysis requests (--analyse) refused besides, pausing only those (PLAN.md §5.307)` : ''}${totals.stoppedBy === 'chessdb' ? '; the run stopped on it' : ''}${chessdbInFlightFromEnv() !== undefined ? `; ${chessdbInFlightFromEnv()} lookup(s) in flight (REPWORKS_CHESSDB_IN_FLIGHT)` : ''}.`);
  const file = flags.get('summary');
  // The code it ends with (§5.256): a process its watchdog had to end from outside reads 1 on Windows, whatever it set.
  if (file) writeFileSync(file, `${JSON.stringify({ ...totals, code, seconds: Math.round((Date.now() - started) / 1000), ...(g ? { gate: g } : {}) })}\n`);
};
main().then(
  () => {
    closing(0);
    exitWhenWritten(0, releaseSessions);
  },
  (e: unknown) => {
    say(e instanceof Error ? e.message : String(e));
    const code = typeof (e as { status?: unknown })?.status === 'number' ? (e as { status: number }).status : 1;
    closing(code);
    exitWhenWritten(code, releaseSessions);
  },
);
