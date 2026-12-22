// PLAN.md §5.314: `audit.ts endcard` (everything rules.md section 3 weighs for one line end) and `oneplan` (the opponent's
// likely replies and how many of them one move of ours answers). Facts for a session, no verdict; a value Practical marks as
// not to be read is never shown as one, nor counted. Made-up chapters (Queen's Gambit lines), each check with a control.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { Chess, type Position } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import type { NormalMove } from 'chessops/types';
import { positionKeyOf } from '../../../src/core/chess/positionKey.ts';
import { fenKey } from '../../../src/core/explorer/search.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { chapterFileText } from '../../../src/core/pgn/write.ts';
import type { Chapter } from '../../../src/core/study/model.ts';
import { cardJson, drilledAnswers, familiarAt, practicalWords, settledAt, squaresApart } from '../../../scripts/audit/endcard.ts';
import { moveCard } from '../../../scripts/audit/misses.ts';
import { answers, choiceOf, choiceText, likelyReplies, moveThere, movesToTry, onePlan, onePlanText, pawnsOf, practicalBest, type EngineRow, type PlanReply, type Stands } from '../../../scripts/audit/oneplan.ts';
import { practicalBook, readReports, searchesAt, type PracticalSearch, type ReadPosition } from '../../../scripts/audit/practicalread.ts';
import { sansOf } from '../../../scripts/audit/study.ts';

const chapterOf = (moves: string, id: string, name = id): Chapter => {
  const p = parseChapterFile(`[Event "Test: ${name}"]\n[StudyName "Test"]\n[ChapterName "${name}"]\n[Orientation "white"]\n\n${moves} *\n`, id);
  if (!p.ok) throw new Error(p.reason);
  return p.chapter;
};
const posAfter = (line: string): Position => {
  const p = Chess.default();
  for (const s of sansOf(line)) p.play(parseSan(p, s)!);
  return p;
};
const fenAfter = (line: string) => makeFen(posAfter(line).toSetup());

const END = '1. d4 d5 2. c4 e6 3. Nc3';
const search = (rows: PracticalSearch['rows'], over: Partial<PracticalSearch> = {}): PracticalSearch => ({ depth: 5, source: 'lichess', at: '2026-12-01T00:00:00Z', panel: true, rows, ...over });
const engine = (rows: [san: string, cp: number, loss: number][]): EngineRow[] => rows.map(([san, cp, loss]) => ({ san, cp, loss }));
const NONE: Stands = { kind: 'none', ours: [] };
const reply = (san: string, share: number, o: Partial<PlanReply> = {}): PlanReply => ({ san, line: `${END} ${san}`, pos: posAfter(`${END} ${san}`), weight: { san, share, games: Math.round(1000 * share) }, stands: NONE, ...o });

