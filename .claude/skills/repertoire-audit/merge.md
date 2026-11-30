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
  No with a note does what the note says (unclear: ask, in the next list, marked); a note alone is an
  instruction or a question; his own edit of an item wins. His edits in the app are already in the
  chapter: read them, learn from them, never undo one.
- What his answers ask for becomes ops (`$B/ops.json`, or a folder `answers-<date>` of its own when
  the batch's pass is not ready), applied with `apply` and checked as the pass's file says. A move
  he asks for that needs a decision goes through pass 1's judgement. **The answers' ops and the
  pass's ops written against one base** are applied together, in one command and in that order:
  `$A apply $D --study $S --ops $B/answers-ops.json,$B/ops.json --base $(cat $B/base.txt)` (each
  file's ops onto the base, one merge with his edits). One at a time, the second is refused once
  the first is committed (its base is behind a session's commit); PLAN.md §5.233.
- **Write every No, note and edit into `corrections.md`** under its type (move, drilled or
  clickable, wording, format), with the full line, his words, and its **kind** at the end (`Kind: an
  equal eval given as a reason`: the same words as an earlier entry when the reason is the same).
  A kind written for the second time with no rule in `rules.md` saying it: write the rule's
  wording and ask him in the next list (marked "look first"); note it under "Rules proposed" so it
  is asked once. His OK puts it into `rules.md` with the date.
- **Before a list is removed**: `$A tally $D --study $S --list <name>` (`--dry-run` to read it
  first) counts it into `audit.json`'s `batches`. Then `git rm` the list, update `audit.json` (a
  subtree he accepted is `closed`; a chapter whose pass 1 list is merged has `"moves": { "state":
  "done" }`), and commit: `session: <study>, answers merged`.
- Pass 2 has no lists: his edits to a pass 2 subtree are simply in the chapter, merged by the next
  `apply` three-way (his field wins), and noted in `corrections.md` when they correct a session.
