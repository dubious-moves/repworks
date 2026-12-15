// A fake Stockfish for the browser tests (PLAN.md §5.31), served in place of the build's script
// (serveSite's `engine`): it answers the handshake, then for each `go` gives the lines scripted
// for its position (or, with `ask`, those serveSite's `engineLines` gives for it), a shallow depth
// at once (with `before`, the depth before the target too) and the depth asked for (when it is from
// 21 to 30, else 20) after `SLOW` ms, then `bestmove`; a `go … searchmoves` gives the lines
// scripted for the position and those moves (keyed `<key>|<moves>`), else its lines of those moves
// (a search wanting a line for each move waits out its time when one has none);
// `stop` ends a search at once. A search's time (`slowAt`) is keyed by its position, or by
// `<key>|<moves>` for one of some moves only. Every command it receives is requested from the site as
// `__engine/<command>`, so a test reads them from the server's request log. Scores are the side
// to move's, as the engine writes them.

export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';
export const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -';
/** The start with Black to move: the threat at the start. */
export const START_THREAT = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq -';

export const LINES: Record<string, [number, number, string][]> = {
  [START]: [
    [1, 30, 'e2e4 e7e5 g1f3 b8c6'],
    [2, 25, 'd2d4 d7d5 c2c4'],
    [3, -300, 'g2g4 d7d5'],
  ],
  [AFTER_E4]: [
    [1, -30, 'c7c5 g1f3 d7d6'],
    [2, -35, 'e7e5 g1f3'],
    [3, -40, 'e7e6 d2d4'],
  ],
  [START_THREAT]: [[1, 20, 'e7e5 g1f3']],
};

export const SLOW = 400;

/**
 * `slow`: how long a search takes to reach its depth, in ms; `extra`: more positions' lines; `ask`:
 * a position with none scripted asks the site for its lines (serveSite's `engineLines`); `before`:
 * the depth before the one asked for is given too, each line's score shifted by its entry (by
 * MultiPV, 0 when none), as a real engine's scores move between depths; `slowAt`: a position's own
 * search time in place of `slow` (keyed as `extra`).
 */
export function fakeEngine(slow = SLOW, extra: Record<string, [number, number, string][]> = {}, ask = false, before?: Record<number, number>, slowAt: Record<string, number> = {}): string {
  return `
const LINES = ${JSON.stringify({ ...LINES, ...extra })};
const ASK = ${ask};
const BEFORE = ${JSON.stringify(before ?? null)};
const SLOW_AT = ${JSON.stringify(slowAt)};
const linesOf = (f) => {
  if (LINES[f] || !ASK) return;
  const x = new XMLHttpRequest();
  x.open('GET', '/repworks/__lines/' + encodeURIComponent(f), false);
  x.send();
  LINES[f] = JSON.parse(x.responseText);
};
let fen = '';
let now = [];
let timers = [];
let searching = false;
let seq = 0;
const log = (c) => fetch('/repworks/__engine/' + seq++ + '/' + encodeURIComponent(c)).catch(() => {});
const finish = () => {
  timers.forEach(clearTimeout);
  timers = [];
  if (searching) postMessage('bestmove ' + (now[0] ? now[0][2].split(' ')[0] : '(none)'));
  searching = false;
};
const emit = (depth, shift = {}) => {
  for (const [multipv, cp, pv] of now) {
    postMessage('info depth ' + depth + ' seldepth ' + (depth + 3) + ' multipv ' + multipv + ' score cp ' + (cp + (shift[multipv] || 0)) + ' nodes 1000 nps 650000 time 10 pv ' + pv);
  }
};
onmessage = (e) => {
  const c = String(e.data);
  log(c);
  if (c === 'uci') return postMessage('uciok');
  if (c === 'isready') return postMessage('readyok');
  if (c.startsWith('position fen ')) {
    fen = c.slice(13).split(' ').slice(0, 4).join(' ');
    linesOf(fen);
  }
  if (c.startsWith('go')) {
    searching = true;
    const only = (/ searchmoves (.+)$/.exec(c) || [])[1];
    const moves = only ? only.split(' ') : undefined;
    now = !moves ? LINES[fen] || [] : LINES[fen + '|' + only] || (LINES[fen] || []).filter((l) => moves.includes(l[2].split(' ')[0])).map((l, i) => [i + 1, l[1], l[2]]);
    const asked = Number((/depth (\\d+)/.exec(c) || [])[1]);
    const target = asked > 20 && asked <= 30 ? asked : 20;
    const ms = (only ? SLOW_AT[fen + '|' + only] : undefined) ?? SLOW_AT[fen] ?? ${slow};
    timers.push(setTimeout(() => emit(8), 20));
    if (BEFORE) timers.push(setTimeout(() => emit(target - 1, BEFORE), ms / 2));
    timers.push(setTimeout(() => emit(target), ms));
    timers.push(setTimeout(finish, ms + 20));
  }
  if (c === 'stop') finish();
};
`;
}

/** The commands the fake engine received so far, in order. */
export const commands = (requests: readonly string[]): string[] =>
  requests
    .filter((p) => p.startsWith('/repworks/__engine/'))
    .map((p) => p.slice('/repworks/__engine/'.length).split('/'))
    .map(([n, c]) => [Number(n), decodeURIComponent(c!)] as const)
    .sort((a, b) => a[0] - b[0])
    .map(([, c]) => c);