test('one plan: a move that answers most replies is counted with its share of play, by each measure apart; the rest named with what is better there', () => {
  const p = onePlan({
    line: END,
    rest: { moves: 2, share: 0.05 },
    replies: [
      reply('Nf6', 0.6, { stands: { kind: 'drilled', ours: ['cxd5'] }, practical: search([{ san: 'cxd5', value: 56 }, { san: 'Nf3', value: 55 }, { san: 'Bg5', value: 51 }]), engine: engine([['cxd5', 40, 0], ['Nf3', 35, 0.5]]) }),
      reply('Be7', 0.2, { practical: search([{ san: 'Nf3', value: 57 }, { san: 'cxd5', value: 55 }]), engine: engine([['cxd5', 60, 0], ['Nf3', 20, 6]]) }),
      reply('dxc4', 0.15, { practical: search([{ san: 'e4', value: 63 }, { san: 'Nf3', value: 58 }]), engine: engine([['e4', 90, 0], ['Nf3', 40, 5]]) }),
    ],
  });
  const [practical, stockfish] = p.counts;
  assert.deepEqual(practical!.moves.map((m) => [m.move, m.answers.map((a) => a.san), m.short.map((s) => s.san), m.illegal]), [
    ['cxd5', ['Nf6', 'Be7'], [], ['dxc4']],
    ['Nf3', ['Nf6', 'Be7'], ['dxc4'], []],
    ['e4', ['dxc4'], [], []],
  ]);
  assert.ok(Math.abs(practical!.moves[0]!.share - 0.8) < 1e-9);
  assert.deepEqual(practical!.cover, ['cxd5', 'e4']);
  assert.deepEqual(stockfish!.moves[0]!.answers.map((a) => a.san), ['Nf6', 'Be7']);
  assert.deepEqual(p.unanswered, [{ san: 'Be7', share: 0.2 }, { san: 'dxc4', share: 0.15 }]);
  const text = onePlanText(p);
  assert.match(text, /By Practical, 3 of the 3 replies read:\n {4}cxd5 answers 2 of 3 \(80% of Black's play\): 3\.\.\. Nf6, 3\.\.\. Be7; not possible after 3\.\.\. dxc4/);
  assert.match(text, /fewest moves that answer all 3: 2 \(cxd5, e4\)/);
  assert.match(text, /Likely replies the chapter does not answer: 3\.\.\. Be7 \(20%\), 3\.\.\. dxc4 \(15%\)/);
  assert.match(text, /the rest: 2 move\(s\), 5% of Black's play/);
  assert.doesNotMatch(text, /should|recommend|stay drilled|end here/i, 'facts, never a verdict');
});

test('one plan: a value Practical marks as not to be read is never shown as a number, never the best, never counted; one row alone has no best', () => {
  const unvalued = { san: 'Bg5', value: 99.5, state: 'value', unvalued: 0.95 };
  const r = reply('Be7', 0.5, { practical: search([unvalued, { san: 'cxd5', value: 55 }, { san: 'Nf3', value: 54 }]) });
  assert.deepEqual(practicalBest(r.practical), { san: 'cxd5', value: 55 });
  assert.deepEqual(answers(r, 'Nxe5', 'Practical'), { state: 'illegal' });
  const nf6 = reply('Nf6', 0.5, { practical: search([unvalued, { san: 'cxd5', value: 55 }, { san: 'Nf3', value: 54 }]) });
  assert.deepEqual(answers(nf6, 'Bg5', 'Practical'), { state: 'not measured', text: 'UNVALUED 95%, not to be read' });
  assert.deepEqual(answers(nf6, 'cxd5', 'Practical'), { state: 'answers', text: '55.0' });
  const text = onePlanText(onePlan({ line: END, rest: { moves: 0, share: 0 }, replies: [nf6], measures: ['Practical'] }));
  assert.match(text, /4\. Bg5 UNVALUED 95%, not to be read/);
  assert.doesNotMatch(text, /99\.5/);
  // A row alone, beside one not to be read: no best, so the reply is not read.
  const alone = onePlan({ line: END, rest: { moves: 0, share: 0 }, replies: [reply('Nf6', 1, { practical: search([unvalued, { san: 'cxd5', value: 55 }]) })], measures: ['Practical'] });
  assert.deepEqual(alone.counts[0]!.measured, []);
  assert.match(alone.counts[0]!.unread[0]!.text, /^only cxd5 to read there \(Bg5: UNVALUED 95%, not to be read\)/);
  // The same words at a step of the card, and in its JSON the number stands apart from the values.
  const words = practicalWords(nf6.practical, 'Bg5');
  assert.match(words, /^UNVALUED 95%, not to be read; beside it cxd5 55\.0, Nf3 54\.0/);
  assert.match(practicalWords(nf6.practical, 'cxd5'), /^55\.0 \(the best row read\); beside it Nf3 54\.0, Bg5 UNVALUED 95%, not to be read \(d5, Lichess, 2026-12-01\)$/);
  const json = cardJson({ practical: nf6.practical, pos: nf6.pos }) as { practical: { rows: { san: string; value?: number; notToBeRead?: boolean; said?: { value: number } }[] }; pos?: unknown };
  assert.equal(json.pos, undefined);
  assert.deepEqual(json.practical.rows[0], { san: 'Bg5', state: 'value', unvalued: 0.95, notToBeRead: true, said: { value: 99.5 } });
  assert.equal(json.practical.rows[1]!.value, 55);
});

test('one plan: a move is the same move only where it is written so (a capture with nothing to take is another); the moves tried; scores and an only move in words', () => {
  const taken = posAfter('1. d4 d5 2. c4 dxc4');
  assert.equal(moveThere(taken, 'cxd5'), undefined);
  assert.equal(moveThere(posAfter('1. d4 e5 2. Bf4 a6'), 'Bxe5'), 'Bxe5');
  assert.equal(moveThere(posAfter('1. d4 e6 2. Bf4 a6'), 'Bxe5'), undefined, 'legal as Be5, and another move');
  assert.equal(moveThere(posAfter('1. d4 e6 2. Bf4 a6'), 'Be5'), 'Be5');
  assert.deepEqual(movesToTry([
    reply('Nf6', 0.6, { stands: { kind: 'drilled', ours: ['Bg5'] }, engine: engine([['cxd5', 40, 0]]) }),
    reply('Be7', 0.3, { engine: engine([['cxd5', 40, 0]]) }),
  ]), ['cxd5', 'Bg5']);
  assert.equal(pawnsOf(0), '0.00');
  assert.equal(pawnsOf(-125), '-1.25');
  assert.equal(pawnsOf(9995), 'mate in 5');
  assert.equal(pawnsOf(-9998), 'mated in 2');
  assert.equal(choiceText(choiceOf(engine([['a', 50, 0], ['b', 0, 7.5], ['c', -20, 9]]))!), "1 of the engine's first 3 moves within 5 win% of the best (an only move: the second gives up 7.5)");
  assert.equal(choiceText(choiceOf(engine([['a', 50, 0], ['b', 40, 1]]))!), "2 of the engine's first 2 moves within 5 win% of the best");
});

test('one plan: the likely replies, those the chapter shows whatever their share, and the rest added up', () => {
  const w = { by: 'games' as const, total: 200, moves: [{ san: 'Nf6', share: 0.8, games: 160 }, { san: 'c5', share: 0.12, games: 24 }, { san: 'a6', share: 0.04, games: 8 }, { san: 'h6', share: 0.04, games: 8 }] };
  const got = likelyReplies(w, ['a6', 'b6']);
  assert.deepEqual(got.list.map((x) => x.san), ['Nf6', 'c5', 'a6', 'b6']);
  assert.equal(got.rest.moves, 1);
  assert.ok(Math.abs(got.rest.share - 0.04) < 1e-9);
  assert.deepEqual(likelyReplies(undefined, []), { list: [], rest: { moves: 0, share: 0 } });
});

test('whole searches from the reports: rows of two runs in one entry stay apart, two rows to compare come before depth, then the deepest and the newest', () => {
  const fen = fenAfter(`${END} Nf6`);
  const at = (depth: number, day: string, candidates: ReadPosition['candidates'], extra: Partial<ReadPosition> = {}): ReadPosition => ({ fen, at: `2026-12-${day}T00:00:00Z`, key: JSON.stringify({ depth }), candidates, ...extra });
  const ps = [
    at(5, '01', [{ san: 'cxd5', value: 55 }, { san: 'Nf3', value: 54 }], { autoRows: true }),
    at(5, '03', [{ san: 'cxd5', value: 56 }, { san: 'Nf3', value: 53 }]),
    at(7, '02', [{ san: 'Bg5', value: 60 }]),
    at(9, '04', [{ san: 'cxd5', value: 57, searched: 'a' }, { san: 'Nf3', value: 58, searched: 'b' }]),
  ];
  const got = searchesAt(ps, fen);
  assert.deepEqual(got.map((s) => [s.depth, s.rows.length]), [[5, 2], [5, 2], [9, 1], [9, 1], [7, 1]]);
  assert.equal(got[0]!.at.slice(0, 10), '2026-12-03');
  assert.deepEqual([got[0]!.panel, got[1]!.panel], [false, true]);
  assert.deepEqual(searchesAt(ps, fen, 'Bg5').map((s) => s.depth), [7]);
  assert.deepEqual(searchesAt(ps, fenAfter(END)), []);
});

test('settled: the captures that lose nothing, our threats, a check; and the control', () => {
  const at = (line: string) => {
    const sans = sansOf(line);
    const before = posAfter(sans.slice(0, -1).join(' '));
    return settledAt(before, sans.at(-1)!, posAfter(line), 'white');
  };
  const qg = at('1. d4 d5 2. c4');
  assert.deepEqual(qg.theirs, [{ san: 'dxc4', gain: 1 }]);
  assert.deepEqual(qg.captured, false);
  assert.deepEqual(at('1. d4 d5 2. c4 e6 3. cxd5').theirs.map((x) => x.san).sort(), ['Qxd5', 'exd5']);
  assert.equal(at('1. d4 d5 2. c4 e6 3. cxd5').captured, true);
  assert.deepEqual(at('1. e4 Nf6 2. e5').ours, [{ san: 'exf6', gain: 2 }]);
  assert.equal(at('1. e4 f6 2. d4 g5 3. Qh5').check, true);
  const quiet = at('1. d4 d5 2. e3');
  assert.deepEqual([quiet.check, quiet.theirs, quiet.ours], [false, [], []]);
});

test('familiar ideas: the same reply met by the same move elsewhere, the most alike first, and what else meets it; never the position itself', () => {
  const main = chapterOf('1. d4 d5 (1... Nf6 2. c4 e6 3. Nc3 Bb4 4. e3) 2. c4 e6 (2... c6 3. Nf3 e6 4. e3) 3. Nc3 Bb4 4. e3', 'chQg0001');
  const drilled = drilledAnswers([main]);
  const f = familiarAt(drilled, '3... Bb4', 'Bb4', 'e3', posAfter(`${END} Bb4`), main);
  assert.deepEqual([f.same, f.nearest?.line], [1, '1. d4 Nf6 2. c4 e6 3. Nc3 Bb4 4. e3']);
  assert.equal(f.nearest!.apart, squaresApart(posAfter(`${END} Bb4`), posAfter('1. d4 Nf6 2. c4 e6 3. Nc3 Bb4')));
  assert.deepEqual(f.otherwise, []);
  const other = familiarAt(drilled, '3... Bb4', 'Bb4', 'a3', posAfter(`${END} Bb4`), main);
  assert.deepEqual([other.same, other.otherwise, other.nearest], [0, [{ ours: 'e3', n: 1 }], undefined]);
});

test('his training: a move finds its card, castling as the cards spell it', () => {
  const before = posAfter('1. d4 d5 2. Nf3 Nf6 3. g3 e6 4. Bg2 Be7');
  assert.equal(moveCard(before, parseSan(before, 'O-O') as NormalMove), `r|${positionKeyOf(before)}|e1g1`);
  assert.equal(moveCard(before, parseSan(before, 'c4') as NormalMove), `r|${positionKeyOf(before)}|c2c4`);
});

/* ---- the commands, over a scratch data repo ---- */

const script = new URL('../../../scripts/audit/audit.ts', import.meta.url).pathname;
const baseEnv: NodeJS.ProcessEnv = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
delete baseEnv['REPWORKS_EXPLORER'];
delete baseEnv['LICHESS_TOKEN'];
const SID = 'Study001';
const CID = 'chQg0001';
const MAIN = `1. d4 d5 2. c4 e6 3. Nc3 { After (3... Be7 4. Nf3) and 3... c5 4. cxd5 we stand well. } (3. Nf3 Nf6 4. Nc3 Be7 5. Bf4) *`.replace(' *', '');
const OTHER = '1. d4 Nf6 2. c4 e6 3. Nc3 d5 4. Bg5';

test('audit.ts endcard and oneplan over a data repo, from the cache alone: every section, the comment and another order found as answers, a gzipped report read, no value from an UNVALUED row, nothing written to the study', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-endcard-'));
  try {
    const repo = join(dir, 'data');
    const cache = join(dir, 'cache');
    const file = (path: string, text: string | Buffer) => {
      mkdirSync(join(repo, path, '..'), { recursive: true });
      writeFileSync(join(repo, path), text);
    };
    file('repworks.json', '{ "format": 1 }\n');
    file(`studies/${SID}/study.json`, `${JSON.stringify({ format: 1, id: SID, name: 'Gambit', kind: 'repertoire', chapters: [CID, 'chIn0001'] })}\n`);
    file(`studies/${SID}/${CID}.pgn`, chapterFileText(chapterOf(MAIN, CID, 'Main')));
    file(`studies/${SID}/chIn0001.pgn`, chapterFileText(chapterOf(OTHER, 'chIn0001', 'Indian')));
    file(`notes/${SID}/audit.json`, `${JSON.stringify({ v: 1, study: SID, chapters: { [CID]: { depth: 4 }, chIn0001: { depth: 4 } }, subtrees: {}, targets: {}, exceptions: [], flags: [] }, null, 2)}\n`);
    const entry = (line: string, candidates: object[]) => ({ line, fen: fenAfter(line), key: JSON.stringify({ depth: 5 }), at: '2026-12-10T00:00:00Z', source: 'lichess', autoRows: true, candidates });
    const report = { positions: [
      entry(`${END} Nf6`, [{ san: 'Bg5', state: 'value', value: 57.5 }, { san: 'cxd5', state: 'value', value: 56 }, { san: 'Nf3', state: 'value', value: 98.7, unvalued: 0.9 }]),
      entry('1. d4 d5 2. c4 e6', [{ san: 'Nc3', state: 'value', value: 55.5, prepScore: 0.57, cdb: 30 }, { san: 'Nf3', state: 'value', value: 55 }]),
    ] };
    file(`notes/${SID}/batches/b1/p_out.json.gz`, gzipSync(JSON.stringify(report)));
    const card = (line: string) => {
      const sans = sansOf(line);
      const pos = posAfter(sans.slice(0, -1).join(' '));
      return moveCard(pos, parseSan(pos, sans.at(-1)!) as NormalMove);
    };
    file('progress/Ph0neDev/2026-12-01.jsonl', `${[{ t: '2026-11-01T10:00:00Z', g: 3 }, { t: '2026-11-05T10:00:00Z', g: 1, w: ['g1f3'] }].map((l, i) => JSON.stringify({ v: 1, n: i + 1, k: 'review', card: card(END), ...l })).join('\n')}\n`);
    mkdirSync(cache, { recursive: true });
    const games: Record<string, [san: string, white: number, black: number][]> = {
      '1. d4': [['d5', 500, 500], ['Nf6', 450, 550]],
      '1. d4 d5 2. c4': [['e6', 300, 200], ['c6', 250, 250]],
      [END]: [['Nf6', 330, 270], ['Be7', 110, 90], ['c5', 60, 40], ['dxc4', 60, 40]],
      [`${END} Nf6`]: [['Bg5', 200, 100], ['cxd5', 130, 170]],
    };
    writeFileSync(join(cache, 'explorer.jsonl'), Object.entries(games).map(([line, moves]) => JSON.stringify({ k: `${fenKey(fenAfter(line))}#blitz,classical,rapid|1600,1800,2000,2200,2500|`, t: Date.now(), v: { total: moves.reduce((n, [, w, b]) => n + w + b, 0), white: moves.reduce((n, [, w]) => n + w, 0), draws: 0, black: moves.reduce((n, [, , b]) => n + b, 0), moves: moves.map(([san, white, black]) => ({ san, uci: '', white, draws: 0, black, games: white + black })) } })).join('\n') + '\n');
    for (const a of [['init', '-q'], ['add', '-A'], ['commit', '-q', '-m', 'session: the study']]) spawnSync('git', ['-C', repo, ...a], { env: baseEnv });
    const run = (cmd: string, ...args: string[]) => spawnSync(process.execPath, [script, cmd, repo, '--study', SID, '--chapter', CID, '--cache', cache, '--offline', '--no-sf', '--no-measure', '--no-maia', ...args], { encoding: 'utf8', env: baseEnv });

    const out = run('endcard', '--line', END);
    assert.equal(out.status, 0, out.stderr);
    for (const s of ['Rarity', 'Score and evaluation, our last moves', 'Sharpness and difficulty of our last moves', "One plan or many: Black's replies", 'His training', 'Familiar ideas', 'Is it settled?', 'The cost', 'How good the evidence is']) assert.ok(out.stdout.includes(`\n${s}\n`), s);
    assert.match(out.stdout, /== 1\. d4 d5 2\. c4 e6 3\. Nc3\n {2}a drilled line ends here; its last move: a session's/);
    assert.match(out.stdout, /met 1 in 4 games, over every move order; Black's last move 2\.\.\. e6 is 50% of 1,000 games/);
    assert.match(out.stdout, /3\. Nc3\n {6}the games: 56\.0% on 1,000\n {6}Practical: 55\.5 \(the best row read\), prepared 57\.0%; beside it Nf3 55\.0 \(d5, Lichess, 2026-12-10\); ChessDB \+0\.30/);
    assert.match(out.stdout, /3\.\.\. Nf6 {2}60% \(600 of 1,000 games\) {2}answered by another move order: 4\. Bg5, at 1\. d4 Nf6 2\. c4 e6 3\. Nc3 d5/);
    assert.match(out.stdout, /3\.\.\. Be7 {2}20% \(200 of 1,000 games\) {2}a clickable line: 4\. Nf3/);
    assert.match(out.stdout, /3\.\.\. c5 {2}10% \(100 of 1,000 games\) {2}a sentence: 4\. cxd5/);
    assert.match(out.stdout, /Likely replies the chapter does not answer: 3\.\.\. dxc4 \(10%\)/);
    assert.match(out.stdout, /3\. Nc3 {2}missed 1 of 2 review\(s\), 1 after it was known, last grades 31, last miss 2026-11-05, played instead Nf3 \(1\)/);
    assert.match(out.stdout, /4\. Nf3 UNVALUED 90%, not to be read/);
    assert.doesNotMatch(out.stdout, /98\.7/);
    assert.match(out.stdout, /1 row\(s\) in them not to be read/);

    // A line that is not in the study: read the same way, said to be out of it; the control is a line that ends on Black's move.
    const what = run('oneplan', '--line', '1. d4 d5 2. c4 dxc4 3. e4', '--line', END, '--json');
    assert.equal(what.status, 0, what.stderr);
    const json = JSON.parse(what.stdout) as { lines: { line: string; unanswered: { san: string }[]; replies: { san: string; pos?: unknown }[] }[] };
    assert.deepEqual(json.lines.map((l) => [l.line, l.replies.length]), [['1. d4 d5 2. c4 dxc4 3. e4', 0], [END, 4]]);
    assert.equal(json.lines[1]!.replies[0]!.pos, undefined);
    assert.match(run('endcard', '--line', '1. d4 d5 2. c4 dxc4 3. e4').stdout, /== 1\. d4 d5 2\. c4 dxc4 3\. e4\n {2}NOT IN THE STUDY/);
    const wrong = run('endcard', '--line', '1. d4 d5 2. c4 e6');
    assert.equal(wrong.status, 2);
    assert.match(wrong.stderr, /ends on the opponent's move/);

    // A move the line goes on from says what ending there takes out; --all is every drilled end below a line.
    assert.match(run('endcard', '--line', '1. d4 d5 2. c4 e6 3. Nf3').stdout, /drilled, and goes on[\s\S]*ending here takes 2 drilled position\(s\) of ours out/);
    const every = run('oneplan', '--all');
    assert.equal(every.status, 0, every.stderr);
    assert.deepEqual(every.stdout.match(/^== .*?(?= {2}\[)/gm), [`== ${END}`, '== 1. d4 d5 2. c4 e6 3. Nf3 Nf6 4. Nc3 Be7 5. Bf4']);

    // The reports as `ends --prepared` and `siblings` read them: the gzipped one left out, as before (§5.314).
    const batches = join(repo, 'notes', SID, 'batches');
    assert.equal(readReports([batches]).files, 0);
    assert.equal(practicalBook(readReports([batches], { gz: true }).positions).read(fenAfter(`${END} Nf6`), ['Nf3']), undefined);
    assert.equal(spawnSync('git', ['-C', repo, 'status', '--porcelain'], { encoding: 'utf8' }).stdout, '', 'nothing written');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the judge and grow do not read the card: what they cut or keep is their own', () => {
  for (const f of ['judge.ts', 'difficulty.ts', 'inventory.ts', 'grow.ts', 'growrun.ts', 'risk.ts']) {
    assert.doesNotMatch(readFileSync(new URL(`../../../scripts/audit/${f}`, import.meta.url), 'utf8'), /from '\.\/(endcard|oneplan)\.ts'/, f);
  }
});
