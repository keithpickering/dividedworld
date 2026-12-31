Record, written 2026-12-30.

# How the glass shows it is loading: design

The owner, 2026-12-30: "Another polish item: glass loading indicators. The board has a straightforward solution for
loading between pages, an old school browser loader. Glass is more haphazard. Buttons when pressed tend to lose their text
and show the loader inside, which works fine but is not applied consistently. Inline links often reflow the whole screen
just to show a loader inline with themselves. The Aura orbs when pressed show a loader that overlaps with other elements.
We should look into the logic behind each of these and see about standardizing them more effectively. The "corner loader"
in the top nav is the most gamelike application of the icon, but hard to see on wide screens."

The owner answered six questions the same day, taking the recommendation on each. Those are marked **(owner)**. The rest
was stated to them as the session's defaults.

Pictures, in `docs/screenshots/glass-loading/`: `1-corner-wide.jpg` (the corner today and as designed), `2-orbs.jpg` (the
orbs in the HUD) and `3-link.jpg` (a link in a paragraph). Where a picture and this text differ, the text is the design.

This is the glass and the HUD (`docs/plans/2026-10-29-two-worlds-design.md`). The board's own loader, the toolbar's
throbber and meter, stays as it is. All of it is engine.

## 1. What is wrong today

- **The corner** is 22 by 14 pixels whatever the window's size. On a 1920px window it stands about 900px from the tab
  pressed. It also stays dark for any control that claims its own wait, so the one sign that a screen is coming is
  sometimes there and sometimes not.
- **An inline link** grows by 35 to 42px as its loader arrives. On the Strategy Guide at 390px, one press can move 347
  elements by up to 25px. At 1920px and 200% text it is 143 elements by up to 105px.
- **The orbs'** loader covers the estimate at 100% text on a phone and the Aura figure at 200%.
- **Buttons.** About 85 use the standard treatment. About 20 go `disabled` instead, which shows nothing and drops the
  keyboard's focus to the page's top. About 15 presses show nothing at all. Four forms spin two buttons for one press.
- **A part that reads by itself** has five treatments: nothing (about 16 places), a sentence, a skeleton, a spinner in a
  heading over an empty box, and a failure told as "No trophies yet".
- **Nothing waits before it shows.** An answer in 60ms flashes a loader for 60ms.

The rules drifted because each site chooses its own treatment. The answer is fewer choices, made in shared parts, and a
check that holds them.

## 2. The rules

A press gets an answer in up to two places. **The control pressed says "got it"**, where the player is looking. **The
corner says "the next screen is coming"**, always in the same place.

| What waits | What the pressed control does | What else |
|---|---|---|
| A move, from a glass page | Its own form below | The corner plate |
| A move, from the board or the HUD | Its own form below | The board's own loader |
| A button or a tile, moving or not | The meter takes its label's place | |
| A link in a line of words | A light runs along its underline | |
| A tab, a card, a row | The same light runs along its foot | |
| The orbs | They rise in a wave | |
| An icon button, or the HUD's Alerts or Menu | The meter takes the icon's place | |
| Part of a screen reading by itself | (nothing was pressed) | The meter, in a space held for the words |

**None of these changes the size or place of anything.** That is the rule each form was chosen by.

### 2.1 The corner is a plate (owner: 1A)

