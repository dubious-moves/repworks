#!/usr/bin/env node
// The owner's answers to a study's review lists (PLAN.md §5.216), read from a data repo checkout:
// each item of each list (review/<study id>/<name>.json, made by chapter-diff.ts --review) with
// what the owner said in the app (OK, No, a note), from every device's log, and the items whose
// move he changed in the chapter since, where the edit is the answer. By position (§5.218): the
// items at one move together. Each list by its own items, whatever other lists are open, as `audit.ts
// tally` and `status` count it (§5.310); a position the app shows under a newer list, because that one has
// an item there too, is counted in both, and how many are is said. Each position with its priority (§5.265: `[high]`, `[medium]`, `[low]`;
// an older list's "look first" as high, the rest medium), the counts by level, and an OK given by a list's
// "OK all low" or "OK all open" marked and counted apart from one given position by position. Under each
// position, which chapters hold it now (§5.310): by position, whatever the move order, over every study of the side, in
// their moves or a comment's line, an archive or a reference named as one; `NOT IN ITS CHAPTER` and `NOWHERE` where a
// swap or a cut since the list was made took it away. A report that writes nothing.
//
// Usage: node scripts/review-answers.ts <data-repo checkout> --study S [--list NAME] [--json]
//   --study S    the study: its name (any case) or its id
//   --list NAME  one list only: the same numbers as without it
// Pull the checkout first: an answer is in the repo once the owner's device has synced.
import { classifyPath, reviewDir } from '../src/core/data/layout.ts';
import { parseChapterFile } from '../src/core/pgn/parse.ts';
import type { Chapter } from '../src/core/study/model.ts';
import { newestFirst, parseReviewList, type ReviewList } from '../src/core/study/reviewList.ts';
import { parseStudyMeta } from '../src/core/study/studyMeta.ts';
import { answeredEach, answersMarkdown } from './chapter-diff-lib.ts';
import { holdersIn, holdersText, type HolderStudy } from './audit/holders.ts';
import { auditStatePath, parseAuditState } from './audit/state.ts';
import { readTree } from './read-tree.ts';

function fail(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

const args = process.argv.slice(2);
const dir = args.find((a, i) => !a.startsWith('--') && !['--study', '--list'].includes(args[i - 1] ?? ''));
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? undefined : args[i + 1];
};
const wanted = flag('study');
if (!dir || !wanted) fail('usage: node scripts/review-answers.ts <data-repo checkout> --study S [--list NAME] [--json]');

let files: Map<string, string>;
try {
  files = readTree(dir);
} catch {
  fail(`${dir}: not a folder that can be read`);
}
const metas = [...files].flatMap(([path, text]) => {
  const where = classifyPath(path);
  const meta = where.kind === 'study' ? parseStudyMeta(text, where.sid) : undefined;
  return meta?.ok ? [meta.value] : [];
});
const byId = metas.filter((m) => m.id === wanted);
const found = byId.length ? byId : metas.filter((m) => m.name.trim().toLowerCase() === wanted.trim().toLowerCase());
if (found.length !== 1) fail(found.length ? `${found.length} studies are named "${wanted}", give the id: ${found.map((m) => m.id).join(', ')}` : `no study "${wanted}"; there are: ${metas.map((m) => `${m.name} (${m.id})`).join(', ')}`);
const sid = found[0]!.id;

const lists: ReviewList[] = [];
const chapters = new Map<string, Chapter>();
/** Every study's chapters, by study id. */
const everywhere = new Map<string, Chapter[]>(metas.map((m) => [m.id, []]));
for (const [path, text] of files) {
  const where = classifyPath(path);
  if (where.kind === 'review' && path.startsWith(reviewDir(sid))) {
    const r = parseReviewList(text);
    if (!r.ok) fail(`${path} can't be read: ${r.error}`);
    lists.push(r.list);
  } else if (where.kind === 'chapter') {
    const parsed = parseChapterFile(text, where.cid);
    if (!parsed.ok) continue;
    everywhere.get(where.sid)?.push(parsed.chapter);
    if (where.sid === sid) chapters.set(where.cid, parsed.chapter);
  }
}
if (flag('list') !== undefined && !lists.some((l) => l.name === flag('list'))) fail(`no list "${flag('list')}" for that study`);
// The app's order (the newest first).
lists.sort(newestFirst);
const out = answeredEach(lists, files, chapters).filter((l) => flag('list') === undefined || flag('list') === l.list.name);
// Where each position stands now, by position over every study; the chapters an audit marks as archives named as such.
const studies: HolderStudy[] = metas.map((meta) => {
  const text = files.get(auditStatePath(meta.id));
  const state = text === undefined ? undefined : parseAuditState(text);
  return { meta, chapters: everywhere.get(meta.id) ?? [], ...(state?.ok ? { records: new Set(Object.entries(state.state.chapters).filter(([, c]) => c.archive).map(([cid]) => cid)) } : {}) };
});
const holders = out.length ? holdersIn(studies) : undefined;
process.stdout.write(args.includes('--json')
  ? `${JSON.stringify(out.map((l) => ({ ...l, positions: l.positions.map((p) => ({ ...p, now: holders!.of(sid, p.cid, p.at) ?? null })) })), null, 1)}\n`
  : answersMarkdown(out, (_, p) => holdersText(holders!.of(sid, p.cid, p.at), { sid, cid: p.cid, line: p.line })));
