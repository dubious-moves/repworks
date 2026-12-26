// Lessons (PLAN.md §5.304): the file `lessons/<sid>/<id>.json` read and every refusal, the step model
// (a step from a FEN, from the start, moves played on from the step before and from a "your move"
// step's answer), the board's pieces taken off and drawn faded, the "your move" grade, the path, the
// study's deletion, validate-data, the `lesson` events, the progress ladder, where lessons show, the
// player's state, and the words spoken. Idea lessons (§5.311): the cards a lesson names, no ladder, the
// cards a lesson teaches and the lessons that teach a card.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { classifyPath, lessonPath } from '../../../../src/core/data/layout.ts';
import { validateDataRepo } from '../../../../src/core/data/validate.ts';
import { boardUci, fenWithout, gradeAsk, isIdeaLesson, lessonPositions, numberedSan, parseLesson, piecesOn, sanTokens, type Lesson } from '../../../../src/core/lessons/lesson.ts';
import { cardRef, cardsNotIn, cardsOfLesson, ideaLessonOrder, ideaLessonsFirst, lessonsForCard, namesCard, teachesCard } from '../../../../src/core/lessons/ideas.ts';
import { poolOf, readIdea } from '../../../../src/core/ideas/cards.ts';
import { parseChapterFile } from '../../../../src/core/pgn/parse.ts';
import { answer, back, boardAt, canForward, finished, forward, goTo, misses, press, reveal, startPlayer, stepMs } from '../../../../src/core/lessons/player.ts';
import { lessonCard, lessonOrder, lessonProgress, lessonsAt, lessonsForMisses, lessonsWaiting, markWords, parseLessonCard } from '../../../../src/core/lessons/progress.ts';
import { positionKey } from '../../../../src/core/chess/positionKey.ts';
import { sayMoves, spokenText, stepWords } from '../../../../src/core/lessons/speaker.ts';
import { formatEvent, parseLog, type KnownEvent } from '../../../../src/core/progress/events.ts';
import { toDeviceEvents } from '../../../../src/core/progress/replay.ts';
import { deleteStudy } from '../../../../src/core/study/manage.ts';
import { readTree } from '../../../../scripts/read-tree.ts';
import { AFTER_E6, CARD_D4, CARD_D4_TEXT, CARD_E3, CARD_E3_TEXT, DECK_SID, deckFiles, lessonJson, lessonText } from '../../../support/lessonFixture.ts';

const WHERE = { sid: 'Rep1Jobv', id: 'bishop-out-first' };
const read = (over: Record<string, unknown> = {}) => parseLesson(lessonText(over), WHERE);
const lesson = (): Lesson => {
  const r = read();
  if (!r.ok) throw new Error(r.errors.join('; '));
  return r.value;
};
const steps = (list: unknown[]) => read({ steps: list });
const errorsOf = (r: ReturnType<typeof parseLesson>) => (r.ok ? [] : r.errors);

test('a lesson reads: its head kept, every step played from the one before', () => {
  const l = lesson();
  assert.equal(l.title, 'The bishop goes out first');
  assert.equal(l.side, 'white');
  assert.deepEqual(l.anchors, [AFTER_E6]);
  assert.equal(l.steps.length, 5);
  const [a, b, c, d, e] = l.steps as [Lesson['steps'][0], Lesson['steps'][0], Lesson['steps'][0], Lesson['steps'][0], Lesson['steps'][0]];
  // From the start by moves: no move of its own, the last of its moves marked.
  assert.equal(a.before, 'rnbqkb1r/ppp1pppp/5n2/3p4/3P4/2N5/PPP1PPPP/R1BQKBNR w KQkq - 1 3');
  assert.equal(a.shown, a.before);
  assert.deepEqual(a.lastMove, ['g8', 'f6']);
  assert.deepEqual(a.shapes, [{ brush: 'green', orig: 'c1', dest: 'f4' }]);
  // A move played from the step before's end.
  assert.equal(b.before, a.end);
  assert.deepEqual(b.move, { san: 'Bf4', uci: 'c1f4' });
  assert.deepEqual(b.lastMove, ['c1', 'f4']);
  assert.deepEqual(b.highlight, ['f4']);
  assert.equal(b.speech, 'Bishop f4. Out before e3 shuts it in.');
  // Focus: every piece but the three dimmed; a circle.
  assert.equal(c.dim.length, 29);
  assert.ok(!c.dim.includes('f4') && !c.dim.includes('f8') && !c.dim.includes('e6'));
  assert.deepEqual(c.shapes, [{ brush: 'red', orig: 'f8' }]);
  // "Your move": shown before the answer; the lesson goes on after its first move.
  assert.equal(d.shown, c.end);
  assert.deepEqual(d.ask?.moves, [{ san: 'e3', uci: 'e2e3' }]);
  assert.deepEqual(d.ask?.wrong.map((w) => [w.san, w.uci]), [['g4', 'g2g4']]);
  assert.equal(d.end, 'rnbqkb1r/ppp2ppp/4pn2/3p4/3P1B2/2N1P3/PPP2PPP/R2QKBNR b KQkq - 0 4');
  assert.equal(e.before, d.end);
  assert.deepEqual(e.move, { san: 'Bd6', uci: 'f8d6' });
  assert.deepEqual(e.hide, ['a8']);
  // Where it is: its steps' positions, its anchor among them.
  assert.ok(lessonPositions(l).has(AFTER_E6 as never));
});

