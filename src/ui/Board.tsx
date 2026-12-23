// The board (PLAN.md §4.11): a Preact wrapper around chessground, with cburnett pieces from its
// own CSS. Moves come from chessops's legal destinations. Arrows: right-drag on the desktop,
// with chessground's own modifiers (Shift or Ctrl red, Alt blue, both yellow), and a left click
// clears them as on Lichess (a click that moves a piece never does). chessground
// starts drawing only on a right button or Shift, so on the phone a draw mode turns a drag into
// an arrow and a tap into a circle: those touches are caught before chessground sees them.
import { Chessground } from '@lichess-org/chessground';
import '@lichess-org/chessground/assets/chessground.base.css';
import '@lichess-org/chessground/assets/chessground.brown.css';
import cburnett from '@lichess-org/chessground/assets/chessground.cburnett.css?inline';
import type { Api } from '@lichess-org/chessground/api';
import type { Config } from '@lichess-org/chessground/config';
import type { DrawBrush, DrawBrushes, DrawShape } from '@lichess-org/chessground/draw';
import { read as readFen } from '@lichess-org/chessground/fen';
import type { Key, Piece } from '@lichess-org/chessground/types';
import { createElement } from 'preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import type { Role, SquareName } from 'chessops/types';
import type { Brush, Shape } from '../core/study/model.ts';
import { toggleShape } from '../core/study/ops.ts';
import { BOARD_MAX, BOARD_MIN, boardSize, setBoardSize } from '../app/boardSize.ts';
import { moveInto } from '../core/board/moveInto.ts';
import { MATERIAL_ROLES, material } from '../core/chess/material.ts';
import { sound } from '../app/sound.ts';

export interface BoardProps {
  fen: string;
  orientation: 'white' | 'black';
  turn: 'white' | 'black';
  /** Legal moves; empty when the board is only shown. */
  dests: Map<Key, Key[]>;
  lastMove: [Key, Key] | undefined;
  check: boolean;
  shapes: readonly Shape[];
  drawMode: boolean;
  brush: Brush;
  onMove(orig: Key, dest: Key): void;
  /**
   * What is drawn or cleared, for a board whose `shapes` the user edits (a chapter's). Without it
   * `shapes` are only shown: arrows drawn over them last until the next render or a left click,
   * which clears those and leaves `shapes`.
   */
  onShapes?(shapes: Shape[]): void;
  /** Shapes drawn but not the chapter's (the engine's arrows, §5.31). */
  autoShapes?: readonly { orig: string; dest?: string; brush: string; lineWidth?: number }[];
  /** A move's classification on its square's corner (a game's review: mistake-lab's badge). */
  badge?: { square: string; symbol: string; colour: string; word: string } | undefined;
  /**
   * The best move found (the storm, a game card, a review's retry): a burst on its square, played
   * once for each `key` (a new key plays it again).
   */
  celebrate?: { square: string; key: string } | undefined;
  /**
   * A wrong move just taken back (training): its squares marked red for a moment, so the hand sees
   * what it played. Played once for each `key`.
   */
  miss?: { uci: string; key: string } | undefined;
  /** Premoves for `color` while the other side is to move (a practice game): the one set, and its events. */
  premove?: { color: 'white' | 'black'; current: [Key, Key] | undefined; onSet(orig: Key, dest: Key): void; onUnset(): void };
  /**
   * Arrows and circles drawn to think with, kept by the board itself until this key changes (a
   * storm's card) or a left click clears them: `shapes` and `onShapes` are then not used.
   */
  sketchKey?: string;
  /**
   * A pawn's promotion being chosen, as on Lichess: the four pieces in a column on its square's
   * file, over a dimmed board. A piece picks; a click elsewhere or Escape gives no piece. The
   * pawn waits on its square meanwhile.
   */
  promotion?: { dest: Key; onPick(role: Role | undefined): void } | undefined;
  /** Squares filled (a lesson's step, §5.304): chessground's own square marks, under the pieces. */
  highlight?: readonly string[];
  /** Pieces drawn faded over their squares (a lesson's dimmed pieces, §5.304): left out of `fen` by the caller. */
  ghosts?: readonly { square: string; role: string; color: 'white' | 'black' }[];
  /**
   * The whole position, when `fen` leaves pieces out (a lesson's hidden and dimmed ones): what the material
   * rows count and the sounds go by, and what a move is animated from (`moveInto`).
   */
  wholeFen?: string;
}

