// The final test (PLAN.md §5.321): ten short games from move 1, the opponent mixing what is learned. The
// board, one line under it, and nothing that names the branch, the chapter or a comment. A right move goes on
// at once; a wrong one is taken back with ours shown, and the game goes on with ours (Misclick, or Backspace,
// while it is shown). At the end: the games without a miss, each move missed with its line from move 1, and
// "Learn these", a session of those moves alone.
import { useEffect, useMemo } from 'preact/hooks';
import { makeFen } from 'chessops/fen';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import type { NormalMove } from 'chessops/types';
import { finalTest, leaveFinalTest, openFinalTest, startFinalTest, testMisclick, testMove, type RunningTest, type TestOf } from '../app/finalTest.ts';
import { open } from '../app/mode.ts';
import { whyWrong } from '../app/afterMiss.ts';
import { trainData } from '../app/train.ts';
import { standardUci } from '../core/chess/uci.ts';
import { numberedMoves } from '../core/storm/sources.ts';
import { PASS_SHARE, passes, type TestMiss } from '../core/train/finalTest.ts';
import { testCard } from '../core/progress/cards.ts';
import type { Mode } from '../core/app/fsm.ts';
import { Back, Stuck } from './Back.tsx';
import { BoardNote } from './BoardLink.tsx';
import { MiniBoard } from './CommentOffer.tsx';
import { MoveBoard } from './Practice.tsx';
import { useWakeLock } from './wakeLock.ts';
import './finalTest.css';

export function FinalTest(props: { sid: string; side: 'white' | 'black'; line?: string[] }) {
  const of: TestOf = { sid: props.sid, side: props.side, ...(props.line ? { line: props.line } : {}) };
  const ready = !!trainData.value;
  const t = finalTest.value;
  const parent: Mode = { name: 'checklists', sid: props.sid, side: props.side, ...(props.line ? { line: props.line } : {}) };
  useEffect(() => {
    if (!ready) return;
    openFinalTest(of);
    return leaveFinalTest;
  }, [ready]);
  useWakeLock(!!t && !t.result);
  if (!t || t.key !== testCard(props.sid, props.side, props.line ?? [])) return <p class="muted">Opening…</p>;
  if (t.view.games === 0) {
    return <Stuck parent={parent}>{props.line ? 'No move below this line’s end is learned yet, or its lines are paused: a test asks only what is learned.' : 'Nothing is learned yet: a test asks only what is learned.'}</Stuck>;
  }
  return (
    <div class="train final-test" data-testid="final-test" data-phase={t.view.phase}>
      <div class="chapter-head">
        <Back parent={parent} />
        <div class="titles">
          <span class="study-title">Final test</span>
        </div>
      </div>
      {t.result ? <Result t={t} of={of} parent={parent} /> : <Game t={t} side={props.side} />}
    </div>
  );
}

function Game(props: { t: RunningTest; side: 'white' | 'black' }) {
  const { view: v, tick } = props.t;
  const fen = useMemo(() => makeFen(v.position.toSetup()), [v.position]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Backspace' || finalTest.peek()?.view.phase !== 'missed') return;
      e.preventDefault();
      testMisclick();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);
  const shown = v.shown;
  const note = shown
    ? { kind: 'wrong', text: `Not ${shown.wrong.san}: our move is ${shown.san}` }
    : v.phase === 'gameDone'
      ? { kind: v.missedHere ? 'none' : 'correct', text: v.missedHere ? 'The line ends here: this game had a miss' : 'The line ends here, no miss' }
      : v.alternative
        ? { kind: 'none', text: `${v.alternative} is saved as an alternative: play the repertoire’s move` }
        : { kind: 'none', text: v.phase === 'ask' ? 'Your move' : ' ' };
  return (
    <div class="train-grid train-session" data-phase={v.phase} data-game={v.game}>
      <MoveBoard
        fen={fen}
        orientation={props.side}
        movable={v.phase === 'ask'}
        lastUci={v.last?.uci}
        arrows={shown ? [{ orig: shown.uci.slice(0, 2), dest: shown.uci.slice(2, 4), brush: 'green' }] : []}
        onMove={testMove}
        miss={shown ? { uci: shown.wrong.uci, key: String(tick) } : undefined}
        mirror={{ played: shown ? { uci: shown.wrong.uci, brush: 'red' } : v.last?.by === 'user' ? { uci: v.last.uci, brush: 'green' } : undefined }}
      />
      <div class="train-panel">
        <div class="train-feedback-row">
          <p class={`feedback train-feedback note-${note.kind}`} role="status" data-testid="final-test-note">
            {note.text}
          </p>
          {shown && (
            <button type="button" class="secondary final-test-misclick" onClick={testMisclick} title={`A slip of the hand: ${shown.wrong.san} isn’t counted as wrong (Backspace)`}>
              Misclick
            </button>
          )}
        </div>
        <p class="final-test-count" data-testid="final-test-count">
          Game {v.game} of {v.games}
          <span class="muted">
            {' '}
            · {v.clean} without a miss so far
          </span>
        </p>
        <p class="final-test-moves" data-testid="final-test-moves">
          {numberedMoves(v.path)}
        </p>
        <p class="muted">Play your repertoire from move 1. A new game starts where the line ends.</p>
        <BoardNote />
      </div>
    </div>
  );
}

