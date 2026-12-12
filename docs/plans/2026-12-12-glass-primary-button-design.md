Record, written 2026-12-12.

# The glass's primary button at rest: design

The glass's primary button was a 2px cyan border with cyan ink and no fill (`docs/plans/2026-12-03-glass-language-design.md`,
section 8), so that nothing is lit at rest and a resting primary is never mistaken for one under the pointer. Beside a
text field, which is a 1px cyan edge on a dark fill (`.kb-glass-input`, `engine/ui/characters/characters.css`), the two
read alike. And beside a secondary button, which has depth (a 1px ring from a highlight at the top to a violet foot, over
a frosted fill), the primary looks flat.

It was settled with the owner in one session over four rounds of mockups, each drawn with the real parts and the
instance's own colors in a Storybook story (since removed) and kept as pictures in `docs/mockups/`:

| Round | Picture | What the owner kept |
|---|---|---|
| 1. Six resting faces beside a field | `docs/mockups/2026-12-12-glass-primary-button.png` | B (the React tile's wash) and C (a deep fill) |
| 2. B and C with the secondary's depth, both flat, and met in the middle | `docs/mockups/2026-12-12-glass-primary-button-depth.png` | Raised (B1, C1) and middle (B3, C3); the flat pair was ruled out |
| 3. Those four on the front door's HUD | `docs/mockups/2026-12-12-glass-primary-button-hud-main.png`, `-hud-phone.png` | B1 and C1, too close to call |
| 4. Two faces between B1 and C1 | `docs/mockups/2026-12-12-glass-primary-button-between-*.png` | BC2 |

## 1. What was decided

**A primary at rest is BC2: the secondary's depth, in the primary's color.** Its ring runs from a pale highlight at the
top through the color to a violet foot, as the secondary's runs from its highlight to its warm foot; its fill falls
steeply from bright at the top to nearly the field at the foot; its words are white. The steep fill is what reads as
light from above. It is filled, but far darker than the lit state's bright cyan, so a resting primary still does not look
like what the next press does.

| Part | Cyan (a plain primary) | Gold (a `ready` primary) |
|---|---|---|
| Ring, top | `--kb-glass-pale` | `--kb-glass-ready-text` |
| Ring, middle | the neon 65% into `--kb-glass-field` | the gold 65% into `--kb-glass-field` |
| Ring, foot | the neon 55% into `--kb-glass-violet` | the gold 55% into `--kb-glass-violet` |
| Fill, top | the neon 40% into `--kb-glass-field` | the gold 40% into `--kb-glass-field` |
| Fill, foot | the neon 10% into `--kb-glass-field` | the gold 10% into `--kb-glass-field` |
| Ink | `--kb-glass-text-hi` | `--kb-glass-text-hi` |

Weighed, in order: the outline as it was (reads as a field); the React tile's wash (B, quiet on the HUD's violet); a
deep fill (C, the strongest, but heavy where a screen has several primaries); a glow at rest (reads as lit, and the glass
draws a bloom only behind what is lit or earned); end caps and a two-color ring (new ideas the rest of the glass does not
use); a flat secondary to match a flat primary (the secondary then reads as a field or a tag); a recipe both kinds share
(the secondary's change barely shows, so it does not earn its cost); and an even step between B1 and C1 (BC1, which reads
as a brighter B1).

**Gold follows.** The glass language design reads gold as cyan's model in gold, so a `ready` primary takes the same
recipe in gold. The owner chose this over keeping gold an outline, which would leave it the one flat primary.

**What does not change.** The lit state (hover, focus, press) stays the shared bright fill with dark ink. A disabled
primary stays the dashed edge with no fill. A Salty primary (a spend) stays the Salty fill with dark ink. The Vending
Machine opening's gold button (`.kb-opening-gold`, `data-kb-own-face`) draws its own face. The secondary and the quiet
kinds do not change. Forced colors (Windows High Contrast) drops the gradients and draws every border in the system's
color, so a primary there is its 2px border beside a secondary's 1px, as today; the session drew the mock under emulated
forced colors to see it. The high key holds the same colors and passes the same ratios.

**The colors are the instance's tokens, mixed in the engine.** No token is added: the glass's token list is closed and
checked, and every part of the recipe is a mix of tokens an instance already sets (`--kb-glass-neon`, `--kb-glass-pale`,
`--kb-glass-violet`, `--kb-glass-field`, `--kb-glass-ready`, `--kb-glass-ready-text`, `--kb-glass-text-hi`). The
percentages live in the engine, as the React tile's 18% does. Session's choice.

**The ring's middle is opaque.** The mock drew it as the neon at 55% over what lies behind. Drawn over art, that would
take on the art's color; the opaque mix (65% into the field) looks the same on the dark pane and the same over art, and
it is a color the contrast check can hold without knowing what is behind it. Session's choice.

