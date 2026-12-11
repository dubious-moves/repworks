// The gate (PLAN.md §5.244; the owner, 2026-12-01 21:07 UTC: "Yes, a batch may write to a chapter I'm not editing."): a
// batch writes to a study's file only when his devices have not written that file for half an hour. What counts is his
// last commit (no session's: `isSessionCommit`) that touched a file the batch would write: with chapters named, those
// chapters' files (`studies/<sid>/<cid>.pgn`); without, any file under `studies/<sid>/` or `review/<sid>/`. A commit that
// touched neither never counts: a training event ("phone: 1 event", `progress/…`) or another study's file. Before
// §5.244 `status` stopped for any commit of his, the training events too, and `lock` did not look at all.
//
// A shallow checkout (§5.245): at the commit where its history is cut (`.git/shallow`) git lists every file as added, so
// a training event there read as his edit of every chapter file. That commit is never read as his: the gate says the
// history is cut there, open when it is older than the half hour, else wait (or fetch deeper and ask again).
//
// Pure: the commits read in (newest first, each with its files), the time, out the gate.
import { isSessionCommit } from './ops.ts';

/** How long his device must have left the files alone. */
export const QUIET_MINUTES = 30;

export interface GateCommit {
  hash: string;
  /** Commit time (ms). */
  at: number;
  subject: string;
  body: string;
  author: string;
  files: readonly string[];
}

export interface Gate {
  /** True: the batch may write. */
  open: boolean;
  /** What was read: "the chapter file(s) studies/S/a.pgn" or "any file under studies/S/ or review/S/". */
  scope: string;
  /** His last commit that touched one of those files (absent: none in the history this checkout holds). */
  by?: { hash: string; subject: string; file: string; minutes: number; at: string };
  /** Minutes left before the gate opens (0 when open). */
  left: number;
  /** When it opens (ISO), when closed. */
  until?: string;
  /** The checkout is shallow and its history is cut at this commit, read before any commit of his was found (§5.245). */
  cut?: { hash: string; minutes: number; at: string };
  /**
   * His word that he is finished (§5.280): his words verbatim and their time. `opened`: true when it is after his last
   * edit (the commit `by`, or the cut) and so opened the gate before the half hour (`waived`: the minutes it was not
   * waited for); false when older, opening nothing.
   */
  word?: HisWord & { opened: boolean; waived?: number };
}

/** The owner's word that he is finished editing, relayed verbatim (§5.280), and its time (ISO). */
export interface HisWord {
  text: string;
  at: string;
}

/**
 * The gate with his word (§5.280; the owner, 2026-12-11: "Is there still no way to "force open" the gate?"): a closed
 * gate opens when he has said he is finished after his last device commit that touched the files. A word no later than
 * that commit opens nothing (he edited after saying it). An open gate is left as it is: his word was not needed.
 */
export function withHisWord(g: Gate, word: HisWord): Gate {
  if (g.open) return g;
  const last = g.by?.at ?? g.cut?.at;
  const opened = last !== undefined && Date.parse(word.at) > Date.parse(last);
  return opened ? { ...g, open: true, left: 0, word: { ...word, opened, waived: g.left } } : { ...g, word: { ...word, opened } };
}

/** The words a lock's commit and the batch's steps.log carry when his word opened the gate. */
export function hisWordNote(g: Gate): string | undefined {
  if (!g.word?.opened) return undefined;
  const last = g.by ? `his last device commit ${g.by.hash} at ${g.by.at}` : `the history's cut at ${g.cut!.at}`;
  return `the gate opened by his word at ${g.word.at}, after ${last}, ${g.word.waived} min before the ${QUIET_MINUTES} min ended (${g.until}): "${g.word.text}"`;
}

/** The paths a batch would write: the chapters' files, or (none named) the study's and its review lists'. */
export function gatePaths(sid: string, cids: readonly string[]): string[] {
  return cids.length ? cids.map((c) => `studies/${sid}/${c}.pgn`) : [`studies/${sid}/`, `review/${sid}/`];
}

const matches = (paths: readonly string[]) => (f: string) => paths.some((p) => (p.endsWith('/') ? f.startsWith(p) : f === p));

/** `cut`: the full hashes where a shallow checkout's history ends (the lines of `.git/shallow`). */
export function gateOf(commits: readonly GateCommit[], sid: string, cids: readonly string[], now: number, cut: ReadonlySet<string> = new Set()): Gate {
  const paths = gatePaths(sid, cids);
  const scope = cids.length ? `the chapter file${cids.length > 1 ? 's' : ''} ${paths.join(', ')}` : `any file under ${paths.join(' or ')}`;
  const hit = matches(paths);
  for (const c of commits) {
    if (cut.has(c.hash)) {
      // What this commit changed is not known here (every file reads as added), nor anything before it.
      const minutes = Math.max(0, Math.floor((now - c.at) / 60000));
      const opens = c.at + QUIET_MINUTES * 60000;
      const left = Math.max(0, Math.ceil((opens - now) / 60000));
      const at = { hash: c.hash.slice(0, 7), minutes, at: new Date(c.at).toISOString() };
      return left > 0 ? { open: false, scope, left, until: new Date(opens).toISOString(), cut: at } : { open: true, scope, left: 0, cut: at };
    }
    if (isSessionCommit(c)) continue;
    const file = c.files.find(hit);
    if (!file) continue;
    const minutes = Math.max(0, Math.floor((now - c.at) / 60000));
    const opens = c.at + QUIET_MINUTES * 60000;
    const left = Math.max(0, Math.ceil((opens - now) / 60000));
    const by = { hash: c.hash.slice(0, 7), subject: c.subject.trim(), file, minutes, at: new Date(c.at).toISOString() };
    return left > 0 ? { open: false, scope, by, left, until: new Date(opens).toISOString() } : { open: true, scope, by, left: 0 };
  }
  return { open: true, scope, left: 0 };
}

const hhmm = (iso: string) => `${iso.slice(11, 16)} UTC`;

/** One line: open or wait, and by which commit and file. */
export function gateWords(g: Gate): string {
  const base = baseWords(g.word?.opened ? { ...g, open: false, left: g.word.waived ?? 0 } : g);
  if (!g.word) return base;
  const word = `his word at ${hhmm(g.word.at)} ("${g.word.text}")`;
  const last = g.by ? `${g.by.hash} at ${hhmm(g.by.at)}` : `the cut at ${hhmm(g.cut!.at)}`;
  if (g.word.opened) return `OPEN BY HIS WORD: ${word} is after his last edit (${last}), so the gate opens before the ${QUIET_MINUTES} min; ${base}`;
  return `${base}; ${word} is not after his last edit (${last}): it opens nothing`;
}

function baseWords(g: Gate): string {
  if (g.cut) {
    const cut = `this checkout is shallow and its history is cut at ${g.cut.hash}, ${g.cut.minutes} min ago (what that commit changed is not known here; it is not read as his); no commit of his after it touched ${g.scope}`;
    return g.open ? `OPEN: ${cut}` : `WAIT ${g.left} min (until ${hhmm(g.until!)}): ${cut}; fetch deeper (git fetch --deepen=200 origin main) and ask again, or wait`;
  }
  const by = g.by ? `his last device commit that touched ${g.scope} is ${g.by.hash} ("${g.by.subject}", ${g.by.file}), ${g.by.minutes} min ago` : `no commit of his in the history this checkout holds touched ${g.scope}`;
  return g.open ? `OPEN: ${by}` : `WAIT ${g.left} min (until ${hhmm(g.until!)}): ${by}; a batch writes there ${QUIET_MINUTES} min after his last sync`;
}
