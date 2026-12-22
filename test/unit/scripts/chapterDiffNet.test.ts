// The net change list (PLAN.md §5.224): chapter-diff.ts --net over a scratch data repo whose
// history interleaves a session's commits and the owner's device's, and --line. What it leaves out
// as his own (the last change to the thing was his), what as answered (OK in a list removed since,
// still as he accepted it), and what it keeps: a session's change after his, an OK on what has changed
// since, a No, work not committed yet.
//
// Controls run on this file (2026-11-28):
// - `isSessionCommit` replaced by "the subject starts with session:" → the commit known by its
//   trailer alone is read as his, and "his own" fails;
// - the answered rule without `stillShown` → "answered";
// - `stillShown` comparing a comment's whole detail, its "was:" text with it → "what he accepted";
// - `stillShown` always true for a comment → the same test;
// - one answer of the latest moment taken for all → the same test (the tie);
// - an answer's `no` taken as `ok` → "answered";
// - removed lists not read → "answered";
// - `onLine` taking the items of the line's last position's parent → "--line";
// - `onLine` taking the first line only, or every line's items for each line (twice) → "--line" (2026-11-29).
// (`lastChange` walking the commits oldest first passes: in a line of commits the first change that
// leaves the value as it ends is the last change but where a value comes back, and that history
// is not built here.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseReviewList, reviewCard, type ReviewItem } from '../../../src/core/study/reviewList.ts';

const script = new URL('../../../scripts/chapter-diff.ts', import.meta.url).pathname;
const base = { ...process.env, GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const OWNER = { ...base, GIT_AUTHOR_NAME: 'skAeglund', GIT_AUTHOR_EMAIL: 'o@o' };
const CLAUDE = { ...base, GIT_AUTHOR_NAME: 'Claude', GIT_AUTHOR_EMAIL: 'c@c' };
const run = (...args: string[]) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: base });
const git = (dir: string, env: NodeJS.ProcessEnv, ...args: string[]) => {
  const r = spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8', env });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
};

const pgn = (movetext: string) => `[Event "Test"]\n[ChapterName "Jobava"]\n[Orientation "white"]\n\n${movetext} *\n`;
const SID = 'Nc3Jobav';
const CID = 'chJobava';

// The chapter at each commit. The a6 and c6 subtrees, 2... Bf5 and 2... g6 beside them.
const BEFORE = '1. Nc3 d5 2. d4 Nf6 (2... Bf5 3. f3 e6) (2... g6 3. Bf4 Bg7) 3. Bf4 a6 (3... c6 4. e3 Bg4) 4. e3 e6';
// The session's batch: 2... g6 taken out, comments at 3. Bf4, 3. f3 and the c6 line's 4. e3, 4... Bf5 added.
const BATCH = '1. Nc3 d5 2. d4 Nf6 (2... Bf5 3. f3 { Sharp. } 3... e6) 3. Bf4 { Main. } 3... a6 (3... c6 4. e3 { Solid. } 4... Bg4) 4. e3 e6 (4... Bf5 5. Nf3)';
// His edits in the app: 2... g6 put back, the comment at 3. Bf4 rewritten, his own comment at 3... a6.
const HIS = '1. Nc3 d5 2. d4 Nf6 (2... Bf5 3. f3 { Sharp. } 3... e6) (2... g6 3. Bf4 Bg7) 3. Bf4 { Main line. } 3... a6 { Rare. } (3... c6 4. e3 { Solid. } 4... Bg4) 4. e3 e6 (4... Bf5 5. Nf3)';
// A session again: his comment at 3... a6 changed, the comment at 3. f3 changed.
const AFTER = '1. Nc3 d5 2. d4 Nf6 (2... Bf5 3. f3 { Sharp: White attacks. } 3... e6) (2... g6 3. Bf4 Bg7) 3. Bf4 { Main line. } 3... a6 { Rare, but it scores well. } (3... c6 4. e3 { Solid. } 4... Bg4) 4. e3 e6 (4... Bf5 5. Nf3)';

