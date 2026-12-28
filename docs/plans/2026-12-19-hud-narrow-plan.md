Record, written 2026-12-19.

# The phone HUD on the narrowest phones: plan

Carries out `docs/plans/2026-12-19-hud-narrow-design.md` (issue #2043). One PR from `main`, at d3219ab1 or later. Its
acceptance pack is `docs/plans/2026-12-19-hud-narrow-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-19-hud-narrow-acceptance`).

The task goes test first: the builder's own failing test, its red run, then the code. During the task run only the
tests for the changed code. After it run `npm run typecheck` and `npm run build` once, and the PR's e2e specs with
`node tools/test-e2e.mjs <files>`, with the tails in the PR. No database, bucket or connector is touched.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Engine only (`engine/ui/frame/frame.css`, `e2e/`). No interface is added.

**The world.** The glass. No screen, flow or copy is added.

**The masks.** Nothing is sent; the layout reads only the window's width and the text size.

**Ways out.** No state is added.

## Task 1. The bell and Menu at 48px, the avatar back from 372px, the picker in the empty column

Model: sonnet

**Files:**

- `engine/ui/frame/frame.css`:
  - The phone buttons' shared rule (`.kb-hud-alerts, .kb-hud-menu, .kb-hud-hand`, "one kind of box") keeps `min-width:
    60px` for Hand alone; the bell and Menu take `min-width: 48px` by one rule, so the two stay one width. The block
    comment above it says so, and that the least width, not the padding, is what sets the two (each holds a 22px
    glyph).
  - The avatar's media query becomes `@media (max-width: 371px)`, and its comment is rewritten: the bound was 380, then
    386 when the bell took Menu's width (#2018), and is 372 now that the bell and Menu are 48px (#2043), leaving the
    picker 96px at 372 with the avatar and at 320 without it.
  - In that media query, the picker takes the avatar's column as well as its own: at 100% text `grid-column: 1 / 3`
    on `.kb-hud-swap`, and past 100% text `grid-column: 1 / -1`, each under a selector that wins over that size's own
    place (`grid-column: 2`, and `.kb-hud .kb-hud-swap { grid-column: 2 / -1 }`). Not `grid-column-start: 1` alone:
    the one-row place's end is `auto`, so the picker would span only the empty avatar column (the test-writer's run
    found Pipewrench broken at 320 to 323px that way).
  - The cluster's block comment ("The buttons' cluster") and the armed rules' comments are brought to the new widths
    (the cluster 184px at 100% text, the armed state the wider).
- Existing tests the builder brings to the new truth (builder's specs, not laid tests, so no amendment):
  - `e2e/phone-hud-buttons.spec.ts`: the Pipewrench cases' header comment and range (the avatar's bound, 372). Its
    width formula holds as written.
  - `e2e/glass-text.spec.ts` (:374, "the HUD keeps its geometry › at 390"): the picker is 114px where it was 98.
  - `e2e/boards/02-phone.ts` and `e2e/boards/05-phone.ts`: the bell's, Menu's and Hand's places in the cluster, and
    their comments (the bell 48px where the board draws 52).
  - Any other spec the e2e run finds reading the 60px bell or Menu, or the 386px bound; each listed in the PR.
- The builder's own tests first: a `hud-sealed.test.tsx`-style or e2e case of the builder's choosing, red on main.
- The PR carries before and after pictures at 320, 339, 360 and 372px, armed and not, at deviceScaleFactor 2.

Boundary: engine/ui/frame/frame.css

Spec: read in the end-to-end build on the demo world at `/b/general`, the phone layout (`:root[data-kb-layout='phone']`),
the window 844px tall. "Armed" is the hand's Stick Around card armed (the Hand button pressed, the card's button in
the sheet pressed, `.kb-hud-hand[data-kb-armed]` showing). The picker is the HUD's combobox named "Posting as", with
Pipewrench selected. Widths are read with each button's skew transform taken off.

1. **Pipewrench stands whole.** At every width from 320 to 440px by 1px, at 100% text, with no card armed and with
   Stick Around armed: the drawn name (`.kb-hud-picked`) is "Pipewrench" on one line, no word broken inside, and the
   element is not clipped (`scrollWidth <= clientWidth`). Red on main from 320 to 338px.
2. **The bell and Menu are 48px.** At widths 320, 360, 412 and 768, at text sizes 100 and 150
   (`data-kb-text-size` on the root), with no card armed: Alerts (`.kb-hud-alerts`) and Menu (`.kb-hud-menu`) are
   each 48px wide (within 2/64px) and 48px tall. Red on main (60px wide).
3. **Every button is at least 48 by 48.** At the same widths and sizes, with no card armed and with Stick Around armed:
   every visible button of the cluster (the bell when shown, Menu, Hand) is at least 48px wide and 48px tall. `[holds]`
4. **The avatar's bound.** At 100% text: the avatar (`.kb-hud-avatar`) is not drawn (`display: none`) at 320, 339, 360
   and 371px, and is drawn at 372, 385, 390 and 412px. Red on main at 372, 385.
5. **The picker takes the hidden avatar's column.** At 320 and 360px, at text sizes 100 and 150: the picker's
   (`.kb-hud-swap`) left edge is the bar's (`.kb-hud-bar`) left edge plus its left padding (within 2/64px). Red on
   main (8px further in).
6. **The cluster at 100% text.** At 320, 372 and 412px, at 100% text: the cluster (`.kb-hud-side`) is 184px wide
   (within 2/64px), with no card armed and with Stick Around armed. Red on main (200px).

Acceptance: `e2e/hud-narrow.acceptance.spec.ts`

## Review focus

- **The late settlement's note** (#2021) sits under the buttons, as wide as the cluster, which is now 16px narrower:
  check its words still wrap cleanly at 320px.
- **A renderer that sets the name wider.** The spare at 320 and 372px is about 5px; check the board moments on a phone
  at 372px (`e2e/onboarding-polish.spec.ts`) and that no spec pins the old 386px bound.
- **The bell's count badge** stands over the bell's corner (`right: -8px`); at 48px check it does not cover Menu's
  border or focus ring.
- **Past 100% text** the picker's new start (column 1) and the cluster's own row: check the row at 200% text on a 320px
  phone, armed and not.
