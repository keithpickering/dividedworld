Record, written 2026-12-13.

# Bar styles: plan

Carries out `docs/plans/2026-12-13-bar-styles-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-13-bar-styles-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-13-bar-styles-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. Run `npm run typecheck` and `npm run build` once after the last task, with the tail in the
PR. No database, bucket or connector is touched.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Tasks 1 to 4 are engine. Task 5 is Divided World's content, which reaches the engine through
`ThemeOption.bars` (Task 2 adds it) and `InstanceUi.bars.smooth` (Task 4 adds it).

**The look.** The board (`docs/plans/2026-10-29-two-worlds-design.md`): the bar is one of the game's own pieces in its
own colors, in one of three styles the theme picks. The references are
`docs/research/2026-12-13-bar-styles/02-themes.html` (each theme with its bar; its `.A` rules are the gel bar and its
`.A.flat` rules the flat bar, at 144 by 19) and `03-smooth-cores.html` (the smooth picture under each).

**What the group bars build laid stays as laid.** `engine/rules/bar-face.acceptance.test.ts`,
`engine/rules/groups.bar.acceptance.test.ts` and `engine/ui/postbit/GroupBar.acceptance.test.tsx` are not edited and
keep passing: this plan only adds to `GroupBar`'s contract and to `groupsProblems`.

## Task 1. The smooth bar's measure, and the fit check on an instance's groups

Model: sonnet

**Files:** `engine/rules/bar-smooth.ts` (new: pure data and measure, no import but types), `engine/rules/bar-smooth.test.ts`
(new), `engine/rules/groups.ts` (`groupsProblems`, at the loop that calls `barProblems`; `GroupLook`'s comment on `badge`
says it must fit both bars), `engine/rules/groups.test.ts`.

Boundary: engine/rules/bar-smooth.ts, engine/rules/groups.ts

Spec:

```ts
// engine/rules/bar-smooth.ts
/** The gel and flat bars in screen pixels: their size, and the room their lettering has (144, less the edge and the outline each side). */
export const SMOOTH: { readonly width: 144; readonly height: 19; readonly room: 140 };
/** Each character the bar measures, as its advance in thousandths of an em: DejaVu Sans Bold's, the widest face in the bar's stack, rounded up. */
export const ADVANCES: Readonly<Record<string, number>>;
/** The width of the words as the gel and flat bars letter them, in whole screen pixels rounded up, or null when a character has no advance. */
export function smoothWidth(words: string): number | null;
/** Problems with the words on the gel and flat bars, each a sentence; none when they fit. `what` names the words in the sentence; alone they are "the text". */
export function smoothProblems(words: string, what?: string): string[];
```

`ADVANCES` has exactly the 42 characters the pixel face has (`A` to `Z`, `0` to `9`, the space, and `'` `.` `-` `!`
`?`), with these values, frozen:

```json
{"0":696,"1":696,"2":696,"3":696,"4":696,"5":696,"6":696,"7":696,"8":696,"9":696,"A":774,"B":763,"C":734,"D":831,"E":684,"F":684,"G":821,"H":837,"I":373,"J":373,"K":775,"L":638,"M":996,"N":837,"O":851,"P":733,"Q":851,"R":771,"S":721,"T":683,"U":813,"V":774,"W":1104,"X":771,"Y":725,"Z":726," ":349,"'":307,".":380,"-":416,"!":457,"?":581}
```

`smoothWidth` measures the words uppercased (`toUpperCase()`): for each character its advance plus 90 (the bar's
letter-spacing, 0.09em, which follows every character, the last too), summed; at the bar's 10px one thousandth of an em
is a hundredth of a pixel, so the width is the sum divided by 100, rounded up. The empty string is 0. A character with
no advance makes the whole measure null.

