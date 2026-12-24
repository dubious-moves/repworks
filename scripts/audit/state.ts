// A study's audit state (PLAN.md §5.219): `notes/<study id>/audit.json` in the data repo, the one
// file the session keeps by hand; the ledger's tables and the checks' targets are read from it.
// Pure: text in, the state or the reasons it can't be read.
import { copiedErrors, type CopyRecord } from './copied.ts';

export interface OwnerFile {
  /** A PGN file in the notes folder: the owner's own chapter as he first gave it. */
  file: string;
  /** Moves and comments of his that are gone with his agreement: more than this is a loss to explain. */
  missingMoves: number;
  missingComments: number;
}

/**
 * Pass 1 of a chapter, its moves (PLAN.md §5.231): every move of ours screened and the flagged ones
 * judged, the whole chapter at once. `todo` (or absent): not done; `open`: done, its review list
 * open with the owner; `done`: his answers merged. A chapter's subtrees come to pass 2, their
 * structure, only when its pass 1 is done.
 */
export interface MovesState {
  state: 'todo' | 'open' | 'done';
  batch?: string;
  note?: string;
}

export interface ChapterState {
  /** The plies a subtree's name has: 6 for "1. Nc3 d5 2. d4 Nf6 3. Bf4 c5"; 0 for the chapter as one subtree. */
  depth: number;
  owner?: OwnerFile[];
  /** Pass 1, the moves; absent: not done. */
  moves?: MovesState;
  /**
   * An archive (PLAN.md §5.310): a record of what a chapter was, not audited. `status` and the ledger leave it out of what is
   * left to do, `check` out of the audit's targets. Set and taken off by `audit.ts archive`, never by hand.
   */
  archive?: true;
}

/** Whether a chapter is an archive: a record, not audited. */
export const isArchive = (state: Pick<AuditState, 'chapters'>, cid: string): boolean => state.chapters[cid]?.archive === true;

export interface SubtreeState {
  /**
   * Pass 2, the structure (PLAN.md §5.231; before 2026-11-29 the whole audit of the subtree):
   * `closed`: audited and accepted (pass 2 is applied without item-by-item review, so it is closed
   * once pushed, unless something of it waits for his answer, as a drilled line to be made shorter does since §5.325).
   * `open`: audited, the owner's review open. `todo`: not audited.
   */
  state: 'closed' | 'open' | 'todo';
  /** The batch that audited it. */
  batch?: string;
  /** What the ledger says about it. */
  note?: string;
}

/**
 * How one batch's review came out (§5.220): counted by `audit.ts tally` from the list and the
 * owner's answers when they are merged, before the list is removed. Positions as the panel counts
 * them. A number that is not known (a batch from before the tally, taken from the old session's
 * journal) is left out.
 */
export interface BatchTally {
  /** The list's name, or the batch's. */
  name: string;
  title?: string;
  /** The day its answers were merged (YYYY-MM-DD). */
  date: string;
  positions?: number;
  ok?: number;
  no?: number;
  /** A note alone. */
  notes?: number;
  /** Positions he edited himself in the chapter: the commit that moved the chapter on from them was not a session's (§5.227). */
  edited?: number;
  /**
   * Positions a session moved the chapter on from before he answered (a later batch stacked on
   * the list): not his correction, and not counted in `edited` (§5.227). Absent from tallies made
   * before 2026-11-29, whose `edited` counted them too.
   */
  sessionEdited?: number;
  /** Not answered when merged. */
  open?: number;
  /** Positions marked "look first", and those of them he corrected (a No, a note, his own edit). */
  first?: number;
  firstCorrected?: number;
  /** `journal`: not counted by the tool, taken from the old session's journal. */
  source?: 'journal';
  note?: string;
}

/** An exploration of ChessDB asked for (§5.220): a subtree, or a chapter (`line` empty), and the session started for it. */
export interface ExploreAsked {
  name: string;
  chapter: string;
  line: string;
  started: string;
  session?: string;
}

