// The study page's Review panel (PLAN.md §5.216): a reviewing session's lists for this study,
// folded until opened. Each item is a move: clicked, the board goes there (in whichever chapter).
// The owner answers in place, OK or No, with a note if he likes; an answer is an event in this
// device's log, so the session reads it after the next sync. An item whose move the chapter no
// longer has as the item says is marked, since the edit itself is the answer.
//
// Items at one move are one position (§5.218): the move as its head, its changes under it, one
// row of buttons that answers them all (an event per item); "One by one" gives each its own. The
// counts are positions. "OK all open" on a list answers every item still waiting under it, after
// a confirmation.
//
// "Look first" (§5.220): a position the session marked says so, comes first in its list and is
// where "Next open" goes first; the list's head counts those still waiting, and "OK all open"
// leaves them waiting, saying how many stay.
//
// A summary first (§5.222): each position opens with a sentence or two on what changed there, as
// the chapter stands (the session's own when it wrote one), with a question's words under it. The
// rest (the comment's was and now, every item with its note and badges, "One by one") is in one
// fold, "Details", closed until asked for; the line, the summary and OK, No and Note stay outside.
//
// The session's words on a marked position (§5.225): there a note may ask the owner something or
// say what his OK and No will do, so every item's note is shown whole under the summary, named when
// there are several; "Details" keeps the rest. An unmarked position keeps its notes in the fold.
//
// Priority levels (§5.265): each position is high (what "look first" was), medium or low, the
// highest of its items'; a list shows its positions grouped by level, high first, each group headed
// with its open count, and its head counts what is open by level. "Next open" goes high, medium,
// low. "OK all open" leaves the high ones waiting; "OK all low" answers the low ones alone. Both ask
// first, and their answers carry which button gave them.
import { useState } from 'preact/hooks';
import { signal } from '@preact/signals';
import { modeHash } from '../core/app/fsm.ts';
import { answerTargets, levelWords, okAllTargets, PRIORITIES, sharedAnswer, wordsOutside, type ItemKind, type ItemState, type Placed, type Priority, type ReviewPosition } from '../core/study/reviewList.ts';
import { samePath } from '../core/study/tree.ts';
import { afterEdits, at, study } from '../app/editor.ts';
import { open } from '../app/mode.ts';
import { answerItems, reviewLists, type ShownList, type ShownPosition } from '../app/reviewLists.ts';

/** A level's group head (§5.265). */
const LEVEL: Record<Priority, string> = { high: 'High priority', medium: 'Medium priority', low: 'Low priority' };

const LABEL: Record<ItemKind, string> = { move: 'My move', reply: 'Main reply', added: 'New', removed: 'Removed', comment: 'Comment', arrows: 'Arrows', glyphs: 'Glyph', order: 'Order', question: 'Question' };
const STATE: Record<ItemState, string> = { open: '', ok: 'OK', no: 'No', noted: 'Noted', moved: 'Changed since' };

/** The kinds a one-item entry names before its line; for the others the summary says what stands ("New" over "drilled again" would not). */
const HEADED: readonly ItemKind[] = ['move', 'reply', 'question'];

const positions = (n: number) => `${n} position${n === 1 ? '' : 's'}`;

/** Folded when the page opens; kept as left while the owner goes through the items. */
const panelOpen = signal(false);
/** The position last gone to: "Next" goes on from it. */
const visited = signal<string | undefined>(undefined);