// The pieces' images, for the board and for the material rows by it, which are not a `.cg-wrap`:
// that class is the board itself, to the code and the tests that look for it.
const pieces = document.createElement('style');
pieces.textContent = cburnett.replaceAll('.cg-wrap piece', ':is(.cg-wrap, .board-material, .board-ghosts) piece');
document.head.append(pieces);

const BRUSHES: readonly string[] = ['green', 'red', 'blue', 'yellow'];

/**
 * Arrows for a storm position's moves by band (§5.152): the storm's band colours (app.css's
 * `--band-*`), the better the wider and the more solid. Only drawn by the app, never by the user.
 */
export const BAND_BRUSHES: Record<string, DrawBrush> = {
  bandBest: { key: 'bbest', color: '#3fbf72', opacity: 0.95, lineWidth: 15 },
  bandGreat: { key: 'bgreat', color: '#4fa846', opacity: 0.85, lineWidth: 12 },
  bandGood: { key: 'bgood', color: '#8fae6a', opacity: 0.8, lineWidth: 10 },
  bandOk: { key: 'bok', color: '#8a8a8a', opacity: 0.6, lineWidth: 8 },
  bandBad: { key: 'bbad', color: '#d6a13a', opacity: 0.55, lineWidth: 7 },
  bandBlunder: { key: 'bblunder', color: '#d9604a', opacity: 0.5, lineWidth: 6 },
};

const toDraw = (shapes: readonly Shape[]): DrawShape[] => shapes.map((s) => ({ orig: s.orig, ...(s.dest ? { dest: s.dest } : {}), brush: s.brush }));
const fromDraw = (shapes: readonly DrawShape[]): Shape[] =>
  shapes.filter((s) => s.brush && BRUSHES.includes(s.brush)).map((s) => ({ brush: s.brush as Brush, orig: s.orig as SquareName, ...(s.dest ? { dest: s.dest as SquareName } : {}) }));

function config(p: BoardProps, drawn: DrawShape[]): Config {
  return {
    fen: p.fen,
    orientation: p.orientation,
    turnColor: p.turn,
    check: p.check,
    lastMove: p.lastMove,
    movable: { free: false, color: p.drawMode ? undefined : p.dests.size ? p.turn : p.premove && p.premove.color !== p.turn ? p.premove.color : undefined, dests: p.dests, showDests: true },
    premovable: { enabled: !!p.premove, showDests: true },
    ...(p.highlight ? { highlight: { lastMove: true, check: true, custom: new Map(p.highlight.map((sq) => [sq as Key, 'lesson-mark'])) } } : {}),
    draggable: { enabled: !p.drawMode },
    selectable: { enabled: !p.drawMode },
    drawable: {
      shapes: drawn,
      // A press on a piece that can move picks it up; on a board that only shows, any press clears.
      eraseOnMovablePieceClick: !p.dests.size && !p.premove,
      autoShapes: (p.autoShapes ?? []).map((a) => ({ orig: a.orig as Key, ...(a.dest ? { dest: a.dest as Key } : {}), brush: a.brush, ...(a.lineWidth ? { modifiers: { lineWidth: a.lineWidth } } : {}) })),
    },
  };
}

type Mouch = MouseEvent | TouchEvent;
const point = (e: Mouch): [number, number] | undefined => {
  if ('changedTouches' in e) {
    const t = e.changedTouches[0];
    return t ? [t.clientX, t.clientY] : undefined;
  }
  return [e.clientX, e.clientY];
};

