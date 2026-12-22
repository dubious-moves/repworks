// Whose a move of a chapter is, read from a data repo checkout (PLAN.md §5.236, §5.239, §5.309; a module of its own since
// §5.310, so that chapter-diff.ts --net reads it as `moves`, `cost` and `judge` do): his original file's moves, his decisions
// (corrections.md, audit.json's exceptions), else the commit that brought the move into the chapter, followed through
// audit.json's `copied` where a session's commit copied it from another chapter.
//
// The history is read once, newest first, and only as far back as a question needs: `git cat-file --batch` gives many
// versions of the chapter in one process, and one walk over a version settles every move of the chapter at once
// (`runsOf`). Before, each version was a git process of its own and each move walked every version by itself: `audit.ts
// cost` took about 25 seconds a line on the owner's PC (the batch simplify-bb4-2026-12-22, fault 6).
import { parseGames, parseChapterFile } from '../../src/core/pgn/parse.ts';
import { chapterPath } from '../../src/core/data/layout.ts';
import { header, type Chapter, type MoveNode } from '../../src/core/study/model.ts';
import { git, gitBlobs, openSide, readStudy, revParse, tryGit, worktree, type Side, type StudyAt } from '../data-repo.ts';
import { copyRef, sourcePath } from './copied.ts';
import type { Whose } from './clickables.ts';
import { moveKey, ownerMoves } from './cost.ts';
import { moveWho, moveWriter, namedIn, type MoveFlag } from './moves.ts';
import type { CommitInfo } from './ops.ts';
import { auditStatePath, parseAuditState, type AuditState } from './state.ts';
import { chapterName, lineOf, nodeAtSans, sansOf, sideOf, type TreeNode } from './study.ts';

export interface Opened {
  side: Side;
  study: StudyAt;
  sid: string;
}

/** What a command gives this module: where its words go, and how it stops. */
export interface WhoseEnv {
  note(text: string): void;
  stop(message: string): never;
}

/** The notes are read as they are checked out, whatever commit the study is read at: they are the session's own, and the newest are the ones that hold. */
export const notesOf = (o: Pick<Opened, 'side'>) => worktree(o.side.dir);

/** A chapter lines were copied from (audit.json's `copied`), opened at the commit the record names. */
export interface CopySource {
  o: Opened;
  chapter: Chapter;
  state?: AuditState;
  words: string;
  /** The path a move here has there; undefined where the record does not cover it or the source has no such move. */
  path(path: readonly string[]): string[] | undefined;
  /** Whether a commit here can have made this copy: one the source's commit is an ancestor of (or none yet: the working tree). */
  covers(commit: string | undefined): boolean;
}

export type MoveBy = Whose & { commit?: string };

