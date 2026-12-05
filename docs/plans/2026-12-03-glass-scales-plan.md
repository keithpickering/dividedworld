# The glass's scales: plan

Record, written 2026-12-03. Carries out step 1 of `docs/plans/2026-12-03-glass-language-design.md` (its sections are
cited as §N), task by task: the glass's type roles, spacing scale, layout measures and shape roles at today's values,
a world label on every stylesheet, and `tools/check-ui-tokens.mjs` extended to hold them.

Every task is test first: the test named, its red run recorded, then the code, then the green run. All of it is drawing.
There is no SQL, no migration and no deployed service. No state a player, a character or a post can be put in is added,
and no response, payload, Realtime event or timing changes, so nothing here could be computed from a private fact. No
stored setting changes shape (`glass.json` is built into the bundle), so nothing is split over two releases. No copy a
player reads changes.

The layers: the token names, their plain defaults, `glassVars` and every check are engine. Every value is the
instance's, in `instances/divided-world/ui/glass.json`, carried by `GlassTheme` (`engine/ui/types.ts`). Task 2 says
what that interface gains.

Checks changed, each with its poison: `tools/check-ui-tokens.mjs` (Tasks 3 and 4), `tools/check-glass-contrast.mjs`
(Task 2) and the board match (`e2e/board-match.ts`, Task 5).

The order: 1, then 2, then 3, 4 and 5 in any order, then 6 to 11 in any order, then 12. One PR for all of it, or one for
Tasks 1 to 5 and one each after, as the build session judges; each task leaves `npm run build` and the end-to-end suite
green.

What every task may assume, from the code as it stood on 2026-12-03:

- `applyGlass` (`engine/ui/glass/apply.ts`) writes every property `glassVars` returns as an inline style on
  `document.documentElement` (`web/src/App.tsx`, `engine/ui/appearance.ts`). An inline property beats a stylesheet
  rule, so a token a stylesheet must swap for the phone layout has a name `glassVars` never writes.
- The phone layout is `:root[data-kb-layout='phone']`, set by `engine/ui/glass/useBoard.ts` from `boardLayout`
  (`engine/ui/glass/board.ts`). `boardSwitch` works the width out from the smallest phone size over the smallest Main
  size in `glass.sizes` (16 over 20 today, so 1152px).
- `tools/check-ui-tokens.mjs` reads every tracked `.css`, `.ts` and `.tsx` under `engine/ui/` but the two names files
  and tests. `cssFaults(file, text)` walks declarations with comments blanked; `tokenFaults(files)` is the pure entry
  `tools/test-ui-tokens.mjs` drives. An instance's stylesheets are not read.
- `engine/ui/glass/base.css` holds the chamfer steps `--kb-glass-chamfer-1` to `-5` (16, 20, 24, 34, 40px) and the
  skews `--kb-glass-skew` (-10deg) and `--kb-glass-skew-tag` (-12deg).
- The board match (`e2e/board-match.ts`, `e2e/boards.spec.ts`) holds each glass screen to its board's landmarks: a box
  within 8px of place and 4px of size, the same family, size, weight and opaque color, tracking within half a pixel. A
  manifest (`e2e/boards/`) records a decided departure with `buildShift`, a `box` mode or `buildSize`; 920 are
  recorded across 833 landmarks today. Its report, with each mismatch's numbers, is written to
  `e2e/report/boards/<board id>/index.html`.
- `e2e/glass-layout.spec.ts` fails a screen whose content overflows or whose control label splits;
  `e2e/glass-text.spec.ts` holds text sizes and contrast. Neither compares pictures. A new Playwright spec needs a row
  in `e2e/cost.json` (`tools/check-e2e-cost.mjs`).
- Of the 88 stylesheets under `engine/ui/`, 46 read glass tokens only, 21 read board tokens only (the names
  `engine/ui/tokens.css` declares), 14 read both, and 5 read neither. Eleven rules read both worlds' tokens in one
  block.
- The census of the glass's stylesheets: 575 `font-size` declarations (478 read a `--kb-glass-size-*` token), 390
  `font-weight` literals (800: 148, 600: 82, 700: 70, 500: 46, 400: 34), 202 `letter-spacing` (181 pixel literals), 14
  `line-height` values, and the padding, margin and gap lengths 12, 16, 14, 10, 8, 6, 4, 20 and 32px in that order of
  use. 203 rules restate a font size for the phone layout.

