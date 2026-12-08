Record, written 2026-11-29.

# Minimal Green, redrawn from Simplistic Green itself: design

A design session with the owner, who opened it with "I have managed to get a sample of the old Simplistic Green theme on
MFGG; let's see if we can make some tweaks to our Minimal Green to get closer to the inspiration". The sample is a page
of forums.mfgg.net saved on 2026-11-29 with its stylesheets. Minimal Green's first design
(`docs/plans/2026-11-23-minimal-green-design.md`) was drawn without one, from the owner's memory of "a warmer green,
closer to #0ba13d". Its plan is `docs/plans/2026-11-29-minimal-green-sample-plan.md`.

The mockups are the real board (the in-memory build, `vite build web --mode e2e`) with a draft token sheet laid over it,
in `docs/research/2026-11-29-minimal-green-sample/`: the sample as it renders (`sample-index.png`, with its web fonts and
the images it fetches from outside left out), the board under today's Minimal Green (`before-*.png`), the board under the
draft (`draft-*.png`), and the two compared four ways (`compare-index.png`, `compare-thread.png`). The draft sheet there,
`minimal-green-draft.css`, is the source of the theme's values. It already holds the contrast floor, the board's
accessibility tests and `tools/check-theme.mjs`: with it in place of the theme file, `web/contrast.test.tsx`,
`web/a11y.test.tsx` and `instances/divided-world/ui/themes.test.tsx` passed (760 tests), and the theme check passed.

## 0. What the sample shows

Simplistic Green is a MyBB skin. Its own stylesheet, read from the sample:

| Piece | The skin's rule | Value |
|---|---|---|
| Page | `body` | black under a 32px green grid image (`bgimage.png`) |
| Table head | `.thead` | `#006f05`, gold `#ffcc00` text, 8px top corners |
| Section bar | `.tcat` | `#004f03`, white text |
| Rows | `.trow1`, `.trow2` | `#000f00` and `#041f05`, alternating |
| A table's foot | `.tborder` | a 4px `#006f05` rule under each table |
| Boards bar | `.navigation` | `#003f03`, 8px corners, `#98cf40` links |
| Links | `a:link`, `a:visited`; `a:hover` | `#98cf40`, the same when visited; gold `#ffcc00` |
| Text | `#container`, `table` | white |
| Buttons | `button`, `input.button`; hover | `#0cb14b`, white uppercase text, 19px corners; `#16ef68` |
| Fields | `input.textbox`, `textarea`, `select` | white, dark text |
| Logo | the banner's image | white letters |
| Type | `body`, `.thead` | Lato; Open Sans |

Today's Minimal Green differs from it almost everywhere: a neutral near-black (`#0b0d0c`) with no stripes, emerald links
(`#39d383`) that turn mint, a dark head band (`#0f2c1b`) with mint text, and 8px buttons in sentence case.

## 1. Decisions

1. **The sample's palette, as it is** (the owner chose it over a halfway point and over borrowing a few pieces). The
   head band, the section bar, the rows, the boards bar, the links, the text and the buttons take the skin's own values
   (section 2). The theme stays flat (no gradient, shadow or glow), rounded at 8px on the page's own boxes, and dark
   only. The 2026-11-23 design's decisions 1 to 3, 5 to 7 (the tokens, the rank bar's gloss, one radius, dark only,
   which boxes round) all stand; its decision 4, the green between emerald and #0ba13d, is replaced by this one.
2. **The grid ground** (the owner: chosen over flat black). The page is black under a faint 32px grid of `#062a06`
   lines, as the skin's `bgimage.png` draws it. It is drawn by an SVG written into the theme
   (`--kb-page-bg: url("data:image/svg+xml,...")`), as Fan Site draws its ground, so no image is fetched and no gradient
   is used. The SVG's root sets `fill='none'`: the contrast check reads an inline SVG whose root sets no fill as one that
   may paint black, and refused the draft until it did. The grid is one hue step above black and sits behind every box,
   so no text is drawn on it except the page's own headings, which are checked against `--kb-bg` (`#000000`) and the
   grid alike.
3. **Uppercase pill buttons** (the owner: chosen over 8px in sentence case and over pills in sentence case).
   `--kb-button-radius: 19px`, `--kb-button-case: uppercase`, a little tracking (`0.02em`). The primary button is the
   skin's `#0cb14b` with dark text (`#00200a`, 6.1:1), because the skin's white on that green is 2.8:1. Hover is the
   skin's `#16ef68`. Other buttons are the section bar's `#004f03` with white text and a `#006904` edge.
4. **The head band is a hair darker than the skin's, and the gold is the skin's** (the owner chose this over lightening
   the gold). Gold `#ffcc00` on `#006f05` is 4.24:1, under the floor of 4.5. On `#006904` it is 4.6:1, and the two
   greens are hard to tell apart. The frame takes the same `#006904`. Weighed: the skin's `#006f05` with a paler gold
   (`#ffd426` is 4.49:1, still under; `#ffdb4d` is 4.73:1).
