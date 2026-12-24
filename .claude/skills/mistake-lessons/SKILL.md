---
name: mistake-lessons
description: Make Claude lessons from the owner's training misses - read which repertoire moves he gets wrong in training (audit.ts misses, the progress files, what he played instead, lapses), find the patterns worth a lesson (a recurring wrong move, a rule he misapplies, two similar positions he confuses), check every claim with Stockfish at fixed nodes and Maia, and write a step-by-step lesson (lessons/<study id>/<lesson id>.json in the data repo) that the app plays like a short video, with arrows, circles, highlighted squares, dimmed or hidden pieces, spoken text and "your move" steps at the positions he missed. Use when the owner asks for lessons, to explain his mistakes, to analyse his training misses, or for a lesson on a line or an idea. PLAN.md section 5.304.
---

# Mistake lessons: a lesson made from his training misses

The owner learns a checklist item in this order (his words, 2026-12-19): "First I learn the connected
idea cards, then the lines then storm + practice." A lesson comes before the idea cards: it shows him,
step by step on the board, the idea behind the moves he keeps getting wrong, why the move he plays
instead fails, and then asks him those moves. The app plays it at `#/lesson/<study id>/<lesson id>`,
lists it on the study page and under every checklist line whose lines hold one of its anchors, and marks
it new on the home page until he opens it (PLAN.md §5.304). He asked for it (2026-12-20): "a new format
where we show and highlight moves and ideas. Somewhat like a step-by-step educational video, but in the
app. We could use arrows and circles, dim/hide pieces that aren't relevant etc. We could have text that's
more clear than the idea deck format and/or TTS."

One batch makes one to three lessons for one study. Only a session writes a lesson; the app never does.

A lesson made from an idea deck's cards, not from his misses, is an idea lesson: the skill `idea-lessons` (a `cards`
field, no ladder, another rule for mistake lines; PLAN.md §5.311). A lesson made here never has `cards`.

## The format (DECISIONS.md, 2026-12-20; `src/core/lessons/lesson.ts` is the reference)

