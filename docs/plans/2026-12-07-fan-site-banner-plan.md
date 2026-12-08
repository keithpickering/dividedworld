Record, written 2026-12-07.

# Fan Site's banner as a Mario tribute: plan

This is the plan for `docs/plans/2026-12-07-fan-site-banner-design.md`, sections 4 to 6 (the banner game). Sections 1 to
3 and 9 of the design are built beside it. The owner's answers (the design's section 8) are written in here: reduced
motion turns the toy off, the mushroom is a button, and a block bumped from below gives a nudge.

The work is one release: no migration, no setting, and no words a player reads beyond the button's name "Mushroom".
Every task writes its tests first and shows the red run. Task 1 is the engine. Tasks 2 to 5 are the instance's and
follow it in order.

## The numbers, in one place

`instances/divided-world/ui/fan-site-toy/numbers.ts` exports these, and nothing else defines them:

| Name | Value | Meaning |
|---|---|---|
| `TILE` | 16 | a tile's size, in CSS px |
| `ROWS` | 4 | the ground row and three above it |
| `STEP` | 1/120 | the physics step, in seconds |
| `MAX_STEPS` | 8 | the most steps one frame catches up |
| `WALK` | 3 | walking speed, in tiles a second |
| `GRAVITY` | 14.7 | in tiles a second squared |
| `JUMP` | 8.57 | the jump's upward speed, in tiles a second (apex 2.5 tiles, a running jump spans 3.5) |
| `RESPAWN_MS` | 700 | the beat between falling out of a pit and coming back |
| `BODY` | 1.5 by 1.25 | the mushroom's box, in tiles (24 by 20 px, the drawing's own box) |
| `FLOAT_ROW` | 3 | the row floating blocks sit in (two empty rows under them) |
| `BUMP_PX`, `BUMP_MS` | 4, 160 | how far a bumped block rises, and how long it takes to settle |

## Task 1: the engine's place for a theme's toy

Model: sonnet

Files: `engine/ui/types.ts` (`ThemeOption`), `engine/ui/frame/Frame.tsx` (beside `art`, line 57), `engine/ui/frame/frame.css`
(`.kb-banner`), `engine/ui/tokens.css`, `engine/ui/frame/Frame.test.tsx`, `engine/ui/tables.test.tsx`.

- `types.ts`:
  `export interface BannerToyProps { readonly width: number; readonly height: number; readonly random: () => number }`,
  `export type BannerToyLoader = () => Promise<{ readonly default: ComponentType<BannerToyProps> }>`, and
  `readonly toy?: BannerToyLoader` on `ThemeOption`, documented as the design's section 6 describes it.
- `Frame.tsx`: when `ui.themes?.find((t) => t.key === theme)?.toy` exists, render
  `<div className="kb-banner-toy" aria-hidden={false}>` as the banner's last child, holding the loaded component in a
  `Suspense` with no fallback. Measure the banner with a `ResizeObserver` and pass `width` and `height`. Read reduced motion
  from `useMotionReduced()`. Pass `random`: in the e2e build (`import.meta.env.MODE === 'e2e'`),
  `seededRng(new URLSearchParams(location.search).get('seed') ?? 'kb-e2e')`. Otherwise, `seededRng` seeded from
  `crypto.getRandomValues`. Once the component has mounted, set `data-kb-toy` on `.kb-banner`. A load that fails leaves
  the banner unmarked and logs nothing a player sees.
- With `reduced` true the toy is not mounted at all and the banner is not marked, so the theme's still scene is drawn.
- `frame.css`: `.kb-banner { position: relative; }` (check first that nothing positioned inside it changes).
  `.kb-banner-toy { position: absolute; inset: 0; overflow: hidden; pointer-events: none; border-radius: inherit; }`.
  `.kb-banner[data-kb-toy]` reads `var(--kb-banner-scene-under-toy)` in place of `var(--kb-banner-scene)` in its
  background list.
