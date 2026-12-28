Record, written 2026-12-19.

# The phone HUD on the narrowest phones: design

A design session with the owner, for issue #2043. After #2019 (issues #2017 and #2018), the demo's longest mask name,
Pipewrench, broke mid-word in the phone HUD's Posting-as picker on phones narrower than 339px ("PIPEWRE / NCH" at
320px), with a card armed and without. The owner's starting idea: "We can probably remove some horizontal padding from
the buttons or shrink the avatar a bit at the smallest screen widths." The owner chose from pictures at 320, 339 and
360px, armed and not: `docs/plans/2026-12-19-hud-narrow-pictures/options.png` (main, A and B) and `chosen.png` (main
against the chosen fix, at 320 to 390px).

## 0. Where it starts

- **The row.** At 100% text the phone HUD's controls are one row of the bar's grid, `auto minmax(0, 1fr) auto`: the
  avatar (44px), the picker, and the buttons' cluster (`.kb-hud-side`: the bell, Menu and Hand), with an 8px (`xs`)
  gap between columns and 16px (`m`) padding at each side (`engine/ui/frame/frame.css`).
- **The cluster** is 200px: the bell and Menu each 60px, Hand 64px ("HAND 3"), and two 8px gaps. The armed state is
  Menu, a gap and the armed Hand's 8rem cap, 196px. The cluster is the wider of the two (the owner's answer on #2018).
- **What sets the bell's and Menu's width.** Each holds one 22px glyph and 8px of padding at each side, 38px. The
  60px is their least width (`min-width: 60px`), not their padding, so less padding alone would not narrow them.
- **The avatar** is not drawn below 386px (`@media (max-width: 385px)`; the owner's answer on #2018). Its column stays
  in the grid with no width, and its gap stays, so the picker starts 8px in from the bar's padding where nothing
  stands.
- **The name** steps down from 20px until its widest word fits, to a 16px floor, and below that wraps inside the word
  (`.kb-hud-picked`). At 16px Pipewrench needs a picker about 91px wide, the chevron's 16px included. At 320px the
  picker is 72px.

## 1. The bell and Menu are 48px at the least, on every phone

**Decided** (the owner, choosing A, then "Every phone width"). On the phone layout the bell's and Menu's least width is
48px, where it was 60. Hand keeps its 60px least. The three stay 48px tall, so the bell and Menu are 48 by 48, as
tall as a finger's target was already held to, and wider than the glass's 44px target
(`docs/plans/2026-12-03-glass-screens-plan.md`, `Tabs compact`). The rule from #2018 holds: the bell and Menu are one
width, one kind of box by one rule.

- At every phone width and text size: Alerts and Menu 48px each. Their focus rings, labels and glyphs are unchanged.
- At 100% text the cluster is 184px: the armed state (48 + 8 + 128) is now the wider one, against the default's 176
  (48 + 48 + 64 + 16), so Hand stands 72px wide in the default state. The picker gains 16px at every width.
- Past 100% text the cluster has its own row and Hand takes the rest of it, as before; Hand is 24px wider there.

## 2. Where the avatar is not drawn, the picker takes its column

**Decided** (part of A). Where the avatar is not drawn, the picker starts at the avatar's column, so the empty column's
8px gap goes to the picker. At 100% text and past it alike: the picker's start is the bar's content edge.

## 3. The avatar comes back at 372px

**Decided** (the owner, "Move it to 372px"). The 386px bound was set only because the cluster had grown 6px (#2018).
With the cluster at 184px the avatar fits down to 372px with Pipewrench whole and the same few pixels to spare: the
picker is 96px at 372px with the avatar and 96px at 320px without it. So the avatar is not drawn below 372px
(`@media (max-width: 371px)`), and is drawn from 372px up.

**What it gives**, read in the end-to-end build with the chosen CSS laid over main (this session's sweep): Pipewrench
is whole at every width from 320 to 440px, armed and not, its size never under 17.19px. The picker is at least 96px.

| width | main: picker | chosen: picker | avatar |
| --- | --- | --- | --- |
| 320 | 72 (breaks) | 96 | hidden |
| 339 | 91 | 115 | hidden |
| 360 | 112 | 136 | hidden |
| 371 | 123 | 147 | hidden |
| 372 | 124, no avatar | 96 | drawn |
| 385 | 137, no avatar | 109 | drawn |
| 390 | 98 | 114 | drawn |

## 4. Rejected

- **B: the buttons on a row of their own** below the avatar's bound, as past 100% text. The name gets the whole width,
  but the HUD is about 56px taller on the narrowest phones, which is reading room taken from the board.
- **A lower floor for the name.** At 320px Pipewrench would have to be about 12.5px.
- **A smaller avatar.** The avatar was already not drawn where the name broke, so shrinking it gains nothing there.
- **Less padding on Hand, or a lower armed cap.** Not needed: the 48px least width and the avatar's gap give the room,
  and the armed card's name keeps its 8rem.
- **Ellipsizing the name.** A mask's name is never cut (e2e/onboarding-polish.spec.ts).

## 5. The rules

- **Accessibility** (CLAUDE.md, "An accessible path costs what the obstacle costs"). The HUD's buttons are the forum's
  controls: their focus rings, labels (`aria-label` on the bell and Menu), keyboard order and contrast are unchanged.
  Each stays at least 48 by 48.
- **The layers.** All engine (`engine/ui/frame/frame.css`). No instance content is named.
- **The masks.** Nothing is sent or computed from a private fact.
- **Ways out.** No state is added.
- **The world.** The glass. No copy changes.

## 6. Open

None.