export function ReviewPanel() {
  const lists = reviewLists.value;
  const s = study.value;
  if (!s || !lists.length) return null;
  const waiting = lists.reduce((n, l) => n + l.open, 0);
  const total = lists.reduce((n, l) => n + l.total, 0);
  const openBy = Object.fromEntries(PRIORITIES.map((p) => [p, lists.reduce((n, l) => n + l.counts[p].open, 0)])) as Record<Priority, number>;
  const go = (p: ReviewPosition) => {
    visited.value = p.key;
    // The open chapter's edits are saved before another chapter is read in its place.
    void afterEdits(async () => open({ name: 'chapter', sid: s.sid, cid: p.cid, at: [...p.at] }));
  };
  const all = lists.flatMap((l) => l.chapters.flatMap((c) => c.positions));
  const next = () => {
    const from = all.findIndex((p) => p.key === visited.value);
    // The positions after the one last gone to, round to it; that one itself only when nothing else waits (it was skipped).
    const order = from < 0 ? all : [...all.slice(from + 1), ...all.slice(0, from)];
    // High priority first, then medium, then low (§5.265).
    for (const level of PRIORITIES) {
      const to = order.find((p) => p.waiting && p.level === level);
      if (to) return go(to);
    }
    if (from >= 0 && all[from]!.waiting) go(all[from]!);
  };
  return (
    <details class="review-panel" open={panelOpen.value} onToggle={(e) => (panelOpen.value = e.currentTarget.open)}>
      <summary>
        <span class="review-title">Review</span>{' '}
        <span class="review-count" data-testid="review-count">
          {waiting ? `${positions(waiting)} open` : 'all answered'}
        </span>{' '}
        <span class="muted">of {total}</span>
        {waiting > 0 && <span class="review-levels"> · {levelWords(openBy)}</span>}
      </summary>
      {waiting > 0 && (
        <p class="review-next">
          <button type="button" onClick={next}>
            Next open
          </button>
        </p>
      )}
      {lists.map((l) => (
        <List key={l.list.name} shown={l} cid={s.cid} sid={s.sid} go={go} />
      ))}
    </details>
  );
}

function List(props: { shown: ShownList; sid: string; cid: string; go: (p: ReviewPosition) => void }) {
  const { shown } = props;
  // Open while it has something to answer, as found when first shown; then as the owner leaves it.
  const [unfolded, setUnfolded] = useState(shown.open > 0);
  const [asking, setAsking] = useState<'open' | 'low' | undefined>(undefined);
  // Every item still waiting under this list, whichever list it is in; what has an answer, a note or an edit stays,
  // and so does a position of high priority ("look first"): that one is read, not waved through. "OK all low": the low ones alone.
  const mine = shown.chapters.flatMap((c) => c.positions);
  const all = okAllTargets(mine);
  const low = okAllTargets(mine, 'low');
  const okAll = (which: 'open' | 'low') => {
    answerItems((which === 'low' ? low : all).items, () => ({ a: 'ok' }), which === 'low' ? 'all-low' : 'all-open');
    setAsking(undefined);
  };
  const openBy = Object.fromEntries(PRIORITIES.map((p) => [p, shown.counts[p].open])) as Record<Priority, number>;
  return (
    <details class="review-list" open={unfolded} onToggle={(e) => setUnfolded(e.currentTarget.open)}>
      <summary>
        {shown.list.title}{' '}
        <span class="muted">
          {shown.open ? `${positions(shown.open)} open of ${shown.total}` : `${positions(shown.total)}, all answered`}
        </span>
        {shown.open > 0 && <span class="review-levels"> · {levelWords(openBy)}</span>}
      </summary>
      {asking === 'open' && all.positions > 0 ? (
        <p class="review-all" role="group" aria-label="OK all open">
          <span>
            OK for the {positions(all.positions)} still open in this list ({levelWords(all.levels)})?{all.kept > 0 && ` The ${all.kept} of high priority ${all.kept === 1 ? 'stays' : 'stay'} open.`} Each can be taken back.
          </span>
          <button type="button" class="primary" onClick={() => okAll('open')}>
            OK all {all.positions}
          </button>
          <button type="button" onClick={() => setAsking(undefined)}>
            Cancel
          </button>
        </p>
      ) : asking === 'low' && low.positions > 0 ? (
        <p class="review-all" role="group" aria-label="OK all low">
          <span>OK for the {low.positions} low-priority {low.positions === 1 ? 'position' : 'positions'} still open in this list? Each can be taken back.</span>
          <button type="button" class="primary" onClick={() => okAll('low')}>
            OK all {low.positions} low
          </button>
          <button type="button" onClick={() => setAsking(undefined)}>
            Cancel
          </button>
        </p>
      ) : (
        (all.positions > 0 || low.positions > 0) && (
          <p class="review-all">
            {all.positions > 0 && (
              <button type="button" onClick={() => setAsking('open')}>
                OK all open…
              </button>
            )}
            {low.positions > 0 && (
              <button type="button" onClick={() => setAsking('low')}>
                OK all low…
              </button>
            )}
          </p>
        )
      )}
      {shown.levels.map((l) => (
        <section key={l.level} class="review-level" data-level={l.level} aria-label={LEVEL[l.level]}>
          <h3 class="review-level-head">
            {LEVEL[l.level]} <span class="muted">{l.open ? `${l.open} open of ${l.positions}` : `${l.positions}, all answered`}</span>
          </h3>
          {l.chapters.map((c) => (
            <section key={c.cid} class="review-group" aria-label={c.name}>
              {(l.chapters.length > 1 || c.cid !== props.cid) && <h4 class="review-chapter">{c.name}</h4>}
              <ul>
                {c.positions.map((p) => (
                  <PositionRow key={p.key} position={p} list={shown.list.name} sid={props.sid} here={c.cid === props.cid && samePath(at.value, p.at)} go={props.go} />
                ))}
              </ul>
            </section>
          ))}
        </section>
      ))}
    </details>
  );
}

