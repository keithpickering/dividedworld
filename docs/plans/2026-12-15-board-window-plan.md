Record, written 2026-12-15.

# The board's window on a desktop: plan

Carries out `docs/plans/2026-12-15-board-window-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-15-board-window-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-15-board-window-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code (`npx vitest run <file>`, `node tools/test-e2e.mjs <spec>`). Run `npm run typecheck` and
`npm run build` once after the last task, with the tail in the PR. No database, bucket or connector is touched.

The look is `docs/research/2026-12-15-board-window/04-haze-1280-wide-2560.png` and its neighbors. They are pictures of
a stylesheet laid over the demo app (`mock.css` there), not code to copy: the mockup moves the page into a scrolling
box, and this plan does not (design, section 3). Its haze is a photograph; the build's is the instance's field.

**Words.** *Windowed*: the browser window is wider than 1280px, so the board is a 1280px window on the desktop.
*Maximized*: it is 1280px or narrower, and the board is as it stands today.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Tasks 1 to 4 and 6 to 8 are engine. Task 5 adds the `desktop` surface to the engine's `GlassSurface`
and its recipe to Divided World's glass. No instance is named in the engine.

**The masks.** Nothing here adds a response, a payload, a Realtime event or a timing.

**Ways out.** No state is added. The window the Lens slid aside goes back when the Lens closes.

**Copy.** No word a player reads is added.

**The PR shows** pictures at 2560 by 1440, 1920 by 1080, 1366 by 768 and 1280 by 720, of the Index and of a long
thread scrolled part way, each with the Lens closed and docked; one of them with Smoke Off and one at high contrast;
a recording of the scrollbar dragged, paged and stepped, and of Its Curtains' confetti leaving the window; and the
first-load splash beside the page it hands to at 1920px.

## Task 1. The window's place

Model: haiku

**Files:**
- `engine/ui/frame/window-place.ts`, new and pure (no import).
- The builder's tests: `engine/ui/frame/window-place.test.ts`.

Boundary: engine/ui/frame/window-place.ts

Spec:

```ts
/** The window's widest, in px. */
export const WINDOW_MAX = 1280;
/** The room kept between the window and a docked float, and between that float and the screen's right edge, in px. */
export const DOCK_GAP = 16;
export interface WindowPlace {
  /** True where the browser window is wider than WINDOW_MAX. */
  readonly windowed: boolean;
  /** The window's left edge and its width, in px from the browser window's left. */
  readonly left: number;
  readonly width: number;
  /** A docked float's left edge, in px from the browser window's left; null where none is docked. */
  readonly dockLeft: number | null;
  /** The room the float takes, in px from the browser window's right edge: what the page inside a maximized window gives up, and where a windowed one ends. 0 where none is docked and the window is maximized. */
  readonly room: number;
}
export function windowPlace(viewport: number, dock: number | null): WindowPlace;
```

`viewport` is the browser window's width in px. `dock` is a docked float's width in px, or null where none is docked.
The function changes nothing and gives equal results for equal arguments.

It throws a `RangeError` where `viewport` is not a finite number above 0, or `dock` is a number that is not finite or
is below 0.

`viewport` need not be a whole number: only `left`, while windowed, is floored. A `dock` of 0 is a dock (`dockLeft` is
a number), not none. Maximized, a dock wider than the browser window gives a negative `dockLeft` by the rule below;
nothing holds it in, since the float keeps its own `max-width`.

**Maximized** (`viewport <= WINDOW_MAX`): `windowed` false, `left` 0, `width` `viewport`.
- No dock: `dockLeft` null, `room` 0.
- A dock of `d`: `dockLeft` is `viewport - DOCK_GAP - d`, `room` is `d + 2 * DOCK_GAP`.

**Windowed** (`viewport > WINDOW_MAX`): `windowed` true.
- No dock: `width` is `WINDOW_MAX`, `left` is `Math.floor((viewport - WINDOW_MAX) / 2)`, `dockLeft` null, `room` is
  `viewport - left - width`.
- A dock of `d`: let `free` be `viewport - d - 2 * DOCK_GAP`. `width` is `Math.max(0, Math.min(WINDOW_MAX, free))`.
  `left` is `Math.max(0, Math.min(Math.floor((viewport - WINDOW_MAX) / 2), free - width))`. `dockLeft` is
  `left + width + DOCK_GAP`. `room` is `viewport - left - width`.

| viewport | dock | windowed | left | width | dockLeft | room |
| --- | --- | --- | --- | --- | --- | --- |
| 1280 | null | false | 0 | 1280 | null | 0 |
| 390 | null | false | 0 | 390 | null | 0 |
| 1200 | 384 | false | 0 | 1200 | 800 | 416 |
| 1281 | null | true | 0 | 1280 | null | 1 |
| 1920 | null | true | 320 | 1280 | null | 320 |
| 1921 | null | true | 320 | 1280 | null | 321 |
| 2560 | null | true | 640 | 1280 | null | 640 |
| 2560 | 460 | true | 640 | 1280 | 1936 | 640 |
| 1920 | 460 | true | 148 | 1280 | 1444 | 492 |
| 1772 | 460 | true | 0 | 1280 | 1296 | 492 |
| 1600 | 460 | true | 0 | 1108 | 1124 | 492 |
| 1281 | 410 | true | 0 | 839 | 855 | 442 |
| 1300 | 2000 | true | 0 | 0 | 16 | 1300 |

Invariants, for every integer `viewport` from 1 to 4000 and `dock` of null, 360 and 460:
- `left >= 0`, `width >= 0`, and `left + width <= viewport`;
- with no dock while windowed, `left` equals `Math.floor((viewport - WINDOW_MAX) / 2)`;
- with a dock while windowed and `viewport >= dock + 2 * DOCK_GAP`, `dockLeft + dock + DOCK_GAP <= viewport` and
  `dockLeft - (left + width)` is `DOCK_GAP`;
- with a dock while windowed, `left` is never more than it is with no dock at the same `viewport`.

Acceptance: `engine/ui/frame/window-place.acceptance.test.ts`

## Task 2. The scrollbar's arithmetic

Model: haiku

**Files:**
- `engine/ui/frame/scrollbar-model.ts`, new and pure (no import).
- The builder's tests: `engine/ui/frame/scrollbar-model.test.ts`.

Boundary: engine/ui/frame/scrollbar-model.ts

Spec:

```ts
/** The thumb's shortest, the distance an arrow steps, and the hold before a held press repeats and between repeats. */
export const MIN_THUMB = 16;
export const LINE = 40;
export const REPEAT_DELAY_MS = 250;
export const REPEAT_EVERY_MS = 50;
export interface Bar {
  /** The track's length between the two arrow buttons, in px. */
  readonly track: number;
  /** The scrolling viewport's height and the content's whole height, in px: the range scrolled is `content - view`. */
  readonly view: number;
  readonly content: number;
  /** How far it is scrolled, in px. */
  readonly scroll: number;
  /** The height a reader sees clear of the chrome, in px: a page is this less a line. */
  readonly page: number;
}
export interface Thumb { readonly length: number; readonly offset: number }
/** The thumb's length and its offset from the track's start; null where there is nothing to scroll or no room for a thumb. */
export function thumb(bar: Bar): Thumb | null;
/** The scroll that puts the thumb's start `offset` px along the track. */
export function scrollAt(bar: Bar, offset: number): number;
/** The scroll after one step of a line or a page, up (-1) or down (1). */
export function step(bar: Bar, kind: 'line' | 'page', dir: -1 | 1): number;
/** Where a point `at` px along the track is: before the thumb (-1), on it (0) or after it (1); 0 where there is no thumb. */
export function trackSide(bar: Bar, at: number): -1 | 0 | 1;
```

Each changes nothing and gives equal results for equal arguments. Each throws a `RangeError` where any of `track`,
`view`, `content`, `scroll` or `page` is not a finite number or is below 0. `scrollAt` and `trackSide` throw one where
`offset` or `at` is not a finite number (a negative one is allowed).

Let `max` be `Math.max(0, content - view)`, and `at` (inside `thumb`) be `scroll` held between 0 and `max`.

- `thumb` is null where `max` is 0, or `track < MIN_THUMB`. Otherwise `length` is
  `Math.min(track, Math.max(MIN_THUMB, Math.round(track * view / content)))` and `offset` is
  `Math.round((track - length) * at / max)`.
- `scrollAt` is 0 where `thumb` is null or `track - length` is 0. Otherwise, with `offset` held between 0 and
  `track - length`, it is `Math.round(max * offset / (track - length))`.
- `step` is `scroll + dir * amount`, held between 0 and `max`, where `amount` is `LINE` for a line and
  `Math.max(LINE, page - LINE)` for a page. Where `max` is 0 it is 0.
- `trackSide` is -1 where `at < offset`, 1 where `at >= offset + length`, else 0.

A `scroll` above `max` is not an error: `thumb` holds it at `max`, and `step` holds its result between 0 and `max`
whatever it started from. A `view` of 0 is not an error either: the rules above apply as written.

| track | view | content | scroll | page | thumb |
| --- | --- | --- | --- | --- | --- |
| 1000 | 1200 | 6000 | 0 | 1000 | length 200, offset 0 |
| 1000 | 1200 | 6000 | 2400 | 1000 | length 200, offset 400 |
| 1000 | 1200 | 6000 | 4800 | 1000 | length 200, offset 800 |
| 1000 | 1200 | 6000 | 9999 | 1000 | length 200, offset 800 |
| 1000 | 1200 | 1200 | 0 | 1000 | null |
| 1000 | 1200 | 800 | 0 | 1000 | null |
| 1000 | 1200 | 600000 | 598800 | 1000 | length 16, offset 984 |
| 12 | 1200 | 6000 | 0 | 1000 | null |
| 1000 | 1200 | 1250 | 50 | 1000 | length 960, offset 40 |

With `track` 1000, `view` 1200, `content` 6000, `page` 1000:

| call | result |
| --- | --- |
| `scrollAt(bar, 400)` | 2400 |
| `scrollAt(bar, -5)` | 0 |
| `scrollAt(bar, 9999)` | 4800 |
| `step({ ...bar, scroll: 0 }, 'line', 1)` | 40 |
| `step({ ...bar, scroll: 4790 }, 'line', 1)` | 4800 |
| `step({ ...bar, scroll: 20 }, 'line', -1)` | 0 |
| `step({ ...bar, scroll: 0 }, 'page', 1)` | 960 |
| `step({ ...bar, scroll: 100 }, 'page', -1)` | 0 |
| `step({ ...bar, scroll: 0, page: 30 }, 'page', 1)` | 40 |
| `trackSide({ ...bar, scroll: 2400 }, 399)` | -1 |
| `trackSide({ ...bar, scroll: 2400 }, 400)` | 0 |
| `trackSide({ ...bar, scroll: 2400 }, 599)` | 0 |
| `trackSide({ ...bar, scroll: 2400 }, 600)` | 1 |
| `trackSide({ ...bar, content: 1200, scroll: 0 }, 500)` | 0 |

Invariant: for the bar above and every `scroll` from 0 to 4800 in steps of 24, `scrollAt(bar, thumb(bar).offset)` is
within 3 of `scroll`.

Acceptance: `engine/ui/frame/scrollbar-model.acceptance.test.ts`

## Task 3. The window's box

Model: sonnet

The design's sections 1, 2 and 5, with no desktop, no drawn scrollbar and no Lens yet: after this task a windowed
board is a 1280px framed window, centered, on the glass's plain ground, and scrolls by wheel and keyboard with no
scrollbar drawn. Task 4 draws the bar.

**Files:**
- `engine/ui/tokens.css`: `--kb-window-max: 1280px` beside `--kb-board-max`, and `--kb-window-edge: 4px`.
- `engine/ui/frame/frame.css`:
  - On the root where a board page is drawn (`:root:has(.kb-tb)`, where `--kb-toolbar-height` is set), under
    `@media (min-width: 1281px)`: `--kb-window-width: var(--kb-window-max)` and
    `--kb-window-left: round(down, calc((100vw - var(--kb-window-max)) / 2), 1px)`. Maximized they are `100%` and `0px`.
    Task 6 overrides the two on the root's own style while the Lens is docked.
  - `.kb-frame`: `background: var(--kb-page-bg)`, `min-height: 100dvh` and `box-sizing: border-box` at every width, so
    the page ground is the window's. Windowed: `width: var(--kb-window-width)`, `margin-left: var(--kb-window-left)`,
    the frame's two edges as 4px borders of `--kb-meter-face` with the bevel lines the mockup's `mock.css` draws (light
    and white on the left, shadow and dark on the right), and `padding-right: 16px` for the scrollbar's column. Its
    `overflow-x: clip` now cuts at the window; rewrite the comment above it.
  - `.kb-titlebar`: windowed, `left: calc(var(--kb-window-left) + var(--kb-window-edge))`,
    `width: calc(var(--kb-window-width) - 2 * var(--kb-window-edge))`, `right: auto`, and no side borders (the frame
    has them).
  - `html[data-kb-float='dock'] .kb-frame`: windowed, no `padding-right` beyond the scrollbar's (Task 6 moves the
    window instead).
  - `.kb-vignette`: not drawn while windowed. Rewrite its comment's account of the gutters.
- `engine/ui/frame/toolbar.css`: `.kb-tb` placed as the title bar is, windowed.
- `engine/ui/base.css`: windowed and on a board page (`:root:has(.kb-frame) body`), the body's background is
  `var(--kb-glass-ground)`. Maximized it is unchanged.
- `engine/ui/frame/scrollbar.css`: windowed, the document's own bar is not drawn: `scrollbar-width: none` on
  `:root:has(.kb-frame)` and `display: none` on its `::-webkit-scrollbar`. Chromium ignores `::-webkit-scrollbar` where
  `scrollbar-width` is set, which is wanted here; say so in the file's comment. Boxes inside `.kb-frame` keep the
  styled bar.
- `engine/ui/thread/thread.css`: `.kb-new-bar`, windowed, `left: var(--kb-window-left)`,
  `width: var(--kb-window-width)`, `right: auto`.
- `engine/ui/frame/Hud.tsx`: beside `--kb-hud-measured` (the measuring effect near line 325), set `--kb-hud-band` on
  the root: the HUD's measured height less the tab's (`TAB` times the HUD's zoom), in px, rounded up; removed where
  `--kb-hud-measured` is. With no tab it equals the measured height.
- `instances/divided-world/ui/hype/Camera.tsx` reads the body's background to put on its plane. Read it, and where the
  stage is drawn windowed make it read `.kb-frame`'s. Say in the PR what was found.

`100vw` is the browser window's width with its scrollbar, and windowed there is none, so it is the layout's width.
The media query's 1281px is `WINDOW_MAX + 1`: a builder's test reads both from their sources and holds them equal.

**Tests first.**
- `engine/ui/frame/hud-band.test.tsx`: the HUD sets `--kb-hud-band` to its height less the tab's, and removes it.
- `e2e/board-window.spec.ts`, new. At 2560, 1920 and 1281 wide: `.kb-frame`'s box is `windowPlace(width, null)`'s
  `left` and `width` (import the function); the title bar and toolbar are inside the frame's edges; the column is
  1200px at 1920 and wider; `window.innerWidth - document.documentElement.clientWidth` is 0; nothing scrolls sideways;
  the HUD spans the screen. At 1280 and 390: the frame spans the screen, has no border, and the document's bar is the
  styled one (as `e2e/scrollbar.spec.ts` reads it).
- `e2e/board-width.spec.ts` measures the vignette and the gutters at wide sizes: change the cases this task makes
  untrue, keep the rest.

Acceptance: by eye: the PR's pictures of a windowed board at 1920 and 2560 beside
`docs/research/2026-12-15-board-window/04-haze-1280-wide-2560.png`, for the frame's two edges, the bars inside them
and the theme's ground at the column's sides; and at 1280 beside today's, for no change.

## Task 4. The drawn scrollbar

Model: sonnet

The design's section 3.

**Files:**
- `engine/ui/frame/scroll-source.ts`, new: the one interface the bar reads the scroll through (design, section 12).
  ```ts
  export interface ScrollSource {
    /** The viewport's height, the content's whole height and how far it is scrolled, in px. */
    read(): { readonly view: number; readonly content: number; readonly scroll: number };
    scrollTo(y: number): void;
    /** Calls `changed` after the scroll, the viewport's size or the content's height changes; returns the unsubscribe. */
    subscribe(changed: () => void): () => void;
  }
  export function documentSource(win?: Window): ScrollSource;
  ```
  `documentSource` reads `innerHeight`, `document.documentElement.scrollHeight` and `scrollY`; scrolls with
  `scrollTo({ top, behavior: 'instant' })`; and subscribes to the window's `scroll` and `resize` and a `ResizeObserver`
  on `document.documentElement` and `document.body`.
- `engine/ui/frame/WindowScrollbar.tsx`, new: the bar. `aria-hidden`, no tab stop, drawn only while windowed (a
  `matchMedia('(min-width: 1281px)')` the component follows). Two buttons that are `<span>`s, the track and the thumb.
  It uses Task 2's functions for every number and holds none of its own.
  - It reads the source at most once a frame.
  - The thumb drags with pointer capture: `scrollAt` of the thumb's offset under the pointer, keeping the point of the
    thumb that was pressed under the pointer.
  - A press on the track steps a page toward the pointer, then after `REPEAT_DELAY_MS` every `REPEAT_EVERY_MS`, and
    stops when `trackSide` of the pointer is 0, on release, or when the pointer leaves the track.
  - A press on an arrow steps a line and repeats the same way until release or leave.
  - Only the primary button presses. A pressed part is marked (`data-kb-pressed`) for the stylesheet.
  - `page` is the bar's own height (the room between the toolbar and the HUD's band).
- `engine/ui/frame/scrollbar.css`: the bar's look, from the rules the file has for the document's: the same face,
  bevels, checker and arrow images, so one set of values draws both. It is fixed at
  `left: calc(var(--kb-window-left) + var(--kb-window-width) - var(--kb-window-edge) - 16px)`,
  `top: var(--kb-toolbar-height)`, `bottom: var(--kb-hud-band, 0px)`, 16px wide, at the toolbar's `z-index`. With no
  thumb its arrows are the disabled gray. Under `forced-colors: active` it is drawn in `ButtonFace`, `ButtonText` and
  `ButtonBorder`. `touch-action: none` on the thumb.
- `engine/ui/frame/Frame.tsx`: draws `<WindowScrollbar source={...} />` after the `Toolbar`, outside every jolted part.

**Tests first.**
- `engine/ui/frame/scroll-source.test.ts`: reads, scrolls and notifies; the unsubscribe stops it.
- `engine/ui/frame/WindowScrollbar.test.tsx`, against a fake source and fake timers: the thumb's place follows the
  source; a drag scrolls; a held track press pages and stops at the pointer; a held arrow repeats and stops on
  release; nothing is drawn maximized; it is `aria-hidden` and holds no focusable element.
- `e2e/board-window.spec.ts`, on the long thread at 1920 by 1080: dragging the thumb to the track's end reaches the
  page's end; a click below the thumb moves `scrollY` by the bar's height less 40; a click on the down arrow moves it
  by 40; the bar ends at the HUD's band; `mouse.wheel` with the pointer over the desktop scrolls the page.
- `e2e/scrollbar.spec.ts`: a case at 1400 wide that the document's own bar takes no width.

Acceptance: by eye: the PR's recording of the bar dragged, paged, stepped and held, and its picture beside the
document's own bar at 1280, for the same look.

## Task 5. The desktop

Model: sonnet

The design's section 4.

**Files:**
- `engine/ui/types.ts`: `'desktop'` joins `GlassSurface`.
- `engine/ui/glass/apply.ts`: `classLargeText.desktop` is `'none'`, with a comment that nothing is written on it.
- `instances/divided-world/ui/glass.json`: `smoke.surfaces.desktop` is `"desktop"`, and `smoke.recipes.desktop` is the
  page's recipe at 55% of each opacity, to start from:
  `colors` `#307fbd` 0.42, `#307fbd` 0.35, `#7829ff` 0.55, `#7829ff` 0.55; `narrowColors` `#307fbd` 0.42, `#7829ff`
  0.55, `#7829ff` 0.55. The owner settles the numbers by eye in the PR.
