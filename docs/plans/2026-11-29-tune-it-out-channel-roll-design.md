# Tune It Out's other channels roll with the hold: design

Record, written 2026-11-29. A design session with the owner, in four questions. It changes one sentence of
`docs/plans/2026-11-29-tune-it-out-clips-design.md`, section 2 ("A channel's picture does not roll, so its subtitles do
not either"), which is left as written: from this design on, a channel's picture and its subtitles roll. Everything else
in that design and in `docs/plans/2026-11-27-season-two-cards-design.md`, section 4, holds. Its plan is
`docs/plans/2026-11-29-tune-it-out-channel-roll-plan.md`.

The owner's words that started it: "Is it possible to make the 'other channels' on 'Tune It Out' respond to the
'Vertical Hold' knob the way the post itself does?"

## 0. Where it starts

- `instances/divided-world/ui/tune-it-out/tuning.ts`, `signal()`, already measures the roll from the station the fine
  tuning is nearest, a false channel included: on a channel, `sig.roll` is how far the hold is from that channel's own
  `y`. The dial's words (`rollText`) and the Lens's status already say "picture rolling" there.
- The sound already follows it: a channel's voice is mixed at `(1 − snow) × (1 − 0.6 × roll)` (`Cover.tsx`).
- The picture does not. The roll is the scroll of `.dw-tune-roll`, which holds only the post's picture (two copies of
  the row and an 18 px black bar, so it wraps). The channel's canvas, the clip's `<video>` and its subtitles are the
  screen's own children, outside that box, so they never move. Under reduced motion the post's picture skews with the
  hold and a tear line crosses the whole screen; the channel is not skewed.
- So on a channel with the hold off, the words say the picture rolls while it stands still, and a channel gives itself
  away as the one picture that never rolls.

## 1. The channel's picture rolls like the post's

**Decided** (the owner chose the recommendation).

- **The same roll.** A channel's picture scrolls up past a black bar and wraps, at `sig.roll × tuneItOut.mostRoll`
  screens a second, the speed the post rolls at, from the same phase the frame loop keeps. When a channel's signal
  slips, the surge rolls it at full speed as the snow surges, as section 4.3 of the 2026-11-27 design described.
- **Weighed:** a jitter that shakes and tears in place without scrolling (cheaper, but the knob would feel different on
  a channel than on the post); a tear band alone, as reduced motion shows (no motion at all, and the least like a set).

## 2. Its subtitles roll with it

**Decided** (the owner chose the recommendation).

- **They are burned in**, as the clips design already treats them: on the channel's layer, under the snow, so they roll
  and wrap with the picture. The hold veils the words as the fine tuning does, so a reader with sound off and one with
  sound on are given the same challenge, which is what "An accessible path costs what the obstacle costs" asks of a
  decoy. They are still `aria-hidden`, as a channel is a picture and not the post.
- **Weighed:** subtitles that stay put while the picture rolls, like captions a set adds itself. Easier to read, but a
  channel's dialogue would then ignore the hold while its voice does not.

## 3. Reduced motion skews the channel too

**Decided** (the owner chose the recommendation).

- Under reduced motion the channel's picture and its subtitles skew with the hold exactly as the post's picture does
  (`skewX(hold × 12deg)`, from the top), and straighten as the hold comes in. The tear line already crosses the whole
  screen and is unchanged. Nothing rolls.
- **Weighed:** the tear line alone, with the channel upright.

## 4. How the picture wraps

**Decided** (the owner chose the recommendation: the video and a canvas copy).

- **A strip like the post's.** The channel gets its own rolling box, scrolled by the frame loop as `.dw-tune-roll` is:
  a frame the screen's height, the same 18 px black bar, and a second frame. The first frame holds what is there today:
  the drawn channel's canvas, or the live `<video>`, and the subtitles. The second holds a **copy canvas** and a twin of
  the subtitles. Each frame, the loop copies the first frame's picture onto the copy: the drawn canvas as it is, or the
  video cropped as `object-fit: cover` crops it. One copy a frame, into a canvas capped at 480 px wide (the cap the
  drawn channel already has). The cycle is the screen's height plus the bar, measured when the picture is made, so no
  frame reads the layout.
- **The video stays on the page** as the live picture, so the browser keeps decoding it and its sound stays routed
  through the mixer exactly as the clips design built it. Nothing more downloads.
- **Weighed:**
  - The video hidden, feeding two canvases: two copies a frame, and a browser may stop decoding a video it cannot see.
  - Two `<video>` elements of the same clip: they drift apart whenever one stalls, and the clip downloads twice.

## 5. What this does not change

- **Ways out.** No state is added. The set's way out is the lock, as before; a channel never locks.
- **The masks.** Nothing is sent: the roll, the copy and the subtitles are drawn in the reader's own browser from what
  their own dials are, and nothing is computed from a private fact.
- **The layers.** All of it is the instance's (`instances/divided-world/ui/tune-it-out/`). The engine is not touched.
- **The fill.** The strip fills the screen, which fills the set, which covers the row's content area border to border
  (or, rowless, the ORIGIN box's content area), as the post's picture does.
- **Scale.** Only a set near the view runs its frame loop, as today; the change adds one copy a frame to that set, and
  one canvas, capped in size, to each set while it is drawn (`tools/check-effect-canvas.mjs` counts it).

## 6. Open

Nothing.
