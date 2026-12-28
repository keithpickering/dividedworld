Record, written 2026-12-28.

# The avatar opens an account menu: plan

Carries out `docs/plans/2026-12-28-account-menu-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-28-account-menu-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-28-account-menu-acceptance`).

Each task goes test first: the builder's own failing test, its red run, then the code. No database, bucket or connector
is touched. No migration, and no setting changes shape: one release. No flag (design, section 7).

**The layers.** Engine, and the web client's edge for Task 1. No interface is added. **The world.** The glass.

**The masks and the ways out.** Design, section 6.

## Task 1. Sign out ends this device's session, and says when it could not

Model: sonnet

**Files:**

- `web/src/data/supabase.ts`, `signOut`: call `client.auth.signOut({ scope: 'local' })`. Where it answers with an error,
  read whether the client still holds a session; if it does, throw. Otherwise resolve. `lastEstimate` and
  `bannedByRefresh` are handled as now.
- `engine/ui/data/api.ts`, `signOut`: its comment says it ends this device's session alone, and rejects when the device
  still holds it.
- `engine/ui/account/Barred.tsx`, `engine/ui/account/OpenAccount.tsx`, `engine/ui/conduct/Accept.tsx`: each awaits
  `signOut` in a `try … finally` with no `catch`. Give each a `catch` so a rejection does not escape unhandled; the
  screen stays, its button can be pressed again, and it says "Signing out could not be done right now; try again." by
  the screen's own refusal line.
- `web/src/data/supabase.test.tsx`: the builder's own cases beside "signing out clears the bar".

Boundary: web/src/data/supabase.ts, engine/ui/data/api.ts

Spec: read through the client `web/src/data/supabase.ts` makes, with the network faked.

1. **This device alone.** Signed in, `signOut()` sends one request to `/auth/v1/logout`, and its `scope` is `local`. Red
   on main (`global`).
2. **Signed out here.** After it, `session()` says signed out. `[holds]`
3. **A server that answers with an error still signs out here.** `/auth/v1/logout` answers 500: `signOut()` resolves and
   `session()` says signed out. `[holds]`
4. **A failure is told.** The stored access token has expired and the refresh gets no answer (the network fails), so the
   device keeps its session: `signOut()` rejects. Red on main (it resolves).

Acceptance: `web/src/data/supabase.sign-out.acceptance.test.tsx`

## Task 2. One sign-out that asks when something unsent would be lost

Model: sonnet

**Files:**

- `engine/ui/composer/draft.ts`: `hasDrafts(account)`, whether any draft of the account holds words, on the device or
  held by this page alone (`refused`). It reads each key under the account's prefix through `readDraft`, and skips the
  `play:` and `press:` keys, which are the next two's.
- `engine/ui/cards/left-form.ts`: `hasLeft(account)`, whether any `play:` key of the account keeps a form that `holds`,
  as the draft or under it.
- `engine/ui/data/unanswered.ts`: `Presses.any(account): boolean`, whether `held(account)` has any.
- `engine/ui/account/sign-out.tsx` (new): `useSignOut()`, giving `{ press, busy, refusal, question }`. `press()` checks
  the three above, and `asksToLeave(window)` (`engine/ui/release.ts`), which is how a compose with work in it answers.
  With none it signs out; else `question` is the dialog, an `Overlay` with the design's words. Signing out is
  `api.signOut()` and then `navigate('/', { afterAccountChange: true })`. A second press while one is out does nothing.
  A session with no account has nothing kept, and signs out at once.
- `engine/ui/account/Settings.tsx`: the Account section's Sign out uses it, in place of its own `signOut`.

The builder's own tests also cover: an `:under` form alone; a draft only this page holds (a device that refuses to
store); another account's draft on the device, which asks nothing; and that the check sends no request.

Boundary: engine/ui/account/Settings.tsx, engine/ui/loaded.tsx, engine/ui/test-world.tsx, engine/ui/composer/draft.ts, engine/ui/cards/left-form.ts, engine/ui/data/unanswered.ts

Spec: read on `/settings?section=account`, signed in, by roles and names.

1. **Nothing unsent.** Pressing Sign out signs out with no dialog, and the address is `/`. `[holds]`
2. **A kept draft asks.** With a reply draft that holds words, pressing Sign out signs nobody out and shows a dialog
   named "Sign out?" that holds "You have unsent words on this device. Signing out deletes them." Focus is on "Stay
   signed in". Red on main.
3. **Stay.** "Stay signed in" closes the dialog; so does Esc. The player is signed in and the draft is still kept.
4. **Go.** "Sign out" in the dialog signs out, the address is `/`, and the draft is gone.
5. **Words left in a card's form ask**, with the same sentence as 2.
6. **A press with no answer asks**, with "Something you sent has had no answer yet. If you sign out now, you won't be
   told what came of it." and without the unsent-words sentence where there are none.
7. **Work the page would ask about asks.** With a `beforeunload` listener on the window that prevents its default,
   pressing Sign out shows the dialog with the sentence of 2.
8. **Another account's draft does not ask.** `[holds]`
9. **A failure from the question is told.** `api.signOut` rejecting after "Sign out" in the dialog: "Signing out could
   not be done right now; try again." is in the dialog, which stays open, and the player is signed in.
10. **Both kinds waiting.** With a kept draft and a press with no answer, the dialog holds both sentences.
11. **A failure with nothing unsent is told.** `api.signOut` rejecting: the same words are on the page, with no dialog, and
    the player is signed in. `[holds]`

Acceptance: `engine/ui/account/Settings.sign-out.acceptance.test.tsx`

## Task 3. The avatar's menu

Model: sonnet

**Files:**