const bare = (s: string) => s.replace(/[+#!?]/g, '');

/** How many versions the first git process reads, and the most one reads: twice as many each time. */
const FIRST_CHUNK = 8;
const MOST_CHUNK = 64;
/** Parsed versions kept in memory (a big chapter's history is hundreds of versions). */
const KEPT_VERSIONS = 120;

/** One chapter at each commit of a list (newest first): read many at a time, parsed as asked, the latest asked kept. */
export function versionsOf(dir: string, sid: string, cid: string, hashes: readonly string[]): (hash: string) => Chapter | undefined {
  const path = chapterPath(sid, cid);
  const index = new Map(hashes.map((h, i) => [h, i] as const));
  const texts = new Map<string, string | undefined>();
  const parsed = new Map<string, Chapter | undefined>();
  let chunk = FIRST_CHUNK;
  const load = (hash: string) => {
    const from = index.get(hash);
    const want = from === undefined ? [hash] : hashes.slice(from, from + chunk).filter((h) => !texts.has(h));
    if (from !== undefined) chunk = Math.min(MOST_CHUNK, 2 * chunk);
    let got: (string | undefined)[] = [];
    try {
      got = gitBlobs(dir, want.map((h) => `${h}:${path}`));
    } catch {
      // Not readable: as no version there.
    }
    want.forEach((h, i) => texts.set(h, got[i]));
  };
  return (hash) => {
    if (parsed.has(hash)) {
      const was = parsed.get(hash);
      parsed.delete(hash);
      parsed.set(hash, was);
      return was;
    }
    if (!texts.has(hash)) load(hash);
    const text = texts.get(hash);
    const made = text === undefined ? undefined : parseChapterFile(text, cid);
    const chapter = made?.ok ? made.chapter : undefined;
    parsed.set(hash, chapter);
    if (parsed.size > KEPT_VERSIONS) parsed.delete(parsed.keys().next().value!);
    return chapter;
  };
}

/** The newest run of versions that hold a move: how many there are (0: the newest does not hold it), and whether every version does. */
export interface Run {
  held: number;
  whole: boolean;
}

/**
 * For each move of a chapter, the newest run of its versions that hold it: `count` versions, `at(0)` the newest. One walk
 * over a version answers for every move still held, and a version is read only when a move asked about is held by all the
 * newer ones. Undefined for a path that is no move of the chapter.
 */
export function runsOf(chapter: Chapter, count: number, at: (i: number) => Chapter | undefined): (path: readonly string[]) => Run | undefined {
  const found = new Map<MoveNode, Run>();
  let next = 0;
  const lost = (node: MoveNode, held: number): void => {
    if (found.has(node)) return;
    found.set(node, { held, whole: false });
    for (const c of node.children) lost(c, held);
  };
  const walk = (now: TreeNode, was: TreeNode | undefined, path: string[], version: Chapter | undefined): void => {
    for (const child of now.children) {
      if (found.has(child)) continue;
      const here = [...path, child.san];
      // The same move written the same way, else (a "+" left out, a move written longer) by the position.
      const there: TreeNode | undefined = was?.children.find((c) => bare(c.san) === bare(child.san)) ?? (version ? nodeAtSans(version, here)?.node : undefined);
      if (!there) lost(child, next);
      else walk(child, there, here, version);
    }
  };
  return (path) => {
    const node = path.length ? (nodeAtSans(chapter, path)?.node as MoveNode | undefined) : undefined;
    if (!node) return undefined;
    while (!found.has(node) && next < count) {
      const version = at(next);
      // Another start position (a FEN changed since): the moves are matched by the positions alone.
      const same = version !== undefined && header(version, 'FEN') === header(chapter, 'FEN');
      walk(chapter.root, same ? version.root : undefined, [], version);
      next++;
    }
    return found.get(node) ?? { held: count, whole: true };
  };
}

/** The study's commits in a range, newest first, each with its files; throws where git does not know the range. */
export function studyCommits(dir: string, range: string, sid: string): CommitInfo[] {
  return git(dir, 'log', '--format=%x01%H%x00%s%x00%b%x00%an%x00', '--name-only', range, '--', `studies/${sid}/`)
    .split('\x01')
    .filter(Boolean)
    .map((rec) => {
      const [hash, subject, body, author, files] = rec.split('\x00');
      return { hash: hash!.trim(), subject: subject ?? '', body: body ?? '', author: (author ?? '').trim(), files: (files ?? '').split('\n').map((f) => f.trim()).filter(Boolean) };
    });
}

export interface WhoseReader {
  commitsOf(dir: string, range: string, sid: string): CommitInfo[];
  /** The commits that touched a chapter's file, newest first. */
  historyOf(o: Opened, chapter: Pick<Chapter, 'id'>): CommitInfo[];
  /** The chapter at a commit. */
  chapterAtOf(o: Opened, chapter: Pick<Chapter, 'id'>): (hash: string) => Chapter | undefined;
  maybeState(o: Opened): AuditState | undefined;
  ownerFiles(o: Opened, state: AuditState): { cid: string; file: string; chapter: Chapter; missingMoves: number; missingComments: number }[];
  copyChapterAt(o: Opened, from: string): { o: Opened; chapter: Chapter } | undefined;
  copySourcesOf(o: Opened, state: AuditState | undefined, chapter: Chapter, depth?: number): CopySource[];
  moveWriterOf(o: Opened, chapter: Chapter): (path: readonly string[]) => MoveBy;
  whoseMoveOf(o: Opened, state: AuditState | undefined, chapter: Chapter, depth?: number): { of(path: readonly string[]): Pick<MoveFlag, 'his' | 'writer'>; owned: boolean };
}

export function whoseReader(env: WhoseEnv): WhoseReader {
  const commitsOf = (dir: string, range: string, sid: string): CommitInfo[] => {
    try {
      return studyCommits(dir, range, sid);
    } catch (e) {
      return env.stop(`git log ${range} failed: ${e instanceof Error ? e.message.split('\n')[0] : String(e)}`);
    }
  };
  const historyOf = (o: Opened, chapter: Pick<Chapter, 'id'>) => commitsOf(o.side.dir, o.side.rev ?? 'HEAD', o.sid).filter((h) => h.files.includes(chapterPath(o.sid, chapter.id)));

  // One reader of a chapter's versions for the whole command, so two questions about one chapter read it once.
  const readers = new Map<string, (hash: string) => Chapter | undefined>();
  const versionsFor = (o: Opened, cid: string, hashes: readonly string[]) => {
    const key = `${o.side.dir}|${o.side.rev ?? ''}|${o.sid}/${cid}|${hashes[0] ?? ''}`;
    let got = readers.get(key);
    if (!got) readers.set(key, (got = versionsOf(o.side.dir, o.sid, cid, hashes)));
    return got;
  };
  const chapterAtOf = (o: Opened, chapter: Pick<Chapter, 'id'>) => {
    let at: ((hash: string) => Chapter | undefined) | undefined;
    return (hash: string) => (at ??= versionsFor(o, chapter.id, historyOf(o, chapter).map((h) => h.hash)))(hash);
  };

  const maybeState = (o: Opened): AuditState | undefined => {
    const text = notesOf(o).read(auditStatePath(o.sid));
    if (text === undefined) return undefined;
    const parsed = parseAuditState(text);
    if (!parsed.ok) return env.stop(`${auditStatePath(o.sid)} can't be read:\n  ${parsed.errors.join('\n  ')}`);
    if (parsed.state.study !== o.sid) return env.stop(`${auditStatePath(o.sid)} is for study ${parsed.state.study}`);
    return parsed.state;
  };

  const ownerFiles: WhoseReader['ownerFiles'] = (o, state) => {
    const out = [];
    for (const [cid, c] of Object.entries(state.chapters)) {
      for (const f of c.owner ?? []) {
        const text = notesOf(o).read(`notes/${o.sid}/${f.file}`);
        if (text === undefined) return env.stop(`notes/${o.sid}/${f.file} (the owner's file for chapter ${cid}) is missing`);
        let k = 0;
        const games = parseGames(text, () => `owner${k++}`);
        if (games.length !== 1 || !games[0]!.ok) return env.stop(`notes/${o.sid}/${f.file} must hold one game that can be read`);
        out.push({ cid, file: f.file, chapter: games[0]!.chapter, missingMoves: f.missingMoves, missingComments: f.missingComments });
      }
    }
    return out;
  };

  const copyChapters = new Map<string, { o: Opened; chapter: Chapter } | undefined>();
  /** The chapter a `<study id>/<chapter id>@<commit>` names, read at that commit; undefined (said once) where it cannot be. */
  const copyChapterAt: WhoseReader['copyChapterAt'] = (o, from) => {
    const key = `${o.side.dir}|${from}`;
    if (copyChapters.has(key)) return copyChapters.get(key);
    const ref = copyRef(from, o.sid);
    let made: { o: Opened; chapter: Chapter } | undefined;
    if (ref?.rev && revParse(o.side.dir, ref.rev)) {
      try {
        const side = openSide(`${o.side.dir}@${ref.rev}`)!;
        const study = readStudy(side.tree, side.where, ref.sid);
        const chapter = study.chapters.find((c) => c.id === ref.cid);
        if (chapter) made = { o: { side, study, sid: ref.sid }, chapter };
      } catch {
        made = undefined;
      }
    }
    if (!made) env.note(`copied: ${from} cannot be read in this checkout (a shallow history? git fetch --depth=20000 origin main): what was copied from it reads as the session's that copied it`);
    copyChapters.set(key, made);
    return made;
  };

  /** The chapters `chapter` was copied from, by audit.json's `copied`, the newest record first (PLAN.md §5.309). */
  const copySourcesOf: WhoseReader['copySourcesOf'] = (o, state, chapter, depth = 0) => {
    // A chain of copies back and forth ends: each record's commit is older than the copy it explains; eight is past any real one.
    if (depth >= 8) return [];
    return [...(state?.copied ?? [])].reverse().filter((r) => r.into === chapter.id).flatMap((r) => {
      const src = copyChapterAt(o, r.from);
      if (!src) return [];
      const ref = copyRef(r.from, o.sid)!;
      const from = maybeState(src.o);
      const older = new Map<string, boolean>();
      return [{
        ...src,
        ...(from ? { state: from } : {}),
        words: `${src.o.study.meta.name}, "${chapterName(src.chapter)}" (${ref.sid}/${ref.cid}@${ref.rev!.slice(0, 7)})`,
        path: (path: readonly string[]) => {
          const p = sourcePath(r, path);
          return p?.length ? nodeAtSans(src.chapter, p)?.path : undefined;
        },
        covers: (commit: string | undefined) => {
          if (commit === undefined) return true;
          if (!older.has(commit)) older.set(commit, tryGit(o.side.dir, 'merge-base', '--is-ancestor', ref.rev!, commit).ok);
          return older.get(commit)!;
        },
      }];
    });
  };

  const moveWriterOf: WhoseReader['moveWriterOf'] = (o, chapter) => {
    const history = historyOf(o, chapter);
    const at = versionsFor(o, chapter.id, history.map((h) => h.hash));
    let shallow: boolean | undefined;
    const runs = runsOf(chapter, history.length, (i) => at(history[i]!.hash));
    return (path) => {
      shallow ??= tryGit(o.side.dir, 'rev-parse', '--is-shallow-repository').out.trim() === 'true';
      const run = runs(path) ?? { held: 0, whole: false };
      const brought = run.held > 0 ? history[run.held - 1] : undefined;
      // The run in two versions, as moveWriter reads it: the commit that brought the move, then one without it.
      const list = [...(brought ? [{ commit: brought, holds: true }] : []), ...(run.whole || !history.length ? [] : [{ commit: history[Math.min(run.held, history.length - 1)]!, holds: false }])];
      // The commit that brought it (a copy's record is read by it, §5.309).
      return { ...moveWriter(list, shallow, !o.side.rev), ...(brought ? { commit: brought.hash } : {}) };
    };
  };

  /**
   * Whose a move of a chapter's tree is (PLAN.md §5.236, and for every command since §5.239): his
   * original file's moves and its comments' lines (by position and move, whatever the order), his
   * decisions (corrections.md, audit.json's exceptions), else the commit that brought it; a move of no
   * known writer reads as his. `owned`: whether audit.ts names an original file of his for the chapter
   * (without one, the commits alone say it, and the command says so). A move a session's commit copied from another chapter
   * (audit.json's `copied`, PLAN.md §5.309) reads as it does there: by the source study's files and that chapter's commits.
   */
  const whoseMoveOf: WhoseReader['whoseMoveOf'] = (o, state, chapter, depth = 0) => {
    const owners = state ? ownerFiles(o, state).filter((f) => f.cid === chapter.id) : [];
    const corrections = notesOf(o).read(`notes/${o.sid}/corrections.md`) ?? '';
    const mine = ownerMoves(owners.map((f) => f.chapter), sideOf(chapter));
    const exceptions = new Set((state?.exceptions ?? []).map((e) => sansOf(e).slice(0, -1).map(bare).join(' ')));
    const writerOf = moveWriterOf(o, chapter);
    const sources = copySourcesOf(o, state, chapter, depth).map((src) => {
      let who: ReturnType<typeof whoseMoveOf> | undefined;
      return { ...src, of: (path: readonly string[]) => (who ??= whoseMoveOf(src.o, src.state, src.chapter, depth + 1)).of(path) };
    });
    const byCommit = (path: readonly string[]): Pick<MoveFlag, 'his' | 'writer'> => {
      const w = writerOf(path);
      if (w.by === 'session') {
        for (const src of sources) {
          const there = src.covers(w.commit) ? src.path(path) : undefined;
          if (!there) continue;
          const got = src.of(there);
          const from = `; copied here from ${src.words}${w.commit ? ` by a session's commit ${w.commit.slice(0, 7)}` : ''}`;
          return { ...(got.his ? { his: `${got.his}${from}` } : {}), ...(got.writer ? { writer: `${got.writer}${from}` } : {}) };
        }
      }
      return moveWho(w);
    };
    const memo = new Map<string, Pick<MoveFlag, 'his' | 'writer'>>();
    const of = (path: readonly string[]): Pick<MoveFlag, 'his' | 'writer'> => {
      const key = path.join(' ');
      const known = memo.get(key);
      if (known) return known;
      const line = lineOf(chapter, path);
      const at = nodeAtSans(chapter, path.slice(0, -1));
      const inFile = at && mine.get(moveKey(at.pos, path.at(-1)!));
      const who: Pick<MoveFlag, 'his' | 'writer'> = owners.some((f) => nodeAtSans(f.chapter, path))
        ? { his: 'his own move (in his original file)' }
        : inFile
          ? { his: `his own move (${inFile})` }
          : namedIn(corrections, line)
            ? { his: 'named in corrections.md (a decision or correction of his)' }
            : path.length > 0 && exceptions.has(path.map(bare).join(' '))
              ? { his: 'his decision (audit.json exceptions: the replies after it)' }
              : byCommit(path);
      memo.set(key, who);
      return who;
    };
    return { of, owned: owners.length > 0 };
  };

  return { commitsOf, historyOf, chapterAtOf, maybeState, ownerFiles, copyChapterAt, copySourcesOf, moveWriterOf, whoseMoveOf };
}
