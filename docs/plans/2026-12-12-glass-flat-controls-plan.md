Record, written 2026-12-12.

# The glass's controls, flat: plan

Carries out `docs/plans/2026-12-12-glass-flat-controls-design.md`. One PR from `main`, opened after #1641 has merged:
Tasks 2 to 5 change rules and tests #1641 writes (`parts.css`'s primary, `BORDER_RULES`, `LABEL_RULES`,
`web/src/contrast.test.ts`), and the plan names them as they stand on #1641's head. Its acceptance pack is
`docs/plans/2026-12-12-glass-flat-controls-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-12-glass-flat-controls-acceptance`). The pack touches only a new
file, so it was written and proved red against `main` before #1641.

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code (`npx vitest run <file>`). Run `npm run typecheck` and `npm run build` once after the last
task, with the tail in the PR. No database, bucket or connector is touched.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Every task is engine (`engine/ui/`). Task 5 also edits `instances/divided-world/ui/glass.json`, the
instance's own values for tokens the engine names; the composition side's contrast test (`web/src/contrast.test.ts`)
reads each instance's keys and strengths, as it does after #1641.

**The world.** The glass. The look is the design's sections 3 to 6 and its three pictures under `docs/mockups/`
(`2026-12-12-glass-flat-controls-context.png`, `-states.png`, `-family.png`). Where a picture and the design's text
differ, the text holds.

**The selectors.** `parts.css` writes each lit rule twice, for `:is(:focus-visible, :active)` on every device and for
`:hover` inside `@media (hover: hover)`, and names the lit host and the Choice's input beside them. Every lit rule
below keeps that shape and those selector lists; the plan gives a rule's body once.

## Task 1. The ink's module

Model: sonnet

