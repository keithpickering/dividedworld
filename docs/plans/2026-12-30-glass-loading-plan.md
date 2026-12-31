Record, written 2026-12-30.

# How the glass shows it is loading: plan

Carries out `docs/plans/2026-12-30-glass-loading-design.md`. Twelve PRs from `main`, one task each. The acceptance pack is
`docs/plans/2026-12-30-glass-loading-acceptance/`; each PR lays its own task's tests as its first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-30-glass-loading-acceptance --pr <n>`).

Flags: glass-loading

| PR | What | After |
|---|---|---|
| 1 | The timing, the flag, and a link that marks itself | none |
| 2 | The corner plate | 1 |
| 3 | The light on links, tabs, cards and rows | 1 |
| 4 | The HUD: the orbs, Alerts, Menu, the avatar | 3 |
| 5 | The button's timing, `held` and `usePress` | 1 |
| 6 | Buttons on the admin, account and character screens | 5 |
| 7 | Buttons and tiles on the cards, the market and the rest | 3, 5 |
| 8 | A part that reads by itself | 5 |
| 9 | Overlay reads end, Escape, and the picker's wait | 3 |
| 10 | A failed load is a new screen | 5 |
| 11 | The check | 4, 6, 7, 8, 9, 10 |
| 12 | The lift | 2, 11 |

**When it may start.** Not before the landscape phone's plan (`docs/plans/2026-12-30-landscape-phone-plan.md`) has its
first PR open. Files both touch: `engine/flags.ts`, `engine/ui/glass/shell.css`, `MenuBar.tsx`, `Overlay.tsx`,
`engine/ui/frame/Hud.tsx`, `frame.css`, `AccountMenu.tsx`, `engine/ui/cards/Lens.tsx`, `lens.css`, `Hand.tsx`. PR 4 is
simplest after that plan's PR 2, which lays the orbs in two rows. The alert icons' design shares
`engine/ui/alerts/Toasts.tsx` (Task 1) and `Alerts.tsx` (Task 7), in either order.

**Every task** goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. After it run `npm run typecheck` and `npm run build` once, with the tails in the PR. No task
touches SQL, an edge function, a deployed database or a connector.

**The flag** covers the new look and its timing: Tasks 1 to 5. It is read in one function, `waitsLit()` in
`engine/ui/wait.ts`. While it is dark no element carries `data-kb-waiting` from a link, and today's drawings stand. PRs 1
to 5 are dark PRs. PRs 6 to 11 change what players already reach, and each is complete alone. Before PR 12 merges, every
by-eye check of the plan is answered.

**The layers.** Engine, except the instance files Tasks 7 and 8 name, which use the engine's parts.

**Ways out.** No task adds a state that outlives its request. A wait ends by landing, by failing (20 seconds at most for a
read), or by Escape or another press. A held button is freed by the press that held it.

**Private facts.** No task adds a request, a payload or an event, or changes when one is answered.

**Terms, for every `Spec:` below.**

- *Out* is from the press until its load, read or write lands, fails or is stopped. *Shown* is what is left of that after
  its first 150ms: a wait shorter than that is never shown.
- *The meter* is `.kb-spinner`.
- *A glass screen* is what `Page` (`engine/ui/glass/Page.tsx`) draws, in a `KayfaProvider` and a `RouterProvider`.
- *A move* is a load the router has out (`useNavigation().pending`) whose `silent` is false. A `silent` one is the
  router's `retry`: the shown page read again in place.
- *Motion off* is the root's `data-kb-motion="reduce"`. *The Phone board* and *the Main board* are the root's
  `data-kb-layout`.
- The e2e build takes `?latency=<ms>`, which holds every answer that long.
- Lengths are CSS pixels at 100% text and hold within 1px unless a line says otherwise.

## Task 1. The timing, the flag, and a link that marks itself

Model: sonnet
PR: 1

**Files:** `engine/flags.ts` (the entry `'glass-loading'`, naming this plan), `engine/ui/wait.ts` (new),
`engine/ui/router.tsx` (`Link`), `engine/ui/glass/Page.tsx`, `Overlay.tsx`, `engine/ui/frame/Hud.tsx` and
`engine/ui/alerts/Toasts.tsx` (each provides `GlassWaits`), `engine/ui/glass/Button.tsx` and the
HUD's links that draw their own (`wait="own"`), and `engine/ui/glass/wait.css` (new; `.kb-wait-line` is `display: none`
until Task 3).

