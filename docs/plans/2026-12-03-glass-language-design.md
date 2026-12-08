# The glass's design language

Record, written 2026-12-03. The design session with the owner that followed a critique of the glass's design language.
It covers two steps: the glass's missing token tiers and the check that holds them (step 1), and a new look for the
glass (step 2). Its plans are `docs/plans/2026-12-03-glass-scales-plan.md` (step 1),
`docs/plans/2026-12-03-glass-look-plan.md` (step 2a) and `docs/plans/2026-12-03-glass-screens-plan.md` (step 2b). Each
decision below was asked one at a time and answered by the owner, except where a section says it is the session's own
choice; the owner read the list of those choices and answered "Your list looks right".

The look's reference board is `docs/research/2026-12-03-glass-language/glass-look.html`. It amends section 2 of
`docs/plans/2026-10-29-two-worlds-design.md` and the boards of `docs/research/2026-10-29-two-worlds/` where they
disagree with it (§14).

## 1. What was found

The critique read the glass as it is drawn in 35 board stories and as it is written in 67 stylesheets (about 9,700
declarations). Two things make it read as hastily made, and neither is the wrestling-HUD idea behind it.

- **Glow is everywhere.** A soft colored shadow sits on the menu bar, on every page title, on every primary button
  and on every selected tab, on 21 of the 22 screens read. The violet a visitor sees first is the smoke's, and the
  bloom is the title's and the bar's. The owner's words: glowy purple "is a tell of a hastily vibe-coded design ...
  we unfortunately can't fight people's first impressions".
- **The scales are missing.** 123 distinct rendered type styles. 181 of 202 `letter-spacing` declarations are pixel
  literals at 19 values; every `font-weight` and almost every `line-height` is a literal. 22px is the most-used text
  size with no token. 59% of paddings are off a 4px grid. 106 distinct `box-shadow` values in 147 declarations. The
  neon color is mixed at 18 different strengths. 12 chamfers bypass the chamfer tokens. Page titles are drawn at
  112, 96 and 78px. The focus ring is restated in 46 files.

The code survey for the plans added:

- **No shared tabs part.** Sixteen tab or tab-like rows, most of them `GlassButton`s switched between `secondary` and
  `primary`, so "selected" is the primary fill and its 30px glow (`engine/ui/glass/parts.css`).
- **Three class chips** that draw the same thing (`ClassChip.tsx`, and local copies in `Rankings.tsx` and
  `Season.tsx`), four "label and value" row patterns, and about twenty screens that style a button of their own.
- **The contrast guard models smoke as flat layers.** `tools/check-glass-contrast.mjs` composites each recipe's layer
  colors at their opacities over the ground and takes that as the worst pixel; a layer's noise is not in the math.
- **No picture of any screen is compared by a machine.** The board stories are checked for layout, text contrast,
  hover and accessibility, never by pixels.

## 2. What the owner decided

In order, each quoted or summarized from the owner's answer.

1. **Violet is paint, not light.** The house color stays; it stops glowing.
2. **Scales and the check first**, then the look, then everything else in order. Nothing is off-limits. The HUD, the
   Vending Machine and the postcards "are generally successful as-is, so there should be no compulsion to change them
   for the sake of change itself".
3. **The look**, over five rounds of a mock. Flat plates were "the right direction" but "2015"; bevels and gloss on
   everything were "2010 ... Photoshop layer styles", "We have given *every* element depth"; flat with brighter fog was
   "an overcorrection again" and its clouds "Filter -> Render -> Clouds". The brief that settled it: "We don't need to
   avoid skeuomorphism altogether, we need to suggest a glassy material in a more savvy way. When people see a AAA
   game studio menu they don't think 'CSS styles'; they enter into a new world." The glass sets itself against the
   2003 board by anachronism: "2003 forum is the far end of the Classic Internet spectrum, Glass is the far end of the
   Modern Video Game spectrum." The round that answered it (one light, §3) was "good! Remaining feedback is much more
   minor."
4. **The title's slab** was "almost too distinct from the more teal color of the background around it"; it became
   thinner glass that the air tints (§3).
