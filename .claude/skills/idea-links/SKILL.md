---
name: idea-links
description: Connect the owner's idea-deck cards to the parts of his repertoire they belong to, so the checklist's "Idea cards" (PLAN.md §5.271) shows them. The app already finds a card by its own position on a checklist line's lines; this finds the cards it can't (a rule about where a bishop goes, holding in every line of an opening), judges where each belongs and writes `idea-links/<repertoire study id>.json` in the data repo. Use when the owner asks to link, connect or scan idea cards or ideas to the repertoire, a checklist line or an opening, or after a new idea deck or a changed repertoire. PLAN.md section 5.276.
---

# Idea links: which idea cards belong to which part of the repertoire

The checklist page's "Idea cards" under a line lists the enrolled idea cards whose own position is on
the lines through that line's end (its lead-up and everything below), by any move order (§5.271). A
card that has no position there but belongs there is found only if a link says so (§5.276):
`idea-links/<repertoire study id>.json` in the data repo, `{ "format": 1, "links": [{ "deck", "cid",
"at": "1. e4 c5 2. c3", "why" }] }`. A link means: this card belongs to every line that passes through
the position `at` (moves from the start), as if it stood there. Nothing else reads it; the owner's
checklist shows the card there with "linked: <why>".

## The work

1. **Clone the data repo** (the private one, as the audit does) on `main`, pull, and read the study's
   `notes/<study id>/` if it exists (`rules.md`, `deck-rules.md`, `coordination.md`): the lock applies if the owner is
   editing the study (`audit.ts gate`); a links file is a file of its own, written by no device.
2. **Scan**: `node scripts/ideas/links.ts scan ../repworks-data --study <repertoire study id or name>
   [--side white|black] [--deck <deck study id>]`. It lists every card of every idea deck (enrolled or
   not) as ON THE LINES (a position of its own is on the repertoire's lines: nothing to do), LINKED, or
   UNPLACED. For each unplaced card it gives what to judge by: the repertoire positions its
   explanation's lines reach ("its explanation's lines reach: …") and where the other cards of its rule
   (`IdeaRuleNo`) sit. `--json` for the data.
3. **Judge each unplaced card** (and nothing else: a card that is on the lines is the app's):
   - Read the card (its chapter in the deck study: question, explanation, main line) and the part of the
     repertoire it speaks to. The question is the owner's: "would he want to meet this card when he
     learns that part of the repertoire?" A rule about the f8-bishop belongs where the bishop
     decides, not to every line.
   - Link it at **the position that opens the part**: the position after the move that starts the
     opening or variation it belongs to (`1. e4 c5 2. c3` for "the Alapin"), not at a line's end: the
     card then belongs to every checklist line through that position, and to none outside. A card that
     holds in two parts gets two links. A card that belongs to no part of this repertoire (another
     opening's) gets none; say so in the report.
   - Where the card's rule has other cards on the lines, link its siblings the same way unless the card
     breaks the rule on purpose. The explanation's lines are evidence of where the card holds, not an
     instruction: a line the repertoire leaves is not a place the card belongs.
   - `why`: one sentence, what the card has to do with that part, in the owner's chess words. It is
     shown beside the card on the checklist.
   - A claim about a position (a piece loose, a break works) is checked with `scripts/ideas/cv.ts`, as
     the opening-ideas skill requires; links that only say "this idea is about this opening" need none.
4. **Write**: put the entries in a JSON list `[{ "deck", "cid", "at", "why" }]` and run `links.ts add
   <data repo> --study <id> --file links.json` (`--dry-run` first). It checks each entry (the card
   exists, `at` plays and is a position of the study's lines, a reason is given) and writes the file in
   one stable form, adding what is not there already. Then `links.ts check` (stale links named, exit 1; redundant ones
   named and kept, §5.303; `changed since`: the rules below),
   `node scripts/validate-data.ts ../repworks-data`, commit and push the data repo's `main`.
5. **Report** to the owner: how many cards were on the lines, how many linked (by part of the
   repertoire), how many left unplaced and why, any stale link. Say what was judged by reading and what
   by a tool.

## Rules

- Never edit a deck or the repertoire here: links only. A card that seems wrong or missing goes in the
  report.
- Never link a card to a position the study's lines don't reach (the tool refuses it).
- A checklist line follows "transposes to" notes (PLAN.md §5.303): a card ON THE LINES is found by every checklist
  line whose lines reach its position, past a note too. Never link a card only to bring it under a checklist line
  that reaches it by a note. `links.ts check` names such links "redundant (kept)", with the checklist lines; leave
  them, or remove them by hand only at the owner's word.
- A re-run after the repertoire or a deck changed: `scan` names the stale links (a card gone, a position
  no longer on the lines); remove those entries from the file by hand, or ask the owner.
- `links.ts check` names a link **changed since** it was written (PLAN.md §5.309): the position stands, but the repertoire
  now plays another move of ours on the way to it, at it, or against the first reply below it. Read its reason again: take
  the entry out by hand, or write it anew, where it no longer holds (cards 13 and 13b's "bxc3 and Bd3, h4" after 5. Bd3
  became 5. Ne2); a reason that still holds stays. Run it after every batch that changes a main move of the repertoire.
- Idea cards must be enrolled (the deck study's ☰ menu, Make idea cards) before they show on the
  checklist: say so if the owner has none enrolled.
