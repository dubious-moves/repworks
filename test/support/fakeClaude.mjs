// Claude Code stood in for (PLAN.md §5.342), for the helper's tests: what it is started with goes into the answer, and the
// question's first word says how it behaves.
const args = process.argv.slice(2);
const say = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
if (args[0] === '--version') {
  console.log('2.1.358 (Claude Code)');
} else if (args[0] === 'auth') {
  const how = process.env.FAKE_AUTH ?? 'claude.ai';
  say(how === 'none' ? { loggedIn: false } : { loggedIn: true, authMethod: how, apiProvider: 'firstParty', subscriptionType: 'pro' });
} else {
  let prompt = '';
  process.stdin.on('data', (d) => (prompt += d));
  process.stdin.on('end', () => {
    const [how] = prompt.split(' ');
    if (how === 'old') {
      console.error("error: unknown option '--safe-mode'");
      process.exit(1);
    }
    say({ type: 'system', subtype: 'init', apiKeySource: how === 'paid' ? 'ANTHROPIC_API_KEY' : 'none' });
    if (how === 'slow') return void setTimeout(() => undefined, 60_000);
    const resetsAt = Math.round(Date.now() / 1000) + 3600;
    say({ type: 'rate_limit_event', rate_limit_info: { resetsAt, isUsingOverage: how === 'over', unifiedWindows: { five_hour: { utilization: how === 'full' ? 0.99 : 0.1, resetsAt } } } });
    if (how === 'signedout') return say({ type: 'result', is_error: true, result: 'Not logged in · Please run /login' });
    if (how === 'limit') return say({ type: 'result', is_error: true, result: 'You’ve hit your session limit · resets 3pm' });
    if (how === 'nothing') return say({ type: 'result', is_error: false, result: 'words alone' });
    say({
      type: 'result',
      is_error: false,
      structured_output: { prompt, args, keys: Object.keys(process.env).filter((k) => /^ANTHROPIC|^CLAUDE_CODE_USE/.test(k)) },
      modelUsage: { 'claude-sonnet': {} },
      usage: { input_tokens: 2, cache_creation_input_tokens: 1000, cache_read_input_tokens: 10, output_tokens: 300 },
    });
  });
}
