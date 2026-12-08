Record, written 2026-11-30.

# Autocorrect's sounds: the cuts

Seven cuts from three ElevenLabs Sound Effects recordings the owner supplied on 2026-11-30, auditioned with the owner in a
design session and kept for `docs/plans/2026-11-30-autocorrect-sounds-design.md`. The build moves them into
`instances/divided-world/ui/sounds/` (plan Task 1). Each has a 5 ms fade in and a short fade out, and was leveled to
−18 LUFS with its peak no higher than −1 dBFS before it was kept, as the game levels its sounds.

| File | Cut from | Notes |
|---|---|---|
| `autocorrect-peek-slow-start.mp3` | "Slow ripping sound" 0–1.45 s | The bright opening, raised 25 dB. |
| `autocorrect-peek-slow-loop.mp3` | "Slow ripping sound" 2.40–4.95 s | The owner's pick, "A": +15 dB, a limiter at 0.7 (attack 2 ms, release 150 ms), about −27 LUFS. A version at −21 LUFS was "too in your ear". |
| `autocorrect-peek-fast-1.mp3` | "Masking tape quickly" 0.10–0.50 s | The first quick pull. |
| `autocorrect-peek-fast-2.mp3` | "Masking tape quickly" 0.60–0.98 s | The second quick pull. |
| `autocorrect-roll-loop.mp3` | "Masking tape being s…" 0.45–4.25 s | Rolling. Loops with a 0.15 s crossfade without a bump. |
| `autocorrect-pick.mp3` | "Masking tape being s…" 5.10–5.56 s | The corner coming up. |
| `autocorrect-tear.mp3` | "Masking tape being s…" 5.64–6.02 s | The sharpest burst in the recording. |

The three shortest cuts (both quick pulls and the tear) are under the 400 ms that ffmpeg's `ebur128` needs for an
integrated reading, so they measure at −70 LUFS and their gain is set by their peak alone: they play at the −1 dBFS
ceiling. The owner heard them at that level and kept them.
