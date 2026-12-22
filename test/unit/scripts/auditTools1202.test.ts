// PLAN.md §5.245: what the batches of 2026-12-02 found wrong in the tools (answers-2026-12-02, branch-oo-h4,
// idea-card-h4, the coordinator's shallow clone). Practical's early "complete" is in test/unit/core/explorer/
// unvalued.test.ts. Lines of his 1.Nc3 repertoire, which may be quoted here. Each with a control.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { chapterFileText } from '../../../src/core/pgn/write.ts';
import type { Chapter } from '../../../src/core/study/model.ts';
import { graftComments } from '../../../scripts/audit/commentlines.ts';
import { gateOf, gateWords, type GateCommit } from '../../../scripts/audit/gate.ts';
import { scratchDirtyWords } from '../../../scripts/audit/lock.ts';
import { reasonIn, siblingFindings } from '../../../scripts/audit/siblings.ts';
import { classOf, type MoveRow } from '../../../scripts/audit/difficulty.ts';
import { judgeCheck, judgeCheckText, judgeRows, shownVerdict } from '../../../scripts/audit/judge.ts';
import { lineOf, nodeAtSans, sansOf } from '../../../scripts/audit/study.ts';

const SID = 'Study001';
const DECK = 'Deck0001';
const chapterOf = (moves: string, id = 'chMain01', name = 'Main'): Chapter => {
  const p = parseChapterFile(`[Event "Test: ${name}"]\n[StudyName "Test"]\n[ChapterName "${name}"]\n[Orientation "white"]\n\n${moves} *\n`, id);
  if (!p.ok) throw new Error(p.reason);
  return p.chapter;
};

/* ---- siblings: the two reasons of his comment at 7. h4 (branch-oo-h4) ---- */

const H4 = '1. Nc3 d5 2. d4 e6 3. Bf4 Bb4 4. e3 Bxc3+ 5. bxc3 Nf6 6. Bd3 O-O 7. h4';
const HIS = 'The h-pawn runs to h5 and h6. If Black stops it with ...h6, g4 is our first option. If g4 isn\'t available, another key idea is Qf3 -> Qg3. Keep an eye out for a greek gift if the knight leaves f6.';
const findingsOf = (moves: string) => {
  const g = graftComments(chapterOf(moves), []);
  return siblingFindings({ chapter: g.chapter, origin: g.origin, prefix: [], chapters: [g.chapter], games: () => undefined, reach: () => Number.NaN });
};

test('siblings: "If Black stops it with ...h6, g4 is our first option." is the reason for 8. g4; the Greek gift sentence is shown, not counted', () => {
  const f = findingsOf(`${H4} { ${HIS} } 7... Nc6 (7... Ne4 8. Nf3) (7... h6 8. g4) (7... Nbd7 8. h5) (7... c5 8. h5) 8. h5`);
  const by = new Map(f.map((x) => [x.reply.san, x]));
  assert.deepEqual([...by.keys()].sort(), ['Ne4', 'h6']);
  assert.equal(by.get('h6')!.reason?.sentence, 'If Black stops it with ...h6, g4 is our first option.');
  assert.equal(by.get('h6')!.reason?.how, `names h6 and g4, "first", in the comment at ${H4}`);
  // The second names no move: the reply in words only ("the knight leaves f6"), no move of ours, no word of cause.
  assert.equal(by.get('Ne4')!.reason, undefined);
  assert.equal(by.get('Ne4')!.maybe, 'Keep an eye out for a greek gift if the knight leaves f6.');
  assert.match(by.get('Ne4')!.maybeHow!, /^names Ne4 in words \("knight leaves f6"\), no move of ours and no word of cause, not counted$/);
});

