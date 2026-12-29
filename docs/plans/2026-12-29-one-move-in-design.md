Record, written 2026-12-29.

# Signing in lands on the finished board: design

A design session with the owner, who asked for three things: the theme's stylesheet loaded before the board is drawn;
a sign-in that goes "straight from the login screen to the final loaded board", with no half-loaded menu between; and
fewer clicks for the link in the sign-in email. The owner chose A of section 4 ("A works") and confirmed sections 2 to
5 ("Looks good"). The plan is `docs/plans/2026-12-29-one-move-in-plan.md`.

It changes parts of `docs/plans/2026-11-05-forum-load-design.md` (the page draws once),
`docs/plans/2026-11-11-mail-link-design.md` (the link's one press, its sections 2.2 and 2.3) and
`docs/plans/2026-11-27-first-load-splash-design.md` (what a device keeps).

## 1. What was found

The end-to-end build, in Chromium, with every answer 400 ms late and theme files 900 ms late, for a player on
Midnight:

| Case | What was drawn |
|---|---|
| A fresh load of the board | House's file was asked for first. The board drew at 1,959 ms with no theme file on the page: black and white, no banner art. Midnight landed at 2,892 ms. |
| Signing in with a code | At once: the form gone, the menu bar with all eight tabs, over an empty page. 400 ms later the address moved. 480 ms later the board slid in with no theme file. 1,330 ms later the theme landed. |

The causes:

- **The theme.** `applyAppearance` (`engine/ui/appearance.ts`) changes the one theme link's address in place, so the
  old sheet goes before the new one is in, and nothing waits for it: `Gate` (`web/src/App.tsx`) waits for boot and the
  route's document alone. `web/src/main.tsx` asks for the house theme whoever is there.
- **The sign-in.** `PlayerProvider` (`engine/ui/player.tsx`) takes a new session the moment it is told of one. The
  menu bar reads it and draws its tabs, the routed screen starts afresh, the router empties the page it was showing,
  and only then does the sign-in screen ask to move.
- **The link.** The email's button opens a page that asks for a press (a mail scanner opens links, and would spend
  this one), and then says "You are signed in as …" with Continue (someone could send you the link to their own
  account).

A new player signing in sees the board before the welcome page, since `SendToWelcome` moves them from the board: case 4
of the plan's Task 2 fails on main with the Index drawn first.

## 2. The theme is there first

- The first page waits for its theme's stylesheet beside boot and the route's document.
- The device keeps the key of the theme it last remembered colors for, in the record the splash already keeps
  (`kb-splash`). The app asks for that theme's file as it starts, beside the session, so on a device used before the
  wait adds little or nothing. The key and not the file's address: a release renames the files.
- **The wait is capped at 3 seconds**, counted from when everything else is ready. Then the board draws as it does
  today and the theme lands when it comes. A file that fails ends the wait at once.
- A change of theme keeps the whole old look (sheet, light or dark, group bars, banner art) until the new sheet is in,
  then swaps all of it in one step. Where the new sheet fails, the old look stays. This covers Settings, the welcome
  page, signing in and out, and Back and Forward between addresses that name a look.
- The banner's art and the fonts may still land a moment later. Only the stylesheet is waited for.

Weighed and left: every theme in one file (all 150 KB for every visitor, to spare one small file); the theme's own
file address kept on the device (it points at nothing after a release).

## 3. Signing in makes one move

- Once a sign-in is accepted, the screen stays as it was, its button busy, and the page as a whole stays signed out:
  no tabs, no empty page. Boot, the estimate, the page being gone to and the theme's sheet are read behind it.
- When they are in, everything changes in one commit, and the crossing the app already has (the glass closing onto the
  board) plays once, over the finished board. The glass that is closing keeps the look it had: no tab appears in it.
- **Where to**: the page the player came from (`next`), else the index. A new player (no character, the welcome
  unseen) who would land on a board page goes to `/welcome` instead, with no board drawn first.
- **A session that starts anywhere else** is taken the same way: another tab's sign-in, seen on the front door, draws
  the front door until the board is ready. Opening an account with an invite and agreeing to the code of conduct are
  the same step, so those screens hold too.
- **What does not wait**: a barred account, a login with no account, and an account that has not agreed to the current
  code. Each is shown its own screen at once.
