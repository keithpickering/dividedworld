# A test clip for Tune It Out

These files are a fixture for the tests, never a channel: nothing under `tools/` is in the page's library, which is
only `instances/divided-world/ui/tune-it-out/clips/`. They are ours, made from ffmpeg's own test pattern and tone, so
they carry the repository's terms and show no one else's work.

`tools/test-clips.mjs` runs `tools/check-clips.mjs` over them, so its duration readers are driven over the files ffmpeg
really writes and not only over hand-made boxes. The browser shots in
`docs/research/2026-11-29-tune-it-out-clips-shots/` play them.

They were made with `tools/cut-clip.mjs`, the owner's own tool, from a six-second source:

```
ffmpeg -f lavfi -i "smptebars=size=640x360:rate=24" -f lavfi -i "sine=frequency=330:sample_rate=48000" \
  -t 6 -pix_fmt yuv420p source.mp4
node --experimental-strip-types --no-warnings=ExperimentalWarning tools/cut-clip.mjs source.mp4 0 5 test-pattern \
  --caption "[color bars: a steady tone]" --root <a scratch copy of the repository's layout>
```

`clips.json` is the row the tool wrote, with its `source` rewritten to say where the clip came from.
`test-pattern.srt` was written by hand, as the owner writes one.
