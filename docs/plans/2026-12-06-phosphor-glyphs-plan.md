Record, written 2026-12-06.

# The board button's glyphs, from Phosphor: plan

The plan for `docs/plans/2026-12-06-phosphor-glyphs-design.md`. The mockup is
`docs/research/2026-12-06-phosphor-glyphs/` (its `gen.mjs` holds the measuring the design quotes).

One release. Engine only: no instance file changes. No migration, no setting, no Realtime event, no state a player,
character or post can be put in, and nothing computed from a private fact. One line of plain glass copy (Task 3). Every
task tests first and shows its red run.

**Getting the drawings.** `npm pack @phosphor-icons/core@2.1.1` in a scratch directory and unpack it; the Bold drawings
are `package/assets/bold/<name>-bold.svg`, each one `<svg viewBox="0 0 256 256" fill="currentColor"><path d="…"/></svg>`,
and its license is `package/LICENSE`. Nothing is added to `package.json`.

## Task 1: the spec measures the ring, and Play by its weight

Model: sonnet

Files: `e2e/chrome-button-glyphs.spec.ts`; the header comment of `engine/ui/button/glyphs.tsx` (the rule it states).

The spec keeps its raster (each glyph drawn at 160px, alpha over 100 counted as ink) and its centering check, and
replaces the 1.5-unit margin with the ring bound:

- `GLYPH_SIZE = 0.8`, the default `--kb-button-glyph-size` (`engine/ui/tokens.css`), named as such in a comment.
- `RING_REACH = 0.45`: for each ink pixel, its distance from the box's center (80, 80), measured to the pixel's far
  corner, in 16-unit glyph units, times `GLYPH_SIZE / 16`, is the share of the disc's width it reaches; the largest
  must be at most `RING_REACH`. The comment says why: the ring of a round disc is at 0.5, and 0.45 keeps about a pixel
  clear of it on the discs the themes draw.
- `WEIGHT_CENTERED = ['play']`: these are centered by the weight of their ink (the alpha-weighted mean of every
  painted pixel) within `CENTER_TOLERANCE`; every other glyph is centered by its ink's box, as now.
- A failure names the glyph, its reach or its center, as now.

Today's glyphs pass the new rule (their largest reach is 0.41, `refresh` and `vote`; today's `play` is centered by its
box and its weight is 1.3 left, so for this task's own run `WEIGHT_CENTERED` is empty and Task 2 adds `play` to it, with
the drawing that needs it).

**Red runs**, each a temporary edit to `glyphs.tsx`, recorded in the PR with the spec's failing line, then reverted:
1. Reach: draw `boards` as a filled square from 0.5 to 15.5 (reach 0.53): fails "past the ring".
2. Center: move `go` one unit right (`translate(1 0)`): fails "off center".
3. Weight: with `play` in `WEIGHT_CENTERED`, today's `play` (weight center 6.72): fails "off center by weight".

The third run is Task 2's, since `play` joins the list there; Task 1 records the first two.

## Task 2: the Phosphor drawings, placed

Model: sonnet

Files: `engine/ui/button/phosphor/paths.ts` (new), `engine/ui/button/phosphor/LICENSE` (new), `engine/ui/button/glyphs.tsx`,
`engine/ui/button/BoardButton.test.tsx`, `e2e/chrome-button-glyphs.spec.ts` (`WEIGHT_CENTERED` gains `play`).

`phosphor/LICENSE` is `package/LICENSE` unchanged, with one line above it: "The drawings in paths.ts are Phosphor
Icons' Bold weight (@phosphor-icons/core 2.1.1), copied path for path. They are under the MIT License below, not the
engine's."

`phosphor/paths.ts` exports `PHOSPHOR_BOLD`, a frozen record from each Phosphor name the design's section 2 uses to its
path's `d`, copied as it stands in the SVG file, with a header comment naming the package, version, weight and the
`LICENSE` beside it. It holds nothing else.

