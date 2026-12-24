// The storm's screen (PLAN.md §5.42–§5.46): its home (the scope, the positions kept on this
// device, Gather, Start, the record), a card (the board, the clock, the verdict), and the review
// (every position, the best move behind a press, Try again, Analyse). Neither the engine panel nor
// the explorer is on this screen: during a card they would name the answer. Analyse opens the
// analysis board with the session kept, and "Back to the storm" comes back to it (§18.4).
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { CardRank } from '../core/progress/events.ts';
import { SaveRankSelect } from './Rank.tsx';
import { chessgroundDests } from 'chessops/compat';
import { normalizeMove } from 'chessops/chess';
import { makeUci, parseSquare, parseUci } from 'chessops/util';
import type { Key } from '@lichess-org/chessground/types';
import type { Role, SquareName } from 'chessops/types';
import { entryKey, goBack, open } from '../app/mode.ts';
import { dataVersion, syncStatus } from '../app/sync.ts';
import { settings, syncNow } from '../app/state.ts';
import { trainData } from '../app/train.ts';
import {
  analyse,
  answerMove,
  canTryAgain,
  isTopMove,
  clearGathered,
  clockLeft,
  endStorm,
  endStormSession,
  deepen,
  deepenStats,
  stopDeepening,
  deepening,
  deepenTarget,
  gather,
  gathering,
  leaveStorm,
  nextCard,
  pauseVerdict,
  playOnScreen,
  recordOf,
  refreshHome,
  retryFromReview,
  saveStormMistake,
  scopeData,
  setStormPrefs,
  selfGrade,
  showGradePress,
  showMove,
  showMoves,
  startStorm,
  stopGathering,
  stormHome,
  stormPrefs,
  stormMistakeCard,
  stormMistakeSaved,
  stormSession,
  stormEntry,
  suspendStorm,
  toggleShown,
  triesGoOn,
  tryAgain,
  puzzleFen,
  maiaRating,
  rateWithMaia,
  refreshShared,
  setLevelUp,
  tagConfig,
  closeStormLine,
  continueCard,
  followUpsOf,
  showStormLine,
  stormLineMove,
  stormLineNow,
  stormLineStep,
  stormLineToAlt,
  stormLineToMain,
  type StormAnswer,
  type StormItem,
  type StormScopeData,
  type StormSession,
  type StormWhere,
} from '../app/storm.ts';
import { STORM } from '../core/storm/config.ts';
import { focusedWidth, stormEngineProgress, stormEngineWidth } from '../app/stormEngine.ts';
import { averageWp, blankRow, foundShare, recordOver, type RecordRow } from '../core/storm/record.ts';
import { setTally } from '../core/storm/set.ts';
import { bestLine, formatCp, formatWp, gapNote, sourceTitle, verdictLine, type CardFacts } from '../core/storm/verdict.ts';
import { arrowTier, drawingOrder, shownMoves, type ArrowTier, type ShownMove } from '../core/storm/show.ts';
import { pressOf } from '../core/train/showGrade.ts';
import { holdMediaKeys } from '../platform/mediaKeys.ts';
import { positionLineKey, positionLineLabel, storedList, type StoredPosition } from '../core/storm/harvest.ts';
import { fenAfterUci, positionOf, uciToSan } from '../core/storm/walk.ts';
import { themeLabel } from '../core/puzzles/dataset.ts';
import { difficulty, difficultyWords, maiaLine } from '../core/storm/maia.ts';
import { focusAbout, focusTitle, FOCUS_GROUPS, FOCUS_LABEL, LEVEL_MAX, LEVEL_MIN, positionTags, tagWords, type Focus, type LevelUp } from '../core/storm/kinds.ts';
import { maiaDialog, maiaElo, maiaState } from '../app/maia.ts';
import { Board } from './Board.tsx';
import { CLASSIFICATION } from '../core/games/grade.ts';
import { useWakeLock } from './wakeLock.ts';
import { useBoardMirror } from './boardMirror.ts';
import { BoardNote } from './BoardLink.tsx';
import { collect, fillBodies, puzzlePrefs, puzzleState, refreshPuzzles, setPuzzlePrefs, SHARD_MB, SHARES, SHARDS_PER_COLLECT, stopPuzzles, WORKING_SET } from '../app/puzzles.ts';
import { modeHash, type Mode } from '../core/app/fsm.ts';
import { Back, Stuck } from './Back.tsx';
import { BAND_WORD, BandBar, LineProgress, PuzzleProgress, useLineStorm } from './ChecklistStorm.tsx';
import { asSide, SidePicker } from './SidePicker.tsx';
import { NoteButton } from './CardNote.tsx';
import { EngineLinePanel } from './EngineLinePanel.tsx';
import { lineFen, moveAt } from '../core/games/engineLine.ts';
import type { ShownLine } from '../app/lineView.ts';

const PUZZLE_WORD: Record<string, string> = { great: 'Solved', blunder: 'Not the solution', unanswered: 'Not answered' };
/** The card's title once answered: the band as a move's verdict reads in an annotated game. */
const TITLE_WORD: Record<string, string> = { great: 'Great move', good: 'Good move', ok: 'Inaccuracy', bad: 'Mistake', blunder: 'Blunder', unknown: 'No verdict', unanswered: 'Not answered' };
/** A position's answer that is the top move (a puzzle has its own words). */
const topFound = (v: StormAnswer, puzzle: boolean) => !puzzle && (v.band === 'great' || v.band === 'good') && isTopMove(v);

/** Show and grade's own grade, in a word (§5.152). */
const SELF_WORD: Record<string, string> = { found: 'Found', missed: 'Missed' };
/** A band's word, or show and grade's own when the user graded it. */
const bandWord = (a: StormAnswer, puzzle: boolean): string => (a.self ? SELF_WORD[a.self]! : ((puzzle ? PUZZLE_WORD[a.band] : undefined) ?? BAND_WORD[a.band] ?? ''));
/** An answer in a few words: the move and its band ("Qe7 · Good"). */
const answerWords = (a: StormAnswer, puzzle: boolean): string => (a.self ? bandWord(a, puzzle) : `${a.userSan || '—'} · ${bandWord(a, puzzle)}`);
/** A self-graded answer's line (§5.152). */
const selfLine = (a: StormAnswer): string => (a.self === 'found' ? 'Your word: a good move found · counted as Good' : 'Your word: not found · counted as a Mistake, so it comes back');
/** The first line of an answer, a self-graded one in its own words. */
const answerLine = (a: StormAnswer, f: CardFacts): string => (a.self ? selfLine(a) : verdictLine(a, f));

/** The board's brush for each look of arrow (Board.tsx's `BAND_BRUSHES`). */
const TIER_BRUSH: Record<ArrowTier, string> = { best: 'bandBest', great: 'bandGreat', good: 'bandGood', ok: 'bandOk', bad: 'bandBad', blunder: 'bandBlunder' };
type Arrow = { orig: string; dest: string; brush: string; lineWidth?: number };
/** Every move shown as an arrow by its band, the worst underneath; the user's own move a thin blue line on top. */
function bandArrows(moves: readonly ShownMove[], mine?: string): Arrow[] {
  const all: Arrow[] = drawingOrder(moves).map((m) => ({ orig: m.uci.slice(0, 2), dest: m.uci.slice(2, 4), brush: TIER_BRUSH[arrowTier(m)] }));
  if (mine) all.push({ orig: mine.slice(0, 2), dest: mine.slice(2, 4), brush: 'blue', lineWidth: 4 });
  return all;
}

/** What a puzzle says once answered: its rating, how deep its game went into the line, its themes. */
function puzzleFacts(p: NonNullable<StormItem['puzzle']>): string {
  // A mined one (§5.299): its rating is an estimate (Maia's chances, fitted on Lichess's), its game simulated.
  const bits = [p.mined ? (p.threat ? 'The opponent’s threat, from simulated games' : 'Puzzle from simulated games') : 'Lichess puzzle'];
  if (p.rating) bits.push(p.mined ? `rated about ${p.rating}` : `rated ${p.rating}`);
  if (p.gamePly !== null && !p.mined) bits.push(`from a game that played the line ${p.gamePly} plies in`);
  if (p.themes.length) bits.push(p.themes.map(themeLabel).join(', '));
  return bits.join(' · ');
}
const solution = (p: NonNullable<StormItem['puzzle']>) => p.plies.map((x) => x.san).join(' ');
/** A threat's question (§5.299, "what Black threatens"): the solver to move, the board on its side. */
const threatQuestion = (p: NonNullable<StormItem['puzzle']>) => {
  const who = p.solver === 'white' ? 'White' : 'Black';
  return `${who} to move: what does ${who} threaten?`;
};
const sq = (u: string, i: number) => u.slice(i, i + 2) as SquareName;
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

function facts(p: StoredPosition): CardFacts {
  const list = storedList(p);
  const best = list[0];
  const pos = positionOf(p.fen);
  return { bestSan: best && pos ? uciToSan(pos, best.uci) : '', bestScore: best?.score ?? 0, bestWinrate: best?.winrate, nScored: list.length, unc: p.unc ? { san: p.unc.san, share: p.unc.share } : null };
}

/** Maia's line on an answered position (§5.82): its difficulty, and Maia's likeliest move at the rating. */
function maiaWords(p: StoredPosition, elo: number): string {
  const pos = positionOf(p.fen);
  return maiaLine(p.maia, elo, storedList(p), (u) => (pos ? uciToSan(pos, u) : ''), STORM);
}

/** What a position is, once answered (§5.100): "Only move · Quiet · Punish". */
function KindsNote(props: { p: StoredPosition; elo: number }) {
  const words = tagWords(positionTags(props.p, storedList(props.p), props.elo, tagConfig()));
  return words ? (
    <p class="muted storm-kinds" data-testid="storm-kinds">
      {words}
    </p>
  ) : null;
}

/** A session's name: the classic storm or set, or its focus ("Quiet + Retreat storm"). */
function sessionName(s: StormSession): string {
  const what = s.mode === 'storm' ? 'storm' : s.mode === 'show' ? 'show and grade' : `set of ${STORM.setSize}`;
  if (s.focus?.length) return `${focusTitle(s.focus)} ${what}`;
  return s.mode === 'storm' ? 'Storm' : s.mode === 'show' ? 'Show and grade' : `Set of ${STORM.setSize}`;
}

/** How far past the line a card is, in words: a claim about a game, or about an invented line, or an uncovered reply. */
function pastLine(p: StoredPosition): string {
  if (p.unc) return gapNote(facts(p));
  const moves = p.ply === 1 ? 'move' : 'moves';
  return `${p.ply} ${p.invented ? `plausible ${moves}` : moves} past the line`;
}

/** Where a card is in the repertoire: its chapter, and (unless disguised) its line's last moves. */
function Where(props: { item: StormItem; hush: boolean }) {
  const p = props.item.card;
  const chapter = p.names[0] ?? '';
  const tail = !props.hush && !props.item.puzzle ? positionLineLabel(p) : '';
  return (
    <p class="train-line storm-where">
      <strong>{chapter}</strong>
      {tail && <span class="storm-moves">{tail}</span>}
      {!props.hush && !props.item.puzzle && <span class="muted storm-past">{pastLine(p)}</span>}
    </p>
  );
}

