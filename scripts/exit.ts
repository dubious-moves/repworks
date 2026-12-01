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

/** How long a process that set its code may still run before it is made to exit (something still open). */
export const GRACE_MS = 3000;

/** Exits with `code` once stdout and stderr have taken what was written (pipes are asynchronous on Windows). */
export function exitWhenWritten(code: number, settle?: () => Promise<unknown>): void {
  let left = 2;
  const done = () => {
    if (--left > 0) return;
    if (!settle) {
      process.exit(code);
      return;
    }
    process.exitCode = code;
    const bounded = Promise.race([settle().catch(() => undefined), new Promise((r) => setTimeout(r, GRACE_MS).unref())]);
    void bounded.then(() => {
      // The loop ends on its own when nothing is left open; this timer holds nothing (unref) and only fires if something does.
      // Said when it fires (§5.242), so a run that ends this way on Windows names what is left for the next fix.
      setTimeout(() => {
        process.stderr.write(`exit: something still held the process ${GRACE_MS / 1000} s after its work was let go (${heldText()}); made to exit with ${code}\n`);
        process.exit(code);
      }, GRACE_MS).unref();
    });
  };
  // A stream that never drains (a closed pipe) must not keep the process: exit anyway after a moment.
  setTimeout(() => process.exit(code), settle ? 3 * GRACE_MS : GRACE_MS).unref();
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
