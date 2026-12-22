// Idea links (PLAN.md §5.276), the pure part: which idea cards of a data repo's decks have a position
// on a repertoire study's lines (the cards the checklist already finds, §5.271), which have none
// (`unplaced`) and what a session can judge them by (the positions their explanation's lines reach in the
// repertoire, the other cards of their rule, links already written), and the links to add, checked.
import { Chess, type Position } from 'chessops/chess';
import { makeSan, parseSan } from 'chessops/san';
import { positionKey, positionKeyOf, type PositionKey } from '../../src/core/chess/positionKey.ts';
import { explanationOrigin, ideaDeck, makesIdeaCard, type Idea } from '../../src/core/ideas/cards.ts';
import { parseIdeaLinks, positionAfter, type IdeaLink } from '../../src/core/ideas/links.ts';
import { playedLines } from '../../src/core/repertoire/lines.ts';
import { ideaCard } from '../../src/core/progress/cards.ts';
import type { StudyChapters } from '../../src/core/repertoire/files.ts';
import { indexStudies, type RepertoireIndex } from '../../src/core/repertoire/index.ts';
import { header, type MoveNode } from '../../src/core/study/model.ts';
import { startPosition } from '../../src/core/study/tree.ts';

/** Moves from the start as movetext: "1. e4 c5 2. c3". */
export const movetext = (sans: readonly string[]) => sans.map((san, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${san}` : san)).join(' ');

export interface CardRow {
  deck: string;
  deckName: string;
  cid: string;
  name: string;
  kind: string;
  ruleNo?: string;
  /** Its own positions (a rule's pool: each) that the repertoire's lines reach, each as moves from the start. */
  at: string[];
  /** Positions its explanation's lines reach in the repertoire (the deepest of each line), as moves from the start. */
  lines: string[];
  /** Links already written for it. */
  linked: { at: string; why: string }[];
}

export interface Scan {
  study: { sid: string; name: string };
  positions: number;
  /** Cards with a position on the repertoire's lines: the checklist finds them. */
  placed: CardRow[];
  /** Cards with none, and not linked: a session decides where each belongs, or that none does. */
  unplaced: CardRow[];
  /** Cards with none, linked by a session. */
  linkedOnly: CardRow[];
  /** Links whose card is gone, or whose position is not in the repertoire any more. */
  stale: string[];
}

/** The studies a repertoire study's chapters of one side (or all) index to, with every position they reach. */
export function repertoireOf(studies: readonly StudyChapters[], sid: string, side?: 'white' | 'black') {
  const study = studies.find((s) => s.sid === sid);
  if (!study) return undefined;
  const chapters = side ? study.chapters.filter((c) => (header(c, 'Orientation') === 'black' ? 'black' : 'white') === side) : study.chapters;
  const index = indexStudies([{ sid, kind: 'repertoire', chapters }]);
  const keys = new Set<PositionKey>([positionKeyOf(Chess.default()), ...index.reached.keys()]);
  return { study, index, keys };
}

/** The shortest way from the start to a position the index reaches, as movetext. */
function wayTo(index: RepertoireIndex, key: PositionKey): string | undefined {
  if (key === positionKeyOf(Chess.default())) return '(the start)';
  const ways = (index.reached.get(key) ?? []).map((o) => o.path).sort((a, b) => a.length - b.length);
  return ways[0] && movetext(ways[0]);
}

/** Every card of the repo's decks: each chapter that makes one, enrolled or not, a rule's pool as one card. */
export function deckCards(studies: readonly StudyChapters[], deck?: string): { idea: Idea; deckName: string }[] {
  const wanted = studies.filter((s) => (deck ? s.sid === deck : true) && s.chapters.some(makesIdeaCard));
  const enrolled = new Set(wanted.flatMap((s) => s.chapters.filter(makesIdeaCard).map((c) => ideaCard(s.sid, c.id))));
  const names = new Map(wanted.map((s) => [s.sid, s.name]));
  return ideaDeck(enrolled, wanted).map((idea) => ({ idea, deckName: names.get(idea.sid)! }));
}

/** The deepest position of each line of a card's explanation that the repertoire reaches. */
function explanationReach(idea: Idea, keys: ReadonlySet<PositionKey>, index: RepertoireIndex): string[] {
  const start = startPosition(idea.chapter);
  const origin = explanationOrigin(idea.chapter);
  if (!start || !origin) return [];
  const out = new Set<string>();
  for (const text of idea.explanation) {
    for (const line of playedLines(text, start, origin)) {
      const all: Position[] = [...(line.lead?.positions ?? []), ...line.positions];
      for (let i = all.length - 1; i >= 0; i--) {
        const key = positionKeyOf(all[i]!);
        if (keys.has(key)) {
          const way = wayTo(index, key);
          if (way) out.add(way);
          break;
        }
      }
    }
  }
  return [...out];
}

export function scan(studies: readonly StudyChapters[], sid: string, opts: { side?: 'white' | 'black'; deck?: string; links?: readonly IdeaLink[] } = {}): Scan | undefined {
  const rep = repertoireOf(studies, sid, opts.side);
  if (!rep) return undefined;
  const links = opts.links ?? [];
  const cards = deckCards(studies, opts.deck);
  const out: Scan = { study: { sid, name: rep.study.name }, positions: rep.keys.size, placed: [], unplaced: [], linkedOnly: [], stale: [] };
  for (const { idea, deckName } of cards) {
    const at = (idea.pool ?? [idea]).map((i) => positionKey(i.fen)).filter((k) => rep.keys.has(k)).map((k) => wayTo(rep.index, k)!).filter(Boolean);
    const mine = links.filter((l) => l.deck === idea.sid && l.cid === idea.cid);
    const row: CardRow = {
      deck: idea.sid,
      deckName,
      cid: idea.cid,
      name: idea.name,
      kind: idea.kind,
      ...(header(idea.chapter, 'IdeaRuleNo')?.trim() ? { ruleNo: header(idea.chapter, 'IdeaRuleNo')!.trim() } : {}),
      at: [...new Set(at)],
      lines: at.length ? [] : explanationReach(idea, rep.keys, rep.index),
      linked: mine.map((l) => ({ at: l.at, why: l.why })),
    };
    if (at.length) out.placed.push(row);
    else if (mine.some((l) => rep.keys.has(l.key))) out.linkedOnly.push(row);
    else out.unplaced.push(row);
  }
  const have = new Set(cards.map((c) => `${c.idea.sid}/${c.idea.cid}`));
  for (const l of links) {
    if (!have.has(`${l.deck}/${l.cid}`)) out.stale.push(`${l.deck}/${l.cid} at "${l.at}": the card is not in the decks (a chapter deleted or no longer making a card)`);
    else if (!rep.keys.has(l.key)) out.stale.push(`${l.deck}/${l.cid} at "${l.at}": not a position of the repertoire's lines any more`);
  }
  return out;
}

