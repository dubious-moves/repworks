---
name: repertoire-audit
description: Audit one part of the owner's opening repertoire (a study in his data repo) and hand it to him for review - merge his answers and edits from the last round first, then take one subtree, decide what is drilled and what becomes a clickable line in a comment, check every move and every claim with the explorer, Practical with Maia, Stockfish and the difficulty measure, have a second reader go over the result, and push the chapter, one review list (with what he should look at first marked) and the updated ledger, then start ChessDB's exploration of the subtrees to come. The repertoire's own rules and state are in the data repo, notes/<study id>/ (rules.md, ledger.md, audit.json); the tools are scripts/audit/audit.ts. Use when the owner asks to audit, review or continue the repertoire review, to merge his review answers, to run "the next batch", or to review a chapter that has had none, and when a scheduled task starts a session for an unattended run (its section says what to do when nobody is there to ask). PLAN.md sections 5.219 to 5.221.
---

# Repertoire audit: one batch, from the rules to the push

The owner builds a repertoire he will drill move by move, and reviews it with a session one small
part at a time. A **batch** is one such part: his answers to the last round merged, one subtree
audited, the result pushed to his data repo with a review list he answers in the app. This skill is
the process; it is the same for any study. What is particular to a repertoire (its rules, its
state, his corrections) is in the data repo and is read first, every time.

## Where everything is

| What | Where | Kept by |
|---|---|---|
| The tools | `scripts/audit/audit.ts` in repworks (`--help` lists the commands) | code, tested |
| The study's chapters | `studies/<sid>/<cid>.pgn` in the data repo | the app, and `audit.ts apply` |
| The review lists | `review/<sid>/<name>.json` | `scripts/chapter-diff.ts --review` |
| **The rules** | `notes/<sid>/rules.md` | by hand: the owner's word, with his corrections |
| **The state** | `notes/<sid>/ledger.md` and `notes/<sid>/audit.json` | `audit.json` by hand; the ledger's tables by `audit.ts ledger` |
| His corrections, by type | `notes/<sid>/corrections.md` | by hand, when his answers are merged |
| A batch's ops, notes and evidence | `notes/<sid>/batches/<name>/` | the batch |
| The lock: who is writing to the study now | `notes/<sid>/lock.json` | `audit.ts lock` and `unlock` |
| ChessDB explored: the files, records and reports | `notes/<sid>/cdbexplore/<name>.pgn`, `.explore.json`, `.md`, `.json` | `audit.ts explore-start`, and the exploring session with `explore-run` |
| How each batch's review came out | `audit.json`'s `batches`, the ledger's "Batches" table | `audit.ts tally`, `audit.ts ledger` |

`audit.json` holds what the scripts need: each chapter's depth (how many plies name a subtree) and
the owner's own file to compare with, each subtree's state (`todo`, `open`, `closed`), the checks'
targets, the replies he decided not to drill, and lines flagged for a later batch. The ledger's
tables, the order of what is left, the open lists with his answers so far and the base commit are
written from it and from the chapters, never typed. Nothing of a batch goes into repworks: the
repertoire's state is in one place. The owner agreed that his 1.Nc3 repertoire may be quoted in
this public repo (DECISIONS.md, 2026-11-28); course content never.

Where `rules.md` and this skill disagree, `rules.md` holds.

## Before the first command

- The data repo beside repworks (`../repworks-data`): attach it with `add_repo` (push access) and
  clone it. A shallow clone holds too little history for the base and for whose each comment is:
  fetch it whole, `git -C ../repworks-data fetch --depth=20000 origin main` (about 5,000 commits and
  24 MB on 2026-11-30, a few seconds). `clickables` says `held by the oldest commit … shallow
  checkout` when the history it needs is cut (PLAN.md §5.230).
- `npm ci` in repworks: it brings the audit's own engines (Stockfish 19 for the screens and the
  checks of comment lines, the vendored Stockfish 18 lite for the difficulty measure and the deck
  check). For `scripts/ideas/cv.ts` on single positions (`engine`, `grade`, `look`) a native
  Stockfish is faster: `apt-get update && apt-get install -y stockfish` (the update first, or the
  install finds no package), then `export STOCKFISH=/usr/games/stockfish`. The environment's setup
  script does both installs. The deck check does not use it: a native binary differs by machine.
- For Practical with Maia: `mkdir -p ~/ort && (cd ~/ort && npm i --ignore-scripts onnxruntime-node)`,
  then `--ort-node ~/ort`.
- Tokens: `LICHESS_TOKEN`, `LICHESS_TOKEN2`, `LICHESS_TOKEN3` are in the environment, each its own
  explorer bucket (about 16 requests a minute). Never print one, never write one to a file.
- A cache folder outside every repo (`--cache ~/cache/a`), shared by Practical, the inventory, the
  close calls and the deck check. Fill it from the store earlier sessions left: attach the testing
  data repo (its name is in `REPWORKS_TESTING_DATA`) with `add_repo` (push access), clone it beside
  repworks, and `node scripts/audit/audit.ts cache-pull --store ../<testing repo>/audit-cache --cache
  ~/cache/a --sf-cache ~/cache/sf`. What the store lacks is fetched as you go (the explorer answers 16 requests a
  minute); a missing answer is slow, never wrong. `--sf-cache` brings Stockfish's answers too, only
  those of this checkout's own engine builds (PLAN.md §5.227), so a sweep someone ran is not paid again.
