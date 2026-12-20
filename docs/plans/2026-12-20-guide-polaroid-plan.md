Record, written 2026-12-20.

# Gabe's holiday snap: a pinned Polaroid beside the guide's introduction (plan)

Carries out `docs/plans/2026-12-20-guide-polaroid-design.md`. Three PRs from `main`. Its acceptance pack is
`docs/plans/2026-12-20-guide-polaroid-acceptance/`; each PR's build lays its own tasks' tests as its first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-20-guide-polaroid-acceptance --pr <n>`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. After the last task of a PR run `npm run typecheck` and `npm run build` once, with the
tails in the PR, and the PR's e2e specs with `node tools/test-e2e.mjs <spec> --trace off`. No database, bucket or
connector is touched.

**Flags.** None. PR 1 adds a build plugin and a drawing nothing imports yet; PR 2 adds a Markdown block no instance's
guide uses yet, so the page is unchanged; PR 3 is the whole feature and is complete when it merges.

**Release order.** No migration, function or setting: one release per PR.

**The layers.** Engine and tools: the plugin (`tools/pixel-art.mjs`), the drawing of a pixel-art module
(`engine/ui/pixel-art.tsx`), the aside block, its placement and its check (`engine/ui/guide/`, `engine/ui/types.ts`,
`engine/ui/tips/problems.ts`). Divided World: the Polaroid, the sprite, the alt text and the guide's line
(`instances/divided-world/ui/polaroid/`, `instances/divided-world/ui/index.ts`,
`instances/divided-world/guide/strategy-guide.md`). The interface between them is `GuideUi.asides` (Task 2). No engine
file names Gabe, a Polaroid or the instance.

**The masks.** Nothing is read, sent or timed that is not today: the picture is a static module in the bundle.

**Ways out.** No state is added.

**World.** The glass (`docs/plans/2026-10-29-two-worlds-design.md`): the guide is a glass page, and the Polaroid is a
physical object pinned on it, drawn realistically, as the owner asked. It has no words.

**Copy.** One string, the alt text, as the owner approved it: "Pixel art of Gabe lounging in an inner tube off a
tropical beach, sweating and raising a pink cocktail."

## Task 1. Pixel art as vector squares, from the PNG at build time

Model: sonnet
PR: 1, after none

**Files:**

- `package.json`, `package-lock.json`: `pngjs` and `@types/pngjs` as devDependencies (MIT; build time only).
- `tools/pixel-art.mjs` (new): `pixelArt` and `pixelArtPlugin`, as the Spec gives them. Its header comment says why
  the scale is in the file's name and why a non-uniform block is refused (the design's section 2.8).
- `engine/ui/pixel-art.d.ts` (new): `declare module '*.png?pixel-art'`, its default export a `PixelArtModule`
  (`{ width: number; height: number; paths: readonly { fill: string; d: string }[]; raster: string }`), as
  `engine/ui/theme-preview.d.ts` declares `*.css?preview`.
- `engine/ui/pixel-art.tsx` (new): `PixelArt`, as the Spec gives it.
- `web/vite.config.ts`, `vitest.config.ts`, `.storybook/main.ts`: `pixelArtPlugin()` beside `themePreviewPlugin()` in
  each, so the web build, the tests and the stories all read `?pixel-art` the same way.
- The builder's own tests: `tools/pixel-art.test.ts` (the decoding, the runs, the refusals, the plugin's `load`) and
  `engine/ui/pixel-art.test.tsx` (the drawing).

Boundary: tools/pixel-art.mjs, engine/ui/pixel-art.tsx

Spec:

```ts
// tools/pixel-art.mjs
/** A pixel-art PNG as the grid it was drawn on. `png` is the file's bytes; `scale` the whole number of the file's pixels to a grid pixel. */
export function pixelArt(png: Uint8Array, scale: number): {
  readonly width: number;   // the grid's width: the PNG's width / scale
  readonly height: number;  // the grid's height
  readonly paths: readonly { readonly fill: string; readonly d: string }[];
  readonly raster: string;  // the grid at 1×, as 'data:image/png;base64,…'
};
/** A Vite plugin: an import of `<file>.png?pixel-art` is the module `export default <pixelArt(file, scale)>;`. */
export function pixelArtPlugin(): { readonly name: string; load(id: string): string | null | undefined };
```

`pixelArt`:

- A grid pixel is the `scale` × `scale` block of the file's pixels at its place; the grid reads left to right, top to
  bottom.
- `fill` is the color as `#rrggbb`, lowercase. A grid pixel whose alpha is 0 has no shape. `paths` holds one entry for
  each color, in the order each color first appears in reading order, with no two entries of the same `fill`.
