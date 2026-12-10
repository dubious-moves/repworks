// The games on this device and their cards (PLAN.md §5.51–§5.54): the sources (the analyzer's games
// in the data repo's `games/` files, §5.163, read after every sync; mistake-lab's Gist, read-only;
// Lichess's own export; chess.com's archives where
// they answer a page), the games kept in IndexedDB, the items found in them, and the deck of game
// cards with today's queue. The cards' states come from the same replay as the repertoire's
// (trainData), so a review recorded here is a progress event like any other.
import { computed, effect, signal } from '@preact/signals';
import { readChesscomGame } from '../core/games/chesscom.ts';
import { deckOf, gameQueue, rankOf, withoutTimeTrouble, type DeckCard } from '../core/games/deck.ts';
import { extractGame, type GameItem } from '../core/games/extract.ts';
import { savedItems, type SavedItem } from '../core/games/saved.ts';
import { linkedCards, lineMistakes, lineQueue, lineQueueAll, type LineMistakes } from '../core/games/checklistMistakes.ts';
import { historyOf, type HistoryEntry } from '../core/games/practice.ts';
import { readGame, readGamesFile, resultFor, type GameRecord } from '../core/games/record.ts';
import { openingIndex, openingNameAt, type OpeningIndex } from '../core/games/openings.ts';
import { keyFen } from '../core/chess/positionKey.ts';
import { replay, type Replayed } from '../core/games/positions.ts';
import type { PositionKey } from '../core/chess/positionKey.ts';
import type { CardId } from '../core/progress/cards.ts';
import type { CardRank } from '../core/progress/events.ts';
import type { RepertoireIndex } from '../core/repertoire/index.ts';
import { openGamesStore, type GamesStore, type StoredGame } from '../platform/gamesStore.ts';
import { gistId, readGist } from '../platform/gist.ts';
import { classifyPath } from '../core/data/layout.ts';
import { parseGamesFile } from '../core/games/dataFile.ts';
import { localStore, recordEvent } from './state.ts';
import { dataVersion } from './sync.ts';
import { userGames } from '../platform/lichessGames.ts';
import { lichessToken } from './lichess.ts';
import { plansInDeck, startPlans } from './plans.ts';
import { decidingNow } from './time.ts';
import { dayOf, trainData } from './train.ts';

/* ------------------------------------------------------------------ settings on this device */

export type Since = 'all' | '3' | '6' | '12' | '24';
export interface GamesPrefs {
  /** mistake-lab's Gist (its ID), read for `mistakelab_games.json`. */
  gist: string;
  lichess: string;
  chesscom: string;
  /** mistake-lab's date filter: every game, or the last so many months. */
  since: Since;
  /** New game cards a day (§5.53). */
  newPerDay: number;
  /** Reschedule a card when its position is missed again in a later game (§5.59, mistake-lab's "Reschedule on relapse"). */
  recidAuto: boolean;
  filters: GameFilters;
}
export interface GameFilters {
  color: '' | 'white' | 'black';
  speed: string[];
  rated: '' | 'rated' | 'casual';
  platform: '' | 'lichess' | 'chesscom';
  hideTimeTrouble: boolean;
}
const PREFS_KEY = 'repworks-games';
const DEFAULT_PREFS: GamesPrefs = { gist: '', lichess: '', chesscom: '', since: 'all', newPerDay: 10, recidAuto: true, filters: { color: '', speed: [], rated: '', platform: '', hideTimeTrouble: false } };

function loadPrefs(): GamesPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Partial<GamesPrefs>;
    return { ...DEFAULT_PREFS, ...raw, filters: { ...DEFAULT_PREFS.filters, ...(raw.filters ?? {}) } };
  } catch {
    return DEFAULT_PREFS;
  }
}
export const gamesPrefs = signal<GamesPrefs>(loadPrefs());
export function setGamesPrefs(patch: Partial<GamesPrefs>): void {
  gamesPrefs.value = { ...gamesPrefs.value, ...patch };
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(gamesPrefs.value));
  } catch {
    // kept for this page only
  }
}

/* ------------------------------------------------------------------ the store, and what is read from it */

let store: GamesStore | undefined;
export const gamesStore = (): GamesStore => (store ??= openGamesStore());

