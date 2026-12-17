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

Twenty-seven, named in the bench's table with when each plays and how it is made: nine for reactions and the picker
(press, tick, charge, undo, land, refused, spent, picker open and close), five for the menu (open, back, tab,
sub-strip, hover), three for a dialog, and nine for controls (three buttons, an unavailable control, a switch each way,
a step, a toast, a refusal).

## What it does not settle

Which bus each cue is on, how loud the set sits against the game's sounds, whether any cue needs a caption, what the
motion feels do to each, and which of these an instance names: those are the design session's (#1722). The bench was
checked for running without an error in Chromium; nobody has listened to it but the owner.

## The owner's first hearing, 2026-12-14

"I'm happy with this pretty much as-is. Love the pentatonic scale. I do think Dialog open/close is a little too windows
XP - for this kind of 'entrance', both here and when switching between pause menu tabs, I think it would be appropriate
to include more 'whooshing' to give the panes some heft as they move through the air".

So the dialog lost its two rising notes and its two falling ones. An entrance is now a pane moving through the air: a
wide low band of noise for its body and a narrow high one for its edge, swelling to the moment it stops, where a thump
seats it. A dialog's is the heaviest and ends in the latch and one low D; leaving, it is loudest as it lets go. A menu
tab keeps its click and its pentatonic note at the press and gains a lighter pane that crosses the speakers from the
side the new screen comes from; the sub-strip's is lighter again.

## The owner's second hearing, 2026-12-14

"Dialog noise is very nice now. Menu tab whoosh could be deeper, heavier: the H1 for each screen is a massive glass
pane, there's a lot moving on the screen when changing between these tabs (more so than in the prototype, which only
shows a small filler H1) and it should feel heftier/deeper than the dialog".

The dialog is unchanged. A tab's pane is now the heaviest on the glass: the dialog's two bands of air tuned down by
0.55 (most of an octave), 0.34s long against the dialog's 0.26s, a third louder, with a sub swell from 48Hz to 66Hz
under it and a lower, longer thump where it seats. The bench's filler heading became a wide glass pane that travels
about a third of its width in 340ms, so what is heard has something of its size to go with.

## The owner's third hearing, 2026-12-14

"This is good. For 'open the menu' can we try something a bit less major chord-y? It feels a bit like a cheerful noise,
which works fine for dialog confirm but is a bit unfitting here. Maybe some kind of suspended chord could be cool, or
otherwise just something slightly less musical perhaps."

The first take struck D, A and D one after another, rising, and a rising arpeggio reads as cheer whatever its notes.
The bench now has a Menu open setting with three choices. Suspended, the default: D3, A3 and E4, fifths stacked an
octave below the first take, struck within 24ms of each other with their upper partials turned down; it has no third,
so it is neither major nor minor, and every note is still in the scale. Air and one low note: the D3 alone. The first
take, kept for comparison. Back to the board follows the same setting, softer and cut short.

## The owner's fourth hearing, 2026-12-14

"I like 'air and one low note'. Let's write up an implementation plan". Air and one low note is now the bench's default
Menu open, so the bench as it opens is the set the design builds: glass, ticks for the last three seconds, pitch
following position and quadrant, no hover ticks. The design is `docs/plans/2026-12-14-glass-sounds-design.md`.

## Built, 2026-12-15

The plan was built (PR #1725): the sounds live in `instances/divided-world/ui/sounds/glass/`, made by `make.mjs` there, and the Cues story (`instances/divided-world/ui/Cues.stories.tsx`) plays every one.

The press and the landing are not the bench's one pentatonic note by quadrant: the owner chose a chord gesture per quadrant the same day, from `docs/research/2026-12-15-class-chords/`, and `make.mjs` renders it (the landing as the whole gesture over its impact, the press as its first two strikes an octave up).

The files match the bench's compressor too (issue #1726, the owner's answer of 2026-12-15): `make.mjs` runs each file's bus, at the bench's default level, through `ui/chromium-compressor/compressor.mjs`, a port of Chromium's `DynamicsCompressor`, before the one normalization constant. The compressor starts settled, as it is for every cue after the first of a page (the bench makes its compressor at its first cue, which meets it fresh); each file is a cue alone, and a cue that overlaps an earlier one's release meets a different state. Checked once against Chromium 158 (an `OfflineAudioContext` at 32,000 Hz with a default compressor node), the port is within -74 dB of peak of it. At that level the compressor is nearly a flat gain of about +3 dB with a landing held about 3 dB lower, so the spread between a landing and `quiet`, `dead` or a tick narrows by about 0.6 dB.
