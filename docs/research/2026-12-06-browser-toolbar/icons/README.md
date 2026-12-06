# Toolbar icons in the IE4/5 manner, and the toolbar kept classic gray: a mock

Record, written 2026-12-06. A mock for the owner to react to, not a build: nothing in `engine/`, `web/` or `instances/` changed.

The owner's words: the toolbar icons look good but relatively modern; an IE4/5 set, monochromatic with a bit of shading, is
period accurate to the black-background throbber; and the dark theme's darker gray does not read instantly as an old browser's
toolbar, so should both themes keep the classic gray?

## What it is

`icons.js` is injected into the running app by `shots.cjs` (or pasted in a console). It does two things, in the screenshot browser only:

- Swaps the `<svg>` of every icon in `ICON` (`engine/ui/frame/Toolbar.tsx`) and the zone globe for a grayscale set drawn on the
  same 16-unit grid: a 1px outline on half-units, a light edge at the top left, a darker edge at the bottom right, a solid dark
  detail where the meaning needs one. At rest the icons are gray (outline #747474); on hover or focus of a button they go to full
  contrast (outline and detail black). The button's raise is the toolbar's own. A MutationObserver re-applies the swap where React
  redraws an icon (the status pane's Done).
- Sets, on `.kb-tb` only, `--kb-meter-face/-lo/-hi/-dark/-fill` to #d4d0c8, #808080, #fff, #404040, #0a246a and `--kb-bg`/`--kb-fg`
  to #fff/#000, so the face, bevels, Address well, panes and meter are classic whatever the theme. The page below keeps its theme
  (shot 04 is a dark board under a gray bar).

The page's CSP refuses an injected stylesheet, so `shots.cjs` opens its contexts with `bypassCSP`. That is the mock's, not the app's.

Retake: `npx vite build web --mode e2e && npx vite preview web --port 4199 --strictPort` (the in-memory backend, so no
database), then `BASE=http://localhost:4199 node docs/research/2026-12-06-browser-toolbar/icons/shots.cjs`. Delete `web/dist` after.

## The icons

- back, forward: a chunky block arrow, left and right (the same drawing, mirrored).
- stop: a circle with a bold X.
- refresh: a page with two curled arrows over it.
- home: a house with a door and chimney.
- full screen: a small window inside four corner brackets.
- search: a magnifier with a glint, a thick dark handle.
- page (the Address): a page with a folded corner and three text lines.
- go: a raised square tile holding a right arrow.
- done: a page with a check.
- zone globe: a gray globe with dark continents. `07-zone-color.png` keeps the current blue one; `08-zone-gray.png` is the gray.

## Shots

- `01-light-current.png`, `02-light-ie5.png`: the board index at 1280 wide, top 140px, current against new.
- `03-dark-current.png`, `04-dark-ie5-classic-gray.png`: the same in the dark theme, the new one with the classic gray.
- `05-hover.png`: Home hovered (Back is disabled on a first page), at 4x, the new set.
- `06-icons-sheet.png`: every icon at 1x and 4x on the face, current, new at rest, new hot; and the globe both ways.
- `07-zone-color.png`, `08-zone-gray.png`: the zone pane with each globe.

The throbber is in every shot's corner.

## What building it would take

- `Toolbar.tsx`'s `ICON` map and `ZoneGlobe` become the new drawings, written with classes or `currentColor`-style variables so
  rest and hot are CSS; `toolbar.css` drops the `grayscale(1)` filter on `.kb-tb-btn svg` and adds the hot colors. The `--kb-tb-*`
  icon tokens (`green`, `red`, `blue`, `gold`, `glass`, `paper-edge`, `fold`, `sea`, and their edges) would be replaced by a
  few gray ones, or by the five `--ie-*` values here; `--kb-tb-white`, `--kb-tb-globe`, `--kb-tb-meridian`, `--kb-tb-ring` and
  `--kb-tb-throbber-bg` stay (the throbber and the selected row use them). Toolbar tests that look for the icons' shapes change.
- The classic gray: `--kb-meter-face/-lo/-hi/-dark/-fill` become the fixed classic values in every theme: the dark block at
  `engine/ui/tokens.css` ~366 and ~401 (the media query and the attribute rule) goes, and so do the dark theme's overrides of
  `--kb-bg`/`--kb-fg` inside the bar (the Address well, the recent list and the panes need white and black there, set on `.kb-tb`
  or as new `--kb-tb-well-*` tokens).
- Those tokens are used beyond the toolbar: `frame.css`'s `.kb-meter` and `.kb-meter-fill` (the meter itself, also drawn by the
  front door through `front-door.css` and in the glass), `throbber.css`'s border, `splash.css`, which reads the saved
  `--kb-splash-meter-*`, and the board look of `e2e/theme-shape.spec.ts`. Three references are not plain consumers:
  `engine/ui/frame/splash/stored.ts` stores the five values by name to draw the splash in the last-seen theme (they would never
  differ, so the stored copy is redundant, or still harmless); `engine/ui/contrast.ts` line 281 checks `--kb-meter-fill` on
  `--kb-meter-face` at 3:1 per theme (navy on #d4d0c8 passes, and the dark pair is no longer needed); and
  `instances/divided-world/cards/graffiti/Toolbar.tsx` only has a `data-kb-meter-can` attribute that merely shares the prefix,
  so it is not a token consumer (the graffiti toolbar's own colors should be checked all the same).
- A theme that wants a different face would lose the token, so the engine's interface would need a decision: fixed for all
  instances (a 2003 browser has one gray), or an instance-level override.
- Open questions: whether the Go tile and the full-screen window need more at 16px; whether the rest gray is too faint at 1x
  (the owner's call on `--ie-o`); whether the face reads too bright next to a dark board (it is the brightest strip on the page).
