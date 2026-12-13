Record, written 2026-12-12.

# The glass's controls, flat: design

A follow-up to #1641 (`docs/plans/2026-12-12-glass-primary-button-design.md`), which gave the primary a three-stop ring
and a graded fill at rest. The owner, on seeing it built: the glass was moving toward the skeuomorphism that belongs to
the Board's themes. The glass should stay in stark contrast with the Board and look like a modern wrestling or fighting
game's menus: flat, sharp, and alive under the pointer. This design returns the controls to flat faces, closer to what
they were before #1641 and to what a Salty primary still is, and gives them a press response.

It was settled on a mockup the owner tried live (a design canvas, not in the repository). Three pictures of it are kept:

- `docs/mockups/2026-12-12-glass-flat-controls-context.png`: a glass screen over a strip of the Board.
- `docs/mockups/2026-12-12-glass-flat-controls-states.png`: every kind in every state, for the three directions weighed
  (A is this design).
- `docs/mockups/2026-12-12-glass-flat-controls-family.png`: tabs, a Choice, a switch, a stepper and lit tiles.

The pictures are drawn from Divided World's standard key by hand-written CSS, not from the engine's sheets. Where a
picture and this text differ (the hairline's strength, a lit primary's fill), the text is the design.

## 1. The world and the layers

The glass (`docs/plans/2026-10-29-two-worlds-design.md`). Everything here is engine, under `engine/ui/glass/` and the
screens' own sheets under `engine/ui/`. An instance supplies colors through the glass tokens it already sets
(`instances/divided-world/ui/glass.json`); no interface is added. The Board is not touched.

## 2. What was decided

### The direction (the owner, 2026-12-12: "A is right, it's close to what we had before we overcorrected")

| | Rest of a primary | Weighed |
|---|---|---|
| **A. Solid block (chosen)** | One flat block of its color, dark ink, as Salty is | Reads most like the reference games; makes Salty the rule; farthest from the Board's gloss. It takes the lit state's look for a primary's rest, so lit had to be decided again (below). |
| B. Outline to solid | A flat tint inside a solid 2px line, white label | #1641 without its gradients; keeps today's lit state. Weaker at rest than A. |
| C. #1641 as built | The ring and graded fill | The look the owner asked to move away from. |

### The lit state (the owner: option 1)

Lit is what the next press does: a control under a pointer that hovers, the keys or a press. Today every lit control is
the solid neon block. In A that block is a primary at rest.

1. **Line and tint (chosen).** Every lit control that is not a primary takes a neon edge, the neon text color, a faint
   tint and the sheen. The solid block means a primary and nothing else.
2. Solid block for all, flat. A hovered tab or tile is then identical to a resting primary.
3. Split: skewed controls take the line and tint, large tiles keep the block. Two lit looks to keep and to hold to
   contrast.

### The resting edge (the owner: option 1)

1. **A flat hairline on controls; panes keep their graded edge and light (chosen).** The pane is the glass; the controls
   are flat pieces on it.
2. Flatten the panes too. A rework of every glass screen, and the backgrounds lose their depth.
3. Keep the graded ring on resting controls. A bevel-like edge beside a flat primary.

### The sheen and the ink (the owner: on every lit surface)

1. **Both, on every lit surface (chosen).**
2. Sheen only: a press stays a color step, which is the lifeless flat the owner named as the risk.
3. Ink on buttons and tabs only: two press behaviors.

## 3. The faces at rest

- **Primary**, plain, `ready` and `salty`: the tone's color as one flat fill, the tone's dark ink, no border drawn (the
  border is the fill's color). Salty does not change. A busy primary keeps this face.
- **Secondary, a tab, a Choice's face, a switch, an outline tag**: the control pane's fill over the blur, as now, and one
  flat edge: the text color at the strong strength (`--kb-glass-strength-strong`), following the owner's answer of
  2026-12-12 on #1641 to snap to the fixed steps. The stepper's frame takes the same color.
- **Quiet**: text only, as now.
- **Disabled, busy, the focus ring**: as now.
- **Current**: a current tab, a chosen option and a switch that is on keep the neon text color and the bar. The switch
  stays a tab face whose word says what it is now.

## 4. Lit

- **Not a primary** (a secondary or quiet button, a tab, a Choice's face, a switch, a stepper's button, anything that
  says `.kb-glass-lit`): the edge in the neon, the words in the neon text color, the face an opaque tint (the neon at
  the soft strength into the field), and the sheen. In a tone, the same in the tone's color and its text color.
- **A primary**: its fill steps to the tone's lit-high color (`--kb-glass-lit-hi`, `-lit-ready-hi`, `-lit-salty-hi`),
  flat, with the sheen. Pressed steps brighter again, as pressed does now (the lit-high color at the dense strength into
  the high text color).
- **Pressed, not a primary**: the tint steps from soft to mid.
- **Words inside a lit element** keep their own colors, because the ground stays dark. `--kb-glass-lit-ink`, which
  recolored them to the dark ink, has no reason left and goes, with each `var(--kb-glass-lit-ink, …)` in the screens.
- **The bloom under a lit control goes.** It stays where it says "just earned" (`.kb-glass-earned`) and on the seam.
- **A class's tag that is a lit plate** keeps its class fill and ink and takes the neon edge and the sheen.
- **The standings' lit row** takes the line and tint in the row's own box, in place of its own neon gradient and bloom.
- **The pack opening's gold button** is this design's ready primary already, by rules of its own. It becomes a plain
  `ready` tone primary, and `data-kb-own-face` has no user left and goes.

## 5. The sheen and the ink

- **The sheen** is the light's highlight the lit state already draws, where the light is (`--kb-light-x/-y`,
  `light.ts`). Nothing about how it follows changes. It is white on a block and on a tint alike, at the shine token.
