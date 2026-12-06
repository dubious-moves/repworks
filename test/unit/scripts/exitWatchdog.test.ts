// The exit watchdog rebuilt (PLAN.md §5.257): it reads the watched process gone when a pipe from it ends, not by its pid
// (a pid that reads gone while the pipe is open, as a Windows process whose exit code is set but which still hangs in its
// exit, is still ended); old step files cleaned; and a parent of ours that runs one of our scripts watches it itself
// (`runOwn`), ends it once it sits past the wait after its work, and reads the code it had set.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanStale, readSteps, WATCHDOG_LOG } from '../../../scripts/exit-watchdog.ts';

const ROOT = new URL('../../../', import.meta.url).pathname;
const WATCHDOG = join(ROOT, 'scripts', 'exit-watchdog.ts');
const EXIT = join(ROOT, 'scripts', 'exit.ts');

/** A pid that was a process a moment ago: signal 0 reads it gone (ESRCH). */
async function deadPid(): Promise<number> {
  const c = spawn(process.execPath, ['-e', '']);
  await new Promise((r) => c.on('exit', r));
  return c.pid!;
}

function collect(c: ReturnType<typeof spawn>): Promise<{ status: number | null; stdout: string; stderr: string }> {
  let stdout = '';
  let stderr = '';
  c.stdout?.on('data', (d) => (stdout += d));
  c.stderr?.on('data', (d) => (stderr += d));
  return new Promise((resolve) => c.on('close', (status) => resolve({ status, stdout, stderr })));
}

