// The ledger's generated parts (PLAN.md §5.219): the table of subtrees with their counts as the
// chapters stand, the order suggested for what is left, the open review lists with the owner's
// answers so far, and the commit the next merge starts from. The ledger file keeps its prose; the
// parts between `<!-- audit:NAME -->` and `<!-- /audit:NAME -->` are written by the script, so a
// number in them is never typed by hand. Pure: the state, the counts and the file's text in.
import type { Chapter } from '../../src/core/study/model.ts';
import type { AnsweredList, AnsweredPosition } from '../chapter-diff-lib.ts';
import { isArchive, type AuditState, type BatchTally, type MovesState, type SubtreeState } from './state.ts';
import { chapterName, subtreeCounts, type SubtreeCount } from './study.ts';

const WHOLE = '(the whole chapter)';
const STATE_WORDS: Record<SubtreeState['state'], string> = { closed: 'Audited', open: 'Audited, review open', todo: 'Not audited' };

export interface LedgerRow extends SubtreeCount {
  cid: string;
  chapter: string;
  state: SubtreeState;
}

/** Every subtree of every chapter the state names, with its counts now and its state (todo when the state has none). An archive has none: a record, not audited (§5.310). */
export function ledgerRows(state: AuditState, chapters: readonly Chapter[]): { rows: LedgerRow[]; problems: string[] } {
  const rows: LedgerRow[] = [];
  const problems: string[] = [];
  for (const chapter of chapters) {
    const settings = state.chapters[chapter.id];
    if (!settings) {
      problems.push(`chapter ${chapterName(chapter)} (${chapter.id}) is not in audit.json's chapters`);
      continue;
    }
    if (isArchive(state, chapter.id)) continue;
    const known = state.subtrees[chapter.id] ?? {};
    const seen = new Set<string>();
    for (const c of subtreeCounts(chapter, settings.depth)) {
      const line = c.line || WHOLE;
      seen.add(line);
      rows.push({ ...c, line, cid: chapter.id, chapter: chapterName(chapter), state: known[line] ?? { state: 'todo' } });
    }
    for (const line of Object.keys(known)) if (!seen.has(line)) problems.push(`audit.json has a state for "${line}" in ${chapterName(chapter)}, which the chapter no longer has at ${settings.depth} plies`);
  }
  for (const cid of Object.keys(state.chapters)) if (!chapters.some((c) => c.id === cid)) problems.push(`audit.json names chapter ${cid}, which the study doesn't have`);
  return { rows, problems };
}

/** An archive's part of the ledger (§5.310): what it is and how big, never a state of the audit. */
export function archiveText(chapter: Chapter): string {
  const c = subtreeCounts(chapter, 0);
  return `**An archive: a record, not audited.** ${c.reduce((n, x) => n + x.positions, 0)} position(s) with drilled replies, ${c.reduce((n, x) => n + x.replies, 0)} repl(y/ies). \`audit.ts archive --chapter ${chapter.id} --off\` brings it back into the audit.`;
}

const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
const status = (r: LedgerRow) => `**${STATE_WORDS[r.state.state]}${r.state.batch ? `, ${r.state.batch}` : ''}.**${r.state.note ? ` ${r.state.note}` : ''}`;

const MOVES_WORDS: Record<MovesState['state'], string> = { todo: 'Not done', open: 'Done, review open', done: 'Done' };

/** Pass 1 of a chapter in words (§5.231): its state, its batch, its note. */
export const movesLine = (m: MovesState | undefined): string => `**Pass 1, the moves:** ${MOVES_WORDS[m?.state ?? 'todo']}${m?.batch ? `, ${m.batch}` : ''}.${m?.note ? ` ${m.note}` : ''}`;

/**
 * A chapter's subtrees as a table; the ones with nothing drilled below (they end in a note elsewhere)
 * listed after it. With `moves`, pass 1's state first (§5.231): the table's status is pass 2's.
 */
export function subtreeTable(rows: readonly LedgerRow[], moves?: MovesState | null): string {
  const drilled = rows.filter((r) => r.positions > 0);
  const empty = rows.filter((r) => r.positions === 0);
  const out = [...(moves !== undefined ? [movesLine(moves ?? undefined), ''] : []), `| Subtree | Positions / replies / single-move | ${moves !== undefined ? 'Pass 2, the structure' : 'Status'} |`, '|---|---|---|'];
  for (const r of drilled) out.push(`| ${cell(r.line)} | ${r.positions} / ${r.replies} / ${r.single} | ${cell(status(r))} |`);
  if (empty.length) out.push('', 'Nothing drilled below these (the line ends at once: in a "transposes to" note, or after our one move):', ...empty.map((r) => `- ${r.line}`));
  return out.join('\n');
}

