Record, written 2026-12-30.

# A phone held sideways: plan

Carries out `docs/plans/2026-12-30-landscape-phone-design.md` (issue #2952). Ten PRs from `main`, one task each. The
acceptance pack is `docs/plans/2026-12-30-landscape-phone-acceptance/`; each PR lays its own task's tests as its first
commit (`node tools/acceptance.mjs lay docs/plans/2026-12-30-landscape-phone-acceptance --pr <n>`).

Flags: landscape-phone

| PR | What | After |
|---|---|---|
| 1 | The rule, the flag and the root's marks | none |
| 2 | The HUD as a rail, and what clears it | 1 |
| 3 | The page's narrow layout follows its room | 2 |
| 4 | The Lens beside the page | 3 |
| 5 | The React picker and other anchored surfaces | 2 |
| 6 | The hand | 2 |
| 7 | Toasts, captions, tips and the glass menu bar | 4 |
| 8 | Notches and rounded corners | 4 |
| 9 | Turning the phone keeps the reader's place | 4 |
| 10 | The lift | 4, 5, 6, 7, 8, 9 |

**Every task** goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. After it run `npm run typecheck` and `npm run build` once, with the tails in the PR. No task
touches SQL, an edge function, a deployed database or a connector.

**The flag.** It is read in one place, `sideHudHere` in `engine/ui/glass/side.ts`. Every style and every branch of this
plan hangs on the root's mark `data-kb-hud="side"`, which nothing sets while the flag is dark. PRs 3 and 8 also change
what players already reach, and each is complete alone: PR 3 swaps a media query for a mark that equals it wherever the
side HUD is not on, and PR 8 is right for every layout. PR 8 therefore waits on its by-eye check; the other dark PRs do
not.

**The layers.** Engine, except Tag Up's dock (`instances/divided-world/cards/graffiti/`, Task 7) and the Strategy Guide
(Task 10). An instance's fixed pieces read the root's variables; the engine learns no instance's name.

**Private facts.** None is read. No request, payload, event or timing changes.

**PR #2951.** If it has merged, its short-popover rule stays for every other layout and Task 5's rule comes before it.
If it has not, Task 5 is written against main as it stands and #2951 merges into it later. Neither replaces the other.

**Terms, for every `Spec:` below.**

- *A* is a window of 844×390 and *B* one of 667×375. *Upright* is 390×844. Text size is set by the root's attribute
  `data-kb-text-size` (`125`, `150`, `200`; absent is 100).
- *The rail* is `.kb-hud` while the root has `data-kb-hud="side"`. *The room* is the window right of the rail.
- *Whole in the window* means its box lies inside the window, within 1px.
- *The thread* is `/?fixture=boards&moment=03-react`, signed in, whose post 42 has React and Report buttons. *The board*
  is `/b/general`, signed in. *The Lens story* is `/?fixture=boards&story=boards-01-lens--lens-whoops-who`, which opens
  with the Lens (`.kb-float`) on post 41.
- Lengths are CSS pixels and hold within 1px unless a line says otherwise.

## Task 1. The rule, the flag and the root's marks

Model: sonnet
PR: 1

**Files:** `engine/flags.ts` (the entry `'landscape-phone'`, naming this plan), `engine/ui/glass/side.ts` (new),
`engine/ui/glass/useBoard.ts` (`read` gives the Phone board where the side HUD is on; the effect that marks
`data-kb-layout` also sets and removes `data-kb-hud`; the last caller to unmount removes it), and the short windows in
`e2e/reactions.spec.ts` (844×390) and `e2e/scrollbar.spec.ts` (1100×360), whose expectations are read again at PRs 2, 5
and 7 as those pieces move.

The pack's stub of `side.ts` also carries `sideLens` for Task 4's test, since a pack may hold one stub for a file. This PR
leaves it out, and PR 4 adds it.

`useBoard`'s returned value keeps its shape, since laid tests compare it. A component that needs to know uses
`useSideHud()`, one subscription shared by every caller, as `media.ts` shares its queries.

`sideHudHere` reads the window's own width and height (`innerWidth`, `innerHeight`), so a browser that shortens the
window for a keyboard is judged by the floor in the rule.

Boundary: engine/ui/glass/side.ts, engine/ui/glass/useBoard.ts, engine/flags.ts

Spec:

```ts
// engine/ui/glass/side.ts
export interface SideWindow { readonly width: number; readonly height: number; readonly textSize: number }
/** The rule alone. */
export function sideHud(w: SideWindow): boolean;
/** The rule for this window, while the feature is lit in this build. */
export function sideHudHere(textSize: number): boolean;
/** Kept current as the window or the text size changes. */
export function useSideHud(): boolean;
```

`sideHud` is true exactly when all three hold: width is greater than height; width is 560 or more; height is under 480
where `textSize` is under 150, and under 600 where it is 150 or more.

| width × height, text | |
|---|---|
| 844×390, 100 | true |
| 667×375, 200 | true |
| 568×320, 100 | true |
| 560×479, 100 | true |
| 559×300, 100 | false |
| 844×480, 100 | false |
| 844×480, 125 | false |
| 844×480, 150 | true |
| 1000×599, 200 | true |
| 1000×600, 200 | false |
| 1280×450, 100 | true |
| 390×844, 100 | false |
| 600×600, 200 | false |

- In the running app at A the root has `data-kb-hud="side"` and `data-kb-layout="phone"`; at 1280×450 the same; upright
  the root has no `data-kb-hud` attribute at all, and it goes and comes back as the window is resized between A and
  upright without a reload.
- Setting the text size to 200 at 844×560 adds the mark, and taking it off removes it.
- At 1280×800 and at 1024×768 there is no mark `[holds]`.

Acceptance: engine/ui/glass/side.acceptance.test.ts, e2e/landscape-mark.acceptance.spec.ts

## Task 2. The HUD as a rail, and what clears it

Model: sonnet
PR: 2

**Files:** `engine/ui/frame/Hud.tsx` (what it publishes; the seam's points down the right edge, from the aura's top and
bottom), `engine/ui/frame/frame.css` (one new section, "the side HUD", after the Phone board's),
`engine/ui/frame/hud-inset.ts` (`hudSide()` beside `hudInset()`, and `onHudInset` wakes for either),
`engine/ui/glass/place.ts` (`hudTopOf` is the window's foot in the side layout, or the late note's top; `placePopover`
takes a left limit), `engine/ui/frame/AccountMenu.tsx` (`place`), `engine/ui/glass/side.ts` (the room's foot, below),
and the left edges of `engine/ui/base.css` (`.kb-sheet`, `.kb-overlay`), `engine/ui/thread/thread.css` (`.kb-new-bar`),
`engine/ui/frame/frame.css` (the frame's padding, the title bar, the vignette, the taskbar item, the footer),
`engine/ui/frame/toolbar.css`, `engine/ui/frame/scrollbar.css`, `engine/ui/glass/shell.css` (a float's sheet), and
`engine/ui/audio/captions.css`.

Left to the PRs that shape them, whose tests are red until then: anchored overlays (5), the hand's drawer (6), and the
toasts, tips and Tag Up's dock (7). Between PRs they may stand over the rail in the dev server. Each keeps its own Close,
so nobody is stuck, and no player sees it. Captions have no acceptance case; the builder's own test holds that they center
on the room.

The new styles hang on `:where(:root[data-kb-hud='side'])` and come after the Phone board's, so they win by order and no
Phone rule is edited. The elements are never moved in the DOM. The rail's bar is a column that scrolls; Alerts, Menu and
Hand (`.kb-hud-side`), or the door's two buttons, are pinned to its foot on their own solid ground with a line over it,
and the column's `scroll-padding-bottom` is the pinned part's height. The seam's tab is a 12px bulge from 14px above the
orbs to 14px below, and the ground is cut to it.

In the side layout: `--kb-hud-measured`, `--kb-hud-bar-measured` and `--kb-hud-band` are the late note's height or
`0px`. The vignette's foot is not drawn. The orbs are 26px in two rows of three; from 150% text up, one row of six at
20px; where the past-cap note shows, one row at 14px at any text size. The name's fit (`--kb-hud-pick-fit`) judges by
width here, and the picker is as tall as the lines it takes at the floor size. The Aura figure steps down in the same
way.

**The keyboard.** `side.ts` also publishes `--kb-room-top` and `--kb-room-foot` on the root while the side layout is on:
how far the visual viewport's top and foot stand inside the window (0 with no keyboard, and 0 while the reader has
pinched to zoom, when `visualViewport.scale` is not 1). A sheet's foot, a Lens and the hand add them.

Boundary: engine/ui/frame/Hud.tsx, engine/ui/frame/hud-inset.ts, engine/ui/glass/place.ts, engine/ui/frame/AccountMenu.tsx, engine/ui/glass/side.ts

Spec:

- On the board, the rail's box: left 0, top 0, as tall as the window; 120 wide at A and B at 100% text, 168 at 200%.
- The root's `--kb-hud-side` is the rail's width in px (`120px` at A) and `--kb-hud-measured` is `0px`. Upright
  `--kb-hud-side` is absent or `0px`, and the HUD spans the window's width with its foot at the window's foot `[holds]`.
- At A and B, at 100%, 150% and 200% text, `.kb-hud-alerts`, `.kb-hud-menu` and `.kb-hud-hand` are whole in the window
  and inside the rail, each at least 48 by 48, and stay so when the rail is scrolled to its end. Alerts and Menu share a
  row; Hand is under them.
- The note past the cap (`/?fixture=boards&story=boards-00-hud-past-the-cap--past-the-cap-phone`) and every control
  above the pinned part can each be scrolled whole into the part of the rail above it, at A and B at 100% and 200% text;
  and wherever the rail is scrolled, the element at the middle of Alerts, of Menu and of Hand is that button or
  something in it.
- A 40-letter name shows whole. With `The Extraordinarily Long Name of Gloomba` put in as the text of `.kb-hud-picked` and
  a `resize` fired, at A and B at 100% and 200% text: every line of that text (a range's rects) lies inside the picker's box
  (`.kb-hud-pick`), that box lies inside the rail from side to side, and its first line and its last can each be scrolled
  whole into the part of the rail above the pinned part.
- "Posting as" (`.kb-hud-swap-label`) lies wholly inside the rail at A and B at 100% text, its `scrollWidth` no more
  than its `clientWidth`. At 200% the picker's accessible name is still "Posting as".
- At A at 100% text the picker (`.kb-hud-select`) and the orbs (`.kb-hud-orbs`) are whole in the window and inside the
  rail, top to bottom: avatar, picker, orbs, Alerts.
- No visible control of the rail reaches more than 12px past its right edge at any of those sizes.
- On the board nothing scrolls sideways at any of those sizes, and `.kb-page`, `.kb-titlebar` and `.kb-tb` each start at
  or right of the rail's right edge.
- The same HUD: a property set on the `.kb-hud` element at A is still there after resizing to upright and back to A, and
  a mask picked at A is still picked.
- Tab moves through the rail's controls in the order it moves through them upright.
- Pressing the avatar at A opens the account menu (`#kb-hud-account`, or the element the avatar's `aria-controls` names)
  whole in the window, starting right of the avatar.
- Signed out, on `/?fixture=boards&story=boards-00-front-door--front-door-phone`, the rail is 176 wide at 100% text and
  248 at 200%, and Register and Sign in (both inside `.kb-hud-door-actions`) are whole in the window and inside the rail
  at A and B at both sizes.
- With a late settlement (seed it as `e2e/hud-late-note.spec.ts` does), `.kb-hud-late` stands with its foot at the
  window's foot and its left edge at or right of the rail's right edge, and `--kb-hud-measured` is its height.
- With `window.visualViewport` reporting a height of 200 and an `offsetTop` of 0 at A (stubbed before the page loads,
  its `resize` event fired after), the root's `--kb-room-foot` is `190px`; with a `scale` of 2 it is `0px`.

Acceptance: e2e/landscape-rail.acceptance.spec.ts

## Task 3. The page's narrow layout follows its room

Model: sonnet
PR: 3

**Files:** `engine/ui/room.ts` (new), `web/src/main.tsx` and `.storybook/preview.tsx` (start it before the first
render), `engine/ui/media.ts` (`useNarrow` follows it), every stylesheet with a 40em or 40.0625em width query
(`engine/ui/base.css`, `board/move.css`, `frame/frame.css`, `composer/composer.css`, `profile/profile.css`,
`thread/thread.css`, `thread/fold.css`, `presence/presence.css`, `search/search.css`, `cards/lens.css`,
`index/index.css`, `polls/poll.css`, `postbit/postbit.css`, `front-door/front-door.css`), the comments that name the
width, the unit tests that read those queries, and `tools/check-room-queries.mjs` with `tools/test-room-queries.mjs`,
both in `STEPS` (`tools/build.mjs`).

Each `@media (max-width: 40em)` block becomes rules under `:where(:root[data-kb-room='narrow'])`, and each inverse under
`:where(:root[data-kb-room='wide'])`. `:where` adds no specificity, and each block stays where it is in its file, so the
cascade is unchanged. The base test stays the media query itself, so a browser's own font size counts as it does today.

`useNarrow` answers from the same module, not from the attribute, and a test's document with no watcher falls back to
the query, so the unit tests that stub `matchMedia` keep working.

The check fails on a width media query of 40em or 40.0625em in any stylesheet under `engine/ui/` or `instances/`. Its
self-test is red on a planted one and quiet on a comment that names the width.

Boundary: engine/ui/room.ts, engine/ui/media.ts

Spec:

```ts
// engine/ui/room.ts
/** `window`: whether the window itself is at most 40em wide, as the media query answers it. */
export function roomNarrow(r: { readonly side: boolean; readonly window: boolean; readonly room: number; readonly textSize: number }): boolean;
/** Marks the root `data-kb-room` 'narrow' or 'wide' and keeps it current; the returned function stops and unmarks. */
export function watchRoom(doc?: Document): () => void;
```

- `roomNarrow`: where `side` is false, exactly `window`, whatever the rest. Where it is true, whether `room` is at most
  `640 * textSize / 100`: at 100, 640 is narrow and 641 wide; at 200, 1280 is narrow and 1281 wide.
- In the side layout the room is the window less the rail, less what a Lens beside the page takes.
- In the running app the root always has the mark: `wide` at 1280×800 and 641×900, `narrow` at 640×900 and upright.
- On the thread, post 42 (`#post-42`): its postbit (`.kb-postbit`) stands beside its words at A at 100% text, and above
  them at B at 100% and at A at 200%. "Above" is that the postbit's box ends at or before the top of the post's words;
  "beside" is that the words start before the postbit's box ends.
- At 1280×800 it stands beside and upright above `[holds]`.

Acceptance: engine/ui/room.acceptance.test.ts, e2e/landscape-room.acceptance.spec.ts

## Task 4. The Lens beside the page

Model: sonnet
PR: 4

**Files:** `engine/ui/glass/side.ts` (`sideLens`), `engine/ui/glass/Float.tsx` (a third branch of `placeFloat`, before
the sheet's; `FloatPlace` gains `'beside'` and `'over'`; `publishRoom`; the placement's key takes the rail's width and
the room's top and foot), `engine/ui/cards/Lens.tsx` (`placed`), `engine/ui/cards/lens.css` and
`engine/ui/frame/frame.css` (the frame's right padding beside, none over), `engine/ui/frame/toolbar.css` and the title
bar's rule (their right edge), `engine/ui/room.ts` (reads what the Lens takes).

- *Beside* publishes `--kb-float-right` as a dock does (the Lens's width and its 8px), and brings the post back into the
  window after the column narrows, as a dock does.
- *Over* publishes no room and makes the page's parts of the frame inert until the float leaves, turns or drops low: the
  title bar, the toolbar, the drawn scrollbar, the banner, the nav, `.kb-page` and the footer. Never `.kb-frame` itself,
  which holds the HUD, the hand and the toasts. The inert marks go before focus is given back.
- *Low* (`FloatProps.low`) matters only over the room: beside, the page is in view and the Lens stays.
- Styles that ask for `data-kb-lens='dock'` or `data-kb-float='dock'` or `'sheet'` are read once each for whether the
  new two belong with them.

Boundary: engine/ui/glass/side.ts, engine/ui/glass/Float.tsx, engine/ui/cards/Lens.tsx

Spec:

```ts
// engine/ui/glass/side.ts
export interface SideRoom { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }
export interface SideLens { readonly at: 'beside' | 'over' | 'low'; readonly left: number; readonly top: number; readonly width: number; readonly height: number }
export function sideLens(room: SideRoom, textSize: number, low: boolean): SideLens;
```

With `w` the room's width and `h` its height:

- It is beside where `w >= 520 * textSize / 100`, whatever `low` says. Its width is 47% of `w`, rounded, held between
  280 and 360. It ends 8 from the room's right, and stands 8 inside the room's top and foot.
- Otherwise, with `low` false, it is over: from 16 inside the room's left to 8 inside its right, and 8 inside its top
  and foot.
- Otherwise it is low: across as over is, its foot 8 inside the room's foot, its height 28% of `h`, rounded, and never
  under 88.
- No height is ever negative.

| room (left, top, right, bottom), text, low | |
|---|---|
| 120, 0, 844, 390, 100, false | beside, left 496, top 8, 340 × 374 |
| 120, 0, 667, 375, 100, false | beside, left 379, top 8, 280 × 359 |
| 120, 0, 1280, 450, 100, true | beside, left 912, top 8, 360 × 434 |
| 168, 0, 844, 390, 200, false | over, left 184, top 8, 652 × 374 |
| 168, 0, 844, 390, 200, true | low, left 184, top 273, 652 × 109 |
| 120, 0, 844, 190, 100, false | beside, left 496, top 8, 340 × 174 |

- The Lens story at A: `.kb-float`'s box is the table's first row, and at B its second. At A at 200% text it is the
  fourth.
- At A the page (`.kb-page`), `.kb-titlebar` and `.kb-tb` end at or left of the Lens's left edge, nothing scrolls
  sideways, and post 41's mark that opened it is whole in the window.
- At A at 200%, while it is open Tab never moves focus into the page's parts of the frame (all of `.kb-frame` but the HUD,
  the hand and the toasts), and it can reach the HUD. After it closes `.kb-page` takes focus again.
- Esc closes it and so does its Close button, and focus returns to the mark that opened it when it was opened by a
  press.
- Report on post 42 of the thread opens in the Lens at A with the same box. Words typed in its text box are still there
  after resizing to upright and back, and the box at the end is the box at the start.
- With the visual viewport stubbed to a height of 200 at A, the Lens's foot is at 192.
- Upright and at 1280×800 the Lens stands where it does now: a sheet on the HUD, and a dock at the right `[holds]`.

Acceptance: engine/ui/glass/side-lens.acceptance.test.ts, e2e/landscape-lens.acceptance.spec.ts

## Task 5. The React picker and other anchored surfaces

Model: sonnet
PR: 5, after 2

**Files:** `engine/ui/glass/Overlay.tsx` (`place`: in the side layout, a sheet, before any other rule),
`engine/ui/glass/shell.css`, `engine/ui/reactions/layout.ts` (`layQuadrant`'s new argument; `quadrantBoxes` takes the
house block's columns from its widest row), `engine/ui/reactions/Picker.tsx` (its first guess at the width is the
room's), `engine/ui/reactions/reactions.css`, `e2e/reactions.spec.ts` (its 844×390 case).

The sheet runs from the rail to the window's right edge, stands on the room's foot, and is as tall as what it holds up
to the room less 4px. The dim covers the HUD, which stays legible under it, and a press on it closes the picker as a
press on the dim does now. The picker passes `across` in the side layout alone: 44, and 60 from 150% text up. The
quadrants' padding, the axis words' room and the frame's foot are drawn closer there, so that all sixteen kinds stand
clear of the fade.

Boundary: engine/ui/glass/Overlay.tsx, engine/ui/reactions/Picker.tsx, engine/ui/reactions/layout.ts

Spec:

```ts
// engine/ui/reactions/layout.ts: a fourth argument
export function layQuadrant(houseKinds: number, cardKinds: number, width: number, across?: number): QuadrantLayout;
```

- Without `across` the answer is what it is today `[holds]`.
- With `n` all the kinds together, where `n` is 1 or more and `(width - 4 * (n - 1)) / n >= across`, every kind is in
  one row: mode `columns`, `house` one run of all the house kinds, `cards` a run of 1 for each card kind (with no house
  kinds, the card kinds are the house and `cards` is empty). Otherwise the answer is the one without `across`.
- `layQuadrant(4, 0, 318, 44)` is `{ mode: 'columns', house: [4], cards: [] }`; `layQuadrant(4, 1, 318, 44)` has `cards:
  [1]`; `layQuadrant(4, 0, 200, 60)` is `layQuadrant(4, 0, 200)`.
- `boxes` of four `{ mode: 'columns', house: [4], cards: [] }` gives sixteen boxes each 1/4 wide and 1 tall, none
  overlapping, and `step` right from the first is the second.
- On the thread at A and at B at 100% text, all sixteen reaction buttons are whole inside the picker's scrolling part
  and the window with nothing scrolled, on two rows, each at least 44 by 44.

- At A and at B, at 100% and 200% text, no reaction's emoji (the button's own `span`) is wider than its button. At B at
  200% text each group stands on two rows.
- At A and at B at 100% text both axis words, "Excited" and "Low-key" (`.kb-picker-axis`), are whole inside the scrolling part
  and the window with nothing scrolled, along with all sixteen.
- On the thread, pressing React on post 42 at A and at B, at 100% and 200% text, opens the picker (a dialog named `React
  to …`) with `data-kb-place="sheet"`: its left edge is the rail's right edge, its right edge the window's, its foot the
  window's foot, and its top 4 or more from the window's top.
- Every reaction button in it can be scrolled whole into view inside the window, at every one of those sizes.
- Esc closes it, and focus returns to post 42's React button.
- At 1280×800 it is a popover, `below` or `above` `[holds]`.

Acceptance: engine/ui/reactions/layout-across.acceptance.test.ts, e2e/landscape-react.acceptance.spec.ts

## Task 6. The hand

Model: sonnet
PR: 6, after 2

**Files:** `engine/ui/frame/frame.css` (the side HUD's section; the `(orientation: landscape)` rule for the finder's
status is read again), `engine/ui/cards/Hand.tsx` only where a style cannot do it, `engine/ui/frame/Hud.tsx` (the
drawer's cut takes no tab points here).

The drawer fills the room: from the rail to the right edge, from the room's top to its foot, with no cut and no top edge
of its own, a line down its left. The finder shares the heading's row under 150% text and takes its own from there up.
The card's line and the Vending Machine share the last row under 150% text. The row of cards keeps its height, so the
swipe and the arc are untouched. Motion: it opens and closes with the drawer's own feel, from the rail's side.

Boundary: engine/ui/cards/Hand.tsx, engine/ui/frame/Hud.tsx

Spec:

- On `/?fixture=boards&story=boards-14-tips--tour-hand-phone` or the board with a hand that is not empty, pressing the
  Hand button at A and B opens `.kb-hand-drawer`: left edge at the rail's right edge, right edge at the window's, top 0,
  foot at the window's foot.
- At A and B at 100% text, without scrolling: the drawer's Close button, and one card at the row's middle, are whole in
  the window; at A the Vending Machine button (`.kb-hand-vending`) is too.
- At 200% text each of those three can be scrolled whole into view in the drawer.
- `.kb-hud-hand` stays whole in the window and is not covered while the drawer is open.
- Pressing a card arms it: the drawer goes, and the Hand button shows the card's name whole inside the rail. Pressing it
  again puts the card back.
- Esc closes the drawer, and focus returns to the Hand button.

Acceptance: e2e/landscape-hand.acceptance.spec.ts

## Task 7. Toasts, captions, tips and the glass menu bar

Model: sonnet
PR: 7, after 4

**Files:** `engine/ui/alerts/toasts.css`, `engine/ui/audio/captions.css`, `engine/ui/tips/Spotlight.tsx` and `tips.css`,
`engine/ui/glass/shell.css` (the menu bar's row), `instances/divided-world/cards/graffiti/graffiti.css` and
`Toolbar.tsx` (the dock's sides).

- *Toasts:* `min(360px, the room less 16px)` wide, 8px inside the room's right and foot, less what a Lens beside the
  page takes. Over a Lens that covers the room they stand on it, as they stand on a sheet now.
- *Tips:* where the target is inside the HUD the panel stands right of the rail, its left edge 16px past it, its middle
  at the target's as near as the window allows, with its arrow at its left edge pointing at the target. Otherwise it is
  placed as now, kept inside the room. Its height is the room's less 16px at most, and what gives is its words' part
  (`.kb-tips-words`), as PR #2954 built it. #2955 and #2985 are left as they are: their windows never get this layout.
- *The glass menu bar:* `.kb-glass-menu-top` is one row, Back to the board then the tabs, which take what is left and
  scroll. A group's strip stays under it.

Boundary: engine/ui/tips/Spotlight.tsx, engine/ui/glass/MenuBar.tsx, instances/divided-world/cards/graffiti/Toolbar.tsx

Spec:

- On `/?fixture=boards&story=boards-14-tips--tour-hand-phone` at A and B, at 100% and 200% text, `.kb-tips-panel` is
  whole in the window with its left edge right of the rail; "Got it" and "Skip all tips" are whole in the window without
  scrolling, and the part that holds its words (`.kb-tips-words`) is at least 48 tall.
- On the board, `.kb-toasts` at A lies inside the room, is at most 360 wide and ends 8 from the window's right edge;
  upright it runs from 16 to 16 across the window `[holds]`.
- On the Lens story at A, `.kb-toasts` ends left of the Lens's left edge.
- On `/alerts` at A at 100% text, `.kb-glass-menu` is at most 84 tall; at A and B at both sizes Back to the board and
  the current tab stand on one row and are whole in the window, and nothing scrolls sideways. Upright, Back and the tabs
  are on two rows `[holds]`.
- With Tag Up's tools open (the story `Drawing` of `instances/divided-world/ui/graffiti/Wall.board.stories.tsx`) at A,
  the dock (`.kb-graffiti-dock`) starts at or right of the rail and is whole in the window.

Acceptance: e2e/landscape-over.acceptance.spec.ts

## Task 8. Notches and rounded corners

Model: sonnet
PR: 8, after 4

**Files:** `web/index.html` (`viewport-fit=cover`), `engine/ui/base.css` (`--kb-safe-top`, `-right`, `-bottom`, `-left`
on the root, from `env()` with 0), and every edge that holds words or controls: `engine/ui/frame/frame.css` (the frame,
the HUD's bar and the rail, the title bar, the hand), `toolbar.css`, `scrollbar.css`, `engine/ui/glass/shell.css` (a
glass page's column, its menu bar, overlays, sheets), `engine/ui/glass/Float.tsx` and `side.ts` (the room's right),
`engine/ui/alerts/toasts.css`, `engine/ui/audio/captions.css`, `engine/ui/tips/Spotlight.tsx`, and
`instances/divided-world/cards/graffiti/graffiti.css`, whose own `env()` becomes the variable.

A ground runs to the glass's edge; what it holds stands inside the inset. The rail is wider by the left inset, and
`--kb-hud-side` with it. The HUD's published height includes the bottom inset, since that is what covers the page.

In a deployed build this reaches players at once, in every layout, so nothing here hangs on the side HUD's mark except
the rail's own rule.

Boundary: engine/ui/base.css, web/index.html, engine/ui/frame/Hud.tsx

Spec: the insets are the root's `--kb-safe-top`, `--kb-safe-right`, `--kb-safe-bottom` and `--kb-safe-left`, lengths that are
`0px` where the device has none. A test sets them on the root's own style (`47px`), as a phone's `env()` would give them.

- The page's viewport meta tag has `viewport-fit=cover`.
- At A with left 47 and right 47: the rail is 167 wide, its controls start at 47 or more, `--kb-hud-side` is `167px`,
  and `.kb-page` ends at 797 or less. With the Lens story, the Lens ends 8 left of 797.
- Upright with bottom 34: the HUD's foot is the window's foot, and `.kb-hud-hand`'s foot is at 810 or above.
- At 1024×768 with left 47 and right 47: every visible control of the HUD and `.kb-page` lie between 47 and 977.
- On `/alerts` at A with left 47 and right 47: Back to the board and the page's `h1` start at 47 or more, and
  `.kb-glass-menu` runs from 0 to 844.
- With no inset set, the HUD's box upright and at 1280×800 is as it is now `[holds]` (upright: full width, foot at the
  window's foot).

Acceptance: e2e/landscape-safe.acceptance.spec.ts

By eye, before it merges: the owner opens a deploy preview on a phone with a notch, upright and on its side, and sees no
control under the notch, the corners or the home bar.

## Task 9. Turning the phone keeps the reader's place

Model: sonnet
PR: 9, after 4

**Files:** `engine/ui/glass/turn.ts` (new), `engine/ui/glass/useBoard.ts` (calls it round the change of mark),
`engine/ui/thread/Thread.tsx` only if the thread's own holding of a place fights it.

Before the mark changes, the first post with more than a sliver in view is found (`postInView`'s rule in
`engine/ui/glass/back.ts`, shared and not copied) with how far its top stands from the foot of the bars. After the new
layout is drawn the page is scrolled so that it stands there again. A post whose top is above the bars keeps the same
share of itself above them. Where a text field has focus, the field is brought into view instead and the post is left. A
page with no post keeps its scroll as a share of its height. The scroll is a jump, never smooth.

The side layout's change of width alone (a Lens opening) is the Lens's own business and not this.

Boundary: engine/ui/glass/turn.ts, engine/ui/glass/useBoard.ts

Spec:

- On the thread at A, scrolled so that post 42's top is 60 below the window's top: after resizing to upright its top is
  between 36 and 84, and after resizing back to A it is again.
- The same starting upright and turning to A.
- With focus in a text box of the page (the composer's, or a reply's) at A, after turning upright that box is still
  focused, still holds what was typed, and is in view above the HUD.
- With the hand open at A, turning upright and back leaves it open.
- With reduced motion and without it the page is at its place in the first frame it stays still: 200ms after the turn
  its top does not move again.

Acceptance: e2e/landscape-turn.acceptance.spec.ts

## Task 10. The lift

Model: sonnet
PR: 10, after 4, 5, 6, 7, 8, 9
Lifts: landscape-phone

**Files:** `engine/flags.ts` (the entry goes), `engine/ui/glass/side.ts` (its read goes with it),
`instances/divided-world/guide/strategy-guide.md`, and the story shots and board manifests that gain a landscape
size: a thread with the Lens open, and the hand, at A.

The Guide says twice that the HUD is at the bottom of the screen: "your **HUD** will always be visible on the bottom of
the screen", and "accessible from the HUD at the bottom of any board screen". On a phone's side it is at the left, and
what the persona says about how the game works is always true. Both are rewritten with the `gabes-voice` skill to be
true in either place, changing no more than that, and the PR shows them to the owner. The onboarding tips and the
welcome page name no edge and stay.

Before it merges, every by-eye check of this plan is answered.

Boundary: engine/ui/glass/side.ts, engine/flags.ts

Spec: read as a deployed build reads it (the test sets the build's mode to `production` before it imports anything of
the engine).

- In a window of 844×390, `sideHudHere(100)` is true. In one of 390×844 it is false.
- In a window of 844×560, `sideHudHere(200)` is true and `sideHudHere(100)` is false.

Acceptance: engine/ui/glass/side-lift.acceptance.test.tsx

By eye, before it merges: on a real iPhone with a notch and a real Android phone, on their sides, the owner opens a
thread, a Lens, Report with the keyboard up, the hand and React, turns the phone with each open, and does the first two
again at 200% text.

## Review focus

- A page the mark never reaches: Storybook, the splash, an error page or a page with neither HUD nor glass must still
  get `data-kb-room`, or every narrow rule is lost on it (Task 3).
- The cascade after Task 3: a rule that won by standing in a later media block still wins, and one inside a nested query
  (`prefers-reduced-motion` within 40em) keeps both conditions.
- A loop: the Lens takes room, the room turns narrow, the post grows, the Lens is placed again. The placement's key must
  settle, and at a busy thread each round is a reflow of every post on the page.
- A window dragged slowly across 480px tall: the layout changes once each way, and neither the page nor focus jumps.
- iOS moves the visual viewport as a field takes focus. The Lens and the hand must follow it without shaking, and a
  pinch zoom must not move them.
- A takeover's view (Stick Around) hosts the Lens. Its view covers the HUD, so the Lens there must not leave a gap where
  the rail would be, or cover the view's own way out.
- What is inert while the Lens covers the room: a float that leaves by an error must take the inert mark with it, or the
  page is a trap.
- The Phone board forced at 1280×450: pages that read `useBoard` for more than looks (the Trading Post, the card
  browser) still work there.
- An instance piece fixed to the window that this plan did not find.