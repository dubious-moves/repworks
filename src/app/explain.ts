// Explain (PLAN.md §5.342): why a move is weak, or why it is best, in Claude's words, each sentence tested by Stockfish on
// this device. One explanation at a time, kept while the app is open. Claude is asked through the helper on this PC.
import { signal } from '@preact/signals';
import type { Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { positionKeyOf } from '../core/chess/positionKey.ts';
import type { Limits } from '../core/explain/limits.ts';
import { explain, NothingHeld, type Explained, type Step } from '../core/explain/run.ts';
import { beforeOf } from '../core/maia/history.ts';
import { askHelper, HELPER_ADDRESS, HELPER_MODELS, type HelperModel } from '../platform/claudeHelper.ts';
import { maiaElo, maiaPolicies } from './maia.ts';
import { analyseForGrade, endStormEngine } from './stormEngine.ts';
import { trainData } from './train.ts';

export interface ExplainPrefs {
  /** The Explain buttons are shown. */
  on: boolean;
  address: string;
  model: HelperModel;
}

const KEY = 'repworks-explain';
export const DEFAULT_EXPLAIN_PREFS: ExplainPrefs = { on: false, address: HELPER_ADDRESS, model: 'sonnet' };

function loadPrefs(): ExplainPrefs {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<ExplainPrefs>;
    return {
      on: p.on === true,
      address: typeof p.address === 'string' && p.address ? p.address : DEFAULT_EXPLAIN_PREFS.address,
      model: HELPER_MODELS.includes(p.model as HelperModel) ? p.model! : DEFAULT_EXPLAIN_PREFS.model,
    };
  } catch {
    return DEFAULT_EXPLAIN_PREFS;
  }
}

export const explainPrefs = signal<ExplainPrefs>(loadPrefs());

export function setExplainPrefs(patch: Partial<ExplainPrefs>): void {
  explainPrefs.value = { ...explainPrefs.peek(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(explainPrefs.peek()));
  } catch {
    // Storage refused: the choice holds for this page.
  }
}

export interface ExplainWhat {
  /** The positions from the start of the line to the one before the move, which comes last. */
  positions: readonly Position[];
  /** The move to explain (SAN); none: the best one there. */
  played?: string;
  /** The move is the reader's own. */
  you: boolean;
  /** Where the position before the move is on the analysis board. */
  path?: readonly string[];
}

export type ExplainState =
  | { kind: 'running'; key: string; what: ExplainWhat; step: Step; since: number }
  | { kind: 'done'; key: string; what: ExplainWhat; result: Explained; model: string; seconds: number; limits?: Limits }
  | { kind: 'failed'; key: string; what: ExplainWhat; message: string; dropped: Explained['dropped'] };

export const explaining = signal<ExplainState | undefined>(undefined);

const beforeMove = (w: ExplainWhat): Position => w.positions[w.positions.length - 1]!;
export const explainKey = (w: ExplainWhat): string => `${positionKeyOf(beforeMove(w))}|${w.played ?? ''}|${w.you ? 'you' : ''}`;

/** The repertoire's move there: the one played when it is one of them, else the first. */
function ownMove(before: Position, played: string | undefined): string | undefined {
  const own = trainData.peek()?.index.positions.get(positionKeyOf(before))?.own;
  const sans = own ? [...own.values()].map((at) => at[0]!.san) : [];
  const bare = (s: string) => s.replace(/[+#]/g, '');
  return sans.find((s) => played !== undefined && bare(s) === bare(played)) ?? sans[0];
}

const kept = new Map<string, Extract<ExplainState, { kind: 'done' }>>();
let run: AbortController | undefined;
let engineUsed = false;

/** How deep, and how long at most, a position is searched: several lines, and a claim's one line. */
const DEPTH = 18;
const LINES_MS = 5000;
const CLAIM_MS = 2500;
/** People's moves shown to Claude: the likeliest few, each at least this share. */
const LIKELY = { most: 5, share: 3 };

export async function startExplain(what: ExplainWhat): Promise<void> {
  stopExplain();
  const key = explainKey(what);
  const prefs = explainPrefs.peek();
  // Each model's own, so two can be compared.
  const keptKey = `${key}|${prefs.model}`;
  const known = kept.get(keptKey);
  if (known) return void (explaining.value = { ...known, what });
  const mine = (run = new AbortController());
  const since = performance.now();
  const before = beforeMove(what);
  const live = () => run === mine;
  explaining.value = { kind: 'running', key, what, step: 'looking', since };
  const elo = maiaElo.peek();
  let model = '';
  let limits: Limits | undefined;
  engineUsed = true;
  try {
    const result = await explain(
      { before, played: what.played, own: ownMove(before, what.played), elo, you: what.you },
      {
        search: async (fen, o) => {
          const a = await analyseForGrade(fen, o.lines ?? 1, DEPTH, (o.lines ?? 1) > 1 ? LINES_MS : CLAIM_MS, o.moves, 'ahead');
          mine.signal.throwIfAborted();
          return a?.lines ?? [];
        },
        likely: async (pos) => {
          const fen = makeFen(pos.toSetup());
          // The line that led here is known to the position before the move; past it, that position too.
          const line = fen === makeFen(before.toSetup()) ? what.positions : [...what.positions, pos];
          const read = await maiaPolicies(fen, [elo], beforeOf(line)).catch(() => null);
          mine.signal.throwIfAborted();
          return read?.[0]
            ?.slice(0, LIKELY.most)
            .map((m) => ({ san: m.san, share: Math.round(m.prob * 100) }))
            .filter((m) => m.share >= LIKELY.share);
        },
        claude: async (ask) => {
          const a = await askHelper(prefs.address, { ...ask, model: prefs.model }, mine.signal);
          model = a.model;
          limits = a.limits;
          return a.answer;
        },
        step: (step) => {
          const now = explaining.peek();
          if (live() && now?.kind === 'running') explaining.value = { ...now, step };
        },
      },
    );
    if (!live()) return;
    const done = { kind: 'done' as const, key, what, result, model, seconds: (performance.now() - since) / 1000, ...(limits ? { limits } : {}) };
    kept.set(keptKey, done);
    explaining.value = done;
  } catch (e) {
    if (!live()) return;
    explaining.value = { kind: 'failed', key, what, message: e instanceof Error ? e.message : String(e), dropped: e instanceof NothingHeld ? e.dropped : [] };
  } finally {
    if (live()) run = undefined;
  }
}

/** The explanation under way is given up (Claude stopped with it), or the one shown put away. */
export function stopExplain(): void {
  const was = run;
  run = undefined;
  was?.abort();
  explaining.value = undefined;
}

/** The analysis board left: the engine Explain started there, ended. The game cards end theirs themselves. */
export function endExplainEngine(): void {
  if (engineUsed) endStormEngine();
  engineUsed = false;
}
