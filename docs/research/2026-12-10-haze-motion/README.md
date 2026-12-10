# The haze in motion: a looping video, colored per screen

Record, written 2026-12-10, on top of step 2a of the glass language (#1447) as it stood at 5fb2582b. A prototype, not a
change to the engine: the haze's sideways pan read as too little motion for its cost, so this asks whether the haze can
move like smoke, loop seamlessly, keep its still look, and still change color between screens without a redraw.

**The owner's choice (2026-12-10): the Calm loop.** Building it into the engine is a design session's work; this folder is
what that session starts from.

## What is here

- `render.mjs`: renders the four wide layers as an FFV1 `.mkv` whose R, G, B and A are the layers' masks (light included),
  in headless Chromium, from `engine/ui/glass/haze.ts`'s own functions read from its source. Only `main()` is new.
- `calm-params.json`: the Calm loop's settings, about 0.6 of `render.mjs`'s defaults (the "Lively" loop).
- `pack.py`: packs the four masks into one grayscale frame and encodes AV1, VP9 and H.264.
- `comp.py`: composites masks into a recipe's colors over the black ground as `base.css` does, for previews.
- `bench.mjs`: the CPU measure below. It ran against a prototype page that was not kept.
- `viewer/`: the Calm loop (`calm.av1.webm`, `calm.vp9.webm`, `calm.json`, 1440 by 720 a layer, 24s, 24fps) and a page
  that plays it colored by WebGL, beside the current pan and a still. Serve the repository root over HTTP and open
  `docs/research/2026-12-10-haze-motion/viewer/index.html`: it reads the instance's `glass.json` and baked masks.
- `calm-frame.png`: the loop's first frame in the page recipe, at half size.

To remake the loop, from the repository root:

```
node docs/research/2026-12-10-haze-motion/render.mjs calm.mkv 1920 960 1920 960 24 24 docs/research/2026-12-10-haze-motion/calm-params.json
python3 docs/research/2026-12-10-haze-motion/pack.py calm.mkv calm 0.75 av1 vp9
```

## The motion

The shader's domain warp is moved round closed paths in noise space, each a whole number of turns in one loop, so the
last frame leads into the first: the step from the last frame to the first measured 0.00248 mean difference against
0.00243 between ordinary neighbours. Each frame is the shader's own draw, as crisp as the still, and the haze is the same
family at rest, though not the still's pattern pixel for pixel. The smoke rolls and curls in place, with no pan.

Tried and dropped:
- **Advecting the noise through a curl-noise flow, two phases cross-faded** (a flow map). A space-time slice showed
  features sliding then fading back, a sawtooth that reads as pulsing, not flowing.
- **A Blender (Mantaflow) smoke simulation.** It would not reproduce the shader's look, and it loops only with a visible
  cross-fade. Blender was installed and not used.

## The colors

The video holds only the masks, in gray. Each layer's light is zero past its reach, so only a band of rows holds
anything: layer 0 the top 0.55, layer 1 the top 0.45, layer 2 the bottom 0.7, layer 3 the bottom 0.5. Stacked, they are
2.2 viewport heights of one luma plane, so chroma subsampling never mixes layers. One WebGL pass samples each band,
applies the recipe's color and opacity as uniforms, the top light's envelope after layer 1, and a one-level dither that
the lossy encode removed. A screen change is a 400ms tween of those uniforms; the field is drawn only when a new video
frame arrives, never because the screen changed. A band is sampled half a texel inside its edges, or the next band's
first row bleeds through as a line.

## Bytes

The 24s loop, all four layers in one file:

| | AV1 | VP9 | H.264 |
|---|---|---|---|
| Calm, 0.75 (1440 by 1586) | 0.79 MB | 1.93 MB | not encoded |
| Lively, 0.75 | 1.05 MB | 2.65 MB | 3.95 MB |
| Lively, 0.5 (960 by 1056) | 0.65 MB | 1.63 MB | 2.10 MB |

Against the lossless master, Lively's AV1 at 0.75 is 49.7 dB PSNR and close by eye; at 0.5 it is 48.1 dB and the fine
wisps visibly soften. The still haze it would sit beside is 300 to 670 KB a window size.

## Cost, without a GPU

Headless Chromium in a container with no GPU (software compositing and SwiftShader, the case #1510 was about), 1920 by
960, ten seconds with one screen change:

| What plays | CPU | Page frames/s |
|---|---|---|
| Nothing | 0.04 cores | 60 |
| The current pan (four masked layers) | 1.08 cores | 25 |
| Video colored by WebGL, full-size canvas | 1.2 to 1.3 cores | 9 to 11 |
| Video colored by WebGL, half-size canvas | 1.0 cores | 41 to 45 |
| Video colored by an SVG `feColorMatrix` filter | 0.94 cores | 47 |
| Video shown uncolored | 0.34 cores | 60 |
| Video decoded, not drawn | 0.15 cores | 60 |

Without a GPU, coloring a moving video costs about a core whichever way it is done, so such a machine should keep the
still haze. The current pan costs about the same there (#1495). In headless Chromium,
`failIfMajorPerformanceCaveat` still gave a SwiftShader context, so the viewer also reads the renderer's name. The cost
on a machine with a GPU was not measured here.

## Open for the design

- Several windows draw the haze at once, each in its own recipe (the page, the menu bar, the HUD, overlays): a canvas
  for each, each uploading the frame, or one shared canvas.
- The narrow layers (below 600px) are not rendered; the viewer stretches the wide ones.
- Safari without AV1 needs VP9 or H.264, which are larger.
- Reduced motion and the smoke preference: the still haze, as today.
