// What a wrong move in training is told (PLAN.md §5.322), under the feedback line: how much weaker it is and
// why, in words that never name our move while it is asked again; once it stands on the board, what it is
// for. On a phone the box keeps its lines whether it says something or not, so no button moves.
import { useEffect, useState } from 'preact/hooks';
import { apartWords } from '../core/train/twins.ts';
import type { WhySize } from '../core/train/why.ts';
import { endMissEngine, missReason } from '../app/afterMiss.ts';
import { twinMarkAt, type SessionView } from '../app/train.ts';
import { twinAsk, type TwinAsk } from '../app/twinAsk.ts';

export function AfterMiss(props: { s: SessionView }) {
  useEffect(() => endMissEngine, []);
  return twinAsk.value ? <TwinNote at={twinAsk.value} /> : <WhyNote s={props.s} />;
}

const SIZE_WORDS: Record<WhySize, string> = { good: 'About as good.', playable: 'Playable.', weaker: 'Weaker.', mistake: 'A mistake.' };

/** Why the move just played is wrong, or what the move just found is for. */
function WhyNote(props: { s: SessionView }) {
  const r = missReason.value;
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [r?.n, r?.stage, r?.key]);
  const shown = r && !props.s.aside ? r : undefined;
  if (props.s.done && !shown) return null;
  const now = shown?.stage === 'now';
  const text = !shown ? '' : now ? shown.reason.text : (shown.reason.then ?? '');
  // The checklist's look-alikes: what sets this position apart from the one before it.
  const mark = shown ? undefined : twinMarkAt(props.s);
  const size = now && shown.reason.size ? SIZE_WORDS[shown.reason.size] : '';
  return (
    <div class={`why-note${open ? ' open' : ''}`} data-testid="why-note" data-stage={shown?.stage ?? 'none'} data-from={now ? shown.reason.from : undefined} aria-live="polite" onClick={() => shown && setOpen(!open)}>
      {shown && (
        <p>
          {now && <strong class={`why-size ${shown.reason.size ?? ''}`}>{`${shown.san}: ${size}`.trim()}</strong>} {text}
          {now && shown.measuring && !text && <span class="muted">Stockfish is looking…</span>}
        </p>
      )}
      {mark && (props.s.phase === 'ask' || props.s.phase === 'wrong') && <p data-testid="twin-mark">Now {mark.words}.</p>}
    </div>
  );
}

/**
 * What sets the look-alike asked apart from the position just before it, and what a wrong move there was. Back at the
 * position missed, first why the other one's move was right there (§5.338): what differs is marked on the board too, so
 * on a phone, where the box keeps its three lines, that is what a tap opens.
 */
function TwinNote(props: { at: TwinAsk }) {
  const { step, state, miss, mark, other, ours, text } = props.at;
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [step, state, miss?.n]);
  const why = !miss || miss.uci === other ? text : undefined;
  return (
    <div class={`why-note${open ? ' open' : ''}`} data-testid="twin-note" aria-live="polite" onClick={() => setOpen(!open)}>
      <p>
        {state === 'right' ? (
          <strong class="why-size good">{ours.san}, with {mark.words}.</strong>
        ) : miss ? (
          <>
            <strong class="why-size weaker">{miss.san}:</strong> {miss.uci === other ? 'right in the other position.' : 'not our move.'} {apartWords('Here:', mark, why)}
          </>
        ) : (
          apartWords('Now', mark, why)
        )}
      </p>
    </div>
  );
}
