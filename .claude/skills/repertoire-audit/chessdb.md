# ChessDB explored: ahead and on demand

ChessDB's eval far into a line is often one search with a few plies behind it. q_extension's
cdbexplore builds ChessDB's own tree below a file's line ends and our close decisions, so later
lookups there are deeper (`rules.md` section 2). `$A`, `$D`, `$S` are the core's.

## On demand (pass 1, a close call on a shallow eval)

`audit.ts moves` and `practical` print ChessDB's depth for every candidate (`SHALLOW`: a stored line
under 10 plies); `$A chessdb $D --study $S --moves "<the full line>" --candidates "a,b" --cache
~/cache/a --sf` asks about one position. When a decision between close candidates hangs on such an
eval:

```sh
git clone --branch claude/gifted-cori-2whjds https://github.com/skAeglund/q_extension ../q_extension && git -C ../q_extension checkout -q a396b4d   # once; read-only
$A explore-pgn --moves "<the full line to the position>" --candidates "ours,other" --out $D/notes/$S/cdbexplore/od-<batch>-1.pgn
$A explore-run $D --study $S --names od-<batch>-1 --hours 0.3 --minutes 8 --again     # background, about 15 minutes
$A chessdb $D --study $S --moves "<the full line>" --candidates "ours,other" --cache ~/cache/a --fresh --sf
```

then Practical again (the commands drop every ChessDB answer cached before an exploration). Still
`SHALLOW`: Stockfish decides, and the note says ChessDB had no deep line there.

## Ahead (a session of its own)

It runs ahead (the owner, 2026-11-28), since 2026-12-05 only where it pays (`rules.md` sections 2 and 8): **a chapter
that has had no review at all is explored whole before its pass 1**, because pass 1 reads ChessDB's eval at every move
of ours. No exploration is started after a batch, and none for a chapter the audit has been through: its positions are
explored on demand (above).

```sh
$A explore-start $D --study $S --chapter <cid> [--line "<a subtree's moves>"] --cache ~/cache/a
```

It writes `notes/<sid>/cdbexplore/<name>.pgn` and the start into `audit.json`, and says "Not
started" for a part explored in the last 7 days (nothing to do for that one). Commit and push the
notes. If `status` shows an exploring session still running for those parts, start none. Otherwise
start **one** (it is a light session: CLAUDE.md allows one beside a heavy one) with `create_session`:
Sonnet, low effort, the repworks repo, title `cdbexplore: <names>`, and this prompt with its values
filled in; name its link in the report:

> You run one tool for the owner's chess repertoire: cdbexplore. You only run the commands below,
> wait for them and say what they printed; change no file by hand, push nothing the commands don't.
> Set up once (again if a folder is gone): `add_repo` for `<owner>/<data repo>` with push access and
> clone it beside repworks as the tool says, then `git -C ../<data repo> fetch --depth=500 origin
> main`; `git clone --branch claude/gifted-cori-2whjds https://github.com/skAeglund/q_extension
> ../q_extension && git -C ../q_extension checkout -q a396b4d` (read-only); `npm ci` in repworks if
> `node_modules` is missing. Run from repworks as a background command: `git -C ../<data repo> pull
> -q --rebase --autostash; node scripts/audit/audit.ts explore-run ../<data repo> --study <sid>
> --names <names> --hours 1.9 --push`. When it ends: `LEFT`: run it again; `NOTHING LEFT`: reply
> with what it printed for each name and stop; ChessDB refusing requests: add `--rate 240`;
> `NOT PUSHED` or an error: `git status`, `git pull --rebase`, again; the same error three times:
> reply with it and stop. Stop after 30 hours in all. Never print a token.

`status` shows each next part's exploration (finished, positions left, started with no report); "not started" is no
reason to start one. A pass 2 batch waits up to 24 hours for an exploration of its first subtree that is running; pass 1
waits only for an exploration of the whole chapter. A move of ours an exploration's report lists 0.30 or more behind
is a flag `audit.ts moves` reads from the cache (`CDB`).
