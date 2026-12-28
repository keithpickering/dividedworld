Record, written 2026-12-19.

# The board's window as a toy: plan

Carries out `docs/plans/2026-12-19-window-toy-design.md`. Four PRs from `main`, at 9159e5a1 or later. Its acceptance
pack is `docs/plans/2026-12-19-window-toy-acceptance/`; each PR's build lays its own tasks' tests as its first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-19-window-toy-acceptance --pr <n>`). The bench the owner chose from
is `docs/research/2026-12-18-window-toy/index.html`; it is a picture of the result, not code to copy.

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. After the last task of a PR run `npm run typecheck` and `npm run build` once, and the PR's
own e2e specs with `node tools/test-e2e.mjs <files>`, with the tails in the PR. No database, bucket or connector is
touched.

Flags: window-toy

The mutation check's cap split PR 3 along its tasks, and the owner chose a flag on #2011
(2026-12-19), "so a deployed instance never shows half the toy". The flag covers Minimize and Close in the title bar
(`engine/ui/frame/Frame.tsx` reads it through `engineFlags`). While it is dark, Minimize is disabled and Close is the
pause menu's, as PR 1 left them, so the window never leaves `open` and none of the toy shows on a deployed instance.
PR 1 changes the bar's look and leaves Minimize disabled and Close the pause menu's, so it is whole. PR 2 adds a pure
module nothing calls. The toy now lands in three PRs: PR 3 (Task 3) has the states, the desktop, the icon and the item
behind the flag, PR 4 (Task 5) adds motion to it, dark as well, and PR 5 (Task 4) adds the other ways back and lifts the
flag.

**Release order.** No migration and no setting changes shape. One release per PR, in order: 3 and 4 are dark, and 5
lifts `window-toy`, so the toy first reaches a deployed instance whole.

**The layers.** All engine, under `engine/ui/frame/`, with one line in `engine/ui/cards/Lens.tsx`. Divided World: its
effect layers that follow a post read the root's `data-kb-window` (Task 4). No interface is added.

**The masks.** Nothing is sent. The window's state is in the browser's memory and nowhere else.

**Ways out.** Minimized and closed are states a player puts themself in. Their ways out are the taskbar item, the
desktop icon, any move to a board page, arming a card, a reload and a return from the glass. The item, the icon, a move
and a reload are in PR 3 with the states; arming a card and the return from the glass are in PR 5. PR 3 is dark, so no
player can reach a state before all of its ways out are built.

**The world.** The bar, the icon and the item are the board's chrome (`/* world: board */`), in the toolbar's Windows
Classic tokens (`--kb-meter-*`, `--kb-tb-white`, `--kb-tb-black`); the desktop is the glass's.

## Task 1. The bar's look

Model: sonnet
PR: 1, after none

**Files:**

- `engine/ui/frame/TitleBar.tsx`:
  - `GLYPH.restore` becomes `M5 1h8v7h-2V7h1V3H6v2H5zM2 5h8v7H2zm1 2v4h6V7z` (even-odd as now): the back window an
    outline with a two-unit strip, showing above and right of the front one.
  - Maximize is always drawn. `canMaximize` false now means disabled: `aria-disabled="true"`, no action on a press or
    on a double click of the bar, skipped by the arrow keys as Minimize is (`usable`). The header comment says so.
  - Close and Minimize are unchanged in this task.
- `engine/ui/frame/titlebar.css`:
  - `.kb-titlebar-close { margin-left: 2px; }` and its comment go; the three touch.
  - The bar's inner sizes become custom properties set on `.kb-titlebar` (button width and height, glyph, icon, the
    words' size), at today's values: 1rem by 0.875rem, 0.75rem, 0.875rem, `--kb-size-chrome`.
  - `@media (max-width: 560px)`: the button 1.5rem by 1.375rem, the glyph 1.25rem, the icon 1.375rem, the words
    0.8125rem. The bar's height there comes from `--kb-titlebar-height` (frame.css).
  - `@media (pointer: coarse)`: each `.kb-titlebar-btn` is `position: relative` with an `::after` of
    `inset: -7px 0`, so a finger's target reaches 7px past the drawing above and below.
- `engine/ui/frame/frame.css`: in the phone block beside `.kb-titlebar { position: static; }`,
  `:root:has(.kb-tb) { --kb-titlebar-height: 1.625rem; }`. `--kb-toolbar-height` there stays 1.875rem (the toolbar
  alone). The header comment's sizes are corrected.
- `engine/ui/frame/splash/markup.ts`, `splash.css`, `boot.ts`: the splash's bar follows. `.kb-splash-titlebar-close`'s
  margin goes; Maximize is always drawn, gray without `html.kb-splash-fs` (the class `kb-splash-titlebar-off`'s color)
  in place of `display: none`; under `@media (max-width: 560px)` the bar is 1.625 rows, its buttons, glyphs, icon and
  words the phone's sizes, and `.kb-splash-tb` stands at 1.625 rows. The comment that says the bar is the same at
  every width is rewritten.
- `engine/ui/account/appearanceRows.tsx`: the Settings preview is unchanged in code (`<TitleBar title active />`), and
  now shows a disabled Maximize.
- Existing tests the builder brings along, each to the new truth: `engine/ui/frame/TitleBar.test.tsx` (":95 no
  Maximize without canMaximize" becomes disabled; the roving cases), `engine/ui/frame/Frame.test.tsx` (the heights at
  :293 and :307, Maximize where full screen is unsupported at :1755), `engine/ui/account/Settings.test.tsx` (:279,
  the preview has a disabled Maximize and no Close), `engine/ui/frame/splash/markup.test.ts` (:88, :102),
  `e2e/titlebar.spec.ts` (:40, the 2px gap), `e2e/first-load.spec.ts` (:150 to :185, the phone's 18px becomes 26),
  `e2e/board-snapshot.ts` and `e2e/board-match.test.ts` (the comment's 18px), `e2e/board-window.spec.ts` (:500, the
  tab order, only if it changes).
- The builder's own tests first: `TitleBar.test.tsx` for the disabled Maximize (drawn, `aria-disabled`, no call, no
  double-click action, skipped by Left and Right) and for the Restore glyph's path differing from Maximize's.

Boundary: engine/ui/frame/TitleBar.tsx, engine/ui/frame/titlebar.css, engine/ui/frame/frame.css

Spec:

Read in a browser on the demo world (`node tools/test-e2e.mjs`), which starts signed in as a player with a hand. The
page is `/b/general`. The bar is `.kb-titlebar`; its buttons are the `button`s of its `role="group"` named `Window`,
named `Minimize`, `Maximize` (or `Restore`) and `Close`; the toolbar under it is `.kb-tb`. Boxes are
`getBoundingClientRect()`. A gap is the next button's `left` less this button's `right`.

| Case | Expected |
| --- | --- |
| 1280 by 800 | the group holds exactly Minimize, Maximize, Close in that order; both gaps are 0; the bar is 18px tall; each button is 16 by 14 |
| 390 by 780, `isMobile` and `hasTouch` | the bar is 26px tall and at y 0; `.kb-tb`'s top is 26; each button is 24 by 22; both gaps are 0 |
| the same phone | for Close, `document.elementFromPoint(center x, bottom + 5)` is the Close button or inside it; the same for Maximize when it is not `aria-disabled` |
| 1280 by 800, with `document.fullscreenEnabled` made `false` before the page loads (an init script defining the getter on `Document.prototype`) | Maximize is in the group, between Minimize and Close, with `aria-disabled="true"`; pressing it leaves `document.fullscreenElement` null; with focus on Close, ArrowLeft moves focus to no button named Maximize |

Sizes are compared within 0.5px.

Acceptance: `e2e/titlebar-look.acceptance.spec.ts`, and by eye: the owner looks at the bar at 1280px and on a phone
(three touching buttons, the phone's bar taller), and at Restore's glyph in full screen (two windows, one behind the
other), in the PR's screenshots at a device scale factor of 2.

## Task 2. The window's state

Model: inline
PR: 2, after none

**Files:**

- `engine/ui/frame/window-state.ts`, new and pure (no React, no DOM): the state, the events and `nextWindow`, as the
  Spec says, with a header comment naming the design and saying that nothing is stored.
- The builder's own test first: `engine/ui/frame/window-state.test.ts`, the table below and that an unknown event
  throws.

Boundary: engine/ui/frame/window-state.ts

Spec:

```ts
export type WindowState = 'open' | 'minimized' | 'closed';
export type WindowEvent =
  | { readonly type: 'minimize' }            // the Minimize button
  | { readonly type: 'open' }                // the taskbar item, the desktop icon
  | { readonly type: 'armed' }               // a card was armed from the hand
  | { readonly type: 'moved'; readonly closes: boolean };  // a move to a board page landed; `closes` is true for the move Close made
