# Repworks: notes for Claude sessions

Read `PLAN.md` and `DECISIONS.md` before changing anything; `TESTING.md` lists what waits for
the owner's live testing. `DECISIONS.md` holds the binding
decisions, with a revision log; `PLAN.md` §4 is Phase 0 in build order. `CHESSNUT.md` is the plan
for a robotic board (the Chessnut Move), built only when the owner asks.

## How we work

- Technical calls are Claude's, and so are a feature's details: decide, build, and say what was
  decided; the owner tests and asks for changes. Ask first, with a recommendation, only where a
  wrong guess would be wasteful to undo: the shape of the plan, a data format the owner's real
  data will be written in, anything the owner gives up, cost, and naming.
- A finding that changes the shape of the plan goes to the owner before anything is built on it.
  When the plan is wrong in a detail, fix `PLAN.md`; a changed decision also goes in
  `DECISIONS.md`'s revision log, with the reason.
- Say plainly what was checked live (and on which device), what by tests, and what was taken
  from documentation.
- Work that is ready goes straight to `main`: commit and push there, not to a feature branch or a
  pull request, whatever branch the session was started on. Ready means `npm run check` and
  `npm test` pass, and so do the e2e specs the change touches (`npm run build`, then
  `npx playwright test <spec files>`; a new feature brings its own). The full `npm run e2e` is
  CI's: it runs there on every push, in about five minutes, and only a green run deploys `main`
  to GitHub Pages.
- A push isn't done until CI is green on it. After pushing, wait for the CI run on that commit
  (GitHub tools: `actions_list`, then `get_job_logs` for a failed job) and read its result before
  the closing reply or the next session. Red: fix it first, ahead of anything else, and push
  again; never start the next session, or end the turn as done, on a red `main`. If `main` was
  already red when the session began, fixing it is the first task. Run the full `npm run e2e`
  locally only to reproduce a CI failure, or for a change wide enough to touch most pages
  (shared layout, the router, the store).
- Playwright runs a failed test once more and reports one that passes then as flaky, and CI stays
  green on it: read the e2e jobs' summaries for "flaky", not only the tick. A flaky test is a race
  to fix (in the test, or in the app if the app has it), not to leave.
- Working through the plan: when a task or phase is done and pushed, start the next cloud session
  (`create_session`, claude-code-remote tools) with a prompt naming the next part of `PLAN.md`
  and anything it needs that isn't in the repo, then end with a short reply: what was built, what
  the owner can test, and the new session's link. Keep going across phase boundaries: the owner
  wants as much built as possible, then one testing session over everything. A live check only
  the owner can do goes in `TESTING.md` and doesn't stop the chain; build on the best guess.
  Stop only when nothing useful can be built without the owner, and say exactly what is needed.
  No limit on the number of chained sessions.
