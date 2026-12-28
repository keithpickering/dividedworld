Record, written 2026-12-18.

# The hand's finder: design

## 1. The ask

The owner, 2026-12-18: "Let's design some more useful card filtering in the hand - my test instance gives me many of
each card, and it's very unwieldy in practice. The general layout is good but we need better filtering. The Cards tab in
the Guide, built recently, provides good reference. In practice, what we really want when *playing* a card is the
ability to filter by the type (move/gimmick/reversal) or the flavor, or (on desktop) to start typing a card name and
have the hand filter down automatically: Open hand, start typing, floating input shows up with my text, hand filters as
I type."

This takes up #1852 ("The hand could take the card browser's search and filters"), filed when the card browser was
designed (`docs/plans/2026-12-17-card-browser-design.md`, section 3.6).

What stands today, read on 2026-12-18:

- The desktop hand (`engine/ui/cards/Hand.tsx`, Main board) shows one card for each kind held with its count, grouped
  Moves, Reversals, Gimmicks, then the rest (`handOrder`, `engine/ui/cards/arc.ts`), on an arc of up to four rows
  (`arcSlots`). With many kinds held, the rows crowd to `ARC_FLOOR` and below. The copies were never the trouble; the
  number of kinds is.
- The phone sheet holds the same cards on one swipe row.
- The card browser's finder (`engine/ui/cards/finder.ts`, `findCards`) searches a card's name first, then its flavor,
  type, rarity and words, case-blind and punctuation-blind, and narrows by flavor, type, rarity, on sale and print.
  Its chips (`Chip`, `Group`) are private to `engine/ui/guide/CardBrowser.tsx`.
- Typing while the hand is open does nothing.

## 2. Decisions

Each was put to the owner with its alternatives on 2026-12-18. The first option listed is the one chosen.

### 2.1 What a filter does to the cards it leaves out (decided: they leave, the arc re-lays)

The cards that do not match leave the hand, and the arc lays out again with the matches alone, so five matches stand
as a small hand stands: big and spread. The keys move among the matches only.

Weighed: dimming the cards that do not match in place (nothing moves, but a crowded arc stays crowded); pulling the
matches to the front row and sinking the rest (a second layout to keep).

### 2.2 Narrowing by Type and Flavor (decided: chips in a strip above the arc)

A slim glass strip floats above the arc's top row on the Main board, holding two groups of toggle chips: **Type** (the
instance's words for each way of playing a card the hand holds: Move, Reversal, Gimmick, ...) and **Flavor** (Sweet,
Salty, Pepperoni). Within a group, chips widen (any of them); across the groups, they narrow (both), as the browser's
do. The typed search's box floats in the same strip (2.3), so narrowing the hand is one place.

Weighed: typing alone, since the finder already matches "salty" and "reversal" (nothing to click, so it doesn't work
with a mouse and is hard to discover); chips on the HUD's bar (the bar is full, and the chips would sit far from the
cards).

On the phone sheet the same chips stand in a row under the sheet's heading, and there is no search box: a phone's
keyboard would cover half the sheet, and a narrowed swipe row is already quick (decided: chips only).

### 2.3 Typing to find a card, on the desktop (decided: the first key opens a real search box)

With the hand open on the Main board and the focus in it, a printable key opens a search box floating in the strip,
holding that key's character and focused, and the hand narrows as the player types. A real search field, so a screen
reader hears an ordinary one and the text edits as text does.

- Left and Right move the caret. Down, or Enter, goes to the first card whose name matches, else the first card shown.
  Enter while exactly one card is shown presses it (arms it), as a press on the card does.
- Escape clears the text, closes the box and puts the focus on the first card shown; the hand stays open. The next
  Escape is the hand's, as today (`Hud.tsx`'s board Escape).
- Space never opens the box: on a card it presses the card.
- A **Find** button (a magnifier, named "Find a card") stands at the strip's end and opens the same box empty. Typing
  stays the quick way in; the button lets a mouse player find the search and gives a screen-reader user, whose keys
  their reader may take, a way to it (decided: yes, a Find button).

Weighed: keeping the focus on the cards and feeding keystrokes to a box that only shows them, like a file manager's
type-ahead (quick, but clumsy for a reader and for editing the text).

