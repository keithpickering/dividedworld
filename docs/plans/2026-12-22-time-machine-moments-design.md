Record, written 2026-12-22.

# Time Machine goes back to a moment (design)

Time Machine shows a post as it was at an earlier point, for 3 days. As built (`2026-11-21-time-machine-design.md`) it
goes back only to a version of the words. The cards on the post stay as they stand today: a Whoops! the author has
scrubbed stays scrubbed, and a card that has since worn off stays gone. The owner's word is that bringing the mess back
is the point of the card:

> The main appeal of the card is if someone e.g. scrubbed a Whoops or peeled an Autocorrect, you can put it back for
> everyone to see for awhile.

> that's always been the intent of the card and what makes it a "time machine" (rewind to an old state)

This design makes the card do that.

## 1. What is there already

- When a card lands on a post, `take_play_moment` (0072) copies what every other card there had saved, in
  `play_moments` and `play_moment_layers`. "As it landed", in a card's Lens, redraws that moment: each card runs as it ran
  then, a reader can play with it, and nothing they do is saved (`2026-11-16-playable-moments-design.md`).
- What the author cleans is saved in `effect_state`, one row for a play, written over at each save. Between two cards
  landing, no copy is kept.
- A rewind play keeps its point in its payload (`rewind_at`). `rewind_view` answers the words at that point, and the
  client hides the cards played after it (`rewoundOf`).

## 2. What the owner decided

1. **A player picks a moment**: the post as first posted, each edit, and each card landing on it. The alternative was to
   keep today's list of versions and only undo the cleaning.
