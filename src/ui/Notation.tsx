// The notation (PLAN.md §4.11, D21): the main line in rows of two moves, comments and variations
// on rows of their own, as Qchess's study page shows them. Each move reads its own "current"
// signal, so stepping through a line redraws the move left and the move reached, not the tree.
// Right-click (long-press on the phone) opens a move's menu; on a comment, its move's.
// An alternative line (§5.283: a second move of ours at a node, and what follows it) is folded to
// its first move and its size, unfolded by its ▸ or by the board going into it.
// An idea deck's overview (§5.315) shows the lessons that teach its rules, its own text folded under them.
import { explanationOrigin } from '../core/ideas/cards.ts';
import { effect, signal, useComputed, type Signal } from '@preact/signals';
import { useContext, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { at, chapter, doc, goTo, study } from '../app/editor.ts';
import { commentId } from '../app/preview.ts';
import { trainData } from '../app/train.ts';
import { overviewLessonsOf } from '../app/ideas.ts';
import { hasMarker } from '../core/merge/markers.ts';
import type { Chapter } from '../core/study/model.ts';
import { notation, pathKey, type Cell, type Inline, type Line, type Move as MoveData } from '../core/study/notation.ts';
import { nodeAt, positionAt, type Path } from '../core/study/tree.ts';
import { transpositions } from '../core/study/transpositions.ts';
import { CommentText } from './CommentText.tsx';
import { OverviewLessons } from './Lessons.tsx';
import { editComment, openLineMenu, openMenu } from './MoveMenu.tsx';
import { Badges, badgesOf, openTranspositions } from './Transpositions.tsx';

const current = new Map<string, Signal<boolean>>();
let shown = pathKey(at.peek());

function currentOf(key: string): Signal<boolean> {
  let s = current.get(key);
  if (!s) current.set(key, (s = signal(key === shown)));
  return s;
}

effect(() => {
  const key = pathKey(at.value);
  if (key === shown) return;
  const before = current.get(shown);
  if (before) before.value = false;
  shown = key;
  currentOf(key).value = true;
});

function menuAt(path: Path) {
  return (e: MouseEvent) => {
    e.preventDefault();
    openMenu(path, e.clientX, e.clientY);
  };
}

/** Scrolls the move list, and only the move list, to keep the move shown in view. */
function reveal(el: HTMLElement) {
  const list = el.closest<HTMLElement>('.notation');
  if (!list || list.scrollHeight <= list.clientHeight) return;
  const box = list.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  if (r.top < box.top) list.scrollTop -= box.top - r.top + 8;
  else if (r.bottom > box.bottom) list.scrollTop += r.bottom - box.bottom + 8;
}

function Move(props: { move: MoveData; number?: string | undefined; class?: string }) {
  const m = props.move;
  const isCurrent = currentOf(m.key).value;
  const badge = useContext(Badges).get(m.key);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (isCurrent && ref.current) reveal(ref.current);
  }, [isCurrent]);
  return (
    <span
      ref={ref}
      class={`move${props.class ? ` ${props.class}` : ''}${isCurrent ? ' current' : ''}`}
      data-path={m.key}
      onClick={() => goTo(m.path)}
      onContextMenu={menuAt(m.path)}
      aria-current={isCurrent ? 'true' : undefined}
    >
      {props.number && <span class="number">{`${props.number} `}</span>}
      {m.san}
      {m.glyphs && <span class="glyphs">{m.glyphs}</span>}
      {badge && (
        <span
          class="badges"
          role="button"
          tabIndex={0}
          title={badgeTitle(badge.orders.length, badge.chapters.length)}
          aria-label={badgeTitle(badge.orders.length, badge.chapters.length)}
          onClick={(e) => (e.stopPropagation(), openTranspositions(m.path, badge, e.currentTarget))}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            e.stopPropagation();
            openTranspositions(m.path, badge, e.currentTarget);
          }}
        >
          {badge.orders.length > 0 && <span class="badge">⇄{badge.orders.length}</span>}
          {badge.chapters.length > 0 && <span class="xref">+{badge.chapters.length}</span>}
        </span>
      )}
    </span>
  );
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const badgeTitle = (orders: number, chapters: number) =>
  [orders ? `${plural(orders, 'other move order', 'other move orders')} here` : '', chapters ? `reached in ${plural(chapters, 'other chapter', 'other chapters')}` : ''].filter(Boolean).join('; ');

