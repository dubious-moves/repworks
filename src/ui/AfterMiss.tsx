// What a wrong move in training is told (PLAN.md §5.322), under the feedback line: how much weaker it is and
// why, in words that never name our move while it is asked again; once it stands on the board, what it is
// for. On a phone the box keeps its lines whether it says something or not, so no button moves.
import { useEffect, useState } from 'preact/hooks';
import type { WhySize } from '../core/train/why.ts';
import { endMissEngine, missReason } from '../app/afterMiss.ts';
import type { SessionView } from '../app/train.ts';

export function AfterMiss(props: { s: SessionView }) {
  useEffect(() => endMissEngine, []);
  return (
    <>
      <WhyNote s={props.s} />
      <TwinNote s={props.s} />
    </>
  );
}

const SIZE_WORDS: Record<WhySize, string> = { good: 'About as good.', playable: 'Playable.', weaker: 'Weaker.', mistake: 'A mistake.' };

/** Why the move just played is wrong, or what the move just found is for. */
function WhyNote(props: { s: SessionView }) {
  const r = missReason.value;
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [r?.n, r?.stage, r?.key]);
  if (props.s.done) return null;
  const shown = r && !props.s.aside ? r : undefined;
  const now = shown?.stage === 'now';
  const text = !shown ? '' : now ? shown.reason.text : (shown.reason.then ?? '');
  const size = now && shown.reason.size ? SIZE_WORDS[shown.reason.size] : '';
  return (
    <div class={`why-note${open ? ' open' : ''}`} data-testid="why-note" data-stage={shown?.stage ?? 'none'} data-from={now ? shown.reason.from : undefined} aria-live="polite" onClick={() => shown && setOpen(!open)}>
      {shown && (
        <p>
          {now && <strong class={`why-size ${shown.reason.size ?? ''}`}>{`${shown.san}: ${size}`.trim()}</strong>} {text}
          {now && shown.measuring && !text && <span class="muted">Stockfish is looking…</span>}
        </p>
      )}
    </div>
  );
}

/** The position that looks like this one, where the move played is right. */
function TwinNote(_props: { s: SessionView }) {
  return null;
}
