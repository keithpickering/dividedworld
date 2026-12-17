Record, written 2026-12-12.

# The phone's HUD takes the tab, and the door loses its mark: design

The owner, on the front door on a phone: the mock HUD "looks a bit like an ad/install banner, easy to miss at a glance",
and that "might point to an overall weakness with the mobile HUD, in that it loses the interesting shape that
accommodates the orbs on wider screens." The session worked on the flat controls as PR #1646 builds them
(`docs/plans/2026-12-12-glass-flat-controls-design.md`), and settled each question on a prototype drawn on the real
page by overriding its styles. Four pictures are kept:

- `docs/mockups/2026-12-12-phone-hud-tab-directions.png`: today's phone HUD and three silhouettes, signed in and on the
  front door (A is this design).
- `docs/mockups/2026-12-12-phone-hud-tab-door-layouts.png`: three layouts for the phone's door under the tab (3 is
  this design, before its heading was centered).
- `docs/mockups/2026-12-12-phone-hud-tab-door.png`: the door as settled, on a phone and at a desk.
- `docs/mockups/2026-12-12-phone-hud-tab-hand-gap.png`: the fault the hand's sheet would show if it kept its place.

The pictures' spacing is rough and their tab is 30px tall. Where a picture and this text differ, the text is the design.

## 1. The world and the layers

The glass (`docs/plans/2026-10-29-two-worlds-design.md`). Everything is engine (`engine/ui/frame/`, `engine/ui/orbs/`)
except the door's line, which is Divided World's own text and reaches the engine through the interface it already
uses (`FrontDoorUi.prompt.line`, `engine/ui/types.ts`). No interface is added. The Board is not touched.

The Phone board of `docs/research/2026-10-29-two-worlds/` drew the phone's HUD as a plain band, and the glass-language
design kept it ("On a phone the HUD has no seam today, and still has none"). No reason was recorded for either beyond
what was there before. This design replaces that band; those records are left as written.

## 2. What was decided

### The silhouette (the owner: "Let's go with the center tab")

| | The phone's top edge | Weighed |
|---|---|---|
| **A. Center tab (chosen)** | The desk's raised tab and its seam, over the orbs, the page showing on both shoulders | One shape for both layouts. The tab, the seam and the door's sockets are already in the phone's markup, switched off. |
| B. Shoulder | One slope: an Aura plate rising from the left edge | A bigger gesture on a narrow screen, and a second shape to keep beside the desk's. |
| C. Orbs on the seam | A straight band with the orbs riding its edge | The least height. The door still reads as a banner, and the figure has no ground. |

### The phone's door (the owner: layout 3, with the heading centered)

1. Sockets added and nothing else moved: 220px of an 844px screen, with the full-width Register button, the most
   banner-like part, kept.
2. Register and Sign in on one row: 202px. The mark kept.
3. **One row, no mark, a larger centered heading (chosen).** The owner: "it needs the heading centered, like the
   subtitle. Left aligned looks off", and "we should have a full-width container with text-align:center cascading to
   both the heading and subtitle."

### The mark goes at every width (the owner)

"On mobile and desktop alike, the little `?` media image is not really adding much, since it's unclear to a new visitor
that this will be a space for their avatar and character name. Almost just looks like a genuinely missing image."

### The desk's plate without it (the owner: "Desk B is right")

- A. A larger heading, left-aligned: it wraps to two lines and the plate grows.
- **B. A larger heading, centered in the plate (chosen)**, then adjusted on the owner's notes: "the heading text is a
  touch large though compared to the subtitle, and the subtitle's right edge is a little close to its container's
  border."

### The door's line (the owner's words)

"Divided World: a forum and a fighting game all-in-one." in place of "Divided World: a kayfabe forum game where
everyone plays multiple characters." The owner: "May need to break it early if the second line is too short."

### The door's legend goes (the owner)

"Let's go ahead and axe the 'AURA' label, it's just noise in this context with the explanatory blurb already below the
orbs."

### The hand's sheet (the owner)

"Agreed the hand sheet should move down, and it has also been needing some bottom padding in general (currently the
vending machine button hits the border of the HUD)."

## 3. The phone's HUD, signed in

- **The tab.** The desk's tab at its own lengths, unscaled: 24px tall, 28px slopes, its top 20px wider than what it
  holds on each side (`TAB`, `SLOPE`, `TAB_OUT` in `Hud.tsx`). It holds the orbs' link: the orbs at the phone's 30px,
  the Aura figure, and the estimate where the wallet is within its cap. That group is as wide as what it holds and
  centered.
- **The ground and the seam.** The ground is cut to the tab (`kb-glass-hud-tab`), so the page shows on the two
  shoulders and a press there reaches the page, as at a desk. The seam is drawn along the same points with the desk's
  light, parked on the tab's middle. The band's top hairline goes; the seam is the edge.