## The tokens

Named once here; Task 2 lands them and every later task reads them.

**Type roles** (`glass.json` `type`, a record keyed by role; the ten keys are required and no other is allowed):

| Role | `face` | `weight` | `px` | `phone` | `leading` |
|---|---|---|---|---|---|
| `display` | display | 400 | 112 | 64 | solid |
| `headline` | display | 400 | 52 | 40 | solid |
| `heading` | display | 400 | 40 | 26 | solid |
| `subhead` | display | 400 | 26 | 20 | solid |
| `title` | body | 800 | 34 | 26 | solid |
| `lead` | body | 800 | 24 | 20 | snug |
| `read` | body | 600 | 22 | 17 | open |
| `body` | body | 600 | 21 | 17 | open |
| `label` | body | 800 | 20 | 16 | solid |
| `eyebrow` | body | 800 | 20 | 16 | solid |

For each role, as custom properties:

- `--kb-glass-type-<role>-size-main` and `-size-phone`, in rem (px over 16), written by `glassVars`.
- `--kb-glass-type-<role>-size`, declared in `engine/ui/glass/tokens.css` as `var(--kb-glass-type-<role>-size-main)`
  under `:root` and as `var(--kb-glass-type-<role>-size-phone)` under `:root[data-kb-layout='phone']`. `glassVars`
  never writes it.
- `--kb-glass-type-<role>`, the `font` shorthand, written by `glassVars`:
  `<weight> var(--kb-glass-type-<role>-size)/var(--kb-glass-leading-<leading>) var(--kb-glass-font-<face>)`.
- `--kb-glass-type-eyebrow-tracking`: `var(--kb-glass-tracking-wide)`; `--kb-glass-type-label-tracking`:
  `var(--kb-glass-tracking-label)`. No other role has a tracking of its own.

**Weights** (`weights`): `--kb-glass-weight-quiet` 500, `-regular` 600, `-strong` 800. The display face's weight is
the glass's own (`type.display.weight` in its `glass.json`; Anton's 400 for Divided World), never a fourth step: the
face carries it. Text is set in the display face only by a class in engine/ui/glass/base.css (`.kb-glass-display`,
the face with its capitals and its wrap for a heading, or `.kb-glass-display-face`, the face alone, for text that is
not set as a heading: an initial, a count, a measuring probe) or by a role whose face is the display face, and those
alone set its weight; no other rule names the display
face or its weight, and the tiers' check refuses one that does (the owner, 2026-12-05: "Go with your recommendation",
the face carrying its own weight, over a fourth weight, turning off synthetic bold, or a literal 400).

**Leadings** (`leadings`): `--kb-glass-leading-display` 0.95, `-solid` 1, `-snug` 1.2, `-open` 1.5.

**Trackings** (`trackings`, in em): `--kb-glass-tracking-none` 0, `-hair` 0.01em, `-tight` 0.025em, `-open` 0.05em,
`-label` 0.09em, `-wide` 0.15em.

**Spacing** (`space`, in px): `--kb-glass-space-3xs` 2, `-2xs` 4, `-xs` 8, `-s` 12, `-m` 16, `-l` 24, `-xl` 32,
`-2xl` 48, `-3xl` 64, `-4xl` 96.

**Measures** (`measures`): `--kb-glass-measure-gutter` (64px; the phone layout's is today's
`clamp(16px, 4.44vw, 64px)`, which stays in `shell.css` as the one place it is written),
`--kb-glass-measure-content` (1312px), `--kb-glass-measure-bar` (85px), `--kb-glass-measure-title-gap` (today's
`--kb-glass-title-gap`, renamed, with its phone value) and `--kb-glass-measure-pane-pad` (the padding the glass's
panels repeat most; Task 6 reads it from `shell.css` and `parts.css`). A measure is named and used; a width or a
height is not a tier and is not checked.

**Shape**: `--kb-glass-chamfer-0: 12px` joins the five in `base.css`.

**Controls** (`glass.json` `controls`, `DEFAULT_CONTROLS`): a control's `pad` and the row's `gap` name a spacing step
and `spacing` names a tracking, the way `size` names a size today; `size` names a role, and the `phone` block keeps
only `height` and `pad`, since a role's size changes on the phone by itself. Divided World's become: `m` pad `l` (24,
from 22), `s` pad `m`, phone `m` pad `m`, phone `s` pad `s`, gap `s` (12, from 10), spacing `label`.