/**
 * The storm's screen over `where`. A checklist line's (`where.branch`, §5.272) goes back to the
 * checklist, and with `go` starts that session when it opens.
 */
export function StormScreen(props: { where: StormWhere; go?: 'storm' | 'set' | 'show' }) {
  const data = trainData.value;
  const version = dataVersion.value;
  const key = JSON.stringify(props.where);
  const scope = useMemo(() => (data ? scopeData(data, props.where) : undefined), [data, key]);
  const branch = props.where.branch && props.where.sid ? { sid: props.where.sid, side: props.where.branch.side, line: [...props.where.branch.line] } : undefined;
  // Where ← goes when nothing is under way: the checklist with the line's study unfolded, else the page it came from.
  const parent: Mode = branch ? { name: 'checklists', ...branch } : { name: 'list' };
  useEffect(() => {
    // A session from another scope, or started on another entry (left, then the storm opened anew),
    // isn't this one's; coming back to its entry by ← finds it (the owner's request, 2026-10-08).
    const s = stormSession.peek();
    if (s && (s.scopeKey !== key || stormEntry() !== entryKey())) endStormSession();
    // Off to another page with the clock stopped (Analyse, and on from there): the session waits.
    // With the clock running, it ends.
    return () => {
      const live = stormSession.peek();
      if (live && live.endsAt === undefined) suspendStorm();
      else leaveStorm();
    };
  }, [key]);
  useEffect(() => {
    if (scope && typeof scope !== 'string') void refreshHome(scope).then(() => refreshShared(scope));
  }, [scope, version]);
  // A session asked for by the address (the checklist's Start storm), started once the scope is read; one
  // already under way for this scope and entry (back from the analysis board) is the one carried on.
  const [pending, setPending] = useState(!!props.go);
  const started = useRef<string>();
  useEffect(() => {
    if (!props.go || !scope || typeof scope === 'string') return;
    if (started.current === key + props.go) return;
    started.current = key + props.go;
    if (stormSession.peek()) return setPending(false);
    const p = stormPrefs.peek();
    void startStorm(scope, props.go, { focus: p.focus, puzzles: p.focusPuzzles, side: p.side }).finally(() => setPending(false));
  }, [scope, props.go, key]);
  const s = stormSession.value;
  useWakeLock(!!gathering.value?.running || (!!s && s.phase !== 'done'));
  if (!data) return <p class="muted">Reading the repertoire…</p>;
  if (typeof scope === 'string') return <Stuck parent={parent}>{scope}</Stuck>;
  if (!scope) return <p class="muted">Reading the repertoire…</p>;
  const live = !!s && s.phase !== 'done';
  return (
    <div class="train storm">
      <div class="chapter-head">
        <Back
          parent={parent}
          title={live ? 'End the session' : s ? 'Back to the storm’s page' : branch ? 'Back to the checklist' : 'Back to where you came from'}
          onBack={() => (live ? endStorm('stop') : s ? (stormSession.value = undefined) : goBack(parent))}
        />
        <div class="titles">
          <span class="study-title">
            {s ? sessionName(s) : 'Storm'} · {scope.title}
          </span>
        </div>
      </div>
      {!s ? pending ? <p class="muted">Opening…</p> : <Home scope={scope} where={props.where} /> : s.phase === 'done' ? <Review s={s} scope={scope} /> : <Card s={s} scope={scope} />}
    </div>
  );
}

/* ------------------------------------------------------------------ the home */

