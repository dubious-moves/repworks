// Which explorer a script asks (PLAN.md §5.232): Lichess's (16 requests a minute, a token), or the
// owner's local index of Lichess games, q_extension's `explorerdb serve` (no token, no limit, his
// own machine). The core's local provider (core/explorer/providers.ts, §5.25) does the asking; this
// is what the scripts need around it: where the choice comes from, the check that the server
// answers before anything is asked (a script never falls back to Lichess on its own), the index's
// identity for the caches, and the words a report names its source with.
//
// The choice, the first that is given: a script's `--explorer`, the environment variable
// REPWORKS_EXPLORER, then (audit.ts only) audit.json's "explorer". The value is the server's address
// ("localhost:9337", "http://localhost:9337"), `lichess` for Lichess's, or `local:<index id>` for the
// answers a local index gave earlier, read from the cache alone (audit.ts --offline).
import { fenKey } from '../src/core/explorer/search.ts';
import { localAddress, localInfo, type Http, type LocalInfo } from '../src/core/explorer/providers.ts';

export const EXPLORER_ENV = 'REPWORKS_EXPLORER';

/** What was asked for, and where the choice came from (for the message when it fails). */
export type ExplorerSetting = { kind: 'lichess'; from: string } | { kind: 'local'; address: string; from: string } | { kind: 'cached'; id: string; from: string };

/** The choice from the places it may come from, the first given wins; Lichess when none is. */
export function explorerSetting(places: readonly { value: string | undefined; from: string }[]): ExplorerSetting {
  for (const p of places) {
    const v = (p.value ?? '').trim();
    if (!v) continue;
    if (/^lichess$/i.test(v)) return { kind: 'lichess', from: p.from };
    const cached = /^local:(.+)$/.exec(v);
    if (cached) return { kind: 'cached', id: cached[1]!, from: p.from };
    return { kind: 'local', address: localAddress(v), from: p.from };
  }
  return { kind: 'lichess', from: 'the default' };
}

/** The local index a script asks: its address ('' when read from the cache alone) and what /info says of it. */
export interface LocalIndex {
  address: string;
  id: string;
  /** The plies counted per game: a position past them has no moves in the index. */
  plies?: number;
  minGames?: number;
  games?: number;
  positions?: number;
  filter?: { speeds?: string[]; ratings?: number[] };
}

export type ExplorerSource = { kind: 'lichess' } | { kind: 'local'; index: LocalIndex };

/** The index from its /info answer. */
export function indexOf(address: string, info: LocalInfo): LocalIndex {
  const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
  const f = (info.filter ?? {}) as { speeds?: unknown; ratings?: unknown };
  const filter = {
    ...(Array.isArray(f.speeds) ? { speeds: f.speeds.map(String) } : {}),
    ...(Array.isArray(f.ratings) ? { ratings: f.ratings.map(Number) } : {}),
  };
  const out: LocalIndex = { address, id: String(info.id), filter };
  for (const k of ['plies', 'minGames', 'games', 'positions'] as const) {
    const v = num(info[k]);
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/** Why a local explorer can't be used, in words that say what to do; never "asking Lichess instead". */
export function notAnswering(address: string, why: string, from: string): string {
  return [
    `The local explorer at ${address} (${from}) does not answer: ${why}.`,
    'Nothing was asked of Lichess in its place. Start it on the machine that has the index (q_extension:',
    '`node tools/explorerdb.mjs serve <index> --port 9337`), or choose Lichess\'s explorer with --explorer lichess.',
  ].join('\n');
}

/**
 * The source a setting names, checked: a local server must answer /info as a local explorer, or this
 * throws with what to do. `cached` asks nothing: the id is the cache's key.
 */
export async function openSource(s: ExplorerSetting, http: Http): Promise<ExplorerSource> {
  if (s.kind === 'lichess') return { kind: 'lichess' };
  if (s.kind === 'cached') return { kind: 'local', index: { address: '', id: s.id } };
  try {
    return { kind: 'local', index: indexOf(s.address, await localInfo(http, s.address)) };
  } catch (e) {
    throw new Error(notAnswering(s.address, (e as Error)?.message ?? String(e), s.from));
  }
}

const n = (x: number) => x.toLocaleString('en');

/** The source as a report's settings name it: "Lichess's explorer (…)" or "the local index <id> (…)". */
export function sourceText(s: ExplorerSource): string {
  if (s.kind === 'lichess') return "Lichess's explorer (lichess.org, 16 requests a minute)";
  const i = s.index;
  const parts = [
    i.address ? `at ${i.address}` : 'its answers from the cache alone',
    i.games !== undefined ? `${n(i.games)} games` : '',
    i.filter?.speeds?.length ? `${i.filter.speeds.join('/')} ${(i.filter.ratings ?? []).join(',')}` : '',
    i.plies !== undefined ? `first ${i.plies} plies of each game` : '',
    i.minGames !== undefined ? `positions with ${i.minGames}+ games` : '',
    'no ratings',
  ].filter(Boolean);
  return `the local index ${i.id} (${parts.join(', ')})`;
}

/** What tells a local index's answers and reports from Lichess's: '' for Lichess (its keys stay as they were). */
export function sourceKey(s: ExplorerSource): string {
  return s.kind === 'local' ? `local:${s.index.id}` : '';
}

/** The cache key of a local index's answer: never one of Lichess's (`<fen>#<filter>`), never another index's. */
export function localCacheKey(id: string, fen: string, filterHash: string): string {
  return `local|${id}|${fenKey(fen)}#${filterHash}`;
}

/** The ply a position is at, from its FEN's move counter: (fullmoves - 1) * 2, plus one with Black to move. */
export function plyOf(fen: string): number {
  const parts = fen.trim().split(/\s+/);
  const full = Number(parts[5] ?? 1);
  return (Number.isFinite(full) && full > 0 ? full - 1 : 0) * 2 + (parts[1] === 'b' ? 1 : 0);
}

/**
 * Whether a local answer says nothing because the position is past what the index counted: it
 * keeps each game's first `plies` plies, so a position at that ply or later has no moves there (its
 * games are cut, `cut`), while Lichess's explorer has them. Such an answer is not "no games".
 */
export function pastIndex(raw: unknown, fen: string, plies: number | undefined): boolean {
  const j = (raw ?? {}) as { moves?: unknown[]; cut?: unknown };
  const moves = Array.isArray(j.moves) ? j.moves.length : 0;
  if (moves) return false;
  if (typeof j.cut === 'number' && j.cut > 0) return true;
  return plies !== undefined && plyOf(fen) >= plies;
}

/** What is not available from a local index, said the same way everywhere. */
export const NO_RATINGS = 'not available from the local index (it records no ratings)';
