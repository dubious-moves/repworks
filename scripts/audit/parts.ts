// Where a long command's time goes, part by part (PLAN.md §5.233): a progress line at most a minute
// apart while a part runs (done of total, what the caches answered, what was asked), and at the end
// a table of the parts with their wall time, answers from the cache and answers asked. `audit.ts
// moves` prints it, writes it into its work folder (moves-parts.txt), and appends each part's begin
// and end to moves-steps.log in steps.log's own format, so a batch's step log can carry them.
//
// The counts are what this run did: an answer read from a cache folder counts as from the cache,
// one sent for counts as asked, so a command restarted after a fault says how much the caches carried.
import { PositionMap } from './inventory.ts';

export interface Part {
  name: string;
  /** Wall time in ms. */
  ms: number;
  /** Answers read from a cache (folders, a report resumed), and answers asked (searched, sent for). */
  cache: number;
  asked: number;
  /** What the counts are of, and anything else to say. */
  note: string;
}

const clock = (ms: number) => {
  const s = Math.round(ms / 1000);
  return s >= 3600 ? `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')} min` : s >= 60 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s` : `${s} s`;
};

/** The parts as a table: one row each, then the whole. */
export function partsText(parts: readonly Part[], title = 'Where the time went'): string {
  const w = Math.max(12, ...parts.map((p) => p.name.length));
  const out = [`${title}:`, `  ${'part'.padEnd(w)}  ${'wall'.padStart(12)}  ${'from cache'.padStart(10)}  ${'asked'.padStart(8)}  what`];
  for (const p of parts) out.push(`  ${p.name.padEnd(w)}  ${clock(p.ms).padStart(12)}  ${String(p.cache).padStart(10)}  ${String(p.asked).padStart(8)}  ${p.note}`);
  const total = parts.reduce((a, p) => a + p.ms, 0);
  out.push(`  ${'all parts'.padEnd(w)}  ${clock(total).padStart(12)}`);
  return out.join('\n');
}

/** Parts of several runs of one command added up by name (a run that stopped, and the run that resumed it), in the order first met. */
export function sumParts(runs: readonly (readonly Part[])[]): Part[] {
  const out = new Map<string, Part>();
  for (const parts of runs) for (const p of parts) {
    const had = out.get(p.name);
    out.set(p.name, had ? { ...had, ms: had.ms + p.ms, cache: had.cache + p.cache, asked: had.asked + p.asked, note: had.note || p.note } : { ...p });
  }
  return [...out.values()];
}

/** A part's lines for steps.log (steps.ts): `<ISO> begin <name>` and `<ISO> end <name> <note>`. */
export function partSteps(prefix: string, p: Part, end: number): string {
  const name = `${prefix}/${p.name.replace(/\s+/g, '-')}`;
  return `${new Date(end - p.ms).toISOString()} begin ${name}\n${new Date(end).toISOString()} end ${name} ${p.cache} from cache, ${p.asked} asked: ${p.note}\n`;
}

/**
 * A progress line every `everyMs` (a minute) while a part runs: `line()` says where it stands. The
 * timer does not keep the process alive; `stop()` ends it.
 */
export function ticking(line: () => string, write: (s: string) => void, everyMs = 60_000): { stop(): void } {
  const t = setInterval(() => write(line()), everyMs);
  t.unref();
  return { stop: () => clearInterval(t) };
}

/**
 * The answers for a list of positions, asked side by side (the clients keep to their own limits), by position whatever FEN
 * names it (§5.236). A progress line every 50 answers, and one every `everyMs` (a minute) while they come slowly
 * (§5.233): done of total and, with `counts`, how many came from the cache and how many were asked (§5.255).
 */
export async function fetchAll<T>(
  fens: readonly string[],
  ask: (fen: string) => Promise<T | undefined>,
  what: string,
  write: (s: string) => void,
  o: { counts?: () => { cache: number; asked: number }; everyMs?: number } = {},
): Promise<PositionMap<T>> {
  const out = new PositionMap<T>();
  let done = 0;
  const where = () => `  ${what}: ${done} of ${fens.length}${o.counts ? ` (${o.counts().cache} from the cache, ${o.counts().asked} asked)` : ''}`;
  const tick = ticking(where, write, o.everyMs);
  try {
    await Promise.all(
      fens.map(async (fen) => {
        const v = await ask(fen);
        if (v !== undefined) out.set(fen, v);
        if (++done % 50 === 0) write(where());
      }),
    );
  } finally {
    tick.stop();
  }
  return out;
}
