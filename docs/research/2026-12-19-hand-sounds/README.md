# Hand sounds: a bench

Record, written 2026-12-19.

The owner, 2026-12-19: "It uses the modal open/close noise right now, which works - I think we should use the pause
menu's sounds for filling in the smaller elements of a page to make the cards fanning out sound more like an audible
action. This applies for sure on desktop, possibly mobile too. We could use a special 'card armed' sound, and having
one for each flavor sounds like a good idea. Disarming can probably use an existing dismiss/cancel sound if we've got
one."

`bench.html` opens in a browser by itself; `build.mjs` writes it from `bench.src.html`, `candidates.mjs` and the
committed sounds. The armed-card candidates are rendered by the glass set's own script, at the level they would have in
the set. Everything else it plays is a committed file: the pane's open and close, the three families of fill ticks, the
flavors' landings, and three sounds for putting a card back.

- **Dealing**: one tick for each card as it leaves the hand button, on the deal's own stagger (30ms a card on Smooth, 24
  on Snappy, less in a big hand), never closer than 24ms. Text, tag or counter ticks, or text ticks ending in a tag's.
- **Arming**: A, the opening notes of the flavor's landing chord; B, a latch cocking with the whole chord at once; C,
  the flavor's throw of air with two notes swelling in.
- **Putting it back**: the reaction's undo, the picker's close, or the toggle's off.

The cards and the arc are stand-ins; the timings and easing are the engine's, but Snappy's spring is drawn as an ease.
The volume a player hears also depends on their sound settings. It was checked for running, not by ear.

## The owner's hearing, 2026-12-19

"Bench is good in its default state, we can move forward with that." So: text ticks at the level they have, on opening and on closing; A for arming; the
reaction's undo for putting back. The design is `docs/plans/2026-12-19-hand-sounds-design.md`.
