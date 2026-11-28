// The format rules a reader can check by machine (PLAN.md §5.219), for the batch's second reader:
// in words to the owner (a review list's notes, a message) every line is written in full from
// move 1 and never cut with "…"; in a chapter's comment, moves stand inside parentheses (where the
// app makes them clickable) and prose outside. Pure: text in, what to look at out.
export interface LineSeen {
  /** The moves as written. */
  text: string;
  /** The first move's number. */
  number: number;
  moves: number;
  at: number;
}

const SAN = '(?:[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8](?:=[QRBN])?|[a-h][1-8](?:=[QRBN])?|O-O-O|O-O)[+#]?[!?]*';
const RUN = new RegExp(`(\\d+)\\.(?:\\.\\.)?\\s*${SAN}(?:\\s+(?:\\d+\\.(?:\\.\\.)?\\s*)?${SAN})*`, 'g');
const ONE = new RegExp(SAN, 'g');

/** Every run of numbered moves in a text: "9.Bd3 b3+ 10.Nd2" is one run of three moves starting at 9. */
export function linesIn(text: string): LineSeen[] {
  return [...text.matchAll(RUN)].map((m) => ({ text: m[0], number: Number(m[1]), moves: [...m[0].replace(/\d+\.(\.\.)?/g, ' ').matchAll(ONE)].length, at: m.index }));
}

export interface Lint {
  kind: 'partial line' | 'cut with dots' | 'a move without its line' | 'moves outside parentheses' | 'prose inside a line' | 'look first' | 'summary';
  text: string;
}

/**
 * Where the sentences of a text end: a full stop, "!" or "?" followed by a space and a capital
 * letter (or an opening bracket or quote, or a move's number), and a blank line. The dot of a move number ("9. Bd3")
 * ends none: it stands inside a run of moves.
 */
function sentenceEnds(text: string, runs: readonly LineSeen[]): number[] {
  const inRun = (i: number) => runs.some((l) => i >= l.at && i < l.at + l.text.length);
  const ends: number[] = [];
  for (const m of text.matchAll(/[.!?]["”')\]]*\s+(?=[A-Z("“]|\d+\.)|\n\s*\n/g)) if (!inRun(m.index)) ends.push(m.index);
  return ends;
}

/**
 * Words to the owner: a line of two moves or more that doesn't start at move 1, a line cut with
 * "…" or a leading "...", and a numbered move named alone ("9... Kd7", "10. Qb3 is found by 3%"),
 * which he cannot place without its line. A move named alone is fine after its full line in the
 * same sentence ("In 1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 e6 5. Nf3 Nc6, 6. Bb5 scores 62.3 and
 * 6. Nb5 57.4"); a move with no number ("Against ...Bg6, g4") is words, not a line.
 */
export function lintWords(text: string): Lint[] {
  const out: Lint[] = [];
  const runs = linesIn(text);
  const ends = sentenceEnds(text, runs);
  const sentenceOf = (at: number) => ends.filter((e) => e < at).length;
  /** The sentences that hold a line from move 1, each with where its first one ends. */
  const full = new Map<number, number>();
  for (const l of runs) if (l.number === 1 && l.moves >= 2 && !full.has(sentenceOf(l.at))) full.set(sentenceOf(l.at), l.at + l.text.length);
  for (const l of runs) {
    if (l.moves >= 2 && l.number !== 1) out.push({ kind: 'partial line', text: l.text });
    else if (l.moves === 1 && l.number !== 1 && !((full.get(sentenceOf(l.at)) ?? Infinity) <= l.at)) out.push({ kind: 'a move without its line', text: l.text });
  }
  for (const m of text.matchAll(new RegExp(`(?:…|(?<![\\d.])\\.\\.\\.)\\s*(?=\\d+\\.)`, 'g'))) out.push({ kind: 'cut with dots', text: text.slice(m.index, m.index + 30) });
  return out;
}

/**
 * A chapter's comment: runs of two moves or more outside any parentheses (they should be a
 * clickable line), and groups in parentheses that hold both moves and several words of prose
 * (`spans`: where the reader found lines, so a remark inside a line the app reads is not flagged
 * twice; the caller passes the groups that are no line at all as `prose`).
 */
