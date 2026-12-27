# Pass 2: the structure of a few subtrees

Whether each reply is drilled or a clickable line, single-move branches, the comments' lines. The
moves were settled in pass 1; here the tools name and count, and what is **unclear stays drilled**. PLAN.md §5.231. Where
only a limit on rarity or width speaks against a reply, the session judges (`A SESSION'S CALL`, below; PLAN.md §5.316).
**Longer needs no review, shorter does** (the owner, 2026-12-24; SKILL.md rule 9; PLAN.md §5.325): a line made longer for a
good reason is applied and reported; one that would end sooner, or become a clickable line, goes into his review list first,
whoever wrote it (step 4).

`$A`, `$D`, `$S`, `$B`, `$W`, `step` and `t` are the core's (SKILL.md, "A batch").

## 1. Which subtrees

`status` and the ledger's "What is next" name them in order ("Pass 2: …"), once the chapter's pass 1
is done. Take them in that order until the batch holds about 60 positions with a drilled reply (the
ledger's first count) or four subtrees; a subtree of more than about 100 positions is a batch of
its own, split at a move. Note their lines in `$B/report.md` as you start.

## 2. What the tools say

For each subtree (`L` its line):

```sh
t inventory  $A inventory  $D --study $S --chapter <cid> --line "$L" --cache ~/cache/a --out $W/inv.json > $W/inv.txt
t difficulty $A difficulty $D --study $S --chapter <cid> --line "$L" --sf-cache ~/cache/sf --inventory $W/inv.json --cache ~/cache/a --out $W/diff.json > $W/diff.txt
t judge      $A judge      $D --study $S --chapter <cid> --inventory $W/inv.json --difficulty $W/diff.json --out $W/judge.json > $W/judge.txt
t clickables $A clickables $D --study $S --chapter <cid> --line "$L" --cache ~/cache/a --sf-cache ~/cache/sf --judge $W/judge.json > $W/click.txt
```

`inventory` must end without `NOT COMPLETE` (exit 1: an answer is missing). A position past the
local index's 40 plies is no fault (`PAST THE INDEX`, exit 0): reached less than 1 in 5,000 at
most (the lowest bar; strict since §5.241) the measure drills none of its replies, and one drilled there stays, a session's call; one reached more says `HANGS ON IT`
(and `judge` exits 1): judge it by hand with `--explorer lichess`, and say so in the report. A
line's inventory counts every move order the study has into it (a reply in a comment as it will be
once drilled along its own line); an inventory of the whole chapter (no `--line`) also serves
`difficulty --line` and `judge`, cut to the line, and stays good for a subtree after another one is applied
(its stamps are by line since §5.244; one made before reads `STALE` for every line then: make it again). Give `difficulty` the `--line` all the same: without
it the walk is the whole chapter's (it keeps to the chapter's own moves and says what it left out).
`difficulty --inventory --cache` walks past the study's
moves through every reply it lacks, reached 1 in 5,000 or more (the lowest bar, strict, PLAN.md
§5.241; a walk file made further down, at 1 in 6,667 or 1 in 20,000, is a superset and is read), down to where our move is easy;
below a narrow reply as below any other (since PLAN.md §5.316; a walk that stopped there reads `NOT COMPLETE (the width
rule)`: run it again). That floor of 1 in 5,000 only limits how far it searches: **a sharp reply met more rarely is not
found by it**, so where one is known or likely, measure it by hand (`$A difficulty --moves`), and never write that there is
none. Where one of our moves
reaches a position the study drills by another order or in another chapter, the walk plays that move,
measures on where the study continues and stops there: the judge's row says `in the study by another
order: <line>`, which is a "transposes to" note after our move, never a copy; a reply that itself
reaches such a position is listed under "into the study by another order". A line that ends in a
"transposes to" note is measured on where its position continues (`PAST A NOTE`); one the tools
cannot follow is `ENDS IN A NOTE`, neither cut nor counted (judge it where it continues). A walk or an
inventory file made on another version of the line reads `STALE` (exit 1): run both again. **Its time**: about 3
seconds a search on the PC, every search new the first time: 767 searches and 41 minutes for the
whole of "Jobava: 2...c5" (a 23-position chapter whose walk found 176 replies, 2026-11-30); a subtree
of 20 to 40 positions is 10 to 20 minutes; later runs on the same lines read `--sf-cache` (2.5 to 15
minutes); about a fifth of that walk (36 replies) lay below a narrow reply. Start it first and judge other things beside it. `judge` then gives every reply
one verdict:

- **`DRILL`** (common; the measure's hard or mid at its reach; a reply the study lacks with our move
  named, `DRILL <the line with our move>`) and **`UNCLEAR, SO DRILLED`** (its column reads
  `drill: unclear` since §5.245, not `clickable`): one drilled now stays drilled; one in a comment or not in the chapter is
  yours to drill where there is a good reason, which the verdict alone is not (step 4). Unclear, by the
  tool: any of our next three moves (each at the reach where it is met, and at or above its own
  class's bar) within 1 under a class limit (3 or 5) where that class drills; a reach within a quarter
  under the guide's 1 in 2,000, or a share within 2 points under 10%. A move met under its class's bar (1 in
  5,000, `audit.json`'s `bars.hard`, named in `judge`'s head) makes nothing unclear (§5.241); Practical (when
  given, `--practical`) 5 or more above every other move where the measure says easy or mid (met
  more rarely than 1 in 5,000: below). **No
  second opinion runs** (`difficulty --engine sf19` is not pass 2's), and nothing is argued.
- **Top down** (his rule of 2026-11-30, the tool since PLAN.md §5.242): a reply the guide alone would
  drill (common, or near the guide) under a reply that is a clickable line `RIDES IN THE LINE AT` it:
  not drilled, and cut with it, in the same question to him (`judge --check`: "drilled, rides in a clickable line
  above"). A reply the measure drills (hard or mid at its bar, or unclear on the measure), a line of
  his and a reply kept for a note stay drilled, and so does every reply above them on their line
  (`CARRIES`, `drill: the line up to … drilled below`). The two readings differing is no cause of
  unclear any more (it drilled 15 replies in pass2-bf5-three).
- **Kept, not a cut** (`judge --check`'s "kept"): a reply whose line ends in a "transposes to" note, one
  a note of another move order leads into (`KEPT FOR A NOTE`), and a single-move branch of his below a
  deeper line of his that the judge reads as a line (`THE END OF HIS DEEPER LINE`). `apply` refuses ops
  that remove the position a note leads to, or the line of this study it names where its position goes on only in
  another study (`--drop-notes` where that is meant; PLAN.md §5.296), and `check` names a note in the tools' form with
  moves below it. After `apply`, `WENT NOWHERE` names what leads into a position the study no longer goes on from.
- **`OUR MOVE FROM THE WALK`**: the reply's class comes from the walk's move of ours (the engine's) at a
  position the study has without one. Settle that move at Practical (the app's rows beside the walk's move, rule 13) before the
  round, or the verdict turns once the move is chosen (5. Qf3 or 5. Qg4; 13. O-O-O or 13. Rh3).
- **`clickable: unclear, easy answer`** (`UNCLEAR, EASY ANSWER: A CLICKABLE LINE`; the owner, 2026-12-01):
  unclear where the reply's class (the hardest of our next three moves) is easy: a clickable line, not
  drilled (one drilled now is a cut the judge asks for: into his list first). With a mid,
  hard or no class it stays drilled, and Practical 5 or more above every other
  move keeps it drilled whatever the class.
  **`A SESSION'S CALL`** (the owner, 2026-12-22: "where to end" a line "is a decision that needs to consider many
  factors that can't be put in a script as hard coded rules"; PLAN.md §5.313): that move of ours is met more rarely
  than 1 in 5,000 (`audit.json`'s `bars.practical`, `--practical-bar N` for one run), so the number decides nothing. A
  drilled reply stays, one in a comment stays there; `judge --check` lists the drilled ones apart, never as cuts. The row
  says whether one of our next three moves is a sacrifice (two points or more on the board) or hard: his rule keeps such
  a line drilled. Changing where another of them ends is a judgement, written with its reason in one sentence: longer is
  applied, shorter goes into his review list first.
- **The limits on rarity and width inform, they do not decide** (`rules.md` section 3; the owner, 2026-12-23; PLAN.md
  §5.316). The hard bar and the mid bar (1 in 5,000 each) and the width rule (under 5% at its position; 5% to under 10%
  reached less than 1 in 5,000; never narrow from 1 in 2,500, the floor, `THE FLOOR` under its row) are numbers, printed
  from `audit.json`'s `bars` and `width`. A reply only one of them speaks against reads **`A SESSION'S CALL`** with the
  limit and its numbers (`hard 7.7 on Bg3, met 1 in 6,305, more rarely than the hard bar of 1 in 5,000`), and stands as it is:
  - **Drilled now**: it stays and holds the line up to it. `judge --check` lists it under "drilled replies only a limit on
    rarity or width speaks against", never as a cut. If you would end the line there ("Where a line ends"), that is a
    question in his list, with the reason in one sentence.
  - **Not drilled now**: neither asked for nor refused ("replies not drilled that only a limit on rarity or width leaves
    out"). One with a good reason (a trap, only moves, a key idea) is drilled without asking him, the reason with its share
    and reach in the report.

  To try other numbers without writing the file: `judge --width 5,10,5000,2500`, `--hard-bar N`. **`"limits": "decide"`** in a
  study's `audit.json` (`--limits decide` for one run) is the reading from before: the bars and the width rule make a
  reply a clickable line (`UNDER THE HARD BAR`, `clickable: narrow, … (the width rule)`, `UNDER A CLICKABLE`), `judge --check`
  lists those as cuts and its additions as misses. Only a study whose own rules rest on that has it.
- **`A SENTENCE`**: any reply the judge makes a line that is under 5% with no hard move of ours in its next three
  (since §5.244): by the comment rules it is no line (lint's `UNLIKELY`), so its answer goes in a sentence of the
  comment; the others are a clickable line that shows our move, a natural move that loses marked.
- **`clickable`** (each of our next three moves easy): a clickable line in the comment on our move before it, when `rules.md` section 4
  lets it be shown (5% or more likely, or `CRITICAL` with the reason in the comment's words), in
  order of importance, a bad move of ours marked. `clickables` prints the lines as they should
  stand; run each on until its point shows; the drilled line's own last move gets the explanation (SKILL.md rule 5).
- **single-move branches** (`FINDING` at three or more at a position, `JUDGEMENT` at two): each gets
  one end (`rules.md` section 3): it stays (its one move is important to know; the comment says
  why), it is extended (the extension rule: ChessDB's line when sharp and deep enough, else the most
  played replies, 6 plies, cut back to where the plan shows), or it becomes a clickable line long
  enough to show the plan. Splitting an end into two one-move branches is no extension. An extension is applied, with its
  reason in the report; a branch that should become a clickable line goes into his list first.
- A new drilled line ends on our move, with Black's likely replies as clickable lines in its last
  comment (Practical's `--replies`, or the walk's `show` / `clickables`' `ABSENT`). Where `judge --check`
  lists such a reply with `PRACTICAL NOT ASKED` (§5.245: the move shown is the walk's, the engine's), run
  `audit.ts practical` there first, the app's rows beside the move shown (a positions file's `"rows": true`; SKILL.md
  rule 13), and show Practical's pick.
- **Before our move is chosen** (a new drilled line, a move of the walk settled, an extension): `$A siblings
  $D --study $S --chapter <cid> --line "<the position before our move>" --cache ~/cache/a` first, and the
  siblings' move where it is playable and not significantly worse (pass 1's step 2, "The same move in
  similar positions"; his rule of 2026-12-01). A different move says why in one sentence of its comment,
  naming the other move; where they differ by design, the comment names the rule (his word of 2026-12-01
  evening, "where it makes sense"), never for a capture met by the recapture (`siblings` lists those apart).
  A reason `siblings` reads in the comment on our move before the reply: a sentence that names the reply and
  either the siblings' move or our answer, with a word of cause ("If Black stops it with ...h6, g4 is our first
  option."). A reply named only in words ("if the knight leaves f6") is shown, not counted: name the move.
  `siblings --line` may name a position inside a comment's clickable line. `--sf` asks Stockfish only on
  `TRANSPOSES`, `SAME MOVE POSSIBLE` and `BETTER BY`, says how many first and prints a line a minute.
- **Where a line ends: read its end card first** (his word of 2026-12-22, `rules.md` section 3, "Where a line ends is
  judged, not counted"; PLAN.md §5.314). For every end you set, move or keep against the judge:
  `$A endcard $D --study $S --chapter <cid> --line "<the line to and with our last move>" --cache ~/cache/a --sf-cache ~/sf
  --ask --dir $W/endcard > $W/endcard.txt` (`--line` several times for the places a line could end; it may be a move the
  line goes on from, one in a comment, or one not in the study yet). It shows what the rule weighs, in its order: rarity; the
  score and the evaluation over our last moves and where the study's lines go after it; sharpness and difficulty; Black's
  likely replies with our best answer to each and **how many of them one move answers**; his misses; the same reply met
  elsewhere; captures, threats and a storm left open; the cost of stopping and of going on; how good the evidence is.
  `$A oneplan` is the replies' part alone, for a quick look at many ends (`--all`).
  - **It decides nothing**: no verdict and no rank; you read the position and write one sentence with the reason in the
    report ("Ends at 8. h4, because 9. g5 answers six of Black's seven likely replies; only 8... Qb6 needs 9. O-O-O.").
    What `judge` and `grow` cut or keep is unchanged by it.
  - **`UNVALUED N%, not to be read` is not a number.** Never quote what Practical or a `.txt` table says beside that mark (two
    reports of 2026-12-22 did). `no report has the position` is not "nothing answers it": ask it (`--ask`).
  - "One move" is counted by its name. Two moves that carry one plan in another order count as two, so read the smallest
    set of moves too, and look at the board.
  - Practical and Stockfish are counted apart; where they differ, say which one the reason rests on.
  - **Keep what it asked**: `$W/endcard/endcard.json` and `endcard_out.json` go into `$B/practical/` (gzipped when large). The
    card reads every `.json` and `.json.gz` report in the batch folders; a `.txt` table it cannot read, and both batches of
    2026-12-22 kept only those.
- **A line's end** (his rule of 2026-12-01): before a line of his or a session's is left as it ends, or its end is
  proposed to him as sooner, `$A ends $D --study $S --chapter <cid> --line "$L" --cache ~/cache/a --prepared --dir $W`: a `BAD` end
  (under `audit.json`'s `ends.bad`, 50, on `ends.minGames`, 100, games) gets an earlier deviation above the
  path's `HOLDS` (`THE POSITION`: the prepared score bad too) or more moves until the score is decent (`THE
  PLAYERS`: the prepared score 52 or more), and the report says what was found. `FEW GAMES` decides nothing.
  At an end under 50% (his word of 2026-12-01 evening: "we make the clickables drilled, and extend some of
  them"): the clickable lines after our last move become drilled, some extended, each named in `width.keep`.
- **A pawn storm that has reached us at a line's end** (his rule of 2026-12-06, `rules.md` section 3, and his words on
  it: "when black has a successful pawn storm (it reaches our pawns) we need to clarify which way to take and blockade
  etc."): on the result, `$A storms $D --study $S --chapter <cid> --line "$L"` (PLAN.md §5.258; no engine, fast). It reads
  each end where an opponent's pawn is in contact on our castled wing (against one of our pawns on the a- to c- or f- to
  h-files, either can take; or hitting a piece of ours in front of the king, ...b4 at Nc3; rammed pawns are a blockade, no
  contact): `CONTACT SETTLED` (each comment line from the end goes on until no contact is left), `EXPLAINED` (a sentence
  of the end's comment says which way to take or how to blockade, with a square on our wing), or `OPEN`. An `OPEN` end:
  carry each `STILL IN CONTACT` line on with our answer (which way to take, or a3/b3, a pawn pushed past to lock) and the
  likeliest reply until no contact is left, or write the sentence on which way to take or how to blockade, every claim
  checked with Stockfish. `COMING` (a pawn one move from contact) is a note, not a fault: say in the report whether the
  line wants our answer to it. `--sf` shows Stockfish's eval at each end with contact; his `[ALTERNATIVE]` lines and
  `untouched` are left out, as in `ends`; `--all` lists the quiet ends, `--json` for a script.
- **His work in progress** (`audit.json`'s `untouched`): `judge` keeps every row there as it stands
  (`UNTOUCHED`), `judge --check` counts nothing there; nothing there is written.
- **`PRACTICAL NOT ASKED`** on a row the judge drills that the study does not drill yet: our move
  there is the walk's (the engine's best) or a comment line's, and nothing in pass 2 has set it
  against others (the first batch: Practical moved 4 of 81 such moves). Before the ops are written,
  run `audit.ts practical` on those positions with the app's rows beside ours (rule 13: all the panel's rows, not
  only named candidates), and play Practical's pick; the judge's tail counts them.
- **`HIS SINGLE-MOVE BRANCH`** (the owner, 2026-12-01: "convert my single-move branches"; §5.241): a
  drilled reply of his with one move of ours and nothing drilled after it **as he made it** (deep where his
  original file or one of his own commits has it deep, §5.242; else the batch's base: always give `judge`
  and `round` `--base <rev>`, the rev of `apply --base`) is judged as a session's,
  and `judge --check` counts it so: extend it, keep it with the reason, or ask him to make it a clickable line
  (`rules.md` section 3). What he named (`width.keep`, his `exceptions`) stays.
- **His moves are not absolute unless discussed** (the owner, 2026-12-06: "Don't treat any of "my moves" as
  absolute unless we've discussed them"; PLAN.md §5.258). Discussed: its line, or one through it, named in
  `corrections.md`; in `audit.json`'s `exceptions` or `width.keep`; or answered by him in a review list that is or
  was in the repo. The judge's head says which reading ran. A reply of his not discussed is judged as a
  session's, `HIS DEEPER LINE` or not: every row of his the judge changes says **`HIS, NOT DISCUSSED`**, and
  `judge --check` lists them apart (`SAY his moves, not discussed, that the judge changes`). Each of these changes
  shortens a line of his, so each is a question in his review list first, of high priority, and nothing of it is
  applied before his answer (step 4). `audit.json`'s `"his": { "absolute": true }` gives the reading below for
  a study whose coordinator wants it.
- **`HIS DEEPER LINE`** (discussed, or `his.absolute`): a drilled reply of his with two or more of our moves drilled below it stays
  drilled whatever the measure says, and so does a session's reply above it that carries it;
  `judge --check` lists apart (`SAY his deeper lines …`) those the measure reads as a
  line. Cut none without his answer. Where he goes on longer than a clickable line would need ("Sometimes I probably
  continue too long where a clickable would be fine", 2026-12-24), that is a question in his list, with the reason and
  what it saves (`audit.ts cost --line`); not again about a line he decided on without something new.
- (`TWO NEAR MISSES`, from §5.238, went with the strict bars in §5.241.)
- **A position with no row** in Practical's table (`no row: the app's own rows found no move here`):
  no games there and no move of ChessDB's; name the candidates (`--candidates`) to have a value.

Drilled too, whatever the class: a reply that is sharp, whose answer is a trap or an only move the
measure does not see, or that shows a key idea (`rules.md` section 3, "Also drill"); say which in a
sentence of the comment, not a round of measuring.

Kept whatever the judge says: his discussed deeper lines and his words (`O`: his original file, his decisions, his
device's commits, or no known writer, as `moves` reads it; the judge's head counts them, and needs the
data repo's whole history for it; `clickables` says whose each comment is), his `exceptions`, a reply he decided (`corrections.md`). A finding on any of them
is a question for the list (step 4), never an edit. A cut the measure asks for on a session's line
(`SAY … drilled replies the measure makes a clickable line`, `… unclear with an easy answer`) is a question there too, or
the reason it stays is said in the report: the reply with everything below it, into the comment on our move before it. Our
moves there are easy, so no limit speaks. What only a limit speaks against (`SAY … drilled replies only a limit on rarity or
width speaks against`) is no cut: it stays, or the session asks him to end the line there, by "Where a line ends".

## 2b. Copies and routes (PLAN.md §5.260, §5.261)

A position the study continues in two places by different move orders (`check`'s "one place a
position") is a copy, and no route pools: the order that meets the drilled line and goes on beside it
repeats its moves as lines of their own. Cut it, so that the other orders are routes (the owner,
2026-12-07: "So that I don't have to drill every route to get to the same position"). A copy in lines
he paused blocks no route (the app reads them as not there for pools since 2026-12-16), but `check`
still counts it: leave his paused chapters as they are and ask him about them.

```sh
t pools  $A pools $D --study $S > $W/pools-before.txt     # --chapter <cid> for one chapter; --cache ~/cache/a for the explorer's counts
```

- **Each `COPY`**: keep its `HOME`, cut every `cut` order below the meeting (ops `cut` with `mode:
  "children"` at the line shown) and put the tools' note on that move, `transposes to <the home's line
  from move 1>` (`apply` rewrites it to where the position continues). The note sits where the copy
  meets, on the opponent's move where that move makes the meeting: a line that ends there with a note is
  no finding (`check`'s "lines end on our move" reads the note). Each cut order then `POOLS` (a route of
  at most the setting's own moves, `train.routePoolMoves`, 2: one card for its pool) or has `NOTHING OF
  ITS OWN` (its moves are other lines' cards: it adds nothing to drill, no pool needed). A `DOES NOT
  POOL` order stays a line of its own: named in the report from `pools`' list, never lengthened by
  copying moves past the meeting.
- **The home**, as `pools` proposes and says why (`home:`): the most of his or the quickstarter's moves
  below it; else the one whose other orders all pool or have nothing of their own; else the most played
  order in the explorer's cache (never asked); else the one whose other orders lose the fewest moves;
  else the first. A cut order that `LOSES` moves the home lacks: add them to the home in the same ops
  first (`cost --line` shows them), or take that order as the home.
- **Nothing drilled is lost**, so a copy's cut shortens no line and needs no question: the cut
  changes no move of ours, it only removes the repeated moves below
  a meeting. `cost` on each cut line and `check` after (`one place a position` down by the copies cut,
  `targets.continuedTwice` lowered to the new count; `routes over the max` not above
  `targets.routesOverMax` where it is set) show it. A note refused by `apply` because its position
  ends there (both orders end at the meeting) is a comment line instead; one to a position the same ops
  make go on is accepted.
- **`pools` again after**, its `SUMMARY` line before and after in the report, and its `DOES NOT POOL`
  and `OVER THE MAX` lines named.

A batch that only cuts copies may run before a chapter's pass 2 when the owner asks for it: it changes
no move, and `cost` and `check` show nothing drilled is lost. Within a pass-2 batch, a copy in a
subtree is cut in the same ops as the subtree's other changes.

## 3. Write, apply, check

`$B/ops.json` (format: `scripts/audit/ops.ts`), then:

```sh
t apply  $A apply $D --study $S --ops $B/ops.json --base $(cat $B/base.txt) --dry-run   # then without --dry-run
t check  $A check $D --study $S --deck --cache ~/cache/a > $B/checks.txt
# for each subtree, on the result (the inventory, the walk and judge --check --from in one command):
t after  $A round $D --study $S --chapter <cid> --line "$L" --dir $W --name after --from $W/judge.json --cache ~/cache/a --sf-cache ~/cache/sf >> $B/judge-check.txt
t lint   $A lint $D --study $S --since $(cat $B/base.txt) --cache ~/cache/a --sf-cache ~/cache/sf > $B/lint.txt
t lines  $A lines $D --study $S --since $(cat $B/base.txt) --sf --sf-cache ~/cache/sf --out $W/lines.txt
# every move of ours the batch adds (extensions, gaps, a storm line's answers, comment lines): the screen, then the check
t moves-since $A moves $D --study $S --since $(cat $B/base.txt) --dir $B/since --cache ~/cache/a --sf-cache ~/cache/sf --ort-node ~/ort
$A screened $D --study $S --since $(cat $B/base.txt) --dir $B   # exit 0 before the push (SKILL.md rule 13)
```

A move of ours the batch adds is chosen over all the panel's rows (SKILL.md rule 13: Practical with the app's rows, not
only the walk's move or named candidates), and `moves --since` screens it as pass 1 screens a chapter: a flag there is
judged by pass 1's step 2 before the push, a change to a move of his goes to his list.

`--from $W/judge.json` (the judge's `--out` before the ops) gives `--check` the Practical files that
judge read (named from that file's folder, never as the machine's path), so a reply it called unclear
on Practical's gap is judged the same way; without it (or `--practical`), or with a file gone, `--check`
exits 1 and says so. `round` writes `$W/inv-after.json`, `diff-after.json`, `judge-after.json` and each
step's text; an inventory or walk that fails stops it (`ROUND STOPPED`, where its output is). The same
command serves each round on a scratch clone (`--name r1`, `r2`, …).

**The gate is the tools**: `check` meets every target (a batch that removed positions with three or
more single-move branches lowers `targets.singlesMany` in `audit.json` to the new count, never
raises it); `judge --check` passes on each subtree (0 positions with three or more single-move branches, the walk
run; a position whose branches wait in his list for an answer stays a miss until then: name it in the report, it does not
hold the push; the replies in a comment or not in the chapter that it would drill are no miss since PLAN.md §5.316: drilled
where there is a good reason, step 4; the likely replies at a line's last move it lists are those reached 1 in 20,000 or more,
`audit.json`'s `likely.oneIn`, a plain recapture a sentence: one sentence of the comment on our move before it
that names the reply and our answer, "7... Bxc3+ is met by 8. bxc3", shows it and is listed apart, §5.256); `lint --since` finds nothing on a comment you wrote (its `UNLIKELY`, `ORDER`, `MARK`, `CLAIM`,
`WEAK` fixed; `ORDER` is by reply since §5.243: a reply's importance is that of its most important line,
its likelihood times the largest cost of a natural wrong answer any of its lines shows, and a reply's lines
stand together, the most important reply first; what the batch appended to his comment is read, his text not; a `CRITICAL` line you keep said in the comment's words and named on the command,
`--stands "<the comment's line from move 1>"` (or the critical line from move 1, to its reply or
whole), once for each, so a clean batch exits 0 (a `--stands` that matched nothing is named; the marked
proof line of the same reply beside it, our natural move marked and its refutation, reads `PROOF LINE,
STANDS`, no finding); a "transposes to <line from move 1>" note, the form
`apply` and `check` write, is no finding); `lines` read against each new comment's words. A
`MISS` is drilled or fixed; one that stands because of his line or decision becomes a question.
One round should be enough: if a second names something new, the report says what the first
missed. **No second reader.**

## 4. Push, and a list only for what is his to decide

```sh
git -C $D add studies/$S && git -C $D commit -m "session: <study>, <batch>"
node scripts/chapter-diff.ts $D@$(cat $B/base.txt) $D --study $S --max-lines 0 --no-links > $B/diff.md
```

- **What makes a drilled line longer is applied, not asked** (the owner, 2026-12-24, in place of his yes of 2026-12-23 to
  "Anything that gets longer would still go to you first"; PLAN.md §5.325): a reply `judge --check` would add, an unclear one,
  one a limit leaves out, an extension. Each needs a good reason of its own ("Where a line ends", `rules.md` section 3); that
  the judge asks for it is none. One without such a reason stays as it is. The report names each with its line in full, the
  reason in one sentence and the moves of ours added.
- **What makes a drilled line shorter is asked first**, a session's line as well as his: each cut `judge --check` asks for that
  you agree with (one you don't: the reason it stays, in the report), a single-move branch or another drilled reply to become
  a clickable line, a line to end sooner. Each is a question in the list with its line in full, what would stand in its
  place, the numbers, the moves it saves (`$A cost --line`) and your recommendation. **The ops wait** in
  `$B/ops-shorter.json`, for the batch that merges his answers; nothing of them is applied before his OK.
- **A line of his own that goes on too long** may be a question in the same list, by the same form.
- **No review list otherwise**, unless the batch has a question about his own text or an earlier decision of
  his. A list holds those questions only: the notes as `[{ "moves": "<full line>", "text": "…",
  "priority": "high" }]` (the level of each position, SKILL.md's "Priority in a review list"), made against the result itself so that no change becomes an item:
  `node scripts/chapter-diff.ts $D $D --study $S --review <name> --title "<Study>: questions" --notes
  $B/questions.json`, then `$A lint $D --study $S --list <name>`.
- **`audit.json`**: each subtree `"state": "closed", "batch": "<name>"` with a note of a few words
  (`open` instead when it has a question list). His edits in the app are merged by the next batch,
  as always.
- **The report**: for each subtree in full, positions / replies / single-move branches before and
  after (the ledger's counts, or `inventory`'s count line), the replies drilled for unclear and why
  in a word each, every single-move branch left with its end, `judge --check` and `check` as they
  came, what was made longer (line, reason, moves added) and what waits in his list to be made shorter, the link to what changed (`https://github.com/<owner>/<data repo>/compare/<base>...<your
  commit>`, and `$B/diff.md`), the questions if any, where the time went.
