// Whose a move is, across a copy (PLAN.md §5.309; the batch swap-ne2-2026-12-21, fault 2): `moves`, `judge`, `cost`, the walk
// and `grow --regrow` read a move's writer from the commit that brought it into the chapter. A session that moves the
// owner's lines from another chapter (a swap, `put-chapter`, `add-chapters`, a subtree re-homed) brings them in a commit of
// its own, so every move of his read as the session's (his 5. Ne2 tree, made on his devices in 09So0H0F/mgXaDRk9, copied
// into JX3v8kXM/k2kyJU1R by 3f4a634c).
//
// The commit cannot tell; a guess (the same line stands in another chapter) would give him moves a session grew by itself.
// So the copy is stated: a record in notes/<sid>/audit.json's `copied`, written by the command that copies (`apply` from the
// ops' `copied`, `put-chapter`, `add-chapters`, or `audit.ts copied` for one made before). It names the source chapter at a
// commit, `<study id>/<chapter id>@<commit>`, which stays readable when the source chapter is deleted later. A move that a
// session's commit brought, and that the source holds at the line the record maps it to, is read there: by the source
// study's own files and the source chapter's own history up to that commit, records of its own included. Pure.
import { sansOf } from './study.ts';

export interface CopyRecord {
  /** The chapter the lines were copied into (this study's). */
  into: string;
  /** Where they came from: `<study id>/<chapter id>@<commit>`. */
  from: string;
  /** The line from move 1, in the source, to and with the first move copied; absent: the whole chapter. */
  at?: string;
  /** The line that move has here, where it stands by another move order; absent: the same. */
  to?: string;
  /** Only what stands below that line was copied (a subtree re-homed under a note's line), not its last move. */
  below?: true;
  /** The batch or the command that copied them. */
  by?: string;
}

/** What a batch's ops say of a copy (`Ops.copied`): `from` as `<study id>/<chapter id>[@<commit>]`, or a chapter of this study alone; the commit the ops' base when left out. */
export type CopySpec = Pick<CopyRecord, 'from' | 'at' | 'to' | 'below'>;

export interface CopyRef {
  sid: string;
  cid: string;
  rev?: string;
}

/** `<study id>/<chapter id>@<commit>` read; `here`: the study a bare chapter id is of. Undefined: not of that form. */
export function copyRef(from: string, here?: string): CopyRef | undefined {
  const m = /^(?:([A-Za-z0-9]{8})\/)?([A-Za-z0-9]{8})(?:@([^\s@]+))?$/.exec(from.trim());
  const sid = m?.[1] ?? here;
  if (!m || !sid) return undefined;
  return { sid, cid: m[2]!, ...(m[3] ? { rev: m[3] } : {}) };
}

const bare = (s: string) => s.replace(/[+#!?]/g, '');

/** The path a move here had in the source, by a record: undefined where the record does not cover it. */
export function sourcePath(r: Pick<CopyRecord, 'at' | 'to' | 'below'>, path: readonly string[]): string[] | undefined {
  const at = sansOf(r.at ?? '');
  const to = r.to === undefined ? at : sansOf(r.to);
  if (path.length < to.length + (r.below ? 1 : 0) || !to.every((x, i) => bare(path[i]!) === bare(x))) return undefined;
  return [...at, ...path.slice(to.length)];
}

/** The records with one added; the same copy stated twice is one record. */
export function withCopy(had: readonly CopyRecord[] | undefined, r: CopyRecord): CopyRecord[] {
  const id = (x: CopyRecord) => JSON.stringify([x.into, x.from, x.at ?? '', x.to ?? '', x.below ?? false]);
  return (had ?? []).some((x) => id(x) === id(r)) ? [...had!] : [...(had ?? []), r];
}

/** A record as a line of output says it. */
export const copyText = (r: CopyRecord): string => `${r.at ? `${r.below ? 'what stands below ' : ''}${r.at}` : 'the whole chapter'} from ${r.from}${r.to && r.to !== r.at ? `, here at ${r.to}` : ''}${r.by ? ` (${r.by})` : ''}`;

/** What is wrong with audit.json's `copied`, as parseAuditState says it. */
export function copiedErrors(x: unknown): string[] {
  const text = (v: unknown) => v === undefined || (typeof v === 'string' && v.trim() !== '');
  const ok = Array.isArray(x) && x.every((r: unknown) => {
    const o = r as Record<string, unknown> | null;
    return typeof o === 'object' && o !== null && typeof o['into'] === 'string' && typeof o['from'] === 'string' && copyRef(o['from'])?.rev !== undefined && text(o['at']) && text(o['to']) && (o['below'] === undefined || o['below'] === true) && text(o['by']);
  });
  return ok ? [] : ['copied must be a list of { into (a chapter id), from ("<study id>/<chapter id>@<commit>"), at?, to? (lines from move 1), below?, by? }'];
}
