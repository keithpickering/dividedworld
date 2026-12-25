Record, written 2026-12-25.

# What buying, trading, gifts and drawings say of a press with no answer

Stills of new words on screen, taken from the e2e build of the branch `claude/build-one-press-pr5` at commit 55358268, in Chromium, with motion reduced. Each picture shows the light and the dark mode, one over the other: wide (1440 by 900) on the left, a phone (390 by 844) on the right, both cropped to what matters. The glass surfaces look much the same in the two modes.

"Safe" below is the sentence "No answer came back. Trying again is safe: it won't go through twice."

## Vending Machine

- `vending-no-answer.webp`: a purchase got no answer: Safe.
- `vending-went-through.webp`: the page found it by itself: "Your purchase went through."
- `vending-did-not.webp`: the page found it came to nothing: "Your purchase didn't go through."
- `vending-another-slot.webp`: a Whoops! purchase landed with no answer, then Stick Around was bought: "Your purchase went through. Stick Around is in your hand. 4.00 is left, solid."

## Trading Post

- `offer-no-answer.webp`: the composer: Safe.
- `offer-second.webp`: the older offer had landed and the composer was changed since: "That offer was posted, so posting this makes a second one."
- `offer-went-through.webp`: the composer was closed on a landed press, and the page's own line says "Your offer went through."
- `take-no-answer.webp`: the Take dialog: Safe.
- `withdraw-no-answer.webp`: the question on the offer's row: Safe.
- `trade-did-not.webp`: the Take dialog, after the page asked: "Your trade didn't go through."

## A drive's gift

- `gift-no-answer.webp`: Safe.
- `gift-second.webp`: 0.25 landed with no answer, then 0.50 was pressed: "That gift went through, so giving this makes a second one."
- `gift-went-through.webp`: "Your gift went through."

## Graffiti

- `drawing-no-answer.webp`: the drawing that plays the card: "No answer came back for your Graffiti. Playing it again is safe: it won't go through twice."
- `drawing-went-through.webp`: that play had landed and the drawing was changed since: "Your Graffiti went through. What you filled in is kept."
- `drawing-did-not.webp`: "Your Graffiti didn't go through. Playing it again is safe: it won't go through twice."
- `wall-no-answer.webp`: a drawing on a wall already there: Safe.
- `wall-second.webp`: the older drawing had landed: "That drawing was posted, so posting this makes a second one."

## The Lens

- `take-back-no-answer.webp`: taking a face-down card back: Safe.
- `end-card-no-answer.webp`: the admin's "End this card?" dialog: Safe.

## Seen while taking them

- After `drawing-went-through.webp`, "Tag it" is still on. Pressing it says "This post is already a wall. Draw on it instead." A play form in the same place says at once why it cannot play, and turns Play off.
- In `drawing-did-not.webp`, the screen-reader-only status "Playing a card" still holds the older "No answer came back for your Graffiti. …" sentence, while the visible line says it didn't go through.
- The design's words for a play that did not go through are "Your Whoops! didn't go through. What you filled in is kept." The open drawing says the safe-to-play-again sentence in place of the second one, so it reads "didn't go through … won't go through twice".
- "Your purchase went through." does not name what was bought. In `vending-another-slot.webp` it means the Whoops!, and the card named next is Stick Around.

## How they were made

A script drove the build with the in-memory backend. Each lost answer was given by the fake's own switch, `seed.loseNextAnswer(went)`, with `went` saying whether the server had done it first, not by a rule of the game. The page was made to ask what came of a press by sending the browser's `online` event (the fake does not survive a reload), except in `offer-went-through.webp`, where closing the composer made it ask. The script also seeded cards, a wallet, offers, a drive, a wall, a face-down card and an admin, and closed the card tips. It held the page's date at the fake's starting day, 2026-10-29: left at the machine's own date, a new offer would read "less than a minute left".
