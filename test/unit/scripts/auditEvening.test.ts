// PLAN.md §5.244: the gate by chapter (the owner, 2026-12-01 21:07 UTC: "Yes, a batch may write to a chapter I'm not
// editing."), and the faults the batches of the evening of 2026-12-01 found in siblings, round, the inventory's stamp,
// the judge's word for a sentence, ends --prepared and lint's ORDER. Lines of his 1.Nc3 repertoire, which may be quoted
// here. Each with a control.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { chapterFileText } from '../../../src/core/pgn/write.ts';
import type { Chapter } from '../../../src/core/study/model.ts';
import { graftComments } from '../../../scripts/audit/commentlines.ts';
import { gateOf, gateWords, hisWordNote, withHisWord, type GateCommit } from '../../../scripts/audit/gate.ts';
import { shownVerdict, type JudgeRow } from '../../../scripts/audit/judge.ts';
import { moveWriter } from '../../../scripts/audit/moves.ts';
import { parseSteps } from '../../../scripts/audit/steps.ts';
import { lineKey, lineStamp, lineStamps, sansOf } from '../../../scripts/audit/study.ts';
import { inLine, rankSiblings, reasonIn, siblingCounts, siblingFindings, twins, twinText } from '../../../scripts/audit/siblings.ts';

const SID = 'Study001';
const chapterOf = (moves: string, id = 'chMain01', name = 'Main'): Chapter => {
  const p = parseChapterFile(`[Event "Test: ${name}"]\n[StudyName "Test"]\n[ChapterName "${name}"]\n[Orientation "white"]\n\n${moves} *\n`, id);
  if (!p.ok) throw new Error(p.reason);
  return p.chapter;
};

/* ---- the gate ---- */

const NOW = Date.parse('2026-12-01T21:30:00Z');
const at = (hhmm: string) => Date.parse(`2026-12-01T${hhmm}:00Z`);
const c = (hash: string, hhmm: string, subject: string, files: string[], body = ''): GateCommit => ({ hash, at: at(hhmm), subject, body, author: 'him', files });
/** Newest first, as git log gives them: his training on the phone, a session's push, his desktop on the main chapter, his edit of a small chapter. */
const HISTORY: GateCommit[] = [
  c('aaaaaaa1', '21:25', 'phone: 1 event', ['progress/QNcx9WfF/2026-12-01.jsonl']),
  c('bbbbbbb2', '21:20', 'session: asdf, recut: c5', [`studies/${SID}/chSide01.pgn`]),
  c('ccccccc3', '21:10', 'Recut', [`studies/${SID}/chSide01.pgn`], 'Claude-Session: https://claude.ai/code/x'),
  c('ddddddd4', '21:05', 'desktop: 1 study file', [`studies/${SID}/chMain01.pgn`]),
  c('eeeeeee5', '20:40', 'phone: 1 study file', [`studies/OtherSt1/chX.pgn`]),
  c('fffffff6', '20:30', 'desktop: 1 study file', [`studies/${SID}/chSide01.pgn`]),
  c('ggggggg7', '19:00', 'desktop: answers', [`review/${SID}/batch-4.json`]),
];

