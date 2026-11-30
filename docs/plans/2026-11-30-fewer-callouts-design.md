Record, written 2026-11-30.

# Fewer card callouts, and smaller ones

A design session with the owner, who opened it after meeting the first-time card callouts in play: they "over-tutorialize
and take away from the charm of seeing these effects the first time, especially since figuring out how to approach what
you've encountered is sort of the 'puzzle' and part of the charm." The plan that carries it out is
`docs/plans/2026-11-30-fewer-callouts-plan.md`. The owner asked for the design and the build in one session.

## 1. Where it starts

The first-time callout (`docs/plans/2026-10-31-marks-and-the-lens-design.md`, section 5) is a glass bubble off the
first mark of a card kind a reader has not met, saying the card's name and its `CardUi.hint`. Onboarding
(`docs/plans/2026-11-02-onboarding-design.md`, section 7) folded the callouts into the tips and set the guideline
"what play can show, play teaches; a tip appears only where the screen cannot explain itself", but every card that had
a hint kept it. Many of those hints spell out how to get through an obstacle the screen already shows: "Drag across the
ink to scrub it off your screen", "Press the curtain to see the post". That solves the puzzle before the player meets it.

## 2. Which cards keep a callout

**Decided** (the owner chose the proposed split, trimming Laugh Track): a card keeps its hint only where its rule is
hidden from the screen. A card whose effect shows the player what to do, or that speaks for itself, gives no hint.
Every card still explains itself in the Lens, whose `describe` says what it does and how it ends, so nobody is left
stuck (CLAUDE.md, "No player is ever stuck").

- **No hint:** AdFlock, Autocorrect, Below the Fold, Console Slog, Graffiti, Heads Will Roll, Hot Box, It's Curtains,
  Tune It Out, Whoops!, Feelin' Fab, Feelin' Glam, Steel Chair, This, Overreaction.
- **Hint kept:** Blind Study, Whodunnit, Jimmy Wails, Line Cutter, Mooch, Toll, Off Day, Tattle-Tale, Happy Heart, Super
  Happy Heart, Ultra Happy Heart, Present For You, Take the Fall, Time Machine.
- **Laugh Track, trimmed** to what the screen cannot show: "A Laugh Track. Turn on Game sounds in Settings to hear it."
  Pointing at a word to hear the audience is the puzzle.

From now on, a card's hint is for a rule the screen cannot show. `CardUi.hint`'s doc comment says so, so a new card
starts from the guideline.

Weighed: cut every card callout and keep only the Lens line (the hidden rules, such as a Mooch paying its caster or the
totals of a Blind Study, would then be learned only by opening the Lens, which a player has no reason to do on a post
that looks ordinary).

## 3. The Lens line goes on the first mark ever

**Decided** (the owner chose A): the first card mark a player ever sees gets a bubble, whatever the card. A card with no
hint shows its name and the existing `first-card` line alone ("Press a card's mark to open the Lens. It says what the
card is doing to the post and how it ends."). It tells the player where help is without solving anything. A card with a
hint carries the line under its hint, as now.

- It shows once per account: it is the `first-card` tip, noted seen when it shows, as now.
- It leaves the card unmet. Met kinds (`Preferences.cardsMet`) stay the record of hinted cards' bubbles. A card with no
  hint still spends none of the account's 64.
- Got it ends it. Opening the Lens from the mark it hangs from also ends it, since that is the lesson.
- A card back (face down) is a mark that opens the Lens, so it can carry the line too.

Weighed: today's behavior, where the line waits for the first hinted card (a player who met Whoops! first would have
to find the mark alone), and dropping the line (the mark is the one move that explains every effect, and nothing on the
screen says it is pressable).

## 4. Smaller

**Decided** (the owner chose post-sized): the bubble's text was the glass's 20px label step and its name 21px, larger
than the 15px post it sits on, so on a phone it filled much of a post. Its text is now the post's own body size
(`--kb-size-body`, 15px) and its name the glass's phone body step (`--kb-glass-size-phone-body`, 17px), on every screen,
with the panel's padding tightened to match. Got it keeps its 24px minimum target.

Weighed: the glass's phone steps everywhere (16 and 17px, a smaller drop) and smaller on phones only (the desktop bubble
is just as loud over a post).

## 5. The rules it touches

- **Ways out:** the Lens-only bubble ends on Got it, on opening the Lens from its mark, or on Skip all tips. Settings ›
  Accessibility › Tips brings it back with Show tips again, as every tip.
- **The masks:** nothing new leaves the player's screen. The trigger is a mark on their own screen, and what was seen is
  the `first-card` key already on their own account row.
- **The layers:** the Lens-only bubble and the sizes are the engine's (`engine/ui/cards/Callout.tsx`,
  `engine/ui/cards/Marks.tsx`, `engine/ui/cards/marks.css`). Which cards give a hint is the instance's, through
  `CardUi.hint`, which stays optional. The `first-card` line is the instance's, through `ui.onboarding.tips`.
- **At a busy instance:** one bubble a page at most, chosen by the same store; registering a mark with no hint compares it
  with the chosen mark alone, as a hinted one does, and only while the account still has the line to carry.

## Open

Nothing.
