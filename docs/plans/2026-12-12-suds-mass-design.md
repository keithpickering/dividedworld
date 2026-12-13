Record, written 2026-12-12.

# The suds as lather, not particles: design

The owner's question (2026-12-12): the weak point of Whoops!'s washing is the suds, which are "still clear they are very
simple particles" after the blur and the scaling. This design replaces how the lather and the running water are drawn.
It was settled with the owner on a bench, `docs/research/2026-12-12-whoops-suds-bench/01-bench.html`, which draws the
suds as shipped beside the proposal; the owner's word on it: "Looks good! Drop size can be 1.0x."

It follows `docs/plans/2026-11-06-whoops-refinements-design.md` (section 7, the suds) and
`docs/plans/2026-11-12-whoops-followups-design.md` (section 1, the suds canvas is the near bands' span; section 2, a
page measures its own pace). Its plan is `docs/plans/2026-12-12-suds-mass-plan.md`.

## 0. Where it starts

Read on `main` at `instances/divided-world/cards/whoops/suds.ts`:

- A wash spawns lather as clusters of three to seven cells. Each cell is one pre-rendered circle (`foamSprite`) with its
  own shading, its own outline and its own highlight, drawn from one of eight blurred copies as it dies.
- Cells never join: two that overlap are two outlined circles.
- A cell, once laid, is never moved by a later stroke. The sponge passes through it.
- A cell dies by shrinking and fading where it sits.
- A drip is a straight run at a growing speed (`kind: 'run'`), and the wet sheen is the washed path at 30% of one
  color.

Adding cells would not help: what gives them away is that each is independent, not how many there are.

Two cards call the module: Whoops! (`cards/whoops/Effect.tsx`) and Graffiti's wall (`cards/graffiti/Effect.tsx`), each
through `register`, `unregister`, `wash` and `puff`.

## 1. Lather is one mass

**Decided.** Every live cell adds a soft amount of lather to a grid, and one pass over the grid makes the picture.

- A cell's amount is highest at its middle and falls to nothing at its reach (2.9 times its radius). Amounts add.
- Where the amount passes one half there is foam. A cell alone is a round blob of about its own radius; cells that
  touch are one body with one edge.
- The body is lit as one surface, from the slope of the amount, by the light the ink and Steel Chair's dent already use
  (from the upper left). The amount is pressed flat as it piles up, so deep lather is a smooth top and not a heap of its
  cells. Its edge is a soft line, and thin lather is a little see-through.
- Lather made over ink takes a little of the ink's color, as today's does.

- **Alternative weighed: more particles** (rejected). More of the same circles, at more cost.
- **Alternative weighed: the blur-and-contrast trick on the canvas** (a CSS or SVG filter that fuses blobs; rejected).
  No script cost, but the filter recolors what it fuses, cannot light the result, and filters are the slow path on
  Safari.
- **Alternative weighed: WebGL** (rejected). A page can hold many splatted posts and a browser gives a page about
  sixteen contexts.

## 2. The sponge pushes it

**Decided.** A stroke clears lather from its own middle and leaves it along its two edges.

- New lather is laid mostly along the brush's rim: about four clusters in five, at 0.72 to 1.1 brush radii from the
  path, on either side. The rest fall anywhere across the brush, as today. A dab (no travel) lays a ring.
- Lather already lying within 0.8 of a brush radius of the stroke's path is sent out to the rim and a little along with
  the stroke. It travels there over a fraction of a second; it does not jump. A cell already on its way out is not sent
  twice.
- The sponge takes some up: about one cell in eight it passes over has its end brought nearer.

This is why each cell is its own particle now, where today a cluster is one particle holding its cells.

## 3. It is bubbles, and it dies as lace

**Decided.** The mass is drawn as packed bubbles, 7px across, and thin lather opens into holes.

- One tile of bubbles is made once per pixel density: for each texel, how near it is to the wall between two bubbles,
  a number that is its bubble's own, and which way its bubble's dome leans there. The mass looks its texels up by their
  place in the post, so the bubbles stay where they are as the lather thins over them.
- The domes bump the mass's lighting a little, and the walls are a touch darker.
- Each bubble opens when the lather over it is thinner than that bubble's own number allows: its inside goes clear and
  only its walls stay. So thin lather is a net of bubbles, and thick lather is whole.
- A cell no longer shrinks. From 60% of its life its amount falls to nothing while its reach grows by a third: the
  lather thins and spreads, and the lace follows.