| words | `smoothWidth` |
| --- | --- |
| `''` | 0 |
| `'I'` | 5 |
| `'A B'` and `'a b'` | 22 |
| `'Member'` | 55 |
| `'Regular'` | 60 |
| `'Old Guard'` | 75 |
| `'Moderator'` | 81 |
| `'Trial Member'` | 96 |
| `'Hall Monitor'` | 97 |
| `"Teacher's Pet"` | 99 |
| `'Administrator'` | 107 |
| `'Personality Core'` | 127 |
| `'WWWWWWWWWWNI'` | 134 |
| `'OOOOOOOOOOOOOOE'` (fourteen O's and an E) | 140 |
| `'OOOOOOOOOOOOOOA'` (fourteen O's and an A) | 141 |
| `'OOOOOOOOOOOOOOO'` (15) | 142 |
| `'WWWWWWWWWWWWWW'` (14) | 168 |
| `'Café'`, `'Teacher’s Pet'` (curly apostrophe), `'A_B'` | null |

`smoothProblems(words, what)`: none when `smoothWidth` is null (a character the bars lack is the pixel face's problem to
report, `barProblems`) and none when it is no greater than `SMOOTH.room` (140 fits, 141 does not). Wider words give one
problem, a sentence that starts with `what` (or `the text`), matches `/gel and flat/`, and holds the measured width and
`140`.

`groupsProblems` (engine/rules/groups.ts), beside every problem it reports on main (`[holds]`): for each group of the
ladder and the conferred groups whose bar words (its `badge` where it has one, else its `name`) `barProblems` finds no
problem with, each problem `smoothProblems` gives for those words is reported as a sentence that starts
`group "<key>"` and matches `/gel and flat/`. Words `barProblems` reports on are not also measured for the gel and flat
bars, so a badge of fourteen W's is still one problem, the pixel face's. A group whose `badge` fits and whose `name`
does not is no problem. A group whose badge is not a string, or is empty, is reported as on main and not measured.

| group's bar words | problems from the bars |
| --- | --- |
| badge `Regular` | none (`[holds]`) |
| badge `OOOOOOOOOOOOOOE` | none (`[holds]`) |
| badge `OOOOOOOOOOOOOOO` (15; the pixel face has room) | one, `group "<key>"…`, `/gel and flat/`, not `/lacks/` |
| no badge, name `OOOOOOOOOOOOOOO` | one, the same |
| badge `Regular`, name `OOOOOOOOOOOOOOO` | none (`[holds]`) |
| badge `WWWWWWWWWWWWWW` (14) | one, `/pixels wide/` and not `/gel and flat/` (`[holds]`) |
| a conferred group, badge `OOOOOOOOOOOOOOO` | one, `/gel and flat/` |

The acceptance tests build their own ladders, as `engine/rules/groups.bar.acceptance.test.ts` does, and import no
instance (`tools/check-engine-boundary.mjs`). That Divided World's groups have no problems is the instance's own test,
`instances/divided-world/groups.test.ts`, which holds without change.

Acceptance: `engine/rules/bar-smooth.acceptance.test.ts`, `engine/rules/groups.smooth.acceptance.test.ts`

## Task 2. A theme's bar style, marked on the root

Model: sonnet

**Files:** `engine/ui/types.ts` (`BarStyle` new; `ThemeOption.bars`, optional, its comment saying what each style is and
that none is the gel bar), `engine/ui/appearance.ts` (`Appearance.bars`; `resolveAppearance`; `applyAppearance`, beside
the line that sets `data-kb-theme`; the header comment names the new mark), `engine/ui/appearance.test.tsx`, and any
builder's test that compares a whole `Appearance` (each read first and given the new field).

Boundary: engine/ui/appearance.ts, engine/ui/types.ts

Spec:

```ts
// engine/ui/types.ts
/** A group bar's style (docs/plans/2026-12-13-bar-styles-design.md): the gel bar, the flat bar or the pixel bar. */
export type BarStyle = 'gel' | 'flat' | 'pixel';
export interface ThemeOption { /* as on main, and: */ readonly bars?: BarStyle; }

// engine/ui/appearance.ts
export interface Appearance { /* as on main, and: */ readonly bars: BarStyle; }
```

`resolveAppearance(pref, themes).bars` is the chosen theme's `bars` where that is `'gel'`, `'flat'` or `'pixel'`, and
`'gel'` where the theme has none or holds anything else (an instance's content is data). The chosen theme is as on main:
a key the instance does not offer, and `"default"`, are the first theme, and then `bars` is the first theme's. Every
other field of the result is as on main (`[holds]`).

`applyAppearance(doc, pref, themes, …)` puts `data-kb-bars` on `doc.documentElement`: `flat` or `pixel` for those
styles, and no attribute for the gel bar. A later apply replaces or removes it. Everything else it does is as on main
(`[holds]`).

| themes (first is the house), preference's theme | `resolveAppearance(...).bars` | root's `data-kb-bars` after `applyAppearance` |
| --- | --- | --- |
| house with no `bars`; `default` | `gel` | absent |
| house with `bars: 'gel'`; `default` | `gel` | absent |
| a theme `steel` with `bars: 'pixel'`; `steel` | `pixel` | `pixel` |
| a theme `green` with `bars: 'flat'`; `green` | `flat` | `flat` |
| house with `bars: 'pixel'`; `default` | `pixel` | `pixel` |
| house with none, `steel` with `pixel`; `nowhere` (not offered) | `gel` | absent |
| a theme with `bars: 'neon'` (cast); that theme | `gel` | absent |
| applied `steel` (pixel), then applied `default` (house, none) | `gel` | absent after the second |
| applied `steel` (pixel), then applied `green` (flat) | `flat` | `flat` after the second |

**Outside the pack** (the test-writer's list of what the pack leaves to the build): the pack's stub makes `Appearance.bars`
optional so the base still type-checks; the build makes it required, as the spec says, and gives
`engine/ui/frame/splash/remember.test.tsx`, which builds an `Appearance` by hand, the field.

Acceptance: `engine/ui/appearance.bars.acceptance.test.tsx`

## Task 3. The bar's marks, and the three styles drawn

Model: sonnet

**Files:** `engine/ui/postbit/GroupBar.tsx` (`GroupBar` gains `smooth`; both bars gain `data-kb-ground`; the header
comment), `engine/ui/postbit/GroupBar.test.tsx`, `engine/ui/postbit/postbit.css` (the `.kb-group-bar` rules),
`engine/ui/tokens.css` (`--kb-font-bar-smooth: Verdana, Geneva, "DejaVu Sans", sans-serif`, new, beside
`--kb-font-bar`; the block's comment rewritten: the bar has three styles, each a game piece drawn whole, and a theme
picks one by name and sets none of these), `tools/check-ui-tokens.mjs` and `tools/test-ui-tokens.mjs` only if the check
refuses the new token or a mix (the builder reads the check first).

Boundary: engine/ui/postbit/GroupBar.tsx

Spec:

```tsx
/** A group's bar. `art` is the URL of the group's 72 by 11 picture for the pixel bar; `smooth` the URL of its 144 by 19 picture for the gel and flat bars. An empty or blank one is none. */
export function GroupBar(props: { readonly look: GroupLook; readonly art?: string; readonly smooth?: string }): JSX.Element;
/** As on main. */
export function OfficeBar(props: { readonly office: BarOffice; readonly color?: string }): JSX.Element;
```

Everything `engine/ui/postbit/GroupBar.acceptance.test.tsx` holds on main still holds (`[holds]`): one `span.kb-group-bar`
whose only content is its words; `data-kb-face` (`art` where `art` is given, else `stripe` for a striped group, else
`hatch`); `--kb-group-color`; `--kb-bar-art`; no `data-kb-stripe`.

New, on `GroupBar`:

| look, art, smooth | `data-kb-ground` | `data-kb-smooth` | inline `--kb-bar-smooth` | `data-kb-face` (`[holds]`) |
| --- | --- | --- | --- | --- |
| stripe false, neither picture | `plain` | absent | not set | `hatch` |
| stripe true, neither | `stripe` | absent | not set | `stripe` |
| stripe false, art `/a/cores.png` only | `plain` | absent | not set | `art` |
| stripe true, art `/a/cores.png` only | `stripe` | absent | not set | `art` |
| stripe false, smooth `/a/cores.svg` only | `plain` | present, `""` | `url("/a/cores.svg")` | `hatch` |
| stripe true, smooth `/a/cores.svg` only | `stripe` | present | `url("/a/cores.svg")` | `stripe` |
| stripe false, both | `plain` | present | `url("/a/cores.svg")` | `art` |
| smooth `''` or `'   '` | as with none | absent | not set | as with none |
| smooth `/a/co"re(s).svg` | `plain` | present | `url("/a/co\"re\(s\).svg")` | `hatch` |

`--kb-bar-art` is unchanged by `smooth`, and `--kb-bar-smooth` by `art`. The words are as on main.

New, on `OfficeBar`: `data-kb-ground` is `plain` for both offices, with or without a color; it never has
`data-kb-smooth` or `--kb-bar-smooth`.

The stylesheet, which the builder's tests hold (read as text, as `GroupBar.test.tsx` reads it today). The style on the
page is the root's `data-kb-bars`: `pixel`, `flat`, or none, which is the gel bar.

- **Pixel** (`:root[data-kb-bars="pixel"] .kb-group-bar`): every rule the bar has on main, unchanged in what it draws
  (144 by 22, the face by `data-kb-face`, the pixel font, the 2px outline). It reads neither `data-kb-ground` nor
  `data-kb-smooth`.
- **Gel** (no mark) and **flat**, as the design's section 3 and the mockup's `.A` and `.A.flat` rules:
  144 by 19 with `max-width: 100%` and `box-sizing: border-box`; a 1px edge of the color mixed 55% toward
  `--kb-group-bar-halo`; `font: bold 10px/17px var(--kb-font-bar-smooth)`; `letter-spacing: 0.09em`;
  `text-transform: uppercase`; centered; `white-space: nowrap`; `overflow: hidden`; `text-overflow: ellipsis`; the words
  in `--kb-group-bar-ink` with eight `text-shadow`s at 1px offsets, no blur, in the color mixed 65% toward the halo.
  They read `data-kb-ground` and `data-kb-smooth`, never `data-kb-face`:
  - ground `plain`: gel is the four-stop gloss (the color mixed 38% toward the ink token; 8% toward it at 48%; the color
    at 52%; mixed 20% toward the halo), flat is the color;
  - ground `stripe`: 45 degree bands 7px wide, the color and the color mixed 50% toward the halo; gel lays its gloss over
    them as an overlay of the ink token fading to nothing by 48% and the halo token from 52% to 20%;
  - `data-kb-smooth`: `var(--kb-bar-smooth)` at 144 by 19 from the border box, in place of the ground and over a striped
    one; gel lays the same overlay over it;
  - gel has corners of 3px, a 1px highlight inside its top edge and a 1px shadow under it; flat has none of the three.
- An office bar with no inline color takes `--kb-office-bar-color` in every style, as on main.
- `prefers-contrast: more`: in every style the edge is the halo; in gel and flat the outline is the halo and the
  stripe, the gloss and the picture go, leaving the color. Forced colors: as the pixel bar on main, in every style. The
  builder checks the words are readable in forced colors in gel and reports what it finds.
- The pixel font's `@font-face` stays; a gel page never draws with it.

Each color is a token or a mix of tokens with the group's color, written the way `tools/check-ui-tokens.mjs` allows on
the board; the overlay's translucent ink and halo are mixes with `transparent`.

**Outside the pack:** a `smooth` URL with a line break is escaped as `art`'s is (`cssUrl`), and one with spaces around
it is trimmed as `art`'s is. The builder's own tests hold each. `ADVANCES` being frozen (Task 1) is the builder's test
too.

Acceptance: `engine/ui/postbit/GroupBar.smooth.acceptance.test.tsx`

## Task 4. The postbit, the profiles and the instance's door

Model: sonnet

**Files:** `engine/ui/types.ts` (`InstanceUi.bars` gains `smooth?: Readonly<Record<string, string>>`, the URL of a
group's 144 by 19 picture by the group's key; the comment says which bar draws which picture),
`engine/ui/postbit/Postbit.tsx` (line 134), `engine/ui/profile/Profile.tsx` (line 94) and `engine/ui/profile/Staff.tsx`
(line 68): each `GroupBar` given `smooth={ui.bars?.smooth?.[group.key]}` beside its `art`;
`engine/ui/postbit/Postbit.stories.tsx` and `engine/ui/profile/Staff.stories.tsx` (a story of each style: the story sets
`data-kb-bars` on the root for its life and takes it off after); `engine/ui/thread/thread.css` line 43 and
`engine/ui/profile-edit/profile-edit.css` line 265 (their comments say a bar is 144px wide in every style);
`engine/ui/postbit/Postbit.test.tsx`, `engine/ui/profile/Profile.test.tsx`, `engine/ui/profile/Staff.test.tsx`; and the
e2e files that measure a postbit or a profile with a bar in it: `e2e/boards/2026-11-06-board-look/14-staff.ts`,
`e2e/phone-postbit.spec.ts`, `e2e/onboarding.spec.ts`, `e2e/board-width.spec.ts`, and any other the builder finds by
running the suite.

The e2e suite runs on the House theme, whose bar becomes the gel bar, 3px shorter than the pixel bar. The builder
re-measures each number the suite holds that a bar's height moves, and says each old and new number in the PR.
`e2e/board-width.spec.ts` skips a bar's lettering in its contrast reading because it is read against its outline; that
stays true of the gel bar (the design's Accessibility section), and the comment there says so for both.

The builder's tests, each driven red first:
- with `ui.bars.smooth[key]` set, the group's bar on the postbit, the profile and the staff profile has
  `data-kb-smooth` and the picture's URL; with only `ui.bars.art[key]`, it has neither and keeps `data-kb-face="art"`;
- axe finds nothing new on the postbit and the two profiles with `data-kb-bars` absent, `flat` and `pixel`.

Acceptance: by eye: on Storybook's postbit and staff profile stories in each of the three styles, and on a phone-width
thread in the House theme, a member's bar, a striped bar and a Boss's two stacked bars look as
`docs/research/2026-12-13-bar-styles/02-themes.png` shows them for that style; nothing clips at the phone's width.

## Task 5. Divided World's bars

Model: sonnet

**Files:** `instances/divided-world/ui/index.ts` (`themes`: `bars: 'pixel'` on `blue-steel` and `fan-site`,
`bars: 'flat'` on `minimal-green`, none on the other three; `bars.smooth: { personalityCores: <the svg's URL> }`, the
file imported with `?url` as the PNG is), `instances/divided-world/ui/group-bars/personality-cores-smooth.svg` (copied
unchanged from `docs/research/2026-12-13-bar-styles/personality-cores-smooth.svg`),
`instances/divided-world/licenses.json` (a row: files `ui/group-bars/personality-cores-smooth.svg`, maker "Divided
World", terms "layer", work "Personality Cores bar, smooth", note: "Drawn in a design session with Claude in December
2026 (docs/research/2026-12-13-bar-styles/03-smooth-cores.html). It refers to Valve's Portal, which is not licensed
here. A machine-made image may hold no copyright for this license to cover."),
`instances/divided-world/ui/group-bars.test.tsx`, `instances/divided-world/ui/themes.test.tsx` where it lists what a
theme entry holds.

`group-bars.test.tsx`, each case driven red first:
- the themes' bar styles are exactly: `blue-steel` and `fan-site` pixel, `minimal-green` flat, and `house`, `midnight`
  and `hot-rod` none (poison: `bars: 'pixel'` on the house theme);
- every theme whose bar is the pixel bar letters its buttons in a pixel face: its stylesheet sets `--kb-button-font` to
  a stack that starts with Silkscreen; and no gel or flat theme does (poison: a copy of Blue Steel's entry with its
  sheet's `--kb-button-font` line removed);
- every key in `bars.smooth` is a group's key, and each picture is an SVG whose `viewBox` is `0 0 144 19` and which
  loads nothing: no `href`, no `url(` but a fragment of its own (`url(#…)`), no `<image>`, `<script>` or
  `<foreignObject>` (poison: a key no group has; a `viewBox` of `0 0 148 19`; an `<image href="https://…">`);
- no theme sets `--kb-font-bar-smooth`: `BAR_TOKEN` in that file gains it (poison: a sheet that sets it);
- every group's bar words give no `smoothProblems`, beside the `barProblems` case that is there.

The Strategy Guide (`instances/divided-world/guide/strategy-guide.md`, lines 195, 215 and 235) names the group bar and
the office title under it and says nothing of how a bar is drawn; the builder reads those lines and confirms they stay
true, and changes no word of Gabe's.

The PR leaves the template's license box ticked: the picture is offered under the instance's regular terms, as its row
says.

Acceptance: by eye: in the running app, a Boss's post shows the smooth test chamber reading PERSONALITY CORE over a red
ADMINISTRATOR gel bar in the House theme, light and dark, and in Midnight and Hot Debate; the same pair flat in Minimal
Green; and the pixel pair, as built, in Blue Steel and Fan Site. Changing the theme in settings changes every bar on the
page at once.

## Review focus

- Every place a bar is drawn outside a page whose root `applyAppearance` has marked (the front door's sample thread
  before sign-in, the splash, an email, a share picture, Storybook, a second document): each must show the theme's
  style or be shown to draw no bar.
- The moment between the mark going on the root and the theme's stylesheet arriving: on a theme change the bars change
  style a beat before the page's colors do, or after; whether that is seen.
- The gel bar's fit is an estimate from DejaVu Sans Bold. On a machine with Verdana, and on one with neither Verdana nor
  DejaVu (the last fallback, `sans-serif`), whether "Personality Core" and the widest words the check allows still fit
  or end in an ellipsis.
- A group whose color is very light or very dark: the gel bar's edge, gloss and outline are mixes of the color, and a
  near-white or near-black group may lose its edge against the postbit or its gloss altogether.
- A group with a smooth picture and a stripe, and one with only a pixel picture on a gel page: the first shows the
  picture, the second its color and stripe; both must read as meant and neither as broken.
- Whether `groupsProblems` runs anywhere a deployed function reads an instance's stored groups, so that the new fit
  check could refuse rows an older release wrote.
- The SVG picture as a CSS background from the instance's origin: that it draws in Chromium, Firefox and WebKit at 1x
  and 2x, and that its own gradients' ids cannot collide with anything, since it is an image and not inline.
