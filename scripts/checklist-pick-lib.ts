// A line added to a study's checklist by hand, from a cloud session (PLAN.md §5.278): the `pick`
// event of §5.142, written as the app writes it, by the device named `cloud` (the storm gather's,
// §5.155). Everything here is read and written with core's own code: the study's moves by
// `studyMovesOf` and `studyHasLine` (the app's refusal), the picks by the replay and `picksOf`
// (the checklist's reader), the event by `formatEvent`, numbered after the device's last `n`, in
// its UTC day's progress file.
import { Chess } from 'chessops/chess';
import { makeSanAndPlay, parseSan } from 'chessops/san';
import { isNormal, type Color } from 'chessops/types';
import { parseUciMove, standardUci } from '../src/core/chess/uci.ts';
import { classifyPath, progressDayPath, utcDay } from '../src/core/data/layout.ts';
import { pickedOf, studyHasLine, studyMovesOf, type StudyMoves } from '../src/core/games/checklist.ts';
import { LEAVE_OUT_MAX, misnumbered, nextNumber, normalLeaveOut } from '../src/core/games/leaveOut.ts';
import { parseChapterFile } from '../src/core/pgn/parse.ts';
import { checklistListCard } from '../src/core/progress/cards.ts';
import { formatEvent, parseLog, type PickEvent } from '../src/core/progress/events.ts';
import { readProgress, unionLogs } from '../src/core/progress/files.ts';
import { Replay } from '../src/core/progress/replay.ts';
import { indexStudies } from '../src/core/repertoire/index.ts';
import type { Chapter } from '../src/core/study/model.ts';
import { parseStudyMeta, reconcileChapterOrder } from '../src/core/study/studyMeta.ts';

export interface PickStudy {
  sid: string;
  name: string;
  /** The sides its chapters are played from (their Orientation). */
  colors: Set<Color>;
  moves(color: Color): StudyMoves;
}

/** A study of the checkout with its own moves, read as the app reads the repertoire (every repertoire study indexed, archived ones left out). */
export function readPickStudy(files: ReadonlyMap<string, string>, sid: string): PickStudy {
  const studies = readStudies(files);
  const study = studies.find((s) => s.sid === sid);
  if (!study) throw new Error(`no study ${sid} in the checkout`);
  if (study.kind !== 'repertoire' || study.archived) throw new Error(`${sid} (${study.name}) is not a repertoire study in training: it has no checklist`);
  const index = indexStudies(studies);
  const side = new Map<string, Color | undefined>();
  for (const c of study.chapters) {
    const o = c.headers.find(([h]) => h === 'Orientation')?.[1];
    side.set(c.id, o === 'white' || o === 'black' ? o : undefined);
  }
  const colors = new Set([...side.values()].filter((c): c is Color => !!c));
  const memo = new Map<Color, StudyMoves>();
  return {
    sid,
    name: study.name,
    colors,
    moves: (color) => {
      let m = memo.get(color);
      if (!m) memo.set(color, (m = studyMovesOf(index, sid, color, (cid) => side.get(cid), false)));
      return m;
    },
  };
}

/** Every study of the checkout with its chapters in their order (unreadable chapters left out). */
export function readStudies(files: ReadonlyMap<string, string>): { sid: string; name: string; kind: 'repertoire' | 'reference'; archived?: boolean; chapters: Chapter[] }[] {
  const studies: { sid: string; name: string; kind: 'repertoire' | 'reference'; archived?: boolean; chapters: Chapter[] }[] = [];
  const present = new Map<string, string[]>();
  for (const path of files.keys()) {
    const where = classifyPath(path);
    if (where.kind === 'chapter') present.set(where.sid, [...(present.get(where.sid) ?? []), where.cid]);
  }
  for (const [path, text] of files) {
    const where = classifyPath(path);
    if (where.kind !== 'study') continue;
    const meta = parseStudyMeta(text, where.sid);
    if (!meta.ok) continue;
    const chapters: Chapter[] = [];
    for (const cid of reconcileChapterOrder(meta.value.chapters, present.get(where.sid) ?? [])) {
      const parsed = parseChapterFile(files.get(`studies/${where.sid}/${cid}.pgn`) ?? '', cid);
      if (parsed.ok) chapters.push(parsed.chapter);
    }
    studies.push({ sid: where.sid, name: meta.value.name, kind: meta.value.kind, archived: !!meta.value.archived, chapters });
  }
  return studies;
}

/** A line from move 1 as UCI moves: SAN with or without move numbers ("1. Nc3 d5 2. Bf4"), or UCI. Throws on an illegal move. */
export function lineToUci(text: string): string[] {
  const tokens = text.replace(/\d+\.(\.\.)?/g, ' ').split(/\s+/).filter(Boolean);
  const pos = Chess.default();
  const out: string[] = [];
  for (const t of tokens) {
    const san = /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(t) ? undefined : parseSan(pos, t);
    const move = san ? (isNormal(san) && pos.isLegal(san) ? san : undefined) : parseUciMove(pos, t);
    if (!move) throw new Error(`"${t}" is not a legal move after ${out.length ? sanLine(out) : 'the start'}`);
    // Castling as the king's two-square step (e1c1), as the app's events and index have it.
    out.push(standardUci(pos, move));
    pos.play(move);
  }
  if (!out.length) throw new Error('an empty line');
  return out;
}

