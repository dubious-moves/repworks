---
name: idea-lessons
description: Make idea lessons from an idea deck - turn the owner's idea cards (a deck made by the opening-ideas skill, dense explanations full of stacked conditions) into step-by-step lessons the app plays like a short video (lessons/<study id>/<lesson id>.json in the data repo, the lesson format with a `cards` list), one lesson an idea, a few plain words a step, arrows, highlighted squares, faded pieces, the look-alike position where the move differs, and "your move" steps at each card's position. The lesson is how a card is learned (offered before a new card is asked, its summary on the card's back in place of the long text); the cards stay as the spaced review. Use when the owner asks for idea lessons, for lessons on a deck, a rule or a checklist line's ideas, to make a deck easier to learn, or after a deck gained cards. PLAN.md section 5.311.
---

# Idea lessons: a deck's ideas taught step by step

The owner, 2026-12-22: "Let's improve the idea decks - I want the learning process to be easier and more
enjoyable. My first idea is to use the new 'lesson' format with step-by-step highlights and simplified
texts." His idea cards' backs are dense: one comment of 500 to 1,000 characters with every condition and
exception of a rule, lines in brackets and references to other rules. He learned 17 of the Jobava deck's 43
cards in two weeks, and finished each of the four lessons made from his misses with every move right, three
of them more than once. So the idea is taught by a lesson, and the card stays as what it is good at: one
position asked again on its own schedule.

How the app uses an idea lesson (PLAN.md §5.311):

- it shows first on the checklist lines holding one of its anchors or one of its cards, before the line's
  idea cards and lines (his order: ideas, lines, storm and practice), on the repertoire study's Lessons list
  and on the deck's own page; the home counts the new ones of the next checklist line (§5.320);
- a new card it names offers "Lesson first" before the guess (no title: it would give the answer away), and
  the lesson's end goes back to that card;
- the card's back shows the lesson's `summary` and a button into it, the card's own explanation folded under
  "The card's full text"; a missed card names the lesson;
- its end hands over to its cards ("Now its 3 idea cards"), making them idea cards first when they are not;
- no ladder: once done it is done. The cards are its spaced review.

One batch makes the lessons of one group of ideas (a checklist line's, a rule family's): three to six lessons
(the pilot's three took an Opus subagent about 15 minutes and 250,000 tokens, plus the reading).
Only a session writes a lesson; the app never does. The deck and the repertoire are never changed here.

## The format

The lesson format of `.claude/skills/mistake-lessons/SKILL.md` (read its "The format" first; the reference is
`src/core/lessons/lesson.ts`), with one more field:

```json
"cards": ["PjxBtS11/QxYWrmXq", "PjxBtS11/ip6wTYq1"]
```

Each is `<deck study id>/<chapter id>`: an idea card the lesson teaches. A lesson with `cards` is an idea
lesson. It lives with the repertoire: `lessons/<repertoire study id>/<lesson id>.json`, its `study` the
repertoire's, its `chapter` the chapter holding most of its positions, its `side` the repertoire's.

- **`id`**: `idea-<the idea's number in the deck>-<two or three words>`: `idea-01-early-bf5`,
  `idea-14b-go-to`. The lists show idea lessons in the order of their ids, numbers read as numbers, so the ids
  are the course's order: keep the deck's numbering (pad a single digit: `01`).
- **`title`**: the idea in a few words, no number ("An early ...Bf5: f3, then e4").
- **`summary`**: one plain sentence holding the whole rule. It stands on the back of every card the lesson
  names, in place of the card's long text, so it must be true for each of them and read without the lesson.
- **`source`**: the cards it was made from ("idea cards 1, 1b, 2 and 2b of 1. Nc3 Jobava Ideas").
- **`general`**: `true` on a lesson across chapters ("Moves 2 and 3 against everything"), left out on every other: it is then
  on no checklist line, since a line is one branch, and stands first on the study's list (PLAN.md §5.327). The check asks for it.
- **`anchors`**: the position key (a FEN's first four fields) of every "your move" position that is a position
  of the repertoire study; and, for a card a session linked to a line (`idea-links/<study id>.json`), nothing
  more: the app finds the lesson by the card.

## The work

1. **Clone and read.** The data repo on `main`, pulled. `notes/<study id>/rules.md`, and where they are there
   `deck-rules.md` (the deck's rules as they stand) and the chapter's file in `chapters/`; `corrections.md` and the
   newest entries of `coordination.md` (a deck's card may be waiting for a patch: leave such a card alone and
   say so). Lessons are files of their own and take no lock.
2. **What is missing.** `node scripts/lessons/check.ts ../repworks-data --cover <deck study id>` lists every
   card of the deck with the lessons that name it, those only anchored at its position (a lesson made from
   his misses teaches that position already: read it, and name the card in a new idea lesson only if the idea
   wants its own), and `NO LESSON`.
3. **Group the cards.** One idea a lesson: a rule and the cards under its number (1, 1b, 2 and 2b: the early
   ...Bf5), or one dense card alone. One to five cards; a card is named by one idea lesson only. An exception
   with its own cards is its own lesson; the lesson of the rule says in one sentence that exceptions exist.
   An overview chapter makes no card; the app shows it as the list of its rules' lessons (PLAN.md §5.315), so a rule without one is missing there. A card whose answer its own text calls one of two
   good moves (an unmarked "also good" side line that most players would play) is left out and reported: a
   lesson that agrees with it would mark his natural move wrong.
4. **Read each card as written**: its position (`FEN`), question, explanation with its lines, main line, side
   lines (a `?` shows where a move fails) and `IdeaSource` (the numbers). The repertoire's chapter at those
   positions, with its comments. The lesson must agree with both.
5. **What may be said.** The card's claims were checked when the deck was made (its check, Stockfish and
   Maia): they may be said again in plainer words. Anything the card does not say (a line, "wins a piece",
   what a piece guards, a threat, an evaluation) is checked first, as the opening-ideas skill does:
   `node scripts/ideas/cv.ts look | line | engine | grade | threat | maia` (`<pos>` a FEN or movetext from
   move 1). Never a claim from picturing the board. **The repertoire is right**: every "your move" answer is
   the card's answer, never called "best" unless `grade` says great; no other move is proposed. A card that
   seems unclear or wrong is reported, not corrected.
6. **Write the lesson**: 8 to 14 steps, one idea a step, one or two short sentences (aim under 160
   characters; 280 is the check's limit). No rule numbers, no "see card 2d", no name of a system he did not
   give it. Moves in SAN with their numbers.
   - Open at the position (`moves` from move 1) with the question the idea answers.
   - Show the idea on the board: the move played (`move`), green arrows for our plan, red for their threat,
     `highlight` for the one or two squares that matter, `focus` to fade all but the four to eight pieces
     that matter.
   - The reason in one sentence, as something he can see ("the knight is still on g8, so nothing covers e4").
   - The contrast: the look-alike position where the move is another, started afresh with a `fen`, and the
     one visible thing that decides it.
   - End with the "your move" steps: each card's own position, mixed so that two alike follow each other,
     each with a `hint` that points at the deciding feature without naming the move, and `wrong` answers for
     the natural wrong moves (the other positions' right moves first), one checked sentence each. A second
     right move only where the card marks it an answer (`!`); a card's unmarked "also good" side line is a
     `wrong` answer that says so honestly ("Also fine, but the repertoire plays Nf3 first: …").
   - `speech` where the text would read badly aloud.
7. **Mistake lines** (`"mistake": true`, the red banner): he has not trained these lines, so a wrong move of
   ours is shown only when it tempts: the card shows it as a side line, he played it twice or more all the
   same, or Maia at 2000 or 2200 plays it 15% or more there (the check measures it with `--maia`; UNCOMMON
   below that). Its text never says "you played it" unless he did. Anything else stays a `wrong` answer.
8. **Check, validate, scan, push.**
   - `node scripts/lessons/check.ts ../repworks-data --study <id> --lesson <lesson id> --maia`: every step
     played, each "your move" graded by Stockfish 19 at fixed nodes, and the idea lesson's own rules: every
     card an idea card of the checkout, its position a "your move" step with the card's answer (an error
     otherwise), a move the lesson takes and the card does not, a card's position that is no anchor
     (warnings), the mistake lines by what tempts. Fix every error; answer every warning.
   - The summary against every position it speaks of (PLAN.md §5.324): where the rule is of the form "X against A and
     B, Y against the rest", write it to `notes/<study id>/lesson-rules/<lesson id>.txt` in the data repo (the form: the
     head of `scripts/lessons/rule-check.ts`) and run the check again. WIDER THAN THE MOVES: the study plays something
     else there, so narrow the summary or name the exception in the lesson, then in the file.
   - `node scripts/validate-data.ts ../repworks-data`, `node scripts/audit/audit.ts scan ../repworks-data
     --study <id>`, then commit the lesson files, `git pull --rebase`, push `main`.
   - Read the lesson once more as he will, step by step (the app with the data, or the check's output beside
     `cv.ts look` at each position a sentence describes), and cut every sentence he does not need.
   - `notes/<study id>/coordination.md` is kept by the study's record thread alone (since 2026-12-22): do not
     write it. What was made, for which cards and the day goes in the report, for the coordinator to record.
9. **Report** to the owner: each lesson's title and summary, the cards it teaches, what the check said, what
   in a card seemed unclear or wrong, and where he sees it (the checklist line's Lessons, the study's Lessons
   list, or the idea cards themselves: "Lesson first").

## Rules

- One idea a lesson; an exception is another lesson.
- Plain words, short steps: the lesson is the easy version. Whatever needs a second condition in the same
  sentence is a second step.
- Never a claim a tool did not check, beyond what the card says; never "best" unless graded great.
- The lesson follows the card and the repertoire. When a card's answer or a repertoire move changes (an audit
  batch, a deck patch), the lessons naming it are checked again (`check.ts --study <id>`) and corrected in
  place, under their ids: a lesson that teaches a move the repertoire no longer plays is worse than a changed
  one. Say so in the report.
- The order to watch a checklist line's lessons in goes into `lesson-order/<repertoire study id>.json` in the data repo
  (PLAN.md §5.329; the format at the head of `src/core/lessons/order.ts`): the line's list and "Next lesson" follow it. Write
  a new line's order there, not only in the report; `validate-data` names a lesson that is gone.
- A lesson made from his misses (`mistake-lessons`) is another kind: it has no `cards`, comes back on its
  ladder, and shows his own wrong moves. Both kinds may teach the same position.