- For a run of cdbexplore on demand (step 4): q_extension beside repworks, at the commit that logs
  ChessDB's refusals, read-only (change and push nothing there): `git clone --branch
  claude/gifted-cori-2whjds https://github.com/skAeglund/q_extension ../q_extension && git -C
  ../q_extension checkout -q a396b4d`. It is a public repo and needs no install.

## The rules that matter most

1. **Read first.** `rules.md`, `ledger.md` and `corrections.md`, whole, before anything else. They
   are short, and every mistake in `corrections.md` was made by a session that knew chess.
2. **Every claim rests on a tool's output.** That a move is best, loses, wins a pawn, traps a
   piece, is hard to find: Practical, Stockfish, Maia or the line played out, never memory. A
   comment's claim carries its proof as a clickable line that Stockfish agrees with. When unsure,
   write less.
3. **A tool that could not see something says so, and so do you.** `NOT COMPLETE`, `NOT RUN` and
   `MISS` in a tool's output are findings. (An earlier scan read only its cache, skipped what the
   cache lacked, and reported "only 1 left".)
4. **His lines and words are his.** Kept, deep tails too; your text goes after his; changing his
   words is a question to him, not an edit.
5. **Full lines.** In everything he reads (notes, lists, messages), a line is written in full from
   move 1. Inside a chapter's comment, a clickable line in parentheses continues from the commented
   move.
6. **One session writes to the study at a time**, and never while he is reviewing. `audit.ts
   status` says whether both hold; the lock (`audit.ts lock`) is taken and pushed before anything
   under `studies/` or `review/` is written, and released at the end. `apply`, `put-chapter` and
   `chapter-diff.ts --review` refuse without it.
7. **Every commit of yours starts with `session:`**, in a scratch copy too. The tools tell your
   commits from the owner's by that (and by the author a cloud container gives them); one named
   otherwise is read as his edit, and `apply` then merges your own work as if it were his.

## One batch

### 0. Is there work, and the lock

```sh
git -C ../repworks-data pull
node scripts/audit/audit.ts status ../repworks-data --study <sid>
node scripts/audit/audit.ts lock ../repworks-data --study <sid> --session <this session's id> --for <the batch's name>
```

- `status` first, before reading anything else: its first line says whether there is work (no
  list with a position still open, the owner quiet for 30 minutes, nobody else holding the lock,
  ChessDB's exploration of the next subtree finished) or why not. He asked you by hand and it says
  there is none: tell him its line; if he says he is done although positions are open, go on
  (those are counted as not answered).
- `lock` writes `notes/<sid>/lock.json`, commits it and pushes it. `REFUSED`: another session
  holds it (younger than 6 hours): stop, and say so. A stale lock (older) is a session that died:
  the command takes it over and says so. A batch that takes longer than 6 hours renews it with the
  same command. The session's id: `get_session` with no id (claude-code-remote), or the
  environment variable `CLAUDE_CODE_REMOTE_SESSION_ID`.
- Release it at the very end, whatever happened (`audit.ts unlock`, step 9), also when the run
  stops early.

### 1. Merge his answers and edits

```sh
node scripts/audit/audit.ts base ../repworks-data --study <sid>          # the commit his edits are counted from
node scripts/review-answers.ts ../repworks-data --study <sid>            # No and notes first
node scripts/chapter-diff.ts ../repworks-data@<base> ../repworks-data --study <sid> --max-lines 0
```

- If a list still has unanswered items and he has not said he is done, **stop here**: say what is
  open and ask. Don't write to `studies/` or `review/` while he reviews; `notes/` is yours.
- Read each answer as `rules.md` says (there: OK keeps the change; No without a note undoes it; No
  with a note does what the note says; a note alone is an instruction or a question; his own edit
  of an item wins). His edits in the app are already in the chapter: read them, learn from them,
  and never undo one.
- What his answers ask for becomes ops (`notes/<sid>/batches/answers-<date>/ops.json`), applied as
  in step 6, with the same checks. A change he asked for that needs a decision goes through steps
  3 to 5 like any other.
- Write every No, note and edit into `corrections.md` under its type (move, drilled or clickable,
  wording, format), with the full line, his words, and its **kind** at the end: the reason in a
  few words, the same words as an earlier entry when the reason is the same (`Kind: an equal eval
  given as a reason`). The file's head lists the kinds so far.
- **A second correction of one kind is a rule to propose.** When the kind you just wrote is in the
  file for the second time and no rule of `rules.md` already says it, write the rule's wording as
  you would put it into `rules.md`, and ask him in the next list: a note with `"first": true` at a
  move of that batch where the rule applies ("A rule for `rules.md` §3: … Your corrections of
  <date> and <date> both say it. Accept?"). Note the proposal under "Rules proposed" in
  `corrections.md`, so it is asked once. His OK: the rule goes into `rules.md` with the date, and
  the entry says so; his No or his wording: as he says.
- **The tally, before a list is removed:** `node scripts/audit/audit.ts tally ../repworks-data
  --study <sid> --list <name>` for each list. It writes into `audit.json` how the review came out
  (positions, OK, No, notes, positions he edited himself, how many were marked "look first" and
  how many of those he corrected); `audit.ts ledger` writes the "Batches" table from it. A position
  the chapter moved on from counts as his edit only when the commit that did it was his; a later
  batch's change is "changed by a session", not his correction (§5.227; `--dry-run` to read it first). Read the
  table: a share of corrections that does not fall, or marks he mostly waves through, says the
  judgement or the marks are off, and the report says so.
- Then `git rm` each list whose answers are merged, update `audit.json` (a subtree he accepted is
  `closed`), and commit: `session: <study>, answers merged`.

### 2. Choose the subtree

The ledger's "What is next" (`audit.ts ledger` writes it, and `status` names the same first): by
chapter in the order `audit.json`'s `order` gives (for the 1.Nc3 study "Jobava simplified" first,
the owner on 2026-11-29), a later chapter's subtrees only when every subtree of the earlier ones
is no longer to do, and within a chapter most single-move branches first. A batch
covers at most about 25 positions where the opponent is to move; a larger subtree is two batches,
split at a move. Make `notes/<sid>/batches/<name>/` and write `git -C ../repworks-data rev-parse
HEAD` into its `base.txt`: the ops will be written against that commit.

### 3. See what is there

```sh
A="node scripts/audit/audit.ts"; D=../repworks-data; B=$D/notes/<sid>/batches/<name>
$A inventory $D --study <sid> --chapter <cid> --line "<the subtree's moves>" --cache ~/cache/a --out $B/inventory.json > $B/inventory.txt
$A screen    $D --study <sid> --chapter <cid> --line "<moves>" --sf-cache ~/cache/sf --inventory $B/inventory.json --out $B/screen.json --practical $B/practical/screen.json > $B/screen.txt
$A difficulty $D --study <sid> --chapter <cid> --line "<moves>" --sf-cache ~/cache/sf --inventory $B/inventory.json --cache ~/cache/a --out $B/difficulty.json > $B/difficulty.txt
$A judge     $D --study <sid> --chapter <cid> --inventory $B/inventory.json --difficulty $B/difficulty.json --screen $B/screen.json --out $B/judge.json > $B/judge.txt
$A lines     $D --study <sid> --chapter <cid> --line "<moves>"            # the comments already there
```

- **inventory**: every position with its drilled replies: share, games, reach over all move orders,
  our answer, and tags C (common), O (in his own file), S (a single-move branch), and the replies of
  2% or more that are not drilled. It must end without `NOT COMPLETE`. Its count line counts by
  line: a position that two move orders of the subtree reach is two replies there. After it, "in
  comments": the replies that stand only as clickable lines (and inside them, as far as a line is
  written) and every line end, the chapter's and a comment line's, with what is played there,
  counted the same way.
- **screen**: Stockfish 19 on every move of ours; `FLAG` when ours is 0.50 or more behind, `NEAR`
  from 0.25; `WON` instead of either when ours scores +2.00 or more itself: no finding (at a million
  nodes two winning moves were three times apart by a flag and level, or nearly, at depth 22; one of
  them cost a batch a round), looked at only if the choice matters, then with `cv.ts engine --depth
  22`. A flag is a prompt for Practical, not a verdict; a `NEAR` is one too where the move
  heads a branch that becomes a clickable line (step 4). A flag with the evaluation beyond 1.5
  says what it needs before Practical. `--practical` writes the positions file for step 4: our
  move, and every move the screen has 0.25 or more ahead of it. Under every marked row it prints
  **the system test** (`rules.md` section 2): for ours and each move ahead of it, how many of the
  neighbouring lines (the opponent's other replies at the position before) we answer with it and
  whether it transposes into a line the study plays; which is the system move; and the position's
  reach (from `--inventory`) against about 1 in 1,000. `OURS IS NOT THE SYSTEM MOVE` says the
  decision is marked "look first" whichever way it goes (step 4).
- **difficulty**: per move of ours, how likely a player is to find it and what the natural moves
  cost; per reply, the hardest of our next three moves. The moves of ours in the comments' lines
  are rated too, marked `(in a comment)`. With `--inventory` and `--cache` it then walks **past the
  study's moves** (`(past the study)`): from every place the study stops (a drilled position, inside
  a comment line, a line's or a comment line's last move) each reply it lacks that is reached 1 in
  20,000 games or more (or played 10% or more at a line's last move), with our move after it (the
  measure's engine's best), rated, and below it while the line is still to judge, through to where
  our move is easy (PLAN.md §5.230). Without them, `judge` says the walk was `NOT RUN`, and
  `judge --check` misses. It runs the engine its class limits were
  set for, at a fixed node count, so its numbers are the same on every run; give them in notes as
  "found by x% of 2000 players, the natural move y costs z win%". A number within about 1 of a
  class limit is a judgement: for such a move run the line again with `--moves "<the full line>"
  --engine sf19` as a second opinion, and give both numbers in the note. **The second number is
  for the note only. It never moves a class**: the class is the measure's own engine's, on whose
  scale the owner set his limits, and Stockfish 19 scores nearly every line higher (ten of eleven
  in the replay of batch 3, by 0.9 to 5.0), so "4.8, and Stockfish 19 says 7.8" is mid, not a
  reason to drill. The command prints this on its output, shows no class, and `judge` refuses its
  file.
- **judge**: the guide and the measure side by side for every reply. A suggestion, not a verdict.
  What it marks:
  - `UNDER A CLICKABLE` and `CARRIES`: the two readings of the guide. By the letter each reply is
    judged alone; top down a reply that is a clickable line carries everything below it. `rules.md`
    section 3 says which holds; where it does not, the row is a question for the list.
  - **One verdict wherever a reply stands**: its hardest of our next three moves counts each move at
    the reach where it is met (the reach of the reply just before it): a hard move from 1 in 20,000,
    a mid one from 1 in 5,000. `COUNTED AT ITS OWN REACH` names a harder move below that is too rare
    to drill for (PLAN.md §5.230: 8... Qb2 was drilled for 10. Qc1 behind 9... Kd8 at 1 in 25,742).
  - `IN A COMMENT on <the commented move's line>: (<the line>)`: a reply that stands only in a
    comment, as a clickable line or inside one, judged as a drilled reply is (its share and reach by
    the inventory's count, the hardest of our next three moves, the same verdict). A
    verdict to drill is a reply to drill instead (step 5). `--clickables c.json` (a run of `audit.ts
    clickables`) adds that tool's word on the line: whether it is shown at all (`UNLIKELY`,
    `CRITICAL`) is its question, whether a shown line is drilled instead the judge's.
  - `not in the chapter`: the walk's replies (difficulty `--inventory`), in its order: each reply the
    study has nowhere, where it met it, our move after it and the measure's verdict: `DRILL <the
    line with our move>`, a likely reply at a line's last move to show in the comment there (with
    the clickable line to write), or a clickable line at most. Every drill it names is named in one
    run, deeper ones included: step 5 takes them all at once, and the result's `judge --check`
    should then pass in one round. Without the walk: the guide alone, `to measure` (the old rows).
  - **single-move branches**: every position of the subtree where two or more replies have one move
    of ours and nothing drilled after it (a line that ends in a "transposes to" note is none), the
    line in full, the replies, how many. Three or more at one position is always a finding
    (`FINDING`), two a judgement (`JUDGEMENT`); step 5 gives each one an end. `check` counts the
    study's positions with three or more against `audit.json`'s `targets.singlesMany`.
  - `NOT RUN`: an inventory or difficulty file made before 2026-11-29 holds no comment lines, or a
    difficulty file was made without `--inventory` (the walk); run them again.
  - `TEST FIRST` (with `--screen`): the first move of ours in a branch about to become a clickable
    line that the screen has `NEAR` or flagged (step 4).
  - `Practical: ours x against other y` (with `--practical <report.json,…>`, once step 4 has run):
    Practical's gap on our first move after the reply and on the hardest of our next three.
    `A JUDGEMENT whatever the class` when ours is 5 points or more above every other move asked
    (step 5).
- **ChessDB explored ahead**: the ledger's "ChessDB explored" table names the exploration of this
  subtree; read its report, `notes/<sid>/cdbexplore/<name>.md` (the exploring session wrote and
  pushed it). A move of ours it lists as 0.30 or more behind ChessDB's best is treated like a
  `FLAG` of the screen: to Practical. A position where ChessDB's best move changed tells you an
  earlier decision there may have rested on a shallow eval. Not finished (positions left), or
  none started: say so in the report; an attended run goes on with what there is.

### 4. Settle the moves

Every flagged move, every move you would change, every line end, and **the first move of ours in
every branch that is about to become a clickable line when the screen has it `NEAR`** (`judge
--screen` names them: `TEST FIRST`) goes to Practical with Maia, the last with the screen's best
move as the other candidate, and any other move the screen has 0.25 ahead of ours. (A rare
reply's branch is where a better first move hides: the replay kept 6. Nb5 in 1. Nc3 d5 2. d4 Nf6
3. Bf4 Bf5 4. e3 e6 5. Nf3 Nc6, 0.29 behind and never tested, where the accepted chapter plays
6. Bb5, Practical 62.3 against 57.4.)

```sh
$A practical $D --study <sid> --positions $B/practical/p1.json --cache ~/cache/a --out $B/practical/p1_out.json --ort-node ~/ort   # --depth 7 when candidates are close
```

It runs `scripts/practical.ts` with the study's own flags from `audit.json` ("practical"), all of
them: don't call the script bare for a decision. The positions file is `[{ "moves": "<the full
line>", "candidates": ["ours", "other"] }]`; keep it and the report in `practical/` (a report names
its settings). A flag is settled by Practical, then by the repertoire's
own tests in `rules.md` (for the 1.Nc3 study: the system test, and no pure engine moves outside
sharp only-move lines). A Practical edge that rests on no games is said to be so.

From the comparison of two prepared batches (2026-11-29, `batches/prep-compare/report.md` in the
1.Nc3 study's notes), each of these is done on every batch:

- **The system test on every move you change, and on every flag you keep**, alike: the screen's
  row prints it. A change away from the system move, or ours kept where it is not the system move,
  is marked "look first" with its reason (one side changed 8. Bd2 against it where the other
  asked). A move you change that no screen row tested gets the same test in its note: the system
  move, the position's reach, and the gain at Practical depth 7.
- **Practical's pick against the chapter's move, head to head.** Wherever Practical's pick (its best
  value, in any report of the batch) is another move than the chapter's, the two go into one
  positions file and are compared, at `--depth 7` when they are within about 3 points. The note
  gives both numbers.
- **A move of ours in a new clickable line** whose Practical pick is another goes to Practical
  against the system move, as a line end does (the comparison's differences 12 and 13: a line's
  move kept that the system test would have changed).
- **An owner's rule that a move goes against is named in the note** (an idea card, a rule of
  `rules.md`, such as "the b4 rule"), with why the move is played anyway.