/**
 * A question about a card of the idea deck that is open with the owner: a mark that sits at its
 * limit (engines put it on both sides), a line that differs from the repertoire. It is his deck,
 * so such a thing is asked, never recorded as "known" by a session. The deck check names every
 * open question on each run, and a warning of its own that holds `match` is that question, not a
 * miss; when he has answered, the card is changed or the question taken out.
 */
export interface DeckQuestion {
  /** Words of the deck check's own line about it: the card's name and the move ("8. Trade on d6 before castling long: O-O-O?!"). */
  match: string;
  /** The question as he will read it, with its numbers and a recommendation. */
  text: string;
  /** The review list it was asked in, once it has been. */
  asked?: string;
}

export interface AuditState {
  v: 1;
  /** The study's id. */
  study: string;
  chapters: Record<string, ChapterState>;
  /**
   * The order in which chapters are audited, as chapter ids, the first first (the owner, 2026-11-29:
   * "complete the main Jobava chapter before focusing on other chapters"). A later chapter's subtrees
   * come only after every subtree of the earlier ones is no longer to do; a chapter not named comes
   * after the named ones, in the study's order. Absent: every chapter's subtrees together (§5.228).
   */
  order?: string[];
  /** By chapter id, then by the subtree's line as the ledger writes it ("1. Nc3 d5 2. d4 Nf6 3. Bf4 c5"). */
  subtrees: Record<string, Record<string, SubtreeState>>;
  /** What every check must give; a check with no target here must give 0. */
  targets: { parenProse?: number; continuedTwice?: number; singlesMany?: number; routesOverMax?: number; twoMoves?: number; engineOnly?: number; lostRows?: number; drilledShown?: number; otherMove?: number };
  /**
   * The idea deck checked against the study after every batch. `engine`: the Stockfish its moves
   * are graded with, `lite18` (the vendored build, the same file on every machine) unless the
   * study asks for `sf19` or `native` (the binary STOCKFISH names, which differs by machine).
   * `questions`: what is open with the owner about a card (see `DeckQuestion`). `cards` (the deck's
   * cap, cv.ts's `--cards` and `--max-cards`) and `rare` (its floor, `--rare`, a percentage) are the
   * owner's word for one deck; left out, the deck's size is set by coverage (§5.246). `chapters`:
   * the chapter ids of this study the deck is made for, read alone (in the study's order), with the
   * move orders they only note as transposing counted by the explorer's shares; left out, every
   * chapter merged, as before.
   */
  deck?: { study: string; cards?: number; rare?: number; floor?: 'none'; depth: number; known?: string; engine?: 'lite18' | 'sf19' | 'native'; questions?: DeckQuestion[]; chapters?: string[] };
  /**
   * The flags every run of scripts/practical.ts for this study carries (the owner's settings for
   * choosing moves, from rules.md), beyond the positions, the cache, the output and the depth:
   * `audit.ts practical` passes them, so a run can't be made without one.
   */
  practical?: string[];
  /**
   * The explorer every command of the study asks (PLAN.md §5.232) unless `--explorer` or the
   * environment variable REPWORKS_EXPLORER says otherwise: a local explorer's address
   * ("localhost:9337", q_extension's `explorerdb serve`) or "lichess". Absent: Lichess's.
   */
  explorer?: string;
  /**
   * The width rule's numbers (rules.md section 3, PLAN.md §5.238), read by `audit.ts judge`: under
   * `narrow`% at its position a reply is never drilled for difficulty alone; `narrow`% to under
   * `wide`% only where reached 1 in `oneIn` games or more. Absent, 5, 10 and 5000. `keep`: lines from
   * move 1 (a reply or a move of ours) he keeps drilled whatever the rule says, with all below them.
   * `floor` (PLAN.md §5.239): a reply reached 1 in `floor` games or more is never narrow by the rule
   * (judged as before it); absent, no floor.
   */
  width?: { narrow?: number; wide?: number; oneIn?: number; floor?: number; keep?: string[] };
  /**
   * The measure's bars (rules.md section 3, PLAN.md §5.240): `hard`, a reply whose hardest of our next
   * three moves is hard is drilled for that from 1 in `hard` games (the owner, 2026-12-01: 5000). Absent,
   * 5000. `audit.ts --hard-bar N` tries another for one run. `practical` (PLAN.md §5.313): Practical rating our move 5 or
   * more above every other one drills a reply only where that move is met 1 in `practical` games or more; met more rarely
   * it decides nothing, and the row is a session's call. Absent, 5000; `--practical-bar N`.
   */
  bars?: { hard?: number; practical?: number };
  /**
   * What the limits on rarity and width do (PLAN.md §5.316): the hard bar, the mid bar and `width`. Absent or `inform` (the
   * owner, 2026-12-23): numbers on the judge's rows, never a cut or a refusal by themselves. `decide`: they make a reply a
   * clickable line, as before, for a study whose rules rest on that.
   */
  limits?: 'inform' | 'decide';
  /**
   * How his moves are read (PLAN.md §5.258): `absolute: true` keeps his deeper lines for being his (§5.241, §5.242), as
   * before 2026-12-06; absent or false (the owner, 2026-12-06: "Don't treat any of "my moves" as absolute unless we've
   * discussed them"), only the ones discussed are, and the rest are judged as a session's, each change listed apart.
   */
  his?: { absolute?: boolean };
  /**
   * The floor of `judge --check`'s "likely replies at a line's last move in no line" (PLAN.md §5.242): `oneIn`, a
   * reply reached 1 in this many games or more is listed; rarer ones are counted only. Absent, 20,000 (what the
   * batches of 2026-12-01 used).
   */
  likely?: { oneIn?: number };
  /**
   * Pass 1's screen (PLAN.md §5.256): `practicalGap`, another candidate this many points or more above our move at Practical
   * d3 flags it (`PRACTICAL`). Absent, 3. `audit.ts moves --practical-gap N` tries another for one run.
   */
  screen?: {
    practicalGap?: number;
    /** The siblings' move this many points or more above ours at d3 flags it (`SIBLING`, PLAN.md §5.259). Absent, 1. */
    siblingGap?: number;
    /** GAMES DISAGREE's bars (PLAN.md §5.259): points, games each, standard errors. Absent, 1, 100 and 2. */
    gamesDisagree?: { points?: number; games?: number; z?: number };
    /**
     * The d3 screen's rows of a batch folder's kept report reused when they are at most this many days old (PLAN.md §5.266):
     * absent, 14; 0, no age limit. `audit.ts moves --reuse-days N` for one run, `--no-reuse` for none.
     */
    reuseDays?: number;
  };
  /**
   * The scan for alternatives (PLAN.md §5.284, `audit.ts alternatives`): positions of ours from move `fromMove` where another
   * move is within `practicalGap` points at Practical and `sfGap` pawns at Stockfish. Absent, 7, 2 and 0.15; the flags
   * `--from-move`, `--practical-gap`, `--sf-gap` for one run.
   */
  alternatives?: { fromMove?: number; practicalGap?: number; sfGap?: number };
  /**
   * The numbers `audit.ts grow` chooses a move by (PLAN.md §5.289, grow.ts GROW_DEFAULTS): Practical within `close` points is
   * a close call (3); a named candidate up to `contend` behind at depth 5 is still asked at depth 7 (5); an engine is
   * clearly for a move from `engineGap` centipawns (30); a pick on under `few` games gives way to one on `many` or more
   * (10, 50), never one on under `thin` (20; deep mode's shares are Maia's under it, and `compare` reads no win rate on fewer;
   * the owner, 2026-12-16); at most `contenders` go to depth 7 (5). Absent, those. `risk` (risk.ts RISK_DEFAULTS; the owner, 2026-12-15):
   * a reply of `share` (0.1) or more is common, or of `minShare` (0.05) where reached at the lowest bar; a move is clearly
   * safer when its worst common reply is `margin` (3) points above another's that is under `bad` (50), which is also what
   * `compare` counts under; `good` (53) is only counted in grow.md; trap-driven where one reply carries more than `part` (0.5) of the edge and is `spread` (10) above another common reply under `bad`.
   * `cdbTie` (the owner, 2026-12-21): of the rows within `close` of the top, ChessDB's best is taken where it leads ours by
   * `gap` centipawns (15), `gapBad` (10) where ChessDB has its best at 0.00 or under, and Stockfish has it not `engineGap` below.
   */
  /**
   * The depth check of `compare` (PLAN.md §5.308; the owner, 2026-12-21: "It doesn't cover nearly the same depth as Bd3"):
   * two systems are of unequal depth below a decision where the median reach of their line ends is more than `reach` times
   * apart (2), or their median line end more than `moves` moves apart (1). Absent: those numbers.
   */
  compare?: { depth?: { reach?: number; moves?: number } };
  grow?: { close?: number; contend?: number; engineGap?: number; few?: number; many?: number; thin?: number; contenders?: number; risk?: { share?: number; minShare?: number; margin?: number; good?: number; bad?: number; spread?: number; part?: number; refuteGap?: number; refuteAt?: number; refuteWithin?: number }; sharp?: { only?: number; tactic?: number }; conflict?: { rate?: number; flag?: number }; cdbTie?: { gap?: number; gapBad?: number } };
  /**
   * The line ends' bars (PLAN.md §5.243, `audit.ts ends`): an end is BAD where our side scores under `bad`% in the games
   * there on `minGames` games or more; the prepared score is decent from `prepared`%. Absent, 50, 100 and 52.
   */
  ends?: { bad?: number; minGames?: number; prepared?: number };
  /**
   * Lines from move 1 at or below which no command judges (PLAN.md §5.243): the owner's work in progress. `ends` and
   * `siblings` list what lies there apart; `judge` keeps it as it stands (`UNTOUCHED`), `judge --check` counts nothing
   * there, `moves` flags nothing there.
   */
  untouched?: string[];
  /**
   * The lines a session copied into a chapter from another (PLAN.md §5.309): each move of them reads as its author's where it
   * came from. Written by `apply` (the ops' `copied`), `put-chapter`, `add-chapters` and `audit.ts copied`.
   */
  copied?: CopyRecord[];
  /** Replies the owner decided not to drill, as full lines: a gap scan skips them. */
  exceptions: string[];
  /** Lines to examine when their subtree is audited, each with why. */
  flags: { line: string; note: string }[];
  /** Each batch's review as it came out, oldest first: written by `audit.ts tally`. */
  batches?: BatchTally[];
  /** The explorations of ChessDB asked for, oldest first: written by `audit.ts explore-start`. */
  explored?: ExploreAsked[];
}

