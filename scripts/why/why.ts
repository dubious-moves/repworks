#!/usr/bin/env node
// Why a wrong move is wrong (PLAN.md §5.322): what the app says after a miss, made from the sentences and the numbers a
// session keeps in the data repo's `notes/<sid>/why/` and written to `why/<sid>/<cid>.json`.
//
//   node scripts/why/why.ts build <data repo> --study <id> [--sf-cache DIR] [--only TEXT] [--no-engine] [--dry-run]
//        reads every `notes/<sid>/why/*.txt` (the format is claims.ts's head) and numbers.json, tests every claim, and
//        writes the files whole. A sentence with a claim that is not true, or an entry whose move the study has changed,
//        is left out and named; exit 1 when any was. A sentence without a claim is refused.
//        --only: test only the entries whose line or file holds TEXT (the others are still written, their claims not tested).
//        --no-engine: the claims that ask Stockfish are not tested, and named; nothing is written.
//   node scripts/why/why.ts check <data repo> --study <id> [--sf-cache DIR]
//        the same, writing nothing: also what the files in the repo no longer hold. Before every push, and after a
//        change of the repertoire (a sentence about "our answer to 5...c5" is false once it is another).
//   node scripts/why/why.ts measure <data repo> --study <id> --guess FILE | --batches [--sf-cache DIR] [--engines N]
//        how much weaker each wrong move is (Stockfish 19, 2,000,000 nodes a move, one thread) into numbers.json;
//        --batches: those written about; FILE: [{ "key": "<position key>", "wrong": "<uci>" }]. What is there already is
//        kept while our move is the same.
//
// The word the app uses ("Playable", "Weaker", "A mistake") is never typed: it comes from the number.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseSan } from 'chessops/san';
import { createEngines, quitAll } from '../audit/engine.ts';
import { positionKeyOf } from '../../src/core/chess/positionKey.ts';
import { parseUciMove, standardUci } from '../../src/core/chess/uci.ts';
import { whyPath } from '../../src/core/data/layout.ts';
import { parseWhyFile, sizeOf, WHY_FORMAT } from '../../src/core/train/why.ts';
import { entryProblems, parseBatch, testClaims, type Entry, type Said } from './claims.ts';
import { lostBy, shownLine, WHY_NODES, type Numbers } from './numbers.ts';
import { play, positionOf, readWhyStudy, type WhyStudy } from './study.ts';

/** The claims' searches: enough for "the best by 5", which the size word is not read from. */
const CLAIM_NODES = 1_000_000;

const [cmd, dir, ...rest] = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = rest.indexOf(`--${name}`);
  return i < 0 ? undefined : (rest[i + 1] ?? '');
};
const has = (name: string) => rest.includes(`--${name}`);
const sid = flag('study');
if (!dir || !sid || !['build', 'check', 'measure'].includes(cmd ?? '')) {
  console.error('usage: node scripts/why/why.ts build|check|measure <data repo> --study <id> (see the file head)');
  process.exit(2);
}
const st = readWhyStudy(dir, sid);
const notes = join(dir, 'notes', sid, 'why');
const numbersFile = join(notes, 'numbers.json');
const numbers: Numbers = existsSync(numbersFile) ? (JSON.parse(readFileSync(numbersFile, 'utf8')) as Numbers) : {};
const engines = createEngines({ size: Number(flag('engines') ?? 0) || undefined, ...(flag('sf-cache') ? { cacheDir: flag('sf-cache')! } : {}) } as Parameters<typeof createEngines>[0]);

const batches = existsSync(notes) ? readdirSync(notes).filter((f) => f.endsWith('.txt')).sort() : [];
const read = batches.map((f) => parseBatch(readFileSync(join(notes, f), 'utf8'), f));
const entries = read.flatMap((b) => b.entries);
const bad = (what: string) => {
  problems++;
  console.log(what);
};
let problems = 0;
for (const b of read) b.problems.forEach(bad);

