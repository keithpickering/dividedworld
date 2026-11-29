# Tune It Out's clips: their sound, their subtitles, and segments up to a minute: design

Record, written 2026-11-29. A design session with the owner, in four rounds. It is the next step for Tune It Out's other
channels (`docs/plans/2026-11-27-season-two-cards-design.md`, section 4.3) and changes that section where section 7
below says so. The 2026-11-27 design is left as written. Its plan is `docs/plans/2026-11-29-tune-it-out-clips-plan.md`.

The owner's words that started it: "When we wire clip sound it would be nice to add support for regular SRT-style
subtitles to show them over time for dialogue. Which we can't do much of at 12 seconds - up to about a minute would be
great if we can swing it."

## 0. Where it starts

- `instances/divided-world/ui/tune-it-out/channels.ts` lists three placeholder channels, drawn on a canvas and voiced by
  loops generated in the page (`audio.ts`). A channel may carry a `video` (webm and mp4 sources). Today that clip plays
  **muted**, and its own sound is not built (see the file's header).
- `Cover.tsx` (`TvSet`) loads only the channel nearest the fine-tuning dial, and only while the post is near the view.
  Its `<video>` is `muted loop preload="auto"`. A channel's sound is a `useSound().loop(slot)` whose gain the set puts at
  share in view × (1 − snow) × (1 − 0.6 × roll), against the hiss at share in view × snow.
- A channel slips after `tuneItOut.segmentMs` (12 000 ms, bounded 3 000 to 20 000 by `cards/tune-it-out.ts`) of
  clear watching: its station moves, the snow surges, and the reader is left on static.
- The set has `tuneItOut.channels` (3) false stations, and station *i* always plays `channelAt(i)`, so only the
  first three channels in the list are ever seen.
- The engine's mixer (`engine/ui/audio/mixer.ts`) plays only decoded buffers. It cannot take a media element.

## 1. Clip sound

**Decided** (the owner: "Agree with both").

- **The video element itself is routed through Web Audio.** The engine's mixer gains one call that takes a media
  element (`createMediaElementSource`), connects it through a gain of its own to a bus, and returns the handle a loop
  gives (`setGain`, `stop`). `useSound()` gains the matching `element(el, { id, caption })`. It names no card and no
  instance. Picture and sound are one file, so they cannot drift apart, and nothing more is shipped.
- **The set mixes it exactly as it mixes the placeholder loop today**, against the hiss by the dials. The clip's sound
  goes on the game bus, so the reader's game-sound setting rules it, and the limiter presses it with everything else.
- **Muted until the mixer is unlocked.** The element stays `muted` until the mixer has a running context and the element
  is attached to it, so the browser's autoplay rules still let the picture run before a gesture. Then the engine unmutes
  it into the graph. Once attached, its sound reaches the speakers only through the graph. A context that cannot make a
  media source leaves the element muted: the picture plays silent and the caption still shows.
- **A bus turned off does not end it**, unlike a buffer loop: the element keeps playing its picture, and its bus's level
  is 0. Its caption follows its gain as a game loop's does on the captions-with-sound-off path.
- **The caption bar** holds the clip's own one-line bracketed caption ("[a cartoon: two voices argue]") under the
  handle's `id` while the gain is above `HELD_FROM` (0.15), as a loop's is. Dialogue goes in the subtitles (section 2),
  never in the bar. A drawn placeholder channel keeps its generated loop and its caption as they are.
- **Weighed:**
  - A separate audio file per clip, decoded as a buffer and started with the video. It ships the sound twice, and on a
    minute-long clip it drifts out of sync whenever the video stalls.
  - The element's own `volume`. That would go round the mixer, so the sound setting, the limiter and the caption bar
    would not rule it. The 2026-11-27 design already says no to that.

## 2. Subtitles

**Decided** (the owner: "Agreed with all recommendations").

- **The owner writes `.srt` files, and the set draws the cues itself, from the video's `currentTime`.** A cue is
  drawn on the channel's layer of the screen, above the clip and **under the snow**, as burned-in subtitles are. So the
  snow veils the words exactly as it veils the picture, and as the hiss veils the voice. A channel's picture does not
  roll, so its subtitles do not either. Under reduced motion nothing about them changes: they are still words under a
  still snow pattern.
- **Everyone sees them, whatever their sound setting**, like subtitles burned into a broadcast.
- **Accessibility, under "An accessible path costs what the obstacle costs".** A channel is a decoy, not the post. A
  reader with sound on hears its dialogue through hiss in proportion to the fine tuning. A reader with sound off reads
  it through snow in the same proportion. That is the same challenge either way, and no way round it. The screen stays
  `aria-hidden`, and cues are not announced, so a live region is not fired every few seconds by a decoy. The status line
  and the caption bar keep the channel's one-line caption, which describes the sound. The subtitles carry the words.
- **Placement.** A cue is centered over the screen's picture, above the status bubble (`.dw-tune-cap`) at the screen's
  foot, so the two never overlap. On a phone it is also above the panel's height. It is white on a translucent black
  band, in the set's own sans, sized to the screen (like the drawn channels' type), at most two lines.
