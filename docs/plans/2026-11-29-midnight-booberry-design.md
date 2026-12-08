Record, written 2026-11-29.

# Midnight in BooBerry's colors: design

A design session with the owner, who asked to "rework 'Midnight' with the color palette of the old 'BooBerry' theme,
though not so strictly Halloween-oriented. I used to use this one year round just because the colors were nice." The
sample is a page of forums.mfgg.net saved on 2026-11-29 under that skin, with its stylesheets. Midnight is one of the
board look's four tributes (`docs/plans/2026-11-06-board-look-design.md`, section 3): the navy dark skin of the
vBulletin 3 years. Its plan is `docs/plans/2026-11-29-midnight-booberry-plan.md`.

The mockups are the real board (the in-memory build, `vite build web --mode e2e`) with a draft token sheet laid over it,
in `docs/research/2026-11-29-midnight-booberry/`: the sample as it renders (`sample-index.png`, with its web fonts and
outside images left out), the board under today's Midnight (`before-*.png`), the chosen draft (`draft-*.png`), the flat
alternative the owner turned down (`flat-*.png`), and all of them compared (`compare-index.png`, `compare-thread.png`).
The draft sheet there, `midnight-draft.css`, is the source of the theme's values. With it in place of the theme file,
`web/contrast.test.tsx`, `web/a11y.test.tsx`, `instances/divided-world/ui/themes.test.tsx`,
`instances/divided-world/ui/group-bars.test.tsx` and `tools/check-theme.mjs` passed.

## 0. What the sample shows

BooBerry is a MyBB skin. Its own stylesheet, read from the sample:

| Piece | The skin's rule | Value |
|---|---|---|
| Page | `body` | a dark gray brick image over black |
| Banner | the header image | a dusk-purple sky, a moon, dead trees and Boos |
| Table head | `.thead` | `#372d5b` under a wood-grain tile (it renders near `#3b3e5a`), `#d7d6e1` text, a 2px black text shadow, 1px tracking |
| Section bar | `.tcat` | a dark navy tile (near `#161935`), `#a8a2e0` text |
| Rows | `.trow1`, `.trow2` | `#312852` and `#372d5b`, alternating, black rules between |
| A table's foot | `.tfoot`, `.tborder` | `#1e1836` |
| Boards bar | `.navigation` | black, a `#312852` edge, 6px corners |
| Links | `a:link`, `a:visited`; `a:hover` | `#d7d6e1`, the same when visited; `#a8a2e0` with a soft `#937bbe` glow |
| Text; small text | `#container`; `.smalltext` | white; `#a8a2e0` |
| Buttons | `button`; hover | `#302970`, white text, 6px corners; `#15105b` |
| Quotes and the author pane | `blockquote`, `.post_author` | `#3e386a` |
| Board icons | `ficon/` | jack-o'-lantern faces in gold |

## 1. Decisions

1. **Midnight keeps its shape and takes BooBerry's colors** (the owner chose the gloss over BooBerry's flat shape,
   drafts C and D). Verdana and Courier, glossy two-tone head bands, section bars and buttons, square corners and
   lowercase buttons stay as Midnight draws them. Only the colors change. Weighed: the skin's own flat shape (6px
   corners, a sans face, sentence-case buttons), which is closer to the MFGG skin but makes a second flat, rounded theme
   beside Minimal Green, where the board look's tributes are 2000s skins.
2. **The name stays Midnight** and the key stays `midnight`, so a player who chose it keeps it. A purple night still
   reads as midnight, and the name is not a Halloween one.
3. **Not Halloween.** No pumpkin, tree, moon, Boo or brick is drawn. The page is a plain near-black with a violet cast
   (`#121018`), the banner a gloss from the skin's dusk purple to its table-foot purple, and the vignette stays
   Midnight's purple, which already matched.
4. **One warm accent, the jack-o'-lantern gold** (the owner: chosen over all lavender). The board icons' new-posts and
   hot marks are `#ffb400`, the skin's pumpkin gold. The focus ring and the head band's focus are a soft gold
   (`#ffe14a`), as Midnight's focus was gold before.
5. **Visited links are distinct.** The skin draws them the same as unvisited ones; the board keeps them apart with the
   skin's own `#c7d1fe` (its sub-forum link color).
