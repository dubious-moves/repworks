# The audit on the owner's PC, with his local index of Lichess games

The audit's scripts can ask his own index of Lichess games (q_extension's `explorerdb serve`) in
place of Lichess's explorer: no token, no 16 requests a minute, so the inventory and Practical take
minutes where they took hours. The index lives on his PC (Windows), so such a batch runs there: a
Claude Code session on the PC, or a cloud session given the PC's folder over Remote Control.
PLAN.md §5.232. `$A`, `$D`, `$S`, `$B`, `$W`, `step` and `t` are the core's (SKILL.md, "A batch").

## Once on the PC

- **Git for Windows** (its Git Bash is the shell the skill's snippets are written for) and **Node
  22.18 or later** (CI uses 24). Check: `node --version`, `git --version`, `bash --version`.
- **Line endings**: clone with `-c core.autocrlf=false` (below). With Windows' default
  (`autocrlf=true`) the PGN, JSON and Markdown files arrive with CRLF line ends; repworks has a
  `.gitattributes` that keeps its own files LF, the data repo has none, and the tools are tested on
  LF only.
- **The checkouts, side by side** in one folder (the commands below run from `repworks`):

  ```sh
  git clone -c core.autocrlf=false https://github.com/dubious-moves/repworks
  git clone -c core.autocrlf=false https://github.com/skAeglund/repworks-data
  git clone -c core.autocrlf=false <the testing data repo>        # the caches, audit-cache/ (optional)
  cd repworks && npm ci
  ```

  `npm ci` brings both Stockfish builds the audit uses (Stockfish 19 for the screens, the vendored
  Stockfish 18 lite for the measure), as WebAssembly run by Node: nothing to install, and the same
  build as in a cloud container, so `--sf-cache` answers carry over (an answer's key names the
  engine's files and the machine's architecture, x64 on both).
- **q_extension**: his own checkout, the one that builds and serves the index (`tools/explorerdb`;
  tested with `main` at 047ba39). cdbexplore (`explore-run`) wants the commit chessdb.md names; on
  the PC that is a second checkout, given with `--q <folder>`, and only if explorations run there.
- **Maia** (Practical with `--maia`, clickables): `mkdir -p ~/ort && (cd ~/ort && npm i
  --ignore-scripts onnxruntime-node)`, then `--ort-node ~/ort`, as in the cloud.
- **A native Stockfish** (only `scripts/ideas/cv.ts`, and `--engine native`): a Windows build from
  stockfishchess.org, then `export STOCKFISH="C:/tools/stockfish/stockfish.exe"` (a `C:/` path; a
  bare name is found on PATH with `.exe`). Its answers are another build's: kept apart in
  `--sf-cache`, never mixed with the WebAssembly builds'.

## Each batch

1. **Start the server** in a terminal of its own and leave it running:

   ```sh
   cd ../q_extension && node tools/explorerdb.mjs serve <index> --port 9337
   curl -s localhost:9337/info        # its id, filter, plies and games: the index the batch reads
   ```

2. **Turn it on for every command of the batch**, in the shell the batch runs in, before anything
   else (after the core's set-up block):

   ```sh
   export REPWORKS_EXPLORER=localhost:9337
   ```

   Every `audit.ts` command that asks the explorer (`moves`, `inventory`, `difficulty --inventory`,
   `clickables`, `close-calls`, `rejudge`, `rep`, `explore-pgn`, `explore-start`, `check --deck`, `lint --since` with `--cache`)
   and every Practical run (`practical`, and the ones `moves` starts) then asks the index; `--explorer
   lichess` on one command asks Lichess's instead. `audit.json`'s `"explorer": "localhost:9337"`
   does the same for every session, cloud ones too, which then stop at the first command (nothing
   answers there): set it only when every batch runs on the PC.
3. **Then the batch as the core and the pass's file say.** Each command prints `Explorer: the local
   index <id> (…)` first (Practical too, before its settings) and names it in its report's settings
   (`Games: …` in the inventory, the close calls and the table of `moves`; `games from …` in
   Practical's). If the server does not answer, or stops mid-command, the command stops (exit 2;
   Practical exit 4) saying so, and the process ends: start the server again if it is down and run
   the same command, which resumes from the caches. Nothing ever falls back to Lichess.
   The local index has no rate limit, but ChessDB does: lanes side by side are fine for the judge,
   the measure and Stockfish, never for two processes that ask ChessDB (two Practical runs met its
   limit on 2026-11-30; SKILL.md, "One process that asks ChessDB at a time", PLAN.md §5.234).
4. **How the tools ask it** (PLAN.md §5.233): at most 4 requests open at once (the rest wait in the
   tools, untimed), each given 30 s from when it is sent, tried again after 2, 5 and 15 s, and every
   answer kept for the run (Practical's search asks the same position again across its rounds). A
   request that gets no answer in four tries stops the command with the position asked, the time it
   waited, how many were open and waiting, and whether `/info` still answers; each command's last
   line says how many requests it sent, answered again from memory and tried without an answer.
   Before 2026-11-30 the tools sent every request at once (hundreds), the server answered them one
   after another, and the 30 s ran out in its line: if a stop like that comes again with `/info`
   answering, report the message whole. Don't run two batches against one server at the same time.

## What is different from a cloud run

- **No ratings in the index.** The prepared score at equal ratings (Practical's `Prep=` column) says
  `n/a` and the table under it why; the close calls and `moves`' `RATE` rows say `ratings not
  available from the local index` where Lichess's show the movers' average rating. The win rates
  and the prepared score are the games' own, as with Lichess.
- **The equal-Elo step asks Lichess** (`moves`, `compare`, `ends`; LICHESS_TOKEN), whatever index the batch reads, at 16
  requests a minute: it says first how many it will ask and about how long, then a line a minute (PLAN.md §5.309). A request
  with no answer is tried four times, then the command stops in words (`Lichess's explorer stopped answering: …`, exit 2):
  run it again, it resumes from the cache. Several minutes with no line is a fault to report, not to wait out.
- **`scripts/replies.ts` reads Lichess's explorer only**, never the index: without `--ask` it takes what the cache holds of
  Lichess's answers and says how many positions lack one; `--ask` (LICHESS_TOKEN) asks Lichess for those.
- **The first 40 plies of each game** (the index's `plies`, in `/info`). A position at or past that
  ply has no moves in the index. The audit's tools name it `PAST THE INDEX` (PLAN.md §5.236): a
  known limit, never a position without games and never a missing answer (exit 0). Its shares and
  reach read `?`; reached less than 1 in 26,667 at most (every unknown share taken as all the games)
  it decides nothing, and its replies are clickable by reach; reached more it says `HANGS ON IT`
  (`judge` exits 1): judge it by hand with `--explorer lichess`. `check --deck` runs with such moves
  carrying no share and names them. Practical's search reads it as a position without games and
  says under its table how many it met (`… past the index's plies`).
- **Positions under the index's minimum of games** (`minGames`, in `/info`) have no record: no
  games, where Lichess shows a handful.
- **Other games.** The index holds what his filter kept of the months it was built from (every
  month from 2026-11-30), Lichess's explorer its own whole database: the counts and values differ.
  A batch reads one source from start to end; a number from one is never set against the other's
  (PLAN.md §5.232 says what not to compare).
- **The caches**: `--cache ~/cache/a` as in the cloud. The index's answers are kept there under keys
  of their own (`local|<index id>|…`): never read as Lichess's, never as another index's (an index
  rebuilt or grown has a new id, and its answers are asked afresh). `cache-pull` and `cache-push`
  carry both, so a cloud session can read a PC run's answers with `--offline --explorer
  local:<index id>`. Practical's reports keep a local run's values apart by their settings key.
- **The session's id** for `lock`: a session on the PC has no `CLAUDE_CODE_REMOTE_SESSION_ID`; give
  `--session pc-<date>` (any name that says it was the PC).
- **Lists of files**: Git Bash converts a path only when it is a whole argument, so in a comma list
  (`--practical ~/a.json,~/b.json`) the second path reaches Node unconverted (`ENOENT`, 2026-11-30).
  Give the flag once per file: `--practical ~/a.json --practical ~/b.json` (likewise `--screen`,
  `--ops`, `--clickables`, `--judge`, `--stands`); the comma list still works with `C:/` paths.
- **`scratch`** clones with `core.autocrlf=false` and sets it there, whatever the global setting
  (before 2026-11-30 the clone took Windows' `true` and its PGN files had CRLF ends).
- **Paths**: `scan` stops a push that holds a path of the PC (the PC's user folder, in Windows or Git Bash spelling); the tools
  write none into the data repo, and a note never should. Git Bash turns an argument that starts
  with `/` into a Windows path before Node sees it; no flag of the audit's takes one, but if an
  argument arrives mangled, `MSYS_NO_PATHCONV=1` before the command stops it.
- `t`, `step`, `~/` paths and `date -u +%FT%TZ` work in Git Bash as in the cloud; a background
  command in a Claude Code session on the PC is run the same way.
- **A command that sits after its last line** (PLAN.md §5.256, §5.257). On Windows a command's
  ending is watched from outside: still running 15 s after its work, it is ended and one line says
  so. Two kinds, both copied whole into the batch's report:
  - `exit: practical.ts (pid N) was still running 15 s after its work ended; the last step of its
    ending it reached: <step>. Ended from outside by the command that ran it (PLAN.md §5.257); the
    code it had set was C, read as its code.` A Practical run (or a step of `round`) that `audit.ts`
    started: `audit.ts` ended it and goes on with code C, its own. Nothing to redo.
  - `exit: the process (pid N) was still running 15 s after its work ended; … Ended from outside by
    its watchdog (PLAN.md §5.257); the code it had set was C (Windows gives a process ended so the
    code 1).` The command you ran yourself: the shell sees 1, but C is its code (practical.ts's
    `--summary` has it too). A second line says the process was gone N s later, or that it was
    still there: end it by hand as below.
  The step names where it stuck (`all let go; waiting for the loop to empty` is Node's own
  shutdown after the work was let go); report it, it is what the next fix reads. The lines are
  kept too in the temp folder's `repworks-exit-watchdog.log` (`$TEMP`, `%TEMP%`), in case a
  console lost them. A command still running 2 minutes after its last line with no such line:
  end it by hand (`taskkill /F /T /PID <pid>`, `Get-Process node` lists them), say so in the
  report with the times, and list the temp folder's `repworks-exit-*.txt` files (each names a
  process whose ending had begun; the watchdog removes them, and those older than a day itself).

## explorerdb serve itself

No change to it is needed: the scripts ask over Node's fetch, which sends no `Origin`, and the server
answers such requests as it answers the extension. It listens on 127.0.0.1 only.
