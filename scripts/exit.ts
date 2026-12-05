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
// And an outside watchdog (PLAN.md §5.256): `practical` and `practical.ts --depth 5` on the owner's PC (Windows, the local
// index, Maia on, batch bf4-bg5-2026-12-05) printed their report and last line and then sat for about 15 minutes, and the
// line above ("exit: something still held the process …") never came. So no timer of the process could run any more: its
// one JavaScript thread was held in a native call (an ONNX session let go, a console write) or in Node's own shutdown after
// the loop ended or process.exit() was called (a native library's threads joined at unload: the classic Windows hang),
// where nothing in the process can act. Not reproduced on Linux (practical.ts with Maia ends about a second after its last
// line). So on Windows, where it was met, every ending first starts a small process of its own that watches this one: gone
// within WATCHDOG_MS, the watchdog ends at once and says nothing; still there, it says so on stderr, with the last step
// of the ending this process reached, and ends it from outside (TerminateProcess, which runs nothing more inside it).
// Windows gives a process ended that way the code 1, whatever it set: the watchdog says the code it had set, and
// practical.ts writes it into its --summary file first, which `audit.ts moves` and `audit.ts practical` read.
// REPWORKS_EXIT_WATCHDOG_MS turns it on elsewhere (a test) and sets its wait; 0 turns it off.

import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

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

// The watchdog, run as `node -e WATCHDOG <pid> <ms> <code> <step file>`: polls the process every 200 ms; gone, it ends
// quietly (and removes the step file); still there after <ms>, it says so with the last step reached and ends it.
const WATCHDOG = `
const [pid, ms, code, file] = process.argv.slice(1);
const fs = require('node:fs');
const t0 = Date.now();
const alive = () => { try { process.kill(Number(pid), 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const step = () => { try { return fs.readFileSync(file, 'utf8').trim(); } catch { return 'not known'; } };
const end = () => { try { fs.unlinkSync(file); } catch {} process.exit(0); };
setInterval(() => {
  if (!alive()) end();
  if (Date.now() - t0 < Number(ms)) return;
  process.stderr.write('exit: the process (pid ' + pid + ') was still running ' + Math.round(Number(ms) / 1000) + ' s after its work ended; the last step of its ending it reached: ' + step() + '. Ended from outside by its watchdog (PLAN.md §5.256); the code it had set was ' + code + (process.platform === 'win32' ? ' (Windows gives a process ended so the code 1)' : '') + '.\\n');
  try { process.kill(Number(pid), 'SIGKILL'); } catch {}
  end();
}, 200);
`;

let stepFile: string | undefined;
/** The step of its ending the process has reached, for the watchdog's words (a small file it reads; nothing when none runs). */
function stepReached(text: string): void {
  if (!stepFile) return;
  try {
    writeFileSync(stepFile, `${text}\n`);
  } catch {
    // Only words for a message.
  }
}

/** Starts the watchdog (§5.256) when `watchdogMs()` says so; it holds nothing of this process (unref, its stdin and stdout closed). */
export function startWatchdog(code: number, ms = watchdogMs()): void {
  if (!(ms > 0) || stepFile) return;
  stepFile = join(tmpdir(), `repworks-exit-${process.pid}.txt`);
  stepReached('the work done, the output being written');
  try {
    const child = spawn(process.execPath, ['-e', WATCHDOG, String(process.pid), String(ms), String(code), stepFile], { stdio: ['ignore', 'ignore', 'inherit'], windowsHide: true });
    child.on('error', () => undefined);
    child.unref();
  } catch {
    // No watchdog: the endings above still run.
  }
}

/** Exits with `code` once stdout and stderr have taken what was written (pipes are asynchronous on Windows). */
export function exitWhenWritten(code: number, settle?: () => Promise<unknown>): void {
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
