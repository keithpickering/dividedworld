Record, written 2026-12-06.

# The board wears a browser: plan

Carries out `docs/plans/2026-12-06-browser-toolbar-design.md`. One PR from `main`. The mock in
`docs/research/2026-12-06-browser-toolbar/` (`toolbar.js`) is the look to match. It is a record and not code to copy:
it reads the app's DOM, and the build reads the app's state.

Every task goes test first: write the failing test, record its red run, then the code. During a task run only the
tests for the changed code (`npx vitest run <file>`, or `npx playwright test <spec> --trace off`). Run
`npm run typecheck` and `npm run build` once after the last task, with the tail in the PR. No deployed database,
bucket or connector is touched, and no migration is added. The Content-Security-Policy in `web/headers.ts` is not
changed; a task that finds it must change stops and asks.

**The layers.** Every task but 2's instance half and 9's list of glass paths is engine code under `engine/ui/` or a
tool, and names no instance; their tests use made-up hosts and a made-up strip. Divided World's coin is added in
Task 2, under `instances/divided-world/ui/throbber/`.

## Task 1. Stop, as the router's

Model: inline

**Files:** `engine/ui/router.tsx`, `engine/ui/router.test.tsx`.

Add `stop: () => void` to `Router` and its context value: it calls `cancelPending()` when a load is out and is not
`silent`, and does nothing otherwise (Escape's handler already holds that condition; both share it). Export a hook
`useStop()` beside `usePrefetch`.

**Test first:** a pending click's load, `stop()` → `outcome` is `cancelled`, the address shown is unchanged, the
loader's signal is aborted; `stop()` with nothing out, and during a silent retry, changes nothing.

## Task 2. The throbber, an instance's strip

Model: sonnet

**Files:** `engine/ui/types.ts`, `engine/ui/frame/Throbber.tsx` (new), `engine/ui/frame/Throbber.test.tsx` (new),
`engine/ui/frame/throbber.css` (new), `instances/divided-world/ui/throbber/flip.webp`,
`instances/divided-world/ui/throbber/crop.py`, `instances/divided-world/ui/throbber/art.json` (new, all three),
`instances/divided-world/ui/index.ts`.

- **The field.** `InstanceUi` gains `throbber?: { readonly strip: string; readonly frames: number }` beside
  `cardBack`, with a header comment: a URL the bundler resolved for one image of `frames` square frames side by side,
  frame 0 the one shown at rest.
- **The component.** `Throbber({ busy })` reads it through the instance context. With a strip, it draws a
  `span.kb-throbber-strip` with the strip as its background, sized `frames × 100%` by `100%`. While `busy` it steps
  through the frames in one second with `steps(frames)`, the frame count set as a custom property
  (`--kb-throbber-frames`) through the CSSOM, never a `style` string the policy would refuse. Reduced motion (the
  device's and `data-kb-motion`, as `.kb-meter-fill` does in `engine/ui/frame/frame.css`) holds frame 0 with
  `filter: brightness(1.35)` while busy. With no strip it draws the engine's SVG globe and ring (the mock's first
  version, `kb-tb-ring` in `toolbar.js` at its first commit), its ring turned in eight steps while busy. The corner box
  is black, 40 by 26, with the sunken bevel, and the picture is centered by position, since a grid centers an
  overflowing child only downward (the mock's last fix). It is `aria-hidden`.
- **Divided World.** Copy the mock's `crop.py` and `flip.webp` into `instances/divided-world/ui/throbber/`, with the
  script's source path changed to `../card-back/art.webp` and its header saying it renders this folder's strip.
  `art.json` matches `card-back/art.json`'s credit and license, since the strip is drawn from that render. Wire
  `throbber: { strip: flipUrl, frames: 10 }` in `instances/divided-world/ui/index.ts`. Keep the credits test
  (`instances/divided-world/ui/credits.test.tsx`) green, adding the folder where it lists art.

**Test first:** a strip with 10 frames gets `--kb-throbber-frames: 10` and the busy class only while `busy`; no strip
draws the SVG; the box is `aria-hidden`.

## Task 3. The meter as a hook

Model: sonnet

**Files:** `engine/ui/frame/Loading.tsx` → `engine/ui/frame/meter.ts` (new), `engine/ui/frame/Loading.test.tsx` →
`engine/ui/frame/meter.test.tsx`.

Move `Loading`'s state and effects (the trickle, `land`, `drop`, the splash landing in its layout effect) into
`useMeter(): { value: number; loaded: boolean; busy: boolean; phase: 'opening' | 'waiting' | 'rest'; to: string | null }`,
unchanged in behavior:
- `phase` is `opening` while a click's load is out and not silent;
- it is `waiting` while only `tracking` reads are out (or a silent retry);
- it is `rest` otherwise.

`to` is the pending address. `Loading` is deleted once Task 4's toolbar draws the meter; until then it renders from the
hook. Its tests move with it unchanged and stay green: the move's guard is that they still pass. Add one red test for
`phase`.

## Task 4. The toolbar

Model: sonnet

**Files:** `engine/ui/frame/Toolbar.tsx` (new), `engine/ui/frame/toolbar.css` (new),
`engine/ui/frame/Toolbar.test.tsx` (new), `engine/ui/frame/Toolbar.stories.tsx` (new),
`engine/ui/frame/Loading.tsx` and `Loading.stories.tsx` (deleted).

`Toolbar()` draws the design's section 2 in this order:
- a `div.kb-tb` fixed to the top, with `--kb-toolbar-height: 30px` set on the root by `frame.css` (Task 5);
- the grip;
- a `role="toolbar"` group labelled `Browser` holding Back, Forward, Stop, Refresh, Home and Search, each a `<button>`
  with its label as its accessible name and, at desk widths, as visible words on Back and Search;
- a separator;
- the Address form (Task 6);
- Go;
- the status pane (`span.kb-tb-status`) holding its words (`aria-hidden`, since the polite status below says the same)
  and the meter;
- the zone pane;
- `<Throbber busy={meter.busy} />`.

The meter's markup and `role="progressbar"` and the `Page loaded` status are `Loading`'s, unchanged, and its class
names stay `kb-meter` and `kb-meter-fill` so the e2e and theme tests that find them keep finding them.

- **Buttons.**
  - Back and Forward call `history.back()` and `history.forward()`, disabled from `navigation.canGoBack` and
    `canGoForward` where `globalThis.navigation` exists, read again on the router's location change, and always
    enabled where it does not.
  - Stop calls `useStop()` and is disabled unless `phase === 'opening'`.
  - Refresh calls the router's `retry`.
  - Home and Search navigate to `/` and `/search` through `navigate`.
  - Full Screen is Task 7's.
- **Roving tab.** One tab stop in the group; Left, Right, Home and End move between enabled buttons (the ARIA toolbar
  pattern); a disabled button is skipped.
- **Icons.** The mock's SVGs (Back, Forward, Stop, Refresh, Home, Search, page, Go, zone), inline in the component,
  `aria-hidden`, gray (`filter: grayscale(1)`) until the button is hovered or focused.
- **The zone's globe** (the owner, 2026-12-06: not a priority, but in this plan). The mock's zone icon is a blue disc
  with two green squiggles. Redraw it as Earth that reads as Earth at 14px: the Americas' outline on the left of the
  disc and the western edge of Europe and Africa at its right, in a period icon's flat green on ocean blue, with a dark
  outline and a one-pixel highlight at the upper left, as the period's 16-color icons were shaded. Draw it on a 16-unit
  grid so its edges fall on whole pixels at 1x. Check it at 1x, 2x and 3x in the story. It is original line work, not
  a copy of any browser's or system's globe.
- **Status words.**
  - `opening`: `Opening page ${protocol}//${host}${shortenPath(to)}…`;
  - `waiting`: `Waiting for ${protocol}//${host}${shortenPath(path)}…`;
  - `rest`: `Done`, with the done icon.
  - The trailing ellipsis is added once, as `Loading` does. Task 8 adds the link address.
- **Zone.** `Internet`, or `Working Offline` while `navigator.onLine` is false, kept by the `online` and `offline`
  events.
- **CSS.** `toolbar.css` is the mock's `kb-tb-*` rules with its widths (1100, 860, 560), built on the tokens named in
  the design's section 2. Its world comment is `/* world: board */`, as `frame.css` marks its rules.

**Test first:**
- each button's name;
- Stop's enabled state across `opening`, `waiting` and `rest`;
- Back and Forward with a stubbed `navigation` and with none;
- arrow keys moving focus and skipping a disabled button;
- the three status words with a made-up host and a UUID path, shortened;
- the zone words flipping on an `offline` event.

## Task 5. The frame wears it

Model: sonnet

**Files:** `engine/ui/frame/Frame.tsx`, `engine/ui/frame/frame.css`, `engine/ui/cards/lens.css`,
`engine/ui/frame/Frame.test.tsx`, `engine/ui/frame/Frame.stories.tsx`.

- **The frame.** `Frame` renders `<Toolbar />` first. The banner's `.kb-banner-side` keeps only the search box, and
  the header comment at `Frame.tsx` line 103 says where the address went. `frame.css` drops `.kb-address` and
  `.kb-address-text` and keeps the meter's rules for the toolbar to use. The comment on `.kb-meter` says it is the
  toolbar's.
- **The page under it.** `:root:has(.kb-tb)` gets `--kb-toolbar-height: 30px` and `scroll-padding-top` of it plus
  8px, and `.kb-frame` gets `padding-top: var(--kb-toolbar-height)`. The lens bar's `position: sticky; top: 0`
  (`lens.css` line 201) becomes `top: var(--kb-toolbar-height, 0px)`. Grep every `position: sticky` and
  `position: fixed` rule under `engine/ui/` and `instances/` that sits on a board page, and give each with `top: 0`
  the same offset.
- **Layering.** The toolbar's `z-index` is set above every board effect and under the glass over the board. Read the
  stacking values first (`frame.css`: the vignette 20, the HUD 30, the hand's 29 and 31, `--kb-fan-z`; the effects'
  under `instances/divided-world/ui/*/` and `engine/ui/cards/`; `engine/ui/modal.css`). Record the order in a
  comment at the toolbar's `z-index`. If a board effect that fills the window (a takeover) is positioned above the
  HUD today, it goes under the toolbar too, and the comment says so.

**Test first:**
- `Frame.test.tsx`: the toolbar is drawn, the banner has no progressbar, and the toolbar's progressbar runs on a
  pending load;
- a stacking test that renders a board effect's fixed layer and the toolbar and asserts the toolbar's `z-index` is
  higher, and lower than the HUD's.

## Task 6. The Address and recent pages

Model: sonnet

**Files:** `engine/ui/frame/AddressField.tsx` (new), `engine/ui/frame/recent.ts` (new),
`engine/ui/frame/recent.test.ts` (new), `engine/ui/frame/AddressField.test.tsx` (new), `engine/ui/router.tsx`.

- **`recent.ts`.** Pure, with the storage passed in:
  - `RECENT_KEY = 'kb-recent'`;
  - `readRecent(storage): string[]`, which returns `[]` for anything not an array of strings that each start with `/`,
    at most ten;
  - `pushRecent(storage, path)`, which moves `path` to the front, drops duplicates and keeps ten;
  - `clearRecent(storage)`.
  - Every storage call is in try/catch, since storage can throw.
- **The field.** A `form` holding the page icon, an `input` labelled `Address` showing `location.href` and selecting
  it on focus, the ▾ as a `button` labelled `Recent pages` with `aria-expanded`, and a listbox of
  `readRecent()`'s paths shown as full addresses.
- **On submit:**
  - an address on this host, or a bare path, navigates to its path and query;
  - an address on another host is not followed: the field is reset to the page's address and a message is put in the
    status pane for 4 seconds: `Only ${location.host} can be opened here`.
  - While the field has focus, a navigation does not overwrite what is being typed. On blur it shows the page's
    address again.
- **The list.** Esc, a choice or a press outside closes it. Up and Down move through it, and Enter opens the choice.
- **Pushing.** The toolbar pushes each landed board page's path (on `outcome.kind === 'landed'` with the location's
  path and query).
- **Sign-out.** `useRouterAccount` (`engine/ui/router.tsx`) clears `kb-recent` and the splash's board flag (Task 9)
  when the account goes from an id to null.

**Test first:**
- `recent.test.ts`: order, dedupe, the cap, a poisoned stored value (`["javascript:x"]`, `{}`, `"/a"`) read as `[]`,
  and a throwing storage;
- `AddressField.test.tsx`: a typed path navigates; a typed other-host address does not and puts the message up; the
  list opens, closes on Esc and opens a choice;
- a router test: the account going to null clears the key.

## Task 7. Full Screen

Model: sonnet

**Files:** `engine/ui/frame/fullscreen.ts` (new), `engine/ui/frame/fullscreen.test.ts` (new),
`engine/ui/frame/Toolbar.tsx`.

`useFullScreen(): { supported: boolean; on: boolean; toggle: () => void }`:
- `supported` is `document.fullscreenEnabled`;
- `on` follows `fullscreenchange`;
- `toggle` enters with `document.documentElement.requestFullscreen()`, then calls `navigator.keyboard.lock(['Escape'])`
  where `navigator.keyboard?.lock` exists (a rejection is ignored);
- it leaves with `document.exitFullscreen()` and `navigator.keyboard?.unlock()`.

The toolbar draws a `Full Screen` button, or `Exit Full Screen` while `on`, after Home, only where `supported`.

**Test first** (stubbed document and navigator): not drawn when unsupported; enter calls both APIs in order; lock
absent is fine; a `fullscreenchange` flips the label; leaving unlocks.

**Check the Menu key by hand** in Chromium and record it in the PR: in full screen, a press of Esc opens the Menu and
holding Esc leaves full screen.

## Task 8. A link's address in the status pane

Model: sonnet

**Files:** `engine/ui/frame/Toolbar.tsx`, `engine/ui/frame/Toolbar.test.tsx`.

One delegated `pointerover`/`pointerout` and `focusin`/`focusout` listener on the frame's `.kb-page` finds the nearest
`a[href]`. A link on this host shows `${protocol}//${host}${shortenPath(path)}`. A link off this host shows its full
`href`, cut by the pane's ellipsis. A load in `opening` or `waiting` takes precedence over it. Leaving the link brings
back what was there.

**Test first:** hover and focus each show the address; leaving restores `Done`; a pending load is not replaced by a
hover.

## Task 9. The toolbar before the app

Model: sonnet

**Files:** `web/src/glass-paths.ts` (new), `web/src/App.tsx`, `web/vite.config.ts`, `tools/splash.mjs`,
`engine/ui/frame/splash/markup.ts`, `engine/ui/frame/splash/boot.ts`, `engine/ui/frame/splash/splash.css`,
`engine/ui/frame/splash/stored.ts`, `engine/ui/frame/splash/handoff.ts`, `engine/ui/frame/Toolbar.tsx`, and their
tests (`boot.test.tsx`, `markup.test.ts`, `stored.test.ts`, `web/splash-plugin.test.ts`).

- **One list.** Move `GLASS` and `isGlass` out of `App.tsx` into `glass-paths.ts`, exported, and import them back.
  `vite.config.ts` hands `Object.keys(GLASS)` to `splashPlugin({ fallbackTheme, glassPaths, throbber })`, with
  `throbber` the path of the instance's strip and its frame count. The plugin writes the glass paths into the splash
  script as a JSON array. It emits the strip as an asset, and puts its URL and frame count in `splash.css` as
  `--kb-splash-throbber` and `--kb-splash-throbber-frames`. With no `throbber` the splash corner draws the engine's
  default as an inline SVG in the markup. CLAUDE.md, "Two lists that must agree are one list": the glass paths are
  read from the one map.
- **The flag.** `SPLASH_BOARD_KEY = 'kb-splash-board'` in `stored.ts`. The toolbar writes `'1'` when it mounts with
  a signed-in account; sign-out removes it (Task 6).
- **The markup.** `SPLASH_HTML` gains a second, hidden layout: a `div.kb-splash-tb` with the grip, a disabled
  button row (icons only, `aria-hidden`), the Address well with the address text, the status pane with `Opening page
  …` and the splash meter, the zone and the throbber corner showing frame 0. Every part is drawn by `splash.css`, with
  no `style` attribute.
- **The choice.** In `bootSplash`, when the path (the `pathname`) is not a glass path, is not `/` signed out (the
  flag's absence), and the flag is `'1'`, add `kb-splash-board` to the root, so `splash.css` shows the toolbar layout
  and hides the centered one. Otherwise nothing changes.
- **The colors.** `SPLASH_TOKENS` gains `--kb-bg`, last. A stored record without it fails `parseStored` (the
  existing test for a missing token covers it), and `rememberSplash` writes the new shape.
- **The hand-off.** `takeSplashLanding()` is read by `useMeter` (Task 3) as it is today; the toolbar's meter lands
  full. The splash's toolbar and the real one are the same height and place, so nothing moves: assert it in Task 11.

**Test first:**
- `boot.test.tsx`: a board path with the flag gets `kb-splash-board`; a glass path, no flag, or `/` without the flag
  does not;
- `stored.test.ts`: a record missing `--kb-bg` is null;
- `markup.test.ts`: the toolbar layout has no `style` attribute and no script;
- `splash-plugin.test.ts`: the glass paths and the strip's URL are written into the outputs, and a build with no
  throbber writes the SVG.

## Task 10. On a phone

Model: sonnet

**Files:** `engine/ui/frame/Toolbar.tsx`, `engine/ui/frame/toolbar.css`, `engine/ui/frame/Toolbar.test.tsx`.

Below 560px (`matchMedia('(max-width: 560px)')`), a passive scroll listener sets `data-kb-tb-hidden` on the toolbar
when the page has moved down more than the toolbar's height since the last change of direction, and removes it on any
scroll up. It is never set while `meter.busy`, and setting `busy` removes it. CSS: `transform: translateY(-100%)` with
a 0.18s transition, and no transition under reduced motion. `scroll-padding-top` is unchanged, so a jump still clears
the toolbar's place.

**Test first** (a stubbed `matchMedia` and scroll): hidden after a scroll down, shown after a scroll up, shown when a
load starts, never hidden at desk width.

## Task 11. End to end, and the board match

Model: sonnet

**Files:** `e2e/toolbar.spec.ts` (new), `e2e/load.spec.ts`, `e2e/first-load.spec.ts`, `e2e/board-snapshot.ts`,
`e2e/banner-height.spec.ts`, and any spec that finds the meter in the banner.

- **The board match.** The board-look comps (`docs/research/2026-11-06-board-look/`) predate the toolbar, and they
  are records, not edited. `board-snapshot.ts` measures a board page with the toolbar taken out by one injected rule
  (`:root { --kb-toolbar-height: 0px } .kb-tb { display: none }`), with a header comment that says why. A
  self-test in `e2e/board-match.test.ts` drives it red: a snapshot taken with the toolbar left in fails on the
  banner's position.
- **`load.spec.ts`.** It finds the meter and the address in the toolbar. Its "nothing jumps on a click" check now
  measures the banner and the toolbar both.
- **`toolbar.spec.ts`.**
  - At 1280 by 800 with `?latency=1500`: scroll to a thread's foot, click a link there, and the meter is in the
    viewport and climbing, with the status pane reading `Opening page`.
  - Stop cancels it.
  - Back returns and Forward goes again.
  - Refresh runs the meter.
  - A typed path opens.
  - At 390 wide the toolbar slides away on a scroll down and is back during a load.
  - Full Screen is drawn in Chromium.
  - An axe pass over the toolbar (`e2e/axe.ts`) finds nothing.
- **`first-load.spec.ts`.** After a signed-in visit, a fresh load of a thread shows the splash toolbar, and the real
  toolbar replaces it with its bounding box unchanged to the pixel. A fresh load of `/log` shows the centered splash.

## Review focus

- Every board page now starts 30px lower. Check each screen and story at desk and phone widths for anything pinned to
  the window's top or measured from it (sticky bars, popovers placed from `getBoundingClientRect`, the hand's fan, the
  crossing's pinned exit in `web/src/App.tsx`, which reads `scrollY`).
- The stacking order: a card effect that fills the window must not cover the toolbar, and the toolbar must not cover
  the glass. Read every fixed layer's `z-index`, not just the ones the test samples.
- Keyboard Lock: Esc's paths (the router's Stop, the HUD's Menu and the hand's close) with and without full screen,
  in Chromium and in Firefox.
- The splash's choice of layout reads storage written by an older build (no flag, an old color record). Nothing may
  break, and the worst case is the centered splash with the fallback colors.
- Recent pages and the board flag on a computer two players share: both are cleared at sign-out. Check a session
  that ends by expiry rather than by the button, which also takes the account to null.
- The Address field takes typed input: nothing typed may be navigated to off this host, put into the page as HTML, or
  stored outside `kb-recent`'s paths.