2. **Cards that have ended since come back, for show.** This replaces decision 1 of the 2026-11-21 design ("it shows the
   past, it does not undo an ending"). Only how they looked returns: nothing they did starts again. The alternative, only
   cards still in force, leaves some moments with pieces missing.
3. **What an admin ended stays gone**, at every moment, so the card cannot undo moderation.
4. **Cleaning a rewound post saves nothing, for anyone.** The author included: they can scrub on their own screen. Their
   real progress is untouched and shows again when the rewind ends.
5. **Whodunnit? and Blind Study** hide the name or the totals again on that post if they were up then. It is for show, as
   everyone has seen both. A Whodunnit? still running is never unmasked, whichever moment is picked.
6. **Unchanged**: the price, the 3 days, the tape look, the freeze on cards up to rare, an admin's power to end it,
   "Return to present", and cards on the author, the thread or the board, which show as they do now.

## 3. The moment

**Which moments are offered.** The post as first posted (its time plus the edit grace), each edit past the grace, and
each face-up card that landed on the post. Left out: a card an admin ended, one a trap caught, one that did not take, a
face-down card (sprung or not), and a rewind card. A moment is offered only where showing it would change the post: a
later version, a later card still showing, a card up then that has ended since, or one whose look has changed since (a
save, a wash or a tag on a wall, a gift to a drive). Oldest first; where there are more than 100, the post as first
posted and the newest.

The server makes the list (`rewind_points`). The client made it before, from the History and the cards the page held, but
a page does not hold a card that has worn off. The server already decided whether a point was good, so the list and the
decision are now one function (CLAUDE.md, "Two lists that must agree are one list").

**What was up at a moment.** Every card in play on the post's own reach that landed at or before it, took, was not caught
or over at once, had not ended by then, and was never ended by an admin. A card back is no part of it, and neither is a
rewind: both are drawn as they are today.

**How each stood then.** The state saved at or before the moment: the card's saved state now if it was saved by then,
else the newest copy taken by then, else none (a card nobody had touched). A copy is taken at each landing already, so a
landing is exact. To make an edit exact too, an edit now copies each state saved since that card's last copy
(`edit_states`). An edit made before this ships has no copy, so a card cleaned between the last landing and that edit
shows as it stood at the landing.

A wall (Graffiti) and a drive (Jimmy Wails) save nothing: their strokes, washes and gifts are Acts, so the wall and the
wall of donors are computed as of the moment.

**When it is worked out.** Once, as the rewind lands, inside the cast's transaction and under its lock on the post. The
result is kept with the play (`rewind_layers`), append-only. The alternatives were to work it out at every page view,
which costs a busy instance the same work for each reader (a wall's replay most of all), or to keep every save of every
card, which grows with free scrubbing. What can still change after the cast is read live: a card an admin ends during the
rewind leaves the picture, and a version an admin hides shows its placeholder.

## 4. What the post shows

Inside the tape: the words at the moment, wrapped by the cards that were up then, drawn as "As it landed" draws them:
their clocks stopped at the moment, playable on the reader's own screen, nothing saved or sent. This reuses
`MomentEffects`, so a rewound post and "As it landed" can never disagree about how a card looked.

Around it, live: the rewind itself, and any card that got through its freeze. Cards played between the moment and the
rewind are hidden, as today, and return when it ends.

- **The post's row.** Folds, covers and fills (It's Curtains, Hot Box, Tune It Out) are the picture's, with the state a
  reader opened kept on their screen for the rewind.
- **Reactions** are the present's: the row counts today's reactions and takes new ones. A card that draws them itself
  draws them where it is in the picture.
- **Obstacles.** The picture's covers go through the same cover contract, so what is covered, quoted, copied, tabbed to
  and read out is judged by the picture (CLAUDE.md, "An obstacle blocks only what it sits on"). Each effect fills the
  content area as it does live.
- **Marks and the Lens.** The strip shows the picture's cards and the ones over it. A card that has ended since says so
  plainly in its Lens: when it ended, and that the rewind is showing it again. It offers no reaction and no end. A card
  still in force keeps its usual row.
- **The rules** read only what is truly in force. A card shown again takes no place in a stack or in the post's limit of
  drawn effects, wards nothing, stops no quote, collects nothing and scores nothing.
- **A drive** shows its banner, its total and its donors as of the moment, without its buttons.
- **The System's models** read what the board shows: the picture's cards in the state they are shown, not the cards
  hidden. That is what `0426_reads_see_the_board.sql` does for a rewind already.
- **The ORIGIN box** of a thread spun from the post draws the same picture.

**An author veil in the picture** draws the stand-in's postbit, title and avatar on that post alone. Links, the author's
own controls, alerts and quotes go on using the post's real author: the name is public already, and an author must still
be able to edit. **A totals veil in the picture** hides the totals from everyone but the author and the card's caster, by
the same function that hides them live, and only on the screen. The numbers still reach the client, as they are public.

## 5. The way out

No state is added that a player is stuck in. A rewind still ends by itself in 3 days or by an admin, any reader can
"Return to present", and everything it covers returns as it was, the author's cleaning included. A reader's own scrubbing
of the picture is gone on a reload, as in a moment.

## 6. The masks

- `rewind_points` and the picture are computed from public Acts, public ends and saved states every signed-in player can
  already read. They are the same for every caller and take no caller's identity.
- A face-down card is never offered or drawn, and its presence changes nothing in either answer, so the list cannot
  reveal a trap. A refunded card is left out as the page leaves it out.
- A veil still in force answers through `act_projection`, as now, whatever the moment. An author veil that has ended
  hides a name that is already public.
- The cost of a cast depends on public cards only.

## 7. A busy instance

A picture holds the cards that were up at one moment: at most the post's limit of drawn effects and a few that draw
nothing, each with a state of at most 256 KB, as a landing's copy is. It is written once for each rewind, which is a rare
card. A page reads it by the play's key. The list reads the cards that ever landed on one post, by `acts_layers`, and
only when the form opens. An edit copies only states saved since the last copy, so edits alone store nothing. A wall's
replay runs once, at the cast, never for each reader.

## 8. Rewinds already up

A rewind played before this ships has no picture, and goes on drawing as it does today until it ends, at most 3 days
later.

## 9. Open

- A card whose look changes with time alone (Hot Box airing out) is not counted as a change, so a moment that differs
  only by that is not offered. In practice another card, an edit or an end is nearly always between.
- "As it landed" still names Graffiti and Jimmy Wails rather than drawing them (#774). This design makes the reads that
  issue needs; using them there is its own change.
- The film's segment 16 is retaken after the build: one player cleans a post, then another plays Time Machine and the
  mess comes back.
