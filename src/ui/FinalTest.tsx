// The final test (PLAN.md §5.321): ten short games from move 1. Not built yet; nothing links here.
import { Stuck } from './Back.tsx';

export function FinalTest(props: { sid: string; side: 'white' | 'black'; line?: string[] }) {
  return <Stuck parent={{ name: 'checklists', sid: props.sid, side: props.side }}>The final test isn’t built yet.</Stuck>;
}
