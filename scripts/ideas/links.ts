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
// `check` reads the written file against the repo: stale links are named, exit 1.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ideaLinksPath } from '../../src/core/data/layout.ts';
import { studiesFromFiles } from '../../src/core/repertoire/files.ts';
import { readTree } from '../read-tree.ts';
import { checkNewLinks, mergeLinks, parseIdeaLinks, scan, scanText, type NewLink } from './links-lib.ts';
import { writeIdeaLinks } from '../../src/core/ideas/links.ts';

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

if (command === 'scan') {
  const result = scan(studies, sid, { ...(side ? { side } : {}), ...(flags.get('deck') ? { deck: flags.get('deck')! } : {}), links })!;
  console.log(flags.has('json') ? JSON.stringify(result, null, 2) : scanText(result));
} else if (command === 'check') {
  const result = scan(studies, sid, { links })!;
  const problems = [...result.stale, ...(existing?.ok ? existing.value.problems : [])];
  console.log(problems.length ? problems.join('\n') : `${links.length} link(s) of ${study!.name}: all good`);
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