function Result(props: { t: RunningTest; of: TestOf; parent: Mode }) {
  const { t, of } = props;
  const r = t.result!;
  const score = { g: r.games, ok: r.clean };
  const missed = r.missed.length;
  return (
    <section class="card final-test-done" aria-label="Test done" data-testid="final-test-done">
      <h2 data-testid="final-test-score">
        {r.clean} of {r.games} without a miss
      </h2>
      <p>
        {passes(score)
          ? missed
            ? 'Passed.'
            : 'Passed: every move was right.'
          : `Not passed yet: ${Math.ceil(PASS_SHARE * r.games)} of ${r.games} passes.`}
        {r.games < 10 && <span class="muted"> Only {r.games === 1 ? 'one game' : `${r.games} different games`} can be made from what is learned here.</span>}
      </p>
      {missed > 0 && (
        <>
          <h3>{missed === 1 ? 'The move missed' : `The ${missed} moves missed`}</h3>
          <ul class="final-test-misses">
            {r.missed.map((m) => (
              <Miss key={m.card} miss={m} of={of} />
            ))}
          </ul>
        </>
      )}
      <div class="actions">
        {missed > 0 && (
          <button type="button" data-testid="final-test-learn" onClick={() => open({ name: 'checklistMissed', sid: of.sid, side: of.side, ...(of.line ? { line: [...of.line] } : {}) })}>
            Learn {missed === 1 ? 'it' : 'these'}
          </button>
        )}
        <button type="button" class={missed > 0 ? 'secondary' : ''} data-testid="final-test-back" onClick={() => open(props.parent)}>
          Back to the checklist
        </button>
        <button type="button" class="secondary" data-testid="final-test-again" onClick={() => startFinalTest(of)}>
          Test again
        </button>
      </div>
    </section>
  );
}

/** A move missed: its position, its line from move 1, ours and the one played. */
function Miss(props: { miss: TestMiss; of: TestOf }) {
  const { miss: m, of } = props;
  const data = trainData.value;
  const { position, arrow } = useMemo(() => {
    const pos = Chess.default();
    for (const san of m.path) pos.play(parseSan(pos, san)!);
    return { position: pos, arrow: standardUci(pos, parseSan(pos, m.ours) as NormalMove) };
  }, [m.card]);
  // Why it was wrong (§5.322), as training says it.
  const why = useMemo(() => (data ? whyWrong(data, of, position, m.played, m.ours) : ''), [data, m.card, m.played]);
  return (
    <li data-testid="final-test-miss">
      <MiniBoard position={position} orientation={of.side} arrow={arrow} />
      <span>
        {numberedMoves([...m.path, m.ours])}
        <br />
        <span class="muted">
          You played {m.played}
          {m.games.length > 1 ? `, in ${m.games.length} games` : ''}.{why ? ` ${why}` : ''}
        </span>
      </span>
    </li>
  );
}
