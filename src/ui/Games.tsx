// The games (PLAN.md §5.54, §5.55): the games kept on this device with their filters and the
// day's game cards; one game on the board with its evaluation graph and its items; and the game
// cards' session (the mistake trainer). mistake-lab's Games and Review tabs, on the site's SRS.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { chessgroundDests } from 'chessops/compat';
import { normalizeMove, type Position } from 'chessops/chess';
import { makeUci, parseSquare } from 'chessops/util';
import type { Key } from '@lichess-org/chessground/types';
import { isNormal, type Role, type SquareName } from 'chessops/types';
import { standardUci } from '../core/chess/uci.ts';
import { analyseFrom, entryKey, goBack, keepHere, mode, open } from '../app/mode.ts';
import { recordEvent } from '../app/state.ts';
import { trainData } from '../app/train.ts';
import { explorerAt, historyReaches, openingNameOf, openings, forgetGames, gameById, gameDeck, gameQueueNow, gameRows, gamesPrefs, practiceHistory, refreshGames, refreshState, setGamesPrefs, startGames, type GameFilters, type GameRow, type Since } from '../app/games.ts';
import type { HistoryEntry } from '../core/games/practice.ts';
import { recid } from '../app/repertoireCheck.ts';
import { badgeOf } from '../core/games/recidivism.ts';
import { canTryAgain, closeLine, continueSession, dropCard, dropLine, endGameSession, enterGameSession, gameSession, gradePlan, hint, hintMove, lineMove, lineStep, lineToAlt, lineToMain, MAX_TRIES, playMove, revealBest, showLine, showPlan, skipCard, tryAgain, type CardRun, type ChecklistScope, type GameSession } from '../app/gameTrainer.ts';
import { modeHash, type Mode } from '../core/app/fsm.ts';
import { lineFen, moveAt, type EngineLine } from '../core/games/engineLine.ts';
import { plansInDeck, setPlanCard } from '../app/plans.ts';
import { cpFor, type GameItem, type MistakeItem } from '../core/games/extract.ts';
import { dropsOf, withoutTimeTrouble } from '../core/games/deck.ts';
import { CLASSIFICATION, goodEnough } from '../core/games/grade.ts';
import { replay } from '../core/games/positions.ts';
import { resultFor, type GameRecord } from '../core/games/record.ts';
import { gameCard } from '../core/progress/cards.ts';
import { positionOf } from '../core/storm/walk.ts';
import { Board } from './Board.tsx';
import { EngineLinePanel } from './EngineLinePanel.tsx';
import { MoveBoard, PracticeBoard, ResumeBanner } from './Practice.tsx';
import { expectedCell, expectedTitle, explorerRows, openingNameAt, reaches } from '../core/games/openings.ts';
import { keyFen } from '../core/chess/positionKey.ts';
import { fenAfterUci, START_FEN, uciToSan } from '../core/storm/walk.ts';
import { beforeOf } from '../core/maia/history.ts';
import { discardSaved, rememberLead, resumePractice, savedPractice } from '../app/practice.ts';
import { useWakeLock } from './wakeLock.ts';
import { commentId, endPreview, preview, stepPreview } from '../app/preview.ts';
import { CommentText, endPreviewOnBoard, PreviewBar, previewBoard } from './CommentText.tsx';
import { NoteButton, NoteText, noteArrows } from './CardNote.tsx';
import { explainArrows, explainArrowsOn, ExplainPanel, type Explainable } from './Explain.tsx';
import { numberedLine } from '../core/explain/prompt.ts';
import { CardRankSelect, RankButtons } from './Rank.tsx';
import { isoDay } from './day.ts';
import { graphLabel, graphY, whiteEdge } from './evalGraph.ts';
import { Back } from './Back.tsx';
import { GradeSoFar } from './GradeSoFar.tsx';
import { loadOpenings, openingBook } from '../app/openings.ts';
import { openingOfLine } from '../core/openings/names.ts';

const sq = (u: string, i: number) => u.slice(i, i + 2) as SquareName;
const KIND_WORD: Record<GameItem['kind'] | 'plan', string> = { mistake: 'Mistake', tactic: 'Tactic', advantage: 'Advantage', plan: 'Plan' };
const SPEEDS = ['bullet', 'blitz', 'rapid', 'classical', 'correspondence'];

export function GamesScreen(props: { id?: string; ply?: number; review?: boolean; checklist?: ChecklistScope }) {
  useEffect(() => startGames(), []);
  // A checklist line's saved mistakes (§5.273) go back to the checklist, its study unfolded.
  const parent: Mode = props.checklist ? { name: 'checklists', ...props.checklist } : props.id || props.review ? { name: 'games' } : { name: 'list' };
  return (
    <div class="games">
      <div class="chapter-head">
        <Back
          parent={parent}
          onBack={() => {
            // Leaving by ← ends the cards' session; another page and back keeps it.
            if (props.review) endGameSession();
            goBack(parent);
          }}
        />
        <div class="titles">
          <span class="study-title">{props.checklist ? 'Checklist mistakes' : props.review ? 'Game cards' : props.id ? 'Game' : 'Games'}</span>
        </div>
      </div>
      {props.review ? <Review {...(props.checklist ? { checklist: props.checklist } : {})} /> : props.id ? <GameView id={props.id} ply={props.ply} /> : <Home />}
    </div>
  );
}

/* ------------------------------------------------------------------ the home: cards, sources, filters, the list */

function passes(row: GameRow, f: GameFilters): boolean {
  const g = row.game;
  if (f.color && g.color !== f.color) return false;
  if (f.speed.length && !f.speed.includes(g.speed)) return false;
  if (f.rated && g.rated !== (f.rated === 'rated')) return false;
  if (f.platform && g.platform !== f.platform) return false;
  return true;
}