- Every fixture that gives a whole `surfaces` record (`engine/ui/glass/Smoke.test.tsx`, `web/src/data/supabase.test.tsx`
  and what `npm run typecheck` names) gains the key.
- `engine/ui/frame/Desktop.tsx`, new: `<div className="kb-desktop" aria-hidden="true">` holding
  `<Smoke surface="desktop" loop layer={PAGE_LAYER} />`. It is mounted only while windowed (the same media query the
  scrollbar follows; share one hook, `engine/ui/frame/windowed.ts`), so a maximized board draws no smoke for it.
- `engine/ui/frame/Frame.tsx`: draws `<Desktop />` as the sibling before `.kb-frame`.
- `engine/ui/frame/frame.css`: `.kb-desktop` is fixed, `inset: 0`, `z-index: -1`, `pointer-events: none`, with
  `background: var(--kb-glass-ground)`. High contrast draws the ground alone.
- `engine/ui/glass/base.css`: the rule that hides a glass page's haze under a modal (`:root[data-kb-smoke-held]`, near
  line 210) names `.kb-desktop .kb-smoke` too.

`z-index: -1` puts the desktop under the frame without making the frame a stacking context, which would trap the
HUD's and the glass host's layers under it. Check that no ancestor of the frame at rest is a stacking context
(`#kb-camera` and `#kb-plane` are plain at rest; a world that is leaving is fixed).

