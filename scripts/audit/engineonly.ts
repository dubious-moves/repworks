// ENGINE ONLY (the owner, 2026-12-16, rules.md section 1: ""moves that rest on Stockfish alone" - This can be acceptable for
// a draft/trial but never for the real repertoire. If it's going into the repertoire it needs to be explored deeply, and
// practical eval should have more weight than raw Stockfish. Only in critical / sharp lines would we let pure
// chessdb/stockfish dictate the moves completely."). grow marks a move that rests on the engines alone ENGINE ONLY in its
// calls.json (SHARP where the position passes its test); this reads those calls and finds the moves in a study, for
// `check` (counted against `targets.engineOnly`), `moves` (named) and `apply` (a warning). PLAN.md §5.289.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { positionKeyOf } from '../../src/core/chess/positionKey.ts';
import type { Chapter } from '../../src/core/study/model.ts';
import { chapterName, lineOf, sansOf, visits } from './study.ts';
import { positionAt } from './grow.ts';

export interface EngineCall {
  /** The line to the position, from move 1, and our move there. */
  line: string;
  move: string;
  flag: 'ENGINE ONLY' | 'SHARP';
  /** The calls.json it is in. */
  file: string;
}

const bare = (s: string) => s.replace(/[+#!?]/g, '');

/** The ENGINE ONLY and SHARP calls of a calls.json (or .gz) file. */
export function engineCallsOf(file: string): EngineCall[] {
  let calls: { line?: string; move?: string; flags?: string[] }[];
  try {
    const raw = readFileSync(file);
    calls = JSON.parse((file.endsWith('.gz') ? gunzipSync(raw) : raw).toString('utf8')) as typeof calls;
  } catch {
    return [];
  }
  if (!Array.isArray(calls)) return [];
  return calls.flatMap((c) => {
    if (typeof c.line !== 'string' || typeof c.move !== 'string' || !Array.isArray(c.flags)) return [];
    const flag = c.flags.includes('ENGINE ONLY') ? 'ENGINE ONLY' : c.flags.includes('SHARP') ? 'SHARP' : undefined;
    return flag ? [{ line: c.line, move: c.move, flag, file } as EngineCall] : [];
  });
}

/** Every calls.json under the folders given (a batch's grow folders), read. */
export function engineCallsUnder(dirs: readonly string[]): EngineCall[] {
  const out: EngineCall[] = [];
  const walk = (dir: string, depth: number) => {
    if (depth > 6 || !existsSync(dir)) return;
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      let st;
      try {
        st = statSync(p);
      } catch {
        continue;
      }
      if (st.isDirectory()) walk(p, depth + 1);
      else if (name === 'calls.json' || name === 'calls.json.gz') out.push(...engineCallsOf(p));
    }
  };
  for (const d of dirs) walk(d, 0);
  return out;
}

/** The calls whose move the study plays at that position (any chapter, any move order): each with where. */
export function engineMovesIn(chapters: readonly Chapter[], calls: readonly EngineCall[]): (EngineCall & { at: string; chapter: string })[] {
  const want = new Map<string, EngineCall[]>();
  for (const c of calls) {
    const pos = positionAt(sansOf(c.line));
    if (!pos) continue;
    const k = `${positionKeyOf(pos)}|${bare(c.move)}`;
    want.set(k, [...(want.get(k) ?? []), c]);
  }
  const out: (EngineCall & { at: string; chapter: string })[] = [];
  const seen = new Set<string>();
  for (const ch of chapters) for (const v of visits(ch)) {
    if (!v.ours) continue;
    const k = `${positionKeyOf(v.before)}|${bare(v.node.san)}`;
    const hit = want.get(k);
    if (!hit || seen.has(k)) continue;
    seen.add(k);
    // An ENGINE ONLY call wins over a SHARP one of the same move (another batch's reading).
    const c = hit.find((x) => x.flag === 'ENGINE ONLY') ?? hit[0]!;
    out.push({ ...c, at: lineOf(ch, v.path), chapter: chapterName(ch) });
  }
  return out;
}
