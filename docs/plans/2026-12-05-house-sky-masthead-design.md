Record, written 2026-12-05.

# House's masthead in the mockup's bright sky: design

A revision of `docs/plans/2026-12-05-house-sky-design.md`, made during its build with the owner. The plan is
`docs/plans/2026-12-05-house-sky-masthead-plan.md`.

That design's section 3 held the masthead's ground on every stop, so the built banner ran from a middle sky to a deep
one, a step deeper again once the glass's vignette was measured over it. The owner, on seeing it: "Blue masthead looks a
bit different from the mockup, was this a contrast issue? I think it loses a bit without the brighter blue. I would be
willing to make an exception on contrast considering the stakes - the user who can't read it loses essentially nothing
but the name of the site they already know they are on." The board is
`docs/research/2026-12-05-house-logo/house-logo-coin.html`: its masthead is a radial sky from a pale corner
(`#a8d2fa`) at the name, through `#5d9ee6`, to `#2f6bbd` and `#255aa3`, with white pinstripes over it.

## 1. Decisions

1. **The site's name and tagline are decorative text, held to no contrast ratio.** The name is a logotype, which
   WCAG's contrast criterion exempts; the tagline is the owner's exception: "this is in effect decorative text, user
   understanding does not meaningfully fall from it being a bit harder to see." It is written into CLAUDE.md's "An
   accessible path costs what the obstacle costs", so every theme may letter them as its look asks. Weighed: a navy
   tagline that holds 4.5:1 on the pale corner; white with a navy edge, which the checks cannot measure.
2. **Everything else on the masthead holds as before.** The focus ring holds 3:1, the loading status ("Opening …"
   beside the meter) and the search hold 4.5:1, on the ground they actually stand on.
3. **The bright corner is a glow over the banner's ground, smaller on a phone** (the owner chose it among three). A
   phone sets the loading status right under the name, so there the glow ends above the status's row; at a desk the
   status stands at the banner's right, clear of it. Weighed: a sunken field for the status at every width; a navy
   status on a phone.
4. **House's focus ring on the banner is black,** which holds 3:1 on every stop of the board's sky (3.07:1 at its
   deepest, `#255aa3`).

## 2. What the engine gains

- **`--kb-banner-glow`** (and `--kb-banner-glow-phone`), default `none`: a layer drawn over the banner's ground and
  under its art and scene. Its stops may be translucent, drawn over the ground. It is decoration: no text pair reads it,
  because only the name and the tagline stand on it, which `e2e/board-width.spec.ts` proves on the rendered pixels of
  every other word on the banner. The banner's focus ring is held on it too, each stop laid over each of the ground's.
- **The logo's and the tagline's pairs leave `PAIRS`.** The decision is the engine's, not House's, since a logotype is
  exempt by the standard itself and the tagline by the rule.
- **The board-width check reads no word of the masthead.** It still reads every other word on the banner.

## 3. The layers

- **Engine:** the glow tokens and their layer, the pairs, the focus ring held on the glow.
- **Instance:** House's base sky, its glow at a desk and on a phone, the black ring, and the logo and tagline in the
  board's colors (`#ffffff` and `#d3e8ff`, the tagline `#e8f2fe`).

## 4. The rules

- **Accessibility.** As section 1; the masthead's link keeps its real text and its ring.
- **Masks, ways out, releases, scale.** Nothing changes from the House sky design.
