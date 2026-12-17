Record, written 2026-12-13.

# Group bars: plan

Carries out `docs/plans/2026-12-13-group-bars-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-13-group-bars-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-13-group-bars-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. Run `npm run typecheck` and `npm run build` once after the last task, with the tail in the
PR. No database, bucket or connector is touched.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Tasks 1 to 4 are engine. Task 5 is Divided World's content, which reaches the engine through
`InstanceUi.bars` (Task 4 adds it), as pip images do through `InstanceUi.pips`.

**The look.** The board (`docs/plans/2026-10-29-two-worlds-design.md`): the bar is one of the game's own pieces in its
own colors. The references are `docs/research/2026-12-13-group-bars/02-face.html` and `03-cores.html`, whose canvases
draw every bar pixel for pixel at 88 by 15.

**Amended 2026-12-13, after the build: the smaller bar** (the design's section 6; the owner chose it on PR #1661). The
build session that owns PR #1661 carries this out on its branch. Everything below stands except where this amendment
gives a new number; where a task says 88 by 15, 176 by 30, seven rows, the old widths, 82 or
`bar-face-glyphs.json`, read this instead.

- **Task 1.** `GLYPHS` is `docs/research/2026-12-13-group-bars/bar-face-small-glyphs.json`: the same 42 characters, each
  5 rows. Glyph widths: 3, except `I`, `'`, `.` and `!` 1; `N` 4; `M` and `W` 5; the space 2. `BAR` is
  `{ width: 72, height: 11, room: 66 }` (72, less the edge, the bevel and the outline each side). `barWidth`,
  `barProblems` and `groupsProblems` behave as specified, with the room 66:

  | words | `barWidth` |
  | --- | --- |
  | `''` | 0 |
  | `'I'` | 1 |
  | `'A B'` | 10 |
  | `'Member'` and `'member'` | 27 |
  | `'Regular'` | 27 |
  | `'Moderator'` | 37 |
  | `"Teacher's Pet"` | 48 |
  | `'Administrator'` | 50 |
  | `'Personality Core'` | 61 |
  | `'WWWWWWWWWWNI'` | 66 (fits) |
  | `'AAAAAAAAAAAAAAAAA'` (17) | 67 (one problem, `/pixels wide/`, holding `67` and `66`) |
  | `'Café'`, `'Teacher’s Pet'`, `'A_B'` | null |

  The pack's amendment `02-bar-face.acceptance.test.ts` is `engine/rules/bar-face.acceptance.test.ts`'s new text. The
  other two acceptance tests stand: fourteen W's are still too wide, and `GroupBar`'s contract does not change.
- **Task 2.** The font is rebuilt from the new table: still 100 units to an art pixel, 800 to the em and a `font-size` of
  16px; the baseline is under the fifth row; ascender 500, descender -100. `bar-face.otf` is committed again and the
  check holds it to the new table.
- **Task 3.** The bar is 144 by 22. Its lettering sits with the capitals' top three art pixels under the bar's top. The
  art face draws `var(--kb-bar-art)` at 144 by 22. The edge, bevel, hatch, stripe and outline keep their art-pixel
  sizes.
- **Task 4.** The phone postbit's heights are measured again with the 22px bar, and the old, built and new numbers are in
  the PR.
- **Task 5.** `instances/divided-world/ui/group-bars/personality-cores.png` is replaced by
  `docs/research/2026-12-13-group-bars/personality-cores-small.png`, copied unchanged; the instance's test holds each
  picture to 72 by 11 (poison: the old 88 by 15 file); the license row's note names `05-small-cores.html`.
- Every builder's test, story, comment and e2e number written for the 88 by 15 bar is brought to the new one.

Acceptance of the amendment, by eye, beside the tasks' own lines: on a phone-width thread and on the front door's sample
thread, each bar's capitals are no taller than the name's, the lettering is crisp, and the Boss's two bars look as
`docs/research/2026-12-13-group-bars/05-small-cores.png` shows them.

## Task 1. The face's measure, and the fit check on an instance's groups

Model: sonnet

