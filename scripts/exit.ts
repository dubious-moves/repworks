// How a script ends (PLAN.md §5.233): with its exit code, once what it wrote to stdout and stderr is
// out, whatever is still open. A command that stopped on an error used to set process.exitCode and
// return, and the Stockfish processes and timers it had started kept Node waiting with nothing to
// do (an hour of a batch on the owner's PC, 2026-11-30). Every audit command and practical.ts end
// here; the engines' processes are stopped by their own exit hook (engine.ts).
//
// With `settle` (PLAN.md §5.239), what holds threads is let go first and the process ends on its own:
// `audit.ts practical` ended once with exit 127 on Windows after its file was written whole, Node
// asserting at shutdown ("!(handle->flags & UV_HANDLE_CLOSING)", src/win/async.c): process.exit()
// called while the ONNX runtime's threads (Maia, in practical.ts) still held async handles that were
// closing. practical.ts releases its ONNX sessions here, then sets the code and returns, so Node exits
// when its loop is empty, after every handle has closed; process.exit() is called only if something
// still holds the loop after a grace period.

//
// And an outside watchdog (PLAN.md §5.256, rebuilt in §5.257): `practical` and `practical.ts --depth 5` on the owner's PC
// (Windows, the local index, Maia on) printed their report and last line and then sat, 15 minutes and more, and the line
// above ("exit: something still held the process …") never came. So no timer of the process could run any more: its one
// JavaScript thread was held in a native call or in Node's own shutdown (a native library's threads joined at unload, the
// classic Windows hang), where nothing in the process can act. Not reproduced on Linux. So on Windows every ending first
// starts a small process of its own (exit-watchdog.ts) that watches this one: gone within WATCHDOG_MS, it ends at once and
// says nothing; still there, it says so on stderr with the last step of the ending this process reached and ends it from
// outside. §5.256's watchdog never once worked on his PC (§5.257): spawned without `detached`, libuv put it in the job that
// kills a process's children when its handles close, so it died with every process it watched (152 step files left), and
// it asked the pid with signal 0, which reads a process whose exit code is set as gone (the hung one's watchdog ended
// quietly). Now it is detached and reads the process gone when a pipe from it ends.
// Where one of our scripts runs another (`audit.ts` → practical.ts, `round`'s steps), the parent watches the child itself
// (`runOwn`): the child writes its steps to a file the parent names (REPWORKS_EXIT_STEPS) and starts no watchdog; once the
// file is there and WATCHDOG_MS has passed with the child still running, the parent ends its tree and reads the code it
// had set from the file. Windows gives a process ended from outside the code 1: the line says the code it had set, and
// practical.ts writes it into its --summary file first, which `audit.ts moves` and `audit.ts practical` read.
// REPWORKS_EXIT_WATCHDOG_MS turns both on elsewhere (a test) and sets their wait; 0 turns them off.

import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { killFromOutside, readSteps } from './exit-watchdog.ts';

/** How long a process that set its code may still run before it is made to exit (something still open). */
export const GRACE_MS = 3000;

/** How long after its work ended the outside watchdog lets a process run before it ends it (§5.256): past every grace above. */
export const WATCHDOG_MS = 15_000;

/** The watchdog's wait: Windows by default, else only where REPWORKS_EXIT_WATCHDOG_MS says (0 or unset: none). */
export function watchdogMs(env: NodeJS.ProcessEnv = process.env, platform: string = process.platform): number {
  const raw = env['REPWORKS_EXIT_WATCHDOG_MS'];
  if (raw !== undefined && raw !== '') {
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }
  return platform === 'win32' ? WATCHDOG_MS : 0;
}

/** Where a parent that runs this script with `runOwn` wants its steps (§5.257); taken out of the environment, so no process this one starts writes there. */
export const STEPS_ENV = 'REPWORKS_EXIT_STEPS';
const parentSteps = process.env[STEPS_ENV] || undefined;
delete process.env[STEPS_ENV];

const WATCHDOG_SCRIPT = join(import.meta.dirname, 'exit-watchdog.ts');

let stepFile: string | undefined;
let stepCode = 0;
/** The step of its ending the process has reached, and its code, for the watchdog's words (a small file it reads; nothing when none runs). */
function stepReached(text: string): void {
  if (!stepFile) return;
  try {
    writeFileSync(stepFile, `${JSON.stringify({ code: stepCode, step: text })}\n`);
  } catch {
    // Only words for a message.
  }
}

