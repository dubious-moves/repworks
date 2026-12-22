#!/usr/bin/env node
// What changed between two versions of a study's chapters (PLAN.md §5.214): a change list with
// every line in full and, when the new version is a study in a data repo, a link at each item that
// opens the app at that move. For a reviewing session and the owner handing a chapter back and
// forth: what the session changed since the last version, and what the owner changed in the app
// since the session's. A report that writes nothing (but `--out`).
//
// Usage: node scripts/chapter-diff.ts <old> <new> [options]
//   <old>, <new>   each a PGN file (one game a chapter), or a data repo checkout: `<dir>` as
//                  checked out, `<dir>@<rev>` at a commit (any git revision: a hash, HEAD~3, a tag)
//   --study S      the study of a data repo side: its name (any case) or its id
//   --old-study S  another study on the old side (a review copy against the study it came from)
//   --chapter C    only this chapter: its name (any case) or its id. Given several times, those
//                  chapters (PLAN.md §5.258; before, only the last one given was read)
//   --line MOVES   only the items at or below that line ("1. Nc3 d5 2. d4 Nf6 3. Bf4 a6"): a
//                  list for one subtree. Given several times, the items at or below any of the
//                  lines: a list for a few branches of a subtree (PLAN.md §5.227). Headers and
//                  chapters new or gone are no line's.
//   --net          for two commits of one checkout (<dir>@<rev> and <dir> or <dir>@<rev>) with
//                  many commits between them (PLAN.md §5.224): leaves out what the owner has
//                  settled. His own: the last commit between the sides that changed what an
//                  item is about (a move standing at its path and the move first there; a
//                  comment's text, arrows, glyphs, order) was not a session's; or a session's
//                  commit brought the move and it is his as audit.ts moves and cost read it (PLAN.md
//                  §5.310: copied from a chapter where he made it, audit.json's "copied"; his
//                  original file; his decisions), every move of an added part; a part that is
//                  partly his stays, and which moves are a session's is said. Answered: his
//                  latest answer to an item of the same chapter, kind and path, in any list of
//                  the study that is or was in the repo, is OK, and what it accepted still holds
//                  of the chapter now (a comment's text, a part's lines, the move first, arrows,
//                  glyphs, order; not the "was:" text). A No or a note alone never leaves an
//                  item out; a note given with an OK is printed with the item. Says what it left out,
//                  by reason, after the list (and in --json as "left" and "partly"); with --review the list
//                  holds what remains.
//   --mark TEXT    also list the new version's comments holding TEXT, as open questions
//   --wraps        report a comment whose only change is its line breaks and spaces
//   --max-lines N  a part's lines shown beyond its main one (default 8; 0: all)
//   --site URL     the site the links open (default https://dubious-moves.github.io/repworks/)
//   --no-links     no links
//   --json         the report as JSON, every line of every part in it
//   --review NAME  also write the changes as a review list for the study page (PLAN.md §5.216):
//                  review/<study id>/NAME.json in the new side's checkout, an item a change, which
//                  the owner answers in the app. NAME: lower-case letters, digits, dashes. The
//                  file is yours to commit with the study; made again, its items keep their
//                  answers. Read the answers with scripts/review-answers.ts.
//   --title TEXT   what the panel calls the list (default: NAME)
//   --notes FILE   your words for the list: [{ "moves": "1. Nc3 d5 2. d4", "text": "…",
//                  "chapter"?: "name or id", "priority"?: "high" | "medium" | "low",
//                  "summary"?: "…" }]. A note on a changed move is shown with that change; any
//                  other is a question at its move. "priority" (PLAN.md §5.265) is the level of
//                  every item at the note's position: high first in the list, left waiting by
//                  "OK all open"; low answered by "OK all low". Without one, an item takes its
//                  kind's: a question high, a changed or added move or line medium, a comment
//                  (arrows, glyphs, an order) low; "first": true (§5.220's "look first") is
//                  high. Every item is written with its level, and high with "first": true
//                  beside it for an older app. "summary" is
//                  the position's summary in your words (PLAN.md §5.222): one sentence, what
//                  changed and why, every move with its number; the panel shows it first, in
//                  place of the one it computes. A note on a changed move may hold a summary
//                  alone ("text": ""). On a chapter that starts from a FEN (an idea deck's card)
//                  "moves" are read from the chapter's own start ("6. g4 Nxg4"), or as the whole
//                  line from move 1 through it; "chapter" names the card (PLAN.md §5.309); no moves
//                  at all ("") is the chapter's start, where its first comment stands.
//   --out FILE     write the list there instead of printing it
//
// Examples:
//   node scripts/chapter-diff.ts delivered.pgn ../repworks-data --study "1. Nc3 + Jobava" --chapter "Jobava simplified"
//   node scripts/chapter-diff.ts ../repworks-data@4f2a91c ../repworks-data --study "1. Nc3 + Jobava"
//   node scripts/chapter-diff.ts ../repworks-data@bb9b630 ../repworks-data --study JX3v8kXM --chapter k2kyJU1R --line "1. Nc3 d5 2. d4 Nf6 3. Bf4 a6" --net
// Exit code 0 whatever changed; 1 when a side can't be read.
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { reviewListPath } from '../src/core/data/layout.ts';
import { levelWords, positionKey, positionsOf, PRIORITIES, writeReviewList } from '../src/core/study/reviewList.ts';
import { parseGames } from '../src/core/pgn/parse.ts';
import type { Chapter } from '../src/core/study/model.ts';
import { heldHere } from './audit/lock.ts';
import { auditStatePath } from './audit/state.ts';
import { whoseReader, type Opened } from './audit/whose.ts';
import { openSide, readStudy, type Tree } from './data-repo.ts';
import { markdown, report, reviewList, SITE, versionChapters, type Note, type Report, type Version } from './chapter-diff-lib.ts';
import { gitSources, leftMarkdown, netFilter, onLine, type NetResult } from './chapter-diff-net.ts';
import { queryPosition } from '../src/core/study/search.ts';

