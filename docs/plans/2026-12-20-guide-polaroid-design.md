Record, written 2026-12-20.

# Gabe's holiday snap: a pinned Polaroid beside the guide's introduction (design)

The owner, 2026-12-20, with a sprite scene they drew of Gabe in an inner tube off a beach, cocktail raised: "thought it
would be nice as a floating aside for the intro of the strategy guide, given all the Bermuda rum and snorkel
references", with "a polaroid border, little rotation, lifted corner, thumbtack, all realistic/rendered", and "care is
needed with filter selection when rotating to avoid either blurring or distorting the sprite".

The plan is `docs/plans/2026-12-20-guide-polaroid-plan.md`. The owner chose from mockups made in the real `/guide` page on
the dev server, restyled in the browser; they are in `docs/plans/2026-12-20-guide-polaroid-pictures/`, with the
owner's sprite as they gave it (`gabe-beach@3x.png`) and the mockup's stylesheet (`prototype.css.txt`).

## 1. The sprite

`gabe-beach@3x.png` is 357 × 357, an exact 3× export of a 119 × 119 grid: every 3 × 3 block is one color, 20 colors in
all, fully opaque. So the picture can be rebuilt from its own pixels and rotated as pixels, not as an export.

## 2. Decisions

Each was put to the owner with alternatives; the owner's choice is first.

### 2.1 The rotation: each pixel a vector square

The photo is drawn as an SVG whose shapes are the sprite's pixels: one path for each color, a row's run of one color one
rectangle, in the grid's own units. Under them lies the sprite's 1× raster, drawn `pixelated`, so that where two
colors meet the browser's anti-aliasing blends into the same colors and not into the page (a seam the paths alone would
leave). Rotated with the paper, every pixel stays a square with a clean edge, at any screen density, pinch-zoom and
browser zoom alike (`rotation-compare.png`, the third column). About 70 KB of SVG for this sprite.

Weighed and not taken (`rotation-compare.png`, left to right):
- **The browser's default** on the 3× PNG: each pixel's edge is soft.
- **`image-rendering: pixelated`** on the 3× PNG: nearest neighbor at the screen's pixels, so pixels come out of uneven
  sizes and lines take stair-steps. The distortion the owner named.
- **A PNG rotated ahead of time** (8× supersampled, 1× and 2× files): equal to the vector squares at its own density,
  but the angle is baked into the file, a density needs a file, it softens when zoomed, and it must sit on whole screen
  pixels or it is resampled again.

### 2.2 The frame

A Polaroid of off-white paper with a light grain, its photo window inset with a faint inner shade, a deeper bottom
border, tilted 3.5° clockwise, pinned at its top center by a red pushpin lit from the top left as the page is
(`desktop.png`). The bottom border is blank (2.4). All of it is drawn in CSS, so it turns smoothly; the photo is the only
part that needs the care of 2.1, and it turns with the paper.

### 2.3 The lifted corner

A cast shadow alone cannot be seen on the guide's near-black glass, so the corner shows its lift on the paper itself
(`corner.png`, `corner-zoom.png`):
- The sheet stays square. Over the last stretch to the bottom-right corner its bottom and right edges bow inward, as
  an edge foreshortens when it lifts toward the viewer, and meet in a sharp tip.
- A band of light crosses the bend where it turns toward the light, and the very edge darkens where it turns away.
- A denser shadow stands under the lifted corner, offset down and right, and shows a little on the smoke.
- A faint light line runs around the whole sheet, so its outline holds on the darkest part of the page.

Weighed and not taken: shading with the corner's outline rounded (`corner-first-try.png`, left), which the owner
read as a rounded corner rather than a lifted one; the same without the denser shadow and the light line (right),
the owner's first pick before the tip.

### 2.4 No caption

The bottom border stays blank. A handwritten line would be Gabe's words to review and would need a handwriting face the
glass does not have.

### 2.5 On a phone

The guide's phone layout does not float it. It stands centered between the section's heading and its first paragraph,
drawn at 2× the sprite's grid (each sprite pixel two points), with the same tilt, pin and corner (`phone.png`). Weighed:
after the first paragraph; hidden on a phone, which would make the introduction differ by screen.

### 2.6 What the engine owns: where an aside stands

The guide's Markdown gains a generic block, an **aside**: `<!-- kayfabb:aside <name> -->` alone on a line. The engine
places it (floated to the right of the section's prose on the desktop, standing centered above what follows it on the
phone, the prose wrapping around it) and names it for a screen reader with the instance's alt text. The instance
supplies what is drawn, under `InstanceUi.guide.asides`: the drawing, its alt text and its width on each layout. The
Polaroid, the pin, the corner and the sprite are Divided World's. A name the Strategy Guide uses that the instance does
not supply fails the build, as a missing prose icon does. Weighed: an engine-owned "pinned photo" frame, which would
make a physical Polaroid every instance's guide style.

### 2.7 The alt text

A plain description, so a screen reader gets the same joke the picture gives, from the picture:
"Pixel art of Gabe lounging in an inner tube off a tropical beach, sweating and raising a pink cocktail." Weighed: the
same with Gabe adding "Research." at the end.

### 2.8 From the PNG to the shapes: at build time

The PNG is the only source. It is committed as the owner exported it, and imported as
`gabe-beach@3x.png?pixel-art`: a build plugin (`tools/pixel-art.mjs`) reads it with `pngjs` and makes the module the
drawing imports, the paths and the 1× raster. The file's name states the export's scale (`@3x`; a name with none is
1×), and the plugin refuses, naming the block, an image whose blocks at that scale are not each one color, so a blurred
or resampled export fails the build and never reaches the page. To change the picture, the owner replaces the PNG.
The owner chose `pngjs` (MIT, build time only, never shipped) over a reader of our own.

The owner was first told the plugin would work out the scale itself. It is stated in the file's name instead: a blurred
export is uniform at scale 1, so a plugin that guessed would take it silently as thousands of one-pixel shapes, which is
the fault the refusal exists for.

Weighed: a script that writes a pixel file beside the PNG, both committed, which needs a check that they agree (CLAUDE.md,
"Two lists that must agree are one list"); a hand-kept grid of colors with no PNG, which the owner's pixel editor
cannot open.

## 3. The rules this touches

- **The layers.** The aside block, its placement, the plugin and the pixel-art drawing are generic and live in the engine
  and `tools/`; nothing there names Gabe, a Polaroid or Divided World. The picture, its frame, its alt text and the line in
  the guide are the instance's.
- **Accessibility.** The figure is one image to a screen reader, named by its alt text, with the drawing hidden from it.
  The picture keeps its colors under forced colors (`forced-color-adjust: none` on the drawing): it is a picture.
  It is still, so reduced motion changes nothing. It covers no words: the prose wraps around it.
- **The masks, ways out, flags.** It reads no private fact, adds no state, and needs no flag: the first two PRs reach
  nothing a player sees, and the third is the whole feature.
- **The glass's voice.** The alt text is the guide's words, committed and approved by the owner in review; it says
  nothing about the game.

## 4. Open

- **The sprite's license.** `instances/divided-world/LICENSE.md` offers what Divided World made in that folder under
  AGPL-3.0-or-later or CC BY 4.0, and a file with other terms is declared in an `art.json`. Whether the owner offers
  `gabe-beach@3x.png` on the folder's terms, or declares other terms beside it, is the owner's to say before PR 3 merges;
  the build session leaves the license box unticked and asks if no answer is recorded here by then.
