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

/**
 * Every whole path in a line a command prints, made as `shownPath` makes one (PLAN.md §5.243): the working directory's own
 * prefix dropped, the home folder as `~`, a user name left in a path replaced. Batches keep what the commands print (a
 * scratch clone's first line, Practical's `Cache:` and `Report:`, an echoed command, `wrote …`), and the data repo must hold
 * no path of the owner's machine. Read in each form Git Bash and Windows write them: `C:\Users\x`, `C:/Users/x`, `/c/Users/x`.
 */
export function scrubPaths(text: string, cwd = process.cwd(), home = homedir(), user = userName()): string {
  const forms = (p: string): string[] => {
    if (!p) return [];
    const out = new Set<string>([p, p.replace(/\\/g, '/')]);
    const drive = /^([A-Za-z]):[\\/](.*)$/.exec(p);
    if (drive) out.add(`/${drive[1]!.toLowerCase()}/${drive[2]!.replace(/\\/g, '/')}`);
    const msys = /^\/([a-z])\/(.*)$/.exec(p);
    if (msys) {
      out.add(`${msys[1]!.toUpperCase()}:/${msys[2]}`);
      out.add(`${msys[1]!.toUpperCase()}:\\${msys[2]!.replace(/\//g, '\\')}`);
    }
    return [...out].map((x) => x.replace(/[\\/]+$/, '')).filter((x) => x.length > 1).sort((a, b) => b.length - a.length);
  };
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let out = text;
  // The working directory first (the longer path), then the home folder; each only where a path segment ends.
  for (const c of forms(cwd)) out = out.replace(new RegExp(`${esc(c)}(?:[\\\\/]|(?=[\\s'"\`,;:)\\]]|$))`, 'g'), (m) => (/[\\/]$/.test(m) ? '' : '.'));
  // A folder beside the working directory (the data repo beside repworks): `../name`.
  const parent = cwd.replace(/[\\/]+$/, '').replace(/[\\/][^\\/]*$/, '');
  if (parent.replace(/^[A-Za-z]:/, '').replace(/^\/[a-z]$/, '').length > 1) for (const p of forms(parent)) out = out.replace(new RegExp(`${esc(p)}[\\\\/](?=[^\\s'"\`,;:)\\]\\\\/])`, 'g'), '../');
  for (const h of forms(home)) out = out.replace(new RegExp(`${esc(h)}(?=[\\\\/\\s'"\`,;:)\\]]|$)`, 'g'), '~');
  if (user.length >= 3) out = out.replace(/(?:[A-Za-z]:)?[\\/~][^\s'"`,;)]*/g, (p) => p.split(user).join('<user>'));
  return out;
}

/**
 * A flag's value with a `~` the shell left (quoted: `--ort-node "~/ort"`) made the home folder: at the value's start, and
 * after a comma, a line break or an `=` (a list, a flag given several times, `Name=<checkout>`), where `~` stands alone or
 * before a `/` or `\`. The batch h4-deep-2026-12-16 passed `"~/ort"` to grow, which handed practical.ts a folder named `~`.
 */
export function homeFlag(value: string, home = homedir()): string {
  return value.replace(/(^|[,=\n])~(?=[\\/]|$|[,\n])/g, (_, before: string) => `${before}${home}`);
}
