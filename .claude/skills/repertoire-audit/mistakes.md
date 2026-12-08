# Mistakes already made (don't repeat them)

Each was made by a session that knew chess; the tool or rule that now stops it is named.

**Moves**
- Moves chosen by ChessDB or Stockfish alone in thin positions. Practical with Maia decides.
- Practical run without two of the study's flags, in every batch of one audit. `audit.ts practical`
  and `moves` pass them all.
- A move changed on the screen's 1.61 between two winning moves; at depth 26 it was 0.32. `WON`
  rows are no finding; an evaluation beyond 1.5 gets `cv.ts engine --depth 24` first.
- A rare reply's first move never tested, 0.29 behind at the screen, where the better move scored
  62.3 against 57.4. Pass 1 screens every move of ours.
- A move changed against the system test without asking. `moves` prints the test; a change away
  from the system move is of high priority in the list.
- A decision on a ChessDB answer cached before the position was explored. The commands drop those.
- "First at depth 24" with no saved output, which did not reproduce. An engine claim keeps its file.

**Structure**
- A reply made a clickable line "because the position is level". An equal eval is never a reason.
- "The most common reply always stays drilled", applied mechanically; it was withdrawn.
- Replies drilled on Stockfish 19's number against the measure's class. No second opinion runs.
- The judge never run on the batch's own result: nine replies left in comments that the rules
  drill, a mate in one among them. `judge --check` on the result, with the walk.
- A new drilled line stopped before an only move. The walk (`difficulty --inventory --cache`)
  follows every new line to where our move is easy.
- A comment's lines written from the engine's three best moves: its first line was a reply Maia has
  at 0.1%. Lines come from the likelihood, in order of importance (`clickables`).
- A move not to play shown with no mark. By its win%: `?!`, `?` or `??`.

**Words and form**
- Explanations that sounded right and were wrong (what ...c5 does to c7; which knight moves are
  double checks): `corrections.md`. Check every claim with the tools.
- Prose inside a line's parentheses, and moves in a comment outside any. `lint`.
- Notes naming "9... Kd7" with no line; summaries naming a move the comment no longer had. `lint
  --notes`, `lint --list`.
- Summaries of 300 characters and up to 1,050, marked notes of 1,000 to 3,300 (2026-11-29). `lint`'s
  limits: 2 sentences and 180 characters, 5 and 600.
- A list of 119 items; one of 35 positions with 12 marked. About 25 positions, a third marked at
  most: `lint --list`.

**Process**
- A merge from a base two commits old, reading the session's own later changes as his. `apply`
  refuses it; don't work around it.
- A scratch copy's commit named without `session:`, read as his edit.
- A `lines --sf` file cut at 26 of 57 comments that looked whole. `--out`, `NOT COMPLETE`.
- A PC's path with his user name nearly pushed. `scan` before every push.
- One session preparing four batches: its context grew to 690,000 tokens and it cost $117, three of
  the four batches changing no move of ours. One batch a session, the moves first.