- `d` is that color's runs, a run being a stretch of one row of that color with no other grid pixel between: each run
  is `M<x> <y>h<n>v1h-<n>z`, where `x` and `y` are the run's first grid pixel and `n` its length, runs in reading order
  and joined with nothing between.
- A block whose pixels all have alpha 0 is one transparent grid pixel, whatever their colors; a transparent grid
  pixel's color in `raster` is not specified.
- `raster`, decoded, is a PNG of `width` × `height` whose every pixel is its grid pixel's color and alpha.
- It throws an `Error`, and returns nothing, when:

| Case | The message contains |
| --- | --- |
| `scale` is not a whole number above 0 | `scale` |
| The PNG's width or height is not a multiple of `scale` | `not a multiple of <scale>` |
| A block holds more than one color or alpha | `block <x>,<y>` (the first such block in reading order, in grid pixels) |
| A grid pixel's alpha is neither 0 nor 255 | `pixel <x>,<y>` (the first in reading order, in grid pixels) |
| The bytes are not a PNG | `PNG` |

`pixelArtPlugin().load(id)`:

| `id` | Result |
| --- | --- |
| `<path>.png?pixel-art` | `export default ${JSON.stringify(pixelArt(bytes of <path>.png, scale))};` with `scale` read from the file's name: `<name>@<n>x.png` is `n`, a name without `@<n>x` is 1 |
| Any id without the query `?pixel-art` | `null` or `undefined` |
| `<path>.png?pixel-art` whose file is refused | throws, the message holding the file's path and `pixelArt`'s message |

A known picture: `docs/plans/2026-12-20-guide-polaroid-pictures/gabe-beach@3x.png` read through `load` is 119 × 119
with 20 paths.

```ts
// engine/ui/pixel-art.tsx
export function PixelArt(props: { readonly art: PixelArtModule; readonly className?: string }): React.ReactElement;
```

It renders one `svg` with `viewBox="0 0 <width> <height>"`, `aria-hidden="true"`, `focusable="false"`,
`shape-rendering="geometricPrecision"`, and `preserveAspectRatio` left to its default; the given `className`; inside,
first an `image` with `href` the raster, `width` and `height` the grid's, `preserveAspectRatio="none"` and
`image-rendering: pixelated` as its style, then one `path` for each entry of `paths`, in order, with its `fill` and
`d`. It draws at whatever size its box is given (width 100%, height auto by the viewBox). Under forced colors the svg
keeps its colors (`forced-color-adjust: none`).

Acceptance: `tools/pixel-art.acceptance.test.ts`, `engine/ui/pixel-art.acceptance.test.tsx`

## Task 2. The guide's aside: a block an instance draws and the engine places

Model: sonnet
PR: 2, after none

**Files:**

- `engine/ui/guide/markdown.ts`: the block `{ t: 'aside'; name: string }`, read from a line
  `<!-- kayfabb:aside <name> -->` alone on its line, outside a passage and inside one alike; `asideNames`. The header
  comment's list of what is not Markdown gains the aside.
- `engine/ui/types.ts`: `GuideAside`, and `GuideUi.asides`; `GuideUi`'s comment says what an aside is.
- `engine/ui/guide/render.tsx`: `Fill.aside`, and the aside drawn as the Spec gives it. The header comment gains it.
- `engine/ui/guide/Guide.tsx`: the page's fill answers `aside` from `ui.guide.asides` (its own keys only).
- `engine/ui/guide/guide.css`: the placement, as the Spec gives it.
- `engine/ui/tips/problems.ts`: the aside problems, beside `proseIconProblems`.
- `tools/check-guide.mjs`: its header comment's list says that an aside is not a marker, and that a malformed aside line
  (no name, or a name that is not lowercase words and hyphens) is read as a marker the engine does not know and refused
  as one; its self-test (`tools/test-guide.mjs`) gains that poison, driven red.
- `engine/ui/guide/Guide.board.stories.tsx`: a story with an aside, drawn as a plain block of color of the aside's
  width, so the placement can be seen in the engine alone.
- The builder's own tests: in `engine/ui/guide/markdown.test.ts`, `engine/ui/guide/render.test.tsx`,
  `engine/ui/guide/Guide.test.tsx` and `engine/ui/tips/problems.test.ts`.

Boundary: engine/ui/guide/markdown.ts, engine/ui/guide/render.tsx, engine/ui/guide/Guide.tsx, engine/ui/tips/problems.ts, engine/ui/test-world.tsx, engine/ui/types.ts

Spec:

