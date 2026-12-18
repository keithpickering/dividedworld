Record, written 2026-12-17.

# The move band: a move in Staff Announcements, on the glass, as it stands now

Designed with the owner in a design session. The bench is `docs/research/2026-12-17-move-band/bench.html` (its second
version is the one this design builds), the plan `docs/plans/2026-12-17-move-band-plan.md`, and its acceptance pack
`docs/plans/2026-12-17-move-band-acceptance/`.

The owner opened it:

> I've just noticed Staff Announcements still has move alerts (e.g. "A move has ended: its demand was met.") with
> regular forum styling. Seems this would be a good fit for the same solution as the debut/turn/reveal stories we have
> recently built.

And, after the first bench:

> I am assuming the "A move lands" option will replace the existing marks e.g. "The Boss renamed this board", so the
> initial event becomes glass too (similar to a debut, where it's not actually a different post). [...] even after the
> move ends, anyone clicking into this thread would see animations for both of these glass stories [...] I wonder if
> the pane at the top of the thread should be more of a living indicator of the move status, so it begins as the "A
> move lands" version and automatically turns into one of the ended variants later on.

## 0. What is there today

Each landed move opens a thread of its own on Staff Announcements, and the move's Act is its first post
(`docs/plans/2026-11-24-staff-board-threads-design.md`, section 6). A bundle of moves lands in one thread, one `move`
Act each, and the old "Official Announcements" thread holds every move from before then. What belongs to a move follows
it into its thread: its keep (`move_keep`), its end (`move_end`, The System's, with a null character), the mover's memo
on the end in its own voice, and the appeals against it.

In a thread, a move's post carries its label as a black tag ("THE BOSS RENAMED THIS BOARD", `MoveTag`) over the
staff's stock line. Its end is one line, "A move has ended: its demand was met." (`MoveEndLine`), and its keep another
(`MoveKeepLine`). The end's line cannot say which move ended, and has no words for `unmet` or `overturned`: both read
"it was reversed", which is untrue.

The tick stores a move's count on its `open_moves` row (`supabase/migrations/0053_stored_progress.sql`). The row goes
when the move ends, and the `move_end` Act keeps only `why` and `by`, so nothing records the count a move ended on.

## 1. What changes

- **One live band at each move.** Each `move` Act draws an event band in front of its post, in place of its tag: the
  move as it stands now. In force, it holds the way out as the tick last counted it. Once ended, it holds how it ended.
  The post under it is drawn as today, less the tag.
- **A glass strip at the end and at the keep.** The `move_end` and `move_keep` Acts each draw a slim strip of glass in
  their place in the thread, in place of their lines, so the memo after them follows something.
- **The end records its last count.** From now on, `end_move` writes the move's stored count into the `move_end` it
  writes.

Nothing else is written, and no Act is changed.

## 2. What the owner decided

1. **One live band, and a quiet strip at the end** (over: one live band and nothing at the end, which leaves the memo
   following nothing and a reader on a later page with no sign the move ended; and two bands where only the newest
   plays, which leaves the top band saying "in force" after the end unless it too is live).
2. **The star is whoever holds the move now**: the mover, and after a keep, the Boss who kept it (over: the mover
   always, whose face no longer matches whose move it is after a handover; and an emblem for each move's kind, with no
   face, which every kind added later must also supply). A keep is a state of the live band, not a story of its own.
3. **The band turns over live**: a move that ends while a reader has its thread open turns its band over and plays its
   ending's story, once, when it is framed (over: switching to the ended look at rest, the story waiting for a later
   visit).
4. **The end's place is a slim glass strip** (over: a line on the board in the engine's words, which reads as a
   different thing from the band it refers to).
5. **One hit for each outcome, as the bench has them** (over: one hit for every outcome, and no hit for staff's moves
   at all).
6. **The end records its last count** (over: an ended band that never shows a count). The glass never bluffs about
   the game, and without a record the band could not say "3 of 12" truthfully.

## 3. What the band holds

The band is the event band's window, seams, pane, haze and Replay (`docs/plans/2026-12-14-event-band-design.md`,
sections 3, 4, 6 and 8), with a face of its own:

- **The star**: the avatar of the staff character who holds the move now.
- **The eyebrow**: the tag "Move", the move's date and its permalink.
- **The headline**: the move's label as its tag said it, from the engine's catalog (`moveLabel`, the role words the
  instance gives).
- **The chip**: the move as it stood, a steel chip holding its way out, with a meter along its foot.
- **The plate**, once ended: how it ended, in bare steel, its word stamped in and its cap patterned by outcome.
- **The line**: the move in one sentence (`MoveSentence`), and under it when it landed, was kept, was counted and
  ended.