**Tests first.**
- `engine/ui/frame/Desktop.test.tsx`: mounted windowed and not maximized; hidden from the accessibility tree; its
  smoke is the `desktop` surface on the page layer.
- `node tools/check-glass-contrast.mjs` passes with the new surface, and its self-test still drives it red.
- `e2e/board-window.spec.ts`: at 1920 the desktop's smoke layers are drawn and at 1280 there is no `.kb-desktop`; with
  Smoke Off no smoke layer is drawn and the ground shows; with a modal open the desktop's layers are hidden.
- `e2e/modal-layers.spec.ts` and `e2e/modal-flicker.spec.ts` gain a windowed case: a modal over a windowed board.

Acceptance: by eye: the PR's pictures at 2560 and 1920: the desktop's haze lines up with the HUD's and is darker than
a glass page's; the crossing to the pause menu and back; Smoke Off and high contrast.

## Task 6. The Lens on the desktop

Model: sonnet

The design's section 6.

**Files:**
- `engine/ui/glass/Float.tsx`:
  - `placeFloat`'s dock branch asks `windowPlace(viewport.width, dockWidth(viewport.width))` and sets the wrap's
    `left` to `dockLeft` (and no `right`). `Placement.room.right` is the place's `room`. Maximized this is today's
    place and room to the pixel: a test holds it.
  - `publishRoom`: while the place is windowed, also set `--kb-window-left` and `--kb-window-width` on the root's
    style from the place, in px; `withdrawRoom` removes both, and so does a placement that is a sheet or is maximized.
  - `DOCK_INSET` stays the dock's distance from the toolbar and the HUD; its distance from the window is
    `DOCK_GAP`, and a test holds the two equal.
  - The scroll that brings the post back after the room changes (`window.scrollBy`, near line 242) stays.
