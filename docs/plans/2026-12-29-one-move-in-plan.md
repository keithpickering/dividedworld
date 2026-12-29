Record, written 2026-12-29.

# Signing in lands on the finished board: plan

Carries out `docs/plans/2026-12-29-one-move-in-design.md` (§N below). Three tasks, three PRs. The acceptance pack is
`docs/plans/2026-12-29-one-move-in-acceptance/`; each build lays its own task's tests as its first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-29-one-move-in-acceptance --pr <n>`).

Each task goes test first: the builder's own failing test, its red run, then the code. No database, bucket or
connector is touched. No migration, and no setting changes shape. No flag (§7). **The layers:** §7. **The masks and
the ways out:** §5, §6. **The world:** the glass for the sign-in page, whose look does not change.

**Beside it:** #2818 (the avatar's account menu) is open and changes `signOut`, `engine/ui/account/OpenAccount.tsx`,
`engine/ui/account/Barred.tsx` and `engine/ui/conduct/Accept.tsx`. A build that finds it merged keeps both.

## Task 1. The theme is in before the page draws

Model: sonnet
PR: 1

**Files:**

- `engine/ui/appearance.ts`:
  - `applyAppearance` keeps its signature and its answer. Where the theme's address changes and the theme on show has
    its sheet (`link.sheet`), a new link is put right after the old one, so the sheets' order against every other
    stylesheet does not change, with `media="not all"`, and it takes the id `kb-theme`. On its `load`, in one step:
    its `media` goes, the old link is removed, and the marks that belong to the look (`data-kb-theme`, `data-kb-mode`,
    `data-kb-bars`, the banner's properties) are written. On `error` the new link is removed, the old one takes the id
    back and its look stands. The marks that are not the theme's (motion, contrast, text size, effects, the title bar)
    are written at once.
  - Where the theme on show has no sheet (the first theme of a page, and every jsdom test), everything is written at
    once, as today: the laid `engine/ui/appearance.acceptance.test.tsx`,
    `web/src/App.address-theme.acceptance.test.tsx` read it so.
  - An apply while another is pending drops the pending link. An apply of the theme on show drops it too and writes
    the marks at once.
  - `stageTheme(doc, pref, themes): Promise<void>`: puts the theme's sheet in the page without showing it (`media` is
    `not all`) and settles when it is in or has failed; at once where that theme is on show. `applyAppearance` for a
    staged theme whose sheet is in swaps in the same call.
  - `themeLanded(doc): Promise<void>`: settles when the latest apply's sheet is in or has failed.
  - `rememberOnceLoaded` runs after the swap, on the look now on show.
- `engine/ui/frame/splash/stored.ts`, `engine/ui/frame/splash/remember.ts`: `Stored` gains `theme?: string`,
  `Appearance.key`, kept only where it matches `^[a-z0-9-]{1,40}$`. A record without one, or with a bad one, is still
  good for its colors. The version stays 2.
- `web/src/main.tsx`: outside the story route, the first `applyAppearance` names the remembered theme, and its mode
  where the record says it was fixed. A key the instance no longer has is the house theme, as `resolveAppearance`
  already answers. The story route applies the device's look, as today.
- `web/src/App.tsx`:
  - `App` takes `themeIn?: () => Promise<void>`, settled at once where it is not given (the unit tests, where no sheet
    ever loads). `main.tsx` gives `() => themeLanded(document)`.
  - `lookFor(session, boot, path, query)`: the one place that says which look a page wears (the account's by boot;
    signed out, the address's or the board Back returns to; else the device's), read by the first load and by
    `Appearance`. The first load applies it when its data is in, before `Gate` opens.
  - `Gate` also waits for `themeIn`, for at most `THEME_WAIT_MS` (3,000) from the moment the data and the route are
    both in.
  - `Appearance` applies one look for each change, in a layout effect: where boot is in hand it never applies the
    device's look first.

The builder's own tests cover, with `sheet` set by hand and `load` and `error` dispatched: the order of links; a
second apply while one is pending; an apply back to the theme on show; a failed sheet asked for again; two applies
with one listener left; the stored key's shape; the Gate's cap by fake timers.

Boundary: web/src/main.tsx

Spec: read in the end-to-end build, in Chromium. A theme's file is `/assets/<name>-<hash>.css` (`theme` for House,
`midnight` for Midnight), held or refused with `page.route`. "The page's color" is `--kb-page-bg` on the root as
computed. The demo player is signed in at load, and keeps a chosen theme for the tab.

1. **The board waits for its theme.** The player's theme is Midnight and the file is 1,500 ms late: in every frame in
   which the board's "Index" heading is in the document, the page's color is the one Midnight ends with. Red on main.
