# The glass's screens: plan

Record, written 2026-12-03. Carries out step 2b of `docs/plans/2026-12-03-glass-language-design.md` (its sections are
cited as §N), task by task: every glass screen but Season moves onto the parts step 2a built, each screen's own glow,
tab row, chip, stat rows, button and panel goes, and the tiers the look defines (the edge, the glass fills, the bloom,
color mixed at a strength) join `tools/check-ui-tokens.mjs` with no allowlist. It starts after
`docs/plans/2026-12-03-glass-look-plan.md` (step 2a) has merged.

It was written the same day as step 2a's plan, at the owner's word ("continue to 2b's plan"), so before the parts
exist. It names each part as step 2a's plan does. Where 2a's build spelled a prop, a class or a token differently, the
build's spelling is used and this plan's is read as the same thing. Where a part cannot do what a task here needs,
Task 1 says what it gains; anything a part would need beyond Task 1 is asked of the owner, not built around.

The look's reference is `docs/research/2026-12-03-glass-language/glass-look.html`, as for step 2a: the design wins on
what is decided, the board on how it looks. Its second and third screens (My characters, Settings) are the reference
for Tasks 3 and 4.

Every task is test first: the test named, its red run recorded, then the code, then the green run. All of it is
drawing. There is no SQL, no migration and no deployed service. No state a player, a character or a post can be put in
is added. No response, payload, Realtime event or timing changes, so nothing here could be computed from a private
fact; "Yours" and a player's own class stay shown only to the player they belong to, as today. No stored setting
changes shape. No word a player reads changes; where a task moves words (a count into a fact strip), it says so.

The layers: every part, every class and every check is engine. Every value (the strengths, the line weights, the
bloom's tones) is Divided World's, in `instances/divided-world/ui/glass.json`, carried by `GlassTheme`
(`engine/ui/types.ts`). The instance's own stylesheets are not read by the check (§11); Task 7 names the four of them
that draw a selection and changes them by hand.

Checks changed, each with its poison: `tools/check-ui-tokens.mjs` (Task 2), `tools/check-glass-contrast.mjs` (Tasks 1
and 6), `e2e/glass-text.ts` (Task 11). One new spec, `e2e/glass-rest.spec.ts` (Task 2), with its row in
`e2e/cost.json`.

The order: 1, then 2, then 3 to 10 in any order, then 11. One PR for Tasks 1 and 2, one for each of Tasks 3 to 10,
one for Task 11; each leaves `npm run build` and the end-to-end suite green, which the two pending lists of Task 2
make possible. The build session may join PRs where two tasks share a stylesheet.

What every task may assume, from the code as it stood on 2026-12-03 and from steps 1 and 2a as planned:

- **The parts (step 2a).** `Pane` (`kind`, `cut`, `as`; `.kb-glass-pane`, `-face`, `-edge`; `data-kb-pane`), `Tabs`
  (`as="tablist" | "nav"`, `direction`, `items`, `current`, `onSelect`; a tab is `.kb-glass-tab`), `Tag`
  (`tone="yours" | "outline" | { class }`), `Stats` and `Stat`, `Seam`, `PageHead` as the title lockup, the lit state
  (`.kb-glass-button`, `.kb-glass-tab` and `.kb-glass-lit` under the pointer, the keys or a press), the light
  (`useLight`), and `GlassButton`'s three kinds with their new looks.
- **The tokens (steps 1 and 2a).** Type roles, weights, leadings, trackings, the spacing scale, the measures, the
  chamfer steps; the fills `--kb-glass-pane`, `-pane-solid`, `-bar`, `-control`, `-slab-*`; the edge
  `--kb-glass-edge-hi`, `-edge-lo`, `-edge-warm`; `--kb-glass-bloom`; the lit and seam tokens.
- **The check (step 1).** `tools/check-ui-tokens.mjs` reads every stylesheet under `engine/ui/` by its world
  sections, holds a glass section to the landed tiers (`tierFaults`), and skips the drawn objects (`OBJECTS`, nine
  files, §11). Step 1's `PENDING` list is gone.
- **The old classes still stand.** `.kb-glass-cut-panel` and `.kb-glass-cut-dialog` (`engine/ui/glass/base.css`), the
  four translucent tokens `--kb-glass-panel-soft`, `-panel`, `-panel-strong` and `-sheet`, and `ClassChip`
  (`engine/ui/characters/ClassChip.tsx`) are what the screens of this plan still use when it starts.
- **The guards.** `e2e/glass-hover.spec.ts` holds every control on every glass screen to a visible change on hover and,
  from step 2a, holds that moving the pointer from one button to another changes no third. `e2e/glass-text.spec.ts`
  judges each line against its calm, its pane or a panel as solid as the calm. `e2e/a11y.spec.ts` and
  `e2e/glass-layout.spec.ts` read every board story. `e2e/boards.spec.ts` holds each screen to its board's landmarks;
  a decided departure is recorded in the screen's manifest under `e2e/boards/` (`buildShift`, a `box` mode,
  `buildSize`, `buildType`). `npm run shots` takes and compares the picture sheets.
- **The Vending Machine's body is the instance's drawing.** `instances/divided-world/ui/vending/vending.css` draws the
  machine (its body, sign, display, coin slot and tray) on parts the engine marks `data-kb-art`. It is a drawn object
  and no task here touches it.

## What the owner decided for this step

Asked with a picture of the HUD with and without its glows, and answered "Ambient goes, earned stays":

- **A halo that is only atmosphere goes everywhere**, the HUD and the Vending Machine included. Their layout, their
  colors and their shapes are untouched.
- **The one bloom is also drawn on what was just earned.** The Settlement's new rank, its new pip and its Turn keep
  a gold bloom. The rule is: bloom on the lit control, on a seam's hot spot, and on what was just earned.

The session's readings of that answer, and of the reference board's Settings (Task 4), which the owner confirmed:
"Agree with your 5 readings" (the design's §2, item 15).

- **A spend stays filled.** The HUD's Hand, the Vending Machine's Buy and Your Hand, and the play form's Play are
  Salty pink fills at rest today. They stay filled: Salty's fill says the press costs, which is true at rest, where
  cyan's fill says the pointer is here (§8). Under the pointer or the keys a spend brightens by the light's shine and
  takes the bloom in Salty.
- **Gold follows cyan's model.** A control in gold (a New Character slot, the Settlement's actions) is a gold border
  and gold ink at rest and a gold fill only under the pointer or the keys.
- **The Vending Machine's title stays its own.** It keeps its place, its gold and its cap, loses its halo, and does
  not take the title lockup, which would change its shape. This reverses one cell of §9's table.
- **A light that marks a state becomes paint.** The armed card's plate, a chosen tile and a selected card each lose
  their glow and keep the border, frame or fill that already says the same thing.
- **The HUD's recast flare keeps its edge and loses its glow.** When a new mask takes the HUD's plate, the plate's
  edge still flares white and cools; the blurred shadow around it goes. A recast is not earned.

## The conversion, once

Each of Tasks 3 to 10 applies this table to its files. A task's own table lists what it holds; where it is silent,
this one decides.

| A screen has today | It becomes |
|---|---|
| `.kb-glass-cut-panel`, `.kb-glass-cut-dialog`, or a box of its own with a dark translucent fill and a border | `Pane`, with the same cut. On the air: `kind="pane"`. Over anything that is not air (art, a post, the board, a scrim): `solid` (Task 1) |
| A row of `GlassButton`s switched between `secondary` and `primary`, or a row of its own tabs | `Tabs` in the form its ARIA has today: `tablist`, `nav`, or `toggles` (Task 1). No ARIA role changes |
| A row of native radios drawn as faces | `Choice` (Task 1) |
| A chip of its own (a class, "Yours", a state word) | `Tag` |
| A list of labels and values | `Stats`; a form row (a label and its control) wears `.kb-glass-stat-row` (Task 1) and keeps its `label` |
| A `button` or link of its own with words on a skewed face | `GlassButton`, in the kind and tone it means |
| A control with a shape of its own (a tile, a card, a slot, a row) | It keeps its shape and takes `.kb-glass-lit` on the part that lights: the whole of it, or its name plate where it holds art (§8) |
| A `:hover`, `:focus-visible` or `:active` rule of its own that changes a color, a shadow or a filter | Deleted: the lit state draws it. A rule that moves or reveals something (a tooltip, an underline on a text link) stays |
| A selected, chosen or current mark drawn as a fill or a glow | Cyan ink and a bar (a tab) or a cyan frame at `--kb-glass-line-frame` (a card, a tile); never a fill, never a glow |
| A blurred `box-shadow`, `text-shadow`, `drop-shadow()` or `blur()` | Gone if it is atmosphere or marks a state. `.kb-glass-earned` (Task 1) if it marks what was just earned. `.kb-glass-keyline` (Task 1) if it is a dark outline that keeps an icon legible |
| A border, an outline or a ring whose color is a `color-mix()` | An edge token whole: `-edge-lo` where the mix was under 25%, `-edge-hi` where it was more, `-edge-warm` at a pane's foot; or the color it meant whole (the neon, Salty, gold, a class's) where it marks a state |
| A border 1.5px or 2.5px wide | `--kb-glass-line-edge` (1px) or `--kb-glass-line-frame` (2px), the nearer, the wider on a tie |
| Any other `color-mix()` toward `transparent` or toward another token | The same mix at a strength step (`--kb-glass-strength-*`), the nearest, the stronger on a tie |
| `var(--kb-glass-panel-soft)` or `var(--kb-glass-panel)` | `--kb-glass-control` on a control's face; a `Pane` where it is a container |
| `var(--kb-glass-panel-strong)` or `var(--kb-glass-sheet)` | `--kb-glass-pane-solid` |
| `outline: 3px solid var(--kb-glass-text-hi)` restated on a focus rule | Deleted where `.kb-glass :focus-visible` (`base.css`) already reaches the element; `outline: var(--kb-glass-focus)` where it does not |
| An `h1` of its own on a glass page | `PageHead`, at the `display` role, but the Vending Machine's |

Every move or restyle of a board's landmark is recorded in that screen's manifest with the reason and the design's
section, the way step 2a's are. No landmark is dropped.

## The tokens