test('reasonIn before the reply: the reply and our answer with a word of cause; controls', () => {
  // A list of answers says what, not why ("against" alone is no word of cause): still no reason.
  assert.equal(reasonIn('Against ...h6, g4; against ...Ne4, Nf3.', 'h5', 'h6', { ours: 'g4' }).reason, undefined);
  // Our answer named in a sentence that does not name the reply: not read for it.
  assert.equal(reasonIn('g4 is our first option. Against ...h6, be careful.', 'h5', 'h6', { ours: 'g4' }).reason, undefined);
  // Without `ours` (the comment on our answer itself): as before.
  assert.equal(reasonIn('If Black stops it with ...h6, g4 is our first option.', 'h5', 'h6').reason, undefined);
  // The words for another piece or square are not this reply.
  assert.equal(reasonIn('Keep an eye out for a greek gift if the knight leaves f6.', 'h5', 'Bd6', { ours: 'Nf3', piece: { role: 'bishop', from: 'e7' } }).maybe, undefined);
  assert.equal(reasonIn('Watch the f6-knight: once it moves, Bxh7+.', 'h5', 'Ne4', { ours: 'Nf3', piece: { role: 'knight', from: 'f6' } }).maybe, undefined);
  assert.equal(reasonIn('When the f6-knight moves, Bxh7+ comes.', 'h5', 'Ne4', { ours: 'Nf3', piece: { role: 'knight', from: 'f6' } }).maybe, 'When the f6-knight moves, Bxh7+ comes.');
});

/* ---- the gate in a shallow checkout ---- */

const NOW = Date.parse('2026-12-02T11:00:00Z');
const at = (hhmm: string) => Date.parse(`2026-12-02T${hhmm}:00Z`);
const c = (hash: string, hhmm: string, subject: string, files: string[]): GateCommit => ({ hash, at: at(hhmm), subject, body: '', author: 'him', files });

test('the gate: the commit where a shallow history is cut is never read as his edit', () => {
  // At the boundary every file reads as added: the training event "touched" every chapter file.
  const boundary = c('9c63c24aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '08:00', 'phone: 1 event', [`progress/x/2026-12-02.jsonl`, `studies/${SID}/chMain01.pgn`, `studies/${SID}/chSide01.pgn`]);
  const history = [c('bbbbbbb1', '10:50', 'session: asdf, batch', [`studies/${SID}/chMain01.pgn`]), boundary];
  // Control (the fault): read without the cut, the training event is his last edit of the chapter.
  assert.equal(gateOf(history, SID, ['chMain01'], NOW).by?.hash, '9c63c24');
  const g = gateOf(history, SID, ['chMain01'], NOW, new Set([boundary.hash]));
  assert.deepEqual([g.open, g.by, g.cut?.hash, g.cut?.minutes], [true, undefined, '9c63c24', 180]);
  assert.equal(gateWords(g), `OPEN: this checkout is shallow and its history is cut at 9c63c24, 180 min ago (what that commit changed is not known here; it is not read as his); no commit of his after it touched the chapter file studies/${SID}/chMain01.pgn`);
  // A cut inside the half hour: not known, so wait (or fetch deeper).
  const young = { ...boundary, at: at('10:45') };
  const w = gateOf([young], SID, [], NOW, new Set([young.hash]));
  assert.deepEqual([w.open, w.left], [false, 15]);
  assert.match(gateWords(w), /^WAIT 15 min \(until 11:15 UTC\): this checkout is shallow .*fetch deeper/);
  // Control: his own edit after the cut still holds the gate as before.
  const his = [c('ddddddd4', '10:40', 'desktop: 1 study file', [`studies/${SID}/chMain01.pgn`]), boundary];
  assert.deepEqual([gateOf(his, SID, ['chMain01'], NOW, new Set([boundary.hash])).open, gateOf(his, SID, ['chMain01'], NOW, new Set([boundary.hash])).by?.hash], [false, 'ddddddd']);
});

/* ---- scratch: the batch's own folder ---- */

test("scratch: the batch's own folder is not an uncommitted change worth a word; anything else is named", () => {
  assert.equal(scratchDirtyWords('?? notes/JX3v8kXM/batches/answers-2026-12-02/base.txt\n'), '');
  assert.equal(scratchDirtyWords(' M notes/JX3v8kXM/batches/x/steps.log\n?? notes/JX3v8kXM/batches/x/ops.json\n'), '');
  assert.equal(scratchDirtyWords('?? notes/JX3v8kXM/batches/x/base.txt\n M notes/JX3v8kXM/rules.md\n'), ' The checkout had uncommitted changes under studies/ or notes/ (notes/JX3v8kXM/rules.md): they are not in the clone.');
  assert.match(scratchDirtyWords(' M studies/a/1.pgn\n M studies/a/2.pgn\n M studies/a/3.pgn\n M studies/a/4.pgn\n'), /\(studies\/a\/1\.pgn, studies\/a\/2\.pgn, studies\/a\/3\.pgn, and 1 more\)/);
});

/* ---- the deck study's own lock, over a scratch data repo ---- */

const script = new URL('../../../scripts/audit/audit.ts', import.meta.url).pathname;
const baseEnv: NodeJS.ProcessEnv = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
delete baseEnv['REPWORKS_EXPLORER'];
const run = (...args: string[]) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: baseEnv });