- **An engine claim at a depth keeps its file.** Every `cv.ts engine --depth N` (or `grade`, `look`)
  output that a note or a comment relies on is saved as `$B/engine/<a short name>.txt`, the command
  on its first line. A claim with no file is not written ("first at depth 24" had none, and did not
  reproduce).

**Two kinds of flag are not Practical's first** (the screen says which, on the row):
- **The evaluation is beyond 1.5 either way**: a deep engine check before Practical, `node
  scripts/ideas/cv.ts engine "<the full line>" --depth 24 --lines 3`. A million nodes misjudge won
  positions: the screen had 10. Qb3 1.61 ahead of 10. Nxa8 in 1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5
  4. e3 e6 5. Nf3 c5 6. Nb5 Qa5+ 7. b4 Qxb4+ 8. c3 Qa5 9. Nc7+ Kd7, and at depth 26 the gap was
  0.32.
- **Both moves win**: the system test first (the move we play in the neighbouring line, the one
  with games, the one players find). Which of two winning moves wins faster is no reason to
  change a move.

**A decision that hangs on a shallow ChessDB eval is explored first.** After its run, `practical`
prints ChessDB's depth for every candidate it was asked about, `SHALLOW` where the stored line is
under 10 plies (`--sf` adds Stockfish, and its disagreement by 0.5 or more); `close-calls` says it
on a flag that rests on ChessDB; `audit.ts chessdb --moves "<the full line>" --candidates "a,b"
--cache ~/cache/a --sf` asks about one position. When the candidates are close and the choice
would turn on such an eval:

