Record, written 2026-12-13.

# Group bars: the 2007 hatch bar, its own pixel face, and the office title as a bar: design

A design session with the owner. It restyles the rank bar the member groups design built
(`docs/plans/2026-11-06-member-groups-design.md`, section 6) and replaces the staff office's chip (the staff roster
design's ADMINISTRATOR and MODERATOR) with a bar of the same make. Each section was decided one question at a time. Its
plan is `docs/plans/2026-12-13-group-bars-plan.md`; its mockups are in `docs/research/2026-12-13-group-bars/`.

## The idea

The owner: "Let's try to make our Group bars a bit more exciting, and in the process standardize the 'Administrator'
one." He attached five rank bars he drew in 2007 and 2008 (BANNED, COMPUTER, I'M NEW, MEMBER, OMNI): 88 by 15 pixel
images with a dark edge, a diagonal hatch in the group's color, and outlined pixel lettering in the face Bad Robot; one
(OMNI) carries a picture in place of the hatch. "A hatch is the regular style, but some can have background images."
They are references for the style, not suggestions for groups.

## 1. The size of an art pixel

**Decided (the owner chose A):** the bar is 88 by 15 art pixels shown at two screen pixels to one, 176 by 30. It has a
dark edge, a one-pixel bevel, and a diagonal hatch in the group's color. A punishment group's stripe becomes a wide
hazard stripe (`01-bars.html`).

Weighed: the art at one screen pixel to one at today's 160 by 18 (B), faithful to a 2007 monitor, whose 8px lettering is
too small to read today; today's bar and Verdana capitals with the gradient swapped for the hatch (C), which fits
everything and loses the pixel lettering.

## 2. The face

**Decided (the owner chose A):** the bar gets a pixel face of its own, drawn for the engine: capitals seven pixels tall
and four wide (M, V and W five; T, Y and 1 three; I one), the digits, a space and `' . - ! ?`, with one pixel between
letters and corners clipped, in the spirit of the 2007 bars and not a copy of Bad Robot (`02-face.html`; V and W as
redrawn in `03-cores.html`). The glyphs are `docs/research/2026-12-13-group-bars/bar-face-glyphs.json`. It is built
into a real font file, so the badge stays real text and a screen reader reads "Regular". The lettering is white with a
black outline one art pixel wide; neighboring letters' outlines merge into one band, as on the 2007 bars.

The session found no terms under which this repository could ship Bad Robot: the fonts of that name it found are free
for personal use only or ask a fee, and none allows redistribution. It read search listings, not license files, and
could not tell which font the owner used in 2007.

A badge must fit: the bar's lettering has 82 art pixels of room (88, less the edge, the bevel and the outline on each
side). "Personality Core", the longest today, is 72. An instance's bar words (a group's badge, or its name where it has
no badge) that are wider, or that use a character the face lacks, are a problem `groupsProblems` reports, so a bar never
clips on a postbit.

Weighed: Silkscreen (B), already bundled, too wide for the longest badges at this size; Bad Robot itself (C), only if
the owner could point to its file and terms.

## 3. The office title

**Decided (the owner chose A):** ADMINISTRATOR and MODERATOR are a second bar under the group's, drawn by the same
component; the reversed-ink chip goes. The Boss shows PERSONALITY CORE over ADMINISTRATOR, a Mod Bot PERSONALITY CORE
over MODERATOR. The office's words are real text, "Administrator" and "Moderator", capitalized by the face.

**Decided (the owner chose A):** Divided World's Administrator bar is red, `#b3261e`, and its Moderator bar green,
`#2e7d4f`: the convention of the boards this imitates.

The session settled, and the owner confirmed with the whole design: the two bars stack on the desktop postbit, the phone
postbit and the profile alike. On a phone a staff postbit is about 30px taller, and the avatar beside it grows with the
column as the mobile postbit design has it.

Weighed: the office replacing the group's bar (B), which leaves "Personality Core" only on the profile; the chip kept
and restyled (C), a second piece to keep in step. For the colors: one dark slate for both (B); red and blue (C), whose
blue sits close to the Regulars bar.

## 4. Pictures

**Decided (the owner chose A):** a group's bar is the hatch by default, the stripe for a striped group, or an 88 by 15
image the instance names for the group, which replaces the hatch. The edge and the lettering stay the engine's on every
face, so a badge reads on any picture. Art wins over the stripe where a group has both.

Weighed: a closed list of patterns and no images (B), with nothing to license and no OMNI-style bar; any image with its
lettering baked in (C), where the badge stops being text.