/** A position: its line, what changed there in a sentence or two, the buttons; everything else under "Details". */
function PositionRow(props: { position: ShownPosition; list: string; sid: string; here: boolean; go: (p: ReviewPosition) => void }) {
  const p = props.position;
  const one = p.items.length === 1 ? p.items[0]! : undefined;
  const targets = answerTargets(p.items);
  const shared = sharedAnswer(targets);
  // Each item's own buttons: asked for, or there from the start when the items already have different answers.
  const [each, setEach] = useState(() => !one && new Set(targets.map((i) => i.answer?.a ?? 'open')).size > 1);
  // The fold: closed until asked for; open from the start where the items have different answers, which only its rows show.
  const [unfolded, setUnfolded] = useState(each);
  // A question's words are what he answers, and so is a note on a marked position: outside the fold, under the summary.
  const words = wordsOutside(p);
  const outside = new Set<Placed>(words.shown);
  const folds = one ? one.item.kind !== 'question' && ((!!one.item.text && !outside.has(one)) || !!one.item.detail?.length) : true;
  return (
    <li class={`review-item is-${p.common ?? 'mixed'}${p.waiting ? ' is-waiting' : ''} is-${p.level}${props.here ? ' here' : ''}`} data-kind={one ? one.item.kind : 'position'} data-level={p.level}>
      <a
        class="review-go"
        href={modeHash({ name: 'chapter', sid: props.sid, cid: p.cid, at: [...p.at] })}
        onClick={(e) => {
          if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
          e.preventDefault();
          props.go(p);
        }}
      >
        {one && HEADED.includes(one.item.kind) && <span class="review-kind">{LABEL[one.item.kind]}</span>}
        {(one ? one.item.lead : p.lead) && <span class="review-lead">{one ? one.item.lead : p.lead} </span>}
        <strong class="review-part">{one ? one.item.part : p.part}</strong>
      </a>
      {p.common && STATE[p.common] && <span class={`review-state state-${p.common}`}>{STATE[p.common]}</span>}
      {p.summary.text && (
        <p class="review-sum" data-own={p.summary.own ? 'session' : 'computed'}>
          {p.summary.text}
        </p>
      )}
      {words.shown.map((w) => (
        <p key={`${w.list.name}/${w.item.id}`} class={`review-text ${w.item.kind === 'question' ? 'review-question' : 'review-words'}`}>
          {words.named && <Whose item={w} list={props.list} />}
          {w.item.text}
        </p>
      ))}
      {folds && (
        <details class="review-details" open={unfolded} onToggle={(e) => setUnfolded(e.currentTarget.open)}>
          <summary>Details</summary>
          {one ? (
            <Words item={one} text={!outside.has(one)} />
          ) : (
            <>
              <ul class="review-changes">
                {p.items.map((i) => (
                  <li key={`${i.list.name}/${i.item.id}`} class={`review-change is-${i.state}`} data-kind={i.item.kind}>
                    <span class="review-kind">{LABEL[i.item.kind]}</span>
                    {(i.item.kind === 'removed' || i.item.kind === 'added') && <strong class="review-part">{i.item.part}</strong>}
                    {!p.common && STATE[i.state] && <span class={`review-state state-${i.state}`}>{STATE[i.state]}</span>}
                    {i.list.name !== props.list && <span class="review-from muted"> from {i.list.title}</span>}
                    {i.item.kind !== 'question' && <Words item={i} text={!outside.has(i)} />}
                    {each ? <Answering of={[i]} label={`Your answer to ${LABEL[i.item.kind]}`} note /> : !shared.note && i.answer?.note && <p class="review-note">You: {i.answer.note}</p>}
                  </li>
                ))}
              </ul>
              <p class="review-each">
                <button type="button" aria-expanded={each} onClick={() => setEach(!each)}>
                  One by one
                </button>
              </p>
            </>
          )}
        </details>
      )}
      <Answering of={targets} label="Your answer" note={!each} />
    </li>
  );
}

