# Comparing systems: `grow` and `compare`

Read this when the owner or the coordinator asks to compare two or more **systems** (a move of ours at a
decision and everything below it: "f3 here too", "Bf4 against ...Bf5", "g4 against Nf3 then h4") or to build
one out. PLAN.md §5.289. Nothing here writes to the study: each system is grown in a work folder, applied on a
scratch clone, judged and compared there; what he chooses is applied by a later batch (SKILL.md, "Preparing
while he reviews or edits").

**The shape.** The scout (deeprep, or a first Practical look) shortlists systems. Each one is then *grown
under the audit's own rules* (`grow`): our moves by the close-call rules, the replies by their share and reach
(2% or more, down to the lowest bar, which only limits how far it searches), then the judge's reading of what is
drilled. No reply is cut or left out for a limit on rarity or width alone (the owner, 2026-12-23; PLAN.md §5.316): a narrow
one is grown like any other, and `grow.md` lists the drilled replies only a limit speaks against, each a session's call.
**The result is a proposal**: which system is played is his choice, and its moves need no second audit. Where a grown tree is
written into lines the study has, what it makes longer for a good reason needs no review, and what it would end sooner or make
a clickable line goes into his review list first (the owner, 2026-12-24; PLAN.md §5.325). Do not write a tree builder of your own; a rule `grow` lacks is a fault of the tool, to report.

## 1. Define each system

A system is a root (the position where we move, from move 1), what it cuts, and its own moves:

- `--cut "<a line to and with a move of ours>"`: the move the system replaces, with all below it. Every note
  that led into it takes the subtree that stood below its position, whole, with its comments; `grow.md` lists
  each (`Moved whole`) and any comment of his beside it that names the transposition (`CHECK`): his text, so a
  question to him or an edit the applying batch makes at his word, never the tool's.
- **A root another order reaches by a note** (PLAN.md §5.305: 1. Nc3 d5 2. d4 e6 3. Bf4 Bb4 4. e3 Nf6 is a note into
  2... Nf6 3. Bf4 e6 4. e3 Bb4): give the root where the chapter goes on as `--line`, and `--cut` our move there. The
  note leads into the root itself, so it keeps leading there, to the grown system; it takes no subtree (`grow.md`'s
  "**Into the root, kept**", grow.json's `intoRoot`), and the root's reach counts both orders. A note into a position
  inside what is cut still takes that subtree (`Moved whole`). `--line` at the note's own order stops with the note, the
  place and the `--line`/`--cut` to give there. `compare --at` and `--deep-like` take either order (read where the chapter
  goes on, said on stderr), and `compare`'s "Reached" row shows each decision's reach over every order.
- `--force "<the line where we move> => <move>: <reason>"`: the system's own move, taken whatever the
  measures say (the decision itself: "System F: f3 with ...Nf6 and Bf4 in too.").
- `--prefer "<line> => <move>: <reason>"`: a plan move, kept against a Practical edge under 3 where neither
  engine has a row near the top 0.30+ above it (the system's move in a twin line; the move a deck rule gives). It is
  read first, before the data-backed rule, the engines' rule and the siblings' move, and stands where it is Practical's
  top (the rule names "the plan move"). Past 3 it loses, and `calls.json` says so.
- Both take a reason, kept with the choice. Keep them in a file in the batch folder, `--plan plan.json`:
  `{ "cut": [...], "force": [{ "at", "move", "reason" }], "prefer": [...], "sentences": { "<the line with our
  move>": "one sentence" } }`.

Everything else `grow` chooses itself. Rule 13 holds by construction: every move is chosen over all the
panel's rows.

## 2. Grow

```sh
t grow-F $A grow $D --study $S --chapter $C --system F --line "<the root>" --plan $B/plan-F.json \
  --dir $W/grow-F --cache ~/cache/a --sf-cache ~/cache/sf --ort-node ~/ort > $W/grow-F.log 2>&1
cat $W/grow-F/grow-steps.log >> $B/steps.log
```

- Defaults: `--batch 24` (positions a Practical run; each run of practical.ts reads the cache folder once), `--depth 10` (our moves from the root), `--rounds 6`
  (the judge's readings of the result). A budget: `--minutes N` or `--positions N`; it stops with the most
  reached part done (exit 1, `NOT COMPLETE`), and the same command goes on from `$W/grow-F/tree.json`.
- **A root past the games** (a line of his that ends on the opponent's move where no game goes, the batch
  h2-apply-2026-12-16): grow it like any root. Its reach is that of the part of its line the games reach, times Maia 3's
  likelihood of each opponent's move after it (the games' share where the position has 20 games or more and the move
  was played), as `--deep-like` reads a reply under the thin bar; `grow.md`'s head says so, with each share. It stops
  (exit 2, in words) only where the games on the way are missing (run without `--offline`, or with the explorer that has
  them) or Maia gives a move of the line no chance. Our move there is chosen by the same rules as anywhere: no need to
  choose it by hand with `practical`.
- **A stop** (exit 2) ends in one sentence: what the command opened is let go first, in order (its Practical runs, the
  lookups, the engines, Maia, fetch's sockets), so a stop no longer ends in Node's `Assertion failed: !(handle->flags &
  UV_HANDLE_CLOSING) … async.c` (exit 127) on his PC; untested there, so an exit 127 after a stop is still a fault to
  report, with the sentence before it. A file Windows holds for a moment (a virus scanner, the indexer) is written again
  after a pause, a `note:` on stderr says so; only a write that fails for about 4 seconds stops the command.
- **Other systems of the batch**: give their work folders as `--reuse-from $W/grow-H1` (several times): a position
  one of them asked at Practical the same way (the same settings, the same moves asked, every row done, at most
  `--reuse-days` old, audit.json's `screen.reuseDays`, 14) is taken from its report, not searched again; the study's
  batch folders are read too. `--no-reuse` reads none. `grow.md` says how many it took.
- **Equal depth, by default** (PLAN.md §5.308; the owner, 2026-12-21, after 5. Ne2's "17 positions of ours against 58" for
  5. Bd3: "mostly because it's super shallow? It doesn't cover nearly the same depth as Bd3"; his correction 1 in
  coordination.md): where another system is played at the root (a different move of ours from its position, in any
  repertoire or trial chapter of the side, in any study of the data repo, by any move order; the move `--cut` counts),
  `grow` takes `--deep-like` to it by itself, the one with the most below it, and says so in grow.md's head (`Deep mode`,
  `taken by itself`). `--deep-like` reads its line in any such chapter (the grown chapter first), `--deep-like-chapter
  <study id>/<chapter id>` names the chapter (5. Bd3 in JX3v8kXM/k2kyJU1R, where the trial chapter BU3dUMdA holds a larger
  copy of it with its own 7. Ne2 below), `--deep-like-from <checkout>` reads another checkout. `--no-deep-like "<reason>"`
  opts out, its reason in grow.md: only for a tree that is not compared (a sideline built out), never to save time.
  grow.md's head checks the depth by compare's own tolerance (`Depth reached`: met, or NOT MET, a finding where this tree is
  the shallower) and says where reply shares past the games are Maia's alone.
  **Both of compare's bars are aimed at** (PLAN.md §5.309): the floor meets the reach, then line ends are carried on by their
  most played reply alone, as few as bring the median line end to the other system's move (less `compare.depth.moves`);
  `Carried on narrowly` lists them. `NOT TO THE BAR` says the two bars cannot both be met for this pair (a wide tree against a
  narrow one): his or the coordinator's word on which holds, before another run. `DEPTH NOT MET` under Findings says how to go
  on: the same command where the budget stopped it, else a new folder (a grown tree has nothing left for a re-run).
  **Past a note, and against a single move** (PLAN.md §5.310): a line that ends in a "transposes to" note is followed to where
  its position goes on, in the existing system and in this tree, so a system that transposes at once is as deep as what it
  leads to (the head counts the ends past a note). Where the other system is a single-move branch, nothing below its move,
  the like depth is the move itself: `Deep mode: not applied`, met at once, the tree grown at the judge's bars.
- **Equal depth** (`--deep-like "<the existing system's line, to and with its move>"`, the owner, 2026-12-16): grown as
  deep as the existing system by one measure of reach (the median reach of its drilled line ends; `--deep-floor N` for 1
  in N), a reply's share Maia's likelihood where the games after our move are under 20 (`--thin`), and drilled whole down
  to that depth. Use it whenever systems are compared and one of them is the study's deep hand-built tree. Read grow.md's
  `Depth`: the existing system's line ends and this tree's, lowest, quartiles, highest; their medians should meet, and
  the tool aims them so (it lowers the floor and grows on while this tree's median is more than 15% above the target,
  each step on the floor's line); give no `--deep-floor` with `--deep-like` unless a floor is what you want. The
  tree is several times larger than at the judge's bars: give it a `--minutes` budget and run again to go on, or let it
  run (30 to 40 s a position with a cold cache).
- **An alternative's replies** (a branch of a choice: two moves of ours at the root, the batch oo-replies-2026-12-17):
  `--line "<the position where we move>" --force "<that line> => <the branch's move>: <reason>"`, no `--cut`. The tree is
  grown below that branch: its move and comments stay (the tree's comment on it is appended after his), what stood below
  it is cut and grown again, the other branches and the choice stand, and `apply` takes `ops.json` without
  `--drop-alternatives`. His moves of ours below the branch are kept (forced) and listed in `grow.md`; a `--force` or
  `--prefer` at one of those positions takes its place, and `--cut "<a line to and with one, below the branch>"` grows that
  position afresh. Read `grow.md`'s "His words below the branch": his comments there go with the cut; put back what still
  holds (an op `append` beside `ops.json`, applied with it).
- **Growing on below a move that stands** (PLAN.md §5.296; the batch h2-sidelines-2026-12-18): a root with one move of
  ours (no choice) is grown on below that move with no `--force`, the move kept (forced) as a branch's is, his moves below
  it kept; `--cut` it to grow another in its place (a `--force` of another move without that cut is refused). Below a
  branch or such a move, **`--keep-below`** keeps what stands below drilled as it is, every move and comment of his, and
  the tree only adds (no cut there; a reply he drills is no comment line; the tree's words on a move of his appended after
  his text). Use it for a line re-homed whole, or a branch whose replies he has decided; without it what stood below is cut
  and grown again by the audit's rules (his undiscussed replies judged as a session's), as before.
  **His kept lines that end on the opponent's move** are ended on ours by the same rules (PLAN.md §5.309); grow.md's head
  lists each one ended, and each one left with the reason (engines only, no game, the budget): those are the batch's to
  settle (explore the position, `--explore-out` holds it, or a question to him), and `check`'s "lines end on our move" counts
  them.
- **A fresh regrow below the root's move: `--regrow`** (PLAN.md §5.308; the batch ne2-regrow-2026-12-21: grown on below
  5. Ne2, its 47 moves of ours below were kept as forced and nothing was regrown, and `--cut` of 5. Ne2 was refused because
  the root then went on in another chapter): below the root's move (the study's one move there, or a branch given by
  `--force`) only his **discussed** moves are kept as forced, by the judge's meaning (§5.258: corrections.md, audit.json's
  exceptions or width.keep, a review list he answered); every other move of ours below is chosen again by the rules.
  grow.md's `Regrown` lists what was kept and why, and every move not kept, his apart (for his review list: where the tree
  now plays another move there, the change is his to see) from a session's. Use it to grow a tree again under changed
  rules; not with `--keep-below`. `growreplay --md` ends with this command for the tree it replayed.
- **An order into a line end of the study** (a drilled position the study goes on from nowhere, as 6. O-O-O Nc6 7. g4 into
  6. g4 Nc6 7. O-O-O): grow ends it with one "transposes to" note and grows nothing below it, as into any drilled
  position; `grow.md` names each ("Into a line end of the study"). The replies there are the line end's own: judge it with
  both orders in (`round --line "<the line end>"`, or a grow at it, `--after` this one).
- **Two decisions of one system** (a system that changes our move at two positions, as H1 at 7. h4 and at 6. h4):
  grow the first, then the second with `--after $W/grow-H1-d1` (several times, in the order applied). The second is
  grown on the study with the first's ops applied: its cut sees what the first moved (an order that met a cut subtree
  by position is moved whole again, `Moved whole … by position`), its lines meet the first's by position, and the first
  decision's root is judged again on the result of both (grow.md's `Earlier decisions, judged again with this one`): a
  reply the first left in a comment that the second's orders now reach enough to drill is drilled to the answer the
  comment gives, its piece of the comment taken out; one with no answer there is a finding, for a round. Apply both in
  that order (`apply --ops $W/grow-H1-d1/ops.json,$W/grow-H1-d2/ops.json`). Grown apart, the two missed both (the batch
  h4-deep-2026-12-16); `apply` now refuses ops that leave an order ending where nothing goes on any more (`--drop-notes`
  lets them).
