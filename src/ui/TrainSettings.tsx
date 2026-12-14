// The training settings dialog (PLAN.md §5.2, §5.16, §5.17): the daily limit of new moves, the
// retention and the learning step, shared by every device through the data repo's
// `settings.json`; then this device's: new moves shown, tried first or shown as a sequence, the
// repetitions and the mistakes retried (§5.77), a line's end, where a line starts, auto-play, the
// lines from the comments quizzed in review (§5.98), the pace of moves played for you; and time travel, for this tab. Opened by ⚙ on the home screen's training
// card and on the training screen. Under "New moves a day", what the number typed will cost
// (§5.170): the reviews a day two weeks on, and the day the moves left are learned.
import { decidingNow } from '../app/time.ts';
import { signal } from '@preact/signals';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { localDays } from '../app/days.ts';
import { mode } from '../app/mode.ts';
import { queueOf, trainData, type TrainData } from '../app/train.ts';
import { saveTrainSettings } from '../app/trainSettings.ts';
import { configureSession } from '../app/train.ts';
import { DEFAULT_PACE, MAX_PACE_MS, PACE_NAMES, PACES, paceSettings, savePaceSettings, type Pace, type PaceSettings } from '../app/pace.ts';
import { MIN_PACE_MS } from '../core/train/trainer.ts';
import { MAX_PLY_LIMIT, plyLimitMove, saveTrainPrefs, trainPrefs, type LearnStart, type ReviewOrder, type TrainPrefs } from '../app/trainPrefs.ts';
import { FORECAST_DAYS, newMovesForecast } from '../core/train/newMoves.ts';
import { DEFAULT_TRAIN, type TrainSettings } from '../core/train/settings.ts';
import type { AutoPlay, CommentQuiz, CommentsAt, LineStart } from '../core/train/trainer.ts';
import { TimeControl } from './TimeTravel.tsx';

const STARTS: Record<LearnStart, string> = { first: 'At its first new or due move', start: 'From the start' };
// Where a line branches from the last one: only the day's queue walks a chapter's lines in turn (§5.121).
const QUEUE_STARTS: Record<LineStart, string> = { ...STARTS, branch: 'Where it branches from the last line' };
const AUTO: Record<AutoPlay, string> = {
  due: 'Moves not due, and moves answered this session',
  session: 'Moves answered right this session',
  difficult: 'As above, but difficult moves are always asked',
  off: 'Off: every move is asked',
};

const COMMENTS: Record<CommentQuiz, string> = {
  all: 'Each one in “Quiz lines” at the line’s end',
  important: 'The important ones (first move ! or !!) in “Quiz lines”',
  pick: 'Only the ones I pick in “Quiz lines”',
  off: 'Off',
};

const COMMENTS_AT_NAMES: Record<CommentsAt, string> = {
  end: 'The line’s end, where it has some; else the whole line',
  line: 'The whole line',
};

const whole = (n: number, one: string) => `${n.toLocaleString('en')} ${one}${n === 1 ? '' : 's'}`;

/**
 * What the new moves a day typed will cost (§5.170), as the line under the field; undefined while
 * the number typed is no limit, or with no repertoire to count.
 */
export function newMovesLine(data: TrainData | undefined, settings: TrainSettings, taughtToday: number, now: number): string | undefined {
  if (!data || data.index.cards.size === 0) return undefined;
  if (!Number.isInteger(settings.newPerDay) || settings.newPerDay < 0 || settings.newPerDay > 1000) return undefined;
  const f = newMovesForecast(data.index, data.states, settings, { now, ahead: localDays(now, 0, FORECAST_DAYS), taughtToday });
  const reviews = `about ${whole(Math.round(f.perDay), 'review')} a day in two weeks`;
  if (f.left === 0) return `No moves left to learn: ${reviews}.`;
  const at = `At ${settings.newPerDay.toLocaleString('en')} a day: ${reviews}`;
  if (f.doneIn === undefined) return `${at}, and none of the ${whole(f.left, 'move')} left learned.`;
  const day = new Date(localDays(now, f.doneIn, 1)[0]!.start);
  const date = day.toLocaleDateString([], { day: 'numeric', month: 'short', ...(day.getFullYear() === new Date(now).getFullYear() ? {} : { year: 'numeric' }) });
  return `${at}, and the ${whole(f.left, 'move')} left learned ${f.doneIn === 0 ? 'today' : `by ${date}`}.`;
}

