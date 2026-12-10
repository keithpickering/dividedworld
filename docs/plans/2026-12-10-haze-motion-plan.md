# The haze in motion: plan

Record, written 2026-12-10. Carries out `docs/plans/2026-12-10-haze-motion-design.md` (its sections are cited as §N).
It starts after step 2a (`docs/plans/2026-12-03-glass-look-plan.md`, #1447) has merged, and reads 2a's code as merged:
the field (`engine/ui/glass/field.ts`), the smoke (`engine/ui/glass/Smoke.tsx`), the hold (`engine/ui/glass/smoke-hold.ts`),
the shader (`engine/ui/glass/haze.ts`) and the bake (`tools/make-haze-assets.mjs`, `tools/check-haze-assets.mjs`). It
runs before step 2b (`docs/plans/2026-12-03-glass-screens-plan.md`), so 2b's screens are built on the haze as it will
stand.

The prototype is `docs/research/2026-12-10-haze-motion/`: its renderer (`render.mjs`), its packing and encoding
(`pack.py`, `comp.py`), its benchmark (`bench.mjs`) and its viewer (`viewer/`). It is a reference, not code to copy. Its
numbers are the starting values: Calm, 24 seconds, 24 frames a second, 0.75× resolution, AV1.

Every task is engine except where it says instance. No task adds a state a player can be put in, and nothing here reads a
private fact (§5). No setting changes shape.

## Task 1. The loop's renderer, as a tool

Model: sonnet.

`tools/make-haze-motion.mjs`, run by hand like `tools/make-haze-assets.mjs` and never a build step. It draws each frame
of the loop with `haze.ts`'s own `drawHaze` in a headless browser, as `make-haze-assets.mjs` draws a still layer: the
noise coordinate travels the prototype's closed path, so frame N equals frame 0. It packs the field's layers side by
side as alphas in one grayscale frame and encodes the frames with ffmpeg's AV1 encoder (`pack.py`'s settings, Calm,
with `-arnr-strength 0`: the encoder's temporal filter otherwise blends frame 0 with its neighbors, #1522). A band
resampled to the loop's size is clamped at its layer's cap, so the filter's ringing never draws above the shader's clamp.
It writes, for the wide field and for the narrow field (`GlassTheme.smoke.field.narrow`, §2.4), into
`instances/divided-world/ui/haze-motion/` (instance):

- `wide.av1.webm` and `narrow.av1.webm`;
- `manifest.json`: for each, the hash of the field layers it was rendered from (the same hash `check-haze-assets.mjs`
  uses for the masks), its seconds, frames a second, frame size, each layer's rect in the frame, each layer's brightest
  alpha across all frames as drawn before encoding and as decoded, the largest difference, the 99.9th percentile and the
  mean difference between its decoded frame 0 and the still mask of the same layer and size class, and its bytes.

Tests first (`tools/make-haze-motion.test.mjs`): the closed path returns to its start (frame count × step is one
period); the packing places each layer at the rect the manifest records; the manifest is written in a stable order.
Then run the tool and commit its output. If the narrow loop comes out over 0.6 MB, stop and report (§6).

## Task 2. The loop's guard

Model: sonnet.

`tools/check-haze-motion.mjs` with its self-test `tools/test-haze-motion.mjs`, added once to `STEPS` in
`tools/build.mjs` beside the haze-assets check. It fails when:

- the manifest's hash is not the hash of the current field layers (the loop is stale);
- a layer's brightest alpha as drawn before encoding is above its cap (`max` in `haze.ts`), the number
  `tools/check-glass-contrast.mjs` trusts (§3), or the draw (`engine/ui/glass/motion-gl.ts`) does not clamp each layer at
  its cap;
- frame 0's 99.9th percentile differs from the still mask by more than 6/255, or its mean by more than 1/255 (§3; its
  largest difference is recorded, not bounded);
- a file's bytes differ from the manifest's, or are over the budget: 1 MB wide, 0.6 MB narrow.

Poisons, each driven red before the check is trusted: a field layer's seed changed; a layer drawn one step over its cap
unclamped; a frame 0 whose 99.9th percentile is 7/255, and one whose mean is 1.01/255; a file of 1 MB + 1 byte. Then green
on Task 1's output. (Amended 2026-12-10 by the owner's answer to #1522, which replaced a per-pixel bound of 3/255 and a
decoded peak held at the cap.)

## Task 3. The field's motion, as an interface

Model: inline.

`engine/ui/types.ts`: a `FieldMotion` (`src`, `seconds`, `fps`, `width`, `height`, `layers`: one rect per layer) and an
optional `motion?: { wide: FieldMotion; narrow?: FieldMotion }` on `GlassTheme.smoke.field`. Left out, the haze is the
still masks (§4). `instances/divided-world/ui/haze.ts` (instance) supplies it from `haze-motion/manifest.json` and the
files' URLs, as it supplies the masks. The engine-instance boundary check stays green.

