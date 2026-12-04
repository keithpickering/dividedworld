# The glass's look: plan

Record, written 2026-12-03. Carries out step 2a of `docs/plans/2026-12-03-glass-language-design.md` (its sections are
cited as §N), task by task: the air, panes and their place in the contrast guards, the light, the seam, the title
lockup, the controls' looks and the lit state, and `Tabs`, `Tag` and `Stat` as parts, with Season as the one screen
moved onto them. It starts after `docs/plans/2026-12-03-glass-scales-plan.md` (step 1) has merged, and reads its
tokens. Step 2b, every other screen, is `docs/plans/2026-12-03-glass-screens-plan.md`.

The look's reference is `docs/research/2026-12-03-glass-language/glass-look.html`. Where it and the design disagree,
the design wins on what is decided and the board on how it looks. It is a reference, not code to copy: its numbers
are starting values, and its shader runs every frame where the build's draws once (§4).

Every task is test first: the test named, its red run recorded, then the code, then the green run. All of it is
drawing. There is no SQL, no migration and no deployed service. No state a player, a character or a post can be put in
is added. No response, payload, Realtime event or timing changes; the light follows the viewer's own pointer in their
own browser and is sent nowhere, so nothing here could be computed from a private fact. No stored setting changes shape,
so nothing is split over two releases. No words a player reads change but where Task 9 says the same words move.

The layers: every part, the shader, the light and every check are engine. Every color, every number of the air and of
a pane is Divided World's, in `instances/divided-world/ui/glass.json`, carried by `GlassTheme`
(`engine/ui/types.ts`). Tasks 1 and 3 say what that interface gains.

Checks changed, each with its poison: `tools/check-glass-contrast.mjs` (Tasks 1 and 3), `e2e/glass-text.ts`'s `judge`
(Task 3), `tools/check-effect-canvas.mjs`'s `CANVASES` (Task 2). New specs each get a row in `e2e/cost.json`.

The order: 1 and 2 together, then 3, then 4, then 5 to 8 in any order, then 9, then 10. One PR, or one for each of
those groups, as the build session judges; each leaves `npm run build` and the end-to-end suite green.

