// What a wrong move in training is told (PLAN.md §5.322), under the feedback line: why it is wrong, and
// the look-alike position where it is right. Placed in Train.tsx's session; empty until §5.322 is built.
import type { SessionView } from '../app/train.ts';

export function AfterMiss(props: { s: SessionView }) {
  return (
    <>
      <WhyNote s={props.s} />
      <TwinNote s={props.s} />
    </>
  );
}

/** Why the move just played is wrong. */
function WhyNote(_props: { s: SessionView }) {
  return null;
}

/** The position that looks like this one, where the move played is right. */
function TwinNote(_props: { s: SessionView }) {
  return null;
}