Named once here. Each is in both keys of `glass.json` where it is a color, with a plain default in
`engine/ui/glass/tokens.css`.

| Token | Value | What it is |
|---|---|---|
| `--kb-glass-strength-faint`, `-soft`, `-mid`, `-strong`, `-dense` | 8%, 14%, 35%, 55%, 80% | The five strengths a color is mixed at (`glass.json` `strengths`) |
| `--kb-glass-line-edge`, `-line-frame`, `-line-mark`, `-line-side` | 1px, 2px, 3px, 4px | The four line weights: a pane's edge and every hairline; a primary's border and a current frame; a tab's bar and the focus ring; a side tab's bar (`glass.json` `lines`) |
| `--kb-glass-focus` | `var(--kb-glass-line-mark) solid var(--kb-glass-text-hi)` | The focus ring, as an `outline` shorthand. Composed in `tokens.css`; the instance gives no value |
| `--kb-glass-bloom-salty`, `--kb-glass-bloom-ready` | Salty and gold at `--kb-glass-bloom`'s strength | The one bloom's two other tones: under a lit spend, and under a lit gold control and what was just earned |

In the high key the two blooms are transparent, as `--kb-glass-bloom` is.

The five strengths are the survey's: of the 56 mixes that are not a border's and not a glow's, the values cluster at
12 to 18, 50 to 60 and 72 to 84, with a tail under 10 and a few at 35 to 40. The borders' 94 mixes become edge tokens
and the glows' 68 go, which is what brings eighteen strengths of the neon down to five of anything.

**Retired by Task 11**, when no rule reads them: `--kb-glass-panel-soft`, `--kb-glass-panel`,
`--kb-glass-panel-strong`, `--kb-glass-sheet`; `.kb-glass-cut-panel` and `.kb-glass-cut-dialog`; `ClassChip`.
`--kb-glass-field`, `--kb-glass-field-2` and `--kb-glass-card`, the opaque wells an input or an avatar stands in,
stay.

## Task 1. What the parts gain

Model: sonnet

**Files:** `engine/ui/types.ts`, `engine/ui/glass/apply.ts`, `engine/ui/glass/apply.test.tsx`,
`engine/ui/glass/tokens.css`, `engine/ui/glass/base.css`, `engine/ui/glass/parts.css`, `engine/ui/glass/tabs.css`,
`engine/ui/glass/Tabs.tsx`, `engine/ui/glass/Choice.tsx` (new), `engine/ui/glass/Button.tsx`,
`engine/ui/glass/Pane.tsx`, their tests, `engine/ui/glass/Parts.board.stories.tsx`,
`instances/divided-world/ui/glass.json`, `tools/check-glass-contrast.mjs`, `tools/test-glass-contrast.mjs`.

**What:**
- **The tokens** of "The tokens". `GlassTheme` gains `strengths` (the five, each a percentage above 0 and under 100,
  in rising order) and `lines` (the four, in pixels, in rising order); `glassVars` writes them. The guard's
  `glassFaults` requires both and refuses a step missing, out of range or out of order. `--kb-glass-ink-salty`'s and
  `--kb-glass-ink-ready`'s `on` lists gain their lit fills, so the guard holds the dark ink on each.
