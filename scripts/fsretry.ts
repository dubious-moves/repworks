// File writes tried again when Windows refuses them for a moment (the batch h2-apply-2026-12-16 on his PC: practical.ts
// stopped on "UNKNOWN: unknown error, open …\since\practical\p3-screen_out.json" after 7 of 52 positions, and a rerun went
// on; a virus scanner or the search indexer holding the file just written is the likely cause). A write, append or rename
// that fails with UNKNOWN (libuv's code for it; EUNKNOWN read the same), EBUSY, EPERM or EACCES is tried again after a short
// pause, a few times, then the last error is thrown as before. Every other error is thrown at once. practical.ts,
// practical-lib.ts and audit.ts import their writes from here, so every report and cache write of theirs goes through it.
import * as fs from 'node:fs';

/** The error codes a write is tried again on. */
export const TRANSIENT_CODES: ReadonlySet<string> = new Set(['UNKNOWN', 'EUNKNOWN', 'EBUSY', 'EPERM', 'EACCES']);

/** The pauses between tries, in milliseconds: five more tries over about 4 seconds. */
export const RETRY_PAUSES_MS: readonly number[] = [100, 250, 500, 1000, 2000];

/** A pause that holds the thread (the writes are synchronous). */
export function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

export interface RetryOptions {
  pauses?: readonly number[];
  sleep?: (ms: number) => void;
  /** Told once a write went through after a refusal (stderr by default). */
  told?: (text: string) => void;
}

const codeOf = (e: unknown): string | undefined => (e && typeof e === 'object' && 'code' in e && typeof e.code === 'string' ? e.code : undefined);

/** `f` run, and run again after each pause while it fails with a transient code; the last error thrown when the pauses run out. */
export function retrying<T>(what: string, f: () => T, o: RetryOptions = {}): T {
  const pauses = o.pauses ?? RETRY_PAUSES_MS;
  const sleep = o.sleep ?? sleepSync;
  let codes: string[] = [];
  for (let i = 0; ; i++) {
    try {
      const out = f();
      if (codes.length) (o.told ?? ((t: string) => process.stderr.write(`${t}\n`)))(`note: ${what} was refused (${codes.join(', ')}) and went through on try ${i + 1} (a file held for a moment, as a virus scanner or the indexer does)`);
      return out;
    } catch (e) {
      const code = codeOf(e);
      if (code === undefined || !TRANSIENT_CODES.has(code) || i >= pauses.length) {
        if (codes.length && e instanceof Error) e.message += ` (tried ${i + 1} times over ${pauses.slice(0, i).reduce((a, b) => a + b, 0)} ms)`;
        throw e;
      }
      codes.push(code);
      sleep(pauses[i]!);
    }
  }
}

const nameOf = (p: fs.PathOrFileDescriptor | fs.PathLike): string => (typeof p === 'number' ? `file descriptor ${p}` : String(p));

/** `fs.writeFileSync`, tried again on a transient refusal. */
export function writeFileSync(file: fs.PathOrFileDescriptor, data: string | NodeJS.ArrayBufferView, options?: fs.WriteFileOptions): void {
  retrying(`writing ${nameOf(file)}`, () => fs.writeFileSync(file, data, options));
}

/** `fs.appendFileSync`, tried again on a transient refusal (a refused open has written nothing). */
export function appendFileSync(file: fs.PathOrFileDescriptor, data: string | Uint8Array, options?: fs.WriteFileOptions): void {
  retrying(`appending to ${nameOf(file)}`, () => fs.appendFileSync(file, data, options));
}

/** `fs.renameSync`, tried again on a transient refusal (Windows refuses a rename over a file another process holds). */
export function renameSync(from: fs.PathLike, to: fs.PathLike): void {
  retrying(`renaming ${nameOf(from)} to ${nameOf(to)}`, () => fs.renameSync(from, to));
}
