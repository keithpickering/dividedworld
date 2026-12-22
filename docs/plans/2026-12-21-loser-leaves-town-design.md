Record, written 2026-12-21.

# Loser Leaves Town, brought up to date: design

The owner asked for Loser Leaves Town to be built. Its design (`docs/plans/2026-11-13-loser-leaves-town-design.md`) and
plan (`docs/plans/2026-11-13-loser-leaves-town-plan.md`) were merged on 2026-11-13 and never built. The game in that
design stands, and this record does not restate its reasons. The plan is superseded, whole, by
`docs/plans/2026-12-21-loser-leaves-town-plan.md`. Both old files are left as written.

This record holds what was checked against `main` (commit `fe555825`; the one merge since, #2211, touches none of it), what changed, and four choices newer code
forces. Those four were put to the owner on 2026-12-21 with a recommendation each, through the coordinating session, and
the owner agreed to all four recommendations the same day. The plan is written on them.

## 1. The game, as settled

- A Salty, legendary Move, played from any post on the character that wrote it. The character that plays it and the
  character it lands on are matched for one settlement window, the first full one after the next settlement.
- At the settlement that closes the window, whichever settled lower is banned for 3 days. A tie bans both. What is
  compared is each character's whole sum of ledger entries in that settlement: a character with none settled at zero,
  and a negative sum loses to zero.
- The target has no say, and there is no handicap.
- The ban is off the ladder: the warn bar does not move, and the ban never makes a later ban longer or leads to a
  permaban. Bans overlap, and the later end holds.
- A character is in one match at a time and rests for 7 days after its window closes, on either side.
- A character cannot be matched with itself. A banned character and a staff character can be neither side. A match
  between two of a player's own characters is allowed and never checked. A retired character is treated as any other.
- The match is public on both characters from the moment it lands. Nothing shows who is ahead.
- The ban can be appealed once. An overturned ban does not ban the winner. An admin's end of the play before the window
  closes means nothing is compared, nobody is banned and neither side rests.

## 2. What was checked

### Already done since November

| What | Where it stands |
|---|---|
| An Unban | Ultra Happy Heart ends every running ban on a character, whatever laid it (`ban_ends` and `ban_lifts`, `supabase/migrations/0361_hearts_falls_tattles.sql`). It is a third way out of this ban, which the old design wanted and could not name. |
| Overlapping bans | `banned_until` takes the latest end over every running ban, each read through its appeal and its lift. |
| BANNED on the postbit, the HUD and the roster | Each reads `banned_until`, so this ban shows with no change. |
| Off Day's window | `scored_as_window` answers the window's two times, or the refusal's words. The old plan worked them out again in the cast. |
| One card to a folder | A card is its rules file, its test, its folder of art and words, and one line in each of two sorted lists. The Vending Machine hides an uncommon or rarer card by rule, so there is no slot to write. |

Still open: an admin's reversal of a ban is issue #315, as it was. A comment there says what it must read (the plan's
last task).

### Stale

- **Every function the old plan named but four has been replaced since.** Its table of latest definitions is wrong
  throughout, and its one migration would have undone six weeks of changes. Each new task takes the newest text from a
  replayed database, not from a list.
- **"Off the ladder" has more readers.** The bar is now summed by `live_infractions`; `my_infractions` answers when
  each infraction's bar was emptied; the fake backend has its own bar. All of them, with `punishment_running` and
  `infract`, must leave this ban out.
- **`infract` is no longer the only thing a ban sets off.** A ban writes an alert and owes an entry in the season's
  Banlist (`bans_owed`). A ban written any other way writes neither unless it is told to.
- **The places the old plan put its words are gone.** There is no ban notice in a thread, and the postbit says "BANNED
  until" and a date, never a reason. The match is said by the card's mark and its Lens row on both postbits; the result
  is said by the Banlist, the log and the alert. The postbit does not change.
- **The card's words.** `CardUi` lost `describe` and `hint` and gained `effect`, `lasts`, `max` and `landsOn`, and every
  card's words follow `specs/player-copy.md`.
- **The appeal assumes a post.** A ban's appeal whose post cannot be read is refunded, never judged. This ban punishes
  no post.
- **Three places say a ban came from the warn bar**, which is false of this one: the ban's log row, its alert, and the
  Boss's prompt on appeal.
- **The lock order is stated now** (the post, then the visit, then the character), and a play on a character holds only
  its target's row. A match needs both rows, in id order, or two crossing plays both land.

### In conflict with something newer