What every task may assume, from the code as it stood on 2026-12-03 (step 1 changes none of it but the tokens' names):

- **The field.** `engine/ui/glass/field.ts` rasterizes each `FieldLayer` once to a PNG `blob:` URL (`rasterize`, the
  one function that touches a canvas; `createRasters` takes it as a parameter and tests give a stand-in), at the
  viewport's width plus the layer's drift travel, capped at 2 million pixels (`rasterSize`). `fieldLayerSvg` is today's
  drawing and is imported by `tools/make-mail-assets.mjs` to bake the email's `smoke.jpg` in Chromium.
- **A window.** `engine/ui/glass/Smoke.tsx` draws, inside `.kb-smoke`, the ground, then `.kb-smoke-layers` holding one
  `.kb-smoke-layer` for each layer, masked by its raster, colored by its recipe (`--kb-field-ink`, `--kb-field-alpha`),
  placed in the viewport's coordinates (`--kb-field-x`, `--kb-field-y`) and slid by `kb-field-drift`
  (`engine/ui/glass/base.css`); then the calms. `data-kb-drawn` is set once every layer has its raster. Low draws a
  third of each opacity; Off draws no layer.
- **The guard's model.** `tools/check-glass-contrast.mjs`'s `composite` lays each recipe color at its opacity over the
  ground and `recipeWorsts` takes that as the worst pixel, full and calmed, wide and narrow. It validates each layer's
  shape in `glassFaults` (the block under "The field"), allows 4 layers and 3 narrow (`MAX_FIELD`,
  `MAX_FIELD_NARROW`), and writes `e2e/glass-ceilings.json` with `--write` (`glassCeilings`).
- **The rendered check.** `e2e/glass-text.ts`'s `judge` passes a line that lies in its calm's interior, or on a panel
  at least as opaque as the calm (`grounded`), or on a recipe dim enough bare; it holds the brightest pixel measured
  under the line to the ceiling of its color.
- **The cuts.** `engine/ui/glass/base.css` holds `.kb-glass-cut-panel`, `-dialog` and `-button`: the element is the
  border's color and its `::after` is the panel, inset by the border. That needs an opaque panel.
  `tools/check-chamfer-borders.mjs` refuses a `clip-path` polygon with a border anywhere but that file.
- **The seam.** Only `engine/ui/frame/Hud.tsx` draws one: an SVG of two polylines over the points `seam`
  (`.kb-glass-seam-glow`, `.kb-glass-seam-core`, in `base.css`). The menu bar's edge is a border and a shadow
  (`engine/ui/glass/shell.css`, `.kb-glass-menu`).
- **The button.** `engine/ui/glass/Button.tsx` and `parts.css`: three kinds by `data-kb-kind`, the primary a neon fill
  with a 30px glow. `engine/ui/glass/border-contrast.ts` (`BORDER_RULES`) and `parts.test.tsx` hold the secondary's
  outline and the disabled edge to 3:1 against the surface's worst pixel. `e2e/glass-hover.spec.ts` holds every control
  to a visible change on hover.
- **No blend modes.** `tools/check-effect-blend.mjs` refuses `mix-blend-mode`.
- **Marks on the root.** `data-kb-motion` (`reduce` or `full`; unset follows the device), `data-kb-smoke-level`,
  `data-kb-glass-key` (`high` under high contrast), `data-kb-layout` (`engine/ui/appearance.ts`,
  `engine/ui/glass/apply.ts`).
- **One clock.** `tools/check-one-clock.mjs` refuses a second `Date`; `requestAnimationFrame` is allowed.
- **The board match** records a decided departure in a manifest (`buildShift`, a `box` mode, `buildSize`, and step 1's
  `buildType` for a weight, a tracking or a color). `npm run shots` (step 1) takes and compares the picture sheets.

## The tokens

Named once here. Each color is a token in both keys of `glass.json`, with a plain default in
`engine/ui/glass/tokens.css`.

| Token | Standard (starting value, from the board) | What it is |
|---|---|---|
| `--kb-glass-pane` | `rgba(9, 9, 22, 0.44)` | A pane's fill |
| `--kb-glass-pane-solid` | the ground at 0.9 | A pane's fill where the browser cannot blur |
| `--kb-glass-bar` | `rgba(6, 8, 18, 0.5)` | The menu bar's fill |
| `--kb-glass-control` | `rgba(10, 10, 24, 0.46)` | A resting control's and a tab's fill |
| `--kb-glass-slab-top`, `-slab-foot` | `rgba(40, 84, 206, 0.14)`, `rgba(98, 38, 208, 0.2)` | The title slab, top to foot: thinner than the board's, as the owner asked (the design's §2, item 16) |
| `--kb-glass-slab-spill` | the floor ink at 0.18 | The soft violet behind the slab |
| `--kb-glass-edge-hi`, `-edge-lo`, `-edge-warm` | `rgba(196, 228, 255, 0.34)`, `rgba(214, 230, 255, 0.08)`, `rgba(176, 120, 255, 0.28)` | A pane's edge: top, middle, foot |
| `--kb-glass-light` | `rgba(150, 205, 255, 0.11)` | The light's highlight on a face |
| `--kb-glass-light-edge` | `rgba(225, 247, 255, 0.95)` | The light's highlight on an edge |
| `--kb-glass-lit-hi`, `-lit-lo` | `#58ecff`, `#10c3e0` | The lit fill, above and below the neon |
| `--kb-glass-lit-shine` | `rgba(255, 255, 255, 0.5)` | The light's highlight on a lit fill |
| `--kb-glass-bloom` | the neon at 0.4 | The one bloom: under a lit control, at a seam's hot spot (step 2b adds its Salty and gold tones, and what was just earned) |
| `--kb-glass-seam-dim`, `-seam-mid`, `-seam-hot` | `#1b3048`, `#2b6c9e`, `#f6feff` | The seam, from its ends to its hot spot (the neon text sits between mid and hot) |

In the high key every fill is the opaque ground, every edge the key's text color, and the light's three highlights and
the bloom are transparent.

`--kb-glass-ink-neon`'s `on` list gains the two lit fills, so the guard holds the dark ink on each.

