# Adding a Tune It Out clip

How the owner adds a clip to Divided World's Tune It Out. A clip is two files, `<key>.webm` and `<key>.mp4`, a row in
`clips.json`, and, if it speaks, a `<key>.srt` beside them.
`instances/divided-world/ui/tune-it-out/channels.ts` picks the files up with a Vite glob, so a new clip needs no
TypeScript edit.

**How long.** About a minute is the guideline. The hard limit is 75 seconds, and the cut tool and
`tools/check-clips.mjs` both refuse more. The caps are 2.5 MB for a webm and 3.5 MB for an mp4. At the tool's bitrates
a minute fits well under both.

1. **Cut it.** With ffmpeg on your path, run
   `node --experimental-strip-types --no-warnings=ExperimentalWarning tools/cut-clip.mjs <source> <start> <end> <key>`
   from the repository root. The times are `SS`, `MM:SS` or `HH:MM:SS.mmm`; the key is kebab case, such as
   `kitchen-argument`. It writes both files at 360p, mono, loudness-matched to the sounds, and the clip's row in
   `clips.json` with its duration, sizes and checksums. Add `--caption "[...]"` to set the caption now. The tool
   changes nothing if anything fails: an end past the end of the source is refused, and a re-cut replaces the old
   files only once both new ones are made. It ends by running `tools/check-clips.mjs` and exits with that check's exit
   code, so a fresh cut exits 1 until the caption is set (step 3), because the check refuses `[TODO]`.
2. **Write the subtitles**, if the clip speaks, as `<key>.srt` beside the files, timed from the clip's own start (the
   first second of the clip is `00:00:00,000`, whatever the source's time was). Cues are numbered, in order, never
   overlapping, and none ends after the clip does. Two cues:

   ```
   1
   00:00:01,200 --> 00:00:03,400
   Did you hear that?

   2
   00:00:04,000 --> 00:00:06,500
   Hear what?
   ```

3. **Set the caption** in `clips.json`: the cut tool writes `[TODO]` until you do, and the check refuses it. A caption
   is a short description in `[brackets]`, for a reader who cannot see or hear the clip, such as
   `[Two people argue in a kitchen]`.
4. **Add a `CREDITS.md` row** for each of the two files, in `CREDITS.md` beside this one. Its table has the columns
   File | Source | Terms | Not ours, and the file goes in backticks in the first column, which is how
   `tools/check-licenses.mjs` finds it. One row, with placeholders to fill in from where the clip came from:

   ```
   | `kitchen-argument.webm` | <where the source came from> | <its terms> | <yes or no> |
   ```

5. **Run `npm run build:ci`.** It must end green before the clip goes anywhere.