const keyOf = (e: Entry): string | undefined => {
  try {
    return positionKeyOf(play(e.before));
  } catch {
    return undefined;
  }
};
const uciIn = (key: string, san: string): string | undefined => {
  const pos = positionOf(key);
  const move = parseSan(pos, san);
  return move && 'from' in move ? standardUci(pos, move) : undefined;
};

if (cmd === 'measure') process.exitCode = await measure(st);
else process.exitCode = await build(st);
engines.quit();
await quitAll();

async function measure(study: WhyStudy): Promise<number> {
  const want: { key: string; wrong: string }[] = flag('guess')
    ? (JSON.parse(readFileSync(flag('guess')!, 'utf8')) as { key: string; wrong: string }[])
    : entries.flatMap((e) => {
        const key = keyOf(e);
        return key ? e.wrong.flatMap((w) => (uciIn(key, w.san) ? [{ key, wrong: uciIn(key, w.san)! }] : [])) : [];
      });
  let asked = 0;
  const save = () => {
    mkdirSync(notes, { recursive: true });
    const sorted: Numbers = {};
    for (const key of Object.keys(numbers).sort()) sorted[key] = numbers[key]!;
    writeFileSync(numbersFile, `{\n${Object.entries(sorted).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n}\n`);
  };
  await Promise.all(
    want.map(async ({ key, wrong }) => {
      const own = study.own.get(key as never);
      const ours = own?.[0]?.uci;
      if (!ours || own!.some((m) => m.uci === wrong)) return;
      const was = numbers[key];
      if (was?.ours === ours && was.wrong[wrong]) return;
      const pos = positionOf(own![0]!.fen);
      const [a, b] = await Promise.all([ours, wrong].map(async (m) => (await engines.search({ fen: own![0]!.fen, nodes: WHY_NODES, moves: [m] }))[0]!));
      const after = pos.clone();
      after.play(parseUciMove(pos, wrong)!);
      const at = numbers[key]?.ours === ours ? numbers[key]! : (numbers[key] = { ours, wrong: {} });
      at.wrong[wrong] = [lostBy(a!, b!, study.side), shownLine(after, b!.pv.slice(1)).join(' ')];
      if (++asked % 25 === 0) save();
    }),
  );
  save();
  console.log(`${asked} wrong move(s) measured; ${Object.values(numbers).reduce((n, p) => n + Object.keys(p.wrong).length, 0)} in numbers.json`);
  return 0;
}

