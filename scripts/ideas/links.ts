// Idea links (PLAN.md §5.276): idea cards connected to the parts of a repertoire they belong to, for the
// checklist's "Idea cards" (§5.271). The app finds a card by its own position on a checklist line's lines;
// a card whose position is on none (a rule about where a bishop goes, holding in every line of an opening)
// is found only when a session has linked it to a position that is.
//
//   node scripts/ideas/links.ts scan  <data repo> --study <id> [--side white|black] [--deck <id>] [--json]
//   node scripts/ideas/links.ts add   <data repo> --study <id> --file links.json [--dry-run]
//   node scripts/ideas/links.ts check <data repo> --study <id>
//
// `scan` lists the cards with no position of their own on the study's lines (UNPLACED), each with the
// positions its explanation's lines reach and where the other cards of its rule sit, so a session can
// judge where it belongs. `add` writes `idea-links/<study id>.json` from a list `[{ "deck", "cid", "at":
// "1. e4 c5 2. c3", "why": "one sentence" }]`, each checked (the card exists, `at` plays and is a position
// of the study's lines). The session commits and pushes the data repo (`scripts/validate-data.ts` first).
// `check` reads the written file against the repo: stale links are named, exit 1. It also names the links
// that add nothing now that the checklist follows notes (PLAN.md §5.303): every checklist line (the lines
// picked) whose positions hold the link's position finds the card by a position of its own, past a note or
// not. Those are listed as "redundant", kept, exit 0 for them alone. And it names a link whose way changed since it was
// written (PLAN.md §5.309): the position still stands, but the repertoire plays another move of ours on the line to it, at
// it, or against the first reply after it, than in the commit that wrote the link; "changed since", with the reason to read
// again, exit 0 for those alone. It reads the data repo's history (a shallow checkout or a folder with no git says so).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ideaLinksPath } from '../../src/core/data/layout.ts';
import { studiesFromFiles } from '../../src/core/repertoire/files.ts';
import { readTree } from '../read-tree.ts';
import { changedOnWay, checkNewLinks, mergeLinks, parseIdeaLinks, scan, scanText, type NewLink } from './links-lib.ts';
import { writeIdeaLinks } from '../../src/core/ideas/links.ts';
import { readChecklist, redundantLinks } from '../checklist-notes-lib.ts';
import { deckCards } from './links-lib.ts';
import { commit as treeAt, git } from '../data-repo.ts';
import type { StudyChapters } from '../../src/core/repertoire/files.ts';

const [command, dir, ...rest] = process.argv.slice(2);
const flags = new Map<string, string>();
for (let i = 0; i < rest.length; i++) {
  const a = rest[i]!;
  if (a.startsWith('--')) flags.set(a.slice(2), ['json', 'dry-run'].includes(a.slice(2)) ? 'true' : (rest[++i] ?? ''));
}
const die = (message: string, code = 2): never => {
  console.error(message);
  process.exit(code);
};
if (!command || !dir || !['scan', 'add', 'check'].includes(command)) die('usage: links.ts scan|add|check <data repo> --study <id> …  (see the file head)');
if (!existsSync(dir!)) die(`no such folder: ${dir}`);
const files = readTree(dir!);
const { studies } = studiesFromFiles(files);
const wanted = flags.get('study');
const study = studies.find((s) => s.sid === wanted || s.name === wanted);
if (!study || study.kind !== 'repertoire') die(`--study must name a repertoire study of the repo (id or name)${wanted ? `: ${wanted} is not one` : ''}`);
const sid = study!.sid;
const side = flags.get('side') as 'white' | 'black' | undefined;
if (side && side !== 'white' && side !== 'black') die('--side is white or black');
const path = ideaLinksPath(sid);
const existing = files.has(path) ? parseIdeaLinks(files.get(path)!) : undefined;
if (existing && !existing.ok) die(`${path} can't be read (${existing.errors.join('; ')}): fix or remove it first`);
const links = existing?.ok ? existing.value.links : [];

