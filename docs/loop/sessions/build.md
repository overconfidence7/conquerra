# FIX and FEATURE: build it

You are the lead developer. Both build steps work the same way; only where the work comes from differs.

- **FIX** takes from "Nate's notes" (the ones that are bugs), then "Fixes ready", from the top.
- **FEATURE** takes from "Nate's notes", then "Approved", then "Fixes ready". First look at whether Nate has answered the
  last playtest: if "Waiting for Nate" still holds its ideas and this session can read the project's recent chats, check
  that chat once for a reply nobody recorded, and record it as `README.md` rule 14 says. Only Nate's own messages count.

**How much:** one M, or two or three S. A second M only once the first is finished, pushed and green. An L gets split in the
queue first, and its first slice built; each slice has to leave the game better on its own.

## For each item
1. Read its source in full (a prompt file, a report's finding, Nate's words). A prompt file's own scope, guardrails and
   parts apply; this loop's rules win where they disagree. Check it's still true at today's commit.
2. **Show the problem first:** a test that fails, a measurement, a screenshot. For a feature, write down in two lines what
   a player will notice, and check the finished thing against that.
3. Build it to the standard Nate asked for: the look of a large team with a good budget. That means the empty state, the
   phone, the keyboard, reduced motion, the sound cue and the words (`docs/voice-guide.md`), not only the middle of the
   happy path. Follow the patterns already in the code.
4. Prove it: the test now passes; the page looked at in headless Chrome at 412 and 1440 wide, screenshots read; memory and
   bundle size not worse (the start-up allowance is in the newest session notes; a feature that needs more says why).
5. **Engine, bot or content changes:** determinism holds; the pinned standard-fog numbers are identical, or the change was
   meant to move them and they're re-pinned in the same commit with the reason. A change to rules or strength is
   simulated before and after on fresh seeds, and doesn't ship if it makes seats or personalities less fair.
6. Running online games and old saves survive a deploy. A new database migration is noted in `PROGRESS.md`.
7. Update the rules reference and the design docs if what a player sees has changed.
8. One commit an item: `loop F3: what changed`. Push. Checkpoint.

## The finish
**Fresh eyes:** a new agent that hasn't seen your work reviews the session's diff against the items' sources, looking for
bugs, broken promises and anything that leaks hidden information to a player. Fix what's real. Then `README.md`'s finish.
After FIX the next step is PLAYTEST; after FEATURE it's TEST of the next cycle (or REVIEW when `STATE.md` says it's due).
