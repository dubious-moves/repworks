// The check of a session's lessons before a push (PLAN.md §5.304): every lesson file of a data repo
// checkout (or of one study, or one lesson) read as the app reads it, so every step's moves are played
// and every SAN, square and colour letter checked; then what reads but is likely wrong; then each "your
// move" graded by Stockfish 19 at a fixed node count on one thread (repeatable: the audit's engines,
// scripts/audit/engine.ts), and with --maia what people at 2000 and 2200 play there (Maia 3).
//
//   node scripts/lessons/check.ts <data repo> [--study <id>] [--lesson <id>] [--nodes N] [--no-engine]
//                                 [--maia] [--sf-cache DIR] [--json]
//
// Errors: a file the app would not show (the parser's refusals), a chapter not in the study, an anchor no
// position of the study has, a "your move" whose answer the engine puts more than 8 win points under its
// best (NOT BEST; a warning where the answer is the repertoire's own move, which a lesson teaches whatever
// the engine says). Warnings: an anchor in another chapter, under 6 or over 15 steps, no "your move", a text
// over 280 characters, a right move 3 to 8 win points under the best (CLOSE: accept the best too, or say
// why not), a named wrong move less than 5 under the answer (NOT WORSE). Exit 1 with an error, 0 otherwise
// (warnings are read, not obeyed blindly); 2 when the command itself can't run.
//
// Lessons across chapters (PLAN.md §5.327): one whose anchors lie in 3 chapters or more, no one chapter having them all, is marked
// `"general": true` (ACROSS CHAPTERS, an error without it): it is on no checklist line, and first on the study's list. The mark on a
// lesson one chapter has whole is an error too: it would be missing from its branch.
//
// Mistake lines (PLAN.md §5.306): a move of ours in a step not marked `mistake` that is not the repertoire's
// move there (NOT THE REPERTOIRE), a mistake line whose move is the repertoire's, a step that goes on from a
// mistake line's position unmarked and without a fen, and a mistake line whose wrong move he played in fewer
// than 2 reviews (ONCE, NEVER: read from every device's progress log) are errors; a move of ours at a position
// the study lacks, unmarked, a warning (OFF THE STUDY).
//
// Idea lessons (PLAN.md §5.311: a lesson that names idea cards in `cards`): a card that is not an idea card of
// a deck in the checkout, a card whose position is no "your move" step, and a step that answers a card's
// position with another move than the card's are errors; a move the lesson takes and the card does not, and a
// card's position that is no anchor, warnings. Its mistake lines are read by another rule (he has not trained
// the line yet): a wrong move he played twice, one a card shows as a side line, or one Maia plays 15% or more
// (UNCOMMON below that, an error; NOT MEASURED without --maia, a warning).
//
// The lesson's rule (PLAN.md §5.324): where a session wrote it down as notes/<study id>/lesson-rules/<lesson id>.txt (the form:
// the head of rule-check.ts), it is run over every position of the study it speaks of. WIDER THAN THE MOVES, a position where
// the study plays something else and the rule names no exception, is an error: narrow the summary, or name the exception. A
// lesson without the file is checked as before.
//
//   node scripts/lessons/check.ts <data repo> --cover <deck study id>     which lessons teach each card of a deck
//                                                                          (reads only; exit 0)
import { existsSync } from 'node:fs';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { readStudy, worktree } from '../data-repo.ts';
import { readTree } from '../read-tree.ts';
import { createEngines, quitAll } from '../audit/engine.ts';
import { chapterKeys, checkFile, deckCoverage, engineFindings, findingLine, ideaCardFindings, ideaMistakeFindings, lessonFiles, mistakeFrequencyFindings, mistakeLineFindings, mistakesByIdeaRule, repertoireMoves, wrongMovesPlayed, type Finding } from './check-lib.ts';
import { parseRule, runRule } from './rule-check.ts';
import { parseLesson, type Lesson } from '../../src/core/lessons/lesson.ts';
import { readProgress } from '../../src/core/progress/files.ts';
import type { Chapter } from '../../src/core/study/model.ts';

const [dir, ...rest] = process.argv.slice(2);
const flags = new Map<string, string>();
const BARE = ['no-engine', 'maia', 'json'];
for (let i = 0; i < rest.length; i++) {
  const a = rest[i]!;
  if (a.startsWith('--')) flags.set(a.slice(2), BARE.includes(a.slice(2)) ? 'true' : (rest[++i] ?? ''));
}
const die = (message: string): never => {
  console.error(message);
  process.exit(2);
};
if (!dir || dir.startsWith('--')) die('usage: check.ts <data repo> [--study <id>] [--lesson <id>] [--nodes N] [--no-engine] [--maia] [--sf-cache DIR] [--json] | --cover <deck study id>  (see the file head)');
if (!existsSync(dir!)) die(`no such folder: ${dir}`);
const nodes = Number(flags.get('nodes') ?? 1_000_000);
if (!Number.isInteger(nodes) || nodes < 1000) die('--nodes is a whole number, 1000 or more');