The search is the finder's: every word typed, case-blind and punctuation-blind, against the card's name, flavor, type,
rarity and words (decided: names, then rules text). The matches keep the hand's order, so a card stays in its group
while the player types; only Down and Enter favor a name match (decided: the hand's order). Weighed: names-first order,
as the browser shows it (the grouping breaks while typing).

### 2.4 What the hand remembers (decided: the chips stay, the text clears)

The chips stay as the player left them while the page is open: the HUD keeps the Hand mounted while its drawer is
hidden, so they live in the Hand's own state, never in the address or in Settings. "I play Moves" is a mood that lasts.
The typed text clears when the hand closes, since it was aimed at one card, and arming a card closes the hand. A
reload shows the whole hand.

Weighed: everything clearing at each opening (the chips picked again each time); everything staying (a stale search
greets the next opening).

### 2.5 The cards a filter never hides

- **The armed card** stands in the hand whatever the filter, marked as today, so what is about to be played can always
  be seen and put back (decided).
- **Sealed packs** have no type or flavor: any chip on, or any text, sets them aside, and the strip's count says so
  ("1 sealed pack hidden"). They return when the filter clears (decided).

### 2.6 The smaller calls (decided together)

1. The strip's place is set by the whole hand's rows, not the filtered arc's, so a chip pressed does not jump out from
   under the pointer as the arc re-lays.
2. A group draws only the values the hand holds, and a group with fewer than two values is not drawn: one chip that
   narrows nothing is noise. With neither group drawn, the phone's row is not drawn, and the desktop strip holds only
   Find.
3. A chip whose value the hand no longer holds, or whose group is no longer drawn, drops out of the filter. Playing the
   last Sweet card while Sweet is on shows the whole hand rather than none of it.
4. A filter that matches nothing says "No card in your hand matches." with a **Show every card** button, which clears
   the chips and the text and puts the focus on the first card.
5. On the desktop the Tab order is the strip, then the cards, wrapping through both: Tab from the last card goes to the
   strip's first control, and Tab from the strip's last control to the first card (today Tab from the last card wraps to
   the first). On the phone, Tab is the dialog's as today, and the chips are in it.
6. Space never opens the search (2.3).

While the hand is narrowed, the strip says how many cards are shown, as polite live text: "4 of 9 shown", and
"· 1 sealed pack hidden" where one is. With nothing narrowed it says nothing.

## 3. The rules

- **The layers.** All engine: `engine/ui/cards/` and `engine/ui/frame/Hud.tsx`. The chips' names are the instance's
  words for a card's flavor and type, which every face already carries (`CardFace.tag`, `CardFace.kind`). No instance
  file changes.
- **The masks.** Nothing is sent and nothing is read that was not read before: the filter runs over the player's own
  hand, in their own browser. No request, Realtime event or timing changes.
- **Ways out.** The filter is a view of the player's own hand, and every narrowing names its way back: a chip pressed
  again, Escape in the box, Show every card when nothing matches, a chip dropped when the hand no longer holds its value
  (2.6, item 3), and a reload. The armed card is never hidden, so a player can always put it back.
- **A busy instance.** The cost grows with the kinds a player holds, which the instance's cards bound (a few hundred at
  most): one pass over that list for each keystroke or chip, as the browser's finder does. No request is added.
- **Accessibility.** The chips are toggle buttons (`aria-pressed`) in labelled groups, as the browser's. The search box
  is a labelled search field ("Find a card in your hand"). The count is polite live text. The keyboard reaches
  everything a pointer does (2.3, 2.6 item 5). Nothing here is a game obstacle, so the forum's standards hold as they do
  for the rest of the hand.
- **The screen.** The glass, the hand's own world (`docs/plans/2026-10-29-two-worlds-design.md`). The strip is a glass
  pane with the glass's buttons, sized like the browser's finder.
- **Copy.** Every word is the glass's plain one: "Type", "Flavor", "Find a card", "Find a card in your hand", "4 of 9
  shown", "1 sealed pack hidden", "No card in your hand matches.", "Show every card". None is Gabe's.

## 4. Open

- None. An onboarding tip that points at typing to find a card was not asked for; the Find button stands in for it.
