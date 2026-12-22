# AdFlock's toys, sounds and music: the design session's record

Record, written 2026-12-19.

What the design session of 2026-12-19 made while it designed AdFlock's toys, sounds and music with the owner
(`docs/plans/2026-12-19-adflock-toys-design.md`). Nothing here is product code, and nothing imports it.

## `mockups/`

- `placeholders.html` and `ads.png`: the eleven placeholder ads of `instances/divided-world/ui/adflock/ads.ts` as they
  stood on 2026-12-19, drawn with the live `adflock.css`. The container that drew the picture had no Tahoma, so its
  words fall back to another sans-serif.
- `size.html` and `size.png`: where a toy lives. The owner chose B, an ad with a size of its own.
- `toys.html` and `toys.png`: the four toy ads with the copy the owner approved, and the keygen look. The holes of the
  whack stage are drawn roughly; the stage's look is the build's.
- `wig1.png`, `wig2.png`: the Wiggler of the front door's sheet (`instances/divided-world/ui/front-door/wiggler-sheet.gif`,
  its Example panel) at 1x and 2x, cut for the mockups.

## `sounds/`

`sketch.py` synthesizes four alert sounds with numpy, and the four WAVs are what it wrote: `alert-chord.wav` (a struck
FM chord), `alert-ding.wav` (one bell), `alert-chimes.wav` (four falling bells) and `alert-error.wav` (a low double
thunk). Each goes through the board click's "sound card": the mean of each pair of samples, rounded to a multiple of
1/127 (22 kHz, 8 bits). They are original: synthesized from numbers, with no recording and no copy of any system's
sound. The owner, 2026-12-19: "I think these ones will work fine." They are the starting values of the build's bench.

## `music/`

`source/` holds the owner's two tracks, made with ElevenLabs on the owner's paid plan and uploaded on 2026-12-19:
`cracktro-mayhem.mp3` and `cracktro-overdrive.mp3`. Each is 60 s at 140 BPM, with bar 0's downbeat at about 0.021 s: an
8-bar intro, then the main section. Mayhem has a three-bar breakdown at bars 23 to 25 and fades out from bar 32;
Overdrive runs to the end.

`cut.py` cuts them into `mayhem.mp3` and `overdrive.mp3`, the files the build ships. Each file runs from 0 s to the
start of bar 32, less 20 ms. Its loop runs from the start of bar 8, less 20 ms, to the file's end, which is 24 bars
(41.143 s). The seam is baked into the file's last 20 ms, an equal-power crossfade into the 20 ms before the loop's
start, so the wrap is continuous and the intro runs into the loop untouched. Each is LAME MP3 at 128 kbps, 879,012
bytes.

| File | Samples (44.1 kHz) | Loop from |
|---|---|---|
| `mayhem.mp3` | 2,419,262 | sample 604,862 (13.715692 s) |
| `overdrive.mp3` | 2,419,359 | sample 604,959 (13.717891 s) |

Checked in this container's Chromium (`OfflineAudioContext`, 2026-12-19): each decodes to exactly the samples above,
so the LAME header's delay and padding are trimmed and the loop has no gap. Rendered through an
`AudioBufferSourceNode` with `loopStart` at the loop's second and `loopEnd` at the file's end, the step at the wrap was
0.107 (Mayhem) and 0.005 (Overdrive) of full scale, inside each track's 99th percentile of sample-to-sample steps (0.169
and 0.140). Safari and Firefox were not checked.

## `bench.html`

The page the build's sounds are tuned on; it opens by itself in a browser, with no imports and no engine code. It has a
panel for each of the thirteen sounds `instances/divided-world/ui/sounds/adflock/make.mjs` writes (the four alerts, the
Wiggler's squeak, growl, stomp loop and whoosh, the keygen's blip, the bonk, the whiff, the fanfare and the wah-wah): each
sound's numbers are sliders (or typed), Play renders the sound in the page and plays it, and the panel's last line is its
values, ready to paste over the sound's own line in `PARAMS` in `make.mjs`. The page's synthesis is `make.mjs`'s own,
character for character (`instances/divided-world/ui/adflock-sounds.test.ts` holds that), and every sound goes through the
same sound card, so what the bench plays is what the script writes. The four alerts start at `sounds/sketch.py`'s values,
which the owner approved; `make.mjs`'s ports of them differ from `sounds/alert-*.wav` by one step of the 16-bit scale at
most (the WAV writer's rounding). The other nine are first drafts for the owner to tune. Rate plays a sound faster or
slower, as the Wiggler's squeak is played (1 to 1.4) and a dodge (1.5). The stomp loops until stopped.