test('a step from a FEN; move numbers and ellipses read; castling as the king’s two squares', () => {
  const r = steps([
    { fen: 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', move: 'O-O', text: 'Castles.' },
    { moves: '1... O-O-O', text: 'Black too.' },
    { moves: '2. Rf2 Rd2 3. Kg2', text: 'On.' },
  ]);
  assert.ok(r.ok, errorsOf(r).join('; '));
  assert.deepEqual(r.value.steps[0]!.move, { san: 'O-O', uci: 'e1g1' });
  assert.deepEqual(r.value.steps[1]!.lastMove, ['e8', 'c8']);
  assert.equal(r.value.steps[2]!.shown.split(' ')[0], '2k4r/8/8/8/8/8/3r1RK1/R7');
  assert.deepEqual(sanTokens('5. Bf4 Nh5 6...Bxf4 7…exf4'), ['Bf4', 'Nh5', 'Bxf4', 'exf4']);
});

test('a mistake line (§5.306): its steps carry the wrong move of ours, a fen starts a new run; its refusals', () => {
  const r = steps([
    { moves: '1. Nc3 d5 2. d4 Nf6 3. Bf4 e6', text: 'The position.' },
    { move: 'g4', text: '4. g4? drops a pawn.', mistake: true },
    { move: 'Nxg4', text: '4...Nxg4.', mistake: true },
    { moves: '5. Qd2', move: 'e5', text: 'And the centre goes too.', mistake: true },
    { fen: 'rnbqkb1r/ppp2ppp/4pn2/3p4/3P1B2/2N5/PPP1PPPP/R2QKBNR w KQkq - 0 4', moves: '4. e3', move: 'Bd6', text: 'A black move first, then ours.', mistake: true },
    { fen: 'rnbqkb1r/ppp2ppp/4pn2/3p4/3P1B2/2N5/PPP1PPPP/R2QKBNR w KQkq - 0 4', text: 'Your move.', ask: { moves: ['e3'], wrong: { g4: 'No.' } } },
  ]);
  assert.ok(r.ok, errorsOf(r).join('; '));
  const [a, b, c, d, e, f] = r.value.steps;
  assert.equal(a!.mistake, undefined);
  assert.deepEqual(b!.mistake, { label: '4. g4', san: 'g4', uci: 'g2g4', from: 'rnbqkb1r/ppp2ppp/4pn2/3p4/3P1B2/2N5/PPP1PPPP/R2QKBNR w KQkq - 0 4', first: true });
  assert.deepEqual([c!.mistake?.label, c!.mistake?.first, d!.mistake?.label, d!.mistake?.first], ['4. g4', false, '4. g4', false]);
  // A fen starts a new run, named by its first move of ours (4. e3, after which ...Bd6 is Black's).
  assert.deepEqual([e!.mistake?.label, e!.mistake?.first], ['4. e3', true]);
  assert.equal(f!.mistake, undefined);
  // What each step played, from where; the step's start.
  assert.deepEqual(d!.played.map((m) => m.san), ['Qd2', 'e5']);
  assert.equal(d!.played[1]!.from, d!.before);
  assert.equal(e!.start, 'rnbqkb1r/ppp2ppp/4pn2/3p4/3P1B2/2N5/PPP1PPPP/R2QKBNR w KQkq - 0 4');
  assert.equal(c!.start, b!.end);
  assert.equal(numberedSan('r1b2rk1/pp3ppp/2nqpn2/3p4/3P2P1/2N2Q2/PPP2P1P/2KR1BNR b - - 0 12', 'Qb6'), '12...Qb6');
  // The words: said to be a mistake at the run's first step only.
  assert.equal(stepWords(b!), 'A mistake, not to play: g4. g4? drops a pawn.');
  assert.equal(stepWords(c!), 'Knight takes g4.');
  // Refused: a mistake not true, a "your move" in a mistake line, a run with no move of the lesson's side.
  assert.match(errorsOf(steps([{ moves: '1. e4', text: 'x', mistake: 'yes' }])).join(), /mistake must be true/);
  assert.match(errorsOf(steps([{ moves: '1. e4', text: 'x' }, { text: 'x', mistake: true, ask: { moves: ['e5'] } }])).join(), /never part of a mistake line/);
  assert.match(errorsOf(steps([{ moves: '1. e4', text: 'x' }, { move: 'e5', text: 'x', mistake: true }])).join(), /steps\[1\]: a mistake line shows a wrong move of White's \(the lesson's side\), and this one plays none/);
});