**Pane kinds** (`glass.json` `panes`, keyed by the engine's closed list `pane`, `bar`, `slab`, `control`), each
`{ fill, solid, dim, blur, saturate, light }`: the names of its fill token (the slab's is `-slab-top`, its thinnest),
of the fill it falls back to and of its highlight token, and three numbers. Starting values: `pane` 0.82, 28, 1.45;
`bar` 0.82, 28, 1.45; `slab` 0.9, 20, 1.3; `control` 0.9, 16, 1.3.

## Task 1. A layer is haze, and the guard reads its cap

Model: sonnet

**Files:** `engine/ui/types.ts`, `engine/ui/glass/haze.ts` (new), `engine/ui/glass/haze.test.ts` (new),
`instances/divided-world/ui/glass.json`, `tools/check-glass-contrast.mjs`, `tools/test-glass-contrast.mjs`.

**What:**
- `FieldLayer` becomes
  `{ kind: 'soft' | 'sharp'; lit: 'top' | 'floor'; scale: [x, y]; seed; cut: [lo, hi]; reach; base; max; drift }`:
  `scale` is the noise's frequency across and down in cycles for each 1000px; `cut` the two ends of the smooth step
  that turns noise into density; `reach` how far down (or up) the light's profile runs, as a share of the height;
  `base` the alpha where the air is clear, at the light's brightest; `max` the cap on the layer's alpha, above 0 and
  at most 1; `drift` as today. `alpha`, `frequency`, `octaves` and `blur` go.
- `GlassTheme.smoke.field` gains `lights: { top: { at, spread }, floor: {} }`: `at` is the top light's place across the
  width (0 to 1) and `spread` its half-width as a share of the width. The floor light spans the width.
- `haze.ts` exports `HAZE_FRAGMENT` and `HAZE_VERTEX` (GLSL ES 1.00 source) and
  `hazeUniforms(layer, size, pixels)`, pure, the numbers the shader is given. The fragment shader writes white with an
  alpha of `min(max, light(y) * (base + (1 - base) * density(x, y)) + dither)`, where `density` is value noise in
  octaves through `smoothstep(cut)` for `soft`, and for `sharp` the same noise warped by itself twice, through the
  step and a power, with relief toward its light; `light(y)` runs from 1 at the layer's edge (top or floor) to 0 at
  `reach`. The board's shader (`FS` in `glass-look.html`: `hash`, `vn`, `fbm4`, `fbm6`, `wisp`) is where the noise
  and the two profiles are taken from; its pointer light, kicker, motes and tone map are left out (§4). No color is
  in the shader: a layer's color is its recipe's.
- `glass.json`: the field's four layers (top soft, top sharp, floor soft, floor sharp) and three narrow ones (top soft,
  floor soft, floor sharp), each with a `max`; `lights`; and each recipe's `colors` in that order. `page` takes the
  board's inks: the top light's blue (`#307fbd`) on the two top layers and the house violet (`#7829ff`) on the two floor
  layers. The other eight keep the inks they have, their first on the floor layers and their second on the top layers,
  with a third or fourth ink (the Vending Machine's gold, the hand's pink) on the sharp layer it suits. Their opacities
  are set so each surface's worsts are no brighter than today's in `e2e/glass-ceilings.json`.
- The guard: `composite` takes each layer's alpha as `opacity * max` (the layer the color is for, by index, wide and
  narrow). The field's shape check becomes the new fields'. `lights` is required with `at` and `spread` in 0 to 1.

**Tests first, red:** `haze.test.ts`: `hazeUniforms` for a layer, a size and a pixel size; that `HAZE_FRAGMENT` clamps
to the `max` uniform as its last statement (the source is read: the cap is what the guard trusts). In
`tools/test-glass-contrast.mjs`: a recipe whose worst passes only because its layers' `max` is 0.5.

**Poisons:** a layer with no `max`; a `max` of 1.2; a `kind` of `cloud`; a `lit` of `side`; `cut` with `lo` above `hi`;
no `lights`; a recipe opacity that passes at `max` 0.5 and must fail at 1.

## Task 2. The field draws haze

Model: sonnet

Lands with Task 1.

**Files:** `engine/ui/glass/field.ts`, `engine/ui/glass/field.test.tsx`, `engine/ui/glass/Smoke.tsx`,
`engine/ui/glass/Smoke.test.tsx`, `engine/ui/glass/base.css`, `engine/ui/glass/contrast.css`,
`tools/check-effect-canvas.mjs`, `tools/make-mail-assets.mjs`, `tools/mail-assets.mjs`, `tools/test-mail.mjs`, the
instance's `mail/assets.json` and baked images, `engine/ui/glass/Field.board.stories.tsx`, a new `e2e/air.spec.ts`.

**What:**
- `drawHaze(canvas, layer, size, pixels)` in `haze.ts`: compiles the two shaders on a WebGL context, draws one
  triangle pair, and throws where there is no context or the program does not link. It is written with no import and
  no closure, so the mail bake can hand its source to a page.
- `rasterize` calls `drawHaze` on one canvas and keeps `toBlob`'s PNG, as today, then zeroes the canvas and loses the
  context (`WEBGL_lose_context`), so no context outlives the draw. `fieldLayerSvg` is removed. `CANVASES`'s row for
  `field.ts` keeps its count of 1 and says what the canvas is now. Where `drawHaze` throws the layer is not drawn and
  the ground shows, as today.