- `engine/ui/frame/frame.css`: nothing new; Task 3's rules read the two properties.
- `instances/divided-world/ui/stick-around/hold.css` reads `--kb-float-right` for its overlay's padding: read it and
  hold that its view still ends where the Lens begins.

**Tests first.**
- `engine/ui/glass/Float.test.tsx` (or beside it): at 1200 the dock's place and room are today's; at 2560 the root has
  no shifted window and the dock is 16px right of the window; at 1920 `--kb-window-left` is `148px`; closing removes
  both properties.
- `e2e/board-window.spec.ts`, at 2560, 1920 and 1600 with the Lens docked on a post: the frame, the two bars, the
  scrollbar and the new-posts bar are where `windowPlace` says; the Lens is 16px from the window and inside the
  screen; the post is whole beside it; closing the Lens puts the window back.
- `e2e/lens-frame.spec.ts`: change what this makes untrue at wide sizes, keep the rest.

Acceptance: by eye: the PR's pictures with the Lens docked at 2560, 1920 and 1600.

## Task 7. Before the app

Model: sonnet

The design's section 8.

**Files:**
- `engine/ui/frame/splash/stored.ts`: `--kb-glass-ground` joins `SPLASH_TOKENS`. A record without it fails
  `parseStored`, as one without the title bar's colors does.
