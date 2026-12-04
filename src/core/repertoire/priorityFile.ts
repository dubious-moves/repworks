// A study's review order (PLAN.md §5.251): `priority/<sid>.json`, written by Prioritize's Apply and
// by "Add the next N" (§5.70), read by the planner when reviews go by priority. For each side, the
// study's lines in the ranking's order, each named by its chapter and its moves:
//   { "format": 1, "sides": { "white": { "made": "2026-12-04T10:00:00.000Z", "ratings": [1600, …],
//     "speeds": ["blitz", …], "natural": true, "lines": [{ "cid": "Ab3dE5gH", "moves": "e4 e5 Nf3" }, …] } } }
// The order is the ranking as if nothing were learned yet (what a line is worth, not what is left
// to learn on it), must-learn lines first. A study's run replaces its side's list; a chapter's run
// puts its chapter's new order into the places its old entries held, at the end if it had none.
// An entry ranks the line of its chapter with its very moves; else, every line that extends it (a
// line lengthened since) or that it extends (a line cut short since), the best such entry deciding;
// a line no entry ranks is unranked. Written in one stable
// form; a file the app can't read is never rewritten.
import type { Color } from '../games/record.ts';
import { isId } from '../study/ids.ts';
import type { Parsed } from '../study/studyMeta.ts';
import type { Line } from './index.ts';

export const priorityPath = (sid: string) => `priority/${sid}.json`;

export interface PriorityEntry {
  cid: string;
  /** The line's moves from its chapter's start, SANs joined by spaces. */
  moves: string;
}

export interface PrioritySide {
  /** When this side was last ranked (UTC, ISO). */
  made: string;
  /** The explorer's filter and the setting it was ranked with. */
  ratings: number[];
  speeds: string[];
  natural: boolean;
  /** Best first. */
  lines: PriorityEntry[];
}

export interface PriorityFile {
  sides: Partial<Record<Color, PrioritySide>>;
}

const SIDES: readonly Color[] = ['white', 'black'];
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

export function parsePriorityFile(text: string): Parsed<PriorityFile> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return { ok: false, errors: [`not JSON: ${String(error)}`] };
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ok: false, errors: ['not a JSON object'] };
  const o = raw as Record<string, unknown>;
  const errors: string[] = [];
  if (o['format'] !== 1) errors.push(`format must be 1, found ${JSON.stringify(o['format'])}`);
  const sides = o['sides'];
  if (typeof sides !== 'object' || sides === null || Array.isArray(sides)) return { ok: false, errors: [...errors, 'sides must be an object'] };
  const out: PriorityFile = { sides: {} };
  for (const [key, value] of Object.entries(sides)) {
    if (!SIDES.includes(key as Color)) {
      errors.push(`sides.${key}: a side is white or black`);
      continue;
    }
    const side = readSide(value, `sides.${key}`, errors);
    if (side) out.sides[key as Color] = side;
  }
  return errors.length ? { ok: false, errors } : { ok: true, value: out };
}

function readSide(value: unknown, at: string, errors: string[]): PrioritySide | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    errors.push(`${at} must be an object`);
    return undefined;
  }
  const s = value as Record<string, unknown>;
  const before = errors.length;
  if (typeof s['made'] !== 'string' || !ISO.test(s['made'])) errors.push(`${at}.made must be a UTC time`);
  if (!Array.isArray(s['ratings']) || !s['ratings'].every((r) => Number.isInteger(r))) errors.push(`${at}.ratings must be a list of whole numbers`);
  if (!Array.isArray(s['speeds']) || !s['speeds'].every((r) => typeof r === 'string')) errors.push(`${at}.speeds must be a list of names`);
  if (typeof s['natural'] !== 'boolean') errors.push(`${at}.natural must be true or false`);
  const lines = s['lines'];
  if (!Array.isArray(lines)) errors.push(`${at}.lines must be a list`);
  else
    lines.forEach((l: unknown, i) => {
      const e = l as Record<string, unknown> | null;
      if (typeof e !== 'object' || e === null || !isId(e['cid']) || typeof e['moves'] !== 'string') errors.push(`${at}.lines[${i}] must have a chapter id (cid) and moves`);
    });
  if (errors.length > before) return undefined;
  return {
    made: s['made'] as string,
    ratings: [...(s['ratings'] as number[])],
    speeds: [...(s['speeds'] as string[])],
    natural: s['natural'] as boolean,
    lines: (lines as { cid: string; moves: string }[]).map((l) => ({ cid: l.cid, moves: l.moves })),
  };
}