```sh
$A explore-pgn --moves "<the full line to the position>" --candidates "ours,other" --out $D/notes/<sid>/cdbexplore/od-<batch>-1.pgn
$A explore-run $D --study <sid> --names od-<batch>-1 --hours 0.3 --minutes 8 --again     # a background command: about 15 minutes
$A chessdb $D --study <sid> --moves "<the full line>" --candidates "ours,other" --cache ~/cache/a --fresh --sf
```

then Practical again: the commands drop every ChessDB answer cached before the exploration, so
the new run decides on the deeper evals (the same holds after an exploration ahead: you need do
nothing). `--short-line 99` on `explore-run` when the stored line is long and only Stockfish
disagrees. Still `SHALLOW` afterwards: Stockfish decides, and the note to the owner says that
ChessDB had no deep line there. The files stay in `cdbexplore/` as the batch's evidence.

### 5. Judge each reply

By `rules.md`, reply by reply: drilled, a clickable line in the comment on our move before it, a
plain sentence, or dropped. The tools give the numbers; the judgement is yours, in the owner's
terms. `judge` covers the replies that stand only in comments (and what follows them in their
lines, and what is played at every line end) as it covers the drilled ones, so no session scans the
clickable lines by hand any more (the batch "a6-c6-again" did, with a script of its own, after its
second reader found two). For each position write down the reason in a sentence: it becomes the note he reads.
A drilled line ends on our move, with the likely replies as clickables in its last comment
(Practical `--replies` names them). Lines of his that fall under the guide stay unless he said
otherwise.

