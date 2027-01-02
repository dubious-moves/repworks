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

- A lesson across chapters (moves 2 and 3 against everything) has `"general": true` (PLAN.md §5.327): it is on no checklist line, which is
  one branch, and first on the study's list. `check.ts` names one without the mark (ACROSS CHAPTERS).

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
  The order to watch a line's lessons in is `lesson-order/<repertoire study id>.json` there (§5.329), written only by a session: `node scripts/lessons/order.ts
  <data repo> --study <id>` names what it lacks after lessons or the checklist changed, `--write` puts it in and keeps the order that is there.

- Reasons for wrong moves (PLAN.md §5.322): what training says after a miss is `why/<study id>/<chapter id>.json` in the data repo, written only by
  `node scripts/why/why.ts build <data repo> --study <id> [--sf-cache DIR]` from the sentences and claims in `notes/<study id>/why/*.txt` (the format is
  the head of `scripts/why/claims.ts`) and `numbers.json` there (`why.ts measure`). `why.ts check` writes nothing and names what is false now: run it
  after a change of the repertoire, and correct the sentences. Every claim is tested, and a second reader who did not write them reads each batch.
  Notes on his saved mistakes: `scripts/why/saved.ts check|write` from `notes/<sid>/why/saved/*.txt` (never over a note of his).

- Explain (PLAN.md §5.342): the analysis board's and the game cards' Explain buttons ask Claude through `node scripts/explain/helper.ts` on the owner's PC (Claude Code under his own plan, never a paid key: his word of
  2027-01-02). The rules, the facts and the test of every sentence are `src/core/explain/`. After a change of the prompt or the test: `node scripts/explain/try.ts --line "<moves>" --played <move>` (or `--cases FILE`) runs it without
  the app on real Stockfish, Maia and Claude; each explanation uses his plan, so a few cases, not dozens.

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
`--remove` takes lines out, `--leave-out "Bxf4,…"` the opponent's moves a line leaves out at any point below its end, §5.285, and
`5...Bd6` only its next move after the end, the form for a branch another line has, §5.337); commit and push the progress file by hand.

The storm's "Gather positions" from a cloud session, as a device named `cloud` (PLAN.md §5.155),
with the data repo checked out on `main`:
`node scripts/storm-gather.ts ../repworks-data --minutes 60 --score-minutes 40 --push`; only
Stockfish over the cloud's positions not yet scored: `--score-only --score-minutes 100 --push`;
every device's positions scored, not only the cloud's: `--all-devices`; one study or chapter,
walked and scored: `--study "Scandi Gambit" --chapter "Accepted - Main lines"`.

The repertoire audit's tools: `node scripts/audit/audit.ts <command> ../repworks-data --study <id>`. `--help` has every command and
flag as they are now; the skill says when each is used; how each came about, version by version, is in
[docs/audit-tools-history.md](docs/audit-tools-history.md), read only for a question about the past. The rules the tools apply, with
the owner's words and dates, are in the data repo's `notes/<study id>/rules.md` (what holds in one chapter only in `chapters/` beside it, the idea deck's in
`deck-rules.md`, where the study has them), the numbers in its `audit.json`. A new command or flag
goes into `--help` and PLAN.md; here only its name, or what a session must know before it looks.

- **State and writing**: `status` (is there work, which pass), `gate`, `lock`/`unlock`, `base`, `scratch --to DIR` (a clone with no
  remote, where `apply` needs no lock), `apply --ops a.json[,b.json] --base <rev>` (or `a.json@REV,b.json@REV2`), `add-chapters`,
  `put-chapter`, `copied`, `archive`, `ledger`, `tally`, `steps <batch folder>`, `lf`, `scan` (before every push to the data repo).
  The gate opens 30 minutes after his last edit of the chapters' files, earlier only with `--his-word "<his words>"`; `--deck`
  takes the idea deck's own lock.
- **Pass 1, moves**: `moves --chapter C --cache DIR --dir W` (every flagged move of ours in one table: Practical, ChessDB, the system
  test, a reading), `moves --since <rev> --cache DIR --dir W` with `screened --since <rev> --dir <batch folder>` (every move added or changed is
  screened before a push), `siblings`, `alternatives`, `cost --line`, `screen`, `practical`, `chessdb`, `close-calls`, `rejudge`.
- **Pass 2, structure**: `inventory`, `difficulty` (the walk), `judge` (`--check` on a batch's result), `round` (the three in one),
  `ends`, `endcard` and `oneplan` (facts on where a line ends, no verdict), `storms`, `pools`, `clickables`.
- **Growing and comparing systems** (the skill's `systems.md`): `grow` (a subtree under the audit's rules, written to its work folder as ops, never to
  the study), `compare` (refuses a verdict at unlike depth, exit 4), and beside `audit.ts` `scripts/audit/simrun.ts` (simulated games)
  and `growreplay.ts` (a kept tree under today's rules).
- **Checks**: `check [--deck] [--base <rev>]`, `lint` (`--notes`, `--list`, `--since`), `lines --sf [--since <rev>]`; also `misses`
  (what he gets wrong in training) and `rep`.
- **ChessDB ahead**: `explore-start`, `explore-run`, `explore-pgn`, `explore-report` (q_extension beside repworks at a396b4d of
  `claude/gifted-cori-2whjds`, read-only).

What a session must know before it runs them:

- **Exit codes**: 0 nothing found, 1 a finding, 2 a stop (a wrong call, or a server that does not answer), 3 the gate is closed, 4
  `compare`'s DEPTH UNEQUAL, 13 a run that ended before its work was done. In `practical.ts` 4 is a server that did not answer.
- **`judge` and `grow` suggest; a session decides.** The hard bar, the mid bar and the width rule only inform (`"limits": "inform"`,
  the default; `--limits decide` for one run cuts by them again): such a row reads `A SESSION'S CALL`. A line made longer for a good
  reason is applied, one made shorter goes to his review list first (its ops wait in the batch's `ops-shorter.json`), and
  `judge --check` misses on single-move branches waiting there are no fault.
- **The flags on a move of ours**: `REFUTED`, `CONFLICT`, `CDB TIE`, `ENGINE ONLY`, `SHARP`, `LOST ROW`, `UNVALUED`, `THIN`, `RISK`,
  `SIBLING`, `GAMES DISAGREE`, `MODEL ONLY`. `check` counts `ENGINE ONLY` and `LOST ROW` (0 in a repertoire study); a later batch's
  `settled/calls.json` cancels an `ENGINE ONLY` or `SHARP` only with Practical's valued rows. `UNVALUED` numbers are not to be read, and two
  rows are compared only from one search.
- **Whose a move is** comes from his original file, else the commit that brought it (unknown reads as his), so a session's commits to
  the data repo start with `session:`. A move copied from another chapter needs its `copied` record. What he discussed (a name in
  `corrections.md`, an answered list, `width.keep`, `exceptions`) is his decision, not asked again.
- **Two moves of ours at one position are a choice** (§5.284), no fault. A line marked `[ALTERNATIVE]` in the old way is read as not
  drilled. A "transposes to" note is read against the repertoire studies of its side; `(chapter …)` in it names a chapter, never a line.
- **The caches**: `--cache` is a `scripts/practical.ts` folder. `cache-pull --store <folder> --cache <dir> --sf-cache <dir>` at the start and
  `cache-push` with the same flags at the end, with a push of the testing data repo, whose `audit-cache/` is the store.
- **The explorer** is Lichess's (`LICHESS_TOKEN`), or the owner's local index with `--explorer localhost:9337`, `REPWORKS_EXPLORER` or
  `audit.json`'s `"explorer"`: a server that does not answer stops the command, and Lichess is never used in its place.
  `--explorer local:<id>` reads the index's kept answers. Equal Elo always needs Lichess's games. On his PC: the skill's `local.md`.
- **ChessDB takes one asking process at a time** (three lookups in flight). Two at once share it by `REPWORKS_CHESSDB_IN_FLIGHT` (1 to
  3), cdbexplore by `--concurrency 2 --rate 300`. Every run ends with its count of refusals: 0 in a clean run.
- **Stockfish runs at a fixed node count on one thread**, so a number is the same on every run: Stockfish 19 for the screens and the
  comment lines, the vendored Stockfish 18 lite for the difficulty measure and the deck check.
- **When a move, a rule or a card's answer changes**, the lessons naming it are corrected too (the skill's rule 15).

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
