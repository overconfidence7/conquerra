# PLAYTEST: verify, then ask what would make it great

Two jobs in one session. The first is short. The second is the point of the loop.

## Part 1: verify the last build (at most a third of the session)
Every item built since the last TEST or PLAYTEST, tried as a player would, on a phone size and a desktop. For each: works,
partly, or broken, with evidence. A break you can fix in minutes, fix now with a test. Anything else goes to the top of
"Fixes ready". Checkpoint.

## Part 2: play it as a critic
The question isn't "is it broken?" but **"would someone choose this over the best games they own?"** Play in headless Chrome
against `wrangler dev`, with screenshots at each step, and look at every one. For the replay, take frames through a whole
fight. Two games at least: one on this cycle's theme, one ordinary.

**Themes, in turn** (`STATE.md` says which is next), so it isn't the same playtest every time:
1. The first ten minutes of someone who has never seen it
2. The replay: weight, drama, pacing, does it tell a story
3. The phone, start to finish, one-handed
4. The late game: turn 25 on, is it still fun, does it end well
5. An online table with people: waiting, talking, dealing, coming back later
6. The bots and your leaders: do they feel like characters with a plan
7. The big picture: 12 or more Houses, 200 territories or more
8. Speed: every wait over a second, every megabyte, memory, turn 40 against turn 1

**Fresh eyes:** have a new agent play one of the games. It gets the running game and the screenshots tool, and nothing
about the plans, the queue or past scores. It says where it was confused, bored or delighted, and when it would have quit.

Then fill in `SCORECARD.md` (your scores before you look at the old ones), and check how the best games in the genre handle
the two weakest areas, by name, with a web search if you need one. Checkpoint.

## Part 3: the list for Nate
**Three to seven ideas**, best first. Each has to follow from something you saw, raise a score that matters, and fit in one
session (or be the first slice of something larger). Mix sizes, and include at least one that's bold. Skip what's in "Turned
down". Fixes that need no yes go straight to "Fixes ready" and off his list.

Write each in "Waiting for Nate" in `QUEUE.md` with a new id (P2, P3 and on), the evidence, the plan in enough detail to
build from, its size and its risk. Ideas he hasn't answered stay on the list; re-rank them with the new ones, and after
three playtests with no answer move them to a line at the bottom called "Quiet". Then the report in
`docs/loop/playtests/cycle-N.md` with the few screenshots that matter. Push all of it **before** you message him, and put each idea on the build board as its own question (`../BOARD.md`).

**The push** (PushNotification, under 200 characters), for example: "Conquerra: fixes hold. 5 ideas for you. My top pick:
hits you can feel in the replay. Also: smarter endgame, faster load. Answer on the build board."

**The final reply, in the chat the push opens,** is what he decides from, on a phone, in a minute. Plain words, no ids or
file names:
- One line: what got better since last time, and the weakest area now. If there's something worth deploying: "Double-click
  RUN-DEPLOY to see it", and what to look at.
- The ideas, numbered 1 to 7: a bold name, one sentence on what a player would notice, the size (small, medium, large), and
  **Yes**, **Your call** or **Not yet** as your honest recommendation.
- **Make your case.** Where you feel strongly, say so in two or three sentences: what you saw, what it costs to leave it, what
  you'd build it before. If an idea of Nate's looks like a mistake, say that too, with the reason and an alternative.
- The last line: "Answer on the build board, or reply with the numbers you want, 'all the yeses', or your own words. The next build is tomorrow morning; no
  answer means I work on fixes instead."

If he replies in that chat, follow `README.md` rule 14.

Then `README.md`'s finish. The next step is FEATURE.
