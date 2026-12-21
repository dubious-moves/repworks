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
  /**
   * SETTLED (PLAN.md §5.305, the coordinator's word of 2026-12-20; the batch ne2-swap-2026-12-20): a later batch's record
   * that the move was settled, Practical asked again with the rows valued and choosing the same move. With its evidence
   * (`practical`, read by `settledBy`) it cancels the ENGINE ONLY and SHARP calls of that position and move, whatever
   * folder they are in; without it, nothing.
   */
  flag: 'ENGINE ONLY' | 'SHARP' | 'SETTLED';
  /** The calls.json it is in. */
  file: string;
  /** A SETTLED record's evidence and words, as written. */
  practical?: unknown;
  how?: string;
}

/** A row of a SETTLED record's Practical answer: the move, its value (0 to 100) and its UNVALUED share where Practical gave one. */
interface SettledRow {
  san: string;
  value?: number;
  unvalued?: number;
}

/** What a SETTLED record proves, or why it proves nothing. */
export type Settled = { ok: true; text: string } | { ok: false; why: string };

/** The least depth a SETTLED record's Practical answer is read at: grow's choice (d5). */
export const SETTLED_DEPTH = 5;

/**
 * A SETTLED record's evidence by the audit's rules: `practical: { depth, rows: [{ san, value, unvalued? }, …] }` at depth
 * 5 or more, every row valued (a value, UNVALUED under a quarter), the move among them, and no row `gap` points or more
 * above it (the screen's PRACTICAL gap, 3: the move Practical keeps). Anything less cancels nothing.
 */
export function settledBy(c: Pick<EngineCall, 'move' | 'practical' | 'how'>, gap = 3): Settled {
  const p = c.practical as { depth?: unknown; rows?: unknown } | undefined;
  if (!p || typeof p !== 'object') return { ok: false, why: 'no Practical answer in the record ("practical": { "depth", "rows" })' };
  const depth = Number(p.depth);
  if (!(depth >= SETTLED_DEPTH)) return { ok: false, why: `Practical at depth ${Number.isFinite(depth) ? depth : '?'}: ${SETTLED_DEPTH} or more is needed` };
  const rows = (Array.isArray(p.rows) ? p.rows : []).filter((r): r is SettledRow => !!r && typeof (r as SettledRow).san === 'string');
  if (!rows.length) return { ok: false, why: 'no rows in its Practical answer' };
  const notValued = rows.filter((r) => typeof r.value !== 'number' || !Number.isFinite(r.value) || (r.unvalued ?? 0) >= 0.25);
  if (notValued.length) return { ok: false, why: `rows not valued: ${notValued.map((r) => `${r.san}${(r.unvalued ?? 0) >= 0.25 ? ` UNVALUED ${Math.round(100 * r.unvalued!)}%` : ' no value'}`).join(', ')}` };
  const own = rows.find((r) => bare(r.san) === bare(c.move));
  if (!own) return { ok: false, why: `${c.move} has no row in its Practical answer` };
  const above = rows.filter((r) => r !== own && r.value! >= own.value! + gap);
  if (above.length) return { ok: false, why: `Practical d${depth} has ${above.map((r) => `${r.san} ${r.value!.toFixed(1)}`).join(', ')} ${gap}+ above ${c.move} ${own.value!.toFixed(1)}: not the move it keeps` };
  const others = rows.filter((r) => r !== own).sort((a, b) => b.value! - a.value!);
  return { ok: true, text: `Practical d${depth}: ${c.move} ${own.value!.toFixed(1)}${others.length ? ` against ${others.map((r) => `${r.san} ${r.value!.toFixed(1)}`).join(', ')}` : ', its only row'}${c.how ? `; ${c.how}` : ''}` };
}

