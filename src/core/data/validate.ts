// Checks a data repo's files against format 1 (PLAN.md §4.4). scripts/validate-data.ts runs it
// on a checkout before a Claude session pushes; the app runs the same checks on what it pulls.
// Errors are what the app would refuse or lose; warnings are what it works around.
import { parseStudyMeta } from '../study/studyMeta.ts';
import { parseLog } from '../progress/events.ts';
import { parseChapterFile } from '../pgn/parse.ts';
import { chapterFileText } from '../pgn/write.ts';
import { parseSettings } from '../train/settings.ts';
import { parseSharedFile } from '../storm/shared.ts';
import { gameMonth, parseGamesFile } from '../games/dataFile.ts';
import { parseReviewList } from '../study/reviewList.ts';
import { parsePriorityFile } from '../repertoire/priorityFile.ts';
import { parseReplyFile } from '../repertoire/replyFile.ts';
import { parseWhyFile } from '../train/why.ts';
import { parseIdeaLinks } from '../ideas/links.ts';
import { parseMinedPuzzles } from '../puzzles/mined.ts';
import { parseLesson } from '../lessons/lesson.ts';
import { parseLessonOrder } from '../lessons/order.ts';
import { classifyPath, DATA_FORMAT, FORMAT_FILE, isNotesPath, utcDay, utcMonth } from './layout.ts';

export interface Issue {
  path: string;
  line?: number;
  message: string;
}

export interface ValidationReport {
  errors: Issue[];
  warnings: Issue[];
}

export interface ValidateOptions {
  /** Problems with one chapter file's PGN; checkChapterText by default. */
  checkChapter?: (text: string, id: string) => { errors: string[]; warnings: string[] };
}

/**
 * A chapter file must be one game the app can read, with only legal moves. Anything else the
 * app would change on its next write (SAN spelling, duplicate siblings, the layout) is a warning.
 */
export function checkChapterText(text: string, id: string): { errors: string[]; warnings: string[] } {
  const parsed = parseChapterFile(text, id);
  if (!parsed.ok) return { errors: [`the app can't read it, so it will never rewrite it: ${parsed.reason}`], warnings: [] };
  const errors: string[] = [];
  const warnings: string[] = [];
  for (const note of parsed.notes) {
    const at = note.path.length ? ` after ${note.path.join(' ')}` : ' at the start';
    if (note.kind === 'illegal') errors.push(`illegal move ${note.san}${at}: the app would cut it and everything after it`);
    else if (note.kind === 'canonical') warnings.push(`${note.from} is written ${note.path[note.path.length - 1]} by the app (at ${note.path.join(' ')})`);
    else if (note.kind === 'merged') warnings.push(`the same move twice at ${note.path.join(' ')}: the app merges them`);
    else warnings.push(`a comment of ${note.length} characters${at}: Lichess keeps 4,000`);
  }
  if (!errors.length && chapterFileText(parsed.chapter) !== text) warnings.push("not in the app's own layout: its next edit rewrites the whole file");
  return { errors, warnings };
}

const ROOT_FILES_ALLOWED = new Set(['README.md', '.gitattributes', '.gitignore']);
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