5. **One seam** for the menu bar and the HUD: "One · lit, parked on the aura tab" (§7).
6. **Tabs carry the pane's edge**, so they keep their parallelogram against the air.
7. **The air drifts**: "Drift everywhere is good" (§4).
8. **Cyan fill is for the pointer and the keys only.** Strict "can work, but Primary Button needs to lose its default
   'lit' look, otherwise it quickly flashes between lit/unlit ... If 'lit' is reserved for hover/focus/active, and the
   difference between primary/secondary is just the border, that might work" (§8).
9. **Step 1 converts what survives the look**: "A, what survives" (§10).
10. **Chrome converts, drawn objects do not**: "Agree with A" (§11). The type roles and the spacing scale were shown
    with it and drew no objection.
11. **Two plans now, the third later**: "A is fine" (§15).
12. **The Lens and the reaction picker get the light.** "Accessing these is sort of 'half-entering' the Glass menu,
    and I feel the light effects would be welcome in these cases." Only the HUD's bar is parked (§6).
13. **Step 2b's plan now**: "Let's open a PR, merge and continue to 2b's plan." It is written the same day, against
    the parts as step 2a's plan names them (§15).
14. **Ambient glow goes, earned glow stays.** Step 2b's survey found that the HUD, the Vending Machine and the
    Settlement, which the owner had called successful as they are, hold much of the glow the look removes. Asked with
    a picture of the HUD with and without its glows, the owner chose "Ambient goes, earned stays": a halo that is
    only atmosphere goes everywhere, those screens included, and their layout, colors and shapes are untouched; the
    one bloom is also drawn on what was just earned, the Settlement's new rank, new pip and Turn, in gold (§8).
15. **The five readings of that answer stand**: "Agree with your 5 readings." A spend stays a Salty fill at rest; gold
    follows cyan's model; the Vending Machine's title stays its own; a light that marked a state becomes paint, and
    the HUD's recast flare loses its glow; Settings gains a side column of links to its sections, not separate views.
16. **The title's slab is thinner, edged, and hangs from the bar; the slash goes.** On 2026-12-04, before step 2a
    was built, the owner asked for "a subtler/glassier take on the H1 background": it "gains a glassy border, loses
    some opacity, loses the `:after`, sticks directly to the bottom of the navbar instead of with padding between."
    The reference board keeps the lockup as first drawn ("leave the board as drawn"); §3 and step 2a's plan say what
    is built.
17. **A New Character slot is glass too.** The same day: it "could use the blurred backdrop-filter ... so it gets a
    bit of that glass look too instead of just a floating outline above the background haze." At rest it stands on
    the frosted face a resting control has, under its dashed gold border (step 2b's plan, Task 3).

## 3. The look

One light acts on a few surfaces. Material is spent on containers and never on the items inside them. That is the
whole rule, and it is what separates this from the round the owner called layer styles.

- **The air.** A near-black ground under haze in two depths, a soft far layer and a sharp near layer, lit from two
  places: a cool blue horizon behind the menu bar and a house-violet wash off the floor. It is dim. The middle of the
  screen, where the content stands, is the darkest part.
- **Glass.** The menu bar, the title's slab, tabs, buttons and a screen's panes are frosted: they blur and dim the air
  behind them and tint it. A pane has a one-pixel edge, paler at the top, violet at the foot, and a chamfered corner
  with the edge drawn along the cut.
- **The light.** A pane's edge and face brighten near the pointer. Nothing else on a pane has depth: rows, tags,
  medals and numbers are flat paint.
- **The seam.** The line under the menu bar and along the HUD's top edge is a thin pale core that is lit along its
  length: dim steel at the ends, pale cyan at a hot spot, with bloom at the hot spot only.
- **The title lockup.** The page title leans, white, on a thin slab of indigo-to-violet glass that hangs from the menu
  bar's seam with no gap, bleeds off the left edge, and has a pale edge along its side and its foot. Nothing ends it
  but that edge: the cyan slash of the reference board is not built (§2, item 16). A fact strip may hang under it
  ("Day 12 of 30 · settles at 08:00 UTC").
- **Cyan.** Ink and a bar for the current thing, a border for the primary action, a fill only under the pointer or
  the keys (§8).
- **Bloom.** Drawn in three places and nowhere else: under the lit control, at a seam's hot spot, and behind what a
  player was just given, in gold. Every other halo goes.

Kept from the glass as it shipped: violet and cyan, the smoke as an idea, the skew, the chamfer, the seam, Anton and
Barlow Condensed, and the meanings of cyan, gold and Salty pink.

Weighed and left out: the 3D tilt on hover from the owner's old mockups (a second effect on the same gesture as the
light); a noise overlay blended over the whole screen (a build guard forbids blend modes, §4); spotlights and beams
(they drew the eye off the content).