/** What `audit.ts practical` gives itself: not to be fixed in audit.json. */
const PRACTICAL_OWN = ['--positions', '--cache', '--out', '--depth', '--ort-node', '--moves', '--candidates', '--report', '--explorer'];

export type ReadState = { ok: true; state: AuditState } | { ok: false; errors: string[] };

export function parseAuditState(text: string): ReadState {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    return { ok: false, errors: [`not JSON: ${String(e)}`] };
  }
  const errors: string[] = [];
  const o = raw as Partial<AuditState> | null;
  if (typeof o !== 'object' || o === null || Array.isArray(o)) return { ok: false, errors: ['not a JSON object'] };
  if (o.v !== 1) errors.push(`v must be 1, found ${JSON.stringify(o.v)}`);
  if (typeof o.study !== 'string' || !/^[A-Za-z0-9]{8}$/.test(o.study)) errors.push('study must be a study id');
  const isMap = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
  if (!isMap(o.chapters)) errors.push('chapters must be an object, a chapter id to its settings');
  else {
    for (const [cid, c] of Object.entries(o.chapters)) {
      if (!isMap(c) || !Number.isInteger(c['depth']) || (c['depth'] as number) < 0) errors.push(`chapters.${cid}.depth must be a whole number of plies`);
      if (isMap(c) && c['moves'] !== undefined && (!isMap(c['moves']) || !['todo', 'open', 'done'].includes(c['moves']['state'] as string))) errors.push(`chapters.${cid}.moves.state must be todo, open or done`);
      if (isMap(c) && c['archive'] !== undefined && c['archive'] !== true) errors.push(`chapters.${cid}.archive must be true, or not there (audit.ts archive sets it)`);
      for (const f of (isMap(c) && Array.isArray(c['owner']) ? c['owner'] : []) as Partial<OwnerFile>[]) {
        if (typeof f.file !== 'string' || !Number.isInteger(f.missingMoves) || !Number.isInteger(f.missingComments)) errors.push(`chapters.${cid}.owner: each needs file, missingMoves and missingComments`);
      }
    }
  }
  if (!isMap(o.subtrees)) errors.push('subtrees must be an object, a chapter id to its subtrees');
  else {
    for (const [cid, list] of Object.entries(o.subtrees)) {
      if (!isMap(list)) {
        errors.push(`subtrees.${cid} must be an object, a line to its state`);
        continue;
      }
      for (const [line, s] of Object.entries(list)) if (!isMap(s) || !['closed', 'open', 'todo'].includes(s['state'] as string)) errors.push(`subtrees.${cid}["${line}"].state must be closed, open or todo`);
    }
  }
  if (!isMap(o.targets)) errors.push('targets must be an object');
  if (o.order !== undefined) {
    if (!Array.isArray(o.order) || !o.order.every((x) => typeof x === 'string')) errors.push('order must be a list of chapter ids, the first audited first');
    else {
      for (const cid of o.order) if (isMap(o.chapters) && !(cid in o.chapters)) errors.push(`order names ${cid}, which is not in chapters`);
      if (new Set(o.order).size !== o.order.length) errors.push('order names a chapter twice');
    }
  }
  if (!Array.isArray(o.exceptions) || !o.exceptions.every((x) => typeof x === 'string')) errors.push('exceptions must be a list of lines');
  if (o.width !== undefined) {
    const w = o.width as Record<string, unknown>;
    const pct = (k: string) => w[k] === undefined || (typeof w[k] === 'number' && (w[k] as number) >= 0 && (w[k] as number) <= 100);
    if (!isMap(o.width) || !pct('narrow') || !pct('wide') || !(w['oneIn'] === undefined || (typeof w['oneIn'] === 'number' && (w['oneIn'] as number) > 0)) || !(w['floor'] === undefined || (typeof w['floor'] === 'number' && (w['floor'] as number) > 0))) errors.push('width must be { narrow, wide (percent), oneIn, floor (1 in this many games), keep (lines) }, each optional');
    else if ((w['narrow'] as number | undefined ?? 5) > (w['wide'] as number | undefined ?? 10)) errors.push('width.narrow must not be above width.wide');
    if (isMap(o.width) && w['keep'] !== undefined && (!Array.isArray(w['keep']) || !(w['keep'] as unknown[]).every((x) => typeof x === 'string' && x.trim() !== ''))) errors.push('width.keep must be a list of lines from move 1');
  }
  if (o.his !== undefined && (!isMap(o.his) || !((o.his as Record<string, unknown>)['absolute'] === undefined || typeof (o.his as Record<string, unknown>)['absolute'] === 'boolean'))) errors.push('his must be { absolute (true or false) }');
  if (o.limits !== undefined && o.limits !== 'inform' && o.limits !== 'decide') errors.push('limits must be "inform" (the bars and the width rule are numbers only, the default) or "decide"');
  if (o.bars !== undefined) {
    const b = o.bars as Record<string, unknown>;
    const oneIn = (k: string) => b[k] === undefined || (typeof b[k] === 'number' && (b[k] as number) >= 1);
    if (!isMap(o.bars) || !oneIn('hard') || !oneIn('practical')) errors.push('bars must be { hard, practical (each 1 in this many games, 1 or more) }, each optional');
  }
  if (o.likely !== undefined && (!isMap(o.likely) || !((o.likely as Record<string, unknown>)['oneIn'] === undefined || (typeof (o.likely as Record<string, unknown>)['oneIn'] === 'number' && ((o.likely as Record<string, unknown>)['oneIn'] as number) >= 1)))) errors.push('likely must be { oneIn (1 in this many games, 1 or more) }');
  if (o.screen !== undefined) {
    const sc = o.screen as Record<string, unknown>;
    const above = (v: unknown, lo: number, strict: boolean) => v === undefined || (typeof v === 'number' && (strict ? v > lo : v >= lo));
    const gd = sc['gamesDisagree'] as Record<string, unknown> | undefined;
    if (!isMap(o.screen) || !above(sc['practicalGap'], 0, true) || !above(sc['siblingGap'], 0, true) || !above(sc['reuseDays'], 0, false) || !(gd === undefined || (isMap(gd) && above(gd['points'], 0, true) && above(gd['games'], 1, false) && above(gd['z'], 0, false))))
      errors.push('screen must be { practicalGap (points, above 0), siblingGap (points, above 0), reuseDays (days, 0 or more), gamesDisagree: { points (above 0), games (1 or more), z (0 or more) } }');
  }
  if (o.alternatives !== undefined) {
    const a = o.alternatives as Record<string, unknown>;
    const pos = (k: string, min: number) => a[k] === undefined || (typeof a[k] === 'number' && (a[k] as number) >= min);
    if (!isMap(o.alternatives) || !pos('fromMove', 1) || !pos('practicalGap', 0) || !pos('sfGap', 0)) errors.push('alternatives must be { fromMove (a move number, 1 or more), practicalGap (points, 0 or more), sfGap (pawns, 0 or more) }');
  }
  if (o.ends !== undefined) {
    const e = o.ends as Record<string, unknown>;
    const n = (k: string, lo: number, hi: number) => e[k] === undefined || (typeof e[k] === 'number' && (e[k] as number) >= lo && (e[k] as number) <= hi);
    if (!isMap(o.ends) || !n('bad', 0, 100) || !n('minGames', 0, Infinity) || !n('prepared', 0, 100)) errors.push('ends must be { bad (percent), minGames (games), prepared (percent) }, each optional');
  }
  if (o.grow !== undefined) {
    const g = o.grow as Record<string, unknown>;
    if (!isMap(o.grow) || !['close', 'contend', 'engineGap', 'few', 'many', 'thin', 'contenders'].every((k) => g[k] === undefined || (typeof g[k] === 'number' && (g[k] as number) > 0))) errors.push('grow must be { close, contend (points), engineGap (centipawns), few, many, thin (games), contenders }, each optional and above 0');
    const cf = g['conflict'] as Record<string, unknown> | undefined;
    if (isMap(o.grow) && cf !== undefined && (!isMap(cf) || !Object.keys(cf).every((k) => ['rate', 'flag'].includes(k) && typeof cf[k] === 'number' && (cf[k] as number) > 0))) errors.push('grow.conflict must be { rate (Practical points a win point is worth), flag (win points) }, each optional and above 0');
    const ct = g['cdbTie'] as Record<string, unknown> | undefined;
    if (isMap(o.grow) && ct !== undefined && (!isMap(ct) || !Object.keys(ct).every((k) => ['gap', 'gapBad'].includes(k) && typeof ct[k] === 'number' && (ct[k] as number) > 0))) errors.push('grow.cdbTie must be { gap, gapBad } (centipawns: ChessDB\'s lead that breaks a tie within 3 at Practical, and where ChessDB has its best at 0.00 or under), each optional and above 0');
    const sh = g['sharp'] as Record<string, unknown> | undefined;
    if (isMap(o.grow) && sh !== undefined && (!isMap(sh) || !Object.keys(sh).every((k) => ['only', 'tactic'].includes(k) && typeof sh[k] === 'number' && (sh[k] as number) > 0))) errors.push('grow.sharp must be { only, tactic } (centipawns), each optional and above 0');
    const r = g['risk'] as Record<string, unknown> | undefined;
    if (isMap(o.grow) && r !== undefined && (!isMap(r) || !Object.keys(r).every((k) => ['share', 'minShare', 'margin', 'good', 'bad', 'spread', 'part', 'refuteGap', 'refuteAt', 'refuteWithin'].includes(k) && typeof r[k] === 'number' && (k === 'refuteAt' || (r[k] as number) > 0)))) errors.push('grow.risk must be { share, minShare (fractions), margin, good, bad, spread (points), part (a fraction), refuteGap, refuteAt (centipawns), refuteWithin (points) }, each optional and above 0 (refuteAt any number)');
  }
  if (o.untouched !== undefined && (!Array.isArray(o.untouched) || !o.untouched.every((x) => typeof x === 'string' && x.trim() !== ''))) errors.push('untouched must be a list of lines from move 1');
  if (o.copied !== undefined) errors.push(...copiedErrors(o.copied));
  if (!Array.isArray(o.flags) || !o.flags.every((x) => isMap(x) && typeof x['line'] === 'string' && typeof x['note'] === 'string')) errors.push('flags must be a list of { line, note }');
  if (o.practical !== undefined && (!Array.isArray(o.practical) || !o.practical.every((x) => typeof x === 'string') || o.practical.some((x) => PRACTICAL_OWN.includes(x)))) errors.push(`practical must be a list of flags for scripts/practical.ts, without ${PRACTICAL_OWN.join(', ')} (the command gives those)`);
  if (o.explorer !== undefined && (typeof o.explorer !== 'string' || !o.explorer.trim())) errors.push('explorer must be a local explorer\'s address ("localhost:9337") or "lichess"');
  if (o.deck !== undefined && (!isMap(o.deck) || typeof o.deck.study !== 'string' || (o.deck.cards !== undefined && !Number.isInteger(o.deck.cards)) || (o.deck.rare !== undefined && typeof o.deck.rare !== 'number') || (o.deck.floor !== undefined && o.deck.floor !== 'none') || (o.deck.floor !== undefined && o.deck.rare !== undefined))) errors.push('deck needs study (cards a whole number, rare a number, floor "none" without rare, when given)');
  else if (o.deck?.engine !== undefined && !['lite18', 'sf19', 'native'].includes(o.deck.engine)) errors.push('deck.engine is lite18, sf19 or native');
  if (isMap(o.deck) && o.deck['questions'] !== undefined && (!Array.isArray(o.deck['questions']) || !(o.deck['questions'] as unknown[]).every((q) => isMap(q) && typeof q['match'] === 'string' && q['match'].trim() !== '' && typeof q['text'] === 'string' && (q['asked'] === undefined || typeof q['asked'] === 'string')))) errors.push('deck.questions must be a list of { match, text, asked? }');
  if (isMap(o.deck) && o.deck['chapters'] !== undefined && (!Array.isArray(o.deck['chapters']) || o.deck['chapters'].length === 0 || !(o.deck['chapters'] as unknown[]).every((x) => typeof x === 'string' && x.trim() !== ''))) errors.push('deck.chapters must be a list of chapter ids');
  const count = (x: unknown) => x === undefined || (Number.isInteger(x) && (x as number) >= 0);
  if (o.batches !== undefined && (!Array.isArray(o.batches) || !o.batches.every((b) => isMap(b) && typeof b['name'] === 'string' && /^\d{4}-\d\d-\d\d$/.test(String(b['date'])) && ['positions', 'ok', 'no', 'notes', 'edited', 'sessionEdited', 'open', 'first', 'firstCorrected'].every((k) => count(b[k]))))) errors.push('batches must be a list of { name, date (YYYY-MM-DD), and whole numbers for positions, ok, no, notes, edited, sessionEdited, open, first, firstCorrected where known }');
  if (o.explored !== undefined && (!Array.isArray(o.explored) || !o.explored.every((e) => isMap(e) && typeof e['name'] === 'string' && typeof e['chapter'] === 'string' && typeof e['line'] === 'string' && Number.isFinite(Date.parse(String(e['started'])))))) errors.push('explored must be a list of { name, chapter, line, started (a time) }');
  return errors.length ? { ok: false, errors } : { ok: true, state: o as AuditState };
}

