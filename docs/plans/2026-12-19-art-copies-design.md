Record, written 2026-12-19.

# Card art copies: design

The owner reported that the cards in the Hand pop in on the animated cards as the hand opens. This design gives every
raster card, card back and pack picture two smaller copies, lets the browser pick the copy that fits the width it draws
at, and has the Hand decode its pictures while its drawer is closed. Its plan is
`docs/plans/2026-12-19-art-copies-plan.md`.

## 1. The root cause

The first guess was that the hand's pictures only start to load when the drawer opens. A run of the demo world in
Chromium showed otherwise: the Hand stays mounted in the hidden drawer (`engine/ui/frame/Hud.tsx`), its `<img>`s are not
lazy, and `whoops/art.webp` and `stick-around/art.webp` were fetched about 3.2 s into the page's load, complete before
the hand button was pressed.

What arrives late is the decode. A browser decodes a picture the first time it paints it, and `decoding="async"`
(`engine/ui/cards/Postcard.tsx`) lets it paint the card's frame first and the art when the decode is done. Every card's
art is a 1080 by 1680 WebP (`specs/card-art.md`: "One file serves all four sizes"), and the largest a card is drawn in
the hand is 276 px wide (`SIZES` in `engine/ui/cards/template.ts`: slot 86, phone 104, fan 150, sheet 276). Measured in
the page: a full-size card art decodes in 15 to 20 ms on the container's CPU and takes about 7 MB decoded; the same art
at 300 px wide decodes in 2.6 ms. A phone is several times slower, the decodes run one after another, and a hand can hold
every card in the game at once (63 today), so the decodes land across the open animation.

## 2. Decisions

**2.1 The copies are made by a tool and committed.** `tools/make-art-copies.mjs` writes them beside each `art.webp`,
and `tools/check-card-art.mjs` holds them to their source. This is the haze's pattern (`tools/make-haze-assets.mjs`,
`tools/check-haze-assets.mjs`). Weighed: a Vite plugin resizing at build time (no files in git, but every build and dev
start pays the resize, and a copy is never seen in review), and a canvas downscale in the browser (every player still
fetches and decodes the full art once, which is the cost removed). Owner's choice: the tool.

**2.2 Two copies: 324 by 504 and 648 by 1008,** beside the 1080 by 1680 original. The art is 9:14, so these are the
widths that scale to whole pixels, at 0.3 and 0.6 of the original. At 1, 2 and 3 device pixels a card needs: slot 86,
172, 258; phone 104, 208, 312; fan 150, 300, 450; sheet 276, 552, 828. So the hand on a 1× or 2× screen and the phone
board at 3× take the 324 copy (about 0.65 MB decoded), a fan at 3× and a sheet at 2× take 648, and only a sheet at 3× takes
the original. Weighed: 216, 432, 648 and 1080 (a little less memory, one more file a card), and 324 and 1080 alone (a sheet
at 2× would still decode the original). Owner's choice: 324 and 648.

