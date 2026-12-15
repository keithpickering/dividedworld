Record, written 2026-12-15.

# Glass entrances: design

The motion half of #1722, for the pause menu's screens. The owner, on the event band's plan (#1723):

> let's mock up how we can introduce similar animations to our pause menu pages, which currently animate very quickly
> on the slow/smooth setting and don't really give individual page elements room to enter at their own pace.

The mockup is `docs/research/2026-12-15-glass-entrances/pause-menu.html`: five real screens, today's entrance beside a
staged one, the built interface sounds (#1725) and a synthesized fill. The owner on it: "This is good motion", and on
the sound, "the existing 'heavy glass pane rushing through air' works, but text is still filling in for the last 1s or
so - could use some subtle computery terminal noises or similar as those last few elements fill in", then, of the
three voices tried, "Type is good and I like the volume. We can write a plan".

The plan is `docs/plans/2026-12-15-glass-entrances-plan.md`.

## 0. What is there today

A glass screen enters in one gesture (`engine/ui/glass/enter.ts`): the page head fades up, then each table row or list
item in the window, about 30ms apart, the last starting within the feel's `screen` time (420ms on Smooth, 220ms on
Snappy). Measured on the bench, a screen is at rest 0.4 to 0.8s after the press. Nothing inside a row, a pane or a
head moves on its own: a roster card, its portrait, its name and its class tag arrive as one block.

The sounds build gives the move a tab's note and a pane's rush (`pane.screen`, `pane.strip`), about 0.7s long on Smooth
and near silent by 0.5s.

## 1. What is decided