function Home() {
  const rows = gameRows.value;
  const prefs = gamesPrefs.value;
  const f = prefs.filters;
  const [limit, setLimit] = useState(50);
  const deck = gameDeck.value;
  const queue = trainData.value ? gameQueueNow() : undefined;
  const inDeck = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of deck) m.set(c.item.gameId, (m.get(c.item.gameId) ?? 0) + 1);
    return m;
  }, [deck]);
  // The practice games merged into the list by date (mistake-lab's review history): colour and
  // speed filters only, every one in the correspondence bucket.
  // The explorer's position (§6, item 4): only the games, and practice games, that reach it.
  const at = explorerAt.value;
  const idx = at ? openings.value : undefined;
  const hist = practiceHistory.value.filter((h) => (!f.color || h.playerColor === f.color) && (!f.speed.length || f.speed.includes('correspondence')) && (!at || historyReaches(h, at.key)));
  const shown: ({ at: number; row: GameRow } | { at: number; h: HistoryEntry })[] = [...(rows ?? []).filter((r) => passes(r, f) && (!at || !idx || reaches(idx, r.game.id, at.key))).map((row) => ({ at: row.game.createdAt, row })), ...hist.map((h) => ({ at: h.ts, h }))].sort((a, b) => b.at - a.at);
  const filter = (patch: Partial<GameFilters>) => setGamesPrefs({ filters: { ...f, ...patch } });
  const [saved, setSaved] = useState(savedPractice);
  return (
    <>
      {saved && (
        <ResumeBanner
          saved={saved}
          onResume={() => (resumePractice(saved), open({ name: 'playOn', fen: saved.game.setup.fen, side: saved.game.setup.color }))}
          onDiscard={() => (discardSaved(), setSaved(undefined))}
        />
      )}
      <section class="card games-cards">
        <div class="card-head">
          <h2>Game cards</h2>
          <div class="actions">
            <a class={`button${queue && queue.due.length + queue.fresh.length ? '' : ' disabled'}`} href="#/games/review" aria-disabled={!queue || !(queue.due.length + queue.fresh.length)}>
              Review
            </a>
          </div>
        </div>
        <p data-testid="games-queue">
          {queue ? (
            <>
              <strong>{queue.due.length}</strong> due · <strong>{queue.fresh.length}</strong> new today{queue.waiting ? ` · ${queue.waiting} more new waiting` : ''} · {deck.length} in all
            </>
          ) : (
            'Reading…'
          )}
        </p>
        <RecidSummary />
        {plansInDeck.value.needContent > 0 && (
          <p class="muted">
            {plansInDeck.value.needContent} plan card{plansInDeck.value.needContent === 1 ? '' : 's'} need content: no comment at {plansInDeck.value.needContent === 1 ? 'its position' : 'their positions'} any more.
          </p>
        )}
        <p>
          <a href="#/repertoire-check">Repertoire check</a> <span class="muted">· deviations, gaps and weak spots from these games</span>
        </p>
      </section>
      <Sources />
      <GamesExplorer />
      <section class="card">
        <div class="card-head">
          <h2>Games</h2>
          <span class="muted" data-testid="games-count">
            {rows ? `${shown.length - hist.length} of ${rows.length}${hist.length ? ` · ${hist.length} practice` : ''}${at ? ' reaching the explorer’s position' : ''}` : 'Reading…'}
          </span>
        </div>
        <div class="games-filters">
          <select aria-label="Colour" value={f.color} onChange={(e) => filter({ color: (e.target as HTMLSelectElement).value as GameFilters['color'] })}>
            <option value="">Both colours</option>
            <option value="white">White</option>
            <option value="black">Black</option>
          </select>
          <select aria-label="Rated" value={f.rated} onChange={(e) => filter({ rated: (e.target as HTMLSelectElement).value as GameFilters['rated'] })}>
            <option value="">Rated and casual</option>
            <option value="rated">Rated</option>
            <option value="casual">Casual</option>
          </select>
          <select aria-label="Platform" value={f.platform} onChange={(e) => filter({ platform: (e.target as HTMLSelectElement).value as GameFilters['platform'] })}>
            <option value="">Lichess and chess.com</option>
            <option value="lichess">Lichess</option>
            <option value="chesscom">chess.com</option>
          </select>
          {SPEEDS.map((sp) => (
            <label key={sp} class="chip">
              <input type="checkbox" checked={f.speed.includes(sp)} onChange={(e) => filter({ speed: (e.target as HTMLInputElement).checked ? [...f.speed, sp] : f.speed.filter((x) => x !== sp) })} /> {sp}
            </label>
          ))}
          <label class="chip" title="Leave out the mistakes made with under 45 s left and under 10 s spent: in the counts and in the game cards">
            <input type="checkbox" checked={f.hideTimeTrouble} onChange={(e) => filter({ hideTimeTrouble: (e.target as HTMLInputElement).checked })} /> Hide time trouble ⏱
          </label>
        </div>
        {rows && rows.length === 0 && <p class="muted">No games on this device yet: set up a source above, then Refresh.</p>}
        <ul class="games-list">
          {shown.slice(0, limit).map((x) => ('row' in x ? <GameRowView key={x.row.game.id} row={x.row} cards={inDeck.get(x.row.game.id) ?? 0} /> : <HistoryRow key={x.h.id} h={x.h} />))}
        </ul>
        {shown.length > limit && (
          <button type="button" class="secondary" onClick={() => setLimit(limit + 50)}>
            Show more
          </button>
        )}
      </section>
    </>
  );
}

/** mistake-lab's transfer line: real games' encounters of drilled positions, practice's dimmed. */
function RecidSummary() {
  const s = recid.value?.summary;
  if (!s || s.fixed + s.relapsed + s.inappFixed + s.inappRelapsed === 0) return null;
  const total = s.fixed + s.relapsed;
  return (
    <p class="muted" data-testid="recid-summary" title="Drilled positions met again in later games: no new mistake there (fixed), or one (relapsed)">
      ↻ Transfer:{' '}
      {total ? (
        <>
          <span class="recid-good">{s.fixed} fixed</span> · <span class="recid-bad">{s.relapsed} relapsed</span> ({Math.round((100 * s.fixed) / total)}%)
        </>
      ) : (
        'no game encounters yet'
      )}
      {s.inappFixed + s.inappRelapsed ? <span class="recid-dim"> · in practice {s.inappFixed}✓ {s.inappRelapsed}✗</span> : null}
    </p>
  );
}

/** A card's encounters (`recidBadgeHtml`): "↻ 2✓ 1✗!", practice's dimmed. */
function RecidBadge(props: { pid: string }) {
  const encs = recid.value?.byPid.get(props.pid);
  if (!encs?.length) return null;
  const b = badgeOf(encs);
  return (
    <span class="recid-badge" data-testid="recid-badge" title={`Met again after drilling: in games ${b.fixed} fixed, ${b.relapsed} relapsed${b.sameMove ? ' (the same move again!)' : ''}${b.inappFixed + b.inappRelapsed ? `; in practice ${b.inappFixed} fixed, ${b.inappRelapsed} relapsed` : ''}`}>
      {' '}
      · ↻ {b.fixed ? <span class="recid-good">{b.fixed}✓</span> : null} {b.relapsed ? <span class="recid-bad">{`${b.relapsed}✗${b.sameMove ? '!' : ''}`}</span> : null}
      {b.inappFixed + b.inappRelapsed ? <span class="recid-dim"> app {b.inappFixed}✓{b.inappRelapsed}✗</span> : null}
    </span>
  );
}

