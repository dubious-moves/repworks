// One session writes to a study at a time (PLAN.md §5.220). The lock is a file of the data repo,
// `notes/<study id>/lock.json` (the session, when, what for), committed and pushed before a session
// writes to `studies/` or `review/` and removed at the end. A lock younger than six hours stops
// every other session; an older one is a session that died, and is taken over. The checkout that
// took a lock remembers it in its own .git folder, so `apply` and a review list written from
// another container are refused even while the lock's file is there.
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { git } from '../data-repo.ts';

export const LOCK_HOURS = 6;
const HOUR = 3600 * 1000;

export interface Lock {
  v: 1;
  /** The session that holds it: its id or its link. */
  session: string;
  /** When it was taken, or last renewed (ISO). */
  at: string;
  /** What for: "batch-6". */
  for: string;
}

export const lockPath = (sid: string) => `notes/${sid}/lock.json`;
export const lockText = (lock: Lock) => `${JSON.stringify(lock, null, 2)}\n`;

export function parseLock(text: string): Lock | undefined {
  try {
    const o = JSON.parse(text) as Partial<Lock> | null;
    if (!o || typeof o.session !== 'string' || !o.session || typeof o.at !== 'string' || !Number.isFinite(Date.parse(o.at))) return undefined;
    return { v: 1, session: o.session, at: o.at, for: typeof o.for === 'string' ? o.for : '' };
  } catch {
    return undefined;
  }
}

export type LockStand =
  | { state: 'none' }
  /** A file that can't be read: nobody may write until a person has looked. */
  | { state: 'unreadable' }
  | { state: 'held' | 'stale'; lock: Lock; minutes: number };

/** Where the lock stands: none, held (younger than six hours), or stale. */
export function lockStand(text: string | undefined, now: number): LockStand {
  if (text === undefined) return { state: 'none' };
  const lock = parseLock(text);
  if (!lock) return { state: 'unreadable' };
  const age = now - Date.parse(lock.at);
  return { state: age < LOCK_HOURS * HOUR ? 'held' : 'stale', lock, minutes: Math.max(0, Math.round(age / 60000)) };
}

const ago = (minutes: number) => (minutes < 120 ? `${minutes} min ago` : `${(minutes / 60).toFixed(1)} h ago`);

export function lockWords(s: LockStand): string {
  if (s.state === 'none') return 'none';
  if (s.state === 'unreadable') return 'lock.json is there and can’t be read: nobody writes until it is looked at';
  return `${s.state === 'held' ? 'held' : `STALE (older than ${LOCK_HOURS} h: its session is taken to have died, and the lock may be taken over)`} by ${s.lock.session}${s.lock.for ? ` for ${s.lock.for}` : ''}, taken ${ago(s.minutes)}`;
}

/* ------------------------------------------------------------------ the checkout's own memory of it */

function markerPath(dir: string, sid: string): string {
  return join(gitDirOf(dir), `repworks-audit-lock-${sid}`);
}

export function rememberLock(dir: string, sid: string, lock: Lock): void {
  writeFileSync(markerPath(dir, sid), lockText(lock));
}
export function forgetLock(dir: string, sid: string): void {
  rmSync(markerPath(dir, sid), { force: true });
}
/** The lock this checkout took, if it remembers one. */
export function rememberedLock(dir: string, sid: string): Lock | undefined {
  try {
    const path = markerPath(dir, sid);
    return existsSync(path) ? parseLock(readFileSync(path, 'utf8')) : undefined;
  } catch {
    return undefined;
  }
}

/* ------------------------------------------------------------------ a scratch clone (PLAN.md §5.236) */

/**
 * A scratch clone: a batch prepared while the owner is editing (the real checkout's lock waits for
 * him), made by `audit.ts scratch`. Its .git folder says so and names the checkout it came from; it
 * has no remote, so nothing can be pushed from it, and it takes no lock. `apply` and a review list
 * write there without one: what is written stays in the clone, and the batch reaches the study only
 * as its ops applied in the real checkout under that checkout's lock.
 */
export interface Scratch {
  /** The checkout it was cloned from, and its commit then. */
  from: string;
  rev: string;
  /** When it was made (ISO). */
  at: string;
  /**
   * Made from another scratch (PLAN.md §5.307): that scratch's folder and its own base in `from`; this clone holds the
   * commits made in it since, which `from` has not.
   */
  via?: { dir: string; rev: string };
}