const bare = (s: string) => s.replace(/[+#!?]/g, '');

/** The ENGINE ONLY and SHARP calls of a calls.json (or .gz) file. */
export function engineCallsOf(file: string): EngineCall[] {
  let calls: { line?: string; move?: string; flags?: string[]; practical?: unknown; how?: unknown }[];
  try {
    const raw = readFileSync(file);
    calls = JSON.parse((file.endsWith('.gz') ? gunzipSync(raw) : raw).toString('utf8')) as typeof calls;
  } catch {
    return [];
  }
  if (!Array.isArray(calls)) return [];
  return calls.flatMap((c) => {
    if (typeof c.line !== 'string' || typeof c.move !== 'string' || !Array.isArray(c.flags)) return [];
    const flag = c.flags.includes('SETTLED') ? 'SETTLED' : c.flags.includes('ENGINE ONLY') ? 'ENGINE ONLY' : c.flags.includes('SHARP') ? 'SHARP' : undefined;
    if (!flag) return [];
    return [{ line: c.line, move: c.move, flag, file, ...(flag === 'SETTLED' ? { practical: c.practical, ...(typeof c.how === 'string' ? { how: c.how } : {}) } : {}) } as EngineCall];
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

/** A call the study plays, with where. */
export type EngineFound = EngineCall & { at: string; chapter: string };

/**
 * The calls whose move the study plays at that position (any chapter, any move order), each with where; those a SETTLED
 * record with its evidence cancels apart (`cancelled`, each with the record and what it proves), and the SETTLED records
 * that prove nothing (`refused`, with why), for `check` to name.
 */
export function engineReading(chapters: readonly Chapter[], calls: readonly EngineCall[], gap = 3): { found: EngineFound[]; cancelled: (EngineFound & { by: EngineCall; text: string })[]; refused: (EngineCall & { why: string })[] } {
  const want = new Map<string, EngineCall[]>();
  const settled = new Map<string, { c: EngineCall; text: string }>();
  const refused: (EngineCall & { why: string })[] = [];
  for (const c of calls) {
    const pos = positionAt(sansOf(c.line));
    if (!pos) continue;
    const k = `${positionKeyOf(pos)}|${bare(c.move)}`;
    if (c.flag === 'SETTLED') {
      const s = settledBy(c, gap);
      if (s.ok) {
        if (!settled.has(k)) settled.set(k, { c, text: s.text });
      } else refused.push({ ...c, why: s.why });
      continue;
    }
    want.set(k, [...(want.get(k) ?? []), c]);
  }
  const found: EngineFound[] = [];
  const cancelled: (EngineFound & { by: EngineCall; text: string })[] = [];
  const seen = new Set<string>();
  for (const ch of chapters) for (const v of visits(ch)) {
    if (!v.ours) continue;
    const k = `${positionKeyOf(v.before)}|${bare(v.node.san)}`;
    const hit = want.get(k);
    if (!hit || seen.has(k)) continue;
    seen.add(k);
    // An ENGINE ONLY call wins over a SHARP one of the same move (another batch's reading).
    const c = hit.find((x) => x.flag === 'ENGINE ONLY') ?? hit[0]!;
    const one = { ...c, at: lineOf(ch, v.path), chapter: chapterName(ch) };
    const by = settled.get(k);
    if (by) cancelled.push({ ...one, by: by.c, text: by.text });
    else found.push(one);
  }
  return { found, cancelled, refused };
}

/** The calls whose move the study plays (`engineReading`'s `found`: those a SETTLED record cancels left out). */
export function engineMovesIn(chapters: readonly Chapter[], calls: readonly EngineCall[]): EngineFound[] {
  return engineReading(chapters, calls).found;
}

/**
 * LOST ROW (the owner, 2026-12-21; grow.ts `lostRows`): the calls of the calls.json files under `dirs` that grow marked as
 * leaving a row with no word of why, whose move the study plays at that position (any chapter, any move order). `check`
 * counts them against `targets.lostRows` (0 in a repertoire study): a high item, settled by growing the position again
 * under the rules of PLAN.md §5.307, or by a --force with his reason.
 */
export function lostRowsIn(chapters: readonly Chapter[], dirs: readonly string[]): { at: string; chapter: string; move: string; file: string; why: string }[] {
  const want = new Map<string, { move: string; file: string; why: string }>();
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
      else if (name === 'calls.json' || name === 'calls.json.gz') {
        let calls: { line?: string; move?: string; flags?: string[]; decision?: string }[];
        try {
          const raw = readFileSync(p);
          calls = JSON.parse((name.endsWith('.gz') ? gunzipSync(raw) : raw).toString('utf8')) as typeof calls;
        } catch {
          continue;
        }
        if (!Array.isArray(calls)) continue;
        for (const c of calls) {
          if (typeof c.line !== 'string' || typeof c.move !== 'string' || !c.flags?.includes('LOST ROW')) continue;
          const pos = positionAt(sansOf(c.line));
          if (!pos) continue;
          const k = `${positionKeyOf(pos)}|${bare(c.move)}`;
          const why = typeof c.decision === 'string' && c.decision.includes('LOST ROW') ? c.decision.slice(c.decision.indexOf('LOST ROW')) : 'LOST ROW';
          if (!want.has(k)) want.set(k, { move: c.move, file: p, why });
        }
      }
    }
  };
  for (const d of dirs) walk(d, 0);
  const out: { at: string; chapter: string; move: string; file: string; why: string }[] = [];
  const seen = new Set<string>();
  for (const ch of chapters) for (const v of visits(ch)) {
    if (!v.ours) continue;
    const k = `${positionKeyOf(v.before)}|${bare(v.node.san)}`;
    const hit = want.get(k);
    if (!hit || seen.has(k)) continue;
    seen.add(k);
    out.push({ at: lineOf(ch, v.path), chapter: chapterName(ch), ...hit });
  }
  return out;
}
