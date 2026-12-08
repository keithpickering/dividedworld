Record, written 2026-11-29.

# Midnight in BooBerry's colors: plan

Carries out `docs/plans/2026-11-29-midnight-booberry-design.md`. One PR from `main`, one task.

Run only the tests for the changed file during the task, then `npm run typecheck` and `npm run build` once at the end,
with the tail in the PR. No deployed database, bucket or connector is touched, and no migration is added.

**The layers.** Divided World's alone (`instances/divided-world/ui/themes/`). The engine is not changed.

**The masks.** A theme is a stylesheet the player chooses, stored with their preferences as today. No payload, read,
Realtime event or timing is added or changed.

**States.** None added.

**Scale.** One stylesheet. Nothing grows with players, threads or Acts.

## Task 1. The theme's values from BooBerry

Model: inline

**Files:** `instances/divided-world/ui/themes/midnight.css`.

- Replace the file's three blocks (`:root`, the `prefers-color-scheme: dark` block's
  `:root:not([data-kb-mode="light"])`, and `:root[data-kb-mode="dark"]`) with those of
  `docs/research/2026-11-29-midnight-booberry/midnight-draft.css`, token for token. The three blocks hold the same
  values, as today.
- The header comment, in place of today's:
  ```css
  /*
   * Midnight, a tribute: the glossy dark skin of the vBulletin 3 years, in the colors of BooBerry, an old MFGG skin people
   * wore year round (docs/plans/2026-11-29-midnight-booberry-design.md). Purple rows that alternate, a lavender-gray head
   * band with a hard black shadow, a navy section bar, a black boards bar, pale lavender links, and one warm note: the
   * skin's jack-o'-lantern gold on the board icons and the focus ring, with no pumpkin drawn. Dark only, so it sets its
   * tokens on :root and in both dark blocks alike (the board look design, section 1). The game's own pieces keep the house
   * theme's colors.
   */
  ```

**Tests first:** no new check. The guards that hold a theme's values are `web/contrast.test.tsx` and
`tools/check-theme.mjs`. Drive the contrast test red on this file once: with the draft in place, set `--kb-link-hover`
to the skin's glow lavender `#937bbe` in the three blocks. The design session's run failed "hovered links on table row 2
(--kb-link-hover #937bbe on --kb-row-2 #372d5b) is 3.44:1 at its worst stop, needs 4.5:1", and row 1 at 3.74:1. Record
the failure in the PR, then restore `#a8a2e0`. Run, and put the tail in the PR:
`npx vitest run web/contrast.test.tsx web/a11y.test.tsx instances/divided-world/ui/themes.test.tsx instances/divided-world/ui/group-bars.test.tsx`,
`node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/this/ink.test.ts`,
`node tools/check-theme.mjs`, `node tools/test-theme-preview.mjs`, and
`npx playwright test e2e/theme-tiles.spec.ts --trace off`. A contrast failure is fixed in the theme's values and named
in the PR, never by loosening a check.

By eye: the index, a board, a thread and Settings' theme row under Midnight, at 1280 and 390, in the PR beside
`docs/research/2026-11-29-midnight-booberry/sample-index.png` and the draft's `draft-index.png`, `draft-board.png` and
`draft-thread.png`.

## Review focus

- Links (`#d7d6e1`) sit close to body text (`#ffffff`): check that the board's underlines keep them apart wherever a link
  sits in a sentence, and that hover's `#a8a2e0` is not read as visited.
- The gold new-posts icon is the only warm color on the board: check that the legend under a board's thread list reads
  new against old at a glance.
- The miniature in the theme picker shows the new head band, bar and button; check it reads as the board does.