- **The parser** (`srt.ts`) is plain TypeScript with no dependency, pure and shared by the page and the build check:
  - blocks separated by blank lines, each an index line, a `HH:MM:SS,mmm --> HH:MM:SS,mmm` line, then text lines;
  - a BOM and `\r\n` are taken;
  - line breaks are kept, `<i>…</i>` is kept as italic, and every other tag is stripped;
  - it returns cues in seconds, or the faults it found, each naming its block.
  
  The set finds the cue showing at `currentTime` by a binary search over the cues.
- **Loading.** An `.srt` sits beside its clip, is imported by URL, and is fetched only when its clip's `<video>` is
  mounted (nearest the dials, post near the view), once per page. So no subtitles go into the page's bundle.
- **Weighed:**
  - Drawn above the snow, always crisp, like a closed-caption decoder. Then a sound-off reader would get a cleaner
    channel than a sound-on reader does, which is a way round the obstacle.
  - Drawn above the snow, with letters garbled by the snow. That is a second difficulty curve to tune, and it reads as a
    fault.
  - Shown only with sound off.
  - **WebVTT through `<track>`.** Browsers do not take SRT in a `<track>`, so it needs a conversion step. Native cue
    rendering differs by browser and is hard to place against the status bubble, and it would be untestable under node.
    The browsers' caption-styling preferences it would bring are worth little on cues that are decoys behind snow.

## 3. Segments up to about a minute

**Decided** (the owner: "Agreed with recs. 60 doesn't have to be a hard cap, more a guideline. 75 would be fine").

- **The length.** About a minute is the guideline the docs give the owner. The build check's hard limit is **75 s**.
- **What it costs.** At 360p mono, animation runs about 200 kbps as webm (VP9 and Opus), about 1.5 MB a minute, and
  about 300 kbps as mp4 (H.264 and AAC), about 2.25 MB a minute. The caps, scaled to 75 s with some headroom, are
  **webm ≤ 2.5 MB** and **mp4 ≤ 3.5 MB** per clip.
- **Loading keeps its rules.** Nothing loads until the post nears the view, and then only the channel nearest the dials,
  but with **`preload="metadata"`** in place of `preload="auto"`. The browser fetches the rest as the clip plays, by
  range requests, so what a reader downloads follows what they watch, not the clip's length. Flicking past a channel
  costs a few hundred KB at most. For this to work, the mp4 is written with its index at the front (`+faststart`) and the
  webm with its cues at the front (section 4).
- **The slip is the clip's own end.** A clip no longer loops: when it ends, the signal slips, as a drawn channel's does
  now (roll, snow surge, the station moves). A clip tuned away from mid-way pauses, and carries on from where it was if
  the reader comes back while the set is mounted. Once it has slipped, finding the channel again starts it over. So a
  reader watches at most one segment before they are kicked along, and nothing past the segment is shipped: the owner's
  "kick people to another channel if they try to watch a whole 2 hour movie" still holds.