const shown = signal(false);
export const openTrainSettings = () => (shown.value = true);
const close = () => (shown.value = false);

export function TrainSettingsDialog() {
  const name = mode.value.name;
  useEffect(() => close, [name]);
  return shown.value ? <Dialog /> : null;
}

function Dialog() {
  const data = trainData.peek();
  const now = data?.settings ?? DEFAULT_TRAIN;
  const [newPerDay, setNewPerDay] = useState(String(now.newPerDay));
  const [retention, setRetention] = useState(String(now.retention));
  const [step, setStep] = useState(String(now.learnStepHours));
  const [ideas, setIdeas] = useState(String(now.newIdeasPerDay));
  const [routeMoves, setRouteMoves] = useState(String(now.routePoolMoves));
  const [prefs, setPrefs] = useState<TrainPrefs>(trainPrefs.peek());
  const set = <K extends keyof TrainPrefs>(key: K, value: TrainPrefs[K]) => setPrefs({ ...prefs, [key]: value });
  const [error, setError] = useState<string | undefined>(undefined);
  const [seqLength, setSeqLength] = useState(String(prefs.sequenceLength));
  const [repetitions, setRepetitions] = useState(String(prefs.repetitions));
  const [retries, setRetries] = useState(String(prefs.mistakeRetries));
  const [plyLimit, setPlyLimit] = useState(prefs.plyLimit > 0 ? String(prefs.plyLimit) : '');
  const [pace, setPace] = useState<Pace>(paceSettings.peek().pace);
  const [customMs, setCustomMs] = useState(String(paceSettings.peek().customMs));
  const [lineEndMs, setLineEndMs] = useState(String(paceSettings.peek().lineEndMs ?? ''));
  const [lookMs, setLookMs] = useState(String(paceSettings.peek().lookMs ?? ''));
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current!.open) ref.current!.showModal();
  }, []);
  const deciding = decidingNow();
  const taught = data ? queueOf(data, deciding).taughtToday : 0;
  // The forecast under "New moves a day", from the numbers as typed (a retention or a step that
  // is no setting yet counts as the one saved).
  const typedRetention = Number(retention);
  const typedStep = Number(step);
  const forecast = useMemo(
    () =>
      newMovesLine(
        data,
        {
          ...now,
          newPerDay: newPerDay.trim() === '' ? NaN : Number(newPerDay),
          retention: typedRetention >= 0.7 && typedRetention <= 0.99 ? typedRetention : now.retention,
          learnStepHours: step.trim() !== '' && typedStep >= 0 && typedStep <= 48 ? typedStep : now.learnStepHours,
        },
        taught,
        deciding,
      ),
    [data, newPerDay, retention, step, taught, Math.floor(deciding / 60_000)],
  );
  const save = async () => {
    const values = { newPerDay: Number(newPerDay), retention: Number(retention), learnStepHours: Number(step), newIdeasPerDay: Number(ideas), routePoolMoves: Number(routeMoves) };
    if (!Number.isInteger(values.newPerDay) || values.newPerDay < 0 || values.newPerDay > 1000) return setError('New moves a day: a whole number from 0 to 1000.');
    if (!(values.retention >= 0.7 && values.retention <= 0.99)) return setError('Retention: a number from 0.7 to 0.99.');
    if (!(values.learnStepHours >= 0 && values.learnStepHours <= 48)) return setError('Learning step: from 0 to 48 hours.');
    if (!Number.isInteger(values.newIdeasPerDay) || values.newIdeasPerDay < 0 || values.newIdeasPerDay > 100) return setError('New idea cards a day: a whole number from 0 to 100.');
    const sequenceLength = Number(seqLength);
    if (prefs.newMoves === 'sequence' && !(Number.isInteger(sequenceLength) && sequenceLength >= 1 && sequenceLength <= 50)) return setError('New moves in a sequence: a whole number from 1 to 50.');
    const reps = Number(repetitions);
    if (!(Number.isInteger(reps) && reps >= 1 && reps <= 5)) return setError('Repetitions: a whole number from 1 to 5.');
    const mistakeRetries = Number(retries);
    if (!(Number.isInteger(mistakeRetries) && mistakeRetries >= 0 && mistakeRetries <= 5)) return setError('Mistakes retried: a whole number from 0 to 5.');
    const limit = plyLimit.trim() === '' ? 0 : Number(plyLimit);
    if (!(Number.isInteger(limit) && limit >= 0 && limit <= MAX_PLY_LIMIT)) return setError(`Ply limit: empty for none, or a whole number from 1 to ${MAX_PLY_LIMIT}.`);
    const range = `from ${MIN_PACE_MS} to ${MAX_PACE_MS} milliseconds`;
    const wholeMs = (text: string) => (/^\d+$/.test(text.trim()) && Number(text) >= MIN_PACE_MS && Number(text) <= MAX_PACE_MS ? Number(text) : undefined);
    const custom = wholeMs(customMs);
    if (pace === 'custom' && custom === undefined) return setError(`Time a move takes: a whole number of milliseconds, ${range}.`);
    const lineEnd = lineEndMs.trim() === '' ? undefined : wholeMs(lineEndMs);
    if (lineEndMs.trim() !== '' && lineEnd === undefined) return setError(`Pause between lines: empty, or a whole number of milliseconds, ${range}.`);
    const look = lookMs.trim() === '' ? undefined : wholeMs(lookMs);
    if (lookMs.trim() !== '' && look === undefined) return setError(`Pause to look at a position: empty, or a whole number of milliseconds, ${range}.`);
    const done = await saveTrainSettings(values);
    if (!done.ok) return setError(done.error);
    saveTrainPrefs({ ...(prefs.newMoves === 'sequence' ? { ...prefs, sequenceLength } : prefs), repetitions: reps, mistakeRetries, plyLimit: limit });
    const next: PaceSettings = { pace, customMs: custom ?? paceSettings.peek().customMs };
    if (lineEnd !== undefined) next.lineEndMs = lineEnd;
    if (look !== undefined) next.lookMs = look;
    savePaceSettings(next);
    configureSession();
    close();
  };
  return (
    <dialog ref={ref} class="study-dialog train-settings" aria-labelledby="dialog-train-settings" onCancel={(e) => (e.preventDefault(), close())}>
      <form class="form" method="dialog" noValidate onSubmit={(e) => (e.preventDefault(), void save())}>
        <h2 id="dialog-train-settings">Training settings</h2>
        <p class="muted">Shared by all your devices.</p>
        <label>
          New moves a day
          <input type="number" name="new-per-day" min={0} max={1000} step={1} inputMode="numeric" value={newPerDay} onInput={(e) => setNewPerDay(e.currentTarget.value)} />
        </label>
        {forecast && (
          <p class="train-forecast" data-testid="new-moves-forecast" aria-live="polite">
            {forecast}
          </p>
        )}
        <p class="muted">
          {taught} taught today. The limit only paces the day's queue: a line you pick from the list is learned whatever it says.
          {forecast && ' The reviews are counted with every answer right: misses add to them.'}
        </p>
        <label>
          Retention <span class="muted">(how sure a review should be, 0.7–0.99)</span>
          <input type="number" name="retention" min={0.7} max={0.99} step={0.01} inputMode="decimal" value={retention} onInput={(e) => setRetention(e.currentTarget.value)} />
        </label>
        <label>
          First review after a new move <span class="muted">(hours)</span>
          <input type="number" name="learn-step" min={0} max={48} step={0.5} inputMode="decimal" value={step} onInput={(e) => setStep(e.currentTarget.value)} />
        </label>
        <label>
          New idea cards a day <span class="muted">(an idea deck's cards, 0–100)</span>
          <input type="number" name="new-ideas-per-day" min={0} max={100} step={1} inputMode="numeric" value={ideas} onInput={(e) => setIdeas(e.currentTarget.value)} />
        </label>
        <label>
          Transposition routes <span class="muted">(the short ways into a position the study drills elsewhere, and the drilled way, train as one card; the lines below go by one way in turn)</span>
          <select name="route-pools" value={routeMoves} onChange={(e) => setRouteMoves(e.currentTarget.value)}>
            <option value="0">Off: each route is a line of its own</option>
            <option value="1">Pooled, up to 1 own move</option>
            <option value="2">Pooled, up to 2 own moves</option>
            <option value="3">Pooled, up to 3 own moves</option>
            <option value="4">Pooled, up to 4 own moves</option>
          </select>
        </label>
        <h3>This device</h3>
        <label>
          New moves
          <select name="new-moves" value={prefs.newMoves} onChange={(e) => set('newMoves', e.currentTarget.value as TrainPrefs['newMoves'])}>
            <option value="show">Show the move (arrow and name)</option>
            <option value="try">Let me try first</option>
            <option value="sequence">Show a sequence, then let me play it</option>
          </select>
        </label>
        {prefs.newMoves === 'sequence' && (
          <label>
            New moves in a sequence
            <input type="number" name="sequence-length" min={1} max={50} step={1} inputMode="numeric" value={seqLength} onInput={(e) => setSeqLength(e.currentTarget.value)} />
          </label>
        )}
        <label>
          Repetitions <span class="muted">(times a line is played through when you learn moves on it, 1–5)</span>
          <input type="number" name="repetitions" min={1} max={5} step={1} inputMode="numeric" value={repetitions} onInput={(e) => setRepetitions(e.currentTarget.value)} />
        </label>
        <label>
          Mistakes retried <span class="muted">(asked again when the line ends, until right this many times in a row, 0–5; 0: not)</span>
          <input type="number" name="mistake-retries" min={0} max={5} step={1} inputMode="numeric" value={retries} onInput={(e) => setRetries(e.currentTarget.value)} />
        </label>
        <label>
          Ply limit <span class="muted">(each line stops after this many moves from its start, White’s and Black’s counted apart; empty: none)</span>
          <input type="number" name="ply-limit" min={1} max={MAX_PLY_LIMIT} step={1} inputMode="numeric" value={plyLimit} placeholder="None" onInput={(e) => setPlyLimit(e.currentTarget.value)} />
        </label>
        <p class="muted" data-testid="ply-limit-help">
          {Number.isInteger(Number(plyLimit)) && Number(plyLimit) > 0 ? `Ply ${Number(plyLimit)}: ${plyLimitMove(Number(plyLimit))} (from move 1). ` : ''}
          At the limit a line waits for “Continue”, on past it, or “Next line”. A line with nothing to ask before the limit is skipped, unless it starts from the start and auto-play asks a move before it. Moves past the limit stay due. For the day's queue, Learn and a line picked.
        </p>
        <p class="muted">Auto-play: moves played for you; the others are asked, a move due or new whatever it says. With “answered right”, a move’s latest answer this session counts. Moves set to “always play this for me” are always played. A line starting from the start is played or asked from move 1 as auto-play says; at its first new or due move, the moves before it are skipped; where it branches from the last line, it starts after the last move the two share, played or asked from there as auto-play says (from move 1 for a chapter’s first line).</p>
        <fieldset>
          <legend>In the day's queue</legend>
          <Choice name="auto-play-queue" label="Auto-play" value={prefs.autoPlayQueue} options={AUTO} onChange={(v) => set('autoPlayQueue', v)} />
          <Choice name="start-queue" label="A line starts" value={prefs.startQueue} options={QUEUE_STARTS} onChange={(v) => set('startQueue', v)} />
        </fieldset>
        <fieldset>
          <legend>When learning, or a line picked</legend>
          <Choice name="auto-play-learn" label="Auto-play" value={prefs.autoPlayLearn} options={AUTO} onChange={(v) => set('autoPlayLearn', v)} />
          <Choice name="start-learn" label="A line starts" value={prefs.startLearn} options={STARTS} onChange={(v) => set('startLearn', v)} />
        </fieldset>
        <label>
          Review order
          <select name="review-order" value={prefs.reviewOrder} onChange={(e) => set('reviewOrder', e.currentTarget.value as ReviewOrder)}>
            <option value="recall">By recall: the weakest first</option>
            <option value="priority">By priority, where a study is prioritized</option>
          </select>
        </label>
        <p class="muted">By recall: the chapter with the weakest due move first, its lines in the chapter's order, so branches that share moves follow each other and stopping early leaves what is safest to leave. By priority: in a study prioritized (Prioritize…, Apply), the chapter of the best-ranked line with a due move first, and its lines best first; studies and lines without a ranking after, weakest first.</p>
        <label>
          Lines from the comments, in review
          <select name="comment-lines" value={prefs.comments} onChange={(e) => set('comments', e.currentTarget.value as CommentQuiz)}>
            {(Object.keys(COMMENTS) as CommentQuiz[]).map((k) => (
              <option key={k} value={k}>
                {COMMENTS[k]}
              </option>
            ))}
          </select>
        </label>
        <label>
          From the comments of
          <select name="comment-lines-at" value={prefs.commentsAt} onChange={(e) => set('commentsAt', e.currentTarget.value as CommentsAt)}>
            {(Object.keys(COMMENTS_AT_NAMES) as CommentsAt[]).map((k) => (
              <option key={k} value={k}>
                {COMMENTS_AT_NAMES[k]}
              </option>
            ))}
          </select>
        </label>
        <p class="muted">The clickable lines in the comments that start with your opponent's move, played on the board, nothing graded: one at a time with “Quiz now” on the Comment lines chip, or at the line's end with “Quiz lines” (or go on with “Next line”). A line where one of your moves is marked ?, ?! or ?? is never quizzed. The line's end is the comments of its last two moves: where they hold lines, “Quiz lines” and “Browse the comments’ lines” keep to them, and the lines met earlier can still be picked or quizzed from the chip.</p>
        <label>
          At a line's end
          <select name="line-end" value={prefs.lineEnd} onChange={(e) => set('lineEnd', e.currentTarget.value as TrainPrefs['lineEnd'])}>
            <option value="wait">Wait for “Next line”</option>
            <option value="go">Go on to the next line</option>
          </select>
        </label>
        <fieldset>
          <legend>Pace of moves played for you</legend>
          <label>
            Speed
            <select name="pace" value={pace} onChange={(e) => setPace(e.currentTarget.value as Pace)}>
              {PACE_NAMES.map((p) => (
                <option key={p} value={p}>
                  {p === 'custom' ? 'Custom' : `${p[0]!.toUpperCase()}${p.slice(1)} (${PACES[p as keyof typeof PACES]} ms a move)`}
                </option>
              ))}
            </select>
          </label>
          {pace === 'custom' && (
            <label>
              Time a move takes <span class="muted">(milliseconds, {MIN_PACE_MS}–{MAX_PACE_MS})</span>
              <input type="number" name="pace-custom" min={MIN_PACE_MS} max={MAX_PACE_MS} step={10} inputMode="numeric" value={customMs} placeholder={String(DEFAULT_PACE.customMs)} onInput={(e) => setCustomMs(e.currentTarget.value)} />
            </label>
          )}
          <label>
            Pause between lines <span class="muted">(milliseconds; empty: two moves' time, four when a picked line goes on to the next)</span>
            <input type="number" name="pace-line-end" min={MIN_PACE_MS} max={MAX_PACE_MS} step={50} inputMode="numeric" value={lineEndMs} onInput={(e) => setLineEndMs(e.currentTarget.value)} />
          </label>
          <label>
            Pause to look at a position <span class="muted">(milliseconds; empty: two moves' time)</span>
            <input type="number" name="pace-look" min={MIN_PACE_MS} max={MAX_PACE_MS} step={50} inputMode="numeric" value={lookMs} onInput={(e) => setLookMs(e.currentTarget.value)} />
          </label>
          <p class="muted">The line’s end pause applies where it goes on by itself (see “At a line’s end”). The look is after a mistake, between the moves of a shown sequence and before a comment line’s first move. The pace is also in the session’s “⋯” menu.</p>
        </fieldset>
        <TimeControl />
        {error && (
          <p class="warn" role="alert">
            {error}
          </p>
        )}
        <div class="dialog-buttons">
          <span class="spacer" />
          <button type="button" class="secondary" onClick={close}>
            Cancel
          </button>
          <button type="submit" class="primary">
            Save
          </button>
        </div>
      </form>
    </dialog>
  );
}

function Choice<K extends string>(props: { name: string; label: string; value: K; options: Record<K, string>; onChange: (value: K) => void }) {
  return (
    <label>
      {props.label}
      <select name={props.name} value={props.value} onChange={(e) => props.onChange(e.currentTarget.value as K)}>
        {(Object.keys(props.options) as K[]).map((k) => (
          <option key={k} value={k}>
            {props.options[k]}
          </option>
        ))}
      </select>
    </label>
  );
}
