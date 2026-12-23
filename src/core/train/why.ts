// Why a wrong move is wrong (PLAN.md §5.322): `why/<sid>/<cid>.json` in the data repo, one file a chapter,
// written only by a session, read by the app after a miss, never written by it.
//
//   { "version": 1, "study": "<sid>", "chapter": "<cid>", "positions": { "<position key>": { "<SAN>": { … } } } }
//
// Only the frame is read so far: each reason's own fields come with §5.322.
import type { Parsed } from '../study/studyMeta.ts';

export const WHY_FORMAT = 1;

export interface WhyFile {
  study: string;
  chapter: string;
  /** By position key, then by the wrong move's SAN. */
  positions: Map<string, Map<string, Record<string, unknown>>>;
}

/** `sid` and `cid` are the study and chapter its path names: a file naming others is not read. */
export function parseWhyFile(text: string, sid: string, cid: string): Parsed<WhyFile> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return { ok: false, errors: [`not JSON: ${String(error)}`] };
  }
  const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
  if (!isObject(raw)) return { ok: false, errors: ['not a JSON object'] };
  if (raw['version'] !== WHY_FORMAT) return { ok: false, errors: [`version must be ${WHY_FORMAT}, found ${JSON.stringify(raw['version'])}`] };
  const errors: string[] = [];
  if (raw['study'] !== sid) errors.push(`says it is study ${JSON.stringify(raw['study'])}, not ${sid}`);
  if (raw['chapter'] !== cid) errors.push(`says it is chapter ${JSON.stringify(raw['chapter'])}, not ${cid}`);
  if (!isObject(raw['positions'])) return { ok: false, errors: [...errors, 'positions must be an object'] };
  const positions: WhyFile['positions'] = new Map();
  for (const [key, moves] of Object.entries(raw['positions'])) {
    if (!isObject(moves) || !Object.values(moves).every(isObject)) errors.push(`${key}: must hold an object for each wrong move`);
    else positions.set(key, new Map(Object.entries(moves) as [string, Record<string, unknown>][]));
  }
  return errors.length ? { ok: false, errors } : { ok: true, value: { study: sid, chapter: cid, positions } };
}