- **`tuneItOut.segmentMs` stays as it is** (12 000, bounded 3 000 to 20 000): the slip timer for drawn channels alone.
  No setting changes shape, so this lands in one release.
- **At a busy instance's scale.** A thread with many tuned posts still streams only for a set whose dials sit on a clip,
  and its posts near the view fetch only metadata. What grows with readers is bandwidth: static files from the CDN, at
  about 2 MB per minute a reader actually watches. For example, 200 readers who each watch 5 minutes of channels a day
  come to about 60 GB a month. No database row, function or Realtime event is touched.
- **Weighed:**
  - `preload="auto"`, which may pull a whole clip the moment the dials drift near its channel.
  - One timer for every channel, with `segmentMs`'s bound raised to 60 s. That would widen a bound, which must land over
    two releases (`docs/plans/2026-11-27-release-order-design.md`), and a clip shorter than the timer would loop before
    it slipped.

## 4. How the owner adds a clip

**Decided** (the owner: "Looks good to me").

- **The folder** is `instances/divided-world/ui/tune-it-out/clips/`. Each clip has:
  - `<key>.webm` and `<key>.mp4`, the key in kebab case;
  - an optional `<key>.srt`, times counted from the clip's own start (no `.srt` means no dialogue);
  - a row in `clips.json`: `{ key, caption, source, start, end, duration, webm, mp4 }`, where `caption` is the
    bracketed one-liner, `source`, `start` and `end` say where it was cut from, `duration` is in seconds, and `webm` and
    `mp4` are each `{ bytes, sha256 }`;
  - a row for each of its two video files in the folder's `CREDITS.md`, with source, terms and what in it is not ours.
    `tools/check-licenses.mjs` already requires those rows.
  
  `channels.ts` picks the files up with a Vite glob, so adding a clip is files and a manifest row, with no TypeScript
  edit.
- **Cutting** is `tools/cut-clip.mjs <source> <start> <end> <key> [--caption "[…]"]`, run by hand with ffmpeg, outside
  the build, as `tools/measure-sounds.mjs` is. It:
  - writes both files at 360p (`scale=-2:360`) in mono;
  - writes the webm as VP9 at about 180 kbps with Opus at 40 kbps, its cues at the front;
  - writes the mp4 as H.264 Main at about 260 kbps with AAC at 48 kbps, `+faststart`;
  - normalizes the audio with `loudnorm` to the sounds' `TARGET_LUFS` (−18) with a true peak of −1, so clips match each
    other and the hiss;
  - writes or updates the clip's `clips.json` row, filling `duration` (from ffprobe), `bytes` and `sha256`;
  - refuses a cut longer than 75 s, and says so with no ffmpeg on the path, changing nothing.
  
  The `.srt` and the `CREDITS.md` rows are the owner's, by hand.
- **Which channels a reader sees: dealt from the whole library.** Each reader's set deals a channel from the library
  to each of its stations at random, with no channel twice while the library has enough, and keeps the deal with the
  station in their browser (`readerMemory`). So with ten clips, each post and each reader gets a different lineup. While
  the folder holds no clips, the three drawn placeholders are the library. Once one clip is there, the clips are the
  library and the placeholders are not dealt. A kept set from before the deal, or one whose dealt key the library no
  longer holds, is dealt again for the stations that need it. **A station that slips is also dealt a fresh channel**,
  so the slip changes what is on as well as where it is. This was the session's proposal, which the owner kept in the PR's
  review ("Agreed with the recommendations"). The deal lives in the reader's
  browser, not in a setting, so nothing here lands over two releases.
