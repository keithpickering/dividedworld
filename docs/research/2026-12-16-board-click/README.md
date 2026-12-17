# The board's navigation click: a bench

Record, written 2026-12-16.

A prototype asked for by the owner on 2026-12-16: "Let's try to make a windows style click noise for navigation clicks
in the Board". The board draws as a Windows 95/98 window (`docs/plans/2026-12-10-window-titlebar-design.md`), and the
glass has its own sounds (`docs/plans/2026-12-14-glass-sounds-design.md`); the board's own navigation makes none.

`bench.html` opens in a browser by itself. It holds no engine code and imports nothing. Every click is synthesized in
the page, sample by sample, from a seeded burst of filtered noise (the contact) and a few damped partials (the plastic
it hits). None is a recording, and none copies any system's sound file: they are original ticks in the manner of a
late-nineties desktop.

## What it lets the owner choose between

- **The click**, six of them at first (three more after the first hearing, below): Tick (one dry tick), Click-clack (two ticks 38ms apart, the second higher and softer),
  Tack (the same two 16ms apart), Thock (lower, with a thump), Switch (a tick, a faint spring, and a seat 22ms later),
  and Follows the finger (down at the pointer's press, up at its release; 45ms apart from the keyboard).
- **Pitch**, 0.70 to 1.40.
- **Sound card**: clean, 22 kHz, or 11 kHz at eight bits.
- **When it plays**: at the press, or when the page arrives, with a mock load of 0 to 600ms to hear the difference.
- **Volume**.

The mock board plays the selected click on every link, Back, Forward, Home and page number. Reply and Quote are silent,
to show a press that is not navigation.

## What it does not settle

What counts as a navigation click on the real board (links in a post's own words, the toolbar, the address field, a
link that opens the glass), which bus and setting the click is under, whether it needs a caption, whether the browser's
own Back plays it, and how loud it sits against the game's sounds: those are the design session's. The bench was
checked for running without an error in Chromium; nobody has listened to it yet.

## The owner's first hearing, 2026-12-16

"Click clack is closest. Can we try something more like": a triangle or sine for the knock with a tiny burst of white
noise for the snap; a pitch envelope falling from 1.5 to 2 kHz down to 300 to 400 Hz over 5 to 10ms; an amplitude
envelope with no attack, a decay of 15 to 25ms and no sustain; a low-pass at 2.5 to 4 kHz with a slight resonance; and
a sample-rate reducer at 11,025 or 22,050 Hz at eight bits.

So the bench gained that recipe as a voice of its own, with a control for each of its numbers (wave, pitch from and to,
drop, decay, snap, filter, resonance), and three clicks made from it at the head of the table: Knock (once),
Knock-knock (as Click-clack: a second knock after the first, with its gap, pitch and level under controls) and Knock,
follows the finger. It opens at the middle of each range the owner gave: triangle, 1750 to 350 Hz in 7ms, a 20ms decay,
35% snap, 3200 Hz at Q 1.4, the second knock after 38ms at 1.35 times the pitch and 55% of the level. The sound card
gained 22 kHz at eight bits, which it now opens on. A line under the controls holds the numbers as they stand, to copy
back. The first six clicks are unchanged.

## The owner's second hearing, 2026-12-16

"Knock knock is good. I like these values: triangle; pitch 2000 to 640 Hz in 5ms; decay 8ms; snap 60%; filter 5100 Hz,
Q 1.7; second knock after 80ms at 1.65x pitch and 25% level; card 22 kHz, 8-bit; pitch 1.00".

The bench now opens on those. Two of them sat at the end of their sliders (the 8ms decay at its lowest, the 80ms gap at
its highest), so those two ranges were widened, to 3ms and to 160ms, in case the owner wanted to go past them.
