// How often each reply is played (PLAN.md §5.321): `replies/<sid>.json` in the data repo, written only by
// a script (scripts/replies.ts) from the explorer's games, read by the app with the study, never written
// or merged by it.
//
//   { "version": 1, "study": "<sid>", "made": "2026-12-23T20:00:00.000Z", "ratings": [1600, …],
//     "speeds": ["blitz", …], "positions": { "<position key>": { "d5": 0.349, "e5": 0.211 }, … } }
//
// Each position is one where the opponent moves in the study; each reply the study answers there has its
// share of the games played from it. What is left to 1 is the moves the study does not answer. A position
// with too few games to say is left out, and so is one that is hardly ever met: the readers
// (core/train/needed.ts) then split it evenly. From these shares the app works out how often each position of
// ours is met, so the final test's games, the share known and anything else that needs "how often" read one file.
import type { PositionKey } from '../chess/positionKey.ts';
import { isId } from '../study/ids.ts';
import type { Parsed } from '../study/studyMeta.ts';

export const REPLIES_FORMAT = 1;

/** Each reply's share of the games at a position, by its SAN. */
export type Shares = ReadonlyMap<string, number>;

export interface ReplyFile {
  study: string;
  /** When the games were read (UTC, ISO). */
  made: string;
  ratings: number[];
  speeds: string[];
  positions: Map<PositionKey, Shares>;
}

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
/** A position key: a FEN's first four fields. */
const KEY = /^[1-8pnbrqkPNBRQK/]{15,71} [wb] (?:-|[KQkqA-Ha-h]{1,4}) (?:-|[a-h][36])$/;
const SAN = /^(?:O-O(?:-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?)[+#]?$/;

/** `sid`, when given, is the study its path names: a file naming another study is not read. */
export function parseReplyFile(text: string, sid?: string): Parsed<ReplyFile> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return { ok: false, errors: [`not JSON: ${String(error)}`] };
  }
  const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
  if (!isObject(raw)) return { ok: false, errors: ['not a JSON object'] };
  if (raw['version'] !== REPLIES_FORMAT) return { ok: false, errors: [`version must be ${REPLIES_FORMAT}, found ${JSON.stringify(raw['version'])}`] };
  const errors: string[] = [];
  const { study, made, ratings, speeds, positions } = raw;
  if (!isId(study)) errors.push('study must be a study id');
  else if (sid !== undefined && study !== sid) errors.push(`says it is study ${study}, not ${sid}`);
  if (typeof made !== 'string' || !ISO.test(made)) errors.push('made must be a UTC time');
  if (!Array.isArray(ratings) || !ratings.every((r) => Number.isInteger(r))) errors.push('ratings must be a list of whole numbers');
  if (!Array.isArray(speeds) || !speeds.every((s) => typeof s === 'string')) errors.push('speeds must be a list of names');
  if (!isObject(positions)) return { ok: false, errors: [...errors, 'positions must be an object'] };
  const out = new Map<PositionKey, Shares>();
  for (const [key, replies] of Object.entries(positions)) {
    if (!KEY.test(key)) errors.push(`${key}: not a position key`);
    else if (!isObject(replies) || !Object.entries(replies).every(([san, share]) => SAN.test(san) && typeof share === 'number' && share >= 0 && share <= 1)) errors.push(`${key}: each reply must be a move with a share from 0 to 1`);
    else {
      const shares = new Map(Object.entries(replies) as [string, number][]);
      // Rounded shares may pass 1 by a hair.
      if ([...shares.values()].reduce((a, b) => a + b, 0) > 1.01) errors.push(`${key}: the shares add up to more than 1`);
      else out.set(key as PositionKey, shares);
    }
  }
  if (errors.length) return { ok: false, errors };
  return { ok: true, value: { study: study as string, made: made as string, ratings: [...(ratings as number[])], speeds: [...(speeds as string[])], positions: out } };
}

/** The file's text: a line a position, in the map's order, each share to three figures. */
export function writeReplyFile(file: ReplyFile): string {
  const lines = [...file.positions].map(([key, shares]) => `    ${JSON.stringify(key)}: ${JSON.stringify(Object.fromEntries([...shares].map(([san, share]) => [san, Number(share.toPrecision(3))])))}`);
  return [
    '{',
    `  "version": ${REPLIES_FORMAT},`,
    `  "study": ${JSON.stringify(file.study)},`,
    `  "made": ${JSON.stringify(file.made)},`,
    `  "ratings": ${JSON.stringify(file.ratings)},`,
    `  "speeds": ${JSON.stringify(file.speeds)},`,
    lines.length ? `  "positions": {\n${lines.join(',\n')}\n  }` : '  "positions": {}',
    '}',
    '',
  ].join('\n');
}