function gitDirOf(dir: string): string {
  const gitDir = git(dir, 'rev-parse', '--git-dir').trim();
  return isAbsolute(gitDir) ? gitDir : join(dir, gitDir);
}

export function markScratch(dir: string, s: Scratch): void {
  writeFileSync(join(gitDirOf(dir), 'repworks-audit-scratch'), `${JSON.stringify(s, null, 2)}\n`);
}

/** The scratch clone's record, when this checkout is one. */
export function scratchOf(dir: string): Scratch | undefined {
  try {
    const path = join(gitDirOf(dir), 'repworks-audit-scratch');
    if (!existsSync(path)) return undefined;
    const o = JSON.parse(readFileSync(path, 'utf8')) as Partial<Scratch>;
    return typeof o.from === 'string' ? { from: o.from, rev: String(o.rev ?? ''), at: String(o.at ?? ''), ...(o.via && typeof o.via.dir === 'string' ? { via: { dir: o.via.dir, rev: String(o.via.rev ?? '') } } : {}) } : undefined;
  } catch {
    return undefined;
  }
}

/** What a scratch clone refuses (a lock, a push), in one sentence. */
export const scratchWords = (s: Scratch) => `this checkout is a scratch clone of ${s.from} (made by audit.ts scratch at ${s.rev.slice(0, 7)}): it takes no lock and pushes nothing. Apply the batch's ops in ${s.from} under its lock (audit.ts lock there, then apply --ops … --base ${s.rev.slice(0, 7)}).`;

/**
 * Whether this checkout may write to the study: the lock's file is there, young, and the one this
 * checkout took; or the checkout is a scratch clone, whose writes stay in it. Otherwise the sentence
 * to refuse with.
 */
export function heldHere(dir: string, sid: string, now: number): { ok: true; lock: Lock; scratch?: Scratch } | { ok: false; why: string } {
  const scratch = scratchOf(dir);
  if (scratch) return { ok: true, lock: { v: 1, session: 'scratch', at: new Date(now).toISOString(), for: `a scratch clone of ${scratch.from}` }, scratch };
  const path = join(dir, lockPath(sid));
  const stand = lockStand(existsSync(path) ? readFileSync(path, 'utf8') : undefined, now);
  const take = `Take it first: node scripts/audit/audit.ts lock ${dir} --study ${sid} --session <this session's id> --for <the batch>`;
  if (stand.state === 'none') return { ok: false, why: `no lock: ${lockPath(sid)} is not there. ${take}` };
  if (stand.state === 'unreadable') return { ok: false, why: `${lockPath(sid)} can't be read` };
  const mine = rememberedLock(dir, sid);
  if (!mine || mine.session !== stand.lock.session || mine.at !== stand.lock.at) return { ok: false, why: `the lock is not this checkout's: ${lockWords(stand)}. ${stand.state === 'held' ? 'Another session is writing: stop.' : take}` };
  if (stand.state === 'stale') return { ok: false, why: `this checkout's lock is older than ${LOCK_HOURS} hours: renew it (audit.ts lock again, with the same --session)` };
  return { ok: true, lock: stand.lock };
}

/**
 * What `scratch` says of the checkout's uncommitted changes (`git status --porcelain -- studies notes`), §5.245: a batch's
 * own folder (`notes/<sid>/batches/…`: its base.txt, steps.log, ops) is its working material, never read from the clone,
 * so it is left out (answers-2026-12-02 was told its own base.txt was not in the clone). Anything else is named.
 */
export function scratchDirtyWords(porcelain: string): string {
  const paths = porcelain
    .split('\n')
    .map((l) => l.slice(3).trim().replace(/^"|"$/g, ''))
    .filter(Boolean)
    .map((p) => (p.includes(' -> ') ? p.split(' -> ')[1]! : p))
    .filter((p) => !/^notes\/[^/]+\/batches\//.test(p));
  if (!paths.length) return '';
  return ` The checkout had uncommitted changes under studies/ or notes/ (${paths.slice(0, 3).join(', ')}${paths.length > 3 ? `, and ${paths.length - 3} more` : ''}): they are not in the clone.`;
}
