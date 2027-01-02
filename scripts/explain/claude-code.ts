// One question to Claude Code on this computer, signed in with the owner's own plan (PLAN.md §5.342): `claude -p` with no
// tools, no settings, no memory and no session kept, the question on stdin, the answer held to a JSON schema.
//
// It must cost nothing but the plan (the owner, 2027-01-02: "if it isn't covered by the subscription I'm not
// interested"), so:
// - the variables that would send it to a paid API key or a cloud provider are taken out of its environment, his settings
//   files (which may name a key) are not read, and a run that says it uses a key all the same is stopped;
// - Claude Code says after each answer how full the plan's windows are and whether the request was past them (paid extra
//   usage, if that is turned on in the account). Nothing is asked while a window is as good as full, and after a request
//   past the plan nothing more until the window starts again (src/core/explain/limits.ts). One request can still cross the line.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync, mkdtempSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { createInterface } from 'node:readline';

export const MODELS = ['sonnet', 'opus', 'haiku'] as const;
export type Model = (typeof MODELS)[number];

export interface Command {
  cmd: string;
  args: string[];
}

/**
 * How to start Claude Code. On Windows npm installs a `claude.cmd`, which Node won't start without a shell: what it starts
 * is looked for beside it. `given`: a path from `--claude` or REPWORKS_CLAUDE.
 */
export function findClaude(given: string | undefined, env: NodeJS.ProcessEnv = process.env, platform: string = process.platform, exists: (path: string) => boolean = existsSync, home = homedir()): Command | undefined {
  const script = (path: string): Command => (/\.[cm]?[jt]s$/i.test(path) ? { cmd: process.execPath, args: [path] } : { cmd: path, args: [] });
  if (given) return exists(given) ? script(given) : undefined;
  const windows = platform === 'win32';
  const dirs = (env['PATH'] ?? env['Path'] ?? '').split(windows ? ';' : delimiter).filter(Boolean);
  // The native installer's folder, which a terminal opened before the install hasn't on its PATH.
  dirs.push(join(home, '.local', 'bin'));
  for (const dir of dirs) {
    if (!windows) {
      if (exists(join(dir, 'claude'))) return { cmd: join(dir, 'claude'), args: [] };
      continue;
    }
    if (exists(join(dir, 'claude.exe'))) return { cmd: join(dir, 'claude.exe'), args: [] };
    if (!exists(join(dir, 'claude.cmd'))) continue;
    const pkg = join(dir, 'node_modules', '@anthropic-ai', 'claude-code');
    for (const path of [join(pkg, 'bin', 'claude.exe'), join(pkg, 'cli.js')]) if (exists(path)) return script(path);
  }
  return undefined;
}

/** What would send the question anywhere but the plan. */
const PAID = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL', 'ANTHROPIC_PROFILE', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY'];

export function planOnly(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const out = { ...env };
  for (const k of Object.keys(out)) if (PAID.includes(k.toUpperCase())) delete out[k];
  return out;
}

export type Failure = 'missing' | 'signin' | 'paid' | 'limit' | 'busy' | 'timeout' | 'stopped' | 'claude';

export class ClaudeError extends Error {
  readonly kind: Failure;
  constructor(kind: Failure, message: string) {
    super(message);
    this.name = 'ClaudeError';
    this.kind = kind;
  }
}

export interface Ask {
  system: string;
  prompt: string;
  schema: unknown;
  model: Model;
  effort: string;
}
export interface Answered {
  answer: unknown;
  /** The model that answered. */
  model: string;
  tokens: { in: number; out: number };
  ms: number;
}

/** A question takes half a minute or so; one this long has hung. */
export const TIMEOUT_MS = 240_000;

let empty: string | undefined;
/** An empty folder to run in, so no project's files are about. */
const emptyDir = () => (empty ??= mkdtempSync(join(tmpdir(), 'repworks-explain-')));

const SIGN_IN = 'Claude Code isn’t signed in on this PC: run `claude` in a terminal there, then `/login` with your Claude plan.';

const notStarted = (e: Error) => new ClaudeError('missing', `Claude Code could not be started: ${e.message}`);
/** Claude Code started; some failures are thrown here (Windows, a path that is no program), others come as its `error`. */
function begin(command: Command, args: readonly string[], env: NodeJS.ProcessEnv): ChildProcessWithoutNullStreams {
  try {
    return spawn(command.cmd, [...command.args, ...args], { cwd: emptyDir(), env: planOnly(env), windowsHide: true });
  } catch (e) {
    throw notStarted(e as Error);
  }
}

