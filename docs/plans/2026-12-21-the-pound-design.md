Record, written 2026-12-21.

# The Pound, brought up to date: giving up a mask, and adopting one

This design and its plan (`docs/plans/2026-12-21-the-pound-plan.md`) supersede `docs/plans/2026-11-21-the-pound-design.md`
and `docs/plans/2026-11-21-the-pound-plan.md`, which were merged and never built. The old pair stays as written. The
game the owner settled there is kept whole; section 1 restates it so that a build needs this file alone. What changed is
how it is built, because the code and the working rules moved on for a month. Where newer code forced a choice the old
design does not answer, it is a question in section 8, and the plan is written on its recommendation until the owner
answers.

No product code was changed by the session that wrote this.

## 0. What was checked against main

Main at `fe5558251`, with migrations 0001 to 0503 replayed on a local Postgres and every function and view read from
that database, and the branch of PR #1978 (one account per person).

**Nothing of the old plan is built.** No `character_owners`, no waiting state, no `adoption` duty, no Pound page.
`characters.owner` is still never updated by any function.

**Stale or wrong now, by the old plan's tasks:**

| Old task | What no longer holds |
|---|---|
| The whole plan | One PR of ten tasks. Plans now land in small PRs, dark behind a flag, with a `Boundary:`, a `Spec:` and an acceptance pack. |
| 1, settings and duty | Settings are now held twice, by `engine/rules/instance.ts` and by `settings_held` in the database (the Trading Post's `trading` group is the pattern). There are 16 duties, each with a tier, and every instance and test world must assign each one. |
| 2, ownership | Its list of owner reads is a month old. Reads added since: polls, veils, surfaces, drives, presents, trophies and gear, apologies, conduct and its reports, random events, the alerts, the first-load documents, the log as one staged read. `held_by` alone would scan at a busy instance: a view needs a player's stretches as a set. |
| 3, the waiting state | `create_character` debuts a character at once. An announced Turn is posted at once and can no longer be withdrawn (0435), so "a Turn not yet landed is withdrawn" would leave a false public statement (question 1). `characters_within_cap` fires only on an insert. |
| 4, letters | The old `close_file` took a letter's number, read after set-aside letters were taken out, so a roster that filled during the call would have shifted the numbers and placed the mask with the wrong player. It takes the letter's id here. |
| 5, settlement | `settle.ts` has since gained crowd pay, the crowd floor, sparks and debates, cushions, rides and skims, held votes, the reveal perk and scored-as plays, each reading a character's one player. `apply_settlement` refuses an entry whose character's owner has changed since the window ended. The ledger's key holds one row for each mask and reason in a settlement, so two players of one mask in one window cannot be written. |
| 6, the call | Appeals are heard at once now, so the old model for the run is gone; `supabase/functions/staff/banlist.ts` is the pattern. `staff_call_records` needs exactly one cause, an Act or a patrol. A rejected answer is a named `dropped` predicate, not a throw. |
| 7, the data layer | Every write goes through `engine/rules/actions.ts` and the `act` function. |
| 8, the glass | My characters is a carousel with one panel. Forms, dialogs, the log's lines and its page were all rebuilt. |
| 9, the board | Rankings is a tab of the glass's season page, so "beside Rankings' link" no longer names a place (question 4). Announcements are full glass bands, so "as announce Acts show" no longer means a line (question 5). |
| 10, the round trip | The export's held list, the cold-read budget, the default-deny test and the list of reads the web may make each need their entries. |

**Still true:** the promos and Banlist threads are the pattern for a season's Pound thread; a trap set by a retired mask
springs nothing; the Turn's cooldown runs from the latest class row; staff characters have no owner.

## 1. The game, as settled on 2026-11-21

Each of these is the owner's; the old design holds the alternatives weighed.

- **Giving up.** A player gives up a mask of their own from My characters, after a plain confirmation. It has debuted
  and is neither retired nor already waiting; a banned or warned mask may go, baggage and all. Its slot is free at once.
  Its `give_up` Act is posted in the season's Pound thread. Its worn gear goes back to its player, its presence clears,
  and its class is cleared for whoever has it next.
- **Waiting.** It makes no Act, though its player may still wash its posts. It earns nothing. Bans, warnings, appeals and
  cards on it run their course. Its traps sleep, and wake for the adopter. An admin may still retire it.
- **Taking it back.** The old player reclaims it, free and at once, while no file is open and a slot is free, with the
  class it had. Asked while a file is open, the reclaim waits, and lands only if nobody is chosen and a slot is free.
- **Letters.** The first letter opens a file for 24 hours. A letter costs 0.50 and is kept win or lose; it comes back
  only when no ruling comes or the letter is set aside. One a player to a file, eight to a file; the writer needs a free
  slot when they write and when the file closes. The old player may write too. A letter is the account's and is no Act.
- **The agency.** A staff character the instance supplies, or the season's Boss where it supplies none. It reads the
  mask's public record and the numbered letters, and rules `nobody` or one letter, with a line of at most 280 characters.
- **The adoption.** The `placement` Act is the agency's and names no player. The mask becomes the letter writer's, with
  the class chosen in the letter, which starts that instant and is told to nobody but them. They may change whatever a
  creator could.
- **Ownership over time.** Each player keeps their own stretch of a mask's private history, and only that.
- **Where it shows.** A Pound thread each season on the staff's board; the Pound page, which lists waiting masks and
  whether a file is open, full, and when it closes, and never how many letters, who wrote them or who gave the mask up;
  the letter form on the glass; My characters; a mark in Rankings; plain lines in the log.
- **Two accounts of one player** passing a mask between them stay out of scope. PR #1978 takes that subject up.

## 2. A mask has one player in any window

This is the largest change to the build. The old plan scored each stretch of a window for the player who held the mask
in it. The ledger cannot write that (one row for each mask and reason in a settlement), and several of the settlement's
newer parts read one player for a mask.

**Decided: a mask is never placed until the window it was given up in has settled.** `files_due` leaves a file out until
a settlement has ended after the give-up. A file lasts a day and a window lasts a day, so this holds nothing up in the
ordinary case; with longer windows a ruling waits for the settlement, and the page says the file has closed and the
ruling is on its way. A reclaim returns the mask to the same player, so it needs no such wait.

So in any one window a mask is played by one player, plus time away. `settle.ts` keeps one `player` for each character
(who holds it at the window's end) and gains two facts: who held it `before`, for judging old posts and reactions, and
when it was `away`. Everything else in the settlement stays as it is.

Weighed: a ledger keyed by player as well (a change to a table every settlement, share and log line reads, to serve a
case that can be ruled out); settling the old player's stretch on its own at the give-up (a second kind of settlement).

**What the settlement then does:**

- A mask earns nothing for the time it was away, and no class is scored in it.
- A vote is a player's own, and never counts, when they held the reacted Act's mask when the Act was made or when they
  reacted. So neither the old player nor the adopter scores on what the other wrote.
- A reaction left on a waiting mask's Act while it waits is no vote for the mask, then or ever, so nothing is paid later
  and nothing is taken back that was never paid. Its reactor's crowd pay counts it as usual.
- A share another player's card would have paid a mask that was away when the vote landed is paid to nobody.
- What a mask gave (a vote it holds, an early call) counts for its class only while the player who gave it holds it.
- After an adoption, the votes that land on the mask's old posts pay the adopter, and so do the take-backs. That is the
  baggage.

## 3. Who reads what of a mask's past

`character_owners` holds who held a mask from when. The first holder's row starts at the beginning of time, so a mask
that never moved reads exactly as it does today.

- `held_by(character, account, at)` answers one row's question.
- `stretches_of(account)` returns the account's stretches as a set, found by an index on the account. A `my_` view joins
  it once, so its cost follows the player's own masks and not the instance's.

Each place that reads a mask's owner is one of three kinds. The plan's tasks list them.

- **Now:** a write, an act through the mask, a current state. It keeps `characters.owner`.
- **Then:** a private row with its own moment. It asks who held the mask at that moment.
- **The payer:** money or a card that comes back goes to the account it came from, whoever holds the mask.

**Moderation follows the writer, not the mask.** `conduct_author` answers the mask's owner now. Unchanged, an adopter
could be warned, or barred, for a post the old player wrote. It asks who held the mask when that version was written, and
so does each decision on it. PR #1978's check of who feeds whose votes does the same.

**A trap's spring alerts the player whose card it is.** The old design says so. The code alerts the setter mask's owner,
which was the same account until now.

A new guard, `tools/check-owner-reads.mjs`, holds each migration's owner reads to a declared list, so a private read
added later cannot forget the question.

## 4. The masks

A change of owner must not show in anything public. What a stranger can see at each step, and what it is computed from:

| Step | What anyone can see | Computed from |
|---|---|---|
| Give-up | The Act; the mask on the Pound page; its gear off; its name gone from who is online | The Act alone |
| A file opens | That a file is open, and when it closes | That a letter exists; whose is never said |
| A file fills | That it is full | The number of letters, at the most a file may hold and at no other count |
| The file closes with no ruling | The file is gone from the page | The same whether the call failed, The System was off, or every letter was set aside |
| Nobody is placed | The Act and its line | The model's answer |
| A placement | The Act and its line; the mask leaves the page; its revealed class no longer shows (question 2) | The Act alone |
| After | The mask posts again | What its new player does |

- **Refusals** read the caller's own rows (their slots, their letter, whether the mask is theirs) or public ones. A
  letter for one's own given-up mask is taken like any other, and says nothing about it.
- **The agency's line cannot quote a letter.** A player who saw their own words in a public line would know they were
  read; a stranger who knew a friend's phrases would know who had asked. The prompt says not to, and the code holds it:
  a line that shares five words in a row with a letter, or names a character a letter names, is replaced with the
  instance's stock line for that ruling.
- **The prompt** holds the public record and the letters, numbered by their random ids. It holds no account, no class a
  writer chose, no reactor and no count of anyone's masks. It says that a letter's claims about who anyone is prove
  nothing and are never repeated.
- **Private settings do not cross.** A mask hidden from "who is online" by its old player starts visible for its adopter,
  who sets their own; until they act it is listed nowhere.
- **Live events.** Only the three public Acts are broadcast. Alerts go on the account's own topic.
- **The estimate** names nobody but its caller, as today; an earlier holder is a keyed name, as every other player is.
- **Timing.** A placement lands when the staff run acts, on its schedule. That a mask was given up the hour a new one
  appeared is a clue made of public Acts, which the game does not hide.

## 5. Ways out

| State | Its way out |
|---|---|
| A waiting mask | Its player takes it back in My characters, while no file is open and a slot is free; or it is adopted; or an admin retires it. It may wait for good, and traps no one: the slot is free. |
| A roster that has filled since | Giving up another mask frees a slot. The reclaim's refusal says so. |
| An announced Turn on a waiting mask | It lands at the next settlement (question 1). |
| An open file | It closes at its time. The next staff run rules, once the give-up's window has settled. |
| A file not ruled | After `pound.staleHours` it closes unruled, every letter's price comes back, and the mask waits again. |
| A file over the day's allowance | Ruled the next day, or closed as above. |
| A chosen writer whose roster filled during the call | Nothing is closed. The next run sets that letter aside, refunds it and rules on the rest. |
| A reclaim waiting on a file | It lands or is dropped when the file closes, and the player's log and an alert say which. |
| A mask retired while its file is open | The file closes unruled and every price comes back. |
| The System switched off | No letter is taken. A file that comes due closes unruled and refunds. |

## 6. The layers, the flag and the cuts

**Engine:** the waiting state, files and letters, ownership over time, the duty with its prompt and repair, the
settlement, the screens and the log. **Instance:** `SystemContent.agency` (its key, name, self-prompt and stock lines),
the `adoption` duty's assignee, the `pound` settings, the Pound thread's title, and the Guide's words. The interfaces
that carry them in are `SystemContent`, `Settings` and `copy`. No engine file names Divided World or its agency.

**One flag, `the-pound`.** It covers the controls in My characters, the letter form, the Pound page and the menu's grouping, the
Rankings mark, the seed's agency character and the staff run's new job. On the server the functions carry no grant until
the last PR, so no deployed instance can put a mask in the Pound before then.

**The cuts.** Ownership over time, the settlement's facts and the settings land first; each stands alone and changes
nothing for a mask that has never moved. The waiting state and its reclaim land in one PR, and letters with their ruling,
their refund and the reclaim that waits on them in the next, so no PR holds a state without its way out. On the screens,
giving up and taking back land together. The dev server therefore never shows a mask that cannot be taken back.

**Release order.** `pound` is a new settings group, and an old function drops a group it does not know, so one release
is enough. A migration lands before its seed, and a missing `pound` row reads as the engine's defaults until the seed
writes it. The new alerts reuse the kind `ruling` with new subjects, so no closed list of kinds grows.

**At a busy instance.** A stretch read is keyed by account. The Pound page is paged. A file costs one light call, under a
daily allowance. The settlement gains a lookup for each reaction and scans nothing. The files that are due are read
through a partial index over open files.

## 7. Where it touches other work

- **Loser Leaves Town** (`docs/plans/2026-12-21-loser-leaves-town-design.md`, section 5, on main since #2243). It
  builds its SQL first; the Pound's PRs that hold SQL follow it.
  - Both re-declare `apply_settlement`, `place_cast`, `spring_facts`, `infract`, `reverse_card`, `seed_instance`,
    `card_kinds_problem`, `log_page`, `my_bans`, `my_infractions` and the constraints on `acts`. Each Pound task takes the
    newest text on main when it is built.
  - The card cannot be played on a mask waiting in the Pound. It is refused in plain words, since a waiting mask earns
    nothing and would nearly always lose. That was the owner's answer. A copy set
    face down does not spring on one either.
  - A mask already matched when it is given up is still decided, and any ban goes with it as baggage. Both sums are the
    character's, whoever held it.
  - Its `my_duels`, and the columns it adds to `my_bans`, are among the reads that follow a player's own stretch.
- **PR #1978, one account per person** (expected first). Its migrations are 0504 and 0505.
  - `flag_vote_feeding` reads the author as the owner now. It must ask who held the mask when the post was made, or a
    new adopter is flagged for votes the old player drew. The plan's Task 4 changes it, and does so whichever lands first.
  - A writer barred at the door before a file closes has their letter set aside and refunded.
  - Its links page lists each account's characters as they are now, which stays right.
  - No link signal is added for an adoption between two accounts. That is a default, for the owner to change.
- **PR #1494, character bios.** A bio is the mask's, so it goes with the mask, and the adopter may rewrite it.

## 8. Questions for the owner

Sent to the coordinating session on 2026-12-21. The plan is written on the recommendations, marked A.

1. **An announced Turn, then a give-up.** The old design withdraws a Turn that has not landed. An announced one is now
   already public. **A (recommended):** a silent Turn is withdrawn; an announced one stands and lands at the next
   settlement while the mask waits, a reclaim returns the class it landed on, and an adoption still brings the adopter's
   own. B: the give-up is refused until it lands, and says when. C: it is withdrawn, and the announcement stays false.
2. **A revealed class, after an adoption.** Only an announced Turn clears a shown class today. **A (recommended):** a
   placement clears it as well, computed from the public placement alone; the old reveal stays on the public record.
   B: it shows until the adopter reveals or announces a Turn.
3. **Gifts to a drive on a given-up mask's post.** "It earns nothing" and "everything in play runs its course" disagree.
   **A (recommended):** the drive runs its course and pays whoever holds the mask, the old player while it waits. B: it
   pays whoever held the mask when the drive was played. C: the drive closes to gifts at the give-up.
4. **Where the Pound page lives.** Rankings has moved to the glass. **A (recommended):** a board page at `/pound`, in the
   board's current themes, linked from the board index, with the letter form on the glass. B: a glass page.
5. **How the three Acts look in the Pound thread.** Announcements are glass bands now. **A (recommended):** plain lines,
   the placement with the agency's words under it; all three take reactions. B: a band for the placement. C: bands for
   all three.

**Defaults taken, which the owner may change:** the agency is named "The Pound", approved in the last PR with the rest
of the instance's copy; a file unruled for 48 hours refunds (`pound.staleHours`); an adopter may edit the mask's old
posts as its creator could, each edit a new Act with the earlier words kept.

**Answers** (the owner, 2026-12-21, relayed by the coordinating session):

- 1, 2 and 3: A.
- 4: the glass. "creating a character is glass, turning/revealing is glass, equipping gear in the wardrobe is glass -
  since this is a similar character-level act and isn't something that existed in an 03 board, I lean toward glass. It
  would probably need to become a submenu under "my characters" which becomes just "characters"". So the menu's tab is
  Characters, with a strip of two pages, My characters and The Pound, as Market and Guide have. The page keeps the name My
  characters, so the HUD's link, the overlays and the refusals that name it are unchanged, and no copy of Gabe's is
  touched. A signed-out visitor gets the sign-in line, as at `/season`: the old design let anyone see the page, but no
  board page is readable signed out now.
- 5: plain lines for all three. A band is useful to break up a thread when one of these Acts happens inside it, and a
  thread of nothing but bands would be overwhelming.

## 9. A re-debut, after the lift

The owner's idea: a "re-debut" when the new player first posts with the adopted character. The owner said yes to it on
2026-12-21, as an optional last PR. Its plan is `docs/plans/2026-12-21-the-pound-re-debut-plan.md`, apart from the
main one because a plan's flag lifts in its last PR and this follows the lift.

- **What it shows.** The debut band (`docs/plans/2026-12-15-debut-band-design.md`) before the character's first public
  post, spin, reveal or announced Turn after a `placed` placement, where that is a post or a spin. As with a debut,
  whichever comes first is the entrance: a reveal or a Turn plays its own band, and no re-debut follows. A reclaim gives
  none. The first debut's band stays where it is.
- **What it says.** The eyebrow "Re-debut" with the date, and for a screen reader "{name} re-debuts." No class: the
  placement has just cleared the shown one, so the band has none to show. The debut's story and hit are reused as they are.
- **What it is computed from.** The public `placement` and `acts_public`, through `character_entrances`, as the debut is.
  A post under "Whodunnit?" is passed over until its veil ends, by the same rule.
- **What it hints at.** Nothing private. That the character was adopted, and when it next posted, are both public. It
  looks the same when the player who gave it up is the one chosen. It says a new hand may be at work, which the placement
  already said.
- **Its cost.** One PR after the lift: two more columns on that function, the eyebrow, and the thread's
  drawing. No new Act, state, setting or sound.
- **Why.** The placement happens in the Pound's own thread, where few are looking;
  the band puts the return where the character is played.