**Files:** `engine/ui/glass/ink.ts` (new), `engine/ui/glass/ink.test.tsx` (new, the builder's),
`engine/ui/context.tsx` (`KayfaProvider` calls `useInk()`, so the ink listens wherever the engine's interface is
mounted: lit surfaces stand outside panes too, in the HUD's bar and on a post's reaction tiles).

Boundary: engine/ui/glass/ink.ts

Spec:

```ts
/** What the ink reads of a window. */
export interface InkWindow {
  readonly document: { readonly documentElement: Element };
  addEventListener(type: string, listener: EventListener): void;
  removeEventListener(type: string, listener: EventListener): void;
  matchMedia?(query: string): { readonly matches: boolean };
}
export interface Ink {
  /** Asks the ink to listen; returns what releases the hold. */
  hold(): () => void;
}
export function createInk(win: InkWindow): Ink;
/** The page's one ink, made on the real window at the first hold. */
export const ink: Ink;
/** Holds `source` (the page's ink by default) while the component is mounted. */
export function useInk(source?: Ink): void;
```

The acceptance tests reach `createInk` alone, with a window they make (an object that records its listeners and whose
`document.documentElement` is a real element) and real elements in the test's document. `ink` and `useInk` are the
builder's to test.

**Listening.** While at least one hold is out, the window has exactly three listeners of the ink's: `pointerdown`,
`keydown` and `animationend`, each added once however many holds are out. When the last hold is released all three are
removed, by the same function each was added with. Calling a release twice releases once. Before the first hold and
after the last release the window has none.

**Motion off.** The ink starts nothing while motion is off: the root's `data-kb-motion` is `reduce`; or it is not
`full` and `win.matchMedia('(prefers-reduced-motion: reduce)').matches` is true. `data-kb-motion="full"` starts ink
whatever the media says. A window with no `matchMedia` is not reduced. This is read at each press, not at the hold.

**The control a press lands on**, from the event's target `T` (nothing is started when `T` is not an `Element`):

1. `T.closest('[data-kb-lit-host]')` if there is one (`LIT_HOST`, `light.ts`): the host.
2. else `T.closest('.kb-glass-button, .kb-glass-tab, .kb-glass-lit')` (`LIT_SELECTOR`, `light.ts`).
3. else, where `H = T.closest('.kb-glass-lit-host')` exists, `H.querySelector('.kb-glass-lit')`: the plate, and the
   press has no place of its own (the ink starts at the center).
4. else none: nothing is started.

For a `keydown` whose target is an `input`, the control is the input's next element sibling when that matches
`LIT_SELECTOR` (a Choice's face, a switch's), else rule 2 from the input (a label that wears `.kb-glass-lit` around its
radio), else none. Rules 1 and 3 are not read for an input.

A control that matches `:disabled`, `[aria-disabled='true']` or `[aria-busy='true']` starts nothing.

**A pointer's press.** A `pointerdown` with `button === 0`, of any `pointerType`. On the control, with
`r = control.getBoundingClientRect()`: sets the style properties `--kb-ink-x` to `${clientX - r.left}px` and
`--kb-ink-y` to `${clientY - r.top}px`, then the mark. For rule 3's plate the two properties are removed, not set. A
`pointerdown` with any other `button` starts nothing.

**A key's press.** A `keydown` with `repeat` false whose `key` is `' '` (Space), or `'Enter'` when the target is not an
`input`. On the control: removes `--kb-ink-x` and `--kb-ink-y`, then the mark. Any other key starts nothing.

**The mark.** The attribute `data-kb-ink` on the control: `'a'`, or `'b'` when it is `'a'` now (so a second press
before the first has ended changes the animation's name and restarts it; a third is `'a'` again).

**The end.** An `animationend` whose target is an element that has `data-kb-ink` and whose `animationName` starts with
`kb-ink`: removes the attribute and both properties from that element. An `animationend` with any other name, or on an
element without the mark, changes nothing.

| press | on | result |
| --- | --- | --- |
| `pointerdown`, button 0, at (130, 60), control's box at left 100, top 50 | `.kb-glass-button` | `--kb-ink-x: 30px`, `--kb-ink-y: 10px`, `data-kb-ink="a"` |
| the same again, before any `animationend` | the same | `data-kb-ink="b"`; a third, `"a"` |
| `pointerdown`, `pointerType: 'touch'` | `.kb-glass-tab` | as the first row |
| `pointerdown` on a `span` inside | `.kb-glass-lit` | the mark and the place are on the `.kb-glass-lit`, in its box |
| `pointerdown` on a cell inside | a row with `data-kb-lit-host` that holds a `.kb-glass-lit` link | on the row, in the row's box; the link is not marked |
| `pointerdown` on the card, outside its plate | `.kb-glass-lit-host` holding a `.kb-glass-lit` plate | the plate has `data-kb-ink="a"` and neither property |
| `pointerdown`, button 2 | `.kb-glass-button` | nothing |
| `pointerdown` | a `div` with none of the classes, no host | nothing |
| `pointerdown` | `.kb-glass-button` that is `disabled`, or `aria-disabled="true"`, or `aria-busy="true"` | nothing |
| `keydown` Enter | `.kb-glass-button` that had `--kb-ink-x` set | both properties removed, the mark set |
| `keydown` Space | an `input` whose next sibling is `.kb-glass-tab.kb-glass-lit` | the sibling is marked |
| `keydown` Space | an `input` inside a `label.kb-glass-lit`, no such sibling | the label is marked |
| `keydown` Enter | an `input` whose next sibling is `.kb-glass-tab` | nothing |
| `keydown` Enter with `repeat: true`; `keydown` `'a'`; `keydown` ArrowRight | `.kb-glass-button` | nothing |
| any press, root `data-kb-motion="reduce"` | `.kb-glass-button` | nothing |
| any press, no mark on the root, the media matches | `.kb-glass-button` | nothing |
| a press, root `data-kb-motion="full"`, the media matches | `.kb-glass-button` | the mark |
| `animationend`, `animationName: 'kb-ink-a'` | a marked control | the attribute and both properties are gone |
| `animationend`, `animationName: 'kb-motion-in'` | a marked control | unchanged |

Nothing but the control is written: not the root, not the target where it differs from the control.

**What the spec does not list** (the owner's answer of 2026-12-12, to the twelve cases the test-writer reported): a case
this spec does not list follows from its rules as written, and an input that cannot occur gets no test. So: a host that
is `aria-disabled` starts nothing, since the host is the control; a control is judged disabled by itself, never by the
input beside it; a `keydown` with no `repeat` is not a repeat; a key press inside a `.kb-glass-lit-host` marks its plate
at the center, by rule 3; a root mark that is neither `full` nor `reduce` leaves it to the media; the media is asked
with exactly `(prefers-reduced-motion: reduce)`; an `animationend` that reaches the window from a child of a marked
control is the child's, and changes nothing on the control; a hold after the last release listens again. A press with
no place, a throwing `matchMedia` and two inks on one window are not tested. These cases beyond the pack are the
builder's to test where its code touches them.

The builder's tests, each driven red first: `ink` makes its window's ink at the first hold and not before (importing the
module adds no listener); `useInk` holds on mount and releases on unmount; `KayfaProvider` holds the page's ink.

Acceptance: `engine/ui/glass/ink.acceptance.test.tsx`

## Task 2. The faces at rest

Model: sonnet

**Files:** `engine/ui/glass/parts.css` (the resting face's two rules over "A control at rest", the rules
`.kb-glass-button[data-kb-kind='primary']` and its `ready` and `salty` tones, the stepper's frame
`.kb-glass-stepper`, and the comments over each), `engine/ui/glass/tabs.css` (`.kb-glass-tab`'s face, its solid-face
rule, and `.kb-glass-tag[data-kb-tone='outline']`), `engine/ui/glass/border-contrast.ts` (`BORDER_RULES`, `LABEL_RULES`
and the header comment), `engine/ui/glass/parts.test.tsx`, `engine/ui/glass/Tabs.test.tsx` or the test that reads
`tabs.css` today, `web/src/contrast.test.ts`.

- **The hairline.** One custom property on the root's glass, read by every resting face, so the line is one value:
  `--kb-glass-control-edge: color-mix(in srgb, var(--kb-glass-text) var(--kb-glass-strength-strong), transparent)`,
  declared in `tokens.css` beside `--kb-glass-control-uses-fill` (a composed value, as `--kb-glass-focus` is, not a
  token an instance sets). A resting secondary and a tab become
  `border-color: var(--kb-glass-control-edge); background: var(--kb-glass-control-uses-fill);`, and their solid faces
  (over art, `data-kb-pane-solid`, the high key) `background: var(--kb-glass-pane-solid)` with the same edge and no
  filter. The outline tag's ring and the stepper's frame take the same edge. No resting control keeps a
  `linear-gradient` on its border box.
- **The primary.** `.kb-glass-button[data-kb-kind='primary']` becomes
  `--kb-control-border: var(--kb-glass-line-frame); border-color: var(--kb-glass-neon); background: var(--kb-glass-neon); color: var(--kb-glass-ink-neon);`
  with no backdrop filter. The `ready` tone's rule is the same in `--kb-glass-ready` and `--kb-glass-ink-ready`. The
  `salty` rule is as it stands. The five `--kb-ring-*` and `--kb-fill-*` properties leave both rules. The frame-weight
  border stays so a primary is the size it is after #1641.
- **The contrast rules.** `BORDER_RULES` becomes the rules that carry the hairline: the resting button's and the tab's,
  each read through `--kb-glass-control-edge`. `LABEL_RULES` goes (a primary's ink on its fill is held by
  `tools/check-glass-contrast.mjs` through the ink tokens' `on` lists; the builder shows the three inks each list the
  tone's rest color and its lit-high color in both of Divided World's keys, and adds what is missing). The header
  comment gains the 2026-12-12 paragraph of the design's section 7 and says the 2026-12-05 answer is reversed.
  `labelContrast` and the ring's reading stay in the file, used by #1641's laid tests alone (the design's section 10).
- If the strong step does not reach 3:1 with the tokens' defaults or in an instance's key, the hairline is mixed at the
  dense step, and the PR gives both ratios. No default token changes without the owner's word.

The builder's tests, each driven red first:
- no resting rule of a button, a tab, the outline tag or the stepper holds a gradient, and each names the one edge;
- the plain, ready and Salty primaries' resting declarations are a fill of the tone and the tone's ink, and none declares
  a ring or a fill stop;
- every `BORDER_RULES` entry reaches 3:1 on the control pane's worst pixel with the defaults (`parts.test.tsx`) and in
  each instance's keys (`web/src/contrast.test.ts`); the poison, `--kb-glass-text` set to `#202020`, falls under 3:1;
- a disabled control is still the disabled rule's dashed edge with no fill, for each kind and tone;
- over art, under `data-kb-pane-solid` and in the high key a primary keeps its tone's fill (the cascade #1641's plan
  describes: the primary's rule stands after the resting faces' and is no less specific).

Acceptance: by eye: on Storybook's "Boards/Glass parts" story, at rest, a primary in each tone is one flat block with
dark ink as in `docs/mockups/2026-12-12-glass-flat-controls-states.png`'s section A, a secondary and every tab is the
control face in one flat line, and a disabled control is the dashed edge; no control at rest shows a graded edge or
fill.

## Task 3. Lit: the line and tint, the sheen and the ink

Model: sonnet

**Files:** `engine/ui/glass/parts.css` (every rule from "Lit: what the next press does" to the class tag's lit plate:
the neon's, the tones', the pressed rules, the high key's, forced colors'; `:where(.kb-glass-lit)`),
`engine/ui/glass/base.css` (the bloom's `filter: blur(12px)` rules for a lit control's `::after` leave; the ink's two
keyframes are written here beside `kb-motion-in`), `engine/ui/glass/tabs.css` (the header comment: a current tab's bar
is now drawn on a face that stays dark when lit), `engine/ui/glass/parts.test.tsx`,
`engine/ui/glass/Parts.board.stories.tsx` (a lit tile and a pressed state, if the story has none),
`e2e/glass-hover.spec.ts`, `e2e/glass-rest.spec.ts`.

One lit rule's bodies, in the neon; a tone's are the same with `--kb-tone-fill` for the neon, the tone's text color
(`--kb-glass-ready-text`, `--kb-glass-salty-text`) for the neon text color, and `--kb-tone-hi` for the lit-high color.
The tones gain `--kb-tone-text` beside the properties they set today; `--kb-tone-lo` and `--kb-tone-bloom` leave.

- **Lit, not a primary.** `border-color: var(--kb-glass-neon); background: color-mix(in srgb, var(--kb-glass-neon) var(--kb-glass-strength-soft), var(--kb-glass-field)); color: var(--kb-glass-neon-text);`
  no backdrop filter, no box shadow. An element that draws no border of its own (a `.kb-glass-lit` tile) takes the edge
  as an inset outline at the edge weight, so no box changes size when lit. Pressed: the same mix at the mid strength.
- **Lit, a primary.** `border-color` and `background` the lit-high color; the ink unchanged. Pressed: the lit-high color
  at the dense strength into `--kb-glass-text-hi`, as the pressed rule mixes today.
- **The sheen** is the `::before`: `inset: calc(var(--kb-control-border, 1px) * -1); z-index: -1; pointer-events: none;`
  and `background: radial-gradient(circle at var(--kb-light-x, 70%) var(--kb-light-y, 40%), var(--kb-glass-lit-shine), transparent 120px)`.
  It holds no fill: the fill is the element's own background now.
- **The ink** is the `::after`, drawn only on an element that has `data-kb-ink`: a 24px circle (the
  builder writes its size from a spacing step), centered at
  `var(--kb-ink-x, 50%) var(--kb-ink-y, 50%)`, `border-radius: 50%`, `z-index: -1`, `pointer-events: none`,
  `animation: kb-ink-a var(--kb-motion-enter, 380ms) var(--kb-motion-ease, ease-out) both`, and `kb-ink-b` for
  `data-kb-ink='b'`. Both keyframes are the same: from `transform: scale(0); opacity: 1` to a scale that covers a
  control of the widest button the glass draws, `opacity: 0`. Its color is `--kb-glass-text-hi` at the dense strength
  on a primary and the tone's color at the strong strength elsewhere. The builder confirms `--kb-motion-enter` is
  written where `--kb-motion-screen` is (`motion.ts`), and writes it there if it is not.
- **Clipping.** A lit control clips its pseudo-elements to its own box (`overflow: clip`; the builder checks nothing a
  button, a tab or a `.kb-glass-lit` element draws outside its box today is lost: the focus ring is an outline and is
  not clipped; the standings' row reaches past the table by design and is Task 4's).
- **The high key.** Lit, not a primary: `border-color: var(--kb-glass-neon)` at the frame weight (an inset outline
  where the element has no border), `color: var(--kb-glass-neon-text)`, the solid ground, both pseudo-elements
  `display: none`. Lit, a primary: its resting fill and a frame-weight edge in `--kb-glass-text-hi`.
- **Forced colors.** As now. The `::after` stays `display: none` whether or not the element is marked.
- **Motion off.** Task 1 starts no ink. The sheet also draws none
  (`:root[data-kb-motion='reduce']`, and `prefers-reduced-motion` where the root is not `full`), so a mark left by a
  setting changed mid-press draws nothing.
- **A class's tag that is a lit plate** keeps `--kb-tag-fill` and `--kb-tag-ink` when lit and takes the edge and the
  sheen; the rules that cleared its background when lit leave.
- `--kb-glass-lit-ink` is no longer set by any rule here. Task 4 removes its readers.
- `[data-kb-own-face]` stays in the selectors until Task 4 removes its one user.

The builder's tests, each driven red first:
- for each lit selector list as it stands today, the rule's body is the line and tint and holds no `linear-gradient`;
  a primary's is the lit-high fill; the pressed bodies are the steps above;
- no rule gives a lit control's `::after` a bloom, and `base.css` blurs none;
- with the defaults and in each instance's keys (`web/src/contrast.test.ts`): the lit edge and both high-key edges reach
  3:1 on the control pane's worst pixel; `--kb-glass-neon-text`, `--kb-glass-text` and `--kb-glass-text-2` each reach
  4.5:1 on the tint at soft and at mid, and each tone's text color on its tone's tint. Poisons: `--kb-glass-neon` set to
  `#202020` for the edge; `--kb-glass-field` set to `#ffffff` for the words;
  (amended in the build, the owner's word of 2026-12-12: the defaults' `--kb-glass-text-2` read 4.34:1 on the mid
  tint, so the engine's default became `#e6e6e6`, 4.72:1; the design's section 7 records it);
  (amended in the build, the owner's words of 2026-12-12: every word the tint holds is also held to 4.5:1 on the soft
  tint with the sheen's peak over it, the shine's white at its alpha, the press exempt from the sheen's term; the shine
  is 0.12 in Divided World's standard key and in the tokens' defaults; `--kb-glass-hurt` and `--kb-glass-ban-text` are
  held on the soft tint only, named as the exempt pair, with a test that the list is exactly those two; and Divided
  World's ban text lightened to read on the soft tint with the sheen; the design's section 7 records each);
- the ink's rule is on `[data-kb-ink]` alone, names both keyframes, and is not drawn in the high key, in forced colors
  or with motion off;
- `e2e/glass-hover.spec.ts`: hovering a secondary, a tab and a `.kb-glass-lit` tile changes its border color and its
  background and leaves its box where it was; hovering a primary changes its fill; a press on a button leaves
  `data-kb-ink` on it until the animation ends, and with motion off leaves none.

Acceptance: by eye: on Storybook's "Boards/Glass parts", under the pointer and under the keys a secondary, a quiet
button, a tab, a Choice's face and a switch take the neon edge, neon words and a faint tint with the sheen following
the pointer, as in `docs/mockups/2026-12-12-glass-flat-controls-family.png`; a primary in each tone lifts to a lighter
flat fill; a press sends one hard-edged disc out from where it landed and a press from the keys from the center; with
Motion set to Off no disc is drawn; in the high key a lit control is a 2px edge with no tint, sheen or disc.

## Task 4. The screens

Model: sonnet

**Files:** each sheet that reads `--kb-glass-lit-ink` (`engine/ui/account/account.css`, `engine/ui/cards/kit.css`,
`lens.css`, `marks.css`, `visit.css`, `engine/ui/characters/characters.css`, `engine/ui/frame/frame.css`,
`engine/ui/reactions/reactions.css`, `engine/ui/vending/vending.css`, `engine/ui/wardrobe/wardrobe.css`,
`instances/divided-world/ui/present-for-you/present.css`, and any the build's grep finds beside them) and the tests
that assert it (`engine/ui/cards/kit.test.tsx`, `lens.test.tsx`, `engine/ui/characters/TurnDialog.test.tsx`,
`engine/ui/wardrobe/Wardrobe.test.tsx`, `engine/ui/glass/parts.test.tsx`, `e2e/glass-lit-ink.spec.ts`);
`engine/ui/rankings/rankings.css` and `engine/ui/glass/base.css` (the standings' lit row and its bloom);
`engine/ui/vending/opening.css` and `engine/ui/vending/PackOpening.tsx` (the gold button);
`engine/ui/glass/parts.css` (`[data-kb-own-face]` leaves every selector).

- Each `color: var(--kb-glass-lit-ink, X)` becomes `color: X`. Where a screen's words inside a lit element are a color
  Task 3's test does not hold on the tint (a hurt color, a loss color, a class's ink), the builder adds that color to
  the tint's contrast test, and reports any that falls under 4.5:1 to the owner before changing a color.
- `e2e/glass-lit-ink.spec.ts` asserted that words inside a lit element take the dark ink. It is rewritten to what holds
  now: inside a lit tile each of those words keeps its resting color, and reads at 4.5:1 on the tint as the page draws
  it. The file keeps its name only if the build finds no better one; a rename is a tidy the PR names.
- The standings' row: `--kb-row-fill` becomes the tint, the row's cells keep their own inks (`--kb-row-ink` leaves),
  the edge is the neon along the row's skewed box, the sheen stays where the light is in the row's box, and
  `--kb-row-bloom` with its `::after` blur in `base.css` leaves. The row keeps its reach past the table and its cut
  corners. The ink is drawn in the row's own box (Task 1 marks the row, which is the `data-kb-lit-host`).
- The pack opening's gold button: `PackOpening.tsx` passes `tone="ready"` and drops `className="kb-opening-gold"`'s
  face and `data-kb-own-face`; `opening.css` keeps only what is layout (the phone's `flex`). Its resting glow
  (`box-shadow: 0 0 18px …`) leaves with the face: the design keeps a glow for "just earned" alone.

The builder's tests, each driven red first: no sheet under `engine/ui/` or `instances/` names `--kb-glass-lit-ink` or
`data-kb-own-face`; the standings' lit row holds no gradient fill and no bloom; the gold button is a `ready` primary.

Acceptance: by eye: on Storybook's stories for the roster, the hand and the lens, the reactions' picker, the Vending
Machine and the standings, a lit tile, plate or row keeps every word in its own color on the tint and none turns dark;
the standings' lit row is the line and tint across the row with its cut corners; the pack opening's gold button is the
flat gold block and lifts when lit.

## Task 5. The tokens that leave

Model: sonnet

**Files:** `engine/ui/glass/tokens.css`, `instances/divided-world/ui/glass.json` (both keys),
`engine/ui/glass/apply.ts` and its test if they list tokens, `tools/check-glass-contrast.mjs` and
`tools/test-glass-contrast.mjs` (a case that names `--kb-glass-lit-lo`), `e2e/glass-rest.spec.ts` and `e2e/glass-rest.ts`
(the probe of the two lit fills). The glass plan that first listed the tokens
(`docs/plans/2026-10-30-glass-to-the-boards-plan.md`) is a record and is not edited.

- `--kb-glass-lit-lo`, `--kb-glass-lit-salty-lo` and `--kb-glass-lit-ready-lo` leave the defaults, the instance's two
  keys and each ink's `on` list. `--kb-glass-bloom-salty` leaves if the build's grep finds no reader;
  `--kb-glass-bloom` (the seam) and `--kb-glass-bloom-ready` (`.kb-glass-earned`) stay.
- Each ink's `on` list names its tone's rest color and lit-high color (Task 2 checked them).
- The check that holds the token list closed, and its self-test, are updated in the same commit, and the self-test is
  shown red on a `glass.json` that still sets a token that left.

The builder's tests, each driven red first: no sheet reads a token that left; `tools/check-glass-contrast.mjs` passes
on both keys; its self-test's case for an ink on a lit fill names the lit-high color.

Acceptance: by eye: none of its own; the build's tail shows `tools/check-glass-contrast.mjs` and
`tools/check-ui-tokens.mjs` passing, and Tasks 2 to 4's stories look as they did before this task.

## Review focus

- Every `.kb-glass-lit` surface outside the stories (about twenty call sites: the HUD's bar, a post's reaction tiles,
  the wardrobe's swatches, Present For You's tiles): lit no longer covers the element's own background with a fill, so a
  tile that relied on the neon block to hide what is under it (an image, a class color) now shows it through a tint or
  not at all. A reviewer opens each.
- `overflow: clip` on a lit control: anything a screen positions outside a lit element's box (a badge, a count, a
  tooltip's anchor) is cut while it is lit or marked.
- The ink's listeners are on the window for the life of the app: one `pointerdown` handler runs on every press anywhere,
  including on a post. It must do one `closest` and return, and never read layout unless a control was found.
- A press that navigates or closes (a link tab, a dialog's button): the control may leave the page before
  `animationend`, so no cleanup may depend on it, and a control reused by React with a stale `data-kb-ink` must not
  replay.
- A touch screen: `:active` lights a control without `:hover`; the ink's color is chosen by the kind at rest, so a
  primary's white disc and a secondary's tone disc must each read on the face `:active` gives it.
- The tokens' plain defaults (white neon, `#111` field): the tint and the words on it for an instance that sets few
  tokens.