- **Which replies become clickable lines, in what order, with what marks** (the owner's three
  rules of 2026-11-28, `rules.md` section 4; `audit.ts clickables` checks them, and step 7 holds
  the batch to them):
  - **A line shows a likely continuation.** The replies of a comment, the ones at a drilled line's
    last move too, are chosen by their **likelihood** at the position: what the owner's explorer
    panel shows there, weighed as Practical weighs a reply (the share of the games from 100 games,
    the games with Maia from 10 to 99, Maia alone under 10). Practical's `--replies` list gives
    that share for each reply; `audit.ts clickables` prints it for every line there is. **Never
    from the engine's list of best moves**: the old session wrote a comment from Stockfish's top
    three, and its first line was a reply Maia has at 0.1%.
  - **Under 5% a reply gets a line only when it is critical**, and then the comment says why in
    words: we have to find an only move (the measure calls our answer hard, or the engine's second
    move gives up 10 win% or more and a quarter of the players or more miss ours), or the opponent survives
    only by an only move. The tool says `CRITICAL` with the reason; it is a judgement, so the
    position is marked "look first" (step 9). Under 5% and not critical: no line. A sentence may
    stay when a rule answers the move.
  - **The lines stand in order of importance**: the line he most needs to know first, by
    likelihood times what a natural wrong answer of ours costs (the measure's expected loss, never
    counted below 3, so easy lines go by likelihood alone). The tool prints the lines "as they
    should stand".
  - **A bad move of ours carries its mark**, by the win% it gives up against the engine's best
    (the eval bar's win%, as everywhere in the audit): over 5 `?!`, over 10 `?`, over 15 `??`. The trainer never
    quizzes a line that starts with our own move, and skips a line that holds a marked move of
    ours: so a move not to play that stands **inside** a line (after the opponent's move, or in a
    branch) must be marked, or the trainer asks it as the answer. A move shown as bad that gives
    up 5 or less has no mark to get: then the comment's claim is wrong, and that is what to fix.
- **A reply you add is judged like any other, before it is written anywhere**, a comment's
  clickable line too: one from Practical's replies, or one `judge` lists as `not in the chapter`
  (the walk has measured those: its row gives the verdict and our move). Any other: its measure,
  `$A difficulty --moves "<the full line to our answer>"`; its share and reach, the inventory's
  "not drilled" list. (The replay wrote 8... Ne4 9. f3 into a
  comment from Practical's replies: 34% there, and 9. f3 is found by 2%.)
- **A move Practical rates 5 points or more above every natural move is a judgement whatever its
  class** (`judge --practical` marks it). The measure calls a move easy when the natural
  alternatives are also good by Stockfish; it does not see a sacrifice, or a move whose
  alternatives score far worse against people (7. e6 in 1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 Nc6
  5. Nb5 e5 6. dxe5 Ne4: "found by 61%, expected loss 1.6", and Practical 82.0 against 71.0).
- **The two readings of the guide** (`UNDER A CLICKABLE`, `CARRIES`): follow `rules.md`. While it
  has not decided, take the reading its "Rules proposed" entry recommends and mark the position
  "look first". **A hard continuation is drilled under both readings** (`rules.md` section 3): "top
  down until he answers" covers a common reply under a clickable line, never a reply whose answer
  is hard or mid by the measure.
- **Single-move branches** (`rules.md` section 3, the owner on 2026-11-26 and 2026-11-29): each one
  `judge` lists gets one of three ends. It **stays**, because its one move is an important move to
  know (rare; the comment says why). It is **extended** by the extension rule until the plan shows
  (splitting the end into two one-move branches is no extension). Or it **becomes a clickable line**
  in the comment on our move before it, long enough to make sense and show the plan or idea (section
  4 says which replies a comment may show). No position is left with three or more; each one left
  (a position with two, or a branch kept) is named in the batch's report with its reason.
- **A new drilled line is measured through.** A line stops after an easy move, never before a hard
  one (both sides of the comparison stopped a new line before an only move: 8. Nf3 in the rare
  replies, 11. Qxb7, 11. Qd6# and 10. Nxc8 in c5). The walk past the study's moves does this for you
  (difficulty `--inventory`, PLAN.md §5.230): on the result it follows every new line's end and
  every new drilled position's other replies, through to where our move is easy, and `judge
  --check` names each one left in one run. Before it, each new line took 3 to 5 rounds of apply and
  check, and both second readers of 2026-11-29 still found an only move it never listed. Take all
  it names at once, then apply and check once more.
- **A cut the measure asks for is made, or the reason is said**: a drilled reply that the measure
  makes a clickable line (not one of his own lines) is cut, or the report says why it stays
  (`judge --check` lists them under `SAY`).
- **A sentence in place of a drilled first-level reply** (a reply at the subtree's first position,
  or a chapter's first reply, turned into a plain sentence) is a kind of change he has not seen:
  the first time, it is a question marked "look first" with your recommendation, and it stands only
  when he says so (`corrections.md` records his answer).
- **The second opinion never moves a class, and never takes a mark off.** A move's mark is rule 3's,
  on Stockfish 19's win% (step 7, `clickables`); another engine that gives less is for the note,
  and the mark stays.

### 6. Write and apply the ops

`ops.json` (the format is in `scripts/audit/ops.ts`):

```json
{ "chapter": "<cid>",
  "cut":      [{ "at": "1. Nc3 d5 2. d4 ...", "mode": "node" }],
  "lines":    ["1. Nc3 d5 2. d4 ... 9. Bd3 { A comment on a new move. } 9... b3+ 10. Nd2"],
  "comments": [{ "at": "1. Nc3 ...", "append": "Against ...h6, h4 first: (6... h6 7. h4)" },
               { "at": "1. Nc3 ...", "replace": ["old words", "new words"] }],
  "glyphs":   [{ "at": "1. Nc3 ...", "nags": [1] }],
  "first":    ["1. Nc3 ... the reply that becomes the main one"] }
```

`append` puts your text after his; `set` replaces a comment and is for your own comments only.

```sh
$A apply $D --study <sid> --ops $B/ops.json --base $(cat $B/base.txt) --dry-run     # then without --dry-run
$A check $D --study <sid> --deck --cache ~/cache/a > $B/checks.txt
node scripts/validate-data.ts $D
```

- `apply` builds the chapter from the base and the ops, carries his edits since the base onto it
  (his field wins; every `CONFLICT` line is read and resolved, his way), rewrites the "transposes
  to" notes, and writes the files in the app's own form. An op that doesn't apply is an error and
  nothing is written. A base that is behind the session's own later commit is refused: use the
  commit it names.
- `check` must meet every target, the deck check among them (`--deck`). A `MISS` is fixed, or
  explained to the owner before a target in `audit.json` is changed; never changed quietly. A batch
  that took out positions with three or more single-move branches lowers `targets.singlesMany` to
  the count `check` now gives (it never raises it).
- **The judge on the result, as a check** (the comparison of 2026-11-29: one command would have
  named five of the differences the other side missed):

  ```sh
  $A inventory  $D --study <sid> --chapter <cid> --line "<moves>" --cache ~/cache/a --out $B/inventory-after.json > $B/inventory-after.txt
  $A difficulty $D --study <sid> --chapter <cid> --line "<moves>" --sf-cache ~/cache/sf --inventory $B/inventory-after.json --cache ~/cache/a --out $B/difficulty-after.json > $B/difficulty-after.txt
  $A judge      $D --study <sid> --chapter <cid> --inventory $B/inventory-after.json --difficulty $B/difficulty-after.json --check --out $B/judge-after.json > $B/judge-after.txt
  ```

  Its targets: 0 replies in a comment that it would drill (a hard or mid one under a clickable line
  counts), 0 replies not in the chapter that it would drill (the walk's, measured: common, hard or
  mid), 0 positions with three or more single-move branches, and the walk run (a difficulty file
  without `--inventory` is a `MISS`). A `MISS` is drilled, or explained to him in the report and
  the list, marked "look first". Each `SAY` row (a reply not in the chapter still to measure, a
  likely reply at a line's last move to show in the comment there, a cut the measure asks for, a
  position with two single-move branches) gets its reason in the report. One round should be
  enough: if a second names something new, say in the report what the first missed (a tool fault).
- The deck check grades with the vendored Stockfish 18 lite on one thread, every search from a
  cleared hash, so its grades are the same on every run and machine (it prints their
  fingerprint); `STOCKFISH` and `STOCKFISH_THREADS` don't reach it. About 2 minutes on four cores
  from a cold engine cache. Every error and warning that fails it stands right under its `MISS` line,
  whatever the number of cards before it (`--all` lists every card and grade too). It names what is open with the owner about a card (`audit.json`,
  `deck.questions`): those go into the list (step 9). A mark of a card that sits at its limit is the owner's to decide: a
  question in the list, not a "known" you add to `audit.json`.
- A whole chapter put back to an earlier version (a batch he rejects whole; the start of a
  replay): `$A put-chapter $D --study <sid> --chapter <cid> --from <a commit, or file.pgn>`
  (`--dry-run`). It keeps the file's id and headers, refuses a version with moves the app would
  cut or respell, and needs the lock like `apply`.

### 7. Write the notes, and check your own words

Write `$B/notes.json` now: the words the owner will read on each change, `[{ "moves": "<the full
line>", "text": "…", "first": true }]` (step 9 says what each attaches to and what gets the mark).
The second reader reads it in step 8, and the list is made from it in step 9.

**A question for him, and anything that says what his OK or No will do, goes into a note of its own
at a move that did not change (a `question` item) or into a note on a position marked
`"first": true`**: those words are shown outside "Details", under the summary (PLAN.md §5.225).
Never into the note of an unmarked change, which stays folded, so an OK on its summary would be
read as his answer to a question he never saw.

**Give every position a summary** (PLAN.md §5.222): `"summary": "…"` on one note of the position
(a note may hold a summary alone, `"text": ""`, when it is on a changed move). The panel shows it
first, in place of the one it computes, with everything else folded under "Details". One sentence:
what changed and why, every move with its number (the position's full line stands right above it,
so a line that follows it or branches off at its last two moves needs no line from move 1 here),
for example "8... h6 9. Bxf6 and 8... d4 9. exd4 are clickable lines now: each is reached about 1
in 14,000 games and easy to answer." A line that branches off earlier ("2... e6 3. Bf4" at a
position of move 8) is written from move 1. Say what stands in the chapter after this batch, not
what an earlier list did: **take the moves of a summary from the result**, never from an earlier
table (one side's summary still named a move its comment no longer had). `lint --notes` and `lint
--list` check the summaries' lines, and `lint --list` compares every line a summary names with
the chapter as it stands (`summary line`); it warns too on a list where a position has none.

```sh
$A lines $D --study <sid> --since $(cat $B/base.txt) --sf --sf-cache ~/cache/sf --out $B/lines.txt   # every new comment's lines, with Stockfish
$A lint  $D --study <sid> --since $(cat $B/base.txt) --cache ~/cache/a --sf-cache ~/cache/sf   # moves outside parentheses, prose inside; the clickable lines' rules
$A lint  --notes $B/notes.json                                             # partial lines, and moves named without their line
```

`lines --sf` takes minutes (57 comments: 4 minutes on four cores; progress on stderr;
`--sf-cache` makes a second run after a fix a matter of seconds). Run it with `--out`, as a
background command when the shell's limit is near: the file says `NOT COMPLETE: i of N` on its
first line until the last comment is in, so a run that was cut off can't pass for a whole one.
Its last line is `N of N comment(s) … checked.`

Read `lines.txt` against each comment: the line shows what the words claim, the score moves the way
the words say, and a `FLAG` on a move of ours is either the point of the line (the natural move
that loses) or a mistake. `scripts/ideas/cv.ts engine`, `grade` and `look` answer a single position.

**`lint --since` holds every comment the batch wrote or changed to the three rules for clickable
lines** (step 5; `rules.md` section 4): `UNLIKELY` (a line for a reply under 5% that nothing makes
critical), `ORDER`, `MARK` (a move shown as what not to play that gives up more than 5 win%, with
no mark or another one), `CLAIM` (shown as what not to play, and it gives up 5 or less), `WEAK`
(any other move of ours in a line that gives up more than 5: mark it if the line shows what not to
play, and look at the answer if it is ours; `WON`, no finding, when that move still scores +2.00 or
more itself: at the fixed node count two winning moves were three times apart and level, or nearly,
at depth 22, so change nothing for it unless the choice matters, and then on a deep search), each with the comment's lines as they should stand. Fix each before the second reader sees the batch. `CRITICAL` is no
fault: it names a line under 5% that may stay, with the reason to write into the comment, and its
position gets the "look first" mark. Without `--cache` the rules are `NOT RUN`, which is a finding;
`NOT KNOWN` (a position's games missing offline) is one too. It takes minutes for a batch (the
measure runs for every comment with two lines or more); `--sf-cache` makes a second run after a
fix a matter of seconds. `$A clickables $D --study <sid> --since $(cat $B/base.txt) --cache
~/cache/a --sf-cache ~/cache/sf` prints the same in full, every line with its likelihood; with
`--chapter` and `--line` it reads a subtree as it stands before you write (it writes nothing to
the study). A comment that is the owner's own text (the command says whose each is) is never
rewritten for a finding: the finding becomes a question in the list.

`lint --notes` flags a numbered move named without its line ("9... Kd7", "10. Qb3 is found by
3%"): he can't place it. It reads each note's summary too (by the rule above). A move may be named alone after its full line in the same sentence ("In
1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 e6 5. Nf3 Nc6, 6. Bb5 scores 62.3 and 6. Nb5 57.4").

### 8. The second reader

Before anything is committed, a fresh reader goes over the batch: a subagent that has not seen your
reasoning (the Agent tool, a general-purpose agent, not a fork). Give it only the rules and the
diff:

```sh
node scripts/chapter-diff.ts $D@$(cat $B/base.txt) $D --study <sid> --max-lines 0 --no-links > $B/diff.md
$A clickables $D --study <sid> --since $(cat $B/base.txt) --cache ~/cache/a --sf-cache ~/cache/sf > $B/clickables.txt
```

> You are the second reader of one batch of an opening repertoire audit. Read
> `<path>/rules.md` in full, then `<path>/diff.md` (what the batch changed, every line in full),
> `<path>/notes.json` (the words the owner will read on each change), `<path>/lines.txt`
> (Stockfish on every new comment's lines) and `<path>/clickables.txt` (every new comment's
> lines against the rules for clickable lines). Check, item by item:
> 1. **Every claim a new or changed comment or note makes** ("loses", "wins a pawn", "the only
>    move", "traps", "hits", "is forced", a number): is there a line that shows it, and does
>    Stockfish agree? Check for yourself, from the repworks checkout at `<path>`:
>    `node scripts/ideas/cv.ts engine "<moves from move 1>" --depth 20 --lines 3`,
>    `... grade "<moves>" <move> <move>`, `... look "<moves>"` (STOCKFISH is set).
> 2. **The format rules:** in notes and messages every line in full from move 1, never cut; in a
>    comment, moves inside parentheses and prose outside; one comment a position, a guideline
>    sentence first.
> 3. **Each changed move** against the rules' tests for choosing moves (section 2 of the rules):
>    does the note give a reason the rules accept, with its numbers?
> 4. **Each reply made a clickable or dropped** against section 3: is the reason one the rules
>    accept (never "the position is equal")?
> 5. **Every clickable line of a new or changed comment** against the three rules of section 4
>    ("Which lines a comment shows, in what order, and with what marks"): is the reply the line
>    starts with likely (5% or more by the likelihood the rules define), or does the comment say
>    what makes it critical, and is that true? Do the lines stand with the one he most needs
>    first? Does every move of ours that is shown as bad carry `?!`, `?` or `??`, and the one its
>    win% gives? `<path>/clickables.txt` is the tool's own check of these lines: read it against
>    the comments, and say where you disagree with it.
> Report a list: the item's full line, what is wrong, how you checked (the command and its
> output), and what you would do. Say plainly which items you checked and found right, and which
> you could not check. Change no file.

Fix what it finds, or write down why a finding does not hold; both go into
`second-reader.md`. Run steps 6 and 7 again after any fix.

### 9. Commit, list, ledger, scan, push

```sh
git -C $D add studies/<sid> && git -C $D commit -m "session: <study>, <batch>"
node scripts/chapter-diff.ts $D@$(cat $B/base.txt) $D --study <sid> --review <name> --title "<Study>: <batch>" --notes $B/notes.json
$A lint $D --study <sid> --list <name>
```

- A list that replaces others, or whose two sides have his edits between them, is written in net
  mode: `--net` (with `--line "<the subtree>"` for one subtree; `--line` again for each further
  branch, to split a subtree of forty positions into lists of about 25 by branch), so his own edits and what he
  already answered OK stay out; read what it left out (printed after the list) before the notes
  (PLAN.md §5.224).
- One review list a batch, the lock held (step 0). The app shows the items at one move as one position, answered once
  (PLAN.md §5.218), so never split a position's items over two lists. A note attaches to a change by the change's own move (a reply: the new
  move; an added part: its first move; a removed part: the first removed move; a comment: the
  commented move); any other note becomes a question at its move. Reasons, numbers and open
  questions go in the notes, each question with your recommendation, not in the chat.
- **Mark what he should look at first**: `"first": true` on the note (PLAN.md §5.220). The panel
  shows a marked position first with "Look first", counts them in the list's head, and "OK all
  open" leaves them waiting, so the mark decides what he reads and what he may wave through. It
  goes on:
  - a move of his changed or questioned;
  - a decision the tools left to judgement: a difficulty number within about 1 of a class limit,
    the guide and the measure disagreeing, Practical within 3 points, a ChessDB eval still shallow;
  - a claim the second reader questioned, whether you changed it or kept it;
  - a clickable line kept for a reply under 5% because it is critical (`CRITICAL` in step 7): the
    note gives the likelihood and the tool's reason;
  - a kind of change he has corrected before (`corrections.md`);
  - every question, a proposed rule among them.

  Nothing else. `lint --list` warns on a list with no marked position, with more than a third
  marked (12 of 35 is more), and on a question without the mark: a mark on everything points to
  nothing. It warns on a list over about 25 positions too (`list size`): split it by position, not
  by item (`--line` for each branch), the list that should hold a shared position made last.
- Update `audit.json` (the subtree is `open`, with the batch's name; new flags; flags dealt with
  removed), then `$A ledger $D --study <sid>` and `$A ledger $D --study <sid> --check`. Between
  two sessions `--check` says "behind" and exits 0 when only numbers that others wrote since
  differ (the owner's edits and answers, an exploration's report): that is how the ledger stands
  then. `STALE` (exit 1) is the session's own state missing from it.
- **What is waiting to be asked** goes into this list, each as a question marked "look first"
  with its recommendation: every entry under "Rules proposed" in `corrections.md` that says "not
  asked yet" (at a move of this batch where it applies, or, when none does, at the example's own
  move), every question under the ledger's "Questions for the owner", and every open question
  the deck check names (at the card's position in the repertoire). Then the entry says which
  list asked it (`deck.questions`: `"asked": "<list>"`), so each is asked once.
- **Start ChessDB's exploration of the next two subtrees** (the section "ChessDB explored ahead"):
  `explore-start` for each of the ledger's first two under "What is next" writes their files into
  the notes, which go out with this push; the exploring session is started after it.
- `$A unlock $D --study <sid>` as the last thing: it removes the lock, commits and pushes.
- `$A scan $D` before **every** push: a token, an email address or a path of a personal computer
  stops the push (exit 1). A container's path only warns, but doesn't belong in a new file either.
- `node scripts/validate-data.ts $D`, commit the list, the notes and the ledger (`session: …`), and
  `git -C $D push`. No force push. Rejected: he pushed meanwhile; `git pull`, and if a chapter file
  conflicts, take his (`git checkout --theirs`, or reset your commit) and run `apply` again with the
  same `--base`: it merges his new edits.
- Leave your answers for the next session: `$A cache-push --store ../<testing repo>/audit-cache
  --cache ~/cache/a --sf-cache ~/cache/sf` (every cache folder you used, comma-separated; `~/` is expanded in each, and a folder that is not there is refused), then commit and push that repo
  (`session: audit cache`). Rejected: `git fetch`, `git reset --hard origin/main`, `cache-push`
  again; the store is a union by key, so nothing is lost. Do it after a long warm-up too, not only
  at the end.

### 10. Report, and stop

To the owner, short. **Its first line is what he sees as a notification**: `<study>: <batch> is
ready: N positions, M to look at first` (or, when nothing was done, the reason: `status`'s first
line). Then: the subtree in full, what changed in numbers (positions, replies and single-move
branches before and after), every single-move branch left with its reason (`judge --check`'s
positions with two, and each branch kept), what `judge --check` gave on the result, the positions
marked "look first", each in full with why (the same
ones the list marks: nothing is named here that is not marked there), every question (they are in
the list too), what each check gave, what the second reader found, what ChessDB's exploration
showed and whether one was started for the next subtrees (with its session's link), the
"Batches" table's last rows when a list was merged, and what was checked live, by tests, or taken
from a document. Then stop: the next batch starts when he has answered. Stop earlier, and say
exactly what is needed, when:

- his lists are open and he has not said he is done (step 1);
- a finding changes the shape of the plan (a rule that can't be applied, a chapter that should be
  split, a move of his the data questions strongly): to him before anything is built on it;
- a check misses its target for a reason you can't remove;
- the explorer or ChessDB can't be reached, so numbers would be guesses.

## ChessDB explored ahead

ChessDB's eval far into a line is often one search with a few plies behind it. q_extension's
cdbexplore builds ChessDB's own tree below a file's line ends and the close decisions of our side,
so every later lookup there is deeper. It runs ahead of the review, in a session of its own, since
a subtree takes hours.

**After a batch is pushed**, for each of the first two subtrees of the ledger's "What is next"
(for a chapter with no review: the whole chapter, before its close calls):

```sh
$A explore-start $D --study <sid> --chapter <cid> --line "<the subtree's moves>" --cache ~/cache/a --session <the new session's id, once known; or leave it out>
```

It writes `notes/<sid>/cdbexplore/<name>.pgn` (the subtree with the moves that lead to it, the
opponent's moves carrying their share, the lines that end in a "transposes to" note left out) and
the start into `audit.json`; it says "Not started" for a subtree explored in the last 7 days, and
then there is nothing to do for that one. Run `$A ledger`, commit and push the notes (they are
part of the batch's push), then start **one** session for the names it wrote, with
`create_session` (claude-code-remote): `model: "sonnet"`, `effort: "low"` (it only runs commands
and waits on them; CLAUDE.md), the repworks repo as its source, a title like `cdbexplore: <names>`,
and this prompt with the three values filled in:

> You run one tool for the owner's chess repertoire: cdbexplore, which makes ChessDB's analysis
> deeper for the part of the repertoire that is reviewed next. You only run the commands below,
> wait for them and say what they printed. Change no file by hand, and push nothing but what the
> commands push.
>
> **Set up** (once, and again whenever the container was replaced and a folder is gone):
> 1. `add_repo` (claude-code-remote) for `<owner>/<data repo>` with push access, and clone it
>    beside repworks as the tool's result says; then `git -C ../<data repo> fetch --depth=500
>    origin main`.
> 2. `git clone --branch claude/gifted-cori-2whjds https://github.com/skAeglund/q_extension
>    ../q_extension && git -C ../q_extension checkout -q a396b4d` (a public repo; read-only for
>    you: change, commit and push nothing there).
> 3. In repworks, if `node_modules` is missing: `npm ci`.
>
> **Run**, from the repworks folder, as a background command (it takes up to two hours; you are
> woken when it ends):
>
> `git -C ../<data repo> pull -q --rebase --autostash; node scripts/audit/audit.ts explore-run ../<data repo>
> --study <sid> --names <names, comma-separated> --hours 1.9 --push`
>
> It explores each file in turn, writes the report of each into the data repo
> (`notes/<sid>/cdbexplore/<name>.md`) and pushes it. When it ends, read its last lines:
> - `LEFT: run the same command again.` Run it again, the same way. Positions already explored
>   are skipped, so each run goes on where the last stopped.
> - `NOTHING LEFT`: you are done. Reply with the lines it printed for each name, and stop.
> - A line saying ChessDB refused requests: add `--rate 240` to every later run.
> - `NOT PUSHED`, or any error: run `git -C ../<data repo> status` and `git -C ../<data repo>
>   pull --rebase`, then the command again. If the same error comes three times, reply with it
>   word for word and stop.
>
> Stop after 30 hours in all, whatever is left, and say what the last run printed. Don't ask
> questions: nobody reads your replies until the end. Never print a token or write one to a file.

Then put the new session's id into `audit.json`'s entry if you left it out, and name its link in
the report. `status` shows each of the next subtrees with its exploration: finished, how many
positions are left, or started with no report yet. A session that has reported nothing six hours
after its start has probably died: look at it (`get_session`, `list_events`), and start another
with the same prompt (the tool's record is in the data repo, so nothing explored is lost).

What an exploration changes for a batch: ChessDB answers cached before its last explored position
are stale. `practical`, `close-calls` and `chessdb` drop those from the cache folder themselves
before they ask (they say how many), so a batch cannot decide on them; `cache-pull` may bring old
ones back from the store, and they are dropped again at the next command.

## An unattended run

Nobody starts these by hand. A scheduled task wakes a small standing session every three hours,
the dispatcher: it pulls both repos, runs `audit.ts status`, and when there is work (and no
worker of its own is still running) starts the worker with `create_session`. (A session the
schedule started directly would have no `add_repo` and could not reach the private data repo.)
A check that finds nothing to do is not free: after three idle hours the standing session's
prompt cache has expired, so its whole conversation is read again at full price, about $1 a
check as measured on 2026-11-28. The cadence and the dispatcher's design are the owner's.
The worker is the session this section is for. Its run is the batch as written above, with these
differences:

1. **`status` first, before reading anything else** (after the data repo is cloned and pulled):
   `node scripts/audit/audit.ts status ../repworks-data --study <sid>`. Its first line starts with
   `<study>: nothing done:` (exit code 3; work is 0) → reply with that line alone, and stop. No
   lock is taken, nothing is read or written. The dispatcher has asked the same already, so this
   is rare for a worker: the owner synced meanwhile, or another session took the lock.
2. Otherwise it says what the work is (`merge the answers of …, then audit …`). Read the rules,
   the ledger and the corrections as always, take the lock (step 0), and run the batch: steps 1
   to 10.
3. **Nobody can be asked.** Wherever a step says "ask" or "stop and say":
   - a question that can wait (an unclear note of his, a judgement between two fair options, a
     proposed rule, a target a check misses by his own edit): decide on the best guess, say in
     the note what you assumed, and put it into the list as a question marked "look first";
   - one that cannot (the data repo can't be pushed, the explorer or ChessDB can't be reached, a
     finding that changes the shape of the plan, his lists and the chapters contradicting each
     other so that a merge would lose his work, a `REFUSED` you can't explain): stop the run.
     Undo what is not pushed (`git reset --hard origin/main` in the data repo, after making sure
     no commit of yours is worth keeping), release the lock, and make the last message say
     exactly what is needed from him, in words he can act on from his phone.
4. A list he left partly unanswered never starts a run (`status` says he is reviewing), so an
   unattended merge always has every position answered or edited.
5. The exploration of this batch's own subtree still running: `status` reports no work for up to
   24 hours after its start; after that the batch goes on with what there is and says so.
6. Start the exploring session for the next two subtrees as an attended run does. Start no other
   session, and create, change or fire no scheduled task.
7. **The notification is yours to send**: the schedule gives none. When the batch is pushed and
   the lock released, send the owner one line with the `PushNotification` tool: `<study>: <batch>
   is ready: N positions, M to look at first`; when the run stopped for something he must do, that,
   in one line. **Your last message starts with the same line.** Nothing before it: no greeting,
   no summary of the steps. The rest of the report follows as in step 10. A run with nothing to do
   sends no notification.

## Preparing later subtrees in parallel

Reading is free of the one-writer rule. While one session writes a batch, others (or background
commands of the same session) may run `inventory`, `screen`, `difficulty` and Practical warm-ups
for the next subtrees, each on its own Lichess token with **its own cache folder** (a folder holds
its limiter's state; two runs on one folder or one token trip the rate limit). `cache-push` takes
all the folders at once, and `cache-pull` brings the union into each. Their output is evidence for the
later batch, not a decision: inventories are run again after any batch that changes the chapter.

## A chapter that has had no review

Its moves were never judged, so the close calls come before the branch audit, and ChessDB's
exploration of the whole chapter before the close calls (`explore-start` with `--chapter` and no
`--line`, then its session as in "ChessDB explored ahead"; the close calls read ChessDB at every
move of ours, and wait for the exploration as a batch does):

```sh
$A add-chapters $D --study <sid> --from <file.pgn> --names "<chapter>"    # if it is in no study yet; then add it to audit.json
$A close-calls  $D --study <sid> --chapter <cid> --cache ~/cache/a --out cc.json --practical positions.json
$A practical $D --study <sid> --positions positions.json --cache ~/cache/a --out cc_practical.json --ort-node ~/ort
```

`close-calls` lists the moves the agreed triggers flag (ChessDB clearly higher with the win rate
close; the win rate clearly higher with ChessDB close; a critical reply; the most reached line
ends), and `check` the positions met with two moves. Settle each as in step 4, hand the owner the
close calls as a review list with a recommendation each, and only then audit the chapter subtree by
subtree.

## A closed subtree judged again

Until 2026-11-28 the inventory counted a position's reach over one chapter's drilled move orders
only; since then it counts every order the study has. A subtree audited before that may have
replies cut as rare that are common by today's count. To list them (it reads; it writes nothing
to the study, takes no lock, and may run while he reviews):

```sh
$A rejudge $D --study <sid> --chapter <cid> --line "<the subtree's moves>" --before <the commit before its batch, or file.pgn> --cache ~/cache/a --sf-cache ~/cache/sf --out again.json
```

It runs today's inventory, measure and judge on the subtree as it stood, with reach over every
move order of today's study, and prints every reply the judge would drill (by the letter) that is
not drilled now, whether it sits below another of them, the batch's own words when a review list
still holds its removal, `IN A COMMENT today` when it stands in a comment of the chapter now, and
the number the other way. Then the replies that stand in today's comments that the judge would
drill (PLAN.md §5.226), and those that stood in a comment before the batch, would be drilled, and
are gone. Whether such replies come back, and how, is the owner's decision: report them, apply
nothing.

## Mistakes already made (don't repeat them)

- A merge from a base two commits old, which would have read the session's own later changes as
  the owner's. `apply` refuses it now; don't work around the refusal.
- A reply made a clickable "because the position is level". An equal eval is never a reason.
- "The most common reply always stays drilled", applied mechanically. It is a judgement.
- An explanation that sounded right and was wrong (what ...c5 does to c7; which knight moves are
  double checks). Each is in `corrections.md`.
- Moves chosen by ChessDB or Stockfish alone in thin positions. Practical with Maia decides.
- Practical run without two of the study's flags, in every batch of one audit. `audit.ts practical`
  passes them all.
- Prose inside a line's parentheses, and moves in a comment outside any: neither is clickable.
- A comment's lines written from the engine's three best moves, in the engine's order: its first
  line was a reply Maia has at 0.1%, and the reply 93% play stood last. Lines come from the
  likelihood, in order of importance (`audit.ts clickables`).
- A move not to play shown with no mark. By its win%: `?!`, `?` or `??`.
- A list of 119 items. A batch is about 25 positions.
- A PC's path, with the owner's user name in it, nearly copied into a file. `scan` before every push.
- What to look at first said only in the chat, which he does not see in the app. It is a mark on
  the list's notes now, and the report names the same positions.
- cdbexplore named in the rules and run by nothing, for five batches. It runs ahead from step 9,
  and on demand in step 4.
- A decision on a ChessDB answer cached before the position was explored. The commands drop those.
- From the replay of batch 3 (2026-11-28; its report is in the data repo,
  `notes/<sid>/batches/replay-batch-3/report.md`):
  - A rare reply's first move never tested, 0.29 behind at the screen. `NEAR`, and step 4.
  - A reply taken from Practical's replies into a comment with no measure; its answer was hard.
  - Two replies drilled on Stockfish 19's number against the class. The second opinion is for the
    note.
  - A move changed on the screen's 1.61 between two winning moves; at depth 26 it was 0.32.
  - A `lines --sf` file cut at 26 of 57 comments that looked whole. `--out`.
  - Notes naming "9... Kd7" and "10. Qb3" with no line. `lint --notes` flags them now.
  - A scratch copy's own commit named without `session:`, read as the owner's edit.
- From the comparison of two prepared batches (2026-11-29; `notes/<sid>/batches/prep-compare/report.md`):
  - The judge never run on the batch's own result: nine replies left in comments that the rules
    drill, a mate in one among them. `judge --check` in step 6.
  - Replies of 7.1% and 9.6% at common positions never measured: the judge's bar was 10% at the
    position. It is the reply's own reach now (1 in 20,000).
  - A new drilled line stopped before an only move, on both sides. Step 5: measured through.
  - "Top down until he answers" read as covering hard continuations. It covers common ones only.
  - A move changed against the system test, and marks taken off on the second opinion, without
    asking. The screen prints the system test; step 5 says the second opinion takes no mark off.
  - A summary that named a move its comment no longer had; a list of 35 positions with 12 marked.
    `lint --list` says both.