- **The ghost**: "In force", or the outcome's word.
- **Replay**, and a link down to the end or the keep where there is one.

No class color is used: the plates are bare steel, told apart by their word and their cap, so a move band is never
read as a class. The air stays the house's.

## 4. The stories

| the move | story | what happens |
| --- | --- | --- |
| in force | land | the chip slams in and stops dead; the meter fills to its count |
| met | met | the last count lands and the meter lights; a blade cuts the chip; "Demand met" slams |
| expired | drain | the chip goes hollow where it stands; "Ran out" wipes in with no punch |
| reversed, overturned | struck | the plate is stamped down beside the chip, and the chip is cut |
| unmet | short | a light runs the chip and finds it short; the chip is cut; "Stripped" slams |
| superseded, spent | handover | the chip goes hollow; the plate wipes in hollow ("Set aside", "Used up"), with no punch |

Every story opens as the event band's do (the window, the seams' run, the star, the eyebrow, the headline rising).
A turnover (decision 3) plays the ending's story alone, from the chip standing, with no opening.

## 5. When it plays

As the event band (its design, section 6): once its band has been framed for 300ms, once a page-open, one band at a
time, Replay to play it again, and at rest with its hit once under reduced motion or with the motion feel off. A band
is "the same band" while its move's state is: a move in force and the same move ended are two entrances, so a reader
who saw the landing sees the ending when it comes. A keep changes the star and the line at rest and plays nothing.

## 6. Sound

Six hits, each one file of Divided World's, written by the event band's script
(`instances/divided-world/ui/sounds/event/make.mjs`) in its steel and glass with no third, so none is heard as a
class's chord: the landing a power chord on D, met rising (D G A D), expired falling and fading, struck one heavy D
over its octave, short a minor-second clang, handover two soft strikes. The window's, latch's, blade's and arrival's
cues are the event band's.

## 7. Data

- **`moves_now(acts)`**: for each move named, its kind, params, demand, mover, office, landing, expiry, seq, its stored
  count while in force, its latest end (with the count it recorded, if any) and its latest keep. `thread_page` gives it
  for every move on the page and every move a page's end or keep names, so a strip on page 3 knows its move.
- **The live page**: a `move_end` or `move_keep` that arrives live updates its move on the page from the Act itself.
  A move that lands live, or one a live end names that the page does not hold, is read through the same function.
- **The count** on a band in force is the one the tick stored, read when the page opens, and says when it was counted.
  No Realtime event is added: a live count would be an event for every post on the board, for a number that decides
  nothing until the tick.

## 8. Where else a move shows

Unchanged: the board's own move notice and its way-out button (`MoveNotice`), the log, the admin queue, profiles and
search. A spun thread's ORIGIN box shows a move's post as today, with its tag, for the reason the event band gives
(its design, section 9).

## 9. The rules

- **A response never proves a private fact.** Everything `moves_now` answers is already public: the move's Act, its
  end and keep Acts, and the count the board's notice shows every reader. Nothing reads the caller or who owns what.
- **The fiction may lie; the log never does.** The band and the strips speak in the engine's words, which say what
  the code did. The fix to the end's line makes it true for `unmet` and `overturned`. The Boss's lines stay in the
  post, as its own.
- **Append-only.** The count is written into the new `move_end` as it is written; no Act is updated.
- **No player is ever stuck.** No state is added.
- **KayfaBB never knows which instance it runs.** The band, the stories, the strip and `moves_now` are the engine's;
  the role words, the six hit files and their slots are Divided World's, through `UiInstance.copy` and
  `UiInstance.eventBand`.
- **Weigh a design at the scale of a busy instance.** A thread page reads a few index probes for each move it holds
  or names (at most a page's Acts). A page of the old archive thread, with many moves, holds many bands: the queue
  plays them one at a time, and each band's haze is mounted only near the view.
- **An accessible path costs what the obstacle costs.** The band is no obstacle; its text meets the glass's contrast,
  and its sentence and line are read.
- **Acts an instance already holds.** Every move becomes a band, and every end and keep a strip. An end written before
  this change has no recorded count: its chip says "Way out: not recorded" with no meter level.

## 10. Open

- **The words**: "Move", "Move ended", "Move kept", "Demand met", "Ran out", "Reversed", "Overturned", "Stripped",
  "Set aside", "Used up", "In force", "Stays until reversed", "Ends at the handover", "Not counted yet" and "Not
  recorded" are the session's; the owner has not read them as copy.
- **The hits' shapes** are the bench's stand-ins; the owner hears the files beside the bench at the build.