export function validateDataRepo(files: ReadonlyMap<string, string>, options: ValidateOptions = {}): ValidationReport {
  const checkChapter = options.checkChapter ?? checkChapterText;
  const errors: Issue[] = [];
  const warnings: Issue[] = [];
  const error = (path: string, message: string, line?: number) => errors.push(line === undefined ? { path, message } : { path, line, message });
  const warn = (path: string, message: string, line?: number) => warnings.push(line === undefined ? { path, message } : { path, line, message });

  const format = files.get(FORMAT_FILE);
  if (format === undefined) error(FORMAT_FILE, 'missing: every data repo starts with { "format": 1 }');
  else {
    try {
      const value = (JSON.parse(format) as { format?: unknown }).format;
      if (value !== DATA_FORMAT) error(FORMAT_FILE, `format ${JSON.stringify(value)}: this code reads format ${DATA_FORMAT}`);
    } catch {
      error(FORMAT_FILE, 'not JSON');
    }
  }

  const studies = new Map<string, { listed: string[] | null; chapters: Set<string> }>();
  const minedChapters: { path: string; sid: string; cids: Set<string> }[] = [];
  const replyStudies: { path: string; sid: string }[] = [];
  const whyChapters: { path: string; sid: string; cid: string }[] = [];
  const lessonOrders: { path: string; sid: string; ids: Set<string> }[] = [];
  const lessonChapters: { path: string; sid: string; cid: string; cards: { sid: string; cid: string }[] }[] = [];
  const study = (sid: string) => {
    let s = studies.get(sid);
    if (!s) studies.set(sid, (s = { listed: null, chapters: new Set() }));
    return s;
  };
  const deviceFiles = new Set<string>();
  const progressByDevice = new Map<string, { path: string; lines: ReturnType<typeof parseLog>['lines'] }[]>();
  const monthsCompacted = new Map<string, Set<string>>();

  for (const [path, text] of [...files].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const where = classifyPath(path);
    switch (where.kind) {
      case 'format':
        break;
      case 'settings': {
        const parsed = parseSettings(text);
        if (!parsed.ok) for (const message of parsed.errors) error(path, message);
        break;
      }
      case 'study': {
        const parsed = parseStudyMeta(text, where.sid);
        if (!parsed.ok) for (const message of parsed.errors) error(path, message);
        else study(where.sid).listed = parsed.value.chapters;
        if (!parsed.ok) study(where.sid);
        break;
      }
      case 'chapter': {
        study(where.sid).chapters.add(where.cid);
        if (text.trim() === '') error(path, 'empty chapter file');
        else {
          const result = checkChapter(text, where.cid);
          for (const message of result.errors) error(path, message);
          for (const message of result.warnings) warn(path, message);
        }
        break;
      }
      case 'conflict-copy':
        warn(path, `a copy of chapter ${where.cid} kept from device ${where.dev} when it couldn't be merged: resolve it, then delete it`);
        break;
      case 'progress-day':
      case 'progress-month': {
        const { lines, problems } = parseLog(text);
        for (const p of problems) warn(path, `${p.reason}: ${p.text}`, p.line);
        const span = where.kind === 'progress-day' ? where.day : where.month;
        const outside = lines.filter((l) => (where.kind === 'progress-day' ? utcDay(l.t) : utcMonth(l.t)) !== span);
        if (outside.length) warn(path, `${outside.length} event(s) dated outside ${span}`);
        if (where.kind === 'progress-month') {
          let months = monthsCompacted.get(where.dev);
          if (!months) monthsCompacted.set(where.dev, (months = new Set()));
          months.add(where.month);
        }
        let list = progressByDevice.get(where.dev);
        if (!list) progressByDevice.set(where.dev, (list = []));
        list.push({ path, lines });
        break;
      }
      case 'device': {
        deviceFiles.add(where.dev);
        try {
          const d = JSON.parse(text) as { name?: unknown; created?: unknown };
          if (typeof d.name !== 'string' || d.name.trim() === '') error(path, 'name must be a non-empty string');
          if (typeof d.created !== 'string' || !ISO.test(d.created)) error(path, 'created must be a UTC time');
        } catch {
          error(path, 'not JSON');
        }
        break;
      }
      case 'storm': {
        const { unread } = parseSharedFile(text);
        if (unread) warn(path, `${unread} line(s) this version can't read as a storm position: they are left out, and the file is never rewritten`);
        break;
      }
      case 'games': {
        const { games, unread } = parseGamesFile(text);
        if (unread) warn(path, `${unread} line(s) this version can't read as a game: they are left out, and the file is never rewritten`);
        const off = games.filter((g) => gameMonth(g.createdAt) !== where.month).length;
        if (off) warn(path, `${off} game(s) played in another month`);
        break;
      }
      case 'review': {
        const read = parseReviewList(text);
        if (!read.ok) warn(path, `this version can't read it as a review list (${read.error}): the app doesn't show it`);
        else if (read.list.sid !== where.sid || read.list.name !== where.name) warn(path, `says it is ${read.list.sid}/${read.list.name}: the app doesn't show it`);
        break;
      }
      case 'priority': {
        const read = parsePriorityFile(text);
        if (!read.ok) warn(path, `this version can't read it as a review order (${read.errors.join('; ')}): reviews go by recall, and the file is never rewritten`);
        break;
      }
      case 'idea-links': {
        const read = parseIdeaLinks(text);
        if (!read.ok) warn(path, `this version can't read it as idea links (${read.errors.join('; ')}): no card is linked, and the file is never rewritten`);
        else for (const problem of read.value.problems) warn(path, `${problem}: the app leaves the entry out`);
        break;
      }
      case 'puzzles': {
        // Written only by a batch (§5.299): one that doesn't read is the batch's fault, so an error here;
        // the app skips it with a note and never rewrites it.
        const read = parseMinedPuzzles(text, where.sid);
        if (!read.ok) error(path, `this version can't read it as mined puzzles (${read.errors.join('; ')}): the app deals none of them, and never rewrites the file`);
        else {
          for (const problem of read.value.problems) error(path, `${problem}: the app leaves the puzzle out`);
          minedChapters.push({ path, sid: where.sid, cids: new Set(read.value.puzzles.map((p) => p.chapter)) });
        }
        break;
      }
      case 'replies': {
        // Written only by a script (§5.321): one that doesn't read is the script's fault, so an error here;
        // the app then counts every reply alike, and never rewrites the file.
        const read = parseReplyFile(text, where.sid);
        if (!read.ok) for (const e of read.errors) error(path, `this version can't read it as reply shares (${e}): the app leaves it out, and never rewrites the file`);
        else replyStudies.push({ path, sid: where.sid });
        break;
      }
      case 'why': {
        // Written only by a session (§5.322): one that doesn't read is the session's fault, so an error here.
        const read = parseWhyFile(text, where.sid, where.cid);
        if (!read.ok) for (const e of read.errors) error(path, `this version can't read it as reasons (${e}): the app leaves it out, and never rewrites the file`);
        else {
          for (const p of read.value.problems) error(path, `an entry can't be read (${p}): the app leaves it out`);
          whyChapters.push({ path, sid: where.sid, cid: where.cid });
        }
        break;
      }
      case 'lesson': {
        // Written only by a session (§5.304): one that doesn't read is the session's fault, so an error here;
        // the app leaves it out with a note on the study's Lessons list and never rewrites it.
        const read = parseLesson(text, { sid: where.sid, id: where.id });
        if (!read.ok) for (const e of read.errors) error(path, `this version can't read it as a lesson (${e}): the app doesn't show it, and never rewrites the file`);
        else lessonChapters.push({ path, sid: where.sid, cid: read.value.chapter, cards: read.value.cards });
        break;
      }
      case 'lesson-order': {
        // Written only by a session (§5.329): one that doesn't read is the session's fault, so an error here.
        const read = parseLessonOrder(text);
        if (!read.ok) error(path, `this version can't read it as an order of lessons (${read.errors.join('; ')}): the lessons stand as without it, and the file is never rewritten`);
        else {
          for (const problem of read.value.problems) error(path, `${problem}: the app leaves the entry out`);
          lessonOrders.push({ path, sid: where.sid, ids: new Set(read.value.lines.flatMap((l) => l.lessons)) });
        }
        break;
      }
      case 'other':
        // A session's notes on a study (notes/<sid>/…, §5.219) are meant to be there, and are nothing to the app.
        if (!ROOT_FILES_ALLOWED.has(path) && !isNotesPath(path)) warn(path, 'not part of format 1: the app ignores it');
        break;
    }
  }

  for (const [sid, s] of studies) {
    const metaPath = `studies/${sid}/study.json`;
    if (!files.has(metaPath)) {
      error(metaPath, `missing, but the folder holds ${s.chapters.size} chapter file(s)`);
      continue;
    }
    if (s.listed === null) continue;
    for (const cid of s.listed) if (!s.chapters.has(cid)) error(metaPath, `lists chapter ${cid}, which has no file`);
    for (const cid of s.chapters) if (!s.listed.includes(cid)) warn(`studies/${sid}/${cid}.pgn`, "not in study.json's chapter list: it is shown after the listed ones");
  }

  for (const m of minedChapters) {
    const s = studies.get(m.sid);
    if (!s) warn(m.path, `study ${m.sid} isn't in the repo: its puzzles are never dealt`);
    else for (const cid of m.cids) if (!s.chapters.has(cid)) warn(m.path, `chapter ${cid} isn't in study ${m.sid}: its puzzles are never dealt`);
  }

  for (const r of replyStudies) if (!studies.has(r.sid)) warn(r.path, `study ${r.sid} isn't in the repo: its shares are never read`);

  for (const w of whyChapters) if (!studies.get(w.sid)?.chapters.has(w.cid)) warn(w.path, `chapter ${w.cid} isn't in study ${w.sid}: its reasons are never shown`);

  for (const o of lessonOrders) {
    for (const id of o.ids) if (!files.has(`lessons/${o.sid}/${id}.json`)) error(o.path, `names the lesson ${id}, which isn't in the repo`);
  }
  for (const l of lessonChapters) {
    const s = studies.get(l.sid);
    if (!s) warn(l.path, `study ${l.sid} isn't in the repo: the lesson is never shown`);
    else if (!s.chapters.has(l.cid)) warn(l.path, `chapter ${l.cid} isn't in study ${l.sid}: the lesson shows on the study's list, not by its chapter`);
    // An idea lesson's cards (§5.311): a chapter of a deck the repo holds; one that is gone links the lesson to nothing.
    for (const c of l.cards) if (!studies.get(c.sid)?.chapters.has(c.cid)) warn(l.path, `idea card ${c.sid}/${c.cid} isn't in the repo: the lesson is offered on no card for it`);
  }

  for (const [dev, list] of progressByDevice) {
    if (!deviceFiles.has(dev)) warn(`devices/${dev}.json`, `missing for a device that has progress files`);
    const seen = new Map<number, { raw: string; path: string }>();
    for (const { path, lines } of list) {
      for (const line of lines) {
        const before = seen.get(line.n);
        if (before && before.raw !== line.raw) warn(path, `n ${line.n} also appears, different, in ${before.path}`);
        else if (!before) seen.set(line.n, { raw: line.raw, path });
      }
      const day = classifyPath(path);
      if (day.kind === 'progress-day' && monthsCompacted.get(dev)?.has(day.day.slice(0, 7))) {
        warn(path, 'a day file left beside its compacted month');
      }
    }
  }
  return { errors, warnings };
}