/** UCI moves from the start as numbered SAN ("1. Nc3 d5 2. Bf4"). */
export function sanLine(uci: readonly string[]): string {
  const pos = Chess.default();
  const parts: string[] = [];
  uci.forEach((u, i) => {
    const san = makeSanAndPlay(pos, parseUciMove(pos, u)!);
    parts.push(i % 2 === 0 ? `${i / 2 + 1}. ${san}` : san);
  });
  return parts.join(' ');
}

/** The lines picked for a study side now, as the checklist reads them: every device's events replayed, the latest per line deciding, in the order picked. */
export function currentPicks(files: ReadonlyMap<string, string>, sid: string, color: Color): string[] {
  return currentPicked(files, sid, color).map((p) => p.m);
}

/** The lines picked now as `currentPicks` has them, each with the opponent's moves it leaves out (§5.285). */
export function currentPicked(files: ReadonlyMap<string, string>, sid: string, color: Color): { m: string; x: string[] }[] {
  const replay = new Replay();
  replay.add(readProgress(files).events);
  const events: PickEvent[] = [];
  for (const e of replay.eventsOf(checklistListCard(sid))) if (e.event?.k === 'pick') events.push(e.event);
  return pickedOf(events, color);
}

/** The device's next event number: one past the highest in any of its progress files (1 for a device with none), as the app's counter runs. */
export function nextN(files: ReadonlyMap<string, string>, dev: string): number {
  let max = 0;
  for (const [path, text] of files) {
    const where = classifyPath(path);
    if ((where.kind !== 'progress-day' && where.kind !== 'progress-month') || where.dev !== dev) continue;
    for (const line of parseLog(text).lines) max = Math.max(max, line.n);
  }
  return max + 1;
}

export interface PickPlan {
  /** Accepted lines (added, or taken out with `on` false), UCI spaced, in order. */
  added: string[];
  /** Refused lines with the reason. */
  refused: { line: string; reason: string }[];
  /** The file to write: the device's progress file of the day, its lines kept and the new ones after. */
  file?: [string, string];
}

/**
 * The pick events for `lines` (UCI arrays), by device `dev` at `nowIso`: a line the study does not
 * play (core's `studyHasLine`, the app's refusal) or one picked already (or twice here) is refused.
 * With `on` false, the lines are taken out (`on: false`, as ✕ writes it); one not picked now is refused.
 * With `leaveOut` (§5.285: the opponent's moves the lines leave out, none to clear them), a line picked
 * already is picked again with them, as the app's "Leave out moves" writes it; a line whose next move
 * hasn't the number written with one of them (§5.337) is refused.
 */
export function planPicks(files: ReadonlyMap<string, string>, study: PickStudy, color: Color, dev: string, lines: readonly string[][], nowIso: string, on = true, leaveOut?: readonly string[]): PickPlan {
  // The opponent's moves a line leaves out (§5.285): a line picked already takes them in a new pick.
  const x = leaveOut && normalLeaveOut(leaveOut);
  if (leaveOut && !x) throw new Error(`--leave-out wants moves in SAN (Bxf4, e5, O-O; 5...Bd6 for the next move only), at most ${LEAVE_OUT_MAX}`);
  const picked = new Set(currentPicks(files, study.sid, color));
  const moves = study.moves(color);
  const added: string[] = [];
  const refused: { line: string; reason: string }[] = [];
  for (const uci of lines) {
    const m = uci.join(' ');
    if (!on) {
      // Taken out as ✕ does: only a line picked now.
      if (!picked.has(m)) refused.push({ line: m, reason: 'not in the checklist as a picked line' });
      else {
        picked.delete(m);
        added.push(m);
      }
    } else if (!studyHasLine(moves, color, uci)) refused.push({ line: m, reason: `${study.name} does not play this line for ${color}` });
    else if (misnumbered(leaveOut ?? [], uci.length, color)) refused.push({ line: m, reason: `${misnumbered(leaveOut!, uci.length, color)} is not the opponent's next move after it: that is ${nextNumber(uci.length, color)}` });
    else if (picked.has(m) && x && !added.includes(m)) added.push(m);
    else if (picked.has(m)) refused.push({ line: m, reason: 'already in the checklist (picked)' });
    else {
      picked.add(m);
      added.push(m);
    }
  }
  if (!added.length) return { added, refused };
  let n = nextN(files, dev);
  const raw = added.map((m) => formatEvent({ v: 1, n: n++, t: nowIso, k: 'pick', card: checklistListCard(study.sid), color, m, on, ...(on && x?.length ? { x } : {}) }));
  const path = progressDayPath(dev, utcDay(nowIso));
  const before = files.get(path);
  const text = unionLogs([...(before !== undefined ? [before] : []), `${raw.join('\n')}\n`]).text;
  return { added, refused, file: [path, text] };
}
