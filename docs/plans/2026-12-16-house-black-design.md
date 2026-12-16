Record, written 2026-12-16.

# House in dark is the black skin, under the light version's bars: design

A design session with the owner, who looked at the House theme's two modes side by side: "the light version of the
house theme still looks a lot more authentic to the appearance of an old forum compared to the dark version. And the
banner is good, mainly because it's just the same one from the light version. I think the main problem is that on an
old forum like this, if you had a dark version, it would usually be either a really bold color with white text on
that, or just solid black, really close to it. This cool dark gray. It's maybe more of a 2010s thing." They asked for
options, and offered a start: "keeping the title bars from the light version would be a good start because that worked
with the banner." The plan is `docs/plans/2026-12-16-house-black-plan.md`. The board is
`docs/research/2026-12-16-house-dark/`: `index.html` shows four drafts beside today's dark and the light theme, each
the real board photographed by `shoot.mjs` with the draft's tokens from `options.mjs` laid over the theme. The House
theme this changes was last designed in `docs/plans/2026-12-05-house-sky-design.md`, whose decision 1 ("cool slate in
dark") this replaces; its light mode, its logo, its tagline and its shapes are unchanged.

Everything here is on the board, in the board's world (`docs/plans/2026-10-29-two-worlds-design.md`). No screen or flow
is added, and the game's own pieces keep their colors.

## 0. Where it starts

The House theme's dark mode is slate: a `#111418` page, rows at `#1d2229` and `#181c22`, and every bar a slate gloss
(the column heads, the section bars, the boards' bar, the pills). Only the masthead is sky, since 2026-12-11, when the
dark blocks stopped setting the banner's tokens and left them to the light block. That one sky band over a gray board
is the look the owner named: a dark mode as sites drew them ten years later, low in contrast and cool, where a 2003
board's dark skin was black or a loud color, with the same glossy bars as its light skin.

## 1. Decisions

1. **Dark is the black skin** (the owner, of draft B: "Agreed, B is the one"). A true black page; rows a step off black
   that still alternate; white words; the grid and the frame in the masthead's blue, so the tables read as black
   panels ruled in sky. Weighed on the board: today's slate with only the bars swapped (A, which still reads as the
   gray); a midnight-blue page with navy rows (C, the session's other recommendation); and the whole board in the
   masthead's blue with the light version's pale bars (D, the boldest, and close to Fan Site's royal-blue panels).
2. **The bars are the light version's, by leaving them unset** (the owner's start). The column heads, the boards' bar
   and the primary button are sky in both modes. The dark blocks stop setting those tokens, as they already do for the
   banner, so there is one value and nothing to keep in step. The engine's own dark block sets none of them, so the
   light block's values reach a dark page.
3. **The section bars and the pills are navy.** The section bars (the legend, "Users browsing", the reply box's head)
   are a navy gloss, darker than the column heads so the two still rank. The pills are navy gel with white lettering
   and the glyph disc they have today. The session's first navy was too light for white lettering (3.95:1 at its
   lightest stop); the values in the plan are the darker ones the contrast check passes, and the board's pictures show
   those.
4. **Links are a brighter sky, visited links lavender, small print a cool gray.** `#8ec4ff`, `#c3b4f5` and `#a9b1bd` on
   black.
5. **Nothing of slate is kept.** No second dark mode and no "House (slate)" theme: the owner's objection is to the
   look, and a theme nobody chose on purpose is one more to hold to every check.

## 2. What the code holds it to

- **Contrast.** `web/contrast.test.tsx` reads the theme in all four modes. The session laid the plan's values into
  `instances/divided-world/ui/theme.css`, with the bars' tokens removed from the dark blocks, and ran it: 17 of 17
  passed, and `tools/check-theme.mjs` and `tools/check-theme-preview.mjs` passed. The trial was reverted.
- **The picker's miniature** is read from the same file (`tools/theme-preview.mjs`), so it turns black with the theme.
  The first paint's splash reads the theme's file too (`web/vite.config.ts`, `fallbackTheme`).
- **One fixture names a slate value:** `tools/test-theme-preview.mjs` asserts the House dark preview's `--kb-bg` is
  `#111418`.

## 3. The layers

All instance: `instances/divided-world/ui/theme.css`, and the instance's own test of it. No engine file changes and no
interface is added; the engine already lets a theme's dark blocks leave a token to its light block.

## 4. The rules

- **Accessibility.** Every ground with words on it is held by the contrast check, as before. The masthead's name and
  tagline are unchanged.
- **Masks, ways out, releases.** Nothing here is computed from a private fact, no state is added, no migration and no
  setting changes shape. The theme's key is unchanged, so every account keeps the theme and the mode it chose.
- **Scale.** One stylesheet, a few hundred bytes smaller; nothing grows with players, threads or Acts.
- **Copy.** No player-facing string changes.

## Open

- **The glass's violet vignette on black.** It is unchanged (`--kb-vignette-*` in the dark blocks), and on a true black
  page it reads stronger than it did on slate. The board's pictures show it; the owner may tune it.
- **The group bars** ("MEMBER" under an avatar) keep the engine's gray gloss, as on every theme. On black they are the
  one gray thing left on a post.
- **The inputs.** The search and the composer are black fields edged in sky. A period black skin as often had white
  fields; the session kept them dark so a page at night has no white slab in it.