/** audit.json's text: the form the file is kept in, so a script's change is a small diff. */
export const auditStateText = (state: AuditState): string => `${JSON.stringify(state, null, 2)}\n`;

export const auditStatePath = (sid: string) => `notes/${sid}/audit.json`;

/** How long a study's rules.md may grow before `check` says so, in bytes (PLAN.md §5.330): every batch reads it whole. */
export const RULES_MAX = 60_000;

/** What `check` says of a rules.md over RULES_MAX; undefined when it is not. */
export function rulesTooLong(sid: string, text: string): string | undefined {
  const bytes = new TextEncoder().encode(text).length;
  if (bytes <= RULES_MAX) return undefined;
  return `notes/${sid}/rules.md is ${Math.round(bytes / 1000)} KB, and every batch reads it whole (over ${RULES_MAX / 1000} KB is said, no miss): one or two lines a rule, what holds in one chapter only into chapters/, how a rule came about into archive/ (the skill's merge.md)`;
}

export const ledgerPath = (sid: string) => `notes/${sid}/ledger.md`;

/**
 * The arguments of one Practical run for the study: what the run names (its positions, cache,
 * output, depth and the onnxruntime folder) and then the study's own flags, all of them.
 * Undefined when the study's audit.json fixes none: then there is nothing to hold a run to.
 */
