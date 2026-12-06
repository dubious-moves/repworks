// The outside watchdog of a script's ending (PLAN.md §5.256, rebuilt in §5.257), run by exit.ts as
// `node scripts/exit-watchdog.ts <pid> <ms> <code> <step file>` with a pipe from the watched process on its stdin.
//
// The watched process is gone when that pipe ends: the kernel closes a process's handles only once nothing more of it
// runs (ExitProcess's step 6 on Windows, after the DLLs' detach), so the end of the pipe can neither come early nor be a
// pid used again. §5.256 asked the pid with `process.kill(pid, 0)`, which on Windows is libuv's GetExitCodeProcess: a
// process whose exit code is set reads gone while it may still be there (on the owner's PC, 2026-12-06, the hung
// practical.ts's watchdog ended quietly). Still open after <ms>: it says so on stderr (and in the temp folder's
// repworks-exit-watchdog.log, for a run in a console the detached watchdog cannot write to), with the last step of the
// ending reached, and ends the process from outside. It is spawned detached: libuv puts every child spawned without it
// into a job that kills it when its parent's handles close, so §5.256's watchdog died with every process it watched.
//
// On its start it also removes the step files older than a day whose process is not running (152 were left on his PC).

import { spawnSync } from 'node:child_process';
import { appendFileSync, readdirSync, readFileSync, statSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** The step reached and the code set, from a step file (exit.ts writes `{"code":N,"step":"…"}`; plain text from before §5.257). */
export function readSteps(file: string): { step: string; code?: number } {
  let text: string;
  try {
    text = readFileSync(file, 'utf8').trim();
  } catch {
    return { step: 'not known' };
  }
  try {
    const j = JSON.parse(text) as { step?: unknown; code?: unknown };
    return { step: typeof j.step === 'string' ? j.step : 'not known', ...(typeof j.code === 'number' ? { code: j.code } : {}) };
  } catch {
    return { step: text || 'not known' };
  }
}

/** Ends a process from outside (TerminateProcess on Windows, through taskkill as the batch did by hand; SIGKILL elsewhere). */
export function killFromOutside(pid: number, tree: boolean, platform: string = process.platform): string | undefined {
  if (platform === 'win32') {
    const r = spawnSync('taskkill', ['/F', ...(tree ? ['/T'] : []), '/PID', String(pid)], { encoding: 'utf8', windowsHide: true });
    if (r.status === 0) return undefined;
    // taskkill missing or refused: libuv's TerminateProcess.
    try {
      process.kill(pid, 'SIGKILL');
      return undefined;
    } catch (e) {
      return `${`${r.stderr ?? ''}`.trim() || r.error?.message || `taskkill exited ${r.status}`}; ${(e as Error).message}`;
    }
  }
  try {
    process.kill(pid, 'SIGKILL');
    return undefined;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'ESRCH' ? undefined : (e as Error).message;
  }
}

/** Whether a pid reads as a running process, for the cleanup only (a wrong "gone" there removes a day-old file, no more). */
function running(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** The step files left over (a watchdog killed with its process before §5.257, a run killed by hand): older than a day, process not running. */
export function cleanStale(dir: string, now: number, isRunning: (pid: number) => boolean = running, keep?: string): number {
  let removed = 0;
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return 0;
  }
  for (const name of names) {
    const m = /^repworks-exit-(\d+)[-.].*txt$/.exec(name);
    if (!m) continue;
    const file = join(dir, name);
    if (file === keep) continue;
    try {
      if (now - statSync(file).mtimeMs < 24 * 3600 * 1000 || isRunning(Number(m[1]))) continue;
      unlinkSync(file);
      removed++;
    } catch {
      // Gone already, or not ours to remove.
    }
  }
  return removed;
}

/** The log the watchdog's lines are kept in too (a console the detached watchdog cannot write to loses them). */
export const WATCHDOG_LOG = 'repworks-exit-watchdog.log';

function say(text: string): void {
  try {
    process.stderr.write(`${text}\n`);
  } catch {
    // No stderr to write to: the log has it.
  }
  try {
    appendFileSync(join(tmpdir(), WATCHDOG_LOG), `${new Date().toISOString()} ${text}\n`);
  } catch {
    // Only words.
  }
}

function main(): void {
  const [pidText, msText, codeText, file] = process.argv.slice(2);
  const pid = Number(pidText);
  const ms = Number(msText);
  if (!(pid > 0) || !(ms > 0) || !file) process.exit(2);
  process.stderr.on('error', () => undefined);
  let killedAt: number | undefined;
  // Gone: the pipe ended. Before the wait was over, nothing is said; after it, whether the kill took.
  const gone = () => {
    if (killedAt !== undefined) say(`exit: the process (pid ${pid}) was gone ${((Date.now() - killedAt) / 1000).toFixed(1)} s after its watchdog ended it.`);
    try {
      unlinkSync(file);
    } catch {
      // Removed already.
    }
    process.exit(0);
  };
  process.stdin.on('end', gone);
  process.stdin.on('close', gone);
  process.stdin.on('error', gone);
  process.stdin.resume();
  setTimeout(() => {
    const s = readSteps(file);
    say(`exit: the process (pid ${pid}) was still running ${Math.round(ms / 1000)} s after its work ended; the last step of its ending it reached: ${s.step}. Ended from outside by its watchdog (PLAN.md §5.257); the code it had set was ${s.code ?? codeText}${process.platform === 'win32' ? ' (Windows gives a process ended so the code 1)' : ''}.`);
    killedAt = Date.now();
    const failed = killFromOutside(pid, false);
    if (failed) say(`exit: the watchdog could not end the process (pid ${pid}): ${failed}.`);
    // The pipe ends once the process is gone; if it never does, said, and the watchdog goes.
    setTimeout(() => {
      say(`exit: the process (pid ${pid}) was still there 10 s after its watchdog ended it; end it by hand (taskkill /F /PID ${pid}).`);
      process.exit(0);
    }, 10_000);
  }, ms);
  cleanStale(tmpdir(), Date.now(), running, file);
}

if (process.argv[1] && /exit-watchdog\.ts$/.test(process.argv[1])) main();