function scratch() {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-net-'));
  const repo = join(dir, 'data');
  mkdirSync(join(repo, 'studies', SID), { recursive: true });
  writeFileSync(join(repo, 'repworks.json'), '{ "format": 1 }\n');
  writeFileSync(join(repo, 'studies', SID, 'study.json'), `${JSON.stringify({ format: 1, id: SID, name: 'Nc3 + Jobava', kind: 'repertoire', chapters: [CID] })}\n`);
  const chapter = (movetext: string) => writeFileSync(join(repo, 'studies', SID, `${CID}.pgn`), pgn(movetext));
  const commit = (env: NodeJS.ProcessEnv, message: string) => {
    git(repo, env, 'add', '-A');
    git(repo, env, 'commit', '-q', '-m', message);
    return git(repo, env, 'rev-parse', '--short', 'HEAD');
  };
  return { dir, repo, chapter, commit };
}

const say = (n: number, t: string, card: string, a: string, note?: string) => JSON.stringify({ v: 1, n, t, k: 'answer', card, a, ...(note ? { note } : {}) });

/** The history: before, the session's batch with its list, his answers and edits, the list removed and a session's commit after his. */
function history() {
  const s = scratch();
  s.chapter(BEFORE);
  git(s.repo, OWNER, 'init', '-q');
  const before = s.commit(OWNER, 'desktop: 1 study file');
  s.chapter(BATCH);
  const made = run(`${s.repo}@${before}`, s.repo, '--study', SID, '--review', 'batch-4');
  assert.equal(made.status, 0, made.stderr);
  s.commit(CLAUDE, 'session: Jobava batch 4');
  const read = parseReviewList(readFileSync(join(s.repo, 'review', SID, 'batch-4.json'), 'utf8'));
  assert.ok(read.ok);
  const item = (kind: string, part: RegExp) => {
    const found = read.list.items.find((i) => i.kind === kind && part.test(i.part));
    assert.ok(found, `${kind} ${part}`);
    return found as ReviewItem;
  };
  const card = (i: ReviewItem) => reviewCard(SID, 'batch-4', i.id);
  // His answers, synced with his edits: OK to the comments at 3. f3 and at the c6 line's 4. e3, No to 4... Bf5.
  mkdirSync(join(s.repo, 'progress', 'Desktop1'), { recursive: true });
  writeFileSync(
    join(s.repo, 'progress', 'Desktop1', '2026-11-27.jsonl'),
    [say(1, '2026-11-27T19:00:00.000Z', card(item('comment', /f3/)), 'ok'), say(2, '2026-11-27T19:01:00.000Z', card(item('comment', /4\. e3/)), 'ok'), say(3, '2026-11-27T19:02:00.000Z', card(item('added', /Bf5/)), 'no', 'not 4... Bf5'), say(4, '2026-11-27T19:03:00.000Z', card(item('comment', /Bf4/)), 'ok')].join('\n') + '\n',
  );
  s.chapter(HIS);
  s.commit(OWNER, 'desktop: 1 study file, 4 events');
  // A session's commit known by its trailer alone (another author, no "session:"): the audit's own test.
  rmSync(join(s.repo, 'review', SID, 'batch-4.json'));
  s.chapter(AFTER);
  git(s.repo, { ...base, GIT_AUTHOR_NAME: 'someone', GIT_AUTHOR_EMAIL: 's@s' }, 'add', '-A');
  git(s.repo, { ...base, GIT_AUTHOR_NAME: 'someone', GIT_AUTHOR_EMAIL: 's@s' }, 'commit', '-q', '-m', 'Jobava: comments', '-m', 'Claude-Session: https://claude.ai/code/session_x');
  return { ...s, before };
}

interface Left { reason: string; kind: string; line: string; list?: string; where?: string; note?: string; commit?: { subject: string } }
interface Net { chapters: { items: { kind: string; line: string }[] }[]; left: Left[]; kept: { items: number; positions: number } }

test('his own: a session\'s removal he put back is no item; a session\'s comment he edited is left out as his; his edit a session changed again is listed', () => {
  const s = history();
  try {
    const plain = run(`${s.repo}@${s.before}`, s.repo, '--study', SID, '--json');
    assert.equal(plain.status, 0, plain.stderr);
    const all = (JSON.parse(plain.stdout) as Net).chapters[0]!.items.map((i) => `${i.kind} ${i.line}`);
    assert.ok(!all.some((l) => l.includes('g6')), 'the removal he put back is no change at all');
    assert.ok(all.includes('comment 1. Nc3 d5 2. d4 Nf6 3. Bf4'), 'the plain list hands him back his own comment');

    const got = run(`${s.repo}@${s.before}`, s.repo, '--study', SID, '--net', '--json');
    assert.equal(got.status, 0, got.stderr);
    const net = JSON.parse(got.stdout) as Net;
    const listed = net.chapters[0]!.items.map((i) => `${i.kind} ${i.line}`);
    assert.deepEqual(
      net.left.filter((l) => l.reason === 'his').map((l) => [l.kind, l.line, l.commit?.subject]),
      [['comment', '1. Nc3 d5 2. d4 Nf6 3. Bf4', 'desktop: 1 study file, 4 events']],
    );
    // His "Rare." at 3... a6, changed again by the session: the session's word is the last.
    assert.ok(listed.includes('comment 1. Nc3 d5 2. d4 Nf6 3. Bf4 a6'), listed.join('\n'));
  } finally {
    rmSync(s.dir, { recursive: true, force: true });
  }
});