const RESULT_WORD = { win: 'Won', loss: 'Lost', draw: 'Drawn' } as const;
const opponentOf = (g: GameRecord) => (g.color === 'white' ? g.black : g.white);

function GameRowView(props: { row: GameRow; cards: number }) {
  const g = props.row.game;
  const opp = opponentOf(g);
  const counts = { mistake: 0, tactic: 0, advantage: 0 };
  for (const it of withoutTimeTrouble(props.row.items, gamesPrefs.value.filters.hideTimeTrouble)) counts[it.kind]++;
  const result = resultFor(g);
  return (
    <li class={`games-row result-${result}`}>
      <a href={`#/games/${g.id}`} data-testid="game-row">
        <span class="games-date">{isoDay(g.createdAt)}</span>
        <span class={`games-side side-${g.color}`} title={g.color === 'white' ? 'You played White' : 'You played Black'} />
        <span class="games-opp">
          {opp.name}
          {opp.rating ? ` (${opp.rating})` : ''}
        </span>
        <span class="games-result">{RESULT_WORD[result]}</span>
        <span class="muted games-speed">{g.speed}</span>
        <span class="muted games-opening">{g.opening ?? ''}</span>
        <span class="games-items" title={`${counts.mistake} mistakes, ${counts.tactic} tactics, ${counts.advantage} advantages; ${props.cards} in the deck`}>
          {g.evals ? [counts.mistake ? `${counts.mistake}✗` : '', counts.tactic ? `${counts.tactic}⚡` : '', counts.advantage ? `${counts.advantage}♛` : ''].filter(Boolean).join(' ') || '—' : <span class="muted">not analysed</span>}
        </span>
      </a>
    </li>
  );
}

const OUTCOME_WORD: Record<string, string> = { win: 'Won', loss: 'Lost', draw: 'Drawn', stopped: 'Stopped', ended: 'Ended' };
const SOURCE_WORD: Record<string, string> = { practice: 'Practice', advantage: 'Advantage drill', todo: 'Checklist', checklist: 'Checklist', cont: 'Played on', 'tactic-cont': 'Played on' };

function HistoryRow(props: { h: HistoryEntry }) {
  const h = props.h;
  return (
    <li class={`games-row history-row result-${h.outcome}`}>
      <a href={`#/games/history/${h.id}`} data-testid="history-row">
        <span class="games-date">{isoDay(h.ts)}</span>
        <span class={`games-side side-${h.playerColor}`} title={h.playerColor === 'white' ? 'You played White' : 'You played Black'} />
        <span class="games-opp">{SOURCE_WORD[h.source] ?? 'Practice'}</span>
        <span class="games-result">{OUTCOME_WORD[h.outcome] ?? h.outcome}</span>
        <span class="muted games-speed">{h.userMoveCount} moves</span>
        <span class="muted games-opening">{h.openingName}</span>
        <span class="games-items">{h.accuracy !== null ? `${h.accuracy}%` : '—'}</span>
      </a>
    </li>
  );
}

