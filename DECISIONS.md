# Repworks: decisions for combining mistake-lab, lichessable and q_extension

Status: draft of 2026-10-05, written before planning started, revised the same day after a
review, then by the planning session, then with the owner's answers to the planning session's
questions, then with the organization the owner created. Each revision is described at the end.
Everything marked **Decided** was agreed in discussion, answered by the owner, or settled as a
technical call in planning; **Open** items are for the owner. `PLAN.md` is the plan built on
this file; the owner approved it, and nothing is built yet.

Working name for the new project: **Repworks** ("rep" is both repertoire and a gym repetition;
chosen 2026-10-05 as a working name and open to change). Code repo: `dubious-moves/repworks`
(created by the owner as `skAeglund/repworks` and transferred into the organization
`dubious-moves`, D17; it holds the plan and nothing built). Data repo, suggested:
`skAeglund/repworks-data` (private, not yet created).

## Purpose

One personal site that replaces three tools: study editing (the part of Qchess that matters),
repertoire review and training, a practical-eval explorer, game-mistake review, and the
lichessable training features (auto-play of proven moves, intuition storm, puzzles, key and
difficult moves, show and grade, mistake drills). Single user, several devices (desktop, Android
phone), used daily.

The owner will stop reviewing on Chessable. Every lichessable feature that still makes sense
without Chessable comes over, working on the site's own studies instead of Chessable courses.

## Source projects

| Project | Repo | What it is | What it contributes |
| --- | --- | --- | --- |
| mistake-lab | github.com/skAeglund/mistake-lab | Single-file PWA (`index.html`, ~30k lines, vanilla JS, chess.js 0.10.3, chessboard.js) plus a Node analyzer (`analyzer/`) | SRS (FSRS-5), repertoire trie and deviations, drills, plan cards, notes, analysis mode, Maia in the browser, Gist sync. Read `docs/architecture-reference.md` first |
| q_extension | github.com/skAeglund/q_extension | Chrome extension for qchess.net plus offline Node tools | `src/pe/*.js` (Practical search, rounds, providers, limiter; free of `chrome.*`), repgen, deeprep, explorerdb, pgnclean, cdbexplore. The extension itself is glued to Qchess's internals |
| lichessable | github.com/skAeglund/lichessable | Chrome extension for Chessable (`content/lichessable.js` ~51k lines) | Training features, specified in `CLAUDE.md` and the `DESIGN-*.md` files. Bound to Chessable's DOM and MoveTrainer |
| puzzle-explorer | github.com/skAeglund/puzzle-explorer | A puzzle-training app (web and Capacitor Android) with a modular, tested `lib/` (FSRS, Lichess OAuth and study import, Gist sync, offline caching) | The build that publishes the dataset, and modules worth extracting (see "What carries over") |
| puzzle-explorer-data | github.com/skAeglund/puzzle-explorer-data | The published dataset (4,096 index shards and 4,096 body shards, ~5 GB), served from GitHub Pages | Data for "puzzles from games that played your lines" (`DESIGN-storm-puzzles.md`) |

Reading status: the planning session read DECISIONS.md, mistake-lab's architecture doc in full
and its FSRS, position key, OAuth, sync and service worker code; q_extension's CLAUDE.md,
`src/pe/*.js`, `tools/repgen/pgntree.mjs`, `tools/explorerdb/server.mjs` and the clickable-line
code in `main-world.js`; lichessable's CLAUDE.md, README, `DESIGN-ui-inventory.md`,
`DESIGN-autoplay.md`, `DESIGN-storm-puzzles.md`, the section map and pipeline of
`DESIGN-intuition-storm.md`, the introductions of the other design docs, and
`content/puzzles.js`; puzzle-explorer's `lib/` headers, `posKey.js`, `fsrs.js` (tests run),
`build-index.js` and `sw.js`. It also read lila's and scalachess's PGN export and import code,
GitHub's documentation source, and the Local Network Access spec. After the owner's answers it
also read Qchess's study page source: its PGN writer, the study download, folders and the study
API. `PLAN.md` §2 lists each claim and how it was checked.

## Decisions

### D1. New repository; extract, don't rewrite (Decided)
Start a new repo. Use mistake-lab, q_extension and puzzle-explorer as sources to extract
modules from, not as a base. Reasons: mistake-lab's eight interacting mode flags and manual DOM
rebuilds would get worse with study, train, storm and auto-play added; the projects use three
chess.js versions; none has a module structure. puzzle-explorer's `lib/` is the exception: its
modules are pure and tested, so they are the preferred copy source where they overlap
mistake-lab (FSRS, Lichess OAuth, study ID parsing). mistake-lab stays in use until its features
have moved over. Existing progress carries across through a one-time conversion (D15), not by
keeping mistake-lab's formats.

### D2. Single user, no accounts, no backend (Decided)
Static site. No server to run or secure. Revisit only if other people are ever to use it.

### D3. The site owns the studies (Decided)
- The site's own study store is the source of truth. Qchess and Lichess are import sources only.
- Import is manual, one study or PGN at a time: a Qchess study through its export script (D18),
  a Lichess study's PGN via OAuth, the owner's Chessable export (D14), repgen/deeprep PGN, or any
  PGN file. After import, edit only in the new site. Nothing syncs back to Qchess or Lichess. An
  import always creates a new study, with its source recorded.
- A study is chapters; each chapter is a tree of nodes with comments, NAGs, board annotations
  (`[%cal]`, `[%csl]`) and a perspective (which side the repertoire is for).
- **PGN is the canonical format, in Lichess's dialect**, as lila and scalachess write it (read
  from their source, 2026-10-05):
  - headers: `[Orientation]` for the perspective (exported only when `orientation=true` is
    requested, so imports request it), `[FEN]`/`[SetUp]` for custom starts, `[StudyName]`,
    `[ChapterName]`;
  - comments as ` { text }`, then the node's shapes in a separate ` { [%csl …][%cal …] }`;
  - comments by other authors carry `[%anno "Name", id]`;
  - glyphs 1–6 as a SAN suffix, others as ` $n`;
  - `1. e4`, with `1... e5` only after a comment or a variation;
  - the movetext on one line.

  Lichess deletes `{` and `}` from comments when they are saved, normalizes whitespace and caps
  a comment at 4,000 characters. On import it merges several comments by one author on a move
  into one, joined with a newline.
- **Reading and writing**: chessops parses (with `emptyHeaders`, so headers are kept exactly);
  the site's own writer writes the dialect, because chessops's `makePgn` doesn't (it writes
  NAGs as `$n`, numbers Black's moves differently, and drops `}`). A planning prototype of that
  writer reproduces Lichess-format movetext byte for byte.
- **Node identity** is its path of canonical SANs (chessops `makeSan`). Import canonicalizes, so
  siblings never share a SAN, even when the source writes Chessable's over-disambiguated
  `Ndb5`. No node IDs are needed.
- "A round-trip loses nothing" is a test, not an assumption. The suite is built from real
  Lichess exports of a test study the owner creates, and also from the owner's real studies,
  which are kept in the private data repo. It covers:
  - custom start FENs;
  - a comment before the first move;
  - several comments on one move (text plus shapes, and other authors);
  - chapters with Black's perspective.

  A `}` inside comment text cannot occur in a Lichess export, so that case becomes "text typed
  with braces is sanitized as Lichess would". Exports must come back byte-identical; other
  writers' PGN (repgen, deeprep, Qchess) must reach a fixed point after one write.
- Keep comment text raw; parse clickable lines at render time (as q_extension does).
- **Cards** attach to position key plus move, not to a node, so transpositions share a card. A
  repertoire move's card ID is `r|<positionKey>|<uci>`, with standard UCI (`e1g1`; chessops
  spells castling `e1h1`, so it is normalized). The position key is defined once (D10).
  mistake-lab's `r_<positionKey>` keys a position, not a move; those states are not migrated
  (D15, D19).
- **Notes are PGN comments.** A position's notes are the comments on every node that reaches
  it, shown together. No separate note store. mistake-lab's standalone position notes become a
  "Notes" reference study, one chapter per position (D15).
- **Conflicting moves.** If two chapters for the same side play different moves in the same
  position, the user may play into either line: both moves are accepted there, and training
  follows whichever line was played (lichessable's auto-play already keeps a set of proven moves
  per position). Each move keeps its own card. If that proves infeasible in some mode, the site
  flags the position as a repertoire conflict instead of guessing.
- **Repertoire studies and reference studies.** Every study is marked as one or the other.
  - Repertoires are the owner's own lines, combining their own ideas with ideas from several
    courses. Only repertoires create SRS cards, take part in drills, auto-play and storm, and
    raise move conflicts.
  - A reference study holds a bought course (or any other source) kept for comparing ideas. It
    is read and browsed, never trained.
  - Repertoire coverage (lichessable §21) and the course tree compare a reference study with a
    repertoire.
  - Importing a reference study is the same manual one-at-a-time import.
- Size: about 400-800 repertoire variations in total, both colours. Small: a few hundred KB of
  PGN. Reference studies add to that and may be larger.

### D4. Storage and sync (Decided)
- Truth: a **private GitHub repo** holding one PGN file per chapter, a `study.json` per study
  (name, kind, chapter order), and the progress logs (below). Every sync is a commit, batching
  the edits made since the last one, which gives history and undo.
  - Layout: `studies/<sid>/study.json`, `studies/<sid>/<cid>.pgn`,
    `progress/<device>/<YYYY-MM-DD>.jsonl`, `devices/<device>.json`; a study's review order
    `priority/<sid>.json` (2026-12-04, PLAN.md §5.251).
  - IDs are 8 random characters.
  - A chapter file keeps every header as imported, `StudyName` included, so a stored chapter
    is its Lichess export. `study.json` is the truth for the study's name, and a rename
    rewrites `StudyName` in its chapters in the same commit.
  - `PLAN.md` §4.4 has the details.
- The data repo must be created non-empty (with a README): GitHub cannot create a branch in an
  empty repository.
- Each device keeps a local copy in IndexedDB and works offline. The local copy is a cache; the
  repo is the truth. The app requests persistent storage and syncs on open.
- **Writes** are commits that name the version they are based on; a stale write is refused, so
  the app pulls, merges and retries. Two ways to commit several files atomically, both checked
  in GitHub's documentation:
  - GraphQL `createCommitOnBranch` with `expectedHeadOid`: **one** content-creating request per
    sync;
  - the REST Git Data API: a tree with inline file contents, a commit, then a ref update with
    `force: false`, which is refused unless it is a fast-forward. That is **three** requests.

  GitHub allows 500 content-creating requests an hour per account, across all devices, so the
  default is GraphQL, with REST behind the same interface as the fallback. Phase 0's first step
  (a live spike from the browser) confirms the GraphQL path with a fine-grained token, and the
  exact error for a stale head, before sync is built on it.
- **Reads**: REST ref (conditional, with `ETag`; a 304 doesn't count against the rate limit),
  then the recursive tree, then raw blobs. Content is cached by blob SHA, so a file is
  downloaded once per version.
- **When**: push 30 s after the last change, at most once a minute per device, and when the app
  is hidden; pull on start, on focus, on reconnect and every 5 minutes while visible.
- **Studies merge** three-way by move path (base = the version both sides last agreed on), in a
  pure, heavily tested function:
  - Comment text edited on both sides keeps both versions, joined with a visible conflict
    marker, so no text is lost.
  - Other same-node clashes (NAGs, sibling order, headers): last writer wins, where **"last
    writer" means the device that syncs later**. Per-attribute edit times would cost a lot for
    rare, harmless clashes.
  - Shapes merge as a set: an arrow added on either side stays, one removed on either side
    goes, and there is no clash.
  - Edit beats delete: if one side deletes a subtree and the other edited inside it, the edited
    nodes and the path to them are kept and flagged.
  - Replacing a move in the middle of a line is a delete plus an add, so the rule above applies
    to anything edited under the old path on the other device.
  - A chapter or study deleted on one side and edited on the other is kept and flagged.
  - A changed start FEN: the changing side's tree wins, and the other side's edits are kept as a
    conflict copy of the chapter.
  - A file the app cannot parse is never rewritten.
  - **Flags are git-style markers in PGN comments** (`<<<<<<<` … `=======` … `>>>>>>>`, and
    `<<<<<<< kept: …` for edit beats delete). The conflicts list is every comment carrying a
    marker; resolving one is an ordinary edit. So any device sees the same conflicts, and
    nothing outside the PGN needs syncing.
  - A planning prototype passed these rules on 20,000 random concurrent edits, and converged on
    3,000 random two-device runs.
- **Progress is an append-only log, not a merged state.** Each device appends review events to
  its own files and never writes another device's. SRS state (FSRS) is computed by replaying all
  devices' logs in time order. Two devices never write the same progress file, so progress needs
  no merge, no tombstones and no last-writer-wins, and a review done offline on one device can't
  be lost to another. Rules that mistake-lab's merge spells out by hand (earliest
  `firstReview`, union of `recidGraded`) fall out of the replay. Notes are authored content and
  merge with the studies, not here.
  - **Files**: one per device per UTC day (`progress/<device>/<YYYY-MM-DD>.jsonl`), so a sync
    uploads one day's events, not a month's. The owning device compacts a closed month into
    `<YYYY-MM>.jsonl` in one commit.
  - **Events**: one JSON object per line, `{v, n, t, k, …}`, where `n` counts up per device and
    (device, `n`) is unique. Unknown kinds are skipped by readers and kept by compaction.
  - **Tabs**: two tabs of one browser share a device ID, so sync runs under a Web Lock.
  - **Lost answers**: commit messages carry `repworks-sync: <device>:<seq>`. A commit whose
    answer was lost is found and adopted rather than merged twice, which the prototype showed
    would nest conflict markers.
  - **Lost storage**: a device that has lost its local storage gets a new device ID; its old
    files stay as they are.
  - Rough size: 200 reviews a day is a few MB a year. A periodic snapshot can be added if replay
    gets slow; it is per card, so it should not.
- Auth: a fine-grained personal access token limited to that one repo (Contents read/write).
  - First-time setup on a device: open the site with `#setup?repo=…&token=…` (typed, pasted or
    from a QR code). The app removes it from the address bar at once.
  - GitHub allows no expiry for a personal account's fine-grained token. It revokes a token
    unused for a year, and any token pushed to a public repo or gist.
  - The app shows a clear prompt on 401 and keeps local work.
- Phone: Android with Chrome, installed as a PWA.
- A cloud Claude session can write PGN (e.g. repgen output) into the same repo; the merge handles
  two writers. The data repo carries a README describing the format, and the code repo a
  `validate-data` script to run before pushing.
- Alternatives considered: Cloudflare Worker + D1 (more infrastructure; only if GitHub's write
  latency bothers), Dropbox app folder (no history or Claude access), Gists (all-gist token
  scope, whole-file rewrites). Not chosen.
- Verified limits (GitHub's documentation source, 2026-10-05):
  - 5,000 requests/hour;
  - ≤100 concurrent requests;
  - ≤900 REST points/minute (GET 1, write 5);
  - ≤80 content-creating requests/minute and ≤500/hour;
  - blob reads up to 100 MB; recursive tree ≤100,000 entries / 7 MB;
  - git warns above 50 MiB and refuses above 100 MiB.

### D5. Data tiers (Decided)
| Tier | Examples | Where |
| --- | --- | --- |
| Authored | studies (comments are the notes) | IndexedDB + synced repo (merged) |
| Progress | SRS reviews, mistake log, pins, storm and puzzle results | IndexedDB + synced repo (per-device append-only logs) |
| Derived | SRS state, repertoire index, parsed chapters, analyzed games, eval cache, puzzle index | local, cached by source blob SHA, with export; not in the small synced files |
| Cache | explorer and ChessDB answers, puzzle shards | local only |

Where the analyzer's game output lives (the data repo with the analyzer as its only writer, or
the Gist during the move) is settled in Phase 5.

