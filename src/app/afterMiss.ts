// Why a wrong move in training is wrong (PLAN.md §5.322): the reason under the board (AfterMiss.tsx draws it),
// from the miss until our next move is on the board, and what the opponent answers played on the board and
// taken back. What names our move comes only once it stands there; so does what a move just taught is for.
// A wrong move nobody measured is measured by Stockfish on this device while the move is asked again.
import { effect, signal } from '@preact/signals';
import { makeFen } from 'chessops/fen';
import { makeSan, parseSan } from 'chessops/san';
import { isNormal } from 'chessops/types';
import type { Position } from 'chessops/chess';
import { positionKeyOf, type PositionKey } from '../core/chess/positionKey.ts';
import { parseUciMove, standardUci } from '../core/chess/uci.ts';
import { measuredReason, reasonFor, whyFor, type Reason } from '../core/train/reason.ts';
import { sizeOf, winOf, type WhySize } from '../core/train/why.ts';
import { analyseForGrade, endStormEngine } from './stormEngine.ts';
import { session, type SessionView, type TrainData } from './train.ts';
import { offerTwin } from './twinAsk.ts';

export interface MissReason {
  /** The miss it answers (`SessionView.miss.n`); none for a move taught. */
  n?: number;
  key: PositionKey;
  /** The moves on the board where it was asked. */
  ply: number;
  side: 'white' | 'black';
  /** The position asked, and the move played there. */
  position: Position;
  uci: string;
  san: string;
  reason: Reason;
  /** Ours there; none for a move taught. */
  ours?: string;
  /** `now`: our move is asked again; `then`: it is on the board. */
  stage: 'now' | 'then';
  /** Stockfish on this device is measuring it. */
  measuring?: true;
}

export const missReason = signal<MissReason | undefined>(undefined);

/** Our move at the position on the board: the line's, else the study's. */
export function oursHere(s: SessionView): { uci: string; san: string } | undefined {
  const pos = s.position;
  if (!pos) return undefined;
  const san = s.line?.path[s.path.length];
  const move = san === undefined ? undefined : parseSan(pos, san);
  if (move && isNormal(move)) return { uci: standardUci(pos, move), san: makeSan(pos, move) };
  const own = [...(s.data.index.positions.get(positionKeyOf(pos))?.own.keys() ?? [])][0];
  const known = own && parseUciMove(pos, own);
  return known ? { uci: own, san: makeSan(pos, known) } : undefined;
}

/** The files of reasons of the study trained, the line's own chapter first. */
const whyIn = (data: TrainData, sid: string, cid?: string) => {
  const own = data.why.get(`${sid}/${cid}`);
  return [...(own ? [own] : []), ...[...data.why].filter(([k]) => k.startsWith(`${sid}/`) && k !== `${sid}/${cid}`).map(([, f]) => f)];
};
const whyOf = (s: SessionView) => whyIn(s.data, s.line!.sid, s.line!.cid);

/** Why `played` was wrong at `pos`, where ours is `ours` (both SAN), for a list of misses read afterwards; empty when nothing is known. */
export function whyWrong(data: TrainData, of: { sid: string; side: 'white' | 'black' }, pos: Position, played: string, ours: string): string {
  const [wrong, right] = [parseSan(pos, played), parseSan(pos, ours)];
  if (!wrong || !right || !isNormal(wrong) || !isNormal(right)) return '';
  return reasonFor({ index: data.index, ...of, key: positionKeyOf(pos), moveNo: pos.fullmoves, uci: standardUci(pos, wrong), ours: { uci: standardUci(pos, right), san: ours }, why: whyIn(data, of.sid), lessons: data.lessons.get(of.sid) ?? [] }).text;
}

function reasonOfMiss(s: SessionView): MissReason | undefined {
  const pos = s.position;
  const ours = oursHere(s);
  const move = pos && s.miss && parseUciMove(pos, s.miss.uci);
  if (!pos || !ours || !move || !s.line) return undefined;
  const uci = standardUci(pos, move);
  const key = positionKeyOf(pos);
  const reason = reasonFor({ index: s.data.index, sid: s.line.sid, side: s.side, key, moveNo: pos.fullmoves, uci, ours, why: whyOf(s), lessons: s.data.lessons.get(s.line.sid) ?? [] });
  return { n: s.miss!.n, key, ply: s.path.length, side: s.side, position: pos, uci, san: makeSan(pos, move), reason, ours: ours.uci, stage: 'now' };
}