export function practicalArgs(state: AuditState, run: { positions: string; cache: string; out: string; depth?: number; ortNode?: string; explorer?: string }): string[] | undefined {
  if (!state.practical?.length) return undefined;
  // --explorer is always passed when known (an address or "lichess"), so REPWORKS_EXPLORER can't say otherwise for one run of a batch.
  // --revisit (the batch polish-h2-2026-12-16): a row past ChessDB's knowledge reads none until ChessDB has analysed the
  // position; queued and asked again a couple of minutes on, as the app's panel shows it on a later look.
  return ['--positions', run.positions, '--cache', run.cache, '--out', run.out, '--depth', String(run.depth ?? 5), ...(run.ortNode ? ['--ort-node', run.ortNode] : []), ...(run.explorer ? ['--explorer', run.explorer] : []), ...state.practical, ...(state.practical.includes('--revisit') ? [] : ['--revisit'])];
}

/**
 * The deck check's own lines against the questions that are open with the owner: a warning that
 * holds a question's `match` is that question (named, not a miss); every other warning and every
 * error is a miss. An open question the run did not warn about is named all the same.
 */
export function deckStand(lines: readonly string[], questions: readonly DeckQuestion[]): { misses: string[]; open: (DeckQuestion & { warning?: string })[] } {
  const found = lines.filter((l) => /^\s*(warn|ERROR)\s/.test(l));
  const isOpen = (l: string) => /^\s*warn\s/.test(l) && questions.some((q) => l.includes(q.match));
  return { misses: found.filter((l) => !isOpen(l)), open: questions.map((q) => {
    const warning = found.find((l) => /^\s*warn\s/.test(l) && l.includes(q.match));
    return { ...q, ...(warning ? { warning } : {}) };
  }) };
}

/** One check of `audit.ts check`: its name, whether it meets its target, a line of text, what fails and what else to read. */
export interface Result {
  name: string;
  ok: boolean;
  text: string;
  /** What fails, line by line: printed whole, before the details, whatever their number (§5.230: the deck's failing card stood after 34 lines of cards and was cut). */
  findings?: string[];
  details?: string[];
}

/** The checks as text: a line each, every finding under it, then up to 25 details (all with `all`). */
export function resultsText(results: readonly Result[], all = false): string {
  const out: string[] = [];
  for (const r of results) {
    out.push(`${r.ok ? 'ok  ' : 'MISS'}  ${r.name}: ${r.text}`);
    for (const f of r.findings ?? []) out.push(`        ${f}`);
    for (const d of (r.details ?? []).slice(0, all ? undefined : 25)) out.push(`        ${d}`);
    if (!all && (r.details?.length ?? 0) > 25) out.push(`        … ${r.details!.length - 25} more (--all)`);
  }
  return out.join('\n');
}
