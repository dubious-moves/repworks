# Repworks: waiting for the owner's testing session

What has been built but not yet checked live on the owner's devices. Sessions add to it when they
push something only the owner can check, and remove an item once the owner reports it. Each
item names its `PLAN.md` section, which says what to check. Report findings to any session; it
fixes them and updates this file.

**How it is organised** (since 2026-11-10, PLAN.md §5.160): one walk through the app, a section
per screen, in this order:

1. Home and Today
2. Studies and the study page (the notation, the explorer, the engines, the analysis board)
3. Training (the day's queue, Learn, a line picked, the line list, mistakes)
4. Show and grade
5. The storm
6. Game cards and Games
7. Practice and the checklist
8. Endgames
9. Ideas (idea cards, opening-idea decks, model games)
10. Progress
11. Import and share
12. Settings and sync
13. The spike and installation (the installed app, the start, the frame around every page)
14. The Chessnut Move (when the board arrives: CHESSNUT.md)

Within a screen the newest items come first. Each item names its section and date. Its bullets
are what waits for the owner's devices; its last line, **Checked**, says what tests, headless
screenshots or runs in a cloud container already covered, so it isn't asked again. An item that
spans screens sits under the screen it is mostly about, and the others point to it. Items that a
later change replaced are folded into the later item; items already reported working are gone
(Phase 0's, and the parts of Phase 1 the owner reported on 2026-10-06 and 2026-10-07).

## 1. Home and Today

### Archived studies (§5.270, 2026-12-10)

- Archive a repertoire study from its card (🗄): it leaves the home, today's Repertoire row and the Train card, and a
  Search for its chapters finds nothing. Do the same for a reference study from its settings ("Archive…").
- The home's page row then has "Archive · N"; its page lists them, each opening to read, with "Bring back" and delete.
- Bring one back: its moves are due again as they were (the progress log is untouched), and its idea cards too.
- On a second device, after a sync: the study is archived there too, and archiving on one device and renaming on the other
  both hold.

### The studies by recency (§5.252, 2026-12-04)
- On the home, each panel's studies: the one you opened last on this device first. Open a study
  lower down (or train it from its card), come back: it is at the top. The phone and the PC
  each keep their own order (nothing is synced); studies not opened since this build follow by
  name. Is per device right, or should the order follow you across devices?

### A study's card: how far it is learned (§5.169, 2026-11-12)
- On the home, each repertoire study's card has a thin bar and "n of m moves started · k
  mature" under its counts. Do the numbers fit what you know of each study (the ones you have
  finished, the ones barely begun)? Reference studies and idea decks should have none.
- Is the bar worth its place on the card, on the phone too, or is the line of words enough?
- **Checked**: unit tests; Playwright on a desktop and an emulated phone; headless screenshots in
  Forest and Paper. Nothing on the real repertoire.

### Openings found by name in search (§5.181, 2026-11-15)
- In **Search**, type an opening's name ("najdorf", "grunfeld exchange"): a group **Openings**
  after Studies and Chapters, the openings your chapters reach first with "n chapters". A tap on
  one searches for its moves: the chapters that reach that position, by any move order, and the
  analysis board's link; ← comes back to the name.
- With your real repertoire: do the counts fit (a position reached by another move order
  counted)? Are eight openings the right number before "add a word to narrow them", and is the
  group in the right place (after your own studies and chapters, before comments)?
- The first search on the phone reads the list (3,865 lines): is there a wait you notice?
  (60 ms in Node; not measured on a phone.)
- **Checked**: unit tests, Playwright (desktop and emulated phone), a headless screenshot at the
  phone's size. Nothing on the real repertoire.

### Search (§5.166, 2026-11-11)
- **Search**, after Import on the home: one box over every study on the device.
  - A chapter by a word of its name, or one of its study's and one of its own ("najdorf bg5").
  - A comment by words remembered from it, in any order; the hit names its chapter and move, and
    opens the chapter there.
  - A position by its moves ("1.e4 c5 2.Nf3 d6", or "e4 c5 Nf3 d6", or another order that reaches
    it) or a pasted FEN: every chapter that reaches it, and a link to the analysis board at it.
  - ← from a hit comes back to the same words and hits.
- With your real repertoire: are the hits there as fast as you type, on the phone too? (Measured
  in Node only: 3 to 7 ms a search over 480 made-up chapters.) Are 40 chapters and 60 comments
  enough to show before "add a word to narrow them"?
- Should the hits' order be different (positions, studies, chapters, comments)? Should anything
  else be searched (the games, the storm's positions)?
- **Checked**: unit tests and Playwright (desktop and emulated phone); nothing live yet.

### Today, and the counts on Games and Storm (§5.158, 2026-11-10)
- The home's **Today** card, above the training card: a row for each kind of work with something
  to do (repertoire, ideas, game cards, endgames, the checklist's next line, storm), and **Next**
  opening the first. Is the order right? Should the checklist and the storm, which never run
  out, count for Next only when nothing else is due?
- The game cards' row and "Games · n due" appear once the Games screen has been opened on that
  device (the home reads the deck as the Games screen last saw it, not every game). Open Games
  once, then reload the home: the row stays. New games from a Refresh show after the next visit
  to Games.
- "Storm · n ready" on the home's Storm button and the storm's row: the same n as the storm's
  page shows for the whole repertoire with your focus.
- Opened straight after a reload, Game cards → Review now waits for the games to be read instead
  of saying "Nothing to review" (a bug the Today card's link found).
- **Checked**: unit tests and Playwright (desktop and emulated phone); nothing live yet.

### A quicker home (§5.156, 2026-11-07)
- The home after a reload, on the phone with your real history: the due counts should come
  sooner than before (they waited for the folded settings panel to replay the whole history).
  Settings and Debug (two panels since §5.159) still open with everything in them.
- **Checked**: the tests, and timings on an emulated phone with the CPU slowed 4× (1.8 s against
  3.2 s with 3,000 reviewed cards); nothing live yet.

### The home's layout (§5.88)
- Home, training, games, coverage, storm: the dropdowns and boxes in the theme's colours; home's
  buttons and the training buttons on the phone in even rows. Anything that now looks off?

### The study cards (§5.15, Phase 1)
- The study cards on the real repertoire (the counts, the side tags); a study made with no import,
  renamed, its chapters renamed, turned, moved and deleted through the ⚙ dialogs, and deleted from
  its card, then synced to the other device. (Reported working on 2026-10-06 on the owner's test
  studies; what stands is the real repertoire.)

## 2. Studies and the study page

### Explain, by Claude: the helper on your PC (PLAN.md §5.342, 2027-01-02)

- **Once**: `claude --version` in a terminal. If there is none, install Claude Code (https://code.claude.com/docs), run `claude`, and sign in with your Claude plan (not an API key). If Claude's settings have paid "extra
  usage" on, turn it off, so that nothing can ever be billed.
- **Each time**: in the repworks folder, after `git pull`, `node scripts/explain/helper.ts`, and leave the window open. It should say "signed in with the pro plan".
- In the app on that PC: the analysis board, ⚙ beside the engine, "Explain, by Claude": switch it on and press Test. Brave may ask for leave to reach this computer, as for the local explorer.
- Play a move you once got wrong, press "Explain …", then "Explain the best move here". Is the reason the real one? Is it short and plain enough? Is half a minute too long?
- Review game cards: a mistake, once answered, has "Explain …" and "Why …". "Keep as a note" should show on the phone after a sync.
- The last line says how full your plan's limits are: how much do ten explanations take? Try Opus on one where Sonnet was weak.
- Say which explanations were wrong or beside the point, with the position: the test can be made stricter by them.
- **Checked**: the built app with the helper, Stockfish and Claude in headless Chromium on Linux, desktop and phone size; the helper's refusals by tests. Not Windows, not Brave, not with Maia on.

### Priority levels in a review list: high, medium, low (PLAN.md §5.265, 2026-12-08)

- After the app updates, open the 1. Nc3 study's Review panel on the desktop and on the phone. `moves-g6` is a list made
  before the levels: its "look first" positions should read as high and everything else as medium (6 high, 26 medium),
  the folded head "· 1 high, 24 medium" (or what is open then), and no "OK all low" (nothing in it is low). Your answers
  given before stay as they were.
- The next batch's list carries the levels: the positions grouped "High priority", "Medium priority", "Low priority",
  each head with its open count, and the list's head "· 1 high, 1 medium, 23 low" or so. Readable on the phone?
- "Next open" goes to a high position while one waits, then medium, then low. From a high one you skip, it goes on to
  the next level, and comes back to the high one after that: right, or should a skipped one stay skipped?
- "OK all low…" asks first ("OK for the N low-priority positions still open …?") and answers the low ones alone; "OK all
  open…" names what it answers by level and leaves high waiting. Is the wording short enough, and are the two buttons
  where you look for them?
- Were the low positions ones you were happy to wave through, and was anything medium or low that you had to correct?
  `review-answers.ts` tells an OK given by "OK all low" or "OK all open" from one given position by position.
- An older app (a device not yet updated) shows the high positions as "Look first" and the rest as before: say if one
  does anything else with a new list.
- **Checked**: unit tests (the format read and written, an older list read as before, levels by position, "OK all" by
  level, the answer's mark, `chapter-diff --review`'s defaults, `review-answers`, `lint --list`, `status`), Playwright for
  the panel (desktop and emulated phone: grouping, counts, "Next open", both buttons, the marks in the synced log, an
  older list with `first` only), and `moves-g6` from the data repo read by `review-answers.ts`, `status`, `lint --list`
  and the panel in a headless build in a cloud container; **not** on a device.

### A summary first on each review position, the details in one fold (PLAN.md §5.222, 2026-11-28)

- After the app updates, open the Jobava study's Review panel. Does every position open with a
  sentence or two on what changed, with "Details" closed under it and OK, No and Note below?
- Your example, 8. b4 after 1. Nc3 d5 2. d4 Nf6 3. Bf4 a6 4. e3 c5 5. dxc5 Nc6 6. a3 e5 7. Bg5
  Be6: it should read "8... h6 9. Bxf6 and 8... d4 9. exd4 are drilled again (an earlier list had
  made them clickable lines). New comment, with the clickable line 8... a5 9. Nf3." Is that the
  sentence you wanted, and is it true to the chapter?
- Is the wording right for you: "now a clickable line in the comment, no longer drilled",
  "drilled again (an earlier list had made it a clickable line)", "Added, drilled: …", "New
  comment", "The comment changed."? Too long anywhere? A position where the summary says less
  than you needed, so that you had to open Details?
- 10. g5 after 1. Nc3 d5 2. d4 Nf6 3. Bf4 a6 4. e3 Bf5 5. Nf3 e6 6. Ne5 Nbd7 7. g4 Bg6 8. h4 h5
  9. Nxg6 fxg6 says "10... Ne4 11. Qd3 (the drilled line was 10... Ne4 11. Nxe4)": is it useful
  to be told that the comment's line plays another move than the drilled one did?
- Open "Details" on a position of several items: the comment's was and now, each item with the
  session's note and its badges, "One by one" at the bottom. Anything you want back outside the
  fold (the session's note, most likely)?
- Put a removed reply back on the board with the panel open: does the summary change to "drilled
  again" at once?
- The two positions you answered one by one: their Details start open. Right, or closed there too?
- On the phone: does the summary wrap, and do OK, No and Note stay in their row?
- From the next batch on the session writes the summary itself (what changed and why). When the
  first such list comes: is its sentence better than the computed one?
- **Checked**: unit tests, Playwright (desktop and emulated phone), and your four lists with your
  chapters seen in the panel from a fake repo at desktop and phone size (55 positions, each with
  a summary, none wider than its entry); **not** on a device.

### The session's words on a "look first" position, outside the fold (PLAN.md §5.225, 2026-11-28)

- Open the two new lists, "Jobava: 3... a6 again" and "Jobava: 3... c6 again". On each position
  marked "Look first", the session's note now stands under the summary, whole, with "Details"
  closed under it and OK, No and Note right after. Read to the end of each note before you
  answer: three of them ask you something, and their last sentence says what OK and No will do.
  - the marks' scale, at 10. Bh2 after 1. Nc3 d5 2. d4 Nf6 3. Bf4 c6 4. e3 Bg4 5. f3 Bh5 6. h4
    Bg6 7. g4 h5 8. g5 Nfd7 9. Nge2 e6 ("OK keeps the eval bar's scale, and I then change your ?!
    on the knight move to ?; No with a note for the other scale or your own limits.");
  - a rule for an easy main reply just under the guide, at 8. g4 after 1. Nc3 d5 2. d4 Nf6 3. Bf4
    a6 4. e3 Nc6 5. Bd3 Bg4 6. f3 Bh5 7. h4 Bg6 ("OK takes (a); No with a note for (b) or your own
    wording.");
  - a rule for a common reply under a rare one, at 5. Bd3 after 1. Nc3 d5 2. d4 Nf6 3. Bf4 c6 4. e3
    Nbd7 ("OK takes the rule top down and leaves the three as they are; No takes the letter, and I
    drill all three.").
- Is a long note readable there, or would you rather have the first lines and a "more"? (The end
  is where it says what your answer does, so it is shown whole.)
- A position with notes on two of its items names each (its kind, and a part's line): clear?
- Positions without the mark are as before: their notes are under "Details". Is there a note you
  wanted outside on one of those?
- On the phone: does a long note wrap, and are OK, No and Note right under it, on one row?
- **Checked**: unit tests, Playwright (desktop and emulated phone), and the two lists with your
  chapters seen in the panel from a fake repo at desktop (1440×900) and phone size: 69 positions,
  16 marked, every marked one with its notes outside the fold and none left inside it, no unmarked
  note outside, nothing wider than its entry, the buttons on one row; **not** on a device.

### What the replay of batch 3 changed in the audit (PLAN.md §5.221, 2026-11-28)

Nothing here touches the app: these are for your answers in the next list, not for a device.

- Two rules proposed, each asked in the next list as a question marked "look first" (they are in
  the data repo's `corrections.md`, "Rules proposed"): does a common reply under a rare one ride
  in the rare one's clickable line (recommended: yes, as batch 3 has it), and what is "an easy
  main reply just under the guide" (recommended: no number; the guide holds, your own exceptions
  named)?
- Two questions about the idea deck, asked the same way: card "8. Trade on d6 before castling
  long" marks castling long at once with ?!, which Stockfish 16 and 18 lite carry (6.5% and 7.9%
  given up against the 6% the mark needs) and Stockfish 19 does not (3.9% to 5.1%); card "5e. c3
  opens the way to a4" has a side line with another move than the repertoire's.
- The closed subtrees judged again by today's count of reach: the data repo's
  `notes/JX3v8kXM/rejudge-2026-11-28.md` lists every reply the judge would drill that is not
  drilled now. Whether they come back, and how (one list, or with each subtree's next batch), is
  yours.
- When a list's notes read better or worse for it: a note may no longer name a move alone
  ("9... Kd7"); every move stands in its full line, or right after it in the same sentence.

### "Look first" on a review list, and the audit running by itself (PLAN.md §5.220, 2026-11-28)

- The next batch's list (batch 6) after a sync, on the desktop and on the phone: does the panel's
  folded head say "· N to look at first"? Open: are the marked positions at the top of the list,
  each with "Look first" before its line and a coloured edge, and readable on the phone (the mark
  not pushing the line off the row)?
- "Next open" from anywhere: does it go to a marked position while one waits?
- "OK all open…": does it say "The N marked “Look first” stay open", answer the others only, and
  is the button gone when only marked positions wait? Is leaving them right, or would you rather
  OK them too with a second press?
- Were the marked positions the ones worth your time, and was anything unmarked that you had to
  correct? (The ledger's "Batches" table counts both from your answers; say if a kind of change
  should always be marked.)
- A rule proposed as a question in a list ("A rule for rules.md …"): is the wording yours?
- The scheduled sessions: does a run that finds you reviewing stop with one line? After you
  answered everything and left the app for half an hour, does the next run start the batch, and
  is its last message's first line "<study>: <batch> is ready: N positions, M to look at first" in
  the notification? 30 minutes of quiet and a wait of up to 24 hours for ChessDB's exploration:
  right, or too careful?
- Two sessions at once (a scheduled one while you started one by hand): does the second stop on
  the lock?
- **Checked**: unit tests (the lock between two checkouts of one remote, every reason `status`
  gives), Playwright for the panel (desktop and emulated phone), `status`, `explore-pgn`,
  cdbexplore `--list`, `chessdb` and one on-demand run on the real data repo in a cloud container;
  **not** on a device, not a whole unattended batch, not two real sessions contesting the lock.

### The Review panel by position: one answer for the items at a move, "OK all open" (PLAN.md §5.218, 2026-11-28)

- Open the Jobava study's Review panel after a sync. Does the head say about "54 positions open of
  55" where it said 115 items? Under "Jobava: drill by difficulty", is 7. Bd3 one entry with its
  comment (was, now), the removed lines and the session's words under it, and one row of buttons?
- Is that entry readable on the phone, or too long: should the comment's old text be folded, or
  the session's words come before the lines?
- OK on a position: does it say OK and the count drop by one? The same button again: is it open
  again? A note: is it shown once?
- "One by one": No to one removed line, OK to the rest. Does each row show its own answer, and is
  the button easy to find and to hit?
- A row that says "from Jobava review: low priority (73)": is it right that the position sits
  under the newer list and is gone from the low list, whose count is now 26 positions?
- Put a removed reply back on the board: does its row say "Changed since" while the comment still
  waits, and does OK then leave "Changed since" on that row?
- "OK all open…" on the low list: does it ask with the count first, and after "OK all" is the list
  "all answered" with every position still able to be taken back? Would you want one "take back
  all" too?
- Your earlier answers (the OKs, the No with its note): are they still on their items?
- Sync, then ask the session for `scripts/review-answers.ts`: does its list by position read as
  you answered?
- **Checked**: unit tests, Playwright (desktop and emulated phone, the events found in the pushed
  log), the scripts read-only on the real data repo in a cloud container (115 items, 55
  positions) and the real lists seen in the panel from a fake repo at desktop and phone size;
  **not** on a device.

### The Review panel: a session's list answered on the study page (PLAN.md §5.216, 2026-11-27)

- After a reviewing session pushed a list (`scripts/chapter-diff.ts --review`) and the device
  synced: does the study page show "Review · N open" under the notation, folded? Is that the right
  place on the phone (it is above the explorer) and on the desktop (under the notation, in the
  right column)?
- Open it, tap an item: does the board go to that move, in another chapter too? Does "Next open"
  walk through the items in a sensible order?
- OK, No, a note: are the buttons easy to hit on the phone? Is the line readable (grey lead, bold
  change), and is "More" (the old and new line, a part's other lines) where you want it?
- Change a move an item is about: does the item say "Changed since" and stop counting?
- Sync, then ask the session to read the answers (`scripts/review-answers.ts`): did they arrive?
- Say what is missing: a count on the home, an answer that picks one of several moves, hiding a
  finished list.
- **Checked**: unit tests, Playwright (desktop and emulated phone, a list seeded in the fake repo,
  the answers found in the pushed log) and screenshots of both; the scripts on a scratch copy of
  the real data repo; **not** on a device, and no session has pushed a list to the real repo yet.

### A change list's links open the app at the move (PLAN.md §5.214, §5.215, 2026-11-27)

- A reviewing session gives a change list made by `scripts/chapter-diff.ts` for a study in the data
  repo. On the phone, with the study synced: does a link ("open") open Repworks at that move of
  that chapter? Does it open the installed app or the browser? Say if the browser, and whether
  that is a problem.
- The installed app (§5.215). On the desktop, set the app's "Open supported links" to open in
  Repworks (Chrome: `chrome://apps`, right-click Repworks, App settings; Edge: `edge://apps`, the
  app's details). Then, **with the app already open** on some other page, click a link of the list:
  does the app come to the front **at that move**? With the app closed: does it start there? Does
  Back return to where you were?
- On the phone, with the app open in the background, tap a link: does the app come forward at the
  move, or does a browser tab open (and does that tab show your studies)?
- A removed line's link ("open at 3. Bf4"): does it land on the last move still there?
- Is the list readable on the phone: the full lines with the new part in bold, a part's other
  lines, a comment shown as "added after the old text"? Say what to cut or move.
- The hand-off itself (the session writes the chapter into the data repo, you review and edit in
  the app, the session reads your commits): does a version the session pushed arrive on the phone
  and the desktop without a conflict while you weren't editing?
- **Checked**: unit tests (every link read back by the app's router to its move), the script run
  read-only on the real data repo in a cloud container, and Playwright for the open app following
  a link (the browser's launch queue stood in for); **not** a link followed on a device or into an
  installed app, and no session has written a study into the data repo yet.

### Stockfish 19's full net (§5.186, 2026-11-15)
- On the desktop: ⚙ → Version → "Stockfish 19, full net" → Save, then switch Stockfish on. It
  downloads 99 MB once: how long does it take, and does the bar (`SF19F`) start searching after
  it? With threads on it downloads a second 99 MB build.
- Does it feel different from Stockfish 18 at the same depth (the storm's verdicts, an endgame's
  "Checking your moves…")? Nothing here measured its strength at the app's depths.
- On the phone, if tried: does it start at all (99 MB of wasm in memory), and how long?
- **Checked**: Node and headless Chromium only: each build answers and searches; the choice
  downloads the full build and no lite one, and is kept. No real device.

### Maia's model: the official 23M (§5.188, 2026-11-15)
- ⚙ → "Maia's model" → "Maia 3, 23M" → Save. With Maia on, the dialog asks for its download (60 MB
  with the runtime, once). Do the explorer's Ml and Ms columns come as before, with somewhat
  different percentages?
- A practice game against Maia with it chosen: does the opponent play sensibly? (Only there does
  it read the game's last moves.)
- Is it as fast as the first model (the columns, the storm's ratings)? In the cloud they were
  equal.
- With "on the graphics processor" on too: what does Maia's line under the switch say? (This
  export needs no 16-bit floats, unlike the first model; never run on any adapter.)
- **Checked**: against the official code's numbers under Node and in headless Chromium
  (desktop). No phone, no graphics processor. (Whether it predicts better, and with what, is
  measured since: §5.190.)

### The 23M as the default, ratings recording their model (§5.191, 2026-11-16)
- A device with Maia on and no model ever chosen: does it ask for the 23M's download (45.8 MB) the
  next time Maia starts, and the engine's settings show "Maia 3, 23M" with "the default"? Pick
  "Maia 3" there to go back: its file is still stored, no second download.
- The storm's home after the change: the positions' Maia ratings are "rated" fewer than before and
  fill in again while the page is open (about a second a position); then difficulty and likely
  moves are as before, give or take. With two devices, do their files end up with the 23M's
  ratings on both?
- The 23M on the graphics processor (§5.184's switch): what does Maia's line say? Never run on a
  real adapter.

### Maia reading the line (§5.190, 2026-11-15)
With "Maia 3, 23M" chosen (⚙ → Maia's model), everything that asks Maia sends the positions that
led to the one asked about. The first model ignores them, so nothing changes there.
- The study page: step along a line with the 23M chosen. Do the Ml percentages differ from the
  first model's, and stay the same when you come back to the same position by the same moves? Does
  it feel as fast? (A position now costs one run per line that reaches it.)
- The Practical column with Maia on: do the values still arrive in about the time they did, and
  does the purple preview? (Maia is asked once per position and line, so a search that meets the
  same position by two move orders asks twice.)
- "Practise from here" from the study menu, from the analysis board, from a game's position and
  from the games' explorer, and a checklist's drill: does the opponent play sensibly from the
  first move, knowing the moves before it? (Only a game's position and the checklist, the study
  and the analysis board hand over their line: a position opened by its FEN alone starts with
  none.)
- The storm: Continue on a good move (Maia's reply), and the Maia ratings of the positions
  gathered (the line is read from the chapter): is a position's difficulty and its likely moves
  as before, give or take? Ratings made with the other model are kept as they are until the
  positions are rated again (Clear gathered positions).
- Endgames, "Maia alone": does the defence still play like a person? The continuation of a line
  (Lc0 against people) with the 23M.
- Node: `node scripts/storm-gather.ts … --maia-model 23m` rates the cloud's positions with the
  23M and their lines; `MAIA_MODEL=23m node scripts/ideas/cv.ts maia <pos>` reads the 23M.
- `node scripts/maia-eval.ts <dump.pgn.zst>` measures the models on a Lichess dump: run it on your
  own part to check the numbers in PLAN.md §5.190 (about 40 minutes for every condition, 4 threads).
- **Checked**: by unit tests (the batch and its key, the line along a study's path, a storm
  position's line, the search's moves, the service's asks, the priority, continuation and tactic
  walks) and in headless Chromium, desktop (the explorer's Maia column on a line equals the
  model's numbers with the line and differs from the position alone). No phone, no device.

### Maia and Lc0 on the graphics processor (§5.184, 2026-11-15)
- On the desktop and on the phone, each: ⚙ (engine settings) → "Maia and Lc0: on the graphics
  processor, where it is faster (WebGPU)". It downloads 16.8 MB once. With Maia and Lc0 on, open
  ⚙ again after a few seconds: what does each line say? ("Lc0: on the graphics processor, n ms a
  run against m on the processor", or "on the processor (…)" with a reason.) **Those numbers are
  the point**: no real graphics processor has run this, only Chromium's software one.
- Maia has never run on a graphics processor at all (its model needs 16-bit floats in shaders,
  which the software adapter lacks). If it says "on the graphics processor": do its explorer
  columns show the same percentages as with the switch off, at a few positions?
- If the box is greyed out, the line under it says why (no WebGPU, or no JSPI before Chrome 137).
- With it on, is anything slower to start (Maia's columns, Lc0's row, the storm's Maia, an
  endgame's defence)? Each engine checks itself once a session, a second or two.
- **Checked**: unit tests; Playwright with the software adapter and the real Lc0 network (kept,
  the reference's numbers from the graphics processor; Maia's fallback by a real failure; no
  gain; no WebGPU). No real adapter, no Android.

### The engine bar: the status on its own row (§5.182, 2026-11-15)
- On the phone, and on the desktop's study page, switch Stockfish on: under the three switches
  a row with "Depth 20" whole and, once the search is done, + at its right; ⚙ stays inside the
  panel. Does anything under the bar move when + comes? Is the extra row acceptable on the phone?
- **Checked**: Playwright (desktop and emulated phone), headless screenshots. Not your phone's
  font, which is where it went past the screen's edge.

### The opening's name under the analysis board (§5.181, 2026-11-15)
- On the analysis board, play a few moves: under the board, "B90 · Sicilian Defense: Najdorf
  Variation" for the move shown, by any move order, kept past the list's last name; nothing at
  the start or in an ending. Is it in the right place on the phone (between the board and the
  FEN box), and is the ECO code wanted?
- **Checked**: unit tests, Playwright (desktop and emulated phone), a headless screenshot at the
  phone's size.

### The repertoire's moves on the analysis board (§5.165, 2026-11-11)
- On the **analysis board** the explorer's third tab is **Repertoire** (it was "Study", and read
  "The study plays nothing here."): at the board's position, the moves your whole repertoire plays
  there, with their lines and their chapters, each chapter named with its study and one click
  away at the move.
  - Open it from a game card's or a storm card's Analyse, or paste a FEN: does it answer "what do
    I play here?" with the real repertoire, by other move orders too?
  - Where the repertoire has nothing: "Your repertoire plays nothing here."
- In a study the tab is still the study's own (§5.162).
- **Checked**: Playwright (desktop and emulated phone) on the test repertoire, and headless
  screenshots with three made-up studies; nothing live yet.

### The Study tab in the explorer (§5.162, 2026-11-10)
- On a study made of many chapters (a Chessable course imported as a reference study is the case
  it is for): the explorer's **Study** tab, beside Lichess and Masters. At each position, the moves
  the study plays there from all its chapters, by any move order, most lines first, with the
  explorer's Eval, Games and Score, then Lines and Chapters.
- Step through a line: do the counts match what you know of the course? A move in one chapter
  shows the chapter's name (one click opens it at the move); in several, "n chapters" opens the
  list. Is that the right amount of clicking on the phone?
- Your own repertoire study: does a move's line count help decide what to study or prune?
- The tab stays chosen on the device; Lichess or Masters brings the explorer's own rows back.
- **Checked**: unit tests and Playwright (desktop and emulated phone), a screenshot of each in
  headless Chromium; not on a device, not on a real course.

### Lc0 vs Maia from a move (§5.144, 2026-10-31)
- On the desktop, logged in to Lichess, right-click a move in a chapter → "Lc0 vs Maia
  continuation". Start (the first time, the download of Lc0's network and Maia). At 800 nodes a
  Lc0 move takes up to about a minute and a half (often less: "decided early"). Are the people's
  moves the ones you'd expect, and Lc0's the ones you'd want to learn? Is 800 worth the wait over
  400?
- A position deep in a line, where the database has few games: the moves marked as blended or
  Maia's. Is 100 games the right point to start blending Maia in?
- Add to the chapter: the line goes in after the move, and syncs.
- On the phone: the same, and how long a Lc0 move takes there (search there may be a few times
  slower; Stop keeps the moves decided so far).
- The analysis board: the same item on its moves.
- **Checked**: the search by unit tests (a fake network; the real one finding a move its policy
  misses, scored by Stockfish), the whole dialog by Playwright with the real Lc0 and Maia and a
  fake explorer (desktop and emulated phone), screenshots in headless Chromium. Not on your
  devices, not against Lc0 itself, and not against the real Lichess database.

### Lc0 on the study page (§5.143, 2026-10-31)
- On the desktop, open a chapter, switch **Lc0** on in the engine bar: a dialog asks for the
  one-time download (35.9 MB, or 21.7 MB if Maia is already downloaded). Then switch Stockfish on
  at a position where you hesitate between moves: beside each line, Lc0's share of its first move;
  where two or more lines are within 0.30, Lc0's pick is the one highlighted. Is the pick useful?
  Is 0.30 the right width for "close"?
- The row under the lines: Lc0's eval from White's side (as Stockfish's), its win / draw / loss
  for the side at the bottom of the board (a Black chapter: Black's), and its three likeliest moves.
  Step through a line with the arrows: it should follow within a fraction of a second.
- On the phone: the same, and how fast it answers there (about 80 ms a position under Node on the
  container's CPU; a phone may take a few times that).
- Grading: once you have used the pick a while, say whether Lc0 should weigh in on any move grade.
- **Checked**: the conversion and the encoding by unit tests under Node (Lc0's move table, mates
  found, mirrored colours, 78 positions against Stockfish); the page by Playwright with the real
  network and a scripted Stockfish (desktop and emulated phone). Not against Lc0 itself (it can't
  run in the container), and not on your devices.

### Several chapters at once (§5.140, 2026-10-31)
- Import (or add "From PGN") a file of several games into a study, so it makes a chapter per game.
  Open ☰ → "Manage chapters…" (also "Chapters…" in Study settings, "Several chapters…" in Chapter
  settings). On the desktop, click one box and shift-click another: every chapter between is
  ticked. "Merge into one": the first ticked chapter keeps its name and gets every line of the
  others, its main line still first; the others are gone. Train the study after: the merged lines'
  moves should keep their progress (cards are per position).
- Tick chapters for the wrong side and use "For White"/"For Black"; then delete a few at once
  (asked first). Sync, and check the phone shows the same chapters.
- **Checked**: unit tests and Playwright with the fake data repo (desktop and emulated phone); not
  on a device.

### ChessDB's evals: asked again until they settle, and the shallow ones marked (§5.138, §5.139, 2026-10-30)
- Open a position ChessDB hardly knows (deep in a sideline: one or two moves in the Eval column).
  Within a second the evals may change (the position after the best move was asked), and again
  about 15 s and 45 s in if you stay; a move may be added. Then play ChessDB's best move: the next
  position's best eval should be within about 0.1 of the one the move had. Step back: the earlier
  position shows its latest evals at once.
- In such a position (like the Scandi Gambit's 15.bxc3) its evals should turn light and italic
  within a second, and hovering one (desktop) should say "Shallow: ChessDB's best line here is
  only N plies deep…". Compare with a deep Stockfish search there: is a shallow eval where the two
  disagree?
- Open a main-line position: its evals stay bold; hovering the best says how deep ChessDB's line
  is. A sideline move in it that ChessDB hasn't looked at the replies to is italic alone.
- The threshold is 10 plies of ChessDB's best line (PLAN.md §5.139): say if it marks evals you'd
  trust, or leaves unmarked ones that turned out wrong.
- **Checked**: ChessDB's revisions, notes and `querypv` read live from the container, the worker's
  service run under Node against live ChessDB and the table built from live answers; the asks by
  unit tests with a fake ChessDB that revises; the rest by unit tests and Playwright with a fake
  ChessDB (desktop and emulated phone). Not in a browser against live ChessDB, and not on the
  owner's device.

### Flip board on the analysis board (§5.134, 2026-10-28)
- On the analysis board, ☰ → Flip board (first in the menu) should turn the board, the eval bar
  and the material with it; `F` on a keyboard does the same. Practise afterwards plays the side
  now at the bottom. Undo takes back moves without turning the board back.
- **Checked**: Playwright (desktop and emulated phone); not on a device.

### A dropdown lets go of the keys once an option is picked (2026-10-21)
- On your desktop browser and phone, pick a sort, a chapter and a setting in a dialog; the arrow
  keys should then move through the study (or do nothing in a dialog), never step the menu.
  Stepping a closed menu with the arrow keys itself still works and keeps its focus.
- **Checked**: an e2e test in headless Chromium (the explorer's Sort menu: after a pick it is not
  focused, → moves in the chapter and Home goes to the start, the pick unchanged). Not with the
  native pickers of a real device.

### The material by every board (§5.129, 2026-10-21)
- As on Lichess: above the board the top side's extra pieces, below it the bottom side's, in their
  own colour, and "+n" after the side that is up. Is it easy to read at a glance on your phone, and
  are black pieces clear enough on your theme? The boards fitted to the window's height are 44px
  smaller to make room: say if that's too much.
- **Checked**: the tests and screenshots in headless Chromium (desktop and an emulated phone, the
  Forest and Paper themes).

### Scores at equal ratings (§5.126, 2026-10-19)
- Explorer: click the Score header once: "Equal Elo", dashed bars. Hover one (the phone has no
  hover: say if you want its details on a tap, as the Practical cells have): its score, the games',
  both averages and the gap. Do the reorderings on lines you know make sense (e.g. 1.e4 Nf6 losing
  its lead, 1.e4 c5 2.d3 gaining)? Stepping through a line in this view asks Lichess for up to
  about ten more positions each time the first time: is the wait for the bars acceptable, and does
  the Practical column feel slower beside it?
- Click again: Prepared, now at equal ratings (Explorer settings → Practical column → "Prepared
  results at equal ratings"). The bar's title has an "At equal ratings" line. Untick it to compare
  with q_extension's prepared bars, which it should then match again.
- The Games page's "± Elo" column is under 6, Games.
- **Transpositions (2026-11-23).** Lichess tab at your usual filter, Equal Elo: open 1. Nc3 d5
  2. d4 c5 3. Bf4 Nc6 by stepping through the moves. 4.e3 should now read about 56% (it read 68%)
  and 4.e4 about 58%; hover 4.e3: its details should say "The opponents’ rating is estimated: only
  36% of the games after this move came through it … Taken as 3…Nc6’s players’ rating here (1858),
  plus 81% …", and 4.Nb5's "the replies after this move". Prepared (at equal ratings): 4.e3's line
  should say the same, and its score drop from 73% towards its games'. Open the position directly
  in a new tab (not stepping through it): the bars should still come, after one more request. Does
  any line you know show a bar you don't believe? Say which.
  **Checked**: the numbers live against Lichess from a cloud container (the slope on 40 positions
  in three filters), unit tests and Playwright (desktop and emulated phone, a fake explorer);
  **not** in the app on a device.
- **Lichess's curve and which differences are real (2026-11-23).** Equal Elo now takes out about
  two thirds of what it did (Lichess's results follow a rating gap at 0.5–0.85 of Elo's slope):
  4.e3 above reads about 56% still, 1.e4 Nf6 at 1800–2000 about 50% (it read 49%). Each bar in
  all three views has a short amber line along its bottom edge: the score's 95% range. Green
  outlines: the best score here and those that can't be told from it (Prepared: rows at the same
  depth; rows of under about 100 games aren't ranked). Hover a bar: "Its margin: ±N points" and
  "Green: …" or "Below the best here … by more than chance". Is the amber line readable on the
  phone, and in the Paper theme? Do the green rows match what you'd call a real lead? A line you
  know well where two moves turn green together, or one you'd call equal that doesn't: say which.
  **Checked**: the curve on 1.2 million games of Lichess's October 2026 dump (`scripts/elo-curve.ts`,
  in a cloud container); unit tests and Playwright (desktop and emulated phone, a fake explorer),
  screenshots in the Forest theme; **not** on a device.

### Copy branch as PGN (§5.111)
- In a study, right-click (long-press on the phone) a move with moves after it → Copy branch as
  PGN: "Branch copied" under the board. Paste it into Lichess's import (or a Qchess chapter): the
  moves to it, and every variation after it with their comments and arrows, should be there.

### Branches to clickable lines (§5.109)
- In a study, right-click (long-press on the phone) a move with two or more moves after it →
  Branches to clickable lines: the moves after it should go, and its comment should hold one blue
  line per branch end, each clickable and stepped with ← →. Undo should bring the branches back.

### Export PGN for a chapter (§5.108)
- In a study, ☰ → Export PGN: a file `<study> - <chapter>.pgn` should download, on the desktop and
  on the phone (on an iPhone Safari may show it first; Share → Save to Files keeps it). Import it
  into Lichess or Qchess: the moves, comments and arrows should all be there.

### Clickable lines: words, null moves, ↓ (§5.96)
- Write a comment like `( 12.Ng5 Ndf6 taking the e6-pawn under control 13.Nxe6 Bxe6)` and one like
  `(7.-- Bg7, 8.-- O-O, and 9.-- a5)`: the words in plain comment style, the moves clickable, and
  each → in the second showing one of Black's moves, the passes stepped over.
- On a move with such a comment, ↓ enters the line; ← → along it, ↓ ↑ between the comment's lines,
  ↑ on the first goes back. Is ↓ going to the line before the next variation right for you?

### The study page, option B (§5.94, §5.95), and the desktop layout (§5.92)
- The installed desktop app, a study at your usual board size: the engine and the explorer on the
  left, the notation on the right as running text. Is the notation easier to read, with comments
  and variations breaking the line? Does the explorer have enough rows and columns there?
- The head: the select picks the chapter, "2 / 5" and "+" beside it. After picking one, ← → step
  through its moves at once (§5.95).
- At your board size, the comment panel under the board (§5.95): the move's comment readable
  there, its lines clickable, ✎ to edit; gone when the board is dragged as tall as the window.
- The engine's lines on one row each, and ⏭ in the move bar (§5.95).
- Study ↔ Train, on a chapter and in a running session: the board shouldn't move at all, only the
  sides (on a narrower window it may shift a little). Is the board's place in the middle right,
  and is the line list (now as wide as the right panel) good at that width? (§5.92)
- The study on the desktop with the engine on: the wider eval bar left of the board, its number
  at the leading side's end (try a position where Black is better, and a turned board). (§5.92)
- The explorer: short counts (872M, 1.39B), Move narrower, columns hidden and shown again from
  ⚙ → Columns shown. With Maia on, does everything fit without the sideways scrollbar? (§5.92)

### The study on the phone, and its ☰ menu (§5.87, §5.88)
- Phone: no page with a board scrolls sideways any more, and the coordinates sit inside the
  edge squares. Are they readable on your board colours?
- Phone, a study: the head shows the chapter's full name; New chapter, Chapter settings and
  Study settings are in ☰. Desktop: the head reads Study › Chapter.
- Desktop and phone, in a study: the bar under the notation is ☰ ⏮ ◀ ▶ ⏭ (and ✎ ⋯ on the phone).
  ☰ opens Explorer, Undo, Redo and Copy FEN; is anything you reach for often now a tap too far?

### The board's size (§5.79)
- Desktop, then phone: drag the grip at the board's bottom-right corner on a study; the training
  and practice boards are the same size, and stay so after a reload. A double click on the grip
  gives back "as large as fits". On the phone: is the grip easy to catch, and does it get in the
  way of anything under the board?

### Copy FEN, the explorer without games, Maia's columns, Analyse's side, ← (§5.77)
- The study: the FEN row under the board and its Copy FEN (paste it into Lichess); the analysis
  board's Copy FEN; Copy FEN in a move's menu. On the phone, is the row under the board worth its
  room?
- The explorer deep in a line where Lichess has no games: ChessDB's moves (and Maia's, with Maia
  on) as rows, under "No games here: …".
- Maia on in a study, then a few minutes on one position (or away from the study page): are its
  columns still there, and do they fill in again on the next move without switching Maia off and on?
- Analyse from here in a Black chapter at a move where White is to move: the board stays Black's;
  the same from a game, a game card and a practice game's review.
- ←, everywhere: back where the page was opened from (a study's other chapters skipped; training's
  lines skipped), and nothing lost on the way back: the storm's review or held card after Analyse →
  Practise → ← ←, a practice game's review after Analyse → ←, the game cards after Analyse → ←. Does
  the filled ← stand out enough on the phone?

### The move menu on the desktop, and Add alternative (§5.69)
- Desktop: the ✎ and ⋯ buttons are gone from the move buttons (right-click a move for its menu;
  right-drag on the board to draw). The phone still has both.
- "Add alternative…" in the menu of an own move in a repertoire chapter (§5.91; was a card panel):
  the board shows the position before the move, the move you play is saved as an alternative (and
  listed in that menu as "Remove alternative …"). On the phone, is tapping a piece and its square
  on that board as natural as in training?
- **Checked**: tests on a desktop and an emulated phone only.

### The branch picker, the move menu's views, the explorer's waits and columns (§5.67)
- The branch picker in the chapter view (Qchess's): → or ▶ on a move where the line branches opens
  the list of moves under it; ↑ ↓ choose, → ▶ or Enter go on, a tap on a move goes along it, ← or
  Escape close it. On the phone, does the list sit where you'd look (under the move, or above it
  when there's no room)?
- "Read from here" and "Play from here" (now "Quiz from here") are only in the move menu now
  (right-click, long-press, or ⋯): the panel has their room back.
- The explorer stuck on "Asking…": fixed where it was found (the panel's request shared with the
  Practical search of the move before, and dropped with it when the board moved on), and a request
  Lichess or ChessDB leaves unanswered for 30 s now ends with "didn't answer in 30 seconds" and
  Retry. If "Asking…" ever stays again, note the position and whether Prac was computing.
- Explorer: Eval right after the move (Move 56 px and Eval 48 px on the desktop, 52 and 46 on the
  phone); "⇅ Sort" no longer cut to "Sort l" with Maia on. (This replaces §5.38's "Eval column
  further right".)

### The coverage report (§5.26, Phase 2)
- A coverage report (desktop) of a real course (a reference study imported from the owner's
  Chessable export) against the real repertoire, from the course's ⚙ → Coverage…: the counts
  (present, missing, alternatives), whether the ranking's order matches the owner's sense of what
  is met most, the number of positions asked and the time, and one line added to a chapter and
  seen there (and on the phone after a sync).

### The explorer panel, its cache, the Practical column and the local explorer (§5.22–§5.25, §5.34, §5.38, Phase 2)
- §5.23: the explorer panel with the owner's Lichess login, on desktop and phone: on 1. e4 c5
  2. Nf3 the Lichess tab beside Qchess's Lichess tab with the same filter (moves, shares, counts,
  bars) and the Eval column beside Qchess's; Masters; a row tapped playing its move;
  the ⛁ button turning the panel off and on (and remembered); the settings' filter; the phone's
  layout (the panel after the notation, rows readable and tappable). If the login was made before
  this build, the explorer uses the same token: no new login is needed.
- §5.23, the owner's notes of 2026-10-06: the panel keeping one height while stepping through
  moves (desktop and phone); dragging its top edge's handle (mouse, and a finger on the phone),
  the height kept after a reload, a double-click back to the default; Eval, Prac and Games
  sorting on a click on their titles; no ChessDB tab.
- §5.38: the explorer's bars lined up on real counts (up to 1,531,092,892); the Practical
  column's "+" on a row's hover (faint on the phone).
- §5.22: a reload answering from the cache (the panel fills at once on a position seen before).
- §5.24: the Practical column on the desktop beside q_extension's column (same positions, filter
  and token; the values within a point at the same depth, the prepared bars likewise); the
  request counts after ten minutes of use (Explorer settings shows this tab's); on
  the phone, a search's time and the battery over a session; a long-press on a cell leaving a
  move out.
- §5.34: the Practical column with Maia on (desktop): beside q_extension's column with its Maia on,
  at the same filter (values within a point at the same depth; q_extension's Maia rating is the
  filter's too), a thin position turning purple, the Prac title switching to Maia's values; on the
  phone, a search's time with Maia.
- §5.25: the local explorer on the desktop, once `explorerdb serve` has the change at the end of
  this file: the address in Explorer settings, Test (Chrome asks once for the local network: allow
  it) showing the index, then the Lichess tab named Local answering with no login, and the
  Practical column computing faster (no Lichess budget).

### The engine panel, Maia, the analysis board (§5.30–§5.35, Phase 3)
- §5.30, §5.31: the engine panel (desktop and phone): the switch on at 1. e4 c5 2. Nf3 and two
  other positions beside Qchess's SF18 (the same best move, evals within about 0.2 at depth
  20); the lines, the eval bar and the arrows readable; a line's move previewed, Add putting it
  in the chapter, and the line on the other device after a sync; the threat (W on the desktop);
  "+" going deeper; the depth reached in 8 s on the phone, and its heat over ten minutes; the
  engine stopping when the app is hidden, and in a second tab stopping the first.
- §5.32, §5.33: Maia (desktop, then the phone on Wi-Fi): the switch, the dialog and its download,
  then Ml and Ms in the explorer beside Qchess's Maia3 at the same rating on three positions
  (the same top four, likelihoods and scores within a point; Qchess's rating defaults to 2600,
  Repworks' to the filter's); Maia's own rows where the games are few; a position's time on the
  phone, and whether Android reloads the page after ten minutes with Maia on (memory); Maia
  still there offline after a reload.
- §5.35: the analysis board (desktop and phone): a FEN pasted and analysed; "Analyse from here"
  on a chapter's move, a line played and added back (on the other device after a sync); the
  board as left after closing the app.
- Stockfish 19 and threads are under 12, Settings and sync.

### Transpositions and clickable lines on the real repertoire (§5.10–§5.12, Phase 1)
- §5.10: the Read and Interactive views on the phone and the desktop, from the chapter view and
  the move menu: reading a long line with comments (the text size, ← →), playing a line by tap
  and drag, and the walk following a variation's move.
- §5.11: the transposition badges on the real repertoire (how many moves carry `⇄` or `+k`,
  whether the marks crowd the notation on the phone, the time the chapter view takes to open a
  big chapter); copy continuation pasted where the owner uses it.
- §5.12: clickable lines in the owner's real comments (Qchess's and Chessable's notation): which
  groups become lines and which stay remarks, where each line starts, line jumping with → at a
  line's end; previews on the phone (tap a move, ◀ ▶ Back, tap the board) and during training.
- §5.16: the move's wider hitbox, the badge pills and the bold blue lines in the notation.

## 3. Training

### The missed ones once more, and mistakes right twice in a row (PLAN.md §5.341, 2027-01-01)

- Retry the day's mistakes and miss one or two: the end offers "Retry the 2 missed moves", and again while you miss some. Is it in reach on the phone, where it is
  below the board?
- On the mistakes page each mistake says "right once" or "✓ right twice in a row"; switch on "Leave out those right twice in a row" and Retry and Drill ask the
  rest. The switch is kept per device, the counts come along with a sync.
- Two retries right after one another count as twice in a row. Is that right, or should some time pass between them?

**Checked:** the unit tests, and `mistakesAgain.spec.ts` on a desktop and an emulated phone.

### Why a wrong move is wrong (PLAN.md §5.322, 2026-12-23)

- Play a wrong move in a review: under the board it should say how much weaker it is and why, and the opponent's answer is played on the board
  and taken back by itself (a tap takes it back at once). Is the pace right, and is there time to read?
- Play our move after it: one line says what it is for, until your next move. Useful, or too much?
- A move nobody wrote about says "Stockfish is looking…" for about three seconds on your phone, then how much weaker it is. Does it slow
  the training down?
- On a phone three lines are kept free under the board all the time, so the buttons stay where they are. Fine?
- Miss a move that is right in a position you know: after our move, both positions are asked one after the other. Helpful, or does it break
  up the line too much? Skip (Escape on a computer) goes on at once.
- On a checklist line whose lines are all learned: "Look-alikes", about ten positions at a time. Are they the ones you mix up?
- When the position you missed is asked again after its look-alike, one sentence now says why that move was right in the other one (§5.338, 2026-12-27;
  written for 35 pairs). Does it help you tell the two apart, or is it too much to read there?
- Castle where castling is wrong: it is now flashed and explained like any other wrong move (§5.339).

**Checked:** the unit tests, `why.spec.ts` and `twins.spec.ts` on a desktop and an emulated phone, and a copy of your study in headless Chromium.

### A wrong move refuted in a comment (PLAN.md §5.295, 2026-12-17)

- In a review, play the move a comment at that position refutes (a line from it marked `?!`, `?` or `??`, e.g. your
  "(15. Qg3?! f6 16. exf6 Qxg3)"): the move should stay on the board and the line play on to its end ("Refuted in the
  comment: …" under the board), then wait. Is the pace right (it is your "look" pause between moves)?
- ← → (◀ ▶ on the phone) step it; Escape, Back, ← past the first move or a tap on the board go back to the move asked,
  and the move still counts as wrong. Does that read well, or should it go back by itself at the line's end?
- Does it find your real refutations? It reads the comments of the opponent's move before and of the move asked. One
  written elsewhere (an earlier move's comment, another chapter) is not found: tell me where yours are.

### Alternative lines: two moves of yours at a node are one choice (PLAN.md §5.283, 2026-12-12)

- The study page: a variation that starts with a second move of yours (e.g. 5. O-O (5. d3 …)) is folded to its first
  move, "alternative · N moves" and ▸. Does ▸ open it, and does stepping into it (→, a click on its move, a link) open it?
  Is folding every second move of yours right in your real studies, or do some of them read better open?
- The explorer at such a position: the alternative's row is lighter than the main move's, with "alt"; the Study tab marks it
  too. Clear enough?
- Training: the day's queue walks one branch of a choice. At the choice you are asked even when auto-play would play the
  move; play the other branch (one you have learned): "…: your other branch, followed", and the walk goes along it, its due
  moves asked. The next day the branch you played counts: the other's due moves wait until you choose it. Is that how you
  want a choice reviewed?
- A choice between moves where one branch was never learned: since 2026-12-13 it never comes in as a new line; play it
  at the choice in a review and it is taught there and then. Only a choice's main move (or, once you've chosen one, that
  branch) is learned as a new line.
- A checklist line over a chapter with alternatives: Learn and Review all skip the alternatives you haven't chosen; the
  progress counts them out ("N alternative lines not chosen yet, left out"). The line list shows them as "Alternative",
  with "N alt" beside the chapter, and the chapter's "Learn n/m" leaves them out. Right?
- Again since 2026-12-19 (PLAN.md §5.300, your report that a checklist line's session still made you play different
  moves at one position): Review all on a checklist line with an alternative you have learned walks only the main
  line, with the choice offered there; no walk of its own along the alternative, its moves never asked as a line. Right?
- "Train this line" started above a choice (your 9. Qa4+ Nfd7!? / 9... Nbd7 case, 2026-12-13): at the choice you are
  asked; play either branch and the walk follows it ("…: your other branch, followed", or taught when never learned),
  never "find it".
- Review all on your 1. Nc3 checklist line (2026-12-14 fix): at 7. g4 c6 of "Jobava simplified" (8. Nf3 / 8. g5), play
  the branch the walk did not plan. It should say "…: your other branch, followed" and go on along it, never "Also in
  your repertoire… find it". The same at any choice below a transposition the walk came through (a route pool, "route n
  of m" by the moves).
- Two different moves of yours in the same position in two *chapters* (not branches of one) are not a choice: both are
  accepted and the other then asked, as before. Say if any of yours should be one.
- **Checked**: unit tests and Playwright (desktop and emulated phone) on the fixture study; **not** on a device or the real
  studies.

Training and Learn on the Chessnut Move: see 14 (PLAN.md §5.192).

### A ply limit (§5.194, 2026-11-16)
- Set **Ply limit** in the training settings (say 8; the dialog names the move: "after Black's 4th
  move"). The training screen shows a "Ply limit 8" chip. Train today's queue: each line should
  stop after its 8th ply with "Ply limit: n more moves in this line", **Continue** and **Next
  line**. Continue plays on to the line's end; Next line goes to the next.
- Lines whose due moves are all past the limit should be skipped with "A line starts" at its first
  new or due move. With "from the start" and auto-play off, they should be played up to the limit.
  Is that how you want it?
- The counters should say "(n past the limit)" for the due moves left unasked; they stay due.
- The chip's ✕ takes the limit off from the next line. Learn and a picked line stop there too.
- **Checked**: unit tests and Playwright (desktop and emulated phone, a picked line); not on a
  device, and not the queue in a browser test.

### The wrong move shown (§5.158, 2026-11-10)
- **A wrong move in training**: its square goes red with a ✕ (the square it came from faintly)
  for about a second after it is taken back. Is it long enough, or too much?
- "?" on the desktop lists the screen's keys: see 13, The spike and installation. Sounds: see 12,
  Settings and sync.
- **Checked**: unit tests and Playwright (desktop and emulated phone); nothing live yet.

### On a phone, Next right under the board (§5.133, 2026-10-27)
- Portrait, training the queue or a line: at a line's end "Next line" (or "Finish") should sit
  beside "Line done · Next: …" under the board, reachable without a scroll, and Hint greyed out
  where it was. A line trained from the line list: "Next line" in the same place.
- Idea cards' buttons under the board are under 9, Ideas.
- **Checked**: Playwright on an emulated Pixel 7 (and the desktop unchanged); not on a device.

### The pace of auto-played moves (2026-10-22)
- Training settings ⚙ → "Pace of moves played for you": pick Fastest (250 ms) and run a session
  with auto-play on; moves should come quickly but still be followable. Try Custom at 100 ms.
- Custom with “Pause between lines” (say 3000): the next line should come after that long.
  Empty: two moves' time (four when a picked line goes on to the next by itself).
- The pause to look: after a wrong move, between a shown sequence's moves and before a comment
  line's first move. Empty: two moves' time.
- Changing the pace in ⋯ mid-session, or Save in the settings mid-session, applies from the next
  move. The Ideas player steps at twice the move time.
- **Checked**: unit tests only so far (the trainer's waits, the stored settings); not live.

### Difficult lines (§5.124, 2026-10-18)
- On the training card, "Difficult lines (n)" when any move has two lapses or FSRS difficulty 7 or
  more. Are the lines it walks the ones you find hard? Is the count sensible on your real history
  (too many, too few)? A move not due answered there must leave its "Due …" in the line list
  unchanged; a due one is graded as in the queue.

### A misclick taken back (§5.123, 2026-10-18)
- Train fast and slip: after a wrong move, "Misclick" (beside the note under the board on the
  phone; "Misclick: take … back" in the panel, or Backspace, on a desktop) should take it back,
  and the right move next should count as right first time. Is the button where your thumb is
  when it happens? Does a misclick followed straight away by the right move (too fast to press
  it) happen often enough that you'd want to take back an answer already recorded?

### A line in the queue starting where it branches from the last (§5.121)
- Training settings → In the day's queue → A line starts: "Where it branches from the last line".
  Then train a day with several due lines in one chapter: the chapter's first line starts at move 1;
  each next one starts after the last move it shares with the line before (the board doesn't jump
  back to move 1), and the moves from there are played or asked as Auto-play says. A line of
  another chapter starts at move 1.
- With Repetitions on and a new move on such a line, the second pass starts at the same place.
- Say whether starting right after the shared move (no replay of the move before it) reads well,
  or whether you'd rather see one move earlier.

### The buttons stay put on the phone (§5.7, 2026-10-17)
- On the phone, train a line and miss a move: through "Not in your repertoire", the line's end
  ("Your mistake again: each right 2 times in a row", "mistakes left 1") and the retry, Hint and
  the buttons beside it should not move. The space under the board is a little taller now (two
  lines kept for the feedback); say if it costs too much.

### Auto-play set apart for the queue and for Learn and a line picked (§5.113, with §5.106, §5.107 and §5.78)
- Training settings: Auto-play and "A line starts" twice, under "In the day's queue" and "When
  learning, or a line picked". Your stored settings carry over: the old one auto-play setting in
  both (so set the learn/pick one to Off), "From the start, played" as From the start, and
  "asked" as From the start with that context's auto-play Off.
- Queue on "Moves answered right this session", From the start: a move not answered yet in the
  session is asked, before the first due move too; answered right, it is played the next time.
- Learn and a line picked with auto-play Off: every move asked, on every pass, nothing played for
  you but moves set to "Always play this for me" (§5.78).
- §5.107: with Auto-play "Moves answered right this session", miss a move, then answer it right
  (in the retries at the line's end, or on a later line): the next line through it should play it
  for you.
- §5.106: in the day's queue a review line now goes on past its last due move to its end (or
  stops after your last move before a move you've never been taught). Every move you're asked for
  the first time in the session counts: a miss shows up in the session's numbers and the move
  comes back soon. Does a session feel too long now? If so, say so: the cut at the last due move
  can come back as a setting (§5.106, "Kept for later").
- §5.106: with "At its first new or due move" and auto-play on, the moves after the last due one
  are played for you at the pace: worth keeping, or would you rather the line stopped there?

### Analyse on every board (§5.112)
- Training (the queue, desktop then phone): with a move asked, press Analyse: the board should show
  the line to here, from your side. "← Back to training": the move shown with its arrow (it counts
  as hinted); play it and go on. Again at a line's end, coming back by the phone's Back gesture.
- A game (Games → a game, stepped to a move), the game cards, a practice game in play, and the
  Read view: Analyse, then back: each should be where it was left.
- The storm's Analyse is under 5, The storm.

### Pin while retrying, learning's mistakes, no arrow in auto-play (§5.110)
- Mistakes → Retry (or Drill) with a mistake not pinned: "Pin this mistake" should show from the
  line's start; pressed, it goes, and the mistake should be under Pinned.
- Learn a line with New moves "Try first" (or a sequence): play a wrong move or press Hint on a
  new move; at the line's end it should be asked again ("Mistakes retried"), before any repetition.
- Auto-play through moves learned today: no green arrow should flash before them.

### Lines from the comments quizzed in review (§5.98, §5.99)
- In the day's queue (or a line picked that teaches nothing), on a line whose comments hold lines
  starting with the opponent's move: the "Comment lines" chip appears in the counters' row when the
  board reaches where one starts. Hover it (tap on the phone): each line's start on a small board,
  its first move as an arrow; one marked `!` or `!!` in gold. Is the chip noticeable enough, and
  quiet enough?
- At the line's end the lines are played on the board: the opponent's moves played, yours asked. A
  line where one of your moves is marked `?`, `?!` or `??` never comes. Nothing is graded.
- Try the setting in the training settings (all / important / pick / off), and "At the end" on the chip.
- §5.99: at the line's end nothing starts by itself: "Next line" or "Quiz lines (n)". Open the chip
  mid-line and press "Quiz now" on a line: it is played from where it starts, then the move you were
  asked is asked again. Is "Quiz now" easy to reach on the phone (tap the chip)?
  On the desktop a click on the chip itself quizzes the line met last (its tooltip names it).
- On your real courses: do the lines quizzed stop where they should (a second branch written in the
  same parentheses, words, passes)? Any line you'd expect that never comes, or one that shouldn't?

### The training screen's comments and line list (§5.93)
- Train a line with comments: they shouldn't flash as the moves go by, only show after a wrong
  move, at a taught or shown move, and at the line's end. At the end, click a move in a comment's
  line and step with ← → (desktop); Escape goes back.
- Starting a session (desktop too) folds the line list; "Show lines" opens it.

### "Train" from the study selects the line shown (§5.83)
- Desktop and phone, in a repertoire study: browse to a move in a side variation and press Train.
  The training screen should name that line (highlighted in the list on desktop), show the board
  at that move, and start nothing until "Train this line". At a fork, the topmost line.
- Train a line, press Study, browse to another variation, press Train: that variation selected,
  not the old session resumed. Pressing Train without leaving the line resumes the session.

### The study's arrows at a line's end, and Read in a session (§5.78)
- At a line's end (Learn holding at "Next line", or a picked line's end): the study's arrows of the
  last move are on the board (the Benoni line's b5, h6, a5).
- "Read" during a session and at its end: the whole line, ← → and the move list, the comments;
  "Back to training" (or Escape) goes on where it was, a move due to be played coming only then.
  On the phone, is the Read button's place in the actions right?

### Repetitions, and mistakes asked again (§5.77)
- Phone, then desktop: learn a new line (the queue, Learn or a line picked): it is walked a second
  time ("The line again: 2 of 2", the moves taught asked with no arrow) before the next line. A
  mistake in a review comes back at the line's end, from the opponent's move, until right twice in
  a row ("Your mistake again: 1 of 2 right in a row"). Is the pace of the retries right, and is two
  a good number for both? (Training settings → This device: Repetitions, Mistakes retried.)
- Mistakes → Drill (or Retry, or the pins): a move missed again comes back after the others,
  until all are right.

### Prioritize a study, and paused lines (§5.70)
- Desktop, with the Lichess login: on the training screen of a real study, the line list's
  Prioritize…, then Rank. Is the order sensible? Compare it with `prioritize_repertoire.py` for the
  same study and filters (the order differs on purpose where moves are natural: untick "Natural
  moves count less" to rank by likelihood alone). How long did a first run take, and a second (from
  the cache)?
- Apply with the number you want; then on the phone after a sync: the ⏸ lines, the home card's
  "· N paused", and today's new moves only from active lines.
- A paused line picked from the list: practised, nothing recorded; Unpause from there.
- "Add the next 10" once the active lines are learned; and a line's ⋯ (right-click on the desktop)
  with Pause and Must learn.
- Prioritized review (§5.251): after Apply (or "Apply: save the review order"), the data repo has
  `priority/<sid>.json` after a sync. Reviews stay by recall until Training settings → Review order →
  By priority. Then, on a day with reviews due in several chapters, does the queue open on the chapter
  of the best-ranked due line, and go through its lines best first? On the phone (the setting is per
  device, so set it there too) after a sync, the same order.
  Does the order feel right, or should the board jump less (or more)?

### Alternative moves (§5.18)
- Desktop and phone: a wrong move saved as an alternative from the training screen, taken back
  for free when played again on another line or another day (and on the other device after a
  sync), listed in the move's menu in the study and removed there (§5.91).

### The second and third testing notes (§5.17, §5.38)
- §5.17 (desktop and phone): whether the quieter feedback line is enough; "Let me try first" for
  new moves; "Go on to the next line" on a picked line and in Learn; the four auto-play modes
  against what lichessable does; time travel's banner (now in Debug, §5.159), +4 hours bringing
  the day's taught moves due, and "Back to now". Difficult moves are two lapses or FSRS
  difficulty 7: say if the `difficult` mode asks too much or too little. (§5.17's defaults
  themselves were replaced by §5.78 and §5.113, above.)
- §5.38 (desktop; the phone for the dialogs): the training settings and the other dialogs wider
  on the desktop, and closed by a click outside them; "Show a sequence" for new moves on a real
  learning session: whether the sequence's length should count new moves (as built) or all moves,
  whether twice the pace is right for watching, and whether Chessable shows the whole variation
  instead.

### A real day's training (§5.1, §5.5, §5.7, §5.8, §5.15, §5.16, Phase 1)
- §5.16: the line list on desktop and phone (a chapter opened, a line picked, due or not: its due
  moves graded, its new moves taught, the rest asked with nothing recorded; "Learn" on a
  chapter; "Next line"); the daily limit changed from ⚙ and the same on the other device after a
  sync; the "Nothing to train" screen; "Study" from it and from a line. (The line list itself,
  a chapter opened and a line picked, was reported working on 2026-10-07.)
- §5.1: the index build time on the phone, with the real repertoire. (The faster start, §5.156's
  idea 10, was declined on 2026-11-10; this number is still worth a look in Debug.)
- §5.5: the queue simulation on the real repertoire, to choose the default daily limit (needs
  the data repo, by `REPWORKS_FIXTURES`).
- §5.7: a real day's training session with the real repertoire (phone, then desktop): moving by
  tap and by drag at the pace, the feedback line, the screen staying on (wake lock), the time a
  session takes; the home screen's counts the same on both devices after a sync. The index
  build time is in the Debug panel (§5.1's target: under 300 ms on the phone).
- §5.8: a session's mistakes retried and drilled on the phone; a pin made on the phone appears
  on the desktop after a sync, and comes due 30 minutes after it was made.
- §5.15: train ↔ study during a real session (desktop and phone): "Study" from the training
  screen opens the line at the board's move, an edit there, and "Train" takes the session up
  again with the edit in it and nothing asked twice. Whether the chapter ⚙ by the phone's chapter
  menu is easy to find.

## 4. Show and grade

### Boards seen from a distance: piece set, size, outline (§5.196, §5.197, 2026-11-16)
- Settings → "The boards, for seeing from a distance": try the piece sets (Staunty, California,
  Maestro, Tatiana and Gioco are the nearest to chess.com's look), the piece size and the outline;
  the small board shows each change. Then show and grade on the tablet from about 2 m: which set,
  size and outline read best? Are the slider steps (size by 5%, outline by 0.5) fine enough?
- Drag a piece and play a few moves: each piece sits centred on its square, the last move's and
  the check's highlights still show, the arrows read on the slate squares, and a big size with a
  big outline doesn't make neighbouring pieces run together.
- Other boards (training, the storm, practice, analysis) look the same; offline, the chosen set
  still shows. Back to Cburnett, 100%, no outline and the box unticked: as it always was. The
  phone you don't change stays as it is.
- **Checked**: Playwright (desktop, emulated phone) and headless screenshots; **not** on a device.

### Show and grade retries its mistakes (§5.127, 2026-10-19)
- Show and grade from the training card: miss a move with 4 (or the ring). At the line's end the
  board goes back to the move before it, the note reads "Not a new line: your mistake again" in
  the warning colour, then "Your mistake again: show it"; 2 shows it, 2 again (known) ends it. Is
  it clear enough that this is the mistake and not a new line? Learn in show and grade should not
  retry.

### Alternatives shown by Space (§5.114)
- Save an alternative somewhere in a line (a wrong move → "Save … as alternative", or the study's
  move menu → Add alternative…), then reach that move in show and grade and press Space on the
  ring: a blue arrow for each alternative, named under the board; Space again hides them. Also
  once the move is shown (2), before grading it. Where none is saved: "No alternatives saved here".
- Check that the ring's Space reaches the page as a key (not scrolling it or pressing a button).

### The ring, and switching a review to show and grade (§5.9, §5.16, Phase 1)
- §5.9: show and grade on the phone with the owner's ring: whether its buttons arrive as key
  events or through the Media Session API (and whether the silent loop keeps that routing), with
  the screen on and off; speech on Android.
- §5.16: "1" and the button switching a review to show and grade and back.
- The storm's show and grade is under 5, The storm.

## 5. The storm

### One colour (§5.195, 2026-11-16)
- On the storm's home: Play · Both colours · White · Black, with a count on each. Choose your
  smaller colour: does the count read "n positions ready as Black", and does a set or a storm deal
  only Black positions (the board never turning) and puzzles you solve as Black? Is the choice
  still there after closing the app, and only on that device?
- **Checked**: Playwright (desktop and emulated phone); nothing live yet.

### Maia's likely moves searched by the home's deepening, and kept (§5.161, 2026-11-10)
- On the PC, with Maia on and the positions rated: open the storm's home with "Stockfish re-scores
  the positions" on. Once every list is scored, "Scoring Maia's likely moves: n of m searched"
  should count up (open it for each engine's row), and the Stockfish line's "· n of Maia's likely
  moves to search" go down. How long does it take on your repertoire?
- Then, in a set or a storm (on the PC or, after a sync, on the phone): a natural-looking move
  outside the 12 that Maia gave 20% or more at your rating should be graded at once, even on the
  first card and after the app was closed.
- On the phone (deepening is off there by default): positions the PC or the cloud searched should
  grade such moves at once after a sync.
- **Checked**: unit tests and Playwright (desktop and emulated phone, a fake engine: the searches
  kept, and the move graded with no search after a reload); a previous build's reader run on a new
  line (it reads it, less the new field). Nothing live yet.

### Maia's likely moves searched while you think (§5.157, 2026-11-10)
- With Maia on the device and the positions rated: in a set, think for a few seconds, then play a
  natural-looking move that isn't among the 12 moves Show and grade would draw. If Maia gave it
  20% or more at your rating, the verdict should come at once instead of after a second or two
  (on the phone, up to 8 s before). Its source still reads "the position after it was searched to
  depth 20".
- The timed storm on the phone: does the extra searching while you think make the board feel
  slower or the phone warmer?
- **Checked**: unit tests and the storm's Playwright tests (desktop and emulated phone, a fake
  engine); nothing live yet.

### Empty states, and the count on the home (§5.158, 2026-11-10)
- The storm with nothing gathered says "Gather positions first" under Start (and, with positions
  but none for the focus, says so).
- "Storm · n ready" on the home: see 1, Home and Today.
- **Checked**: Playwright (desktop and emulated phone); nothing live yet.

### The storm's gather from a cloud session (§5.155, 2026-11-06)
- On each device, sync, then open the storm. The positions the cloud gathered come in "from other
  devices", and "Show and grade (n)" counts the ones it scored to depth 24.
  - Deal some. Do they read like the ones the PC gathers: the line names, the move that arrived,
    the verdicts?
- Clear on one device. The cloud's positions should go from that device only, and stay gone after
  the next sync.
- The cloud shows up in the data repo as `devices/<id>.json` named `cloud`, with commits named
  `cloud: n storm positions`. Is that the name you want?
- After a run with `--all-devices` (and `--study`/`--chapter`): on the device that gathered a
  position the cloud scored, sync, then open the storm on that chapter. Does "Show and grade (n)"
  count more positions at depth 24? A position the PC already deepened itself is scored again in
  the cloud (it can't see the PC's store), which costs time only.
- **Checked**: a live run in this cloud container pushed 386 positions to your data repo (device
  `cloud`, `y1ZUwuqC`, 2026-11-06), 114 of them scored to depth 24, and the repo validates. Also
  unit tests of the loop and the script's data side, and the storm's Playwright tests with the
  app's gather now through core (desktop and emulated phone). For `--all-devices`, `--study` and
  `--chapter`: unit tests, and runs on a scratch copy of your data repo ("Scandi Gambit" ›
  "Accepted - Main lines": 18 of the devices' positions scored into the cloud's files; 11
  gathered, all on that chapter's lines), nothing pushed. Not yet on your devices.

### After a storm verdict: refutation, line, Continue (§5.154, 2026-11-06)
- A Mistake or Blunder (a set, or a timed storm with Pause or `r` quickly): Show refutation. Is
  the line the real punishment, ten plies with the real engine? Step it with ← → (or ‹ › on the
  phone), past its end, and try a move of your own on the board. Escape or ← Back puts it away.
- A Great move or the top move: Show line, the same way. Would you rather see the best move's
  line here when yours was Great but not the top move? (Today it is your move's line.)
- A Good or Great move: Continue. With Maia downloaded the reply says "Maia <your rating>"; do its
  replies feel like your opponents' (too sharp, too random)? `STORM.replyPrecision` is 0.75, as
  practice's default. Without Maia, Stockfish replies: is that worth keeping, or should Continue
  wait for Maia?
- The continued card's verdict: how long it takes on the phone and the PC (the look-ahead searches
  it while you think; a quick move waits for two searches, up to about 16 s).
- Nothing of a continued card is counted: check the session's points, the set's tally and the
  record afterwards. Is that what you want, or should continued answers count somewhere?
- The timed storm: after a good move the next card comes in 1.2 s; is that long enough to press
  Continue (`c`), or should the buttons pause it?
- **Checked**: unit tests and Playwright with a fake engine (desktop and emulated phone), the
  Maia reply with the real Maia model in headless Chromium, screenshots of each state. Not on your
  devices, not with the real engine's lines.

### Show and grade in the storm (§5.152, 2026-11-06)
- Storm → "Show and grade (n)": n is the positions Stockfish has scored to depth 20 or more. Is it
  a useful number on your repertoire, or should the home deepen more before it's worth it?
- A card: think, press 2 (or Show the moves). Are the arrows readable on the real board, phone
  and PC: the best mint and widest, Great and Good green, Inaccuracy grey, Mistake amber, Blunder
  red and faint? With twelve arrows, is it too busy? (Options: leave out blunders, or show only
  Good and better until asked.)
- Found (2) goes straight on; Missed (4) keeps the card for a look, the next press goes on. Tap a
  row or play the move for an exact grade. Does the flow feel right, and with the ring (its media
  keys, screen on and off)?
- On the phone: the buttons right under the board, the moves below. In view without scrolling?
- Found is written as Good and Missed as a Mistake (no move): does the storm's record read right
  to you with them in it?
- **Checked**: unit tests and Playwright with a fake engine (desktop and emulated phone),
  screenshots in headless Chromium. Not on your devices, not with the real engine's lists.

### Try again always, and the best move celebrated (§5.135, §5.131, §5.85, §5.73, 2026-10-28)
- Storm (timed and a set) and the game cards: play the top move. The panel should read
  "★ Best move!" in mint with a gold star, and the board should burst on the square (glow, ring,
  sparks) with a ★ badge. Is it clear and satisfying, and not too much? On the phone too.
  (§5.131)
- In a set, play a good or the top move first time: Try again (`t`) should be beside Next
  position; another move after it reads "Counted: the first answer", and the summary counts the
  first answer only. (§5.135)
- In a set: miss a card, Try again, then a good move that isn't the best: Try again and Show the
  move stay, the best hidden; then the top move: Try again still there (beside Next position) and
  Show the move gone; Try again, another move, the first answer still "Counted". (§5.85, §5.131;
  since §5.135 Try again never goes.)
- §5.73 (desktop, then phone): a set with a wrong first move, then Try again with a good one: the
  card says "Counted: the first answer, … · Mistake"; the review keeps Mistake on that row, with
  "Then …: not counted" under the verdict, and "found" and the average given up count the first
  answers only. On the desktop the position list sits beside the board under Try again and
  Analyse, scrolling itself; "Show lines" puts each position's line under its row and is
  remembered.
- In a timed storm, press `t` (or Try again) on any verdict before the next card comes: the card
  stays, the clock stopped; play again, nothing scored; Next goes on with the clock running.
  (§5.135)
- **Checked**: Playwright (desktop and emulated phone); the look of the burst only in a headless
  screenshot, not on a device.

### Puzzles in a focused storm (§5.125, 2026-10-18)
- On the storm's page, pick a focus chip, tick "Puzzles too" under the chips, and start: puzzles
  should come among the focus's positions at your share of cards. Is the checkbox easy to find
  there, and is the mix right, or should a focus have its own share?

### A storm move graded over two depths (§5.120)
- On newly gathered or deepened positions (the change doesn't reach lists kept before), play sets
  and storms as usual: verdicts near a band's edge should flip less. Report any that still look
  wrong as before, with the analysis board beside it; the board shows one depth's score, the storm
  the mean of two, so their numbers differ a little.
- Nothing should be slower: the deepening's times in "Scoring" and the verdicts' waits as before.

### Level up, and too easy counting great moves (§5.118, §5.117)
- §5.118 (desktop and phone): under Hard for you, "Level up: Maia at 2200 finds a good move 25
  points more often than at 1800"; the Level up chip counts more positions than the old rule did.
  Changing a rating to one off the ladder (1900, say): "Maia: n of n rated" drops and climbs back as
  Maia rates them there; the count follows. Whether 25 points is a good default.
- §5.117 (desktop): the home says "Maia at n finds a great move 95%…", and "n too easy" is fewer
  than before (232 on 2026-10-17's Whole repertoire); a card may now say "finds a good move 96%"
  where that good move isn't great.

### Gathering balanced across chapters (§5.116)
- In a repertoire with many gathered positions, add a chapter (or pick one with few), then gather
  on "Whole repertoire": the first walks should name that chapter's lines, and other chapters
  join once it has about as many positions per line as they do. Overnight, the store should stay
  in proportion rather than fill from one chapter.

### Overnight gathering, shared positions, focused scoring (§5.102–§5.105)
- §5.105 (desktop): an overnight gather with Focused on: the status shows each pass's scoring
  running until "n of n scored" before the next pass walks. On the home, with Maia's ratings in,
  "n too easy, left out" in the count; a storm deals none whose card says Maia at your rating finds
  a good move 95% or more.
- §5.104 (desktop): with positions to score, open "Scoring: n of m searched": each engine's row
  counting up its depth and seconds, the last positions listed as they finish, the time left
  plausible after a few minutes; how many are stopped by the 600 s limit (it should be few or
  none) at depth 24 on this machine (focused on and off). The console's `[storm deepen]` lines.
- §5.103 (desktop): Storm → More settings → "Focused: n engines at once" ticked, with positions not
  yet scored: the status line reads "scoring, n at once…"; the system monitor shows the CPU near
  full (it was about half); how many positions an hour against the setting off (the home's count
  before and after ten minutes, each way); the page stays responsive; memory with n engines. Then a
  storm: it starts at once, and Task Manager shows the engines gone back to one.
- §5.102 (desktop overnight, then phone): on the desktop, Storm → whole repertoire → "Keep going
  until stopped" → Gather positions, the laptop on power, the page in front; in the morning the
  status line (which pass, how many stored, any failures waited out), whether the screen stayed
  on and the tab wasn't suspended or discarded, and "Stockfish: n of m scored". Then the phone:
  open Storm (or Sync now there): "n positions here came from your other devices" and the same
  count ready; a storm from them. In the data repo, `storm/<desktop id>/` holds the night's files
  and nothing from the phone. Clear on the phone, then a sync: still cleared there, still kept on
  the desktop. How long the phone's first pull of the positions takes.

### Kinds of storm position and the focus (§5.100)
- Desktop and phone: Gather again (Punish, Hold and Convert come only from new gathers), let
  Stockfish and Maia finish, open Focus. How many positions does each chip have? Any chip with
  almost none, or almost all, needs its number changed (`STORM` in `core/storm/config.ts`).
- Try a storm per chip, and a pair (Critical + Quiet): do the positions feel like the kind named?
  Only move: one good move? Punish: did the opponent just err? Don't take: was the capture
  tempting? The tags shown after each answer: right?
- The classic storm: does it feel easier or harder than before (easy positions now come last)?

### Stockfish alone judges a storm move, at depth 24 (22 on a phone) while you think (§5.84, with §5.45)
- Desktop (Stockfish 19, 4 threads) and phone: the storm's home with "Stockfish re-scores the
  positions" on: "scored to depth 24" (22 on the phone) rising, how long a position takes, and
  whether the phone gets hot. Whether the phone should do it at all (off there by default, §5.45).
- A set, thinking 15–20 s on each card: the verdict should come at once and say "by Stockfish
  d24" (d22 on the phone), or at least d20. Moving at once still works (two searches at d20).
- A timed storm on positions not yet deepened: how long the verdicts take, on each device, and
  whether that spoils the storm.

### Maia in the storm: difficulty and the unintuitive storm (§5.82)
- Desktop and phone: on the storm's page with Maia downloaded (or "Get Maia…" there), the
  "Maia: n of m rated" count should rise to m within a few minutes, and the page stay responsive
  meanwhile; on the phone, whether rating beside Stockfish's deepening is too hot or slow.
- An unintuitive storm: do the positions feel like ones where the natural move is wrong? Is the
  difficulty shown after each answer believable against how hard the position felt? Is "an
  inaccuracy or worse" the right bar, or should it be a mistake or worse?

### Saved as a mistake or a sequence (§5.74)
- Desktop, then phone: in the storm's review, "Save as a mistake" on a mistake and on a great
  answer, then both in Games → Review ("Find a better move than …" and "Find the best move").
  Analyse a storm card and "Save as a sequence…": the drill starts at your move. On the analysis
  board from the home screen, a few moves and "Save as a sequence…", then drilled.

### Clearing positions (§5.72)
- "Clear positions…" on the storm's home, for a chapter, then the whole repertoire: the count goes
  to 0 for that scope only, the record stays, and a new gather fills it again.

### The storm reworked, and Analyse in it (§5.71, §5.112)
- §5.71 (desktop then phone): a storm on the real repertoire after a fresh gather: the cards from
  many line ends (the line under the chapter name changes from card to card, and a second storm
  starts on other line ends); the gather stopped after a minute still covering many line ends
  ("from n line ends" on the home); the move staying on the board through the verdict, Pause and
  Next (Space); an arrow (right-drag, or ✎ on the phone) staying until the next card; Analyse from
  the review and from a held set card, then "← Back to the storm" and the browser's Back, the
  review at the same position; the analysis board from your side with the move that reached the
  card one step back. Whether 1.2 s after a good move is long enough.
- §5.112: the storm, timed: Analyse on a card before moving: back, the card says "Analysed — no
  answer given", the clock stopped; Next goes on with the clock running.

### Collect all, and Practise from here (§5.68)
- "Collect all" on the storm's Puzzles card on the desktop (a repertoire with more than 100 index
  files left): it runs through, Stop ends it, a reload keeps what was read, and it goes on while
  you look at another screen; "Practise from here" in a study's move menu starts a game as the
  chapter's side from that position.

### The storm's scope, and the gather's Stop (§5.67)
- Storm: Study and Chapter pickers on its home (the scope the storm deals from and gathers for);
  the record shown for the scope, with a table by study (whole repertoire) or by chapter (a
  study), each name opening its scope.
- Storm's gather: the request counts move as each request goes out, and Stop ends it at once (the
  walk under way is left out).

### Phase 4: gathering, the first storms, puzzles, the acceptance test (§5.41–§5.49)
- §5.42: a gather on the real repertoire (Storm on the home screen → Gather positions), desktop
  then phone: positions stored per minute, the requests per position (the line under the buttons),
  how many line ends had no games, and on the phone how long it takes (Stockfish scores what
  ChessDB doesn't know). Whether the game exports ever fail (lichess.org) and what the page says.
- §5.43: a three-minute storm on each device: whether the positions are worth answering (real
  middlegames a few moves past your lines, not one-move tactics or flat positions), whether the
  verdicts feel right against your own judgement or Qchess's Intuition Storm, the waits while a
  move is graded, the review (Best move, Try again, Analyse). A storm from a chapter's move
  ("Storm from here") and from a study's settings.
- §5.41, §5.43: a position answered well on the phone not dealt on the desktop after a sync, and the
  record the same on both.
- §5.44: a set of six on the phone: a held position, Try again, Show the move, the second pass.
- §5.47, §5.48: Collect puzzles on the desktop on the real repertoire (its estimate against what was
  downloaded, the time, how many puzzles), then on the phone over Wi-Fi; the dataset read
  cross-origin from the deployed site (D12); puzzles in a real storm and set at 25%: whether the
  disguise holds, whether the puzzles feel related to your lines, the share that feels right.
- §5.49: Phase 4's acceptance test (desktop and Android phone), then a week of daily storms.

## 6. Game cards and Games

### A game card's move judged within six seconds (§5.209, 2026-11-20)
- Games → Review on the PC, with your usual engine settings (Stockfish 19 full net too): play a
  move at once as a card opens, and again after thinking. "Stockfish is judging…" should end
  within about 6 s every time, usually much sooner. Try again on the same card: judged as quickly.
- Does a grade ever look wrong after a quick move (the lines are then taken shallower)? Note the
  card.
- **Checked**: Playwright with the fake engine (desktop and emulated phone): a card whose lines
  take 20 s judged in 3 to 6 s. The engines' times on the fixture games' 85 mistakes in Node on a
  4-core container. Not on your PC.

### A game's opening where it came without one (§5.181, 2026-11-15)
- Games → a game that has no opening name (a chess.com game without one, a game from a file):
  its head names it from its moves, from Lichess's list. In the games' explorer, a position your
  games carry no name for says the list's name, not "No opening name here".
- **Checked**: Playwright (desktop and emulated phone) on a made-up game. No real game.

### A game card's priority (§5.171, 2026-11-12)
- Games → a game: set a mistake's select to High priority; Review: is it asked first among the
  day's cards? On a card under review, press Low: the next session asks it after the Normal ones
  due. Does the row (Priority High · Normal · Low) sit well on the phone, before and after an
  answer?
- Make a sequence from a High mistake: does the dialog start at High, and the saved sequence keep it?
- Saving with a priority (§5.172): in a practice game's review, pick High beside "💾 Save as a
  mistake" and save; the select stays beside "✓ Saved". The same for a tactic found in a practice
  game, and for a storm card's "Save as a mistake". Is the saved card asked first in Review?
- After a sync, does the other device show the same priorities?
- **Checked**: unit tests and Playwright (desktop and emulated phone, fake data repo); not on your
  devices.

### The analyzer's games in the data repo (§5.163, 2026-11-10)
- After the analyzer's next run, on the PC with a checkout of your data repo:
  `node scripts/games-to-data.mjs <mistake-lab>/analyzer/analyzed_games.json <repworks-data> --dry-run`
  says how many games and months it would write. Then run it with `--commit` (or `--push`), or
  commit `games/` yourself. Is the size of `games/` reasonable (about 1 KB a game)?
- On each device after a sync, Games lists those games with nothing set up (the gist can stay or
  go). The game count and today's game cards should match what the Gist gave.
- Refresh says "Data repo: unchanged since the last read." until the converter writes again.
- If your chess.com or Lichess names aren't in the analyzer's `usernames`, add them with `--name`:
  is the side right in every game?
- **Checked**: unit tests (every fixture game read back the same, with the same items; the script
  on a scratch checkout) and Playwright (desktop and emulated phone, a fake data repo). Not on your
  real analyzer output (it isn't in the testing data repo), not on your devices.

### A game card's move judged without waiting (§5.151, 2026-11-04)
- Games → Review on the PC: play a wrong move, then Try again and other moves, quickly too (while
  the engine line is still showing, and after stepping it past its end). The judge no longer waits
  for the line's searches. How long is "Stockfish is judging…" now, and with which Stockfish
  version and threads (Engine settings on the study page)?
- After the storm's home has scored with Focused on, open Games → Review (or practice, or an
  endgame): the engine is now one again, on the threads chosen for the device.
- **Checked**: the order of the searches by Playwright with the fake engine (desktop and emulated
  phone), the engine back to one after focused scoring, the engines' times to depth 18 in headless
  Chromium on a 4-core container. Not on your devices.

### The best move celebrated on a game card (§5.131, 2026-10-26)
- Play the top move: "★ Best move!" and the burst, as in the storm (see 5, The storm).
- Find a mistake's move, then Try again and play another: the "Recorded" grade stays.
- **Checked**: Playwright (desktop and emulated phone); not on a device.

### The ± Elo column (§5.126, 2026-10-19)
- Games page → Explorer: the "± Elo" column on your real games. Do the moves it marks red feel like
  the ones that cost you? Its title has the performance. Since 2026-11-23 your Lichess games' predictions are on
  Lichess's curve (Chess.com's still on Elo's), so the column's numbers moved towards 0.

### A note on a game card (§5.91)
- On the phone: answer a game card, "✎ Add a note", draw an arrow with ✎ and a colour, play a line
  on the dialog's board and "Add to the note", type words, Save. The note shows under the verdict;
  tap a move of its line (the board follows; ◀ ▶ Back under it), "The note's arrows".
- On the desktop: the same with a right-drag for the arrow (Shift red, Alt blue).
- Save a practice game's mistake and a storm position as a mistake, and write a note there; in a
  timed storm the verdict should wait while the dialog is open. Next day, the card shows the note
  only after it is answered, on both devices after a sync.

### What was left of mistake-lab: the engine's line, the games' explorer, time trouble (§6 items 1, 4, 5)
- §6 item 1 (desktop, then phone): in the game cards, a mistake answered wrong: the engine's line
  under the board at the opponent's reply, stepped with ‹ › (← → on the desktop), past its end (a
  wait while Stockfish extends it), a move of your own on the board (a branch in brackets), back
  before your move (Try again); after a right move, Show the engine's line. Whether the lines read as
  mistake-lab's and the waits on the phone are bearable.
- §6 item 4 (desktop, then phone): Games → Explorer on the real games beside mistake-lab's Opening
  explorer: the moves and results at a few positions, the list filtered, the opening names; how long
  the first opening takes on the phone; a practice game from there titled by the opening.
- §6 item 5 (desktop): Games → "Hide time trouble ⏱": the counts beside mistake-lab's with its own
  "Hide time trouble" on; the game cards' queue with it on.

### Phase 5: the games, the game cards, the repertoire check, the migration (§5.51–§5.65)
- §5.51 (once built): chess.com's archives from the page (`api.chess.com`), which this container
  can't reach: Games → the chess.com name, Refresh; the page says whether chess.com answered. If it
  is refused, chess.com games keep coming through the analyzer.
- §5.51–§5.55 (desktop, then phone): Games → Set up: mistake-lab's gist (its ID or address), your
  Lichess name; Refresh: the games read (the count against mistake-lab's), the time it took. A
  game's graph and items against mistake-lab's Games tab for the same game (the same mistakes,
  tactics and advantages). Review: a real day's game cards (mistakes judged by Stockfish: the waits
  on the phone; whether the words match mistake-lab's), a tactic with its other lines, Drop and Put
  back, and the cards on the other device after a sync. Whether 10 new game cards a day is right.
- §5.56 (desktop): a sequence from a real mistake: a game card's "Make a sequence", the refutation
  and its branches built on the analysis board, "Save as a sequence…": whether Stockfish's warnings
  are the ones mistake-lab would give, the time the check takes; then the sequence drilled from the
  game cards, and the mistake gone from them (on the other device after a sync).
- §5.58–§5.60 (desktop): Games → Repertoire check on the real games and repertoire, beside
  mistake-lab's Repertoire tab: the deviations (expect more here: every game is walked, where
  mistake-lab walks only the games that gave it a mistake), the gaps, a chapter opened from one and
  a move added there, Dismiss (and on the other device after a sync); the weak spots in both lenses;
  the "↻ Transfer" line on the Games screen beside mistake-lab's, and whether the reschedules on
  relapse look right (the cards it makes due).
- §5.61 (phone): a plan card made from a commented move (the move menu: Make a plan card), then
  reviewed with the game cards on the phone after a sync: the board, Show plan, the grade; whether
  the comments read well as a plan's back, and whether plan cards should count against the daily
  limit of new game cards (they do now).
- §5.64 (desktop): Games → Set up → "Move mistake-lab's progress here": the gist, Dry run (a
  token only if the gist won't read without one; it isn't kept), and read the report: the cards'
  counts against mistake-lab, the re-made keys, what is left behind. If it looks right, Run, then
  sync. Best done once the rest of Phase 5 is built (the saved items and plan cards show in the
  session from §5.56 and §5.61), and only once: a second run is refused.
- §5.65: Phase 5's acceptance test (desktop and Android phone), once the items above look right:
  1. Desktop: the migration's dry run (Games → Set up → Move mistake-lab's progress here), its
     report read; the run; the game cards' queue beside mistake-lab's for the same day.
  2. Desktop: a day's game cards (mistakes, tactics, advantages, plan cards, saved sequences); a
     practice game and its review; the repertoire check (deviations, weak spots, a checklist) beside
     mistake-lab's Repertoire tab.
  3. Phone: the game cards after a sync; a practice game with voice; a plan card.
  4. A week with mistake-lab closed. Then mistake-lab retires (D20); its analyzer keeps running from
     its repo (D8), its output converted into the data repo (§5.163).

## 7. Practice and the checklist

### A checklist line's left-out moves, and the checklist's order (§5.285, 2026-12-13)
- After a sync, the 1. Nc3 checklist's last line (now ending at 5. Qf3) says "Black never plays …Bxf4 below its end" (set from a cloud
  session; 6 repertoire lines: 5...O-O, 5...Nc6 and 5...c5 without the trade). Does its drill at Easy, Medium and
  Hard now never trade on f4? (The opponent's source under the game, outside a drill, names what was left out.)
- **Leave out moves** under any line: add one from its chips or type one; ✕ on a chip lets it be played again. Does the
  line's count, its idea cards and its storm follow?
- With its number (`5...Bd6`) a move is left out only as the next one, and met later (§5.337, 2026-12-27): under **Leave out moves**, are the two
  rows, "As its next move" and "At any point", clear? After a sync, 1. Nc3 d5 2. d4 Nf6 3. Bf4 Bf5 4. e3 e6 5. Nf3 should show 12 lines, your 5... h6 6. Bd3 Bxd3
  7. cxd3 Bd6 among them, and 1. Nc3 d5 2. d4 Nc6 3. Bf4 should show 38.
- **Reorder**: move a line with ↑/↓, Save order; is it the same on your other device after a sync? Does Make again keep it?
- **Checked**: unit tests; Playwright (desktop and emulated phone); not on a device.

### Ten Jobava lines added to the 1. Nc3 checklist from a cloud session (§5.278, 2026-12-11)
- After a sync, open the 1. Nc3 study's checklist: are the ten lines of `notes/JX3v8kXM/checklist-jobava.md` there,
  marked "added", in that order? Does Make (and Make again) keep them, and ✕ take one out (synced to other devices)?
- Are they the lines you would have chosen? Swap any with ✕ and the ☰ menu's "Add to the checklist".
- **Checked**: unit tests (the events read back by the app's replay); not on a device.

### A checklist line's repertoire lines (§5.267, 2026-12-08)
- On the checklist page, unfold **Repertoire lines** under a line: does "k/n" and "N to learn" match
  the study's lines below that line's end (the line list's lines through it, by any move order)?
- **Learn and review**: are its due moves asked first, then only its new lines taught, nothing of
  other lines? Does the end's **Back to the checklist** (and ←) open the checklist on that study,
  the count updated?
- **Checked**: unit tests; Playwright (desktop and emulated phone); not on a device.

### A checklist line's idea cards (§5.271, 2026-12-10)
- Idea cards must be made for the deck's study first (its ☰ menu, Make idea cards). On the checklist page, unfold **Idea
  cards** under a line (beside Repertoire lines): the cards counted should be the deck's cards whose position is on the
  line's way in or in the lines below its end. Which cards are missing that you'd call relevant, and which are there that
  aren't? (A rule whose positions are on no such line is missing by design: say how many, and which, to decide whether
  curated links are worth building.)
- **Learn and review**: are the due cards asked first, then the new ones past the day's limit? A rule with a pool: asked at
  the position that is on this line? The end's **Back to the checklist** (and ←) opens the checklist on that study, the count
  updated.
- **Checked**: unit tests; Playwright (desktop and emulated phone) with a three-card test deck; not on a device, not with
  your real decks.

### A checklist line's storm (§5.272, 2026-12-10)
- On the checklist page, unfold **Storm** under a line (beside Repertoire lines and Idea cards): collapsed until you open it, and
  its **Progress** collapsed inside it. Does **Gather positions** find positions past that line's end (not other lines')?
  Is it clear what is gathered, and is it right to stop when you leave the page?
- **Start storm**, **Set of 6** and **Show and grade** start at once on the line's own storm page with only its positions, no
  puzzles. When it ends, does **Back to the checklist** (and ←) bring you back to the same study unfolded, the Progress
  counting the answers: the accuracy, given up, the bands, the last 7 days, positions answered / done / to find?
- Whether answers should count on a position you cleared from the device (they do not, for the line's Progress) is yours to say.
- **Checked**: unit tests; Playwright (desktop and emulated phone) with the fake explorer and engine; not on a device, not on your
  real repertoire.

### Review all on a checklist line (§5.275, 2026-12-10)
- Unfold **Repertoire lines**, **Idea cards** and **Saved mistakes** under a line that is learned with nothing due: Learn/Review is
  gone, "Nothing due." shows, and **Review all** opens a session. Lines: does it ask every learned move of the lines through the
  line's end (each move once), and do the answers count as early reviews (a miss on a move not due is recorded, as in the
  queue)? Idea cards: practice, nothing recorded for the ones not due. Saved mistakes: the soonest due first.
- With something due or new, Review all follows the same work (due and new first) and then the rest.
- **Checked**: unit tests; Playwright (desktop and emulated phone) on the fixture repertoire, a three-card idea deck and one
  saved mistake; not on a device, not on your real lines.

### A checklist line's puzzles (§5.274, 2026-12-10)
- In a line's **Storm** fold: a **Puzzles** share (25% by default; the same setting as the storm's page) and how many puzzles are
  ready. Open **The storm's page for this line**: its Puzzles card should collect only puzzles from games that went on past the
  line's end (the count "n of m positions read" is smaller than the chapter's). Do the puzzles dealt in a storm from the checklist
  look like the line's (the same opening, past where the line ends)?
- Solve or miss a few: the line's **Progress** shows Puzzles: the share solved, the answers, how many kept puzzles are answered /
  done for now / ready. Show and grade deals none.
- Note: the older "From here" storm (a position's own page) now also keeps its puzzles to past that position; say if you'd
  rather it kept the whole chapter's.
- **Checked**: unit tests; Playwright (desktop and emulated phone) with the fake puzzle dataset: collect, share, one solved,
  progress; not on a device, not with the real dataset.

### A checklist line's saved mistakes (§5.273, 2026-12-10)
- Drill a checklist line at Easy, Medium or Hard, lose a move or two, and in the review save a mistake ("💾 Save as a mistake"; a
  tactic works the same). On the checklist page, under that line, a **Mistakes** fold appears (collapsed; it is not shown on a line with
  none saved): saved/learned, how many to learn or due, and the levels. Is it the right line, and the right level?
- A mistake saved from a review you reopened later from the history (the games list, a practice game) should be connected as well.
  A sequence made with "Make a sequence" in that review (built on the analysis board, then "Save as a sequence…") is connected
  too (2026-12-16): it shows in the line's fold as "tactic from N…" with the level.
- **Learn / Review**: does it ask only that line's cards, the new ones too however many you have done today, and does **Back to the
  checklist** show the count moved? The same card answered in the day's game cards counts here too.
- **Checked**: unit tests; Playwright (desktop and emulated phone) with the fake explorer and engine: drill lost, saved, fold, session,
  back, the event synced; not on a device, not with your real saved mistakes (which have no link, so none shows until you save new ones).
### Idea links (§5.276, 2026-12-10)
- Ask a session to link your idea cards for a repertoire study ("link my idea cards for <study>", the skill `idea-links`).
  It commits `idea-links/<study id>.json` to the data repo. After a sync, unfold **Idea cards** under a checklist line: the
  list names each card, a linked one "· linked: <the session's reason>". Are the cards it linked the ones you'd want met
  with that part of the repertoire, and is anything still missing or out of place?
- Ask it again after a new deck or a changed repertoire: it should name stale links rather than keep them silently.
- **Checked**: unit tests; the tool on a test data repo; Playwright with a linked card (desktop and emulated phone); not on
  a device, not on your data.

### Failed lines (§5.208, 2026-11-20)
- Lose a checklist drill in the middlegame (or stop it when clearly worse). Does the review say
  "Kept as a failed line (lost at …)", naming the move you'd call the losing one? Under the line on
  the checklist page: its level, that move, the tries.
- **Retry**: does it skip the lead-up and replay the lost game until you play something new, at the
  same level? Lose it again: one more try, still open. Win it: cleared, and the level's x/5 counts
  every try.
- Lose one in the endgame after holding the middlegame, or stop at equality: not kept, **Keep it**
  in the review. Undo on one kept; ✕ on the checklist.
- On a second device after a sync: the same failed lines.
- **Checked**: unit tests; Playwright with a fake explorer and engine (desktop and emulated phone);
  not on a device.

### A checklist line drilled again: varied replies and Exact retry (§5.207, 2026-11-20)
- Drill one checklist line several times in a sitting, winning or drawing. Do the opponent's
  replies after the line's end move on to the other likely ones, and does the main one come back
  once you've met the others? A lost game shouldn't change what comes next.
- After a game, **Exact retry**: does the opponent repeat its moves until you play something new,
  then play normally? Play again starts a fresh game.
- **Checked**: unit tests; Playwright with a fake explorer (desktop and emulated phone); not on a
  device.

### No nonsense blunders from Medium and Hard (§5.205, 2026-11-19)
- Drill a few checklist lines at Medium and at Hard, playing on well past the opening. Does the
  opponent still miss your tactics and fall for a natural trap, yet never hang a piece for no
  reason? With the Opponent settings open (practice from a position, not silent) the source line
  reads "Maia (checked)".
- How long does its reply take on the phone? Every Maia move is searched now (its likely moves
  together, up to about 7 s); the owner accepts 5–10 s. In a position most players get wrong, does
  it still go wrong now and then, and less than always?
- **Checked**: unit tests; Playwright with the real 23M Maia and a fake engine (desktop and
  emulated phone); not on a device.

### The database past a line's end (§5.206, 2026-11-19)
- Drill a few checklist lines at Medium and Hard and play on until the explorer runs out (the
  Opponent line, in practice from a position, shows "DB (n)", then "DB (n) + Maia (checked)" once
  fewer than 300 games are left, then "Maia (checked)"). Do the moves just after your prep still
  look like what people play there? A move most of the few games chose may still come, now and
  then, even when it loses; one only a few of them chose that throws the game away shouldn't.
- Hard: does it pick the testing replies more often (the ones that score well for it), and still
  vary? Does it feel within 2150–2200?
- The reply time in the thin stretch on the phone: those moves are now searched as Maia's are.
- **Checked**: unit tests; Playwright with the real 23M Maia, a fake engine and explorer (desktop
  and emulated phone); not on a device.

### A line added to the checklist by hand (§5.142, 2026-10-31)
- In a repertoire study, go to a move deep in a line the checklist doesn't list (a second-choice
  move of yours, say), ☰ → "Add to the checklist". Also add a whole line from the training
  screen's line list (a line's ⋯). On the checklist page both are listed after the made lines,
  marked "added"; Make again and check they are still there, and that the number of other lines
  is the "Lines" asked for. Drill one at Easy.
- On the phone after a sync: the same added lines. ✕ on one there asks first and takes it out;
  back on the desktop after a sync it is gone.
- The deep line you added on 2026-10-31 that couldn't be found should now be at the end of its
  study's block, marked "added" (and "paused in training" if its lines are paused).
- Is the ☰ menu (the line to the move shown) the right place, and should an added line come first
  rather than last?
- **Checked**: unit tests and Playwright with the fake data repo and explorer (desktop and an
  emulated phone), and screenshots in headless Chromium; not on a device.

### Draws in practice: repetition, fifty moves, Offer draw (§5.137, 2026-10-30)
- In a checklist drill, shuffle a piece back and forth so that a position from the line's lead-up
  comes back: the game should end "Draw by threefold repetition." on its third time, the lead-up's
  occurrence counted, and the line's chip count it as a draw.
- In a game from a position, Offer draw early, or while one side is clearly better: "The opponent
  declines the draw.", and the button stays off until you move. In a level position from move 20,
  after five level moves: "Draw agreed."
- **Checked**: unit tests and Playwright with the fake explorer and engine (desktop and emulated
  phone); not on a device.

### A move told worse than good searched again in practice (§5.136, 2026-10-28)
- With Move feedback on, play a move the analysis board likes (a top line at depth 24) where the
  engine is close between moves, like the 14...Qh4 game. The label should not say Blunder or
  Mistake; at most Inaccuracy when the moves are close. A move that is a real blunder should
  still say Blunder, a few seconds later than before (the second search).
- **Checked**: the app's search and judge under Node (both engines); the built app in headless
  Chromium on SF18 one thread and SF19 four threads, the owner's game replayed; Playwright with
  the fake engine (desktop and emulated phone). Not on the owner's device.

### The repertoire check past a checklist line's end, at any ply (§5.132, 2026-10-26)
- Make a checklist with Plies cut short of where the study ends (say 4 or 6) and drill a line:
  once the game starts, play a move other than the study's at a position the study covers. It
  should be taken back with "… isn’t your repertoire: the study move is …", and the study move
  played then. Also in a game practised from a position past move 10, where the repertoire goes on.
- **Checked**: Playwright (desktop and emulated phone, the checklist drill); not live.

### Take back in practice games (2026-10-26)
- In a practice game against the database or Maia, Take back (beside Hint) removes your last move
  and the opponent's answer; pressed while the opponent thinks, its answer shouldn't appear.
- Not in advantage drills (graded).
- **Checked**: Playwright (desktop and emulated phone); not live.

### The variation checklist on its own page, synced (§5.130, 2026-10-26)
- Home → Repertoire's "Checklist" (or the line list's "Checklist…", or a chapter's ⋯): every
  repertoire study's checklist as a folded block, each side of a two-sided study on its own.
  Desktop, with the Lichess login: unfold a real study, Make; then on the phone after a sync the
  same lines, with no "Asking the explorer". Drill one at Easy there; back on the desktop after a
  sync, ✓ Easy and the block's progress bar.
- A list made before this build on a device is carried into the log once that device has synced;
  check it shows on the other device too.
- Pause a line (the line list's ⋯): the checklist hides it and says "1 paused line hidden",
  bringing in the next line where the list has a reserve; Make again leaves it out entirely.
- Hover the moves of a line on the desktop and tap them on the phone: does the small board follow
  well, and is it in the way of the line below? The opening name comes from your games when they
  are loaded (open Games once), else from the chapter the line ends in: are the names useful?
- Maia's rating per level (above the blocks): the drill says which it plays at. Does Easy at 1750
  feel right?
- §5.62's comparison with mistake-lab's list still stands (below).
- **Checked**: the tests and screenshots in headless Chromium (desktop and an emulated phone);
  nothing live yet.

### Practice with a clock (§5.323, 2026-12-24)
- A practice game from a position, and a checklist line: "Your clock" under the board until your first move, Off, 15+10 or 5+5. Play a whole game at
  each. Does the pressure feel like online? The clock waits 8 s (15+10) or 3 s (5+5) after each opponent's move: too much, too little?
- Phone: is the clock easy to see while you think? Switch to another app and back: it should have stood still.
- **Checked**: the tests in headless Chromium (desktop and an emulated phone); nothing live yet.

### Practice: move feedback off by default, and the review reworked (§5.57, 2026-10-09 and 2026-10-07)
- A practice game from a position: no classification under the moves or in the feedback line while
  playing; tick "Move feedback" under the moves and they appear (the last move's word, the symbols),
  untick and they go; the setting is remembered on the device. The review at the end is unchanged.
- Desktop, then phone: a practice game's review (end one, or reopen one from Games' history). The
  eval bar beside the board, the classification badge on the move's square, ◀ ▶ (← →) through the
  whole game; a key move's card: Show best (arrows), Show line and Show refutation (each a line to
  step with ← → or ‹ ›, a move on the board branches it), ↺ Retry and its result card. Are the
  real Stockfish lines' waits acceptable on the phone, and is the layout what you wanted?
- **Checked**: the practice e2e (desktop and emulated phone), with a scripted engine for the
  review.

### Practice from a repertoire position, and tactics after a game (§6 items 2, 3)
- §6 item 2 (phone, then desktop): a practice game from an opening position of your repertoire
  ("Practise from here" on an early move): a move off the repertoire taken back (the study move
  named), the Hint, Ignore for this game; a premove while the opponent thinks; on the phone, switch to
  another app for a while and come back (or reload): "Game in progress", Resume; Stop & review: the
  corrected deviation in the key moves.
- §6 item 3 (desktop, then phone): a practice game with a tactic in it (an opponent's blunder you
  punish, or miss): after Stop & review, "Scanning for tactics…" then the list; Try, Save (then the
  tactic in the game cards), Discard. Whether it finds what mistake-lab's would, and how long the scan
  takes on the phone.

### Voice, the checklist beside mistake-lab's, a practice game (§5.57, §5.62, §5.63)
- §5.63 (phone): voice in a practice game (🎙 Voice under the moves; Chrome asks for the
  microphone once): moves said as mistake-lab taught them ("knight f3", "egg four", "castle"), the
  opponent's moves spoken, Confirm moves with yes and no; with a Bluetooth headset, whether it
  stays awake between moves; how often a move is misheard beside mistake-lab.
- §5.62 (desktop): Repertoire check → Variation checklist for a real study (with the Lichess login),
  beside mistake-lab's for the same study, lines and plies: the same lines in the same order (the
  explorer's numbers move a little with time), the time it takes; a line drilled at Easy (the
  lead-up, the game, Claim victory) and checked off, on the other device after a sync (the list is
  made on each device; the results and the lines taken out are synced).
- §5.57 (desktop, then phone): a practice game ("Practise from here" on a game's move, "Play on"
  after a mistake answered, "Practise" on the analysis board) with the Lichess login: the
  opponent's moves (the line under the board says DB, Maia or Stockfish) and whether they feel like
  mistake-lab's; Stop & review after five moves: the accuracy, the key moves, Retry, Show the line,
  Save as a mistake; the game in the Games list after a reload, and on the other device after a
  sync. An advantage card in the game cards: the drill, Claim victory at +10, and its grade. On the
  phone: the waits while each move is judged (Stockfish in the background).

## 8. Endgames

### One colour (§5.195, 2026-11-16)
- On the Endgames page, under "Focus on mistakes": Play · Both colours · White · Black. With one
  colour: only its endgames in all three sections (built-in, repertoire, course), each Next stays
  on it, and the home's "Endgames · n due" counts only it. Both again brings everything back.
- **Checked**: Playwright (desktop and emulated phone); nothing live yet.

### A course drill's own goal (§5.193, 2026-11-16)
- A course drill held for a draw: "Change the goal" under the task line, set to fewer moves (say 5);
  does the drill start again with "held 0 of 5", and does holding 5 moves count as solved? A win:
  are the ends offered the right ones for the position, and does Mate play on past a queened pawn?
- On a second device after a sync: the list shows "· your goal" and the drill the chosen goal;
  "The course's own" puts it back on both.
- Checked: unit tests and the endgames spec (desktop and emulated phone). Not on a device, not with
  the real course.

### The endgames' defence: the course's replies, and three fixes (§5.185, 2026-11-15)
- A course drill whose chapter goes on after your first move (the Silman king-and-pawn race,
  2.g5): the opponent now plays the course's replies (there, 2…Kb6, the author's), a line under the
  board says so, until you solve a try against them; then Maia's, varied. Does it stay on the
  author's line through "Again" after a miss, and switch to Maia once solved? A course with
  variations: does a variation's own reply come when you play its move?
- Maia alone, without the course: in that race (no course replies, or after solving), is 2…f6 gone
  (it drops a pawn) in favour of Kd6? Test 2 of Part 4 (hold 15 moves): no more 7.b5+ (0.6%, it
  lost the draw for White); 7.gxh5 instead, and the drill held to its end.
- Silman Part 5's "King and Two Healthy Pawns vs. Lone King 8": 4.a8=Q+ no longer ends the drill
  while Black can take the queen; after 4…Kxa8 you must still find 5.Kc6.
- **Checked**: the f6 and b5+ positions with the real Maia and Lc0 networks under Node (both now
  pick Maia's top move, Kd6 and gxh5); unit tests (the exchange count, the veto's best, the push
  floor, the author's replies and when they stop, the queen that can be taken); Playwright's
  endgames spec (the course's reply played and the line shown). **Not** the app on a device, and
  not the owner's real course chapters.

### An endgame's moves judged by the tablebase (PLAN.md §5.187, 2026-11-15)
- Online, "Take the opposition": play Kd2. The slip should come quickly, with "The tablebase's
  verdict, with best play: a win before the move, a draw after it." under it.
- The bishop and knight's mate, or two bishops': moves that keep the mate but that Stockfish
  scores low are no longer at risk of being called slips; a hung piece still is. Does any move
  get stopped that shouldn't, or pass that shouldn't?
- A repertoire or course endgame with more than seven pieces: judged by Stockfish as before, and
  from the move the eighth piece leaves the board by the tablebase. Any oddity at that change?
- Offline (flight mode): everything as before, Stockfish alone, with no wait.
- **Checked**: the real tablebase from headless Chromium (answers, CORS, 0.2 to 0.7 s); the judge
  with a fake tablebase and a fake Stockfish. Not the two real ones together.

### Focus on mistakes (§5.180, 2026-11-15)
- Endgames → tick "Focus on mistakes" in the top card: only the endgames with a ✗ among their last
  five tries are listed, in the built-in groups, "From your repertoire" and "From your courses"
  (with the real course: do the group rows and their counts read right?). Does the checkbox's long
  line read well on the phone?
- "Next mistake: …", play it, then "Next mistake" at the end: it should walk round the mistakes, the
  ones missed last time first, whether or not they are due.
- Is "missed in one of the last five tries" the right rule (five solves running take one off), or
  should it be every endgame ever missed, or only those missed last time?
- The home's "Endgames · n due" doesn't change with it: is that right?

### Course only, and the course's groups as rows (§5.179, 2026-11-15)
- Endgames → "From your courses": the groups are rows now (name, size, a bar of solved, due and
  new, the counts). With Silman's nine long group names, do they read well on the phone and the
  desktop? Is the bar worth its place?
- Tick "Course only": the built-in groups and "From your repertoire" go, the top card says so. Home:
  "Endgames · n due" and Today count the course's drills alone, and Next opens a course drill.
- "Show everything" (or untick): all back, the built-in ones that came due meanwhile due.
- It is kept per device: is that right, or should the phone follow the desktop?

### From your courses (§5.175, 2026-11-14)
- Import the Silman PGN as a reference study (Import, kind "reference"), then Endgames → "From your
  courses" → "Score the course (326)": watch the progress ("Scoring: n of 326 chapters · m drills").
  How long does it take on the desktop, and on the phone? Stop it part way and press it again: it
  should take up where it left off. Roughly: 230 drills from the chapters as they are, about 25
  more as mates, some more where the course's first move is played for you, the rest "without a goal".
- Play a few from different parts: a Part 1 mate (win by mate), a king-and-pawn ending (a pawn
  queened), a Class C or D rook ending (hold, or win), and one whose chapter starts with the weaker
  side's move (the source line says "the course's first move, …, is played for you": do you have
  the stronger side, and is the position one worth playing?). Do the goals feel right: a win that
  ends too soon or never, a draw that is really lost, a position where the stronger side's goal is
  mate in 40 moves? Say which chapters, so the bands can be tuned.
- **Whose first move (2026-11-14, after your report)**: press "Score the course" again (the old
  scores are dropped; about twice the time, a second search a chapter). Then "The Deep" chapter with
  1.g4??: is it Black's drill, after the move, with "The course's first move, g4??, is a mistake and is
  played for your opponent: you punish it as Black"? Look through the list for any drill whose side is
  wrong the other way (a chapter where you teach the side to move but get the other), and any chapter
  now "without a goal" that you expected (its reason names the first move). Say which, so the 150 cp
  swing can be tuned. The opponent's move is not shown on the board before your turn; say if you want it.
- **Synced across devices (2026-11-14, after your request)**: on the device where you have already
  scored the course, open the app once: its scores are carried into the data repo (the sync chip
  shows a batch of changes, ~330). On a second device (after it syncs) Endgames → "From your
  courses" should show the same drills, with **no** "Score the course" button (only for chapters
  no device has scored). Then check: a drill removed on one device is gone on the other after a sync
  (and "Put the n removed back" restores it on both); a drill missed or passed on one is due or
  spaced on the other (a try is a `practice` event: it was synced already); and the old per-device
  "Score the course" is not offered again on the first device. Two devices removing and restoring at
  nearly the same time: the later one wins. **Checked**: unit tests, and e2e with two emulated
  devices on a fake GitHub (scores, a removal, a missed try and a restore across them; a device's
  older local scores carried into the log); **not** on a real course or your devices.

- **Whose side, second look (2026-11-14, after your report: the side of the move that ends the line)**:
  press "Score the course" again (every older score is dropped). Then check: "Bishop and Two Pawns 2"
  (White starts, Black ends, "Black draws by giving up his Bishop") should be Black's drill, after
  1.Bg6, with "The course ends on Black's move, so it teaches Black"; "Bishop and Wrong Colored
  Rook-Pawn vs. Lone King 3" also Black's. Look through the list for any drill whose side is still wrong
  (say which chapter and what the text says), and for chapters now "without a goal" that you wanted: the
  reasons name the side the line ends on (about ten: the saving tricks Stockfish rates as lost at depth
  14, and winners' lines that end on the lone king's move). A mark on the first move (`?` `??` `!` `!!`)
  decides before the last move does.
- Part 8 (master-game fragments) and Part 9 (tactics): are they sensible as drills, or would you rather
  they were left out? (Remove takes one off; a study-level exclude isn't built.)
- Under the board, "The course's text": folded during the try, open when it is over. Is it the right
  text in the right order? The chapter's own link opens the study at the chapter.
- The groups: do the chips (Part n: …) read well, and is "Next due / Next new" within a group what you
  want?
- The informational variations: in the chapter view and the Read view, are the "(Or …)", "(Not …)"
  and "(The quicker …)" lines clickable now, and do they start from the right position? A remark that
  just names a move ("Black resigns after 5.Nf3") must stay text. Say where either goes wrong.
- A plan card (game cards): Show plan → the comment's lines clickable, the board previewing them.
- Playing through the course and deciding which are too easy: "Remove from the list" under the board
  (during the try or after it) takes the drill off and opens the next one, with an Undo note. Does
  it feel right to remove one mid-try (the try isn't counted), and is the next drill the one you
  expect? Back after a removal lands on the list.
- **Checked**: the rules, the scoring, the flipped chapter, the groups and the text by unit tests;
  the page and a drill by Playwright on desktop and the emulated phone, with a small synthetic
  course and the fake Stockfish. Not the real export, not Stockfish at depth 16/18 on real chapters,
  not Maia in these positions, not on your devices.

### A varied defence, and Maia alone (§5.174, 2026-11-14)
- Any endgame with Maia on the device (King in front of the pawn is quick): solve it, then Again:
  where Maia has a second likely reply (15% or more), the defence now tries the one you haven't met
  (King in front: 1.Kd5 Ke7 the first time, Ke8 the next). Over a few tries, do you meet new
  defences, and are they still moves a strong player would play?
- Miss one (a slip, a hint, or Restart): the next try plays the same defence again, so you can put
  it right. Is that what you want after a miss, or would you rather it varied then too?
- Endgames list → "Maia alone": the reply comes at once (no Stockfish search for it). Is the wait
  between moves now short enough on the phone? Does the defence ever let you off cheaply (a piece
  hung, a stalemate, the pawn given away)? Say where, with the position.
- **Checked**: the order, the memory and the board-only checks by unit tests; the page by
  Playwright on desktop and the emulated phone with the real Maia and a fake Stockfish (Ke7 again
  after Restart, Ke8 after an unfinished try, Maia alone with no search of its moves after a
  reload). Not on your devices.

### Premoves in every kind of practice (§5.173, 2026-11-13)
- Phone, then desktop: an endgame (Breakthrough is a good one): while Stockfish thinks, premove your
  next move (tap the piece, tap the square: both marked); tap an empty square and it is gone; set it
  again and it is played the moment the answer lands. One the answer makes illegal (a pawn it
  captures) just disappears. A pawn premoved to the last rank becomes a queen.
- The same in a practice game from a position, an advantage drill and a checklist drill (its lead-up
  too: premove your next prep move while the opponent's line move comes). Does a premove ever get
  lost or played when you didn't expect it?
- **Checked**: the endgame and checklist e2e (desktop and emulated phone), the practice e2e's premove.

### More endgames (§5.150, 2026-11-02)
- Home → Endgames: 23 positions in six groups, two of them new (Rook against a pawn or a minor
  piece; Minor pieces). On the phone the page is long now: is it still easy to find one, or would
  the groups be better folded, or with their own "Next"?
- Play the new ones (the square of the pawn, the rook's pawn, Vancura, rook against a pawn, knight
  and bishop against the rook, the wrong bishop, knight against a pawn, opposite bishops, queen
  against a rook's and a bishop's pawn): is the first move the decision the title promises, and
  does the method read right? Is any good move stopped as a slip? Say which, with the position.
- The two bishops' and the bishop and knight's mates are judged on their own line (+1.00 and
  +0.50, Stockfish scoring them about +2.4 and +1.6): a hung bishop or knight is stopped, a slow
  move isn't. The bishop and knight takes up to about 30 moves from this start; past 30 moves
  without a capture the fifty-move count shows. Does Maia defend them the way a person would
  (running for the wrong corner)?
- Rook against a pawn: won when the pawn falls, "The pawn has fallen: the rest is a rook mate."
- **Checked**: every start's first moves at depths 16 and 18 and play-outs with the app's judge
  and opponent under Node (Stockfish 18 lite, Maia 3; `scripts/endgame-check.ts`, PLAN.md §5.150),
  the pages by unit tests and Playwright with a fake engine (desktop and emulated phone), a
  screenshot of the list in headless Chromium. Not on your devices, not with the real engine in
  the browser.

### Repertoire endgames (§5.149, 2026-11-01)
- Endgames → From your repertoire → Gather from your repertoire (needs the Lichess login the
  storm's gather uses). It walks every line end's named games: how long does it take on the
  desktop and on the phone, and how many does it keep? Is the progress line clear?
- The list by category: are the categories the right ones, and are the positions ones worth
  drilling (an endgame you'd recognise from your openings, not a random late-game mess)? Say
  which are not, with the position: the condition (four pieces at most, a pawn, the first quiet
  moment with you to move) and the goal's bands (+3 a win, −1 to +1.5 a draw) can move.
- Play a few of each goal: a win ends when a pawn queens or you're 5 points up: is that the
  right moment to call it won? A draw is held for 15 moves: enough?
- Is the source under the board (chapter, line, players, moves after your line's end, the game's
  link) useful? Remove, the category chips, Next within the category.
- Gather more: older games (4 months back each time a gather finishes): does it keep finding new
  ones? On a second device the list is empty until it gathers too, but the tries made on the first
  show once it has the same positions.
- **Checked**: the condition, categories, walk and goal by unit tests and over 17 fixture games
  with Stockfish 18 lite under Node; the page by Playwright with a fake explorer, game export and
  engine (desktop and emulated phone). Not against the real explorer, not on your devices.

### Endgames defended by Maia, and a draw's attacker pushing on (§5.147, §5.148, 2026-11-01)
- Home → Endgames without Maia on the device: the list says "The opponent: Stockfish alone…" with
  Get Maia…. Download it there (about 60 MB, on Wi-Fi): the note says Maia 2600 defends now. Does
  the explanation read right?
- Play the ones where the test felt too easy (the king-and-pawn endings, Philidor, the rook mate):
  does the defence now put up the resistance a strong player would, the tricky moves included?
  Is any defending move silly (a piece hung, a stalemate that ends the drill)? Say which, with the
  position: Stockfish should have vetoed it.
- On the phone: is the answer still quick ("Maia is thinking…")? The first answer of a try may
  wait a moment for Maia to load.
- Philidor (§5.148): after five moves held, the pawn comes to e6 when it is safe; then the rook
  goes behind and checks. Does the drill now cover the whole method? "Hold with the opposition":
  the pawn walks on after four moves. Is a third of the drill the right moment, or should the push
  come earlier or later? Does the attacker still ever repeat moves until a threefold repetition?
- **Checked**: the measurement under Node (Stockfish 18 lite, Maia 3, Lc0; PLAN.md §5.147's
  table), the pick by unit tests, the page by Playwright on desktop and the emulated phone with
  the real Maia in Chromium and a fake Stockfish. Not on your devices, and not with the real
  Stockfish in the browser.

### Endgames (§5.145, §5.146, 2026-10-31)
- Home → Endgames: the list's small boards (§5.150 has the groups now). On the phone and the
  desktop: are the small boards readable?
- Play a few, including one you know well: does Stockfish defend (and, in Philidor and "Hold with
  the opposition", attack) the way you'd expect? Since §5.146 Stockfish answers at once and your
  moves are checked in the background: on the phone, is the answer quick now? At the end the game
  waits for the checks still out ("Checking your moves…"): is that wait short?
- Throw a win away and play on quickly (e.g. Kd2 in "Take the opposition", then another move
  before anything happens): the game stops back on Kd2 ("Found after you had played on…"), the
  later moves dimmed; Take back goes to before Kd2. Is it clear which move was the mistake? If a
  game finishes after a slip, the end names it ("the first slip was 1.Kd2 (1.Ke3 kept the win)").
- Throw a win away on purpose (e.g. Kd2 in "Take the opposition"): the game stops with "Kd2 lets
  the win slip", Take back, "Show a move that keeps it" (its arrow), Play on. Is any good move ever
  stopped as a slip? Say which, with the position: the line is +2 (a win) or −2 (a draw) on
  Stockfish's search, and the drills were played out against it here without a false stop.
- What counts: the first slip, a hint (H) or Restart counts the try as missed; reached cleanly,
  "Solved first time", back in 1, 3, 7, 14, 30, 60 days. Is that spacing right for endgames?
  After a sync, the other device's list shows the same standing.
- The rook mate is long: past 30 moves without a capture or a pawn move the fifty-move count
  shows; a win the rule would draw is stopped as a slip ("the fifty-move rule comes first").
- **Checked**: the positions and the judge by Stockfish 18 lite under Node (every first move, and
  each drill played out with the app's own judge), the pages by unit tests and Playwright with a
  fake engine (desktop and emulated phone), screenshots in headless Chromium. Not on your devices,
  and not with the real engine in the browser.

## 9. Ideas

### Idea cards: the explanation on the back, rule cards, the size by coverage (§5.246, 2026-12-03)
- **The explanation on the back**: train any idea deck (Train mode) and answer a card with the right
  move. The board stays at your move, and the explanation now stands above the move's comments, at
  every move of the line, with the card's arrows still drawn at your move. The same after Show, and
  on a new card shown first (Read mode). On the phone held upright it is just under the card's name
  and question, below the board and Next: is it close enough, or should it come first under the
  board? Held sideways it is beside the board.
- **The Read view of a deck chapter** (the chapter's ⋯ → Read, or a line read from training): the
  explanation stays on top as you step through the moves.
- **Rule cards**, once a deck is rebuilt in the new format (the Scandi Gambit deck is next): each
  rule of thumb is a card asked like the others. On its back: "Rule of thumb n: …", the
  explanation, and its lines written from move 1. Tap a move of a line: the board shows that
  position of your repertoire (where the rule holds, where it gives way); Back returns. A card that
  applies or breaks a rule shows "The rule n: …" on its back with "Its card", which opens the rule's
  chapter. Do the positions stick better than the old "0." text chapters? Is the rule's line on
  the back enough, or should the rule show elsewhere too (on the home, in a list of the deck's
  rules)?
- **The size**: the rebuilt deck will be bigger, with a card for every relevant decision (2% of
  games or more, or 0.5% or more where Maia misses the move). Remove the cards you find
  unnecessary (the card's Remove the card, or delete the chapter) and say which, so the rule can
  be tuned.
- Old decks are unchanged: their "0." overview chapters still read and make no card.
- **Checked**: unit tests (the core's rule cards and lines from move 1; the check's rule cards,
  their lines, the rule exemption with Stockfish at depth 8, the coverage on a synthetic French
  Advance repertoire); Playwright on a desktop and an emulated Pixel 7 (both ways onto the back,
  a rule card's line previewed, the rule on a card that names it, the Read view); headless
  screenshots of the back on a desktop, a Pixel 7 upright and held sideways (915×412); `cv.ts
  check` on the test deck at depth 18 with Maia 2000/2200. Not on a device.

### Model games: the plans and goals from a position (§5.141, 2026-10-31)
- Read the pilot summary (`plans-Scandi_gambit_accepted_-_Early_d3.md`, sent in the session): is it
  the right length and depth, are the sections the ones you want, and are the rules of thumb ones
  you would use at the board? Say what to add or drop; the skill's format follows.
- Give the skill another position's model games, ideally with Lc0 as White, and check that the
  report reads it (the side, the end of prep, the evals) without help.
- Do you want the plans trainable? The skill offers an idea deck from the games (cards at the
  turning points and the rare moves); say if that should be the default.
- **Checked**: unit tests (hand-made games in the generator's format) and a pilot on
  `modelgames_Scandi_gambit_accepted_-_Early_d3.pgn` (50 games) in the cloud container, with the
  vendored lite Stockfish and Maia under Node. Nothing in the app changes.

### On a phone, an idea card's buttons under the board (§5.133, 2026-10-27)
- Idea cards: on a card's back, Ask me, the four grades (on one row) and Next under the board's
  step buttons. Is the board still big enough above them?
- **Checked**: Playwright on an emulated Pixel 7; not on a device.

### Idea cards ask decisions: the remade decks (§5.128, 2026-10-24)
- Train any idea deck on the phone: while a card asks, its counter reads "6 of 34 · new" with no
  kind ("break", "placement"); the kind shows on the back.
- Deck 1 (Benoni gambit accepted) is remade under the new rules: 12 cards, 7 rules, in the
  testing data repo and sent as a file. Delete the old study first (or import beside it), import
  the file as a reference study, then ☰ → Make idea cards: 12 cards (the two "0." chapters are
  read, not trained). Train it in Train mode so no answer is shown first. Is each card a move you
  could really miss, and is "What do we play, and why?" enough of a question, or do some cards
  need a narrower one? Are 12 cards and 7 rules the right size? Cards 4b, 5, 6 and 7 sit at about
  3% of games: worth a card, or rules only?
- Deck 2 (Benko gambit) is remade the same way: 13 cards, 7 rules (27 cards before), in the
  testing data repo and sent as a file. Delete the old Benko ideas study first (or import beside
  it), import the file as a reference study, then ☰ → Make idea cards: 13 cards. Train it in Train
  mode. Is the 13th card (6., 9. Nf3 …Rb8 in the 5. b6 line, 3% of games) worth keeping over a
  rule? Are the move-order cards (2: 5. bxa6, 7b: 5. e3), where the other natural move is about
  as good, real lessons, or do they feel like guessing the author's choice? Does the rule "castle
  before taking on a6 once e4 is in" read clearly against card 3?
- Deck 4 (Anti-c3 deep) was trained on 2026-10-25 and its lesson taken into the skill (§5.128,
  "One card per stretch of a line"); decks 3 and 5 wait for your word.

### Opening ideas: the second deck (§5.128, 2026-10-20)
- The owner read the first deck and set three rules: the repertoire is right, Maia at 2000 or
  more, development first. The skill and its tools keep them now (the check against the
  repertoire, the development map). The second Scandinavian Gambit deck was sent in the chat
  (`scandi-gambit-ideas.pgn`, never in the repo): pieces and pawns only, 23 chapters.
- Import it as a study, then ☰ → Make idea cards: 21 cards (the two "0." chapters are read, not
  trained). Read chapter 0 first: is "where does this piece go, and when" clear for each piece,
  e.g. the f8-bishop's d6 / c5 / e7? Then train a few cards.
- Say whether a card's rule is wrong for the repertoire (it takes the repertoire's moves as right),
  and whether the two gaps should get cards: the 4.Bb5 e5 5.Bxc6+ bxc6 structure, and when we
  castle. About a third of the cards are at rare positions (under 1.5% of games): keep them or
  cut them?

### Idea cards (§5.128, 2026-10-20)
- With the pilot deck imported: open any of its chapters → ☰ → "Make idea cards". The home's
  study card should show "0 due · 5 new" (the daily limit, Training settings → New idea cards a
  day) and a Train button.
- Train. A new card opens on its answer: explanation, arrows, the line (▶ steps, ▶▶ plays it),
  and the other moves as clickable lines. Press "Ask me", then answer with a move:
  - the card's move or a `!` move beside it is right (Good);
  - a side line's move shows its comment (Again);
  - any other move is just not the answer.
  Or press Show and grade it yourself. Is the question clear without the chapter's name, which is
  hidden until the answer?
- Train (the switch beside the title, Read | Train): every card is asked at once, new ones too,
  with no answer shown first. Switch it on the first new card: it should be asked at once. The
  choice stays on the device. Is Read still the right default? (Since §5.247 the switch reads
  "Guess first | Show first" and Guess first is the default: see below.)
- A card missed comes back at the session's end, not graded. Is that welcome, or should it wait
  for another day?
- Is 5 new idea cards a day the right default? On the phone, is the answer screen too long
  (grades below the line and its side lines)?
- **Checked**: the tests only (desktop and an emulated phone), on a small test deck.

## 10. Progress

### The days trained over 26 weeks (§5.168, 2026-11-12)
- On Progress, under "Last 14 days": does the calendar show your real habit (the weeks you know
  you missed, the busy days darkest)? Are "days in a row" and "the longest run" what you'd count
  yourself? Before training on a day it should say "up to yesterday".
- On the phone: do the 26 columns fit with no sideways scroll, and is a square easy enough to
  tap (the day is then said under the calendar)? On a desktop, hover a square for the same.
- Is an empty day too faint or too strong in your theme, and can the three shades of a day
  trained be told apart?
- **Checked**: unit tests (the runs, the shades, local midnights and the days the clocks change);
  Playwright on a desktop and an emulated phone, at 360px too, and with the device in Stockholm;
  headless screenshots in Forest and Paper at four sizes. Nothing on a real device.

### Empty charts, and the weekday (§5.158, 2026-11-10)
- Progress's charts say "nothing due" or "no training" in a line instead of empty bars, and each
  day carries its weekday's letter.
- **Checked**: Playwright (desktop and emulated phone); nothing live yet.

### The progress page (§5.122, 2026-10-18)
- Open Progress from the training card (its line of links, before the mistakes). On your real
  history: does "right" sit near "the scheduler expected", and is the verdict believable? Are the
  weakest chapters and the moves missed again and again the ones you'd name yourself? Does the
  forecast's next few days match what the training card shows as each day comes?
- Say what you'd want on it that isn't there, or what you never look at. Opening it on the phone
  should feel instant; say if it doesn't.

## 11. Import and share

### Share to Repworks, and .pgn files opened with it (§5.159, 2026-11-10)
- **Share to Repworks**, on the Android phone with the app installed (it may need reinstalling,
  or a day, to pick up the new manifest):
  - In the Lichess app, open a study and Share → Repworks: Import opens and fetches it.
  - In a file manager, share a .pgn → Repworks: Import opens on its chapters.
  - Share a plain web page: Import says there is nothing to import in it.
- **.pgn files on the desktop**: with the app installed from Chrome or Edge, right-click a .pgn →
  Open with → Repworks (the first time, Chrome asks to allow it). Import opens on its chapters.
- **Checked**: unit tests, and Playwright (desktop and emulated phone; a share POSTed through the
  service worker as Android sends it); nothing live yet. Not a real share sheet, not a real file
  opened from the desktop.

### A new chapter from a FEN or from PGN (§5.76)
- Phone and desktop: in a study, + New chapter → From PGN → pick a `.pgn` file (one of the
  owner's exports with several games): a chapter per game, named as expected? Then paste a PGN,
  and From FEN with a position copied from Lichess. Does the file picker open the phone's files?

(The Qchess and Lichess imports were reported working on 2026-10-06 and 2026-10-07, Phase 0.
Export PGN and Copy branch are under 2, Studies.)

## 12. Settings and sync

### A first sync skips the audit's notes (§5.279 with §5.277, 2026-12-11)
- On the tablet (or any device with no local data): reload the app so it updates, then Sync now. Does it get a
  base ("Base commit" in Debug no longer "none yet") in about a minute, with roughly 8 GraphQL requests and a few
  blob reads in the request list, not ~60+? Before, it had to download all 6,128 files (143 MB).
- After it, open a study, train, and look at the checklist, review lists and idea cards: everything as on your PC?
- On a device that already synced (the PC, the phone), a sync goes on as before, and the space the old notes took is
  given back (nothing to see, unless a storage figure in Settings drops).
- **Checked**: unit tests (all three remote kinds: a first sync asks for none of the notes' blobs, a commit after
  it keeps them on the branch, a session's later change to them is not downloaded) and the e2e sync spec; the
  file counts from his data repo's tree on GitHub; not on a device.

### What a day's new moves will cost (§5.170, 2026-11-12)
- Training settings (⚙ on the training card): under "New moves a day" a line says the reviews a
  day in two weeks and the day the moves left are learned. Type other numbers: does it change as
  you type, and is the date the one you'd work out (moves left ÷ moves a day)?
- Is "about r reviews a day in two weeks" believable against what your days hold now? Note the
  figure, keep the limit for two weeks, and compare: it counts every answer as right, so the
  real days should run somewhat over it.
- **Checked**: unit tests on a made-up repertoire of sixty moves; Playwright on a desktop and an
  emulated phone; headless screenshots in Forest and Paper. Not against real training.

### Sounds, Settings apart from Debug, the dark themes (§5.159, 2026-11-10)
- **Sounds**: Settings → Sounds (off until ticked). Then:
  - a move and a capture each make a short knock, the capture lower;
  - a wrong move in training a low buzz, with a short vibration on the phone;
  - the best move found in the storm or the game cards two rising notes.

  Too loud, too quiet, or wrong on the phone? (iOS doesn't vibrate.)
- **Settings and Debug** are now two panels on the home. Is everything you use in Settings, and
  is Debug what you'd rather not see daily?
- **The dark themes**: the move shown (white on green in Forest), Slate's grey text and blue
  buttons, and the explorer's tab shown in Mist, Grove and Fjord are a shade darker or lighter.
  They now pass 4.5:1. Say if any looks off.
- **Checked**: unit tests (six text and background pairs at 4.5:1 in every theme), Playwright
  (desktop and emulated phone; the sounds counted from the oscillators started and the vibrations
  asked) and an accessibility scan of six pages in every theme; nothing live yet. Not sound out of
  a speaker.

### The light theme readable (§5.156, 2026-11-07)
- Settings → Theme → Paper, on the phone. Check these read clearly, dark on light:
  - the training screen's Show and grade, Read, Analyse and Stop;
  - the line list (Show lines), its chapters and its lines;
  - the Games filters (bullet, blitz…) and Hide;
  - an endgame's Hint and Restart.

  Turn the network off: the "offline" chip in the top bar is amber on a light pill. Back on
  Forest, the secondary buttons are a shade dimmer than before, the same as the Storm and Games
  buttons beside them: say if you'd rather have them brighter.
- **Checked**: the tests, screenshots in headless Chromium (desktop, an emulated Pixel 7 and a
  360-wide phone) and an accessibility scan of every theme; nothing live yet.

### Themes, and the themes side by side (§5.86)
- Phone and desktop: Settings → Theme. Each theme should be readable everywhere
  (study, training, storm, games, dialogs), with the phone's bar colour matching the top bar.
- "Compare the themes": the frames follow each other as you open screens and step through a
  line; on the phone the row scrolls sideways. Which themes, or which parts of them,
  are worth keeping or mixing?
- Mist, Grove and Fjord (added from the design canvas): on the phone, long sessions in study and
  training. Is the current move easy to find, the board's flat colours right with the pieces, and
  the phone's bar colour matching the top bar?

### The sync status in the footer (§5.92)
- The sync status in the footer's right: quiet while synced; offline (DevTools) it turns amber.
  Noticeable enough when something is wrong?

### Stockfish 19 as an option (§5.75)
- Phone, then desktop: Engine settings → Version → Stockfish 19, Save; the bar reads SF19 and the
  lines come. Is it stable on the phone over a few minutes (no restarts, no "failed"), and are its
  speed and lines comparable to 18's? With 2+ threads on the desktop: SF19 ×2.
- A storm, a practice game and its review with 19 chosen run as with 18.

### The sync after a long editing session (2026-10-07)
- The sync after a long editing session on the phone: GitHub's "Something went wrong while
  executing your query" (2026-10-07) should no longer show; the commit goes through REST instead.
  The chip's request counts (Debug) show REST writes when it happened.

### The engines' downloads, and threads (§5.29, §5.36, Phase 3)
- §5.29: the engines' downloads from the deployed site (desktop and phone): Settings → Engines on
  this device: Stockfish (7.3 MB) and Maia (59.9 MB, on Wi-Fi) downloaded, the time each took,
  then both still "stored" after a reload with the network off; Delete.
- §5.36: threads on the desktop (Engine settings → Threads 2 or 4, then the reload it offers):
  "SF18 ×4" and its speed against one thread at the same position; then, with threads on, the
  Lichess login (log out and in again), a sync, the explorer and Maia, all as before; the
  installed app on the phone with 2 threads (whether Android keeps it isolated after a reload).

## 13. The spike and installation

### A phone held sideways, long names, the page's title (§5.164, 2026-11-11)
- **Turn the phone on its side** on a study, the analysis board, training, show and grade, the
  storm (a card and its review), a game card, a practice game and its review, an endgame, a
  checklist's drill, an idea card and Read:
  - the board whole at the left, as tall as the screen; nothing under it;
  - beside it, in one column that scrolls: ←, Home, the page's name, the line that answers a move
    (a wrong move's "try again", the storm's verdict), the buttons, then the rest;
  - on a study the move buttons come first, then the engines, the notation and the explorer;
  - the sync status at the column's end (scroll down), not in a top bar;
  - **the notch's side**: is the board clear of the camera's cut-out with the phone turned either
    way? Does the page still fit when Chrome's bars show and hide (in the browser, not installed)?
  - the study's ☰ menu scrolls to Export PGN and Study settings;
  - turned upright again, the page is as it was.
- The home and the pages of lists keep their upright layout on their side. Should any of them
  change?
- A game card's **note** dialog is taller than the screen sideways (its board, the words and the
  buttons): it scrolls inside the dialog. Say if it should be laid out for it.
- The storm, practice and the engine panel **with the phone on its side** use the phone's depths
  and hash (they used the desktop's: the phone was taken for one by its width).
- **Long names**: on the phone, the storm's Study and Chapter dropdowns with your real course
  names, the storm's table of studies, a study's head: no page scrolls sideways.
- **The page's title**: the desktop's tabs and the installed app's window name the screen ("6. Bg5
  · Najdorf · Repworks", "Training · Najdorf · Repworks"); the browser's history (hold ←) reads as
  a list of places.
- **Checked**: Playwright on a desktop window and an emulated Pixel 7 at 915×412, 740×360 and
  640×330, with touch (the board's box, the controls beside it, a move by a tap, the menu, the
  engine's hash, the titles, long names); eleven of the other browser tests run at 915×412 and
  their screens read from the traces. Nothing on a real phone.

### Shortcuts on the icon, and "?" for the keys (§5.158, 2026-11-10)
- **Shortcuts on the installed app's icon**: long-press the Repworks icon on the phone (and
  right-click it in the desktop's taskbar or dock): Train, Storm, Games and Endgames. The app may
  need reinstalling, or a day, before the phone picks up the new manifest.
- **"?" on the desktop** lists the screen's keys (training, show and grade, the storm, game cards,
  a study, Read, idea cards, endgames, practice). Escape closes it without stopping a session.
- **Checked**: Playwright (desktop and emulated phone; the four shortcuts in the manifest Chrome
  reads); nothing live yet.

### The blank page after a reload (2026-10-10)
Reported by the owner on 2026-10-10 (build `57ed03b`, phone): sometimes after a reload the page
stays empty below the top bar, and seemed to need a reinstall. Read from the screenshot: no error
banner, no sync chip, so the start never got past the local database (opened, then the device
read): the screen waits for it and drew nothing meanwhile. Not reproduced here; a guess is that
the browser still held the database for the page before the reload.

- When it happens again, after 4 s the page now says "Still starting: waiting for <step> (N s)"
  with Reload; report the step and whether it ever goes on by itself. An error in the start now
  shows as a banner instead of a blank page: report its text.
- Instead of reinstalling, try closing the app fully (swipe it away from the recent apps) and
  opening it again; report whether that's enough.

### The blank page on the phone (2026-10-07)
Reported by the owner on 2026-10-07 (build `60622b0`): after the update the page was empty on the
phone, in the browser and the installed app. Reproduced by an e2e test (`test/e2e/guard.spec.ts`)
with a card whose due time is past what a JavaScript Date holds (a migrated state with a huge
`sched`): the debug panel's card table threw while drawing, and Preact left the page blank. Not
confirmed that this is the phone's own cause: its data can't be read from here.

- The home screen on the phone again. If any part of a screen still fails, it now shows
  "… failed to show" with the error in its place (Details has the stack): report that text.
- The sync after a long editing session is under 12, Settings and sync.

### ← and Home on every page (§5.97)
- The installed desktop app: open a line that's gone from the repertoire (or any page): ← and the
  house beside it are in the head; the house goes to the start page. On the phone the house is at
  the top bar's right.

### The desktop's frame (§5.92)
- On the desktop, in a browser tab: the top bar's name, the ← and Study/Train, and the footer
  keep to one centred column. Does it feel better than the window's edges? Is 1600px the right
  width, or should it be narrower?
- The installed app on the desktop: no top bar, and the window's title bar in the page's dark
  colour, not green (with any theme, Settings → Theme). Is the content's distance from it right?

### The spike (§4.2, Phase 0)
Nothing waits. The spike's desktop run was reported on 2026-10-06 (all steps passed), and its run
from the installed app on the phone on 2026-10-07 (build `4ad54ce`: every step passed, `persist()`
granted), with the Lichess OAuth flow on the phone and Phase 0's acceptance test. Its link stays in
every page's footer for a re-run whenever the owner wants one.

## Appendix: the change to q_extension for §5.25 (Repworks sessions can't push there)

`explorerdb serve` answers the extension, whose requests carry no page origin; a web page's need
CORS. This patch against q_extension `c26242f` makes the answers carry
`Access-Control-Allow-Origin` for `https://dubious-moves.github.io` (and any origin added through
`createServer`'s `o.origins`) and answers a preflight with 204 (with
`Access-Control-Allow-Private-Network`, for Chrome's older Private Network Access checks). Other
origins get the answers as before, without the header, so the browser keeps them from the page.
Checked by a Repworks session on a copy of q_extension: it applies with `git apply`,
q_extension's `node test/explorerdb.js` passes with it, and the patched server answered `/info`
and a preflight with the headers for that origin and without them for another. Apply it in
q_extension (or give it to a session with q_extension attached), then run
`node tools/explorerdb.mjs serve <index> --port 9337` and use `localhost:9337` in Repworks.

```diff
--- a/tools/explorerdb/server.mjs
+++ b/tools/explorerdb/server.mjs
@@ -13,11 +13,19 @@
  * (/info has the index's), and the popup's Test button shows it.
  *
  * Listens on 127.0.0.1 unless told otherwise, and answers GET only.
+ *
+ * Repworks (https://dubious-moves.github.io/repworks/) asks it from a web page, which needs
+ * CORS: an answer to an allowed origin carries Access-Control-Allow-Origin, and a preflight
+ * (OPTIONS, which Chrome's Private Network Access may send) is answered 204. The extension's
+ * own requests carry no page origin and need none of this.
  */
 
 import http from 'node:http';
 import { explorerAnswer } from './store.mjs';
 
+// The web pages allowed to read its answers; `o.origins` adds more (e.g. a local build).
+export var ORIGINS = ['https://dubious-moves.github.io'];
+
 // What /info says. `id` changes with every import, so caches can tell indexes apart.
 export function indexInfo(db) {
   var m = db.meta;
@@ -75,7 +83,19 @@
   var log = o.log || function () {};
   var seen = new Set();
   var served = 0;
+  var origins = ORIGINS.concat(o.origins || []);
   return http.createServer(function (req, res) {
+    var origin = req.headers.origin;
+    var cors = origin && origins.indexOf(origin) >= 0 ? { 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin' } : {};
+    if (req.method === 'OPTIONS' && cors['Access-Control-Allow-Origin']) {
+      res.writeHead(204, Object.assign({
+        'Access-Control-Allow-Methods': 'GET',
+        'Access-Control-Allow-Private-Network': 'true',
+        'Access-Control-Max-Age': '600'
+      }, cors));
+      res.end();
+      return;
+    }
     var r;
     if (req.method !== 'GET') r = { status: 405, body: { error: 'GET only' } };
     else {
@@ -85,7 +105,7 @@
     }
     served++;
     if (o.onServed) o.onServed(served);
-    res.writeHead(r.status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
+    res.writeHead(r.status, Object.assign({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, cors));
     res.end(JSON.stringify(r.body));
   });
 }
```

## 14. The Chessnut Move

Built before the board arrives (CHESSNUT.md, PLAN.md §5.153): nothing here can be checked until it
does. Start with the spike: its log decides what the later parts change (CHESSNUT.md §7).

### The Chessnut Move's spike page (CHESSNUT.md part (a), 2026-11-14)
- Nothing live yet; the simulated board only. When the board arrives: on the device that will drive
  it (Chrome, or Brave with brave://flags/#brave-web-bluetooth-api enabled), close Chessnut's app,
  open the footer's "board spike", and go through its steps 1–8. Copy the log and give it to any
  session: CHESSNUT.md §7 says what each answer changes.
- Worth noting as you go: whether Chrome on the phone asks for Location in the chooser; what the
  robot does with a hand on a piece in each Drive mode; where "Kings and pawns" puts the pieces it
  takes off; which ranks "Each code" lights, in what colour (the box under it goes into the log);
  and, with the page open, the link after the screen locks and after the board's own sleep.
- **Checked**: unit tests (the codec against Chessnut's byte vectors; the Bluetooth module against
  a simulated board in Node); Playwright on a desktop and an emulated phone with the simulated
  board (connect, a drive timed with a report on its way, the five setups, the lights' pattern, the
  pieces, a drop and Reconnect, Copy log; without Web Bluetooth, and Brave's flag). Nothing on a
  real board.

### One colour on the board (§5.195, 2026-11-16)
- With the board linked, a storm set and an endgame session with one colour chosen: the board
  should never turn round between positions. See 5 and 8 for the choice itself.

### The board's chip and dialog (CHESSNUT.md part (c), 2026-11-14)
- Connect from the ♞ chip (in the head on the phone, in the footer beside the sync status on a
  desktop); the battery; the dialog's small board follows the real board as you move pieces; Check
  the pieces. Turn the board off and on: "Reconnecting", then back.
- Worth noting as you go: whether the battery's percentage matches Chessnut's app; whether the
  small board shows the position at once on connecting (the board reports once when its reports
  start, then only on a change); Reset the pieces and Lights off; Disconnect, then Connect again
  without a reload; on a phone held sideways the board pages have no head, so the chip is in the
  footer there.
- **Checked**: unit tests (the link in the app against a fake board and clock: the mirror, the
  latest board mirrored winning, the review's delay, the lights, a drop and the reconnects, Reset
  the pieces, a stuck drive, a position the set can't make, Check the pieces, the settings);
  Playwright on a desktop and an emulated phone with the simulated board (the chip, the dialog, the
  settings kept after a reload, a drop and back, Disconnect, nothing picked, no chip without Web
  Bluetooth, Brave's flag). No screen uses the board yet. Nothing on a real board.

### Practice on the Chessnut Move (CHESSNUT.md part (d), 2026-11-14)
- Connect from the ♞ chip, then a practice game from a position, as White and as Black (the board
  turned to you): your moves by hand, the opponent's driven and lit blue; a move outside the
  repertoire put back and lit red; Take back; the hint's lights; Move feedback's colours. Does 0.6 s
  before a move is read feel right? Does 2 s before a wrong position is put back? (Both are in the
  dialog's settings.) Castle with the king first (moving the rook first says so once, under the
  game). An endgame and a checklist drill on the board too.
- Worth noting as you go: with "Say verdicts and the moves played for you" on (the dialog) and voice
  input off, the opponent's moves are said, and the study move after one put back; a hand on the
  board during the opponent's turn is put back after 2 s; a capture made by hand (the captured piece
  off first, then yours on its square) is read as one move; a promotion with the spare queen; the
  board at the game's end stays as it is (Reset the pieces in the dialog sets up the start).
- **Checked**: unit tests (castling with the rook first told once a page load; what a game says);
  Playwright on a desktop and an emulated phone with the simulated board (a game as White: the
  start driven, moves read, the answers driven, lit and said, a blunder lit red, a hand put back,
  Take back; a game as Black: turned, a refused move put back within a second and the study move
  said, the hint's lights; a third queen the set can't make; an endgame driven and played). The
  checklist's lead-up has no browser test of its own on the board. Nothing on a real board.

### The storm's untimed sessions on the Chessnut Move (CHESSNUT.md part (e), 2026-11-14)
- Connect from the ♞ chip, then a Set of 6 with the board: how long each card takes to set up (the
  card says "Setting up the board…" until the board shows it; "Play on the screen" answers at
  once); the move that reached it lit blue; the verdict's colours (the top move bright green, Great
  green, Good dark green, Inaccuracy yellow, Mistake orange, Blunder red); a held card taken back by
  the robot after 2 s and tried again, or taken back by hand (Try again at once); Show the move's
  light (the move taken back, the best lit green); the next card by itself after a verdict (Pause,
  `P`, keeps it). A Show and grade: the top move lit once the moves are shown; a move played on the
  board graded. A puzzle: the reply played by the robot. Ten minutes with the screen untouched:
  still connected?
- Worth noting as you go: with "Say verdicts…" on, the verdict said after a move made on the board
  (the best move too, unless the card is held); castling by hand graded as castling; "A card set up
  one move early, then that move played" in the dialog: does it help, or only slow things down? A card the set can't make (a third queen) is never dealt while
  the board is connected.
- **Checked**: unit tests (the verdict's words; the link reading the same wrong move again after
  the robot set the position back); Playwright on a desktop and an emulated phone with the
  simulated board (a set: setup before each card, the arrival lit, the top move by hand graded, lit,
  said and written, the next card by itself; a held card taken back by the robot, by hand, and
  shown; show and grade's lights and a move named on the board; castling by hand graded and lit; a
  third queen not dealt; the arrival played; Play on the screen; a puzzle's reply driven). The
  timed storm and the review are part (f)'s, below. Nothing on a real board.

### The timed storm and the review on the Chessnut Move (CHESSNUT.md part (f), 2026-11-14)
- Connect from the ♞ chip, then a timed storm (Start storm): the clock stands still while the board
  sets up each card ("Setting up the board…", the clock greyed) and runs only once the card is
  asked; a puzzle's reply is set up the same way. Then the review after End: the board isn't
  followed (since 2026-11-25, the owner's word): stepping through the rows and showing their best
  moves (`B`) leaves the board as it was, its lights off. Try again (`T`) on a row: the robot sets
  the row up, and the move made on the board is graded, lit in its band's colour and said. Analyse
  (`A`) leaves the board alone too.
- Worth noting as you go: how long a whole timed storm takes on the board compared with the screen
  (setup never costs clock time, but it costs your time).
- **Checked**: unit tests (the review's stepping: no lights until the row stayed on is driven);
  Playwright on a desktop and an emulated phone with the simulated board (a timed storm: the clock
  unchanged through two 2 s setups and running between them; a puzzle not asked while its reply is
  driven; since 2026-11-25 the review stepped through and shown with nothing driven and the
  lights off, a retry set up and by hand graded, lit and said). Nothing on a real board.

### Sounds for a verdict on the Chessnut Move (PLAN.md §5.229, 2026-11-29)
- With the board connected (♞ chip), a storm set, a timed storm, show and grade, puzzles and the
  review's Try again: each move you make on the board plays a sound: the best move (or a great
  one), good enough, an inaccuracy or a mistake (one sound), a blunder. A puzzle: a right move with
  more to find plays the good-enough sound, the solution the best move's, a wrong move the
  blunder's. In repertoire training a wrong move plays the mistake's sound; a right move is quiet.
- Is it the right sound for each? Loud enough beside the robot's motors, and not over the spoken
  verdict ("Say verdicts…") in a way that hides it? Is "an inaccuracy" being the mistake's sound
  fine, or should it be the good-enough one? Should a right move in training be quiet?
- The ♞ dialog's "A sound for each verdict" turns them off (on by default); Settings' Sounds
  (knocks) is separate and still off until ticked. With both on, the burst's notes stay silent for
  1.5 s after a recorded sound.
- The files are the ones you sent; say where they come from if they need a licence note.
- **Checked**: unit tests (the mapping); Playwright on a desktop and an emulated phone with the
  simulated board (the files counted by name: a set's best move, a held card's mistake, show and
  grade's good move, a puzzle's steps and solutions, the setting off). Not a blunder on the board,
  and no sound out of a speaker.

### The Chessnut Move: a scan of the build (PLAN.md §5.153's last note, 2026-11-16)
- With the board, in a practice game: play a move on the screen and press Take back while the
  robot is still carrying it out: the robot should bring the piece home and the move must not be
  played again by itself. Then play a move outside the repertoire by hand and pick the piece up
  again at once (within a second): put it home and play another move: it should be read.
- Check the pieces with a piece left off the charging pad until flat: it should be named under "No
  battery reading" (or under 20%), never as charged.
- **Checked**: unit tests, each fix's control run (the fix taken out, its tests failing); the
  board's four Playwright specs on a desktop and an emulated phone with the simulated board, with
  one more for the take-back (the simulated board silent while it drives). The bytes read again
  against Chessnut's README and the chessnut-move SDK. Nothing on a real board.

### Repertoire training and Learn on the Chessnut Move (PLAN.md §5.192, 2026-11-16)
- Connect from the ♞ chip, then Train (the day's queue), with a Black and a White repertoire: the
  line's start set up (turned for Black), each move played for you driven one at a time and lit
  blue, your move by hand read; a wrong move put back by the robot and lit red, the right one lit
  green until the next move; a new move's and a hint's squares lit green. Then Learn a chapter:
  from the start the robot plays every move of the line (Learn's default): is that the lesson you
  want on a board, or too slow? ("At its first new or due move" in the training settings sets the
  position up whole instead; in the queue, "Where it branches from the last line" moves fewest
  pieces.)
- How long does a line's setup take, and one move? The session waits for the board at every step:
  does it ever wait when it shouldn't (the chip's dot amber with nothing moving), or run ahead?
- Worth noting as you go: with "Say verdicts and the moves played for you" on (the dialog), the
  moves played for you, "Not in your repertoire. Try again.", "Play …", "New move: play …" and
  "Line done."; new moves shown as a sequence (training settings): each driven, and stepping with
  ← → moves the robot only to the move you stop on for a second; show and grade on the board (the
  robot plays the move shown; a press while it plays may need pressing again); a line from the
  comments quizzed on the board; a move made by hand while the robot is still moving isn't read
  (put the piece back and wait for the board); after connecting, Space is the hint again (the chip
  no longer keeps the focus).
- **Checked**: unit tests (the wait on the board and each case it must not wait in; the session's
  words), their controls run; Playwright on a desktop and an emulated phone with the simulated
  board (the day's queue: every move played for the user sent only once the board showed the move
  before, lit and said, a wrong move by hand put back and lit red, the right one green and
  recorded, a new move's arrow lit, a move on the screen driven; Learn with a sequence shown: its
  moves driven in turn, stepping, "Play it", the new move by hand), five controls run. Show and
  grade, the drills and the Interactive view on the board have no browser test of their own.
  Nothing on a real board.

### Lc0 vetoes a Maia-alone move (PLAN.md §5.176, 2026-11-14)
- With Lc0 downloaded (the study page's engine bar), switch "Maia alone" on in the Endgames list and
  play a draw drill in a king and pawn ending ("Hold with the opposition", the breakthrough and the
  like) a few times: does the attacker still ever play a move that loses the position it should
  only draw (the owner's Kb6)? And how long does its reply take compared with before, on the phone
  too (up to five network runs on top of Maia's)?
- Worth noting: whether a vetoed move ever makes the defence too easy (Lc0 steering Maia off a testing
  move it rates a little worse: the margin is 0.10 of the expected score).
- **Checked**: the veto on the real position with the real networks under Node (Kb6 0.11 against 0.49),
  the rule in unit tests, the page's existing e2e; **not** the app with Lc0 stored, nor any phone.
- **Fixed 2026-11-14** (the owner's Réti, 8.Qxc7+ Kb5): a move that ends the game is now valued by its
  result. Replay Réti with Maia alone and Lc0 to 8.Qxc7+: Black should take on c7 (king against king,
  a draw), never Kb5 or Ka6. Checked under Node with the real network (Kxc7 0.5, Kb5 and Ka6 0.000);
  not in the app.

### An endgame's end not waiting long (PLAN.md §5.177, 2026-11-14)
- Play a course drill (or a built-in king and pawn win) quickly with "Maia alone" on, to its end
  (the pawn queening, say): how long is "Checking your moves…" on the desktop and on the phone? Before:
  tens of seconds in the owner's case. Also: a move that really throws the win away still stops the game
  and is taken back (the judge now searches one line, 3 s, then the deeper recheck of the best move and
  the one played), and nothing wins that shouldn't (a drawn position played to a "win").
- **Checked**: Stockfish under Node over a guessed king and pawn line (24.4 s of judges with three
  lines, 7.5 s with one) and Playwright's endgames spec; **not** the app on a device.

### Endgames graded hard, good or easy (PLAN.md §5.178, 2026-11-15)
- Solve a few endgames at your own pace, on the desktop and the phone: does the grade from the time
  (easy at 5 s a move or less, hard over 15 s) match how it felt? If most land on the wrong one, say
  which way: the thresholds are one line (`GRADE_SECONDS`). Press another grade: the end's words and
  the list's "back in …" follow it, and the next device shows the same.
- The list's "back in …" for endgames you had solved before: now FSRS's from those tries, so some
  dates moved (a run of solves in one sitting no longer counts as a long run).
- **Checked**: unit tests and Playwright's endgames spec (desktop, emulated phone); **not** on a device.

### The tablebase on the analysis board (PLAN.md §5.189, 2026-11-15)
- Online, on the analysis board: set up "Take the opposition" (`8/8/8/4k3/8/3K4/4P3/8 w - - 0 1`).
  A "Tablebase" row should appear under the engine's switches, with or without Stockfish on: the
  verdict, and a chip a move, Kd2 the win. Tap a chip: the move is played on the board.
- Add a seventh piece, then an eighth: the row stays for seven (does it give mate distances there,
  or only the verdict and wins/draws/losses?) and goes at eight. On the phone, is the row's size
  right between the lines and the explorer, and the chips easy to tap?
- Offline: "No answer", and nothing else changes.
- **Checked**: unit tests, Playwright (desktop, emulated phone) with a fake tablebase, and a real
  answer's layout in headless Chromium; **not** on a device.


### Show and grade's lines mode at a line's end (PLAN.md §5.198, 2026-11-16)
- In show and grade, at the end of a line whose last move has a comment with clickable lines:
  press 4 (or the ring's previous) once: the feedback line says to press it again. Again: the
  comment's first move is on the board. 2 and 4 (next and previous) step through every clickable
  move of all the comments; past the last, the board is back at the line's end, and 2 goes on.
- With "go on by itself" at a line's end: does the next line wait while you step?
- **Checked**: unit tests and Playwright (desktop, emulated phone) by keys; **not** with the ring.

### "Again" at a line's end (PLAN.md §5.199, 2026-11-17)
- In repertoire training with "Wait for Next line": at a line's end, "Again" walks the line from
  the start, every move asked. Miss one on purpose: the line ends where it was, "Next line" names
  the same line next, and after a sync nothing new is in the progress log for that walk.
- At the session's last line, the summary's "Again" does the same; "Train again" starts afresh.
- In show and grade: "Again" sits in the row with "Next line"; 2 and 4 show and tell as usual. Is
  its place right on the phone, or should it be under the board beside "Next line"?
- **Checked**: unit tests and Playwright (desktop, emulated phone); **not** on a device.

### Browsing the comments' lines at a line's end (PLAN.md §5.200, 2026-11-18)

- In the queue (not show and grade), at a line's end with lines in the comments of its moves: →
  (or "Browse the comments' lines") shows the first clickable move of the line's first comment;
  → and ← step through every comment of the line, the lines still to quiz shown too, the feedback
  line naming the move ("After 2. Nf3"). Escape or "Back to the line's end" returns; "Quiz lines"
  is still there and still quizzes them.
- With "go on by itself" at a line's end: does the next line wait while browsing?
- On the phone: is the row of three buttons under the others a good place, or should they sit by
  the board?
- **Checked**: Playwright (desktop, emulated phone); **not** on a device.

### A comment's clickable line made a sequence (PLAN.md §5.201, 2026-11-18)

- On a study, click a move of a line in a comment: the bar under the board has "Sequence…". It
  opens the analysis board on the whole line with "Save as a sequence" open, Stockfish checking
  it; save it, then find it among the game cards and drill it. Does the drill ask your side's
  moves, with the opponent's first move (if the line opens with one) played for you?
- The same from a comment's line in training, the Read view and a game card's note.
- On the phone: does the bar under the board still fit with the extra button?
- **Checked**: unit tests and Playwright (desktop, emulated phone, a fake engine); **not** on a
  device.

### Offline mode (PLAN.md §5.203, 2026-11-18)

- First, online: open an endgame, a storm session, practice and training once, so the engines and
  Maia are on the device (Settings shows the engines' files).
- Settings → "Offline mode: send nothing over the network". The sync chip reads "offline mode",
  amber. Train some lines, play a storm session, a practice game and an endgame: do they all work
  as before? The chip counts the changes waiting.
- Close the app and open it again (still in offline mode): the changes still wait, the switch is
  still on.
- With the phone's radio on and offline mode on: does anything on the page say it fetched (the
  explorer should say it can't ask; nothing else should change)? In DevTools' Network panel on
  the desktop, does anything leave the site apart from the browser's own check of `sw.js` on a
  reload?
- Tap the chip: "Turn it off and sync now?" → OK. Does it sync straight away, and do the other
  device's numbers show the work after its own sync?
- An engine never downloaded (Stockfish 19 full, say) chosen while offline mode is on: does it say
  it isn't on the device yet?
- **Checked**: unit tests and Playwright (desktop, emulated phone, a fake GitHub and a fake engine);
  **not** on a device.

### Position tabs on the study page (PLAN.md §5.282, 2026-12-12)

- In a study, go to a position and press ⧉ in the move buttons (or `t` on the desktop): a row of
  two tabs appears over the notation (under the move buttons on the phone). Go on to a position in
  a far-off branch: does tab 2 follow the moves while tab 1 keeps the first position? Open a third
  with "+" (or `t`), in another chapter if you like, and compare the three by clicking the tabs or
  pressing 1, 2, 3: does each come back at its own move, in its own chapter, quickly enough to
  compare?
- A tab in another chapter shows that chapter's name; hover a tab for its line in full. Are the
  labels enough to tell the tabs apart, or would a small board in the tab help?
- × closes a tab (the active one's neighbour is shown); with one left the row goes. The tabs stay
  over a reload and are kept per study on each device, not synced: is that what you want? Going
  home and opening the study from its card comes back at the active tab.
- **Checked**: unit tests and Playwright (desktop and emulated phone) on the fixture study, and
  headless screenshots of both; **not** on a device or the real studies.

### Find a line: moves from inside a line (PLAN.md §5.210, 2026-12-12)

- In the 1. Nc3 study, ☰ → "Find a line…" (or `/` on the desktop). Type moves from the middle of a
  line you know is there, with numbers (`7. g4 h6 8. Nf3`, `6... Qd6 7. Qh4`) and without (`g5 Nh5
  e4`, `Qxf4 O-O g4`): are the places listed under "Inside a line", each line in full from move 1
  with the moves you typed highlighted, the open chapter first? Does Enter (or a tap) open the
  chapter at the run's last move?
- The similar branches you were looking for (not direct siblings): does a short run (two or three
  moves, unnumbered) find them all, or are there too many to read? Past 50 the list says how many
  more; is that cap right?
- Moves that are also legal from move 1 (`e3 g6`): the line's own places as before, then the runs.
  Does the order read right?
- On the phone: does the list keep up as you type (no lag), and does it scroll with 50 places?
- **Checked**: unit tests (numbered and unnumbered runs, a Black move first, a run in a variation,
  check marks, no hit across a variation boundary, the cap), a timing test (a synthetic study of
  2,300 positions of ours: 1.2 ms a keystroke in Node in the cloud container), Playwright (desktop and
  emulated phone) on the fixture study; **not** on a device or the real studies.

### Find a line in the study (PLAN.md §5.210, 2026-11-24)

- In a study, ☰ → "Find a line…" (or `/` on the desktop). Type or paste
  `1. Nc3 d5 2. d4 Nf6 3. Bf4 c6 4. e3 g6 5. h4`, then `1.Nc3 d5 2.d4 Nf6 3.Bf4 c6 4.e3 g6 5.h4`:
  is the chapter that plays it listed, and does Enter open it at 5. h4?
- A line of another chapter of the same study: does it open that chapter at the move? ← comes back?
- A line that leaves the study: does it go to the last move the study plays?
- On the phone: the dialog, the keyboard's Go key, and the board behind it.
- **Checked**: unit tests and Playwright (desktop and emulated phone) on the fixture study; **not**
  on a device or the real studies.

### Clickable lines folded; the engine and explorer follow one (PLAN.md §5.212, 2026-11-26)

- A study with long lines in its comments: does the notation read better with each folded to its
  first move? Is it clear enough that `(8... Qxd4)` has more behind it (hover shows the whole line
  on the desktop; there is no other mark)? Say if a mark (`…`, a count) is wanted.
- Click a folded line: does it open and show its first move on the board? Step through it with ← →
  (or ◀ ▶ on the phone): does Stockfish's panel follow each move, and the explorer's rows?
- Escape (or Back): do both come back to the board's move without a flash of the line's?
- The Practical column and Maia's columns on a line's position: do they fill as they do on the
  chapter's moves?
- **Checked**: unit tests and Playwright (desktop and emulated phone, a fake engine and explorer);
  **not** on a device or the real studies.

### A comment's clickable line made moves (PLAN.md §5.235, 2026-11-30)

- In a chapter you can edit, right-click (desktop) or press and hold (phone) a move of a clickable
  line in a comment: does a small menu open with the whole line and **Line to moves**, not the
  move's menu, and not a text selection on the phone? The same on the comment under the board.
- Line to moves: is the whole line in the notation, its branches as variations, the moves already
  there not doubled, and the line gone from the comment? Words written in the line in the comment
  of the move they followed? Does one undo bring the comment back and take the moves away?
- A line with `--` in it: refused with the reason, nothing changed?
- **Checked**: unit tests and Playwright (desktop and an emulated Pixel 7, where a right-click
  stands in for the long-press); not on a device.

### Clickable lines written from the board; branches inside a line (PLAN.md §5.217, 2026-11-27)

- On a move, right-click (long-press on the phone) → **Start a clickable line**, or press **L**:
  does the bar under the board say a new line is waiting, and does the first move you play write
  `(3. Bb5+)` at the end of the move's comment? Play on: does each move go on the line's end?
- Step back into the middle of the line (← or ◀) and play another move: is it a branch in
  brackets after the move it replaces, `(3. Bb5+ Bd7 (3... Nc6) 4. Bxd7+)`? Play the line's own
  next move instead: is it only stepped to?
- ← from a branch's first move: does it go to the move the branch left? ↓ on the move a branch
  replaces: into the branch? ↑ back?
- **Delete from here** in the bar: do the move shown and the rest of its line go, and Ctrl+Z (or ☰
  → Undo) bring them back?
- A press on the board no longer leaves a line in the study (Escape, Back or a move of the
  notation do): is that all right in use, on the phone too?
- The bar's buttons on the phone take two rows (◀ ▶ Sequence… / Delete from here, Back): too tall?
- A real comment of yours with a branch or a remark in brackets inside a line: is it clickable
  now, and placed right? Any line that was clickable before and isn't now?
- **Branches to clickable lines** on a move whose lines branch further on: one line per move after
  it, the later branches inside it?
- In review, a comment line with a branch: is the branch quizzed as a line of its own from the
  line's start, and is that wanted?
- **Checked**: unit tests and Playwright (desktop and emulated phone) on the fixture study; **not**
  on a device or the real studies.

### The repertoire audit as a skill (PLAN.md §5.219, 2026-11-28)

- The first batch run by a fresh session with the skill (`.claude/skills/repertoire-audit`): does
  its review list read as the old session's did, are its notes in full lines with the numbers, and
  did it merge your answers the way you meant them (OK keeps, No undoes, No with a note does what the
  note says, your own edit wins)?
- The ledger in the data repo (`notes/JX3v8kXM/ledger.md`): are its tables what you expect, and
  the questions under "Open" the ones you still want asked?
- The caches are in the testing data repo, `audit-cache/` (your choice): about 31 MB of text in 32
  files there now. Say if that repo should not grow this way.
- The difficulty measure stays on the engine your limits were set for (your "you decide"); a move
  near a limit gets Stockfish 19's number beside it. If a class ever looks wrong to you on a line
  you know, that is the sign to set the limits again.
- **Checked**: unit tests (made-up studies, a scratch data repo), and live from a cloud container
  against the data repo and Lichess as PLAN.md §5.219 lists; **not** a whole batch, and nothing on
  your devices (the tools write no file the app reads but chapters and review lists, in the forms
  §5.214 and §5.216 already use).


### The audit on your PC with your local index (PLAN.md §5.232, 2026-11-29)

Only you can try these: the index and Windows are on your PC. The skill's `local.md` has the steps.

- `explorerdb serve <your index> --port 9337`, then in Git Bash in repworks: `node
  scripts/practical.ts --explorer localhost:9337 --moves "1. Nc3 d5 2. e4" --candidates "dxe4,d4"
  --cache ~/cache/a --out p.json`: does it print `games from the local index <id>` and a table,
  with `n/a` under Prep=?
- The same with the server stopped: does it stop at once saying the local explorer does not answer
  (exit 4), asking nothing of Lichess?
- `npm ci` and the audit's commands under Git Bash (`audit.ts status`, then `moves` on one subtree
  with `--line`): does anything fail that runs in the cloud? Paths with `~/`, the `t`/`step` log,
  Stockfish (the WebAssembly builds need no install), Maia with `--ort-node ~/ort` (onnxruntime-node
  installed with `--ignore-scripts` on Windows: untested).
- Your clones with `-c core.autocrlf=false` (`local.md`): if a clone already exists with CRLF files,
  does `audit.ts check` still read the chapters?
- With the whole archive in the index: how long the main chapter's pass 1 takes now (the cloud's
  estimate was one to three hours, most of it waiting on Lichess).
- **Checked** in a cloud container against a test index (q_extension's explorerdb over the first
  124,000 games of Lichess's 2024-01, 40,413 kept): `practical.ts`, `audit.ts inventory` and `moves`
  on a scratch study, the server stopped before and during a run; unit tests with recorded answers.
  **Not** on Windows, not on your index, not on your study.

### A command that hangs after its work, on your PC (PLAN.md §5.257, 2026-12-06)

For the next batch on your PC (Windows): the session reports these, you need do nothing yourself.
- If a command (a Practical run, `moves`, `audit.ts practical`) sits after its last line again: was
  it ended by itself within about 15 s, and what line did it print (`exit: practical.ts (pid N) was
  still running …` from `audit.ts`, or `exit: the process (pid N) … by its watchdog`, with the step
  it reached)? Did the batch go on with the code the line names?
- After the batch: are there `repworks-exit-*.txt` files left in the temp folder from its runs?
  There should be none newer than the batch's start (older ones go a day after they were left).
- **Checked** in a cloud container (Linux), by tests: a process whose ending never returns is ended
  by its watchdog, also when its pid already reads gone while it is still there (the Windows case
  the evidence points to); `audit.ts` ends a practical.ts that sits after its work and reads the
  code it had set; the step files removed; the old ones cleaned. **Not** on Windows: whether the
  detached watchdog lives through the command's end there and sees the pipe close, and whether
  taskkill ends the hung process as Stop-Process did.

### An early end, the engines, storms and your moves (PLAN.md §5.258, 2026-12-06)

For the next batch on your PC (Windows): the session reports these, you need do nothing yourself.
- Did any command end early again? It now says so itself: `exit: audit.ts <command> ended before its work was done …`,
  with the last step it reported and what still waited (the engines' searches and processes), and exit code 13. The
  batch logs that line as a fault: it says whether every engine process had ended (`0 engine process(es)`) or not.
- Any line `engine: Stockfish (…) ended during a search (exit code N)…`? Its exit code and the stderr words in it say why
  the engines end on Windows (a memory squeeze when two `round`s run beside another command is the guess).
- `apply --ops a.json@REV,b.json@REV2` in a merge batch: anything that differs from the cloud's run.
- For you, when a list comes: `storms` reads a pawn storm as yours of 11:40 UTC (an opponent's pawn in contact with your
  king's pawns, or hitting a piece in front of the king; the line shows which way to take or how to blockade, or a sentence
  says so). On your Pirc with 4. Be3 it finds no end with contact left and 6 where a pawn is one move away (...b4-b3 at
  9. Nce2): is that what you meant, and do those 6 want an answer shown?
- For you: changes to your moves that were never discussed now come to you marked `HIS, NOT DISCUSSED` in the list,
  instead of being kept for being yours. Is "discussed" right as read (named in `corrections.md`, in `audit.json`'s
  exceptions or width.keep, or answered by you in a review list)?
- **Checked** in a cloud container (Linux), by tests: searches answered by a fake engine that holds nothing complete and
  the command ends 0 (without the pool's hold the same ends 13, as on your PC); an engine process that exits during a
  search is replaced and the search asked again; an early end is said with code 13; `storms` on your Pirc and Modern
  with 4. Be3, read-only (no end with contact left, 6 coming; none in the Modern); the judge's three readings of your
  moves (absolute, not discussed, named in corrections.md) on a test study.
  **Not** on Windows: why the loop emptied there is not known, so whether these lines name the cause is for the batch.

### Idea cards: guess first by default (PLAN.md §5.247, 2026-12-03)
- Train an idea deck with new cards: the first new card should be asked at once, no arrows or
  explanation, the switch beside the title on "Guess first". Play a move or Show: the back then
  shows the explanation, arrows and line.
- "Show first" brings back the old way (a new card shown, then "Ask me"); the choice stays on the
  device. A device where you had picked Read keeps showing first until you switch.

### Idea cards: a rule's pool (PLAN.md §5.248, §5.249 and §5.254, 2026-12-03)
- Once the pool session has written "Scandi Gambit: main lines ideas"'s pools: sync and train it. A rule card shows
  "position 1 of N" in the counter; the next reviews (later days, or Train again) ask another position each, with "The
  line: (1. …)" under the question and the pool's own explanation on the back.
- On a rule's back, "All N positions": every position in turn, nothing recorded, then "Back to the cards" where you were.
- The pool chapters read in the study like any chapter ("… (its positions)"): each move marked `!` is a position asked.
  Are the positions the right ones, the near-misses useful, the explanations enough? Cards the session folded into a
  pool are gone as cards (its report names them).

### Route pools: the short ways into a transposition, one card (PLAN.md §5.260, 2026-12-07)
- Training settings: "Transposition routes" should read "Pooled, up to 2 own moves" (on by default, shared by your
  devices). In the Scandi Gambit study (FNocDdpM), open the line list on the training screen: the short transposing
  lines should be marked "· route 1 of N", e.g. 1. e4 d5 2. exd5 c6 3. dxc6 Nxc6 4. Nf3 e5 5. Bb5 Bd6 with 6. Nc3 Ne7 7. Nf3
  meeting the 4. Nf3 order. Are the lines marked the ones you meant (about two moves of your own, then a transposition),
  and none you want kept as lines of their own? Your 1.Nc3 study too.
- Train the study's queue on a day a pool is due: the line under the board says "route 1 of N, one card"; your move(s) on
  the route are asked, the other routes not: the day's reviews hold the pool once, not one walk per route. On the
  pool's next review (a later day) the next route comes; a miss brings the same route back next time.
- Moves you had learnt on those routes before should not come back as new: the pool starts from the weakest of them.
  New transposing lines come in together on the day the first is new, one after another, not one new line each.
- Switch "Transposition routes" to Off: the routes are lines of their own again, trained as before (their moves' own
  schedules as they last stood, so some may come due at once); switch back on and the pools carry on where they were.
- An older app version (a device not yet updated) trains the routes as before and ignores the pools' reviews: say if a
  device does anything else with them.

### Unique ends and transpositions in the line list (PLAN.md §5.264, 2026-12-08)
- A study's training screen, the line list: the bar over the chapters says "N lines · M unique ends · K transpose"; an
  opened chapter's first row says the same for the chapter, with how many unique ends are learned and how many of its
  transposing lines are pooled routes. Hover "Learn k/n" for the same words. Do the numbers match what you expect of the
  Scandi Gambit study and your 1.Nc3 study (`audit.ts pools` lists the routes and the lines that don't pool)?
- Lines that transpose but don't pool (three own moves or more, a move another line plays too) say "· transposes"; pooled
  ones "· route n of N" as before. Is any line marked that you think ends in a position of its own, or one missing?

### The drilled way as one of a pool's ways (PLAN.md §5.262, 2026-12-07)
- The line list of the Scandi Gambit study (FNocDdpM): a short transposing line should now read "· route 2 of 2" (the
  drilled way is route 1), e.g. 1. e4 d5 2. exd5 c6 3. dxc6 Nxc6 4. Nc3 Nf6 5. Nf3 e5 beside the drilled 4. Nf3 e5 5. Nc3
  Nf6. Its 10 pools all have the drilled way now (`audit.ts pools --study FNocDdpM` lists them).
- A route you have never trained is not walked in review: it comes in as new material first (with its pool's other routes).
  Once you have learnt it, train the queue on a day lines below its meeting are due: the first such line goes one way
  (the line says "route 1 of 2, one card": your drilled moves asked, the pool graded once), the next goes the other
  ("route 2 of 2": the route's moves played on the board, then the line below). On the next day the first walk starts
  with the other way. Are the walks by the route ones you want to see, and is it clear which way the board took?
- A miss on the way: the next session's first walk through that position should take the same way again.
- With the Lichess login (or the local index) on this device, the ways are weighted by the games after a while (measured
  behind training, kept on the device): a way played twice as often should come about twice as often. Offline, or before
  it is measured, the ways take equal turns.
- On a walk by the route, the comments and arrows at each move should be the study's own (the route's at its moves, the
  drilled line's from the meeting on), and "Study" should open the line of the study at that move.
- Moves of the drilled way you had learnt should not come back as new or due on their own; switching "Transposition
  routes" Off trains them by their own schedules again.

### The comments' lines at a line's end (PLAN.md §5.286, 2026-12-14)

- Review a line whose comments hold clickable lines both early on and at its last moves: at the line's end "Quiz lines"
  should count and play only the end's lines, and "Browse the comments' lines" (→) should start at the end's comment and
  step through it alone. The early lines are on the chip, unticked: tick one, and "Quiz lines" plays it too.
- A line with clickable lines only early on: quizzed and browsed as before.
- Training settings, "From the comments of": "The whole line" brings back every comment's lines.

### A retry's grade, faster and shown as it deepens (PLAN.md §5.319, 2026-12-23)

- On the PC, in a practice game's review: Retry a mistake with a move that isn't the best. Within a second or two "So far: …" should show
  the grade with its depth, change as the depth rises, and give way to the verdict at depth 22. How long is the whole wait now? In the
  container it averaged 5 s.
- Move on (another key move) before the verdict and retry there: it should start at once.
- The same on the phone (from depth 14, to 20), and on a game card ("Checking deeper…").
- With Stockfish 19 chosen, Engine settings has "Grades moves": Stockfish 18 (the default), or your version. If a grade looks wrong, note
  the position, and try it with your version.

### A game card's move checked deeper (PLAN.md §5.287, 2026-12-15)

- The two cards of 2026-12-15 (26. Qf4 against Ne1, 27. a3 against cxb3), or any card: play a move that isn't the
  engine's clear first choice. The feedback should read "Checking deeper…", then the grade, with "· checked at depth
  22" beside "Best" (20 on the phone). How long the check takes on the desktop and on the phone is worth noting.
- Qf4 should now come out Best or within a point or two of it, not "Good · −4%" (the position is close for Stockfish
  at these depths, so Excellent is possible). On the a3 card, "this card may not be a mistake" should show if the
  check rates cxb3 near the best.
- A clear best move is still told at once.

### A mistake's position deepened in the review (PLAN.md §5.288, 2026-12-15)

- Play a practice game with a mistake, stop and review: the mistake's card should show "Stockfish deepening: depth N
  of 24…", rising, then "Analysed to depth 24." with what it says of your move. How long it takes on the desktop and the
  phone is worth noting, and whether the review's other searches (the eval bar, Show line) stay quick meanwhile.
- Retry the mistake: once the card says depth 22 or more, a move among its best five is judged at once ("· depth 24").
- Save it, then review it as a game card (on the phone too, after a sync): its Best and its judgement should come at once,
  "checked at depth 24".
- Save one early (at depth 18 or so) and stay on the review: once it reaches 24 the card is saved again (one more
  `saved` event for it in the progress log).
- Save a storm position as a mistake: its card should judge from the storm's list ("checked at depth" its list's depth).

### Back to the main line from an alternative (PLAN.md §5.290, 2026-12-16)

- In a review (or "Train this line") through a position with two moves of yours, play the second (the alternative): the
  note should say "Alternative line: …", the board get an orange frame, and the panel "Alternative line from …: not the
  main line" with "Back to the main line". On the phone, whether the frame is enough without scrolling to the panel.
- Press it on a later move, and at the line's end (with "At a line's end" on wait, and at the session's last line): the
  board goes back to the choice and asks the main move; play it and the main line on. Whether the alternative's moves
  you already answered should count, as they do now.

### Paused lines block no route pool; grow past the games; a stop's ending on Windows (PLAN.md §5.260, §5.289, 2026-12-16)

- Training "1. Nc3: trials" with H1 paused: H2's six transposing orders (for one, 5... O-O 6. h4 Bxf4 7. Qxf4 into 5...
  Bxf4 6. Qxf4 O-O 7. h4) should now be routes: the line list marks them, and a review of the meeting walks one way or
  the other in turn. A move only H1 plays should still be taken back with "Also in your repertoire", no penalty.
- On the PC, a grow run that stops (for one, `--offline` on an empty cache folder) should end with its one sentence and
  exit code 2, never Node's `Assertion failed: !(handle->flags & UV_HANDLE_CLOSING) … async.c` (exit 127). Untested on
  Windows: the order of the closes was tested on Linux only.
- `grow` at a line of his that ends on Black's move past the games should run, its grow.md head saying "past the games"
  with Maia's shares, on his local index too (checked from the cloud on Lichess's explorer only).

### Transpositions and choices reviewed alike (PLAN.md §5.291, 2026-12-17)

- Today's queue of "1. Nc3: trials": a line ending in a transposition (for one, 5... O-O 6. h4 Bxf4 7. Qxf4, or 6... Nc6
  7. Bg5 Be7 8. O-O-O into Jobava simplified) should no longer end there: the walk goes on along the line it meets to an
  end, the chapter's name above the board changing to that chapter's once past the note. Whether the moves past the note
  should be asked or played for you is worth a word (they follow your auto-play setting, as a copy's would).
- A choice (two moves of yours at a position): after finishing one branch, the queue should not bring a line through the
  other branch the same day, even if you missed a move on the one you walked (that move comes back on the same branch).
  Playing the main move where an alternative is asked should no longer replay a line you have just done.

### Alternatives out of "Learn k/n" (PLAN.md §5.292, 2026-12-17)

- H2's line list should read "Learn 29/30" (with "32 alt"), not 42/44: 9. Nf3 Qd6 10. Ne5 (below the 9. Nf3 you added)
  reads "Alternative" and is not in Learn or today's new lines; a learned alternative reads "· alternative" beside its number.
- Add another move of yours beside a learned one: its line should read "Alternative" at once, and come up only when you
  choose it in training (or "Train this line").

### The main move is a choice's home; an alternative's other lines walked after it (PLAN.md §5.293, 2026-12-17)

- A choice whose alternative you reviewed some days ago: today's queue should walk the main move's branch (the board
  asks the choice as before), never offer the alternative's line as the day's walk, however long its moves have waited.
- Choose an alternative in a review and keep to it to its end: the panel should read "… not the main line · next, its N
  other lines" where some of its other lines have a due move or a move never learned, and "Next line" (or the pause)
  should walk them, each reading "Alternative line from …: its lines, k of N" with no "Back to the main line". An
  alternative inside the alternative (a second move of yours below it) should not be walked unless you choose it there.
  "Back to the main line" at the alternative's end should leave them out.
- A main move never learned beside an alternative you learned first: the main move's line should now be new material
  (in Learn and "Learn k/n"); the alternative's should not.

### The batch h2-sidelines' five tool faults (PLAN.md §5.296, 2026-12-18)

- On the PC, the next batch that grows below a move that stands: `grow` at a root with one move of ours and no `--cut`
  should grow on below that move (grow.md: "Below the study's move at the root"); with `--keep-below`, `apply` should take
  `ops.json` as it is and `chapter-diff` against the base should show only additions below that move, his comments
  where they were. Tested with made-up answers only.
- After each `apply`, `WENT NOWHERE` should name what leads into a position the study no longer goes on from (checked in
  the cloud on a scratch clone with the batch's own ops: its four places, as its deps.ts found them).

### Mined puzzles in the storm (PLAN.md §5.299, 2026-12-19)

- After a sync on any device, the storm of the study 1. Nc3, chapter Jobava simplified: the Puzzles card should read
  "N ready (106 from simulated games …)" with no Collect pressed (fewer once some are solved), and a storm at the share
  (100% to see only puzzles) should deal them among the positions, "Find a good move" before a move, "Puzzle from
  simulated games · rated about N" after it.
- The storm's Settings, "What Black threatens" ticked: the card should add "85 of them your opponent's threats", and such
  a card should turn the board to Black's side and read "Black to move: what does Black threaten?"; White's replies are
  played for you. Off again, none should be dealt.
- Solve a mined puzzle on one device, sync both: it should not be dealt on the other for 60 days, and the record's
  Puzzles should count it on both.

### The page's memory on each change of the data (PLAN.md §5.301, 2026-12-19)

- On the phone, pause or unpause many lines of the 1. Nc3 study one after another from the line list, as on 2026-12-19:
  the page should no longer crash ("Aw, Snap!"), and each pause should show sooner. If it still crashes, say which page
  and what was on: Maia, Lc0, the graphics processor, Stockfish 19 with its full net, and how long the page had been open.

### A checklist line follows notes (PLAN.md §5.303, 2026-12-19)

- After a sync, the checklist of 1. Nc3, item 4 (3... a6): "Repertoire lines" should count about 50 lines (28 its own, 22
  more), and unfolded say "Includes 28 lines (137 positions) by transposition" (22 active, 6 paused) with one note "22 lines
  (+6 paused), 137 positions from checklist line 14", "…3... a6 4. e3 e6 → …3. Bf4 e6 4. e3 a6" (numbers from the data
  repo at 8f52d30; they move as the study does).
- Item 10 (3... g6): three notes, five lines more in all, from "Jobava simplified" (no other item), among them
  "…4. e3 Bg7 5. h4 c6 → …4. e3 g6 5. h4 Bg7".
- Item 4's Review all: the g4 lines should come after its own, each walked from 3... a6 4. e3 e6 on (not from 3... e6), no
  move asked twice, and the session should end back on the checklist.
- Items 4, 7 and 10's "Idea cards": a card whose position is past a note now listed without "· linked"; items 1, 11 and 13:
  item 13 now holds items 1 and 11 whole (its 4. e3 Nf6 note), so its counts are large: say whether that is wanted.
- On the phone, the checklist page with every item folded should open as fast as before.

### Lessons made from his training misses (PLAN.md §5.304, 2026-12-20)

- (§5.317, 2026-12-23) Stepping on, only the piece moved should slide, as fast as on the other boards; faded pieces come back
  in place. Say if a move is now too quick to follow, or still too slow.
- After a sync, the home page should show a "Lessons" card with the new lessons of 1. Nc3 (made from your misses in Jobava
  simplified); the study page's "Lessons" (under the Review panel) and the checklist items whose lines hold a lesson's
  position should list them too, marked new.
- Open one on the phone held upright and sideways: the board should take the training pages' place, the text under it (or
  beside it sideways) readable without scrolling sideways; swipe left and right on the text to step; a move should be seen
  played, the arrows and circles drawn after it, filled squares and faded pieces clear against your board theme (say if
  the faded pieces are too faint or too strong).
- Speak (the speaker button): on your phone and on the PC, each step should be read aloud in the browser's voice; in
  Settings a voice and a rate can be chosen (they stay on that device). Say whether the voice reads the moves well
  ("Knight h5", "Bishop takes f4") or where it stumbles. If your phone's browser can't speak, the button is not shown.
- Play: the steps should go on by themselves at the pace chosen (with Speak on, after each step is said), stop and wait at
  a "your move", and go on once it is answered.
- A "your move": a wrong move should be taken back with the lesson's answer and the hint; the right move played and the
  lesson going on. At the end: "Lesson done … Again in 3 days"; the home's card should no longer list it, the study's list
  should say "done · again in 3 days", on both devices after a sync.
- Miss 9. Bxd6, 10. g5, 11. Qg3 or 12. g4 (the lessons' positions) in a training session: its "Session done" should name the
  lesson that teaches it, for 12 hours after the miss.
- Mistake lines (§5.306, 2026-12-21): in "h5 is in: h6, or g4?", the steps showing 12. h6 should read at once as a
  mistake, not a line to learn: the red banner "✗ Mistake: 12. h6?" over the text, the board framed red, the move's
  squares red, the step dots red. Say whether it is obvious enough on the phone, where the banner sits under the board.

### From the checklist and back (PLAN.md §5.326, 2026-12-24)

Checked in headless Chromium at a phone's size and a desktop's on a copy of the data; not on your phone.

- [ ] On the phone, open a lesson from a line far down the checklist, then ←: the list comes back where you left it, and without a long
  wait. The same after the line's idea cards, its lines and its storm.
- [ ] Tap ▶ through a lesson: the button stays under your thumb.
- [ ] Save a position as a mistake in a line's storm: it is under that line's "Saved mistakes" on the checklist.

### Four small things from the app walk (PLAN.md §5.329, 2026-12-24)

Checked in headless Chromium at a phone's size and a desktop's; not on your phone.

- [ ] A storm on the phone: after an answer, "Try again" and "Next position" are in view without a scroll.
- [ ] A lesson opened from a checklist line ends with "Next lesson: …", and the next one is what you would watch next; ← goes back to the
  checklist at once.
- [ ] The home's Today has a Storm row.
- [ ] The idea cards' buttons on the phone have no "(Space)" or numbers; Show and grade's still have theirs, for the ring.

### A checklist line's options only while it is selected, its end on a board (PLAN.md §5.340, 2026-12-29)

Checked in headless Chromium at a phone's size and a desktop's on a copy of your data; not on your devices.

- [ ] Tap a line's name, moves or board: its options open under it, and the line selected before closes. The line you tapped stays under your finger.
- [ ] The board at the right shows the line's end; hover a move, or tap it on the phone, for the position there. Is the board the right size on both?
- [ ] No line is selected when you first open the checklist. Would you rather have the line you are working on selected by itself?
- [ ] A line not selected says nothing of what is due in it. Do you miss that in the list?
- [ ] Select a line, open its lessons, watch one, come back: the line is selected and its lessons are as you left them.

### Lessons by chapter (§5.320, 2026-12-23)

- Once a second chapter has lessons, the study page's Lessons list should stand in parts by chapter, only the one you work in open.
- The home's Lessons card should name one line for each checklist, "N new lessons on 1. Nc3 …", and its link should open the
  checklist at that line, framed. Is that the line you would go on with?
- **Checked**: unit tests; Playwright on a desktop and an emulated phone with a test study of three chapters.

### "Rules of thumb" as lessons (§5.315, 2026-12-23)

- In the ideas deck, open "0. Rules of thumb" and "0b. Rules of thumb": the lessons by rule, "Next" starts the first new one,
  "Each idea in a sentence" adds the summaries, "The rules as text" unfolds the old text.
- Is a lesson for each rule the right size, or are some still too dense?

### Idea lessons (PLAN.md §5.311, 2026-12-22)

- After a sync, the study page's Lessons list should show them first, each "· N idea cards", and so should the page of the deck "1. Nc3
  Jobava Ideas".
- On the checklist, the lines holding a lesson's positions should list it under "Lessons", before the idea cards and the
  lines. Open one on the phone: is it easier to follow than the card's text? Say where a step is still too long, says two
  things at once, or shows too much on the board.
- At its end: "Now its N idea cards" should open just those cards; a card you had not made an idea card yet is offered as
  "Make its N idea cards". Each card should be quick after the lesson. Its back should show the lesson's one sentence and
  "▶ Lesson: …", the old long text under "The card's full text" (one tap). Say if you miss the long text being open.
- Train the deck's cards from the home (Ideas): a card you have never reviewed, with a lesson you have not done, should
  offer "Lesson first" above "play your move, or Show"; after the lesson, "Back to the idea cards" (or ←) should bring you
  back to that same card. Say whether you would rather have the lesson start by itself there.
- Miss a card a lesson teaches: the feedback should name the lesson.
- An idea lesson, once done, should read "done" on the lists (no "again in N days") and never come back as due; the
  lessons made from your misses should still come back after 3 days.
- A mistake line in an idea lesson shows a move that tempts (a card's own side line, or what players of your strength
  play 15% of the time or more): say if one of them is a move you would never consider.

### Practical's "searching deeper…" (PLAN.md §5.318, 2026-12-23)

- On the PC, with the local index: step quickly through a line, stop, and watch the Practical values: the small "d3" should give
  way to the final values in about 15 to 20 s.
- Hover (or tap) a value while its "d3" shows: it should say what it waits for ("searching depth 5: waiting for ChessDB (12), Maia
  (30)"). If it stands still for a minute, say what that line reads: it names what holds it.
- "ChessDB asked to slow down" (PLAN.md §5.333, 2026-12-25): it should now pass in a second or two, and the values go on, a little slower for two
  minutes. If it still says "on again in about 20 s" or more, ChessDB goes on refusing: say whether another tab, Qchess or a script was open.
- With Lichess's explorer (the phone): the line should give the requests to go and a time that is about right; where the next depth
  costs more than the budget the values should be final within seconds, and say what it would take.

### The final test (PLAN.md §5.321, 2026-12-23)

- On the checklist, press "Test" on 1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bd6 5. Qf3: ten games from move 1. Does it take about ten
  minutes or less, and does what comes feel mixed? Say if a game stops too early or a right move is called wrong.
- Is 9 of 10 the right bar? Is a wrong move shown long enough before the game goes on?
- "Learn these" should ask only the moves missed; the day and score should stand on the line on your other device after a sync.
- "You know N% of what you meet here": does it agree with your own feeling for the branch?
- With the Chessnut board: does it follow the test, and light our move after a miss?

### Lessons across chapters (PLAN.md §5.327)

- "Bf4, f3 or e4?" and "Moves 2 and 3 against everything" should be gone from every checklist line, and stand first in the study
  page's Lessons list, under "Across chapters", with their marks as before. A line's own lessons should all still be there.

### Storm positions no longer dropped (PLAN.md §5.331)

- On each device, once the new version is there: the storm's page should count more positions than before, and still open quickly. The first
  opening reads every device's file again and may take some seconds on a phone.

### Show and grade for idea cards from the checklist (PLAN.md §5.334, 2026-12-26)

- On a checklist line, unfold "Idea cards" and press "Show and grade": think of the move, `2` plays the answer on the board, `2` again is "Knew it", `4` is
  "Missed it". With the ring on the phone: do its two buttons reach the cards, as they do in training?
- Press `4` before the answer is shown: the card stays with its explanation until the next press. Is that right, and is it right that `4` after
  the answer goes on at once? A missed card comes back at the end until you know it.
- On the answer `1` steps on in the line and Space back.
- `1` (or the button) switches to it in the middle of a session opened from the checklist, "Play the moves" back.
- It is only in sessions opened from the checklist: say if you want it for the home's "Train ideas" and a lesson's cards too.

### Alternatives in no review queue (PLAN.md §5.335, 2026-12-26)

- On the checklist, review 1. Nc3 d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bb4 and 4... Bd6 5. Qf3 on a day they have due moves, by moves and by show and grade: 7. Bxd6 (after 5. Ne2 Nc6 6. a3 Bd6)
  and 8. Nge2 (after 5... Nc6 6. O-O-O a6 7. g4 h6) should not be asked; playing one yourself where the main move is asked still takes you into its line.
- A checklist line that says "n due" should always have something to review.
- Difficult lines and look-alikes ask no alternative either: say if you want them there.

### Lessons by the ring (PLAN.md §5.336, 2026-12-26)

- With the ring on the phone, open a lesson from a checklist line: `2` steps on, `4` back. At a "your move": `2` shows the answer, then `2` is "Knew
  it" and `4` "Missed it"; `4` before the answer is a miss, and the step stays until the next press. At the end `2` opens the line's next lesson.
- Do the ring's buttons reach the page at all? Lessons also listen for media keys, which may pause or lower music playing in another app: does it, and
  does it bother you?