const files = readTree(dir!);
const tree = worktree(dir!);
// --cover: a deck's cards and the lessons that teach each (every lesson of the checkout read; one that does not read is named).
if (flags.has('cover')) {
  const sid = flags.get('cover')!;
  let deck: Chapter[];
  try {
    deck = readStudy(tree, dir!, sid).chapters;
  } catch {
    deck = die(`no study ${sid} in ${dir}`);
  }
  const lessons: Lesson[] = [];
  for (const f of lessonFiles(files.keys(), (p) => files.get(p))) {
    const read = parseLesson(f.text, { sid: f.sid, id: f.id });
    if (read.ok) lessons.push(read.value);
    else console.error(`${f.path} does not read (${read.errors[0]}): left out`);
  }
  const rows = deckCoverage(sid, deck, lessons);
  if (flags.has('json')) console.log(JSON.stringify({ deck: sid, cards: rows }, null, 2));
  else {
    for (const r of rows) console.log(`${r.cid}  ${r.named.length ? r.named.join(', ') : r.anchored.length ? `(at its position: ${r.anchored.join(', ')})` : 'NO LESSON'}  | ${r.kind} | ${r.name}`);
    const named = rows.filter((r) => r.named.length).length;
    const anchored = rows.filter((r) => !r.named.length && r.anchored.length).length;
    console.log(`${rows.length} card(s) in ${sid}: ${named} named by a lesson, ${anchored} more with a lesson at their position, ${rows.length - named - anchored} with none`);
  }
  process.exit(0);
}

const found = lessonFiles(files.keys(), (p) => files.get(p), { ...(flags.get('study') ? { study: flags.get('study')! } : {}), ...(flags.get('lesson') ? { lesson: flags.get('lesson')! } : {}) });
if (!found.length) die(`no lesson files${flags.has('study') ? ` of study ${flags.get('study')}` : ''}${flags.has('lesson') ? ` named ${flags.get('lesson')}` : ''} in ${dir} (lessons/<study id>/<lesson id>.json)`);

const chaptersOf = new Map<string, Chapter[] | undefined>();
const chapters = (sid: string): Chapter[] | undefined => {
  if (!chaptersOf.has(sid)) {
    try {
      chaptersOf.set(sid, readStudy(tree, dir!, sid).chapters);
    } catch {
      chaptersOf.set(sid, undefined);
    }
  }
  return chaptersOf.get(sid);
};

// His wrong moves in training, from every device's progress log: what a mistake line must have been played.
const progressFiles = new Map([...files].filter(([p]) => p.startsWith('progress/')));
const wrongPlayed = wrongMovesPlayed(readProgress(progressFiles).events);

const engines = flags.has('no-engine') ? undefined : createEngines({ engine: 'sf19', size: 2, ...(flags.get('sf-cache') ? { cacheDir: flags.get('sf-cache')! } : {}) });
const search = engines
  ? async (fen: string, o: { lines?: number; moves?: string[] }) => (await engines.search({ fen, nodes, lines: o.lines ?? 1, ...(o.moves ? { moves: o.moves } : {}) })).map((l) => ({ pv: l.pv, score: l.score }))
  : undefined;
const maiaOf = flags.has('maia') ? (await import('../ideas/maia.ts')) : undefined;

/** The lesson's written rule against the study: what it says of each position, and where the study plays another move. */
function ruleFindings(text: string, of: readonly Chapter[]): Finding[] {
  try {
    const run = runRule(parseRule(text), of);
    return [
      ...run.wrong.map((w): Finding => ({ level: 'error', text: `WIDER THAN THE MOVES: the lesson's rule says ${w.says} after ${w.line}, the study plays ${w.drilled.join(' or ')}` })),
      ...run.lost.map((line): Finding => ({ level: 'error', text: `the lesson's rule starts from ${line}, which the study does not reach` })),
      ...run.idle.map((line): Finding => ({ level: 'warning', text: `the lesson's rule excepts ${line}, which needs no exception` })),
      { level: 'note', text: `the lesson's rule holds at ${run.right} of the ${run.positions} position(s) it speaks of` },
    ];
  } catch (e) {
    return [{ level: 'error', text: `the lesson's rule does not read: ${(e as Error).message}` }];
  }
}

