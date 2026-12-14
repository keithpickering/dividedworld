# Glass interface sounds: a bench

Record, written 2026-12-14.

A prototype for #1722, asked for by the owner on 2026-12-14: "run with this concept to prototype some interface noises
for glass elements, most notably reactions (initial press, countdown, final commit) but potentially others - subtle
glassy/gamelike noises for navigating between pause menu screens, opening modals, clicking buttons, etc." The concept
is the event band's sounds (its design's section 7, and its bench `hype-card.html`, both in PR #1723).

`bench.html` opens in a browser by itself. It holds no engine code and imports nothing. Every sound is synthesized in
the page with the Web Audio API from the band's four voices, made small: a struck plate (a ping), one half of the latch
(a click), air, and the sub as a short thump. Its mock controls copy the real ones only in their timing: a reaction's
five-second grace, its undo by a second press, and the stamp's impact 32% into a 720ms beat.

## What it lets the owner choose between

- **Material**: glass (a pane's partials, 1, 2.32, 4.25, 6.63, 9.38, all sines), steel (the band's plate, 1, 2.76, 5.4,
  8.93, 13.34), or chime (a soft bar with near-harmonic partials).
- **Countdown**: a tick for each of the last three seconds, a tick every second, one rising charge under the whole
  grace, or silence.
- **Pitch follows position and quadrant**: each menu tab, stepper value and reaction quadrant takes its own note of one
  scale (D major pentatonic), or every cue of a kind sounds the same note.
- **Hover ticks**, off unless selected.
- **Room** and **Volume**.

## The cues

Twenty-six, named in the bench's table with when each plays and how it is made: nine for reactions and the picker
(press, tick, charge, undo, land, refused, spent, picker open and close), five for the menu (open, back, tab,
sub-strip, hover), three for a dialog, and nine for controls (three buttons, an unavailable control, a switch each way,
a step, a toast, a refusal).

## What it does not settle

Which bus each cue is on, how loud the set sits against the game's sounds, whether any cue needs a caption, what the
motion feels do to each, and which of these an instance names: those are the design session's (#1722). The bench was
checked for running without an error in Chromium; nobody has listened to it but the owner.