export function Board(p: BoardProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const el = useRef<HTMLDivElement>(null);
  const api = useRef<Api | undefined>(undefined);
  const props = useRef(p);
  props.current = p;
  // The premove the last render was given (`premove.current`).
  const premoveShown = useRef<[Key, Key] | undefined>(undefined);
  // The sketch (`sketchKey`): what was drawn on this key, dropped when the key changes.
  const sketch = useRef<{ key: string | undefined; shapes: Shape[] }>({ key: p.sketchKey, shapes: [] });
  if (sketch.current.key !== p.sketchKey) sketch.current = { key: p.sketchKey, shapes: [] };
  const own = (q: BoardProps): readonly Shape[] => (q.sketchKey !== undefined ? sketch.current.shapes : q.shapes);
  const shapesChanged = (next: Shape[]) => {
    if (props.current.sketchKey !== undefined) {
      sketch.current.shapes = next;
      api.current?.set({ drawable: { shapes: toDraw(next) } });
    } else props.current.onShapes?.(next);
  };

  useEffect(() => {
    // Whether the gesture in progress draws: chessground draws on a right button, or with Shift.
    let drawing = false;
    const board: Api = Chessground(el.current!, {
      ...config(props.current, toDraw(own(props.current))),
      animation: { duration: 150 },
      highlight: { lastMove: true, check: true, ...(props.current.highlight ? { custom: new Map(props.current.highlight.map((sq) => [sq as Key, 'lesson-mark'])) } : {}) },
      drawable: {
        ...config(props.current, toDraw(own(props.current))).drawable,
        enabled: true,
        // Merged into chessground's own brushes.
        brushes: BAND_BRUSHES as unknown as DrawBrushes,
        onChange: (shapes) => {
          if (drawing) {
            drawing = false;
            return shapesChanged(fromDraw(shapes));
          }
          // A left click cleared them (chessground's own: not on a press that picks up a piece,
          // nor on the square a selected piece moves to). Shapes only shown come back.
          if (props.current.sketchKey !== undefined || props.current.onShapes) shapesChanged([]);
          else board.set({ drawable: { shapes: toDraw(own(props.current)) } });
        },
      },
      movable: { ...config(props.current, []).movable, events: { after: (orig, dest) => props.current.onMove(orig, dest) } },
      premovable: { ...config(props.current, []).premovable, events: { set: (orig, dest) => props.current.premove?.onSet(orig, dest), unset: () => props.current.premove?.onUnset() } },
    });
    api.current = board;

    // Draw mode: a touch or click on the board draws instead of moving.
    const keyAt = (e: Mouch) => {
      const at = point(e);
      return at ? board.getKeyAtDomPos(at) : undefined;
    };
    const start = (e: Mouch) => {
      // chessground keeps the board's place on screen until a scroll or resize event, which
      // arrives a frame late, and never hears of a banner opening above the board. Measured
      // again on each press, a press always lands on the square under it.
      board.state.dom.bounds.clear();
      drawing = 'button' in e && (e.button === 2 || e.shiftKey);
      if (!props.current.drawMode) return;
      e.preventDefault();
      e.stopPropagation();
      const orig = keyAt(e);
      if (!orig) return;
      let dest: Key | undefined = orig;
      const brush = props.current.brush;
      const moved = (m: Mouch) => {
        m.preventDefault();
        dest = keyAt(m) ?? dest;
        board.setAutoShapes([{ orig, ...(dest !== orig ? { dest } : {}), brush }]);
      };
      const ended = (m: Mouch) => {
        dest = keyAt(m) ?? dest;
        for (const [name, f] of listeners) document.removeEventListener(name, f as EventListener);
        board.setAutoShapes([]);
        // getKeyAtDomPos only gives squares on the board.
        const shape: Shape = { brush, orig: orig as SquareName, ...(dest && dest !== orig ? { dest: dest as SquareName } : {}) };
        shapesChanged(toggleShape(own(props.current), shape));
      };
      const listeners: [string, (m: Mouch) => void][] = [
        ['mousemove', moved],
        ['touchmove', moved],
        ['mouseup', ended],
        ['touchend', ended],
      ];
      for (const [name, f] of listeners) document.addEventListener(name, f as EventListener, { passive: false });
    };
    const node = wrap.current!;
    node.addEventListener('mousedown', start, { capture: true, passive: false });
    node.addEventListener('touchstart', start, { capture: true, passive: false });
    return () => {
      node.removeEventListener('mousedown', start, { capture: true });
      node.removeEventListener('touchstart', start, { capture: true });
      board.destroy();
    };
  }, []);

  // The positions the last render was given: what a board that leaves pieces out is animated from.
  const stood = useRef({ fen: p.fen, whole: p.wholeFen });

  // In the same commit as the rest of the view, so the board never shows a position the
  // notation has already left.
  useLayoutEffect(() => {
    const c = config(p, toDraw(own(p)));
    // While a promotion is chosen the pawn stays where it was dropped, and nothing else moves.
    if (p.promotion) {
      delete c.fen;
      delete c.lastMove;
      c.movable = { color: undefined };
    }
    const last = stood.current;
    stood.current = { fen: p.fen, whole: p.wholeFen };
    const state = api.current?.state;
    if (state && c.fen && p.wholeFen !== undefined && last.whole !== undefined && (last.fen !== p.fen || last.whole !== p.wholeFen)) {
      // What stood there: the board's own pieces (a move just made on it is on it already) and those it left out.
      const drawn = readFen(last.fen);
      const was = new Map<string, Piece>([...readFen(last.whole)].filter(([sq]) => !drawn.has(sq)));
      for (const [sq, piece] of state.pieces) was.set(sq, piece);
      state.animation.current = undefined;
      state.pieces = moveInto(was, readFen(p.wholeFen), readFen(p.fen)) as Map<Key, Piece>;
    }
    api.current?.set(c);
    // A premove played or dropped by the game is taken off the board too, and one left on a board
    // whose side is to move or that takes none. One just made is told of a moment later
    // (chessground's events wait a tick): a render meanwhile leaves it be.
    const had = premoveShown.current;
    premoveShown.current = p.premove?.current;
    if (api.current?.state.premovable.current && !p.premove?.current && (had || !p.premove || p.dests.size)) api.current.cancelPremove();
  });

  // Sounds (§5.159): a move or a capture as the position goes one ply on, whoever made it; stepping
  // back, jumping, or a new card makes none.
  const whole = p.wholeFen ?? p.fen;
  const lastFen = useRef(whole);
  useEffect(() => {
    const was = lastFen.current;
    lastFen.current = whole;
    if (was === whole || !p.lastMove) return;
    const a = plyOf(was);
    const b = plyOf(whole);
    if (a === undefined || b !== a + 1) return;
    sound(piecesIn(whole) < piecesIn(was) ? 'capture' : 'move');
  }, [whole]);

  return (
    <div class={`board${p.drawMode ? ' board-draw' : ''}`} ref={wrap}>
      <div class="cg-host" ref={el} />
      {p.badge && <Badge {...p.badge} orientation={p.orientation} />}
      {p.celebrate && <Celebrate key={p.celebrate.key} square={p.celebrate.square} orientation={p.orientation} />}
      {p.miss && <Miss key={p.miss.key} uci={p.miss.uci} orientation={p.orientation} />}
      {p.promotion && <PromotionChoice {...p.promotion} orientation={p.orientation} />}
      {!!p.ghosts?.length && <Ghosts ghosts={p.ghosts} orientation={p.orientation} />}
      <Material fen={p.wholeFen ?? p.fen} orientation={p.orientation} />
      <Resize board={wrap} />
    </div>
  );
}