test('the gate: his last device commit that touched a file the batch would write; a training event never counts', () => {
  // The whole study: the main chapter's sync at 21:05, 25 minutes ago (the phone's training at 21:25 is not his edit).
  const whole = gateOf(HISTORY, SID, [], NOW);
  assert.deepEqual([whole.open, whole.by?.hash, whole.by?.file, whole.by?.minutes, whole.left, whole.until], [false, 'ddddddd', `studies/${SID}/chMain01.pgn`, 25, 5, '2026-12-01T21:35:00.000Z']);
  assert.equal(gateWords(whole), `WAIT 5 min (until 21:35 UTC): his last device commit that touched any file under studies/${SID}/ or review/${SID}/ is ddddddd ("desktop: 1 study file", studies/${SID}/chMain01.pgn), 25 min ago; a batch writes there 30 min after his last sync`);
  // A chapter he is not editing: his last commit there is an hour old; the sessions' commits there (by subject or trailer) are not his.
  const side = gateOf(HISTORY, SID, ['chSide01'], NOW);
  assert.deepEqual([side.open, side.by?.hash, side.by?.minutes, side.left], [true, 'fffffff', 60, 0]);
  assert.equal(gateWords(side), `OPEN: his last device commit that touched the chapter file studies/${SID}/chSide01.pgn is fffffff ("desktop: 1 study file", studies/${SID}/chSide01.pgn), 60 min ago`);
  // Several chapters: the newest of theirs.
  assert.equal(gateOf(HISTORY, SID, ['chSide01', 'chMain01'], NOW).by?.hash, 'ddddddd');
  // Control: only training events and another study's file in the history: open, and it says no commit of his touched it.
  const quiet = gateOf([HISTORY[0]!, HISTORY[4]!], SID, [], NOW);
  assert.deepEqual([quiet.open, quiet.by], [true, undefined]);
  assert.ok(gateWords(quiet).startsWith(`OPEN: no commit of his in the history this checkout holds touched any file under studies/${SID}/`));
  // Control: a review list he answered counts for the whole study, not for a chapter named.
  const review = [c('hhhhhhh8', '21:15', 'phone: 1 review file', [`review/${SID}/batch-4.json`])];
  assert.equal(gateOf(review, SID, [], NOW).open, false);
  assert.equal(gateOf(review, SID, ['chMain01'], NOW).open, true);
  // Exactly 30 minutes: open.
  assert.equal(gateOf([c('x', '21:00', 'desktop: 1 study file', [`studies/${SID}/chMain01.pgn`])], SID, [], NOW).open, true);
});

/* ---- the commands, over a scratch data repo ---- */

const script = new URL('../../../scripts/audit/audit.ts', import.meta.url).pathname;
const baseEnv: NodeJS.ProcessEnv = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
delete baseEnv['REPWORKS_EXPLORER'];
const run = (...args: string[]) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: baseEnv });