/** The file's text: white before black, each field in one order, one line per entry. */
export function writePriorityFile(file: PriorityFile): string {
  const sides: string[] = [];
  for (const color of SIDES) {
    const s = file.sides[color];
    if (!s) continue;
    const lines = s.lines.map((l) => `        ${JSON.stringify({ cid: l.cid, moves: l.moves })}`).join(',\n');
    sides.push(
      [
        `    ${JSON.stringify(color)}: {`,
        `      "made": ${JSON.stringify(s.made)},`,
        `      "ratings": ${JSON.stringify(s.ratings)},`,
        `      "speeds": ${JSON.stringify(s.speeds)},`,
        `      "natural": ${s.natural},`,
        s.lines.length ? `      "lines": [\n${lines}\n      ]` : `      "lines": []`,
        `    }`,
      ].join('\n'),
    );
  }
  return `{\n  "format": 1,\n  "sides": {${sides.length ? `\n${sides.join(',\n')}\n  ` : ''}}\n}\n`;
}

export const entryOf = (line: Pick<Line, 'cid' | 'path'>): PriorityEntry => ({ cid: line.cid, moves: line.path.join(' ') });

/**
 * The file with one side ranked again: `lines`, best first, are the study's (`cid` undefined), which
 * replace the side's list, or one chapter's, which take the places of that chapter's old entries.
 */
export function withRanking(file: PriorityFile | undefined, side: Color, ranked: Omit<PrioritySide, 'lines'>, lines: readonly PriorityEntry[], cid?: string): PriorityFile {
  const old = file?.sides[side]?.lines ?? [];
  let next: PriorityEntry[];
  if (cid === undefined) next = [...lines];
  else {
    const own = lines.filter((l) => l.cid === cid);
    if (!old.some((l) => l.cid === cid)) next = [...old, ...own];
    else {
      next = [];
      let k = 0;
      for (const l of old) {
        if (l.cid !== cid) next.push(l);
        else if (k < own.length) next.push(own[k++]!);
      }
      // More lines than old entries: the rest after the chapter's last place.
      if (k < own.length) {
        const last = next.reduce((at, l, i) => (l.cid === cid ? i : at), -1);
        next.splice(last + 1, 0, ...own.slice(k));
      }
    }
  }
  return { sides: { ...file?.sides, [side]: { ...ranked, lines: next } } };
}

/** A line's place in its study's review order (0 best), or undefined when no entry ranks it. */
export type RankOf = (line: Line) => number | undefined;

/** Ranks from each study's file: an entry ranks the lines of its chapter it extends or that extend it. */
export function lineRanks(files: ReadonlyMap<string, PriorityFile>): RankOf {
  const byChapter = new Map<string, { path: string[]; rank: number }[]>();
  for (const [sid, file] of files) {
    for (const color of SIDES) {
      file.sides[color]?.lines.forEach((l, rank) => {
        const key = `${sid}/${l.cid}`;
        let list = byChapter.get(key);
        if (!list) byChapter.set(key, (list = []));
        list.push({ path: l.moves === '' ? [] : l.moves.split(' '), rank });
      });
    }
  }
  const memo = new WeakMap<Line, number | undefined>();
  return (line) => {
    if (memo.has(line)) return memo.get(line);
    let best: number | undefined;
    let exact: number | undefined;
    for (const e of byChapter.get(`${line.sid}/${line.cid}`) ?? []) {
      const n = Math.min(e.path.length, line.path.length);
      let same = true;
      for (let i = 0; i < n && same; i++) same = e.path[i] === line.path[i];
      if (!same) continue;
      if (e.path.length === line.path.length) exact = exact === undefined ? e.rank : Math.min(exact, e.rank);
      else if (best === undefined || e.rank < best) best = e.rank;
    }
    const rank = exact ?? best;
    memo.set(line, rank);
    return rank;
  };
}