```ts
/** engine/ui/wait.ts */
export const WAIT_SHOW_MS = 150;
export const CORNER_KEEP_MS = 400;
/** Whether the plan's flag is lit here. */
export function waitsLit(): boolean;
/** Whether links under it mark their own waits. False on the board. */
export const GlassWaits: Context<boolean>;
/** True once `on` has been true for `after` ms without a break, then until `on` ends and `keep` ms have passed since it became true. */
export function useShown(on: boolean, times?: { readonly after?: number; readonly keep?: number }): boolean;
```

`Link` takes one new prop, `wait?: 'own'`, for a link that draws its wait itself (`GlassButton`, the HUD's Alerts and
avatar). It reads its form from the element once, as the wait shows. The hook lives in a component of its own inside
`Link`, or is written so that a link which did not start the load does no more on a move than it does today.

Boundary: engine/ui/wait.ts, engine/ui/router.tsx, engine/ui/routes.tsx, engine/ui/context.tsx, engine/flags.ts

Spec:

- `WAIT_SHOW_MS` is 150 and `CORNER_KEEP_MS` is 400. `waitsLit()` is true in the tests.
- `useShown(on)`, with `after` 150 and `keep` 0 by default, on a fake clock:
  - `on` for 149ms: never true. At 150ms: true. `on` ends: false in the same render.
  - `on` ends at 100ms and starts again: the 150ms are counted from the new start.
  - with `keep: 400`, shown at 150ms: `on` ends at 200ms: true until 550ms (400 after it became true), then false. `on`
    ends at 700ms: false at once. `on` ends at 200ms and starts again at 300ms: true without a break, and once it ends
    after 550ms, false at once.
  - with `keep: 400`, `on` ends at 100ms: never true.
  - `after: 0`: true in the first render that has `on`.
  - unmounted with a timer out: no error and no warning.
- A `Link` under `<GlassWaits value={true}>`, pressed toward a route whose load is out:
  - has `data-kb-pending=""` at once, and no `data-kb-waiting`.
  - once shown has `data-kb-waiting`: `text` where its computed `display` is `inline`, `box` for any other, `own` where it
    was given `wait="own"`.
  - with `box` its last child is `<span class="kb-wait-line" aria-hidden="true">`. With `text` and `own` its children are
    as they were.
  - has neither attribute, nor the line, once the load lands, fails or is stopped.
  - keeps its accessible name throughout.
  - another link to the same address has neither attribute at any time.
  - pressed while another link's load is out: the mark is on the second alone.
- A link given a `source` marks a load that names that source, whoever started it.
- Outside `GlassWaits`, or with it false, a pressed link never has either attribute or the line `[holds]`.

Acceptance: engine/ui/wait.acceptance.test.tsx, engine/ui/link-wait.acceptance.test.tsx

## Task 2. The corner plate

Model: sonnet
PR: 2, after 1

