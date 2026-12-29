Record, written 2026-12-26.

# What a notice about the player's own press looks like

Stills for issue #2657, taken from the e2e build of the branch `claude/fix-notice-look-2657`, in Chromium, with motion reduced. Each picture but the last shows the light mode over the dark; a wide screen (1440 by 900) is on the left and a phone (390 by 844) on the right, both cropped to the corner the notice stands in.

- `play-went-through.webp`: it worked, cyan with a check.
- `play-did-not.webp`: it did not, pink with a cross.
- `reply-did-not.webp`: a reply that did not go through, the same pink and cross. Before, it had the cyan edge and a quote's bubble.
- `play-no-answer.webp`: not known yet, yellow with a question mark. Before, it had the pink edge and the crossed card, which would now read as a failure.
- `forced-colors.webp`: the first two on a wide screen where the device picks the colors: the check and the cross tell them apart, in the text's own color.

The lost answers were given by the script that took the pictures, through the fake's own switch for them. The script also held a play's answer until its form was closed, gave the demo player cards and Aura, and sent the browser's `online` event so the page asked what came of the press.