- **The guard** is `tools/check-clips.mjs` with its self-test `tools/test-clips.mjs`, both in `STEPS`. It fails on:
  - a file in `clips/` with no manifest row, or a row missing its webm or its mp4;
  - a stray file (anything but `.webm`, `.mp4`, `.srt`, `clips.json`, `CREDITS.md`), or a folder inside `clips/`;
  - a key that is not kebab case, or two rows with one key;
  - a caption that is blank or not in `[brackets]`, or a blank `source`;
  - a duration over 75 s, read from the files themselves: the mp4's `mvhd` box and the webm's Segment Info `Duration`
    with its `TimecodeScale`, in plain JavaScript, so the build needs no decoder;
  - a manifest `duration` more than 0.5 s from either file's, or webm and mp4 more than 0.5 s apart;
  - a webm over 2.5 MB or an mp4 over 3.5 MB;
  - a `bytes` or `sha256` that does not match the file;
  - a malformed `.srt`: a bad timestamp, an end before its start, cues out of order or overlapping, an empty cue, or a
    cue ending past the clip's duration;
  - an `.srt` with no clip.
  
  It reads the `.srt` files with the same `srt.ts` the set uses, so the build and the page cannot disagree. Credits stay
  `check-licenses.mjs`'s, so they are not checked twice. An empty folder (only a `clips.json` of `[]` and a
  `CREDITS.md`) passes, and so does a repository with no `clips/` folder.

## 5. Ways out, the masks and the layers

- **Ways out.** No state is added. A clip that ends slips the reader along, as a drawn channel does. The set's own way
  out (the reader's two dials, kept as they go and done on every device once locked, or an admin) is unchanged.
- **The masks.** A clip, its subtitles and the manifest are the instance's own static files, the same for every reader,
  and loading them tells no other host who read what. The deal is random per reader in their browser and sent nowhere.
  Nothing here is computed from a private fact, and no request, payload, Realtime event or timing is added.
- **The layers.**
  - Engine: the mixer's element call, `AudioContextLike.createMediaElementSource`, and `useSound().element`. None of it
    names a card or an instance.
  - Instance: everything else: `srt.ts`, the subtitle layer, the deal, the clip slip, `clips/`, the glob in
    `channels.ts`, `tools/cut-clip.mjs` and the guard.
  - The tools read `instances/*/ui/tune-it-out/clips/`, but nothing in `engine/` reads them.

## 6. Copy

- The card's rules text, its log line and the set's how-to line ("Fine tuning clears the snow…") are unchanged.
- Each clip's caption is the owner's, in brackets and American English, written as the drawn channels' are
  ("[weather map: lounge music]").
- No word of Gabe's changes.

## 7. What this changes in the 2026-11-27 design, section 4.3

- "Segments that slip": a segment is **up to about a minute (75 s at most)**, not about 12 seconds, and a clip's slip
  is its **own end**. `segmentMs` times the drawn channels alone. The sizes are about 1.5 MB webm and 2.25 MB mp4 a
  minute, capped at 2.5 MB and 3.5 MB.
- "Loading": the nearest channel's clip loads **metadata first**, and the rest as it plays.
- "Sound": a clip's own sound is **the video element routed through the mixer**. It is no longer a separate loop.
- New: **subtitles** from an `.srt` beside the clip, drawn under the snow (section 2).
- New: the stations are **dealt from the whole library** per reader (section 4).
- "Where they come from" and "Until the clips arrive" are unchanged. The clips themselves remain open, as section 11
  of that design says.

## 8. Reduced motion and a playing clip

**Decided** (the owner, in the PR's review: "Agreed with the recommendations"). **A clip keeps playing under reduced
motion**, as it does today. A clip is the broadcast picture, not motion the effect adds. The snow and the roll already
follow reduced motion: the snow is a still pattern that thins, and the hold is a tear line that straightens. Holding the
clip still would hand those readers a different channel from everyone else's, with no dialogue to follow and no end to
be kicked along by, and "An accessible path costs what the obstacle costs" asks for the same challenge for every
reader. A drawn placeholder channel stays one still picture under reduced motion, as now. Its drawing is motion the effect adds.

## 9. Open

- **The clips** themselves: the owner's to cut with `tools/cut-clip.mjs` and to credit. The plan ships the machinery and
  a test fixture, and no clip. Until the first clip lands, the drawn placeholders play as today.
