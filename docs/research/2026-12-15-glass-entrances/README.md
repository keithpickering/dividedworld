# Pause menu entrances: a bench

Record, written 2026-12-15. A mockup for the owner, not a change to the engine, and not yet a design: it is what the
design session for glass-wide motion (#1722) can start from.

The owner's ask: the event band's plan (`docs/plans/2026-12-14-event-band-design.md`, #1723) gives a reveal and a Turn
a staged entrance, and the pause menu's pages "currently animate very quickly on the slow/smooth setting and don't
really give individual page elements room to enter at their own pace", so mock up similar animation on those pages,
matching "the real look of the current screens".

## What is here

- `pause-menu.html`: the bench, one file with nothing to fetch. Open it in a browser.
- `capture.cjs`: takes the snapshot the bench is made of, from the app as it is built (the in-memory backend, no
  database).
- `build.mjs`: packs the snapshot, the glass's fonts, `bench.css` and `bench.js` into `pause-menu.html`.
- `bench.js`: the entrances. `bench.css`: the bench's own bar.

## How real the screens are

They are the app's own markup and style rules, not a redrawing. `capture.cjs` opens the built app at 1440 by 900 on the
Log board's moment of the boards' fixture, moves through the menu (My log, My characters, Season, Market, Settings),
and keeps each page's markup at rest and the style rules that match it, as written. Compared at rest against the app's
own screenshot, each bench screen differs in under 1% of its pixels (the pointer's hover light and antialiasing).

What is not real:

- **The haze is a still.** The app's haze loops; the bench shows one frame of it, cross-faded between screens.
- **One size.** The Main board's layout at 1440, scaled to the window. The phone's layout is not captured.
- **Only the menu's tabs work**, and only the five captured. Alerts, Guide and Updates do nothing; nor do a screen's
  own controls.
- **No sound.** The interface sounds of #1722 are not in it.
- **A change of tab only.** The crossing from the board into the menu is not in it.

## The bar

- **Entrance.** *Today* replays what `engine/ui/glass/motion.ts` and `engine/ui/glass/enter.ts` do now, from the
  feels' tokens in `engine/ui/glass/motion-tokens.ts`: the whole screen fades in over 420ms on Smooth, and its head and
  rows follow 30ms apart, the step shortened so the last row starts within those 420ms. *Staged* is the proposal.
- **Motion.** Smooth, Snappy and Off. Staged on Snappy is the same beats at half the time, as the event band scales
  its own. Off draws the screen at rest at once.
- **Speed.** Slows the playback to a half or a quarter, to read the beats.
- **Replay**, and the time the entrance takes to come to rest. Keys: `r` replays, `t` switches Today and Staged, `1` to
  `5` choose a screen.

## What Staged does

Every part arrives on a beat of its own, by a move named in the event band's vocabulary (its design, section 6): open
from the seam, wipe, rise from a mask, slam, punch, glint, flare, with a plain fade for body text. The menu bar stays
where it is. The old screen leaves in 200ms and the new one's parts begin 60ms in, so nothing waits on the exit.

| Screen | The beats, on Smooth | At rest |
| --- | --- | --- |
| Every page head | the slab wipes in along the slant; the title rises out of its mask; the lead fades in from the right; the count strip slams in; a head's tabs wipe in one after another and the chosen one's bar is drawn | about 1s |
| My characters | the cards are dealt 120ms apart, each one unrolling, then its portrait wiping, its name rising, its class tag slamming with a glint, its rank and Turn line last; the panel unrolls beside them, its name rises, and its facts land a row at a time, label then value, the pips set down one by one | 1.8s |
| Season, Rankings | the settled line, the lead, then the board unrolls; the column heads drop in; the rows follow 70ms apart, each cell left to right, a Yours or class tag slamming in after its row, the standing flaring once | 1.9s |
| My log | the lead, the column heads, then the rows 65ms apart, cell by cell, the Aura figure flaring once; Show posts wipes in | 1.7s |
| Market, the Vending Machine | the strip unrolls from the menu bar; the title rises; the wallet unrolls and its orbs are set down one by one; the cabinet unrolls, the sign catches (one dip, not a flicker), the shelves light a row at a time, the price tags wipe, then the readout, the Aura slot, Buy and Your hand slam in | 1.7s |
| Settings | the rail's sections wipe in 55ms apart; the pane unrolls, its title rises; each setting lands in turn: its name, its choices wiping in one after another, the chosen one's bar drawn, then its sentence | 1.7s |

The first words of a screen (its title) start rising within 0.2s on every screen.

## What every move keeps

These hold in the bench because the engine will have to hold them:

- **Nothing waits on an entrance.** Every part is in the page and pressable from the first frame; a move only hides it
  until its beat. A press on another tab cuts the entrance short and starts the next.
- **Nothing is left on at rest.** Each animation holds its first frame until its beat and ends on the element's own
  resting style, so a finished entrance leaves no clip, filter or transform (the event band's design, section 6;
  `motion.ts` says why a filter may not stay). After each entrance the bench was checked to hold no animation and no
  helper element, and to match the resting screenshot.
- **A move never replaces a control's slant.** It moves with `translate`, `scale` and `rotate`, which compose with the
  skew a glass control wears.
- **Only what is in the window enters**, as `enter.ts` already does: a row below the fold is drawn plainly.
- **No blur on the parts.** Today's Smooth blurs each entrant; Staged has many more of them, so it clips and fades.
  A pane's face blurs what is behind it, and a clip on the pane itself keeps that, where a fading parent would end it.
- **The log's figures do not count up.** A figure that rolls toward its value shows untrue numbers on the way, and the
  log never does; the figures here only arrive.
- **No more than one dip of the sign**, well under three flashes in a second.

## Open, for the owner and the design session

1. **How long.** Staged comes to rest in 1.7 to 1.9s on Smooth against 0.4 to 0.8s today. Is that the right weight for
   a menu a player moves through often, given that it never blocks a press?
2. **Every visit, or the first.** The bench plays the full entrance on every change of tab. The other choice is the
   full entrance the first time a tab is seen after the menu opens, and a brief one when the player comes back to it.
3. **Snappy.** Half the time, the same beats (as the event band does), or fewer beats.
4. **Which beats stay.** Each is separable: the dealt cards, the tags' slam and glint, the pips, the orbs, the
   machine powering up, the figures' flare.
5. **Sound**, the crossing from the board, the phone's layout, and the screens not captured (Alerts, Guide, Updates,
   the Trading Post, News) are not in the bench.

## Making it again

```
npx vite build web --mode e2e && npx vite preview web --port 4173 --strictPort
node docs/research/2026-12-15-glass-entrances/capture.cjs /tmp/glass-entrances
node docs/research/2026-12-15-glass-entrances/build.mjs /tmp/glass-entrances
```