const report: { path: string; title?: string; steps?: number; findings: Finding[]; graded?: unknown[]; maia?: unknown[] }[] = [];
let errors = 0;
for (const file of found) {
  const checked = checkFile(file, chapters(file.sid));
  const entry: (typeof report)[number] = { path: file.path, findings: checked.findings };
  if (checked.lesson) {
    entry.title = checked.lesson.title;
    entry.steps = checked.lesson.steps.length;
    entry.findings.push(...mistakeLineFindings(checked.lesson, repertoireMoves(chapters(file.sid) ?? [])));
    if (mistakesByIdeaRule(checked.lesson)) {
      // An idea lesson (§5.311): its cards against the decks, and its mistake lines by what tempts.
      const cardChapter = (sid: string, cid: string) => chapters(sid)?.find((c) => c.id === cid);
      const studyKeys = new Set((chapters(file.sid) ?? []).flatMap((c) => [...chapterKeys(c)]));
      entry.findings.push(...ideaCardFindings(checked.lesson, cardChapter, studyKeys));
      let shares: Map<string, number> | undefined;
      if (maiaOf) {
        shares = new Map();
        const each = [maiaOf.maiaPolicy([2000]), maiaOf.maiaPolicy([2200])];
        for (const step of checked.lesson.steps) {
          if (!step.mistake?.first) continue;
          const pos = Chess.fromSetup(parseFen(step.mistake.from).unwrap()).unwrap();
          let most = 0;
          for (const p of each) most = Math.max(most, (await p(pos)).find((m) => m.uci === step.mistake!.uci)?.prob ?? 0);
          shares.set(`${step.mistake.from}|${step.mistake.uci}`, most);
        }
      }
      entry.findings.push(...ideaMistakeFindings(checked.lesson, wrongPlayed, cardChapter, shares ? (fen, uci) => shares!.get(`${fen}|${uci}`) : undefined));
    } else entry.findings.push(...mistakeFrequencyFindings(checked.lesson, wrongPlayed));
    const ruleText = files.get(`notes/${file.sid}/lesson-rules/${file.id}.txt`);
    if (ruleText !== undefined) entry.findings.push(...ruleFindings(ruleText, chapters(file.sid) ?? []));
    if (search) {
      const e = await engineFindings(checked.lesson, search, repertoireMoves(chapters(file.sid) ?? []));
      entry.findings.push(...e.findings);
      entry.graded = e.graded;
    }
    if (maiaOf) {
      const policy = maiaOf.maiaPolicy([2000, 2200]);
      entry.maia = [];
      for (const [i, step] of checked.lesson.steps.entries()) {
        if (!step.ask) continue;
        const pos = Chess.fromSetup(parseFen(step.shown).unwrap()).unwrap();
        const moves = await policy(pos);
        const share = (uci: string) => Math.round((moves.find((m) => m.uci === uci)?.prob ?? 0) * 100);
        entry.maia.push({ step: i, top: moves.slice(0, 3).map((m) => `${m.san} ${Math.round(m.prob * 100)}%`), right: step.ask.moves.map((m) => `${m.san} ${share(m.uci)}%`), wrong: step.ask.wrong.map((w) => `${w.san} ${share(w.uci)}%`) });
      }
    }
  }
  errors += entry.findings.filter((f) => f.level === 'error').length;
  report.push(entry);
}

if (flags.has('json')) console.log(JSON.stringify({ nodes: search ? nodes : null, lessons: report }, null, 2));
else {
  for (const r of report) {
    console.log(`${r.path}${r.title ? `: ${r.title} (${r.steps} steps)` : ''}`);
    for (const g of (r.graded ?? []) as { step: number; best: string; bestPct: number; moves: { san: string; pct: number; right: boolean }[] }[]) {
      console.log(`  your move, step ${g.step + 1}: Stockfish's best ${g.best} (${g.bestPct.toFixed(1)}%); ${g.moves.map((m) => `${m.right ? '' : 'wrong '}${m.san} ${m.pct.toFixed(1)}%`).join(', ')}`);
    }
    for (const m of (r.maia ?? []) as { step: number; top: string[]; right: string[]; wrong: string[] }[]) {
      console.log(`  Maia 2000-2200, step ${m.step + 1}: plays ${m.top.join(', ')}; the answer ${m.right.join(', ')}${m.wrong.length ? `; the wrong ${m.wrong.join(', ')}` : ''}`);
    }
    for (const f of r.findings) console.log(findingLine(f));
    if (!r.findings.length) console.log('  ok');
  }
  console.log(`${report.length} lesson file(s), ${errors} error(s)${search ? `; Stockfish 19 at ${nodes.toLocaleString('en')} nodes` : '; no engine'}`);
}
if (maiaOf) await maiaOf.releaseMaia();
if (engines) {
  engines.quit();
  await quitAll();
}
process.exit(errors ? 1 : 0);