- `engine/ui/frame/splash/remember.ts` reads it with the rest; `boot.ts` sets it as `--kb-splash-glass-ground`.
- `tools/splash.mjs`: the fallback. `--kb-glass-ground` is not in a theme's stylesheet (it is written from the
  instance's `glass.json`): find where the app's stylesheet gets it and give the plugin the same value through an
  option, as the throbber comes in. The plugin still names no instance.
- `engine/ui/frame/splash/splash.css`, under `html.kb-splash-board` and `@media (min-width: 1281px)`: the splash's
  title bar and toolbar at the window's width and place; a panel of the page ground 1280px wide with the frame's two
  edges and an empty scrollbar track (the checker, two gray arrows) down its right side from under the toolbar; the
  glass's ground outside it. Maximized it is unchanged. The sizes are mirrored by hand, as the file's comment says.

**Tests first.**
- `engine/ui/frame/splash/` unit tests: a record with the ground parses and one without is refused; boot sets the
  property.
- `web/splash-plugin.test.ts`: the fallback's ground is in the emitted stylesheet.
- The splash's end-to-end spec: at 1920, each of the title bar, the toolbar and the frame's two edges is in the same
  place before and after the hand-off.

Acceptance: by eye: the PR's splash beside the page it hands to at 1920: nothing moves, and the haze comes in over the
ground.