- **The cache folder**: a store of 256 MB or more is compacted when a command opens it (each key's last good record,
  a ChessDB record past 7 days dropped; what any read returns is the same) where 10% of it or more can go, else left as
  it is and said (`not compacted: … could go`), and `cache-pull`/`cache-push` compact the folders they read whenever
  anything can go; each says what it dropped. A store past Node's longest string (537 MB, the batch
  h4-plan-2026-12-16) is read line by line.
- **Time**: with a cold cache, about 16 s a position at Practical depth 5 and 20 s at depth 7 (ChessDB's lookups, three
  in flight, are most of it), about 3 s when the caches hold it; Stockfish runs beside Practical; the judge about 12 s a
  position on its first reading. All told, with a cold cache, 30 to 40 s a position grown: F (236 positions, 78 at
  depth 7) took 2 h in h4-plan-2026-12-16 (30 s), N (87) 57 min (39 s), Bg5 (70) 48 min (40 s); the growing part about
  a fifth less since Stockfish runs beside Practical (measured by `node scripts/audit/growreplay.ts <tree.json.gz>` on
  F's and N's kept trees), the judge's part unchanged. With the caches warm (a system grown again), a few minutes. The tree grows every reply
  the judge's bars reach, the narrow ones too since PLAN.md §5.316, so it is more than twice a hand-built one. `grow-parts.txt` adds up a stopped run and the run that
  resumed it, with the wall time.