/**
 * The board's size (src/app/boardSize.ts), set from its corner as on Lichess: dragged, or with the
 * arrow keys once focused; a double click gives back the largest the window fits. Shown only on
 * the boards a page is built around (app.css), which all take the one size.
 */
function Resize(props: { board: { current: HTMLDivElement | null } }) {
  const side = () => props.board.current!.getBoundingClientRect().width;
  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const handle = e.currentTarget as HTMLElement;
    handle.setPointerCapture(e.pointerId);
    const from = side();
    const [x0, y0] = [e.clientX, e.clientY];
    const move = (m: PointerEvent) => {
      const dx = m.clientX - x0;
      const dy = m.clientY - y0;
      setBoardSize(from + (Math.abs(dx) > Math.abs(dy) ? dx : dy), false);
    };
    const end = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      // What the window lets it have, so a drag past the room left doesn't grow it on a bigger page.
      setBoardSize(side());
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const step = { ArrowUp: 20, ArrowRight: 20, ArrowDown: -20, ArrowLeft: -20 }[e.key];
    if (step === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    setBoardSize(side() + step);
  };
  return (
    <span
      class="board-resize"
      role="slider"
      tabIndex={0}
      aria-label="Board size"
      aria-valuemin={BOARD_MIN}
      aria-valuemax={BOARD_MAX}
      {...(boardSize.value === undefined ? { 'aria-valuetext': 'As large as fits' } : { 'aria-valuenow': boardSize.value })}
      title="Drag to resize the board (double-click: as large as fits)"
      data-testid="board-resize"
      onPointerDown={onPointerDown}
      onDblClick={() => setBoardSize(undefined)}
      onKeyDown={onKeyDown}
    />
  );
}