- `tokens.css`: `--kb-banner-scene-under-toy: var(--kb-banner-scene);`.

Tests first:
- `Frame.test.tsx`: a theme with a toy mounts it once in `.kb-banner-toy` with numeric `width` and `height` and a
  `random` that returns numbers in [0, 1). A theme without one mounts nothing and leaves no `data-kb-toy`. A toy whose
  loader rejects leaves no `data-kb-toy`. Switching away from the theme unmounts it.
- `tables.test.tsx`: `.kb-banner[data-kb-toy]`'s background reads `--kb-banner-scene-under-toy` in the scene's place.
  `.kb-banner-toy` has `pointer-events: none` and `overflow: hidden`.

## Task 2: the level

Model: sonnet

Files: `instances/divided-world/ui/fan-site-toy/numbers.ts`, `level.ts`, `level.test.ts`.

`level.ts` exports `type Tile = 'ground' | 'block' | 'question' | 'empty'`,
`interface Level { readonly cols: number; readonly tiles: readonly (readonly Tile[])[]; readonly start: { col: number } }`
(`tiles[row][col]`, row 0 the ground row), and `makeLevel(width: number, random: () => number): Level`.
`cols = Math.floor(width / TILE)`. The level is built from segments chosen with `random`: flat (2 to 5 tiles), a pit (2 or
3), a step (up one, flat 1 to 3, down one), floating blocks (3 to 5 tiles at row 2, one of them `question`), and a column
(2 high). The rightmost 12 columns are fixed: today's scene's stacked blocks and floating blocks, read off the scene's
SVG (`--kb-banner-scene` in `instances/divided-world/ui/themes/fan-site.css`). The start is at the first solid column that
is at least three tiles from any pit, searched from the left.

