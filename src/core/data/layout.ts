// The data repo's files (PLAN.md §4.4, format 1):
//
//   repworks.json                      { "format": 1 }
//   studies/<sid>/study.json           name, kind, chapter order, source
//   studies/<sid>/<cid>.pgn            exactly one game: one chapter
//   studies/<sid>/<cid>.conflict-<dev>.pgn   a copy kept when a file couldn't be merged (§4.7)
//   progress/<dev>/<YYYY-MM-DD>.jsonl  events of that UTC day, written only by <dev>
//   progress/<dev>/<YYYY-MM>.jsonl     a closed month, compacted by <dev>
//   devices/<dev>.json                 { "name", "created" }, written once by <dev>
//   storm/<dev>/<YYYY-MM-DD>.<k>.jsonl the storm positions <dev> gathered that UTC day (§5.102),
//                                      one JSON object a line, written only by <dev>
//   games/<YYYY-MM>.jsonl              the analyzer's games played that UTC month (§5.163), one
//                                      compact game a line, written only by the converter
//                                      (scripts/games-to-data.mjs): never by a device, never merged
//   review/<sid>/<name>.json           a reviewing session's list for a study (§5.216): written only
//                                      by the session (scripts/chapter-diff.ts), never by a device
//   priority/<sid>.json                a study's review order (§5.251): its lines ranked by
//                                      Prioritize, per side, written by a device on Apply
//   idea-links/<sid>.json              idea cards linked to positions of a repertoire study (§5.276): written
//                                      only by a session (scripts/ideas/links.ts), read by the app, never merged
//   puzzles/<sid>.json                 puzzles mined from simulated games of a repertoire study (§5.299):
//                                      written only by a batch (scripts/audit/puzzlerun.ts app-export), whole,
//                                      read by the app with the study, never written or merged by it
//   replies/<sid>.json                 how often each reply is played at a study's positions (§5.321): written
//                                      only by a script (scripts/replies.ts), whole, read by the app with
//                                      the study, never written or merged by it
//   why/<sid>/<cid>.json               why wrong moves in a chapter are wrong (§5.322): written only by a
//                                      session, read by the app after a miss, never written by it
//   lessons/<sid>/<id>.json            a lesson made by a session from the owner's training misses (§5.304):
//                                      written only by a session, checked by scripts/lessons/check.ts,
//                                      read by the app, never written by it
//   lesson-order/<sid>.json            the order to watch each checklist line's lessons in (§5.329): written
//                                      only by a session, read by the app, never written by it
//   notes/<sid>/…                      a reviewing session's own notes on a study (§5.219: its
//                                      rules, ledger, audit state and each batch's evidence), in
//                                      any form and depth: never read or written by the app, which
//                                      treats them as any path it doesn't know (`other`); a sync
//                                      keeps their paths and SHAs but never downloads them (§5.279)
import { isId } from '../study/ids.ts';

export const FORMAT_FILE = 'repworks.json';
export const DATA_FORMAT = 1;

export const studyMetaPath = (sid: string) => `studies/${sid}/study.json`;
export const chapterPath = (sid: string, cid: string) => `studies/${sid}/${cid}.pgn`;
export const conflictCopyPath = (sid: string, cid: string, dev: string) => `studies/${sid}/${cid}.conflict-${dev}.pgn`;
export const progressDayPath = (dev: string, day: string) => `progress/${dev}/${day}.jsonl`;
export const progressMonthPath = (dev: string, month: string) => `progress/${dev}/${month}.jsonl`;
export const devicePath = (dev: string) => `devices/${dev}.json`;
export const stormFilePath = (dev: string, day: string, k: number) => `storm/${dev}/${day}.${k}.jsonl`;
export const gamesPath = (month: string) => `games/${month}.jsonl`;
/** A repertoire study's idea links (§5.276). */
export const ideaLinksPath = (sid: string) => `idea-links/${sid}.json`;
/** A repertoire study's mined puzzles (§5.299). */
export const minedPuzzlesPath = (sid: string) => `puzzles/${sid}.json`;
/** How often each reply is played at a study's positions (§5.321). */
export const repliesPath = (sid: string) => `replies/${sid}.json`;
/** The reasons for a chapter's wrong moves (§5.322). */
export const whyPath = (sid: string, cid: string) => `why/${sid}/${cid}.json`;
/** A lesson of a repertoire study (§5.304). */
export const lessonPath = (sid: string, id: string) => `lessons/${sid}/${id}.json`;
export const reviewListPath = (sid: string, name: string) => `review/${sid}/${name}.json`;
/** Where a study's review lists are. */
export const reviewDir = (sid: string) => `review/${sid}/`;
/** The folder of every session's notes: never downloaded by a sync (§5.279). */
export const NOTES_TOP = 'notes/';
/**
 * The blobs of a tree a pull downloads: every file but a reviewing session's notes (`notes/…`, §5.219),
 * which the app never reads or writes. They stay in the base by path and SHA, so a commit keeps them,
 * but their contents aren't fetched: on the owner's data repo, 2026-12-11, they were 5,414 of 6,128
 * files and most of its 143 MB, and a first sync on his tablet never finished (PLAN.md §5.279).
 */
export function appShas(files: ReadonlyMap<string, string>): string[] {
  const out = new Set<string>();
  for (const [path, sha] of files) if (!path.startsWith(NOTES_TOP)) out.add(sha);
  return [...out];
}