2. **The remembered theme is asked for early.** On a second load, with `?latency=2000`, Midnight's file is asked for
   before any backend answer can have come (within 2,000 ms of the app's first script), and House's file is not asked
   for at all. Red on main.
3. **A theme that never comes does not hold the board.** With Midnight's file never answered, the Index heading comes,
   and comes at least 2,500 ms after the splash first shows and at most 7,000 ms after. Red on main (it does not
   wait).
4. **A theme that fails does not hold the board.** With Midnight's file refused, the Index heading is there within
   2,500 ms. `[holds]`
5. **A change of theme keeps the old look.** On `/settings?section=board`, House on show, Midnight chosen with its
   file 1,000 ms late: every frame's page color is House's or Midnight's and nothing else, and `data-kb-theme` is
   `midnight` only in frames whose color is Midnight's. Red on main.
6. **A change that fails keeps the old look.** The same with the file refused: 500 ms after the refusal the page's
   color is House's and `data-kb-theme` is `house`. Red on main.
7. **A browser new to the theme waits too.** As 1, with `localStorage` cleared before the load, so the account alone
   names Midnight. Red on main.

Acceptance: `e2e/theme-first.acceptance.spec.ts`

## Task 2. A sign-in lands in one move

Model: sonnet
PR: 2

**Files:**

- `engine/ui/player.tsx`: `PlayerProvider` takes an `arrive` prop, `(session: Session, signal: AbortSignal) =>
  Promise<Arrival>`, where `Arrival` holds `boot: Boot | null`, `estimate: Estimate | null`, `estimateLater?` and
  `commit: () => void`.
  - A session **plays** when it has an account, has agreed to the current code, and no bar holds it (`barHolds`). When
    one that plays is heard and the one held does not, the provider keeps the held one, calls `arrive`, and when it
    settles calls `commit()` and takes the session, boot's rows and the estimate in the same synchronous block, so
    they are one commit. `arrive` never rejects.
  - Any session heard meanwhile aborts the arrival. One that does not play is taken at once; one that plays starts
    another.
  - The mount's own `api.session()` read goes the same way. With no `arrive` everything is as today (the screens'
    tests and the stories).
  - The context gains `arriving: boolean`, and `holdArrival(): () => void`, which keeps an arrival's reads going but
    its commit waiting until released (Task 3; the link's notice in this task).
- `engine/ui/router.tsx`: `prepare(to, signal)` runs the loader of `to`'s route with no pending mark and answers what
  it landed as (a document or a `Failure`); `landAs(account, prepared)` sets the router's account, empties the caches
  and prefetches as `setAccount` does, and shows the prepared page by replacing the entry, telling `onMove`, in one
  commit. The `useRouterAccount` that follows with the same account does nothing. A move made while an arrival is out
  is left to run.
- `engine/ui/data/arrive.ts` (new): the pure part: `playsNow(session, now)`, and `destination(shown, boot)`: on
  `/sign-in` and `/register` the safe `next` (`safeNext`), else the address shown; `/welcome` where that is a board
  page, boot has no character and `welcomedAt` is null.
- `web/src/App.tsx`:
  - `firstLoad`'s reads for a session move into one function that `arrive` uses too. `Known` gains the arriving
    session, which the loaders' `signedIn` reads first.
  - `arrive`: boot and the estimate, and beside them the destination's document, read again where boot sends the
    player to the welcome; then `stageTheme` for boot's preferences, waited for at most `THEME_WAIT_MS`. All of it
    within `LOAD_LIMIT_MS`. A read of boot or of the page that fails, or the limit, lands the destination with that
    failure and no boot. If the address shown has changed when it would commit, the destination is worked out again.
  - `commit` hands boot to `Booted` in the same block as `landAs`, so the frame, the HUD and the page are drawn from
    it once.
- `engine/ui/glass/Held.tsx`: a leaving tree that was signed out when it began to leave keeps the player it was drawn
  with, as `RouterHold` keeps its router (`PlayerHold`, in `player.tsx`). A tree that was signed in reads the live
  player, as today, so no account's rows are kept past its session.
- `engine/ui/account/SignIn.tsx`, `engine/ui/account/OpenAccount.tsx`, `engine/ui/conduct/Accept.tsx`: from an answer
  that signs in, opens the account or records the agreement until the screen goes, the button stays busy; an arrival
  that is dropped frees it.
- `engine/ui/account/LinkPanel.tsx`: holds the arrival from before its press, and releases it at Continue. A press
  that is refused, barred, lost or opens no account releases it. "Not you? Sign out" ends the session, which drops it.
- `web/src/App.test.tsx` and any other test of main's that reads the steps between are brought to the new truth, and
  listed in the PR.

Boundary: web/src/App.tsx, web/src/demo.ts, web/src/data/settings.ts, engine/ui/data/fake.ts, engine/ui/data/api.ts, instances/divided-world/index.ts, instances/divided-world/ui/index.ts

Spec: `<App api={fake} />` over the fake seeded with `seedDemo`, signed out by `fake.signOut()` before the render
unless a case says otherwise. "Held" is a method of the fake wrapped so its answer waits for the test. "Signs in" is
`/sign-in`, the address `demo-player@example.test`, Send a code, `TEST_CODE`, Sign in. The menu bar is the navigation
named "Menu". A case that says "never" reads every change of the document from the last press to the end.

1. **Held on boot.** Signs in with `boot` held: the code field is still there, "Sign in" has `aria-busy="true"`, the
   address is `/sign-in`, and the menu bar's only link is "Back to the board". Red on main.
2. **Held on the page.** The same with `indexPage` held. Red on main.
3. **One move.** Signs in, both held and then let go: the board is drawn, and in the first change in which the board's
   "Index" heading is there, the Game HUD has its "Swap mask" and the address is `/`. The menu bar never holds a link
   other than "Back to the board", and neither does the one in the glass as it leaves. Red on main.
4. **A new player.** An account with no character and the welcome unseen signs in: the address ends at `/welcome`, and
   the "Index" heading is never there. Red on main.
5. **Where they came from.** From `/sign-in?next=%2Fsettings` the player lands on `/settings`, and the "Index" heading
   is never there. `[holds]`
6. **Boot fails.** `boot` rejects with `ReadFailure('server')`: the page says "The page cannot be displayed" with "Try
   again", at `/`, and `fake.session()` is signed in. With `boot` answering again, Try again draws the Index and the
   HUD's "Swap mask". Red on main.
7. **No answer.** `boot` never answers: at `LOAD_LIMIT_MS` (20,000 ms) the page says "The page cannot be displayed"
   with "Try again". Red on main.
8. **Another tab, at the front door.** At `/`, signed out, `fake.signInAs` with `boot` held: the front door's "Sign
   in" link stays in the HUD. Let go: "Swap mask" is there. Red on main.
9. **The session ends while held.** Signs in with `boot` held, then `fake.signOut()`, then boot let go: the address is
   `/sign-in`, still on the code's step, "Sign in" is not busy, and "Swap mask" is never there. Red on main.
10. **A login with no account** (`registrationMode: 'closed'`, an address with none): "You are signed in, with no
    account yet" shows with `boot` held. `[holds]`
11. **The code of conduct.** An account that has not agreed signs in with `boot` held: the "Code of conduct" page
    shows. `[holds]`
12. **Agreeing lands in one move.** From 11, "I agree" pressed: with `boot` still held the "Code of conduct" page is
    still there and its button busy; let go, the Index is drawn, and no change on the way holds neither. Red on main.
13. **Already signed in**, `/sign-in?next=%2Fsettings` goes on to `/settings`. `[holds]`

Acceptance: `web/src/App.arrival.acceptance.test.tsx`

## Task 3. The email's link signs in by itself where the code was asked for

Model: sonnet
PR: 3

**Files:**

- `engine/ui/account/asked.ts` (new): the note, `kb-asked`: `{ address, at }`. `noteAsked(storage, address, now)`,
  `askedFor(storage, now): string | null` (removes one that is older than `ASKED_MS`, an hour, dated in the future, or
  not of the shape), `forgetAsked(storage)`, `sameAddress(a, b)` (trimmed, lower case). Storage that throws is no
  note. `now` is `api.now()`.
- `engine/ui/account/SignIn.tsx`: `noteAsked` once `requestCode` answers ok, whatever it says; `forgetAsked` once a
  code or a link signs in.
- `engine/ui/account/LinkPanel.tsx`: a phase `auto`, where the panel stands with a note and no session: a status
  "Signing you in…" and no button. Once the document is visible it runs the press, once for the panel's life
  (StrictMode's second run included). The note is read before the press. On a sign-in, `signInAddress()` is compared
  with it: the same releases the arrival (Task 2) and goes on; another, or none, is the `done` phase. A lost answer is
  today's sentence with "Try again" and "Use a code instead".
- `engine/mail/auth.ts` and `engine/mail/auth.test.ts`: the two sentences of §4. `supabase/templates/sign-in.html` and
  `sign-up.html` by `node tools/check-mail.mjs --write`.
- `README.md`, step 4: what it says of the button and the press.
- `e2e/account.spec.ts`: the link's cases ask for the code in the same browser, so they now sign in by themselves; the
  panel's own cases clear the note first. A case for the visible page.
- The module comments of `SignIn.tsx`, `LinkPanel.tsx` and `supabase/functions/account/core.ts` where they say one
  press is always asked.

The PR says that the owner pastes the two templates into the dashboard after it merges (§8).

Boundary: web/src/App.tsx, web/src/demo.ts, web/src/data/settings.ts, engine/ui/data/fake.ts, engine/ui/data/api.ts, instances/divided-world/index.ts, instances/divided-world/ui/index.ts, engine/mail/auth.ts, engine/mail/types.ts

Spec: as Task 2's. "Asks" is asking for a code by the form on `/sign-in`, in one render of the app that is then
unmounted; `localStorage` is left as it stands. "Opens the link" is a new tab, so `sessionStorage` is empty: a new
render at `/sign-in#token_hash=<TEST_LINK>`, with `?next=` where a case names it. The fake's link signs in the address
of the last `requestCode`.

1. **The same browser.** Asks, opens the link with `next=/settings`: with nothing pressed the address ends at
   `/settings`, signed in. `verifyLink` was called once. "You are signed in as" and a "Continue" button are never
   there. Red on main.
2. **It says so.** With `verifyLink` held: a status says "Signing you in…", and there is no button "Sign in". Red on
   main.
3. **Capitals and spaces.** Asked for as `Demo-Player@Example.test` with a space on each side: as 1. (The email field
   drops the spaces itself, so the app is handed the capitals alone.) Red on main.
4. **Another address.** Asks as the demo player; then `fake.requestCode` for another account's address; opens the
   link: with nothing pressed, "You are signed in as known@example.test." shows with "Continue" and "Not you? Sign
   out", and the address stays `/sign-in`. Red on main.
5. From 4, **Continue** draws the Index; and, in another run, **"Not you? Sign out"** shows the "Email address" field,
   signed out. Red on main.
6. **Another browser.** With `localStorage` cleared after asking, the panel says "This link signs you in. It works
   once." and `verifyLink` is not called until "Sign in" is pressed. `[holds]`
7. **Too old.** The fake's clock moved on by an hour and a minute after asking: as 6. `[holds]`
8. **Already signed in.** After asking, `fake.signInAs` the other account, then the link: "This browser is signed in
   as" shows, and `verifyLink` is not called. `[holds]`
9. **Refused.** After asking, a link the fake refuses (20 letters `a`): with nothing pressed the "Email address" field
   shows with an alert "That link does not work, or it has expired: ask for a new code". Red on main.
10. **No answer.** `verifyLink` rejects once: an alert and the buttons "Try again" and "Use a code instead" show, and
    `verifyLink` is not called again until "Try again", which signs in. Red on main.
11. **A page not on show.** With `document.visibilityState` `hidden`, `verifyLink` is not called; made `visible` with
    its `visibilitychange`, it is called once. Red on main.
12. **The note goes with the sign-in.** Asks and signs in with the code, signs out, another ask made by
    `fake.requestCode` alone, opens the link: as 6. `[holds]`
13. **The emails' words.** `signIn(theme, parts)` and `signUp(theme, parts)`: the paragraph is "Type this code where
    you asked for it, or use the button to sign in." and "Type this code where you asked for it, or use the button to
    finish signing up." Red on main.

Acceptance: `web/src/App.mail-link.acceptance.test.tsx`, `engine/mail/auth.acceptance.test.ts`

## Review focus

- **The auth lock.** `onSession` is told outside Auth's lock; the arrival's reads must run there too, or a token
  refresh deadlocks.
- **A busy instance.** A sign-in reads boot, the estimate and one page, as today. Check that nothing is read twice:
  `PlayerProvider`'s mount read, `Booted`'s effect and `refresh` each see the arrival's rows as theirs.
- **Realtime.** The account's own channel is joined when the session is taken, so a poke between boot's read and that
  moment is missed: compare with the first load, which has the same gap.
- **The estimate** that lands after the commit goes to the account it was asked for, and an aborted arrival's never
  lands.
- **Focus and the reader.** After the landing, focus is on the new page's main and "Page loaded" is said, as after any
  crossing. A busy button is announced once.
- **Esc or Back during the crossing** out of the sign-in page: its entry was replaced, so there is no sign-in page to
  come back to signed in.
- **Two themes in flight**: Settings pressed through several themes quickly ends on the last one, with one theme link
  left in the page.
- **The splash's saved colors** are read after the swap, never from the old sheet under the new theme's name.
- **Two tabs** opened from one email: the second spends nothing and says so plainly.
- **The note against a mask**: it is written the same for every address, and nothing on the page differs by it before
  the link is used.
