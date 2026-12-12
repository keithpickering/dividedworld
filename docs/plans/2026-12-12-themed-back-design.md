Record, written 2026-12-12.

# Back to the board wears the board's button: design

The glass menu bar's first control, Back to the board, is drawn today in the glass's own look: an outlined white box,
skewed like the tabs, with an ESC key cap before its words (`engine/ui/glass/MenuBar.tsx`, `engine/ui/glass/shell.css`).
It looks the same whichever board theme a player chose. This design draws it as the active board theme's Chrome button
(`engine/ui/button/BoardButton.tsx`, base.css's `.kb-button`), so the one control that leaves the glass is a piece of
the board the player is going back to.

The owner asked for it as a concept ("what if the Back to the board button took on the style of a button from the
active Board theme?"). A prototype was drawn at the bar's size and then at the board button's own size, across all six
of Divided World's themes, and the owner chose the board button's own size: "Boards own size looks perfect".

## 1. What was decided

**The face is the theme's ordinary Chrome button.** Back takes `kb-button` and every `--kb-button-*` token the active
theme sets: face, edge, ink, glow, font, letter case, tracking, radius, shadow, slant and hover. The theme's stylesheet
is the page's on glass pages as on the board (`applyAppearance`, `engine/ui/appearance.ts`), so nothing new carries it.
Weighed: the primary face, which reads as "the one action on this form" and is louder than a way out should be; and a
new accent family (`docs/plans/2026-12-06-button-accents.md`) for Back alone, which a theme would have to fill in before
it looked like anything. The ordinary face needs nothing from a theme.

**The board button's own size.** Its type is `--kb-size-small` and its height `1.9em`, as on the board, so Back's face is
smaller than the tabs beside it. Weighed and drawn: the bar's own size (52px tall, the bar's body type), which made a
board button look blown up. The owner chose the board's size.

**The link is the bar's target; the button is a face inside it.** Drawn first as the link itself, the small button
shortened the phone's Back row by 20px, which moved every phone page up under it, and shrank Back's target from a tab's
height to the button's. So the link keeps the bar's target (52px on the Main board's layout, 48px on the phone, as a tab)
and draws nothing of its own, and the board button is a `kb-button` span inside it. The press, the hover and the focus
ring are the link's, drawn on the face: a pointer anywhere on the target lights the face as a board button lights, and
the focus ring is drawn around the face, not the target. Weighed: the link as the button, which is simpler and moves the
phone's pages.

**The theme's slant, not the glass's.** Back no longer wears `kb-glass-skew`; a theme that slants its buttons
(`--kb-button-skew`) slants Back, and one that does not leaves it upright, as the board does.

**The glyph is the board's "boards" glyph.** Where a theme draws a glyph on its buttons (`--kb-button-glyph`), Back
shows `GLYPHS.boards` (Phosphor's squares-four) in the theme's disc. Where a theme draws none, Back has none. The glyph
is decoration: the link's name stays its words alone. On the phone the glyph is not drawn: Back is marked there by its
`‹` arrow, as before, and the glyph's room goes to the words.

**At large text the words wrap.** The old glass Back fit a phone at 200% text on one line in its condensed face; the
board button's face does not, so its words wrap within the face, which never grows past its row. With the glyph's room
given to them, the wrapped words are at least ten times their type size wide in each of the six themes (the glass's
layout rule, `e2e/glass-layout.ts`). The bar is 19px taller there than it was (169px against 150px).

**The ESC key cap stays, in the button's ink.** On the Main board's layout the cap still stands before the words, drawn
in the button's own ink at a size that sits inside the small button, so it reads on every theme's face. On the phone,
as before, the cap is hidden and the `‹` arrow shows.

**Where it stands.** The face stands in the middle of its target, level with the tabs. On the phone it keeps the left
of its own row, above the strip of tabs.

**Everything else about Back is unchanged.** Its words and name ("Back to the board"), Esc, its place in the tab order,
the place it returns to (`engine/ui/glass/back.ts`), its pending mark and the corner's spinner, and a modified click.

## 2. The rules it meets

- **Accessibility** (CLAUDE.md, "An accessible path costs what the obstacle costs": the forum meets the usual
  standards). The label's contrast on its face is already held for every theme by `engine/ui/contrast.ts`
  (`--kb-button-fg` on `--kb-button-bg`, and the hover pair). The target is the bar's, as tall as a tab (52px, 48px on the
  phone), wider than the face it holds. Forced colors draw it as any Chrome
  button (base.css's forced-colors rules). Focus is the page's ring.
- **The layers.** Engine only. The engine already owns `kb-button` and its glyphs; no instance's name is read.
- **The masks.** Nothing is read or sent.
- **Ways out.** No state is added; Back is the way out it was.

**The glass's own checks read the face as the board's.** The face is the board's drawing in the glass, as a card is:
`e2e/glass-text.ts` lists it with the board pieces the glass shows (`BOARD`), whose type and ground the board's rules and
axe hold, and `e2e/glass-rest.spec.ts` lists it with the drawn objects, whose own glow and shadow are theirs. The link
around it is the glass's control and is still read as one.

**A line under something sticky is not read against it.** The glass text check read a line wherever it lay, and so read
a line scrolled under the sticky menu bar, or under a dialog's sticky title row, against the bar's own pixels. On the
glass's dark bar that passed by chance; under a theme's light button it fails, and at large text the taller bar moved
where the windows landed. The check now passes over a line under anything that sticks and reads it in a window where it
is clear (as it already did for the HUD at the foot), and it moves the window by the band left clear between the bar and
the HUD, or under a dialog's title row, so every line has such a window.

## 3. What is open

- **Departures from the reference boards.** The glass boards (`docs/research/`) draw Back in the glass look, and the
  board match (`e2e/boards.spec.ts`) compares Back's box and type against them. Back's box is still the boards' (the target), and
  its lettering is the theme's by decision: each manifest holds Back's box and gives its type to
  `e2e/glass-back-face.spec.ts`, through one helper (`themedBack`, `e2e/board-moves.ts`).
- **The other Back to the board controls** (the glass's "This screen didn't load" page, `engine/ui/glass/Unavailable.tsx`;
  the settlement page and the welcome page) keep the glass look. Whether they follow is a later question for the owner.