/**
 * Each chapter's place in the audit (audit.json's `order`, §5.228): the chapters it names in its
 * order, then the others in the order the rows have them (the study's). Without an order, one place
 * for all: every chapter's subtrees together, as before.
 */
export function chapterRanks(rows: readonly LedgerRow[], order: readonly string[] | undefined): Map<string, number> {
  const ranks = new Map<string, number>();
  if (!order) return ranks;
  for (const cid of order) if (!ranks.has(cid)) ranks.set(cid, ranks.size);
  for (const r of rows) if (!ranks.has(r.cid)) ranks.set(r.cid, ranks.size);
  return ranks;
}

/**
 * What is left to audit: by chapter in audit.json's order (a later chapter's subtrees only after
 * every subtree of the earlier ones is no longer to do), and within a chapter most single-move
 * branches first.
 */
export function todoOrder(rows: readonly LedgerRow[], order?: readonly string[]): LedgerRow[] {
  const ranks = chapterRanks(rows, order);
  const rank = (r: LedgerRow) => ranks.get(r.cid) ?? 0;
  return rows.filter((r) => r.state.state === 'todo' && r.positions > 0).sort((a, b) => rank(a) - rank(b) || b.single - a.single || b.replies - a.replies);
}

/**
 * What is left in the two passes (§5.231): a chapter's pass 1 (its moves, the whole chapter) while
 * it is not done, else its subtrees still to do in pass 2 (their structure), most single-move
 * branches first; chapters in audit.json's order (the others after, in the study's), and without an
 * order every chapter's pass 1 before any pass 2.
 */
export interface NextItem {
  pass: 1 | 2;
  cid: string;
  chapter: string;
  /** Pass 2: the subtree's line, WHOLE for a chapter of one subtree. Pass 1: ''. */
  line: string;
  /** Single-move branches: the subtree's, or the chapter's in all. */
  single: number;
  replies: number;
  /** Pass 1's state (todo or open). */
  moves?: 'todo' | 'open';
}

export function nextItems(rows: readonly LedgerRow[], state: { chapters: AuditState['chapters']; order?: readonly string[] }): NextItem[] {
  const ranks = chapterRanks(rows, state.order ?? []);
  const rank = (cid: string) => (state.order ? (ranks.get(cid) ?? 0) : 0);
  const out: NextItem[] = [];
  const cids = [...new Set(rows.map((r) => r.cid))];
  for (const cid of cids) {
    const mine = rows.filter((r) => r.cid === cid);
    const moves = state.chapters[cid]?.moves?.state ?? 'todo';
    if (moves === 'todo' || moves === 'open') {
      if (mine.some((r) => r.positions > 0)) out.push({ pass: 1, cid, chapter: mine[0]!.chapter, line: '', single: mine.reduce((n, r) => n + r.single, 0), replies: mine.reduce((n, r) => n + r.replies, 0), moves });
      continue;
    }
    for (const r of mine.filter((x) => x.state.state === 'todo' && x.positions > 0)) out.push({ pass: 2, cid, chapter: r.chapter, line: r.line, single: r.single, replies: r.replies });
  }
  return out.sort((a, b) => rank(a.cid) - rank(b.cid) || a.pass - b.pass || b.single - a.single || b.replies - a.replies);
}

/** One item of what is next, in words. */
export function nextWords(n: Pick<NextItem, 'pass' | 'chapter' | 'line' | 'moves'>): string {
  if (n.pass === 1) return `pass 1 (the moves) of the chapter "${n.chapter}"${n.moves === 'open' ? ', its review open: merge his answers, then mark it done (audit.json, chapters.<id>.moves)' : ''}`;
  return `pass 2 (the structure) of ${n.line === WHOLE ? `the chapter "${n.chapter}"` : n.line}`;
}

