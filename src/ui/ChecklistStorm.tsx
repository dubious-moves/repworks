// A checklist line's storm (PLAN.md §5.272), folded on the line like its repertoire lines (§5.267)
// and idea cards (§5.271): the storm over the study side's lines through the position the line ends
// in. Unfolded, how many positions are ready, Gather positions (run here, counted under the line),
// Start storm, Set of 6 and Show and grade (a session on the storm's page that comes back to the
// checklist), a link to the storm's page for its settings, and a Progress fold of its own with the
// accuracy over the line's positions and the puzzles' (§5.274: their share of the cards set here, collected on the line's storm page). Everything folded until opened. The progress panel and the
// band bar are the storm page's too, for a checklist line's scope.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { modeHash } from '../core/app/fsm.ts';
import { open } from '../app/mode.ts';
import { touch, type ChecklistView } from '../app/checklist.ts';
import { dataVersion } from '../app/sync.ts';
import { trainData } from '../app/train.ts';
import { puzzlePrefs, setPuzzlePrefs, SHARES, puzzleState } from '../app/puzzles.ts';
import { deepenTarget, gather, gathering, gatheringKey, leaveGather, lineStorm, refreshShared, scopeData, sharedTaken, stopGathering, stormPrefs, stormSession, type LineStorm, type StormScopeData } from '../app/storm.ts';
import { STORM } from '../core/storm/config.ts';
import { averageWp, foundShare, type RecordRow, type ScopeProgress } from '../core/storm/record.ts';
import { formatWp } from '../core/storm/verdict.ts';
import { lineInScope } from '../core/storm/sources.ts';
import type { ShownLine } from '../core/games/checklist.ts';
import { asSide } from './SidePicker.tsx';
import { useWakeLock } from './wakeLock.ts';

export const BAND_WORD: Record<string, string> = { great: 'Great', good: 'Good', ok: 'Inaccuracy', bad: 'Mistake', blunder: 'Blunder', unknown: 'No verdict', unanswered: 'Not answered' };
export const BANDS = ['great', 'good', 'ok', 'bad', 'blunder'] as const;

/** A row's answers by band, one bar (the colours are the storm's, `.storm` and `.checklist-storm`). */
export function BandBar(props: { bands: RecordRow['bands']; label?: string }) {
  return (
    <div class="storm-bar" aria-label={props.label}>
      {BANDS.map((b) => (props.bands[b] ? <span key={b} class={`band-${b}`} style={{ flexGrow: props.bands[b] }} title={`${BAND_WORD[b]}: ${props.bands[b]}`} /> : null))}
    </div>
  );
}

const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const percent = (r: RecordRow): string => {
  const f = foundShare(r);
  return f === null ? '—' : `${Math.round(f)}%`;
};

/**
 * How a set of positions has been answered: the accuracy (the share of answers that found a great or
 * good move), what was given up on average, the answers by band, the last week against all, and
 * how many of the positions are asked, done for now and still to find.
 */
export function LineProgress(props: { p: ScopeProgress }) {
  const { p } = props;
  const avg = averageWp(p.all);
  const recentAvg = averageWp(p.recent);
  if (p.all.answered === 0) {
    return (
      <p class="muted" data-testid="storm-line-empty">
        No answers yet{p.positions ? ` on its ${plural(p.positions, 'kept position')}` : ''}: start a storm or a set.
      </p>
    );
  }
  return (
    <div class="storm-line-progress" data-testid="storm-line-progress">
      <p data-testid="storm-line-accuracy">
        <strong>{percent(p.all)}</strong> found · {plural(p.all.answered, 'answer')}
        {avg === null ? '' : ` · ${formatWp(avg)} of the game given up on average`}
        {p.all.set ? ` · ${p.all.set} in sets` : ''}
      </p>
      <BandBar bands={p.all.bands} label="Answers by band" />
      <ul class="storm-line-bands muted">
        {BANDS.filter((b) => p.all.bands[b]).map((b) => (
          <li key={b}>
            <span class={`storm-line-dot band-${b}`} aria-hidden="true" /> {BAND_WORD[b]} {p.all.bands[b]}
          </li>
        ))}
      </ul>
      <p data-testid="storm-line-positions">
        {p.asked} of {plural(p.positions, 'position')} answered · {p.done} done for now · {p.missed} to find
      </p>
      <p class="muted" data-testid="storm-line-recent">
        {p.recent.answered ? `Last 7 days: ${plural(p.recent.answered, 'answer')} · ${percent(p.recent)} found${recentAvg === null ? '' : ` · ${formatWp(recentAvg)} given up`}` : 'Nothing answered in the last 7 days'}
        {p.last ? ` · last answer ${new Date(p.last).toLocaleDateString()}` : ''}
      </p>
    </div>
  );
}

/**
 * How the line's puzzles have been answered (§5.274): the share solved (a puzzle's great), the answers,
 * how many of the puzzles kept are answered and done for now, and the ones ready to deal.
 */
