Record, written 2026-12-05.

# House in sky and slate, with the coin in its masthead: design

A design session with the owner, who came back to the House logo they vetoed the same day: "I think the concept works;
my main issue is that the resulting implementation did not match the prototype/mockup closely enough, and it looked a
bit like a credit card company logo." They asked for logo variants in the manner of the period's default skins
(Invision Power Board, MyBB, phpBB, vBulletin), and added: "all of these default themes aren't really monochrome the
way ours is ... we may want to see what light mode looks like with some of the sky blue that is clearly so popular. Not
sure how that translates to dark mode - maybe cooler grays?" The plan is `docs/plans/2026-12-05-house-sky-plan.md`.
The boards are `docs/research/2026-12-05-house-logo/`: `house-logo.html` (round one, six logos on three palettes) and
`house-logo-coin.html` (round two, logo C with the coin), both written by `gen.mjs` beside them. The House theme this
changes was last designed in `docs/plans/2026-12-05-period-themes-design.md`.

Everything here is on the board, in the board's world (`docs/plans/2026-10-29-two-worlds-design.md`). No screen or flow
is added, and the game's own pieces keep their colors.

## 0. Where it starts

House is Factory (the period-themes design's decision 2) in black, white and grays, and its logo is the letterspaced
Courier wordmark again: the italic Verdana wordmark that design built was vetoed. Why it read as a card brand: a bold
italic sans set wide in one flat color on a plain band is how the card networks letter their names. The Factory sketch
escaped that through depth (a gradient fill, an edge, a swoosh), and the build kept only the italic, because the
engine's logo tokens draw a flat color, a shadow and an outline and nothing more, and because the sketch's face
(Trebuchet MS) is missing on many phones and Linux machines and fell back to Verdana.

## 1. Decisions

1. **The palette is sky in light and cool slate in dark** (the owner: "Blue masthead and Cool slate are the way to
   go"). Light: a saturated sky masthead with white lettering, the shape most period defaults had; navy gloss bars,
   pale rows, sky gel pills with a navy glyph disc. Dark: slate grays shifted a few degrees toward blue, with the sky
   kept as an accent in links, the logo's second word and the glyph discs. This replaces the period-themes design's
   "House stays black, white and grays" and the board-look design's grayscale House; the owner raised it ("The
   monochrome is a holdover from the super early days of the design"). Weighed: a pale sky masthead with navy
   lettering (round one's second column).
2. **The logo is C1** (the owner: "I like how it blends in with the default forum look while still clearly being our
   own mark"): the coin from the favicon and the card back (`docs/plans/2026-11-02-favicon-design.md`), drawn flat in
   the masthead's own colors with a gloss on its top half, a lit rim along its foot and a dark edge, beside the name in
   PT Sans, bold then regular, the second word lighter. Weighed in round one: the prototype drawn faithfully, gel
   letters, a stacked plate, extended caps with a rule (E, the owner's other pick), a repaired italic; and in round two
   the coin in its own white, violet and cyan (C2) and the coin with the globe's meridians (C3).
3. **The tagline reads "dw.gripe · message board"** (the owner: "it feels very standard, like it came that way and
   wasn't changed, which fits the theme"). It is the instance's tagline, so every theme shows it, each in its own
   lettering; House sets it in small bold tracked capitals.
4. **The logo's face ships unmodified** (the owner chose it among four). PT Sans's license reserves the name "PT Sans",
   so a subset trimmed for the web is a modified copy that may not carry the name. The instance bundles ParaType's own
   files from Google Fonts' repository, unchanged, as TrueType: about 450KB a weight, two weights. A browser fetches a
   face only when a page uses it, once, so a player on another theme never downloads them. Weighed: Google's own
   Latin subset (45KB, the reserved-name question taken on), a face with no reserved name (looks unlike the approved
   board), and the name drawn as SVG outlines (more engine work).

## 2. What the engine gains

- **A mark beside the masthead.** A theme may give `--kb-logo-mark`, an inline SVG as the theme's other art is, drawn
  to the left of the name and the tagline and spanning both, at `--kb-logo-mark-size` (and `-phone`), with
  `--kb-logo-mark-gap` after it. The default is no mark and no space, so the five other themes draw what they draw
  today. The mark is decoration: it is a pseudo-element, with no name for assistive tech; the name stays real text in
  the link it is today.
- **The tagline's own lettering.** `--kb-tagline-fg`, `-size`, `-weight`, `-case` and `-spacing`, whose defaults are
  today's muted small type. The tagline on the banner becomes a contrast pair at 4.5:1, which nothing held before.
- **A font in any of the web's formats.** A glass font's file may be `.woff2`, `.woff`, `.ttf` or `.otf`, and the face
  is declared in the format its extension names; today every face is declared WOFF2.

## 3. What the code holds a theme to

- **The masthead's ground is held on every stop.** The sketch's very light top-left corner would leave the white
  name under 3:1, so the built masthead runs from a middle sky to a deep one, and its pinstripes are opaque lines in a
  sky a step lighter than the ground under them (the period-themes design's section 3: no see-through paint where
  words stand).
- **The coin is flat paint.** It is not a ground, so the contrast check does not read it, but it is drawn as the
  theme's other art is: opaque fills, no filter and no opacity, written into the theme in each mode.

## 4. The layers

- **Engine:** the mark's and the tagline's tokens and their defaults, the masthead's grid, the tagline's pair, and
  the font's format from its extension.
- **Instance:** the House theme's three blocks, the coin drawn in sky and in slate, the two PT Sans files and their
  license entry, and the tagline's words.

## 5. The rules

- **Accessibility.** The name stays a real link with real text; the mark is hidden from assistive tech; every new
  ground with words on it is held by the contrast check; the tagline is held at 4.5:1. The tagline's capitals are a
  text-transform, so a screen reader reads the words as written.
- **Masks, ways out, releases.** Nothing here is computed from a private fact, no state is added, and no setting
  changes shape. The theme's key is unchanged, so every account keeps the theme it chose.
- **Scale.** One stylesheet and two font files, each fetched once and cached; nothing grows with players, threads or
  Acts.
- **Copy.** One player-facing string changes: the tagline gains "message board".

## Open

- Whether the favicon should take the coin's sky colors to match. The owner chose the coin's own colors for the tab in
  the favicon design; nothing here changes the favicon.
- The glass's violet vignette over the board's gutters, against a sky page. It is unchanged; the owner may tune it.
