// PLAN.md §5.261: `audit.ts pools` (the route pools of §5.260 read with the app's own index and findPools, the lines that
// end at a drilled position but do not pool and why, the copies with a home proposed each), `check`'s routes over the max,
// and `apply` accepting a "transposes to" note to a position the same ops make go on. Made-up chapters only (Queen's
// Gambit lines, no repertoire of the owner's), each with a control.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { standardUci } from '../../../src/core/chess/uci.ts';
import { parseChapterFile } from '../../../src/core/pgn/parse.ts';
import { chapterFileText } from '../../../src/core/pgn/write.ts';
import type { StudyChapters } from '../../../src/core/repertoire/files.ts';
import type { Chapter } from '../../../src/core/study/model.ts';
import { poolsReport, poolsSummary, poolsText, segmentText } from '../../../scripts/audit/pools.ts';
import { continuedTwice, sansOf } from '../../../scripts/audit/study.ts';

const chapterOf = (moves: string, id: string, name = id, side = 'white'): Chapter => {
  const p = parseChapterFile(`[Event "Test: ${name}"]\n[StudyName "Test"]\n[ChapterName "${name}"]\n[Orientation "${side}"]\n\n${moves} *\n`, id);
  if (!p.ok) throw new Error(p.reason);
  return p.chapter;
};
const study = (sid: string, name: string, chapters: Chapter[], kind: 'repertoire' | 'reference' = 'repertoire'): StudyChapters => ({ sid, name, kind, archived: false, chapters });

// The home: the Queen's Gambit by 1... d5. The copy: the same position by 1... Nf6 2. c4 e6 3. Nc3 d5, continued twice.
const QG = '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Nf3 Be7 5. Bf4';
const INDIAN = '1. d4 Nf6 2. c4 e6 3. Nc3 d5 4. Nf3 Be7 5. Bf4';
// Another study of the same side: a way into the position after 4. Nf3 by our own move order (three moves of its own).
const OTHER = '1. d4 e6 2. e4 (2. Nf3 d5 3. c4 Nf6 4. Nc3)';

