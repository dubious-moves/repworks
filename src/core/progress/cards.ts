// Card IDs carry a kind letter (PLAN.md §4.4): `r|<positionKey>|<uci>` is a repertoire move.
// The storm (§5.41) adds `s|<positionKey>` (a storm position) and `z|<id>` (a Lichess puzzle, or a mined one: `sim-` and eight hex, §5.299);
// Phase 5 adds `p|key` (plan recall) and `m|…` (game mistakes); §5.70 `l|sid|cid|moves` (a line's mark);
// §5.128 `i|sid|cid` (an idea card: one chapter of an idea deck); §5.130 `t|sid` (a study's checklist);
// §5.175 `e|<positionKey>` (a course endgame: its score and removal); §5.260 `q|<w|b>|<positionKey>` (a
// route pool: the short ways into a position, one card); §5.321 `y|sid|<w|b>|moves` (a final test).
import type { PositionKey } from '../chess/positionKey.ts';

export type CardId = string & { readonly __brand: 'CardId' };

export const repertoireCard = (key: PositionKey, uci: string) => `r|${key}|${uci}` as CardId;

export const stormCard = (key: PositionKey) => `s|${key}` as CardId;
export const puzzleCard = (id: string) => `z|${id}` as CardId;

// Phase 5 (§5.53): a game item by mistake-lab's pid, a plan card by its position; and the
// positions and entries Phase 5's marks name.
export const gameCard = (pid: string) => `m|${pid}` as CardId;
export const planCard = (key: PositionKey) => `p|${key}` as CardId;
export const dismissCard = (key: PositionKey) => `d|${key}` as CardId;
export const historyCard = (id: string) => `h|${id}` as CardId;
export const practiceCard = (key: PositionKey) => `x|${key}` as CardId;
export const checklistCard = (key: PositionKey) => `c|${key}` as CardId;
/** A course endgame (§5.175, synced): its score and whether it is taken off the list, by the chapter start's position. */
export const courseCard = (key: PositionKey) => `e|${key}` as CardId;
/** A study's variation checklist (§5.130): its `checklist` events. */
export const checklistListCard = (sid: string) => `t|${sid}` as CardId;
/** A line of a chapter (§5.70), by its moves: `l|<sid>|<cid>|e4 c5 Nf3`. Its mark covers the lines that extend it. */
export const lineCard = (sid: string, cid: string, path: readonly string[]) => `l|${sid}|${cid}|${path.join(' ')}` as CardId;
/** A line card's parts, or undefined for any other card. */
export function parseLineCard(id: string): { sid: string; cid: string; path: string[] } | undefined {
  const m = /^l\|([^|]+)\|([^|]+)\|(\S+(?: \S+)*)$/.exec(id);
  return m ? { sid: m[1]!, cid: m[2]!, path: m[3]!.split(' ') } : undefined;
}
/** An idea card (§5.128): one chapter of an idea deck, by its study and chapter. */
export const ideaCard = (sid: string, cid: string) => `i|${sid}|${cid}` as CardId;
/** An idea card's study and chapter, or undefined for any other card. */
export function parseIdeaCard(id: string): { sid: string; cid: string } | undefined {
  const m = /^i\|([^|]+)\|([^|]+)$/.exec(id);
  return m ? { sid: m[1]!, cid: m[2]! } : undefined;
}
/**
 * A route pool (§5.260): the short routes of one side's repertoire into a position the study drills,
 * by the side (`w` or `b`) and the position where they meet. Older builds read its reviews as a card
 * no repertoire move has, and leave it out.
 */
export const poolCard = (side: 'white' | 'black', key: PositionKey) => `q|${side === 'white' ? 'w' : 'b'}|${key}` as CardId;
/** A route pool card's side and meeting position, or undefined for any other card. */
export function parsePoolCard(id: string): { side: 'white' | 'black'; key: PositionKey } | undefined {
  const m = /^q\|([wb])\|([^|]+)$/.exec(id);
  return m ? { side: m[1] === 'w' ? 'white' : 'black', key: m[2] as PositionKey } : undefined;
}
/**
 * A final test (§5.321): of a checklist line, by its moves from the start (UCI); of everything learned on a
 * study's side without them.
 */
export const testCard = (sid: string, side: 'white' | 'black', line: readonly string[] = []) => `y|${sid}|${side === 'white' ? 'w' : 'b'}|${line.join(',')}` as CardId;
/** A final test card's parts, or undefined for any other card. */
export function parseTestCard(id: string): { sid: string; side: 'white' | 'black'; line: string[] } | undefined {
  const m = /^y\|([^|]+)\|([wb])\|((?:[a-h][1-8][a-h][1-8][qrbn]?(?:,(?=.)|$))*)$/.exec(id);
  return m ? { sid: m[1]!, side: m[2] === 'w' ? 'white' : 'black', line: m[3] ? m[3].split(',') : [] } : undefined;
}
/** The rest of a card ID after its kind letter: `m|abc_17` → `abc_17`. */
export const cardBody = (id: string) => id.slice(id.indexOf('|') + 1);

export type ParsedCard = { kind: 'repertoire'; key: PositionKey; uci: string } | { kind: 'other'; letter: string };

export function parseCard(id: string): ParsedCard | undefined {
  const parts = id.split('|');
  if (parts[0] === 'r') {
    if (parts.length !== 3 || !parts[1] || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(parts[2] ?? '')) return undefined;
    return { kind: 'repertoire', key: parts[1] as PositionKey, uci: parts[2]! };
  }
  return parts.length >= 2 && parts[0] ? { kind: 'other', letter: parts[0] } : undefined;
}