A slanted plate slides in from the bar's upper right corner with the meter at about three times today's size: 190px wide
with a 40px meter on the Main board's layout, 92px with a 24px meter on the Phone board's. It is as tall as the bar's top
row (on a phone, as Back's row, above the tabs), opaque, with a neon slanted edge, over whatever stands at the bar's end. It takes no press: one on a tab under it reaches the tab.
With motion off it is there at once, and its meter stands still.

Weighed: a light along the bar's whole foot (easy to miss, since the bar already has a lit seam) and a larger icon with no
plate (still a small mark in a wide bar).

### 2.2 The corner runs on every move (owner: yes)

It runs for every move made from a glass page, whatever was pressed: a tab, a link in the words, a button, Back, Esc, the
browser's own Back. Today's rule, by which a control "claims" its wait and the corner stays dark, goes, and
`engine/ui/glass/claims.tsx` goes with it. A page with no menu bar (a settlement's summary) shows the plate at the
window's corner.

A re-read of the screen that is already shown is not a move. It shows no plate and says nothing.

### 2.3 Links, tabs, cards and rows (owner: 3A)

The light is painted as the link's own background, so it adds no element to the line and no width. A link that wraps runs
its light along each line in turn. A tab, a card or a row has a light along its foot instead, laid over it. With motion
off, both are a solid bright line, 3px thick.

The form is not a choice at the site. A link that is laid out inline gets the first and any other link the second, read
from the link itself when the wait shows. So a plain router link on a glass screen is right with nothing added to it.

### 2.4 The orbs (owner: 4A)

The six orbs rise in a wave, one after another, and brighten as they do. How full each is never changes, so the wave
cannot be read as Aura moving. The figure and the estimate stand still and stay readable. With motion off, the orbs stand
still and a line is lit along the foot of the tab they sit on.

The rest of the HUD: Alerts and Menu swap their icon and word for the meter. The avatar keeps its dimmed face with the
meter over it, since a face has room. The account menu's rows are rows.

### 2.5 Timing (owner: yes)

- **Nothing for the first 0.15 seconds.** Most prefetched moves land inside it.
- **Once shown, the corner stays for 0.4 seconds at least**, so it never blinks. It does so over the new screen: **the
  screen is never held back**.
- A control's own mark goes the moment its wait ends.
- `aria-busy` and the guard against a second press start with the press, not with the picture.

These are lengths of the clock. The motion setting does not change them.

### 2.6 Part of a screen reading by itself (owner: 6A)

The meter stands in the middle of a space held at about the height its words will take. The words ("Loading the trophies.")
are for a screen reader only. If the read fails, the space holds the screen's own sentence and Try again. Try again is a
button and waits as one, and focus stays with it.

One place keeps its visible words: the moment plate ("Loading the moment…", `MomentPlate.tsx`). It is a caption over a
picture already on show, beside controls that work, and its laid tests hold those words.

### 2.7 Several at once

One move is out at a time, since the router holds one, so there is one plate. A new press moves the mark to the new
control and the plate stays up without starting over. Waits that are independent each show their own. A group of buttons
that share one write (Award, Grant, Reverse) shows the meter on the one pressed. The others are **held**: they keep their
look and their focus, and a press does nothing.

### 2.8 When it fails

The control returns to rest with focus on it, and the screen's own sentence says what happened. A move that fails lands on
the failure screen, which counts as a new screen: it starts at its top with focus on it (#438). So does the screen that
Try again brings. A Try again that fails again says so and keeps focus.

An overlay's read ends after 20 seconds as a page's does (#372 F2).

### 2.9 What a screen reader hears

"Loading" when the plate shows, then "Screen loaded" when the screen lands. A move that lands inside 0.15 seconds says
only the second. A button in wait is `aria-busy`. The drawings are hidden from it.

## 3. What makes the wrong one hard to build

- `engine/ui/wait.ts` holds the two lengths of time and the one hook that applies them.
- The router's `Link` marks itself. No screen asks which link is waiting.
- Three small files in `engine/ui/glass/` hold the parts: the foot's light (`WaitLine.tsx`), the reading space
  (`Reading.tsx`), and `press.tsx`, with the swap and `usePress`, which gives a group of buttons their `busy` and `held`. No glass file outside the shared parts draws the meter.
- `tools/check-waits.mjs` fails the build on a meter drawn outside the shared parts, a button `disabled` by a wait, a
  hand-written `aria-busy`, or a "Loading…" sentence on the glass. Its self-test drives each red.

**Can a check hold the rules?** Those four, yes, since each is something in the source. It cannot see a press that shows
nothing, because nothing is there to find. That stays with the reviewers, and the shared parts leave less of it to miss.

A card that draws its own loader (Tag Up's send, for one) keeps it: that is the card's joke, on the card's surface. The
check names each as an exception with its reason.

## 4. Carried in, and left

**From #372:** F2 (no time limit), F6 (a silent re-read shown as a load), the second press on Menu that starts the load
over, Escape taken from a text field, and the thread picker with no wait. F1 and the HUD's widening are already fixed.
**From #438:** all of it.

**Left open in #372**, since none is about showing a wait: F3 (a SQL test's coverage), F4 (the fake's extra data), F7 and
the Lens's old visit story (stale data after the wait), the estimate's Acts read twice and `season_page`'s unused reads
(cost), the queue page failing with `boards()`, the test files' numbers, `setOlder`'s batching and the `loadOut` refs. The
issue stays open for them.

## 5. The flag, and the cuts

The plan lands in twelve PRs. The flag `glass-loading` covers the new look and its timing (Tasks 1 to 5), so a deployed
instance never has the plate beside the old link loader. While it is dark the old drawings stand. Tasks 6 to 11 each fix
what players already reach, and each is complete alone in the look that is live when it lands: a button that kept no
focus keeps it, a failure told as "none yet" says it failed. No cut parts a state from its way out.

## 6. The rules of the repository

- **Ways out.** No new state. Every wait ends by landing, by failing after 20 seconds at most where it is a read, or by
  Escape or another press. The held buttons end with the press that holds them.
- **Private facts.** Every wait is timed from the player's own press on their own screen, and the lengths are constants.
  No request, payload or event is added. How long an answer takes is as it was.
- **Scale.** Only the pressed link redraws. The mark is an attribute on it, and a page of a thousand links has one hook
  each that does nothing at rest, as it does today.
- **Accessibility.** Section 2.9; no control loses focus by waiting; each form has a still version, for the reader who
  turned motion off.
- **The log and the fiction.** Nothing here speaks in character.

## 7. Files shared with other work

- **The landscape phone** (`docs/plans/2026-12-30-landscape-phone-plan.md`, merged). **This plan's build does not start
  before that plan's build has.** Both touch `engine/flags.ts`, `engine/ui/glass/shell.css`, `MenuBar.tsx`,
  `engine/ui/frame/Hud.tsx`, `frame.css`, `AccountMenu.tsx`, `engine/ui/cards/Lens.tsx`, `lens.css`, `Hand.tsx` and
  `engine/ui/glass/Overlay.tsx`. Its glass is always the Phone board's, so the plate there is the small one, over a bar of
  one row. Its orbs stand in two rows of three, and the wave runs through both in reading order.
- **The alert icons** (branch `claude/design-alert-icons`). Both touch `engine/ui/alerts/Toasts.tsx`, where this plan adds
  one provider around the list, and `engine/ui/alerts/Alerts.tsx`, where it changes Unfollow and Show older. Neither
  touches an icon, so either can go first.
