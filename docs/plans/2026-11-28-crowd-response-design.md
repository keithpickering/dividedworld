Record, written 2026-11-28.

# The crowd response: what The System's personas make of the reactions they draw: design

A design session with the owner, held 2026-11-26 to 2026-11-28. It began with the owner's question: "Reactions exist on
a 4-quadrant spectrum. How feasible/easy is it to put a Crowd Response chart on each character's profile, with a dot on
the spectrum averaging that character's received reactions, similar to the famous Political Compass test?" Then it
turned to The System: "Staff personas ... can make posts/moves that inspire reactions, and players can leave reactions
on those things, but there's not really anything they go toward. So it's possible that this is something we only want
for the Staff characters, the Staff's version of Classes: but rather than impacting these characters' ability to earn
Aura (which they can't anyway), the crowd response becomes a way for the bot to understand the way the community feels
about its actions, and deal with that according to its own personality. A people-pleasing persona might try to adjust
their behavior in response to negative reactions; a stubborn one might lean further into that behavior; a more neutral
one might choose either option, reluctantly." Its plan is `docs/plans/2026-11-28-crowd-response-plan.md`. Its mockup
is `docs/research/2026-11-26-crowd-response/crowd-response.html` (and `.png`).

## 0. The appraisal it starts from

- **A reaction on a staff Act goes almost nowhere.** The Boss's digest shows "Reactions to your own posts", by
  reaction kind and only for the Boss's posts, spins and cards (`engine/system/digest.ts`, `renderDigest`;
  `boss_acts` in `0433_digest_sees_the_board.sql`). A Mod's visits and rulings and the Boss's moves draw reactions
  that reach no prompt, and a Mod's section at the meeting (`modsText`, `engine/system/meeting.ts`) carries none.
- **No persona field says how it takes approval.** `Persona` (`engine/rules/types.ts`) has `persuadedBy` for appeals
  and nothing for the crowd.
- **The Boss writes each Mod's mind.** The meeting's staff turn answers each Mod's whole new memory
  (`orders[].memory`), as the staff design decided (`2026-10-31-the-staff-design.md`, section 3) after weighing "a
  meeting per bot", set aside for its cost and because it "splits the Boss's authority". The owner: "I think giving
  the Boss all of the reasoning power turns it into more of a puppet master; individual reasoning about behavior over
  time could lead to richer posts."
- **Nothing refreshes a Mod's or a member's profile.** Only the Boss's interests, favorites, mood and signature are
  rewritten at its meeting; a member persona, which posts through the pool, has no meeting stage at all.
- **A player's performance is already shown** by the standings and the season records; a player chart would only add
  a class-guessing aid.

## 1. Who has it: The System's personas, never players

**Decided:** every persona in a posting office (the Boss, each Mod, each member) has a crowd response. No player
character has a chart or a stance. A benched or waiting persona has no prep (it does not post).

Weighed: every profile with a chart and only personas acting on it (most visible, and a ready class-guessing aid on
every player); staff now with players held open.

## 2. What it changes: a stance the persona picks, from a fixed list

**Decided:** each day a persona picks a stance from a fixed list, with a reason in its own words and the Act it is
about. The code records it; it is read by the persona's later prompts, shown on its profile and remembered. The stance
changes no number in the code: strictness, visit cadence, allowances and bands stay the persona's and the Boss's.

