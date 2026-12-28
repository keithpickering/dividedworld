# The tips on one post, from the outside in

Record, written 2026-12-23.

One post on the front door wearing Graffiti, It's Curtains and Tune It Out, played in that order, for issue #2410. The
owner had seen the wall's tip over a set and a curtain: "the hint tip is not describing the topmost effect."

![The tips in order, before and after](tips-in-order.webp)

Each picture is taken three seconds after the step its caption names, at 1280 pixels wide. "Before" is main at
3315153c; "after" is that commit with the fix. The post is the story `e2e-tip-pile--pile`
(`e2e/tip-pile.board.stories.tsx`), and `e2e/tip-order.spec.ts` holds the order.

- **Before:** the tip is "Tag the wall, or scrub it!" at all three steps, though the wall cannot be reached until the
  last. With that tip closed, "Open the curtain!" shows over the set, and nothing shows once the curtain can be opened.
- **After:** "Change the channel!", then "Open the curtain!", then "Tag the wall, or scrub it!". With the set's tip
  closed, nothing shows until the channel is found, and then the curtain's does.

At a phone's width a strip shows two marks and "+1", so on this post the set's mark is not on the page and the set has
no tip there, as before the fix. It still holds the others back until the channel is found.