/**
 * The material (the owner's request, 2026-10-21), as Lichess shows it by its players: above the
 * board the pieces the side at the top has left over once the other's cancel them, below it the
 * side at the foot's, the same kind overlapping, and +points after the side that is up. The pieces
 * are in their side's colour. Each row's room is kept when it is empty, so nothing moves.
 */
function Material(props: { fen: string; orientation: 'white' | 'black' }) {
  const m = material(props.fen);
  const lead = m.score > 0 ? 'white' : m.score < 0 ? 'black' : undefined;
  const row = (color: 'white' | 'black', at: 'top' | 'bottom') => {
    const left = m[color];
    const score = lead === color ? `+${Math.abs(m.score)}` : '';
    return (
      <div class={`board-material ${at}`} role="img" aria-label={`${color === 'white' ? 'White' : 'Black'} material${score ? ` ${score}` : ''}`} data-testid={`board-material-${at}`}>
        {MATERIAL_ROLES.filter((r) => left[r] > 0).map((role) => (
          <span key={role} class="material-group">
            {Array.from({ length: left[role] }, (_, i) => createElement('piece', { key: i, class: `${role} ${color}` }))}
          </span>
        ))}
        {score && <span class="material-score">{score}</span>}
      </div>
    );
  };
  return (
    <>
      {row(props.orientation === 'white' ? 'black' : 'white', 'top')}
      {row(props.orientation, 'bottom')}
    </>
  );
}

/** Lichess's order, from the promotion square inward. */
const PROMOTION_ROLES: readonly Role[] = ['queen', 'knight', 'rook', 'bishop'];

/** The promotion picker (`BoardProps.promotion`): Lichess's, with the board's own piece set. */
function PromotionChoice(props: { dest: Key; onPick(role: Role | undefined): void; orientation: 'white' | 'black' }) {
  const color = props.dest[1] === '8' ? 'white' : 'black';
  const file = props.dest.charCodeAt(0) - 97;
  const col = props.orientation === 'white' ? file : 7 - file;
  // From the board's top edge down, or from its bottom edge up when the board is turned.
  const top = (props.orientation === 'white') === (color === 'white');
  const pick = useRef(props.onPick);
  pick.current = props.onPick;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      pick.current(undefined);
    };
    document.addEventListener('keydown', key, true);
    return () => document.removeEventListener('keydown', key, true);
  }, []);
  // Presses stay here: none reaches chessground under it.
  const stop = (e: Event) => e.stopPropagation();
  return (
    <div class="promotion-choice cg-wrap" role="dialog" aria-label="Promote to" data-testid="promotion" onMouseDown={stop} onTouchStart={stop} onClick={() => props.onPick(undefined)}>
      {PROMOTION_ROLES.map((role, i) => (
        <button
          key={role}
          type="button"
          class="promotion-square"
          aria-label={role}
          style={{ left: `${col * 12.5}%`, top: `${(top ? i : 7 - i) * 12.5}%` }}
          onClick={(e) => {
            e.stopPropagation();
            props.onPick(role);
          }}
        >
          {createElement('piece', { class: `${role} ${color}` })}
        </button>
      ))}
    </div>
  );
}