### D6. Board and rules library (Decided)
- Board: **chessground** (Lichess's board; GPL-3.0-or-later). It replaces mistake-lab's
  hand-built overlay layers (arrows, circles, ghost arrows, last move, premove, touch handling)
  and lichessable's static board layer. It starts arrows only on right-click or Shift, so the
  phone gets a draw-mode button.
- Licence: the site's code is **GPL-3 and public**. The private study data lives in a separate
  repo. Owner confirmed GPL-3 is fine.
- Pieces: cburnett, self-hosted. chessground's npm package already embeds them in
  `assets/chessground.cburnett.css`; their licence is GPLv2+ (lila's COPYING.md), compatible with
  GPL-3.
- Rules in the app: **chessops** (Lichess's library, GPL-3.0-or-later, same author as
  chessground). Its PGN tree has variations, comments before moves and variations, several
  comments per move, NAGs and `[%cal]`/`[%csl]` parsing, and it gives chessground its legal
  destinations directly. Tested 0.15.1.
- chess.js 1.x is unsuitable for studies: 1.4.0 silently drops variations and NAGs, and throws
  on two comments after one move, which is how Lichess writes a comment plus arrows. That is why
  q_extension wrote its own `repgen/pgntree.mjs`.
- Rules in the tools: **chess.js 1.x** stays (`src/vendor/chess.js`, 1.4.0). explorerdb and
  deeprep rely on its internals (`_makeMove`, `_hash`) for speed.
- The two libraries meet only through the shared position key (D10), which is tested against
  both.

### D7. UI (Decided)
Keep mistake-lab's UX as a spec, not its code: board-first mobile layout, drawer, 44 px tap
targets, wake lock during drills, feedback below the board, `touch-action` handling, and no
`orientation` in the manifest. Build with Vite and TypeScript, **Preact with
`@preact/signals`**, and an explicit state machine for the app's modes instead of boolean
flags.

Why Preact:
- the largest body of familiar patterns for the sessions that will write the code;
- 4 KB;
- JSX checked by the same `tsc`;
- signals redraw only the two notation nodes that change on each move.

Svelte 5's runes and Solid's reactivity rules are both easy to get subtly wrong. chessground is
imperative and fits any of them.

TypeScript is limited to syntax Node can strip without a build (`erasableSyntaxOnly`: no enums,
no namespaces, no parameter properties; relative imports carry `.ts`), so the pure-logic tests
run directly with `node --test` in the no-build harness style, as in q_extension. Checked: Node
22.22 runs a `.ts` test importing chessops with no build (type stripping is on by default from
Node 22.18; the owner has 24.14.1). JSX stays in `src/ui`. UI smoke tests use Playwright.

### D8. Heavy work stays offline; the tools wait (Decided)
The analyzer (native Stockfish over games), repgen, deeprep, explorerdb and cdbexplore stay
desktop Node tools. They emit PGN or JSON that the site imports. The game-mistake features load
lazily, so the study and training views never wait on them. The 11.8 GB explorer index cannot
live in a browser.

The tools stay where they are for now: repgen, deeprep, explorerdb and cdbexplore in
q_extension, and the analyzer in mistake-lab (`analyzer/analyze.js`, not in q_extension as this
file first said). Retiring mistake-lab's PWA does not remove its analyzer. q_extension's notes
already record that a long `explorerdb all` run must not have its checkout changed under it. The
new repo copies `src/pe/*.js` at the start; moving the tools across comes last, once nothing
long-running depends on their current location.

### D9. Lichess access (Decided)
- Lichess OAuth (PKCE, redirect flow, no server) for the explorer token and study import, as
  mistake-lab and puzzle-explorer do. The token lives on each device, never in a repo.
- The PKCE verifier goes in localStorage, not sessionStorage. On Android the redirect may land
  in a Custom Tab rather than the PWA window, and only origin storage is shared between them (to
  confirm live in Phase 0).
- The explorer limit was measured in q_extension: a token bucket of about 23, refilling at about
  18.5-19 a minute, per token or account. Carry over `src/pe`'s limiter. The explorer answers a
  web page (checked live: 401 without a token, any origin allowed, `Authorization` allowed in
  preflight).
- ChessDB: the client only ever asks `queryall` and `querypv`; `queue` and `store` spend a
  volunteer network's compute and are an explicit choice, never a default. Note that
  `src/pe/providers.js` *does* call `queue`/`store` (the search's `provider.analyse`), so the
  site's provider leaves `analyse` out unless the owner switches it on. ChessDB answers a web
  page (checked live: it echoes the page's origin in `Access-Control-Allow-Origin`).

**Local explorer (optional).** `explorerdb serve` exists on one desktop only. Where it is
configured and reachable, the site uses it instead of Lichess's explorer (no token, no limiter),
as q_extension's `providers.js` does; everywhere else, Lichess's explorer as usual. Checked:
- Chrome 142 and later lets an HTTPS page call `http://localhost` after a one-time permission
  prompt (Local Network Access: the `loopback-network` permission). There is no preflight, and
  `http://localhost` is exempt from mixed-content blocking.
- Ordinary CORS still applies, and `explorerdb serve` sends no `Access-Control-Allow-Origin` and
  refuses `OPTIONS`. It needs that header for the site's origin: a small change in q_extension,
  made in Phase 2 when no long run depends on its checkout.

### D10. One position key (Decided, rule corrected)
Cards, notes, transpositions, the opening index and the puzzle dataset all key on the first four
FEN fields, and the sources disagree on the en passant field:
- mistake-lab's `fenPositionKey` keeps it when the capture is pseudo-legal (a side-to-move pawn
  beside the target square, on the right rank);
- puzzle-explorer's `posKey.js` (mirrored in lichessable's `content/puzzles.js`) implements the
  same pseudo-legal rule;
- chess.js 1.x `fen()`, chessops's `makeFen` and Lichess keep it only when the capture is legal.
  They differ from the pseudo-legal rule when the neighbouring pawn is pinned, or when the
  capture would expose the king along the rank.

The puzzle dataset is published and can't change, so the site takes **its** rule. That rule is
the legal one: `build-index.js` keys FENs from chess.js 1.4.0, which carry only legal en passant
squares, so the pseudo-legal check never removes anything. Checked: 1,763,576 published keys,
from every 16th shard, are all unchanged by chessops canonicalization (3,810 of them carry an en
passant square), and each hashes to its shard.

**`positionKey(fen)` = the first four fields of chessops's canonical FEN** (`parseFen` →
`Chess.fromSetup` → `makeFen(pos.toSetup())`). That gives legal en passant only, castling rights
normalized and clocks dropped. It applies to every FEN, whichever library produced it.

Its tests cover:
- a pinned neighbouring pawn (diagonal and horizontal);
- capturable and non-capturable double pushes;
- two neighbours with one pinned;
- the same position as written by four libraries;
- about 2,000 published keys (CC0) as fixed points;
- agreement with mistake-lab's key everywhere except illegal captures.

Migration (D15) re-keys mistake-lab's data through the same function and reports every key that
changes; almost none should.

### D11. Maia (Decided; was open question 3)
- The model mistake-lab ships (`maia3_simplified.onnx`, 45,683,686 bytes, plus the two move
  tables) is byte-identical to CSSLab/maia-platform-frontend's, whose repository is GPL-3.0 with
  no separate model licence.
- Repworks vendors it under GPL-3 with attribution, along with onnxruntime-web, not from a CDN.
- At 43.6 MiB it fits GitHub Pages (git warns from 50 MiB); mistake-lab already serves it there.
  Cloudflare Pages' 25 MiB file limit would need it split.

### D12. Puzzle data (Decided; was open question 7)
- Served from the existing puzzle-explorer-data GitHub Pages site, read as lichessable reads it
  today, with the base URL a setting.
- The published site is ~5 GB, above Pages' documented 1 GB, so it is served at GitHub's
  discretion; puzzle-explorer's README documents an R2 fallback.
- Repworks has its own origin (D17), so the fetches are cross-origin and rely on GitHub Pages
  sending `Access-Control-Allow-Origin: *`. Phase 0's spike checks it (`PLAN.md` §4.2), since
  github.io is unreachable from the planning container.

### D13. The Practical column runs in the browser (Decided; was open question 5)
- `src/pe/search.js` and `rounds.js` are pure and take their providers injected, which is how
  the extension already ran them. The site runs them in a Web Worker, with chessops as
  `provider.child`, against Lichess's explorer and ChessDB, or the local explorer where there is
  one.
- What the tools precompute (repgen, deeprep) arrives as PGN through import, comments included.
- There is no separate precomputed store.

### D14. Chessable courses become PGN through the owner's own script (Decided by the owner, 2026-10-05; `PLAN.md` §8, question 3)
- The owner already has a script that exports Chessable courses to PGN, so nothing is built in
  lichessable for it.
- Its output imports like any other PGN file (D3). Bought courses become reference studies, kept
  only in the private data repo (Constraints).
- A sample of its output joins the private round-trip fixtures (`PLAN.md` §4.5 (b)).
- It doesn't depend on lichessable, so retiring lichessable sets it no deadline.

### D15. Migration of mistake-lab's progress (Decided in approach; was open question 6)
A one-off conversion, run first as a dry run with a report:
- Read the Gist with a token entered once.
- `positions[pid].srs` becomes one `snapshot` event per card at the start of the log, re-keyed
  through D10:
  - `p_<key>` becomes `p|key`;
  - game items become `m|…`;
  - `r_<key>` repertoire states are left behind and counted in the report. The site's own
    repertoire cards start new in Phase 1, months before this migration (D19), and a migrated
    state would overwrite them.
- The `snapshot` event kind arrives with this migration; nothing earlier needs it.
- Notes become a "Notes" reference study.
- Plan-card enrolments, custom deviations and dismissals become events.

Studies need no migration: they are imported manually (D3). Details in `PLAN.md` Phase 5.

### D16. Auto-play, key moves and difficult moves on the site's own SRS (Decided)
Chessable schedules per variation move, so its shared prefixes are drilled again in every line;
lichessable's auto-play exists to stop that. With one card per position and move, a shared
prefix is one card. So:
- **Auto-play** becomes the trainer's normal behaviour: a move whose card isn't due is played
  for you, at a readable pace, and only due moves are asked. lichessable's design carries over
  as spec for pace and hand-back.
- **Key moves** become suspended cards ("always played for me").
- **Difficult moves** are FSRS difficulty and lapses.

lichessable §25's range juggling is not needed.

### D17. The site's own origin, through a GitHub organization (Decided by the owner, 2026-10-05; `PLAN.md` §8, question 1)
- A free GitHub organization, `dubious-moves`, holds the code repo, transferred from
  `skAeglund/repworks` on 2026-10-05. Its Pages site serves Repworks at
  `https://dubious-moves.github.io/repworks/`, an origin of its own. A free organization
  publishes Pages only from a public repo, so the code repo stays public.
- Why not `skaeglund.github.io`: mistake-lab's and puzzle-explorer's service workers each delete
  every Cache Storage cache that isn't their own (checked in their `sw.js`), so they would wipe
  the site's offline cache. That origin also shares a storage quota with them, and their pages
  could read the site's GitHub token.
- The organization publishes Repworks only, since a second Pages site there would share the
  origin again.
- Deploys use GitHub Actions with the built-in `GITHUB_TOKEN`; no secret is stored anywhere.
- The data repo stays private under the owner's own account (D4), so the fine-grained token
  belongs to the person, and no organization token policy applies to it.
- The owner named the organization `dubious-moves`. That name is part of the origin, so
  changing it would mean setting up each device again, since a browser keeps local data per
  origin; the data repo would be unaffected. The project's name appears only in the path
  (`/repworks/`, the repo's name). GitHub doesn't redirect a project site after a rename, so
  renaming the repo would mean installing the app again from the new address, but every
  device's local data would stay, the origin being the same.
- Multi-threaded Stockfish needs COOP/COEP. On Pages the site's own service worker can add them.
  Login already uses the redirect flow, and the explorer, ChessDB and the GitHub API all answer
  with CORS, so isolation stays possible. It isn't needed until Phase 3, if at all.

### D18. Qchess studies are the first import (Decided: the source by the owner, the method as a technical call, 2026-10-05)
The owner's newest repertoire is in Qchess studies. Qchess's own "Download study PGN" writes every
chapter, but leaves out what the site needs to know about each one: the side it is for
(`perspective`), its folder, and whether it is excluded from Qchess's MoveTrainer. So:
- A console script in the code repo, `scripts/qchess-export.js`, runs on the Qchess study page.
  It calls Qchess's `saveCurrentChapterPgn()`, so the open chapter's edits are included, then
  downloads one PGN file with every chapter, adding `[Orientation]` from `perspective`, plus
  `[QchessFolder]` and `[QchessTrain "false"]` where they apply. It changes nothing on Qchess.
  Its core is a pure function, tested in Node.
- The site imports that file like any PGN (D3). Chapters not to be trained go into a companion
  reference study, since a study is repertoire or reference as a whole.
- Qchess's own download still works as a fallback. The import then asks the side once per study,
  changeable per chapter.
- Not chosen: calling Qchess's study API from the site. It answers any origin, but it needs the
  Qchess login token stored on the device, and it is undocumented, for what is a one-off move.
- Qchess writes its own dialect: one comment block per move with shapes first, `$n` glyphs from
  Lichess's set, and `{ }` typed in text turned into `( )`. chessops reads it, and the import
  rewrites it in Lichess's dialect, so its round trip is the semantic one (D3).
- Until Phase 1 is in daily use the owner keeps editing in Qchess, so earlier imports are trial
  copies. At the switch each study is imported a last time.

### D19. Every repertoire card starts new (Decided by the owner, 2026-10-05; `PLAN.md` §8, question 4)
- No card is seeded as known from Chessable progress.
- mistake-lab's repertoire states (`r_<key>`) aren't migrated either (D15). By Phase 5 the site's
  own repertoire cards will have been in use for months, and a migrated state would overwrite
  them.
- New cards come in line by line, in chapter order, up to a daily limit of new moves (a
  setting). Phase 1's queue simulation on the real repertoire picks the default.

### D20. Phase order and retirement (Decided with the owner, 2026-10-05; `PLAN.md` §8, question 2)
- The order stays as `PLAN.md` §6 has it: foundation; train and review; explorer and Practical;
  analysis; storm and puzzles; mistake review and migration.
- The storm will be daily use eventually, but it isn't needed early, so Phase 4 stays after
  Phases 2 and 3.
- lichessable can be retired after Phase 1: training moves to the site, and the Chessable export
  is the owner's own script (D14). Its storm can still be used on Chessable courses until Phase 4.
- Editing in Qchess ends when Phase 1 goes into daily use (D18).
- mistake-lab is retired after Phase 5. Its analyzer keeps running from its repo until the tools
  move (D8).

### D21. The study page is laid out as Qchess's (Decided by the owner, 2026-10-06)
The owner found the Lichess-style notation (variations inline in brackets, `PLAN.md` §4.11)
unreadable on a deep repertoire chapter and asked for Qchess's study page instead, replicated
first and improved later:
- On a wide screen: the chapters on the left, the board, and a panel on the right with the
  notation on top and the move buttons at its foot. On the phone: board, move buttons,
  notation, then the tools.
- The notation as Qchess lays it out: the main line in rows of two moves under the move number,
  broken by comments and variations, each on rows of their own; a variation runs inline, and
  where it forks every continuation goes on its own indented branch line.
- The explorer (Lichess database, ChessDB, the Practical column: Phase 2 in `PLAN.md`) goes in
  the panel under the notation, laid out like Qchess's, and can be turned on and off.
- Comments, including the percentages repgen writes, show as ordinary comments for now.
- A move's edits are in Qchess's right-click menu (long-press on the phone, or a ⋯ button),
  and its comment and glyphs in Qchess's comment dialog, not in tools under the notation
  (asked by the owner, 2026-10-06).

### D22. Studies and training work as Qchess's (Decided by the owner, 2026-10-06)
After testing Phase 0 on the desktop and the phone, the owner asked for Qchess as the model of
how studies and training work, as D21 made it the model of the study page:
- the study list as cards, like `qchess.net/studies`;
- a study made on the site with no PGN imported, and studies and chapters renamed and deleted
  where Qchess does it;
- Qchess's MoveTrainer ↔ Study mode: while a line is trained, switch at any time to the study
  with that line open and editable.
`PLAN.md` §5.15 plans it, after §5.12 and before Phase 1's acceptance test. Qchess is read live
first; its details are copied, then improved later.

## What carries over (checked against the code)

| From | As code | As spec only | Dropped |
| --- | --- | --- | --- |
| mistake-lab | Maia board encoding and phased init (`maiaEncodeBoard`, `maiaMirrorFEN`, `prefetchMaia`/`compileMaia`), checked against q_extension's `maia.mjs`; Stockfish 18 lite-single build | SRS grade rules and FSRS-5 (taken as code from puzzle-explorer, which extracted it); repertoire trie (rebuilt from the PGN tree: a multi-valued position → moves index); analysis mode; plan cards (a card kind); notes (become PGN comments); mobile UX conventions; recidivism, weak spots, checklist, continuation practice, game review history (Phase 5) | its merge rules (tombstones, newer wins), replaced by D4; its PGN parser, replaced by chessops; Gist sync; single-file structure; chess.js 0.10.3; chessboard.js and the overlay layers (chessground); CDN loading |
| q_extension | `src/pe/*.js` (pure; `provider.analyse` off by default, D9); the clickable-line parser (`clParse`, `clStartFen`); the tools later (D8) | study ↔ train (Read/Interactive), clickable-line preview, line jumping, copy continuation, transposition badges, variation side bars, Practical column, risk and prepared score | `main-world.js`, page contract, bridge, popup, everything bound to Qchess |
| lichessable | the storm's pure rules (grading, win%, filters) where they are pure, with `dev/check-storm.js`'s assertions; `content/puzzles.js`'s filters and append-only theme list (its key is replaced by D10, which matches the dataset more exactly) | auto-play's pacing and hand-back (D16); intuition storm; puzzles from games; show and grade and the media-key ring; repertoire coverage; course tree; mistake retry/drill/pins; ChessDB eval column; the UI inventory's rules (one primary action per state, one meaning per colour) | Chessable DOM and MoveTrainer access, quick-edit through Chessable, Chessable sync, key-range juggling (§25, D16), offscreen engine hub, pack scripts, `san.js` (chessops) |
| puzzle-explorer | `lib/fsrs.js` (FSRS-5, 70 tests pass); `lib/lichessAuth.js` (PKCE); `extractStudyId` and chapter splitting from `lib/lichessStudy.js` | `lib/cache.js` (best-effort shard cache, build-stamp invalidation); `offline.js` (body-shard grouping); `keyboardMode.js` (ring input) | Gist sync; Capacitor and OTA updates; chess.js 0.10.3 |

## Constraints
- No Chessable course content in the public code repo (lichessable's `.gitignore` already treats
  it as not ours to redistribute). Bought courses may be imported into the private data repo as
  reference studies (D3), for the owner's own use only. The same goes for the owner's real
  studies used as test fixtures.
- No tokens in git, ever. No model weights or Stockfish builds over GitHub's file limit
  (lichessable's full Stockfish 18 build is 108 MB; use the lite build or Lichess's builds with a
  separate NNUE file).
- No code loaded from a CDN at runtime: everything is self-hosted, for offline use and so the
  token never shares a page with third-party script.
- The app never rewrites a data file it cannot parse.
- The service worker's caches are named `repworks-*`, and it deletes only those.
- Keep q_extension's habit of a no-build test harness for pure logic; the merge function, PGN
  tree, position key, progress-log replay and SRS are the first things to cover this way.

## Open questions
Neither blocks Phase 0.
1. Repo layout: an eventual monorepo (`app/`, `tools/`, `shared/`) is likely. The tools join last
   (D8), so this only needs settling when they move.
2. Whether "Repworks" stays as the name (checked only against GitHub repo names; domain and
   trademark not checked). Less pressing now: the organization's name fixes the origin, and the
   project's name appears only as the repo's name and the address's path, so a rename would keep
   every device's local data (D17).

## Guidance for the build sessions
- `PLAN.md` is the plan; §4 is Phase 0 in build order, starting with the live remote spike
  (§4.2).
- Say plainly what was checked against code or live sources and what was taken from
  documentation, as `PLAN.md` §2 does.
- Treat the source repos as read-only references. Don't change q_extension's checkout while a
  long tool run depends on it.

## Revision of 2026-10-05
Changed after a review of the first draft, agreed with the owner:
- Progress is a per-device, append-only review log replayed into SRS state, replacing per-card
  last writer wins with tombstones (D4, D5).
- Study merge: clashing comment text keeps both versions, edit beats delete, conflicts are
  flagged for review (D4).
- Git Data API for atomic multi-file commits (D4).
- One position key, using the puzzle dataset's en passant rule (D10).
- chessops in the app and chess.js 1.x in the tools (D6).
- PGN follows Lichess's dialect, proven by a round-trip suite of real exports (D3).
- Conflicting moves at one position: both lines are playable, or the position is flagged (D3).
- All relevant lichessable features come over; Chessable is no longer used for reviewing
  (Purpose, carry-over table, open question 9).
- The local explorer is optional and desktop-only (D9).
- Study import is manual, one at a time, with no sync back to Lichess (D3, open question 6).
- The tools stay in q_extension for now (D8, open question 4).
- TypeScript limited to erasable syntax for the no-build harness (D7). Hosting leans to GitHub
  Pages (open question 2).
- Studies are either repertoires (trained) or reference studies (bought courses kept for comparing
  ideas, never trained); bought courses may live in the private data repo (D3, Constraints, open
  question 9).

## Revision of 2026-10-05 (planning session)
Changed by the planning session. Technical calls were made there; owner's calls are left open.
Each item gives the reason.
- **D10's rule corrected to the legal en passant rule.** The dataset's keys were built from
  chess.js 1.4.0 FENs, which carry only legal en passant squares. 1.76 M published keys all match
  chessops's canonical FEN, which `posKey.js`'s pseudo-legal rule would not guarantee in pinned
  positions. The key is defined as chessops's canonical FEN, which also normalizes castling
  rights.
- **D4 writes: GraphQL `createCommitOnBranch` by default, REST Git Data as fallback.** One
  content-creating request per sync instead of three, against a limit of 500 an hour across
  devices. The same stale-write guarantee (`expectedHeadOid`). It is gated on a live spike,
  because it could only be read from documentation here.
- **D4 reads: conditional ref GET, recursive tree, raw blobs, cached by SHA.** Polling costs
  nothing when unchanged, and each file version downloads once.
- **D4: the data repo must not be empty.** GitHub can't create a branch in an empty repo
  (documentation).
- **D4: "last writer wins" defined as "the device that syncs later wins".** The original wording
  had no definition, and per-attribute edit times would cost more than these rare clashes are
  worth.
- **D4: shapes merge as a set.** Arrows added on both sides should both survive, and a set merge
  has no clash to resolve.
- **D4: conflict flags are git-style markers in PGN comments.** No second store to sync. The
  markers survive Lichess's sanitizer and are visible anywhere the PGN goes.
- **D4: files the app cannot parse are never rewritten.** So a half-written file from another
  writer can't be destroyed.
- **D4: progress files are per device per UTC day, compacted monthly.** A monthly file would be
  re-uploaded whole on every sync, up to a megabyte by month's end.
- **D4: sync IDs in commit messages, and a Web Lock for sync.** The planning prototype showed
  that re-merging one's own landed commit nests conflict markers. Two tabs share one device ID.
- **D4 "To verify" replaced by the limits read from GitHub's documentation source.**
- **D3: the dialect pinned down from lila's and scalachess's source.** This includes
  `orientation=true` being required, and `[%anno]`. The round-trip case "a `}` inside comment
  text" became "braces typed in the editor are sanitized as Lichess would": Lichess deletes
  braces on save, so an export can't contain one. Own writer, chessops parser, canonical SAN.
- **D3: notes are PGN comments.** mistake-lab's standalone notes become a reference study. One
  fewer data type to merge and sync, and the notes stay Lichess-compatible.
- **D6: confirmed against the npm packages.** chess.js 1.4.0 also drops NAGs and throws on two
  comments after one move. chessground already embeds the cburnett pieces (GPLv2+).
- **D7: framework decided: Preact with signals.** It was open; the reasons are in D7. Node's type
  stripping was checked to run the tests with no build.
- **D8 corrected: the analyzer lives in mistake-lab, not q_extension.** That is where it is.
- **D9 extended.** Local Network Access findings; `explorerdb serve` needs a CORS header;
  `src/pe` calls ChessDB `queue`/`store`, so that path is off by default; the PKCE verifier goes
  in localStorage for Android.
- **D11 (new, was open question 3): Maia vendored under GPL-3.** The model is byte-identical to
  CSSLab's GPL-3 repository's, and fits Pages.
- **D12 (new, was open question 7): puzzle data stays on the puzzle-explorer-data Pages site.**
  It works today. The site's size exceeds Pages' documented limit, so the base URL is a setting.
- **D13 (new, was open question 5): the Practical column runs in the browser.** `src/pe` was
  built to; tool output arrives as PGN.
- **D14 (new, was open question 9): Chessable export inside lichessable.** It already has the
  course reader and the login.
- **D15 (new, was open question 6): migration approach.** It now covers every card type, notes
  and enrolments, and reports what cannot be mapped.
- **D16 (new): auto-play, key moves and difficult moves recast.** One card per position and move
  removes the problem auto-play solved on Chessable.
- **Carry-over table checked against the code.**
  - mistake-lab's FSRS comes via puzzle-explorer's tested extraction.
  - The trie, analysis mode, notes and plan cards are spec, not code.
  - Maia's encoding is code.
  - A puzzle-explorer row was added.
  - lichessable's storm rules and puzzle filters are partly code.
- **Source projects: puzzle-explorer described as the app it is.** Its `lib/` holds tested
  modules worth extracting.
- **Open question 2 (hosting) narrowed to the origin.** The other apps on `skaeglund.github.io`
  delete foreign caches, share the quota, and can read the site's token.
- **Open questions 4 and 5 added.** They change phase order and the first weeks of daily use,
  which are the owner's to decide.
- **Constraints added: no runtime CDN code, never rewrite unparseable data, own-prefix caches.**
  These are the lessons from the source projects that a new codebase should start with.

## Revision of 2026-10-05 (owner's answers)
The owner answered the planning session's four questions (`PLAN.md` §8, numbered as there).
Each change, with its reason:
- **D17 (new; question 1): the site gets its own origin through a free GitHub
  organization.** The owner took the recommendation. The code repo moves into the organization,
  which publishes nothing else. The data repo stays under the owner's account, so the token
  belongs to the person and no organization policy applies to it.
- **D20 (new; question 2): the phase order stays, and lichessable can go after Phase
  1.** The storm will be daily use eventually, but isn't needed early.
- **D14 rewritten (question 3): the owner's own script exports Chessable courses.** It already
  exists, so the planned lichessable feature is dropped, and with it the deadline that feature
  set on retiring lichessable.
- **D18 (new): Qchess studies are the first import, through a console export script.** The
  owner's newest repertoire is in Qchess. Qchess's own download loses each chapter's side, folder
  and training flag; the script keeps them. Checked against the study page's source and with
  chessops (`PLAN.md` §2). The study API was not chosen: it needs the Qchess login token on the
  device and is undocumented, for a one-off move.
- **D3: import sources reordered, Qchess first; nothing syncs back to Qchess either.**
- **D19 (new; question 4): every repertoire card starts new.** The owner chose a fresh
  start.
- **D15: mistake-lab's `r_` repertoire states are no longer migrated.** This follows from D19 and
  the phase order: by Phase 5 the site's own repertoire cards would be months old, and a migrated
  state would overwrite them. The `snapshot` event kind moves from Phase 0 to Phase 5, the only
  phase that needs it.
- **D12: the cross-origin check of puzzle-explorer-data moves into Phase 0's spike.** With D17 the
  fetches are cross-origin from the start.
- **Open questions reduced to two (repo layout, the name) and renumbered.** The rest were
  answered. The note on COOP/COEP moved from the hosting question into D17.
- **Reading status: Qchess's study page source added.**

## Revision of 2026-10-05 (organization created)
The owner created the organization `dubious-moves` and transferred the code repo into it. Each
change, with its reason:
- **D17: the organization is `dubious-moves`, so the address is
  `https://dubious-moves.github.io/repworks/`.** Recorded now that the name exists; it replaces
  the `<org>` placeholder throughout `PLAN.md`.
- **D17: a free organization publishes Pages only from a public repo,** so the code repo must stay
  public. The plan always had it public; the rule is from GitHub's docs, and the owner checks the
  setting, which this session can't see (`PLAN.md` §8).
- **D17: what a rename would cost, now that the two names differ.** The organization's name is
  part of the origin, the project's name only of the path. Renaming the repo would keep each
  device's local data and cost a reinstall of the app, since GitHub doesn't redirect project
  sites after a rename (from GitHub's docs).
- **Open question 2 eased accordingly.** "Best settled before the organization is created" no
  longer applies.
- **Status and the code repo's name updated.** The plan was pushed to
  `claude/ecstatic-tesla-8txo26` through the old address, which GitHub redirects; being the first
  push into the empty repo, that branch became its default.
- **`PLAN.md` §8's setup: the first three steps are done.** Added: check that the repo is public,
  create `main` as the default branch, and start build sessions with the new name. §2 gains two
  rows: Pages on a free organization, and the old address after the transfer.

## Revision of 2026-10-05 (setup finished, plan approved)
- **The owner approved the plan; Phase 0 starts in a new session** started from
  `dubious-moves/repworks`, so it has the repo under its new name and a fresh context.
- **`PLAN.md` §8's setup brought up to date.** The owner confirmed that the repo is public and set
  Pages' source to GitHub Actions, and `main` was pushed from the plan branch with the owner's
  permission. Left for the owner: making `main` the default branch, and the `github-pages`
  environment's branch rule if it names the plan branch, which would refuse deploys from `main`.
- **`prototypes/` added: the planning session's scratch code behind `PLAN.md` §2,** kept so its
  findings can be re-run and Phase 0 can start from it, rather than being lost with the planning
  session's container. Re-run from the repo with the pinned versions, it gives the same results.
  It goes once Phase 0 has replaced it.

## Revision of 2026-10-05 (Phase 0 build)
Changes made while building Phase 0, each with its reason:
- **D6: chessground comes from the npm package `@lichess-org/chessground`.** The unscoped
  `chessground` package is marked deprecated on npm; Lichess publishes the board under its
  organization's scope now (10.4.2 at the start of Phase 0). Same library, same licence, same
  embedded cburnett pieces, and arrows still start only on right-click or Shift (read in its
  source), so the phone's draw mode stays.
- **`prototypes/` removed.** Phase 0 replaced each part with tested code: the position key
  (§4.3), the Lichess-dialect writer (§4.5) and the merge (§4.7). It is in the history at
  `469d081`.
- **D4 reads: blobs through GraphQL, in batches.** D4 has every read go through REST (ref,
  tree, raw blobs). As built, the GraphQL remote reads blobs 100 to a request, each checked
  against its SHA, and the tree is read by the commit's SHA. Reason: a device's first sync of
  a data repo with 1,000 files would be 1,000 REST requests, over GitHub's 900 points a minute
  (D4's verified limits), and minutes long. The ref stays a conditional REST read, so an idle
  sync is still one free 304. The REST remote, D4's fallback, still reads raw blobs, paced at
  10 a second. PLAN.md §4.9 (as built).

## Revision of 2026-10-06 (Phase 0 built)
- **D20: Phase 1 starts before Phase 0's live exit.** Decided by the owner, on a recommendation
  from the build session. Phase 0's code is on `main` with its tests green; what remains is live
  (the spike's re-run, the real Qchess and Lichess imports, the acceptance test on two devices).
  Phase 1 builds on the parts those tests already cover, and anything the live checks find is
  fixed in the same code either way. Phase 1 goes into daily use only after the acceptance test
  has passed. `PLAN.md` §4.11.

## Revision of 2026-10-06 (Phase 1 planned)
Phase 1 is planned in depth in `PLAN.md` §5. The technical calls made there that touch these
decisions, each with its reason (the owner's four questions are in `PLAN.md` §5.13, still open):
- **D4: a synced `settings.json` at the data repo's root,** for the training settings that change
  replayed card states (the retention) or a shared count (the daily limit of new moves, which
  both devices draw from), and the grade thresholds. Merged per field, like `study.json`. Two
  devices must replay the same events into the same states (`PLAN.md` §4.11, step 6); a per-device
  retention would break that. Per-device preferences (pace, speech, keys) stay on the device.
- **D4: the review event gains optional `w` (wrong moves tried) and `h` (hint used).** The day's
  mistakes are then read from the log on any device and after a reload, with no second store.
  Phase 0's reader keeps the line and ignores the fields, so its replay is unchanged.
- **D4: new event kinds `pin`, `unpin` and `drill`** for pinned mistakes, as the outline asked
  ("pinned mistakes as progress events"). The steps (30 minutes, 4 hours, 24 hours; three clean
  answers retire a pin) are lichessable's (`DESIGN-pinned-mistakes.md`). Older builds skip the
  kinds, and compaction keeps them.
- **D16: retry and drill don't touch FSRS.** The card was graded Again the same day; a second
  review then would count a retry as recall. mistake-lab guards the same way (`srsRecorded`).
- **D16: a never-reviewed card is taught, then recalled.** A new line is shown move by move, then
  walked again from its start with its new moves asked; that answer is the card's first review. A
  new card met on a review line is taught where it stands. Auto-play never plays a move never
  answered (lichessable's rule).
- **D3: conflicting moves in the trainer.** Both own moves are accepted. When the move the line
  expected is due and the other one was played, the trainer asks the expected one too, in the same
  position, so a preferred line can't keep its sibling due for ever (the outline's risk).

## Revision of 2026-10-06 (the owner's answers on Phase 1)
The owner answered `PLAN.md` §5.13's four questions:
- **FSRS retention 0.9**, as recommended (a synced setting, `PLAN.md` §5.2).
- **Daily use starts once `PLAN.md` §5.1–§5.8 are built** and Phase 0's acceptance test has passed;
  lichessable retires (D20) once show and grade is in use. As recommended.
- **The daily limit of new moves shouldn't hold back lines learned before.** This changes D19's
  intake ("new cards come in line by line, up to a daily limit"), so a proposal went back to the
  owner (`PLAN.md` §5.13, 1a: a "known" mark on chapters, whose moves skip teaching and the limit)
  and nothing is built on it until they answer.
- **Repertoire review should grade like Chessable's, not like mistake-lab's time-based rule.** A
  proposal went back too (§5.13, 2a: FSRS with right/wrong grades only, and a same-day learning
  step).

Phase 0's spike, run on the phone on 2026-10-05 and 2026-10-06 (`PLAN.md` §4.2): reads from the
page work from Android too; the data repo is still empty and still public, so the writes wait for
the owner to add a first commit and make it private.

## Revision of 2026-10-06 (Phase 1's follow-ups answered; the spike on the phone)
The owner answered the two follow-ups (`PLAN.md` §5.13):
- **D19's intake: lines learned before are marked known, per chapter,** and their moves come in
  without the daily limit, in a pool of their own after the day's due moves and new lines. Their
  first answer is an ordinary review, so no state is imported: D19's fresh start holds. The limit
  holds back new material only. Technical calls: the mark is a chapter header,
  `[RepworksKnown "true"]`, since chapter-level facts live in the PGN headers (`PLAN.md` §4.4);
  a whole study can be marked with one button.
- **Grades: right or wrong, as Chessable grades.** Right first time is Good, a wrong move or a
  hint is Again, and time doesn't count; FSRS still spaces each move by its own record (option A).
  A taught move comes back for its first review after a 4-hour learning step, as Chessable brings a
  new line back the same day. Technical calls: a `taught` event kind starts the step and is what
  the daily limit counts, on every device; the step is a synced setting (`learnStepHours`).
  Mistake-lab's time-based rule stays mistake-lab's, for mistakes and missed tactics (Phase 5).
- **The replay benchmark runs alone,** after the other tests (`test/perf`), as the owner agreed: it
  measures wall-clock time, and beside the simulations it lost its margin in a 4-core container.

The spike ran through on the phone (`PLAN.md` §4.2):
- **D4's write path: GraphQL, as planned,** now exercised live: it commits, and refuses a stale
  head with `STALE_DATA`. REST works too and stays the fallback. The real error shapes are in the
  fake GitHub.
- **D4's reads: a tree read by a commit's SHA doesn't give the commit's tree SHA.** The REST write
  path built on that value; it now takes the parent's tree from GitHub itself.
- **D12: puzzle-explorer-data answers the site cross-origin.**

## Revision of 2026-10-06 (the study page, as Qchess's)
- **D21 (new): the study page is laid out as Qchess's study page.** The owner's first import
  showed the Lichess-style notation of §4.11 as a wall of text on a deep chapter. The owner asked
  for Qchess's layout, replicated first and improved later, and for the explorer of Phase 2 to
  sit under the notation like Qchess's, toggleable. Qchess's page was read live on the owner's
  test account (its move list's markup and CSS, on desktop and phone sizes) to copy the rules.
  One technical call: Qchess shows its untrained lines (the repertoire side's alternatives) in
  italics; here every own move is trained (D3 lists them as conflicts), so the italics mark only
  that a branch isn't the first continuation. `PLAN.md` §4.11 (the notation and the layout).

## Revision of 2026-10-06 (the daily queue, the planner, the simulation)
Technical calls made while building `PLAN.md` §5.3–§5.5, each with its reason:
- **D19's intake: a move met on a known chapter's line is known wherever it is met.** Cards are
  per position and move (D3), and the owner learned that move in that position, so a new line
  sharing a known chapter's prefix teaches only what comes after it, and never spends the limit
  on a known move.
- **A known move's wrong first answer records a review (Again) and no `taught` event.** The daily
  limit counts `taught` events, and the owner's answer was that known lines never use it. The
  move is still shown, as after any wrong answer.
- **The queue takes the time now as well as the day's bounds.** A reviewed card is due for the
  whole of its due day, but a learning step ends at its own time: without `now`, a move taught at
  10:00 would be asked again at once rather than from 14:00.

## Revision of 2026-10-06 (the move menu and the comment dialog)
- **D21 extended: a move's edits move into a menu and a dialog, as in Qchess.** The owner found
  the editing tools under the notation too cramped on the desktop and asked for Qchess's
  right-click menu and comment popup, so the panel's room goes to the notation. Read live on
  Qchess with the owner's test account. Technical calls: the menu also opens from a ⋯ button
  (keyboard, and a phone whose long-press doesn't reach the page); glyphs apply at once and
  Cancel drops only the text, as Qchess does; the conflict boxes stay in the panel, since they
  appear only at a conflicted move and need room. `PLAN.md` §4.11 (as built).

## Revision of 2026-10-06 (the trainer and the training screen)
Technical calls made while building `PLAN.md` §5.6–§5.7, each with its reason:
- **D3: after a conflict move, the note doesn't name the other move.** The plan's wording
  ("Your repertoire also plays Nc6 here") would show the answer before it is asked; the trainer
  says the repertoire has another move here and asks it. The conflict move played again then
  counts as a wrong try.
- **D3: the session always follows the planned line.** The user only moves where the line's own
  move is asked, so after a conflict move the line's move is asked and played; the other move's
  later asks come on their own planned lines. "Follow the line played" never arises.
- **D16: a move never answered is never auto-played, even after a skipped line.** The trainer
  decides where each move is met, so a move a skipped line would have taught is taught (or, if
  known, asked) on the next line that passes it.
- **D16: a line sharing its first moves with the board starts there,** up to its first ask or
  teach, rather than replaying them at the pace: the planner orders lines so that consecutive
  ones share prefixes.
- **D16: comments are hidden while a move is asked,** since a comment on the opponent's move
  often names the reply; they show while a move is taught and after it is played.
- **D4: a suspend made during training is recorded even when grading is off** (Interactive
  view, retry, drill): it is the owner's choice about the card, not a grade.
- **D16: retry and drill ask only the mistake, and play everything else for the user,** new
  moves included: they practise one move, and teaching on the way would spend the daily limit
  outside the queue.
- **D4: a drill of the day's mistakes records `drill` events for the pinned ones,** as a drill of
  the pins does: a pin's steps count every drill answer, wherever it was drilled from.
- **D4: a mistake's line is a line through the card's first occurrence.** The review event names
  the card, not the line it was met on, and cards are per position (D3); any line through the
  move leads to it.

## Revision of 2026-10-06 (show and grade)
- **D16: show and grade is a mode of the trainer, not a second one.** `selfGrade` adds two
  commands (`show`, `tell`); the plan, auto-play and the learning step are shared, so a session
  can be run either way on the same queue. Its screen is the training screen in another mode.
- **D7: the media keys need a sound playing.** Chrome on Android routes them only to a page
  playing media, so the mode loops a second of silence built in code. A zero-length clip looped
  crashed the browser under the repeated e2e runs, which is why the clip has real samples.
- **D16: a wrong press on a move already shown grades it Again at once.** The plan had the next
  press do it; one press is what the owner means, and the two-key table keeps `next`, `next` for
  Good and anything with a `wrong` for Again.

## Revision of 2026-10-06 (the Read and Interactive views)
Technical calls made while building `PLAN.md` §5.10, each with its reason:
- **D16: the Interactive view asks every own move, suspended and known ones included,** and
  records nothing: it is practice of a line as written, apart from the schedule. It runs the
  trainer with no card states rather than a second walker.
- **D3: in the Interactive view the walk follows the user's move among the chapter's lines.**
  Training keeps the conflict rule (the line's move is asked after the other); the view has no
  schedule to protect, so the move played picks the line, as the plan asked.
- **D4: a drill event is recorded only by the drill and pin sessions.** Before, any session but
  the queue and retry recorded one for a pinned card, which would have credited a pin from show
  and grade or from the Interactive view.
- **The Read and Interactive views take a start (`from`) as well as the move naming the line,**
  so stepping back in Read and playing from there stays on the line being read.

## Revision of 2026-10-06 (the owner's testing of Phase 0)
- **D4's write path, confirmed on the desktop.** The spike ran through on the desktop (`PLAN.md`
  §4.2): the same error shapes as on the phone, G6b passing with the fix, and `persist()` granted
  in the desktop browser. Lichess's OAuth and export work from the page (D9).
- **D18: the real imports work.** A Qchess export and a Lichess study imported as expected on
  the desktop, comments and arrows included (`PLAN.md` §4.10).
- **D22 (new): studies and training as Qchess's.** The owner found Phase 0 good on both devices
  and asked for Qchess's study cards, studies made and managed on the site, and Qchess's switch
  between training a line and editing it. This adds §5.15 to Phase 1, before its acceptance
  test. Renaming and the rest already existed in a drawer under the notation, but the owner
  didn't find them, so they move where Qchess has them.

## Revision of 2026-10-06 (transposition badges and copy continuation)
Technical calls made while building `PLAN.md` §5.11, each with its reason:
- **D10: transpositions use the site's position key,** so two move orders meet whatever their
  move counters, and differ only when an en passant capture is really possible: the same rule
  cards use, so a badge never disagrees with a shared card.
- **The badge counts other move orders (`⇄1` for two paths in all),** and the chapter mark the
  other chapters; the chapter's own badge comes from the open chapter (live), the other
  chapters' from the index (as last saved), which is enough for a count.
- **Copy continuation on a main line with no fork above the move copies from the start,** the
  plan's rule read literally (no ancestor with a sibling: the branch is the whole line).

## Revision of 2026-10-06 (clickable lines and line jumping)
Technical calls made while building `PLAN.md` §5.12, each with its reason:
- **q_extension's `clParse`/`clStartFen` were rebuilt from the plan, not ported:** its source
  wasn't in the build container. The rules are the plan's, plus one fallback (a first move legal
  only from the other position starts there), recorded in §5.12 so a session with the source can
  check them against it.
- **A line preview changes nothing but the board** (the notation keeps the commented move, and
  the study's arrows are hidden): it is a look, not a navigation, so leaving it returns exactly
  where the user was.
- **In training, a preview doesn't pause the session;** the board takes no move until it ends.
  Pausing the trainer would need a new command for a rare action.

## Revision of 2026-10-06 (studies as Qchess's)
Technical calls made while building `PLAN.md` §5.15 (D22), each with its reason:
- **Qchess was read live first** on the owner's test account (its `/studies` page, a study's
  sidebar, its dialogs and the Study Mode ↔ Move Trainer handlers), and copied where Repworks has
  the same things: the cards, the study's and the chapters' ⚙ dialogs, "+ New", the browser's
  own question before deleting.
- **The drawer under the notation is gone**, since the owner didn't find it; everything in it
  is in the dialogs.
- **"Study" opens the chapter at the move on the board,** not at the trained line's end as
  Qchess does: that is where the user is, and the rest of the line is in the notation below it.
- **A session taken up after an edit is planned again from the edited repertoire,** less the
  cards it already answered. The trainer is pure and a session is rebuilt from the log anyway,
  so this is "start again" plus one filter; it gives Qchess's behaviour (the interrupted line
  again, from its start) with the edit included, and never asks a card twice in one session.
  The kept session lives per tab (sessionStorage), so a reload in the study keeps it.
- **"Train" with no session kept trains the study** (Qchess's Move Trainer trains the study);
  a reference study, which has no cards, is played from the move shown.
- **Reordering chapters is "Move up / Move down" in the chapter's dialog,** not Qchess's drag:
  it works the same on the phone.


## Revision of 2026-10-06 (the owner's first testing of Phase 1)
The owner's requests and the technical calls made building them (`PLAN.md` §5.16), each with its
reason:
- **D22 extended: training lists every line, as Qchess's Move Trainer.** The owner asked to
  browse all variations and learn or repeat any of them, due or not. Read live on Qchess first.
- **D16: a line picked from the list asks every own move, and grades only what is due.** Its new
  moves are taught and its due moves graded as in the queue; the rest are asked with no event,
  as Qchess saves nothing for a line trained before it is due. Practising ahead must not move a
  schedule, or a line repeated for fun would push its moves weeks out.
- **D19: the daily limit paces the queue, not the owner.** A picked line, "Learn" on a chapter
  and "Learn the next line" teach past it; the limit itself is now set from the site (0 turns
  new moves off), written to `settings.json`, only the fields changed, so the per-field merge
  keeps the other device's change.
- **D16: show and grade is switched in the middle of a session** (a button, and `1`, as asked),
  on the same trainer; a move tried wrong or hinted before the switch stays failed, so the keys
  can't turn a miss into Good.
- **"Study" with nothing on the board opens the study the screen is about,** rather than doing
  nothing.
- **D21: the notation's details as the owner asked:** a main-line move's cell takes the whole
  click, transposition badges are pills, and a comment's lines are bold blue with their brackets.

## Revision of 2026-10-06 (Phase 2 planned)
Phase 2 is planned in depth in `PLAN.md` §5.20–§5.28, from q_extension's source (`c26242f`),
Qchess's explorer read live on the test account, and lichessable's coverage and course-tree
designs. The technical calls, each with its reason:
- **D21: the explorer's tabs are Lichess, Masters, ChessDB and (where set) Local.** Qchess's own
  databases (Elite, CORR, 2024+, TT) are its server's, behind its login. Masters is Lichess's
  nearest to Elite; ChessDB alone shows its moves and evals where there are no games.
- **D13: the Practical column runs on the Lichess filter's data, whatever tab is shown,** as in
  q_extension; Maia's fill-in and preview are ported and stay off until Phase 3 brings the model.
- **D9: one module worker per tab owns every explorer and ChessDB request** (the panel's and the
  search's), so one limiter governs the token's bucket; burst 20 and 16 a minute (q_extension's
  own-token figures), the bucket kept in `sessionStorage` across reloads.
- **D5: the explorer cache is its own IndexedDB database, `repworks-explorer`,** with
  q_extension's TTLs (explorer 30 days, ChessDB 7, unknown positions 1), so it can be cleared
  without touching the studies.
- **`src/pe` is ported to TypeScript in `src/core/explorer`,** behaviour unchanged, with a
  provenance header naming the source commit; `test/pe.js` is ported case for case, and a
  differential check runs the port and the original on the same random inputs. The clock, `sleep`
  and HTTP are inputs, so core stays pure.
- **Clickable lines (§5.12) now follow q_extension's `clStartFen` exactly:** a line is placed by
  its number and side alone, one fitting neither position stays text, and the moves from the
  first illegal one are struck through. §5.12's fallback (whichever position the first move is
  legal in) was a guess made without the source. Kept as a difference: glyphs standing alone in
  a group don't make it a remark.
- **The local explorer's CORS change is q_extension's,** which Repworks sessions can't push to; the
  patch is written out for the owner (TESTING.md).
- **For the owner (`PLAN.md` §5.27): the course tree as a "Study" tab of the explorer panel**
  rather than lichessable's Miller columns, since a study here is already a tree. Not built until
  the owner answers.

## Revision of 2026-10-06 (the owner's second testing notes)
The owner's notes on training, planned in `PLAN.md` §5.17 (built next, before Phase 2 goes on)
and §5.18 (alternative moves, waiting for the owner's choice of storage). The calls, each with
its reason:
- **D16: auto-play becomes a setting with lichessable's modes,** at least "off" and "moves
  answered right this session" (the owner's minimum). A move answered wrong is then asked again
  on a later line, with no second grade, since a card is graded once a session.
- **Time travel shifts what the clock decides, not what it records.** Events keep the real time:
  a shifted timestamp would be synced into the real log for good, while a review made ahead is an
  early review, which FSRS models.
- **The feedback line says only what asks something of the user;** "Your move" and "Correct"
  go, at the owner's request, and the line keeps its height so the board doesn't move.
- **New per-device settings** (localStorage, like the pace): new moves shown or tried first, a
  line's end waiting or going on, where a line starts (first new or due move, auto-played from
  the start, or asked from the start), and auto-play's mode. None changes card states, so none
  needs syncing.
- **Open for the owner (§5.18): where alternative moves are stored.** Recommended: events in the
  progress log, keyed by position, leaving the studies' PGN untouched.

## Revision of 2026-10-06 (the second testing notes built)
`PLAN.md` §5.17 is built. The calls, each with its reason:
- **D16: four auto-play modes**, after lichessable's two features: `off`, `session` (lichessable's
  auto-play: a move answered right this session is played), `due` (the trainer as it was:
  answered this session, or not due in the queue) and `difficult` (lichessable's "difficult
  moves only": as `due`, but a difficult move is always asked). **`due` stays the default**
  until the owner says otherwise, as §5.17 asked. Chessable's review asks whole due variations,
  so lichessable has no "not due" rule; `due` is Repworks' own, from D16.
- **What the plan needs is decided apart from the mode**: a due move, a known move never
  answered and a move never answered are graded or taught whatever the mode says, so no mode
  can skip a due move or auto-play one never learned; every other move asked is practice, with
  no event, and a card is graded once a session.
- **Difficult = two lapses, or FSRS difficulty 7 or more** (D16's "difficult moves are FSRS
  difficulty and lapses"), or answered wrong in the session. A threshold, to be tuned from use.
- **A line starting "at its first new or due move" jumps there with one move of lead-in** (the
  opponent's move is seen), or starts where the board already is when that is further; before,
  a line not sharing the board was played from the chapter's start at the pace, which is now
  the `auto` choice. Defaults: the queue `first` (review is fast), a line picked or learned
  `auto` (the owner asked for the moves to get there).
- **The session ends at the last line's end at once, its view kept on that line,** so the board
  stays and the summary takes the buttons' place; before, two paces later with the board gone.
- **Learn holds at each line's end by default** ("At a line's end: wait"), since the owner asked
  for going on to be an option; the queue goes on by itself as before.
- **The day's mistakes are read at the real day under time travel,** since they are records of
  answers made at the real time; due moves, the learning step, the queue, the line list and the
  pins use the shifted time.

## Revision of 2026-10-06 (the local explorer's test, and repertoire coverage)
`PLAN.md` §5.25 and §5.26 are built. The calls, each with its reason:
- **The local explorer is tested from the page** (Explorer settings' Test), so Chrome's
  local-network prompt comes when the owner asks for it, not in the middle of a search. The
  `explorerdb serve` change stays q_extension's: a patch in TESTING.md, checked on a copy.
- **Coverage compares a course with the repertoire's chapters of one side** (chosen, defaulting
  to the course's), not the whole index: a Black chapter's White moves would otherwise cover a
  White course's positions.
- **lichessable's section 21 rules are kept as they are** (four divergences and unreachable, P
  over the opponent's moves, the 50-game floor, the gentle depth discount with D = 16), with one
  change: a position the explorer didn't answer leaves the gap unranked instead of truncated, so
  a report without a login never shows a probability it doesn't have.
- **Coverage's explorer requests go through the explorer worker** at a priority between the
  panel's and the Practical search's, with the panel's filter, so one limiter governs the
  token's bucket (D9).
- **Adding copies every line behind a gap from its divergence into one repertoire chapter that
  reaches the position,** as one change with an undo on the report; alternatives (a choice, not
  a gap) and unreachable lines are never added.
- **"Gaps" without a reference study is not built:** it would need an explorer request for every
  position of the repertoire where the opponent moves.


## Revision of 2026-10-06 (Phase 3 planned)
Phase 3 is planned in depth in `PLAN.md` §5.29–§5.37, from mistake-lab (its architecture
reference, engine, analysis mode and Maia code), q_extension's `tools/repgen/maia.mjs` and Maia
provider (`c26242f`), and Qchess's engine bar and Maia integration, read live on the test
account. The technical calls, each with its reason:
- **D11: the model and both engines are downloaded when first used, into a cache of their own
  (`repworks-engines`), not precached with the shell.** The shell is precached anew on every
  deploy; Maia's 60 MB (the model and onnxruntime-web's wasm) would come with each one. Maia
  asks first, as Qchess does; Stockfish (7.3 MB) doesn't.
- **Stockfish 18 lite single from npm `stockfish@18.0.0`**, byte-identical to mistake-lab's
  build, vendored with its licence. `stockfish@19.0.0` exists (a 1.8 MB lite build, another
  small net); 18 stays because it is proven on the owner's phone in mistake-lab.
- **`stop`, as Qchess and Lichess do, with mistake-lab's restart as the fallback.** mistake-lab
  never sends `stop` ("WASM crashes"); under Node the same build ends its search on `stop` and
  runs the next one. A worker that gives no `bestmove` within 3 s of a `stop` is restarted.
- **The Maia check is "the same top five, within 0.01", not "to 1e-4".** The model's weights are
  float16; onnxruntime-web and onnxruntime-node give logits up to 0.09 apart (web's own
  optimization levels differ by 0.08), the probabilities up to 0.0043 on 50 positions. The
  encoding and the policy are checked exactly, the runtimes within 0.01, and the web runtime's
  own values to 1e-6 (Node and the browser run the same wasm).
- **No move tables shipped:** mistake-lab's `all_moves_maia3.json` is q_extension's index
  formula, all 4,352 entries.
- **D21: Maia in the explorer as Qchess's** (Ml and Ms columns, Maia's moves as rows, a sort by
  Ml), its rating following the Lichess filter (q_extension's `maiaEloFor`) unless one is chosen.
- **The study page is the analysis board**; a PV is previewed as a clickable line and added to the
  chapter only by its Add. A scratch board for positions in no study comes later in the phase.
- **Neither engine runs in training, Read or Play.**
- **Threads (§5.36) through cross-origin isolation added by the service worker**, built only if
  it checks out in the container's Chromium (every cross-origin request the site makes is CORS,
  and the login is a redirect).

## Revision of 2026-10-06 (the owner's third testing notes)
`PLAN.md` §5.38, built in a session beside Phase 3's. The calls, each with its reason:
- **§5.18's storage is answered: events in the progress log** (the owner: "fine as long as it
  works as expected"), and built: `k:"alt"` with the move in `card` (`r|<positionKey>|<uci>`)
  and `on`, the last event of a move deciding. The move in `card`, rather than separate `key`
  and `uci` fields, keeps every known event's shape (replay groups by `card`).
- **New moves gain a third way, "Show a sequence"** (Chessable's), per device like the other two,
  with its length (default 5) counting new own moves, so that "x moves" means the moves to learn
  whatever the opponent's replies between them. A sequence stops before a due move, which it
  would otherwise show, and isn't used in show and grade, whose keys already show each move.
- **A dialog closes on a click on its backdrop, through its `cancel` event**, so every dialog
  keeps one way of closing (Escape's) and one that must stay open can refuse.
- **The explorer's count column has one width per table**, from its longest count: a grid per
  row can't share an `auto` width, and a fixed width would be too narrow for Lichess's totals or
  too wide for the masters'.
- **Sessions the owner starts from the desktop app run at its effort setting**, not the repo's
  `.claude/settings.json` (`effortLevel: high`): the app passes `CLAUDE_EFFORT` to the session,
  which wins. Sessions chained by `create_session` do run at high. The owner sets High in the
  app's picker before starting a session.

## Revision of 2026-10-06 (Phase 3 built through §5.36)
`PLAN.md` §5.29–§5.36 are built. Calls made while building, each with its reason:
- **D17: cross-origin isolation is opt-in, on only while more than one engine thread is chosen
  (Threads defaults to 1).** It checked out in the container's Chromium (the threaded engine runs,
  GitHub, Lichess and ChessDB still answer), but it changes how every page loads, and the
  installed app on Android and the Lichess login under COOP can only be checked on the owner's
  devices; with it always on, the offline-start tests saw "synced" where "offline" was due (a
  Playwright emulation artefact, most likely, but not provably).
- **onnxruntime-web's non-bundled build** (`ort.wasm.min.mjs`, its 24 KB glue as an engine file):
  the default build points at its wasm in a way Vite copies into `assets/`, which the shell would
  have precached (14 MB with every deploy).
- **§5.32 and §5.33 were built together**: Maia's switch and columns are how its worker is used.
- **The explorer gives up the engine section's height** on a wide screen, so its own height still
  stays constant between moves (the owner's notes on §5.23).
- **Maia in the Practical column: the Prac title sorts first and switches to Maia's values on a
  second click**, q_extension's rule kept beside the owner's sorting titles.

## Revision of 2026-10-06 (Phase 4 planned)
Phase 4 is planned in depth in `PLAN.md` §5.39–§5.49, from lichessable (`b435906`: its storm and
puzzle designs, `content/puzzles.js`, `dev/check-storm.js` with its 1,043 assertions and the
shipped functions they execute), puzzle-explorer (`a732ead`), the dataset (`8a7ba97`, sparsely)
and Qchess's Intuition Storm lobby. The outline's open questions, settled with evidence:
- **`lichess.org/game/export` answers a web page, for simple requests only**: `GET` gets
  `Access-Control-Allow-Origin: *`, but its preflight answers 404, so no token or custom header
  may go with it. `POST /api/games/export/_ids` (text/plain, up to 300 ids) answers the same way,
  so a gather pass fetches all its games in one request with no token. The masters PGN stays as
  the fallback; the explorer that names the games needs the Lichess login (it answers 401
  without), and without one the walk invents its lines.
- **The archive's size on the phone is small; the downloads are not.** Measured on public
  repertoire studies of 537–1,092 positions in lichessable's anchor band: 489–950 index shards
  (~140–280 MB to scan), about 16,000 puzzles for the largest, whose bodies would take nearly all
  4,096 body shards (~350 MB), while the bodies kept weigh ~6 MB. So a collect scans at most 100
  shards a press, says the size first, keeps candidates only, and fetches bodies for a working set.
- **D12: the dataset's base URL is a setting**, checked by reading its `meta.json`; bodies are
  kept across rebuilds.

The technical calls, each with its reason:
- **The storm's answers are progress events (`k:"storm"`, cards `s|<positionKey>` and
  `z|<puzzleId>`), as the outline said; the gathered positions and collected puzzles stay on
  each device** (D5's cache tier). They are third parties' answers and rebuild anywhere; the
  events carry what must cross devices (done, missed, the record), and no new file kind enters
  the data repo. A per-device store file is the step after, if gathering on the phone is too slow.
- **lichessable's rules and numbers are ported as shipped** (five win% bands, flat penalties,
  the streak, the pick and stop rules, the draw order, the set, the anchor band), with
  `check-storm.js`'s assertions and controls; its Chessable plumbing (cards, wire, host
  permissions) is replaced by the repertoire index and the progress log.
- **ChessDB scores the walk with Stockfish on a miss; stored positions are re-scored by Stockfish
  (MultiPV 12, depth 20) when idle**, because ChessDB's best move measured optimistic
  (lichessable §23.1). Never `queue` or `store` (D9).
- **The storm is its own screen** (`#/storm`), with the repertoire, a study, a chapter or a
  position as its scope; no engine or explorer while a card is up.

## Revision of 2026-10-07 (Phase 4 built through §5.41)
`PLAN.md` §5.39–§5.41 are built: the storm's rules in core with `check-storm.js`'s assertions,
the sources over the repertoire's chapters, and the answers as progress events. Calls made while
building, each with its reason:
- **Misses go to the back of the deal** (lichessable §14.15), not to the front as the plan's first
  draft said: hardest-first opened every session with the same handful of failures and starved the
  positions never seen. The plan is corrected.
- **The frontier and re-entry use the site's position key** (D10), where lichessable used the FEN's
  first three fields: the same positions, with en passant only when it is legal.
- **The controls are re-run on the port**, each mutation failing exactly the assertions its test
  file's header names: a port that only passes proves less than one whose tests are seen to fail.
- **`storm` stops being the tests' example of an unknown kind** (`future` instead, in the fixture
  data repo too), since the log now knows it.

## Revision of 2026-10-07 (the storm and puzzles built, §5.42–§5.48)
Calls made while building, each with its reason:
- **One game export per line end, not one per gather pass.** A line end's games are walked as soon
  as they arrive, so a gather stopped early has kept what it found; the export is still one
  request for all of a line end's games, sent with no token. Batching a whole pass would hold every
  position back until the last explorer answer (minutes, at the explorer's rate).
- **"Storm from here" names a chapter's move** (`#/storm/<sid>/<cid>?at=…`) rather than a FEN: the
  lines through it are then the chapter index's, found with no search.
- **The storm has its own Stockfish client** over the same worker build and search lifecycle: its
  screen shows no engine panel, and it asks one position at a time and waits for the answer.
- **Stockfish's re-scoring is on by default on a wide screen, off on a narrow one** (a minute per
  position at depth 20 is the desktop's job; the phone's grade then keeps ChessDB's one-request
  child tier).
- **An answer's chapter is its position's first line's**, for the record by chapter: a position past
  converging lines belongs to several chapters, and one is enough to place it.
- **Puzzles: Collect asks twice and says the size on the first press** (lichessable §12.7's two
  presses): it is the one control that can spend hundreds of megabytes. The share defaults to 25%
  once puzzles are ready (lichessable's 0 was a guess, and a feature collected on purpose is meant
  to be met); nothing is asked of the dataset before Collect.
- **A puzzle accepts any mate as well as the solution's move** (Lichess's own rule for puzzles
  ending in mate), and its opponent's replies are played after 0.4 s with the clock stopped.

## Revision of 2026-10-07 (Phase 5 planned)
Phase 5 is planned in depth in `PLAN.md` §5.50–§5.66, from mistake-lab (`c525403`: its
architecture reference in full, `index.html`'s game loading, extraction, SRS and Gist code, and
`analyzer/analyze.js`). Settled with evidence:
- **Lichess's game export answers a web page**, with or without the login (`200`,
  `Access-Control-Allow-Origin: *`; preflight `204` allowing `Authorization`), checked live.
  **chess.com's could not be checked** (this container's proxy refuses it; third-party reports say
  it doesn't answer other origins), so chess.com games come through the analyzer; the owner's
  browser settles it (TESTING.md).
- **The game data's size on the phone is small**: 4.3 KB a game in the analyzer's shape (about
  5 MB for 1,000 games), 0.9 KB in the compact form kept on the device, measured on 200 of the
  owner's public Lichess games.
- **Reading a gist needs no token permission** (github/docs `8794b3c`: the fine-grained Gists
  permission covers writes only), so the Gist is read with the gist's ID; mistake-lab's own page
  reads its raw files cross-origin every day.

Asked of the owner (D5's open point, a format the owner's data would be written in): **where the
analyzer's output lives once mistake-lab retires**, (a) the data repo, `games/<YYYY-MM>.jsonl`
written by a converter run after the analyzer (recommended), or (b) the Gist, read-only. Until the
answer the site reads the Gist, which the migration needs anyway (§5.66 waits).

The technical calls, each with its reason:
- **D5: games are derived data on each device**, rebuilt from their source; only what is done with
  them is synced, as progress events.
- **Game cards are `m|<pid>`, with mistake-lab's pid verbatim; plan cards `p|<key>`** re-keyed
  through `positionKey` (D10): the migration maps game cards one to one.
- **mistake-lab's grades, thresholds and numbers are ported as they are** (the 10-point mistake,
  the advantage rules, the grade bands, the recidivism gates, weak spots' 50% over 5 games, the
  checklist's presets), with its per-game counts as the extraction's test.
- **New event kinds**: `snapshot`, `drop`, `relapse`, `plan`, `dismiss`, `saved`, `played`,
  `practice`. A snapshot is applied only to a card with no review before it, so the site's own
  reviews win over a migrated state.
- **D15 changed in one detail: custom deviations become a repertoire study** ("From mistake-lab",
  a chapter per position), not events: a move to play is repertoire content and the site owns the
  studies (D3); its cards start new (D19). Dismissals and plan enrolments stay events.
- **A daily limit of new game cards** (10 by default): mistake-lab's queue had none, and its whole
  backlog would arrive on the first day.

## Revision of 2026-10-07 (Phase 5 built through §5.55)
`PLAN.md` §5.50–§5.55 are built. Calls made while building, each with its reason:
- **The extraction is tested against mistake-lab's own code**, not a reading of it: its
  `extractMistakesForGame` and advantage pass, cut out of `index.html` and run in Node, produced
  the expected items for the fixture games, and the port matches them item for item.
- **Items are extracted in memory per game, not stored**, and the repertoire's moves are left out
  afterwards (mistake-lab's own post-filter when its trie loads late): a sync that changes the
  repertoire then costs no re-extraction. 1,000 games extract in 0.8 s in Node.
- **The Gist is read without a token** (a secret gist's ID is enough, and a fine-grained token's
  Gists permission is for writes only), so Games needs no new token; the migration (§5.64) asks for
  one once, as D15 says.
- **A tactic's optional lines are not asked** (those leaving a solved line at the user's own move:
  mistake-lab's "Find a stronger move", outside its grade).
- **Advantage cards wait for practice (§5.57)**: they are counted on the session's last screen and
  left out of it, rather than shown as a card that can't be played yet.
- **The timing tests take the best of nine runs, not three.** In a fresh container the same code's
  replay took 197–244 ms from run to run, and the commit before Phase 5 failed the 200 ms limit as
  often as this one; the least of more runs is what the code costs. The limits are unchanged, and
  Phase 5's replay kinds are folded out of the loop's line so it is as small as before.


## Revision of 2026-10-07 (Phase 5 built through §5.63)
`PLAN.md` §5.56–§5.63 are built (§5.66 waits for the owner's answer; §5.65's acceptance test is in
`TESTING.md`). Calls made while building, each with its reason:
- **mistake-lab's own code is each part's test**: its functions are cut out of `index.html` and run
  in Node in a sandbox that turns its UI into no-ops (`test/fixtures/games/mistake-lab-sandbox.cjs`),
  on cases made for each rule; their answers are recorded in the fixtures and the port must give the
  same (the sequence check, the opponent's picks, the advantage drill, the review, deviations, gaps,
  recidivism, weak spots, the checklist's generator, the voice matcher). A reading of 30,000 lines
  misses details a run doesn't.
- **Deviations and weak spots walk every game**, where mistake-lab walks only the games that gave it
  an item (its games list drops the rest first): a game played without a mistake is still a game
  played. The counts beside mistake-lab's differ by those games (TESTING.md says so).
- **Practice judges each move at the game trainer's depth** (18, 16 on a narrow screen), not
  mistake-lab's silent depth 22: one search a move, in the background, so the phone isn't kept
  busy; an advantage drill waits for each judge, as mistake-lab's does, so a collapse ends it.
- **Plan cards are new cards like the others**: the daily limit of new game cards counts them
  (mistake-lab had no limit at all); their content is every study's comments at the position,
  so the migration's Notes study is read too.
- **Checklists are kept on the device that made them**, as regenerable definitions (mistake-lab's
  are too); the exclusions (`drop` on `c|<leafKey>`) and the results (`practice` with the preset)
  are synced, so a checklist made again on the other device shows the same progress. A checklist
  drill stopped counts as a loss (was: nothing; revision of 2026-10-31 below).
- **Two small fixes over mistake-lab, on purpose**: a castle that gives check is matched and spoken
  as a castle by voice input; the game trainer's board sends castling as standard UCI, as the
  analyzer's lines and Stockfish write it.
- **What is left of mistake-lab** (an audit of its reference against what was built) is in `PLAN.md`
  §6, built before it retires: none of it needs the owner.

## Revision of 2026-10-07 (the engine line after a move, PLAN.md §6 item 1)
- **mistake-lab's engine line is ported from its code, not its reference**: run in Node on ten cases,
  its states after every step are the port's test. Where the two disagree the code wins: stepping
  back into an alternative's shared start stays in the alternative (the reference says it returns to
  the main line).
- **The line uses the trainer's depth (18, 16 on a narrow screen)** for branches and extensions, not
  mistake-lab's adaptive 16–22 and its depth-22 prepared extension: one engine client, the phone not
  kept searching.
- **Left out**: starting a line by moving an opponent's piece (mistake-lab's own issue #23 is open on
  it) and Copy as PGN; promotions in a branch are the user's choice, where mistake-lab always queens.

## Revision of 2026-10-07 (practice: resume, premoves, the repertoire check, the hint; §6 item 2)
- **The repertoire check runs in every game practised from a position** (from a game's move, after a
  mistake card, from the analysis board), not only mistake-lab's filter practice: the site has one kind
  of practice game, and the check only asks before ply 20 where the repertoire has a move.
- **A move taken back is kept with the game, not added to the Repertoire check**: mistake-lab saves it
  as a custom deviation, which the migration turns into repertoire content (D15's revision); a move
  the user got wrong while practising isn't repertoire content. The review and the history entry show
  it ("corrected: you first tried e6").
- **The game in play is kept in this device's storage** (`repworks-practice-game`), not synced: it is
  a game in progress on one device, as mistake-lab's is; four hours, two moves, as mistake-lab's.

## Revision of 2026-10-07 (tactics detected after a practice game; §6 item 3)
- **The scan runs after every practice game**, not only after mistake-lab's silent ones: every move
  here is judged in the background already, which is what mistake-lab's detection rides on.
- **The scan uses mistake-lab's depth (20, one less on a phone) with five seconds a search at most**,
  on the same Stockfish client as the judges, one search at a time; a tactic walk is a few dozen
  searches, so a phone gives it a minute or two in the background while the review is read.
- **Detected tactics live with the game just ended**, as mistake-lab's do (its candidates are on the
  live line, not in the history); a saved one is a `saved` event, drilled in the game cards.

## Revision of 2026-10-07 (the games' own explorer; §6 item 4)
- **The opening index is built when first needed** (the explorer opened, or a practice game titled),
  from the games in the date filter, and kept until they change; mistake-lab builds it in timed batches
  in the background. A thousand games replay in well under a second on a desktop; the phone pays it
  once a session, only if the explorer is used.
- **The explorer filters the Games list** while it is off the start, practice games included (they are
  in the list too); the colour filter is the list's.

## Revision of 2026-10-07 (Hide time trouble; §6 built)
- **"Hide time trouble" leaves the mistakes out of the game cards too**, not only the list's counts, as
  mistake-lab's filter does (its queue is its filtered list); the cards come back when it is off.
- **§6's list of what was left of mistake-lab is built**: mistake-lab can retire once the owner's
  checks pass (§5.65), its analyzer staying until §5.66's answer (D8).


## Revision of 2026-10-07 (GitHub's GraphQL failure)
- **A GraphQL request GitHub fails on is made again through REST at once** (D4): its untyped
  "Something went wrong while executing your query" (the owner's phone, after a while of editing a
  study) is most often its GraphQL time limit, which the same large commit meets again on every
  retry. The commit goes through REST's tree, commit and fast-forward-only ref update from the same
  parent, so a GraphQL commit that landed after all refuses it as stale and the next pull adopts
  the first; a blob query that failed is read through REST. GraphQL stays the default write.

## Revision of 2026-10-07 (Quiz from here, Practise from here, Collect all)
- **"Play from here" is "Quiz from here"** (the owner's naming): "Play" read as a game against the
  database or an engine; the view asks the line's moves. "Practise from here" is the game.
- **Collect has an all-at-once button.** The 100-shard bound was a phone-driven default, not a
  desktop limit; both buttons are on both devices, the plain one still the cautious default.

## Revision of 2026-10-07 (prioritize a study and paused lines, planned)
- **A line is paused, not a move or a position** (the owner's answer): the unit the owner sees in
  the line list. The mark is a `line` event in the progress log (the owner's answer), naming the
  line's path. It also covers the line's later extensions, so editing a paused line doesn't revive
  it.
- **A card is held back only when every line through it is paused**, in every study. Cards are
  per position and move (D3), so a move shared with an active line has to stay trained. Pausing
  is not suspending: a suspended move is played for the user, while a paused line is not trained.
- **"Critical" is how hard the moves are to find, plus the owner's must-learn mark.** The owner's
  own games are left out, since the owner learns a repertoire before playing it.
- **The ranking is greedy by marginal value, not the script's d'Hondt slots.** A line's value is
  its reach times the chance of leaving the repertoire along it, counting only moves not covered
  by a line taken before it. Unlike d'Hondt, this accounts for moves already known and how hard a
  move is, and it gives "the next N" directly. The checklist (§5.62) keeps d'Hondt.
- **Prioritizing keeps lines already learned, and further lines come in by hand** (the owner's
  answers): a ranking never stops reviews the owner didn't give up, and nothing is unpaused
  without a press.

## Revision of 2026-10-07 (prioritize a study and paused lines, built)
- **Maia fills a thin explorer for the reach as well as for natural moves**: deep in a line the
  explorer has a handful of games, and Maia's guess is better than shares from noise.
- **Gaps only where the study answers some reply**: at a line's end every reply is uncovered by
  design, so listing them would bury the real holes.
- **A paused line picked from the list shows its never-learned moves as new moves** (nothing
  recorded), rather than asking moves the owner has never seen.

## Revision of 2026-10-08 (the storm after the owner's first test, PLAN.md §5.71)
- **The deal is spread over line ends, as lichessable's is (§30, §30b)**: the port had left the
  spread out and sorted on the raw reach, which dealt one line end's positions in a row. The reach
  is a bucket again, and the recent window is kept per device (localStorage), not synced: which
  lines this device dealt last is neither expensive nor useful to another device (lichessable kept
  it local for the same reason).
- **The gather walks one game at every line end before the rest** (a departure from lichessable,
  whose gather walked four games at a time): what a gather costs is the same, and one stopped early
  covers the repertoire rather than a corner of it.
- **Analyse goes to the analysis board with the session kept**, rather than a board inside the
  storm as lichessable's: repworks' analysis board already has the engine, the explorer, Add to a
  chapter and practice, and a second board would drift from it. The session is let go as soon as
  the page goes anywhere but the storm and that board.
- **A storm's verdict can be paused** (not in lichessable): the clock is stopped between cards
  anyway, so a position looked at for longer costs nothing.

## Revision of 2026-10-08 (a left click clears drawn arrows)
- **A left click clears drawn arrows wherever arrows are drawn** (the owner's request), reversing
  PLAN.md §4.11's "shapes change only by drawing". chessground's own rule decides what clears: a
  press that neither picks up a piece that can move nor plays the selected one, so moving a piece
  never clears. In the editor the cleared arrows leave the study as an edit, undone by Ctrl+Z, as
  on Lichess; a storm card's sketch is cleared; on boards whose arrows aren't edited (Read, the
  trainer, a game's review, practice) it clears what was drawn over them, while the study's arrows
  and the engine's stay, being content rather than drawing. Where no move can be made, a press on
  any piece clears too. Draw mode on a touch screen
  keeps a tap for circles.

## Revision of 2026-10-08 (Stockfish 19 as an option, PLAN.md §5.75)
- **Stockfish 19 (npm `stockfish@19.0.0`, lite) is an option beside 18, chosen per device in the
  engine settings; 18 stays the default** (the owner's request). 2026-10-06 kept 18 alone because
  it was proven on the owner's phone in mistake-lab; that still holds for 18, and 19 is not yet
  checked there, so it is offered rather than swapped in. The choice is a device setting, as the
  threads are, and the other engine client (the storm, practice, reviews) follows it.

## Revision of 2026-10-08 (the queue waits at a line's end too)
- **"At a line's end: wait" holds the day's queue and show and grade too,** not only Learn (the
  owner's report: set to wait, review still went on by itself). Reversing §5.17's "the queue goes
  on by itself": with "go on" the queue goes on after two paces as before; with "wait" (the
  default) its lines end with "Line done · Next: …" and "Next line" (2 in show and grade). A line
  picked from the list is unchanged.

## Revision of 2026-10-08 (the owner's notes: repetitions, mistakes asked again, ←, PLAN.md §5.77)
- **A line learned is walked twice, and a mistake is asked again at the line's end until right
  twice in a row, by default** (the owner's numbers), both per-device settings beside §5.17's.
  Neither grades anything again: a card is still graded once a session (§5.6), so the later passes
  and the retries are practice and FSRS sees one answer, as Chessable's repetitions don't count
  either. Show and grade does neither: a move shown can't be found again.
- **A drill's misses come back until right** (retry, drill, the pins); a pin's `drill` event still
  records the first answer only, so its steps (§5.8) are unchanged.
- **← goes back to where the page was opened from**, reversing each screen's fixed parent (the
  studies, the games, the chapter): the browser's own history, stamped per entry, skipping the
  page's own entries (a study's chapters, training's lines, the storm's scopes), so one press
  leaves the page. A page opened from outside the app keeps its parent. Within the storm, ← still
  ends a live session first: it is the storm's way out, and its review is the session's end.
- **The storm's session is kept on any page while its clock is stopped**, for the entry it was
  started on (revising §5.71's "let go as soon as the page goes anywhere but the storm and that
  board", which lost it on Practise from the board, say). A storm opened anew starts afresh, as
  before. The practice game and the game cards' session are kept the same way.
- **The analysis board takes the side it was opened from** wherever a page opens it, and Practise
  from it plays that side; a FEN set up on the board still turns it to the side to move.
- **Maia's worker ended for being unused is `idle`, not `off`**: its columns stay and the next ask
  starts it again (the owner's report: the columns vanished until Maia was switched off and on).

## Revision of 2026-10-09 (ChessDB's answers on the panel kept fresh)
- **The panel asks ChessDB again for a cached answer over an hour old**, after showing the cached
  one at once (revising D5's ChessDB TTL for the panel only). The owner's report: a position
  showed Nd5 alone as ChessDB's move from a cached answer, while ChessDB itself had since added
  Qh5+ and Bc4 at 0.00. ChessDB keeps learning, and one request per position looked at is cheap;
  the searches keep the 7 days, since they ask hundreds of positions. A failed refresh keeps the
  cached answer up.

## Revision of 2026-10-09 (training: every move asked, the arrows at the end, Read in a session, PLAN.md §5.78)
- **"From the start, asked" asks every own move of the line, on every pass**, whatever the
  auto-play mode (revising §5.17's `ask`, which asked the prefix only and let the mode decide after
  it). The owner's report: with it on, a line's repetition was almost all played for them. Only a
  suspended move is still played: suspending is the owner's own "always play this for me".
  Grading is unchanged (a card graded once a session, only when due).
- **The study's arrows show at a line's end**, not before: before the end an arrow could give a
  move away, as comments could.
- **Read is available within a session**, in its place on the screen; the session waits (a move
  due to be played is held) and goes on where it was.

## Revision of 2026-10-09 (the board's size, PLAN.md §5.79)
- **The board's size is the owner's, dragged from its corner, and one for every page** (study,
  training, practice and the rest of the training layout), kept per device. The default is as
  large as fits on every page: training and practice lose their 640 px cap and fit the window's
  height as the chapter view does, so the boards match before anything is dragged. Per device,
  not synced, because the right size depends on the screen.

## Revision of 2026-10-10 (a storm move judged at depth 20, PLAN.md §5.80)
- **A storm move is judged by Stockfish at depth 20 or by ChessDB, never by the walk's depth-14
  list** (the owner: depth 14 is not good enough to judge a move). A card whose stored list is
  below depth 20 is graded by two fresh searches at depth 20 (the phone too, was 18), 8 s each at
  most. The walk keeps depth 14 for finding positions, so gathering is no slower.

## Revision of 2026-10-10 (a set's look-ahead, PLAN.md §5.81)
- **A set deepens its own cards while the user thinks** (the owner's request): the card on the
  board, then the rest of the six, to MultiPV 12 at depth 20, stored as the home's deepening
  stores them. A move pre-empts it, so the grade is never slower for it.

## Revision of 2026-10-10 (Maia in the storm, PLAN.md §5.82)
- **Maia rates the storm's positions in the background, never during a card** (the owner asked
  for a difficulty per position and an unintuitive storm without slowing the storm): about a
  second a position at six ratings, while the storm's home is open, kept with the position on the
  device. A session deals at once from what is kept.
- **The difficulty is a rating**: where Maia finds a good move (great or good) half the time,
  between 1000 and 2600. **Unintuitive** means Maia's likeliest move at the user's Maia rating is
  an inaccuracy or worse (it would not count as found), judged only by a list that may judge a
  move (§5.80).
- **No new field in the progress log**: an unintuitive storm's answers are ordinary `storm`
  events.

## Revision of 2026-10-10 ("Train" from the study, PLAN.md §5.83)
- **"Train" in a repertoire study selects the line shown and waits** (the owner: it should land on
  the variation browsed, the topmost at a fork, and not start a review by itself). Was: the
  study's queue started at once, from its first chapter's lines. A session left for the study is
  taken up again only while the move shown is still on its line.

## Revision of 2026-10-10 (Stockfish alone judges a storm move, PLAN.md §5.84)
- **A storm move is judged by Stockfish only, never by ChessDB** (the owner, as in lichessable).
  Was (§5.80): ChessDB's list, or Stockfish's at depth 20. Why: ChessDB gives no depth, and the
  moves outside its analysed book are computed on the spot, so a shallow score can't be told from
  a deep one. ChessDB still finds positions in the gather. Maia's difficulty and the unintuitive
  storm follow: they need a Stockfish list of depth 20 or more.
- **The deepened standard is depth 24 on a desktop, 22 on a phone** (MultiPV 12; was 20), searched
  while the user thinks, in a timed storm as in a set; a search stopped by the move is kept if it
  reached 20. A list of 20 or more still judges a move.
- **The storm's Stockfish runs on the device's chosen threads**, as the study page's does (it ran
  on one).

## Revision of 2026-10-11 (the card panel into the move's menu, PLAN.md §5.90)
- **An own move's training card lives in its move menu, not a panel** (the owner: the panel was
  tiny and not resizable). Was (§5.7, §5.18): a panel under the notation with the card's state,
  the suspend toggle, "Add alternative…" and the alternatives' ✕.
- **The move menu loses Copy FEN and Read from here; Analyse, Storm, Practise and the plan card
  move to the study's ☰ menu**, acting on the move shown (the owner's request, to make room).

## Revision of 2026-10-11 (a note on a game card, PLAN.md §5.91)
- **D4: a new event kind `note`** on a game card (`m|<pid>`): `text`, the card's note as one PGN
  comment (words, `(…)` lines, `[%csl …][%cal …]`), the latest winning and '' removing it. Why an
  event and not a field of the saved item: a game's own mistakes have no `saved` event, a note is
  edited after saving, and older builds skip a kind they don't know. Shown only after the card is
  answered (the owner's choice).

## Revision of 2026-10-11 (a desktop layout trial, PLAN.md §5.92)
- **D21 on a wide screen: the board in the page's middle, between two sides of one width,** and
  the study and the training screen sharing that frame, so the board keeps its place on
  Study ↔ Train (the owner's request). Was: the chapter list 220px and the panel a third of the
  width, the training screen its own grid. The board pages keep to a centred 1600px column, the
  installed desktop app has no top bar, and the sync status moved to the footer, quiet unless
  something is wrong. A trial, for the owner to judge.
- **Second round, the same day:** the eval bar left of the board, Chess.com's width with its
  number, the chapter list filling the rest of its side but only as tall as its chapters (a
  280px list with empty room before the board was tried first and dropped); the explorer's counts short (k, M, B), its columns
  each hideable (a per-device setting), Move and Eval narrower.

## Revision of 2026-10-11 (the study page, option B, PLAN.md §5.94)
- **D21 from 1150px: the engine and the explorer left of the board, the notation alone on its
  right as running text, and the chapter picked in the head with ‹ ›** (the owner's choice of two
  designs). Was (§5.92): the chapter list on the left, the engine, notation and explorer stacked on
  the right in three scrolling boxes, and Qchess's two-column move table. Why: the list left most
  of its side empty while the notation, the page's main work, had the least room. Under 1150px
  nothing changed. The board stays resizable.

## Revision of 2026-10-11 (the owner's notes on option B, PLAN.md §5.95)
- **⏭ is back in the study's move bar** (the owner's request), reversing §5.89's removal.
- **The move shown's comment gets a panel under the board on the stage, where the board leaves
  room**, for reading; the notation still shows it in place. "+" New chapter returns to the
  stage's head (§5.88 had it in ☰ only); the phone's stays in ☰.

## Revision of 2026-10-12 (clickable lines: words, null moves, ↓, PLAN.md §5.96)
- **D21 / §5.12: a line may hold words.** A group starting with a move number and a move is a line;
  words after a move are text, and the line goes on at the next move number. Was: any word made
  the group a remark (q_extension's rule). Why: the owner writes explanations inside a line, and
  resuming only at a number keeps squares and moves named in the words from being played.
- **`--` is a null move in a comment's line**, played as a pass and never out of check, so a plan
  shows one side's moves in a row. Stepping through the line passes over the passes (the owner's
  note), so each → shows a move of the plan.
- **↓ on a move whose comment has a line enters it**, ahead of ↓'s next variation, and ↑ ↓ move
  between the comment's lines; ↑ on the first leaves. The owner asked for "like selecting a
  branch"; the variation stays one ← → away.

## Revision of 2026-10-12 (lines from the comments quizzed in review, PLAN.md §5.98)
- **D16 / §5.12: the clickable lines in comments are quizzed in review**, on the main board at a
  review walk's end, as the walk's mistakes are retried: only lines starting with the opponent's
  move, none where an own move is marked `?`, `?!` or `??`, a first move marked `!` or `!!`
  important (the owner's rules). Practice only: no grade, no event, so the progress log's format is
  unchanged and the lines come back with the moves around them. Why the main board: one board to
  play on, with the trainer's pace, keys and arrows. Why a chip rather than a popup: the owner
  found popups coming and going annoying; the chip only appears and grows, and shows the small
  boards when asked. Grading the lines as cards of their own is left to the owner (a data format).

## Revision of 2026-10-12 (lines from the comments: "Quiz now", "Quiz lines", PLAN.md §5.99)
- **§5.98's quiz at a walk's end no longer starts by itself**: the line's end waits for "Next
  line" or "Quiz lines" whenever lines from the comments are left to quiz, and each line can be
  quizzed at its comment by "Quiz now" on the chip's card, the walk resuming where it was. Why:
  the owner's request; the quiz is practice, so the user decides when it is worth the time. The
  walk's move asked keeps its wrong moves and time across the quiz, so its grade is unchanged.

## Revision of 2026-10-12 (kinds of storm position and the focus, PLAN.md §5.100)
- **The storm gains a focus over tags, not a storm per idea**: the unintuitive storm (§5.82)
  becomes one of twelve chips in three groups (hard for you, the move, the situation), any chip of
  a group matching and every group chosen having to. Why: the owner asked for important decisions,
  only moves and positional decisions; as tags they combine ("Critical + Quiet"), and each is
  worked out from the list and Maia's policies already kept, so it costs no request.
- **The gather keeps positions the classic storm refuses**, with a `kind` on the stored position
  (only, punish, hold, convert), and one more request after an opponent's error. The classic storm
  and set never deal them, so they stay as they were. The kind is on-device cache data (D5's
  cache tier), not in the data repo; answers are ordinary `storm` events.
- **The classic storm deals last the positions Maia at the user's rating finds easily** (85% of the
  time). Why: they are mostly wasted cards; kept rather than dropped, since they feed the streak.
- **Questions other than "find a move"** (two moves, who's better, what's the threat) are planned
  in §5.101 for the next session.

## Revision of 2026-10-12 (storm positions shared, and an overnight gather, PLAN.md §5.102)
- **The gathered positions are shared through the data repo, revising the revision of 2026-10-07**
  ("stay on each device", D5's cache tier): each device writes those it gathered to
  `storm/<dev>/<YYYY-MM-DD>.<k>.jsonl` (a new file kind in format 1, written only by `<dev>`, one
  JSON position a line), and merges the other devices' files into its store. Why: the owner wants
  to gather overnight on one device and play the storm on another; that revision named a
  per-device file as the step after. Through the ordinary sync rather than a separate upload
  because the sync already handles offline, stale heads and lost answers; a device's own folder
  needs no merge since only it writes there. Files by the day gathered so a night's positions
  leave earlier files as they were (the repo's history grows by what changed). The format number
  stays 1: an older app classifies the files as `other` and leaves them alone.
- **A cleared position stays cleared on that device** (a tombstone with the time) unless another
  device gathers it again; other devices keep their copies. Why: Clear is per device, and a
  position that came back at the next sync would make it look broken.
- **`storeMax` 4,000** (was lichessable's 900), the done positions out first. Why: a night over the
  whole repertoire gathers more than 900, and evicting unseen positions oldest-first would throw
  away the start of the night.
- **An overnight gather walks older games through the explorer's `until`**, four months back a
  pass, 13 passes. Why: the explorer names at most four top and four recent games per position, so
  a second pass with the same filter finds nothing new; an older window names other games.

## Revision of 2026-10-12 (focused scoring, PLAN.md §5.103)
- **The storm's deepening may run an engine a core** ("Focused", per device, off by default):
  `hardwareConcurrency − 1` single-threaded workers, at most 16, each on a position of its own,
  64 MB of hash each. Was (§5.84): one worker on the study page's threads, 32 MB. Why: the owner
  saw the computer at half its CPU while positions waited; independent positions in parallel scale
  with the cores better than one search on many threads, and need no isolated page. Sessions keep
  the one engine. MultiPV stays 12.

## Revision of 2026-10-12 (the deepening's progress, PLAN.md §5.104)
- **A deepening search runs up to 120 s** (was 60 s), the look-ahead's too. Why: the owner asked;
  at MultiPV 12 a position takes about 19 s a thread at depth 20 and more at 24, so a minute cut
  slow devices short of the target.
- **The storm's home shows the deepening's progress** (the run, each engine, the last positions)
  and the console logs it. Why: the owner wants to see what the re-scoring is doing.
- **300 s, not 120 s** (the owner, the same day): 120 s still left positions short of the target
  depth, and they would rather the deepening be slow than the depths uneven.
- **600 s, not 300 s** (the owner, the same day): 300 s still left some short.

## Revision of 2026-10-12 (overnight scoring, too easy, PLAN.md §5.105)
- **With Focused on, an overnight gather scores every position before its next pass.** Was
  (§5.102): scoring between passes for as long as the pass took. Why: the owner prefers every
  position scored to more passes. Without Focused the time share stays (one engine would rarely
  finish).
- **A position Maia at the user's rating solves 95% of the time or more is never dealt** (kept in
  the store). Why: the owner's call, 95% their suggestion; 85% stays "easy, dealt last".

## Revision of 2026-10-13 (review lines to their end, every first answer graded, PLAN.md §5.106)
- **A move reviewed before is graded the first time it is asked in a session, due or not.** Was
  (§5.78, 2026-10-09): asked moves not due were practice, ungraded. Why: a miss on such a move is
  evidence of forgetting and was lost; Chessable's Overstudy counts it too. The owner chose that
  right answers count as well (option B over A), so a line's moves come due together. A move in
  its learning step is still graded only when due.
- **Review lines go past their last due move to their end** (short of a move never answered).
  Was (§5.4): a review line ended at its last due move. The owner sees value in the cut (a hard
  move at ply 12 can make the rest obvious); noted in §5.106 for later, not built.

## Revision of 2026-10-13 (auto-play `session`: the latest answer counts, PLAN.md §5.107)
- **A miss answered right later in the session is played again in `session` mode, a mistake
  retried included.** Was (§5.77): a mistake retried stayed a mistake for auto-play, so the move
  was asked on every line for the rest of the session. Why: the owner's request; a right answer
  after the miss shows the move is known again. `difficult` keeps a missed move asked.

## Revision of 2026-10-15 (pin while retrying, learning's mistakes, no arrow, PLAN.md §5.110)
- **A move played for the user never shows an arrow first.** Was (§5.6): a move in its learning
  step got its arrow before being played. Why: the owner's request; it read as a green arrow
  flashing during auto-play.
- **A new move played after a wrong move or Hint is a mistake retried at the walk's end** (§5.77
  applies to learning too). Was: a taught move always counted as right. Why: the owner's request.

## Revision of 2026-10-16 (Analyse on every board, PLAN.md §5.112)
- **A timed storm card can be analysed: it is passed** (no points, the streak ends, the clock
  stops). Was (§5.71): Analyse only in a set, or between a storm's cards. Why: the owner's request,
  Analyse wherever a board is shown, "even when they are being quizzed on storm positions".
- **The analysis board goes back to any page it was opened from**, not only the storm, and a
  training session waits for its history entry whenever it is left, as the storm's did. Was: a
  training session ended as soon as its screen went. Why: the same request, "make sure going back
  and forth is working".

## Revision of 2026-10-16 (auto-play set apart for the queue and for Learn and a line picked, PLAN.md §5.113)
- **D16: two auto-play settings, the queue's and Learn's and a line picked's; the latter `off` by
  default.** Was (§5.17): one mode for every session, `due` by default. Why: the owner's request,
  auto-play on in review and off when learning or picking a line, at once.
- **D16: "A line starts" says only where the board starts** (first new or due move, or the start);
  the auto-play mode decides every move from there. Was (§5.17): from the start, the moves before
  the first need were all played ("played") or all asked ("asked"), whatever the mode. Why: the
  owner's report, a move never answered auto-played with "answered right this session".
- **D16: a line picked has no rule of its own** for moves not answered (§5.16's `practice` goes):
  its auto-play setting decides. Why: with its own setting, the rule only overrode it.

## Revision of 2026-10-16 (review chapters weakest first, PLAN.md §5.115)
- **The planner orders review lines by chapter, the chapter whose weakest due card has the lowest
  predicted recall first; within a chapter, tree order as before.** Was (§5.4): all review lines in
  the index's order (studies by name, chapters in study order). Why: the owner's request to order
  chapters by their due lines, settled with them on recall instead: a session stopped early then
  leaves the safest moves for later. New and known lines keep the index's order.

## Revision of 2026-10-17 (too easy counts great moves only, PLAN.md §5.117)
- **Too easy: Maia at the user's rating finds a great move (under 3% win given up) 95% of the time
  or more.** Was (§5.105): a great or good move (under 6%). Why: the owner's request, stricter, so
  fewer positions are left out. Easy (85%) and the card's share still count great and good.

## Revision of 2026-10-17 (level up compares two Maia ratings, PLAN.md §5.118)
- **Level up: Maia at a stronger rating finds a good move at least a gap more often than at a
  weaker one, 1800 against 2200 by 25 points by default, all three set per device on the storm's
  home; a rating off the ladder is asked of Maia besides.** Was (§5.100): less than half the time
  at the user's rating and 30 points more at a ladder rating above it. Why: the owner's request; at
  2150 the old rule left few positions.

## Revision of 2026-10-17 (a sequence's alternative moves are a choice, PLAN.md §5.119)
- **A tactic's or sequence's line that branches at the user's own move, the first move included, is
  never asked once another is solved.** Was (§5.55, mistake-lab's rule): optional from the second
  move on, but every alternative first move asked in turn. Why: the owner's report; alternatives
  are there so either move is right, not to review them all.

## Revision of 2026-10-17 (a storm move graded over two depths, PLAN.md §5.120)
- **A storm list's move scores, and the grade's position values, are the mean of the search's last
  two finished depths.** Was (§5.39, §5.84): the last depth's score alone. Why: the owner's report
  of two verdicts they judged wrong; measured, one depth's score swings by more than a band is
  wide, and the two-depth mean matched a deeper search more often (PLAN.md §5.120). The bands, the
  curve and the depths are unchanged; the stored format too (`scored[].s` holds the mean), and lists
  already kept are not scored again.

## Revision of 2026-10-18 (a line in the queue starting where it branches, PLAN.md §5.121)
- **D16: "A line starts" in the day's queue has a third choice, where the line branches from the
  line walked before it** (from the start for a chapter's first line; later passes from the same
  place). Learn and a line picked keep the two. Why: the owner's request; the queue's review lines
  of a chapter follow each other in tree order, so the board need not go back to move 1.

## Revision of 2026-10-18 (difficult lines, overstudy, PLAN.md §5.124)
- **A session over the lines through difficult moves, which grades only due moves**: everything
  else it asks is practice, with no event. Every other recording session keeps §5.106's rule (any
  reviewed move's first answer graded). Why: the owner's request; overstudy ahead of time should
  change no schedule, and a due move answered there counts as it would in the queue.

## Revision of 2026-10-18 (puzzles in a focused storm, PLAN.md §5.125)
- **A focus may deal puzzles**, revising §5.100's "a focus deals no puzzles": a per-device
  "Puzzles too" in the focus's panel, off by default, deals them at the share of cards. Why: the
  owner asked for it. Puzzles aren't filtered by the focus, since the tags need a list and Maia's
  policies a puzzle doesn't have.

## Revision of 2026-10-19 (scores at equal ratings, PLAN.md §5.126)
- **The explorer's Score header switches between three views**: the games' own results, the results
  at equal ratings (the rating gap between each move's players and their opponents taken out, the
  opponents' ratings read at the position after the move), and the prepared split. Was (§5.24):
  Score and Prepared, and without the Practical column the header sorted by score (now in ⇅ only).
  Why: the owner asked for it after the "PETER" question; measured, the gap between a position's
  moves moves their scores as much as the differences the bars show.
- **The prepared split is shown at equal ratings by default** (a setting turns it off), its games'
  part moved by the row's gap. The search, q_extension's port, is unchanged: the correction is the
  panel's, so the Practical values still match q_extension's and the prepared bars no longer do
  while the setting is on.
- **The games' own explorer shows each move's score against the ratings' prediction** ("± Elo").

## Revision of 2026-10-19 (show and grade retries its mistakes, PLAN.md §5.127)
- **Show and grade retries a walk's failed moves at its end, each until known once,** in review
  (the queue, a line picked, difficult lines), not in Learn. Was (§5.77): "Show and grade does
  neither: a move shown can't be found again." Why: the owner's request; one known show is enough
  there. Still graded once a session; repetitions stay out of show and grade; *Mistakes retried*
  at 0 turns it off too.

## Revision of 2026-10-19 (opening ideas, PLAN.md §5.128)
- **An idea deck is a PGN file of chapters, one idea each, with `IdeaKind`, `IdeaQuestion` and
  `IdeaSource` headers.** The comment before the first move is the explanation with its arrows,
  the main line plays the idea out, and a side line marked `?` shows where it fails. Chapter 0
  holds the rules of thumb. It is a data format the owner's real data will be written in, so the
  owner approved it first (2026-10-19, with the plan's shape: a pilot, the skill and its tools,
  then idea cards in the app). It needs no change to the site: headers are kept as imported
  (§4.4), and a deck imports today as a reference study. Decided after the pilot, within that
  format: rule n of chapter 0 sums up idea n, and a card's answers are its first move and any
  first move marked `!` beside it, an unmarked side line being playable but not the answer. Why:
  the pilot's rules were numbered apart from its ideas, and its unmarked second-best moves would
  otherwise count as right.
- **Claude's claims about positions rest on tools, never on picturing the board.** The skill
  (`.claude/skills/opening-ideas`) and its tools (`scripts/ideas`) compute a position's facts, run
  Stockfish and Maia under Node, read a repertoire's reach from its move shares, and check a deck.
  They reuse core's parser, writer, Maia encoding and the storm's grading scale, so a deck reads
  and grades as the site would. Why: the owner asked for accuracy and consistency, and Claude's
  weak point in chess is seeing the board, not knowing ideas.
- **Idea cards will be keyed by chapter (`i|<sid>|<cid>`), not by position.** Was: plan cards
  (§5.61), keyed by position, which gather every comment at that position from every study. Why:
  a deck's card should show what the deck says, not the repertoire's notes mixed in.

## Revision of 2026-10-20 (opening ideas: the owner's three rules, PLAN.md §5.128)
- **The repertoire is right: an idea deck teaches it and never reviews it.** At a repertoire
  position, the card's answer and its main line's move are the repertoire's move. It is never
  marked `?`, and no side line beside it grades better (`check --rep`). Was: the skill graded
  every move and reported gaps and improvements. In the pilot, card 12b taught 6...Qb6 where the
  repertoire plays 6...Bc5. Why: the owner, 2026-10-20: the builder chose each move for a
  reason (practical eval, ease of learning, transpositions, recurring moves); the feature isn't
  for finding better moves.
- **Maia is read at 2000 or more.** Was: 1100, 1500 and 1900 by default. Why: the owner: Maia
  plays a little below its number.
- **An idea deck starts with development: where each piece goes, and when.** There is one card
  per square, the condition taken from the development map and confirmed on the board. Was:
  ideas in the order they come up, starting with what the gambit buys. Why: the owner asked for
  it ("define when the f8 bishop should develop to e7, d6, c5 and why"). Decided within it: the
  rules of thumb are split into two overview chapters (where the pieces go; plans and tactics),
  each under 1500 characters, and the duplicate-position warning counts cards only.

## Revision of 2026-10-24 (opening ideas: a card is a decision, PLAN.md §5.128)
- **An idea card is a decision a player could get wrong, asked neutrally.** Was: rule 3 as written
  on 2026-10-20, one card for each square a piece goes to, each asking "where does this piece
  go here, and why?". Now:
  - Development still comes first. A square gets a card only where it is a real decision; a
    natural or forced square is a clause of the piece's rule.
  - The question may say what the opponent just played. It never names the answer's square or
    lists our candidates, and names the moving piece only while that piece still has a real
    choice.
  - The deck check refuses the rest, with Stockfish and Maia 2000/2200.

  Why: the owner, after training the first three decks: the questions were wrong or gave the
  answer away. Measured on those decks: in 43 of 104 cards the named piece had one sensible
  move, and in 66 Maia found the answer 85% of the time or more once the piece was named.
- **A deck has about 12 cards (never more than 15) and at most 8 rules, taken by value from
  `cv.ts decisions`.** Was: 12–18 ideas with no cap on a piece's cards, and no cap at all in the
  lean run (the decks had 27–42 cards). Value is reach × how often Maia misses our move × what its
  likeliest other move gives up. Why: the owner: 30+ cards is too many for a small chapter; the
  owner left the size to Claude (2026-10-24). Decided within it:
  - lean runs the writer and the critic only, `decisions` doing the lenses' search;
  - the card's kind is hidden while it asks, since "break" names the answer's kind.
  - The thresholds: a sensible move is within 10% win of the best (the storm's `ok`). A
    question gives the answer away at 85% once the piece is named. A card is free at 80% found
    unprompted, and rare under 2% reach.


- **No eval bar on the phone (under 900px); the move buttons sit close under the board.** Was: a
  6px strip under the board, and the buttons below an empty feedback line. Why: the owner: the
  number beside the top line reads more clearly. The feedback line takes no room while empty
  (it still shows its message when there is one), so the buttons start 28px under the board's
  foot, with 4px of padding at their sides.

## Revision of 2026-10-25 (opening ideas: one card per stretch of a line, PLAN.md §5.128)
- **A card never asks the very next move of another card's line; one card teaches both, its
  explanation saying the follow-up.** Was: any decision from `decisions` could be a card, so
  deck 4 asked 3. Bf4 …cxd4 and then 4. cxd4 …Qb6. The check refuses a card at the position after
  another card's answer and the opponent's reply (the card's main line's, or the repertoire's
  reply for half the games or more), and warns on one further down another card's main line. A
  reply fewer than half the games take is the opponent's choice, and may have its own card. Why:
  the owner, 2026-10-25: "not efficient, and the knowledge in the second card should be made
  clear in the first card".
- **A deck's cards go to where the repertoire breaks its patterns and to unintuitive moves; the
  patterns are its rules.** What the owner values most: the common patterns, ideas and
  development squares; when we break them (if at all); unintuitive decisions. Decided within it:
  a card that breaks a pattern quotes the rule it breaks and says why.

## Revision of 2026-10-26 (the variation checklist as built, PLAN.md §5.130)
- **Decided in the build**: the event names the number of lines `count` (`n` is the log's own
  counter); a study keeps one list per side (the latest event for that side); a reply on a paused
  line is not an uncovered reply, though the walk doesn't enter it; ✕ is asked every time; Restore
  all shows the lines again at once (the list keeps them, where mistake-lab's dropped them until the
  next generation); the blocks' folds are kept for the browser tab; a list kept on a device before
  §5.130 is written into the log only after that page's first sync, so it never overtakes a list
  made since on another device. Why: each keeps the list one thing on every device, and the rest
  follows mistake-lab where nothing argues otherwise.

## Revision of 2026-10-25 (the variation checklist synced, PLAN.md §5.130)
- **A checklist is synced, as a `checklist` event on `t|<sid>`** (its lines, reserve and gaps as
  UCI moves from the start, with their shares; the latest wins). Was: kept on the device that made
  it (the revision of 2026-10-07), so another device had to ask the explorer again and could pick
  other lines as the explorer's numbers moved. Why: the owner's choice, 2026-10-25. The shown list
  is derived from the event, the exclusions and the pauses, so ✕ still writes only its `drop`.
- **The checklist leaves paused lines out.** Was: §5.70 counted paused lines everywhere but
  training, the checklist included. Why: the owner's choice, 2026-10-25: the checklist drills what
  is trained.
- **The checklist keeps mistake-lab's ranking** (d'Hondt over the explorer's shares, cut at a
  ply), not §5.70's greedy order. Why: the owner's choice, 2026-10-25; the port stays checked
  against mistake-lab's code.

## Revision of 2026-10-22 (the pace of auto-played moves)
- **A faster pace, and the speed and the pauses of auto-played moves are settings.** Was: three
  paces (fast 450 ms, normal 600 ms, relaxed 900 ms), a floor of 450 ms (lichessable's), and the
  pauses fixed at two paces. Now: "fastest" (250 ms) joins them, the floor is 100 ms, and the
  training settings (this device) take a custom number of milliseconds a move, a pause at a
  line's end and a pause to look at a position (after a mistake, between a shown sequence's
  moves, before a comment line's first move); a pause left empty follows the speed as before.
  Why: the owner asked for an even faster pace and for the speed and intervals as a setting.
  Decided within it: a pause of 100–10000 ms; one pause for the line's end, whether the next
  line opens by itself or the trainer goes on; the presets stay in the session's ⋯ menu, with
  "custom" at the speed set in the settings.

## Revision of 2026-10-26 (the best move celebrated, Try again after it, PLAN.md §5.131)
- **A set card found on a retry keeps Try again after the top move too.** Was (§5.85): the top
  move ended the tries. Why: the owner, 2026-10-26: "Sometimes you want to check other
  alternatives even though you guessed correctly." The first answer still counts; the timed
  storm still has none.
- **A game card's mistake, once found, can be tried again**, the grade kept from the first try,
  no limit on practice tries. Was (§5.55): a right answer ended the card. Why: the same request.
- **The top move is titled "Best move!"** in the storm (was the band's "Great move") and
  celebrated on the board. Why: the owner asked for the best move to be clearer and more
  satisfying.

## Revision of 2026-10-28 (Try again always in the storm, PLAN.md §5.135)
- **Every storm verdict offers Try again**, a set's clean first answer and the timed storm's
  included; once the answer counted the tries are practice, nothing scored or recorded, and a
  timed storm's next card and clock wait for Next. Was (§5.85, the revision of 2026-10-26): only a
  set card found on a retry or in the second pass, and the timed storm had none. Why: the owner,
  2026-10-28: "During storm, you should always be able to retry a move, even if you play a
  good/great/best move."

## Revision of 2026-10-28 (a move told worse than good searched again in practice, PLAN.md §5.136)
- **Practice's judge searches a move again before telling it worse than good**: more than 5%
  given up, not the best, searched again at depth 22 (20 on a phone, fifteen seconds at most)
  with the first search's three moves and the move played compared in one search
  (`searchmoves`), and judged by that search. Was (§5.57): one search at depth 18 (16 on a
  phone), a move outside its three lines scored by a search of its own of the position after.
  Why: the owner, 2026-10-28: "I played the best move at 24 depth and it got classified as a
  blunder." The shallow search's noise, through mistake-lab's win-% curve, made a top move a
  blunder; the cost is a second search only on the moves told bad.

## Revision of 2026-10-31 (model games: the plans and goals from a position, PLAN.md §5.141)
- **Model games are read by tools, as repertoires are.** A new skill (`.claude/skills/model-games`)
  and `scripts/ideas/games.ts` read the owner's generated games (Lc0 against Maia from one
  position): the plan, its goals, where the games tip and how the mistakes are punished, every
  number counted from the games and every chess claim checked with Stockfish, Maia and `look`. The
  summary is a Markdown report delivered as a file, not data in the owner's repos; training it
  goes through the idea-deck format the owner already approved. Why: the owner asked for a skill
  to summarize plans and goals from model games (2026-10-31), and the idea decks showed that
  Claude's claims about boards need tools behind them.
- **A repertoire can be read with our moves' shares** (`readRepertoire`'s `ourShares`), for model
  games, where the strong side varies. Without it, as for every repertoire so far, our moves keep
  all of their games. Why: read as a repertoire, the games would otherwise count each of Lc0's
  choices at a position once per game through it.

## Revision of 2026-10-30 (ChessDB's evals asked again until they settle, PLAN.md §5.138)
- **The explorer panel asks ChessDB about the position after its best move, and again about the
  position itself until two asks 15 s or more apart agree** (the same scored moves, each within
  10 cp): at once where the position after the best move disagrees with the move's score, then
  15 s, 30 s and 60 s after the answer before while the panel stays, then on the next visit. A
  settled answer holds for the hour. Was (§5.22): the first answer shown and kept, by the page for
  the whole session and by the worker for an hour. Why: the owner, 2026-10-30: "outdated/wrong
  chessdb evaluation … Going from +0.75 to -0.46 after the best move." ChessDB revises what it
  has hardly analysed once it is asked: 15.bxc3 +0.75 became −0.44 once 15...b5 was scored; the
  panel had kept the first answer. Still `queryall` only (D9).

## Revision of 2026-10-26 (the repertoire check at any ply, and in a checklist's drill, PLAN.md §5.132)
- **The repertoire check runs in a checklist's drill too**, past its line's end, as in a game
  practised from a position: a move the repertoire doesn't have where it has one is taken back
  with the study move named, to play again (or "Ignore for this game"). Was (§5.62): only the
  lead-up was checked, against the line's own moves. Why: the owner, 2026-10-26: "if the user
  deviates from their repertoire with a move, they should be notified during the game and be able
  to retry. Currently when playing a checklist variation, it only stops if the deviation is in
  the beginning."
- **The check asks at any ply.** Was (the revision of 2026-10-07): before ply 20 only,
  mistake-lab's window. Why: the same request; a repertoire longer than ten moves went unchecked
  past move 10, though the review marked the deviation afterwards. The advantage drill stays
  unchecked: it is graded as played.

## Revision of 2026-10-31 (a line added to the checklist by hand, PLAN.md §5.142)
- **D4: a new event kind `pick`**: a line added to a study side's checklist by hand, on `t|<sid>`
  (its UCI moves from the start, `on` true or false, the latest per side and moves deciding), apart
  from the `checklist` event Make writes. Was (§5.130): the list was only what Make chose, so a
  line the explorer ranks low, or a second move of the study, could not be drilled there. Why: the
  owner, 2026-10-31: "add a specific variation from a study to its checklist (that stays even after
  remake)". Decided in the build: the line is to the move shown (study) or the whole line (line
  list); added lines follow the made list's, with no share, and count in the progress; Make leaves
  their leaves out, so the number of lines asked for is besides them; an exclusion never hides a
  picked line; ✕ on one takes it off (and out of the made list where that has it too).
- **A picked line is shown even when its lines are paused**, marked "paused in training". Was
  (earlier the same day): hidden and counted as the made list's paused lines are. Why: the
  owner's first try: a line added 15 plies deep went under "1 paused line hidden", since with
  Prioritize most deep lines are paused until added to training; adding a line is asking for it.

## Revision of 2026-10-31 (Lc0 on the study page, PLAN.md §5.143)
- **A third engine, Lc0, on the study page only**: its network `791556` (the one Lc0's release
  packages bundle, GPL-3.0), converted to ONNX by a port of Lc0's converter and run on
  onnxruntime-web as Maia is, downloaded on first use behind a dialog, off by default. No search:
  its policy is its pick. Beside Stockfish's lines, its share of each first move, and its pick
  marked among the lines within 0.30 of the best; a row of its eval, W/D/L and likeliest moves.
  Never in training or practice. Why: the owner, 2026-10-31: "When I'm unsure which move to pick
  between multiple close-to-equal choices, having the Lc0's pick available would be nice." Lc0's
  own builds can't run in the cloud container and lczero.org is out of its reach; Lichess's
  zerofish runs only tiny networks.
- **Not in any grading yet.** The owner was unsure; Lc0's W/D/L after a move is available for it.
- **Lc0's win / draw / loss read for the board's side**, not White's: for the side at the bottom
  (the chapter's Orientation). Its eval stays White's, as Stockfish's lines. Why: the owner,
  2026-10-31: "should be in the perspective of the board, not always white"; then "The evaluation
  should stay -0.12 even if it's black's advantage. I only meant the % rate".

## Revision of 2026-10-31 (Lc0 vs Maia from a move, PLAN.md §5.144)
- **Lc0 searches here**: a port of its PUCT tree search on the vendored network (Lc0's default
  parameters, one playout at a time, an exact early stop), 800 nodes a move by default. Was
  (§5.143): Lc0's network alone, no search. The board's row stays policy-only. Why: the owner
  asked for Lc0's top move with "accuracy > speed"; on 31 positions Stockfish scored the policy's
  pick 13.6 cp below its best on average, 400–800 nodes about 6.
- **People's move is the Lichess database's most played, Maia blended in under 100 games** (the
  database weighing games / 100), Maia alone with none or when the database fails. The likeliest
  move always, so the line is reproducible. Why: the owner's request, 2026-10-31.
- **The line goes into the chapter only when asked** ("Add to the chapter"), with no comments.

## Revision of 2026-10-31 (a checklist drill stopped counts as a loss)
- **Stop in a checklist drill's game records a loss** at its difficulty, shown on the line's chip
  (Medium 0/1) and in its last five; the end screen says "Counted as a loss" whatever the eval, as
  the drill is won only by mate or Claim victory. Was: a stopped drill counted nothing (mistake-lab's
  abandoned drill), though the end screen said "Counted as a loss". A game the opponent couldn't
  answer still counts nothing. Why: the owner, 2026-10-31: the won / total "doesn't seem to count
  games where I stopped the game and it counted as a loss, it should".

## Revision of 2026-10-31 (endgames, PLAN.md §5.145)
- **A new page, Endgames**: ten theoretical endgames (the queen and rook mates; king and pawn:
  the king in front, the opposition, holding with it, the breakthrough, Réti's study; Lucena;
  Philidor; queen against a pawn), each played for its goal against Stockfish alone, every move
  judged for the goal and a move that throws it away stopping the game until it is taken back.
  Why: the owner's open request of 2026-10-31 ("whatever you think is best for user experience and
  chess improvement"); the endgame was the one part of the game the site didn't train, and a game
  played on from a position answers as people do (database, Maia), not as a defence.
- **No new data format**: a try's result is §5.57's `practice` event at the start's position with
  `preset: "endgame"`; where an endgame stands and when it comes back (1, 3, 7, 14, 30, 60 days by
  the solves in a row) are read back from those events. The bot lens of the weak spots leaves them
  out. Decided in the build: a try counts once, by its first slip, hint or giving up (§5.73's first
  answer), and a win's rules draw (stalemate, repetition, fifty moves) is a miss.
- **Stockfish judges, not a tablebase**: the goal is kept at +2 (a win) or −2 (a draw) for the
  user, on the judges' search (§5.57, §5.136). Every position and its first moves were checked on
  the vendored Stockfish at depths 16 and 18, and the drills played out with the app's judge (§5.145's
  tables); positions it can't judge at that depth were left out. Lichess's tablebase would be exact
  but needs the network and is out of the container's reach.
- **Against a draw, the attacker presses**: of Stockfish's three lines within 0.30 of the best, the
  first whose next two plies give no material away. Why: in a drawn position its first line often
  gave the pawn away and ended the drill in a few moves.

## Revision of 2026-11-01 (endgames judged in the background, PLAN.md §5.146)
- **An endgame's moves are judged in the background**: Stockfish answers the user's move at once,
  its search ahead of the judges', and the user may play on; the first move that threw the goal
  away stops the game when its judge comes in, the board back on that move, Take back taking the
  moves after it too. Replaces §5.145's "the opponent waits for the judge". Why: the owner, on the
  phone: waiting for the evaluation before each answer "feels slow and clunky"; the owner accepted
  that several bad moves may be played before the first is shown, as long as the first is clear.
- **The end waits for the judges**, so a try is never counted solved over a slip still being
  judged; a mate given counts at once. The deeper second search (§5.136) runs for an endgame's move
  only when it looks like a slip.

## Revision of 2026-11-01 (endgames defended by Maia, PLAN.md §5.147)
- **An endgame's opponent is Maia 3 at 2600, checked by Stockfish**: Maia's likeliest move (of its
  first three) that Stockfish finds sound (the game not over, within 0.30 of the best unless the
  opponent is lost anyway, no more material given than Stockfish's own move gives); Stockfish's
  move otherwise, and Stockfish alone when Maia isn't on the device. Replaces §5.145's "Stockfish
  alone". Why: the owner, 2026-11-01: Stockfish "doesn't always play the critical/tricky moves (as
  it knows all moves lose), making the endgame test too easy". Measured over about 300 positions
  of the ten endgames: Maia's move left the user the fewest ways to keep the goal in 117 of 147
  real choices, Stockfish's in 83, Lc0's in 91 to 95; Lc0 also costs seconds a move on a phone.
  Unchecked, Maia once stalemated a drill away, hence Stockfish's check.
- **Maia isn't downloaded for it unasked**: the list says who the opponent is and offers the
  existing download. Stockfish still judges the moves and gives the hint.

## Revision of 2026-11-01 (a draw's attacker pushes on, PLAN.md §5.148)
- **Once a third of a draw drill is held, the attacker pushes a pawn whenever a push is sound**
  (the same check as Maia's moves: not ending the game, within 0.30, no material given), and it
  never goes back to a position of the game while an equally good move doesn't. Why: the owner,
  2026-11-01: in Philidor "Maia (and stockfish) never move the pawn forward so the user never gets
  to practice the method fully"; in a drawn position every move scores 0.00, and the play-outs
  also showed the attacker repeating checks until the app called a threefold repetition. One rule
  for every draw drill, not a script per endgame.

## Revision of 2026-11-01 (repertoire endgames, PLAN.md §5.149)
- **The endgames the repertoire leads to, on the Endgames page**: gathered from the games the
  explorer names at each line end, each walked to its first quiet endgame position with the user
  to move, and played for a goal as the theoretical endgames are. Not in the storm: an endgame is
  technique over many moves, which the endgame drill trains and a one-move storm card doesn't.
  Why: the owner's request of 2026-11-01, with the place left to Claude.
- **An endgame**: at most two pieces a side besides king and pawns, four in all, worth 20 at most,
  with a pawn. **The goal** from Stockfish's score for the user: +3 or better a win (a pawn
  queened, a bare king, or 5 points of material ahead), −1 to +1.5 a draw held for 15 moves; none
  in between or below, so each goal starts a pawn clear of the judge's ±2. **Six categories** by
  the pieces: rook endings, pawn endings, minor pieces, rook and minor piece, queens and two rooks,
  material imbalances.
- **Kept on the device** (D5's cache tier); the tries are §5.145's `practice` events, so they
  cross devices with no new data format. Sharing the positions through the data repo is left for
  the owner to ask for.

## Revision of 2026-11-02 (more endgames, PLAN.md §5.150)
- **The endgames page has 23 theoretical positions in six groups** (was ten in four): the two
  bishops' and the bishop and knight's mates; the square of the pawn and the rook's pawn's corner;
  Vancura; a new group *Rook against a pawn or a minor piece* (the king first; the knight kept
  next to its king; the bishop's safe corner); a new group *Minor pieces* (the wrong bishop, the
  knight against a pawn on the 7th, opposite bishops two pawns down); the queen against a rook's
  and a bishop's pawn. Why: the owner's request of 2026-11-02 ("add more built in positions and
  categories"), the positions and groups left to Claude. Each start checked by Stockfish (one to
  three moves keep the goal, the rest clearly lose it) and played out with the app's own judge
  and opponent, with no good move stopped.
- **An endgame may have its own goal line**, below +2: the two bishops' mate is kept at +1.00 and
  the bishop and knight's at +0.50, where Stockfish scores the whole win about +2.4 and +1.6 and a
  hung piece, a stalemate or the fifty-move rule exactly 0.00. Replaces "kept at +2 (a win) or −2 (a draw)" for those two only. Why: on +2's
  line a slow bishop move would be stopped by the search's noise, and in the bishop and knight no
  blunder could be stopped at all.
- Left out: Saavedra's study, because neither Maia nor Stockfish sets its trap, so its point (the
  underpromotion) would hardly ever come; the queen against a rook, a long win scored about +2.3.

## Revision of 2026-11-04 (what held up a game card's judge, PLAN.md §5.151)
- **A game card's own searches go first**: its three lines and a move's search are put ahead of
  the engine line's background searches (its end, a step past it, a branch), and stop one under
  way, which starts again after. Was (§5.55): one queue, in turn, so a move tried soon after a
  wrong one waited for the line's searches. The judge's depth is unchanged (18, 16 on a phone).
- **Leaving the storm leaves one engine on the device's threads**: focused scoring's workers
  (§5.103, one thread each) are no longer kept for the game cards, practice and the endgames.
- Why: the owner, 2026-11-04: "When retrying a move in game review, the 'Stockfish is
  judging...' takes a pretty long while, even on PC." A first build the same day searched a move
  outside the lines to depth 15 (14 on a phone) instead; reverted: "I didn't want to lower depth.
  15 is too low." Measured since: in a sharp position depth 18 itself takes 3 to 8 s on Stockfish
  19 or on several threads, about a second on Stockfish 18 on one thread; which way to go there is
  the owner's (PLAN.md §5.151).

## Revision of 2026-11-06 (show and grade in the storm, PLAN.md §5.152)
- **The storm has a third session, show and grade**, over the positions whose Stockfish list may
  judge (depth 20 or more: the deepened MultiPV 12): every move shown as an arrow by its band, then
  Found (`2`), Missed (`4`) or the move named on the board or the list.
- **A self-graded answer is an ordinary `storm` event**: Found `b:"good"`, Missed `b:"bad"`, no
  move and no win%, `m:"set"` (unhurried); a move named is written as a set's first answer. No new
  field, so every device reads them and the record and what is done follow unchanged; the band bar
  counts the self-graded ones as Good and Mistake.
- Why: the owner, 2026-11-06: "Let's implement 'show and grade' in storm. We can show which moves
  are best and the other categories with different arrow colour, size and/or opacity … The 'show
  and grade' could be limited to these positions [the deepened ones]." The two keys are the
  trainer's (§5.9), so the ring works here too; naming the move keeps an exact grade for whoever
  wants one.


## Revision of 2026-11-06 (the Chessnut Move planned, PLAN.md §5.153)
- **A robotic board through Web Bluetooth, from the page**: no app, bridge or server (D2 kept).
  Chessnut publishes the Move's protocol, and its own app (ChessnutNext, GPL-3.0) and a Rust SDK
  confirm it. Web Bluetooth ships in Chrome on Android and Windows; **Brave has it off by default
  on every platform** (`brave://flags/#brave-web-bluetooth-api`, read in brave-core), so Brave
  needs the flag, Chrome nothing. No iPhone.
- **The site stays the truth; the board shows its position and is a second way to move.** Each
  position is sent whole (the robot drives every piece there); a move is read by comparing the
  board's report with each legal move's result, once held 600 ms; the robot's own driving is never
  read; a wrong position held 2 s is put back by the robot; a Black player's positions are set up
  turned 180°, so the user's side is always nearest.
- **Nothing new is synced or written**: answers given on the board are ordinary `storm` and
  `practice` events, with no new field; the board's settings stay on the device.
- **Scope first**: the set, show and grade (with puzzles) and practice (with the drills and the
  endgames), then the timed storm with its clock stopped while the board sets up; the repertoire
  trainer and the study's boards later, if asked. A spike page comes first, to check on the day
  the board arrives what the plan takes from documentation (the reports while the robot drives,
  the setup time, the extra light colours).
- Why: the owner, 2026-11-06: "I'm planning on buying the 'Chessnut Move' board and I want to be
  able to use it with Repworks. The most important part is that Storm (not timed) and practice
  mode works. Research and plan the integration … No need to implement anything yet." Planned
  only; the build waits for the owner's word.

## Revision of 2026-11-06 (the Chessnut Move's plan in its own document, CHESSNUT.md)
- **The plan moved to `CHESSNUT.md`**, extensive and build-ready: the protocol as tables and byte
  vectors, the design's decisions with their reasons, what the user sees on each screen, six build
  parts each with its files, steps, named tests and "done", the live checks with what to change for
  each answer, the prompts for the build sessions, and the TESTING.md entries. `PLAN.md` §5.153 now
  points there. Built only when the owner asks.
- **The core code is written and tested already** (the codec, reading moves, the link's reducer,
  the lights, the port, the Web Bluetooth module and a simulated board): 23 tests, this repo's
  strict TypeScript settings and its core boundary, in a scratch project on 2026-11-06; kept as
  `CHESSNUT.md`'s appendices, not in `src`, since nothing is to be built yet.
- **Changed from the first plan** (the entry above, `aa4baa6`): the board mirrors the screen's board
  through one `mirror` prop on `MoveBoard` and `CardBoard`, so each screen opts in with the values
  it already has; Show the move lights the best move instead of driving it (the screen draws an
  arrow and keeps the card's position, and the board follows the screen); the link's rules made
  exact: pieces only lifted are never put back (a hand still holds them), a move the site refuses
  is put back after half a second, a held card's move taken back by hand is Try again; a card's
  setup is a storm phase of its own, `setup`, so the clock never runs during it; the build starts
  with the codec, the Web Bluetooth module, the simulated board and the spike page, so the spike is
  ready the day the board arrives and its answers can change the later parts before they're built.
- Why: the owner, 2026-11-06: "You can make this into it's own plan document. Make it extensive and
  make it as easy as possible to implement, whenever the time comes."

## Revision of 2026-11-06 (after a storm verdict: refutation, line, Continue, PLAN.md §5.154)
- **A storm verdict offers follow-ups**: Show refutation after a Mistake or a Blunder, Show line
  after a Great move or the top move, and Continue after a Good or Great move, which plays the
  opponent's reply (Maia's at the user's rating, Stockfish's without Maia) and asks the position
  after it.
- **A continued position's answers are practice**: graded and shown, never written as `storm`
  events, scored or held; the record, what is done and the review speak only of the gathered
  positions dealt. No new data format.
- Why: the owner, 2026-11-06: "Let's implement 'show refutation' during a storm when the user
  makes a mistake/blunder … After making a good/great/best move - let's add the option to
  continue in the resulting position. We let maia make a move for the opponent then the user is
  prompted to make a move again, which gets graded … Also add 'Show line' after great/best."
  Recording continued answers would put positions into the record that no gather kept, and that
  no later session deals again; kept as practice, they need nothing new on other devices.

## Revision of 2026-11-06 (the storm's gather from a cloud session, PLAN.md §5.155)
- **The gather's loop is core's** (`core/storm/gather.ts`), with the storm's home and a cloud
  script (`scripts/storm-gather.ts`) as its two hosts. Why: the owner asked for the app's gather
  from a cloud session, and with one loop a later change to the gather reaches both.
- **The cloud is a device of its own, `cloud`**, writing only its own `storm/<id>/` folder (and its
  `devices/<id>.json`), through git rather than the app's sync. Why: format 1 already lets any
  device add a folder that every other device merges (§5.102), and a folder only one writer
  touches never conflicts. No new file kind, and the format stays 1.
- **The cloud's positions arrive rated by Maia and scored to the desktop's depth (24).** Why: the
  cloud has the cores and the time, and a phone doesn't deepen by default (§5.45). Maia rates them
  at the ratings the devices' positions carry, since the user's rating and level up's are settings
  on each device, not in the repo.
- **Stockfish 18 lite, the app's default**, rather than a native build, so the lists are the ones
  a device would make. A native binary is an option (`STOCKFISH`).
- **With `--all-devices` the cloud scores other devices' positions too, and a position it scores
  becomes its own**, written to its folder. Why: the owner asked for every device's positions
  scored; a device keeps its deepening of another device's position to itself, so the cloud's
  files are the only way its lists reach the devices, and every device already takes the better
  list of a position it has (§5.102). No new file kind and no app change; the cost is copies in
  the cloud's folder. Rejected: a file of lists alone (a new file kind, and an app change).
- **`--study` and `--chapter` scope a run as the storm's home's scopes do** (§14.21), for the
  walking and the scoring alike.

## Revision of 2026-11-07 (a polish pass, PLAN.md §5.156)
- **A transparent button or chip takes the text it sits on**, not the accent's text that `button`
  gives. In the dark themes the secondary buttons are a shade dimmer, matching the secondary
  links beside them. Why: on Paper, the one light theme, the accent's near-white text left them
  white on white.
- **Paper's warning amber and move numbers are darker** (#8f5e00, #6f6a60), to pass 4.5:1 on its
  page and cards. The dark themes' colours are unchanged. Their remaining contrasts under 4.5:1
  are listed in §5.156 for the owner, since each is a colour chosen in the gallery (§5.86).
- **The settings panel's body is drawn only while it is open.** Why: folded, it replayed the
  whole history a second time and drew a row per card on every visit home (1.8 s against 3.2 s to
  the home's counts at 4× slowdown with 3,000 cards).
- No data format changed.

## Revision of 2026-11-10 (Today, shortcuts, the wrong move shown, keys, empty pages; PLAN.md §5.158)
- **The owner said to build §5.156's ideas but the faster start**, and to leave the Chessnut Move
  until it is bought.
- **Today is a card of its own above the training card**, not a rework of it: one row a kind of
  work with Next, the training card's details kept below. Why: the training card's counts, links
  and settings are tested and used daily; Today adds the kinds the home showed nothing of.
- **The home counts the game cards from the deck's card ids kept on the device** by the Games
  screen, not from the games. Why: the home would otherwise read and extract every game on each
  visit (about 0.8 s per 1,000 games in Node). The cost: the count is as of the last visit to
  Games, and absent on a device that never opened it. The ids are a local cache, not data in the
  repo.
- **The checklist's next line and the storm's positions count for Next** after everything with a
  due date. They never run out, so with them Today rarely says "nothing due"; asked in
  TESTING.md whether they should count only when nothing else is due.
- **The wrong move is marked on its squares, red with a ✕, for about a second**, in training only:
  the storm keeps the move on the board, and game cards show their engine line.
- No data format changed.

## Revision of 2026-11-10, later (share, sounds, Settings and Debug, contrasts; PLAN.md §5.159)
- **A share goes through the service worker** (POST to `./share`, kept in `repworks-share`, Import
  takes it once). Why: Android shares files only by POST, and GitHub Pages can't answer one.
  The cost: a share before the worker has run is refused.
- **Sounds start off.** The owner left it to the build; a phone making sounds by surprise is the
  worse mistake, and turning them on is one tick in Settings.
- **Settings and Debug are two panels.** The remote spike's link stays in the footer while §4.2's
  re-run waits.
- **The dark themes' faint colours are nudged to 4.6:1**, each keeping its hue; the list is in
  §5.159. A unit test now keeps six text/background pairs at 4.5:1 in every theme.
- No data format changed.

## Revision of 2026-11-10, later still (TESTING.md by screen; PLAN.md §5.160)
- **TESTING.md is grouped by screen, newest first within each**, with each item's live checks
  apart from its "Checked" line. Why: the owner plans one testing session over everything; by
  screen it is one pass per screen instead of 80 dated sections.
- **Items replaced by later changes are folded into those, and closed ones dropped** (the list is
  in §5.160). §5.159's reason for keeping the spike's link in the footer was wrong (its re-run was
  reported on 2026-10-07); the link stays, harmlessly.
- No data format changed.

## Revision of 2026-11-10 (Maia's likely moves kept with the position; PLAN.md §5.161)
- **The owner approved §5.157's "not built"**: the home's deepening searches the positions after
  Maia's likely moves too, and the results are stored.
- **A storm position gains one optional field, `after`** (`[{ u, s, d }]`), in the device's store
  and its shared line, which stays version 1. Why: an older build reads the line whole, less the
  new field, where a version 2 would leave it unread on every device not yet updated. Old lines
  read as before; a device writes only its own folder; a file a version can't read is still
  never rewritten.
- **Kept only from depth 20, the deeper winning in a merge.** Why: a search the grade would repeat
  is not worth keeping, and the merge rule follows the lists' (§5.102).
- **The cloud searches the likely moves at every rating it rates at.** Why: it can't know which
  rating is the user's; outside a list of 12, such moves are few.
- Data format: the storm line's optional `after` field (backward compatible, above).

## Revision of 2026-11-10 (the explorer's Study tab; PLAN.md §5.162)
- **§5.27 answered yes**: the course tree is a Study tab in the explorer panel, not lichessable's
  Miller columns.
- **Its rows are the study's moves at the position, the explorer's columns beside them**, with
  Lines and Chapters. Why: the question §24 answered ("standing here, what did the author cover")
  inside the panel already used, with the database's view of each move beside it.
- **Merged by position, not by path**, so a chapter reaching the position by another order counts.
  Ties keep the study's order, main line first.
- **Practical and Maia's columns stay on the games tabs.** Why: they rank candidates; this tab
  lists what the study covers.
- No data format changed (the tab's choice is a device setting).

## Revision of 2026-11-10 (the analyzer's games in the data repo; PLAN.md §5.163)
- **§5.66 answered (a)**: the analyzer's output goes into the data repo through a converter in
  this repo (`scripts/games-to-data.mjs`), and the site reads it beside the Gist.
- **A new file kind, `games/<YYYY-MM>.jsonl`** (format 1 gains a path kind, no version change):
  the games played that UTC month, one compact game a line (`"v": 1`), oldest first. Written by
  the converter only; never by a device, never merged (theirs). Why months: a month's file
  changes only while its games are played, so a device downloads one small file a month.
- **A line is the site's game record, not the analyzer's JSON**: SAN moves in one string, evals as
  centipawns or "#n", clocks in seconds, the user's side decided once by the converter. Why: every
  device would compute exactly this from the analyzer's JSON, and it is under half its size.
- **The converter merges, never removes**: a game written again replaces its line, the rest is
  kept, and a month holding a line it can't read is left alone. Why: the analyzer's file may keep
  fewer months than the repo, and the app's rule on unreadable files holds for the converter too.
- **Read with nothing to set up**, after every sync, as an analyzer record a page's export never
  replaces. The Gist stays a source (and the migration's).
- Data format: `games/<YYYY-MM>.jsonl` (above).

## Revision of 2026-11-12 (the days trained on the progress page; PLAN.md §5.168)
- **§5.167's first part is built, with three of its details changed**:
  - *An empty day in the calendar is under WCAG's 3:1, on purpose*; the three shades of a day
    trained keep it. Why: at 3:1 the empty days read as days trained, and a week missed, the
    thing the calendar is for, did not stand out (looked at in Forest and Paper).
  - *The squares take the card's width* (16px at most) rather than a fixed 12px. Why: 26 columns
    of 12px are wider than a 360px phone.
  - *The runs of days are counted since the first answer*, not over the calendar's 26 weeks.
    Why: a run past half a year would stop at 182. It costs nothing measurable (§5.168).
- **A day trained is a day with an answer or a new move taught.** Why: a day of new moves alone
  has no answer yet, and "Last 14 days" already counts it.
- No data format changed; nothing new is stored.

## Revision of 2026-11-12 (a study's card says how far it is learned; PLAN.md §5.169)
- **§5.167's second part is built, with one detail changed: the bar's words are shown under
  it**, not kept in a title. Why: the card's link covers the whole card, so the bar is never
  hovered, and a phone has no hover.
- **A move taught and not yet reviewed counts as started** (the bar's young share). Why: the
  card says "moves started", and such a move is in the day's queue.
- No data format changed; nothing new is stored.

## Revision of 2026-11-12 (what a day's new moves will cost; PLAN.md §5.170)
- **§5.167's third part is built as planned**: a line under "New moves a day", from a pure
  simulation in core added to the progress page's forecast.
- **"A day in two weeks" is the second week's mean**, not the fourteenth day's count. Why: one
  day's count jumps with the days the started moves happen to fall due on.
- **The retention and the learning step count as typed too.** Why: their cost is the same
  question, asked in the same dialog before Save.
- **Moves in chapters marked known are not "left to learn".** Why: they skip teaching and the
  daily limit, so the limit says nothing of when they are met.
- No data format changed; nothing new is stored.
- **A page never writes its place over an address already gone to** (`dispatch`'s in-place
  updates check that the address is still the page's). Why: found as a flaky title test; a link
  followed in the instant a chapter opened was lost.

## Revision of 2026-11-12 (a game card's priority; PLAN.md §5.171)
- **A game card's priority is a new event kind, `rank`** (`p`: `high`, `normal` or `low`, the
  latest per card deciding; none is Normal). A data format the owner's data is written in: one
  more kind beside `note` and `drop`, which older code skips. Why an event and not a field of the
  item: game items come from the Gist and the data repo's `games/` files, which the app never
  writes; events are what every device already syncs per card.
- **Priority orders due cards before their due time, and new cards before their drop**; due cards
  still all come before new ones. Why: the owner asked for due High cards first; ranking new cards
  the same way makes a High mistake's first review come sooner too, and the daily new-card limit
  takes High ones first.
- **A session keeps the order it was dealt.** Why: a card jumping places while the owner changes a
  priority mid-review would be confusing; the next session uses it.
- **A sequence made from a mistake starts at that mistake's priority.** Why: it takes the
  mistake's place in the deck.

## Revision of 2026-11-13 (the priority chosen when saving; PLAN.md §5.172)
- **Every Save into the game cards offers the priority, beside the button**, and keeps it there
  once saved, where it changes the card's own. Why: the owner asked to set it when saving; a
  select that stays after saving needs no second place to change it from. No data format changed:
  the `rank` event of §5.171, written with the `saved` one.

## Revision of 2026-11-14 (the Chessnut Move built before it arrives; CHESSNUT.md parts (a) and (b))
- **The Chessnut Move is being built now, before the board is bought.** Why: the owner, 2026-11-14:
  "Read CHESSNUT.md. Go ahead and build it." (on 2026-11-10 the owner had said to leave it until
  it was bought). The parts go in `CHESSNUT.md`'s order, (a) to (f), each pushed when the checks
  pass; the live checks wait for the board, in `TESTING.md` §14.
- **`openBoard` takes an options object** (`sleep`, `onFrame`, `onWrite`) in place of Appendix A's
  `sleep` argument. Why: the spike logs every frame raw and which write kind went through (§7's
  "does a 35-byte write work, and which kind?"), and three optional values read better named.
- No data format changed; nothing in the app uses the board yet.

## Revision of 2026-11-14 (the Chessnut Move in the app: CHESSNUT.md part (c))
- **The board's chip sits beside the sync status wherever that is**: in the head on a phone, in the
  footer on a desktop and on a phone held sideways (the plan had it in the head). Why: the
  installed app on a desktop shows no head at all, and a sideways phone's board pages none; the sync
  status already moved for the same reasons.
- **A new subscriber to the board's reports gets the latest at once** (`src/platform/chessnut.ts`).
  Why: the board reports once when its reports start, then only on a change; the app subscribes
  after the chooser, so it would not have known the position until a piece moved.
- **Reset the pieces with a board mirrored parks the mirror** until the screen's position changes
  or Set up again. Why: the link would otherwise put the game's position straight back (a wrong
  position held 2 s), so Reset the pieces at a game's end, as CHESSNUT.md §5.4 has it, would undo
  itself.
- **A review's `delayMs` covers its first position too.** Why: a review opened and stepped at once
  would otherwise send the robot to the first row and then on.
- **A move read on the board reaches `CardBoard`'s handler in its own form** (castling `e1h1`, as
  `normalizeMove` gives it), not the link's `e1g1`. Why: it then enters exactly as a move on the
  screen does, whatever `answerMove` does with either.
- No data format changed; the settings stay on the device (`repworks-board`); no screen mirrors a
  board yet.

## Revision of 2026-11-14 (practice on the Chessnut Move: CHESSNUT.md part (d))
- **A move the repertoire check takes back stays lit red while the screen names the study move**
  (until the next move, or Take back), not "briefly". Why: the board then says what the screen says,
  for as long as it says it, with no timer of its own.
- **A note under the game's panel when the board needs the user**: a position the set can't make,
  a drive that didn't arrive (with Set up again), "Castle with the king first". Not in the plan,
  which had them in the chip's status only. Why: on a phone a chip's title is never read, and the
  eyes are on the board and the panel.
- **"Castle with the king first" is said once a page load**, until the next move read from the board.
- No data format changed; nothing new is written or synced (answers from the board are ordinary
  `practice` events); the board's settings stay on the device.

## Revision of 2026-11-14 (the storm's untimed sessions on the Chessnut Move: CHESSNUT.md part (e))
- **A storm card's move is kept, graded and written in standard UCI** (castling as the king's two
  squares, `e1g1`), whichever spelling the board hands over. Why: the card's board on the screen gave
  castling as the king onto the rook (`e1h1`), so a castled answer was never found in its list (the
  lists are standard UCI): it was graded by a search, its rank lost, and written as `e1h1`, against
  `src/core/chess/uci.ts`'s rule that everything the site writes is standard UCI. The format is the
  one the events already had; nothing reads a storm event's move back, and old `e1h1` answers stay
  as written.
- **Show the move sets the board to the card's position** (the best lit green), while the screen
  keeps the move played on its own board as before. Why: the plan had the screen dropping the move;
  it doesn't, and the board shows the best move better from the position it is played in.
- **A held card's take-back by itself (`autoRetry`) has the storm's bar and Pause**, and Show the
  move or Analyse cancel it. Why: without a way to stop it, a user who wanted the move shown had only
  the put-back time to press it.
- **Show and grade's named move brings the next card by itself too** (`autoNext`), as the plan's
  part (e) says; the dialog's words now say so.
- **The link forgets the report it acted on once the board shows the position wanted.** Why: a
  held card's wrong move, taken back by the robot and then played again by hand, gave the same
  report as before and was never read (found by the part's browser test). Appendix A's reducer is
  changed in this one place; its other guards are as they were.
- **The timed storm's cards go through the same setup** (`deal` is shared; `setup` stops its clock
  as any phase but `solving` does); part (f) tests it.
- No data format changed; nothing new is written or synced (answers from the board are ordinary
  `storm` events); the board's settings stay on the device.

## Revision of 2026-11-14 (the timed storm and the review on the Chessnut Move: CHESSNUT.md part (f))
- **The plan's build is complete** (parts (a) to (f)); `CHESSNUT.md` §7's live checks and
  `TESTING.md` §14 wait for the board.
- **A puzzle's reply is set up as a card is**: with the board linked, the card waits in `setup`
  until the board shows the reply, then asks for the next move. Why: otherwise a timed storm's
  clock ran while the robot drove the reply, against the plan's "setup never costs time", and the
  screen asked for a move the board couldn't take yet.
- **No lights while the review's row waits out its second**. Why: the board still shows the row
  before, so the next row's marks would light squares of the wrong position.
- **A retry's verdict is said** after a move made on the board (with `speak`), as a card's is.
  Why: the retry is played on the board too, and nothing else tells a user looking at the board.
- No data format changed; nothing new is written or synced; the board's settings stay on the
  device.

## Revision of 2026-11-14 (an endgame's defence varied over tries, and Maia alone: PLAN.md §5.174)
- **The endgames' opponent varies over tries**: of Maia's likely moves (15% or more) that pass
  Stockfish's check, the one met least at the position comes first; after a missed try the same
  defence is played again. Why: the owner's request ("more likely that they'll choose a new path
  when retrying… still a move with decent maia likelihood"), the owner's choice of B, D and the
  device's memory among the alternatives offered; §5.147's pick was deterministic, so a retry met
  the same defence every time.
- **The memory stays on the device** (localStorage), not in the data repo. Why: the owner's choice;
  no data format of the owner's changes.
- **"Maia alone" as an option, not a higher rating**: Maia 3 goes no higher than 2600, which the
  endgames use already; the switch plays Maia's reply without Stockfish's search, with board-only
  checks (no stalemate, no repetition for a draw's attacker, nothing hanging). Why: the owner's
  request to cut the wait and trust Maia, as an option; off by default, so §5.147's checked
  defence stays the default.

## Revision of 2026-11-14 (endgames from the user's courses, lead-in lines, plan cards: PLAN.md §5.175)
- **A course's chapters are drills the repworks way, not an answer key.** A chapter of a reference
  study with a `[FEN]` start is a candidate; Stockfish gives it a goal by the repertoire endgames'
  bands (§5.149), and it is played against Maia's defence with every move judged, any move that keeps
  the goal allowed. Why: the owner's request; the course's one line is a lesson, not the only right
  play. Where the side to move is the worse one, the course's first move is played for it and the
  user has the other side (the main line of 50 of Silman's 326 chapters starts with the weaker
  side's move).
- **Nothing new in the data repo.** The candidates are read live from the study's chapters, the scores
  are kept on the device (the storm store's `meta`, D5's cache tier), the tries are the §5.145
  `practice` events with the preset `endgame`. Why: no data format of the owner's changed; the
  course stays in the owner's private data repo (D14), never in this one.
- **A win against a bare king is a pawn queened or mate, not "converted"** (found by the first e2e
  game ending on its first move). `convert`'s bare king is reached at once there.
- **A comment's group may open with a few lead-in words** (`Or`, `Not`, `The quicker`…, a closed
  list), and is then a clickable line, placed by its number as before. Why: the course writes its
  variations as such prose (about 500 more groups); the chapter and Read views already preview lines,
  so the informational variations live there. The training quiz still reads number-first groups
  only. This loosens §5.12's "starts with a move number", which was q_extension's rule.
- **Plan cards show their comments with clickable lines**, each placed at its own node's positions
  (§5.61 said "their lines not clickable here").
- The plan's section number is §5.175 (the request named §5.165, which was taken).


## Revision of 2026-11-14 (an endgame's judges: one line, 3 s, ahead of background searches: PLAN.md §5.177)
- **In endgame drilling, a move's judge, the ponder and the hint search one line for at most 3 s,
  ahead of the background searches, instead of three lines for up to 8 s.** The slip rule reads
  only the best move's score and the played move's. Why: the owner's report, 2026-11-14: "Checking
  your moves…" took long after a quick Maia-alone drill; measured 24 s of judges over a ten-move king
  and pawn win with three lines, 7.5 s with one. The recheck of a likely slip searches the best move
  and the one played. Other practice, the storm and the review are unchanged.

## Revision of 2026-11-14 (a move that ends the game, in Maia alone and Lc0's veto: PLAN.md §5.176)
- **A move that ends the game counts by its result**: in Lc0's veto a mate is 1 and a draw 0.5, no
  network run; in Maia alone a mate, or a defence's draw, is played like any sound move, and an
  attacker's draw only when Lc0 has rated the candidates and every other one is vetoed. This changes
  §5.174's "the game not ended by the move", which passed over every such move. Why: the owner's
  report, Réti after 8.Qxc7+: Kxc7 (king against king) was left out of the veto and passed over, so
  Lc0 compared only Kb5 and Ka6 (both lost), vetoed neither, and Maia's 7% Kb5 lost the game.

## Revision of 2026-11-14 (Lc0 vetoes a Maia-alone move, PLAN.md §5.176)
- **With "Maia alone", Lc0 vetoes a move it rates clearly worse, when its files are on the device.**
  One network run on the position after each candidate; more than 0.10 below the best candidate's
  expected score (W + D/2) is vetoed; with every candidate vetoed, Lc0's own likeliest move; with no
  Lc0, §5.174 unchanged. Maia still plays. Why: the owner's report, 2026-11-14: in a drawn king and
  pawn ending Maia alone played 1…Kb6 (51%), which loses, and the drill's attacker gave the draw
  drill away; Lc0 saw only drawing moves. Measured: Lc0's value doesn't tell Maia's 0.30 slips from
  the best, but separates a losing move (0.11 against 0.49); Lc0 as the opponent was more often
  0.30 off than Maia (8.9% against 2.2%) and less testing (§5.147), so it vetoes, it doesn't play.
- **Nothing is downloaded for it, and Lc0 doesn't judge the user's moves** (Lc0 stays out of grading,
  §5.143). The end of a try still waits for Stockfish's judges (§5.145, as before).

## Revision of 2026-11-14 (the side of a course's drill follows the author's first move: PLAN.md §5.175)
- **A course chapter is practised from the side the author teaches, found from the first move, not
  from Stockfish's score for the side to move.** The first move is the opponent's, played for it
  before the drill, when the author marks it `?`/`??`, when it loses 150 cp or more by Stockfish, or
  when the side to move is the worse one; the user has the other side, and the chapter is left out
  (with the reason) when the position after it has no goal. This changes the first build's rule ("where
  the side to move is the worse one…"), which missed a drawn position whose first move is the author's
  blunder: it was drilled as the side that blunders. Why: the owner's report, with the Silman chapter
  where White's 1.g4?? is to be punished as Black.
- **Stored course scores are versioned (`v: 2`), and the old are scored again**, one more Stockfish
  search a chapter. Why: the rule changed which side many drills have; no data format of the owner's
  changed (the scores are the device's cache, D5).

## Revision of 2026-11-14 (course endgames' scores and removals sync: PLAN.md §5.175)
- **The course endgames' scores and removed drills are synced, as progress events** (`cscore`,
  `cdrill`, cards `e|<chapter start's key>`), the latest of each card deciding. The first build
  kept them on the device (D5's cache tier) because they are derived; the owner asked for them to
  sync, since scoring ~330 chapters on each device is minutes of Stockfish a time (longer on a
  phone), and a removal made on one device was undone on the next. Why the log and not a file: D4's
  rule for state that more than one device changes, an append-only per-device log, needs no merge and
  no new layout, and the practice tries it spaces from are already in it. The data repo's layout is
  unchanged (`repworks.json` format 1); two new event kinds, which readers that don't know them skip
  and compaction keeps (D4).
- **The tries and the spacing needed nothing**: they were already synced (`practice` events); what
  stopped them following the owner was that a second device had no drills, since it had no scores.
- **Carried over once**: what a device kept before is written to the log for chapters the log has
  no score for, then cleared.

## Revision of 2026-11-14 (later: the side of a course's drill is the side that ends the line: PLAN.md §5.175)
- **A course chapter is practised from the side that makes the main line's last move**, not from
  Stockfish's score. This replaces the earlier revision's rules (a 150 cp swing, the side to move being
  worse), which still gave 49 drawn chapters the wrong side on the owner's real course: the owner's
  report, with the reasoning that a lesson does not end on the opponent's move. The author's mark on
  the first move overrides: `?`/`??` the opponent's (as before), `!`/`!!` the teacher's (a line may end on
  the other side's forced reply). Why: checked against the 322 chapters of the real course (Stockfish
  depth 14 and the text of the chapters read): every chapter read where the two disagreed was taught
  from the side that ends the line, apart from lines ending on a forced reply, which the `!` covers.
  A chapter whose line ends on the side Stockfish rates lost by the bands is left out, not drilled for the
  other side (the earlier rule: the user never gets the side the author is against).
- **Stored course scores are versioned `v: 3`, the old (`v: 1`, `v: 2`) scored again.** Why: the rule
  changed which side drills have. Cheaper than before: only a flipped chapter needs a second search.

## Revision of 2026-11-15 (endgames spaced by FSRS, a solve graded: PLAN.md §5.178)
- **An endgame's spacing is FSRS's** (the repertoire's scheduler, 90% recall, a year at most), from its
  tries: a miss Again, a solve Hard, Good or Easy. Replaces §5.145's ladder (1, 3, 7, 14, 30, 60 days by
  solves in a row). Why: the owner asked for grades of a solve; and the ladder climbed on tries made
  before an endgame was due (six in a sitting gave 60 days) and lost a whole run to one miss. A missed
  endgame stays due at once.
- **A solve's grade comes from the thinking time** (Easy at 5 s a move or less and no move over 20 s,
  Hard over 15 s, Good between; a move counts a minute at most), and the user can change it at the
  try's end. Stored on the `practice` event (`g`, `ms`), and a changed grade as a new event kind
  `grade` on the same card; readers that don't know them skip them (D4). Tries from before count Good.

## Revision of 2026-11-15 (how work reaches main: CLAUDE.md, "How we work")
- **A push to `main` needs `npm run check`, `npm test` and the e2e specs the change touches; the
  full e2e run is CI's, and the session waits for CI on its commit and fixes a red run before
  anything else.** Was: all three, the full `npm run e2e` included, pass locally before any push.
  Why (the owner's question of 2026-11-15, answered from CI's records): the local rule didn't keep
  `main` green (16 of its last 100 CI runs failed), and its worst case was one a local run can't
  catch, a layout test failing only in the CI runners' font, nine pushes in a row with nothing
  deployed for 22 hours because no session looked at CI. The deploy already needs CI green. And the
  full local run is most of a small session: §5.179's was built and tested in 3.5 minutes, then
  waited 9.5 for a run that found nothing and that CI repeats in five. Given up: `main` can be red
  for the minutes a fix takes, and a session starting then builds on it.

## Revision of 2026-11-15 (endgames, focus on mistakes: PLAN.md §5.180)
- **"Focus on mistakes" on the Endgames page**: a switch that holds the page and its Next to the
  endgames missed in one of their last five tries, due or not, those missed last time first, then
  the one tried longest ago. Why: the owner's request of 2026-11-15 ("only reviews positions that
  the user has gotten wrong"). The five-try window is Claude's call: it is what each row's ✓ and ✗
  show, and five solves running clear an endgame, where "ever missed" would only grow. Kept on the
  device; the tries count and are spaced as always; what is due on the home is unchanged. No data
  format changed.

## Revision of 2026-11-15 (opening names: PLAN.md §5.181)
- **Lichess's `chess-openings` list is bundled with the site** (CC0; 3,865 named lines; 335 KB,
  49 KB gzipped, a chunk of the shell read when a name is first asked for): the opening's name
  under the analysis board, in the head of a game that came without one, and found by its name in
  search, where a hit leads to the chapters that reach its position. Why: the owner's word of
  2026-11-15 on §5.167's waiting idea, after the licence and the size it had left unread were
  checked. Given up: a data file in every install that isn't code or an engine. A position is
  named by D10's key, a line by its last named position (Lichess's rule). No data format of the
  owner's changed.

## Revision of 2026-11-15 (the engine bar on a narrow panel: PLAN.md §5.182)
- **On an engine bar of 470px or less the status and + (Go deeper) have a row of their own under
  the switches.** Was: one row, where the status was cut ("Depth 2…") and, once + came, squeezed
  to nothing with ⚙ pushed past the bar's edge. Why: CI failed on it (past the screen's edge in the
  runners' font), and the fault was the app's on a phone and in the desktop's side column alike.
  Given up: 32px of a phone's height while the engine is on.

## Revision of 2026-11-15 (FSRS fitted to the log, as a report: PLAN.md §5.183)
- **A script answers whether fitted FSRS weights would predict the owner's answers better than
  the defaults; the app is unchanged.** `scripts/fsrs-fit.ts` fits FSRS-6's long-term weights and
  decay with the FSRS project's optimizer (`@open-spaced-repetition/binding`, a dev dependency)
  and judges both sets with the app's own scheduler, on cards the fit has not seen and on later
  answers. Why: the owner's word of 2026-11-15, to look before §5.167's waiting idea is decided.
  Run on the real log that day: no gain beyond chance yet, so the defaults stay. Switching fitted
  weights on (a data format, every interval changed) still waits for the owner's word.

## Revision of 2026-11-15 (Maia and Lc0 on the graphics processor: PLAN.md §5.184)
- **Maia and Lc0 may run on WebGPU: a switch per device, off unless chosen.** On, each engine's
  worker loads its model on both backends when it starts, runs real positions on both, and keeps
  the graphics processor only when its outputs are the processor's (within 0.05) and it is
  faster; otherwise the processor, with the reason shown under the switch. Why: the owner's word
  of 2026-11-15; and since no real graphics processor can be reached from a cloud container, the
  choice is measured on each device instead of assumed. Given up: a second runtime of 16.8 MB on
  a device that switches it on (the plain one stays as the fallback), and a second or two at an
  engine's first start each session. D13's "runs in the browser" stands; no data format changed.

## Revision of 2026-11-15 (the endgames' defence: PLAN.md §5.185)
- **A course drill's opponent plays the course's own replies** (the main line's, or a variation's
  once the user follows it) until a try against them is solved; then Maia's, varied. Was: Maia's
  from the first try, the course's line only its text (§5.175). Why: the owner's idea, after Maia
  played 2…f6 where the author's 2…Kb6 proves the lesson's point. Kept on the device with the
  reply memory: a new device starts on the author's line again. No data format of the owner's changed.
- **"Queen a pawn" (and a bare king, a converting lead) counts only what the defence can't take back
  at once.** Why: the owner's report, 4.a8=Q+ Kxa8 still needing 5.Kc6.
- **Maia alone's board checks count exchanges, its pushes need 2% of Maia, and Lc0's veto measures
  against the best move that gives nothing away.** Why: the owner's reports of 2…f6 and 7.b5+ played
  on every try.

## Revision of 2026-11-15 (Stockfish 19's full net: PLAN.md §5.186)
- **Stockfish 19 with its full net is a third version to choose, taken from the npm package at
  build time.** Why: the owner's word of 2026-11-15 (stronger judging at the same depth); and
  not vendored because git refuses a file over 100 MB and the two builds are 99 MB each. Given
  up: a devDependency (`stockfish@19.0.1`, pinned) where the engines were all vendored files, and
  a built site of 352 MB instead of 110. D13's "downloaded when first used" stands: only a device
  that chooses it downloads it.

## Revision of 2026-11-15 (the tablebase judges an endgame's moves: PLAN.md §5.187)
- **An endgame's move with seven pieces or fewer is judged by Lichess's tablebase where it
  answers; Stockfish's line (+2, −2, or the endgame's own) only where it doesn't.** Why: the
  owner's word of 2026-11-15; the tablebase is exact where the line was a threshold. Given up:
  one more request to Lichess a move (the position alone, no token), and a judge that differs
  online and offline at the margin (offline it is Stockfish's, as before). No data format
  changed: a try's event is the same, its `cp` Stockfish's when it has one.

## Revision of 2026-11-15 (the official 23M Maia 3: PLAN.md §5.188; D11)
- **D11: a second Maia model, the official 23M with the positions before, to choose per device;
  the first stays the default.** Exported here from the official checkpoint
  (`scripts/maia3-export.py`), weights at half precision. Why: the owner's word of 2026-11-15.
- **Its licence is AGPL-3.0** (CSSLab/maia3's), where the first model's source was GPL-3.0. The
  file is vendored under the AGPL beside this repository's GPL-3.0-or-later code (GPLv3 §13
  allows it). Given up: anyone serving a changed copy of the site with that model must offer
  their source to its users, which this public repository does already. If that is not wanted,
  the model is one file and one choice to take out.
- **Found**: the first model is as large (22.7 million parameters); the look of 2026-11-15 was
  wrong to call the 23M larger. The 79M model is not built (316 MB).

## Revision of 2026-11-15 (the tablebase on the analysis board: PLAN.md §5.189)
- **The analysis board shows Lichess's tablebase wherever its position has seven pieces or fewer,
  with the engine on or off; the study page doesn't.** Why: the owner's word of 2026-11-15 (it
  was only the endgame judge's). Given up: one more request to Lichess (the position alone, no
  token) per such position viewed on the analysis board, kept for the session. No data format
  changed.

## Revision of 2026-11-15 (Maia reads the line wherever it is known; the gain measured: PLAN.md §5.190; D11)
- **Everything that asks Maia sends the positions that led to the one asked (up to seven), where
  the app knows them**: the explorer's columns and scores along the chapter's path, the Practical
  search's tree, practice games (and the line they were started from), the endgames' defence, the
  tactic scan, the continuation, the priority score, the storm's ratings and Continue. The first
  model ignores them, so a device on it is unchanged. Why: the owner's task of 2026-11-15, after
  §5.188 found that the 23M's whole gain is its history. Given up: the 23M's answers are kept
  per line, so one position reached by two orders is asked twice (keys per position 1.13 at
  seven positions, measured), and a Practical value is still kept by position.
- **Measured, not believed** (`scripts/maia-eval.ts`, 7,876 Lichess middlegame positions): with
  the line the 23M beats the first model by 0.055 NLL (95% −0.065..−0.046), better in every band,
  also at a fixed rating and in blitz; without it, it is the first model's equal. **The default
  stays the first model**; the recommendation (the 23M) and what changing it gives up are the
  owner's question in §5.190. `MAIA_TOP`/`MAIA_MIN` and the storm's thresholds were not retuned:
  measured, the 23M with the line is on the first model's scale.
- No data format changed (`lead` on a continued card is never stored; a storm rating still
  doesn't name its model, a field the owner is asked about).

## Revision of 2026-11-16 (the 23M is the default, ratings record their model: PLAN.md §5.191; D11)
- **D11: the default Maia model is the official 23M** (the first model stays one choice away),
  on the owner's word, after §5.190 measured it 0.055 NLL better wherever the line is known.
  Given up: a device with Maia on and no model chosen is asked for a 45.8 MB download once; the
  AGPL-3.0 model is now the one most devices run (D11's note on the licence stands).
- **A storm rating records its model**: an optional `"m":"23m"` on a rating in the shared storm
  files, none meaning the first model. Why: after a model change, ratings made by the other
  stayed mixed in silently. Old files and old versions are unaffected. A device on the 23M makes
  the first model's ratings again in the background; merged files keep the better model's.


## Revision of 2026-11-16 (the Chessnut Move in repertoire training and Learn: PLAN.md §5.192)
- **The training screen's board is followed by the Chessnut Move**: the day's queue, Learn, a line
  picked, and every other session that runs there (show and grade, difficult lines, the mistakes'
  drills, the pins, the Interactive view). Why: the owner, 2026-11-16: "Let's integrate Chessnut
  Move into repertoire Train and Learn. Update the plan and implement it as you think is best."
  `CHESSNUT.md` §10 had left it out as not asked; its §5.5 now has it.
- **A session's timed steps wait for the board**: a move played for the user comes only once the
  board shows the position before it. Why: the robot takes seconds over a move and the trainer's
  pace is 600 ms; unwaited, the robot is sent straight to the last position with every piece
  moving at once, and a move is asked for on a board that can't yet be read. The wait is in the app
  (`src/app/train.ts`), the trainer unchanged. Given up: a session on the board is as slow as the
  robot; nothing on the screen says so but the chip's dot.
- **A training session never waits on a board that needs the user** (`boardLink.shows`): a drive
  that didn't arrive (20 s), pieces the set doesn't have, Reset the pieces, a dropped link, and
  the session goes on on the screen. Why: unlike the storm's setup it has no "Play on the screen"
  to press, and a session must never hang on a flat piece.
- **The user's own right move is lit green, a wrong one red** (put back by the robot), **and with
  `speak` on the session says the moves played for the user and what the feedback line asks**. Why:
  a user looking at the board has no other word that a move was taken. The setting reads "Say
  verdicts and the moves played for you" (was "the opponent's moves").
- **The board's chip lets go of the focus once connected.** Why: Space and Enter on the focused
  chip opened its dialog where a session meant a hint or the next card (the storm and practice
  too).
- No data format changed; nothing new is written or synced; no new setting. A review's `ms`
  includes the robot's last move where the board is slower than the hand; nothing schedules by it.

## Revision of 2026-11-16 (a course drill's own goal: PLAN.md §5.193)
- **A course drill's end can be chosen by the user, synced as a `cgoal` progress event** (card
  `e|<chapter start's key>`, `g` `{hold}`, `{until}` or `{}` for the course's own; the latest
  decides). Why: the owner, 2026-11-16: "Allow the user to change the condition/goal of the
  position. For example lower the amount of moves needed to hold a draw." The log, as for the
  course's scores and removals (D4): more than one device changes it, and the drill should read the
  same everywhere. Additive: older builds skip the kind, compaction keeps it.
- **Win or draw stays Stockfish's verdict**; only the hold (1–50 moves) or a win's end (mate, a pawn
  queened, the defender's material, a converting lead, as the position allows) changes. Why: a win
  asked of a drawn position would fail on every move.
- **Changing the goal restarts the drill as Restart does** (a try begun counts as missed). Why: a
  try's goal can't change under it, and a goal changed after a slip must not wipe the miss.

## Revision of 2026-11-16 (one colour in the storm and the endgames: PLAN.md §5.195)
- **The storm and the endgames can deal one colour alone** (Both colours, White, Black; both by
  default), kept per device and not synced. Why: the owner, 2026-11-16, for the Chessnut Move ("to
  avoid rotating every other position") and for normal use. Per device because the board is: a
  phone without it keeps both while the PC with it plays one.
- **The endgames' colour also decides what's due on the home**, as "Course only" does. Why: the
  home's count leads to the page; one counting endgames the page hides would point at nothing.

## Revision of 2026-11-18 (offline mode: PLAN.md §5.203; D4)
- **Offline mode, a per-device switch under which nothing is sent and sync waits.** Why: the
  owner, 2026-11-18: "no network requests are sent and sync is paused. Any progress made should be
  synced later". D4's local copy already works offline and keeps changes for a later push; the
  switch only makes the device behave so on purpose, with the network up. Per device and not
  synced (localStorage): the reason for it is the device's (a flight, a metered connection).
- **Enforced at the fetch calls' three doors** (the page's fetch, the explorer's worker, the
  service worker), not feature by feature. Why: the app has many callers of the network; a guard
  each would miss the next one added. A refusal is a TypeError, as with no network, so each
  caller's existing offline path runs.
- **Turning it off syncs at once** (pull and push), not on the usual 30 s push delay. Why: the
  user turning it off has just said they are online and wants the work sent.
- No data format changed; nothing new is synced.

## Revision of 2026-11-19 (no nonsense blunders from Medium and Hard: PLAN.md §5.205)
- **Medium and Hard check Maia's unlikely picks with Stockfish** and draw again one that gives up
  more than 10 win% against the better of the best move now and the position before the user's
  move. Why: the owner, 2026-11-19: practice is for openings, and a win handed over by a random
  blunder teaches nothing; missing a chance the user gave hands the user nothing, so it stays.
- **A natural move (at least half as likely as Maia's likeliest) is played unchecked, a blunder
  included.** Why: the owner's second note: a blunder most players at the rating would make is an
  earned win (a trap that worked); only nonsense blunders go.
- **Endgames alike, Easy unchecked, the explorer's moves unchecked.** Why: the owner saw no need to
  be stricter in endgames; Easy's loose moves are what make it easy; a mistake 5% of rated players
  make in the opening is one to learn to punish.
- No data format changed; the Opponent settings on a device gain a field, read as on when absent.

## Revision of 2026-11-19, later (the check goes wrong on Maia's odds: PLAN.md §5.205)
- **Every Maia move of Medium and Hard is checked**, its likely moves scored together, replacing
  the check of unlikely picks alone. **Whether the opponent goes wrong is drawn on Maia's own odds**
  of its natural blunders against its sound moves; which move, at the level's precision. Why: the
  owner, 2026-11-19, on the measured table: Medium went wrong too often where most players do (95%
  against people's 73%), because the precision squares Maia's odds; and "I don't mind waiting 5-10
  seconds on a move", so a search every move is affordable.

## Revision of 2026-11-19, last (the database past a line's end: PLAN.md §5.206)
- **A thin database is weighed with Maia and checked.** Where the opponent's filter has fewer than
  300 games, Maia's policy counts as 20 games beside them, and Medium and Hard check the result as
  they check Maia's moves. Why: the owner, 2026-11-19 ("Start by implementing nr 2"): past a line's
  end the sample thins, and its moves were played unchecked. 20 is where the mix predicts players
  best (between 15 and 50 by two measurements, the curve flat there). Measured, thin samples
  blunder no more than well-sampled ones, so the gain is small (Hard's thin-position blunders 2.6%
  → 1.3%).
- **A move the games themselves show often is natural whatever Maia says**: 5 games or more and at
  least half as many as the games' likeliest. Why: the owner, 2026-11-19: "if the majority of 12
  players chose the move, it should probably be a possibility"; measured, such moves were chosen by
  several different players (three or more in 83–88% of them, never one alone), and later players
  kept choosing them, about three times as often as Maia expected.
- **A well-sampled database stays unchecked** (300 games or more), as decided earlier today: a
  reply at the 5% floor then has 15 games behind it.
- **Hard draws the database's replies as a prepared opponent** (β 0.1, scores drawn toward the
  position's by 50 games). Why: the owner agreed to it, with Hard's target kept at 2150–2200;
  measured, its replies score about a point better and its blunders there fall from 2.5% to 1.5%,
  with its choices as varied.
- **Medium's database from 1800** (and practice from a position's default). Why: weighted by
  games, the 1600s outvoted the 2200s: the moves' games averaged 1923 against Maia's 2000; from
  1800, 2001.
- No data format changed; the Opponent settings on a device gain a field, read as off when absent.

## Revision of 2026-11-20 (a checklist drill's replies varied, and Exact retry: PLAN.md §5.207)
- **A checklist drill's opponent varies its replies over repeated games.** A reply handled in a
  game won or drawn within the last 24 hours, among the opponent's first 10 moves after the line's
  end, has its odds halved for each time it was handled more than the position's least-handled
  likely reply (to 0.15 at the least). Why: the owner, 2026-11-20: repeating a line kept meeting
  the main continuation; less likely "only after it was dealt with successfully", and back at its
  usual odds once the other replies have been met.
- **Handled is judged on the whole game, not a few moves after the reply.** Why: the owner: a
  setup's difference (Nf3 or Ne2 against a Bg4 pin) may show only much later. A game lost credits
  nothing, which costs only a slower rotation.
- **No boost after a miss; Exact retry instead**: the opponent replays the game just played until
  the user plays a new move. Why: the owner's choice, 2026-11-20.
- **Read from the synced history**; the history entry gains an optional `forced` (the plies a retry
  replayed), which older readers ignore. Nothing else of the owner's data changed.

## Revision of 2026-11-20 (a checklist line's failed lines: PLAN.md §5.208)
- **A checklist drill lost is kept with its line as a failed line**, to be won by Exact retry at
  the level it was lost at; won, it is cleared; each try counts on the level's x/5. Why: the
  owner, 2026-11-20: "a checklist within the checklist".
- **Kept by itself only when one move lost it before the endgame** (the score at −2 or worse from
  that move to the end, more than six pieces on the board); otherwise offered in the review to keep
  by hand. Why: the owner excluded "a sudden endgame blunder", and asked for the choice on the rest.
- **Played only from its Retry button**; normal drilling is unchanged. Why: the owner's choice.
- **A new synced event kind, `failed`, on the line's card** (older readers skip it), not read from
  the history: the history keeps only the newest 150 games, and a failed line lasts until won.


## Revision of 2026-11-20 (a game card's judge within six seconds: PLAN.md §5.209)
- **A game card's move is judged within about 6 s of being played.** The card's three lines, if
  still searching, are taken at their depth 3.5 s after the move; a move outside them is searched
  in what is left (1.5 s at least). Was (§5.55, §5.151): both searches to depth 18 (16 on a phone)
  or 8 s each, one after the other, up to 16 s. Depth 18 stays the goal for every search that
  finishes inside the budget; lines cut short are searched on after the verdict, for the next try.
- Why: the owner, 2026-11-20: "'Stockfish is judging…' is still taking way too long. It often goes
  10-12+ seconds … Maybe 5-8 seconds is acceptable but not more than that." Measured: on Stockfish
  19's full net the two searches take 4 s at the median and over 8 s in one card in ten.


## Revision of 2026-11-21 (a bigger idea deck for one repertoire: PLAN.md §5.128)
- **The Jobava (1. Nc3) deck may have about 30 cards and 12 rules, its cards taken from 0.5% reach
  and up.** The cap of 15 cards and 8 rules (2026-10-24) stays the default; `check` takes
  `--max-cards` and `--rare` for a repertoire where the owner raised it. Why: the owner wants to
  play this repertoire from its idea cards alone ("My dream would be to only have to learn the idea
  cards and feel safe to play it … I think I'll need a bigger deck size"), and its reach spreads
  thin: only 35 of its 300 White positions reach 2%, most of them before the lines part.


## Revision of 2026-11-23 (Equal Elo through transpositions: PLAN.md §5.126)
- **A move's opponents' rating comes from its own position when the position after it was reached
  mostly by other orders** (over 1.1× the move's games): the rating of the move that led here, plus
  a slope times the move's players' distance from the position's average of movers. Only when the
  row's position itself came by that move; otherwise the replies after the move serve up to 1.25×,
  and over that the row has no score at equal ratings and says why. Was: always the replies after
  the move. Why: the owner, comparing 4.e3 and 4.e4 at 1. Nc3 d5 2. d4 c5 3. Bf4 Nc6, was misled:
  4.e3's position after is mostly the London's (136,261 games against its 48,682), whose Black
  players are about 100 points stronger, so 4.e3 showed 68% at equal ratings from 55% in its games.
  Now 56%, and 4.e4 58%.
- **The slope is fitted to the moves here whose opponents are known, with a prior by the filter's
  bands** (0 for one band, 0.7 for two, 0.8 for more). Why: measured, opponents follow their players
  by 0.82 over 1600–2200, 0.68 over 2000–2200 and 0.05 in one band (the explorer files a game by the
  players' midpoint). The led move's rating alone missed the true opponents by 25 points on average
  over the wide filter; the fit misses by about 2 in each filter. Each bar's details say which
  ratings were used.


## Revision of 2026-11-23 (Lichess's curve, and which differences are real: PLAN.md §5.126)
- **A rating gap's predicted score is Lichess's measured curve, not Elo's formula**: Elo's slope
  times 0.49 to 0.85 by the rating band of the two sides' midpoint (`LICHESS_SLOPES`), on the
  Lichess tab and for a Lichess game's "± Elo". Was: Elo's formula everywhere. Why: the owner asked
  whether Equal Elo makes sense; measured on 1.2 million games of Lichess's October 2026 dump, the
  explorer's own games, results follow a gap at 0.62 of Elo's slope overall, so the view took out
  1.2 to 2 times the gap's real effect. The Masters tab and Chess.com games keep Elo's (not
  measured).
- **Every score bar shows its 95% range, and green marks the best score and those within chance of
  it**, in Score, Equal Elo and Prepared; Prepared's green covers the tied rows, where it marked the
  single highest. Rows with a margin over ±10 aren't ranked. Why: the owner, "build both", after
  reading that most 1–3 point differences the bars show are within their noise (±3 at 1,000 games).


## Revision of 2026-11-25 (the storm's review not followed by the Chessnut Move: CHESSNUT.md §5.2)
- **The storm's review is not followed by the board**: stepping through its rows and showing their
  best moves leaves the board as it is, its lights off; Try again still sets the row up and reads
  the move. Was: the row stopped on driven a second after the last step, its moves lit. Why: the
  owner, 2026-11-25, after the board came: "After a storm, if I want to analyze a position […] the
  board shouldn't try to follow when I change between the different attempts." The analysis board
  was already not followed (CHESSNUT.md §5.5), as the owner asked for too. No setting, no data
  format changed.

## Revision of 2026-11-27 (review lists on the study page: PLAN.md §5.216)
- **A new file kind, `review/<sid>/<name>.json`** (format 1 gains a path kind, no version change): a
  reviewing session's list for a study, written only by the session (`scripts/chapter-diff.ts
  --review`), never by a device, never merged; read strictly, and one the app can't read is not
  shown. Why: the owner, 2026-11-27, wants to go through a session's changes and questions inside
  the app, not in the chat.
- **A new event kind, `answer`** (card `v|<sid>|<list>|<item>`, `a` ok, no or open, an optional
  `note`): the owner's answer to an item, in his device's log; the latest per item decides. Why
  events and not the list's file: no file then has two writers. It touches no card's schedule.
- **Named by the owner**: the panel is "Review", folded when the page opens, and every item is
  tied to a move.

## Revision of 2026-11-27 (clickable lines written from the board, branches inside a line: PLAN.md §5.217)
- **A group in parentheses inside a clickable line is read on its own, and is the line's branch**
  when its number and side are those of a position the line has reached by where it is written
  (the owner's choice: nested, as a book writes them; the other way was each branch written out
  from the commented move). This leaves q_extension's rule that only innermost groups are lines
  (§5.12, the revision of 2026-10-06): a line with a branch or a remark in it was plain text.
  Nothing syncs back to Qchess (D3), so its reader no longer has to read what is written here.
  Placing is still by number and side alone, and a line that was clickable still is.
- **A move on the board while a comment's line is shown is written into the comment's text** (at
  the line's end, or as a nested branch), in a chapter that can be edited. Comment text stays raw
  and is parsed at render time, as decided at the start; the writer edits that text and reads
  every result back before saving. This changes "a line preview changes nothing but the
  board" (2026-10-06) for an editable chapter's own view only.
- **Given up, with the owner's OK:** a press on the board no longer ends a line's preview in a
  chapter that can be edited; Escape, Back and the notation's moves do.
- **"Branches to clickable lines" (§5.109) writes branches nested** inside the line of the move
  they follow, not one line per end (the owner's OK). Lines written before stay as they are.
- **Named, the owner agreeing:** the menu item is "Start a clickable line".

## Revision of 2026-11-28 (review lists answered by position: PLAN.md §5.218)
- **The Review panel shows, counts and answers positions**: the items of one chapter at the same
  move are one entry with one row of buttons, where the revision of 2026-11-27 had an item an
  entry. Why: the owner, 2026-11-28, on the first batch: "119 items is simply too much"; a reply
  moved into a comment was two items for one decision. **No file or event changed**: an answer
  is still one `answer` event per item under its own card, so the lists in the data repo and
  `review-answers.ts` read as before.
- **A position whose items are in several lists is shown once, under the newest list** that has
  one of its items.
- **"OK all open" on a list**, after a confirmation, writes OK for every item still waiting under
  it; items answered, noted or edited stay.
- `chapter-diff.ts --review` writes a position's items next to each other in the file.

## Revision of 2026-11-28 (the repertoire audit as a skill and tools: PLAN.md §5.219)
- **The owner's own 1.Nc3 repertoire may be quoted in this public repo.** His words to the
  reviewing session, 2026-11-27: "I don't mind my repertoire being public on repworks. It's not
  connected to any course either." This narrows "the owner's real studies stay in the private data
  repo" (Constraints; PLAN.md §4, §5.128): lines of that repertoire may appear here (the skill, the
  difficulty measure's calibration test, PLAN.md). Unchanged: no Chessable course content here, ever
  (D14), and his other studies and course exports stay private. The repertoire's files, and each
  batch's ops, notes and evidence, are still kept in the data repo: not because they are secret, but
  so that its state is in one place and this repo holds code only.
- **A reviewing session's notes on a study live in the data repo, `notes/<sid>/`**: its rules, its
  ledger, the state its scripts read (`audit.json`), the owner's corrections, each batch's folder.
  Not a path kind of format 1 (no version change): the app treats it as any path it doesn't know,
  neither reading nor writing it, and the validator expects it. Why there and not on a branch of
  this repo: the old session's rules lived in its context and its scripts on a branch, and neither
  could be continued by another session. Written only by sessions; safe to push while the owner
  reviews in the app, which `studies/` and `review/` are not.
- **A session's commits to the data repo start with `session:`.** The tools tell them from a
  device's sync by that (and by a session's trailers): the base of a merge is the session's last
  commit to the study's chapters, and `audit.ts apply` refuses a base with such a commit after it.
- **The difficulty measure's reference is the vendored Stockfish 18 lite at 1,500,000 nodes a move
  on one thread**, not the machine's native Stockfish by time: a number that is the same on every
  run and machine, which class limits at 3 and 5 need. The owner's limits are unchanged, and the
  ten lines they were set on are a test. Not Stockfish 19, though it is in `node_modules` and
  stronger: on it the same moves score higher (those at about 4 at about 6), so the limits, set on
  Stockfish 16's numbers, would mean something else. Resetting them on 19 is the owner's call.
- **The audit's screens and checks of comment lines run on Stockfish 19** (the npm package's
  full-net single-threaded build), at fixed nodes on one thread: the strongest engine here, the
  same on every machine, and nothing to install. The container's `apt-get install stockfish`
  (version 16) is only for `scripts/ideas/cv.ts`, which reads `STOCKFISH`.
- **A chapter that has had no review** gets its close calls first (the agreed triggers that need no
  builder, then Practical and the system test), then the branch audit. The owner's PC builder is
  no part of the audit any more. Decided by the session, since the old one could not say; the
  owner may change it.
- **The explorer's and ChessDB's answers are kept between sessions in the testing data repo**,
  `audit-cache/` (the owner's choice, 2026-11-28, over a folder of the data repo's notes, which his
  devices sync, and over nothing kept). One record a key, in sorted shards, written only by
  `audit.ts cache-push`. The testing repo's purpose widens by this: it is for sessions' live checks
  and now their caches.
- **The difficulty measure stays on the engine its limits were set for** (the owner, 2026-11-28:
  "you decide"), for the whole 1.Nc3 repertoire. Stockfish 19 is a second opinion on a move within
  about 1 of a limit, never the class.

## Revision of 2026-11-28 (the audit's workflow: PLAN.md §5.220)

- **A review item may carry `first: true`**, the session's "look first" mark: a new optional field
  of a list file of format 1 (`review/<sid>/<name>.json`). Only ever `true`; a file without it is
  unchanged, and an app before this one reads past it. Written from a note's `"first": true`
  (`chapter-diff.ts --notes`), never by a device. In the panel a marked position comes first, the
  heads count those waiting, "Next open" goes to them first, and **"OK all open" no longer answers
  them** (the one thing an earlier decision gives up: §5.218 had it on every waiting item). Why a
  field and not a second list: a batch has one list since §5.218, and a list by priority split the
  two halves of a decision.
- **One session writes to a study at a time, by a lock in the data repo**: `notes/<sid>/lock.json`
  (`{ v, session, at, for }`), committed and pushed by `audit.ts lock` before anything under
  `studies/` or `review/` is written, removed by `unlock`. Younger than six hours it stops every
  other session; older it is stale and is taken over. `audit.ts apply` and `chapter-diff.ts
  --review` (for a study that has an `audit.json`) refuse unless the checkout itself took the
  lock. Why a file in the repo and not a branch or the hosting's own locks: every session already
  reads and pushes this repo, and the owner can read and delete the file. Six hours: a batch takes
  one to three; a dead session must not block the next day.
- **A session nobody started runs the audit** (the skill's "An unattended run"): `audit.ts status`
  first, and nothing else when it says no. Work means no list with a position waiting, the owner's
  device quiet for 30 minutes, no other session's lock, something to merge or audit, and the next
  subtree's exploration not still running (for at most 24 hours). With nobody to ask, a question
  that can wait becomes a question in the list marked "look first", and one that cannot stops the
  run with what is needed. The scheduled task itself is the owner's: a session never creates,
  changes or fires one.
- **`audit.json` gains `batches` and `explored`**, both written by commands (`tally`,
  `explore-start`), the rest of the file still by hand; the ledger gains the regions `batches` and
  `explored`. **`notes/<sid>/cdbexplore/`** holds each exploration's PGN, the tool's record and
  log, and its report: written by the exploring session alone, which writes nothing else.
- **cdbexplore is part of the audit**: ahead of each batch for the next two subtrees, in a session
  of its own on a smaller model at low effort, and on demand where a decision hangs on a shallow
  ChessDB eval. q_extension stays a read-only reference, used at its commit a396b4d (branch
  `claude/gifted-cori-2whjds`, which logs ChessDB's refusals and is not on its main). **A ChessDB
  answer cached before the study's last explored position is stale** and is dropped by the
  commands that would decide on it: a time, not a set of positions.
- **A batch waits for the exploration of its own subtree** (up to 24 hours from its start), then
  goes on with what there is and says so. The owner may shorten or drop the wait.
- **The audit's lookups stamp an answer with the time it was fetched** (they had set their clock
  back 60 days to read explorer answers for 90, which also let a ChessDB answer live 67 days and
  made Practical ask again for what the audit had just fetched). Only the reading of explorer
  answers is stretched.

## Revision of 2026-11-28 (what the replay of batch 3 found: PLAN.md §5.221)

- **The deck check grades with the vendored Stockfish 18 lite, every search from a cleared hash**
  (it was the native binary `STOCKFISH` names, its hash kept from one search to the next, which
  made a grade depend on the order of the searches: one move 3.5% in the check's order and 6.5%
  from a fresh engine). `scripts/ideas/engine.ts` clears the hash before every search for all its
  users; `audit.json`'s `deck.engine` may ask the audit's check for `sf19` or `native`. Why the
  lite build and not Stockfish 19: the deck's marks were set and accepted on Stockfish 16's scale,
  which it keeps (0 warnings on both, 2 on Stockfish 19), as for the difficulty measure.
- **What is open with the owner about a card is in `audit.json`'s `deck.questions`**, never a
  "known" a session adds: the deck check names each on every run, and a warning that matches one
  is that question, not a miss.
- **A session's commit is known by its author too** ("Claude", a cloud container's own), beside
  its `session:` subject and its trailers: a session's commit named otherwise was read as the
  owner's edit.
- **`audit.ts ledger --check` fails on the session's own state missing, not on what others wrote
  since**: a generated part that differs only in the numbers that follow the owner's edits and
  answers or an exploring session's report is "behind", said, exit 0. The exploring session still
  writes its own files only.
- **A second opinion's difficulty file is refused by `judge`**, and its output shows no class: the
  decision of §5.219 (Stockfish 19 beside a number near a limit, never the class) is now held by
  the tools.
- **A numbered move named without its line is a format error in words to the owner** (`lint
  --notes`, `--list`), unless its full line stands before it in the same sentence: the full-lines
  rule, which the lint had read as "two moves or more".
- **The closed subtrees are judged again by a command that reads** (`audit.ts rejudge`), with
  reach over every move order of today's study and the subtree as it stood put back in its place.
  What it lists is the owner's to decide; no session applies it.

## Revision of 2026-11-29 (recorded sounds for a verdict on the board: PLAN.md §5.229)

- **Four recorded sounds, the owner's, for a verdict read from the Chessnut Move**: the best or a
  great move, a good-enough one, an inaccuracy or a mistake (one sound), a blunder. They are in
  `public/sounds/`; §5.159's "no files" holds for the knocks and the burst.
- **On by default, as a board setting** (`verdictSounds`), apart from Settings' sounds switch (off
  until ticked, §5.159). Why: connecting the board is the choice that makes a sound wanted, and a
  user moving pieces by hand isn't looking at the screen; the switch is one tick in the ♞ dialog.
- **Training's wrong move plays the mistake's sound on the board; its right move stays quiet.**
  A technical call, easy to change: the opponent's reply follows a right move, and its speech is
  silent too.
- No data format changed.

## Revision of 2026-11-30 (the width rule in the audit's judge: PLAN.md §5.238)

- **The audit no longer drills narrow replies for difficulty alone** (the owner, 2026-11-30, after the
  first pass 2 batch tripled a rare chapter: "it's definitely too 'wide' drilling 2-4% variations in an
  already rare sideline"). Under 5% at its position: a clickable line; 5% to under 10%: drilled for
  difficulty only from 1 in 5,000 games; read top down; his own lines and the lines he names kept. The
  numbers are the study's (`audit.json` `width`), his to change, and a chapter is recut to new numbers
  mechanically ("I assume this is easy to adjust later too"). Replaces, for those replies, "drilled
  whenever unclear" (2026-11-29) and the measure's bars of 1 in 5,000 and 1 in 20,000.

## Revision of 2026-12-01 (the hard bar, and unclear with an easy answer: PLAN.md §5.240)

- **The measure's hard bar is 1 in 5,000, not 1 in 20,000**, and **an unclear reply with an easy answer is a
  clickable line, not drilled** (the owner, 2026-12-01: "Yes, take both changes, hard bar at 1 in 5,000."; low
  theory is one of his main goals, and the old bars would have added 508 drilled replies to the main chapter's
  1,015). Replaces, for those replies, "drilled whenever unclear" (2026-11-29). Practical 5 or more above every
  other move stays drilled whatever the class. The number is the study's (`audit.json` `bars.hard`).

## Revision of 2026-12-01 (strict bars; his own moves and single-move branches: PLAN.md §5.241)

- **His own moves are questioned like any built move** (the owner, 2026-12-01: "Generally, I want "my own moves" to be
  treated the same as any built move - I want them to be questioned to see if there are better alternatives. However,
  if I've made somewhat deep continuations, it's probably because I think that the position deserves it (although I
  can be wrong and questioned)."). Replaces "a move of his own or one he decided is never changed unasked and never
  asked twice" (2026-11-29): now only a move he decided by word is; a change that would remove a deeper line of his
  below a move is a question to him with `audit.ts cost`'s numbers. His single-move branches are judged as any other
  ("convert my single-move branches"); his deeper lines stay drilled whatever a bar or the width rule says, and can be
  questioned. **The mid and hard bars are strict** ("Yes, strict 1 in 5,000"): a move met under 1 in 5,000 makes no
  reply drilled or unclear (until then one within a quarter under its bar made it unclear, so drilled).

## Revision of 2026-12-03 (idea decks: the rules of thumb as cards, the size by coverage: PLAN.md §5.246)

- **The deck format approved on 2026-10-19 changes: each rule of thumb is a card** (the owner, 2026-12-03:
  "The format of '0', '0b' would be better if they used the same format as the other cards, so that the
  user can actually see the positions. Simply reading text doesn't stick."). A rule card is `IdeaKind
  "rule"` with the rule in `IdeaRule` and its number in `IdeaRuleNo`, at a position of the repertoire where
  the rule decides, asked neutrally like any card, its explanation showing as lines written from move 1
  the positions where the rule holds and where it gives way; every other card names the rule it applies
  or breaks by `IdeaRuleNo`, and the app shows the rule on its back. No overview chapter in a new deck.
  The check never refuses a rule card for being natural (its point is the rule), but it must be the
  repertoire's move at a position of the repertoire, its lines on the repertoire's moves. Replaces the two
  `overview` chapters "0." and "0b." (2026-10-19 and 2026-10-20); decks already made keep working as they
  are: an `overview` chapter still reads and makes no card.
- **A deck's size is set by coverage, not a number** (the owner, 2026-12-03: "About the deck size, I'd
  rather have a big deck if it's needed to cover the relevant decisions. It's better to have 'too many'
  and later remove those I think are unnecessary."). A card for every relevant decision: a candidate of
  `decisions` (neither natural nor forced) at 2% reach or more, or 0.5% or more where Maia finds our move
  under half the time (the floor of the 1.Nc3 deck, 2026-11-21); as many rules as the patterns need.
  Replaces "about 12 cards, never more than 15, at most 8 rules" (2026-10-24) and makes the 2026-11-21
  exception the rule; `--max-cards`, `--cards` and `--rare` stay as the owner's overrides for one deck.
  The skill's other rules stay: one card per stretch of a line, neutral questions, the repertoire is
  right, development first.

## Revision of 2026-12-03 (idea cards: guess first by default: PLAN.md §5.247)

- **A new idea card is asked first, not shown first, by default** (the owner, 2026-12-03: "the user should be
  able to learn the cards by first guessing and then reading the explanation"). The switch of 2026-10-20 stays,
  renamed "Guess first | Show first"; its default changes from Read (shown first) to Train (asked first). A
  device where Show first was chosen keeps it.

## Revision of 2026-12-03 (idea decks: one rule, many positions: PLAN.md §5.248)

- **A rule card is the one card of its rule, and each review asks another position of its pool** (the owner,
  2026-12-03: "each rule would own a pool of repertoire positions where it gives the move, plus the near-misses where it
  doesn't. Each review draws a different one, and the scheduler tracks the rule. … Tactical motifs work the same way").
  The pool is read from the format of 2026-12-03 as it stands: the rule card's position, the cards naming it by
  `IdeaRuleNo` (no cards of their own while it is enrolled), and each line of its explanation at its last move of ours.
  Replaces "every other card is a card" for the cards that name a rule; an older deck is unchanged. A tactical motif
  is `IdeaKind "motif"`, a rule card of its own kind. A pass over all of a rule's positions is practice, nothing
  recorded. No new field in the log: the draw follows the number of the card's reviews.

## Revision of 2026-12-03 (idea decks: no automatic pooling: PLAN.md §5.249)

- **A rule's pool is never read automatically; until explicit pools exist every card is a card of its own** (the
  owner, 2026-12-03: "I'm not sure the pooling process can be automated. I don't mind having a claude session updating
  the pools 'manually'", then "first switch the automatic pooling off, so the deck trains as before (33 cards) until the
  pools exist"). Replaces, of the revision before, the pool read from the cards naming a rule and from the rule card's
  lines: on the Scandi Gambit deck three of eighteen such cards were follow-ups, not positions of their rule, and the
  lines often ran past the decision. The draw, All positions and the `motif` kind stay. The format of an explicit pool
  is the owner's to approve (proposed in §5.249).

## Revision of 2026-12-03 (idea decks: a rule's pool chapter: PLAN.md §5.254, numbered §5.250 until 2026-12-05)

- **A rule's positions are written by a session as a pool chapter** (the owner, 2026-12-03: "yes, build the pool chapter
  format and start the session"): `IdeaKind "pool"` with the rule's `IdeaRuleNo`, from move 1, each move of ours marked
  `!` one position asked (where the rule gives the move, or a near-miss where it doesn't), its comment and arrows the
  explanation. The rule card heads the pool and is the one card scheduled; a pool chapter is no card; cards naming the
  rule stay cards unless a session folds one into the pool and removes it. Adds to the deck format of 2026-12-03.

## Revision of 2026-12-04 (prioritized review: PLAN.md §5.251)

- **A study's review order is a file of the data repo**, `priority/<sid>.json` (the owner, 2026-12-04, asked for
  "prioritized review", the review order by the Prioritize ranking, and chose a synced file over a device-only store or
  a ranking worked out again at each session): its lines in rank order per side, written by Prioritize's Apply and by
  "Add the next N", replaced on the next run, merged like any file outside `studies/` (theirs when both devices
  changed it), deleted with its study. D4's layout gains it. **Reviews go chapter by chapter, the chapter holding the
  best-ranked due line first**, its lines best first (his choice over strict line-by-line order, which makes the
  board jump between chapters); studies with no file keep §5.115's order by recall. A per-device setting, Review order,
  **by recall unless set to by priority** (the owner, 2026-12-05: "I wanted this to be an option - the default should
  still be the previous review where branches were grouped together"; it was built by priority by default the day
  before).

## Revision of 2026-12-06 (the repertoire audit: his moves not absolute, and what a resolved pawn storm is: PLAN.md §5.258)

- **His moves are not absolute unless discussed** (the owner, 2026-12-06, about 11:40 UTC: "Don't treat any of "my moves"
  as absolute unless we've discussed them"). Replaces the audit's reading of 2026-12-01 (§5.241, §5.242) that kept his
  deeper lines drilled for being his: a reply of his is kept for that only where it was discussed (named in
  `corrections.md`, in `audit.json`'s exceptions or width.keep, or answered by him in a review list); the rest is judged as
  a session's, each change listed apart (`HIS, NOT DISCUSSED`) and put in his review list, never applied silently.
  `audit.json`'s `his.absolute: true` keeps the old reading for a study whose coordinator wants it.
- **A pawn storm "resolved" means what happens when it reaches us** (the owner, the same minute, on his rule of 08:17 UTC:
  "I meant that when black has a successful pawn storm (it reaches our pawns) we need to clarify which way to take and
  blockade etc."). Not the batch's reading (opposite castling carried on until Stockfish holds): where an opponent's pawn
  is in contact with our king's pawns (or hits a piece in front of the king), the line shows our answer until no contact is
  left, or a comment says which way to take or how to blockade. `audit.ts storms` reads it.

## Revision of 2026-12-07 (route pools: the short ways into a transposition, one card: PLAN.md §5.260)

- **The short routes into a position the study drills elsewhere train as one card, a route pool** (the owner,
  2026-12-07: "many lines with only 2~ unique moves showing a transposition. I don't think it makes sense to have to
  "learn" these 2 moves as a line", then "Go with the pool"). Adds to the cards decision (`r|<positionKey>|<uci>`, one
  card per position and move, so transpositions share a card) a card for the ways into a position: `q|<w|b>|<positionKey>`,
  keyed by the meeting position and the side, as an idea deck's rule pool is one card asking many positions (§5.248).
  A route is a line's end of at most `routePoolMoves` own moves (2 by default; 0 is off, training as before) from where it
  leaves the other lines to a position another line goes on from, read from the study as it stands (no data format
  changes); its moves lie on routes only. Each review walks one route in turn, a route missed walked again; the pool's
  first schedule is its weakest route move's, so nothing learnt is lost. Its moves are taught once each (D16) and never
  scheduled on their own while pooled; a route taken as new material brings its pool's other routes along at once.
  Nested transpositions are a pool at each meeting point. The log gains no kind or field: a pool's reviews are `review`
  events on its card, which older builds leave out, training the routes' moves as before.

## Revision of 2026-12-07 (the drilled way into a meeting position is one of its pool's ways: PLAN.md §5.262)

- **A route pool's ways include the drilled way** (the owner, 2026-12-07, through the Scandi Gambit audit's coordinator:
  "Start it, as you recommend"). Changes §5.260's revision above: there, only the short routes pooled and the drilled line
  kept its moves' own schedules, so a pool of one route saved almost nothing (his Scandi study's 10 pools were all of one
  route). Now the drilled way's moves from where the ways part to the meeting (up to twice the setting's own moves) are
  pooled with the routes', and a review of anything below the meeting walks one way in turn: by the games (the explorer's
  reach of each way, measured in the background and kept on the device; equal turns when there is no data), a way missed
  walked again at the next session's first walk through the pool. The pool is graded once a session, on the first walk
  through it, its way's moves asked whether it is due or not. Ways never trained wait as new material. Still nothing new
  in the study data or the log: the way walked follows from the pool's reviews and the session's order.

## Revision of 2026-12-08 (priority levels in a review list: PLAN.md §5.265)

- **A review item may carry `priority`: `"high" | "medium" | "low"`** (the owner, 2026-12-08: "Can we make it into levels
  of priority? High (current "Look first"), medium and low? Comments, low risk choices and choices you're really confident
  in can go into low priority"; on the coordinator's proposal, "There's room, go ahead"). Additive: a list made before
  reads as it did, `first: true` as high, an item with neither as medium (not marked, but not known to be low). A
  position's level is the highest of its items'. Lists made since write `priority` on every item and `first: true` beside
  high, so an older app still marks those. The app never rewrites a list file.
- **An `answer` event may carry `by: "all-open" | "all-low"`**: the list's button that gave it, so the session tells an OK
  waved through from one given position by position. Additive: an older app reads past it.
- **What each level holds** is the skill's (high: a decision that is really his; medium: a changed drilled move only one
  measure carries or the measures disagree on, a new line drilled; low: comments and sentences, a change all three
  measures agree on by a clear margin, what he decided in chat, a cut by a rule he set).

## Revision of 2026-12-08 (one thorough way of choosing moves: PLAN.md §5.266)

- **Every move of ours a batch writes is chosen over all the panel's rows and screened before the push** (the owner,
  2026-12-08 about 11:00 UTC: "Make sure there are no other mistakes like this left where moves were chosen without the
  proper analysis. We should always have the same thorough way of selecting moves."). Chosen: Practical with the app's own
  rows beside any named candidate, never only between moves named. Screened: `audit.ts moves --since <the batch's base>`
  (pass 1's whole screen on the moves of ours added or changed, trees and comment lines, every chapter), then `audit.ts
  screened --since <base> --dir <batch folder>` exits 0; a separate command, not part of `scan`, because `scan` runs
  before every push of the data repo (notes too) and knows no base. A move of his since the base is screened and
  reported, not changed unless his rules say so.
- **An exploration that changed nothing makes nothing stale** (replaces §5.233's reading for it): its record's `changed:
  0` says no best move changed and no eval moved by 0.30 or more, so ChessDB's cached answers there stand. One whose
  chapter is in another study of the data repo is read against that chapter; only one whose chapter is nowhere still
  makes every position's answer stale.
- **A d3 screen is run once while nothing that decides it changes**: a batch folder's kept report is reused for a
  position with the same FEN key, the same settings key (depth, Maia, the settings, the explorer source) and the same
  moves asked, at most 14 days old (`audit.json`'s `screen.reuseDays`); anything else is run again. What else may be
  skipped is a measurement session's to decide.

## Revision of 2026-12-08 (Practical's exclusions: PLAN.md §5.268)

- **A move left out of the Practical column lets no other move in** (the owner, 2026-12-08: "excluding a move doesn't
  automatically make a new one included"). The rows computed without a click are chosen with the excluded moves still
  in place, then those are removed; before, they were removed first, so each exclusion pulled in the next candidate and
  narrowing to two moves meant excluding nearly every legal move. Replaces q_extension's rule as §5.24 ported it.

## Revision of 2026-12-10 (archived studies: PLAN.md §5.270)

- **A study can be archived** (the owner, 2026-12-10: once archived it "can only be reached through an archive page and
  shouldn't be part of any training"), repertoire and reference both. The flag is an optional `"archived": true` in
  `study.json` (D4's layout is otherwise unchanged); an archived study is in no queue, checklist, storm, idea deck,
  index or search, and is listed only on the archive page, from where it is opened, brought back or deleted.

## Revision of 2026-12-10 (a checklist line's idea cards: PLAN.md §5.271)
- **An idea card belongs to a checklist line when its position (a rule's pool: any position) is on the lines through the
  line's end, found by the index; curated links are not built.** Why: the owner asked to connect a deck's relevant ideas to
  a checklist item and was fine with a session per checklist; every card sits at a position of the repertoire, so position
  matching needs no setup and no new data format. The curated list (a data format his data would be written in) waits for
  what the automatic part misses on his real decks. His word: "Build the automatic part now".

## Revision of 2026-12-10 (a checklist line's storm: PLAN.md §5.272)
- **A checklist line's storm is the storm's position scope kept to the study's chapters of the line's side, positions only; its
  progress is the answers on the positions kept in that scope.** Why: the owner asked for gather, start and a progress section
  on each checklist item. The storm already has "from here" over a position; the checklist's study and side keep it to what the
  line is about (as §5.271 does), and puzzles are by chapter so cannot be a line's progress. A progress by answers needs a
  position-to-line link, which only the kept positions have: clearing a position takes its answers out of the line's progress
  (the storm's chapter record keeps them). No data format changes.

## Revision of 2026-12-10 (a checklist line's saved mistakes: PLAN.md §5.273)
- **A mistake or tactic saved from a checklist drill's review carries the line's end position key (`checklist`) and the level
  (`preset`) as two optional fields on the saved item, and on the practice history entry; the line's Mistakes fold and its own
  review session read them.** Why: the owner asked that a mistake saved from a game after a checklist item be connected to it
  and reviewed separately. The link has to live on the item (history entries last 150 games and only exist from 5 moves), and
  the history entry carries it too so a review reopened later still connects what it saves. Both fields are additive: an older
  reader ignores them and an item without them is a game-card item as before, so nothing is migrated. This extends a format the
  owner's real data is written in, decided without asking because it cannot break any reader; say if he would rather have it
  another way. Sequences made on the analysis board are not linked.

## Revision of 2026-12-10 (a checklist line's puzzles: PLAN.md §5.274)
- **A checklist line's storm deals puzzles at the device's puzzle share, collected on the line's storm page, and a position scope's puzzles are those whose anchor is at or past the position.** Why: the owner asked for collecting puzzles and a
  puzzle % in the line's storm section, and was fine with collecting only on the line's page. The share stays the device's one setting
  (a share per line would be a second place for the same choice). Keeping the puzzles to places past the line's end (rather than
  its chapters) makes them the line's, as its positions are; it narrows the older "From here" storm's puzzles the same way. No data
  format changes.
## Revision of 2026-12-10 (idea links: PLAN.md §5.276)
- **A card a position can't find is linked to the part of the repertoire it belongs to by a session, in the data repo's
  `idea-links/<repertoire study id>.json`, read by the app.** Why: the owner can't say which cards are missing before he has
  learnt the lines, and said a session could scan the lines' positions against the cards ("Make it possible"). The scan is a
  tool, the judging the session's reading; the result is stored so the checklist needs no session. The format
  (`deck`, `cid`, `at` as moves from the start, `why`) is written only by a session, and a link means "every line through
  this position". Nothing is linked on his real decks yet.

## Revision of 2026-12-11 (his word opens the gate: PLAN.md §5.280)

- **The gate (§5.244) opens before its 30 minutes when the owner has said he is finished, after his last edit of the
  files.** Why: twice he said so ("I have exited the app - the gate can open"; "Is there still no way to "force open"
  the gate?") and the batch still waited the half hour. Only his words, relayed verbatim with their time
  (`--his-word`, `--at`), and only when said after his last device commit there; the lock's commit and the batch's
  steps.log carry them. No `--force`.

## Revision of 2026-12-12 (alternative lines: PLAN.md §5.283)

- **Two moves of ours or more at a node of a chapter's tree are one choice: the first variation is the main move, the
  others alternatives, and in training the choice is one review item, any branch satisfying it.** Replaces D3's rule for
  such a node (both moves accepted, then the other asked, so neither could stay due for ever): the other branches' due
  moves are now held until the user takes that branch. Why: the owner's request; his alternatives are equally good moves
  on one plan, knowing one is enough, and a second move of ours with no such meaning is "some forgotten analysis", so no
  tag. By the chapter's tree, not by position, so separate chapters with different moves in one position (1. d4 and
  1. e4) are not a choice and keep D3's rule. No data format changes; the audit's `[ALTERNATIVE]` (§5.255) is unchanged.
- **2026-12-13: a line picked ("Train this line", the list) offers its choices too, and a branch never learned can be
  chosen (taught as the walk goes on).** Was: both kept D3's rule ("It has another move here too: find it"). Why: the
  owner met that message on his own alternative after "Train this line" above it; with the choice his to make, the
  old rule read as broken.
- **2026-12-13: an alternative never chosen is not new material.** A line through a branch never learned is optional
  where another branch of its choice is learned, or none is and the branch is not the main move: left out of the day's
  new lines, Learn and a checklist line's Learn and Review all, and out of their counts; learned by choosing it in
  training or by "Train this line". Was: each branch learned once as a new line. Why: the owner's word, "Alternative
  lines shouldn't be expected to be learnt the same way as the main lines".
- **2026-12-13: the repertoire audit reads a second move of ours as an alternative, every branch drilled (PLAN.md §5.284).**
  Was: two moves of ours at one position counted against `check`'s "one move a position" (`targets.twoMoves`, 0) and set
  `moves`' `TWO` trigger, so his 8. h4 beside 8. Nf3 read as a MISS. Why: his word of 2026-12-13 ("an alternative line should
  now count to the same review as the main line"): a choice is no fault; only two moves at one position that no one choice
  holds (two chapters or two move orders, D3) are still counted. `apply` refuses to take a branch out of a choice. The scan
  `audit.ts alternatives` proposes where one fits; nothing is added before his OK.
  (Said more exactly on 2026-12-21, the owner: "alternative lines are not meant to be scheduled for drilling." An alternative's
  replies are judged as the main move's; its lines come up only when he chooses it. PLAN.md §5.293, §5.330.)
- **2026-12-14: the comments' lines quizzed and browsed at a line's end are the end's, by default (PLAN.md §5.286).** Was:
  "Quiz lines" and "Browse the comments' lines" took every comment along the line. Now, where the comments of the line's
  last two moves hold lines, only those (the others still offered on the chip, off); the setting "From the comments of"
  gives the whole line back. Why: the owner's word of 2026-12-14 ("should be set to the ending lines only by default").

## Revision of 2026-12-15 (a game card's move checked deeper before it is told: PLAN.md §5.287)
- **A game card's move that isn't the clear best is checked by a deeper search before it is told or recorded**: the
  lines' moves, the move played and the game's own in one search, depth 22 (20 on a phone), up to 15 s. The six-second
  judge of 2026-11-20 stays for the first search and for the clear best; the check comes after it.
- Why: the owner, 2026-12-15, after two cards in a row told "Good" (−4%, −3.5%) for moves the analysis board put first:
  "I'd rather wait a couple seconds than be given a false evaluation." Depth 18 was measured as noise in both positions.
- **2026-12-15: a saved mistake carries its position's deep analysis (PLAN.md §5.288)**: the `saved` event's item takes an
  optional `deep` (depth, engine, MultiPV 5 lines with scores and first moves), made in the background from the moment a
  practice game's review opens, written only when the mistake is saved, and saved again once deeper. Why: the owner's
  words, "have this evaluation saved to the mistake" and "only save it if the user saves the mistake"; kept in the
  synced log so a phone judges its cards from a desktop's depth 24. The review's retry is judged as a game card's move.
- **2026-12-15: a system is grown by `audit.ts grow` under the audit's own rules, compared by `audit.ts compare`, and a
  choice weighs risk (PLAN.md §5.289).** Was: a batch that compared systems wrote its own tree builder (the ...Bf5 systems
  batch built both trees twice), and the choice of a move read Practical's value alone inside the close-call rules. Now
  the growing step is a tested command, and each move is also read reply by reply, never on the games' raw score after
  one move: at the choice on Practical's depth 7 after each reply (within 3 points of Practical's pick, a move whose
  worst common reply is 3 or more above the pick's, itself under 50, is taken), and after the tree is grown with each
  reply's score backed up through the lines below it, with the worst-case line (a common reply under 50 after
  preparation is named; a safer move the scores at depth do not bear out is named). Why: the owner's words, "we need to
  be meticulous and make sure that we have the very best (and efficient) tool for the job"; "In most cases, I'd rather
  have a branch where all common moves are good for us (53-58%), than to have a branch with a mix of great and mediocre
  65% & 47%~."; and, 2026-12-16, "they might increase with depth. So I'd have to see the deep scores before making a
  final decision. And I'd have to know the worst-case line(s)." The margin of 3 and the line at 50 are the tool's
  reading of those words and of rules.md (`audit.json`'s `grow.risk` changes them); outside 3 points the choice stays
  with Practical and, where a clearly safer move is within 5, is asked of him. No decision of his is built in: 4. Bg5
  against 4. g4 at 1. Nc3 d5 2. d4 Bf5 3. f3 Nf6 is undecided, by his word.

## Revision of 2026-12-16 (grow's rules after its first live run: PLAN.md §5.289)
- **The order of a choice at depth 7**: a plan move (`--prefer`) is read first, Practical's top included, and kept unless
  an engine has a row near the top 0.30+ above it or a row near the top is clearly safer; then the data-backed rule; then
  the engines'; then a transposition and the siblings' move (each kept the same way, the top included). Was: the
  data-backed rule and the engines' first, and a plan move that was the top itself lost to the siblings' move. Why: the
  batch h4-plan-2026-12-16 had to force his 8. Qxd6 and 8. h4 for it; a plan move is the system's own, the reason the
  system is grown.
- **An edge on a handful of games** (under 10) gives way to the best row on 20 or more games within 3 of the top, else
  to the best on 50 or more that neither engine has clearly below the top (asked of him where 3 or more under). Was: the
  best on 50 or more, whatever the gap. Why: 8. Bd3, 7.3 under, was taken over two rows 0.6 under on 14 and 20 games
  that both engines preferred; rules.md's "prefer the data-backed move and Stockfish's best" asks for games behind the
  move, and 20 games within the audit's 3-point margin are that (20, not 10: the thin bar below, his word).
- **The engines decide** among the rows they do not have clearly below their favourite, by Practical. Was: their
  favourite itself, though a row 0.5 above it at depth 7 was level at both engines (F's 6. Nge2, the batch's own tree's
  move). Why: inside the margin Practical decides wherever the engines do not clearly disagree.
- **Single-move branches** at a position with three or more are extended by their most played reply, the most reached
  first, until two are left; never made clickable lines by the tool (the judge drilled each reply). Why: pass 2's rule
  (rules.md section 3) as the judge applies it, which keeps such an extension.
- **The thin bar, and systems compared at equal depth** (the owner, 2026-12-16, about 06:30 UTC: "Both H1 and H2 needs to
  be extended similarly to the current 7. g4 for the comparison to make sense ... after 7. Nf3 8. h4 each reply has <20
  games. So the win-rate information isn't very trustworthy at that point. This is the most common line/branch in the whole
  repertoire (at least move by move %) - it deserves to be deep, even if we have to use Maia likelihood at the end."): a
  win rate on under 20 games is read by nothing (no data-backed move rests on it; `compare` marks it THIN); `grow
  --deep-like` grows a system as deep as the existing one by one measure of reach, a reply's share Maia's likelihood (the
  app's Maia 3, 23M) where the games after our move are under 20, and drills it whole down to that depth, so two systems'
  tables compare trees of equal depth. Was: grown to the judge's bars, H1 and H2 stopped by move 9 against 7. g4's 15.
- **Equal Elo beside every games score the audit's tools print or decide on** (the owner, 2026-12-16, about 08:45 UTC: "If a
  win rate is connected to elo, it needs to be flagged. "Equal elo" should also be part of the comparison."): the app's
  score at equal ratings (§5.126), always from Lichess's games and ratings (a local index has none), its source named;
  `ELO` where the two differ by 2+ points and 2+ standard errors; a rule that decides on a win rate (a bad line end,
  GAMES DISAGREE) reads it where it has one and says so.
- **REFUTED: a move both engines refute is never chosen on Practical alone** (the owner, 2026-12-16, about 11:10 UTC,
  through the coordinator; on the batch h4-deep-2026-12-16's H2, where grow took 9. O-O-O at 1. Nc3 d5 2. d4 Nf6 3. Bf4 e6
  4. e3 Bd6 5. Qf3 O-O 6. h4 c5 7. h5 cxd4 8. exd4 Nc6 by Practical d5, 66.1 against Bxd6 62.9, ChessDB -0.73 against
  Nge2's -0.09: "I saw that the dubious 9. O-O-O was chosen here, despite the -1.25 chessdb eval. The refutation can be
  hard to spot, but 2 people out of 22 found it and I don't think the risk is worth it when there are other decent
  alternatives." Offered the rule: "Add refutation rule"). A move of ours both engines (ChessDB and Stockfish 19; the one
  that has an eval where the other has none; Stockfish asked for it by name when its screen does not list it) put 0.50 or
  more behind their best and at 0.00 or under: `grow` takes Practical's best of the moves the engines keep where one is
  within 5 points of its top, else asks (ASK, naming both); a refuted plan move is not kept (ASK, his reason shown);
  `moves` reads it REFUTED, a CHANGE? where a kept move is within 5 at Practical, else an ASK, never a KEEP; `compare` and
  `alternatives` flag it (an alternative refuted is never proposed). The engines' best reply after our move is named in
  the risk whatever its share, where it is worse for us than the worst common reply ("REFUTATION 9... Nxd4: found by 2 of
  22, ChessDB +1.31 for Black"), a reply that can happen, not counted as a common one. The numbers in `audit.json`'s
  `grow.risk` (`refuteGap` 50, `refuteAt` 0, `refuteWithin` 5). Was: Practical's top stood whenever it led by 3 or more,
  whatever the engines said.
- **ENGINE ONLY: a move that rests on the engines alone is for a trial, never the repertoire** (the owner, 2026-12-16, about
  12:45 UTC, through the coordinator; rules.md section 1: ""moves that rest on Stockfish alone" - This can be acceptable for
  a draft/trial but never for the real repertoire. If it's going into the repertoire it needs to be explored deeply, and
  practical eval should have more weight than raw Stockfish. Only in critical / sharp lines would we let pure
  chessdb/stockfish dictate the moves completely."). `grow`: where Practical has no row or its top rests on UNVALUED
  replies, Practical is asked again with Maia's likelihood for the replies (`--maia-only`) before the engines decide; a
  move that still rests on the engines alone is ENGINE ONLY, or SHARP where the position passes a stated test (an only
  move: the Stockfish screen's best 1.00+ ahead of its second, or its only line; a tactic: a check, capture or promotion
  0.50+ ahead; the side to move in check; `audit.json`'s `grow.sharp` `only`, `tactic`); `--explore-out` writes the SHARP
  positions for cdbexplore. `check` counts a repertoire study's ENGINE ONLY moves (from the batch folders' calls.json)
  against `targets.engineOnly` (absent: 0; a study of another kind none); `moves` names them; `apply` warns when ops bring
  one in. Was: ChessDB or Stockfish decided wherever Practical could not, unmarked.
- **CONFLICT: Practical and the engines weighed by one exchange rate** (the owner, 2026-12-16, about 14:30 UTC, through the
  coordinator, on two choices of H2 in the trial study: "This decision should've at least been flagged (high prio). exf4 is
  a full pawn better in evaluation. Even though Qxf4 is the "system"/repertoire move - we still need to consider the best
  move. I've said that practical eval should weigh more than stockfish/chessdb - however, the difference between 75% vs
  69% practical eval is not bigger than +0.7 vs 0.0 chessdb. I believe we have some way of prioritizing this in the
  auditing process. The "grow" tool needs to have it too."). Each engine's eval of our move and of another goes through
  Lichess's win-chance curve; the engines' gap in win points is the smaller of ChessDB's and Stockfish's (one alone where
  the other has none); set one to one against Practical's lead of our move over that one (depth 7 where both were asked).
  Where the gap is as large or larger, the engines' move is taken (`grow`) or read CHANGE? (`moves`); where it is smaller
  but 4 win points or more (the bar in win points, not pawns, so it weighs the same at any eval), ours stays but is never a
  silent keep: CONFLICT, a high item for his list. A plan or siblings' move gets no exemption and is named as such; a
  forced move is flagged, not changed; a sharp position (the engines decide there) and REFUTED stay as they were; a
  refuted move kept for want of one within 5 is weighed too. `compare` and `alternatives` flag it. The numbers in
  `audit.json`'s `grow.conflict` (`rate` 1, `flag` 4). Was: Practical's top at a 3+ lead stood whatever the engines said.

## Revision of 2026-12-16 (a sequence from a checklist drill's review is linked: PLAN.md §5.273)
- **A sequence made in a checklist drill's review ("Make a sequence", then "Save as a sequence…" on the analysis board) carries the
  line's `checklist` and `preset` as a saved mistake does; one made from a linked mistake card takes that card's.** Why: the owner
  asked that saving a sequence in the same situation be connected to the checklist item too. Was: sequences were not linked. The
  same two optional fields of the saved item, so no data format changes; the analysis board's address gains `checklist=` and
  `preset=`.

## Revision of 2026-12-16 (paused lines in route pools and in a note's home: PLAN.md §5.260, §5.289)
- **Paused lines block no route pool.** A move only paused lines play is no other line's card, and a node only paused lines
  pass through is no other move order and no second drilled way; a paused line is still no route itself, and whether a
  line's end is met is read as before. Why: the batch h2-apply-2026-12-16 found the trial study's H1, paused whole, a copy
  of H2, stopping all six of H2's transposing orders from pooling (SHARED MOVE); the coordinator's brief, the same night,
  asked for exactly this change and no wider. Was: a paused line's move counted as SHARED and its nodes as other move
  orders. This changes training: review now pools those routes. Unchanged, by his reason (he pauses lines he has not
  learned yet, not only rejected ones): a move only paused lines play is still accepted in review as "Also in your
  repertoire", no penalty.
- **A "transposes to" note's home** (the audit's `apply` and `check`), where two chapters continue its position: one whose
  lines are not all paused, then the note's own chapter (the chapter applied to), then the most moves below it, then study
  order. And `apply` writes only the chapters its ops name, refusing ops that would change a note elsewhere. Why: `apply`
  with ops for H2 alone rewrote two of H2's notes into H1 (paused) and wrote H1's file. Was: the most moves below it, then
  the first chapter, and every chapter whose notes changed was written.

## Revision of 2026-12-17 (transpositions and choices reviewed alike: PLAN.md §5.291)
- **A review walk that reaches a transposition goes on past it**, along a line from the position it meets (its own chapter
  first, then its study, then any; one with a due move first), to that line's end, as a copy of the line under the note would
  be walked. A pool due with nothing below it due walks on past its meeting too. Why: the owner, reviewing his H2 trial, met
  lines ending at their transposition where the same chapter written with copies would go on, and asked that both ways of
  writing it review alike. Was: a line ended at its note, and a pool's own walk stopped at the meeting (§5.262).
- **A choice is one review item in a session, and a branch walked today stays its branch for the day.** The planner walks a
  due move on a line through the branches active today; the active branch is one walked today, else (as before) one learned
  with nothing due, else the earliest due. Why: the owner met an alternative's line right after finishing the main line, and
  choosing the main move there walked the same line again. Was: a due move was walked on the first line holding it, through
  any branch, and a move missed on the branch just walked, due again later that day, could hand the choice to the other branch.

## Revision of 2026-12-17 (an alternative is an alternative, learned or not: PLAN.md §5.292)
- **Every line through a choice's alternative is optional, learned or not**: never new material (the day's queue, Learn,
  a checklist line's Learn), and outside a chapter's "Learn k/n" count, its ends and its transpositions; learned by choosing
  it in training or by "Train this line". Why: the owner, 2026-12-17, met a line he had added below an alternative he had
  chosen once offered as a main line to learn, and asked that alternatives not be part of "Learn 42/44". Was (§5.283): only
  a branch never learned was optional, so choosing an alternative once made it, and every line added below it, new material
  counted like a main line.

## Revision of 2026-12-17 (the main move is a choice's home: PLAN.md §5.293)
- **A choice's active branch is the main move's once it is learned, whatever is due on the others**: the alternatives are
  never proposed; they are reviewed only when the user chooses them (and stay the day's branch once walked, §5.291). Why:
  the owner, 2026-12-17: "the main move should be the home branch and the alternatives shouldn't be proposed." Was
  (§5.283): a branch learned with nothing due, else the earliest due, which steered the plan toward the branch held
  longest, the one most likely forgotten, while §5.290 marked that branch as off the main line.
- **The main move's lines are never optional**, even where an alternative was learned first: the main move is new
  material until learned. Was (§5.283, §5.292): optional where never learned and another branch was. Why: a home branch
  that is never taught would leave the choice reviewed by an alternative for ever.
- **An alternative taken and kept to its walk's end brings its other lines next in the session**: those below it, not
  paused, by the main move at any choice inside it, that have a due move (held ones asked as due) or a move never
  learned (taught); "Back to the main line" leaves them out. Why: the owner, the same day: "If I choose an alternative line
  and I don't retry the main line, maybe I should be forced to complete the sub branches of the alternative line" (if he
  forgets the main move in review he may in a game too, and wants the alternative's continuations practised). My calls:
  only lines with something to ask or teach (a line all known and not due would be practice with nothing recorded); an
  alternative inside the alternative left to his choice there, as any alternative; also on a line picked from the list.
- Not decided: how often each branch is chosen is not recorded (a pick is graded only where its move was due), so the
  suggestion to make an often-chosen alternative the main move waits for his choice of a record (asked, §5.293).

## Revision of 2026-12-19 (mined puzzles in the storm: PLAN.md §5.299)
- **A new data file, `puzzles/<repertoire study id>.json`, written only by a batch (`puzzlerun.ts app-export`), whole,
  read by the app with the study, never written or merged by it**: `{ "version": 1, "study", "batch", "puzzles": [ { "id":
  "sim-<8 hex>", "fen", "moves" (UCI, the solver's first), "previousFen", "previousMove", "rating", "themes", "color" ("w"
  or "b"), "anchor" (a position key), "chapter" (the chapter id), "ply" } ] }`: puzzle-explorer-data's body with the index
  entry's fields beside it. The owner, 2026-12-19, on the batch puzzles-h2-2026-12-19's proposal: "Yes, as proposed". A
  file the app can't read is skipped with a note on the storm's Puzzles card and never rewritten; validate-data calls it
  an error.
- **Mined puzzles join Lichess's in one pool**, at the same share, filtered by the scope as Lichess's (a chapter by
  `chapter`, a position by `anchor`), ready with no collect; answers `storm` events on `z|sim-…`, retired for 60 days on
  every device. The owner, the same day: "Join the same pool" (the proposal had them first within the share). The log's
  `z|` card now takes `sim-` and eight hex beside Lichess's letters and digits: a device on an older version reads such a
  line as one it can't read and leaves it out.
- **"What Black threatens", behind a setting, off by default**: mined puzzles the repertoire's opponent solves, the board
  turned to its side, "Black to move: what does Black threaten?", graded as a puzzle. The owner: "Yes, behind a setting".
  Lichess's puzzles stay the repertoire side's. My calls: the setting is per device like the share; one colour (§5.195)
  deals a threat as the colour that moves.

## Revision of 2026-12-19 (a second batch's puzzles added to the app's file: PLAN.md §5.302)
- **`puzzles/<study id>.json` may hold more than one batch**: `"batch"` is a name, or the list of the batches whose
  puzzles the file holds, oldest first; each entry may name its own (`"batch"`, optional). Was (§5.299): one batch, the
  file replaced whole by the next. Why: the owner, 2026-12-19, asked for a second run aimed at puzzles rated 1900 to 2300
  on Lichess's scale, and its brief: keep run 1's puzzles and add the new ones. `puzzlerun.ts app-export --merge` adds a
  batch's puzzles to the file there (one id once, the file's own kept; of the chapter only those whose anchor is still a
  position of it, the rest dropped and named), and never rewrites a file it can't read whole. The app reads both forms;
  a device on an older version reads a list as a file it can't read and deals none of its puzzles until it updates. My
  calls: a list rather than a second file (one file a study, as approved); run 1's puzzles keep the ratings run 1 gave them.

## Revision of 2026-12-19 (a checklist line follows notes: PLAN.md §5.303)
- **A checklist line's lines include those it reaches by a transposition**: past a line ending where the side's repertoire
  goes on (a "transposes to" note, read by position as everywhere), the lines below the note's home are the checklist
  line's too, inside them as well, each once. Was (§5.267, §5.271): the lines through its end only, so a line ending in a
  note stopped there. Why: the owner, 2026-12-19, after the checklist batch found item 4's g4 lines (by 4. e3 e6) and item
  10's ...c6 lines in no item: "Yes". The counts, Review all and the idea cards read the same lines, nothing copied.
- **A left-out move applies past a note too.** My call: his rule was "never plays Bxf4", so the line's opponent never
  plays it whichever order led there; a leave-out takes lines out of that checklist line alone, never out of their home
  or another item.

## Revision of 2026-12-20 (lessons made from his training misses: PLAN.md §5.304)
- **A new data file, `lessons/<study id>/<lesson id>.json`, written only by a session, read by the app, never written by
  it**: `{ "version": 1, "id", "study", "chapter", "title", "summary", "side", "anchors", "source", "created", "steps" }`,
  each step a position (`fen`, or where the step before ended), `moves` played on without animation, one `move` played
  with it, `arrows` and `circles` in `[%cal]`/`[%csl]` spelling, `highlight`, `dim` or `focus`, `hide`, `text`, `speech`,
  and `ask` (a "your move": right `moves`, `hint`, `wrong` answers). Why: the owner, 2026-12-20: "I want a new format where
  we show and highlight moves and ideas. Somewhat like a step-by-step educational video, but in the app. We could use
  arrows and circles, dim/hide pieces that aren't relevant etc. We could have text that's more clear than the idea deck
  format and/or TTS." He asked for it built that night, so it was decided without asking first (a data format his data
  will hold is an ask-first call), recorded here. My calls: JSON over PGN (a step is not a move of a game: it can jump,
  dim, hide and ask), one file a lesson (sessions add lessons without touching others'), the `[%cal]` spelling sessions
  already write for idea decks, SAN everywhere a person reads, any problem refusing the whole lesson (only a session writes
  it). Cheap to change while the only lessons are a session's: a field's name or spelling, the limits (80 steps, 1,000
  characters), whether `focus` stays; a change after he has done lessons keeps `version: 1` readable or bumps it.
- **A new event kind, `lesson`, on the card `n|<sid>|<lesson id>`** (`start`, `move` with `s`, `ok`, `u`, `done` with `m`).
  A version before this one reads past it, as for any kind it doesn't know.
- **No FSRS card for a lesson; a fixed ladder instead** (3, 10, 30, 90 days after each clean finish, 3 after one with a
  miss). My call, which the brief left to me: the lesson's "your move" positions are repertoire moves with cards already,
  so a lesson card would grade the same moves twice; the ladder needs nothing of the scheduler and is read from the events.
- **Where lessons show**: the study page's Lessons list, a checklist line's "Lessons" before its lines and idea cards (his
  order: ideas first, a lesson teaching the idea he missed), and the home's Lessons card for new and due ones.
- **Speech is the browser's own (Web Speech API), off by default**, a voice and a rate per device. Nothing is fetched.

## Revision of 2026-12-21 (a lesson's mistake lines: PLAN.md §5.306)
- **A lesson step may be marked `"mistake": true`**: a run of marked steps (a `fen` starting a new run) is a mistake
  line, named by its first move of the lesson's side ("9. g5"), and the player shows every step of it as one: a red
  banner "✗ Mistake: 9. g5? Not the repertoire's move", the board framed red with the move's squares red, its dots red, and
  its first words spoken as a mistake. Why: the owner, 2026-12-21: "When showing a common mistake as a line, it needs to
  be very obvious that we're looking at a mistake (not something to learn)." The format stays `version: 1` (an added,
  optional field); a version of the app before this one refuses a lesson that has it, so the code is deployed before
  any lesson uses it. My call: a mark on each step rather than a step kind or a separate list, so a mistake line is
  written as any other steps and a "your move" can never be inside one.
- **A lesson shows a wrong move only when he made it twice or more** (the review events' `w` at that position). Why: the
  owner, 2026-12-21: "Generally, we shouldn't show a mistake unless it's somewhat common. A one time mistake could've
  been a mouse slip." `scripts/lessons/check.ts` refuses a mistake line played fewer than 2 times (ONCE, NEVER) and a
  move of ours shown unmarked that is not the repertoire's (NOT THE REPERTOIRE); the skill keeps such a move out of the
  texts too, and leaves it only as a "your move" step's `wrong` answer, which shows only if he plays it again. The bar
  is 2 (`MISTAKE_MIN`), cheap to change.
## Revision of 2026-12-21 (grow: rows not read never dropped, his ChessDB tie-break, LOST ROW: PLAN.md §5.307)
- **ChessDB breaks a tie at Practical.** Was: within 3 at Practical, the ordinary rules (the plan move, the data-backed move,
  the engines only where both are 0.30+ for a row, the siblings' move, the safer move) and Practical's top; ChessDB alone
  decided nothing. Now: of the rows within 3 of the top, ChessDB's best is taken where it leads our choice by 15 cp, 10 cp
  where ChessDB has its best at 0.00 or under, unless Stockfish has it 0.30+ below ours; it comes before the plan,
  data-backed and siblings' moves, a forced move stays (CLOSE). In `moves` such a row is a CHANGE? (ASK where his decision).
  Why: the owner, 2026-12-21: "When multiple moves have similar practical evaluation but one move has better chessdb, the
  move with chessdb is probably the better alternative, especially when our position is bad (<0 eval)", of 8. Qd2 at 1. Nc3
  d5 2. d4 Nf6 3. Bf4 e6 4. e3 Bb4 5. Ne2 O-O 6. a3 Bd6 7. Bxd6 Qxd6. The bars (15, 10) are the coordinator's brief, in
  `audit.json`'s `grow.cdbTie`, his to change. It turns some older calls: the bf5 batch's 5. e3 at 4. f3 e6 (Practical d7
  56.7 against Qd2 55.7, ChessDB -0.11 against -0.01) reads 5. Qd2 now.
- **A row Practical does not read (UNVALUED) is never dropped.** Was: "an unvalued row under a readable top is simply not
  read", and a re-ask with Maia's replies chose its own top alone. Now: it competes on what Practical said, goes to depth 7
  and Stockfish, Maia's values feed the ordinary rules, and the engines weigh a row still not read. Why: the owner,
  2026-12-21, of 8. b4 ("Everything was pointing at b4, how could h4 have been chosen?") and 8. Qd2. My call: a move chosen
  that is still not read stays ENGINE ONLY (his rule of 2026-12-16), so 8. b4 and 8. Qd2 come out ENGINE ONLY until an
  exploration lets Practical read them.
- **LOST ROW, a high item `check` counts (0 in a repertoire study).** My call, from the coordinator's brief: a call that
  leaves the top on what Practical said, or a row both engines prefer within 5, without a word of why.

## Revision of 2026-12-21 (systems compared only at a like depth: PLAN.md §5.308)
- **A comparison of systems of unlike depth is no verdict.** Was: `compare` set each system's count of positions below a
  decision side by side whatever depth each was grown to, and `grow --deep-like` was there for a batch to remember. Now:
  `compare` reads each system's line ends (reach and move numbers) and says DEPTH UNEQUAL (exit 4) where the median reach
  is more than 2 times apart or the median line end more than a move apart; the theory rows read NOT COMPARABLE and it
  names the shallower and the command to grow it deeper. `grow` grows as deep as another system at its root by itself
  (`--no-deep-like "<reason>"` to opt out). A batch report ticks systems.md's "Before a verdict" list (depth equal; 0
  ENGINE ONLY and 0 SHARP unsettled in drilled lines; equal Elo and bands; the worst-case line; the deep score), and a
  comparison that fails one is reported as not a verdict. Why: the owner, 2026-12-21, of 5. Ne2's "17 positions of ours
  against 58" for 5. Bd3: "\"Ne2 is less to learn\" - mostly because it's super shallow? It doesn't cover nearly the same
  depth as Bd3. I feel like the same mistakes are being made over and over again in this repertoire project.", then "Fix
  tools then regrow"; as of H1/H2 on 2026-12-16. The tolerance (2 times, 1 move) is mine, in audit.json's `compare.depth`,
  his to change.
- **`grow --regrow` keeps only his discussed moves below the root's move.** Was: growing on below the study's move kept
  every move of ours below it as forced, so a regrow under changed rules changed nothing (47 moves in ne2-regrow). Now, with
  `--regrow`, only his discussed moves are kept (the judge's meaning of 2026-12-06); the rest are chosen again and his are
  named for his review. My call, on the coordinator's brief.

## Revision of 2026-12-22 (idea lessons: PLAN.md §5.311)
- **A lesson may name the idea cards it teaches: `"cards": ["<deck study id>/<chapter id>", …]`** (1 to 12; an idea
  lesson). Why: the owner, 2026-12-22: "Let's improve the idea decks - I want the learning process to be easier and more
  enjoyable. My first idea is to use the new "lesson" format with step-by-step highlights and simplified texts. If you
  come up with other solutions, feel free to suggest or try it out." The format stays `version: 1` (an added, optional
  field); a version of the app before this one refuses a lesson that has it, so the code is deployed before any lesson
  uses it. Decided without asking first, on his "try it out": it is one optional field that only a session writes, and
  taking it out again is a script over the lesson files.
- **The lesson teaches, the cards review.** An idea lesson is offered before a new card it names is asked, its summary
  stands on that card's back with the card's own text folded under it, and its end hands over to its cards. Nothing of a
  deck is given up: every card, its explanation and its schedule stay. My call over the two other shapes (steps on each
  card; lessons in place of cards): the ideas are hard where look-alike positions want different moves, which a lesson
  over a rule's cards shows and a card cannot; and a card is still the cheapest way to ask one position again.
- **An idea lesson has no ladder**: once finished it is done; its cards are its spaced review. The lessons made from his
  misses keep theirs (3, 10, 30, 90 days). My call: a deck's worth of lessons on a ladder would be a second schedule for
  positions the cards already schedule.
- **A mistake line in an idea lesson shows a move that tempts**, not one he made twice (the rule of 2026-12-21 stands for
  the lessons made from his misses): he played it twice all the same, a card the lesson names shows it as a side line, or
  Maia at 2000 or 2200 plays it 15% or more there. Why: he has not trained the line yet, so he cannot have made the
  mistake; his reason of 2026-12-21 ("we shouldn't show a mistake unless it's somewhat common") is kept by asking what
  players of his strength play. The bar is 15% (`TEMPTING`), my number, cheap to change.
- **An idea lesson's id is `idea-<the idea's number in the deck>-<words>`**, and the lists show idea lessons in the order
  of their ids, numbers read as numbers: the deck's order is the course's.


## Revision of 2026-12-22 (a reach limit on "Practical 5+ stays drilled": PLAN.md §5.312; withdrawn the same day, below)
- **Practical 5 or more above every other move keeps a reply drilled only where our move is met 1 in 5,000 games or more.**
  Was: whatever its reach (his rule of 2026-11-28, kept over "unclear with an easy answer is a line" on 2026-12-01). Now a
  rarer reply is a clickable line, as for hard moves. Why: the owner, 2026-12-22, on the question "Limit how rare a reply may
  be when Practical 5+ keeps it drilled?": "Limit at 1 in 5,000 games". The case: 8... Qe7 at 1. Nc3 d5 2. d4 Nf6 3. Bf4 e6
  4. e3 Bb4 5. Ne2 O-O 6. g4 Nxg4 7. Rg1 Qh4 8. Bg3, reached 1 in 19,628 and drilled for 9. a3 alone (68.5 against 61.2). The
  number is `audit.json`'s `bars.practical`, his to change; 5,000 without the entry.
- **A sacrifice or a hard decision stays drilled below the limit**, by his rule of the same day ("Should be drilled because
  we're expected to sacrifice the bishop - not an easy decision to make on the fly"). How the tool reads it is my call: a
  sacrifice is one of our next three moves that gives up two points or more on the board; a hard decision is one of them the
  measure calls hard. It keeps what is drilled, so a hard reply under the hard bar with Practical 5+ is no longer listed as a
  cut; it drills no hard reply that stands in a comment. The hard bar itself is unchanged where Practical has no such gap. A
  pawn given up is not counted, only said on the row, since most gambits of a pawn there are ordinary moves.
- **The limit is read at our move, not at the reply above it** (my call, the count the hard and mid bars have used since
  2026-11-30): a gap two moves down behind a rare reply does not drill the common reply above it.

## Revision of 2026-12-22 (the reach limit decides nothing by itself: PLAN.md §5.313)
- **"Limit at 1 in 5,000 games" is withdrawn as a rule; the number is information.** Was: a reply kept for Practical 5+ became a
  clickable line where our move is met more rarely (the revision above, some hours old). Now such a reply stands as it is,
  drilled or in a comment, and the judge names it as a session's call with the numbers. Why: the owner, 2026-12-22, on the 31
  lines it would have cut: "I'm not sure we should have a such "black and white" approach to this. I think that "where to end" a
  line is a decision that needs to consider many factors that can't be put in a script as hard coded rules."
- **It decides nothing in either direction** (my call): the rule before the limit drilled such a reply however rare, also one in
  a comment; that is a fixed rule too, so a rare one in a comment now stays there until a session judges it.
- **A sacrifice or a hard decision keeps a rare drilled line drilled**, his rule of the same day, now apart from the limit.
- **How a session decides where a line ends, and whether the hard, mid and width bars become information too, is with him** as a
  draft. Those bars are unchanged until he answers.

## Revision of 2026-12-22 (the end card: facts for the ending, no verdict: PLAN.md §5.314)
- **What a session weighs at a line's end comes in one view, and the view decides nothing.** Was: each fact gathered by hand from
  `ends`, `judge`, `siblings`, `storms`, `misses` and Practical's tables. Now `audit.ts endcard` shows them together and `oneplan`
  says how many of the opponent's likely replies one move of ours answers. Neither prints a verdict, a score or a rank, and
  `judge` and `grow` never read them. Why: the owner, 2026-12-22: "where to end" a line "needs to consider many factors that
  can't be put in a script as hard coded rules", and "It can also be a good idea to end a variation when the opponent has many
  plausible moves but we can respond to most with a similar plan."
- **When a move "answers" a reply** (my call, a description with its number beside it): within 3 Practical points of the best row
  read in one search, the "close" of the audit's rules, or giving up 5 win% or less at Stockfish, where a move carries no mark.
  The two are counted apart, since they disagree where it matters.
- **A plan is counted by the move's name** (my call): two moves that carry one plan in another order count as two, and the head
  says so. Reading a plan from piece placement would be a judgement made by a script.
- **A value Practical marks as not to be read is never printed as a number.** Why: two reports of that day quoted such values.

## Revision of 2026-12-23 (the limits on rarity and width inform: PLAN.md §5.316)
- **The hard bar, the mid bar and the width rule are information; none decides whether a reply is drilled.** Was: a reply only they
  spoke against became a clickable line (the width rule from 2026-11-30, the hard bar of 1 in 5,000 and the strict bars from
  2026-12-01). Now it stands as it is, drilled or not, and the judge names it as a session's call with the numbers. Why: the
  owner, 2026-12-23, "Yes to all", to "Should the remaining fixed limits on rarity and width only inform, not decide? Anything that
  gets longer would still go to you first."
- **What makes the drilled part longer goes to him first**, by the same answer: what `judge --check` would add is a proposal for his
  review list, no longer a miss a batch drills by itself.
- **A reply that stands in a comment and only a limit leaves out is not asked for** (my call, as in §5.313): the check lists it, a
  session proposes the ones it would drill.
- **`grow` keeps such replies drilled in its tree** (my call): the tree is a proposal, and a cut there would be the limit deciding.
- **A study can keep the old reading** (my call): `"limits": "decide"` in its `audit.json`, for one whose rules rest on it.

## Revision of 2026-12-23 (Stockfish 18 lite grades moves: PLAN.md §5.319)
- **Moves in practice, its review and the game cards are graded by Stockfish 18 lite, whatever version the device has chosen.** Was: the
  chosen version (§5.75, §5.84, §5.186). The analysis board and the storm keep it, and a setting gives it the grading back. Why: the
  owner, 2026-12-23, on waits of 10 s and more: "Maybe there's a specific stockfish model that's much faster with similar accuracy?" To
  depth 22 it took 5.1 s where the full net took 10.5, with grades as close to a deeper search's on 24 positions.
- **A grade is shown while it is still being checked, marked as so far, and never recorded** (his "dynamic grading"). Was: nothing told
  before the check ended (§5.287, his "We need to make sure that move gradings are trustworthy before presenting them"); the verdict still
  waits for the full depth.

## Revision of 2026-12-23 (the final test: PLAN.md §5.321)
- **A new data file, `replies/<repertoire study id>.json`, written only by `scripts/replies.ts`, whole, read by the app with the study,
  never written or merged by it**: each reply's share of Lichess's games at the positions where the opponent moves. It holds shares, not
  how often a position is met: the app works that out, so a changed move of ours needs no new file.
- **A test's answers are reviews only for cards due today** (my call), the first answer in the test. Why: a test asks moves long before
  they are due, and counting those as reviews would push their next dates about.
- **Nine of ten games without a miss passes** (my call, to change once he has taken a few).

## Revision of 2026-12-23 (why a wrong move is wrong: PLAN.md §5.322)
- **A new data file, `why/<study id>/<chapter id>.json`, written only by a session's script, read by the app, never written by it**: by
  position, what our move is for, and by wrong move how much weaker it is, the opponent's answer and a sentence. Why: his yes to a reason at
  every miss. A sentence goes in only when each thing it says has been tested by the script (my call: of forty first drafts twelve were false).
- **The box under the board keeps its three lines on a phone when it is empty** (my call, to be asked with a picture): the buttons never move.

## Revision of 2026-12-24 (the user's clock in practice: PLAN.md §5.323)
- **Practice games can have a clock, the user's alone**: 15+10 or 5+5, off unless chosen. The owner's request of that day.
- **A turn's first 8 s (15+10) or 3 s (5+5) are free** (my call), in place of the thinking a real opponent's time gives: about a third of what an
  opponent takes a move on Lichess at that control. A longer clock would have been bankable, which the opponent's time is not.
- **The clock stops when the game is off the screen** (my call): a phone call isn't a loss, and he plays nobody.
- **Out of time counts as a loss on a checklist line** (my call), as it would online.

## Revision of 2026-12-24 (longer needs no review, shorter does: PLAN.md §5.325)
- **An audit makes a drilled line longer without asking the owner, where the reason is good; what makes one shorter goes to his review list
  first.** Was, from 2026-12-23: what makes the drilled part longer goes to him first, and a cut the judge asks for is made or the reason
  said. Why: the owner, 2026-12-24, "If the judgement leads to a deeper variation than the limit (with good reason), I don't need to review
  it. In case it shortens line(s), I'd like to review it."
- **A session's lines count as well as his** (a reading of "line(s)"), and the cuts `judge --check` asks for too.
- **His own lines may get suggestions**, as questions in the list: "Sometimes I probably continue too long where a clickable would be fine."
- **The judge asking for a reply is no reason by itself to drill it** (my call): the report gives one from the position.
- **A study with `"limits": "decide"` keeps its practice and its words** (my call).

## Revision of 2026-12-24 (a lesson across chapters: PLAN.md §5.327)
- **A lesson may be marked `"general": true`: it belongs to no branch.** It is on no checklist line, and stands first on the study's Lessons
  list, under "Across chapters". Why: the owner, 2026-12-24: "I noticed earlier that move 2/3 lessons that covered all chapters were connected
  to checklist items (a specific branch), this shouldn't be the case." The format stays `version: 1` (an added, optional field, as `cards`),
  the code deployed before a lesson has it. My call over working it out from the positions alone: the lessons on ...g6 lie in two chapters
  and teach one branch, so a session marks it and the check says when a mark is missing.

## Revision of 2026-12-24 (the order of a line's lessons: PLAN.md §5.329)
- **A new data file, `lesson-order/<repertoire study id>.json`, written only by a session, read by the app, never written by it**: by line, the
  lesson ids in the order to watch them. Why: "Next lesson" at a lesson's end has to follow the playing order, which stood only in the batches'
  reports. The project's coordinator chose to build it on the owner's "any significant improvement we can" of that day; the owner hasn't been
  asked. My call over a number in each lesson: one lesson stands under several lines, at another place in each.
- **Lessons already done are passed over** (my call): some lines hold twenty, most of them watched under another line.

## Revision of 2026-12-24 (no storm position is dropped: PLAN.md §5.331)
- **The storm's store has no eviction; `storeMax` (12,000, was 4,000) only stops a gather.** It takes back "`storeMax` 4,000, the done positions
  out first" of 2026-10-12. Why: a device dropped its oldest positions silently and then wrote its shared files without them, so they left the
  data repo; 2,461 had gone that way before it was noticed.
- **A storm line is written as version 2, with version 1's fields.** Why: a device still on an older version of the app has the old cap, and
  would drop its own positions for new ones it reads. One it can't read it leaves alone. The cost: until such a device has the new version, it
  sees no newly gathered positions. The format number stays 1: nothing else about the data changed.

## Revision of 2026-12-26 (an alternative is in no review queue: PLAN.md §5.335)
- **An alternative's due move is held unless the session can walk it as a main move.** Was: held only when every line of the repertoire reached it through a held
  branch, so another study's line, even a paused one, brought it back; and a route pool was never held. The owner's "alternative lines are NOT part of any review queue".
- **Difficult lines and look-alikes leave alternatives out too** (my call from his "any"), and a checklist line's "n due" counts only what its session asks
  (it takes back §5.292's "its due count taking in a learned alternative's due moves", which could not be cleared).

## Revision of 2027-01-01 (retries are kept: PLAN.md §5.341)
- **Every first answer in Retry and Drill is a progress event**: `drill` for Drill (only for a pinned card before), and a new kind `retry` for Retry. Why: the owner wants the
  mistakes retried right twice in a row tracked, and left out if he chooses; from the log it is the same on every device. My call over one kind for both: a pin's steps
  count a drill and not a retry (2026-10-06), and a device on an older version skips a kind it doesn't know where it would have counted the retry for the pin.

## Revision of 2027-01-02 (Claude in the app, by a helper on the PC: PLAN.md §5.342)
- **The app may ask Claude, through a helper on the owner's PC that runs Claude Code under his own plan; never through a paid API key.** Why: the owner, 2027-01-02, "I only have PRO subscription now - if it isn't
  covered by the subscription I'm not interested". The helper stops a run that uses a key, and asks nothing once the plan's limit is as good as used. D2 (no backend) stands: without the helper everything else works as before.
- **What Claude writes live is shown only after each sentence passed the claims' test, and is called unreviewed.** In training the sentences sessions wrote (§5.322) stay the ones shown.
- **A trial on two screens** (the analysis board, the game cards' mistakes): whether it goes further waits for the owner's judgement of its explanations.
- **Sonnet at low effort is the default** (my call): as good as medium on the eight positions tried, and lighter on a plan shared with his sessions. The model is a choice in the settings.
