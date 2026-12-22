# A glass link's tap and a post's whoosh: a bench

Record, written 2026-12-20.

The owner, 2026-12-20: "Glass screens/panes don't have a click navigation noise like the 'browser' does. Could use a
bit of a modern click/chit to match the rest of the glass without being annoying." And: "Sending a post on the board
strikes me as an important gameplay moment which doesn't have audio ... I'm thinking maybe a bit crushed 'mail send'
whoosh or something like that". Asked to start the design with a bench, the owner settled three things first: the
whoosh plays on the outcome (the post landing), not at the press; another player's post arriving live, which slides in
with the same entrance as one's own, takes the same whoosh; and it needs no caption.

## What is there today

- The glass sounds every press but one: `GlassLink` (`engine/ui/glass/Link.tsx`), its text link to another screen,
  plays no cue. A screen's pane (`pane.screen`) is heard when the screen arrives. The board's click is silent for every
  move inside the glass (`engine/ui/frame/nav-click.ts`), since the glass was to have its own cues.
- The composer's Send (`engine/ui/composer/Composer.tsx`) ends in one of three ways: the reply lands (`landed`, then the
  thread's `posted`), a refusal line, or "No answer came back". None sounds.
- A post that comes in at the foot of the last page slides in over 220ms (`kb-act-in`, `engine/ui/thread/thread.css`),
  one's own reply (`posted` in `engine/ui/thread/Thread.tsx`) and another player's heard live alike. Away from the foot,
  another's post waits behind the "N new posts" bar and comes in without a slide when the bar is pressed. Reduced motion
  takes the slide away.

## The bench

`bench.html` opens in a browser by itself. `build.mjs` writes it from `bench.src.html`: it sets the lines of
`candidates.mjs` into a scratch copy of the glass set's script (`instances/divided-world/ui/sounds/glass/make.mjs`), so
each link tap is rendered by the set's own voices, room, compressor and one constant, refuses if a candidate would move
that constant, and embeds the committed files the taps are heard beside (the quiet button, a tab, a screen's pane, the
menu's closing, the refusal and the board's click). Glass files play at `GLASS_LEVEL` and the click at `BOARD_LEVEL`,
as in the app (`instances/divided-world/ui/sounds.ts`).

**The tap**, played at the press on the glass's hand voice, with the screen's pane layered over it on arrival:

- **Nothing**: as today.
- **A. The quiet button**: the committed `quiet.wav`, so a link is a quiet button.
- **B. Tap**: a fingertip, a click at 4200 Hz, Q 9, 12ms, about 8 dB under the quiet button.
- **C. Tap and glint**: a click at 3600 Hz with the faintest B6 of the set's pentatonic over it.
- **D. Tap-tap**: two fingertip taps 30ms apart, the second lower and softer.
- **E. Chit**: a click at 2800 Hz, Q 7, 16ms, nearer a trackpad's.

A trim (-12 to +6 dB) and a mock load are under controls. "Back to the board" plays the menu's closing and no tap.

**The whoosh** is synthesized in the page, brought to the board click's peak, then put through the click's "sound card"
(22 kHz at eight bits by default) and set by a level against the click. Seven shapes share the controls (length, sweep,
resonance, where it is loudest, how much its landing weighs, pitch): Swish (air swept up), Away (swept down), Thrown (up
and back down), Into the slot (the swish, a paper slap and a soft thud), Tube (a resonant rush and a pop), Stamped (the
swish and a rubber stamp's thunk) and Knocked in (the swish ended by the board's own knock-knock, small). It opens on
Into the slot. A line under the controls holds the numbers, to copy back.

**The mock thread** sends replies (the server's answer after 0 to 1500ms, or a refusal), brings in other people's one
at a time or three close together, and holds the questions the design must settle as switches: whether the post
appears as the whoosh starts, at its loudest or as it ends; whether Send's press plays the board's click; whether
showing waiting posts from the bar whooshes; how several close together stack (one voice restarted, layered, or one
then none for 600ms); and whether the whoosh plays under reduced motion.

## What it does not settle

Which other ways a post lands take the whoosh (a new thread, a spin, an edit), which bus and setting it is under, and
the names of the cues in the engine are the design session's. The bench was checked for running without an error in
Chromium, every sound rendering and both mocks working; nobody has listened to it yet.

## The owner's first hearing, 2026-12-20

"I like chit/stamped, default slider values". So the link's tap is E, Chit (a click at 2800 Hz, Q 7, 0.12, 16ms, in the
glass set's script), at no trim; and the post's whoosh is Stamped at the bench's opening values: length 280ms, air swept
from 500 to 4200 Hz at resonance 1.2 over the first 80% of the length, loudest at 45% of that, then the stamp at 224ms
(a sine falling from 170 to 58 Hz over 0.16s, a 50ms slap of noise low-passed at 700 Hz and a click at 1300 Hz, each at
its landing weight of 70%), pitch 100%, 3 dB under the board's click, through the card at 22 kHz and eight bits.
