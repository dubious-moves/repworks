# Comparing systems: `grow` and `compare`

Read this when the owner or the coordinator asks to compare two or more **systems** (a move of ours at a
decision and everything below it: "f3 here too", "Bf4 against ...Bf5", "g4 against Nf3 then h4") or to build
one out. PLAN.md §5.289. Nothing here writes to the study: each system is grown in a work folder, applied on a
scratch clone, judged and compared there; what he chooses is applied by a later batch (SKILL.md, "Preparing
while he reviews or edits").

**The shape.** The scout (deeprep, or a first Practical look) shortlists systems. Each one is then *grown
under the audit's own rules* (`grow`): our moves by the close-call rules, the replies by the judge's bars and
width rule, the judge itself deciding what is drilled. The winner is ready to drill: no second audit. Do not
write a tree builder of your own; a rule `grow` lacks is a fault of the tool, to report.

## 1. Define each system

A system is a root (the position where we move, from move 1), what it cuts, and its own moves:

- `--cut "<a line to and with a move of ours>"`: the move the system replaces, with all below it. Every note
  that led into it takes the subtree that stood below its position, whole, with its comments; `grow.md` lists
  each (`Moved whole`) and any comment of his beside it that names the transposition (`CHECK`): his text, so a
  question to him or an edit the applying batch makes at his word, never the tool's.
- `--force "<the line where we move> => <move>: <reason>"`: the system's own move, taken whatever the
  measures say (the decision itself: "System F: f3 with ...Nf6 and Bf4 in too.").
- `--prefer "<line> => <move>: <reason>"`: a plan move, kept against a Practical edge under 3 where neither
  engine is 0.30+ against it (the system's move in a twin line; the move a deck rule gives). Past 3 it loses,
  and `calls.json` says so.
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
- One process that asks ChessDB at a time: do not run two `grow`s side by side (or set
  `REPWORKS_CHESSDB_IN_FLIGHT` as for any two).
- Exit 0: grown, and its own judge meets every target. Exit 1: a finding, listed under `Findings` in
  `grow.md` (a target the judge still misses, a budget's stop, a note the ops would drop, lint). Exit 2: a
  stop (the local explorer, ChessDB's rate limit, usage); run the same command, it resumes.
- Changing a force, a plan move or a cut is another tree: `--fresh` grows it again (what Practical answered
  is kept in `$W/grow-F/practical/` and the caches, so only what changed is asked).

**Read `grow.md`**, then `calls.json`:

- `ASK`: the measures point two ways (a forced move 3+ under Practical's top; a pick on a handful of games
  that both engines back; no row at all). Each is his: a question in the list, with your recommendation.
- `CLOSE`: decided inside 3 points. Read the rule and the numbers; where the fit says otherwise (a twin line,
  a deck rule, the games), give it as `--prefer` with the reason and grow again.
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
    under 50 and this move's worst common reply is 3 or more above it. `RISK UNPROVEN`: the scores at depth do
    not bear it out. Then, and whenever the choice matters to the system, grow the pick as a system of its own
    (`--force`) and `compare` the two: only that gives the pick's own scores at depth and worst-case lines.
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
- `Sentences the tool wrote`: where our move is not the siblings', the tool writes the numbers only. Write
  the reason in words (what in this position makes the other move wrong), check it (rule 2: every claim rests
  on a tool's output), and give it in the plan's `sentences`.
- `Line ends that scored badly`: carried on by the tool; the lines under "For audit.json's width.keep" go
  into `width.keep` when the system is applied. `THE POSITION` is his to weigh (an earlier deviation).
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
reports kept. `Our move after preparation` is that score with the positions counted (and how many had a
report: the rest stand on Practical's value after the reply; `--first 40` widens what `--ask` asks),
`Common replies after preparation: worst, spread, under 50%` and `Worst-case line` (the common reply where
we score lowest, level by level, each bracket its share and our score after it) are the decision's, and
`First N: common replies under 50%` and `First N: worst common reply, spread` weigh the positions below by
reach. A system whose averages are level but which has common replies under 50% after preparation, or a
worst-case line that ends low, is the riskier one; the recommendation quotes the worst-case line of each.
This is not deeprep's deep score (the games that followed our lines; `--deep`): give both.

The first system is the study as it stands. `--ask --dir` runs Practical (depth 5; the decisions at depth 7
too) on the positions no kept report has; without it they read `-` and the command exits 1. The deep score is
deeprep's `eval` on his PC (`node tools/deeprep.mjs eval <held-out months> <the chapter as each system has
it> --side white --moves "<the decision's line>"`, qchess_extension), its output given with `--deep`. The
table is the report's; say under it what each row cannot see (a new tree is shallower than his reviewed one,
so part of a gap in the deep score is depth).

## 5. The report and what he answers

As pass 1: one list, the decision a high position with the table's deciding rows and your recommendation;
the ops of each system kept in the batch folder for the batch that applies his choice (`apply --ops
<file> --base <the base>`), with the `width.keep` lines, the `audit.json` entries of what is cut, and the
rule's wording for `rules.md` and the deck.

## The first batch on his PC: `grow` against the bf5 trees

`grow` was checked in a cloud container with made-up games and the batch's own numbers; a system grown on
his local index was not. The first PC batch that uses it grows the two systems of `bf5-systems-2026-12-15`
again, on scratch folders, before its own work (about half an hour; the caches hold most of it), and reports
the differences:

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
node scripts/chapter-diff.ts <a scratch with $OLD/ops/ops-F.json applied> <a scratch with $W/bf5-F/ops.json applied> \
  --study $S --chapter k2kyJU1R --line "$R"
git -C $D worktree remove ../bf5-base
```

Report: the wall time of each (`grow-parts.txt`: which part dominates), the positions asked, the judge's
rounds; what the risk rules did (`grow.md`'s `Risk`: each `RISK`, `RISK UNPROVEN`, `UNDER 50` and `TRAP`,
the system's score at depth and its worst-case line); each move that differs from the batch's tree with `calls.json`'s rule and numbers beside the batch's
`calls.json` (the same choice, or the reason for the difference); and whether `round` on each applied
scratch finds what `grow`'s own judge found.