/** The best move's burst on its square: a glow, a ring and sparks, gone by themselves (app.css). */
function Celebrate(props: { square: string; orientation: 'white' | 'black' }) {
  useEffect(() => sound('right'), []);
  const file = props.square.charCodeAt(0) - 97;
  const rank = Number(props.square[1]) - 1;
  if (!(file >= 0 && file < 8 && rank >= 0 && rank < 8)) return null;
  const col = props.orientation === 'white' ? file : 7 - file;
  const row = props.orientation === 'white' ? 7 - rank : rank;
  return (
    <span class="board-celebrate" data-testid="board-celebrate" aria-hidden="true" style={{ left: `${(col + 0.5) * 12.5}%`, top: `${(row + 0.5) * 12.5}%` }}>
      <span class="ring" />
      {Array.from({ length: 8 }, (_, i) => (
        <span key={i} class="arm" style={{ transform: `rotate(${i * 45 + 22.5}deg)` }}>
          <span class="spark" />
        </span>
      ))}
    </span>
  );
}

/** A FEN's ply from the game's start, from its move number and side; undefined without them. */
function plyOf(fen: string): number | undefined {
  const [, turn, , , , full] = fen.split(' ');
  const n = Number(full);
  if (!full || !Number.isInteger(n) || (turn !== 'w' && turn !== 'b')) return undefined;
  return (n - 1) * 2 + (turn === 'b' ? 1 : 0);
}

const piecesIn = (fen: string) => (fen.split(' ')[0]!.match(/[a-z]/gi) ?? []).length;

/** A square's place on the board, in eighths from the top left; undefined for no square. */
function placeOf(square: string, orientation: 'white' | 'black'): { col: number; row: number } | undefined {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  if (!(file >= 0 && file < 8 && rank >= 0 && rank < 8)) return undefined;
  return { col: orientation === 'white' ? file : 7 - file, row: orientation === 'white' ? 7 - rank : rank };
}

/** Pieces drawn faded over their squares (`BoardProps.ghosts`), above the board and under nothing that takes a press. */
function Ghosts(props: { ghosts: NonNullable<BoardProps['ghosts']>; orientation: 'white' | 'black' }) {
  return (
    <div class="board-ghosts" aria-hidden="true" data-testid="board-ghosts">
      {props.ghosts.map((g) => {
        const at = placeOf(g.square, props.orientation);
        return at && createElement('piece', { key: g.square, class: `${g.role} ${g.color}`, 'data-square': g.square, style: { left: `${at.col * 12.5}%`, top: `${at.row * 12.5}%` } });
      })}
    </div>
  );
}

/** A wrong move's squares: the one moved to red with a cross, the one moved from faintly; fading by themselves (app.css). */
function Miss(props: { uci: string; orientation: 'white' | 'black' }) {
  useEffect(() => sound('wrong'), []);
  const from = placeOf(props.uci.slice(0, 2), props.orientation);
  const to = placeOf(props.uci.slice(2, 4), props.orientation);
  if (!from || !to) return null;
  const at = (p: { col: number; row: number }) => ({ left: `${p.col * 12.5}%`, top: `${p.row * 12.5}%` });
  return (
    <>
      <span class="board-miss from" aria-hidden="true" style={at(from)} />
      <span class="board-miss to" data-testid="board-miss" data-square={props.uci.slice(2, 4)} aria-hidden="true" style={at(to)} />
    </>
  );
}

/** The badge at the square's top right corner, kept on the board at its edge. */
function Badge(props: { square: string; symbol: string; colour: string; word: string; orientation: 'white' | 'black' }) {
  const file = props.square.charCodeAt(0) - 97;
  const rank = Number(props.square[1]) - 1;
  if (!(file >= 0 && file < 8 && rank >= 0 && rank < 8)) return null;
  const col = props.orientation === 'white' ? file : 7 - file;
  const row = props.orientation === 'white' ? 7 - rank : rank;
  return (
    <span class="board-badge" data-testid="board-badge" title={props.word} aria-label={props.word} style={{ left: `${Math.min(col + 1, 7.8) * 12.5}%`, top: `${Math.max(row, 0.2) * 12.5}%`, background: props.colour }}>
      {props.symbol}
    </span>
  );
}
