Record, written 2026-12-30.

# A phone held sideways: design

Issue #2952: on a phone held in landscape the HUD takes 124px of the window's 390, and the Lens, which gets 55% of what
is left, opens 144px tall. At 200% text it is 88px. The owner, 2026-12-30: "Good note on landscape mobile, I imagine we
will need a version of the HUD that anchors to the left, and show lens modals on the right like on desktop. Probably
worth designing now since it could be considered polish."

That is the direction, and it works. The rest of this record settles when it applies and what each piece does in it. The
owner answered seven questions on 2026-12-30, each "yes, as you recommended", with no objection to the rest. Those seven
are marked **(owner)** below.

Mockups, drawn on the real app at 844×390 and 667×375, at 100% and 200% text, in `docs/screenshots/landscape/`:

- `1-lens-before-and-after.jpg`: the Lens as it is and as designed.
- `2-thread-and-report.jpg`: a thread, and Report open beside a post.
- `3-hand-and-react.jpg`: the hand and the React picker.
- `4-signed-out-tour-cap.jpg`: the front door, the HUD tour and a wallet past its cap.
- `5-notch.jpg`: a phone with a notch on the left.
- `6-react-all-sixteen.jpg`: the picker with each group in one row. It replaces the picker in picture 3.
- `7-column-at-200.jpg`: the HUD at 200% text, and with a 40-letter name. It replaces the HUDs of pictures 3 and 4.

Spacing in the pictures is rough. Where a picture and this text differ, the text is the design. Three
faults are the mockup's own, and the plan's tests hold each: picture 7 cuts the long name, which shows whole; picture 6
runs the emoji over each other at 667×375 and 200%, where the groups go back to two rows; and it loses "Low-key" at the
foot of the picker at 100%, which stays, with all sixteen reactions in view above it.

## 1. The world and the layers

The HUD, the Lens, the hand and the picker are the glass; the page between them is the board
(`docs/plans/2026-10-29-two-worlds-design.md`). Everything is engine except two things of Divided World's: Tag Up's dock
of tools (`instances/divided-world/cards/graffiti/`) and two sentences of the Strategy Guide. No interface is added: an
instance's own fixed pieces read the root's variables, as they read `--kb-hud-measured` today.

Nothing here changes a request, a payload or an Act, so no private fact is near it.

## 2. When it applies (owner)

**The side HUD** is the layout where the HUD stands down the window's left edge. It applies when the window is wider
than it is tall, at least 560px wide, and under 480px tall (under 600px from 150% text up).

| Alternative | Why not |
|---|---|
| **The window's shape alone (chosen)** | A phone turned sideways and a desktop window squashed flat have the same problem and get the same answer. |
| Only where the main pointer is a finger | A squashed desktop window would keep a 124px bar over 300px of page. |
| `(orientation: landscape)` | True of every desktop, and of an upright phone whose keyboard has shortened the window. |

The 560px floor is what keeps an upright phone upright: with a keyboard up, some browsers report a 390×350 window. The
taller limit at large text is there because the bar is 224px at 200%. The largest phones are about 440px tall on their
side.

The rule is one pure function (`engine/ui/glass/side.ts`), read once, and marked on the root as `data-kb-hud="side"`. In
this layout the glass is always the Phone board's, at any width.

## 3. The rail (owner)

The rail is `72px + 3rem` wide: 120px at 100% text and 168px at 200%. From the top it holds the avatar with "Posting as"
beside it, the mask picker, the orbs in two rows of three, the Aura figure and its estimate, and the note a wallet past
its cap shows. Pinned at its foot are Alerts and Menu side by side, and Hand across the full width under them.

- **It is the same HUD.** The elements are restyled, never mounted again, so turning the phone loses nothing and the
  order Tab moves in is the order it has upright. That order already reads top to bottom.
- **What is too tall scrolls.** The rail is two parts: the upper one scrolls, and Alerts, Menu and Hand are pinned under
  it on solid ground with a line between, so nothing ever runs under a button. A control in the upper part that takes
  focus is scrolled clear of the pinned part.
- **What gives way first.** From 150% text up the orbs are one row of six at 20px, in place of two rows of three at
  26px. Past the cap, whose note needs the room, they are one row at 14px at any text size. After that the rail scrolls.