/** Whose words these are, where a marked position shows several: the item's kind, a part's line, another list's title. */
function Whose(props: { item: Placed; list: string }) {
  const { item, list } = props.item;
  return (
    <span class="review-whose">
      <span class="review-kind">{LABEL[item.kind]}</span>
      {(item.kind === 'removed' || item.kind === 'added') && <> <strong class="review-part">{item.part}</strong></>}
      {list.name !== props.list && <> <span class="review-from muted">from {list.title}</span></>}
    </span>
  );
}

/** An item's words inside the fold: what its change is (a comment's was and now, a part's other lines), then the session's note unless it is shown outside. */
function Words(props: { item: Placed; text?: boolean }) {
  const { item } = props.item;
  return (
    <>
      {item.detail?.map((d, n) => (
        <p key={n} class="review-said">
          {d}
        </p>
      ))}
      {item.text && props.text !== false && <p class="review-text">{item.text}</p>}
    </>
  );
}

/** OK, No and Note for one item or a position's: the same button again takes the answer back; a note stays with whatever is chosen. */
function Answering(props: { of: readonly Placed[]; label: string; note: boolean }) {
  const { a, note: said } = sharedAnswer(props.of);
  const [noting, setNoting] = useState(false);
  const [note, setNote] = useState('');
  const choose = (to: 'ok' | 'no') => answerItems(props.of, (i) => ({ a: a === to ? 'open' : to, note: i.answer?.note }));
  const save = () => {
    answerItems(props.of, (i) => ({ a: i.answer?.a ?? 'open', note }));
    setNoting(false);
  };
  return (
    <>
      {props.note && said && !noting && <p class="review-note">You: {said}</p>}
      <div class="review-answer" role="group" aria-label={props.label}>
        <button type="button" aria-pressed={a === 'ok'} onClick={() => choose('ok')}>
          OK
        </button>
        <button type="button" aria-pressed={a === 'no'} onClick={() => choose('no')}>
          No
        </button>
        <button
          type="button"
          aria-expanded={noting}
          onClick={() => {
            setNote(said ?? '');
            setNoting(!noting);
          }}
        >
          Note
        </button>
      </div>
      {noting && (
        <form
          class="review-noting"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <input type="text" aria-label="Your note" value={note} maxLength={500} onInput={(e) => setNote(e.currentTarget.value)} />
          <button type="submit">Save</button>
        </form>
      )}
    </>
  );
}