/** The positions a comment's lines start from (§5.12): after the commented move, and before it. */
function positionsOf(path: Path) {
  const c = chapter.peek();
  const after = c && positionAt(c, path);
  // Before the first move of an idea deck's chapter, a line may start at the game's start too (§5.246).
  return c && after ? { after, before: path.length ? positionAt(c, path.slice(0, -1)) : explanationOrigin(c) } : undefined;
}

/** Whether the chapter shown is an idea deck's, its text before the first move an explanation. */
const explained = () => {
  const c = chapter.peek();
  return !!c && explanationOrigin(c) !== undefined;
};

function Comment(props: { text: string; path: Path; row?: boolean }) {
  const conflict = hasMarker(props.text);
  const Tag = props.row ? 'div' : 'span';
  return (
    <Tag class={`comment${props.row ? ' comment-row' : ''}${conflict ? ' conflict' : ''}`} onClick={() => goTo(props.path)} onContextMenu={menuAt(props.path)}>
      {conflict ? (
        '⚠ conflict: open the move to resolve it'
      ) : (
        <CommentText text={props.text} owner="chapter" id={commentId(pathKey(props.path), props.text)} positions={() => positionsOf(props.path)}
          onOpen={() => goTo(props.path)}
          // An idea deck's explanation, before the first move, tells its lines from move 1: folded, each would read "(1. Nc3)" (§5.326).
          fold={props.path.length > 0 || !explained()}
          onMenu={doc.value ? (line, move, e) => openLineMenu(props.path, props.text, line, move, e) : undefined}
        />
      )}
    </Tag>
  );
}

function CellView(props: { cell: Cell }) {
  const c = props.cell;
  if (c === 'none') return <span class="cell" />;
  if (c === 'gap') return <span class="cell gap">…</span>;
  // The whole cell takes the click, not just the move's text: the space to its right included.
  return (
    <span class="cell cell-move" onClick={(e) => e.target === e.currentTarget && goTo(c.path)} onContextMenu={(e) => e.target === e.currentTarget && menuAt(c.path)(e)}>
      <Move move={c} class="main" />
    </span>
  );
}

function InlineView(props: { item: Inline; first: boolean; depth: number }) {
  const t = props.item;
  if (t.kind === 'comment') return <Comment text={t.text} path={t.path} />;
  return <Move move={t} number={t.number} class={props.first && props.depth > 0 ? `head depth-${Math.min(props.depth, 4)}` : undefined} />;
}

/** The alternative lines unfolded by hand, by chapter and first move (§5.283); for the page's life. */
const unfolded = signal<ReadonlySet<string>>(new Set());

function LineView(props: { line: Line; main: boolean; cid: string }) {
  const l = props.line;
  const firstMove = l.items.findIndex((t) => t.kind === 'move');
  const head = l.items[firstMove] as Extract<Line['items'][number], { kind: 'move' }> | undefined;
  const fold = l.alternative && head ? `${props.cid}|${head.key}` : undefined;
  // The board inside the line unfolds it: stepping into it shows where it is.
  const inside = useComputed(() => {
    if (!head) return false;
    const p = at.value;
    return p.length >= head.path.length && head.path.every((san, i) => p[i] === san);
  });
  const open = !fold || unfolded.value.has(fold) || inside.value;
  const toggle = fold && (
    <button
      type="button"
      class="alt-toggle"
      aria-expanded={open}
      title={open ? 'Fold this alternative line' : 'Show this alternative line'}
      disabled={inside.value}
      onClick={(e) => {
        e.stopPropagation();
        const next = new Set(unfolded.value);
        if (next.has(fold)) next.delete(fold);
        else next.add(fold);
        unfolded.value = next;
      }}
    >
      {open ? '▾' : '▸'}
    </button>
  );
  const body = open ? (
    <>
      {toggle}
      {l.items.map((t, i) => [
        i > 0 ? ' ' : null,
        <InlineView key={t.kind === 'move' ? t.key : `c${i}`} item={t} first={i === firstMove} depth={l.depth} />,
      ])}
      {l.branches.map((b, i) => (
        <LineView key={b.items.find((t) => t.kind === 'move')?.path.join(' ') ?? i} line={b} main={i === 0} cid={props.cid} />
      ))}
    </>
  ) : (
    <>
      {toggle} <Move move={head!} number={head!.number} class="head" />{' '}
      <span class="alt-tag" onClick={() => goTo(head!.path)}>
        alternative{l.moves > 1 ? ` · ${l.moves} moves` : ''}
      </span>
    </>
  );
  const alt = fold ? ` alt${open ? '' : ' folded'}` : '';
  return l.depth === 0 ? <div class={`variation${alt}`}>{body}</div> : <div class={`branch${props.main ? ' branch-main' : ''}${alt}`}>{body}</div>;
}

