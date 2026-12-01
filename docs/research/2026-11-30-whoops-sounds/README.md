Record, written 2026-11-30.

# The sponge's sounds and Whoops!'s ink: the cuts

Sixteen cuts from six ElevenLabs Sound Effects recordings the owner supplied on 2026-11-30, auditioned with the owner
in Storybook on Whoops! and kept for `docs/plans/2026-11-30-whoops-graffiti-sounds-design.md`. The build moves them into
`instances/divided-world/ui/sounds/` (plan Task 2). The `sponge-` files are the sponge's, which Whoops! and Graffiti
share; the `whoops-` files are Whoops!'s ink alone.

Each was cut from a 48 kHz decode, its peak brought to −3 dBFS (the game levels it after, by its measured loudness),
and encoded as a 160 kbps MP3. A one-shot has a 5 ms fade in and a short fade out. A loop has its last stretch
crossfaded (equal power) into its first, so it repeats with no seam; the swipe's room was added by circular
convolution, so its tail wraps into its head too.

| File | Cut from | How |
|---|---|---|
| `sponge-scrub-slow-1.mp3` to `-6.mp3` | "Wet, soapy sponge sc…" 2.22–2.67, 2.67–3.17, 3.17–3.63, 3.63–4.12, 4.12–4.57, 4.57–5.07 s | The six slow strokes, each one full stroke of the sponge. 30 ms fade out. |
| `sponge-scrub-fast-1.mp3` to `-4.mp3` | The same, 6.10–6.37, 6.35–6.62, 6.85–7.07, 7.27–7.52 s | Four of the quick strokes at the end. 20 ms fade out. |
| `sponge-drag-loop.mp3` | "dragging a wet soapy…" 0.2–4.8 s | A steady texture throughout; 0.2 s crossfade. |
| `sponge-swipe-loop.mp3` | The six slow strokes above, chained | Each stroke given 120 ms ramps and overlapped by 120 ms, the chain looped with a 120 ms crossfade, then a small room (0.5 s of decaying noise, 35% wet). The owner's pick of three (2026-11-30): "more of that metallic noise in there, almost like the harsher motion is making the metal post echo the friction". The others were the drag a quarter and a half again as fast, brightened, in a small and a larger room. |
| `sponge-pops-loop.mp3` | "Gentle popping of ti…" 0.15–4.95 s | The whole take, looped with a 0.15 s crossfade. |
| `sponge-drips-loop.mp3` | "A wet sponge drips a…" 0–3.9 s | Scattered drips. The burst of extra dripping from 3.95 s to the end is left out (the owner: "extra dripping … that should be cut out"). 30 ms crossfade, in the quiet before the cut. |
| `whoops-goop-loop.mp3` | "Thick viscous wet go…" 0.92–3.62 s | Looped with a 0.15 s crossfade. |
| `whoops-splat.mp3` | The same, 3.64–4.32 s | The loudest blob in the take. 80 ms fade out. |

The four fast strokes are under the 400 ms that ffmpeg's `ebur128` needs for an integrated reading, so they measure
at −70 LUFS and their gain is set by their peak alone, as Autocorrect's short cuts are. The owner heard them so, at a
`level` of 0.5.

The owner found the pops and the goop "too loud as-is" before they were leveled: both recordings are quiet (−44 and
−40 LUFS) and the game brings every file to −18 LUFS, so their quietness is set by `level` (0.25 and 0.4), not by the
file. The drips measure −29.9 LUFS with a −3.2 dBFS peak, so the game can raise them only to the −1 dBFS ceiling: about
2 dB.

2026-11-30: the scrub takes and the swipe loop were removed and the drips replaced by the denoised copy, by docs/plans/2026-11-30-sponge-friction-design.md.
