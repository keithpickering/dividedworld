Record, written 2026-12-13.

# Bar styles: the gel bar, the flat bar, and the bar's style as a theme's choice: design

A design session with the owner. It follows the group bars design (`docs/plans/2026-12-13-group-bars-design.md`), which
made every bar a pixel sprite in every theme, and reverses that design's section 5: the bar now has three styles and a
theme picks one. Its plan is `docs/plans/2026-12-13-bar-styles-plan.md`; its mockups are in
`docs/research/2026-12-13-bar-styles/`.

## The idea

The owner, the day after the pixel bars were built: "I think this works well on themes that already lean into this
pixel text style, but in others (namely the House theme, which most people will see initially) it clashes a little bit.
The 'default forum theme' that the banner depicts would not have really had such a style of member bar." And: "There
are things from this update worth keeping either way, such as standardizing the style of the 'ADMINISTRATOR' bar and the
portal test chamber-themed Personality Core bar."

What stands from the group bars design: the office title is a second bar of the same make under the group's (its
section 3), in the instance's colors; a group may have a picture in place of its plain face, and the Personality Cores
have the test chamber (section 4); the bar's words are real text; the pixel face, its font file and its fit check
(sections 2 and 6).

## 1. The style for the House

**Decided (the owner chose A, "a more refined version of what we had originally"):** the gel bar. The split gloss of
the House's buttons and bands in the group's color, a hairline edge in a dark shade of the color, corners rounded 3px,
and Verdana bold capitals in white, outlined one screen pixel wide in a darker shade of the color. A striped group's
stripe runs under the gloss. `01-styles.html` shows it beside the others.

Weighed: a pinstripe band like the House's table head (B), which needs light colors deepened until the gold and gray go
muddy; a gel pill with a colored disc and dark words (C), the most like the House's buttons, which loses the block of
color; a swatch and the word with no bar (D), the most like a default skin and the least of a game piece; yesterday's
hatch bar at one screen pixel to one with Verdana lettering (E), whose pixel picture clashes under smooth letters.

## 2. The style is the theme's

**Decided (the owner: "since both styles are decent, we should reverse yesterday's decision, keep the pixel bars for
themes that already use pixel fonts for buttons, and use the new gel ones for others. Member bar style becomes a theme
property"):** a theme names its bar style. A theme that names none has the gel bar.

**Decided (the owner chose A):** Blue Steel and Fan Site, the two themes whose buttons are lettered in Silkscreen, keep
the pixel bar. Weighed: Hot Debate as well (its buttons are Courier New, a monospace and not a pixel face); Fan Site
alone.

**Decided (the owner chose A):** there are three styles, each drawn whole by the engine and picked by name: `gel`,
`flat` and `pixel`. The flat bar is the gel bar with no gloss, no rounding and no shadow; Minimal Green picks it
(`02-themes.html`). Weighed: two styles, with Minimal Green wearing the gloss; two styles with the gel bar's gloss and
radius as theme tokens, which gives a theme the means to draw a bar that reads badly.

So: House, Midnight and Hot Debate are gel; Minimal Green is flat; Blue Steel and Fan Site are pixel.

A style is still a game piece drawn whole. A theme picks one of the three and changes nothing inside it: no theme sets
the bar's tokens, as the group bars design's section 5 held, and Divided World's test goes on holding that.

**How a theme says it (the session settled; a technical choice):** the instance names the style beside the theme's
stylesheet, `ThemeOption.bars`, the way it names a theme's banner art and toy. The engine marks it on the root,
`data-kb-bars`, only when it is not the gel bar, as it marks the mode and the motion, and the stylesheet draws the bar
from that mark. Weighed: a token in the theme's stylesheet read by a style container query, which not every browser
this must run in holds; a token for every part of the bar, which is the tunable bar the owner passed on.

## 3. The gel and flat bars, drawn

Both are 144 by 19 screen pixels: the pixel bar's width, so the columns built around a bar keep their size, and 3px
shorter than the pixel bar's 22. (The mockup the owner chose from drew the gel bar 148 wide; `02-themes.html` and
`03-smooth-cores.html` draw it at 144.)

