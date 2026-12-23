// A study as the why tools read it (PLAN.md §5.322): every position of ours with the move the study plays
// there, a place it is played, its comments, and what comes after it.
import { makeFen, parseFen } from 'chessops/fen';
import { Chess, type Position } from 'chessops/chess';
import { makeSan, parseSan } from 'chessops/san';
import { isNormal } from 'chessops/types';
import { readStudy, worktree } from '../data-repo.ts';
import { lineOf, sideOf, visits, type Colour } from '../audit/study.ts';
import { positionKeyOf, type PositionKey } from '../../src/core/chess/positionKey.ts';
import { standardUci } from '../../src/core/chess/uci.ts';
import { combineIndex, indexChapter, type RepertoireIndex } from '../../src/core/repertoire/index.ts';
import { playedLines } from '../../src/core/repertoire/lines.ts';
import { header, type Chapter } from '../../src/core/study/model.ts';

export interface OwnMove {
  key: PositionKey;
  /** The FEN by its shortest line. */
  fen: string;
  san: string;
  uci: string;
  /** The line to and with it, numbered; and the line before it. */
  line: string;
  before: string;
  cid: string;
  chapter: string;
  plies: number;
  /** The comments of the move before it, and its own. */
  commentsBefore: string[];
  comments: string[];
}

export interface WhyStudy {
  sid: string;
  side: Colour;
  chapters: Chapter[];
  index: RepertoireIndex;
  /** Our moves at each position (usually one). */
  own: Map<PositionKey, OwnMove[]>;
  /** Our moves in the comments' lines (the clickable ones), but those marked `?`: by position, bare SANs. */
  inComments: Map<PositionKey, Set<string>>;
}

export function whyStudy(sid: string, chapters: Chapter[]): WhyStudy {
  const own = new Map<PositionKey, OwnMove[]>();
  const inComments: WhyStudy['inComments'] = new Map();
  for (const c of chapters) {
    const side = sideOf(c);
    for (const v of visits(c)) {
      const after = v.before.clone();
      const played = parseSan(after, v.node.san);
      if (played) after.play(played);
      for (const text of v.node.comments) {
        for (const l of playedLines(text, after, v.before)) {
          l.sans.forEach((san, i) => {
            const at = l.positions[i]!;
            if (at.turn !== side || l.line.moves[i]?.glyph?.includes('?')) return;
            const key = positionKeyOf(at);
            (inComments.get(key) ?? inComments.set(key, new Set()).get(key)!).add(san.replace(/[+#]/g, ''));
          });
        }
      }
      if (!v.ours) continue;
      const move = parseSan(v.before, v.node.san);
      if (!move || !isNormal(move)) continue;
      const key = positionKeyOf(v.before);
      const uci = standardUci(v.before, move);
      const list = own.get(key) ?? own.set(key, []).get(key)!;
      let m = list.find((x) => x.uci === uci);
      if (!m) list.push((m = { key, fen: '', san: makeSan(v.before, move), uci, line: '', before: '', cid: c.id, chapter: '', plies: Infinity, commentsBefore: [], comments: [] }));
      m.commentsBefore.push(...v.parent.comments.filter((t) => !m!.commentsBefore.includes(t)));
      m.comments.push(...v.node.comments.filter((t) => !m!.comments.includes(t)));
      if (v.path.length >= m.plies) continue;
      Object.assign(m, { fen: makeFen(v.before.toSetup()), line: lineOf(c, v.path), before: lineOf(c, v.path.slice(0, -1)), cid: c.id, chapter: header(c, 'ChapterName') ?? c.id, plies: v.path.length });
    }
  }
  return { sid, side: chapters[0] ? sideOf(chapters[0]) : 'white', chapters, index: combineIndex(chapters.map((c) => indexChapter(sid, c))), own, inComments };
}

export const readWhyStudy = (dir: string, sid: string): WhyStudy => {
  const st = readStudy(worktree(dir), dir, sid);
  return whyStudy(st.meta.id, st.chapters);
};

export const positionOf = (fen: string): Position => Chess.fromSetup(parseFen(fen.split(' ').length > 4 ? fen : `${fen} 0 1`).unwrap()).unwrap();

export const sansIn = (text: string): string[] =>
  text
    .replace(/\d+\.(\.\.)?/g, ' ')
    .split(/[\s,]+/)
    .filter(Boolean);

/** The position after SANs from the start; throws at an illegal one. */
export function play(text: string, from: Position = Chess.default()): Position {
  const pos = from.clone();
  for (const san of sansIn(text)) {
    const move = parseSan(pos, san);
    if (!move) throw new Error(`${san} is not legal in "${text}"`);
    pos.play(move);
  }
  return pos;
}
