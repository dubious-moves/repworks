# Pass 1: the moves of a chapter

Every move of ours in the chapter is screened by scripts; only the flagged ones get your judgement:
keep it or change it, by `rules.md` section 2. What reaches the owner is moves and questions,
nothing about drilled or clickable (that is pass 2's). PLAN.md §5.231.

`$A`, `$D`, `$S`, `$B`, `$W`, `step` and `t` are the core's (SKILL.md, "A batch").

## 1. The table

```sh
t moves $A moves $D --study $S --chapter <cid> --cache ~/cache/a --sf-cache ~/cache/sf \
  --ort-node ~/ort --dir $W [--clickables <a clickables --out file>] > $W/moves.log 2>&1
cat $W/moves-steps.log >> $B/steps.log     # its parts, for $A steps $B
mkdir -p $B/screen/<cid> && cp $W/practical/p3-screen.json $W/practical/p3-screen_out.json $B/screen/<cid>/
```

The d3 screen is taken from the batch folders' kept reports where nothing that decides it changed (SKILL.md rule 14,
PLAN.md §5.266): its row in `moves-parts.txt` says how many positions came from which report and how many ran. Keep
this run's in `$B/screen/<cid>/` (gzip `p3-screen_out.json` when it is large) for the batches after.

Run it as a background command. What it does, in order (`scripts/audit/moves.ts`):