async function build(study: WhyStudy): Promise<number> {
  const only = flag('only');
  let claims = 0;
  let untested = 0;
  let sentences = 0;
  const search = async (fen: string, o: { lines?: number; moves?: string[] }) => {
    if (has('no-engine')) throw new Error('NO ENGINE');
    return engines.search({ fen, nodes: CLAIM_NODES, ...o });
  };
  type Out = { ours: string; for?: string; others?: Record<string, string>; wrong: Record<string, Record<string, unknown>> };
  const files = new Map<string, Record<string, Out>>(study.chapters.map((c) => [c.id, {}]));
  // A position is in the file of the chapter that reaches it first.
  const place = (key: string): Out | undefined => {
    const m = study.own.get(key as never)?.[0];
    if (!m) return undefined;
    const file = files.get(m.cid)!;
    return (file[key] ??= { ours: m.uci, wrong: {} });
  };
  for (const [key, n] of Object.entries(numbers)) {
    const own = study.own.get(key as never);
    if (!own || own[0]!.uci !== n.ours) continue;
    for (const [uci, [lost, line]] of Object.entries(n.wrong)) {
      if (own.some((m) => m.uci === uci)) continue;
      place(key)!.wrong[uci] = { size: sizeOf(lost), ...(line ? { line } : {}) };
    }
  }
  const seen = new Set<string>();
  await Promise.all(
    entries.map(async (e) => {
      const wrongs = entryProblems(study, e);
      if (wrongs.length) return wrongs.forEach((w) => bad(`${e.at}  ${w}`));
      const key = keyOf(e)!;
      const at = place(key)!;
      const tested = !only || e.at.includes(only) || `${e.before} ${e.ours}`.includes(only);
      const good = async (s: Said | undefined, what: string, w?: Entry['wrong'][number]): Promise<string | undefined> => {
        if (!s || (!s.text && !s.claims.length)) return undefined;
        const id = `${key}|${uciIn(key, e.ours)}|${what}`;
        if (seen.has(id)) return void bad(`${e.at}  ${what}: said twice for one position`);
        seen.add(id);
        sentences++;
        if (!tested) return s.text;
        const verdicts = await testClaims(study, e, w, s.claims, search);
        claims += verdicts.length;
        let ok = true;
        for (const v of verdicts) {
          if (v.how === 'NO ENGINE') untested++;
          else if (!v.ok) {
            ok = false;
            bad(`${e.at}  ${what} “${s.text}”  NOT TRUE  ${v.claim}: ${v.how}`);
          }
        }
        return ok ? s.text : undefined;
      };
      const forWords = await good(e.for, 'for');
      const mine = uciIn(key, e.ours)!;
      if (forWords && mine === at.ours) at.for = forWords;
      else if (forWords) at.others = { ...at.others, [mine]: forWords };
      for (const w of e.wrong) {
        const uci = uciIn(key, w.san)!;
        const now = await good(w.now, `x ${w.san}`, w);
        const then = await good(w.then, `x ${w.san}, then`, w);
        const twin = w.twin && (await good(w.twin, `x ${w.san}, twin`, w));
        if (!now && !then && !w.twin) continue;
        if (!at.wrong[uci]) bad(`${e.at}  x ${w.san}: not measured (why.ts measure --batches)`);
        at.wrong[uci] = { ...at.wrong[uci], ...(now ? { text: now } : {}), ...(then ? { then } : {}), ...(w.twin ? { twin: { line: w.twin.line, ...(twin ? { text: twin } : {}) } } : {}) };
      }
    }),
  );
  // The claims end in any order: the file is the same whichever came first.
  const inOrder = ({ ours, for: text, others, wrong }: Out): Out => ({ ours, ...(text ? { for: text } : {}), ...(others ? { others } : {}), wrong });
  let written = 0;
  for (const [cid, positions] of files) {
    const path = whyPath(sid!, cid);
    const full = join(dir!, path);
    const keys = Object.keys(positions).filter((k) => positions[k]!.for || positions[k]!.others || Object.keys(positions[k]!.wrong).length).sort();
    const text = keys.length
      ? `{ "version": ${WHY_FORMAT}, "study": ${JSON.stringify(sid)}, "chapter": ${JSON.stringify(cid)}, "positions": {\n${keys.map((k) => `${JSON.stringify(k)}: ${JSON.stringify(inOrder(positions[k]!))}`).join(',\n')}\n} }\n`
      : undefined;
    const was = existsSync(full) ? readFileSync(full, 'utf8') : undefined;
    if (text) {
      const parsed = parseWhyFile(text, sid!, cid);
      if (!parsed.ok) bad(`${path}: ${parsed.errors[0]}`);
      else parsed.value.problems.forEach((p) => bad(`${path}: ${p}`));
    }
    if (text === was) continue;
    written++;
    if (cmd === 'check') bad(`${path}: not what a build writes now (run why.ts build)`);
    else if (!has('dry-run') && !has('no-engine') && text) {
      mkdirSync(join(dir!, 'why', sid!), { recursive: true });
      writeFileSync(full, text);
    }
  }
  const moves = [...files.values()].reduce((n, f) => n + Object.values(f).reduce((m, p) => m + Object.keys(p.wrong).length, 0), 0);
  console.log(`${entries.length} position(s) written about, ${sentences} sentence(s), ${claims} claim(s) tested${untested ? `, ${untested} NOT TESTED (no engine)` : ''}; ${moves} wrong move(s) with a number or words; ${written} file(s) ${cmd === 'check' ? 'differ' : 'changed'}; ${problems} problem(s)`);
  return problems ? 1 : 0;
}