test('every refusal of the file, each named', () => {
  const cases: [string, string, RegExp][] = [
    ['not JSON', '{', /^not JSON/],
    ['an array', '[]', /^not a JSON object/],
    ['another version', lessonText({ version: 2 }), /^version must be 1, found 2/],
  ];
  for (const [what, text, re] of cases) assert.match(errorsOf(parseLesson(text, WHERE))[0] ?? '', re, what);
  const head: [Record<string, unknown>, RegExp][] = [
    [{ extra: 1 }, /^unknown field extra$/],
    [{ id: 'Bad Id' }, /^id must be/],
    [{ id: 'other' }, /^says it is lesson other, not bishop-out-first$/],
    [{ study: 'x' }, /^study must be a study id$/],
    [{ study: 'Rep2Othr' }, /^says it is of study Rep2Othr, not Rep1Jobv$/],
    [{ chapter: 7 }, /^chapter must be a chapter id$/],
    [{ title: '' }, /^title must be/],
    [{ title: 'x'.repeat(121) }, /^title must be/],
    [{ summary: ' ' }, /^summary must be/],
    [{ side: 'both' }, /^side must be/],
    [{ anchors: [] }, /^anchors must be/],
    [{ anchors: ['not a key'] }, /^anchors must be/],
    [{ source: '' }, /^source must be/],
    [{ created: '2026-13-01' }, /^created must be a day/],
    [{ steps: [] }, /^steps must be a list of 1 to 80 steps$/],
    [{ steps: Array.from({ length: 81 }, () => ({ text: 'x' })) }, /^steps must be a list/],
  ];
  for (const [over, re] of head) assert.ok(errorsOf(read(over)).some((e) => re.test(e)), `${JSON.stringify(over).slice(0, 60)}: ${errorsOf(read(over)).join('; ')}`);
  const step: [unknown, RegExp][] = [
    ['x', /^steps\[0\]: not an object$/],
    [{ text: 'x', arrow: ['Gc1f4'] }, /unknown field arrow$/],
    [{ fen: 'nope', text: 'x' }, /fen is not a legal position/],
    [{ moves: '', text: 'x' }, /moves must be SAN moves/],
    [{ moves: '1. e4 e4', text: 'x' }, /moves: e4 is not a legal move/],
    [{ move: 'e4 e5', text: 'x' }, /move must be one SAN move/],
    [{ move: 'Ke2', text: 'x' }, /move: Ke2 is not a legal move/],
    [{ text: '' }, /text must be a text/],
    [{ text: 'x'.repeat(1001) }, /text must be a text/],
    [{ text: 'x', speech: '' }, /speech must be a text/],
    [{ text: 'x', arrows: 'Gc1f4' }, /arrows must be a list/],
    [{ text: 'x', arrows: ['Xc1f4'] }, /arrows: "Xc1f4" is not/],
    [{ text: 'x', arrows: ['Gc1c1'] }, /arrows: "Gc1c1" is not/],
    [{ text: 'x', circles: ['Gc9'] }, /circles: "Gc9" is not/],
    [{ text: 'x', highlight: ['z9'] }, /highlight must be a list of squares/],
    [{ text: 'x', dim: ['e4'] }, /dim: no piece on e4/],
    [{ text: 'x', hide: ['e4'] }, /hide: no piece on e4/],
    [{ text: 'x', dim: ['e2'], focus: ['e2'] }, /dim and focus can not both be given/],
    [{ move: 'e4', text: 'x', hide: ['e4'] }, /hide: e4 holds the piece just moved/],
    [{ text: 'x', ask: [] }, /ask must be an object/],
    [{ text: 'x', ask: { moves: ['e4'], why: 'x' } }, /ask: unknown field why/],
    [{ move: 'e4', text: 'x', ask: { moves: ['e5'] } }, /ask: a "your move" step plays no move of its own/],
    [{ text: 'x', hide: ['a1'], ask: { moves: ['e4'] } }, /ask: a "your move" step hides no piece/],
    [{ text: 'x', ask: { moves: [] } }, /ask: moves must be a list of SAN moves/],
    [{ text: 'x', ask: { moves: ['e5'] } }, /ask: e5 is not a legal move/],
    [{ text: 'x', ask: { moves: ['e4', 'e2e4'] } }, /ask: e4 twice/],
    [{ text: 'x', ask: { moves: ['e4'], hint: '' } }, /ask: hint must be a text/],
    [{ text: 'x', ask: { moves: ['e4'], wrong: [] } }, /ask: wrong must be an object/],
    [{ text: 'x', ask: { moves: ['e4'], wrong: { e5: 'no' } } }, /ask: wrong: e5 is not a legal move/],
    [{ text: 'x', ask: { moves: ['e4'], wrong: { e4: 'no' } } }, /ask: wrong: e4 is one of the right moves/],
    [{ text: 'x', ask: { moves: ['e4'], wrong: { d4: '' } } }, /ask: wrong: d4's answer must be a text/],
  ];
  for (const [s, re] of step) {
    const errors = errorsOf(steps([s]));
    assert.ok(errors.some((e) => re.test(e)), `${JSON.stringify(s)}: ${errors.join('; ')}`);
  }
  // A step's problem stops the reading there: the next steps go on from its end.
  assert.deepEqual(errorsOf(steps([{ text: 'x', move: 'Ke2' }, { text: '' }])), ['steps[0]: move: Ke2 is not a legal move in rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1']);
  // Several head problems are all named.
  assert.equal(errorsOf(read({ title: '', summary: '', side: 'x' })).length, 3);
});

test('the board: hidden and dimmed pieces taken off its position, the dimmed drawn faded', () => {
  const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  assert.equal(fenWithout(start, ['a1', 'e8']), 'rnbq1bnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w KQkq - 0 1');
  assert.equal(fenWithout(start, []), start);
  assert.deepEqual(piecesOn(start, ['a1', 'e8', 'e4']), [
    { square: 'a1', role: 'rook', color: 'white' },
    { square: 'e8', role: 'king', color: 'black' },
  ]);
});

test('"your move": graded by UCI, a wrong move with its own answer, castling dropped on the rook read as the king’s', () => {
  const l = lesson();
  const ask = l.steps[3]!;
  assert.deepEqual(gradeAsk(ask, 'e2e3'), { kind: 'right', move: { san: 'e3', uci: 'e2e3' } });
  assert.deepEqual(gradeAsk(ask, 'g2g4'), { kind: 'wrong', san: 'g4', text: '4. g4 drops a pawn: 4...Nxg4.' });
  assert.deepEqual(gradeAsk(ask, 'g1f3'), { kind: 'wrong', san: 'Nf3' });
  assert.deepEqual(gradeAsk(l.steps[0]!, 'e2e3'), { kind: 'wrong', san: 'e2e3' });
  const castle = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
  assert.equal(boardUci(castle, 'e1', 'h1'), 'e1g1');
  assert.equal(boardUci(castle, 'e1', 'g1'), 'e1g1');
  assert.equal(boardUci(castle, 'e1', 'e3'), undefined);
  assert.equal(boardUci('8/P6k/8/8/8/8/8/K7 w - - 0 1', 'a7', 'a8', 'knight'), 'a7a8n');
});

test('the path, the study’s deletion and validate-data', () => {
  assert.deepEqual(classifyPath(lessonPath('Rep1Jobv', 'bishop-out-first')), { kind: 'lesson', sid: 'Rep1Jobv', id: 'bishop-out-first' });
  assert.deepEqual(classifyPath('lessons/Rep1Jobv/Bad.json'), { kind: 'other' });
  assert.deepEqual(classifyPath('lessons/Rep1Jobv/a/b.json'), { kind: 'other' });
  assert.deepEqual([...deleteStudy('Rep1Jobv', ['lessons/Rep1Jobv/x.json', 'lessons/Rep2Othr/x.json', 'studies/Rep1Jobv/study.json']).keys()].sort(), ['lessons/Rep1Jobv/x.json', 'studies/Rep1Jobv/study.json']);

  const files = readTree(join(import.meta.dirname, '../../../fixtures/data-repo'));
  const sid = (([...files.keys()].map((p) => classifyPath(p)).find((w) => w.kind === 'study') as { sid: string }).sid);
  const cid = ([...files.keys()].map((p) => classifyPath(p)).find((w) => w.kind === 'chapter' && w.sid === sid) as { cid: string }).cid;
  assert.deepEqual(validateDataRepo(files), { errors: [], warnings: [] });
  const path = lessonPath(sid, 'bishop-out-first');
  files.set(path, lessonText({ study: sid, chapter: cid }));
  assert.deepEqual(validateDataRepo(files), { errors: [], warnings: [] });
  files.set(path, lessonText({ study: sid }));
  assert.deepEqual(validateDataRepo(files).warnings.map((w) => w.message), [`chapter Ch1Jobav isn't in study ${sid}: the lesson shows on the study's list, not by its chapter`]);
  files.set(path, lessonText({ study: sid, chapter: cid, title: '' }));
  assert.deepEqual(validateDataRepo(files).errors.map((e) => e.message), ["this version can't read it as a lesson (title must be a text of 1 to 120 characters): the app doesn't show it, and never rewrites the file"]);
  files.delete(path);
  files.set(lessonPath('Rep9None', 'x'), lessonText({ study: 'Rep9None', id: 'x' }));
  assert.deepEqual(validateDataRepo(files).warnings.map((w) => w.message), ["study Rep9None isn't in the repo: the lesson is never shown"]);
});

const base = { v: 1 as const, t: '2026-12-20T10:00:00.000Z' };
const card = lessonCard('Rep1Jobv', 'bishop-out-first');

test('the lesson events: written and read back; refused when they are not one', () => {
  assert.equal(card, 'n|Rep1Jobv|bishop-out-first');
  assert.deepEqual(parseLessonCard(card), { sid: 'Rep1Jobv', id: 'bishop-out-first' });
  assert.equal(parseLessonCard('i|Rep1Jobv|x'), undefined);
  const events: KnownEvent[] = [
    { ...base, n: 1, k: 'lesson', card, a: 'start' },
    { ...base, n: 2, k: 'lesson', card, a: 'move', s: 3, ok: false, u: 'c3b5' },
    { ...base, n: 3, k: 'lesson', card, a: 'done', m: 1 },
  ];
  const text = events.map(formatEvent);
  assert.equal(text[1], '{"v":1,"n":2,"t":"2026-12-20T10:00:00.000Z","k":"lesson","card":"n|Rep1Jobv|bishop-out-first","a":"move","s":3,"ok":false,"u":"c3b5"}');
  const bad = [
    '{"v":1,"n":4,"t":"2026-12-20T10:00:00.000Z","k":"lesson","card":"n|bad|x","a":"start"}',
    '{"v":1,"n":5,"t":"2026-12-20T10:00:00.000Z","k":"lesson","card":"n|Rep1Jobv|x","a":"seen"}',
    '{"v":1,"n":6,"t":"2026-12-20T10:00:00.000Z","k":"lesson","card":"n|Rep1Jobv|x","a":"move","s":-1,"ok":true}',
    '{"v":1,"n":7,"t":"2026-12-20T10:00:00.000Z","k":"lesson","card":"n|Rep1Jobv|x","a":"move","s":1}',
    '{"v":1,"n":8,"t":"2026-12-20T10:00:00.000Z","k":"lesson","card":"n|Rep1Jobv|x","a":"move","s":1,"ok":true,"u":"e9"}',
    '{"v":1,"n":9,"t":"2026-12-20T10:00:00.000Z","k":"lesson","card":"n|Rep1Jobv|x","a":"done","m":-2}',
  ];
  const { lines, problems } = parseLog([...text, ...bad].join('\n'));
  assert.deepEqual(lines.map((l) => l.event?.k), ['lesson', 'lesson', 'lesson']);
  assert.deepEqual(lines.map((l) => formatEvent(l.event!)), text);
  assert.deepEqual(problems.map((p) => p.reason), [
    'card must be a lesson (n|<sid>|<lesson id>)',
    'a must be start, done or move',
    's must be a step index',
    'ok must be true or false',
    'u must be a move in UCI',
    'm must be a count',
  ]);
});

const DAY = 86_400_000;
const T0 = Date.parse('2026-12-20T10:00:00.000Z');
function eventsAt(list: [number, Record<string, unknown>][]) {
  const lines = list.map(([t, e], i) => formatEvent({ v: 1, n: i + 1, t: new Date(t).toISOString(), k: 'lesson', card, ...e } as KnownEvent)).join('\n');
  return toDeviceEvents('Dev1Test', parseLog(lines).lines);
}

test('progress: new, started, done and due again on the ladder; a miss starts it again at 3 days', () => {
  assert.equal(lessonProgress([], T0).mark, 'new');
  assert.equal(lessonProgress(eventsAt([[T0, { a: 'start' }]]), T0).mark, 'started');
  const once = eventsAt([[T0, { a: 'start' }], [T0, { a: 'move', s: 3, ok: true }], [T0, { a: 'done', m: 0 }]]);
  const p = lessonProgress(once, T0 + DAY);
  assert.equal(p.mark, 'done');
  assert.equal(p.dueAt, T0 + 3 * DAY);
  assert.equal(p.answers.get(3), true);
  assert.equal(markWords(p, T0 + DAY), 'done · again in 2 days');
  assert.equal(lessonProgress(once, T0 + 3 * DAY).mark, 'due');
  // Clean twice in a row: 10 days; three: 30; four and on: 90.
  const clean = (n: number) => eventsAt(Array.from({ length: n }, (_, i) => [T0 + i * DAY, { a: 'done', m: 0 }] as [number, Record<string, unknown>]));
  assert.equal(lessonProgress(clean(2), T0).dueAt, T0 + DAY + 10 * DAY);
  assert.equal(lessonProgress(clean(3), T0).dueAt, T0 + 2 * DAY + 30 * DAY);
  assert.equal(lessonProgress(clean(5), T0).dueAt, T0 + 4 * DAY + 90 * DAY);
  // A finish with a miss: 3 days again, and the ladder starts over.
  const missed = eventsAt([[T0, { a: 'done', m: 0 }], [T0 + DAY, { a: 'done', m: 0 }], [T0 + 2 * DAY, { a: 'done', m: 2 }]]);
  assert.equal(lessonProgress(missed, T0).dueAt, T0 + 2 * DAY + 3 * DAY);
  assert.equal(lessonProgress(missed, T0).lastMisses, 2);
});

test('where lessons show: by an anchor among a line’s positions; the newest first; new and due across studies', () => {
  const a = lesson();
  const b: Lesson = { ...a, id: 'older', title: 'Older', created: '2026-12-01', anchors: ['8/8/8/8/8/8/8/K6k w - -' as never] };
  assert.deepEqual(lessonsAt([a, b], new Set([AFTER_E6])).map((l) => l.id), ['bishop-out-first']);
  assert.deepEqual(lessonsAt([a, b], new Set(['x'])), []);
  assert.deepEqual(lessonOrder([b, a]).map((l) => l.id), ['bishop-out-first', 'older']);
  const marks = new Map([['bishop-out-first', 'new'], ['older', 'due']]);
  const w = lessonsWaiting([a, b], (l) => ({ mark: marks.get(l.id) as 'new', finished: 0, answers: new Map() }), new Set([a]));
  assert.deepEqual([w.fresh, w.due, w.later].map((x) => x.map((l) => l.id)), [['bishop-out-first'], ['older'], []]);
});

test('the player: forward waits at "your move" until right or shown; a dot goes no further; the pass finished at the end', () => {
  const l = lesson();
  let s = startPlayer();
  s = forward(l, forward(l, forward(l, s)));
  assert.equal(s.at, 3);
  assert.equal(canForward(l, s), false);
  assert.equal(forward(l, s).at, 3);
  assert.equal(goTo(l, startPlayer(), 4).at, 3);
  // A wrong move first: kept as the first try; then the right one.
  let r = answer(l, s, 'g2g4');
  assert.equal(r.first, true);
  assert.equal(r.verdict.kind, 'wrong');
  r = answer(l, r.state, 'e2e3');
  assert.equal(r.first, false);
  assert.equal(r.verdict.kind, 'right');
  s = r.state;
  assert.deepEqual(s.asks.get(3), { tries: 2, firstOk: false, firstUci: 'g2g4', solved: true, shown: false });
  assert.equal(misses(s), 1);
  // Solved: the board shows the answer played, and the lesson goes on.
  assert.deepEqual(boardAt(l.steps[3]!, s.asks.get(3)), { fen: l.steps[3]!.end, lastMove: ['e2', 'e3'] });
  assert.equal(boardAt(l.steps[3]!, undefined).fen, l.steps[3]!.shown);
  assert.equal(finished(l, s), false);
  s = forward(l, s);
  assert.equal(finished(l, s), true);
  assert.equal(back(s).at, 3);
  // Shown before any try: a miss; right the first try: none.
  assert.equal(misses(reveal(goTo(l, startPlayer(), 3))), 1);
  assert.equal(misses(answer(l, goTo(l, startPlayer(), 3), 'e2e3').state), 0);
  assert.equal(canForward(l, reveal(goTo(l, startPlayer(), 3))), true);
  // Play's rest: longer for more words and a move, by the pace.
  assert.ok(stepMs(l.steps[1]!, 'slow') > stepMs(l.steps[1]!, 'normal') && stepMs(l.steps[1]!, 'normal') > stepMs(l.steps[1]!, 'fast'));
  assert.ok(stepMs(l.steps[1]!, 'normal') > stepMs({ ...l.steps[1]!, move: undefined } as never, 'normal'));
});

test('show and grade’s two keys (§5.336): on and back, a "your move" shown and told, over at the end', () => {
  const l = lesson();
  let s = startPlayer();
  assert.equal(press(l, s, 'wrong').state.at, 0);
  s = press(l, press(l, s, 'next').state, 'next').state;
  assert.equal(s.at, 2);
  assert.equal(press(l, s, 'wrong').state.at, 1);
  const ask = press(l, s, 'next').state;
  assert.equal(ask.at, 3);

  // Shown first: the board has the answer, and the lesson waits for the word on it, a dot and ▶ too.
  const shown = press(l, ask, 'next');
  assert.equal(shown.told, undefined);
  assert.equal(shown.showed, true);
  assert.equal(shown.state.at, 3);
  assert.equal(boardAt(l.steps[3]!, shown.state.asks.get(3)).fen, l.steps[3]!.end);
  assert.equal(canForward(l, shown.state), false);
  assert.equal(goTo(l, shown.state, 4).at, 3);
  // Known: on to the next step, no miss. Then the last step: pressed on, it is over.
  const knew = press(l, shown.state, 'next');
  assert.equal(knew.told, true);
  assert.equal(knew.state.at, 4);
  assert.deepEqual(knew.state.asks.get(3), { tries: 0, solved: false, shown: true, firstOk: true });
  assert.equal(misses(knew.state), 0);
  assert.equal(finished(l, knew.state), true);
  assert.equal(press(l, knew.state, 'next').over, true);
  // Back to it: told already, so 2 only goes on and 4 only goes back.
  const again = press(l, knew.state, 'wrong').state;
  assert.equal(again.at, 3);
  assert.deepEqual([press(l, again, 'next').told, press(l, again, 'next').state.at, press(l, again, 'wrong').state.at], [undefined, 4, 2]);
  // Missed after it was shown: on at once.
  const missed = press(l, shown.state, 'wrong');
  assert.deepEqual([missed.told, missed.state.at, misses(missed.state)], [false, 4, 1]);
  // Missed before it was shown: shown, and it stays to be read.
  const gaveUp = press(l, ask, 'wrong');
  assert.deepEqual([gaveUp.told, gaveUp.showed, gaveUp.state.at, misses(gaveUp.state)], [false, true, 3, 1]);
  assert.equal(press(l, gaveUp.state, 'next').state.at, 4);
  // A wrong move tried first was the word: shown, nothing more to tell.
  const tried = press(l, answer(l, ask, 'g2g4').state, 'next');
  assert.deepEqual([tried.told, tried.showed, canForward(l, tried.state), misses(tried.state)], [undefined, true, true, 1]);
});

test('a "your move" as the last step: finished only once told', () => {
  const r = steps((lessonJson()['steps'] as unknown[]).slice(0, 4));
  assert.ok(r.ok);
  const shown = press(r.value, goTo(r.value, startPlayer(), 3), 'next').state;
  assert.equal(finished(r.value, shown), false);
  assert.equal(finished(r.value, press(r.value, shown, 'next').state), true);
});

test('the words spoken: a step’s own speech, else its text with SAN read as words', () => {
  assert.equal(spokenText('3. Bf4', 'Bishop f4.'), 'Bishop f4.');
  assert.equal(sayMoves('After 5...Nh5 6. Bxf4 exf4+ and O-O, then O-O-O#'), 'After Knight h5 Bishop takes f4 e takes f4 check and castles, then castles long');
  assert.equal(sayMoves('e8=Q+ wins; Nbd7 holds; Rxe1# ends it.'), 'e8 promotes to Queen check wins; Knight b d7 holds; Rook takes e1 mate ends it.');
  assert.equal(sayMoves('2 of 5 reviews, move 12.'), '2 of 5 reviews, move 12.');
  assert.deepEqual(Object.keys(lessonJson()).sort(), ['anchors', 'chapter', 'created', 'id', 'side', 'source', 'steps', 'study', 'summary', 'title', 'version']);
});

test('where he trains: a lesson that teaches a move he missed since a time, by the right move’s repertoire card', () => {
  const l = lesson();
  const card = `r|${AFTER_E6}|e2e3`;
  const review = (n: number, t: number, g: number) => toDeviceEvents('Dev1Test', parseLog(formatEvent({ v: 1, n, t: new Date(t).toISOString(), k: 'review', card, g } as KnownEvent)).lines);
  const of = (events: ReturnType<typeof review>) => (c: string) => (c === card ? events : []);
  assert.deepEqual(lessonsForMisses([l], of(review(1, T0, 1)), T0 - DAY, positionKey).map((x) => x.id), ['bishop-out-first']);
  // Graded Good, or missed before the time: not named.
  assert.deepEqual(lessonsForMisses([l], of(review(1, T0, 3)), T0 - DAY, positionKey), []);
  assert.deepEqual(lessonsForMisses([l], of(review(1, T0 - 2 * DAY, 1)), T0 - DAY, positionKey), []);
});

// ---- Idea lessons (PLAN.md §5.311)

const deckChapter = (cid: string, text: string) => {
  const r = parseChapterFile(text, cid);
  if (!r.ok) throw new Error(r.reason);
  return r.chapter;
};
const ideaE3 = readIdea(DECK_SID, deckChapter(CARD_E3, CARD_E3_TEXT))!;
const ideaD4 = readIdea(DECK_SID, deckChapter(CARD_D4, CARD_D4_TEXT))!;
const ideaLesson = (over: Record<string, unknown> = {}): Lesson => {
  const r = parseLesson(lessonText({ cards: [`${DECK_SID}/${CARD_E3}`], ...over }));
  if (!r.ok) throw new Error(r.errors.join('; '));
  return r.value;
};

test('an idea lesson: the cards it names, read and refused; no ladder; its new ones not named on the home', () => {
  assert.deepEqual(lesson().cards, []);
  assert.equal(isIdeaLesson(lesson()), false);
  const l = ideaLesson({ cards: [`${DECK_SID}/${CARD_E3}`, `${DECK_SID}/${CARD_D4}`] });
  assert.deepEqual(l.cards, [{ sid: DECK_SID, cid: CARD_E3 }, { sid: DECK_SID, cid: CARD_D4 }]);
  assert.equal(isIdeaLesson(l), true);
  assert.deepEqual(errorsOf(read({ cards: [] })), ['cards must be a list of 1 to 12 idea cards, each "<deck study id>/<chapter id>"']);
  assert.deepEqual(errorsOf(read({ cards: 'Deck1Ide/Card1Ide' })), ['cards must be a list of 1 to 12 idea cards, each "<deck study id>/<chapter id>"']);
  assert.deepEqual(errorsOf(read({ cards: Array.from({ length: 13 }, (_, i) => `${DECK_SID}/Card${String(i).padStart(4, '0')}`) })), ['cards must be a list of 1 to 12 idea cards, each "<deck study id>/<chapter id>"']);
  assert.deepEqual(errorsOf(read({ cards: [DECK_SID, `${DECK_SID}/${CARD_E3}/x`, `${DECK_SID}/${CARD_E3}`, `${DECK_SID}/${CARD_E3}`] })), [
    `cards: "${DECK_SID}" is not "<deck study id>/<chapter id>"`,
    `cards: "${DECK_SID}/${CARD_E3}/x" is not "<deck study id>/<chapter id>"`,
    `cards: ${DECK_SID}/${CARD_E3} twice`,
  ]);

  // No ladder: once finished it is done, never due again; its cards are its spaced review.
  const once = eventsAt([[T0, { a: 'start' }], [T0, { a: 'done', m: 1 }]]);
  const p = lessonProgress(once, T0 + 400 * DAY, false);
  assert.deepEqual([p.mark, p.dueAt, p.finished, p.lastMisses], ['done', undefined, 1, 1]);
  assert.equal(markWords(p, T0 + 400 * DAY), 'done');
  assert.equal(lessonProgress(eventsAt([[T0, { a: 'start' }]]), T0, false).mark, 'started');
  assert.equal(lessonProgress(once, T0 + 400 * DAY).mark, 'due');

  // The home: named are the new ones made from his misses; an idea lesson, and one on moves he never missed, wait for their line.
  const other: Lesson = { ...l, id: 'idea-2', study: 'Rep2Othr' };
  const mine = lesson();
  const w = lessonsWaiting([mine, l, { ...mine, id: 'a-plan' }, other], () => ({ mark: 'new', finished: 0, answers: new Map() }), new Set([mine, l]));
  assert.deepEqual(w.fresh.map((x) => x.id), ['bishop-out-first']);
  assert.deepEqual(w.later.map((x) => x.id).sort(), ['a-plan', 'bishop-out-first', 'idea-2'].sort());
});

test('the idea cards a lesson teaches: by name, or by an anchor at the card’s position; the course’s order', () => {
  const miss = lesson(); // anchored at the first card's position, naming none
  const named = ideaLesson({ id: 'idea-2-e3', anchors: ['8/8/8/8/8/8/8/K6k w - -'] });
  const both = ideaLesson({ id: 'idea-14b-all', cards: [`${DECK_SID}/${CARD_D4}`, `${DECK_SID}/${CARD_E3}`] });
  const e3 = cardRef(ideaE3);
  const d4 = cardRef(ideaD4);
  assert.deepEqual(e3, { sid: DECK_SID, cid: CARD_E3, keys: [AFTER_E6] });
  assert.deepEqual([namesCard(miss, e3), teachesCard(miss, e3), teachesCard(miss, d4)], [false, true, false]);
  assert.deepEqual([namesCard(named, e3), teachesCard(named, e3), teachesCard(named, d4)], [true, true, false]);
  // Those naming the card first, in the course's order (numbers read as numbers), then those at its position.
  assert.deepEqual(lessonsForCard([miss, both, named], e3).map((l) => l.id), ['idea-2-e3', 'idea-14b-all', 'bishop-out-first']);
  assert.deepEqual(lessonsForCard([miss, both, named], d4).map((l) => l.id), ['idea-14b-all']);
  assert.deepEqual(ideaLessonOrder([both, { ...named, id: 'idea-14c-x' }, named, { ...named, id: 'idea-10-x' }]).map((l) => l.id), ['idea-2-e3', 'idea-10-x', 'idea-14b-all', 'idea-14c-x']);
  assert.deepEqual(ideaLessonsFirst([miss, both, named]).map((l) => l.id), ['idea-2-e3', 'idea-14b-all', 'bishop-out-first']);
  // A lesson's cards among a deck (its order), and the ones it names that the deck lacks (not enrolled).
  assert.deepEqual(cardsOfLesson(both, [ideaE3, ideaD4]).map((i) => i.cid), [CARD_E3, CARD_D4]);
  assert.deepEqual(cardsOfLesson(miss, [ideaD4, ideaE3]).map((i) => i.cid), [CARD_E3]);
  assert.deepEqual(cardsNotIn(both, [ideaE3]), [{ sid: DECK_SID, cid: CARD_D4 }]);
  assert.deepEqual(cardsNotIn(both, [ideaE3, ideaD4]), []);
  // A rule's pool: the card scheduled is the rule's, found by any of its positions.
  const pool = poolOf(ideaD4, [{ ...ideaE3, cid: 'PoolChap' }]);
  assert.deepEqual(cardRef(pool.pool![1]!), { sid: DECK_SID, cid: CARD_D4, keys: [positionKey(ideaD4.fen), AFTER_E6] });
  assert.equal(teachesCard(miss, cardRef(pool)), true);
});

test('validate-data: an idea lesson’s card the repo lacks is a warning', () => {
  const files = readTree(join(import.meta.dirname, '../../../fixtures/data-repo'));
  const sid = (([...files.keys()].map((p) => classifyPath(p)).find((w) => w.kind === 'study') as { sid: string }).sid);
  const cid = ([...files.keys()].map((p) => classifyPath(p)).find((w) => w.kind === 'chapter' && w.sid === sid) as { cid: string }).cid;
  for (const [p, t] of deckFiles()) files.set(p, t);
  const path = lessonPath(sid, 'bishop-out-first');
  const ofLesson = () => {
    const r = validateDataRepo(files);
    return { errors: r.errors, warnings: r.warnings.filter((w) => w.path === path).map((w) => w.message) };
  };
  files.set(path, lessonText({ study: sid, chapter: cid, cards: [`${DECK_SID}/${CARD_E3}`] }));
  assert.deepEqual(ofLesson(), { errors: [], warnings: [] });
  files.set(path, lessonText({ study: sid, chapter: cid, cards: [`${DECK_SID}/Card9Non`, 'Deck9Non/Card1Ide'] }));
  assert.deepEqual(ofLesson().warnings, [
    `idea card ${DECK_SID}/Card9Non isn't in the repo: the lesson is offered on no card for it`,
    "idea card Deck9Non/Card1Ide isn't in the repo: the lesson is offered on no card for it",
  ]);
});

test('a lesson across chapters (§5.327): read, refused when not true, and not named on the home as one of his misses', () => {
  assert.equal(lesson().general, undefined);
  const marked = read({ general: true });
  assert.ok(marked.ok);
  const general = marked.value;
  assert.equal(general.general, true);
  assert.deepEqual(errorsOf(read({ general: false })), ['general must be true (or left out)']);
  const branch = lesson();
  const waiting = lessonsWaiting([general, branch], () => ({ mark: 'new', finished: 0, answers: new Map() }), new Set([general, branch]));
  assert.deepEqual([waiting.fresh, waiting.later, waiting.due], [[branch], [general], []]);
});
