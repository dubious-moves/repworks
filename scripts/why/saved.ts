#!/usr/bin/env node
// Notes for his saved mistakes (PLAN.md §5.322): one sentence and an arrow or two on a game card, as he writes his
// own (§5.91), shown once the card is answered.
//
//   node scripts/why/saved.ts check|write <data repo> --study <id> [--sf-cache DIR] [--only TEXT]
//        reads `notes/<sid>/why/saved/*.txt`, tests every claim (claims.ts), and with `write` adds each note as an
//        event of the device "cloud" to the day's progress file. A card with a note is left as it is, whoever wrote
//        it; so is one whose words he cleared, one he dropped, and one with a false claim (exit 1). Pull right before, push right after.
//
//   @ m|_practice_1796946322188_18 | g5               the card | the move the note is for
//   note: The f6-knight can't go to e4 yet.           the words
//   draw: Gg4g5 Rb5b4 Re4                             arrows and circles: G R B Y, then one square or two
//   = hit O f6 g5 ; good W b4                         its claims: B the card's position, O after the move, W after his own
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Position } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { parseSquare } from 'chessops/util';
import { noteComment } from '../../src/core/games/notes.ts';
import { parseComment } from '../../src/core/pgn/comment.ts';
import { progressDayPath, utcDay } from '../../src/core/data/layout.ts';
import { formatEvent } from '../../src/core/progress/events.ts';
import { readProgress, unionLogs } from '../../src/core/progress/files.ts';
import { Replay } from '../../src/core/progress/replay.ts';
import { nextN } from '../checklist-pick-lib.ts';
import { createEngines, quitAll } from '../audit/engine.ts';
import { readTree } from '../read-tree.ts';
import { cloudDevice } from '../storm/data.ts';
import { testClaims, textProblems, type Entry, type WrongSaid } from './claims.ts';
import { play, positionOf, readWhyStudy } from './study.ts';

const NODES = 1_000_000;

export interface SavedNote {
  at: string;
  card: string;
  ours: string;
  text: string;
  draw: string[];
  claims: string[];
}

export function parseSaved(text: string, file: string): { notes: SavedNote[]; problems: string[] } {
  const notes: SavedNote[] = [];
  const problems: string[] = [];
  text.split('\n').forEach((raw, i) => {
    const line = raw.trim();
    const at = `${file}:${i + 1}`;
    if (!line || line.startsWith('#')) return;
    const m = /^(@|=|note:|draw:)\s*(.*)$/.exec(line);
    const now = notes.at(-1);
    if (!m || (m[1] !== '@' && !now)) return void problems.push(`${at}: not read: ${line.slice(0, 60)}`);
    const [, head, rest] = m as unknown as [string, string, string];
    if (head === '@') {
      const [, card, ours] = /^(m\|\S+)\s*\|\s*(\S+)$/.exec(rest) ?? [];
      if (!card || !ours) return void problems.push(`${at}: "@ m|<card> | the move" is wanted`);
      notes.push({ at, card, ours, text: '', draw: [], claims: [] });
    } else if (head === 'note:') now!.text = rest;
    else if (head === 'draw:') now!.draw = rest.split(/\s+/).filter(Boolean);
    else now!.claims.push(...rest.split(';').map((c) => c.trim()).filter(Boolean));
  });
  return { notes, problems };
}

/** A note as the card keeps it: the words, then `[%csl …][%cal …]`. */
export function commentOf(n: SavedNote): string {
  const circles = n.draw.filter((d) => d.length === 3).join(',');
  const arrows = n.draw.filter((d) => d.length === 5).join(',');
  const { shapes } = parseComment(`${circles ? `[%csl ${circles}]` : ''}${arrows ? `[%cal ${arrows}]` : ''}`);
  return noteComment(n.text, shapes);
}

/** Arrows start on a piece: one standing before or after either move, or one an earlier arrow brought there. */
export function drawProblems(n: SavedNote, places: readonly Position[]): string[] {
  const reached = new Set<string>();
  return n.draw.flatMap((d) => {
    const m = /^[GRBY]([a-h][1-8])([a-h][1-8])?$/.exec(d);
    if (!m) return [`draw: ${d} is no arrow or circle`];
    if (!m[2]) return [];
    const ok = reached.has(m[1]!) || places.some((p) => p.board.occupied.has(parseSquare(m[1]!)!));
    reached.add(m[2]);
    return ok ? [] : [`draw: ${d} starts on an empty square`];
  });
}