**The face is opaque, so it takes no blur.** The fill is a mix into the field, which is opaque, so the frosted blur under
it is drawn and never seen. The primary says `backdrop-filter: none`, as a control over art does. Session's choice.

## 2. Contrast, and the check that holds it

The owner's answer of 2026-12-05 (`engine/ui/glass/border-contrast.ts`) holds the primary's border to 3:1 against the
brightest pixel a control pane can show, because the border is what marks a primary beside a secondary. That answer
stands. What changes is what the border is: a ring of three stops, each of which must reach 3:1. And the label, which the
glass holds at 4.5:1 on the control pane, now stands on the primary's own fill, so it is held to 4.5:1 on both ends of
the fill. Gold was not held before (its outline was never checked); it is now, as a primary.

Measured by the session, Divided World's standard key, against the brightest control pane in `e2e/glass-ceilings.json`
(luminance 0.033):

| What | Needs | Cyan | Gold |
|---|---|---|---|
| Ring, top | 3:1 | 11.06 | 9.89 |
| Ring, middle | 3:1 | 3.73 | 4.17 |
| Ring, foot | 3:1 | 6.01 | 6.63 |
| White on the fill's top | 4.5:1 | 6.74 | 6.18 |
| White on the fill's foot | 4.5:1 | 15.66 | higher |

`borderContrast` reads one `border` or `border-color` declaration today, and the new face's border is `transparent`
with the ring painted under it. So the reader learns the ring: the rule names its three stops as local properties
(`--kb-ring-top`, `--kb-ring-mid`, `--kb-ring-foot`), and the reader holds the weakest. It learns the mix of two opaque
colors (`color-mix(in srgb, A N%, B)`), which the recipe is written in. And a second reader, `labelContrast`, holds a
rule's `color` against the two fill stops it names (`--kb-fill-top`, `--kb-fill-foot`). The engine's test holds both
with the tokens' plain defaults and the composition side's (`web/src/contrast.test.ts`) with each instance's keys, as
the border is held today.

## 3. What this amends

`docs/plans/2026-12-03-glass-language-design.md`, a record, is left as written. This design amends its section 8:

- The table's Primary row: "A cyan border, heavier than a secondary's pale edge, and cyan ink" becomes the ring, the fill
  and the white ink of section 1 here.
- "A primary and a secondary differ by the border and the ink alone" becomes: a primary and a secondary differ by their
  ring's color and weight and by the primary's fill. "Nothing is lit at rest" stands: the primary's fill is a dark mix,
  never the lit fill.
- "Gold follows cyan's model, a border and ink at rest" becomes: gold follows cyan's model, the same ring and fill in gold
  at rest.

## 4. The rules this touches

- **The layers.** Engine only: `engine/ui/glass/parts.css` and `engine/ui/glass/border-contrast.ts`. The colors come
  from the instance's `glass.json` through the tokens it already sets; the engine names no instance.
- **An accessible path.** The forum's controls meet the usual standards: the ring at 3:1 and the label at 4.5:1, held by
  the build in every instance's keys.
- **A guard that has never been red.** Each new reading of the check is driven red on a poisoned input (a dull ring stop,
  a dull fill under the label) before it is trusted.
- **No player is ever stuck, the masks, the release order.** No state is added, no response reads a private fact, and no
  setting changes shape: one release.
- **Write in American English.** No player-facing words are added.

## 5. Open

Nothing.

## 6. Amended in the build: the recipe snaps to the glass's strengths

The build found that `tools/check-ui-tokens.mjs` holds every `color-mix()` in the engine to one of the glass's five
strengths (`--kb-glass-strength-*`: faint 8%, soft 14%, mid 35%, strong 55%, dense 80%), never a literal, so the
recipe's percentages in section 1 cannot stand as written. The owner's answer of 2026-12-12: snap to the fixed steps,
with no new step and nothing added to the check's exemptions. The mock's 65, 55, 40 and 10% became:

| Part | Was | Now |
|---|---|---|
| Ring, middle (into the field) | 65% | dense (80%) |
| Ring, foot (into the violet) | 55% | strong (55%) |
| Fill, top (into the field) | 40% | mid (35%) |
| Fill, foot (into the field) | 10% | faint (8%) |

The ring's middle is brighter than the mock's and the fill's top a little darker; the owner judges the look by eye from
the before and after pictures in the build's PR. An instance that sets its own strengths in `glass.json` moves the
recipe with them, and the composition side's contrast test reads those strengths beside each key. Measured by the build
against the same control pane as section 2:

| What | Needs | Cyan | Gold |
|---|---|---|---|
| Ring, weakest stop | 3:1 | 5.34 | 6.01 |
| White on the fill, weaker end | 4.5:1 | 7.82 | 7.22 |
| Ring, weakest stop, the tokens' plain defaults | 3:1 | 8.15 | 8.15 |
| White on the fill, weaker end, the tokens' plain defaults | 4.5:1 | 5.89 | 5.89 |
