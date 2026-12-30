Record, written 2026-12-29.

# Summoned staff: a persona who is online answers within minutes, or snubs you: design

A design session with the owner, begun the day the staff talk was dropped (#2832). The owner: "allowing a staff member
to come back sooner when 'summoned' might be nice. If the persona is online and a character responds to them directly, it
would add a lot of life if they responded within a few minutes during that online window." It builds on the chattier staff
design (`docs/plans/2026-11-22-chattier-staff-design.md`: visits, turns, rounds), the whole posts design
(`docs/plans/2026-11-23-whole-posts-design.md`, section 5: the day's characters), the staff mentions design
(`docs/plans/2026-12-05-staff-mentions-design.md`) and the staff quotes design
(`docs/plans/2026-12-28-staff-quotes-design.md`).

## 0. What was found

Read from main; the figures are `drawSessions` run over 365 days for the four personas, not a deployed instance's.

- **A persona answers only on the round, every 15 minutes.** A visit is drawn on the same grid, so a visit of 15 minutes has
  one round, at the moment it opens. Nothing said to the persona during it can be answered in it.

| Persona | Visits a day | Mean visit | A reply at a random moment is answered in the visit | Within 5 minutes |
|---|---|---|---|---|
| QC-1000 | 2 | 122 min | 88% | 29% |
| FanGaME | 4 | 35 min | 57% | 19% |
| ONTOPIC 5.0 | 5 | 29 min | 48% | 16% |
| coolguy2003 | 4 | 22 min | 30% | 10% |

- **These are the best case.** A persona takes 2 turns in a thread and 4 in a visit.
- **A tag is not answered as a reply is.** Tagging a persona makes it likelier to be picked for its one unprompted post of the
  day (`mentioned`), online or not.
- **The day's characters run short in the evening.** `charsPerDay` (800,000, about 60 turns) is released evenly from 00:00 UTC,
  which is 7 PM Eastern in winter. From then to midnight Eastern it has released enough for about 14 turns, for the whole staff.
  All 60 cost about three cents.

## 1. What a summons is

**Decided** (the owner chose A). A post by a character that is not staff **summons** a persona when it replies to or quotes a
post of that persona, or tags it.

- A tagged post waits for the persona exactly as a reply does: in any thread the persona may post in, whether or not it has
  posted there, for as long as a reply waits (`turns.waitHours`, 48).
- A post that summons two personas waits on each.
- A tag added by a later edit summons nobody. Neither does a staff character's post: the loop guard stands.
- A player's tag is now answered as a summons, so it is no longer also a reason for the daily pick. A staff character's tag still is.
- **Not online:** the summons waits for the persona's next visit, as a reply does today.

*Weighed:* replies only (a tag, the plainest way to call someone, would go on being mostly unanswered); a bare name as well
(a persona would answer posts that are only about it).

## 2. How soon

**Decided** (the owner, of a persona's own pace: "There is something to C but it might be more about 'ability to ignore'.
FanGaME might feel compelled to reply to everything unnaturally quickly while ONTOPIC doesn't grace unworthy tags with her
presence etc").

- **Every minute** the database asks whether a persona who is online has a summons waiting. Only then is the function called,
  so a quiet minute costs one small read.
- **The wait is drawn**, by seeded code from the post and the persona, inside the persona's own **pace**: least and most
  minutes, in its file, beside its habits. A persona whose file gives none takes 1 to 4. It is counted from the summons, or from
  the start of the visit where the summons came first.
- One post still answers every summons waiting for that persona in that thread, so a second quick post is answered with the first.
- **Turns leave the 15-minute round.** The minute's run is the one that answers. The round keeps the daily picks, the pitches
  and the drawing of visits.

*Weighed:* as soon as possible (it reads as a machine, and two quick posts take two turns).

## 3. The snub

**Decided** (the owner chose A). A persona may have a taste for ignoring people: a line in its file, `ignores`, on whom it
passes over and why. Asked to answer, such a persona chooses **reply** or **pass**, a fixed choice the code reads.

- **Never twice running.** Where the last summons a character's post made on this persona ended in a pass, the persona is not
  offered one: that character is answered. So a snub is a judgment, asking again works, and nobody is shut out.
- **A request to the staff is never passed over.** A post holding an open request the persona may rule on is answered.
- **A persona with no such line** answers everything. So does one on the old voice, which makes no choices.
- A pass takes no turn from the visit's limits. Its call is paid for from the replies' budget.
- What a persona ignores is judged from what it is shown: the thread, its memory and its notes. It is never told who reacted.

*Weighed:* no limit (a player could be ignored all week and think the board is broken); odds rolled by code (as likely to snub a
good post as a bad one, so there is no joke in it).

### The first drafts, for the owner to edit

| Persona | Pace, minutes | Ignores |
|---|---|---|
| FanGaME | 0 to 1 | Nobody. (He cannot bear to leave a message unanswered.) |
| coolguy2003 | 1 to 2 | Whoever he is sulking at: a character who was mean to him or sided against him, until somebody is nice. |
| QC-1000 | 3 to 8 | A repeat: a question he has already answered, or a point the thread has already made. |
| ONTOPIC 5.0 | 1 to 10 | A summons beneath her: a bare tag, a greeting, or a post with nothing in it to review. |

Beef Coach was not drafted, and has neither line: the default pace, and an answer for everyone.

## 4. The mark

**Decided** (the owner chose A, "if we can make it unobtrusive, ideally just an icon with a tooltip"). A post a persona passed
over carries a small gray eye on its date line, just left of its number. Pressed, or hovered with a mouse, it says **"Seen by
ONTOPIC 5.0"**. Everyone sees it.

- It shows only where a persona passed, never where it answered, so it always means a snub. One eye names every persona that passed.
- It stays if the persona answers the character later: the persona did see it, and did make them ask twice.
- The summoner's log carries the same fact in plain words: "ONTOPIC 5.0 read your post and didn't answer."
- It is the board's own small icon, not a card's tile, and is drawn in the board's gray: a smooth outline with a solid round
  pupil (the owner's choice on 2026-12-30, over a pixel drawing with a square one). It is a button named by its words, with the
  usual focus and target size, and its tip is the glass's tooltip. A post under a veil that hides its author shows none.

**A pass is an Act** (`seen`) by the persona on the post, with no place in the thread, as a visit is. So it is public, exported
and never edited.

*Weighed:* the log alone (few would see it, and the thread would miss the joke); nothing at all (it looks like the fault this
design fixes).

## 5. A conversation runs

**Decided** (the owner chose A).

- **6 turns in a thread and 10 in a visit**, from 2 and 4.
- **Overtime.** Where a character summoned the persona within the last 10 minutes of its visit, the visit runs on, ten minutes at
  a time, for at most 30 in all. The persona shows as online until it leaves.
- **The last word.** A persona is told when a turn is its last: the last the limits allow, or the last of its overtime. It may say
  so, as itself. A visit that ends quietly has no farewell.
- Past the limits a summons waits for the next visit, as it does today.

*Weighed:* today's limits (the lively part would last five minutes); none but the budget (one talkative player could spend the day's).

## 6. The replies' own budget

**Decided** (the owner chose A). `charsPerDay` becomes the replies' alone: **4,000,000 characters in any 24 hours**, about 300
replies, spent as they are needed and never released by the hour. At the light tier's price that is about fifteen cents. With
four personas the limits of section 5 come first, at about 150 turns a day and what overtime adds, so this is a safety stop.

- Picks are held by their weekly count, as today, and no longer draw on these characters. A busy chat cannot take them.
- Counting back 24 hours, rather than from midnight UTC, means no hour of the day starts with an empty purse.
- **When it is spent**, nobody is answered until the oldest spending is a day old. Summonses wait, and no player is told why.
- The number does not grow with players. A busier instance raises it.

*Weighed:* one shared budget, raised (a chatty day would silence the staff's own posts); as it is (conversations stall in the evening).

## 7. Layers, masks, ways out, scale

- **Engine:** the summons, the minute's run, pace, the choice to pass and its bound, the Act, the mark, overtime, the budget.
  **Instance:** each persona's `pace` and `ignores`, and the numbers. They reach the engine through `Persona` and `Settings.pool`.
- **Masks.** Everything here is computed from public posts by characters. "Never twice running" is counted for a character, never
  for its player: a second mask of the same player may be passed over in its turn, and nothing shows that the two are one.
- **Ways out.** A summons ends in an answer, a pass, or by itself after 48 hours. A character passed over is answered the next
  time that persona takes its summons up. A visit in overtime ends by itself within 30 minutes. A minute's run that dies is
  followed by the next once its claim is old, and `write_staff_turn` already refuses to answer a post twice.
- **Scale.** The minute's read starts from the few personas online. A tag is found in a small table written with the post, never by
  scanning posts. Calls are bounded by the visit limits and the budget, whatever the number of players.
- **Releases.** No setting changes shape: the limits and the budget already allow the new numbers, `pace` and `ignores` are in
  persona files, and overtime's numbers are the engine's. An instance whose `pool` row an admin tuned takes each new number
  where it still holds the old one.

## 8. Before it ships

How often the light tier passes is not known, and a persona that snubs everyone, or nobody, is not this design. So the
personas' `ignores` lines are tried on saved posts before the last PR, and the owner reads the results. It costs cents.

## 9. Open

- A persona who is not online coming online because it was called. Left out: the owner asked about the online window.
- Staff summoning each other. Still the daily pick's, under the staff loop's back-off.