function Home(props: { scope: StormScopeData; where: StormWhere }) {
  const scope = props.scope;
  const where = props.where;
  const home = stormHome.value;
  const g = gathering.value;
  const prefs = stormPrefs.value;
  const prefs2 = puzzlePrefs.value;
  const data = trainData.value;
  const record = data ? recordOf(data) : undefined;
  // The record of the scope picked: a study's or a chapter's chapters added up (a position's: its chapter's).
  const shown = record && where.sid ? recordOver(record, (k) => (where.cid ? k === `${where.sid}/${where.cid}` : k.startsWith(`${where.sid}/`))) : record;
  // A checklist line's (§5.272): the answers on its own positions, not its chapters', and no puzzles.
  const branch = !!where.branch;
  const lineStorm = useLineStorm(branch ? scope : undefined, branch);
  const lineProgress = lineStorm?.progress;
  // Stockfish's standard while the home is open and nothing else runs (§5.45).
  useEffect(() => {
    if (prefs.deepen && home && (home.deep < home.stored || home.likely > 0) && !g?.running && !deepening.value) void deepen(scope);
  }, [prefs.deepen, home?.stored, home?.deep, home?.likely, g?.running]);
  // Focused or not (§5.103): a deepening under way starts again with the engines that now apply.
  const setFocused = (focused: boolean) => {
    setStormPrefs({ focused });
    // A gather's scoring takes the new setting at its next pass.
    if (!deepening.value || g?.running) return;
    stopDeepening();
    void deepen(scope);
  };
  // Maia's ratings beside it, once Maia is downloaded (§5.82); again when it comes ready.
  const maiaKind = maiaState.value.kind;
  useEffect(() => {
    if (prefs.maia && home && home.rated < home.ready && !maiaRating.value) void rateWithMaia(scope);
  }, [prefs.maia, home?.ready, home?.rated, home?.maiaHere, maiaKind === 'ready']);
  // Positions, or puzzles when they are dealt.
  const focus = prefs.focus;
  // The colour chosen (§5.195): its positions and the puzzles it solves alone.
  const side = prefs.side;
  const pz = puzzleState.value;
  const puzzlesDealt = prefs2.share > 0 && (!focus.length || prefs.focusPuzzles);
  const puzzlesBySide = { white: puzzlesDealt ? (pz?.readyBySide?.white ?? 0) : 0, black: puzzlesDealt ? (pz?.readyBySide?.black ?? 0) : 0 };
  const puzzlesReady = puzzlesDealt ? ((side === 'both' ? pz?.ready : puzzlesBySide[side]) ?? 0) : 0;
  // Each colour's cards: its positions, and its puzzles when they are dealt.
  const sideCounts = home && { white: home.bySide.white + puzzlesBySide.white, black: home.bySide.black + puzzlesBySide.black };
  const otherSide = side === 'white' ? 'black' : 'white';
  const chooseSide = (c: typeof side) => {
    setStormPrefs({ side: c });
    void refreshHome(scope);
  };
  const canStart = !!home?.matching || puzzlesReady > 0;
  const ends = scope.frontiers.length;
  const plies = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  return (
    <div class="storm-home">
      <section class="card storm-hero">
        {data && !branch && <ScopePicker data={data} where={where} disabled={!!g?.running} />}
        {branch && (
          <p class="muted storm-scope" data-testid="storm-branch">
            A checklist line’s storm: the positions past {scope.title.replace(/^From /, '')} in the study’s {where.branch!.side} chapters, by any move order that reaches it.
          </p>
        )}
        <div class="storm-ready">
          <p class="storm-count" data-testid="storm-count">
            {home ? (
              <>
                <strong>{home.matching}</strong> position{home.matching === 1 ? '' : 's'} ready{asSide(side)}{focus.length ? ` for ${focusTitle(focus)}` : ''}
                {home.done ? ` · ${home.done} done for now` : ''}
                {home.tooEasy ? ` · ${home.tooEasy} too easy, left out (Maia at ${home.elo} finds a great move ${Math.round(STORM.tooEasyShare * 100)}% of the time or more)` : ''}
              </>
            ) : (
              '…'
            )}
          </p>
          {home && home.ready === 0 && puzzlesReady > 0 && (
            <p class="muted storm-spread" data-testid="storm-puzzles-only">
              {plural(puzzlesReady, 'puzzle')} to start with; Gather positions, below, finds more.
            </p>
          )}
          {home && home.ready > 0 && (
            <p class="muted storm-spread" data-testid="storm-spread">
              from {plural(home.lines, 'line end')}
              {ends > 0 && home.lines < Math.min(ends, 6) ? ' · gather more for variety' : ''}
              {puzzlesReady ? ` · ${plural(puzzlesReady, 'puzzle')} at ${prefs2.share}%` : ''}
              {home.maiaHere && home.tags.unintuitive > 0 ? ` · ${home.tags.unintuitive} unintuitive` : ''}
            </p>
          )}
        </div>
        {home && (home.ready > 0 || (pz?.ready ?? 0) > 0) && (
          <SidePicker
            value={side}
            counts={sideCounts}
            disabled={!!g?.running}
            testid="storm-side"
            title="Deal only the positions and puzzles you play as one colour (a robotic board then needn’t turn round between them); kept on this device"
            onChange={chooseSide}
          />
        )}
        {home && <FocusPicker scope={scope} home={home} disabled={!!g?.running} />}
        <div class="actions storm-start">
          <button type="button" class="primary" disabled={!canStart || g?.running} onClick={() => void startStorm(scope, 'storm', { focus, puzzles: prefs.focusPuzzles, side })}>
            {focus.length ? `${focusTitle(focus)} storm` : 'Start storm'}
          </button>
          <button type="button" class="secondary" disabled={!canStart || g?.running} onClick={() => void startStorm(scope, 'set', { focus, puzzles: prefs.focusPuzzles, side })}>
            Set of {STORM.setSize}
          </button>
          <button
            type="button"
            class="secondary"
            data-testid="storm-show-start"
            disabled={!home?.showable || g?.running}
            title={home?.showable ? 'No clock: think of a move, show every move Stockfish scored, and say whether yours was a good one' : `Only positions Stockfish has scored to depth ${STORM.judgeDepth} or more can be shown: let it re-score them on this page`}
            onClick={() => void startStorm(scope, 'show', { focus, side })}
          >
            Show and grade{home ? ` (${home.showable})` : ''}
          </button>
        </div>
        {home && !canStart && !g?.running && (
          <p class="storm-empty" data-testid="storm-empty">
            {side !== 'both' && sideCounts && sideCounts[side] === 0 && sideCounts[otherSide] > 0
              ? `Nothing ready${asSide(side)}${focus.length ? ' for this focus' : ''}: play both colours or the other, or gather more below.`
              : home.ready === 0
                ? 'Gather positions first: Gather positions, below, finds them in the games played from your lines.'
                : home.matching === 0 && home.tooEasy === home.ready
                  ? `Every position ready is too easy at your rating (Maia at ${home.elo} finds a great move): gather more, below.`
                  : 'No position ready matches this focus: pick another, or gather more below.'}
          </p>
        )}
        <p class="muted storm-about">
          <strong>Storm:</strong> {STORM.sessionMs / 60000} minutes; the clock runs only while a position waits for your move. <strong>Set:</strong> {STORM.setSize} positions, no clock, a
          mistake held until you find a good move. <strong>Show and grade:</strong> no clock; think of a move, show every move Stockfish scored (coloured, sized and faded by how good it is), then say whether yours was a good one (2 or 4, or a ring’s buttons) or play it to have it graded; positions scored to depth {STORM.judgeDepth} only. A move is graded by how much of the game it gives up against the best: within {STORM.greatWp}% is great, within {STORM.goodWp}% good.
          {focus.length ? ` With a focus, only the positions that match it are dealt${prefs.focusPuzzles && prefs2.share > 0 ? `, and puzzles at ${prefs2.share}%` : ', and no puzzles'}.` : ''}
        </p>
      </section>

      <section class="card storm-gather-card" aria-label="Gather">
        <div class="card-head">
          <h2>Positions</h2>
          {g?.running ? (
            <button type="button" class="secondary" onClick={stopGathering}>
              Stop
            </button>
          ) : (
            <button type="button" class={home?.ready ? 'secondary gather' : 'primary gather'} onClick={() => void gather(scope, prefs.overnight)}>
              Gather positions
            </button>
          )}
        </div>
        <p class="muted">
          {ends} line end{ends === 1 ? '' : 's'} and {scope.decisions.length} place{scope.decisions.length === 1 ? '' : 's'} where the opponent may leave your lines. Gathering follows real games past
          them and keeps the positions worth a question{settings.value ? '; your other devices get them with the sync' : ' on this device'}.
        </p>
        <label class="check storm-overnight">
          <input type="checkbox" checked={prefs.overnight} disabled={!!g?.running} onChange={(e) => setStormPrefs({ overnight: e.currentTarget.checked })} /> Keep going until stopped: older games
          each pass, Stockfish scoring in between (overnight; with Focused on, every position before the next pass)
        </label>
        {g && (
          <>
            {g.running && g.of > 0 && (
              <div class="storm-progress" role="progressbar" aria-valuemin={0} aria-valuemax={g.of} aria-valuenow={g.frontiers}>
                <span style={{ width: `${(100 * g.frontiers) / g.of}%` }} />
              </div>
            )}
            <p class="muted storm-gather" role="status">
              {g.overnight ? `Pass ${g.overnight.pass} of ${g.overnight.passes} · ` : ''}
              {g.running
                ? g.overnight?.doing === 'scoring'
                  ? `Stockfish scoring what came in, ${g.stored} stored`
                  : g.overnight?.doing === 'waiting'
                    ? `${g.note} · ${g.stored} stored`
                    : `Gathering: ${g.frontiers} of ${g.of} walked, ${g.stored} stored`
                : `${g.stored} stored from ${g.frontiers} of ${g.of}. ${g.note}`}{' '}
              · requests: {g.spent.explorer} explorer, {g.spent.games} game exports, {g.spent.chessdb} ChessDB, {g.spent.searches} Stockfish
            </p>
            {g.running && g.overnight && (
              <p class="muted storm-overnight-note" data-testid="storm-overnight-note">
                Keep this page open and in front, on power: the screen stays on until you press Stop. A failure is waited out, not the end of it.
              </p>
            )}
          </>
        )}
        {home && settings.value && (
          <p class="muted storm-shared" data-testid="storm-shared">
            {home.shared ? `${plural(home.shared, 'position')} here came from your other devices. ` : 'Positions gathered on your other devices come with the sync. '}
            <button type="button" class="link" disabled={syncStatus.value.phase === 'syncing'} onClick={syncNow}>
              {syncStatus.value.phase === 'syncing' ? 'Syncing…' : 'Sync now'}
            </button>
          </p>
        )}
        {home && home.stored > 0 && (
          <p class="muted storm-deep" data-testid="storm-deep">
            Stockfish: {home.deep} of {home.stored} scored to depth {deepenTarget()}
            {home.likely > 0 ? ` · ${home.likely} of Maia’s likely moves to search` : ''}
            {deepening.value ? (stormEngineWidth() > 1 ? ` · scoring, ${stormEngineWidth()} at once…` : ' · scoring…') : ''}
          </p>
        )}
        {home && home.stored > 0 && deepenStats.value && <DeepenProgress />}
        {home && home.stored > 0 && prefs.maia && (
          <p class="muted storm-maia-count" data-testid="storm-maia-count">
            {home.maiaHere ? (
              <>
                Maia: {home.rated} of {home.ready} rated for difficulty
                {maiaRating.value && home.rated < home.ready ? ' · rating…' : ''}
              </>
            ) : (
              <>
                Maia can rate each position’s difficulty and find the unintuitive ones.{' '}
                <button type="button" class="link" onClick={() => (maiaDialog.value = true)}>
                  Get Maia…
                </button>
              </>
            )}
          </p>
        )}
        {home && <ClearPositions scope={scope} stored={home.stored} whole={!where.sid} disabled={!!g?.running} />}
        <details class="storm-settings">
          <summary>Settings</summary>
          <div class="storm-settings-grid">
            <label>
              Positions from ply{' '}
              <select value={prefs.minPly} onChange={(e) => setStormPrefs({ minPly: Number(e.currentTarget.value) })}>
                {plies(1, STORM.minPlyMax).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label>
              to{' '}
              <select value={prefs.maxPly} onChange={(e) => setStormPrefs({ maxPly: Number(e.currentTarget.value) })}>
                {plies(STORM.maxPlyMin, STORM.maxPlyMax).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>{' '}
              past the line
            </label>
            <label>
              Gather from{' '}
              <select value={prefs.source} onChange={(e) => setStormPrefs({ source: e.currentTarget.value as 'ends' | 'replies' | 'both' })}>
                <option value="both">line ends and replies</option>
                <option value="ends">line ends</option>
                <option value="replies">replies your lines don’t answer</option>
              </select>
            </label>
            <label class="check">
              <input type="checkbox" checked={prefs.deepen} onChange={(e) => setStormPrefs({ deepen: e.currentTarget.checked })} /> Stockfish re-scores the positions while this page is open
            </label>
            {focusedWidth() > 1 && (
              <label class="check">
                <input type="checkbox" data-testid="storm-focused" checked={prefs.focused} onChange={(e) => setFocused(e.currentTarget.checked)} /> Focused: {focusedWidth()} engines at once, one a core, for
                this computer’s whole power (the fans may spin up)
              </label>
            )}
            <label class="check">
              <input type="checkbox" checked={prefs.maia} onChange={(e) => setStormPrefs({ maia: e.currentTarget.checked })} /> Maia rates the positions’ difficulty while this page is open (at {maiaElo.value}, at level up’s {prefs.levelUp.from} and {prefs.levelUp.to}, and from 1000 to 2600)
            </label>
            <label class="check">
              <input type="checkbox" data-testid="storm-threats" checked={puzzlePrefs.value.threats} onChange={(e) => setPuzzlePrefs({ threats: e.currentTarget.checked })} /> What Black threatens: puzzles from simulated games that your opponent solves are dealt too, the board turned to their side (in a Black repertoire, what White threatens); kept on this device
            </label>
          </div>
        </details>
      </section>
      <PuzzlesCard scope={scope} />
      {branch && lineProgress && (
        <section class="card storm-record" data-testid="storm-line-record">
          <h2>Progress · {scope.title}</h2>
          <LineProgress p={lineProgress} />
          {lineStorm && <PuzzleProgress p={lineStorm.puzzles} ready={lineStorm.puzzlesReady} />}
        </section>
      )}
      {!branch && shown && <Record r={shown.positions} title={`Positions · ${where.sid ? scope.title : 'whole repertoire'}`} />}
      {!branch && record && data && !where.sid && <Breakdown title="By study" head="Study" rows={byStudy(data, record)} />}
      {!branch && record && data && where.sid && !where.cid && <Breakdown title="By chapter" head="Chapter" rows={byChapter(data, record, where.sid)} />}
      {!branch && shown && shown.puzzles.answered > 0 && <Record r={shown.puzzles} title="Puzzles" />}
    </div>
  );
}

/**
 * The focus (§5.100): chips in three groups, any chip of a group matching and every group chosen
 * having to. A chip shows how many ready positions have its tag; the Maia group needs Maia's files.
 */
function FocusPicker(props: { scope: StormScopeData; home: NonNullable<typeof stormHome.value>; disabled: boolean }) {
  const focus = stormPrefs.value.focus;
  const home = props.home;
  const toggle = (f: Focus) => {
    setStormPrefs({ focus: focus.includes(f) ? focus.filter((x) => x !== f) : [...focus, f] });
    void refreshHome(props.scope);
  };
  return (
    <details class="storm-focus" open={focus.length > 0} data-testid="storm-focus">
      <summary>Focus{focus.length ? `: ${focusTitle(focus)}` : ''}</summary>
      {FOCUS_GROUPS.filter((g) => g.id !== 'maia' || home.maiaHere).map((g) => (
        <div class="storm-focus-group" key={g.id} role="group" aria-label={g.label}>
          <span class="muted storm-focus-label">{g.label}</span>
          <div class="chips">
            {g.items.map((f) => {
              const on = focus.includes(f);
              return (
                <button
                  type="button"
                  key={f}
                  class={`chip-toggle${on ? ' on' : ''}`}
                  aria-pressed={on}
                  disabled={props.disabled || (!on && !home.tags[f])}
                  title={focusAbout(f, home.elo, tagConfig())}
                  onClick={() => toggle(f)}
                >
                  {FOCUS_LABEL[f]} <span class="storm-focus-n">{home.tags[f]}</span>
                </button>
              );
            })}
          </div>
          {g.id === 'maia' && <LevelUpPicker scope={props.scope} disabled={props.disabled} />}
        </div>
      ))}
      <p class="muted storm-focus-about">
        {focus.length ? (
          <>
            {focus.map((f) => focusAbout(f, home.elo, tagConfig())).join(' ')}{' '}
            <button type="button" class="link" disabled={props.disabled} onClick={() => (setStormPrefs({ focus: [] }), void refreshHome(props.scope))}>
              Clear
            </button>
            <label class="storm-focus-puzzles">
              <input type="checkbox" data-testid="storm-focus-puzzles" checked={stormPrefs.value.focusPuzzles} onChange={(e) => setStormPrefs({ focusPuzzles: e.currentTarget.checked })} /> Puzzles too
              {stormPrefs.value.focusPuzzles ? (puzzlePrefs.value.share > 0 ? `, at ${puzzlePrefs.value.share}% of cards` : ': set their share of cards under Puzzles') : ''}
            </label>
          </>
        ) : (
          'Deal only one kind of position: hard for you, a kind of move, or a situation. Hold, Convert and Punish come from gathers made since they were added.'
        )}
      </p>
    </details>
  );
}

const LEVEL_ELOS = Array.from({ length: (LEVEL_MAX - LEVEL_MIN) / 100 + 1 }, (_, i) => LEVEL_MIN + i * 100);
const LEVEL_RISES = [10, 15, 20, 25, 30, 35, 40, 50];

/** Level up's ratings and gap (§5.118): Maia at the stronger rating against the weaker one. */
function LevelUpPicker(props: { scope: StormScopeData; disabled: boolean }) {
  const l = stormPrefs.value.levelUp;
  const set = (patch: Partial<LevelUp>) => setLevelUp(props.scope, { ...l, ...patch });
  const pick = (label: string, value: number, options: readonly number[], on: (v: number) => void, unit = '') => (
    <select aria-label={label} value={value} disabled={props.disabled} onChange={(e) => on(Number(e.currentTarget.value))}>
      {options.map((v) => (
        <option key={v} value={v}>
          {v}
          {unit}
        </option>
      ))}
    </select>
  );
  return (
    <div class="muted storm-levelup" data-testid="storm-levelup">
      Level up: Maia at {pick('Level up’s stronger rating', l.to, LEVEL_ELOS.filter((e) => e > l.from), (to) => set({ to }))} finds a good move{' '}
      {pick('Level up’s gap', l.rise, LEVEL_RISES.includes(l.rise) ? LEVEL_RISES : [...LEVEL_RISES, l.rise].sort((a, b) => a - b), (rise) => set({ rise }))} points more often than at{' '}
      {pick('Level up’s weaker rating', l.from, LEVEL_ELOS.filter((e) => e < l.to), (from) => set({ from }))}
    </div>
  );
}

/**
 * Clears the scope's gathered positions from this device, on a second press: a gather spends
 * many requests, so the first press only says what goes and what stays.
 */
function ClearPositions(props: { scope: StormScopeData; stored: number; whole: boolean; disabled: boolean }) {
  const [armed, setArmed] = useState(false);
  const [note, setNote] = useState('');
  useEffect(() => (setArmed(false), setNote('')), [props.scope.key]);
  if (props.stored === 0 && !note) return null;
  const what = props.whole ? `all ${plural(props.stored, 'gathered position')}` : `the ${plural(props.stored, 'gathered position')} of ${props.scope.title}`;
  const clear = () => {
    setArmed(false);
    void clearGathered(props.scope).then((n) => setNote(`${plural(n, 'position')} cleared.`));
  };
  return (
    <div class="storm-clear">
      {armed ? (
        <>
          <p class="muted" role="status">
            Removes {what} from this device and from what it shares; your other devices keep theirs. Your answers and the record stay; gathering again finds positions anew.
          </p>
          <div class="actions">
            <button type="button" class="danger" disabled={props.disabled} onClick={clear}>
              Clear {plural(props.stored, 'position')}
            </button>
            <button type="button" class="secondary" onClick={() => setArmed(false)}>
              Cancel
            </button>
          </div>
        </>
      ) : (
        props.stored > 0 && (
          <div class="actions">
            <button type="button" class="secondary" disabled={props.disabled} onClick={() => (setNote(''), setArmed(true))}>
              Clear positions…
            </button>
          </div>
        )
      )}
      {note && !armed && (
        <p class="muted" role="status">
          {note}
        </p>
      )}
    </div>
  );
}

/**
 * Puzzles (§5.48): the share of cards, Collect (the size said on the first press, done on the
 * second: it is the one control here that can spend a few hundred MB), the dataset's address.
 */
function PuzzlesCard(props: { scope: StormScopeData }) {
  const scope = props.scope;
  const st = puzzleState.value;
  const prefs = puzzlePrefs.value;
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    void refreshPuzzles(scope).then(() => {
      const now = puzzleState.value;
      // The working set topped up in the background when there are candidates to fetch.
      const lichess = now ? now.ready - now.mined : 0;
      if (prefs.share > 0 && now && !now.running && now.candidates > lichess && lichess < WORKING_SET) void fillBodies(scope).then(() => refreshPuzzles(scope));
    });
  }, [scope, prefs.share, prefs.base, prefs.threats, trainData.value?.minedPuzzles]);
  const shards = Math.min(st?.shardsLeft ?? 0, SHARDS_PER_COLLECT);
  const mb = Math.round(shards * SHARD_MB);
  const allMb = Math.round((st?.shardsLeft ?? 0) * SHARD_MB);
  return (
    <section class="card storm-puzzles" aria-label="Puzzles">
      <div class="card-head">
        <h2>Puzzles</h2>
        <label class="storm-share">
          Share of cards{' '}
          <select value={prefs.share} onChange={(e) => setPuzzlePrefs({ share: Number(e.currentTarget.value) })}>
            {SHARES.map((n) => (
              <option key={n} value={n}>
                {n}%
              </option>
            ))}
          </select>
        </label>
      </div>
      <p class="muted">Lichess puzzles from games that went through your lines, and puzzles a batch mined from simulated games of them, dealt among the positions. Before a move, a puzzle and a position look the same.</p>
      {st && (
        <p data-testid="puzzle-count">
          {st.ready} ready{st.mined ? ` (${st.mined} from simulated games${st.threats ? `, ${st.threats} of them your opponent’s threats` : ''})` : ''} · {st.candidates} found · {st.scanned} of {st.anchors} positions read
        </p>
      )}
      {st?.minedNotes.map((n) => (
        <p key={n} class="warn">
          {n}
        </p>
      ))}
      <div class="actions">
        {st?.running ? (
          <button type="button" class="secondary" onClick={stopPuzzles}>
            Stop
          </button>
        ) : armed ? (
          <>
            <button type="button" onClick={() => (setArmed(false), void collect(scope))}>
              Collect: about {mb} MB
            </button>
            {(st?.shardsLeft ?? 0) > shards && (
              <button type="button" class="secondary" onClick={() => (setArmed(false), void collect(scope, true))}>
                Collect all: about {allMb} MB
              </button>
            )}
            <button type="button" class="secondary" onClick={() => setArmed(false)}>
              Cancel
            </button>
          </>
        ) : (
          <button type="button" class="secondary" disabled={!st || st.shardsLeft === 0} onClick={() => setArmed(true)}>
            {st && st.shardsLeft === 0 && st.anchors > 0 ? 'Collected' : 'Collect puzzles…'}
          </button>
        )}
      </div>
      {armed && !st?.running && (
        <p class="muted" role="status">
          Reads {shards} of the dataset’s index files ({st?.shardsLeft ?? 0} left in all) for the positions 12 to 24 plies into your lines, deepest first, then fetches {WORKING_SET} puzzles. Best on Wi-Fi.
          {(st?.shardsLeft ?? 0) > shards && ' Collect all goes on until every file is read or you press Stop, with the page open; what it has read is kept.'}
        </p>
      )}
      {st?.note && (
        <p class="muted" role="status">
          {st.note}
        </p>
      )}
      {st?.error && <p class="warn">{st.error}</p>}
      <details>
        <summary>The dataset’s address</summary>
        <input type="url" value={prefs.base} aria-label="The puzzle dataset’s address" onChange={(e) => setPuzzlePrefs({ base: e.currentTarget.value })} />
      </details>
    </section>
  );
}