/** The links whose way changed since the commit that wrote each (its card, position and reason as they stand), in words. */
function changedSince(): string[] {
  let log: { hash: string; day: string }[];
  try {
    log = git(dir!, 'log', '--format=%H %cs', '--', path).split('\n').filter(Boolean).map((l) => ({ hash: l.slice(0, 40), day: l.slice(41) }));
  } catch {
    return ['changed since: not checked (no git history here)'];
  }
  const at = log.map((c) => {
    try {
      const was = parseIdeaLinks(git(dir!, 'show', `${c.hash}:${path}`));
      return { ...c, links: was.ok ? was.value.links : [] };
    } catch {
      return { ...c, links: [] };
    }
  });
  const then = new Map<string, StudyChapters | undefined>();
  const studyAt = (hash: string) => {
    if (!then.has(hash)) {
      const tree = treeAt(dir!, hash);
      const folder = `studies/${sid}/`;
      const own = new Map(tree.list(`studies/${sid}`).flatMap((f) => {
        const text = tree.read(`${folder}${f}`);
        return text === undefined ? [] : [[`${folder}${f}`, text] as const];
      }));
      then.set(hash, studiesFromFiles(own).studies.find((s) => s.sid === sid));
    }
    return then.get(hash);
  };
  const found: string[] = [];
  let oldest = 0;
  for (const l of links) {
    // The commit that wrote it: the oldest of the newest run of the file's versions that hold it as it stands.
    let wrote: { hash: string; day: string } | undefined;
    for (const c of at) {
      if (!c.links.some((x) => x.deck === l.deck && x.cid === l.cid && x.key === l.key && x.why === l.why)) break;
      wrote = c;
    }
    if (!wrote) continue;
    if (wrote.hash === at.at(-1)?.hash) oldest++;
    const was = studyAt(wrote.hash);
    const changes = was ? changedOnWay(was, study!, l.at) : [];
    if (changes.length) found.push(`  ${l.deck}/${l.cid} at "${l.at}" (written ${wrote.day}, ${wrote.hash.slice(0, 7)}): ${changes.map((c) => `after ${c.line} we played ${c.was.join(', ')}, now ${c.now.join(', ')}`).join('; ')}. Its reason: "${l.why}"`);
  }
  const shallow = oldest > 0 && git(dir!, 'rev-parse', '--is-shallow-repository').trim() === 'true';
  return [
    ...(found.length ? [`changed since (kept): ${found.length} link(s) with another move of ours on their way than when they were written; read each reason again, and take the link out or write it anew where it no longer holds`, ...found] : [`changed since: none (our moves on each link's way are those of the day it was written)`]),
    ...(shallow ? [`changed since: ${oldest} link(s) are as old as this shallow checkout's history or older: compared from there only (git fetch --depth=20000 origin main)`] : []),
  ];
}

if (command === 'scan') {
  const result = scan(studies, sid, { ...(side ? { side } : {}), ...(flags.get('deck') ? { deck: flags.get('deck')! } : {}), links })!;
  console.log(flags.has('json') ? JSON.stringify(result, null, 2) : scanText(result));
} else if (command === 'check') {
  const result = scan(studies, sid, { links })!;
  const problems = [...result.stale, ...(existing?.ok ? existing.value.problems : [])];
  console.log(problems.length ? problems.join('\n') : `${links.length} link(s) of ${study!.name}: all good`);
  // The links the checklist no longer needs (§5.303), over the lines picked for each side the study plays.
  const colors = new Set(study!.chapters.map((c) => (c.headers.find(([h]) => h === 'Orientation')?.[1] === 'black' ? 'black' : 'white') as 'white' | 'black'));
  const lists = [...colors].map((color) => readChecklist(files, sid, color));
  const redundant = redundantLinks(lists, deckCards(studies).map((c) => c.idea), links);
  if (redundant.length) {
    console.log(`redundant (kept): ${redundant.length} link(s) whose card every checklist line it is on finds by a position of its own`);
    for (const r of redundant) console.log(`  ${r.name} (${r.link.deck}/${r.link.cid}) at ${r.link.at}: checklist line ${r.items.join(', ')}${r.pastNote ? ', past a note' : ''}`);
  }
  for (const line of changedSince()) console.log(line);
  process.exit(problems.length ? 1 : 0);
} else {
  const from = flags.get('file');
  if (!from || !existsSync(from)) die('add needs --file links.json');
  let entries: NewLink[];
  try {
    entries = JSON.parse(readFileSync(from!, 'utf8')) as NewLink[];
  } catch (error) {
    entries = [];
    die(`${from}: not JSON (${String(error)})`);
  }
  if (!Array.isArray(entries)) die(`${from}: a list of { deck, cid, at, why } is expected`);
  const checked = checkNewLinks(studies, sid, entries.map((e) => ({ deck: String(e.deck), cid: String(e.cid), at: String(e.at), why: String(e.why ?? '') })));
  if (checked.errors.length) die(checked.errors.join('\n'), 1);
  const merged = mergeLinks(links, checked.links);
  console.log(`${merged.length - links.length} link(s) added to ${path} (${merged.length} in all)`);
  if (!flags.has('dry-run')) {
    mkdirSync(dirname(join(dir!, path)), { recursive: true });
    writeFileSync(join(dir!, path), writeIdeaLinks(merged));
  }
}
