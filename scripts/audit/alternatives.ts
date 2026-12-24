// The owner's alternative lines (PLAN.md §5.255): a line he keeps only as an option, marked by a comment that starts
// "[ALTERNATIVE]" at its first move (a variation 4... Nf6 { [ALTERNATIVE] … } beside the main 4... e5). Not drilled: the
// audit's commands that read what is drilled (inventory, difficulty, judge, ends, siblings, moves) read the study without
// them, so their replies are no gaps, a reply answered only there is not covered elsewhere, no reach flows through them, and
// their moves are neither judged nor screened; each command names them in its head. The alternative a command's --line lies
// in is the one exception: asked for by name, it is read as drilled, and the head says so. Kept so an old file still works:
// since PLAN.md §5.283/§5.284 an alternative is a second move of ours at a node with no mark, a choice in the app, and every
// branch of a choice is drilled (studychoices.ts); the data repo holds no "[ALTERNATIVE]" mark now. Pure.
import type { Chapter, MoveNode, RootNode } from '../../src/core/study/model.ts';
import { chapterName, lineOf, visits } from './study.ts';

/** A comment that marks its move as the first of an alternative line. */
export const isAlternativeMark = (text: string): boolean => /^\s*\[ALTERNATIVE\]/i.test(text);

/** Whether a move is marked as an alternative's first move (a comment after it, or before a variation's first move). */
export const isAlternative = (n: Pick<MoveNode, 'comments' | 'startingComments'>): boolean => n.comments.some(isAlternativeMark) || n.startingComments.some(isAlternativeMark);

export interface AlternativeLine {
  chapter: string;
  /** The chapter's id. */
  cid: string;
  /** The moves from the chapter's start, to and with the marked move. */
  path: string[];
  /** In full from move 1. */
  line: string;
  /** The marked move is ours (most are: another move of ours he keeps as an option). */
  ours: boolean;
}

const isBelow = (path: readonly string[], prefix: readonly string[]) => prefix.length <= path.length && prefix.every((s, i) => path[i] === s);

/** The alternatives of a chapter: each marked move that is not itself below another marked one. */
export function alternativeLines(chapter: Chapter): AlternativeLine[] {
  const out: AlternativeLine[] = [];
  for (const v of visits(chapter)) {
    if (!isAlternative(v.node) || out.some((a) => isBelow(v.path, a.path))) continue;
    out.push({ chapter: chapterName(chapter), cid: chapter.id, path: v.path, line: lineOf(chapter, v.path), ours: v.ours });
  }
  return out;
}

/** A copy of the chapter with the moves at `paths` and everything below them taken out. */
function without(chapter: Chapter, paths: readonly (readonly string[])[]): Chapter {
  const cut = new Set(paths.map((p) => p.join(' ')));
  const copy = <N extends RootNode | MoveNode>(n: N, path: readonly string[]): N => ({
    ...n,
    children: n.children.filter((c) => !cut.has([...path, c.san].join(' '))).map((c) => copy(c, [...path, c.san])),
  });
  return { ...chapter, root: copy(chapter.root, []) };
}

export interface Alternatives {
  /** The study as these commands read it: every alternative taken out but `kept`. */
  chapters: Chapter[];
  /** The alternatives taken out, by chapter in the study's order. */
  left: AlternativeLine[];
  /** The alternative `--line` lies in (at or below its first move), read as drilled. */
  kept?: AlternativeLine;
}

/**
 * The study without the owner's alternatives. `at`: the chapter and line a command is asked about; an alternative that line
 * lies in is kept (asked for by name, read as drilled). A chapter with none is returned as it is (the same object).
 */
export function dropAlternatives(chapters: readonly Chapter[], at?: { cid: string; prefix: readonly string[] }): Alternatives {
  const left: AlternativeLine[] = [];
  let kept: AlternativeLine | undefined;
  const out = chapters.map((c) => {
    const lines = alternativeLines(c);
    const keep = at && c.id === at.cid ? lines.find((a) => isBelow(at.prefix, a.path)) : undefined;
    if (keep) kept = keep;
    const gone = lines.filter((a) => a !== keep);
    left.push(...gone);
    return gone.length ? without(c, gone.map((a) => a.path)) : c;
  });
  return { chapters: out, left, ...(kept ? { kept } : {}) };
}

/**
 * The head line: how many alternatives were read as not drilled and which, those of the chapter at or below the line asked
 * about named in full, the rest of the study counted; and the one read as drilled because --line lies in it. Empty when the
 * study has none.
 */
export function alternativesText(a: Alternatives, chapter: Chapter, prefix: readonly string[]): string {
  if (!a.left.length && !a.kept) return '';
  const here = a.left.filter((x) => x.cid === chapter.id && (isBelow(x.path, prefix) || isBelow(prefix, x.path)));
  const elsewhere = a.left.length - here.length;
  const words: string[] = [];
  if (a.left.length) {
    words.push(
      `ALTERNATIVES (PLAN.md §5.255): ${a.left.length} line(s) of his marked "[ALTERNATIVE]" at their first move read as not drilled, as his options (the older mark; §5.283's alternatives, a second move of ours with no mark, are walked and judged as the main move is): no reply there is a gap or a reply to judge, a reply answered only there is not covered elsewhere, no reach flows through them, and no move of them is screened.${here.length ? ` Here: ${here.map((x) => `${x.line}${x.ours ? '' : " (the opponent's move)"}`).join('; ')}.` : ' None at or below this line.'}${elsewhere ? ` ${elsewhere} more elsewhere in the study.` : ''}`,
    );
  }
  if (a.kept) words.push(`ALTERNATIVE READ AS DRILLED: the line asked about lies in his alternative ${a.kept.line} (${a.kept.chapter}), so that one is read as drilled for this run.`);
  return words.join('\n');
}