## 4. How the air is built

The owner chose drift over a shader running every frame. The mock's live version curls and changes shape; drift slides
the same haze under fixed lights at about the cost of today's smoke, which matters because the HUD's strip is on screen
the whole time someone reads the board.

The rest of this section is the session's own choice.

**The field keeps its architecture.** `engine/ui/glass/field.ts` still rasterizes each layer once to an image,
`Smoke.tsx` still draws each layer as an element masked by that image and colored by its recipe, every window still
shows the same air in the same place, and the layers still slide by a composited transform on one clock. What changes
is what a layer is and how it is drawn.

- **A layer is haze, drawn by a fragment shader.** `rasterize` draws a layer on a WebGL canvas and keeps it as a PNG
  mask, in place of the SVG of `feTurbulence`. The shader is the mock's (`glass-look.html`): value noise summed in
  octaves; a `soft` layer is that noise at a low frequency through a smooth step; a `sharp` layer is the noise warped
  by itself twice, through a smooth step and a power, with relief (the difference of two samples a short step apart,
  toward the layer's light). A fine dither is added to the alpha, which is what the mock's grain was for.
- **A layer is lit from the top or from the floor.** Its alpha is its density times its light's vertical profile, plus
  a base term, the glow where the air is clear. The drift is horizontal, so everything that depends on height is
  drawn into the image once and stays true as it slides.
- **The top light has a place across the screen.** Its falloff to the left and right is a static mask on the element
  that holds the top layers, so the haze slides through a light that stays put. The floor light spans the width and
  needs none. Below 600px the top light spans the width too.
- **Four layers**, as today's limit allows: top soft, top sharp, floor soft, floor sharp; three below 600px. A recipe
  still gives each layer one color and one opacity, so the smoke setting (Full, Low at a third, Off), reduced motion (no
  drift), the narrow layers below 600px, the fade between surfaces and high contrast all work as they do now.
- **A layer's alpha is capped.** The shader's last line clamps to the layer's `max`, and the contrast guard reads the
  cap: a layer's worst alpha is its recipe opacity times its `max`. The guard still assumes every layer peaks at one
  point, which is now more cautious than true (the top and floor layers peak in different places), and that is
  accepted.
- **Without WebGL** the layers are not drawn and the opaque ground shows, exactly as today when a raster cannot be
  made. The page is legible on the ground alone.
- **The email's smoke** is baked from the same field (`tools/make-mail-assets.mjs` draws in Chromium with the engine's
  own drawing of a layer), so it follows, and its images are baked again in the same change.

Left out of the air, from the mock: the pointer's glow in the haze, the dust motes, and a small cyan light at the lower
left. Drift cannot animate the first two, and the third was decoration. The violet spill the mock's shader put around
the title's slab becomes a soft violet backing drawn by the lockup itself.

Weighed and rejected: a live shader on glass pages with still windows on the board (two renderers that must agree at
every crossing); keeping `feTurbulence` for the soft layers (two ways to draw a layer); a prepared image of smoke
(rejected in the two-worlds design, and still: it cannot reflow to a phone or be read by the guard).

## 5. Panes and the contrast guard

Session's own choice, from what the guards hold today.

A pane's fill is translucent (the mock's is 44%), and it dims what is behind it with `backdrop-filter`. Today a panel
counts as a calm only at the calm's opacity or more (`e2e/glass-text.ts`), so the guards would read text on a pane as
text on bare smoke. So the pane becomes a thing the guards know.

- **A pane's backdrop is the air and nothing else.** A pane stands on a glass page's smoke, or on a window of the
  field of its own over an opaque ground, as every overlay's and float's frame and the HUD have today. The menu bar is
  sticky and the page scrolls under it, so it keeps its opaque ground and takes such a window. Nothing a player reads
  passes under a pane, so what the guards assume is behind one is all that can be.
