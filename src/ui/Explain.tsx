// Explain (PLAN.md §5.342): its buttons, what is happening meanwhile, and the explanation with its lines to play through
// on the board, its arrows, and, at a saved mistake, a button that keeps it as the card's note. On the analysis board and
// the game cards, where it is switched on (the engine's settings), since it needs the helper on this PC.
import { signal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import { makeFen } from 'chessops/fen';
import type { Position } from 'chessops/chess';
import { positionKeyOf } from '../core/chess/positionKey.ts';
import { sentenceText } from '../core/explain/answer.ts';
import { usedWords } from '../core/explain/limits.ts';
import { numberedLine } from '../core/explain/prompt.ts';
import type { Step } from '../core/explain/run.ts';
import type { Shape } from '../core/study/model.ts';
import { positionsTo } from '../core/study/tree.ts';
import { at, chapter, goTo } from '../app/editor.ts';
import { endExplainEngine, explaining, explainPrefs, setExplainPrefs, startExplain, stopExplain, type ExplainState, type ExplainWhat } from '../app/explain.ts';
import { cardNote, saveNote } from '../app/notes.ts';
import { commentId, endPreview, type PreviewOwner } from '../app/preview.ts';
import { HELPER_MODELS, helperInfo, type HelperModel } from '../platform/claudeHelper.ts';
import { positionOf } from '../core/storm/walk.ts';
import { CommentText } from './CommentText.tsx';

/** What can be explained here. */
export interface Explainable {
  label: string;
  what: ExplainWhat;
}

/** The explanation's arrows, shown on the position they are drawn on. */
const arrowsShown = signal<{ fen: string; shapes: Shape[] } | undefined>(undefined);

/** Its arrows for the board, when they are switched on and it shows their position. */
export function explainArrows(pos: Position | undefined): { orig: string; dest?: string; brush: string }[] {
  const a = arrowsShown.value;
  const here = a && pos && positionOf(a.fen);
  if (!here || positionKeyOf(here) !== positionKeyOf(pos)) return [];
  return a.shapes.map((s) => ({ orig: s.orig, ...(s.dest ? { dest: s.dest } : {}), brush: s.brush }));
}
/** Whether the arrows are switched on (the game cards show the card's position for them). */
export const explainArrowsOn = (): boolean => arrowsShown.value !== undefined;

const STEP: Record<Step, string> = {
  looking: 'Stockfish is looking at the moves…',
  asking: 'Claude is thinking…',
  more: 'Looking up what Claude asked for…',
  testing: 'Checking each sentence on the board…',
  repairing: 'Claude is putting a sentence right…',
};

export function ExplainPanel(props: { owner: PreviewOwner; asks: Explainable[]; /** A game card, whose note it can become. */ card?: string; /** Its arrows are switched on: show their position. */ onArrows?(what: ExplainWhat): void }) {
  useEffect(
    () => () => {
      stopExplain();
      arrowsShown.value = undefined;
    },
    [],
  );
  const s = explaining.value;
  // Another explanation, or none: the arrows of the one before are gone.
  useEffect(() => {
    arrowsShown.value = undefined;
  }, [s?.key, s?.kind]);
  if (!explainPrefs.value.on) return null;
  return (
    <section class="explain" aria-label="Explain" data-testid="explain" data-state={s?.kind ?? 'none'}>
      <div class="actions">
        {props.asks.map((a) => (
          <button key={a.label} type="button" class="secondary" title="Why, in Claude’s words, each sentence checked by Stockfish on this PC" disabled={s?.kind === 'running'} onClick={() => (endPreview(), void startExplain(a.what))}>
            {a.label}
          </button>
        ))}
      </div>
      {s && <div aria-live="polite">{s.kind === 'running' ? <Running s={s} /> : s.kind === 'failed' ? <Failed s={s} /> : <Done s={s} {...props} />}</div>}
    </section>
  );
}

function Running(props: { s: Extract<ExplainState, { kind: 'running' }> }) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const t = setInterval(() => setNow(performance.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const seconds = Math.max(0, Math.round((now - props.s.since) / 1000));
  return (
    <p class="muted explain-step">
      <span role="status">{STEP[props.s.step]}</span> <span aria-hidden="true">{seconds} s</span>{' '}
      <button type="button" class="link" onClick={stopExplain}>
        Cancel
      </button>
    </p>
  );
}

function Failed(props: { s: Extract<ExplainState, { kind: 'failed' }> }) {
  const { message, dropped } = props.s;
  return (
    <>
      <p class="warn" role="alert">
        {message}
      </p>
      <Refused dropped={dropped} />
    </>
  );
}

/** What Claude said that did not hold, and why: folded. */
function Refused(props: { dropped: { text: string; problems: string[] }[] }) {
  if (!props.dropped.length) return null;
  return (
    <details class="explain-refused">
      <summary class="muted">
        {props.dropped.length} sentence{props.dropped.length === 1 ? '' : 's'} left out: not proven
      </summary>
      <ul>
        {props.dropped.map((d, i) => (
          <li key={i}>
            {d.text} <span class="muted">({d.problems.join('; ')})</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function Done(props: { s: Extract<ExplainState, { kind: 'done' }>; owner: PreviewOwner; card?: string; onArrows?(what: ExplainWhat): void }) {
  const { s, card } = props;
  const r = s.result;
  const before = s.what.positions[s.what.positions.length - 1]!;
  const arrows = arrowsShown.value !== undefined;
  const note = card !== undefined ? cardNote(card) : undefined;
  const words = r.sentences.map((x) => sentenceText(x, before));
  const isKept = !!note && words.every((w) => note.text.includes(w));
  const keep = () => {
    if (card === undefined) return;
    // A note of his own stays, this under it.
    void saveNote(card, [...(note?.text ? [note.text] : []), ...words].join('\n'), [...(note?.shapes ?? []), ...r.shapes]);
  };
  return (
    <>
      <p class="explain-title">
        <strong>
          {r.ask === 'weak' && r.weak ? `${numberedLine(before, [r.weak])}, and why ${numberedLine(before, [r.good])} is better` : numberedLine(before, [r.good])}
        </strong>
      </p>
      {words.map((text, i) => (
        <p key={i} class="explain-text">
          <CommentText text={text} owner={props.owner} id={commentId(`explain:${s.key}#${i}`, text)} source="explain" positions={() => ({ after: before, before: undefined })} />
        </p>
      ))}
      <Refused dropped={r.dropped} />
      <div class="actions">
        {r.shapes.length > 0 && (
          <button
            type="button"
            class="secondary"
            aria-pressed={arrows}
            onClick={() => {
              endPreview();
              if (arrows) return void (arrowsShown.value = undefined);
              props.onArrows?.(s.what);
              arrowsShown.value = { fen: makeFen(before.toSetup()), shapes: r.shapes };
            }}
          >
            {arrows ? 'Hide the arrows' : 'Arrows'}
          </button>
        )}
        {card !== undefined && (
          <button type="button" class="secondary" disabled={isKept} title="Kept with the card, on every device, and shown once it is answered" onClick={keep}>
            {isKept ? 'Kept as the note' : note?.text ? 'Add to the note' : 'Keep as a note'}
          </button>
        )}
        <button type="button" class="secondary" onClick={() => (endPreview(), stopExplain())}>
          Close
        </button>
      </div>
      <p class="muted explain-foot">
        By Claude{modelWord(s.model)}, just now. Its facts are checked by Stockfish; its reasoning is not. {Math.round(s.seconds)} s{s.limits ? ` · your plan: ${usedWords(s.limits)}` : ''}
      </p>
    </>
  );
}

/** Under the analysis board's moves: why the move shown, and what is best next. */
export function AnalysisExplain() {
  useEffect(() => endExplainEngine, []);
  const c = chapter.value;
  const path = at.value;
  if (!c || !explainPrefs.value.on) return null;
  const positions = positionsTo(c, path);
  const pos = positions.at(-1);
  const asks: Explainable[] = [];
  const san = path.at(-1);
  if (san && positions.length > 1) {
    const led = positions.slice(0, -1);
    asks.push({ label: `Explain ${numberedLine(led.at(-1)!, [san])}`, what: { positions: led, played: san, you: false, path: path.slice(0, -1) } });
  }
  if (pos && !pos.isEnd()) asks.push({ label: 'Explain the best move here', what: { positions, you: false, path } });
  return <ExplainPanel owner="chapter" asks={asks} onArrows={(what) => what.path && goTo(what.path)} />;
}

/** " (Sonnet)", from the model that answered. */
const modelWord = (model: string): string => {
  const m = HELPER_MODELS.find((x) => model.includes(x));
  return m ? ` (${m[0]!.toUpperCase()}${m.slice(1)})` : '';
};

const MODEL_WORD: Record<HelperModel, string> = { sonnet: 'Sonnet', opus: 'Opus (uses more of the plan)', haiku: 'Haiku (quickest)' };

/** In the engine's settings: the switch, the helper's address and the model, each taken at once. */
export function ExplainChoice() {
  const p = explainPrefs.value;
  const [address, setAddress] = useState(p.address);
  const [tested, setTested] = useState<{ ok: boolean; text: string } | undefined>(undefined);
  const test = async () => {
    setTested({ ok: true, text: 'Asking…' });
    try {
      const i = await helperInfo(address);
      setTested({ ok: true, text: `Claude Code ${i.version} answers${i.plan ? `, signed in with the ${i.plan} plan` : ''}${i.limits ? `: ${usedWords(i.limits)}` : ''}.` });
    } catch (e) {
      setTested({ ok: false, text: (e as Error).message });
    }
  };
  return (
    <fieldset class="explain-choice" data-testid="explain-choice">
      <legend>Explain, by Claude</legend>
      <label class="check">
        <input type="checkbox" checked={p.on} onChange={(e) => setExplainPrefs({ on: e.currentTarget.checked })} /> Explain buttons on the analysis board and the game cards
      </label>
      <p class="muted">
        On the PC where the helper runs: in the repworks folder, <code>node scripts/explain/helper.ts</code>. It asks Claude Code there, with your own Claude plan, and uses that plan’s limits.
      </p>
      {p.on && (
        <>
          <label>
            The helper
            <span class="local-explorer">
              <input
                type="text"
                name="explain-address"
                autoComplete="off"
                spellcheck={false}
                value={address}
                onInput={(e) => {
                  const next = e.currentTarget.value.trim();
                  setAddress(next);
                  setTested(undefined);
                  setExplainPrefs({ address: next });
                }}
              />
              <button type="button" class="secondary" disabled={!address} onClick={() => void test()}>
                Test
              </button>
            </span>
          </label>
          {tested && (
            <p class={tested.ok ? 'muted' : 'warn'} role={tested.ok ? 'status' : 'alert'}>
              {tested.text}
            </p>
          )}
          <label>
            Model
            <select value={p.model} onChange={(e) => setExplainPrefs({ model: e.currentTarget.value as HelperModel })}>
              {HELPER_MODELS.map((m) => (
                <option key={m} value={m}>
                  {MODEL_WORD[m]}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
    </fieldset>
  );
}
