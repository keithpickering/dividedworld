Record, written 2026-12-30.

# A lost belt looks lost: design

A design session on #2926. The owner had already decided the two main things on 2026-12-30, from a mockup: a past reign
in the trophy case is a faded, gray picture with its dates (version B), and a lost belt is never offered for, taken for
or drawn on posts. This settles what the issue left open. Its plan is `docs/plans/2026-12-30-lost-belts-plan.md`. It
follows the cosmetics design (`docs/plans/2026-11-04-cosmetics-design.md`, section 4).

The five choices marked **(asked)** went to the owner with the recommendations written here, through the coordinating
session, which relayed on 2026-12-30 that the owner approved all five as written and the leaving out of #2896.

## 1. What a reign is

A belt's reign begins with a standing award and ends when the next standing award of that belt begins, whoever it went
to. That is how `belt_lineage` already works it out, and the case now says the same instant. An award taken back is no
reign: the reign before it has no end again, or ends at the award after it. Two awards at one instant are ordered by
their ids, as every read of them is.

The award's own read, `trophy_item`, carries the end as `ended`: null for a belt held now and for a trophy that is no
belt. `held` is the same fact read the other way, so one probe of the belt's awards answers both, where `held` alone
took one before.

Weighed: reading the end from the lineage the case already fetches. A page of it is 20 reigns, so an old reign of a busy
belt would have no date. Also weighed: storing the end on the award. An award is append-only, and a reversal would have
to change it.

## 2. The case

A past reign keeps its place, newest first, and shows:

- its picture at opacity 0.45 and grayscale 1. Only a picture fades: a belt with no art is drawn as its name, and words
  stay at full strength.
- "champion Oct 18 – Oct 24" where a held belt says "champion since Nov 2".
- no kind's line. **(asked)** Words given with the award itself stay, since they are part of that award: an admin's
  “For the longest feud” is still true of a reign that is over. The server decides it, because the page cannot tell an
  award's own words from its kind's: `line` falls back to the kind's only while the reign has no end.
- no "On posts".

**(asked)** A reign that begins and ends on one day of the reader's says that day once: "champion Oct 18".

**(asked)** A date says its year where that is not the current year, and the year is said once where both dates share
it: "Oct 18 – Oct 24, 2026", "Dec 28, 2026 – Jan 3" read in 2027. The times on posts follow the same rule already. The
held belt's row, who gave an award and the lineage say no year today, and the owner left them as they are, so they are
an issue of their own (#2945).

A character given a belt it already holds (an admin can) has two rows, one ended as the other began, as the lineage has.

## 3. Posts

`trophy_shelf` leaves a lost belt out, chosen or not, so no post draws one whoever reads it, and the postbit's own rule
does the same for a page read before this. `shown` is false for a lost belt, since no post shows it.

A choice saved before the belt was lost stays in `trophies_shown` until the player next saves, and counts for nothing:
no place is used, and nothing says it is there. If a reversal gives the belt back it shows as a held belt does. Weighed:
deleting the row as the belt passes. That adds a write to every award and a race with a save, and the read has to leave
a lost belt out anyway.

`show_trophies` refuses a lost belt: "a belt is shown only while it is held". Only a page opened before this change can
ask it to.

In the wardrobe no belt is a choice, held or lost. **(asked)** It says nothing about a chosen belt that has been lost:
the player's log already says the belt was lost and to whom. The standing note becomes "A belt shows on its own while it
is held, and is not a choice."

## 4. A page already open

**(asked)** A page shows the belt as it was when it was read, for the loser and the winner alike, until its next load.
That is what a belt won does today. Nothing hears an admin's award live, and a live rule for the loser alone would leave
an open thread with no holder.

## 5. #2896 stays out

#2896 is that an open thread's postbit loses its trophies when the page reads that character again. Its cause is that
the live `characters` read carries no shelf. This change touches neither that read nor the thread's `knowAgain`. Fixing
it properly needs a new function a player may call, its access tests, and one more read each time a character is read
live, which is a design of its own. It is not made worse: a shelf that vanishes still comes back on the next load.

## 6. The house rules

- **The layers.** All of it is engine. Divided World's belt is a trophy kind as before, and no interface changes for an
  instance.
- **The masks.** `ended` is the instant the next award of the belt was given, which the lineage and the winner's own
  case already say. Nothing is computed from who plays a character.
- **The ways out.** No state is added. A lost belt can be won again or come back by a reversal.
- **The log.** Unchanged, and still true.
- **Accessibility.** The dates say what the fading says, and the picture keeps its name.
- **Copy.** The Strategy Guide says nothing of belts, so nothing there changes.
- **A busy instance.** One probe of `trophy_awards_by_trophy` for each belt award on a page of at most 100, however long
  the lineage. The shelf probes each of a character's reigns as it does now, and no longer builds an award's whole
  answer to find that it is over.
- **Release order.** The migration lands before the site. Until the site follows, its wardrobe still offers a lost belt,
  and a save that names one is refused in words. The new site on the old database shows a past reign as it does today.
