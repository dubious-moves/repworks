#!/usr/bin/env node
// The repertoire audit's tools (PLAN.md §5.219, the skill in .claude/skills/repertoire-audit): one
// command each for what a batch needs, reading and writing a study in a data repo checkout by its
// study and chapter ids. The study's own rules and state are in the data repo, notes/<study id>/
// (rules.md, ledger.md, audit.json).
//
//   node scripts/audit/audit.ts <command> <checkout>[@rev] --study S [options]
//
//   check        every check against the study's targets (audit.json); exit 1 on a miss
//                  Since §5.324: "drilled and shown", a clickable line whose every move is also drilled right there
//                  (targets.drilledShown), and "another move in a comment", a comment's move of ours that is not the one the
//                  study drills at that position, or a drilled move marked as bad (targets.otherMove; both 0 without a target
//                  in a repertoire study); "words to read again" lists sentences the board or the drilled moves seem to
//                  contradict (a piece not on the square named, "only the d5-pawn hits e4", "g5 against everything"): read each
//                  [--deck --cache DIR [--offline]]: the idea-deck check too (the vendored Stockfish 18 lite on one
//                  thread, each search from a cleared hash: the same grades on every run; minutes); audit.json's
//                  deck.chapters reads it against those chapters alone, the move orders they only note counted.
//                  One move a position: since §5.284 a choice (two moves of ours at one node, §5.283) is no fault: each
//                  is listed under "alternatives" (its position, the main move, the alternatives), and only two moves of
//                  ours at a position that no one choice holds (two chapters, or two move orders, each with its own
//                  move) count against audit.json's targets.twoMoves (absent: 0); his "[ALTERNATIVE]" lines (§5.255) left
//                  out of the count and listed (§5.269). A "transposes to" note is read against this study and the other
//                  repertoire studies of its side (not a reference or archived study); one naming a line this study no longer
//                  has is stale even where its position goes on in another study (§5.296). [--base REV]: "went nowhere", what
//                  leads into a position the study went on from at REV and goes on from nowhere now (a comment's line, a
//                  line end, a note; another study that still goes on from it said beside it)
//   ledger       write the generated parts of notes/<sid>/ledger.md  [--check: exit 1 when stale; a part that
//                  is only behind what others wrote since (his edits and answers, an exploration's report) is said, exit 0]
//   base         the commit the next merge starts from: the session's last one to the study
//   inventory    --chapter C [--line "<moves>"] --cache DIR [--offline] [--out inv.json]
//                  every move order the study has into the line counted (by position, whatever a FEN's counters say);
//                  without --line the whole chapter, an inventory difficulty --line and judge cut to their line;
//                  PAST THE INDEX: positions past the local index's plies, named with the most they can be reached and
//                  HANGS ON IT where a decision could rest on one (PLAN.md §5.236); exit 1 only for a missing answer
//   screen       --chapter C --line "<moves>" [--nodes N] [--sf-cache DIR] [--out screen.json] [--practical positions.json]
//                  [--inventory inv.json]
//                  FLAG: ours 0.50 or more behind; NEAR: 0.25 to 0.50; WON instead when ours scores +2.00 or more
//                  itself (no finding: two winning moves at a million nodes); --practical: the FLAG and NEAR rows as a positions file;
//                  the system test under every marked row (the system move, the reach against about 1 in 1,000)
//   difficulty   --chapter C --line "<moves>" [--nodes N] [--elo 2000,2200] [--sf-cache DIR] [--out d.json] [--width N,M,K]
//                  --moves "<a full line>": our moves along one line, no chapter needed
//                  --engine sf19 (or --nodes): a second opinion, for the note only: no class is shown
//                  --inventory inv.json --cache DIR [--offline]: the walk past the study's moves (PLAN.md §5.230): from every
//                  place the study stops, each reply it lacks reached within the lowest bar's unclear zone (1 in 6,667 with
//                  the hard bar at 1 in 5,000, PLAN.md §5.240; a walk file made at 1 in 20,000 is still read) or 10%+ at a line's last move, our move
//                  after it (the measure's engine's best) rated, and on down to where our move is easy; below a reply the
//                  width rule makes a clickable line (audit.json's width, or --width) only our move after it (PLAN.md §5.238), where
//                  the limits decide (judge, below); else on below it too, down to its floor, which only limits how far it searches
//                  a line that ends in a "transposes to" note measured on where its position continues, and our move into a
//                  position the study drills by another order taken from the study (in the study by another order: …); without
//                  --line the walk keeps to the chapter's own moves; the file carries a stamp of the line (PLAN.md §5.239)
//   judge        --chapter C --inventory inv.json --difficulty d.json [--line "<moves>"] [--screen screen.json] [--practical X.json,Y.json]
//                  (a list flag also given several times: --practical X.json --practical Y.json); --out keeps the Practical
//                  files read; --check --from j.json reads them from the judge's --out before (missing, or neither given: exit 1)
//                  (a wider inventory is cut to the difficulty file's line, or --line; exit 1 where a decision HANGS ON a
//                  position past the local index's plies)
//                  --base <rev>: the batch's base (as apply --base): his drilled replies deep or single as he made them, deep from
//                  his original file or one of his own commits (§5.242), else the chapter at the base, else as it stands (§5.241)
//                  [--clickables c.json] [--out j.json] [--check]
//                  top down (§5.242): a reply the guide alone drills under a clickable line RIDES IN it; one the measure drills, his
//                  own line and one KEPT FOR A NOTE stay drilled with the line up to them (CARRIES); the replies reached at the
//                  lowest bar+ the study doesn't have, the first moves to test,
//                  Practical's gap, the positions with two or more single-move branches (three or more: a finding);
//                  --check: on a batch's result, a check with targets (exit 1 on a miss): 0 replies in a comment it would
//                  drill, 0 common replies not in the chapter, 0 positions with three or more single-move branches;
//                  UNCLEAR, SO DRILLED: within 1 of a class limit, within a quarter under a reach bar (2 points under 10%),
//                  Practical 5+ above where the measure says easy or mid (PLAN.md §5.231);
//                  the replies that stand only in comments (IN A COMMENT) judged as the drilled ones, and what is played at the
//                  line ends; --clickables: clickables' word on each such line (shown at all?), beside the judge's (drilled instead?);
//                  each move of ours counted at the reach where it is met (one verdict wherever a reply stands); with the walk
//                  (difficulty --inventory) the replies not in the chapter are measured, and --check misses on each it would drill;
//                  the width rule (PLAN.md §5.238): under 5% at its position never drilled for difficulty alone, 5% to under 10%
//                  only from 1 in 5,000, top down; the numbers and the kept lines from audit.json's "width", or [--width N,M,K[,F]]
//                  for one run (F, the floor: a reply reached 1 in F or more is never narrow, THE FLOOR); its head says what the
//                  rule did and whose the drilled replies are (as moves reads it); PAST A NOTE / ENDS IN A NOTE where a line ends
//                  in a "transposes to" note; STALE when the inventory or difficulty file was made on another version of the
//                  line; [--from j.json] with --check: the Practical files that judge read (PLAN.md §5.238, §5.239)
//                  THE LIMITS INFORM (PLAN.md §5.316; the owner, 2026-12-23): the hard bar, the mid bar and the width rule are numbers
//                  on the rows. A reply only one of them speaks against stands as it is, A SESSION'S CALL: drilled it stays and is no
//                  cut, not drilled it is no miss; --check lists both apart, and what the judge would drill is no miss.
//                  LONGER NEEDS NO REVIEW, SHORTER DOES (PLAN.md §5.325; the owner, 2026-12-24): a session drills what it has a good
//                  reason for (the judge asking is none by itself), the reason in one sentence and the moves added in the report;
//                  a cut --check asks for goes into his review list first, or the reason it stays is said. audit.json's
//                  "limits": "decide", or [--limits decide] for one run, gives the rules below and above as they were: they make a
//                  reply a clickable line
//                  the bars (PLAN.md §5.240): hard from 1 in 5,000 (audit.json's "bars": { "hard": N }, or [--hard-bar N] for one
//                  run, any command), mid from 1 in 5,000; the head names them; UNCLEAR, EASY ANSWER: a clickable line, not
//                  drilled, unless Practical has our move 5+ above every other; UNDER THE HARD BAR where the bar before drilled
//                  Practical 5+ on a move of ours met more rarely than 1 in 5,000 (audit.json's "bars": { "practical": N }, or
//                  [--practical-bar N] for one run) decides nothing (PLAN.md §5.313): a drilled reply stays, one in a comment stays,
//                  A SESSION'S CALL gives the numbers and whether a sacrifice (2+ points on the board) or a hard move is near; listed apart by --check, never a cut
//                  (§5.242) --check lists apart: the replies that ride (one round cuts them with their line), those kept (a note,
//                  THE END OF HIS DEEPER LINE), OUR MOVE FROM THE WALK (settle it at Practical first); the likely replies at a
//                  line's last move from 1 in 20,000 (audit.json's "likely": { "oneIn": N }); paths relative, never the machine's
//   moves        --since REV --cache DIR --dir DIR [the options below]: every chapter the working tree changed; never with --chapter or --line
//                or --chapter C [--line "<moves>"] --cache DIR --dir DIR [--offline] [--sf-cache DIR] [--ort-node DIR]
//                  [--clickables c.json] [--chessdb-offline] [--games-ask] [--no-practical] [--nodes N] [--explorer ADDRESS]
//                  [--no-practical-screen] [--practical-screen-depth 1|3|5] [--practical-gap N] [--sibling-gap N]
//                  [--games-disagree P,G,Z] [--reuse-days N] [--no-reuse] [--bands default|"name=spec;…" [--thin 20]]
//                  --bands: each flagged row's moves in the games by rating band and speed (as compare's: raw ±SE and at
//                  equal Elo, THIN under --thin games, their order by band and THE ORDER CHANGES), under the table
//                  the screen in two parts (PLAN.md §5.256): Stockfish, then Practical at d3 at every position with a move of
//                  ours (the panel's own rows and our move, the study's flags; resumed from DIR/practical/p3-screen_out.json):
//                  PRACTICAL where another candidate is 3+ points above ours (audit.json's "screen": { "practicalGap": N }),
//                  a row not complete or UNVALUED named under the table, not flagged; its own row in moves-parts.txt;
//                  --no-practical-screen leaves it out for one run (--no-practical too); since §5.259 the siblings' move
//                  (siblings.ts) a candidate at d3 and at every flag there, SIBLING where it is 1+ point above ours at d3
//                  (audit.json's "screen": { "siblingGap": N })
//                  beside the results (§5.259) each candidate's own score in the games, its games and its players' average
//                  rating (none from a local index); GAMES DISAGREE on a CHANGE?, ASK or CLOSE row where the games prefer the
//                  other move than Practical by 1+ point on 100+ games each, 2+ standard errors (audit.json's "screen":
//                  { "gamesDisagree": { "points", "games", "z" } }, --games-disagree P,G,Z): no flag or reading changes
//                  whose a flagged move is: his original file (its moves and its comments' lines), else the commit that
//                  brought it (unknown: read as his); MODEL ONLY on a row whose Practical gap rests on the model alone (§5.236)
//                  pass 1's table (PLAN.md §5.231): every move of ours a script flags (the screen's FLAG, NEAR where reached
//                  1 in 1,000+; ChessDB's best 0.30+ ahead: the cache's answers, but those an exploration made stale, and the
//                  missing ones asked (--chessdb-offline asks none; --chessdb-ask, the old flag, is the default); WEAK and MARK in comment lines,
//                  from clickables or its --out file), Practical with the study's flags head to head (depth 5, depth 7 when
//                  close), ChessDB's depth, the system test, his own or decided; a reading each: KEEP, CLOSE, CHANGE?, ASK, MARK.
//                  Also flagged by the close-call triggers (PLAN.md §5.232): RATE (the win rate; the games where we move from the
//                  cache unless --games-ask, or a local explorer), CRITICAL (our answer to a critical reply), TWO (the same position
//                  met with another move of ours); beside Practical each candidate's prepared score, prior and games (the readings stay
//                  on Practical; the mean of the two was taken out, §5.237).
//                  Writes DIR/moves.txt, moves.md, moves.json, DIR/practical/ and moves-parts.txt (each part's wall time, answers
//                  from the cache and asked; PLAN.md §5.233), and appends each part's begin and end to DIR/moves-steps.log
//                  (§5.266) the d3 screen takes a position from a kept report of the study's batch folders (every
//                  notes/<sid>/batches/**/p3-screen_out.json[.gz] with its inputs beside it) only where everything that decides
//                  it is the same: the position, the depth and every setting of practical.ts (Maia, his settings, the explorer
//                  source), the moves asked (the panel's rows, our move, the siblings' move), at most --reuse-days N old
//                  (audit.json's screen.reuseDays, 14; 0 no limit); --no-reuse reads none; a position changed since its report
//                  is run again; how many came from which report and how many ran: the output, moves-parts.txt, moves-steps.log.
//                  moves.json lists every move it screened (`screened`) for the push check.
//                  --since REV (no --chapter): the same screen on the moves of ours the working tree adds or changes against REV,
//                  in every chapter they are in, comment lines' moves included; DIR/<chapter id>/ each chapter's files, DIR/moves.txt,
//                  moves.md, moves.json and moves-parts.txt all of them, one DIR/moves-steps.log and DIR/practical/;
//                  his alternatives' moves too (§5.269), each alternative read as drilled for its own line, from the
//                  position before its first move, in DIR/<chapter id>/alternative-N/ (no TWO at its first move)
//   screened     --since REV --dir <batch folder> [--json]: the push check (§5.266): every move of ours the working tree adds
//                  or changes since REV (trees and comment lines; his alternatives' too since §5.269) that no moves.json under the folder
//                  screened with Practical's d3 answer, its line from move 1 (his named as his: reported, not changed);
//                  exit 1 when any is missing, 0 when none is
//   steps      <batch folder>: where the time went, from its steps.log (lines "<ISO time> begin|end <step>")
//   rejudge      --chapter C --line "<a subtree>" --before REV|file.pgn --cache DIR [--offline] [--sf-cache DIR] [--out r.json]
//                  the subtree as it stood, judged by today's rules, against the chapter now; it writes nothing to the study;
//                  a reply it lists that stands in a comment today is marked IN A COMMENT, and the replies in today's comments
//                  that the judge would drill are listed after them
//   put-chapter  --chapter C --from REV|file.pgn [--dry-run]: the chapter put back to that version (needs the lock);
//                  the version's commit is recorded in audit.json's copied; a PGN file made from another chapter:
//                  --copied "<study id>/<chapter id>@<commit>" [--copied-at "<line>"] (PLAN.md §5.309)
//   copied       --chapter C [--all]: the copies recorded into the chapter (audit.json's copied) and whose their moves read;
//                  --from "<study id>/<chapter id>@<commit>" [--at "<the line to and with the first move copied>"] [--to
//                  "<its line here, where another order>"] [--below] [--by NAME] [--dry-run] records one made before (§5.309):
//                  a move a session's commit copied reads as its author's there, in every command that reads whose a move is
//   archive      [--chapter C [--off] [--dry-run]]: the chapter marked in audit.json as an archive, a record that is not audited
//                  (PLAN.md §5.310; which ones is the owner's to say): status and the ledger leave it out, check reads it for
//                  whole files (legal moves, the app's form, lines that play, notes) and not for the audit's targets; --off
//                  takes the mark off; without --chapter the study's archives
//   lines        [--chapter C] [--line "<moves>"] [--since REV] [--sf [--nodes N] [--sf-cache DIR]] [--out lines.txt]
//                  --out: the file says NOT COMPLETE until the last comment is in (a cut-off run can't pass for whole)
//                  --since REV: the comments new or changed since REV, and of them only the lines no comment of the study had
//                  at REV, by the position each starts from and its moves (§5.296; a line re-homed is not checked again)
//                  --line without --chapter: every chapter that has it; --sf: no FLAG on a move marked ?!, ? or ?? (its mark
//                  against the bands is lint --since --cache's MARK and CLAIM), and on another only where the win% it gives
//                  up earns a mark, over 5, by the same search and bands as lint (§5.310; until then 0.50 pawns behind)
//   cost         --line "<moves to and with a move>" [--line …] [--chapter C] [--json] [--out cost.json]: what changing the move costs
//                  (PLAN.md §5.236): the lines below it to their ends; the positions with a move of ours below it, each once;
//                  of them those another move order or a "transposes to" note still reaches (they stay), the rest go; his own
//                  among them (his original file, its moves and its comments' lines); --line several times: each line's cost, the
//                  study and its history read once (§5.310: one line costs as much time as nine)
//   round        --chapter C --line "<moves>" --dir W --from W/judge.json --cache DIR [--sf-cache DIR] [--name N] [--width N,M,K[,F]] [--base REV]
//                  [--explorer ADDRESS] [--offline]: one round of a batch on its result (PLAN.md §5.239): the line's inventory,
//                  the walk (difficulty --inventory) and judge --check --from, one after another, each stopping the round on
//                  its failure; writes W/inv-N.json, diff-N.json, judge-N.json and judge-check-N.txt (N: "round" when not given)
//                  and prints judge --check; its exit code is the judge's
//   scratch      --to DIR: a scratch clone of the checkout at HEAD for a batch prepared while the owner edits (§5.236):
//                  no remote, nothing can be pushed from it; apply and review lists write there without a lock; lock refuses
//   practical    --positions P.json --cache DIR --out X.json [--depth 7] [--ort-node DIR]
//                  scripts/practical.ts with the study's own flags (audit.json's "practical"), all of them
//   clickables   [--chapter C] [--line "<moves>"] [--since REV] --cache DIR [--offline] [--sf-cache DIR] [--nodes N]
//                  [--out c.json] [--md c.md [--title T]] [--findings] [--judge j.json]: every comment's clickable lines against the
//                  owner's three rules: UNLIKELY (under 5% and not critical), CRITICAL (a judgement), ORDER, MARK and CLAIM
//                  (a move shown as what not to play, by the win% it gives up), WEAK (another move of ours that gives up
//                  more than 5; WON, no finding, when that move still scores +2.00), the lines as they should stand, whose text
//                  each comment is (unknown only when the history and notes/<sid>/'s ops cannot tell). It reads; nothing is written.
//                  --judge (audit.ts judge --out): the judge's word on each line, DRILL when it would drill a reply the line shows
//   apply        --ops ops.json[,more.json] [--base REV] [--dry-run]: the ops written against --base, applied onto it and merged
//                  with HEAD; several files (batches prepared on one base) applied in the order given, merged once (PLAN.md §5.233);
//                  refused when they remove the position a "transposes to" note leads to ([--drop-notes] drops it, §5.242),
//                  or the line of this study it names where its position goes on only in another repertoire study (§5.296;
//                  --drop-notes rewrites it to lead there); then WENT NOWHERE names what leads into a position the study
//                  went on from before the ops and goes on from nowhere after (a comment's line, a line end; another study
//                  that still goes on from it said beside it; §5.296), not refused;
//                  refused when they take a branch out of a choice whose position stays (an alternative removed or merged
//                  into a comment, or the main move; [--drop-alternatives] where his word is behind it, §5.284);
//                  a base per file, --ops a.json@REV,b.json@REV2 (§5.258): each file's chapters must have no commit since its
//                  base (refused with the commits named), then all are applied on HEAD in the order given;
//                  an entry's "copied": [{ "from": "<study id>/<chapter id>[@<commit>]", "at": "<line>", "to"?, "below"? }]
//                  says which lines came from another chapter (the commit: --base): kept in audit.json's copied, so his moves
//                  among them still read as his (§5.309); COPIED? names lines that look copied and say nothing
//   lint         --notes notes.json | --list NAME | --since REV [--cache DIR [--offline] [--sf-cache DIR]]
//                  --notes and --list: every note's and summary's words, one rule for both (a run of moves stands from move 1,
//                  on the position's line, branching off at its last two moves, or after a line from move 1 in its sentence;
//                  too long: a summary over 2 sentences or 180 characters, an item's words over 5 sentences or 600);
//                  --list: the high priority (none; a question not high; more than a third of the changes), over about 25 positions, a summary's lines
//                  against the chapter as it stands (a stale summary); a warning, not counted, for an item with no "priority" (§5.265)
//                  --since with --cache: the clickable lines' rules too, on every comment new or changed since ("transposes to
//                  <the line from move 1>" outside parentheses is the tools' own form, not a finding); [--stands "<a comment's
//                  line>"] (given several times; or the critical line from move 1, to its reply or whole): a CRITICAL there the
//                  batch keeps, its comment saying why: said, exit 0 for it; a --stands that matched nothing is named
//   scan         [--since REV]
//   rep          --out rep.pgn --cache DIR [--offline]: the deck check's repertoire (audit.json's deck.chapters: those chapters
//                  alone, with the move orders they only note as transposing added as leaves with their shares)
//   close-calls  --chapter C --cache DIR [--offline] [--out cc.json] [--practical positions.json]
//   add-chapters --from study.pgn [--names "A,B"] [--copied "<study id>/<chapter id>@<commit>" [--copied-at "<line>"]] (§5.309)
//   cache-pull   --store DIR [--cache DIR] [--sf-cache DIR]   (no checkout: the store is a folder of a repo for sessions)
//   cache-push   --store DIR [--cache DIR[,DIR…]] [--sf-cache DIR[,DIR…]]
//                  --sf-cache: Stockfish's answers too, by engine build (pulled: this checkout's builds only; §5.227)
//   status       [--chapter C …] [--json] [--no-fetch]: is there work? the open lists, the gate, the lock, what is next
//                  its first line says "work" or "nothing done" and why; exit 0: work, 3: nothing to do
//   gate         [--chapter C …] [--json] [--no-fetch]: only the gate (§5.244): his last device commit that touched a file the
//                  batch would write (the chapters' files; none named: any under studies/S/ or review/S/; a training
//                  event never counts), and the minutes left of 30; exit 0: open, 3: wait (the line says until when)
//   lock         --session ID --for WHAT [--chapter C …] [--no-push]: take the study's lock (committed and pushed); again to
//                  renew it; refused (exit 3) while the gate for those chapters (none named: the whole study) is closed
//   unlock       [--no-push]: release it
//                  status, gate, lock, unlock --deck (§5.245): the idea deck's study (audit.json's deck.study) in place of
//                  --study's, its own lock (notes/<deck>/lock.json) and gate; --study <deck id> alone does the same. A shallow
//                  checkout's cut (.git/shallow) is never read as his edit: the gate says the history is cut there.
//                  status, gate, lock --his-word "<his words>" [--at <ISO time of his word>] [--steps <batch>/steps.log]
//                  (§5.280): the gate opens before the 30 min when he has said he is finished, his words relayed verbatim
//                  (never a session's own), said after his last device commit that touched the files (else exit 3, both
//                  times named); --at defaults to now. lock's commit carries his words and their time, and a note: line
//                  goes to --steps. No other way round the gate.
//   tally        --list NAME [--note TEXT] [--dry-run]: a list's answers counted into audit.json's batches, before the list is removed;
//                a position the chapter moved on from counts as his edit only when the commit that did it was not a session's (§5.227)
//   explore-pgn  --chapter C [--line "<moves>"] --cache DIR --out x.pgn: the PGN cdbexplore wants
//                  --moves "<a full line>" [--candidates "a,b"] --out x.pgn: one position, for a run on demand
//   explore-start --chapter C [--line "<moves>"] --cache DIR [--session ID] [--again]: that PGN into
//                  notes/<sid>/cdbexplore/<name>.pgn and the start into audit.json (refused when explored in the last 7 days)
//   explore-run  --names a,b [--q DIR] [--hours 1.9] [--rate 450] [--concurrency 3] [--minutes N] [--short-line N]
//                  [--again] [--push]: cdbexplore on each file in turn, its report after each, until the time is up
//   explore-report --name N [--no-sweep] [--push]: notes/<sid>/cdbexplore/N.md and N.json from the tool's record and log
//   chessdb      --moves "<a full line>" [--candidates "a,b"] --cache DIR [--fresh] [--sf [--nodes N]]
//                  ChessDB at one position (no checkout needed): its scores, how deep each is, SHALLOW when not deep enough
//   ends         --chapter C [--line "<moves>"] --cache DIR [--offline] [--out ends.json] [--prepared [--dir W] [--ort-node DIR]
//                  [--practical X.json|folder]] (PLAN.md §5.243; his rule of 2026-12-01): every end of a drilled line (the
//                  position after our last drilled move) with our side's score in the games there, the games and its reach, worst
//                  first; BAD under audit.json's ends.bad (50) on ends.minGames (100) games or more, FEW GAMES under the floor;
//                  for a BAD end the path from its subtree's root (HOLDS: the deepest move of ours at the bar or above, FALLS: the
//                  move of Black's after which it falls); --prepared: Practical and the prepared score of our last move at the BAD
//                  ends, read from Practical's reports (--practical, the study's batch folders) or asked at depth 7 with the
//                  study's flags into --dir: THE PLAYERS (prepared decent, ends.prepared 52: extend or say the plan), THE POSITION
//                  (both bad: an earlier deviation); a SUMMARY line with the count at 48, 50, 52 and 54; audit.json's untouched apart
//   endcard      --chapter C --line "<line to and with a move of ours>" [--line …] | --line "<subtree>" --all  --cache DIR
//                  [--sf-cache DIR] [--last 4] [--nodes N] [--no-sf] [--no-measure] [--no-maia] [--offline] [--explorer ADDRESS]
//                  [--practical X.json|folder] [--no-batches] [--ask --dir W [--depth 5] [--ort-node DIR]] [--json] [--out c.json]
//                  (PLAN.md §5.314; rules.md section 3, a line's end is judged): writes nothing to the study. One card a line end
//                  (a drilled end, a move a line goes on from, one in a comment's clickable line, or one not in the study yet:
//                  "what if it ended here"; --all: every drilled end below --line): rarity; the score, equal Elo, Practical,
//                  ChessDB and Stockfish after our last moves; sharpness, difficulty; the replies and one plan or many (oneplan);
//                  his misses; the same reply met elsewhere; captures, threats and a storm left open; what ending here takes out
//                  and what going on adds; how good the evidence is. Facts for a session: no verdict, no rank, and judge and grow
//                  do not read it. UNVALUED in place of a value Practical says is not to be read. Practical is read from the kept
//                  reports (.json and .json.gz); --ask asks what none has, one search a position with the app's rows, into --dir
//                  as endcard_out.json (keep it in the batch's folder: the next card reads it)
//   oneplan      the same flags: the replies' part of the card alone: each likely reply (5% or more, as the explorer panel weighs
//                  them, and those the chapter shows) with its likelihood, the chapter's answer, the best answers; how many of
//                  them one move of ours answers, by Practical and by Stockfish apart; the likely replies with no answer
//   storms       --chapter C [--line "<moves>"] [--all] [--json] [--out storms.json] [--sf [--sf-cache DIR] [--nodes N]]
//                  (PLAN.md §5.258; his rule of 2026-12-06): every end of a drilled line where an opponent's pawn is in contact
//                  on our castled wing (against our pawn on the wing's files, either can take; or a pawn attacking a piece of ours
//                  in front of the king; rammed pawns are a blockade), each comment line from it SETTLED (no contact left at its last position)
//                  or STILL IN CONTACT, EXPLAINED (a sentence of the end's comment: a word of taking or blockading and a square
//                  on our wing), and CONTACT SETTLED, EXPLAINED or OPEN; COMING (a pawn one move from contact) as a note; --sf
//                  the eval at each end with contact; --all the quiet ends; his alternatives and untouched left out, as in ends
//   misses       [--chapter C] [--since YYYY-MM-DD] [--all] [--json] [--out m.json] (PLAN.md §5.250; his word of 2026-12-03):
//                  writes nothing to the study. The chapter's moves of ours he gets wrong in repertoire training, from every
//                  device's progress/ (the review grades of its move cards; the storm and the idea cards not read): missed/reviews,
//                  lapses (a miss after a 3 or 4), the last five grades, the last miss, what he played instead, and where audit.json's
//                  idea deck has the position (card N, line of N, not in the deck); listed: missed 2+ times and in a third of its
//                  reviews, or forgotten 2+ times and missed in a tenth; --all every reviewed move; no --chapter: deck.chapters, else all
//   siblings     --chapter C [--line "<moves>"] [--cache DIR [--offline]] [--sf [--nodes N] [--sf-cache DIR]] [--ask --dir W
//                  [--ort-node DIR]] [--practical X.json|folder] [--no-batches] [--out s.json] (PLAN.md §5.243; his rule of
//                  2026-12-01): writes nothing. Siblings: at a position with Black to move, the replies with an answer of ours
//                  (drilled or a comment line's) grouped by it; each reply outside the largest group against the group's move:
//                  TRANSPOSES, SAME MOVE POSSIBLE (Practical 3 or less apart), BETTER BY N, NOT PLAYABLE (illegal; --sf: 1.00
//                  behind or losing), NOT MEASURED; the games after the reply; the comment's reason (how it was read). Twins:
//                  positions of ours in two lines with our pieces alike and Black's set-up near (2 pieces, 1 pawn, more in common
//                  than apart), met with different moves. Practical from the reports kept (--practical, the study's batch
//                  folders unless --no-batches), --ask asks the rest at depth 7; ranked for the coordinator, counts at the head
//   lf           audit.json written with LF line ends, nothing else changed (check names CRLF; PLAN.md §5.243)
//   pools        [--chapter C …] [--max N] [--cache DIR] [--json] [--out p.json] (PLAN.md §5.261): writes nothing. The route
//                  pools of §5.260 as the app finds them (its own index and findPools, over every repertoire study of the
//                  study's side, named in the head): each pool's meeting and routes (own moves, where each leaves the others);
//                  the lines that end at a position drilled elsewhere but do not pool, and why (OVER THE MAX, SHARED MOVE,
//                  PAUSED); the copies (positions continued in two places, continuedTwice's grouping, shown where they meet):
//                  each order as a route if cut at the meeting, and the home proposed (the most of his or the quickstarter's
//                  moves below, else the one whose other orders all pool, else the most played order in --cache's explorer
//                  answers, never asked, else the first), the rule said; --max: settings.json's train.routePoolMoves, else 2;
//                  a SUMMARY line first (lines, routes, drilled ways, pools, pooled cards, copies, routes over the max);
//                  each pool's ways (§5.262): the drilled way first (route 1), then the routes, each with its share of the
//                  walks: by the games from --cache's explorer answers (never asked), else in equal turns, the reason said
//   alternatives --chapter C [--line "<moves>"] [--from-move N] --cache DIR [--sf-cache DIR] [--nodes N] [--practical-gap P]
//                  [--sf-gap S] [--practical-depth 1|3|5|7] [--dir W] [--json] [--out F] (PLAN.md §5.284; his word of
//                  2026-12-13): writes nothing to the study. Positions of ours on the drilled lines from move N (7, audit.json's
//                  alternatives.fromMove) reached 1 in 5,000 or more where another move is about as good as ours: Stockfish
//                  (sf19 at 1,000,000 nodes) within 0.15 (alternatives.sfGap) and Practical (the study's flags, depth 5, into
//                  --dir) within 2 (alternatives.practicalGap); a move he played there in training (misses) weighed whatever
//                  Stockfish's order, HIS MISS, listed first. Each: SAME PLAN or OTHER PLAN (our next three moves in each
//                  branch as piece and square, two shared or a transposition; the alternative's after the chapter's replies
//                  where legal, our moves the chapter's once it transposes, else ChessDB's best, else Stockfish's), Black's
//                  likely replies after it (10%+, or reached 1 in 5,000, and Stockfish's own) against the same reply after
//                  the main move (else the main move's value): ONLY AGAINST ONE ORDER at 0.30+ worse; the verdict PROPOSE (the
//                  line as it would be added), NO: NOT EQUAL, NO: OTHER PLAN, NO: ONLY AGAINST ONE ORDER. --json: the PROPOSE
//                  as notes for chapter-diff --review --notes (a question at the main move; his misses high). --sf is accepted
//                  and changes nothing (Stockfish always runs). Exit 0, 2 on a stop
//   grow         --chapter C --line "<the position where we move>" --dir W --cache DIR [--sf-cache DIR] [--ort-node DIR]
//                  [--system NAME] [--cut "<a line to and with a move of ours>" …] [--force "<line> => <move>: <reason>" …]
//                  [--prefer "<line> => <move>: <reason>" …] [--plan plan.json] [--minutes N] [--positions N] [--batch 24]
//                  [--depth 10] [--rounds 6] [--no-judge] [--fresh] [--explorer ADDRESS] [--reuse-from DIR …] [--no-reuse]
//                  [--reuse-days 14] [--thin 20] [--deep-like "<the existing system's line with its move>"] [--deep-floor N]
//                  [--after <an earlier decision's work folder or ops.json> …] [--explore-out sharp.pgn] [--keep-below]
//                  [--regrow] [--no-deep-like "<reason>"] [--deep-like-from <checkout>] [--deep-like-chapter <[study id/]chapter id>]
//                  Deep by default (PLAN.md §5.308, the owner, 2026-12-21): where another system is played at the root (a
//                  different move of ours from its position, in any repertoire or trial chapter of the side in any study of
//                  the data repo, by any move order; a move --cut counts), the tree is grown as deep as the one with the most
//                  below it, as with --deep-like, said in grow.md's head; --no-deep-like "<reason>" opts out (the reason in
//                  grow.md). --deep-like reads its line in any such chapter (the grown chapter first, else the one with the most
//                  below it; --deep-like-chapter names the chapter), --deep-like-from in another checkout's studies. grow.md's head checks the depth reached by compare's tolerance (DEPTH NOT
//                  MET a finding) and says where reply shares past the games are Maia's alone.
//                  --regrow: below the root's move (the study's one move there, or a branch given by --force) only his
//                  discussed moves are kept (judge's meaning, §5.258: corrections.md, audit.json's exceptions or width.keep,
//                  a review list he answered); every other move below is grown again by the rules, his named in grow.md.
//                  A root with one move of ours (no choice) is grown on below that move, kept (forced), as below a choice's
//                  branch given by --force; --cut it to grow another in its place (§5.296). --keep-below: what stands below
//                  the branch or that move stays drilled as it is, his comments with it, and the tree only adds to it.
//                  A note of another order into the root keeps leading there, to the system, taking no subtree (§5.305);
//                  --line at an order that ends in a note stops, naming the note and the --line/--cut to give there
//                  A row Practical does not read (UNVALUED) competes on what it said, never dropped; Maia's re-ask feeds the
//                  rules; within 3 of the top ChessDB's best by 15 cp (10 at 0.00 or under, grow.cdbTie) breaks the tie;
//                  LOST ROW names a row a call never said why it did not take (PLAN.md §5.307, the owner, 2026-12-21).
//                  No row, or a row not read near the top: Practical with Maia's replies (--maia-only) first; a move that still
//                  rests on the engines alone is ENGINE ONLY, or SHARP where the position passes the test (an only move,
//                  1.00+ ahead of the second; a check, capture or promotion 0.50+ ahead; in check: audit.json's grow.sharp
//                  only, tactic); --explore-out writes the SHARP and ENGINE ONLY positions, in the tree and in comment lines, as
//                  one PGN for cdbexplore (his rule of 2026-12-16: "practical eval should have more weight than raw Stockfish").
//                  With --keep-below, a kept line that ends on the opponent's move is ended on ours by the same rules, or named
//                  in grow.md's head with why not (engines only, no game, the budget; §5.309). ChessDB's answers an exploration
//                  made stale are dropped before the run, as moves does; a value of Maia's re-ask is set against another row's
//                  on Maia's run, never against Practical's own.
//                  --after: grown on the study with that decision's ops applied first (apply both, in that order): its
//                  moved orders are seen by this run's cuts, and its root is judged again on the result of both (a reply it
//                  left in a comment that is now to be drilled is drilled to the answer the comment gives; one with none, a
//                  finding). grow.md's "Earlier decisions" says what; grow.md also says when a decision should have had it.
//                  deep mode (the owner, 2026-12-16): grown as deep as the existing system (the median reach of its drilled
//                  line ends; --deep-floor: 1 in N), a reply's share Maia 3's likelihood where the games after our move are under
//                  --thin, drilled whole to that depth; grow.md's Depth section sets both trees' line ends side by side.
//                  Then the move bar (§5.309): line ends carried on by their most played reply alone, as few as bring the
//                  median line end within compare.depth.moves of the other's; where the reach bar forbids it, said at once.
//                  a system's subtree grown under the audit's own rules (PLAN.md §5.289), writing nothing to the study: from the
//                  position where we move, our move by the close-call rules (Practical d5 over the panel's rows; the rows within
//                  3 at depth 7 and Stockfish, side by side; ChessDB's best where Practical's top is UNVALUED; at depth 7 a plan
//                  move first, kept within 3 (the top included) where no engine has a row near the top 0.30+ above it; a pick
//                  on under 10 games gives way to the best on 20+ (the thin bar) within 3, else on 50+ (ASK 3+ under); where both engines are
//                  0.30+ for a row within 3, Practical's best of the rows they do not have 0.30+ under it; a transposition, the
//                  siblings' move kept within 3; the screen's FLAG settled at Practical; PLAN.md §5.289, 2026-12-16), the
//                  replies from the games after it by the judge's shares (2%+ reached at the lowest bar; a likely rarer reply with
//                  our move alone, and a narrow one too where the limits decide, PLAN.md §5.316), the most
//                  reached first, one node a position whatever orders reach it. Then the judge in this process (inventory, measure, walk, judge --check on the ops applied in
//                  memory): the tree whole, then the result as written, as often as it names a reply to drill; three or more
//                  single-move branches at a position extended by their most played reply, the most reached first, until two
//                  are left; a line end that scores badly carried on by its likeliest reply and each of 20%+. A move into a
//                  position the study continues from ends its line with one note. --reuse-from: other systems' work folders
//                  (their kept grow reports, and the study's batch folders', reused by practical.ts --reuse; --no-reuse none). --cut: what the system replaces (a note
//                  that led into it takes its subtree whole, comments and all). --force: the system's own move; --prefer: a plan
//                  move, kept within 3; each with its reason, kept in calls.json. --plan: the same as a file ({ "cut", "force",
//                  "prefer": [{ "at", "move", "reason" }], "sentences": { "<line with our move>": "text" } }). --minutes,
//                  --positions: a budget (it stops with the most reached part done; run again to go on from W/tree.json).
//                  Risk (risk.ts; the owner, 2026-12-15 and 2026-12-16): each move read reply by reply (the common replies:
//                  10%+, or 5%+ reached at the lowest bar; the worst, the spread, how many under 50%), never on the games' raw
//                  score after one move. At the choice, on Practical's depth 7 after each reply: within 3 of Practical's pick
//                  a move whose worst common reply is 3+ above the pick's, itself under 50, is taken (the safer move, RISK);
//                  a plan move, a transposition or the siblings' move clearly riskier than a row near the top is not kept;
//                  outside 3, ASK where a candidate within 5 is clearly safer; TRAP names an edge resting on one reply.
//                  Once grown: each reply's score backed up through the lines below it (each node's deep), the worst-case
//                  line, UNDER 50 (a common reply under 50 after preparation), RISK UNPROVEN. The numbers: audit.json's
//                  grow.risk.
//                  Writes W/tree.json, ops.json (for apply), calls.json (every choice: its rule, numbers, risk at the choice
//                  and at depth, the worst-case line, flags CLOSE/ASK/FLAG/SIBLING DIFFERS/RISK/RISK UNPROVEN/UNDER 50/TRAP), grow.md, grow.json, judge-check.txt, grow-parts.txt (where the time went), W/practical/ (the
//                  reports, kept for judge --practical, ends --prepared, siblings and compare). Exit 0; 1 with a finding (a target the judge still misses, a
//                  budget's stop, a note dropped, lint); 2 on a stop (the local explorer, ChessDB's rate limit, usage)
//   compare      --chapter C --system "Name=<checkout>[#<study id>/<chapter id>]" … --at "<the line where we move>" … --cache DIR [--practical X.json|folder]
//                  (#…: that system read in another study's chapter, its cost against the first not counted; PLAN.md §5.308)
//                  [--ask --dir W [--ort-node DIR]] [--judged "Name=judge.json"] [--deep "Name=eval.txt"] [--deck-check
//                  "Name=check.txt"] [--first 10,20] [--sf] [--thin 20] [--out compare.md [--json]] (a win rate on under --thin games: THIN, read by nothing)
//                  [--bands default|"name=all|ratings|speeds@ratings[|<explorer>];…"] (by rating band and speed: our move raw ±SE
//                  and at equal Elo at each decision and the first N positions, and where the systems' order changes)
//                  the systems' moves at one position read from one Practical search over them all, named under the table; none
//                  has them all: NO ONE SEARCH, nothing shown, exit 1, and --ask asks one (PLAN.md §5.310);
//                  systems on whole subtrees (PLAN.md §5.289), writing nothing to the study: each system a checkout (the study
//                  as it stands first; a scratch clone with a system's ops applied for each other), each decision a position
//                  where we move. A column a system: our move there with Practical d5/d7, the prepared score, its own score in
//                  the games, ChessDB (Stockfish with --sf); after preparation (each reply's score backed up through the
//                  system's moves below it, on the reports kept) its score at depth, its common replies (the worst, the
//                  spread, how many under 50%) and the worst-case line; the positions of ours below it, and over the first 10
//                  and 20 by reach (every order, each position once) our move's Practical d5, prepared score and games' score
//                  weighted by reach, the common replies under 50% and the worst common reply and the spread; the line ends under the bar (audit.json's ends); the judge's drilled replies, hard / mid (--judged: a
//                  round's judge file); the deep score (--deep: deeprep eval's output); and against the first system the
//                  positions of ours that go (his among them), his original file's moves and comments that go, and the deck
//                  check's lines that differ (--deck-check: each system's `check --deck` output). Practical from kept reports;
//                  --ask --dir W asks what none has. Depth (PLAN.md §5.308): each system's line ends below each decision (their
//                  count, reach median and 10th percentile by the games, by Maia where thin, move numbers median and deepest);
//                  two systems whose median reach is more than audit.json's compare.depth.reach (2) times apart, or whose
//                  median line end is more than compare.depth.moves (1) moves apart, are DEPTH UNEQUAL: the theory rows read
//                  NOT COMPARABLE, and the words under the table name the shallower and the grow --deep-like command for it.
//                  Exit 4 on DEPTH UNEQUAL (no verdict); else 1 while a number is missing; else 0
//
// Alternatives (PLAN.md §5.283, §5.284): two moves of ours at one node are one choice in the app, the first variation the main
// move. Every command that reads what is drilled (inventory, difficulty, judge, ends, siblings, pools, lint, moves, screened)
// reads every branch as drilled, its replies judged by the same rules as the main move's; moves' TWO and check's count leave
// a choice's own branches out, siblings read a reply met with a choice as playing each branch, apply refuses to take one out.
// The older "[ALTERNATIVE]" mark (§5.255) still reads as not drilled, for an old file.
//
// --explorer ADDRESS|lichess|local:ID: the explorer every command here asks (PLAN.md §5.232), from
// this flag, else the environment variable REPWORKS_EXPLORER, else audit.json's "explorer", else
// Lichess's. An address is the owner's local index (q_extension's `explorerdb serve`, e.g.
// localhost:9337): no token, no limiter; its /info is asked first and the command stops if it does
// not answer, as it does when the server stops mid-run (never Lichess in its place). local:ID reads
// that index's answers from the cache alone. A local index records no ratings: what needs them says
// "not available from the local index". Its answers are cached under keys of their own.
// --cache is a scripts/practical.ts cache folder (the explorer's and ChessDB's answers, shared with
// Practical); the Lichess token is read from LICHESS_TOKEN; --offline asks nothing and lists what
// the cache lacks. --max-age DAYS: how old an explorer answer may be (90). Stockfish runs on one
// thread for a fixed number of nodes, so a number is the same on every run and machine: for screen
// and lines --sf the repo's own Stockfish 19 with its full net (node_modules, after npm ci); for
// difficulty the vendored Stockfish 18 lite, whose scores the owner's class limits were set for.
// --engine sf19|lite18|native asks another (native: the binary STOCKFISH names); --sf-cache DIR
// keeps the answers, by the engine's build, the position, the nodes and the lines asked
// (engine.ts `answerKey`), and cache-pull/cache-push --sf-cache keep them between sessions.
//
// One session writes to a study at a time: `apply` (and chapter-diff.ts --review) refuse without
// the lock this checkout took. After an exploration of ChessDB (cdbexplore, q_extension), a cached
// ChessDB answer older than it is stale: `practical`, `close-calls` and `chessdb` drop those from
// the cache folder before they ask. (PLAN.md §5.220.)
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createHash, randomInt } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeSync } from 'node:fs';
import { appendFileSync, renameSync, writeFileSync } from '../fsretry.ts';
import { availableParallelism, homedir, tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { Chess, type Position } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSan, parseSan } from 'chessops/san';
import { isNormal } from 'chessops/types';
import { parseUciMove, standardUci } from '../../src/core/chess/uci.ts';
import { maiaEloFor } from '../../src/core/maia/encode.ts';
import { chapterPath, classifyPath, reviewDir, reviewListPath } from '../../src/core/data/layout.ts';
import type { CompactExplorer } from '../../src/core/explorer/providers.ts';
import { fenKey, practicalValued, type ChessdbAnswer } from '../../src/core/explorer/search.ts';
import { parseChapterFile, parseGames } from '../../src/core/pgn/parse.ts';
import { chapterFileText } from '../../src/core/pgn/write.ts';
import { playedLines } from '../../src/core/repertoire/lines.ts';
import { freshId } from '../../src/core/study/ids.ts';
import { header, type Chapter, type MoveNode, type RootNode, type StudyMeta } from '../../src/core/study/model.ts';
import { answerOf, newestFirst, parseReviewList, positionKey, reviewCard, type ReviewList } from '../../src/core/study/reviewList.ts';
import { writeStudyMeta } from '../../src/core/study/studyMeta.ts';
import { lineText as lineTextFrom } from '../../src/core/study/search.ts';
import { startPosition } from '../../src/core/study/tree.ts';
import { givenUpAt, pointsGivenUp } from './sacrifice.ts';
import { answeredEach, shownUnderWords, type AnsweredList } from '../chapter-diff-lib.ts';
import { gitSources, movedBy, type ChapterHistory } from '../chapter-diff-net.ts';
import { commit as treeAt, git, openSide, readStudy, revParse, worktree, type Side, type StudyAt, tryGit } from '../data-repo.ts';
import { maia as askMaia, releaseMaia, useModel } from '../ideas/maia.ts';
import { readTree } from '../read-tree.ts';
import { readProgress } from '../../src/core/progress/files.ts';
import { deckPositions, listed, missesOf, missesText, moveCard } from './misses.ts';
import { lostBranches, studyChoices, twoMovesNotChoice } from './studychoices.ts';
import { ALT_DEFAULTS, altScanNotes, altScanText, scanAlternatives, type AltPorts } from './altscan.ts';
import { drilledAndShown, otherThanDrilled } from './shown.ts';
import { wordFindings } from './words.ts';
import { engineCallsUnder, engineCallsOf, engineMovesIn, engineReading, lostRowsIn } from './engineonly.ts';
import { folderList, KEEP_DAYS, pull, pullStockfish, push, pushStockfish, SF_KEEP_DAYS, STORES } from './cachestore.ts';
import { COMPACT_BYTES, compactedText, compactStore, filterLines } from '../cachefile.ts';
import { checkComment, checkText, count, countsText, mistakeMark, moveFacts, replyWeights, NODES as CLICK_NODES, noCounts, RULE_KINDS, settingsText, standsAsIs, sweepReport, wonAgain, writerWords, type CommentCheck, type Deps, type SweepComment, type Whose } from './clickables.ts';
import { closeCallPositions, closeCalls } from './closecalls.ts';

const bareSan = (s: string) => s.replace(/[+#!?]/g, '');
import { costIndex, costOf, costText, ownerMoves } from './cost.ts';
import { commentInventory, commentPositions, graftComments, measureWithComments, withChapter } from './commentlines.ts';
import { frontiersOf, NEXT_PLIES, walkBeyond, type Beyond } from './beyond.ts';
import { measureOn, noteEnds, noteTargets, lineEndsOf, placesOf, placeText, WINDOW, type NoteRecord, type Place } from './notes.ts';
import { positionKeyOf, type PositionKey } from '../../src/core/chess/positionKey.ts';
import { createMeasure, ENGINE, GUIDE_REACH, GUIDE_SHARE, HARD_REACH, HARD_REACH_BEFORE, hardestAfter, lowestBar, MID_REACH, NODES, PRACTICAL_REACH, ratedText, rateLine, rateSubtree, setHardBar, setPracticalBar, type MoveRow, type ReplyRow } from './difficulty.ts';
import { discussedOf } from './discussed.ts';
import type { DeviceEvent } from '../../src/core/progress/replay.ts';
import { contactText, stormEnds, verdictOf, type StormVerdict } from './storms.ts';
import { buildOf, cpOf, createEngines, enginesText, pawns, quitAll, reusablePool, winPct, WON_CP, type EngineKind } from './engine.ts';
import { inventory, inventoryText, narrowInventory, oneIn, pastSafe, pastText, PositionMap, positionsNeeded, reachStamp, reachVia, splitPast, type Inventory, type PastPosition, type Row } from './inventory.ts';
import { deepenedIn, depthIn, proofLine, notInChapterReach, walkFloor, behindText, flagAdvice, judgeCheck, checkCuts, judgeCheckText, judgeRows, judgeWord, LIKELY_ONE_IN, linePlaces, movesAhead, nameClickables, judgeRowText, rejudgedText, screenMark, shownVerdict, standsLines, widthCount, widthCountText, widthFloor, widthReason, widthWalk, widthWords, limitsText, WIDTH_DEFAULT, WON_TEXT, type AboveReply, type CheckedComment, type JudgeRow, type Limits, type PracticalPosition, type ScreenRow, type WidthRule } from './judge.ts';
import { behindRows, depthRow, depthText, EXPLORE_NAME, EXPLORED_DAYS, exploreDir, exploredLately, exploredTable, exploreName, explorePgn, exploreReport, exploredAreasOf, explorations, linePgn, linesPgn, ourPositions, parseExploreState, parseLog, parseRecord, SHALLOW_PLIES, staleFilter, type DepthRow, type ExploredArea, type ExploredChapter, type ExploreState } from './explore.ts';
import { archiveText, batchesTable, correctedOf, flagsText, ledgerRows, listsTable, nextItems, regionsIn, regionStand, regionTexts, subtreeTable, suggestedOrder, tallyOf, writeRegions } from './ledger.ts';
import { chessdbCountsText, decidedBy, flagKey, GAMES_DISAGREE, gamesHeadText, lineFenKey, mergeFlags, moveRows, movesMarkdown, movesText, moveWho, moveWriter, namedIn, NEAR_REACH, practicalPositions, PRACTICAL_GAP, REUSE_DAYS, reuseWords, SCREEN_DEPTH, screenPositions, screenRead, SIBLING_GAP, siblingRead, toDepth7, toSettle, type DisagreeBars, type MoveFlag, type MoveSource, type PracticalSummary, type SiblingMove } from './moves.ts';
import { alternativesTakenText, changedMovesAll, coverage, moveId, screenedText, type ChangedMoves, type OurMove, type ScreenedMove } from './since.ts';
import { parseSteps, stepsReport } from './steps.ts';
import { blanked, keptPart, linesStand, lintComment, lintLength, lintMarks, lintPriorities, lintSize, lintSummaries, lintSummaryLines, positionWords, standsMatch, startPly } from './lint.ts';
import { createLookups, FILTER, nodeHttp, planText, type Lookups } from './lookups.ts';
import { chessdbInFlightFromEnv } from '../practical-lib.ts';
import { EXPLORER_ENV, explorerSetting, NO_RATINGS, openSource, sourceKey, sourceText, type ExplorerSetting, type ExplorerSource } from '../explorer-source.ts';
import { forgetLock, heldHere, LOCK_HOURS, lockPath, lockStand, lockText, lockWords, markScratch, rememberedLock, rememberLock, scratchDirtyWords, scratchOf, scratchWords, type Lock } from './lock.ts';
import { applyOps, behind, isSessionCommit, merge3, type CommitInfo, type Ops } from './ops.ts';
import { rejudgeSubtree, withSubtree } from './rejudge.ts';
import { scanText, stops } from './scan.ts';
import { continuedAt, systemTest, systemTestText, type SystemTest } from './systemtest.ts';
import { singleBranches, SINGLES_FINDING, singlesText } from './singles.ts';
import { gateText, gateTotals } from '../local-gate.ts';
import { closeFetch, endOwnRuns, exitWhenWritten, guardEarlyEnd, inOrder, runOwn, stepNoted, wordsText } from '../exit.ts';
import { shownInSentence } from './sentence.ts';
import { homeFlag, pathFrom, scrubPaths, shownPath } from './paths.ts';
import { ENDS_DEFAULT, endRows, endRowText, endsSummary, lineEnds, preparedReading, scoreOf, summaryText, type EndRow, type EndsRule } from './ends.ts';
import { practicalBook, readReports, readable, searchesAt, type PracticalBook } from './practicalread.ts';
import { choiceOf, likelyReplies, LIKELY, movesToTry, moveThere, numbered as moveNumbered, onePlan, onePlanText, ONE_PLAN_WORDS, practicalBest, engineBest, replyText, type EngineRow, type PlanReply, type Stands } from './oneplan.ts';
import { cardJson, drilledAnswers, END_CARD_HEAD, endCardText, evidenceOf, familiarAt, settledAt, type EndCard, type EndStep } from './endcard.ts';
import { untouchedAt, untouchedPaths } from './untouched.ts';
import { alternativesText, dropAlternatives, type AlternativeLine, type Alternatives } from './alternatives.ts';
import { LOSING_PAWNS, rankSiblings, SAME_GAP, sfKey, siblingAsks, siblingMoves, siblingPositions, siblingCounts, siblingFindings, siblingText, recaptureText, inLine, TWIN_RULE, twins, twinText } from './siblings.ts';
import { fetchAll as fetchAllOf, partSteps, partsText, sumParts, ticking, type Part } from './parts.ts';
import { poolsReport, poolsText, type PoolsIn, type PoolsReport } from './pools.ts';
import { applied, assignPaths, callsOf, canonical, cutAndReroot, drillFromComment, endLeft, keyAfter, newOrphans, withEnds, GROW_DEFAULTS, growSettings, lineOfPath, newTree, onBranch, onStanding, positionAt, treeLines, treeReplies, withLines, withMore, writtenAt, type GrowNode, type GrowReply, type GrowTree, type ReportCandidate, type TreeLines } from './grow.ts';
import { CONFLICT_DEFAULTS, conflictOf, enginesGap, prepared, RISK_DEFAULTS, refutedBy, riskOf, worstLine, worstLineText, type PreparedNode, type ReplyValue } from './risk.ts';
import { beforeOf, eloRead, eloText, type EloRead } from './equalelo.ts';
import { bandMovesText, bandOrderText, bandText, parseBands, type Band, type BandCell } from './compare.ts';
import { keptScreens, keptScreensAround } from './kept.ts';
import { compareTable, deepScore, oneSearch, searchText, depthNotice, depthOf, depthPairs, depthText as systemDepthText, depthUnequal, DEPTH_TOLERANCE, firstText, judgeCounts, oursIn, positionsBelow, riskOver, THIN_GAMES, weighted, type DecisionCell, type OurPosition, type SystemColumn } from './compare.ts';
import { otherSystem, systemAtText, systemsAt, type SystemAt, type SystemSource } from './systemsat.ts';
import { aimFloor, carryOn, decide, deepEnds, growLoop, lineEndNodes, lineEnds as systemLineEnds, narrowStep, notedFens, treeNoted, pastGamesText, reachBelow, reachPastGames, riskAfter, siblingsAfter, spreadOf, spreadText, type Decided, type GrowOpts, type GrowPorts, type LineEnd, type PastGames, type PracticalAsk, type Reading } from './growrun.ts';
import { studiesFromFiles } from '../../src/core/repertoire/files.ts';
import { DEFAULT_ROUTE_MOVES } from '../../src/core/train/pools.ts';
import { parseSettings, SETTINGS_FILE } from '../../src/core/train/settings.ts';
import { lineMarksOf, markLines } from '../../src/core/train/paused.ts';
import { combineIndex, indexChapter } from '../../src/core/repertoire/index.ts';
import { Replay } from '../../src/core/progress/replay.ts';
import { DEFAULT_PARAMS } from '../../src/core/progress/fsrs.ts';
import { copyRef, copyText, sourcePath, withCopy, type CopyRecord, type CopySpec } from './copied.ts';
import { auditStatePath, auditStateText, isArchive, deckStand, resultsText, type Result, ledgerPath, parseAuditState, practicalArgs, rulesTooLong, type AuditState } from './state.ts';
import { notesOf, whoseReader, type CopySource, type Opened } from './whose.ts';
import { gateOf, gatePaths, gateWords, hisWordNote, withHisWord, type Gate, type GateCommit, type HisWord } from './gate.ts';
import { listStand, statusOf, statusText, type Next } from './status.ts';
import { wentNowhere, wentNowhereTexts } from './deps.ts';
import { chapterName, clickableLines, continuedTwice, continuedTwiceAt, findChapter, isTransposeNote, lineKey, lineOf, lineStamp, lineStamps, nodeAtSans, ownerCheck, readingNotes, sansOf, sideOf, studyStamp, subtreeCounts, theirLeaves, transposeNotes, twoMoves, visits, type NoteHomes, type TreeNode } from './study.ts';

const USAGE = readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//   ')).map((l) => l.slice(3)).join('\n');
const BOOLEAN = new Set(['no-reuse', 'prepared', 'no-batches', 'ask', 'deck', 'offline', 'check', 'dry-run', 'sf', 'help', 'json', 'all', 'fresh', 'again', 'push', 'no-push', 'no-fetch', 'no-sweep', 'no-depth', 'findings', 'no-practical', 'no-practical-screen', 'chessdb-ask', 'chessdb-offline', 'games-ask', 'drop-notes', 'drop-alternatives', 'no-judge', 'keep-below', 'regrow', 'below', 'off', 'no-sf', 'no-measure', 'no-maia']);
const [command, ...args] = process.argv.slice(2);
/** The usage lines of a command that name a flag: what to give it, for a flag given with no value. */
function usageOf(cmd: string | undefined, flag: string): string {
  const lines = USAGE.split('\n');
  const at = lines.findIndex((l) => cmd !== undefined && new RegExp(`^ {2}${cmd.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(l));
  if (at < 0) return '';
  const own = [lines[at]!];
  for (let k = at + 1; k < lines.length && /^ {3,}/.test(lines[k]!); k++) own.push(lines[k]!);
  const hit = own.filter((l) => l.includes(flag));
  return hit.length ? `: ${hit.map((l) => l.trim()).join(' / ')}` : '';
}
const flags = new Map<string, string>();
/**
 * A command stopped by `fail` (exit 2): thrown to the top, where the ending lets go of what the command opened, in order,
 * before Node ends (the batch h2-apply-2026-12-16: `grow` refused a root on his PC, and process.exit() with its explorer's
 * sockets still open ended each run in Node's "Assertion failed: !(handle->flags & UV_HANDLE_CLOSING), file
 * src\win\async.c, line 76", exit 127). Its words are out already. A catch that reads an error as "none" lets it through.
 */
class Stop extends Error {}
/** Set once a command runs: before that nothing is open, and a stop exits at once. */
let commandRunning = false;
let stopped = false;

const plain: string[] = [];
/**
 * The flags that name a list of files (or moves): given several times, the values add up, as a comma
 * list does. Git Bash on Windows converts a path that is a whole argument and leaves a comma list's
 * later paths unconverted (2026-11-30): one path a flag there (PLAN.md §5.238).
 */
const LISTS = new Set(['practical', 'screen', 'ops', 'clickables', 'judge', 'candidates', 'stands']);
/** Flags given several times whose values hold commas (a line with its reason, PLAN.md §5.289): kept apart by a line break (`manyOf`). */
const MANY = new Set(['cut', 'force', 'prefer', 'system', 'at', 'judged', 'deep', 'deck-check', 'reuse-from', 'after']);
for (let i = 0; i < args.length; i++) {
  const a = args[i]!;
  if (!a.startsWith('--')) plain.push(a);
  else if (BOOLEAN.has(a.slice(2))) flags.set(a.slice(2), 'true');
  // A flag with no value says what it takes, by the command's own usage lines (the batch apply-queue-2026-12-20: `lint
  // --notes` with no file ended in a ReferenceError, `fail` called before its state was set).
  else if (args[i + 1] === undefined || (args[i + 1]!.startsWith('--') && !BOOLEAN.has(a.slice(2)))) fail(`${a} takes a value${usageOf(command, a)}`);
  else {
    const name = a.slice(2);
    // A `~` the shell left (a quoted value) is the home folder here too (paths.ts `homeFlag`).
    const value = homeFlag(args[++i]!);
    // `cost` takes several lines (§5.310), and so do `endcard` and `oneplan` (§5.314); every other command one, the last given.
    const many = MANY.has(name) || ((command === 'cost' || command === 'endcard' || command === 'oneplan') && name === 'line');
    flags.set(name, many && flags.has(name) ? `${flags.get(name)}\n${value}` : LISTS.has(name) && flags.has(name) ? `${flags.get(name)},${value}` : value);
  }
}


function fail(message: string): never {
  // Written synchronously (a pipe is asynchronous on Windows): the words are out whatever follows.
  writeSync(2, `${scrubPaths(message)}\n`);
  if (!commandRunning) process.exit(2);
  stopped = true;
  throw new Stop(message);
}
// Every line printed with its paths relative or from ~ (§5.243): a batch keeps what a command prints.
const say = (s = '') => process.stdout.write(`${scrubPaths(s)}\n`);
const note = (s: string) => {
  stepNoted(s);
  return process.stderr.write(`${scrubPaths(s)}\n`);
};
const need = (name: string): string => flags.get(name) ?? fail(`--${name} is needed\n${USAGE}`);
const num = (name: string, fallback: number): number => {
  const v = Number(flags.get(name) ?? fallback);
  if (!Number.isFinite(v)) fail(`--${name} takes a number`);
  return v;
};

/** GAMES DISAGREE's bars (§5.259): --games-disagree P,G,Z for one run, else audit.json's screen.gamesDisagree, else the defaults. */
function disagreeBars(state: { screen?: { gamesDisagree?: Partial<DisagreeBars> } }): DisagreeBars {
  if (flags.has('games-disagree')) {
    const n = flags.get('games-disagree')!.split(',').map(Number);
    if (n.length !== 3 || !(n[0]! > 0) || !(n[1]! >= 1) || !(n[2]! >= 0)) fail('--games-disagree P,G,Z: points above 0, games 1 or more, standard errors 0 or more (e.g. 1,100,2)');
    return { points: n[0]!, games: n[1]!, z: n[2]! };
  }
  return { ...GAMES_DISAGREE, ...(state.screen?.gamesDisagree ?? {}) };
}

// Whose a move is, read by the module chapter-diff.ts --net reads it with (whose.ts, PLAN.md §5.310).
const { commitsOf, historyOf, chapterAtOf, maybeState, ownerFiles, copyChapterAt, copySourcesOf, whoseMoveOf } = whoseReader({ note: (t) => void note(t), stop: (m) => fail(m) });

function open(): Opened {
  const arg = plain[0] ?? fail(`a data repo checkout is needed\n${USAGE}`);
  let side: Side | undefined;
  try {
    side = openSide(arg);
  } catch (e) {
    fail(e instanceof Error ? e.message : String(e));
  }
  if (!side) fail(`${arg}: not a data repo checkout, or <checkout>@<rev>`);
  try {
    const study = readStudy(side.tree, side.where, need('study'));
    const o = { side, study, sid: study.meta.id };
    applyBars(o);
    return o;
  } catch (e) {
    fail(e instanceof Error ? e.message : String(e));
  }
}

/** Where each bar of this run came from (PLAN.md §5.240, §5.312), for the judge's head. */
const barsFrom = { hard: 'the default', practical: 'the default' };

/**
 * The bars for this run: the hard bar (§5.240, `--hard-bar N`, audit.json's `bars.hard`) and the reach under which Practical's
 * 5+ decides nothing (§5.313, `--practical-bar N`, `bars.practical`): the flag (1 in N games, to try another for one run), else audit.json,
 * else the default (1 in 5,000 each). An audit.json that can't be read is left to the command that reads it.
 */
function applyBars(o: Opened): void {
  const text = notesOf(o).read(auditStatePath(o.sid));
  const parsed = text === undefined ? undefined : parseAuditState(text);
  const own = parsed?.ok ? parsed.state.bars : undefined;
  const bar = (which: 'hard' | 'practical', what: string): number | undefined => {
    const flag = `${which}-bar`;
    if (flags.has(flag)) {
      const n = Number(flags.get(flag));
      if (!(Number.isFinite(n) && n >= 1)) fail(`--${flag} takes one number N: ${what} from 1 in N games (5000)`);
      barsFrom[which] = `--${flag}`;
      return 1 / n;
    }
    const n = own?.[which];
    if (n === undefined) return undefined;
    barsFrom[which] = "audit.json's bars";
    return 1 / n;
  };
  setHardBar(bar('hard', 'a hard reply is drilled'));
  setPracticalBar(bar('practical', 'a reply where Practical has our move 5 or more above every other is drilled'));
}

/** The bars as the judge's head says them. */
const barsText = (limits: Limits) => `The bars (PLAN.md §5.240, §5.241; hard from ${barsFrom.hard}): hard from ${oneIn(HARD_REACH)}, mid from ${oneIn(MID_REACH)}, ${limits === 'inform' ? 'numbers only: a move met more rarely decides nothing (PLAN.md §5.316)' : 'both strict'}, common from ${oneIn(GUIDE_REACH)} at ${100 * GUIDE_SHARE}%; unclear within a quarter under the guide's reach or 2 points under its share, and unclear with an easy answer a clickable line (Practical 5+ above every other move drilled whatever the class where our move is met ${oneIn(PRACTICAL_REACH)} or more, from ${barsFrom.practical}; met more rarely it decides nothing, A SESSION'S CALL; PLAN.md §5.313); the walk and "not in the chapter" from ${oneIn(walkFloor())} and ${oneIn(notInChapterReach())}; a position past the index decides nothing under ${oneIn(pastSafe())}.`;

/**
 * The idea deck's own study (PLAN.md §5.245): `--deck` on gate, status, lock and unlock opens the study `--study` names
 * as its deck (audit.json's `deck.study`), so a deck session takes the deck's own lock (`notes/<deck id>/lock.json`) and
 * reads its own gate, never the audit study's. `--study <deck id>` alone does the same. `deckOf` is the audit study whose
 * deck this is, when one names it.
 */
function openGated(): Opened & { deckOf?: string } {
  const o = open();
  if (flags.has('deck')) {
    // --study named the deck itself (the batch deck-ne2-2026-12-22): --deck wants the study it is the deck of; the form that works is named.
    const audit = auditOfDeck(o);
    const works = audit ? `: ${o.sid} is itself the deck of ${audit}. Give ${command} --study ${audit} --deck, or --study ${o.sid} without --deck (the same lock)` : '';
    const d = (stateOrUndefined(o) ?? fail(`--deck: ${auditStatePath(o.sid)} is missing, so no deck is named${works || '. Give the audited study, --study <its id> --deck, or the deck alone, --study <deck id> without --deck'}`)).deck;
    if (!d) fail(`--deck: ${auditStatePath(o.sid)} names no deck (its "deck")${works}`);
    try {
      const study = readStudy(o.side.tree, o.side.where, d.study);
      return { side: o.side, study, sid: study.meta.id, deckOf: o.sid };
    } catch (e) {
      fail(`--deck: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  const deckOf = notesOf(o).read(auditStatePath(o.sid)) === undefined ? auditOfDeck(o) : undefined;
  return deckOf ? { ...o, deckOf } : o;
}

/** The audit study whose audit.json names this study as its deck, if any (read from notes/<sid>/audit.json of each study). */
function auditOfDeck(o: Opened): string | undefined {
  const notes = join(o.side.dir, 'notes');
  if (!existsSync(notes)) return undefined;
  for (const sid of readdirSync(notes)) {
    const text = notesOf(o).read(auditStatePath(sid));
    const parsed = text === undefined ? undefined : parseAuditState(text);
    if (parsed?.ok && parsed.state.deck?.study === o.sid) return sid;
  }
  return undefined;
}

const stateOrUndefined = maybeState;

function stateOf(o: Opened): AuditState {
  const text = notesOf(o).read(auditStatePath(o.sid));
  if (text === undefined) fail(`${auditStatePath(o.sid)} is missing in ${o.side.dir}: the study's targets and subtree states live there`);
  const parsed = parseAuditState(text);
  if (!parsed.ok) fail(`${auditStatePath(o.sid)} can't be read:\n  ${parsed.errors.join('\n  ')}`);
  if (parsed.state.study !== o.sid) fail(`${auditStatePath(o.sid)} is for study ${parsed.state.study}`);
  return parsed.state;
}

function chapterOf(o: Opened): Chapter {
  const wanted = need('chapter');
  return findChapter(o.study.chapters, wanted) ?? fail(`no chapter "${wanted}"; the study has: ${o.study.chapters.map((c) => `${chapterName(c)} (${c.id})`).join(', ')}`);
}

function prefixOf(chapter: Chapter): string[] {
  const at = nodeAtSans(chapter, sansOf(flags.get('line') ?? ''));
  if (!at) fail(`no such line in ${chapterName(chapter)}: ${flags.get('line')}`);
  return at.path;
}

/**
 * The study as the commands that read what is drilled read it (PLAN.md §5.255): his alternatives (a comment starting
 * "[ALTERNATIVE]" at a line's first move) taken out, but the one `prefix` lies in (asked for by name). `chapter` as found in
 * the whole study; back: the study and the chapter without them, and the head line to say (empty when there are none).
 */
function drilledOnly(o: Opened, chapter: Chapter, prefix: readonly string[], keep: readonly string[] = prefix): { o: Opened; chapter: Chapter; alt: Alternatives; words: string } {
  // `keep`: the line whose alternative is read as drilled, when not the line asked about (moves --since runs an
  // alternative from its first move's position, so that move is screened too, §5.269).
  const alt = dropAlternatives(o.study.chapters, { cid: chapter.id, prefix: keep });
  const pruned = alt.chapters.find((c) => c.id === chapter.id) ?? chapter;
  return { o: alt.left.length ? { ...o, study: { ...o.study, chapters: alt.chapters } } : o, chapter: pruned, alt, words: alternativesText(alt, chapter, keep) };
}

/** audit.json's "explorer", read without failing: a command that has no study, or can't read it, has none. */
function auditJsonExplorer(): string | undefined {
  if (!plain[0] || !flags.has('study')) return undefined;
  try {
    const side = openSide(plain[0]);
    if (!side) return undefined;
    const sid = readStudy(side.tree, side.where, flags.get('study')!).meta.id;
    const text = worktree(side.dir).read(auditStatePath(sid));
    const parsed = text === undefined ? undefined : parseAuditState(text);
    return parsed?.ok ? parsed.state.explorer : undefined;
  } catch {
    return undefined;
  }
}

let explorerChoice: ExplorerSetting | undefined;
/** The explorer this command asks: --explorer, REPWORKS_EXPLORER, audit.json's "explorer", Lichess's (explorer-source.ts). */
function explorerSettingOf(): ExplorerSetting {
  explorerChoice ??= explorerSetting([
    { value: flags.get('explorer'), from: '--explorer' },
    { value: process.env[EXPLORER_ENV], from: EXPLORER_ENV },
    { value: auditJsonExplorer(), from: 'audit.json\'s "explorer"' },
  ]);
  return explorerChoice;
}

let explorerOpened: Promise<ExplorerSource> | undefined;
/** The explorer, checked once a command: a local one answers /info, or the command stops (exit 2) saying so. */
async function explorerSource(): Promise<ExplorerSource> {
  explorerOpened ??= openSource(explorerSettingOf(), nodeHttp).then(
    (s) => {
      note(`Explorer: ${sourceText(s)}`);
      return s;
    },
    (e: unknown) => fail(e instanceof Error ? e.message : String(e)),
  );
  return explorerOpened;
}

/** What practical.ts is told to ask: the same explorer as this command, always named (an address, or lichess). */
async function practicalExplorer(): Promise<string> {
  const s = await explorerSource();
  if (s.kind === 'lichess') return 'lichess';
  if (!s.index.address) fail('Practical asks the local explorer itself: give its address (--explorer localhost:9337), not local:<id>');
  return s.index.address;
}

const opened: Lookups[] = [];

async function lookups(): Promise<Lookups> {
  const days = num('max-age', 90);
  const source = await explorerSource();
  const local = source.kind === 'local' ? source.index : undefined;
  const token = process.env['LICHESS_TOKEN'] ?? '';
  const offline = flags.has('offline') || (local !== undefined && !local.address);
  if (!offline && !token && !local) fail('LICHESS_TOKEN is not set: set it, or pass --offline to answer from the cache alone, or ask a local explorer (--explorer localhost:9337)');
  // An explorer answer is good for the audit's counts for longer than the app keeps it.
  const look = createLookups({ cacheDir: need('cache'), token, offline, explorerDays: days, ...(local ? { local } : {}) });
  for (const c of look.compacted()) note(`cache: ${c.written ? 'compacted' : 'past'} ${COMPACT_BYTES / 2 ** 20} MB: ${compactedText(c, need('cache'))}`);
  opened.push(look);
  return look;
}

/**
 * Lichess's explorer for the ratings a score at equal Elo needs (equalelo.ts; the owner, 2026-12-16): a local index records
 * none, so this asks Lichess (LICHESS_TOKEN, the app's 16 a minute, its answers cached under keys of their own) whatever
 * explorer the games come from; with no token, only what the cache folder already holds. The same lookups when the games
 * are Lichess's already.
 */
let ratingsOpened: { look: Lookups; token: boolean } | undefined;
async function ratingsLookups(games?: Lookups): Promise<{ look: Lookups; token: boolean }> {
  if (ratingsOpened) return ratingsOpened;
  const token = process.env['LICHESS_TOKEN'] ?? '';
  if (games && games.source.kind !== 'local') ratingsOpened = { look: games, token: !!token || !flags.has('offline') };
  else {
    const look = createLookups({ cacheDir: need('cache'), token, offline: !token || flags.has('offline'), explorerDays: num('max-age', 90) });
    opened.push(look);
    ratingsOpened = { look, token: !!token && !flags.has('offline') };
  }
  return ratingsOpened;
}

/** Our move `san` after `path` at equal Elo, from Lichess's answers (equalelo.ts); undefined: not in Lichess's games (or not cached, with no token). */
/**
 * `--bands` (the owner, 2026-12-16, about 09:00 UTC): each band a filter on Lichess's explorer (LICHESS_TOKEN, its limiter,
 * the cache under the band's own keys), or a local index built for it; for `compare` and `moves`. Close each `L` after.
 */
async function bandLookups(cmd: string): Promise<{ bands: Band[]; bandLooks: { b: Band; L: Lookups; ratings: number[] }[] }> {
  if (!flags.has('bands')) return { bands: [], bandLooks: [] };
  let bands: Band[];
  try {
    bands = parseBands(flags.get('bands')!);
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e));
  }
  const bandLooks = await Promise.all(bands.map(async (b) => {
    const src = b.source && b.source !== 'lichess' ? await openSource(explorerSetting([{ value: b.source, from: `--bands ${b.name}` }]), nodeHttp).catch((e: unknown) => fail(`--bands ${b.name}: ${e instanceof Error ? e.message : String(e)}`)) : undefined;
    const local = src?.kind === 'local' ? src.index : undefined;
    const filter = { speeds: [...(b.speeds ?? local?.filter?.speeds ?? FILTER.speeds ?? [])], ratings: [...(b.ratings ?? local?.filter?.ratings ?? FILTER.ratings ?? [])] };
    const token = process.env['LICHESS_TOKEN'] ?? '';
    const L = createLookups({ cacheDir: need('cache'), token, offline: local ? !local.address : !token || flags.has('offline'), explorerDays: num('max-age', 90), filter, ...(local ? { local } : {}) });
    return { b, L, ratings: filter.ratings };
  }));
  note(`${cmd}: ${bands.length} band(s): ${bands.map((b) => `${b.name} (${bandText(b)})`).join('; ')}${process.env['LICHESS_TOKEN'] ? '' : '; no LICHESS_TOKEN: Lichess\'s bands from the cache alone'}`);
  return { bands, bandLooks };
}

async function equalAt(L: Lookups, path: readonly string[], san: string, ratings: readonly number[] = FILTER.ratings ?? []): Promise<EloRead | undefined> {
  const pos = positionAt(path);
  const mv = pos ? parseSan(pos, san) : undefined;
  if (!pos || !mv) return undefined;
  const fen = makeFen(pos.toSetup());
  const here = await L.explorer(fen);
  const m = here?.moves.find((x) => bareSan(x.san) === bareSan(san));
  if (!here || !m) return undefined;
  const after = pos.clone();
  after.play(mv);
  const child = await L.explorer(makeFen(after.toSetup()));
  const turn = pos.turn === 'white' ? 'w' : 'b';
  const r = eloRead(m, child, turn);
  if (r?.missing !== 'inflow' || !path.length) return r;
  // Most games after the move came by another order: the position before stands in (equal.ts opponentsBefore).
  const parentPos = positionAt(path.slice(0, -1));
  const parent = parentPos ? await L.explorer(makeFen(parentPos.toSetup())) : undefined;
  const before = beforeOf(here, parent, path.at(-1)!, ratings);
  return before ? (eloRead(m, child, turn, before) ?? r) : r;
}

/**
 * A run of equal-Elo reads (`equalAt`, one after another at Lichess's 16 requests a minute) said as it goes (PLAN.md §5.309:
 * it ran minutes with no word, and a batch took it for stuck): how many positions the cache has and how many are asked
 * first, then a line a minute. `reads`: each position and move to read, for the count; `work` calls `did` after each.
 */
async function equalSaid<T>(L: Lookups, what: string, reads: readonly { path: readonly string[]; san: string }[], work: (did: () => void) => Promise<T>): Promise<T> {
  const fens = new Set<string>();
  for (const r of reads) {
    const pos = positionAt(r.path);
    const mv = pos ? parseSan(pos, r.san) : undefined;
    if (!pos || !mv) continue;
    fens.add(makeFen(pos.toSetup()));
    pos.play(mv);
    fens.add(makeFen(pos.toSetup()));
  }
  const plan = await L.plan([...fens]);
  if (plan.ask) note(planText(plan, `${what}: equal Elo from Lichess's explorer`));
  const c0 = L.counts().explorer;
  let done = 0;
  const tick = ticking(() => `  ${what}: equal Elo: ${done} of ${reads.length} move(s) (${L.counts().explorer.cache - c0.cache} position(s) from the cache, ${L.counts().explorer.asked - c0.asked} asked of Lichess's explorer${L.stats().explorer429 ? `, ${L.stats().explorer429} refused for its rate limit and asked again a minute later` : ''})`, note);
  try {
    return await work(() => done++);
  } finally {
    tick.stop();
  }
}

/** The reads asked ahead, said as they go; what follows reads the same answers from the cache (`compare`, `--bands`). */
const equalAhead = (L: Lookups, what: string, reads: readonly { path: readonly string[]; san: string }[], ratings?: readonly number[]): Promise<void> => equalSaid(L, what, reads, async (did) => {
  for (const r of reads) {
    await equalAt(L, r.path, r.san, ratings);
    did();
  }
});

/**
 * The line ends' last moves at equal Elo (the owner, 2026-12-16), where it can decide one: on `minGames` games or more and
 * under `bad` + 10 by the games' own score (a gap moves a score a few points; one over that is no bad end either way).
 */
async function endsAtEqual(L: Lookups, chapter: Chapter, ends: readonly (readonly string[])[], games: (fen: string) => CompactExplorer | undefined, rule: EndsRule): Promise<(path: readonly string[]) => EloRead | undefined> {
  const side = sideOf(chapter);
  const got = new Map<string, EloRead>();
  const near = ends.filter((path) => {
    const at = nodeAtSans(chapter, path);
    const ex = at ? games(makeFen(at.pos.toSetup())) : undefined;
    const raw = ex ? scoreOf(ex, side) : undefined;
    const n = ex ? (ex.white ?? 0) + (ex.draws ?? 0) + (ex.black ?? 0) : 0;
    return raw !== undefined && n >= rule.minGames && raw < rule.bad + 10 && path.length > 0;
  });
  await equalSaid(L, 'the line ends', near.map((path) => ({ path: path.slice(0, -1), san: path.at(-1)! })), async (did) => {
    for (const path of near) {
      const eq = await equalAt(L, path.slice(0, -1), path.at(-1)!);
      did();
      if (eq) got.set(path.join(' '), eq);
    }
  });
  return (p) => got.get(p.join(' '));
}

/** The answers for a list of positions (parts.ts fetchAll): progress lines on stderr. */
const fetchAll = <T>(fens: readonly string[], ask: (fen: string) => Promise<T | undefined>, what: string, counts?: () => { cache: number; asked: number }): Promise<PositionMap<T>> => fetchAllOf(fens, ask, what, note, counts ? { counts } : {});

/**
 * The games at a list of positions from the explorer (§5.255): first a line on what the look-up will do (how many from the
 * cache, how many asked and for how long, and those the cache holds only from the other source, never read in its place),
 * then the answers with a progress line a minute that counts the cache and the asked.
 */
async function fetchGames(look: Lookups, fens: readonly string[], what = 'explorer'): Promise<PositionMap<CompactExplorer>> {
  note(planText(await look.plan(fens), what));
  const c0 = look.counts().explorer;
  return fetchAll(fens, (f) => look.explorer(f), what, () => ({ cache: look.counts().explorer.cache - c0.cache, asked: look.counts().explorer.asked - c0.asked }));
}

function engines(fallback: EngineKind = 'sf19') {
  const asked = flags.get('engine') ?? fallback;
  if (asked !== 'sf19' && asked !== 'lite18' && asked !== 'native') fail('--engine is sf19, lite18 or native');
  return createEngines({ engine: asked, ...(flags.has('sf-cache') ? { cacheDir: flags.get('sf-cache')! } : {}), ...(flags.has('engines') ? { size: num('engines', 4) } : {}) });
}

/* ------------------------------------------------------------------ check */

/**
 * Copies kept in audit.json (PLAN.md §5.309): each spec's chapter read at its commit (`rev` when it names none), its lines
 * looked for there and in the chapter as written; `write` false says what would be kept. Stops on a source that is not
 * there: a record that points nowhere would give nobody his moves.
 */
function copyRecords(o: Opened, copies: readonly { into: Chapter; spec: CopySpec; by?: string }[], rev: string): CopyRecord[] {
  return copies.map(({ into, spec, by }) => {
    const ref = copyRef(spec.from, o.sid) ?? fail(`copied: "${spec.from}" is not <study id>/<chapter id>[@<commit>]`);
    const hash = revParse(o.side.dir, ref.rev ?? rev) ?? fail(`copied: no commit ${ref.rev ?? rev} in ${o.side.dir} (git pull, or a deeper fetch)`);
    if (!tryGit(o.side.dir, 'merge-base', '--is-ancestor', hash, 'HEAD').ok) fail(`copied: ${hash.slice(0, 7)} is not an ancestor of HEAD: pull first, or name the commit the lines were read at`);
    const from = `${ref.sid}/${ref.cid}@${hash}`;
    const src = copyChapterAt(o, from) ?? fail(`copied: no chapter ${ref.cid} in the study ${ref.sid} at ${hash.slice(0, 7)}`);
    const line = (c: Chapter, text: string, where: string) => {
      const at = nodeAtSans(c, sansOf(text));
      if (!at?.path.length) fail(`copied: no such line in ${where}: ${text}`);
      return lineOf(c, at.path);
    };
    const at = spec.at === undefined ? undefined : line(src.chapter, spec.at, `${ref.sid}/${ref.cid} at ${hash.slice(0, 7)}`);
    const to = spec.to === undefined ? undefined : line(into, spec.to, chapterName(into));
    if (at !== undefined && to === undefined) line(into, at, `${chapterName(into)} as it is written (give "to", its line here)`);
    return { into: into.id, from, ...(at ? { at } : {}), ...(to && to !== at ? { to } : {}), ...(spec.below ? { below: true as const } : {}), ...(by ? { by } : {}) };
  });
}

/** Records added to the study's audit.json and said; with no audit.json there is nowhere to keep them, and that is said. */
function keepCopies(o: Opened, records: readonly CopyRecord[], dryRun: boolean): void {
  if (!records.length) return;
  const state = maybeState(o);
  if (!state) {
    say(`copied: ${auditStatePath(o.sid)} is missing, so ${records.length} cop(y/ies) are not recorded: the copied moves read as this session's.`);
    return;
  }
  const had = state.copied ?? [];
  const now = records.reduce<CopyRecord[]>((a, r) => withCopy(a, r), had);
  for (const r of records) say(`${dryRun ? 'would record' : 'recorded'} in ${auditStatePath(o.sid)}'s copied: ${copyText(r)}, into ${r.into}`);
  if (dryRun || now.length === had.length) return;
  writeFileSync(join(o.side.dir, auditStatePath(o.sid)), auditStateText({ ...state, copied: now }));
  say(`Commit ${auditStatePath(o.sid)} with the chapter: each copied move reads as its author's from there (PLAN.md §5.309).`);
}

/** How a move reads as his, in a word, for the counts: his file, his decision, his device's commit, no known writer. */
function hisKind(his: string): 'file' | 'decision' | 'device' | 'unknown' {
  if (his.startsWith('a move of no known writer')) return 'unknown';
  if (his.startsWith('named in') || his.startsWith('his decision')) return 'decision';
  if (/in his original file|of his original file/.test(his)) return 'file';
  return 'device';
}

/**
 * The inventory's replies marked his (`owner`, the O) by whose a move is (§5.239): a drilled reply is his
 * where it, or our move after it, reads as his. Until 2026-12-01 the judge read only his original file,
 * so a move his device's commits brought, or one of no known writer, read as a session's, and judge
 * --check asked to cut it (the subtree 1. Nc3 d5 2. d4 Nf6 3. Bf4 e6: 70 of 75 such moves). Returns a
 * copy, and the counts in words.
 */
function ownedInventory(o: Opened, state: AuditState | undefined, chapter: Chapter, inv: Inventory): { inv: Inventory; words: string } {
  const who = whoseMoveOf(o, state, chapter);
  const counts = { file: 0, decision: 0, device: 0, unknown: 0, session: 0 };
  const mark = (rows: readonly Row[]): Row[] => rows.map((r) => ({
    ...r,
    replies: r.replies.map((x) => {
      const path = [...r.path, x.san];
      if (nodeAtSans(chapter, path) === undefined) return x;
      const his = who.of(path).his ?? (x.ours[0] ? who.of([...path, x.ours[0]]).his : undefined);
      if (his) counts[hisKind(his)]++;
      else counts.session++;
      return his ? { ...x, owner: true } : x;
    }),
  }));
  const out: Inventory = { ...inv, rows: mark(inv.rows) };
  const his = counts.file + counts.decision + counts.device + counts.unknown;
  const words = `Whose (as audit.ts moves reads it, PLAN.md §5.239): ${his} of the ${his + counts.session} drilled replies are his, or our move after them is (${counts.file} by his original file, ${counts.decision} by his decisions, ${counts.device} by his device's commits, ${counts.unknown} of no known writer, read as his); ${counts.session} a session's.${who.owned ? '' : ` audit.json names no original file of his for ${chapterName(chapter)}: read by the commits alone.`}${counts.unknown && tryGit(o.side.dir, 'rev-parse', '--is-shallow-repository').out.trim() === 'true' ? ' The checkout is shallow, so a move older than its history reads as of no known writer: git fetch --depth=20000 origin main for the commits.' : ''}`;
  return { inv: out, words };
}

/** One alternative in a line of check's output (§5.269): the position (the moves before it) and the move, its chapter. */
function alternativeWhere(a: AlternativeLine, chapters: readonly Chapter[]): string {
  const c = chapters.find((x) => x.id === a.cid)!;
  return `after ${lineOf(c, a.path.slice(0, -1)) || 'the start'} (${a.chapter}): ${a.path.at(-1)}${a.ours ? '' : " (the opponent's move)"}`;
}

function structuralChecks(o: Opened, state: AuditState, chapters: readonly Chapter[]): Result[] {
  const results: Result[] = [];
  const add = (name: string, ok: boolean, text: string, details: string[] = []) => results.push({ name, ok, text, ...(ok || !details.length ? {} : { details }) });
  // An archive is a record (§5.310): its file must be whole (legal, the app's own form, lines that play, notes that lead
  // somewhere), and none of the audit's targets reads it.
  const audited = chapters.filter((c) => !isArchive(state, c.id));
  const records = chapters.filter((c) => isArchive(state, c.id));
  if (records.length) results.push({ name: 'archives', ok: true, text: `${records.length} chapter(s), each a record, not audited: ${records.map((c) => `${chapterName(c)} (${c.id})`).join(', ')}; read for whole files (legal moves, the app's own form, clickable lines, transposition notes), left out of every other check` });
  for (const c of chapters) if (!state.chapters[c.id]) add('chapters', false, `${chapterName(c)} (${c.id}) is not in audit.json's chapters`);

  // His marked alternatives (§5.255) are other moves at a position by definition: left out of the count, as moves and judge
  // read the study, and named one a line so they are not forgotten (§5.269). Since §5.284 a second move of ours at one node is
  // a choice (§5.283), never a fault: each is listed under "alternatives", and only two moves of ours at one position that no
  // one choice holds (two chapters or two move orders, each with its own move) count against targets.twoMoves.
  const alts = dropAlternatives(audited);
  const two = twoMovesNotChoice(alts.chapters);
  const choices = studyChoices(alts.chapters);
  const twoTarget = state.targets.twoMoves ?? 0;
  add('one move a position', two.two.length <= twoTarget, `${two.positions} positions with a move of ours, ${two.two.length} with two that are no choice (by two chapters or two move orders; target at most ${twoTarget}); ${choices.length} choice(s) of two moves or more at one node, each branch judged by the same rules (PLAN.md §5.283, §5.284), listed under "alternatives"${alts.left.length ? `; his ${alts.left.length} line(s) marked "[ALTERNATIVE]" left out of the count (PLAN.md §5.255), listed below` : ''}`, two.two.map((t) => `after ${t.line || 'the start'} (${t.chapter}): ${t.moves.join(' / ')}`));
  if (choices.length) results.push({ name: 'alternatives', ok: true, text: `${choices.length} choice(s): two moves of ours or more at one node, the first variation the main move, the others its alternatives (PLAN.md §5.283); an alternative's replies are judged as the main move's, its lines are not scheduled for drilling, and it is never removed or merged into a comment by a batch (§5.284)`, details: choices.map((c) => `after ${c.line || 'the start'} (${c.chapter}): ${c.main}, alternative${c.alternatives.length > 1 ? 's' : ''} ${c.alternatives.join(', ')}`) });
  if (alts.left.length) results.push({ name: 'his alternatives', ok: true, text: `${alts.left.length} line(s) of his marked "[ALTERNATIVE]" at their first move: not drilled, not counted as a second move (PLAN.md §5.255, §5.269); each stays until he chooses`, details: alts.left.map((a) => alternativeWhere(a, chapters)) });

  const reading = readingNotes(chapters, o.study.notes);
  add('legal moves', reading.illegal.length === 0, `${reading.illegal.length} illegal`, reading.illegal);
  const layout = chapters.filter((c) => o.study.texts.get(c.id) !== undefined && chapterFileText(c) !== o.study.texts.get(c.id));
  add("the app's own form", reading.other.length === 0 && layout.length === 0, `${layout.length} chapter file(s) the app would rewrite, ${reading.other.length} move(s) it would respell`, [...layout.map((c) => `${chapterName(c)} (${c.id})`), ...reading.other]);

  const lines = clickableLines(chapters);
  add('clickable lines', lines.partial + lines.dead === 0, `${lines.full} of ${lines.lines} play in full (${lines.partial} partly, ${lines.dead} not at all)`, lines.bad.map((b) => `${b.line} (${b.chapter}): ${b.text} plays ${b.played} of ${b.of}`));
  const proseTarget = state.targets.parenProse ?? 0;
  const prose = records.length ? clickableLines(audited).prose : lines.prose;
  add('prose in parentheses', prose.length <= proseTarget, `${prose.length} group(s) in parentheses that are no line (target at most ${proseTarget})`, prose.map((p) => `${p.line} (${p.chapter}): ${p.text}`));

  // What a comment shows against what is drilled (shown.ts, PLAN.md §5.324): his rule of 2026-12-13, a drilled line is not
  // shown too; and no comment teaches another move than the drilled one. A trial (not a repertoire study) has no target.
  {
    const forStudy = o.study.meta.kind === 'repertoire' ? 0 : Infinity;
    const goal = (target: number) => (Number.isFinite(target) ? `target at most ${target}` : 'no target: not a repertoire study');
    const shown = drilledAndShown(audited);
    const shownTarget = state.targets.drilledShown ?? forStudy;
    add('drilled and shown', shown.whole.length <= shownTarget, `${shown.whole.length} clickable line(s) whose every move is also drilled right there (his rule of 2026-12-13: the line goes, and the words that only introduce it; ${goal(shownTarget)}); ${shown.further.length} more start on drilled moves and go on past them, no fault`, shown.whole.map((d) => `${d.line} (${d.chapter}): ${d.text}`));
    const other = otherThanDrilled(audited);
    const otherTarget = state.targets.otherMove ?? forStudy;
    add('another move in a comment', other.length <= otherTarget, `${other.length} comment(s) that show another move of ours than the study drills at the same position, or mark the drilled one as bad (${goal(otherTarget)})`, other.map((m) => `${m.line} (${m.chapter}): ${m.text} ${m.kind === 'marked' ? `marks ${m.shown}, drilled` : `gives ${m.shown}, but ${m.drilled.join(' or ')} is drilled`} after ${m.at}${m.drilledAt.startsWith(m.at) ? '' : ` (by the order ${m.drilledAt})`}`));
    const words = wordFindings(audited);
    if (words.length) results.push({ name: 'words to read again', ok: true, text: `${words.length} sentence(s) the board or the drilled moves seem to contradict (words.ts): read each; one that speaks of another line's position is no fault, so no target`, details: words.map((w) => `${w.line} (${w.chapter}): "${w.text}": ${w.why}`) });
  }

  const leaves = theirLeaves(audited);
  add("lines end on our move", leaves.length === 0, `${leaves.length} line(s) end on the opponent's move without a "transposes to" note`, leaves.map((l) => `${l.line} (${l.chapter})`));

  // Single-move branches (rules.md section 3, PLAN.md §5.228): a position with three or more is always a finding; a batch leaves none in its subtree (judge --check) and adds none elsewhere.
  const many = audited.flatMap((c) => singleBranches(c).filter((s) => s.kind === 'FINDING').map((s) => ({ c, s })));
  const manyTarget = state.targets.singlesMany ?? 0;
  add('single-move branches', many.length <= manyTarget, `${many.length} position(s) with ${SINGLES_FINDING} or more single-move branches (target at most ${manyTarget}: a batch leaves none in its subtree, judge --check, and lowers the target in audit.json by those it took out)`, many.map(({ c, s }) => `${singlesText(s, c)} (${chapterName(c)})`));

  const notes = transposeNotes(chapters, false, noteChapters(o), { paused: pausedPlaces(o, chapters) });
  // ENGINE ONLY (his rule of 2026-12-16): moves grow marked as resting on the engines alone, found in the study from the
  // batch folders' calls.json; a repertoire study holds none unless targets.engineOnly says otherwise (a trial may).
  {
    // A later batch's SETTLED record with its evidence cancels a call (§5.305): named here with the record and its numbers;
    // one without the evidence cancels nothing, and is named too.
    const read = engineReading(audited, engineCallsUnder([join(o.side.dir, 'notes', o.sid, 'batches')]), state.screen?.practicalGap ?? PRACTICAL_GAP);
    const engine = read.found.filter((c) => c.flag === 'ENGINE ONLY');
    const cancelled = read.cancelled.filter((c) => c.flag === 'ENGINE ONLY');
    const target = state.targets.engineOnly ?? (o.study.meta.kind === 'repertoire' ? 0 : Infinity);
    add('engine-only moves', engine.length <= target, `${engine.length} move(s) of the study that grow marked ENGINE ONLY (resting on the engines alone; his rule of 2026-12-16: never in the repertoire unless explored deeply or the line is sharp; target ${Number.isFinite(target) ? `at most ${target}` : 'none: not a repertoire study'})${cancelled.length ? `; ${cancelled.length} cancelled by a later batch's SETTLED record` : ''}${read.refused.length ? `; ${read.refused.length} SETTLED record(s) without the evidence, cancelling nothing` : ''}`, [
      ...engine.map((c) => `${c.at} (${c.chapter}): ${c.move}, from ${relative(o.side.dir, c.file)}`),
      ...cancelled.map((c) => `cancelled: ${c.at} (${c.chapter}): ${c.move}, from ${relative(o.side.dir, c.file)}, by SETTLED in ${relative(o.side.dir, c.by.file)}: ${c.text}`),
      ...read.refused.map((c) => `not cancelling: SETTLED ${c.line} ${c.move} in ${relative(o.side.dir, c.file)}: ${c.why}`),
    ]);
  }
  // LOST ROW (the owner, 2026-12-21): a move grow chose while a row it never said why it did not take was the top on what
  // Practical said, or ahead at both engines within 5 at Practical; a repertoire study holds none (targets.lostRows).
  {
    const lost = lostRowsIn(audited, [join(o.side.dir, 'notes', o.sid, 'batches')]);
    const target = state.targets.lostRows ?? (o.study.meta.kind === 'repertoire' ? 0 : Infinity);
    add('lost rows', lost.length <= target, `${lost.length} move(s) of the study that grow marked LOST ROW (a row it never said why it did not take; his word of 2026-12-21, PLAN.md §5.307: grow the position again, or --force it with his reason; target ${Number.isFinite(target) ? `at most ${target}` : 'none: not a repertoire study'})`, lost.map((c) => `${c.at} (${c.chapter}): ${c.move}, from ${relative(o.side.dir, c.file)}: ${c.why.slice(0, 300)}`));
  }
  add('transposition notes', notes.stale.length + notes.dead.length + notes.below.length === 0, `${notes.notes} notes (${notes.elsewhere} into another repertoire study of the side, read there), ${notes.stale.length} pointing to the wrong place, ${notes.dead.length} to nowhere, ${notes.below.length} with moves below them`, [...notes.stale.map((n) => (n.away ? `${n.line} (${n.chapter}): "${n.was}" names a line this study no longer has, and its position goes on only in another study: give it back its line here, or "${n.now}"` : `${n.line} (${n.chapter}): should be "${n.now}"`)), ...notes.dead.map((n) => `${n.line} (${n.chapter}): its position continues nowhere`), ...notes.below.map((n) => `${n.line} (${n.chapter}): "${n.was}", but the line goes on below it: the note is stale (remove it, or the moves below if the note is right)`)]);

  const twice = continuedTwice(audited);
  const twiceTarget = state.targets.continuedTwice ?? 0;
  add('one place a position', twice.length <= twiceTarget, `${twice.length} position(s) continue in two places by different move orders (target at most ${twiceTarget})`, twice.map((t) => t.lines.join('  AND  ')));

  // Routes over the setting's max (§5.261): a line ending at a position drilled elsewhere with more own moves than pool; a batch adds none.
  const routes = routesOf(o, { noCopies: true });
  const overTarget = state.targets.routesOverMax;
  add('routes over the max', overTarget === undefined || routes.report.overMax <= overTarget, `${routes.report.overMax} line(s) end at a position drilled elsewhere with more than ${routes.report.max} own moves (${routes.maxFrom}), so they train as lines of their own (${overTarget === undefined ? "no target: audit.json's targets.routesOverMax" : `target at most ${overTarget}`}); audit.ts pools lists them`, routes.report.notPooled.filter((n) => n.kind === 'over').map((n) => `${n.line}: ${n.why}`));

  // audit.json written with Windows line ends (a session's own script on his PC, 2026-12-01): read either, kept LF (§5.243).
  const crlf = (notesOf(o).read(auditStatePath(o.sid)) ?? '').includes('\r\n');
  add("audit.json's line ends", !crlf, crlf ? `${auditStatePath(o.sid)} has CRLF line ends: node scripts/audit/audit.ts lf <checkout> --study ${o.sid} writes it with LF (nothing else changed)` : 'LF');

  // The rulebook is read whole by every batch (§5.330): said when it has grown long, no miss.
  const long = rulesTooLong(o.sid, notesOf(o).read(`notes/${o.sid}/rules.md`) ?? '');
  if (long) results.push({ name: "rules.md's length", ok: true, text: long });

  for (const f of ownerFiles(o, state)) {
    const now = chapters.find((c) => c.id === f.cid);
    if (!now) {
      add(`the owner's ${f.file}`, false, `chapter ${f.cid} is not in the study`);
      continue;
    }
    const r = ownerCheck(f.chapter, now);
    const ok = r.missingMoves.length <= f.missingMoves && r.missingComments.length <= f.missingComments;
    add(`the owner's ${f.file}`, ok, `${r.missingMoves.length} of his ${r.moves} moves missing (accepted: ${f.missingMoves}), ${r.missingComments.length} of his ${r.comments} comments (accepted: ${f.missingComments})`, [...r.missingMoves.map((m) => `move: ${m}`), ...r.missingComments.map((c) => `comment at ${c.line}: ${c.text.slice(0, 100)}`)]);
  }
  return results;
}

function printResults(results: readonly Result[]): boolean {
  say(resultsText(results, flags.has('all')));
  return results.every((r) => r.ok);
}

/** The chapter ids of `ids` the study does not have (audit.json's deck.chapters). */
const unknownChapters = (o: Opened, ids: readonly string[]): string[] => ids.filter((id) => !o.study.chapters.some((c) => c.id === id));

/** An explorer share as the repertoire writes it: `45`, `4.5` or `0.45` (percent). */
const shareLabel = (pct: number): string => (pct >= 10 ? pct.toFixed(0) : pct >= 1 ? pct.toFixed(1) : pct.toFixed(2));

/**
 * The study's chapters as one game, the opponent's moves carrying the explorer's shares: the deck check's repertoire.
 * `ids` (audit.json's deck.chapters): those chapters alone, in the study's order, and a move the explorer lists that
 * leads into a position of theirs by another order (one they only note as transposing) added as a leaf with its share,
 * so scripts/ideas/tree.ts passes its games on where it merges the position. Without `ids`, every chapter as before.
 */
async function repText(o: Opened, look: Lookups, ids?: readonly string[]): Promise<{ text: string; missing: number; past: string[]; stubs: number }> {
  const unknown = ids ? unknownChapters(o, ids) : [];
  if (unknown.length) fail(`audit.json's deck.chapters names ${unknown.join(', ')}, which the study does not have`);
  const chosen = ids ? o.study.chapters.filter((c) => ids.includes(c.id)) : o.study.chapters;
  const first = chosen[0] ?? fail('the study has no chapters');
  const side = sideOf(first);
  const merged: Chapter = { id: 'merged00', headers: [['Event', `${o.study.meta.name} (merged)`], ['ChapterName', `${o.study.meta.name} (merged)`], ['Orientation', side]], root: structuredClone(first.root) };
  const add = (to: TreeNode, from: TreeNode) => {
    for (const c of from.children) {
      const same = to.children.find((x) => x.san === c.san);
      if (same) add(same, c);
      else to.children.push(structuredClone(c));
    }
  };
  for (const c of chosen.slice(1)) add(merged.root, c.root);
  // The moves every line shares carry no share: reach is counted from where the study first branches.
  let trunk = 0;
  for (let n: TreeNode = merged.root; n.children.length === 1; n = n.children[0]!) trunk++;
  // With `ids`, every position past the trunk where the opponent is to move, a line's end too: the explorer's other moves there.
  const theirs: { node: TreeNode; pos: Position }[] = [];
  if (ids) {
    const start = startPosition(merged);
    if (start && start.turn !== side && trunk === 0) theirs.push({ node: merged.root, pos: start });
    for (const v of visits(merged)) if (v.ours && v.path.length >= trunk) theirs.push({ node: v.node, pos: v.after });
  }
  const ends = theirs.filter((t) => !t.node.children.length).map((t) => makeFen(t.pos.toSetup()));
  const fens = [...new Set([...[...visits(merged)].filter((v) => !v.ours && v.path.length > trunk).map((v) => makeFen(v.before.toSetup())), ...ends])];
  note(`rep: ${fens.length} positions' games`);
  const games = await fetchGames(look, fens);
  let missing = 0;
  const isPast = pastOf(look);
  const past: string[] = [];
  for (const v of visits(merged)) {
    if (v.ours || v.path.length <= trunk) continue;
    const ex = games.get(makeFen(v.before.toSetup()));
    if (!ex) {
      if (isPast(makeFen(v.before.toSetup()))) past.push(lineOf(merged, v.path));
      else missing++;
      continue;
    }
    const m = ex.moves.find((x) => x.san === v.node.san);
    const pct = ex.total ? (100 * ((m?.white ?? 0) + (m?.draws ?? 0) + (m?.black ?? 0))) / ex.total : 0;
    const label = shareLabel(pct);
    v.node.comments = [`${label}%`, ...v.node.comments.filter((t) => !/^\s*[\d.]+%\s*$/.test(t)).map((t) => t.replace(/^\s*[\d.]+%\s*-\s*/, ''))];
  }
  // A line's end whose games are missing is as incomplete as a move without its share (one past the local index's plies is its limit).
  for (const fen of ends) if (!games.get(fen) && !isPast(fen)) missing++;
  // The move orders the chapters only note: an explorer move the node lacks that leads to a position some node past the trunk
  // stands at, by the position key tree.ts merges by. Collected first, then added: a stub never leads to another stub.
  const at = new Set([...visits(merged)].filter((v) => v.path.length > trunk).map((v) => positionKeyOf(v.after)));
  const stubs: { node: TreeNode; san: string; label: string }[] = [];
  for (const t of theirs) {
    const ex = games.get(makeFen(t.pos.toSetup()));
    if (!ex?.total) continue;
    const have = new Set<string>();
    for (const c of t.node.children) {
      const move = parseSan(t.pos, c.san);
      if (!move) continue;
      const next = t.pos.clone();
      next.play(move);
      have.add(positionKeyOf(next));
    }
    for (const m of ex.moves) {
      const n = (m.white ?? 0) + (m.draws ?? 0) + (m.black ?? 0);
      const move = n > 0 ? parseSan(t.pos, m.san) : undefined;
      if (!move) continue;
      const next = t.pos.clone();
      next.play(move);
      const key = positionKeyOf(next);
      if (have.has(key) || !at.has(key)) continue;
      have.add(key);
      stubs.push({ node: t.node, san: makeSan(t.pos, move), label: shareLabel((100 * n) / ex.total) });
    }
  }
  for (const s of stubs) s.node.children.push({ san: s.san, children: [], comments: [`${s.label}%`], shapes: [], nags: [], startingComments: [] });
  return { text: chapterFileText(merged), missing, past, stubs: stubs.length };
}

/** The engine the deck's moves are graded with, and what its name is in the check's words. */
const DECK_ENGINES = { lite18: 'the vendored Stockfish 18 lite', sf19: "the repo's Stockfish 19", native: 'the native Stockfish that STOCKFISH names (not the same on every machine)' } as const;

/**
 * The environment of one run of scripts/ideas/cv.ts for the deck check: the engine the study
 * fixes, on one thread (each search from a cleared hash is cv.ts's own doing), so the grades are
 * the same on every run. STOCKFISH and STOCKFISH_THREADS of the session's shell don't reach it.
 */
function deckEnv(engine: keyof typeof DECK_ENGINES): NodeJS.ProcessEnv {
  const env = { ...process.env };
  delete env['STOCKFISH_THREADS'];
  delete env['STOCKFISH_LITE'];
  delete env['IDEAS_ENGINE'];
  if (engine === 'sf19') env['IDEAS_ENGINE'] = 'sf19';
  if (engine !== 'native') delete env['STOCKFISH'];
  else if (!env['STOCKFISH']) fail('audit.json asks for the native engine for the deck check (deck.engine), and STOCKFISH names none');
  return env;
}

async function deckCheck(o: Opened, state: AuditState): Promise<Result> {
  const d = state.deck;
  if (!d) return { name: 'the idea deck', ok: true, text: 'audit.json names no deck' };
  // A deck made for some chapters of the study (deck.chapters): read against those alone, never every chapter.
  const unknown = d.chapters ? unknownChapters(o, d.chapters) : [];
  if (unknown.length) return { name: 'the idea deck', ok: false, text: `not run: audit.json's deck.chapters names ${unknown.join(', ')}, which the study does not have.` };
  const deck = readStudy(o.side.tree, o.side.where, d.study);
  const look = await lookups();
  const rep = await repText(o, look, d.chapters);
  look.close();
  if (rep.missing) return { name: 'the idea deck', ok: false, text: `not run: the explorer's answer is missing for ${rep.missing} move(s)${d.chapters ? ' or line end(s)' : ''} of the repertoire (run without --offline)` };
  const chapterWords = d.chapters ? ` Read against ${d.chapters.join(', ')} alone (deck.chapters), the ${rep.stubs} move order(s) they only note counted by the explorer's shares.` : '';
  // Past the local index's plies (§5.236): those moves carry no share, and cv.ts reads a move without one by its own rule (an even
  // part of what the shared moves leave; an only move all of it), the position below marked approximate. Named, never a refusal.
  const pastWords = rep.past.length ? ` ${rep.past.length} move(s) of the opponent's past the local index's plies carry no share (cv.ts's rule for a move without one: an even part of what the others leave, the reach below approximate): ${rep.past.slice(0, 8).join('; ')}${rep.past.length > 8 ? '; …' : ''}.` : '';
  const dir = mkdtempSync(join(tmpdir(), 'repworks-audit-deck-'));
  writeFileSync(join(dir, 'rep.pgn'), rep.text);
  const texts = deck.chapters.map((c) => deck.texts.get(c.id)!);
  writeFileSync(join(dir, 'deck.pgn'), texts.join('\n'));
  const engine = d.engine ?? 'lite18';
  const env = deckEnv(engine);
  const cv = join(import.meta.dirname, '..', 'ideas', 'cv.ts');
  // The deck's size by coverage (§5.246); a cap or a floor only where audit.json gives one (his word for the deck).
  // deck.floor "none" (the owner, 2026-12-19: "there's no need for a cap"): no card is warned for a rare position.
  const size = [...(d.cards !== undefined ? ['--cards', String(d.cards), '--max-cards', String(d.cards)] : []), ...(d.rare !== undefined ? ['--rare', String(d.rare)] : []), ...(d.floor === 'none' ? ['--no-floor'] : [])];
  const sizeWords = ` ${d.cards !== undefined ? `At most ${d.cards} cards` : 'No cap'}${d.floor === 'none' ? ' and no floor (deck.floor "none")' : d.rare !== undefined ? `, the floor ${d.rare}% (deck.rare)` : ', the default floor'}.`;
  const args = (file: string) => [cv, 'check', join(dir, file), '--rep', join(dir, 'rep.pgn'), ...size, '--depth', String(d.depth), '--verbose'];
  // The cards' searches side by side first (every answer is kept, and a search from a cleared hash is the same whoever runs it); then the check itself, which finds them all.
  const parts = Math.min(4, availableParallelism(), texts.length);
  if (parts > 1) {
    note(`the idea deck: ${texts.length} chapters' moves graded by ${parts} engines side by side (${DECK_ENGINES[engine]}, depth ${d.depth})`);
    await Promise.all(
      Array.from({ length: parts }, (_, k) => {
        writeFileSync(join(dir, `part${k}.pgn`), texts.filter((_t, i) => i % parts === k).join('\n'));
        return new Promise<void>((resolve) => spawn(process.execPath, args(`part${k}.pgn`), { env, stdio: 'ignore' }).on('exit', () => resolve()));
      }),
    );
  }
  const run = spawnSync(process.execPath, args('deck.pgn'), { encoding: 'utf8', maxBuffer: 1 << 26, env });
  const out = `${run.stdout}${run.stderr}`.trim().split('\n');
  const last = out.at(-1) ?? '';
  const m = /(\d+) errors, (\d+) warnings/.exec(last);
  const stand = deckStand(out, d.questions ?? []);
  const ok = run.status === 0 && m !== null && m[1] === '0' && stand.misses.length === 0;
  // Every grade the run gave, as one short word: two runs that print the same one graded every move alike.
  const grades = out.filter((l) => /gives up [\d.]+%/.test(l));
  const mark = createHash('sha1').update(grades.join('\n')).digest('hex').slice(0, 8);
  const rest = out.slice(0, -1).filter((l) => !grades.includes(l) && !stand.open.some((q) => q.warning === l));
  // Every error and every warning that is no open question: each card that fails, named whole (the cards' list is only details).
  const failing = stand.misses.map((l) => l.trim());
  const open = stand.open.length ? ` ${stand.open.length} open question(s) for the owner about the deck${stand.open.some((q) => q.warning) ? ` (${stand.open.filter((q) => q.warning).length} of the warnings are among them: not a miss)` : ''}.` : '';
  return { name: 'the idea deck', ok, text: `${deck.meta.name}: ${last}${d.known ? ` (${d.known})` : ''}.${sizeWords}${chapterWords}${pastWords} Graded by ${DECK_ENGINES[engine]} on one thread, each search from a cleared hash: ${grades.length} grades, fingerprint ${mark}, the same on every run.${open}`, findings: failing, details: [...stand.open.map((q) => `OPEN QUESTION${q.asked ? ` (asked in ${q.asked})` : ' (not asked yet: into the next list, of high priority)'}: ${q.text}${q.warning ? ` | this run: ${q.warning.trim()}` : ''}`), ...(flags.has('all') ? [...rest, ...grades] : rest).filter((l) => !failing.includes(l.trim()))] };
}

async function check(): Promise<number> {
  const o = open();
  const state = stateOf(o);
  const results = structuralChecks(o, state, o.study.chapters);
  // --base <rev> (§5.296): what leads into a position that went on at that revision and goes on nowhere now (a cut's
  // dependants: a comment's line, a line end, a note), in this study or another repertoire study of the side.
  if (flags.has('base')) {
    const rev = flags.get('base')!;
    const side = openSide(`${o.side.dir}@${rev}`) ?? fail(`check --base: no commit ${rev} in ${o.side.dir}`);
    const then = readStudy(side.tree, side.where, o.sid);
    const nowhere = wentNowhere(then.chapters, o.study.chapters, noteChapters(o));
    const places = wentNowhereTexts(nowhere);
    results.push({ name: 'went nowhere', ok: nowhere.length === 0, text: `${places.length} place(s) lead into a position that went on in the study at ${rev} and goes on nowhere in it now (a comment's line, a line end, a note; where another repertoire study of the side goes on from it, said beside it)`, ...(nowhere.length ? { details: places } : {}) });
  }
  if (flags.has('deck')) results.push(await deckCheck(o, state));
  const ok = printResults(results);
  if (!flags.has('deck') && state.deck) say('NOT RUN  the idea deck (pass --deck --cache DIR: the sixth check, needed after every batch)');
  say(ok ? `\nEvery check that ran meets its target (${o.side.where}).` : '\nA check MISSED its target: fix it, or explain it to the owner before the target is changed.');
  return ok ? 0 : 1;
}

/* ------------------------------------------------------------------ the base, the ledger */

/** The session's last commit to the study's chapters: what the owner's edits are counted from. */
function baseOf(dir: string, sid: string, at = 'HEAD'): CommitInfo | undefined {
  return commitsOf(dir, at, sid).find((c) => isSessionCommit(c) && c.files.some((f) => /\.pgn$/.test(f)));
}

function base(): number {
  const o = open();
  const b = baseOf(o.side.dir, o.sid, o.side.rev ?? 'HEAD');
  if (!b) fail(`no session commit to studies/${o.sid}/ in the history this checkout holds (a shallow clone: git fetch --depth=500 origin main)`);
  const later = commitsOf(o.side.dir, `${b.hash}..${o.side.rev ?? 'HEAD'}`, o.sid);
  say(`${b.hash.slice(0, 7)}  ${b.subject}`);
  say(later.length ? `${later.length} commit(s) to the study since, none a session's: the owner's edits. Read them with\n  node scripts/chapter-diff.ts ${o.side.dir}@${b.hash.slice(0, 7)} ${o.side.dir} --study ${o.sid}` : 'Nothing has changed in the study since.');
  return 0;
}

/** The study's open review lists with the owner's answers so far, the newest first, each counted by its own items as review-answers.ts counts it (`answeredEach`, §5.310). */
function listsOf(o: Opened): { lists: AnsweredList[]; problems: string[] } {
  const files = readTree(o.side.dir);
  const lists: ReviewList[] = [];
  const problems: string[] = [];
  for (const [path, text] of files) {
    if (classifyPath(path).kind !== 'review' || !path.startsWith(reviewDir(o.sid))) continue;
    const r = parseReviewList(text);
    if (r.ok) lists.push(r.list);
    else problems.push(`${path} can't be read: ${r.error}`);
  }
  return { lists: answeredEach([...lists].sort(newestFirst), files, new Map(o.study.chapters.map((c) => [c.id, c]))), problems };
}

/** What each exploration of ChessDB reported: notes/<sid>/cdbexplore/<name>.json, written by its session. */
function exploreStates(o: Opened): ExploreState[] {
  const tree = notesOf(o);
  return tree
    .list(exploreDir(o.sid).slice(0, -1))
    .filter((f) => f.endsWith('.json') && !f.endsWith('.explore.json'))
    .flatMap((f) => {
      const s = parseExploreState(tree.read(`${exploreDir(o.sid)}${f}`) ?? '');
      return s ? [s] : [];
    });
}

/**
 * What each exploration can have changed (exploredAreasOf, §5.233, §5.266): its chapter looked for in this study, then in
 * every other study of the same data repo (the compare study's explorations are recorded under this study's notes too);
 * an exploration that changed nothing makes nothing stale; only one whose chapter is nowhere covers every position.
 */
/** Every other study of the same data repo checkout (or revision), read; one that cannot be read is left out. */
function otherStudies(o: Pick<Opened, 'side' | 'sid'>): { name: string; id: string; kind: StudyMeta['kind']; archived: boolean; chapters: Chapter[] }[] {
  return o.side.tree.list('studies').flatMap((sid) => {
    if (sid === o.sid) return [];
    try {
      const s = readStudy(o.side.tree, o.side.where, sid);
      return s.meta.id === sid ? [{ name: s.meta.name, id: sid, kind: s.meta.kind, archived: s.meta.archived === true, chapters: s.chapters }] : [];
    } catch {
      return [];
    }
  });
}

/**
 * The chapters of the data repo's other studies a "transposes to" note may lead into: the repertoire studies, not archived
 * (transposeNotes reads those of the note's side). A reference study (an old compare study) trains nothing: a note whose
 * position goes on only there leads nowhere the app drills (the batch h2-sidelines-2026-12-18).
 */
const noteChapters = (o: Pick<Opened, 'side' | 'sid'>): Chapter[] => otherStudies(o).filter((s) => s.kind === 'repertoire' && !s.archived).flatMap((s) => s.chapters);

/** Where a "transposes to" note goes on, for a system's depth (PLAN.md §5.310; grow and compare alike): in its own study, else in another repertoire study of the side. */
const followPlaces = (o: Pick<Opened, 'side' | 'sid'>, chapters: readonly Chapter[], side: 'white' | 'black') => new Map<string, Place>([...placesOf(noteChapters(o).filter((c) => sideOf(c) === side)), ...placesOf(chapters)]);

function exploredAreas(o: Opened): { areas: ExploredArea[]; words: string[] } {
  let others: { name: string; id: string; chapters: Chapter[] }[] | undefined;
  const find = (cid: string): ExploredChapter | undefined => {
    const here = o.study.chapters.find((c) => c.id === cid);
    if (here) return { chapter: here };
    others ??= otherStudies(o);
    for (const s of others) {
      const c = s.chapters.find((x) => x.id === cid);
      if (c) return { chapter: c, study: `the study "${s.name}" (${s.id})` };
    }
    return undefined;
  };
  return exploredAreasOf(exploreStates(o), find, (name) => parseRecord(notesOf(o).read(`${exploreDir(o.sid)}${name}.explore.json`)).map((t) => t.fen));
}

/**
 * After an exploration, a ChessDB answer it can have changed is stale (§5.220, §5.233): one at a
 * position it covers, cached before the last position it explored. Those are taken out of the cache
 * folder, so the run that follows asks again and decides on the deeper evals; every other answer stands.
 */
function dropStale(o: Opened, cacheDir: string): { dropped: number; fens: Set<string>; kept: number; words: string } {
  const file = join(cacheDir, 'chessdb.jsonl');
  const none = { dropped: 0, fens: new Set<string>(), kept: 0, words: '' };
  if (!existsSync(file)) return none;
  const { areas, words } = exploredAreas(o);
  if (!areas.length) return none;
  // Read and written line by line: a cache file can pass Node's longest string (cachefile.ts).
  const f = staleFilter(areas);
  filterLines(file, f.keep);
  const made = f.result();
  const dropped = made.dropped.reduce((a, d) => a + d.n, 0);
  const said = made.dropped.length ? made.dropped.map((d) => `${d.n} under ${words.find((w) => w.startsWith(`${d.name} `)) ?? d.name}`).join('; ') : 'none';
  note(`ChessDB: ${made.kept} cached record(s) in ${cacheDir} stand; ${dropped} dropped as stale (${said}), at ${made.fens.size} position(s): a record is dropped only at a position an exploration covers, cached before the last position it explored; such a position is asked again when a command needs it.`);
  return { dropped, fens: made.fens, kept: made.kept, words: said };
}

function ledgerParts(o: Opened, state: AuditState): { parts: Map<string, string>; problems: string[] } {
  const { rows, problems } = ledgerRows(state, o.study.chapters);
  const parts = new Map<string, string>();
  for (const c of o.study.chapters) parts.set(`subtrees ${c.id}`, isArchive(state, c.id) ? archiveText(c) : subtreeTable(rows.filter((r) => r.cid === c.id), state.chapters[c.id]?.moves ?? null));
  parts.set('order', suggestedOrder(rows, state.order, state.chapters));
  parts.set('flags', flagsText(state));
  const read = listsOf(o);
  problems.push(...read.problems);
  parts.set('lists', listsTable(read.lists));
  parts.set('batches', batchesTable(state.batches ?? []));
  parts.set('explored', exploredTable(explorations(state.explored ?? [], exploreStates(o)), new Map(o.study.chapters.map((c) => [c.id, chapterName(c)]))));
  const b = baseOf(o.side.dir, o.sid);
  const two = twoMoves(o.study.chapters);
  parts.set('base', b ? `The session's last commit to the study's chapters is **${b.hash.slice(0, 7)}** ("${b.subject}"): the owner's edits are counted from it (\`audit.ts base\`). The study has ${two.positions} positions with a move of ours.` : 'No session commit to the study in the history this checkout holds.');
  return { parts, problems };
}

function ledger(): number {
  const o = open();
  if (o.side.rev) fail('the ledger is written from the checkout as it stands, not from a commit');
  const state = stateOf(o);
  const { parts, problems } = ledgerParts(o, state);
  const path = join(o.side.dir, ledgerPath(o.sid));
  if (!existsSync(path)) fail(`${ledgerPath(o.sid)} is missing: write it with the regions <!-- audit:NAME --> … <!-- /audit:NAME --> (NAME one of: ${[...parts.keys()].join(', ')})`);
  const was = readFileSync(path, 'utf8');
  const made = writeRegions(was, parts);
  for (const p of problems) note(`problem: ${p}`);
  for (const u of made.unknown) note(`problem: the ledger has a region "${u}" that the script doesn't write`);
  for (const u of made.unplaced) note(`note: the ledger has no region "${u}" (<!-- audit:${u} --> and <!-- /audit:${u} --> on their own lines)`);
  const bad = problems.length + made.unknown.length > 0;
  if (flags.has('check')) {
    // A part that differs only in what others wrote since (his answers and edits, an exploration's report) is behind, not stale.
    const has = regionTexts(was);
    const stands = [...parts].flatMap(([name, wanted]) => (has.has(name) ? [{ name, stand: regionStand(name, has.get(name)!, wanted) }] : []));
    const stale = stands.filter((x) => x.stand === 'stale').map((x) => x.name);
    const behindParts = stands.filter((x) => x.stand === 'behind').map((x) => x.name);
    if (stale.length) say(`${ledgerPath(o.sid)} is STALE in ${stale.map((n) => `"${n}"`).join(', ')}: the session's own state is not in it. Run audit.ts ledger.`);
    if (behindParts.length) say(`${ledgerPath(o.sid)} is behind in ${behindParts.map((n) => `"${n}"`).join(', ')}: only numbers that others have written since differ (the owner's edits and answers, an exploration's report). Not a failure; audit.ts ledger brings it up to date with the next push of the notes.`);
    if (!stale.length && !behindParts.length) say(`${ledgerPath(o.sid)} is up to date (${regionsIn(was).length} generated parts).`);
    return !stale.length && !bad ? 0 : 1;
  }
  if (made.text !== was) writeFileSync(path, made.text);
  say(`${ledgerPath(o.sid)}: ${made.text === was ? 'already up to date' : 'written'} (${regionsIn(made.text).length} generated parts).`);
  return bad ? 1 : 0;
}

/* ------------------------------------------------------------------ inventory, screen, difficulty, judge */

/**
 * A line's inventory with its comments' replies, its line ends and its stamps, as `audit.ts inventory` writes it (the
 * command, and `grow`'s own judge, PLAN.md §5.289). `sideMissing`: positions of the comments and line ends with no answer.
 */
async function inventoryFor(o: Opened, chapter: Chapter, prefix: readonly string[], look: Lookups, state: AuditState | undefined): Promise<{ inv: Inventory; sideMissing: number }> {
  // The subtree's own positions, and those of the replies in its comments and of its line ends (PLAN.md §5.226).
  const fens = [...new Set([...positionsNeeded(o.study.chapters, chapter, prefix), ...commentPositions(o.study.chapters, chapter, prefix)])];
  note(`inventory: ${fens.length} positions' games`);
  const games = await fetchGames(look, fens);
  const owners = state ? ownerFiles(o, state).map((f) => f.chapter) : [];
  const inv = inventory(o.study.chapters, chapter, prefix, (fen) => games.get(fen), owners);
  const ci = commentInventory(o.study.chapters, chapter, prefix, (fen) => games.get(fen), owners);
  // Positions past the local index's plies are a known limit, counted and named, not a missing answer (§5.236).
  const isPast = pastOf(look);
  const main = splitPast(o.study.chapters, inv.unknown, isPast, (fen) => games.get(fen));
  const side = splitPast(withChapter(o.study.chapters, ci.grafted.chapter), ci.unknown, isPast, (fen) => games.get(fen));
  inv.unknown = main.unknown;
  const past = [...main.past, ...side.past.filter((p) => !main.past.some((m) => fenKey(m.fen) === fenKey(p.fen)))];
  if (past.length) inv.past = past;
  inv.comments = { rows: ci.rows, unknown: side.unknown };
  // A stamp of the line as it stood (§5.239): the judge says STALE when the chapter has changed since.
  inv.stamp = lineStamp(chapter, prefix);
  inv.reachStamp = reachStamp(o.study.chapters, chapter, prefix);
  // And by line (§5.244): a whole chapter's inventory cut to a subtree reads that subtree's stamps, so a subtree applied
  // elsewhere in the chapter leaves it good. The ways in for audit.json's subtrees at or below the line.
  inv.lineStamps = lineStamps(chapter, prefix);
  const subtreeLines = Object.keys(state?.subtrees[chapter.id] ?? {}).flatMap((l) => {
    const at = nodeAtSans(chapter, sansOf(l));
    return at && at.path.length > prefix.length && prefix.every((x, i) => at.path[i] === x) ? [at.path] : [];
  });
  inv.reachStamps = Object.fromEntries(subtreeLines.map((p) => [lineOf(chapter, p), reachStamp(o.study.chapters, chapter, p)]));
  return { inv, sideMissing: side.unknown.length };
}

async function inventoryCommand(): Promise<number> {
  const o0 = open();
  const chapter0 = chapterOf(o0);
  const prefix = prefixOf(chapter0);
  // His alternatives are not drilled (§5.255): read without them, and said in the head.
  const { o, chapter, alt, words: altWords } = drilledOnly(o0, chapter0, prefix);
  const look = await lookups();
  const state = notesOf(o).read(auditStatePath(o.sid)) === undefined ? undefined : stateOf(o);
  const { inv, sideMissing } = await inventoryFor(o, chapter, prefix, look, state);
  look.close();
  if (alt.left.length) inv.alternatives = alt.left.map((a) => `${a.line} (${a.chapter})`);
  if (flags.has('out')) writeFileSync(flags.get('out')!, `${JSON.stringify(inv, null, 1)}\n`);
  say(`Games: ${look.sourceText}.`);
  if (altWords) say(altWords);
  say(inventoryText(inv, state?.exceptions ?? []));
  const s = look.stats();
  note(`explorer requests ${s.explorerRequests ?? 0}${s.explorer429 ? `, refused ${s.explorer429}` : ''}${s.localRequests ? `, local ${s.localRequests}` : ''}`);
  // Exit 1 only for a missing answer: a position past the index is a limit the file names (it is written either way).
  return inv.unknown.length || sideMissing ? 1 : 0;
}

/** Whether a position's missing answer is the local index's limit: past the plies it keeps (none with Lichess's explorer). */
function pastOf(look: Lookups): (fen: string) => boolean {
  return (fen) => look.pastIndex().some((f) => fenKey(f) === fenKey(fen));
}

type Visited = ReturnType<typeof visits> extends Generator<infer V> ? V : never;

/** The Stockfish screen's row for each move of ours given: its score, the engine's best, the mark, the moves ahead of it. */
async function screenRowsOf(chapter: Chapter, jobs: readonly Visited[], E: ReturnType<typeof engines>, nodes: number, label = 'screen') {
  const side = sideOf(chapter);
  let done = 0;
  // A line a minute at most apart: the screen's first minutes used to print nothing (§5.233).
  const tick = ticking(() => `${label}: ${done} of ${jobs.length} moves of ours (${E.counts().cached} answered from --sf-cache, ${E.counts().searched} searched)`, note);
  const rows = await Promise.all(
    jobs.map(async (v) => {
      const fen = makeFen(v.before.toSetup());
      const top = (await E.search({ fen, nodes, lines: 3 })).map((l) => ({ san: makeSan(v.before, parseUciMove(v.before, l.pv[0]!)!), score: l.score }));
      let ours = top.find((t) => t.san === v.node.san);
      if (!ours) {
        const move = parseSan(v.before, v.node.san);
        if (!move || !isNormal(move)) throw new Error(`not a move: ${v.node.san}`);
        const found = await E.search({ fen, nodes: Math.round(nodes / 2), moves: [standardUci(v.before, move)] });
        ours = { san: v.node.san, score: found[0]!.score };
      }
      const sign = side === 'white' ? 1 : -1;
      const behindBy = top[0] ? sign * (cpOf(top[0].score) - cpOf(ours.score)) : 0;
      const mark = screenMark(behindBy, sign * cpOf(ours.score));
      const advice = mark === 'FLAG' && top[0] ? flagAdvice(sign * cpOf(ours.score), sign * cpOf(top[0].score)) : '';
      const ahead = movesAhead(sign * cpOf(ours.score), top.map((t) => ({ san: t.san, cp: sign * cpOf(t.score) })));
      done++;
      return { line: lineOf(chapter, v.path), before: lineOf(chapter, v.path.slice(0, -1)), san: v.node.san, ours: pawns(ours.score), behind: behindBy / 100, oursCp: sign * cpOf(ours.score), bestCp: top[0] ? sign * cpOf(top[0].score) : sign * cpOf(ours.score), bestSan: top[0]?.san ?? v.node.san, flag: mark === 'FLAG', mark, ahead, ...(advice ? { advice } : {}), top: top.map((t) => `${t.san} ${pawns(t.score)}`) };
    }),
  ).finally(() => tick.stop());
  return rows;
}

async function screen(): Promise<number> {
  const o = open();
  const chapter = chapterOf(o);
  const prefix = prefixOf(chapter);
  const nodes = num('nodes', 1_000_000);
  const E = engines();
  const jobs = [...visits(chapter)].filter((v) => v.ours && prefix.every((s, i) => v.path[i] === s) && v.path.length > prefix.length);
  note(`screen: ${jobs.length} moves of ours, ${await E.name()} at ${nodes.toLocaleString('en')} nodes`);
  const rows = await screenRowsOf(chapter, jobs, E, nodes);
  E.quit();
  note(`Stockfish: ${E.counts().searched} search(es) run, ${E.counts().cached} answered from --sf-cache`);
  say(`Stockfish screen: ${await E.name()}, ${nodes.toLocaleString('en')} nodes, one thread. Scores from White's side; FLAG: ours is 0.50 or more behind the best; NEAR: 0.25 to 0.50 behind (to Practical when it is the first move of ours in a branch that becomes a clickable line).`);
  // The system test with every marked row (rules.md section 2, PLAN.md §5.228): the reach from the inventory, when given.
  const inv = flags.has('inventory') ? (JSON.parse(readFileSync(flags.get('inventory')!, 'utf8')) as Inventory) : undefined;
  const reachOf = (path: readonly string[]): number | undefined => inv?.rows.find((r) => r.path.length === path.length - 2 && r.path.every((s, i) => s === path[i]))?.replies.find((x) => x.san === path.at(-2))?.reachAll;
  const continued = continuedAt(o.study.chapters);
  const tests = new Map(jobs.map((v, i) => [i, rows[i]!.mark ? systemTest(chapter, v.path, rows[i]!.ahead.length ? rows[i]!.ahead : [(rows[i]!.top[0] ?? '').split(' ')[0]!], continued, reachOf(v.path)) : undefined]));
  rows.forEach((r, i) => {
    const t = tests.get(i);
    if (t) Object.assign(r, { system: t });
  });
  for (const r of rows as (typeof rows[number] & { system?: SystemTest })[]) {
    say(`${r.mark.padEnd(4)} ${r.behind.toFixed(2).padStart(5)} | ${r.line} | ours ${r.ours} | ${r.top.join(', ')}${r.advice ? ` | ${r.advice}` : ''}`);
    if (r.mark === 'WON') say(`           ${WON_TEXT}`);
    if (r.system) say(`           ${systemTestText(r.system)}`);
  }
  if (flags.has('out')) writeFileSync(flags.get('out')!, `${JSON.stringify({ engine: await E.name(), nodes, rows }, null, 1)}\n`);
  say(`\n${rows.length} moves, ${rows.filter((r) => r.mark === 'FLAG').length} flagged, ${rows.filter((r) => r.mark === 'NEAR').length} near${rows.some((r) => r.mark === 'WON') ? `, ${rows.filter((r) => r.mark === 'WON').length} WON (behind while both win by ${WON_CP / 100} or more: no finding)` : ''}.`);
  if (flags.has('practical')) {
    // Our move first, the engine's best as the other candidate: the flags, and the near ones to keep where they head a branch that becomes a clickable line.
    const positions = rows.filter((r) => r.mark && r.mark !== 'WON').map((r) => ({ moves: r.before, candidates: [r.san, ...r.ahead], label: `screen ${r.mark} ${r.behind.toFixed(2)}: ${r.line}` }));
    mkdirSync(join(flags.get('practical')!, '..'), { recursive: true });
    writeFileSync(flags.get('practical')!, `${JSON.stringify(positions, null, 1)}\n`);
    say(`wrote ${flags.get('practical')}: ${positions.length} positions for audit.ts practical (our move first, then every move the screen has 0.25 or more ahead of it). Keep every FLAG; keep a NEAR where it is the first move of ours in a branch that becomes a clickable line (audit.ts judge --screen names them: TEST FIRST).`);
  }
  return 0;
}

/* ------------------------------------------------------------------ pass 1: the moves (PLAN.md §5.231) */

/**
 * Pass 1's table: every move of ours in a chapter (or a subtree, --line) that a script flags, with
 * every number beside it (moves.ts). The screen (FLAG; NEAR where the position is reached about 1 in
 * 1,000 or more; since §5.256 Practical at d3 at every position with a move of ours too: PRACTICAL), ChessDB's best 0.30 or more ahead of ours (the cache's answers but those an exploration
 * made stale; the missing ones asked unless --chessdb-offline), the WEAK and MARK moves of ours in comment
 * lines (clickables, or its --out file given as --clickables), then Practical with the study's flags
 * on what is to settle (depth 5, depth 7 where the other is within 3 points or ahead), ChessDB's
 * depth at each, the system test, and whether the move is his or one he decided. It writes into
 * --dir: moves.txt, moves.md, moves.json, the Practical files under practical/, and where the time went
 * (moves-parts.txt; each part's begin and end appended to moves-steps.log, §5.233).
 */
/** Whose a move of the chapter's tree is, by the commit that brought it (moves.ts moveWriter); the chapter's versions read once each. */
/** A chapter as a commit of the checkout holds it (undefined where it cannot be read), each read once. */
async function movesCommand(): Promise<number> {
  if (flags.has('since')) return movesSince();
  const o0 = open();
  const chapter0 = chapterOf(o0);
  const prefix = flags.has('line') ? prefixOf(chapter0) : [];
  return (await movesOn(o0, chapter0, prefix, need('dir'))).code;
}

/**
 * What `moves --since <rev>` narrows a chapter's run to (§5.266): the moves of ours the working tree adds or changes
 * (moveId), the comment lines put in as moves (graftComments) so theirs are screened as the tree's; one steps log and
 * one Practical folder for all the chapters (a position met in two is run once).
 */
interface MovesScope {
  since: string;
  ids: Set<string>;
  steps: string;
  practical: string;
  /** His alternative this run reads as drilled (§5.269): its first move's path (the run's line is the position before it). */
  keep?: string[];
}

/** A chapter's `moves` run: the table, its files in `dir`, and what it screened (moves.json's `screened`, §5.266). */
async function movesOn(o0: Opened, chapter0: Chapter, prefix: string[], dir: string, scope?: MovesScope): Promise<{ code: number; text: string; md: string; timing: string; screened: ScreenedMove[]; rows: number }> {
  // His alternatives are not drilled (§5.255): not screened, no trigger reads them (TWO would flag every one), named in the head.
  const { o, chapter: drilled, alt, words: altWords } = drilledOnly(o0, chapter0, prefix, scope?.keep ?? prefix);
  // --since (§5.266): the comment lines put in as moves, so a move of ours added in one is screened as the tree's are.
  const g = scope ? graftComments(drilled, prefix) : undefined;
  const chapter = g?.chapter ?? drilled;
  const oS: Opened = g ? { ...o, study: { ...o.study, chapters: withChapter(o.study.chapters, g.chapter) } } : o;
  const inScope = (before: Position, san: string) => !scope || scope.ids.has(moveId(fenKey(makeFen(before.toSetup())), san));
  const state = stateOf(o);
  const pdir = scope?.practical ?? join(dir, 'practical');
  mkdirSync(pdir, { recursive: true });
  mkdirSync(dir, { recursive: true });
  const nodes = num('nodes', 1_000_000);
  // ChessDB's answers an exploration made stale are dropped from the cache folder before it is read (§5.255): the lookups
  // keep the folder in memory from their start, so a drop made after it took nothing out of this run, and the run read the
  // stale answers while its words said they were asked again.
  const stale = dropStale(o, need('cache'));
  const look = await lookups();
  const below = (path: readonly string[]) => prefix.every((x, i) => path[i] === x);
  // Each part timed and counted (parts.ts, §5.233): printed at the end, written to moves-parts.txt, and each part's
  // begin and end appended to moves-steps.log as it ends (steps.log's format), so a run cut short leaves what it did.
  const parts: Part[] = [];
  const stepsFile = scope?.steps ?? join(dir, 'moves-steps.log');
  const part = async <T>(name: string, work: () => Promise<T>, counted: (r: T) => { cache: number; asked: number; note: string }): Promise<T> => {
    const t0 = Date.now();
    const r = await work();
    const p: Part = { name, ms: Date.now() - t0, ...counted(r) };
    parts.push(p);
    appendFileSync(stepsFile, partSteps('moves', p, Date.now()));
    return r;
  };
  const delta = (kind: 'explorer' | 'chessdb', l: Lookups, before: { cache: number; asked: number }) => ({ cache: l.counts()[kind].cache - before.cache, asked: l.counts()[kind].asked - before.asked });
  // The reach of every position, over every move order (the inventory's count).
  const fens = positionsNeeded(oS.study.chapters, chapter, prefix);
  note(`moves: ${fens.length} positions' games`);
  note(planText(await look.plan(fens), 'moves: the games for reach'));
  const games0 = look.counts().explorer;
  const games = await part('games (reach)', () => fetchAll(fens, (f) => look.explorer(f), 'explorer', () => delta('explorer', look, games0)), (got) => ({ ...delta('explorer', look, games0), note: `the games at ${fens.length} position(s) for their reach; ${fens.filter((f) => !got.has(f)).length} without an answer` }));
  const owners = ownerFiles(o, state);
  const inv = inventory(oS.study.chapters, chapter, prefix, (fen) => games.get(fen), owners.map((f) => f.chapter));
  const reachOf = (path: readonly string[]): number | undefined => (path.length < 2 ? 1 : inv.rows.find((r) => r.path.length === path.length - 2 && r.path.every((x, i) => x === path[i]))?.replies.find((x) => x.san === path.at(-2))?.reachAll);
  const continued = continuedAt(oS.study.chapters);
  const whoOf = whoseMoveOf(o, state, chapter).of;
  const found: MoveFlag[] = [];
  // The siblings' move where ours differs from it (§5.259): a candidate at the screen and at every flag there, SIBLING at d3.
  const sibs = siblingMoves({ chapter, prefix, games: (f) => games.get(f) });
  const siblingAt = (before: string, ours: string): SiblingMove | undefined => {
    const k = lineFenKey(before);
    const s = k === undefined ? undefined : sibs.get(k);
    return s && bareSan(s.move) !== bareSan(ours) ? { move: s.move, text: s.text } : undefined;
  };

  // 1. The screen.
  const E = engines();
  const jobs = [...visits(chapter)].filter((v) => v.ours && below(v.path) && v.path.length > prefix.length && inScope(v.before, v.node.san));
  note(`moves: the screen, ${jobs.length} moves of ours, ${await E.name()} at ${nodes.toLocaleString('en')} nodes`);
  const screened = await part('screen', () => screenRowsOf(chapter, jobs, E, nodes, 'moves: the screen'), () => ({ cache: E.counts().cached, asked: E.counts().searched, note: `Stockfish at ${jobs.length} move(s) of ours: answers from --sf-cache, searches run` }));
  E.quit();
  jobs.forEach((v, i) => {
    const r = screened[i]!;
    const reach = reachOf(v.path);
    if (r.mark !== 'FLAG' && !(r.mark === 'NEAR' && (reach ?? 0) >= NEAR_REACH)) return;
    const others = r.ahead.length ? r.ahead : [(r.top[0] ?? '').split(' ')[0]!].filter(Boolean);
    found.push({ before: r.before, ours: r.san, line: r.line, where: 'tree', sources: [{ kind: r.mark as MoveSource, text: `${r.behind.toFixed(2)} behind (ours ${r.ours}; ${r.top.join(', ')})${r.advice ? `; ${r.advice}` : ''}` }], others, ...(reach !== undefined ? { reach } : {}), ...whoOf(v.path), ...((() => { const t = systemTest(chapter, v.path, others, continued, reach); return t ? { system: t } : {}; })()) });
  });
  const ort = flags.has('ort-node') ? { ortNode: flags.get('ort-node')! } : {};
  const explorer = await practicalExplorer();
  const batchesDir = join('notes', o.sid, 'batches');
  let reuseSaid = '';
  const runPractical = async (name: string, items: readonly unknown[], depth: number, partName = `Practical d${depth}`, extra: readonly string[] = []): Promise<PracticalPosition[] | undefined> => {
    if (!items.length || flags.has('no-practical')) return undefined;
    const pin = join(pdir, `${name}.json`);
    const pout = join(pdir, `${name}_out.json`);
    writeFileSync(pin, `${JSON.stringify(items, null, 1)}\n`);
    const a0 = practicalArgs(state, { positions: pin, cache: need('cache'), out: pout, depth, explorer, ...ort });
    if (!a0) fail(`${auditStatePath(o.sid)} has no "practical": the flags every Practical run for this study carries`);
    const a = [...a0, ...extra];
    const summary = join(pdir, `${name}_summary.json`);
    note(`moves: ${partName === `Practical d${depth}` ? `Practical depth ${depth}` : partName} on ${items.length} position(s): node scripts/practical.ts ${a.join(' ')}`);
    const t0 = Date.now();
    // Watched as its watchdog would (§5.257): a run that sits after its work is ended from here, its code read from its summary.
    const ran = await runOwn([PRACTICAL_SCRIPT, ...a, '--summary', summary], { name: 'practical.ts', stdio: ['ignore', 'ignore', 'inherit'], tail: 8 });
    const status = practicalStatus(ran.status, summary);
    const sum = existsSync(summary) ? (JSON.parse(readFileSync(summary, 'utf8')) as PracticalSummary) : undefined;
    // Positions taken from the batch folders' kept reports (§5.266) count as from the cache, each report named.
    const p: Part = { name: partName, ms: Date.now() - t0, cache: (sum?.resumed ?? 0) + (sum?.reused ?? 0), asked: sum?.asked ?? 0, note: sum ? `${items.length} position(s): ${sum.resumed} already in the report, ${reuseWords(sum, batchesDir)}${sum.asked} run; requests: ${sum.local} local explorer, ${sum.explorer} Lichess explorer, ${sum.chessdb} ChessDB (${sum.chessdbLimited ?? 0} refused for its rate limit and asked again)` : `${items.length} position(s); no summary (status ${status})` };
    if (sum && extra.length) reuseSaid = reuseWords(sum, batchesDir);
    parts.push(p);
    appendFileSync(stepsFile, partSteps('moves', p, Date.now()));
    // 4: the local explorer did not answer, or stopped: the table is not written with rows it could not value.
    if (status === 4 && sum?.stoppedBy === 'chessdb') fail(`moves: Practical stopped: ChessDB kept refusing for its rate limit (its words above).${wordsText(ran)} Nothing was written; wait a while, make sure no other process asks ChessDB, and run the same command (Practical resumes from ${join(dir, 'practical')}).`);
    if (status === 4) fail(`moves: Practical stopped: the local explorer at ${explorer} does not answer.${wordsText(ran)} Nothing was written; start it again and run the same command (Practical resumes from ${join(dir, 'practical')}).`);
    if (status !== 0) note(`moves: Practical exited ${status}: the rows it did not answer say NOT RUN.${wordsText(ran)}`);
    return existsSync(pout) ? (JSON.parse(readFileSync(pout, 'utf8')) as { positions: PracticalPosition[] }).positions : undefined;
  };

  // 1b. The screen's second part (§5.256, the owner's word of 2026-12-05): Practical at d3 at every position with a move of
  // ours, on the panel's own rows and our move; another candidate the gap or more above ours flags it (PRACTICAL), on to d5
  // and d7 as every flag goes. One entry a position (two move orders into it are one); practical.ts resumes its report and
  // shares the cache folder, so a position or a subtree met before is not asked again.
  const screenDepth = num('practical-screen-depth', SCREEN_DEPTH);
  if (![1, 3, 5].includes(screenDepth)) fail('--practical-screen-depth is 1, 3 or 5 (the panel\'s d1, d3, d5)');
  const screenGap = num('practical-gap', state.screen?.practicalGap ?? PRACTICAL_GAP);
  if (!(screenGap > 0)) fail('--practical-gap takes points above 0');
  const screenOff = flags.has('no-practical-screen') ? '--no-practical-screen' : flags.has('no-practical') ? '--no-practical' : undefined;
  const siblingGap = num('sibling-gap', state.screen?.siblingGap ?? SIBLING_GAP);
  if (!(siblingGap > 0)) fail('--sibling-gap takes points above 0');
  const screenJobs = jobs.map((v) => {
    const before = lineOf(chapter, v.path.slice(0, -1));
    const sib = siblingAt(before, v.node.san);
    return { v, before, ours: v.node.san, ...(sib ? { sib, extra: [sib.move] } : {}) };
  });
  const screenItems = screenOff ? [] : screenPositions(screenJobs);
  // The batch folders' kept reports of this screen (§5.266): practical.ts takes a position from one where everything that
  // decides it is the same, at most --reuse-days (audit.json's screen.reuseDays, 14; 0 no limit) old; --no-reuse none.
  const reuseDays = num('reuse-days', state.screen?.reuseDays ?? REUSE_DAYS);
  if (!(reuseDays >= 0)) fail('--reuse-days takes 0 or more (0: no age limit)');
  const keptFiles = flags.has('no-reuse') ? [] : keptScreensAround(join(o.side.dir, batchesDir), screenDepth, [dir, pdir, need('dir')]);
  const reuseArgs = keptFiles.length ? [...keptFiles.flatMap((f) => ['--reuse', f]), '--reuse-days', String(reuseDays)] : [];
  const report3 = await runPractical(`p${screenDepth}-screen`, screenItems, screenDepth, `Practical d${screenDepth} screen`, reuseArgs);
  const reuseHead = flags.has('no-reuse') ? ' Kept reports: none read (--no-reuse).' : !keptFiles.length ? ' Kept reports: none in the batch folders at this depth.' : reuseSaid ? ` Of these: ${reuseSaid.replace(/, $/, '')} (kept reports at most ${reuseDays ? `${reuseDays} day(s)` : 'any number of days'} old, the same settings and moves asked).` : '';
  const screenNamed: { line: string; text: string; path: string[] }[] = [];
  // What this run screened, for the push check (§5.266, audit.ts screened): each move of ours and the d3 screen's reading.
  const fromComment = (path: readonly string[]) => (g ? g.origin.get(path.join(' ')) : undefined);
  const screenedMoves: ScreenedMove[] = screenJobs.map(({ v, before, ours }) => ({ cid: chapter.id, key: fenKey(makeFen(v.before.toSetup())), san: ours, line: lineOf(chapter, v.path), where: fromComment(v.path) ? 'comment' : 'tree', practical: report3 ? screenRead(report3, before, ours, { gap: screenGap, depth: screenDepth }).kind : 'not run' }));
  const screenCount = { flag: 0, named: 0, holds: 0, 'not run': 0 };
  let siblingFlags = 0;
  if (report3) {
    for (const { v, before, ours, sib } of screenJobs) {
      const s3 = sib ? siblingRead(report3, before, ours, sib, { gap: siblingGap, depth: screenDepth }) : undefined;
      if (s3) {
        siblingFlags++;
        const reach = reachOf(v.path);
        const t = systemTest(chapter, v.path, s3.others, continued, reach);
        found.push({ before, ours, line: lineOf(chapter, v.path), where: 'tree', sources: [{ kind: 'SIBLING', text: s3.text }], others: s3.others, ...(reach !== undefined ? { reach } : {}), ...whoOf(v.path), ...(t ? { system: t } : {}) });
      }
      const r = screenRead(report3, before, ours, { gap: screenGap, depth: screenDepth });
      screenCount[r.kind]++;
      if (r.kind === 'named') screenNamed.push({ line: lineOf(chapter, v.path), text: r.text, path: v.path });
      if (r.kind !== 'flag') continue;
      const reach = reachOf(v.path);
      const t = systemTest(chapter, v.path, r.others, continued, reach);
      found.push({ before, ours, line: lineOf(chapter, v.path), where: 'tree', sources: [{ kind: 'PRACTICAL', text: r.text }], others: r.others, ...(reach !== undefined ? { reach } : {}), ...whoOf(v.path), ...(t ? { system: t } : {}) });
    }
    note(`moves: the Practical screen (d${screenDepth}, PRACTICAL from ${screenGap} points): ${screenCount.flag} flagged, ${screenCount.named} named (not complete or UNVALUED, not flagged on their own), ${screenCount.holds} holding${screenCount['not run'] ? `, ${screenCount['not run']} with no answer` : ''}, of ${screenJobs.length} move(s) of ours at ${screenItems.length} position(s)`);
  }
  const sibCount = screenJobs.filter((j) => j.sib).length;
  const siblingWords = (n: number) => `The siblings' move (§5.259): at ${sibCount} move(s) of ours the study meets two or more of the other replies to Black's last move with another move (siblings.ts), asked beside ours at d${screenDepth} and at every flag there; SIBLING where it is ${siblingGap}+ points above ours: ${n} flagged.`;
  const screenWords = screenOff
    ? `Practical screen: NOT RUN (${screenOff}).`
    : !screenItems.length
      ? 'Practical screen: no position with a move of ours.'
      : report3
        ? `Practical screen (§5.256): d${screenDepth} at ${screenItems.length} position(s) with a move of ours (the panel's own rows and our move; the study's flags), PRACTICAL where another candidate is ${screenGap}+ points above ours: ${screenCount.flag} flagged, ${screenCount.named} named below (not complete or UNVALUED at d${screenDepth}, not flagged on their own), ${screenCount.holds} holding${screenCount['not run'] ? `, ${screenCount['not run']} NOT RUN (no answer)` : ''}.${reuseHead} ${siblingWords(siblingFlags)}`
        : `Practical screen: NOT RUN (Practical wrote no report at d${screenDepth}; its words above).`;

  // 2. ChessDB's best 0.30 or more ahead of ours. The cache stands but where an exploration can have changed an answer
  // (dropStale, §5.233); what is missing is asked (ChessDB is free, three lookups at a time), unless --chessdb-offline.
  const cdbOffline = flags.has('chessdb-offline') || flags.has('offline');
  const cdbLook = cdbOffline ? createLookups({ cacheDir: need('cache'), token: '', offline: true }) : look;
  // The positions where we move, in the part asked about (behindRows walks the whole chapter: the others go unanswered and uncounted).
  const ourFens = [...new Set(jobs.map((v) => makeFen(v.before.toSetup())))];
  // The opponent's positions too: the critical-reply trigger reads ChessDB there (below).
  // With --since only the replies right before the moves screened (the critical-reply trigger's positions for them).
  const jobParents = new Set(jobs.map((v) => v.path.slice(0, -1).join(' ')));
  const theirFens = [...new Set([...visits(chapter)].filter((v) => !v.ours && below(v.path) && v.path.length > prefix.length && (!scope || jobParents.has(v.path.join(' ')))).map((v) => makeFen(v.before.toSetup())))];
  const cdbFens = [...new Set([...ourFens, ...theirFens])];
  const cdb0 = cdbLook.counts().chessdb;
  // The words match the counts (§5.255): each of the part's positions once, answered from the cache or asked; of those asked,
  // the ones whose cached answer was dropped as stale, the rest not in the cache; the folder's whole drop said apart.
  const cdbWords = (got: ReadonlyMap<string, ChessdbAnswer>) => chessdbCountsText({
    positions: cdbFens.length,
    ours: ourFens.length,
    ...delta('chessdb', cdbLook, cdb0),
    staleAsked: cdbFens.filter((f) => stale.fens.has(fenKey(f)) && cdbLook.asked('chessdb').has(fenKey(f))).length,
    staleHere: cdbFens.filter((f) => stale.fens.has(fenKey(f))).length,
    unanswered: cdbFens.filter((f) => !got.has(f)).length,
    offline: cdbOffline,
    dropped: stale.dropped,
  });
  let cdbSaid = '';
  const cdbAnswers = await part('ChessDB', () => fetchAll<ChessdbAnswer>(cdbFens, (f) => cdbLook.chessdb(f), 'ChessDB', () => delta('chessdb', cdbLook, cdb0)), (got) => {
    cdbSaid = cdbWords(got);
    return { ...delta('chessdb', cdbLook, cdb0), note: cdbSaid };
  });
  if (cdbLook !== look) cdbLook.close();
  const swept = { ...behindRows(chapter, (f) => cdbAnswers.get(f)), ours: ourFens.length, unknown: ourFens.filter((f) => !(cdbAnswers.get(f)?.moves ?? []).some((m) => Number.isFinite(m.score))).length };
  for (const b of swept.rows) {
    const path = [...sansOf(b.line), b.ours];
    const at = nodeAtSans(chapter, path);
    if (!at || !below(at.path) || at.path.length <= prefix.length) continue;
    const reach = reachOf(at.path);
    const t = systemTest(chapter, at.path, [b.best], continued, reach);
    found.push({ before: lineOf(chapter, at.path.slice(0, -1)), ours: at.path.at(-1)!, line: lineOf(chapter, at.path), where: 'tree', sources: [{ kind: 'CDB', text: `ChessDB ${(b.gap / 100).toFixed(2)} behind its ${b.best} (${(b.oursCp / 100).toFixed(2)} against ${(b.bestCp / 100).toFixed(2)})` }], others: [b.best], ...(reach !== undefined ? { reach } : {}), ...whoOf(at.path), ...(t ? { system: t } : {}) });
  }
  note(`moves: ${cdbSaid}; ${swept.unknown} of the ${swept.ours} where we move with no eval`);

  // 2b. The owner's other triggers for a close call (rules.md section 2; closecalls.ts): the win rate, a critical reply, the same position met with another move.
  // The win rate needs the games where we move too, which the inventory does not ask for: asked of a local index (free),
  // of Lichess only with --games-ask (at 16 a minute, up to an hour on a big chapter); from the cache otherwise.
  const gamesLook = look.source.kind === 'local' || flags.has('games-ask') ? look : createLookups({ cacheDir: need('cache'), token: '', offline: true });
  const wanted = ourFens.filter((f) => !games.has(f));
  note(planText(await gamesLook.plan(wanted), 'moves: the games where we move (win rates)'));
  const ours0 = gamesLook.counts().explorer;
  const ourGames = await part('games (win rates)', () => fetchAll(wanted, (f) => gamesLook.explorer(f), 'explorer', () => delta('explorer', gamesLook, ours0)), (got) => ({ ...delta('explorer', gamesLook, ours0), note: `the games at ${wanted.length} position(s) where we move${gamesLook === look ? '' : ' (from the cache alone: --games-ask asks Lichess)'}; ${wanted.filter((f) => !got.has(f)).length} without` }));
  if (gamesLook !== look) gamesLook.close();
  for (const [f, g] of ourGames) games.set(f, g);
  const rateUnknown = wanted.filter((f) => !ourGames.has(f)).length;
  const cc = closeCalls(chapter, (f) => games.get(f), (f) => cdbAnswers.get(f), { ratings: look.source.kind === 'lichess' });
  const triggers = { RATE: 0, CRITICAL: 0, TWO: 0, criticalNoOther: 0 };
  const flagAt = (path: readonly string[], kind: MoveSource, text: string, others: string[]) => {
    const at = nodeAtSans(chapter, [...path]);
    if (!at || !below(at.path) || at.path.length <= prefix.length) return false;
    const reach = reachOf(at.path);
    const t = systemTest(chapter, at.path, others, continued, reach);
    found.push({ before: lineOf(chapter, at.path.slice(0, -1)), ours: at.path.at(-1)!, line: lineOf(chapter, at.path), where: 'tree', sources: [{ kind, text }], others, ...(reach !== undefined ? { reach } : {}), ...whoOf(at.path), ...(t ? { system: t } : {}) });
    triggers[kind as 'RATE' | 'CRITICAL' | 'TWO']++;
    return true;
  };
  for (const d of cc.decisions) {
    for (const f of d.flags.filter((x) => x.startsWith('score: '))) {
      const other = /^score: (\S+) /.exec(f)?.[1];
      if (other) flagAt(d.path, 'RATE', `the win rate: ${f.slice('score: '.length)}`, [other]);
    }
  }
  for (const c of cc.critical) {
    const replyPath = c.path;
    const reply = replyPath && nodeAtSans(chapter, replyPath);
    if (!replyPath || !reply) continue;
    // The position after the reply, where we answer: ChessDB's best there and the most played other move, so Practical weighs ours against something.
    const fen = makeFen(reply.pos.toSetup());
    const cdbBest = (cdbAnswers.get(fen)?.moves ?? []).filter((m) => Number.isFinite(m.score)).map((m) => m.san);
    const played = (games.get(fen)?.moves ?? []).map((m) => m.san);
    for (const answer of reply.node.children) {
      const others = [cdbBest.find((m) => bareSan(m) !== bareSan(answer.san)), played.find((m) => bareSan(m) !== bareSan(answer.san))].filter((m): m is string => !!m);
      if (!others.length) {
        triggers.criticalNoOther++;
        continue;
      }
      flagAt([...replyPath, answer.san], 'CRITICAL', `a critical reply before it: ${c.line}, ${c.text}`, [...new Set(others)]);
    }
  }
  // The same position met with another move of ours anywhere in the study (whatever the move order).
  const movesAt = new Map<string, { san: string; line: string }[]>();
  for (const ch of oS.study.chapters) {
    for (const v of visits(ch)) {
      if (!v.ours) continue;
      const k = positionKeyOf(v.before);
      const list = movesAt.get(k) ?? [];
      if (!list.some((x) => bareSan(x.san) === bareSan(v.node.san))) list.push({ san: v.node.san, line: `${lineOf(ch, v.path)}${ch.id === chapter.id ? '' : ` (${chapterName(ch)})`}` });
      movesAt.set(k, list);
    }
  }
  // The first move of the alternative read as drilled is another move of ours at its position by definition (§5.255): no TWO
  // there (§5.269); a position inside it met with another move elsewhere is flagged as any.
  const keptFirst = alt.kept?.ours && alt.kept.cid === chapter.id ? alt.kept.path.join(' ') : undefined;
  // A choice's branches (§5.283) are one move in the app's sense, never a TWO (§5.284): only a position whose moves of ours
  // no one choice holds (two chapters, or two move orders each with its own move) is flagged.
  const notChoice = twoMovesNotChoice(oS.study.chapters).keys;
  for (const v of jobs) {
    if (v.path.join(' ') === keptFirst || !notChoice.has(positionKeyOf(v.before))) continue;
    const elsewhere = (movesAt.get(positionKeyOf(v.before)) ?? []).filter((x) => bareSan(x.san) !== bareSan(v.node.san));
    if (elsewhere.length) flagAt(v.path, 'TWO', `the same position is met with ${elsewhere.map((x) => `${x.san} in ${x.line}`).join('; ')}`, elsewhere.map((x) => x.san));
  }
  note(`moves: the close-call triggers: ${triggers.RATE} RATE (the win rate), ${triggers.CRITICAL} CRITICAL (an answer to a critical reply${triggers.criticalNoOther ? `; ${triggers.criticalNoOther} with no other move to weigh it against, left out` : ''}), ${triggers.TWO} TWO (the same position, another move)`);

  // 3. The moves of ours in comment lines that clickables marks WEAK or MARK.
  // With --since only the comments that hold a move screened (§5.266).
  const scopeComments = new Set(jobs.flatMap((v) => fromComment(v.path)?.at.join(' ') ?? []));
  const list = comments(o).filter((c) => c.chapter.id === chapter.id && (!scope || scopeComments.has(c.v.path.join(' '))) && playedLines(c.text, c.v.after, c.v.before).some((p) => p.placed && p.sans.length));
  // A clickables run given (--clickables, its --out file) answers every comment that still reads as it did; the rest are checked now.
  const checks: { c: (typeof list)[number]; check: CommentCheck; whose?: Whose }[] = [];
  let fromFile = 0;
  let won = 0;
  if (flags.has('clickables')) {
    const file = JSON.parse(readFileSync(flags.get('clickables')!, 'utf8')) as { comments: SweepComment[] };
    for (const r of file.comments.filter((x) => x.cid === chapter.id)) {
      const c = list.find((x) => x.v.path.join(' ') === r.path.join(' ') && x.text === r.text);
      // A file made before the WON rule (§5.230) can hold a WEAK on a move that wins by 2.00 or more: read again by the rule.
      if (c) {
        won += wonAgain(r.check, sideOf(chapter));
        checks.push({ c, check: r.check });
      }
    }
    fromFile = checks.length;
    note(`moves: the comment lines from ${flags.get('clickables')}: ${checks.length} of ${list.length} comment(s) still read as they did${won ? `; ${won} WEAK finding(s) there are WON by the rule now (ours +${(WON_CP / 100).toFixed(2)} or more), not flags` : ''}`);
  }
  const left = list.filter((c) => !checks.some((x) => x.c === c));
  const clickCounts = { cache: fromFile, asked: 0, note: `${list.length} comment(s): ${fromFile} from ${flags.get('clickables') ?? 'no --clickables file'}, ${left.length} checked` };
  if (left.length) {
    note(`moves: clickables on ${left.length} comment(s) (minutes; --clickables c.json reuses a run for those that did not change)`);
    await part('comment lines', async () => {
      const run = await checkClickables(o, left, (done) => {
        if (done % 10 === 0 || done === left.length) note(`moves: clickables ${done} of ${left.length}`);
      });
      run.close();
      left.forEach((c, i) => checks.push({ c, check: run.checks[i]! }));
      const n = run.counts();
      Object.assign(clickCounts, { cache: clickCounts.cache + n.cache, asked: n.asked, note: `${clickCounts.note}; ${n.note}` });
    }, () => clickCounts);
  } else if (list.length) parts.push({ name: 'comment lines', ms: 0, ...clickCounts });
  // Whose each comment is, read now for every comment (a --clickables file's word may be older than the history it was read on, §5.230).
  const whoseNow = whoseOf(o);
  for (const x of checks) x.whose = whoseNow(x.c, x.check.lines.map((l) => ({ index: l.index, text: l.text }))).whose;
  for (const { c, check, whose } of checks) {
    const places = linePlaces(c.text, c.v.path, c.v.after, c.v.before);
    for (const f of check.findings.filter((x) => x.kind === 'WEAK' || x.kind === 'MARK')) {
      const line = check.lines.find((l) => l.index === f.line);
      const own = line?.own.find((m) => f.text.startsWith(`${m.label} `));
      const place = places.find((p) => p.index === f.line);
      if (!line || !own || !place) continue;
      const path = [...place.start, ...line.sans.slice(0, own.at + 1)];
      const best = own.facts?.best;
      const reach = reachOf(path);
      found.push({ before: lineOf(chapter, path.slice(0, -1)), ours: own.san, line: lineOf(chapter, path), where: 'comment', comment: lineOf(chapter, c.v.path), sources: [{ kind: f.kind as MoveSource, text: f.text.slice(own.label.length + 1, own.label.length + 1 + 160) }], others: f.kind === 'WEAK' && best && best !== own.san ? [best] : [], ...(reach !== undefined ? { reach } : {}), ...(whose ? { writer: writerWords(whose) } : {}), ...(whose?.by === 'owner' ? { his: `in his own comment (${whose.how})` } : whose?.by === 'unknown' && /treated as his/.test(whose.how) ? { his: 'in a comment of no known writer, there since the chapter\'s first commit (treated as his, as clickables says)' } : {}) });
    }
  }

  // 4. Practical on what is to settle: depth 5, then depth 7 where the other is within 3 points or ahead.
  // His work in progress (audit.json's untouched, §5.243): no move at or below it is flagged.
  const untouchedLines = untouchedPaths(chapter, maybeState(o)?.untouched ?? []);
  // With --since only the moves of ours added or changed (§5.266); a comment line's move put in as a move reads as the
  // comment's (where it was written, whose the comment is).
  const inScopeFlag = (f: MoveFlag) => !scope || scope.ids.has(moveId(lineFenKey(f.before) ?? '', f.ours));
  let whoseC: ReturnType<typeof whoseOf> | undefined;
  if (g) {
    const commentAt = (at: readonly string[]) => list.find((c) => c.v.path.join(' ') === at.join(' '));
    for (const f of found) {
      const path = f.where === 'tree' && f.line ? nodeAtSans(chapter, sansOf(f.line))?.path : undefined;
      const origin = path && fromComment(path);
      if (!origin) continue;
      f.where = 'comment';
      f.comment = origin.line;
      delete f.his;
      delete f.writer;
      const c = commentAt(origin.at) ?? comments(o).find((x) => x.chapter.id === chapter.id && x.v.path.join(' ') === origin.at.join(' '));
      whoseC ??= whoseOf(o);
      const whose = c ? whoseC(c, []).whose : undefined;
      if (whose) f.writer = writerWords(whose);
      if (whose?.by === 'owner') f.his = `in his own comment (${whose.how})`;
    }
  }
  const kept = found.filter((f) => inScopeFlag(f) && !untouchedAt(untouchedLines, sansOf(f.line ?? f.before)));
  const namedKept = screenNamed.filter((n) => !untouchedAt(untouchedLines, n.path));
  if (kept.length < found.length) note(`moves: ${found.length - kept.length} flag(s) at or below his work in progress (audit.json's untouched: ${untouchedLines.map((u) => u.line).join('; ')}) left out (PLAN.md §5.243)`);
  const merged = mergeFlags(kept);
  // The siblings' move a candidate at every flag of the tree at its position (§5.259, finding c): Practical and the system
  // test weigh it (a system test without it said "no system move stands out" where the siblings' move was simply not asked).
  let siblingAdded = 0;
  for (const f of merged) {
    const sib = f.where === 'tree' && toSettle(f) ? siblingAt(f.before, f.ours) : undefined;
    if (!sib || f.others.some((x) => bareSan(x) === bareSan(sib.move))) continue;
    f.others.push(sib.move);
    siblingAdded++;
    const at = nodeAtSans(chapter, sansOf(f.line ?? `${f.before} ${f.ours}`));
    const t = at ? systemTest(chapter, at.path, f.others, continued, f.reach) : undefined;
    if (t) f.system = t;
  }
  if (siblingAdded) note(`moves: the siblings' move added as a candidate at ${siblingAdded} flagged move(s) (PLAN.md §5.259)`);
  // His own moves of ours below a flagged move of the tree (§5.241): a change would remove his deeper line, so it is a question to him.
  const movesDiscussed = maybeState(o)?.his?.absolute === true ? undefined : discussedIn(o, maybeState(o), chapter);
  // A move of his discussed otherwise than by corrections.md or the exceptions (a review list he answered, width.keep): a decision
  // of his as those are, a question at most (§5.258); the rest of his moves read as any built move (§5.241).
  for (const f of merged) {
    if (f.where !== 'tree' || !f.line || !f.his || decidedBy(f.his)) continue;
    const d = movesDiscussed?.of(sansOf(f.line));
    if (d) f.his = `his decision (${d})`;
  }
  const oursBelow = [...visits(chapter)].filter((v) => v.ours).map((v) => v.path);
  for (const f of merged) {
    if (f.where !== 'tree' || !f.line) continue;
    const at = sansOf(f.line).map((x) => x.replace(/[+#!?]/g, ''));
    const his = oursBelow.filter((p) => p.length > at.length && at.every((x, i) => p[i]!.replace(/[+#!?]/g, '') === x) && whoOf(p).his !== undefined);
    // His moves not absolute unless discussed (§5.258): only his discussed moves below make a change a question; the rest go with it, listed apart.
    const counted = movesDiscussed ? his.filter((p) => decidedBy(whoOf(p).his) || movesDiscussed.of(p) !== undefined) : his;
    if (counted.length) f.hisBelow = counted.length;
    if (his.length > counted.length) f.hisNotDiscussed = his.length - counted.length;
  }
  const positions = practicalPositions(merged);
  const report5 = await runPractical('p5', positions, 5);
  const close = report5 ? toDepth7(merged, report5) : [];
  const report7 = await runPractical('p7', practicalPositions(close), 7);

  // 5. ChessDB's depth at each position to settle.
  const depth = new Map<string, DepthRow[]>();
  const depthLook = cdbOffline ? createLookups({ cacheDir: need('cache'), token: '', offline: true }) : look;
  const depth0 = depthLook.counts().chessdb;
  const settle = merged.filter(toSettle);
  await part('ChessDB depth', async () => {
    for (const f of settle) {
      const pos = positionAfter(f.before);
      if (pos) depth.set(flagKey(f), await depthRows(depthLook, pos, [f.ours, ...f.others], false));
    }
  }, () => ({ ...delta('chessdb', depthLook, depth0), note: `ChessDB's depth at ${settle.length} position(s) to settle (their stored lines asked as needed)${cdbOffline ? '; --chessdb-offline: from the cache alone' : ''}` }));
  if (depthLook !== look) depthLook.close();

  // 6. The games' own result beside the results (§5.259): the explorer's answers at the flagged positions, held already for
  // those of the tree (the games for the reach and the win rates); a comment line's position asked as the win rates are
  // (a local index; Lichess with --games-ask; else from the cache alone).
  const fenOfLine = (line: string) => {
    const pos = positionAfter(line);
    return pos ? makeFen(pos.toSetup()) : undefined;
  };
  const settleFens = [...new Set(settle.map((f) => fenOfLine(f.before)).filter((f): f is string => f !== undefined))];
  const lacking = settleFens.filter((f) => !games.has(f));
  if (lacking.length) {
    const resultsLook = look.source.kind === 'local' || flags.has('games-ask') ? look : createLookups({ cacheDir: need('cache'), token: '', offline: true });
    const r0 = resultsLook.counts().explorer;
    const got = await part('games (results)', () => fetchAll(lacking, (f) => resultsLook.explorer(f), 'explorer', () => delta('explorer', resultsLook, r0)), (g) => ({ ...delta('explorer', resultsLook, r0), note: `the games at ${lacking.length} flagged position(s) not held already${resultsLook === look ? '' : ' (from the cache alone: --games-ask asks Lichess)'}; ${lacking.filter((f) => !g.has(f)).length} without` }));
    if (resultsLook !== look) resultsLook.close();
    for (const [f, g] of got) games.set(f, g);
  }
  const disagree = disagreeBars(state);
  const ratings = look.source.kind === 'lichess';
  const gamesOfFlag = (f: MoveFlag) => {
    const k = fenOfLine(f.before);
    return k === undefined ? undefined : games.get(k);
  };
  // Each candidate's score at equal Elo where the games are read (the owner, 2026-12-16): Lichess's games and ratings,
  // whatever explorer the games come from; GAMES DISAGREE reads it where both moves have it.
  const R = await ratingsLookups(look);
  const eqs = new Map<string, EloRead>();
  const eqAsks = new Map<string, { path: string[]; san: string }>();
  for (const r of moveRows(merged, { ...(report5 ? { report5 } : {}), ...(report7 ? { report7 } : {}), chessdb: depth, games: gamesOfFlag, ratings, disagree })) {
    if (!r.games || r.games.missing) continue;
    const path = canonical(sansOf(r.before));
    if (!path) continue;
    for (const c of r.games.candidates) eqAsks.set(`${r.before}|${bareSan(c.san)}`, { path, san: c.san });
  }
  const eq0 = R.look.counts().explorer;
  if (eqAsks.size) await part('equal Elo (Lichess)', () => equalSaid(R.look, 'moves', [...eqAsks.values()], async (did) => {
    for (const [k, x] of eqAsks) {
      const eq = await equalAt(R.look, x.path, x.san);
      did();
      if (eq) eqs.set(k, eq);
    }
  }), () => ({ ...delta('explorer', R.look, eq0), note: `Lichess's games and ratings for ${eqAsks.size} move(s) at the flagged positions, at its 16 requests a minute${R.token ? '' : ' (from the cache alone: no LICHESS_TOKEN)'}` }));
  if (eqs.size) note(`moves: equal Elo for ${eqs.size} candidate(s) from Lichess's explorer${R.token ? '' : ' (the cache folder alone: no LICHESS_TOKEN)'}`);
  // --bands (the coordinator's item, the batch h4-deep-2026-12-16): each flagged row's candidates by rating band and speed.
  const { bands, bandLooks } = await bandLookups('moves');
  const bandLines: string[] = [];
  if (bands.length) {
    const thin = num('thin', THIN_GAMES);
    for (const { b, L, ratings: rs } of bandLooks) await equalAhead(L, `moves: band ${b.name}`, [...eqAsks.values()], rs);
    for (const r of moveRows(merged, { ...(report5 ? { report5 } : {}), ...(report7 ? { report7 } : {}), chessdb: depth, games: gamesOfFlag, ratings, disagree })) {
      if (!r.games || r.games.missing || r.games.candidates.length < 2) continue;
      const path = canonical(sansOf(r.before));
      if (!path) continue;
      const cands: { san: string; cells: BandCell[] }[] = [];
      for (const c of r.games.candidates) {
        const cells: BandCell[] = [];
        for (const { b, L, ratings: rs } of bandLooks) {
          const read = await equalAt(L, path, c.san, rs);
          cells.push({ name: b.name, ...(read ? { read } : {}) });
        }
        cands.push({ san: c.san, cells });
      }
      bandLines.push(...bandMovesText(r.before || 'the start', r.ours, cands, bands, thin));
    }
    for (const x of bandLooks) x.L.close();
  }
  look.close();

  // ENGINE ONLY (his rule of 2026-12-16): the chapter's moves grow marked as resting on the engines alone (the batch folders' calls.json).
  const engineHere = engineMovesIn([chapter], engineCallsUnder([join(o.side.dir, 'notes', o.sid, 'batches')])).filter((c) => c.flag === 'ENGINE ONLY' && prefix.every((san, i) => sansOf(c.at)[i] === san));
  const engineWords = `ENGINE ONLY (his rule of 2026-12-16: a move resting on the engines alone is for a trial, never the repertoire unless explored deeply or the line is sharp): ${engineHere.length ? `${engineHere.length} move(s) grow marked so are in the chapter: ${engineHere.map((c) => `${c.at}`).join('; ')}` : 'none of the chapter\'s moves is marked so in the batch folders\' calls.json'}.`;
  // REFUTED (his rule of 2026-12-16): Stockfish from the screen (our move searched by name where its lines lack it), ChessDB from its depth rows.
  const riskN = { ...RISK_DEFAULTS, ...(state?.grow?.risk ?? {}) };
  const sfOfFlag = (f: MoveFlag) => {
    const x = screened.find((r) => r.before === f.before && bareSan(r.san) === bareSan(f.ours));
    return x ? { ours: x.oursCp, best: x.bestCp, bestSan: x.bestSan } : undefined;
  };
  const rows = moveRows(merged, { ...(report5 ? { report5 } : {}), ...(report7 ? { report7 } : {}), chessdb: depth, games: gamesOfFlag, ratings, disagree, equal: (f, san) => eqs.get(`${f.before}|${bareSan(san)}`), sf: sfOfFlag, refute: { gap: riskN.refuteGap, at: riskN.refuteAt, within: riskN.refuteWithin }, conflict: { ...CONFLICT_DEFAULTS, ...(state?.grow?.conflict ?? {}) }, cdbTie: { ...GROW_DEFAULTS.cdbTie, ...(state?.grow?.cdbTie ?? {}) }, engineGap: state?.grow?.engineGap ?? GROW_DEFAULTS.engineGap });
  const head = { chapter: `"${chapterName(chapter)}"${prefix.length ? `, ${lineOf(chapter, prefix)}` : ''} (${o.study.meta.name}, ${o.side.where})${scope ? `: the moves of ours added or changed since ${scope.since}, ${jobs.filter((v) => !fromComment(v.path)).length} in the tree and ${jobs.filter((v) => fromComment(v.path)).length} in comment lines (§5.266)` : ''}`, moves: jobs.length, settings: [
    `The screen: ${nodes.toLocaleString('en')} nodes on one thread; FLAG 0.50 or more behind, NEAR 0.25 to 0.50 where the position is reached ${oneIn(NEAR_REACH)} or more; WON rows (ours +2.00 or more) left out.`,
    screenWords,
    `ChessDB: its best 0.30 or more ahead of ours, at ${swept.ours} position(s) where we move, ${swept.unknown} with no eval. ${cdbSaid}${stale.dropped ? ` (the drop: ${stale.words})` : ''}.`,
    `Comment lines: ${checks.length} comment(s) checked by clickables (WEAK: an unmarked move of ours giving up more than 5 win%; MARK: a move shown as bad without its mark).`,
    `The close-call triggers (rules.md section 2): ${triggers.RATE} RATE (another move scores 3+ points higher over 100+ games each, ChessDB at most 3 win% lower), ${triggers.CRITICAL} CRITICAL (our answer to a reply of 10%+ after which we score under 45% over 100+ games or ChessDB gives us 0.00 or less${triggers.criticalNoOther ? `; ${triggers.criticalNoOther} answer(s) with no other move to weigh, left out` : ''}), ${triggers.TWO} TWO (the same position met with another move of ours in the study). Win rates are the games' own${look.source.kind === 'lichess' ? ', not at equal ratings' : `; ratings ${NO_RATINGS}`}.${rateUnknown ? ` RATE NOT COMPLETE: no games for ${rateUnknown} position(s) of ours${look.source.kind === 'lichess' && !flags.has('games-ask') ? ' in the cache (--games-ask asks Lichess)' : ''}.` : ''}`,
    flags.has('no-practical') ? 'Practical: NOT RUN (--no-practical).' : `Practical: the study's flags (${(state.practical ?? []).join(' ')}), depth 5 on ${positions.length} position(s), depth 7 on ${close.length}.`,
    `Results beside Practical: each candidate's prepared score from our side (wins plus half the draws), its prior (the share resting on the Practical value), and the games behind it; the readings stay on Practical.`,
    gamesHeadText(rows, disagree, ratings),
    engineWords,
    `CONFLICT (his rule of 2026-12-16, about 14:30 UTC: "the difference between 75% vs 69% practical eval is not bigger than +0.7 vs 0.0 chessdb"): the engines' gap in win points (Lichess's curve, the smaller of ChessDB's and Stockfish's) against Practical's lead, one to one; a CHANGE? where the gap is as large, else an ASK from ${CONFLICT_DEFAULTS.flag} win points, never a KEEP: ${rows.filter((r) => r.conflict).length} row(s)${rows.some((r) => r.conflict) ? `: ${rows.filter((r) => r.conflict).map((r) => `${r.line ?? `${r.before} ${r.ours}`} (${r.reading})`).join('; ')}` : ''}.`,
    `REFUTED (his rule of 2026-12-16): our move both engines put ${(riskN.refuteGap / 100).toFixed(2)}+ behind their best and at ${(riskN.refuteAt / 100).toFixed(2)} or under (the one that has an eval where the other has none; Stockfish from the screen, ours searched by name where its lines lack it): ${rows.filter((r) => r.refuted).length} row(s), each a CHANGE? where a move the engines keep is within ${riskN.refuteWithin} at Practical, else an ASK; never a KEEP (audit.json's grow.risk refuteGap, refuteAt, refuteWithin).`,
    `Whose a move is (§5.236): his original file (its moves and its comments' lines), his decisions (corrections.md, audit.json's exceptions), else the commit that brought it (a session's starts "session:"; his device's is his; none known: unknown writer, read as his). Of the ${rows.filter((r) => r.where === 'tree').length} flagged move(s) of the tree: ${rows.filter((r) => r.where === 'tree' && r.his && !r.his.startsWith('a move of no known writer')).length} his, ${rows.filter((r) => r.where === 'tree' && r.his?.startsWith('a move of no known writer')).length} of no known writer (read as his), ${rows.filter((r) => r.where === 'tree' && !r.his).length} a session's.`,
    `Games: ${look.sourceText}.`,
    ...(altWords ? [altWords] : []),
  ], ...(namedKept.length ? { named: namedKept.map((n) => ({ line: n.line, text: n.text })) } : {}) };
  const bandText2 = bandLines.length ? `\n\nBy rating band and speed (--bands; our move and the others the games line names, raw ±SE and at equal Elo; THIN under ${num('thin', THIN_GAMES)} games, read by nothing; the order at equal Elo where every move has it):\n${bandLines.join('\n')}` : bands.length ? '\n\nBy rating band and speed (--bands): no flagged row with two moves in the games.' : '';
  const text = movesText(rows, head) + bandText2;
  const timing = partsText(parts, `Where the time went (this run; a part's answers from the cache or asked)`);
  writeFileSync(join(dir, 'moves.txt'), `${text}\n`);
  writeFileSync(join(dir, 'moves.md'), movesMarkdown(rows, head) + (bandText2 ? `${bandText2}\n` : ''));
  writeFileSync(join(dir, 'moves.json'), `${JSON.stringify({ chapter: chapter.id, line: lineOf(chapter, prefix), at: o.side.where, ...(scope ? { since: scope.since } : {}), head, rows, parts, screened: screenedMoves }, null, 1)}\n`);
  writeFileSync(join(dir, 'moves-parts.txt'), `${timing}\n`);
  say(text);
  say(`\n${timing}`);
  say(`\nwrote ${join(dir, 'moves.txt')}, moves.md, moves.json and moves-parts.txt (each part's begin and end appended to ${stepsFile === join(dir, 'moves-steps.log') ? 'moves-steps.log' : stepsFile})${positions.length && !flags.has('no-practical') ? `, and ${pdir}` : ''}`);
  // A position past the local index's plies is a known limit (§5.236): its reach is "?", and it is no reason to fail.
  const pastHere = look.missing().explorer.filter(pastOf(look));
  if (pastHere.length) say(`\n${pastHere.length} position(s) past the local index's plies: their reach reads "?" (a known limit, PLAN.md §5.236).`);
  return { code: look.missing().explorer.length > pastHere.length ? 1 : 0, text, md: movesMarkdown(rows, head) + (bandText2 ? `${bandText2}\n` : ''), timing, screened: screenedMoves, rows: rows.length };
}

/**
 * The moves of ours the checkout as it stands adds or changes against `rev` (§5.266, since.ts): the drilled study's (his
 * alternatives out on both sides, §5.255) and, since §5.269, each alternative's, read as drilled for its own line; a study
 * new since `rev` has every move new.
 */
function sinceMoves(o: Opened, rev: string): { changed: OurMove[]; all: ChangedMoves; alt: string } {
  if (o.side.rev) fail('--since compares the checkout as it stands with <rev>: give the checkout, not <checkout>@<rev>');
  if (revParse(o.side.dir, rev) === undefined) fail(`no commit ${rev} in ${o.side.dir} (a shallow clone holds only its latest commits: git fetch --depth=500 origin main)`);
  let then: Chapter[] = [];
  try {
    then = readStudy(treeAt(o.side.dir, rev), `${o.side.where}@${rev}`, o.sid).chapters;
  } catch (e) {
    if (!/no study/.test(e instanceof Error ? e.message : '')) fail(e instanceof Error ? e.message : String(e));
  }
  const all = changedMovesAll(o.study.chapters, then);
  return { changed: all.moves, all, alt: alternativesTakenText(all) };
}

/**
 * `moves --since <rev>` (§5.266): the full screen as it stands on the moves of ours the working tree adds or changes against
 * `rev`, in every chapter they are in, comment lines included; each chapter's table and files in DIR/<chapter id>/, the
 * chapters' tables together in DIR/moves.txt and moves.md, one moves-steps.log and one practical/ folder.
 */
async function movesSince(): Promise<number> {
  if (flags.has('chapter') || flags.has('line')) fail(`--since screens every chapter the working tree changed: no --chapter or --line with it. Give: moves <checkout> --study ${flags.get('study') ?? '<id>'} --since ${flags.get('since')} --dir ${shownPath(flags.get('dir') ?? 'DIR')} --cache <dir>`);
  const o = open();
  const since = need('since');
  const dir = need('dir');
  const { changed, all, alt } = sinceMoves(o, since);
  mkdirSync(dir, { recursive: true });
  const cids = o.study.chapters.map((c) => c.id).filter((cid) => changed.some((m) => m.cid === cid));
  const counts = `${changed.length} move(s) of ours added or changed since ${since}: ${changed.filter((m) => m.where === 'tree').length} in the trees, ${changed.filter((m) => m.where === 'comment').length} in comment lines${changed.some((m) => m.alternative) ? ` (${changed.filter((m) => m.alternative).length} of them in his alternatives)` : ''}${cids.length ? `, in ${cids.length} chapter(s): ${cids.map((cid) => `${chapterName(o.study.chapters.find((c) => c.id === cid)!)} (${cid})`).join(', ')}` : ''}`;
  note(`moves --since: ${counts}`);
  if (alt) note(alt);
  const steps = join(dir, 'moves-steps.log');
  const practical = join(dir, 'practical');
  const results: { cid: string; name: string; code: number; text: string; md: string; timing: string; screened: ScreenedMove[] }[] = [];
  for (const cid of cids) {
    const chapter = o.study.chapters.find((c) => c.id === cid)!;
    const ids = new Set(changed.filter((m) => m.cid === cid && !m.alternative).map((m) => moveId(m.key, m.san)));
    if (ids.size) results.push({ cid, name: chapterName(chapter), ...(await movesOn(o, chapter, [], join(dir, cid), { since, ids, steps, practical })) });
    // His alternatives (§5.269): each with a move added or changed run on its own, read as drilled for its line as `moves
    // --line` reads it, from the position before its first move so that move is screened too; in DIR/<chapter id>/alternative-N/.
    const alts = all.alternatives.filter((a) => a.alt.cid === cid && a.moves.length);
    for (const [i, a] of alts.entries()) {
      const r = await movesOn(o, chapter, a.alt.path.slice(0, -1), join(dir, cid, `alternative-${i + 1}`), { since, ids: new Set(a.moves.map((m) => moveId(m.key, m.san))), steps, practical, keep: a.alt.path });
      results.push({ cid, name: `${chapterName(chapter)}, his alternative ${a.alt.line}`, ...r });
    }
  }
  const head = `The moves of ours added or changed since ${since} (PLAN.md §5.266, ${o.study.meta.name}, ${o.side.where}): ${counts}.${alt ? `\n${alt}` : ''}`;
  writeFileSync(join(dir, 'moves.txt'), `${[head, ...results.map((r) => r.text)].join('\n\n')}\n`);
  writeFileSync(join(dir, 'moves.md'), `${[`# ${head}`, ...results.map((r) => r.md)].join('\n\n')}\n`);
  writeFileSync(join(dir, 'moves-parts.txt'), `${results.map((r) => `${r.name} (${r.cid})\n${r.timing}`).join('\n\n')}\n`);
  writeFileSync(join(dir, 'moves.json'), `${JSON.stringify({ since, at: o.side.where, moves: changed.map((m) => ({ cid: m.cid, line: m.line, where: m.where, ...(m.comment ? { comment: m.comment } : {}), ...(m.alternative ? { alternative: m.alternative } : {}) })), chapters: [...new Set(results.map((r) => r.cid))], screened: results.flatMap((r) => r.screened) }, null, 1)}\n`);
  say(`\n${head}\nwrote ${join(dir, 'moves.txt')}, moves.md, moves.json and moves-parts.txt (each chapter's own in ${join(dir, '<chapter id>')}/)`);
  return Math.max(0, ...results.map((r) => r.code));
}

/** Every moves.json under a folder, as read: the moves each screened (§5.266); one made before §5.266 lists none. */
function screenedIn(dir: string): { files: number; older: number; screened: ScreenedMove[] } {
  const out = { files: 0, older: 0, screened: [] as ScreenedMove[] };
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) walk(join(d, e.name));
      // moves.json.gz too: a batch folder's large reports are kept gzipped (the batch polish-c5-2026-12-20).
      else if (e.name === 'moves.json' || e.name === 'moves.json.gz') {
        out.files++;
        let j: { screened?: unknown } | undefined;
        try {
          const raw = readFileSync(join(d, e.name));
          j = JSON.parse((e.name.endsWith('.gz') ? gunzipSync(raw) : raw).toString('utf8')) as { screened?: unknown };
        } catch {
          j = undefined;
        }
        if (Array.isArray(j?.screened)) out.screened.push(...(j.screened as ScreenedMove[]));
        else out.older++;
      }
    }
  };
  if (existsSync(dir)) walk(dir);
  return out;
}

/**
 * The push check (§5.266): every move of ours the working tree adds or changes since `rev` that no moves report under
 * --dir (the batch folder, every moves.json below it) screened with Practical's d3 answer, with its line from move 1;
 * exit 1 when any is missing, 0 when none is. A move of his is named as his: reported, not changed.
 */
function screenedCommand(): number {
  const o = open();
  const since = need('since');
  const dir = need('dir');
  const { changed, alt } = sinceMoves(o, since);
  const read = screenedIn(dir);
  const { missing } = coverage(changed, read.screened);
  const state = maybeState(o);
  const whose = new Map<string, ReturnType<typeof whoseMoveOf>>();
  let commentsNow: ReturnType<typeof comments> | undefined;
  let whoseC: ReturnType<typeof whoseOf> | undefined;
  const named = missing.map((m) => {
    if (m.where === 'comment') {
      // Whose the comment is (clickables' reading): his own comment's move is his.
      commentsNow ??= comments(o);
      const c = commentsNow.find((x) => x.chapter.id === m.cid && x.v.path.join(' ') === (m.commentAt ?? []).join(' '));
      whoseC ??= whoseOf(o);
      const whose = c ? whoseC(c, []).whose : undefined;
      return whose?.by === 'owner' ? { ...m, his: `in his own comment (${whose.how})` } : m;
    }
    const chapter = o.study.chapters.find((c) => c.id === m.cid);
    if (!chapter) return m;
    if (!whose.has(m.cid)) whose.set(m.cid, whoseMoveOf(o, state, chapter));
    const his = whose.get(m.cid)!.of(m.path).his;
    return his ? { ...m, his } : m;
  });
  const text = screenedText({ since, dir, reports: read.files, older: read.older, moves: changed, missing: named, alternatives: alt });
  if (flags.has('json')) process.stdout.write(`${JSON.stringify({ since, moves: changed.length, reports: read.files, missing: named.map((m) => ({ cid: m.cid, line: m.line, where: m.where, ...(m.comment ? { comment: m.comment } : {}), ...(m.alternative ? { alternative: m.alternative } : {}), why: m.why, ...('his' in m && m.his ? { his: m.his } : {}) })) }, null, 1)}\n`);
  else say(text);
  return missing.length ? 1 : 0;
}

/** Where a batch's time went, from its step log (steps.ts). */
function stepsCommand(): number {
  const folder = plain[0] ?? fail('steps <batch folder>: the folder that holds steps.log');
  const file = existsSync(join(folder, 'steps.log')) ? join(folder, 'steps.log') : folder;
  say(stepsReport(parseSteps(existsSync(file) ? readFileSync(file, 'utf8') : '')));
  return 0;
}

/**
 * The measure over a line with its comment lines, past its notes, and (with an inventory) the walk past the study's moves:
 * what `audit.ts difficulty` writes as its file. `given`: the inventory the walk starts from, how it is named in a refusal,
 * and the lookups to ask (the command's own when absent). The command, and `grow`'s own judge (PLAN.md §5.289).
 */
async function measureFor(o: Opened, chapter: Chapter, prefix: string[], M: ReturnType<typeof createMeasure>, E: ReturnType<typeof engines>, nodes: number, own: boolean, given: { inv: Inventory; name: string; look?: Lookups } | undefined, out: (s: string) => void): Promise<{ rows: MoveRow[]; replies: ReplyRow[]; commentReplies: ReplyRow[]; notes: NoteRecord[]; followReach: { path: string[]; reachAll: number }[]; beyond?: Beyond }> {
  // A line a minute at most apart while the measure runs (§5.233): its searches, from the cache or run.
  let walkAt = '';
  const tick = ticking(() => `difficulty: Stockfish ${E.counts().cached} answered from --sf-cache, ${E.counts().searched} searched so far${walkAt ? `; the walk at ${walkAt}` : ''}`, note);
  // The comment lines' moves too (PLAN.md §5.226): the judge reads the replies in comments as it reads the drilled ones.
  const { rows, replies, commentReplies, grafted } = await measureWithComments(M, chapter, prefix, (row) => out(`${row.line}${row.inComment ? '  (in a comment)' : ''}\n   ${ratedText(row, own)}`));
  // Past the "transposes to" notes (§5.239): our moves where each note's position continues in the study, measured as the line's next,
  // as far as the next three moves of the reply above reach (five plies after a note on the opponent's move, four after one on ours).
  const places = placesOf(o.study.chapters);
  const side = sideOf(chapter);
  const follower = { measure: M, places, side, lineOf: (p: readonly string[]) => lineOf(grafted.chapter, p), from: chapter };
  const notes: NoteRecord[] = [];
  const followed: { start: Position; base: string[]; from: number; rows: MoveRow[] }[] = [];
  const followReach: { path: string[]; reachAll: number }[] = [];
  for (const n of noteEnds(chapter, prefix)) {
    const f = await measureOn(follower, n.path, n.pos, n.before, n.pos.turn === side ? WINDOW : WINDOW - 1);
    for (const r of f.rows) out(`${r.line}  (past the note, where it continues: ${r.via})\n   ${ratedText(r, own)}`);
    rows.push(...f.rows);
    notes.push({ path: n.path, line: lineOf(chapter, n.path), ...(f.to ? { to: f.to } : {}), rows: f.rows.length });
    if (f.rows.length) followed.push({ start: n.pos, base: n.pos.turn === side ? n.path : n.path.slice(0, -1), from: n.path.length, rows: f.rows });
  }
  if (notes.length) out(`\n== past the "transposes to" notes: ${notes.length} line(s) end in one; ${notes.filter((n) => n.to).length} followed to where the position continues (${notes.reduce((a, n) => a + n.rows, 0)} move(s) of ours measured there)${notes.some((n) => !n.to) ? `; ${notes.filter((n) => !n.to).length} continue nowhere in the study (ENDS IN A NOTE in the judge)` : ''}`);
  // The walk past the study's moves (PLAN.md §5.230): from every place the study stops, the replies it lacks, measured through to where our move is easy.
  let beyond: Beyond | undefined;
  if (given) {
    // His rows by whose a move is (§5.239), as the judge reads them: the width rule keeps them, so the walk walks below them.
    const wide = ownedInventory(o, maybeState(o), chapter, given.inv).inv;
    if (!wide.comments) fail(`--inventory ${given.name}: made without the comments (before 2026-11-29): run audit.ts inventory again`);
    // An inventory of this line, or of one above it (a whole chapter's), cut to this line (§5.236).
    const inv = narrowInventory(wide, prefix) ?? fail(`--inventory ${given.name} was made for another line (${lineOf(chapter, wide.prefix ?? []) || 'the whole chapter'}), not this one or one above it: give the same --line, or an inventory of the whole chapter`);
    if (inv !== wide) out(`(the inventory of ${lineOf(chapter, wide.prefix ?? []) || 'the whole chapter'}, cut to this line: ${inv.rows.length} of its ${wide.rows.length} positions)`);
    if (!inv.comments) fail('unreachable: the comments were checked above');
    const look = given.look ?? (await lookups());
    const continued = continuedAt(o.study.chapters);
    const inComment = (path: readonly string[]) => path.some((_, i) => grafted.origin.has(path.slice(0, i + 1).join(' ')));
    const has = (path: readonly string[]) => nodeAtSans(grafted.chapter, path) !== undefined;
    // Without --line the walk keeps to the chapter's own moves (§5.239): from where its first moves, which other chapters share, branch out.
    // On "Jobava: 2...c5" it walked 1. Nc3 e5 2. Nf3 and on for 31 minutes and said nothing.
    let trunk: string[] = [];
    if (!prefix.length) {
      for (let n: TreeNode = chapter.root; n.children.length === 1; n = n.children[0]!) trunk.push(n.children[0]!.san);
    }
    const inChapterOwn = (path: readonly string[]) => path.length >= trunk.length;
    const allFrontiers = frontiersOf([...inv.rows, ...inv.comments.rows], has, inComment);
    const frontiers = allFrontiers.filter((f) => inChapterOwn(f.path));
    if (trunk.length) out(`No --line: the walk keeps to the chapter's own moves, from ${lineOf(chapter, trunk)}${allFrontiers.length > frontiers.length ? `; ${allFrontiers.length - frontiers.length} place(s) on its way in left out (${allFrontiers.filter((f) => !inChapterOwn(f.path)).map((f) => lineOf(chapter, f.path) || 'the start').join('; ')})` : ''}. Give --line for one subtree.`);
    const reachOfReply = new Map(inv.comments.rows.flatMap((r) => r.replies.map((x) => [[...r.path, x.san].join(' '), { reachAll: x.reachAll, share: x.share }] as const)));
    const open = grafted.openReplies.flatMap((path) => {
      const got = reachOfReply.get(path.join(' '));
      return got && inChapterOwn(path) ? [{ path, ...got }] : [];
    });
    out(`\n== past the study's moves: ${frontiers.length} place(s) where it stops with replies it lacks, ${open.length} comment repl(y/ies) with no move of ours after it (our move: ${await M.engine()}'s best at ${nodes.toLocaleString('en')} nodes, rated by the measure; games: ${look.sourceText})`);
    // The width rule (§5.238): below a reply the judge will make a clickable line, the walk goes only as far as the line shows (the reply and our move).
    const width = widthOf(maybeState(o));
    const reachOfLine = new Map([...wide.rows, ...(wide.comments?.rows ?? [])].flatMap((r) => r.replies.map((x) => [[...r.path, x.san].join(' '), x.reachAll] as const)));
    const ww = widthWalk(width.rule, [...wide.rows, ...(wide.comments?.rows ?? [])].flatMap((r) => r.replies.map((x) => ({ path: [...r.path, x.san], share: x.share, reachAll: x.reachAll, common: x.common, owner: x.owner }))));
    // Where the limits only inform (§5.316) the walk goes on below a narrow reply as below any other.
    const decides = limitsOf(maybeState(o)).limits === 'decide';
    out(decides
      ? `The width rule (${width.from}: ${widthWords(width.rule)}): below a reply it makes a clickable line the walk measures our move and goes no deeper.`
      : `The limits on rarity and width inform (PLAN.md §5.316): the walk goes on below a narrow reply as below any other. Its floor, ${oneIn(walkFloor())} games, is how far it searches: a sharp reply met more rarely is NOT found by it, nor said to be absent.`);
    beyond = await walkBeyond({
      ...(decides ? { narrow: ww.narrow, below: ww.below } : {}),
      chapter: grafted.chapter,
      frontiers,
      open,
      games: (fen) => look.explorer(fen),
      best: async (pos) => {
        const found = await E.search({ fen: makeFen(pos.toSetup()), nodes, lines: 1 });
        const move = found[0]?.pv[0] ? parseUciMove(pos, found[0].pv[0]) : undefined;
        return move ? makeSan(pos, move) : undefined;
      },
      measure: M,
      continued: (pos) => continued.has(positionKeyOf(pos)),
      each: (row) => out(`${row.line}  (past the study${'via' in row ? `, where it continues: ${String(row.via)}` : ''})\n   ${ratedText(row, own)}`),
      isPast: pastOf(look),
      // A position the study drills by another order or in another chapter (§5.239): the study's move, and our moves where it continues.
      transposes: (pos) => {
        const p = places.get(positionKeyOf(pos));
        return p ? { to: placeText(p, chapter), size: p.size } : undefined;
      },
      follow: async (path, pos, before, plies) => {
        const f = await measureOn(follower, path, pos, before, plies);
        if (f.rows.length) followed.push({ start: pos, base: path.slice(0, -1), from: path.length, rows: f.rows });
        return f.rows;
      },
      at: (i, n, line) => {
        walkAt = `place ${i} of ${n}: ${line}`;
      },
    });
    // The reach each followed reply is met at (§5.239): the reply's before the note or the walk's move, times the shares where the study continues.
    const walked = new Map(beyond.replies.map((r) => [r.path.join(' '), r.reachAll] as const));
    for (const f of followed) {
      const base = reachOfLine.get(f.base.join(' ')) ?? walked.get(f.base.join(' '));
      if (base === undefined) continue;
      for (const r of f.rows) {
        const parent = r.path.slice(0, -1);
        if (parent.length <= f.from || followReach.some((x) => x.path.join(' ') === parent.join(' '))) continue;
        let reach = base;
        const pos = f.start.clone();
        for (const san of parent.slice(f.from)) {
          const m = parseSan(pos, san);
          if (!m) {
            reach = Number.NaN;
            break;
          }
          if (pos.turn !== side) {
            const ex = await look.explorer(makeFen(pos.toSetup()));
            const played = makeSan(pos, m);
            const x = ex?.moves.find((y) => y.san === played);
            reach *= ex && ex.total ? ((x?.white ?? 0) + (x?.draws ?? 0) + (x?.black ?? 0)) / ex.total : Number.NaN;
          }
          pos.play(m);
        }
        followReach.push({ path: parent, reachAll: reach });
      }
    }
    if (!given.look) look.close();
    beyond.floor = walkFloor();
    if (decides) beyond.width = { narrow: width.rule.narrow, wide: width.rule.wide, oneIn: width.rule.oneIn, ...(width.rule.floor ? { floor: width.rule.floor } : {}), ...(width.rule.keep?.length ? { keep: width.rule.keep } : {}) };
    if (decides) out(`The width rule in the walk: ${beyond.narrowed ?? 0} repl(y/ies) it stopped at (our move measured, nothing below), ${beyond.skipped ?? 0} place(s) below a narrow reply of the chapter not walked.`);
    if (beyond.unknown.length) out(`NOT COMPLETE: the explorer's answer is missing for ${beyond.unknown.length} position(s) past the study: the walk did not go on below them (run without --offline).`);
    if (beyond.past?.length) out(pastText(beyond.past, "position(s) where the walk stopped (it asks only where a reply could still be drilled, so each could carry one)"));
  }
  tick.stop();
  return { rows, replies, commentReplies, notes, followReach, ...(beyond ? { beyond } : {}) };
}

async function difficulty(): Promise<number> {
  const nodes = num('nodes', NODES);
  const elos = (flags.get('elo') ?? '2000,2200').split(',').map(Number);
  // The engine the owner's limits belong to, unless another is asked for (its numbers are then not the classes').
  const E = engines(ENGINE);
  const M = createMeasure(E, { nodes, elos });
  const own = (flags.get('engine') ?? ENGINE) === ENGINE && nodes === NODES;
  const second = `SECOND OPINION, for the note only: these numbers never move a class. The class is the measure's own (${ENGINE} at ${NODES.toLocaleString('en')} nodes: run without --engine and --nodes), whose scale the owner's limits were set on; another engine scores nearly every line higher (Stockfish 19: ten of eleven in the replay of batch 3, by 0.9 to 5.0), so a higher number here is no reason to drill. Give both numbers in the note, and judge by the class.`;
  const head = own
    ? `Difficulty: Maia 23M at ${elos.join(' and ')}, ${await M.engine()} at ${nodes.toLocaleString('en')} nodes a move on one thread. hard: expLoss 5 or more; mid: 3 to 5; easy: below 3.`
    : `Difficulty, a second opinion: Maia 23M at ${elos.join(' and ')}, ${await M.engine()} at ${nodes.toLocaleString('en')} nodes a move on one thread. No class is shown.\n${second}`;
  if (flags.has('moves')) {
    const sans = sansOf(flags.get('moves')!);
    const side = flags.get('side') === 'black' ? 'black' : 'white';
    say(head);
    for (const r of await rateLine(M, Chess.default(), sans, side)) say(`${r.sans.map((s, i) => (i % 2 ? s : `${i / 2 + 1}. ${s}`)).join(' ')}\n   ${ratedText(r.rated, own)}`);
    E.quit();
    note(`Stockfish: ${E.counts().searched} search(es) run, ${E.counts().cached} answered from --sf-cache`);
    if (!own) say(`\n${second}`);
    return 0;
  }
  const o0 = open();
  const chapter0 = chapterOf(o0);
  const prefix = prefixOf(chapter0);
  // His alternatives are not drilled (§5.255): not measured, not walked, no reach through them.
  const { o, chapter, words: altWords } = drilledOnly(o0, chapter0, prefix);
  say(head);
  if (altWords) say(altWords);
  const { rows, replies, commentReplies, notes, followReach, beyond } = await measureFor(o, chapter, prefix, M, E, nodes, own, flags.has('inventory') ? { inv: JSON.parse(readFileSync(flags.get('inventory')!, 'utf8')) as Inventory, name: flags.get('inventory')! } : undefined, say);
  const each = (r: { line: string; hardest: MoveRow }) => say(`${r.line} | hardest: ${r.hardest.path.at(-1)}${own ? ` ${r.hardest.cls}` : ''}, expLoss ${r.hardest.expLoss.toFixed(1)}, found by ${(100 * r.hardest.pFind).toFixed(0)}%`);
  say('\n== per reply: the hardest of our next three moves');
  replies.forEach(each);
  say(`\n== per reply in a comment (a clickable line): the hardest of our next three moves in its line (${commentReplies.length})`);
  commentReplies.forEach(each);
  E.quit();
  note(`Stockfish: ${E.counts().searched} search(es) run, ${E.counts().cached} answered from --sf-cache`);
  if (!own) say(`\n${second}`);
  if (flags.has('out')) writeFileSync(flags.get('out')!, `${JSON.stringify({ engine: await M.engine(), nodes, elos, prefix, stamp: lineStamp(chapter, prefix), reachStamp: reachStamp(o.study.chapters, chapter, prefix), studyStamp: studyStamp(o.study.chapters), ...(own ? {} : { secondOpinion: true }), rows, replies, commentReplies, notes, followReach, ...(beyond ? { beyond } : {}) }, null, 1)}\n`);
  return beyond?.unknown.length ? 1 : 0;
}

/** The files a flag names, comma-separated, each read as JSON. */
function jsonFiles<T>(name: string): T[] {
  return readJsonFiles<T>(name, listOf(name));
}

/** A list flag's values: a comma list, or the flag given several times (or both). */
const listOf = (name: string): string[] => (flags.get(name) ?? '').split(',').map((f) => f.trim()).filter(Boolean);

/**
 * Each file of a list flag, read: a `.json.gz` unzipped (batch folders keep their reports gzipped), and for `--practical` a
 * folder read as every Practical report under it (`*_out.json`, `*_out.json.gz`; PLAN.md §5.307: the batch
 * ne2-5th-b-2026-12-20 had to unzip its reports into the work folder, a folder refused with EISDIR).
 */
function readJsonFiles<T>(name: string, files: readonly string[]): T[] {
  const expanded = files.flatMap((f) => {
    let dir = false;
    try {
      dir = statSync(f).isDirectory();
    } catch {
      // Missing: read below, which names it.
    }
    if (!dir) return [f];
    if (name !== 'practical') fail(`--${name} ${f}: a folder; give its file(s)`);
    const found: string[] = [];
    const walk = (d: string) => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        if (e.isDirectory()) walk(join(d, e.name));
        else if (/_out\.json(\.gz)?$/.test(e.name)) found.push(join(d, e.name));
      }
    };
    walk(f);
    if (!found.length) fail(`--${name} ${f}: a folder with no Practical report in it (no *_out.json or *_out.json.gz)`);
    return found.sort();
  });
  return expanded.map((f) => {
    try {
      const raw = readFileSync(f);
      return JSON.parse((f.endsWith('.gz') ? gunzipSync(raw) : raw).toString('utf8')) as T;
    } catch (e) {
      fail(`--${name} ${f}: ${e instanceof Error ? e.message : String(e)}`);
    }
  });
}

interface DifficultyFile {
  engine: string;
  nodes: number;
  /** The line it was made for (absent in a file made before 2026-11-30). */
  prefix?: string[];
  secondOpinion?: boolean;
  rows?: MoveRow[];
  /** The walk past the study's moves (PLAN.md §5.230); absent: difficulty was run without --inventory. */
  beyond?: Beyond;
  replies: { path: string[]; hardest: MoveRow }[];
  /** The replies in comments (PLAN.md §5.226); absent in a file made before 2026-11-29. */
  commentReplies?: { path: string[]; hardest: MoveRow }[];
  /** The line's stamp and the study's when it was made (PLAN.md §5.239); absent in a file made before. */
  stamp?: string;
  studyStamp?: string;
  /** The ways into the line when it was made (PLAN.md §5.243); absent in a file made before. */
  reachStamp?: string;
  /** The lines ending in a "transposes to" note and where each continues (§5.239); absent in a file made before. */
  notes?: NoteRecord[];
  /** The reach of the replies past a note or a transposition where the study continues (§5.239). */
  followReach?: { path: string[]; reachAll: number }[];
}

/** A difficulty file as the judge may use it: the measure's own engine and nodes, never a second opinion (its numbers are for the note). */
function difficultyFile(path: string): DifficultyFile {
  const diff = JSON.parse(readFileSync(path, 'utf8')) as DifficultyFile;
  if (diff.secondOpinion || diff.nodes !== NODES) fail(`REFUSED: ${path} is a second opinion (${diff.engine}, ${diff.nodes.toLocaleString('en')} nodes): its numbers are for the note and never move a class. Give the file of the measure's own run (audit.ts difficulty without --engine and --nodes).`);
  return diff;
}

/**
 * Where his moves of a chapter were discussed (§5.258, discussed.ts): corrections.md, audit.json's exceptions and width.keep,
 * and every item of a review list that is or was in the repo that he answered (any answer), as `chapter-diff --net` reads them.
 */
/** Where he discussed a move of the chapter (§5.258), here or in the chapter it was copied from (audit.json's `copied`, §5.309). */
function discussedIn(o: Opened, state: AuditState | undefined, chapter: Chapter, depth = 0): { of: (path: readonly string[]) => string | undefined; answered: number } {
  const corrections = notesOf(o).read(`notes/${o.sid}/corrections.md`) ?? '';
  let answered: { path: string[]; list: string }[] = [];
  try {
    const src = gitSources(o.side.dir, o.side.rev ?? 'HEAD', o.side.rev, o.sid);
    const byCard = new Map<string, DeviceEvent[]>();
    for (const e of src.events) if (e.event?.k === 'answer') byCard.set(e.event.card, [...(byCard.get(e.event.card) ?? []), e]);
    for (const l of byCard.values()) l.sort((a, b) => a.t - b.t || a.n - b.n);
    answered = src.lists.flatMap((l) => l.list.items.filter((i) => i.cid === chapter.id && answerOf(byCard.get(reviewCard(o.sid, l.list.name, i.id)) ?? []) !== undefined).map((i) => ({ path: [...i.at], list: l.list.name })));
  } catch (e) {
    note(`judge: the review lists could not be read for what he answered (${e instanceof Error ? e.message.split('\n')[0] : String(e)}): read by corrections.md and audit.json alone`);
  }
  const here = discussedOf({ corrections, exceptions: state?.exceptions ?? [], keep: state?.width?.keep ?? [], answered, lineOf: (p) => lineOf(chapter, p) });
  // His answers as they are now, not as they stood at the commit copied: he may have answered since.
  const sources = copySourcesOf(o, state, chapter, depth).map((src) => ({ src, there: discussedIn({ ...src.o, side: o.side }, src.state, src.chapter, depth + 1) }));
  const of = (path: readonly string[]) => {
    const own = here(path);
    if (own) return own;
    for (const { src, there } of sources) {
      const p = src.path(path);
      const why = p && there.of(p);
      if (why) return `${why}, in ${src.words}, which it was copied from`;
    }
    return undefined;
  };
  return { of, answered: answered.length + sources.reduce((a, x) => a + x.there.answered, 0) };
}

/** The judge's rows for a chapter's subtree from an inventory and a difficulty file, with the screen's and Practical's files when given. */
function judged(chapter: Chapter, inv: Inventory, diff: DifficultyFile, width?: WidthRule, above: readonly AboveReply[] = [], practicalFiles?: readonly string[], madeDepth?: (path: readonly string[]) => 'deep' | 'single' | undefined, chapters: readonly Chapter[] = [chapter], discussed?: (path: readonly string[]) => string | undefined, noNotes = false, limits: Limits = 'inform'): JudgeRow[] {
  const screens = jsonFiles<{ rows: ScreenRow[] }>('screen').flatMap((x) => x.rows ?? []);
  const reports = (practicalFiles ? readJsonFiles<{ positions: PracticalPosition[] }>('practical', practicalFiles) : jsonFiles<{ positions: PracticalPosition[] }>('practical')).flatMap((x) => x.positions ?? []);
  const start = startPosition(chapter);
  return judgeRows({
    ...(width ? { width } : {}),
    limits,
    ...(above.length ? { above } : {}),
    ...(madeDepth ? { madeDepth } : {}),
    ...(discussed ? { discussed } : {}),
    inv,
    ...(inv.comments ? { comments: inv.comments.rows } : {}),
    hardest: new Map([...diff.replies, ...(diff.commentReplies ?? [])].map((r) => [r.path.join(' '), r.hardest])),
    // Every move counted at the reach where it is met (§5.230), the walk's too.
    ...(diff.rows ? { moves: [...diff.rows, ...(diff.beyond?.rows ?? [])] } : {}),
    ...(diff.beyond ? { beyond: diff.beyond.replies } : {}),
    // Past the "transposes to" notes (§5.239): a file made before followed none, and says so on each.
    // `noNotes` (grow's first reading, §5.289: every reply of a tree still to cut stands as drilled, and none is kept for a note yet).
    ...(noNotes ? { notes: [] } : diff.notes ? { notes: diff.notes } : { notes: noteEnds(chapter, diff.prefix ?? inv.prefix ?? []).map((n) => ({ path: n.path, line: lineOf(chapter, n.path) })), notesWhy: 'the difficulty file was made before PLAN.md §5.239 and did not follow it: run audit.ts difficulty again' }),
    ...(diff.followReach ? { reach: diff.followReach } : {}),
    // Where the study's notes lead into this chapter (§5.242): a reply on the way to one is kept.
    noteTargets: noNotes ? [] : noteTargets(chapters, chapter),
    ...(diff.beyond?.rows ? { walkMoves: diff.beyond.rows } : {}),
    has: (path) => nodeAtSans(chapter, path) !== undefined,
    next: (path) => nodeAtSans(chapter, path)?.node.children[0]?.san,
    lineOf: (path) => lineOf(chapter, path),
    // A sentence of the comment on our move before the reply that names it and our answer shows it (§5.256).
    sentence: (path, walk) => {
      const at = path.length ? nodeAtSans(chapter, path.slice(0, -1)) : undefined;
      const text = at?.node.comments.join(' ') ?? '';
      return at && text ? shownInSentence(text, at.pos, path.at(-1)!, walk) : undefined;
    },
    // The points a move of ours gives up (§5.312): a sacrifice is a fact for where a rare line ends.
    ...(start ? { givesUp: (path: readonly string[]) => givenUpAt(start, path) } : {}),
    ...(flags.has('screen') ? { screen: screens } : {}),
    ...(flags.has('practical') || practicalFiles ? { practical: reports } : {}),
  });
}

/**
 * The depth of a reply of his as he made it (§5.241, the coordinator's correction of 2026-12-01; §5.242): deep where his
 * original file has it deep or one of his own commits (not a session's) deepened it, so a line he built out on his device
 * after his file counts; else single where his file has it; else the chapter at `--base <rev>` (the batch's base, the rev
 * apply --base takes); else undefined (the chapter as it stands). Counted by source for the judge's line.
 */
function madeDepthOf(o: Opened, chapter: Chapter, depth = 0): { of(path: readonly string[]): 'deep' | 'single' | undefined; counts: { file: number; commits: number; base: number }; base?: string } {
  const state = maybeState(o);
  const files = state ? ownerFiles(o, state).filter((f) => f.cid === chapter.id).map((f) => f.chapter) : [];
  let baseChapter: Chapter | undefined;
  let base: string | undefined;
  if (depth === 0 && flags.has('base')) {
    const dir = plain[0]!;
    const rev = revParse(dir, flags.get('base')!) ?? fail(`no commit ${flags.get('base')} in ${dir}`);
    const side = openSide(`${dir}@${rev}`) ?? fail(`cannot read ${dir} at ${rev.slice(0, 7)}`);
    baseChapter = readStudy(side.tree, side.where, o.sid).chapters.find((c) => c.id === chapter.id);
    if (!baseChapter) fail(`the base ${rev.slice(0, 7)} has no chapter ${chapter.id}`);
    base = rev.slice(0, 7);
  }
  const counts = { file: 0, commits: 0, base: 0 };
  const sources = copySourcesOf(o, state, chapter, depth).map((src) => ({ src, there: madeDepthOf(src.o, src.chapter, depth + 1) }));
  // His own commits to the chapter, each against the version before it (§5.242).
  const history = historyOf(o, chapter);
  const his = history.flatMap((h, i) => (isSessionCommit(h) ? [] : [{ h, before: history[i + 1] }]));
  const at = chapterAtOf(o, chapter);
  const byCommits = (path: readonly string[]) => his.some((x) => {
    const after = at(x.h.hash);
    return after !== undefined && deepenedIn(after, x.before ? at(x.before.hash) : undefined, path);
  });
  const of = (path: readonly string[]) => {
    const inFile = files.map((f) => depthIn(f, path)).find((d) => d !== undefined);
    if (inFile === 'deep') {
      counts.file++;
      return inFile;
    }
    if (byCommits(path)) {
      counts.commits++;
      return 'deep' as const;
    }
    // His deeper line in the chapter it was copied from (§5.309).
    if (sources.some((x) => {
      const p = x.src.path(path);
      return p !== undefined && x.there.of(p) === 'deep';
    })) {
      counts.commits++;
      return 'deep' as const;
    }
    if (inFile) {
      counts.file++;
      return inFile;
    }
    const d = baseChapter ? depthIn(baseChapter, path) : undefined;
    if (d) counts.base++;
    return d;
  };
  return { of, counts, ...(base ? { base } : {}) };
}

/**
 * The width rule's numbers (§5.238): `--width N,M,K` (to try others without writing the file), else
 * audit.json's `width`, else the defaults; his keep lines and exceptions from audit.json either way.
 */
function widthOf(state: AuditState | undefined): { rule: WidthRule; from: string } {
  const own = state?.width;
  const extra = { ...(own?.keep?.length ? { keep: own.keep } : {}), ...(state?.exceptions.length ? { exceptions: state.exceptions } : {}) };
  if (flags.has('width')) {
    const n = flags.get('width')!.split(',').map(Number);
    if ((n.length !== 3 && n.length !== 4) || !n.every((x) => Number.isFinite(x) && x >= 0) || n[0]! > n[1]! || !(n[2]! > 0) || (n.length === 4 && !(n[3]! > 0))) fail('--width takes three or four numbers, N,M,K[,F]: under N% never drilled for difficulty alone, N% to under M% only from 1 in K games (5,10,5000); F, the floor: a reply reached 1 in F games or more is never narrow (none without it)');
    return { rule: { narrow: n[0]!, wide: n[1]!, oneIn: n[2]!, ...(n.length === 4 ? { floor: n[3]! } : {}), ...extra }, from: '--width' };
  }
  if (own && (own.narrow !== undefined || own.wide !== undefined || own.oneIn !== undefined || own.floor !== undefined)) return { rule: { narrow: own.narrow ?? WIDTH_DEFAULT.narrow, wide: own.wide ?? WIDTH_DEFAULT.wide, oneIn: own.oneIn ?? WIDTH_DEFAULT.oneIn, ...(own.floor !== undefined ? { floor: own.floor } : {}), ...extra }, from: "audit.json's width" };
  return { rule: { ...WIDTH_DEFAULT, ...extra }, from: own ? "the defaults (audit.json's width names keep lines only)" : "the defaults (audit.json has no width)" };
}

/**
 * Whether the hard bar, the mid bar and the width rule decide or only inform (PLAN.md §5.316): `--limits inform|decide` for
 * one run, else audit.json's `limits`, else they inform (the owner, 2026-12-23).
 */
function limitsOf(state: AuditState | undefined): { limits: Limits; from: string } {
  if (flags.has('limits')) {
    const v = flags.get('limits');
    if (v !== 'inform' && v !== 'decide') fail('--limits takes inform (the bars and the width rule are numbers only) or decide (they make a reply a clickable line, as before PLAN.md §5.316)');
    return { limits: v, from: '--limits' };
  }
  return state?.limits ? { limits: state.limits, from: "audit.json's limits" } : { limits: 'inform', from: 'the default' };
}

/** The replies on the way to an inventory's line that a wider inventory knows (a whole chapter's cut to a line), for the width rule. */
function repliesAbove(chapter: Chapter, wide: Inventory, prefix: readonly string[]): AboveReply[] {
  return wide.rows.flatMap((r) => r.replies.flatMap((x) => {
    const path = [...r.path, x.san];
    return path.length <= prefix.length && path.every((s, i) => s === prefix[i]) ? [{ path, line: lineOf(chapter, path), share: x.share, reachAll: x.reachAll, common: x.common, owner: x.owner }] : [];
  }));
}

/** A clickables file's comments of one chapter with their lines' places in it (a comment at a move the chapter no longer has is left out). */
function checkedComments(chapter: Chapter, comments: readonly SweepComment[]): CheckedComment[] {
  return comments.flatMap((c) => {
    if (c.cid !== chapter.id) return [];
    const at = nodeAtSans(chapter, c.path);
    const up = nodeAtSans(chapter, c.path.slice(0, -1));
    if (!at || !up) return [];
    return [{ at: at.path, places: linePlaces(c.text, at.path, at.pos, up.pos), findings: c.check.findings }];
  });
}

/**
 * The judge's rows for a line as `audit.ts judge` reads them (the command, and `grow`'s own judge, PLAN.md §5.289): the
 * width rule's replies above the line, his drilled replies deep or single as he made them, his moves discussed or not, and
 * his work in progress kept as it stands. `wide`: the inventory with his rows marked (`ownedInventory`); `inv`: it, or it cut
 * to the line.
 */
function judgeRowsFor(o: Opened, chapter: Chapter, wide: Inventory, inv: Inventory, diff: DifficultyFile, width: WidthRule, practicalFiles: readonly string[] | undefined, noNotes = false) {
  const state = maybeState(o);
  const above = inv !== wide ? repliesAbove(chapter, wide, inv.prefix ?? []) : [];
  const made = madeDepthOf(o, chapter);
  // His moves are not absolute unless discussed (the owner, 2026-12-06; §5.258), unless audit.json's his.absolute says they are.
  const absolute = state?.his?.absolute === true;
  const discussed = absolute ? undefined : discussedIn(o, state, chapter);
  const rows = judged(chapter, inv, diff, width, above, practicalFiles, made.of, o.study.chapters, discussed?.of, noNotes, limitsOf(state).limits);
  // His work in progress (audit.json's untouched, §5.243): every row at or below it kept as it stands, judged by no check.
  const untouched = untouchedPaths(chapter, state?.untouched ?? []);
  for (const r of rows) {
    const u = untouchedAt(untouched, r.path);
    if (!u) continue;
    r.untouched = u;
    r.drill = r.stand === 'drilled';
    delete r.rides;
  }
  return { rows, above, made, absolute, discussed, untouched };
}

function judge(): number {
  const o0 = open();
  const chapter0 = chapterOf(o0);
  const diff = difficultyFile(need('difficulty'));
  // A whole chapter's inventory (or a line's above this one) serves the line the difficulty file was made for (§5.236).
  const line = flags.has('line') ? prefixOf(chapter0) : diff.prefix;
  // His alternatives are not drilled (§5.255): judged by no check, as inventory and difficulty read them.
  const { o, chapter, words: altWords } = drilledOnly(o0, chapter0, line ?? []);
  if (altWords) say(altWords);
  // His rows (the O) by whose a move is, as moves reads it (§5.239): his file, his decisions, his device's commits, no known writer.
  const owned = ownedInventory(o, maybeState(o), chapter, JSON.parse(readFileSync(need('inventory'), 'utf8')) as Inventory);
  const wide = owned.inv;
  // A line the chapter lacks (the files of a subtree since cut, or not built yet) is said in one sentence, never judged as empty (§5.243).
  for (const [what, p] of [['the difficulty file', diff.prefix], ['the inventory', wide.prefix]] as const) {
    if (p && !nodeAtSans(chapter, p)) fail(`no such line in ${chapterName(chapter)}: ${p.map((x, i) => (i % 2 ? x : `${i / 2 + 1}. ${x}`)).join(' ')} (${what} was made on it): run audit.ts inventory and difficulty on a line the chapter has.`);
  }
  const inv = line ? (narrowInventory(wide, line) ?? fail(`--inventory ${need('inventory')} is of ${lineOf(chapter, wide.prefix ?? []) || 'the whole chapter'}, not of ${lineOf(chapter, line)} or a line above it`)) : wide;
  if (inv !== wide) say(`The inventory of ${lineOf(chapter, wide.prefix ?? []) || 'the whole chapter'}, cut to ${lineOf(chapter, inv.prefix ?? [])}: ${inv.rows.length} of its ${wide.rows.length} positions.`);
  // The files against the chapter as it stands (§5.239): one made on another version of the line is STALE.
  const stale: string[] = [];
  const unstamped: string[] = [];
  // What a file's stamps cover (§5.243): the line's moves and comments (`stamp`), and the ways into it by every chapter and
  // move order, on which its reach rests (`reachStamp`, absent in a file made before).
  const staleWays: string[] = [];
  // A whole chapter's inventory (or a line's above) cut to this line is read by this line's own stamps where it kept them
  // (§5.244): a subtree applied elsewhere in the chapter leaves it good. Its ways in: audit.json's subtrees' stamps, else
  // not checked for the line (said).
  const cut = inv !== wide && inv.prefix !== undefined;
  const cutStamp = cut ? wide.lineStamps?.[lineKey(inv.prefix!)] : undefined;
  const cutWays = cut ? wide.reachStamps?.[lineOf(chapter, inv.prefix!)] : undefined;
  if (cut && cutStamp !== undefined && cutWays === undefined) say(`THE WAYS IN NOT STAMPED for ${lineOf(chapter, inv.prefix!)}: ${need('inventory')} kept them for audit.json's subtrees only; a move order into the line added or cut elsewhere since is not seen (run inventory on the line itself to have them).`);
  const invStamp: readonly [string, string | undefined, string | undefined, readonly string[]] = cutStamp !== undefined ? [need('inventory'), cutStamp, cutWays, inv.prefix!] : [need('inventory'), wide.stamp, wide.reachStamp, wide.prefix ?? []];
  for (const [name, stamp, ways, prefix] of [[need('difficulty'), diff.stamp, diff.reachStamp, diff.prefix ?? []], invStamp] as const) {
    if (stamp === undefined) unstamped.push(name);
    else if (stamp !== lineStamp(chapter, prefix)) stale.push(name);
    else if (ways !== undefined && nodeAtSans(chapter, prefix) && ways !== reachStamp(o.study.chapters, chapter, prefix)) {
      stale.push(name);
      staleWays.push(name);
    }
  }
  if (staleWays.length) say(`STALE (the ways in): ${staleWays.join(' and ')}: a move order into the line was added or cut elsewhere in the study since, so the reach it counted may differ.`);
  if (unstamped.length) say(`NOT STAMPED: ${unstamped.join(' and ')} made before PLAN.md §5.239: whether ${unstamped.length === 1 ? 'it still fits' : 'they still fit'} the chapter is not known.`);
  if (stale.length) say(`STALE: ${stale.join(' and ')} made on another version of the line (its moves or comments changed since): run audit.ts inventory and difficulty --inventory again on the chapter as it stands, then judge.`);
  if (diff.studyStamp && diff.studyStamp !== studyStamp(o.study.chapters)) say(`THE STUDY CHANGED since ${need('difficulty')} was made (a move elsewhere in it): where a position continues, and so the notes and transpositions the walk followed, may differ.`);
  const unknown = inv.unknown.length + (inv.comments?.unknown.length ?? 0);
  if (unknown) say(`NOT COMPLETE: the inventory lacks the explorer's answer for ${unknown} position(s); the rows that depend on them show "?".`);
  // Past the local index's plies (§5.236): a known limit, judged by the rule; a position a decision hangs on is said, and judged by hand.
  // Whether a decision hangs on each is read again against today's bars (§5.240): a file made at 1 in 20,000 stored its own.
  const past: PastPosition[] = [...(inv.past ?? []), ...(diff.beyond?.past ?? [])].map((p) => ({ ...p, hangs: !(p.bound < pastSafe()) }));
  const hangs = past.filter((p) => p.hangs);
  if (past.length) say(pastText(past));
  // The replies in comments and at the line ends (PLAN.md §5.226): files made before them hold none, and that is said, never read as none.
  const notRun = !inv.comments ? 'the inventory file' : !diff.commentReplies ? 'the difficulty file' : undefined;
  if (notRun) say(`NOT RUN: the replies that stand only in comments (clickable lines) and what is played at the line ends: ${notRun} was made without them (before 2026-11-29). Run audit.ts inventory and difficulty again.`);
  // The walk past the study's moves (PLAN.md §5.230): without it the replies the study lacks are named by the guide alone, and a round is not enough.
  const walkNotRun = diff.beyond ? undefined : 'the difficulty file was made without --inventory';
  if (walkNotRun) say(`NOT RUN: the walk past the study's moves (${walkNotRun}): the replies the study has nowhere are named by the guide alone, "to measure". Run audit.ts difficulty --inventory inv.json --cache DIR, then judge again.`);
  if (diff.beyond?.unknown.length) say(`NOT COMPLETE: the walk past the study's moves lacked the explorer's answer at ${diff.beyond.unknown.length} position(s) and did not go on below them.`);
  if ((inv.prefix ?? []).join(' ') && diff.rows && diff.rows.length && !diff.rows.every((r) => (inv.prefix ?? []).every((x, i) => r.path[i] === x))) fail('the inventory and the difficulty file are of different lines: run both with the same --line (or give the inventory of the whole chapter)');
  say(`What the guide and the measure say about each reply (${diff.engine}, ${diff.nodes.toLocaleString('en')} nodes). A suggestion: sharp lines, key ideas and the owner's own lines are judged by hand.`);
  say(owned.words);
  const { limits, from: limitsFrom } = limitsOf(maybeState(o));
  say(barsText(limits));
  say('Top down (the owner, 2026-11-30; PLAN.md §5.242): a reply that is a clickable line carries what is below it. A reply the guide alone drills under one rides in it (RIDES IN THE LINE AT); one the measure drills, his own line and one kept for a note stay drilled, and so does the line up to them (CARRIES).');
  // Practical's files (§5.238): --practical, or those the judge before read (--from its --out), so that --check judges by the same gaps.
  let practicalFiles: string[] | undefined;
  let practicalMissing = false;
  if (flags.has('from')) {
    const fromFile = need('from');
    let from: { practical?: string[]; rows?: unknown; chapter?: string };
    try {
      from = JSON.parse(readFileSync(fromFile, 'utf8')) as typeof from;
    } catch (e) {
      fail(`--from ${shownPath(fromFile)}: not a file judge --out wrote (JSON): ${e instanceof Error ? e.message : String(e)}. Give the judge's --out file (judge.json), not its text output; or --practical with the files it read.`);
    }
    if (!Array.isArray(from.rows)) fail(`--from ${shownPath(fromFile)}: not a file judge --out wrote (it has no rows). Give the judge's --out file, or --practical with the files it read.`);
    if (from.chapter && from.chapter !== chapter.id) say(`NOTE: ${shownPath(fromFile)} was the judge of chapter ${from.chapter}; this is ${chapter.id}.`);
    const given = listOf('practical');
    // Kept relative to the judge file's folder since §5.242 (an older file kept them whole): read against that folder.
    practicalFiles = [...new Set([...(from.practical ?? []).map((f) => resolve(dirname(resolve(fromFile)), f)), ...given])];
    const gone = practicalFiles.filter((f) => !existsSync(f));
    // Paths as the work folder has them (the folder of --from), not the machine's: the batch keeps this output (§5.239).
    const shown = (f: string) => {
      const r = relative(dirname(resolve(fromFile)), resolve(f));
      return r && !r.startsWith('..') && !isAbsolute(r) ? r : basename(f);
    };
    say(`Practical's files: ${practicalFiles.length ? practicalFiles.map(shown).join(', ') : 'none'} (${from.practical?.length ? `as ${shownPath(fromFile)} read them, named from its folder` : from.practical === undefined ? `${shownPath(fromFile)} keeps no list` : `${shownPath(fromFile)} read none`}${given.length ? ', and --practical' : ''}).`);
    if (from.practical === undefined && !given.length) {
      say(`NOT KNOWN: ${shownPath(fromFile)} was written before the judge kept its Practical files (PLAN.md §5.238, 2026-11-30), so --check cannot read the same gaps from it: give them with --practical (the flag once a file) as that judge had them. Its rows are not read.`);
      practicalMissing = true;
    } else if (from.practical === undefined) say(`(${shownPath(fromFile)} was written before the judge kept its Practical files: the --practical given are read in their place.)`);
    if (gone.length) {
      say(`MISSING: Practical's file(s) ${gone.map(shown).join(', ')}, which the judge before read: a reply it called unclear on Practical's gap would read as clickable. Give them again (--practical), or run Practical again.`);
      practicalMissing = true;
      practicalFiles = practicalFiles.filter((f) => existsSync(f));
    }
  } else if (flags.has('check') && !flags.has('practical')) {
    say(`NOT GIVEN: Practical's files. --check judges by the gaps the judge before read: give --from <that judge's --out> (it keeps them), or --practical with the same files, or --from with a judge file that read none.`);
    practicalMissing = true;
  }
  const state = maybeState(o);
  const width = widthOf(state);
  // The walk stopped below the replies narrow by its own numbers (§5.238): judged by others, what it did not walk would be missing.
  const ww = diff.beyond?.width;
  const floorText = (f?: number) => (f ? `, the floor 1 in ${f}` : '');
  // Where the limits inform (§5.316) nothing below a narrow reply is left out for that, so a walk that did stop there is not enough.
  const walkStopped = (diff.beyond?.narrowed ?? 0) + (diff.beyond?.skipped ?? 0);
  const walkWidth = ww && limits === 'inform'
    ? (walkStopped ? `the walk stopped below ${walkStopped} repl${walkStopped === 1 ? 'y' : 'ies'} narrow by the width rule, which only informs now (PLAN.md §5.316)` : undefined)
    : ww && (ww.narrow !== width.rule.narrow || ww.wide !== width.rule.wide || ww.oneIn !== width.rule.oneIn || (ww.floor ?? 0) !== (width.rule.floor ?? 0) || (ww.keep ?? []).join('|') !== (width.rule.keep ?? []).join('|'))
    ? `the walk went by ${ww.narrow}%, ${ww.wide}%, 1 in ${ww.oneIn}${floorText(ww.floor)}${ww.keep?.length ? ` and ${ww.keep.length} kept line(s)` : ''}, and stopped below the replies narrow by them; this judge goes by ${width.rule.narrow}%, ${width.rule.wide}%, 1 in ${width.rule.oneIn}${floorText(width.rule.floor)}${width.rule.keep?.length ? ` and ${width.rule.keep.length} kept line(s)` : ''}`
    : undefined;
  // The walk's floor (§5.240): a walk made at a rarer bar (1 in 20,000 before, absent in its file) is a superset and is read; one that stopped higher misses replies.
  const walkFloorWas = diff.beyond ? (diff.beyond.floor ?? HARD_REACH_BEFORE) : undefined;
  const walkBars = walkFloorWas !== undefined && walkFloorWas > walkFloor() * (1 + 1e-9);
  if (walkBars) say(`NOT COMPLETE (the bars): the walk went down to ${oneIn(walkFloorWas)}, and this judge needs ${oneIn(walkFloor())} (the lowest bar): run audit.ts difficulty --inventory again with the same bars (--hard-bar, or audit.json), then judge.`);
  else if (walkFloorWas !== undefined && walkFloorWas < walkFloor() * (1 - 1e-9)) say(`(The walk went down to ${oneIn(walkFloorWas)}${diff.beyond?.floor === undefined ? ', the bar before PLAN.md §5.240' : ''}: a superset; its replies under ${oneIn(walkFloor())} are left out here, as a walk now would leave them.)`);
  if (walkWidth) say(`NOT COMPLETE (the width rule): ${walkWidth}. Run audit.ts difficulty --inventory again with the same numbers (--width, --limits, or audit.json), then judge.`);
  const { rows, above, made, absolute, discussed, untouched } = judgeRowsFor(o, chapter, wide, inv, diff, width.rule, practicalFiles);
  say(absolute ? "His moves read as absolute (audit.json's his.absolute: true): his deeper lines kept, his single-move branches judged (PLAN.md §5.241, §5.242)." : `His moves are not absolute unless discussed (the owner, 2026-12-06; PLAN.md §5.258): a reply of his is kept for being his only where it was discussed (corrections.md, audit.json's exceptions or width.keep, a review list he answered: ${discussed!.answered} position(s) of this chapter); the rest is judged as a session's, each change listed apart as HIS, NOT DISCUSSED for his review list.`);
  const untouchedRows = rows.filter((r) => r.untouched).length;
  if (untouchedRows) say(`UNTOUCHED (PLAN.md §5.243): ${untouchedRows} repl${untouchedRows === 1 ? 'y' : 'ies'} at or below his work in progress (audit.json's untouched: ${untouched.map((u) => u.line).join('; ')}), kept as they stand and counted by no check.`);
  const hisRows = rows.filter((r) => r.his);
  if (hisRows.length) say(`His drilled replies (PLAN.md §5.241), deep or single as he made them: ${made.counts.file} from his original file, ${made.counts.commits} deepened by his own commits, ${made.counts.base} from ${made.base ? `the base ${made.base}` : 'no base (--base not given)'}, ${hisRows.length - made.counts.file - made.counts.commits - made.counts.base} as the chapter stands; ${hisRows.filter((r) => r.his === 'deep').length} deep (kept), ${hisRows.filter((r) => r.his === 'end').length} the ends of his deeper lines (kept), ${hisRows.filter((r) => r.his === 'single').length} single-move (judged as any other).`);
  say(limits === 'inform' ? limitsText(rows, width.rule, limitsFrom) : widthCountText(widthCount(rows), width.rule, width.from));
  const headAbove = rows.find((r) => r.width?.kind === 'under' && !rows.some((x) => x.line === r.width!.head));
  if (headAbove) say(`THE WIDTH RULE ABOVE THE LINE: ${headAbove.width!.head} is a narrow reply: the whole subtree is one clickable line with it.`);
  // The floor (§5.239), named where it kept a reply above the line out of the rule.
  for (const a of above) {
    const f = a.common ? undefined : widthFloor(a.share, a.reachAll, width.rule);
    if (f) say(`THE FLOOR ABOVE THE LINE: ${a.line}: ${f}.`);
    const narrow = limits === 'inform' && !a.common ? widthReason(a.share, a.reachAll, width.rule) : undefined;
    if (narrow) say(`A NARROW REPLY ABOVE THE LINE: ${a.line}: ${narrow} (a number, it decides nothing; PLAN.md §5.316).`);
  }
  const floored = rows.filter((r) => r.floor).length;
  if (floored) say(`THE FLOOR: ${floored} repl${floored === 1 ? 'y' : 'ies'} narrow by share kept out of the rule, each reached ${oneIn(1 / width.rule.floor!)} or more (THE FLOOR under each).`);
  if (flags.has('clickables')) nameClickables(rows, checkedComments(chapter, jsonFiles<{ comments: SweepComment[] }>('clickables').flatMap((x) => x.comments ?? [])));
  const there = rows.filter((r) => r.stand === 'drilled' || r.stand === 'not there').sort((a, b) => (b.hardest?.expLoss ?? -1) - (a.hardest?.expLoss ?? -1));
  for (const r of there) say(judgeRowText(r));
  const inComments = rows.filter((r) => r.stand === 'in a comment').sort((a, b) => Number(b.drill) - Number(a.drill) || (b.hardest?.expLoss ?? -1) - (a.hardest?.expLoss ?? -1));
  say(`\n== in a comment: replies that stand only as clickable lines (or inside one), judged as the drilled ones are (${inComments.length}; ${inComments.filter((r) => r.drill).length} the judge would drill). Whether a line is shown at all is audit.ts clickables' question (the owner's rules for likely lines); this is whether a shown line should be drilled instead.`);
  for (const r of inComments) say(judgeRowText(r));
  const missing = rows.filter((r) => r.stand === 'not in the chapter');
  if (!diff.beyond) missing.sort((a, b) => b.reachAll - a.reachAll);
  say(
    diff.beyond
      ? `\n== not in the chapter: the walk past the study's moves (${missing.length}; ${missing.filter((r) => r.drill).length} the judge would drill). From every place the study stops (a drilled position, inside a comment line, a line's or a comment line's last move): each reply it lacks reached ${oneIn(walkFloor())} games or more (the lowest bar's unclear zone; or 10% or more at a last move), with our move after it (the measure's engine's best), measured, and below it while the line is still to be judged, through to where our move is easy.${limits === 'inform' ? ' That floor only limits how far the walk searches: a sharp reply met more rarely is not found by it.' : ''} In the walk's order: a reply, then what was found below it.`
      : `\n== not in the chapter: replies reached ${oneIn(notInChapterReach())} games or more (by their own reach, whatever their share) at a drilled position or at a line's last move that the study has nowhere, in no comment line either (${missing.length}). The guide alone; a reply added anywhere, a comment's clickable line too, goes through audit.ts difficulty --moves and its reach first.`,
  );
  for (const r of missing) say(judgeRowText(r));
  // Replies the walk did not follow because the study drills their position elsewhere (§5.239): a note where their line stands.
  const transposed = diff.beyond?.transposed ?? [];
  if (transposed.length) {
    say(`\n== into the study by another order: replies reached ${oneIn(walkFloor())} or more that the walk did not follow, since the study drills the position they reach elsewhere (${transposed.length}). Where such a reply is drilled or shown, its line ends in a "transposes to" note there, never a copy.`);
    for (const t of transposed) say(`        ${t.line} (${(100 * t.share).toFixed(1)}%, ${oneIn(t.reachAll)}): in the study by another order: ${t.to}`);
  }
  // Single-move branches (rules.md section 3, PLAN.md §5.228): read from the chapter, the subtree the inventory was made for.
  const singles = singleBranches(chapter, inv.prefix ?? []).filter((x) => !untouchedAt(untouched, x.path));
  say(`\n== single-move branches: positions where two or more replies have one move of ours and nothing drilled after it (${singles.length}; ${singles.filter((s) => s.kind === 'FINDING').length} with ${SINGLES_FINDING} or more, always a finding). Each one gets an end: it stays (an important move, the comment says why), it is extended, or it becomes a clickable line long enough to show the plan; each one left is named in the batch's report.`);
  for (const s of singles) say(singlesText(s, chapter));
  const under = there.filter((r) => r.rides).length;
  const tests = there.filter((r) => r.test).length;
  const unasked = rows.filter((r) => r.noPractical).length;
  say(`\n${there.length} replies in the inventory: ${there.filter((r) => r.drill).length} drilled (${under} more ride top down in a clickable line above); ${notRun ? 'the replies in comments NOT RUN' : `${inComments.length} in comments, ${inComments.filter((r) => r.drill).length} of them drilled by the letter`}; ${missing.length} not in the chapter (${missing.filter((r) => r.end).length} at a line's last move)${flags.has('screen') ? `, ${tests} first move(s) to test first` : ''}; ${singles.length} position(s) with single-move branches${unasked ? `; ${unasked} drilled repl${unasked === 1 ? 'y' : 'ies'} whose move of ours Practical was never asked about (PRACTICAL NOT ASKED)` : ''}.`);
  const verdictOfCheck = flags.has('check') ? judgeCheck(rows.filter((r) => !r.untouched), singles, walkNotRun, { limits, ...(state?.likely?.oneIn !== undefined ? { likelyOneIn: state.likely.oneIn } : {}) }) : undefined;
  if (verdictOfCheck) say(`\n${judgeCheckText(verdictOfCheck, chapter)}`);
  // The Practical files it read (§5.238): judge --check --from reads them from here. Relative to the --out file's folder (§5.242):
  // a batch keeps the file, and the data repo holds no path of the machine.
  const readPractical = (practicalFiles ?? listOf('practical')).map((f) => (flags.has('out') ? pathFrom(dirname(resolve(flags.get('out')!)), f) : resolve(f)));
  if (flags.has('out')) writeFileSync(flags.get("out")!, `${JSON.stringify({ chapter: chapter.id, at: shownPath(o.side.where), engine: diff.engine, nodes: diff.nodes, practical: readPractical, width: width.rule, widthFrom: width.from, limits, bars: { hard: Math.round(1 / HARD_REACH), from: barsFrom }, ...(notRun ? { notRun } : {}), ...(walkNotRun ? { walkNotRun } : {}), unknown, rows, singles }, null, 1)}\n`);
  if (hangs.length) say(`\nHANGS ON IT: ${hangs.length} position(s) past the local index's plies are reached often enough to carry a decision (above): judge them by hand, with Lichess's explorer (--explorer lichess) or cv.ts, and say so in the report.`);
  return unknown || hangs.length || notRun || walkNotRun || walkWidth || walkBars || practicalMissing || stale.length || diff.beyond?.unknown.length || (verdictOfCheck && !verdictOfCheck.ok) ? 1 : 0;
}

/**
 * A chapter as it stood: at a commit of the checkout, or in a PGN file (the game named as the
 * chapter, or the file's only game). A version with moves the app would cut or respell is refused:
 * what is judged or written must be what was there.
 */
function chapterVersion(o: Opened, chapter: Chapter, spec: string): { chapter: Chapter; where: string } {
  if (existsSync(spec)) {
    let k = 0;
    const games = parseGames(readFileSync(spec, 'utf8'), () => `version${k++}`);
    const fold = (t: string) => t.trim().toLowerCase();
    const named = games.filter((g) => g.ok && fold(header(g.chapter, 'ChapterName') ?? header(g.chapter, 'Event') ?? '') === fold(chapterName(chapter)));
    const g = named.length === 1 ? named[0]! : games.length === 1 ? games[0]! : fail(`${spec} holds ${games.length} games and ${named.length} named "${chapterName(chapter)}": one game, or one with that ChapterName, is needed`);
    if (!g.ok) fail(`${spec} can't be read: ${g.reason}`);
    if (g.notes.length) fail(`REFUSED: ${spec} has ${g.notes.length} move(s) the app would cut or respell (${g.notes.slice(0, 3).map((n) => `${n.kind} at ${lineOf(g.chapter, n.path)}`).join('; ')}): fix the file first`);
    if (sideOf(g.chapter) !== sideOf(chapter) && header(g.chapter, 'Orientation') !== undefined) fail(`${spec} is drilled from the other side than ${chapterName(chapter)}`);
    return { chapter: { id: chapter.id, headers: chapter.headers, root: g.chapter.root }, where: spec };
  }
  let side: Side | undefined;
  try {
    side = openSide(`${o.side.dir}@${spec}`);
  } catch {
    side = undefined;
  }
  if (!side) fail(`${spec} is neither a PGN file nor a commit of ${o.side.dir}`);
  const study = readStudy(side.tree, side.where, o.sid);
  const was = study.chapters.find((c) => c.id === chapter.id) ?? fail(`the study has no chapter ${chapter.id} at ${spec}`);
  const notes = study.notes.get(chapter.id) ?? [];
  if (notes.length) fail(`REFUSED: ${chapterName(was)} at ${spec} has ${notes.length} move(s) the app would cut or respell`);
  return { chapter: { id: chapter.id, headers: chapter.headers, root: was.root }, where: `${spec} (${revParse(o.side.dir, spec)?.slice(0, 7)})` };
}

/**
 * A chapter put back to a given version: the start of a replay, or a batch the owner rejects
 * whole. The repo file keeps its id and headers; the moves, comments, glyphs and arrows are the
 * version's, written in the app's own form. It writes under studies/, so it needs the lock.
 */
function putChapter(): number {
  const o = open();
  if (o.side.rev) fail('put-chapter writes into the checkout: give the folder');
  const chapter = chapterOf(o);
  if (!flags.has('dry-run')) {
    const held = heldHere(o.side.dir, o.sid, Date.now());
    if (!held.ok) fail(`REFUSED: ${held.why}`);
  }
  const version = chapterVersion(o, chapter, need('from'));
  const text = chapterFileText(version.chapter);
  const reread = parseChapterFile(text, chapter.id);
  if (!reread.ok || reread.notes.length || chapterFileText(reread.chapter) !== text) fail(`${chapterName(chapter)}: what would be written does not read back the same; nothing written`);
  const moves = (c: Chapter) => [...visits(c)].length;
  const same = text === o.study.texts.get(chapter.id);
  // Where the version came from (§5.309): this chapter's own at a commit, or the chapter a PGN file was made from (--copied).
  const from: CopySpec | undefined = flags.has('copied') ? { from: flags.get('copied')!, ...(flags.has('copied-at') ? { at: flags.get('copied-at')! } : {}) } : existsSync(need('from')) ? undefined : { from: `${o.sid}/${chapter.id}@${need('from')}` };
  const records = same || !from ? [] : copyRecords(o, [{ into: { ...chapter, root: version.chapter.root }, spec: from, by: 'put-chapter' }], 'HEAD');
  if (!same && !flags.has('dry-run')) writeFileSync(join(o.side.dir, chapterPath(o.sid, chapter.id)), text);
  keepCopies(o, records, flags.has('dry-run'));
  if (!same && !from) say('Put from a PGN file: its moves read as this session\'s. Lines of his in it, taken from another chapter: --copied "<study id>/<chapter id>@<commit>" (PLAN.md §5.309).');
  say(same ? `${chapterName(chapter)} (${chapter.id}) is already as in ${version.where}: nothing written.` : `${flags.has('dry-run') ? 'Dry run: would put' : 'Put'} ${chapterName(chapter)} (${chapter.id}) back to ${version.where}: ${moves(chapter)} moves before, ${moves(version.chapter)} now; the file's id and headers kept. Next: audit.ts check (a "transposes to" note of another line may point elsewhere now), then scripts/validate-data.ts.`);
  return 0;
}

/* ------------------------------------------------------------------ a closed subtree judged again */

/**
 * A subtree as it stood before its batch, judged by today's rules, against the chapter now: every
 * reply the judge would drill that is not drilled now. It reads; nothing of the study is written.
 */
async function rejudgeCommand(): Promise<number> {
  const o = open();
  if (o.side.rev) fail('rejudge compares with the checkout as it stands: give the folder, and the earlier version as --before');
  const chapter = chapterOf(o);
  const sans = sansOf(need('line'));
  const version = chapterVersion(o, chapter, need('before'));
  const was = withSubtree(chapter, version.chapter, sans) ?? fail(`no such line in ${chapterName(chapter)} now and at ${version.where}: ${flags.get('line')}`);
  const prefix = nodeAtSans(was, sans)!.path;
  if ((flags.get('engine') ?? ENGINE) !== ENGINE || flags.has('nodes')) fail('rejudge runs the measure on its own engine and nodes: the classes are the judge\'s');
  const look = await lookups();
  const then = o.study.chapters.map((c) => (c.id === chapter.id ? was : c));
  const fens = [...new Set([...positionsNeeded(then, was, prefix), ...positionsNeeded(o.study.chapters, chapter, prefix), ...commentPositions(then, was, prefix), ...commentPositions(o.study.chapters, chapter, prefix)])];
  note(`rejudge: ${fens.length} positions' games`);
  const games = await fetchGames(look, fens);
  look.close();
  const state = notesOf(o).read(auditStatePath(o.sid)) === undefined ? undefined : stateOf(o);
  const E = engines(ENGINE);
  const M = createMeasure(E);
  const removals = listsOf(o).lists.flatMap((l) => l.list.items.filter((i) => i.cid === chapter.id && i.kind === 'removed' && i.san).map((i) => ({ list: l.list.name, path: [...i.at, i.san!], ...(i.text ? { text: i.text } : {}) })));
  const made = (await rejudgeSubtree({
    chapters: o.study.chapters,
    chapter,
    before: version.chapter,
    line: sans,
    games: (fen) => games.get(fen),
    measure: M,
    owners: state ? ownerFiles(o, state).map((f) => f.chapter) : [],
    removals,
    width: widthOf(state).rule,
    limits: limitsOf(state).limits,
    progress: (what, n) => {
      if (n % 25 === 0) note(`  the measure, ${what}: ${n} moves of ours`);
    },
  }))!;
  E.quit();
  if (made.unknown) say(`NOT COMPLETE: the explorer's answer is missing for ${made.unknown} position(s): shares and reach that depend on them are not known (run without --offline).`);
  say(`${made.line} (${chapterName(chapter)}): as it stood at ${version.where}, judged by today's rules, against the chapter now. Reach: every move order of today's study, with the subtree as it stood in its place. ${await M.engine()}, ${NODES.toLocaleString('en')} nodes.`);
  say(`Before its batch: ${made.replies} replies drilled${made.unmeasured ? ` (${made.unmeasured === 1 ? '1 of them ends' : `${made.unmeasured} of them end`} at once in a "transposes to" note, with no measure: judged by the guide alone, drilled where the position continues)` : ''}; the judge drills ${made.drills} of them by the letter; ${made.missing.length} of those are not drilled now${made.missing.length ? ` (${made.missing.filter((m) => m.below).length} below another of them; ${made.missing.filter((m) => m.row.under).length} under a reply the judge makes a clickable line, which top down stay in that line)` : ''}.`);
  for (const m of made.missing) say(`\n${rejudgedText(m)}`);
  const marked = made.missing.filter((m) => m.comment).length;
  if (made.calls) say(`\n${made.calls} more were drilled before and are not now, with only a limit on rarity or width against them: a session's call (PLAN.md §5.316), not listed as the judge's word either way.`);
  if (marked) say(`\n${marked} of the ${made.missing.length} stand in a comment today, as a clickable line (IN A COMMENT above).`);
  const ic = made.inComments;
  if (ic) {
    say(`\n== in a comment today: ${ic.replies} replies stand only in the chapter's comments, as clickable lines or inside one; the judge would drill ${ic.drills.length} of them that the study does not continue after (by any move order), beside the list above (PLAN.md §5.226).`);
    for (const m of ic.drills) say(`\n${rejudgedText(m)}`);
  }
  if (made.goneFromComments?.length) {
    say(`\n== gone from the comments: ${made.goneFromComments.length} replies stood in a comment before the batch, the judge would drill them, and today they are neither drilled nor in a comment.`);
    for (const m of made.goneFromComments) say(`\n${rejudgedText(m)}`);
  }
  say(`\nThe other way: ${made.otherWay} of the ${made.now} replies drilled now are a clickable line by the judge (a number only: the owner's own lines and decisions are among them).`);
  if (flags.has('out')) writeFileSync(flags.get('out')!, `${JSON.stringify({ chapter: chapter.id, before: version.where, engine: await M.engine(), nodes: NODES, ...made }, null, 1)}\n`);
  return made.unknown ? 1 : 0;
}

/**
 * practical.ts's exit code as it set it (§5.256): from its --summary file, which it writes just before it ends; the process's
 * own status where the file has none. On Windows a run its exit watchdog had to end from outside reads 1, whatever it set.
 */
function practicalStatus(status: number | null, summary: string): number {
  try {
    const code = (JSON.parse(readFileSync(summary, 'utf8')) as { code?: unknown }).code;
    if (typeof code === 'number') return code;
  } catch {
    // No summary: the run ended before it could write one.
  }
  return status ?? 1;
}

/**
 * scripts/practical.ts; REPWORKS_PRACTICAL names a stand-in for the tests of `moves` (§5.256: they run no search, ask no ChessDB).
 */
const PRACTICAL_SCRIPT = process.env['REPWORKS_PRACTICAL'] || join(import.meta.dirname, '..', 'practical.ts');

/** practical.ts run with `args`, its code as it set it (§5.256: read from a --summary file of its own, removed after), watched as its watchdog would (§5.257). */
async function runPracticalScript(args: readonly string[], stdio: 'inherit' | ['ignore', 'inherit' | 'ignore', 'inherit']): Promise<number> {
  const summary = join(tmpdir(), `repworks-practical-${process.pid}-${Date.now()}.json`);
  const ran = await runOwn([PRACTICAL_SCRIPT, ...args, '--summary', summary], { name: 'practical.ts', stdio, tail: 8 });
  const status = practicalStatus(ran.status, summary);
  rmSync(summary, { force: true });
  // Its words said again where they could be lost (an ignored stdout; the batch h4-deep-2026-12-16).
  if (status !== 0 && ran.words?.length) note(`practical.ts exited ${status}.${wordsText(ran)}`);
  return status;
}

/** Practical for this study: scripts/practical.ts with the flags audit.json fixes, so none is left out (every run of the first five batches missed two). */
async function practical(): Promise<number> {
  const o = open();
  const state = stateOf(o);
  const args = practicalArgs(state, { positions: need('positions'), cache: need('cache'), out: need('out'), depth: num('depth', 5), explorer: await practicalExplorer(), ...(flags.has('ort-node') ? { ortNode: flags.get('ort-node')! } : {}) });
  if (!args) fail(`${auditStatePath(o.sid)} has no "practical": the flags every Practical run for this study carries (its rules.md gives them)`);
  dropStale(o, flags.get('cache')!);
  note(`node scripts/practical.ts ${args.join(' ')}`);
  const status = await runPracticalScript(args, 'inherit');
  if (status !== 0 || flags.has('no-depth')) return status;
  return practicalDepth();
}

/**
 * After a Practical run: how deep ChessDB's score is for each candidate it was asked about, since
 * a decision between close candidates often hangs on that score. SHALLOW is rules.md's test (a
 * stored line under 10 plies; with --sf, Stockfish disagreeing by 0.5 or more).
 */
async function practicalDepth(): Promise<number> {
  let positions: { moves: string; candidates?: string[] }[];
  try {
    positions = JSON.parse(readFileSync(flags.get('positions')!, 'utf8')) as { moves: string; candidates?: string[] }[];
  } catch {
    return 0;
  }
  const look = createLookups({ cacheDir: flags.get('cache')!, token: '' });
  const E = flags.has('sf') ? engines() : undefined;
  say('\n== ChessDB\'s depth for the candidates (rules.md §2: a stored line under 10 plies is a shallow eval)');
  let shallow = 0;
  for (const p of positions.filter((x) => x.candidates?.length)) {
    const pos = positionAfter(p.moves);
    if (!pos) continue;
    const rows = await depthRows(look, pos, p.candidates!, false, E);
    say(p.moves);
    for (const r of rows.filter((x) => x.san)) say(`   ${depthText(r)}`);
    shallow += rows.filter((x) => x.san && x.shallow).length;
  }
  look.close();
  E?.quit();
  if (shallow) say(`\n${shallow} candidate(s) with a SHALLOW ChessDB eval. Where the decision hangs on it: explore on demand (the skill, step 4), then run this again; if it stays shallow, Stockfish decides and the note says so.`);
  return 0;
}

function positionAfter(moves: string): Position | undefined {
  const pos = Chess.default();
  for (const san of sansOf(moves)) {
    const move = parseSan(pos, san);
    if (!move) return undefined;
    pos.play(move);
  }
  return pos;
}

/**
 * ChessDB at a position: the best move's score and how deep it is (the stored line from the
 * position), then each candidate's score and the stored line after it. With an engine, Stockfish's
 * score beside each. The first row (san '') is the position's own.
 */
async function depthRows(look: Lookups, pos: Position, candidates: readonly string[], fresh: boolean, E?: ReturnType<typeof engines>): Promise<DepthRow[]> {
  const nodes = num('nodes', 1_000_000);
  const fen = makeFen(pos.toSetup());
  const sign = pos.turn === 'white' ? 1 : -1;
  const [ans, own] = await Promise.all([look.chessdb(fen, fresh), look.chessdbLine(fen, fresh)]);
  const scored = (ans?.moves ?? []).filter((m) => Number.isFinite(m.score));
  const best = scored.length ? scored.reduce((a, b) => (b.score > a.score ? b : a)) : undefined;
  const sfBest = E && !pos.isEnd() ? (await E.search({ fen, nodes }))[0] : undefined;
  const rows: DepthRow[] = [depthRow('', best ? sign * best.score : undefined, own?.depth ?? 0, sfBest ? cpOf(sfBest.score) : undefined)];
  const bare = (s: string) => s.replace(/[+#]/g, '');
  for (const cand of candidates) {
    const move = parseSan(pos, cand);
    if (!move || !isNormal(move)) {
      rows.push(depthRow(cand, undefined, 0));
      continue;
    }
    const san = makeSan(pos, move);
    const m = scored.find((x) => bare(x.san) === bare(san));
    const after = pos.clone();
    after.play(move);
    const line = after.isEnd() ? undefined : await look.chessdbLine(makeFen(after.toSetup()), fresh);
    const sf = E ? (await E.search({ fen, nodes, moves: [standardUci(pos, move)] }))[0] : undefined;
    rows.push(depthRow(san, m ? sign * m.score : undefined, m ? 1 + (line?.depth ?? 0) : 0, sf ? cpOf(sf.score) : undefined));
  }
  return rows;
}

/** ChessDB at one position, and whether its eval is deep enough to decide on. */
async function chessdbCommand(): Promise<number> {
  const line = need('moves');
  const pos = positionAfter(line) ?? fail(`not a line from the start position: ${line}`);
  const cache = need('cache');
  // With a study's checkout, what an exploration made stale goes first.
  if (plain[0] !== undefined && flags.has('study')) dropStale(open(), cache);
  const look = createLookups({ cacheDir: cache, token: '' });
  const E = flags.has('sf') ? engines() : undefined;
  const candidates = (flags.get('candidates') ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  const fresh = flags.has('fresh');
  const rows = await depthRows(look, pos, candidates, fresh, E);
  const ans = await look.chessdb(makeFen(pos.toSetup()));
  look.close();
  const sign = pos.turn === 'white' ? 1 : -1;
  const top = [...(ans?.moves ?? [])].filter((m) => Number.isFinite(m.score)).sort((a, b) => b.score - a.score);
  say(`ChessDB at ${line} (${pos.turn} to move)${fresh ? ', asked afresh' : ''}. Scores from White's side${E ? `; Stockfish: ${await E.name()}, ${num('nodes', 1_000_000).toLocaleString('en')} nodes` : ''}.`);
  if (!top.length) say(`   ChessDB has no scored move here (status ${ans?.status ?? 'none'}).`);
  else say(`   its moves: ${top.slice(0, 6).map((m) => `${m.san} ${(sign * m.score >= 0 ? '+' : '') + ((sign * m.score) / 100).toFixed(2)}`).join(', ')}`);
  say(`   ${depthText({ ...rows[0]!, san: top[0]?.san ?? '' })}  (the position's own stored line)`);
  for (const r of rows.slice(1)) say(`   ${depthText(r)}`);
  E?.quit();
  const shallow = rows.filter((r) => r.shallow);
  say(shallow.length ? `\nSHALLOW by rules.md §2 (a stored line under ${SHALLOW_PLIES} plies, or Stockfish disagreeing by 0.5 or more). When a decision hangs on this eval: explore on demand (explore-pgn --moves, explore-run), ask again with --fresh, then settle; if it is still shallow, Stockfish decides and the note says so.` : '\nDeep enough by rules.md §2.');
  return 0;
}

/* ------------------------------------------------------------------ comments: lines, lint */

/** The comments of the study as it is, with the ones that are new or changed since a commit marked. */
function comments(o: Opened): { chapter: Chapter; v: ReturnType<typeof visits> extends Generator<infer V> ? V : never; text: string; changed: boolean; kept?: { from: number; to: number } }[] {
  const since = flags.get('since');
  let old: StudyAt | undefined;
  if (since !== undefined) {
    const side = openSide(`${o.side.dir}@${since}`);
    if (!side) fail(`no commit ${since}`);
    old = readStudy(side.tree, side.where, o.sid);
  }
  const only = flags.has('chapter') ? chapterOf(o) : undefined;
  const out = [];
  // --line without --chapter: every chapter that has the line; it fails only when none has it (§5.236).
  const wanted = sansOf(flags.get('line') ?? '');
  const having = o.study.chapters.filter((c) => (only ? c === only : true) && nodeAtSans(c, wanted) !== undefined);
  if (flags.has('line') && !having.length) fail(`no such line in ${only ? chapterName(only) : `any chapter (${o.study.chapters.map(chapterName).join(', ')})`}: ${flags.get('line')}`);
  for (const chapter of o.study.chapters) {
    if (only && chapter !== only) continue;
    if (flags.has('line') && !having.includes(chapter)) continue;
    const prefix = flags.has('line') ? prefixOf(chapter) : [];
    const before = old?.chapters.find((c) => c.id === chapter.id);
    // His own edits since the base are his too (§5.244; recut-small-chapters: a comment last night's batch appended to
    // and he then edited read as wholly the batch's, its ORDER findings with it): the chapter at each commit of his since.
    const hisSince = since === undefined ? [] : (() => {
      const at = chapterAtOf(o, chapter);
      return commitsOf(o.side.dir, `${since}..HEAD`, o.sid).filter((h) => !isSessionCommit(h) && h.files.includes(chapterPath(o.sid, chapter.id))).flatMap((h) => at(h.hash) ?? []);
    })();
    for (const v of visits(chapter)) {
      if (!prefix.every((s, i) => v.path[i] === s)) continue;
      const was = [...(before ? nodeAtSans(before, v.path)?.node.comments ?? [] : []), ...hisSince.flatMap((h) => nodeAtSans(h, v.path)?.node.comments ?? [])];
      for (const text of v.node.comments) {
        const changed = since === undefined || !was.includes(text);
        if (since !== undefined && !changed) continue;
        const kept = since === undefined ? undefined : keptPart(text, was);
        out.push({ chapter, v, text, changed, ...(kept ? { kept } : {}) });
      }
    }
  }
  return out;
}

async function linesCommand(): Promise<number> {
  const o = open();
  const nodes = num('nodes', 1_000_000);
  const pool = flags.has('sf') ? engines() : undefined;
  // One question is asked once a run: a line's first position is also where its first move is checked.
  const memo = new Map<string, ReturnType<NonNullable<typeof pool>['search']>>();
  const E = pool && {
    search: (a: Parameters<typeof pool.search>[0]) => {
      const key = JSON.stringify([a.fen, a.nodes, a.lines ?? 1, a.moves ?? []]);
      let got = memo.get(key);
      if (!got) memo.set(key, (got = pool.search(a)));
      return got;
    },
  };
  const list = comments(o);
  const total = list.length;
  const head = E ? `Scores: ${await pool!.name()}, ${nodes.toLocaleString('en')} nodes, one thread, from White's side. "behind": our move against the engine's best there, FLAG where the win% it gives up earns a mark (over 5, lint's bands).\n` : '';
  const since = flags.has('since') ? ` new or changed since ${flags.get('since')}` : '';
  // --since REV, line by line (§5.296, the batch h2-sidelines-2026-12-18 ran the whole chapter, 12 minutes, for 86 added
  // moves): of a comment new or changed since REV only its clickable lines that no comment of the study had at REV, by the
  // position each starts from and its moves with their marks (moves --since's rule: a line re-homed under another order, or
  // a comment that gained a sentence, is not checked again).
  const lineId = (p: ReturnType<typeof playedLines>[number], after: Position) => `${fenKey(makeFen((p.placed && p.positions[0] ? p.positions[0] : after).toSetup()))}|${p.placed ? '' : 'unplaced|'}${p.line.moves.map((m) => `${m.san}${m.glyph ?? ''}`).join(' ')}`;
  const hadLines = new Set<string>();
  if (flags.has('since')) {
    const side = openSide(`${o.side.dir}@${flags.get('since')!}`) ?? fail(`no commit ${flags.get('since')}`);
    for (const c of readStudy(side.tree, side.where, o.sid).chapters) for (const v of visits(c)) for (const text of v.node.comments) for (const p of playedLines(text, v.after, v.before)) hadLines.add(lineId(p, v.after));
  }
  let unchangedLines = 0;

  const blockOf = async (c: (typeof list)[number]): Promise<string> => {
    const out = [`\n${lineOf(c.chapter, c.v.path)}  (${chapterName(c.chapter)})`, `   {${c.text.replace(/\n/g, ' / ')}}`];
    const side = sideOf(c.chapter);
    let same = 0;
    for (const p of playedLines(c.text, c.v.after, c.v.before)) {
      if (hadLines.has(lineId(p, c.v.after))) {
        same++;
        continue;
      }
      const of = p.line.moves.length;
      let tail = '';
      if (E && p.placed && p.positions.length) {
        const first = p.positions[0]!;
        const last = p.positions.at(-1)!;
        const score = async (pos: typeof first) => (pos.isEnd() ? 'the game is over' : pawns((await E.search({ fen: makeFen(pos.toSetup()), nodes }))[0]!.score));
        tail = ` | ${await score(first)} -> ${await score(last)}`;
        for (let i = 0; i < p.sans.length; i++) {
          const pos = p.positions[i]!;
          if (pos.turn !== side || p.sans[i] === '--') continue;
          // The same search and the same bands as lint --since and clickables (§5.310): one move is never a FLAG here and too
          // little for a mark there.
          const facts = await moveFacts(E.search, pos, p.sans[i]!, nodes);
          if (!facts || facts.dropBar === 0) continue;
          // A move marked ?!, ? or ?? is shown as what not to play: being behind is its point, no flag (§5.236). Whether its mark
          // is as strong as the win% it gives up is clickables' MARK and CLAIM, which lint --since --cache runs on a batch.
          // A move that wins too is no flag (§5.239), as the screen's WON: two winning moves at this node count are often apart by the search's noise.
          tail += behindText(p.sans[i]!, mistakeMark(p.line.moves[i]?.glyph), Math.max(0, facts.bestCp! - facts.playedCp!) / 100, facts.best, facts.playedCp!, facts.dropBar);
        }
      }
      out.push(`   ${p.ucis.length === of ? 'plays' : `PLAYS ${p.ucis.length} OF ${of}`}: ${c.text.slice(p.line.from, p.line.to)}${tail}`);
    }
    if (same) {
      unchangedLines += same;
      out.push(`   (${same} line(s) as the study had them at ${flags.get('since')}, not checked again)`);
    }
    return `${out.join('\n')}\n`;
  };

  // The comments are checked side by side (the engines answer in turn) and written in their order.
  // A run that is stopped must not leave what passes for the whole answer: with --out the file says
  // NOT COMPLETE from its first line until the last comment is in; without, a stop says so.
  const file = flags.get('out');
  const blocks: (string | undefined)[] = list.map(() => undefined);
  let shown = 0;
  let finished = 0;
  // The file holds every comment that is done, in the chapter's order, whichever came first; the output without a file is written in order as far as it has come.
  const written = () => blocks.filter((b) => b !== undefined).join('');
  const put = (text: string) => {
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, text);
    renameSync(tmp, file!);
  };
  const stopped = () => linesStand(file ? finished : shown, total, false, since);
  if (file) put(`${stopped()}\n${head}`);
  else say(`${total} comment(s)${since} to check.\n${head.trimEnd()}`);
  const onStop = (signal: NodeJS.Signals) => {
    if (file) put(`${stopped()}\n${head}${written()}`);
    else say(`\n${stopped()}`);
    note(`lines: stopped by ${signal} after ${shown} of ${total} comment(s)`);
    pool?.quit();
    process.exit(1);
  };
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, onStop);
  const every = total > 40 ? 5 : 1;
  await Promise.all(
    list.map(async (c, i) => {
      blocks[i] = await blockOf(c);
      finished++;
      const from = shown;
      while (shown < total && blocks[shown] !== undefined) shown++;
      if (pool && (finished % every === 0 || finished === total)) note(`lines: ${finished} of ${total} comment(s)`);
      if (file) put(`${stopped()}\n${head}${written()}`);
      else if (shown > from) process.stdout.write(blocks.slice(from, shown).join(''));
    }),
  );
  pool?.quit();
  const end = `${linesStand(total, total, true, since)}${flags.has('since') ? ` ${unchangedLines} line(s) in them as the study had them at ${flags.get('since')} (by position and moves), not checked again.` : ''}`;
  if (file) {
    put(`${head}${written()}\n${end}\n`);
    say(`wrote ${file}: ${end}`);
  } else say(`\n${end}`);
  if (pool) {
    const n = pool.counts();
    note(`Stockfish: ${n.searched} search(es) run, ${n.cached} answered from --sf-cache`);
  }
  return 0;
}

/* ------------------------------------------------------------------ comments: the clickable lines' rules */

type CommentAt = ReturnType<typeof comments>[number];

/**
 * Whose text a comment and each of its lines is (rules.md: his lines and words are his), as well as
 * the data repo's history tells (PLAN.md §5.230):
 * - his own when it stands in his original file; a comment that keeps a sentence of his original
 *   comment there is his too, whatever a session added to it (a session's op that rewrote such a
 *   comment holds his sentence word for word, and a script once took it for the session's);
 * - else the commit that last wrote it, the oldest of the newest run of the chapter's versions that
 *   hold it at this move: a session's commit (`isSessionCommit`, as tally and chapter-diff.ts --net
 *   read it) makes it a session's, his device's commit his;
 * - a text that came in with his device's commit and stands word for word in a session's ops kept
 *   under notes/<sid>/ (the batches' and the archive's `ops*.json`) is that session's: the texts the
 *   first sessions wrote reached the repo with his device's first upload of the chapters;
 * - `unknown` only when nothing tells: held by the oldest commit of a shallow checkout (the history
 *   is cut: the reason says so and how to fetch it), or there since the chapter's first commit and in
 *   neither his file nor any session's ops;
 * - a text a session's commit copied from another chapter (audit.json's `copied`, §5.309) is read there.
 */
function whoseOf(o: Opened, depth = 0): (c: Pick<CommentAt, 'chapter' | 'text'> & { v: { path: readonly string[] } }, lines: readonly { index: number; text: string }[]) => { whose: Whose; lines: Record<number, Whose> } {
  const state = notesOf(o).read(auditStatePath(o.sid)) === undefined ? undefined : stateOf(o);
  const owners = state ? ownerFiles(o, state) : [];
  const flat = (t: string) => t.replace(/\s+/g, ' ').trim();
  let history: CommitInfo[] = [];
  try {
    history = commitsOf(o.side.dir, o.side.rev ?? 'HEAD', o.sid);
  } catch (e) {
    if (e instanceof Stop) throw e;
    history = [];
  }
  const shallow = tryGit(o.side.dir, 'rev-parse', '--is-shallow-repository').out.trim() === 'true';
  const ops = sessionOpsTexts(join(o.side.dir, 'notes', o.sid));
  const readers = new Map<string, (hash: string) => Chapter | undefined>();
  const at = (hash: string, cid: string): Chapter | undefined => {
    let read = readers.get(cid);
    if (!read) readers.set(cid, (read = chapterAtOf(o, { id: cid })));
    return read(hash);
  };
  /** A sentence of the text that one of his device's commits brought into the comment at `path`, newest first; undefined when none. */
  const hisEditIn = (text: string, path: readonly string[], cid: string, commits: readonly CommitInfo[]): { commit: string; sentence: string } | undefined => {
    const sentences = sentencesOf(text);
    if (!sentences.length) return undefined;
    const commentAt = (h: CommitInfo) => {
      const was = at(h.hash, cid);
      return was ? flat((nodeAtSans(was, path)?.node.comments ?? []).join(' ')) : undefined;
    };
    for (let i = 0; i + 1 < commits.length; i++) {
      const h = commits[i]!;
      if (isSessionCommit(h)) continue;
      const now = commentAt(h);
      if (!now) continue;
      const before = commentAt(commits[i + 1]!) ?? '';
      const brought = sentences.find((x) => now.includes(x) && !before.includes(x) && !ops.texts.some((t) => t.includes(x)));
      if (brought) return { commit: h.hash.slice(0, 7), sentence: brought };
    }
    return undefined;
  };
  const copies = new Map<string, { src: CopySource; whose: ReturnType<typeof whoseOf> }[]>();
  /** His text in the chapter the comment's move was copied from, in words; undefined where the source does not make it his. */
  const copiedFrom = (c: Parameters<ReturnType<typeof whoseOf>>[0]): Whose | undefined => {
    if (!copies.has(c.chapter.id)) copies.set(c.chapter.id, copySourcesOf(o, state, c.chapter, depth).map((src) => ({ src, whose: whoseOf(src.o, depth + 1) })));
    for (const { src, whose } of copies.get(c.chapter.id)!) {
      const path = src.path(c.v.path);
      if (!path || !nodeAtSans(src.chapter, path)?.node.comments.length) continue;
      const got = whose({ chapter: src.chapter, v: { path }, text: c.text }, []).whose;
      if (got.by === 'owner') return { by: 'owner', how: `${got.how}; copied here from ${src.words}` };
    }
    return undefined;
  };
  return (c, lines) => {
    const cid = c.chapter.id;
    const file = chapterPath(o.sid, cid);
    const commits = history.filter((h) => h.files.includes(file));
    const original = owners.filter((f) => f.cid === cid).flatMap((f) => nodeAtSans(f.chapter, c.v.path)?.node.comments ?? []).map(flat);
    // The commit that wrote a text: the oldest of the newest run of versions that hold it at this move.
    const wrote = (holds: (comments: readonly string[]) => boolean, inOps: (texts: readonly string[]) => string | undefined): Whose => {
      let first: CommitInfo | undefined;
      let whole = true;
      for (const h of commits) {
        const was = at(h.hash, cid);
        const node = was && nodeAtSans(was, c.v.path)?.node;
        if (!node || !holds(node.comments)) {
          whole = false;
          break;
        }
        first = h;
      }
      if (!first) return { by: 'unknown', how: 'not in any commit of the chapter that the checkout holds: an edit not yet committed' };
      const short = first.hash.slice(0, 7);
      // Held back to where a shallow history is cut: the oldest commit at hand need not be the one that wrote it.
      if (whole && shallow) return { by: 'unknown', how: `held by the oldest commit of the chapter that this shallow checkout has (${short}): the history is cut there; fetch it whole (git fetch --depth=20000 origin main) and run again` };
      if (isSessionCommit(first)) return { by: 'session', how: `${short}, "${first.subject.slice(0, 70)}"` };
      const opsFile = inOps(ops.texts);
      if (opsFile) return { by: 'session', how: `word for word in a session's ops (${opsFile}); it reached the repo with his device's commit ${short}` };
      if (whole) return { by: 'unknown', how: `there since the chapter's first commit (${short}, his device's: "${first.subject.slice(0, 50)}"), and in neither his original file nor any session's ops under notes/${o.sid}/ (${ops.files} file(s)): written before the data repo, by him or an earlier session; treated as his` };
      return { by: 'owner', how: `his device's commit ${short}` };
    };
    const text = flat(c.text);
    const mine = original.flatMap(sentencesOf).filter((x) => text.includes(x));
    // In a session's ops: the comment inside one op's text (a later cut keeps the session's words), or each of its paragraphs inside one.
    const paragraphs = c.text.split(/\n+/).map(flat).filter(Boolean);
    const whole = wrote(
      (list) => list.includes(c.text),
      (texts) => ops.fileOf(texts.findIndex((t) => t.includes(text))) ?? (paragraphs.length > 1 && paragraphs.every((x) => texts.some((t) => t.includes(x))) ? ops.fileOf(texts.findIndex((t) => t.includes(paragraphs[0]!))) : undefined),
    );
    // His edits (§5.233): a sentence his device's commit brought into the comment at this move (it was not in the version
    // before, nor in any session's ops) that still stands in it makes the comment his, whatever a session wrote after.
    const edit = whole.by === 'owner' ? undefined : hisEditIn(text, c.v.path, cid, commits);
    const whose: Whose = original.includes(text)
      ? { by: 'owner', how: 'in his original file' }
      : mine.length
        ? { by: 'owner', how: `his sentence from his original file is in it ("${mine[0]!.slice(0, 60)}${mine[0]!.length > 60 ? '…' : ''}"); the rest is ${whole.by === 'unknown' ? 'of no known writer' : whole.by === 'session' ? "a session's" : 'his'} (${whole.how})` }
        : edit
          ? { by: 'owner', how: `his edit in his device's commit ${edit.commit} is in it ("${edit.sentence.slice(0, 60)}${edit.sentence.length > 60 ? '…' : ''}"); the comment as it stands: ${whole.by === 'unknown' ? 'of no known writer' : whole.by === 'session' ? "a session's" : 'his'} (${whole.how})` }
          : whole.by === 'session' ? (copiedFrom(c) ?? whole) : whole;
    const byLine: Record<number, Whose> = {};
    for (const l of lines) {
      const t = flat(l.text);
      byLine[l.index] = original.some((u) => u.includes(t)) ? { by: 'owner', how: 'in his original file' } : wrote((list) => list.some((u) => flat(u).includes(t)), (texts) => ops.fileOf(texts.findIndex((u) => u.includes(t))));
    }
    return { whose, lines: byLine };
  };
}

/**
 * The texts the sessions' ops kept under a study's notes folder hold (`ops*.json` in its batches and
 * its archive, at any depth): every string of each file, its whitespace made single, and which file
 * each came from.
 */
function sessionOpsTexts(dir: string): { texts: string[]; files: number; fileOf(i: number): string | undefined } {
  const texts: string[] = [];
  const from: string[] = [];
  let files = 0;
  const strings = (v: unknown, into: string[]): void => {
    if (typeof v === 'string') into.push(v.replace(/\s+/g, ' ').trim());
    else if (Array.isArray(v)) for (const x of v) strings(x, into);
    else if (v && typeof v === 'object') for (const x of Object.values(v)) strings(x, into);
  };
  const walk = (d: string): void => {
    let names: string[];
    try {
      names = readdirSync(d);
    } catch {
      return;
    }
    for (const n of names) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (/^ops[^/]*\.json$/.test(n)) {
        try {
          const got: string[] = [];
          strings(JSON.parse(readFileSync(p, 'utf8')), got);
          files++;
          for (const t of got) {
            texts.push(t);
            from.push(p.slice(dir.length + 1));
          }
        } catch {
          // A file that is no JSON holds no op.
        }
      }
    }
  };
  walk(dir);
  return { texts, files, fileOf: (i) => (i >= 0 ? from[i] : undefined) };
}

/** A comment's sentences of four words or more: what of his may stand inside a comment a session rewrote. */
function sentencesOf(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((x) => x.trim())
    .filter((x) => x.split(' ').length >= 4);
}

/** The comments' clickable lines checked against the three rules, side by side; `each` as each is done. */
async function checkClickables(o: Opened, list: readonly CommentAt[], each?: (done: number) => void): Promise<{ checks: CommentCheck[]; settings: string; missing: number; searches: () => string; counts: () => { cache: number; asked: number; note: string }; close: () => void }> {
  const nodes = num('nodes', CLICK_NODES);
  const look = await lookups();
  const cache = flags.has('sf-cache') ? { cacheDir: flags.get('sf-cache')! } : {};
  const size = flags.has('engines') ? { size: num('engines', 4) } : {};
  const E = createEngines({ engine: 'sf19', ...cache, ...size });
  const hard = createEngines({ engine: ENGINE, ...cache, ...size });
  const M = createMeasure(hard);
  useModel('23m');
  const elo = maiaEloFor(FILTER.ratings ?? []);
  // Maia answers one question at a time, and so does the measure (its own searches fill the cores).
  let tail: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const next = tail.then(fn, fn);
    tail = next.catch(() => undefined);
    return next;
  };
  const memo = new Map<string, Promise<unknown>>();
  const once = <T>(key: string, fn: () => Promise<T>): Promise<T> => {
    let got = memo.get(key) as Promise<T> | undefined;
    if (!got) memo.set(key, (got = fn()));
    return got;
  };
  const deps: Deps = {
    nodes,
    games: (fen) => once(`g|${fen}`, () => look.explorer(fen)),
    maia: (pos, before) => once(`m|${makeFen(pos.toSetup())}|${before.slice(-8).join('|')}`, () => serial(async () => (await askMaia(pos, elo, before)).moves.map((m) => ({ san: m.san, prob: m.prob })))),
    search: (a) => once(`s|${JSON.stringify([a.fen, a.nodes, a.lines ?? 1, a.moves ?? []])}`, () => E.search(a)),
    rate: (pos, before, ours) => once(`r|${makeFen(pos.toSetup())}|${ours}|${before.slice(-8).join('|')}`, () => serial(() => M.rate(pos, before, ours))),
  };
  let done = 0;
  const sf = () => ({ cached: E.counts().cached + hard.counts().cached, searched: E.counts().searched + hard.counts().searched });
  const games = () => look.counts().explorer;
  // A line a minute at most apart (§5.233): comments done, Stockfish's answers and the explorer's, each from the cache or asked.
  const tick = ticking(() => `clickables: ${done} of ${list.length} comment(s); Stockfish ${sf().cached} from --sf-cache, ${sf().searched} searched; explorer ${games().cache} from the cache, ${games().asked} asked`, note);
  const checks = await Promise.all(
    list.map(async (c) => {
      const start = startPosition(c.chapter)!;
      const trail: string[] = [];
      const pos = start.clone();
      for (const san of c.v.path.slice(0, -1)) {
        trail.push(makeFen(pos.toSetup()));
        pos.play(parseSan(pos, san)!);
      }
      trail.push(makeFen(pos.toSetup()));
      const check = await checkComment({ text: c.text, after: c.v.after, before: c.v.before, side: sideOf(c.chapter), trail, played: c.v.node.san, next: c.v.node.children.map((n) => n.san), ...(c.kept ? { kept: c.kept } : {}) }, deps);
      each?.(++done);
      return check;
    }),
  ).finally(() => tick.stop());
  const settings = settingsText({ engine: await E.name(), nodes, measure: await M.engine(), measureNodes: NODES, maiaElo: elo, explorer: look.sourceText });
  return {
    checks,
    settings,
    missing: look.missing().explorer.length,
    searches: () => `Stockfish: ${E.counts().searched + hard.counts().searched} search(es) run, ${E.counts().cached + hard.counts().cached} answered from --sf-cache; explorer requests ${look.stats().explorerRequests ?? 0}`,
    counts: () => ({ cache: sf().cached + games().cache, asked: sf().searched + games().asked, note: `Stockfish ${sf().cached} from --sf-cache and ${sf().searched} searched; explorer ${games().cache} from the cache and ${games().asked} asked` }),
    close: () => {
      look.close();
      E.quit();
      hard.quit();
    },
  };
}

/** A comment's subtree as the ledger names it: the chapter's lines cut at its depth (audit.json). */
function subtreeNamer(o: Opened): (c: CommentAt) => string {
  const state = notesOf(o).read(auditStatePath(o.sid)) === undefined ? undefined : stateOf(o);
  const trees = new Map<string, { path: string[]; line: string }[]>();
  return (c) => {
    const depth = state?.chapters[c.chapter.id]?.depth ?? 0;
    if (!depth) return '';
    if (!trees.has(c.chapter.id)) trees.set(c.chapter.id, subtreeCounts(c.chapter, depth).map((s) => ({ path: s.path, line: s.line })));
    const hit = trees.get(c.chapter.id)!.find((s) => s.path.every((san, i) => c.v.path[i] === san));
    return hit ? hit.line : '(above the subtrees)';
  };
}

/**
 * Every clickable line of a chapter, a subtree or the study against the owner's three rules
 * (rules.md section 4; PLAN.md §5.223). It reads: nothing of the study is written.
 */
async function clickablesCommand(): Promise<number> {
  const o = open();
  const list = comments(o).filter((c) => playedLines(c.text, c.v.after, c.v.before).some((p) => p.placed && p.sans.length));
  const since = flags.has('since') ? ` new or changed since ${flags.get('since')}` : '';
  note(`clickables: ${list.length} comment(s) with clickable lines${since}`);
  const every = list.length > 40 ? 10 : 1;
  const run = await checkClickables(o, list, (done) => {
    if (done % every === 0 || done === list.length) note(`clickables: ${done} of ${list.length} comment(s)`);
  });
  run.close();
  const whose = whoseOf(o);
  const subtree = subtreeNamer(o);
  const rows: SweepComment[] = list.map((c, i) => {
    const check = run.checks[i]!;
    const w = whose(c, check.lines.map((l) => ({ index: l.index, text: l.text })));
    return { cid: c.chapter.id, chapter: chapterName(c.chapter), subtree: subtree(c), line: lineOf(c.chapter, c.v.path), path: c.v.path, text: c.text, whose: w.whose, lineWhose: w.lines, check };
  });
  // The judge's word on each line, when its file was given (PLAN.md §5.226): whether a shown line is drilled instead.
  if (flags.has('judge')) {
    const judgeRows = jsonFiles<{ chapter: string; rows: JudgeRow[] }>('judge');
    list.forEach((c, i) => {
      const mine = judgeRows.filter((j) => j.chapter === c.chapter.id).flatMap((j) => j.rows);
      for (const place of linePlaces(c.text, c.v.path, c.v.after, c.v.before)) {
        const word = judgeWord(mine, place);
        const line = rows[i]!.check.lines.find((l) => l.index === place.index);
        if (word && line) line.judge = word;
      }
      for (const f of rows[i]!.check.findings) {
        if (f.kind !== 'ABSENT' || !f.san) continue;
        const r = mine.find((x) => x.stand === 'not in the chapter' && x.end && x.path.join(' ') === [...c.v.path, f.san].join(' '));
        if (r?.verdict) f.judge = shownVerdict(r);
      }
    });
  }
  const total = noCounts();
  for (const r of rows) count(total, r.check);
  say(`The clickable lines of ${list.length} comment(s)${since} against the owner's three rules (rules.md section 4), ${o.side.where}.`);
  say(run.settings);
  const shown = flags.has('findings') ? rows.filter((r) => r.check.findings.length) : rows;
  for (const r of shown) say(`\n${checkText(`${r.line}  (${r.chapter})  [${r.whose.by === 'owner' ? `HIS OWN: ${r.whose.how}` : r.whose.by === 'session' ? `a session's: ${r.whose.how}` : `whose: ${r.whose.how}`}]`, r.text, r.check)}`);
  say(`\n${countsText(total)}`);
  const asked = rows.reduce((n, r) => n + r.check.findings.filter((f) => f.asked).length, 0);
  if (asked) say(`${asked} of the MARK and WEAK findings are on a move the trainer may ask as the answer today (an unmarked move of ours in a line that starts with the opponent's move).`);
  if (run.missing) say(`NOT COMPLETE: the explorer's answer is missing for ${run.missing} position(s); their lines are NOT KNOWN, not judged (run without --offline).`);
  note(run.searches());
  const made = { study: o.sid, at: o.side.where, ...(o.side.rev ? {} : { commit: revParse(o.side.dir, 'HEAD')?.slice(0, 7) }), settings: run.settings.split('\n'), counts: total, asked, missing: run.missing };
  if (flags.has('out')) writeFileSync(flags.get('out')!, `${JSON.stringify({ ...made, comments: rows }, null, 1)}\n`);
  if (flags.has('md')) {
    const without = o.study.chapters.filter((c) => (!flags.has('chapter') || c === chapterOf(o)) && !rows.some((r) => r.cid === c.id)).map((c) => `"${chapterName(c)}"`);
    const title = flags.get('title') ?? `The clickable lines against the owner's three rules`;
    const intro = [
      `Every clickable line of the study's comments checked against the three rules of \`rules.md\` section 4 (the owner, 2026-11-28): a line shows a likely continuation (under 5% only when critical), the lines stand in order of importance, and a bad move of ours carries its mark. Made by \`node scripts/audit/audit.ts clickables\` (repworks PLAN.md §5.223) on the study as it stood at ${made.commit ?? o.side.where}; **nothing in the study was changed, and no review list was written.**`,
      '',
      countsText(total),
      ...(without.length ? ['', `No comment with a clickable line: ${without.join('; ')}.`] : []),
      ...(asked ? ['', `${asked} of the MARK and WEAK findings are on a move the trainer may ask as the answer today: an unmarked move of ours in a line that starts with the opponent's move.`] : []),
      ...(run.missing ? ['', `**NOT COMPLETE**: the explorer's answer is missing for ${run.missing} position(s); their lines are NOT KNOWN, not judged.`] : []),
      '',
      'Each comment below is given with its full line from move 1, whose text it is, its lines as they stand with what was found, and the lines as they should stand. A comment whose text is the owner\'s own (in his original file, or last changed by his device) is changed only as a proposal to him. CRITICAL is a judgement: such a line may stay, marked "look first", when the comment says why it is there.',
      ...(flags.has('out') ? ['', `The same as data, with every line's numbers: \`${basename(flags.get('out')!)}\` beside this file.`] : []),
    ];
    writeFileSync(flags.get('md')!, sweepReport({ title, intro, settings: run.settings, comments: rows }));
  }
  if (flags.has('out') || flags.has('md')) say(`wrote ${[flags.get('out'), flags.get('md')].filter(Boolean).join(' and ')}`);
  return RULE_KINDS.some((k) => total[k] > 0) || total['NOT KNOWN'] > 0 || run.missing ? 1 : 0;
}

async function lint(): Promise<number> {
  let found = 0;
  let standing = 0;
  // --stands names a CRITICAL the batch keeps (§5.238) by the commented move's line, or (§5.239) by the critical line from move 1: its
  // first move (the reply), or the whole line. Each one given is said to have matched, or not.
  const standsGiven = listOf('stands');
  const standsUsed = new Set<string>();
  const standsAt = (lines: readonly string[]) => {
    const hit = standsGiven.filter((x) => lines.some((l) => standsMatch([x], l)));
    for (const x of hit) standsUsed.add(x);
    return hit.length > 0;
  };
  const show = (where: string, items: { kind: string; text: string }[]) => {
    for (const i of items) {
      found++;
      say(`${i.kind}: ${i.text}\n     in ${where}`);
    }
  };
  if (flags.has('notes')) {
    let notes: { moves: string; text: string; chapter?: string; first?: boolean; summary?: string; priority?: string }[];
    try {
      notes = JSON.parse(readFileSync(flags.get('notes')!, 'utf8')) as typeof notes;
      if (!Array.isArray(notes) || !notes.every((n) => n && typeof n.moves === 'string' && typeof n.text === 'string' && (n.first === undefined || typeof n.first === 'boolean') && (n.summary === undefined || typeof n.summary === 'string') && (n.priority === undefined || ['high', 'medium', 'low'].includes(n.priority)))) throw new Error('not a list of { "moves", "text", "priority"?: "high" | "medium" | "low", "first"?: true, "summary"?: "…" }');
    } catch (e) {
      fail(`--notes ${flags.get('notes')}: ${e instanceof Error ? e.message : String(e)}`);
    }
    // A note that names a chapter from a FEN (an idea deck's card) is read from that chapter's start (§5.309): give the data repo and --study.
    const deckAt = plain[0] !== undefined && flags.has('study') && notes.some((n) => n.chapter !== undefined) ? open() : undefined;
    const chapterStart = (name: string | undefined) => {
      const c = name === undefined || !deckAt ? undefined : findChapter(deckAt.study.chapters, name);
      return c ? startPly(startPosition(c)) : 0;
    };
    for (const n of notes) {
      const from = chapterStart(n.chapter);
      if (from > 0 && !/^\s*1\.\s*[A-Za-z]/.test(n.moves)) {
        show(`the note at ${n.moves}`, [...positionWords(n.text, sansOf(n.moves), undefined, from), ...lintLength(n.text, 'note')]);
        if (n.summary) show(`the summary at ${n.moves}`, [...positionWords(n.summary, sansOf(n.moves), undefined, from), ...lintLength(n.summary, 'summary')]);
        continue;
      }
      if (!/^\s*1\.\s*[A-Za-z]/.test(n.moves)) show(`the note at ${n.moves}`, [{ kind: 'partial line', text: `"moves" must be the full line from move 1: ${n.moves}` }]);
      // A note's text and its summary are both shown under the position's line: one rule for both (positionWords, §5.233).
      show(`the note at ${n.moves}`, [...positionWords(n.text, sansOf(n.moves)), ...lintLength(n.text, 'note')]);
      if (n.summary) show(`the summary at ${n.moves}`, [...positionWords(n.summary, sansOf(n.moves)), ...lintLength(n.summary, 'summary')]);
    }
  }
  if (flags.has('list') || flags.has('since')) {
    const o = open();
    if (flags.has('list')) {
      const text = o.side.tree.read(`${reviewDir(o.sid)}${flags.get('list')}.json`) ?? fail(`no list ${flags.get('list')}`);
      const r = parseReviewList(text);
      if (!r.ok) fail(r.error);
      // An item's words sit at its position (`at`: an added part's first move, as the note was placed and the board goes) and
      // are read under the line the panel shows (its lead and part, an added part to its last move): either places a run (§5.296).
      // A chapter that starts from a FEN (an idea deck's) counts its moves from there (§5.309).
      const startOf = (cid: string) => {
        const c = o.study.chapters.find((x) => x.id === cid);
        return c ? startPly(startPosition(c)) : 0;
      };
      for (const item of r.list.items) if (item.text) show(`the list's item at ${item.lead} ${item.part}`, [...positionWords(item.text, item.at, sansOf(`${item.lead} ${item.part}`), startOf(item.cid)), ...lintLength(item.text, 'note')]);
      const summed = new Set<string>();
      for (const item of r.list.items) if (item.summary && !summed.has(item.summary)) {
        summed.add(item.summary);
        show(`the summary at ${item.lead} ${item.part}`, [...positionWords(item.summary, item.at, sansOf(`${item.lead} ${item.part}`), startOf(item.cid)), ...lintLength(item.summary, 'summary')]);
      }
      // The lines a summary names, against the chapter as it stands: its moves, and every line of its comments (one that starts with our move too) with all that leads to it.
      const inComments = new Map<string, Set<string>>();
      const bareLine = (sans: readonly string[]) => sans.map((x) => x.replace(/[+#!?]/g, '')).join(' ');
      const has = (cid: string, sans: readonly string[]) => {
        const c = o.study.chapters.find((x) => x.id === cid);
        if (!c) return false;
        if (nodeAtSans(c, sans)) return true;
        if (!inComments.has(cid)) {
          const all = new Set<string>();
          for (const v of visits(c)) for (const t of v.node.comments) for (const p of linePlaces(t, v.path, v.after, v.before)) for (let k = 1; k <= p.path.length; k++) all.add(bareLine(p.path.slice(0, k)));
          inComments.set(cid, all);
        }
        return inComments.get(cid)!.has(bareLine(sans));
      };
      show(`the list ${r.list.name}`, [...lintMarks(r.list.items), ...lintSize(r.list.items), ...lintSummaries(r.list.items), ...lintSummaryLines(r.list.items, has, sansOf, startOf)]);
      // The levels as written (§5.265): warnings, not counted, so a list made before them passes.
      for (const w of lintPriorities(r.list.items)) say(`warning, ${w.kind}: ${w.text}\n     in the list ${r.list.name}`);
    }
    if (flags.has('since')) {
      // Only what the batch wrote (§5.243): a comment it appended to keeps his part, which is his and not read.
      for (const c of comments(o)) {
        const own = blanked(c.text, c.kept);
        const prose = [...own.matchAll(/\(([^()]*)\)/g)].filter((m) => !/^\s*chapter\b/i.test(m[1]!) && !playedLines(c.text, c.v.after, c.v.before).some((p) => m.index >= p.line.from && m.index < p.line.to));
        show(`the comment at ${lineOf(c.chapter, c.v.path)}`, [...lintComment(own), ...prose.map((m) => ({ kind: 'parentheses that are no line', text: m[0] }))]);
        if (c.kept) say(`(the comment at ${lineOf(c.chapter, c.v.path)} keeps the text it had, ${c.kept.to - c.kept.from} characters: only what was written around it is read)`);
      }
      // The clickable lines' rules (rules.md section 4, PLAN.md §5.223): every comment the batch wrote or changed is held to them before the second reader sees it.
      const withLines = comments(o).filter((c) => playedLines(c.text, c.v.after, c.v.before).some((p) => p.placed && p.sans.length));
      if (withLines.length && !flags.has('cache')) {
        show(`${withLines.length} comment(s) with clickable lines, new or changed since ${flags.get('since')}`, [{ kind: 'NOT RUN', text: "the clickable lines' rules (likely lines, their order, the marks) were not checked: give --cache DIR [--sf-cache DIR], or run audit.ts clickables --since" }]);
      } else if (withLines.length) {
        note(`lint: the clickable lines of ${withLines.length} comment(s)`);
        const run = await checkClickables(o, withLines, (done) => {
          if (done % 10 === 0 || done === withLines.length) note(`lint: ${done} of ${withLines.length} comment(s)`);
        });
        run.close();
        withLines.forEach((c, i) => {
          const check = run.checks[i]!;
          // A line inside the text the comment had before is not the batch's (§5.243).
          const played = playedLines(c.text, c.v.after, c.v.before);
          const his = (f: { line?: number }) => c.kept !== undefined && f.line !== undefined && played[f.line] !== undefined && played[f.line]!.line.from >= c.kept.from && played[f.line]!.line.to <= c.kept.to;
          const mine = check.findings.filter((f) => f.kind !== 'ABSENT' && f.kind !== 'LATER' && f.kind !== 'WON' && !his(f));
          // Two winning moves at the fixed node count (§5.230): said, as no finding, and not counted.
          for (const f of check.findings.filter((x) => x.kind === 'WON')) say(`WON (not a finding): ${f.text}\n     in the comment at ${lineOf(c.chapter, c.v.path)}`);
          if (!mine.length) return;
          const stand = [...check.stand.map((x) => x.text), ...check.out.map((x) => `out: ${x.text}`)].join('  ');
          const where = lineOf(c.chapter, c.v.path);
          // A CRITICAL the batch keeps, named with --stands "<the comment's line>" or the critical line from move 1 (§5.238, §5.239): a judgement made, said, not counted.
          const namedOf = (f: { line?: number }) => standsAt(standsLines(c.text, c.v.path, c.v.after, c.v.before, f.line, (p) => lineOf(c.chapter, p)));
          const named = new Set(mine.filter((x) => x.kind === 'CRITICAL' && namedOf(x)));
          for (const f of named) {
            standing++;
            say(`CRITICAL, STANDS (named with --stands; the comment says why): ${f.text}\n     in the comment at ${where}`);
          }
          // The marked proof line of the same reply beside a kept critical line (§5.242): our natural move marked, and its refutation. Said, not counted.
          const criticalLines = [...named].flatMap((x) => (x.line === undefined ? [] : [x.line]));
          const proofs = new Set(criticalLines.length ? mine.filter((x) => x.kind === 'UNLIKELY' && x.line !== undefined && proofLine(c.text, c.v.path, c.v.after, c.v.before, x.line, criticalLines)) : []);
          for (const f of proofs) say(`PROOF LINE, STANDS (beside the critical line named with --stands, the same reply: a natural move marked, and its refutation): ${f.text}\n     in the comment at ${where}`);
          const left = mine.filter((x) => !named.has(x) && !proofs.has(x));
          if (!left.length) return;
          show(`the comment at ${where}`, left.map((f) => ({ kind: f.kind === 'CRITICAL' ? 'CRITICAL (a judgement: "look first", and the comment says why; one the batch keeps is named with --stands "<the comment\'s line>")' : f.kind, text: f.text })));
          if (!standsAsIs(check)) say(`     as the lines should stand: ${stand}`);
        });
        if (run.missing) show('the clickable lines', [{ kind: 'NOT COMPLETE', text: `the explorer's answer is missing for ${run.missing} position(s): their lines are NOT KNOWN, not judged (run without --offline)` }]);
      }
    }
  }
  const kept = standing ? ` ${standing} CRITICAL line(s) stand as named (--stands).` : '';
  const unmatched = standsGiven.filter((x) => !standsUsed.has(x));
  if (unmatched.length) say(`--stands matched no CRITICAL finding: ${unmatched.map((x) => `"${x}"`).join(', ')}. Give the commented move's line from move 1, or the critical line from move 1 (to its first move, or whole).`);
  say(found ? `\n${found} to look at: fix each, or say why it stands (the owner's own text is his).${kept}` : `Nothing found.${kept}`);
  return found ? 1 : 0;
}

/* ------------------------------------------------------------------ apply */

/** An `--ops` entry: a file, with its own base after the last `@` (`a.json@fba885db`, §5.258) unless the whole is a file's name. */
function opsEntry(entry: string): { file: string; base?: string } {
  const at = entry.lastIndexOf('@');
  if (at <= 0 || existsSync(entry)) return { file: entry };
  return { file: entry.slice(0, at), base: entry.slice(at + 1) };
}

/** The commits in `range` that changed any of `paths` (relative to the checkout), newest first. */
function commitsTouching(dir: string, range: string, paths: readonly string[]): CommitInfo[] {
  const out = git(dir, 'log', '--format=%x01%H%x00%s%x00%b%x00%an%x00', range, '--', ...paths);
  return out
    .split('\x01')
    .filter(Boolean)
    .map((rec) => {
      const [hash, subject, body, author] = rec.split('\x00');
      return { hash: hash!.trim(), subject: subject ?? '', body: body ?? '', author: (author ?? '').trim(), files: [] };
    });
}

/**
 * Moves the ops add that stand at the same line in another chapter of the data repo and are his there, with no record of a
 * copy (PLAN.md §5.309): named, never guessed at. They read as this session's until the ops say so with `copied`.
 */
function unstatedCopies(o: Opened, before: readonly Chapter[], after: readonly Chapter[], records: readonly CopyRecord[]): void {
  const others = [{ sid: o.sid, name: o.study.meta.name, chapters: o.study.chapters }, ...otherStudies(o).map((x) => ({ sid: x.id, name: x.name, chapters: x.chapters }))];
  const words: string[] = [];
  for (const c of after) {
    const was = before.find((x) => x.id === c.id);
    const own = records.filter((r) => r.into === c.id);
    const added = [...visits(c)].filter((v) => !(was && nodeAtSans(was, v.path)) && !own.some((r) => sourcePath(r, v.path) !== undefined));
    if (added.length < 3) continue;
    for (const s of others) for (const x of s.chapters) {
      if (x.id === c.id || sideOf(x) !== sideOf(c)) continue;
      const there = added.filter((v) => nodeAtSans(x, v.path));
      if (there.length < 3) continue;
      const oX: Opened = { ...o, sid: s.sid, study: { ...o.study, meta: { ...o.study.meta, id: s.sid, name: s.name }, chapters: s.chapters } };
      const who = whoseMoveOf(oX, maybeState(oX), x);
      const his = there.filter((v) => who.of(v.path).his?.startsWith('his own move'));
      if (his.length >= 3) words.push(`${his.length} of the ${added.length} move(s) added to ${chapterName(c)} are his in ${s.name}, "${chapterName(x)}" (${s.sid}/${x.id}), the first ${lineOf(x, his[0]!.path)}`);
    }
  }
  if (words.length) say(`\nCOPIED? ${words.join('; ')}. If the lines were copied from there, say so in the ops ("copied": [{ "from": "<study id>/<chapter id>@<commit>", "at": "<the line to and with the first move copied>" }]), or now with audit.ts copied: without it they read as this session's (PLAN.md §5.309).`);
}

/** `copied`: a copy made before it was recorded, kept in audit.json (--from), or the records a chapter has and whose their moves read (PLAN.md §5.309). */
function copiedCommand(): number {
  const o = open();
  if (o.side.rev) fail('copied writes audit.json in the checkout: give the folder');
  if (flags.has('from')) {
    const into = chapterOf(o);
    const below = flags.has('below');
    const spec: CopySpec = { from: need('from'), ...(flags.has('at') ? { at: flags.get('at')! } : {}), ...(flags.has('to') ? { to: flags.get('to')! } : {}), ...(below ? { below: true as const } : {}) };
    if (!copyRef(spec.from, o.sid)?.rev) fail('copied --from: name the commit the lines were copied at, "<study id>/<chapter id>@<commit>" (the source as it stood then; it may be changed or gone now)');
    keepCopies(o, copyRecords(o, [{ into, spec, ...(flags.has('by') ? { by: flags.get('by')! } : {}) }], 'HEAD'), flags.has('dry-run'));
  }
  const only = flags.has('chapter') ? chapterOf(o) : undefined;
  const state = stateOf(o);
  const list = (state.copied ?? []).filter((r) => !only || r.into === only.id);
  if (!list.length) say(`No copy recorded${only ? ` into ${chapterName(only)}` : ''} in ${auditStatePath(o.sid)}.`);
  for (const chapter of o.study.chapters) {
    const mine = list.filter((r) => r.into === chapter.id);
    if (!mine.length) continue;
    const who = whoseMoveOf(o, state, chapter);
    const plainWho = whoseMoveOf(o, { ...state, copied: [] }, chapter);
    for (const r of mine) {
      const sources = copySourcesOf(o, { ...state, copied: [r] }, chapter);
      const covered = [...visits(chapter)].filter((v) => sources.some((x) => x.path(v.path)));
      const ours = covered.filter((v) => v.ours);
      const count = (w: typeof who, vs: typeof covered) => vs.filter((v) => w.of(v.path).his !== undefined).length;
      say(`${chapterName(chapter)} (${chapter.id}): ${copyText(r)}`);
      say(`  ${covered.length} move(s) of the chapter stand in the source, ${ours.length} of them ours: ${count(who, covered)} read as his (${count(who, ours)} ours), ${count(plainWho, covered)} (${count(plainWho, ours)}) without the record.`);
      if (flags.has('all')) for (const v of ours) say(`    ${lineOf(chapter, v.path)}: ${who.of(v.path).his ?? who.of(v.path).writer ?? '-'}`);
    }
  }
  return 0;
}

/**
 * A chapter marked as an archive in audit.json, or taken off it (PLAN.md §5.310; the batch trials-merge-2026-12-22: `status`
 * named two records for pass 2, and a subtree state "closed" would have printed them as audited). Without --chapter, the
 * study's archives. Which chapters are records is the owner's to say.
 */
function archiveCommand(): number {
  const o = open();
  if (o.side.rev) fail('archive writes audit.json in the checkout: give the folder');
  const state = stateOf(o);
  if (flags.has('chapter')) {
    const c = chapterOf(o);
    const off = flags.has('off');
    const name = `${chapterName(c)} (${c.id})`;
    if (isArchive(state, c.id) !== off) say(`${name} is ${off ? 'no archive' : 'an archive already'}: nothing changed.`);
    else {
      const { archive: _, ...rest } = state.chapters[c.id] ?? { depth: 0 };
      const made: AuditState = { ...state, chapters: { ...state.chapters, [c.id]: off ? rest : { ...rest, archive: true } } };
      if (!flags.has('dry-run')) writeFileSync(join(o.side.dir, auditStatePath(o.sid)), auditStateText(made));
      say(`${flags.has('dry-run') ? 'Dry run: would write' : 'Wrote'} ${auditStatePath(o.sid)}: ${name} ${off ? 'is audited again: status and the ledger name what is left of it' : 'is an archive: a record, not audited; status and the ledger leave it out, check reads it for whole files only'}.${flags.has('dry-run') ? '' : ' Commit it, and run audit.ts ledger where the study has one.'}`);
      return 0;
    }
  } else if (flags.has('off')) fail('archive --off: name the chapter, --chapter C');
  const list = o.study.chapters.filter((c) => isArchive(state, c.id));
  say(list.length ? `Archives of ${o.study.meta.name}, each a record, not audited: ${list.map((c) => `${chapterName(c)} (${c.id})`).join(', ')}` : `${o.study.meta.name} has no archive.`);
  return 0;
}

function apply(): number {
  const o = open();
  if (o.side.rev) fail('apply writes into the checkout: give the folder, and the commit the ops were written against as --base');
  const dir = o.side.dir;
  // One session writes to a study at a time: a dry run reads, the real one needs this checkout's lock.
  if (!flags.has('dry-run')) {
    const held = heldHere(dir, o.sid, Date.now());
    if (!held.ok) fail(`REFUSED: ${held.why}`);
    if (held.scratch) say(`A scratch clone of ${held.scratch.from}: written here only, nothing reaches the study from this folder (§5.236).`);
  }
  // Several files, comma-separated (§5.233): batches prepared on one base (pass 1's ops, then the answers' ops), applied in the
  // order given onto that base and merged with HEAD once, so none has to wait for the other's commit.
  need('ops');
  const entries = listOf('ops').map(opsEntry);
  const files = entries.map((e) => e.file);
  const readOps = (f: string): Ops[] => {
    const raw = JSON.parse(readFileSync(f, 'utf8')) as Ops | Ops[];
    return Array.isArray(raw) ? raw : [raw];
  };
  const batches = files.flatMap(readOps);
  const head = revParse(dir, 'HEAD') ?? fail(`${dir} is not a git checkout`);
  // A base per file (§5.258): `merge-2026-12-06` had four batches made on four bases. Each file's chapters must have no commit
  // since its own base, by his device or a session; then the chapter at its base is the chapter at HEAD, and every file is
  // applied on HEAD, in the order given. One that has is refused with the commits named: those batches are made again on
  // the chapter as it stands (no three-way merge across bases here).
  if (entries.some((e) => e.base !== undefined)) {
    const fallback = flags.get('base') ?? 'HEAD';
    const sinceBase: string[] = [];
    for (const e of entries) {
      const name = e.base ?? fallback;
      const rev = revParse(dir, name) ?? fail(`no commit ${name} in ${dir} (the base of ${e.file})`);
      if (!tryGit(dir, 'merge-base', '--is-ancestor', rev, head).ok) fail(`the base ${rev.slice(0, 7)} of ${e.file} is not an ancestor of HEAD ${head.slice(0, 7)}`);
      const atBase = openSide(`${dir}@${rev}`)!;
      const chapters = readStudy(atBase.tree, atBase.where, o.sid).chapters;
      const paths = [...new Set(readOps(e.file).map((ops) => findChapter(chapters, ops.chapter)?.id).filter((id): id is string => id !== undefined))].map((id) => chapterPath(o.sid, id));
      const touched = paths.length ? commitsTouching(dir, `${rev}..${head}`, paths) : [];
      say(`${e.file}: base ${rev.slice(0, 7)}, ${paths.length} chapter file(s); ${touched.length ? `${touched.length} commit(s) to them since` : 'no commit to them since'}`);
      if (touched.length) sinceBase.push(`${e.file} (base ${rev.slice(0, 7)}): ${paths.join(', ')} changed since by\n${touched.map((c) => `    ${c.hash.slice(0, 7)}  ${isSessionCommit(c) ? 'a session' : 'his device'}  ${c.subject}`).join('\n')}`);
    }
    if (sinceBase.length) fail(`REFUSED: ${sinceBase.length} ops file(s) touch a chapter that has a commit since that file's base (PLAN.md §5.258):\n  ${sinceBase.join('\n  ')}\nNothing written. Make those ops again on the chapter as it stands (HEAD), or apply them on their own with --base and the three-way merge of §5.233 (--ops FILE --base REV) where the commit since is his.`);
    say(`${entries.length} ops file(s), each on its own base, their chapters untouched since: applied on HEAD ${head.slice(0, 7)} in this order: ${files.join(', ')}`);
    flags.set('base', head);
  } else if (files.length > 1) say(`${files.length} ops files on one base, applied in this order: ${files.join(', ')}`);
  const baseRev = revParse(dir, flags.get('base') ?? 'HEAD') ?? fail(`no commit ${flags.get('base')} in ${dir}`);
  try {
    git(dir, 'merge-base', '--is-ancestor', baseRev, head);
  } catch {
    fail(`the base ${baseRev.slice(0, 7)} is not an ancestor of HEAD ${head.slice(0, 7)}`);
  }
  // A base behind the session's own later commit would have that commit's changes read as the owner's, and the batch built without them.
  const own = behind(commitsOf(dir, `${baseRev}..${head}`, o.sid), o.sid);
  if (own.length) {
    fail(`REFUSED: the base ${baseRev.slice(0, 7)} is behind the session's own commit(s) to this study:\n${own.map((c) => `  ${c.hash.slice(0, 7)}  ${c.subject}`).join('\n')}\nTheir changes would be read as the owner's and the batch built without them. Use --base ${own[0]!.hash.slice(0, 7)} (the latest of them) or later; if they are this batch's own unpushed commits, reset them first (git reset --soft ${baseRev.slice(0, 7)}). Two batches prepared on this one base (pass 1's ops and the answers'): reset the first one's commit and apply both at once, --ops first.json,second.json --base ${baseRev.slice(0, 7)}.`);
  }
  const his = commitsOf(dir, `${baseRev}..${head}`, o.sid);
  if (his.length) say(`Read as the owner's edits since the base (${his.length} commit(s) to the study, none a session's): ${his.slice(0, 5).map((c) => `${c.hash.slice(0, 7)} "${c.subject}"`).join(', ')}${his.length > 5 ? ', …' : ''}. One of them yours? Then stop: a session's commit starts with "session:".`);
  const baseSide = openSide(`${dir}@${baseRev}`)!;
  const headSide = openSide(`${dir}@${head}`)!;
  const baseStudy = readStudy(baseSide.tree, baseSide.where, o.sid);
  const theirs = readStudy(headSide.tree, headSide.where, o.sid);
  const errors: string[] = [];
  const copies: { into: string; spec: CopySpec; by: string }[] = [];
  const result = new Map<string, Chapter>(theirs.chapters.map((c) => [c.id, c]));
  // Every entry for one chapter applied in order onto the base's chapter (before, a second entry started again from the base and
  // its result replaced the first's), then one three-way merge with HEAD.
  const mine = new Map<string, { base: Chapter; now: Chapter; theirs: Chapter }>();
  for (const ops of batches) {
    const mineOf = findChapter(baseStudy.chapters, ops.chapter);
    const theirsOf = mineOf && theirs.chapters.find((c) => c.id === mineOf.id);
    if (!mineOf || !theirsOf) {
      errors.push(`no chapter "${ops.chapter}" in the study at the base and now`);
      continue;
    }
    const was = mine.get(mineOf.id) ?? { base: mineOf, now: mineOf, theirs: theirsOf };
    const applied = applyOps(was.now, ops);
    say(`== ${chapterName(mineOf)} (${mineOf.id}): ${applied.log.length} change(s)${mine.has(mineOf.id) ? ' (after the ops before it)' : ''}`);
    for (const l of applied.log) say(`  ${l}`);
    if (applied.errors.length) {
      errors.push(...applied.errors.map((e) => `${chapterName(mineOf)}: ${e}`));
      continue;
    }
    mine.set(mineOf.id, { ...was, now: applied.chapter });
    for (const spec of ops.copied ?? []) copies.push({ into: mineOf.id, spec, by: `apply ${files.map((f) => basename(f)).join(', ')}` });
  }
  for (const [, m] of mine) {
    if (chapterFileText(m.theirs) !== theirs.texts.get(m.theirs.id)) note(`note: ${chapterName(m.theirs)} is not in the app's own layout: the whole file is rewritten`);
    const merged = merge3(m.base, m.now, m.theirs);
    for (const c of merged.carried) say(`  carried: ${c}`);
    for (const c of merged.conflicts) say(`  CONFLICT: ${c}`);
    result.set(merged.chapter.id, merged.chapter);
  }
  if (errors.length) {
    say(`\nNOTHING WRITTEN: ${errors.length} error(s)`);
    for (const e of errors) say(`  ${e}`);
    return 1;
  }
  const all = theirs.chapters.map((c) => result.get(c.id)!);
  // A note whose position the ops remove (§5.242): the line it ends would end on the opponent's move, its note dropped without a
  // word. Refused unless the batch means it (--drop-notes): keep the reply the note leads to, or cut the note's line too.
  // Notes into the data repo's other studies are read there (the batch polish-h2-2026-12-16), never dropped or rewritten here.
  // Only the repertoire studies of the side (noteChapters): a position that goes on only in a reference study (an old compare
  // study) leads nowhere the app drills (the batch h2-sidelines-2026-12-18). A note whose named line of this study the ops
  // take away while its position goes on in another repertoire study (`away`) is refused the same way: its line is gone.
  const elsewhereChapters = noteChapters(o);
  const notesBefore = transposeNotes(theirs.chapters, false, elsewhereChapters);
  const deadBefore = new Set([...notesBefore.dead, ...notesBefore.stale.filter((n) => n.away)].map((n) => `${n.chapter}|${n.line}`));
  const notesAfter = transposeNotes(all, false, elsewhereChapters);
  const lost = [...notesAfter.dead, ...notesAfter.stale.filter((n) => n.away)].filter((n) => !deadBefore.has(`${n.chapter}|${n.line}`));
  if (lost.length && !flags.has('drop-notes')) {
    say(`\nNOTHING WRITTEN: the ops remove the position ${lost.length} "transposes to" note(s) lead to (or the line of this study a note names, its position going on only in another study); each would be dropped and its line end on the opponent's move, or lead out of this study:`);
    for (const n of lost) say(`  ${n.line} (${n.chapter}): "${n.was}"${n.away ? `: its line is gone from this study, and its position goes on only in another study (it would become "${n.now}")` : ''}`);
    say('Keep the reply the note leads to (judge says KEPT FOR A NOTE), or cut the note\'s line too in the ops; --drop-notes drops the notes as before (one whose position goes on in another repertoire study of the side is rewritten to lead there).');
    return 1;
  }
  // An order that met what the ops take out by position alone, with no note (PLAN.md §5.289, the batch h4-deep-2026-12-16:
  // decision 1 moved 7. g4 c6's subtree under 6. g4 for 6... c6 7. g4 O-O, decision 2 cut 6. g4, and no line named it).
  // Refused as a dropped note is: its line would end where nothing goes on.
  const orphaned = newOrphans(theirs.chapters, all);
  if (orphaned.length && !flags.has('drop-notes')) {
    say(`\nNOTHING WRITTEN: the ops take away what ${orphaned.length} line(s) met by position (their end, with no note, went on elsewhere and now goes on nowhere):`);
    for (const n of orphaned) say(`  ${n.line} (${n.chapter})`);
    say('Grow the later decision with --after the earlier one (it moves such a subtree whole to that line), or give the line its subtree in the ops; --drop-notes leaves them ending there.');
    return 1;
  }
  // A branch of a choice the ops take out while its position stays (§5.284): alternatives are the owner's, and a batch never
  // removes one or merges it into a comment. Refused unless his word is behind it (--drop-alternatives).
  const branches = lostBranches(theirs.chapters, all);
  if (branches.length && !flags.has('drop-alternatives')) {
    say(`\nNOTHING WRITTEN: the ops take ${branches.length} branch(es) out of a choice (two moves of ours at one node, PLAN.md §5.283) while the position stays; an alternative is never removed or merged into a comment by a batch (§5.284):`);
    for (const b of branches) say(`  ${b.move} (${b.main ? 'the main move' : 'an alternative'}) after ${b.line || 'the start'} (${b.chapter})`);
    say('Keep the branch in the ops; --drop-alternatives takes it out where the owner decided so (his word in the batch\'s report).');
    return 1;
  }
  // ENGINE ONLY moves the ops bring in (his rule of 2026-12-16): a warning in a repertoire study, from the calls.json beside
  // each ops file (a grow folder) and the study's batch folders.
  if (theirs.meta?.kind !== 'reference') {
    const calls = [...files.flatMap((f) => [join(dirname(f), 'calls.json'), join(dirname(f), 'calls.json.gz')].filter((x) => existsSync(x)).flatMap(engineCallsOf)), ...engineCallsUnder([join(dir, 'notes', o.sid, 'batches')])];
    const had = new Set(engineMovesIn(theirs.chapters, calls).map((c) => `${c.at}|${c.move}`));
    const brought = engineMovesIn(all, calls).filter((c) => c.flag === 'ENGINE ONLY' && !had.has(`${c.at}|${c.move}`));
    if (brought.length) {
      say(`\nWARNING: the ops bring ${brought.length} ENGINE ONLY move(s) into the repertoire (resting on the engines alone; his rule of 2026-12-16: acceptable in a trial, never in the repertoire unless explored deeply or the line is sharp):`);
      for (const c of brought) say(`  ${c.at} (${c.chapter}): ${c.move}, from ${relative(dir, c.file)}`);
    }
  }
  // Only the chapters the ops name are written (the batch h2-apply-2026-12-16: ops naming H2 alone also wrote H1, a chapter he
  // paused whole, and pointed two of H2's notes into it). A note's home is a place not paused, then its own chapter (`best`).
  const named = new Set(mine.keys());
  const unnamed = new Set(all.map((c) => c.id).filter((id) => !named.has(id)));
  const pausedNow = pausedPlaces(o, all);
  const findingKey = (n: { chapter: string; line: string; now?: string }) => `${n.chapter}|${n.line}|${n.now ?? ''}`;
  const outsideBefore = transposeNotes(theirs.chapters, false, elsewhereChapters, { paused: pausedPlaces(o, theirs.chapters), only: unnamed });
  const had = new Set([...outsideBefore.stale, ...outsideBefore.dead].map(findingKey));
  const outside = transposeNotes(all, false, elsewhereChapters, { paused: pausedNow, only: unnamed });
  const touched = [...outside.stale, ...outside.dead].filter((n) => !had.has(findingKey(n)));
  if (touched.length) {
    say(`\nNOTHING WRITTEN: the ops would change ${touched.length} "transposes to" note(s) in chapters they do not name, and apply writes only the chapters its ops name:`);
    for (const n of touched) say(`  ${n.line} (${n.chapter}): "${n.was}"${n.now ? ` would become "${n.now}"` : ' would lead nowhere'}`);
    say('Name each such chapter in the ops (an entry with only "chapter" changes nothing else in it), or change the ops so those notes still hold.');
    return 1;
  }
  // Where the lines came from (§5.309), read against the chapters as they are to be written: a source that is not there stops the batch.
  const records = copyRecords(o, copies.map((c) => ({ ...c, into: all.find((x) => x.id === c.into)! })), baseRev);
  const notes = transposeNotes(all, true, elsewhereChapters, { paused: pausedNow, only: named });
  if (notes.elsewhere) say(`  ${notes.elsewhere} note(s) into another study of the data repo left as they stand`);
  for (const n of notes.stale) say(`  note rewritten at ${n.line} (${n.chapter}): ${n.now}${n.away ? ' (its line is gone from this study; it leads into another study now: --drop-notes)' : ''}`);
  for (const n of notes.dead) say(`  note dropped at ${n.line} (${n.chapter}): its position continues nowhere now`);
  let written = 0;
  for (const c of all) {
    if (!named.has(c.id)) continue;
    const text = chapterFileText(c);
    const reread = parseChapterFile(text, c.id);
    if (!reread.ok || reread.notes.length || chapterFileText(reread.chapter) !== text) fail(`${chapterName(c)}: what would be written does not read back the same; nothing written`);
    const path = join(dir, chapterPath(o.sid, c.id));
    if (text === theirs.texts.get(c.id)) continue;
    written++;
    if (!flags.has('dry-run')) {
      if (existsSync(path) && readFileSync(path, 'utf8') !== theirs.texts.get(c.id)) note(`note: ${chapterPath(o.sid, c.id)} had uncommitted changes, now replaced`);
      writeFileSync(path, text);
    }
  }
  keepCopies(o, records, flags.has('dry-run'));
  unstatedCopies(o, theirs.chapters, all.filter((c) => named.has(c.id)), [...(maybeState(o)?.copied ?? []), ...records]);
  // What led into a position the ops take away (§5.296, the batch h2-sidelines-2026-12-18's deps.ts): a comment's line, a
  // line end or a note whose position the study went on from before and goes on from nowhere now (another study holding a
  // copy is said, never read as the study's own). Named, not refused: a comment's line may rightly end there; each is the
  // batch's to read (check --base <rev> names them again).
  const nowhere = wentNowhere(theirs.chapters, all, elsewhereChapters);
  if (nowhere.length) {
    const places = wentNowhereTexts(nowhere);
    say(`\nWENT NOWHERE: ${places.length} place(s) of the study lead into a position that went on in it before the ops and goes on nowhere in it now (where another repertoire study of the side goes on from it, said beside it):`);
    for (const w of places) say(`  ${w}`);
  }
  say(`\n${flags.has('dry-run') ? 'Dry run: would write' : 'Wrote'} ${written} chapter file(s) (base ${baseRev.slice(0, 7)}, the owner's side ${head.slice(0, 7)}). Next: audit.ts check${nowhere.length ? ` --base ${head.slice(0, 7)}` : ''}, then scripts/validate-data.ts.`);
  return 0;
}

/* ------------------------------------------------------------------ scan, rep, close-calls, add-chapters */

function scan(): number {
  const dir = plain[0] ?? fail('a checkout is needed');
  let since = flags.get('since');
  if (since === undefined) {
    try {
      since = git(dir, 'rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}').trim();
    } catch {
      since = 'origin/main';
    }
  }
  if (revParse(dir, since) === undefined) fail(`no commit ${since} in ${dir}: give --since`);
  const list = (...a: string[]) => git(dir, ...a).split('\n').map((f) => f.trim()).filter(Boolean);
  const files = [...new Set([...list('diff', '--name-only', '--diff-filter=d', `${since}..HEAD`), ...list('diff', '--name-only', '--diff-filter=d', 'HEAD'), ...list('ls-files', '--others', '--exclude-standard')])];
  let stopped = 0;
  let warned = 0;
  for (const f of files) {
    const path = join(dir, f);
    if (!existsSync(path)) continue;
    const text = readFileSync(path, 'utf8');
    if (text.includes('\0')) continue;
    for (const x of scanText(text)) {
      if (stops(x)) stopped++;
      else warned++;
      say(`${stops(x) ? 'STOP' : 'warn'}  ${x.kind}  ${f}:${x.line}  ${x.what}`);
    }
  }
  say(`${files.length} file(s) that a push would carry (since ${since}): ${stopped} to stop for, ${warned} warning(s).`);
  return stopped ? 1 : 0;
}

async function rep(): Promise<number> {
  const o = open();
  // The same repertoire the deck check reads: audit.json's deck.chapters when it names some (a study without audit.json: every chapter).
  const ids = maybeState(o)?.deck?.chapters;
  const unknown = ids ? unknownChapters(o, ids) : [];
  if (unknown.length) fail(`audit.json's deck.chapters names ${unknown.join(', ')}, which the study does not have`);
  const look = await lookups();
  const made = await repText(o, look, ids);
  look.close();
  writeFileSync(need('out'), made.text);
  say(`wrote ${flags.get('out')}${ids ? ` (${ids.join(', ')} alone, deck.chapters; ${made.stubs} move order(s) they only note added with their shares)` : ''}${made.missing ? `; NOT COMPLETE: ${made.missing} move(s)${ids ? ' or line end(s)' : ''} have no share (the explorer's answer is missing: run without --offline)` : ''}`);
  return made.missing ? 1 : 0;
}

async function closeCallsCommand(): Promise<number> {
  const o = open();
  const chapter = chapterOf(o);
  dropStale(o, need('cache'));
  const look = await lookups();
  const want = closeCallPositions(chapter);
  note(`close calls: ${want.explorer.length} positions' games and ChessDB moves`);
  const ex = await fetchGames(look, want.explorer);
  const side = sideOf(chapter);
  const oursFens = want.chessdb.filter((fen) => fen.split(' ')[1] === (side === 'white' ? 'w' : 'b') || true);
  const cdb = await fetchAll<ChessdbAnswer>(oursFens, (f) => look.chessdb(f), 'ChessDB');
  const cc = closeCalls(chapter, (f) => ex.get(f), (f) => cdb.get(f), { ratings: look.source.kind === 'lichess' });
  const flagged = cc.decisions.filter((d) => d.flags.length).sort((a, b) => b.reach - a.reach);
  // A flag that rests on ChessDB's eval says when that eval is shallow (rules.md §2): its stored line there.
  if (!flags.has('offline')) {
    for (const d of flagged.filter((x) => x.flags.some((f) => /ChessDB/.test(f)))) {
      const at = nodeAtSans(chapter, d.path.slice(0, -1));
      const stored = at && (await look.chessdbLine(makeFen(at.pos.toSetup())));
      if (stored && stored.depth < SHALLOW_PLIES) d.flags.push(`ChessDB's stored line here is ${stored.depth} plies: SHALLOW. Explore on demand before deciding on its eval (audit.ts chessdb --moves "${lineOf(chapter, d.path.slice(0, -1))}").`);
    }
  }
  look.close();
  if (flags.has('out')) writeFileSync(flags.get('out')!, `${JSON.stringify(cc, null, 1)}\n`);
  say(`Games: ${look.sourceText}.`);
  say(`${chapterName(chapter)}: ${cc.decisions.length} moves of ours, ${flagged.length} flagged. Win rates are the games' own (${look.source.kind === 'lichess' ? 'ratings shown' : `ratings ${NO_RATINGS}`}); Practical settles each flag.`);
  for (const d of flagged) say(`\n${d.line}  [reached ${oneIn(d.reach)}, ${d.total} games]\n   ${d.flags.join('\n   ')}`);
  say(`\nCritical replies (10%+ of the games, and we score under 45% or ChessDB gives us 0.00 or less): ${cc.critical.length}`);
  for (const c of cc.critical.slice(0, 40)) say(`   ${c.line}  [${oneIn(c.reach)}] ${c.text}`);
  say(`\nLine ends without a "transposes to" note: ${cc.ends.length}; the most reached:`);
  for (const e of cc.ends.slice(0, 15)) say(`   ${oneIn(e.reach).padStart(12)}  ${e.line}`);
  if (cc.unknown.length) say(`\nNOT COMPLETE: no answer for ${cc.unknown.length} position(s) (run without --offline).`);
  if (flags.has('practical')) {
    const positions = flagged.map((d) => ({ moves: lineOf(chapter, d.path.slice(0, -1)), candidates: [d.ours.san, ...d.others.filter((a) => d.flags.some((f) => f.includes(` ${a.san} `))).map((a) => a.san)], label: d.line }));
    writeFileSync(flags.get('practical')!, `${JSON.stringify(positions, null, 1)}\n`);
    say(`wrote ${flags.get('practical')}: ${positions.length} positions for scripts/practical.ts --positions (our move first).`);
  }
  return cc.unknown.length ? 1 : 0;
}

function addChapters(): number {
  const o = open();
  if (o.side.rev) fail('add-chapters writes into the checkout: give the folder');
  const names = flags.has('names') ? flags.get('names')!.split(',').map((s) => s.trim().toLowerCase()) : undefined;
  const taken = new Set<string>(o.study.chapters.map((c) => c.id));
  const rnd = () => randomInt(0, 1 << 30) / (1 << 30);
  let k = 0;
  const added: string[] = [];
  const made: Chapter[] = [];
  const files: { path: string; text: string }[] = [];
  const meta = { ...o.study.meta, chapters: [...o.study.meta.chapters] };
  const orientation = o.study.chapters[0] ? header(o.study.chapters[0], 'Orientation') ?? 'white' : 'white';
  for (const g of parseGames(readFileSync(need('from'), 'utf8'), () => `new${k++}`)) {
    if (!g.ok) fail(`a game of ${flags.get('from')} can't be read: ${g.reason}`);
    const name = header(g.chapter, 'ChapterName') ?? header(g.chapter, 'Event') ?? '';
    if (names && !names.includes(name.trim().toLowerCase())) continue;
    if (g.notes.length) fail(`${name}: the file has moves the app would cut or respell (${g.notes.length}); fix the file first`);
    if (o.study.chapters.some((c) => chapterName(c).trim().toLowerCase() === name.trim().toLowerCase())) fail(`the study already has a chapter named "${name}"`);
    const id = freshId(rnd, taken);
    taken.add(id);
    const fen = header(g.chapter, 'FEN');
    const own: [string, string][] = [['Event', `${meta.name}: ${name}`], ['Site', '?'], ['Date', '????.??.??'], ['Round', '?'], ['White', '?'], ['Black', '?'], ['Result', '*'], ['StudyName', meta.name], ['ChapterName', name], ['Orientation', header(g.chapter, 'Orientation') ?? orientation], ...(fen ? ([['FEN', fen], ['SetUp', '1']] as [string, string][]) : [])];
    // Every other header of the source chapter goes with it: an idea deck's IdeaKind, IdeaQuestion, IdeaSource, IdeaRule and
    // IdeaRuleNo above all, without which a card is a plain chapter (h2-ideas-2026-12-18 to deck-h2-2026-12-19).
    const headers: [string, string][] = [...own, ...g.chapter.headers.filter(([k]) => !own.some(([o]) => o === k))];
    const root: RootNode = g.chapter.root;
    files.push({ path: join(o.side.dir, chapterPath(o.sid, id)), text: chapterFileText({ id, headers, root }) });
    meta.chapters.push(id);
    made.push({ id, headers, root });
    added.push(`${id}  ${name}  (${[...visits({ id, headers, root })].length} moves)`);
  }
  if (!added.length) fail('no game of the file was added (check --names)');
  if (flags.has('copied') && made.length !== 1) fail(`--copied names the chapter one game was copied from; this adds ${made.length}: --names for one at a time`);
  const records = flags.has('copied') ? copyRecords(o, [{ into: made[0]!, spec: { from: flags.get('copied')!, ...(flags.has('copied-at') ? { at: flags.get('copied-at')! } : {}) }, by: 'add-chapters' }], 'HEAD') : [];
  // Written once every game was read (deck-h2-2026-12-19: a game refused left the files before it behind).
  for (const f of files) writeFileSync(f.path, f.text);
  writeFileSync(join(o.side.dir, `studies/${o.sid}/study.json`), writeStudyMeta(meta));
  keepCopies(o, records, false);
  say(`${added.length} chapter(s) added to ${meta.name}:\n${added.join('\n')}\nAdd each to notes/${o.sid}/audit.json's chapters, then audit.ts check and scripts/validate-data.ts.`);
  return 0;
}

/** The caches between sessions: the store's records into a cache folder, or cache folders' records into the store. */
/** The engine builds this checkout runs (engine.ts `buildOf`): the repo's two, and STOCKFISH's when it names one. */
function localBuilds(): string[] {
  const kinds: EngineKind[] = ['sf19', 'lite18', ...(process.env['STOCKFISH'] ? (['native'] as const) : [])];
  return kinds.flatMap((k) => {
    try {
      return [buildOf(k)];
    } catch (e) {
      note(`${k}: ${e instanceof Error ? e.message : String(e)}: its answers are not pulled`);
      return [];
    }
  });
}

/** A flag's folders, comma-separated, "~" expanded; a folder that does not exist (or a "~user" the shell left) is refused, never pushed as empty (§5.230). */
function dirsOf(flag: string): string[] {
  const { dirs, missing } = folderList(flags.get(flag) ?? '', homedir(), existsSync);
  if (missing.length) fail(`--${flag}: no such folder: ${missing.join(', ')} (a "~" inside a comma list is not expanded by the shell; this command expands "~/" itself, so write the folders as they are, or give each in full)`);
  return dirs;
}

/** A cache folder's stores compacted (cachefile.ts: each key's last good record, what no read can use dropped), said. */
function compactFolder(dir: string): void {
  for (const s of STORES) {
    const c = compactStore(dir, s, Date.now());
    if (c) say(`compacted ${compactedText(c, dir)}`);
  }
}

function cachePull(): number {
  const store = home(need('store'));
  if (!flags.has('cache') && !flags.has('sf-cache')) fail(`--cache or --sf-cache is needed\n${USAGE}`);
  if (flags.has('cache')) {
    const dir = home(flags.get('cache')!);
    const got = pull(store, dir);
    say(`pulled into ${dir}: ${got.explorer} explorer answer(s), ${got.chessdb} ChessDB answer(s) it lacked or had older; ${got.refused} ChessDB rate-limit refusal(s) kept as answers dropped (the store's not pulled, the folder's removed from its file).`);
    compactFolder(dir);
  }
  if (flags.has('sf-cache')) {
    const dir = home(flags.get('sf-cache')!);
    const got = pullStockfish(store, dir, localBuilds());
    say(`pulled into ${dir}: ${Object.entries(got).map(([b, n]) => `${n} Stockfish answer(s) of ${b}`).join(', ') || 'no Stockfish answer'} it lacked (only this checkout's own engine builds).`);
  }
  return 0;
}

/** One folder with a leading "~/" made the home folder (a value the shell did not expand, quoted). */
const home = (dir: string): string => folderList(dir, homedir(), () => true).dirs[0] ?? dir;

function cachePush(): number {
  const store = home(need('store'));
  if (!flags.has('cache') && !flags.has('sf-cache')) fail(`--cache or --sf-cache is needed\n${USAGE}`);
  if (flags.has('cache')) {
    const dirs = dirsOf('cache');
    const got = push(store, dirs, Date.now());
    for (const d of dirs) compactFolder(d);
    for (const s of STORES) say(`${s}: ${got[s].kept} in the store (${got[s].added} new or newer, ${got[s].dropped} dropped as older than ${KEEP_DAYS[s]} days${s === 'chessdb' ? `, ${got[s].refused} rate-limit refusal(s) dropped` : ''}).`);
  }
  if (flags.has('sf-cache')) {
    const got = pushStockfish(store, dirsOf('sf-cache'), Date.now());
    say(`stockfish: ${got.kept} answer(s) of ${got.builds} engine build(s) in the store, ${(got.bytes / 1e6).toFixed(1)} MB (${got.added} new, ${got.dropped} dropped as searched more than ${SF_KEEP_DAYS} days ago).`);
  }
  say(`Commit and push the store's repo (git add ${store}; a session's commit: "session: audit cache"). Rejected: fetch, reset to origin, cache-push again: the store is a union, nothing is lost.`);
  return 0;
}

/* ------------------------------------------------------------------ git, for the notes a command commits itself */

const branchOf = (dir: string) => git(dir, 'rev-parse', '--abbrev-ref', 'HEAD').trim();
const hasRemote = (dir: string) => tryGit(dir, 'remote', 'get-url', 'origin').ok;

/** The remote's commits fetched (a shallow clone keeps the depth the skill asks for); how many this checkout lacks. */
function behindRemote(dir: string): number {
  if (!hasRemote(dir)) return 0;
  const branch = branchOf(dir);
  const shallow = git(dir, 'rev-parse', '--is-shallow-repository').trim() === 'true';
  const fetched = tryGit(dir, 'fetch', '-q', ...(shallow ? ['--depth=500'] : []), 'origin', branch);
  if (!fetched.ok) fail(`git fetch failed, so what the remote holds is not known: ${fetched.out.split('\n')[0]}`);
  return Number(tryGit(dir, 'rev-list', '--count', 'HEAD..FETCH_HEAD').out.trim() || 0);
}

/**
 * The paths committed and pushed. Rejected (the owner's device or another session pushed
 * meanwhile): the remote's commits are taken under ours (a rebase, other files in the folder
 * stashed aside) and the push made once more.
 */
function commitPush(dir: string, paths: readonly string[], message: string, push: boolean): { ok: boolean; words: string } {
  git(dir, 'add', '-A', '--', ...paths);
  if (tryGit(dir, 'diff', '--cached', '--quiet', '--', ...paths).ok) return { ok: true, words: 'nothing new to commit' };
  git(dir, 'commit', '-q', '-m', message, '--', ...paths);
  if (!push || !hasRemote(dir)) return { ok: true, words: 'committed (not pushed)' };
  const branch = branchOf(dir);
  const send = () => tryGit(dir, '-c', 'push.negotiate=true', 'push', '-q', 'origin', `HEAD:${branch}`);
  if (send().ok) return { ok: true, words: 'committed and pushed' };
  const shallow = git(dir, 'rev-parse', '--is-shallow-repository').trim() === 'true';
  const pulled = tryGit(dir, 'pull', '-q', '--rebase', '--autostash', ...(shallow ? ['--depth=500'] : []), 'origin', branch);
  if (!pulled.ok) {
    tryGit(dir, 'rebase', '--abort');
    return { ok: false, words: `committed, NOT PUSHED: the remote moved and its commits could not be taken under ours (${pulled.out.split('\n')[0]}). git pull --rebase, then git push.` };
  }
  const again = send();
  return again.ok ? { ok: true, words: 'committed and pushed (after taking in the remote\'s commits)' } : { ok: false, words: `committed, NOT PUSHED: ${again.out.split('\n')[0]}` };
}

/* ------------------------------------------------------------------ status, the lock */

/**
 * The commits that touched a file a batch would write (gate.ts), newest first, each with its files: git reads them by
 * the paths, so a run of training events (`progress/…`) pushes none of them out of the window read.
 */
function gateCommits(dir: string, sid: string, cids: readonly string[]): GateCommit[] {
  const out = tryGit(dir, 'log', '-300', '--format=%x01%H%x00%ct%x00%s%x00%b%x00%an%x00', '--name-only', '--', ...gatePaths(sid, cids));
  if (!out.ok) return [];
  return out.out.split('\x01').filter(Boolean).map((rec) => {
    const [hash, ct, subject, body, author, files] = rec.split('\x00');
    return { hash: hash ?? '', at: Number(ct) * 1000, subject: subject ?? '', body: body ?? '', author: author ?? '', files: (files ?? '').split('\n').map((f) => f.trim()).filter(Boolean) };
  });
}

/** The chapters a batch names (--chapter, given once or several times, or a comma list of ids): none named, none. */
function chaptersNamed(o: Opened): Chapter[] {
  const wanted = args.flatMap((a, i) => (a === '--chapter' && args[i + 1] !== undefined ? [args[i + 1]!] : []));
  return wanted.flatMap((w) => {
    const one = findChapter(o.study.chapters, w);
    if (one) return [one];
    return w.split(',').map((x) => x.trim()).filter(Boolean).map((x) => findChapter(o.study.chapters, x) ?? fail(`no chapter "${x}"; the study has: ${o.study.chapters.map((c) => `${chapterName(c)} (${c.id})`).join(', ')}`));
  });
}

/**
 * The gate for the chapters named (none: the whole study), read from the checkout's history; with --his-word (§5.280),
 * opened by his word that he is finished when it is after his last edit of those files.
 */
function gateHere(o: Opened): Gate {
  const cids = [...new Set(chaptersNamed(o).map((c) => c.id))];
  const g = gateOf(gateCommits(o.side.dir, o.sid, cids), o.sid, cids, Date.now(), shallowCuts(o.side.dir));
  const word = hisWordGiven();
  return word ? withHisWord(g, word) : g;
}

/**
 * --his-word "<his words>" [--at <ISO time>] (§5.280): the owner's words, relayed verbatim, that he is finished, and when
 * he said them (default now). Never a session's own words: the coordinator passes his to a batch.
 */
function hisWordGiven(): HisWord | undefined {
  if (!flags.has('his-word')) {
    if (flags.has('at')) fail('--at is the time of his word: it goes with --his-word');
    return undefined;
  }
  const text = flags.get('his-word')!.trim();
  if (!text || text === 'true') fail('REFUSED: --his-word is empty: give his words verbatim, as he wrote them');
  const at = flags.has('at') ? Date.parse(flags.get('at')!) : Date.now();
  if (!Number.isFinite(at)) fail(`--at takes an ISO time (2026-12-11T10:05:00Z), not "${flags.get('at')}"`);
  if (at > Date.now() + 60000) fail(`REFUSED: --at ${flags.get('at')} is in the future`);
  return { text, at: new Date(at).toISOString() };
}

/** Where a shallow checkout's history is cut (§5.245): the hashes in `.git/shallow`, none in a full clone. */
function shallowCuts(dir: string): Set<string> {
  const p = tryGit(dir, 'rev-parse', '--git-path', 'shallow');
  if (!p.ok) return new Set();
  const file = isAbsolute(p.out.trim()) ? p.out.trim() : join(dir, p.out.trim());
  return new Set(existsSync(file) ? readFileSync(file, 'utf8').split('\n').map((x) => x.trim()).filter(Boolean) : []);
}

/** Only the gate (§5.244): exit 0 when open, 3 while his device has written a file the batch would write in the last 30 minutes. */
function gateCommand(): number {
  const o = openGated();
  if (o.side.rev) fail('the gate reads the checkout as it stands');
  const behindBy = flags.has('no-fetch') ? 0 : behindRemote(o.side.dir);
  if (behindBy > 0) {
    say(`WAIT: this checkout is ${behindBy} commit(s) behind the remote: git pull, then gate again`);
    return 3;
  }
  const g = gateHere(o);
  say(flags.has('json') ? JSON.stringify(g, null, 1) : gateWords(g));
  return g.open ? 0 : 3;
}

function statusCommand(): number {
  const o = openGated();
  if (o.side.rev) fail('status reads the checkout as it stands');
  const dir = o.side.dir;
  const now = Date.now();
  const lockFile = join(dir, lockPath(o.sid));
  const lock = lockStand(existsSync(lockFile) ? readFileSync(lockFile, 'utf8') : undefined, now);
  if (o.deckOf) return deckStatus(o as Opened & { deckOf: string }, lock, now);
  const state = stateOf(o);
  const mine = rememberedLock(dir, o.sid);
  const all = explorations(state.explored ?? [], exploreStates(o));
  // The two passes (§5.231): a chapter's moves first (its whole-chapter exploration, if one was asked), then its subtrees' structure.
  const next: Next[] = nextItems(ledgerRows(state, o.study.chapters).rows, state).map((n) => {
    const line = n.pass === 2 && n.line !== '(the whole chapter)' ? n.line : '';
    const exploration = exploredLately(all, n.cid, line, now);
    return { pass: n.pass, cid: n.cid, chapter: n.chapter, line, single: n.single, ...(n.moves ? { moves: n.moves } : {}), ...(exploration ? { exploration } : {}) };
  });
  const s = statusOf({
    study: o.study.meta.name,
    sid: o.sid,
    lists: listsOf(o).lists.map(listStand),
    gate: gateHere(o),
    lock,
    archives: o.study.chapters.filter((c) => isArchive(state, c.id)).map(chapterName),
    lockMine: lock.state !== 'none' && lock.state !== 'unreadable' && mine !== undefined && mine.session === lock.lock.session && mine.at === lock.lock.at,
    next,
    behind: flags.has('no-fetch') ? 0 : behindRemote(dir),
    now,
  });
  say(flags.has('json') ? JSON.stringify(s, null, 1) : statusText(s).trimEnd());
  // Read by a small model too: 0 is work, 3 is nothing to do (the first line says why); anything else is a failure.
  return s.work ? 0 : 3;
}

/**
 * status for the idea deck's study (§5.245): no audit of its own (no audit.json, no lists, nothing next), only what a
 * deck session needs before it writes: the gate of the deck's files and the deck's own lock. Exit 0 when it may write.
 */
function deckStatus(o: Opened & { deckOf: string }, lock: ReturnType<typeof lockStand>, now: number): number {
  const mine = rememberedLock(o.side.dir, o.sid);
  const lockMine = lock.state !== 'none' && lock.state !== 'unreadable' && mine !== undefined && mine.session === lock.lock.session && mine.at === lock.lock.at;
  const g = gateHere(o);
  const behind = flags.has('no-fetch') ? 0 : behindRemote(o.side.dir);
  const stop = behind > 0 ? `this checkout is ${behind} commit(s) behind the remote: git pull, then status again` : lock.state === 'unreadable' ? lockWords(lock) : lock.state === 'held' && !lockMine ? `another session is writing (the lock is ${lockWords(lock)})` : !g.open ? `the gate: ${gateWords(g)}` : '';
  const head = `${o.study.meta.name} (${o.sid}), the idea deck of ${o.deckOf}: ${stop ? `nothing done: ${stop}` : 'a deck session may write (lock it first: audit.ts lock --study ' + o.sid + ' …)'}`;
  if (flags.has('json')) say(JSON.stringify({ study: o.sid, deckOf: o.deckOf, work: !stop, gate: g, lock, lockMine, behind }, null, 1));
  else say([head, '', `The gate: ${gateWords(g)}`, `The lock: ${lockWords(lock)}${lockMine ? ' (this checkout’s own)' : ''} (the deck's own, ${lockPath(o.sid)}; a batch on ${o.deckOf} takes ${lockPath(o.deckOf)})`, 'No audit of its own: no review lists, nothing next.'].join('\n'));
  void now;
  return stop ? 3 : 0;
}

/** What a change costs (§5.236): the lines below a move to their ends, and the positions with a move of ours that go with it. */
function costCommand(): number {
  const o = open();
  // --line several times (PLAN.md §5.310): the study walked once, and whose a move is read once a chapter, for all of them.
  need('line');
  const lines = manyOf('line').map((line) => ({ line, sans: sansOf(line) }));
  const only = flags.has('chapter') ? chapterOf(o) : undefined;
  const asked = lines.map(({ line, sans }) => {
    const having = o.study.chapters.filter((c) => (only ? c === only : true) && nodeAtSans(c, sans) !== undefined);
    if (!having.length || !sans.length) fail(`no such move in ${only ? chapterName(only) : 'any chapter'}: ${line}`);
    return { sans, having };
  });
  const state = maybeState(o);
  const owners = state ? ownerFiles(o, state) : [];
  const index = costIndex(o.study.chapters);
  // Whose a move is as moves reads it (§5.239): his file, his decisions, his device's commits, no known writer (read as his).
  // Nothing said of a chapter with no original file of his (§5.255): each HIS position names how it was read, and a study
  // with no file heard it on every call, which changed nothing.
  const readers = new Map<string, { who: ReturnType<typeof whoseMoveOf>; mine: Map<string, string> }>();
  const readerOf = (c: Chapter) => {
    let r = readers.get(c.id);
    if (!r) readers.set(c.id, (r = { who: whoseMoveOf(o, state, c), mine: ownerMoves(owners.filter((f) => f.cid === c.id).map((f) => f.chapter), sideOf(c)) }));
    return r;
  };
  const costs = asked.flatMap(({ sans, having }) => having.map((c) => {
    const { who, mine } = readerOf(c);
    return costOf(o.study.chapters, c, sans, mine, (path) => who.of(path).his, index);
  }));
  const json = `${JSON.stringify({ study: o.sid, at: o.side.where, costs }, null, 1)}\n`;
  if (flags.has('out')) writeFileSync(flags.get('out')!, json);
  if (flags.has('json')) process.stdout.write(json);
  else say(costs.map(costText).join('\n\n'));
  return 0;
}

/**
 * A scratch clone of the checkout for a batch prepared while the owner is editing (§5.236): cloned
 * from it at HEAD into --to (a folder that must not exist), its remote removed (nothing can be
 * pushed from it), marked in its .git folder so that apply and a review list write there without a
 * lock while lock and unlock refuse. The real checkout is not touched.
 */
/**
 * One round on a batch's result (§5.239): each change of a move of ours in a clickable line cost a round
 * of three commands by hand (pass2-g6-chapter: three rounds; pass2-nf6-e6: three, of 12 to 35 minutes).
 * The three run as their own processes, with the flags they share passed on; the files land in --dir.
 */
async function roundCommand(): Promise<number> {
  const o = open();
  const chapter = chapterOf(o);
  const line = need('line');
  prefixOf(chapter);
  const dir = need('dir');
  const from = need('from');
  const name = flags.get('name') ?? 'round';
  const at = (f: string) => join(dir, `${f}-${name}`);
  const checkout = plain[0]!;
  const shared = (names: readonly string[]) => names.flatMap((n) => (flags.has(n) ? (BOOLEAN.has(n) ? [`--${n}`] : [`--${n}`, flags.get(n)!]) : []));
  const base = ['--study', need('study'), '--chapter', chapter.id, '--line', line];
  const steps: { name: string; args: string[]; out: string; show?: true }[] = [
    { name: 'inventory', args: ['inventory', checkout, ...base, '--cache', need('cache'), '--out', `${at('inv')}.json`, ...shared(['explorer', 'offline'])], out: `${at('inv')}.txt` },
    { name: 'the walk (difficulty --inventory)', args: ['difficulty', checkout, ...base, '--inventory', `${at('inv')}.json`, '--cache', need('cache'), '--out', `${at('diff')}.json`, ...shared(['sf-cache', 'explorer', 'offline', 'width', 'limits', 'hard-bar', 'ort-node'])], out: `${at('diff')}.txt` },
    { name: 'judge --check', args: ['judge', checkout, ...base, '--inventory', `${at('inv')}.json`, '--difficulty', `${at('diff')}.json`, '--check', '--from', from, '--out', `${at('judge')}.json`, ...shared(['width', 'limits', 'hard-bar', 'practical-bar', 'base'])], out: `${at('judge-check')}.txt`, show: true },
  ];
  let code = 0;
  for (const step of steps) {
    const t0 = Date.now();
    // Each step watched as its watchdog would (§5.257): one that sits after its work is ended from here, its code kept.
    const ran = await runOwn([fileURLToPath(import.meta.url), ...step.args], { name: `audit.ts ${step.args[0]}`, stdio: ['ignore', 'pipe', 'inherit'] });
    code = ran.status;
    const minutes = ((Date.now() - t0) / 60000).toFixed(1);
    writeFileSync(step.out, ran.stdout ?? '');
    if (step.show) say(ran.stdout ?? '');
    note(`round: ${step.name}: exit ${code}, ${minutes} min (its output: ${shownPath(step.out)})`);
    // The judge's exit 1 is its verdict (a miss, STALE, ...); an earlier step's is a stop: what follows would read a file that is not whole.
    if (code !== 0 && !step.show) {
      say(`ROUND STOPPED at ${step.name} (exit ${code}): ${code === 1 ? 'NOT COMPLETE (an answer is missing)' : 'it failed'}; its output is ${shownPath(step.out)}; the rest was not run.`);
      return code;
    }
  }
  say(`Round ${name} on ${line}: ${[`${at('inv')}.json`, `${at('diff')}.json`, `${at('judge')}.json`, `${at('judge-check')}.txt`].map((f) => shownPath(f)).join(', ')}.`);
  return code;
}

function scratchCommand(): number {
  const o = open();
  if (o.side.rev) fail('a scratch clone is made from the checkout: give the folder');
  // A scratch made from a scratch (PLAN.md §5.307; the batch ne2-5th-b-2026-12-20 made its second scratches from the real
  // checkout and reset them to the first's commit by hand): cloned from it, so its commits come along, and marked as of the
  // real checkout, with the scratch it came through.
  const parent = scratchOf(o.side.dir);
  const to = need('to');
  if (existsSync(to)) fail(`REFUSED: ${to} exists: give a new folder`);
  const rev = revParse(o.side.dir, 'HEAD') ?? fail(`${o.side.dir} is not a git checkout`);
  const source = git(o.side.dir, 'rev-parse', '--show-toplevel').trim();
  const from = parent ? parent.from : source;
  // LF as the checkout has it, whatever the machine's global core.autocrlf (Windows' is true: the PC's first scratch clone had CRLF files, §5.238).
  const made = spawnSync('git', ['clone', '-q', '-c', 'core.autocrlf=false', '--no-local', `file://${source}`, to], { encoding: 'utf8' });
  if (made.status !== 0) fail(`git clone failed: ${made.stderr.trim()}`);
  for (const r of git(to, 'remote').split('\n').map((x) => x.trim()).filter(Boolean)) git(to, 'remote', 'remove', r);
  markScratch(to, { from, rev, at: new Date().toISOString(), ...(parent ? { via: { dir: source, rev: parent.rev } } : {}) });
  const dirty = scratchDirtyWords(git(o.side.dir, 'status', '--porcelain', '-uall', '--', 'studies', 'notes'));
  const own = parent ? git(source, 'rev-list', '--count', `${parent.rev}..HEAD`).trim() : '0';
  say(`Scratch clone of ${from} at ${rev.slice(0, 7)} in ${to}: no remote (nothing can be pushed from it), no lock taken or needed there; apply and review lists write in it only.${dirty}`);
  if (parent) say(`Made from the scratch ${source} (of ${from} at ${parent.rev.slice(0, 7)}): ${own === '0' ? 'it has no commit of its own, so the base is one the real checkout has' : `its ${own} commit(s) since ${parent.rev.slice(0, 7)} are here and not in ${from}: apply the ops they came from there first, in order (apply --ops a.json@${parent.rev.slice(0, 7)},b.json@${rev.slice(0, 7)})`}.`);
  say(`Prepare and check the batch there with --base ${rev.slice(0, 7)}; then in ${from}, once the gate of its chapters is open (audit.ts gate --chapter …): audit.ts lock --chapter …, git pull, apply --ops <the ops> --base ${rev.slice(0, 7)}, check, commit, push, unlock. Delete ${to} at the end.`);
  return 0;
}

function lockCommand(): number {
  const o = openGated();
  if (o.side.rev) fail('the lock is taken in the checkout: give the folder');
  const dir = o.side.dir;
  const scratch = scratchOf(dir);
  if (scratch) fail(`REFUSED: ${scratchWords(scratch)}`);
  const session = need('session').trim();
  const what = (flags.get('for') ?? '').trim();
  const push = !flags.has('no-push') && hasRemote(dir);
  if (push && behindRemote(dir) > 0) fail('REFUSED: this checkout is behind the remote, so the lock there is not known. git pull, then audit.ts status, then lock again.');
  const path = join(dir, lockPath(o.sid));
  const was = existsSync(path) ? readFileSync(path, 'utf8') : undefined;
  const stand = lockStand(was, Date.now());
  if (stand.state === 'unreadable') fail(`REFUSED: ${lockWords(stand)}`);
  if (stand.state === 'held' && stand.lock.session !== session) {
    say(`REFUSED: the lock is ${lockWords(stand)}. Another session is writing to this study: stop, and say so.`);
    return 1;
  }
  // The gate (§5.244): a lock is not taken while his device has written a file the batch would write (--chapter: those
  // chapters' files; none named: any file of the study or its review lists) in the last 30 minutes. A session that
  // holds the lock already renews it whatever the gate says. Exit 3, as gate's own: wait (audit.ts gate) and lock again.
  let opened: string | undefined;
  if (!(stand.state === 'held' && stand.lock.session === session)) {
    const g = gateHere(o);
    if (!g.open) {
      say(`REFUSED: the gate is closed until ${g.until!.slice(11, 16)} UTC (${g.left} min): ${gateWords(g)}. Wait (audit.ts gate … exits 0 when open), then lock again.`);
      return 3;
    }
    say(`The gate: ${gateWords(g)}.`);
    opened = hisWordNote(g);
  }
  if (stand.state === 'stale' && stand.lock.session !== session) say(`A stale lock is taken over: it was ${lockWords(stand)}.`);
  const lock: Lock = { v: 1, session, at: new Date().toISOString(), for: what };
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, lockText(lock));
  // His word in the lock's commit (§5.280), so the ledger shows why the gate was not waited for; and in the batch's steps.log.
  const done = commitPush(dir, [lockPath(o.sid)], `session: ${o.study.meta.name}, lock${what ? ` for ${what}` : ''}${opened ? `\n\n${opened[0]!.toUpperCase()}${opened.slice(1)}.` : ''}`, false);
  if (push) {
    const sent = tryGit(dir, '-c', 'push.negotiate=true', 'push', '-q', 'origin', `HEAD:${branchOf(dir)}`);
    if (!sent.ok) {
      // Nothing is taken under ours here: what the remote now holds may be another session's lock.
      if (done.words !== 'nothing new to commit') git(dir, 'reset', '-q', '--soft', 'HEAD~1');
      tryGit(dir, 'reset', '-q', '--', lockPath(o.sid));
      if (was === undefined) rmSync(path, { force: true });
      else writeFileSync(path, was);
      say('REFUSED: the push was rejected, so the remote moved while the lock was being taken. git pull, then audit.ts status, then lock again.');
      return 1;
    }
  }
  rememberLock(dir, o.sid, lock);
  if (opened) {
    if (flags.has('steps')) appendFileSync(flags.get('steps')!, `${new Date().toISOString()} note: ${opened}\n`);
    else say(`No --steps <the batch's steps.log> given: write this line there yourself: step note: ${opened}`);
  }
  say(`Locked: ${o.study.meta.name} (${o.sid}) by ${session}${what ? ` for ${what}` : ''}, ${push ? 'pushed' : 'committed, not pushed'}. It holds for ${LOCK_HOURS} hours (lock again to renew); release it at the end with audit.ts unlock${o.deckOf ? ` --study ${o.sid}` : ''}.${o.deckOf ? ` The idea deck's own lock: a batch on ${o.deckOf} is not held by it, nor this by theirs.` : ''}`);
  return 0;
}

function unlockCommand(): number {
  // A study removed while its lock stood (the batch deck-h2-2026-12-19: "no study", released by hand): --study <its id>
  // still names notes/<id>/lock.json, and that lock is released as any other.
  const gone = removedStudyLock();
  const o = gone ?? openGated();
  if (o.side.rev) fail('the lock is released in the checkout: give the folder');
  const dir = o.side.dir;
  const scratch = scratchOf(dir);
  if (scratch) fail(`REFUSED: ${scratchWords(scratch)}`);
  const path = join(dir, lockPath(o.sid));
  if (!existsSync(path)) {
    forgetLock(dir, o.sid);
    say('No lock to release.');
    return 0;
  }
  const stand = lockStand(readFileSync(path, 'utf8'), Date.now());
  const mine = rememberedLock(dir, o.sid);
  const own = stand.state !== 'none' && stand.state !== 'unreadable' && ((mine !== undefined && mine.session === stand.lock.session) || flags.get('session') === stand.lock.session);
  if (!own) fail(`REFUSED: the lock is not this checkout's (${lockWords(stand)}). Only its own session releases it (--session <its id> from a new container of that session); a stale one is taken over with audit.ts lock.`);
  rmSync(path);
  const done = commitPush(dir, [lockPath(o.sid)], `session: ${gone ? `${o.sid} (a removed study)` : o.study.meta.name}, lock released`, !flags.has('no-push'));
  forgetLock(dir, o.sid);
  say(`Lock released${gone ? ` (the study ${o.sid} is removed; its lock was left)` : ''}: ${done.words}.`);
  return done.ok ? 0 : 1;
}

/** The checkout and id of a removed study whose lock is still there (`--study <id>`, no studies/<id>/), for `unlock`. */
function removedStudyLock(): (Opened & { deckOf?: string }) | undefined {
  const sid = flags.get('study');
  if (!sid || !plain[0] || flags.has('deck') || !/^[A-Za-z0-9]{8}$/.test(sid)) return undefined;
  let side: Side | undefined;
  try {
    side = openSide(plain[0]);
  } catch {
    return undefined;
  }
  if (!side || side.rev || existsSync(join(side.dir, 'studies', sid, 'study.json')) || !existsSync(join(side.dir, lockPath(sid)))) return undefined;
  return { side, sid, study: { meta: { format: 1, id: sid, name: sid, kind: 'repertoire', chapters: [] }, chapters: [] } as unknown as Opened['study'] };
}

/* ------------------------------------------------------------------ a batch's tally */

/**
 * Of a list's positions shown as changed in the chapter since, those a session changed (§5.227):
 * every item there that the chapter moved on from was moved on by a session's commit after the
 * list holding it was last written (`movedBy`). One of his, or one no commit is found for (a list
 * not committed: the old count's reading), keeps the position his.
 */
function movedBySessions(o: Opened, l: AnsweredList): { theirs: Set<string>; unknown: number } {
  const theirs = new Set<string>();
  let unknown = 0;
  const moved = l.positions.filter((p) => p.state === 'moved');
  if (!moved.length) return { theirs, unknown };
  const since = new Map<string, string>();
  const sinceOf = (list: string) => {
    if (!since.has(list)) since.set(list, git(o.side.dir, 'log', '-1', '--format=%H', '--', reviewListPath(o.sid, list)).trim());
    return since.get(list)!;
  };
  const histories = new Map<string, ChapterHistory>();
  for (const p of moved) {
    const by = p.items
      .filter((i) => i.state === 'moved')
      .map((i) => {
        const from = sinceOf(i.list ?? l.list.name);
        if (!from) return 'unknown';
        const key = `${from}|${i.item.cid}`;
        if (!histories.has(key)) histories.set(key, gitSources(o.side.dir, from, undefined, o.sid).history(i.item.cid));
        return movedBy(histories.get(key)!, i.item);
      });
    if (by.length && by.every((b) => b === 'session')) theirs.add(positionKey(p));
    else if (!by.includes('his')) unknown++;
  }
  return { theirs, unknown };
}

function tally(): number {
  const o = open();
  if (o.side.rev) fail('tally writes audit.json in the checkout: give the folder');
  const state = stateOf(o);
  const name = need('list');
  const l = listsOf(o).lists.find((x) => x.list.name === name) ?? fail(`no list ${name} in ${reviewDir(o.sid)} (tally comes before the list is removed)`);
  const { theirs, unknown } = movedBySessions(o, l);
  const t = { ...tallyOf(l, new Date().toISOString().slice(0, 10), (p) => theirs.has(positionKey(p))), ...(flags.has('note') ? { note: flags.get('note')! } : {}) };
  const corrected = correctedOf(t)!;
  say(`${t.name}: ${t.positions} position(s)${l.shownUnder?.length ? `, ${shownUnderWords(l)}` : ''}: ${t.ok} OK, ${t.no} No, ${t.notes} with a note only, ${t.edited} he edited himself, ${t.sessionEdited} changed by a session since (not his correction), ${t.open} not answered. Corrected: ${corrected} of ${t.positions}${t.positions ? ` (${Math.round((100 * corrected) / t.positions)}%)` : ''}. "Look first": ${t.first} marked, ${t.firstCorrected} of them corrected.`);
  if (unknown) say(`${unknown} position(s) changed in the chapter since with no commit found that did it (a list not committed, or the history not at hand): counted as his.`);
  if (flags.has('dry-run')) {
    say('Dry run: audit.json not written.');
    return 0;
  }
  state.batches = [...(state.batches ?? []).filter((b) => b.name !== t.name), t];
  writeFileSync(join(o.side.dir, auditStatePath(o.sid)), auditStateText(state));
  say(`Recorded in ${auditStatePath(o.sid)}; audit.ts ledger writes the "Batches" table. The list can be removed now (git rm).`);
  return 0;
}

/* ------------------------------------------------------------------ cdbexplore */

async function explorePgnOf(o: Opened, chapter: Chapter, prefix: readonly string[]): Promise<ReturnType<typeof explorePgn>> {
  const look = await lookups();
  // The positions where the opponent moves, on the way to the subtree and below it.
  const dry = explorePgn({ study: o.study.meta.name, chapter, prefix, games: () => undefined });
  note(`explore-pgn: ${dry.missing.length} positions' games`);
  const games = await fetchGames(look, dry.missing);
  look.close();
  return explorePgn({ study: o.study.meta.name, chapter, prefix, games: (f) => games.get(f) });
}

const pgnWords = (made: ReturnType<typeof explorePgn>) => `${made.ends} line end(s), ${made.shared} position(s) with the opponent's shares, ${made.dropped} line(s) that end in a "transposes to" note left out${made.missing.length ? `; NOT COMPLETE: the games of ${made.missing.length} position(s) are not known (run without --offline), so their moves carry no share` : ''}`;

async function explorePgnCommand(): Promise<number> {
  const out = need('out');
  if (flags.has('moves')) {
    const moves = sansOf(flags.get('moves')!);
    const candidates = (flags.get('candidates') ?? '').split(',').map((x) => x.trim()).filter(Boolean);
    const text = linePgn({ moves, candidates, side: flags.get('side') === 'black' ? 'black' : 'white', event: `On demand: ${flags.get('moves')}` }) ?? fail(`not a line from the start position, or a candidate that is no move there: ${flags.get('moves')}${candidates.length ? ` / ${candidates.join(', ')}` : ''}`);
    mkdirSync(join(out, '..'), { recursive: true });
    writeFileSync(out, text);
    say(`wrote ${out}: one line${candidates.length ? ` with ${candidates.length} candidate move(s) at its end` : ''}. Run cdbexplore on it with a limit of minutes (explore-run --names … --hours 0.3 --minutes 8 --again).`);
    return 0;
  }
  const o = open();
  const chapter = chapterOf(o);
  const made = await explorePgnOf(o, chapter, prefixOf(chapter));
  mkdirSync(join(out, '..'), { recursive: true });
  writeFileSync(out, made.text);
  say(`wrote ${out}: ${pgnWords(made)}.`);
  return made.missing.length ? 1 : 0;
}

/** An exploration asked for: its PGN into the notes, its start into audit.json. The session for it is started next. */
async function exploreStart(): Promise<number> {
  const o = open();
  if (o.side.rev) fail('explore-start writes into the checkout: give the folder');
  const state = stateOf(o);
  const chapter = chapterOf(o);
  const prefix = prefixOf(chapter);
  const line = lineOf(chapter, prefix);
  const name = flags.get('name') ?? exploreName(chapter, line);
  if (!EXPLORE_NAME.test(name)) fail(`--name must be lower-case letters, digits and dashes: ${name}`);
  const lately = exploredLately(explorations(state.explored ?? [], exploreStates(o)), chapter.id, line, Date.now());
  if (lately && !flags.has('again')) {
    say(`Not started: ${line || `the chapter "${chapterName(chapter)}"`} was explored in the last ${EXPLORED_DAYS} days (${lately.name}: ${lately.state ? `${lately.state.explored} explored, ${lately.state.left} left` : `started ${lately.start?.started}, no report yet`}). --again to explore it anyway.`);
    return 0;
  }
  const made = await explorePgnOf(o, chapter, prefix);
  if (made.missing.length) fail(`NOT COMPLETE: the games of ${made.missing.length} position(s) are not known, so the file would have no shares there. Nothing written.`);
  const dir = join(o.side.dir, exploreDir(o.sid));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${name}.pgn`), made.text);
  state.explored = [...(state.explored ?? []).filter((e) => e.name !== name), { name, chapter: chapter.id, line, started: new Date().toISOString(), ...(flags.has('session') ? { session: flags.get('session')! } : {}) }];
  writeFileSync(join(o.side.dir, auditStatePath(o.sid)), auditStateText(state));
  say(`${name}: wrote ${exploreDir(o.sid)}${name}.pgn (${pgnWords(made)}) and its start into ${auditStatePath(o.sid)}. Commit and push the notes, then start its session (the skill: "ChessDB explored ahead").`);
  return 0;
}

/** One exploration's report and state, written into the notes from the tool's record and log beside its PGN. */
async function writeExploreReport(o: Opened, name: string): Promise<ExploreState> {
  const dir = join(o.side.dir, exploreDir(o.sid));
  const read = (file: string) => (existsSync(join(dir, file)) ? readFileSync(join(dir, file), 'utf8') : undefined);
  const pgnText = read(`${name}.pgn`) ?? fail(`${exploreDir(o.sid)}${name}.pgn is not there (explore-start, or explore-pgn --out, writes it)`);
  let k = 0;
  const game = parseGames(pgnText, () => `explore${k++}`)[0];
  if (!game?.ok) fail(`${name}.pgn can't be read`);
  const cid = header(game.chapter, 'RepworksChapter');
  const line = header(game.chapter, 'RepworksLine');
  const named = cid ? o.study.chapters.find((c) => c.id === cid) : undefined;
  const what = cid ? (line ? `The subtree ${line} of the chapter "${named ? chapterName(named) : cid}" (${o.study.meta.name}).` : `The chapter "${named ? chapterName(named) : cid}" (${o.study.meta.name}).`) : `One position, explored on demand: ${line ?? '?'}.`;
  let sweep: ReturnType<typeof behindRows> | undefined;
  // A file made for one position on demand holds the candidates as moves of ours: nothing to sweep there.
  if (!flags.has('no-sweep') && cid) {
    const look = createLookups({ cacheDir: flags.get('cache') ?? mkdtempSync(join(tmpdir(), 'repworks-explore-')), token: '' });
    const fens = ourPositions(game.chapter);
    note(`explore-report ${name}: asking ChessDB afresh at ${fens.length} position(s) of ours`);
    const answers = await fetchAll<ChessdbAnswer>(fens, (f) => look.chessdb(f, true), 'ChessDB');
    look.close();
    sweep = behindRows(game.chapter, (f) => answers.get(f));
  }
  const made = exploreReport({ name, what, ...(cid ? { chapter: cid, line: line ?? '' } : {}), record: parseRecord(read(`${name}.explore.json`)), log: parseLog(read(`${name}.explore.log`)), ...(sweep ? { sweep } : {}) });
  writeFileSync(join(dir, `${name}.md`), made.markdown);
  writeFileSync(join(dir, `${name}.json`), `${JSON.stringify(made.state, null, 2)}\n`);
  return made.state;
}

/** The exploration's files scanned, committed and pushed: nothing else of the checkout goes with them. */
function pushExplore(o: Opened, name: string, run: string): string {
  const dir = o.side.dir;
  const files = ['pgn', 'explore.json', 'explore.log', 'md', 'json'].map((ext) => `${exploreDir(o.sid)}${name}.${ext}`).filter((f) => existsSync(join(dir, f)));
  for (const f of files) {
    const bad = scanText(readFileSync(join(dir, f), 'utf8')).filter(stops);
    if (bad.length) fail(`NOT PUSHED: ${f}:${bad[0]!.line} holds ${bad[0]!.kind} (audit.ts scan): take it out first`);
  }
  return commitPush(dir, files, `session: cdbexplore ${name}${run ? `, ${run}` : ''}`, true).words;
}

const stateWords = (s: ExploreState) => (s.done ? `finished (${s.explored} explored, 0 left)` : `${s.left} left (${s.explored} explored)`);

async function exploreReportCommand(): Promise<number> {
  const o = open();
  if (o.side.rev) fail('explore-report writes into the checkout: give the folder');
  const name = need('name');
  const s = await writeExploreReport(o, name);
  say(`${name}: ${stateWords(s)}; ChessDB changed at ${s.changed} position(s), ${s.behind} move(s) of ours 0.30 or more behind. Report: ${exploreDir(o.sid)}${name}.md${flags.has('push') ? `; ${pushExplore(o, name, '')}` : ''}.`);
  return 0;
}

/** cdbexplore on each named file in turn until the time is up, its report written (and pushed) after each. */
async function exploreRun(): Promise<number> {
  const o = open();
  if (o.side.rev) fail('explore-run writes into the checkout: give the folder');
  const names = need('names').split(',').map((x) => x.trim()).filter(Boolean);
  const q = flags.get('q') ?? join(import.meta.dirname, '..', '..', '..', 'q_extension');
  const tool = join(q, 'tools', 'cdbexplore.mjs');
  if (!existsSync(tool)) fail(`cdbexplore is not at ${tool}. It is q_extension's, at the commit that logs ChessDB's refusals (read-only: change and push nothing there):\n  git clone --branch claude/gifted-cori-2whjds https://github.com/skAeglund/q_extension ${q} && git -C ${q} checkout -q a396b4d`);
  const deadline = Date.now() + num('hours', 1.9) * 3600 * 1000;
  const dir = join(o.side.dir, exploreDir(o.sid));
  const stands: string[] = [];
  let left = false;
  let refused = 0;
  for (const name of names) {
    if (!existsSync(join(dir, `${name}.pgn`))) fail(`${exploreDir(o.sid)}${name}.pgn is not there`);
    const before = exploreStates(o).find((s) => s.name === name);
    const hours = (deadline - Date.now()) / 3600 / 1000;
    if (before?.done && !flags.has('again')) {
      stands.push(`${name}: ${stateWords(before)}`);
      continue;
    }
    if (hours < 0.05) {
      stands.push(`${name}: ${before ? stateWords(before) : 'not started'}`);
      left = true;
      continue;
    }
    const args = [tool, join(dir, `${name}.pgn`), '--rate', flags.get('rate') ?? '450', '--concurrency', flags.get('concurrency') ?? '3', '--hours', hours.toFixed(2), ...(flags.has('minutes') ? ['--minutes', flags.get('minutes')!] : []), ...(flags.has('short-line') ? ['--short-line', flags.get('short-line')!] : []), ...(flags.has('again') ? ['--again'] : [])];
    note(`node ${args.join(' ')}`);
    const ran = spawnSync(process.execPath, args, { stdio: ['ignore', 'inherit', 'inherit'] });
    if (ran.status !== 0) note(`cdbexplore ended with status ${ran.status}`);
    const s = await writeExploreReport(o, name);
    refused += s.refused;
    const pushed = flags.has('push') ? `; ${pushExplore(o, name, `run ${s.runs}`)}` : '';
    stands.push(`${name}: ${stateWords(s)}; ChessDB changed at ${s.changed}, ${s.behind} of ours behind${pushed}`);
    if (!s.done) left = true;
  }
  for (const s of stands) say(s);
  if (refused) say(`ChessDB refused ${refused} request(s) for its rate limit (over every run in the logs): the next run with --rate 240.`);
  say(left ? 'LEFT: run the same command again.' : 'NOTHING LEFT: every exploration named is finished.');
  return 0;
}

/** audit.json with LF line ends, nothing else changed (§5.243): every writer of the tools writes LF; a session's own script on Windows may not. */
function lfCommand(): number {
  const o = open();
  const file = join(o.side.dir, auditStatePath(o.sid));
  if (!existsSync(file)) fail(`${auditStatePath(o.sid)} is missing`);
  const text = readFileSync(file, 'utf8');
  const n = text.split('\r\n').length - 1;
  if (!n) {
    say(`${auditStatePath(o.sid)}: LF already; nothing written.`);
    return 0;
  }
  const lf = text.replace(/\r\n/g, '\n');
  const parsed = parseAuditState(lf);
  if (!parsed.ok) fail(`${auditStatePath(o.sid)} can't be read (nothing written):\n  ${parsed.errors.join('\n  ')}`);
  writeFileSync(file, lf);
  say(`${auditStatePath(o.sid)}: ${n} CRLF line end(s) written as LF; nothing else changed. Commit it (session: …).`);
  return 0;
}

/* ------------------------------------------------------------------ ends (PLAN.md §5.243) */

/** audit.json's line ends' bars, with the defaults where it names none. */
function endsRuleOf(state: AuditState | undefined): { rule: EndsRule; from: string } {
  const e = state?.ends;
  return { rule: { bad: e?.bad ?? ENDS_DEFAULT.bad, minGames: e?.minGames ?? ENDS_DEFAULT.minGames, prepared: e?.prepared ?? ENDS_DEFAULT.prepared }, from: e ? "audit.json's ends" : "the defaults (audit.json has no ends)" };
}

/** The subtree a path lies in by audit.json (its deepest line above the path), else the given line, else move 1. */
function subtreeRootOf(o: Opened, state: AuditState | undefined, chapter: Chapter, line: readonly string[]): (path: readonly string[]) => string[] {
  const roots = Object.keys(state?.subtrees[chapter.id] ?? {}).flatMap((l) => {
    const at = nodeAtSans(chapter, sansOf(l));
    return at ? [at.path] : [];
  });
  return (path) => {
    const own = roots.filter((r) => r.length <= path.length && r.every((s, i) => path[i] === s)).sort((a, b) => b.length - a.length)[0];
    return own && own.length >= line.length ? own : [...line];
  };
}

/** Practical's reports to read: --practical (files or folders, the flag given several times) and the batch folders of the study's notes. */
function practicalReportsOf(o: Opened, extra: readonly string[] = []): PracticalBook {
  const given = [...listOf('practical'), ...extra];
  const batches = join(o.side.dir, 'notes', o.sid, 'batches');
  const read = readReports([...given, ...(flags.has('no-batches') ? [] : [batches])]);
  return practicalBook(read.positions, read.files);
}

async function endsCommand(): Promise<number> {
  const o0 = open();
  const chapter0 = chapterOf(o0);
  const prefix = prefixOf(chapter0);
  // His alternatives are not drilled (§5.255): their ends are not the repertoire's, named in the head instead.
  const { o, chapter, words: altWords } = drilledOnly(o0, chapter0, prefix);
  if (altWords) say(altWords);
  const state = maybeState(o);
  const { rule, from } = endsRuleOf(state);
  const ends = lineEnds(chapter, prefix);
  const look = await lookups();
  const fens = positionsNeeded(o.study.chapters, chapter, prefix, ends);
  note(`ends: ${ends.length} line end(s); ${fens.length} positions' games (the ends and every way into them)`);
  const games = await fetchGames(look, fens);
  // Equal Elo (the owner, 2026-12-16): the ends near or under the bar read at equal Elo, Lichess's games and ratings.
  const R = await ratingsLookups(look);
  const equal = await endsAtEqual(R.look, chapter, ends, (f) => games.get(f), rule);
  note(`ends: equal Elo from Lichess's explorer${R.token ? '' : ' (the cache folder alone: no LICHESS_TOKEN)'} for the ends on ${rule.minGames}+ games under ${rule.bad + 10}%: where it is had, it decides BAD`);
  look.close();
  const isPast = pastOf(look);
  const via = reachVia(o.study.chapters, (f) => games.get(f));
  const untouched = untouchedPaths(chapter, state?.untouched ?? []);
  const rows = endRows({ chapter, ends, games: (f) => games.get(f), reach: (p) => via(chapter, p), rootOf: subtreeRootOf(o, state, chapter, prefix), past: isPast, untouched, rule, equal });
  const bad = rows.filter((r) => r.kind === 'BAD');
  if (flags.has('prepared') && bad.length) {
    const dir = flags.get('dir');
    const positionOf = (r: EndRow) => ({ moves: lineOf(chapter, r.path.slice(0, -1)), candidates: [r.path.at(-1)!] });
    const fenOf = (r: EndRow) => makeFen(nodeAtSans(chapter, r.path.slice(0, -1))!.pos.toSetup());
    let book = practicalReportsOf(o, dir && existsSync(join(dir, 'ends-practical.json')) ? [join(dir, 'ends-practical.json')] : []);
    const lacking = bad.filter((r) => !book.read(fenOf(r), [r.path.at(-1)!]));
    if (lacking.length && dir && !flags.has('offline')) {
      if (!state) fail(`${auditStatePath(o.sid)} is missing: Practical is asked with the study's flags (its "practical")`);
      mkdirSync(dir, { recursive: true });
      const positions = join(dir, 'ends-positions.json');
      writeFileSync(positions, `${JSON.stringify(lacking.map(positionOf), null, 1)}
`);
      const args = practicalArgs(state, { positions, cache: need('cache'), out: join(dir, 'ends-practical.json'), depth: 7, explorer: await practicalExplorer(), ...(flags.has('ort-node') ? { ortNode: flags.get('ort-node')! } : {}) });
      if (!args) fail(`${auditStatePath(o.sid)} has no "practical": the flags every Practical run for this study carries`);
      dropStale(o, need('cache'));
      note(`ends --prepared: Practical at depth 7 on ${lacking.length} end(s) no report has: node scripts/practical.ts ${args.map((a) => (existsSync(a) ? shownPath(a) : a)).join(' ')}`);
      const status = await runPracticalScript(args, ['ignore', 'inherit', 'inherit']);
      if (status !== 0) fail(`Practical ended with status ${status}: run the same command again (it resumes from its report)`);
      book = practicalReportsOf(o, [join(dir, 'ends-practical.json')]);
    }
    // Nothing asked, said (§5.244; answers-2026-12-01c, fault 4: the folder was not made, and nothing said why).
    else if (dir && !lacking.length) note(`ends --prepared --dir: nothing asked, ${dir} not written: every BAD end (${bad.length}) has Practical in a kept report.`);
    else if (dir && lacking.length) note(`ends --prepared --dir: nothing asked (--offline): ${lacking.length} BAD end(s) have no Practical in a kept report.`);
    for (const r of bad) {
      const got = book.read(fenOf(r), [r.path.at(-1)!]);
      const c = got?.candidates[0];
      const prep = c?.prepScore !== undefined ? 100 * c.prepScore : undefined;
      r.practical = { ...(c?.value !== undefined ? { value: c.value } : {}), ...(prep !== undefined ? { prep } : {}), ...(c?.games !== undefined ? { games: c.games } : {}), ...(got ? { depth: got.depth, source: got.source } : {}), reading: preparedReading(prep, rule) };
    }
    note(`ends --prepared: ${book.files} Practical report file(s) read (${book.positions} positions)${dir ? '' : '; nothing asked (give --dir to ask Practical what no report has)'}`);
  }
  else if (flags.has('prepared') && flags.has('dir')) note(`ends --prepared --dir: nothing asked, ${flags.get('dir')} not written: no BAD end.`);
  const summary = endsSummary(rows, rule);
  say(`Games: ${look.sourceText}.`);
  say(`The line ends of ${lineOf(chapter, prefix) || chapterName(chapter)} (PLAN.md §5.243; his rule of 2026-12-01, rules.md section 3): our side's score in the games at the position after our last drilled move, worst first. BAD under ${rule.bad}% on ${rule.minGames} games or more, FEW GAMES under ${rule.minGames}; a prepared score is decent from ${rule.prepared}% (${from}). Reach over every move order, as the judge counts it. A path's HOLDS is the deepest move of ours after which the games still score ${rule.bad}% or more on ${rule.minGames}+ (where an earlier deviation is looked for), FALLS the first move of Black's under the bar after it.`);
  say(summaryText(summary, rule));
  const mine = rows.filter((r) => !r.untouched);
  for (const r of mine) say(endRowText(r));
  const apart = rows.filter((r) => r.untouched);
  if (apart.length) {
    say(`\n== his work in progress (audit.json's untouched): ${apart.length} end(s), never BAD, not judged`);
    for (const r of apart) say(endRowText(r));
  }
  if (flags.has('out')) writeFileSync(flags.get('out')!, `${JSON.stringify({ chapter: chapter.id, line: lineOf(chapter, prefix), rule, ruleFrom: from, source: look.sourceText, summary, rows }, null, 1)}\n`);
  return 0;
}

/* ------------------------------------------------------------------ the end card (PLAN.md §5.314) */

/** The checked line of `--line`: its SANs as the board writes them, ending on our move. */
function ourLine(chapter: Chapter, text: string): string[] {
  const pos = startPosition(chapter);
  const side = sideOf(chapter);
  const out: string[] = [];
  if (!pos) fail(`${chapterName(chapter)} has no start position`);
  let mover = pos.turn;
  for (const san of sansOf(text)) {
    const m = parseSan(pos, san);
    if (!m) fail(`not a legal move after ${lineOf(chapter, out) || 'the start'}: ${san}`);
    mover = pos.turn;
    out.push(makeSan(pos, m));
    pos.play(m);
  }
  if (!out.length) fail('--line: a line to and with a move of ours (or a subtree with --all)');
  if (mover !== side) fail(`${lineOf(chapter, out)} ends on the opponent's move: a line ends on ours (the rule; give the line to and with our move)`);
  return out;
}

/** Stockfish's first five moves for the side to move, best first, and `extra` moves scored in one search beside the best. */
async function engineRows(E: ReturnType<typeof engines>, pos: Position, nodes: number, extra: readonly string[] = [], had?: readonly EngineRow[]): Promise<EngineRow[]> {
  const fen = makeFen(pos.toSetup());
  const mover = pos.turn;
  const sign = mover === 'white' ? 1 : -1;
  // A search stopped between two depths can name one move on two of its lines: its first is the one that counts.
  const rowsOf = (found: Awaited<ReturnType<typeof E.search>>): EngineRow[] => found.filter((l, i) => found.findIndex((x) => x.pv[0] === l.pv[0]) === i).flatMap((l) => {
    const m = l.pv[0] ? parseUciMove(pos, l.pv[0]) : undefined;
    return m ? [{ san: makeSan(pos, m), cp: sign * cpOf(l.score), loss: Math.max(0, winPct(found[0]!.score, mover) - winPct(l.score, mover)) }] : [];
  });
  const rows = had ? [...had] : rowsOf(await E.search({ fen, nodes, lines: 5 }));
  const best = rows[0];
  if (!best) return rows;
  const uciOf = (san: string): string | undefined => {
    const m = parseSan(pos, san);
    return m && isNormal(m) ? standardUci(pos, m) : undefined;
  };
  const missing = extra.flatMap((san) => (rows.some((r) => bareSan(r.san) === bareSan(san)) ? [] : (uciOf(san) ?? [])));
  if (missing.length) {
    // Beside the best in one search, so that what each gives up is read off one search (clickables.ts moveFacts).
    const pair = rowsOf(await E.search({ fen, nodes, lines: missing.length + 1, moves: [uciOf(best.san)!, ...missing] }));
    rows.push(...pair.filter((r) => !rows.some((x) => bareSan(x.san) === bareSan(r.san))));
  }
  return rows;
}

/**
 * The facts a session weighs at a line's end (PLAN.md §5.314; the owner, 2026-12-22: where to end a line "needs to consider
 * many factors that can't be put in a script as hard coded rules"), for each line given or every drilled end below one.
 * `oneplan`: the replies' part alone. It reads what the other commands keep (the explorer's and Stockfish's caches, the
 * batches' Practical reports), and asks Practical only with --ask. It writes nothing to the study and decides nothing.
 */
async function endCardCommand(): Promise<number> {
  const planOnly = command === 'oneplan';
  const o0 = open();
  const chapter0 = chapterOf(o0);
  const given = manyOf('line');
  const all = flags.has('all');
  if (all && given.length > 1) fail('--all takes one --line (a subtree), or none (the whole chapter)');
  const asked = all ? [] : given.map((l) => ourLine(chapter0, l));
  if (!all && !asked.length) need('line');
  // His alternatives are not drilled (§5.255), but the one a line lies in, read as drilled.
  const keep = all ? prefixOf(chapter0) : (() => {
    let path = asked[0]!;
    while (path.length && !nodeAtSans(chapter0, path)) path = path.slice(0, -1);
    return path;
  })();
  const { o, chapter, words: altWords } = drilledOnly(o0, chapter0, keep);
  const state = maybeState(o);
  const side = sideOf(chapter);
  const sign = side === 'white' ? 1 : -1;
  // An archive is a record, not drilled (§5.310): no familiar idea, order or cost is read from one.
  const chapters = o.study.chapters.filter((c) => c === chapter || !(state && isArchive(state, c.id)));
  const lines = all ? lineEnds(chapter, keep) : asked;
  if (!lines.length) fail(`no drilled line ends at or below ${lineOf(chapter, keep) || chapterName(chapter)}`);
  if (all) note(`${command}: ${lines.length} line end(s)`);

  // The chapter with its comments' lines as moves, and the lines asked that it has nowhere.
  const g = graftComments(chapter, []);
  const work = g.chapter;
  for (const sans of lines) {
    let at = nodeAtSans(work, [])!;
    for (const san of sans) {
      const next = nodeAtSans(work, [...at.path, san]);
      if (next) at = next;
      else {
        at.node.children.push({ san, children: [], comments: [], shapes: [], nags: [], startingComments: [] });
        at = nodeAtSans(work, [...at.path, san])!;
      }
    }
  }
  const places = placesOf(chapters);
  const ends = lineEndsOf(chapters);
  const placeAt = (pos: Position) => places.get(positionKeyOf(pos)) ?? ends.get(positionKeyOf(pos));

  const look = await lookups();
  const inStudy = (path: readonly string[]) => nodeAtSans(chapter, path) !== undefined;
  const needed = new Set<string>();
  const plainEnds = lines.filter(inStudy);
  if (all) for (const f of positionsNeeded(chapters, chapter, keep, plainEnds)) needed.add(f);
  else for (const path of lines) for (const f of inStudy(path) ? positionsNeeded(chapters, chapter, path, [path]) : positionsNeeded(withChapter(chapters, work), work, path, [path])) needed.add(f);
  const games = await fetchGames(look, [...needed], command);
  const gamesAt = async (pos: Position): Promise<CompactExplorer | undefined> => {
    const fen = makeFen(pos.toSetup());
    if (!games.has(fen)) {
      const got = await look.explorer(fen);
      if (got) games.set(fen, got);
    }
    return games.get(fen);
  };
  const via = reachVia(chapters, (f) => games.get(f));
  const countOf = (x: { white?: number; draws?: number; black?: number } | undefined) => (x ? (x.white ?? 0) + (x.draws ?? 0) + (x.black ?? 0) : 0);

  // Practical from the kept reports, whole searches (the unread rows too), those a batch gzipped as well.
  const dir = flags.get('dir');
  const practicalPaths = [...listOf('practical'), ...(flags.has('no-batches') ? [] : [join(o.side.dir, 'notes', o.sid, 'batches')]), ...(dir ? [join(dir, 'endcard_out.json')] : [])];
  let reports = readReports(practicalPaths, { gz: true });
  let byFen = new Map<string, typeof reports.positions>();
  const index = () => {
    byFen = new Map();
    for (const p of reports.positions) byFen.set(fenKey(p.fen), [...(byFen.get(fenKey(p.fen)) ?? []), p]);
  };
  index();
  const searchAt = (pos: Position, san?: string) => {
    const fen = makeFen(pos.toSetup());
    return searchesAt(byFen.get(fenKey(fen)) ?? [], fen, san)[0];
  };

  const E = flags.has('no-sf') ? undefined : engines();
  const nodes = num('nodes', 1_000_000);
  const hard = flags.has('no-measure') ? undefined : createEngines({ engine: ENGINE, ...(flags.has('sf-cache') ? { cacheDir: flags.get('sf-cache')! } : {}), ...(flags.has('engines') ? { size: num('engines', 4) } : {}) });
  const M = hard ? createMeasure(hard) : undefined;
  const Mai = flags.has('no-maia') ? undefined : maiaLikely();
  const measured = async (pos: Position, trail: readonly string[], san: string) => {
    if (!M) return undefined;
    const r = await M.rate(pos, trail, san);
    return { san, pFind: r.pFind, expLoss: r.expLoss, cls: r.cls };
  };

  /** Everything at one line but Practical's say, which --ask may still add. */
  interface Built { path: string[]; reach: number; replies: PlanReply[]; trailAfter: string[]; weights: ReturnType<typeof replyWeights>; rest: { moves: number; share: number } }
  const walkOf = (path: readonly string[]) => {
    const pos = startPosition(work)!;
    const at: { pos: Position; trail: string[]; san: string }[] = [];
    const trail: string[] = [];
    for (const san of path) {
      at.push({ pos: pos.clone(), trail: [...trail], san });
      trail.push(makeFen(pos.toSetup()));
      pos.play(parseSan(pos, san)!);
    }
    return { at, end: pos, trail };
  };
  const standsAt = (path: readonly string[], endPos: Position, comment: string, san: string, after: Position): Stands => {
    const child = nodeAtSans(work, [...path, san]);
    const ours = child?.node.children.map((c) => c.san) ?? [];
    if (child && ours.length) return { kind: g.origin.has(child.path.join(' ')) || !inStudy(child.path) ? 'comment' : 'drilled', ours };
    const place = places.get(positionKeyOf(after));
    if (place) return { kind: 'another order', ours: (nodeAtSans(place.chapter, place.path)?.node.children ?? []).map((c) => c.san), where: placeText(place, chapter) };
    const said = shownInSentence(comment, endPos, san);
    if (said) return { kind: 'sentence', ours: [said.ours] };
    return { kind: 'none', ours: [] };
  };

  const build = async (path: string[]): Promise<Built> => {
    const { end, trail } = walkOf(path);
    const node = nodeAtSans(work, path)!.node;
    const here = await gamesAt(end);
    const maia = Mai ? await Mai.port(makeFen(end.toSetup()), path) : undefined;
    const weights = end.isEnd() ? undefined : replyWeights({ total: here?.total ?? 0, moves: (here?.moves ?? []).map((m) => ({ san: m.san, games: m.games })) }, maia ?? null);
    const { list, rest } = likelyReplies(weights, node.children.map((c) => c.san));
    const comment = node.comments.join(' ');
    const trailAfter = [...trail, makeFen(end.toSetup())];
    const replies = (await Promise.all(list.map(async (w): Promise<PlanReply | undefined> => {
      const m = parseSan(end, w.san);
      if (!m) return undefined;
      const pos = end.clone();
      pos.play(m);
      const g1 = await gamesAt(pos);
      const own = (g1?.moves ?? []).flatMap((x) => {
        const s = scoreOf(x, side);
        return s === undefined ? [] : [{ san: x.san, score: s, games: countOf(x) }];
      }).sort((a, b) => b.games - a.games).slice(0, 3);
      const engine = E && !pos.isEnd() ? await engineRows(E, pos, nodes) : undefined;
      const choice = engine ? choiceOf(engine) : undefined;
      const practical = searchAt(pos);
      return { san: w.san, line: lineOf(work, [...path, w.san]), pos, weight: w, stands: standsAt(path, end, comment, w.san, pos), ...(practical ? { practical } : {}), ...(engine ? { engine } : {}), ...(choice ? { choice } : {}), ...(own.length ? { games: own } : {}) };
    }))).filter((r): r is PlanReply => r !== undefined);
    return { path, reach: via(work, path), replies, trailAfter, weights, rest };
  };
  let done = 0;
  const tick = ticking(() => `${command}: ${done} of ${lines.length} line(s); Stockfish ${(E?.counts().cached ?? 0) + (hard?.counts().cached ?? 0)} from --sf-cache, ${(E?.counts().searched ?? 0) + (hard?.counts().searched ?? 0)} searched`, note);
  try {
    const built: Built[] = [];
    for (const path of lines) built.push(await build(path));

    // --ask: one Practical run over every position no report can be read at, the app's rows with the moves that matter here.
    if (flags.has('ask')) {
      const work2 = need('dir');
      if (!state) fail(`${auditStatePath(o.sid)} is missing: Practical is asked with the study's flags (its "practical")`);
      const asks = new Map<string, { moves: string; candidates: string[]; rows: true }>();
      const ask = (pos: Position, moves: string, candidates: readonly (string | undefined)[]) => {
        const k = fenKey(makeFen(pos.toSetup()));
        const had = asks.get(k)?.candidates ?? [];
        asks.set(k, { moves, candidates: [...new Set([...had, ...candidates.filter((x): x is string => x !== undefined)])], rows: true });
      };
      for (const b of built) {
        const last = walkOf(b.path).at.at(-1)!;
        const s = searchAt(last.pos, last.san);
        if (!planOnly && (!s || s.rows.filter(readable).length < 2)) ask(last.pos, lineOf(work, b.path.slice(0, -1)), [last.san]);
        for (const r of b.replies) if (!practicalBest(r.practical) && !r.pos.isEnd()) ask(r.pos, r.line, [...r.stands.ours, engineBest(r)?.san]);
      }
      if (asks.size) {
        mkdirSync(work2, { recursive: true });
        const positions = join(work2, 'endcard.json');
        const out = join(work2, 'endcard_out.json');
        writeFileSync(positions, `${JSON.stringify([...asks.values()], null, 1)}\n`);
        const args = practicalArgs(state, { positions, cache: need('cache'), out, depth: num('depth', 5), explorer: await practicalExplorer(), ...(flags.has('ort-node') ? { ortNode: flags.get('ort-node')! } : {}) });
        if (!args) fail(`${auditStatePath(o.sid)} has no "practical": the flags every Practical run for this study carries`);
        dropStale(o, need('cache'));
        note(`${command} --ask: Practical at depth ${num('depth', 5)} on ${asks.size} position(s) no report can be read at: node scripts/practical.ts ${args.map((a) => (existsSync(a) ? shownPath(a) : a)).join(' ')}`);
        const status = await runPracticalScript(args, ['ignore', 'inherit', 'inherit']);
        if (status !== 0) fail(`Practical ended with status ${status}: run the same command again (it resumes from its report)`);
        reports = readReports(practicalPaths, { gz: true });
        index();
        for (const b of built) for (const r of b.replies) {
          const s = searchAt(r.pos);
          if (s) r.practical = s;
        }
      } else note(`${command} --ask: nothing asked: every position has a report to read`);
    }

    // The moves tried against every reply at Stockfish, and our answer there by the measure of difficulty.
    for (const b of built) {
      const tried = movesToTry(b.replies);
      await Promise.all(b.replies.map(async (r) => {
        if (E && r.engine) r.engine = await engineRows(E, r.pos, nodes, tried.flatMap((san) => moveThere(r.pos, san) ?? []), r.engine);
      }));
      for (const r of b.replies) {
        const answer = r.stands.ours[0] ?? practicalBest(r.practical)?.san ?? engineBest(r)?.san;
        if (answer && parseSan(r.pos, answer)) {
          const t = await measured(r.pos, b.trailAfter, answer);
          if (t) r.toPlay = t;
        }
      }
    }
    const engineWords = [E ? `${await E.name()} at ${nodes.toLocaleString('en')} nodes, one thread` : 'not asked (--no-sf)', hard ? `difficulty by Maia 23M at 2000 and 2200 with ${ENGINE} at ${NODES.toLocaleString('en')} nodes a move` : 'difficulty not measured (--no-measure)'].join('; ');
    const planOf = (b: Built) => onePlan({ line: lineOf(work, b.path), replies: b.replies, rest: b.rest, ...(b.weights ? { weights: b.weights } : {}), measures: E ? ['Practical', 'Stockfish'] : ['Practical'] });
    const sources = `Games: ${look.sourceText}. Practical: ${reports.files} kept report file(s), ${reports.positions.length} positions. The engine: ${engineWords}.`;
    const finish = (texts: readonly string[], json: unknown, head: string) => {
      const whole = `${JSON.stringify({ chapter: chapter.id, source: look.sourceText, engine: engineWords, lines: cardJson(json) }, null, 1)}\n`;
      if (flags.has('out')) writeFileSync(flags.get('out')!, whole);
      if (flags.has('json')) process.stdout.write(whole);
      else say([...(altWords ? [altWords] : []), head, sources, ...texts.flatMap((t) => ['', t])].join('\n'));
      return 0;
    };
    if (planOnly) {
      const plans = built.map(planOf);
      return finish(plans.map((p, i) => `== ${p.line}  [${Number.isNaN(built[i]!.reach) ? 'reach not known' : built[i]!.reach > 0 ? oneIn(built[i]!.reach) : 'no game reaches it'}]\n${onePlanText(p)}`), plans, `${ONE_PLAN_WORDS} Facts for a session to weigh (PLAN.md §5.314): nothing here says where a line should end.`);
    }

    // What the whole card adds: his training, the drilled answers elsewhere, whose moves they are, the cost.
    const files = repoFiles(o, true);
    const { events, problems } = readProgress(new Map([...files].filter(([f]) => f.startsWith('progress/'))));
    if (problems.length) note(`endcard: ${problems.length} progress line(s) could not be read, skipped`);
    const training = new Map(missesOf(chapters, events).map((r) => [r.card, r]));
    const deckStudy = state?.deck ? readStudy(o.side.tree, o.side.where, state.deck.study) : undefined;
    const deck = deckStudy ? deckPositions(deckStudy.chapters) : undefined;
    const deckAt = (pos: Position) => {
      const k = positionKeyOf(pos);
      return deck?.card.has(k) ? `card ${deck.card.get(k)}` : deck?.line.has(k) ? `a line of card ${deck.line.get(k)}` : undefined;
    };
    const drilled = drilledAnswers(chapters);
    const who = whoseMoveOf(o, state, chapter);
    const discussed = discussedIn(o, state, chapter);
    const paused = pausedPlaces(o, chapters);
    const untouched = untouchedPaths(chapter, state?.untouched ?? []);
    const owners = state ? ownerFiles(o, state).filter((f) => f.cid === chapter.id).map((f) => f.chapter) : [];
    const mine = ownerMoves(owners, side);
    const costs = costIndex(chapters);
    const R = await ratingsLookups(look);
    const last = num('last', 4);
    const cards: EndCard[] = [];
    for (const b of built) {
      const { at, end } = walkOf(b.path);
      const own = at.map((x, i) => ({ ...x, i })).filter((x) => x.pos.turn === side).slice(-last);
      const steps: EndStep[] = [];
      for (const x of own) {
        const after = x.pos.clone();
        after.play(parseSan(x.pos, x.san)!);
        const ex = await gamesAt(after);
        const score = ex ? scoreOf(ex, side) : undefined;
        const practicalRow = searchAt(x.pos, x.san);
        const rows = E ? await engineRows(E, x.pos, nodes, [x.san]) : [];
        const row = rows.find((r) => bareSan(r.san) === bareSan(x.san));
        const choice = choiceOf(rows.slice(0, 5));
        const isLast = x.i === b.path.length - 1;
        const equal = isLast ? await equalAt(R.look, b.path.slice(0, x.i), x.san) : undefined;
        const toPlay = await measured(x.pos, x.trail, x.san);
        const move = parseSan(x.pos, x.san)!;
        const record = isNormal(move) ? training.get(moveCard(x.pos, move)) : undefined;
        const card = deckAt(x.pos);
        steps.push({
          move: moveNumbered(x.pos, x.san), san: x.san, gaveUp: pointsGivenUp(x.pos, x.san),
          ...(score !== undefined ? { score, games: countOf(ex) } : {}), ...(equal ? { equal } : {}), ...(practicalRow ? { practical: practicalRow } : {}),
          ...(row ? { cp: row.cp, loss: row.loss, best: rows[0]!.san, bestCp: rows[0]!.cp } : {}), ...(choice ? { choice } : {}), ...(toPlay ? { toPlay } : {}), ...(record ? { training: record } : {}), ...(card ? { deck: card } : {}),
        });
      }
      const real = nodeAtSans(chapter, b.path);
      const inWork = nodeAtSans(work, b.path)!;
      const notes: string[] = [];
      if (real) {
        const w = who.of(b.path);
        notes.push(`its last move: ${w.his ?? w.writer ?? 'of no known writer'}`);
        const why = discussed.of(b.path);
        notes.push(why ? `discussed: ${why}` : 'not discussed');
        if (paused?.(chapter, b.path)) notes.push('PAUSED in training');
        const un = untouchedAt(untouched, b.path);
        if (un) notes.push(`his work in progress (audit.json's untouched: ${un})`);
        if (real.node.comments.some(isTransposeNote)) notes.push('its comment says it transposes: the line goes on elsewhere');
        for (const x of at) if (x.pos.turn === side) {
          const up = nodeAtSans(chapter, b.path.slice(0, x.trail.length))!;
          if (up.node.children.length > 1) notes.push(`${bareSan(up.node.children[0]!.san) === bareSan(x.san) ? 'the main move of' : 'an alternative in'} a choice at ${moveNumbered(x.pos, up.node.children[0]!.san)} (${up.node.children.map((c) => c.san).join(', ')})${bareSan(up.node.children[0]!.san) === bareSan(x.san) ? '' : ', so not scheduled in training'}`);
        }
      }
      const reply = at.at(-2);
      const parentGames = reply ? await gamesAt(reply.pos) : undefined;
      const repliedGames = reply ? parentGames?.moves.find((m) => bareSan(m.san) === bareSan(reply.san))?.games : undefined;
      const beside = reply ? nodeAtSans(work, b.path.slice(0, -2))!.node.children.filter((c) => c.san !== b.path.at(-2) && c.children.length).map((c) => ({ reply: moveNumbered(reply.pos, c.san), ours: c.children[0]!.san })) : [];
      const leaves: EndCard['after'] = [];
      for (const path of leavesBelow(inWork.node, b.path)) {
        const p = nodeAtSans(work, path)!.pos;
        const ex = await gamesAt(p);
        const s = ex ? scoreOf(ex, side) : undefined;
        const found = E && !p.isEnd() && leaves.length < 8 ? await E.search({ fen: makeFen(p.toSetup()), nodes }) : [];
        leaves.push({ line: lineOf(work, path), from: g.origin.has(path.join(' ')) || !inStudy(path) ? 'comment' : 'drilled', ...(found[0] ? { cp: sign * cpOf(found[0].score) } : {}), ...(s !== undefined ? { score: s, games: countOf(ex) } : {}) });
      }
      const top = E && !end.isEnd() ? (await E.search({ fen: makeFen(end.toSetup()), nodes }))[0] : undefined;
      const pv: string[] = [];
      if (top) {
        const p = end.clone();
        for (const uci of top.pv.slice(0, 6)) {
          const m = parseUciMove(p, uci);
          if (!m) break;
          pv.push(makeSan(p, m));
          p.play(m);
        }
      }
      const plan = planOf(b);
      const elsewhere = drilled.filter((d) => !(d.chapter === chapter && b.path.every((s, i) => d.path[i] === s)));
      const answerOfReply = (r: PlanReply) => r.stands.ours[0] ?? practicalBest(r.practical)?.san ?? engineBest(r)?.san;
      const familiar = [
        ...(reply ? [familiarAt(elsewhere, moveNumbered(reply.pos, reply.san), reply.san, b.path.at(-1)!, at.at(-1)!.pos, chapter)] : []),
        ...b.replies.flatMap((r) => {
          const a = answerOfReply(r);
          return a ? [familiarAt(elsewhere, replyText(r), r.san, a, r.pos, chapter)] : [];
        }),
      ];
      const going = b.replies.filter((r) => r.weight.share >= LIKELY && r.stands.kind !== 'drilled' && r.stands.kind !== 'another order').map((r) => {
        const a = answerOfReply(r);
        const m = a ? parseSan(r.pos, a) : undefined;
        const p = r.pos.clone();
        if (m) p.play(m);
        const place = m ? placeAt(p) : undefined;
        return { reply: replyText(r), share: r.weight.share, reach: b.reach * r.weight.share, ...(a ? { ours: a } : {}), ...(place ? { joins: placeText(place, chapter) } : {}) };
      });
      const partial = { steps, plan };
      cards.push({
        line: lineOf(work, b.path), side,
        stands: real ? (real.node.children.length ? 'drilled, and goes on' : 'a drilled line ends here') : g.origin.has(b.path.join(' ')) ? "in a comment's clickable line" : 'NOT IN THE STUDY',
        notes, reach: b.reach,
        ...(reply && parentGames && countOf(parentGames) ? { lastReply: { san: moveNumbered(reply.pos, reply.san), share: (repliedGames ?? 0) / (parentGames.total || countOf(parentGames)), games: countOf(parentGames) } } : {}),
        steps, ...(top ? { engine: { cp: sign * cpOf(top.score), line: lineTextFrom(end, pv) } } : {}), after: leaves, plan, familiar, beside,
        deckAfter: b.replies.flatMap((r) => {
          const d = deckAt(r.pos);
          return d ? [{ reply: replyText(r), card: d }] : [];
        }),
        settled: settledAt(at.at(-1)!.pos, b.path.at(-1)!, end, side),
        cost: real ? costOf(chapters, chapter, b.path, mine, (path) => who.of(path).his, costs) : undefined,
        going, evidence: evidenceOf(partial, engineWords),
      });
      done++;
    }
    return finish(cards.map(endCardText), cards, END_CARD_HEAD);
  } finally {
    tick.stop();
    E?.quit();
    hard?.quit();
    look.close();
  }
}

/** The ends of what stands below a node, as paths. */
function leavesBelow(node: TreeNode, path: readonly string[]): string[][] {
  return node.children.flatMap((c) => (c.children.length ? leavesBelow(c, [...path, c.san]) : [[...path, c.san]]));
}

/* ------------------------------------------------------------------ storms (PLAN.md §5.258) */

/**
 * A pawn storm that has reached us at a line's end (his rule of 2026-12-06 and his words on it, storms.ts): each end with an
 * opponent's pawn in contact on our castled wing, each comment line from it with the contact left at its last position
 * (SETTLED, STILL IN CONTACT), whether its comment says which way to take or how to blockade, and a verdict, CONTACT SETTLED,
 * EXPLAINED or OPEN; the ends with a pawn one move from contact as a note (COMING). No engine unless --sf (the eval at each
 * end with contact). His alternatives and audit.json's untouched left out, as `ends` leaves them.
 */
async function stormsCommand(): Promise<number> {
  const o0 = open();
  const chapter0 = chapterOf(o0);
  const prefix = prefixOf(chapter0);
  const { o, chapter, words: altWords } = drilledOnly(o0, chapter0, prefix);
  if (altWords && !flags.has('json')) say(altWords);
  const state = maybeState(o);
  const side = sideOf(chapter);
  const untouched = untouchedPaths(chapter, state?.untouched ?? []);
  const all = stormEnds(chapter, prefix, side);
  const apart = all.filter((e) => untouchedAt(untouched, e.path) !== undefined);
  const ends = all.filter((e) => untouchedAt(untouched, e.path) === undefined);
  const touching = ends.filter((e) => e.contacts.length);
  const coming = ends.filter((e) => e.coming.length);
  const nodes = num('nodes', 1_000_000);
  const evals = new Map<string, string>();
  let engineName: string | undefined;
  if (flags.has('sf') && touching.length) {
    const E = engines();
    note(`storms --sf: Stockfish at ${touching.length} end(s) with contact`);
    let done = 0;
    const tick = ticking(() => `storms: ${done} of ${touching.length} end(s); Stockfish ${E.counts().cached} from --sf-cache, ${E.counts().searched} searched`, note);
    try {
      await Promise.all(
        touching.map(async (e) => {
          const found = await E.search({ fen: e.fen, nodes });
          if (found[0]) evals.set(e.fen, pawns(found[0].score));
          done++;
        }),
      );
    } finally {
      tick.stop();
    }
    engineName = await E.name();
    E.quit();
  }
  const rows = touching.map((e) => ({
    line: e.line,
    path: e.path,
    contacts: e.contacts,
    contact: contactText(e.contacts, side),
    ...(evals.has(e.fen) ? { eval: evals.get(e.fen) } : {}),
    lines: e.lines.map((l) => ({ line: l.line, path: l.path, settled: l.settled, left: l.left, leftText: contactText(l.left, side) })),
    explained: e.explained,
    explainedWhy: e.explainedWhy,
    verdict: verdictOf(e.lines, e.explained),
  }));
  const count = (v: StormVerdict) => rows.filter((r) => r.verdict === v).length;
  const castled = ends.filter((e) => e.wing).length;
  const inLine = ends.filter((e) => e.settledInLine).length;
  const json = { chapter: chapter.id, line: lineOf(chapter, prefix), side, ...(engineName ? { engine: engineName, nodes } : {}), summary: { ends: ends.length, castled, contact: rows.length, settled: count('CONTACT SETTLED'), explained: count('EXPLAINED'), open: count('OPEN'), coming: coming.length, settledInLine: inLine, untouched: apart.length }, rows, coming: coming.map((e) => ({ line: e.line, path: e.path, coming: e.coming })) };
  if (flags.has('out')) writeFileSync(flags.get('out')!, `${JSON.stringify(json, null, 1)}\n`);
  if (flags.has('json')) {
    process.stdout.write(`${JSON.stringify(json, null, 1)}\n`);
    return 0;
  }
  say(`A pawn storm that has reached us at the line ends of ${lineOf(chapter, prefix) || chapterName(chapter)} (PLAN.md §5.258; his rule of 2026-12-06 and his words: "when black has a successful pawn storm (it reaches our pawns) we need to clarify which way to take and blockade etc."). Contact on our castled wing (the a- to c-files or the f- to h-files, our king on them on its first two ranks; ours: ${side}): an opponent's pawn and one of our pawns on our wing's files that can take each other, or an opponent's pawn that attacks a piece of ours in front of the king (on our wing's files, our first three ranks); rammed pawns are a blockade, no contact. Each comment line from the end: SETTLED when no contact is left on our wing at its last position, else STILL IN CONTACT. EXPLAINED: a sentence of the end's comment with a word of taking or of the blockade (take, capture, recapture, exchange, block, lock, closed, …) and a square or move on our wing. The verdict: CONTACT SETTLED (every line SETTLED), else EXPLAINED, else OPEN. COMING: an opponent's pawn one move from contact, a note.${engineName ? ` The eval at each end: ${engineName}, ${nodes.toLocaleString('en')} nodes, one thread, from White's side.` : ''}`);
  say(`\nSUMMARY: ${ends.length} end(s), our king castled at ${castled}; ${rows.length} with contact on our wing: ${count('CONTACT SETTLED')} CONTACT SETTLED, ${count('EXPLAINED')} EXPLAINED, ${count('OPEN')} OPEN; ${coming.length} COMING; ${inLine} where the drilled line met contact and settled it itself${apart.length ? `; ${apart.length} end(s) in audit.json's untouched, not read` : ''}.`);
  rows.forEach((r, i) => {
    say(`\n${i + 1}. ${r.verdict}  ${r.line}`);
    say(`   contact: ${r.contact}${r.eval ? `; Stockfish ${r.eval}` : ''}`);
    if (!r.lines.length) say('   no comment line from this end');
    for (const l of r.lines) say(`   ${l.settled ? 'SETTLED' : 'STILL IN CONTACT'}  ${l.line}${l.settled ? '' : `\n      left: ${l.leftText}`}`);
    say(`   ${r.explained ? 'EXPLAINED' : 'not explained'}: ${r.explainedWhy}`);
  });
  if (coming.length) {
    say(`\n== COMING (a note, not a fault): ${coming.length} end(s) with an opponent's pawn one move from contact on our wing`);
    for (const e of coming) say(`   ${e.line}\n      ${e.coming.map((c) => `${c.pawn}-${c.to}`).join(', ')}`);
  }
  if (flags.has('all')) {
    const quiet = ends.filter((e) => !e.contacts.length && !e.coming.length);
    say(`\n== no contact, none coming: ${quiet.length} end(s)`);
    for (const e of quiet) say(`   ${e.line}${e.wing ? '' : ' (our king not castled)'}${e.settledInLine ? ' (contact met and settled in the line)' : ''}`);
  }
  if (apart.length) {
    say(`\n== his work in progress (audit.json's untouched): ${apart.length} end(s), not read`);
    for (const e of apart) say(`   ${e.line}`);
  }
  return 0;
}

/* ------------------------------------------------------------------ siblings (PLAN.md §5.243) */

async function siblingsCommand(): Promise<number> {
  const o0 = open();
  const chapter0 = chapterOf(o0);
  // --line may lead into a comment's clickable line (§5.244; recut-small-chapters: "no such line" for 9. Be2 in a line
  // written that batch): the chapter with every comment line put in is read, from the commented move down.
  const wanted = sansOf(flags.get('line') ?? '');
  // His alternatives are not drilled (§5.255): no sibling or twin there, named in the head instead.
  const { o, chapter, words: altWords } = drilledOnly(o0, chapter0, nodeAtSans(chapter0, wanted)?.path ?? []);
  if (altWords) say(altWords);
  const state = maybeState(o);
  const direct = nodeAtSans(chapter, wanted);
  const whole = direct ? undefined : graftComments(chapter, []);
  const inGrafted = whole ? nodeAtSans(whole.chapter, wanted) : undefined;
  if (!direct && !inGrafted) fail(`no such line in ${chapterName(chapter)}, nor in its comments' clickable lines: ${flags.get('line')}`);
  const prefix = direct ? direct.path : inGrafted!.path;
  const commentAt = whole ? [...prefix.keys()].map((i) => whole.origin.get(prefix.slice(0, i + 1).join(' '))).find(Boolean) : undefined;
  const graftAt = commentAt ? commentAt.at : prefix;
  const g = whole ?? graftComments(chapter, prefix);
  if (commentAt) note(`siblings: ${flags.get('line')} stands in the comment at ${commentAt.line}: read with the chapter's comment lines put in as moves`);
  const grafted = withChapter(o.study.chapters, g.chapter);
  // The games for shares and reach: the positions the inventory of the line needs, its comment lines' too, and every
  // position of the chapter with Black to move (the twins' reach), from the cache unless asked (--cache, --offline).
  let games = new PositionMap<CompactExplorer>();
  let source = 'no explorer (--cache not given): shares and reach are "?"';
  if (flags.has('cache')) {
    const look = await lookups();
    const fens = [...new Set([...positionsNeeded(o.study.chapters, chapter, []), ...commentPositions(o.study.chapters, chapter, graftAt)])];
    note(`siblings: ${fens.length} positions' games`);
    games = await fetchGames(look, fens);
    // The positions after the replies whose answers differ: each move's score in the games there.
    const after = siblingPositions({ chapter: g.chapter, prefix, games: (f) => games.get(f) }).filter((f) => !games.has(f));
    if (after.length) for (const [k, v] of await fetchGames(look, after, 'explorer, after the replies')) games.set(k, v);
    look.close();
    source = look.sourceText;
  }
  const via = reachVia(o.study.chapters, (f) => games.get(f));
  const viaGrafted = reachVia(grafted, (f) => games.get(f));
  const reach = (p: readonly string[]) => (g.origin.has(p.join(' ')) ? viaGrafted(g.chapter, p) : via(chapter, p));
  const book = practicalReportsOf(o);
  const fromBook = (fen: string, ours: string, other: string) => {
    const r = book.read(fen, [ours, other]);
    return r ? { ours: r.candidates[0]!.value!, other: r.candidates[1]!.value!, depth: r.depth, source: r.source } : undefined;
  };
  const untouched = untouchedPaths(chapter, state?.untouched ?? []);
  // --ask: Practical on what no report has, as audit.ts practical asks (depth 7, the study's flags), into --dir.
  let practical = fromBook;
  if (flags.has('ask')) {
    const dir = need('dir');
    if (!state) fail(`${auditStatePath(o.sid)} is missing: Practical is asked with the study's flags (its "practical")`);
    const lacking = siblingAsks({ chapter: g.chapter, prefix, games: (f) => games.get(f) }).filter((a) => !fromBook(a.fen, a.ours, a.other));
    const tw = twins({ chapter: g.chapter, origin: g.origin, prefix, reach: () => 0 });
    const twinAsks = tw.flatMap((t) => [{ path: t.a.path, ours: t.a.move, other: t.b.move }, { path: t.b.path, ours: t.b.move, other: t.a.move }]).flatMap((x) => {
      const at = nodeAtSans(g.chapter, x.path);
      return at && parseSan(at.pos, x.other) ? [{ fen: makeFen(at.pos.toSetup()), moves: lineOf(g.chapter, x.path), ours: x.ours, other: x.other }] : [];
    }).filter((a) => !fromBook(a.fen, a.ours, a.other));
    const positions = [
      ...lacking.map((a) => ({ moves: lineOfFen(g.chapter, a.fen), candidates: [a.ours, a.other] })),
      ...twinAsks.map((a) => ({ moves: a.moves, candidates: [a.ours, a.other] })),
    ].filter((p) => p.moves);
    if (positions.length) {
      mkdirSync(dir, { recursive: true });
      const file = join(dir, 'siblings-positions.json');
      writeFileSync(file, `${JSON.stringify(positions, null, 1)}\n`);
      const out = join(dir, 'siblings-practical.json');
      const args = practicalArgs(state, { positions: file, cache: need('cache'), out, depth: 7, explorer: await practicalExplorer(), ...(flags.has('ort-node') ? { ortNode: flags.get('ort-node')! } : {}) });
      if (!args) fail(`${auditStatePath(o.sid)} has no "practical": the flags every Practical run for this study carries`);
      dropStale(o, need('cache'));
      note(`siblings --ask: Practical at depth 7 on ${positions.length} position(s) no report has: node scripts/practical.ts ${args.map((a) => (existsSync(a) ? shownPath(a) : a)).join(' ')}`);
      const status = await runPracticalScript(args, ['ignore', 'inherit', 'inherit']);
      if (status !== 0) fail(`Practical ended with status ${status}: run the same command again (it resumes from its report)`);
      const more = practicalBook(readReports([out]).positions);
      practical = (fen, ours, other) => {
        const r = more.read(fen, [ours, other]);
        return r ? { ours: r.candidates[0]!.value!, other: r.candidates[1]!.value!, depth: r.depth, source: r.source } : fromBook(fen, ours, other);
      };
    }
  }
  const findingsWith = (sf?: ReadonlyMap<string, { ours: number; other: number }>) => rankSiblings(siblingFindings({ chapter: g.chapter, origin: g.origin, prefix, chapters: o.study.chapters, games: (f) => games.get(f), reach, practical, ...(sf ? { sf } : {}), untouched }));
  // --sf (§5.244): Stockfish on both moves only where it can change a reading: TRANSPOSES, SAME MOVE POSSIBLE and BETTER BY
  // (Stockfish makes them NOT PLAYABLE), not the NOT PLAYABLE (illegal) and NOT MEASURED mass, a capture met by the
  // recapture or his work in progress. On the main chapter it asked every legal reply outside its group (about 1,100
  // searches) and ran silent for 30 minutes on his PC (batches/ends-2026-12-01). The count first, a line a minute.
  let sf: Map<string, { ours: number; other: number }> | undefined;
  if (flags.has('sf')) {
    sf = new Map();
    const nodes = num('nodes', 1_000_000);
    const side = sideOf(chapter);
    const sign = side === 'white' ? 1 : -1;
    const asks = findingsWith().filter((f) => f.legal && !f.recapture && !f.untouched && (f.kind === 'TRANSPOSES' || f.kind === 'SAME MOVE POSSIBLE' || f.kind === 'BETTER BY')).map((f) => {
      const at = nodeAtSans(g.chapter, f.reply.path)!;
      return { fen: makeFen(at.pos.toSetup()), pos: at.pos, ours: f.reply.ours, other: f.move };
    });
    note(`siblings --sf: Stockfish at ${nodes.toLocaleString('en')} nodes on ${asks.length} position(s), two moves each (TRANSPOSES, SAME MOVE POSSIBLE, BETTER BY: the readings it can change)`);
    if (asks.length) {
      const E = engines();
      const scoreOf = async (pos: Position, san: string) => {
        const m = parseSan(pos, san);
        if (!m || !isNormal(m)) return Number.NaN;
        const found = await E.search({ fen: makeFen(pos.toSetup()), nodes, moves: [standardUci(pos, m)] });
        return (sign * cpOf(found[0]!.score)) / 100;
      };
      const t0 = Date.now();
      let shown = t0;
      for (const [i, a] of asks.entries()) {
        sf.set(sfKey(a.fen, a.ours, a.other), { ours: await scoreOf(a.pos, a.ours), other: await scoreOf(a.pos, a.other) });
        if (Date.now() - shown >= 60_000) {
          shown = Date.now();
          note(`  siblings --sf: ${i + 1} of ${asks.length} position(s), ${((shown - t0) / 60000).toFixed(1)} min`);
        }
      }
      E.quit();
      note(`  siblings --sf: ${asks.length} of ${asks.length} position(s), ${((Date.now() - t0) / 60000).toFixed(1)} min`);
    }
  }
  const findings = findingsWith(sf);
  // Twins over the chapter with its comment lines (§5.244): a move of ours in a comment line against a drilled one; two in comment lines are left out.
  const tw = twins({ chapter: g.chapter, origin: g.origin, prefix, reach, practical, untouched });
  say(`Games: ${source}. Practical: ${book.files} report file(s) read (${book.positions} positions; --practical and the study's batch folders), compared within one report's entry only${flags.has('ask') ? '; what none had asked at depth 7 (--ask)' : ''}.`);
  const theirsName = sideOf(chapter) === 'white' ? 'Black' : 'White';
  say(`The same move in similar positions (PLAN.md §5.243; his rule of 2026-12-01, rules.md section 2) in ${lineOf(chapter, prefix) || chapterName(chapter)}. Siblings: at a position with ${theirsName} to move, the replies that have an answer of ours (drilled, or the first move of ours in a clickable line of the comment there) grouped by that answer; each reply outside the largest group (on a tie, the group whose replies are played most) against the group's move. TRANSPOSES: the group's move there reaches a position the study has by another order (only a move order differs). Practical's gap of ${SAME_GAP} points or less: SAME MOVE POSSIBLE; more: BETTER BY N (ours ahead); NOT PLAYABLE: illegal, or with --sf ${LOSING_PAWNS.toFixed(2)} or more behind ours or under -${LOSING_PAWNS.toFixed(2)}; NOT MEASURED: legal, no report has both, no transposition. A reason in the comment on our move: a sentence naming the group's move, or with "unlike", "as against", "instead of", "rather than", "in place of", "compared"; in the comment on our move before the reply, a sentence naming the reply with the group's move or with our answer and a word of cause ("If Black stops it with ...h6, g4 is our first option."); a sentence with "not" alone, or one naming the reply in words only ("if the knight leaves f6"), is shown, not counted. Twins: positions of ours in two lines (not siblings, not the same position) with every piece of ours on the same square and ${theirsName}'s set-up differing in at most ${TWIN_RULE.pieces} pieces (castling one) and ${TWIN_RULE.pawns} pawn, with ${TWIN_RULE.more} more of ${theirsName}'s pieces and pawns off their first squares in common than apart, met with different moves. Ranked: TRANSPOSES and SAME MOVE POSSIBLE with no reason first, then NOT MEASURED with none, then the rest; most reached first in each.`);
  say(siblingCounts(findings, tw));
  say('\n== siblings');
  for (const f of findings.filter((x) => !x.recapture)) say(siblingText(f));
  // A capture met by the recapture is no difference worth a line (§5.244): apart, one line each.
  const back = findings.filter((x) => x.recapture);
  if (back.length) {
    say(`\n== met by the recapture (${back.length}, apart: the reply captures and we take back on its square)`);
    for (const f of back) say(`  ${recaptureText(f)}`);
  }
  say('\n== twins');
  for (const t of tw.filter((x) => !inLine(x))) say(twinText(t));
  if (tw.some(inLine)) {
    say("\n== twins with one side in a comment's clickable line (apart; two in comment lines are not paired)");
    for (const t of tw.filter(inLine)) say(twinText(t));
  }
  if (flags.has('out')) writeFileSync(flags.get('out')!, `${JSON.stringify({ chapter: chapter.id, line: lineOf(chapter, prefix), source, siblings: findings.map(({ reply, ...f }) => ({ ...f, reply: { ...reply } })), twins: tw }, null, 1)}\n`);
  return 0;
}

/** A position of a chapter as the line from move 1 that first reaches it. */
function lineOfFen(chapter: Chapter, fen: string): string {
  for (const v of visits(chapter)) if (fenKey(makeFen(v.after.toSetup())) === fenKey(fen)) return lineOf(chapter, v.path);
  return '';
}

/** The moves of ours he gets wrong in repertoire training (§5.250): the progress log against the chapters and the idea deck. */
function missesCommand(): number {
  const o = open();
  const state = notesOf(o).read(auditStatePath(o.sid)) === undefined ? undefined : stateOf(o);
  const named = flags.has('chapter') ? [chapterOf(o)] : undefined;
  const fromDeck = state?.deck?.chapters?.map((id) => o.study.chapters.find((c) => c.id === id)).filter((c): c is Chapter => c !== undefined);
  const chapters = named ?? (fromDeck?.length ? fromDeck : o.study.chapters);
  const files = new Map<string, string>();
  for (const dev of o.side.tree.list('progress')) for (const f of o.side.tree.list(`progress/${dev}`)) {
    const text = o.side.tree.read(`progress/${dev}/${f}`);
    if (text !== undefined) files.set(`progress/${dev}/${f}`, text);
  }
  const { events, problems } = readProgress(files);
  if (problems.length) note(`misses: ${problems.length} progress line(s) could not be read, skipped`);
  const deckStudy = state?.deck ? readStudy(o.side.tree, o.side.where, state.deck.study) : undefined;
  const sinceText = flags.get('since');
  const since = sinceText === undefined ? undefined : Date.parse(`${sinceText}T00:00:00Z`);
  if (since !== undefined && Number.isNaN(since)) fail(`--since ${sinceText}: a date as YYYY-MM-DD`);
  const rows = missesOf(chapters, events, deckStudy ? deckPositions(deckStudy.chapters) : undefined, since);
  const moves = chapters.reduce((n, c) => n + [...visits(c)].filter((v) => v.ours).length, 0);
  const json = `${JSON.stringify({ study: o.sid, chapters: chapters.map((c) => c.id), at: o.side.where, since: sinceText, deck: deckStudy?.meta.id, rows: flags.has('all') ? rows : rows.filter((r) => listed(r)) }, null, 1)}\n`;
  if (flags.has('out')) writeFileSync(flags.get('out')!, json);
  if (flags.has('json')) process.stdout.write(json);
  else say(`${chapters.map(chapterName).join(', ')} (${o.side.where}${sinceText ? `, reviews from ${sinceText}` : ''})\n${missesText(rows, moves, { all: flags.has('all'), deck: deckStudy?.meta.name })}`);
  return 0;
}

/** The data repo's files the app reads for its index, the progress log and the settings, from the checkout (or its commit). */
/**
 * Whether every line of a chapter through a node is paused, by the progress log's line marks as the app reads them
 * (`markLines`): where a note's home is chosen, a paused place is the last choice (the trial study, 2026-12-16).
 */
function pausedPlaces(o: Opened, chapters: readonly Chapter[]): NoteHomes['paused'] {
  const files = new Map<string, string>();
  const t = o.side.tree;
  for (const dev of t.list('progress')) for (const f of t.list(`progress/${dev}`)) {
    const text = t.read(`progress/${dev}/${f}`);
    if (text !== undefined) files.set(`progress/${dev}/${f}`, text);
  }
  if (!files.size) return undefined;
  const replay = new Replay(DEFAULT_PARAMS);
  replay.add(readProgress(files).events);
  const marks = lineMarksOf(replay.states.keys(), (card) => replay.eventsOf(card));
  if (![...marks.values()].includes('paused')) return undefined;
  const lines = markLines(combineIndex(chapters.map((c) => indexChapter(o.sid, c))), marks).index.lines;
  const byChapter = new Map<string, typeof lines>();
  for (const l of lines) byChapter.set(l.cid, [...(byChapter.get(l.cid) ?? []), l]);
  return (chapter, path) => {
    const through = (byChapter.get(chapter.id) ?? []).filter((l) => l.path.length >= path.length && path.every((s, i) => l.path[i] === s));
    return through.length > 0 && through.every((l) => l.paused);
  };
}

function repoFiles(o: Opened, progress: boolean): Map<string, string> {
  const files = new Map<string, string>();
  const t = o.side.tree;
  for (const sid of t.list('studies')) for (const f of t.list(`studies/${sid}`)) {
    const text = t.read(`studies/${sid}/${f}`);
    if (text !== undefined) files.set(`studies/${sid}/${f}`, text);
  }
  if (progress) for (const dev of t.list('progress')) for (const f of t.list(`progress/${dev}`)) {
    const text = t.read(`progress/${dev}/${f}`);
    if (text !== undefined) files.set(`progress/${dev}/${f}`, text);
  }
  return files;
}

/**
 * The route pools of the study (§5.261), as the app finds them: every repertoire study of the side, the paused lines from the
 * progress log, the max from --max, else settings.json's train.routePoolMoves (off reads as the default), else 2.
 */
function routesOf(o: Opened, extra: Pick<PoolsIn, 'noCopies' | 'his' | 'played' | 'games' | 'wayFens'> = {}): { report: PoolsReport; maxFrom: string } {
  const files = repoFiles(o, true);
  const { studies, unreadable } = studiesFromFiles(files);
  if (unreadable.length) note(`pools: ${unreadable.length} file(s) of the data repo can't be read, left out: ${unreadable.slice(0, 3).map((u) => u.path).join(', ')}${unreadable.length > 3 ? ', …' : ''}`);
  let max = DEFAULT_ROUTE_MOVES;
  let maxFrom = `the default, ${DEFAULT_ROUTE_MOVES}: settings.json has no train.routePoolMoves`;
  const settings = o.side.tree.read(SETTINGS_FILE);
  const parsed = settings === undefined ? undefined : parseSettings(settings);
  const written = parsed?.ok ? parsed.value.fields.some(([k]) => k === 'routePoolMoves') : false;
  if (parsed?.ok && written) {
    const v = parsed.value.train.routePoolMoves;
    if (v === 0) maxFrom = `settings.json has route pools off; read at the default, ${DEFAULT_ROUTE_MOVES}`;
    else {
      max = v;
      maxFrom = "settings.json's train.routePoolMoves";
    }
  } else if (settings !== undefined && !parsed?.ok) maxFrom = `the default, ${DEFAULT_ROUTE_MOVES}: settings.json can't be read`;
  if (flags.has('max')) {
    max = num('max', DEFAULT_ROUTE_MOVES);
    if (!(Number.isInteger(max) && max >= 1)) fail('--max takes a whole number of own moves, 1 or more');
    maxFrom = '--max';
  }
  const replay = new Replay(DEFAULT_PARAMS);
  replay.add(readProgress(files).events);
  const marks = lineMarksOf(replay.states.keys(), (card) => replay.eventsOf(card));
  const cids = chaptersNamed(o).map((c) => c.id);
  try {
    const report = poolsReport({ studies, sid: o.sid, max, marks, ...(cids.length ? { cids } : {}), ...extra });
    return { report, maxFrom };
  } catch (e) {
    fail(e instanceof Error ? e.message : String(e));
  }
}

/** `pools` (§5.261): the pools, the lines that end at a drilled position but do not pool, and the copies with a home each. */
async function poolsCommand(): Promise<number> {
  const o = open();
  const state = maybeState(o);
  const whose = new Map<string, ReturnType<typeof whoseMoveOf>>();
  const his = (chapter: Chapter, path: readonly string[]): boolean => {
    let w = whose.get(chapter.id);
    if (!w) whose.set(chapter.id, (w = whoseMoveOf(o, state, chapter)));
    return w.of(path).his !== undefined;
  };
  // The most played order only from the explorer's answers already cached (Lichess's): never a request.
  let played: ((chapter: Chapter, path: readonly string[]) => number | undefined) | undefined;
  if (flags.has('cache')) {
    const look = createLookups({ cacheDir: need('cache'), token: '', offline: true });
    opened.push(look);
    const before = (chapter: Chapter, path: readonly string[]) => {
      const at = nodeAtSans(chapter, path.slice(0, -1));
      return at ? makeFen(at.pos.toSetup()) : undefined;
    };
    const fens = [...new Set(continuedTwiceAt(o.study.chapters).flatMap((g) => g.orders.map((x) => before(x.chapter, x.path))).filter((f): f is string => f !== undefined))];
    const answers = new Map<string, CompactExplorer>();
    for (const fen of fens) {
      const ex = await look.explorer(fen);
      if (ex) answers.set(fen, ex);
    }
    note(`pools: the explorer's cache answers ${answers.size} of the ${fens.length} positions before the copies' move orders (nothing asked)`);
    played = (chapter, path) => {
      const fen = before(chapter, path);
      const m = fen === undefined ? undefined : answers.get(fen)?.moves.find((x) => bareSan(x.san) === bareSan(path.at(-1)!));
      return m ? m.white + m.draws + m.black : undefined;
    };
  }
  // The ways' weights by the games (§5.262), from the explorer's cache alone: the positions read
  // first, then the report again with the answers the cache holds.
  let games: PoolsIn['games'];
  if (flags.has('cache')) {
    const wayFens = new Set<string>();
    routesOf(o, { noCopies: true, wayFens });
    const look = createLookups({ cacheDir: need('cache'), token: '', offline: true });
    opened.push(look);
    const answers = new Map<string, CompactExplorer>();
    for (const fen of wayFens) {
      const ex = await look.explorer(fen);
      if (ex) answers.set(fen, ex);
    }
    note(`pools: the explorer's cache answers ${answers.size} of the ${wayFens.size} positions on the pools' ways (nothing asked)`);
    games = (fen) => {
      const ex = answers.get(fen);
      return ex && { total: ex.total, moves: ex.total ? ex.moves.map((m) => ({ uci: m.uci, san: m.san, share: (m.white + m.draws + m.black) / ex.total })) : [] };
    };
  }
  const { report, maxFrom } = routesOf(o, { his, ...(played ? { played } : {}), ...(games ? { games } : {}) });
  if (flags.has('out')) writeFileSync(need('out'), `${JSON.stringify(report, null, 1)}\n`);
  say(flags.has('json') ? JSON.stringify(report, null, 1) : poolsText(report, maxFrom));
  return 0;
}

/* ------------------------------------------------------------------ alternatives (PLAN.md §5.284) */

/**
 * Where an alternative line would fit (§5.284, the owner's word of 2026-12-13): writes nothing to the study. Stockfish (the
 * fixed-node screen engine) at every drilled position of ours from move N reached 1 in 5,000 or more; Practical (the study's
 * flags) once over every position with a candidate; the same-plan test with ChessDB's best, else Stockfish's, past the
 * chapter; Black's likely replies from the explorer; his misses from every device's progress log.
 */
async function alternativesCommand(): Promise<number> {
  const o0 = open();
  const chapter0 = chapterOf(o0);
  const prefix = prefixOf(chapter0);
  // His marked "[ALTERNATIVE]" lines are not drilled (§5.255): not scanned, named in the head. §5.283's are drilled.
  const { o, chapter, words: altWords } = drilledOnly(o0, chapter0, prefix);
  const state = stateOf(o);
  const cfg = state.alternatives ?? {};
  const settings = { fromMove: num('from-move', cfg.fromMove ?? ALT_DEFAULTS.fromMove), practicalGap: num('practical-gap', cfg.practicalGap ?? ALT_DEFAULTS.practicalGap), sfGap: num('sf-gap', cfg.sfGap ?? ALT_DEFAULTS.sfGap), refuteGap: state.grow?.risk?.refuteGap ?? ALT_DEFAULTS.refuteGap, refuteAt: state.grow?.risk?.refuteAt ?? ALT_DEFAULTS.refuteAt, ...(state.grow?.conflict ? { conflict: state.grow.conflict } : {}), ...(state.grow?.cdbTie ? { cdbTie: state.grow.cdbTie } : {}) };
  if (!(settings.fromMove >= 1) || !(settings.practicalGap >= 0) || !(settings.sfGap >= 0)) fail('--from-move takes a move number (1 or more), --practical-gap points and --sf-gap pawns (0 or more)');
  const depth = num('practical-depth', 5);
  if (![1, 3, 5, 7].includes(depth)) fail("--practical-depth is 1, 3, 5 or 7 (the panel's depths)");
  const dir = flags.get('dir') ?? join(tmpdir(), `repworks-alternatives-${o.sid}-${chapter.id}`);
  mkdirSync(dir, { recursive: true });
  dropStale(o, need('cache'));
  const look = await lookups();
  // The reach of every position, every move order (the inventory's count), as moves reads it.
  const fens = positionsNeeded(o.study.chapters, chapter, prefix);
  const games = await fetchGames(look, fens, 'alternatives: the games for reach');
  const inv = inventory(o.study.chapters, chapter, prefix, (fen) => games.get(fen), ownerFiles(o, state).map((f) => f.chapter));
  const reachOf = (path: readonly string[]): number | undefined => (path.length < 2 ? 1 : inv.rows.find((r) => r.path.length === path.length - 2 && r.path.every((x, i) => x === path[i]))?.replies.find((x) => x.san === path.at(-2))?.reachAll);
  // His misses (§5.250): what he played in training in place of our move, by the position of ours.
  const files = new Map<string, string>();
  for (const dev of o.side.tree.list('progress')) for (const f of o.side.tree.list(`progress/${dev}`)) {
    const text = o.side.tree.read(`progress/${dev}/${f}`);
    if (text !== undefined) files.set(`progress/${dev}/${f}`, text);
  }
  const missRows = missesOf([chapter], readProgress(files).events);
  const missedAt = new Map<string, { san: string; n: number }[]>();
  for (const r of missRows) missedAt.set(r.card.split('|')[1]!, r.instead);
  const E = engines();
  const nodes = num('nodes', 1_000_000);
  note(`alternatives: ${await E.name()} at ${nodes.toLocaleString('en')} nodes; Practical at depth ${depth} with the study's flags into ${shownPath(dir)}; his misses from ${files.size} progress file(s)`);
  const cpFor = (pos: Position, score: Parameters<typeof cpOf>[0]) => (pos.turn === 'white' ? 1 : -1) * cpOf(score);
  const ports: AltPorts = {
    async sf(pos, opt = {}) {
      const ucis = (opt.moves ?? []).flatMap((san) => {
        const m = parseSan(pos, san);
        return m && isNormal(m) ? [standardUci(pos, m)] : [];
      });
      if (opt.moves && !ucis.length) return [];
      if (pos.isEnd()) return [];
      const found = await E.search({ fen: makeFen(pos.toSetup()), nodes, ...(ucis.length ? { moves: ucis } : { lines: opt.lines ?? 1 }) });
      return found.flatMap((l) => {
        const m = l.pv[0] ? parseUciMove(pos, l.pv[0]) : undefined;
        return m ? [{ san: makeSan(pos, m), cp: cpFor(pos, l.score) }] : [];
      });
    },
    async practical(asks) {
      const pin = join(dir, 'alternatives-positions.json');
      const pout = join(dir, 'alternatives-practical.json');
      writeFileSync(pin, `${JSON.stringify(asks.map((a) => ({ moves: a.moves, candidates: a.candidates })), null, 1)}\n`);
      const args = practicalArgs(state, { positions: pin, cache: need('cache'), out: pout, depth, explorer: await practicalExplorer(), ...(flags.has('ort-node') ? { ortNode: flags.get('ort-node')! } : {}) });
      if (!args) fail(`${auditStatePath(o.sid)} has no "practical": the flags every Practical run for this study carries`);
      note(`alternatives: Practical at depth ${depth} on ${asks.length} position(s): node scripts/practical.ts ${args.map((a) => (existsSync(a) ? shownPath(a) : a)).join(' ')}`);
      const status = await runPracticalScript(args, ['ignore', 'ignore', 'inherit']); // its table not on stdout: --json prints the notes alone
      if (status === 4) fail('alternatives: Practical stopped (the explorer or ChessDB, its words above); nothing was written: run the same command again (Practical resumes from its report)');
      if (status !== 0) note(`alternatives: Practical exited ${status}: the candidates it did not value read NO: NOT EQUAL ("gave no value")`);
      const out = new Map<string, Map<string, number | undefined>>();
      if (!existsSync(pout)) return out;
      for (const p of (JSON.parse(readFileSync(pout, 'utf8')) as { positions: PracticalPosition[] }).positions) {
        if (!p.fen) continue;
        out.set(fenKey(p.fen), new Map(p.candidates.map((c) => [c.san, practicalValued(c) ? c.value : undefined])));
      }
      return out;
    },
    async chessdbScores(pos) {
      const a = await look.chessdb(makeFen(pos.toSetup()));
      return a?.status === 'ok' && a.moves?.length ? a.moves.map((m) => ({ san: m.san, cp: m.score })) : undefined;
    },
    async chessdbBest(pos) {
      const a = await look.chessdb(makeFen(pos.toSetup()));
      const best = a?.status === 'ok' ? [...(a.moves ?? [])].sort((x, y) => y.score - x.score)[0] : undefined;
      return best?.san;
    },
    async replies(pos) {
      const ex = await look.explorer(makeFen(pos.toSetup()));
      if (!ex) return undefined;
      return ex.moves.map((m) => {
        const n = (m.white ?? 0) + (m.draws ?? 0) + (m.black ?? 0);
        return { san: m.san, share: ex.total ? n / ex.total : 0, games: n };
      });
    },
    reach: reachOf,
    missed: (pos) => missedAt.get(positionKeyOf(pos)) ?? [],
    fenKey,
  };
  const scan = await scanAlternatives(chapter, prefix, ports, settings);
  E.quit();
  look.close();
  note(`Stockfish: ${E.counts().searched} search(es) run, ${E.counts().cached} answered from --sf-cache`);
  const head = `${altWords ? `${altWords}\n` : ''}Games: ${look.sourceText}. Stockfish: ${await E.name()} at ${nodes.toLocaleString('en')} nodes, one thread. Practical: depth ${depth}, the study's flags.`;
  const text = flags.has('json')
    ? `${JSON.stringify(altScanNotes(scan), null, 1)}\n`
    : `${head}\n${altScanText(scan, chapter, `${chapterName(chapter)}${prefix.length ? ` at or below ${lineOf(chapter, prefix)}` : ''}`, (p) => nodeAtSans(chapter, p)!.pos)}\n`;
  if (flags.has('out')) writeFileSync(flags.get('out')!, text);
  process.stdout.write(text);
  return 0;
}

/* ------------------------------------------------------------------ grow and compare (PLAN.md §5.289) */

/** A flag given several times (MANY), one value a time. */
const manyOf = (name: string): string[] => (flags.get(name) ?? '').split('\n').map((x) => x.trim()).filter(Boolean);

/** `"<line where we move> => <move>: <reason>"`, a system's own move or a plan move with why (the reason is kept in calls.json). */
/** The Maia that deep mode and compare's depth read a reply's share by where the games are thin: its name with the rating. */
function maiaNameNow(): string {
  return `Maia 3 (23M, with history) at ${maiaEloFor(FILTER.ratings ?? [])}`;
}

/**
 * Maia's likelihood of each move (deep mode, compare's depth): the app's Maia, the 23M model with the moves before as
 * history, at the rating the app reads his filter by; one question at a time, each position asked once. `wrap` takes each
 * question as it is sent (grow counts it as a part).
 */
function maiaLikely(wrap: (next: Promise<{ san: string; prob: number }[] | undefined>) => Promise<{ san: string; prob: number }[] | undefined> = (p) => p): { port: (fen: string, path: readonly string[]) => Promise<{ san: string; prob: number }[] | undefined>; asked: () => number } {
  const maiaElo = maiaEloFor(FILTER.ratings ?? []);
  const memo = new Map<string, Promise<{ san: string; prob: number }[] | undefined>>();
  let tail: Promise<unknown> = Promise.resolve();
  let asked = 0;
  const port = (fen: string, path: readonly string[]): Promise<{ san: string; prob: number }[] | undefined> => {
    const k = fenKey(fen);
    if (!memo.has(k)) {
      const run = async () => {
        useModel('23m');
        const before: string[] = [];
        const p = Chess.default();
        for (const san of path) {
          before.push(makeFen(p.toSetup()));
          const m = parseSan(p, san);
          if (!m) return undefined;
          p.play(m);
        }
        asked++;
        return (await askMaia(Chess.fromSetup(parseFen(fen).unwrap()).unwrap(), maiaElo, before)).moves.map((m) => ({ san: m.san, prob: m.prob }));
      };
      const next = tail.then(run, run);
      tail = next.catch(() => undefined);
      memo.set(k, wrap(next));
    }
    return memo.get(k)!;
  };
  return { port, asked: () => asked };
}

function moveAt(text: string, flag: string): { at: string; move: string; reason: string } {
  const m = /^(.*?)\s*=>\s*([^:\s]+)\s*:\s*(.+)$/s.exec(text);
  if (!m || !m[3]!.trim()) fail(`--${flag} takes "<the line where we move> => <move>: <the reason>" (the reason is logged with the choice): ${text}`);
  return { at: m[1]!.trim(), move: m[2]!.trim(), reason: m[3]!.trim() };
}

/** A system's definition as a file (`--plan`): what the flags take, kept in the batch's folder. */
interface GrowPlan {
  cut?: string[];
  force?: { at: string; move: string; reason: string }[];
  prefer?: { at: string; move: string; reason: string }[];
  /** A sentence for our move, by the line to and with it. */
  sentences?: Record<string, string>;
}

/**
 * A system's subtree grown under the audit's own rules (grow.ts, growrun.ts): our move at each position by the close-call
 * rules, the replies by the judge's shares, bars and width rule, the most reached first; then the judge itself on the
 * result, in this process, until it names nothing. Writes --dir/tree.json (resumed), ops.json, calls.json, grow.md,
 * judge-check.txt, grow-parts.txt and practical/.
 */
async function growCommand(): Promise<number> {
  let o0 = open();
  // An earlier decision's ops (`--after <its work folder or ops.json>`, given in the order applied): the study is grown with
  // them applied, as `apply --ops a.json,b.json` will apply both (the batch h4-deep-2026-12-16: decision 1 moved an order's
  // subtree under 6. g4, decision 2's cut of 6. g4 took it away unseen, and a reply decision 1 left in a comment needed
  // drilling once decision 2 led into it). Each one's root is judged again on the result of both (below).
  const afters = manyOf('after').map((a) => {
    const file = existsSync(join(a, 'ops.json')) ? join(a, 'ops.json') : a;
    if (!existsSync(file)) fail(`grow: --after: no such folder or ops file: ${a}`);
    const raw = JSON.parse(readFileSync(file, 'utf8')) as Ops | Ops[];
    const ops = Array.isArray(raw) ? raw : [raw];
    const info = join(dirname(file), 'grow.json');
    const meta = existsSync(info) ? (JSON.parse(readFileSync(info, 'utf8')) as { root?: string; chapter?: string; system?: string }) : {};
    return { file, ops, ...meta };
  });
  if (afters.length) {
    const done = applied(o0.study.chapters, afters.flatMap((a) => a.ops));
    if (done.errors.length) fail(`grow: --after: the earlier ops do not apply:\n  ${done.errors.join('\n  ')}`);
    o0 = { ...o0, study: { ...o0.study, chapters: done.chapters } };
    note(`grow: grown on the study with ${afters.map((a) => `${shownPath(a.file)}${a.root ? ` (${a.root})` : ''}`).join(', then ')} applied first; apply them in that order before this run's ops.json`);
  }
  const chapter0 = chapterOf(o0);
  const state = stateOf(o0);
  if (header(chapter0, 'FEN')) fail('grow: a chapter from another start position is not grown');
  const exploreOut = flags.get('explore-out');
  const dir = need('dir');
  const pdir = join(dir, 'practical');
  mkdirSync(pdir, { recursive: true });
  const plan: GrowPlan = flags.has('plan') ? (JSON.parse(readFileSync(flags.get('plan')!, 'utf8')) as GrowPlan) : {};
  const { o, chapter } = drilledOnly(o0, chapter0, []);
  const side = sideOf(chapter);
  const white = side === 'white';
  const rootSans = canonical(sansOf(need('line'))) ?? fail(`grow: --line does not play from move 1: ${flags.get('line')}`);
  const rootPos = positionAt(rootSans)!;
  if (rootPos.turn !== side) fail(`grow: --line is the position where we move (${side} to move); after ${lineOfPath(rootSans)} it is the opponent's move`);
  const system = flags.get('system') ?? 'grow';
  // What the system cuts, and the notes that led into it (their subtrees moved whole).
  const cutPaths = [...manyOf('cut'), ...(plan.cut ?? [])].map((c) => {
    const at = nodeAtSans(chapter, sansOf(c)) ?? fail(`grow: --cut: no such line in ${chapterName(chapter)}: ${c}`);
    if (!at.path.length || at.path.length % 2 !== (white ? 1 : 0)) fail(`grow: --cut takes a line to and with a move of ours (it goes with all below it): ${c}`);
    return at.path;
  });
  const keyOfLine = (line: string, flag: string) => {
    const path = canonical(sansOf(line)) ?? fail(`--${flag}: not a line from move 1: ${line}`);
    return positionKeyOf(positionAt(path)!);
  };
  const rootKey = positionKeyOf(rootPos);
  const forces = [...manyOf('force').map((f) => moveAt(f, 'force')), ...(plan.force ?? [])];
  const prefers = [...manyOf('prefer').map((f) => moveAt(f, 'prefer')), ...(plan.prefer ?? [])];
  const forced = new Map(forces.map((f) => [keyOfLine(f.at, 'force'), { move: f.move, reason: f.reason }] as const));
  const prefer = new Map(prefers.map((f) => [keyOfLine(f.at, 'prefer'), { move: f.move, reason: f.reason }] as const));
  // A branch of a choice (two moves of ours at the root, PLAN.md §5.283 and §5.284) forced at the root: the tree is grown
  // below that branch (the batch oo-replies-2026-12-17 grew 6. O-O-O's replies one by one and wrote the ops by hand). The
  // branch's move stays with its comments, its subtree is cut and grown again, the other branches and the choice stand; the
  // study's moves of ours below it are kept (forced) unless the batch forces or prefers another there, or cuts it (--cut a
  // line to and with it below the branch: that position is grown afresh).
  const rootAt = nodeAtSans(chapter, rootSans);
  const rootForced = forced.get(rootKey);
  const sanAt = (pos: Position, san: string) => {
    const m = parseSan(pos, san);
    return m ? makeSan(pos, m) : undefined;
  };
  const choiceHere = rootAt ? studyChoices(o.study.chapters).find((c) => c.cid === chapter.id && c.path.join(' ') === rootAt.path.join(' ')) : undefined;
  const isUnder = (p: readonly string[], top: readonly string[]) => p.length >= top.length && top.every((x, i) => p[i] === x);
  // One move of ours at the root, no choice (§5.296, the batch h2-sidelines-2026-12-18: a subtree re-homed under 9. h4 could
  // not be grown on, "one position, one move"): grown on below it as below a choice's branch, the move kept (forced) with
  // its comments. --cut of the move grows another in its place; --force of another move without that cut is refused.
  const plainSan = !choiceHere && rootAt && rootAt.node.children.length === 1 && !cutPaths.some((c) => c.length === rootAt.path.length + 1 && isUnder(c, rootAt.path) && c.at(-1) === rootAt.node.children[0]!.san) ? rootAt.node.children[0]!.san : undefined;
  if (plainSan !== undefined) {
    if (rootForced && sanAt(rootPos, rootForced.move) !== sanAt(rootPos, plainSan)) fail(`grow: the study plays ${plainSan} at ${lineOfPath(rootSans)} already: one position, one move. To grow ${rootForced.move} in its place, give --cut "${lineOf(chapter, [...rootAt!.path, plainSan])}" with the --force; without either, the tree is grown on below ${plainSan}, kept.`);
    if (!rootForced) forced.set(rootKey, { move: sanAt(rootPos, plainSan)!, reason: `The study's move at the root, kept: the tree is grown on below it (--cut ${lineOf(chapter, [...rootAt!.path, plainSan])} grows another in its place).` });
  }
  const branchSan = plainSan ?? (choiceHere && rootForced ? [choiceHere.main, ...choiceHere.alternatives].find((m) => sanAt(rootPos, m) !== undefined && sanAt(rootPos, m) === sanAt(rootPos, rootForced!.move)) : undefined);
  const branchPath = branchSan !== undefined ? [...rootAt!.path, branchSan] : undefined;
  if (branchPath && cutPaths.some((c) => isUnder(branchPath, c))) fail(`grow: --cut takes out the branch ${lineOf(chapter, branchPath)} that --force names at the root: give --force alone to grow below the branch (the choice stands), or cut it and grow another move.`);
  // --keep-below (§5.296, the batch h2-sidelines-2026-12-18: below 8. g5 his drilled 8... Ne8 9. Nf3 went into a comment line
  // with his comment, and the batch wrote the ops by hand): what stands below the branch (or the root's move) stays drilled
  // as it is, his comments with it, and the tree only adds to it. Without it, what stood below is cut and grown again.
  const keepBelow = flags.has('keep-below');
  if (keepBelow && !branchPath) fail(`grow: --keep-below keeps what stands below the root's move (a branch of a choice given by --force, or the study's one move there), and ${lineOfPath(rootSans)} has none in ${chapterName(chapter)}`);
  const below = (p: readonly string[]) => branchPath !== undefined && p.length > branchPath.length && isUnder(p, branchPath);
  const cutsInside = cutPaths.filter(below);
  // The study's moves of ours below the branch, kept as they stand (forced): each position's first move left after --cut.
  const kept: { line: string; move: string; why?: string }[] = [];
  const notKept: string[] = [];
  const unsaid: string[] = [];
  // --regrow (PLAN.md §5.308; the batch ne2-regrow-2026-12-21: grown on below 5. Ne2, its 47 moves below were kept as
  // forced and nothing was regrown, and a cut of 5. Ne2 was refused because the root then went on in another chapter):
  // below the root's move only his discussed moves are kept (judge's meaning, §5.258: corrections.md, audit.json's
  // exceptions or width.keep, a review list he answered); every other move is grown again by the rules, his named for review.
  const regrow = flags.has('regrow');
  if (regrow && keepBelow) fail('grow: --regrow grows below the root\'s move afresh and --keep-below keeps what stands there: give one');
  if (regrow && !branchPath) fail(`grow: --regrow grows afresh below the root's move (the study's one move at the root, or a branch of a choice given by --force), and ${lineOfPath(rootSans)} has none in ${chapterName(chapter)}`);
  const discussedHere = regrow ? discussedIn(o, state, chapter) : undefined;
  const whoseHere = regrow ? whoseMoveOf(o, state, chapter) : undefined;
  const regrown: { line: string; move: string; his: boolean }[] = [];
  if (branchPath) {
    const branchLine = lineOf(chapter, branchPath);
    for (const v of visits(chapter)) {
      if (!below(v.path)) continue;
      if (v.node.comments.some((t) => t.trim() && !isTransposeNote(t))) unsaid.push(`${lineOf(chapter, v.path)}: "${v.node.comments.filter((t) => !isTransposeNote(t)).join(' ').replace(/\s+/g, ' ').slice(0, 300)}"`);
      if (!v.ours || cutsInside.some((c) => isUnder(v.path, c))) continue;
      const first = v.parent.children.find((x) => !cutsInside.some((c) => isUnder([...v.path.slice(0, -1), x.san], c)));
      if (first !== v.node) {
        notKept.push(lineOf(chapter, v.path));
        continue;
      }
      const key = positionKeyOf(v.before);
      if (forced.has(key) || prefer.has(key)) continue;
      const move = sanAt(v.before, v.node.san)!;
      const why = discussedHere?.of(v.path);
      if (discussedHere && !why) {
        regrown.push({ line: lineOf(chapter, v.path), move, his: whoseHere!.of(v.path).his !== undefined });
        continue;
      }
      forced.set(key, { move, reason: why ? `His move below the branch ${branchLine}, discussed (${why}): kept as it stands (--regrow).` : `The study's move below the branch ${branchLine}, kept as it stands (--cut ${lineOf(chapter, v.path)} grows this position afresh).` });
      kept.push({ line: lineOf(chapter, v.path.slice(0, -1)), move, ...(why ? { why } : {}) });
    }
  }
  const based = cutAndReroot(o.study.chapters, chapter, cutPaths.filter((c) => !below(c)), branchPath ? [branchPath] : []);
  if (based.errors.length) fail(`grow: the cuts could not be made:\n  ${based.errors.join('\n  ')}`);
  // With --keep-below the tree is grown as if below the branch were empty (its places and line ends are the rest of the
  // study's), but what is written leaves it standing: only the cuts given (one inside the branch grows that position afresh).
  const written0 = keepBelow ? cutAndReroot(o.study.chapters, chapter, cutPaths, []) : based;
  if (written0.errors.length) fail(`grow: the cuts could not be made:\n  ${written0.errors.join('\n  ')}`);
  const standing = keepBelow ? (written0.chapters.find((c) => c.id === chapter.id) ?? chapter) : undefined;
  const baseChapter = based.chapters.find((c) => c.id === chapter.id)!;
  const places = placesOf(based.chapters);
  // A drilled position the study continues nowhere (a line end of ours, no note) is a place too: an order into it ends with
  // a note, as into any other (oo-replies-2026-12-17). The branch's own end is the tree's root move, never one.
  const ends = lineEndsOf(based.chapters);
  const branchKey = branchPath ? positionKeyOf(nodeAtSans(chapter, branchPath)!.pos) : undefined;
  if (branchKey) ends.delete(branchKey);
  const there = places.get(rootKey);
  // Where a cut at --line cannot help (the batches polish-bb4 and polish-c5 of 2026-12-20): --line is an order that ends in a
  // note, or the position goes on at another place; the message names the note and the place, and the --line to give.
  const rootNote = rootAt && !rootAt.node.children.length && 'comments' in rootAt.node ? rootAt.node.comments.find((t) => isTransposeNote(t)) : undefined;
  const elsewhere = there && !(there.chapter.id === chapter.id && there.path.join(' ') === (rootAt?.path ?? rootSans).join(' '));
  if (there && !branchPath && (rootNote || elsewhere)) fail(`grow: ${lineOfPath(rootSans)} goes on at another place of the study, ${placeText(there, baseChapter)}${rootNote ? `: its line ends in the note "${rootNote.replace(/\s+/g, ' ').trim()}", which keeps it going there` : ''}. A --cut here cannot help: grow the system there, --line "${lineOf(there.chapter, there.path)}"${there.chapter.id === chapter.id ? '' : ` --chapter ${there.chapter.id}`} with --cut "${lineOf(there.chapter, [...there.path, nodeAtSans(there.chapter, there.path)?.node.children[0]?.san ?? '<our move>'])}"; the notes that lead into the root keep leading there, to the system.`);
  if (there && !branchPath) fail(`grow: the study continues from ${lineOfPath(rootSans)} already (${placeText(there, baseChapter)}): one position, one move. Give the move the system replaces with --cut "<the line to and with it>"; its subtree is cut, and the notes that lead into it take what stood below them.${choiceHere ? ` Or, to grow below one branch of the choice here (${[choiceHere.main, ...choiceHere.alternatives].join(', ')}) and keep the choice, --force "${lineOfPath(rootSans)} => <the branch's move>: <the reason>".` : ''}`);
  const branchThere = branchKey ? places.get(branchKey) : undefined;
  if (branchThere) fail(`grow: the position after the branch ${lineOf(chapter, branchPath!)} goes on at ${placeText(branchThere, baseChapter)} as well: one position, one place. Grow it there.`);
  const width = widthOf(state);
  const { limits } = limitsOf(state);
  const numbers = { ...GROW_DEFAULTS, ...(state.grow ?? {}), risk: { ...RISK_DEFAULTS, ...(state.grow?.risk ?? {}) }, sharp: { ...GROW_DEFAULTS.sharp, ...(state.grow?.sharp ?? {}) }, conflict: { ...GROW_DEFAULTS.conflict, ...(state.grow?.conflict ?? {}) }, cdbTie: { ...GROW_DEFAULTS.cdbTie, ...(state.grow?.cdbTie ?? {}) } };
  // The thin bar (the owner, 2026-12-16: "each reply has <20 games. So the win-rate information isn't very trustworthy"):
  // no data-backed move rests on fewer games, and in deep mode a reply's share under it is Maia's.
  numbers.thin = num('thin', numbers.thin);
  // ChessDB's answers an exploration made stale are dropped before the cache folder is read, as `moves` does (PLAN.md §5.309;
  // the batch swap-ne2-2026-12-21: grow read 10. Qh5 at the cached +0.48, 3.6 win points behind, under CONFLICT's bar; the
  // screen after it asked again, had +0.40, 4.2 behind, and flagged it). A kept report taken in its place still holds the
  // old evals, so each such position's rows take ChessDB's answer of now. Kept over a resumed run (stale-fens.json).
  const staleFile = join(dir, 'stale-fens.json');
  const staleFens = new Set<string>([...(existsSync(staleFile) && !flags.has('fresh') ? (JSON.parse(readFileSync(staleFile, 'utf8')) as string[]) : []), ...dropStale(o0, need('cache')).fens]);
  if (staleFens.size) writeFileSync(staleFile, `${JSON.stringify([...staleFens])}\n`);
  let settings = growSettings({ floor: lowestBar(), width: width.rule, limits, likelyOneIn: state.likely?.oneIn ?? LIKELY_ONE_IN, depth: num('depth', 10), numbers });
  const look = await lookups();
  const explorer = await practicalExplorer();
  const ort = flags.has('ort-node') ? { ortNode: flags.get('ort-node')! } : {};
  const parts = new Map<string, Part>();
  // Each run's parts are kept in grow-parts.json as it goes (after every batch), so a run that stopped and the run that
  // resumed it are added up (the batch h4-plan-2026-12-16: F's 98 minutes were in a run that stopped, and grow-parts.txt
  // showed the 6 of the run that resumed it). --fresh starts them again with the tree.
  const runStart = Date.now();
  const partsFile = join(dir, 'grow-parts.json');
  // `running`: written each minute while the run goes (PLAN.md §5.307: a run killed from outside left no parts, and
  // grow-parts.txt missed it); a run read back as `running` was killed or cut off, its parts as of its last minute.
  type GrowRunParts = { started: string; ms: number; ended: 'stopped' | 'done' | 'running'; parts: Part[] };
  let earlierRuns: GrowRunParts[] = [];
  if (!flags.has('fresh') && existsSync(partsFile)) {
    try {
      earlierRuns = (JSON.parse(readFileSync(partsFile, 'utf8')) as { runs: GrowRunParts[] }).runs ?? [];
    } catch {
      earlierRuns = [];
    }
  }
  const running = new Map<string, { n: number; since: number; c0: { cache: number; asked: number } }>();
  // A part still running counts its time so far (a run killed in the middle of one keeps it).
  const thisRun = (ended: GrowRunParts['ended']): GrowRunParts => {
    const now = Date.now();
    const list = [...parts.values()].map((p) => ({ ...p }));
    for (const [name, r] of running) {
      if (r.n <= 0) continue;
      const had = list.find((p) => p.name === name);
      if (had) had.ms += now - r.since;
      else list.push({ name, ms: now - r.since, cache: 0, asked: 0, note: '' });
    }
    return { started: new Date(runStart).toISOString(), ms: now - runStart, ended, parts: list };
  };
  const saveParts = (ended: GrowRunParts['ended']) => writeFileSync(partsFile, `${JSON.stringify({ runs: [...earlierRuns, thisRun(ended)] }, null, 1)}\n`);
  const partsTicker = setInterval(() => {
    try {
      saveParts('running');
    } catch {
      // The next minute, or the end, writes them.
    }
  }, 60_000);
  partsTicker.unref();
  // A part's wall time is the time some call of it was running (calls side by side are not added up), its counts those of its counters.
  const part = async <T>(name: string, what: string, work: () => Promise<T>, count: () => { cache: number; asked: number } = () => ({ cache: 0, asked: 0 })): Promise<T> => {
    const r = running.get(name) ?? { n: 0, since: 0, c0: { cache: 0, asked: 0 } };
    if (r.n++ === 0) Object.assign(r, { since: Date.now(), c0: count() });
    running.set(name, r);
    try {
      return await work();
    } finally {
      if (--r.n === 0) {
        const c1 = count();
        const had = parts.get(name) ?? { name, ms: 0, cache: 0, asked: 0, note: what };
        parts.set(name, { ...had, note: had.note || what, ms: had.ms + Date.now() - r.since, cache: had.cache + c1.cache - r.c0.cache, asked: had.asked + c1.asked - r.c0.asked });
      }
    }
  };
  const gamesCount = () => look.counts().explorer;

  // The root's reach over every move order the study has (the inventory's count), on the study as the system leaves it.
  const withRoot = nodeAtSans(baseChapter, rootSans) ? baseChapter : applyOps(baseChapter, { chapter: baseChapter.id, lines: [lineOfPath(rootSans)] }).chapter;
  const rootStudy = withChapter(based.chapters, withRoot);
  // Only the ways into the root (as a line end's row counts them): not the games of every reply beside it.
  const rootFens = positionsNeeded(rootStudy, withRoot, rootSans, [rootSans]);
  const rootGames = await part('games', 'the explorer: the ways into the root, and the replies after each move of ours', () => fetchGames(look, rootFens, 'grow: the games on the ways into the root'), gamesCount);
  const rootVia = reachVia(based.chapters, (f) => rootGames.get(f));
  let rootReach = rootVia(withRoot, rootSans);
  if (Number.isNaN(rootReach)) fail(`grow: the reach of ${lineOfPath(rootSans)} is not known (the games on a way into it are missing): run without --offline, or with the explorer that has them`);

  // Maia's likelihood of each move (deep mode): the app's Maia, the 23M model with the moves before as history, at the
  // rating the app reads his filter by; one question at a time, each position asked once.
  const maiaName = maiaNameNow();
  const maia = maiaLikely((next) => part('Maia (deep mode)', `${maiaName}: each reply's share where the games after our move are under ${numbers.thin}`, () => next, () => ({ cache: 0, asked: maia.asked() })));
  const likelyPort = maia.port;

  // A root no game reaches (the batch h2-apply-2026-12-16: four of his lines ended on Black's move past the games, and grow
  // refused each): the line the games reach times Maia's likelihood of each opponent's move after it, as deep mode reads a
  // reply under the thin bar; said in grow.md's head.
  let pastGames: PastGames | undefined;
  if (rootReach === 0) {
    const prefixReach = (prefix: readonly string[]) => {
      const c = nodeAtSans(withRoot, prefix) ? withRoot : applyOps(withRoot, { chapter: withRoot.id, lines: [lineOfPath(prefix)] }).chapter;
      return rootVia(c, prefix);
    };
    pastGames = await part('Maia (past the games)', `${maiaName}: the root's reach past the games`, () => reachPastGames(rootSans, side, prefixReach, { games: (f) => look.explorer(f), likely: likelyPort }, numbers.thin), gamesCount);
    if (!pastGames || !(pastGames.reach > 0)) fail(`grow: the reach of ${lineOfPath(rootSans)} is not known: no game reaches it, and ${pastGames ? `${maiaName} gives ${pastGames.steps.filter((x) => x.share === 0).map((x) => x.move).join(', ')} no chance` : `the games on the way to where they end are missing (run without --offline, or with the explorer that has them)`}`);
    rootReach = pastGames.reach;
    note(`grow: ${lineOfPath(rootSans)}: ${pastGamesText(pastGames, maiaName)}: ${oneIn(rootReach)}`);
  }

  // Deep mode (the owner, 2026-12-16: "Both H1 and H2 needs to be extended similarly to the current 7. g4 for the
  // comparison to make sense ... it deserves to be deep, even if we have to use Maia likelihood at the end"): the system is
  // grown down to the reach at which the existing system's drilled lines end (their median, by the same measure), along
  // its likely replies, a reply's share Maia's where the games are under the thin bar, and drilled whole.
  // Grown deep by default (PLAN.md §5.308; the owner, 2026-12-21, after 5. Ne2's "17 positions of ours against 58": "It
  // doesn't cover nearly the same depth as Bd3"; his decision "Fix tools then regrow"): where another system is played at
  // the root (a different move of ours from its position, in any repertoire or trial chapter of the side, any study of the
  // data repo, by any move order), the tree is grown as deep as it, the one with the most below it, unless --deep-like
  // names one or --no-deep-like "<reason>" opts out.
  const systemMove = forced.get(rootKey)?.move;
  const likeSources: SystemSource[] = flags.has('deep-like-from')
    ? (() => {
      const other = openSide(flags.get('deep-like-from')!) ?? fail(`--deep-like-from: ${flags.get('deep-like-from')} is not a data repo checkout`);
      return otherStudies({ side: other, sid: '' }).filter((x) => x.kind === 'repertoire' && !x.archived).map((x) => ({ sid: x.id, name: x.name, chapters: x.chapters }));
    })()
    : [{ sid: o.sid, name: o.study.meta.name, chapters: o.study.chapters }, ...otherStudies(o).filter((x) => x.kind === 'repertoire' && !x.archived).map((x) => ({ sid: x.id, name: x.name, chapters: x.chapters }))];
  // --deep-like-chapter <chapter id> (or <study id>/<chapter id>): the other system read in that chapter only (5. Bd3 in
  // JX3v8kXM's k2kyJU1R, where a trial chapter holds a larger copy of it with a trial of its own below).
  const likeChapter = flags.get('deep-like-chapter');
  const chapterOk = (x: SystemAt) => likeChapter === undefined || likeChapter === x.chapter.id || likeChapter === `${x.sid}/${x.chapter.id}`;
  const atRoot = systemsAt(likeSources, rootKey, sideOf, side).filter(chapterOk);
  const others = atRoot.filter((x) => systemMove === undefined || bareSan(x.move) !== bareSan(systemMove));
  const sysText = (x: SystemAt) => systemAtText(x, lineOf, chapterName);
  const noDeep = flags.get('no-deep-like');
  if (flags.has('no-deep-like') && !noDeep?.trim()) fail('--no-deep-like takes the reason, kept in grow.md: --no-deep-like "<why this system is not grown as deep as the other>"');
  if (noDeep !== undefined && (flags.has('deep-like') || flags.has('deep-floor') || likeChapter !== undefined)) fail('grow: --no-deep-like with --deep-like, --deep-like-chapter or --deep-floor: give one');
  if (likeChapter !== undefined && !atRoot.length && !flags.has('deep-like')) fail(`grow: --deep-like-chapter ${likeChapter}: no move of ours at ${lineOfPath(rootSans)} there, by any move order`);
  let likeBy: 'given' | 'itself' | undefined;
  let likeAt: SystemAt | undefined;
  if (flags.has('deep-like')) {
    const given = canonical(sansOf(flags.get('deep-like')!)) ?? fail(`--deep-like: not a line from move 1: ${flags.get('deep-like')}`);
    if (given.length % 2 !== (white ? 1 : 0) || !positionAt(given)) fail(`--deep-like takes a line to and with a move of ours, the existing system's (its drilled lines below are measured): ${flags.get('deep-like')}`);
    const key = positionKeyOf(positionAt(given.slice(0, -1))!);
    const found = systemsAt(likeSources, key, sideOf, side).filter(chapterOk).filter((x) => sanAt(positionAt(given.slice(0, -1))!, x.move) === sanAt(positionAt(given.slice(0, -1))!, given.at(-1)!));
    // The grown chapter first (the batch's own), then the one with the most below it.
    likeAt = found.find((x) => x.sid === o.sid && x.chapter.id === chapter.id) ?? found[0];
    if (!likeAt) fail(`--deep-like: no repertoire or trial chapter of the side ${likeChapter !== undefined ? `named ${likeChapter} ` : ''}${flags.has('deep-like-from') ? `in ${flags.get('deep-like-from')}` : 'in the data repo'} plays ${given.at(-1)} after ${lineOfPath(given.slice(0, -1))}, by any move order: ${flags.get('deep-like')}`);
    if (lineOfPath(likeAt.path) !== lineOfPath(given.slice(0, -1)) || likeAt.chapter.id !== chapter.id) note(`grow: --deep-like: ${lineOfPath(given.slice(0, -1))} goes on at ${lineOf(likeAt.chapter, likeAt.path)}${likeAt.chapter.id === chapter.id ? '' : ` (${likeAt.study}, chapter "${chapterName(likeAt.chapter)}")`}: read there`);
    likeBy = 'given';
  } else if (noDeep === undefined && !flags.has('deep-floor') && others.length) {
    likeAt = otherSystem(atRoot, systemMove)!;
    likeBy = 'itself';
    note(`grow: deep mode by itself (PLAN.md §5.308): another system is played at the root, ${sysText(likeAt)}; grown as deep as it (--no-deep-like "<reason>" opts out)`);
  }
  let likeSingle: { line: string; ends: LineEnd[]; at: SystemAt; by: 'given' | 'itself' } | undefined;
  let deep: { like?: { line: string; spread: NonNullable<ReturnType<typeof spreadOf>>; maiaEnds: number; ends: LineEnd[]; at: SystemAt; by: 'given' | 'itself' }; floor: number } | undefined;
  if (likeAt || flags.has('deep-floor')) {
    let floor = flags.has('deep-floor') ? 1 / num('deep-floor', 0) : undefined;
    if (floor !== undefined && !(floor > 0 && floor <= 1)) fail('--deep-floor takes N, a reach of 1 in N');
    let like: NonNullable<typeof deep>['like'];
    if (likeAt) {
      const likePath = [...likeAt.path, likeAt.move];
      const at = likeAt.path;
      const likeGames = await part('games', '', () => fetchGames(look, positionsNeeded(likeAt!.chapters, likeAt!.chapter, at, [at]), 'grow: the games on the ways into --deep-like'), gamesCount);
      const reach0 = reachVia(likeAt.chapters, (f) => likeGames.get(f))(likeAt.chapter, at);
      if (!(reach0 > 0)) fail(`grow: the reach of ${lineOfPath(at)} (--deep-like${likeBy === 'itself' ? ', taken by itself' : ''}) is not known${likeBy === 'itself' ? '; --no-deep-like "<reason>" grows at the judge\'s bars' : ''}`);
      const ends = await part('depth (--deep-like)', "the existing system's line ends (past its notes too, where the position goes on), each reach by the games, by Maia where they are thin", () => systemLineEnds(likeAt!.chapter, likePath, reach0, { games: (f) => look.explorer(f), likely: likelyPort }, numbers.thin, followPlaces({ side: flags.has('deep-like-from') ? openSide(flags.get('deep-like-from')!)! : o.side, sid: likeAt!.sid }, likeAt!.chapters, side)), gamesCount);
      // A single-move branch (PLAN.md §5.310; the batch simplify-bb4-2026-12-22, fault 5): the existing system is the move alone,
      // nothing below it, so its depth is met by any move in its place. No deep mode: grown at the judge's bars, like any branch.
      const likeNode = nodeAtSans(likeAt.chapter, likePath)?.node;
      if (floor === undefined && likeNode && !likeNode.children.length && ends.length === 1 && !ends[0]!.noted) likeSingle = { line: lineOfPath(likePath), ends, at: likeAt, by: likeBy! };
      const spread = spreadOf(ends.map((e) => e.reach)) ?? fail(`grow: no line end below ${lineOfPath(likePath)} (--deep-like) has a reach`);
      floor ??= spread.median;
      like = { line: lineOfPath(likePath), spread, maiaEnds: ends.filter((e) => e.maia).length, ends, at: likeAt, by: likeBy! };
      note(likeSingle ? `grow: ${lineOfPath(likePath)} is a single-move branch, so the like depth is the move itself, met at once: no deep mode, grown at the judge's bars` : `grow: deep mode: ${lineOfPath(likePath)} has ${spreadText(spread)}; grown to ${oneIn(floor)}`);
    }
    if (!likeSingle) deep = { ...(like ? { like } : {}), floor: floor! };
    if (!likeSingle) settings = { ...settings, floor: floor!, bar: settings.floor, depth: flags.has('depth') ? num('depth', 10) : 30, deep: { thin: numbers.thin, maia: maiaName } };
  }

  const stamp = JSON.stringify({ root: lineOfPath(rootSans), cuts: cutPaths.map((c) => lineOfPath(c)), forces, prefers, ...(branchPath ? { branch: lineOfPath(branchPath), kept: kept.map((k) => ({ line: k.line, move: k.move })) } : {}), ...(regrow ? { regrow: true } : {}), practical: state.practical ?? [], explorer: sourceKey(look.source), floor: Math.round(1 / settings.floor), width: [width.rule.narrow, width.rule.wide, width.rule.oneIn, width.rule.floor ?? 0], limits, likely: settings.likelyOneIn, depth: settings.depth, numbers, ...(deep ? { deep: { floor: Math.round(1 / deep.floor), thin: numbers.thin, maia: maiaName } } : {}) });
  const treeFile = join(dir, 'tree.json');
  let tree: GrowTree;
  if (existsSync(treeFile) && !flags.has('fresh')) {
    tree = JSON.parse(readFileSync(treeFile, 'utf8')) as GrowTree;
    if (tree.stamp !== stamp) fail(`grow: ${shownPath(treeFile)} was grown on other settings (the root, the cuts, the forced or plan moves, the explorer, the bars, the width rule, whether the limits decide (PLAN.md §5.316), deep mode (taken by itself where another system is played at the root since PLAN.md §5.308) or --regrow differ): --fresh grows it again (what Practical answered is kept in ${shownPath(pdir)} and the caches), or give another --dir.`);
    note(`grow: resumed from ${shownPath(treeFile)}: ${Object.values(tree.nodes).filter((n) => n.chosen).length} position(s) chosen`);
    tree.rootReach = rootReach;
  } else tree = newTree({ study: o.sid, chapter: chapter.id, system, root: rootSans, reach: rootReach, stamp });

  // The study's own replies at each position with the opponent to move, with our answers (the root's siblings).
  const answered = new Map<string, { san: string; ours: string }[]>();
  for (const c of based.chapters) for (const v of visits(c)) {
    if (v.ours || !v.node.children.length) continue;
    const k = positionKeyOf(v.before);
    if (!(answered.get(k) ?? []).some((x) => x.san === v.node.san)) answered.set(k, [...(answered.get(k) ?? []), { san: v.node.san, ours: v.node.children[0]!.san }]);
  }
  const sign = white ? 1 : -1;
  const posOf = (fen: string) => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
  // Quit after each growing loop (its processes ended while the judge runs) and made again when a later loop asks.
  const E19 = reusablePool(() => createEngines({ engine: 'sf19', ...(flags.has('sf-cache') ? { cacheDir: flags.get('sf-cache')! } : {}), ...(flags.has('engines') ? { size: num('engines', 4) } : {}) }));
  const sf19 = () => E19.get();
  const sfCount = () => ({ cache: E19.counts().cached, asked: E19.counts().searched });
  // The screen's own node count (audit.ts moves: 1,000,000), so its answers are the ones `moves --since` reads from --sf-cache.
  const screenNodes = num('nodes', 1_000_000);
  // Practical: one report a depth, resumed; every position asked so far in its inputs file beside it.
  const asked = { 5: new Map<string, { moves: string; candidates: string[]; rows?: true; label: string }>(), 7: new Map<string, { moves: string; candidates: string[]; rows?: true; label: string }>(), maia: new Map<string, { moves: string; candidates: string[]; rows?: true; label: string }>() };
  for (const d of [5, 7] as const) {
    const f = join(pdir, `grow-d${d}.json`);
    if (existsSync(f)) for (const x of JSON.parse(readFileSync(f, 'utf8')) as { moves: string; candidates: string[]; rows?: true; label: string }[]) asked[d].set(lineFenKey(x.moves) ?? x.moves, x);
  }
  let runs = 0;
  // Other systems' kept reports (§5.266's reuse, the same rule: the position, the settings, the moves asked, every row done,
  // at most --reuse-days old): grow's reports in the study's batch folders and in --reuse-from folders (a batch's other
  // work folders), so a position another system of the batch asked the same way is not searched again. --no-reuse: none.
  const reuseDays = num('reuse-days', state.screen?.reuseDays ?? REUSE_DAYS);
  if (!(reuseDays >= 0)) fail('--reuse-days takes 0 or more (0: no age limit)');
  const reuseRoots = [join(o.side.dir, 'notes', o.sid, 'batches'), ...manyOf('reuse-from')];
  const reuseArgs = (depth: 5 | 7): string[] => {
    if (flags.has('no-reuse')) return [];
    const files = [...new Set(reuseRoots.flatMap((r) => keptScreens(r, depth, [pdir], new RegExp(`^grow-d${depth}_out\\.json(\\.gz)?$`))))].filter((f) => existsSync(f.replace(/_out\.json(\.gz)?$/, '.json')));
    return files.length ? [...files.flatMap((f) => ['--reuse', f]), '--reuse-days', String(reuseDays)] : [];
  };
  let reusedPositions = 0;
  // `maia`: Practical with Maia's likelihood for the replies (--maia-only), depth 5, where Practical has no row or its top
  // rests on UNVALUED replies (his rule of 2026-12-16), in files of its own.
  const practicalPort = async (asks: readonly PracticalAsk[], depth: 5 | 7, maia = false): Promise<Map<string, ReportCandidate[]>> => {
    const tag = maia ? 'maia' : `d${depth}`;
    const store = asked[maia ? 'maia' : depth];
    const pin = join(pdir, `grow-${tag}.json`);
    const pout = join(pdir, `grow-${tag}_out.json`);
    for (const a of asks) {
      const k = fenKey(a.node.fen);
      const had = store.get(k) ?? { moves: a.node.line, candidates: [], label: `grow ${system}: ${a.node.line}` };
      for (const c of a.candidates) if (!had.candidates.some((x) => bareSan(x) === bareSan(c))) had.candidates.push(c);
      // The panel's rows need a candidate named beside them (practical-lib): with none, the rows alone are the candidates.
      if (a.rows && had.candidates.length) had.rows = true;
      store.set(k, had);
    }
    writeFileSync(pin, `${JSON.stringify([...store.values()], null, 1)}\n`);
    const a0 = [...(practicalArgs(state, { positions: pin, cache: need('cache'), out: pout, depth, explorer, ...ort }) ?? fail(`${auditStatePath(o.sid)} has no "practical": the flags every Practical run for this study carries`)), ...(maia ? ['--maia-only'] : reuseArgs(depth))];
    const summary = join(pdir, `grow-${tag}_summary.json`);
    // This run's positions the kept report already answers (with every candidate named): what came from it.
    const keptBefore = existsSync(pout) ? (JSON.parse(readFileSync(pout, 'utf8')) as { positions: { fen: string; candidates: { san: string }[] }[] }).positions : [];
    const fromReport = asks.filter((a) => keptBefore.some((p) => fenKey(p.fen) === fenKey(a.node.fen) && a.candidates.every((c) => p.candidates.some((x) => bareSan(x.san) === bareSan(c))))).length;
    runs++;
    note(`grow: Practical ${maia ? "with Maia's replies (no row, or the top UNVALUED)" : `depth ${depth}`} on ${asks.length} position(s): node scripts/practical.ts ${a0.map((x) => (existsSync(x) ? shownPath(x) : x)).join(' ')}`);
    const t0 = Date.now();
    const ran = await runOwn([PRACTICAL_SCRIPT, ...a0, '--summary', summary], { name: 'practical.ts', stdio: ['ignore', 'ignore', 'inherit'], tail: 8 });
    const status = practicalStatus(ran.status, summary);
    const sum = existsSync(summary) ? (JSON.parse(readFileSync(summary, 'utf8')) as PracticalSummary) : undefined;
    const name = maia ? 'Practical with Maia' : `Practical d${depth}`;
    const had = parts.get(name) ?? { name, ms: 0, cache: 0, asked: 0, note: `practical.ts, the study's flags (${maia ? "--maia-only, the panel's rows: where Practical had no row or its top was UNVALUED" : depth === 5 ? "the panel's rows and the candidates named" : 'the contenders'}); positions: from the kept report, and searched (an earlier one left short included); its own start-up and the reading of the cache folder included` };
    reusedPositions += sum?.reused ?? 0;
    parts.set(name, { ...had, ms: had.ms + Date.now() - t0, cache: had.cache + fromReport + (sum?.reused ?? 0), asked: had.asked + (sum?.asked ?? 0) });
    if (status === 4) fail(`grow: Practical stopped (${sum?.stoppedBy === 'chessdb' ? 'ChessDB kept refusing for its rate limit' : `the local explorer at ${explorer} does not answer`}).${wordsText(ran)} The tree as far as it was grown is in ${shownPath(treeFile)}: run the same command, it resumes.`);
    if (status !== 0) fail(`grow: Practical exited ${status}.${wordsText(ran) || ' It said nothing.'} Run the same command once that is settled: it resumes from ${shownPath(treeFile)} and ${shownPath(pout)}.`);
    const report = existsSync(pout) ? (JSON.parse(readFileSync(pout, 'utf8')) as { positions: { fen: string; candidates: ReportCandidate[] }[] }).positions : [];
    return new Map(await Promise.all(asks.map(async (a) => {
      const rows = report.filter((p) => fenKey(p.fen) === fenKey(a.node.fen)).flatMap((p) => p.candidates);
      if (!staleFens.has(fenKey(a.node.fen))) return [a.node.key, rows] as const;
      const now = await look.chessdb(a.node.fen);
      // ChessDB's evals are from the side to move; a report's are White's.
      const cdbNow = (san: string) => now?.moves?.find((m) => bareSan(m.san) === bareSan(san))?.score;
      return [a.node.key, now?.status === 'ok' ? rows.map((c) => (cdbNow(c.san) === undefined ? c : { ...c, cdb: white ? cdbNow(c.san)! : -cdbNow(c.san)! })) : rows] as const;
    })));
  };
  const ports: GrowPorts = {
    practical: practicalPort,
    practicalMaia: (asks) => practicalPort(asks, 5, true),
    games: (fen) => part('games', '', () => look.explorer(fen), gamesCount),
    ...(deep ? { likely: likelyPort } : {}),
    screen: (fen) => part('screen (Stockfish 19)', 'the screen of audit.ts moves at each position: 1,000,000 nodes, three lines', async () => {
      const pos = posOf(fen);
      return (await sf19().search({ fen, nodes: screenNodes, lines: 3 })).flatMap((l) => {
        const m = l.pv[0] ? parseUciMove(pos, l.pv[0]) : undefined;
        return m ? [{ san: makeSan(pos, m), cp: sign * cpOf(l.score) }] : [];
      });
    }, sfCount),
    sf: (fen, sans) => part('Stockfish on contenders', 'Stockfish 19 at 1,000,000 nodes on each contender of a close call', async () => {
      const pos = posOf(fen);
      const out = new Map<string, number>();
      await Promise.all(sans.map(async (san) => {
        const m = parseSan(pos, san);
        if (!m || !isNormal(m)) return;
        const found = await sf19().search({ fen, nodes: screenNodes, moves: [standardUci(pos, m)] });
        if (found[0]) out.set(san, sign * cpOf(found[0].score));
      }));
      return out;
    }, sfCount),
    // The engines' best reply after our move (his refutation rule of 2026-12-16): ChessDB's first, else the screen's.
    bestReply: (fen) => part('the engines\' best reply', "ChessDB's first move after our move, else the Stockfish screen's (the refutation rule)", async () => {
      const pos = posOf(fen);
      const cdb = await look.chessdb(fen);
      const first = cdb?.status === 'ok' ? cdb.moves?.[0] : undefined;
      if (first) {
        const m = parseUciMove(pos, first.uci);
        if (m) return { san: makeSan(pos, m), cp: -first.score, by: 'ChessDB' };
      }
      const top = (await ports.screen(fen))[0];
      return top ? { san: top.san, cp: top.cp, by: 'Stockfish 19' } : undefined;
    }),
    place: (key) => {
      const p = places.get(key as PositionKey) ?? ends.get(key as PositionKey);
      return p ? placeText(p, baseChapter) : undefined;
    },
    studyReplies: (key) => answered.get(key) ?? [],
    save: (t) => {
      writeFileSync(treeFile, `${JSON.stringify(t, null, 1)}\n`);
      saveParts('stopped');
    },
    note,
    now: () => Date.now(),
  };
  const t0 = Date.now();
  const opts: GrowOpts = { settings, forced, prefer, white, batch: num('batch', 24), ...(flags.has('minutes') ? { deadline: t0 + num('minutes', 60) * 60_000 } : {}), ...(flags.has('positions') ? { maxAsked: tree.asked + num('positions', 100) } : {}) };
  note(`grow: ${system}, from ${tree.root} (reached ${oneIn(rootReach)} ${pastGames ? 'past the games, by Maia' : 'over every move order'}); replies grown from ${oneIn(settings.floor)} at 2%+ (the lowest bar), a likely reply (10%+) shown from 1 in ${settings.likelyOneIn.toLocaleString('en')}; ${limits === 'inform' ? 'a narrow reply grown like any other (the limits on rarity and width inform, PLAN.md §5.316)' : widthWords(width.rule)}`);
  const grown = await growLoop(tree, ports, opts);
  ports.save(tree);
  const stopped: string[] = grown.stopped ? [grown.stopped] : [];
  // Deep mode against an existing system: its line ends' median is the target, not the floor. A tree grown down to a floor
  // ends its lines at or above it, so its median sits above it (h4-deep-2026-12-16: the batch guessed lower floors, and the
  // median moved in jumps). The floor is lowered and the tree grown on until the median is within 15% of the target.
  const aims: { floor: number; median: number }[] = [];
  // Past the tree's own notes too (§5.310), as compare reads a system: a line that transposes ends where its position does.
  let depthPlaces: ReturnType<typeof followPlaces> | undefined;
  const notedEnds = (written?: Parameters<typeof treeNoted>[4]) => treeNoted(tree, (depthPlaces ??= followPlaces(o, based.chapters, side)), { games: ports.games, likely: likelyPort }, numbers.thin, written);
  if (deep?.like && !flags.has('deep-floor')) {
    const target = deep.like.spread.median;
    let last: number | undefined;
    for (let step = 0; step < 6 && !stopped.length; step++) {
      const median = spreadOf([...deepEnds(tree), ...(await notedEnds())].map((n) => n.reach))?.median;
      if (median === undefined) break;
      aims.push({ floor: settings.floor, median });
      const next = aimFloor(settings.floor, median, target, last);
      if (next === undefined) break;
      last = median;
      settings = { ...settings, floor: next };
      opts.settings = settings;
      note(`grow: deep mode: the line ends' median is ${oneIn(median)}, the target ${oneIn(target)}: grown on from ${oneIn(next)}`);
      const more = await growLoop(tree, ports, opts);
      ports.save(tree);
      if (more.stopped) stopped.push(more.stopped);
    }
    deep.floor = settings.floor;
  }
  // Then the move bar (PLAN.md §5.309): compare reads the depth by the move the lines end at too, which no floor aims at.
  const depthTol = { ...DEPTH_TOLERANCE, ...(state.compare?.depth ?? {}) };
  const narrow: { goal: number; lines: string[]; why?: string } | undefined = deep?.like ? { goal: (depthOf(deep.like.ends).moveMedian ?? 0) - depthTol.moves, lines: [] } : undefined;
  if (narrow) {
    const lowest = deep!.like!.spread.median / depthTol.reach;
    for (let step = 0; step < 60 && !stopped.length; step++) {
      const next = narrowStep(deepEnds(tree), narrow.goal, lowest, await notedEnds());
      if (next.why) narrow.why = next.why;
      const lines = next.picks ? carryOn(tree, next.picks) : [];
      if (!lines.length) break;
      narrow.lines.push(...lines);
      note(`grow: deep mode: the median line end is short of move ${narrow.goal} (${deep!.like!.line}'s less ${depthTol.moves}): ${lines.length} line end(s) carried on by their most played reply`);
      const more = await growLoop(tree, ports, opts);
      ports.save(tree);
      if (more.stopped) stopped.push(more.stopped);
    }
    if (narrow.why) note(`grow: deep mode: the move bar is not met: ${narrow.why}`);
  }
  // The study's lines below the root's move that end on the opponent's move, where what stands is kept (PLAN.md §5.309; the
  // batch swap-ne2-2026-12-21, fault 3: three of his): each ended on our move by the same rules, or named with the reason.
  const theirEnds: { path: string[]; left?: string }[] = standing && branchPath
    ? [...visits(standing)].filter((v) => !v.ours && !v.node.children.length && !v.node.comments.some(isTransposeNote) && below(v.path)).map((v) => {
      const there = placesOf(written0.chapters).get(positionKeyOf(v.after));
      return { path: v.path, ...(v.after.isEnd() ? { left: 'the game is over' } : there ? { left: `the position goes on at ${placeText(there, chapter)}: a "transposes to" note belongs there` } : {}) };
    })
    : [];
  const toEnd = theirEnds.filter((e) => e.left === undefined);
  if (toEnd.length) {
    withEnds(tree, await Promise.all(toEnd.map(async (e) => ({ path: e.path, reach: await reachBelow(e.path, rootSans.length, rootReach, { games: ports.games, likely: likelyPort }, numbers.thin) }))));
    note(`grow: ${toEnd.length} line(s) kept below ${lineOf(chapter, branchPath!)} end on the opponent's move: our move there chosen by the same rules`);
    if (!stopped.length) {
      const more = await growLoop(tree, ports, opts);
      if (more.stopped) stopped.push(more.stopped);
    }
    // Into a position the kept lines go on from: the line ends there with a note, as into any other of the study's.
    const kept0 = placesOf(written0.chapters);
    for (const e of tree.ends ?? []) {
      const n = tree.nodes[e.key];
      const k = n?.chosen && n.into === undefined ? keyAfter(n) : undefined;
      const to = k === undefined ? undefined : kept0.get(k as PositionKey);
      if (n && to) n.into = placeText(to, chapter);
    }
    ports.save(tree);
  }
  E19.quit();

  // The judge, in this process: the study with the ops applied in memory, read as `round` reads a checkout.
  const practicalFiles = [5, 7].map((d) => join(pdir, `grow-d${d}_out.json`)).filter((f) => existsSync(f));
  const quiet = (_: string) => undefined;
  let judgeRuns = 0;
  // The base's ops with the tree's lines; below a choice's branch, the tree's comment on the branch's move appended to his.
  const opsFor = (ls: readonly string[]) => {
    if (standing) return onStanding(withLines(written0.ops, chapter.id, ls), chapter.id, standing, branchPath!);
    const withTree = withLines(based.ops, chapter.id, ls);
    return branchPath ? onBranch(withTree, chapter.id, [...rootSans, tree.nodes[tree.rootKey]!.chosen?.move ?? branchSan!]) : withTree;
  };
  const judgeOn = async (lines: TreeLines, all: boolean, keep: readonly string[] = []): Promise<Reading> => {
    const done = applied(o.study.chapters, opsFor(lines.lines));
    if (done.errors.length) fail(`grow: the tree's lines could not be applied:\n  ${done.errors.join('\n  ')}`);
    return judgeAt(done.chapters, chapter.id, rootSans, all, keep);
  };
  /** The judge on a study as given, below a root (this tree's, or an earlier decision's); `keep` read as width.keep's. */
  const judgeAt = async (chapters: Chapter[], chapterId: string, rootAt: readonly string[], all: boolean, keep: readonly string[] = []): Promise<Reading> => {
    const oR: Opened = { ...o, study: { ...o.study, chapters } };
    const chapterR = chapters.find((c) => c.id === chapterId)!;
    const prefix = nodeAtSans(chapterR, rootAt)!.path;
    judgeRuns++;
    const { inv } = await part('the judge: inventory', 'the games at the result\'s positions, every order into them', () => inventoryFor(oR, chapterR, prefix, look, state), gamesCount);
    const E18 = createEngines({ engine: ENGINE, ...(flags.has('sf-cache') ? { cacheDir: flags.get('sf-cache')! } : {}), ...(flags.has('engines') ? { size: num('engines', 4) } : {}) });
    const M = createMeasure(E18, { nodes: NODES, elos: [2000, 2200] });
    const measured = await part('the judge: the measure and the walk', `the difficulty measure of every move of ours (Maia 23M, ${ENGINE} at ${NODES.toLocaleString('en')} nodes a natural move) and the walk past the result`, () => measureFor(oR, chapterR, prefix, M, E18, NODES, true, { inv, name: 'grow', look }, quiet), () => ({ cache: E18.counts().cached, asked: E18.counts().searched }));
    const diff: DifficultyFile = { engine: await M.engine(), nodes: NODES, prefix, ...measured };
    E18.quit();
    const owned = ownedInventory(oR, state, chapterR, inv).inv;
    const j = judgeRowsFor(oR, chapterR, owned, owned, diff, keep.length ? { ...width.rule, keep: [...(width.rule.keep ?? []), ...keep] } : width.rule, practicalFiles, all);
    const singles = singleBranches(chapterR, prefix).filter((x) => !untouchedAt(j.untouched, x.path));
    const check = judgeCheck(j.rows.filter((r) => !r.untouched), singles, undefined, { limits, ...(state.likely?.oneIn !== undefined ? { likelyOneIn: state.likely.oneIn } : {}) });
    // On grow's own tree what the judge would drill is drilled (the whole result is a proposal), so a reply still named is a miss here whatever the limits do.
    const misses = [...check.inComment, ...check.notInChapter];
    return { rows: j.rows, misses, ok: check.ok && !misses.length, text: judgeCheckText(check, chapterR), singles, cuts: checkCuts(check), calls: (check.limitCalls ?? []).map((r) => `${r.line}: ${r.limit}`) };
  };
  const endsRule = endsRuleOf(state).rule;
  // --keep-below: a reply the study drills below the branch by the tree's own order is a move there, never a comment's line.
  const standingReply = standing ? (node: GrowNode, r: GrowReply) => node.chosen !== undefined && nodeAtSans(standing, [...node.path, node.chosen.move, r.san]) !== undefined : undefined;
  let decided: Decided | undefined;
  if (!flags.has('no-judge') && tree.nodes[tree.rootKey]!.chosen) {
    decided = await decide(tree, {
      judge: judgeOn,
      grow: async () => {
        const more = await growLoop(tree, ports, { ...opts, deadline: undefined, maxAsked: undefined });
        if (more.stopped) stopped.push(more.stopped);
        ports.save(tree);
        E19.quit();
      },
      score: async (fen, path) => {
        const ex = await ports.games(fen);
        const score = ex ? scoreOf(ex, side) : undefined;
        if (!ex || score === undefined) return undefined;
        const games = (ex.white ?? 0) + (ex.draws ?? 0) + (ex.black ?? 0);
        // Near or under the bar, our last move at equal Elo (Lichess's games and ratings) decides where it is had.
        if (!path?.length || games < endsRule.minGames || score >= endsRule.bad + 10) return { score, games };
        const eq = await equalAt((await ratingsLookups(look)).look, path.slice(0, -1), path.at(-1)!);
        return { score, games, ...(eq?.equal !== undefined && eq.games >= endsRule.minGames ? { equal: eq.equal } : {}), ...(eq ? { elo: eloText(eq) } : {}) };
      },
      note,
    }, { settings, rounds: num('rounds', 6), ...(plan.sentences ? { sentences: plan.sentences } : {}), ends: { bad: endsRule.bad, minGames: endsRule.minGames, prepared: endsRule.prepared, common: 0.2, levels: 3 }, ...(deep ? { drillAll: true } : {}), ...(standingReply ? { standing: standingReply } : {}) });
    ports.save(tree);
  }
  // The depth of what is written, by compare's measure, while the explorer is open.
  const like = deep?.like ?? likeSingle;
  const writtenNow = decided ? { inTree: decided.inTree, drilled: decided.drilled } : undefined;
  const notedNow = like && tree.nodes[tree.rootKey]!.chosen ? await notedEnds(writtenNow ?? (deep ? undefined : { inTree: assignPaths(tree), drilled: new Set<string>() })) : [];
  look.close();
  // A pattern among siblings that formed after a node was chosen: marked, for its sentence and the batch's eye.
  const late = siblingsAfter(tree, ports.studyReplies, numbers.close);
  if (late.length) {
    ports.save(tree);
    note(`grow: ${late.length} position(s) whose siblings were chosen after them and are met with another move: SIBLING DIFFERS in calls.json`);
  }

  // The risk read again on the grown lines: each move's score at depth, its worst common reply there, the worst-case line.
  const after = riskAfter(tree, settings);
  ports.save(tree);
  if (after.under.length || after.unproven.length) note(`grow: after preparation ${after.under.length} move(s) of ours have a common reply under ${numbers.risk.bad}% (UNDER 50), and ${after.unproven.length} move(s) taken as the safer one are not borne out at depth (RISK UNPROVEN): the Risk section of grow.md`);
  // What is written.
  // Deep mode with no judge: the tree drilled whole down to its floor, as the deciding loop drills it.
  const deepDrilled = deep && !decided ? new Set(treeReplies(tree).filter((x) => x.reply.note !== undefined || tree.nodes[x.reply.key]?.kind === 'full').map((x) => x.edge)) : undefined;
  const inTree = decided?.inTree ?? assignPaths(tree, deepDrilled);
  const lines = decided?.lines ?? treeLines({ tree, drilled: deepDrilled ?? new Set(), ...(plan.sentences ? { sentences: plan.sentences } : {}), ...(standingReply ? { standing: standingReply } : {}) });
  let ops = opsFor(lines.lines);
  // The earlier decisions judged again on the result of both: a reply one of them left in a comment that this decision's
  // orders now reach enough to drill is drilled to our answer the comment gives, its piece of the comment taken out; one
  // with no answer in a comment, or a reply the chapter lacks, is a finding (grow that decision again, or a round).
  const earlier: { root: string; drilled: string[]; left: string[] }[] = [];
  if (afters.length && !flags.has('no-judge')) {
    for (const a of afters) {
      if (!a.root) {
        earlier.push({ root: shownPath(a.file), drilled: [], left: ['its grow.json (beside the ops) names no root: not judged again; run a round on it'] });
        continue;
      }
      const rootAt = sansOf(a.root);
      const drilledHere: string[] = [];
      let left: string[] = [];
      for (let round = 0; round < 4; round++) {
        const now = applied(o.study.chapters, ops);
        const ch = (a.chapter ? now.chapters.find((c) => c.id === a.chapter) : undefined) ?? now.chapters.find((c) => nodeAtSans(c, rootAt));
        if (!ch || !nodeAtSans(ch, rootAt)) {
          left = [`${a.root} is not in the study with both applied`];
          break;
        }
        const r = await judgeAt(now.chapters, ch.id, rootAt, false);
        let took = 0;
        left = [];
        for (const m of r.misses) {
          const d = drillFromComment(ch, m.path);
          if (d) {
            ops = withMore(ops, ch.id, { lines: [d.line], comments: [{ at: d.at, replace: d.replace }] });
            drilledHere.push(d.line);
            took++;
          } else left.push(lineOf(ch, m.path));
        }
        if (!took) break;
      }
      earlier.push({ root: a.root, drilled: drilledHere, left });
    }
  }
  // The kept lines that ended on the opponent's move, as they stand now (§5.309).
  const endedNow: string[] = [];
  const leftNow: string[] = [];
  for (const e of theirEnds) {
    const n = e.left === undefined ? tree.nodes[positionKeyOf(positionAt(e.path)!)] : undefined;
    const left = e.left ?? endLeft(n);
    if (left !== undefined) leftNow.push(`${lineOfPath(e.path)} (${left})`);
    else endedNow.push(`${lineOfPath([...e.path, n!.chosen!.move])} (${n!.chosen!.rule}${n!.into !== undefined ? `; transposes to ${n!.into}` : ''}${(n!.rows5 ?? []).every((r) => !r.games) ? '; no game at the position, Practical on Maia and ChessDB' : ''}${n!.chosen!.flags.length ? `; ${n!.chosen!.flags.join(', ')}` : ''})`);
  }
  const check = applied(o.study.chapters, ops);
  const resultChapter = check.chapters.find((c) => c.id === chapter.id)!;
  const choiceCut = lostBranches(o.study.chapters, check.chapters);
  const calls = callsOf(tree, writtenAt(tree, inTree));
  const all = Object.values(tree.nodes);
  const findings: string[] = [];
  for (const e of check.errors) findings.push(`the ops do not apply: ${e}`);
  for (const d of check.dead) findings.push(`a note the ops would drop (its position continues nowhere): ${d}`);
  for (const l of based.lost) findings.push(`a note into what is cut that no subtree could be moved to: ${l}`);
  for (const t of theirLeaves([resultChapter]).filter((x) => !theirLeaves([chapter]).some((y) => y.line === x.line))) findings.push(`a line ends on the opponent's move with no note: ${t.line}`);
  const twice = continuedTwice(check.chapters).length - continuedTwice(o.study.chapters).length;
  if (twice > 0) findings.push(`${twice} more position(s) continued in two places than before`);
  const commentLint = [...visits(resultChapter)].flatMap((v) => (nodeAtSans(chapter, v.path) ? [] : v.node.comments.flatMap((t) => lintComment(t).map((l) => `${lineOf(resultChapter, v.path)}: ${l.kind}: ${l.text}`))));
  for (const l of commentLint) findings.push(`lint: ${l}`);
  for (const l of decided?.left ?? []) findings.push(`the judge names a reply the tree could not take in: ${l}`);
  for (const e of earlier) for (const l of e.left) findings.push(`below the earlier decision ${e.root}, with this one applied, the judge names ${l} and no comment there gives our answer: settle it in a round on the scratch with both applied (audit.ts round --line "${e.root}")`);
  if (decided && !decided.last.ok) findings.push('the judge still misses a target on the result (judge-check.txt)');
  for (const s of stopped) findings.push(`NOT COMPLETE: stopped by ${s}`);
  const count = (f: (c: (typeof calls)[number]) => boolean) => calls.filter(f).length;
  const byRule = [...new Set(calls.map((c) => c.rule))].map((r) => `${count((c) => c.rule === r)} ${r}`).join(', ');
  const flagged = (flag: string) => calls.filter((c) => c.flags.includes(flag) && c.where !== 'not written');
  // The risk over what is written, after preparation (growrun.ts riskAfter): each move's worst common reply with the lines below counted in.
  const writtenNodes = all.filter((n) => n.chosen && (writtenAt(tree, inTree).get(n.key) ?? 'not written') !== 'not written');
  const risks = writtenNodes.filter((n) => n.deep?.worst);
  const reachSum = risks.reduce((s, n) => s + n.reach, 0);
  const rootDeep = tree.nodes[tree.rootKey]?.deep;
  const riskLine = risks.length
    ? `- **Measured** at ${risks.length} of ${writtenNodes.length} move(s) written, after preparation (each common reply after our move, 10%+ or 5%+ where reached at the lowest bar, with our score after it backed up through the lines grown below; Practical's value after the reply where nothing is grown): a common reply under ${numbers.risk.bad}% after ${risks.filter((n) => (n.deep!.under ?? 0) > 0).length} of them (${risks.reduce((s, n) => s + (n.deep!.under ?? 0), 0)} repl(y/ies)), one under ${numbers.risk.good}% after ${risks.filter((n) => n.deep!.worst!.v < numbers.risk.good).length}; the spread between the best and the worst common reply, weighted by reach: ${reachSum > 0 ? (risks.reduce((s, n) => s + n.reach * (n.deep!.spread ?? 0), 0) / reachSum).toFixed(1) : '-'}.`
    : `- **Not measured**: no Practical report here lists a move's replies with their values.`;
  const rootLine = rootDeep ? [`- **The system's move, backed up**: ${tree.nodes[tree.rootKey]!.chosen!.move} has a backed-up score of ${rootDeep.value.toFixed(1)} over ${rootDeep.positions} position(s) of ours below it. The backed-up score is Practical's values backed up through our own choices: it reads above deeprep's deep score and above Practical at the decisions (h4-plan-2026-12-16: F 63.8 backed up, 57.7 deeprep, 54.1 Practical d7), so compare it only with another system's backed-up score, never with either.${rootDeep.line ? ` Its worst-case line (after each of our moves the common reply where we score lowest, each bracket the reply's share and our backed-up score after it): ${rootDeep.line}` : ''}`] : [];
  // Deep mode: this tree's written line ends by the same measure as the existing system's, and the replies weighed by Maia.
  const drilledNow = decided?.drilled ?? deepDrilled ?? new Set<string>();
  const endsNow = lineEndNodes(tree, inTree, drilledNow);
  const maiaReplies = treeReplies(tree).filter((x) => inTree.has(x.node.key) && drilledNow.has(x.edge) && x.reply.by === 'maia').length;
  const depthLines = deep ? [
    '',
    `## Depth (deep mode: ${deep.like ? `as deep as ${deep.like.line}` : 'a floor given'}; the owner, 2026-12-16)`,
    '',
    `- **The floor**: ${oneIn(deep.floor)}${flags.has('deep-floor') ? ' (--deep-floor)' : `, aimed so that this tree's line ends' median meets the existing system's (${aims.map((a) => `from ${oneIn(a.floor)} the median ${oneIn(a.median)}`).join(', then ') || 'not aimed'})`}. Every reply of 2%+ reached at it or more is grown (${limits === 'inform' ? 'a narrow one too: the limits inform, PLAN.md §5.316' : "the width rule as the judge's: a narrow one with our move alone"}), and drilled whole, whatever the judge's bars; the judge still reads the result (judge-check.txt).`,
    ...(deep.like ? [`- **${deep.like.line}** (the existing system, drilled lines as the study has them): ${spreadText(deep.like.spread)}; ${deep.like.maiaEnds} of them with a share by Maia on the way.`] : []),
    `- **This tree** (the same measure): ${spreadText(spreadOf([...endsNow, ...notedNow].map((n) => n.reach)))}${notedNow.length ? `; ${notedNow.length} of them past a "transposes to" note, where the position goes on` : ''}.`,
    `- **Shares**: by the games where the games after our move are ${numbers.thin} or more; by ${maiaName} where under (${maiaReplies} drilled repl(y/ies) here; calls.json's "share" says which reached each position). No data-backed move rests on a row of under ${numbers.thin} games.`,
  ] : [];
  // The depth check (PLAN.md §5.308): this tree's line ends against the existing system's, by compare's tolerance.
  const likeDepth = like ? depthOf(like.ends) : undefined;
  const treeDepth = like ? depthOf([...endsNow.map((n) => ({ reach: n.reach, plies: n.path.length + 1, maia: false })), ...notedNow]) : undefined;
  const depthMiss = likeDepth && treeDepth && !likeSingle ? depthUnequal(likeDepth, treeDepth, depthTol) : undefined;
  // What to do about it, as a command that works (the batch ne2-deep-2026-12-21, fault 2: "run again with more --minutes, or a
  // lower --deep-floor" could not be followed: a tree grown whole has nothing left for a re-run, and another floor is other
  // settings, so a new folder).
  const deeperHow = stopped.length
    ? 'stopped by its budget: the same command again goes on from here (more --minutes to go further in one run)'
    : narrow?.why
      ? `this tree is grown whole, so the same command again changes nothing. ${narrow.why}. Deeper all the same: --deep-floor ${Math.round(3 / settings.floor)} --dir <a new folder> --reuse-from ${shownPath(dir)} (another floor is another tree, never a resume of this one; it grows wide, several times larger), or his word on which bar holds for this pair (audit.json's compare.depth)`
      : `this tree is grown whole, so the same command again changes nothing: a deeper one is --deep-floor ${Math.round(3 / settings.floor)} --dir <a new folder> --reuse-from ${shownPath(dir)} (another floor is another tree, never a resume of this one)`;
  if (depthMiss && depthMiss.shallower === 'b') findings.push(`DEPTH NOT MET: this tree is shallower than ${deep!.like!.line} (${depthMiss.why.join('; ')}): compare will read the two as of unequal depth (exit 4). ${deeperHow}`);
  const deepHead: string[] = deep?.like
    ? [
      `- **Deep mode** (${deep.like.by === 'itself' ? 'taken by itself, PLAN.md §5.308: another system is played at the root; --no-deep-like "<reason>" opts out' : '--deep-like'}): as deep as ${sysText(deep.like.at)}.${deep.like.by === 'itself' && others.length > 1 ? ` The other moves at the root: ${others.slice(1).map(sysText).join('; ')}.` : ''}`,
      `- **Depth reached** (compare's check: the median reach within ${depthTol.reach} times, the median line end within ${depthTol.moves} move(s); audit.json's compare.depth): ${deep.like.line}: ${systemDepthText(likeDepth)}; this tree: ${systemDepthText(treeDepth)}: ${depthMiss ? `NOT MET, ${depthMiss.why.join('; ')}${depthMiss.shallower === 'b' ? ' (this tree is the shallower; the way on is under Findings)' : ' (this tree is the deeper)'}` : 'met'}.`,
      ...(narrow?.lines.length || narrow?.why ? [`- **Carried on narrowly** (PLAN.md §5.309: the reach is met by the floor, the move the lines end at by carrying line ends on by their most played reply alone, as few as bring the median to move ${narrow.goal}): ${narrow.lines.length} repl(y/ies)${narrow.lines.length ? `: ${narrow.lines.join('; ')}` : ''}.${narrow.why ? ` NOT TO THE BAR: ${narrow.why}.` : ''}`] : []),
      ...(maiaReplies || deep.like.maiaEnds ? [`- **Past the games, Maia alone**: where the games after our move are under ${numbers.thin}, a reply's share is ${maiaName}'s likelihood and nothing else: ${maiaReplies} drilled repl(y/ies) of this tree; ${deep.like.maiaEnds} of the existing system's line ends have such a share on the way.`] : []),
    ]
    : likeSingle ? [`- **Deep mode**: not applied. The other system at the root, ${sysText(likeSingle.at)}, is a single-move branch: its depth is the move itself, met at once (PLAN.md §5.310), so this tree is grown at the judge's bars and what the judge drills below it is not counted against it. This tree: ${systemDepthText(treeDepth)}.`]
    : noDeep !== undefined
      ? [`- **Not grown deep** (--no-deep-like): "${noDeep}".${others.length ? ` Other systems at the root: ${others.map(sysText).join('; ')}. compare will read the two as of unequal depth (DEPTH UNEQUAL) unless they meet.` : ''}`]
      : [];
  const regrowHead: string[] = regrow
    ? [`- **Regrown** (--regrow, PLAN.md §5.308): below ${lineOf(chapter, branchPath!)} only his discussed moves are kept (forced, ${kept.length})${kept.length ? `: ${kept.map((k) => `${lineOfPath([...sansOf(k.line), k.move])} (${k.why})`).join('; ')}` : ''}. Grown again by the rules (${regrown.length}): ${regrown.filter((r) => r.his).length} of his, for his review${regrown.some((r) => r.his) ? `: ${regrown.filter((r) => r.his).map((r) => r.line).join('; ')}` : ''}; ${regrown.filter((r) => !r.his).length} a session's${regrown.some((r) => !r.his) ? `: ${regrown.filter((r) => !r.his).map((r) => r.line).join('; ')}` : ''}. Where the tree now plays another move at one of these positions, calls.json names it.`]
    : [];
  const allRuns = [...earlierRuns, thisRun('done')];
  const clockOf = (ms: number) => `${Math.round(ms / 60_000)} min`;
  const timing = `${partsText(sumParts(allRuns.map((r) => r.parts)), `Where the time went (grow ${system}; ${allRuns.length > 1 ? `${allRuns.length} runs of grow added up` : 'one run'}; this run: ${runs} run(s) of practical.ts, ${judgeRuns} reading(s) of the judge)`)}\n  wall time ${clockOf(allRuns.reduce((a, r) => a + r.ms, 0))} (Stockfish's parts run beside Practical's, so the parts add up to more)${allRuns.length > 1 ? `\n  runs: ${allRuns.map((r, i) => `${i + 1}. ${r.started} ${clockOf(r.ms)} (${r.ended === 'done' ? 'ended' : r.ended === 'running' ? 'killed or cut off, its parts as of its last minute; resumed by the next' : 'stopped, resumed by the next'})`).join('; ')}` : ''}`;
  const out: string[] = [
    `# grow: ${system}`,
    '',
    `From ${tree.root} (reached ${oneIn(rootReach)} ${pastGames ? `past the games: ${pastGamesText(pastGames, maiaName)}` : 'over every move order'}), chapter "${chapterName(chapter)}" (${o.study.meta.name}, ${shownPath(o.side.where)}). Games: ${look.sourceText}.`,
    '',
    ...deepHead,
    ...regrowHead,
    `- **Grown**: ${all.filter((n) => n.chosen).length} position(s) of ours (${all.filter((n) => n.kind === 'full' && n.chosen).length} with their replies read, ${all.filter((n) => n.kind === 'shown' && n.chosen).length} with our move alone), ${tree.asked} asked at Practical${reusedPositions ? ` (this run took ${reusedPositions} from other systems' kept reports, asked the same way: --reuse-from and the batch folders)` : ''}.`,
    `- **Written**: ${lines.ours} position(s) of ours in the tree, ${lines.drilled} drilled repl(y/ies), ${lines.notes} "transposes to" note(s); ${count((c) => c.where === 'comment')} more of our moves in comment lines and sentences.`,
    ...(earlier.length ? [`- **Earlier decisions, judged again with this one** (--after): ${earlier.map((e) => `${e.root}: ${e.drilled.length ? `drilled from its comments ${e.drilled.join('; ')}` : 'nothing more to drill'}${e.left.length ? `; left: ${e.left.join('; ')}` : ''}`).join('. ')}.`] : []),
    ...(lines.joined.length ? [`- **Two orders of the tree into one position** (one note on our move, the position written once): ${lines.joined.map((j) => `${j.line} transposes to ${j.to}`).join('; ')}.`] : []),
    `- **Chosen by**: ${byRule}.`,
    `- **The judge** (its own inventory, measure, walk and check, in this process): ${decided ? `${decided.rounds} round(s) on the result; ${decided.last.ok ? 'every target met' : 'A TARGET MISSED'}` : 'NOT RUN (--no-judge, or no move at the root)'}.`,
    ...(cutPaths.length ? [`- **Cut**: ${cutPaths.map((c) => lineOf(chapter, c)).join('; ')}.`] : []),
    // Grown below a branch of a choice (the batch oo-replies-2026-12-17): the choice stands, the branch's subtree grown again.
    // Grown on below the study's one move at the root (§5.296): as below a branch, the move kept.
    ...(branchPath && !choiceHere ? [
      `- **Below the study's move at the root**: ${lineOf(chapter, branchPath)}, kept (forced) with its comments; the tree's comment on it is appended after them. ${keepBelow ? 'What stands below it is kept as it is (--keep-below) and the tree only adds to it.' : 'What stood below it is cut and grown again (--keep-below keeps it and only adds).'} --cut "${lineOf(chapter, branchPath)}" grows another move in its place.`,
    ] : []),
    ...(branchPath && keepBelow ? [
      `- **What stands below, kept** (--keep-below): every move and comment below ${lineOf(chapter, branchPath)} stays as it is${cutsInside.length ? `, but for the cuts given (${cutsInside.map((c) => lineOf(chapter, c)).join('; ')})` : ''}; the tree's lines are added to it, a reply the study already drills is no line in a comment, and the tree's words on a move of his are appended after his. His moves of ours below it are kept (forced, ${kept.length}).`,
      ...(theirEnds.length ? [`- **Kept lines that end on the opponent's move** (${theirEnds.length}): ${endedNow.length} ended on our move by the same rules as the rest${endedNow.length ? `: ${endedNow.join('; ')}` : ''}. ${leftNow.length} left as ${leftNow.length === 1 ? 'it is' : 'they are'}${leftNow.length ? `, for the batch to settle: ${leftNow.join('; ')}` : ''}.`] : []),
    ] : []),
    ...(branchPath && choiceHere ? [
      `- **Below a branch of a choice**: ${lineOf(chapter, branchPath)}, ${sanAt(rootPos, branchSan!) === sanAt(rootPos, choiceHere.main) ? 'the main move' : 'an alternative'} of the choice after ${lineOfPath(rootSans)} (${[choiceHere.main, ...choiceHere.alternatives].join(', ')}). The branch's move and its comments stay; the tree's comment on it is appended after them; ${keepBelow ? 'what stands below it stays (--keep-below), the tree adding to it' : 'what stood below it is cut and grown again'}; the other branches and the choice stand, so apply takes ops.json without --drop-alternatives.`,
    ] : []),
    // Below a branch or the root's one move, the same: his moves kept, and his words where they go with the cut.
    ...(branchPath ? [
      `- **His moves below the branch, kept** (forced, ${kept.length}): ${kept.length ? kept.map((k) => `${k.line} ${k.move}`).join('; ') : 'none'}. A --force or --prefer at one of those positions takes its place; --cut a line to and with one below the branch grows that position afresh${cutsInside.length ? ` (cut here: ${cutsInside.map((c) => lineOf(chapter, c)).join('; ')})` : ''}.`,
      ...(notKept.length ? [`- **Not kept below the branch** (another move of ours at a position, a choice there: apply will name it): ${notKept.join('; ')}.`] : []),
      ...(unsaid.length && !keepBelow ? [`- **His words below the branch**, cut with what stood there and not written by the tree: put back what still holds. ${unsaid.join('; ')}.`] : []),
    ] : []),
    ...(() => {
      // Orders into a line end of the study (a drilled position it continues nowhere): the note leads there, and the replies
      // there are the home's, judged with both orders in by a round or a grow at the home.
      const intoEnds = all.filter((n) => n.chosen && n.into !== undefined && (writtenAt(tree, inTree).get(n.key) ?? 'not written') === 'tree' && (() => {
        const k = positionAt([...n.path, n.chosen!.move]);
        return k !== undefined && !places.has(positionKeyOf(k)) && ends.has(positionKeyOf(k));
      })());
      return intoEnds.length ? [`- **Into a line end of the study** (${intoEnds.length}; one note each, as into any drilled position): ${intoEnds.map((n) => `${lineOfPath([...n.path, n.chosen!.move])} transposes to ${n.into}`).join('; ')}. The replies there are the line end's own: judge it with both orders in (\`audit.ts round --line "<the line end>"\`, or grow at it).`] : [];
    })(),
    // A cut of a branch of a choice (two moves of ours at one node, §5.284): apply refuses it without his word.
    ...choiceCut.map((b) => `- **apply needs --drop-alternatives**: the cut takes ${b.move} (${b.main ? 'the main move' : 'an alternative'} of the choice after ${b.line || 'the start'}, ${b.chapter}) out while the position stays; apply refuses that without --drop-alternatives, which is his word to give (PLAN.md §5.284): name it in the report's question.`),
    ...(based.intoRoot.length ? [`- **Into the root, kept** (${based.intoRoot.length}): ${based.intoRoot.join('; ')}. These orders reach ${lineOfPath(rootSans)} and keep leading there, to the system grown here; the root's reach counts them.`] : []),
    ...based.moved.map((m) => `- **Moved whole, with its comments**: ${m.from} (${m.moves} move(s)) now stands under ${m.to}${m.chapter === chapterName(chapter) ? '' : ` (${m.chapter})`}: ${m.by === 'position' ? 'that order met it by position, with no note (its line ended where the cut subtree went on)' : 'a "transposes to" note led there'}.${m.check ? ` CHECK the comment at ${m.check}: it names a transposition that may no longer hold.` : ''}`),
    '',
    `## To look at (${flagged('LOST ROW').length} LOST ROW, ${flagged('ASK').length} ASK, ${flagged('CONFLICT').length} CONFLICT, ${flagged('ENGINE ONLY').length} ENGINE ONLY, ${flagged('SHARP').length} SHARP, ${flagged('CLOSE').length} CLOSE: a choice that moved off Practical's top, or off the siblings' move within ${numbers.close}; in the tree first, then in comments, the most reached first)`,
    '',
    // The owner, 2026-12-21: a row the call never said why it did not take (grow.ts lostRows); a high item, counted by check.
    ...flagged('LOST ROW').map((c) => `- LOST ROW (high) ${c.line} **${c.move}** (${c.reach}, ${c.where}; ${c.rule}): ${c.decision.slice(c.decision.indexOf('LOST ROW'))}`),
    ...flagged('ASK').map((c) => `- ASK ${c.line} **${c.move}** (${c.reach}, ${c.where}): ${c.decision}`),
    // His rule of 2026-12-16, about 14:30 UTC: the engines' gap against Practical's lead, one to one; a high item either way.
    ...flagged('CONFLICT').map((c) => `- CONFLICT (high) ${c.line} **${c.move}** (${c.reach}, ${c.where}; ${c.rule}${c.practical ? `, over ${c.practical}` : ''}): ${c.decision.slice(c.decision.indexOf('CONFLICT'))}`),
    // His rule of 2026-12-16: a move resting on the engines alone is for a trial, never the repertoire; SHARP where the position passes the test.
    ...flagged('ENGINE ONLY').map((c) => `- ENGINE ONLY ${c.line} **${c.move}** (${c.reach}, ${c.where}; ${c.rule}): the engines alone decided; explore it or decide it by hand before it goes into the repertoire.${exploreOut ? ` In ${shownPath(exploreOut)} for cdbexplore.` : ' Give --explore-out to write these positions for cdbexplore.'}`),
    ...flagged('SHARP').map((c) => `- SHARP ${c.line} **${c.move}** (${c.reach}, ${c.where}; ${c.rule}): ${c.decision.replace(/^.*SHARP \(/, '(')}${exploreOut ? ` In ${shownPath(exploreOut)} for cdbexplore.` : ' Give --explore-out to write these positions for cdbexplore.'}`),
    ...[...flagged('CLOSE').filter((c) => !c.flags.includes('ASK') && c.where === 'tree'), ...flagged('CLOSE').filter((c) => !c.flags.includes('ASK') && c.where !== 'tree')].map((c) => `- CLOSE ${c.line} **${c.move}** (${c.reach}, ${c.where}; ${c.rule}): ${c.decision}`),
    '',
    `## Risk (${flagged('RISK').length} RISK, ${flagged('RISK UNPROVEN').length} of them UNPROVEN; ${flagged('UNDER 50').length} UNDER 50; ${flagged('TRAP').length} TRAP; ${flagged('REFUTED').length} REFUTED; ${flagged('REFUTATION').length} REFUTATION; rules.md section 1: common replies that all stay good, judged on the backed-up scores and the worst-case lines)`,
    '',
    riskLine,
    ...rootLine,
    ...flagged('RISK').map((c) => `- RISK${c.flags.includes('RISK UNPROVEN') ? ' UNPROVEN' : ''} ${c.line} **${c.move}** over ${c.practical ?? '?'} (${c.reach}, ${c.where}). At the choice: ${c.risk ?? '-'}. After preparation: ${c.deep ?? '-'}.${c.worstLine ? ` Worst-case line: ${c.worstLine}.` : ''}${c.flags.includes('RISK UNPROVEN') ? ` Not borne out at depth: ${c.practical}'s own lines are not grown; grow it as a system (--force) and compare the two before it stands.` : ''}`),
    ...flagged('UNDER 50').map((c) => `- UNDER 50 ${c.line} **${c.move}** (${c.reach}, ${c.where}; ${c.rule}): ${c.deep ?? '-'}.${c.worstLine ? ` Worst-case line: ${c.worstLine}.` : ''}`),
    ...flagged('TRAP').map((c) => `- TRAP ${c.line} **${c.move}** (${c.reach}, ${c.where}; ${c.rule}): ${c.risk ?? ''}`),
    // His refutation rule (2026-12-16): a refuted move passed over, or kept as his to weigh; the engines' best reply named where it is the worst.
    ...flagged('REFUTED').map((c) => `- REFUTED ${c.line} **${c.move}**${c.flags.includes('ASK') ? ' (ASK)' : ''} (${c.reach}, ${c.where}; ${c.rule}): ${c.decision}`),
    ...flagged('REFUTATION').map((c) => `- ${c.refutation ?? 'REFUTATION'} after ${c.line} **${c.move}** (${c.reach}, ${c.where}): worse for us than its worst common reply; a reply that can happen, named, not counted in the worst or the spread.`),
    '',
    `## Sentences the tool wrote (${lines.sentences.filter((x) => x.auto).length}): each says only the numbers; put the reason in words with --plan's "sentences"`,
    '',
    ...lines.sentences.filter((x) => x.auto).map((x) => `- ${x.line}: "${x.text}"`),
    '',
    `## Line ends that scored badly (${decided?.ends.length ?? 0}; under ${endsRule.bad}% on ${endsRule.minGames}+ games)`,
    '',
    ...(decided?.ends ?? []).map((e) => `- ${e.line}: ${e.score.toFixed(1)}% on ${e.games.toLocaleString('en')} games${e.elo ? ` (our last move: ${e.elo}${e.equal !== undefined ? '; read at equal Elo' : ''})` : ''}${e.prepared !== undefined ? `, prepared ${e.prepared.toFixed(1)}% (${e.prepared >= endsRule.prepared ? 'THE PLAYERS' : 'THE POSITION: an earlier deviation is his to weigh'})` : ''}; ${e.carried.length ? `carried on: ${e.carried.join('; ')}` : `not carried on (${e.why ?? 'no reply to carry it on with'})`}`),
    ...(decided?.keep.length ? ['', `For audit.json's width.keep when this system is applied (the replies carried on at a bad end, drilled against the judge's letter):`, ...decided.keep.map((k) => `- ${k}`)] : []),
    '',
    ...depthLines,
    '',
    `## Single-move branches (${decided?.singles.extended.length ?? 0} extended; ${decided?.singles.pairs.length ?? 0} position(s) left with two or more; rules.md section 3)`,
    '',
    'At a position with three or more, the branches are extended by their most played reply, the most reached first, until two are left at most (the judge keeps such an extension). A position left with two is a judgement, as the judge\'s check says: name each branch in the report with its reason (its one move important to know).',
    '',
    ...(decided?.singles.extended ?? []).map((l) => `- extended: ${l}`),
    ...(decided?.singles.pairs ?? []).map((l) => `- ${l}`),
    ...(decided?.singles.not ?? []).map((l) => `- not extended: ${l}`),
    '',
    `## Cut by the judge's own check (${decided?.cut.length ?? 0}; PLAN.md §5.307)`,
    '',
    `Drilled replies the judge's check on the result listed as cuts (${limits === 'inform' ? 'the measure\'s and "unclear, easy answer" of 2026-12-01; none for a limit on rarity or width alone' : 'the measure\'s, the hard bar and "unclear, easy answer" of 2026-12-01, the width rule\'s'}), made here unless kept (a bad end carried on, a single-move branch extended); each now a clickable line or a sentence in the comment on our move before it.`,
    '',
    ...(decided?.cut.length ? decided.cut.map((l) => `- ${l}`) : ['- none']),
    '',
    ...(limits === 'inform' ? [
      `## Drilled, and only a limit on rarity or width speaks against it (${decided?.last.calls?.length ?? 0}; PLAN.md §5.316)`,
      '',
      'The hard bar, the mid bar and the width rule inform (the owner, 2026-12-23): each of these is a session\'s call, with its reason in one sentence. When this tree is written into the study: a line of the study it makes longer for a good reason needs no review (the reason and the moves added go in the report), and one it would end sooner, or make a clickable line, goes into his review list first (the owner, 2026-12-24; PLAN.md §5.325).',
      '',
      ...(decided?.last.calls?.length ? decided.last.calls.map((l) => `- ${l}`) : ['- none']),
      '',
    ] : []),
    `## Findings (${findings.length})`,
    '',
    ...findings.map((f) => `- ${f}`),
    '',
    '```',
    timing,
    '```',
    '',
  ];
  writeFileSync(join(dir, 'ops.json'), `${JSON.stringify(ops, null, 1)}\n`);
  // The SHARP and ENGINE ONLY positions written, for cdbexplore (his rule of 2026-12-16: explored deeply before the repertoire
  // takes them; until §5.309 the SHARP ones alone, so a tree with three ENGINE ONLY moves wrote no file).
  if (exploreOut) {
    // A kept line's end left because the engines alone decide there is one too: exploring it is what settles it.
    const ownEnds = new Set((tree.ends ?? []).map((e) => e.key));
    const sharp = all.filter((n) => n.chosen?.flags.some((f) => f === 'SHARP' || f === 'ENGINE ONLY') && (ownEnds.has(n.key) || (writtenAt(tree, inTree).get(n.key) ?? 'not written') !== 'not written'));
    const text = linesPgn({ lines: sharp.map((n) => ({ moves: n.path, candidates: [...new Set([n.chosen!.move, ...(n.screen ?? []).map((t) => t.san)])] })), side, event: `grow ${system}: ${sharp.length} SHARP and ENGINE ONLY position(s) from ${tree.root}` });
    if (text && sharp.length) {
      mkdirSync(dirname(exploreOut), { recursive: true });
      writeFileSync(exploreOut, text);
      note(`grow: ${sharp.length} position(s) resting on the engines (SHARP, ENGINE ONLY; in the tree and in comment lines) written to ${shownPath(exploreOut)} for cdbexplore (explore-run on it, as explore-pgn --moves does for one)`);
    } else note('grow: no SHARP or ENGINE ONLY position written: --explore-out not written');
  }
  writeFileSync(join(dir, 'calls.json'), `${JSON.stringify(calls, null, 1)}\n`);
  writeFileSync(join(dir, 'grow.md'), out.join('\n'));
  clearInterval(partsTicker);
  writeFileSync(join(dir, 'grow-parts.txt'), `${timing}\n`);
  saveParts('done');
  writeFileSync(join(dir, 'grow.json'), `${JSON.stringify({ system, root: tree.root, reach: rootReach, ...(like ? { deepLike: { line: like.line, by: like.by, study: like.at.sid, chapter: like.at.chapter.id, ...(likeSingle ? { single: true } : {}), depth: likeDepth, tree: treeDepth, met: !depthMiss } } : {}), ...(noDeep !== undefined ? { noDeepLike: noDeep } : {}), ...(regrow ? { regrow: { kept, regrown } } : {}), ...(pastGames ? { pastGames } : {}), at: shownPath(o.side.where), source: look.sourceText, cuts: cutPaths.map((c) => lineOf(chapter, c)), moved: based.moved, intoRoot: based.intoRoot, positions: lines.ours, drilled: lines.drilled, notes: lines.notes, joined: lines.joined, chapter: chapter.id, after: afters.map((a) => shownPath(a.file)), earlier, grown: all.filter((n) => n.chosen).length, asked: tree.asked, judge: decided ? { rounds: decided.rounds, ok: decided.last.ok } : null, ends: decided?.ends ?? [], keep: decided?.keep ?? [], singles: decided?.singles ?? null, sentences: lines.sentences, findings, stopped, parts: [...parts.values()] }, null, 1)}\n`);
  if (decided) writeFileSync(join(dir, 'judge-check.txt'), `${decided.last.text}\n`);
  appendFileSync(join(dir, 'grow-steps.log'), [...parts.values()].map((p) => partSteps('grow', p, Date.now())).join(''));
  say(out.join('\n'));
  say(`wrote ${shownPath(join(dir, 'ops.json'))} (for apply), calls.json, tree.json, grow.md, grow.json, grow-parts.txt${decided ? ', judge-check.txt' : ''} and ${shownPath(pdir)}`);
  return findings.length ? 1 : 0;
}

/**
 * Systems compared on whole subtrees (compare.ts): `--system "Name=<checkout>"` for each (the first is the one compared
 * against: the study as it stands), `--at "<the line where we move>"` for each decision. Asks the explorer and reads
 * Practical's kept reports; `--ask --dir W` runs Practical (depth 5) on the first positions no report has.
 */
async function compareCommand(): Promise<number> {
  const o0 = open();
  const chapter0 = chapterOf(o0);
  const state = stateOf(o0);
  // Games under this many are thin: the win rate is shown marked and read by nothing (--thin; audit.json's grow.thin).
  const thinGames = num('thin', state.grow?.thin ?? THIN_GAMES);
  const named = (flag: string) => new Map(manyOf(flag).map((x) => {
    const i = x.indexOf('=');
    if (i <= 0) fail(`--${flag} takes "Name=<a file or folder>": ${x}`);
    return [x.slice(0, i).trim(), x.slice(i + 1).trim()] as const;
  }));
  const systems = [...named('system')];
  if (systems.length < 2) fail('compare: give two systems or more, --system "Now=<checkout>" --system "F=<a scratch clone with its ops applied>" (the first is the one compared against)');
  const decisions = manyOf('at').map((l) => canonical(sansOf(l)) ?? fail(`--at: not a line from move 1: ${l}`));
  if (!decisions.length) fail('compare: give each decision as --at "<the line where we move>"');
  const judgedFiles = named('judged');
  const deepFiles = named('deep');
  const deckFiles = named('deck-check');
  dropStale(o0, need('cache'));
  const look = await lookups();
  const side = sideOf(chapter0);
  const sizes = (flags.get('first') ?? '10,20').split(',').map(Number).filter((n) => n > 0);
  const top = Math.max(...sizes);
  const dir = flags.get('dir');
  const E = flags.has('sf') ? engines() : undefined;
  // Practical's kept reports: --practical, the study's batch folders, and what --ask wrote before.
  const reportsOf = () => readReports([...listOf('practical'), ...(flags.has('no-batches') ? [] : [join(o0.side.dir, 'notes', o0.sid, 'batches')]), ...(dir && existsSync(dir) ? [dir] : [])]).positions as { fen: string; key?: string; at?: string; candidates: { san: string; value?: number; prepScore?: number; state?: string; unvalued?: number; replies?: ReplyValue[] }[]; file?: string; source?: string }[];
  let reports = reportsOf();
  const depthOfKey = (k: string | undefined) => {
    try {
      return Number((JSON.parse(k ?? '{}') as { depth?: number }).depth ?? 0);
    } catch {
      return 0;
    }
  };
  // The reports by position and depth, the newest first (built again when --ask adds some).
  let reportIndex: Map<string, typeof reports> | undefined;
  const reportsAt = (fen: string, depth: number) => {
    if (!reportIndex) {
      reportIndex = new Map();
      for (const p of reports) {
        const k = `${fenKey(p.fen)}|${depthOfKey(p.key)}`;
        const list = reportIndex.get(k);
        if (list) list.push(p);
        else reportIndex.set(k, [p]);
      }
      for (const list of reportIndex.values()) list.sort((a, b) => String(b.at ?? '').localeCompare(String(a.at ?? '')));
    }
    return reportIndex.get(`${fenKey(fen)}|${depth}`) ?? [];
  };
  type Row = (typeof reports)[number]['candidates'][number];
  // One search over every system's move at a position (PLAN.md §5.310; the batch simplify-bb4-2026-12-22, fault 2): the moves
  // the systems play there (`rivalsAt`, filled once they are opened), read from one report's entry, or none of them.
  const rivals = new Map<string, string[]>();
  const rivalsAt = (fen: string, san: string) => {
    const at = rivals.get(fenKey(fen)) ?? [];
    return at.some((x) => bareSan(x) === bareSan(san)) ? at : [...at, san];
  };
  const searchAt = (fen: string, sans: readonly string[], depth: number) => oneSearch<Row, (typeof reports)[number]>(reportsAt(fen, depth), sans, practicalValued);
  const rowAt = (fen: string, san: string, depth: number) => searchAt(fen, rivalsAt(fen, san), depth)?.row(san);
  const practicalAt = (fen: string, san: string, depth: number) => {
    const c = rowAt(fen, san, depth);
    return c && practicalValued(c) ? c : undefined;
  };
  /** The decision's own depth: 7 where one search there reads every system's move, else 5, for all of them alike. */
  const rootRow = (fen: string, san: string) => {
    const moves = rivalsAt(fen, san);
    const deep = searchAt(fen, moves, 7);
    return deep && moves.every((x) => practicalValued(deep.row(x))) ? deep.row(san) : practicalAt(fen, san, 5);
  };
  // A system may be read in another study and chapter (PLAN.md §5.308: 5. Bd3 in JX3v8kXM's k2kyJU1R against 5. Ne2 in the
  // trial study's mgXaDRk9; the batch ne2-regrow-2026-12-21 moved the grown ops into a scratch of the other study by hand):
  // --system "Name=<checkout>#<study id>/<chapter id>" (or #<chapter id> in --study). Its cost against the first is not counted.
  const specOf = (spec: string) => {
    const hash = spec.lastIndexOf('#');
    const where = hash > 0 ? spec.slice(0, hash) : spec;
    const ref = hash > 0 ? spec.slice(hash + 1) : '';
    const [sid, cid] = ref.includes('/') ? (ref.split('/') as [string, string]) : [o0.sid, ref || chapter0.id];
    return { where, sid, cid, ref: `${sid}/${cid}` };
  };
  const opened = systems.map(([name, spec]) => {
    const { where, sid, cid, ref } = specOf(spec);
    const s = openSide(where) ?? fail(`--system ${name}: ${where} is not a data repo checkout`);
    const study = readStudy(s.tree, s.where, sid);
    const chapters = dropAlternatives(study.chapters).chapters;
    const chapter = chapters.find((c) => c.id === cid) ?? fail(`--system ${name}: ${where} has no chapter ${cid} in the study ${sid}`);
    if (sideOf(chapter) !== sideOf(chapter0)) fail(`--system ${name}: ${ref} is a chapter of the other side`);
    return { name, o: { side: s, study: { ...study, chapters }, sid } as Opened, chapters, chapter, ref };
  });
  // Every position where a system has a move of ours, in any of its chapters: the line to it and with it.
  const oursBySys = new Map<string, Map<string, string[]>>();
  const oursOf = (sys: (typeof opened)[number]) => {
    let m = oursBySys.get(sys.name);
    if (!m) {
      m = new Map();
      for (const ch of [sys.chapter, ...sys.chapters.filter((x) => x.id !== sys.chapter.id)]) for (const [k, path] of oursIn(ch)) if (!m.has(k)) m.set(k, path);
      oursBySys.set(sys.name, m);
    }
    return m;
  };
  // Where the systems play different moves at one position: those moves are compared on one search. Each system's own chapter
  // alone (a trial study's other chapters hold other trials, which nobody compares here).
  const playedAt = new Map<string, { path: string[]; sans: string[] }>();
  for (const sys of opened) for (const [k, path] of oursIn(sys.chapter)) {
    const had = playedAt.get(k);
    if (!had) playedAt.set(k, { path, sans: [path.at(-1)!] });
    else if (!had.sans.some((x) => bareSan(x) === bareSan(path.at(-1)!))) had.sans.push(path.at(-1)!);
  }
  for (const { path, sans } of playedAt.values()) if (sans.length > 1) rivals.set(fenKey(makeFen(positionAt(path.slice(0, -1))!.toSetup())), sans);
  const columns: SystemColumn[] = [];
  const lists: string[] = [];
  const toAsk = new Map<string, { fen: string; depth: number; moves: string; candidates: string[] }>();
  const askAt = (fen: string, moves: string, san: string, depth: number) => {
    const candidates = rivalsAt(fen, san);
    if (!searchAt(fen, candidates, depth)) toAsk.set(`${fenKey(fen)}|${depth}`, { fen, depth, moves, candidates });
  };
  type Shown = OurPosition & { fen: string; practical?: number; prepared?: number; gamesScore?: number; games?: number; eq?: EloRead; risk?: NonNullable<ReturnType<typeof riskOf>> };
  // Equal Elo (the owner, 2026-12-16): Lichess's games and ratings, whatever explorer the games above come from.
  const R = await ratingsLookups(look);
  const ratingsWord = R.token ? "Lichess's explorer" : "Lichess's explorer, from the cache folder alone (no LICHESS_TOKEN)";
  // Bands (the owner, 2026-12-16, about 09:00 UTC: "It's probably wise to compare different rating bands"): each a filter on
  // Lichess's explorer (LICHESS_TOKEN, its limiter, the cache under the band's own keys), or a local index built for it.
  const { bands, bandLooks } = await bandLookups('compare');
  const bandFirst = sizes[0] ?? 10;
  note(`compare: equal Elo from ${ratingsWord}: the ratings${look.source.kind === 'local' ? ' (the local index records none)' : ''}`);
  const riskNumbers = { ...RISK_DEFAULTS, ...(state.grow?.risk ?? {}) };
  // Depth (PLAN.md §5.308): each system's line ends below each decision, a reply's share Maia's where the games are thin.
  const maiaDepth = maiaLikely();
  const work: { sys: (typeof opened)[number]; cells: { d: string[]; move?: string; fen: string; inv?: Inventory; firstList: Shown[]; all: number; allList?: OurPosition[]; ends?: { bad: number; of: number }; reach?: number; eq?: EloRead; bands?: BandCell[]; depth?: ReturnType<typeof depthOf> }[] }[] = [];
  for (const sys of opened) {
    const cells = [];
    const follow = followPlaces(sys.o, sys.chapters, side);
    for (const d of decisions) {
      const pos = positionAt(d)!;
      let at = nodeAtSans(sys.chapter, d);
      // A decision met by another order (the batch polish-bb4-2026-12-20: 2... e6 3. Bf4 Bb4 4. e3 Nf6 leads by a note into
      // 2... Nf6 3. Bf4 e6 4. e3 Bb4): read at the place the chapter goes on from its position. Its reach counts every order.
      if (!at?.node.children.length) {
        const p = placesOf(sys.chapters).get(positionKeyOf(pos));
        if (p && p.chapter.id === sys.chapter.id) {
          note(`compare ${sys.name}: ${lineOfPath(d)} goes on at ${lineOf(sys.chapter, p.path)}: read there`);
          at = nodeAtSans(sys.chapter, p.path);
        }
      }
      const fen = makeFen(pos.toSetup());
      const move = at?.node.children[0]?.san;
      if (!at || !move) {
        cells.push({ d, fen, firstList: [], all: 0 });
        continue;
      }
      const below = [...at.path, move];
      const ends = lineEnds(sys.chapter, below);
      const games = await fetchGames(look, positionsNeeded(sys.chapters, sys.chapter, below, ends), `compare ${sys.name}: the games below ${lineOf(sys.chapter, below)}`);
      const inv = inventory(sys.chapters, sys.chapter, below, (f) => games.get(f));
      const all = positionsBelow(sys.chapter, inv, below);
      const firstList: Shown[] = [];
      const ahead = [...(move ? [{ path: d, san: move }] : []), ...all.slice(0, top).map((p) => ({ path: p.path, san: p.ours }))];
      await equalAhead(R.look, `compare: ${sys.name}`, ahead);
      for (const { b, L, ratings } of bandLooks) await equalAhead(L, `compare: ${sys.name}, band ${b.name}`, ahead.slice(0, bandFirst + 1), ratings);
      for (const p of all.slice(0, top)) {
        const f = makeFen(nodeAtSans(sys.chapter, p.path)!.pos.toSetup());
        const ex = await look.explorer(f);
        const m = ex?.moves.find((x) => bareSan(x.san) === bareSan(p.ours));
        const score = m ? scoreOf(m, side) : undefined;
        const eq = await equalAt(R.look, p.path, p.ours);
        firstList.push({ ...p, fen: f, ...(m && score !== undefined ? { gamesScore: score, games: (m.white ?? 0) + (m.draws ?? 0) + (m.black ?? 0) } : {}), ...(eq ? { eq } : {}) });
        askAt(f, p.line, p.ours, 5);
      }
      const via = reachVia(sys.chapters, (f) => games.get(f));
      const rule = endsRuleOf(state).rule;
      const equalEnds = await endsAtEqual(R.look, sys.chapter, ends, (f) => games.get(f), rule);
      const rows = endRows({ chapter: sys.chapter, ends, games: (f) => games.get(f), reach: (p) => via(sys.chapter, p), rootOf: () => below, past: pastOf(look), untouched: [], rule, equal: equalEnds });
      const eqHere = await equalAt(R.look, d, move);
      const reachHere = via(sys.chapter, d);
      const known = reachHere > 0 && Number.isFinite(reachHere);
      if (known) await fetchGames(look, notedFens(sys.chapter, below, follow), `compare ${sys.name}: the games past the notes below ${lineOf(sys.chapter, below)}`);
      const depthEnds = known ? await systemLineEnds(sys.chapter, below, reachHere, { games: (f) => look.explorer(f), likely: maiaDepth.port }, thinGames, follow) : [];
      const depth = depthOf(depthEnds);
      // Each band: our move at the decision, and over the first N positions (raw and at equal Elo, weighted by reach).
      const bandCells: BandCell[] = [];
      for (const { b, L, ratings } of bandLooks) {
        const read = await equalAt(L, d, move, ratings);
        const reads: { reach: number; r?: EloRead }[] = [];
        for (const p of firstList.slice(0, bandFirst)) {
          const r = await equalAt(L, p.path, p.ours, ratings);
          reads.push({ reach: p.reach, ...(r ? { r } : {}) });
        }
        const ok = (x: (typeof reads)[number]) => x.r !== undefined && x.r.games >= thinGames;
        bandCells.push({ name: b.name, ...(read ? { read } : {}), first: { raw: weighted(reads, (x) => (ok(x) ? x.r!.raw : undefined)), equal: weighted(reads, (x) => (ok(x) ? x.r!.equal : undefined)), thinLeft: reads.filter((x) => x.r && !ok(x)).length, elo: reads.filter((x) => ok(x) && x.r!.elo).length } });
      }
      cells.push({ d, move, fen, inv, firstList, all: all.length, allList: all, ends: { bad: rows.filter((r) => r.kind === 'BAD').length, of: rows.length }, reach: reachHere, depth, ...(eqHere ? { eq: eqHere } : {}), ...(bandCells.length ? { bands: bandCells } : {}) });
      for (const depth of [5, 7]) askAt(fen, lineOfPath(d), move, depth);
    }
    work.push({ sys, cells });
  }
  // What no report has, asked (depth 5; the decisions at depth 7 too) when --ask and --dir say so.
  if (toAsk.size && flags.has('ask') && dir) {
    mkdirSync(dir, { recursive: true });
    for (const depth of [5, 7]) {
      const list = [...toAsk.values()].filter((v) => v.depth === depth).map(({ moves, candidates }) => ({ moves, candidates }));
      if (!list.length) continue;
      const pin = join(dir, `compare-d${depth}.json`);
      writeFileSync(pin, `${JSON.stringify(list, null, 1)}\n`);
      // practical.ts asks only the moves its report lacks at a position, so a report with one system's move would give two
      // searches: an entry that does not answer the question whole is taken out, and the position searched for all its moves.
      const pout = join(dir, `compare-d${depth}_out.json`);
      if (existsSync(pout)) {
        const had = JSON.parse(readFileSync(pout, 'utf8')) as { positions: { fen: string }[] };
        const again = new Set([...toAsk.values()].filter((v) => v.depth === depth).map((v) => fenKey(v.fen)));
        writeFileSync(pout, `${JSON.stringify({ ...had, positions: had.positions.filter((x) => !again.has(fenKey(x.fen))) }, null, 2)}\n`);
      }
      const args = practicalArgs(state, { positions: pin, cache: need('cache'), out: pout, depth, explorer: await practicalExplorer(), ...(flags.has('ort-node') ? { ortNode: flags.get('ort-node')! } : {}) }) ?? fail(`${auditStatePath(o0.sid)} has no "practical"`);
      note(`compare: Practical depth ${depth} on ${list.length} position(s) no report has: node scripts/practical.ts ${args.map((a) => (existsSync(a) ? shownPath(a) : a)).join(' ')}`);
      const status = await runPracticalScript(args, ['ignore', 'ignore', 'inherit']);
      if (status !== 0) fail(`compare: Practical ended with status ${status}: run the same command again (it resumes from its report)`);
    }
    reports = reportsOf();
    reportIndex = undefined;
  }
  for (const x of bandLooks) x.L.close();
  const baseSys = opened[0]!;
  const baseOurs = oursIn(baseSys.chapter);
  const owners = ownerFiles(o0, state).filter((f) => f.cid === chapter0.id);
  const who = whoseMoveOf(baseSys.o, state, baseSys.chapter);
  const deckLines = (name: string) => (deckFiles.has(name) ? readFileSync(deckFiles.get(name)!, 'utf8').split('\n').map((l) => l.trim()).filter((l) => /card|deck/i.test(l)) : undefined);
  for (const { sys, cells } of work) {
    const cellsOut: DecisionCell[] = [];
    for (const c of cells) {
      const ex = c.move ? await look.explorer(c.fen) : undefined;
      const m = ex?.moves.find((x) => bareSan(x.san) === bareSan(c.move ?? ''));
      const score = m ? scoreOf(m, side) : undefined;
      const p5 = c.move ? practicalAt(c.fen, c.move, 5) : undefined;
      const p7 = c.move ? practicalAt(c.fen, c.move, 7) : undefined;
      const pRoot = c.move ? rootRow(c.fen, c.move) : undefined;
      const unread = c.move ? [5, 7].filter((depth) => {
        const r = rowAt(c.fen, c.move!, depth);
        return r !== undefined && !practicalValued(r);
      }) : [];
      const cdbAns = c.move ? await look.chessdb(c.fen) : undefined;
      const cdbMove = cdbAns?.moves?.find((x) => bareSan(x.san) === bareSan(c.move ?? ''));
      let sf: number | undefined;
      let sfBest: { cp: number; san: string } | undefined;
      if (E && c.move) {
        const pos = positionAt(c.d)!;
        const mv = parseSan(pos, c.move);
        const sgn = side === 'white' ? 1 : -1;
        if (mv && isNormal(mv)) sf = sgn * cpOf((await E.search({ fen: c.fen, nodes: num('nodes', 1_000_000), moves: [standardUci(pos, mv)] }))[0]!.score);
        // The screen's best, for the refutation rule (his rule of 2026-12-16).
        const top = (await E.search({ fen: c.fen, nodes: num('nodes', 1_000_000), lines: 1 }))[0];
        const tm = top?.pv[0] ? parseUciMove(pos, top.pv[0]) : undefined;
        if (top && tm) sfBest = { cp: sgn * cpOf(top.score), san: makeSan(pos, tm) };
      }
      // REFUTED (his rule of 2026-12-16): ChessDB's first move against ours, and Stockfish's with --sf.
      const cdbFirst = cdbAns?.status === 'ok' ? cdbAns.moves?.[0] : undefined;
      const refutedHere = c.move ? refutedBy(c.move, {
        ...(cdbMove && cdbFirst && Number.isFinite(cdbMove.score) ? { cdb: { ours: cdbMove.score, best: cdbFirst.score, bestSan: cdbFirst.san } } : {}),
        ...(sf !== undefined && sfBest ? { sf: { ours: sf, best: Math.max(sfBest.cp, sf), bestSan: sfBest.san } } : {}),
      }, riskNumbers.refuteGap, riskNumbers.refuteAt) : undefined;
      // CONFLICT (his rule of 2026-12-16, about 14:30 UTC): ChessDB's best and Stockfish's (with --sf) against ours, the gap in
      // win points against Practical's lead of ours over it (the kept reports, depth 7 where both have it).
      const cn = { ...CONFLICT_DEFAULTS, ...(state.grow?.conflict ?? {}) };
      const conflictHere = c.move && !refutedHere ? [...new Set([cdbFirst?.san, sfBest?.san].filter((x): x is string => x !== undefined && bareSan(x) !== bareSan(c.move!)))].flatMap((x) => {
        const cx = cdbAns?.moves?.find((m) => bareSan(m.san) === bareSan(x));
        const gap = enginesGap({
          ...(cdbMove && cx && Number.isFinite(cdbMove.score) ? { cdb: { ours: cdbMove.score, best: cx.score, bestSan: x } } : {}),
          ...(sf !== undefined && sfBest && bareSan(sfBest.san) === bareSan(x) ? { sf: { ours: sf, best: sfBest.cp, bestSan: x } } : {}),
        });
        if (!gap) return [];
        const both = (depth: number) => {
          const at = searchAt(c.fen, [c.move!, x], depth);
          const [a, b] = at ? [at.row(c.move!), at.row(x)] : [];
          return a && b && practicalValued(a) && practicalValued(b) ? { a: a.value!, b: b.value!, depth } : undefined;
        };
        const pr = both(7) ?? both(5);
        const dec = conflictOf(gap.points, pr ? pr.a - pr.b : undefined, cn);
        return dec.flag ? [`${dec.take ? 'TAKE ' : ''}${x} ${gap.points.toFixed(1)} win points better (${gap.text}); Practical ${pr ? `${c.move} ${(pr.a - pr.b).toFixed(1)} ahead at d${pr.depth}` : `has no value for ${x}`}`] : [];
      }).join('; ') || undefined : undefined;
      for (const p of c.firstList) {
        const got = practicalAt(p.fen, p.ours, 5);
        if (got?.value !== undefined) p.practical = got.value;
        if (got?.prepScore !== undefined) p.prepared = 100 * got.prepScore;
      }
      // After preparation (risk.ts): every position of ours below the decision with its report's replies, a reply leading
      // on where the system has our move after it; each score backed up from the lines below.
      const dReach = c.reach !== undefined && Number.isFinite(c.reach) ? c.reach : undefined;
      const nodes = new Map<string, PreparedNode>();
      let reported = 0;
      if (c.move) {
        // From the decision down, by position: a reply leads on wherever the system has a move of ours at the position
        // it reaches, in this subtree or (a transposition) anywhere else in its chapters.
        const rootKey = positionKeyOf(positionAt(c.d)!) as string;
        const oursAt = oursOf(sys);
        const queue: { path: readonly string[]; ours: string; key: string }[] = [{ path: c.d, ours: c.move, key: rootKey }];
        const seen = new Set([rootKey]);
        while (queue.length && nodes.size < 20_000) {
          const p = queue.shift()!;
          const pos = positionAt(p.path);
          const mv = pos ? parseSan(pos, p.ours) : undefined;
          if (!pos || !mv) continue;
          const f = makeFen(pos.toSetup());
          const cand = p.key === rootKey ? pRoot : practicalAt(f, p.ours, 5);
          if (cand && p.key !== rootKey) reported++;
          pos.play(mv);
          const replies = (cand?.replies ?? []).map((r) => {
            const after = pos.clone();
            const m = parseSan(after, r.san);
            if (!m) return r;
            after.play(m);
            const k = positionKeyOf(after) as string;
            const next = oursAt.get(k);
            if (!next || k === p.key) return r;
            if (!seen.has(k)) {
              seen.add(k);
              queue.push({ path: next.slice(0, -1), ours: next.at(-1)!, key: k });
            }
            return { ...r, child: k };
          });
          nodes.set(p.key, { key: p.key, move: p.ours, ...(cand?.value !== undefined ? { value: cand.value } : {}), replies, ply: p.path.length + 1 });
        }
        const deep = prepared(nodes);
        for (const p of c.firstList) {
          const risk = riskOf(deep.get(p.key)?.replies, { reach: p.reach, bar: lowestBar(), numbers: riskNumbers });
          if (risk) p.risk = risk;
        }
        const at = { ...(dReach !== undefined ? { reach: dReach, bar: lowestBar() } : {}), numbers: riskNumbers };
        const d = deep.get(rootKey);
        if (d) {
          const line = worstLineText(worstLine(rootKey, nodes, deep, at));
          Object.assign(c, { deepValue: { value: d.value, positions: d.positions, reported: Math.min(reported, d.positions) }, dRisk: riskOf(d.replies, at), ...(line ? { line } : {}) });
        }
      }
      const cd = c as typeof c & { deepValue?: { value: number; positions: number; reported: number }; dRisk?: ReturnType<typeof riskOf>; line?: string };
      const dRisk = cd.dRisk;
      if (c.firstList.length) lists.push(firstText(sys.name, lineOfPath([...c.d, c.move!]), c.firstList));
      const jf = judgedFiles.get(sys.name);
      const jrows = jf ? (JSON.parse(readFileSync(jf, 'utf8')) as { rows?: Parameters<typeof judgeCounts>[0] }).rows ?? [] : undefined;
      const deep = deepFiles.has(sys.name) ? deepScore(readFileSync(deepFiles.get(sys.name)!, 'utf8')) : undefined;
      cellsOut.push({
        ...(c.move ? { move: c.move } : {}),
        ...(dReach !== undefined ? { reach: dReach } : {}),
        ...(p5?.value !== undefined ? { d5: p5.value } : {}),
        ...(p7?.value !== undefined ? { d7: p7.value } : {}),
        ...(unread.length ? { unread } : {}),
        ...(pRoot?.prepScore !== undefined ? { prepared: 100 * pRoot.prepScore } : {}),
        ...(m && score !== undefined ? { gamesScore: score, games: (m.white ?? 0) + (m.draws ?? 0) + (m.black ?? 0) } : {}),
        ...(c.eq ? { equal: c.eq } : {}),
        ...(c.bands ? { bands: c.bands } : {}),
        ...(cdbMove && Number.isFinite(cdbMove.score) ? { cdb: cdbMove.score } : {}),
        ...(refutedHere ? { refuted: refutedHere } : {}),
        ...(conflictHere ? { conflict: conflictHere } : {}),
        ...(sf !== undefined ? { sf } : {}),
        positions: c.all,
        ...(c.depth ? { depth: c.depth } : {}),
        ...(dRisk ? { risk: dRisk, replyPly: c.d.length + 1 } : {}),
        ...(cd.deepValue ? { atDepth: cd.deepValue } : {}),
        ...(cd.line ? { worstLine: cd.line } : {}),
        first: sizes.map((n) => {
          const list = c.firstList.slice(0, n);
          // A win rate on under the thin bar's games is shown marked and read by nothing (the owner, 2026-12-16).
          const thinLeft = list.filter((x) => x.games !== undefined && x.games < thinGames).length;
          // At equal Elo: Lichess's games on the thin bar or more; how many of the scores lean on the rating gap (ELO).
          const eloFlags = list.filter((x) => x.eq?.elo).length;
          return { n, practical: weighted(list, (x) => x.practical), prepared: weighted(list, (x) => x.prepared), games: weighted(list, (x) => ((x.games ?? 0) >= thinGames ? x.gamesScore : undefined)), ...(thinLeft ? { thinLeft } : {}), equal: weighted(list, (x) => (x.eq && x.eq.games >= thinGames ? x.eq.equal : undefined)), ...(eloFlags ? { eloFlags } : {}), risk: riskOver(list) };
        }),
        ...(c.ends ? { ends: c.ends } : {}),
        ...(jrows ? { judged: judgeCounts(jrows) } : {}),
        ...(deep ? { deep } : {}),
      });
    }
    const mine = oursIn(sys.chapter);
    let cost: SystemColumn['cost'];
    if (sys !== baseSys && sys.ref !== baseSys.ref) cost = { gone: Number.NaN, his: Number.NaN, other: `${sys.ref}, another chapter than ${baseSys.name}'s ${baseSys.ref}: not counted` };
    else if (sys !== baseSys) {
      const gone = [...baseOurs].filter(([k]) => !mine.has(k));
      const baseDeck = deckLines(baseSys.name);
      const deck = deckLines(sys.name);
      const file = owners[0];
      cost = {
        gone: gone.length,
        his: gone.filter(([, path]) => who.of(path).his !== undefined).length,
        ...(file ? { fileMoves: ownerCheck(file.chapter, sys.chapter).missingMoves.length - ownerCheck(file.chapter, baseSys.chapter).missingMoves.length, fileComments: ownerCheck(file.chapter, sys.chapter).missingComments.length - ownerCheck(file.chapter, baseSys.chapter).missingComments.length } : {}),
        ...(deck && baseDeck ? { deck: deck.filter((l) => !baseDeck.includes(l)) } : {}),
      };
    }
    columns.push({ name: sys.name, positions: mine.size, decisions: cellsOut, ...(cost ? { cost } : {}), ...(sys.ref !== baseSys.ref || opened.some((x) => x.ref !== baseSys.ref) ? { where: sys.ref } : {}) });
  }
  look.close();
  E?.quit();
  const missing = [...toAsk.values()].filter((v) => !searchAt(v.fen, v.candidates, v.depth));
  // Each decision's searches, named (PLAN.md §5.310).
  const searches = decisions.map((d) => {
    const fen = makeFen(positionAt(d)!.toSetup());
    const moves = [...new Map(work.flatMap((w) => w.cells.filter((c) => c.move && c.fen === fen).map((c) => [bareSan(c.move!), c.move!] as const))).values()];
    const first = moves[0];
    if (first === undefined) return [];
    return [5, 7].map((depth) => {
      const from = searchAt(fen, rivalsAt(fen, first), depth)?.entry;
      return { depth, moves, ...(from ? { from: { ...(from.file ? { file: shownPath(from.file) } : {}), ...(from.at ? { at: from.at } : {}), ...(from.source ? { source: from.source } : {}) } } : {}) };
    });
  });
  // Depth (PLAN.md §5.308; the owner, 2026-12-21: "Ne2 is less to learn" - mostly because it's super shallow?"): two systems
  // of unlike depth below a decision are no verdict; the command that grows the shallower as deep as the deeper.
  const depthTol = { ...DEPTH_TOLERANCE, ...(state.compare?.depth ?? {}) };
  const pairs = depthPairs(columns, decisions.length, depthTol);
  const whereOf = (name: string) => specOf(systems.find(([n]) => n === name)![1]).where;
  const refOf = (name: string) => opened.find((x) => x.name === name)!.ref;
  // A folder as the command names it (PLAN.md §5.309; the batch ne2-deep-2026-12-21: the PC's own --cache path stopped the
  // push): from here, or from the home folder; one that can only be written whole (another drive) by its place alone.
  const named2 = (path: string | undefined, place: string) => {
    if (path === undefined) return place;
    const shown = shownPath(path);
    const rel = shown.startsWith('~') || !isAbsolute(shown) ? shown : relative(process.cwd(), resolve(path));
    return isAbsolute(rel) ? place : rel.split(sep).join('/');
  };
  const checkoutAt = (path: string) => named2(path, '<the checkout>');
  const growCommandFor = (p: (typeof pairs)[number]) => {
    const d = decisions[p.decision]!;
    const line = lineOfPath(d);
    const move = (name: string) => columns.find((c) => c.name === name)?.decisions[p.decision]?.move;
    const base = systems[0]![0];
    const [sSid, sCid] = refOf(p.shallower).split('/') as [string, string];
    // Where the shallower is grown from, and how, by what its chapter plays at the decision in the first system's checkout (the
    // batch ne2-deep-2026-12-21, fault 3: the command cut the other system's 5. Bd3 in a chapter that never played it): its
    // own move there is grown again below (--regrow), another is cut for it; a chapter that checkout lacks, in its own.
    const chapterIn = (() => {
      try {
        const side0 = opened[0]!.o.side;
        return readStudy(side0.tree, side0.where, sSid).chapters.find((c) => c.id === sCid);
      } catch {
        return undefined;
      }
    })();
    const playedThere = chapterIn ? (nodeAtSans(chapterIn, d)?.node.children ?? []).map((c) => c.san) : [];
    const home = chapterIn ? whereOf(base) : whereOf(p.shallower);
    const own = move(p.shallower);
    const how = p.shallower === base
      ? '--keep-below'
      : !chapterIn || (own !== undefined && playedThere.some((x) => bareSan(x) === bareSan(own)))
        ? '--regrow'
        : `${playedThere.map((x) => `--cut "${lineOfPath([...d, x])}" `).join('')}--force "${line} => ${own ?? '<its move>'}: <the system's reason, as it was grown>"`;
    const deeperFrom = `${whereOf(p.deeper) === home ? '' : ` --deep-like-from ${checkoutAt(whereOf(p.deeper))}`} --deep-like-chapter ${refOf(p.deeper)}`;
    // Short by the move alone, at a like reach, no lower floor helps: deep mode carries line ends on narrowly (§5.309).
    const byMove = p.why.every((w) => w.startsWith('the median line end'));
    return `node scripts/audit/audit.ts grow ${checkoutAt(home)} --study ${sSid} --chapter ${sCid} --system ${/\s/.test(p.shallower) ? `"${p.shallower}"` : p.shallower} --line "${line}" ${how} --deep-like "${move(p.deeper) ? lineOfPath([...d, move(p.deeper)!]) : `${line} <its move>`}"${deeperFrom} --dir <a new work folder> --cache ${named2(flags.get('cache'), '<cache folder>')} --sf-cache ${named2(flags.get('sf-cache'), '<dir>')} --ort-node ${named2(flags.get('ort-node'), '<dir>')}${p.shallower === base ? '' : ' --reuse-from <its last work folder>'} (with the --plan, --cut, --force and --prefer it was grown with; ${byMove ? 'the reach is met, so no --deep-floor: deep mode carries its line ends on by their most played reply to the move bar, PLAN.md §5.309; ' : ''}then apply on a scratch and compare again)`;
  };
  const text = [
    `# compare: ${systems.map(([n]) => n).join(', ')}`,
    '',
    `Chapter "${chapterName(chapter0)}" (${o0.study.meta.name}). Games: ${look.sourceText}. Practical from the kept reports (the study's flags, over what each report asked), the systems' moves at one position from one search over them all (PLAN.md §5.310; named under the table). "First N": the positions of ours below the decision, the most reached first (every move order, each position once), our move's Practical d5 value, prepared score and own score in the games, weighted by reach. Common replies (risk.ts; his words of 2026-12-15, rules.md section 1): after our move, each reply of ${Math.round(100 * riskNumbers.share)}% or more, or of ${Math.round(100 * riskNumbers.minShare)}%+ where still reached at the judge's lowest bar, with our score after it at depth: where the system has our move after the reply, that move's score, which is the mean of its own replies' scores by their shares, down to the last move prepared (Practical's value there, depth 5; the decision's from depth 7 where asked); Practical's value after the reply where nothing is prepared or no report has the position. "worst" and "spread" are the lowest of them and the best less the lowest, over the first N weighted by reach; the worst-case line follows that lowest reply level by level, each bracket the reply's share and our score after it; TRAP: one reply carries more than half of the move's edge over 50% while another common reply is under ${riskNumbers.bad}%. Not the games' raw score after one move, and not deeprep's deep score (given with --deep). A line end scores badly under ${endsRuleOf(state).rule.bad}% on ${endsRuleOf(state).rule.minGames}+ games.`,
    '',
    ...(pairs.length ? [`**DEPTH UNEQUAL** below ${[...new Set(pairs.map((p) => lineOfPath(decisions[p.decision]!)))].join(', ')}: NOT A VERDICT (PLAN.md §5.308). Read the words under the table.`, ''] : []),
    compareTable(decisions.map((d) => lineOfPath(d)), columns, thinGames, { games: look.source.kind === 'local' ? 'the local index' : "Lichess's explorer", ratings: ratingsWord }, bands, bandFirst, depthTol),
    '',
    ...searchText(decisions.map((d) => lineOfPath(d)), searches),
    ...(bands.length ? ['', ...bandOrderText(decisions.map((d) => lineOfPath(d)), columns, bands, thinGames)] : []),
    '',
    ...(pairs.length ? [...depthNotice(decisions.map((d) => lineOfPath(d)), columns, pairs, growCommandFor), ''] : [`Depth: every system's line ends below each decision within the tolerance (the median reach within ${depthTol.reach} times, the median line end within ${depthTol.moves} move(s); audit.json's compare.depth).`, '']),
    ...(missing.length ? [`NOT COMPLETE: Practical has no kept report for ${missing.length} position(s), or none that holds every system's move there (a "-" or "N of M" above): --ask --dir <work folder> runs it (depth 5; the decisions at depth 7 too; the systems' moves at one position in one search).`, ''] : []),
    `Deep score: deeprep's eval is the owner's own tool (qchess_extension, on his PC): node tools/deeprep.mjs eval <held-out months> <the chapter as each system has it> --side ${side} --moves "<the decision's line>", its output given as --deep "Name=<file>".`,
    '',
    '```',
    ...lists,
    '```',
    '',
  ].join('\n');
  if (flags.has('out')) writeFileSync(flags.get('out')!, scrubPaths(text));
  if (flags.has('json') && flags.has('out')) writeFileSync(flags.get('out')!.replace(/\.md$/, '') + '.json', `${JSON.stringify({ decisions: decisions.map((d) => lineOfPath(d)), systems: columns, searches: decisions.map((d, i) => ({ decision: lineOfPath(d), practical: searches[i] })), depth: { tolerance: depthTol, unequal: pairs.map((p) => ({ ...p, decision: lineOfPath(decisions[p.decision]!), command: growCommandFor(p) })) } }, null, 1)}\n`);
  say(text);
  // Exit 4 on DEPTH UNEQUAL (no verdict), above 1 (NOT COMPLETE).
  return pairs.length ? 4 : missing.length ? 1 : 0;
}

const COMMANDS: Record<string, () => number | Promise<number>> = { check, ledger, base, 'put-chapter': putChapter, rejudge: rejudgeCommand, inventory: inventoryCommand, screen, difficulty, judge, practical, lines: linesCommand, clickables: clickablesCommand, apply, lint, scan, rep, 'close-calls': closeCallsCommand, 'add-chapters': addChapters, 'cache-pull': cachePull, 'cache-push': cachePush, status: statusCommand, gate: gateCommand, scratch: scratchCommand, round: roundCommand, cost: costCommand, lock: lockCommand, unlock: unlockCommand, tally, 'explore-pgn': explorePgnCommand, 'explore-start': exploreStart, 'explore-run': exploreRun, 'explore-report': exploreReportCommand, chessdb: chessdbCommand, moves: movesCommand, screened: screenedCommand, steps: stepsCommand, ends: endsCommand, endcard: endCardCommand, oneplan: endCardCommand, storms: stormsCommand, siblings: siblingsCommand, misses: missesCommand, lf: lfCommand, pools: poolsCommand, alternatives: alternativesCommand, grow: growCommand, compare: compareCommand, copied: copiedCommand, archive: archiveCommand };
const run = command === undefined || flags.has('help') ? undefined : COMMANDS[command];
if (!run) fail(`usage: node scripts/audit/audit.ts <command> <checkout>[@rev] --study S [options]\n${USAGE}`);
// A MoveNode import kept for the types above when a build strips unused ones.
export type { MoveNode };
// An early end is said, with code 13, never read as a clean run (§5.258).
guardEarlyEnd(`audit.ts ${command}`, enginesText);
stepNoted(`audit.ts ${command} started`);
// A stop thrown where nothing awaits it (a promise left running beside the one that stopped): the command ends as stopped.
process.on('unhandledRejection', (e) => {
  if (!(e instanceof Stop)) throw e;
});
let code: number;
commandRunning = true;
try {
  code = await run();
  if (stopped) code = 2;
} catch (e) {
  // A local explorer that stops mid-command (lookups.ts), or ChessDB refusing for its rate limit past its retries (§5.234),
  // ends it here, in words, not a stack; anything else with its stack.
  // A line the chapter lacks (inventory.ts, notes.ts and the others throw it from deep inside): one sentence, exit 2 (§5.243).
  // A stop (`fail`) has said its words already: exit 2.
  if (e instanceof Stop) code = 2;
  else {
    const noLine = e instanceof Error && /^no such line in /.test(e.message);
    const local = e instanceof Error && (noLine || /local explorer/i.test(e.message) || (e as { stopped?: boolean }).stopped === true || (e as { rateLimited?: boolean }).rateLimited === true);
    if (local && (e as { rateLimited?: boolean }).rateLimited) note('Stopped: ChessDB kept refusing for its rate limit. Nothing it refused was kept as an answer; wait a while, make sure no other process asks ChessDB (one Practical or audit command that asks it at a time), and run the same command: it resumes from the cache.');
    note(local ? (e as Error).message : e instanceof Error ? (e.stack ?? e.message) : String(e));
    code = stopped ? 2 : local ? 2 : 1;
  }
}
// What a local index could not give: the positions past the plies it counts, read as missing, never as no games.
const past = [...new Set(opened.flatMap((l) => l.pastIndex()))];
if (past.length) note(`The local index has no moves at ${past.length} position(s) past the plies it counts (asked this run: such answers are never cached, so a rerun counts them again): they are missing, as above (NOT COMPLETE where a count needed them), never read as positions without games. Lichess's explorer has them (--explorer lichess).`);
// ChessDB's rate limit over the command (§5.234): 0 refusals in a clean run; each refusal was asked again, never read as an answer.
const cdbAsked = opened.reduce((n, l) => n + (l.stats().chessdbRequests ?? 0), 0);
const cdbRefused = Math.max(0, ...opened.map((l) => l.refused()));
if (cdbAsked || cdbRefused) note(`ChessDB rate limit: ${opened.reduce((n, l) => n + (l.stats().chessdbLimited ?? 0), 0)} refusal(s) of ${cdbAsked} request(s), each asked again after a pause (0 in a clean run)${cdbRefused ? `; ${cdbRefused} refusal(s) kept as answers in the cache folder's file skipped` : ''}${chessdbInFlightFromEnv() !== undefined ? `; ${chessdbInFlightFromEnv()} lookup(s) in flight (REPWORKS_CHESSDB_IN_FLIGHT)` : ''}.`);
const gate = gateTotals();
if (gate && gate.sent) note(gateText(gate));
// Whatever is still open (Stockfish's processes, timers): the command is over, with its code (§5.233). Since §5.242 what holds
// handles is let go first, in order (the lookups, the engines' processes, fetch's open sockets), and Node ends when its loop
// is empty: `audit.ts practical` ended with exit 127 on Windows now and then, Node asserting at shutdown (src\\win\\async.c),
// after process.exit() was called with such handles still closing. process.exit() only if something still holds it.
// A stop (exit 2) is let go of the same way, its Practical runs ended first (the batch h2-apply-2026-12-16).
exitWhenWritten(code, () => inOrder([
  ['the Practical runs it started (practical.ts)', () => endOwnRuns()],
  ["the lookups (the explorer, ChessDB, the local gate's timers)", () => {
    for (const l of opened.splice(0)) {
      try {
        l.close();
      } catch {
        // Closed by its command already.
      }
    }
  }],
  ["the engines' processes", () => quitAll()],
  ["Maia's session", () => releaseMaia()],
  ["fetch's open sockets", () => closeFetch()],
]));