/** What is left, in the order of `nextItems`, with the chapters' order said first when audit.json gives one. */
export function suggestedOrder(rows: readonly LedgerRow[], order?: readonly string[], chapters: AuditState['chapters'] = {}): string {
  const todo = nextItems(rows, { chapters, ...(order ? { order } : {}) });
  if (!todo.length) return 'Nothing is left to audit.';
  const out: string[] = [];
  if (order?.length) {
    const ranks = chapterRanks(rows, order);
    const names = [...ranks.keys()].map((cid) => rows.find((r) => r.cid === cid)?.chapter ?? cid);
    out.push(`By chapter in audit.json's order (${names.map((n) => `"${n}"`).join(', then ')}): first a chapter's moves (pass 1, the whole chapter), then its subtrees' structure (pass 2), most single-move branches first; a chapter only when the chapters before it have nothing left.`, '');
  } else out.push("Every chapter's moves (pass 1) first, then the subtrees' structure (pass 2), most single-move branches first.", '');
  out.push(...todo.map((n, i) => `${i + 1}. ${n.pass === 1 ? `Pass 1, the moves: the chapter "${n.chapter}"${n.moves === 'open' ? ' (its review open)' : ''}` : `Pass 2: ${n.line === WHOLE ? `the chapter "${n.chapter}"` : n.line} (${n.single})`}${order?.length ? ` [${n.chapter}]` : ''}`));
  return out.join('\n');
}

/**
 * The open review lists with the owner's answers so far, counted as the Review panel counts them:
 * by position (the items at one move, §5.218), a position under the newest list that has one of its
 * items. The items are given beside them.
 */
export function listsTable(lists: readonly AnsweredList[]): string {
  if (!lists.length) return 'No review list is open.';
  const out = ['| List | Positions | OK | No | A note only | Changed in the chapter since | Not answered | Still open in the app | Items (not answered) |', '|---|---|---|---|---|---|---|---|---|'];
  let waiting = 0;
  let items = 0;
  for (const l of lists) {
    const c = l.positionCounts;
    waiting += l.waiting;
    items += l.counts.open;
    out.push(`| ${cell(l.list.name)} (${cell(l.list.title)}) | ${l.positions.length} | ${c.ok} | ${c.no} | ${c.noted} | ${c.moved} | ${c.open} | ${l.waiting} | ${l.items.length} (${l.counts.open}) |`);
  }
  out.push('', `${waiting} position(s) still open in the app${lists.some((l) => l.shownUnder?.length) ? ' (one in two lists counted in each)' : ''}; ${items} item(s) not answered.`);
  return out.join('\n');
}

/**
 * A list's answers as a batch's tally (§5.220), its positions by its own items (`answeredEach`, §5.310). `bySession`: the positions shown as changed in the chapter
 * since that a session's commit changed, not his (§5.227): counted as `sessionEdited`, not as his
 * edit, and not as a "look first" position he corrected.
 */
export function tallyOf(l: AnsweredList, date: string, bySession: (p: AnsweredPosition) => boolean = () => false): BatchTally {
  const c = l.positionCounts;
  const theirs = l.positions.filter((p) => p.state === 'moved' && bySession(p));
  return { name: l.list.name, title: l.list.title, date, positions: l.positions.length, ok: c.ok, no: c.no, notes: c.noted, edited: c.moved - theirs.length, sessionEdited: theirs.length, open: c.open, first: l.first.positions, firstCorrected: l.first.corrected - theirs.filter((p) => p.first).length };
}

/** The positions of a batch he corrected: a No, a note alone, or his own edit. Undefined when a number is not known. */
export function correctedOf(b: BatchTally): number | undefined {
  return b.no === undefined || b.notes === undefined || b.edited === undefined ? undefined : b.no + b.notes + b.edited;
}

/**
 * Every batch's review as it came out, oldest first, with the share of positions the owner
 * corrected: whether the worker is getting closer to what he wants. A number not known is "?".
 */
export function batchesTable(batches: readonly BatchTally[]): string {
  const n = (x: number | undefined) => (x === undefined ? '?' : String(x));
  // A batch nobody counted (from before the tally) is told in words, not as a row of question marks.
  const counted = batches.filter((b) => b.positions !== undefined);
  const told = batches.filter((b) => b.positions === undefined);
  const out = counted.length ? ['| Batch | Merged | Positions | OK | No | A note only | Edited by him | Changed by a session | Not answered | Corrected | “Look first”: marked, corrected |', '|---|---|---|---|---|---|---|---|---|---|---|'] : ['No batch has been tallied yet (`audit.ts tally` when a list’s answers are merged).'];
  for (const b of counted) {
    const corrected = correctedOf(b);
    const share = corrected === undefined || !b.positions ? '?' : `${corrected} of ${b.positions} (${Math.round((100 * corrected) / b.positions)}%)`;
    const first = b.first === undefined ? '?' : b.first === 0 ? 'none marked' : `${b.first}, ${n(b.firstCorrected)}`;
    out.push(`| ${cell(b.title && b.title !== b.name ? `${b.name} (${b.title})` : b.name)}${b.source === 'journal' ? ' *(from the journal)*' : ''} | ${b.date} | ${n(b.positions)} | ${n(b.ok)} | ${n(b.no)} | ${n(b.notes)} | ${n(b.edited)} | ${n(b.sessionEdited)} | ${n(b.open)} | ${share} | ${first} |`);
  }
  const notes = counted.filter((b) => b.note);
  if (notes.length) out.push('', ...notes.map((b) => `- ${b.name}: ${b.note}`));
  if (told.length) out.push('', 'Not counted by position:', ...told.map((b) => `- **${b.name}** (${b.date}${b.source === 'journal' ? ', from the journal' : ''}): ${b.note ?? 'nothing is known of it.'}`));
  return out.join('\n');
}