- One process that asks ChessDB at a time: do not run two `grow`s side by side (or set
  `REPWORKS_CHESSDB_IN_FLIGHT` as for any two).
- Exit 0: grown, and its own judge meets every target. Exit 1: a finding, listed under `Findings` in
  `grow.md` (a target the judge still misses, a budget's stop, a note the ops would drop, lint). Exit 2: a
  stop (the local explorer, ChessDB's rate limit, usage); run the same command, it resumes.
- Changing a force, a plan move or a cut is another tree: `--fresh` grows it again (what Practical answered
  is kept in `$W/grow-F/practical/` and the caches, so only what changed is asked).

**Read `grow.md`**, then `calls.json`:

- `ASK`: the measures point two ways (a forced move 3+ under Practical's top; the data-backed move 3+ under a top
  that rests on a handful of games; no row at all). Each is his: a question in the list, with your recommendation.
- `CLOSE`: the choice moved off Practical's top inside 3 points (a plan move, the data-backed rule, the engines, a
  transposition, the siblings' move, the safer move, or ChessDB where the top is not read), or our move is not the
  siblings' while theirs was within 3. Practical's top kept with another row within 3 is no `CLOSE` (`calls.json` has
  the numbers). Read the rule and the numbers; where the fit says otherwise (a twin line, a deck rule, the games), give
  it as `--prefer` with the reason and grow again. `grow.md` lists them in the tree first, then in comments.
- `SIBLING DIFFERS` with `CLOSE` and "chosen after it" in the reason: the most reached reply was chosen before
  its siblings, which then formed a pattern with another move inside 3 points of ours. The rule keeps the
  siblings' move: give it as `--prefer` and grow again (`--fresh`), or keep ours and write why.
- The section `Risk` in `grow.md` (rules.md section 1, his words of 2026-12-15 and 2026-12-16: common replies
  that all stay good, "judged on the deep scores ... and the worst-case lines, never on the raw score alone").
  The tool reads every move reply by reply, twice: at the choice on Practical's depth 7 after each reply, and
  after the tree is grown with each reply's score backed up through the lines below it (`deep` and
  `worstLine` in `calls.json`). A reply is common at 10% or more, or at 5%+ where still reached at the
  judge's lowest bar; the weakness is a common reply under 50%.
  - `RISK`: the move was taken over Practical's pick, inside 3 points, because the pick has a common reply
    under 50 and this move's worst common reply is 3 or more above it. `RISK UNPROVEN`: the backed-up scores do
    not bear it out. Then, and whenever the choice matters to the system, grow the pick as a system of its own
    (`--force`) and `compare` the two: only that gives the pick's own backed-up scores and worst-case lines.
  - `UNDER 50`: after preparation a common reply still scores under 50. Read its worst-case line: a better
    move below it (a `--prefer`), or a weakness of the system to name in the report.
  - `ASK` with "clearly safer": outside 3 points Practical's pick stands; a candidate within 5 is clearly
    safer. His to weigh: a question with both moves' replies, and both grown and compared where it is close.
  - `TRAP`: the edge rests on one reply while another common reply is under 50. A word for the report, no
    rule: an edge carried by the most common reply is no weakness in itself.
  - No decision of his is built in: 4. Bg5 against 4. g4 at 1. Nc3 d5 2. d4 Bf5 3. f3 Nf6 is undecided
    (rules.md), to be measured by growing both.
  - The numbers are `audit.json`'s `grow.risk` (`share`, `minShare`, `margin`, `good`, `bad`, `spread`,
    `part`).
