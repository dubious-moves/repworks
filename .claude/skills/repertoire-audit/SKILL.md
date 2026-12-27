---
name: repertoire-audit
description: Audit the owner's opening repertoire (a study in his data repo) in two passes, one batch a session - pass 1, the moves of a whole chapter (every move of ours screened by scripts, only the flagged ones judged by the chapter's rules and ideas, a short review list of moves and questions); pass 2, the structure of a few subtrees (drilled or a clickable line as the judge says, drilled whenever unclear, single-move branches ended; a line made longer for a good reason is applied without review, one made shorter goes into his review list first). Merges his answers and edits first, keeps the lock, pushes the chapter, the list, the ledger and a lean batch folder. The repertoire's own rules and state are in the data repo, notes/<study id>/ (rules.md, ledger.md, audit.json, corrections.md); the tools are scripts/audit/audit.ts. Use when the owner or the audit's coordinator asks to audit, review or continue the repertoire review, to merge his review answers, to run "the next batch", pass 1 or pass 2. PLAN.md sections 5.219 to 5.245, 5.284 and 5.325.
---

# Repertoire audit: the core

The owner builds a repertoire he will drill move by move. The audit makes it as good as it can be,
part by part, and hands each part to him in the app. A **batch** is one session's work: his answers
to the last list merged, then one piece of one pass, pushed. One batch per session.

**What matters most is the moves** (the owner, 2026-11-29, `rules.md` section 1): good, well
performing moves in line with the chapter's rules and ideas, or the rules and ideas adjusted. That
is "far more important" than whether a reply is drilled or a clickable line, which is decided
cheaply and **drilled whenever it is unclear**. So the audit runs in two passes:

| | Pass 1: the moves | Pass 2: the structure |
|---|---|---|
| Scope | a whole chapter at once | a few small subtrees a batch, in the ledger's order |
| Who decides | scripts flag (`audit.ts moves`), the session judges only the flagged moves | the tools name and count (`judge` with the walk); where only a limit on rarity or width speaks, the session, in one sentence |
| What he gets | review lists of moves only, about 25 positions each, every one a change or a real question | the counts before and after and a link to what changed; a list for what would make a drilled line shorter, for a line of his own that could end sooner, and for a question about his own text or an earlier decision of his |
| Second reader | yes, before the push | no: the gate is `check`, `judge --check`, the lints |
| Steps | [pass-1-moves.md](pass-1-moves.md) | [pass-2-structure.md](pass-2-structure.md) |