/** What `scan` says, for a session to read. */
export function scanText(s: Scan): string {
  const rows = (r: CardRow) => {
    const lines = [`  ${r.deck}/${r.cid}  ${r.name}  [${r.kind}${r.ruleNo ? `, rule ${r.ruleNo}` : ''}]  (${r.deckName})`];
    for (const a of r.at) lines.push(`      at: ${a}`);
    for (const l of r.lines) lines.push(`      its explanation's lines reach: ${l}`);
    for (const l of r.linked) lines.push(`      linked at: ${l.at}${l.why ? ` — ${l.why}` : ''}`);
    return lines.join('\n');
  };
  const family = new Map<string, CardRow[]>();
  for (const r of [...s.placed, ...s.linkedOnly, ...s.unplaced]) if (r.ruleNo) family.set(`${r.deck}/${r.ruleNo}`, [...(family.get(`${r.deck}/${r.ruleNo}`) ?? []), r]);
  const withFamily = (r: CardRow) => {
    const same = r.ruleNo ? (family.get(`${r.deck}/${r.ruleNo}`) ?? []).filter((o) => o !== r) : [];
    const sits = same.flatMap((o) => o.at.slice(0, 2).map((a) => `${o.name} at ${a}`));
    return rows(r) + (sits.length ? `\n      its rule's other cards: ${sits.slice(0, 4).join('; ')}` : '');
  };
  return [
    `Idea cards against ${s.study.name} (${s.study.sid}): ${s.positions} positions on its lines`,
    `SUMMARY: ${s.placed.length} cards on its lines by a position of their own, ${s.linkedOnly.length} linked, ${s.unplaced.length} unplaced${s.stale.length ? `, ${s.stale.length} stale link(s)` : ''}`,
    ...(s.unplaced.length ? ['', `UNPLACED (${s.unplaced.length}): no position of the card is on these lines; a session judges where each belongs (links.ts add), or that none does`, ...s.unplaced.map(withFamily)] : []),
    ...(s.linkedOnly.length ? ['', `LINKED (${s.linkedOnly.length})`, ...s.linkedOnly.map(rows)] : []),
    ...(s.stale.length ? ['', 'STALE LINKS', ...s.stale.map((x) => `  ${x}`)] : []),
    ...(s.placed.length ? ['', `ON THE LINES (${s.placed.length}): the checklist finds these by their position`, ...s.placed.map(rows)] : []),
  ].join('\n');
}