- **The longest values.** A mask's name is at most 40 letters. It steps down in size to the smallest the phone allows,
  as it does upright, then wraps, and the picker grows to hold every line: a name is never cut. The Aura figure steps
  down the same way if it is wider than the rail. Divided World's is "6.00" at the most.
- **"Posting as"** is set at 13px and wraps beside the avatar rather than be cut. From 150% text up it is hidden from
  view, since the player's text size would no longer fit there, and stays for a screen reader.
- **The seam** runs down the rail's right edge with the HUD's tab turned on its side beside the orbs: a 12px bulge that
  falls in the page's gutter, so the HUD keeps the shape the owner chose for the phone
  (`docs/plans/2026-12-12-phone-hud-tab-design.md`).
- **An armed card** takes the Hand button's words, as it does upright, and wraps in the full-width button, so the bell
  need not step aside for it.
- **Signed out** (owner) the rail is wider, `104px + 4.5rem`, with the sockets, the door's heading and line, and
  Register and Sign in stacked and pinned. The heading, the door's line and the line about invites are the part that
  scrolls.
- **A late settlement's note** stands at the foot of the page's room, right of the rail, since it is a sentence.

The room to the right of the rail is **the room**. Whatever is fixed to the window (the title bar, the toolbar, the new
posts bar, captions, toasts, sheets) starts at the rail instead of the window's edge, through one variable,
`--kb-hud-side`, which is 0 in every other layout. The HUD's published height is 0 here, so what stands on the HUD
stands on the window's foot without knowing why.

The account menu opens to the right of the avatar, over the room: above the avatar there is nothing.

### Weighed

| | |
|---|---|
| **A rail of `72px + 3rem` (chosen)** | Two 48px buttons fit side by side, and it grows with the player's text. |
| A narrow rail of icons, 64px | The page gains 56px. The mask's name and the Aura would need a press to see, and the mask you are about to post as is the last thing to hide. |
| The rail on the right | A right thumb reaches it. The owner chose the left, which leaves the right to the Lens as on desktop. |

## 4. The Lens, and its forms

Beside the page where the room is at least 520px at 100% text, growing with the text size. It is 47% of the room, never
under 280px nor over 360px, 8px from the window's top, right and foot. The page gives up that room, so the post the Lens
is open on stays readable beside it. At 844×390 that is a 340×374 Lens where there was an 844×144 one, and at 667×375
one of 280×359.

**At larger text it covers the room (owner).** At 200% the room at 844px would leave a 330px column beside a 340px Lens,
both too narrow to read at that size. So the Lens fills the room beside the HUD, and closing it brings the page back
where it was. Splitting the room at 200% was weighed and refused for that reason. A shorter sheet at the foot was
refused because it is the fault this design exists to fix.

- **Mark, Report and Appeal** are forms of the one Lens and stand where it stands.
- **It closes** by Esc, by its Close button and by the mark that opened it. Focus goes back to that mark.
- **Watching a moment again.** Beside the page, the Lens stays where it is, since the page is in view. Where it covers
  the room it drops to a strip at the foot while the moment plays, and comes back after.
- **With the keyboard up** it ends where the keyboard begins, so a form's box and buttons can be scrolled into view.
- The title bar and the toolbar end where the Lens begins, so no control of theirs is under it.
- While it covers the room, the page under it takes no focus, so Tab never lands on something hidden. The HUD still
  does.

### The post beside it (owner)

The thread stacks its postbit over the post in a window under 40em. That test reads the window, and in this layout the
window is not what the page has: beside a rail and a Lens it has 376px of 844. So the page's narrow layout follows **the
room the page has**, marked on the root as `data-kb-room="narrow"`. In every other layout the mark is exactly the old
40em test, so no desktop and no upright phone changes. In this one the room is measured against 40em of the player's own
text, so at 200% the postbit stacks too.

Container queries were weighed. They would say the same thing in CSS alone, but a container is a containing block for
what is fixed inside it, and a thread holds fixed pieces. About twenty-five style blocks and one hook read the test
today; all of them move to the mark, and a check keeps a new one from asking the window.

## 5. The hand and the React picker

**The hand** fills the room, top to foot, with the HUD in view beside it. The filters stand on the heading's row at 100%
text and take their own at larger sizes. The line about the card and the Vending Machine button share a row where they
fit. It scrolls where it is too tall. Picking a card closes it as it does upright, and the page behind has the whole
room to aim on.