- **The rows.** The tab's row first. Under it the controls keep today's row: the avatar, "Posting as" and the picker,
  the bell, Menu and Hand.
- **Past the cap.** The line a wallet past its cap shows ("+0.85 est. past the cap" and the way out) takes a row of
  its own under the controls, the window's width, so the tab only ever holds the orbs and the figures. The mark on the
  last orb stays. The orbs' link keeps the accessible name it has today, the way out included.
- **Too narrow for shoulders.** The tab's points follow the group and are not clamped. Where the group and its 20px
  each side leave less than a slope's width, part of a slope shows at the window's edge as a cut corner; where they
  leave nothing, the top edge is straight at the tab's height. Nothing is hidden to make room. At 390px with a full
  wallet each shoulder is about 30px of flat edge and a slope.
- **Larger text.** Past 100% text the controls already take two rows (the picker, then Menu, the bell and Hand). The
  tab's row stays first and the orbs' row is no longer the third. The tab's height is in the HUD's own pixels and does
  not grow; the row inside it does, and the band with it.
- **A card armed, a banned mask, a revealed class, the 380px rule for the avatar**: as now, one row lower.
- **What stands on the HUD** (toasts, captions, tips, the new-posts bar, the page's foot) stands on its measured
  height (`--kb-hud-measured`), which now includes the tab, so each stands above the tab's top, as at a desk.

## 4. The hand's sheet on the phone

- The sheet's ground comes down to the shoulder line (the HUD's top less the tab's 24px), so no strip of the page
  shows under it beside the tab.
- The tab stands in front of the sheet's foot: the sheet is cut along the tab's outline, from the same four points.
- What the sheet holds ends above the tab's top with room under it: the Vending Machine button's foot is at least the
  glass's medium space (`--kb-glass-space-m`) above the tab. Where the sheet draws no Vending Machine button, its last
  part keeps the same room.
- The sheet's top edge, its height rule (as tall as its parts, never taller than the room above the HUD less 48px) and
  its scroll are unchanged, measured from the tab's top.

## 5. The door

At every width:
- The mark (`.kb-hud-door-mark`) is not drawn, and its rules go.
- The legend over the empty sockets is not drawn. Signed in, the legend ("Aura", "Ghost = estimate until settlement")
  is unchanged.
- The heading and the line stand in one block that is as wide as its container and sets `text-align: center`, which
  both inherit. The line wraps balanced (`text-wrap: balance`), so a short last line is never left.

On the phone:
- The tab holds the six empty sockets, at 30px. "Earn reactions to fill your Aura and add effects to posts." stays
  off the phone, as now.
- Then the heading, larger than today's subhead step, and the line.
- Then Register and Sign in on one row, Register taking the room Sign in leaves; under them the note ("No invite? Ask
  someone who plays." or "Registration is closed for now."), centered. Where one button is drawn (registration
  closed), it takes the row.
- The sheet is about 194px at 390px, from 171px.

At a desk:
- The plate keeps its size. The heading is about 36px on one line, the line about 20px; both are set in the glass's
  type steps nearest those sizes, the heading no more than twice the line.
- The block keeps at least 24px clear of the plate's left and right edges, measured at the edge's nearest point (the
  plate is skewed).

## 6. The words

The line is the owner's. It passes `specs/player-copy.md`: it tells a visitor what the site is before they act, and
names nothing they would only see by doing. It is the glass speaking about the game, which may joke and never bluffs
(CLAUDE.md, "The fiction may lie; the log never does"). "A fighting game" is the game's own figure of speech for a
board where characters fight with cards over posts, the same register as the door's heading, "Who will you play?",
and makes no claim about a rule, a switch or what was done to anyone.

No other word changes. The persona's note under the thread is not touched.

## 7. The rules this touches

- **An accessible path.** Nothing here is a game obstacle. The HUD holds as the rest of the forum does: every control
  keeps its 44px target, its focus ring and its name. The seam and the sockets are decoration, hidden from a screen
  reader as now. The past-the-cap line is still read as part of the orbs' link. The heading's and the line's contrast
  is unchanged: same colors, same ground.
- **Reduced motion and the plain modes.** The seam on the phone is the desk's seam: parked, still, and drawn as the
  desk draws it in the high key and in forced colors.
- **No player is ever stuck.** No state is added.
- **A response never proves a private fact.** Nothing is sent, stored or computed from a private fact. The tab's
  points are measured from the caller's own HUD.
- **Scale.** The tab is one clip and one parked line on a bar that is already on every page; the measuring that sets
  its points already runs on the phone today.

## 8. Open

- The exact type steps for the phone's and the desk's heading are the build's to pick from the glass's steps, shown
  to the owner in the PR's pictures.
- At 320px the tab with a full wallet and an estimate leaves no shoulders. Whether that width should drop the
  estimate from the tab to keep them was not asked; this design keeps everything and lets the edge go straight.
