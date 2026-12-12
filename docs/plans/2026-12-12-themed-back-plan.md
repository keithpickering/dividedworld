Record, written 2026-12-12.

# Back to the board wears the board's button: plan

Carries out `docs/plans/2026-12-12-themed-back-design.md`. One PR from `main`. The change is visual, so it has no
acceptance pack: its one task is checked by eye, and by the builder's own e2e test, written first with its red run.

Run `npm run typecheck` and `npm run build -- --without-ui` once after the last task, with the tail in the PR. No
database, bucket or connector is touched.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Engine only (`engine/ui/glass/`), with the engine's own button and glyphs. No instance is read.

**The masks.** Nothing added reads or sends anything.

**Ways out.** No state is added.

## Task 1. Back is the theme's Chrome button

Model: inline

**Files:** `engine/ui/glass/MenuBar.tsx`, `engine/ui/glass/shell.css`, `e2e/glass-back-face.spec.ts` (new, the
builder's own), `e2e/glass-text.ts`, `e2e/glass-text-page.ts`, `e2e/glass-text.spec.ts`, `e2e/glass-rest.spec.ts`.

Test first: `e2e/glass-back-face.spec.ts` chooses a theme in Settings › The board as a player does, then puts a bare
`kb-button` into the glass page and holds Back's face (the `kb-button` inside the link; the link itself where it holds
none) equal to it in computed background, edge, ink, shadow, type, case, tracking, radius and slant, in House and in Hot
Debate; the face's height within 2px of that button's; the link's height a tab's; the two themes' faces differing (so the
test reads the theme); the face's middle level with a tab's on the Main board's layout; and on the phone the face at the
start of its row, above the strip, with the link a tab's height. Its red run is on the glass Back.

In `Bar` (`MenuBar.tsx`), Back's `Link` drops `kb-glass-skew` and the `kb-glass-upright` span and takes
`data-kb-face="board"`. Inside it, `<BoardButton as="span" glyph="boards">` (`engine/ui/button/BoardButton.tsx`, the
one place that writes `kb-button`, as `tools/check-board-button.mjs` holds) holds the arrow, the key cap and the words. The header comment's sentence on the Main board's Back ("Back outlined in white with its ESC
key cap before its words") says it is the theme's Chrome button, a face inside the bar's target.

In `shell.css`, one block after the glass's Back rules, keyed on `.kb-glass-menu-back[data-kb-face='board']`: the link
keeps the bar's target and draws no padding, edge or fill of its own; its hover draws the button's hover face
(`--kb-button-hover-*`) on the face, and its `:focus-visible` ring (`--kb-glass-focus`) is drawn on the face, not the
link. The key cap is drawn in `currentColor` at a size that sits inside the button. The link and the face never grow past
their row and the words wrap within the face (`white-space: normal`, `max-width: 100%`), and on the phone the glyph is
not drawn.

The glass's checks are told the face is the board's: `BOARD` in `e2e/glass-text.ts` and `OBJECTS` in
`e2e/glass-rest.spec.ts` gain `.kb-glass-menu-back[data-kb-face="board"] > .kb-button`, each with its reason.

`gather` in `e2e/glass-text-page.ts` passes over a line under any visible element that sticks and does not hold it (a
dialog's title row, the Lens's top fade), in the box the line scrolls in (a board's sticky toolbar behind a dialog covers
nothing in it), as main's gatherer already passes over a line under the sticky menu bar and the
HUD, and `measure` in `e2e/glass-text.spec.ts` steps the window by the band between the sticky bar and the HUD (an
overlay's height less its dialog's title row), less `OVERLAP`. Its poison, beside the menu bar's: a line fixed under a
white row that sticks, as a dialog's title row does, is named as cut off, not read over the row; red without the check
("its brightest pixel, luminance 1.0000"). A second poison holds the scroller: a line in a box that scrolls of its own,
over a page's sticky row, is read, not named as cut off; red when the scroller is not compared, as Stick Around's title
was on the phone in CI.

Acceptance: by eye: Back in each of the six themes, light and dark where a theme has both, on the Main board's layout
and the phone, at rest, under the pointer and focused, is the board's button for that theme, at the board's size, and
the bar is as tall as before.

## Task 2. The board match records the departure

Model: inline

**Files:** `e2e/board-moves.ts`, and each manifest under `e2e/boards/` whose Main board landmarks hold `menu-back`.

The reference boards draw Back in the glass look. One helper in `e2e/board-moves.ts`, `themedBack`, gives Back's
landmark the departure, with the design named in its comment: its type is the theme's, held by
`e2e/glass-back-face.spec.ts` and not by the boards (`type: false`), and it throws for any landmark but Back. Back's box
is still the bar's target, so it is held as the boards draw it; the three early boards that also held its width (02, 03,
04, by a 12.3px shift for the glass's tracking) hold its place and height, as the later boards do, since its width is now
its words' in the theme's lettering.

Acceptance: by eye: in the board match's reports (`e2e/report/boards/`), Back stands where each board draws it, as the
theme's button, and the board match passes.

## Review focus

- Back is reached from every glass page, signed in and out: under forced colors, at 200% text and at the switch between
  the Main board's layout and the phone's, it stays a visible, labeled target of at least 24px with a focus ring.
- A theme added later sets only some `--kb-button-*` tokens: Back falls back to `tokens.css`'s defaults as any board
  button does, and draws nothing the glass bar cannot hold.