export function PuzzleProgress(props: { p: ScopeProgress; ready: number }) {
  const { p, ready } = props;
  if (p.all.answered === 0) {
    return (
      <p class="muted" data-testid="storm-line-puzzles-empty">
        Puzzles: none answered yet{ready ? `, ${plural(ready, 'puzzle')} ready` : ''}.
      </p>
    );
  }
  return (
    <div class="storm-line-progress storm-line-puzzles" data-testid="storm-line-puzzles">
      <p data-testid="storm-line-puzzles-accuracy">
        Puzzles: <strong>{percent(p.all)}</strong> solved · {plural(p.all.answered, 'answer')}
      </p>
      <p class="muted" data-testid="storm-line-puzzles-count">
        {p.asked} of {plural(p.positions, 'puzzle')} kept answered · {p.done} done for now · {p.missed} to find · {ready} ready
        {p.recent.answered ? ` · last 7 days: ${plural(p.recent.answered, 'answer')}, ${percent(p.recent)} solved` : ''}
      </p>
    </div>
  );
}

/**
 * A checklist line's counts and progress (§5.272), read while `on` (a fold open) and again when the
 * log changed, a gather ran, a session ended or other devices' positions were merged in; undefined until read.
 */
export function useLineStorm(scope: StormScopeData | undefined, on: boolean): LineStorm | undefined {
  const [state, setState] = useState<LineStorm>();
  const version = dataVersion.value;
  const g = gatheringKey.value === scope?.key ? gathering.value : undefined;
  const phase = stormSession.value?.phase;
  const pz = puzzleState.value;
  const taken = sharedTaken.value;
  useEffect(() => {
    if (!scope || !on) return;
    let live = true;
    void lineStorm(scope)
      .then((r) => live && r && setState(r))
      .catch((e) => console.error('the checklist line’s storm could not be counted', e));
    return () => {
      live = false;
    };
  }, [scope, on, version, g?.running, g?.stored, phase, pz?.ready, pz?.running, taken]);
  return state;
}

/** What gathering is doing, in a line: the storm page's words. */
function gatherWords(g: NonNullable<typeof gathering.value>): string {
  return g.running ? `Gathering: ${g.frontiers} of ${g.of} walked, ${g.stored} stored` : `${g.stored} stored from ${g.frontiers} of ${g.of}. ${g.note}`;
}