export interface GameRow {
  game: GameRecord;
  source: StoredGame['source'];
  /** Every item found, the replaced mistakes included (the deck decides what is shown). */
  items: GameItem[];
}

/** The games kept, newest first, within the date filter; undefined until read. */
export const gameRows = signal<GameRow[] | undefined>(undefined);
/** The games kept, by id. */
export const gameById = computed(() => new Map((gameRows.value ?? []).map((r) => [r.game.id, r])));

const MONTH_MS = 30.44 * 86_400_000;
export function sinceCutoff(since: Since, now: number): number {
  return since === 'all' ? 0 : now - Number(since) * MONTH_MS;
}

/** The repertoire's moves at a position, either side's (mistake-lab's trie matches any). */
export function repertoireMoves(index: RepertoireIndex | undefined): (key: PositionKey, uci: string) => boolean {
  if (!index) return () => false;
  return (key, uci) => {
    const at = index.positions.get(key);
    return !!at && (at.own.has(uci) || at.opponent.has(uci));
  };
}

let stored: StoredGame[] = [];
/**
 * Whether the device's games have been read. Until then there are no rows, not an empty list: a
 * screen that deals from the rows (the cards' review, opened straight after a start) waits for
 * them, and one drawn between the start and the read would deal from no game at all.
 */
let storedRead = false;
async function readStored(): Promise<void> {
  try {
    stored = await gamesStore().games();
  } catch {
    stored = [];
  }
  storedRead = true;
  rebuild();
}

// Each game's items, kept while its record is the same object (a refresh that changes games reads
// them again). The repertoire's moves are left out afterwards, so a sync that changes the
// repertoire doesn't extract every game again: mistake-lab's own post-filter, which it runs when its
// trie loads after the extraction (its advantages are found before that filter too).
const extracted = new WeakMap<GameRecord, GameItem[]>();
/** A game's items as extracted, before the repertoire's moves are left out (recidivism reads these). */
export const itemsOf = (g: GameRecord) => {
  let items = extracted.get(g);
  if (!items) extracted.set(g, (items = extractGame(g).items));
  return items;
};

// Each game replayed once while its record is the same object (deviations, weak spots, recidivism).
const replays = new WeakMap<GameRecord, Replayed | null>();
export const playedOf = (g: GameRecord): Replayed | undefined => {
  let r = replays.get(g);
  if (r === undefined) replays.set(g, (r = replay(g) ?? null));
  return r ?? undefined;
};

function rebuild(): void {
  if (!storedRead) return;
  const cutoff = sinceCutoff(gamesPrefs.peek().since, Date.now());
  const isRep = repertoireMoves(trainData.peek()?.index);
  gameRows.value = stored
    .filter((s) => s.game.createdAt >= cutoff)
    .sort((a, b) => b.game.createdAt - a.game.createdAt)
    .map((s) => ({ game: s.game, source: s.source, items: itemsOf(s.game).filter((it) => it.kind !== 'mistake' || !isRep(it.key, it.uci)) }));
}

let started = false;
/** Reads the games kept on this device once, and again when the repertoire or the date filter changes. */
export function startGames(): void {
  if (started) return;
  started = true;
  startPlans();
  void readStored();
  let lastIndex: unknown;
  let lastSince: Since | undefined;
  effect(() => {
    const index = trainData.value?.index;
    const since = gamesPrefs.value.since;
    if (index === lastIndex && since === lastSince) return;
    lastIndex = index;
    lastSince = since;
    rebuild();
  });
  effect(() => {
    if (gameRows.value) keepDeckIds(gameDeck.value.map((c) => c.card));
  });
  // The data repo's games (§5.163): read at the start and after every sync that changed them.
  effect(() => {
    dataVersion.value;
    void importRepoGames().then(async (r) => {
      if (r.changed) await readStored();
    });
  });
}

let importingRepo: Promise<RepoRead> | undefined;
interface RepoRead {
  /** The repo's month files. */
  files: number;
  /** Month files read (those whose blob changed since the last read), games in them, and new or changed. */
  months: number;
  games: number;
  changed: number;
  /** Lines this version couldn't read. */
  unread: number;
}

/**
 * The data repo's `games/<YYYY-MM>.jsonl` files (§5.163) whose blob changed since they were last
 * read, into this device's games. Never written here: the converter is their only writer.
 */