6. **The head band's text keeps the skin's hard shadow** (`2px 2px 0 #000`). The section bar's shadow is dropped, since
   its text is the skin's lavender on navy, which reads without one.
7. **Fields are the table foot's purple** (`#1e1836`) with a `#6b6396` edge, not the skin's white, as the board's other
   dark themes draw them.

## 2. The palette

Set in full in `docs/research/2026-11-29-midnight-booberry/midnight-draft.css`. Its principal values:

| Piece | Tokens | Value |
|---|---|---|
| Page | `--kb-bg` | `#121018` |
| Rows | `--kb-row-1`, `--kb-row-2`, `--kb-row-3` | `#312852`, `#372d5b`, `#3e386a` |
| Cells, frame and rules | `--kb-grid`, `--kb-frame`, `--kb-rule` | `#000000`, `#000000`, `#9087b1` |
| Text | `--kb-fg`, `--kb-muted` | `#ffffff`, `#b9b4e6` |
| Head band | `--kb-head-bg` | a gloss from `#4d4777` through `#3b3561` and `#322c55` to `#2a2448` |
| Head text | `--kb-head-fg`/`--kb-head-shadow`/`--kb-head-focus` | `#d7d6e1`/`2px 2px 0 #000`/`#ffe14a` |
| Section bar | `--kb-bar-bg`/`--kb-bar-fg`/`--kb-bar-shadow` | a gloss from `#22264a` to `#10122a`/`#a8a2e0`/`none` |
| Banner and logo | `--kb-banner-bg`; `--kb-logo-fg`/`--kb-logo-shadow` | a gloss from `#4a4266` to `#1e1836`; `#ece6ff`/`0 0 8px #937bbe` |
| Boards bar | `--kb-nav-bg`/`--kb-nav-fg`/`--kb-nav-hover` | `#000000`/`#d7d6e1`/`#a8a2e0` |
| Links | `--kb-link`; `--kb-link-hover`; `--kb-link-visited` | `#d7d6e1`; `#a8a2e0`; `#c7d1fe` |
| Focus and selection | `--kb-focus`; `--kb-selection-bg`/`-fg` | `#ffe14a`; `#a8a2e0`/`#1e1836` |
| Buttons, both kinds | `--kb-button-bg`, `--kb-button-primary-bg`; hover | a gloss through the skin's `#302970`; through its `#15105b` |
| Button text | `--kb-button-fg`, `--kb-button-fg-shadow` | `#ffffff`, `0 1px 0 #000, 0 0 5px rgb(147 123 190 / 0.6)` |
| Fields | `--kb-input-bg`/`--kb-input-edge` | `#1e1836`/`#6b6396` |
| Board icons | `--kb-icon-ink`, `-back`, `-front`, `-new`, `-hot` | `#d7d6e1`, `#302970`, `#4a4180`, `#ffb400`, `#ffb400` |
| Badges | `--kb-badge-a`/`-fg`, `--kb-badge-b`/`-fg` | `#a8a2e0`/`#000000`, `#1e1836`/`#d7d6e1` |
| Miniature | `--kb-mini-bg`, `--kb-mini-rule` | `#1e1836`, `#9087b1` |

Unchanged from today: the fonts, the logo's size and tracking, square corners, the buttons' case, weight, tracking and
gloss shadow, the vignette, and the game's own pieces (orbs, the class colors, the badge font, the pips, the chips),
which keep the house theme's values as `tools/check-theme.mjs` requires.

## 3. The rules it touches

- **The layers.** Divided World's theme file alone. The engine is not changed and names no instance.
- **The masks.** A theme is a stylesheet the player chooses, stored with their preferences as today. Nothing here is
  computed from a private fact.
- **States.** None added.
- **Accessibility.** The draft holds the contrast floor in the one mode it is shown in (`web/contrast.test.tsx`).
- **The fiction and the log.** No words change. The theme's name is unchanged, so no copy names a new one.
- **Scale.** A stylesheet's cost does not grow with players, threads or Acts.

## 4. Open

- The skin's brick page and wood-grain head band are textures. Midnight draws neither. Either could be an SVG written
  into the theme, as Fan Site's ground is, if the owner wants one later.
