Record, written 2026-12-29.

# The warn thermometer, drawn like the member bars: design

A design session with the owner. It follows the bar styles design (`docs/plans/2026-12-13-bar-styles-design.md`), which
gave the member bar three styles and let a theme pick one, and changes the look of the warn meter the Mod Bots design
(`docs/plans/2026-11-06-mod-bots-design.md`, section 9) put in the postbit. Its plan is
`docs/plans/2026-12-29-warn-thermometer-plan.md`; its mockups are in `docs/research/2026-12-29-warn-thermometer/`.

## The idea

The owner: "Let's add a bit more styling to our warn thermometer - highlight, etc, closer styling to the member bars.
Maybe a pixel version for themes that use pixel member bars. Attaching some examples I created many years ago." The
examples were two sets the owner drew: a glossy one (empty, half, burst) and a pixel one (empty to full in quarters,
and burst with its red spilled).

## 1. The bar style picks the thermometer

A theme already names its member bar's style (`ThemeOption.bars`, marked on the root as `data-kb-bars`). The
thermometer reads the same mark, so a theme names nothing new and the two always match: gel for House, Midnight and Hot
Debate, flat for Minimal Green, pixel for Blue Steel and Fan Site. It is a game piece drawn whole, as the bar is, and no
theme sets anything inside it. The three tokens the old drawing read (`--kb-warn-fill`, `--kb-warn-tube`,
`--kb-warn-outline`), which no instance and no theme sets, go.

`01-styles.png` shows it in every theme beside today's.

## 2. The three, drawn

All are 144 by 26 screen pixels, the member bar's width (today's is 84 by 16).

- **Gel:** the owner's glossy set. A pale glass tube, a highlight on the bulb, a soft shadow under it, and a red with
  the gel bar's split gloss.
- **Flat:** the same shape with no gloss and no shadow, and a square end.
- **Pixel:** the owner's sprite, its colors, shading and spill, at 72 by 13 art pixels shown two screen pixels each, as
  the pixel bar is.

**Decided (the owner: "Slim looks good"):** the pixel one is the slim redraw, a 13 pixel bulb and a 7 pixel tube.
Weighed: the owner's own proportions with the tube made longer (a 17 pixel bulb, 34 screen pixels tall), which
outweighs the 22 pixel member bar over it.

**Ticks.** Four, at fifths of the bar: with the default bar of 10, one each 2 points, a minor breach. The owner's
sprites have three, at quarters, which on a bar of 10 fall between points. The owner saw this in the mockup and in
words, and raised nothing.

**The fill.** Today's red starts at the bulb's middle, so the first point is hidden behind the bulb. It now starts past
the bulb, and each point of a bar of 10 is the same step: 11.5px in gel and flat, five whole art pixels in pixel.

## 3. The burst

A full bar bans the character and empties the bar in the same step, so a full thermometer is never on the page: the
postbit says BANNED and the meter goes. The owner's burst thermometer had no moment.

**Decided (the owner: "Agreed A"):** the burst thermometer is shown while a ban from a full bar runs, with the words
"Warnings: full" in place of a number, and goes when that ban ends. A character banned by a card (Loser Leaves Town),
which leaves the warn bar alone, keeps its ordinary meter if it has points and shows none if it has not.

Weighed: the burst on any ban, which needs no server change and would say of a character with no warnings that its bar
filled; no burst.

**The session settled:** a ban from a full bar can be running while newer points land (a visit to a post made before
the ban files after it). Then the new bar's number is the truth, so the meter shows it and not the burst.

**What the page needs:** when the ban from the bar ends. `thread_page` carries `banned_until` for each character, and
gains `bar_full_until` beside it: the latest end of the character's running bans from a full bar (`ban_from_bar`,
`supabase/migrations/0507_play_bans.sql`), or null. Every ban's end is read by `ban_ends`, so an unban, a heart or an
appeal that ends the ban ends the burst with it. Only the thread page's postbits draw the meter; no other read changes.

## 4. How it is drawn

Two pictures and a width: the empty thermometer, and over it the red alone, cut at the fill's reach
(`02-technique.png`). So each style is three small SVG files (empty, full, burst), nine in all, and no picture is
drawn again for each number. The files are in `docs/research/2026-12-29-warn-thermometer/art/`, written by `draw.mjs`
there. Weighed: an inline SVG per meter, as today, which would put up to 150 paths in the page for each warned post,
three times over since the style is the stylesheet's to know.

**More contrast:** gel takes the flat pictures; flat and pixel stand. **Forced colors:** the pictures keep their
colors, and the words carry the number. **Text size:** the thermometer is a fixed size, as the member bar is.

## The layers

All of it is the engine's: the art, the component, the stylesheet, the read. The instance's part is the bar style each
theme already names. No interface is added and no setting changes shape, so there is one release: the read's new field
is an addition an older page ignores, and a newer page on an older database shows no burst.

## Ways out, and the masks

No state is added that a player, a character or a post can be put in. The burst shows a state that exists, a ban from
the bar, and ends when the ban does: by itself, by an unban, or by an appeal.

`bar_full_until` is computed from the ban Act, whose payload is public and already says which kind of ban it is. It
reads no owner. Where a veil hides a post's author, the postbit draws the stand-in, which has no meter, and the read
carries heads for shown authors only, as it does for `banned_until`.

## Accessibility

The words are the meter's accessible name, as today: "Warnings: 6/10", or "Warnings: full". The picture is hidden from
a screen reader and says nothing the words do not.

## Cost at a busy instance

`bar_full_until` is asked only for a character that is banned, and is the same one index probe on its bans that
`banned_until` is. The pictures are fetched once and cached, whatever the number of posts.

## The art's license

**Decided (the owner: "Yes, the sprite can be open source"):** the pixel pictures, drawn from the owner's own sprites,
are offered under the engine's terms, like the rest of `engine/`. The build's PR ticks the license box.

## Open

Nothing.
