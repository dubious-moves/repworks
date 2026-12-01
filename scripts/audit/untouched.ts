// The owner's work in progress (PLAN.md §5.243): lines from move 1 in audit.json's `untouched`, at or below which no
// command of the audit judges. His words of 2026-12-01 put his branch at 6... O-O (1. Nc3 d5 2. d4 e6 3. Bf4 Bb4 4. e3
// Bxc3+ 5. bxc3 Nf6 6. Bd3 O-O) out of every batch until he has compared 7. Nf3 and 7. h4 himself. Pure.
import type { Chapter } from '../../src/core/study/model.ts';
import { nodeAtSans, sansOf } from './study.ts';

/** The untouched lines as a chapter spells them (canonical SANs), the lines the chapter lacks left out. */
export function untouchedPaths(chapter: Chapter, lines: readonly string[] = []): { line: string; path: string[] }[] {
  return lines.flatMap((line) => {
    const at = nodeAtSans(chapter, sansOf(line));
    return at ? [{ line, path: at.path }] : [];
  });
}

/** The untouched line `path` is at or below, if any. */
export function untouchedAt(paths: readonly { line: string; path: readonly string[] }[], path: readonly string[]): string | undefined {
  return paths.find((u) => u.path.length <= path.length && u.path.every((s, i) => path[i] === s))?.line;
}
