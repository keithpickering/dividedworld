Record, written 2026-12-28.

# The avatar opens an account menu: design

A design session with the owner, who asked: "Can we design a faster logout option that exists on the HUD? Right now
logging out requires going to the pause menu -> account". Today that is the HUD's Menu (which opens My characters),
Settings, the Account section, and Sign out at its foot.

## 1. The world and the layers

The glass (`docs/plans/2026-10-29-two-worlds-design.md`): the HUD is the glass's, and that design keeps Sign out off the
board's banner. Everything here is engine (`engine/ui/`) or the web client's edge (`web/src/data/supabase.ts`). No
instance content, interface, table or setting is added.

## 2. Where Sign out goes: a menu on the avatar

**Decided** (the owner: "The avatar opens a menu: My characters, Settings, Sign out. Two presses").

The avatar and the HUD's Menu button both open My characters today, so the avatar can change its job and the page stays
one press away, by Menu or by Esc.

| | Weighed |
|---|---|
| **A. A menu on the avatar (chosen)** | Two presses with no page between them, no room taken, one design for both layouts. My characters is one press further from the avatar. |
| B. A button of its own | One press. On a phone a fourth button takes about 56px from the "Posting as" picker: 114px becomes about 58 at 390px, where Pipewrench needs about 91, so the names #2043 mended break again. A rare action would also stand beside the common ones. |
| C. The end of the pause menu's bar | Not on the HUD, and a page load stands between the two presses. |
| Sign out in the mask picker | Not offered: some browsers choose each option of a closed picker as the arrow keys pass it, so a keyboard could sign a player out by accident. |

- The menu stands above the avatar: **My characters**, **Settings**, **Sign out**, in that order.
- It closes on Esc, a press outside it, a second press on the avatar, Tab, or a choice. Esc closes it and does nothing
  else: it does not open the glass, and an armed card stays armed.
- My characters and Settings are real links, so a modified or middle click opens a tab. The avatar itself is a button
  now, so a modified click on it no longer does. While a chosen page loads, the avatar shows the wait, as it does today.
- The avatar's accessible name is "Account menu", and for a banned mask it still says until when.
- Menu, Esc on the board and the orbs are unchanged.

## 3. Sign out asks only when something unsent would be lost

**Decided** (the owner: "Asks first if there are unsent words; otherwise signs out at once"). Signing out takes the
account's unsent work off the device (`engine/ui/player.tsx`), and Settings does not say so. A faster Sign out makes
that easier to do by accident.

Unsent means any of these, for the account signed in on this device:

1. a kept draft with words in it: a reply, a new thread, an edit, a spin;
2. words kept from a card's form;
3. a post, play or other press that has had no answer yet;
4. what the browser would ask about before leaving the page: a card being played on a post with work in it.

With none of them, one press signs out. With any, a dialog, **Sign out?**, says what goes:

- for 1, 2 and 4: "You have unsent words on this device. Signing out deletes them."
- for 3: "Something you sent has had no answer yet. If you sign out now, you won't be told what came of it."
- for both kinds, both sentences.

Its buttons are **Stay signed in**, where focus starts, and **Sign out**. Esc, Close and a press outside stay signed in.

Settings, Account uses the same check and the same dialog, from one shared piece, so the two cannot drift. Sign out on
the sign-in link's page, the suspended screen, the rules screen and the screen for a session with no account is
unchanged: those hold no drafts to lose, or are a way out that is never to be slowed.

| | Weighed |
|---|---|
| **Warn only then (chosen)** | The usual sign-out stays at two presses. |
| Never warn | One wrong press in a menu of three deletes a long reply. |
| Keep the words | A mask's drafts would stay on a shared computer after its player signed out, which could give the mask away. |

After signing out the player is on the index, as from Settings today.

## 4. Where no avatar is drawn

**Decided** (the owner: "A blank avatar opens the menu with no character; narrow phones use Settings").

- **No character yet, or the characters could not be read:** a blank avatar (a plain figure, no letter) stands beside
  "Make a character" or beside the words that say so and Try again. Its menu holds Settings and Sign out. A player who
  has just signed in with the wrong address is the likeliest to want it.
- **A phone under 372px, with a character:** no avatar is drawn (`docs/plans/2026-12-19-hud-narrow-design.md`), and
  Sign out stays at Settings, Account. The blank avatar is drawn at those widths too, since there is no picker for it
  to crowd.
- Weighed: nothing added in either case (a new player gets no shortcut); and the avatar on narrow phones with the
  buttons on a second row (about 56px taller, turned down in the narrow HUD's design).

## 5. Two faults in signing out, found on the way

Found by reading the installed auth client, 2026-12-28. Both are mended here, since the menu stands on them.

- **It ends every session the player has.** `client.auth.signOut()` is called with no scope, and the library's default
  is `global`: every device is signed out. Settings says "Ends this session on this device." The words are the
  behavior meant, so the call takes the `local` scope and the words become true. Ending every session is a different
  feature, not designed here.
- **A failure is silent.** The library answers with an error and does not throw, and the call ignores the answer. Where
  the session could not be read, it is still on the device and the screen moves on as if signed out. `signOut` now
  rejects when the device still holds the session. Where the server gave an error but the session is off this device,
  the player is signed out here and it resolves.

When it fails, the menu, the dialog or Settings says "Signing out could not be done right now; try again." and stays
where it is.

## 6. The rules

- **Accessibility** (CLAUDE.md, "An accessible path costs what the obstacle costs"). The menu follows the ARIA menu
  button pattern: Enter, Space and Down open it with focus on its first item; Up and Down move and wrap; Home and End
  jump; Esc returns focus to the avatar. Each item is at least 44px tall. Reduced motion opens and closes it at once.
- **Ways out.** Two states are added, the open menu and the question. Section 2 and section 3 say how each ends. A
  failed sign-out can be pressed again.
- **The masks.** The check reads the player's own device and sends nothing. The menu holds nothing of a mask but the
  avatar already shown. Signing out sends one request, as before.
- **Scale.** The check runs on the press alone, over the device's own keys. Nothing is polled.
- **Copy** passes `specs/player-copy.md`: the question says what is lost before the player acts. Plain, never in
  character.

## 7. Left out

- #2656 and #2659 concern sessions that end or change with no press on Sign out. They are left as they are.
- No flag: it is one PR, and nothing of it is reachable half-built.

## 8. Open

None.
