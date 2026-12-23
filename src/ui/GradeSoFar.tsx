// A move's grade while its check goes on (PLAN.md §5.319), in a review's retry and on a game card:
// the grade at the depth reached so far, and what it was at each depth before. It is not the
// verdict: that comes when the check ends, and only that is recorded.
import { smallDevice } from '../app/device.ts';
import { CLASSIFICATION, RECHECK, type Judged, type SoFar } from '../core/games/grade.ts';

const lost = (j: Judged): string => (j.wpDrop > 0 ? `−${j.wpDrop}%` : 'level');

export function GradeSoFar(props: { trail: readonly SoFar[] | undefined }) {
  const now = props.trail?.at(-1);
  if (!now) return null;
  const c = CLASSIFICATION[now.judged.classification];
  return (
    <div class="grade-so-far" data-testid="grade-so-far" data-depth={now.depth}>
      <p>
        So far: <strong style={{ color: c.colour }}>{`${c.symbol} ${c.word}`}</strong>
        {now.judged.wpDrop > 0 ? ` · −${now.judged.wpDrop}%` : ''}{' '}
        <span class="muted">
          depth {now.depth} of {smallDevice() ? RECHECK.phoneDepth : RECHECK.depth}
        </span>
      </p>
      {props.trail!.length > 1 && (
        <ol class="grade-trail" aria-label="The grade at each depth">
          {props.trail!.map((s) => {
            const k = CLASSIFICATION[s.judged.classification];
            return (
              <li key={s.depth} title={`Depth ${s.depth}: ${k.word}`}>
                <span class="muted">{s.depth}</span> <span style={{ color: k.colour }}>{`${k.symbol} ${lost(s.judged)}`}</span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
