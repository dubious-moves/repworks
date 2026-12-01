// Paths in what a command prints (PLAN.md §5.242): a batch keeps the output of `round` and `judge --check` in the data repo,
// which must never hold a path of the owner's machine or his user name. A path is shown relative to the working
// directory where it lies under it, else with the home folder as `~`; a user name left in it is replaced. Pure but for
// the defaults, which are the process's.
import { homedir, userInfo } from 'node:os';
import { isAbsolute, relative, resolve, sep } from 'node:path';

const userName = (): string => {
  try {
    return userInfo().username;
  } catch {
    return '';
  }
};

export function shownPath(p: string, cwd = process.cwd(), home = homedir(), user = userName()): string {
  const abs = resolve(cwd, p);
  const r = relative(cwd, abs);
  if (r === '') return '.';
  if (!r.startsWith('..') && !isAbsolute(r)) return r;
  let out = abs;
  if (home && (abs === home || abs.startsWith(home.endsWith(sep) ? home : home + sep))) out = `~${abs.slice(home.replace(/[\\/]+$/, '').length)}`;
  // A user name of three letters or more that is still in it (a path outside the home folder that names him).
  if (user.length >= 3) out = out.split(user).join('<user>');
  return out;
}

/** A file's path as another file in `dir` names it (relative where it can be, so a kept file names no machine), and back. */
export const pathFrom = (dir: string, file: string): string => {
  const r = relative(resolve(dir), resolve(file));
  return r && !isAbsolute(r) ? r.split(sep).join('/') : resolve(file);
};