/**
 * Starts the watchdog (§5.256, §5.257) when `watchdogMs()` says so, or, when a parent of ours watches this process, only
 * writes the steps where it asked. The watchdog holds nothing of this process: unref, its stdout closed, and the pipe to
 * its stdin never written (an idle pipe holds no loop); it shares stderr for its one line.
 */
export function startWatchdog(code: number, ms = watchdogMs()): void {
  if (stepFile) return;
  stepCode = code;
  if (parentSteps) {
    stepFile = parentSteps;
    stepReached('the work done, the output being written');
    return;
  }
  if (!(ms > 0)) return;
  stepFile = join(tmpdir(), `repworks-exit-${process.pid}.txt`);
  stepReached('the work done, the output being written');
  try {
    const child = spawn(process.execPath, [WATCHDOG_SCRIPT, String(process.pid), String(ms), String(code), stepFile], { stdio: ['pipe', 'ignore', 'inherit'], detached: true, windowsHide: true });
    child.on('error', () => undefined);
    child.stdin?.on('error', () => undefined);
    child.unref();
  } catch {
    // No watchdog: the endings above still run.
  }
}

/** What `runOwn` gives back: the code the child set (from its steps, else its exit status), its stdout when piped, and whether it had to be ended. */
export interface OwnRun {
  status: number;
  stdout: string;
  ended: boolean;
  /** With `tail`: its last lines on stderr, then on an ignored stdout, for a failure to quote (absent without `tail`). */
  words?: string[];
}

/** The last `n` lines of what a stream wrote, kept as it writes (`push` a chunk, `lines()` at the end). */
export function lastLines(n: number): { push(chunk: Buffer | string): void; lines(): string[] } {
  let kept: string[] = [];
  let partial = '';
  return {
    push(chunk) {
      const parts = (partial + chunk.toString()).split(/\r?\n/);
      partial = parts.pop() ?? '';
      kept.push(...parts.filter((l) => l.trim()));
      if (kept.length > n) kept = kept.slice(-n);
    },
    lines: () => [...kept, ...(partial.trim() ? [partial] : [])].slice(-n),
  };
}

/** A child's last words quoted for a failure line (PLAN.md §5.289, the batch h4-deep-2026-12-16), or '' when it said none. */
export function wordsText(run: Pick<OwnRun, 'words'>): string {
  return run.words?.length ? ` Its last words: ${run.words.map((l) => `"${l.trim()}"`).join(' / ')}.` : '';
}

let ownRuns = 0;
/** The children `runOwn` started that have not ended: ended by `endOwnRuns` when a command stops early. */
const ownChildren = new Set<ChildProcess>();

/**
 * Every child `runOwn` started that still runs ended with its tree, and waited for (at most `ms`): a command that stops
 * early (`audit.ts`'s fail, the batch h2-apply-2026-12-16) must not wait for a Practical run it no longer needs, nor exit
 * while its pipes close.
 */
export function endOwnRuns(ms = 3000): Promise<void> {
  const left = [...ownChildren].filter((c) => c.exitCode === null && c.signalCode === null);
  return Promise.all(left.map((c) => new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    t.unref();
    c.once('close', () => {
      clearTimeout(t);
      resolve();
    });
    if (c.pid) killFromOutside(c.pid, true);
  }))).then(() => undefined);
}

/**
 * Runs one of our own scripts (`node <args>`) and watches it as its watchdog would (§5.257): once it has written that its
 * work is done (its steps file) and is still running `ms` later, it is ended from outside with its tree (taskkill /F /T on
 * Windows, SIGKILL elsewhere), the line said on stderr with the step reached and the code it had set, and that code given
 * back. `ms` is `watchdogMs()` by default; with 0 the child is only waited for, as spawnSync did.
 * `tail`: its stderr is passed on through this process's as it comes and its last `tail` lines kept, an ignored stdout read
 * and its last lines kept too (`words`), so a failure can quote them whatever became of the console (the batch
 * h4-deep-2026-12-16: practical.ts's "Cannot find module" did not reach the owner's screen from grow).
 */