- **`.kb-glass-lit:has(> input:focus-visible)`** (`parts.css`, `base.css`; the coordinator's answer on #1636, 2026-12-12): a label that wears `.kb-glass-lit` and wraps its own hidden radio (a class card, a wardrobe facing swatch, a Present For You tile) is lit when the keys are on the radio, through every rule a `Choice` face is lit by (the fill, the ink and the bloom; the high key; forced colors), with the focus ring drawn on the label, inside its edge.
- **`Tabs` gains `disabled` and `compact`** (the owner's answer on #1632, 2026-12-12): a `TabItem` takes `disabled`: the tab says `aria-disabled="true"`, takes no lit state, and a press on it selects nothing, in every form. What it does to the tab order: a tab list keeps one tab stop, on the current tab even if that is the disabled one (aria-disabled allows it), else on the first tab that is not disabled, else on the first, and its arrow keys, Home and End step over a disabled tab (Present For You's wardrobe tab while the wardrobe is read or empty is the case); a toggle that is disabled is no tab stop; a nav link that is disabled has no `href` and says `role="link"` with `aria-disabled`, so it is read as a link that is disabled and is no tab stop. `compact` is a prop on the row: the tabs share its width with less padding and no tracking, and keep a 44px target, so two fit a narrow panel (the play form's). Present For You's config tablist is `Tabs as="tablist" compact`.
- **`Tabs` gains `as="toggles"`**: buttons with `aria-pressed`, each a tab stop, the keys the browser's. It is what
  the Log's, Alerts' and the Settlement's character filters are today. Current is `aria-pressed="true"`, drawn as
  every current tab: cyan ink and a bar. And its `nav` form takes `mark="page" | "location"`, the value of
  `aria-current` on the current link (`page` as step 2a has it; `location` for a link to a section of the page).
- **`Tabs` toggles take `list`** (the owner's answer on #1554, 2026-12-11): the buttons are the items of a `ul` of `li`
  inside the group, which keeps its name and `aria-pressed`. The wardrobe's "Worn now" uses it. A `nav` takes `list` too
  (the owner's answer on #1594, 2026-12-11): its links are the items of a `ul` of `li` inside the `nav`, as Settings'
  rail was on main, so a reader hears how many there are. A tab list takes none.
- **`.kb-glass-lit-host`** (`parts.css`, `base.css`; the owner's answer on #1554, 2026-12-11): a focusable thing that holds a
  lit plate (the roster card) lights its descendant `.kb-glass-lit` when it is `:focus-visible` or `:active`, in the tones,
  the high key and forced colors, with `--kb-glass-lit-ink`; the pointer stays the plate's own.
- **`Choice` holds no art** (the owner's answer on #1554, 2026-12-11): a picture radio card, the wardrobe's gear and facing
  swatches and the class cards, stays a radio card that lights as a whole under "a control with a shape of its own".
- **`Choice`**: `<Choice label options={[{ value, label, hint? }]} value onChange direction="across" | "down" legendLevel? />`, a
  `fieldset` drawn as `role="radiogroup"` of native radios, each drawn as a tab's face (`.kb-glass-tab` on the face beside
  the input). It takes a `role` (`radiogroup` by default, or `group` where main's group of radios is a plain group, as the play form's "How to play it" is; added in Task 7, since a role change is a defect) and an optional legend heading level (`legendLevel`): with it the legend holds `<hN>label</hN>`, so a
  screen whose row labels are headings keeps them. Chosen is the current tab's drawing. The keys are the radios' own.
- **`GlassButton` gains `tone`** (`"salty"` or `"ready"`; none is the neon). `ready` is cyan's model in gold: at rest
  a `primary` is a gold border and gold ink, and lit it is the gold fill with `--kb-glass-ink-ready` and
  `--kb-glass-bloom-ready`. `salty` is a spend: a `primary` is the Salty fill with `--kb-glass-ink-salty` at rest, and
  lit it takes the light's shine and `--kb-glass-bloom-salty`. `.kb-glass-lit` reads the same tone from
  `data-kb-tone` on itself, so a tile or a slot lights in its tone.
- **`Pane` gains `solid`**: the face is `--kb-glass-pane-solid` with no backdrop filter, for a pane that stands over
  something that is not air (§5: a pane's backdrop is the air and nothing else). Its edge and its cut are a pane's. A
  solid pane's text is judged by the guards as text on `solidWorst`, which step 2a's guard already computes.
- **`.kb-glass-earned`** (`base.css`): one bloom behind the element, a blurred pseudo-element in
  `--kb-glass-bloom-ready`, the same size and blur as the lit control's. It is drawn at rest. Nothing else may be:
  the class is for what a player was just given (a rank, a pip, a Turn), and its header comment says so.
- **`.kb-glass-keyline`** (`base.css`): the dark outline that keeps an icon legible on a face, two
  `drop-shadow()`s of `--kb-glass-field` at 1.5px, as `.kb-lens-tab-icon` draws today. Off under forced colors.
- **`.kb-glass-scrim`** (`base.css`): a scrim that blurs what is behind it, `blur(5px) saturate(0.7)`, off where the
  platform asks for less transparency, as `.kb-tips-dim` does today. The scrim's color stays the caller's rule.
- **`.kb-glass-stat-row`** (`parts.css`): `Stat`'s layout and hairline for a `label` and its control.

**Tests first, red:** `Tabs.test.tsx` (`toggles`: each button has `aria-pressed`, every one is a tab stop, no arrow key
moves focus); `Choice.test.tsx` (a `fieldset` with a `legend`, native radios, `onChange` with the value);
`parts.test.tsx` (a `salty` primary has a fill at rest and a `ready` primary has none; `.kb-glass-earned` reads
`--kb-glass-bloom-ready` and no color); `Pane.test.tsx` (`solid` sets the mark the styles read); `apply.test.tsx` (the
eleven properties `glassVars` writes). `e2e/glass-hover.spec.ts` on the `Parts` story: hovering a `ready` primary
changes its fill.

**Poisons (`tools/test-glass-contrast.mjs`):** no `strengths`; a strength of 0 and one of 120; strengths out of
order; a `lines` step missing; a lit Salty fill on which `--kb-glass-ink-salty` falls under 4.5:1.

## Task 2. The look's tiers join the check

Model: sonnet

**Files:** `tools/check-ui-tokens.mjs`, `tools/test-ui-tokens.mjs`, `e2e/glass-rest.spec.ts` (new),
`e2e/glass-rest.ts` and `e2e/glass-rest.test.ts` (new), `e2e/cost.json`, and step 2a's own stylesheets
(`engine/ui/glass/base.css`, `parts.css`, `tabs.css`, `shell.css`, `calm.css`, `engine/ui/season/season.css`,
`engine/ui/rankings/rankings.css` where Season draws from it), converted here so the tiers land on something clean.

**What:** `lookFaults(file, text)`, run by `tokenFaults` on every glass section of every stylesheet not in `OBJECTS`.
Each fault names the file, the line, the value and what to use.

| Tier | In a glass section | Allowed |
|---|---|---|
| The bloom | A `box-shadow` or `text-shadow` layer with a blur radius above 0; a `drop-shadow()` or a `blur()` in `filter`; `backdrop-filter` with any value but `none` | Nowhere but the files of `LIGHT` below. A ring (`0 0 0 <width> <color>`, inset or not) is an edge, not a bloom |
| The edge: its color | `border`, `border-*`, `outline`, `outline-color`, `column-rule`, a ring's color | A `var()` of a `--kb-glass-*` color whole, or of a screen's own property the same file sets from one; `currentColor`; `transparent`; a system color under `forced-colors`. Never a `color-mix()` |
| The edge: its weight | The widths of the same properties | `var(--kb-glass-line-*)`, `0`, or a `calc()` of them. `outline` may be `var(--kb-glass-focus)` or `none` |
| A strength | Every `color-mix()` anywhere in a value | `color-mix(in srgb, <token> var(--kb-glass-strength-*), <token or transparent>)`; a literal percentage fails |
| The fills | `var(--kb-glass-panel-soft)`, `-panel`, `-panel-strong`, `-sheet`; the classes `.kb-glass-cut-panel` and `.kb-glass-cut-dialog` in a selector | Nothing: each fault names the fill or the part of "The conversion, once" |

- A screen's own custom property that feeds one of these is followed one step, as step 1's check follows
  `--kb-button-pad`.
- **`LIGHT`**, exported, each with its reason, as `OBJECTS` is: `engine/ui/glass/base.css` (the pane's blur, the lit
  control's and the earned bloom, the seam's, the keyline, the scrim) and `engine/ui/glass/calm.css` (the calm's
  feather). These are where the tier is drawn, as `tokens.css` is where a color is written. A path in `LIGHT` that is
  no tracked file fails. Nothing joins the list without the owner's word.
- **In a script** (`scriptFaults`): a string given to `boxShadow`, `textShadow`, `filter` or `backdropFilter` of a
  style object fails unless it is `none`.
  The owner's answer (#1545): `scriptFaults` skips `engine/ui/bbcode/render.tsx` by exact name, in `SCRIPT_SKIP` with its
  reason beside it, because a post's rendered BBCode is the board's world and `[glow]` and `[shadow]` are the player's own
  formatting. Its self-test drives a text-shadow in a glass script red, and a similarly named path, so the skip is the one
  file; a path in `SCRIPT_SKIP` that is no tracked file fails.
- **`LOOK_PENDING`**, for this plan's life only: the stylesheets not yet converted, by path. `lookFaults` skips them.
  Each of Tasks 3 to 10 removes its files, and Task 11 removes the list and the code that reads it. A path in
  `LOOK_PENDING` with no fault left fails, so the list cannot hold a converted file.
- **The rendered rule, `e2e/glass-rest.spec.ts`.** On every glass screen of `e2e/glass-screens.ts`, at rest (no
  pointer on the page, nothing focused), at 1440 and at 390:
  - no element's computed `box-shadow` or `text-shadow` has a blur, and no computed `filter` or `backdrop-filter`
    blurs, unless the element is a pane's face, a calm, a seam's bloom, `.kb-glass-earned`, `.kb-glass-keyline` or
    `.kb-glass-scrim`, or stands inside a drawn object (the roots of §11's objects, and `[data-kb-art]`);
  - no control (a button, a link, a tab, a radio's face, a summary) has a background that is the neon or one of the
    two lit fills. A spend's Salty fill is not read: it is allowed at rest.
  `glassRestFaults(facts)` in `e2e/glass-rest.ts` is the pure judge, with `e2e/glass-rest.test.ts`. The spec holds
  `REST_PENDING`, the screens not yet converted, by name; a screen in it that passes fails. Tasks 3 to 10 each remove
  their screens, and Task 11 removes the list.

**Tests first, red:** with `LOOK_PENDING` empty the real tree fails with a count for each tier; that run is recorded
in the PR as the size of the work, then the list is filled. `e2e/glass-rest.spec.ts` with `REST_PENDING` empty fails
on every screen but Season; that run is recorded too.

**Poisons (`tools/test-ui-tokens.mjs`):** one for each row (`box-shadow: 0 0 18px var(--kb-glass-neon)`;
`text-shadow: 0 0 30px …`; `filter: drop-shadow(0 0 8px …)`; `filter: blur(4px)`; `backdrop-filter: blur(5px)`;
`border: 1px solid color-mix(in srgb, var(--kb-glass-text) 22%, transparent)`; `border: 1.5px solid
var(--kb-glass-neon)`; `outline: 3px solid var(--kb-glass-text-hi)`;
`background: color-mix(in srgb, var(--kb-glass-neon) 14%, transparent)`; `background: var(--kb-glass-panel-strong)`;
a selector naming `.kb-glass-cut-panel`), a local property fed a literal mix and then used as a border, a style
object with `boxShadow: '0 0 12px red'`, a path in `LIGHT` that does not exist, and a `LOOK_PENDING` file with
nothing left to convert. And, clean: each allowed form, a ring at a line weight in a token's color, a board section
holding a blurred shadow, an `OBJECTS` file holding anything, and a `LIGHT` file holding a blur.
**Poisons (`e2e/glass-rest.test.ts`):** a button whose background is the neon at rest; a heading with a blurred
`text-shadow`; the same heading inside `[data-kb-art]` passing; `.kb-glass-earned` passing; a `REST_PENDING` screen
with no fault.

## Task 3. Characters, the wardrobe and the profile editor

Model: sonnet

**Files:** `engine/ui/characters/` (`Characters.tsx`, `NewCharacter.tsx`, `ClassCards.tsx`, `TurnDialog.tsx`,
`CharactersFailed.tsx`, `characters.css`, their tests and stories), `engine/ui/glass/Carousel.tsx`,
`engine/ui/wardrobe/` (`Wardrobe.tsx`, `wardrobe.css`), `engine/ui/profile-edit/profile-edit.css` (its glass
sections), `e2e/boards/10-roster.ts`, `e2e/boards/06-turn.ts`, the cosmetics boards' manifests.

**What:** the reference board's second screen.

| Today | Becomes |
|---|---|
| `.kb-roster-card[aria-selected='true']`: a 2px neon ring and a 30px glow; its hover | A cyan frame; the card's name plate takes `.kb-glass-lit` (§8: a thing with art lights its name plate) |
| The roster's `tablist` (`Characters.tsx`, the cards' row) and `Carousel.tsx`'s dots | They keep their roles; their current marks become the frame and a bar |
| The roster's panel (`.kb-glass-cut-panel`), its stats `dl.kb-roster-facts`, the Turn dialog's `dl.kb-turn-facts` | `Pane`; `Stats` |
| `.kb-roster-turn-button` (its own skewed button with a 30px glow), `.kb-roster-more`, `CharactersFailed`'s `.kb-button` | `GlassButton` |
| `.kb-roster-class`, the class chips of `ClassCards` and the Turn dialog | `Tag` with the class's tone |
| `ClassCards`' `radiogroup` (each class card holds art and marks) | It stays a radio card (a label around a native radio) that lights as a whole (`.kb-glass-lit`); chosen is the cyan frame at `--kb-glass-line-frame`, no glow; the `radiogroup` role is unchanged (the owner's answer on #1554, 2026-12-11) |
| The Turn dialog's choice options (`.kb-choice-option[data-kb-chosen]`), the Turn's toggle | `Choice`; chosen is the cyan frame, no glow |
| A New Character slot | At rest, the frosted face of a resting control (the `control` pane kind: its fill, blur and saturate) under its dashed gold border, so it is glass and not an outline floating on the haze (the design's §2, item 17). `.kb-glass-lit` with `data-kb-tone="ready"`: it lights gold (§8) |
| The halos on `.kb-roster-panel-name`, `.kb-class-name[data-kb-large]`, `.kb-turn-portrait`, `.kb-turn-portrait-name`, `.kb-turn-name[data-kb-chosen]`, `.kb-preview-post` and `profile-edit.css`'s preview | Gone: atmosphere |
| The empty roster's own 68px title (`headline` since step 1) | The lockup, at `display` |
| The wardrobe's `radiogroup` of gear and its facing swatches (pictures), `.kb-wardrobe-card[data-kb-chosen]`'s glow | They stay picture radio cards that light as a whole (`.kb-glass-lit`), the chosen one a cyan frame, under "a control with a shape of its own"; `Choice` gains no art form (the owner's answer on #1554, 2026-12-11) |
| The wardrobe's "Worn now" (a `ul` of `aria-pressed` buttons), `.kb-wardrobe-ctl` | `Tabs as="toggles"` with `list`, which keeps the `ul`, the `li` and the group's name (the owner's answer on #1554, 2026-12-11); `GlassButton` |

**Tests first, red:** the component tests that name the old classes are changed first and fail
(`engine/ui/characters/Characters.test.tsx`: the selected card has the lit class on its name plate and not on its art;
the facts are a `dl` from `Stats`; the Turn button is a `GlassButton`). Then `characters.css`, `wardrobe.css` and
`profile-edit.css` leave `LOOK_PENDING` and the roster's, the new character's, the Turn's and the wardrobe's screens
leave `REST_PENDING`, and both runs are recorded red before the stylesheets change.

## Task 4. The account's pages

Model: sonnet

**Files:** `engine/ui/account/` (`Settings.tsx`, `SignIn.tsx`, `OpenAccount.tsx`, `ThemePicker.tsx`,
`appearanceRows.tsx`, `Invites.tsx`, `Barred.tsx`, `account.css`), `engine/ui/conduct/` (`Accept.tsx`, `Report.tsx`,
`conduct.css`, `report.css`), `engine/ui/contact/contact.css`, `engine/ui/license/license.css`,
`e2e/boards/11-settings.ts`.

**What:** the reference board's third screen.

| Today | Becomes |
|---|---|
| Settings' five sections, one under another, each under its own `h2` (`#kb-settings-account` and the rest) | The same five sections on the same page, each in a `Pane`, with a column of links to them beside the page: `Tabs as="nav" direction="down" mark="location"`, current the section in view |
| `.kb-acct-row` (a label and its control) | `.kb-glass-stat-row` |
| `.kb-acct-seg-option` (radios whose chosen face is a neon fill with an 18px glow, 30px on hover) in `appearanceRows.tsx` | `Choice` |
| `ThemePicker.tsx`'s `radiogroup` of tiles (`.kb-tp-tile:has(> input:checked)`: a glow) | The tile keeps its miniature; chosen is a cyan frame, its name plate lights |
| The miniature a tile draws (`.kb-tp-big`, `.kb-tp-btn`, in `--tp-*` colors) | A board theme in small: its rules stand in a board section. `.kb-tp-big`'s neon glow goes; `.kb-tp-btn`'s 2px shadow is the board button's own and stays |
| `Invites.tsx`'s `.kb-glass-cut-panel` | `Pane` |
| `Barred.tsx`'s and `Accept.tsx`'s own `h1` (`.kb-acct-section-title`) | `PageHead` |
| `Report.tsx`'s own buttons and its panel | `GlassButton`; `Pane` |

Settings has no side navigation today, and the reference board draws one. The session's choice, which the owner
confirmed: the column is links to the five sections' anchors, which exist, and every section stays on the
page, so a search in the page, a link to a section and the keys work as they do now. The current link follows the
section in view (an `IntersectionObserver` in `Settings.tsx`, no scroll listener). On the phone layout the column is
a row that scrolls sideways under the page head. Turning the sections into separate views is not done here: it would
hide four fifths of the page behind a press.

**What the build found (the owner's answer on #1587, 2026-12-11):** main already had the Settings rail and its
`?section=` views, so the conversion kept them: the rail became `Tabs` nav with `mark="page"`, each section a `Pane`,
and there is no single page of all five sections and no `IntersectionObserver`. The paragraph above describes the plan
as first written, not the build. The rows of choices keep their heading and `radiogroup` semantics: `ChoiceRow` passes
`Choice` a legend heading level (3 under Settings' sections, 4 under the welcome page's Before you start, as on main).

**Tests first, red:** `Settings.test.tsx`: the page has a navigation of five links, each to a section's id, and all five
sections are in the document at once; `appearanceRows`' tests for the radios' roles are pointed at `Choice`'s markup
and fail; `Barred`'s and `Accept`'s headings are found inside a `PageHead`. Then `account.css`, `conduct.css`,
`report.css`, `contact.css` and `license.css` leave `LOOK_PENDING` and the account's screens leave `REST_PENDING`,
red first.

## Task 5. The log, the Settlement, alerts and the standings

Model: sonnet

**Files:** `engine/ui/log/` (`Log.tsx`, `Settlement.tsx`, `log.css`, `settlement.css`), `engine/ui/alerts/`
(`Alerts.tsx`, `Toasts.tsx`, `alerts.css`, `toasts.css`), `engine/ui/rankings/` (`Rankings.tsx`, `rankings.css`),
`engine/ui/events/events.css`, `e2e/boards/12-log.ts`, `09-settlement.ts`, `02-alerts.ts`, `01-board-toasts.ts`,
`13-rankings.ts`.

**What:**

| Today | Becomes |
|---|---|
| The character filters of `Log.tsx`, `Alerts.tsx` and `Settlement.tsx`: `GlassButton`s switched to `primary`, with `aria-pressed` | `Tabs as="toggles"`; the Log's row still scrolls its current tab into view |
| `Rankings.tsx`'s own class chip and "Yours" (`.kb-rankings-class`, `.kb-rankings-yours`) | `Tag`; a row lights as Season's does |
| `.kb-settled-line` (a label, an amount) | `Stats` |
| The Settlement's `.kb-glass-cut-dialog`, the alerts' and the log's panels | `Pane` |
| A toast (`toasts.css`, a cut of its own over the board) | `Pane solid`: it stands over the board, not the air |
| **Earned:** `.kb-settled-rank-now` (the new rank), `.kb-settled-pip[data-kb-pip='new']` (the new pip), each when the rank rose; `.kb-settled-turn-now` (the Turn's new class) | `.kb-glass-earned`: one gold bloom each. The Turn's name keeps its class's color as ink; its bloom is gold, as the owner's answer says |
| **Atmosphere:** `.kb-settled-now`'s halo, `.kb-settled-rank::after`'s 50px inset wash, `.kb-settled-pip[data-kb-pip='full']`'s glow, `.kb-settled-turn`'s 34px glow | Gone. A full pip is gold paint; the Turn's box is a `Pane` with its class's color as a frame |
| `.kb-alerts-row[data-kb-new] .kb-alerts-line::before` (a glowing dot) | The dot, in its ink, without the glow |

**Tests first, red:** the three filters' tests are pointed at `Tabs`' `toggles` and fail; `Settlement.test.tsx`: the
new rank, a new pip and the Turn's class each carry `.kb-glass-earned`, and a full pip and the old rank do not; a
rank that fell carries none.
`e2e/glass-rest.spec.ts` on the Settlement's story is the rendered half: its three earned blooms pass and nothing
else on the screen blurs. Then the five stylesheets leave `LOOK_PENDING` and the screens `REST_PENDING`, red first.

**What the build chose (Task 5, 2026-12-12).**
- **The filters keep main's navigation.** Each of the Log's, Alerts' and Settlement's filter rows is still a `nav` of the same name ("Whose log", "Whose alerts", "Your characters"), with `Tabs as="toggles"` inside it as a `group` named "Characters"; the buttons keep `aria-pressed`. A `toggles` row is a `group` and cannot be a landmark, and no ARIA role of main's changes. The Log's own scrolling row (`.kb-log-tabs`, its `scrollIntoView` effect and its phone rules) goes: the row that scrolls on the phone and keeps its current filter in view is `Tabs`' (`e2e/glass-tabs.spec.ts`, at 320 wide).
- **The reasons are `Stats`, so their list becomes a group of a `dl`.** The Settlement's "Why, in plain words" was a `ul` named by its heading; `.kb-settled-line` to `Stats` is the plan's own row, and a `dl` is what `Stats` is. The group carries the heading's words as its name. A reason is a sentence, so its term is drawn in the body's words and not the part's capitals (`settlement.css`).
- **A rank that fell does not bloom.** The owner's answer on #1644 (2026-12-12): "Only when the rank rose." `.kb-glass-earned` sits on the new rank's name and its pip when the rank rose; a fall shows the new rank and its pip plainly (`Settlement.tsx`, and the Rank down test in `Settlement.test.tsx`).
- **The rank card's chamfer test moved with it.** `e2e/chamfer-borders.spec.ts` checked the rank card as a cut piece; it is a `Pane` now, so the test checks it among the pane cases (the dialog cut, 40px, a 1px edge).
- **Another chip became a `Tag`.** Alerts' "who" chip (`.kb-alerts-who`, the character a row concerns) is an outline `Tag`, by "a chip of its own", with the quieter ink for a row that is no one's.
- **Earned is three things.** The new rank's name, the new pip and the Turn's new class wear `.kb-glass-earned`; the rank's name takes `width: fit-content` so its bloom stands behind the words and not across the card, which moves that landmark's box on the Settlement board (recorded in `e2e/boards/09-settlement.ts`). The rank card is a `Pane` on the air, cut as a dialog, its edge the gold; the Turn's box is a square `Pane` framed in the new class's color at the edge's weight.
- **A toast is a solid `Pane` over the board** (`data-kb-over` on it), its edge its kind's ink at the frame's weight; its dismiss button wears `.kb-glass-lit` (it had no lit state), and "+N more" is a secondary `GlassButton` link with `data-kb-over`. The toast board's `more` and dismiss landmarks are unchanged.
- **`LOOK_PENDING` held four of the five stylesheets** the task named: `alerts.css`, `toasts.css`, `log.css` and `settlement.css`. `rankings.css` and `events.css` were already clean (Rankings is on `Pane` and `Tag` since step 2a), so nothing in them or in `13-rankings.ts` changed. `REST_PENDING` held one screen of the task's: the Settlement's.

## Task 6. The pages of words

Model: sonnet

**Files:** `engine/ui/guide/` (`Guide.tsx`, `guide.css`, `markers.tsx`), `engine/ui/updates/` (`Updates.tsx`,
`UpdateArticle.tsx`, `updates.css`, `persona.css`), `engine/ui/welcome/` (`Welcome.tsx`, `welcome.css`),
`engine/ui/front-door/` (`FrontDoor.tsx`, `front-door.css`), `engine/ui/tips/` (`Spotlight.tsx`, `Tips.tsx`,
`tips.css`), `tools/check-glass-contrast.mjs`, `tools/test-glass-contrast.mjs`, `e2e/boards/03-updates.ts`.

**What:**

| Today | Becomes |
|---|---|
| The Guide's, Updates' and the welcome page's own titles (64px, `headline` since step 1), each with a halo | `PageHead`, at `display` (§17) |
| Their articles' `.kb-glass-cut-dialog` | `Pane`, `cut="dialog"` |
| The Guide's contents: a disclosure (`.kb-guide-menu-button`, `aria-expanded`) over a list of links (`.kb-guide-toc`) | It stays a disclosure. The button is a `GlassButton`; each link takes `.kb-glass-lit`; the section being read is cyan ink and a side bar |
| `markers.tsx`'s `kb-class-chip` | `Tag` |
| `.kb-guide-section-title`'s halo, the persona's avatar's glow | Gone |
| The front door's dialog and its `.kb-button` (Sound, `aria-pressed`) | `Pane`; `GlassButton` |
| The spotlight's panel (`.kb-tips-panel`: the ground laid inside a violet border, over a scrim over the page) | `Pane solid`: it stands over a scrim over a page that can be white, so it is never see-through |
| `.kb-tips-dim`'s `backdrop-filter` | `.kb-glass-scrim` on the element; its color stays in `tips.css`, mixed at `--kb-glass-strength-dense` |
| `.kb-tips-ring`'s 26px glow, `.kb-tips-ava`'s, `.kb-tips-go`'s | The ring is a cyan frame; the avatar's glow goes; `.kb-tips-go` and `.kb-tips-button` are `GlassButton`s |

- **The guard reads the scrim.** `tools/check-glass-contrast.mjs`'s `readScrim` reads the scrim's share as a literal
  percentage in `tips.css`. It learns to read a strength step's name there and take its value from `glass.json`'s
  `strengths`; a literal percentage is refused, since the tier's check now refuses it too. `OVERLAY_RULES.tips`'s
  `panel` and `border` follow the pane (its base is `--kb-glass-pane-solid`, its border the edge's brightest token),
  and the border's 3:1 against the scrim over white is held as today.
- No word changes. The pages' words are Gabe's and are committed; this task moves none of them
  (`.claude/skills/gabes-voice/SKILL.md` is not needed for a change that writes nothing he says).

**Tests first, red:** each page's test finds its `h1` inside a `PageHead`; `e2e/glass-layout.spec.ts` holds the three
titles on one line at 390px and at 200% text, run red by setting one at `display` before the lockup's cap applies.
In `tools/test-glass-contrast.mjs`: a scrim at a literal 72% fails; a scrim at a step so thin the border falls under
3:1 fails. Then the six stylesheets leave `LOOK_PENDING` and the screens `REST_PENDING`, red first.

**What the build chose (Task 6, 2026-12-12).**
- **The titles were already the lockup.** Step 2a put the Guide's, Updates' and welcome page's titles in a `PageHead`, so the "each page's test finds its `h1` inside a `PageHead`" tests held on main and stay as guards; the red runs of this task are the articles, the contents, the class names, the spotlight and the two lists.
- **The guard's scrim is a step, resolved per glass.** `readScrim(css, selector, strengths)` reads the step's name from `tips.css` and takes its value from the glass's `strengths`; the reading the guard keeps is the step (`OVERLAY_READINGS.tips.step`), so each instance's own value is used. A literal percentage, a `var()` that is no strength step and a step the glass does not define are each refused by name. The scrim is `dense` (80%) where it was 72%. `OVERLAY_RULES.tips` names the panel's face (`--kb-glass-pane-solid`) and the border (`--kb-glass-edge-hi`) as data, since the panel is a `Pane solid` with no rule of its own to read; `readPanelBase` is gone. The text's worst pixel is the face at its alpha over the scrim over white with the pane's light at full strength over it (the fill is rgb 12,10,18, with the light 27,31,44; it was 7,5,13), and `e2e/glass-ceilings.json` is rewritten (scrim 80, worst 0.0139).
- **The spotlight's frame is the pane's edge, and the guard holds the face (#1652, the owner's answer of 2026-12-13, "Pane's edge; check the face").** A panel's frame is not a control, and the cyan ring marks the tip's target, so the panel keeps the pane's edge and `OVERLAY_RULES.tips` has no `border`. `overlayFaults` no longer claims 3:1 for it. It holds instead that the panel's face stands apart from the scrim over white, at a floor of 1.5:1 on the face's own fill (1.67:1 in the standard key, 1.72:1 in the high key). That floor is NOT a WCAG number: it is a decorative floor that holds the face as it is, and it goes red if the face is weakened (a face at alpha 0.5 reads 1.40:1) or the scrim grows dark enough to swallow it (a scrim at 99%), not when the scrim thins (a lighter scrim stands further from the dark face). It is judged on the fill because the pane's light fades out by 360px; the lit face reads about 1.4:1. The guard also reads every translucent token composited, the text tokens included (a text-2 at alpha 0.3 reads 12.6:1 whole and 2.35:1 over the worst pixel), and the text's worst pixel includes the light at full strength.
- **The Sound toggle on the front door stays the board's button.** It is a `BoardButton` (`.kb-button`) in the board's frame since the period themes (#1444), outside `.kb-glass`; the plan's "GlassButton" for it was written before that. Converting it would put a skewed glass control in a themed board page, against the themed-back design's ruling that a board page's own controls stay the board's (2026-12-12). Not built; the coordinator confirmed that keeping it a `BoardButton` in the board's themed frame is right, for that reason.
- **Gabe's note on the front door is a `Pane solid`** (it stands on the board, not the air), in the glass world (`kb-glass`); the Guide's, Updates' and welcome page's posts are `Pane` on the air, cut as dialogs at the chamfer-3 size and the edge's weight they had. The spotlight's panel is `Pane solid` with `data-kb-over`; the tip's refusal line (`.kb-tips-refusal`, over the board) is a `Pane solid` too, and its Dismiss is a `GlassButton`.
- **The spotlight's arrow is a clipped triangle in the panel's fill** (`--kb-glass-pane-uses-solid`, the property the face reads; the ground under the high key, and CanvasText under forced colors, even with the high key on) and not a bordered one: a triangle drawn with 16px and 18px borders is no edge and the tier would read it as one. It starts one edge-weight (1px, not 1.5px) inside the panel's foot.
- **The Guide's open phone menu is not a `Pane`.** Its list holds only items, so it takes `--kb-glass-pane-solid` and `--kb-glass-edge-hi` as a fill and a border itself. Its button is a `GlassButton` (secondary); each link wears `.kb-glass-lit`, and the section being read is cyan ink and a side bar at `--kb-glass-line-side`. The Updates archive's links are lit and marked the same way.
- **Edges by the table.** Hairlines that were a mix of the text color under 25% are `--kb-glass-edge-lo`, over it `--kb-glass-edge-hi`; the spin form's 1.5px border is the frame's 2px.
- **e2e contracts moved with the parts.** `chamfer-borders.spec.ts` holds the four posts among the panes; `onboarding-polish.spec.ts` holds the tip as a solid pane and the scrim as `.kb-glass-scrim`; `glass-text.spec.ts`'s poison for the spotlight plants a thin face and a thin scrim, since the ground token no longer paints the panel.
- **`LOOK_PENDING` held all six** stylesheets of the task; **`REST_PENDING` held three** screens: the Guide, Welcome and "The HUD, signed out", which `persona.css`'s avatar glow alone held.
- **`e2e/boards/03-updates.ts` was checked and needed no change:** the Updates board's match passes with the post as a `Pane`. The phone's welcome board (`19-welcome.ts`) did need one: Got it moved by the `GlassButton`'s box.
- **A `GlassButton` is 40px tall on the phone layout** (`--kb-glass-control-m-height-phone`), where the Guide's Contents button was 48px and the spotlight's buttons 52px (48px on the phone). A consequence of the part, not a choice here; the contents links stay 48px.
- **The Guide's and the Updates archive's current-section ink is `--kb-glass-neon-text`.** It was built as a lit-ink fallback (`var(--kb-glass-lit-ink, …)`) and changed after #1646 merged: the lit state now lays a tint under the words and keeps their colors, and the engine no longer names `--kb-glass-lit-ink`. `e2e/glass-lit-ink.spec.ts` holds the current link cyan at rest and its words at 4.5:1 on the lit tint by pointer and by keys, for both pages. The Contents button's `display` is written `.kb-guide-menu-button.kb-glass-button`, so it wins by specificity and not by the order the sheets load in.
- **The title guard was run red** (`e2e/glass-layout.spec.ts`, "no page title breaks inside a word", the plan's "on one line" read as each word on one line at 390px and 200%): with the phone cap at the display size alone, 18 pages fail, Updates, the Guide and Welcome among them.

## Task 7. The floats: the Lens, the kit, the play form and the picker

Model: sonnet

**Files:** `engine/ui/cards/` (`Lens.tsx`, `Kit.tsx`, `Visit.tsx`, `PlayActions.tsx`, `PlayForm.tsx`,
`SetConditions.tsx`, `RewindPoints.tsx`, `Moment.tsx`, `Callout.tsx`, `Forms.tsx`, `config/PostWords.tsx`,
`lens.css`, `kit.css`, `visit.css`, `play.css`, `moment.css`, `forms.css`, `config/config.css`),
`engine/ui/reactions/` (`Picker.tsx`, the glass sections of `reactions.css`), `engine/ui/glass/meta-tile.css`,
`engine/ui/glass/shell.css` (`.kb-float`), `e2e/boards/03-react.ts`, `05-cards.ts`, `08-hold.ts`; and, by hand, the
instance's `instances/divided-world/ui/present-for-you/present.css`, `hype/hype.css`, `its-curtains/curtains.css`
and `hot-box/` under the same folder, with their config forms (`ConfigForm.tsx`, `hype/Nodes.tsx`).

**What:** a float stands over the board on its own window of the field (§5), so its frame is a `Pane` from step 2a
and what is inside it is flat.

| Today | Becomes |
|---|---|
| `.kb-float`'s `drop-shadow()` in `--kb-float-glow` | Gone: the pane's edge is what parts a float from the board |
| The Lens's `tablist` (`Lens.tsx`, its tabs with an icon and a count) | `Tabs as="tablist"`; an item's label may hold the icon and the count; the icon takes `.kb-glass-keyline` |
| The Lens's own buttons (`.kb-lens-all`, `.kb-lens-compact`, `.kb-lens-fold`) | Each keeps its shape and takes `.kb-glass-lit` |
| `.kb-lens-row` and `.kb-lens-kind` (rows with a cut corner), `.kb-play-post-frame` (a frame round a post) | Flat, inside the float's pane: each keeps its cut, its line is an edge token, and a row that is a control takes `.kb-glass-lit`. Material is the container's, never the row's (§3) |
| `.kb-kit-tile` (the kit's tiles, the Lens's actions, the visit's choices): pressed is a 14px glow in the tile's color | The tile keeps its color; pressed is a frame at `--kb-glass-line-frame` in the tile's color; it takes `.kb-glass-lit` |
| `.kb-lens-compact-chip`, `.kb-play-chip` (`SetConditions.tsx`) | `Tag` (`outline`, or the tone it means) |
| `RewindPoints.tsx`'s `radiogroup`, the play form's choices (`.kb-play-choice-opt`) | `Choice` |
| The play form's Play: a `primary` with a 28px Salty glow | `GlassButton kind="primary" tone="salty"`: a spend |
| `.kb-moment-ring`'s `drop-shadow()`, the moment's own buttons | The ring's glow is gone; the moment's Reset and Back to now stay links in the caption's words (the owner's answer on #1621, 2026-12-12) |
| `SetConditions`', `Callout`'s and `PostWords`' `.kb-glass-cut-panel` | `Pane` (`solid` for `Callout`, a bubble off a mark on a post) |
| The reaction picker's kinds (`.kb-picker-kind`) and its own hovers | `.kb-glass-lit` on each kind |
| The instance's `.dw-present-tile[data-kb-chosen]` glow and its four config forms' selected rows | A frame; `Choice` or `Tabs` from the engine. The instance imports the engine, never the other way |

`e2e/light.spec.ts` (step 2a) already holds the light on the Lens and the picker; this task must leave it green.

**Tests first, red:** `engine/ui/cards/lens.test.tsx`'s tablist tests are pointed at `Tabs` and fail; `kit.test.tsx`: a
pressed tile carries the lit class and `aria-pressed`. Then the nine engine stylesheets (`config`, `forms`, `kit`, `lens`, `moment`, `play`, `meta-tile`, `shell` and `reactions`; `visit.css` is not among them) leave `LOOK_PENDING` and the
floats' stories leave `REST_PENDING`, red first. The instance's four stylesheets are changed by hand and looked at in
their stories; no check reads them (§11).

**What the build chose (2026-12-12, the coordinator's answer).**
- **The Lens does not become `Tabs`.** It keeps its own keys, busy state, early read on rest or focus, asynchronous select and overflow, and keeps main's `tablist` ARIA exactly. It draws its tabs with the glass tab faces (`.kb-glass-tab`, the current bar, `.kb-glass-lit`). The reason: a shared part is not grown for one screen's behavior without a clear benefit, following the owner's call on `Choice`'s art on 2026-12-11. The `lens.test.tsx` tablist tests keep their ARIA assertions and add the face's classes.
- **The Moment's tag stays its own caption** (the owner's answer on #1621, 2026-12-12: "Keep it a caption."): it is not a `Tag`, it stays on the look's tiers as 7a built it, and its Reset and Back to now stay links in its words.
- **The Who fold's faces keep a 1px edge** (2026-12-12): `.kb-lens-face` is 1.5px today, which the tie rule would make the frame's 2px; at 2px its 24px face is left 20px and its initial, at the label step, is cut off (`e2e/glass-text.spec.ts`), so the face takes the edge's 1px.
- **Task 7 ships as three PRs**, because the mutation job's 40-minute limit would not hold one. 7a: the play form (`PlayForm`, `PlayActions` where it uses it, `SetConditions`, `RewindPoints`, `Moment`, `Callout`, `config/PostWords`, `Forms`, with `play.css`, `moment.css`, `forms.css` and `config/config.css`). 7b: the Lens, the kit and the visit (`Lens`, `Kit`, `Visit` with `lens.css`, `kit.css`, `meta-tile.css`). 7c: the picker, `shell.css`'s `.kb-float`, and the instance's four stylesheets and config forms.
- **7c's tokenizing changed three looks by a little** (2026-12-12; shots before and after, `/home/user/shots-7c/picker-before-after-1440.png`): the picker quadrant's ring is the class color whole at the edge's weight where it was a 50 to 60% mix of it (an edge takes a color whole, "The conversion, once"); the quadrants' tints are 14% (Heat, Hype, Groan) and 8% (Calm) where they were 14, 14, 11 and 10; and a kind's rest border is `--kb-glass-edge-lo` where it was the text color at 18%. A kind already left keeps its own 2px text-hi outline.
- **A forced-colors lit control is Canvas and CanvasText in a 3px Highlight frame** (#1631): Chromium draws a Canvas backplate behind every run of text, so a Highlight fill with HighlightText ink was white on white. The Rankings row's fill is Canvas in the same frame.
- **The grace ring is a child of the pending reaction tile** (`.kb-reaction-ring`), so the tile stays lit through its grace and the lit state keeps the tile's `::before` and `::after`.

## Task 8. The HUD and the hand

Model: sonnet

**Files:** `engine/ui/frame/Hud.tsx`, `engine/ui/frame/frame.css` (its glass sections), `engine/ui/cards/Hand.tsx`,
`engine/ui/audio/captions.css`, `engine/ui/presence/presence.css`, the HUD's tests (`engine/ui/frame/hud-*.test.tsx`,
`hand-modal.test.tsx`), `engine/ui/frame/Hud.board.stories.tsx` and the other HUD stories, `e2e/boards/01-main.ts`,
`02-phone.ts`, `05-phone.ts`, `04-orbs.ts`.

**What:** the owner called the HUD successful as it is. Its layout, its colors and its shapes do not move. Nothing in
its bar blurs or follows the pointer: it is on screen the whole time the board is read (§4, §6).

| Today | Becomes |
|---|---|
| **Atmosphere:** the glows on `.kb-hud-avatar`, `.kb-hud-name`, `.kb-hud-orbs .kb-orbs-figure`, `.kb-hud-clock-time`, `.kb-hud-menu`, `.kb-hud-hand`, `.kb-hud-door-mark`, `.kb-hud-door-title`, `.kb-hud-plate--door`'s inset wash, each one's phone rule, and the phone's `.kb-hud-alerts` | Gone. The name, the figure and the clock keep their colors as ink |
| The phone's `.kb-hud-glass` and `.kb-hand-drawer`: a neon glow along the top edge, where the phone has no seam | A top edge in `--kb-glass-edge-hi` at `--kb-glass-line-edge`. The phone's HUD still has no seam (§7) |
| **A state:** `.kb-hand-armed` (a plate on the ground with a Salty border and a 14px glow, in `Hud.tsx` and `Hand.tsx`) | The plate and its Salty border, without the glow |
| `@keyframes kb-hud-recast`: the plate's edge flares white with an inset and an outer glow | The edge flares white and cools; no shadow |
| `.kb-hud-menu` (a dark face, a neon border), `.kb-hud-alerts` | `.kb-glass-lit`: a cyan fill under the pointer or the keys, with the light's shine at its resting place and the bloom |
| `.kb-hud-hand` (a Salty fill; its hover is `filter: brightness(1.18)` and a wider glow) | A spend: `.kb-glass-lit` with `data-kb-tone="salty"`, filled at rest |
| `.kb-hud-avatar:hover` (a white edge and a 28px glow), `.kb-hud-orbs:hover` (a soft plate) | The avatar's frame turns `--kb-glass-text-hi` and its name beside it takes the lit ink; the orbs' link takes `.kb-glass-lit` with `data-kb-tone="ready"` |
| `.kb-hud-class` and `.kb-hud-hidden` (`.kb-glass-skew-tag`) | `Tag`; the class tag that is a button (Turn) is a `Tag` inside its `button`, which takes the lit state |
| The plates' and the controls' dark fills (`--kb-glass-panel-soft`, `-panel-strong`) | `--kb-glass-pane-solid`, the nearest fill that stays, with no backdrop filter |
| The hand's drawer (`.kb-hand-drawer`, a dialog) and its own buttons (`.kb-hand-close`, `.kb-hand-empty`, `.kb-hand-pack-button`) | A `Pane`, live to the light (§6); `GlassButton` |
| `Hand.tsx`'s armed card (`aria-pressed`) | The card is a drawn object and is not touched; its plate is the state above |
| `.kb-captions-bar`'s 14px glow | Gone |
| The 20 board-token rules of `frame.css` | Untouched: the board's world |

The lit state on the HUD's controls is a rule, not the light: a control under the pointer takes the fill with the
shine where the styles rest it. Nothing registers with `useLight` in the bar, and `e2e/light.spec.ts` gains: with the
pointer moving over the HUD's bar, no element inside it has `--kb-light-x` written on it.

**Tests first, red:** the HUD's tests (`engine/ui/frame/hud-tab.test.tsx`, `hud-recast.test.tsx` and their
siblings): the class tag is a `Tag`; the Hand has `data-kb-tone="salty"`; the recast mark is still set with a feel on
and not under Off. `e2e/glass-hover.spec.ts` must stay green on every HUD story at 1440 and at 390: each of the
avatar, the orbs, Alerts, Menu and Hand still answers a hover. Then `frame.css`, `captions.css` and `presence.css`
leave `LOOK_PENDING` and the HUD's stories leave `REST_PENDING`, red first.

## Task 9. The Vending Machine's interface

Model: sonnet

**Files:** `engine/ui/vending/Vending.tsx`, `engine/ui/vending/vending.css`, its tests and stories,
`e2e/boards/07-vending.ts`, the booster packs' manifests.

**What:** the machine's own drawing is the instance's and is a drawn object; the pack and its opening stage are
objects too (`OBJECTS`). This task is what a player reads and presses around them.

| Today | Becomes |
|---|---|
| `.kb-vending-title`'s 30px gold halo | Gone. The title stays its own: its place, its gold, its cap at its column's width. It does not take the lockup |
| `.kb-vending-buy.kb-glass-button[data-kb-kind]`: a Salty fill, a 26px glow, a brighter mix and 40px on hover | `GlassButton kind="primary" tone="salty"`, with no rule of its own for its color |
| `.kb-vending-hand`: the same in a link | The same, as a link |
| `.kb-vending-slot` (a `button` holding a card or a pack; `aria-pressed`) | The slot keeps its shape; its code and price plate takes `.kb-glass-lit`; pressed is a frame in the card's color. The instance's own pressed glow on the slot is its drawing and stays |
| The list's `.kb-glass-cut-panel`, the wallet's and the empty line's mixes | `Pane`; strength steps |
| A spent slot's `grayscale(1) brightness(0.45)` | Stays: it is neither a blur nor a shadow |

**Tests first, red:** `Vending.test.tsx`: Buy is a `GlassButton` with `data-kb-tone="salty"`; a slot's plate carries
the lit class. `e2e/glass-rest.spec.ts` on the Vending story: nothing outside `[data-kb-art]` and the objects blurs,
which is red today on the title, Buy and Your Hand. Then `vending.css` leaves `LOOK_PENDING` and the screen
`REST_PENDING`.

## Task 10. The admin's pages and what is left

Model: sonnet

**Files:** `engine/ui/admin/` (`Jobs`, `Machine`, `Queue`, `Trophies`, `Reports`, `WriteUpdate` and their
stylesheets, `admin-pages.css`, `admin-contact.css`), `engine/ui/glass/` (`Unavailable.tsx`, `unavailable.css`,
`glass-search.css`, `tooltip.css`, `avatar.css`, `gem.css`, `Link.css`, `spinner.css`), the glass sections of
`engine/ui/board/move.css`, `engine/ui/frame/unavailable.css`, and every stylesheet still in `LOOK_PENDING`.

**What:** the same table. The admin's pages hold panels (`WriteUpdate.tsx`'s `.kb-glass-cut-dialog`, the queue's and the
reports' boxes), rows of filters, their own small buttons and `Machine.tsx`'s move tag (`.kb-machine-tag`, a `Tag`), and
no glow of their own. An admin's screen is not a second look: it takes the parts as every screen does.

**Tests first, red:** the remaining stylesheets leave `LOOK_PENDING` and the remaining screens `REST_PENDING`; the
run with both lists empty is recorded red before the last files change, and green after.

**What the build chose (Task 10, 2026-12-13).**
- **Stick Around's view is in this task** (the owner's answer of 2026-12-13: "Task 10 converts the blur in instances/divided-world/ui/stick-around/hold.css onto the glass's parts, like any other screen: no glow, flat rings and edges, panes where it holds panels"). The in-thread frame, the ORIGIN box's ring and the held post keep their flat rings (4px ground and 6px cyan) and lose their 60px glows; the breathing ring is a flat cyan frame; the caster's tag and the bar's fill lose their glows; the release check and the Break free bar are `Pane`s framed in the card's cyan and the bar's gold at the edge's weight; Break free is a gold primary `GlassButton` (`tone="ready"`), and on the phone it takes the part's height, 40px (353px wide, 17px type), where hold.css had held it at 52px; the control's height is the part's, as Task 6 recorded for every phone `GlassButton`; Break free keeps the part's standard 40px phone height (the owner, 2026-12-13). The sheet is the instance's and imports only the engine's public parts. `REST_PENDING` is empty and its comment is gone.
- **Both lists are empty.** `LOOK_PENDING` held 11 stylesheets with 83 faults (the 7 admin sheets, `move.css`, `gem.css`, `glass-search.css`, `tooltip.css`); the rest of the task's sheets (`avatar.css`, `Link.css`, `spinner.css`, `unavailable.css`, `frame/unavailable.css`) had none, and `frame/unavailable.css` has no glass section, so nothing in it changed. The both-lists-empty red was taken in two parts: `REST_PENDING` was emptied in the conversion commit, so Stick Around's red was taken with `hold.css` and `HoldView.tsx` stashed to the old code and `REST_PENDING` empty (it failed on three blurs, at 1440 and at 390: the tag's 18px glow, the held post's 60px glow and the fill's 14px glow), and `LOOK_PENDING` was emptied in the first commit, whose red run is the 83 faults.
- **The admin pages' strip is `Tabs as="nav"`.** It was six `GlassButton` links switched between secondary and primary, which is the table's "row of buttons switched between secondary and primary"; it keeps the `nav` named "Admin pages" and `aria-current="page"` on the current link, and stands in a `CalmRegion` (a `div`) instead of being the calm's `nav`. Its boards moved with the part's box (recorded in the manifests). No admin page has a filter row of pressed buttons, so no `toggles` row was needed there.
- **A move, a report and a failed mail are solid `Pane`s with no cut** (`cut="none"`), and the state's mark is a 3px bar down the row's left edge (`::before`, `--kb-row-ink`, which forced colors draws in CanvasText), where it was a 3px left border. A row is solid and not on the air for the busy instance: a queue or the reports list holds many rows, each would be a backdrop blur, and a row stands in its group's calm, which has no depth to blur. The reports' "Mail waiting" notice, one box, is a `Pane` on the air. Write an update's form is a `Pane` cut as a dialog at the post's chamfer and the edge's weight.
- **Fields.** Write an update's field edge, a 60% mix of pale at 1.5px, is the neon at the frame's weight, as the account's text fields are; the admin's other fields keep the neon at the edge's weight. Their focus rules, which restated the base ring, are deleted; the ring's offset is the base's 3px where it was 2px.
- **The Boss's move on a slot is an outline `Tag`** drawn in Salty's ink and ring (`.kb-glass-tag.kb-machine-tag`). Its unread `data-kb-move-kind` attribute is gone, since `Tag` takes no data attributes and no sheet or test read it.
- **`MoveTag`'s Way out is lit, not a `GlassButton`.** It is a segment of a skewed tile, a control with a shape of its own, so it wears `.kb-glass-lit`, its `:hover` rule is deleted and the tag's glow goes; the board's focus ring (the tag stands on the board's post) is unchanged.
- **The two error screens' panel is a `Pane`** (cut as a panel, on the air).
- **Rest cannot go red on the old admin sheets**, which drew no blur or lit fill. The admin screens' red runs are the look check (83 faults), the part tests, and a new `e2e/glass-rest.spec.ts` test that holds each admin screen to the parts at 1440 and at 390. The Reports and Jobs pages join `PAGES`.
- **Four manifests moved with the strip** (`e2e/boards/2026-11-04-cosmetics/05-admin.ts`, `2026-11-05-backfill/37-admin-queue.ts` for the desktop board and its phone side, `2026-11-07-booster-packs/01-machine.ts` for the phone's admin machine, and `2026-11-07-booster-packs/05-admin.ts`): a tab is 12px taller than the small button, so the page under the strip stands 12px lower (cosmetics 05, backfill 37); the machine's tab stands 39.59px to the right and the table's heads that far left (booster-packs 05-admin); and on a phone the strip is one row that scrolls with the current tab in view where the buttons wrapped to a second row, so Waiting to land stands 36px higher (backfill 37's phone side) and Moves stands 98.5px further left and the slots 42px higher (booster-packs 01's phone side).
- **Forced colors.** The queue's and the reports' state bars are backgrounds, which forced colors turns to Canvas, so they take `CanvasText` there; both are checked in the browser under `forcedColors: 'active'` (the reports' by seeding a failed mail through the fake and moving to `/admin/reports` in the app). Stick Around's bar, held-post frame and breathing ring were box-shadows and backgrounds, which forced colors drops, so the track has a `CanvasText` outline, the fill is `Highlight` (read in the browser while it has a width) and the frame and ring are real outlines and borders in system colors.
- **A selector that never matched is fixed.** `hold.css` found the held post's article with `article:has(> .kb-act-main .kb-hold)`, but `.kb-act-main` is inside the row (`.kb-act-grid`, `thread/fold.tsx`), so the frame and the breathing ring of a held post in its thread were never drawn, in any color mode, before this task or in it. Every rule of the sheet that used the shape (the frame, the ring, its reduced-motion stills and the forced-colors rules) now reads `article:has(> .kb-act-grid > .kb-act-main .kb-hold)`, the held post's own article. This is a visible change: a held post in its thread now wears the 4px ground ring and the 6px cyan ring the sheet always described, and the ring that breathes out from it (and stands still at 0.35 under reduced motion). Under forced colors the frame is a 2px `CanvasText` outline 4px off the post and the ring a 2px `Highlight` border; a post the keys are on is left to the base focus ring (2px at 2px), which the frame's outline would otherwise have replaced. The e2e reads the thread's frame and ring with forced colors off and on, on the Hold board's two stories that keep the post in its thread (plain, and with Whoops!'s ink under it), and reads the focus ring on the focused post.
- **Part changes: none.**

## Task 11. The old goes

Model: sonnet

**Files:** `tools/check-ui-tokens.mjs`, `tools/test-ui-tokens.mjs`, `e2e/glass-rest.spec.ts`,
`engine/ui/glass/base.css`, `engine/ui/glass/tokens.css`, `engine/ui/types.ts`, `engine/ui/glass/apply.ts`,
`instances/divided-world/ui/glass.json`, `tools/check-glass-contrast.mjs`, `e2e/glass-text.ts`,
`e2e/glass-text-page.ts`, their tests, `engine/ui/characters/ClassChip.tsx`, `engine/ui/glass/border-contrast.ts`,
the PR.

**What:**
- `LOOK_PENDING` and `REST_PENDING` are removed with the code that reads them. From here a literal in any tier fails
  in any glass section, and a glow at rest fails on any glass screen, with no list to add to.
- `.kb-glass-cut-panel` and `.kb-glass-cut-dialog` are removed from `base.css`, with their forced-colors and focus
  rules; the four translucent tokens are removed from `tokens.css`, `GlassTheme`, `glassVars`, `glass.json` and the
  contrast guard's lists. `ClassChip.tsx` is removed.
- `e2e/glass-text.ts`: `judge`'s "a panel as solid as the calm" branch read those panels. It now passes a line only
  in a calm, in a pane (blurred or solid), or bare on a dim recipe; `e2e/glass-text-page.ts`'s `panelsOf` and its
  reading of the cut classes' ring go with it. An opaque well (`--kb-glass-field`, an input's face) is still a
  backing a line may stand on.
- `engine/ui/glass/border-contrast.ts`: every text field's edge and every primary's border, in each tone, is held to
  3:1 against the worst pixel it stands on, as step 2a left the neon's.
- **The pictures.** `npm run shots -- take screens` and `compare` against step 2a's last sheet; the PR names every
  screen and the owner reviews the sheet.
- **The contrast script's exit.** `tools/check-glass-contrast.mjs` called `process.exit(1)` after writing its faults to stderr; Node writes to a full pipe asynchronously and exiting drops the queue, so a long list reached a slow reader cut short (reproduced: 26 of 40 runs under load lost the plates' faults, which come last). It sets `process.exitCode` and returns, and a test reads its stderr through a pipe that is slow to drain and holds the whole list.
- **The measure.** Step 2a traced one page with three panes. The roster (a pane, a row of cards) and the Vending
  Machine's page are traced the same way, at the phone's size with the CPU slowed four times and at 1440 with the
  pointer circling, beside the same trace of main. The fallbacks are step 2a's, in its order, and which was taken, if
  any, is reported to the owner.

**Tests first, red:** a planted `.kb-glass-cut-panel` in a stylesheet, a planted `var(--kb-glass-panel)` and a
planted glow each fail the check with the lists gone; `e2e/glass-text.test.ts`: a line on a translucent box that is
no pane fails where it passed.

**What the build chose (Task 11, 2026-12-13).**
- **Both pending lists were already empty**, so removing them changed no screen: `LOOK_PENDING` and the code that read it (`lookPending`, the "nothing left to convert" check, the per-file exemption) are gone from `tools/check-ui-tokens.mjs`, and `restVerdict` in `e2e/glass-rest.ts` takes no list. The check's last exemption went with them: base.css was the one file allowed to name the retired classes and fills, and it now names none, so `check-ui-tokens` reads the glass's own stylesheet like any other. Red first: `test-ui-tokens` held a stale `lookPending` option and the base.css exemption red until the code went; `glass-rest.test.ts` held `restVerdict` red until it lost its list.
- **`.kb-glass-cut-panel` and `.kb-glass-cut-dialog` are gone from base.css, with their forced-colors and focus rules.** `.kb-glass-cut-button` stays (the HUD's Make a character link wears it), and its face is now `--kb-glass-pane-solid`, which the HUD's own rule already set. The four tokens are gone from `tokens.css` and from both keys of `glass.json`; `GlassTheme` and `glassVars` name no token (they carry the instance's keys whole), and the contrast guard names none either (it reads the postcard's plate tokens from the stylesheet), so the only edits there were a comment in `types.ts` and the guard's own test.
- **Uses an earlier task missed, converted rather than shimmed** (each is a stylesheet or a story the tiers do not read, so no check could have found them): the postcard's name plate and text plate (`postcard.css`, were `--kb-glass-panel` at 82% and `-panel-soft` at 72%) and the hand board's sealed card are `--kb-glass-pane-solid`, a pane's solid fill at 90%, the table's row for a fill over art; this is a visible change on a postcard's two plates (a little darker, so a line on them reads as well or better, which the guard holds in every key), and `test-glass-contrast.mjs` now names the one token for both plates. The orbs board's cascade, Graffiti's panel takes the same fill. Card Collector's two faces and Quadrant Pick's option are drawn over `--kb-glass-card`, an opaque well, since a translucent fill is no backing for the glass's text check, and their checked state is a 3px `Highlight` border under forced colors, in the room the 1px border and its padding took, so the face keeps its size and the outline stays the focus ring's (the system drops the inset ring and holds the border to one color). The orbs board's four states were `.kb-glass-cut-panel` and are solid `Pane`s cut as the panel is, each edge in its tone (a one-color gradient on the edge child, since the chamfer check holds an edge to a gradient); `e2e/chamfer-borders.spec.ts` now holds them as panes. `ClassChip.tsx` held `classVars`, which the class cards and the Strategy Guide's markers still read, so that function moved to `classVars.ts` (with a test) and the chip, which nothing drew, and its stylesheet rule went.
- **One use was removed and not converted: the entrance's panels.** `enter.ts` found a screen's panels by `.kb-glass-cut-panel`, which no screen has drawn since the screens moved onto `Pane`, so panels already entered with nothing, and the stagger ran over the head and the rows. Matching `.kb-glass-pane` instead would put an opacity and a transform on every pane, nested ones included, and a pane's face blurs what is behind it, which a fading parent ends for the length of the entrance, so the selector was removed and the entrance's order is stated as the head, then the rows. The owner's answer on #1700 (2026-12-13): keep the head, then the rows; panes appear with the page, as built.
- **`judge` passes a line in a calm, in a pane (blurred or solid), on an opaque well, or bare on a dim recipe.** The branch that read a translucent panel as solid as the calm is gone, with `calmOpacity`; its message now says "stands in no calm, in no pane and on no opaque well". The gatherer keeps what the high key and an ink need, so it reports opaque wells only (`wellsOf`, opacity 1; the field `panels` is `wells`), and the cut classes' ring in `visiblePart` is gone. The browser run read every glass screen with the branch off and found nothing it had passed on a translucent panel, so no screen had been leaning on it. Red first: a body line on a box at 0.88, 0.9 and 0.999 passed before and fails now.
- **The border check holds every primary border and every text field's edge to 3:1** (`border-contrast.ts`, with the tokens' defaults in `parts.test.tsx` and each instance's keys in `web/src/contrast.test.ts`): the neon, gold and Salty primaries; seventeen engine field rules at rest and invalid, and every rule an instance's own sheets draw that `fieldSelectors` finds. What the discovery covers is stated in its comment: a style rule, in an engine sheet's glass sections or the whole of an instance's sheet, outside forced colors, whose selector names an `input`, a `textarea` or a `select` element at the start or after a combinator (followed by an attribute, a class, a pseudo-class or the end; one named only inside `:is()` or `:where()` is not found), or a class ending in -input, -field, -select, -textarea, -search, -entry or -box, and whose `border` or `border-color`, or a side's (`border-top`, `border-bottom-color`, `border-inline`...), is not 0 or none; a state (checked, hover, focus, disabled, empty, a pseudo-element) is left out, and what `:not()` holds is not a state. It does not find a field whose class has another name, or one whose edge is an outline, a `box-shadow` ring or an image; a rule nested in a rule is an error that names it. A field it finds that a list does not name fails, and every rule that names a held field's selector is measured, so a later override that dims the edge fails too. Each check has its poison (a border no brighter than the pane). It restyles nothing. Two fields failed in the standard key, the play form's input (`.kb-play-input`) and the trading post's field (`.kb-trade-field`), drawn in `--kb-glass-edge-hi`, a pane's top edge at 34%, at 2.46:1 on the worst pixel of a pane or a control (the high key passed at 12.59:1). The owner's answer on #1699 (2026-12-13) is the neon frame edge the account's, Write an update's and the admin's fields have: both now draw their edge in `--kb-glass-neon` (the play form's at the edge's weight it had, the trading post's at the frame's), both are in `FIELD_RULES` at 8.08:1. Widening the discovery then found a third field with the same pale edge, the play form's reply box (`.kb-play-reply .kb-editor-box`, the board's editor restyled in `play.css`, 2.46:1 in the standard key). The coordinator read the owner's answer on #1699 as covering it (the same form and the same fault; 2026-12-13), so it draws the neon too and is in `FIELD_RULES`. No field waits on the owner, so the list that held one apart (`FIELD_OWNER`) is removed; a field that waits again brings it back with a self-test. The phone's HUD select, which draws a neon underline, is in `FIELD_RULES` (8.08:1). The screens this changes to the eye are the play form's text boxes (its input and its reply box) and the Trading Post's fields, whose edge was pale blue-white and is the cyan the rest of the glass's fields wear. Write an update's fields and the admin's fields are the neon at 8.08:1; Salty's primary is 3.73:1 and the invalid-field edges are 3.73 to 5.70:1.
- **The pictures.** `npm run shots -- take screens`, against step 2a's last sheet (a take of the merge of #1447) and against main. Against 2a, 1,246 of 1,274 screens differ, which is every glass screen: three steps of work lie between the two. Against main, which is this task alone, 197 of 1,308 screens differ among the stable ones, and the ones over a tenth of a percent are the orbs board's states, the postcards' two plates wherever a postcard stands (the hand and sheet boards, the payout and reaction forms, the new-character and edit-profile pages, the vending machine's card info), Graffiti's drawing panel and the hand board's sealed card; the rest are a few pixels of noise. Four stories (`boards-25-effect-budget` present-for-you and steel-chair, at both sizes) never settle and fail the take on 2a, on main and here alike.
- **The measure.** The roster and the Vending Machine's page, at the phone's size with the CPU slowed four times and the pointer still, and at 1440 with the pointer circling, ten seconds each, on this branch beside main, two passes each. On the phone the share of frames over 16.7 ms is 4 to 5.5 percent on the Vending Machine's page on both sides (none over 20 ms, the longest 16.8 ms), which draws about 30 frames a second on both. The roster at the phone's size was a still page (one compositor frame in ten seconds), so it was taken again with the page scrolling steadily under it: 12 to 13 percent of main-thread frames over 16.7 ms on both sides (main 11.6 and 13.1, the branch 13.1 and 11.7) and 43 to 56 percent of draws over 16.7 ms on both. The branch is not over main by a tenth of the frames, so neither fallback was taken. At 1440 both sides are saturated in this machine's software renderer and the same build differs more between two passes than the two builds do.

## Review focus

- **Written before the parts existed.** Every prop and class of step 2a named here is from its plan. A build that
  finds a part unlike its plan follows the part; a reviewer checks that no task worked around a part instead of
  asking.
- **The readings the owner confirmed** ("What the owner decided for this step"): a spend filled at rest, gold on
  cyan's model, the Vending Machine's title left its own, a state's light turned to paint, the recast flare without
  its glow. Each was agreed in words, before a picture of it existed, and is looked at on the picture sheets.
- **Earned is a short list.** `.kb-glass-earned` is the one way to draw a glow at rest, and three things carry it.
  The rendered check passes anything that wears the class, so a fourth use is a review question, not a build
  failure. A screen that reaches for it to mark a state has brought the old glow back.
- **A strength as a `var()` inside `color-mix()`.** The percentage is a custom property. Every browser the game
  supports substitutes it, but a mix whose property is missing is an invalid value and the whole declaration is
  dropped: the fill or the ink falls back to nothing. The tokens have plain defaults for that reason; a mistyped
  step's name is caught by the check, which reads the names.
- **An edge that was a state.** The table sends a mixed border to an edge token unless it marked a state. Which of
  the 94 were states (a neon border at 55% on a chosen row) is a judgment made rule by rule; a chosen thing that
  lost its mark shows on the picture sheets and nowhere else.
- **`Tabs` in three forms and `Choice`.** No ARIA role changes in this step, so the accessibility checks should see
  the same tree. A row that changed role (a filter turned from pressed buttons into tabs) is a defect here even if
  it reads well.
- **The HUD under the pointer.** Its controls light by a rule with the light parked. On the board's lightest theme,
  whether a cyan-filled Menu beside a Salty Hand reads as two different things is looked at, not measured.
- **Blur, counted.** The roster and the Vending Machine's page are the screens with the most panes; Task 11 measures
  them. Solid panes (toasts, the spotlight, the HUD) draw no blur.
- **The guard's scrim.** `readScrim` now reads a step's name and looks its value up. A scrim written any other way
  must fail the guard, not pass it unread.
- **The instance's stylesheets** are changed by hand and no check reads them. Its four config forms and their
  stories are the ones to open.
- **Between the PRs.** Each of Tasks 3 to 10 leaves the screens of the others in the old look. The order the owner
  would rather see them land in follows step 2a's list of which look worst in between.