- **Four kinds**, a closed list the engine names: a pane, the menu bar, the title's slab, and a resting control.
- **What a pane is, in numbers.** The instance's `glass.json` gives the pane's fill, the fill it falls back to, how
  much it dims its backdrop, how much it blurs, and the light's highlight. The fills, the edge's three strengths and
  the highlight are tokens in both keys.
- **The worst pixel under a pane** is the highlight over the fill over the dimmed worst pixel of the surface's smoke.
  `tools/check-glass-contrast.mjs` computes it for every surface and holds body text to 4.5:1 and large text to 3:1
  against it. It computes a second one with the fallback fill and no dimming, and holds the same ratios, because:
- **Where the browser cannot blur**, a pane draws the fallback fill, which is at least as opaque as the calm. The page
  is marked for it once, so a test can ask for the fallback.
- **In high contrast** a pane is the opaque ground with a plain edge, as panels are today, and the light is off.
- **In forced colors** a pane keeps today's rule: system colors, edge in `CanvasText` on `Canvas`.
- **The rendered check** (`e2e/glass-text.spec.ts`) learns that text inside a pane is judged against the pane's
  ceiling, and still measures the brightest real pixel under each line.
- **The chamfer's edge** is drawn on the cut, as the chamfer guard requires. Today's cut draws the panel over an
  element in the edge's color, which only works when the panel is opaque. A pane's edge is a frame of its own, clipped
  to the ring between the cut and the cut one border in, over a face clipped by the cut. Both live in
  `engine/ui/glass/base.css`, the one file the chamfer guard exempts.

Text that stands on the bare air (a lede, a prompt legend, a link under a side nav) keeps its calm, unchanged.

## 6. The light

- **Where it is live.** On every glass surface the player has opened: a glass page, an overlay, a float (the Lens,
  the reaction picker, the Turn dialog, the play form) and the hand's drawer. The owner asked for the Lens and the
  picker by name; the rule that gives them it is that only the HUD's bar is parked, because it is on screen while the
  board is being read.
- **What it touches.** A pane's highlight and edge, the lit control (§8), and the hot spot of a seam on a live surface.
- **Where it rests.** With no pointer on the page (touch, the keys, a pointer that has left the window) it rests at a
  place each surface's styles name, up and to the right. Under reduced motion, the device's or the player's, it is
  parked there and does not follow.
- **How (session's own choice).** One module holds the pointer's place and one animation frame loop, running only
  while a live surface is mounted and the pointer has moved. It writes two custom properties, the light's place in
  that element's own box, on each registered pane and on the one lit control. It writes on those elements and never on
  the root: a property changed on the root restyles every element under it on every frame.

## 7. The seam

One part, `Seam`, draws the line for the menu bar and for the HUD's top edge. It is the HUD's seam in form (a thin core
that follows a polyline, so it runs up and over the aura tab) and the owner's old mockup's bar in lighting (bright where
the light is, dim at the ends). The even cyan glow along today's HUD seam and under today's menu bar goes; bloom is
drawn at the hot spot alone.

- On the menu bar the hot spot follows the light, and rests under the current page's tab.
- On the HUD it is parked on the aura tab's middle.
- On a phone the HUD has no seam today, and still has none.

## 8. What cyan means

Four states, each drawn one way everywhere.

| State | What it is | How it is drawn |
|---|---|---|
| Current | The page you are on, the selected tab, the selected character | Cyan ink, and a cyan bar (a tab's lower edge, a side tab's left edge) or frame (a card) |
| Primary | A screen's main action, at rest | A cyan border, heavier than a secondary's pale edge, and cyan ink |
| Lit | What the next press does: the control under the pointer or the keys, and a control being pressed | Cyan fill, dark ink, the light's highlight on the fill, one soft bloom under it |
| Yours | Your own character in a list | The tag, as today |

- **Nothing is lit at rest.** The owner's condition for the strict model. A primary and a secondary differ by the
  border and the ink alone, so nothing changes elsewhere when the pointer crosses the page.
- **A resting control is a label on a frosted face** with the pane's thin edge. That edge is under 3:1 against the
  air, which the build holds a secondary button's outline to today; §17 asks the owner about it.
- **A thing with art lights its name plate**, never the picture: a character's card, a pack, a slot.
- **The focus ring stays.** The 3px white outline is drawn on a focused control as today, with the fill.
- **Selected is never a fill.** Every tab row that marks its selection with the primary button's fill and glow moves
  to cyan ink and a bar.
- **Gold and Salty pink keep their meanings** and their own lit forms (a New Character slot lights gold). Step 2b's
  plan reads this as: gold follows cyan's model, a border and ink at rest and a fill when lit; a spend (the HUD's
  Hand, the Vending Machine's Buy and Your Hand, the play form's Play) stays a Salty fill at rest, since Salty's fill
  says the press costs, and brightens when lit. The session's reading, which the owner confirmed (§2, item 15).