1. **Every part of a screen arrives on its own beat.** The head's slab wipes in and its title rises out of a mask; the
   body's panes unroll; inside each, headings rise, text fades up, tabs and choices wipe in, tags slam and glint,
   figures flare, and counted things (pips, orbs) pop one by one. The moves are the event band's
   (`engine/ui/glass/moves.ts`, #1723), with two added: `unroll` (a clip from the top edge down, the bench's pane) and
   `pop` (a scale up from small with a little overshoot, the bench's pips and orbs).
2. **About 1.8 seconds on Smooth, half that on Snappy, nothing on Off.** The bench's screens rest at 1.7 to 1.9s. The
   beats are designed at Smooth; Snappy plays the same beats at half the time through a new feel token, `pace`. Off is
   as today: the screen is at rest in its first frame and no sound of the entrance plays.
3. **The time does not grow with the screen.** A body whose last part would start after 1.5s is compressed evenly so
   that it starts at 1.5s. A log of sixty rows and a settings page of five take the same time. Only what is in the
   window enters, at most 240 parts; the rest is drawn at rest.
4. **Full on first sight, brief on return.** The owner chose the recommendation. The first time a screen is seen after
   the menu opens it plays the full entrance. Coming back to it in the same visit plays a brief one: the head's slab
   and title, and each top part of the body fading up as a whole, at rest in 0.3s, with the pane's sound and no fill.
   Closing the menu forgets what was seen.
5. **Every glass page, by its shared parts.** The owner chose this over the five bench screens alone. The entrance
   reads a screen by what the shared parts draw (`PageHead`, `Pane`, `Stat`, `Tabs`, `Choice`, `Tag`, table rows, list
   items, headings and paragraphs), so a page gets a staged entrance with no code of its own, on a desktop and a
   phone. A screen marks its own parts with `data-kb-enter="<role>"` where the shared parts do not say enough (a roster
   card, a portrait, the vending machine, its sign, an orb), and `data-kb-enter="none"` takes a part and everything in
   it out.
6. **The Type fill.** Each text part or small control that lands makes one dry tick of bright noise; a tag makes a
   lower, heavier one; counted things make a short tone that climbs the set's pentatonic scale. Panes, slabs, titles
   and pictures make none. The fill is silent for the first 250ms, under the pane's rush, and reaches its full level at
   700ms. Two ticks of one kind are never closer than 34ms, which also bounds how many a crowded screen can make
   (about 37 of a kind). The level is the bench's: a text tick's peak about 17 dB under the Smooth pane's.
7. **The fill is the instance's files.** Divided World renders the ticks with its glass sounds' script
   (`instances/divided-world/ui/sounds/glass/make.mjs`) and names them in its cue map; the engine asks for
   `fill.text`, `fill.set` and `fill.count` and is silent where an instance names nothing. They play on the interface
   bus and are never captioned, as the hand's and the pane's sounds are not.
8. **Input is never held.** Every part is in the page and pressable from the first frame, as the glass-polish design
   asks ("Input goes to the entering tree at once"). A press or a key inside the screen ends the entrance at once:
   every part is at rest in that frame and the ticks still ahead are dropped. A press on another tab ends it as today,
   by the screen leaving.
9. **Nothing is left on at rest.** A move that clips or filters ends cleared and is cancelled when it finishes
   (`engine/ui/glass/motion.ts`'s header: a filter makes an element the containing block of the glass's fixed smoke).
   No part is blurred, since a pane's face already blurs what is behind it. A number never counts up: the log's
   figures are shown whole or not at all ("The fiction may lie; the log never does").
10. **It stands on both dependencies.** The owner chose "after both land": the build starts once #1725 (the interface
    sounds) is merged and the event band (#1723's plan) is built, and uses their moves module, cue player and synth
    script as they are.

## 2. How the beats are made

One pure module turns a list of parts into times. A part has a role (what kind of thing it is), the part it sits
inside, and whether it is in the head. The role says how it moves, how long, what tick it makes, and how long the next
part beside it waits. The head keeps fixed times. In the body a part starts after the part it is inside, and after the
parts before it beside it. The plan's Task 1 holds the table and the arithmetic; they come from the bench's timings,
generalized so that a screen the bench did not draw gets the same rhythm. On the bench's own screens the rule lands
each part within a few tens of milliseconds of where the bench put it.

A second module reads a screen's markup into that list. The two are separate so the times can be tested with no page,
and the reading with no clock.

Weighed and left: a choreography written per screen, as the bench has (exact, but thirteen more screens to write and
every new screen silent until someone writes its own); and today's rule with longer times (the parts of a row or a
card still arrive as one block, which is what the owner asked to change).

## 3. The owner's question: could the entrance hide the load?

> I am wondering if there's an opportunity here to hide some load time. Currently we preload pages and show the whole
> thing at once. With these animations it might be possible to instead play an animation instantly with skeletons at
> first, and fade in the real content over the skeletons whenever it happens to become available. Can be skipped if
> that is enormously complex

**Not in this plan; it is a design of its own, filed as #1733.** It is not enormous, but it is a different change
from an entrance, and three things about it should be decided with the owner rather than folded in here:

- **It reverses a decision.** The glass-load design (`docs/plans/2026-11-07-glass-load-design.md`, section 1) records
  "the owner chose 'stay, spin, then move'", having weighed moving at once ("instant answer to a press, but every slow
  load shows an empty glass"). The reason then was that the entrance played over an empty column and the rows landed
  plainly afterwards. A staged entrance changes that weighing, which is the owner's point, but it is that design's
  decision to reopen.
- **It changes the router's central rule.** A location is committed only together with its document
  (`engine/ui/router.tsx`). Moving first needs a new branch for the move and for Back and Forward, a history entry
  that can be left before its document lands, a meaning for Escape after the move (today it keeps the old screen;
  after a move there is no old screen, and a skeleton that never fills would be a dead end), and a failure page at an
  address already shown. The board's routes share that router.
- **It needs about twelve skeleton screens.** Each screen takes its document as a required prop and seeds its state
  from it once, so a screen cannot be drawn empty and filled; a separate skeleton per screen is replaced when the
  document lands. Those have to be designed, in the glass's look, with the owner.

What it would gain is also unmeasured: a tab the pointer rests on for a tenth of a second is already read ahead, so
the wait it would hide is the cold press, mostly on touch.

**What this design leaves ready for it.** The head needs no document: its title, lead and tabs are the route's. The
body's beats all start from one time. A later design can start the head at the press and hold the body's start until
the document lands, with no change to how the beats are made.

## 4. The rules this touches

- **The fiction may lie; the log never does.** The log's figures do not count up or roll; they appear whole.
- **An accessible path costs what the obstacle costs.** An entrance is not an obstacle and the forum's own standard
  applies: nothing is hidden from a screen reader (a part waiting for its beat is transparent or clipped, never
  removed from the tree), focus moves as today, Off plays nothing, and every part answers a press or a key from the
  first frame.
- **A response never proves a private fact.** Nothing is added to any response. The beats are computed in the browser
  from the markup the player was already sent.
- **KayfaBB never knows which instance it runs.** The beats, the reading, the moves and the cue names are the
  engine's. The tick files, the `pace` a feel carries and the marks on Divided World's own screens' parts are reached
  through `GlassTheme.motion` and `UiInstance.glassSounds.cues`.
- **Weigh a design at the scale of a busy instance.** The cost is bounded by the window, not by the page: at most 240
  parts, one animation or two each, about 37 ticks of a kind, and one pass over the markup that stops measuring rows
  once one lies below the window.
- **No player is ever stuck.** No state is added. An entrance ends by itself, by any press or key, or by leaving.

## 5. Other people's tests

The event band's acceptance pack pins `MOVE_NAMES` to its thirteen names
(`docs/plans/2026-12-14-event-band-acceptance/`, `event-timeline.acceptance.test.ts`). This plan adds two, so its
build writes one amendment to that pack, and its PR waits on the owner for it ("Built means the plan's tests pass").
If the owner would rather not have an amendment, the pin can be loosened in #1723 before that pack is laid.

The interface sounds' pack pins `GLASS_CUES` to its twenty-four names and each one's voice. The fill is kept out of
that list: it is a second, smaller table beside it with a voice of its own, so that pack is not amended.

## 6. Open

- **How the entrance meets the crossing from a board.** The bench shows a change of tab only. The plan plays the full
  entrance from the moment the glass mounts, under the crossing; the owner checks it by eye in the build's stories and
  says whether it should wait for the crossing to end.
- **Screens the bench did not draw** (Alerts, Guide, Updates, the Trading Post, Contact, the admin's pages, sign-in)
  and every screen at a phone's width get their entrance from the shared parts. The owner checks each by eye, and a
  screen that reads wrong gets marks of its own in the same build.
- **Hiding the load** (section 3) waits for its own design, #1733.
