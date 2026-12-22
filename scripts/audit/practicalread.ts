// Practical's numbers as earlier runs left them (PLAN.md §5.243): `ends --prepared` and `siblings` read the
// scripts/practical.ts reports a batch kept (its `practical/` folder, the data repo's batch folders) before anything is
// asked. Two moves are compared only within one report's entry for their position (the same settings, the same
// explorer: a local index's number is never set against Lichess's, PLAN.md §5.232); of several, the deepest run with
// both, then the newest. Reading the files is the only impure part.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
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
  /** Why the row has no value, as the report says it. */
  reason?: string;
  /** ChessDB's eval of the move, centipawns from White's side. */
  cdb?: number;
  /** When this row's own search ran, in an entry two runs filled: rows of different times are different searches (§5.309, §5.310). */
  searched?: string;
}

export interface ReadPosition {
  fen: string;
  key?: string;
  at?: string;
  source?: string;
  /** The report's file, as it was read. */
  file?: string;
  /** The panel's own rows were among the moves asked. */
  autoRows?: boolean;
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

/** A file's text, unzipped when it is gzipped; empty (so: no report) when it cannot be read. */
function textOf(file: string): string {
  try {
    const raw = readFileSync(file);
    return (file.endsWith('.gz') ? gunzipSync(raw) : raw).toString('utf8');
  } catch {
    return '';
  }
}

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

/**
 * Every .json under the folders and the files given, read once; a folder is walked whole. `gz`: the reports a batch
 * gzipped too (most of the kept d3 and d5 runs). The end card reads them (PLAN.md §5.314); `ends --prepared` and `siblings`
 * read the plain files, as they did.
 */
export function readReports(paths: readonly string[], o: { gz?: boolean } = {}): { positions: ReadPosition[]; files: number } {
  const files: string[] = [];
  const walk = (p: string) => {
    let s;
    try {
      s = statSync(p);
    } catch {
      return;
    }
    if (s.isDirectory()) for (const f of readdirSync(p)) walk(join(p, f));
    else if (p.endsWith('.json') || (o.gz && p.endsWith('.json.gz'))) files.push(p);
  };
  for (const p of paths) walk(p);
  const positions: ReadPosition[] = [];
  let used = 0;
  for (const f of files) {
    const found = positionsIn(textOf(f));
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

/** One search at a position: rows that may be set side by side (one entry's, of one run). */
export interface PracticalSearch {
  depth: number;
  source: string;
  at: string;
  file?: string;
  /** The panel's own rows were asked, not only named moves: only then is its best row the best of what the app shows. */
  panel: boolean;
  rows: ReadCandidate[];
}

/** Whether a row's value may be read (`practicalValued`): a value, and not UNVALUED. */
export const readable = (c: ReadCandidate): boolean => practicalValued(c);

/**
 * Every search the reports hold at a position (PLAN.md §5.314), each with all its rows, the unread ones too, so that a value
 * Practical marks as not to be read can be said to be that. The first is the one to read: with two rows or more to read (one row
 * alone has no best), then the deepest, then the newest; with `san`, only the searches that asked that move.
 */
export function searchesAt(positions: readonly ReadPosition[], fen: string, san?: string): PracticalSearch[] {
  const out: PracticalSearch[] = [];
  for (const p of positions) {
    if (fenKey(p.fen) !== fenKey(fen)) continue;
    const by = new Map<string, ReadCandidate[]>();
    for (const c of p.candidates) by.set(c.searched ?? '', [...(by.get(c.searched ?? '') ?? []), c]);
    for (const [when, rows] of by) {
      if (san !== undefined && !rows.some((c) => bare(c.san) === bare(san))) continue;
      out.push({ depth: depthOf(p), source: p.source ?? 'lichess', at: when || (p.at ?? ''), ...(p.file ? { file: p.file } : {}), panel: p.autoRows === true, rows });
    }
  }
  const enough = (s: PracticalSearch) => (s.rows.filter(readable).length >= 2 ? 1 : 0);
  return out.sort((a, b) => enough(b) - enough(a) || b.depth - a.depth || b.at.localeCompare(a.at));
}