`glyphs.tsx` keeps `GLYPH_NAMES`, `GlyphName`, `GLYPHS` and the SVG each glyph renders (`viewBox="0 0 16 16"`, width
and height 100%, `focusable="false"`, `aria-hidden="true"`). `SHAPES` becomes a table from each glyph to its Phosphor
name and its placement, the design's section 2 and 3:

| Glyph | Phosphor | `transform` on the path |
| --- | --- | --- |
| `send` | `paper-plane-right` | `translate(-.5 0) scale(.0625)` |
| `search` | `magnifying-glass` | `translate(.24 .24) scale(.060625)` (97% about (8, 8)) |
| every other | its name in the design's table | `scale(.0625)` |

Each draws `<path d={PHOSPHOR_BOLD[name]} transform={…} fill="currentColor" />`. The `line` and `solid` helpers go.
The header comment is rewritten: the drawings are Phosphor's Bold (this plan), placed on the 16-unit box and measured
by `e2e/chrome-button-glyphs.spec.ts` as Task 1 states the rule, and the period-themes generator is no longer where they
come from.

**Tests first** (`BoardButton.test.tsx`, `describe('glyphs')`): the existing test keeps its names, viewBox and
`currentColor` assertions; a new test asserts each glyph's SVG holds exactly one `path`, whose `d` is
`PHOSPHOR_BOLD[<the glyph's Phosphor name>]`, so a glyph cannot be drawn by hand again without the test saying so. It
is red before the drawings land. The e2e spec runs green on the new set (run it locally with the pre-installed
Chromium; it is not in `tools/build.mjs`, it runs in `.github/workflows/web.yml`), and Task 1's third red run is made
here.

Look at `BoardButton.board.stories.tsx` (every glyph, bare and on a disc, at both sizes) in Storybook, and attach a
screenshot of it to the PR at both sizes for the owner. The mockup's measurements predict the result; a glyph that
looks wrong there is reported, not redrawn.

## Task 3: the credit on /license, and LICENSING.md

Model: inline

Files: `engine/ui/license/License.tsx`, `engine/ui/license/License.test.tsx`, `LICENSING.md`.

In the KayfaBB section, after the source link, one paragraph:

> The button icons are from Phosphor Icons, copyright (c) 2023 Phosphor Icons, under the [MIT License](https://github.com/phosphor-icons/core/blob/main/LICENSE).

The link is built like the AGPL link (`rel="noopener noreferrer"`, its URL a constant beside `AGPL_URL`).

**Test first:** the first test in `License.test.tsx` also expects the sentence in the engine's section and the link named
"MIT License" with that `href`; red before the line lands.

`LICENSING.md`, "Files with their own terms": the sentence naming the folders of code that carry their own license
file gains `engine/ui/button/phosphor/` (MIT, its `LICENSE`), and says its drawings are credited on `/license` by the
engine itself.

## Review focus

- The ring bound is measured at the default 80% glyph size. A theme that sets `--kb-button-glyph-size` above 80% and
  draws a ring would fall outside what the spec checks; today only Hot Debate sets it (100%, no ring). Check no theme
  in `instances/divided-world/ui/themes/` draws a visible disc edge with a larger glyph size.
- The paths are copied byte for byte: compare `paths.ts` against the package's Bold SVGs, not against memory.
- The MIT link resolves to Phosphor's license (the session that wrote this plan could not reach GitHub from its
  sandbox to confirm `phosphor-icons/core`; the package's own `repository` field names `phosphor-icons/phosphor-core`,
  which GitHub redirects if the repository was renamed). Use whichever resolves, and say which in the PR.
- The new license sentence is plain glass copy: it passes `specs/player-copy.md` and is not in Gabe's voice.
- Bundle size: 22 paths replace 22 hand-drawn ones; Phosphor's outlines are longer strings. Report the change in the
  built chunk that holds `glyphs.tsx`.
