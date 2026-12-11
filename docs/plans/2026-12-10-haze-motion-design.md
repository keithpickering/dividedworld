# The haze in motion: design

Record, written 2026-12-10. Designed with the owner in a design session, from the prototype in
`docs/research/2026-12-10-haze-motion/` (the "Glass look 2a prototyping" session, 2026-12-09/10). It builds on step 2a
of the glass language (`docs/plans/2026-12-03-glass-look-plan.md`, #1447) and changes how the glass's field of haze
(`docs/plans/2026-12-03-glass-language-design.md`, §4) moves. Its plan is `docs/plans/2026-12-10-haze-motion-plan.md`.

## 1. What changes

In 2a the haze is baked when the site is built as one still mask per layer (#1510), and it moves by a composited
sideways slide of each mask (the drift, `engine/ui/glass/Smoke.tsx`). The prototype renders the same layers frame by
frame from the engine's own shader (`engine/ui/glass/haze.ts`) while the noise that shapes the wisps travels around a
closed path, so the loop ends where it began. The smoke rolls and curls in place instead of panning. The owner chose
the **Calm** loop (2026-12-10) over the Lively one, which read as busy behind text.

The loop is a grayscale video. It holds only the layers' shapes, as alphas packed side by side in one frame, and no
color. A small WebGL step paints each layer its surface's recipe color as it draws, so a crossing between screens is
still a fade of a few numbers, and the haze is redrawn only when a new video frame arrives (24 a second), never
because the screen changed. Measured in the prototype: the Calm loop at 0.75× resolution is 0.79 MB in AV1 for 24
seconds, cached after the first load.

What stays: the field is the instance's, every glass surface is a window onto it, windows line up, recipes give each
layer its color and opacity, calm regions stand between the layers and the text, the player's Smoke preference
(full, low, off) and reduced motion are honored, and the hold (#1495, #1505) keeps the haze still where nobody sees it
move.

## 2. Decisions

Each was asked of the owner on 2026-12-10, with the alternatives below; the first option of each was recommended and
chosen.

**2.1 One canvas, colored by region.** The video is decoded once and drawn on one full-window canvas. Each base
window's area (the glass page, the menu bar, the HUD's ground) gets its own recipe's colors in the same pass. Weighed:
one canvas per window, each copying the frame, which fits today's components but costs a full-size texture for every
open window, the cost that made #1505 flicker.

(Amended 2026-12-10 by the owner's answer to #1524: the menu bar is not a base window but a §2.2 window. The page's text
scrolls under the bar, so the bar's opaque ground stands above the page's text while the page's haze stands below it, and
one canvas has one place in the stack. The page keeps the one full-window canvas; scrolling under the bar is unchanged.)

**2.2 Windows over other glass get a canvas their own size.** Reading 2a's code showed that some windows stand on top of
other glass text: a `Float` (menus and popovers), an `Overlay`'s panel, the HUD's tab and the hand drawer, and the menu
bar, which stands over the page's text as it scrolls (#1524). Today each draws
its own haze, which covers what is under it; with one canvas underneath, the text below would show through. So each of
those windows draws the same video frame, in step, on a canvas only its own size and in its own recipe's colors. A
popover's canvas is a few hundred pixels across, not a full-window set of eight layers. Under a modal the page's haze
holds still, as #1505's fix does now, and the modal's own haze moves (§2.6). Weighed: those windows keeping 2a's still haze (moving behind a popover and frozen
inside it), and opaque frosted panes with no haze (cheapest, but it changes every menu and modal).

**2.3 Where the loop cannot run well, the still baked haze.** No usable GPU (a software GL, such as SwiftShader or
llvmpipe), a browser that cannot decode AV1 smoothly (Safari before the iPhone 15 Pro and M3 Macs), reduced motion, and
the Smoke preference at `low` on such a machine all show 2a's baked masks. The prototype measured coloring a moving
video at about a core on a machine with no GPU, whichever way it is done, so those machines keep the still haze.
Weighed: a VP9 or H.264 fallback video, which moves everywhere a GPU allows but is 2–5× larger (VP9 1.9 MB, H.264
3–4 MB) and is a second encode to keep in step.
(Amended 2026-12-11 by `docs/plans/2026-12-11-haze-vp9-design.md`, from #1574: a VP9 source follows AV1's in each
loop, at AV1's budget, because Chromium decodes AV1 in software on GPUs with no AV1 decoder and so showed them the still
haze; measured, VP9 at CRF 40 is about AV1's size.)

The fallback stands still: it does not slide. The slide was the drift of 2a, and on a machine with no GPU it costs about
what the video would (1.08 cores, measured in the prototype), so it goes with the change.

**2.4 Phones get their own loop.** Below 600px the field draws its narrow layers (`GlassTheme.smoke.field.narrow`).
They get a portrait Calm loop rendered from those layers, a separate and smaller file. Weighed: phones keeping the still
haze (smaller downloads and battery, but the two look different), and cropping the desktop loop (one file, but the wisps
are not composed for a narrow window).

**2.5 The loop loads after the first paint.** The still haze shows at once. The video is fetched once the page is idle
after its first paint, and when it can play it fades in over the still frame it starts from. Weighed: loading with the
page, which moves sooner but competes with the forum's first rows on a slow connection.

**2.6 A modal's own haze moves.** Asked of the owner on 2026-12-10, after the plan merged, with step 2a's #1505 fix
confirmed in Vivaldi. A modal's panel draws its own recipe (the Turn modal has its own palette), and under the plan as
first written the video paused while a modal was open, so that panel would have shown its palette standing still. Now
the hold is of what a layer covers, not of the video: while a modal is open, the page's canvas and every window under
the modal hold their frame, and the video keeps playing for the modal's own panel-sized canvas. #1505 came from eight
full-window composited layers asked for at once; one canvas the panel's size is a small part of that. A full-screen
layer that hides every window (the pack opening, the Reveal: #1495's answer) still holds everything, and the video
pauses. Weighed: everything holding while a modal is open, as first written, which is cheapest and closest to 2a.

(Amended 2026-12-10 by the owner's answer to #1528.) Under a modal hold the page is bare ground, as in 2a: its canvas is
hidden with its masks and its calm, and draws nothing. No visible canvas holds a frozen frame: the menu bar (in view,
undimmed) and the modal's own windows play on, since the page's canvas hidden costs nothing and the bar's is bar-sized.
When a hold ends, the page's canvas fades in at the video's current frame over the screen duration (400ms), as the first
fade-in over the still does. A full hold still pauses the video, and every canvas fades back in the same way on release.

(Amended 2026-12-10 by the owner's answer to #1531: "Play, as under a modal".) The Reveal starts below the menu bar, so
the bar and the Reveal's panel stay in view: it takes a modal hold, and nothing on screen is frozen or bare. Only a layer
that truly covers every window (the pack opening) takes a full hold and pauses the video.

## 3. What the design holds

- **The still haze and the loop agree.** The loop's frame at time 0 is the still mask: its 99.9th percentile within
  6/255 and its mean within 1/255, with its largest difference recorded. So the fade from still to moving shows nothing
  jump, and the fallback is the same haze at rest. (Amended 2026-12-10 by the owner's answer to #1522: this said "within
  the bake's dither (3/255)", which a lossy AV1 encode cannot hold at any size near the budget; a few pixels at the sharp
  layers' lit edges stay 10 to 20/255 apart, for the moment of a 400ms fade.)
- **The contrast guard holds every frame.** `tools/check-glass-contrast.mjs` trusts each layer's cap (`max` in
  `haze.ts`). The loop is rendered by the same shader, whose last statement is that clamp, and the draw clamps each
  layer's decoded alpha at the same cap, so no frame shows more whatever the codec does. A check holds the frames drawn
  before encoding at or under the cap, and holds that the draw clamps; the manifest also records the decoded peak.
  (Amended 2026-12-10 by the owner's answer to #1522: the encode overshoots a cap by up to 18/255 at a sharp edge, so
  the clamp moved into the draw.)
- **One clock.** Every canvas draws the same video's current frame, so a popover's haze is in step with the page's. A
  held canvas is hidden and draws nothing; when it is let go, it fades in at the video's current frame over the screen
  duration (§2.6, amended by #1528: this said a held canvas keeps the frame it stood at).
- **Nothing is drawn that nobody sees.** The video pauses while the document is hidden, while a full-screen layer holds
  the smoke, and whenever no canvas that is not held is mounted. At
  Smoke `off` the video is never fetched.
- **The masks stay.** Every page still ships the still masks for the fallback and for the first paint. The loop adds
  0.79 MB (wide) and the narrow loop's size, each fetched once and cached.
  (Amended 2026-12-11 by `docs/plans/2026-12-11-haze-vp9-design.md`: a device fetches one source of each loop, the
  first it decodes well, held to the same budget whichever codec it is.)

## 4. The layers

The loop's files, its manifest and the recipe hash it was rendered from are the instance's content
(`instances/divided-world/ui/`), supplied through `GlassTheme.smoke.field` as a new optional `motion`. The player of the
loop, its canvases and its fallback test are the engine's (`engine/ui/glass/`). An instance that supplies no `motion`
draws 2a's still haze, without a slide.

## 5. Masks, ways out, copy

Nothing here reads or reveals a private fact: the haze is the same for every player. It adds no state a player, a
character or a post can be put in. Settings describes the Smoke preference in plain words; where that copy mentions
the drift, it is brought in line (Task 9 of the plan).

## 6. Open

- **The narrow loop's size.** Not yet rendered. The plan holds it under a budget (0.6 MB) and stops the build if it
  comes out over.
- **The cost with a GPU.** The prototype could not measure it in a container with no GPU. The owner checks the
  prototype page on a desktop and a phone (60 frames a second held). The plan's last task measures it on the build.
</content>
</invoke>
