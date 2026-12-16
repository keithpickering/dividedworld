# A play landing: a bench

Record, written 2026-12-16. A mockup for the owner, not a change to the engine and not a design.

The owner's ask: "I want to explore/prototype the idea of adding more impact to initial card plays. [...] The final
effect looks great, but there's no fanfare for initiating it. [...] we would probably have more success with a
universal system: three audio stings (sweet, salty, pepperoni) and a short transition animation for the post that takes
any arbitrary current state of effects and smoothly reveals the updated state. To remain universal this type of
animation is usually a 'cover' of sorts." The earlier discussion is #1687.

## What is here

- `play-landing.html`: the bench, one file with nothing to fetch. Open it in a browser.
- `bench.src.html`: its source. `build.mjs` packs it with three cards' art
  (`instances/divided-world/ui/cards/<key>/art.webp`) into `play-landing.html`.

## What it shows

One post, and a card played on it. The cover shuts over the post's content area, the effects change under it, and it
opens on the new state. Three covers:

- **A. Thrown card.** The played card is thrown at the post and lands; its flavor's color floods the area from under
  it; the card falls off the bottom of the frame and pulls the flood down with it.
- **B. Blinds.** Horizontal blinds in the flavor's color, a period page transition, with a plate naming the card.
- **C. Dissolve.** A random dissolve in tiles of the flavor's color, in and then out, with the same plate.
- **Today**: the swap as it is now, with Whoops!'s flat frames, to compare.

Three stings, synthesized in the page and tuned to D as the glass's sounds are. Each is a lead-in as long as the cover
takes to shut, then a hit as it shuts: sweet (a shimmer, then a bell up the D major chord), salty (air falling, a thud
and two low minor stabs), pepperoni (a slide whistle, a tritone clank, a rimshot and a sagging boing).

The beats at Smooth are 300ms shutting, 280ms held and 440ms opening; Snappy plays them at half the time, as the
glass's entrances do; Off swaps at once and plays the hit alone, quieter.

## How real it is

Not real: the post is drawn by hand in the house colors, the three effects are sketches, the card's face is a stand-in
around the card's own art, and the sounds are a page's oscillators and not rendered files. One width; no phone layout;
no ORIGIN box.
