# The cut tool encodes its webm in two passes: plan

Record, written 2026-11-30. Agreed with the owner in the session that added A Very Snuckles Christmas to Tune It Out. One
change, in one PR. No setting, migration or SQL; no deployed database, bucket or connector is touched.

**Why.** `tools/cut-clip.mjs` encoded each file in one pass with only a target bitrate (`-b:v`). A one-pass encoder only
estimates the rate as it goes, and on footage that is hard to predict it overshoots: the Snuckles clips, with painted
backgrounds and random snowfall, came out at about 430 kbps of VP9 against a 180 kbps target (a 58.5 s webm of 3.2 MB,
over the 2.5 MB cap). The same span in two passes at the same 180 kbps is 1.59 MB. The root cause is the rate control,
so the fix is there, not in trimming a clip to dodge the cap. H.264 ran about 13% over its own target on the same clip
and two passes did not help it (one pass 2.42 MB, two passes 2.53 MB: x264 reported 295 kb/s either way, its I-frames
nearly half the file between held drawings that cost almost nothing), so the mp4 keeps its one pass, well under its
3.5 MB cap.

**The change.** `cutArgs` in `tools/clips/cut.ts` returns a list of ffmpeg runs for a file: one for the mp4, as
now, and two for the webm. Pass 1 reads
the cut with the same seek, scale and codec flags, writes no audio (`-an`) and no file (`-f null -`), and leaves its
statistics at a pass-log prefix the caller gives it. Pass 2 is today's argument list with `-pass 2` and the same prefix.
The bitrates, scale, loudness target, containers and every other flag are
unchanged. `tools/cut-clip.mjs` runs the passes in order with the prefix in its temp directory, so the logs are removed
with it, and a failed pass refuses as a failed cut does now, changing nothing.

**Test first.** `tools/clips/cut.test.ts`'s two argument-list tests are rewritten to the list of runs (two for the webm,
one for the mp4) and run red before the code changes; a new test holds that the webm's pass 1 writes no audio and no file. The clips already in the folder are not
re-cut: they are under their caps and a re-cut would only churn their bytes.