- A sharp layer has detail a blurred cloud did not, so `rasterSize`'s cap is looked at again: the board's sharp layer
  at 1440 by 900 and ratio 2 is compared, by eye in the field's story, at 2 million pixels and at 4; the smaller that
  shows no softness is kept and the header's memory sum is rewritten for it.
- `Smoke.tsx`: the layers lit from the top are wrapped in `.kb-smoke-top`, an element the size of the field's window
  in the viewport's coordinates, whose static mask is the top light's envelope across the width (a horizontal
  gradient from `lights.top`, handed over as two custom properties). The floor layers stay as they are. Below 600px
  the wrapper has no mask. `data-kb-drawn`, the calms, Low, Off and the drift are untouched.
- `base.css`: `.kb-smoke-top`. Under reduced motion the layers hold still, as now. `contrast.css`: unchanged in what
  it hides.
- `tools/make-mail-assets.mjs`: `smokeHtml` draws each wide layer with `drawHaze` in its page and lays them in the
  `page` recipe's colors under the top light's envelope; `tools/mail-assets.mjs` hashes `smoke.field.lights` with the
  layers. The images are baked again and `assets.json` follows.
- `Field.board.stories.tsx`, which draws the field for the owner's review today, gains a story for each of the nine
  recipes: a bare window of it with a line of body text in a calm and, after Task 3, a pane, for the owner's review
  of the inks at 1440 by 900 and at 390 by 844.

**Tests first, red:**
- `field.test.tsx` and `Smoke.test.tsx` use the stand-in rasterizer and need only the new layer shape and the
  wrapper: a top layer is inside `.kb-smoke-top`, a floor layer is not; the wrapper has no mask when the field is
  narrow.
- `e2e/air.spec.ts`, on the `page` story at full smoke, once `data-kb-drawn` is set: the brightest pixel in the middle
  third of the height is darker than the brightest in the top sixth and in the bottom sixth (the content's band is the
  dark one, §3); no pixel is brighter than the surface's `worst` in `e2e/glass-ceilings.json` (the cap holds on a real
  draw); two loads give the same pixels at the same clock (drawn from the seed); with WebGL switched off at launch
  (`--disable-gpu --disable-3d-apis` in a context of its own) the story shows the ground and `data-kb-drawn` is not
  set. Red first against today's field.

**Poison:** `tools/test-effect-canvas.mjs` already drives a second canvas in a listed file red; a planted second
`createElement('canvas')` in `haze.ts` must fire as an unlisted file.

## Task 3. Panes, and the guards learn them

Model: sonnet

**Files:** `engine/ui/types.ts`, `engine/ui/glass/apply.ts`, `engine/ui/glass/tokens.css`,
`engine/ui/glass/base.css`, `engine/ui/glass/Pane.tsx` (new), `engine/ui/glass/Pane.test.tsx` (new),
`engine/ui/glass/Pane.board.stories.tsx` (new), `engine/ui/glass/contrast.css`, `engine/ui/glass/Frame.tsx`,
`engine/ui/glass/shell.css`, `instances/divided-world/ui/glass.json`, `tools/check-glass-contrast.mjs`,
`tools/test-glass-contrast.mjs`, `e2e/glass-ceilings.json`, `e2e/glass-text.ts`, `e2e/glass-text.test.ts`,
`e2e/glass-text-page.ts`, `e2e/chamfer-borders.spec.ts`.

**What:**
- The tokens and `panes` of "The tokens". `glassVars` writes, for each kind, `--kb-glass-<kind>-dim`, `-blur` and
  `-saturate`. `applyGlass` marks the root `data-kb-pane-solid` where
  `CSS.supports('backdrop-filter', 'blur(1px)')` is false, so the fallback is a mark a test can set.
- `base.css`, the pane's rules: `.kb-glass-pane` holds `.kb-glass-pane-face`, clipped by the cut, whose background is
  the highlight (a radial gradient at `--kb-light-x`, `--kb-light-y`, defaulting to 70% and 40%) over the fill, with
  `backdrop-filter: blur() saturate() brightness()` from the kind's numbers; and `.kb-glass-pane-edge`, clipped to the
  ring between the cut and the cut one border in (`polygon(evenodd, …)`), whose background is the edge highlight over
  the gradient of the three edge tokens, so the edge is drawn along the cut. `data-kb-cut` is `panel`, `dialog` or
  `none`, the same corners `.kb-glass-cut-panel` and `-dialog` cut. With `data-kb-pane-solid` the face is the solid
  fill with no filter. Under the high key (`contrast.css`) the face is the opaque ground, the edge the text color, and
  no highlight. Under forced colors, today's rule for the cuts: `Canvas` and `CanvasText`.