/** Our moves at every position of a repertoire's chapters where we are to move, by position, in the order the chapters give them (the main move first). */
function ourMoves(study: StudyChapters): Map<PositionKey, string[]> {
  const out = new Map<PositionKey, string[]>();
  for (const c of study.chapters) {
    const mine = header(c, 'Orientation') === 'black' ? 'black' : 'white';
    const walk = (node: { children: readonly MoveNode[] }, pos: Position) => {
      const key = positionKeyOf(pos);
      for (const child of node.children) {
        const move = parseSan(pos, child.san);
        if (!move) continue;
        if (pos.turn === mine) out.set(key, [...new Set([...(out.get(key) ?? []), child.san])]);
        const after = pos.clone();
        after.play(move);
        walk(child, after);
      }
    };
    const start = startPosition(c);
    if (start) walk(c.root, start);
  }
  return out;
}

/**
 * Where the repertoire's own moves changed on a link's way since it was written (PLAN.md §5.309; the batch deck-ne2-2026-12-22:
 * two cards linked at 4... Bb4 for "bxc3 and Bd3, h4 and h5" still passed after 5. Bd3 became 5. Ne2): at each position of the
 * line up to the link's own where we move, and after each reply where the line ends on our move, our moves then and now.
 * The position still stands, so the link is no stale one; its reason may be. Main moves are compared: an alternative
 * added beside the same main move is no change.
 */
export function changedOnWay(then: StudyChapters, now: StudyChapters, at: string): { line: string; was: string[]; now: string[] }[] {
  const before = ourMoves(then);
  const after = ourMoves(now);
  const sans = at.replace(/\{[^}]*\}|\([^)]*\)/g, ' ').replace(/\d+\.(\.\.)?/g, ' ').split(/\s+/).filter(Boolean);
  const out: { line: string; was: string[]; now: string[] }[] = [];
  const look = (pos: Position, line: readonly string[]) => {
    const key = positionKeyOf(pos);
    const was = before.get(key);
    const is = after.get(key);
    if (was?.length && is?.length && was[0] !== is[0]) out.push({ line: line.length ? movetext(line) : 'the start', was, now: is });
  };
  const pos = Chess.default();
  for (let k = 0; ; k++) {
    look(pos, sans.slice(0, k));
    const move = k < sans.length ? parseSan(pos, sans[k]!) : undefined;
    if (!move) break;
    pos.play(move);
  }
  // The line ends on our move: our answers to the replies are the first thing below it.
  if (!before.has(positionKeyOf(pos)) && !after.has(positionKeyOf(pos))) {
    for (const [from, dests] of pos.allDests()) for (const to of dests) {
      const next = pos.clone();
      const reply = { from, to };
      const san = makeSan(pos, reply);
      next.play(reply);
      look(next, [...sans, san]);
    }
  }
  return out;
}

export interface NewLink {
  deck: string;
  cid: string;
  at: string;
  why: string;
}

/**
 * The links to add, checked against the repo: the card exists, `at` plays and is a position of the repertoire's
 * lines. Errors name each entry; nothing is added where there is one.
 */
export function checkNewLinks(studies: readonly StudyChapters[], sid: string, entries: readonly NewLink[]): { errors: string[]; links: NewLink[] } {
  const rep = repertoireOf(studies, sid);
  if (!rep) return { errors: [`no repertoire study ${sid}`], links: [] };
  const cards = new Set(deckCards(studies).map((c) => `${c.idea.sid}/${c.idea.cid}`));
  const errors: string[] = [];
  const links: NewLink[] = [];
  entries.forEach((e, i) => {
    const where = `entry ${i + 1} (${e.deck}/${e.cid} at "${e.at}")`;
    if (!cards.has(`${e.deck}/${e.cid}`)) return void errors.push(`${where}: no such card (a chapter of an idea deck that makes one; a rule's pool is linked by its rule card's chapter)`);
    const key = positionAfter(e.at);
    if (!key) return void errors.push(`${where}: the moves are illegal, or none`);
    if (!rep.keys.has(key)) return void errors.push(`${where}: that position is on none of ${rep.study.name}'s lines`);
    if (!e.why.trim()) return void errors.push(`${where}: say why in one sentence`);
    links.push({ deck: e.deck, cid: e.cid, at: e.at.trim(), why: e.why.trim() });
  });
  return { errors, links };
}

/** The file's links with new ones added, none twice (the same card at the same position keeps its reason). */
export function mergeLinks(existing: readonly IdeaLink[], added: readonly NewLink[]): NewLink[] {
  const out: NewLink[] = existing.map(({ deck, cid, at, why }) => ({ deck, cid, at, why }));
  const have = new Set(existing.map((l) => `${l.deck}/${l.cid}/${l.key}`));
  for (const a of added) {
    const key = positionAfter(a.at);
    if (key && have.has(`${a.deck}/${a.cid}/${key}`)) continue;
    if (key) have.add(`${a.deck}/${a.cid}/${key}`);
    out.push(a);
  }
  return out;
}

export { parseIdeaLinks };
