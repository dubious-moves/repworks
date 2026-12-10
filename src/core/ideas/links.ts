// Idea cards linked to positions of a repertoire study (PLAN.md §5.276). A card belongs to a
// checklist line when its own position is on the line's lines (§5.271), and also when a session
// has linked it to a position that is: `idea-links/<repertoire sid>.json`, written only by a session
// (`scripts/ideas/links.ts`) that judged a rule or idea relevant to a part of the repertoire its own
// positions don't show (a rule about the f8-bishop that holds in every Alapin line). Written in one
// stable form:
//   { "format": 1, "links": [ { "deck": "<deck study id>", "cid": "<chapter id>",
//       "at": "1. e4 c5 2. c3", "why": "one sentence" }, … ] }
// `at` is the moves from the start; the card is on every line that passes through that position, as
// if it stood there. An entry the app can't read (an illegal move, a bad id) is skipped and named;
// a file it can't read is never rewritten. Pure.
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { positionKeyOf, type PositionKey } from '../chess/positionKey.ts';
import { isId } from '../study/ids.ts';
import type { Parsed } from '../study/studyMeta.ts';

export interface IdeaLink {
  /** The idea deck's study, and the chapter that makes the card (a rule's pool: the rule's chapter). */
  deck: string;
  cid: string;
  /** The moves from the start to the position, as written. */
  at: string;
  why: string;
  key: PositionKey;
}

export interface IdeaLinksFile {
  links: IdeaLink[];
  /** Entries left out, and why. */
  problems: string[];
}

/** The position after moves written from the start ("1. e4 c5 2. c3", numbers optional); undefined when a move is illegal or none is given. */
export function positionAfter(moves: string): PositionKey | undefined {
  const sans = moves
    .replace(/\{[^}]*\}|\([^)]*\)/g, ' ')
    .replace(/\d+\.(\.\.)?/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (!sans.length) return undefined;
  const pos = Chess.default();
  for (const san of sans) {
    const move = parseSan(pos, san);
    if (!move) return undefined;
    pos.play(move);
  }
  return positionKeyOf(pos);
}

export function parseIdeaLinks(text: string): Parsed<IdeaLinksFile> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return { ok: false, errors: [`not JSON: ${String(error)}`] };
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ok: false, errors: ['not a JSON object'] };
  const o = raw as Record<string, unknown>;
  if (o['format'] !== 1) return { ok: false, errors: [`format must be 1, found ${JSON.stringify(o['format'])}`] };
  if (!Array.isArray(o['links'])) return { ok: false, errors: ['links must be a list'] };
  const out: IdeaLinksFile = { links: [], problems: [] };
  const seen = new Set<string>();
  o['links'].forEach((entry, i) => {
    const where = `links[${i}]`;
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return void out.problems.push(`${where}: not an object`);
    const e = entry as Record<string, unknown>;
    if (typeof e['deck'] !== 'string' || !isId(e['deck'])) return void out.problems.push(`${where}: deck must be a study id`);
    if (typeof e['cid'] !== 'string' || !/^[A-Za-z0-9]{8}$/.test(e['cid'])) return void out.problems.push(`${where}: cid must be a chapter id`);
    if (typeof e['at'] !== 'string') return void out.problems.push(`${where}: at must be moves from the start`);
    const key = positionAfter(e['at']);
    if (!key) return void out.problems.push(`${where}: at "${e['at']}" has an illegal move or none`);
    const id = `${e['deck']}/${e['cid']}/${key}`;
    if (seen.has(id)) return void out.problems.push(`${where}: the same card and position as an earlier entry`);
    seen.add(id);
    out.links.push({ deck: e['deck'], cid: e['cid'], at: e['at'].trim(), why: typeof e['why'] === 'string' ? e['why'].trim() : '', key });
  });
  return { ok: true, value: out };
}

/** The file in its one stable form. */
export function writeIdeaLinks(links: readonly Pick<IdeaLink, 'deck' | 'cid' | 'at' | 'why'>[]): string {
  return `${JSON.stringify({ format: 1, links: links.map((l) => ({ deck: l.deck, cid: l.cid, at: l.at, why: l.why })) }, null, 2)}\n`;
}
