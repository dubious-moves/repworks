// Explain's helper (PLAN.md §5.342): who it answers, how it starts Claude Code, and that it never asks past the plan or
// with a paid key. Claude Code is stood in for by test/support/fakeClaude.mjs.
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { account, askClaude, ClaudeError, findClaude, planOnly } from '../../../scripts/explain/claude-code.ts';
import { helper, SITE } from '../../../scripts/explain/helper.ts';

const FAKE = join(import.meta.dirname, '..', '..', 'support', 'fakeClaude.mjs');
const command = { cmd: process.execPath, args: [FAKE] };
const env = { PATH: process.env['PATH'] ?? '', ANTHROPIC_API_KEY: 'a-key', CLAUDE_CODE_USE_BEDROCK: '1' };
const QUESTION = { system: 'Rules.\nTwo lines "quoted".', schema: { type: 'object' }, model: 'sonnet' };

async function start(t: TestContext, o: { env?: NodeJS.ProcessEnv; missing?: true } = {}) {
  const server = helper({ command: o.missing ? undefined : command, origins: [SITE], effort: 'medium', env: o.env ?? env });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => void (server.closeAllConnections(), server.close()));
  const port = (server.address() as AddressInfo).port;
  const ask = async (prompt: string, init: { origin?: string; type?: string; body?: string; signal?: AbortSignal } = {}) => {
    const res = await fetch(`http://127.0.0.1:${port}/ask`, {
      method: 'POST',
      headers: { 'content-type': init.type ?? 'application/json', origin: init.origin ?? SITE },
      body: init.body ?? JSON.stringify({ ...QUESTION, prompt }),
      ...(init.signal ? { signal: init.signal } : {}),
    });
    return { status: res.status, allow: res.headers.get('access-control-allow-origin'), json: (await res.json()) as Record<string, any> };
  };
  return { port, ask };
}

test('a question is asked with no tools, no settings and no key, and answered with the plan’s use', async (t) => {
  const { ask } = await start(t);
  const { status, allow, json } = await ask('why g4');
  assert.deepEqual([status, allow, json.ok, json.model], [200, SITE, true, 'claude-sonnet']);
  assert.equal(json.answer.prompt, 'why g4');
  const args = json.answer.args as string[];
  const after = (name: string) => args[args.indexOf(name) + 1];
  assert.deepEqual([after('--tools'), after('--setting-sources'), after('--model'), after('--effort'), after('--system-prompt')], ['', '', 'sonnet', 'medium', QUESTION.system]);
  for (const flag of ['-p', '--safe-mode', '--strict-mcp-config', '--no-session-persistence']) assert.ok(args.includes(flag), flag);
  assert.deepEqual(json.answer.keys, []);
  assert.deepEqual(json.tokens, { in: 1012, out: 300 });
  assert.equal(json.limits.windows.five_hour.used, 0.1);
});

