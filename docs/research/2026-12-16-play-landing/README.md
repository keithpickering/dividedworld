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
  (`instances/divided-world/ui/cards/<key>/art.webp`) and the glass's two faces into `play-landing.html`.

## What it shows

One post, and a card played on it. The cover shuts over the post's content area, the effects change under it, and it
opens on the new state. Three covers:

- **Thrown card.** The played card is thrown at the post and lands; its own color floods the area from under
  it, a pane of the glass; the card falls off the bottom of the frame and pulls the flood down with it.
- **Blinds.** Horizontal blinds in the flavor's color, a period page transition, with a plate naming the card.
- **Dissolve.** A random dissolve in tiles of the flavor's color, in and then out, with the same plate.
- **Today**: the swap as it is now, with Whoops!'s flat frames, to compare.

The owner chose the thrown card (2026-12-16); the other two stay on the bench to compare, marked "left".

Three stings, after the owner's note on the first set (a page's plain oscillators): "it would be good to lean into the
metallic/glassy/musical feel of the reaction and reveal themes. Maybe a major 7th for Sweet, half diminished 7th for
Salty, Dominant 7sus4 for pepperoni". The synth is now the glass bench's, copied from the class chords' bench
(`docs/research/2026-12-15-class-chords/bench.html`): the struck pane, the struck steel, the click, air, the thump and
the room. Each sting is air while the cover shuts, then its chord on D struck a note at a time from the moment it
shuts, and the whole chord together in glass an octave up a beat after the last strike:

| Flavor | Chord | On D | Shape |
| --- | --- | --- | --- |
| Sweet | major 7th | D F♯ A C♯ | Glass from D4, rising, the seventh the brightest, sparkle over the tail |
| Salty | chosen on the bar | see below | Steel from D3 |
| Pepperoni | dominant 7th sus4 | D G A C | Steel under glass: root and fifth together, the fourth and seventh off the beat, the fourth again on top |

The owner on salty's first chord, the half-diminished 7th falling to a late low root: "m7♭5 leans tragic—it sounds like
being on the receiving end of sabotage rather than enjoying the dig. Could we try a minor 6th, dominant 7b5, or dominant
7b9, something like that?" The bar now has four for salty. The three new ones keep the low heavy root on the hit and
climb to their sour note, struck last and hardest:

| Salty's chord | On D | Top note |
| --- | --- | --- |
| Minor 6th | D F A B | The sixth |
| Dominant 7th ♭5 | D F♯ A♭ C | The flat fifth an octave up, a tritone over the root |
| Dominant 7th ♭9 | D F♯ A C E♭ | The flat ninth, a half step over the octave |
| Half-diminished 7th (the first try) | D F A♭ C | Falls from the seventh; the root drops in late |

The owner, 2026-12-17: "the bench, if I recall, has blue for salty and pink for sweet, which is the opposite of the
actual color scheme. It's also a bit board-themed, when these meta stings on the board should be Glassy." So the
landing is now drawn in the glass over the board's post: the thrown card is a stand-in for the engine's `Postcard` (a
near-black card ringed and glowing in its own color, the flavor's tag skewed, the name in Anton on a skewed plate),
and the flood is a frosted pane in the card's own color (sweet cards the glass's cyan, salty its Salty pink, pepperoni
`#d24a2c`), lit from above and violet from the floor, with the glass's seam along its top edge as it falls. The
blinds' and the dissolve's plate became a glass tag in the same way. `build.mjs` packs the glass's two faces (Anton and
Barlow Condensed, from `instances/divided-world/ui/fonts/`) with the art. The post, the effects' sketches and the
sounds are unchanged.

The beats at Smooth are 300ms shutting, 280ms held and 440ms opening; Snappy plays them at half the time, as the
glass's entrances do; Off swaps at once and plays the hit alone, quieter.

## How real it is

Not real: the post is drawn by hand in the house colors (the landing over it in the glass's), the three effects are sketches, the card's face is a stand-in
around the card's own art, and the sounds are made in the page and are not rendered files. One width; no phone layout;
no ORIGIN box.
