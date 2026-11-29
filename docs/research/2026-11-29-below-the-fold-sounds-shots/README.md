Record, written 2026-11-29.

What the owner asked to see for the below-the-fold sounds design (docs/plans/2026-11-29-below-the-fold-sounds-design.md, items 5, 8 and 9): the fold shutting with its sound caption showing, and the jolt of the board's parts on the slam. Taken by a throwaway Playwright script in headless Chromium against the end-to-end build's demo app (a thread of the General board, post 1 given the Below the Fold card by another character), with Game sounds on and motion set to full. The audio itself does not play headless; the captions do, because a caption follows the play. The script is not committed.

## Files

- fold-shutting-desktop.png: 1280 by 800, one frame of a CDP screencast (Page.startScreencast, png, maxWidth 2560, maxHeight 1600) started before the close press, taken from the frames that arrived within about 400 ms after it. The screencast delivered 1280 by 800 frames, not 2560 by 1600, so this one is at scale 1 even though the page ran at device scale 2; a page.screenshot reaches 2x but is too slow to catch the shutting. The row is visibly part-way shut (the post's body is tapering toward its bar) with the caption "A heavy metal door slams shut" showing above the HUD.
- fold-shutting-phone.png: an iPhone 13 profile (390 wide, scale 3). Here the capture landed mid-shut: the row's bar is drawn and the post's body is still being shut away under it. Both captions ("creaks open", "slams shut") stand above the HUD.
- jolt-strip.png: eleven crops (top-left 640 by 300 px of the desktop page: the banner, the nav and the start of the page), left to right at samples 400, 430, ... 700 ms after the close press. At each sample the jolt's animations were paused and read, so a crop is that instant. The shake is 1 to 3 px, so it is hard to see by eye: read the numbers below, not the pictures. The first crop is before the jolt starts.

## What moves

The banner, the nav, the page and the footer, together, by the same offset (they are the four parts marked data-kb-jolt). Measured every animation frame, the peak was 0.79 px sideways and 3.16 px up or down (two runs: 0.79/3.15 and 0.79/3.17). The keyframes themselves peak at 4.44 px up or down and 1.11 px sideways (amplitude 5 px, first of eight offsets), but headless Chromium's frames are about 30 ms apart here, which steps over that first peak, so 3.16 px is the largest offset a frame actually showed. The jolt starts 410 ms after the press, as designed. Measured inside the page, from a capturing click listener on the press to the first `Element.animate` call on a `[data-kb-jolt]` element (wrapped in an init script), over 3 runs: 414.6, 416.1 and 415.2 ms (the 410 ms slam delay plus about 5 ms of timer and render). The earlier 455 to 490 ms was the sampling rig, not the effect: it only saw a moving banner on a rAF frame, which in headless Chromium lands up to a few frames after the start, and the first frames of the jolt have almost no offset. The jolt runs 260 ms, so it is over by about 675 ms; afterward no part has a transform.

## What stays still

The HUD (transform 0, top at 611.56 px at every sample) and the caption bar (transform 0, top at 503 px at every sample): the glass holds while the board moves.

## Samples

| sample (ms after the close press) | jolt clock (ms) | banner, page, footer, nav (tx, ty px) | HUD (tx, ty) | caption bar (tx, ty) |
|---|---|---|---|---|
| 400 | not started | 0.00, 0.00 | 0, 0 | 0, 0 |
| 430 | 0 | 0.00, 0.00 | 0, 0 | 0, 0 |
| 460 | 0 | 0.00, 0.00 | 0, 0 | 0, 0 |
| 490 | 33 | -0.79, 3.16 | 0, 0 | 0, 0 |
| 520 | 83 | -0.62, 2.49 | 0, 0 | 0, 0 |
| 550 | 83 | -0.62, 2.50 | 0, 0 | 0, 0 |
| 580 | 117 | 0.64, -2.58 | 0, 0 | 0, 0 |
| 610 | 167 | 0.19, -0.77 | 0, 0 | 0, 0 |
| 640 | 150 | -0.37, 1.46 | 0, 0 | 0, 0 |
| 670 | 233 | 0.13, -0.52 | 0, 0 | 0, 0 |
| 700 | 233 | 0.13, -0.52 | 0, 0 | 0, 0 |
The jolt clock is the animation's own currentTime when paused; samples that read the same clock (83, 233) were paused within one frame of each other. Offsets are the computed matrix translation.