- **The ink** is new: a hard-edged disc that starts where the press landed, spreads and fades, clipped to the control.
  White at the dense strength on a primary's block; the tone's color at the strong strength on anything else. It runs
  for the motion feel's enter duration with the feel's easing. A press from the keys starts it at the control's center.
  A second press restarts it.
- The ink is drawn by the stylesheet. One small module, `engine/ui/glass/ink.ts`, says where and when: it writes the
  press's place on the pressed control and a mark that starts the animation, and clears both when it ends.

## 6. The plain modes

- **Motion off** (the player's setting, or the device's where the player set none): no ink is started. The pressed step
  alone answers a press, as now. The light is parked, as now.
- **The high key**: no sheen, no ink, no tint. A lit control that is not a primary takes a frame-weight (2px) neon edge
  and the neon text color on its solid ground. A lit primary keeps its fill and takes a frame-weight edge in the high
  text color.
- **Forced colors**: as now (Canvas, CanvasText, a Highlight outline; no pseudo-element drawn).
- **A touch screen**: `:hover` lights nothing, as now. A press lights and inks.

## 7. Contrast

- The resting hairline is held to 3:1 on the control pane's worst pixel, with the tokens' defaults and in each
  instance's keys. This reverses the answer of 2026-12-05 recorded in `border-contrast.ts`'s header (a resting outline
  was not held): the hairline is now a flat line the design relies on, and the owner chose to hold it.
- The lit edge (the tone's color) and the high key's two edges are held to 3:1 the same way.
- A primary's ink is held to 4.5:1 on its rest fill and its lit fill by `tools/check-glass-contrast.mjs`, through the
  `on` lists an ink token already carries in `glass.json`.
- The words a lit element shows (the neon text color, and the two body text colors a screen keeps inside a tile) are
  held to 4.5:1 on the opaque tint, soft and mid.

**Amended in the build (the owner's word of 2026-12-12, "Lighten the default").** With the tokens' plain defaults, the
second text color (`#ddd`) read 4.34:1 on a pressed control's tint (the white neon at mid into the `#111` field). The
engine's default `--kb-glass-text-2` became `#e6e6e6`, which reads 4.72:1 there. Divided World sets its own value, which
does not change.

**Amended in the build (the owner's words of 2026-12-12, the sheen: "0.12, exempt the press").** The sheen is white at
the shine's alpha at its peak, laid over the tint, and the words were first measured without it: with Divided World's
shine of 0.5 the neon text color read 2.43:1 at the peak (2.86:1 with the defaults' 0.5). Divided World's
`--kb-glass-lit-shine` and the tokens' default are now 0.12 (the high key keeps its own 0). Every word the tint holds
(the neon text, the text and the second text, the screen words, each tone's text on its tint) is held to 4.5:1 on the
soft tint with the shine's white composited over it, with the defaults and in each instance's keys. The pressed (mid)
tint is exempt from the sheen's term, as the hurt and the ban are from the mid tint, because a press is transient: on
it, 0.12 would read 4.44:1 for the second text and 4.17:1 for a tone's text. The words on the bare mid tint stay held.

**Amended in the build (the owner's word of 2026-12-12, "Lighten DW's ban red").** At 0.12, Divided World's ban text
read 3.58:1 (standard) and 4.37:1 (high) on the soft tint with the sheen, where it stands as a banned card's line on a lit
roster card. It became the smallest step lighter in the same hue that reads 4.5:1 there: `#ff6b7d` to `#ff8f9c` (4.53:1)
in the standard key and `#ff8a96` to `#ff8f9b` (4.52:1) in the high key. It also draws the banned card's edge, which the
owner accepted; everywhere else the token stands it still clears its floor.

**Amended in the build (the owner's word of 2026-12-12, the hurt and the ban).** The hurt color and the ban text color
are held to 4.5:1 on the soft tint (hover and keys) only: the mid tint is transient while a press is held. They read
3.66:1 and 2.85:1 on the mid tint in Divided World's standard key (4.27:1 and 3.48:1 in the high key). The guard names
the two colors as exempt from the mid-tint case, and a test holds that the list is exactly those two; every other word
stays held on mid.

## 8. What leaves

- The primary's ring and graded fill, and `BORDER_RULES`' two entries for them.
- The lit-low tokens (`--kb-glass-lit-lo`, `-lit-salty-lo`, `-lit-ready-lo`) and any bloom token left with no use.
- `--kb-glass-lit-ink` and `data-kb-own-face`.

## 9. No new state, no private fact

Nothing here puts a player, a character or a post in a state. Nothing is sent, stored or computed from a private fact:
the ink reads a press's place in the pressed control and writes it on that control.

## 10. Open

- `labelContrast` (`border-contrast.ts`, from #1641) has no caller once no rule names two fill stops. #1641's laid
  acceptance tests exercise it, so removing it takes an empty amendment, which waits on the owner. This plan leaves it
  in place. The owner may ask for its removal.
- Whether the strong step reaches 3:1 for the hairline on Divided World's brightest control pane was not measured in
  the design session. If it does not, the plan steps it to dense and the build reports the ratios.
