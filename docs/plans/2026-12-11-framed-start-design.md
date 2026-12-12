Record, written 2026-12-11.

# An effect starts when its post is framed: design

Steel Chair throws its chairs, and Glitter Bomb sets off its burst, once the reader is looking. Each card decides that
in its own way, and both decide too early. Steel Chair starts once any part of the post's words has been in the
middle 60% of the window for 300 ms (`ARM_ZONE`, `instances/divided-world/ui/steel-chair/Effect.tsx`). So a post whose
top has just crept past the window's bottom fifth counts, and the chairs fly and land on a floor the reader cannot see.
Glitter Bomb starts once its burst point has been in the same middle band for 300 ms (`ORIGIN_ZONE`,
`instances/divided-world/ui/glitter-bomb/Effect.tsx`), however little of the post is on screen.

This design gives the engine one test of "the post is framed", and has both cards use it. The owner settled it in one
session, from a question asked in chat ("Is there any way that we could make steel chair wait until the post is more
framed in the viewport before playing the animation?").

## 1. What was decided

**Framed is 85% of the post's content area, or 85% of the view.** The box judged is the post's content area, the
bordered box an effect fills (CLAUDE.md, "An effect fills the post, border to border"): the post's body in a thread,
the box's area in a spun thread's ORIGIN box, and the effect's own host only where there is no content area (Stick
Around's view). That is the box Steel Chair throws in and the box Glitter Bomb covers, not the words inside it. It is
framed when at least 85% of its height is in the clear view, or when the part of it in the clear view is at least 85%
of the clear view's height. The second half is for a post taller than the window: such a post can never show 85% of
itself, but it is framed once it fills the screen. Weighed: the whole area (100%), which waits on a pixel of border and
never fires for a post just taller than the window, and the current middle band, which is the problem. The owner chose
85%.

**A tall post does not wait for its floor.** Steel Chair's chairs land on the content area's bottom border. On a post
taller than the window, the run starts once the post fills the screen, wherever the floor is. Weighed: waiting until
the floor is also in view, so the landing is always seen. The owner chose not to wait: "It's kind of a good gag if you
just hear them hit the floor, then scroll down and see."

**The clear view, not the window.** What the window shows is covered at the top by the board's fixed bars (the title
bar and the browser toolbar, or the glass's sticky menu bar) and at the foot by the HUD. A post half under the HUD is
not half seen. The clear view is the window less the root's `scroll-padding-top` at the top (where the page already
declares what covers its top; `engine/ui/cards/clear.ts` reads the same), and less the larger of the root's
`scroll-padding-bottom` and the HUD's measured height at the foot (`engine/ui/frame/hud-inset.ts`). Only height is
judged: the page never scrolls sideways (`.kb-frame` clips its overflow).

**The 300 ms wait stays.** Both cards still wait 300 ms once framed before they start, so a scroll that only passes a
post fires nothing. Steel Chair's wait restarts if the post stops being framed before the 300 ms are up; Glitter Bomb's
wait is timed by its loop's clock, as now.

**Glitter Bomb waits for the post framed and the burst point on screen.** Its burst flies out of one seeded spot, and
the joke is seeing it go off. So the burst waits until the content area is framed and the burst point is inside the
clear view as well. On a short post that is the same as Steel Chair. On a tall post that fills the screen with the spot
off it, the burst waits for the reader to scroll the spot into view. Weighed: framed alone, which lets a tall post's
burst go off out of sight; and leaving Glitter Bomb as it is. The owner chose framed and the spot on screen.

**One engine watch.** The test is the engine's (`engine/ui/cards/framed.ts`), named for no card, so the next card that
starts an animation on sight uses it rather than growing its own band. It takes the area and, optionally, a spot that
must also be on screen, and reports framed or not. It reports when the answer changes, never on every scroll step, so
a card's 300 ms wait is not restarted by scrolling inside the framed range.

**How it measures.** An `IntersectionObserver` reports a share only at the thresholds it was given, so a post many
screens tall can pass from "fills 80% of the screen" to "fills it all" between two thresholds and never be reported
framed. So the watch measures the box itself. One `IntersectionObserver` with no margin and no threshold tells it when
any part of a watched area is in the window. While one is, a page-wide scroll and resize listener (passive, capturing,
coalesced to one animation frame, attached only while some watched area is in the window) measures each such area's
rect, and its spot's, against the clear view. A change of the HUD's height or of the area's own size measures again.
An area wholly out of the window costs an observed element and nothing per scroll. The same pattern holds It's Curtains'
tall curtains (`watchTall`, `instances/divided-world/ui/its-curtains/Curtain.tsx`).

**Reduced motion starts on any sight.** Under reduced motion Steel Chair draws its pile at rest with no flight, and
Glitter Bomb places every flake at once. There is nothing to wait for, and waiting for the frame would make the chairs
appear while the reader is looking. So under reduced motion Steel Chair draws its pile once any part of the content
area is in the window, before it can be seen whole. Glitter Bomb already places its flakes at once under reduced motion,
and is unchanged. This was decided in the session as what the reduced-motion design already intends ("there is nothing
to time"). The owner may overrule it in review.

**Unchanged.** A Steel Chair run is still cleared when the post wholly leaves the window, and coming back starts a new
one. A curtain over the post still holds both cards. A play's moment, in a thread or in an ORIGIN box, is judged
against its own content area as a live post is. With no `IntersectionObserver` (a server render, an old browser), the
watch reports framed at once, as `watchInView` reports in view, so the effect runs rather than freezing.

## 2. The rules this touches

- **The layers.** `framed.ts` is engine and names no card or instance. Steel Chair and Glitter Bomb are Divided World's
  and call it, as they call `watchInView` today.
- **The masks.** Nothing is read from the server, sent, or computed from anything but the reader's own window and the
  boxes on it.
- **Ways out.** No state is added for a player, a character or a post. An effect waiting to start is waiting on the
  reader's own scroll, and every post can be framed: one shorter than the clear view fits in it whole, one taller fills
  it, and the page is padded at its foot by the HUD's height (`engine/ui/frame/frame.css`), so the last post can scroll
  clear of the HUD. A burst point is inside its content area, so it can be scrolled into the clear view too.
- **Accessible path.** Neither card is an obstacle; both are decoration. Reduced motion is handled as above.
- **Weighed at a busy instance.** The cost grows with the posts carrying these cards that are on screen at once, never
  with the thread's length: an area out of the window is measured on no scroll. Glitter Bomb stops watching once its
  burst has fired. Each measure is one rect read per watched area on screen (two with a spot) and one read of the
  root's style, shared by all of them in a frame.

## 3. Open

Nothing.