**Files:** `engine/ui/glass/CornerMeter.tsx` (new), `MenuBar.tsx` (the corner; while the flag is dark, today's),
`Page.tsx` (the plate for a page with no menu bar, the status, `silent`), `shell.css`, and the corner's cases in
`MenuBar.test.tsx` and `Page.test.tsx`, which now say that every move shows it.

`CornerMeter` is `<span class="kb-glass-menu-corner" aria-hidden="true">` holding a plate and the meter. `data-kb-on` is
on it while it is shown (`useShown(moving, { keep: CORNER_KEEP_MS })`), and it leaves the document when its slide out has
ended, or at once with motion off. In the bar it is as tall as the top row on the Main
board's layout and as Back's own row on the Phone board's, where the tabs stand under it. It is clipped there, so nothing
scrolls sideways. On a page with `menu={false}` it is fixed to the window's upper right corner. `pointer-events: none`.

The slide is 220ms in and 180ms out. `silent` is left out of the plate, of `main`'s `aria-busy`, of the page's progress
cursor and of the status, whether or not the flag is lit (#372 F6). `usePendingControl`'s claims are read only while the
flag is dark.

Boundary: engine/ui/glass/Page.tsx, engine/ui/glass/MenuBar.tsx, engine/ui/router.tsx, engine/ui/routes.tsx, engine/ui/context.tsx, engine/ui/wait.ts, engine/ui/glass/Link.tsx, engine/ui/glass/Button.tsx

Spec:

- On a glass screen `.kb-glass-menu-corner[data-kb-on]`, holding one meter, is there once a move is shown, whatever began
  it: a tab, a `GlassLink` in the content, a `GlassButton` with `to`, a `navigate` with no source.
- It is not there in a move's first 150ms, nor at all for a move that lands inside them.
- It has `data-kb-on` for 400ms at least after it gains it. A move that lands 50ms after it showed draws the new screen
  at once: the new screen's words are in the document while the corner still has `data-kb-on`.
- A second press while it is shown leaves it on without a break.
- On a page with `menu={false}` it is there too, for the same moves.
- A `silent` load shows no corner, sets no `aria-busy` on `main`, and leaves the page's status empty throughout, however
  long it takes and however it ends.
- The page's own status (the `role="status"` that is a child of the page beside `main`) says "Loading" once a move is
  shown and "Screen loaded" when it lands. For a move that lands inside 150ms it says only "Screen loaded" `[holds]`. A
  move that is stopped, or fails, empties it.
- In a browser at 1920×1080 on `/log`, pressing Season with an answer held for 3 seconds: the corner's right edge is the
  window's, it is 180 to 200 wide and as tall as `.kb-glass-menu-top`, and its meter is 38 to 42 tall. At 390×844 it is 88
  to 96 wide, starts at the bar's top, ends no lower than the tabs' top, and its meter is 22 to 26 tall. At neither size does the menu bar's height change, and the page never scrolls
  sideways, also at 200% text.
- With it shown, a press at its middle at 390×844 reaches what is under it: `document.elementFromPoint` there is not in
  the corner `[holds]`.
- With motion off its `transition-duration` is `0s`, and the meter's bars have `animation-name: none` `[holds]`.

Acceptance: engine/ui/glass/corner.acceptance.test.tsx, e2e/loading-corner.acceptance.spec.ts

By eye, before the lift: on a wide monitor and on a phone the owner presses through five tabs and says whether the plate is
easy to see and not tiring.

## Task 3. The light on links, tabs, cards and rows

Model: sonnet
PR: 3, after 1

**Files:** `engine/ui/glass/wait.css`, `engine/ui/glass/WaitLine.tsx` (new: the same element for a tab that is a
button), `Link.tsx` and `Link.css` (no spinner while lit), `Tabs.tsx` and `tabs.css` (a waiting tab keeps its label and
draws `WaitLine` itself, its link `wait="own"`), `MenuBar.tsx` and `shell.css` (a tab, a strip link and Back take the line in place of today's pending
tint), `engine/ui/cards/Lens.tsx` and `lens.css` (`PreparedTab`).

The text's light is a background on the inline box, `box-decoration-break: slice`, 3px tall, running once in 0.95s, in the
link's own ink. The box's line is 4px at the foot, inside the box. `:where([data-kb-waiting='box'])` gives a box
`position: relative` at no weight; a class whose links are not positioned at rest is given it at rest, so that nothing a
box holds is placed again mid-wait. Forced colors draw the line in `Highlight`.

```ts
export function WaitLine(p: { readonly on: boolean }): ReactNode; // <span class="kb-wait-line" aria-hidden="true">, or nothing
```

Boundary: engine/ui/glass/Link.tsx, engine/ui/glass/Tabs.tsx, engine/ui/glass/WaitLine.tsx, engine/ui/wait.ts, engine/ui/router.tsx, engine/ui/routes.tsx, engine/ui/context.tsx

Spec:

- A `GlassLink` whose wait is shown holds no meter and its children are as they were at rest.
- A `Tabs` link whose load is out keeps its label's words, is `aria-busy`, and once shown holds `.kb-wait-line`. It holds
  no visible meter (`Tabs` may drop it from the document).
- `<WaitLine on />` is one `span.kb-wait-line` hidden from assistive technology; `<WaitLine on={false} />` is nothing.
- In a browser, with what its screen loads (an answer or a code file) held for 3 seconds, the press of the first
  `a.kb-glass-link` in the Strategy Guide's paragraphs (`/guide`) that leads to another screen, at 1920×1080 and
  390×844, at 100% and 200% text: once shown, no element inside `main` has moved or changed size by more than 0.5px from
  before the press, and the link has a `background-image` other than `none`.
- With motion off the same link has `animation-name: none` and still has its `background-image`.
- The press of a tab in the menu bar: once shown its `.kb-wait-line` lies within the tab's box at its foot, is 3 to 5 tall
  and at least 80% of the tab's width, and the tab's box is as it was.

Acceptance: engine/ui/glass/wait-light.acceptance.test.tsx, e2e/loading-light.acceptance.spec.ts

By eye, before the lift: a link in the Guide, a tab, a card in My log and a row of the account menu, with motion on and off.

## Task 4. The HUD

Model: sonnet
PR: 4, after 3

**Files:** `engine/ui/frame/Hud.tsx`, `frame.css` (`.kb-hud-wait`), `open-menu.ts`, `AccountMenu.tsx`, and the HUD's cases
in `e2e/glass-load.spec.ts`.

The orbs' link is a `box` link: while it is shown its orbs run the wave and its line is not displayed; with motion off the
orbs are still and the line is. Each orb is 90ms after the one before it, in reading order; it rises 12% of its height
and brightens; the wave takes 1.1s. `Orbs.tsx` does not change. Alerts and Menu keep today's swap, on `data-kb-waiting`.
The avatar keeps its scrim and meter.

Menu's second press, and Esc's, while its load is out does nothing.

Boundary: engine/ui/frame/Hud.tsx, engine/ui/frame/open-menu.ts, engine/ui/router.tsx

Spec: in a browser on the board (`/`), signed in, with an answer held for 3 seconds, at 1920×1080 and 390×844, at 100% and
200% text.

- After a press on `.kb-hud-orbs`: within its first 100ms no orb is animated. Once shown, it holds no meter; every
  `.kb-orb` in it has an `animation-name` other than `none`; the orbs' `animation-delay`s are all different; and
  `.kb-wait-line` in it is not displayed.
- Nothing in the HUD but an orb has moved or changed size by more than 0.5px, and the figures' words are as they were.
- With motion off: it holds no meter, no orb is animated, and `.kb-wait-line` in it is displayed at its foot.
- After a press on `.kb-hud-menu` or `.kb-hud-alerts`: once shown its box is as it was, and one visible meter stands in it,
  its center within 2px of the box's across `[holds]`.
- Two presses on Menu 300ms apart: the load's `startedAt` is the first's. (In a browser: with the answer held for 1
  second, the glass is open 1.5 seconds after the first press at the latest, and no second load began.)

Acceptance: e2e/loading-hud.acceptance.spec.ts

By eye, before the lift: the wave, on a phone and wide, with the orbs empty, half full and full.

## Task 5. The button's timing, `held` and `usePress`

Model: sonnet
PR: 5, after 1

**Files:** `engine/ui/glass/Button.tsx`, `parts.css` (the label gives way on `data-kb-waiting`, not on `aria-busy`),
`engine/ui/glass/press.tsx` (new: `WaitSwap`, `usePress`), and the tiles that copy the button's swap (`.kb-kit-tile` in `cards/lens.css`).

```ts
/** GlassButton, without `to` */ readonly held?: boolean; // another press of its group is out
/** press.tsx */
export function WaitSwap(p: { readonly on: boolean; readonly className?: string; readonly children?: ReactNode }): ReactNode;
export interface Press<K extends string> {
  /** The key whose work is out, or null. */
  readonly out: K | null;
  /** Runs `work` for `key` and gives true when it settles, or does nothing and gives false while one is out. A rejection is passed on. */
  readonly run: (key: K, work: () => Promise<unknown>) => Promise<boolean>;
  /** What to spread on the button of that key. */
  readonly of: (key: K) => { readonly busy: boolean; readonly held: boolean };
}
export function usePress<K extends string>(): Press<K>;
/** What a control or a region that is not a GlassButton says of its wait. `busy` wins over `held`. */
export function waitAttrs(busy: boolean, held?: boolean): { readonly 'aria-busy'?: true; readonly 'aria-disabled'?: true; readonly 'data-kb-wait-held'?: '' };
```

`WaitSwap` is the stack a tile or an icon button draws: its children and the meter in one grid cell. The wait and the
label's fade are 180ms, none with motion off.

Boundary: engine/ui/glass/Button.tsx, engine/ui/glass/press.tsx, engine/ui/wait.ts, engine/ui/router.tsx, engine/ui/routes.tsx, engine/ui/context.tsx

Spec:

- A `GlassButton busy`: `aria-busy="true"` at once, no `data-kb-waiting` for 150ms, then `data-kb-waiting=""` until
  `busy` ends, and gone in that render. A press at any time while busy calls no `onClick` `[holds]`. It is never
  `disabled`, and focus on it stays on it, `[holds]`.
- A `GlassButton` with `to`, pressed: `aria-busy="true"` while its load is out and `data-kb-waiting="own"` once shown. It
  has no `.kb-wait-line`.
- A `GlassButton held`: `aria-disabled="true"`, takes focus, calls no `onClick` and submits no form. Once `held` ends it has no
  `aria-disabled`. `data-kb-wait-held=""` tells the styles it is not a dead control. With `busy` too,
  `busy` wins: `aria-busy`, no `aria-disabled`.
- `<WaitSwap on>`: its children stay in the document with one meter beside them, and it has `data-kb-waiting=""` 150ms
  after `on`. With `on` false it has no `data-kb-waiting`.
- `waitAttrs(true)` is `{ 'aria-busy': true }`, with `held` true too; `waitAttrs(false, true)` is
  `{ 'aria-disabled': true, 'data-kb-wait-held': '' }`; `waitAttrs(false)` is `{}`.
- `usePress`: at rest `out` is null and `of(k)` is `{ busy: false, held: false }`. While `run('a', w)` is out `out` is
  `'a'`, `of('a')` is `{ busy: true, held: false }` and `of('b')` is `{ busy: false, held: true }`. `run('b', w2)` then
  gives false and never calls `w2`; so does a second `run('a', …)`, also in the same tick as the first. When `w` resolves,
  `run` gives true and all is at rest. When it rejects, or throws before it gives a promise, all is at rest and `run`
  rejects with the same error. Unmounted while out: no error and no warning.

Acceptance: engine/ui/glass/press.acceptance.test.tsx

## Task 6. Buttons on the admin, account and character screens

Model: sonnet
PR: 6, after 5

**Files,** each press through `busy`, `held` or `usePress`, and none `disabled` by a wait:

- `engine/ui/admin/Trophies.tsx` (Award, Grant, Make it, Reverse, the two that show more, and each character's own),
  `Machine.tsx` (Save changes and Unpin share one
  `usePress`; Move up and Move down, which write nothing, are `disabled` at the ends and `held` while a write is out; its "Saving…" goes and what the save came to stays), `Queue.tsx`,
  `Reports.tsx` (Dismiss and Uphold: the one pressed alone).
- `engine/ui/account/`: `Invites.tsx` (the others `held`; Copy), `SignIn.tsx`, `OpenAccount.tsx` and `engine/ui/conduct/Accept.tsx` (the one
  pressed alone), the sign-out's second button, `preferences.ts` and its rows (the tips' Restore and Replay), and
  `appearanceRows.tsx`'s uploads.
- `engine/ui/characters/CharactersFailed.tsx` where it is drawn on the glass, `GiveUpDialog.tsx`, `TurnDialog.tsx`,
  `RevealOverlay.tsx`.

A `disabled` for a reason other than a wait (nothing chosen, at the cap) stays. Where a button has both, only the wait's
half goes. A sentence that says what is out ("Working…") goes; one that says what came of it stays.

Boundary: engine/ui/admin/Trophies.tsx, engine/ui/admin/Machine.tsx, engine/ui/account/Invites.tsx, engine/ui/data/fake.ts, engine/ui/data/api.ts, engine/ui/context.tsx, engine/ui/router.tsx

Spec: each screen drawn as its own test draws it, with the named call of the api held.

- *Trophies*, Award pressed with a character and a trophy chosen: while the call is out Award is `aria-busy`, is not
  `disabled` and has focus; every other write button on the screen that could be pressed before is `aria-disabled` and not
  `disabled`; a second press calls nothing. When it answers, or is refused, Award has focus and none is `aria-busy` or
  held.
- *Machine*, Save changes: the same. No element says "Saving…".
- *Invites*, Make an invite with two unused ones listed: it is `aria-busy`, each Reissue is `aria-disabled` and not
  `disabled`. After a refusal it has focus; made, the new link's field takes focus as it does now.

Acceptance: engine/ui/admin/writes-wait.acceptance.test.tsx, engine/ui/account/invites-wait.acceptance.test.tsx

## Task 7. Buttons and tiles on the cards, the market and the rest

Model: sonnet
PR: 7, after 3, 5

**Files:** `engine/ui/cards/PlayForm.tsx` (Play and Cancel's neighbors), `PlayActions.tsx` (the two ghost marks:
`WaitSwap` over the mark), `Hand.tsx` (a sealed pack being opened: its button is `aria-busy` with the meter, and a second
press on any pack does nothing), `Visit.tsx` (the tile pressed alone), `Forms.tsx`, `Lens.tsx` (its tiles on `WaitSwap`; a raw button takes
`waitAttrs`);
`engine/ui/admin/Trades.tsx`; `engine/ui/trading/TradingPost.tsx`, `PostOffer.tsx`, `TakeOffer.tsx`; `engine/ui/wardrobe/Wardrobe.tsx`;
`engine/ui/alerts/Alerts.tsx` (Unfollow, Show older); `engine/ui/log/Settlement.tsx` (Back); `engine/ui/account/LinkPanel.tsx`;
the HUD's Try again; `engine/ui/profile-edit/Cropper.tsx` (Choose a file); and Divided World's
`instances/divided-world/ui/present-for-you/ConfigForm.tsx`.

A card's own drawn loader stays (design, section 3). An optimistic press (a reaction, a hold, a setting) shows nothing and
stays so.

Boundary: engine/ui/cards/Hand.tsx, engine/ui/alerts/Alerts.tsx, engine/ui/data/fake.ts, engine/ui/data/api.ts, engine/ui/context.tsx, engine/ui/router.tsx

Spec: each drawn as its own test draws it, with the named call held.

- *The hand* with two sealed packs, the first one pressed: while `openPack` is out that pack's button is `aria-busy` and
  has focus, the meter is in it once shown, and a press on it or on the other calls nothing more. Refused: neither is
  busy, and the refusal is shown.
- *Alerts*, Unfollow on a thread's row: while the call is out the button is `aria-busy` and has focus; a second press
  calls nothing more.

Acceptance: engine/ui/cards/pack-wait.acceptance.test.tsx, engine/ui/alerts/unfollow-wait.acceptance.test.tsx

## Task 8. A part that reads by itself

Model: sonnet
PR: 8, after 5

**Files:** `engine/ui/glass/Reading.tsx` (new) and `wait.css`, and every place in the glass that reads by itself:
in `engine/ui/`, `account/SignIn.tsx`, `account/Settings.tsx`, `pound/Letter.tsx`, `welcome/Welcome.tsx`,
`characters/NewCharacter.tsx`; `admin/Machine.tsx`, `Trophies.tsx`, `Links.tsx`, `Jobs.tsx`, `Trades.tsx`;
`trading/PostOffer.tsx`, `TakeOffer.tsx`, `vending/Vending.tsx`;
`wardrobe/Wardrobe.tsx` (both, and the trophies' failure, which says "No trophies yet." today); `cards/RewindPoints.tsx`,
`cards/Lens.tsx` (a form: the meter is in the body, not the
heading, and the body stays the busy region a laid test holds, by `waitAttrs`); `guide/CardBrowser.tsx`; `web/src/App.tsx`'s two glass blocks; and
Present For You's `ConfigForm.tsx`. The board's own ("Loading the log…" on a profile, the spin form's list) stay.

```ts
export function Reading(p: {
  /** What is read, as it falls in a sentence: "the trophies". */
  readonly what: string;
  readonly busy: boolean;
  /** The screen's own sentence when the read failed, else null. */
  readonly failed: string | null;
  readonly onRetry?: () => void;
  /** About how many lines the words will take, which the space is held at. Default 3. */
  readonly lines?: number;
  readonly children?: ReactNode;
}): ReactNode;
```

It draws `<div class="kb-reading">` round everything, the children included. `busy` means there is nothing yet to show: a
re-read of what is on show is not passed to it.

Boundary: engine/ui/glass/Reading.tsx, engine/ui/wait.ts, engine/ui/context.tsx, engine/ui/wardrobe/Wardrobe.tsx, engine/ui/data/fake.ts, engine/ui/data/api.ts, engine/ui/router.tsx

Spec:

- `busy`, nothing failed: `.kb-reading` is `aria-busy="true"`, the children are not drawn, and a `role="status"` in it is
  empty. After 150ms it says "Loading the trophies." and one meter is in it. The words are for a screen reader only: the
  status has the class `kb-visually-hidden`.
- `lines` is on it as the style `--kb-reading-lines`, and in a browser it is at least that many lines of its own text tall
  while busy (by eye).
- Neither busy nor failed: the children, no `aria-busy`, no meter, an empty status.
- `failed`: the sentence in a `role="alert"`, and with `onRetry` a button "Try again", which calls it. Without `onRetry`,
  no button. The children are not drawn.
- `busy` after `failed` (the caller clears `failed` as it reads again): the sentence goes, "Try again" stays, is
  `aria-busy` and keeps focus. If that read fails too, the sentence is back and the button at rest with focus. If it
  lands, the children are drawn, and if the button had focus `.kb-reading` has it.
- *Wardrobe*, its trophies' read refused: it does not say "No trophies yet.", and offers "Try again". Pressed, with the
  read answered, the trophies are there.

Acceptance: engine/ui/glass/reading.acceptance.test.tsx, engine/ui/wardrobe/trophies-failed.acceptance.test.tsx

By eye: the Wardrobe, Settings, the Vending Machine and a report form on a slow connection. Each part's meter stands in a
space about the size of what lands, and what is under it moves little or not at all.

## Task 9. Overlay reads end, Escape, and the picker's wait

Model: sonnet
PR: 9, after 3

**Files:** `engine/ui/glass/prepared.ts`, `engine/ui/search/useSearchCombobox.ts` (a `reading` in what it gives),
`engine/ui/glass/GlassCombobox.tsx` (`WaitLine` at the field's foot), and the older pages of `engine/ui/season/Season.tsx`
and `engine/ui/updates/Updates.tsx`, whose failure says nothing today.

Boundary: engine/ui/glass/prepared.ts, engine/ui/glass/GlassCombobox.tsx, engine/ui/wait.ts, engine/ui/router.tsx

Spec:

- `usePrepared`, `open()` on a read that never settles: `busy` until 20 seconds (`LOAD_LIMIT_MS`, which `router.tsx`
  exports) from the `open`, then not `busy`, `failed`, its signal aborted, and `open`'s promise gives null. An answer that
  comes later changes nothing. The next `open()` clears `failed` and reads afresh.
- An `open()` that joins a read `early()` began has its own 20 seconds.
- An `open()` that lands at 19 seconds is as before `[holds]`, and nothing changes at 20.
- Escape while `busy`, with focus on the page or on the trigger, cancels, and the key goes no further `[holds]`.
- Escape while `busy` typed in a text field, repeated by a held key, or ending an IME composition is left alone: the read
  goes on, the key is not `defaultPrevented`, and listeners on the document hear it.
- Escape while `busy` pressed inside a modal dialog (`aria-modal="true"`) that does not hold the element which had focus
  as the read began is left alone the same way.
- `GlassCombobox`: while its source is out for 150ms or more the field holds `.kb-wait-line` and the input is
  `aria-busy="true"`; the input keeps focus and what was typed. Neither is there once the source answers or rejects, or
  the text is cleared. An older query's answer does not end a newer one's wait, and
  the line stays up from one to the next.
- Season's "Show earlier news" and Updates' "Show earlier updates", refused: `PREPARED_FAILED` in a `role="alert"` beside
  the button, which is at rest with focus; the next press clears it. (The builder's own tests.)

Acceptance: engine/ui/glass/prepared-ends.acceptance.test.tsx, engine/ui/glass/combobox-wait.acceptance.test.tsx

## Task 10. A failed load is a new screen

Model: sonnet
PR: 10, after 5

**Files:** `engine/ui/glass/Page.tsx` (the screen count, focus and scroll follow a change into or out of
`shown.failure`), `engine/ui/glass/Unavailable.tsx`, and their tests. Closes #438.

`Page` already counts screens in the render that changes the path. It counts one more where `shown.failure` turns from
null to a failure or back, on one path or not, and never two for one move. `GlassCannotDisplay` reads the router: its Try
again is `busy` while a `silent` load is out, and says so when that load fails too.

Boundary: engine/ui/glass/Page.tsx, engine/ui/glass/Unavailable.tsx, engine/ui/routes.tsx, engine/ui/router.tsx, engine/ui/context.tsx, engine/ui/glass/prepared.ts

Spec: a glass screen whose routes have one path `/settings` keyed by the query's `section`, `failures.display` drawing
`GlassCannotDisplay`, and a link to `/settings?section=board` on it whose load rejects.

- The link pressed and the load failed: focus is on `main`, and the window was scrolled to its top.
- Try again pressed and its load out: the button is `aria-busy` and has focus. It lands: the screen is drawn, focus is on
  `main` and the window is scrolled to its top.
- Try again's load fails too: the button is at rest with focus, `main` does not take it, nothing scrolls, and the panel
  has a `role="alert"` that says `PREPARED_FAILED`. It is not there after the first failure. The next press clears it.
- A change of `section` that lands moves neither focus nor scroll `[holds]`.
- A move to another path that fails moves focus to `main` and scrolls once `[holds]`.

Acceptance: engine/ui/glass/failed-screen.acceptance.test.tsx

## Task 11. The check

Model: sonnet
PR: 11, after 4, 6, 7, 8, 9, 10

**Files:** `tools/check-waits.mjs`, `tools/test-waits.mjs` (new), `tools/build.mjs` (the pair, beside `overlay-parts`), and
whatever the check finds left.

It reads the tree's `.tsx` and `.ts` files under `engine/ui`, `instances` and `web/src` with TypeScript's parser, as
`tools/check-overlay-parts.mjs` does, leaving out tests and stories. It reads no text of a comment. `EXEMPT` is one list
of a path, a rule and a reason: the shared parts, the board's own screens, a card's drawn loader, and the moment plate. An
entry that matches nothing fails, so the list cannot go stale. A tree in which it does not find
`engine/ui/glass/Spinner.tsx` fails, so it never passes on nothing.

```ts
export type WaitRule = 'meter' | 'disabled' | 'aria-busy' | 'words';
export function waitFaults(files: Record<string, string>, exempt: readonly { readonly file: string; readonly rule: WaitRule; readonly why: string }[]):
  { readonly faults: { readonly file: string; readonly line: number; readonly rule: WaitRule }[]; readonly unused: { readonly file: string; readonly rule: WaitRule }[] };
```

`npm run build` gains the two steps; the self-test's poisons are the red rows below, and one that runs the check on a tree
without `Spinner.tsx`.

Boundary: tools/check-waits.mjs

Spec: `waitFaults` on a file `engine/ui/x/X.tsx` that holds the line, `exempt` empty:

| In the file | Fault |
|---|---|
| `import { Spinner } from '../glass/Spinner.tsx'` | `meter` |
| `<span className="kb-spinner" />`, also among other classes or in a template | `meter` |
| `<GlassButton disabled={busy}>`, `disabled={write.busy \|\| !chosen}`, `disabled={i === 0 \|\| sending}`, `disabled={pending !== null}`, `disabled={!saving && x}` | `disabled` |
| `<button disabled={loading}>` | `disabled` |
| `disabled={!chosen}`, `disabled={atCap}`, `disabled` | none |
| `aria-disabled={busy}` | `disabled` |
| `<div aria-busy="true">`, `aria-busy={busy}` | `aria-busy` |
| `<GlassButton busy={sending}>`, `<WaitSwap on={busy}>`, `<button {...waitAttrs(busy)}>` | none |
| `<p>Loading the trophies.</p>`, `'Saving…'`, `'Working…'`, `"Loading…"` | `words` |
| `<p>Loading a screen changes nothing.</p>`, `aria-label="Upload"` | none |
| any of these in a comment | none |

A name counts as a wait's where the expression reads an identifier or a property called `busy`, `pending`, `loading`,
`sending`, `saving`, `working`, `reading`, `submitting` or `opening`. `words` is a text or a string that starts with
"Loading", "Saving", "Working" or "Sending" and either ends in "…" or starts "Loading the " or "Loading your ". Each fault
has its line, counted from 1. An `exempt` entry for the file and the rule takes that rule's faults there away and no
other's; one that took nothing away is in `unused`. A `.css` file, and one whose name ends `.test.tsx` or `.stories.tsx`,
has no faults.

Acceptance: tools/check-waits.acceptance.test.ts

## Task 12. The lift

Model: sonnet
PR: 12, after 2, 11
Lifts: glass-loading

**Files:** `engine/flags.ts` (the entry goes), `engine/ui/wait.ts` (`waitsLit` goes with it), and each old drawing the
flag kept: `engine/ui/glass/claims.tsx` and its test (deleted), `Link.tsx`, `MenuBar.tsx` (the old corner, `onWait`),
`Tabs.tsx`, `Button.tsx`, `Hud.tsx`, their styles, and their entries in `tools/check-waits.mjs`. The story shots of a
loading screen are taken again. The Strategy Guide, the tips and the welcome page say nothing about a loader (read for
this on 2026-12-30), so no copy changes.

Before it merges, every by-eye check of this plan is answered.

Boundary: engine/ui/wait.ts, engine/ui/router.tsx, engine/ui/routes.tsx, engine/ui/context.tsx, engine/ui/glass/Page.tsx, engine/ui/glass/Link.tsx

Spec: read as a deployed build reads it (the test sets the build's mode to `production` before it imports anything of the
engine), a glass screen with a `GlassLink` pressed toward a load that is out:

- After 150ms the link has `data-kb-waiting` and no meter in it, and the corner is there with `data-kb-on`.

Acceptance: engine/ui/glass/waits-lift.acceptance.test.tsx

## Review focus

- A link whose `display` the stylesheet changes with the layout: its form is read as the wait shows, and a turn of the
  phone mid-wait may leave the wrong one until it lands.
- A box link that holds something placed against an ancestor: `position: relative` arriving mid-wait would move it. Every
  class of box link on the glass is looked at in PR 3, not a sample.
- The plate over the tabs: a keyboard's focus on the last tab is under it for the length of the move. The tab is still
  focused and still works; a reader must find it again when the plate goes.
- A chain of quick moves (arrow keys along a tab row): the plate stays up and each tab's mark goes with its load, with no
  timer of an older press left to fire.
- A group's `held` buttons when the pressed one unmounts mid-write (a row that goes as it is reversed): the hook is the
  group's, not the row's, or the rest stay held for good.
- `useShown` in a page with a thousand links: at rest it sets no timer and no state.
- `usePrepared`'s 20 seconds: a write that goes through it (none does today) would be told it failed while it landed.
- PR 6 and 7's `usePress` guards a press by a ref, not by state, so two presses in one tick send one Act.
- A failed load on the first address: `Page` must not count the failure and the settling of the key as two screens.
- The check's word list: a wait named by a word it does not know passes. The reviewers of a new screen still look.
- The landscape phone's rail and its one-row bar: the wave, the plate and the foot's lights there, by eye, at 100% and 200%.