```ts
// engine/ui/types.ts
export interface GuideAside {
  /** What is drawn. The engine hides it from a screen reader and names the figure with `alt`. */
  readonly draw: ReactNode;
  readonly alt: string;
  /** Its width in CSS pixels on the desktop layout and on the phone's. */
  readonly width: { readonly desktop: number; readonly phone: number };
}
export interface GuideUi {
  readonly markdown: string;
  readonly hints: Readonly<Record<string, string>>;
  /** The pictures the guide's Markdown names with `<!-- kayfabb:aside <name> -->`. */
  readonly asides?: Readonly<Record<string, GuideAside>>;
}

// engine/ui/guide/markdown.ts
export type Block = /* … as today … */ | { readonly t: 'aside'; readonly name: string };
/** Every aside name a tree uses, inside passages too, once each. */
export function asideNames(blocks: readonly Block[]): Set<string>;

// engine/ui/guide/render.tsx
export interface Fill { /* … as today … */
  /** The instance's aside of this name; none, or undefined returned, draws nothing. */
  readonly aside?: (name: string) => GuideAside | undefined;
}
```

The reader (`parse`), for a line standing alone (spaces around it allowed, as for a marker):

| Line | Block |
| --- | --- |
| `<!-- kayfabb:aside gabe-beach -->` | `{ t: 'aside', name: 'gabe-beach' }` |
| `<!--kayfabb:aside   a-b2-->` | `{ t: 'aside', name: 'a-b2' }` |
| `<!-- kayfabb:aside -->` | `{ t: 'marker', name: 'aside' }` |
| `<!-- kayfabb:aside Gabe_Beach -->` | `{ t: 'marker', name: 'aside Gabe_Beach' }` |
| `<!-- kayfabb:aside a b -->` | `{ t: 'marker', name: 'aside a b' }` |
| The aside line inside a `system-on` passage | the passage's `when` block holds the `aside` block |
| `Text <!-- kayfabb:aside x --> text` (not alone) | a paragraph, as any marker not alone on its line is |

A name is the icon's pattern, lowercase words of letters and digits joined by single hyphens. The block between two
paragraphs ends the first and does not join the second.

What `Blocks` draws for `{ t: 'aside', name }`:

- With no `fill.aside`, or one returning `undefined`: nothing.
- Otherwise one `figure` with class `kb-guide-aside`, `role="img"`, `aria-label` the aside's `alt`, and the inline
  style properties `--kb-guide-aside-width: <desktop>px` and `--kb-guide-aside-width-phone: <phone>px`; inside it one
  `div` with class `kb-guide-aside-drawing` and `aria-hidden="true"` holding `draw`.

`Guide` (the page at `/guide`): an aside the guide's Markdown names and `ui.guide.asides` holds is drawn in its section,
in its place among the section's blocks; one it does not hold draws nothing, and the rest of the section is drawn. A
name that is only an inherited property of the record (`toString`, `constructor`) is not held.

`instanceUiProblems` adds, for `ui.guide`:

| Case | Problem |
| --- | --- |
| The Strategy Guide names an aside `asides` does not hold (or there is no `asides`) | `the Strategy Guide names the aside "<name>", which the instance's guide.asides do not have` |
| An aside's `alt` is empty or only white space | `the guide aside "<name>" has no alt text` |
| An aside's `width.desktop` or `width.phone` is not a finite number above 0 | `the guide aside "<name>" has a width that is not a positive number of pixels` |
| `[holds]` A guide with no aside line and no `asides` | none of these |

An aside `asides` holds that the guide does not name is not a problem for its name; its alt text and width are held
to the rows above all the same. A bad width is one problem for the aside, however many of its widths are bad.

The placement (`guide.css`), by eye and by Task 3's e2e:

- `.kb-guide-prose` contains its floats (`display: flow-root`), so an aside never hangs into the next section.
- On the desktop layout, an aside floats to the right edge of the section's prose at its desktop width, with
  `--kb-glass-space-xl` to its left and `--kb-glass-space-l` below; the prose wraps beside it. Where the prose is too
  narrow for it and 320px of words beside it, it stands as on the phone but at its desktop width.
- On the phone layout (`:root[data-kb-layout='phone']`), it does not float: it stands centered on its own lines at its
  phone width, with `--kb-glass-space-l` above and below.
- The figure has no margin of its own beyond these, no border, no background, and does not clip what it holds: a
  drawing may lean out of its box.

Acceptance: `engine/ui/guide/aside.acceptance.test.tsx`

## Task 3. Divided World's Polaroid in the introduction

Model: sonnet
PR: 3, after 1, 2

**Files:**

- `instances/divided-world/ui/polaroid/gabe-beach@3x.png` (new): the owner's sprite, a copy of
  `docs/plans/2026-12-20-guide-polaroid-pictures/gabe-beach@3x.png`, byte for byte.