- **The bloom is earned or lit.** A glow at rest is drawn only behind what was just earned (§2, item 14). A light
  that marked a state (an armed card, a chosen tile, a selected card) becomes the border, frame or fill that already
  says it.
- `e2e/glass-hover.spec.ts` already holds every control to a visible change on hover; the lit state satisfies it.

## 9. The shared parts

Session's own choice of names; the owner approved the list. The pane's part is `Pane` and not "plate", which the
contrast guard already uses for the postcard's name and text plates. Each is engine (`engine/ui/glass/`), reads tokens
only, and replaces the copies named.

| Part | What it is | Replaces |
|---|---|---|
| `Pane` | A pane: frosted face, lit edge, a chamfer placement (`panel`, `dialog`, `none`) | `.kb-glass-cut-panel` and `.kb-glass-cut-dialog` as panes; the frame of every overlay and float (`Frame.tsx`) |
| Title lockup | `PageHead`, redrawn: slab, leaning title, optional fact strip | `PageHead`'s present layout; its `count` and `eyebrow` become the fact strip; the account pages' own `h1`s and the four titles of §17 (step 2b). The Vending Machine's title stays its own (§2, item 15) |
| `Tabs` | A row or a column of tabs with the ARIA and the keys, as links or buttons | The sixteen tab rows of §1 (step 2b; Season's in step 2a, as the part's first caller) |
| `Tag` | The skewed chip, with a tone (`yours`, a class's colors, `outline`) | `ClassChip`, the two local class chips, "Yours" (step 2b; Season's in step 2a) |
| `Stat` | A label and its value, in a list | `dl.kb-roster-facts`, `dl.kb-turn-facts`, `.kb-acct-row`, `.kb-settled-line` (step 2b) |
| `Choice` | A row of native radios, each drawn as a tab's face | The radios of the appearance rows, the class cards, the rewind points and the play form (added by step 2b's plan) |
| `Seam` | §7 | `.kb-glass-seam-glow` and `-core`; the menu bar's border and shadow |
| The lit state | §8, as rules on `.kb-glass-button`, on `Tabs`' tabs and on a class a screen's own control takes | Every screen's own hover glow (step 2b) |

`GlassButton` keeps its three kinds and its sizes; their looks change (§8).

## 10. The token tiers

A tier is a closed list of steps with names. A declaration in a tier takes a step and never a literal.

**Step 1 lands the tiers that survive the look**, each at today's values:

