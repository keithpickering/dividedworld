Record, written 2026-12-05.

# House in sky and slate, with the coin in its masthead: plan

The plan for `docs/plans/2026-12-05-house-sky-design.md`. The board is
`docs/research/2026-12-05-house-logo/house-logo-coin.html` (logo C1 on the blue masthead and cool slate); its
generator, `gen.mjs`, holds the sketch's values. The board is a reference for the look, not code to copy: its masthead
uses see-through pinstripes and a lighter corner than the contrast check allows (the design's section 3).

One release. No migration and no setting. One word a player reads changes: the tagline. Every task tests first and
shows its red run. Tasks 1 to 3 are the engine and the instance's font; tasks 4 and 5 need them.

## Task 1: a font's format from its file

Model: inline

Files: `engine/ui/glass/apply.ts` (`installGlassFonts`), `engine/ui/glass/apply.test.tsx`,
`instances/divided-world/ui/index.ts` (`FONT_URLS`), `engine/ui/types.ts` (`GlassFont.file`'s comment).

`installGlassFonts` declares each face in the format its file's extension names: `.woff2` as `woff2`, `.woff` as
`woff`, `.ttf` as `truetype`, `.otf` as `opentype`, read from the URL's path with any query or fragment left off. A
file with none of these is declared `woff2`, as every face is today. The instance's `FONT_URLS` globs the four
extensions.

Tests first: `installGlassFonts` given a `.ttf` face declares `format("truetype")`, one with a query string after the
extension still does, and the existing WOFF2 faces are unchanged.

## Task 2: PT Sans, unmodified

Model: inline

Files: `instances/divided-world/ui/fonts/` (`PT_Sans-Web-Bold.ttf`, `PT_Sans-Web-Regular.ttf`, `OFL.txt`),
`instances/divided-world/ui/glass.json` (`fonts`), `instances/divided-world/licenses.json`.

The two files exactly as Google Fonts' repository holds them (`ofl/ptsans/`), never subset, converted or renamed
inside (the design's decision 4). Each gets a `fonts` entry, family `PT Sans`, weights 700 and 400, ink 0.91 (measured
as the ratio of the face's ascender-to-descender extent to its em, the measure the others were given). One
`licenses.json` entry, shaped as Fredoka's, with ParaType as maker and the reserved names in its note; the license's
copyright line, with its Reserved Font Names, joins `OFL.txt`.

Tests first: the font check in `instances/divided-world/ui/index.ts` (a `fonts` entry whose file is missing throws)
and `tools/test-licenses.mjs` fail before the files are added and pass after.

## Task 3: a mark beside the masthead, and the tagline's lettering

Model: inline

Files: `engine/ui/tokens.css`, `engine/ui/frame/frame.css` (`.kb-masthead`, `.kb-tagline`, the phone block),
`engine/ui/frame/Frame.tsx` (the tagline's classes), `engine/ui/contrast.ts` (`PAIRS`), `engine/ui/contrast.test.tsx`.

| Token | Default | What it is |
|---|---|---|
| `--kb-logo-mark` | `none` | an inline SVG drawn left of the name and the tagline |
| `--kb-logo-mark-size` | `0px` | its width and height |
| `--kb-logo-mark-size-phone` | `var(--kb-logo-mark-size)` | the same on a phone |
| `--kb-logo-mark-gap` | `0px` | the space after it |
| `--kb-tagline-fg` | `var(--kb-muted)` | the tagline's color |
| `--kb-tagline-size` | `var(--kb-size-small)` | its size |
| `--kb-tagline-weight` | `normal` | its weight |
| `--kb-tagline-case` | `none` | its case |
| `--kb-tagline-spacing` | `normal` | its letter spacing |

The masthead becomes a two-column grid: a `::before` in the first column spans the name's row and the tagline's,
sized by the mark's tokens, its background the mark centered and contained; the name and the tagline stack in the
second column, start-aligned as today. With the defaults the first column is empty and takes no width, so every
theme that sets no mark draws as it does today. The tagline drops `kb-muted kb-small` for its own rule. A new pair
holds `--kb-tagline-fg` on `--kb-banner-bg` at 4.5:1.

Tests first: `contrastFailures` reports a sheet whose tagline color fails on its banner; the engine's own defaults
and every instance theme still pass (`npm test -- contrast`), and `tools/check-ui-tokens.mjs` and
`tools/check-theme.mjs` pass with the new tokens.

## Task 4: the tagline's words

Model: inline

Files: `instances/divided-world/ui/index.ts` (`copy.siteTagline`).

`'dw.gripe · message board'`, with a middle dot. It passes `specs/player-copy.md`: it names what the site is, as a
2003 board's subtitle did, and prepares nothing a player would rather find.

Tests first: none of its own; the tagline is copy, and the screenshots in the PR show it.

## Task 5: House in sky and slate

Model: inline

Files: `instances/divided-world/ui/theme.css` (all three blocks and the header comment),
`instances/divided-world/ui/themes.test.tsx`.

From the board's `sky` and `slate` palettes, held to the design's section 3: the masthead runs from a middle sky to a
deep one with opaque pinstripe lines, so the white name holds 3:1 and the tagline 4.5:1 on every stop; the column heads
and the boards' bar are navy gloss; the rows pale sky; the buttons sky gel with a navy disc; dark is slate with sky
accents. The logo is PT Sans, bold then regular, in its own case, white then pale sky (light) and pale gray then sky
(dark), with a one-pixel edge and a soft drop. The tagline is small bold tracked capitals. The mark is the coin C1, an
inline SVG in each block in that mode's colors, flat and opaque. The game's pieces and the vignette are unchanged.

Tests first: `themes.test.tsx` asserts that House sets a mark in light and in dark and that its logo's face is a family
`glass.json` bundles; it fails before the theme changes. Then the contrast suite, `tools/check-theme.mjs` and
`tools/check-theme-preview.mjs` pass on the new file.

## Task 6: the current documents

Model: inline

Files: `PRODUCT.md` (the house theme's colors), `.claude/skills/design-session/SKILL.md` (the board world's look).

Each says House is sky and slate rather than black, white and grays. Records are left as written.

## Review focus

- Every other theme's masthead: the grid must draw exactly as before when no mark is set, at a desk, on a phone and at
  200% text, with a long site name.
- The tagline's new pair on the five tributes' banners: a tribute that fails it is fixed in its own colors, not by
  loosening the pair.
- Two 450KB fonts on the default theme: fetched once by a player who sees House and never by one who does not.
