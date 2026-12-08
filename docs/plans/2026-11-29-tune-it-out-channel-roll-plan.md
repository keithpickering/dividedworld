# Tune It Out's other channels roll with the hold: plan

Record, written 2026-11-29. The plan for `docs/plans/2026-11-29-tune-it-out-channel-roll-design.md`. One build session
builds it in one PR from `main`, in one release. No setting changes shape, there is no migration and no SQL, and no
deployed database, bucket or connector is touched. Every part is the instance's
(`instances/divided-world/ui/tune-it-out/`) and its e2e; the engine is not touched.

Every task is test first: name the test, record its red run, then write the code. No check is added; Task 3 changes the
count of an existing one, whose self-test already drives a wrong count red.

## Task 1: the cover crop as a pure function

Model: inline

Files: `instances/divided-world/ui/tune-it-out/picture.ts` (new), `instances/divided-world/ui/tune-it-out/picture.test.ts` (new).

- `export function coverCrop(sw: number, sh: number, dw: number, dh: number): { x: number; y: number; w: number; h: number }`:
  the part of a `sw` by `sh` source that `object-fit: cover` shows in a `dw` by `dh` box, centered. A source or a box
  with a side of 0 or less gives the whole source (`{ x: 0, y: 0, w: sw, h: sh }`), so a video with no metadata yet is
  never a division by zero.
- Tests first: a 16:9 source in a 2:1 box crops top and bottom equally; in a 1:1 box crops the sides equally; a source
  of the box's own shape is whole; a zero side gives the whole source.

## Task 2: the channel's strip

Model: sonnet

Files: `instances/divided-world/ui/tune-it-out/Cover.tsx`, `instances/divided-world/ui/tune-it-out/tune-it-out.css`,
`instances/divided-world/ui/tune-it-out/Cover.test.tsx`.

- **Markup** (in `TvSet`'s screen, where the channel canvas, the video and the subtitles stand today, in the same
  order under the snow):
  ```
  <div class="dw-tune-chan-roll" ref={chanRoll} style={{ display: stripShows ? undefined : 'none' }}>
    <div class="dw-tune-chan-pic" style={reduced ? skew : undefined}>
      <div class="dw-tune-frame"> canvas.dw-tune-chan (ref chan) · video.dw-tune-clip · div.dw-tune-sub (ref sub) </div>
      <div class="dw-tune-blank" />
      <div class="dw-tune-frame" data-dw-copy=""> canvas.dw-tune-chan-copy (ref chanCopy) · div.dw-tune-sub (ref subCopy) </div>
    </div>
  </div>
  ```
  Each element in the first frame keeps today's own visibility rule (the canvas's `display`, the video's and the
  subtitles' `hidden`); the strip shows while either the drawn canvas or the clip does, and the copy's subtitles are
  hidden when the first's are. `skew` is the post picture's (`skewX(${(hold * 12).toFixed(1)}deg)`), one expression
  for both, so they cannot drift.
- **Measure** (`measure()` in the picture's layout effect): `size.current.screen = screen.clientHeight`, and the copy
  canvas is sized to `size.current.canvasW` by `canvasH` as `chan` is. The 18 px bar becomes a constant `BAR` used by
  both rolls (the CSS's `.dw-tune-blank` height stays 18 px; a comment there names the constant).
- **The frame loop**: after the post's scroll, `chanRoll.scrollTop = Math.round((roll % 1) * (size.current.screen + BAR))`,
  from the same `roll`. After the drawn channel is drawn, the copy is drawn: from `chan` when a drawn channel shows,
  or from the video when the clip shows and its `readyState >= 2`, through `coverCrop(video.videoWidth,
  video.videoHeight, copy.width, copy.height)`. Nothing is copied while the strip does not show. The cleanup that sets
  `rollBox.scrollTop = 0` past the catch sets `chanRoll`'s too.
- **Subtitles**: `showCue` writes its nodes into `sub` and a deep clone of them into `subCopy`, in the same call, so the
  two are never different cues.
- **CSS**: `.dw-tune-chan-roll` shares `.dw-tune-roll`'s rule (absolute, inset 0, overflow hidden);
  `.dw-tune-chan-pic` is `position: relative; height: 100%; transform-origin: 50% 0`; `.dw-tune-frame` is
  `position: relative; height: 100%` (the screen's height, so the subtitles' `bottom` and their `cqh` font stay as
  they are); `.dw-tune-chan-copy` takes `.dw-tune-chan`'s rule. The forced-colors rule for `.dw-tune-sub` covers the twin
  by its class.
- **Headers**: `Cover.tsx`'s header says the channel rolls with the hold as the post does, and how the strip wraps; the
  CSS's comment on the roll says the same.
- **Tests first** (`Cover.test.tsx`, in the frames block and in "a clip on the set"):
  - On a drawn channel with the hold far from that channel's `y`, after two frames `.dw-tune-chan-roll`'s `scrollTop`
    is above 0; with the hold on the channel's `y` (and the post far), it stays at most 1 px over the same frames.
  - The copy is drawn: the copy canvas's context's `drawImage` is called with the channel canvas on a drawn channel,
    and with the video on a clip once its `readyState` is 2 (stub `readyState`, `videoWidth`, `videoHeight`); not
    with the video while `readyState` is below 2.
  - The subtitles' twin holds the same cue as the first, italics included, and changes with it.
  - Under reduced motion the strip's picture is skewed by the hold (`skewX(...)` in its style, the same value as the
    post picture's), and upright with the hold on the channel.
  - The existing test "does not read the layout at each frame" still passes with a channel on the set.

## Task 3: the canvas count

Model: inline

Files: `tools/check-effect-canvas.mjs`.

- `CANVASES['instances/divided-world/ui/tune-it-out/Cover.tsx']` goes from 2 to 3, and its `why` names the third: the
  channel's copy for the roll's wrap, capped at 480 px wide as the channel's own canvas is. Red run: the check fails on
  Task 2's new `<canvas>` before this line changes.

## Task 4: in a browser

Model: sonnet

Files: `e2e/season-two-cards.spec.ts`.

- A test, "Tune It Out: another channel rolls with the hold, and steadies on its own station", beside the arrow-keys
  test. With the reader's kept set, turn the fine tuning onto a channel's `x` and the hold far from its `y`: within a
  few frames `.dw-tune-chan-roll`'s `scrollTop` changes between frames. Turn the hold onto the channel's `y`: the dial
  says steady, and `scrollTop` stays within a few px across frames. On a clip (the instance ships clips), the copy
  canvas has a pixel that is not black once the video plays.
- Poison `tune-chan-roll` (added to `POISON_KEYS`): an interval that sets `.dw-tune-chan-roll`'s `scrollTop` back to 0.
  Fails at "the channel's picture rolls".

## Review focus

- A browser that pauses decoding of a video scrolled most of the way out of its box: the copy then shows a stale
  frame. Task 4 runs in Chromium only; Safari and Firefox are read for it by eye.
- The copy canvas is one more canvas per set while drawn; with many Tune It Out posts in a thread only those near the
  view are drawn, as before, and the one-copy-a-frame cost is only the visible set's.
- The phase is shared: switching from the post to a channel keeps the roll where it was, so nothing jumps.
- Reduced motion runs no frame loop, so the copy is never drawn; the strip's scroll is 0 there, so the copy is never
  seen. Check nothing else in the reduced path reads the copy.