type Data = NonNullable<typeof trainData.value>;

const chapterTitle = (data: Data, key: string) => data.chapters.get(key)?.headers.find(([k]) => k === 'ChapterName')?.[1] ?? key.split('/')[1]!;

/** The repertoire's studies, each with its chapters' keys (`<sid>/<cid>`), in the repertoire's order. */
function studiesOf(data: Data): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const k of data.chapters.keys()) {
    const sid = k.split('/')[0]!;
    out.set(sid, [...(out.get(sid) ?? []), k]);
  }
  return out;
}

/**
 * The scope the storm deals from and gathers for: a study, then one of its chapters, or the whole
 * repertoire. "Storm from here" on a move narrows it to the lines through that move.
 */
function ScopePicker(props: { data: Data; where: StormWhere; disabled: boolean }) {
  const { data, where } = props;
  const studies = studiesOf(data);
  return (
    <div class="storm-scope">
      <label>
        Study{' '}
        <select value={where.sid ?? ''} disabled={props.disabled} onChange={(e) => open({ name: 'storm', ...(e.currentTarget.value ? { sid: e.currentTarget.value } : {}) })}>
          <option value="">Whole repertoire</option>
          {[...studies.keys()].map((sid) => (
            <option key={sid} value={sid}>
              {data.studyNames.get(sid) ?? sid}
            </option>
          ))}
        </select>
      </label>
      {where.sid && (
        <label>
          Chapter{' '}
          <select value={where.cid ?? ''} disabled={props.disabled} onChange={(e) => open({ name: 'storm', sid: where.sid!, ...(e.currentTarget.value ? { cid: e.currentTarget.value } : {}) })}>
            <option value="">All chapters</option>
            {(studies.get(where.sid) ?? []).map((k) => (
              <option key={k} value={k.split('/')[1]}>
                {chapterTitle(data, k)}
              </option>
            ))}
          </select>
        </label>
      )}
      {where.at && <span class="muted">from the move {where.at.length ? where.at.join(' ') : 'at the start'}</span>}
    </div>
  );
}

interface BreakdownRow {
  key: string;
  name: string;
  r: RecordRow;
  open(): void;
}

/** Each study's record, its row opening the study's scope. */
function byStudy(data: Data, record: ReturnType<typeof recordOf>): BreakdownRow[] {
  return [...studiesOf(data).keys()].map((sid) => ({
    key: sid,
    name: data.studyNames.get(sid) ?? sid,
    r: recordOver(record, (k) => k.startsWith(`${sid}/`)).positions,
    open: () => open({ name: 'storm', sid }),
  }));
}

/** A study's chapters' records, each row opening the chapter's scope. */
function byChapter(data: Data, record: ReturnType<typeof recordOf>, sid: string): BreakdownRow[] {
  return (studiesOf(data).get(sid) ?? []).map((k) => ({
    key: k,
    name: chapterTitle(data, k),
    r: record.chapters.get(k)?.positions ?? blankRow(),
    open: () => open({ name: 'storm', sid, cid: k.split('/')[1]! }),
  }));
}