test('lock, unlock, status and gate take the idea deck study: --deck, or --study <deck id>; its lock is its own', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-deck-'));
  try {
    const repo = join(dir, 'data');
    const file = (path: string, text: string) => {
      mkdirSync(join(repo, path, '..'), { recursive: true });
      writeFileSync(join(repo, path), text);
    };
    file('repworks.json', '{ "format": 1 }\n');
    file(`studies/${SID}/study.json`, `${JSON.stringify({ format: 1, id: SID, name: 'Test', kind: 'repertoire', chapters: ['chMain01'] })}\n`);
    file(`studies/${SID}/chMain01.pgn`, chapterFileText(chapterOf('1. Nc3 d5 2. d4 Nf6 3. Bf4', 'chMain01', 'chMain01')));
    file(`studies/${DECK}/study.json`, `${JSON.stringify({ format: 1, id: DECK, name: 'Ideas', kind: 'repertoire', chapters: ['card0001'] })}\n`);
    file(`studies/${DECK}/card0001.pgn`, chapterFileText(chapterOf('1. Nc3 d5 2. d4', 'card0001', 'card0001')));
    file(`notes/${SID}/audit.json`, `${JSON.stringify({ v: 1, study: SID, chapters: { chMain01: { depth: 4 } }, subtrees: {}, targets: {}, exceptions: [], flags: [], deck: { study: DECK, cards: 1 } }, null, 2)}\n`);
    spawnSync('git', ['init', '-q', repo], { env: baseEnv });
    spawnSync('git', ['-C', repo, 'add', '-A'], { env: baseEnv });
    const when = new Date(Date.now() - 300 * 60000).toISOString();
    spawnSync('git', ['-C', repo, 'commit', '-q', '-m', 'session: the studies'], { env: { ...baseEnv, GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when } });

    const st = run('status', repo, '--study', DECK, '--no-fetch');
    assert.equal(st.status, 0, st.stdout + st.stderr);
    assert.match(st.stdout, new RegExp(`^Ideas \\(${DECK}\\), the idea deck of ${SID}: a deck session may write`));
    assert.match(st.stdout, new RegExp(`The lock: none \\(the deck's own, notes/${DECK}/lock\\.json; a batch on ${SID} takes notes/${SID}/lock\\.json\\)`));
    // --deck from the audit study: the same study.
    const viaDeck = run('gate', repo, '--study', SID, '--deck', '--no-fetch');
    assert.equal(viaDeck.status, 0, viaDeck.stdout + viaDeck.stderr);
    assert.match(viaDeck.stdout, new RegExp(`any file under studies/${DECK}/ or review/${DECK}/`));
    const lock = run('lock', repo, '--study', SID, '--deck', '--session', 's1', '--for', 'card 13', '--no-push');
    assert.equal(lock.status, 0, lock.stdout + lock.stderr);
    assert.ok(existsSync(join(repo, `notes/${DECK}/lock.json`)), 'the deck has its own lock file');
    assert.ok(!existsSync(join(repo, `notes/${SID}/lock.json`)), "the audit study's lock is not taken");
    assert.match(lock.stdout, /The idea deck's own lock: a batch on Study001 is not held by it, nor this by theirs\./);
    // A batch on the audit study is not held by the deck's lock (control).
    const batch = run('lock', repo, '--study', SID, '--chapter', 'chMain01', '--session', 's2', '--for', 'batch', '--no-push');
    assert.equal(batch.status, 0, batch.stdout + batch.stderr);
    // Another session on the deck is.
    const other = run('lock', repo, '--study', DECK, '--session', 's3', '--for', 'card 14', '--no-push');
    assert.equal(other.status, 1, other.stdout + other.stderr);
    assert.equal(run('unlock', repo, '--study', DECK, '--no-push').status, 0);
    assert.ok(!existsSync(join(repo, `notes/${DECK}/lock.json`)));
    // --deck where audit.json names none: said.
    const none = run('status', repo, '--study', DECK, '--deck', '--no-fetch');
    assert.notEqual(none.status, 0);
    assert.match(none.stderr + none.stdout, /--deck: notes\/Deck0001\/audit\.json is missing, so no deck is named: Deck0001 is itself the deck of Study001\. Give status --study Study001 --deck, or --study Deck0001 without --deck \(the same lock\)/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/* ---- the two small ones the coordinator's notes carried ---- */

test('one reply, one reading: a reply drilled as unclear no longer reads `clickable` in its column (recut-small-chapters, fault 1)', () => {
  // 1. Nc3 d5 2. d4 g6 3. e4 dxe4 4. Nxe4 Bg7 5. Nf3 Bg4 6. Bc4 Nf6: the measure's verdict a line, Practical 5+ above every other move.
  const row = { verdict: 'clickable' as const, width: undefined, share: 0.21, next: [], hardest: undefined, drill: true, unclear: ['Practical has Neg5 14.7 above every other move asked (60.1 against Bb3 45.4) where the measure calls it easy'] };
  assert.equal(shownVerdict(row), 'drill: unclear (UNCLEAR, SO DRILLED)');
  // Control: the same reply not drilled reads as before.
  assert.equal(shownVerdict({ ...row, drill: false, unclear: [] }), 'clickable');
});

function chapter(movetext: string): Chapter {
  return chapterOf(movetext);
}
const rated = (expLoss: number) => ({ pFind: 0.3, expLoss, cls: classOf(expLoss), ours: 50, behind: 0, natural: [] });

test("a likely reply at a new line end shown with the walk's move: PRACTICAL NOT ASKED until Practical is asked there (recut-nf6-e6, fault 1)", () => {
  // The line ends at 2. c4; ...e6 (50%) is in no line, the walk's move after it is easy: shown in the comment with our move.
  const c = chapter('1. d4 d5 2. c4');
  const reply = { path: sansOf('1. d4 d5 2. c4 e6'), line: '1. d4 d5 2. c4 e6', share: 0.5, games: 500, reachAll: 0.0001, met: 'line end' as const, ours: 'Nc3' };
  const moves: MoveRow[] = [{ path: sansOf('1. d4 d5 2. c4 e6 3. Nc3'), line: '1. d4 d5 2. c4 e6 3. Nc3', ...rated(1) }];
  const judged = (practical: { line: string; candidates: { san: string; value: number }[] }[]) => judgeRows({ inv: { rows: [], unknown: [] }, hardest: new Map(), moves, beyond: [reply], has: (p) => nodeAtSans(c, p) !== undefined, next: (p) => nodeAtSans(c, p)?.node.children[0]?.san, lineOf: (p) => lineOf(c, p), practical });
  const rows = judged([]);
  const r = rows[0]!;
  assert.deepEqual([r.drill, r.verdict, r.noPractical], [false, 'clickable', 'Nc3']);
  const check = judgeCheck(rows, []);
  assert.equal(check.likely.length, 1);
  assert.ok(judgeCheckText(check, c).includes("; PRACTICAL NOT ASKED: Nc3 is the walk's (the engine's) move: audit.ts practical with it and the other candidates named before it is written"), judgeCheckText(check, c));
  // Control: Practical asked at that position: nothing said.
  const asked = judged([{ line: '1. d4 d5 2. c4 e6', candidates: [{ san: 'Nc3', value: 60 }, { san: 'Nf3', value: 58 }] }]);
  assert.equal(asked[0]!.noPractical, undefined);
  assert.ok(!judgeCheckText(judgeCheck(asked, []), c).includes('PRACTICAL NOT ASKED'));
});
