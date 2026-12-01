// A batch's step log (PLAN.md §5.231): when each step began and ended, one line each, written by a
// line of shell in the batch's folder (`steps.log`), so its report can say where the time went and
// the coordinator can see what is expensive. `audit.ts steps <folder>` reads it. Pure: the log's
// text in, the steps and their minutes out.
//
// A line is `<ISO time> begin <step>` or `<ISO time> end <step>`; anything after the step's name
// is a note. A free line `<ISO time> note: …` or `<ISO time> fault: …` is the session's word as it
// went, printed after the steps (§5.238). The skill gives the shell that writes it:
//   step() { echo "$(date -u +%FT%TZ) $*" >> "$B/steps.log"; }
//   t() { local n=$1; shift; step begin "$n"; "$@"; local s=$?; step end "$n"; return $s; }

export interface Step {
  name: string;
  begin: number;
  /** Undefined while it runs, or when the run that wrote it stopped. */
  end?: number;
}

/** A free line of the log, `<ISO time> note: …` or `<ISO time> fault: …`: what the session wrote down as it went (§5.238). */
export interface StepNote {
  at: number;
  kind: 'note' | 'fault';
  text: string;
}

export interface StepLog {
  steps: Step[];
  notes: StepNote[];
  /** Lines that are neither a begin nor an end with a time. */
  unread: string[];
  /** The first begin to the last line read. */
  first?: number;
  last?: number;
}

export function parseSteps(text: string): StepLog {
  const steps: Step[] = [];
  const notes: StepNote[] = [];
  const unread: string[] = [];
  let first: number | undefined;
  let last: number | undefined;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    // "fault (mine): …" is a fault too (§5.244; recut-nf6-e6 wrote it so, and steps left it unread): the words in brackets kept.
    const n = /^(\S+)\s+(note|fault)\s*(\([^)]*\))?:\s*(.*)$/.exec(line);
    if (n && Number.isFinite(Date.parse(n[1]!))) {
      notes.push({ at: Date.parse(n[1]!), kind: n[2] as StepNote['kind'], text: `${n[3] ? `${n[3]} ` : ''}${n[4]!}` });
      continue;
    }
    const m = /^(\S+)\s+(begin|end)\s+(\S+)/.exec(line);
    const at = m ? Date.parse(m[1]!) : NaN;
    if (!m || !Number.isFinite(at)) {
      unread.push(line);
      continue;
    }
    first = first === undefined ? at : Math.min(first, at);
    last = last === undefined ? at : Math.max(last, at);
    const name = m[3]!;
    if (m[2] === 'begin') steps.push({ name, begin: at });
    else {
      const open = [...steps].reverse().find((s) => s.name === name && s.end === undefined);
      if (open) open.end = at;
      else unread.push(`${line} (an end with no begin)`);
    }
  }
  return { steps, notes, unread, ...(first !== undefined ? { first } : {}), ...(last !== undefined ? { last } : {}) };
}

const minutes = (ms: number) => ms / 60000;
const fmt = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${Math.round(m % 60)} min` : `${m < 10 ? m.toFixed(1) : Math.round(m)} min`);

/**
 * Where the time went: each step's minutes (a step run several times summed), the share of the
 * whole, and the time no step covered (the session reading and writing between commands). Steps
 * still open are said: a run that was cut off.
 */
export function stepsReport(log: StepLog): string {
  if (!log.steps.length) return 'No step was logged (steps.log is empty or missing).';
  const whole = minutes((log.last ?? 0) - (log.first ?? 0));
  const by = new Map<string, { total: number; runs: number; open: number }>();
  for (const s of log.steps) {
    const b = by.get(s.name) ?? { total: 0, runs: 0, open: 0 };
    if (s.end === undefined) b.open++;
    else b.total += minutes(s.end - s.begin);
    b.runs++;
    by.set(s.name, b);
  }
  // Covered time: the union of the closed steps' spans (steps may nest or overlap: a background run beside the session's work).
  const spans = log.steps.filter((s) => s.end !== undefined).map((s) => [s.begin, s.end!] as const).sort((a, b) => a[0] - b[0]);
  let covered = 0;
  let to = -Infinity;
  for (const [a, b] of spans) {
    if (b <= to) continue;
    covered += b - Math.max(a, to);
    to = b;
  }
  const out = [`Where the time went: ${fmt(whole)} from the first step to the last line logged.`];
  const rows = [...by].sort((a, b) => b[1].total - a[1].total);
  for (const [name, b] of rows) out.push(`  ${name.padEnd(22)} ${fmt(b.total).padStart(10)}  ${whole > 0 ? `${Math.round((100 * b.total) / whole)}%`.padStart(4) : ''}${b.runs > 1 ? `  (${b.runs} runs)` : ''}${b.open ? `  ${b.open} NOT ENDED` : ''}`);
  out.push(`  ${'(between steps)'.padEnd(22)} ${fmt(Math.max(0, whole - minutes(covered))).padStart(10)}  ${whole > 0 ? `${Math.round((100 * Math.max(0, whole - minutes(covered))) / whole)}%`.padStart(4) : ''}  reading, judging and writing outside a logged step`);
  if (log.notes.length) {
    out.push(`Notes from the log (${log.notes.filter((n) => n.kind === 'fault').length} fault(s), ${log.notes.filter((n) => n.kind === 'note').length} note(s)):`);
    for (const n of log.notes) out.push(`  ${new Date(n.at).toISOString().slice(11, 16)} ${n.kind === 'fault' ? 'FAULT' : 'note '} ${n.text}`);
  }
  if (log.unread.length) out.push(`  ${log.unread.length} line(s) not read: ${log.unread.slice(0, 3).join(' | ')}`);
  return out.join('\n');
}
