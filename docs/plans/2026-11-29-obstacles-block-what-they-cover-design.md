# An obstacle blocks only what it sits on: the design

Record, written 2026-11-29. A design session with the owner on #1335, raised from a post on dw.gripe carrying Whoops!,
Console Slog, Hot Box, It's Curtains, Steel Chair and Below the Fold, where the owner could not type the terminal out on
a phone. The plan is `docs/plans/2026-11-29-obstacles-block-what-they-cover-plan.md`. The rule this design adds to
CLAUDE.md is "An obstacle blocks only what it sits on", with its record in
`docs/working-rules/an-obstacle-blocks-only-what-it-sits-on.md`.

The owner's direction:

> I would say the post being inert under the pointer that ostensibly pushes through the smoke is the main issue. One would
> expect it to work similarly to graffiti or whoops, where the parts of the canvas that aren't obscured can be interacted
> with as normal, as if those parts have no canvas at all.

> An effect such as this can take place over a large post, and the player may be interested only in one part. It should be
> possible to scrub away a few lines to access that text alone, then highlight/copy/quote etc.

> The ink feels like a physical obstacle preventing interaction only with text that it is sitting on top of.

## 0. What the code did

Read on main at 96bf9fe6.

| Card | What it did to the words | Effect on a reader |
|---|---|---|
| Hot Box | `inert` on the words box the whole time the smoke stands, lifted only for `SMOKE.waved` (20 s) after a finished "Wave the smoke" (`instances/divided-world/ui/hot-box/Effect.tsx`, `lent`) | nothing under the smoke can be pressed, tabbed to, read out or selected, wherever the reader clears it |
| Whoops! | `inert` on its layout while any line is covered (`hidden = anyLive && covers`), with a hidden copy of the uncovered lines read out (`instances/divided-world/cards/whoops/Effect.tsx`) | a link on a scrubbed line stays dead until every line is clear |
| Graffiti | never `inert`; its canvas takes no pointer | everything under the paint works (the owner's ruling: the paint is not an obstacle) |
| It's Curtains, Tune It Out, Below the Fold | the whole post inert or hidden while shut | they sit on the whole post, so the whole post is what they block |

Console Slog redraws the words inside the words box, so under Hot Box its prompt could never be pressed or focused
(#1335). Under Whoops! it was dead until every line of the terminal was scrubbed.

The owner had remembered Whoops! as letting the clear parts through. It did not, and the owner chose to bring it into
this design "so we can establish the general expectation".

## 1. The rule

An effect that covers part of a post's words blocks a reader only from the words it covers. What lies clear of it is
pressed, tabbed to, read out, selected, copied and quoted as on any post. A cover that sits on the whole post (a shut
curtain, a fold, Tune It Out's cover) blocks the whole post, as before, and is not changed here. The rule goes into
CLAUDE.md in this design's PR, for the owner to approve there.

## 2. The four paths, and how each is judged

`inert` did four jobs at once: it blocked the pointer, skipped Tab, hid the words from a screen reader and stopped
selection. Under the rule the pointer must get through a clear spot, so no covering card may make the words inert as a
whole, and each job is judged on its own.

### 2.1 A press: at the point, against the cover just before it (the owner's Q1, option A)

A press (a pointer going down, and the mousedown, click and selection start that follow it) reaches the words where the
cover was open at that point just before the press. The clearing or stroke the press itself starts does not count.

- A mouse holds its Hot Box clearing open wherever it rests, so a click always lands on what the reader can see.
- A first tap on smoke only clears. A second tap within the touch's hold (`SMOKE.touchHold`, 4 s) lands, so a phone
  reader taps to clear and taps again to press, type the terminal or follow a link.
- A press on ink or fog reaches no link, button or terminal. It still reaches the card that covers (Whoops!'s scrub
  starts, Hot Box's clearing opens), since those listen above the words.

Weighed: Graffiti's way, where the words are never blocked to a pointer (simplest, but a tap on solid smoke follows a
link nobody can see); and lifting only the slog's prompt out of `inert` (fixes #1335 alone, and leaves every link under
smoke dead).

### 2.2 Tab, screen reader and selection: word by word (Q2 option A, Q3 option A)

Each word is open or covered by what lies over its own box: covered when half or more of it is hidden, the share
Whoops!'s `coveredLines` already uses for a line. Covered words that sit together are drawn as one span, which:

- is hidden from a screen reader (`aria-hidden`), and from a quote (`data-kb-quotable="hidden"`);
- is left out of a selection (`user-select: none`), so a drag from a clear line into a covered one selects only the
  open words, and nobody copies their way past the ink;
- is not `inert`, so a press through a clearing still reaches it (2.1).

A link or button is reachable by Tab while any of its own words is open; one with no words (the slog's prompt bar) is
judged at the center of its box. Spans grow with how patchy the cover is, never with the post's length.

Weighed: the line as the unit (already built, but a half-scrubbed line would be all or nothing for the keyboard while
the pointer gets through its clear half); and all or nothing for the keyboard (today's threshold, which leaves a keyboard
or screen-reader player unable to take one part of a long post, against "An accessible path costs what the obstacle
costs").

### 2.3 Copy and quote: judged when made (Q4 option A)

A native copy and the selection quote (`engine/ui/thread/SelectionQuote.tsx`) are judged at the moment they are made,
from the cover as it stands then, and leave covered words out. Under Hot Box every clearing counts, so a mouse reader
drags across what their clearing shows and copies exactly that, and nothing is redrawn mid-drag (redrawing the spans would
replace the text nodes a selection lives on). Whoops! uses the same copy rule, so both cards share one.

## 3. Hot Box: the sweep is the keyboard's pointer (Q4 option A)

Hot Box's clearings follow the pointer and close behind it, so "open" there changes every frame. Two answers:

- **Press, copy and quote** use the whole smoke: every clearing (mouse, pen, touch, trail, sweep), the waved window and an
  author's aired band. A point is covered where the fog's share there (`covered` in `smoke.ts`) is above a half, the same
  threshold forced colors uses for its hard discs (`SMOKE.trailHard`); forced colors judges by `hardOpen`, and reduced
  motion by the reduced model. So the four ways the smoke is drawn cost a reader the same.
- **Tab and screen reader** follow the held "Wave the smoke" sweep alone, with the waved window and the aired band. The
  pointer's clearings never change them: a screen-reader player is not reading with the mouse.
- **The sweep rests.** Let go mid-post, and the sweep's clearing rests open where it stopped, as a mouse at rest holds
  its clearing open. The words under it stay open to Tab and the screen reader until the reader holds the sweep again or
  the post leaves the page. Before this design a released sweep began to close at once.

The live region that reads each line out as the sweep finishes it, the line that says the way out, forced colors and
reduced motion are kept.

## 4. Whoops!

Its whole-layout `inert` and the hidden copy of the uncovered lines are removed: the words are read in place. A point is
covered where any live layer's ink covers it (`LayerInk.covers`, the test `coveredLines` samples). Keyboard, screen
reader, press and copy all use the same ink, since it moves only when a stroke ends or a saved state arrives. The news of
the lines a scrub has just uncovered is kept. A press on ink still starts a scrub.

## 5. The engine contract (Q5 option A)

The rule lives in the engine so the next covering card follows it by construction (CLAUDE.md, "KayfaBB never knows which
instance it runs"; "Two lists that must agree are one list"). A covering effect tells the engine what it covers; the engine
holds the gate. Instance cards supply only their model.

- **`EffectProps.obscure(cover)`**, called as `show` is: a cover, or null when the card covers nothing. A cover answers:
  - `at(x, y, press?)`: whether a point (viewport px) is covered now, for a press, a copy or a quote. Given a press event's
    `timeStamp`, a card leaves out what that same press opened.
  - `reading?(x, y)`: whether it is covered for Tab and the screen reader. Absent means `at`. Hot Box gives the sweep's.
  - `version`: a number the card bumps when `reading` may have changed, so the engine judges the words again.
- **The press gate.** One capture listener on the words box that `PostEffects` draws (`plain` in
  `engine/ui/cards/Effects.tsx`, and the moment's words). On a pointer going down at a point any cover reports covered, it
  marks the press and swallows its mousedown, click, auxclick and selection start (`preventDefault`, and
  `stopPropagation` in the capture phase). The pointer-down itself always reaches every listener, so a card's own scrub or
  clearing still starts. A press on an element raised over the ink (`data-kb-over-ink`) is never swallowed. An effect
  inside the words that acts on a pointer-down itself (the slog's terminal) asks `pressCovered(event)` and does nothing
  for a covered press.
- **The words, judged.** While a cover is registered, the BBCode renderer tags each text piece it draws with its visible
  text offset (`data-kb-at`), inside whatever run draws it. The engine measures the words in those pieces and asks every
  cover's `reading` at each word's box. It does this when the covers' versions change, the words box resizes or the words
  are drawn again, never on a pointer move. The covered offset ranges go back to the renderer through a cover context
  of its own, never a `TextLayer` run, because a stretch draws one run only and a covered run would displace Autocorrect's
  tape or THIS's note. The renderer cuts its pieces at those ranges and draws a covered piece inside a covered span
  (2.2).
- **Tab and focus.** Over the words box, the engine sets `tabindex="-1"` on each focusable whose words are all covered
  (or, with no words, whose box center is covered), and restores what it found once it is open again. If focus sits on
  one as it becomes covered, it goes to the post's mark of the card that covered it (`.kb-mark[data-kb-card]`), as Hot
  Box did.
- **Copy and quote.** A `copy` event on a selection inside a covered post's words is answered with the shown words
  alone, judged by `at`, as plain text. `SelectionQuote`'s walk takes the same judge.
- **A card that redraws the words** (Console Slog) reads the covers through a hook, tags its own drawn pieces with its own
  offset attribute, and has the same engine helper judge them. It draws a covered piece hidden and unselectable as the
  renderer does.

## 6. Ways out (CLAUDE.md, "No player is ever stuck")

No new way out is needed for a cover: Whoops!'s is still the scrub or the author's wash, and Hot Box's the clearing, the
sweep, the waved window or the author's airing. The one new state is Hot Box's resting sweep clearing. It ends when the
reader holds the sweep again or the post leaves the page. #1335's state, a terminal that cannot be typed under smoke,
ends: a tap through a clearing types, and the sweep's resting clearing opens the prompt to the keyboard.

## 7. The masks (CLAUDE.md, "A response never proves a private fact")

Everything here is the reader's own screen. Nothing is sent, saved, counted or broadcast, and nothing reads who wrote the
post or who cast a card. A copy's text is the reader's own clipboard.

## 8. Layers

Engine: the contract (`EffectProps.obscure`, `pressCovered`, the covers hook), the press gate, the words' judging, the
renderer's covered pieces, Tab and focus, and the copy and quote filter. Instance: each card's model (Whoops!'s ink, Hot
Box's smoke and its resting sweep) and the terminal's own pieces. No engine file names a card.

## 9. Open

- Nothing the owner left open. Whether other effects cover part of the words is for each card's next design; none does
  today besides these two.
