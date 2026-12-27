#!/usr/bin/env node
// Lines added to a study's checklist by hand, from a cloud session (PLAN.md §5.278): each a `pick`
// event (§5.142) of the device named `cloud` (the storm gather's, §5.155, found or made the same
// way), in its progress file of the day, numbered after its last event, as the app writes them.
// The owner's devices read them at their next sync: the lines show in the study's checklist marked
// "added", stay through Make, and ✕ takes one out. Writes the file only; commit and push by hand
// (`git pull --rebase`, then push).
//
//   node scripts/checklist-pick.ts <data repo> --study <id> --add "1. Nc3 d5 2. Bf4" [--add …]
//   node scripts/checklist-pick.ts <data repo> --study <id> --file lines.txt   (one line a row; # comments)
//   node scripts/checklist-pick.ts <data repo> --study <id> --list
//   node scripts/checklist-pick.ts <data repo> --study <id> --list --notes
//                         each line as the checklist reads it, following notes (§5.303): its own lines, those
//                         its notes add and where each note leads, and the lines two checklist lines share
//   node scripts/checklist-pick.ts <data repo> --study <id> --remove --add "<moves>" | --file F   (take out, as ✕ does)
//
//   node scripts/checklist-pick.ts <data repo> --study <id> --add "<moves>" --leave-out "Bxf4,Bb4"
//                         the opponent's moves the line leaves out below its end (§5.285; "" clears them),
//                         a line picked already picked again with them, as the app's "Leave out moves" does.
//                         Bd6 is left out at any point below the end, 5...Bd6 (5.Nf3 for White's) only as the
//                         opponent's next move after it (§5.337): the form for a branch another line has
//
//   --color white|black   the checklist's side (default: the study's, when its chapters have one)
//   --dry-run             say what would be written, write nothing
//
// A line the study does not play (core's `studyHasLine`: its own moves at its side's positions, a
// position it covers after each reply but the last, which it need only reach) is refused, and so is
// one already picked; the others are written. Exit 1 when any line was refused.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Color } from 'chessops/types';
import { readTree } from './read-tree.ts';
import { leaveOutWords } from '../src/core/games/leaveOut.ts';
import { cloudDevice, CLOUD_DEVICE } from './storm/data.ts';
import { currentPicked, lineToUci, planPicks, readPickStudy, sanLine } from './checklist-pick-lib.ts';
import { notesReport, readChecklist } from './checklist-notes-lib.ts';

function main(argv: string[]): number {
  const dir = argv[0];
  if (!dir || dir.startsWith('--')) {
    console.error('usage: node scripts/checklist-pick.ts <data repo> --study <id> (--add "<moves>" … | --file F | --list) [--color white|black] [--dry-run]');
    return 2;
  }
  let sid = '';
  let color: Color | undefined;
  let list = false;
  let notes = false;
  let dry = false;
  let remove = false;
  let leaveOut: string[] | undefined;
  const texts: string[] = [];
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    const val = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} wants a value`);
      return v;
    };
    if (a === '--study') sid = val();
    else if (a === '--color') {
      const c = val();
      if (c !== 'white' && c !== 'black') throw new Error('--color is white or black');
      color = c;
    } else if (a === '--add') texts.push(val());
    else if (a === '--file') texts.push(...readFileSync(val(), 'utf8').split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean));
    else if (a === '--list') list = true;
    else if (a === '--notes') notes = list = true;
    else if (a === '--dry-run') dry = true;
    else if (a === '--remove') remove = true;
    else if (a === '--leave-out') leaveOut = leaveOutWords(val());
    else throw new Error(`unknown argument ${a}`);
  }
  if (!sid) throw new Error('--study <id> is needed');
  if (leaveOut && remove) throw new Error('--leave-out is for lines added, not taken out');
  if (!list && !texts.length) throw new Error('nothing to do: --add, --file or --list');
  const files = readTree(dir);
  const study = readPickStudy(files, sid);
  if (!color) {
    if (study.colors.size !== 1) throw new Error(`${study.name} has chapters for ${study.colors.size ? 'both sides' : 'no side'}: say --color`);
    color = [...study.colors][0]!;
  }
  if (notes) {
    console.log(notesReport(readChecklist(files, sid, color)));
    if (!texts.length) return 0;
  } else if (list) {
    const picks = currentPicked(files, sid, color);
    console.log(`${study.name} (${sid}), ${color}: ${picks.length} line(s) added by hand`);
    picks.forEach((p, i) => console.log(`${String(i + 1).padStart(3)}. ${sanLine(p.m.split(' '))}${p.x.length ? `   (leaves out ${p.x.join(', ')})` : ''}`));
    if (!texts.length) return 0;
  }
  const lines = texts.map((t) => lineToUci(t));
  const device = cloudDevice(files, Math.random, new Date().toISOString());
  const plan = planPicks(files, study, color, device.id, lines, new Date().toISOString(), !remove, leaveOut);
  for (const r of plan.refused) console.log(`refused: ${sanLine(r.line.split(' '))}: ${r.reason}`);
  for (const m of plan.added) console.log(`${dry ? 'would ' : ''}${remove ? (dry ? 'take out' : 'taken out') : dry ? 'add' : 'added'}: ${sanLine(m.split(' '))}${leaveOut ? ` (leaving out ${leaveOut.length ? leaveOut.join(', ') : 'nothing'})` : ''}`);
  const writes: [string, string][] = [];
  if (plan.file) {
    writes.push(plan.file);
    if (device.file) writes.push(device.file);
  }
  for (const [path, text] of writes) {
    console.log(`${dry ? 'would write' : 'wrote'} ${path}${path === device.file?.[0] ? ` (the new device "${CLOUD_DEVICE}")` : ''}`);
    if (!dry) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), text);
    }
  }
  if (!plan.file) console.log('nothing written');
  return plan.refused.length ? 1 : 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 2;
}