The four choices of section 3, and one more that needs no choice: **a veiled setter.** Anonymous hides who wrote a post
behind a stand-in, and a card its writer had set face down there springs under the stand-in too. This card marks both
characters' postbits, so springing there would name the hidden writer. So a face-down one stays set while the post it
is on is veiled, as any Move that cannot land stays set.

## 3. The four choices

The owner chose A in each. The others are kept as what was weighed.

**1. The Banlist.** Since 2026-11-28 every ban has an entry in its season's Banlist thread, by the Mod whose infraction
filled the bar, and the ban's appeal ruling replies under it. This ban has no infraction and no Mod.
- **A (chosen).** The staff member who would hear its appeal posts it, normally the Boss: a line of fact built by
  code, and a line in their own voice, written as every other entry's is. If the line fails, the line of fact stands
  alone.
- **B.** The same poster, with the line of fact alone and no model call.
- **C.** No entry, and the appeal ruling is posted nowhere. The match's result would then have no public words at all.

**2. Face down.** The old plan let the card be set face down, which a session decided and the owner's design never
mentioned. The cards that act on points and bans have since been made face up only.
- **A (chosen).** It can be set face down, as Off Day can: whoever quotes the post is matched with the setter. It
  acts at a settlement a day or more later, so nobody is banned by a quote on the spot.
- **B.** Face up only. The player always picks the opponent.

**3. Ultra Happy Heart's words.** Its text says the ban "still counts toward the length of their next ban this season",
which is false of a ban that never counts.
- **A (chosen).** "Ends a character's ban at once. A ban from a full warn bar still counts toward the length of
  their next ban this season."
- **B.** The owner's own words.

**4. A mask waiting in the Pound.** It earns nothing, so it settles at zero and nearly always loses.
- **A (chosen).** The card cannot be played on one, in plain words. A mask matched before it was given up is still
  decided, and its ban goes with it, as the Pound's design has everything in play run its course.
- **B.** It can be played on one like any other character.

## 4. Decided in this refresh

These follow from newer code and change nothing the owner settled.

- **The ban names its play, and carries the card, both characters and both sums** (`play_act` and `duel` on the ban
  Act). Every reader words it from the ban alone. Weighed: a reader joining the settlement's record, which most readers
  of a ban have no reason to know.
- **The engine's piece keeps the name duel**, with two numbers in the card's rules (`banDays`, `restDays`). Players
  never read the word.
- **The appeal shows the Boss no post.** The two facts that decided the ban are the two sums, and the post the card was
  played from is not what is punished. The ruling's thread place still reads "the ban from #12 in ...", linking that
  post. Weighed: handing over that post, which reads to a model as the offense.
- **One bad match never blocks a settlement.** Each is decided in a block of its own; one that fails writes no ban and a
  warning, and the settlement stands. A settlement that rolled back would try again forever and stop every score.
- **No flag.** Nothing reaches the new code until a card with a duel is in the instance's list, and the last PR adds it.
  A flag beside that would guard nothing.
- **Twelve PRs, one task each.** The four SQL pieces that must follow one another do; the art waits on nothing.

Weighed and left: an alert to the winner (their log says it, and the owner's design asks for the log); a win and loss
record on the profile (not asked for, open in the old design).

## 5. The Pound

`docs/plans/2026-11-21-the-pound-design.md` is being refreshed by another session at the same time. This plan's SQL goes
first and the Pound's follows it, so the work where the two touch is the Pound's plan's:

- **The same functions.** Both replace `apply_settlement`, `place_cast`, `spring_facts`, `infract`, `reverse_card`,
  `seed_instance`, `card_kinds_problem`, `log_page`, `my_bans` and `my_infractions`. The Pound's build takes the newest
  text of each.
- **Who may read what.** The Pound changes "the caller owns the character" to "the caller held it then" for history. Its
  list of owner reads gains `my_duels`, by the settlement's time, and the new columns of `my_bans`, by the ban's.
- **Playing it on a waiting mask** (choice 4). The Pound's plan adds the refusal, since no mask can wait before it.
- **Given up in a match.** The match is decided as if nothing happened, and the ban goes with the mask to whoever adopts
  it. Both sums are the character's, whoever held it, so a change of hands mid-window changes nothing.
- **Set face down by a mask given up since.** The Pound has a waiting setter's cards stay set, as a retired one's do.
  That covers this card. One set by anyone does not spring on a waiting mask either, as a cast would not land.

## 6. Open

- The art's subject, a battered suitcase at a town-limits sign, is approved by eye in its own PR.
- The numbers (3 days, 7 days) are starting numbers, for the first season's review.
