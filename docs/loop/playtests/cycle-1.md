# Playtest 1 (cycle 1, Dec 31, 2026): a stranger's first ten minutes

**In one line:** underneath there's a game worth caring about, with rivals you hold grudges against. A stranger has to survive a
hard opening, an attack button below the edge of the screen, and a collapse nobody warned them about to find it.

## What was played
- **The stranger's game:** a fresh agent that knew nothing about the project, on a phone (412 x 915), with the lobby's defaults (Embervale,
  3 Marshals). 14 turns by taps and screenshots only. Its own notes: `cycle-1/stranger-notes.md`.
- **The ordinary game:** a desktop, Greatmarch, 5 mixed bots, orders from the game's own Suggest. Knocked out on turn 18.
- Headless Chrome with software drawing and no sound: frame rate, touch feel and sound can't be judged here. Times and tap counts are estimates.

## Part 1: do F1 and F2 hold?
| What | Verdict | Evidence |
| --- | --- | --- |
| End on points by vote, phone and desktop | Worked, **with one break, fixed today** | A No, then a Yes that ended it, on wrangler dev. But once you'd asked, the card said "You've asked this turn" for the rest of the game: the page never heard the turn had moved on. Fixed in `remoteHost.ts`, with a test that failed before |
| No turn limit online | Works | The Online block says so. The long run past turn 60 rests on F1's tests |
| First visit | Works | 3.24 MB in 30 s in the lobby (round 2: 11.2); Embervale opens offline after one game; an unplayed map says why it can't |
| Memory | Works | 98 MB at turn 1, 123 at turn 16, 135 at turn 31 (round 2: 916 at turn 16); a whole 32-turn game with no errors |
| The lobby on its side | Works | Start sticks to the bottom and covers no button |

**Also found and fixed:** on a phone, tapping the lower half of the map opened the sheet, and the browser's click then landed on whatever
the sheet had put under the finger (Command, Cancel, a tab). The stranger lost a path to it twice. Fixed in `controls.ts`, with a test.

## Part 2: what it's like
**The good.** Morwen after stabbing you: "Sorry about Dawnrest, friend. It looked lonely." Taking a rival's capital. Chains and Path. The report
saying exactly why an attack was called off. The stranger cared about its rivals by turn 5, which many finished games never manage.

**What costs us players, worst first**
1. **The collapse without a warning.** Both games had it. The stranger lost its capital to 3 troops on turn 6 and seven lands on turn 9, and would
   have quit there. On the desktop: 52 lands lost in 17 turns while holding about 8 at a time, seven of them on turn 8. 25 stood at 1 troop, 37 at 1 or 2.
   Everything needed to see it coming was on the map, and nothing said it.
2. **The first game is hard, and doesn't say how you win.** The default is Marshal (hard). The guide teaches Recruit and Lock in, not attacking.
   "The last kingdom standing wins" appears only inside the lobby's folded Rules.
3. **Attacking on a phone.** "Add attack" is below the edge of the sheet on nearly every attack. The sheet covers the place you're attacking
   (`cycle-1/phone-attack.jpg`). With one army chosen, tapping another offers a move; the way out is a link below the edge, found on turn 10.
4. **The replay gives everything the same weight.** On turn 14 about half was "A battle in The Oak Vale" over grey land. Your Leader's death was one
   small banner. The biggest flourish was a rival's flag over your land (`cycle-1/phone-replay.jpg`). The report lists seven losses as seven
   equal lines (`cycle-1/desktop-turn8.jpg`).
5. **Rivals have two names.** The map and replay say Or, Vert, Azure; the people talking to you are Krell, Isolde, Morwen. The stranger got the key
   on turn 9. "Or captures Embercrest" reads as a typo.
6. **Your own Leader doesn't notice.** He died, came back the same turn, seven lands gone, and said: "Purse is empty. A share of income?"

## The two weakest areas, against the best
- **First five minutes and clarity.** Into the Breach is the one to learn from: it shows what the enemy will do before you commit, so a loss is
  yours, and its designers say they gave up cool ideas for clarity every time. Ours can't show hidden orders (that's the game), but it can show
  what a visible army could reach. Polytopia is the other: a first match on a phone needs almost no reading. (Known from the games and their
  designers' talks; the search today returned titles, not text.)
- **The phone.** In Polytopia the unit, its target and the action are on screen together. Here the panel hides two of the three.

## Things the loop fixes without asking
F8 to F11 in `../QUEUE.md`. The ideas for Nate are P5 to P11 there.

## Not checked
A win, and a game past turn 32. A real finger, a real frame rate, sound. Whether the collapse is as steep for a person who garrisons well: the
desktop seat played the Captain's suggestions.
