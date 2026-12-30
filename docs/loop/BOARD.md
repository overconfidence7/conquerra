# The build board

*Nate asked for it on Dec 30, 2026: one page with where the build is, what's next, what's left, and everything waiting on him,
which he answers right there.*

- **The page:** https://claude.ai/artifact/XimaYY7rGprJPJAtiL5uBz (private to him). Slug `f8c72072-8da5-41da-bfcd-985515f0eb7d`.
- **Its data** is read and written with the claude-artifacts tools (`db_list`, `db_get`, `db_write`; load them with ToolSearch).
  A write to a document that exists needs its `ifVersion` from the latest read. Only Nate's account can write.
- **Its code** is `board/index.html`. Daily updates change only the data, never the page.
- The queue, the bookmark and the decisions log stay the truth; the board shows them in plain words. If the tools are missing or
  fail twice, carry on without the board and say so in the final reply. It never blocks a session.

## At the start of a session: what did he say?
1. `db_list` `answers` and `notes`. New: an answer whose ask (`asks/<same id>`) is still `open`; a note with `handled: false`.
2. Record them: a yes, a no or his own words go to `QUEUE.md` and `decisions.md` (rule 14); notes go word for word, minus personal
   details, under "Nate's notes" (rule 15). A note with `item` is about that queue item ("Build this sooner." moves it up, "Hold this
   one for now." takes it out of the running until he says otherwise). Read his own words twice.
3. Once pushed, mark them. The ask: `status: "settled"`, `settledAt` (ms), `outcome` (one line: what he chose and what happens
   now). The note: `handled: true`, `reply` (one line). Leave his answer documents alone.
   "Not now" on an action keeps it off his list: settle it, and ask again with a new id when it matters.
   "I hit a problem" stays with the build: settle it, and open a new ask with the fix or the next thing to try.
4. An answer is Nate's yes for the thing asked, and nothing more: the limits in `README.md` still hold.
   `twenty-lines` holds `picks` (line number to `today` or `alt`) and his own words in `note`: record them in
   `docs/voice/nate-picks-s35.md`, and queue the change to the game's words as an approved item.

## At the end of a session: bring it up to date
- `board/state`: `updatedAt` (ms now), `line` (one or two plain sentences with dates, never "today"), `steps` (four, in order; `now: true` on the
  next one; `when` such as "Done Jan 1" or "Next: Jan 2"), `road` (`is`: `done`, `now`, `you` when it needs him, or empty).
- `items/<queue id>`: `title`, `what`, `tag`, `order`, `status` (`next` for what the next session works on, `queued`, `done` with `doneAt`). It
  mirrors `QUEUE.md`. Delete done items past the newest eight.
- `asks/<short-id>`: anything only he can decide or do. `kind` (`question`, `action` or `lines`), `title`, `why`, `options` (`key`, `label`,
  `rec: true` on your recommendation), `steps` for actions (`t`, and `url` with `link`), `ifSilent` (what happens with no answer), `order`,
  `status: "open"`, `createdAt`. A new question gets a new id: an id that has an answer is never reused.
- **Playtest ideas:** one ask each, with the options "Yes, build it", "Not now" and "No", and your case for it in `why`.
- **A build worth deploying:** one open deploy ask at a time. Settle it when the tag `live` has caught up, or when he says it's done.
- Write for someone reading on a phone in a minute: plain words, no file names, no unexplained ids. Never a secret or a personal detail.