test('only the site is answered: another page, none, a page under another name, a form’s post', async (t) => {
  const { ask, port } = await start(t);
  const other = await ask('why', { origin: 'https://example.com' });
  assert.deepEqual([other.status, other.allow], [403, null]);
  assert.equal((await ask('why', { type: 'text/plain' })).status, 403);
  const bare = await fetch(`http://127.0.0.1:${port}/ask`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(bare.status, 403);
  const host = await new Promise<number>((done) => request({ port, host: '127.0.0.1', path: '/info', headers: { host: 'example.com' } }, (res) => (res.resume(), done(res.statusCode!))).end());
  assert.equal(host, 403);
  const pre = await fetch(`http://127.0.0.1:${port}/ask`, { method: 'OPTIONS', headers: { origin: SITE, 'access-control-request-method': 'POST' } });
  assert.deepEqual([pre.status, pre.headers.get('access-control-allow-origin'), pre.headers.get('access-control-allow-headers')], [204, SITE, 'content-type']);
  assert.equal((await ask('', { body: '{"prompt":"x"}' })).status, 400);
  assert.equal((await ask('', { body: 'not json' })).status, 400);
  assert.equal((await ask('', { body: JSON.stringify({ ...QUESTION, prompt: 'x', model: 'other' }) })).status, 400);
});

test('a paid key is stopped; past the plan or a full window, nothing more is asked', async (t) => {
  const paid = await (await start(t)).ask('paid x');
  assert.deepEqual([paid.json.ok, paid.json.kind], [false, 'paid']);
  for (const how of ['over', 'full']) {
    const { ask } = await start(t);
    // This answer came: it is given.
    assert.equal((await ask(`${how} x`)).json.ok, true);
    const next = await ask('why');
    assert.deepEqual([next.json.ok, next.json.kind], [false, 'limit'], how);
  }
});

test('signed out, at the limit, an old Claude Code, no answer, none installed: said in words', async (t) => {
  const { ask } = await start(t);
  const said = async (prompt: string) => {
    const { json } = await ask(prompt);
    assert.equal(json.ok, false);
    return `${json.kind}: ${json.message}`;
  };
  assert.match(await said('signedout x'), /^signin: .*\/login/);
  assert.match(await said('limit x'), /^limit: You’ve hit your session limit/);
  assert.match(await said('old x'), /^claude: .*claude update/);
  assert.match(await said('nothing x'), /^claude: words alone/);
  assert.match((await (await start(t, { missing: true })).ask('why')).json.message, /isn’t installed/);
});

test('one question at a time; a page that goes away stops Claude, and the next is asked', async (t) => {
  const { ask } = await start(t);
  const gone = new AbortController();
  const slow = ask('slow x', { signal: gone.signal }).catch((e: Error) => e.name);
  await new Promise((r) => setTimeout(r, 300));
  assert.equal((await ask('why')).json.kind, 'busy');
  gone.abort();
  assert.equal(await slow, 'AbortError');
  let json: Record<string, any> = {};
  for (let i = 0; i < 40 && json.ok !== true; i++) {
    json = (await ask('why')).json;
    if (json.ok !== true) await new Promise((r) => setTimeout(r, 50));
  }
  assert.equal(json.ok, true);
});

test('/info: the version and the plan, or why not; a hung answer times out', async (t) => {
  const info = async (env_: NodeJS.ProcessEnv) => (await (await fetch(`http://127.0.0.1:${(await start(t, { env: env_ })).port}/info`)).json()) as Record<string, unknown>;
  assert.deepEqual(await info(env), { helper: 1, ok: true, version: '2.1.358', plan: 'pro' });
  assert.equal((await info({ ...env, FAKE_AUTH: 'none' }))['kind'], 'signin');
  assert.equal((await info({ ...env, FAKE_AUTH: 'api_key' }))['kind'], 'paid');
  await assert.rejects(account({ cmd: join(FAKE, 'nothing'), args: [] }, env), (e) => e instanceof ClaudeError && e.kind === 'missing');
  await assert.rejects(askClaude(command, { ...QUESTION, prompt: 'slow x', model: 'sonnet', effort: 'low' }, { env, timeout: 400 }), (e) => e instanceof ClaudeError && e.kind === 'timeout');
});

test('Claude Code is found: on PATH, where the installer puts it, and what npm’s claude.cmd starts on Windows', () => {
  const find = (platform: string, path: string, ...there: string[]) => findClaude(undefined, { PATH: path }, platform, (p) => there.includes(p), '/home/me');
  assert.deepEqual(find('linux', '/bin:/opt/bin', '/opt/bin/claude'), { cmd: '/opt/bin/claude', args: [] });
  assert.deepEqual(find('linux', '/bin', '/home/me/.local/bin/claude'), { cmd: '/home/me/.local/bin/claude', args: [] });
  assert.deepEqual(find('win32', '/a;/npm', '/npm/claude.exe'), { cmd: '/npm/claude.exe', args: [] });
  const pkg = '/npm/node_modules/@anthropic-ai/claude-code';
  assert.deepEqual(find('win32', '/npm', '/npm/claude.cmd', `${pkg}/cli.js`), { cmd: process.execPath, args: [`${pkg}/cli.js`] });
  assert.deepEqual(find('win32', '/npm', '/npm/claude.cmd', `${pkg}/bin/claude.exe`, `${pkg}/cli.js`), { cmd: `${pkg}/bin/claude.exe`, args: [] });
  assert.equal(find('win32', '/npm', '/npm/claude.cmd'), undefined);
  assert.equal(findClaude('/nowhere', {}, 'linux', () => false), undefined);
  assert.deepEqual(planOnly({ PATH: 'x', Anthropic_Api_Key: 'k', ANTHROPIC_BASE_URL: 'u' }), { PATH: 'x' });
});
