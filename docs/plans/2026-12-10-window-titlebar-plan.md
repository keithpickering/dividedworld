Record, written 2026-12-10.

# The board's window: plan

Carries out `docs/plans/2026-12-10-window-titlebar-design.md`. One PR from `main`.

Every task goes test first: write the failing test, record its red run, then the code. During a task run only the
tests for the changed code (`npx vitest run <file>`, `npx playwright test <spec> --trace off`, or the one SQL test
file). Run `npm run typecheck` and `npm run build` once after the last task, with the tail in the PR. No deployed
database, bucket or connector is touched: the migration is tested against Postgres on localhost, and applying it to an
instance is the owner's go-ahead. The Content-Security-Policy in `web/headers.ts` is not changed; a task that finds it
must change stops and asks.

**Release order.** The migration (Task 5) adds nullable columns and new parameters with defaults, so the client of the
release before it keeps working against it. The client sends the new parameters only once it is deployed, and a
release applies migrations before it deploys (`docs/plans/2026-11-27-release-order-design.md`). It is one release.

**The layers.** Every task is engine code under `engine/ui/`, the composition root's `web/src/`, a migration, or a
test, and names no instance. Tests use a made-up site name.

## Task 1. The page's title

Model: sonnet

**Files:** `engine/ui/title.ts` (new), `engine/ui/title.test.tsx` (new); each screen that renders a page's main
heading. Find the board screens from the routes in `web/src/App.tsx` (`routesFor`): Index, board, thread, character,
record, search, not-found and `engine/ui/frame/Unavailable.tsx`'s cannot-display. Find the glass screens from
`engine/ui/glass/nav.ts` and the screens that render `engine/ui/glass/Page.tsx`. Include the front door
(`engine/ui/front-door/FrontDoor.tsx`).

- `title.ts` holds one small store (`useSyncExternalStore`): `useTitle(page: string | null)`, which a screen calls with
  its heading's words as shown, and `useShownTitle(): string`, which the title bar reads. The shown title is
  `${page} - ${siteName}`, or `siteName` alone for null (the Index). The store writes `document.title` whenever it
  changes. The site name is `useKayfa().ui.copy.siteName`.
- A screen whose page is loading keeps the last title until it renders with its own (the router holds the old page,
  so this falls out of calling `useTitle` in the screen).
- Each screen calls `useTitle` with the words of its own main heading as a reader sees them (design, section 5). For a
  thread, the title as the heading shows it, never an original under a layer.
- **Test first:** `useTitle('General')` sets `document.title` to `General - Test Site` and `useShownTitle()` returns
  it; `useTitle(null)` gives `Test Site`. A screen test per kind (a board, a thread, a glass screen, not-found) asserts
  `document.title` after it renders. One screen test is written red first.

## Task 2. The title bar

Model: sonnet

**Files:** `engine/ui/frame/TitleBar.tsx` (new), `engine/ui/frame/titlebar.css` (new),
`engine/ui/frame/TitleBar.test.tsx` (new), `engine/ui/frame/TitleBar.stories.tsx` (new).

`TitleBar({ title, active, onMaximize, maximized, canMaximize, onClose, onMinimize })`: every input is a prop
(design, section 12), so plan 2's window can draw it.
- The look is the design's section 2: the icon from the document's `link[rel~="icon"]` `href`, read once on mount, as
  an `<img alt="">` at 16 by 16 with `image-rendering: pixelated`; the title in an `aria-hidden` span cut with an
  ellipsis; the gradient from `--kb-titlebar-from` and `--kb-titlebar-to`, defaulting to `#000080` and `#1084d0`; the
  inactive colors (`#808080`, `#c0c0c0`, words `#c0c0c0`) under `data-kb-active="false"`.
- The caption buttons are one `role="group"` labelled `Window`, with roving focus as `Toolbar.tsx`'s group has it
  (Left, Right, Home and End, skipping a disabled button). Minimize is `aria-disabled="true"` and does nothing while
  `onMinimize` is undefined. Maximize is labelled `Maximize`, or `Restore` while `maximized`, with the matching glyph,
  and is not drawn while `canMaximize` is false. Close is not drawn while `onClose` is undefined.
- A double click on the bar outside the buttons calls `onMaximize` when it is drawn.
- Every color in `titlebar.css` is a custom property or a Windows color named in the design, with a header comment
  saying the words are decorative text under CLAUDE.md's accessibility rule (Task 7).
- **Test first:** the group's names and roving keys; Minimize disabled and skipped; Maximize/Restore by `maximized`;
  no Maximize without `canMaximize`; no Close without `onClose`; double click calls `onMaximize`; the title span is
  `aria-hidden`; `active={false}` sets the attribute.

## Task 3. The frame wears it

Model: sonnet

