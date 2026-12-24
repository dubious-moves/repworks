# Merging his answers and edits

When `status` names lists to merge ("merge the answers of …"), before anything else of the batch.
`$A`, `$D`, `$S`, `$B` are the core's.

```sh
$A base $D --study $S                                    # the commit his edits are counted from
node scripts/review-answers.ts $D --study $S             # No and notes first
node scripts/chapter-diff.ts $D@<base> $D --study $S --max-lines 0
```

- A list still has open positions and he has not said he is done: **stop**, say what is open. (If
  he says he is done, the open positions count as not answered.)
- Read each answer as `rules.md` section 5 says: OK keeps the change; No without a note undoes it;
  No with a note does what the note says (unclear: ask, in the next list, high priority); a note alone is an
  instruction or a question; his own edit of an item wins. His edits in the app are already in the
  chapter: read them, learn from them, never undo one.
- **Counts** (PLAN.md §5.310): `review-answers.ts`, `tally`, `status` and the ledger count a list by its own items,
  whatever other lists are open. A position the app shows under a newer list, because that one has an item there
  too, is counted in each, and the words say how many are.
- **Where a position stands** (PLAN.md §5.310): under each, `Now:` names the chapters that hold it, in every study of the
  side. `NOT IN ITS CHAPTER` or `NOWHERE`: a swap or a cut since the list was made took it away, so read what his answer
  can still mean before anything is written.
- **Levels** (PLAN.md §5.265): `review-answers.ts` names each position's level and marks an OK given by
  "OK all low" or "OK all open" (`(by "OK all low")`). Such an OK is his OK; but a position he waved through
  that he later corrects in the app, or a No on a medium or low one, says the level was wrong: note it in
  `corrections.md` (`Kind: a level too low`) so the next lists put that kind higher.
- **The moves his answers bring** (a move he asks for, an answer to a reply he adds) are chosen over all the panel's
  rows and screened before the push like every move of ours a batch writes: `moves --since <base>`, then `screened`
  exits 0 (SKILL.md rule 13, PLAN.md §5.266). His own edits since the base are screened by the same run: a flag on a
  move of his is reported, a question in the next list where it stands, never a change unasked.
- What his answers ask for becomes ops (`$B/ops.json`, or a folder `answers-<date>` of its own when
  the batch's pass is not ready), applied with `apply` and checked as the pass's file says. A move
  he asks for that needs a decision goes through pass 1's judgement. **The answers' ops and the
  pass's ops written against one base** are applied together, in one command and in that order:
  `$A apply $D --study $S --ops $B/answers-ops.json,$B/ops.json --base $(cat $B/base.txt)` (each
  file's ops onto the base, one merge with his edits). One at a time, the second is refused once
  the first is committed (its base is behind a session's commit); PLAN.md §5.233.
- **Batches made on different bases** (a merge of several batches, PLAN.md §5.258): give each file its own
  base, `--ops $B1/ops.json@<its base>,$B2/ops.json@<its base>` (or `--ops` once a file, as Git Bash
  wants), in the order they go in. `apply` checks for each file that the chapter files its ops touch
  have no commit since its base (by his device or a session, the last batch's own commit included) and
  applies all of them on HEAD; one that has is refused with the commits named, and nothing is written:
  make that batch's ops again on the chapter as it stands, or apply it on its own with `--base` (the
  three-way merge) where the commit since is his. Read each file's line (`base …, N chapter file(s); no
  commit to them since`) into the report.
- **Write every No, note and edit into `corrections.md`** under its type (move, drilled or
  clickable, wording, format), with the full line, his words, and its **kind** at the end (`Kind: an
  equal eval given as a reason`: the same words as an earlier entry when the reason is the same).
  A kind written for the second time with no rule in `rules.md` saying it: write the rule's
  wording and ask him in the next list (a question, high priority); note it under "Rules proposed" so it
  is asked once. His OK puts it into `rules.md` as a rule of its own number, under its section: one or two lines, what
  holds now, with the date and his deciding words. A rule for one chapter goes into its file in `chapters/`, one of the
  deck as `deck-rules.md` says, where the study has them. A rule it replaces is taken out, not struck through, and how
  it came about goes to `archive/`: `rules.md` is read whole by every batch (`check` names it when it grows too long).
- **Before a list is removed**: `$A tally $D --study $S --list <name>` (`--dry-run` to read it
  first) counts it into `audit.json`'s `batches`. Then `git rm` the list, update `audit.json` (a
  subtree he accepted is `closed`; a chapter whose pass 1 list is merged has `"moves": { "state":
  "done" }`), and commit: `session: <study>, answers merged`.
- **A pass 2 list holds questions**, most of them a drilled line that would end sooner or become a clickable line (PLAN.md
  §5.325): nothing of it is in the chapter yet. An OK is his yes to the recommendation: apply that part of the batch's
  `ops-shorter.json` (made again where the chapter changed since). A No leaves the line drilled, and it is not asked again
  without something new. His edits to a pass 2 subtree are simply in the chapter, merged by the next `apply` three-way (his
  field wins), and noted in `corrections.md` when they correct a session.
