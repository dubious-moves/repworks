#!/usr/bin/env node
// The order to watch each checklist line's lessons in, behind "Next lesson" (PLAN.md §5.329): what the app
// shows under each line of a study's checklist, and `lesson-order/<sid>.json` brought up to date with it.
//
//   node scripts/lessons/order.ts <data repo> --study <id> [--color white|black]
//        per checklist line, its lessons in the order the file would have, each with the move its first position
//        there stands after; "+" a lesson the line's entry lacks, "-" one it names that isn't shown there any
//        more. Writes nothing; exit 1 when an entry isn't up to date.
//   node scripts/lessons/order.ts <data repo> --study <id> --write
//        writes the file: an order that is there is kept, by hand or not; a lesson it lacks goes in by its place
//        (active lines before lines past a note before paused ones, then the earliest position first), one that is
//        gone goes out. To change an order, edit the file: the next --write keeps it. Run it after lessons, the
//        checklist or the study's lines changed, then `validate-data`.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Color } from 'chessops/types';
import { parseIdeaLinks } from '../../src/core/ideas/links.ts';
import { studiesFromFiles } from '../../src/core/repertoire/files.ts';
import { readChecklist } from '../checklist-notes-lib.ts';
import { readPickStudy } from '../checklist-pick-lib.ts';
import { deckCards } from '../ideas/links-lib.ts';
import { readTree } from '../read-tree.ts';
import { lessonsIn, planOrders, readOrders, upToDate, writeOrders } from './order-lib.ts';

const [dir, ...rest] = process.argv.slice(2);
const flag = (name: string) => (rest.includes(`--${name}`) ? rest[rest.indexOf(`--${name}`) + 1] : undefined);
const sid = flag('study');
if (!dir || dir.startsWith('--') || !sid) {
  console.error('usage: node scripts/lessons/order.ts <data repo> --study <id> [--color white|black] [--write] (see the file head)');
  process.exit(2);
}
const files = readTree(dir);
const { colors } = readPickStudy(files, sid);
const color = (flag('color') as Color | undefined) ?? (colors.size === 1 ? [...colors][0] : undefined);
if (color !== 'white' && color !== 'black') {
  console.error(`the study ${sid} has chapters of both sides: say --color white or --color black`);
  process.exit(2);
}
const linksText = files.get(`idea-links/${sid}.json`);
const links = linksText === undefined ? undefined : parseIdeaLinks(linksText);
const orders = readOrders(files, sid);
const plan = planOrders(readChecklist(files, sid, color), lessonsIn(files, sid), deckCards(studiesFromFiles(files).studies).map((c) => c.idea), links?.ok ? links.value.links : [], orders);
const TIER = ['', ', past a note', ', on paused lines only', ', by a linked card'];
for (const p of plan) {
  console.log(`\n${p.item.n}. ${p.line}${p.proposed.length ? '' : '\n   no lesson yet'}`);
  for (const id of p.proposed) {
    const { place } = p.lessons.find((l) => l.lesson.id === id)!;
    const at = place.tier === 3 ? '' : `after ${place.ply ? `${Math.ceil(place.ply / 2)}${place.ply % 2 ? '.' : '...'}` : 'the start'}`;
    console.log(`   ${p.added.includes(id) ? '+' : ' '} ${id}  (${`${at}${TIER[place.tier]}`.replace(/^, /, '')})`);
  }
  for (const id of p.gone) console.log(`   - ${id}`);
}
const stale = plan.filter((p) => !upToDate(p));
console.log(`\n${plan.length} checklist line(s), ${plan.filter((p) => p.proposed.length).length} with lessons; ${stale.length} not up to date in lesson-order/${sid}.json`);
if (rest.includes('--write')) {
  const path = join(dir, 'lesson-order', `${sid}.json`);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, writeOrders(plan, orders));
  console.log(`written: lesson-order/${sid}.json`);
} else process.exitCode = stale.length ? 1 : 0;