**Files:** `engine/rules/bar-face.ts` (new: pure data and measure, no import but types), `engine/rules/groups.ts`
(`groupsProblems` gains the fit check; `GroupLook`'s comment on `badge` says it must fit), `engine/rules/groups.test.ts`,
`engine/rules/bar-face.test.ts` (new).

`GLYPHS` is `docs/research/2026-12-13-group-bars/bar-face-glyphs.json` copied into the module as a frozen object, with a
header comment saying the face was drawn for the bar in that design and is the engine's own.

Boundary: engine/rules/bar-face.ts, engine/rules/groups.ts, instances/divided-world/groups.ts

Spec:

```ts
// engine/rules/bar-face.ts
/** The bar in art pixels: its size, and the room its lettering has (88, less the edge, the bevel and the outline each side). */
export const BAR: { readonly width: 88; readonly height: 15; readonly room: 82 };
/** Each character the face has, as 7 rows of '#' (ink) and '.' (none), every row of a glyph the same length. */
export const GLYPHS: Readonly<Record<string, readonly string[]>>;
/** The width of the words as the bar letters them, in art pixels, or null when a character has no glyph. */
export function barWidth(words: string): number | null;
/** Problems with a bar's words, each a sentence; none when they fit. */
export function barProblems(words: string): string[];
```

The face has exactly these characters: `A` to `Z`, `0` to `9`, the space, and `'` `.` `-` `!` `?` (the straight
apostrophe; 42 glyphs with the space). Every glyph has 7 rows. Glyph widths: 4, except `I` 1; `T`, `Y`, `1` and `-` 3;
`M`, `V` and `W` 5; the space 2; `'`, `.` and `!` 1. `?` is 4.

`barWidth` measures the words uppercased (`toUpperCase()`), since the bar draws capitals: the sum of the glyphs' widths
plus one pixel between each two neighboring characters (a space is a character). The empty string is 0.

| words | `barWidth` |
| --- | --- |
| `''` | 0 |
| `'I'` | 1 |
| `'A B'` | 12 |
| `'Member'` | 31 |
| `'member'` | 31 |
| `'Regular'` | 34 |
| `'Moderator'` | 44 |
| `'Administrator'` | 57 |
| `"Teacher's Pet"` | 57 |
| `'Personality Core'` | 72 |
| `'WWWWWWWWWWWWW'` (13) | 77 |
| `'WWWWWWWWWWWWWW'` (14) | 83 |
| `'Café'` | null |
| `'Teacher’s Pet'` (curly apostrophe) | null |
| `'A_B'` | null |

`barProblems(words)`: none when `barWidth` is a number no greater than `BAR.room` (82 fits, 83 does not). Words with a
character the face lacks give one problem matching `/lacks/` that quotes each lacking character once, as written.
Words that measure wider than the room give one problem matching `/pixels wide/` that holds the measured width and
`82`. Words that lack a character are not also measured.

`groupsProblems` (engine/rules/groups.ts), beside every problem it reports on main (`[holds]`): for each group of the
ladder and the conferred groups, the bar's words are its `badge` where it has one, else its `name`; each problem
`barProblems` gives for them is reported as a sentence that starts `group "<key>"` and matches the same pattern
(`/lacks/` or `/pixels wide/`). A group whose `badge` fits and whose `name` does not is no problem (the name is not on
the bar). A group whose badge is not a string, or is empty, is reported as on main and not measured.

Divided World's groups as they stand on main have no problems (`instances/divided-world/groups.ts`; `[holds]`).

**Outside the pack** (the test-writer's list of what the spec left open, and the owner's answer of 2026-12-13): how a
lacking character is quoted in the sentence, and in what order several are named, is the builder's to choose; a group with
no badge and an empty or non-string name is not measured, and main's name problem stands alone, as for a bad badge; one
group's several problems are several sentences, as on main. The builder's own tests hold each.

Acceptance: `engine/rules/bar-face.acceptance.test.ts`, `engine/rules/groups.bar.acceptance.test.ts`

## Task 2. The font file, built from the glyphs and held to them

Model: sonnet

**Files:** `tools/make-bar-face.mjs` (new), `tools/check-bar-face.mjs` and `tools/test-bar-face.mjs` (new),
`tools/build.mjs` (one new entry in `STEPS`), `package.json` (the devDependency `opentype.js`, MIT, used by these tools
alone), `engine/ui/postbit/bar-face.otf` (written by the make tool, committed), `engine/licenses.json` (a row for the
font: maker "KayfaBB", terms "layer", the note naming the make tool and this design).

`make-bar-face.mjs` reads `GLYPHS` from `engine/rules/bar-face.ts` and writes the font: family "KayfaBB Bar", 100 font
units to an art pixel and 800 units to the em, so a `font-size` of 16px draws an art pixel as two screen pixels. Each run
of ink in a row is one rectangle. A glyph's advance is its width plus one pixel. Every glyph is mapped at its capital;
each letter is also mapped at its lowercase code point, so the words read the same with or without the stylesheet's
capitals. The baseline is under the seventh row; ascender 700, descender -100, no line gap. The file's dates are fixed
so two runs write the same bytes.

`check-bar-face.mjs` rebuilds the font in memory and fails when the committed file differs, or is missing, naming the
make command. Its self-test drives it red on: a glyph changed in a copy of the table, a glyph removed, and a missing
file (CLAUDE.md, "A guard that has never been red is not known to work"). It reads only repository files, so no database
question arises, and its header says so.

If `opentype.js` cannot write a font that Chromium, Firefox and WebKit all draw on the pixel grid at 16px, the builder
stops and reports; the choice of another writer is the owner's.

Acceptance: by eye: on Storybook's postbit story, each bar's lettering matches `02-face.png` and `03-cores.png` at two
screen pixels to one: every stroke two screen pixels wide, no blur on a 1x and a 2x screen.

## Task 3. The bar and the office bar

Model: sonnet

**Files:** `engine/ui/postbit/GroupBar.tsx` (`GroupBar` gains `art`; `OfficeBar` and `OFFICE_WORDS` new),
`engine/ui/postbit/GroupBar.test.tsx` (rewritten to the new face), `engine/ui/postbit/postbit.css` (the `.kb-group-bar`
rules), `engine/ui/tokens.css` (the six shape tokens removed; `--kb-group-bar-ink` and `--kb-group-bar-halo` stay, their
comment rewritten: the bar is a game piece whole, and these are its ink and outline, not a theme's to set;
`--kb-office-bar-color` new, a neutral gray, the office bar's color where an instance names none),
`engine/ui/postbit/group-bar-face.ts` (deleted, with its tests in `GroupBar.test.tsx`).

Boundary: engine/ui/postbit/GroupBar.tsx

Spec:

```tsx
export type GroupLook = Pick<ScreenSettings['groups'][number], 'key' | 'name' | 'badge' | 'color' | 'stripe'>;
/** A group's bar. `art` is the URL of the group's 88 by 15 picture, where the instance has one. */
export function GroupBar(props: { readonly look: GroupLook; readonly art?: string }): JSX.Element;
export type BarOffice = 'boss' | 'mod';
export const OFFICE_WORDS: { readonly boss: 'Administrator'; readonly mod: 'Moderator' };
/** A staff office's bar. `color` is the instance's #rrggbb for the office, where it names one. */
export function OfficeBar(props: { readonly office: BarOffice; readonly color?: string }): JSX.Element;
```

Each renders exactly one element, a `span` with the class `kb-group-bar`, whose only content is its words as text (no
`img`, no child element that holds other words).

`GroupBar`:

| look, art | words | `data-kb-face` | inline `--kb-group-color` | inline `--kb-bar-art` |
| --- | --- | --- | --- | --- |
| badge "Regular", name "Regulars", color `#2f6fb0`, stripe false | `Regular` (`[holds]`) | `hatch` | `#2f6fb0` (`[holds]`) | not set |
| no badge, name "Regulars" | `Regulars` (`[holds]`) | `hatch` | the color | not set |
| stripe true | the badge | `stripe` | the color | not set |
| stripe false, art `/a/cores.png` | the badge | `art` | the color | `url("/a/cores.png")` |
| stripe true, art `/a/cores.png` | the badge | `art` | the color | `url("/a/cores.png")` |

The words are as the instance wrote them, never uppercased in the text (the stylesheet draws capitals). The element has
no `data-kb-stripe` attribute, which main sets on a striped bar. It has no `data-kb-office` attribute.

`OfficeBar`:

| office, color | words | `data-kb-office` | `data-kb-face` | inline `--kb-group-color` |
| --- | --- | --- | --- | --- |
| `boss`, `#b3261e` | `Administrator` | `boss` | `hatch` | `#b3261e` |
| `mod`, `#2e7d4f` | `Moderator` | `mod` | `hatch` | `#2e7d4f` |
| `boss`, none | `Administrator` | `boss` | `hatch` | not set |

`--kb-bar-art` is never set on an office bar.

The stylesheet, which the builder's tests hold (read as text, as `GroupBar.test.tsx` reads it today):

- `@font-face` for "KayfaBB Bar" from `./bar-face.otf`, `font-display: block`.
- The bar is 176 by 30 with `max-width: 100%`, `box-sizing: border-box`, a 2px edge of the group's color mixed 65% toward
  the halo token, `font: 16px/1 "KayfaBB Bar"` through a new token `--kb-font-bar` in `tokens.css` (the family comes from
  a `var()`, as the token check asks), `text-transform: uppercase`, the words centered on both axes with the capitals'
  top four art pixels under the bar's top, `white-space: nowrap`, `overflow: hidden`, no ellipsis.
- The lettering is `--kb-group-bar-ink` with the outline as eight `text-shadow`s at 2px offsets in
  `--kb-group-bar-halo`, no blur.
- The face `hatch`: the group's color; over it a one-art-pixel diagonal every fourth pixel, the color mixed 28% toward
  the ink token, drawn as a mask tile with `shape-rendering: crispEdges` so no pixel is blended; a one-art-pixel bevel
  inside the edge, the color mixed 40% toward the ink token on the top and left and 25% toward the halo token on the
  bottom and right.
- The face `stripe`: bands four art pixels wide at 45 degrees, the color and the color mixed 45% toward the halo token,
  with the same bevel.
- The face `art`: `var(--kb-bar-art)` at 176 by 30 from the border box, `image-rendering: pixelated`, no hatch and no
  bevel; the edge is drawn over the picture's outer pixel.
- An office bar with no inline color takes `--kb-office-bar-color`.
- `prefers-contrast: more` and forced colors: the bar keeps its lettering and edge; the builder checks the words are
  still readable in forced colors and reports what it finds.

Each mix percentage is written the way `tools/check-ui-tokens.mjs` allows on the board (the builder reads the check; if
it refuses a literal percentage here as it does on the glass, the percentages become tokens beside the two colors).

**Outside the pack** (the owner's answer of 2026-12-13): an `art` that is the empty string is no art, so the face is
the hatch or the stripe; an `art` URL holding a quote, a backslash or a parenthesis is escaped inside the `url("…")`, so
the declaration stays one value. The builder's own tests hold each. The module imports `JSX` from `react` as a type, as
the stub does.

Acceptance: `engine/ui/postbit/GroupBar.acceptance.test.tsx`

## Task 4. The postbit, the profile and the instance's door

Model: sonnet

**Files:** `engine/ui/types.ts` (`InstanceUi.bars`, optional:
`{ readonly offices?: Partial<Record<'boss' | 'mod', string>>; readonly art?: Readonly<Record<string, string>> }`, its
comment saying the office colors are #rrggbb and the art is a URL by group key), `engine/ui/postbit/StaffBadge.tsx`
(`StaffBadge` draws `OfficeBar` with `ui.bars?.offices?.[office]`; `OFFICE_TITLE` goes, `OFFICE_WORDS` is the one list;
`StaffGroup` and `showsStaffBadge` are unchanged), `engine/ui/postbit/Postbit.tsx` (line 134: the group's bar given
`art={ui.bars?.art?.[group.key]}`), `engine/ui/profile/Profile.tsx` and `engine/ui/profile/Staff.tsx` (the Group row's
bar given its art the same way; the Staff row's badge is the office bar), `engine/ui/postbit/postbit.css`
(`.kb-postbit-group` becomes a column with a 2px gap, on the side and the phone postbit alike; the `.kb-staff-badge` and
`.kb-staff-office` rules that drew the chip go, `.kb-staff-group` and `.kb-staff-orb` stay for the presence box),
`engine/ui/profile/profile.css` (`.kb-staff-card .kb-staff-badge` goes), `engine/ui/test-world.tsx` (an option to pass
`bars`), and every test, story and e2e file that names the chip or the old words: `engine/ui/postbit/StaffBadge.test.tsx`,
`Postbit.test.tsx`, `Postbit.stories.tsx`, `engine/ui/profile/Staff.test.tsx`, `Staff.stories.tsx`, `Profile.test.tsx`,
`engine/ui/thread/Staff.test.tsx`, `engine/ui/tips/staff.test.tsx`, `engine/ui/tips/keys.ts`, `e2e/onboarding.spec.ts`,
`e2e/phone-postbit.spec.ts`, `e2e/boards/03-react.ts`, `e2e/boards/2026-11-04-cosmetics/01-postbit.ts`,
`e2e/boards/2026-11-06-board-look/04-thread.ts` and `07-phone.ts`, `instances/divided-world/ui/index.test.tsx`. Each is
read first; one that only mentions the words in a comment is tidied, one that asserts `ADMINISTRATOR` or `MODERATOR` as
text asserts `Administrator` or `Moderator`.

The Strategy Guide (`instances/divided-world/guide/strategy-guide.md`) names the bar and the office title. The builder
reads what it says; where the words stay true of the new bars, they stand. Where they do not, the change is Gabe's words:
the builder reads `.claude/skills/gabes-voice/SKILL.md` first and lists the change in the PR for the owner's review.

The staff tip (`docs/plans/2026-11-29-staff-tip-design.md`) anchors on the staff badge; its anchor becomes the office
bar, and its test holds that.

The phone postbit's measured heights (`e2e/phone-postbit.spec.ts`, the mobile postbit design): the builder re-measures
with the taller bar and a staff character's two bars, and updates the numbers the spec holds, saying each old and new
number in the PR.

The builder's tests, each driven red first:
- a Boss's postbit holds two `.kb-group-bar`s in order, the group's then the office's, and a Mod's the same; a member
  persona, a benched one and the developer persona hold the group's alone; the stand-in holds none;
- with `ui.bars.offices.boss` set, the office bar's inline color is that color; with `ui.bars.art[key]` set, the
  group's bar on the postbit, the profile and the staff profile has `data-kb-face="art"`;
- the profile's Staff row is left out for a persona with no office title, as today;
- axe finds nothing new on the postbit and the two profiles.

Acceptance: by eye: on Storybook's postbit and profile stories and on a phone-width thread, a member's bar, a striped
bar, and a Boss's and a Mod's two stacked bars look as `03-cores.png` shows them; nothing clips at the phone's width; the
presence box's staff chip is unchanged.

## Task 5. Divided World's bars

Model: inline

**Files:** `instances/divided-world/ui/group-bars/personality-cores.png` (copied unchanged from
`docs/research/2026-12-13-group-bars/personality-cores.png`), `instances/divided-world/ui/index.ts`
(`bars: { offices: { boss: '#b3261e', mod: '#2e7d4f' }, art: { personalityCores: <the png's URL> } }`),
`instances/divided-world/licenses.json` (a row: files `ui/group-bars/personality-cores.png`, maker "Divided World",
terms "layer", work "Personality Cores bar", note: "Drawn by a script in a design session with Claude in December 2026
(docs/research/2026-12-13-group-bars/03-cores.html). It refers to Valve's Portal, which is not licensed here. A
machine-made image may hold no copyright for this license to cover."), `instances/divided-world/ui/group-bars.test.tsx`
(rewritten).

`group-bars.test.tsx`, each case driven red first:
- every key in `bars.art` is a group's key in `instances/divided-world/groups.ts`, and each picture is a PNG whose
  header says 88 by 15 (poison: a key no group has; a 90 by 15 file);
- each office color is #rrggbb;
- no Divided World theme, the house theme or a tribute, sets a `--kb-group-bar-*` or `--kb-font-bar` or
  `--kb-office-bar-color` token (poison: a theme sheet that sets `--kb-group-bar-ink`);
- every group's bar words fit (`barProblems` gives none), which `groupsProblems` already holds and this states for the
  bars beside their pictures.

The PR leaves the template's license box ticked: the picture is offered under the instance's regular terms, as its row
says.

Acceptance: by eye: in the running app, a Boss's post shows the test chamber bar reading PERSONALITY CORE over a red
ADMINISTRATOR bar, a Mod Bot's the same over a green MODERATOR bar, and each of the other six groups its hatch or stripe
in its color, in the house theme and one tribute theme, light and dark.

## Review focus

- Every place a group's bar or the office chip is drawn that this plan did not name (a card's effect, an email, the
  front door's sample thread, a share picture): each must draw the new bar or be shown not to draw one.
- The bar's width, 176px, in the narrowest columns it stands in (the side postbit on a narrow desktop, the profile's
  facts table on a phone): `max-width: 100%` with `overflow: hidden` would cut the words, which the fit check does not
  see.
- The font on a screen whose pixel ratio is not a whole number (1.25, 1.5): whether the hatch and the lettering stay
  crisp or blur, and what the bar does under browser zoom.
- The font's load: `font-display: block` hides the words until the file arrives; on a slow connection the bar must not
  flash a fallback face that overflows it.
- A group whose color is very light or very dark: the edge and bevel are mixes of the color, and a near-white or
  near-black group may lose its edge against the postbit.
- Whether `groupsProblems` runs anywhere a deployed function reads an instance's stored groups, so that the new fit
  check could refuse rows an older release wrote.