- `CONFLICT` (his rule of 2026-12-16, about 14:30 UTC; DECISIONS.md): the engines' gap in win points against Practical's
  lead, one to one. With rule `the engines outweigh Practical` the tool took the engines' move (Practical's pick named);
  without, ours stayed with the engines' move 4+ win points better. Either way a high item for his list, both numbers in
  it; a plan or system move named as such ("Qxf4 is the plan move; the engines have exf4 7.0 win points better").
- `CDB TIE` / rule `ChessDB breaks the tie` (his rule of 2026-12-21, rules.md section 2, PLAN.md §5.307): within 3 of the
  top at Practical, ChessDB's best by 15 cp (10 where its best is at 0.00 or under; `grow.cdbTie`) was taken over the move
  the other rules chose (named, with its rule: a plan or siblings' move gives way), Stockfish not 0.30 against it. A forced
  move stays, flagged CLOSE with the tie-break's words. Read it like a CLOSE; his to turn back with `--force`.
- `LOST ROW` (high, the owner, 2026-12-21): the call never said why it did not take a row that was the top on what
  Practical said, or that both engines had ahead within 5. Never applied silently: grow the position again (since §5.307 a
  row Practical does not read is a contender, goes to depth 7 and Stockfish, and Maia's re-ask feeds the rules), or
  `--force` with his reason. `check` counts them (0 in a repertoire study). `growreplay <tree.json.gz> --md replay.md`
  lists them on an older tree, with the choices the rules of §5.307 change and the asks they need.
- `ENGINE ONLY` and `SHARP` (his rule of 2026-12-16, rules.md section 1): where Practical had no row or a row near the top
  was UNVALUED, the tool asked Practical with Maia's replies first (its values feed the ordinary rules; a row it returns
  unchanged is named: on under 10 games its replies are Maia's already, so what the row lacks is ChessDB's values); a move that still rests on the engines alone is ENGINE
  ONLY (fine in a trial, never in the repertoire: explore it, or decide it by hand and say so in the report), or SHARP
  where the position is an only move, a tactic or a check. Give `--explore-out $W/sharp-F.pgn` (both kinds, comment
  lines' too) and run cdbexplore on it
  (`explore-run`, as for `explore-pgn --moves`) before the system goes into the repertoire; `check` counts ENGINE ONLY
  moves against `targets.engineOnly` and `apply` warns. A move settled later keeps its old call until a batch writes a
  SETTLED record for it with the evidence (PLAN.md §5.305), in `$B/settled/calls.json`, one entry a move: `{ "line": "<the
  position where we move, from move 1>", "move": "<our move>", "flags": ["SETTLED"], "how": "<explored with cdbexplore,
  then …>", "practical": { "depth": 5, "rows": [{ "san": "<our move>", "value": 55.1 }, { "san": "<another>", "value": 54.0
  }] } }`, the rows as Practical gave them when asked again (depth 5 or more, every row valued, none 3+ above our move).
  It cancels the ENGINE ONLY and SHARP calls of that position and move in every batch folder; `check` names each it
  cancelled, from which batch, with the numbers, and each record without that evidence ("not cancelling"). A move decided
  by hand against Practical is no SETTLED record: it stays counted, and the report says why. A changed move or an ended
  line needs none.
- `REFUTED` (his rule of 2026-12-16, DECISIONS.md): a move both engines put 0.50+ behind their best and at 0.00 or under
  is never chosen on Practical alone. With `CLOSE`: the tool took the best move the engines keep within 5 points; read the
  refuted move's numbers. With `ASK`: none is within 5 (or a plan move was refuted): his question, both moves named.
  `REFUTATION 9... Nxd4: found by …`: the engines' best reply after our move, worse for us than the worst common reply,
  named whatever its share; say it in the report where the line is his to weigh.
- `Sentences the tool wrote`: where our move is not the siblings', the tool writes the numbers only. Write
  the reason in words (what in this position makes the other move wrong), check it (rule 2: every claim rests
  on a tool's output), and give it in the plan's `sentences`.
- `Line ends that scored badly`: carried on by the tool; the lines under "For audit.json's width.keep" go
  into `width.keep` when the system is applied. `THE POSITION` is his to weigh (an earlier deviation).
- `Depth` (deep mode): the floor, the existing system's line ends and this tree's by the same measure, and how many
  drilled replies were weighed by Maia (calls.json's `share`: `Maia` where the reply into the position was).
- `Single-move branches` (rules.md section 3, pass 2's rule): at a position with three or more, the tool extends them
  by their most played reply, the most reached first, until two are left (the judge keeps such an extension). Each
  `extended:` line is drilled against the judge's letter for that reason. A position left with two is a judgement: name
  each branch in the report with its reason (its one move important to know). `not extended:` says why (no games after
  our move, a note).
- `apply needs --drop-alternatives` in the head: a cut takes a branch of a choice (two moves of ours at one node) out
  while its position stays. That is his word to give: name it in the report's question; `apply` refuses without it.
- `Moved whole … by position, with no note`: an order that met the cut subtree by position alone (its line ended where
  the subtree went on) took it, as a note's line does. A `Findings` line "an order that met what is cut by position" is
  one that could not.
- A move of ours into a position the study continues from ends its line with one "transposes to" note on that move;
  nothing is grown below it.
- Keep in the batch folder: `calls.json`, `grow.md`, `grow.json`, `judge-check.txt`, `ops.json`, `tree.json`
  (gzip it when large), the plan, and `practical/` (`judge --practical`, `ends --prepared`, `siblings` and
  `compare` read the kept reports).

## 3. Apply on a scratch clone, and confirm

```sh
$A scratch $D --study $S --to ../scratch-F
t apply-F $A apply ../scratch-F --study $S --ops $W/grow-F/ops.json --base $(cat $B/base.txt)
git -C ../scratch-F add -A && git -C ../scratch-F commit -qm "session: system F"
# The judge once more, as a batch's gate (grow ran the same code in its own process; this costs little: the caches hold it):
t round-F $A round ../scratch-F --study $S --chapter $C --line "<the root>" --dir $W/F --name r1 \
  --from $W/now/judge.json --cache ~/cache/a --sf-cache ~/cache/sf --base $(cat $B/base.txt)
# Rule 13's screen and check, lint, the structure:
t since-F $A moves ../scratch-F --study $S --since $(cat $B/base.txt) --dir $B/since-F --cache ~/cache/a \
  --sf-cache ~/cache/sf --ort-node ~/ort
$A screened ../scratch-F --study $S --since $(cat $B/base.txt) --dir $B
$A lint ../scratch-F --study $S --since $(cat $B/base.txt) --cache ~/cache/a --sf-cache ~/cache/sf
$A check ../scratch-F --study $S --deck --cache ~/cache/a > $W/check-F.txt
$A ends ../scratch-F --study $S --chapter $C --line "<the root with our move>" --cache ~/cache/a --prepared
$A pools ../scratch-F --study $S; node scripts/validate-data.ts ../scratch-F
```

`$W/now/judge.json`: `judge --out` on today's subtree at the base (`inventory --line`, `difficulty
--inventory`, `judge --base … --out`), which also gives the "Now" column's counts. A `round` that names a
miss after `grow` exited 0, or a `CHANGE?` in the screen on a move `grow` chose, is a **fault of the tool**:
log it (`step fault:`), report it with the row, and settle it by hand (a `--prefer` or `--force` with the
reason, then `--fresh`).

Neighbouring subtrees that gain reach through the system's new notes want their own `round`: `grow.md`'s
notes name where they lead; run it on each and name what the judge asks there in the report.

## 4. Compare

```sh
t compare $A compare $D --study $S --chapter $C --system "Now=$D" --system "F=../scratch-F" --system "N=../scratch-N" \
  --at "<decision 1, where we move>" --at "<decision 2>" --cache ~/cache/a --sf --sf-cache ~/cache/sf \
  --practical $W/grow-F/practical --practical $W/grow-N/practical --ask --dir $W/compare --ort-node ~/ort \
  --judged "Now=$W/now/judge.json" --judged "F=$W/F/judge-r1.json" \
  --deck-check "Now=$W/check-now.txt" --deck-check "F=$W/check-F.txt" \
  --deep "Now=$B/engine/deep/eval-now.txt" --deep "F=$B/engine/deep/eval-F.txt" --out $B/compare.md --json
```

The risk rows are read after preparation: from the decision down, each reply's score is backed up through
the system's own moves below it (by position, a transposition followed anywhere in its chapters), on the
reports kept. `Our move, backed-up score` is that score with the positions counted (and how many had a
report: the rest stand on Practical's value after the reply; `--first 40` widens what `--ask` asks),
`Common replies after preparation: worst, spread, under 50%` and `Worst-case line` (the common reply where
we score lowest, level by level, each bracket its share and our score after it) are the decision's, and
`First N: common replies under 50%` and `First N: worst common reply, spread` weigh the positions below by
reach. A system whose averages are level but which has common replies under 50% after preparation, or a
worst-case line that ends low, is the riskier one; the recommendation quotes the worst-case line of each.
This is not deeprep's deep score (the games that followed our lines; `--deep`), and not Practical at the decision:
A win rate on under 20 games reads `THIN` and no row reads it (`--thin N`). Beside our move's score in the games,
`Our move at equal Elo` (and its first-N row) gives Lichess's score for its own games with the rating gap taken out,
`ELO` where the gap moves it 2+ points and 2+ standard errors: with LICHESS_TOKEN set it asks Lichess for the ratings
(the local index has none; its 16 a minute), without it reads only what the cache holds. Read a games score marked
`ELO` at equal Elo, never raw. `--bands default` adds our move by rating band and speed (all, 1600-1999, 2000+, rapid and
classical at 1800+), at each decision and over the first 10 positions, with each score's standard error and `THIN` under
20 games, and under the table where the systems' order changes between bands; a band may be read from a local index
built for it (`name=spec|<address>`). Lichess's bands need LICHESS_TOKEN (16 requests a minute; the cache otherwise).
Give the order by band in the report: a system that leads only in one band is the owner's to weigh. Backed up through our own choices, the score reads above both (h4-plan-2026-12-16: F 63.8 backed up, 57.7 deeprep's deep
score, 54.1 Practical d7 at the decisions). Give each, compare each only with the same measure of another system,
never one beside the other.

The first system is the study as it stands. `--ask --dir` runs Practical (depth 5; the decisions at depth 7
too) on the positions no kept report has; without it they read `-` and the command exits 1. **One search a position**
(PLAN.md §5.310): where the systems play different moves at a position, their Practical numbers come from the newest report
entry that has them all, never each from its own, and the words under the table name that search (its file, its time, its
source) for each decision and depth. `NO ONE SEARCH has them all` means that nothing is shown there: `--ask --dir` asks one
question of all the moves. `UNVALUED`: that search has the move and does not read it. The deep score is
deeprep's `eval` on his PC (`node tools/deeprep.mjs eval <held-out months> <the chapter as each system has
it> --side white --moves "<the decision's line>"`, qchess_extension), its output given with `--deep`. The
table is the report's; say under it what each row cannot see.

**Depth** (PLAN.md §5.308): each system's line ends below each decision, a line into a "transposes to" note followed to where
its position goes on and each such place counted once (§5.310) (`Depth below it`: their count, their reach's median and 10th percentile by the games, by Maia where they are thin, their move numbers' median and deepest). Two
systems whose median reach is more than 2 times apart, or whose median line end is more than one move apart (audit.json's
`compare.depth`, `reach` and `moves`), are **DEPTH UNEQUAL**: the head says NOT A VERDICT, the theory rows (positions of
ours, drilled replies, line ends, the backed-up and deep scores, the cost) read NOT COMPARABLE, the words under the table
name the shallower system and give the `grow --deep-like` command that grows it as deep, and the command exits **4**.
Grow it, apply, and compare again; never report a count of theory from a run that exited 4.

A system may be read in another study's chapter: `--system "Bd3=$D#JX3v8kXM/k2kyJU1R"` (its cost against the first is
not counted). So 5. Bd3 in the repertoire and 5. Ne2 in the trial study are compared as they stand, with no ops moved by
hand into a scratch of the other study.

### Before a verdict (the batch report ticks each; the owner, 2026-12-21: "the same mistakes are being made over and over again")

A comparison that fails one of these is reported as **not a verdict**, with what it lacks and the command that gets it:

- [ ] **Depth equal**: `compare` exited 0 or 1, not 4, and its `Depth equal` row reads `yes` for every system at every
  decision (each grown system's grow.md: `Depth reached: met`).
- [ ] **0 ENGINE ONLY and 0 SHARP unsettled in drilled lines** (`check`'s counts on each scratch, a SETTLED record for each
  one explored, §5.305); any in comment lines named, with its line.
- [ ] **Equal Elo and bands**: our move at equal Elo (not the raw score where it reads `ELO`), and `--bands default` with the
  order by band; a rate on under 20 games is THIN and decides nothing.
- [ ] **The worst-case line** of each system, quoted.
- [ ] **The deep score** (deeprep's `eval`, `--deep`) of each system, at the same depth.

Then the verdict, and his corrections (notes/JX3v8kXM/coordination.md, "His corrections") read against it.

## 5. The report and what he answers

As pass 1: one list, the decision a high position with the table's deciding rows and your recommendation;
the ops of each system kept in the batch folder for the batch that applies his choice (`apply --ops
<file> --base <the base>`), with the `width.keep` lines, the `audit.json` entries of what is cut, and the
rule's wording for `rules.md`, the chapter's file and the deck.

## The live check: what the first PC batch found, and what the next batch checks

`grow` was first run on his PC by the batch `h4-plan-2026-12-16` (its report, section 6; PLAN.md §5.289): the two
systems of `bf5-systems-2026-12-15` grown again on his local index (F 2 h, N 57 min; 13 of their moves differed from
bf5's trees, eight of them ties at depth 7 that bf5 read at depth 5, none wrong by the measures), then the h4 plans and
4. Bg5. `round` on each applied scratch agreed with grow's own judge. Its faults are fixed (each with a test; nothing of
the local index can be checked from a cloud container): the cache store past Node's longest string; the Stockfish pool
quit after the first loop (every grow needed a second run); a plan move that was the top losing to the siblings' move;
the data-backed rule taking a row 7 points under; "the engines decide" passing over a row above their favourite; a note
on every reply instead of one on our move into the study; an order orphaned by a cut; single-move branches with no step
(the judge missed a target on every system); "NaN under", "-1 from cache", CLOSE on nearly every position, a resumed
run's parts not added up, the backed-up score beside deeprep's.

The second, `h4-deep-2026-12-16` (its report, section 7; PLAN.md §5.289, "The second live run"), found: the compaction
that never ended (a 306 MB store of good records written again at every open: now written only when 10% of it can go,
and said), practical.ts's words lost by grow (now quoted in the failure line), a quoted `~` passed on literally (now the
home folder; write `$HOME` or an unquoted `~` all the same, and never put `~` inside quotes in a variable of flags), and
the faults of grow's tree below: two orders of the grown tree into one position now end one of them on our move with one
note (grow.md's `Two orders of the tree into one position`), not a note on each reply.

Practical asks ChessDB to analyse what it does not know and values those rows again two minutes on (`--revisit`, passed
by every audit command since polish-h2-2026-12-16: a row past ChessDB's knowledge read none, so Practical with Maia had
nothing to decide by); a run with such rows takes those two minutes more. `apply` and `check` read notes into the data
repo's other studies there (a trial study's notes into the repertoire are left as they stand) where the note names that
study's chapter, and only the repertoire studies of the side, not archived, count (PLAN.md §5.296): a note whose named
line of its own study a cut took away is stale even where an old compare study (a reference study) or a trial still goes
on from its position, and `apply` refuses the cut (`--drop-notes` as before). After every `apply`, read `WENT NOWHERE`:
what in the study (a comment's line, a line end, a note) leads into a position it went on from before the ops and goes on
from nowhere now, another study that still holds it said beside it; `check --base <the commit before the apply>` names
the same. Each is the batch's to settle (re-home the line, cut the comment's line, or say why it stands): the batch's own
deps.ts did this by hand.

The checks on what a batch added (after `apply`, on the scratch or the study): `moves --since <base> --dir W` and
`screened`, `lint --since <base>`, and `lines --since <base> --sf --sf-cache DIR --out W/lines.txt`: of the comments new
or changed since the base only the lines no comment had there, by position and moves (§5.296; minutes, where the whole
chapter took 12).

`moves` takes `--bands` too (each flagged row's moves by band, under the table), as `compare` does.

The next batch that uses `grow` on his PC checks, and reports:
- one run each, no second (a bad line end carried on, a reply the judge named, grown in the same run);
- `cache:` lines wherever a store passed 256 MB (compacted with what it dropped, or `not compacted: … could go`, under
  10%: no store written again at every open), and `cache-pull`'s and `cache-push`'s;
- `grow.md`'s `Single-move branches` (what was extended, what is left with two) and that the judge meets every target;
- the wall time in `grow-parts.txt` against this file's estimate, and how many positions `--reuse-from` took;
- every `CLOSE` and `ASK` read (they are now few), and each `the plan move`, `the data-backed move` and `the engines
  decide` row against the rules above;
- where it grew below a move that stands (§5.296, untested on his PC): with `--keep-below`, that `apply` took `ops.json`
  as it is and his lines and comments below stand unchanged (`chapter-diff` against the base shows only additions there);
  `WENT NOWHERE` after each `apply`.

To grow the bf5 systems again (a check of the tool after a change to its rules):

```sh
OLD=$D/notes/$S/batches/bf5-systems-2026-12-15; R="1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5"; P="1. Nc3 d5 2. d4 Bf5"
git -C $D worktree add ../bf5-base $(cat $OLD/base.txt)        # the study as that batch read it
$A grow ../bf5-base --study $S --chapter k2kyJU1R --system F --line "$R" --cut "$R 4. e3" \
  --force "$R => f3: System F: f3 with ...Nf6 and Bf4 in too." \
  --prefer "$R 4. f3 Nc6 => g4: The f3 system's move with ...Nf6 in." \
  --prefer "$R 4. f3 a6 => g4: The f3 system's move with ...Nf6 in." \
  --dir $W/bf5-F --cache ~/cache/a --sf-cache ~/cache/sf --ort-node ~/ort > $W/bf5-F.log 2>&1
$A grow ../bf5-base --study $S --chapter k2kyJU1R --system N --line "$P" --cut "$P 3. f3" \
  --force "$P => Bf4: System N: 3. Bf4 against 2... Bf5." \
  --prefer "$P 3. Bf4 e6 => e3: N heads for the e3, Nf3, Ne5 tree." \
  --dir $W/bf5-N --cache ~/cache/a --sf-cache ~/cache/sf --ort-node ~/ort > $W/bf5-N.log 2>&1
git -C $D worktree remove ../bf5-base
```

5. Ne2 against 5. Bd3 at 4... Bb4, grown again at 5. Bd3's depth (PLAN.md §5.308, the owner's "Fix tools then regrow" of
2026-12-21): 5. Ne2 is regrown in the trial chapter mgXaDRk9 (09So0H0F) as deep as 5. Bd3 in JX3v8kXM/k2kyJU1R, applied on a
scratch, and compared with 5. Bd3 where it stands. `--regrow` grows everything below 5. Ne2 again but his discussed moves (his
8. Qd2 and 7. Nc1 of the morning are not discussed: grow.md names them, and the rules chose both in ne2-regrow); the
siblings' 6. a3 at 5... O-O is the earlier batches' plan move (plan-B.json).

```sh
A="node scripts/audit/audit.ts"; D=../repworks-data; S=09So0H0F; C=mgXaDRk9
R="1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bb4"; OLD=$D/notes/09So0H0F/batches/ne2-regrow-2026-12-21
t grow-ne2 $A grow $D --study $S --chapter $C --system Ne2 --line "$R" --regrow \
  --deep-like "$R 5. Bd3" --deep-like-chapter JX3v8kXM/k2kyJU1R \
  --prefer "$R 5. Ne2 O-O => a3: The siblings' move (rules.md section 2): every other reply to 5. Ne2 is met by 6. a3; kept over 6. h4 by the batch ne2-5th-b-2026-12-20 (compare-oo.md)." \
  --reuse-from $OLD/grow-B --dir $W/grow-ne2 --cache ~/cache/a --sf-cache ~/cache/sf --ort-node ~/ort \
  --explorer localhost:9337 --minutes 120 > $W/grow-ne2.log 2>&1    # exit 1 NOT COMPLETE: the same command goes on
$A scratch $D --study $S --to ../scratch-ne2
# On the scratch only: the regrow cuts his two choices below 5. Ne2 (8. Qd2/Rg1, 7. Nc1/Ng1); in the study that is his word.
t apply-ne2 $A apply ../scratch-ne2 --study $S --ops $W/grow-ne2/ops.json --drop-alternatives
git -C ../scratch-ne2 add -A && git -C ../scratch-ne2 commit -qm "session: 5. Ne2 regrown at 5. Bd3's depth"
t compare $A compare $D --study $S --chapter $C --system "Bd3=$D#JX3v8kXM/k2kyJU1R" --system "Ne2=../scratch-ne2" \
  --at "$R" --cache ~/cache/a --sf --sf-cache ~/cache/sf --practical $W/grow-ne2/practical --ask --dir $W/compare \
  --ort-node ~/ort --explorer localhost:9337 --bands default \
  --deep "Bd3=$B/engine/deep/eval-bd3.txt" --deep "Ne2=$B/engine/deep/eval-ne2.txt" --out $B/compare.md --json
```

Read grow.md's head first (`Deep mode` as deep as 5. Bd3 in k2kyJU1R, `Depth reached: met`, `Regrown`), then compare's exit:
4 is DEPTH UNEQUAL (run grow on, then compare again), never a verdict.

The same at 4... c5 (5. Nb5 today, the note at 3... c5 4. e3 e6): `R="1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 c5"`, `--cut
"$R 5. Nb5"`, the system's move forced, `--deep-like "$R 5. Nb5"`.

A grown tree's schedule, with no request (every answer as its `tree.json.gz` recorded): `node scripts/audit/growreplay.ts
$W/bf5-F/tree.json --rates <d5>,<d7>,<screen>,<contender>` (seconds, from that run's `grow-parts.txt`) prints the
positions each part asked, whether the replay chose the recorded move everywhere, and the wall time with the parts one
after another and with Stockfish beside Practical.