**Files:** `engine/ui/frame/Frame.tsx`, `engine/ui/frame/frame.css`, `engine/ui/frame/Toolbar.tsx`,
`engine/ui/frame/toolbar.css`, `engine/ui/frame/Hud.tsx`, `engine/ui/frame/Frame.test.tsx`,
`engine/ui/frame/Toolbar.test.tsx`, `engine/ui/frame/fullscreen.test.tsx`.

- **The Menu's move as a hook.** Lift the Menu's navigation out of `Hud.tsx` (around its Esc handler and the Menu
  button: `navigate(GLASS_NAV.characters, { source, ...toCharacters })`) into a hook `useOpenMenu()` in the same folder,
  used by the HUD's button, its Esc, and the title bar's Close. Its tests are the HUD's existing Menu tests, unchanged
  and green.
- **Active.** A hook `useWindowActive()`: false while `document.hasFocus()` is false (from `focus` and `blur` on
  `window`) or while a modal is open. `engine/ui/modal.tsx` keeps a module-level stack; give it a subscribe and a
  count to read (`useModalOpen()`), without changing its behavior.
- **Drawn.** `Frame` draws `<TitleBar>` first, before `<Toolbar />`: its title from `useShownTitle()`, `active` from
  `useWindowActive()`, Maximize from `useFullScreen()`, Close from `useOpenMenu()` while signed in, and no
  `onMinimize`.
- **Full Screen leaves the toolbar.** Remove its button from `Toolbar.tsx`. The toolbar design's section 6 now lives on
  Maximize; move `fullscreen.test.tsx`'s button assertions to the title bar.
- **Layout** (design, sections 1 and 9). Above 560px the bar is fixed at the top (`z-index` 25), the toolbar fixed at
  `top: var(--kb-titlebar-height)`, and `--kb-toolbar-height` on the root is the sum of the two
  (`--kb-titlebar-height: 1.125rem` and the toolbar's 1.875rem). At 560px and below the bar is static, the toolbar is
  `position: sticky; top: 0`, the frame's `padding-top` is 0, and `--kb-toolbar-height` is the toolbar's alone. Check
  that `.kb-frame`'s `overflow-x: clip` leaves the sticky toolbar working in Chromium, Firefox and WebKit (it should:
  `clip` makes no scroll container). The toolbar's own `height` reads its own 1.875rem, no longer
  `--kb-toolbar-height`. The slide-away in `Toolbar.tsx` measures the bar itself and is checked on a phone at the top
  of the page and below it.
- **Test first:** in `Frame.test.tsx`, a signed-in frame has the `Window` group with Close, and pressing Close
  navigates to My characters; signed out there is no Close; the toolbar has no Full Screen button; the document's title
  shows in the bar.

## Task 4. The scrollbar

Model: sonnet

**Files:** `engine/ui/frame/scrollbar.css` (new, imported by `Frame.tsx`), `e2e/` a spec of its own
(`e2e/scrollbar.spec.ts`, new).

The design's section 7. Scope every rule to board pages: `:root:has(.kb-frame)` for the document's bar and
`.kb-frame` for scrolling boxes inside it. Use `::-webkit-scrollbar`, `-thumb`, `-track`, `-button` (single-button
start and end, vertical and horizontal) and `-corner`. Draw the dithered track as a 2px checker background and the
arrows as SVG `data:` images. Put the Firefox branch under `@supports not selector(::-webkit-scrollbar)` with
`scrollbar-color: #c0c0c0 #dfdfdf`, and set no `scrollbar-color` or `scrollbar-width` outside it. Use the fixed Windows
colors in every theme. The glass's pages get none of it.

**Test first (e2e, Chromium):** on a board page the document's scrollbar is 16px wide (`window.innerWidth -
document.documentElement.clientWidth`); on a glass page it is not styled (its width is the browser default for that
run, read on the glass page and compared to a page with the stylesheet off). Plus a screenshot at deviceScaleFactor 1
for the PR.

## Task 5. The colors, saved

Model: sonnet

**Files:** `supabase/migrations/0482_titlebar_colors.sql` (new; the next free number when the task runs),
`supabase/tests/0482-titlebar-colors.sql` (new), `engine/ui/data/api.ts`, `engine/ui/data/fake.ts`,
`web/src/data/supabase.ts`, `engine/ui/account/preferences.ts`.

- **The migration.** `alter table account_preferences add column titlebar_from text, add column titlebar_to text`,
  each `check (... is null or ... ~ '^#[0-9a-f]{6}$')`. Make `set_preferences` again from its newest definition
  (`supabase/migrations/0480_mentions.sql`) with `titlebar_from text default null, titlebar_to text default null,
  titlebar_default boolean default false` at its end. Drop the old signature first, as 0098 did, and restate the
  grants. The new body:
  - lowercases the colors;
  - refuses a color that is not `#rrggbb` with a `kayfabb.refusal` hint (`a title bar color is #rrggbb`);
  - refuses a color given together with `titlebar_default` (as `toasts` refuses `toasts_default`);
  - otherwise keeps a column the call leaves null, and `titlebar_default` sets both to null.

  `preferences_answer` gains `titlebar_from` and `titlebar_to`. Remake `boot()` from its newest definition (find it
  with `grep -l "function boot" supabase/migrations/*.sql`, the highest number) with the two columns.