export function importRepoGames(): Promise<RepoRead> {
  return (importingRepo ??= run().finally(() => (importingRepo = undefined)));
  async function run(): Promise<RepoRead> {
    const out: RepoRead = { files: 0, months: 0, games: 0, changed: 0, unread: 0 };
    const ls = localStore();
    if (!ls) return out;
    const shas = await ls.baseShas((path) => classifyPath(path).kind === 'games');
    const s = gamesStore();
    const seen = (await s.meta<Record<string, string>>('repo')) ?? {};
    out.files = shas.size;
    const changed = new Set([...shas].filter(([path, sha]) => seen[path] !== sha).map(([path]) => path));
    if (!changed.size) return out;
    const texts = await ls.read((path) => changed.has(path));
    const read: StoredGame[] = [];
    for (const text of texts.values()) {
      const f = parseGamesFile(text);
      out.unread += f.unread;
      for (const game of f.games) read.push({ game, source: 'repo' });
    }
    out.months = texts.size;
    out.games = read.length;
    out.changed = await s.putGames(read);
    await s.setMeta('repo', Object.fromEntries([...shas].filter(([path]) => texts.has(path) || seen[path] === shas.get(path))));
    return out;
  }
}

/* ------------------------------------------------------------------ the deck and today's queue */

/** The items saved on the site (§5.56): sequences and practice mistakes, from their events. */
export const savedDeck = computed<SavedItem[]>(() => {
  const data = trainData.value;
  return data ? savedItems(data.states.keys(), data.eventsOf) : [];
});

/** The practice games kept (§5.57), newest first, from their `played` events. */
/** The games' own explorer (§6, item 4): the games kept, indexed by position, built when first read. */
export const openings = computed<OpeningIndex>(() =>
  openingIndex(
    (gameRows.value ?? []).map((r) => {
      const [me, opp] = r.game.color === 'white' ? [r.game.white, r.game.black] : [r.game.black, r.game.white];
      return { id: r.game.id, color: r.game.color, result: resultFor(r.game), opening: r.game.opening, played: playedOf(r.game), rating: me.rating, opponentRating: opp.rating, platform: r.game.platform };
    }),
  ),
);

/** The opening name most of the games reaching this position carry (mistake-lab's `lookupOpeningName`), or ''. */
export function openingNameOf(fen: string): string {
  const k = keyFen(fen);
  return k && gameRows.peek() ? openingNameAt(openings.peek(), k.key) : '';
}

/** The explorer's position on the Games screen: the list shows only the games reaching it (none: every game). */
export const explorerAt = signal<{ fen: string; key: PositionKey; moves: string[] } | undefined>(undefined);

/** Whether a practice game passes through a position (its start or after any of its moves). */
export function historyReaches(h: HistoryEntry, key: PositionKey): boolean {
  if (keyFen(h.baseFen)?.key === key) return true;
  const r = replay({ initialFen: h.baseFen, moves: h.moves.map((m) => m.san) });
  return !!r && (r.finalKey === key || r.plies.some((p) => p.keyBefore === key));
}

export const practiceHistory = computed<HistoryEntry[]>(() => {
  const data = trainData.value;
  return data ? historyOf(data.states.keys(), data.eventsOf) : [];
});

/** The deck: every item shown, less the dropped (§5.53), with the saved items. */
export const gameDeck = computed<DeckCard[]>(() => {
  const rows = gameRows.value;
  const data = trainData.value;
  if (!rows) return [];
  const eventsOf = data ? data.eventsOf : () => [];
  return [
    ...deckOf(
      rows.map((r) => withoutTimeTrouble(r.items, gamesPrefs.value.filters.hideTimeTrouble)),
      savedDeck.value,
      eventsOf,
    ),
    ...plansInDeck.value.cards,
  ];
});

export function gameQueueNow(now: number = decidingNow()) {
  const data = trainData.value;
  const d = dayOf(now);
  return gameQueue(gameDeck.value, data?.states ?? new Map(), d, gamesPrefs.value.newPerDay, data ? (card) => rankOf(data.eventsOf(card)) : undefined);
}

/** The saved cards connected to a checklist line (§5.273), by its leaf key, the dropped left out. */
export function checklistCards(leaf: string): DeckCard[] {
  const data = trainData.value;
  const saved = savedDeck.value.filter((i) => i.checklist === leaf);
  return linkedCards(deckOf([], saved, data ? data.eventsOf : () => []), leaf);
}