`lessons/<study id>/<lesson id>.json`, the id lower-case letters, digits and dashes (the file's name):

```json
{
  "version": 1,
  "id": "g5-kicks-the-knight",
  "study": "JX3v8kXM",
  "chapter": "k2kyJU1R",
  "title": "g5 kicks the f6-knight",
  "summary": "One line: what the lesson teaches.",
  "side": "white",
  "anchors": ["<position key: a FEN's first four fields>", "…"],
  "source": "your misses at 8. g5 (3 of 14 reviews) and 10. g5 (3 of 11), 2026-12-13 to 2026-12-19",
  "created": "2026-12-20",
  "steps": [
    { "moves": "1. Nc3 d5 2. d4 Nf6 3. Bf4 c6 4. e3 e6 5. g4 Bd6 6. Qf3 Bxf4 7. Qxf4 O-O",
      "text": "Black has castled. Where does White's attack start?", "arrows": ["Gg4g5"], "circles": ["Rf6"] },
    { "move": "g5", "text": "8. g5 hits the knight that guards h7.", "highlight": ["g5", "f6"], "focus": ["g5", "f6", "h7", "f4", "g8"] },
    { "text": "Your move: Black played 9...Ne8. What now?", "moves": "8... Ne8",
      "ask": { "moves": ["Nf3"], "hint": "Bring the last minor piece.", "wrong": { "h4": "Not yet: 9. h4 leaves the knight on g1 out of play." } } }
  ]
}
```

A step's position is its `fen`, else where the step before ended (the start for the first step); its
`moves` (SAN, move numbers allowed) are played from there without animation; its `move` (one SAN) is
played with animation. `arrows` and `circles` use `[%cal]`/`[%csl]` spelling (a colour letter G, R, B, Y
and the squares). `highlight` fills squares; `dim` shows pieces faded and `focus` dims every piece but
those listed (one or the other); `hide` takes pieces off for the step. `text` is shown under the board;
`speech`, when given, is spoken in its place (else the text is spoken with the moves read as words:
"Bxf4" as "Bishop takes f4"). `ask` is a "your move" step: he plays on the board, right when one of
`moves`; a named `wrong` move gets its own answer, any other "Not this one"; `hint` on request or after a
miss; the lesson goes on from the first of `moves`. An ask step plays no `move` and hides no piece.

**Mistake lines** (PLAN.md §5.306): every step that shows a wrong move of ours, or goes on from one, carries
`"mistake": true`. A run of marked steps is one mistake line (a step with a `fen` starts a new one), named by its
first move of the lesson's side; the app shows a red banner "✗ Mistake: 9. g5?" over every step of it, frames the board
red and says so aloud, so it can't be taken for a line to learn. The step after a mistake line starts afresh with a
`fen` (back to the repertoire's position), never going on from where the mistake left the board. A "your move" step is
never marked.

Anything the app can't read refuses the whole lesson (it is not shown), so run the check below.

## The work

1. **Clone and read.** The data repo on `main`, pulled (`git pull --rebase`; another batch may be pushing:
   never force). Read `notes/<study id>/` first: `rules.md` (the repertoire's rules), the
   chapter's file in `chapters/` and `deck-rules.md` where they are there, `corrections.md`,
   `coordination.md`. Lessons are files of their own and take no lock. Never edit the study here.
2. **His misses.** `node scripts/audit/audit.ts misses ../repworks-data --study <id> --chapter <cid>
   [--since YYYY-MM-DD] [--all]` lists the moves of ours he gets wrong in training: missed/reviews,
   lapses (missed after once known), the last five grades, the last miss, what he played instead (the
   review events' `w`), and where the idea deck has the position. A checklist batch may have left a
   `checks/misses.txt` in `notes/<id>/batches/…`. The progress files (`progress/<device>/*.jsonl`, `review`
   events on `r|<position key>|<uci>` with `g: 1` for a miss and `w` the wrong moves) are the raw data.
3. **The patterns worth a lesson** (two or three a batch, the most repeated first):
   - **a recurring wrong move**: the same move played in place of the right one at several positions
     ("O-O-O ×2" where the pawns should go first; "g4" played on reflex);
   - **a rule misapplied**: the right move belongs to a rule he knows but applies at the wrong moment
     (g5 only when it hits a knight; Bxd6 before g5);
   - **two similar positions confused**: the same structure with one piece elsewhere, where the right
     move differs; show both, side by side in steps, and say what decides.
   A miss once in many reviews, or a move he has since got right four times, is not a pattern. **A wrong move is
   shown only when he played it 2 or more times** at that position (the misses' "played instead": `h6 ×3` counts,
   `Qg3` alone does not; the owner, 2026-12-21: "A one time mistake could've been a mouse slip"): as a mistake line or
   named in a text. A move he played once may stay only as a "your move" step's `wrong` answer (seen only if he plays
   it again). A move of ours missed often with a different wrong move each time is still worth a lesson: teach the
   right move and its reason, without a mistake line. Read the
   idea deck's cards that hold the positions (the misses' last column) and the chapter's comments there:
   the lesson must agree with them, and should say what a card did not make clear.
4. **Check every claim** as the opening-ideas skill does (`scripts/ideas/cv.ts look | engine | grade |
   threat | maia`, Stockfish at fixed depth on one thread, Maia at 2000 or more): what the right move
   does, what the wrong one allows (the line that punishes it, played out), what each arrow points at.
   **The repertoire is right**: the "your move" answer is the repertoire's move, whatever the engine
   says; explain it, never call it "best" unless `grade` says great, and report an engine disagreement
   to the audit's coordinator instead of teaching around it. A wrong move he plays that is just as good
   by the engine is not "wrong": say it leaves the repertoire's lines (and what that costs him in
   training), not that it loses.
5. **Write the lesson**: 6 to 15 steps.
   - Open with the position and the idea in one sentence; then show it: the move played, its arrows,
     the squares that matter filled, the rest of the pieces dimmed (`focus`) when only a few matter.
   - Show the contrast, where he made the wrong move twice or more: his wrong move played, Black's answer, why it
     fails (one or two steps, the punishing line as moves; `hide` a piece to show what it was doing), every one of
     those steps marked `"mistake": true`, its text saying how often he played it ("you played it here 3 times").
   - End with "your move" steps at the positions he missed (each one an anchor), every right move the
     repertoire accepts in `moves`, his usual wrong moves in `wrong` with one sentence each.
   - Text: short and plain, one idea a step, moves in SAN with their numbers ("8. g5", "9...Ne8"), at most
     280 characters (a phone's screen). Clearer and more direct than an idea card: say what to do and
     why, no hedging. Give `speech` where the text would read badly aloud (a list of moves, symbols).
   - `general`: `true` only on a lesson across chapters, which belongs to no checklist line (PLAN.md §5.327);
   - `anchors`: the position keys of every position he missed that the lesson teaches (they place it
     under the checklist lines), all positions of the lesson's chapter.
   - `source`: what it was made from, in his words ("your misses at 8. g5, 3 of 14 reviews, …").
6. **Check, validate, scan, push.**
   - `node scripts/lessons/check.ts ../repworks-data --study <id> --lesson <lesson id> --maia`: plays every
     step, checks every SAN and square, the anchors against the study, the sizes, and grades each "your
     move" with Stockfish 19 at a fixed node count (NOT BEST is an error unless the answer is the
     repertoire's own move; CLOSE and NOT WORSE are warnings to read, with Maia's shares beside them).
     Fix every error; answer every warning (accept the move too, or say in the text why not). Since §5.306 it also
     refuses a move of ours shown unmarked that is not the repertoire's (NOT THE REPERTOIRE: mark it a mistake), a
     step going on from a mistake line without a `fen`, and a mistake line whose move he played fewer than 2 times
     (ONCE, NEVER), and warns of a move of ours at a position the study lacks (OFF THE STUDY).
   - `node scripts/validate-data.ts ../repworks-data` (a lesson that doesn't read is an error there).
   - `node scripts/audit/audit.ts scan ../repworks-data --study <id>` before the push.
   - Commit the lesson files (a message naming the misses they come from), `git pull --rebase`, push `main`.
   - `notes/<study id>/coordination.md` is kept by the study's record thread alone (since 2026-12-22): do not write
     it. The lessons made, from which misses and the day go in the report, for the coordinator to record.
7. **Report** to the owner: each lesson's title and what it teaches, the misses it comes from, what the
   engine and Maia said where it mattered, and how to see it ("the home page's Lessons card, or the study
   page's Lessons list, or the checklist line N's Lessons").

## Rules

- A lesson teaches the repertoire as it stands; it never changes a move or proposes one.
- Never a claim not checked by a tool; never "best" unless graded great.
- One idea a lesson. A second pattern is a second lesson.
- A lesson he has done is kept; a new one on the same pattern is a new id (the old one stays his record).
- The app plays a lesson exactly as written: test it (`npm run build`, the app with the data repo, or
  read the check's output step by step) before saying it is ready.
