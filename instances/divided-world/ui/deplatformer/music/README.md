# Deplatformer's music

The tune and the star fanfare of `deplatformer.tune` and `deplatformer.fanfare` (`ui/sounds.ts`), and everything they are made from.

    node instances/divided-world/ui/deplatformer/music/make.mjs

It needs Chromium (Playwright's), `python3` with numpy and `ffmpeg` with libmp3lame, and writes `ui/sounds/music/deplatformer.mp3` and `deplatformer-star.mp3`. Then run `node tools/measure-sounds.mjs`.

- `song.js`: both pieces as notes. The star's tune is original; the background tune is a parody, as its header says: the six notes that open each half of the tune's verse are from Nintendo's Bob-omb Battlefield theme (Super Mario 64), which is not licensed here, and the rest of the melody is its own.
- `music.js`: the band that plays them on one-note samples, through one shared room. It is the bench's file (`docs/research/2026-12-31-deplatformer/`), as are `song.js` and `make-band.py`.
- `make-band.py`: cuts one note from each take into `band.js`. `make.mjs` runs it in a temporary copy of this folder, so `band.js` is not kept.
- `takes/`: the one-note takes, and `ids.json`, their ids.
- `make.mjs`: renders and encodes.

The samples are from ElevenLabs Sound Effects and are under ElevenLabs' terms (`licenses.json`), not offered for reuse. No commercial sample, isolated track or lead sheet is here.

## The loop

The tune is its two-bar opening, one round of 32 bars and the first bar of the round again: 3,561,041 samples at 44,100 Hz (80.75 s). It loops from 6.903084 s (one bar into the first round, less 20 ms)
to its end, which is 3,256,615 samples, one round. The last 20 ms are crossfaded into what comes just before the loop's start. A change to the song moves `loopFrom` in `ui/sounds.ts`.