- **A pane's backdrop is the air and nothing else** (§5). A pane stands on a glass page's own smoke, in flow, or on
  a window of the field of its own over an opaque ground, as every overlay's and float's frame and the HUD already
  have. Nothing a player reads ever passes under a pane, so the guard's model, a pane over the surface's smoke, is the
  whole of what can be behind it.
- `Pane.tsx`: `<Pane kind="pane" cut="panel" as="section" …>`; it renders the face and the edge as `aria-hidden`
  children under its content, sets `data-kb-pane` to its kind, and registers with the light (Task 4; until then the
  defaults stand).
- `Frame.tsx` (the frame of every overlay and float) and the glass page's panels in `shell.css` draw a `Pane` in
  place of `.kb-glass-cut-dialog` and `.kb-glass-cut-panel`. Those two classes stay for the screens step 2b has not
  moved.
- **The guard.** `paneWorsts(glass)`, exported: for each surface and each kind, the kind's highlight over its fill
  over the surface's full worst pixel after `saturate` and then `brightness` as CSS defines them on sRGB channels
  (blur cannot raise a maximum); and the same with the solid fill and no filter. `glassFaults` holds every `body`
  token to 4.5:1 and every `large` token to 3:1 against both, for `pane`, `bar` and `control`, and every `large` token
  to 3:1 for `slab`. It requires each kind, each named token in both keys, `dim` in 0 to 1, and the solid fill at least
  as opaque as the calm. `glassCeilings` writes each surface's `panes: { <kind>: { worst, solidWorst } }`.
- **The rendered check.** `e2e/glass-text-page.ts` gathers, for each line, the innermost `[data-kb-pane]` it lies in
  (its kind and box) into `TextFact.pane`. `judge` reads such a line as it reads a line in a calm, against the
  kind's `worst` (or `solidWorst` under `data-kb-pane-solid`) in place of the calmed worst, and still holds the
  brightest pixel measured under it. `e2e/glass-text.spec.ts` runs the pane story a second time with
  `data-kb-pane-solid` set.
- `e2e/chamfer-borders.spec.ts` probes the pixels on a pane's cut as it does the panel's: the edge is drawn along it.

**Tests first, red:** `Pane.test.tsx` (the mark, the two children, the cut); `e2e/glass-text.test.ts` (a line in a pane
passes under the pane's ceiling and fails over it; outside any pane it is judged as before); the guard's test below.

**Poisons (`tools/test-glass-contrast.mjs`):** a pane fill so thin a `body` token falls under 4.5:1; the same passing
blurred and failing solid; a `panes` with a kind missing; a kind's fill token absent from the high key; a `dim` of 1.4;
a solid fill thinner than the calm. And, in `e2e/glass-text.test.ts`: a line half out of its pane is judged as bare.

## Task 4. The light

Model: sonnet

**Files:** `engine/ui/glass/light.ts` (new), `engine/ui/glass/light.test.tsx` (new), `engine/ui/glass/Pane.tsx`, a new
`e2e/light.spec.ts`.

**What:**
- `createLight(win)`, and the page's one `light`: `register(el, write)` adds a receiver and returns what removes it.
  `write(x, y)` is given the light's place in that element's own box, in pixels. While at least one receiver is
  registered, the device has a pointer that hovers (`(hover: hover)`) and motion is not reduced (the root's mark, or
  the device's setting where the root has none), one `pointermove` listener on the window keeps the pointer's place
  and one `requestAnimationFrame` loop eases the light toward it and calls each receiver whose element is on screen;
  the loop stops when the light has arrived and starts on the next move. When the pointer leaves the window, or the
  conditions stop holding, each receiver is called with `null` and clears what it wrote, so the styles' resting place
  shows.
- `useLight(ref, write?)`: registers for a component's life. The default `write` sets `--kb-light-x` and
  `--kb-light-y` on the element itself, never on the root.
- `Pane` registers itself. Every pane is live: a glass page's, an overlay's, a float's (the Lens, the reaction
  picker, the Turn dialog, the play form) and the hand drawer's (§6). Nothing in the HUD's bar is a pane.
- The lit control (Task 6) is lit by a rule, and the light on it is written by one delegated `pointerover` and
  `pointermove` on the window for the element that matches `.kb-glass-button, .kb-glass-tab, .kb-glass-lit`.

**Tests first, red:** `light.test.tsx`, with a stand-in window and clock: no listener and no frame while nothing is
registered; a move writes each receiver its own box's coordinates after a frame; reduced motion writes nothing; the
last receiver leaving removes the listener and cancels the frame; a pointer leaving clears. `e2e/light.spec.ts`: on
the pane story a pointer move changes the pane's `--kb-light-x`; the root's inline style never holds `--kb-light-x`;
with reduced motion emulated the pane's style holds none; the same on the Lens and the reaction picker, opened from
the fixture, to hold the owner's answer (§2, item 12).

## Task 5. The seam

Model: sonnet

**Files:** `engine/ui/glass/Seam.tsx` (new), `engine/ui/glass/Seam.test.tsx` (new), `engine/ui/glass/base.css`,
`engine/ui/glass/MenuBar.tsx`, `engine/ui/glass/shell.css`, `engine/ui/frame/Hud.tsx`, `engine/ui/frame/frame.css`.

**What:**
- `<Seam points={…} hot={…} parked />`: an `aria-hidden` SVG, one polyline 2px wide whose stroke is a gradient along
  the line (in user space) from `--kb-glass-seam-dim` at the ends through `-seam-mid` and the neon text color to
  `-seam-hot` at the hot spot, and a bloom, `--kb-glass-bloom`, blurred, as wide as the hot span only. `hot` is the hot
  spot's resting place along the width, 0 to 1. Unless `parked`, it registers with the light and moves the gradient's
  two ends and the bloom by setting attributes, with no render.
- `MenuBar.tsx` draws a `Seam` along the bar's lower edge, `hot` under the current tab's middle (measured in a layout
  effect, and again when the tabs scroll or the window resizes), in place of the bar's `border-bottom` and its 16px
  shadow in `shell.css`. The bar is sticky and the page scrolls under it, so it does not become see-through: it keeps
  the opaque ground, takes a `Smoke` window of the page's surface over it (the field is in the viewport's coordinates,
  so the bar's air lines up with the page's), and the `bar` pane over that.