test('pools: a route from another study, over the max at 2 and pooled at 3; the copy with a home by his moves, by the pooling rule', () => {
  const studies = [study('Study001', 'Gambit', [chapterOf(QG, 'chQg0001', 'QG'), chapterOf(INDIAN, 'chInd001', 'Indian')]), study('Study002', 'French ways', [chapterOf(OTHER, 'chFr0001', 'French')])];
  const r2 = poolsReport({ studies, sid: 'Study001', max: 2 });
  // The route lies in Study002: the study asked about has no route of its own, but its pool is not shown either (no route here).
  assert.equal(r2.routes, 0);
  const r2b = poolsReport({ studies, sid: 'Study002', max: 2 });
  assert.deepEqual([r2b.routes, r2b.overMax, r2b.notPooled.map((n) => [n.kind, n.moves])], [0, 1, [['over', 3]]]);
  assert.equal(r2b.notPooled[0]!.line, '1. d4 e6 2. Nf3 d5 3. c4 Nf6 4. Nc3 (French)');
  assert.equal(r2b.notPooled[0]!.own, '2. Nf3 d5 3. c4 Nf6 4. Nc3', 'from where it leaves 1. d4 e6 2. e4');
  const r3 = poolsReport({ studies, sid: 'Study002', max: 3 });
  assert.deepEqual([r3.routes, r3.pools.length, r3.pooledCards, r3.overMax], [1, 1, 3, 0]);
  assert.equal(r3.pools[0]!.at, '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Nf3 (study Gambit, chapter QG)', 'the meeting as the drilled line has it, in another study');
  assert.deepEqual(r3.studies.map((s) => s.sid), ['Study001', 'Study002'], 'every repertoire study of the side, in the order given (the app\'s: studiesFromFiles)');

  // The copy: three positions continued twice (the meeting and two below it), one copy where they meet.
  const g = poolsReport({ studies, sid: 'Study001', max: 2, his: (c) => c.id === 'chQg0001' });
  assert.equal(g.continuedTwice, continuedTwice(studies[0]!.chapters).length);
  assert.deepEqual([g.continuedTwice, g.copies.length], [3, 1]);
  const copy = g.copies[0]!;
  assert.equal(copy.at, '1. d4 d5 2. c4 e6 3. Nc3 Nf6 (QG)');
  assert.match(copy.rule, /^the most of his or the quickstarter's moves below it \(3 against 0\)/);
  const cut = copy.orders.find((o) => !o.home)!;
  assert.deepEqual([cut.line, cut.moves, cut.own, cut.pools[2], cut.free], ['1. d4 Nf6 2. c4 e6 3. Nc3 d5 (Indian)', 2, '1... Nf6 2. c4 e6 3. Nc3 d5', true, undefined], 'cut at the meeting, a route of two own moves from after 1. d4: it pools');
  assert.deepEqual([g.cutOrders, g.poolAt[2], g.poolAt[3], g.poolAt[4], g.freeOrders], [1, 1, 1, 1, 0]);
  assert.match(poolsSummary(g), /^2 lines, 0 routes, 0 drilled ways, 0 pools, 0 pooled cards, 1 copy \(3 positions continued twice\), 0 routes over the max \(2\)$/);

  // No word of whose: the pooling rule decides, at a max of 1. With 3... Bb4 beside the Indian order, home in QG leaves the Indian
  // order nothing of its own once cut (its moves are 3... Bb4's line's); home in the Indian, QG's order would be a route of two
  // own moves (1... d5 2. c4 e6 3. Nc3 Nf6, from after 1. d4), over 1.
  const withBb4 = [study('Study001', 'Gambit', [chapterOf(QG, 'chQg0001', 'QG'), chapterOf('1. d4 Nf6 2. c4 e6 3. Nc3 d5 (3... Bb4 4. e3) 4. Nf3 Be7 5. Bf4', 'chInd001', 'Indian')])];
  const byRule = poolsReport({ studies: withBb4, sid: 'Study001', max: 1 });
  assert.match(byRule.copies[0]!.rule, /^the one whose other orders all pool at 1 own move or train nothing of their own$/);
  assert.equal(byRule.copies[0]!.orders.find((o) => o.home)!.line, '1. d4 d5 2. c4 e6 3. Nc3 Nf6 (QG)');
  // Copies grown apart: QG goes on two moves further. His moves in the Indian make it the home, and cutting QG LOSES those two;
  // with no word of whose, both pool either way, and the home is the one whose cut loses nothing.
  const apart = [study('Study001', 'Gambit', [chapterOf(`${QG} O-O 6. Rc1`, 'chQg0001', 'QG'), chapterOf(INDIAN, 'chInd001', 'Indian')])];
  const hisIndian = poolsReport({ studies: apart, sid: 'Study001', max: 2, his: (c) => c.id === 'chInd001' });
  assert.deepEqual([hisIndian.copies[0]!.orders.find((o) => !o.home)!.lost, hisIndian.losingOrders], [2, 1]);
  assert.match(poolsText(hisIndian, '--max'), /    LOSES 2 moves below it that the home lacks: add them to the home first/);
  const fewest = poolsReport({ studies: apart, sid: 'Study001', max: 2 });
  assert.match(fewest.copies[0]!.rule, /^the one whose other orders lose the fewest moves when cut \(0 against 2\)$/);
  assert.equal(fewest.copies[0]!.orders.find((o) => o.home)!.line, '1. d4 d5 2. c4 e6 3. Nc3 Nf6 (QG)');

  // With both alike and neither pooling, the explorer's cache, then the first in order.
  const played = poolsReport({ studies, sid: 'Study001', max: 1, played: (_c, p) => (p[1] === 'Nf6' ? 900 : 300) });
  assert.match(played.copies[0]!.rule, /^the most played order in the explorer's cache \(900 games against 300\)$/);
  assert.equal(played.copies[0]!.orders.find((o) => o.home)!.line, '1. d4 Nf6 2. c4 e6 3. Nc3 d5 (Indian)');
  const first = poolsReport({ studies, sid: 'Study001', max: 1 });
  assert.match(first.copies[0]!.rule, /^the first in the study's order: nothing above decided between 2 \(no --cache/);
  // The text: the summary first, each line from move 1.
  const text = poolsText(g, 'the default, 2');
  assert.ok(text.startsWith(`SUMMARY: ${poolsSummary(g)}\n`), text);
  assert.match(text, /COPY at 1\. d4 d5 2\. c4 e6 3\. Nc3 Nf6 \(QG\)\n  home: the most of his/);
  assert.match(text, /  cut   1\. d4 Nf6 2\. c4 e6 3\. Nc3 d5 \(Indian\); his or the quickstarter's moves below: 0\n    if cut: a route of 2 own moves \(1\.\.\. Nf6 2\. c4 e6 3\. Nc3 d5\) from after 1\. d4 \(Indian\): POOLS at 2/);
  assert.match(text, /If cut at the proposed homes: of the 1 orders cut, 1 pool at 2, 1 pool at 3, 1 pool at 4; 0 train nothing of their own \(at 2\); 0 stay lines of their own; 0 would lose moves the home lacks \(LOSES\)\./);
});

test('pools: a copy by the opponent\'s move order whose own moves its neighbours play trains nothing of its own once cut; a paused line; a move another line plays', () => {
  // 3... Bb4 beside the Indian order: cut at 3... d5, that order's moves are its neighbour's, so it adds nothing to drill.
  const indian = chapterOf('1. d4 Nf6 2. c4 e6 3. Nc3 d5 (3... Bb4 4. e3) 4. Nf3 Be7 5. Bf4', 'chInd001', 'Indian');
  const studies = [study('Study001', 'Gambit', [chapterOf(QG, 'chQg0001', 'QG'), indian])];
  const r = poolsReport({ studies, sid: 'Study001', max: 2, his: (c) => c.id === 'chQg0001' });
  const cut = r.copies[0]!.orders.find((o) => !o.home)!;
  assert.deepEqual([cut.moves, cut.free, cut.pools[2]], [0, true, false]);
  assert.match(cut.why!, /no own move past where it leaves the others: it adds nothing to drill/);
  assert.deepEqual([r.cutOrders, r.freeOrders, r.poolAt[2]], [1, 1, 0]);
  assert.match(poolsText(r, '--max'), /NOTHING OF ITS OWN: no own move past where it leaves the others/);

  // A line that transposes one move late (its last move the drilled line's) is no route, and costs nothing: NOTHING OF ITS OWN.
  const late = [study('Study001', 'Gambit', [chapterOf('1. d4 d5 2. c4 e6 3. Nc3 Nf6 (3... c6 4. e3) 4. Nf3 Be7 5. Bf4', 'chQg0001', 'QG'), chapterOf('1. d4 Nf6 2. c4 e6 3. Nc3 d5 (3... Bb4 4. e3) 4. Nf3', 'chInd001', 'Indian')])];
  const lr = poolsReport({ studies: late, sid: 'Study001', max: 2 });
  assert.deepEqual(lr.notPooled.map((n) => [n.line, n.kind]), [['1. d4 Nf6 2. c4 e6 3. Nc3 d5 4. Nf3 (Indian)', 'free']]);
  assert.match(lr.notPooled[0]!.why, /its own move is a card another line plays, trained there/);

  // Paused (a line mark in the progress log): no route, said; the control unpaused pools.
  const other = [study('Study001', 'Gambit', [chapterOf(QG, 'chQg0001', 'QG')]), study('Study002', 'French ways', [chapterOf(OTHER, 'chFr0001', 'French')])];
  const marks = new Map([['l|Study002|chFr0001|d4 e6 Nf3', 'paused' as const]]);
  const paused = poolsReport({ studies: other, sid: 'Study002', max: 3, marks });
  assert.deepEqual([paused.routes, paused.paused, paused.notPooled.map((n) => n.kind)], [0, 1, ['paused']]);
  assert.equal(poolsReport({ studies: other, sid: 'Study002', max: 3 }).routes, 1);

  // The same way in written in a second chapter (one place, two chapters) and paused there: the paused copy blocks nothing (the
  // trial study's H1, 2026-12-16), so this line pools and that one is PAUSED. Unpaused, both pool.
  const twice = [study('Study001', 'Gambit', [chapterOf(QG, 'chQg0001', 'QG')]), study('Study002', 'French ways', [chapterOf(OTHER, 'chFr0001', 'French'), chapterOf(OTHER, 'chFr0002', 'French 2')])];
  const sr = poolsReport({ studies: twice, sid: 'Study002', max: 3, marks: new Map([['l|Study002|chFr0002|d4 e6 Nf3', 'paused' as const]]) });
  assert.deepEqual([sr.routes, sr.notPooled.map((n) => [n.kind, n.moves])], [1, [['paused', 1]]]);
  assert.equal(poolsReport({ studies: twice, sid: 'Study002', max: 3 }).routes, 2, 'control: unpaused, both pool');
  // An own move another live line plays (4. Nc3, French 2 going on past the meeting with 4... Be7 5. Bg5): trained there, the
  // route adds nothing of its own, as before.
  const shared = [study('Study001', 'Gambit', [chapterOf(QG, 'chQg0001', 'QG')]), study('Study002', 'French ways', [chapterOf(OTHER, 'chFr0001', 'French'), chapterOf('1. d4 e6 2. e4 (2. Nf3 d5 3. c4 Nf6 4. Nc3 Be7 5. Bg5)', 'chFr0002', 'French 2')])];
  const sh = poolsReport({ studies: shared, sid: 'Study002', max: 3 });
  assert.deepEqual(sh.notPooled.map((n) => n.kind), ['free']);
  assert.match(sh.notPooled[0]!.why, /its own move is a card another line plays, trained there/);

  // A reference study makes no cards: refused in words; the other side's chapters are not read.
  assert.throws(() => poolsReport({ studies: [study('Study003', 'Ref', [chapterOf(QG, 'chRef001')], 'reference')], sid: 'Study003', max: 2 }), /reference study: it makes no cards/);
  const black = poolsReport({ studies: [...other, study('Study004', 'Black ways', [chapterOf(QG, 'chBl0001', 'B', 'black')])], sid: 'Study002', max: 3 });
  assert.deepEqual(black.studies.map((s) => s.sid), ['Study001', 'Study002'], 'the black study not read');
});

test('pools: the ways weighted by the games from the explorer\'s cache (§5.262), the positions read named; one missing, equal turns', () => {
  const studies = [study('Study001', 'Gambit', [chapterOf(QG, 'chQg0001', 'QG'), chapterOf(OTHER, 'chFr0001', 'French')])];
  const fens = new Set<string>();
  const counted = poolsReport({ studies, sid: 'Study001', max: 3, noCopies: true, wayFens: fens });
  assert.equal(counted.pools[0]!.turns, 'in equal turns (no --cache)');
  // The positions before the opponent's moves on both ways from move 1: 1... d5, 2... e6, 3... Nf6 on the drilled
  // way; 1... e6 (after 1. d4 too), 2... d5, 3... Nf6 on the route.
  assert.equal(fens.size, 5);
  // Every legal move equally likely: a way's reach is the product of 1 / the number of moves at each position.
  const games = (fen: string) => {
    const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
    const moves = [...pos.allDests()].flatMap(([from, tos]) => [...tos].map((to) => standardUci(pos, { from, to })));
    return { total: 100, moves: moves.map((uci) => ({ uci, san: '', share: 1 / moves.length })) };
  };
  const r = poolsReport({ studies, sid: 'Study001', max: 3, noCopies: true, games });
  const ways = r.pools[0]!.ways;
  assert.equal(r.pools[0]!.turns, "by the games (the explorer's cache)");
  assert.ok(ways.every((w) => w.reach! > 0));
  assert.ok(Math.abs(ways[0]!.share / ways[1]!.share - ways[0]!.reach! / ways[1]!.reach!) < 1e-9);
  assert.equal(poolsReport({ studies, sid: 'Study001', max: 3, noCopies: true, games: (f) => (fens.has(f) && f.includes(' b ') ? undefined : games(f)) }).pools[0]!.turns, "in equal turns (the explorer's cache lacks a position on a way)");
});

test('segmentText numbers a part of a line from its place', () => {
  const c = chapterOf(QG, 'chQg0001');
  assert.equal(segmentText(c, sansOf(QG), 3), '2... e6 3. Nc3 Nf6 4. Nf3 Be7 5. Bf4');
  assert.equal(segmentText(c, sansOf(QG), 4), '3. Nc3 Nf6 4. Nf3 Be7 5. Bf4');
});

/* ---- the commands, over a scratch data repo ---- */

const script = new URL('../../../scripts/audit/audit.ts', import.meta.url).pathname;
const baseEnv: NodeJS.ProcessEnv = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
delete baseEnv['REPWORKS_EXPLORER'];
const run = (...args: string[]) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: baseEnv });
const SID = 'Study001';

function repoWith(dir: string, studies: Record<string, { name: string; chapters: Record<string, string> }>, targets: Record<string, number> = {}) {
  const repo = join(dir, 'data');
  const file = (path: string, text: string) => {
    mkdirSync(join(repo, path, '..'), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  file('repworks.json', '{ "format": 1 }\n');
  for (const [sid, s] of Object.entries(studies)) {
    file(`studies/${sid}/study.json`, `${JSON.stringify({ format: 1, id: sid, name: s.name, kind: 'repertoire', chapters: Object.keys(s.chapters) })}\n`);
    for (const [id, moves] of Object.entries(s.chapters)) file(`studies/${sid}/${id}.pgn`, chapterFileText(chapterOf(moves, id, id)));
  }
  file(`notes/${SID}/audit.json`, `${JSON.stringify({ v: 1, study: SID, chapters: Object.fromEntries(Object.keys(studies[SID]!.chapters).map((k) => [k, { depth: 4 }])), subtrees: {}, targets: { continuedTwice: 9, ...targets }, exceptions: [], flags: [] }, null, 2)}\n`);
  spawnSync('git', ['init', '-q', repo], { env: baseEnv });
  spawnSync('git', ['-C', repo, 'add', '-A'], { env: baseEnv });
  spawnSync('git', ['-C', repo, 'commit', '-q', '-m', 'session: the study'], { env: baseEnv });
  return { repo, file };
}

test('audit.ts pools over a data repo: the max from settings.json or --max, the studies read named, --json; check counts the routes over the max against its target', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-pools-'));
  try {
    const d = repoWith(dir, { [SID]: { name: 'Gambit', chapters: { chQg0001: QG, chFr0001: OTHER } }, Study002: { name: 'Other', chapters: { chOt0001: '1. d4 d5 2. Nf3' } } });
    const two = run('pools', d.repo, '--study', SID);
    assert.equal(two.status, 0, two.stderr);
    assert.match(two.stdout, /^SUMMARY: 3 lines, 0 routes, 0 drilled ways, 0 pools, 0 pooled cards, 0 copies \(0 positions continued twice\), 1 route over the max \(2\)\n/);
    assert.match(two.stdout, /routes of at most 2 own moves \(the default, 2: settings\.json has no train\.routePoolMoves\); the side's repertoire read \(white\): Gambit \(Study001, 2 chapters\), Other \(Study002, 1 chapter\)\./);
    assert.match(two.stdout, /OVER THE MAX  1\. d4 e6 2\. Nf3 d5 3\. c4 Nf6 4\. Nc3 \(chFr0001\)\n    own moves \(3\): 2\. Nf3 d5 3\. c4 Nf6 4\. Nc3; 3 own moves, more than 2/);
    d.file('settings.json', '{ "format": 1, "train": { "routePoolMoves": 3 } }\n');
    const three = run('pools', d.repo, '--study', SID, '--json');
    const report = JSON.parse(three.stdout) as { max: number; routes: number; drilled: number; pools: { at: string; ways: { kind: string; moves: number; share: number }[]; turns: string }[] };
    assert.deepEqual([report.max, report.routes, report.drilled, report.pools[0]!.at], [3, 1, 1, '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Nf3 (chQg0001)']);
    // The drilled way is route 1 (§5.262): the QG's own moves from where it leaves the others (1. d4 d5, which
    // Study002 plays too), in equal turns without --cache.
    assert.deepEqual(report.pools[0]!.ways.map((w) => [w.kind, w.moves, w.share]), [['drilled', 3, 0.5], ['route', 3, 0.5]]);
    assert.equal(report.pools[0]!.turns, 'in equal turns (no --cache)');
    assert.match(run('pools', d.repo, '--study', SID).stdout, /POOL at 1\. d4 d5 2\. c4 e6 3\. Nc3 Nf6 4\. Nf3 \(chQg0001\): 2 ways \(the drilled way and 1 route\), walked in equal turns \(no --cache\)\n  route 1 \(the drilled way\): 1\. d4 d5 2\. c4 e6 3\. Nc3 Nf6 4\. Nf3 \(chQg0001\)\n    own moves \(3\): 2\. c4 e6 3\. Nc3 Nf6 4\. Nf3; it leaves the others after 1\. d4 d5 \(chQg0001\); 50% of the walks\n  route 2: 1\. d4 e6/);
    assert.match(run('pools', d.repo, '--study', SID, '--max', '1').stdout, /routes of at most 1 own moves \(--max\)/);
    // check: no target reads as none (ok, the count said); a target of 0 misses on the one route over settings.json's max.
    d.file('settings.json', '{ "format": 1, "train": { "routePoolMoves": 2 } }\n');
    assert.match(run('check', d.repo, '--study', SID).stdout, /ok\s+routes over the max: 1 line\(s\) end at a position drilled elsewhere with more than 2 own moves \(settings\.json's train\.routePoolMoves\), so they train as lines of their own \(no target: audit\.json's targets\.routesOverMax\)/);
    const audit = join(d.repo, 'notes', SID, 'audit.json');
    writeFileSync(audit, readFileSync(audit, 'utf8').replace('"continuedTwice": 9', '"continuedTwice": 9, "routesOverMax": 0'));
    const missed = run('check', d.repo, '--study', SID);
    assert.equal(missed.status, 1);
    assert.match(missed.stdout, /MISS\s+routes over the max: 1 line\(s\) .*\(target at most 0\)/);
    assert.match(missed.stdout, /1\. d4 e6 2\. Nf3 d5 3\. c4 Nf6 4\. Nc3 \(chFr0001\): 3 own moves, more than 2/);
    // Control: at a max of 3 (the setting), none over.
    d.file('settings.json', '{ "format": 1, "train": { "routePoolMoves": 3 } }\n');
    assert.match(run('check', d.repo, '--study', SID).stdout, /ok\s+routes over the max: 0 line\(s\)/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('apply: a "transposes to" note to a position the same ops make go on is accepted; one to a position that ends there stays refused', () => {
  const dir = mkdtempSync(join(tmpdir(), 'repworks-pools-apply-'));
  try {
    const d = repoWith(dir, { [SID]: { name: 'Gambit', chapters: { chQg0001: '1. d4 d5 2. c4 e6 3. Nc3 Nf6', chInd001: '1. d4 Nf6 2. c4 g6' } } });
    const scratch = join(dir, 'scratch');
    assert.equal(run('scratch', d.repo, '--study', SID, '--to', scratch).status, 0);
    const ops = join(dir, 'ops.json');
    // The same ops extend the home past the meeting and add the other order ending in a note there.
    writeFileSync(ops, JSON.stringify([
      { chapter: 'chInd001', lines: ['1. d4 Nf6 2. c4 e6 3. Nc3 d5 { transposes to 1. d4 d5 2. c4 e6 3. Nc3 Nf6 (chapter chQg0001) }'] },
      { chapter: 'chQg0001', lines: ['1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5'] },
    ]));
    const ok = run('apply', scratch, '--study', SID, '--ops', ops);
    assert.equal(ok.status, 0, ok.stdout + ok.stderr);
    assert.match(readFileSync(join(scratch, 'studies', SID, 'chInd001.pgn'), 'utf8'), /3\. Nc3 d5 \{ transposes to 1\. d4 d5 2\. c4 e6 3\. Nc3 Nf6 \(chapter chQg0001\) \}/);
    // Control: the same note where the home ends at the meeting (nothing goes on there) is refused, nothing written.
    const scratch2 = join(dir, 'scratch2');
    assert.equal(run('scratch', d.repo, '--study', SID, '--to', scratch2).status, 0);
    writeFileSync(ops, JSON.stringify([{ chapter: 'chInd001', lines: ['1. d4 Nf6 2. c4 e6 3. Nc3 d5 { transposes to 1. d4 d5 2. c4 e6 3. Nc3 Nf6 (chapter chQg0001) }'] }]));
    const refused = run('apply', scratch2, '--study', SID, '--ops', ops);
    assert.equal(refused.status, 1, refused.stdout + refused.stderr);
    assert.match(refused.stdout, /NOTHING WRITTEN/);
    assert.doesNotMatch(readFileSync(join(scratch2, 'studies', SID, 'chInd001.pgn'), 'utf8'), /transposes to/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
