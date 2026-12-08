Record, written 2026-12-05.

# House's masthead in the mockup's bright sky: plan

The plan for `docs/plans/2026-12-05-house-sky-masthead-design.md`, built on the House sky branch after
`docs/plans/2026-12-05-house-sky-plan.md`'s six tasks. Every task tests first and shows its red run.

## Task 7: the rule

Files: `CLAUDE.md` ("An accessible path costs what the obstacle costs"), its record in `docs/working-rules/`.

The name and the tagline are decorative text held to no ratio; the rest of the masthead holds. The record carries the
owner's words. `tools/check-working-rules.mjs` passes.

## Task 8: the engine's glow, and the pairs

Files: `engine/ui/tokens.css`, `engine/ui/frame/frame.css` (`.kb-banner` and its phone block), `engine/ui/contrast.ts`,
`engine/ui/contrast.test.tsx`, `engine/ui/a11y.selftest.test.tsx` if its fixture needs the tokens.

`--kb-banner-glow` and `--kb-banner-glow-phone` (default `none`, the phone's `var(--kb-banner-glow)`), drawn between the
scene and the ground. `PAIRS` loses the logo's two pairs and the tagline's. The banner's focus ring is held on every stop
of the glow laid over every stop of the ground, an opaque stop as itself and a translucent one composited.

Tests first: a sheet whose logo and tagline fail on the banner reports nothing; a sheet whose ring fails on its glow
(and not on its ground) is reported; a glow of `none` reads as no glow.

## Task 9: the board-width check reads no word of the masthead

Files: `e2e/board-width.spec.ts`.

Words inside `.kb-masthead` are not read; every other word is. Red run: with Task 10's theme and no exemption, the
name fails; with the exemption, the address and the rest still hold.

## Task 10: House's bright masthead

Files: `instances/divided-world/ui/theme.css`, the board look's manifests where the tagline's color is a decision.

The base: the board's deep sky with opaque pinstripes. The glow: the board's pale corner, translucent so the pinstripes
show through it, sized in pixels at a desk and shorter on a phone so it ends above the loading status's row. The ring
on the banner black. The logo white and `#d3e8ff`, the tagline `#e8f2fe`. Tests: the contrast suite, the board-width,
boards and load specs.
