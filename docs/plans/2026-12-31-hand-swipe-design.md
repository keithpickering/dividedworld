Record, written 2026-12-31.

# The phone's hand, swiped: design

The owner asked for a look at how the phone's hand scrolls, stands on its arc and animates, and then reported four
things of their own: a frame of the board behind the hand after it opens, on Brave; frames dropped on a quick flick on
an older phone; a quick flick that sometimes shows the cards in "a straight tilted line" until it settles; and an arc
that looks odd between a phone and a desktop. This record settles what changes. It amends section 3 of
`docs/plans/2026-11-13-phone-hand-design.md` (the arc's numbers); the rest of that design stands. The plan is
`docs/plans/2026-12-31-hand-swipe-plan.md`.

What the owner decided is marked **(owner)**. The rest is the session's, from what it measured.

Pictures, in `docs/research/2026-12-31-hand-swipe/`. In 1 to 3, today is on the left and the design on the right; they
are mockups laid over the real page, so in some the line under the cards names the wrong card.

- `1-tablets-today-and-designed.jpg`: 600, 768 and 1000px wide.
- `2-landscape-today-and-designed.jpg`: 844×390.
- `3-portrait-today-and-designed.jpg`: 390×844.
- `4-tilted-line-reproduced.jpg`: the tilted line, a flick back above and a flick on below.
- `5-close-and-open-frames-today.jpg`: the first frames of a close, above, and of an open, below.

## 1. What was measured

In Chromium, on the story `Frame/Hand arc`, `PhoneEveryKind` (59 kinds), at 390×844 unless said. It was a development
build on a machine with no graphics hardware, so the times compare with each other and with nothing else. Nothing was
measured on iOS or on the owner's phone.

- **A flick redraws the hand.** The middle card is React state, so each time it changes the whole hand renders, and
  every card's place in the stack is written again: one card crossed restyled 59 of 59. With the processor slowed 4
  times, script and style together took 0.8 to 1.5 seconds of the main thread in one flick. Slowed 6 times, single
  stalls reached 0.78 seconds, and the row moved as many as 15 cards in one.
- **The tilted line is a pose that came late.** Where the browser has no view timeline, a script writes the poses, and a
  card outside the range is left at the edge pose, turned the full 18 degrees. In a stall those cards scroll into view
  as they are. Forced, it looks exactly as the owner says. With view timelines the same stalls never showed it. Which of
  the two the owner's phone runs is not known.
- **Hiding the art made no difference that stood out from the noise**, nor did dropping the shadows or the plates' blur.
- **A close flattens the arc in one frame.** The Hand ends the poses as `open` turns false, while the gather has yet to
  play. The middle card falls 55px and shrinks.
- **The deal starts beside the hand button**, 40 to 70px off. The offset is measured before the poses are drawn, and
  then the pose turns and scales it. The row also clips the cards until they are inside it, so they seem to rise from
  its foot.
- **Focus stays where it was.** After a swipe the opening card still holds the focus, so Right goes to the second card,
  and focus given back to that card pulls the row to it.
- **A second finger lifted** marks the row as untouched while the first is still on it (read, not reproduced).

## 2. The arc (owner)

The cards stand on a true circle. Its size is set so that a card whose middle is at the row's edge turns 14 degrees, at
every width. Upright phones look much as they do now. Past the edge the pose holds.

| Alternative | Why not |
|---|---|
| **Larger cards, and a circle that reaches the screen's edge (chosen)** | |
| Larger cards alone | At 1000px five cards still stand each side, and the arc stops bending at three. |
| The Main board's fan on a tablet | A card there is read by hovering, and a finger cannot hover. |
| 18 degrees at the edge | Offered; the owner chose 14. |

**The card's size.** A card is 104px wide up to a row 430px wide, grows evenly to 150px at 768px, and stays there. A
short window holds it back the same way: 104px up to 750px tall, 150px from 850px. The smaller of the two wins, so a
phone on its side keeps its small cards. The step between cards, the lift and the push grow with the card. The height is
read when the hand opens and when the width changes, and not when the height changes alone, so a browser's address bar
sliding away never resizes a card under a finger.

**The lift is rounded at the top.** Today it rises and falls in straight lines, so the middle card turns a sharp corner
at its height. It follows a cosine instead.

**The Cards page's row** draws the same cards on the same arc by design, so it takes all of this too.

## 3. The flick

- **Nothing is drawn again while the row moves.** One function marks the middle on the cards' elements. The stack is
  numbered so that crossing a card changes that card and its neighbor: left of the middle a card's number rises with its
  place, right of it it falls, and the middle is above all.
- **The line under the row waits.** It changes once the same card has stood in the middle for 100ms, or the row is at
  rest. A slow drag still reads each card.
- **A card out of view waits upright**, where a script writes the poses. If it still comes late, it is plain, not
  crooked.
- **The art stays (owner).** Hiding it would look worse and was not shown to help.
- **Every card keeps its own animation.** Animating only the cards near the middle, as the Cards page does, was weighed
  and dropped: a stall carries the row past any such range, and the cards beyond it would have no pose.

## 4. Opening and closing

- The poses hold until the drawer is hidden, so the cards gather from where they stand on the arc.
- Each card leaves from the hand button's middle, and gathers to it. The offset is turned and scaled back by the card's
  own pose first.
- While the cards travel, the row's box reaches down to the sheet's foot, so they are seen crossing the sheet. What is
  laid out does not move, and a press on what is under them still lands there.

## 5. Focus and fingers

- Where a card in the row holds the focus and the row comes to rest on another, the focus goes to that one. Focus held
  anywhere else is left alone, and nothing moves while the row does.
- The row is let go only when the last finger lifts.

## 6. What stays

- Cards near the middle move faster than the finger (about 2.4 times), because of the push that hides two cards changing
  which is on top. Neither this nor the settle that follows a flick was objected to.
- No CSS snap, for the reason `frame.css` gives.

## 7. The rules

- **The layers.** All of it is the engine's. No interface is added and no instance file changes.
- **The masks.** No request, payload, event or timing outside the page is added, and only the player's own cards are
  read.
- **No player is ever stuck.** No state is added. The hand closes as it does today.
- **An accessible path.** The keys, the names and the dialog are as they were; focus follows the card being read.
- **The scale of a busy instance.** A crossing costs two cards however many kinds are held. Opening makes one animation
  a kind, as today.

## 8. Open

- **The frame of the board after the hand opens, on Brave.** Issue #1886: never reproduced in Chromium, and closed on
  2026-12-18 when the owner saw it gone. It is back by the owner's report. It needs a trace from that phone
  (`chrome://inspect`, the Performance panel with screenshots) before any fix, so the plan has no task for it. Task 3
  changes the same animation, so it is worth looking again after that lands.
- **The tilted line on the owner's phone**, if it is not the script's poses. Task 1 is checked there by eye.
- **Frames still dropped after Task 1.** Then the next thing to measure is the drawing itself, on that phone.
