Record, written 2026-12-16.

# House in dark is the black skin, under the light version's bars: plan

Carries out `docs/plans/2026-12-16-house-black-design.md`. One PR from `main`. It has no acceptance pack: its one task
is visual, and the contrast floor it must hold is already held by `web/contrast.test.tsx`.

The task goes test first: the builder's own failing test, its red run, then the code. During the task run only the
tests named here. Run `npm run typecheck` and `npm run build` once at the end, with the tail in the PR. No database,
bucket or connector is touched.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Instance only (`instances/divided-world/ui/`), and one fixture in `tools/`. No engine file changes.

## Task 1. The House theme's dark blocks, in black

Model: inline

**Files:** `instances/divided-world/ui/theme.css` (both dark blocks, and the header comment),
`instances/divided-world/ui/themes.test.tsx` (the builder's test), `tools/test-theme-preview.mjs` (one fixture value),
`PRODUCT.md` and `.claude/skills/design-session/SKILL.md` (each says the House theme is slate in dark).

**The builder's test, driven red first,** in `instances/divided-world/ui/themes.test.tsx`, beside the coin's test and
reading the file the same way (`tokensOf(readFileSync('instances/divided-world/ui/theme.css', 'utf8'))`): for each of
the modes `dark` and `dark (device)`, `--kb-bg` is `#000`, and each of `--kb-head-bg`, `--kb-head-fg`,
`--kb-head-shadow`, `--kb-nav-bg`, `--kb-nav-fg`, `--kb-button-primary-bg`, `--kb-button-primary-fg`,
`--kb-button-primary-hover-bg` and `--kb-button-primary-hover-fg` equals the `light` mode's value. On main it is red on
`--kb-bg` and on the slate bars.

**The dark blocks.** The two blocks (`@media (prefers-color-scheme: dark) { :root:not([data-kb-mode="light"]) }` and
`:root[data-kb-mode="dark"]`) stay identical to each other, which `darkBlocksDisagree` in `web/contrast.test.tsx`
holds. In each:

Remove these declarations, so the light block's values apply (the design's decision 2): `--kb-head-bg`,
`--kb-head-fg`, `--kb-head-shadow`, `--kb-nav-bg`, `--kb-nav-fg`, `--kb-button-primary-shadow`,
`--kb-button-primary-fg-shadow`, `--kb-button-primary-bg`, `--kb-button-primary-fg`, `--kb-button-primary-hover-bg`,
`--kb-button-primary-hover-fg`.

Set these, replacing the value each has today:

| token | value |
| --- | --- |
| `--kb-fg` | `#f0f0f0` |
| `--kb-bg` | `#000` |
| `--kb-rule` | `#f0f0f0` |
| `--kb-muted` | `#a9b1bd` |
| `--kb-link` | `#8ec4ff` |
| `--kb-link-visited` | `#c3b4f5` |
| `--kb-link-hover` | `#fff` |
| `--kb-chip-bg` | `#111115` |
| `--kb-grid` | `#27477a` |
| `--kb-frame` | `#2c5590` |
| `--kb-row-1` | `#0a0a0c` |
| `--kb-row-2` | `#111115` |
| `--kb-row-3` | `#19191f` |
| `--kb-bar-bg` | `linear-gradient(#1e3a66, #172f55 50%, #122746 51%, #0d1e38)` |
| `--kb-bar-fg` | `#fff` |
| `--kb-input-bg` | `#000` |
| `--kb-input-edge` | `#4a6fa8` |
| `--kb-button-bg` | `linear-gradient(#44699e 0%, #2b4f85 48%, #193a6b 52%, #2e538a 100%)` |
| `--kb-button-edge` | `#000` |
| `--kb-button-fg` | `#fff` |
| `--kb-button-hover-bg` | `linear-gradient(#4b72a8 0%, #325a92 48%, #204478 52%, #365e97 100%)` |
| `--kb-badge-b` | `#19191f` |
| `--kb-tag-bg` | `#111115` |
| `--kb-mini-bg` | `#111115` |

Every other declaration in the dark blocks is left as it is: the selection, the focus ring, the HUD's ground, the
orbs' rim and the pips, the vignette, the icons, the input's shadow, the pills' shadows, lettering and disc, the
shapes, and the badges not named above. `--kb-mini-rule` and `--kb-badge-a` stay `#e3e8ef`.

**The header comment** of `theme.css` says "sky blue in light and cool slate in dark" and that the dark blocks leave
the banner, logo and tagline tokens to `:root`'s. Rewrite it to say: sky blue in light and the black skin in dark
(this design, which replaces the house-sky design's slate); and that the dark blocks leave to `:root` the banner, the
logo, the tagline, and now the column heads, the boards' bar and the primary button, so the bars are one value in both
modes.

**The fixture.** `tools/test-theme-preview.mjs`, the check "the house dark preview differs from light": `'#111418'`
becomes `'#000'`. Run it before the theme changes to see it pass, after to see it red, then change it.

**The current documents.** `PRODUCT.md`, under Brand Commitments: "with cool slate grays in dark" becomes "and a black
skin under the same sky bars in dark". `.claude/skills/design-session/SKILL.md`, under Screens: "the House theme's sky
blue and slate" becomes "the House theme's sky blue, and black in dark".

**Run:** `npx vitest run web/contrast.test.tsx instances/divided-world/ui/themes.test.tsx`, `node tools/check-theme.mjs`,
`node tools/check-theme-preview.mjs`, `node tools/test-theme-preview.mjs`. If the contrast test names a pair, the
build does not pick a new color: it reports the pair in the PR, which then waits on the owner.

Acceptance: by eye: on a built app in the House theme with the mode set to dark, the index, a board and a thread match
`docs/research/2026-12-16-house-dark/shots/black-index-1440.jpg`, `black-board-1440.jpg` and `black-thread-1440.jpg`,
and a phone matches `black-index-390.jpg` and `black-thread-390.jpg`: a black page, near-black rows ruled in blue, the
light version's sky column heads and boards' bar under the unchanged banner, navy section bars and navy pills with
white lettering. The light mode is unchanged. In Settings, the theme picker's House miniature shows black in dark. The
owner also looks at the three things the design leaves open: the violet vignette on black, the gray group bars, and
the black input fields.

## Review focus

- A screen the board's pictures do not show (settings, search results, a poll, the log's door, a spun thread's ORIGIN
  box, a quote, a code block, a spoiler) may use a dark token in a pairing the contrast check does not list; the
  reviewer opens each in dark and reads for words that sink.
- A rule in the engine that assumed the dark heads were dark slate (a border, a shadow or a divider drawn in
  `--kb-frame` or `--kb-grid` beside a head) now sits beside sky; `--kb-frame` is blue where it was near-black.
- Card effects and marks drawn over a post's content area were tuned on slate rows; on near-black rows an effect that
  darkens (Whoops!'s ink, a shut curtain, a splat) may lose its edge against the row.
