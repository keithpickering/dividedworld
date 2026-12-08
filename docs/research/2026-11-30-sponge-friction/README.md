Record, written 2026-11-30.

# The sponge's drips, denoised

`sponge-drips-loop.mp3` here is `instances/divided-world/ui/sounds/sponge-drips-loop.mp3` as it was on main on
2026-11-30, with its hiss reduced by 12 dB. The owner heard it in place, in the friction audition
(`docs/plans/2026-11-30-sponge-friction-design.md`), and chose it over the original and over a 20 dB version.

It is derived from an ElevenLabs Sound Effects recording the owner supplied, so it carries the original's terms (the
manifest entry in `instances/divided-world/ui/sounds/sounds.json`) and is not offered under the folder's regular terms.

## How it was made

`gate.py` is a spectral gate, the method of Audacity's Noise Reduction. It learns the noise's spectrum from the quiet
stretch between 3.3 s and 3.8 s, then lowers each frequency bin that sits near that floor, by at most the reduction
given. It wraps around the file's end, so the loop's seam stays seamless. The commands:

```
ffmpeg -i sponge-drips-loop.mp3 -f f32le -ac 2 -ar 48000 drips.f32
python -I gate.py drips.f32 gated.f32 48000 3.3 3.8 12
ffmpeg -f f32le -ac 2 -ar 48000 -i gated.f32 -c:a libmp3lame -b:a 160k sponge-drips-loop.mp3
```

Measured in 100 ms windows, the bed between drips fell from about −42 dB to about −54 dB, and the drips' peaks kept
their levels (−27 to −29 dB). ffmpeg's `ebur128` gives −30.8 LUFS and a −3.8 dBFS peak, against the original's −29.9
LUFS and −3.2 dBFS.
