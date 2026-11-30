// How a script ends (PLAN.md §5.233): with its exit code, once what it wrote to stdout and stderr is
// out, whatever is still open. A command that stopped on an error used to set process.exitCode and
// return, and the Stockfish processes and timers it had started kept Node waiting with nothing to
// do (an hour of a batch on the owner's PC, 2026-11-30). Every audit command and practical.ts end
// here; the engines' processes are stopped by their own exit hook (engine.ts).

/** Exits with `code` once stdout and stderr have taken what was written (pipes are asynchronous on Windows). */
export function exitWhenWritten(code: number): void {
  let left = 2;
  const done = () => {
    if (--left === 0) process.exit(code);
  };
  // A stream that never drains (a closed pipe) must not keep the process: exit anyway after a moment.
  setTimeout(() => process.exit(code), 3000).unref();
  process.stdout.write('', done);
  process.stderr.write('', done);
}
