Record, written 2026-12-05.

# Period themes, a skin of its own for each: design

A design session with the owner, who asked "to explore minor updates to the board themes to better match the 2003-2008
era": "We are relying heavily on the 'shiny metal gradient' look, which is right on some themes particularly for title
bars, but was not particularly common for Buttons - those were often images, made in Photoshop 7 etc., with all sorts
of fonts, effects, etc." and "the house ones ... just suffer from having no identity at all compared to the others."
The plan is `docs/plans/2026-12-05-period-themes-plan.md`. The boards are `docs/research/2026-12-04-period-themes/`:
`00-house.html` (three identities for the House theme) and `01-tributes.html` (the four tributes), each written by a
generator beside it. The themes this changes were designed in `docs/plans/2026-11-06-board-look-design.md`,
`docs/plans/2026-11-23-minimal-green-design.md` and `docs/plans/2026-11-29-midnight-booberry-design.md`.

Everything here is on the board, in the board's world (`docs/plans/2026-10-29-two-worlds-design.md`). No screen or flow
is added, no word a player reads changes, and the game's own pieces keep the house theme's colors on every theme.

## 0. Where it starts

Shot on main (bd136e1) from the in-memory build, a board and a thread under each theme. What the six themes share:

- **One logo.** Every banner is the same letterspaced Courier wordmark, recolored.
- **One button.** The same rectangle with a gloss midline and bold lowercase Verdana; only the colors change.
- **One icon set.** The folders are the same shapes on every theme, tinted.
- **Flat bars.** Only Fan Site's column heads carry a texture, and only Hot Debate has art in its banner.
- **House has nothing of its own.** It is grayscale by a recorded decision (color only on the game's pieces), so its
  identity has to come from shape and texture, and it has neither.

The owner's two samples, forums.mfgg.net under its Doomship Gloom and BooBerry skins (2026-12-04), are one board in
two skins. Each skin's identity is four pieces: a scene in the banner (airship decks; dead trees and a moon), a logo
lettered for that scene, a material on the bars (wood plank; streaked stone) and a ground behind the page.

## 1. Decisions

1. **Everything is drawn in CSS and SVG written into the theme** (the owner: "pixel art struggles a bit on modern
   displays ... the general vibe, design direction etc, with vectors to adapt to higher res displays, is a good goal to
   aim for"). No raster art and no lifted tileset. A theme stays a stylesheet of tokens that fetches nothing
   (`tools/check-theme.mjs`), so no new kind of art file is added. Weighed: original pixel art as small PNGs through a
   widened banner-art slot, and tilesets lifted from games as the period did, which the board look design had already
   turned down ("using no other product's art").
2. **House is Factory** (the owner: "A is the right direction"), the skin the software shipped with: pinstriped gloss
   bars with rounded top corners, gel-pill buttons with a round glyph disc, and an italic wordmark under a swoosh, in
   light and dark. The masthead is about a tenth lower than the first sketch and the glyphs are drawn shapes centered on
   their discs (the owner's two notes on the sketch). Weighed: Split, a day-and-night scene cracked down the middle with
   halftone bars and sticker buttons, which the session recommended; and Steel, brushed metal with riveted plate
   buttons. House stays black, white and grays.
3. **Each theme has its own shapes** (the owner, over shared shapes with only the materials changed, and over doing
   House alone). A theme sets its button's outline, its table's corners, its board icons and its logo's lettering as
   well as its colors.
4. **A theme is five pieces and no more** (the owner: "stop at those five pieces"): a banner scene, a logo, a material
   on the bars, a button shape, and board icons. The rank pips and the group bar stay shared, as the owner said of the
   group bar on 2026-11-23 ("normally the same between themes"). Weighed: per-theme rank pips and nav icons; and footer
   furniture (a "skin by" line, 88 by 31 buttons), which needs copy and is its own design.
5. **Every board button gets a glyph** (the owner, over glyphs on the two large buttons only, and none). The engine
   draws the glyphs once; a theme shows them on a disc, bare, or not at all.

## 2. The six themes

| Theme | Scene | Logo | Bars | Buttons | Board icons |
|---|---|---|---|---|---|
| House (Factory) | none; pinstripes and a swoosh | italic bold Verdana, the second word lighter | pinstriped gloss, rounded top corners | gel pills, a dark round disc | the folders it has |
| Blue Steel | none; a drafting grid | stencil lettering over an orange rule, the second word in steel gray | the fade from steel blue to pale, ribbed, the top left corner rounded | small bordered tablets, pixel lettering, an orange square chip | the folders, with an orange star for new posts |
| Midnight | dim stars, and two ridgelines along the foot | round lavender lettering with a glow | wood grain under the purple, 6px top corners | rounded, a gold disc | a gold star for new posts, a hollow one for none |
| Hot Debate | the fire it has | the one it has | the burning band it has | slanted coals lit from below, bare glyphs | a flame for new posts, a cold ember for none |
| Fan Site | a level strip of riveted blocks along the foot, the page's mushroom standing on it | chunky block lettering, red with a white edge | the grid of squares it has | beveled blocks with corner rivets, no glyph | the mushroom, lit gold for new posts and dim for none |
| Minimal Green | none | lowercase, in its own sans | as it has | as it has, no glyph | as it has |

The owner's notes on the tributes' sketch, each taken: Blue Steel loses the truss the first sketch drew ("the rest
carries it just fine"); Hot Debate keeps its logo and its band ("no need for the flames on the bars ... I also like the
existing ... logo"; that logo is set in Courier New, the heading face); Midnight's logo is outlined by a shadow, since a
stroke on that face overlaps where its shapes join; Fan Site's mushroom caps are full domes that overhang the face.

- **Midnight gains a scene.** The Midnight design's decision 3 ("No pumpkin, tree, moon, Boo or brick is drawn ... the
  banner a gloss") is replaced in part: the Halloween pieces stay out, and the banner takes stars and ridgelines and the
  bars the skin's wood grain. The owner saw this named on the sketch and raised no objection.
- **Minimal Green stays flat.** It is flat by its own design, so it takes logo lettering only. Its lettering was not
  drawn in this session; the build draws it for the owner's review.
- **Fan Site's blocks and mushroom are original drawings** in the theme's blue and gold. The level strip is the closest
  any theme comes to a particular game, and the owner was told so with the sketch.
- **Hot marks.** The thread list has four states (none, new, hot, new and hot). The sketches drew two. Each theme that
  draws its own icons draws all four, the hot ones with a flame mark of that theme's own.

## 3. What the code holds a theme to

Three things in the engine shape how the pieces are built.

- **A scene is a strip along the banner's foot, under the words.** The contrast check (`engine/ui/contrast.ts`) holds
  the logo and the focus ring against every color the banner's ground paints, so nothing bright may sit behind the
  name, the tagline, the address or the search box. Hot Debate's fire already works this way (`BannerArt`: the banner's
  foot is lowered so the words stand above the art). A scene is the same thing written into the theme: a token for the
  picture, one for its height and one for how far the foot is lowered. What sits behind the words is ground and is held
  as ground: Midnight's stars are dim enough that its logo keeps its contrast over them. The first sketch of the
  tributes drew scenes behind the words; `01-tributes.html` is redrawn with the strips.
- **No noise filter and no see-through paint where words stand.** The check reads every color an inline SVG paints
  and refuses an opacity, a style or anything else it cannot read, which a turbulence filter is. The sketches used one
  for wood grain and brushed metal. A material is drawn as explicit lines in flat colors, each of which the text on it
  is held against.
- **Lettering needs three font files.** Blue Steel's stencil (Saira Stencil One), Midnight's round face (Fredoka) and
  Fan Site's block face (Bungee) are under the SIL Open Font License, as Anton and Silkscreen are, and are bundled with
  the instance's fonts and named in its licenses file. House's wordmark is Verdana's own bold italic, the board's
  face, so it needs none.

## 4. The layers

- **Engine:** the new tokens and their defaults (which draw today's look), a board button component that every site
  uses in place of a hand-written class, the glyphs, the slot a theme's board icons are drawn in, the logo's words as
  parts a theme can letter apart, and the checks' new pairs. No engine file names a theme.
- **Instance:** the six theme files, the three font files and their license entries. Divided World's themes reach the
  engine as they do today, through `InstanceUi.themes` and each sheet's tokens.

## 5. The rules

- **Accessibility.** A button stays real text in a real button; its glyph is decoration, hidden from assistive tech.
  A folder's state is still said by hidden text. Under forced colors a theme's own board icons give way to the engine's
  folders, which take system colors. Every new ground with words on it is a pair in the contrast check. A slanted button
  keeps a target of at least 24px.
- **An effect fills the post, border to border.** The table-corner tokens round tables only. No box a post's words
  draw is rounded by them.
- **Masks, ways out, releases.** Nothing here is computed from a private fact, no state is added that a player, a
  character or a post can be put in, and no setting changes shape. A theme's key is unchanged, so every account keeps
  the theme it chose.
- **Scale.** A theme is one stylesheet, loaded once and cached; its size does not grow with players, threads or Acts.
  A dark-only theme sets every token three times, as it does today, so a scene's SVG is written three times in its
  file.

## Open

- Minimal Green's lowercase logo, drawn in the build for the owner's review.
- Each theme's hot mark, drawn in the build for the owner's review.
- Split and Steel are not built. Either could be a seventh theme later; that is its own design.
- Footer furniture and per-theme rank pips (decision 4) are not part of this design.