`audit.ts status` says which comes next ("pass 1 (the moves) of the chapter …" or "pass 2 (the
structure) of …"): a chapter's pass 1 first, then its subtrees' pass 2, chapters in `audit.json`'s
`order`. Read the pass's file when you do it, and only then; [merge.md](merge.md) when there are
answers to merge; [chessdb.md](chessdb.md) for ChessDB's exploration; [unattended.md](unattended.md)
when nobody started you by hand; [local.md](local.md) when the batch runs on the owner's PC with his
local index of Lichess games; [systems.md](systems.md) when two or more systems are compared or one is built
out (`audit.ts grow` and `compare`, PLAN.md §5.289: never a tree builder of your own; systems compared only at a like
depth, and a report ticks systems.md's "Before a verdict" list, §5.308);
[mistakes.md](mistakes.md) once, before your first batch.

## Where everything is

| What | Where |
|---|---|
| The tools | `scripts/audit/audit.ts` in repworks (`--help`) |
| The chapters | `studies/<sid>/<cid>.pgn` in the data repo (written by the app and by `audit.ts apply`) |
| The review lists | `review/<sid>/<name>.json` (`scripts/chapter-diff.ts --review`); each position high, medium or low (below) |
| **The rules**: his word, one rule a number | `notes/<sid>/rules.md`; it holds where this skill disagrees. Where the study has them: `notes/<sid>/chapters/` (what holds in one chapter only, a file each) and `notes/<sid>/deck-rules.md` (the idea deck's rules) |
| How a rule came about | `notes/<sid>/archive/`: only for a question about the past |
| **The state** | `notes/<sid>/audit.json` (by hand: each chapter's `moves` pass, each subtree's state, targets, exceptions) and `ledger.md` (its tables by `audit.ts ledger`) |
| His corrections, by kind | `notes/<sid>/corrections.md` |
| His decisions with dates, the sessions, what is next | `notes/<sid>/coordination.md` (the coordinator's; read, never write) |
| A batch's folder | `notes/<sid>/batches/<name>/` (what is kept: `batches/README.md` there) |
| The lock | `notes/<sid>/lock.json` (`audit.ts lock`, `unlock`) |

His 1.Nc3 repertoire may be quoted in this public repo (DECISIONS.md, 2026-11-28); course content
never, tokens never.

## The rules that hold always

1. **Read first**: `rules.md`; the file in `chapters/` of the chapter you work on, and no other (the head of `rules.md`
   says which); `deck-rules.md` when a move of a chapter the deck covers (`audit.json`'s `deck.chapters`), or the deck,
   changes; `corrections.md`; and in `coordination.md` the owner's decisions. A study without `chapters/` or
   `deck-rules.md` has it all in `rules.md`.
   Grep the rest (`ledger.md`, old batches, evidence files) for what you need; don't read them whole.
2. **Every claim rests on a tool's output**: Practical, Stockfish, Maia, the measure, or the line
   played out. A comment's claim carries its proof as a clickable line Stockfish agrees with; an
   engine claim at a depth keeps its output in `$B/engine/<name>.txt`. When unsure, write less.
3. **What a tool could not see is a finding**: `NOT COMPLETE`, `NOT RUN`, `MISS`, `NOT KNOWN`.
4. **His lines and words are his, but his moves are not absolute unless discussed** (the owner,
   2026-12-06; PLAN.md §5.258). Your text goes after his. A move he decided or discussed
   (`corrections.md`, `audit.json`'s `exceptions` or `width.keep`, a review list he answered) is
   never changed unasked and never asked twice. His other moves are judged as any built move, and
   every change to one is listed apart (`HIS, NOT DISCUSSED`) and goes into his review list, of
   high priority, never applied silently. A finding on his text is a question to him, not an edit.
   **Lines copied from another chapter are named** (PLAN.md §5.309): whose a move is, is read from the commit that brought
   it, and a swap's commit is yours. So an ops entry whose `lines` come from another chapter (a trial put into the
   repertoire, a chapter split or archived) says so, `"copied": [{ "from": "<study id>/<chapter id>@<commit>", "at": "<the
   line to and with the first move copied>" }]`, the commit the one you read the source at; `apply` keeps it in audit.json's
   `copied` (commit audit.json with the chapter) and his moves, comments and answers there stay his. `put-chapter` from a PGN
   and `add-chapters` take `--copied`, `--copied-at`. `COPIED?` at the end of `apply` names lines that look copied and say
   nothing: state them (`$A copied $D --study $S --chapter C --from … --at …`), then read `$A copied … --chapter C`: how many
   of the copied moves read as his.
5. **Full lines** in everything he reads: from move 1, never cut. In a chapter's comment a
   clickable line in parentheses continues from the commented move; prose stays outside them.
   **It runs until its point shows** (the owner, 2026-12-27; `rules.md` 4.19): through the likely replies and the forced
   recaptures to the move that wins the material, ends the tactic or sets up the plan, often 2 to 6 moves. It stops on our
   first move only where that move shows the point by itself. It is a tool that shows a continuation, so it needs no
   sentence after it: write one only where a reader would miss the point from the moves (a threat not played out, why a
   piece can't be taken, what we have for material given).
   **A drilled line's last move is where the explanation belongs** (`rules.md` 4.20; his words of 02:53 UTC that day: "I meant
   the end of the drilled line, not each clickable line"): one short sentence, before the clickable lines, with the plan from
   here, what to look out for, or why we stand better; none where the comment already says it, the line ends in a
   "transposes to" note or in mate.
   **Each such sentence is tested before the push**: material counted on the board, "comes next" and "is the threat" played
   against Black's two or three likeliest replies, a pin or a guard looked at square by square; then a second reader
   who did not write it tries to refute it (1 in 8 was wrong, misleading or clumsy in the batch of 2026-12-27). A plan that
   fails against one likely reply names it (`after ...h6, h4 first`). A sentence never stands inside a nested variation:
   it goes after the whole line.
6. **Short texts**, held by `lint --notes` and `lint --list` (`too long`): a summary is one or two
   sentences, 180 characters at most, what changed and why; the words on an item a few sentences
   with the numbers that decide, 600 characters at most. Move numbers don't end sentences.
7. **One writer, and never while he reviews.** `status` first. Nothing is written under `studies/`
   or `review/` while a list has an open position; the lock is taken and pushed before anything
   there is written, and released at the end whatever happened. `apply`, `put-chapter` and
   `chapter-diff.ts --review` refuse without it. `notes/` may be pushed at any time.
8. **Every commit of yours starts with `session:`** (a scratch copy's too): the tools tell your
   commits from his by that, and read anything else as his edit.
9. **Drilled whenever unclear** (pass 2, and wherever a drill-or-clickable question comes up):
   `judge` marks it `UNCLEAR, SO DRILLED` with the reason. No second opinion, no essay on a reply.
   Except with an easy answer (the owner, 2026-12-01): `clickable: unclear, easy answer`, a line;
   Practical 5+ above every other move stays drilled. Where that move of ours is met more rarely than 1 in 5,000
   the number decides nothing (the owner, 2026-12-22; PLAN.md §5.313): the reply stands as it is, and where the line
   ends is judged, with the reason in one sentence, from its end card (`$A endcard`, PLAN.md §5.314; facts, no
   verdict; how to read it is in pass-2-structure.md, "Where a line ends").
   **The limits on rarity and width inform, they do not decide** (the owner, 2026-12-23; PLAN.md §5.316): the hard bar and
   the mid bar (1 in 5,000 each) and the width rule (5%, 10%, 1 in 5,000, its floor of 1 in 2,500). A reply only one of
   them speaks against reads `A SESSION'S CALL` with the numbers and stands as it is: never cut, left out or refused for
   the number alone. Going against what a limit says takes one sentence with the reason, in the report. A study whose
   `audit.json` says `"limits": "decide"` keeps them as rules that cut, with its own practice in place of the next points.
   **Longer needs no review, shorter does** (the owner, 2026-12-24: "If the judgement leads to a deeper variation than the
   limit (with good reason), I don't need to review it. In case it shortens line(s), I'd like to review it."; PLAN.md §5.325):
   - **Longer**: a line that judgement takes deeper, or a reply it drills, is applied without asking him. The report gives
     the reason in one sentence for each, and the moves added. The reason comes from `rules.md` section 3 ("Where a line
     ends"); that `judge` or "unclear, so drilled" asks for it is no reason by itself. Rule 13 holds for its moves.
   - **Shorter**: a drilled line that would end sooner, or become a clickable line, goes into his review list first, a
     session's line as well as his own, and a cut `judge --check` asks for too. Nothing of it is applied before his answer.
   - **His own lines may get suggestions** ("My own lines are still open to suggestions. Sometimes I probably continue too
     long where a clickable would be fine. You can add to the review list."): a question in his list, with the reason and
     what it saves (`$A cost`). A line he has decided on is not asked about again without something new.
10. **Alternatives stay, and are not scheduled for drilling** (the owner, 2026-12-13, and 2026-12-21: "alternative lines
    are not meant to be scheduled for drilling."; PLAN.md §5.283, §5.284, §5.293; `rules.md`, "Alternative lines").
    Two moves of ours at one node are one choice in the app: the first variation the main move, the others its
    alternatives, any branch satisfying the review: the main move's lines come up, an alternative's only when he chooses
    it, so shortening one saves no reviews. The tools judge an alternative's replies by the same rules as the main
    move's (they walk every branch); a second move of ours is never a fault (`check` lists the choices under
    "alternatives" and counts only two moves at one position that no one choice holds; `moves` puts no `TWO` on a
    choice's branches). **A batch never removes an alternative or merges it into a comment**: `apply` refuses
    (`--drop-alternatives` only at his word). Where to add one: `$A alternatives $D --study $S --chapter C --cache DIR`
    (below, and pass-1-moves.md), each `PROPOSE` to him in a review list (`--json` gives the notes for
    `chapter-diff --review --notes`); nothing is added before his OK. The older mark, a comment starting
    `[ALTERNATIVE]` (PLAN.md §5.255, §5.269), still reads as not drilled, so an old file works; the data repo holds none.
11. **A step log and a lean folder.** Every command and every stretch of judgement is logged
    (below); the folder keeps what a later session needs to see why a line is as it is, the rest
    stays in a work folder outside the repos.
12. **One place a position, and its other move orders routes** (the owner, 2026-12-07; PLAN.md §5.260,
    §5.261). A position continued in two places is a copy: cut to a "transposes to" note at the meeting,
    the home as `$A pools $D --study $S` proposes, so that each other order is a route of at most the
    setting's own moves (`train.routePoolMoves`, 2) that trains as one card with its pool, or trains
    nothing of its own; never lengthened by copying. `pools` before and after, its `SUMMARY` line in the
    report; `check`'s "routes over the max" against `targets.routesOverMax`. The how: pass-2-structure.md, 2b.
13. **One thorough way of choosing a move** (the owner, 2026-12-08: "Make sure there are no other mistakes like this
    left where moves were chosen without the proper analysis. We should always have the same thorough way of selecting
    moves."; PLAN.md §5.266). Every move of ours a batch writes (a changed move, an extension, a gap's or a storm line's
    answer, an answer he asks for, our move in a comment line or a sentence) is **chosen over all the panel's rows**:
    Practical with the app's own rows (a positions file's `"rows": true` beside your candidates, or no `--candidates`),
    never only between moves you named. And **before any push that adds or changes moves of ours**, the screen as it
    stands runs on them, then the check:

    ```sh
    t moves-since $A moves $D --study $S --since $(cat $B/base.txt) --dir $B/since --cache ~/cache/a \
      --sf-cache ~/cache/sf --ort-node ~/ort > $W/moves-since.log 2>&1
    cat $B/since/moves-steps.log >> $B/steps.log
    $A screened $D --study $S --since $(cat $B/base.txt) --dir $B     # exit 1: what it names is not screened yet
    ```

    `moves --since` is pass 1's whole screen (Stockfish, Practical d3 over the panel's rows and the siblings' move, the
    games, the triggers, every flag on to d5 and d7) on the moves of ours the working tree adds or changes against the
    base, in every chapter, comment lines' moves included; a flag is judged as pass 1 judges one, before the push.
    `screened` names, with its line from move 1, every such move no `moves.json` under `$B` screened with Practical's
    answer, and exits 1; push only on its exit 0. A move of his since the base is screened too: reported (in the report,
    and as a question where a flag stands), not changed unless `rules.md` or his word says so.
14. **A screen is run once** (§5.266): `moves` takes a d3 position from the batch folders' kept reports
    (`notes/<sid>/batches/**/p3-screen_out.json[.gz]` with its `p3-screen.json` beside it) where everything that
    decides it is the same (the position, every Practical setting, the explorer source, the moves asked) and it is at
    most 14 days old (`audit.json`'s `screen.reuseDays`, `--reuse-days N`, `--no-reuse`); the rest runs. Keep a
    batch's d3 screen for the next ones: `$B/screen/<cid>/` with both files (`p3-screen_out.json` gzipped when large),
    or `--dir` inside `$B` as `moves --since` above. Its line in `moves-parts.txt` says how many came from which report.
15. **The lessons follow the repertoire and the deck.** A batch that changes a move of ours, a rule or a card's answer
    corrects every lesson that names it, in the same batch (`lessons/<sid>/` in the data repo; the skill `idea-lessons`
    says how): `node scripts/lessons/check.ts $D --study $S`, each corrected in place, under its id, and named in the
    report. A lesson that teaches a move the repertoire no longer plays is worse than a changed one.
    **A line shortened** also asks for: its puzzles anchored at the new end (`anchor` in `puzzles/<sid>.json`, by hand), its
    reasons taken out (`notes/<sid>/why/`, then `why.ts build` and `check`), `scripts/replies.ts`, `scripts/lessons/order.ts --write`.

**Priority in a review list** (the owner, 2026-12-08; PLAN.md §5.265). He reads high, then medium, and may wave the
low ones through ("OK all low"); every position of a list carries a level, `"priority"` on its note
(`chapter-diff.ts --review` gives an item no note names its kind's: a question high, a changed or added move or line
medium, a comment low):

- **High**, a decision that is really his: a change to a move of his he hasn't discussed (`HIS, NOT DISCUSSED`); a
  close call (`CLOSE`, within 3 points, a shallow eval deciding); a recommendation against one of the measures (Practical,
  ChessDB or Stockfish, or the system test); a draft of an idea or a rule; anything that removes his lines. A
  question is high unless you rank it: one that can wait is medium or low, given on its note (`lint --list` names a
  question with no level, PLAN.md §5.310). Every question still carries your recommendation.
- **Medium**: a changed drilled move only one measure carries, or the measures disagree on; a new line drilled; a session's
  drilled line that would end sooner or become a clickable line (of his own lines: high).
- **Low**: comments and sentences; a change Practical, ChessDB and Stockfish all agree on by a clear margin; what he
  already decided in chat (in the list for the record); a comment's line taken out by a rule he set.

When unsure between two levels, the higher. The report's line on the list names the counts by level ("26 positions: 2
high, 5 medium, 19 low"); `audit.ts status` counts what is open by level.

## Set-up (once a container)

- The data repo beside repworks (`../repworks-data`): `add_repo` with push access, clone, then
  fetch it whole: `git -C ../repworks-data fetch --depth=20000 origin main` (`clickables` needs the
  history to tell whose a comment is, and `moves`, `judge` and `cost` whose a move is: in a shallow
  checkout a move older than its history reads as of no known writer, so as his).
- `npm ci` in repworks (Stockfish 19 for the screens and comment lines; the vendored Stockfish 18
  lite for the measure and the deck check). For `scripts/ideas/cv.ts` on single positions:
  `apt-get update && apt-get install -y stockfish`, `export STOCKFISH=/usr/games/stockfish`.
- Maia for Practical: `mkdir -p ~/ort && (cd ~/ort && npm i --ignore-scripts onnxruntime-node)`, then
  `--ort-node ~/ort`.
- **The explorer**: Lichess's by default; the owner's local index (q_extension's `explorerdb serve`,
  no token, no limit) with `export REPWORKS_EXPLORER=localhost:9337` before the batch, which every
  command and every Practical run then asks ([local.md](local.md): on his PC only). `--explorer
  lichess` on one command asks Lichess's. A command prints `Explorer: …` first and names its source
  in its report; a local server that does not answer stops it, never a fall-back to Lichess. Its
  answers are cached under keys of their own; never set a local number against a Lichess one
  (PLAN.md §5.232). It records no ratings: what needs them says `not available from the local index`.
  Every look-up first says what it will do (`explorer: N position(s), C answered from the cache, A to ask
  … (about M min)`), and how many of those to ask the cache holds from a local index only: in the cloud,
  a batch that reads that index from start to end reads its kept answers with `--explorer local:<index
  id>` (no server; what it lacks is `NOT COMPLETE`), never mixed with Lichess's (PLAN.md §5.255).
- Tokens: `LICHESS_TOKEN` (also `LICHESS_TOKEN2`, `3`: each its own explorer bucket, 16 requests a
  minute). Never print one, never write one to a file.
- The caches earlier sessions left: attach the testing data repo (`REPWORKS_TESTING_DATA`), clone it
  beside repworks, `node scripts/audit/audit.ts cache-pull --store ../<testing repo>/audit-cache
  --cache ~/cache/a --sf-cache ~/cache/sf`. A missing answer is fetched as you go: slow, never wrong.

## A batch, from start to end

```sh
git -C ../repworks-data pull
A="node scripts/audit/audit.ts"; D=../repworks-data; S=<study id>
$A status $D --study $S            # first line: work, or "nothing done" and why
$A lock $D --study $S --session <this session's id> --for <batch name>
B=$D/notes/$S/batches/<batch name>; W=~/work/<batch name>; mkdir -p $B $W
git -C $D rev-parse HEAD > $B/base.txt
step() { echo "$(date -u +%FT%TZ) $*" >> $B/steps.log; }
t() { local n=$1; shift; step begin "$n"; "$@"; local s=$?; step end "$n"; return $s; }
```

- **`status`** says whether there is work (no list with an open position, the gate open, no other
  session holds the lock) and what it is.
- **The gate** (the owner, 2026-12-01: "a batch may write to a chapter I'm not editing"): a batch writes a
  chapter file 30 minutes after his device last wrote it; his edits of other chapters and his training
  (`phone: 1 event`) never hold it. Name the chapters the batch writes: `$A gate $D --study $S --chapter
  <cid>` (again for each; exit 0 open, 3 wait, its line says until when), the same `--chapter` to
  `status` and `lock` (`lock` refuses inside the 30 minutes, exit 3: wait for `gate`, then lock again).
  Without `--chapter` the gate reads every file of the study and its review lists.
  **His word opens it early** (§5.280): when he tells the coordinator he is finished ("I have exited the app"), the
  coordinator passes his exact words and their time (UTC) to the batch, which runs `$A lock $D --study $S --chapter
  <cid> --session <id> --for <batch> --his-word "<his words, verbatim>" --at <their ISO time> --steps $B/steps.log`
  (the same two flags on `gate` and `status`). Only his words relayed verbatim, never the session's own or a
  paraphrase; a word older than his last edit opens nothing (exit 3, both times named): wait. No other way round. "Nothing done": tell whoever asked its
  line, and stop. The session's id: `get_session` with no id, or `CLAUDE_CODE_REMOTE_SESSION_ID`.
  `lock` says `REFUSED` when another session holds it (younger than 6 hours): stop, and say so.
- **The idea deck has its own lock** (§5.245): a session that writes the deck (`audit.json`'s `deck.study`)
  runs `status`, `gate`, `lock` and `unlock` with `--study $S --deck` (or `--study <deck id>` alone, never the deck's id
  with `--deck`), never the audit study's lock; a batch on the study is not held by the deck's lock, nor the deck by the batch's.
  `audit.json`'s `deck.chapters` (chapter ids) reads the deck against those chapters alone, the move orders they
  only note as transposing counted by the explorer's shares, in `check --deck` and `rep`.
- **A shallow checkout**: the gate never reads the commit where the history is cut as his edit; it says
  `history is cut at …`, and waits when that commit is under 30 minutes old (`git fetch --deepen=200 origin
  main`, then ask again).
- **Log every step**: `t <name> <command>` for a command (`t screen $A screen …`); `step begin
  judging` / `step end judging` around your own reading and writing; a free line `step note: …` or
  `step fault: …` for what you notice as you go. `$A steps $B` prints where the time went, and the
  notes and faults after it with their times; the report gives it. A long command prints a progress line at least once a minute
  (done of total, answers from a cache, asked); none for several minutes means it is stuck: say so.
- **A command that stops ends**: on an error every audit command and `practical.ts` exit with their
  code (2: the local explorer, ChessDB's rate limit or a usage error; Practical 4), whatever
  Stockfish or Maia was doing.
  A process that sits idle after its last line is a fault of the tools: kill it, rerun (it resumes
  from the caches), and report it.
- **An early end is never a result** (PLAN.md §5.258): a command that ends with `exit: … ended before its
  work was done` (exit code 13, the last step it reported and what still waited), or with Node's
  "Detected unsettled top-level await", printed nothing complete: rerun it (it resumes from the
  caches) and log it as a fault with that line. An engine process that ends during a search is said
  (`engine: Stockfish (…) ended during a search (exit code N)…`) and its search asked again of a new
  one; a log with such lines goes into the report's faults.
- **One process that asks ChessDB at a time** (`practical.ts`, `moves`, `practical`, `chessdb`,
  `close-calls`, `rejudge`, `explore-run`): each keeps three lookups in flight of its own, and two
  side by side met ChessDB's rate limit (2026-11-30). A run is clean when its last lines say
  `ChessDB rate limit: 0 refusal(s)`; a refusal is asked again after a pause, never kept as an
  answer, and a run that met them is not rerun for that (PLAN.md §5.234). One that stopped on them
  (Practical 4, an audit command 2, "ChessDB kept refusing"): make sure nothing else asks ChessDB,
  wait a few minutes, run the same command (it resumes). `cache-pull` and `cache-push` say how many
  refusals kept as answers they dropped; no entry is removed from a cache by hand.
- **His answers first**, when `status` names lists to merge: [merge.md](merge.md).
- **Then the pass** `status` names: [pass-1-moves.md](pass-1-moves.md) or
  [pass-2-structure.md](pass-2-structure.md).
- **audit.json** is edited by the tools or by a script that writes LF line ends; `check` names CRLF (a
  Windows writer), `$A lf $D --study $S` writes it back as LF, nothing else changed. Its `untouched` lines are
  his work in progress: no command judges there and nothing there is written.
- **Moves screened before the push** (rule 13): `moves --since <base>`, then `screened` exits 0, whenever the batch
  adds or changes a move of ours (merge, both passes, gaps, extensions, storm lines, comment lines).
- **The push** (both passes): `$A scan $D` before **every** push (a token, an address or a personal
  computer's path stops it); `node scripts/validate-data.ts $D`; commits starting `session:`;
  `git -C $D pull --rebase` then `git -C $D push`, never force. Rejected because he pushed: pull; if
  a chapter conflicts, take his and `apply` again with the same `--base` (it merges his edits).
  Then `$A ledger $D --study $S` (and `--check`), `$A unlock $D --study $S` last.
- **ChessDB ahead**: only for a chapter that has had no review, before its pass 1 ([chessdb.md](chessdb.md), "Ahead");
  nothing is started after a batch.
- **The caches for the next session**: `$A cache-push --store ../<testing repo>/audit-cache --cache
  ~/cache/a --sf-cache ~/cache/sf` (comma lists for several folders), commit (`session: audit
  cache`) and push that repo. Rejected: `git fetch`, `git reset --hard origin/main`, `cache-push`
  again (the store is a union by key).
- **The report**: `$B/report.md`, short, and the same as your last reply. Its first line is what he
  sees as a notification: `<study>: <batch> is ready: N positions, M to look at first` (pass 2:
  `<study>: <batch> applied: <subtrees>`), or why nothing was done. Then what each pass's file asks
  for, the checks, where the time went (`$A steps $B`), and what was checked live, by tests, or
  taken from a document.

**Preparing while he reviews or edits.** When `status` says he is reviewing, or his device is
syncing (his commits minutes apart), and the coordinator asks for a batch anyway, prepare it in a
scratch clone: `$A scratch $D --study $S --to ../scratch-<batch>` (a clone at `HEAD` with no remote,
so nothing can be pushed from it; `apply` and a review list write there without a lock, `lock` and
`unlock` refuse; your commits there start `session:` too). Write nothing under `studies/` or
`review/` of the real checkout meanwhile. The batch is applied in the real checkout **when the gate of
its chapters is open** (`gate --chapter`; a wait of 20 minutes is normal): `lock --chapter`,
`git pull`, `apply --ops … --base <the scratch's base>`, the checks, push, `unlock`; then delete the
scratch folder. When it is not yours to apply, push only the batch folder under `notes/` with a
`DONE` file and its `base.txt`; the session that applies it runs `apply` with that base, then the
checks again. Two
batches prepared on one base (pass 1's ops and the answers'): one `apply` with both, `--ops
first.json --ops second.json --base <that base>` (or a comma list), never one after the other's
commit. `apply` writes only the chapters its ops name, and only their "transposes to" notes are written again; ops that
would change a note in another chapter are refused, the notes named: add that chapter to the ops as an entry with only
`"chapter"` (it changes nothing else there) when the change is meant. Where two chapters continue a note's position, its
home is one whose lines are not all paused, then the note's own chapter, then the most moves below it, then study order
(`check` reads them the same; the batch h2-apply-2026-12-16, where H1, paused whole, was taken over H2). Within one ops file the lines' order does not matter: a later line may give a move an
earlier one added the comment it came without. A note is read against this study and the other **repertoire** studies of
its side (never a reference or archived one), and one naming a line of this study that the ops take away is refused even
where another study goes on from its position (PLAN.md §5.296). After `apply`, read **`WENT NOWHERE`** (a comment's line,
a line end or a note that leads into a position the study went on from before and from nowhere now; `check --base <rev>`
names them again): settle each, or say in the report why it stands.

**Stop and say exactly what is needed** when a finding changes the shape of the plan (a rule that
can't be applied, a move of his the data questions strongly), when a check misses for a reason you
can't remove, or when the explorer or ChessDB can't be reached (numbers would be guesses).
