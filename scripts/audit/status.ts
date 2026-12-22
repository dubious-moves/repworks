// Is there work for a session that nobody started by hand? (PLAN.md §5.220.) A scheduled task
// starts a fresh session every few hours; its first command is `audit.ts status`, and when the
// answer is no, it says so in a line and stops. Work means: no review list has a position still
// waiting for the owner, the gate is open (gate.ts: his device has not written the files a batch would write for
// half an hour; since §5.244 by chapter, and blind to his training events), no other session holds the lock, something is there to do (answers to merge, or a subtree left),
// and ChessDB's exploration of the next subtree is not still running. Pure: what was read in.
import { shownUnderWords, type AnsweredList } from '../chapter-diff-lib.ts';
import { levelWords, type Priority } from '../../src/core/study/reviewList.ts';
import { explorationWords, type Exploration } from './explore.ts';
import { gateWords, QUIET_MINUTES, type Gate } from './gate.ts';
import { lockWords, type LockStand } from './lock.ts';

export { QUIET_MINUTES };
/** How long a batch waits for the exploration of its own subtree before it goes on with what there is. */
export const EXPLORE_WAIT_HOURS = 24;

export interface ListStand {
  name: string;
  title: string;
  positions: number;
  /** Positions with nothing left to answer. */
  answered: number;
  /** Positions still waiting. */
  open: number;
  /** Of high priority ("look first"): in all, and still waiting. */
  first: number;
  firstOpen: number;
  /** Positions still waiting by priority (§5.265). Absent in a stand made before it: none counted. */
  openBy?: Record<Priority, number>;
  /** How many of its positions the app shows under a newer list, in words (§5.310); absent when none. */
  under?: string;
}

/** What waits by level, in words: " (1 high, 1 medium, 23 low)"; '' when nothing does. */
const openWords = (l: ListStand) => (l.openBy && l.open ? ` (${levelWords(l.openBy)})` : '');

export const listStand = (l: AnsweredList): ListStand => ({ name: l.list.name, title: l.list.title, positions: l.positions.length, answered: l.positions.length - l.waiting, open: l.waiting, first: l.first.positions, firstOpen: l.positions.filter((p) => p.first && p.waiting).length, openBy: { high: l.levels.high.open, medium: l.levels.medium.open, low: l.levels.low.open }, ...(l.shownUnder?.length ? { under: shownUnderWords(l) } : {}) });

export interface Next {
  /** Pass 1, a chapter's moves; pass 2, a subtree's structure (§5.231). Absent: 2 (a status read before the passes). */
  pass?: 1 | 2;
  cid: string;
  chapter: string;
  /** The subtree's line; '' for the whole chapter (and for pass 1). */
  line: string;
  single: number;
  /** Pass 1's state: todo, or open (its review list with the owner). */
  moves?: 'todo' | 'open';
  exploration?: Exploration;
}

export interface StatusIn {
  study: string;
  sid: string;
  lists: ListStand[];
  /** The gate (gate.ts): his last device commit that touched a file the batch would write. */
  gate: Gate;
  lock: LockStand;
  /** The lock is this checkout's own. */
  lockMine: boolean;
  /** What is left to audit, in the ledger's order; the first is the next batch's. */
  next: Next[];
  /** The study's archives, by name: records, not audited (audit.json's `archive`, §5.310). */
  archives?: string[];
  /** Commits on the remote that this checkout lacks. */
  behind: number;
  now: number;
}

export interface Status extends StatusIn {
  work: boolean;
  /** One line: what there is to do, or why nothing is done. */
  line: string;
}

const where = (n: Next) => (n.line ? n.line : `the chapter "${n.chapter}"`);
const what = (n: Next) => (n.pass === 1 ? `pass 1 (the moves) of the chapter "${n.chapter}"${n.moves === 'open' ? ' (its review list merged: then mark it done in audit.json)' : ''}` : n.pass === 2 ? `pass 2 (the structure) of ${where(n)}` : where(n));

export function statusOf(i: StatusIn): Status {
  const open = i.lists.filter((l) => l.open > 0);
  const first = i.next[0];
  const stop = (reason: string): Status => ({ ...i, work: false, line: `${i.study}: nothing done: ${reason}` });
  if (i.behind > 0) return stop(`this checkout is ${i.behind} commit(s) behind the remote: git pull, then status again`);
  if (i.lock.state === 'unreadable') return stop(lockWords(i.lock));
  if (i.lock.state === 'held' && !i.lockMine) return stop(`another session is writing (the lock is ${lockWords(i.lock)})`);
  if (open.length) return stop(`the owner is reviewing: ${open.map((l) => `${l.name} has ${l.open} of ${l.positions} position(s) open${openWords(l)}`).join('; ')}`);
  if (!i.gate.open) return stop(`the gate: ${gateWords(i.gate)}`);
  if (!i.lists.length && !first) return stop('no review list to merge and nothing left to audit');
  const e = first?.exploration;
  if (first && e && !e.state?.done) {
    const started = e.start ? Date.parse(e.start.started) : e.state?.updated ? Date.parse(e.state.updated) : NaN;
    if (Number.isFinite(started) && i.now - started < EXPLORE_WAIT_HOURS * 3600 * 1000) return stop(`ChessDB's exploration of the next ${first.pass === 1 ? 'chapter' : 'subtree'}, ${where(first)}, is still running (${e.name}: ${explorationWords(e)}); a batch waits for it up to ${EXPLORE_WAIT_HOURS} h`);
  }
  const todo = [i.lists.length ? `merge the answers of ${i.lists.map((l) => `${l.name} (${l.positions} position(s))`).join(', ')}` : '', first ? `${first.pass ? '' : 'audit '}${what(first)}` : ''].filter(Boolean).join(', then ');
  return { ...i, work: true, line: `${i.study}: work: ${todo}` };
}

export function statusText(s: Status): string {
  const out = [s.line, ''];
  out.push(`Review lists: ${s.lists.length ? '' : 'none open'}`);
  for (const l of s.lists) out.push(`  ${l.name} (${l.title}): ${l.positions} position(s), ${l.answered} answered, ${l.open} open${openWords(l)}${l.under ? `; ${l.under}` : ''}`);
  out.push(`The gate: ${gateWords(s.gate)}`);
  out.push(`The lock: ${lockWords(s.lock)}${s.lockMine ? ' (this checkout’s own)' : ''}`);
  if (s.behind) out.push(`The checkout: ${s.behind} commit(s) behind the remote`);
  if (s.archives?.length) out.push(`Archives, each a record, not audited: ${s.archives.map((n) => `"${n}"`).join(', ')}`);
  out.push(`Next: ${s.next.length ? '' : 'nothing is left to audit'}`);
  s.next.slice(0, 3).forEach((n, k) => out.push(`  ${k + 1}. ${what(n)} (${n.single} single-move${n.pass === 1 ? ' in the chapter' : ''}): ChessDB ${n.exploration ? `${n.exploration.name}${(n.exploration.line ?? '') !== n.line ? ` (of ${n.exploration.line ? n.exploration.line : 'the whole chapter'}, which covers it)` : ''}, ${explorationWords(n.exploration)}` : 'not explored in the last 7 days'}`));
  return `${out.join('\n')}\n`;
}
