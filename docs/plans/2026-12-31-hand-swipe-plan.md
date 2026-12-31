Record, written 2026-12-31.

# The phone's hand, swiped: plan

Carries out `docs/plans/2026-12-31-hand-swipe-design.md`. Four PRs from `main`, one task each, in order, since each
touches `engine/ui/cards/Hand.tsx`. The acceptance pack is `docs/plans/2026-12-31-hand-swipe-acceptance/`; each PR lays
its own task's tests as its first commit (`node tools/acceptance.mjs lay docs/plans/2026-12-31-hand-swipe-acceptance --pr <n>`).

| PR | What |
|---|---|
| 1 | A flick redraws nothing |
| 2 | The circle, and the card's size |
| 3 | The deal and the gather |
| 4 | Focus and fingers |

**No flag.** Each PR is a whole change to a hand players already reach, and none shows half of the next.

**Every task** goes test first: the builder's own failing test, its red run, then the code. No task touches SQL, an edge
function, a deployed database or a connector. All of it is engine code; no instance file changes. No request, payload or
event is added.

**Terms, for every `Spec:` below.**

- *The story* is the demo player's hand at `/b/general`, dealt every kind the instance has before the page reads it, and
  open. (The e2e build serves no `frame-hand-arc` story.)
  *Upright* is a window of 390×844 with touch.
- *The row* is `ul.kb-hand-cards`, *a card* one of its `li.kb-hand-card`, *the middle* the card with `data-kb-middle`,
  *the line* `.kb-hand-says`, *the sheet* `.kb-hand-drawer`, *the hand button* `.kb-hud-hand`.
- *At rest*: the row's `scrollLeft` is the same over 300ms and the row has no `data-kb-aiming`.
- *Scripted poses*: `window.ViewTimeline` is deleted before the page loads.
- Lengths are CSS pixels.

## Task 1. A flick redraws nothing

Model: sonnet
PR: 1