Tests first, each over 500 seeds and the widths 360, 390, 768, 1200 and 1440 (columns are counted from the right edge, so column `cols - 1` is the
rightmost and a partial tile, if any, is at the left):
- the start stands on ground and is at least three tiles from any pit;
- no pit is wider than 3 tiles; no column of blocks rises more than 2 tiles above the ground beside it;
- the first and last columns hold ground at row 0 (walls are the banner's edges, which the physics treats as solid);
- the rightmost 12 columns equal the fixed tail;
- every `block` or `question` above row 2 is in `FLOAT_ROW` with rows 1 and 2 under it empty;
- the same seed and width give a deep-equal level, and two different seeds give different levels for at least 90% of
  pairs at 1200.
Poison: a generator that allows a 4-wide pit fails the second test by name.

## Task 3: the body

Model: sonnet

Files: `instances/divided-world/ui/fan-site-toy/body.ts`, `body.test.ts`.

`body.ts` exports `type Mode = 'standing' | 'walking' | 'jumping' | 'falling' | 'gone'`,
`interface Body { x; y; vx; vy; mode; facing: 1 | -1; goneMs }` (in tiles, y up from the ground row's top),
`start(level): Body`, `press(body): Body` and `step(body, level, dt): Body` (pure; `dt` is seconds of real time, split
into `STEP`s, at most `MAX_STEPS`).

- `press` while `standing` starts walking: `facing` points away from the nearer edge of the level. While `walking`, it
  jumps (`vy = JUMP`, `vx` kept). In any other mode, it returns the body unchanged.
- `step` moves across then down against solid tiles and the level's two edges. A rise stopped by a tile reports that
  tile (`bumped: { col, row } | null` on the result), which the drawing nudges. A wall reverses `facing` and `vx`.
  Walking off a ledge is `falling`. Landing makes `walking` again if `vx` is not 0. Below row 0 by one body height is
  `gone`. After `RESPAWN_MS` of `gone`, the body is `start(level)`.

Tests first:
- a body walking on flat ground reaches a wall and comes back;
- a jump over a 3-wide pit at walking speed lands on the far side; the same jump over 4 does not;
- `vx` is the same just before and just after a jump; a press in the air changes nothing;
- a body in a pit is `gone`, then after `RESPAWN_MS` stands at the start;
- one call with `dt = 1` takes `MAX_STEPS` steps, no more;
- over 500 seeded levels at 1200, a body pressed once walks for 60 simulated seconds without leaving the level's box
  except through a pit.

## Task 4: the drawing

Model: sonnet

Files: `instances/divided-world/ui/fan-site-toy/art.ts`, `Toy.tsx`, `toy.css`, `Toy.test.tsx`,
`instances/divided-world/ui/index.ts` (Fan Site's entry: `toy: () => import('./fan-site-toy/Toy.tsx')`),
`instances/divided-world/ui/themes/fan-site.css` (`--kb-banner-scene-under-toy`: the hills alone, the scene's last two
layers).

- `art.ts` holds the tile and mushroom SVG strings (the theme's current ones, moved here verbatim). A test asserts
  that `fan-site.css`'s `--kb-folder-new`, the scene's mushroom and the scene's tiles hold those same strings, so the
  two cannot drift. A theme file cannot import, so the test is what holds them together.
- `Toy.tsx` draws the level once per `makeLevel` result as one `<svg>` along the layer's foot (`aria-hidden`), and the
  mushroom as a `<button type="button" aria-label="Mushroom" class="kb-toy-mushroom">` holding its SVG, positioned with
  `transform: translate()` and given `pointer-events: auto` only while `standing` or `walking`. It runs a
  `requestAnimationFrame` loop only while the body is not standing. The loop stops on `visibilitychange` to hidden and
  when an `IntersectionObserver` reports the banner out of view, and starts again when it comes back. When `width`
  changes, the level is drawn again from a fresh `random` stream seeded by the first value the toy drew, and the body
  starts again.
- A tile `step` reports as bumped rises `BUMP_PX` and settles over `BUMP_MS` (a CSS animation on that tile's group).
- Focus ring: `--kb-banner-focus`, as the banner's other controls.

Tests first (`Toy.test.tsx`, with fake timers and a stubbed `requestAnimationFrame`):
- the level draws the tiles `makeLevel` gave, and the button is named "Mushroom";
- the first press moves the button's transform across over frames; a second press while walking raises it and keeps
  the across speed;
- while in the air, the button's computed `pointer-events` is `none`;
- a jump into a floating block from below marks that block bumped;
- a hidden document requests no frames.

## Task 5: in the browser

Model: sonnet

Files: `e2e/banner-toy.spec.ts`.

At `?fixture=boards&story=boards-01-index--index&seed=toy-1` with Fan Site applied, at 1440 and at 390:
- the scene's own mushroom and blocks are not drawn (the computed background is the under-toy scene) and the toy's are;
- a press on the mushroom sets it walking; within 3 s its box has moved at least 2 tiles;
- the mushroom never covers the search box's box while it takes presses: sample 120 frames after a jump and assert that
  whenever its box overlaps the search box, its `pointer-events` is `none`;
- `reducedMotion: 'reduce'`: no toy is mounted, and the theme's still scene is drawn;
- Tab from the search box's button reaches the mushroom, and Enter starts it walking.

## Review focus

- The engine names no game and no instance: `toy` is a loader and props, and nothing in `engine/` reads Fan Site.
- The toy computes nothing from a private fact and sends nothing: no fetch, no storage, no Act.
- The mushroom takes a press only while standing or walking, so it never catches a press meant for the search box.
- `art.ts` and `fan-site.css` hold the same drawings, and the test that says so has been seen to fail on a changed
  stroke.
- Reduced motion mounts no toy and leaves the theme's still scene.

## Plan gaps, found while building (2026-12-07)

- **Task 1.** `BannerToyProps` carries no `reduced`: the toy is not mounted where motion is reduced, so it never sees it. The
  loader is called from a `useEffect` in `engine/ui/frame/BannerToy.tsx` rather than through `React.lazy`/`Suspense`, so a
  module that fails to load is caught there and the banner stays unmarked. `tools/check-theme.mjs` holds
  `--kb-banner-scene-under-toy` to the scene's rules (the plan named the token but no check for it).
- **The hills (design, section 9).** The scene's rules keep every scene layer within the clear, so the taller hills are
  the banner's glow, and `engine/ui/contrast.ts` reads an inline SVG in a glow by its paints. Fan Site's
  `--kb-banner-scene-under-toy` is then `none`.
- **Task 2.** The mushroom starts where the still scene draws it, not at the first safe column from the left, so nothing
  moves when the toy loads. The first segment of a level is always a pit, so every level at a tablet's width or wider
  has one (seed `toy-1` drew none before). Column test 4 counted no higher than row 2 and could not see a three-high
  column; it counts to the top row now.
- **Task 3.** A jump launched from the pit's brink spans the 3.5 tiles plus the body's width, so it clears a pit a little
  under five wide. The test that said "none four wide" says "none six wide". The bump is reported by `step`, which
  returns `{ body, bumped }`.
- **Task 4.** Tiles are drawn as `data:` images of art.ts's SVG (the page's CSP allows `img-src data:`), not inline
  markup, so no `dangerouslySetInnerHTML` enters the code. The part tile at the banner's left edge is drawn as ground.
- **Task 5.** The theme picker story has no banner, so the spec takes Fan Site's built stylesheet from the picker and
  applies it to the index story, as the app applies a theme.
- **Task 3, the body's shape.** The mushroom is drawn at 1.3 times the thread icon (`BODY_SCALE`), so its box is 1.5 by
  1.625 tiles, not 1.25 high. The direction it faces is the sign of `vx`, so `Body` holds no `facing`, and it holds `acc`,
  the time not yet stepped.
- **Task 1, the layer's place.** The toy's layer comes before the Boards button, not after it, so the tab order is the
  search box, the mushroom, then Boards.
- **Review (spec and quality, 2026-12-07).** The spec review found the e2e spec short of the plan. The spec now Tabs from
  the last control before the toy (the search box on a desk, the logo on a phone, where the search is not drawn). It
  samples 120 frames of a jump and holds `pointer-events: none` wherever the mushroom rises or overlaps the search box. It
  runs every test at both sizes. The quality review found no blocking defect. Its findings were answered with tests,
  each driven red on a poisoned `body.ts`, `Toy.tsx` or `BannerToy.tsx`:
  - landing on a step's top, walking off its end, and a 300-level fuzz with random presses that holds the body out of
    every tile;
  - the dead half of the pit test removed;
  - the level's picture shown to change with width and chance;
  - an unmount that leaves no frame asked for;
  - a loaded module with no toy in it leaves the banner unmarked (the guard was `!== null`);
  - the logo's copy is not drawn under forced colors, which repaints it over the word.

  Left as built, by choice:
  - once pressed, the mushroom walks until a pit takes it, as a mushroom does in the games, so frames run while the
    banner shows (they stop when it is hidden or scrolled out);
  - a change in the banner's width draws a new level and stands the mushroom at its start;
  - focus stays on the button for the 0.7 s it is gone;
  - the toy takes a `level` prop that only its tests pass.

## Tasks 6 to 10: blocks, coins, hills and the tagline (design, section 11)

New numbers in `numbers.ts`: `RISE_MS` 800 (a mushroom's rise out of a block), `COIN_DELAY_MS` 1000 (the beat before the
first coin), `COIN_REACH` 2 (how many tiles over a top a coin may sit), `CLEAR_PAD` 4 (px kept round the banner's content).

### Task 6: the hills tile and the tagline's gap

Model: inline

Files: `art.ts` (`hills()`), `engine/ui/tokens.css` (`--kb-tagline-gap: 0px`), `engine/ui/frame/frame.css` (`.kb-tagline`
`margin-top`), `instances/divided-world/ui/themes/fan-site.css` (regenerated from `themeTokens()`, and the gap in each
block). Test first: `art.test.ts` holds the glow to one image, `384px 96px repeat-x`, anchored right.

### Task 7: the engine hands the toy the banner's content boxes

Model: inline

Files: `engine/ui/types.ts` (`BannerToyRect`, `BannerToyProps.clear`), `engine/ui/frame/BannerToy.tsx` (measure each
child of the banner but the layer, relative to the layer, skipping any with no size, on the same observer as the layer's
size, watching each child too), `engine/ui/frame/Frame.test.tsx`. Test first: the toy is handed one box per sized child,
none for the layer itself.

### Task 8: the world (pure)

Model: inline

Files: `body.ts` (a `rising` mode; `tick` exported), `world.ts`, `world.test.ts`. `world.ts` holds the mushrooms (each
with the block it rose from, or none for the first), the spent blocks, the coin and its beat, and steps them all on one
fixed clock. Tests first: a lit `?` bumped goes spent and a mushroom rises from it and walks away from the bumper; a spent
one bumped spawns nothing; two walkers meeting both turn, a walker meeting a stander turns alone, two overlapping and
parting are left alone; a risen mushroom in a pit is removed and its block relit, while the first comes back; the coin
appears a beat after the first walk, on a cell `coinCells` gives; every such cell, over 300 seeded levels, is empty, within
reach of a top a walker reaches and never over a `?`; a coin's cell overlaps no `clear` box; a moving mushroom over the
coin collects it and another appears elsewhere; `pressable` is false over a `clear` box.

### Task 9: the drawing

Model: inline

Files: `art.ts` (`block('used')`, `coin()`, `sparkle()`), `Toy.tsx`, `toy.css`, `Toy.test.tsx`. One button per mushroom;
a rising one clipped at its block's top and drawn under the floats; spent blocks drawn dim; the coin spinning (a CSS
animation); a sparkle where one was collected. Tests first: a `?` bumped turns dim and a second "Mushroom" appears; a
risen mushroom in a pit relights its block and, if focused, hands focus to the first; the coin is drawn after a walk, and
collected leaves a sparkle and moves.

### Task 10: in the browser

Model: inline

Files: `e2e/banner-toy.spec.ts`. At a desk, the coin, once shown, overlaps none of the banner's content boxes; a mushroom
over the search box never takes a press.

### Review focus, section 11

- No mushroom takes a press over the banner's words or controls, on the ground, in the air or on a floating row.
- Mushrooms never lock: two overlapping ones moving apart are not turned again.
- The count of mushrooms is bounded by the level's `?` blocks; a width change starts the world over.

## Tasks 11 to 13: the coin count, higher coins and the game over (design, section 14)

### Task 11: the world (pure)

Model: inline

Files: `numbers.ts` (`EASY_COINS`), `world.ts`, `world.test.ts`. The world gains `coins`, the count this game, and
`Events` gains `over`. Tests first: collecting a coin counts it; the first EASY_COINS coins are placed on the easy cells
and later ones on any open-sky cell, never over a pit, a `?` block's two tiles, the banner's content or above the
layer's top, and every easy cell is among them; the first mushroom back from a pit while another is out walks, and back
after a game over stands; the last mushroom lost ends the game, once, setting the count to 0 and moving a high coin
onto an easy cell.

### Task 12: the counter and the sound

Model: inline

Files: `Toy.tsx`, `toy.css`, `Toy.test.tsx`, `sounds.ts` (`banner-toy.over`, Laugh Track's chip boo on the interface
bus), `sounds.test.ts`, `index.test.tsx`. Tests first: no counter text before a coin; "Coins: 1" in a polite status
after one; gone after a game over, with the boo played; the counter's box is handed to the world as a box the coins keep
clear of.

### Task 13: in the browser

Model: inline

Files: `e2e/banner-toy.spec.ts`. At a desk and on a phone, the counter, shown, overlaps none of the banner's content
boxes and its text has a contrast of at least 4.5:1 against the sky behind it.
