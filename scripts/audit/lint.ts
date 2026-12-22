// The format rules a reader can check by machine (PLAN.md §5.219), for the batch's second reader:
// in words to the owner (a review list's notes, a message) every line is written in full from
// move 1 and never cut with "…"; in a chapter's comment, moves stand inside parentheses (where the
// app makes them clickable) and prose outside. Pure: text in, what to look at out.
import { chapterRefs } from '../../src/core/repertoire/lines.ts';
import { itemPriority, type Priority } from '../../src/core/study/reviewList.ts';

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
  kind: 'partial line' | 'cut with dots' | 'a move without its line' | 'moves outside parentheses' | 'prose inside a line' | 'look first' | 'priority' | 'summary' | 'list size' | 'summary line' | 'too long';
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
 * How long the words to the owner may be (PLAN.md §5.231; the owner, 2026-11-29: a summary is "1 or
 * 2 sentences", "now they are wall of texts"). On that day the lists' summaries had a median of 220
 * to 310 characters and up to 1,050, and the words on a marked position a median of 1,000 to 1,900
 * and up to 3,300. A summary: two sentences, 180 characters. The words on an item: a few sentences
 * with the numbers that decide, 600 characters. Moves count as characters; a move's number never
 * ends a sentence.
 */
export const SUMMARY_SENTENCES = 2;
export const SUMMARY_CHARS = 180;
export const NOTE_SENTENCES = 5;
export const NOTE_CHARS = 600;

/** The sentences of a text, by where they end (a move's number is no end). */
export function sentenceCount(text: string): number {
  const t = text.trim();
  if (!t) return 0;
  return sentenceEnds(t, linesIn(t)).filter((e) => t.slice(e).replace(/^[.!?"”')\]]*/, '').trim() !== '').length + 1;
}

/** A summary or an item's words over its limit: one finding, with the numbers. */
export function lintLength(text: string, kind: 'summary' | 'note'): Lint[] {
  const [maxS, maxC] = kind === 'summary' ? [SUMMARY_SENTENCES, SUMMARY_CHARS] : [NOTE_SENTENCES, NOTE_CHARS];
  const n = sentenceCount(text);
  const c = text.trim().length;
  if (n <= maxS && c <= maxC) return [];
  const what = kind === 'summary' ? 'a summary is one or two sentences: what changed and why' : 'the words on an item are a few sentences with the numbers that decide';
  return [{ kind: 'too long', text: `${n} sentence(s), ${c} characters (at most ${maxS} and ${maxC}): ${what}. "${t60(text)}"` }];
}

const t60 = (s: string) => (s.trim().length > 60 ? `${s.trim().slice(0, 57)}…` : s.trim());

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

/** The ply a run of moves starts at (0 for 1. …, 1 for 1... …), from its first number. */
const plyOf = (l: LineSeen) => 2 * (l.number - 1) + (/^\d+\.\.\./.test(l.text) ? 1 : 0);

const sansIn = (l: LineSeen) => [...l.text.replace(/\d+\.(\.\.)?/g, ' ').matchAll(ONE)].map((m) => m[0].replace(/[+#!?]/g, ''));

/**
 * Whether a run in a summary at the position after `at` can be placed by a reader who sees the
 * position's full line above it: it starts at move 1; or it follows that line (its moves are the
 * line's own as far as both go, and it may go on past the position); or it branches off at the
 * position's last two moves (another reply there, or another move of ours before it).
 */
function placed(l: LineSeen, at: readonly string[], start = 0): boolean {
  // A chapter that starts from a FEN (an idea deck's card) counts its moves from there (PLAN.md §5.309).
  const p = plyOf(l) - start;
  if (l.number === 1 || (p >= at.length - 2 && p <= at.length)) return true;
  if (p < 0 || p > at.length) return false;
  const sans = sansIn(l);
  return sans.slice(0, at.length - p).every((s, k) => s === at[p + k]!.replace(/[+#!?]/g, ''));
}

/**
 * Words at a position (§5.222, §5.233): a summary, and an item's or a note's text, are both shown
 * under the position's full line, so one rule holds for both. A run of moves, one move or several,
 * stands when the reader can place it: it starts at move 1; it follows the position's line; it
 * branches off at the line's last two moves ("8... h6 9. Bxf6 and 8... d4 9. exd4 are clickable lines
 * now" at 8. b4; "6. Bb5 for 6. Nb5" at 6. Bb5); or a line from move 1 stands before it in the same
 * sentence ("In 1. Nc3 d5 … 5. Nf3 Nc6, 6. Bb5 scores 62.3"). Anything else (a line that branches off
 * earlier, "2... e6 3. Bf4" at a position of move 8: the comparison of 2026-11-29) is written from move
 * 1. And never a line cut with dots. `at`: the line the reader sees above it (a list item's lead and
 * part, a note's moves). Before 2026-11-30 a text wanted a line from move 1 before any numbered move in
 * its sentence while a summary took the position's line as placing it: one note was held to two rules.
 * `shown`: the line the panel shows above the words where it is longer than the position's (an added part's item: the
 * position is the part's first move, where the note sits and the board goes, and the head shows the part to its last
 * move); a run placed against either stands (§5.296, the batch h2-sidelines-2026-12-18: a note at 6... a6 naming 7. h4
 * was read against the part's last move, 9. Qg5, and wanted a line from move 1). `start`: the ply the chapter starts at (0
 * from move 1; 10 for a card whose FEN has White to play move 6), so a deck chapter's "6. g4" is read on its own line
 * (§5.309, the batch deck-ne2-2026-12-22).
 */
export function positionWords(text: string, at: readonly string[], shown?: readonly string[], start = 0): Lint[] {
  const runs = linesIn(text);
  const ends = sentenceEnds(text, runs);
  const sentenceOf = (i: number) => ends.filter((e) => e < i).length;
  const full = new Map<number, number>();
  for (const l of runs) if (l.number === 1 && l.moves >= 2 && !full.has(sentenceOf(l.at))) full.set(sentenceOf(l.at), l.at + l.text.length);
  const out: Lint[] = [];
  for (const l of runs) {
    if (placed(l, at, start) || (shown !== undefined && placed(l, shown, start)) || (full.get(sentenceOf(l.at)) ?? Infinity) <= l.at) continue;
    out.push(l.moves >= 2 ? { kind: 'partial line', text: `${l.text} (it branches off this position's line before its last two moves: write it from move 1)` } : { kind: 'a move without its line', text: `${l.text} (not on this position's line nor at its last two moves: name it with its line from move 1)` });
  }
  return [...out, ...lintWords(text).filter((l) => l.kind === 'cut with dots')];
}

/** The ply a chapter starts at: 0 from move 1, 10 for a FEN with White to play move 6. */
export const startPly = (start: { fullmoves: number; turn: string } | undefined): number => (start ? 2 * (start.fullmoves - 1) + (start.turn === 'black' ? 1 : 0) : 0);

/** A summary's words: the rule of `positionWords`, the same as an item's text. */
export const summaryWords = positionWords;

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
  // A "transposes to" note names where a line goes on, from move 1 (study.ts transposeNotes writes it so, and every tool reads
  // it so): it is a place, not a line to click from this move, so its moves stand outside parentheses (§5.233).
  const named = (at: number) => /(?:transposes to|continues in)\s*$/i.test(text.slice(0, at));
  for (const l of linesIn(text)) if (l.moves >= 2 && (depthAt[l.at] ?? 0) === 0 && !named(l.at)) out.push({ kind: 'moves outside parentheses', text: l.text });
  // A chapter reference names a chapter (§5.263): its name's parentheses are no line.
  const refs = chapterRefs(text);
  for (const m of text.matchAll(/\(([^()]*)\)/g)) {
    if (refs.some((r) => m.index >= r.from && m.index < r.to)) continue;
    const inner = m[1]!;
    const moves = linesIn(inner).reduce((s, l) => s + l.moves, 0);
    const words = inner.replace(RUN, ' ').split(/\s+/).filter((w) => /^[A-Za-z’'-]{3,}$/.test(w)).length;
    if (moves >= 1 && words >= 4) out.push({ kind: 'prose inside a line', text: m[0] });
  }
  return out;
}

/**
 * A review list's high priority (PLAN.md §5.220's "look first", §5.265's high): the owner reads the
 * high positions first and may wave the rest through, so a list with none tells him nothing, one
 * with most of them high tells him as little, and a question with no level may never be
 * answered. `items` are the list's; a position is the items of one chapter at one move, its level
 * the highest of its items' (`itemPriority`: an item with no priority is high where marked first,
 * else medium).
 */
export function lintMarks(items: readonly { cid: string; at: readonly string[]; kind: string; lead: string; part: string; first?: true; priority?: Priority }[]): Lint[] {
  const out: Lint[] = [];
  const positions = new Map<string, boolean>();
  for (const i of items) {
    const key = `${i.cid}|${i.at.join(',')}`;
    positions.set(key, (positions.get(key) ?? false) || itemPriority(i) === 'high');
  }
  const marked = [...positions.values()].filter(Boolean).length;
  if (positions.size && !marked) out.push({ kind: 'look first', text: `no position of ${positions.size} is of high priority ("priority": "high" on a note): give it to what he should read before the rest (the skill's levels)` });
  // The skill says which are high (§5.265; pass-1-moves.md section 4): a question, unless it is ranked lower; and among the changes a move of
  // his not discussed, a close call, a recommendation against one of the measures, a draft of an idea or a rule, his lines removed.
  // So the third counts the changes alone: a list of questions (pass 2's) may be all high, and rightly. More than a third of the
  // changes, strictly (12 of 35 passed while it was "a third rounded up", the comparison of 2026-11-29), is said.
  const asks = new Set(items.filter((i) => i.kind === 'question').map((i) => `${i.cid}|${i.at.join(',')}`));
  const changes = [...positions].filter(([k]) => !asks.has(k));
  const markedChanges = changes.filter(([, m]) => m).length;
  if (changes.length >= 4 && markedChanges * 3 > changes.length) out.push({ kind: 'look first', text: `${markedChanges} of ${changes.length} positions with a change (no question) are of high priority, more than about a third: high is only what the skill names (pass-1-moves.md section 4), or a list of most of them high points to none` });
  // A question may be ranked (§5.310; the brief of simplify-bb4-2026-12-22 ranked them, and each one medium or low was a finding):
  // one that carries its level stands, whatever it is; one with none would be read as medium unseen.
  for (const i of items) if (i.kind === 'question' && i.priority === undefined && !i.first) out.push({ kind: 'look first', text: `the question at ${i.lead} ${i.part} carries no priority: give it one ("priority": "high", or "medium" or "low" where it can wait; pass-1-moves.md section 4)` });
  return out;
}

/**
 * A review list's levels as written (PLAN.md §5.265): a list made since writes a priority on every
 * item, and "first" only beside high. Warnings, not findings: a list made before the levels reads
 * as it did (an item with neither medium) and still passes.
 */
export function lintPriorities(items: readonly { lead: string; part: string; first?: true; priority?: Priority }[]): Lint[] {
  const out: Lint[] = [];
  const bare = items.filter((i) => i.priority === undefined);
  if (bare.length) out.push({ kind: 'priority', text: `${bare.length} of ${items.length} item(s) carry no priority, read as ${bare.some((i) => i.first) ? 'high where marked "look first", else ' : ''}medium; the first at ${bare[0]!.lead} ${bare[0]!.part} (chapter-diff.ts --review writes one on every item: "priority" on a note)` });
  for (const i of items) if (i.first && i.priority !== undefined && i.priority !== 'high') out.push({ kind: 'priority', text: `the item at ${i.lead} ${i.part} is marked "look first" but of ${i.priority} priority: read as high` });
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

/** A review list's size (rules.md section 5): a batch's list covers at most about 25 positions. */
export const LIST_POSITIONS = 25;

/**
 * A list over about 25 positions is said (the comparison of 2026-11-29: a list of 35 passed): it is
 * to be split by position, not by item, with chapter-diff.ts --line (several for a few branches),
 * and the list that should hold a shared position made last (PLAN.md §5.218).
 */
export function lintSize(items: readonly { cid: string; at: readonly string[] }[]): Lint[] {
  const n = new Set(items.map((i) => `${i.cid}|${i.at.join(',')}`)).size;
  return n > LIST_POSITIONS ? [{ kind: 'list size', text: `${n} positions, over about ${LIST_POSITIONS}: split it into lists by position, not by item (chapter-diff.ts --review with --line for a subtree, given several times for a few branches), the list that should hold a shared position made last` }] : [];
}

/**
 * The lines a review list's summaries name against the chapter as it stands (the comparison of
 * 2026-11-29: a summary built from an earlier table still named 6. Bb5+ after the comment had
 * changed). Every line of two moves or more a summary names that starts at move 1 or follows the
 * position's line must be in the chapter, as its moves or in a comment's clickable line (`has`), or be what an
 * item at the same position shows (a removal, an old move, a line under "Details"). Anything else is
 * a stale summary, or a line the summary should not name.
 */
export function lintSummaryLines(items: readonly { cid: string; at: readonly string[]; kind: string; lead: string; part: string; detail?: readonly string[]; summary?: string }[], has: (cid: string, sans: readonly string[]) => boolean, sansOf: (text: string) => string[], startOf: (cid: string) => number = () => 0): Lint[] {
  const out: Lint[] = [];
  const key = (i: { cid: string; at: readonly string[] }) => `${i.cid}|${i.at.join(',')}`;
  const bare = (s: string) => s.replace(/[+#!?]/g, '');
  const prefixEither = (a: readonly string[], b: readonly string[]) => a.slice(0, Math.min(a.length, b.length)).every((s, k) => bare(s) === bare(b[k]!));
  const seen = new Set<string>();
  for (const i of items) {
    if (!i.summary || seen.has(`${key(i)}|${i.summary}`)) continue;
    seen.add(`${key(i)}|${i.summary}`);
    // Every run of moves the items at the position show: their lines, and the texts under "Details" (an old comment's lines among them).
    const shown = items.filter((x) => key(x) === key(i)).flatMap((x) => [`${x.lead} ${x.part}`, ...(x.detail ?? [])].flatMap((t) => linesIn(t).map((r) => ({ ply: plyOf(r), sans: sansIn(r) }))));
    const line = sansOf(`${i.lead} ${i.part}`);
    for (const l of linesIn(i.summary)) {
      // A move named alone is often a reply named for what is not shown ("a sentence for the recapture after 6... Bxc3+"): lines only.
      const start = startOf(i.cid);
      // A line from move 1 to a deck chapter that starts later is not in the chapter's own moves: not checked here.
      if (l.moves < 2 || !placed(l, line, start) || plyOf(l) < start) continue;
      const p = plyOf(l) - start;
      const run = sansIn(l);
      const sans = [...line.slice(0, p), ...sansOf(l.text)];
      if (has(i.cid, sans) || shown.some((r) => r.ply - start <= p && r.sans.length - (p - (r.ply - start)) >= run.length && prefixEither(r.sans.slice(p - (r.ply - start)), run))) continue;
      out.push({ kind: 'summary line', text: `the summary at ${i.lead} ${i.part} names ${l.text}, which the chapter has nowhere after this position's line (not as moves, not in a comment's line) and no item there shows: a stale summary? Take its moves from the result` });
    }
  }
  return out;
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

/**
 * Whether a comment's line is one a batch named with `lint --stands` (PLAN.md §5.238): a CRITICAL
 * there is a judgement the batch made, its comment saying why the line stays. Lines from move 1,
 * compared move by move without the marks.
 */
export function standsMatch(stands: readonly string[], line: string): boolean {
  const key = (l: string) => l.replace(/\d+\.(\.\.)?/g, ' ').replace(/[+#!?]/g, '').split(/\s+/).filter(Boolean).join(' ');
  const at = key(line);
  return at !== '' && stands.some((s) => key(s) === at);
}

/**
 * Where a changed comment still holds the text it had (§5.243): a batch that appends to his comment changes the string, and
 * `lint --since` read his old sentences as the batch's. The longest comment the move had before that stands whole in the new
 * text is his part, `[from, to)`; only the rest is the batch's.
 */
export function keptPart(text: string, was: readonly string[]): { from: number; to: number } | undefined {
  const old = [...was].filter((w) => w.trim().length > 0 && text.includes(w)).sort((a, b) => b.length - a.length)[0];
  if (!old) return undefined;
  const from = text.indexOf(old);
  return { from, to: from + old.length };
}

/** The text with a kept part blanked out (the same length, so every offset stays). */
export const blanked = (text: string, kept?: { from: number; to: number }) => (kept ? `${text.slice(0, kept.from)}${text.slice(kept.from, kept.to).replace(/[^\n]/g, ' ')}${text.slice(kept.to)}` : text);