/** The lines flagged for a later audit, and the owner's exceptions. */
export function flagsText(state: AuditState): string {
  const out: string[] = [];
  if (state.flags.length) out.push('To examine when the subtree is audited:', ...state.flags.map((f) => `- ${f.line}: ${f.note}`));
  if (state.exceptions.length) out.push(...(out.length ? [''] : []), 'Not drilled by the owner’s decision (a gap scan skips them):', ...state.exceptions.map((e) => `- ${e}`));
  return out.join('\n') || 'None.';
}

const REGION = /<!-- audit:([a-z0-9: A-Za-z]+?) -->\n[\s\S]*?<!-- \/audit:\1 -->/g;

/** The names of the regions a ledger file has, in order. */
export const regionsIn = (text: string): string[] => [...text.matchAll(REGION)].map((m) => m[1]!);

/**
 * The file with each region's content replaced. A region the file has and `parts` doesn't is an
 * error (a name mistyped would otherwise stay stale for ever); parts the file has no region for
 * are returned, to be placed by hand.
 */
export function writeRegions(text: string, parts: ReadonlyMap<string, string>): { text: string; unknown: string[]; unplaced: string[] } {
  const unknown: string[] = [];
  const placed = new Set<string>();
  const out = text.replace(REGION, (whole, name: string) => {
    const part = parts.get(name);
    if (part === undefined) {
      unknown.push(name);
      return whole;
    }
    placed.add(name);
    return `<!-- audit:${name} -->\n${part}\n<!-- /audit:${name} -->`;
  });
  return { text: out, unknown, unplaced: [...parts.keys()].filter((k) => !placed.has(k)) };
}

/** A region's content in a ledger file, by name. */
export function regionTexts(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of text.matchAll(/<!-- audit:([a-z0-9: A-Za-z]+?) -->\n([\s\S]*?)\n?<!-- \/audit:\1 -->/g)) out.set(m[1]!, m[2]!);
  return out;
}

const cells = (row: string): string[] => row.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim());
const tableRows = (text: string): string[][] => text.split('\n').filter((l) => l.startsWith('|')).slice(2).map(cells);

/**
 * What of a generated part the session itself keeps current, the rest left out: the numbers that
 * follow what others write between two sessions (the owner's edits change a subtree's counts and
 * the order, his answers a list's, the exploring session's reports an exploration's standing).
 * Two texts with the same skeleton differ only in those.
 */
export function regionSkeleton(name: string, text: string): string {
  if (name.startsWith('subtrees ')) return [...text.split('\n').filter((l) => l.startsWith('**Pass 1') || l.startsWith('**An archive')).map((l) => l.replace(/ \d+ position\(s\).*$/, '')), ...tableRows(text).map((c) => `${c[0]} | ${c[2]}`), ...text.split('\n').filter((l) => l.startsWith('- '))].join('\n');
  if (name === 'order') return text.split('\n').map((l) => l.replace(/^\d+\.\s*/, '').replace(/\s*\(\d+\)(\s*\[[^\]]*\])?\s*$/, '')).sort().join('\n');
  if (name === 'lists') return tableRows(text).map((c) => c[0]).join('\n') || text;
  if (name === 'explored') return tableRows(text).map((c) => c.slice(0, 3).join(' | ')).join('\n') || text;
  if (name === 'base') return /\*\*[0-9a-f]+\*\*/.exec(text)?.[0] ?? text;
  return text;
}

export type RegionStand = 'current' | 'behind' | 'stale';

/**
 * A generated part as the file has it against what the script would write now. `behind`: it
 * differs only in what others have written since (see `regionSkeleton`), which is how a ledger
 * stands between two sessions and no failure: the exploring session pushes its reports, and the
 * owner his answers and edits, without touching this file. `stale`: the session's own state
 * (audit.json, a list added or removed, a batch applied) is not in it.
 */
export function regionStand(name: string, has: string, wanted: string): RegionStand {
  if (has === wanted) return 'current';
  return regionSkeleton(name, has) === regionSkeleton(name, wanted) ? 'behind' : 'stale';
}