/** Where a reviewing session's notes on a study are (§5.219). */
export const notesDir = (sid: string) => `notes/${sid}/`;
/** A file of a session's notes on a study: not the app's, and not a stray file either. */
export function isNotesPath(path: string): boolean {
  const [top, sid, ...rest] = path.split('/');
  return top === 'notes' && isId(sid) && rest.length > 0 && rest.every((p) => p !== '');
}
/** Where a device's storm files are. */
export const stormDir = (dev: string) => `storm/${dev}/`;

export type DataPath =
  | { kind: 'format' }
  | { kind: 'settings' }
  | { kind: 'study'; sid: string }
  | { kind: 'chapter'; sid: string; cid: string }
  | { kind: 'conflict-copy'; sid: string; cid: string; dev: string }
  | { kind: 'progress-day'; dev: string; day: string }
  | { kind: 'progress-month'; dev: string; month: string }
  | { kind: 'device'; dev: string }
  | { kind: 'storm'; dev: string; day: string; k: number }
  | { kind: 'games'; month: string }
  | { kind: 'review'; sid: string; name: string }
  | { kind: 'priority'; sid: string }
  | { kind: 'idea-links'; sid: string }
  | { kind: 'puzzles'; sid: string }
  | { kind: 'replies'; sid: string }
  | { kind: 'why'; sid: string; cid: string }
  | { kind: 'lesson'; sid: string; id: string }
  | { kind: 'lesson-order'; sid: string }
  | { kind: 'other' };

const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export function classifyPath(path: string): DataPath {
  if (path === FORMAT_FILE) return { kind: 'format' };
  if (path === 'settings.json') return { kind: 'settings' };
  const parts = path.split('/');
  const [top, a, b] = parts;
  if (parts.length === 3 && top === 'studies' && isId(a) && b !== undefined) {
    if (b === 'study.json') return { kind: 'study', sid: a };
    const chapter = /^([A-Za-z0-9]{8})\.pgn$/.exec(b);
    if (chapter) return { kind: 'chapter', sid: a, cid: chapter[1]! };
    const copy = /^([A-Za-z0-9]{8})\.conflict-([A-Za-z0-9]{8})\.pgn$/.exec(b);
    if (copy) return { kind: 'conflict-copy', sid: a, cid: copy[1]!, dev: copy[2]! };
  }
  if (parts.length === 3 && top === 'progress' && isId(a) && b !== undefined && b.endsWith('.jsonl')) {
    const stem = b.slice(0, -'.jsonl'.length);
    if (DAY.test(stem)) return { kind: 'progress-day', dev: a, day: stem };
    if (MONTH.test(stem)) return { kind: 'progress-month', dev: a, month: stem };
  }
  if (parts.length === 2 && top === 'devices' && a !== undefined) {
    const dev = /^([A-Za-z0-9]{8})\.json$/.exec(a);
    if (dev) return { kind: 'device', dev: dev[1]! };
  }
  if (parts.length === 3 && top === 'storm' && isId(a) && b !== undefined) {
    const m = /^(\d{4}-\d{2}-\d{2})\.([1-9]\d{0,3})\.jsonl$/.exec(b);
    if (m && DAY.test(m[1]!)) return { kind: 'storm', dev: a, day: m[1]!, k: Number(m[2]) };
  }
  if (parts.length === 2 && top === 'games' && a !== undefined) {
    const m = /^(\d{4}-\d{2})\.jsonl$/.exec(a);
    if (m && MONTH.test(m[1]!)) return { kind: 'games', month: m[1]! };
  }
  if (parts.length === 3 && top === 'review' && isId(a) && b !== undefined) {
    const m = /^([a-z0-9][a-z0-9-]{0,39})\.json$/.exec(b);
    if (m) return { kind: 'review', sid: a, name: m[1]! };
  }
  if (parts.length === 2 && top === 'priority' && a !== undefined) {
    const m = /^([A-Za-z0-9]{8})\.json$/.exec(a);
    if (m) return { kind: 'priority', sid: m[1]! };
  }
  if (parts.length === 2 && top === 'idea-links' && a !== undefined) {
    const m = /^([A-Za-z0-9]{8})\.json$/.exec(a);
    if (m) return { kind: 'idea-links', sid: m[1]! };
  }
  if (parts.length === 2 && top === 'puzzles' && a !== undefined) {
    const m = /^([A-Za-z0-9]{8})\.json$/.exec(a);
    if (m) return { kind: 'puzzles', sid: m[1]! };
  }
  if (parts.length === 2 && top === 'replies' && a !== undefined) {
    const m = /^([A-Za-z0-9]{8})\.json$/.exec(a);
    if (m) return { kind: 'replies', sid: m[1]! };
  }
  if (parts.length === 3 && top === 'why' && isId(a) && b !== undefined) {
    const m = /^([A-Za-z0-9]{8})\.json$/.exec(b);
    if (m) return { kind: 'why', sid: a, cid: m[1]! };
  }
  if (parts.length === 3 && top === 'lessons' && isId(a) && b !== undefined) {
    const m = /^([a-z0-9][a-z0-9-]{0,59})\.json$/.exec(b);
    if (m) return { kind: 'lesson', sid: a, id: m[1]! };
  }
  if (parts.length === 2 && top === 'lesson-order' && a !== undefined) {
    const m = /^([A-Za-z0-9]{8})\.json$/.exec(a);
    if (m) return { kind: 'lesson-order', sid: m[1]! };
  }
  return { kind: 'other' };
}

/** The UTC day of an ISO time, YYYY-MM-DD. */
export const utcDay = (iso: string) => iso.slice(0, 10);
export const utcMonth = (iso: string) => iso.slice(0, 7);