/** The record per study or chapter (§5.46): the answers, the share found, the average given up, the bands. */
function Breakdown(props: { title: string; head: string; rows: BreakdownRow[] }) {
  if (!props.rows.length) return null;
  return (
    <section class="card storm-record">
      <h2>{props.title}</h2>
      <table class="storm-chapters">
        <thead>
          <tr>
            <th>{props.head}</th>
            <th>Answered</th>
            <th>Found</th>
            <th>Given up</th>
            {/* The bands' bar has no heading: a cell, not an empty header. */}
            <td class="bar-cell" />
          </tr>
        </thead>
        <tbody>
          {props.rows.map(({ key, name, r, open: go }) => {
            const found = foundShare(r);
            const avg = averageWp(r);
            return (
              <tr key={key}>
                <td>
                  <button type="button" onClick={go}>
                    {name}
                  </button>
                </td>
                <td>{r.answered}</td>
                <td>{found === null ? '—' : `${Math.round(found)}%`}</td>
                <td>{avg === null ? '—' : formatWp(avg)}</td>
                <td class="bar-cell">
                  <BandBar bands={r.bands} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

function Record(props: { r: RecordRow; title: string }) {
  const r = props.r;
  const found = foundShare(r);
  const avg = averageWp(r);
  return (
    <section class="card storm-record">
      <h2>{props.title}</h2>
      {r.answered === 0 ? (
        <p class="muted">No answers yet.</p>
      ) : (
        <>
          <p>
            {r.answered} answered · {found === null ? '—' : `${Math.round(found)}% found`} · {avg === null ? '' : `${formatWp(avg)} of the game given up on average`}
            {r.set ? ` · ${r.set} in sets` : ''}
          </p>
          <BandBar bands={r.bands} label="Answers by band" />
        </>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ the board */

/** A line shown on a card's board (§5.154): its position, its last move, and whether a move there branches it. */
interface BoardView {
  fen: string;
  lastUci: string | undefined;
  movable: boolean;
  onMove(uci: string): void;
}

/**
 * A card's board: the position, or once a move is played the position after it (the move stays
 * while it is graded and the verdict is read); arrows drawn on it stay until the next card. With a
 * line shown (`view`), the line's position instead, one board throughout.
 */
/** What the Chessnut Move is handed with a card (CHESSNUT.md §6 part (c); the storm passes it from part (e)). */
interface CardMirror {
  /** The user's move once graded, lit in its band's brush. */
  played?: { uci: string; brush: string } | undefined;
  /** A held card: the position a take-back by hand returns to, and Try again. */
  undo?: { fen: string; run(): void } | undefined;
  /** The position to set up instead of the one shown (the setup's earlier position, `playArrival`). */
  fen?: string | undefined;
  /** With `fen`: the move lit as the last one there (none for the setup's earlier position). */
  lastUci?: string | undefined;
}

/** The board's brush for a verdict's move (CHESSNUT.md §4.7): the top move bright green, else its band's. */
const PLAYED_BRUSH: Record<string, string> = { great: 'bandGreat', good: 'bandGood', ok: 'bandOk', bad: 'bandBad', blunder: 'bandBlunder' };
const playedBrush = (v: StormAnswer, puzzle: boolean): string | undefined => (topFound(v, puzzle) ? 'bandBest' : PLAYED_BRUSH[v.band]);

function CardBoard(props: { item: StormItem; asking: boolean; onMove(uci: string, board?: boolean): void; arrows?: Arrow[]; sketch: string; draw?: boolean; burst?: string | undefined; view?: BoardView | undefined; mirror?: CardMirror | undefined }) {
  const p = props.item.card;
  const puzzle = props.item.puzzle;
  const step = props.item.step ?? 0;
  const base = puzzle ? puzzleFen(props.item) : p.fen;
  const played = props.item.played;
  const view = props.view;
  const fen = view?.fen ?? ((played && fenAfterUci(base, played)) || base);
  const pos = useMemo(() => positionOf(fen)!, [fen]);
  const [promotion, setPromotion] = useState<{ orig: Key; dest: Key } | undefined>(undefined);
  // Only the side asked moves, and only before its move is played (a puzzle's reply is the board's).
  const mine = pos.turn === (puzzle ? puzzle.solver : p.side);
  const dests = (view ? view.movable : props.asking && mine && fen === base) ? (chessgroundDests(pos) as Map<Key, Key[]>) : new Map<Key, Key[]>();
  const lastUci = view ? view.lastUci : (played ?? (puzzle && step ? puzzle.plies[step - 1]!.uci : p.arrived?.uci));
  const last = lastUci ? ([sq(lastUci, 0), sq(lastUci, 2)] as [Key, Key]) : undefined;
  const send = view ? view.onMove : props.onMove;
  const burst = view ? undefined : props.burst;
  // The board's position is the one shown (after the move played: the link puts back a move whose
  // position the site leaves as it was, PLAN.md §5.153's part (b) note). A move read there comes as
  // standard UCI (castling e1g1) and goes on in this board's own form (castling e1h1, as
  // `normalizeMove` gives it), so it enters exactly as a move on the screen does.
  const m = props.mirror;
  const mirrorFen = m?.fen ?? fen;
  useBoardMirror(
    m
      ? {
          fen: mirrorFen,
          movable: mirrorFen === fen && dests.size > 0,
          orientation: p.side,
          // A line shown has its own last move; the user's move is lit only on the card's position.
          marks: { lastUci: m.fen !== undefined ? m.lastUci : lastUci, arrows: props.arrows, played: view ? undefined : m.played },
          onMove: (uci) => {
            const move = parseUci(uci);
            const u = move && mirrorFen === fen ? makeUci(normalizeMove(pos, move)) : uci;
            if (view) view.onMove(u);
            else props.onMove(u, true);
          },
          undo: m.undo,
        }
      : undefined,
  );
  const onMove = (orig: Key, dest: Key) => {
    const piece = pos.board.get(parseSquare(orig)!);
    if (piece?.role === 'pawn' && (dest[1] === '8' || dest[1] === '1')) return setPromotion({ orig, dest });
    send(makeUci(normalizeMove(pos, { from: parseSquare(orig)!, to: parseSquare(dest)! })));
  };
  return (
    <div class="train-board">
      <Board
        fen={fen}
        orientation={p.side}
        turn={pos.turn}
        dests={dests}
        lastMove={last}
        check={pos.isCheck()}
        shapes={[]}
        autoShapes={props.arrows ?? []}
        drawMode={!!props.draw}
        brush="green"
        onMove={onMove}
        badge={burst && played ? { square: played.slice(2, 4), symbol: CLASSIFICATION.best.symbol, colour: CLASSIFICATION.best.colour, word: CLASSIFICATION.best.word } : undefined}
        celebrate={burst && played ? { square: played.slice(2, 4), key: burst } : undefined}
        sketchKey={props.sketch}
        promotion={
          promotion && {
            dest: promotion.dest,
            onPick: (role) => {
              setPromotion(undefined);
              if (role) send(makeUci({ from: parseSquare(promotion.orig)!, to: parseSquare(promotion.dest)!, promotion: role }));
            },
          }
        }
      />
    </div>
  );
}

/* ------------------------------------------------------------------ a card */

function Clock(props: { s: StormSession }) {
  const ms = clockLeft(props.s);
  const sec = Math.ceil(ms / 1000);
  const running = props.s.endsAt !== undefined;
  return (
    <span class={`storm-clock${ms < STORM.lowTimeMs ? ' low' : ''}${running ? '' : ' stopped'}`} data-testid="storm-clock" title={running ? 'Running: a position waits for your move' : 'Stopped while nothing is asked'}>
      {Math.floor(sec / 60)}:{String(sec % 60).padStart(2, '0')}
    </span>
  );
}

/** The storm's head: the clock, the points, and the streak towards its next multiplier (§8.1). */
function Hud(props: { s: StormSession }) {
  const s = props.s;
  if (s.mode === 'show') {
    const graded = s.history.filter((h) => h.answer && h.answer.band !== 'unanswered' && h.answer.band !== 'unknown');
    const found = graded.filter((h) => h.answer!.band === 'great' || h.answer!.band === 'good').length;
    return (
      <div class="storm-hud storm-hud-set" data-testid="storm-show">
        <div class="storm-hud-cell">
          <span class="storm-hud-label">Position</span>
          <span class="storm-hud-value">{`${s.history.length} of ${s.total}`}</span>
        </div>
        <div class="storm-hud-cell">
          <span class="storm-hud-label">Found</span>
          <span class="storm-hud-value" data-testid="storm-show-found">{`${found} of ${graded.length}`}</span>
        </div>
      </div>
    );
  }
  if (s.mode === 'set') {
    const t = setTally(s.history);
    return (
      <div class="storm-hud storm-hud-set" data-testid="storm-set">
        <div class="storm-hud-cell">
          <span class="storm-hud-label">{s.pass === 2 ? 'Second pass' : 'Position'}</span>
          <span class="storm-hud-value">{s.pass === 2 ? `${t.again} done` : `${s.history.length} of ${s.total}`}</span>
        </div>
        <div class="storm-hud-cell">
          <span class="storm-hud-label">Found first time</span>
          <span class="storm-hud-value">{t.first}</span>
        </div>
      </div>
    );
  }
  const mult = Math.min(STORM.streakMax, 1 + Math.floor(s.streak / STORM.streakStep));
  const fill = mult >= STORM.streakMax ? 1 : (s.streak % STORM.streakStep) / STORM.streakStep;
  return (
    <div class="storm-hud">
      <div class="storm-hud-cell">
        <span class="storm-hud-label">Time</span>
        <Clock s={s} />
      </div>
      <div class="storm-hud-cell">
        <span class="storm-hud-label">Points</span>
        <strong class="storm-hud-value storm-points" data-testid="storm-points">
          {s.points}
        </strong>
      </div>
      <div class="storm-hud-cell storm-hud-streak" title={`Streak ${s.streak}: a good answer scores ×${mult}; ${STORM.streakStep} in a row add one, up to ×${STORM.streakMax}. A mistake ends it.`}>
        <span class="storm-hud-label">Streak {s.streak}</span>
        <span class="storm-combo">
          <span class="storm-combo-bar">
            <span style={{ width: `${Math.round(fill * 100)}%` }} />
          </span>
          <span class="storm-mult">×{mult}</span>
        </span>
      </div>
    </div>
  );
}

/** The session so far, one mark per position in its band's colour. */
function Strip(props: { s: StormSession }) {
  const items = props.s.history;
  if (items.length < 2 && !items[0]?.answer) return null;
  const shown = items.slice(-40);
  return (
    <ol class="storm-strip" aria-label="This session’s answers">
      {shown.map((it, i) => {
        const b = it.answer?.band;
        const word = it.answer ? (it.puzzle ? (PUZZLE_WORD[it.answer.band] ?? BAND_WORD[it.answer.band]) : bandWord(it.answer, false)) : 'Now';
        const top = !!it.answer && topFound(it.answer, !!it.puzzle);
        return <li key={i} class={b ? `band-${b}${top ? ' best' : ''}` : 'current'} title={`${it.answer?.userSan ? it.answer.userSan + ' · ' : ''}${top ? 'Best move' : word}`} />;
      })}
    </ol>
  );
}

function Card(props: { s: StormSession; scope: StormScopeData }) {
  const s = props.s;
  const item = s.item;
  const phase = s.phase;
  const held = phase === 'held';
  // Draw mode (touch): a drag draws an arrow, a tap a circle; off again for each new card.
  const [draw, setDraw] = useState(false);
  const sketch = item ? `${item.card.card}|${s.pass}` : '';
  useEffect(() => setDraw(false), [sketch]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A card's note being written (§5.91) takes every key.
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
      const now = stormSession.peek();
      if (!now || now.phase === 'done') return;
      // A line shown (§5.154): ← → step it, Escape puts it away (not the session).
      if (stormLineNow(now) && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Escape')) {
        e.preventDefault();
        if (e.key === 'Escape') closeStormLine();
        else stormLineStep(e.key === 'ArrowLeft' ? -1 : 1);
        return;
      }
      const follow = followUpsOf(now);
      // Show and grade (§5.152): 2 and 4 as in the trainer's (§5.9), a held key one press; Space or
      // Enter shows the moves too.
      const press = now.mode === 'show' ? pressOf(e.key) : undefined;
      if (press === 'next' || press === 'wrong') {
        e.preventDefault();
        if (!e.repeat) showGradePress(press);
        return;
      }
      if (now.mode === 'show' && (e.key === ' ' || e.key === 'Enter') && now.phase === 'solving' && !now.movesShown) {
        e.preventDefault();
        return showMoves();
      }
      if (e.key === 'Escape') endStorm('stop');
      else if ((e.key === ' ' || e.key === 'Enter') && now.phase === 'verdict') nextCard();
      else if ((e.key === ' ' || e.key === 'Enter') && now.phase === 'setup') playOnScreen();
      else if (e.key === 'p' && (now.phase === 'verdict' || now.phase === 'held') && now.nextAt !== undefined) pauseVerdict();
      else if (e.key === 't' && canTryAgain(now)) tryAgain();
      else if (e.key === 's' && (now.phase === 'held' || triesGoOn(now))) showMove();
      else if (e.key === 'r' && follow.includes('refutation')) showStormLine('refutation');
      else if (e.key === 'l' && follow.includes('line')) showStormLine('after');
      else if (e.key === 'c' && follow.includes('continue')) void continueCard();
      else if (e.key === 'a' && now.item && now.phase !== 'grading') analyse(now.item, props.scope.route);
      else return;
      e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [props.scope.route]);
  // The ring's buttons, when they come as media keys rather than key events (§5.9).
  const showing = s.mode === 'show';
  useEffect(() => {
    if (!showing) return;
    const keys = holdMediaKeys({ onNext: () => showGradePress('next'), onPrevious: () => showGradePress('wrong') });
    return () => keys.stop();
  }, [showing]);
  if (!item) return <p class="muted">Dealing…</p>;
  const f = facts(item.card);
  const v = item.answer;
  const asking = phase === 'solving';
  // The disguise (§13): before a move a puzzle and a position read the same.
  const hush = s.disguise && !v;
  // Try again on any verdict (practice once the answer counted); a set card found on a retry
  // goes on with the best hidden: for the top move, or after it.
  const again = canTryAgain(s);
  const more = triesGoOn(s);
  // The top move played: said so, and celebrated on the board (a new burst for each answer).
  const top = !!v && phase === 'verdict' && topFound(v, !!item.puzzle);
  const burst = top ? `${item.card.card}|${s.pass}|${item.attempts ?? 0}` : undefined;
  // The best move stays off the panel while a set holds the card, or offers more tries, and it
  // wasn't asked for (§17.3); the top move played is the best.
  const showBest = !!v && (s.mode !== 'set' || (!held && !more) || s.revealed || top);
  const best = storedList(item.card)[0];
  // Show and grade (§5.152): every move by its band once shown or answered, on the card's own
  // position (the move named is a thin blue line over its arrow).
  const moves = showing && !item.puzzle && (s.movesShown || v) ? shownMoves(storedList(item.card), STORM) : [];
  const arrows: Arrow[] = showing ? bandArrows(moves, v?.userUci) : s.revealed && best && !item.puzzle ? [{ orig: best.uci.slice(0, 2), dest: best.uci.slice(2, 4), brush: 'green' }] : [];
  const boardItem = showing && v ? { ...item, played: undefined } : item;
  const turn = positionOf(item.puzzle ? puzzleFen(item) : item.card.fen)?.turn ?? item.card.side;
  // After the verdict (§5.154): the line shown, what the verdict offers, and a continued card's reply.
  const shown = stormLineNow(s);
  const lineNow = shown?.line;
  const view: BoardView | undefined = lineNow
    ? {
        fen: shown.pendingFen ?? lineFen(lineNow),
        lastUci: shown.pendingFen ? undefined : (moveAt(lineNow, lineNow.currentIdx)?.uci ?? item.card.arrived?.uci),
        movable: !shown.busy,
        onMove: stormLineMove,
      }
    : undefined;
  const follow = followUpsOf(s);
  const replying = !!s.replying;
  const continued = !!item.by;
  const band = replying ? 'checking' : (v?.band ?? (phase === 'grading' ? 'checking' : 'none'));
  const settingUp = phase === 'setup';
  const title = replying
    ? 'Opponent to move…'
    : settingUp
    ? 'Setting up the board…'
    : v
    ? v.self
      ? SELF_WORD[v.self]!
      : item.puzzle
        ? (PUZZLE_WORD[v.band] ?? '')
        : top
          ? 'Best move!'
          : (TITLE_WORD[v.band] ?? '')
    : phase === 'grading' && !item.puzzle
      ? 'Checking…'
      : showing
        ? s.movesShown
          ? 'Was yours a good one?'
          : 'Think of a move'
        : item.puzzle?.threat
          ? threatQuestion(item.puzzle)
          : 'Find a good move';
  const left = STORM.setRetryMax - (item.attempts ?? 0);
  // A card tried again (or back in the second pass): its first answer is the one that counts.
  const counted = s.history.find((h) => h.card.card === item.card.card)?.answer;
  const arrived = item.card.arrived;
  const line = replying
    ? `${v?.userSan || 'Your move'} played: the reply comes next`
    : v
    ? item.puzzle
      ? `${v.userSan || '—'}${v.points ? ` · ${v.points > 0 ? '+' : ''}${v.points}` : ''}`
      : answerLine(s.mode === 'storm' ? { ...v, points: 0 } : v, f)
    : showing && s.movesShown
      ? 'Found if it was a green arrow, Missed if not; or play it to have it graded'
      : continued && arrived
        ? `${item.by} answered ${numbered(arrived.before, arrived.san)} · ${turn === 'white' ? 'White' : 'Black'} to play · not counted`
        : settingUp
          ? `${turn === 'white' ? 'White' : 'Black'} to play · asked once the board shows the position`
          : `${turn === 'white' ? 'White' : 'Black'} to play${showing ? ', then show the moves' : ''}`;
  // The Chessnut Move (CHESSNUT.md §5.2): the position shown, set up first (with `playArrival` the
  // one before the arrival), the move once graded in its band's colour, a held card's take-back by
  // hand as Try again, and once the move is shown, the card's own position with the best lit.
  const base = item.puzzle ? puzzleFen(item) : item.card.fen;
  const baseLast = item.puzzle && item.step ? item.puzzle.plies[item.step - 1]!.uci : item.card.arrived?.uci;
  const brush = v && !v.self && item.played ? playedBrush(v, !!item.puzzle) : undefined;
  const shownBack = s.revealed && !!item.played && !showing;
  const mirror: CardMirror = {
    played: brush && !shownBack ? { uci: item.played!, brush } : undefined,
    undo: held && again ? { fen: base, run: tryAgain } : undefined,
    ...(s.setupAt === 'before' && item.card.arrived ? { fen: item.card.arrived.before, lastUci: undefined } : shownBack ? { fen: base, lastUci: baseLast } : {}),
  };
  const timed = (phase === 'verdict' || held) && s.nextAt !== undefined;
  return (
    <div class="train-grid storm-card" data-mode={s.mode} data-phase={phase} data-fen={item.card.fen} data-side={item.card.side} data-card={item.card.card} data-step={item.step ?? 0} data-line={item.puzzle ? '' : positionLineKey(item.card)}>
      <CardBoard item={boardItem} asking={asking} onMove={(u, board) => void answerMove(u, { board: !!board })} arrows={view ? [] : arrows} sketch={sketch} draw={draw} burst={burst} view={view} mirror={mirror} />
      <div class="train-panel storm-panel">
        <Hud s={s} />
        <Strip s={s} />
        <Where item={item} hush={hush} />
        <div class={`storm-status band-${band}${top ? ' best' : ''}`} role="status" data-testid="storm-verdict">
          <p class={`storm-title${top ? ' best-found' : ''}`} key={burst ?? 'title'}>
            {!v && <span class={`storm-side side-${turn}`} aria-hidden="true" />}
            {top && <span class="storm-star" aria-hidden="true">★</span>}
            {title}
            {v && !replying && s.mode === 'storm' && typeof v.points === 'number' && v.points !== 0 && <span class={`storm-delta ${v.points > 0 ? 'up' : 'down'}`}>{`${v.points > 0 ? '+' : ''}${v.points}`}</span>}
          </p>
          <p class="storm-line">{line}</p>
        </div>
        <BoardNote />
        {counted && counted !== v && !counted.unanswered && (
          <p class={`storm-counted band-${counted.band}`} data-testid="storm-counted">
            Counted: the first answer, <span>{answerWords(counted, !!item.puzzle)}</span>
          </p>
        )}
        {shown && <LineBox shown={shown} fen={item.card.fen} />}
        {s.followNote && (
          <p class="muted storm-hint" data-testid="storm-follow-note">
            {s.followNote}
          </p>
        )}
        {v && held && !s.revealed && (
          <p class="muted storm-hint">{left > 0 ? `Play it again: ${plural(left, 'attempt')} left, then the move is shown.` : 'No attempts left: show the move to go on.'}</p>
        )}
        {more && <p class="muted storm-hint">{top ? 'Try again to look at other moves, or go on.' : 'Found, but not the top move: try again for it, or go on.'}</p>}
        {v && showBest && !item.puzzle && v.band !== 'unknown' && (
          <p class="muted storm-best" title={sourceTitle(v)}>
            {bestLine(v, f)}
          </p>
        )}
        {v && showBest && !item.puzzle && !continued && v.band !== 'unanswered' && <MaiaNote p={item.card} elo={s.elo} />}
        {v && showBest && !item.puzzle && !continued && v.band !== 'unanswered' && <KindsNote p={item.card} elo={s.elo} />}
        {v && showBest && item.puzzle && (
          <p class="muted storm-best" data-testid="puzzle-facts">
            Solution: {solution(item.puzzle)} · {puzzleFacts(item.puzzle)}
          </p>
        )}
        {timed && s.nextIn !== undefined && (
          <div class="storm-next" aria-hidden="true">
            <span key={s.nextAt} style={{ animationDuration: `${s.nextIn}ms` }} />
          </div>
        )}
        <div class="actions train-actions">
          {settingUp && (
            <button type="button" class="primary" title="Answer on the screen now; the board finishes setting up by itself" onClick={playOnScreen}>
              Play on the screen <kbd>Space</kbd>
            </button>
          )}
          {showing && asking && (
            <>
              {s.movesShown ? (
                <button type="button" class="primary" title="Your move was a good one (a green arrow): counted as Good, and on to the next" onClick={() => selfGrade(true)}>
                  Found <kbd>2</kbd>
                </button>
              ) : (
                <button type="button" class="primary" onClick={showMoves}>
                  Show the moves <kbd>2</kbd>
                </button>
              )}
              <button type="button" class="secondary" title="Your move wasn’t a good one, or you had none: counted as a Mistake, and the position comes back" onClick={() => selfGrade(false)}>
                Missed <kbd>4</kbd>
              </button>
            </>
          )}
          {again && (
            <button type="button" class={held ? 'primary' : 'secondary'} onClick={tryAgain}>
              Try again <kbd>T</kbd>
            </button>
          )}
          {(held || (more && !top)) && (
            <button type="button" class="secondary" onClick={showMove}>
              Show the move <kbd>S</kbd>
            </button>
          )}
          {follow.includes('refutation') && shown?.kind !== 'refutation' && (
            <button type="button" class="secondary" title="Your move, and how the opponent punishes it: Stockfish’s line, stepped with ← →" onClick={() => showStormLine('refutation')}>
              Show refutation <kbd>R</kbd>
            </button>
          )}
          {follow.includes('line') && shown?.kind !== 'after' && (
            <button type="button" class="secondary" title="Your move, and Stockfish’s line after it, stepped with ← →" onClick={() => showStormLine('after')}>
              Show line <kbd>L</kbd>
            </button>
          )}
          {follow.includes('continue') && (
            <button
              type="button"
              class="secondary"
              title={`The opponent replies (Maia at ${s.elo}, or Stockfish without Maia), and you find a good move again: graded, not counted`}
              onClick={() => void continueCard()}
            >
              Continue <kbd>C</kbd>
            </button>
          )}
          {phase === 'verdict' && (
            <button type="button" class="primary" onClick={nextCard}>
              {s.mode === 'storm' ? 'Next' : 'Next position'} <kbd>{showing ? '2' : 'Space'}</kbd>
            </button>
          )}
          {timed && (
            <button
              type="button"
              class="secondary"
              title={held ? 'Keep the move on the board: Try again waits for you' : s.mode === 'storm' ? 'Keep this position on the board; the clock is stopped' : 'Keep this position on the board: the next waits for you'}
              onClick={pauseVerdict}
            >
              Pause <kbd>P</kbd>
            </button>
          )}
          {/* Always there, so no button moves under a finger; not while a move is being graded. */}
          <button
            type="button"
            class="secondary"
            disabled={phase === 'grading'}
            title={
              s.mode === 'show'
                ? asking
                  ? 'Pass this position and open the analysis board: nothing is counted'
                  : 'Open the analysis board here'
                : s.mode === 'set'
                ? (held || (asking && !s.practice)) && !s.revealed
                  ? 'Show the move and open the analysis board; it counts as shown, and the position comes back in the second pass'
                  : 'Open the analysis board here; the set waits'
                : asking && !s.practice
                  ? 'Pass this position and open the analysis board: no points, the streak ends, and the clock waits'
                  : 'Open the analysis board here; the clock waits'
            }
            onClick={() => analyse(item, props.scope.route)}
          >
            Analyse <kbd>A</kbd>
          </button>
          {v && (held || phase === 'verdict') && <SaveMistake item={item} />}
          <button type="button" aria-pressed={draw} aria-label="Draw mode" title="Draw arrows and circles to think with" class={`secondary touch-only storm-draw${draw ? ' on' : ''}`} onClick={() => setDraw(!draw)}>
            ✎
          </button>
          <button type="button" class="secondary storm-end" onClick={() => endStorm('stop')}>
            End <kbd>Esc</kbd>
          </button>
        </div>
        {phase === 'verdict' && s.mode === 'storm' && s.nextAt === undefined && <p class="muted storm-hint">Paused: the clock is stopped until the next position.</p>}
        {/* Under the buttons, so twelve rows never push them out of view. */}
        {moves.length > 0 && <ShowList item={item} moves={moves} pick={asking ? (u) => void answerMove(u) : undefined} />}
      </div>
    </div>
  );
}

/** A move with its number, from the position it is played in ("14. Nf3", "14… Nf6"). */
function numbered(fen: string, san: string): string {
  const [, turn, , , , full] = fen.split(' ');
  return `${Number(full) || 1}${turn === 'b' ? '…' : '.'} ${san}`;
}

/**
 * The line on the card's board (§5.154): a mistake's refutation or the line after a great move,
 * stepped with ← → or its moves, branched by a move on the board; ← Back (Escape) puts it away.
 */
function LineBox(props: { shown: ShownLine; fen: string }) {
  const { shown } = props;
  const title = shown.kind === 'refutation' ? `Refutation of ${numbered(props.fen, shown.san)}` : `Line after ${numbered(props.fen, shown.san)}`;
  const back = (
    <button type="button" class="secondary" onClick={closeStormLine}>
      ← Back <kbd>Esc</kbd>
    </button>
  );
  return (
    <div class={`storm-line-box ${shown.kind}`} data-testid="storm-line" data-kind={shown.kind}>
      {shown.line ? (
        <EngineLinePanel line={shown.line} busy={shown.busy} title={title} hint="← → to step · a move on the board branches" onMain={stormLineToMain} onAlt={stormLineToAlt} onStep={stormLineStep}>
          {back}
        </EngineLinePanel>
      ) : (
        <div class="engine-line-box" data-testid="engine-line">
          <p class="muted">{shown.busy ? `${title} · Stockfish is looking…` : 'Stockfish gave no line here.'}</p>
          <div class="actions">{back}</div>
        </div>
      )}
    </div>
  );
}

/**
 * Show and grade's moves (§5.152): every move Stockfish scored, best first, with its band, score
 * and win% given up; while the card waits, a tap names the move the user had in mind and grades it.
 */
function ShowList(props: { item: StormItem; moves: readonly ShownMove[]; pick: ((uci: string) => void) | undefined }) {
  const pos = positionOf(props.item.card.fen);
  const mine = props.item.answer?.userUci;
  return (
    <ol class="storm-show-list" data-testid="storm-show-list" aria-label="Every move Stockfish scored">
      {props.moves.map((m) => (
        <li key={m.uci}>
          <button
            type="button"
            class={`storm-show-move band-${m.band}${m.top ? ' best' : ''}${m.uci === mine ? ' mine' : ''}`}
            disabled={!props.pick}
            title={props.pick ? 'This was my move: grade it' : m.uci === mine ? 'Your move' : ''}
            onClick={() => props.pick?.(m.uci)}
          >
            <span class="storm-show-rank">{m.rank}</span>
            <span class="storm-show-san">{pos ? uciToSan(pos, m.uci) : m.uci}</span>
            <span class="storm-show-band">{m.top ? 'Best' : BAND_WORD[m.band]}</span>
            <span class="storm-show-cp">{formatCp(m.score)}</span>
            <span class="storm-show-wp">{typeof m.wp === 'number' && m.wp >= 0.05 ? `−${formatWp(m.wp)}` : ''}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

function MaiaNote(props: { p: StoredPosition; elo: number }) {
  const words = maiaWords(props.p, props.elo);
  return words ? (
    <p class="muted storm-maia" data-testid="storm-maia" title="Maia 3 (CSSLab): the move human players of a rating are likely to play. The difficulty is the rating at which it finds a good move half the time.">
      {words}
    </p>
  ) : null;
}

/** "Save as a mistake" (§5.74): the position into the game cards, whether or not it was answered well. */
function SaveMistake(props: { item: StormItem }) {
  const saved = stormMistakeSaved(props.item);
  const card = saved ? stormMistakeCard(props.item) : undefined;
  // The priority it will be saved with (§5.172), for this card only.
  const [pick, setPick] = useState<{ item: StormItem; r: CardRank } | undefined>(undefined);
  const rank = pick?.item === props.item ? pick.r : 'normal';
  return (
    <>
    <button
      type="button"
      class="secondary"
      disabled={saved}
      data-testid="storm-save-mistake"
      title={saved ? 'In your game cards' : 'Into the game cards, to find the move again on another day (with the move you played when it went wrong); nothing is scored'}
      onClick={() => void saveStormMistake(props.item, rank)}
    >
      {saved ? 'Saved as a mistake' : 'Save as a mistake'}
    </button>
    <SaveRankSelect card={card?.card} value={rank} onPick={(r) => setPick({ item: props.item, r })} />
    {card && <NoteButton {...card} onOpen={pauseVerdict} />}
    </>
  );
}

/* ------------------------------------------------------------------ the review */

/** The review list's lines shown (a per-device convenience). */
const LINES_KEY = 'repworks-storm-review-lines';

/** A retry's move once graded, in its band's brush (a puzzle's wrong move too; its right moves go on). */
function retryPlayed(retry: StormItem): CardMirror['played'] {
  const v = retry.answer;
  const brush = v && retry.played ? playedBrush(v, !!retry.puzzle) : undefined;
  return brush ? { uci: retry.played!, brush } : undefined;
}

function Review(props: { s: StormSession; scope: StormScopeData }) {
  const s = props.s;
  const items = s.history;
  const [at, setAtState] = useState(() => Math.min(s.reviewAt ?? 0, Math.max(0, items.length - 1)));
  const setAt = (i: number) => {
    const n = Math.max(0, Math.min(items.length - 1, i));
    setAtState(n);
    if (s.retry) retryFromReview(undefined);
  };
  const item = items[at];
  const retry = s.retry;
  const [lines, setLinesState] = useState(() => {
    try {
      return localStorage.getItem(LINES_KEY) === '1';
    } catch {
      return false;
    }
  });
  const setLines = (on: boolean) => {
    setLinesState(on);
    try {
      localStorage.setItem(LINES_KEY, on ? '1' : '0');
    } catch {
      /* kept for this page only */
    }
  };
  // The keys read the row picked as rendered: an effect registered again after each pick ran a
  // frame late, and a key pressed in that frame acted on the row before. A step by key is kept
  // here at once too: two presses inside one frame both read the row as last rendered, and the
  // second was lost (a flaky e2e run, 2026-12-16).
  const keyed = useRef({ at, items, setAt, route: props.scope.route });
  keyed.current = { at, items, setAt, route: props.scope.route };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = (e.target as HTMLElement | null)?.tagName;
      if (t === 'SELECT' || t === 'INPUT' || t === 'TEXTAREA' || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
      const now = stormSession.peek();
      const { at, items, setAt, route } = keyed.current;
      if (e.key === 'b') toggleShown(at);
      else if (e.key === 't') retryFromReview(now?.retry ? undefined : at);
      else if (e.key === 'a' && items[at]) analyse(items[at]!, route, at);
      else if (e.key === 'ArrowDown' || e.key === 'ArrowRight' || e.key === 'j' || e.key === 'ArrowUp' || e.key === 'ArrowLeft' || e.key === 'k') {
        const to = Math.max(0, Math.min(items.length - 1, at + (e.key === 'ArrowDown' || e.key === 'ArrowRight' || e.key === 'j' ? 1 : -1)));
        keyed.current = { ...keyed.current, at: to };
        setAt(to);
      } else return;
      e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  const tally = s.mode === 'set' ? setTally(items) : undefined;
  const shown = item?.shown;
  const best = item ? storedList(item.card)[0] : undefined;
  const mine = item?.answer?.userUci;
  // Show and grade's review shows every move again with the best (§5.152).
  const arrows: Arrow[] = item?.puzzle
    ? []
    : s.mode === 'show' && shown
      ? bandArrows(shownMoves(storedList(item!.card), STORM), mine)
      : [...(shown && best ? [{ orig: best.uci.slice(0, 2), dest: best.uci.slice(2, 4), brush: 'green' }] : []), ...(mine && mine !== best?.uci ? [{ orig: mine.slice(0, 2), dest: mine.slice(2, 4), brush: 'red' }] : [])];
  // The session's own figures: answered (an unanswered card aside), found, given up, the bands.
  const answered = items.filter((i) => i.answer && i.answer.band !== 'unanswered');
  const graded = answered.filter((i) => i.answer!.band !== 'unknown');
  const found = graded.filter((i) => i.answer!.band === 'great' || i.answer!.band === 'good').length;
  const wps = graded.map((i) => i.answer!.wp).filter((w): w is number => typeof w === 'number');
  const bands = { great: 0, good: 0, ok: 0, bad: 0, blunder: 0, unknown: 0 } as RecordRow['bands'];
  for (const i of graded) bands[i.answer!.band as keyof RecordRow['bands']]++;
  const again = s.mode === 'storm' ? 'Another storm' : s.mode === 'show' ? 'Another show and grade' : 'Another set';
  const label = (it: StormItem) => (it.puzzle ? 'Puzzle' : positionLineLabel(it.card));
  // The row's title: where it is, and Maia's difficulty when known (§5.82).
  const rowTitle = (it: StormItem) => {
    const d = it.puzzle ? null : difficulty(it.card.maia, storedList(it.card), STORM);
    return `${it.card.names[0] ?? ''} ${label(it)}${d ? ` · difficulty ${difficultyWords(d)}` : ''}`.trim();
  };
  return (
    <div class="storm-review">
      <section class="card storm-result">
        <div class="storm-result-head">
          {s.mode === 'storm' ? (
            <div class="storm-result-score">
              <strong>{s.points}</strong>
              <span>point{Math.abs(s.points) === 1 ? '' : 's'}</span>
            </div>
          ) : s.mode === 'show' ? (
            <div class="storm-result-score">
              <strong>
                {found}/{graded.length}
              </strong>
              <span>found</span>
            </div>
          ) : (
            tally && (
              <div class="storm-result-score">
                <strong>
                  {tally.first}/{tally.asked}
                </strong>
                <span>found first time</span>
              </div>
            )
          )}
          <div class="storm-result-facts">
            <p class="storm-summary" data-testid="storm-summary">
              {s.note}{' '}
              {s.mode === 'storm' ? (
                <>
                  <strong>{s.points}</strong> point{Math.abs(s.points) === 1 ? '' : 's'} from {answered.length} answered
                </>
              ) : s.mode === 'show' ? (
                <>
                  <strong>{found}</strong> of {graded.length} found{answered.some((i) => i.answer!.self) ? ' · found and missed are your word, a move played is graded' : ''}
                </>
              ) : (
                tally && (
                  <>
                    <strong>{tally.first}</strong> of {tally.asked} found first time{tally.again ? ` · ${tally.againClean} of ${tally.again} in the second pass` : ''}
                  </>
                )
              )}
            </p>
            {graded.length > 0 && (
              <p class="muted">
                {found} of {graded.length} found{wps.length ? ` · ${formatWp(wps.reduce((a, b) => a + b, 0) / wps.length)} of the game given up on average` : ''}
              </p>
            )}
            {graded.length > 0 && <BandBar bands={bands} label="This session’s answers by band" />}
          </div>
        </div>
        <div class="actions">
          <button type="button" class="primary" onClick={() => void startStorm(props.scope, s.mode, { focus: s.focus ?? [], side: s.side ?? 'both' })}>
            {again}
          </button>
          <button type="button" class="secondary" onClick={() => void startStorm(props.scope, s.mode === 'storm' ? 'set' : 'storm', { focus: s.focus ?? [], side: s.side ?? 'both' })}>
            {s.mode === 'storm' ? `Set of ${STORM.setSize}` : 'Storm'}
          </button>
          <button type="button" class="secondary" onClick={() => (stormSession.value = undefined)}>
            Done
          </button>
          {props.scope.route.name === 'checklistStorm' && (
            <a class="button secondary" data-testid="storm-back-to-checklist" href={modeHash({ name: 'checklists', sid: props.scope.route.sid, side: props.scope.route.side, line: props.scope.route.line })}>
              Back to the checklist
            </a>
          )}
        </div>
      </section>
      {item && (
        <div class="train-grid storm-review-grid">
          {/* The Chessnut Move (CHESSNUT.md §5.2, part (f)): the retry set up at once, its move read and lit
              in its band's colour once graded. The review's rows are not followed (owner, 2026-11-25):
              the board stays as it is while the rows are looked through, until Try again. */}
          {retry ? (
            <CardBoard
              item={retry}
              asking={!retry.answer && !retry.played}
              onMove={(u, board) => void answerMove(u, { board: !!board })}
              sketch={`retry|${retry.card.card}`}
              mirror={{ played: retryPlayed(retry) }}
            />
          ) : (
            <CardBoard item={{ ...item, played: undefined, step: 0 }} asking={false} onMove={() => undefined} arrows={arrows} sketch={`review|${at}`} />
          )}
          <div class="train-panel storm-panel">
            <div class="storm-nav">
              <button type="button" class="secondary" aria-label="Previous position" disabled={at === 0} onClick={() => setAt(at - 1)}>
                ‹
              </button>
              <span class="storm-nav-count">
                Position {at + 1} of {items.length}
              </span>
              <button type="button" class="secondary" aria-label="Next position" disabled={at >= items.length - 1} onClick={() => setAt(at + 1)}>
                ›
              </button>
            </div>
            <Where item={item} hush={false} />
            {retry ? (
              <div class={`storm-status band-${retry.answer?.band ?? (retry.played ? 'checking' : 'none')}`} role="status">
                <p class="storm-title">{retry.answer ? (retry.puzzle ? PUZZLE_WORD[retry.answer.band] : TITLE_WORD[retry.answer.band]) : retry.played ? 'Checking…' : 'Try this one again'}</p>
                <p class="storm-line">{retry.answer ? (retry.puzzle ? retry.answer.userSan || '—' : verdictLine(retry.answer, facts(item.card))) : 'Nothing is scored'}</p>
              </div>
            ) : (
              item.answer && (
                <div class={`storm-status band-${item.answer.band}`}>
                  <p class="storm-title">{item.answer.self ? SELF_WORD[item.answer.self] : item.puzzle ? PUZZLE_WORD[item.answer.band] : TITLE_WORD[item.answer.band]}</p>
                  <p class="storm-line">{item.puzzle ? item.answer.userSan || '—' : answerLine(item.answer, facts(item.card))}</p>
                </div>
              )
            )}
            {!retry && item.later && item.later.length > 0 && (
              <p class="muted storm-later" data-testid="storm-later">
                Then {item.later.map((a) => answerWords(a, !!item.puzzle)).join(', then ')}: not counted
              </p>
            )}
            {item.puzzle && <p class="muted">{puzzleFacts(item.puzzle)}</p>}
            {shown && item.answer && (
              <p class="muted storm-best" title={item.puzzle ? '' : sourceTitle(item.answer)}>
                {item.puzzle ? `Solution: ${solution(item.puzzle)}` : bestLine(item.answer, facts(item.card))}
              </p>
            )}
            {shown && item.answer && !item.puzzle && <MaiaNote p={item.card} elo={s.elo} />}
            {shown && item.answer && !item.puzzle && <KindsNote p={item.card} elo={s.elo} />}
            <div class="actions">
              <button type="button" class="secondary" onClick={() => toggleShown(at)}>
                {s.mode === 'show' ? (shown ? 'Hide the moves' : 'Every move') : shown ? 'Hide best move' : 'Best move'} <kbd>B</kbd>
              </button>
              <button type="button" class="secondary" onClick={() => retryFromReview(retry ? undefined : at)}>
                {retry ? 'Back to the review' : 'Try again'} <kbd>T</kbd>
              </button>
              <button type="button" class="secondary" title="The analysis board, with the engine and the explorer; “Back to the storm” comes back here" onClick={() => analyse(item, props.scope.route, at)}>
                Analyse <kbd>A</kbd>
              </button>
              <SaveMistake item={item} />
            </div>
            <div class="storm-list-wrap">
              <div class="storm-list-head">
                <span class="muted">Every position</span>
                <button type="button" class="link" aria-pressed={lines} onClick={() => setLines(!lines)}>
                  {lines ? 'Hide lines' : 'Show lines'}
                </button>
              </div>
              <ol class={`storm-list${lines ? ' lines' : ''}`}>
                {items.map((it, i) => (
                  <li key={i}>
                    <button
                      type="button"
                      class={`storm-row band-${it.answer?.band ?? 'unanswered'}${i === at ? ' current' : ''}`}
                      title={rowTitle(it)}
                      onClick={() => setAt(i)}
                    >
                      <span class="storm-row-n">{i + 1}</span>
                      <span>{it.answer?.userSan || '—'}</span>
                      <span>{it.answer ? bandWord(it.answer, !!it.puzzle) : ''}</span>
                      <span>{it.answer && typeof it.answer.wp === 'number' ? formatWp(it.answer.wp) : '—'}</span>
                      <span>{it.shown && it.answer ? (it.puzzle ? (it.puzzle.plies[0]?.san ?? '') : facts(it.card).bestSan) : '…'}</span>
                      {lines && (
                        <span class="storm-row-where">
                          {it.card.names[0] ?? ''} <span class="muted">{label(it)}</span>
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const seconds = (ms: number) => `${Math.round(ms / 1000)} s`;
const duration = (ms: number) => (ms < 90_000 ? seconds(ms) : ms < 90 * 60_000 ? `${Math.round(ms / 60_000)} min` : `${(ms / 3_600_000).toFixed(1)} h`);

/**
 * The deepening's progress (§5.104): the run's count, pace and time left, each engine's search as
 * it stands (redrawn every second), and the positions searched last.
 */
function DeepenProgress() {
  const st = deepenStats.value;
  const [, tick] = useState(0);
  const running = deepening.value;
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [running]);
  if (!st) return null;
  const elapsed = Date.now() - st.startedAt;
  const left = st.total - st.done;
  const pace = st.done ? elapsed / st.done : undefined;
  const lanes = running ? stormEngineProgress() : [];
  return (
    <details class="storm-deep-progress muted" data-testid="storm-deep-progress">
      <summary>
        {running ? 'Scoring' : 'Last scoring'}
        {st.what === 'likely' ? ' Maia’s likely moves' : ''}: {st.done} of {st.total} searched
        {pace ? ` · ${seconds(pace)} a position` : ''}
        {running && pace && left > 0 ? ` · about ${duration(pace * left)} left` : ''}
      </summary>
      <p>
        {st.kept} kept, {st.short} stopped by the {seconds(STORM.deepenMs)} limit short of the depth, {st.failed} with no answer · {st.width}{' '}
        {st.width === 1 ? 'engine' : 'engines at once'} · {duration(elapsed)} so far
      </p>
      {lanes.length > 0 && (
        <ul class="storm-deep-lanes" data-testid="storm-deep-lanes">
          {lanes.map((l, i) => (
            <li key={i}>
              Engine {i + 1}:{' '}
              {l ? `${st.active.get(l.fen) ?? 'a position'} · depth ${l.depth} of ${l.target} · ${seconds(l.ms)}${l.nps ? ` · ${(l.nps / 1e6).toFixed(1)}M nodes/s` : ''}` : 'idle'}
            </li>
          ))}
        </ul>
      )}
      {st.recent.length > 0 && (
        <ul class="storm-deep-recent" data-testid="storm-deep-recent">
          {st.recent.map((d) => (
            <li key={d.card}>
              {d.label}: depth {d.depth} of {d.target} in {seconds(d.ms)}, {d.result}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