## Task 8. End to end, and the pictures

Model: sonnet

**Files:** `e2e/board-window.spec.ts` (the cases above, gathered), `e2e/board-stories.ts`' picture sheets as they
stand, and the specs the earlier tasks changed.

- At 1920 by 1080 on a thread with Its Curtains played: the confetti's canvas spans the screen, wider than the window
  (design, section 5).
- A post with Autocorrect's flap past the column is cut at the window's frame: nothing of it is drawn on the desktop.
- Back and Forward between two threads windowed restore each one's place; a permalink lands its post under the
  toolbar; the toolbar's and the title bar's keyboard order is unchanged.
- `e2e/a11y.spec.ts` passes windowed: add a 1920-wide run of the board's pages to it.
- `npm run shots -- take` before and after at the default size shows no board story changed (they are maximized).
- The pictures and recordings the top of this plan lists.

Acceptance: by eye: the pictures and recordings the PR shows, listed at the top of this plan.

## Review focus

- A fixed part of a board page that this plan did not place: each is with the window or with the screen by the
  design's section 5, and one that is neither (a card effect's dock, a tip's refusal line) is found by looking at
  every `position: fixed` under `engine/ui/` and `instances/` on a 2560px screen.
- The desktop's cost: one more loop canvas the size of the screen under an opaque window, on top of the HUD's, beside
  a thread with effects playing; and the GPU memory under a modal (#1505) with the desktop held.
- `z-index: -1` on the desktop and every wrapper the frame can be inside (the camera's plane while a shot turns the
  board, a world leaving in the crossing): the desktop must never come to paint over the page.
- The hand-off from the splash at a width the splash and the app could round differently (an odd width, a browser
  zoom that makes `100vw` a fraction).
- The drawn scrollbar against the browser's own behavior a player expects: a drag that leaves the bar sideways, a
  touch drag on a wide tablet, a page whose height changes under a held press (posts arriving), and overscroll.
- The window sliding for the Lens while an effect holds measurements of the window's width (Graffiti's dock, the
  event band, Cue bubbles): each must be right after the slide, not only after a resize.
- Code that reads `document.documentElement.clientWidth` or `innerWidth` as the board's width, not the screen's:
  `Cue.tsx`'s clamp, `place.ts`'s popover clamp and the glass's overlays now clamp to the screen, which lets a board
  popover hang onto the desktop.
- The body's background is the glass's ground while windowed: overscroll, the hype camera's plane, the theme picker's
  preview and `engine/ui/contrast.ts`'s reading of the page ground each still read the right color.
- Browser zoom and the player's 200% text size at a windowed width: the bars' heights are in rem and the window's
  width is in px.