export function lintComment(text: string): Lint[] {
  const out: Lint[] = [];
  const depthAt: number[] = [];
  let depth = 0;
  for (const ch of text) {
    if (ch === '(') depth++;
    depthAt.push(depth);
    if (ch === ')') depth = Math.max(0, depth - 1);
  }
  for (const l of linesIn(text)) if (l.moves >= 2 && (depthAt[l.at] ?? 0) === 0) out.push({ kind: 'moves outside parentheses', text: l.text });
  for (const m of text.matchAll(/\(([^()]*)\)/g)) {
    const inner = m[1]!;
    const moves = linesIn(inner).reduce((s, l) => s + l.moves, 0);
    const words = inner.replace(RUN, ' ').split(/\s+/).filter((w) => /^[A-Za-z’'-]{3,}$/.test(w)).length;
    if (moves >= 1 && words >= 4) out.push({ kind: 'prose inside a line', text: m[0] });
  }
  return out;
}

/**
 * A review list's "look first" marks (PLAN.md §5.220): the owner reads the marked positions first
 * and may wave the rest through, so a list with none tells him nothing, one with most of them
 * marked tells him as little, and a question he is not pointed to may never be answered. `items`
 * are the list's; a position is the items of one chapter at one move.
 */
export function lintMarks(items: readonly { cid: string; at: readonly string[]; kind: string; lead: string; part: string; first?: true }[]): Lint[] {
  const out: Lint[] = [];
  const positions = new Map<string, boolean>();
  for (const i of items) {
    const key = `${i.cid}|${i.at.join(',')}`;
    positions.set(key, (positions.get(key) ?? false) || i.first === true);
  }
  const marked = [...positions.values()].filter(Boolean).length;
  if (positions.size && !marked) out.push({ kind: 'look first', text: `no position of ${positions.size} is marked "look first" ("first": true on a note): mark what he should read before the rest` });
  if (positions.size >= 4 && marked > Math.ceil(positions.size / 3)) out.push({ kind: 'look first', text: `${marked} of ${positions.size} positions are marked "look first", more than about a third: a mark on most of them points to none` });
  for (const i of items) if (i.kind === 'question' && !i.first) out.push({ kind: 'look first', text: `the question at ${i.lead} ${i.part} is not marked: every question is` });
  return out;
}

/**
 * A review list's summaries (PLAN.md §5.222): the panel opens each position with a summary, the
 * session's own when a note carried one ("summary"), else one the app computes from the items,
 * which can say what changed but not why. One warning for a list where a position that holds a
 * change has none; a position of questions alone needs none (the question is its words).
 */
export function lintSummaries(items: readonly { cid: string; at: readonly string[]; kind: string; lead: string; part: string; summary?: string }[]): Lint[] {
  const positions = new Map<string, { summed: boolean; change: boolean; line: string }>();
  for (const i of items) {
    const key = `${i.cid}|${i.at.join(',')}`;
    const p = positions.get(key) ?? { summed: false, change: false, line: `${i.lead} ${i.part}`.trim() };
    positions.set(key, { summed: p.summed || !!i.summary, change: p.change || i.kind !== 'question', line: p.line });
  }
  const bare = [...positions.values()].filter((p) => p.change && !p.summed);
  const changed = [...positions.values()].filter((p) => p.change).length;
  return bare.length ? [{ kind: 'summary', text: `${bare.length} of ${changed} position(s) with a change have no summary ("summary" on a note: one sentence, what changed and why); the first is at ${bare[0]!.line}` }] : [];
}

/**
 * How far a check of the comments' lines (`audit.ts lines`) has come, as the line its output
 * carries: a run that was stopped says NOT COMPLETE, so a cut file can't pass for a whole one
 * (the replay's first run was cut at 26 of 57 comments and its file looked complete).
 */
export function linesStand(checked: number, total: number, complete: boolean, since = ''): string {
  if (complete && checked === total) return `${total} of ${total} comment(s)${since} checked.`;
  return `NOT COMPLETE: ${checked} of ${total} comment(s)${since} checked so far. The run is still going, or was stopped: what follows is not the whole answer.`;
}