/** How far a checklist line's saved mistakes are learned, now. */
export function checklistMistakesNow(leaf: string, now: number = decidingNow()): LineMistakes {
  return lineMistakes(checklistCards(leaf), trainData.value?.states ?? new Map(), dayOf(now));
}

/** The session over a checklist line's saved mistakes alone: due first, then every new one; `all` (§5.275) goes on to the rest. */
export function checklistQueueNow(leaf: string, now: number = decidingNow(), all = false): DeckCard[] {
  const data = trainData.value;
  const rank = data ? (card: string) => rankOf(data.eventsOf(card)) : undefined;
  if (all) return lineQueueAll(checklistCards(leaf), data?.states ?? new Map(), dayOf(now), rank);
  const q = lineQueue(checklistCards(leaf), data?.states ?? new Map(), dayOf(now), rank);
  return [...q.due, ...q.fresh];
}

/** A game or plan card's rank (§5.171): `normal` until one is set. */
export function cardRank(card: string): CardRank {
  const data = trainData.value;
  return data ? rankOf(data.eventsOf(card)) : 'normal';
}

/** An item saved into the game cards (a practice or storm mistake, a tactic, a sequence) at the priority chosen (§5.172). */
export async function recordSaved(card: string, item: Record<string, unknown>, rank: CardRank): Promise<void> {
  const t = new Date().toISOString();
  await recordEvent({ t, k: 'saved', card, item });
  if (rank !== 'normal') await recordEvent({ t, k: 'rank', card, p: rank });
}

/** Ranks a card; nothing is written when it already has that rank. */
export async function setCardRank(card: string, p: CardRank): Promise<void> {
  if (cardRank(card) === p) return;
  await recordEvent({ t: new Date().toISOString(), k: 'rank', card, p });
}

// The deck's cards kept on the device whenever the games are read (§5.158), so the home counts
// today's game cards without reading and extracting every game (about 0.8 s a thousand in Node).
const DECK_KEY = 'repworks-games-deck';
function readDeckIds(): string[] | undefined {
  try {
    const raw = JSON.parse(localStorage.getItem(DECK_KEY) ?? 'null') as unknown;
    return Array.isArray(raw) && raw.every((x) => typeof x === 'string') ? raw : undefined;
  } catch {
    return undefined;
  }
}
const deckIds = signal<string[] | undefined>(readDeckIds());
function keepDeckIds(ids: string[]): void {
  const was = deckIds.peek();
  if (was && was.length === ids.length && was.every((x, i) => x === ids[i])) return;
  deckIds.value = ids;
  try {
    localStorage.setItem(DECK_KEY, JSON.stringify(ids));
  } catch {
    // counted on this page only
  }
}

/**
 * Today's game cards for the home (§5.158): from the deck itself once the games are read, else
 * from the deck's cards as last kept; undefined before the Games screen has ever been opened.
 */
export function gameCountsNow(now: number = decidingNow()): { due: number; fresh: number } | undefined {
  const data = trainData.value;
  if (!data) return undefined;
  if (gameRows.value) {
    const q = gameQueueNow(now);
    return { due: q.due.length, fresh: q.fresh.length };
  }
  const ids = deckIds.value;
  if (!ids) return undefined;
  const q = gameQueue(
    ids.map((card) => ({ card: card as CardId })),
    data.states,
    dayOf(now),
    gamesPrefs.value.newPerDay,
  );
  return { due: q.due.length, fresh: q.fresh.length };
}

/* ------------------------------------------------------------------ refreshing from the sources */

export interface RefreshState {
  running: boolean;
  /** What was read, or what went wrong, one line per source. */
  lines: string[];
  at?: number;
}
export const refreshState = signal<RefreshState>({ running: false, lines: [] });

const say = (lines: string[], running = true) => (refreshState.value = { running, lines: [...lines], at: Date.now() });