## Task 4. Whether the loop can play, and the one video

Model: sonnet.

`engine/ui/glass/motion.ts`. Tests first (`engine/ui/glass/motion.test.ts`, with stand-ins for WebGL, MediaCapabilities
and the video, as `field.ts`'s tests stand in for decoding):

- **Can it play** (§2.3): the field supplies `motion`; a WebGL context can be made with `failIfMajorPerformanceCaveat:
  true` (no software GL); `navigator.mediaCapabilities.decodingInfo` says AV1 at the loop's size and rate is `smooth`
  and `powerEfficient`; reduced motion is off (the device's or the player's override, as base.css reads it); the Smoke
  preference is `full` or `low`. Any no is the still haze. Each is a test, red first.
- **When it loads** (§2.5): after the first paint, on the first idle callback (`requestIdleCallback`, or a timeout where
  there is none). At `off` it is never fetched; a test holds that no request is made.
- **One video for the page**: a single `HTMLVideoElement`, muted, looping, `playsInline`, never in the document's flow,
  shared by every canvas, and the narrow or wide source by `NARROW_QUERY`. Frames are announced to subscribers by
  `requestVideoFrameCallback`, or where there is none by a frame loop that reads `currentTime` and announces only a
  changed frame.
- **Two holds** (§2.6), in `engine/ui/glass/smoke-hold.ts`. A *full* hold (the pack opening, the Reveal, any layer that
  hides every window) pauses the video. A *modal* hold (a glass overlay, a board's modal) holds the page's canvas, which
  is hidden with the page's masks and calm, and the video plays on for every other canvas: the modal's own and the menu
  bar's (amended 2026-12-10 by the owner's answer to #1528: this held every canvas outside the modal's layer). A canvas
  let go by a hold fades in at the video's current frame over the screen duration. A full hold is only for a layer that truly covers
  every window (the pack opening); the Reveal, which starts below the menu bar, takes a modal hold (amended 2026-12-10 by
  the owner's answer to #1531). The video also pauses while the
  document is hidden and while no unheld canvas is subscribed, and resumes from where it stood. Read every caller of
  `holdSmoke` and say in the PR which kind each takes. Tests: no frame is announced while fully held, hidden, or with
  only held subscribers; under a modal hold, a canvas inside the modal is announced frames and the page's canvas is not.
- If the video errors or stalls before its first frame, the page stays on the still haze and does not retry until
  the next load.

## Task 5. The draw

Model: sonnet.

`engine/ui/glass/motion-gl.ts`: one program that takes the video frame as a texture and draws, for each region (a
rect in the canvas, up to four), each layer's alpha from its rect in the frame, times the region's recipe color and
opacity, times a third under `low`, over transparent. The color is the recipe's, so the shader writes no color of its
own; a crossing is a 400ms fade of the region's uniforms (the motion feel's screen duration, as base.css fades the
masks now). Each layer's decoded alpha is clamped at its cap before it is colored (#1522). The top light's envelope is
the veil's own stops, applied by the draw to the layers lit from the top: the veil stands between the top group and the
floor layers, which one canvas cannot interleave with.

Tests first: an e2e (`e2e/haze-motion.spec.ts`, with the loop forced on as Task 10 describes) that draws the loop's
frame 0 for the `page` recipe and compares it with 2a's still composite of the same recipe, its 99.9th percentile within
6/255 and its mean within 1/255 (#1522). Red until the draw is right.

## Task 6. The smoke chooses still or moving

Model: sonnet.

`engine/ui/glass/Smoke.tsx` and `engine/ui/glass/base.css`. A window draws the still masks until Task 4 says the loop
plays, then fades the loop in over them (§2.5) and stops drawing the masks once it has. The slide goes: base.css's drift
keyframes, `--kb-field-seconds`, `--kb-field-travel`, `--kb-field-delay` and `--kb-field-still`, and the drift's clock
in smoke-hold.ts (`smokeClock`, `driftOffset`), which the loop's own time replaces. The still haze stands still (§2.3).
The hold keeps #1505's requirement: a held window's still masks, where they are drawn, are not compositor layers; a held
canvas keeps its frame (Task 4).
Header comments in both files and in `field.ts` are rewritten to say what is now true.

Tests first: `engine/ui/glass/Smoke.test.tsx` gains the switch (still until playable, then the canvas; back to still if
the loop errors), and base.css no longer holds an animation on `.kb-smoke-layer` (a test that reads it).

## Task 7. The one canvas

Model: sonnet.

One full-window canvas for the glass page (`engine/ui/glass/Page.tsx`, §2.1), and a canvas its own size for the menu bar
(`engine/ui/glass/MenuBar.tsx`), a §2.2 window by the owner's answer to #1524 (amended 2026-12-10; this task first put the
bar on the page's canvas, which cannot stand both under the page's text and over the bar's ground). It is mounted once, where the glass's root is drawn, fixed to the viewport, and draws
above each base window's ground and under its calm regions and its text, the composite order 2a has (ground, layers,
calm, content). A base window registers its rect and its recipe with it instead of drawing layer elements; the canvas
draws each registered rect in its own colors in one pass. Read the root and the stacking in `Page.tsx`, `MenuBar.tsx`
and `engine/ui/frame/` before choosing where it mounts, and say in the PR how the order is kept.

Tests first: in `e2e/haze-motion.spec.ts`, a glass page with its menu bar draws one viewport-sized canvas for the page
and one bar-sized canvas for the bar, each region's pixels match its recipe's still composite at frame 0 within Task 5's
bounds, and the two canvases are in step at the seam where the bar's foot meets the page.

## Task 8. A canvas for each window over glass

Model: sonnet.

The windows that stand over other glass (§2.2; the menu bar is one too, built in Task 7, #1524): `Float` (`engine/ui/glass/Float.tsx`), the `Overlay`'s panel
(`engine/ui/glass/Overlay.tsx`), and the HUD's tab and hand drawer (`engine/ui/frame/Hud.tsx`). Each draws, on a canvas
its own size, the part of the same video frame that its place in the viewport covers (windows line up, as `usePlacement`
in Smoke.tsx measures now), in its own recipe's colors, with Task 5's program. It draws on the same announced frames as
the base canvas, so they are in step. A modal's panel canvas keeps drawing while its modal holds the page (§2.6), as
does every window but the page's, which is hidden; no visible canvas holds a frozen frame (#1528). Its canvas and its GL context
are let go when the window unmounts.

Tests first, in `e2e/haze-motion.spec.ts`: a popover open over a glass page shows its own canvas no larger than its box,
and the frame index both canvases last drew is the same; the text under the popover does not show through it. With the
Turn modal open, its panel's canvas draws new frames in the Turn recipe while the page's canvas draws none. The
#1505 checks stay green: `e2e/modal-flicker.spec.ts`, and `e2e/modal-layers.spec.ts`'s bound on composited area
under a modal, which the loop may not raise.

## Task 9. The words

Model: inline.

Where Settings, the Strategy Guide or `PRODUCT.md` describe the smoke drifting or sliding, bring the words in line with
a haze that rolls in place and stands still where the device cannot play it (§2.3), plainly. Settings is the glass's
voice, never in character; any line of Gabe's goes through `.claude/skills/gabes-voice/SKILL.md`. If nothing describes
the drift, say so in the PR and change nothing.

## Task 10. The loop under test, and what it costs

Model: sonnet.

The test runners have no GPU, so Task 4's check sends them the still haze, as it should. `e2e/haze-motion.spec.ts`
forces the loop on through the harness's own way of fixing a capability for a spec (read how the e2e harness fixes
the smoke and the motion feel today, and use the same), never through anything a player's page reads. Every other spec
keeps the still haze, so no existing spec's pixels depend on the loop.

Then measure the cost against 2a on the build: CPU and frames a second at 1440×900 with a GPU where one is available
and with SwiftShader where not, for the glass page at rest, with a popover open, with the Turn modal open (its haze
moving, the page's held), and with the pack opening (all held)
(`docs/research/2026-12-10-haze-motion/bench.mjs`'s method). Put the table in the PR. The owner checks a desktop and a
phone at 60 frames a second (§6).

## Review focus

- A canvas that outlives its window, or a GL context per window that is never let go: count contexts after opening and
  closing a popover a hundred times.
- The base canvas's place in the stacking: text, calm regions and the board must never fall under it, on every screen
  that draws glass, not only the ones the spec opens.
- A frame drawn by a canvas that is held or hidden, which would undo #1495's hold and spend a frame budget nobody sees;
  and a modal hold that lets the page's canvas go on drawing behind the scrim.
- The capability check passing on a machine that then plays badly (a GPU that is present but weak): what the player sees
  and whether anything falls back.
- Two canvases out of step by a frame at a seam where windows line up (the menu bar's foot over the page).
- The loop's bytes on a slow connection: that the idle fetch never delays the first rows, and that it is fetched once
  and cached.
- The contrast guard reading the still masks while the player sees the loop: that the manifest's brightest alpha is
  what the guard would need, frame by frame, at every recipe's opacity.
</content>
</invoke>