test('the watchdog reads its process by the pipe from it: a pid that reads gone with the pipe open is still ended, the step and code said', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-wd-'));
  try {
    const pid = await deadPid();
    // The check of §5.256 (libuv's signal 0: GetExitCodeProcess on Windows) reads this pid gone.
    assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
    const file = join(dir, `repworks-exit-${pid}.txt`);
    writeFileSync(file, `${JSON.stringify({ code: 4, step: 'all let go; waiting for the loop to empty' })}\n`);
    const env = { ...process.env, TMPDIR: dir, TEMP: dir, TMP: dir };
    const t0 = Date.now();
    const wd = spawn(process.execPath, [WATCHDOG, String(pid), '800', '4', file], { stdio: ['pipe', 'ignore', 'pipe'], env });
    const got = collect(wd);
    // The pipe stays open (the process "still there") until the line has come.
    let stderr = '';
    wd.stderr!.on('data', (d) => (stderr += d));
    while (!/was still running/.test(stderr) && Date.now() - t0 < 10_000) await new Promise((r) => setTimeout(r, 50));
    assert.ok(Date.now() - t0 >= 700, 'not before its wait');
    wd.stdin!.end();
    const r = await got;
    assert.equal(r.status, 0);
    assert.match(r.stderr, new RegExp(`^exit: the process \\(pid ${pid}\\) was still running 1 s after its work ended; the last step of its ending it reached: all let go; waiting for the loop to empty\\. Ended from outside by its watchdog \\(PLAN\\.md §5\\.257\\); the code it had set was 4\\.\\nexit: the process \\(pid ${pid}\\) was gone \\d+\\.\\d s after its watchdog ended it\\.\\n$`));
    assert.equal(existsSync(file), false, 'its step file removed');
    // The same lines in the temp folder's log, for a run in a console.
    assert.match(readFileSync(join(dir, WATCHDOG_LOG), 'utf8'), /was still running 1 s after its work ended/);

    // Control: the pipe ends at once (the process gone): nothing said, the step file removed, nothing logged.
    rmSync(join(dir, WATCHDOG_LOG));
    writeFileSync(file, `${JSON.stringify({ code: 0, step: 'x' })}\n`);
    const quiet = spawn(process.execPath, [WATCHDOG, String(pid), '800', '0', file], { stdio: ['pipe', 'ignore', 'pipe'], env });
    quiet.stdin!.end();
    const q = await collect(quiet);
    assert.deepEqual([q.status, q.stderr], [0, '']);
    assert.equal(existsSync(file), false);
    assert.equal(existsSync(join(dir, WATCHDOG_LOG)), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the step files left over: older than a day with their process not running are removed, the rest kept', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-wd-'));
  try {
    const old = (Date.now() - 2 * 24 * 3600 * 1000) / 1000;
    const files = { oldDead: 'repworks-exit-111.txt', oldChild: 'repworks-exit-111-child-3.txt', oldRunning: 'repworks-exit-222.txt', newDead: 'repworks-exit-333.txt', log: WATCHDOG_LOG, other: 'repworks-practical-111-1.json' };
    for (const [k, f] of Object.entries(files)) {
      writeFileSync(join(dir, f), 'the work done, the output being written\n');
      if (k !== 'newDead') utimesSync(join(dir, f), old, old);
    }
    const running = (pid: number) => pid === 222;
    assert.equal(cleanStale(dir, Date.now(), running), 2);
    assert.deepEqual(readdirSync(dir).sort(), [files.oldRunning, files.newDead, files.log, files.other].sort());
    // A step file of §5.256 (plain text) still reads.
    assert.deepEqual(readSteps(join(dir, files.newDead)), { step: 'the work done, the output being written' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('runOwn: a script of ours that sits after its work is ended by the command that ran it, its code and output kept; a clean one is left alone', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-wd-'));
  try {
    const child = join(dir, 'child.mjs');
    // Its output, whether the steps' variable reached it (it must not reach what it starts), then an ending that never returns.
    writeFileSync(child, `import { exitWhenWritten } from ${JSON.stringify(EXIT)};\nprocess.stdout.write('out ' + (process.env.REPWORKS_EXIT_STEPS === undefined ? 'taken' : 'left') + '\\n');\nexitWhenWritten(3, process.argv[2] === 'held' ? async () => { for (;;) {} } : async () => undefined);\n`);
    const parent = join(dir, 'parent.mjs');
    writeFileSync(parent, `import { runOwn } from ${JSON.stringify(EXIT)};\nconst r = await runOwn([${JSON.stringify(child)}, ...process.argv.slice(2)], { name: 'child.mjs', stdio: ['ignore', 'pipe', 'inherit'], ms: 1000 });\nprocess.stdout.write(JSON.stringify(r));\n`);
    // The child's own watchdog would be on (REPWORKS_EXIT_WATCHDOG_MS): with a parent watching, it starts none.
    const env = { ...process.env, TMPDIR: dir, TEMP: dir, TMP: dir, REPWORKS_EXIT_WATCHDOG_MS: '' };
    const t0 = Date.now();
    const held = await collect(spawn(process.execPath, [parent, 'held'], { env }));
    assert.ok(Date.now() - t0 < 10_000, `ended in ${Date.now() - t0} ms`);
    assert.equal(held.status, 0);
    assert.deepEqual(JSON.parse(held.stdout), { status: 3, stdout: 'out taken\n', ended: true });
    assert.match(held.stderr, /^exit: child\.mjs \(pid \d+\) was still running 1 s after its work ended; the last step of its ending it reached: the output written; letting go of what holds threads \(ONNX sessions, engines, fetch sockets\)\. Ended from outside by the command that ran it \(PLAN\.md §5\.257\); the code it had set was 3, read as its code\.\n$/);
    assert.deepEqual(readdirSync(dir).filter((f) => f.startsWith('repworks-exit-')), [], 'no step file left');

    const clean = await collect(spawn(process.execPath, [parent], { env }));
    assert.deepEqual([clean.status, clean.stderr], [0, '']);
    assert.deepEqual(JSON.parse(clean.stdout), { status: 3, stdout: 'out taken\n', ended: false });
    assert.deepEqual(readdirSync(dir).filter((f) => f.startsWith('repworks-exit-')), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