- **The client.** `Preferences` gains `titlebarFrom: string | null` and `titlebarTo: string | null`. `PreferencesPatch`
  carries them and a `titlebarDefault?: true`. `toPreferences` reads them, `setPreferences` sends them, and the fake
  keeps them the same way.
- **Test first (SQL, localhost):** a set color comes back lowercased; a bad color is refused with the hint; a call that
  names neither keeps them; `titlebar_default` clears both; a color with `titlebar_default` is refused; another
  account cannot read them; `boot()` returns them. Then a fake test that mirrors the same cases.

## Task 6. The colors in Settings, on the page and in the splash

Model: sonnet

**Files:** `engine/ui/account/Settings.tsx`, `engine/ui/account/appearanceRows.tsx`, `engine/ui/account/account.css`,
`engine/ui/account/Settings.test.tsx`, `engine/ui/appearance.ts`, `engine/ui/frame/splash/stored.ts`,
`engine/ui/frame/splash/remember.ts`, `engine/ui/frame/splash/markup.ts`, `engine/ui/frame/splash/splash.css`, and
their tests.

- **The row.** `TitleBarRow` in `appearanceRows.tsx`, in The board's section after the mode, as a `fieldset` with the
  legend `Title bar`. It holds two labelled `<input type="color">` fields (`Left`, `Right`), a preview (a `TitleBar`
  with the page's title, `aria-hidden`, no actions), and a button `Use the default colors`, disabled while both are
  null. Its sentence: `The colors of the bar across the top of the board.` A change saves with the row's neighbors'
  `change(...)`.
- **On the page.** `applyAppearance` sets `--kb-titlebar-from` and `--kb-titlebar-to` on the root from the preferences
  when they are set, and removes them when null, so the CSS defaults hold.
- **In the splash.** `Stored` gains the two colors (the defaults when null), `remember.ts` saves them, and the splash's
  board layout draws the title bar from `markup.ts` above its toolbar, at the same place and size as Task 3's.
  `parseStored` refuses a record without them, which is the one-time fallback the design names. Its spans are
  `aria-hidden`, as the splash toolbar's are. Its title is `document.title` at the time it is drawn, set by the
  splash script in the same way it sets the toolbar's address.
- **Test first:** picking a color calls `change` with it; the default button sends `titlebarDefault`; `applyAppearance`
  sets and removes the properties; `parseStored` refuses the old shape and accepts the new; the splash markup holds the
  bar's layout.

## Task 7. The rule's exemption

Model: inline

**Files:** `CLAUDE.md`, `docs/working-rules/an-accessible-path-costs-what-the-obstacle-costs.md`.

In "An accessible path costs what the obstacle costs", after the sentence on the masthead's name and tagline, add:
"The board's title bar's words are decorative text too: they repeat the page's title, which the browser's tab and a
screen reader already give, so a player's two colors are held to no ratio. Its buttons hold as the rest of the forum
does." Add the incident and the owner's choice (2026-12-10, in this design session: Win98's own default gradient puts
white words at about 4.0:1 on its light end, and the owner chose to exempt the words as decoration) to the record.
Run `node tools/check-working-rules.mjs`.

This task lands in the design's own PR, not the build's, so the build starts with the rule already in place.

## Task 8. End to end

Model: sonnet

**Files:** `e2e/titlebar.spec.ts` (new).

On a signed-in board page in Chromium at 1280 by 800:
- the bar is drawn and `document.title` is the thread's `<title> - <site>`;
- moving to a board changes both;
- Close opens My characters;
- Maximize enters full screen where the run allows it (skip with a reason where the headless browser refuses);
- on a 390-wide phone viewport the bar scrolls away and the toolbar holds at the top;
- the bar goes gray while a modal is open.

Screenshots at deviceScaleFactor 2 of the wide bar, the phone's top, the inactive bar and Settings' row for the PR.

## Review focus

- The sticky toolbar on a phone: `overflow-x: clip` on `.kb-frame`, the slide-away's transform and `scroll-padding-top`
  together, in each engine, at the page's top and below it.
- `--kb-toolbar-height` now meaning all of the fixed chrome: every place that reads it or `toolbarHeight()` (the lens
  bar's sticky top, `Float.tsx`, `place.ts`'s floor) lands under the title bar, not behind it.
- A thread's title in `document.title`: it is the title as shown, never the words under a layer a card put over them,
  and a title The System renamed shows the name in force.
- `set_preferences` remade from 0480: no parameter of the old signature is lost or reordered, and the client of the
  release before this one still saves.
- Chromium ignoring `::-webkit-scrollbar` wherever `scrollbar-color` is set: no rule in the engine or a theme sets it
  on an element inside the frame.
- The splash's saved record changing shape: exactly one fallback load, and no flash of the wrong colors after it.