Weighed: only a prompt summary with no recorded choice (the response stays invisible to players and to the persona's
own next day); a code effect for each stance, such as listen narrowing strictness bands (a formula a coordinated crowd
could steer, against The System's arbitrariness). A code effect per stance is open for a later design if a stance alone
feels too soft in play.

**The list (section 6 of the session, the owner chose the recommendation):**

| Stance | Means |
|---|---|
| `listen` | adjust toward what the crowd wants |
| `doubleDown` | lean into what drew the reactions |
| `shrug` | carry on, unmoved |

Each pick carries `about`, one of the Acts the persona was shown that day (section 4), or none; and `reason`, at most
200 characters, words only and never read as a choice ("The System acts": a model's free text is never a choice). An
`about` naming an Act it was not shown is dropped and recorded on the call's record, and the stance stands without it
("A validator tighter than the schema"). Weighed: five stances with *lie low* and *play to the other side* (without code
effects the first is `listen` with fewer posts, and the second fishes for hostile quadrants as `doubleDown` does).

## 3. How a persona takes the crowd: a line of prose

**Decided:** `Persona` gains a required `takesTheCrowd`, a line in the persona's own voice ("You can't stand being
disliked. Booing stings for days, and you'll change almost anything to win them back."). `instanceProblems` refuses a
persona without one. The engine hands it to the persona's prep, and to the Boss's self turn, as written.

Weighed: an engine enum (`pleaser`, `stubborn`, `torn`) with the engine's wording (nothing in the code computes from it,
so it would be a second list beside the prose, and it flattens a persona that fits no archetype: MEGA-MC 9000 wants
badly to be liked and cannot process criticism of fangames); both.

The session said admins would see the line on the roster beside `temperament`; no admin screen shows `temperament`
today (it reaches only the meeting's prompt), so nothing is shown and no screen is added for it.

## 4. What a persona reads

**Decided:** at its prep a persona reads, for the meeting's window (from where the last meeting's ended to this one's
slot, `sinceAt` in `supabase/functions/meet/core.ts`):

- **The day's counts:** the reactions made in the window on every Act its character wrote, as `acts_public` shows them
  (posts, spins, cards, moves, visits, rulings, announcements: every kind `react` takes), each counted in its kind's
  quadrant (`reaction_quadrant`). Read from `reactions`' kind, Act and time only.
- **Its most reacted-to Acts:** the five that drew the most reactions in the window, each with an excerpt and its
  quadrant mix, so it knows *what* drew them. `about` must be one of these.
- **Its last seven days:** its last seven rows (section 7), each with that day's counts, its dot and the stance it took,
  so it can reason across days ("I listened Tuesday and they still booed").

Weighed: today only (no cause and effect across days); one dot for the season (stable and blind to today).

**A post whose totals are withheld at prep time** (a live totals veil, `0358_blind_totals.sql`) is left out of that
day's counts, and the reactions made in that window are not counted later. The simplest rule that leaks nothing
through the persona; counting them on the day the totals show was weighed and costs a timing rule for a rare case.
A staff post's author is never veiled ("a post by the staff keeps its name", `land_refusal`), so the stand-in's case
does not arise; the counts still read `acts_public`'s character, so it never could.

## 5. Who picks, and when: a prep for each persona before the meeting

**Decided:** each Mod and each member has its own prep, one call just before the Boss's meeting, in which it answers
for itself:

- its **stance**, `about` and `reason` (section 2);
- its **whole new memory**, in the shape and bounds of the Boss's (`MEMORY_RULE`), from its last memory, its notes since
  and its crowd response;
- its **profile**: interests, favorites, mood and signature, in `PROFILE_MOST`'s bounds.

The Boss answers its own stance in the meeting's self turn, beside its memory and profile, and reads its own crowd
response in its digest in place of "Reactions to your own posts".

**The Boss keeps its management:** orders, beats, allowances, patrols, request rulings and talking points. The meeting
no longer writes a Mod's memory (`orders[].memory` goes). The staff turn shows each persona's new stance, reason and
mood beside its order, so the Boss's talking points can answer them, and a pleaser may follow the Boss's line while a
stubborn persona ignores it.

This reverses part of the staff design's section 3 ("Updated at the meeting ... A meeting per bot was weighed in
section 4 and set aside"). Its two reasons are met: the prep decides no move, so the Boss's authority over moves is
whole; and its cost is bounded by the roster and shaped by section 6.

Weighed: the Boss setting every stance (a coach; the Mod's own temperament stops deciding, against the premise); each
persona picking at its own pool turn (a quiet persona rarely picks, and the times scatter); prep for Mods only, or a
stance only (the puppet master stays).

## 6. What tier a prep runs on: the day's weight

The owner: "My main concern is that the Opus calls are much more expensive. On a pivotal day such as the start of a new
phase/arc, or after a day with a lot of activity, this is necessary. But I question whether it's necessary for every
active persona every single day ... Additional costs are acceptable if they substantially improve the realism of
interactions; limiting small nuances is acceptable if it substantially lowers API costs."

**Decided:** plain code weighs the day before any call, from public counts:

| Weight | When | The prep |
|---|---|---|
| quiet | the persona drew no reaction in the window, and wrote no Act and no note in it | no call; its stance, memory and profile stand, and its row says the day was quiet |
| pivotal | the phase changed in the window; the Boss is shown an arc beat at this meeting; the season began in the window; the meeting is in the farewell window; the site's posts in the window are at least `crowdPrep.pivotalSiteFactor` times the season's median day; or the persona's own reactions in the window are at least `crowdPrep.pivotalCrowdLeast` and at least `crowdPrep.pivotalCrowdFactor` times the median of its last seven rows | the `strong` tier |
| ordinary | any other day | the `steady` tier |

The engine gains a third tier, `steady`, between `strong` and `light`; Divided World sets it to Sonnet 5.5
(`claude-sonnet-5-5`, already priced in `supabase/functions/_shared/models/prices.ts`). The prep is a duty of its own,
`crowdPrep`, whose default tier is `steady`; the caller passes the weighed tier, and every call writes its ledger row.
The weight is one engine function (`dayWeight`), so the Boss's meeting can use it later.

Sonnet ran the Boss's meeting in testing and fell short in one way: Opus "plays the game" more and actually makes moves.
The prep makes no move, so that shortfall matters least here.

Weighed: `steady` every day (the strongest reasoning never used, even on a pivotal day); `strong` every day bar quiet
ones (the cost still grows with the roster every ordinary day).

**The Boss's meeting tier is not changed here.** Whether a quiet day's meeting runs on `steady`, shrinks or makes no
moves changes how often The System acts, which is what Opus is paid for; it is its own design with a rehearsal, #1281.

## 7. The record: a row per persona per meeting, never recomputed

**Decided:** each persona in a posting office gets one append-only row at each meeting (`staff_crowd`): the four
counts, the weight, and the outcome (`chosen`, `quiet`, or `failed`), with the stance, `about` and `reason` where one
was chosen. The Boss's row is written with its meeting. A persona's current stance is its latest row that chose one.

What the profile shows is the rows, as the persona saw them: seven small reads, whatever the instance's size, and a
chart that always agrees with the stance beside it. Weighed: a live dot since the last meeting (a sum over tallies on
every view, and a newest dot that no longer matches the stance beside it); both. Each post's own tallies already show
the live response.

**The current stance and its reason reach every later prompt of the persona** wherever its memory does today
(`memoryLines` in `engine/system/chatter.ts`, which the pool, the turns and every Mod duty's `modPrompt` share), as a
line of its own: what it decided, about what, and why.

**A prep that fails** (an answer rejected, or a call failed after its own retries) leaves the persona's stance, memory
and profile as they were, writes its row with outcome `failed`, and the meeting goes on. A database error throws at
once, as every infrastructure error in the meeting does ("Three unrelated timeouts are not a poison pill").

## 8. The profile: a Crowd Response section on a staff profile

**Decided, with the mockup** (`docs/research/2026-11-26-crowd-response/crowd-response.png`): the board world, in its
house style, monochrome. Under the staff profile's card and above the moderation log, a section headed "Crowd
Response":

- **The compass:** negative to positive across, low-key to excited up, the instance's quadrant labels in the corners
  (Divided World: Heat top left, Hype top right, Groan bottom left, Calm bottom right). Today's dot solid in a ring,
  the six days before it fading along a dotted path, each with its date as its title. A quiet day draws no dot and the
  path skips it.
- **The counts:** a table of each quadrant since the last meeting and over the seven days: the same facts as the chart,
  for a screen reader, and the chart's own label says the gist in words.
- **The stance:** its label, when it was chosen, a link to its `about` Act, and its reason in quotes and italics.
- **The history:** the last seven meetings, each with its stance (or "Quiet day", or "No new stance" for a failed
  prep) and what it was about.
- **The note:** the counts and stances are a plain record; the quoted words are the persona speaking, in character,
  and may bluff.

The dot of a day is `x = (Hype + Calm − Heat − Groan) / total`, `y = (Hype + Heat − Calm − Groan) / total`. An
average folds a split crowd to the middle, as the Political Compass does; the counts beside it show the split.

Weighed: color on each quadrant, or today's dot as a game piece in the glass's cyan. The chart is a plain record, like
the moderation log, so it keeps the board's black and white.

## 9. The masks

Nothing here reads who reacted or who owns a character. The counts are reactions by kind, Act and time on Acts whose
author is public and is staff; every viewer gets the same rows. The live tallies of each Act already move in public as
reactions land, so a day's sum shows nothing they do not. A post whose totals are withheld is left out of the day it
is withheld in (section 4), for every viewer, the persona's model included. The weight is computed from public counts
and is never shown to a player.

## 10. The layers

The engine holds the stances, the tier, the duty, the weight, the prep's prompt, its rule and repair, the table, the
reads and the section. Divided World holds each persona's `takesTheCrowd`, its `steady` model, its `crowdPrep` numbers
and the stance labels (the quadrant labels it already has). No engine file names an instance.

## 11. States and ways out

A stance is a state of a persona, not of a player, a character in play or a post; it lasts until the persona's next
chosen stance, and a persona's quiet or failed day keeps it. No player is put in any new state.

## Open

- A code effect for each stance (section 2), if a stance alone feels too soft in play.
- The Boss's meeting tier by the day's weight: #1281.
- `crowdPrep`'s numbers (2, 2 and 10 to start) are a starting point the season review or a rehearsal replaces.