/** What our move at the position on the board is for, once it is shown to be learned. */
function reasonOfTaught(s: SessionView): MissReason | undefined {
  const pos = s.position;
  const ours = oursHere(s);
  if (!pos || !ours || !s.line) return undefined;
  const key = positionKeyOf(pos);
  const text = whyFor(whyOf(s), key, ours.uci);
  return text ? { key, ply: s.path.length, side: s.side, position: pos, uci: ours.uci, san: ours.san, reason: { from: 'written', text: '', then: text, line: [] }, stage: 'then' } : undefined;
}

let lineOn: SessionView['line'];
effect(() => {
  const s = session.value;
  const was = missReason.peek();
  if (!s || !s.line) {
    if (was) missReason.value = undefined;
    return;
  }
  // The line's last move ended the session: what it was for is still said, under the position it made.
  if (s.done) {
    const past = was && lineOn === s.line ? s.path.length - was.ply : 0;
    if (was && (past < 1 || past > 2 || !was.reason.then)) missReason.value = undefined;
    else if (was?.stage === 'now') missReason.value = { ...was, stage: 'then' };
    return;
  }
  // A line from the comments on the board (§5.98): the reason waits, unseen.
  if (s.aside) return;
  if (s.miss && s.miss.n !== was?.n) {
    lineOn = s.line;
    const next = reasonOfMiss(s);
    missReason.value = next;
    if (next && !next.reason.size) measure(next, oursHere(s)!.uci);
    return;
  }
  if (s.phase === 'teach' && s.note?.kind === 'newMove' && !(was && was.ply === s.path.length && lineOn === s.line)) {
    lineOn = s.line;
    missReason.value = reasonOfTaught(s);
    return;
  }
  if (!was) return;
  const past = s.path.length - was.ply;
  // Taken back as a misclick, another line, or walked from its start again; or our next move is on the board.
  if (lineOn !== s.line || past < 0 || past > 2 || (past === 0 && was.stage === 'now' && !s.miss && !s.wrongMove)) missReason.value = undefined;
  else if (was.stage === 'now' && past > 0) {
    missReason.value = was.reason.then ? { ...was, stage: 'then' } : undefined;
    if (past === 1 && was.ours) offerTwin(was, was.ours, s);
  }
});

/** What this device measured, by position and move: a mistake repeated is not searched again. */
const measured = new Map<string, { size: WhySize; line: string[] }>();
let engineUsed = false;

/** How long each of the two positions is searched, ms. */
const LOOK_MS = 1500;
const LOOK_DEPTH = 16;

/** Measures a wrong move against ours on this device, and says it under the board if it is still asked. */
function measure(of: MissReason, ours: string): void {
  const id = `${of.key}|${of.uci}|${ours}`;
  const say = (found: { size: WhySize; line: string[] }) => {
    const now = missReason.peek();
    if (now?.n !== of.n || !now) return;
    const { measuring: _, ...rest } = now;
    missReason.value = { ...rest, reason: measuredReason(now.reason, found, of.position.fullmoves, of.side) };
  };
  const known = measured.get(id);
  if (known) return say(known);
  missReason.value = { ...of, measuring: true };
  engineUsed = true;
  const after = (uci: string) => {
    const pos = of.position.clone();
    pos.play(parseUciMove(pos, uci)!);
    return pos;
  };
  const search = (pos: Position) => (pos.isEnd() ? Promise.resolve(null) : analyseForGrade(makeFen(pos.toSetup()), 1, LOOK_DEPTH, LOOK_MS, undefined, 'ahead'));
  void Promise.all([search(after(of.uci)), search(after(ours))]).then(([wrong, right]) => {
    const [a, b] = [wrong?.lines[0], right?.lines[0]];
    if (!a || !b) {
      const now = missReason.peek();
      if (now?.n === of.n && now) {
        const { measuring: _, ...rest } = now;
        missReason.value = rest;
      }
      return;
    }
    const lost = (winOf(b.score) - winOf(a.score)) * (of.side === 'white' ? 1 : -1);
    const there = after(of.uci);
    const reply = a.pv[0] ? parseUciMove(there, a.pv[0]) : undefined;
    const found = { size: sizeOf(lost), line: reply ? [makeSan(there, reply)] : [] };
    measured.set(id, found);
    say(found);
  });
}
/** The training screen left: the engine it started, if it did, ended. */
export function endMissEngine(): void {
  if (engineUsed) endStormEngine();
  engineUsed = false;
}