/** Reads every source set up on this device; what each said goes in `refreshState`. */
export async function refreshGames(): Promise<void> {
  if (refreshState.value.running) return;
  const prefs = gamesPrefs.value;
  const lines: string[] = [];
  say(lines);
  const s = gamesStore();
  let changed = 0;

  // The data repo's games (§5.163): no setup, read whenever its files changed.
  try {
    const repo = await importRepoGames();
    changed += repo.changed;
    if (!repo.months && repo.files) lines.push('Data repo: unchanged since the last read.');
    if (repo.months) lines.push(`Data repo: ${repo.games} games in ${repo.months} month file(s) read, ${repo.changed} new or changed${repo.unread ? `, ${repo.unread} line(s) unreadable` : ''}.`);
  } catch (error) {
    lines.push(`Data repo: ${error instanceof Error ? error.message : String(error)}`);
  }
  const fromRepo = stored.some((g) => g.source === 'repo') || changed > 0;

  const gist = gistId(prefs.gist);
  if (prefs.gist.trim() && !gist) lines.push('Gist: that isn’t a gist’s ID or address.');
  if (gist) {
    try {
      const meta = await s.meta<{ id: string; etag?: string }>('gist');
      const read = await readGist(gist, meta?.id === gist && meta.etag ? { etag: meta.etag } : {});
      if (read.status === 'unchanged') lines.push('Gist: unchanged since the last read.');
      else {
        const text = await read.text('mistakelab_games.json');
        if (text === undefined) lines.push('Gist: it has no mistakelab_games.json.');
        else {
          const file: unknown = JSON.parse(text);
          const { games, problems } = readGamesFile(file, [prefs.lichess, prefs.chesscom].filter(Boolean));
          const n = await s.putGames(games.map((game) => ({ game, source: 'gist' as const })));
          changed += n;
          lines.push(`Gist: ${games.length} games read, ${n} new or changed${problems.length ? `, ${problems.length} unreadable` : ''}.`);
          await s.setMeta('gist', { id: gist, ...(read.etag ? { etag: read.etag } : {}) });
        }
      }
    } catch (error) {
      lines.push(`Gist: ${error instanceof Error ? error.message : String(error)}`);
    }
    say(lines);
  }

  const name = prefs.lichess.trim();
  if (name) {
    try {
      const newest = stored.filter((g) => g.game.platform === 'lichess').reduce((m, g) => Math.max(m, g.game.createdAt), 0);
      const since = newest || sinceCutoff(prefs.since, Date.now()) || undefined;
      const token = lichessToken();
      const { games } = await userGames({ name, max: 300, ...(since ? { since } : {}), ...(token ? { token } : {}) });
      const names = new Set([name.toLowerCase(), prefs.chesscom.toLowerCase()].filter(Boolean));
      const read = games.map((g) => readGame(g, names)).flatMap((r) => (r.ok ? [{ game: r.game, source: 'lichess' as const }] : []));
      const n = await s.putGames(read);
      changed += n;
      lines.push(`Lichess: ${read.length} new games${read.length === 300 ? ' (the newest 300: refresh again for more)' : ''}.`);
    } catch (error) {
      lines.push(`Lichess: ${error instanceof Error ? error.message : String(error)}`);
    }
    say(lines);
  }

  const cc = prefs.chesscom.trim();
  if (cc) {
    try {
      const res = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(cc.toLowerCase())}/games/archives`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const archives = ((await res.json()) as { archives?: string[] }).archives ?? [];
      const read: StoredGame[] = [];
      for (const url of archives.slice(-2)) {
        const month = await fetch(url);
        if (!month.ok) continue;
        for (const g of ((await month.json()) as { games?: unknown[] }).games ?? []) {
          const game = readChesscomGame(g, cc);
          if (game) read.push({ game, source: 'chesscom' });
        }
      }
      const n = await s.putGames(read);
      changed += n;
      lines.push(`chess.com: ${read.length} games in the last two months, ${n} new.`);
    } catch {
      lines.push('chess.com: its archives didn’t answer this page (most likely they don’t allow other sites); its games come through the analyzer.');
    }
  }

  if (!gist && !name && !cc && !fromRepo) lines.push('Nothing set up yet: enter mistake-lab’s gist, a Lichess name or a chess.com name, or convert the analyzer’s games into the data repo.');
  if (changed) await readStored();
  say(lines, false);
}

/** Forgets every game on this device (they come back with the next refresh). */
export async function forgetGames(): Promise<void> {
  await gamesStore().clear();
  await readStored();
}
