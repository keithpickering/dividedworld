Record, written 2026-12-19.

# The Hand's sounds: design

The owner, 2026-12-19:

> It uses the modal open/close noise right now, which works - I think we should use the pause menu's sounds for filling
> in the smaller elements of a page to make the cards fanning out sound more like an audible action. This applies for
> sure on desktop, possibly mobile too
>
> We could use a special "card armed" sound, and having one for each flavor sounds like a good idea. Disarming can
> probably use an existing dismiss/cancel sound if we've got one.

The bench is `docs/research/2026-12-19-hand-sounds/bench.html`. The owner on it:

> Bench is good in its default state, we can move forward with that. I will say that disarming a card by pressing it
> again doesn't currently work like this, but I would prefer if it did. Currently the only way I can find to disarm a
> car in prod on desktop is to press Esc.

The plan is `docs/plans/2026-12-19-hand-sounds-plan.md`. This takes up decision 7 of
`docs/plans/2026-12-16-pane-sounds-design.md` in part: the deal and the arming are here, and flicking through the cards
is still its own design.

## 0. What is there today

- The Hand sounds `pane.open` and `pane.close` from its open state (`engine/ui/frame/Hud.tsx`). The cards deal and
  gather under them in silence, each `stagger` after the one before (30ms on Smooth, 24 on Snappy, less in a hand big
  enough to meet the cap of one `screen` time).
- The pause menu's fills are `fill.text`, `fill.set` and `fill.count` (`engine/ui/glass/cues.ts`, `FILL_CUES`), played
  by `useFill` on the timers of `playFills` (`engine/ui/glass/fills.ts`).
- Arming a card and putting it back sound nothing.
- **Why a second press does not put a card back on the desktop.** Arming closes the hand. What stays in sight is the
  peek, the armed card's top 90px over the hand button, and it is a picture: `aria-hidden`, with `pointer-events: none`
  (`frame.css`, `.kb-hand-peek-card`). A press on it falls through to the page. The hand opened again does put the card
  back when the armed card is pressed (checked in Chromium on 2026-12-19, motion on and reduced), but nothing says so,
  and the card in plain sight does nothing. The phone has no peek, and its hand button reads "Armed · Whoops!" and puts
  the card back on a press.

## 1. What is decided

1. **The deal ticks.** A `fill.text` tick for each card as it leaves the hand button, under the pane's opening. The
   owner's, over the tag's tap, the counter's climbing notes and a tick ending in a tap.
2. **The gather ticks too**, the same ticks on the same beats as the cards go back, under the pane's closing. The
   owner's: the bench's default.
3. **On both boards.** The phone deals only the cards in view, about six, so it ticks about six times. The owner's:
   "possibly mobile too", then the bench, which plays both.
4. **At the level a fill has at its loudest** (a gain of 1), which is the bench's. Never two ticks closer than 24ms, so
   a hand of sixty kinds ticks for some of its cards, at most 18 in a deal, and an ordinary hand ticks for every card.
5. **With motion off or reduced there are no ticks**, since the cards are then there at once and nothing is dealt. The
   pane's sub is heard as today.
6. **A card arms in its flavor**: the bench's A, the opening of the chord that flavor's landing plays, so arming starts
   the chord and playing the card finishes it, as a reaction's press and landing do. Sweet is glass (D, A, C♯), salty
   is steel (D, then the flat fifth), pepperoni is steel under glass (D, then the fourth and the seventh). The owner's, over B (a latch cocked
   with the whole chord at once) and C (the throw's air with two notes swelling in).
7. **Putting a card back is the reaction's undo**, two falling notes and falling air: the same gesture, taking back a
   thing held. The owner's, over the picker's close (far too quiet) and a toggle's off.
8. **Two cues**, `card.arm`, which varies by flavor, and `card.disarm`. Both are in the hand voice, so each takes over
   from the press that caused it, and the pane's closing layers under the arming. Neither is captioned: each answers
   the player's own press. They are in the one table, `GLASS_CUES`; a table of their own would spare an amendment and
   was left for the reason the pane's was.
9. **They sound where the armed card changes by the player's choice**, in the one place every path passes
   (`engine/ui/cards/play.tsx`, `apply`): a card in the hand, the peek, the phone's hand button, Esc, and Leave on a
   compose that held work. Arming another card while one is armed is one arming. A card that is played sounds nothing here: its
   landing is its sound. Signing out or changing account sounds nothing.
10. **The peek is a button.** Pressing it puts the card back, the hand stays closed, and the keyboard goes to the hand
    button. Its name is the phone's hand button's, "Armed · Whoops!, press to put it back". Under the pointer or the
    keyboard's focus its tag reads "Put it back" in place of "Armed · pick a post", so the way out is said where it is.
    While a card is being played on a post the tag and the name say Playing, and a press asks first when work is held,
    as the phone's button does. The owner asked for the press; the tag's words are this design's.
11. **A double press does not arm and put back in one go.** The rightmost card of the arc stands where the peek will, so
    the second press of a double click would land on the peek. The peek ignores the later presses of a multiple click.
12. **The status line says both ways out** on the Main board: "or press the armed card or Esc to put it back."

## 2. The rules this touches

- **KayfaBB never knows which instance it runs.** The engine holds the cue names, the variant (a card's `alignment`, an
  engine word) and where they are asked for. The three files, the undo's reuse and the level are Divided World's,
  through `InstanceUi.glassSounds` and `InstanceUi.sounds`. An instance that names nothing has a silent hand.
- **A response never proves a private fact.** Nothing is sent, and every sound is local to the player who pressed. What
  a player holds was theirs to see already.
- **No player is ever stuck.** No state is added, and an armed card gains a way out on the screen where it shows.
- **An accessible path costs what the obstacle costs.** The peek joins the tab order just before the HUD, with a name
  and a visible focus ring. No sound carries anything the screen does not show.
- **Weigh a design at the scale of a busy instance.** The ticks are bounded by the deal's own cap, whatever the hand
  holds. Eight files are fetched ahead, once, only while Interface sounds are on.

## 3. Other people's tests

Two laid tests hold `GLASS_CUES` to exactly twenty-six names: `engine/ui/glass/cues.acceptance.test.ts` and
`engine/ui/glass/cues.pane.acceptance.test.ts`. PR 1 amends both to hold the first twenty-six, in order, with no two
of the whole table alike, so the next cue added needs no amendment. PR 1 waits on the owner for it. The peek's own
tests (`engine/ui/frame/hand-modal.test.tsx`, `e2e/hand-arc.spec.ts`) are ordinary tests, and PR 3 changes the ones
that say it takes no press.

## 4. Open

- **Flicking through the cards** (a card coming under the pointer, or to the phone's middle) still waits for its own
  design.
- **The finder** (the hand's filter, its own plan) lays the arc out again as it filters. Nothing here sounds then.
- **The level** of the arming against the game's own sounds, on the owner's speakers: by ear, in the app.