## Task 1. The picture sheets

Model: sonnet

Nothing compares a screen's picture today, and this plan moves most screens by a few pixels. This tool is how the build
session, the reviewers and the owner see each one before and after. It is a tool, not a guard, so it is neither
`check-` nor `test-` and has no row in `tools/build.mjs`.

**Files:** a new `e2e/story-shots.ts` and `e2e/story-shots.test.ts`; `package.json` (a `shots` script that runs it
with Node's type stripping, as `test:engine` runs its files); `.gitignore` for its output folder.

**What:**
- `npm run shots -- take <label>`: against the end-to-end build served as `playwright.config.ts` serves it,
  it opens every board story (`e2e/board-stories.ts` lists their ids) and every glass screen
  (`e2e/glass-screens.ts`: `PAGES`, `OVERLAYS`, `FIXTURE_OVERLAYS`, `STORIES`, each brought up by that file's `open`),
  at 1440 by 900 and at 390 by 844, with reduced motion and UTC, waits for `data-kb-drawn` as `e2e/glass-text.spec.ts`
  does, and writes one full-page PNG each to `e2e/report/shots/<label>/<size>/<screen>.png`. Device scale 1.
- `npm run shots -- compare <before> <after>`: writes `e2e/report/shots/compare.html`, every screen's two
  pictures side by side, ordered by the share of pixels that differ, with that share printed, and a list of screens
  present on one side only.
- It reuses `open` and the screens' lists by importing them; it defines no list of its own.

**Tests first:** the pure parts, the ordering by difference and the one-side-only list, are exported and tested in
`e2e/story-shots.test.ts`, which the unit run collects as it does `e2e/glass-layout.test.ts`. Red first on a planted
pair of lists.

**Then:** `take before` at the commit this plan starts from. The folder is kept for the whole build (it is ignored by
git) and is what every later task compares against.

## Task 2. The tokens

Model: sonnet

**Files:** `engine/ui/types.ts`, `engine/ui/glass/apply.ts`, `engine/ui/glass/apply.test.tsx`,
`engine/ui/glass/tokens.css`, `engine/ui/glass/base.css`, `engine/ui/glass/board.ts`, `engine/ui/glass/board.test.tsx`,
`instances/divided-world/ui/glass.json`, `tools/check-glass-contrast.mjs`, `tools/test-glass-contrast.mjs`.

**What:**
- `GlassTheme` gains `type` (`Record<GlassRole, GlassType>`, `GlassRole` the closed union of the ten), `weights`,
  `leadings`, `trackings`, `space` and `measures`, as "The tokens" gives them. `GlassSize` and `sizes` stay until
  Task 12, so the stylesheets convert task by task.
- `glassVars` writes the properties "The tokens" lists. `GlassControls` changes as "Controls" says; `controlsOf` and
  `DEFAULT_CONTROLS` follow.
- `tokens.css` declares every new name with a plain default (system fonts, the same numbers), the ten `-size` swaps
  and the phone rule.
- `boardSwitch` and `boardLayout` take `Pick<GlassTheme, 'type'>`: the smallest `phone` over the smallest `px`. The
  answer for Divided World stays 1152.
- `tools/check-glass-contrast.mjs`, where it reads `glass.sizes` (the loop after "Fonts, and each size in its face"):
  it reads `glass.type` instead. A role's family is the first family the standard key's `--kb-glass-font-<face>`
  names; its ink at `px` must reach `INK_FLOOR`, its `phone` must reach `PHONE_FLOOR`, its `leading` must be a key of
  `leadings`, and the ten roles must all be there with no other. Each of `weights` must be a weight the body family
  has a normal face for in `fonts`. Each `space` step must be a whole number of pixels, larger than the one before.

**Tests first, red:** in `apply.test.tsx`, the properties of one role (its two sizes in rem, its shorthand), a control's
pad as a `var()` of a step, and that `--kb-glass-type-body-size` is not among what `glassVars` returns. In
`board.test.tsx`, the switch from roles. In jsdom a stylesheet's `var()` does not resolve, so the phone swap is held by
Task 12's end-to-end assertion, not here.

**Poisons (in `tools/test-glass-contrast.mjs`):** a `type` with a role missing; one with an eleventh role; a role at
17px in the body face (under the ink floor); a `phone` of 15; a `leading` no list has; a weight no face has; a `space`
list out of order. Each must fault by name.

## Task 3. The world labels and their check

Model: sonnet

**Files:** `tools/check-ui-tokens.mjs`, `tools/test-ui-tokens.mjs`, and every stylesheet under `engine/ui/` but the two
names files.

**What the check gains:**
- `worldSections(text)`, exported and pure: the sections a stylesheet's world comments open. A world comment is exactly
  `/* world: glass */` or `/* world: board */` on a line of its own; a section runs to the next one or the file's end.
- `worldFaults(file, text)`: a rule before the first world comment; a world comment with any other word; a `var()` of a
  `--kb-glass-*` name in a board section; a `var()` of a name `engine/ui/tokens.css` declares in a glass section. The
  board's names are read from that file, never listed in the check. `tokenFaults` runs it for every stylesheet.

**Labeling the tree:** a stylesheet that reads only glass tokens opens with `/* world: glass */` under its header
comment, one that reads only board tokens with `/* world: board */`. The 5 that read neither take the world of the
screen that loads them. The 14 that read both are cut into sections where they stand (a glass screen's preview of a
post is a board section). Each of the 11 rules that reads both worlds' tokens in one block is settled by where its
element is drawn: it takes that world's token for the value it borrowed, or is split in two. A rule the session cannot
place is reported to the owner in the PR, never given a third label.

**Tests first, red:** the real tree fails by name before any label is written; that run is recorded.

**Poisons:** a stylesheet with no label; a rule above the first label; `/* world: arena */`; a board section reading
`var(--kb-glass-text)`; a glass section reading `var(--kb-size-small)`; and, clean, a file with two sections each
reading its own tokens.

## Task 4. The tiers' check

Model: sonnet

**Files:** `tools/check-ui-tokens.mjs`, `tools/test-ui-tokens.mjs`.

**What:** `tierFaults(file, text)`, run by `tokenFaults` on every glass section of every stylesheet not in `OBJECTS`.
Each fault names the file, the line, the literal and the step nearest to it.

| Property | Allowed |
|---|---|
| `font` | `var(--kb-glass-type-<role>)`, `inherit` |
| `font-size` | `var(--kb-glass-type-<role>-size)`; `min()`, `max()` or `clamp()` whose lengths are such a `var()`, a viewport or container length, or a `calc()` of them; a length in `em` or percent; `inherit` |
| `font-weight` | `var(--kb-glass-weight-*)`, `inherit` |
| `line-height` | `var(--kb-glass-leading-*)`, `normal`, `inherit` |
| `letter-spacing` | `var(--kb-glass-tracking-*)`, a role's `-tracking`, `normal`, `0` |
| `padding`, `margin`, `gap` and their longhands (`-top`, `-inline`, `row-gap`, `column-gap` and the rest) | each length a `var()` of a `--kb-glass-space-*`, `--kb-glass-measure-*` or `--kb-glass-control-*` name; `0`; `auto`; a percentage; a length in `em`; `1px`; the frame's own measures `var(--kb-cut)`, `var(--kb-cut-in)` and `var(--kb-border)`, each held where it is set; a length in `lh`; a `calc()` of those; a custom property the same rule or file sets from those (the owner, 2026-12-04: "Yes, allow the frame's measures in spacing") |
| `--kb-cut` | `var(--kb-glass-chamfer-*)` |
| a `skewX()` anywhere in a value | its angle `var(--kb-glass-skew)` or `var(--kb-glass-skew-tag)`, or a `calc()` that negates one |

- A screen's own custom property that feeds one of these (`--kb-button-pad`) is followed one step: the check reads the
  property's own declaration in the same file and holds it to the same list.
- **`OBJECTS`**, exported, each with its reason, as `CANVASES` is in `tools/check-effect-canvas.mjs`:
  `engine/ui/cards/postcard.css`, `engine/ui/vending/pack.css`, `engine/ui/vending/opening.css`,
  `engine/ui/orbs/orbs.css`, `engine/ui/cards/marks.css`, `engine/ui/glass/ban-stamp.css` (drawn objects, sized
  against their own box, §11), and `engine/ui/cards/hand-board.css`, `engine/ui/orbs/orbs-board.css`,
  `engine/ui/reactions/reactions-board.css` (a board's specimen at the board's own pixels). A path in `OBJECTS` that is
  no tracked file fails. Nothing joins the list without the owner's word.
- **`COMPUTED`**, exported, each entry a file, a selector and a property with its reason: a declaration worked out
  from what no step can say (the instance's reach times a drawn stage's width, a size fitted to its card's width, a
  padding worked out from text sizes) is exempt from the tiers. An entry that matches no declaration fails. Nothing
  joins the list without the owner's word (the owner, 2026-12-04: Task 9's `.kb-wardrobe-room` padding,
  `.kb-class-name` font-size and line-height, and `.kb-class-cards[data-kb-overflow] > legend` padding-block).
- **In a script** (`scriptFaults`): a string or a number given to `fontSize`, `fontWeight`, `lineHeight`,
  `letterSpacing`, `padding*`, `margin*`, `gap`, `rowGap` or `columnGap` of an object fails unless it is one of the
  allowed forms above. None exists today; the branch is for the next one.
- **`PENDING`**, for this plan's life only: the stylesheets not yet converted, listed by path. `tierFaults` skips
  them. Each of Tasks 6 to 11 removes its files from it, and Task 12 removes the list and the code that reads it. A
  path in `PENDING` that has no fault left fails, so the list cannot hold a converted file.

**Tests first, red:** with `PENDING` empty the real tree fails with a count for each property; that run is recorded in
the PR as the size of the work, then `PENDING` is filled.

**Poisons:** one for each row of the table (`font-size: 22px`; `font: 800 20px/1 var(--kb-glass-font-body)`;
`font-weight: 700`; `line-height: 1.3`; `letter-spacing: 2px`; `padding: 6px 12px`; `gap: 10px`;
`margin-top: calc(var(--kb-glass-space-m) + 3px)`; `--kb-cut: 14px`; `transform: skewX(-14deg)`), a local property fed a
literal and then used as a padding, a style object with `fontSize: 22`, a path in `OBJECTS` that does not exist, and a
`PENDING` file with nothing left to convert. And, clean: each allowed form, a board section holding `padding: 6px`, and
an `OBJECTS` file holding anything.

## Task 5. The board match records a type a decision moved

Model: sonnet

**Files:** `e2e/board-match.ts`, `e2e/board-match.test.ts`.

**What:** `Landmark` gains `buildType?: { weight?: number; letterSpacing?: number; color?: string }`, read by
`compareType` as `buildSize` is: where it gives a field, the build is held to that value (tracking within
`SPACING_TOLERANCE`) and the board's value is not compared; the fields it leaves out are held to the board's as ever.
`buildSize` stays as it is.

**Tests first, red (in `e2e/board-match.test.ts`):** a build whose weight differs from the board's and matches
`buildType.weight` passes; one that matches neither fails naming the weight; a `buildType` that names the board's own
value fails as a departure that is none, the way a `buildShift` the manifest has wrong does.

## Tasks 6 to 11. Converting the stylesheets

Model: sonnet

One task for each group. Each converts every glass section of its files, removes them from `PENDING`, and settles the
manifests its screens are held by.

| Task | Files |
|---|---|
| 6 | `engine/ui/glass/` but `ban-stamp.css`, and the controls in `glass.json` |
| 7 | `engine/ui/frame/` |
| 8 | `engine/ui/cards/` but the three in `OBJECTS`, and `engine/ui/cards/config/` |
| 9 | `engine/ui/characters/`, `account/`, `profile-edit/`, `wardrobe/` |
| 10 | `engine/ui/vending/vending.css`, `reactions/reactions.css`, `orbs/` but its two in `OBJECTS`, `tips/`, `audio/`, `presence/`, `board/`, `events/` |
| 11 | `engine/ui/admin/`, `log/`, `rankings/`, `season/`, `alerts/`, `updates/`, `guide/`, `welcome/`, `front-door/`, `conduct/`, `contact/`, `license/`, and any stylesheet still in `PENDING` |

**The mapping, for every task.** A value not in a table goes to the nearest step, the larger on a tie.

- **Font size.** `--kb-glass-size-display-xl` and `7rem` to `display`; `-display-l` to `headline`; `-display-m` to
  `heading`; `-display-s` to `subhead`; `-display-xs` to `label`'s size in the display face; `-title` to `title`;
  `-lead` to `lead`; `1.375rem` to `read`; `-body` to `body`; `-label` to `label`. Other literals: 64 and 68px to
  `headline` (§17); 54 and 58 to `headline`; 46 to `heading`; 28 and 30 to `subhead`; 32 to `title`; 23 to `lead`; 18
  to `label`. `PageHead`'s `size="roster"` and its rule go: both titles are `display`, and the prop is removed from
  `PageHead.tsx` and its callers.
- **A phone rule's font size.** Where it sets the size its rule's role has on the phone, it is deleted. Where it sets
  another, it stays and names the role whose phone size that is (`-phone-display` after `lead` is `lead`'s own 20 and
  goes; after `body` it is `lead`'s size and stays). A phone literal of 18px becomes 17 (`body`), 28 becomes 26.
- **A rule with no phone rule of its own.** It takes its role, and so the role's phone size where it is reached on the
  phone layout. Look at each such screen's phone picture before and after: where the smaller text is wrong for what it
  labels, say so in the PR; do not add a size.
- **A phone size on the Main layout** (`-phone-body`, `-phone-small` or `-phone-display` in a rule the phone layout
  does not guard). Where the rule is reached only on the phone layout, it moves under
  `:where(:root[data-kb-layout='phone'])` and takes the role. Where it is reached on the Main layout, it takes the
  role at its Main size, and the picture shows it.
- **Weight.** 400 in the display face: the declaration goes, and the element takes the display face from `.kb-glass-display`, `.kb-glass-display-face` or its role, which carry its weight. 500 to `quiet`, 600 to `regular`, 700 and 800 to
  `strong`. A weight equal to what the element already inherits is deleted, not converted.
- **Leading.** 0.9 to 1 to `solid` (`display` is not used in step 1); 1.1 to 1.3 to `snug`; 1.4 and above to `open`.
  `normal` stays.
- **Tracking.** The token nearest the declaration's pixels over its rule's font size in pixels: at 20 to 24px, 0.5px is
  `tight`, 1px is `open`, 1.5 and 2px are `label`, 3px and wider is `wide`; on the display face at 40px and up, 1px is
  `hair` or `tight`. `var(--kb-glass-control-spacing)` stays.
- **Padding, margin, gap.** 1px stays; 2 to `3xs`; 3 to 5 to `2xs`; 6 to 9 to `xs`; 10 to 13 to `s`; 14 to 19 to `m`; 20
  to 27 to `l`; 28 to 39 to `xl`; 40 to 55 to `2xl`; 56 to 79 to `3xl`; 80 and up to `4xl`. A negative margin is
  `calc(-1 * var(...))`. A length that is the page's gutter, the bar's height, the title gap or a pane's padding takes
  its measure. A length in a `calc()` with a measured value (`--kb-hud-measured`) keeps the `calc()` and converts its
  literal terms.
  Where the nearest step breaks the layout (a column overflows, a label wraps, a test's held size fails), the value
  keeps its old length written as a sum of steps (`calc(var(--kb-glass-space-m) + var(--kb-glass-space-2xs))` for 20),
  with a comment naming what the nearest step breaks and §10 (the owner, 2026-12-04).
- **Chamfer.** `--kb-cut` of 10, 12 or 14px to `--kb-glass-chamfer-0`; 18 to `-2`; 24 to `-3`; 26 to `-3`.
- **Skew.** `skewX(-10deg)` to `var(--kb-glass-skew)`; the spinner's bars with it. The Vending Machine's `-14deg`
  (`vending.css`) becomes `--kb-glass-skew-tag`.

**How.** A session may write itself a script for the mechanical part; the script is not committed. Every converted
file is read once after it.

**Proof, for every task:**
- `npm run build` green with the task's files out of `PENDING`.
- The end-to-end suite green. `e2e/glass-layout.spec.ts` is the one that catches a padding that grew into an
  overflow or split a label: fix the layout with a step, never with a literal.
- **The manifests.** Run `e2e/boards.spec.ts` and read each failing board's report. Each mismatch is a landmark this
  task moved, grew or restyled: record it in the manifest with `buildShift`, a `box` mode, `buildSize` or `buildType`,
  and a comment naming the cause ("the spacing scale", "the `display` role", "the `label` tracking") and
  `docs/plans/2026-12-03-glass-language-design.md` §10. A mismatch the scales do not explain is a bug in the
  conversion: fix the stylesheet. No landmark is dropped and no `type: false` is added.
- `npm run shots -- take after-<task>` and `compare before after-<task>`. The PR names the ten screens that
  moved most at each size and says what moved. A screen that differs by more than a few pixels of place anywhere is
  looked at, not counted.

**Task 6 also:** names the measures in `shell.css` and `parts.css`, moves `GlassButton`'s rules onto the control
tokens' new forms, and converts `glass.json`'s `controls`. `e2e/glass-hover.spec.ts` and the parts' tests
(`engine/ui/glass/parts.test.tsx`) hold the button.

**Task 7 also:** the HUD's bar is the tightest layout in the game (`frame.css`, the pick's fit, the orbs' row, the
phone's sheet). Its heights are measured and fed back (`--kb-hud-measured`), so a padding that grows is absorbed, but
`e2e/glass-top.spec.ts`, `e2e/banner-height.spec.ts` and the two HUD boards (`01-main`, `02-phone`, `35-hud-cap`) are
read with care, and the bar's height at 1440 and at 390 is reported before and after.

## Task 12. The old size tokens go

Model: sonnet

**Files:** `engine/ui/types.ts`, `engine/ui/glass/apply.ts`, `engine/ui/glass/tokens.css`,
`instances/divided-world/ui/glass.json`, `tools/check-ui-tokens.mjs`, `tools/test-ui-tokens.mjs`,
`tools/check-glass-contrast.mjs`, `e2e/glass-text.spec.ts` where it reads sizes, every reader of
`--kb-glass-size-*` left (`engine/ui/glass/Motion.board.stories.tsx` is one), and the instance's own stylesheets.

**What:**
- `GlassSize`, `GlassTheme.sizes`, every `--kb-glass-size-*` property and `--kb-glass-title-gap` are removed.
- The instance's stylesheets (`instances/divided-world/ui/`) read the role tokens in place of the size tokens. They
  are not held by the tiers' check (§11) and are converted only as far as the removed names require.
- `PENDING` and the code that reads it are removed from the check, with the poison for it.
- If nothing under `instances/` or the mail theme reads Barlow Condensed at 700, its two 700 faces leave `fonts` and
  the `fonts/` folder; if anything does, they stay and the PR says what reads them.
- A new assertion in `e2e/glass-text.spec.ts`: on the phone layout the computed `font-size` of a `body` text is the
  role's `phone` in pixels, and on the Main layout its `px`. Red first with the phone rule in `tokens.css` removed.

**Proof:** `grep -rn "kb-glass-size-\|PENDING" engine tools instances e2e` shows nothing but records and this plan; `npm
run build` and the end-to-end suite green; a last `npm run shots -- take after` and `compare before after`, attached to
the PR as the list of what moved, with the Vending Machine's title and the four page titles of §17 called out for the
owner.

## Review focus

- **A snap that breaks a tight layout the tests do not visit.** `glass-layout` reads the listed screens at 1440, at 390
  and at 200% text. A state it does not open (a long character name in the HUD's pick, a full hand, a queue of twelve
  alerts) can overflow where the fixture's does not.
- **Phone text that shrank.** 144 rules had no phone size of their own and now take the role's. Each is right by the
  text rules, but a label that was 20px beside an icon sized for it can now sit wrong.
- **A departure recorded that was a bug.** A `buildShift` makes any move pass. Every one added by this plan should be a
  few pixels and explained by a step named in its comment; a shift of tens of pixels is a layout that broke.
- **The cascade.** A deleted `font-weight` or phone rule was deleted because the role or the parent already gives the
  value. Where another rule of higher specificity sat between them, the deletion changed the text.
- **A world label that is wrong but passes.** A section that reads no token of either world is held by nothing. The 5
  stylesheets that read neither are the ones to read.
- **The 11 rules that read both worlds.** How each was settled, and whether any was settled by changing what a player
  sees.
- **`boardSwitch`.** The width at which the layout changes is worked out from the roles. A role added later with a
  smaller size moves it for every player.
