// The kept Practical reports a screen may take positions from (PLAN.md §5.266; §5.305: the folder of the run's --dir too).
import { existsSync, readdirSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';

/**
 * The d<depth> screen's kept reports under a study's batch folders (§5.266): every `p<depth>-screen_out.json` (or `.json.gz`)
 * with its inputs beside it, newest folder first; none under `exclude` (this run's own folders: those resume as before).
 */
export function keptScreens(root: string, depth: number, exclude: readonly string[], name = new RegExp(`^p${depth}-screen_out\\.json(\\.gz)?$`)): string[] {
  if (!existsSync(root)) return [];
  const away = exclude.map((d) => resolve(d));
  const out: string[] = [];
  const walk = (d: string) => {
    if (away.some((x) => resolve(d) === x || resolve(d).startsWith(`${x}${sep}`))) return;
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) walk(join(d, e.name));
      else if (name.test(e.name)) out.push(join(d, e.name));
    }
  };
  walk(root);
  return out.sort().reverse();
}

/**
 * `keptScreens` over the study's batch folders and the folder that holds this run's --dir (the batch trial-ne2-2026-12-20:
 * `moves --since` ran on a scratch, whose batch folders lack the batch's own untracked work, and a second run took none of the
 * 98 positions the first had answered in since/ 35 minutes before): the batch's own earlier runs are read, each position
 * taken where it is the same (practical.ts reusedRow, by position). `exclude`'s last entry is the run's --dir.
 */
export function keptScreensAround(root: string, depth: number, exclude: readonly string[]): string[] {
  const top = exclude.at(-1)!;
  const here = dirname(resolve(top));
  const inRoot = resolve(here) === resolve(root) || resolve(here).startsWith(`${resolve(root)}${sep}`);
  // Only a batch folder (`…/batches/<batch>/`): a --dir elsewhere (a temporary folder) has no parent worth walking.
  const batch = basename(dirname(here)) === 'batches';
  const extra = !inRoot && batch && existsSync(here) ? keptScreens(here, depth, exclude) : [];
  return [...new Set([...extra, ...keptScreens(root, depth, exclude)])];
}

