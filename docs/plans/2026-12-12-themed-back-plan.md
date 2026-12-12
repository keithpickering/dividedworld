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
builder's own).

Test first: `e2e/glass-back-face.spec.ts` chooses a theme in Settings › The board as a player does, then puts a bare
`kb-button` into the glass page and holds Back's computed face (background, edge, ink, shadow, type, case, tracking,
radius, slant) equal to it, in House and in Hot Debate; Back's height within 2px of that button's and at least 24px; the
two themes' faces differing (so the test reads the theme); Back's middle level with a tab's on the Main board's layout;
and on the phone Back at the start of its row, above the strip, at least 24px tall. Its red run is on the glass Back.

In `Bar` (`MenuBar.tsx`), Back's `Link` drops `kb-glass-skew` and the `kb-glass-upright` span and takes `kb-button`
with `data-kb-face="board"`, holding `<span class="kb-button-glyph" aria-hidden="true">{GLYPHS.boards}</span>` and a
`kb-button-label` span around the arrow, the key cap and the words. The header comment's sentence on the Main board's
Back ("Back outlined in white with its ESC key cap before its words") says it is the theme's Chrome button.

In `shell.css`, one block after the glass's Back rules, keyed on `.kb-glass-menu-back.kb-button[data-kb-face='board']`
so it wins over them whatever order the sheets load in: the board button's `min-height`, padding and font
(`--kb-size-small`), tracking, case, ink, face and edge, and its hover. On the Main board's layout it is centered in the
row (`align-self: center`); the phone keeps its `flex-start`. The key cap is drawn in `currentColor` at a size that sits
inside the button.

Acceptance: by eye: Back in each of the six themes, light and dark where a theme has both, on the Main board's layout
and the phone, at rest, under the pointer and focused, is the board's button for that theme, at the board's size.

## Task 2. The board match records the departure

Model: inline

**Files:** `e2e/board-moves.ts`, and each manifest under `e2e/boards/` whose landmarks hold `menu-back` (and, on the
phone, the `menu` it shortens).

The reference boards draw Back in the glass look. One helper in `e2e/board-moves.ts` gives Back's landmark the
departure, with the design named in its comment: its type is the theme's, held by `e2e/glass-back-face.spec.ts` and not
by the boards (`type: false`), and its box moves by the measured shift on each layout, so Back's place is still held.
Each manifest's `menu-back` goes through the helper; a phone manifest whose bar is shorter by Back's row carries the
measured `height` shift on `menu`, with the reason. Shifts are measured from the run, never guessed, and each is the
same on every board of a layout or the manifest says why not.

Acceptance: `npx playwright test e2e/boards.spec.ts` passes.

## Review focus

- Back is reached from every glass page, signed in and out: under forced colors, at 200% text and at the switch between
  the Main board's layout and the phone's, it stays a visible, labeled target of at least 24px with a focus ring.
- A theme added later sets only some `--kb-button-*` tokens: Back falls back to `tokens.css`'s defaults as any board
  button does, and draws nothing the glass bar cannot hold.