- **Type roles.** A role is a face, a weight, a size, its size on the phone layout, and a leading. The ten roles are a
  closed list the engine names and the instance gives values to.

  | Role | Face | Size (phone) | Absorbs today |
  |---|---|---|---|
  | `display` | Anton | 112 (64) | Page titles at 112 and 96 |
  | `headline` | Anton | 52 (40) | 54, 58, 64, 68 |
  | `heading` | Anton | 40 (26) | 46 |
  | `subhead` | Anton | 26 (20) | 28, 30 |
  | `title` | Barlow Condensed 800 | 34 (26) | 32 |
  | `lead` | Barlow Condensed 800 | 24 (20) | 23 |
  | `read` | Barlow Condensed 600 | 22 (17) | New: the 23 rules at 22px, today a literal |
  | `body` | Barlow Condensed 600 | 21 (17) | |
  | `label` | Barlow Condensed 800 | 20 (16) | |
  | `eyebrow` | Barlow Condensed 800 | 20 (16) | Labels tracked at 3px and wider |

  The phone column is what today's phone rules do most often to each size (59 of the 66 rules that restate `body`
  for the phone set 17; 32 of 39 set `label` to 16). The role's size token changes on the phone layout by itself, so
  a rule that takes a role does not restate its size for the phone.

  A rule takes a role in one of two ways (session's own choice). It takes the role whole, with
  `font: var(--kb-glass-type-<role>)`, which the shared parts do. Or it takes the role's size alone, with
  `font-size: var(--kb-glass-type-<role>-size)`, and its weight, leading and tracking each from their own closed
  list: three weights (quiet 500, regular 600, strong 800; today's 700 becomes strong), four leadings (0.95, 1, 1.2,
  1.5) and six trackings in em (none, 0.01, 0.025, 0.05, 0.09, 0.15, the last being the `eyebrow`'s). Step 1 converts
  the stylesheets the second way, because the `font` shorthand resets a weight or a leading another rule set on the
  same element, and a conversion that changed what the cascade does could not be checked rule by rule. A fluid cap
  stays legal as `min()` or `clamp()` of a role's size and a viewport or container length; a size in `em` or percent
  is relative to a role and is not a literal.

  Two things move on the phone layout, and the before and after pictures show each. A rule at `body` or `label` with
  no phone rule of its own (144 rules; many are reached only on the Main layout) now takes the phone size where it is
  reached on a phone, which is the size the text rules give the phone. A rule that draws a phone size on the Main
  layout (52 rules at 16, 17 or a 20px Anton) takes the role whose phone size that is, under the phone layout's
  selector where that is the only place it is reached; where it is reached on the Main layout it was under the 20px
  floor and takes the role's Main size.
- **The spacing scale**, for `padding`, `margin` and `gap`: 2, 4, 8, 12, 16, 24, 32, 48, 64, 96. Today's common
  off-scale values (6, 10, 14, 18, 20, 28) move to the nearest step, the larger on a tie. Zero, `auto`, a percentage,
  a length in `em`, one pixel, and a `calc()` of steps are not literals.
- **Layout measures**, as names for the lengths the shell repeats: the page's gutter, the content's widest measure,
  the menu bar's height, the gap under a page head, a pane's inner padding. These are named and used; a width or a
  height elsewhere is not a tier and is not checked.
- **Shape roles.** A chamfer is one of the chamfer steps (a sixth, 12px, joins the five, absorbing 10, 12 and 14), and
  a skew is one of the two skew tokens. A literal `--kb-cut` or `skewX()` is refused.

**Step 2 lands the tiers the look defines**, and the check grows to hold them when the last literal of each is gone
(the end of step 2b): the edge (one weight, three strengths), the glass fills, the bloom (one), and color mixed at a
strength (a short list of strengths in place of eighteen). Step 2b's plan gives the lists: three edge strengths and
four line weights, of which the edge's is the thinnest; the fills of step 2a; one bloom in three tones; five
strengths.

**The check** is `tools/check-ui-tokens.mjs`, extended, with `tools/test-ui-tokens.mjs` driving each new branch red.

- **A stylesheet says which world each part of it is in.** A comment `/* world: glass */` or `/* world: board */`
  opens a section, and a rule before the first such comment fails the check. A glass section may read no board token
  and a board section no glass token, which is what makes a wrong label fail instead of pass.
- **In a glass section**, a literal in a landed tier fails, naming the file, the line and the step nearest to it.
- **In a script**, a literal given to a type or spacing key of a style object fails in either world. None exists
  today.
- **A tier that has landed has no allowlist.** The exemptions of §11 are whole files, listed with a reason each.
- The board's world is not converted. Its sections are labeled and otherwise left as they are.

## 11. What is exempt

The owner's choice: the interface converts, drawn objects do not.

- **Converts:** every glass screen, the HUD, the hand, the Vending Machine's interface, dialogs and floats.
- **Exempt, as whole stylesheets listed in the check with a reason each:** the postcard, the pack and its opening
  stage, the orbs, the marks and the ban stamp. Each is a designed object with proportions of its own, sized against
  its own box. And the three specimen stylesheets that draw a two-worlds board at the board's own pixels for its story
  (`hand-board.css`, `orbs-board.css`, `reactions-board.css`).
- The instance's stylesheets (`instances/`) are not read by the check, as today: they are one instance's look.

The cost, accepted: the HUD and the Vending Machine shift by a few pixels in step 1, as every screen does.

## 12. Accessibility and settings

- **Smoke: Full, Low, Off.** Unchanged in meaning. Off draws the ground alone; panes then stand on a flat ground and
  need no fallback.
- **Reduced motion.** The air does not drift and the light is parked.
- **High contrast.** As today: the smoke leaves the content's column, calms are solid. Panes are opaque, the light is
  off, the lit state is a plain fill.
- **Text to 200%.** Type roles are in `rem`, as the size tokens are now; spacing stays in pixels, as now.
- **The text rules** of the two-worlds design, section 4, stand: Barlow Condensed at 20px or more on the glass (16 and
  17 on the phone layout), large text at 3:1 where it stands on the air, everything else at 4.5:1 in a calm or on a
  pane, 7:1 in high contrast.
- **Keys.** `Tabs` carries the arrow keys, Home and End for a tab list, and is plain links where it navigates.
- **An accessible path costs what the obstacle costs** is not touched: no obstacle is added or changed.

## 13. The layers

- **Engine:** the field's shader and its layer kinds, `Smoke`, the light, `Pane`, `Seam`, `Tabs`, `Tag`, `Stat`, the
  page head, the token names and their plain defaults (`engine/ui/glass/tokens.css`), and every check.
- **Instance:** every value. Divided World's `glass.json` gives the type roles, the spacing steps, the field's layers
  and lights, each recipe's colors, the pane's numbers, and the color tokens of both keys. The engine names no color,
  no family and no instance.
- **The interface that carries them** is `GlassTheme` (`engine/ui/types.ts`), read by `glassVars`
  (`engine/ui/glass/apply.ts`). Step 1 adds `type`, `weights`, `leadings`, `trackings`, `space` and `measures` to it
  and removes `sizes`; step 2a changes `FieldLayer`, adds the field's lights and adds `panes`.
- `glass.json` is built into the web bundle. It is not a stored setting, so nothing here lands over two releases.

## 14. What this amends

- **`PRODUCT.md`**, Brand Commitments, the glass's sentence. From "a near-black violet ground under two layers of slow
  procedural smoke, violet and cyan; cyan for the selected, gold for the ready and earned, Salty pink for loss ...
  buttons and tabs skewed, panels chamfered, no rounded pills and no soft shadows" to: a near-black ground under
  drifting haze, lit cool from above and violet from the floor; frosted panes that answer one light; cyan ink and a
  bar for the current, a cyan border for the primary action, a cyan fill only under the pointer or the keys; gold for
  the ready and earned, Salty pink for loss; buttons, tabs and tags skewed, panes chamfered; no rounded pills, and no
  glow but the lit control's, the seam's hot spot and what was just earned. Step 2a's build makes the edit; the owner
  approves the words in its review.
- **The two-worlds design, section 2** (the look of the glass) and the boards of
  `docs/research/2026-10-29-two-worlds/`: the smoke's two blurred layers, the title's halo and the glowing selection
  are replaced by §3. Both are records and are left as written; this design is the later word.
- **The board match** (`e2e/boards.spec.ts`). Every glass screen is held to the board that drew it, landmark by
  landmark: its place within 8px, its size within 4px, its face, size, weight and color, its tracking within half a
  pixel. The boards stay what they are, the record of what each screen holds, and no landmark is dropped. Where the
  scales (step 1) or the look (step 2) move or restyle a landmark, its manifest records the departure the way the 920
  departures recorded today are: a `buildShift`, a box mode or a `buildSize`, with the reason and this design's
  section. Step 1 adds `buildType` to a landmark (the build's weight, tracking or color where a decision moves it off
  the board's), since a manifest can record only a size today. The reference board of this design is looked at and
  not compared: it is one page with a switch, not a screen at a fixed size.
- **The design-session skill** (`.claude/skills/design-session/SKILL.md`), "Screens": the glass's look is named there
  as "the smoky neon look of the boards in `docs/research/2026-10-29-two-worlds/`". Step 2a's build points it at this
  design's reference board for the look and leaves the boards as the reference for what each screen holds.
- **`docs/working-rules/`**: no rule changes. No rule fought the product in this session.

## 15. The steps and their plans

| Step | What lands | Plan |
|---|---|---|
| 1 | Type roles, spacing scale, layout measures and shape roles at today's values; world labels; the extended check | `2026-12-03-glass-scales-plan.md` |
| 2a | The air, panes, the light, the seam, the lockup, the button's looks, the lit state, `Tabs`, `Tag` and `Stat` as parts, Season moved onto them, the guards' pane term, `PRODUCT.md` | `2026-12-03-glass-look-plan.md` |
| 2b | Every screen moves onto the parts; each screen's own glow, tab row, chip and panel goes; the edge, fill, bloom and strength tiers join the check with no allowlist | `2026-12-03-glass-screens-plan.md` |
| 3 and on | The game patterns the critique named (pause-menu tiles, a prompt legend, an options list in place of native selects, character select) | Not designed here |

Between 2a and 2b the shell, the page head, every `GlassButton` and Season wear the new look while every other screen's
own cards and chips still wear the old one. That is a first step of the full design, with what follows named here.

Step 2b's plan was to wait for 2a's parts, because it rewrites about forty call sites against those parts' props and
classes. The owner asked for it the same day (§2, item 13), so it is written against the parts as step 2a's plan
names them and says how a difference in the build is read. Its scope is §9's "Replaces" column and the survey's
list: the sixteen tab rows, the three class chips and "Yours", the four stat patterns, the screens' own buttons and
panels, and the glow in the twenty stylesheets that hold it.

## 16. The rules this was checked against

- **No player is ever stuck.** No state is added.
- **A response never proves a private fact.** Nothing is computed from a private fact: the change is drawing. "Yours"
  is shown only to the player it belongs to, as today.
- **The fiction may lie; the log never does.** No copy changes. The mock's prompt legend and fact strip are layout;
  the words a fact strip shows are the count and eyebrow a page shows today.
- **KayfaBB never knows which instance it runs.** §13.
- **A guard that has never been red is not known to work.** Every new branch of the two guards has its poison in the
  plans.
- **An effect fills the post, border to border** and **An obstacle blocks only what it sits on**: no effect on a post
  is touched.
- **Weigh a design at the scale of a busy instance.** The cost here is per viewer's device, not per instance: four
  mask layers and one masked group for the air, a blur per pane, and one frame loop while the pointer moves. The plans'
  review focus names each.

## 17. Open

- **The nine recipes' colors.** The page recipe's are the mock's. The other eight (the hand, the Vending Machine, the
  Turn, the settlement and the rest) each keep the inks they have now, mapped onto the top and floor layers, and the
  owner reviews them on a board story in step 2a's PR. Not settled here because they are seen, not argued.
- **How the frame rate holds on a slow phone.** Two costs are new: the top light's mask over two sliding layers, and a
  blur under every pane that the browser makes again on each frame the air drifts behind it. The session could only
  draw the mock in software. Step 2a measures both against main; if the phone does not hold, the narrow field draws
  the top light into its layer, and then panes on the phone layout take the fallback fill with no blur.
- **The outline of a resting control.** Today a secondary button's outline and a disabled control's edge are held to
  3:1 against the brightest smoke (`engine/ui/glass/border-contrast.ts`), which only a near-white line reaches. The
  look the owner approved gives a resting control the pane's thin edge. The session's choice, for the owner to
  confirm or reverse: a resting control is identified by its label, held at 4.5:1 on its own face; the standard asks
  3:1 of a boundary only where the boundary is what identifies a control, and exempts a disabled one; the primary's
  cyan border and every text field's edge stay held to 3:1. If the owner wants the outline kept, a resting control's
  edge becomes a near-white line, as today's is, and the rest of the look stands.
- **The page titles that are not a `PageHead`.** Updates, the Guide and the welcome page draw their own title at 64px,
  and My characters' empty state one at 68. Step 1 sets them at `headline` (52), the nearest role under them, and step
  2b moves each onto the lockup at `display`. The owner may prefer they go straight to `display` in step 1; the pictures
  in step 1's PR show both ends.
- **Whether the Vending Machine's title fits at the `display` role.** Its 78px is capped by its column's width today.
  Step 1 keeps the cap and takes the role; the before and after pictures settle it.

Settled after this list was first written (§2, item 15): the session's five readings of "Ambient goes, earned stays".
A spend stays a Salty fill at rest, and gold follows cyan's model (§8). The Vending Machine's title keeps its place,
its gold and its shape, loses its halo and does not take the lockup, which reverses one cell of §9's table as first
written. A light that marked a state becomes paint, and the HUD's recast flare keeps its white edge and loses its
glow. Settings gains a column of links to its five sections and keeps every section on the page.