export function askClaude(command: Command, ask: Ask, o: { env?: NodeJS.ProcessEnv; signal?: AbortSignal; onLimits?(info: unknown): void; timeout?: number } = {}): Promise<Answered> {
  const started = Date.now();
  const args = [
    '-p',
    ...['--model', ask.model, '--effort', ask.effort],
    ...['--tools', ''],
    ...['--setting-sources', ''],
    '--safe-mode',
    '--strict-mcp-config',
    '--no-session-persistence',
    ...['--system-prompt', ask.system],
    ...['--json-schema', JSON.stringify(ask.schema)],
    ...['--output-format', 'stream-json'],
    '--verbose',
  ];
  return new Promise((resolve, reject) => {
    const child = begin(command, args, o.env ?? process.env);
    let over = false;
    let said = '';
    const end = (done: () => void) => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      o.signal?.removeEventListener('abort', stop);
      child.kill();
      done();
    };
    const fail = (kind: Failure, message: string) => end(() => reject(new ClaudeError(kind, message)));
    const stop = () => fail('stopped', 'Stopped.');
    const timer = setTimeout(() => fail('timeout', `Claude Code gave no answer in ${Math.round((o.timeout ?? TIMEOUT_MS) / 1000)} seconds.`), o.timeout ?? TIMEOUT_MS);
    if (o.signal?.aborted) return stop();
    o.signal?.addEventListener('abort', stop);
    child.on('error', (e) => end(() => reject(notStarted(e))));
    child.stderr.on('data', (d: Buffer) => (said = (said + d.toString()).slice(-2000)));
    // A child that ended before it read the question: its exit says why.
    child.stdin.on('error', () => undefined);
    child.stdin.end(ask.prompt);
    createInterface({ input: child.stdout }).on('line', (line) => {
      let m: Record<string, unknown>;
      try {
        m = JSON.parse(line) as Record<string, unknown>;
      } catch {
        said = `${said}${line}\n`.slice(-2000);
        return;
      }
      if (m['type'] === 'system' && m['subtype'] === 'init') {
        const key = m['apiKeySource'];
        if (typeof key === 'string' && key !== 'none') fail('paid', `Claude Code on this PC uses an API key (${key}), which is paid for apart from your plan: stopped. Sign in with the plan: \`claude\`, then \`/login\`.`);
      } else if (m['type'] === 'rate_limit_event') o.onLimits?.(m['rate_limit_info']);
      else if (m['type'] === 'result') {
        const usage = (m['usage'] ?? {}) as Record<string, number | undefined>;
        const text = typeof m['result'] === 'string' ? m['result'] : '';
        if (m['is_error'] || m['structured_output'] === undefined) {
          const status = m['api_error_status'];
          if (/log ?in|authenticat|sign ?in/i.test(text) || status === 401) return fail('signin', SIGN_IN);
          if (/limit/i.test(text) || status === 429) return fail('limit', text || 'Your plan’s limit is reached.');
          return fail('claude', text ? text.slice(0, 400) : 'Claude gave no answer in the form asked for.');
        }
        const models = Object.keys((m['modelUsage'] ?? {}) as object);
        end(() =>
          resolve({
            answer: m['structured_output'],
            model: models[0] ?? ask.model,
            tokens: { in: (usage['input_tokens'] ?? 0) + (usage['cache_creation_input_tokens'] ?? 0) + (usage['cache_read_input_tokens'] ?? 0), out: usage['output_tokens'] ?? 0 },
            ms: Date.now() - started,
          }),
        );
      }
    });
    child.on('close', (code) => {
      if (/unknown option/i.test(said)) return fail('claude', `This Claude Code is too old for the helper (${said.trim().split('\n')[0]}): run \`claude update\`.`);
      fail('claude', `Claude Code ended without an answer (exit code ${code})${said.trim() ? `: ${said.trim().slice(-300)}` : ''}.`);
    });
  });
}

export interface Account {
  version: string;
  /** "pro", "max" … when Claude Code says it. */
  plan?: string;
}

function output(command: Command, args: string[], env: NodeJS.ProcessEnv): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = begin(command, args, env);
    let out = '';
    const timer = setTimeout(() => child.kill(), 30_000);
    child.stdout.on('data', (d: Buffer) => (out += d.toString()));
    child.stdin.end();
    child.on('error', (e) => (clearTimeout(timer), reject(notStarted(e))));
    child.on('close', () => (clearTimeout(timer), resolve(out)));
  });
}

/** Claude Code's version and plan; throws when it isn't signed in, or not with a plan. */
export async function account(command: Command, env: NodeJS.ProcessEnv = process.env): Promise<Account> {
  const version = (await output(command, ['--version'], env)).trim().split(/\s+/)[0] ?? '';
  let status: Record<string, unknown> = {};
  try {
    status = JSON.parse(await output(command, ['auth', 'status'], env)) as Record<string, unknown>;
  } catch (e) {
    if (e instanceof ClaudeError) throw e;
    // A version that doesn't say: each run still says whether it uses a key.
    return { version };
  }
  if (status['loggedIn'] === false) throw new ClaudeError('signin', SIGN_IN);
  const how = String(status['authMethod'] ?? '');
  const by = String(status['apiProvider'] ?? 'firstParty');
  if (/api_?key|console|third/i.test(how) || by !== 'firstParty') throw new ClaudeError('paid', `Claude Code on this PC is signed in by ${how || by}, which is paid for apart from your plan. Sign in with the plan: \`claude\`, then \`/login\`.`);
  return { version, ...(typeof status['subscriptionType'] === 'string' ? { plan: status['subscriptionType'] } : {}) };
}
