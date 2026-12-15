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
- `bench.js`: the entrances and the sound. `bench.css`: the bench's own bar.
- `sounds/`: nine of the interface set's files as #1725 builds them (`instances/divided-world/ui/sounds/glass/` on its
  branch at the time of writing): the five captured tabs' notes and the screen's pane, Smooth and Snappy, left and
  right. Copied, not re-synthesized, so the bench plays what the build plays.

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
- **A change of tab only.** The crossing from the board into the menu is not in it.

## The bar

- **Entrance.** *Today* replays what `engine/ui/glass/motion.ts` and `engine/ui/glass/enter.ts` do now, from the
  feels' tokens in `engine/ui/glass/motion-tokens.ts`: the whole screen fades in over 420ms on Smooth, and its head and
  rows follow 30ms apart, the step shortened so the last row starts within those 420ms. *Staged* is the proposal.
- **Motion.** Smooth, Snappy and Off. Staged on Snappy is the same beats at half the time, as the event band scales
  its own. Off draws the screen at rest at once.
- **Speed.** Slows the playback to a half or a quarter, to read the beats.
- **Sound.** *Built set* plays what #1725's build plays on a change of tab: the tab's note at the press (`tab.major`,
  its step the tab's place in the bar) and the screen's pane as the screen arrives (`pane.screen`, by feel and side).
  *Set + fill* adds the fill below. A browser plays nothing before a press or a key, so the entrance the page opens
  with is silent. Replay sounds the pane without a tab's note. With motion Off there is a tab's note and nothing else,
  as the glass sounds' design has it.
- **Fill.** The fill's voice: Type, Data or Relay.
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

## The fill

The owner, hearing the idea of the built set over this motion (2026-12-15): "the existing 'heavy glass pane rushing
through air' works, but text is still filling in for the last 1s or so - could use some subtle computery terminal
noises or similar as those last few elements fill in".

Measured, that is right: the pane's Smooth file is 0.69s long and is under -40 dBFS by half a second, and the staged
entrance comes to rest at 1.7 to 1.9s. The fill covers the rest. It is this bench's own, synthesized in the page, and
no file of it exists.

- **It follows the entrance's own beats.** Each part that is text or a small control arriving (a fade, a wipe, a tag's
  slam, a pip or an orb set down) is a beat; the big panes (open, part, rise) are the pane's sound and make none. So
  the fill is exactly as long as the entrance, thins out as the screen does, and a screen with little on it says
  little: 15 beats on Settings, 35 on the Vending Machine.
- **It stays under the pane.** Silent for the first 250ms and at its full level from 700ms. Two beats of a kind closer
  than 34ms are one, so a row's five cells are a flurry and not five ticks.
- **It is quiet.** Its peaks are 15 to 25 dB under the pane's (-6 dBFS) and about 10 under a tab's note (-14.5).
- **Three kinds of beat**, so a voice can tell them apart: text, a tag landing (lower, a little heavier), and a counted
  thing (pips and orbs, which climb the set's own pentatonic scale).
- **Three voices to choose between.** *Type*: a terminal printing, a dry tick of bright noise. *Data*: a readout, a very
  short square blip on the set's scale, three octaves up, wandering a step at a time. *Relay*: a machine counting, a
  soft tock on two pitches turn about; the loudest of the three.
- **Pressing another tab cuts it**, with the entrance, in 40ms.

Not settled here: whether a fill would be one file per screen (it cannot follow a screen's own rows), or a few short
tick files the engine schedules against an entrance's beats, as the bench does; which bus and caption (the set's
other press-caused cues are incidental and uncaptioned); and how it sits with the speed setting, where the bench
stretches the fill's timing and leaves the files at their own speed.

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
5. **The fill.** Whether it earns its place, which voice, and how loud. The owner has not heard it at the time of
   writing.
6. **The crossing from the board, the phone's layout, and the screens not captured (Alerts, Guide, Updates,
   the Trading Post, News) are not in the bench.

## Making it again

```
npx vite build web --mode e2e && npx vite preview web --port 4173 --strictPort
node docs/research/2026-12-15-glass-entrances/capture.cjs /tmp/glass-entrances
node docs/research/2026-12-15-glass-entrances/build.mjs /tmp/glass-entrances
```