- A change from one signed-in account to another keeps today's behavior.
- The account function holds every answer to at least a second ("A response never proves a private fact"), so a
  sign-in takes that and the board's read. It is a busy button for that time, not a flicker.

Weighed and left: drawing the app a second time from the start behind the sign-in screen (it would lose the crossing);
prefetching the board while the code is typed (nothing may be read for a player who is not signed in).

## 4. The email's link

**Decided: A.** Both presses have a reason, and in the browser that asked for the code neither holds: a mail scanner
is not that browser, and the address that signed in can be compared with the one the player typed.

| | Weighed |
|---|---|
| **A. No press in the browser that asked; today's two anywhere else (chosen)** | The usual case costs nothing. The full-page notice stays where the prank could work. |
| B. A, and one press elsewhere, with a notice on the board that stays until closed | One press fewer when a phone's mail app has its own browser. The notice is easier to miss, and is a new thing for the board and the glass to carry. |
| C. One press everywhere, and the notice only where the address differs or the browser is another | Simplest. Keeps a press the same browser does not need. |

- Asking for a code leaves a note in that browser (`localStorage`): the address asked for, and when. It counts for an
  hour, as the code does. A sign-in by code or link there deletes it, and so does the next read of one that is too
  old. A new ask replaces it.
- **The link opened with a note, signed out**: the page says "Signing you in…" and uses the link by itself, once, when
  the page is on show (a page a browser opens ahead of time is not).
  - The address that signed in is the note's: section 3's move.
  - It is another address, or cannot be read: "You are signed in as …", with Continue and "Not you? Sign out".
  - Refused, or no answer: today's words and ways on. After a lost answer the player presses "Try again"; the page
    does not.
- **No note, a note too old, blocked storage, or a browser already signed in**: the page as it is today.
- While the "You are signed in as …" notice stands, the page stays signed out around it, and the board is read behind
  it, so Continue is quick.
- The tab that asked for the code hears the sign-in and moves on by itself.

**The email's words.** "one more press signs you in" stops being true, so the two emails say:
- "Type this code where you asked for it, or use the button to sign in."
- "Type this code where you asked for it, or use the button to finish signing up."

## 5. Ways out

| State | How it ends |
|---|---|
| Waiting for the theme | The sheet lands or fails, or 3 seconds pass |
| The sign-in screen held, busy | The page lands. Or a read fails, or 20 seconds pass (`LOAD_LIMIT_MS`): the player is signed in and the page they were going to says "cannot be displayed", with Try again. Or the session ends elsewhere: the form is usable again |
| "Signing you in…" | The move; the notice; the form with the refusal; or "Try again" with "Use a code instead". A page not on show waits, and starts when it is looked at |
| The notice | Continue, or "Not you? Sign out" |

No state is added to a character or a post.

## 6. The masks

- Nothing new is sent. No response, payload, event or timing is added on the server.
- The note is written after every ask, whatever the address, from what the player typed. It is never sent and never
  shown. Anyone who can read a browser's storage can read it for up to an hour, as they can read a signed-in session's
  address today.
- The link's answer is compared with the note in the browser that holds the session, about its own address.
- The theme's key joins colors the device already keeps. It says nothing about a mask.

## 7. The layers

All engine (`engine/ui/`, `engine/mail/`) and the composition root (`web/src/`). An instance contributes what it does
already: its themes and the mail theme. No interface is added. The two templates under `supabase/templates/` are
regenerated output.

**No flag.** Each of the three PRs is whole on its own: the theme's wait, then the one move, then the link.

## 8. What the owner does

After the third PR merges, the two regenerated templates are pasted into **Authentication > Emails > Templates** again
(`README.md`, step 4). Until then the old words are sent and everything works.

## 9. Left alone

- The settlement's summary still opens from the first board page of a load, after a sign-in too.
- The look of the sign-in page, and the crossing's own motion.
- A returning player who presses a link already used, in a browser that is signed in: today's panel.
- The tab that asked for the code, when the link opened elsewhere in the same browser turns out to be another
  address's: it moves on into that account, as it does today, while the link's own tab shows the notice.
- Sign-in by Google, Discord or a passkey (#2493), and a login with no account on an address that names a look
  (#1571).

Nothing is open.
