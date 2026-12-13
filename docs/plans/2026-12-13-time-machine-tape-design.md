# Time Machine's tape: design

Record, written 2026-12-13. Designed with the owner in a design session, the fourth of the art polish the owner's
audit of the post effects named. The plan is `docs/plans/2026-12-13-time-machine-tape-plan.md`. The proofs and the page
they were judged on are in `docs/research/2026-12-13-time-machine-tape/`. The card's own design is
`docs/plans/2026-11-21-time-machine-design.md` (section 4.6 is the tape); nothing of what a rewind shows or hides
changes here.

## 1. How it is drawn today

Over a rewound post's content area: faint scanlines, a soft white line that drifts down it, a read-out at the top
right in green Courier ("◀◀ PLAY NOV 14 9:02PM"), and on a play's first draw 600 ms of thin streaks
(`instances/divided-world/ui/time-machine/Effect.tsx`, `time-machine.css`). The line and the streaks are CSS
gradients, and the read-out pairs rewind arrows with the word PLAY.

## 2. What the owner chose

"This is an improvement, go ahead with the whole draft":

- **The tracking band is torn tape noise**: a band of white and dark streaks, 28 px tall, that drifts down the area as
  the line does today and shivers sideways as it goes.
- **Noise along the bottom edge**, 9 px, as the foot of a played tape has.
- **A little snow** over the area, a few percent.
- **The rewind's streaks** are strips of the same noise, where today they are thin gradient lines.
- **The read-out is a VCR's on-screen display**: white on black boxes, so it reads on every theme (today's green is
  5.4:1 on white and was never checked on a dark board). It is set in Silkscreen, a pixel face the instance already
  ships, so no font is added.
- **REW, then PLAY.** The owner: "one existing oddity is we show 'play' with a rewind symbol". While the rewind's
  streaks run the read-out says REW with rewind arrows; then PLAY with a play arrow and the date. Where there is no
  rewind (reduced motion, a play's moment, a History row, a play already seen on this page) it is PLAY from the start.
  Weighed: REW for as long as the post is rewound (the owner's first thought: it names the card), and PLAY always with
  the arrow fixed.
- **The read-out has a strip of its own** above the words, so it never covers them; a rewound post is 26 px taller.
  Weighed: over the words' top right corner as today, which keeps the height and can hide the end of a long first
  line now that the read-out is opaque.

No Blender here: it is a screen effect and not an object, so the noise is made from numbers by a script.

## 3. What does not change

- What the engine swaps in and hides for a rewind, the play that is drawn, and when a play is over.
- The words: nothing here restyles them, and every part of the tape takes no pointer, so a link or a spoiler stays
  pressable. The band crosses a line of words for a moment as it drifts, as today's line does.
- The label a screen reader is given ("Showing this post as it was on ..."); the read-out stays a picture hidden from
  it, REW included.
- Where it is drawn: one layer over the content area, in a thread and in an ORIGIN box alike, clipped to it.
- No state, no private fact, no migration, no setting. Everything is Divided World's content.

## 4. Motion

Under reduced motion the band is not drawn (held still it would sit on one line of the post for good), the snow and
the bottom edge hold still, and there is no rewind and so no REW. Nothing here is an obstacle, so there is nothing to
give back.

## 5. The art

`instances/divided-world/ui/time-machine/art/`: `noise-band.webp`, `noise-foot.webp`, `grain.webp` and
`licenses.json` (the instance's own, CC0). About 25 KB. They are made by
`docs/research/2026-12-13-time-machine-tape/tape.py` from a fixed seed.

## 6. Out of scope

The next sessions of the polish: Heads Will Roll (its movement first; the owner: "the gravity effect is undercut by
seemingly random and linear 'bobbing'"), then Graffiti.
