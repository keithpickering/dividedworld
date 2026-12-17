Record, written 2026-12-12.

# The glass's primary button at rest: plan

Carries out `docs/plans/2026-12-12-glass-primary-button-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-12-glass-primary-button-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-12-glass-primary-button-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code (`npx vitest run <file>`). Run `npm run typecheck` and `npm run build` once after the last
task, with the tail in the PR. No database, bucket or connector is touched.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Both tasks are engine (`engine/ui/glass/`); the composition side's contrast test
(`web/src/contrast.test.ts`) reads each instance's keys, as it does today. The colors reach the engine through the glass
tokens an instance already sets.

## Task 1. The contrast reader learns a ring, a mix of two colors and a label on a fill

Model: sonnet

**Files:** `engine/ui/glass/border-contrast.ts` (`resolveColor`, `borderContrast`, `labelContrast` new; its header
comment gains the 2026-12-12 paragraph: the primary's border is a ring of three stops, each held to 3:1, and its label is
held to 4.5:1 on both ends of its fill), `engine/ui/glass/border-contrast.test.tsx`.

`BORDER_RULES` does not change in this task; Task 2 adds `ready` to it when the rule it names exists.

Boundary: engine/ui/glass/border-contrast.ts

Spec:

```ts
export type Vars = Readonly<Record<string, string>>;
export function resolveColor(value: string, vars: Vars): { r: number; g: number; b: number; a: number };
export function borderContrast(partsCss: string, selector: RegExp, vars: Vars, smoke: number): number;
/** The lower contrast of a rule's `color` against the two fill stops it names, `--kb-fill-top` and `--kb-fill-foot`. */
export function labelContrast(css: string, selector: RegExp, vars: Vars): number;
```

`resolveColor`, as on main for every value it reads today (`[holds]`): a `var(--name)` is replaced from `vars`;
`color-mix(in srgb, X N%, transparent)` is X with its alpha times N/100. New: `color-mix(in srgb, A N%, B)` where B is not
`transparent` and A and B each resolve (a `var()`, a hex color or an `rgb()`) to an opaque color is the opaque color whose
each channel is N% of A's plus (100 − N)% of B's. N may have a decimal point. Spaces around the commas and the
percentage may vary as `color-mix` allows. A mix where A or B has an alpha under 1 (other than B `transparent`) throws an
error matching `/cannot resolve/`.

| value (with `--a: #ffffff`, `--b: #000000`) | result |
| --- | --- |
| `color-mix(in srgb, #ffffff 50%, #000000)` | `{ r: 127.5, g: 127.5, b: 127.5, a: 1 }` |
| `color-mix(in srgb, var(--a) 25%, var(--b))` | `{ r: 63.75, g: 63.75, b: 63.75, a: 1 }` |
| `color-mix(in srgb, var(--b) 40%, var(--a))` | `{ r: 153, g: 153, b: 153, a: 1 }` |
| `color-mix(in srgb,#ffffff 12.5%,#000000)` | `{ r: 31.875, g: 31.875, b: 31.875, a: 1 }` |
| `color-mix(in srgb, #ff0000 50%, #0000ff)` | `{ r: 127.5, g: 0, b: 127.5, a: 1 }` |
| `color-mix(in srgb, #ffffff 50%, transparent)` | white at alpha 0.5 (`[holds]`) |
| `color-mix(in srgb, #ffffff 50%, rgb(0 0 0 / 0.5))` | throws `/cannot resolve/` (`[holds]`) |
| `color-mix(in srgb, rgb(255 255 255 / 0.5) 50%, #000000)` | throws `/cannot resolve/` (`[holds]`) |

`borderContrast` finds the rule as on main (`/no rule/` when it is not there). New: when the rule's body declares any of
`--kb-ring-top`, `--kb-ring-mid` and `--kb-ring-foot`, it must declare all three (else it throws an error matching
`/ring/`), and the result is the lowest of the three stops' contrasts, each stop resolved and mixed over the pixel exactly
as a border's color is on main. A ring is read in place of the rule's `border` or `border-color`, whatever those say.
A property whose name only contains one of those names (`--kb-ring-top-x`, `--x-kb-ring-top`) is not a stop. With no
stop declared, the result is as on main (`[holds]`).