**Decided (the owner chose A, and "consider leaning into the Portal motif"):** one picture now, for Personality Cores,
drafted by the session. **The owner chose the test chamber** (`03-cores.html`, A): white lab panels with their seams, and
a portal seen edge-on at each end, blue on the left and orange on the right. The file is
`docs/research/2026-12-13-group-bars/personality-cores.png`. It is a draft the owner may redraw or replace. It is
recorded in the instance's license list as machine-made and as referring to Valve's Portal, which is not licensed here.

Weighed: no picture now, with a test image only; pictures for the two favors as well. For the picture: the two portals'
glow dithered in from each end (B), which reads as blue and orange more than as Portal once the lettering covers the
middle; a core's shell with its eye's gold light (C), mostly hidden behind the letters.

## 5. Themes

**Decided (the owner chose A):** the bar is a game piece whole. Its edge, bevel, hatch, face, outline and size are the
same in every theme, as the group's color already is. No theme overrode any of the eight `--kb-group-bar-*` tokens. The
six that shape the bar (width, height, radius, edge, font, gloss) go. The ink and the outline's color stay as two names
in `engine/ui/tokens.css`, because the engine's screens name no color (`tools/check-ui-tokens.mjs`); they are the
engine's plain defaults, white and black, and Divided World's theme test holds that none of its themes sets them.

Weighed: a theme changing the ink and outline (B); the shape tokens kept (C), under which pixel art drawn to a grid blurs
at any size but its own.

## The layers

- **The engine** holds the bar (its edge, bevel, hatch and stripe), the face and its font file, the fit check, and the
  office bar with the two offices' words.
- **The instance** holds each group's color and stripe, as now (`Instance.groups`, `group_kinds`), and newly the offices'
  colors and the groups' pictures.
- **How the new content reaches the engine:** `InstanceUi.bars`, `{ offices?, art? }`, the way pip images reach the
  postbit. No table, function or setting changes, so there is one release.

## Ways out, and the masks

This adds no state a player, a character or a post can be put in. It computes nothing from a private fact: a character's
group and its office are public (`characters_public`), and the bar draws only those.

## Accessibility

The bar's words are real text. The lettering is white with a solid black outline one art pixel (two screen pixels) wide
on every side of every stroke, on any face, so it is read against the outline (21:1) and no longer against the group's
color; `engine/ui/postbit/group-bar-face.ts`, which measured the old lettering on the old gradient, goes with the
gradient. The face is capitals only, seven art pixels (14 screen pixels) tall.

## Open

- Pictures for other groups: the owner's to add when he likes.
- The Personality Cores picture is a draft; the owner may redraw it.

## 6. After the build: a smaller bar (amended 2026-12-13)

The owner, on the build (PR #1661), with a phone screenshot of the front door's sample thread: "I think these turned out
a touch large. At 2x the text is larger than any of the surrounding text (username, etc)." The built bar's capitals are
14 screen pixels tall; the name's are about 11.

**Decided (the owner chose A):** the bar keeps its grid of two screen pixels to one art pixel and gets a smaller face and
a smaller bar. The face is five pixels tall and three wide (M and W five; N four; I one), with the same 42 characters,
`docs/research/2026-12-13-group-bars/bar-face-small-glyphs.json`. The bar is 72 by 11 art pixels, 144 by 22 on screen,
with capitals 10 screen pixels tall, just under the name's. It replaces the seven-pixel face and the 88 by 15 bar
everywhere; the engine holds one face. The lettering has 66 art pixels of room; "Personality Core" is 61. Every art
pixel is still a whole number of screen pixels, so the bar stays crisp on any screen. The mockup is `04-smaller.html`.

The session told the owner the cost: at five pixels tall the black outline is as heavy as the strokes, so the lettering
reads as white on a black band more than as outlined letters.

The Personality Cores picture is redrawn to 72 by 11, the same test chamber
(`docs/research/2026-12-13-group-bars/personality-cores-small.png`, shown in `05-small-cores.html`). The owner has not
seen it on a postbit before the build; it is a draft, as the first was.

Weighed: the built bar at one and a half screen pixels to one (B), which keeps the approved face and is crisp only where
a screen has exactly two device pixels to one; the built bar at one to one (C), capitals 7 screen pixels tall, which the
owner passed on in section 1.

Sections 1, 2 and 4 stand except for these numbers: where they say 88 by 15, 176 by 30, seven pixels tall, four wide, 82
pixels of room and 72 for "Personality Core", the bar is as this section says.