export function runOwn(args: readonly string[], o: { name: string; stdio?: 'inherit' | ['ignore', 'inherit' | 'pipe' | 'ignore', 'inherit']; ms?: number; say?: (line: string) => void; tail?: number }): Promise<OwnRun> {
  const ms = o.ms ?? watchdogMs();
  const say = o.say ?? ((line: string) => void process.stderr.write(`${line}\n`));
  const file = ms > 0 ? join(tmpdir(), `repworks-exit-${process.pid}-child-${++ownRuns}.txt`) : undefined;
  if (file) rmSync(file, { force: true });
  const asked = o.stdio ?? ['ignore', 'inherit', 'inherit'];
  const tail = o.tail ?? 0;
  const quiet = tail > 0 && asked !== 'inherit' && asked[1] === 'ignore';
  // With `tail`, stderr is piped (and passed on), an ignored stdout piped (and kept, not shown).
  const stdio = tail > 0
    ? [asked === 'inherit' ? 'inherit' : 'ignore', asked === 'inherit' ? 'inherit' : quiet ? 'pipe' : asked[1], 'pipe'] as const
    : asked;
  const errTail = lastLines(tail || 1);
  const outTail = lastLines(tail || 1);
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let ended = false;
    let seen: number | undefined;
    let settled = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    const finish = (exitCode: number | null) => {
      if (settled) return;
      settled = true;
      if (child) ownChildren.delete(child);
      if (timer) clearInterval(timer);
      const steps = file && existsSync(file) ? readSteps(file) : undefined;
      if (file) rmSync(file, { force: true });
      resolve({ status: steps?.code ?? exitCode ?? 1, stdout: quiet ? '' : Buffer.concat(chunks).toString('utf8'), ended, ...(tail ? { words: [...errTail.lines(), ...(quiet ? outTail.lines() : [])].slice(-tail) } : {}) });
    };
    let child: ChildProcess | undefined;
    try {
      child = spawn(process.execPath, [...args], { stdio: stdio === 'inherit' ? stdio : [...stdio], env: file ? { ...process.env, [STEPS_ENV]: file } : process.env, windowsHide: true });
      ownChildren.add(child);
    } catch (e) {
      say(`exit: ${o.name} could not be started: ${(e as Error).message}`);
      finish(1);
      return;
    }
    child.stdout?.on('data', (c: Buffer) => {
      if (quiet) outTail.push(c);
      else chunks.push(c);
    });
    child.stderr?.on('data', (c: Buffer) => {
      process.stderr.write(c);
      errTail.push(c);
    });
    child.on('error', (e) => {
      say(`exit: ${o.name} could not be started: ${e.message}`);
      finish(1);
    });
    // 'close' once its output is in; a grandchild left holding the pipe must not keep us: 2 s after its exit at most.
    child.on('close', (code) => finish(code));
    child.on('exit', (code) => void setTimeout(() => finish(code), 2000).unref());
    if (!file) return;
    timer = setInterval(() => {
      if (seen === undefined) {
        if (existsSync(file)) seen = Date.now();
        return;
      }
      if (ended || Date.now() - seen < ms || child.exitCode !== null || child.signalCode !== null) return;
      ended = true;
      const s = readSteps(file);
      say(`exit: ${o.name} (pid ${child.pid}) was still running ${Math.round(ms / 1000)} s after its work ended; the last step of its ending it reached: ${s.step}. Ended from outside by the command that ran it (PLAN.md §5.257); the code it had set was ${s.code ?? 'not known'}${s.code !== undefined ? ', read as its code' : ''}.`);
      const failed = child.pid ? killFromOutside(child.pid, true) : 'no pid';
      if (failed) say(`exit: ${o.name} (pid ${child.pid}) could not be ended: ${failed}.`);
      // Ended or not, this command goes on 10 s after (a child that cannot be ended must not hold it as before).
      setTimeout(() => {
        if (settled) return;
        say(`exit: ${o.name} (pid ${child.pid}) was still there 10 s after it was ended; this command goes on without it (end it by hand: taskkill /F /T /PID ${child.pid}).`);
        finish(null);
      }, 10_000).unref();
    }, 200);
  });
}

// An early end (PLAN.md §5.258): `lint --since` on the owner's PC ended at 48 of 81 comments with Node's "Warning: Detected
// unsettled top-level await" and code 13, no finding and no `exit:` line: Node had found nothing open while the command still
// waited, and a batch could read the silence as a clean run. practical.ts, whose work is no top-level await, would have ended
// with 0. So a script that ends here registers `guardEarlyEnd`: when Node's loop empties before `exitWhenWritten` was reached
// ('beforeExit', which process.exit() never fires), it says so on stderr with the last step it reported and what was still
// waiting, and the code is 13 whatever it was.

let ending = false;
let lastStep: string | undefined;

/** The last progress line a script printed: the step an early end names (§5.258). */
export function stepNoted(text: string): void {
  const t = text.trim();
  if (t) lastStep = t.split(/\r?\n/)[0]!.slice(0, 300);
}