export function BranchStorm(props: { view: ChecklistView; line: ShownLine }) {
  const view = props.view;
  const lineUci = props.line.v.lineUci;
  const data = trainData.value;
  const lineKey = lineUci.join(' ');
  const scope = useMemo(() => {
    const s = data ? scopeData(data, { sid: view.sid, branch: { side: view.color, line: [...lineUci] } }) : undefined;
    // Nothing of the study's side goes through the line's end (a chapter gone, its lines paused): no storm to speak of.
    return s && typeof s !== 'string' && s.lines.some((l) => lineInScope(l, s.scope)) ? s : undefined;
  }, [data, view.sid, view.color, lineKey]);
  const [opened, setOpened] = useState(false);
  const [progressOpen, setProgressOpen] = useState(false);
  const ls = useLineStorm(scope, opened);
  const mine = !!scope && gatheringKey.value === scope.key;
  const g = mine ? gathering.value : undefined;
  const busy = !!gathering.value?.running;
  useWakeLock(!!g?.running);
  // The other devices' positions that came with the sync are counted too, once, when the fold is first opened.
  useEffect(() => {
    if (opened && scope) void refreshShared(scope);
  }, [opened, scope]);
  // Off the page (or this line gone) with the gather still running: it stops, the engine ends.
  useEffect(
    () => () => {
      if (scope && gatheringKey.peek() === scope.key && gathering.peek()?.running) leaveGather();
    },
    [scope?.key],
  );
  if (!scope) return null;
  const prefs = stormPrefs.value;
  const home = ls?.home;
  const side = prefs.side;
  const go = (mode: 'storm' | 'set' | 'show') => {
    touch(view.sid, view.color);
    open({ name: 'checklistStorm', sid: view.sid, side: view.color, line: [...lineUci], go: mode });
  };
  const ends = scope.frontiers.length;
  // The puzzles alone start a session too, as on the storm's page (§5.326).
  const puzzles = ls && puzzlePrefs.value.share > 0 && (!prefs.focus.length || prefs.focusPuzzles) ? ls.puzzlesReady : 0;
  const canStart = (!!home?.matching || puzzles > 0) && !busy;
  const p = ls?.progress;
  return (
    <details class="checklist-branch checklist-storm" data-testid="checklist-storm" onToggle={(e) => setOpened((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>
        <span>Storm</span>{' '}
        <span class="muted" data-testid="checklist-storm-left">
          {home ? `${home.matching || !puzzles ? `${home.matching} ready` : `${plural(puzzles, 'puzzle')} ready`}${p && p.all.answered ? ` · ${percent(p.all)} found` : ''}` : 'gather positions past this line and drill them'}
        </span>
      </summary>
      {opened && (
        <>
          <p class="muted">
            Positions past this line’s end, in the games played from your lines through it (the study’s {view.color} chapters): {ends} line end{ends === 1 ? '' : 's'} and{' '}
            {scope.decisions.length} place{scope.decisions.length === 1 ? '' : 's'} where the opponent may leave them.
          </p>
          <p data-testid="checklist-storm-count">
            {home ? (
              <>
                <strong>{home.matching}</strong> position{home.matching === 1 ? '' : 's'} ready{asSide(side)}
                {home.done ? ` · ${home.done} done for now` : ''}
                {home.stored ? ` · ${home.stored} kept, ${home.deep} scored by Stockfish to depth ${deepenTarget()}` : ''}
              </>
            ) : (
              '…'
            )}
          </p>
          <div class="actions">
            <button type="button" class="primary" data-testid="checklist-storm-start" disabled={!canStart} onClick={() => go('storm')}>
              Start storm
            </button>
            <button type="button" class="secondary" data-testid="checklist-storm-set" disabled={!canStart} onClick={() => go('set')}>
              Set of {STORM.setSize}
            </button>
            <button
              type="button"
              class="secondary"
              data-testid="checklist-storm-show"
              disabled={!home?.showable || busy}
              title={home?.showable ? 'No clock: think of a move, show every move Stockfish scored, and say whether yours was a good one' : `Only positions Stockfish has scored to depth ${STORM.judgeDepth} or more can be shown`}
              onClick={() => go('show')}
            >
              Show and grade{home ? ` (${home.showable})` : ''}
            </button>
            {g?.running ? (
              <button type="button" class="secondary" data-testid="checklist-storm-stop" onClick={stopGathering}>
                Stop
              </button>
            ) : (
              <button type="button" class={home?.ready ? 'secondary' : 'primary'} data-testid="checklist-storm-gather" disabled={busy} title={busy ? 'Another gather is running' : 'Walk the line ends past this line and keep the positions worth a question'} onClick={() => void gather(scope)}>
                Gather positions
              </button>
            )}
          </div>
          <div class="storm-puzzles-line" data-testid="checklist-storm-puzzles">
            <label class="storm-share">
              Puzzles{' '}
              <select data-testid="checklist-storm-share" value={puzzlePrefs.value.share} onChange={(e) => setPuzzlePrefs({ share: Number(e.currentTarget.value) })}>
                {SHARES.map((n) => (
                  <option key={n} value={n}>
                    {n}%
                  </option>
                ))}
              </select>{' '}
              of the cards
            </label>{' '}
            <span class="muted" data-testid="checklist-storm-puzzles-ready">
              {ls ? `${plural(ls.puzzlesReady, 'puzzle')} ready${puzzlePrefs.value.share === 0 ? ', none dealt at 0%' : ''}` : '…'}
            </span>
          </div>
          {home && !home.matching && !busy && <p class="muted" data-testid="checklist-storm-empty">{home.ready ? 'Nothing ready for the focus and colour set on the storm’s page.' : puzzles ? 'No positions here yet, so a storm deals its puzzles alone. Gather positions finds some.' : 'Gather positions first.'}</p>}
          {g && (
            <>
              {g.running && g.of > 0 && (
                <div class="storm-progress" role="progressbar" aria-valuemin={0} aria-valuemax={g.of} aria-valuenow={g.frontiers}>
                  <span style={{ width: `${(100 * g.frontiers) / g.of}%` }} />
                </div>
              )}
              <p class="muted" role="status" data-testid="checklist-storm-gather-note">
                {gatherWords(g)}
              </p>
            </>
          )}
          <p class="muted">
            <a href={modeHash({ name: 'checklistStorm', sid: view.sid, side: view.color, line: [...lineUci] })} data-testid="checklist-storm-page" onClick={() => touch(view.sid, view.color)}>
              The storm’s page for this line
            </a>{' '}
            has the focus, colour, Stockfish scoring and Maia settings, and where this line’s puzzles are collected.
          </p>
          <details class="checklist-branch" data-testid="checklist-storm-progress" onToggle={(e) => setProgressOpen((e.currentTarget as HTMLDetailsElement).open)}>
            <summary>
              <span>Progress</span>{' '}
              <span class="muted" data-testid="checklist-storm-progress-left">
                {p ? (p.all.answered ? `${percent(p.all)} found · ${plural(p.all.answered, 'answer')}` : 'no answers yet') : '…'}
              </span>
            </summary>
            {progressOpen && p && <LineProgress p={p} />}
            {progressOpen && ls && <PuzzleProgress p={ls.puzzles} ready={ls.puzzlesReady} />}
          </details>
        </>
      )}
    </details>
  );
}