**Files:** `engine/ui/cards/Hand.tsx` (`pose`, the `middle` state, the cards' `style` and `data-kb-*`, `inView`,
`onlyCenters`), `engine/ui/cards/swipeRow.ts` (`markMiddle`, new; the parked pose), `engine/ui/frame/frame.css` (the
phone card's resting `translate`), `engine/ui/guide/card-browser.css` (the same).

- `markMiddle(items, was, now)` in `swipeRow.ts` is the one writer of `data-kb-middle`, `data-kb-side` and `--kb-fan-z`
  on the phone. It touches the cards from `was` to `now` and no other. React stops rendering the three on the phone, and
  a layout effect after each commit marks every card once, so a card that is new or moved is right.
- `--kb-fan-z`: the index left of the middle, the count less the index right of it, the count plus one in the middle.
- The middle lives in a ref. `pose` updates it and marks. The state that draws the line is set when one card has been the
  middle for `SAY_AFTER` (100ms) or the row settles, and at once when the hand opens. `onlyCenters`, `pressedMiddle` and
  `openIt` read the ref.
- A card, and a pack, becomes a memoized component, so a change of the line renders no card. Its handlers are stable.
- In `pose`, a card outside the range is written the parked pose (no turn, no drop, its own size), not the edge pose; the
  stylesheets' fallback `translate` is `0px 0px` to agree.
- The animations stay one a card (design, section 3).
- The two comments in `Hand.tsx` that describe refs now in `swipeRow.ts`, and the one over `onlyCenters` that describes
  `onKeys`, go or move.

Boundary: engine/ui/cards/Hand.tsx, engine/ui/cards/swipeRow.ts

Spec: (the story, upright)

- From rest on the sixth card, the row scrolled so that the seventh is the middle: at most 3 cards have an attribute of
  their own or of anything in them changed (one written again with the value it had is no change).
- At rest on any card, the middle is above every other card (computed `z-index`), and of two cards on one side of it the
  nearer is above `[holds]`.
- At rest, cards before the middle have `data-kb-side="left"`, cards after it `"right"`, and the middle none `[holds]`.
- While the row is scrolled across 12 cards, one card every 30ms, the line's text does not change until the row stops,
  and within 1 second of stopping it names the middle.
- The row moved one card and held there with a finger down: within 1 second the line names that card `[holds]`.
- Scripted poses, at rest on the first card: the last card's computed `rotate` is `none` or `0deg`. Without them the
  same holds or the card is out of view; no case is asked for it.
- Scripted poses, at rest on the eleventh card: the cards on either side of it are turned, the left one below 0 and the
  right one above `[holds]`.

Acceptance: e2e/hand-flick.acceptance.spec.ts

By eye, before it merges: on the older phone, a hard flick each way through a full hand. The owner looks for dropped
frames and for the tilted line.

## Task 2. The circle, and the card's size

Model: sonnet
PR: 2

**Files:** `engine/ui/cards/arc.ts` (`rowGeometry`, `rowPose` and `rowKeyframes` take the place of `swipePose`,
`swipeKeyframes` and the `SWIPE_*` constants, which go), `engine/ui/cards/swipeRow.ts` (`writePose` and `animatePoses`
take the geometry; keyframes are kept by geometry), `engine/ui/cards/Hand.tsx`, `engine/ui/guide/CardBrowser.tsx`
(`SWIPE_STEP` in the scroll sums becomes the row's step), `engine/ui/frame/frame.css` and
`engine/ui/guide/card-browser.css` (the paddings, and `.kb-hand-times`' place, from the row's variables), and the tests
that name the old constants: `arc.test.tsx`, `CardBrowser.test.tsx`, `Hand.test.tsx`, `e2e/phone-hand.spec.ts`. The
header comments of `arc.ts` and `Hand.tsx` say the new arc.

- The row carries `--kb-hand-card`, `--kb-hand-step` and `--kb-hand-foot` (the Cards page's row its own names). The top
  padding is 48px times the card over 104. A card's `Postcard` keeps `size="phone"` and takes `width`, so its art's copy
  is chosen for the width it is drawn at.
- The geometry is state, read from the row's `clientWidth` and the window's `innerHeight` when the hand opens and when
  the width changes. When it changes, the row is measured, posed and brought back to the card that was the middle, at
  once. It is measured after the cards have rendered at their new width, or the centers are the old ones. A change of
  height alone changes nothing.
- A card's distance is still in steps from its own center, so a group's half step works as it does.
- The view timeline's inset uses `reach` and the card's width. `rowKeyframes` has at least 10 stops a step.

Boundary: engine/ui/cards/arc.ts, engine/ui/cards/Hand.tsx, engine/ui/guide/CardBrowser.tsx

Spec:

```ts
// engine/ui/cards/arc.ts
export interface RowGeometry {
  readonly card: number;   // a card's width
  readonly step: number;   // from one card's center to the next
  readonly half: number;   // half the row's width
  readonly lift: number;   // how far the middle card rises
  readonly spread: number; // how far the others are pushed out from it
  readonly reach: number;  // the distance, in steps, at which the pose stops changing
  readonly foot: number;   // the room the arc needs under a card at rest
}
/** `width` is the row's, `height` the window's. A width of 0 is taken as 390. */
export function rowGeometry(width: number, height: number): RowGeometry;
/** The pose of a card `d` steps right of the row's middle (negative: left). */
export function rowPose(d: number, row: RowGeometry): { readonly x: number; readonly y: number; readonly deg: number; readonly scale: number };
```

`card` is the smaller of two widths, rounded to a whole pixel: by width, 104 up to 430, 150 from 768, and even between;
by height, 104 up to 750, 150 from 850, and even between.

| width × height | card |
|---|---|
| 320×640 | 104 |
| 390×844 | 104 |
| 430×932 | 104 |
| 600×900 | 127 |
| 768×1024 | 150 |
| 768×800 | 127 |
| 1000×1366 | 150 |
| 724×390 | 104 |
| 0×844 | 104 |

With `k` the card over 104: `step` is 66k, `lift` 14k, `spread` 40k, `half` the width over 2, `reach` is
`(half - spread) / step`, and `foot` is a whole number, no less than how far a card turned 14 degrees at the edge hangs
below an upright card with no drop (the circle's drop there, and the turned corner), and less than that plus 1. A card is 1.5 times as tall as it is wide.

`rowPose(d, row)`:

- `x` is `spread · sin(90° · d / 0.7)` within 0.7 steps of the middle, and plus or minus `spread` beyond.
- `deg` is the angle whose sine is `sin(14°) · (step · d + x) / half`, with the last factor held between -1 and 1. So it
  is 0 in the middle, 14 at `reach` and beyond, and -14 on the left.
- With `w` equal to `(1 + cos(180° · d)) / 2` within one step and 0 beyond: `scale` is `1 + 0.18w`, and `y` is
  `(1 - w)` times the circle's drop, less `lift · w`. The drop is `R · (1 - cos(deg))`, with `R` equal to
  `half / sin(14°)`.
- `rowPose(0)` is `{ x: 0, y: -lift, deg: 0, scale: 1.18 }`. It is mirrored: `rowPose(-d)` has the same `y` and `scale`
  and the opposite `x` and `deg`.
- For a row of 390×844, within 0.1: at `d = 1`, x 40, y 7.0, deg 7.6, scale 1; at `d = 3`, x 40, y 23.9, deg 14.

In the page:

- The story at 768×1024, at rest: a card not in the middle is laid out 150px wide (`offsetWidth`), its neighbor's center
  99 less or more by no more than 5 (`offsetLeft`; the step is 95.2, and a pair across a change of group stands half a
  step wider and is not counted), and the sheet does not scroll (`scrollHeight` no more than 1 over `clientHeight`).
- At 1000×1366, at rest on the thirtieth card: of the cards whose center is inside the row, each on the right is turned
  more than the one before it, and each on the left less than the one after it. (Today those past the third are alike.)
- Upright, a card is laid out 104px wide `[holds]`.
- At 844×390 with the landscape layout, a card is laid out 104px wide `[holds]`.
- Upright and at 768×1024, at rest on the thirtieth card, no card in view passes the row's bottom by more than 1px
  `[holds]`.
- At 768×1024, at rest on the tenth card, the window made 1000 wide: the same card is the middle within 1 second
  `[holds]`.
- At 768×1024 with the hand open, the window made 800 tall: a card's `offsetWidth` stays what it was
  `[holds]`.
- `/guide/cards` at 768×1024: a card in `.kb-cb-row` is laid out within 1px of the width the table's rule gives for that
  row's own `clientWidth` (the row is narrower than the window: 700px gives 141).
- There, the next-card button brings the second card to the middle `[holds]`.

Acceptance: engine/ui/cards/row-geometry.acceptance.test.ts, e2e/hand-circle.acceptance.spec.ts

By eye, before it merges: the arc on a phone, upright and on its side, and on a tablet or a window 600 to 1000px wide,
against pictures 1 to 3.

## Task 3. The deal and the gather

Model: sonnet
PR: 3

**Files:** `engine/ui/cards/Hand.tsx` (a new prop, `shown`), `engine/ui/cards/arc.ts` (`dealOffset`),
`engine/ui/frame/Hud.tsx` (the drawer's layout effect), `engine/ui/frame/frame.css` (the row while
`data-kb-dealing`).

- `Hand` takes `shown?: boolean`, by default `open`; the HUD passes `handShown` (open, or leaving). The poses' effect
  follows it, so they end when the drawer is hidden and not when the close begins. `open` still decides measuring,
  focus, settling and the opening card.
- The Hand's layout effects run before the HUD's, and a view timeline has no time until the next frame. So the poses are
  written on the cards as the hand opens and stay there under the animations, which win over them; `getBoundingClientRect`
  then reads the arc in the HUD's effect. They are cleared when the poses end.
- `dealOffset(v, deg, scale)` is `v` turned by `-deg` and divided by `scale`, since a card's `transform` is drawn inside
  its `rotate` and `scale`. The HUD reads the two from the card's computed style. On the Main board they are none and
  the offset is `v`.
- On the phone, while `data-kb-dealing` is on, the row has `padding-bottom` larger by, and `margin-bottom` smaller by,
  `--kb-hand-fall`, the distance from the row's bottom to the sheet's bottom edge (past its padding), which the HUD sets as a run starts and
  takes off as it ends. The row's own box takes no press then; its cards do.
- `e2e/hand-exit.spec.ts` and the Main board's deal must not change.

Boundary: engine/ui/cards/arc.ts, engine/ui/cards/Hand.tsx, engine/ui/frame/Hud.tsx

Spec: motion on; the story, upright. A card is *waiting* from the first frame of a run until its
computed `transform` first changes from what it was in that frame. The tests stop the page's clock and step it 16ms at a time, reading
after each step.

```ts
// engine/ui/cards/arc.ts
/** An offset on the screen, as the `transform` of a card that is itself turned `deg` degrees and scaled by `scale`. */
export function dealOffset(v: { readonly x: number; readonly y: number }, deg: number, scale: number): { readonly x: number; readonly y: number };
```

- `dealOffset({ x: 100, y: 50 }, 0, 1)` is the same offset; with `(0, 2)` it is `{ x: 50, y: 25 }`; with `(90, 1)` it is
  `{ x: 50, y: -100 }`. Turned by `deg` and scaled by `scale`, the result is always `v` again, within 0.001.
- **A close keeps the arc.** At rest on the eighth card, the hand closed: in every frame in which it is waiting, the
  middle's center is within 6px of where it was and its drawn width within 4px. (Today it falls about 55px.)
- **An open leaves from the button.** With the hand closed and opened again: in every frame in which it is waiting,
  the first left out, the center of the last card in view is within 8px of the hand button's.
- **The cards are seen on their way.** While the sheet has `data-kb-dealing`, on an open, the row's bottom is within 24px
  of the sheet's bottom, or below it. At rest the row ends above the line: its bottom is no more than 1px below the
  line's top.
- **Nothing else moves for it.** The Vending Machine button's distance from the line's top is the same, within 1px,
  during an open and at rest `[holds]`.
- Closed, opened again and at rest, no card has an inline `transform` `[holds]`.

Acceptance: engine/ui/cards/deal-offset.acceptance.test.ts, e2e/hand-deal.acceptance.spec.ts

By eye, before it merges: opening and closing on a phone, from the first card and from the middle of a full hand, under
both feels, and on its side. The owner also looks for the frame of the board on Brave (#1886).

## Task 4. Focus and fingers

Model: sonnet
PR: 4

**Files:** `engine/ui/cards/Hand.tsx` (`settle`), `engine/ui/cards/swipeRow.ts` (`useSwipeTouch`'s `onTouchEnd`).

- When the row lands (`settle` finds it on its card), and `document.activeElement` is the button of another card of the
  row, the middle's button is focused with `preventScroll`. Its `onFocus` finds the row there and moves nothing.
  `scrollend` can run `settle` before that frame's `pose` has moved the middle, so `settle` brings the middle up to date
  first; focusing a stale one would scroll the row back.
- `onTouchEnd` with a finger still in `e.touches` leaves the row touched, starts the trail again from that finger, and
  gives no flick. The Cards page's row shares it.

Boundary: engine/ui/cards/Hand.tsx, engine/ui/cards/swipeRow.ts

Spec: (the story, upright)

- The hand open with its first card focused, the row scrolled to the sixth card and at rest: the sixth card's button has
  the focus, and the row has not moved from it a second later.
- Then Right: the seventh card has the focus and is the middle.
- The focus on Close, the row scrolled to the sixth card and at rest: Close has the focus `[holds]`.
- `useSwipeTouch`, in a component of the test's own: after a touch start with two fingers and a touch end that leaves
  one in `touches`, `touching.current` is true, `flick.current` is 0 and `settle` has not been called 500ms later. After
  the last finger's touch end, `touching.current` is false and `settle` is called within 500ms.
- One finger down and up: `touching.current` is false after, and `settle` is called within 500ms `[holds]`.

Acceptance: e2e/hand-focus-follows.acceptance.spec.ts, engine/ui/cards/swipe-fingers.acceptance.test.tsx

## Review focus

- React and `markMiddle` write the same elements: a render in the middle of a flick (a card armed, a refresh of the
  hand, a chip) must leave the marks right, and a card that leaves and comes back must not keep an old one (Task 1).
- A stale handler: a memoized card must not close over an old `armed`, `order` or `instant` (Task 1).
- A press that ends a flick: what counts as the middle is the row's at the press, and not the line's (Task 1).
- The pose and the scroll sums must use one geometry: a resize between them, or a scrollbar that takes room, would settle
  the row beside a card (Task 2).
- Text of 150% and more puts the Phone board on a desktop's window: the row can be 1440px wide, with a mouse and no
  touch (Task 2).
- An open reversed at once by a close, and the reverse: the poses, `--kb-hand-fall` and the inline transforms each go
  back once (Task 3).
- Motion Off: no run starts, so nothing of a run may be left set, and the poses still end when the drawer hides (Task 3).
- A screen reader's own swipe through the cards moves its cursor and perhaps not the focus: moving the focus at rest must
  not pull its cursor back (Task 4).
