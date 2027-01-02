#!/usr/bin/env node
// Explain without the app (PLAN.md §5.342): the same run (src/core/explain/run.ts) with Stockfish under Node, Maia and
// Claude Code on this computer, to read its explanations and count what its test refuses, after a change of the prompt or
// to compare models. It uses the plan as the app does, and writes nothing but --out.
//
//   node scripts/explain/try.ts --line "1. e4 e5 2. Nf3" --played "Nf6"   a line to the position, and the move to explain
//   node scripts/explain/try.ts --fen "<FEN>" [--played Nf6] [--own Nc6]  no move: the best there; --own: the repertoire's
//   node scripts/explain/try.ts --cases cases.json [--out out.json]       [{ "fen" or "line", "played"?, "own"? }]
//        [--model sonnet|opus|haiku] [--effort low] [--depth 18] [--elo 2000] [--show-prompt] [--claude <path>]
import { readFileSync, writeFileSync } from 'node:fs';
import { Engine, positionOf } from '../ideas/engine.ts';
import { maia, releaseMaia } from '../ideas/maia.ts';
import { play } from '../../src/core/explain/claims.ts';
import { explain, NothingHeld, type Explained } from '../../src/core/explain/run.ts';
import { numberedLine } from '../../src/core/explain/prompt.ts';
import { readLimits, spent, usedWords, type Limits } from '../../src/core/explain/limits.ts';
import { askClaude, findClaude, MODELS, type Model } from './claude-code.ts';

interface Case {
  fen?: string;
  line?: string;
  played?: string;
  own?: string;
}

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i < 0 ? undefined : args[i + 1];
};
const stop = (message: string): never => {
  console.error(message);
  process.exit(2);
};

const model = (flag('--model') ?? 'sonnet') as Model;
if (!MODELS.includes(model)) stop(`--model ${MODELS.join('|')}`);
const effort = flag('--effort') ?? 'low';
const depth = Number(flag('--depth') ?? 18);
const elo = Number(flag('--elo') ?? 2000);
const command = findClaude(flag('--claude') ?? process.env['REPWORKS_CLAUDE']) ?? stop('Claude Code was not found: --claude <path>');
const file = flag('--cases');
const one: Case = { ...(flag('--fen') ? { fen: flag('--fen')! } : {}), ...(flag('--line') ? { line: flag('--line')! } : {}), ...(flag('--played') ? { played: flag('--played')! } : {}), ...(flag('--own') ? { own: flag('--own')! } : {}) };
const cases: Case[] = file ? (JSON.parse(readFileSync(file, 'utf8')) as Case[]) : one.fen || one.line !== undefined ? [one] : stop('a position: --line, --fen or --cases');

const engine = new Engine();
let limits: Limits | undefined;
const report: (Case & { result?: Explained; error?: string; dropped?: Explained['dropped']; answers: { ms: number; in: number; out: number; model: string }[]; seconds: number })[] = [];
for (const c of cases) {
  const before = c.fen ? positionOf(c.fen) : play(c.line ?? '');
  const answers: (typeof report)[number]['answers'] = [];
  const started = Date.now();
  console.log(`\n### ${c.line ?? c.fen} | ${c.played ? numberedLine(before, [c.played]) : 'the best'}${c.own ? ` (his: ${c.own})` : ''}`);
  const entry: (typeof report)[number] = { ...c, answers, seconds: 0 };
  try {
    const r = await explain(
      { before, played: c.played, own: c.own, elo, you: true },
      {
        search: async (fen, o) => (await engine.search(fen, { depth, ...o })).lines,
        likely: async (pos) => (await maia(pos, Math.max(2000, elo))).moves.slice(0, 5).map((m) => ({ san: m.san, share: Math.round(m.prob * 100) })).filter((m) => m.share >= 3),
        claude: async (ask) => {
          const no = spent(limits, Date.now());
          if (no) throw new Error(no);
          if (args.includes('--show-prompt')) console.log(ask.prompt);
          const a = await askClaude(command, { ...ask, model, effort }, { onLimits: (info) => (limits = readLimits(info, limits, Date.now())) });
          answers.push({ ms: a.ms, in: a.tokens.in, out: a.tokens.out, model: a.model });
          return a.answer;
        },
        step: (s) => process.stderr.write(`${s} `),
      },
    );
    entry.result = r;
    console.log(`\n${r.ask === 'weak' ? `${r.weak} against ${r.good}` : `${r.good}${r.weak ? ` rather than ${r.weak}` : ''}`}`);
    for (const s of r.sentences) console.log(`  + ${s.text}${s.line.length ? ` (${numberedLine(before, s.line)})` : ''}`);
    for (const d of r.dropped) console.log(`  - ${d.text}\n      ${d.problems.join('\n      ')}`);
  } catch (e) {
    entry.error = (e as Error).message;
    console.log(`\n  ! ${entry.error}`);
    if (e instanceof NothingHeld) for (const d of (entry.dropped = e.dropped)) console.log(`  - ${d.text}\n      ${d.problems.join('\n      ')}`);
  }
  entry.seconds = (Date.now() - started) / 1000;
  console.log(`  asked ${answers.length}: ${answers.map((a) => `${(a.ms / 1000).toFixed(0)} s, ${a.in} in, ${a.out} out`).join('; ')}; ${entry.seconds.toFixed(0)} s in all; ${entry.result?.refused ?? entry.dropped?.length ?? 0} refused at first; ${usedWords(limits)}`);
  report.push(entry);
  const out = flag('--out');
  if (out) writeFileSync(out, `${JSON.stringify(report, null, 1)}\n`);
}
engine.quit();
await releaseMaia();