| body of `.x` (pixel luminance 0) | result |
| --- | --- |
| `--kb-ring-top: #ffffff; --kb-ring-mid: #ffffff; --kb-ring-foot: #ffffff; border-color: transparent;` | 21 |
| `--kb-ring-top: #ffffff; --kb-ring-mid: #000000; --kb-ring-foot: #ffffff;` | 1 |
| `--kb-ring-top: #000000; --kb-ring-mid: #ffffff; --kb-ring-foot: #ffffff;` | 1 |
| `--kb-ring-top: #ffffff; --kb-ring-mid: #ffffff; --kb-ring-foot: #000000;` | 1 |
| `border-color: #000000; --kb-ring-top: #fff; --kb-ring-mid: #fff; --kb-ring-foot: #fff;` | 21 |
| `--kb-ring-top: color-mix(in srgb, #ffffff 50%, #000000); --kb-ring-mid: #ffffff; --kb-ring-foot: #ffffff;` | the contrast of 50% gray on black, over 1 and under 21 |
| `--kb-ring-top: #ffffff; --kb-ring-mid: #ffffff;` | throws `/ring/` |
| `--kb-ring-top-x: #000000; border: #ffffff;` | 21 (`[holds]`) |
| `--x-kb-ring-top: #000000; border: #ffffff;` | 21 (`[holds]`) |
| `border: 1px solid #ffffff;` | 21 (`[holds]`) |

`labelContrast` finds the rule as `borderContrast` does (`/no rule/` when it is not there). It reads the rule's `color`
declaration: the property named exactly `color`, not `background-color`, `border-color` or a custom property ending in
`color` (none → throws `/no color/`). It reads `--kb-fill-top` and `--kb-fill-foot` (either missing → throws `/fill/`).
Each value is resolved by `resolveColor`. The label and both fills must be opaque (an alpha under 1 → throws `/opaque/`).
The result is the lower of the label's contrast with each fill.

| body of `.x` | result |
| --- | --- |
| `color: #ffffff; --kb-fill-top: #000000; --kb-fill-foot: #000000;` | 21 |
| `color: #ffffff; --kb-fill-top: #000000; --kb-fill-foot: #ffffff;` | 1 |
| `color: #ffffff; --kb-fill-top: #ffffff; --kb-fill-foot: #000000;` | 1 |
| `color: var(--a); --kb-fill-top: color-mix(in srgb, var(--a) 10%, var(--b)); --kb-fill-foot: var(--b);` (`--a: #ffffff`, `--b: #000000`) | the contrast of white on 10% white into black |
| `background-color: #ffffff; --kb-fill-top: #000000; --kb-fill-foot: #000000;` | throws `/no color/` |
| `--x-color: #ffffff; --kb-fill-top: #000000; --kb-fill-foot: #000000;` | throws `/no color/` |
| `color: #ffffff; --kb-fill-top: #000000;` | throws `/fill/` |
| `color: #ffffff; --kb-fill-top: color-mix(in srgb, #000000 50%, transparent); --kb-fill-foot: #000000;` | throws `/opaque/` |
| `color: color-mix(in srgb, #ffffff 50%, transparent); --kb-fill-top: #000000; --kb-fill-foot: #000000;` | throws `/opaque/` |

The readers read the shapes this spec lists and no others. Any other shape a value or a declaration may take (the test-writer
listed, among others: `!important`, a property name in capitals, a declaration given twice, a nested `color-mix`, an
`rgb()` written with commas inside a mix, a color space other than `srgb`, a percentage on the second color, an empty
value, `currentColor` or `inherit`) throws an error that names the value, so the check fails loudly and never passes on a
guess. The owner's answer of 2026-12-12. These cases are not in the pack; the builder adds a test of its own for any of
them its code touches.

Acceptance: `engine/ui/glass/border-contrast.acceptance.test.tsx`

## Task 2. The primary's face at rest, in cyan and in gold

Model: sonnet

