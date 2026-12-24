# An unattended run

**Not in use** (2026-11-29). The dispatcher (a standing session a scheduled task woke every three
hours to run `audit.ts status` and start a worker) and its scheduled task are disabled: a check of
the standing session cost about $1 once its prompt cache had expired, whether or not there was
work. They are left as they are; whether they come back, and how, is the owner's. A session never
creates, changes or fires a scheduled task.

If a session is started for a batch with nobody to ask (by the coordinator, or by a scheduled task
he turned on again), it runs the batch as the core says, with these differences:

1. **`status` first**, right after the data repo is cloned and pulled. Its first line starts with
   `<study>: nothing done:` (exit code 3): reply with that line alone and stop; no lock, nothing
   read or written.
2. **Nobody can be asked.** A question that can wait (an unclear note of his, a judgement between
   two fair options, a proposed rule): decide on the best guess, say in the note what you assumed,
   and put it in the list as a question (high priority). What would make a drilled line shorter is never applied on a
   guess: it is only the question (SKILL.md rule 9). One that cannot (the data repo can't
   be pushed, the explorer or ChessDB can't be reached, a finding that changes the shape of the
   plan, his lists and the chapters contradicting each other, a `REFUSED` you can't explain): stop.
   Undo what is not pushed (`git reset --hard origin/main` in the data repo, after making sure no
   commit of yours is worth keeping), release the lock, and make the last message say exactly what
   is needed from him, in words he can act on from his phone.
3. **The notification is yours**: when the batch is pushed and the lock released, one line with the
   `PushNotification` tool, the report's first line; when the run stopped for something he must do,
   that. Your last message starts with the same line. A run with nothing to do sends none.
4. Start no other session than the exploring one, where [chessdb.md](chessdb.md), "Ahead" asks for it.