const USAGE = 'usage: node scripts/chapter-diff.ts <old> <new> [--study S] [--old-study S] [--chapter C]… [--line MOVES]… [--net] [--mark TEXT] [--wraps] [--max-lines N] [--site URL] [--no-links] [--json] [--out FILE] [--review NAME [--title TEXT] [--notes FILE]]\n  each side a PGN file, a data repo checkout <dir>, or <dir>@<rev>';
const BOOLEAN = new Set(['wraps', 'no-links', 'json', 'help', 'net']);
const args = process.argv.slice(2);
const flags = new Map<string, string>();
const sides: string[] = [];
/** Every --line given: it may be given several times. */
const lines: string[] = [];
/** Every --chapter given (§5.258): it may be given several times, as --line; a name may hold a comma, so never split. */
const chaptersAsked: string[] = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i]!;
  if (!a.startsWith('--')) sides.push(a);
  else if (BOOLEAN.has(a.slice(2))) flags.set(a.slice(2), 'true');
  else if (args[i + 1] === undefined) fail(`${a} takes a value`);
  else if (a === '--line') lines.push(args[++i]!);
  else if (a === '--chapter') chaptersAsked.push(args[++i]!);
  else flags.set(a.slice(2), args[++i]!);
}

function fail(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

function study(tree: Tree, where: string, wanted: string | undefined, hint?: string): Version {
  let at: ReturnType<typeof readStudy>;
  try {
    at = readStudy(tree, where, wanted, hint);
  } catch (e) {
    fail(e instanceof Error ? e.message : String(e));
  }
  return { label: `${where}, study ${at.meta.name}`, sid: at.meta.id, study: at.meta.name, chapters: versionChapters(at.chapters, true) };
}

function side(arg: string, wanted: string | undefined, hint?: string): Version {
  if (existsSync(arg) && statSync(arg).isFile()) {
    let n = 0;
    const chapters: Chapter[] = [];
    for (const g of parseGames(readFileSync(arg, 'utf8'), () => `file${n++}`)) {
      if (!g.ok) fail(`${arg}: a game can't be read: ${g.reason}`);
      chapters.push(g.chapter);
    }
    if (!chapters.length) fail(`${arg}: no game in the file`);
    return { label: basename(arg), chapters: versionChapters(chapters, false) };
  }
  let opened: ReturnType<typeof openSide>;
  try {
    opened = openSide(arg);
  } catch (e) {
    fail(e instanceof Error ? e.message : String(e));
  }
  if (opened) return study(opened.tree, opened.where, wanted, hint);
  return fail(`${arg}: not a PGN file, a data repo checkout, or <checkout>@<rev>`);
}

if (flags.has('help') || sides.length !== 2) fail(USAGE);
// The new side first: the old side of the same repo then takes the same study by its id, whatever it was named then.
const now = side(sides[1]!, flags.get('study'));
const old = side(sides[0]!, flags.get('old-study') ?? flags.get('study'), flags.has('old-study') ? undefined : now.sid);
if (chaptersAsked.length) {
  const is = (only: string) => (c: Version['chapters'][number]) => c.cid === only || c.name.trim().toLowerCase() === only.trim().toLowerCase();
  for (const only of chaptersAsked) if (!old.chapters.some(is(only)) && !now.chapters.some(is(only))) fail(`no chapter "${only}"; the new side has: ${now.chapters.map((c) => c.name).join(', ')}`);
  const pick = (v: Version) => v.chapters.filter((c) => chaptersAsked.some((only) => is(only)(c)));
  const [a, b] = [pick(old), pick(now)];
  // A file's single game stands for the one chapter asked for, whatever its own name.
  const one = chaptersAsked.length === 1;
  old.chapters = a.length || !one || old.sid !== undefined || old.chapters.length !== 1 ? a : old.chapters;
  now.chapters = b.length || !one || now.sid !== undefined || now.chapters.length !== 1 ? b : now.chapters;
}
const maxLines = Number(flags.get('max-lines') ?? 8);
if (!Number.isInteger(maxLines) || maxLines < 0) fail('--max-lines takes a whole number');
let r: Report = report(old, now, { site: flags.has('no-links') ? '' : (flags.get('site') ?? SITE).replace(/\/?$/, '/'), wraps: flags.has('wraps'), ...(flags.has('mark') ? { mark: flags.get('mark')! } : {}) });
if (lines.length) {
  const asked = lines.map((line) => {
    const sans = queryPosition(line)?.sans;
    if (!sans?.length) fail(`--line takes a line from the start ("1. Nc3 d5 2. d4"): ${line}`);
    return sans;
  });
  r = onLine(r, now, asked);
}
let net: NetResult | undefined;
if (flags.has('net')) {
  // Two commits of one checkout: what lies between them is read with git.
  const [a, b] = [openSide(sides[0]!), openSide(sides[1]!)];
  if (!a?.rev || !b || realpathSync(a.dir) !== realpathSync(b.dir) || now.sid === undefined || flags.has('old-study')) fail('--net compares two commits of one data repo checkout, one study: <dir>@<rev> <dir> (or <dir>@<rev>), no --old-study');
  try {
    const o: Opened = { side: b, study: readStudy(b.tree, b.where, now.sid), sid: now.sid };
    const reader = whoseReader({
      note: (text) => void process.stderr.write(`${text}\n`),
      stop: (message) => {
        throw new Error(message);
      },
    });
    const whose = (cid: string) => {
      const chapter = o.study.chapters.find((c) => c.id === cid);
      return chapter && reader.whoseMoveOf(o, reader.maybeState(o), chapter).of;
    };
    net = netFilter(r, old, now, { ...gitSources(b.dir, a.rev, b.rev, now.sid), whose }, { wraps: flags.has('wraps') });
  } catch (e) {
    fail(`--net: ${e instanceof Error ? e.message.split('\n')[0] : String(e)}`);
  }
  r = net.report;
}
if (flags.has('review')) {
  // The checkout the new side is in (as checked out, or at a commit of it): the list goes beside its studies.
  const arg = sides[1]!;
  const dir = existsSync(arg) && statSync(arg).isDirectory() ? arg : arg.slice(0, arg.lastIndexOf('@'));
  let notes: Note[] = [];
  if (flags.has('notes')) {
    try {
      notes = JSON.parse(readFileSync(flags.get('notes')!, 'utf8')) as Note[];
    } catch (e) {
      fail(`--notes ${flags.get('notes')}: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (!Array.isArray(notes) || !notes.every((n) => n && typeof n.moves === 'string' && typeof n.text === 'string' && (n.summary === undefined || typeof n.summary === 'string') && (n.text.trim() !== '' || (n.summary ?? '').trim() !== '') && (n.first === undefined || typeof n.first === 'boolean') && (n.priority === undefined || PRIORITIES.includes(n.priority)))) fail('--notes takes a list of { "moves": "...", "text": "...", "priority"?: "high" | "medium" | "low", "first"?: true, "summary"?: "..." }');
  }
  const made = reviewList(r, now, { name: flags.get('review')!, ...(flags.has('title') ? { title: flags.get('title')! } : {}), created: new Date().toISOString(), notes });
  if (!made.ok) fail(made.error);
  // A study under the repertoire audit (its notes hold an audit.json) has one writer at a time: the list is written by the session that holds its lock (PLAN.md §5.220).
  if (existsSync(join(dir, auditStatePath(made.list.sid)))) {
    const held = heldHere(dir, made.list.sid, Date.now());
    if (!held.ok) fail(`REFUSED: ${held.why}`);
  }
  const path = join(dir, reviewListPath(made.list.sid, made.list.name));
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, writeReviewList(made.list));
  // The app shows and counts positions (the items at one move, §5.218).
  const places = new Set(made.list.items.map(positionKey)).size;
  const byLevel = positionsOf([made.list], () => ({ state: 'open' as const }))[0]!.levels;
  const summed = new Set(made.list.items.filter((i) => i.summary).map(positionKey)).size;
  process.stderr.write(`wrote ${path}: ${made.list.items.length} item(s) at ${places} position(s) (${levelWords({ high: byLevel.high.positions, medium: byLevel.medium.positions, low: byLevel.low.positions })}), ${made.list.items.filter((i) => i.text).length} with your words, ${summed} position(s) with your summary.${net ? ` Left out: ${net.left.length} item(s), listed after the change list.` : ''} Commit it with the study.\n`);
}
const text = flags.has('json') ? `${JSON.stringify(net ? { ...r, left: net.left, partly: net.partly, kept: net.kept } : r, null, 1)}\n` : `${markdown(r, { maxLines })}${net ? `\n${leftMarkdown(net)}` : ''}`;
if (flags.has('out')) writeFileSync(flags.get('out')!, text);
else process.stdout.write(text);