**Files:** `engine/ui/glass/parts.css` (the rule `.kb-glass-button[data-kb-kind='primary']` and the rule
`.kb-glass-button[data-kb-kind='primary'][data-kb-tone='ready']:where(:not(:disabled, [aria-disabled='true']))`, and the
comments over each), `engine/ui/glass/border-contrast.ts` (`BORDER_RULES` gains `ready`; `LABEL_RULES`, new, names the
same two rules), `engine/ui/glass/parts.test.tsx` ("no kind has a glow at rest, and the primary has no fill", "holds only
the primary's neon border", the border loop, and the tone tests "a salty primary has a fill at rest…" and "a ready primary
at rest is a gold border and gold ink…", each rewritten to the new face), `web/src/contrast.test.ts` (the label rules in
each instance's keys, beside the border rules), `e2e/glass-hover.spec.ts` (the comment over "hovering a ready primary
changes its fill": a ready primary at rest is the gold ring and fill; the test's assertions hold as they are, since the
resting fill is the button's own background and the lit fill is its `::before`).

The plain primary's rule becomes, in this order of declarations:

```css
.kb-glass-button[data-kb-kind='primary'] {
  --kb-control-border: var(--kb-glass-line-frame);
  --kb-ring-top: var(--kb-glass-pale);
  --kb-ring-mid: color-mix(in srgb, var(--kb-glass-neon) 65%, var(--kb-glass-field));
  --kb-ring-foot: color-mix(in srgb, var(--kb-glass-neon) 55%, var(--kb-glass-violet));
  --kb-fill-top: color-mix(in srgb, var(--kb-glass-neon) 40%, var(--kb-glass-field));
  --kb-fill-foot: color-mix(in srgb, var(--kb-glass-neon) 10%, var(--kb-glass-field));
  border-color: transparent;
  background:
    linear-gradient(to bottom, var(--kb-fill-top), var(--kb-fill-foot)) padding-box,
    linear-gradient(to bottom, var(--kb-ring-top), var(--kb-ring-mid) 50%, var(--kb-ring-foot)) border-box;
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
  color: var(--kb-glass-text-hi);
}
```

**Amended in the build (the owner's answer of 2026-12-12):** each literal percentage in the block above snaps to the
glass's strength step, because `tools/check-ui-tokens.mjs` refuses a literal in a `color-mix()`: 65% becomes
`var(--kb-glass-strength-dense)` (80%), 55% `var(--kb-glass-strength-strong)`, 40% `var(--kb-glass-strength-mid)` (35%)
and 10% `var(--kb-glass-strength-faint)` (8%), in both rules. The design's section 6 has the measured ratios.

The ready rule sets the five stops in gold (`--kb-ring-top: var(--kb-glass-ready-text)`, and `--kb-glass-ready` in place
of `--kb-glass-neon` in the other four, at the same percentages) and `color: var(--kb-glass-text-hi)`, and drops its
`border-color`. The Salty rule does not change: its `border-color` and `background` are written over the primary's.

The cascade the face relies on, which the builder checks and the rule's comment says: the primary's rule stands after the
resting face's rules (the frosted face, the solid face over art, under `data-kb-pane-solid` and under the high key), which
are no more specific, so the primary's face wins over art and in the high key; the lit rules and the disabled rule stand
after it at the same specificity, so a lit primary takes the lit fill (its `::before` covers the transparent border, at
`inset: calc(var(--kb-control-border) * -1)`) and a disabled one takes the dashed edge with no fill.

The builder's tests, each driven red first:
- the primary's resting declarations are the block above, and the ready rule's are its gold stops and white ink;
- `BORDER_RULES` names `primary` and `ready`; with the tokens' defaults (`parts.test.tsx`) and with each instance's keys
  (`web/src/contrast.test.ts`), every rule's ring reaches 3:1 on the control pane's worst pixel, and its poison
  (`--kb-glass-neon`, or `--kb-glass-ready` for gold, set to `#202020`) falls under 3:1;
- `LABEL_RULES` names the same two; with the defaults and with each instance's keys, each label reaches 4.5:1 on its
  fill, and its poison (`--kb-glass-field` set to `#ffffff`, which lightens both fill stops) falls under 4.5:1;
- the Salty primary's resting rule is as on main, and a disabled primary is still drawn by the disabled rule.

The tokens' plain defaults in `engine/ui/glass/tokens.css` are white for the neon, the pale, the violet and the gold, and
`#111` for the field: the defaults' ring is near white, and their label is white on a gray top, which the session measured
at 4.94:1 (15:1 at the foot). No default changes; if one fails a ratio in the build, the builder reports it, and the
defaults change only on the owner's word.

Acceptance: by eye: on Storybook's "Boards/Glass parts" story, a plain primary and a ready primary at rest are the ring
and fill of `docs/mockups/2026-12-12-glass-primary-button-between-form.png`'s BC2 (gold in the same recipe), light to
the shared lit fill under the pointer and the keys, and are the dashed edge when disabled; a Salty primary is unchanged;
and on "Boards/00 Front door", Register beside Sign in matches BC2 in
`docs/mockups/2026-12-12-glass-primary-button-between-hud-main.png` and `-between-hud-phone.png`.

## Review focus

- Every screen that draws a primary over art or a post (`data-kb-over`): the face must stay the opaque recipe there and
  never fall back to the frosted control face, which only the cascade's order guarantees.
- A screen that styles its own primary (`.kb-opening-gold`, the Vending Machine's Salty buttons, any class a screen adds
  over `.kb-glass-button[data-kb-kind='primary']`): the new `background` shorthand and the custom properties must not leak
  a ring or a fill into a face that draws its own.
- A busy primary (`aria-busy`, the spinner in place of the label): it keeps the resting face, and the spinner's ink must
  read on the fill as the label does.
- The tokens' plain defaults, for an instance that sets few tokens: white neon and gold mixed into `#111` put white words
  on a light top. The engine's test holds them; a reviewer checks the result is still a sensible face.