export function Notation(props: { chapter: Chapter }) {
  const rows = useMemo(() => notation(props.chapter), [props.chapter]);
  const startCurrent = currentOf('').value;
  const t = useMemo(() => transpositions(props.chapter), [props.chapter]);
  const index = trainData.value?.index;
  const s = study.value;
  const rules = s ? overviewLessonsOf(s.sid, props.chapter, s.chapters) : [];
  const badges = useMemo(() => badgesOf(t, index, s?.sid, s?.cid), [t, index, s?.sid, s?.cid]);
  return (
    <Badges.Provider value={badges}>
      <div class="notation" role="group" aria-label="Moves">
        <div class="start-row">
          <span class={`move start${startCurrent ? ' current' : ''}`} data-path="" onClick={() => goTo([])} onContextMenu={menuAt([])}>
            Start
          </span>
        </div>
        {rules.length > 0 && <OverviewLessons rules={rules} />}
        {rows.map((r, i) =>
          rules.length > 0 && r.kind === 'comment' && r.path.length === 0 ? (
            <details class="read-explanation-fold" key={`c${i}`} data-testid="overview-text">
              <summary>The rules as text</summary>
              <Comment text={r.text} path={r.path} row />
            </details>
          ) : r.kind === 'pair' ? (
            <div class="pair" key={`p${i}`}>
              <span class="index">{`${r.number}.`}</span> <CellView cell={r.white} /> <CellView cell={r.black} />
            </div>
          ) : r.kind === 'comment' ? (
            <Comment key={`c${i}`} text={r.text} path={r.path} row />
          ) : (
            <LineView key={`v${i}`} line={r.line} main cid={props.chapter.id} />
          ),
        )}
      </div>
    </Badges.Provider>
  );
}

/**
 * The move shown's comment under the board on the stage (the owner's notes, 2026-10-11): larger,
 * on a panel of its own, easier to read than in the notation's run. It takes the room the board
 * leaves under it, and is hidden where that room is too small to read in.
 */
export function CommentPanel() {
  const c = chapter.value;
  const path = at.value;
  const node = c ? nodeAt(c, path) : undefined;
  const box = useRef<HTMLElement>(null);
  const [small, setSmall] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setSmall(el.clientHeight < 72));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const texts = node?.comments ?? [];
  const s = study.value;
  // An overview taught by lessons (§5.315): its text is folded in the notation, not here again.
  const taught = !path.length && !!c && !!s && overviewLessonsOf(s.sid, c, s.chapters).length > 0;
  return (
    <section class={`cv-comment${small ? ' small' : ''}`} aria-label="Comment" ref={box}>
      {taught ? (
        <p class="muted">These rules are taught as lessons, listed beside the board.</p>
      ) : texts.length ? (
        texts.map((text, i) => (
          <p key={i} class={hasMarker(text) ? 'conflict' : undefined}>
            {hasMarker(text) ? (
              '⚠ conflict: open the move to resolve it'
            ) : (
              <CommentText
                text={text}
                owner="chapter"
                id={commentId(pathKey(path), text)}
                positions={() => positionsOf(path)}
                onMenu={doc.value ? (line, move, e) => openLineMenu(path, text, line, move, e) : undefined}
              />
            )}
          </p>
        ))
      ) : (
        <p class="muted">No comment on this move.</p>
      )}
      {doc.value && node && (
        <button type="button" class="icon cv-comment-edit" aria-label="Edit comment" title="Comment on this move" onClick={() => editComment(path)}>
          ✎
        </button>
      )}
    </section>
  );
}