Lather still slides down the post at 3px a second and lasts about 2.2s.

## 4. Wetter water

**Decided.**

- **Drips** wander a little from side to side, stall and start again, thin as they leave their trail, and take up the
  beads they run into, growing as they do.
- **Beads** are left where the wash went and where a drip stalls. A small one dries where it sits. One too heavy to sit
  starts to run.
- **Drops** are drawn clear in the middle and darker at the edge, with a glint up and to the left and gathered light
  down and to the right, in the ink's dirty water.
- **The wet sheen** is a thinner film with a lit edge up and to the left and a shaded one down and to the right. A
  drip's trail is part of it.
- Drop size is the bench's 1.0× (the owner, 2026-12-12). Drips stay at 2× the first bench's rate (the owner,
  2026-11-06).

Bubbles, their pops and spray, the sponge cursor's own drips (`cursor.ts`) and every sound are unchanged.

## 5. What it costs, and how a slow device is spared

**Decided (the owner picked each).**

- The amounts are kept one to a CSS px, over only the box the live lather takes inside the canvas's span. Nothing is
  sized to the post.
- The picture is made at the suds canvas's own density, at most 2 canvas px a CSS px.
- It is made again every other frame. Lather moves slowly, and the bubbles and the water over it still move every
  frame.
- **The page times its own mass pass.** When the first 30 passes of a page average over 6 ms, the mass is drawn at 1
  canvas px a CSS px for the rest of that page's life. It does not climb back, so the foam never switches while a
  reader looks. The timing is this page's own, of its own work; it is sent nowhere and reads nothing private.

- **Alternative weighed: fixed at screen density** (rejected). A slow device pays the full cost with no way down.
- **Alternative weighed: always 1×** (rejected). About half the script cost, and visibly softer bubble walls on a dense
  screen.
- **Alternative weighed: climb back when the page speeds up** (rejected with the owner). A visible switch for a gain
  that only matters after the scrub is over.

Measured on the bench in headless Chromium with no GPU, at density 2, on a five-second scripted scrub: today's suds
1.5 ms of script a frame; the proposal 6.2 ms at these settings, 10.1 ms drawn every frame, 3.3 ms at 1×. The numbers
are relative: that machine is slow, and the bench shows live numbers on any device.

**At a busy instance's scale.** The cost does not grow with players, posts or Acts. It grows with the lather a reader
is making, and a reader scrubs one post at a time. The page-wide caps bound it: 2,400 lather cells, the oldest dropped
first, and 900 other particles. A post holds its mass picture only while it has lather.

## 6. Both cards

**Decided (the owner).** Whoops! and Graffiti both get the new lather and water. The module stays one module with one
look; nothing of the old lather is kept. Neither effect's code changes: they call `register`, `unregister`, `wash` and
`puff` as today.

## 7. The rules

- **Layers.** All of it is instance code under `instances/divided-world/cards/whoops/`. The engine does not change and
  no interface is added.
- **An effect fills the post.** The suds canvas is where it was, placed and sized as today.
- **An obstacle blocks only what it sits on.** The suds cover nothing in the cover contract, as today: they are drawn
  over the post, take no input, and are gone in seconds. The ink is what covers, and it is untouched.
- **Accessible paths.** Reduced motion spawns nothing, as today. The wash, its timing and its keyboard path are
  untouched.
- **The masks.** Nothing here is sent, saved or read from a server. The lather is placed by the generator the effect
  hands over (its context's chance), and the pass's timing is local.
- **Ways out.** No state is added.
- **Portable.** Plain TypeScript and a 2D canvas.
- **Screens and copy.** None: the board's own effect, with no words.

## 8. Open

- **The lens.** The bench also drew the largest drops as lenses that bend the words and ink under them, by the
  displacement filter Steel Chair's dent uses. Left out with the owner on 2026-12-12: at drop size 1.0× a drop is 3 to
  8px wide and the bend barely shows; the engine's bend is single-owner (`setBend`, `engine/ui/cards/body.ts`), so a
  dent and a lens on one post would need the engine to sum bends; moving lenses repaint the filter over the whole words
  box each frame; and the filter is off on Safari and every iPhone browser (`filterTrusted`). No issue is filed. It is
  taken up, if ever, as its own design, starting from the bend's ownership.
- **The bench's ink** washes away in one pass. That is the bench's plain mask; the game's ink field is not part of this
  design.
