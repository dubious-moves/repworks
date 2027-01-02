#!/usr/bin/env node
// Explain's helper (PLAN.md §5.342): a small server on the owner's PC that the app's Explain button asks, and that asks
// Claude Code there, signed in with his own plan. Started in a terminal and left running:
//
//   node scripts/explain/helper.ts [--port 9338] [--effort low] [--claude <path>] [--origin <another site>]
//
// It answers the app's own site only (the page's Origin is checked, and a request without one is refused), listens on this
// computer alone, asks one question at a time, gives Claude no tools, and never goes past the plan (claude-code.ts).
//
//   GET  /info   what answers: { helper: 1, version, plan?, limits? }
//   POST /ask    { system, prompt, schema, model } -> { ok: true, answer, model, tokens, ms, limits? }
//                                                  or { ok: false, kind, message, limits? }
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { account, askClaude, ClaudeError, findClaude, MODELS, type Account, type Command, type Model } from './claude-code.ts';
import { readLimits, spent, usedWords, type Limits } from '../../src/core/explain/limits.ts';

export const SITE = 'https://dubious-moves.github.io';
export const PORT = 9338;
/** A question with its facts is some 15,000 characters. */
const BODY_MAX = 400_000;
/** Windows takes 32,767 characters of command line; the rules and the form are on it. */
const SYSTEM_MAX = 20_000;

export interface HelperOptions {
  command: Command | undefined;
  origins: readonly string[];
  effort: string;
  env?: NodeJS.ProcessEnv;
  log?(line: string): void;
}

export function helper(o: HelperOptions): Server {
  const log = o.log ?? (() => undefined);
  let who: Promise<Account> | undefined;
  let limits: Limits | undefined;
  let busy = false;
  const known = (): Promise<Account> => {
    if (!o.command) return Promise.reject(new ClaudeError('missing', 'Claude Code isn’t installed on this PC (or not found: `--claude <path>`).'));
    who ??= account(o.command, o.env);
    // Signed in since: asked again next time.
    who.catch(() => (who = undefined));
    return who;
  };

  async function ask(body: string, signal: AbortSignal): Promise<unknown> {
    const q = JSON.parse(body) as Record<string, unknown>;
    const { system, prompt, schema, model } = q;
    if (typeof system !== 'string' || typeof prompt !== 'string' || !prompt || !schema || typeof schema !== 'object' || !MODELS.includes(model as Model)) throw new SyntaxError('not a question');
    if (system.length + JSON.stringify(schema).length > SYSTEM_MAX) throw new SyntaxError('too long');
    if (busy) throw new ClaudeError('busy', 'The helper is still on another question.');
    busy = true;
    try {
      await known();
      const no = spent(limits, Date.now());
      if (no) throw new ClaudeError('limit', no);
      const a = await askClaude(o.command!, { system, prompt, schema, model: model as Model, effort: o.effort }, { signal, ...(o.env ? { env: o.env } : {}), onLimits: (info) => (limits = readLimits(info, limits, Date.now())) });
      log(`${a.model}: ${(a.ms / 1000).toFixed(0)} s, ${a.tokens.in} tokens read, ${a.tokens.out} written${limits ? ` (${usedWords(limits)})` : ''}`);
      return { ok: true, ...a, ...(limits ? { limits } : {}) };
    } finally {
      busy = false;
    }
  }

  return createServer((req, res) => {
    const origin = req.headers.origin;
    const allowed = origin !== undefined && o.origins.includes(origin);
    if (allowed) {
      res.setHeader('access-control-allow-origin', origin);
      res.setHeader('vary', 'origin');
    }
    const send = (status: number, json: unknown) => {
      if (res.writableEnded || res.destroyed) return;
      res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify(json));
    };
    // A page elsewhere that points its own name at this computer comes with that name.
    const host = (req.headers.host ?? '').replace(/:\d+$/, '');
    if (!['localhost', '127.0.0.1', '[::1]'].includes(host) || (origin !== undefined && !allowed)) return send(403, { ok: false, kind: 'refused', message: 'This helper answers repworks only.' });
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'content-type', 'access-control-allow-private-network': 'true', 'access-control-max-age': '600' });
      return void res.end();
    }
    const path = (req.url ?? '/').split('?')[0];
    const failed = (e: unknown) => {
      if (e instanceof ClaudeError) {
        if (e.kind !== 'stopped') log(e.message);
        return send(200, { ok: false, kind: e.kind, message: e.message, ...(limits ? { limits } : {}) });
      }
      send(e instanceof SyntaxError ? 400 : 500, { ok: false, kind: 'refused', message: (e as Error).message });
    };
    if (req.method === 'GET' && path === '/info') return void known().then((a) => send(200, { helper: 1, ok: true, ...a, ...(limits ? { limits } : {}) }), (e) => (e instanceof ClaudeError ? send(200, { helper: 1, ok: false, kind: e.kind, message: e.message }) : failed(e)));
    if (req.method === 'POST' && path === '/ask') {
      if (!allowed || !/^application\/json\b/.test(req.headers['content-type'] ?? '')) return send(403, { ok: false, kind: 'refused', message: 'This helper answers repworks only.' });
      const gone = new AbortController();
      // The page closed or Cancel pressed: Claude is stopped, and uses no more of the plan.
      res.on('close', () => !res.writableFinished && gone.abort());
      return void readBody(req, res)
        .then((body) => (body === undefined ? undefined : ask(body, gone.signal).then((a) => send(200, a))))
        .catch(failed);
    }
    send(404, { ok: false, kind: 'refused', message: 'nothing here' });
  });
}

function readBody(req: IncomingMessage, res: ServerResponse): Promise<string | undefined> {
  return new Promise((resolve, reject) => {
    const parts: Buffer[] = [];
    let size = 0;
    req.on('data', (d: Buffer) => {
      size += d.length;
      if (size > BODY_MAX) {
        res.writeHead(413).end();
        req.destroy();
        return resolve(undefined);
      }
      parts.push(d);
    });
    req.on('end', () => resolve(Buffer.concat(parts).toString('utf8')));
    req.on('error', reject);
  });
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const flag = (name: string) => {
    const i = args.indexOf(name);
    return i < 0 ? undefined : args[i + 1];
  };
  if (args.includes('--help')) return void console.log('node scripts/explain/helper.ts [--port 9338] [--effort low] [--claude <path>] [--origin <another site>]');
  const port = Number(flag('--port') ?? PORT);
  const command = findClaude(flag('--claude') ?? process.env['REPWORKS_CLAUDE']);
  const extra = flag('--origin');
  if (!command) console.log('Claude Code was not found. Install it (https://code.claude.com/docs), run `claude` once and sign in with your plan, or name it with --claude <path>.');
  else {
    try {
      const a = await account(command);
      console.log(`Claude Code ${a.version}, signed in${a.plan ? ` with the ${a.plan} plan` : ''}.`);
    } catch (e) {
      console.log((e as Error).message);
    }
  }
  const server = helper({ command, origins: [SITE, ...(extra ? [extra] : [])], effort: flag('--effort') ?? 'low', log: (line) => console.log(`${new Date().toLocaleTimeString('en-GB')}  ${line}`) });
  server.on('error', (e: NodeJS.ErrnoException) => {
    console.error(e.code === 'EADDRINUSE' ? `Port ${port} is taken: the helper may be running already. Another port: --port ${port + 1} (and in the app's settings).` : e.message);
    process.exit(2);
  });
  server.listen(port, '127.0.0.1', () => console.log(`Explain's helper is on localhost:${port}. Leave this window open; Ctrl+C ends it.`));
}

if (import.meta.main) await main();