function repoWith(dir: string, chapters: Record<string, string>) {
  const repo = join(dir, 'data');
  const file = (path: string, text: string) => {
    mkdirSync(join(repo, path, '..'), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  file('repworks.json', '{ "format": 1 }\n');
  file(`studies/${SID}/study.json`, `${JSON.stringify({ format: 1, id: SID, name: 'Test', kind: 'repertoire', chapters: Object.keys(chapters) })}\n`);
  file(`notes/${SID}/audit.json`, `${JSON.stringify({ v: 1, study: SID, chapters: Object.fromEntries(Object.keys(chapters).map((k) => [k, { depth: 4 }])), subtrees: {}, targets: {}, exceptions: [], flags: [] }, null, 2)}\n`);
  for (const [id, moves] of Object.entries(chapters)) file(`studies/${SID}/${id}.pgn`, chapterFileText(chapterOf(moves, id, id)));
  const git = (...args: string[]) => spawnSync('git', ['-C', repo, ...args], { encoding: 'utf8', env: baseEnv });
  spawnSync('git', ['init', '-q', repo], { env: baseEnv });
  const commit = (message: string, minutesAgo = 120) => {
    git('add', '-A');
    const when = new Date(Date.now() - minutesAgo * 60000).toISOString();
    spawnSync('git', ['-C', repo, 'commit', '-q', '-m', message], { encoding: 'utf8', env: { ...baseEnv, GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when } });
  };
  return { repo, file, commit, git };
}

test('gate, status and lock read the gate by chapter: his edit of one chapter holds a batch on it, not on another', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-gate-'));
  try {
    const d = repoWith(dir, { chMain01: '1. Nc3 d5 2. d4 Nf6 3. Bf4', chSide01: '1. Nc3 d5 2. d4 c5 3. Bf4' });
    d.commit('session: the study', 300);
    // His desktop syncs the main chapter 10 minutes ago; the phone logs a training event a minute ago.
    d.file(`studies/${SID}/chMain01.pgn`, chapterFileText(chapterOf('1. Nc3 d5 2. d4 Nf6 3. Bf4 e6', 'chMain01', 'chMain01')));
    d.commit('desktop: 1 study file', 10);
    d.file('progress/x/2026-12-01.jsonl', '{}\n');
    d.commit('phone: 1 event', 1);
    const main = run('gate', d.repo, '--study', SID, '--chapter', 'chMain01', '--no-fetch');
    assert.equal(main.status, 3, main.stdout + main.stderr);
    assert.match(main.stdout, /^WAIT 20 min \(until \d\d:\d\d UTC\): his last device commit that touched the chapter file studies\/Study001\/chMain01\.pgn is [0-9a-f]{7} \("desktop: 1 study file"/);
    const side = run('gate', d.repo, '--study', SID, '--chapter', 'chSide01', '--no-fetch');
    assert.equal(side.status, 0, side.stdout + side.stderr);
    assert.match(side.stdout, /^OPEN: no commit of his in the history this checkout holds touched the chapter file studies\/Study001\/chSide01\.pgn/);
    // status names the gate and the commit; for the other chapter it is open.
    const st = run('status', d.repo, '--study', SID, '--no-fetch');
    assert.match(st.stdout, /nothing done: the gate: WAIT 20 min/);
    assert.match(run('status', d.repo, '--study', SID, '--chapter', 'chSide01', '--no-fetch').stdout, /The gate: OPEN/);
    // lock refuses on the chapter he is editing (exit 3, until when), takes it on the other.
    const refused = run('lock', d.repo, '--study', SID, '--chapter', 'chMain01', '--session', 's1', '--for', 'b', '--no-push');
    assert.equal(refused.status, 3, refused.stdout + refused.stderr);
    assert.match(refused.stdout, /^REFUSED: the gate is closed until \d\d:\d\d UTC \(20 min\)/);
    const taken = run('lock', d.repo, '--study', SID, '--chapter', 'chSide01', '--session', 's1', '--for', 'b', '--no-push');
    assert.equal(taken.status, 0, taken.stdout + taken.stderr);
    assert.match(taken.stdout, /The gate: OPEN/);
    // Control: released, then without --chapter the lock reads the whole study, his main chapter among it: refused.
    assert.equal(run('unlock', d.repo, '--study', SID, '--no-push').status, 0);
    const whole = run('lock', d.repo, '--study', SID, '--session', 's2', '--for', 'b', '--no-push');
    assert.equal(whole.status, 3, whole.stdout + whole.stderr);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/* ---- his word opens the gate (PLAN.md §5.280; the owner, 2026-12-11: "Is there still no way to "force open" the gate?") ---- */

const WORD = 'I have exited the app - the gate can open';

test('his word opens a closed gate when it is after his last edit; an older word opens nothing; an open gate is left alone', () => {
  const closed = gateOf(HISTORY, SID, [], NOW); // his desktop at 21:05, 25 min ago: closed until 21:35
  const after = withHisWord(closed, { text: WORD, at: '2026-12-01T21:12:00.000Z' });
  assert.equal(after.open, true);
  assert.equal(after.word?.waived, 5);
  assert.equal(gateWords(after), `OPEN BY HIS WORD: his word at 21:12 UTC ("${WORD}") is after his last edit (ddddddd at 21:05 UTC), so the gate opens before the 30 min; WAIT 5 min (until 21:35 UTC): his last device commit that touched any file under studies/${SID}/ or review/${SID}/ is ddddddd ("desktop: 1 study file", studies/${SID}/chMain01.pgn), 25 min ago; a batch writes there 30 min after his last sync`);
  assert.equal(hisWordNote(after), `the gate opened by his word at 2026-12-01T21:12:00.000Z, after his last device commit ddddddd at 2026-12-01T21:05:00.000Z, 5 min before the 30 min ended (2026-12-01T21:35:00.000Z): "${WORD}"`);
  // Control: said before his last edit (he edited after it), it opens nothing, both times named.
  const before = withHisWord(closed, { text: WORD, at: '2026-12-01T21:00:00.000Z' });
  assert.equal(before.open, false);
  assert.match(gateWords(before), /^WAIT 5 min .*; his word at 21:00 UTC \("I have exited the app - the gate can open"\) is not after his last edit \(ddddddd at 21:05 UTC\): it opens nothing$/);
  assert.equal(hisWordNote(before), undefined);
  // The same minute as his commit is not after it.
  assert.equal(withHisWord(closed, { text: WORD, at: '2026-12-01T21:05:00.000Z' }).open, false);
  // An open gate needs no word: nothing recorded.
  const open = gateOf(HISTORY, SID, ['chSide01'], NOW);
  assert.equal(withHisWord(open, { text: WORD, at: '2026-12-01T21:29:00.000Z' }), open);
});

test('gate, status and lock --his-word: after his last edit it opens and the lock carries it; before, or empty, refused', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-word-'));
  try {
    const d = repoWith(dir, { chMain01: '1. Nc3 d5 2. d4 Nf6 3. Bf4' });
    d.commit('session: the study', 300);
    d.file(`studies/${SID}/chMain01.pgn`, chapterFileText(chapterOf('1. Nc3 d5 2. d4 Nf6 3. Bf4 e6', 'chMain01', 'chMain01')));
    d.commit('desktop: 1 study file', 10);
    const ago = (m: number) => new Date(Date.now() - m * 60000).toISOString();
    const ch = ['--study', SID, '--chapter', 'chMain01'];
    // Before his last edit: refused, exit 3, both times named; gate and status read it closed too.
    const old = run('lock', d.repo, ...ch, '--session', 's1', '--for', 'b', '--no-push', '--his-word', WORD, '--at', ago(15));
    assert.equal(old.status, 3, old.stdout + old.stderr);
    assert.match(old.stdout, /^REFUSED: the gate is closed .*; his word at \d\d:\d\d UTC \("I have exited the app - the gate can open"\) is not after his last edit \([0-9a-f]{7} at \d\d:\d\d UTC\): it opens nothing/);
    assert.equal(run('gate', d.repo, ...ch, '--no-fetch', '--his-word', WORD, '--at', ago(15)).status, 3);
    // Empty: refused (a usage error, exit 2); --at alone too.
    const empty = run('lock', d.repo, ...ch, '--session', 's1', '--for', 'b', '--no-push', '--his-word', '  ');
    assert.equal(empty.status, 2, empty.stdout + empty.stderr);
    assert.match(empty.stderr, /--his-word is empty/);
    assert.equal(run('gate', d.repo, ...ch, '--no-fetch', '--at', ago(2)).status, 2);
    // After his last edit: gate and status read it open.
    const gate = run('gate', d.repo, ...ch, '--no-fetch', '--his-word', WORD, '--at', ago(2));
    assert.equal(gate.status, 0, gate.stdout + gate.stderr);
    assert.match(gate.stdout, /^OPEN BY HIS WORD: his word at/);
    const st = run('status', d.repo, ...ch, '--no-fetch', '--his-word', WORD, '--at', ago(2));
    assert.match(st.stdout, /The gate: OPEN BY HIS WORD/);
    assert.doesNotMatch(st.stdout, /nothing done: the gate/);
    // Control: without his word, still closed.
    assert.equal(run('gate', d.repo, ...ch, '--no-fetch').status, 3);
    // lock: taken; its commit and the batch's steps.log carry his words and their time.
    const steps = join(dir, 'steps.log');
    const lock = run('lock', d.repo, ...ch, '--session', 's1', '--for', 'b', '--no-push', '--his-word', WORD, '--at', ago(2), '--steps', steps);
    assert.equal(lock.status, 0, lock.stdout + lock.stderr);
    const message = d.git('log', '-1', '--format=%B').stdout;
    assert.match(message, /^session: Test, lock for b\n\nThe gate opened by his word at \d{4}-\d\d-\d\dT[\d:.]+Z, after his last device commit [0-9a-f]{7} at .*: "I have exited the app - the gate can open"\./);
    assert.match(readFileSync(steps, 'utf8'), /^\S+Z note: the gate opened by his word at .*"I have exited the app - the gate can open"\n$/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/* ---- siblings ---- */

const grafted = (moves: string) => graftComments(chapterOf(moves), []);
const findingsOf = (moves: string) => {
  const g = grafted(moves);
  return siblingFindings({ chapter: g.chapter, origin: g.origin, prefix: [], chapters: [g.chapter], games: () => undefined, reach: () => Number.NaN });
};

test('siblings: a reason in the comment on our move before the reply, where the reply stands as a clickable line (answers-2026-12-01c, fault 1)', () => {
  // His 3... Nd7 lines as built that evening: 4... g6 and 4... f6 stand in the comment at 4. e3, with the reason there.
  const text = 'Against ...g6, h4 by deck rule 10, and after ...Bg7 h5 at once rather than Bd3. Against ...f6, Nf3 rather than Bd3, as in our lines with ...Nc6 and ...f6.';
  const f = findingsOf(`1. Nc3 d5 2. d4 c6 3. Bf4 Nd7 4. e3 { ${text} (4... g6 5. h4) (4... f6 5. Nf3) (4... Nb6 5. Bd3) } e6 5. Bd3`);
  assert.deepEqual(f.map((x) => [x.reply.san, x.reason?.how]), [
    ['g6', 'names Bd3, "rather", in the comment at 1. Nc3 d5 2. d4 c6 3. Bf4 Nd7 4. e3'],
    ['f6', 'names Bd3, "rather", in the comment at 1. Nc3 d5 2. d4 c6 3. Bf4 Nd7 4. e3'],
  ]);
  assert.equal(f[1]!.reason?.sentence, 'Against ...f6, Nf3 rather than Bd3, as in our lines with ...Nc6 and ...f6.', 'the sentence that names the reply');
  // Control: the comment before says what is played, not why (a list of answers): no reason.
  const listed = findingsOf('1. Nc3 d5 2. d4 c6 3. Bf4 Nd7 4. e3 { Against ...g6, h4; against ...f6, Nf3. (4... g6 5. h4) (4... f6 5. Nf3) (4... Nb6 5. Bd3) } e6 5. Bd3');
  assert.deepEqual(listed.map((x) => x.reason), [undefined, undefined]);
  // Control: a sentence of the comment before that names another reply is not read for this one.
  const other = findingsOf('1. Nc3 d5 2. d4 c6 3. Bf4 Nd7 4. e3 { Against ...g6, h4 rather than Bd3. (4... g6 5. h4) (4... f6 5. Nf3) (4... Nb6 5. Bd3) } e6 5. Bd3');
  assert.deepEqual(other.map((x) => [x.reply.san, Boolean(x.reason)]), [['g6', true], ['f6', false]]);
});

test('reasonIn: Practical\'s "N against M" and a rule named are reasons; "against" alone is not (recut-main-rest, sibling differences 3 and 5)', () => {
  assert.equal(reasonIn('e4 here too, by deck rule 2. Practical 68.7 against 59.9 for 4. e3, and most replies run into the chapter Jobava: 2...c5.', 'e3').reason?.how, 'names e3, "7 against 5"');
  assert.equal(reasonIn('Bd3 against ...Bb4, by deck rule 6.', 'Nf3').reason?.how, 'names a rule, "deck rule 6"');
  // Control: "Against ...Nc6, g5" names g5 with "against", and says nothing of the reply in hand.
  assert.equal(reasonIn('Against ...Nc6, g5.', 'g5').reason, undefined);
  // Control: parts of a comment joined by a colon where a line stood are sentences of their own.
  assert.equal(reasonIn('Against ...Qa5, Ne2 guards c3 a second time: Against ...Nc6, develop with Nf3.', 'Nf3').reason, undefined);
});

test('siblings: a capture met by the recapture is listed apart, counted, not among the entries', () => {
  const f = findingsOf('1. Nc3 d5 2. d4 Nf6 3. Bf4 c5 4. e3 cxd4 (4... e6 5. Nf3) (4... a6 5. Nf3) (4... Nc6 5. Nb5) 5. exd4');
  assert.deepEqual(f.map((x) => [x.reply.san, x.reply.ours, Boolean(x.recapture)]), [['cxd4', 'exd4', true], ['Nc6', 'Nb5', false]]);
  assert.match(siblingCounts(f, []), /1 reply\(ies\) outside the largest group: .*\. 1 capture\(s\) met by the recapture, apart/);
  assert.equal(rankSiblings(f)[1]!.reply.san, 'cxd4', 'last in the order');
  // Control: a capture met by another move (5. Nb5 after 4... cxd4) is an entry.
  const g = findingsOf('1. Nc3 d5 2. d4 Nf6 3. Bf4 c5 4. e3 cxd4 (4... e6 5. Nf3) (4... a6 5. Nf3) 5. Nb5');
  assert.deepEqual(g.map((x) => [x.reply.san, Boolean(x.recapture)]), [['cxd4', false]]);
});

test('twins: a move of ours in a comment line is paired with a drilled one, apart; two in comment lines are not paired', () => {
  const A = '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 e6 5. Nf3 Bd6 6. Ne5 O-O 7. g4 Bxe5 8. dxe5 Nxg4 9. f3 Nh6 10. h4 Nc6 11. Qe2';
  const g = grafted(`1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 e6 { (4... c6 5. Nf3 e6 6. Ne5 Bd6 7. g4 Bxe5 8. dxe5 Nxg4 9. f3 Nh6 10. h4 Nd7 11. Qd2) } ${A.slice(A.indexOf('5.'))}`);
  const t = twins({ chapter: g.chapter, origin: g.origin, prefix: [], reach: () => 1 / 4000 });
  assert.deepEqual(t.map((x) => [x.a.move, x.b.move, x.a.inComment ?? '', x.b.inComment ?? '']).filter((x) => x[0] === 'Qe2' || x[1] === 'Qe2'), [['Qe2', 'Qd2', '', '1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 e6']]);
  assert.ok(t.every(inLine));
  assert.match(twinText(t.find((x) => x.a.move === 'Qe2')!), /\(in a comment at 1\. Nc3 d5 2\. d4 Nf6 3\. Bf4 Bf5 4\. e3 e6\)/);
  // Control: the chapter without its comment lines put in has no twin.
  assert.deepEqual(twins({ chapter: chapterOf(`1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 e6 ${A.slice(A.indexOf('5.'))}`), prefix: [], reach: () => 1 / 4000 }), []);
});

test('siblings over a scratch repo: --line into a comment line is read; --sf counts what it asks first and asks only what can change a reading', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-sib244-'));
  try {
    const d = repoWith(dir, { chMain01: '1. Nc3 d5 2. d4 c5 3. Bf4 a6 4. e4 e6 5. exd5 exd5 6. dxc5 { (6... Nf6 7. Be3 Nc6 8. Nf3 Bg4 9. Be2) } Bxc5 7. Nxd5 (7. Bd3 Nc6 (7... Nf6 8. Nf3) (7... Ne7 8. Nf3) (7... Qe7+ 8. Qe2))' });
    d.commit('session: the study', 300);
    const inLine = run('siblings', d.repo, '--study', SID, '--chapter', 'chMain01', '--line', '1. Nc3 d5 2. d4 c5 3. Bf4 a6 4. e4 e6 5. exd5 exd5 6. dxc5 Nf6 7. Be3 Nc6 8. Nf3', '--no-batches');
    assert.equal(inLine.status, 0, inLine.stdout + inLine.stderr);
    assert.match(inLine.stderr, /stands in the comment at 1\. Nc3 d5 2\. d4 c5 3\. Bf4 a6 4\. e4 e6 5\. exd5 exd5 6\. dxc5: read with the chapter's comment lines put in as moves/);
    // Control: a line in neither.
    const none = run('siblings', d.repo, '--study', SID, '--chapter', 'chMain01', '--line', '1. Nc3 d5 2. d4 c5 3. Bf4 a6 4. e4 e6 5. exd5 exd5 6. dxc5 Nf6 7. Bd3', '--no-batches');
    assert.equal(none.status, 2);
    assert.match(none.stderr, /no such line in chMain01, nor in its comments' clickable lines/);
    // --sf: no reading Stockfish could change (no Practical: NOT MEASURED; 8. Qe2 against 7... Qe7+ is legal): none asked, said first.
    const sf = run('siblings', d.repo, '--study', SID, '--chapter', 'chMain01', '--no-batches', '--sf', '--nodes', '1000');
    assert.equal(sf.status, 0, sf.stdout + sf.stderr);
    assert.match(sf.stderr, /siblings --sf: Stockfish at 1,000 nodes on 0 position\(s\), two moves each/);
    assert.match(sf.stdout, /NOT MEASURED/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/* ---- round and uncommitted moves ---- */

test('a move no commit holds, read from the checkout as it stands, is the session\'s (answers-2026-12-01c, fault 3)', () => {
  const ci = (subject: string, hash: string) => ({ hash, subject, body: '', author: 'him', files: [] as string[] });
  // The newest commit of the chapter lacks the move: it is the working tree's, the batch's own edit.
  assert.equal(moveWriter([{ commit: ci('desktop: 1 study file', '1111111aaa'), holds: false }], false).by, 'session');
  assert.match(moveWriter([], false).how, /in the working tree only/);
  // Control: read at a commit (--base, checkout@rev), such a move is of no known writer, as before.
  assert.equal(moveWriter([], false, false).by, 'unknown');
  // Control: a move his device's commit brought is his.
  assert.equal(moveWriter([{ commit: ci('desktop: 1 study file', '1111111aaa'), holds: true }, { commit: ci('older', '2222222bbb'), holds: false }], false).by, 'owner');
});

/* ---- the inventory's stamp by line ---- */

test('lineStamps: a whole chapter\'s stamps by line; a subtree applied leaves another subtree\'s stamp as it was (recut-main-rest, fault 1)', () => {
  const before = chapterOf('1. Nc3 d5 2. d4 Nf6 (2... Bf5 3. f3 e6 4. e4) 3. Bf4 e6 (3... c5 4. e3) 4. e3 { Bd3 next. }');
  const after = chapterOf('1. Nc3 d5 2. d4 Nf6 (2... Bf5 3. f3 e6 4. e4 Bg6 5. h4) 3. Bf4 e6 (3... c5 4. e3) 4. e3 { Bd3 next. }');
  const s0 = lineStamps(before, []);
  const s1 = lineStamps(after, []);
  const nf6 = sansOf('1. Nc3 d5 2. d4 Nf6');
  const bf5 = sansOf('1. Nc3 d5 2. d4 Bf5');
  // The same values lineStamp gives line by line.
  for (const p of [[], nf6, bf5, sansOf('1. Nc3 d5 2. d4 Nf6 3. Bf4 c5')]) assert.equal(s0[lineKey(p)], lineStamp(before, p), p.join(' '));
  assert.equal(s1[lineKey(nf6)], s0[lineKey(nf6)], 'the subtree the apply did not touch stays good');
  assert.notEqual(s1[lineKey(bf5)], s0[lineKey(bf5)], 'control: the subtree it changed reads changed');
  assert.notEqual(s1[lineKey([])], s0[lineKey([])], 'control: the whole chapter reads changed');
  // A comment changed is a change of its line.
  const commented = chapterOf('1. Nc3 d5 2. d4 Nf6 (2... Bf5 3. f3 e6 4. e4) 3. Bf4 e6 (3... c5 4. e3) 4. e3 { Bd3 or Nf3 next. }');
  assert.notEqual(lineStamps(commented, [])[lineKey(nf6)], s0[lineKey(nf6)]);
});

/* ---- the judge's word for a sentence ---- */

test('judge: a clickable line under 5% at its position with an easy answer reads A SENTENCE, as the comment rules make it (pass2-rare-replies, decision 2)', () => {
  const easy = { cls: 'easy', expLoss: 0.8, pFind: 0.9, path: ['e3'] } as unknown as JudgeRow['hardest'];
  const hard = { cls: 'hard', expLoss: 7.0, pFind: 0.02, path: ['Bg5'] } as unknown as JudgeRow['hardest'];
  const row = (o: Partial<JudgeRow>) => ({ verdict: 'clickable', share: 0.012, hardest: easy, ...o }) as JudgeRow;
  // 3... h6 after 1. Nc3 d5 2. d4 Nf6 3. Bf4 (1 in 2,025, under the floor's reach: not narrow, so no A SENTENCE from the width rule before).
  assert.equal(shownVerdict(row({})), 'A SENTENCE: a clickable line by the measure, under 5% at its position and no move of ours in its next three hard (the comment rules)');
  assert.match(shownVerdict(row({ easyUnclear: ['near the guide'] })), /^A SENTENCE: unclear, easy answer, under 5%/);
  // Controls: 5% or more, a hard move of ours next, a reply that rides in a line above, a drilled one.
  assert.equal(shownVerdict(row({ share: 0.065 })), 'clickable');
  assert.equal(shownVerdict(row({ hardest: hard })), 'clickable');
  assert.equal(shownVerdict(row({ rides: { head: 'x', before: 'drill' } as JudgeRow['rides'] })), 'clickable: rides in the line above (top down)');
  assert.equal(shownVerdict(row({ verdict: 'drill' })), 'drill');
});

/* ---- ends --prepared --dir ---- */

test('ends --prepared --dir says so when it asks nothing (answers-2026-12-01c, fault 4)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-ends244-'));
  try {
    const d = repoWith(dir, { chMain01: '1. Nc3 d5 2. d4 c6 3. Bf4 Nd7 4. e4 dxe4 5. Nxe4' });
    d.commit('session: the study', 300);
    const cache = join(dir, 'cache');
    mkdirSync(cache);
    const work = join(dir, 'work');
    const r = run('ends', d.repo, '--study', SID, '--chapter', 'chMain01', '--cache', cache, '--offline', '--explorer', 'lichess', '--prepared', '--dir', work, '--no-batches');
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stderr, /ends --prepared --dir: nothing asked, .*work not written: no BAD end\./);
    // Control: without --dir, no such line.
    const plain = run('ends', d.repo, '--study', SID, '--chapter', 'chMain01', '--cache', cache, '--offline', '--explorer', 'lichess', '--prepared', '--no-batches');
    assert.doesNotMatch(plain.stderr, /--dir: nothing asked/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/* ---- lint --since after his edit ---- */

test('lint --since reads his own edits since the base as his: only what the batch wrote around them is the batch\'s (recut-small-chapters)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-lint244-'));
  try {
    const at = (comment: string) => `1. Nc3 d5 2. d4 Nf6 3. Bf4 { ${comment} } e6 4. e3`;
    const d = repoWith(dir, { chMain01: at('Bf4 first.') });
    d.commit('session: the study', 300);
    const base = d.git('rev-parse', '--short', 'HEAD').stdout.trim();
    // He rewrites the comment on his desktop after the base; then the batch appends a sentence.
    const his = 'Bf4 first, by deck rule 1.';
    d.file(`studies/${SID}/chMain01.pgn`, chapterFileText(chapterOf(at(his), 'chMain01', 'chMain01')));
    d.commit('desktop: 1 study file', 200);
    d.file(`studies/${SID}/chMain01.pgn`, chapterFileText(chapterOf(at(`${his} Against ...c5, e3.`), 'chMain01', 'chMain01')));
    d.commit('session: batch', 100);
    const r = run('lint', d.repo, '--study', SID, '--since', base);
    assert.match(r.stdout, new RegExp(`keeps the text it had, ${his.length} characters`), r.stdout + r.stderr);
    // Control: his edit alone since the base (the batch wrote nothing there): the comment is not the batch's at all.
    const e = repoWith(join(dir, 'e'), { chMain01: at('Bf4 first.') });
    e.commit('session: the study', 300);
    const base2 = e.git('rev-parse', '--short', 'HEAD').stdout.trim();
    e.file(`studies/${SID}/chMain01.pgn`, chapterFileText(chapterOf(at(his), 'chMain01', 'chMain01')));
    e.commit('desktop: 1 study file', 200);
    assert.doesNotMatch(run('lint', e.repo, '--study', SID, '--since', base2).stdout, /the comment at 1\. Nc3 d5 2\. d4 Nf6 3\. Bf4/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('steps reads "fault (mine): …" as a fault (recut-nf6-e6)', () => {
  const log = parseSteps('2026-12-01T19:00:00Z begin screen\n2026-12-01T19:01:00Z fault (mine): python3 - waited on its input\n2026-12-01T19:02:00Z end screen\n');
  assert.deepEqual(log.notes.map((n) => [n.kind, n.text]), [['fault', '(mine) python3 - waited on its input']]);
  // Control: a plain fault line as before.
  assert.deepEqual(parseSteps('2026-12-01T19:01:00Z fault: x\n').notes.map((n) => n.text), ['x']);
});