async function main(argv: string[]): Promise<number> {
  const [cmd, dir, ...rest] = argv;
  const flag = (name: string) => (rest.includes(`--${name}`) ? rest[rest.indexOf(`--${name}`) + 1] : undefined);
  const sid = flag('study');
  if (!dir || !sid || (cmd !== 'check' && cmd !== 'write')) {
    console.error('usage: node scripts/why/saved.ts check|write <data repo> --study <id> (see the file head)');
    return 2;
  }
  const only = flag('only');
  const folder = join(dir, 'notes', sid, 'why', 'saved');
  const files = readTree(dir);
  const replay = new Replay();
  replay.add(readProgress(files).events);
  const st = readWhyStudy(dir, sid);
  const engines = createEngines({ ...(flag('sf-cache') ? { cacheDir: flag('sf-cache')! } : {}) } as Parameters<typeof createEngines>[0]);
  let problems = 0;
  let claims = 0;
  let skipped = 0;
  const bad = (what: string) => {
    problems++;
    console.log(what);
  };
  const read = readdirSync(folder).filter((f) => f.endsWith('.txt')).sort().map((f) => parseSaved(readFileSync(join(folder, f), 'utf8'), f));
  for (const r of read) r.problems.forEach(bad);
  const good: SavedNote[] = [];
  const seen = new Set<string>();
  await Promise.all(
    read.flatMap((r) => r.notes).map(async (n) => {
      if (only && !`${n.at} ${n.card}`.includes(only)) return;
      if (seen.has(n.card)) return bad(`${n.at}  ${n.card}: written twice`);
      seen.add(n.card);
      const events = replay.eventsOf(n.card);
      const saved = events.filter((e) => e.event?.k === 'saved').at(-1)?.event;
      if (saved?.k !== 'saved' || !('fenBefore' in saved.item)) return bad(`${n.at}  ${n.card}: no such saved mistake`);
      if (events.some((e) => e.event?.k === 'note' || e.event?.k === 'drop')) return void skipped++;
      const item = saved.item as { fenBefore: string; san?: string };
      const start = positionOf(item.fenBefore);
      const his = item.san && item.san !== n.ours ? item.san : undefined;
      if (!parseSan(start, n.ours)) return bad(`${n.at}  ${n.ours} is not legal there`);
      const places = [start, play(n.ours, start), ...(his ? [play(his, start)] : [])];
      const entry: Entry = { at: n.at, before: '', start, ours: n.ours, wrong: [] };
      const w: WrongSaid | undefined = his ? { san: his } : undefined;
      const wrongs = [...textProblems('note', n, places), ...drawProblems(n, places)];
      const verdicts = await testClaims(st, entry, w, n.claims, (fen, o) => engines.search({ fen, nodes: NODES, ...o }));
      claims += verdicts.length;
      for (const v of verdicts) if (!v.ok) wrongs.push(`“${n.text}”  NOT TRUE  ${v.claim}: ${v.how}`);
      if (wrongs.length) wrongs.forEach((x) => bad(`${n.at}  ${x}`));
      else good.push(n);
    }),
  );
  engines.quit();
  await quitAll();
  console.log(`${good.length} note(s) hold, ${claims} claim(s) tested, ${skipped} card(s) with a note or dropped left alone, ${problems} problem(s)`);
  if (cmd === 'write' && good.length) {
    const now = new Date().toISOString();
    const device = cloudDevice(files, Math.random, now);
    let k = nextN(files, device.id);
    good.sort((a, b) => (a.at < b.at ? -1 : 1));
    const raw = good.map((n) => formatEvent({ v: 1, n: k++, t: now, k: 'note', card: n.card as `m|${string}`, text: commentOf(n) }));
    const path = progressDayPath(device.id, utcDay(now));
    const was = files.get(path);
    const writes: [string, string][] = [[path, unionLogs([...(was !== undefined ? [was] : []), `${raw.join('\n')}\n`]).text], ...(device.file ? [device.file] : [])];
    for (const [p, text] of writes) {
      mkdirSync(dirname(join(dir, p)), { recursive: true });
      writeFileSync(join(dir, p), text);
      console.log(`wrote ${p}`);
    }
  }
  return problems ? 1 : 0;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) process.exitCode = await main(process.argv.slice(2));