- `instances/divided-world/ui/polaroid/Polaroid.tsx` and `polaroid.css` (new, `/* world: glass */`): the Polaroid, as
  the design's sections 2.2 and 2.3 give it and `docs/plans/2026-12-20-guide-polaroid-pictures/prototype.css.txt` drew
  it (the mockup's values, its `.pol`, `.paper`, `.face`, `.win`, `.lift` and `.tack` rules). Its photo is
  `PixelArt` (Task 1). It draws at the width its box gives it, every measure in proportion to that width: at 389px wide,
  the side and top borders are 16px, the bottom border 62px, the window 357px square, and the pin 30px; the paper's
  outline, with the bowed edges and the sharp tip of the lifted corner, is a shape in the sheet's own proportions (an SVG
  in its own units, a mask, or a `clip-path` in percentages), never a path in pixels. The tilt is `rotate(3.5deg)` on
  the paper and the photo together; the pin is not tilted. The light comes from the top left.
- `instances/divided-world/ui/polaroid/asides.tsx` (new): `guideAsides`, holding `gabe-beach`: the Polaroid of
  `./gabe-beach@3x.png?pixel-art`, the alt text in the Copy line above, and `width: { desktop: 389, phone: 259 }` (the
  window 357px, three points to a sprite pixel; on the phone about 238px, two).
- `instances/divided-world/ui/index.ts`: `guide: Object.freeze({ markdown: strategyGuide, hints, asides: guideAsides })`.
- `instances/divided-world/guide/strategy-guide.md`: the line `<!-- kayfabb:aside gabe-beach -->` between
  `## Introduction` and its first paragraph, with a blank line on each side; the header comment's list gains one line:
  an aside is the instance's picture named in `ui/polaroid/asides.tsx`, and its alt text is the guide's words.
- The license (the design's section 4): if the owner declares terms other than the folder's, an `art.json` beside the
  PNG, in the form of `instances/divided-world/ui/card-back/art.json`. If no answer is recorded, the PR leaves its
  license box unticked and says why.
- `instances/divided-world/ui/polaroid/Polaroid.stories.tsx` (new): the Polaroid alone at its desktop and phone widths,
  on the glass's ground, for the owner.
- The builder's own tests: `instances/divided-world/ui/polaroid/Polaroid.test.tsx` (it holds a `PixelArt` of the
  sprite, the tilt, the pin outside the tilt), and the instance's existing `instanceUiProblems` test passes with the
  aside.

Boundary: e2e/onboarding.ts

Spec:

Signed in as `signInUnseasonedOnBoard` (`e2e/onboarding.ts`) leaves a player, at `/guide`:

| Case | Expected |
| --- | --- |
| The figure | `#introduction` holds exactly one `figure.kb-guide-aside`; it is the image named exactly "Pixel art of Gabe lounging in an inner tube off a tropical beach, sweating and raising a pink cocktail."; it comes before the section's first `p` in the document |
| The sprite | the figure holds one `svg` with `viewBox="0 0 119 119"` and 20 `path` elements, each `d` made only of runs `M<x> <y>h<n>v1h-<n>z` |
| The tilt | an element inside the figure that holds the `svg` has a computed `transform` that is a rotation of 3.5° clockwise, within 0.05° |
| Desktop, 1440 × 1000 | the figure's box is 389px wide (within 1px); its right edge is within 2px of the right edge of `#introduction .kb-guide-prose`; its left edge is right of the first paragraph's left edge by at least 300px; its top is within 40px of the first paragraph's top |
| Phone, 390 × 844 (the phone layout) | the figure's box is 259px wide (within 1px); its center is within 2px of the center of `#introduction .kb-guide-prose`; its bottom is above the first paragraph's top |
| `[holds]` Any other section | holds no `figure.kb-guide-aside` |

Acceptance: `e2e/guide-polaroid.acceptance.spec.ts`, and by eye: the owner opens the guide on a desktop and a phone and
sees the Polaroid as the pictures desktop.png, phone.png and corner.png show it: the sprite's pixels square and sharp at the
tilt, the corner lifted with a sharp tip and not rounded, the pin lit from the top left, and the text wrapping beside it
on the desktop.

## Review focus

- The plugin is registered in three configs (web, Vitest, Storybook): that a story, a unit test and the e2e build all
  import `?pixel-art`, and that the a11y story sweep reads the Polaroid's story as one named image.
- Seams between the vector squares where two colors meet, at a fractional browser zoom and on a 1× screen: that the 1×
  underlay lies exactly under the paths (its `preserveAspectRatio="none"`, the same `viewBox`), so it hides them.
- The float beside `.kb-guide-prose > p`'s `max-width`, the narrow desktop window where it stands instead of floating,
  and `flow-root` holding it inside the introduction: that no section's heading slides up beside it.
- The tilt, the pin and the lifted corner's shadow draw outside the figure's box: that nothing above clips them (the
  section, the article's chamfered `Pane`) and that they cover none of the prose's words at the widths the guide is
  shown at.
- The module of paths and raster is in the guide's bundle (about 80 KB): that it is not pulled into the board's first load.