export function nextWindow(state: WindowState, event: WindowEvent): WindowState;
/** True while the window is not shown. */
export function isAway(state: WindowState): boolean;
```

Close is not an event of its own: Close asks the router for the Index, and the window closes when that move lands
(`moved` with `closes: true`), so a move the guard holds back closes nothing.

| State | Event | Next |
| --- | --- | --- |
| `open` | `minimize` | `minimized` |
| `open` | `open` | `open` |
| `open` | `armed` | `open` |
| `open` | `moved`, `closes: false` | `open` |
| `open` | `moved`, `closes: true` | `closed` |
| `minimized` | `minimize` | `minimized` |
| `minimized` | `open` | `open` |
| `minimized` | `armed` | `open` |
| `minimized` | `moved`, `closes: false` | `open` |
| `minimized` | `moved`, `closes: true` | `closed` |
| `closed` | `minimize` | `closed` |
| `closed` | `open` | `open` |
| `closed` | `armed` | `open` |
| `closed` | `moved`, `closes: false` | `open` |
| `closed` | `moved`, `closes: true` | `closed` |

`isAway` is false for `open` and true for the other two. An event whose `type` is none of the four throws an `Error`
naming it.

Acceptance: `engine/ui/frame/window-state.acceptance.test.ts`

## Task 3. Minimize, Close, the desktop, the icon and the item

Model: sonnet
PR: 3, after 1, 2

**Files:**

- `engine/ui/frame/window.tsx`, new: the frame's one window. `useWindowStore()` makes the store once (`useMemo`) over
  `nextWindow`; `WindowCtx` provides `{ state, send }`; `useWindow()` reads it, and outside a frame answers `open` and
  a `send` that does nothing, so a story or a test with no frame is unchanged. While the state is not `open` it sets
  `data-kb-window="minimized"` or `"closed"` on `document.documentElement`, and removes it on `open` and on unmount.
- `engine/ui/frame/Frame.tsx`:
  - makes the store and provides it around everything it returns (outside `PlayProvider`, which Task 4 reads it from).
  - `<TitleBar … onMinimize={…} onClose={…} />`: Minimize sends `minimize`. Close is drawn signed out too, and no
    longer `openMenu`: on the Index (`path === '/'`, no query) it sends `moved` with `closes: true` at once; elsewhere
    it calls `navigate('/', { state: { closes: true } })`, through the guard as every `navigate` is.
  - the path effect (the one that scrolls to the top on a move) sends `moved` on every path change after the first
    page, with `closes` true exactly when the landed location's `state` is `{ closes: true }` and it was not `popped`.
  - the scroll: on leaving `open` it keeps `scrollY`; on returning to `open` from `minimized` with no move between, it
    puts it back in a layout effect, before paint. A return by a move is the move's to scroll.
  - focus: on `minimized` it goes to the taskbar item, on `closed` to the icon, and on the return to `open` by the
    item or the icon to the caption button last pressed (Minimize or Close), each with `preventScroll`.
  - a status line, `<div className="kb-window-status kb-visually-hidden" role="status">`, says `Window minimized.` or
    `Window closed.` while away and is empty while open.
  - the comment at the title bar's line is rewritten: Close is the window's, not the Menu's.
- `engine/ui/frame/Desktop.tsx`: drawn while windowed or while the window is away. While away it also draws, outside
  the `aria-hidden` paint, the two buttons, and it takes presses there:
  - `<button className="kb-desktop-icon" type="button">`: the document's icon (the `link[rel~="icon"]` href, as
    `TitleBar`'s `useFavicon`, which moves to a small shared module) and `ui.copy.siteName`. A click whose
    `pointerType` was `mouse` and whose `detail` is not 0 sets `data-kb-selected`; `dblclick`, a click from a touch or
    a pen, and a click with `detail` 0 (the keyboard) send `open`. A press anywhere else clears `data-kb-selected`.
    It is given `data-kb-selected` when Close puts focus on it.
  - `<button className="kb-taskbar-item" type="button">`, only while `minimized`: the icon and the shown title
    (`useShownTitle`); a press sends `open`.
- `engine/ui/frame/frame.css`:
  - `:root[data-kb-window] .kb-frame > :not(.kb-hud, .kb-hand-drawer, .kb-toasts, .kb-window-status, …)` is
    `display: none`: the builder lists the frame's children that stay (the HUD and what it draws, the status line) by
    reading `Frame.tsx` and `Hud.tsx` as they stand, and everything else of the window is not laid out. The frame's own
    side borders and its `border-image` are off while away.
  - `.kb-desktop` takes presses on its two buttons only.
  - `.kb-desktop-icon` and `.kb-taskbar-item`, under `/* world: board */`, as the bench draws them: the icon 32px (48px
    for a coarse pointer) over white words with a hard black shadow, at `left: calc(var(--kb-window-left) + 16px)`,
    `top: 14px`; selected or focused, the words on `--kb-titlebar-default-from` with a dotted ring. The item a raised
    button on the meter's face, 22px tall (32px coarse), at `left: 8px`, its foot 6px above the HUD's band
    (`--kb-hud-measured`, less the tab that stands above the band, as `scrollbar.css` finds the band's top). Both take
    the system's button colors under forced colors.
- `engine/ui/base.css`: `:root[data-kb-window]:has(.kb-frame) body { background: var(--kb-glass-ground); }`, beside the
  windowed rule, so a phone and a narrow window stand on the glass's ground while the window is away.
- `engine/ui/frame/open-menu.ts`: its header no longer names the title bar's Close.
- Existing tests brought along: `Frame.test.tsx` (:1712 Close opens `/characters`, :1721 no Close signed out, :1728
  Minimize disabled), `TitleBar.test.tsx` where it pins those, `e2e/titlebar.spec.ts` (:71), `e2e/board-window.spec.ts`
  (:500, the tab order now starts at Minimize), `Desktop.test.tsx`.
- The builder's own tests first, in `Frame.test.tsx` and `Desktop.test.tsx`: Close signed out is drawn and closes;
  Close while the guard holds a move closes nothing until `proceed`, and nothing if it is never called; Close on the
  Index closes at once; a `popped` return to an entry whose state is `{ closes: true }` opens and does not close; the
  root's attribute is removed when the frame unmounts; the icon's three ways of opening and its selection.

Boundary: engine/ui/frame/Frame.tsx, engine/ui/frame/Desktop.tsx, engine/ui/frame/TitleBar.tsx, engine/ui/frame/frame.css, engine/ui/frame/window-state.ts

Spec:

Read in a browser on the demo world, signed in, at 1280 by 800 unless a case says otherwise. "The thread" is reached
from `/b/general` by the link named `The long one` (it is long enough to scroll); its address is whatever that link
leads to. The site's name is `Divided World`.

What is public:

- `document.documentElement`'s `data-kb-window`: absent while the window is open, `minimized` or `closed` while away.
- `button.kb-taskbar-item`: there only while minimized; its accessible name is `document.title`.
- `button.kb-desktop-icon`: there only while away; its accessible name is `Divided World`; `data-kb-selected` while
  selected.
- `.kb-window-status`: always in the page; its text is `Window minimized.`, `Window closed.`, or empty while open.
- Away: `main.kb-page`, `.kb-titlebar` and `.kb-tb` are not visible (Playwright's `toBeHidden`); `.kb-hud` is visible;
  `.kb-desktop` is attached, at every width.

| Case | Steps | Expected |
| --- | --- | --- |
| Minimize | on the thread, scroll to `scrollY` 600, press Minimize | `data-kb-window` is `minimized`; the page, the bar and the toolbar are hidden; `.kb-hud` is visible; `.kb-desktop` is attached; the item is visible, named as `document.title`, and focused; the status says `Window minimized.`; the address is unchanged |
| The item restores | then press the item | `data-kb-window` is absent; `main.kb-page` is visible; `scrollY` is 600 within 2; the address is unchanged; focus is on Minimize; there is no item and no icon; the status is empty |
| The icon, by mouse | minimized, click the icon once | still `minimized`; the icon has `data-kb-selected` |
| | then double-click it | open, at the same address |
| The icon, by keyboard | minimized, focus the icon and press Enter | open |
| Close | on the thread, press Close | the address's path is `/`; `data-kb-window` is `closed`; there is no item; the icon is visible and focused; the status says `Window closed.`; `main.kb-page` is hidden |
| | then double-click the icon | open; the path is `/`; `main.kb-page` is visible |
| A phone | 390 by 780, `isMobile` and `hasTouch`: on the thread, tap Minimize | `.kb-desktop` is attached; the item and the icon are visible |
| | then tap the icon once | open |
| Not kept | minimized, reload the page | `data-kb-window` is absent and `main.kb-page` is visible |
| Under the window | 1600 by 900, minimized | the icon's `left` is at least 160 and at most 200 (the window's left edge is 160) |

Acceptance: `e2e/window-toy.acceptance.spec.ts`

## Task 5. The caption travels

Model: sonnet
PR: 4

**Files:**

- `engine/ui/frame/Zoom.tsx` and `engine/ui/frame/zoom.css`, new: one fixed box in the title bar's default gradient
  (the player's two colors where they have set them: `--kb-titlebar-from` and `--kb-titlebar-to`), `aria-hidden`,
  taking no press, at the title bar's stacking. `zoom(from: DOMRect, to: DOMRect): Promise<void>` runs it with the Web
  Animations API over `left`, `top`, `width` and `height`, 230ms, `steps(8, end)`, and resolves at once where motion is
  reduced (`motionReduced()`, `engine/ui/appearance.ts`) or there is no `animate`.
- `engine/ui/frame/Frame.tsx` and `Desktop.tsx`: Minimize reads the bar's box, takes the window away, and zooms to the
  item, which is drawn at no opacity until the zoom ends; the item and the icon zoom from their own box (the icon's
  picture) to the bar's place, and the window is back when it ends. The bar's place while away is where it would be
  laid out: the builder keeps the last box read while open, corrected for a resize by reading
  `--kb-window-left` and `--kb-window-width`. Close does not zoom. Focus moves when the zoom ends.
- A press on the item or the icon during a zoom is ignored.
- The builder's own tests first: `engine/ui/frame/Zoom.test.tsx` (resolves at once when reduced; runs one animation
  with the eight steps otherwise, with `Element.prototype.animate` stubbed), and in `Frame.test.tsx` that the state
  changes only after `zoom` resolves on a restore and at once on Minimize.
- Task 3's acceptance spec still passes: its expectations wait for the state, as Playwright's assertions do.

Acceptance: by eye: the owner presses Minimize, the item and the icon at 1280px, at 1600px and on a phone, and sees
the caption step from the bar to the item and back, and from the icon to the bar; sees Close vanish at once; and with
Motion set to reduced in Settings sees nothing travel. The PR carries a short screen recording or a strip of frames of
each.

## Task 4. The other ways back, and a quiet page

Model: sonnet
PR: 5, after 3, 4
Lifts: window-toy

**Files:**

- `engine/ui/frame/Frame.tsx`, `engine/flags.ts` and its tests: this task lifts `window-toy`. It deletes the registry
  entry and every `engineFlags.lit('window-toy', …)` read (Frame.tsx's title bar keeps only the lit branch), and its
  acceptance sees the toy reachable as deployed.
- `engine/ui/cards/play.tsx` (`arm`): arming a card (not putting one back) sends `armed` through `useWindow()`, so the
  posts to play it on are there.
- `engine/ui/cards/Lens.tsx` (`LensProvider`): when `useWindow().state` leaves `open`, `store.close()`.
- The engine's layers on the body that follow a post while they run are not drawn while the window is away:
  `engine/ui/shine/flakes.ts`'s cling layer and `engine/ui/shine/landing.ts`'s tiles, by a rule on
  `:root[data-kb-window]` in `engine/ui/base.css`. The builder reads each layer the survey lists (the design's section
  3; `Float`, the glass's `Tooltip`, `SelectionQuote`, the tips' `Spotlight`) and, for each that reads a post's box
  after it starts, either sees that it is already gone when its anchor is not laid out, or hides it by the same
  attribute, and says which in the PR.
- `instances/divided-world/cards/whoops/whoops.css`: the cursor's layer is `display: none` under
  `:root[data-kb-window]`. Confetti and drips read their post once and fly free; they are left alone.
- The builder's own tests first:
  - `engine/ui/cards/play.test.tsx` or `Frame.test.tsx`: arming while minimized and while closed opens the window;
    putting a card back does not.
  - `engine/ui/cards/Lens.test.tsx`: an open Lens closes when the window is minimized.
  - `e2e/window-toy.spec.ts`, new: on a thread with unread posts, Minimize, wait past the read debounce, restore:
    no `markRead` went out while away (the demo world's fake records its calls; the builder reads
    `engine/ui/data/fake.ts` for how). And a toast's link pressed while minimized lands on its page with the window
    open.

Boundary: engine/ui/frame/Frame.tsx, engine/ui/frame/Desktop.tsx, engine/ui/frame/frame.css, engine/ui/frame/window-state.ts

Spec:

As Task 3's, on the demo world at 1280 by 800, with the same public names. The board is `/b/general`; the thread is
reached from it by the link `The long one`. Each case first sees the window away (`data-kb-window` is `minimized` or
`closed`) before the step that brings it back.

| Case | Steps | Expected |
| --- | --- | --- |
| Back from minimized | open the board, then the thread by its link, press Minimize, then the browser's Back (`page.goBack()`) | the address is the board's; `data-kb-window` is absent; `main.kb-page` is visible |
| Back from closed | open the board, then the thread, press Close, then the browser's Back | the address is the thread's; `data-kb-window` is absent; `main.kb-page` is visible |
| Forward again | then the browser's Forward | the path is `/`; `data-kb-window` is absent (a return to the entry Close made does not close) |
| The HUD works | on the thread, press Minimize, then press Escape with focus on the item | the address's path starts with `/characters` (the HUD's Esc opened the glass) |
| And back from the glass | then the browser's Back | the address is the thread's; `data-kb-window` is absent |

Acceptance: `e2e/window-toy-back.acceptance.spec.ts`

## Review focus

- **A hidden page that still acts.** The page is `display: none`, not unmounted. Check that nothing of it marks a post
  read, starts an effect or plays a sound while away (the survey found every watcher reads geometry, so none should
  fire), and that a component measuring itself at zero size while away (a `ResizeObserver`, a virtual list, the
  Lens's `Float`, the toolbar's slide-away on a phone) is right again once laid out.
- **Scroll.** With the page not laid out the document has no height, so the browser sets `scrollY` to 0. The restore
  must run before paint and after the page is laid out again, and must not fight the router's own restore on a
  `popped` move or the frame's scroll to the top on a move.
- **The move Close makes.** `{ closes: true }` stays in that history entry. A reload on it, a `popped` return to it
  and a second frame mount must each show the window open. A guard that takes the move over and never proceeds must
  leave the window open and the address unchanged.
- **Under a modal.** Every modal makes the body's children inert, the desktop's buttons included. Check a modal the
  HUD opens while the window is away (the class tag's Turn dialog, the Reveal) and that the desktop's buttons work
  again when it shuts.
- **The frame's selectors.** `:root:has(.kb-tb)` rules still match while the toolbar is `display: none`; check that
  `scroll-padding-top`, the HUD's inset and the hand's place are right with no window above them, on a phone
  especially.
- **Presence** goes on while minimized by design; check that Close's move to the Index ends the thread's presence as
  any move away does.
- **The splash** never draws a desktop: a reload always opens the window. Check the hand-off from the splash on a
  phone at the bar's new height (`e2e/first-load.spec.ts`).