- `engine/ui/frame/AccountMenu.tsx` (new): the button and its menu. It takes the avatar's face as its children, the
  accessible name, the wait, and whether there is a character. The menu is `role="menu"`, its items `role="menuitem"`:
  My characters and Settings are `Link`s (`GLASS_NAV`), Sign out a button that calls `useSignOut().press`.
  A press outside is heard on the document (as `AddressField.tsx` does), not by a backdrop. A failure's words stand inside
  the "Game HUD" region.
- `engine/ui/frame/Hud.tsx`:
  - The avatar's `Link` becomes `AccountMenu`, keeping the class `kb-hud-avatar`, the `Avatar`, the `BanStamp` and the
    wait's spinner. My characters keeps `toCharacters` and names `avatarWait.source`; Settings names the same source.
  - Where there is no character, and where the characters failed to load, a blank avatar (`kb-hud-avatar
    kb-hud-avatar--blank`, a drawn figure, hidden from the accessibility tree) stands before what the plate shows.
  - Opening the hand closes the menu; while the hand is open the plate is inert, as now.
  - The module comment's account of the avatar is rewritten.
- `engine/ui/frame/frame.css`: the menu, placed above the avatar with its left edge at the avatar's and kept inside the
  window, over the toasts; items at least 44px tall. It must not be cut by the HUD's ground, and must not change the
  HUD's measured height. On the phone the blank avatar takes column 1 and what it stands beside takes the rest of the
  same row; `@media (max-width: 371px)` hides the avatar but not the blank one.
- Existing tests brought to the new truth (builder's own, not laid): `engine/ui/frame/Frame.test.tsx`,
  `engine/ui/frame/hud-ban.test.tsx`, `engine/ui/frame/hud-avatar.test.tsx`, `engine/ui/frame/hud-recast.test.tsx`,
  `engine/ui/own-faces.test.tsx`, `e2e/glass-load.spec.ts`, `e2e/glass-top.spec.ts`,
  `e2e/open-tab-after-release.spec.ts`, and any other the run finds pressing the avatar as a link. Each is listed in
  the PR.
- The PR carries pictures of the open menu and of the question on the desk (1440px) and the phone (390px), and of the
  blank avatar at 320px and 1440px.

Boundary: engine/ui/frame/Frame.tsx, engine/ui/test-world.tsx, engine/ui/composer/draft.ts

Spec: read in the Game HUD region, by roles and names. The unit cases stand the frame in the test world; cases 10 to
13 are the end-to-end build's demo world at `/b/general`.

1. **The avatar is a menu button.** A button named "Account menu", `aria-haspopup="menu"`, `aria-expanded="false"`.
   There is no menu until it is pressed. Pressed, it is expanded and a menu holds exactly My characters, Settings and
   Sign out, in that order. Red on main.
2. **The links.** My characters goes to `/characters` and Settings to `/settings`, by their `href`s; pressing each goes
   there.
3. **The keyboard.** Enter on the button opens it with focus on My characters. Down moves and wraps, Up moves back and
   wraps, End is Sign out, Home is My characters.
4. **Esc** closes the menu, focus is on the button, and the address has not changed. A second Esc opens `/characters`.
5. **It closes** on a second press of the button and on a press outside it.
6. **Sign out, nothing unsent:** signed out, no dialog, the address is `/`.
7. **Sign out, a draft kept:** the dialog "Sign out?" of Task 2, and nobody is signed out.
8. **No character:** the button is there beside "Make a character", and its menu holds exactly Settings and Sign out.
9. **Signed out** there is no "Account menu" button. `[holds]`
10. **It fits** (end to end). At 390 by 844 and at 1440 by 900 the open menu is wholly inside the window and above the
    avatar, each item is at least 44px tall and is what is drawn at its own center, and the HUD's height is the same
    open and closed.
11. **Narrow phones** (end to end). At 360px, with a character, no "Account menu" button is shown. `[holds]`
12. **Menu is unchanged** (end to end). The HUD's Menu button opens `/characters`. `[holds]`
13. **The blank avatar fits** (end to end). Signed in with an account that has no character, at 320 by 844 and 1440 by
    900: the "Account menu" button and "Make a character" are both shown, wholly inside the window, and do not overlap
    (each read with its own skew taken off).
14. **More of the keyboard.** Space opens the menu, and so does Down, each with focus on My characters. Tab closes it.
15. **A failure from the menu is told.** With nothing unsent and `api.signOut` rejecting: the menu stays open, "Signing out
    could not be done right now; try again." is in the HUD, and the player is signed in.
16. **The characters could not be read:** the button is there beside Try again, and its menu holds exactly Settings and
    Sign out.
17. **A banned mask:** the button's name starts "Account menu" and says the mask's name and "is banned until".

Acceptance: `engine/ui/frame/account-menu.acceptance.test.tsx`, `e2e/account-menu.acceptance.spec.ts`

## Review focus

- **A slow sign-out.** With an expired token and no network the auth client retries for a while before it answers: the
  control shows it is busy all that time, and a second press does nothing.
- **An armed card** stays armed when Esc closes the menu.
- **The blank avatar at 320px** beside the failed-load words, and beside "Make a character" at 200% text: no overlap and
  nothing cut. Case 13 holds 100% text alone.
- **Two tabs.** Signing out in one tab while the other holds a compose with work in it: the check sees only its own
  page's compose. Say in the PR what the other tab does.
- **The leave question.** A compose with work asks its own "Leave?" on a move. Signing out from the question must not
  meet a second one.
- **A dispatched `beforeunload`** reaches every listener on the page: check none does more than answer.
- **What stands on the HUD** (toasts, tips, the new-posts bar, the peek) against the open menu, on both layouts.
- **The local scope**: a barred player's sign-out and "Not you? Sign out" go through the same call.