- **Edge:** 1px, the group's color mixed 55% toward the bar's outline color (black).
- **Lettering:** the words in capitals, Verdana bold 10px (the stack `Verdana, Geneva, "DejaVu Sans", sans-serif`, the
  bar's own and no theme's), letter-spacing 0.09em, centered, in the bar's ink (white). The outline is the glyph's eight
  neighbors at 1px, in the group's color mixed 65% toward black.
- **Gel's ground:** top to bottom, the color mixed 38% toward white, the color mixed 8% toward white at 48%, the color at
  52%, the color mixed 20% toward black; a 1px highlight inside the top edge and a 1px shadow under the bar; corners 3px.
- **Flat's ground:** the color; square corners; no highlight and no shadow.
- **A striped group:** 45 degree bands 7px wide, the color and the color mixed 50% toward black; on the gel bar the
  gloss lies over them as a light-to-shade overlay.
- **An office's bar:** the same bar in the instance's color for the office, or the engine's gray.
- **More contrast and forced colors:** as the pixel bar: with more contrast the edge and outline are black and the
  stripe, the gloss and the picture go, leaving the color; in forced colors the system's colors carry the words.

The pixel bar is unchanged from what was built.

## 4. Pictures

**Decided (the owner chose A):** a group's picture is per style. The instance names a pixel picture (72 by 11, as now)
and a smooth picture (144 by 19) for a group, either or both. The pixel bar draws the pixel picture; the gel and flat
bars draw the smooth one, with the engine's edge, gloss (gel) and lettering over it. Where a group has no picture for
the style on the page, the bar is drawn in its color, striped where the group is striped.

The Personality Cores get a smooth test chamber, drafted by the session:
`docs/research/2026-12-13-bar-styles/personality-cores-smooth.svg`, shown in `03-smooth-cores.html`: white lab panels
with their seams, a blue portal at the left end and an orange one at the right. It is a draft the owner may redraw, and
it is recorded in the instance's license list as the pixel one is: machine-made, referring to Valve's Portal, which is
not licensed here. The owner has seen it drawn in CSS in the mockups, not yet this file on a postbit.

Weighed: the pixel picture scaled up under smooth letters (B); no picture on the gel bar (C).

## 5. A badge must fit both bars

The group bars design promised a bar never clips on a postbit, and held it with a measure of the pixel face. The gel
and flat bars letter the same words in a face the engine does not ship, so their measure is an estimate: each
capital's advance in DejaVu Sans Bold, the widest face in the stack, at 10px with the letter-spacing, against 140
pixels of room (144, less the edge and the outline each side). Words that fit the pixel bar and not this are a problem
`groupsProblems` reports. "Personality Core" measures 127. Fifteen O's fit the pixel bar (59 of 66) and not the gel bar
(142 of 140).

A player's machine may draw the words in a face wider than the estimate. The gel and flat bars end overlong words with
an ellipsis rather than cut a letter in half; the fit check is what keeps an instance from getting there.

## The layers

- **The engine** holds the three styles, the mark on the root, the smooth bar's measure and the fit check.
- **The instance** holds which style each theme has, and each group's pictures.
- **How the new content reaches the engine:** `ThemeOption.bars` on a theme of `InstanceUi.themes`, and
  `InstanceUi.bars.smooth` beside `InstanceUi.bars.art`. No table, function or setting changes, so there is one release.

## Ways out, and the masks

This adds no state a player, a character or a post can be put in. It computes nothing from a private fact: the bar's
style comes from the theme on the page, which is the viewer's own choice and is shown to nobody else, and the bar draws
a character's group and office, which are public (`characters_public`).

## Accessibility

The gel and flat bars' words are real text, read against their outline as the pixel bar's are: the outline is the
group's color mixed 65% toward black, so under white lettering it is no lighter than `#595959` whatever the color, 7 to
1. The capitals are 10px Verdana bold, about 7 screen pixels tall, 3 shorter than the pixel bar's. Neither bar grows
with the player's text size; see Open.

## Open

- **Text size.** The pixel bar is drawn on a grid and does not grow with the player's text size setting, and this
  design leaves the gel and flat bars the same fixed size beside it. They could grow (they are not on a grid), but the
  columns that hold a bar are sized to 144px. The owner has not been asked; it is a separate question from the style.
- **The smooth test chamber** is a draft, as the pixel one is.
- **The theme picker's miniature** does not draw a bar, so a theme's bar style is not previewed there.
