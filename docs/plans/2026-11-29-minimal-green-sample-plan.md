Record, written 2026-11-29.

# Minimal Green, redrawn from Simplistic Green itself: plan

Carries out `docs/plans/2026-11-29-minimal-green-sample-design.md`. One PR from `main`, one task.

Run only the tests for the changed file during the task, then `npm run typecheck` and `npm run build` once at the end,
with the tail in the PR. No deployed database, bucket or connector is touched, and no migration is added.

**The layers.** Divided World's alone (`instances/divided-world/ui/themes/`). The engine is not changed.

**The masks.** A theme is a stylesheet the player chooses, stored with their preferences as today. No payload, read,
Realtime event or timing is added or changed.

**States.** None added.

**Scale.** One stylesheet. Nothing grows with players, threads or Acts.

## Task 1. The theme's values from the sample

Model: inline

**Files:** `instances/divided-world/ui/themes/minimal-green.css`.

- Replace the file's three blocks (`:root`, the `prefers-color-scheme: dark` block's
  `:root:not([data-kb-mode="light"])`, and `:root[data-kb-mode="dark"]`) with those of
  `docs/research/2026-11-29-minimal-green-sample/minimal-green-draft.css`, token for token. The three blocks hold the
  same values, as today.
- The header comment, in place of today's:
  ```css
  /*
   * Minimal Green, a tribute: Simplistic Green, an old MFGG skin, made flat. Its values are the skin's own, read from a
   * saved copy of forums.mfgg.net (docs/plans/2026-11-29-minimal-green-sample-design.md): black under a faint green grid
   * drawn by an SVG written here (its root sets fill='none', so the contrast check reads it as unpainted), #98cf40 links
   * that turn gold, rows that alternate, a #003f03 boards bar and uppercase pill buttons. The head band is #006904, a hair
   * under the skin's #006f05, so its gold #ffcc00 holds 4.5:1. The primary button's text is dark, since the skin's white
   * on #0cb14b is 2.8:1. Flat: no gradient, shadow or glow of its own (the rank bars keep the engine's gloss, as on every
   * theme), 8px corners on the page's own boxes, 19px on buttons. Dark only, so it sets its tokens on :root and in both
   * dark blocks alike. The game's own pieces keep the house theme's colors.
   */
  ```

**Tests first:** no new check. The guards that hold a theme's values are `web/contrast.test.tsx` and
`tools/check-theme.mjs`, and both were driven red by this draft in the design session before its values were settled:
with the head band at the skin's `#006f05` the contrast test failed "column head text on the head band
(--kb-head-fg #ffcc00 on --kb-head-bg #006f05) is 4.24:1 at its worst stop, needs 4.5:1", and with the grid's SVG
setting no fill on its root it failed eight pairs on the page ground ("an inline SVG whose root sets no fill"). Run, and
put the tail in the PR:
`npx vitest run web/contrast.test.tsx web/a11y.test.tsx instances/divided-world/ui/themes.test.tsx instances/divided-world/ui/group-bars.test.tsx`,
`node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/this/ink.test.ts`,
`node tools/check-theme.mjs`, `node tools/test-theme-preview.mjs`, and
`npx playwright test e2e/theme-shape.spec.ts e2e/theme-tiles.spec.ts --trace off`. A contrast failure is fixed in the
theme's values and named in the PR, never by loosening a check.

By eye: the index, a board, a thread and Settings' theme row under Minimal Green, at 1280 and 390, in the PR beside
`docs/research/2026-11-29-minimal-green-sample/sample-index.png` and the draft's `draft-index.png`, `draft-board.png`
and `draft-thread.png`.

## Review focus

- The grid's SVG is drawn behind every page, including the front door and Settings: check that no text a player reads
  sits on it without a box, beyond the page's own headings and the breadcrumbs.
- Uppercase buttons with tracking are wider than today's: check the thread's foot buttons, the composer's row and the
  HUD-adjacent buttons at 390px for wrapping or overflow.
- The miniature in the theme picker shows the new head band, bar and button; check it reads as the board does.
