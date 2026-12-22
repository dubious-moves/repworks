// Practical's numbers as earlier runs left them (PLAN.md §5.243): `ends --prepared` and `siblings` read the
// scripts/practical.ts reports a batch kept (its `practical/` folder, the data repo's batch folders) before anything is
// asked. Two moves are compared only within one report's entry for their position (the same settings, the same
// explorer: a local index's number is never set against Lichess's, PLAN.md §5.232); of several, the deepest run with
// both, then the newest. Reading the files is the only impure part.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fenKey, practicalValued } from '../../src/core/explorer/search.ts';

/** One candidate as a report keeps it: `value` is Practical (0 to 100), `prepScore` the prepared score (0 to 1, the side to move's). */
export interface ReadCandidate {
  san: string;
  value?: number;
  prepScore?: number;
  prior?: number;
  games?: number;
  state?: string;
  /** Reach of the likely replies with no value (§5.245): from `UNVALUED_MAX` the value is not read. */
  unvalued?: number;
}

interface ReadPosition {
  fen: string;
  key?: string;
  at?: string;
  source?: string;
  /** The report's file, as it was read. */
  file?: string;
  candidates: ReadCandidate[];
}

/** What was read for one move, or two side by side: the run's depth and where its games came from. */
export interface PracticalRead {
  depth: number;
  source: string;
  at: string;
  candidates: ReadCandidate[];
}

const bare = (s: string) => s.replace(/[+#!?]/g, '');
const depthOf = (p: ReadPosition): number => {
  try {
    return Number((JSON.parse(p.key ?? '{}') as { depth?: number }).depth ?? 0);
  } catch {
    return 0;
  }
};

/** A report's positions, or none when the file is not one (any JSON with a `positions` list of entries with a FEN and candidates). */
function positionsIn(text: string): ReadPosition[] {
  let j: unknown;
  try {
    j = JSON.parse(text);
  } catch {
    return [];
  }
  const ps = (j as { positions?: unknown })?.positions;
  if (!Array.isArray(ps)) return [];
  return ps.filter((p): p is ReadPosition => typeof p === 'object' && p !== null && typeof (p as ReadPosition).fen === 'string' && Array.isArray((p as ReadPosition).candidates));
}

/** Every .json under the folders and the files given, read once; a folder is walked whole. */
export function readReports(paths: readonly string[]): { positions: ReadPosition[]; files: number } {
  const files: string[] = [];
  const walk = (p: string) => {
    let s;
    try {
      s = statSync(p);
    } catch {
      return;
    }
    if (s.isDirectory()) for (const f of readdirSync(p)) walk(join(p, f));
    else if (p.endsWith('.json')) files.push(p);
  };
  for (const p of paths) walk(p);
  const positions: ReadPosition[] = [];
  let used = 0;
  for (const f of files) {
    const found = positionsIn(readFileSync(f, 'utf8'));
    if (found.length) used++;
    for (const p of found) positions.push({ ...p, file: f });
  }
  return { positions, files: used };
}

export interface PracticalBook {
  /** The deepest, then newest, entry at the position with every move given among its candidates (with a value). */
  read(fen: string, sans: readonly string[]): PracticalRead | undefined;
  /** How many report files and positions were read. */
  files: number;
  positions: number;
}

export function practicalBook(positions: readonly ReadPosition[], files = 0): PracticalBook {
  const byFen = new Map<string, ReadPosition[]>();
  for (const p of positions) byFen.set(fenKey(p.fen), [...(byFen.get(fenKey(p.fen)) ?? []), p]);
  return {
    files,
    positions: positions.length,
    read(fen, sans) {
      const want = sans.map(bare);
      const found = (byFen.get(fenKey(fen)) ?? [])
        .map((p) => ({ p, c: want.map((s) => p.candidates.find((c) => bare(c.san) === s && practicalValued(c))) }))
        .filter((x) => x.c.every(Boolean))
        .sort((a, b) => depthOf(b.p) - depthOf(a.p) || String(b.p.at ?? '').localeCompare(String(a.p.at ?? '')));
      const best = found[0];
      if (!best) return undefined;
      return { depth: depthOf(best.p), source: best.p.source ?? 'lichess', at: best.p.at ?? '', candidates: best.c as ReadCandidate[] };
    },
  };
}