- Choose the model and effort of every session you start (`create_session`'s `model` and
  `effort`) for its job, and name the model: a session left to the default takes its starter's
  (owner, 2026-11-24 and 2026-11-28). A session that only runs scripts, waits on them and reports
  what they printed gets a smaller, cheaper model at low effort. An implementation task that Opus
  does at basically the same quality (a feature or a tool from a clear brief, with its tests and
  docs) starts on Opus. Fable is for where it is necessary or noticeably better: in the audit,
  a review that reads a whole chapter for judgement (like the consistency review), or when he
  asks for Fable by name. Pass 2 (the judge decides), merges, applies and measured comparisons go
  to Opus at high effort (owner, 2026-12-13: "We don't want to spend our fable limit early if Opus
  can do the same job."). His usage limit is shared by every session, and he doesn't want to
  reach it early where quality doesn't pay for it. The container's hardware is the same whatever
  the model.
- Don't use up his usage limit early by starting many sessions at once (owner, 2026-11-29: "I want
  you to be a little bit more careful before starting a bunch of sessions simultaneously - they
  often hit the session limit early", and later that day: "I simply want to avoid hitting the
  session limits early where sessions would be stopped/paused unnecessarily. This doesn't mean that
  there never can be two heavy sessions at the same time"). Six at once used up a five-hour window
  in about two hours. A session cannot see how much of his limit is left: two heavy sessions (a
  batch, an implementation task) side by side when he has said there is room, or ask him; with no
  word from him, one heavy session and at most one light one beside it (scripts run and waited on).
  A session whose turn stopped at the limit does not go on by itself after the reset: it goes on
  when someone sends it a message.
- puzzle-explorer, mistake-lab, q_extension and lichessable are read-only references.
- Qchess (qchess.net) is read live on the owner's test account, user `Testers`, whose password
  is in the environment variable `QCHESS_PASSWORD` (set in the cloud environment, never in this
  public repo). Anything may be done to that account and its studies; the test study is
  https://qchess.net/study/3411d48d-b0f1-43fb-a667-b49057243e1c, and new ones may be made.
  Headless: log in at `/login` (`#username`, `#password`, `#login-btn`), wait for
  `/api/auth/me`, then remove `[id^=tour]` and `.study-modal-overlay.active` on a study page
  before clicking.

- The review of the owner's opening repertoire (the "repertoire audit") is the skill
  `.claude/skills/repertoire-audit`, in two passes (the owner, 2026-11-29): pass 1 the moves of a
  whole chapter (scripts flag, a session judges only the flagged moves, he reviews moves and
  questions), pass 2 the structure of a few subtrees (the judge decides, but a limit
  on rarity or width only informs, §5.316; a line made longer for a good reason is applied without his review, one made
  shorter goes to his list first, §5.325; what is unclear stays drilled). One batch a session. The repertoire's own rules and state are
  in the data repo, `notes/<study id>/` (`rules.md`, `corrections.md`, `audit.json`, `ledger.md`):
  read them first. One session writes to a study at a time (the lock), and none while the owner has
  an open position in a list: `audit.ts status` says whether there is work and which pass is next.
  The audit has a coordinator, the session the owner talks to: it starts the audit's sessions, checks
  what they report, and keeps his decisions with their dates, the sessions and what is next in
  `notes/<study id>/coordination.md`. A session never creates, changes or fires a scheduled task
  (the dispatcher is not in use). PLAN.md §5.219 to §5.246.

- Idea links (PLAN.md §5.276, the skill `.claude/skills/idea-links`): the checklist's "Idea cards" under a line
  finds an enrolled idea card by its own position on the line's lines (past a "transposes to" note too, §5.303); a card whose position is on none is
  found only when a session linked it, in the data repo's `idea-links/<repertoire study id>.json`.
  `node scripts/ideas/links.ts scan|add|check <data repo> --study <id>` (`--help` is the file's head): `scan` lists
  the unplaced cards with what to judge them by, `add` checks and writes the links, `check` names stale ones.

- Lessons (PLAN.md §5.304, the skill `.claude/skills/mistake-lessons`): step-by-step lessons a session makes from the
  owner's training misses, `lessons/<study id>/<lesson id>.json` in the data repo (written only by a session, read by the
  app at `#/lesson/<sid>/<id>`, on the study page, under the checklist lines holding an anchor and on the home until opened).
  Before a push: `node scripts/lessons/check.ts <data repo> [--study <id>] [--lesson <id>] [--maia]` (every step played, every
  SAN and square checked, each "your move" graded by Stockfish 19 at fixed nodes; `--help` is the file's head), then
  validate-data and `audit.ts scan`. A wrong move of ours is shown only as a mistake line (`"mistake": true`, a red banner in the app) and only
  when he played it twice or more (§5.306); the check refuses the rest.

- A lesson's rule against the study (PLAN.md §5.324): where it can be said in the form at the head of `scripts/lessons/rule-check.ts`, write it to
  `notes/<study id>/lesson-rules/<lesson id>.txt` in the data repo; `check.ts` then names every position where the study plays something else
  (WIDER THAN THE MOVES, an error: narrow the summary or name the exception).

- Idea lessons (PLAN.md §5.311, the skill `.claude/skills/idea-lessons`): a lesson that names idea cards (`"cards":
  ["<deck study id>/<chapter id>", …]`, the file `lessons/<repertoire study id>/idea-<the idea's number>-<words>.json`)
  teaches a deck's idea step by step; the cards stay as its spaced review. The app offers it before a new card is asked,
  shows its summary on the card's back (the card's own text folded), and hands over to its cards at its end; it has no
  ladder. `node scripts/lessons/check.ts <data repo> --cover <deck study id>` lists each card's lessons and the cards with
  none; the check reads an idea lesson's cards (each a "your move" step with the card's answer) and its mistake lines by
  what tempts (a card's side line, a move he played twice, or Maia 15%+ with `--maia`). A deck's overview chapter
  (`IdeaKind "overview"`) opens as the list of its rules' lessons, its text folded (§5.315). When a card's answer or a
  repertoire move changes, check the lessons naming it again and correct them under their ids.

- Reasons for wrong moves (PLAN.md §5.322): what training says after a miss is `why/<study id>/<chapter id>.json` in the data repo, written only by
  `node scripts/why/why.ts build <data repo> --study <id> [--sf-cache DIR]` from the sentences and claims in `notes/<study id>/why/*.txt` (the format is
  the head of `scripts/why/claims.ts`) and `numbers.json` there (`why.ts measure`). `why.ts check` writes nothing and names what is false now: run it
  after a change of the repertoire, and correct the sentences. Every claim is tested, and a second reader who did not write them reads each batch.
  Notes on his saved mistakes: `scripts/why/saved.ts check|write` from `notes/<sid>/why/saved/*.txt` (never over a note of his).

- A testing data repo, only for Claude sessions' live checks, is named in the environment
  variable `REPWORKS_TESTING_DATA` (owner/repo) with a fine-grained token in
  `REPWORKS_TESTING_PAT` (never in this repo). The Claude GitHub App has access to it (since
  2026-10-06), so `add_repo` attaches it and git can clone it. The site itself can't use it from
  a cloud container: the container's proxy drops the credentials of a web page's cross-site
  requests to `api.github.com` (those with `sec-fetch-site: cross-site`), so the app in headless
  Chromium gets 404 for a private repo whatever token it holds. Live checks of the app against
  GitHub stay with the owner's devices.

## Commands

```sh
npm test         # node --test over test/unit and test/sim, then test/perf alone (no build)
npm run check    # tsc for each project (app, core alone, service worker, tests) + boundary check
npm run e2e      # vite build, then Playwright (desktop and emulated phone)
```

In a cloud container whose preinstalled Chromium doesn't match the Playwright version, point the
tests at it: `REPWORKS_CHROMIUM=/opt/pw-browsers/chromium npm run e2e`.

The analyzer's games into a data repo checkout (PLAN.md §5.163): `node scripts/games-to-data.mjs
<analyzed_games.json> <data-repo checkout> [--dry-run] [--commit]`.

Whether FSRS fitted to the progress log would beat the default weights (PLAN.md §5.183), a report
that writes nothing: `node scripts/fsrs-fit.ts ../repworks-data --offset-minutes 60` (`--kinds r,m`
adds the game cards; `--json`).

How a game's result follows its rating gap on Lichess, against Elo's curve (PLAN.md §5.126, the slopes
`LICHESS_SLOPES` in `src/core/explorer/equal.ts`), a report that writes nothing: `node
scripts/elo-curve.ts <dump.pgn.zst>` (the dump's first 400 MB, `curl -r 0-400000000`, is 1.2 million
games, a minute; `--json`).

Whether a Maia model predicts human moves better, measured on a Lichess dump part (PLAN.md §5.190;
about 40 minutes for every condition on 4 threads; `--list`, `--conditions`, `--memo-stats`):
`node scripts/maia-eval.ts <dump.pgn.zst> --sample sample.json --out scores.json` (the dump is
`lichess_db_standard_rated_YYYY-MM.pgn.zst` or its first 250 MB from `curl -r 0-250000000`);
blitz as `--speeds blitz`.

How strong the practice opponents (Easy, Medium, Hard) are on Lichess's scale (PLAN.md §5.202), a
report that writes nothing; each step resumes from its file:
`node scripts/opponent-strength.ts openings <dump.pgn.zst> --out openings.json`, then `match --nets
<dir of maia-1100/1500/1900.onnx> --openings openings.json --out games.json` (about 50 minutes on 4
cores), `mistakes <dump.pgn.zst> --sample sample.json --out mistakes.json`, and `report --games
games.json --mistakes mistakes.json`. The Maia-1 networks are converted with `scripts/lc0-onnx.mjs`.
Which opponent plays most like a 2000 over whole games (§5.204): `humans <dump.pgn.zst> --out
humans.json` (2000-vs-2000 games from ply 12), self-play from their starts as a `match --openings
humans.json --pairs medium:medium,dala-2000:dala-2000 --out selfplay.json`, `score --openings
humans.json --games selfplay.json --out scored.json`, `predict --openings humans.json --nets <dir>
--net-ids dala-2000 --out predict.json`, and `report --scored scored.json --predict predict.json`.
A level's own settings with the check of §5.205: `--players m=2000@0.75+guard` (the presets carry it as the app does). dala-2000 is converted with its soft policy head (`node scripts/lc0-onnx.mjs <net.pb.gz> <lc0>
dala-2000.onnx soft`). dala's transformer (174M parameters) and the 23M Maia want `--ort-node <folder>`:
onnxruntime-node installed there with `npm i --ignore-scripts onnxruntime-node` (not a dependency of this repo).

The database past a line's end, where practice's opponent plays the explorer's games (PLAN.md
§5.206), a report that writes nothing; each step resumes from its file: `node scripts/db-handover.ts
walks --out walks.json --walks 40` (the explorer at the app's 16 requests a minute, a Lichess token in
`LICHESS_TOKEN`; about 75 minutes), `thin --walks walks.json` (the thin positions' older games and
named players; about 40 minutes), `score --walks walks.json` (`STOCKFISH=<native binary>` for speed:
`apt-get install stockfish` gives /usr/games/stockfish), and `report --walks walks.json`.

The explorer panel's Practical value and prepared score for chosen candidates (PLAN.md §5.211), a
report that writes nothing to the repo; the app's own search, filter, options and limiter, a Lichess
token in `LICHESS_TOKEN`, and a cache on disk outside the repo that later runs reuse:
`node scripts/practical.ts --moves "1.Nc3 c5 2.d4" --candidates "cxd4,e6" --cache
~/.cache/repworks-practical --out practical.json --depth 5` (`--positions positions.json` for many,
`[{ "moves": "...", "candidates": ["..."] }]`, no candidates for the app's own rows; `--depth 7`;
`--maia --ort-node <folder>` for Maia as the app's Practical has it once Maia is on; `--pick-last` makes my last move in a line a practical pick too, a measurement; `--compare-reach-min 3` compares my moves on lines reached 3% of the time or more (the app's 10 by default); `--replies` lists each row's replies with my move after each and how it was chosen (a practical pick or ChessDB's best); `--report
practical.json` prints the table again; the owner's settings as flags, listed in the script; `--explorer localhost:9337`
or `REPWORKS_EXPLORER` asks the owner's local index in place of Lichess's explorer, no token, exit 4 when it does not
answer, §5.232).

How well Maia 3's score (Ms) and its move likelihood (Ml) follow people on Lichess: against the explorer's
results and move shares for a rating bucket and against the games of a dump part (PLAN.md §5.213), a report
that writes nothing to the repo; each step reads the file the one before wrote, a Lichess token in
`LICHESS_TOKEN`: `node scripts/maia-score.ts sample <dump.pgn.zst> --out sample.json`, then `maia`, `explorer
--bucket 1400`, `report` (the win chance); `move-rows`, `after-moves`, `moves-report` (Ms between moves); `policy`,
`policy-report`, `popularity` (the likelihoods). Ask Maia at equal ratings (`maia --before 0 --mid`) to compare
with a bucket's results: Ms carries the rating gap.

Which number predicts what people score from a position without games, sharp positions and quiet ones apart (PLAN.md §5.294), a
report that writes nothing to the repo: Ms, Ms settled where Stockfish's line comes to rest, Stockfish by Lichess's curve, Ms
after sampled Maia play and their blends, on a Lichess dump part, each step reading the one before's file: `node
scripts/score-compare.ts sample <dump.pgn.zst> --out sample.json`, then `engine` (`--cache DIR`), `maia`, `rollout --engine
engine.json --limit 900` (about 2 s a position), `report --sample … --engine … --maia … [--rollout …]`; and which of two moves
a position's games score better, the question a preparation asks (§5.294's second harness, the explorer's results of each
move as the truth, a Lichess token in `LICHESS_TOKEN`): `node scripts/score-rank.ts explorer --data ../repworks-data --out
explorer.json --n 1500 --delay 2600` (the repertoire studies' positions, shallow first), `candidates` (Stockfish and Maia
on the position after each move; 6 minutes for 200 positions), `rollout` (sampled Maia play, 2 s a candidate) and `report`.

Puzzles mined from simulated games (PLAN.md §5.298), writing nothing to a study, each step resuming from its file: `node
scripts/audit/puzzlerun.ts tree|starts|extract|branch|fit|rate|export` (`--help` is the file's head; the logic `puzzles.ts`):
Lichess's puzzler rules on each game of a `simrun.ts run` file at fixed nodes (`STOCKFISH=<native binary>`), `branch` the
opponent's likely mistakes tried beside each game's moves (far more puzzles than the games alone), Maia 3's chance of the
solution as a rating fitted on Lichess puzzles, themes, the anchor in the chapter; games for it from `simrun.ts run --roots
<starts.json> --their-elo N --no-games --no-judge`. Into the app (§5.299): `node scripts/audit/puzzlerun.ts app-export --from
<batch>/puzzles.json --study <id> --chapter <id> --out ../repworks-data` writes `puzzles/<study id>.json` whole (both colours,
an anchor no longer in the chapter dropped and named; `--merge` adds a batch to the file there, §5.302), then `validate-data.ts`
and `audit.ts scan` before the push. Hard puzzles (§5.302): `refit` (the rating's second form on `fit --rows/--ratings`
samples, its precision in a band checked on held-out Lichess puzzles), `branch --prescan-nodes 10000 --hard-gate 0.6` (a
cheap first scan of each mistake tried, and a candidate whose first move Maia finds refused unsolved), `export --keep
1900-2300`, `verify` (a sample searched again at 5M nodes).

What changed between two versions of a study's chapters (PLAN.md §5.214), a change list that writes
nothing: every line in full, and a link at each item that opens the app at that move when the new
side is a study in a data repo. Each side is a PGN file, a data repo checkout, or `<checkout>@<rev>`:
`node scripts/chapter-diff.ts ../repworks-data@<my last commit> ../repworks-data --study "1. Nc3 +
Jobava" --chapter "Jobava simplified"` (what the owner changed in the app since); `delivered.pgn
../repworks-data --study …` (a file against the study); `--old-study` (a review copy against the
study it came from), `--mark TEXT` (comments holding TEXT, as open questions), `--json`,
`--max-lines 0`, `--wraps`. The same changes as a list the owner answers on the study page (PLAN.md
§5.216, its Review panel): add `--review batch-4 --title "Jobava batch 4" [--notes notes.json]`
(`[{ "moves": "1. Nc3 d5 2. d4", "text": "…" }]`: your words on a changed move, or a question at any
move), which writes `review/<study id>/batch-4.json` into the checkout to commit with the study
(`node scripts/validate-data.ts ../repworks-data` first). The app shows the items at one move as one
position, answered once (PLAN.md §5.218), and a position whose items are in two lists under the
newer list: split a batch into lists by position, not by item, and make the list that should hold
a shared position last. Each position opens with a summary of what changed there as the chapter
stands, the rest folded under "Details" (PLAN.md §5.222): the app computes it, and a note's
`"summary": "…"` (one sentence, what changed and why, every move with its number) is shown in its
place; a note on a changed move may hold a summary alone (`"text": ""`). `--line "<moves>"` keeps
the items at or below a line (one subtree); given several times, those at or below any of them (a
few branches, §5.227). Over many commits of one checkout, his and sessions'
interleaved, `--net` (PLAN.md §5.224; `<checkout>@<rev> <checkout>`) leaves out his own edits (the
last commit that changed an item's thing was not a session's) and what he answered OK in any list
that is or was in the repo, while what he accepted still holds of the chapter now, and prints what it left out after the list (`left`
in `--json`); run it without `--review` first to read it. His answers, after his
device synced and you pulled, by position:
`node scripts/review-answers.ts ../repworks-data --study "1. Nc3 + Jobava"` (`--list batch-4`,
`--json`).

Lines added to a study's checklist by hand from a cloud session, as the device `cloud` (PLAN.md §5.278): `node
scripts/checklist-pick.ts ../repworks-data --study <id> --add "1. Nc3 d5 2. d4" [--add …] [--file F] [--dry-run]`
(`--list` the picks a study has now, `--list --notes` each with the lines it reaches by a note and the overlaps, §5.303,
`--remove` takes lines out, `--leave-out "Bxf4,…"` the opponent's moves a line leaves out below its end, §5.285); commit
and push the progress file by hand.

The storm's "Gather positions" from a cloud session, as a device named `cloud` (PLAN.md §5.155),
with the data repo checked out on `main`:
`node scripts/storm-gather.ts ../repworks-data --minutes 60 --score-minutes 40 --push`; only
Stockfish over the cloud's positions not yet scored: `--score-only --score-minutes 100 --push`;
every device's positions scored, not only the cloud's: `--all-devices`; one study or chapter,
walked and scored: `--study "Scandi Gambit" --chapter "Accepted - Main lines"`.

The repertoire audit's tools (PLAN.md §5.219 to §5.246, §5.250, §5.255, §5.258, §5.259, §5.261, §5.262, §5.263, §5.269, §5.289 and §5.309; the skill says when each is used and how):
`node scripts/audit/audit.ts <command> ../repworks-data --study <id>`, `--help` for every command and
flag. Pass 1: `moves --chapter C --cache <dir> --dir <work dir>` (one table of every flagged move of
ours with Practical, ChessDB, the system test and a reading each, §5.231). Pass 2: `inventory`,
`difficulty --inventory I.json --cache <dir>` (the walk past the study's moves, §5.230), `judge`
(`--check` on a batch's result; `UNCLEAR, SO DRILLED` with the reason, §5.231), `clickables` (the
owner's three rules for clickable lines, §5.223). Both: `status`, `gate`, `lock`/`unlock`, `apply --ops
ops.json[,more.json] --base <rev>`, `check [--deck]`, `lint` (`--notes`, `--list`, `--since`; `too long` above 2
sentences and 180 characters for a summary, 5 and 600 for an item), `lines --sf`, `ledger`, `tally`,
`scan` (before every push to the data repo), `steps <batch folder>` (where the time went, from its
`steps.log`). Also `screen`, `practical`, `chessdb`, `rejudge`, `put-chapter`, `close-calls`,
`add-chapters`, `rep`, and cdbexplore's `explore-start`/`explore-run`/`explore-pgn`/`explore-report`
(q_extension beside repworks at a396b4d of `claude/gifted-cori-2whjds`, read-only). `--cache` is a
`scripts/practical.ts` cache folder; the answers are kept between sessions in the testing data
repo's `audit-cache/` (`cache-pull --store <folder> --cache <dir> --sf-cache <dir>` at the start,
`cache-push` with the same flags and a push of that repo at the end, §5.227). Stockfish runs at a
fixed node count on one thread (Stockfish 19 for the screens and comment lines, the vendored
Stockfish 18 lite for the measure and the deck check), so a number is the same on every run.
The explorer (PLAN.md §5.232): Lichess's, or the owner's local index of Lichess games (q_extension's
`explorerdb serve`, on his PC) with `--explorer localhost:9337`, `REPWORKS_EXPLORER` or audit.json's
`"explorer"`, for every audit command and `scripts/practical.ts`: no token, no limiter; a server that
does not answer stops the command, never Lichess in its place; its answers cached under keys of their
own; no ratings there (`not available from the local index`). `moves` also flags by the close-call
triggers (`RATE`, `CRITICAL`, `TWO`) and shows each candidate's prepared score, prior and games beside
Practical (the readings stay on Practical; the mean of the two, shown from §5.232, went in §5.237). The batch
on his PC: the skill's `local.md`. Since §5.233: the local server's requests go through a gate
(`scripts/local-gate.ts`: at most 4 open, 30 s from sending, tried again after 2, 5 and 15 s, kept for
the run; a stop names the request, its wait and how many were open); every audit command and
`practical.ts` exit with their code on an error, whatever engines run; `moves` keeps the ChessDB cache
but where an exploration covers a position (asked before its last explored position), asks what is
missing (`--chessdb-offline` asks none), prints a progress line a minute and a table of its parts
(wall time, from cache, asked) into `moves-parts.txt`, its steps into `moves-steps.log` for the batch's
`steps.log`; a changed move is one position in a review list (`went`); `apply --ops a.json,b.json` for
two batches prepared on one base; `lint`'s one rule for a summary's and a text's moves. Since §5.234: ChessDB's
rate-limit refusal (HTTP 429 or `{"status":"rate limit exceeded"}`) is never cached or read as an answer: asked again
after a growing pause, at most 5 times more, then the command stops (`practical.ts` exit 4, an audit command 2); every
run ends with `ChessDB rate limit: N refusal(s)` (0 in a clean run); refusals already in a cache folder are skipped,
and `cache-pull`/`cache-push` drop them and say how many. One process that asks ChessDB at a time: each keeps its own
three lookups in flight, and two side by side meet the limit. Two can share it with `REPWORKS_CHESSDB_IN_FLIGHT` (1 to 3) set lower in one, cdbexplore's
`--concurrency 2 --rate 300` in the other (§5.253). Since §5.236: answers are kept by position (another move
order into a line is no longer `unknown`); `inventory` without `--line` is the whole chapter's, which `difficulty --line
--inventory` and `judge` cut to their line; a position past the local index's plies is `PAST THE INDEX` (exit 0, named
with the most it can be reached: under 1 in 26,667 it decides nothing, above it `HANGS ON IT` and `judge` exits 1);
`check --deck` runs with those moves carrying no share; `cost --line "<moves to and with a move>" [--json]` (what
changing a move costs: the lines below it, its positions of ours once, those another order or a note still reaches
left out, his own among them); `moves` reads whose a move is from his original file's moves and comment lines, else the
commit that brought it (unknown reads as his), and marks `MODEL ONLY` where both priors are 0.9 or more; `lines --sf`
puts no `FLAG` on a move marked `?!`/`?`/`??`, and `--line` without `--chapter` reads every chapter that has it;
`scratch --to DIR` makes a clone with no remote where `apply` needs no lock and `lock` refuses. Since §5.238: the width rule in
`judge` (under 5% at its position never drilled for difficulty alone, 5% to under 10% only from 1 in 5,000, top down; his own
lines and `audit.json`'s `width.keep` kept; the numbers in `audit.json`'s `width`, `--width N,M,K` for one run; `judge --check`
by the same rule, its cuts listed apart); `judge --out` keeps the Practical files it read and `judge --check --from <that file>`
reads them (exit 1 when missing or not given). Also (§5.238, part 2): list flags (`--practical`, `--ops`, `--stands`, …) may be
given several times; `difficulty --inventory` stops below a reply the width rule makes a clickable line; `judge` says `PRACTICAL
NOT ASKED` and `TWO NEAR MISSES`; `lint --since --stands "<a comment's line>"` keeps a `CRITICAL` the batch names (exit 0);
`steps` prints the log's `note:`/`fault:` lines; `scratch` clones with `core.autocrlf=false`. Since §5.239: the width rule's floor (`audit.json`'s
`width.floor`, not set until he decides; `judge --width N,M,K,F`): a reply reached 1 in F or more is never narrow,
`THE FLOOR` where used; `difficulty` follows a "transposes to" note to where its position continues and measures on there
(`PAST A NOTE`; one it cannot follow `ENDS IN A NOTE`, neither cut nor counted), and the walk plays our move into a position
the study drills by another order (`in the study by another order: …`, a note, never a copy); unclear is tested on each of
our next three moves, and a reply in a comment is reached as it will be once drilled; `judge`, `cost` and the walk read
whose a move is as `moves` does; `A SENTENCE` for a narrow easy reply; `inventory`/`difficulty` files carry a stamp
(`STALE` in `judge`); `lint --stands` takes the critical line too and names one that matched nothing; `lines --sf` says
`WON`, no flag, of a winning move; `round --line L --dir W --from W/judge.json --cache DIR` runs a round (inventory,
walk, `judge --check`) in one command. Since §5.240 (the owner, 2026-12-01): the hard bar is 1 in 5,000 (`audit.json`'s
`bars.hard`, `--hard-bar N` for one run, named in `judge`'s head; the walk goes to 1 in 6,667 and a walk file made at 1 in
20,000 is read as a superset); unclear with an easy answer is a clickable line (`clickable: unclear, easy answer`), but
Practical 5+ above every other move stays drilled; `UNDER THE HARD BAR`; `judge --check` lists both kinds apart; a move
under its own class's bar makes no reply unclear. Since §5.241 (the owner, 2026-12-01): the mid and hard bars are strict (no unclear
zone under them, `TWO NEAR MISSES` gone; the walk and the bound past the index at 1 in 5,000, an older walk read as a
superset); a drilled single-move branch of his, as he made it (his original file, else `judge`/`round` `--base <rev>`), is judged as a session's (`HIS SINGLE-MOVE BRANCH`, counted by `judge
--check`; what he named kept), his deeper lines kept and listed apart (`HIS DEEPER LINE`); `moves` reads his own moves as
any built move (a move he decided stays `ASK`; `HIS LINE BELOW` makes a `CHANGE?` an `ASK` with `cost`'s numbers).
Since §5.242: `judge` is top down (his rule of 2026-11-30): a reply the guide alone drills under a clickable line `RIDES IN`
it (listed apart by `--check`, cut with it), one the measure drills, his line and a reply `KEPT FOR A NOTE` keep the line up
to them drilled (`CARRIES`); "the two readings differ" is no cause of unclear. Kept, not cut: a reply ending in a note or that
a note leads into, `THE END OF HIS DEEPER LINE`; his depth from his file or his own commits; `apply` refuses to remove a
position a note leads to (`--drop-notes`), `check` names a note with moves below it; `lint --stands` reads the marked
`PROOF LINE` beside a kept critical one as none; the likely replies from 1 in 20,000 (`audit.json`'s `likely.oneIn`);
`OUR MOVE FROM THE WALK`; paths relative; `status` counts an exploration of a line above; an orderly end (untested on Windows).
Since §5.243: `ends --chapter C [--line L] --cache DIR [--prepared [--dir W]]` (his rule: a line does not end where White
scores badly): every drilled line's end with our score in the games, `BAD` under `audit.json`'s `ends.bad` (50) on
`ends.minGames` (100) games, the path's `HOLDS`/`FALLS`, `--prepared`'s `THE PLAYERS`/`THE POSITION` (`ends.prepared`, 52), a
`SUMMARY` at 48 to 54; `siblings --chapter C [--line L] [--cache DIR] [--sf] [--ask --dir W]` (his rule: the same move in
similar positions), a report: siblings grouped by our answer (`TRANSPOSES`, `SAME MOVE POSSIBLE`, `BETTER BY N`, `NOT
PLAYABLE`, `NOT MEASURED`, the comment's reason) and twins (our pieces alike, Black's 2 pieces and 1 pawn apart, more in
common), Practical read from the kept reports (the study's batch folders, `--practical`), asked only with `--ask`;
`audit.json`'s `untouched` (his work in progress: listed apart by `ends` and `siblings`, kept as it stands by `judge`, not
counted by `--check`, not flagged by `moves`); every line printed with its paths relative, `../`, or `~`; `judge` on a line
the chapter lacks one sentence, exit 2; a note of another chapter keeps its position going; an extension ending a
single-move branch kept where the cut would leave three; `lint --since` reads only what the batch wrote; `ORDER` by reply; a
likely reply beside drilled ones named as at a line end; `check` names CRLF in audit.json, `lf` writes LF; `reachStamp`
(the ways into a line, `STALE (the ways in)`). Since §5.244: the gate by chapter (his word of 2026-12-01: "a batch may
write to a chapter I'm not editing"): `gate [--chapter C …]` (exit 0 open, 3 wait, until when), `status --chapter` and
`lock --chapter` (refused inside the 30 minutes, exit 3) read his last device commit that touched the chapters' files
(none named: any file under `studies/<sid>/` or `review/<sid>/`; a training event never); `siblings` reads a reason in the
comment before the reply too, a rule named and Practical's "N against M", lists a capture met by the recapture apart,
reads `--line` into a comment line and pairs twins with a comment line's move apart, and `--sf` asks only `TRANSPOSES`,
`SAME MOVE POSSIBLE` and `BETTER BY`, counted first, a line a minute; a move in the working tree only is the session's;
an inventory keeps its stamps by line (a whole chapter's stays good for a subtree another apply left alone); any reply the
judge makes a line under 5% and easy reads `A SENTENCE`; `ends --prepared --dir` says when it asks nothing; `lint
--since` reads his edits since the base as his and `ORDER` ranges over the lines after his text only; `steps` reads
`fault (mine):`. The floor is his (1 in 2,500, `audit.json`); at a line end under 50% the clickable lines after our last
move become drilled, some extended, each in `width.keep`. Since §5.245: Practical values a likely reply ChessDB lists no eval for
from the position it leads to, and a row resting on replies ChessDB alone listed is never complete and reads `UNVALUED N%` (not
read by the audit from a quarter); `siblings` reads a sentence naming the reply and our answer with a word of cause as a
reason; `status`, `gate`, `lock` and `unlock --deck` take the idea deck's own study and lock; the gate never reads a
shallow checkout's cut as his edit; `scratch` ignores the batch's own folder; a reply drilled as unclear reads `drill:
unclear` in its column; `judge --check` says `PRACTICAL NOT ASKED` on a likely reply shown with the walk's move. Since §5.246 (the owner,
2026-12-03): an idea deck's rules of thumb are rule cards (`IdeaKind "rule"`, `IdeaRule`, `IdeaRuleNo`; the other cards
name their rule by `IdeaRuleNo`; lines from move 1 in a deck's explanation), its size by coverage (a card for every
relevant decision: 2% reach, or 0.5% where Maia misses), so `audit.json`'s `deck.cards` and `deck.rare` are optional
overrides (`deck.floor: "none"`, his word of 2026-12-19: no card warned for a rare position, `cv.ts check --no-floor`); `check --deck` reads both formats, an older deck's coverage only counted. `audit.json`'s `deck.chapters` (chapter ids) reads the deck against those chapters alone, the move orders they only note as transposing counted by the explorer's shares, in `check --deck` and `rep`. Since §5.250: `misses [--chapter C] [--since YYYY-MM-DD] [--all]` (his misses in repertoire training, from every device's `progress/`: missed/reviews, lapses, what he played instead, where the idea deck has the position; the storm not read), for a deck's cards. Since §5.255: his alternatives (a line whose first move's comment starts `[ALTERNATIVE]`) are not drilled: `inventory`, `difficulty`, `judge`, `ends`, `siblings` and `moves` read the study without them and name them in their head (`ALTERNATIVES`), the one a `--line` lies in read as drilled; every explorer look-up first says how many positions come from the cache, how many it asks and for how long, and how many to ask the cache holds from a local index only (`--explorer local:<id>` reads those kept answers, never mixed with Lichess's), its progress line counting both; `moves` runs one position met by two move orders once, reads an `UNVALUED` candidate as `UNVALUED` with what Practical said, drops ChessDB's stale answers before its cache is read, and names what each ChessDB count counts; `siblings` names the sides by the repertoire's colour; `cost` no longer notes a missing original file. Since §5.256: `moves` screens in two parts, Stockfish then Practical at d3 at every position with a move of ours (the panel's rows and our move; `PRACTICAL` where another is 3+ points above ours, `audit.json`'s `screen.practicalGap`, on to d5 and d7; a row not complete or `UNVALUED` named under the table, not flagged; its own row in `moves-parts.txt`; `--no-practical-screen`, `--practical-screen-depth 1|3|5`), a Practical report at its depth limit resumes, every command's ending on Windows is watched from outside and ended 15 s after its work with the step it reached said (`REPWORKS_EXIT_WATCHDOG_MS`; since §5.257 the watchdog is detached and reads its process gone when a pipe from it ends, and `audit.ts` watches the practical.ts and `round` steps it runs itself, `runOwn` in `scripts/exit.ts`), and `judge --check` reads a sentence naming a likely reply and our answer ("7... Bxc3+ is met by 8. bxc3") as shown. Since §5.258: the engine pool holds Node's loop while any search waits or runs (`searchesHeld()`), and an engine process that ends during a search is said (`engine: Stockfish (…) ended during a search (exit code N)…`, its stderr's last words), dropped, and its search asked again of a new one, at most twice, then the command stops in words; `audit.ts` and `practical.ts` say an early end (`exit: … ended before its work was done`, the last step reported and what still waited, exit 13, never 0), the PC's "unsettled top-level await" of `lint`; `storms --chapter C [--line L] [--all] [--json] [--sf [--sf-cache DIR]]` (his rule of 2026-12-06 and his words on it: a pawn storm that reached our pawns shows which way to take or how to blockade): each drilled end where an opponent's pawn is in contact on our castled wing (against our pawn on the a- to c- or f- to h-files, or hitting a piece of ours in front of the king; rammed pawns a blockade), each comment line from it `SETTLED` (no contact left at its end) or `STILL IN CONTACT`, `EXPLAINED` (a sentence with a word of taking or blockading and a square on our wing), and `CONTACT SETTLED`, `EXPLAINED` or `OPEN`; `COMING` (a pawn one move away) a note; no engine unless `--sf`; `apply --ops a.json@REV,b.json@REV2` (a base per file: refused with the commits named where a file's chapters changed since its base, else all applied on HEAD in order; the old form as before); `chapter-diff --chapter` may be given several times; his moves are not absolute unless discussed (his word of 2026-12-06: corrections.md, audit.json's exceptions or width.keep, a review list he answered): `judge` judges an undiscussed reply of his as a session's, deeper line or not, and lists every change to one apart (`HIS, NOT DISCUSSED`, for his review list), `moves` reads a move discussed by a review answer or width.keep as his decision and counts only discussed moves in `HIS LINE BELOW`; `audit.json`'s `his.absolute: true` keeps the reading of §5.241/§5.242. Since §5.259: `moves` shows under `results dN` each candidate's own score in the games, its games and its players' average rating (`games:`, the last column of moves.md; no rating from a local index), marks `GAMES DISAGREE` on a `CHANGE?`, `ASK` or `CLOSE` row where the games prefer the other move than Practical (1+ point on 100+ games each, 2+ standard errors; `audit.json`'s `screen.gamesDisagree`, `--games-disagree P,G,Z`) with a clause in the reading, no flag or verdict changed, and asks the siblings' move (siblings.ts) beside ours at d3 and at every flag there, `SIBLING` where it is 1+ point above ours at d3 (`screen.siblingGap`, `--sibling-gap N`). Since §5.261: `pools [--chapter C …] [--max N] [--cache DIR] [--json]` (his word of 2026-12-07: "So that I don't have to drill every route to get to the same position"), writing nothing: the route pools of §5.260 by the app's own index and `findPools` over every repertoire study of the side (named in its head), `--max` from `settings.json`'s `train.routePoolMoves`, else 2; a `SUMMARY` line first; each pool's routes; the lines that end at a drilled position but do not pool (`OVER THE MAX`, `SHARED MOVE`, `PAUSED`, `NOTHING OF ITS OWN`: each own move another line's card, no pool needed); the copies (`continuedTwice`'s groups, where they meet), each order as it would be once cut at the meeting (`POOLS at N`, `NOTHING OF ITS OWN`, `DOES NOT POOL`, `LOSES N`) and the home proposed with its rule (his or the quickstarter's moves below, the others all pooling, the explorer's cache never asked, the fewest moves lost, the first); `check`'s "routes over the max" against `targets.routesOverMax` (absent: no target). Since §5.262: `pools` shows each pool's ways, the drilled way first (route 1), each with its share of the walks: by the games from `--cache`'s explorer answers (never asked), else equal turns with the reason; the `SUMMARY` counts drilled ways. Since §5.263: a `(chapter …)` group is a chapter reference, never a line, whatever the name holds (`chapterRef`/`chapterRefs` in `src/core/repertoire/lines.ts`), so a note may name any chapter. Since §5.265: a review list's positions are high, medium or low (an item's `"priority"`; `first: true` reads as high, neither as medium; a note's `"priority"` in `chapter-diff --review`, else its kind's), grouped so in the panel with "OK all low" beside "OK all open", and `status` counts what is open by level. Since §5.266 (his word of 2026-12-08, "the same thorough way of selecting moves"): `moves --since <rev> --dir DIR` (no `--chapter`) screens the moves of ours the working tree adds or changes, trees and comment lines, in every chapter, and `screened --since <rev> --dir <batch folder>` names each no `moves.json` there covers (exit 1) before a push; `moves` takes a d3 position from the batch folders' kept `p3-screen_out.json[.gz]` only where everything that decides it is the same and it is at most `screen.reuseDays` (14) old (`--reuse-days`, `--no-reuse`; `practical.ts --reuse`), and an exploration that changed nothing, or whose chapter is in another study of the data repo, no longer drops ChessDB's whole cache. Since §5.269 (the batch e4-qf3-2026-12-09): `moves --since` and `screened` take in his alternatives' added or changed moves too, each alternative read as drilled for its own line (`moves --since` runs it from the position before its first move, in `DIR/<chapter id>/alternative-N/`, no `TWO` at that first move; `screened` accepts a `moves --line` report inside one, which covers the moves below its first move), each head naming which alternatives' moves it took in; `check`'s "one move a position" leaves his alternatives out of the count, lists each (its position and move) under "his alternatives", and reads `targets.twoMoves` (absent: 0). Since §5.280: `gate`, `status` and `lock --his-word "<his words>" [--at <ISO time>] [--steps <steps.log>]` open the gate before the 30 minutes when his word, relayed verbatim by the coordinator, is after his last edit of the files (else exit 3); `lock`'s commit and the steps.log carry it; no `--force`. Since §5.284 (his word of 2026-12-13): a second move of ours at one node is an alternative (§5.283), every branch drilled and judged by the same rules: `check`'s "one move a position" lists each choice under "alternatives" and counts against `targets.twoMoves` only two moves at a position that no one choice holds (`scripts/audit/studychoices.ts`, on `choices.ts`); `moves` puts no `TWO` on a choice's branches; `siblings` reads a reply met with a choice as playing each branch; `apply` refuses ops that take a branch out of a choice whose position stays (`--drop-alternatives` at his word); the old `[ALTERNATIVE]` mark still reads as not drilled. `alternatives --chapter C [--line L] [--from-move N] --cache DIR [--sf-cache DIR] [--dir W] [--json] [--out F]` (writes nothing to the study): positions of ours from move 7 (`audit.json`'s `alternatives.fromMove`) reached 1 in 5,000 where another move is within 0.15 at Stockfish (`sfGap`) and 2 at Practical (`practicalGap`, depth 5, the study's flags); a move he played there in training weighed too (`HIS MISS`, first); `SAME PLAN`/`OTHER PLAN` (our next three moves as piece and square, two shared or a transposition), Black's likely replies after it against the same reply after the main move (`ONLY AGAINST ONE ORDER` at 0.30+), the verdict `PROPOSE` (with the line `add:`), `NO: NOT EQUAL`, `NO: OTHER PLAN`, `NO: ONLY AGAINST ONE ORDER`; `--json` the PROPOSE as `chapter-diff --review --notes` notes. Since §5.289 (his word of 2026-12-15): `grow --chapter C --line "<the position where we move>" --dir W --cache DIR [--sf-cache DIR] [--ort-node DIR] [--system NAME] [--cut "<a line to and with a move of ours>"] [--force|--prefer "<line> => <move>: <reason>"] [--plan plan.json] [--minutes N] [--positions N] [--no-judge] [--fresh]` grows a system's subtree under the audit's own rules and writes nothing to the study: our move at each position by the close-call rules (grow.ts `chooseMove`: Practical d5 over the panel's rows, the rows within 3 at d7 and Stockfish, ChessDB's best where Practical's top is UNVALUED, the engines where both are 0.30+ for a row within 3, a plan move, a transposition, the siblings' move kept within 3, a pick on under 10 games against one on 50+; risk, his words of 2026-12-15 and 2026-12-16 (risk.ts, never the games' raw score after one move: the common replies, 10%+ or 5%+ reached at the lowest bar, the worst, the spread, how many under 50%; at the choice, on Practical's depth 7 after each reply, within 3 of Practical's pick the move whose worst common reply is 3+ above the pick's, itself under 50, is taken, `RISK`; a plan, transposing or siblings' move clearly riskier is not kept; outside 3, `ASK` where a candidate within 5 is clearly safer; `TRAP` names an edge resting on one reply; once the tree is grown each reply's score is backed up through the lines below it, each node's `deep` and worst-case line kept, `UNDER 50` a common reply under 50 after preparation, `RISK UNPROVEN` a safer move the scores at depth do not bear out); the numbers in `audit.json`'s `grow` and `grow.risk`), the replies by the judge's shares, bars and width rule, the most reached first (a budget stops with the most reached part done, `W/tree.json` resumes), one node a position, then the judge in the same process (`inventoryFor`, `measureFor`, `judgeRowsFor`, shared with `inventory`, `difficulty` and `judge`) until its check names nothing, and a bad line end carried on; `--cut` moves the subtree a note led into under that note, whole; `W/ops.json` for `apply`, `calls.json` (every choice: rule, numbers, risk at the choice and at depth with the worst-case line, `CLOSE`/`ASK`/`FLAG`/`SIBLING DIFFERS`/`RISK`/`RISK UNPROVEN`/`UNDER 50`/`TRAP`), `grow.md`, `grow-parts.txt`; exit 1 with a finding, 2 on a stop. `compare --chapter C --system "Name=<checkout>" … --at "<the line where we move>" … --cache DIR [--ask --dir W] [--judged|--deep|--deck-check "Name=<file>"] [--sf] [--out F]`: the systems' table (our move with Practical d5/d7, prepared, the games; after preparation its score at depth, its common replies and the worst-case line; the first 10/20 positions of ours by reach, with the common replies under 50% and the worst and spread; bad line ends; the judge's drilled hard/mid; the deep score; the cost against the first system). The skill's `systems.md` says when and how. Since its first live run (h4-plan-2026-12-16, §5.289): a cache store is read line by line and compacted (`scripts/cachefile.ts`: by `cache-pull`/`cache-push`, and when a command opens one of 256 MB or more); at depth 7 a plan move comes first, a top on under 10 games gives way to the best row on 10+ within 3, the engines decide by Practical among the rows they do not have clearly under their favourite; three single-move branches at a position are extended; `grow --reuse-from <another system's work folder> [--no-reuse]`; the score backed up through our own lines is "the backed-up score", never set beside deeprep's or Practical; `node scripts/audit/growreplay.ts <tree.json.gz> [--rates d5,d7,screen,sf]` replays a grown tree from what it recorded (the same moves? what each part asked, the wall time). The thin bar (his word of 2026-12-16): no data-backed move on a row of under 20 games (`audit.json`'s `grow.thin`, `--thin`), and `compare` marks such a win rate `THIN` and reads it nowhere; `grow --deep-like "<the existing system's line with its move>" [--deep-floor N]` grows a system as deep as the existing one by one measure of reach (Maia 3's likelihood for a reply's share where the games are under 20), drilled whole to that depth, grow.md's `Depth` setting both trees' line ends side by side. Equal Elo (his word of 2026-12-16; `scripts/audit/equalelo.ts`): `compare`, `ends` and `moves` set each games score beside the app's score at equal ratings, always from Lichess's games and ratings (`LICHESS_TOKEN`; without it the cache alone), `ELO` where the two differ by 2+ points and 2+ standard errors, and a bad line end and GAMES DISAGREE read it where it is had. `compare --bands default|"name=spec;…"` (his word of 2026-12-16): our move by rating band and speed (Lichess's explorer under each band's filter, or a local index per band, `spec|<address>`), raw ±SE and at equal Elo, `THIN` under 20 games, and where the systems' order changes between bands; `moves --bands` the same for each flagged row's moves. Since the
batch h4-deep-2026-12-16: a store is written again at an open only when 10% of it can go (`COMPACT_SHARE`); practical.ts's
last words are quoted where a command it ran fails; a quoted `~` in a flag is the home folder; two orders of a grown tree into
one position end one of them with one note; `grow --after <the earlier decision's work folder>` grows a second decision on
the study with the first applied (its moved orders seen, its root judged again on both, a reply it left in a comment
drilled); `apply` refuses ops that leave an order meeting nothing by position (`--drop-notes`); `--deep-like` aims the
line ends' median at the existing system's. REFUTED (his rule of 2026-12-16): a move both engines put 0.50+ behind their best
and at 0.00 or under is never chosen on Practical alone (`grow` takes the best move the engines keep within 5, else ASK;
`moves` a CHANGE? or ASK, never KEEP; `compare` and `alternatives` flag it), and the engines' best reply after our move is
named in the risk whatever its share (`REFUTATION`); `audit.json`'s `grow.risk` `refuteGap`, `refuteAt`, `refuteWithin`. ENGINE ONLY (his rule of 2026-12-16): grow asks Practical
with Maia's replies where it has no row or an UNVALUED top before the engines decide, and marks a move that still rests on
them ENGINE ONLY, or SHARP by a stated test (`grow.sharp`; `--explore-out` for cdbexplore); `check` counts them against
`targets.engineOnly` (0 in a repertoire study), `moves` names them, `apply` warns. Since polish-h2-2026-12-16: practical.ts
`--revisit` (passed by every audit command) queues positions ChessDB does not know and values their rows again two minutes
on; `apply` and `check` read "transposes to" notes into the data repo's other studies there, never dropping or rewriting them. CONFLICT (his rule of 2026-12-16): the engines' gap in win points (Lichess's curve, the smaller
engine's) against Practical's lead, one to one: `grow` takes the engines' move where the gap is as large, else flags it from
4 win points; `moves` reads it CHANGE? or ASK (never KEEP) and lists every CONFLICT; `compare` and `alternatives` flag it;
`audit.json`'s `grow.conflict` (`rate`, `flag`). Since h2-apply-2026-12-16: `grow` takes a root no game reaches (a line of
his ending on the opponent's move past the games) at the reach the games give the line above it times Maia 3's likelihood
of each opponent's move after it, said in grow.md's head; a stop inside any audit command (exit 2) ends in its sentence
after letting go, in order, of its Practical runs, lookups, engines, Maia and fetch's sockets (no process.exit with them
open; untested on Windows); every write of practical.ts and audit.ts is tried again on UNKNOWN, EBUSY, EPERM or EACCES
(`scripts/fsretry.ts`); a note's home is a place not all paused, then its own chapter, then the most moves below, then
study order, and `apply` writes only the chapters its ops name (an entry with only `"chapter"` names one), refusing ops
that would change a note elsewhere; paused lines block no route pool (the app and `pools`). Since oo-replies-2026-12-17: `grow --force "<the root> => <a branch's move>: <reason>"` at a choice grows below that branch (its move and comments kept, what stood below it grown again with his moves kept as forced, the choice standing; `apply` needs no `--drop-alternatives`), and a line end of ours with no note is a place, so grow ends an order into it with a note and `apply`/`check` read that note as leading there. Since §5.296 (h2-sidelines-2026-12-18): a note is read against the repertoire studies of its side only (not a reference or archived one), and one naming a line of its own study that is gone is stale even where another study goes on from its position (`apply` refuses the cut, `--drop-notes` as before); `apply` names `WENT NOWHERE` (what leads into a position the study went on from before and from nowhere after, the batch's deps.ts; another study holding it said beside it) and `check --base <rev>` the same; `grow` grows on below a root's one move of ours (kept, forced; `--cut` it to replace it), and `--keep-below` (a branch or that move) keeps what stands below drilled with his comments and only adds; `lint --list` reads an item's words against its own position as well as the line shown (an added part's note at its first move); `lines --since <rev>` checks only the lines no comment had at rev, by position and moves. Since §5.297 (sim-h2-2026-12-18): `node scripts/audit/simrun.ts roots|calibrate|run|report|judge-check` (`--help` is the file's head; the logic `sim.ts`) compares two systems by simulated games from every position where their main moves of ours differ (`roots`, weighted by reach over every order): our side on the system's moves, theirs by the local index's shares (Maia 3 under 20 games), past the line end Maia 3 against itself at one rating and temperature (`calibrate` picks them against the games' score at the chapter's line ends), judged by Stockfish 19 after 40 plies (Maia's own value beside it), the same seeds for both systems (a paired standard error), resumable from its JSONL; about a second a game of his PC. Since §5.305 (polish-bb4-2026-12-20): `grow --cut` at a root another order reaches by a "transposes to" note leaves that note leading into the root, to the grown system (it takes no subtree; grow.md's "Into the root, kept"; the root's reach counts both orders; a note into a position inside what is cut still takes that subtree), `--line` at the note's own order stops naming the note and the `--line`/`--cut` to give, and `compare --at` and `--deep-like` read either order where the chapter goes on (`compare`'s "Reached" row, every order); `moves` also reads the kept screens of the batch folder holding `--dir` (a scratch lacks them), its words naming the positions in no kept report apart; `chapter-diff --review` makes a note at a move of a new chapter an item of its own (a summary alone allowed); `add-chapters` keeps every header of the source (a deck's Idea headers) and writes nothing when a game is refused; a flag with no value (or followed by another flag) says what it takes, exit 2; `apply`'s rewrite or drop of a note touches only the note's part of a comment (`noteSpan`); `screened` reads `moves.json.gz`; `unlock --study <id>` releases the lock of a removed study; a later batch's SETTLED record (`<batch>/settled/calls.json`, with Practical's valued rows at depth 5+, the move not 3+ under another) cancels an ENGINE ONLY or SHARP call of that position and move, `check` naming what it cancelled and from which batch, and a record without that evidence cancels nothing. Since §5.307 (the owner, 2026-12-21): a row Practical does not read (UNVALUED) competes on what it said in `grow`, never dropped (to depth 7 and Stockfish; Maia's re-ask feeds the ordinary rules), his ChessDB tie-break takes ChessDB's best within 3 by `grow.cdbTie` (15 cp, 10 at 0.00 or under; `moves` a CHANGE?, `alternatives` CDB TIE), LOST ROW names a call that never said why it left a row (`check` counts it, 0 in a repertoire study), and `growreplay --md` replays a kept tree under the rules with the asks it lacks; also `--minutes` is read inside a batch, an analysis request's ChessDB refusal no longer pauses lookups, `judge --practical` reads `.gz` and folders, grow makes the cuts its own check lists, `scratch` takes a scratch, and grow-parts.json is written each minute. Since §5.308 (the owner, 2026-12-21: systems compared only at a like depth): `compare` reads each system's line ends below each decision (`Depth below it`: count, reach median and 10th percentile by the games or Maia, move numbers) and says DEPTH UNEQUAL, exit 4, NOT A VERDICT, where the median reach is more than 2 times apart or the median line end more than a move apart (audit.json's `compare.depth`), the theory rows NOT COMPARABLE and the `grow --deep-like` command for the shallower; `--system "Name=<checkout>#<sid>/<cid>"` reads a system in another study's chapter; `grow` takes `--deep-like` by itself where another system is played at its root (any repertoire or trial chapter of the side, any study, any order; `--no-deep-like "<reason>"` opts out; `--deep-like-chapter`, `--deep-like-from`), checks the depth reached in grow.md's head (DEPTH NOT MET a finding); `grow --regrow` keeps below the root's move only his discussed moves, naming his others; `growreplay --md` ends with that command; systems.md's "Before a verdict" list is ticked by every comparison's report. Since §5.309 (the batches swap-ne2, ne2-deep and deck-ne2): a move a session copied from another chapter reads as its author's there, by a record in audit.json's `copied` (`{ into, from: "<study id>/<chapter id>@<commit>", at, to?, below? }`) that `apply` writes from an ops entry's `"copied": [{ "from", "at" }]`, `put-chapter` and `add-chapters` from `--copied`/`--copied-at`, and `audit.ts copied --chapter C [--from … --at "<line>"]` for one made before (no `--from`: lists them and whose their moves read); `apply` ends with `COPIED?` where added lines are his in another chapter and nothing says so. `grow --keep-below` ends his kept lines that end on the opponent's move by the same rules, or names each it leaves with the reason in grow.md's head. Two rows are only compared on one search (a value of Maia's re-ask never against Practical's own), in comments as in the tree. `grow` and `compare` drop ChessDB's stale answers before the cache is read, as `moves` does. `--explore-out` holds the ENGINE ONLY positions beside the SHARP ones. Lichess's explorer is asked with the local gate's times and tries (30 s, again after 2, 5 and 15 s; at most five 429s in a row waited out), then the command stops in words, exit 2; the equal-Elo step says how many it will ask, then a line a minute, with its own row in moves-parts.txt. `--deep-like` aims at both of compare's bars: the reach by the floor, then the move by carrying line ends on by their most played reply alone, or says at once that the two cannot both be met. DEPTH NOT MET and compare's DEPTH UNEQUAL give a command that works (a new folder, `--reuse-from`, folders relative or `~`). `moves --since` stands first in the usage, without `--chapter`. On a deck's chapters `chapter-diff --notes` and `lint --list` read moves from the chapter's own start; `links.ts check` names a link `changed since` it was written (our main move on its way, at it or just below it); `lock --study <deck id> --deck` names the form that works. Since §5.310 (the faults of simplify-bb4-2026-12-22 and merge-bb4-2026-12-22): `compare` and `grow` follow a line that ends in a "transposes to" note, on our move or the opponent's, to where its position goes on when they read depth (the ends past a note counted in the words); `compare` sets the systems' moves at one position side by side only from one Practical search over them all, named under the table, else shows none (`NO ONE SEARCH`, exit 1; `--ask` asks one question of them all); no deep mode against a single-move branch (its depth the move itself, met at once); `lines --sf` flags a move of ours by `lint`'s bands (over 5 win%, the same search), no longer from 0.50 pawns; `apply` and `check --base` name a comment's line that WENT NOWHERE once; `cost` reads the history in a few git processes and takes `--line` several times; `lint --list` names only a question with no priority (one ranked medium or low stands); `review-answers`, `tally`, `status` and the ledger count a list by its own items, whatever other lists are open; `chapter-diff --net` reads whose a move is as `moves` and `cost` do (`scripts/audit/whose.ts`, `copied` records included): a part all his is left out, one partly his stays with the session's moves named; `audit.ts archive --chapter C [--off]` marks a chapter in audit.json as an archive, a record that is not audited (`status` and the ledger leave it out, `check` reads it for whole files only; which ones is the owner's to say), and `review-answers` says under each position which chapters hold it now, by position over every study of the side (`NOT IN ITS CHAPTER`, `NOWHERE`). Since §5.313 (the owner, 2026-12-22, withdrawing the reach limit of §5.312 of the same
day: "where to end" a line is "a decision that needs to consider many factors that can't be put in a script as hard coded rules"): Practical 5+ on a move of ours met more rarely than 1 in 5,000 (`audit.json`'s `bars.practical`, 5,000 without it; `--practical-bar N` for one run of `judge` or `round`) decides nothing: a drilled reply stays, one in a comment stays there, the row reads `A SESSION'S CALL` with the numbers and whether a sacrifice (2+ points given up on the board, `scripts/audit/sacrifice.ts`) or a hard move is among our next three, and `judge --check` lists the drilled ones apart, never as cuts (nor does `grow` cut them); a drilled reply with Practical 5+ and a sacrifice or a hard decision is no cut under the hard bar either, whatever the setting. Since §5.314 (his word of 2026-12-22 on where a line ends): `endcard --chapter C --line "<a line to and with a move of ours>" [--line …] | [--line L] --all --cache DIR [--sf-cache DIR] [--ask --dir W]` shows what rules.md section 3 weighs for one line end in one view (rarity, the score and evals over our last moves, sharpness, difficulty, the replies, his misses, the same reply met elsewhere, captures and a storm left open, the cost, the evidence), and `oneplan` its replies' part alone: each likely reply with our best answer, how many of them one move of ours answers (Practical and Stockfish counted apart) and which the chapter does not answer. Facts for a session: no verdict, no rank, and `judge` and `grow` never read them. It reads the kept Practical reports whole, `.json` and `.json.gz`; a value Practical marks as not to be read prints as `UNVALUED N%, not to be read`, never as a number, and is never counted. Since §5.316 (his yes of 2026-12-23 to "Should the remaining fixed limits on rarity and width only inform, not decide? Anything that gets longer would still go to you first."): the hard bar, the mid bar and the width rule are numbers on the judge's rows, no verdict: a reply only one of them speaks against reads `A SESSION'S CALL` with the limit and stands as it is (drilled it stays and holds the line up to it, not drilled it is neither asked for nor refused), `judge --check` lists both kinds apart, never as cuts, and what the judge would drill is no miss (whose word it takes: §5.325); `grow` grows a narrow reply like any other, cuts none for a limit alone and lists such drilled replies in grow.md; the walk goes on below a narrow reply, its floor of 1 in 5,000 only how far it searches (rarer sharp replies are not found by it). What §5.238 to §5.245 above say of these three as rules that cut holds only where a study's `audit.json` has `"limits": "decide"` (`--limits inform|decide` for one run); `bars` and `width` stay the numbers printed. "Unclear, easy answer", top down and the guide are as before. Since §5.325 (his words of 2026-12-24: "If the judgement leads to a deeper variation than the limit (with good reason), I don't need to review it. In case it shortens line(s), I'd like to review it."), in place of "anything that gets longer would still go to you first": a session drills or extends without asking him where the reason is good, the reason in one sentence and the moves added in the report (the judge asking for it is no reason by itself); a drilled line that would end sooner or become a clickable line, a session's as well as his, and every cut `judge --check` asks for, goes into his review list first, its ops waiting in the batch's `ops-shorter.json`; a line of his own that goes on too long may be a question there too. Only what `judge` and `grow` print follows it, no count; `"limits": "decide"` prints as before. Since §5.324: `check` also names a clickable line whose every move is drilled right there (`drilled and shown`) and a comment that shows another move of ours than the study drills at that position, by any order, or marks a drilled move as bad (`another move in a comment`), both 0 in a repertoire study (`targets.drilledShown`, `targets.otherMove`), and lists `words to read again` (`scripts/audit/words.ts`: a piece not on the square named, "only the d5-pawn hits e4", "g5 against everything"): read each, no target. A batch that changes a move, a rule or a card's answer corrects the lessons that name it (the skill's rule 15).

## Rules the code keeps

- `src/core` is pure: no DOM, fetch, storage, clock or randomness. Time and random sources are
  passed in. It imports only from `src/core` and `chessops`. `scripts/check-boundaries.mjs` and
  `tsc -p src/core` (no DOM, no Node types) enforce this.
- TypeScript is limited to erasable syntax (no enums, namespaces or parameter properties), and
  relative imports carry their `.ts`/`.tsx` extension, so Node runs core and its tests with no
  build.
- JSX lives only in `src/ui` (`.tsx`).
- Ports (`Remote`, `LocalStore`, `Clock`, `Locks`, `Lichess`) are interfaces in core,
  implemented in `src/platform`, faked in tests.
- Routes live in the hash (`#/study/<sid>/<cid>`): GitHub Pages has no SPA fallback.
- The service worker names its caches `repworks-*` and deletes only those.
- The app never rewrites a data file it cannot parse.
- A page built around a board puts it in `.train-board` (the study's is `.cv-board`), as that
  element's direct child: the board's size and a phone held sideways (PLAN.md §5.164, the last
  block of `app.css`) hang on it.

## Constraints

- No tokens in any repo, ever. GitHub revokes a token pushed to a public repo.
- No Chessable course content in this public repo. The owner's real studies and course exports
  stay in the private data repo; tests read them from `REPWORKS_FIXTURES=<path>` when set. One
  exception, by his word (DECISIONS.md, 2026-11-28): lines of his own 1.Nc3 repertoire may be quoted
  here. Its files and a batch's material still live in the data repo.
- No code loaded from a CDN at runtime: everything is bundled and self-hosted.
