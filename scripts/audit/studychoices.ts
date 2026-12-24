// The app's choices (PLAN.md §5.283) as the audit reads them (§5.284): two moves of ours or more at one node of a chapter's
// tree are one choice, the first variation the main move and the others its alternatives, every branch judged by the same rules (an
// alternative's lines are not scheduled for drilling, §5.293). What a choice
// is comes from src/core/repertoire/choices.ts alone (the app's index of the chapters and `choiceGroups`), never a second
// definition here. Two moves of ours at one position that are not a choice (two chapters, or two move orders of one chapter,
// each playing its own move there, D3) stay what `check`'s "one move a position" counts. Pure.
import { positionKeyOf, type PositionKey } from '../../src/core/chess/positionKey.ts';
import { choiceGroups, choiceId, type ChoiceGroup } from '../../src/core/repertoire/choices.ts';
import { combineIndex, indexChapter, type ChapterIndexing } from '../../src/core/repertoire/index.ts';
import type { Chapter } from '../../src/core/study/model.ts';
import { chapterName, lineOf, visits, type TreeNode } from './study.ts';

/** The sid the audit's own index of a study's chapters is made with: choices are by chapter, so any one does. */
const SID = 'audit';

export interface StudyChoice {
  cid: string;
  chapter: string;
  /** The moves before the choice, from the chapter's start. */
  path: string[];
  /** The moves before the choice from move 1 ("" at the start). */
  line: string;
  /** The first variation. */
  main: string;
  /** The other moves of ours there, in tree order. */
  alternatives: string[];
}

const groupsMemo = new WeakMap<readonly Chapter[], Map<string, ChoiceGroup>>();

/** The app's choices of these chapters (`choiceGroups` over their index), by `choiceId`. */
function groupsOf(chapters: readonly Chapter[]): Map<string, ChoiceGroup> {
  const had = groupsMemo.get(chapters);
  if (had) return had;
  const parts: ChapterIndexing[] = chapters.map((c) => indexChapter(SID, c));
  const made = choiceGroups(combineIndex(parts));
  groupsMemo.set(chapters, made);
  return made;
}

/** Every choice of the chapters, in the study's order and each chapter's tree order. */
export function studyChoices(chapters: readonly Chapter[]): StudyChoice[] {
  const groups = groupsOf(chapters);
  const out: StudyChoice[] = [];
  for (const c of chapters) {
    const seen = new Set<string>();
    for (const v of visits(c)) {
      if (!v.ours) continue;
      const path = v.path.slice(0, -1);
      const id = choiceId(SID, c.id, path);
      if (seen.has(id)) continue;
      seen.add(id);
      const g = groups.get(id);
      if (!g) continue;
      out.push({ cid: c.id, chapter: chapterName(c), path: [...path], line: lineOf(c, path), main: g.sans[0]!, alternatives: g.sans.slice(1) });
    }
  }
  return out;
}

/** Whether the chapter's node after `path` is a choice (§5.283). */
export function isChoiceNode(chapters: readonly Chapter[], cid: string, path: readonly string[]): boolean {
  return groupsOf(chapters).has(choiceId(SID, cid, path));
}

export interface TwoMovesNotChoice {
  /** Positions where it is our move and the study plays one. */
  positions: number;
  /** Positions met with two moves of ours or more that no one choice holds: each with a line that reaches it. */
  two: { line: string; chapter: string; moves: string[] }[];
  /** Their keys, for `moves`' TWO trigger. */
  keys: Set<PositionKey>;
}

/**
 * One position, one move of ours, a choice apart (§5.284): over every chapter and move order, a position whose moves of
 * ours are more than one and not all the branches of one choice at it. A choice's own branches are one move in the app's
 * sense; a choice met again by another order (a chapter or move order playing one of its branches there) is the same choice.
 */
export function twoMovesNotChoice(chapters: readonly Chapter[]): TwoMovesNotChoice {
  const groups = groupsOf(chapters);
  const seen = new Map<PositionKey, { line: string; chapter: string; moves: Set<string>; choices: string[][] }>();
  for (const chapter of chapters) {
    const nodes = new Set<string>();
    for (const v of visits(chapter)) {
      if (!v.ours) continue;
      const key = positionKeyOf(v.before);
      const at = seen.get(key) ?? { line: lineOf(chapter, v.path.slice(0, -1)), chapter: chapterName(chapter), moves: new Set<string>(), choices: [] };
      at.moves.add(v.node.san);
      const path = v.path.slice(0, -1);
      const id = choiceId(SID, chapter.id, path);
      if (!nodes.has(id)) {
        nodes.add(id);
        const g = groups.get(id);
        if (g) at.choices.push(g.sans);
      }
      seen.set(key, at);
    }
  }
  const two: TwoMovesNotChoice['two'] = [];
  const keys = new Set<PositionKey>();
  for (const [key, s] of seen) {
    if (s.moves.size < 2) continue;
    if (s.choices.some((sans) => [...s.moves].every((m) => sans.includes(m)))) continue;
    two.push({ line: s.line, chapter: s.chapter, moves: [...s.moves] });
    keys.add(key);
  }
  return { positions: seen.size, two, keys };
}

/**
 * The branches of the choices in `before` that `after` lost while their position stayed (§5.284: a batch never removes an
 * alternative or merges it into a comment). A choice whose node went with the line above it (a reply cut into a clickable
 * line) is not counted: the line went whole.
 */
export function lostBranches(before: readonly Chapter[], after: readonly Chapter[]): { chapter: string; line: string; move: string; main: boolean }[] {
  const out: { chapter: string; line: string; move: string; main: boolean }[] = [];
  const nodeOf = (c: Chapter, path: readonly string[]): TreeNode | undefined => {
    let n: TreeNode | undefined = c.root;
    for (const san of path) n = n?.children.find((x) => x.san === san);
    return n;
  };
  for (const ch of studyChoices(before)) {
    const now = after.find((c) => c.id === ch.cid);
    const node = now && nodeOf(now, ch.path);
    if (!node) continue;
    for (const [i, san] of [ch.main, ...ch.alternatives].entries()) if (!node.children.some((x) => x.san === san)) out.push({ chapter: ch.chapter, line: ch.line, move: san, main: i === 0 });
  }
  return out;
}