**2.3 The resampler is `@jsquash/resize`** (Squoosh's resizer in WebAssembly, Lanczos3, Apache-2.0), beside the
`@jsquash/webp` the tools already use (`tools/webp-wasm.mjs`). Copies are lossy WebP, as the originals are, and keep a
pack picture's transparent ground. Weighed: an area filter of our own (no dependency, a little softer). Owner's choice:
`@jsquash/resize`.

**2.4 One record per instance,** `instances/<name>/ui/art-copies.json`: for each folder with a raster art, the hash of
the `art.webp` its copies were made from and the hash of each copy. The guard fails when the art changed and the copies
were not made again, and says which command makes them. The license guard counts the copies as declared by their folder's
`art.json`, as a derivative under the same terms. An SVG art needs no copies, since it is sharp at every size.

**2.5 The copies reach the engine as fields.** A new `ArtCopy` (`{ src, width }`), and optional `canvasSet` on
`CardArt`, on the card back (`InstanceUi.cardBack`, `BackLook`) and on a pack's `PackArtLook`, beside `pictureSet` for
a pack's picture. Each card's `ui.ts` imports its copies beside its `art.webp`, and an instance test fails where a raster
art gives fewer than both. The engine cannot work the copies out from `canvas`, because the bundler names a built file by
its hash. Weighed: one generated module per instance (no per-card edits, one more generated file to keep in step), and a
Vite glob gathering the copies (card art would lean on a Vite-only feature, and a missing copy is silent). Owner's
choice: the fields.

**2.6 `sizes` is the card's own width.** A pure helper, `artSources` in `engine/ui/cards/art-sources.ts`, gives an
`<img>` its `src`, `srcSet` and `sizes` from the original, the copies and the width drawn; `artImageSet` gives a CSS
`image-set()` for a pack's canvas, which pack.css draws as a background. `Postcard` gains a `width` prop for the two
callers that set `--kb-pc-w` themselves (`engine/ui/trading/names.tsx`, `engine/ui/cards/Landing.tsx`). The board's scale
is not read: `useBoard` caps it at 1 (`engine/ui/glass/useBoard.ts`), so a card is never drawn wider than its width, and a
zoom that shrinks a card (the vending slot's) errs toward a larger copy, which costs a little memory and never blurs. The
session first told the owner the scale could pass 1, the owner chose width times scale on that, and the owner chose the
width alone once it was corrected. Weighed: a `ResizeObserver` per card (needs this as its start anyway, since a hidden
card cannot be measured), and a fixed density table per size.

**2.7 The Hand decodes its own pictures while closed.** With its drawer hidden (`open` false), the Hand calls
`decode()` on each card and pack picture in its list when the page is idle, once for each address the browser chose,
and again for pictures that change (a card that joins the hand, a switch between boards). A hidden `<img>` still picks
from `srcset`, so it decodes the copy the open hand will draw. A decode that fails is let go; the art is decoration.
Weighed: a shared preload helper decoding faces off the page (must mirror the `srcset` choice; the other screens that
would use it are not this design's), and no decode ahead (the copies alone; a slow phone might still show a late card).
Owner's choice: the Hand's own.

**2.8 Packs too.** A sealed pack stands in the same drawer and its picture is 1080 by 1680. Its `<img>`
(`engine/ui/vending/PackArt.tsx`) takes the same copies. `PackLight` keeps reading the full picture and the relief: it
decodes once a page at the pack's box size, capped at 540 by 840, and lights the pack from it.

## 3. The rules

- **The layers.** Engine: the types, `art-sources.ts`, `Postcard`, `PostcardBack`, `PackArt`, the Hand. Instance: the
  copies, the record, the imports in each card's `ui.ts`, the card back in `ui/index.ts`, `ui/packs.ts`. Tools: the
  make tool, the guards. The engine names no instance.
- **The masks.** Nothing is sent. The copies are static files every player fetches alike, and which copy a browser picks
  depends on its own screen.
- **Ways out.** No state is added.
- **No flag.** Each PR leaves the product whole: copies nothing draws yet, then optional fields nothing fills yet, then
  the instance filling them, then the decode ahead.
- **The world.** No screen changes how it looks: the same art, at the size it is drawn.

## 4. Not taken, and open

- A tiny blurred placeholder under each card, shown before its art. The owner took copies and decode-ahead; with both,
  a placeholder has nothing to cover except a first visit on a slow connection.
- A CSS sprite sheet. Over HTTP/2 a request costs little, a sheet is decoded whole to show any card, and a change to one
  card's art would send every card again.
- Decoding ahead for the Vending Machine, a pack's reveal and the Cards page. They draw the same `Postcard`, so they pick
  the copies; whether they also decode ahead is open.
- How long a browser keeps a picture decoded ahead before it drops it is the browser's, and is not settled by a test
  (the plan's review focus, and the owner's look on a phone).