**The React picker (owner)**, and every other surface that opens from a control (`Overlay` with an anchor), becomes a
sheet that fills the room's width from its foot, with the HUD dimmed but in view. As a popover it would have 94px to
180px above or below its button. As a sheet it has the window's whole height.

**All sixteen reactions show at once at 100% text**, on both phones, with nothing to scroll. Each group is one row of
four in place of two rows of two, with its padding and the axis words drawn closer. A kind a card added joins its
group's row where every tile keeps 44px. From 150% text up a tile needs 60px, since the emoji grow with the text. Where
a row would make tiles narrower than that, the group keeps the two rows it has upright, and the picker scrolls. At 200%
text all sixteen do not fit: two groups' headings, two rows of tiles and the title are taller than the window.

PR #2951 turns a too-short popover into a sheet at any width, and stands it over the HUD where the room above the HUD is
short too. **This design does not replace it.** It still answers a 768×600 or 1440×600 window, which keep the HUD at the
foot. In the side layout its two cases do not arise, because the side layout's sheet comes first.

## 6. What speaks over the page

- **Toasts** stand at the room's lower right, at most 360px wide, 8px from the edges, and clear of a Lens beside the
  page.
- **Captions** center on the room, not the window.
- **A tip** about something in the HUD stands to the right of the rail beside its target. A tip about something on the
  page stands above or below it as it does now. No tip is taller than the window: its words scroll and its buttons stay
  in view, as PR #2954 has them.
- **Issues #2955 and #2985** are about tips at 320×640 and 320×256 with 200% text. Both windows are narrower than 560px,
  so they keep the HUD at the foot and **this design leaves both issues open**. The same phone on its side has a tip
  beside the HUD with the window's whole height.
- **Tag Up's dock** of tools spans the room at its foot.
- **The glass pages** have no HUD, so they keep their layout. Their menu bar is 128px of 390 today, in two rows. In this
  layout Back to the board and the tabs share one row, at most 84px tall at 100% text. The tabs scroll sideways as they
  already do.

## 7. Notches and rounded corners (owner)

The app never asked to draw under a notch, so on its side an iPhone would letterbox it between two bars. The page now
asks for the whole screen (`viewport-fit=cover`), and every edge that holds words or controls gives up that side's
inset: the rail's own ground runs under the notch and its contents start past it, and the page, the Lens and the bars
keep off the other side. The insets are four root variables fed by `env()`, so a test can set them.

This is true of every layout and every page, not only this one, so it is built complete on its own: upright, the HUD's
controls stand above the home bar and its ground runs behind it.

## 8. Turning the phone

- What is open stays open: the hand, the Lens, a form, the account menu, a tip. Typed words, the armed card and each
  part's own scroll are kept, because nothing is mounted again.
- The post at the top of the screen before the turn is at the top after it. If a text field has the focus, the field is
  kept in view instead.
- The change is a cut, with no motion, for every player. It follows a turn the browser has already animated.

## 9. The ways out

The layout adds no state of a player's or a post's. The things that could trap a reader in it:

| State | Its way out |
|---|---|
| The Lens over the whole room | Close, or Esc; the HUD is beside it |
| The Lens low while a moment plays | It comes back when the moment ends, or by Close |
| The hand or the picker over the room | Its Close, Esc, or a press on the dimmed HUD |
| A rail taller than the window | It scrolls; Alerts, Menu and Hand never leave |
| A keyboard over the rail's foot | Closing the keyboard; nothing in the rail is needed to do that |
| The layout itself | Turning the phone, or a taller window |

A player who is banned, barred or locked out of a thread meets the same words in the page as upright. Those states live
in the page, which this layout only narrows.

## 10. How it lands

Behind a flag, `landscape-phone`, over ten PRs. The flag is read in one place, the function that decides the layout:
with it dark, no window is ever marked and none of the styles match. Two PRs are not covered by it, because each is
right for every layout: the page's room as a mark (which equals the old test wherever the layout is not on) and the
notch.

It waits on nothing for January 1 and holds nothing up: until the last PR merges, a landscape phone looks as it does
now, or as #2951 leaves it.

## 11. Open

- What a real iPhone's notch and keyboard do to it. No browser here has either, so the owner looks on a phone before the
  lift.
- A foldable opened flat (about 880×750) keeps the HUD at the foot. Its window is tall enough that nothing measured here
  is wrong with it.