- the inventory of the chapter (the reach of every position, over every move order);
- **the screen, in two parts** (PLAN.md §5.256):
  - **Stockfish** at every move of ours (Stockfish 19, a million nodes, one thread): `FLAG` at 0.50
    behind, `NEAR` from 0.25 where the position is reached 1 in 1,000 games or more; `WON` rows (ours
    scores +2.00 or more) are no finding;
  - **Practical at d3** at every position with a move of ours (the owner, 2026-12-05: "If nothing
    points toward a better move, we move on"): the panel's own rows and our move, with the study's
    flags (Maia as they say). `PRACTICAL` where another candidate is 3 points or more above ours
    (`audit.json`'s `"screen": { "practicalGap": N }`; `--practical-gap N` for one run); that
    position goes on to d5 and d7 like every other flag. A row not complete at d3 or `UNVALUED` there
    (ours, or an other that would lead by the gap) is **named under the table** ("Named by the
    Practical screen"), not flagged on its own: look at it where Stockfish or ChessDB says something
    there too, and say in the report what you made of the ones you looked at. Resumed from
    `$W/practical/p3-screen_out.json` and the cache folder, so a rerun asks only what is new.
    `--no-practical-screen` leaves it out for one run (`--practical-screen-depth 1|3|5` tries another
    depth); its cost is its own row in `moves-parts.txt` (`Practical d3 screen`: wall time,
    positions, those already in the report, requests to the local explorer, Lichess and ChessDB,
    refusals), measured on his PC;
  - **the siblings' move** (PLAN.md §5.259): where the study meets two or more of the other replies to
    Black's last move with another move than ours (as `siblings` groups them), that move is asked
    beside ours at d3 and added as a candidate at every flag of that position (so Practical and the
    system test weigh it), and `SIBLING` flags ours where it is 1 point or more above ours at d3
    (`audit.json`'s `"screen": { "siblingGap": N }`, `--sibling-gap N`): on to d5 and d7 like every
    flag, because a lead under the `PRACTICAL` bar at d3 can pass it at d7. The reading is Practical's as always; his rule
    of the same move in similar positions (step 2) is still yours to apply;
- **ChessDB's best 0.30 or more ahead of ours**: the cache's answers stand except where an
  exploration can have changed one (a position at or under its root, or one move past one, cached
  before the last position it explored: dropped and asked again); every answer the chapter's
  positions lack is asked (ChessDB is free, three at a time; `--chessdb-offline` asks none). It
  prints how many stood, were dropped (by which exploration) and were asked;
- the **`WEAK` and `MARK` moves of ours inside comment lines** (`clickables`; `--clickables
  c.json` reuses a run's `--out` file for every comment that did not change since; a `WEAK` there
  on a move of ours at +2.00 or more is read as `WON` by today's rule, and whose each comment is is
  read again from the history: `his`, `a session's` or `unknown writer`, in the row);
- **Practical with Maia** with the study's flags on every flagged move, ours against the
  alternatives: depth 5, then depth 7 wherever the other is within 3 points or ahead. A candidate marked
  `UNVALUED N%` (§5.245: likely replies of Maia's or the games' that ChessDB has no value for, here or one
  move on) is read as no value by `moves`, `judge` and `siblings`: its number rests on the replies ChessDB
  happened to list. `moves` shows what Practical said and reads the row `UNVALUED` (PLAN.md §5.255), never
  `NOT RUN`. Weigh that move by Stockfish at the likely replies, and say so. One position met by two move
  orders is one Practical position, both rows reading it;
- the **close-call triggers** of `rules.md` section 2: `RATE` (another move scores 3 points or more
  higher over 100+ games each, ChessDB at most 3 win% lower; the games where we move from the cache
  unless `--games-ask`, or the local index), `CRITICAL` (our answer to a reply of 10% or more after
  which we score under 45% or ChessDB gives us 0.00 or less, against ChessDB's best and the most
  played other move), `TWO` (the same position met with another move of ours in the study); each
  row's `flagged:` says which;
- ChessDB's score and depth for each candidate (`SHALLOW` under 10 plies), the system test, and
  whether the move is his own (his original file: its moves and its comments' clickable lines; his
  comment), named in `corrections.md`, or under his `exceptions`; for any other move of the tree,
  whose commit brought it (`the move: a session's (…)`, `his (…)`, or `unknown writer (…)`, which
  reads as his). **His own moves get the reading a session's gets** (the owner, 2026-12-01: "I want
  "my own moves" to be treated the same as any built move", PLAN.md §5.241); a move he decided by word
  (`corrections.md`, his `exceptions`) reads `ASK`; a row with his moves of ours below it says
  `HIS LINE BELOW` (a `CHANGE?` there reads `ASK`: a question to him with `audit.ts cost --line`'s
  numbers, never a change you make). On a shallow checkout every move reads `unknown`: fetch the
  history whole first (`git fetch --depth=20000 origin main`);
- **`MODEL ONLY`**: a row whose Practical gap rests on the model alone (ours and the other both with
  a prior of 0.9 or more), with each side's prior, games and prepared score; the head counts them.
  The reading stays as it is (`rules.md` section 2); read the games and the prepared scores before
  you act on the gap, and say in the note what the gap rests on;
- **results beside Practical** for every candidate (`results d5`/`d7`): the prepared score from our
  side (wins plus half the draws), its `prior` (the share resting on the Practical value) and the
  games. The readings stay on Practical (`rules.md` section 2). There is no mean of Practical and the
  prepared score any more (the owner, 2026-11-30; PLAN.md §5.237): an older `moves.md` or
  `moves.json` may still show `mean` and `[MEAN: …]`; read past them;
- **the games beside them** (`games:`, PLAN.md §5.259): each candidate's own score in the explorer's
  games at the position, from our side (wins plus half the draws), its games and its players'
  average rating (Lichess's; a local index records none and the line says so), from the answers
  the table already holds (a comment line's position from the cache, or asked with `--games-ask`
  or a local index). No scratch script for them any more;
- **`GAMES DISAGREE`**: on a `CHANGE?`, `ASK` or `CLOSE` row, Practical prefers one of ours and its
  best other and the games the other one, by 1 point or more on 100 games or more each, the
  difference 2 standard errors or more (`audit.json`'s `"screen": { "gamesDisagree": { "points",
  "games", "z" } }`, `--games-disagree P,G,Z`). The row's reading gets one clause: who the games
  favour, by how much, on how many games, and how far apart the two moves' players are rated. It
  changes no flag and no verdict; what you do with it is in step 2.

It writes `$W/moves.txt` (also printed), `moves.md` (one table), `moves.json` and
`$W/practical/` (`p3-screen.json`, `p3-screen_out.json`, `p5.json`, `p5_out.json`, `p7.json`, `p7_out.json`). It prints a progress line a
minute at most apart in every long part, and at the end **where the time went**: a table of its
parts (the games for the reach, the screen, the Practical d3 screen, ChessDB, the games where we move,
the comment lines, Practical d5 and d7, ChessDB's depth), each with its wall time, answers from a cache and answers
asked, also in `$W/moves-parts.txt`; each part's begin and end is appended to `$W/moves-steps.log`
in the step log's format, so after the command `cat $W/moves-steps.log >> $B/steps.log` and
`$A steps $B` shows them (as `moves/<part>` beside the `moves` step). A rerun after a fault counts
what it read from the caches as from the cache: the table says how much was asked again. How long, on the main chapter
(925 moves of ours, 220 comments with lines): the screen about 15 minutes from a cold engine cache;
the inventory and ChessDB minutes from a warm cache (an hour cold, at 16 explorer requests a
minute); ChessDB a few minutes for what the cache lacks; clickables 20 to 40 minutes unless
`--clickables` covers most comments; Practical about 2 minutes a flagged position at depth 5 from a
warm cache, more at depth 7; the Practical d3 screen is new (§5.256) and not yet measured on his PC: read
its row in `moves-parts.txt` and put its time in the report. Expect one to three hours. `--no-practical` gives the table without Practical in under an hour, to read first. With the
owner's local index ([local.md](local.md)) the explorer's part costs nothing: on the test index a
flagged position took 10 to 15 seconds at each depth, ChessDB the most of it.

## 2. Judge the flagged moves

Each row carries a **reading**, a suggestion in `rules.md`'s terms; the judgement is yours:

| Reading | What the numbers say | What you do |
|---|---|---|
| `KEEP` | ours within 1 point of the best other, or the other's edge rests on no games, or ours is the system move at a rare position | nothing; no note |
| `CLOSE` | the other within 3 points (or ahead at depth 5, no depth 7) | fit with the repertoire decides (transpositions, the ideas, the theory each needs): keep unless the fit says otherwise |
| `CHANGE?` | the other 3 or more ahead at depth 7 | change it, unless the fit says otherwise; away from the system move only with an idea card or at a position reached about 1 in 1,000 or more, then marked "look first" |
| `ASK` | the same, on a move he decided by word, or with `HIS LINE BELOW` (§5.241) | a question in the list (with `cost`'s numbers when his line is below) only if he has not answered it before (`corrections.md`); never a change |
| `MARK` | a move shown as what not to play, without its mark | not pass 1's: leave it for pass 2 (its comment's lines) |
| `UNVALUED` | Practical answered, but a value rests a quarter or more on replies ChessDB gives no value (§5.245) | ChessDB's depth, Stockfish at the likely replies and the results decide, said so; or Practical again after an exploration has ChessDB list those replies |
| `NOT RUN` | Practical gave nothing | run `$A practical` on that position yourself, or say so |

**`GAMES DISAGREE`** (PLAN.md §5.259). The readings stay on Practical (`rules.md` section 2) until the
owner answers the method question the English batches put to him (whether the games' own result
weighs against Practical where they point opposite ways). Until then, **the coordinator's interim
reading of 2026-12-06** (not his rule; do not write it as one): where a row is marked and the position
is reached 1 in 100 or more, do not decide it: ask him, with a recommendation and both numbers
(Practical's gap and the games' scores with their players' ratings), saying which way the rating gap
cuts (a move whose players rate lower often scores lower for that alone, and often misses the
follow-up Practical's value rests on). Under 1 in 100, judge it as the reading says and name the
disagreement in the note. Either way, say in the report how many rows were marked and what you did
with each.

Before a change:

- **The same move in similar positions** (his rule of 2026-12-01, `rules.md` section 2): before a move of
  ours is chosen or changed, `$A siblings $D --study $S --chapter <cid> --line "<the line to the position
  before our move>" --cache ~/cache/a` (and `--sf`; `--ask --dir $W` when Practical has neither move): what
  the study plays against the sibling replies there and in the twin positions (our pieces alike, Black's set-up
  a few pieces apart). The siblings' move is taken where it is playable and no other move is significantly
  better (3 points at Practical are too little by themselves to break a pattern: name every position where you
  kept the siblings' move against a higher Practical, with the numbers, in the report). A move that differs
  carries its reason in one sentence of its comment, naming the other move ("…, not Nf3: …"), or in the
  comment on our move before the reply where the reply stands as a clickable line (a sentence naming the
  reply), which is how `siblings` reads a reason; a rule named ("by deck rule 2") is one, where the siblings
  differ by design (his word of 2026-12-01 evening, "where it makes sense"), never for a capture met by the
  recapture (listed apart). An existing difference you meet is not changed in passing: it is a question to
  him (nothing drastic without him).
- **A line's end** (his rule of 2026-12-01, `rules.md` section 3): a change that leaves a line ending elsewhere
  gets `$A ends $D --study $S --chapter <cid> --line "<the subtree>" --cache ~/cache/a --prepared --dir $W`
  on the result; a `BAD` end (our side under 50% on 100 games or more) is not left as it is: `THE POSITION`
  (the prepared score bad too) looks for an earlier deviation above the path's `HOLDS`, `THE PLAYERS` extends
  the line or says the plan. A change at an end where an opponent's pawn storm has reached our king's pawns
  gets `$A storms $D --study $S --chapter <cid> --line "<the subtree>"` too (his rule of 2026-12-06; pass 2's file,
  "A pawn storm that has reached us", says what each verdict asks for).
  Where the line then ends is judged from its end card (`$A endcard`, PLAN.md §5.314; pass 2's file, "Where a line
  ends"), with the reason in one sentence in the report.
- **His work in progress** (`audit.json`'s `untouched`, his branch at 6... O-O): `moves` flags nothing there;
  nothing there is changed or asked.
- **Two kinds of flag want a check first** (the screen's row says which): the evaluation beyond 1.5
  either way: `node scripts/ideas/cv.ts engine "<the full line>" --depth 24 --lines 3`, saved as
  `$B/engine/<name>.txt` with the command on its first line; both moves winning: the system test,
  never "which wins faster".
- **A close call that hangs on a `SHALLOW` ChessDB eval** is explored first ([chessdb.md](chessdb.md),
  "On demand"); still shallow afterwards: Stockfish decides, and the note says so.
- **An owner's rule or idea card the change goes against** is named in the note, with why.
- **Where an alternative would fit** (the owner, 2026-12-13; PLAN.md §5.284; `rules.md`, "Alternative lines"): with the
  chapter's moves judged, `$A alternatives $D --study $S --chapter <cid> --cache ~/cache/a --sf-cache ~/cache/sf --dir $W/alt
  --out $B/alternatives.txt` (`--line` for one subtree; `--from-move N`, else `audit.json`'s `alternatives.fromMove`, 7).
  Middlegame plan positions only: a `PROPOSE` is about as good as our move (Stockfish within 0.15, Practical within 2),
  `SAME PLAN` (our next three moves largely the same, or a transposition) and no likely reply `ONLY AGAINST ONE ORDER`
  (the rule-14 case). Each `PROPOSE` you agree with goes to him as a question in the batch's list (`--json --out
  $W/alt-notes.json`, then `chapter-diff --review … --notes` with the batch's own notes), `HIS MISS` first (he played it
  in training); nothing is added before his OK. An alternative he accepts is added as a variation after the main move
  (the line `add:` prints, its replies the chapter's, a "transposes to" note where it meets the main line), and every
  tool judges its replies from then on; its lines are not scheduled for drilling (SKILL.md rule 10). A `NO:` needs no word in the list unless he asked about that move.
- **A pattern is a proposal.** Where several flagged moves point the same way (the same idea
  played or missed, the same set-up answered differently), propose the rule or idea to adjust or
  add, as a question (high priority): its wording for `rules.md`, the chapter's file or the card, the moves it
  would change, and what it changes in the idea deck (which card, or a new one). Change those moves
  only when he says yes.

## 3. Write and apply the changes

`$B/ops.json` (the format is in `scripts/audit/ops.ts`):

- **A changed move of the tree**: `cut` the old move (`"mode": "node"`, everything below it goes)
  and a `lines` entry with the new move, a comment of one or two sentences on it (why, with the
  number that decides), and Black's likeliest replies from Practical's `--replies`, **each answered
  once**: drilled (the reply and our answer as a line, ending on our move) for at most two of them,
  the rest as clickable lines in the new move's comment (`(6... e5 7. d5)`, the form pass 2 gives a
  likely reply at a line's end), each run on until its point shows, with the point in words (SKILL.md rule 5). So no likely reply is left unanswered and the change adds no
  position with three or more single-move branches (`check`'s `singlesMany` target); which replies
  end up drilled is pass 2's call when it rebuilds the subtree. The subtree it is in goes back to
  `todo` in `audit.json`.
- **A changed move inside a comment line**: a `comments` `replace` of the line, your comment only.

With an answers batch prepared on the same base (merge.md), both in one command: `--ops
$B/answers-ops.json,$B/ops.json`.

```sh
t apply $A apply $D --study $S --ops $B/ops.json --base $(cat $B/base.txt) --dry-run   # then without --dry-run
t check $A check $D --study $S --deck --cache ~/cache/a > $B/checks.txt
t lines $A lines $D --study $S --since $(cat $B/base.txt) --sf --sf-cache ~/cache/sf --out $W/lines.txt
t lint  $A lint $D --study $S --since $(cat $B/base.txt) --cache ~/cache/a --sf-cache ~/cache/sf
t moves-since $A moves $D --study $S --since $(cat $B/base.txt) --dir $B/since --cache ~/cache/a --sf-cache ~/cache/sf --ort-node ~/ort
$A screened $D --study $S --since $(cat $B/base.txt) --dir $B   # exit 0 before the push (SKILL.md rule 13)
```

The new move was chosen over all the panel's rows (rule 13), and so are the answers to the likely replies it brings:
`moves --since` screens every one of them, a comment line's too, and its flags are judged here as step 2 judges them,
before the push.

`check` meets every target (a `MISS` is fixed, or explained before a target changes). `lines`
says `NOT COMPLETE` until its last comment is in; read it against each new comment's words. Its
`FLAG` is on a move of ours that gives up enough win% to earn a mark, over 5: the bands, the search and
the node count of `lint` and `clickables`, so a move is never a flag to one and too little for a mark to the
other (PLAN.md §5.310; until then `FLAG` was 0.50 pawns behind). It is never on a move marked `?!`, `?` or `??`
(shown as what not to play, being behind is its point): whether that mark is as strong as the win% it gives
up is `lint --since --cache`'s `MARK` and `CLAIM`. `--line` without `--chapter` reads every chapter that has the line.

**A follow-up Practical run** (on rows `moves` did not settle, or Black's replies): name the
candidates, two or three a position (`--positions` with `"candidates"`). With the app's own (five to
eight a position) at depth 7, 39 positions took 28 minutes and about 9,500 ChessDB requests, three
times a run with named ones.

**What a change costs**, said in every question to him: `$A cost $D --study $S --line "<the moves to
and with the move>" [--chapter <cid>] [--json]` prints the lines below the move to their ends and the
positions with a move of ours that go with it, each counted once, leaving out those another move
order or a "transposes to" note still reaches, and which are his own (his original file). Quote its
numbers ("changing 9. Qxd4 removes 7 drilled positions of ours, none of them his"); no script of
your own for it.

## 4. The notes and the second reader

`$B/notes.json`: one note a position, `[{ "moves": "<the full line to our move>", "summary": "…",
"text": "…", "priority": "high" | "medium" | "low" }]`. **Every position is a change of a move or a real question**; a
`KEEP` gets no note and no item. **A changed move is one position, at the move that came** (the
list folds the move that went into it, `went:` under "Details"): its note's `moves` is the line to
the new move. The summary says what changed and why in one or two sentences
("6. Bb5 for 6. Nb5: Practical 62.3 against 57.4 at depth 7, and it is the move of the neighbouring
lines."); the text gives the numbers that decide, in a few sentences. **One rule for the moves in
both** (`lint --notes`): the reader sees the position's full line above them, so a move or a line
that is on it, or branches off at its last two moves (the example's 6. Bb5 and 6. Nb5), stands as
it is; anything that branches off earlier is written from move 1, or comes after a line from move 1
in the same sentence. A note on an **added part** goes at the part's first move (`moves` to and with it: the item's
position, where the board goes); the panel's head shows the part to its end, and `lint --list` reads the words against
both, so a move further down the part or another move at its first stands as it is (PLAN.md §5.296). **Every note gives its position's `"priority"`** (SKILL.md's "Priority in a
review list", PLAN.md §5.265): questions and proposals are high (a question at an unchanged move is
shown as one, with your recommendation), unless you rank a question lower because it can wait: **every
question carries its level** (PLAN.md §5.310); high too: a move of his not
discussed, a change away from the system move or against one of the measures, a close call (within 3
points, a ChessDB eval still shallow), a claim the second reader questioned, his lines removed.
Medium: a change only one measure carries or the measures disagree on, a new line drilled. Low: a
change Practical, ChessDB and Stockfish all agree on by a clear margin, a comment or sentence, what he
decided in chat, a comment's line taken out by his rule. `lint --list` counts the high third over the changes alone.

```sh
$A lint --notes $B/notes.json
node scripts/chapter-diff.ts $D@$(cat $B/base.txt) $D --study $S --max-lines 0 --no-links > $B/diff.md
```

**The second reader**: a fresh subagent (the Agent tool, general-purpose, not a fork) with only the
rules and the result (leave out of the prompt what the study does not have: `chapters/`, `deck-rules.md`):

> You are the second reader of pass 1 (the moves) of an opening repertoire audit. Read
> `<path>/rules.md` sections 1 and 2 and `<path>/chapters/<the chapter's file>` (and `<path>/deck-rules.md` for a
> chapter the idea deck covers), then `<path>/diff.md` (what changed, every line in full),
> `<path>/notes.json` (the words the owner will read) and `<path>/moves.md` (the flagged moves with
> their numbers). For each changed move and each question: does the note give a reason section 2
> accepts (Practical at depth 7, the system test, an idea card), with its numbers, and do the
> numbers in `moves.md` say the same? Is every claim in a note or a new comment true? Check with
> `node scripts/ideas/cv.ts engine "<moves from move 1>" --depth 20 --lines 3` from the repworks
> checkout at `<path>`. Are lines written in full from move 1, summaries at most two sentences?
> Report a list: the full line, what is wrong, how you checked, what you would do. Say which items
> you found right and which you could not check. Change no file.

Fix what it finds or write why it does not hold: both in `$B/second-reader.md`. Steps 3 and 4 again
after a fix.

## 5. Commit, lists, state, push

```sh
git -C $D add studies/$S && git -C $D commit -m "session: <study>, <batch>"
node scripts/chapter-diff.ts $D@$(cat $B/base.txt) $D --study $S --review <name> --title "<Study>: <batch>" --notes $B/notes.json
$A lint $D --study $S --list <name>
```

- **About 25 positions a list.** More: split by position with `--line` (several times for a few
  branches), each list its own name; never one position's items over two lists. `lint --list`
  warns over 25, on no high position, on a question with no level, on more than a third of the changes
  high (questions are not counted), and on a text too long; an item with no `priority` is a warning
  (`chapter-diff --review` writes one on every item).
- **`audit.json`**: the chapter's `"moves": { "state": "open", "batch": "<name>" }` (`done` once his
  answers are merged; with no list at all, `done` at once); every subtree with a changed move back
  to `todo`. Then the ledger, scan, validate, push, unlock (the core).
- **The report**: the flagged moves by reading (`readingCounts`, the head of `moves.txt`), each
  list's positions by level ("2 high, 5 medium, 19 low"), each change and each question in full with
  its numbers, the proposals, what the second reader found,
  where the time went.