function Sources() {
  const prefs = gamesPrefs.value;
  const st = refreshState.value;
  const [open_, setOpen] = useState(!prefs.gist && !prefs.lichess && !prefs.chesscom);
  const input = (key: 'gist' | 'lichess' | 'chesscom', label: string, hint_: string) => (
    <label>
      {label}
      <input type="text" value={prefs[key]} placeholder={hint_} autocomplete="off" spellcheck={false} onChange={(e) => setGamesPrefs({ [key]: (e.target as HTMLInputElement).value.trim() } as Partial<typeof prefs>)} />
    </label>
  );
  return (
    <section class="card games-sources">
      <div class="card-head">
        <h2>Sources</h2>
        <div class="actions">
          <button type="button" class="secondary" onClick={() => setOpen(!open_)} aria-expanded={open_}>
            {open_ ? 'Hide' : 'Set up'}
          </button>
          <button type="button" disabled={st.running} onClick={() => void refreshGames()}>
            {st.running ? 'Reading…' : 'Refresh'}
          </button>
        </div>
      </div>
      {open_ && (
        <div class="games-setup">
          {input('gist', 'mistake-lab’s gist', 'its ID or address')}
          {input('lichess', 'Lichess name', 'your Lichess username')}
          {input('chesscom', 'chess.com name', 'your chess.com username')}
          <label>
            Games from
            <select value={prefs.since} onChange={(e) => setGamesPrefs({ since: (e.target as HTMLSelectElement).value as Since })}>
              <option value="all">all time</option>
              <option value="3">the last 3 months</option>
              <option value="6">the last 6 months</option>
              <option value="12">the last year</option>
              <option value="24">the last 2 years</option>
            </select>
          </label>
          <label class="check">
            <input type="checkbox" checked={prefs.recidAuto} onChange={(e) => setGamesPrefs({ recidAuto: (e.target as HTMLInputElement).checked })} /> Reschedule a card when its position is missed again in a later game
          </label>
          <label>
            New game cards a day
            <input type="number" min={0} max={200} value={prefs.newPerDay} onChange={(e) => setGamesPrefs({ newPerDay: Math.max(0, Math.min(200, Number((e.target as HTMLInputElement).value) || 0)) })} />
          </label>
          <p class="muted">
            The analyzer’s games converted into the data repo (<code>games/</code>, by <code>scripts/games-to-data.mjs</code>) come in with every sync, with nothing to set up. The gist is read only, as mistake-lab reads it: the analyzer keeps writing its games there. Lichess’s own games come in too (with its analysis where you asked Lichess for one); chess.com’s only through the analyzer if chess.com doesn’t answer this page.{' '}
            <button type="button" class="link" onClick={() => void forgetGames()}>
              Forget the games on this device
            </button> ·{' '}
            <a href="#/migrate">Move mistake-lab’s progress here</a>
          </p>
        </div>
      )}
      {st.lines.length > 0 && (
        <ul class="games-status" role="status" data-testid="games-status">
          {st.lines.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ one game */

function EvalGraph(props: { game: GameRecord; ply: number; items: readonly GameItem[]; onPly(p: number): void }) {
  const evals = props.game.evals ?? [];
  if (!evals.length) return null;
  const w = 600;
  const h = 120;
  const n = evals.length;
  const color = props.game.color;
  const x = (i: number) => (n <= 1 ? 0 : (i / n) * w);
  const pts = evals.map((e, i) => `${x(i + 1).toFixed(1)},${graphY(cpFor(e, color), h).toFixed(1)}`);
  const path = `M0,${(h / 2).toFixed(1)} L${pts.join(' L')}`;
  const edge = whiteEdge(color, h);
  return (
    <svg
      class="eval-graph"
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={graphLabel(color)}
      data-color={color}
      onClick={(e) => {
        const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
        props.onPly(Math.max(0, Math.min(n, Math.round(((e.clientX - r.left) / r.width) * n))));
      }}
    >
      <path d={`${path} L${x(n)},${edge} L0,${edge} Z`} class="eval-area" />
      <line x1="0" x2={w} y1={h / 2} y2={h / 2} class="eval-mid" />
      <path d={path} class="eval-line" fill="none" />
      {props.items.map((it) => (
        <line key={it.pid} x1={x(it.ply)} x2={x(it.ply)} y1="0" y2={h} class={`eval-item item-${it.kind}`} />
      ))}
      <line x1={x(props.ply)} x2={x(props.ply)} y1="0" y2={h} class="eval-cursor" />
    </svg>
  );
}

function GameView(props: { id: string; ply?: number }) {
  const row = gameById.value.get(props.id);
  const played = useMemo(() => (row ? replay(row.game) : undefined), [row]);
  const [ply, setPlyState] = useState(props.ply ?? 0);
  const total = played?.plies.length ?? 0;
  const setPly = (p: number) => setPlyState(Math.max(0, Math.min(total, p)));
  // The ply shown is the address's (replaced), so coming back to this entry finds it.
  useEffect(() => {
    const m = mode.peek();
    if (m.name === 'games' && m.id === props.id && (m.ply ?? 0) !== ply) keepHere({ name: 'games', id: props.id, ply });
  }, [ply]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.tagName === 'INPUT') return;
      if (e.key === 'ArrowLeft') setPly(ply - 1);
      else if (e.key === 'ArrowRight') setPly(ply + 1);
      else if (e.key === 'Home') setPly(0);
      else if (e.key === 'End') setPly(total);
      else return;
      e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [ply, total]);
  if (!gameRows.value) return <p class="muted">Reading the games…</p>;
  if (!row || !played) return <p class="warn">This game isn’t on this device.</p>;
  const g = row.game;
  const fen = ply === 0 ? (played.plies[0]?.fenBefore ?? played.finalFen) : ply < total ? played.plies[ply]!.fenBefore : played.finalFen;
  const last = ply > 0 ? played.plies[ply - 1]!.uci : undefined;
  const pos = positionOf(fen);
  const data = trainData.value;
  const itemAt = new Map(row.items.map((it) => [it.ply, it]));
  const opp = opponentOf(g);
  return (
    <div class="train-grid game-view" data-ply={ply}>
      <div class="train-board">
        <Board fen={fen} orientation={g.color} turn={pos?.turn ?? 'white'} dests={new Map()} lastMove={last ? [sq(last, 0) as Key, sq(last, 2) as Key] : undefined} check={!!pos?.isCheck()} shapes={[]} drawMode={false} brush="green" onMove={() => undefined} />
        <div class="actions move-buttons">
          <button type="button" class="secondary" aria-label="Start" onClick={() => setPly(0)}>
            ⏮
          </button>
          <button type="button" class="secondary" aria-label="Back" onClick={() => setPly(ply - 1)}>
            ◀
          </button>
          <button type="button" class="secondary" aria-label="Forward" onClick={() => setPly(ply + 1)}>
            ▶
          </button>
          <button type="button" class="secondary" aria-label="End" onClick={() => setPly(total)}>
            ⏭
          </button>
        </div>
      </div>
      <div class="train-panel">
        <p>
          <strong>
            {g.white.name}
            {g.white.rating ? ` (${g.white.rating})` : ''} – {g.black.name}
            {g.black.rating ? ` (${g.black.rating})` : ''}
          </strong>{' '}
          <span class="muted">
            · {RESULT_WORD[resultFor(g)]} · {g.speed} · {isoDay(g.createdAt)} · against {opp.name}
          </span>
        </p>
        <GameOpening game={g} />
        <EvalGraph game={g} ply={ply} items={row.items} onPly={setPly} />
        <div class="game-moves" data-testid="game-moves">
          {played.plies.map((p) => {
            const it = itemAt.get(p.ply);
            return (
              <span key={p.ply} class={`game-move${p.ply === ply ? ' current' : ''}${it ? ` item-${it.kind}` : ''}`}>
                {p.turn === 'white' ? <span class="muted">{Math.ceil(p.ply / 2)}. </span> : null}
                <button type="button" class="link" onClick={() => setPly(p.ply)}>
                  {p.san}
                </button>{' '}
              </span>
            );
          })}
        </div>
        <ul class="game-items">
          {row.items.map((it) => {
            const card = gameCard(it.pid);
            const dropped = data ? dropsOf(data.eventsOf(card)).dropped : false;
            return (
              <li key={it.pid} class={`item-${it.kind}${dropped ? ' dropped' : ''}`} data-testid="game-item">
                <button type="button" class="link" onClick={() => setPly(it.ply - 1)}>
                  {KIND_WORD[it.kind]} at move {Math.ceil(it.ply / 2)}
                  {it.kind === 'mistake' ? ` (${it.san}, −${it.wpDrop}%)` : it.kind === 'advantage' ? ` (+${(it.peakCp / 100).toFixed(1)})` : ''}
                </button>
                {it.kind === 'mistake' && it.timeTrouble && (
                  <span class="muted" title="Time trouble: under 45 s left and under 10 s spent">
                    {' '}
                    ⏱
                  </span>
                )}{' '}
                <button type="button" class="link" onClick={() => void recordEvent({ t: new Date().toISOString(), k: 'drop', card, on: !dropped })}>
                  {dropped ? 'Put back' : 'Drop'}
                </button>
                {!dropped && (
                  <>
                    {' '}
                    <CardRankSelect card={card} />
                  </>
                )}
                {it.kind === 'mistake' && !dropped && (
                  <>
                    {' '}
                    <button type="button" class="link" onClick={() => analyseFrom({ fen: it.fenBefore, seq: it.pid, side: g.color })}>
                      Make a sequence
                    </button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
        <div class="actions">
          <button
            type="button"
            onClick={() => {
              // The game's own moves before this position, which the 23M Maia reads (§5.190).
              rememberLead(fen, played.plies.slice(0, ply).map((p) => p.fenBefore));
              open({ name: 'playOn', fen, side: g.color });
            }}
          >
            Practise from here
          </button>
          <button
            type="button"
            class="secondary"
            title="The analysis board at this move, the game's moves on it; ← comes back here"
            onClick={() => {
              const start = played.plies[0]?.fenBefore;
              const sans = played.plies.map((p) => p.san);
              analyseFrom(start && sans.length <= 300 ? { fen: start, ...(sans.length ? { line: sans, show: ply } : {}), side: g.color } : { fen, side: g.color });
            }}
          >
            Analyse this position
          </button>
          {g.platform === 'lichess' && !g.id.startsWith('_') && (
            <a class="button secondary" href={`https://lichess.org/${g.id}${ply ? `#${ply}` : ''}`} target="_blank" rel="noopener">
              On Lichess
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ the game cards' session */

function PlayBoard(props: { run: CardRun; asking: boolean; arrows: { orig: string; dest?: string; brush: string }[]; atStart?: boolean; burst?: string | undefined }) {
  const r = props.run;
  // A line of the card's note (§5.91) on the board, then the engine's line: the board is the line's
  // (a move on it goes along the line or branches it). `atStart`: the card's position, for the
  // note's arrows.
  const shown = previewBoard('games');
  const line = shown || props.atStart ? undefined : r.line;
  const fen = shown?.fen ?? (props.atStart ? r.fen : (r.pendingFen ?? (line ? lineFen(line) : r.board)));
  const pos = useMemo(() => positionOf(fen)!, [fen]);
  const [promotion, setPromotion] = useState<{ orig: Key; dest: Key } | undefined>(undefined);
  const movable = !shown && !props.atStart && (props.asking || (!!line && !r.lineBusy));
  const dests = movable ? (chessgroundDests(pos) as Map<Key, Key[]>) : new Map<Key, Key[]>();
  const lastUci = shown || props.atStart || r.pendingFen ? undefined : line ? moveAt(line, line.currentIdx)?.uci : r.lastUci;
  const last = shown ? shown.lastMove : lastUci ? ([sq(lastUci, 0), sq(lastUci, 2)] as [Key, Key]) : undefined;
  const send = (uci: string) => (line ? lineMove(uci) : playMove(uci));
  const onMove = (orig: Key, dest: Key) => {
    const piece = pos.board.get(parseSquare(orig)!);
    if (piece?.role === 'pawn' && (dest[1] === '8' || dest[1] === '1')) return setPromotion({ orig, dest });
    // Standard UCI (castling as e1g1), as the analyzer's lines and Stockfish write it.
    const move = normalizeMove(pos, { from: parseSquare(orig)!, to: parseSquare(dest)! });
    send(isNormal(move) ? standardUci(pos, move) : makeUci(move));
  };
  return (
    <div class="train-board" onPointerDown={shown ? endPreviewOnBoard : undefined}>
      <Board
        fen={fen}
        orientation={r.card.item.color}
        turn={pos.turn}
        dests={dests}
        lastMove={last}
        check={pos.isCheck()}
        shapes={[]}
        autoShapes={line || shown ? [] : props.arrows}
        drawMode={false}
        brush="green"
        onMove={onMove}
        {...(props.burst && lastUci && !line && !shown && !props.atStart
          ? {
              badge: { square: lastUci.slice(2, 4), symbol: CLASSIFICATION.best.symbol, colour: CLASSIFICATION.best.colour, word: CLASSIFICATION.best.word },
              celebrate: { square: lastUci.slice(2, 4), key: props.burst },
            }
          : {})}
        promotion={
          promotion && {
            dest: promotion.dest,
            onPick: (role) => {
              setPromotion(undefined);
              if (role) send(makeUci({ from: parseSquare(promotion.orig)!, to: parseSquare(promotion.dest)!, promotion: role }));
            },
          }
        }
      />
      <PreviewBar owner="games" side={r.card.item.color} />
    </div>
  );
}

const GRADE_WORD = { 1: 'Again', 2: 'Hard', 3: 'Good', 4: 'Easy' } as const;

function Review(props: { checklist?: ChecklistScope }) {
  const s = gameSession.value;
  // Opened straight after a start (a reload, the home's Today card), the cards are dealt once the
  // games and the log are read: before that the deck is empty. A checklist line's saved cards are in the log alone.
  const loaded = (props.checklist !== undefined || gameRows.value !== undefined) && !!trainData.value;
  useEffect(() => {
    // Left for another page and come back to by ←, the session goes on; ← here ends it.
    if (loaded) enterGameSession(entryKey(), props.checklist);
  }, [loaded]);
  useWakeLock(!!s && s.phase !== 'done');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const st = gameSession.value;
      if (!st || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement | null)?.tagName ?? '') || document.querySelector('dialog[open]')) return;
      // A line of the card's note on the board takes ← → and Escape first (§5.91).
      if (preview.peek()?.owner === 'games' && (e.key === 'Escape' || e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        return e.key === 'Escape' ? endPreview() : stepPreview(e.key === 'ArrowLeft' ? -1 : 1);
      }
      if (st.run?.line && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) lineStep(e.key === 'ArrowLeft' ? -1 : 1);
      else if (e.key === 'h') hint();
      else if (e.key === 't') tryAgain();
      else if (e.key === 'n' && st.phase !== 'asking' && st.phase !== 'judging' && st.phase !== 'reply') continueSession();
      else return;
      e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  if (!s || !loaded) return <p class="muted">Dealing…</p>;
  if (s.phase === 'done') return <Done s={s} />;
  const r = s.run!;
  return <Card key={r.card.card} s={s} r={r} />;
}

function Done(props: { s: GameSession }) {
  const counts = { 1: 0, 2: 0, 3: 0, 4: 0 };
  for (const g of props.s.results.values()) counts[g]++;
  return (
    <section class="card" data-testid="games-done">
      <h2>{props.s.cards.length ? 'Done for now' : 'Nothing to review'}</h2>
      <p>
        {props.s.results.size} card{props.s.results.size === 1 ? '' : 's'} answered
        {props.s.results.size ? `: ${counts[4]} easy, ${counts[3]} good, ${counts[2]} hard, ${counts[1]} again` : ''}.
      </p>
      {props.s.message && <p class="muted">{props.s.message}</p>}
      {props.s.checklist ? (
        <a class="button" data-testid="back-to-checklist" href={modeHash({ name: 'checklists', ...props.s.checklist })}>
          Back to the checklist
        </a>
      ) : (
        <a class="button" href="#/games">
          Back to the games
        </a>
      )}
    </section>
  );
}

/** A plan comment's positions for its lines (the commented move's, and the one before it); the card's own when unknown. */
function commentPositions(ctx: { after: string; before?: string } | undefined, fen: string): { after: Position; before: Position | undefined } | undefined {
  const after = positionOf(ctx?.after ?? fen);
  return after ? { after, before: ctx?.before ? positionOf(ctx.before) : undefined } : undefined;
}

function Card(props: { s: GameSession; r: CardRun }) {
  const { s, r } = props;
  const item = r.card.item;
  const game = gameById.value.get(item.gameId)?.game;
  // The note's arrows on the card's position (§5.91), shown on request once it is answered.
  const [noteBoard, setNoteBoard] = useState(false);
  // A line of the note previewed ends with the card.
  useEffect(() => endPreview, []);
  if (item.kind === 'plan') {
    const n = item.note;
    return (
      <div class="train-grid game-card plan-card" data-phase={s.phase} data-card={r.card.card} data-kind="plan">
        <PlayBoard run={r} asking={false} arrows={r.revealed ? n.shapes.map((x) => ({ orig: x.orig, ...(x.dest ? { dest: x.dest } : {}), brush: x.brush })) : []} />
        <div class="train-panel">
          <p class="train-counters">
            {s.index + 1} of {s.cards.length} · Plan
          </p>
          <p class="train-line">
            <strong>Recall the plan</strong>
          </p>
          {r.revealed ? (
            <div class="plan-notes" data-testid="plan-notes">
              {n.comments.map((c, i) => (
                <p key={i}>
                  <CommentText text={c} owner="games" id={commentId(`${r.card.card}#${i}`, c)} positions={() => commentPositions(n.contexts[i], n.fen)} />
                </p>
              ))}
            </div>
          ) : (
            <div class="actions">
              <button type="button" onClick={showPlan}>
                Show plan
              </button>
            </div>
          )}
          {r.revealed && (
            <div class="actions grade-row" role="group" aria-label="Grade">
              {([1, 2, 3, 4] as const).map((g) => (
                <button key={g} type="button" class={g === 1 ? 'secondary' : ''} onClick={() => gradePlan(g)}>
                  {GRADE_WORD[g]}
                </button>
              ))}
            </div>
          )}
          <RankButtons card={r.card.card} />
          <div class="actions train-actions">
            {!r.revealed && (
              <button type="button" class="secondary" onClick={skipCard}>
                Skip
              </button>
            )}
            <a class="button secondary" href={`#/study/${n.places[0]!.sid}/${n.places[0]!.cid}${n.places[0]!.path.length ? `?at=${n.places[0]!.path.map(encodeURIComponent).join(',')}` : ''}`}>
              Open the chapter
            </a>
            <button type="button" class="secondary" title="The analysis board at this position" onClick={() => analyseFrom({ fen: r.board, side: item.color })}>
              Analyse
            </button>
            <button type="button" class="secondary" title="Remove this plan card (the chapter’s move menu enrols it again)" onClick={() => (setPlanCard(item.key, item.color, false), continueSession())}>
              Remove the card
            </button>
          </div>
        </div>
      </div>
    );
  }
  if (item.kind === 'advantage')
    return (
      <div class="game-card advantage-card" data-phase={s.phase} data-card={r.card.card} data-kind="advantage">
        <p class="train-counters">
          {s.index + 1} of {s.cards.length} · Advantage{game ? ` · ${game.speed} against ${opponentOf(game).name}` : ''} · you were +{(item.peakCp / 100).toFixed(1)} at move {Math.ceil(item.ply / 2)}
        </p>
        <PracticeBoard onNext={continueSession} />
        <RankButtons card={r.card.card} />
        <div class="actions train-actions">
          {s.phase !== 'right' && !s.results.has(r.card.card) && (
            <button type="button" class="secondary" onClick={skipCard}>
              Skip
            </button>
          )}
          {game && (
            <a class="button secondary" href={`#/games/${game.id}?ply=${item.ply - 1}`}>
              View the game
            </a>
          )}
          <button type="button" class="secondary" onClick={dropCard} title="Take this item out of the deck">
            Drop
          </button>
        </div>
      </div>
    );
  const asking = s.phase === 'asking';
  const hm = hintMove(r);
  const arrows: { orig: string; dest?: string; brush: string }[] = [];
  if (r.hint === 1 && hm) arrows.push({ orig: hm.slice(0, 2), brush: 'blue' });
  if ((r.hint === 2 || r.revealed) && hm) arrows.push({ orig: hm.slice(0, 2), dest: hm.slice(2, 4), brush: r.revealed ? 'green' : 'blue' });
  const j = r.judged;
  const cls = j ? CLASSIFICATION[j.classification] : undefined;
  const graded = s.results.get(r.card.card);
  const answered = s.phase === 'right' || r.revealed || s.phase === 'unjudged';
  const arrowsOfNote = answered ? noteArrows(r.card.card) : [];
  // Explain's arrows (§5.342) are on the card's position too, and come before the note's.
  const explained = explainArrowsOn();
  const atStart = explained || (noteBoard && arrowsOfNote.length > 0);
  // The best move found: said so, and celebrated on the board (a new burst for each try).
  const top = s.phase === 'right' && item.kind === 'mistake' && (j?.exactBest || j?.classification === 'best');
  const burst = top ? `${r.card.card}|${r.tries}` : undefined;
  const again = canTryAgain(s);
  const prompt = item.kind === 'tactic' ? 'Find the tactic' : item.kind === 'mistake' ? (item.san ? `Find a better move than ${item.san}` : 'Find the best move') : '';
  return (
    <div class="train-grid game-card" data-phase={s.phase} data-card={r.card.card} data-kind={item.kind} data-step={r.tactic?.played.length ?? (r.lastUci ? 1 : 0)}>
      <PlayBoard run={r} asking={asking} arrows={explained ? explainArrows(positionOf(r.fen)) : atStart ? arrowsOfNote : arrows} atStart={atStart} burst={burst} />
      <div class="train-panel">
        <p class="train-counters">
          {s.index + 1} of {s.cards.length} · {KIND_WORD[item.kind]}
          {game ? ` · ${game.speed} against ${opponentOf(game).name}` : ` · ${openingNameOf(item.fenBefore) || (item.gameId.startsWith('_storm_') ? 'from the storm' : 'from practice')}`}
          {item.kind === 'mistake' && item.timeTrouble && <span title="Time trouble: under 45 s left and under 10 s spent"> · ⏱ time trouble</span>}
          <RecidBadge pid={item.pid} />
        </p>
        <p class="train-line">
          <strong>{prompt}</strong> <span class="muted">· move {Math.ceil(item.ply / 2)}</span>
        </p>
        <p class={`feedback train-feedback${top ? ' game-best-found' : ''}`} role="status" data-testid="game-feedback" style={cls ? { color: cls.colour } : undefined}>
          {top ? (
            <span class="best-found" key={burst}>
              <span class="storm-star" aria-hidden="true">
                ★
              </span>{' '}
              Best move!
            </span>
          ) : s.phase === 'judging'
            ? r.checking
              ? 'Checking deeper…'
              : 'Stockfish is judging…'
            : s.phase === 'reply'
              ? 'The opponent answers…'
              : s.phase === 'unjudged'
                ? 'Stockfish couldn’t judge the move: nothing is graded.'
                : s.phase === 'right'
                  ? item.kind === 'tactic'
                    ? 'Solved'
                    : `${cls?.word ?? 'Good'}${j && !j.exactBest ? ` · −${j.wpDrop}%` : ''}`
                  : s.phase === 'wrong'
                    ? item.kind === 'tactic'
                      ? 'Not this one'
                      : `${cls?.word ?? 'Not this one'}${j ? ` · −${j.wpDrop}%` : ''}${r.tries < MAX_TRIES || r.found ? '' : ' · three tries'}`
                    : asking
                      ? s.message && item.kind === 'tactic' && r.tactic?.solved.length
                        ? s.message
                        : 'Your move'
                      : ''}
        </p>
        {s.phase === 'judging' && r.checking && <GradeSoFar trail={r.trail} />}
        {(r.revealed || s.phase === 'right' || (s.phase === 'wrong' && r.found)) && r.bestSan && item.kind === 'mistake' && (
          <p class="muted" data-testid="game-best">
            Best: {r.bestSan}
            {r.bestLine && r.bestLine.length > 1 ? ` (${r.bestLine.join(' ')})` : ''}
            {item.san ? ` · played ${item.gameId.startsWith('_storm_') ? 'in the storm' : 'in the game'}: ${item.san}` : ''}
            {r.checked ? ` · checked at depth ${r.checked.depth}` : ''}
          </p>
        )}
        {(r.revealed || s.phase === 'right' || (s.phase === 'wrong' && r.found)) && item.kind === 'mistake' && item.san && r.checked?.game && goodEnough(r.checked.game.wpDrop, r.checked.game.exactBest) && (
          <p class="muted" data-testid="game-move-fine">
            The deeper search rates {item.san} {r.checked.game.exactBest ? 'as good as the best' : `only ${r.checked.game.wpDrop}% behind the best`}: this card may not be a mistake (Drop takes it out).
          </p>
        )}
        {answered && <NoteText card={r.card.card} fen={r.fen} />}
        {arrowsOfNote.length > 0 && (
          <div class="actions">
            <button type="button" class="secondary" aria-pressed={noteBoard} data-testid="note-arrows" onClick={() => (endPreview(), setNoteBoard(!noteBoard))}>
              {noteBoard ? 'Back to the board' : 'The note’s arrows'}
            </button>
          </div>
        )}
        {item.kind === 'mistake' && (answered || r.found) && <ExplainPanel owner="games" card={r.card.card} asks={mistakeAsks(r, item)} />}
        {r.line && !atStart && <LinePanel line={r.line} busy={!!r.lineBusy} wrong={s.phase === 'wrong'} />}
        {graded && <p class="muted">Recorded: {GRADE_WORD[graded]}</p>}
        <RankButtons card={r.card.card} />
        <div class="actions train-actions">
          {asking && (
            <button type="button" class="secondary" onClick={hint} disabled={r.hint >= 2 || !hm}>
              Hint
            </button>
          )}
          {again && (
            <button type="button" class={s.phase === 'wrong' && !r.found ? '' : 'secondary'} title={r.found ? 'Look at other moves here: the grade recorded stays' : undefined} onClick={tryAgain}>
              Try again
            </button>
          )}
          {s.phase === 'wrong' && !r.revealed && !r.found && (
            <button type="button" class="secondary" onClick={revealBest}>
              Show the move
            </button>
          )}
          {(s.phase === 'right' || r.revealed || s.phase === 'unjudged' || (s.phase === 'wrong' && r.found)) && (
            <button type="button" onClick={continueSession}>
              Next
            </button>
          )}
          {s.phase === 'right' && item.kind === 'mistake' && r.played && !r.line && (
            <button type="button" class="secondary" onClick={showLine}>
              Show the engine’s line
            </button>
          )}
          {s.phase === 'right' && (
            <button type="button" class="secondary" title="Play the game on from here against the database, Maia and Stockfish" onClick={() => open({ name: 'playOn', fen: r.board, side: item.color })}>
              Play on
            </button>
          )}
          {(asking || s.phase === 'wrong') && !graded && (
            <button type="button" class="secondary" onClick={skipCard}>
              Skip
            </button>
          )}
          {game && (
            <a class="button secondary" href={`#/games/${game.id}?ply=${item.ply - 1}`}>
              View the game
            </a>
          )}
          <button type="button" class="secondary" onClick={() => analyseFrom({ fen: r.board, side: item.color })}>
            Analyse
          </button>
          {answered && <NoteButton card={r.card.card} fen={r.fen} color={item.color} />}
          {item.kind === 'mistake' && (
            <button type="button" class="secondary" title="Build the lines that refute it on the analysis board, and drill them as a sequence instead" onClick={() => analyseFrom({ fen: item.fenBefore, seq: item.pid, side: item.color })}>
              Make a sequence
            </button>
          )}
          {item.kind === 'tactic' && (r.tactic?.lines.length ?? 0) > 1 && (
            <button type="button" class="secondary" onClick={dropLine} title="Take this line out of the tactic">
              Drop this line
            </button>
          )}
          <button type="button" class="secondary" onClick={dropCard} title="Take this item out of the deck">
            Drop
          </button>
        </div>
      </div>
    </div>
  );
}

/** What can be explained at a mistake once it is answered: the wrong move tried last, the one of the game, and why the best is best. */
function mistakeAsks(r: CardRun, item: MistakeItem): Explainable[] {
  const pos = positionOf(item.fenBefore);
  if (!pos) return [];
  const tried = r.played && r.judged && !goodEnough(r.judged.wpDrop, r.judged.exactBest) ? uciToSan(pos, r.played.uci) : '';
  const game = item.uci ? uciToSan(pos, item.uci) : '';
  const name = (san: string) => numberedLine(pos, [san]);
  const what = (played: string) => ({ positions: [pos], played, you: true });
  return [
    ...[...new Set([tried, game])].filter(Boolean).map((san) => ({ label: `Explain ${name(san)}`, what: what(san) })),
    ...(r.bestSan ? [{ label: `Why ${name(r.bestSan)}`, what: what(r.bestSan) }] : []),
  ];
}

/** The game card's engine line: Hide the line (none after a wrong move: stepping back is Try again). */
function LinePanel(props: { line: EngineLine; busy: boolean; wrong: boolean }) {
  return (
    <EngineLinePanel line={props.line} busy={props.busy} title="Engine line" hint={`← → to step${props.wrong ? ', back before your move to try again' : ''} · a move on the board branches`} onMain={lineToMain} onAlt={lineToAlt} onStep={lineStep}>
      {!props.wrong && (
        <button type="button" class="secondary" onClick={closeLine}>
          Hide the line
        </button>
      )}
    </EngineLinePanel>
  );
}

/**
 * A game's opening under its head (§5.181): the name its source gave it, else the bundled list's
 * for its moves (a chess.com game without one, a game from a file).
 */
function GameOpening(props: { game: GameRecord }) {
  const g = props.game;
  const given = g.opening && g.opening !== 'Unknown' ? g.opening : undefined;
  const book = openingBook.value;
  useEffect(() => {
    if (!given) loadOpenings();
  }, [given]);
  const name = useMemo(() => given ?? (book ? openingOfLine(book, positionOf(g.initialFen ?? START_FEN), g.moves)?.opening.name : undefined), [given, book, g]);
  return name ? (
    <p class="muted" data-testid="game-opening">
      {name}
    </p>
  ) : null;
}

/**
 * The games' own explorer (§6, item 4; mistake-lab's OPENING EXPLORER): a board whose position
 * filters the games list (transpositions included), each move's games and results there (White's
 * wins first, of the colour chosen in the filters), and the opening name most of them carry.
 */
function GamesExplorer() {
  const at = explorerAt.value;
  const f = gamesPrefs.value.filters;
  const fen = at?.fen ?? START_FEN;
  const moves = at?.moves ?? [];
  // The index is built when the explorer is first opened (every game replayed once).
  const [show, setShow] = useState(!!at);
  const idx = show ? openings.value : undefined;
  const key = keyFen(fen)!.key;
  const rows = idx ? explorerRows(idx, key, f.color || undefined) : [];
  const book = openingBook.value;
  useEffect(() => {
    if (show) loadOpenings();
  }, [show]);
  const go = (list: string[]) => {
    let p = START_FEN;
    for (const u of list) p = fenAfterUci(p, u) ?? p;
    explorerAt.value = list.length ? { fen: p, key: keyFen(p)!.key, moves: list } : undefined;
  };
  const sans: string[] = [];
  let p = START_FEN;
  for (const u of moves) {
    sans.push(uciToSan(positionOf(p)!, u));
    p = fenAfterUci(p, u) ?? p;
  }
  // The name most of the games here carry; where they carry none, the bundled list's for the moves played (§5.181).
  const name = (idx ? openingNameAt(idx, key) : '') || (book && at ? (openingOfLine(book, positionOf(START_FEN), sans)?.opening.name ?? '') : '');
  return (
    <details class="card games-explorer" data-testid="games-explorer" open={show} onToggle={(e) => setShow((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>
        <h2>Explorer</h2> <span class="muted">{at ? `${sans.join(' ')}${name ? ` · ${name}` : ''}` : 'your games by position'}</span>
      </summary>
      {show && (
        <div class="train-grid">
          <MoveBoard fen={fen} orientation={f.color || 'white'} movable lastUci={moves.at(-1)} onMove={(u) => go([...moves, u])} />
          <div class="train-panel">
            <p data-testid="explorer-name">{name || (at ? 'No opening name here' : 'The start')}</p>
            {rows.length ? (
              <table class="explorer-games" data-testid="explorer-rows">
                <thead>
                  <tr>
                    <th>Move</th>
                    <th>Games</th>
                    <th>White · draw · Black</th>
                    <th title="Your score in these games against what your rating and your opponent’s predicted, in points (Elo’s expected score)">± Elo</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.san} onClick={() => go([...moves, r.uci])}>
                      <td>
                        <button type="button" class="link">
                          {r.san}
                        </button>
                      </td>
                      <td>{r.count}</td>
                      <td>
                        <span class="result-bar" title={`${r.whiteWins} · ${r.draws} · ${r.blackWins}`}>
                          <span class="w" style={{ flexGrow: r.whiteWins }} />
                          <span class="d" style={{ flexGrow: r.draws }} />
                          <span class="b" style={{ flexGrow: r.blackWins }} />
                        </span>{' '}
                        <span class="muted">
                          {r.whiteWins} · {r.draws} · {r.blackWins}
                        </span>
                      </td>
                      <td class={`vs-expected${r.expected ? ` ${r.expected.score > r.expected.expected + 0.005 ? 'plus' : r.expected.score < r.expected.expected - 0.005 ? 'minus' : ''}${r.expected.games < 10 ? ' few' : ''}` : ''}`} title={r.expected ? expectedTitle(r.expected) : 'No ratings in these games'}>
                        {r.expected ? expectedCell(r.expected) : '–'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p class="muted">No games in this position.</p>
            )}
            <div class="actions">
              <button type="button" class="secondary" disabled={!moves.length} onClick={() => go(moves.slice(0, -1))}>
                Back
              </button>
              <button type="button" class="secondary" disabled={!moves.length} onClick={() => go([])}>
                Start
              </button>
              {at && (
                <button
                  type="button"
                  class="secondary"
                  onClick={() => {
                    // The moves the explorer is at, from the start: what the 23M Maia reads before the position (§5.190).
                    const line = [START_FEN];
                    for (const u of moves) line.push(fenAfterUci(line[line.length - 1]!, u) ?? line[line.length - 1]!);
                    rememberLead(fen, beforeOf(line));
                    open({ name: 'playOn', fen, side: f.color || positionOf(fen)!.turn });
                  }}
                >
                  Practise from here
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </details>
  );
}