5. **Dark fields** (the owner: chosen over the skin's white). Text fields stay near-black (`#000a00`) with a green edge
   (`#3d7a3f`), since white boxes on a black board read as glare and the composer is one large field.
6. **The logo is white**, as the skin's banner letters are.
7. **Left as the skin draws them, not taken:**
   - The 4px green rule under each table and the head band's top-only rounding. No token draws either, and an engine
     token for one theme's table foot is not worth what it adds: the frame's 1px `#006904` edge and the rounded box
     read close to it. If the owner wants them later, each is an engine token with a default that changes no other
     theme.
   - Lato and Open Sans. A theme fetches no font from outside (an outside font can watch who reads a page, as an
     outside image can), and the system sans the theme already uses reads close to both. The heading face stays
     `--kb-font-heading`, the system sans.
   - The skin's visited links are the same color as unvisited ones. The board keeps visited links distinct: `#86b83a`,
     a shade under `#98cf40`.

## 2. The palette

Set in full in `docs/research/2026-11-29-minimal-green-sample/minimal-green-draft.css`. Its principal values:

| Piece | Tokens | Value |
|---|---|---|
| Page | `--kb-bg`, `--kb-banner-bg`; `--kb-page-bg` | `#000000`; the grid over `#000000` |
| Rows | `--kb-row-1`, `--kb-row-2`, `--kb-row-3` | `#000f00`, `#041f05`, `#08290a` |
| Cells, frame and rules | `--kb-grid`, `--kb-frame`, `--kb-rule` | `#001a00`, `#006904`, `#3d7a3f` |
| Text | `--kb-fg`, `--kb-muted` | `#ffffff`, `#b3c7ad` |
| Head band | `--kb-head-bg`/`--kb-head-fg`/`--kb-head-focus` | `#006904`/`#ffcc00`/`#ffffff` |
| Section bar | `--kb-bar-bg`/`--kb-bar-fg` | `#004f03`/`#ffffff` |
| Boards bar | `--kb-nav-bg`/`--kb-nav-fg`/`--kb-nav-hover` | `#003f03`/`#98cf40`/`#ffcc00` |
| Links | `--kb-link`; `--kb-link-hover`; `--kb-link-visited` | `#98cf40`; `#ffcc00`; `#86b83a` |
| Logo | `--kb-logo-fg` | `#ffffff` |
| Focus and selection | `--kb-focus`; `--kb-selection-bg`/`-fg` | `#ffcc00`; `#ffcc00`/`#000000` |
| Primary button | `--kb-button-primary-bg`/`-fg`; hover | `#0cb14b`/`#00200a`; `#16ef68` |
| Other buttons | `--kb-button-bg`/`-fg`/`-edge`; hover | `#004f03`/`#ffffff`/`#006904`; `#006f05` |
| Button shape | `--kb-button-radius`, `--kb-button-case`, `--kb-button-tracking` | `19px`, `uppercase`, `0.02em` |
| Fields | `--kb-input-bg`/`--kb-input-edge` | `#000a00`/`#3d7a3f` |
| Board icons | `--kb-icon-ink`, `-back`, `-front`, `-new`, `-hot` | `#98cf40`, `#004f03`, `#0a3a0c`, `#27ae60`, `#ffcc00` |
| Badges | `--kb-badge-a`/`-fg`, `--kb-badge-b`/`-fg` | `#0cb14b`/`#00200a`, `#004f03`/`#ffffff` |
| Miniature | `--kb-mini-bg`, `--kb-mini-rule` | `#000f00`, `#006904` |

Unchanged from today: `--kb-radius: 8px`, the fonts, weight 600 on buttons, every shadow token `none`, the vignette off,
and the game's own pieces (orbs, the class colors, the badge font, the pips, the chips), which keep the house theme's
values as `tools/check-theme.mjs` requires.

## 2a. Its name

The theme keeps the name Minimal Green and the key `minimal-green`, so a player who chose it keeps it. Its picker tile
and miniature are read from the file at build time (`tools/theme-preview.mjs`) and follow the new values on their own.

## 3. The rules it touches

- **The layers.** Divided World's theme file alone. The engine is not changed and names no instance.
- **The masks.** A theme is a stylesheet the player chooses, stored with their preferences as today. Nothing here is
  computed from a private fact.
- **States.** None added.
- **Accessibility.** The draft holds the contrast floor in the one mode it is shown in, checked by
  `web/contrast.test.tsx`. Gold focus rings show on black, on every green and on the rows.
- **The fiction and the log.** No words change.
- **Scale.** A stylesheet's cost does not grow with players, threads or Acts.

## 4. Open

- The table foot's 4px green rule and the head band's top-only corners (decision 7) are left for the owner to ask for.