/** The line an early end prints (§5.258), apart for the tests. */
export function earlyEndText(name: string, step: string | undefined, waiting: string): string {
  return `exit: ${name} ended before its work was done: Node's event loop emptied while the command still waited, so nothing could answer it (Node calls it an unsettled top-level await). The last step it reported: ${step ?? 'none'}${waiting ? `. Still waiting: ${waiting}` : ''}. Nothing it printed is a complete result; it ends with exit code 13. Run it again; it resumes from its caches (PLAN.md §5.258).`;
}

/** Says an early end and makes its code 13 (§5.258); `waiting` names what was still waiting (the engines' searches). */
export function guardEarlyEnd(name: string, waiting: () => string = () => ''): void {
  process.on('beforeExit', () => {
    if (ending) return;
    ending = true;
    try {
      writeSync(2, `${earlyEndText(name, lastStep, waiting())}\n`);
    } catch {
      // stderr gone: the code still says it.
    }
    process.exitCode = 13;
  });
}

/** Exits with `code` once stdout and stderr have taken what was written (pipes are asynchronous on Windows). */
export function exitWhenWritten(code: number, settle?: () => Promise<unknown>): void {
  ending = true;
  startWatchdog(code);
  let left = 2;
  const done = () => {
    if (--left > 0) return;
    if (!settle) {
      stepReached(`the output written; process.exit(${code}) called`);
      process.exit(code);
      return;
    }
    process.exitCode = code;
    stepReached('the output written; letting go of what holds threads (ONNX sessions, engines, fetch sockets)');
    const bounded = Promise.race([settle().then(() => stepReached('all let go; waiting for the loop to empty'), () => undefined), new Promise((r) => setTimeout(r, GRACE_MS).unref())]);
    void bounded.then(() => {
      // The loop ends on its own when nothing is left open; this timer holds nothing (unref) and only fires if something does.
      // Said when it fires (§5.242), so a run that ends this way on Windows names what is left for the next fix.
      setTimeout(() => {
        process.stderr.write(`exit: something still held the process ${GRACE_MS / 1000} s after its work was let go (${heldText()}); made to exit with ${code}\n`);
        stepReached(`something still held the loop (${heldText()}); process.exit(${code}) called`);
        process.exit(code);
      }, GRACE_MS).unref();
    });
  };
  // A stream that never drains (a closed pipe) must not keep the process: exit anyway after a moment.
  setTimeout(() => {
    stepReached(`stdout or stderr never drained; process.exit(${code}) called`);
    process.exit(code);
  }, settle ? 3 * GRACE_MS : GRACE_MS).unref();
  process.stdout.write('', done);
  process.stderr.write('', done);
}

/**
 * What holds handles let go one after the other, in the order given (the batch h2-apply-2026-12-16: `grow` stopped on a
 * refusal with its explorer's sockets open and ended in Node's "Assertion failed: !(handle->flags & UV_HANDLE_CLOSING),
 * file src\win\async.c, line 76", exit 127, as process.exit() was called with them still open). Each step is the ending's
 * step reached (the watchdog's words), and said on stderr where REPWORKS_EXIT_TRACE is set (the tests read the order); a
 * step that fails is passed over, the next one still taken.
 */
export async function inOrder(steps: readonly (readonly [string, () => unknown])[]): Promise<void> {
  const trace = !!process.env['REPWORKS_EXIT_TRACE'];
  for (const [name, f] of steps) {
    stepReached(`the output written; letting go of ${name}`);
    if (trace) writeSync(2, `exit: letting go of ${name}\n`);
    try {
      await f();
    } catch {
      // Let go as far as it could be.
    }
  }
}

/** What still holds the event loop, by kind, for the line above (Node's own count; an empty string where it has none). */
function heldText(): string {
  const get = (process as unknown as { getActiveResourcesInfo?: () => string[] }).getActiveResourcesInfo;
  const kinds = get ? get() : [];
  const n = new Map<string, number>();
  for (const k of kinds) n.set(k, (n.get(k) ?? 0) + 1);
  return [...n].map(([k, c]) => `${c} ${k}`).join(', ') || 'nothing Node names';
}

/** Fetch's open sockets let go (undici's global dispatcher, §5.242): a keep-alive socket holds the loop for seconds after the last request. */
export async function closeFetch(): Promise<void> {
  const dispatcher = (globalThis as Record<symbol, { close?(): Promise<void> } | undefined>)[Symbol.for('undici.globalDispatcher.1')];
  await dispatcher?.close?.().catch(() => undefined);
}