test('answered: OK in a list removed since, still as he accepted it, is left out; changed since, or answered No, it is listed; what was left out is said after the list', () => {
  const s = history();
  try {
    const net = JSON.parse(run(`${s.repo}@${s.before}`, s.repo, '--study', SID, '--net', '--json').stdout) as Net;
    const listed = net.chapters[0]!.items.map((i) => `${i.kind} ${i.line}`);
    assert.deepEqual(
      net.left.filter((l) => l.reason === 'answered').map((l) => [l.kind, l.line, l.list, l.where?.replace(/[0-9a-f]{7}$/, 'HASH')]),
      [['comment', '1. Nc3 d5 2. d4 Nf6 3. Bf4 c6 4. e3', 'batch-4', 'removed in HASH']],
    );
    assert.ok(listed.includes('comment 1. Nc3 d5 2. d4 Bf5 3. f3'), 'OK to "Sharp.", and the text changed since');
    assert.ok(listed.includes('added 1. Nc3 d5 2. d4 Nf6 3. Bf4 a6 4. e3 **Bf5 5. Nf3**'), `answered No: ${listed.join(' / ')}`);
    assert.deepEqual(net.kept, { items: 3, positions: 3 });

    // The change list on the terminal, and what it left out after it, each line in full.
    const md = run(`${s.repo}@${s.before}`, s.repo, '--study', SID, '--net').stdout;
    assert.ok(md.startsWith('# What changed'), md);
    const left = md.slice(md.indexOf('## Left out (net)'));
    assert.ok(md.indexOf('## Left out (net)') > md.indexOf('### Comments'), md);
    assert.ok(left.includes('Listed: 3 items at 3 positions. Left out: 1 item at 1 position as his own edits, 1 item at 1 position answered OK and still as he accepted it.'), left);
    assert.match(left, /### His own: the last change to it was his \(1\)\n\n- Jobava, comment: 1\. Nc3 d5 2\. d4 Nf6 3\. Bf4 · [0-9a-f]{7} "desktop: 1 study file, 4 events"\n/);
    assert.match(left, /### Answered OK, and still as he accepted it \(1\)\n\n- Jobava, comment: 1\. Nc3 d5 2\. d4 Nf6 3\. Bf4 c6 4\. e3 · OK in batch-4 \(removed in [0-9a-f]{7}\), 2026-11-27\n/);

    // With --review the list holds what remains.
    const wrote = run(`${s.repo}@${s.before}`, s.repo, '--study', SID, '--net', '--review', 'fresh');
    assert.equal(wrote.status, 0, wrote.stderr);
    assert.match(wrote.stderr, /3 item\(s\) at 3 position\(s\).* Left out: 2 item\(s\), listed after the change list\./);
    const list = parseReviewList(readFileSync(join(s.repo, 'review', SID, 'fresh.json'), 'utf8'));
    assert.ok(list.ok);
    assert.deepEqual(list.list.items.map((i) => `${i.kind} ${i.lead} ${i.part}`).sort(), ['added 1. Nc3 d5 2. d4 Nf6 3. Bf4 a6 4. e3 Bf5 5. Nf3', 'comment 1. Nc3 d5 2. d4 Bf5 3. f3', 'comment 1. Nc3 d5 2. d4 Nf6 3. Bf4 a6']);
  } finally {
    rmSync(s.dir, { recursive: true, force: true });
  }
});

test('--line: the items at or below a line; the new side at a commit, or with a session\'s work not committed yet; --net refused for a side that is not a commit of the checkout', () => {
  const s = history();
  try {
    const a6 = JSON.parse(run(`${s.repo}@${s.before}`, s.repo, '--study', SID, '--line', '1. Nc3 d5 2. d4 Nf6 3. Bf4 a6', '--json').stdout) as Net;
    assert.deepEqual(a6.chapters[0]!.items.map((i) => i.kind), ['comment', 'added'], 'not the comment at 3. Bf4 above it, nor the c6 line beside it');
    const c6 = JSON.parse(run(`${s.repo}@${s.before}`, `${s.repo}@HEAD`, '--study', SID, '--line', '1. Nc3 d5 2. d4 Nf6 3. Bf4 c6', '--net', '--json').stdout) as Net;
    assert.deepEqual([c6.chapters.length, c6.left.map((l) => l.reason), c6.kept.items], [1, ['answered'], 0]);
    assert.equal(run(`${s.repo}@${s.before}`, s.repo, '--study', SID, '--line', '1. Nc3 Zz9').status, 1);
    // Several lines (§5.227): the items at or below any of them, once each, in the plain and the net mode, and with --review.
    const both = JSON.parse(run(`${s.repo}@${s.before}`, s.repo, '--study', SID, '--line', '1. Nc3 d5 2. d4 Nf6 3. Bf4 a6', '--line', '1. Nc3 d5 2. d4 Nf6 3. Bf4 c6', '--line', '1. Nc3 d5 2. d4 Nf6 3. Bf4 a6 4. e3', '--json').stdout) as Net;
    assert.deepEqual(both.chapters[0]!.items.map((i) => `${i.kind} ${i.line}`).sort(), [...a6.chapters[0]!.items.map((i) => `${i.kind} ${i.line}`), 'comment 1. Nc3 d5 2. d4 Nf6 3. Bf4 c6 4. e3'].sort());
    assert.equal(both.chapters[0]!.items.length, 3, 'the a6 line\'s two and the c6 line\'s comment; nothing twice for a line below another');
    const bothNet = JSON.parse(run(`${s.repo}@${s.before}`, s.repo, '--study', SID, '--line', '1. Nc3 d5 2. d4 Nf6 3. Bf4 a6', '--line', '1. Nc3 d5 2. d4 Nf6 3. Bf4 c6', '--net', '--json').stdout) as Net;
    assert.deepEqual([bothNet.left.map((l) => `${l.reason} ${l.line}`), bothNet.kept.items], [['answered 1. Nc3 d5 2. d4 Nf6 3. Bf4 c6 4. e3'], 2]);
    const wrote = run(`${s.repo}@${s.before}`, s.repo, '--study', SID, '--line', '1. Nc3 d5 2. d4 Bf5', '--line', '1. Nc3 d5 2. d4 Nf6 3. Bf4 a6', '--net', '--review', 'two-lines');
    assert.equal(wrote.status, 0, wrote.stderr);
    const list = parseReviewList(readFileSync(join(s.repo, 'review', SID, 'two-lines.json'), 'utf8'));
    assert.ok(list.ok);
    assert.deepEqual(list.list.items.map((i) => `${i.kind} ${i.lead} ${i.part}`).sort(), ['added 1. Nc3 d5 2. d4 Nf6 3. Bf4 a6 4. e3 Bf5 5. Nf3', 'comment 1. Nc3 d5 2. d4 Bf5 3. f3', 'comment 1. Nc3 d5 2. d4 Nf6 3. Bf4 a6']);
    rmSync(join(s.repo, 'review', SID, 'two-lines.json'));

    // The session's own work, not committed yet: listed, whoever last committed there.
    writeFileSync(join(s.repo, 'studies', SID, `${CID}.pgn`), pgn(AFTER.replace('{ Main line. }', '{ Main line, and the plan. }')));
    const now = JSON.parse(run(`${s.repo}@${s.before}`, s.repo, '--study', SID, '--net', '--json').stdout) as Net;
    assert.ok(now.chapters[0]!.items.some((i) => i.line === '1. Nc3 d5 2. d4 Nf6 3. Bf4'));
    assert.ok(!now.left.some((l) => l.reason === 'his'));

    const file = join(s.dir, 'old.pgn');
    writeFileSync(file, pgn(BEFORE));
    const refused = run(file, s.repo, '--study', SID, '--net');
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /--net compares two commits of one data repo checkout/);
  } finally {
    rmSync(s.dir, { recursive: true, force: true });
  }
});

test('what he accepted: an OK holds while the chapter says what the list said of it now, whatever the list\'s old side was; a note with the OK is said', () => {
  const s = scratch();
  try {
    // From the first version, through his rewrite, to a session's batch: the batch's list was made from his rewrite, not from the first version.
    s.chapter('1. Nc3 d5 2. d4 Nf6 3. Bf4 { First. } 3... a6 4. e3 { One. } 4... e6 5. Nf3 { Uno. }');
    git(s.repo, OWNER, 'init', '-q');
    const first = s.commit(OWNER, 'desktop: 1 study file');
    s.chapter('1. Nc3 d5 2. d4 Nf6 3. Bf4 { Second. } 3... a6 4. e3 { Two. } 4... e6 5. Nf3 { Dos. }');
    const his = s.commit(OWNER, 'desktop: 1 study file');
    s.chapter('1. Nc3 d5 2. d4 Nf6 3. Bf4 { Third. } 3... a6 4. e3 { Three. } 4... e6 5. Nf3 { Tres. }');
    for (const name of ['batch-1', 'batch-2']) assert.equal(run(`${s.repo}@${his}`, s.repo, '--study', SID, '--review', name).status, 0);
    s.commit(CLAUDE, 'session: batch');
    const items = (name: string) => {
      const read = parseReviewList(readFileSync(join(s.repo, 'review', SID, `${name}.json`), 'utf8'));
      assert.ok(read.ok);
      return read.list.items;
    };
    const at = (list: string, move: string) => reviewCard(SID, list, items(list).find((i) => i.part === move)!.id);
    mkdirSync(join(s.repo, 'progress', 'Desktop1'), { recursive: true });
    const t = '2026-11-28T10:00:00.000Z';
    writeFileSync(
      join(s.repo, 'progress', 'Desktop1', '2026-11-28.jsonl'),
      [
        say(1, t, at('batch-1', '3. Bf4'), 'ok', 'keep it short'),
        say(2, t, at('batch-1', '4. e3'), 'ok'),
        // 5. Nf3 answered as one position across the two lists, at one moment.
        say(3, t, at('batch-1', '5. Nf3'), 'ok'),
        say(4, t, at('batch-2', '5. Nf3'), 'ok'),
      ].join('\n') + '\n',
    );
    s.commit(OWNER, 'desktop: 4 events');
    // batch-2 made again from a later version: its 5. Nf3 now reads otherwise than the chapter will.
    s.chapter('1. Nc3 d5 2. d4 Nf6 3. Bf4 { Third. } 3... a6 4. e3 { Three. } 4... e6 5. Nf3 { Cuatro. }');
    assert.equal(run(`${s.repo}@${his}`, s.repo, '--study', SID, '--review', 'batch-2').status, 0);
    // Then a session: 4. e3's comment changed after his OK, 5. Nf3's put back to what batch-1 showed.
    s.chapter('1. Nc3 d5 2. d4 Nf6 3. Bf4 { Third. } 3... a6 4. e3 { Four. } 4... e6 5. Nf3 { Tres. }');
    s.commit(CLAUDE, 'session: more');

    const net = JSON.parse(run(`${s.repo}@${first}`, s.repo, '--study', SID, '--net', '--json').stdout) as Net;
    // 3. Bf4: "was: First." now, "was: Second." in the list; the text he accepted stands.
    assert.deepEqual(net.left.map((l) => [l.reason, l.line, l.list, l.note]), [['answered', '1. Nc3 d5 2. d4 Nf6 3. Bf4', 'batch-1', 'keep it short']]);
    // 4. e3: the text he accepted is gone. 5. Nf3: one of the two OKs of that moment accepted a text that isn't there.
    assert.deepEqual(net.chapters[0]!.items.map((i) => i.line), ['1. Nc3 d5 2. d4 Nf6 3. Bf4 a6 4. e3', '1. Nc3 d5 2. d4 Nf6 3. Bf4 a6 4. e3 e6 5. Nf3']);
    const md = run(`${s.repo}@${first}`, s.repo, '--study', SID, '--net').stdout;
    assert.ok(md.includes('- Jobava, comment: 1. Nc3 d5 2. d4 Nf6 3. Bf4 · OK in batch-1 (in the repo), 2026-11-28\n  - his note with the OK: keep it short\n'), md);
  } finally {
    rmSync(s.dir, { recursive: true, force: true });
  }
});

// His moves a session copied (PLAN.md §5.310; §5.309 left it out): the swap's commit is a session's, and the moves read by
// audit.json's `copied` as `moves` and `cost` read them. Controls run (2026-12-22): `whose` not given → every copied part
// listed; the check of the parents left out of broughtBy → his side line made main by a session read as his.
test('a part a session copied from his trial chapter is his; one partly his stays, its session moves named; his side line made main by a session stays (swap-ne2-2026-12-21)', () => {
  const s = scratch();
  const TRIAL = 'Trials01';
  const TCID = 'chTrial1';
  const trial = (movetext: string) => {
    mkdirSync(join(s.repo, 'studies', TRIAL), { recursive: true });
    writeFileSync(join(s.repo, 'studies', TRIAL, 'study.json'), `${JSON.stringify({ format: 1, id: TRIAL, name: 'Trials', kind: 'repertoire', chapters: [TCID] })}\n`);
    writeFileSync(join(s.repo, 'studies', TRIAL, `${TCID}.pgn`), pgn(movetext));
  };
  try {
    s.chapter('1. Nc3 d5 2. d4 Nf6 3. Bf4');
    trial('1. Nc3 e5 2. Nf3');
    git(s.repo, OWNER, 'init', '-q');
    s.commit(CLAUDE, 'session: the study and a trial');
    // His device: 2... Nc6 3. d4 and 1... c5 2. d4 in the trial, and 2. e4 beside 2. d4 in the chapter.
    s.chapter('1. Nc3 d5 2. d4 (2. e4 d4) 2... Nf6 3. Bf4');
    trial('1. Nc3 e5 (1... c5 2. d4 cxd4 3. Qxd4) 2. Nf3 Nc6 3. d4');
    s.commit(OWNER, 'desktop: 2 study files');
    const left = git(s.repo, OWNER, 'rev-parse', 'HEAD');
    const before = left.slice(0, 7);
    // The swap: both of the trial's lines into the chapter, and 2. e4 made the main move.
    s.chapter('1. Nc3 d5 (1... c5 2. d4 cxd4 3. Qxd4) (1... e5 2. Nf3 Nc6 3. d4) 2. e4 (2. d4 Nf6 3. Bf4) 2... d4');
    mkdirSync(join(s.repo, 'notes', SID), { recursive: true });
    const audit = (copied: unknown[]) => writeFileSync(join(s.repo, 'notes', SID, 'audit.json'), `${JSON.stringify({ v: 1, study: SID, chapters: { [CID]: { depth: 2 } }, subtrees: {}, targets: {}, exceptions: [], flags: [], ...(copied.length ? { copied } : {}) })}\n`);
    audit([]);
    s.commit(CLAUDE, 'session: the swap');
    const net = () => {
      const got = run(`${s.repo}@${before}`, s.repo, '--study', SID, '--net', '--json');
      assert.equal(got.status, 0, got.stderr);
      const r = JSON.parse(got.stdout) as Net & { left: (Left & { whose?: string })[]; partly: { line: string; his: number; ours: number; sessions: string[] }[] };
      return { ...r, listed: r.chapters[0]!.items.map((i) => `${i.kind} ${i.line}`) };
    };
    // Unstated, the commit is all there is: the session's.
    const plain = net();
    assert.equal(plain.left.length, 0);
    assert.equal(plain.partly.length, 0);
    assert.equal(plain.listed.length, 3, plain.listed.join('\n'));
    audit([{ into: CID, from: `${TRIAL}/${TCID}@${left}` }]);
    const said = net();
    assert.deepEqual(said.left.map((l) => [l.reason, l.kind, l.line, l.commit?.subject]), [['his', 'added', '1. Nc3 c5', 'session: the swap']]);
    assert.match(said.left[0]!.whose!, /^his own move \(came in his device's commit [0-9a-f]{7}\); copied here from Trials, "Jobava" \(Trials01\/chTrial1@[0-9a-f]{7}\) by a session's commit/);
    assert.deepEqual(said.partly.map((p) => [p.line, p.his, p.ours, p.sessions]), [['1. Nc3 e5', 1, 2, ['1. Nc3 e5 2. Nf3']]]);
    // His 2. e4 stood in the chapter: making it the main move is the session's change.
    assert.ok(said.listed.some((l) => l.startsWith('main ') && l.includes('2. e4')), said.listed.join('\n'));
    assert.equal(said.listed.length, 2, said.listed.join('\n'));
    const md = run(`${s.repo}@${before}`, s.repo, '--study', SID, '--net').stdout;
    assert.match(md, /### Listed, with moves of his in it \(1\)\n\n- Jobava: 1\. Nc3 e5: 1 of its 2 moves of ours are his/);
    assert.match(md, /brought by a session, his all the same/);
  } finally {
    rmSync(s.dir, { recursive: true, force: true });
  }
});