- `Hud.tsx` draws `<Seam points={seam} hot={…} parked />`, `hot` at the aura tab's middle, in place of its two
  polylines. `.kb-glass-seam-glow` and `-core` are removed. The phone's HUD has no seam, as today.
- Under the high key the seam is one line in the text color with no bloom.

**Tests first, red:** `Seam.test.tsx`: the gradient's stops are classes that read the four tokens, never colors;
`parked` registers nothing; a write moves the hot spot. The HUD's and the menu's existing tests that name the old
classes are changed first and fail.

## Task 6. The controls' looks and the lit state

Model: sonnet

**Files:** `engine/ui/glass/parts.css`, `engine/ui/glass/parts.test.tsx`, `engine/ui/glass/border-contrast.ts`,
`engine/ui/glass/Parts.board.stories.tsx`, `e2e/glass-hover.spec.ts`, the manifests under `e2e/boards/` that hold a
button.

**What (§8):**
- **At rest.** Every kind's face is the `control` pane's (its fill, its filter, the pane's edge as its ring), but
  `quiet`, which stays text alone. A control that stands on the air or in a pane has only air behind it, as a pane does;
  a control over anything else (art, a post) keeps an opaque face, `--kb-glass-pane-solid`. `secondary`: text color.
  `primary`: the neon as a 2px border in place of the ring, and the neon text color. The primary's fill and its glow go.
- **Lit.** `.kb-glass-button:is(:hover, :focus-visible, :active)` that is neither disabled nor busy, and any element
  with `.kb-glass-lit` in those states: the fill is `--kb-glass-lit-shine` at the light's place over a gradient of
  `-lit-hi`, the neon and `-lit-lo`; the ink is `--kb-glass-ink-neon`; no filter; one bloom under it, a blurred
  pseudo-element in `--kb-glass-bloom`. `:active` is the same, brighter by a step. The white focus outline is drawn as
  today, with the fill.
- **Disabled** keeps today's dashed edge and its not-allowed cursor, and takes no fill.
- **Under the high key** lit is a plain neon fill with the dark ink, no shine and no bloom.
- `border-contrast.ts`: the two outlines it holds to 3:1 against the surface's worst pixel (the secondary's and the
  disabled control's) are held instead as what they now are. A control at rest is identified by its label, which
  Task 3 holds at 4.5:1 on the `control` pane's worst; the standard asks 3:1 of a boundary only where the boundary is
  what identifies a control, and exempts a disabled one. `BORDER_RULES` becomes the primary's border, the neon,
  against the `control` pane's worst at 3:1, and the test for the secondary's outline is removed with this reason in
  the file's header. This is §17's open question; if the owner answers before this task is built, the answer wins.
- The manifests: a primary button's label was dark on a neon fill on every board and is now the neon text color.
  Each records it with `buildType.color` and a comment naming §8.

**Tests first, red:** `parts.test.tsx`: at rest no kind has a `box-shadow` that is a glow and the primary has no
background fill; lit rules name the lit tokens. `e2e/glass-hover.spec.ts` gains: hovering a primary changes its fill
and its ink; moving the pointer from one control to another leaves no third control changed (the owner's condition,
§2 item 8), measured as the computed background of every other button before and after.

## Task 7. Tabs, Tag and Stat

Model: sonnet

**Files, all new, in `engine/ui/glass/`:** `Tabs.tsx`, `Tag.tsx`, `Stat.tsx`, their tests, `tabs.css`, and stories
added to `Parts.board.stories.tsx`.

**What:**
- `Tabs`: `<Tabs as="tablist" | "nav" label direction="across" | "down" items={[{ id, label, to? }]} current
  onSelect? />`. As a `tablist` its items are `tab`s (links where they have `to`, as Season's are, buttons otherwise)
  with a roving tab stop, the arrow keys along its direction, Home and End, and `aria-selected`; as a `nav` they are
  links with `aria-current="page"` and the keys are the browser's. A tab is the
  `control` pane's face, skewed, its label upright. Current: neon text color and a 3px neon bar on its lower edge
  (across) or a 4px bar on its left edge (down), never a fill. Lit as Task 6. On the phone layout a row that does not
  fit scrolls sideways with the current tab in view, as the menu bar does.
- `Tag`: `<Tag tone="yours" | "outline" | { class: key }>`: the skewed chip at `--kb-glass-skew-tag`, its label
  upright, in the `label` role. `yours` is the neon fill with its ink; a class's is the instance's fill and ink for
  that key (`--kb-glass-class-<key>-fill`, `-ink`); `outline` is the pane's edge and text color.
- `Stat`: `<Stats>` is a `dl`; `<Stat label value />` a `dt` in the `label` role and neon text color and a `dd` in
  the `body` role, on one line with the value at the end, a hairline in `--kb-glass-edge-lo` between rows.

**Tests first, red:** the roles and the keys of `Tabs` in both forms (`Tabs.test.tsx`, as
`engine/ui/glass/Carousel.tsx`'s tests hold a tablist); `Tag`'s class tone reads the instance's properties and names
no class itself; `Stats` is a `dl` whose pairs are in order. The stories are read by `e2e/a11y.spec.ts`,
`glass-text` and `glass-layout` as every board story is.

## Task 8. The title lockup

Model: sonnet

**Files:** `engine/ui/glass/PageHead.tsx`, `engine/ui/glass/parts.css`, `engine/ui/glass/parts.test.tsx`,
`engine/ui/glass/Parts.board.stories.tsx`, `glass.json` (`leadings.display` is
already 0.95; the `display` role's `leading` becomes `display`), the manifests whose page has a `PageHead`.

**What (§3):**
- The title is the `display` role in `--kb-glass-text-hi`, leaning by `--kb-glass-skew`, on the `slab` pane: a
  skewed box that runs from the page's left edge (it bleeds off it by the gutter) to a little past the title's end,
  `-slab-top` to `-slab-foot`, with `-slab-spill` as a soft radial gradient behind it, no filter but the slab's own
  backdrop blur. Its side and its foot carry a one-pixel edge in `--kb-glass-edge-hi`, and the light brightens it as
  it does a pane's; its top has none, because the slab hangs from the menu bar: its top is flush with the bar's seam,
  with no space between, and the page's own padding above the title goes. There is no slash (the design's §2, item
  16): the reference board's cyan bar at the slab's end is not built.
- The slab's fill is thin, so more of the air shows through it than through the board's. If the guard fails the
  title's 3:1 on the `slab` kind, the build lowers the kind's `dim` and leaves the fill as thin as it is.
- The title's halo (`text-shadow`) goes.
- The fact strip: `eyebrow` and `count`, where a page gives them, move from above and beside the title to one line
  under the slab, in the `label` role, on a `bar` pane that bleeds off the left edge the same way. The props keep
  their names and their words. `lead`, `leadUnder`, `actions` and `tabs` keep their places and their calms.
- On the phone layout the slab spans the width, the title keeps its cap (`min()` of the role's size and `17vw`), and
  the fact strip wraps under it.
- Under the high key the slab and the strip are the opaque ground with an edge in the text color.

**Tests first, red:** `parts.test.tsx`: the title has no `text-shadow`; the lockup draws no slash (no child or
pseudo-element in the lit gradient); the count and the eyebrow are in the strip and
the heading's accessible name still holds the count where it does today (the board match finds the heading by name).
`e2e/glass-layout.spec.ts` already holds the longest title on one line at 390px and at 200% text; it is run red by
widening the slab's padding first. Each manifest's heading, eyebrow and count record their move with `buildShift`
and a comment naming §3.

## Task 9. Season, on the parts

Model: sonnet

The one screen moved in this step, so each part has a caller in the app and the reference board's first screen has a
build to be compared with.

**Files:** `engine/ui/season/Season.tsx`, `engine/ui/season/season.css`, its tests, `engine/ui/rankings/` where
Season draws the standings from it, `e2e/boards/13-rankings.ts` and `e2e/boards/04-season-news.ts`.

**What:** the page's tab row (a `tablist` of links, `?tab=rankings|news`, with keys of its own) becomes `Tabs`; the
standings stand in a `Pane`; the class chip and "Yours" become `Tag`; a row under the pointer or the keys is lit
(`.kb-glass-lit` on the row's link, the cyan fill with the dark ink, its tags inverted as the board draws them); the
leader's medals keep their gold. No word changes, and no figure is computed differently: what a row shows is what it
shows today, so nothing new could be read about who owns a character.

**Tests first, red:** Season's tests for the tablist's roles and keys are pointed at `Tabs`' markup and fail; a row's
link has `.kb-glass-lit`; "Yours" is a `Tag` and is in the accessible name where it is today.

## Task 10. The words, the pictures and the measure

Model: sonnet

**Files:** `PRODUCT.md`, `.claude/skills/design-session/SKILL.md`, the PR.

**What:**
- `PRODUCT.md`, Brand Commitments: the glass's sentence becomes §14's. The owner approves the words in review.
- The design-session skill, "Screens": the glass's look is the reference board of
  `docs/research/2026-12-03-glass-language/`; the two-worlds boards stay the reference for what each screen holds.
- `npm run shots -- take look` and `compare` against step 1's last sheet; the PR names every screen that changed and
  the stories of the field, `Pane` and `Parts` for the owner's review of the nine recipes' inks (§17).
- **The measure (§17).** With Chromium's CPU slowed four times and the phone's size, the frames of ten seconds of the
  `page` story holding three panes are traced, with full smoke and with the pointer still: the share of frames over
  16.7ms and the longest. The same at 1440 with the pointer circling. The PR reports the numbers beside the same
  trace of main. If the phone's share of long frames is more than main's by a tenth of the frames, the narrow field
  takes the fallbacks in this order, each measured: the top light's envelope is drawn into the narrow top layer in
  place of the wrapper's mask; then panes on the phone layout take the solid fill. Which was taken, if any, is
  reported to the owner.

## Review focus

- **Blur over moving air.** A pane's backdrop is the drifting layers, so the browser blurs it again on every frame
  the air moves, for every pane on screen. Task 10 measures one page; a screen with many panes (the roster, the
  Vending Machine in step 2b) is where it would show first.
- **The top light's mask.** Two sliding layers inside a masked wrapper is a second compositing surface the size of the
  window. Its cost is the measure's, and its fallback is named.
- **The guard's pane model.** It lays the pane over the surface's brightest pixel after `saturate` and `brightness`
  as CSS defines them. A less bright but more saturated pixel could come out brighter than the one it reads; the
  rendered check measures real pixels and is the one that would catch it.
- **The cap.** The guard trusts `max` because the shader's last statement clamps to it. A change to the shader that
  adds light after the clamp makes the guard wrong while it still passes; `e2e/air.spec.ts`'s reading of real pixels
  is the second hold.
- **WebGL that is there but poor.** A context that exists and draws wrongly (a blocked extension, a software
  renderer on an old phone) gives rasters that are not the board's. The air is decoration and text never depends on
  it, but a banded or black layer would be seen.
- **The secondary's outline.** Task 6 stops holding it to 3:1 (§17). Whether a resting control still reads as a
  control on the brightest part of each of the nine recipes is looked at in the field's stories, not measured.
- **The light's listeners.** One pointer listener and one frame loop for the page: a receiver that is never removed
  (a pane unmounted mid-frame, a float closed while lit) keeps them alive.
- **Between 2a and 2b.** The shell, the page head, every `GlassButton` and Season wear the new look; every other
  screen's own cards, chips and tab rows wear the old. Which screens look worst in between is worth a list for the
  owner, since it orders step 2b.
- **The email.** Its smoke is baked from the same field. The picture changes with this step and is looked at in a
  mail client's preview, which no test here does.
