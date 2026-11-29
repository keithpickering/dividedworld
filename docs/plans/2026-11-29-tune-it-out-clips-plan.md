# Tune It Out's clips: plan

Record, written 2026-11-29. The plan for `docs/plans/2026-11-29-tune-it-out-clips-design.md`. One build session builds
it in one PR from `main`, in one release. No setting changes shape: `tuneItOut.segmentMs` keeps its bounds. There is
no migration, no SQL, and no deployed database, bucket or connector is touched.

Every task is test first: name the test, record its red run, then write the code. The one check added
(`tools/check-clips.mjs`, Task 3) has its self-test, driven red on each poison listed there before the check is trusted.

**The layers.** Task 1 is the engine's (`engine/ui/audio/`), and names no card and no instance. Tasks 2 to 6 are the
instance's (`instances/divided-world/ui/tune-it-out/`) and its tools (`tools/`). The engine boundary check
(`tools/check-engine-boundary.mjs`) holds that nothing in `engine/` imports from them.

**No clip ships.** The machinery lands with an empty `clips/` folder, so the drawn placeholders keep playing until the
owner cuts the first clip with Task 5's tool. The tests use fixtures: hand-made container bytes in the check's
self-test, and stand-in URLs in the component tests. No media file is added, so `check-licenses.mjs` has nothing new
to declare.

## Task 1: the mixer takes a media element

Model: sonnet

Files: `engine/ui/audio/mixer.ts`, `engine/ui/audio/mixer.test.ts`, `engine/ui/audio/sound.ts`,
`engine/ui/audio/sound.test.tsx`, `engine/ui/audio/test-sound.ts`.

- `mixer.ts`:
  - `AudioContextLike` gains an optional `createMediaElementSource?(el: MediaElementLike): { connect(to: unknown): unknown; disconnect(): unknown }`.
  - Add `MediaElementLike`: `{ muted: boolean }`, the narrow slice the mixer touches.
  - `Mixer` gains `element(el: MediaElementLike, bus: SoundBus, o?: { gain?: number }): LoopHandle`. It returns at once.
    - Until the mixer is unlocked, the handle keeps the latest `setGain` and leaves `el.muted` as it is.
    - At the unlock (or at once if already unlocked), the mixer makes the source once per element, kept in a `WeakMap`,
      because a second `createMediaElementSource` on one element throws. It connects the source through a gain node of
      its own, which starts at 0 and ramps to the kept gain × `o.gain` over at least `EDGE_MS`, into the bus node. Then
      it sets `el.muted = false`.
    - A context with no `createMediaElementSource`, or one that throws, leaves the element muted, and the handle stays
      inert.
    - A bus turned off does **not** stop an element: the bus node's level is 0. No `onStop` fires.
    - `stop(fadeMs)` ramps the gain to 0 and sets `el.muted = true`. A later `element()` for the same element reuses
      its source.
  - The header gains a paragraph for the element.
- `sound.ts`: `SoundPlay` gains `element(el, opts: { id: string; caption: CaptionWords; bus?: SoundBus }): LoopHandle`
  (the bus defaults to `'game'`). Its caption follows the gain as a game loop's does: held under `id` above
  `HELD_FROM`, released below it and at `stop`. On the game bus it stays captioned by gain when the bus is off.
- `test-sound.ts`: the fake context gains `createMediaElementSource`, and `fakeSound()` returns the sources it made.
- **Tests first** (`mixer.test.ts`):
  - an element given before the unlock stays muted and makes no source; at the unlock it gets one source and is
    unmuted, and its gain ramps from 0 to the last `setGain`;
  - a second `element()` of the same element makes no second source;
  - a bus turned off takes the bus level to 0, keeps the element unmuted and attached, and fires no stop;
  - `stop` ramps to 0 and mutes the element;
  - a context with no `createMediaElementSource`, and one whose call throws, leaves the element muted and never throws
    into the caller;
  - a NaN `setGain` is read as 0.
- **Tests first** (`sound.test.tsx`): `element` holds its caption under `id` at a gain of 0.5, and releases it at 0.1
  and at `stop`; with the game bus off, the caption is still held by gain.

## Task 2: the SRT parser

Model: sonnet

Files: new `instances/divided-world/ui/tune-it-out/srt.ts`, new `instances/divided-world/ui/tune-it-out/srt.test.ts`.

- Write `srt.ts` in erasable TypeScript only (no enums, no parameter properties), so that `node --experimental-strip-types`
  runs it from Task 3's check.
- `parseSrt(text: string): { cues: Cue[]; faults: string[] }`:
  - `Cue` is `{ start: number; end: number; lines: CueLine[] }`, in seconds. `CueLine` is `{ text: string; italic: boolean }[]`,
    a line as runs.
  - It takes a leading BOM, `\r\n` and trailing blank lines. Blocks are split on one or more blank lines.
  - A block is an index line (digits), a `HH:MM:SS,mmm --> HH:MM:SS,mmm` line (a `.` accepted for the `,`), then one or
    more text lines.
  - `<i>…</i>` becomes italic runs. Every other tag (`<b>`, `<font …>`, `{\an8}`) is stripped and its text kept.
  - A fault names the block's number and the predicate that failed:
    - "block 3: the timing line is not HH:MM:SS,mmm --> HH:MM:SS,mmm";
    - "block 3: ends before it starts";
    - "block 3: has no text";
    - "block 4: starts before block 3 ends" (out of order or overlapping);
    - "block 2: the index is not a number".
  - The cues are returned even when there are faults, for the check's message. The page uses them only when there are
    none.
- `cueAt(cues: readonly Cue[], t: number): Cue | null`: the cue with `start <= t < end`, by binary search.
- `lastEnd(cues)`: the latest `end`, or 0.
- **Tests first** (`srt.test.ts`):
  - a two-cue file with a BOM and `\r\n` parses to two cues in seconds;
  - a cue's two lines stay two lines;
  - `<i>` makes italic runs, and `<b>x</b>` is `x`;
  - each fault above, on a one-block poison;
  - `cueAt` exactly at a start, just before an end, between cues, before the first and after the last, over 1 000 cues;
  - an empty file has no cues and no faults.

## Task 3: the guard, `check-clips.mjs`, and the empty folder

Model: sonnet

Files: new `tools/check-clips.mjs`, new `tools/test-clips.mjs`, `tools/build.mjs`, new
`instances/divided-world/ui/tune-it-out/clips/clips.json` (`[]`), new
`instances/divided-world/ui/tune-it-out/clips/CREDITS.md`.

- `check-clips.mjs`:
  - It imports `parseSrt` and `lastEnd` from `srt.ts`, so its `STEPS` entries run it with
    `node --experimental-strip-types --no-warnings=ExperimentalWarning`. Add both lines, test before check, beside
    `test-sounds.mjs` and `check-sounds.mjs`.
  - It reads every `instances/*/ui/tune-it-out/clips/` folder under `--root` (default the repository). No instance is
    named in it.
  - It exports `clipsFaults(root)`, and the duration readers `mp4Duration(bytes)` and `webmDuration(bytes)`, both
    pure over a `Uint8Array`, so the self-test drives them over hand-made bytes:
    - `mp4Duration` walks the top-level boxes to `moov`, then `mvhd`, and reads version 0 or 1's timescale and
      duration (32- or 64-bit). It returns null where there is none.
    - `webmDuration` reads EBML element IDs and variable-length sizes to `Segment` (0x18538067), then `Info`
      (0x1549A966). There it reads `TimecodeScale` (0x2AD7B1, default 1 000 000) and `Duration` (0x4489, a 4- or
      8-byte float), in nanoseconds × scale. It returns null where there is none, and takes an unknown-size Segment.
  - The constants are `MOST_SECONDS = 75`, `MOST_WEBM = 2.5 * 1024 * 1024`, `MOST_MP4 = 3.5 * 1024 * 1024` and
    `SLACK = 0.5`.
  - The faults are the design's section 4 list, each naming the file and the predicate.
  - An empty folder passes, and so does a root with no `clips/`.
  - The header carries the design's link and the list.
- `test-clips.mjs`: it writes scratch roots, with a hand-made minimal mp4 (`ftyp` and `moov` › `mvhd`) and a minimal
  webm (EBML header, `Segment` › `Info` › `TimecodeScale` and `Duration`) of a given length. It drives the check red on
  each poison and green on a good clip, with and without an `.srt`:
  1. a `.webm` with no manifest row;
  2. a row with no `.mp4`;
  3. a stray `notes.txt`, and a folder inside `clips/`;
  4. the key `Big_Bunny`, and two rows with one key;
  5. the caption `a cartoon`, and a blank caption or source;
  6. a 76 s clip (both files), and a 75 s one that passes;
  7. a manifest duration of 30 for 31-second files, and a webm 1 s longer than its mp4;
  8. a webm of 2.5 MB + 1 byte, and an mp4 of 3.5 MB + 1 byte (sparse-filled past the boxes);
  9. a `sha256` and a `bytes` that do not match;
  10. an `.srt` with a fault (from Task 2's list), and one whose last cue ends 1 s past the duration;
  11. an `.srt` with no clip;
  12. an mp4 with no `mvhd` and a webm with no `Duration`: each "has no duration the check can read";
  13. `mp4Duration` on a version-1 `mvhd`, and `webmDuration` on an 8-byte float with a non-default scale.
- `clips.json`: `[]`. `CREDITS.md`: a heading, one sentence saying each clip's two files have a row here (source,
  terms, what in it is not ours), and the table's header row: `| File | Source | Terms | Not ours |`. It has no rows yet.
- **Red first:** run `test-clips.mjs` with `clipsFaults` returning `[]` and see every poison fail to be caught. Then
  build the check.

## Task 4: the library, the deal, and the slip's new channel

Model: sonnet

Files: `instances/divided-world/ui/tune-it-out/channels.ts`, `channels.test.ts`, `tuning.ts`, `tuning.test.ts`,
`Cover.tsx` (the `Kept` shape only), `Cover.test.tsx`.

- `channels.ts`:
  - `Channel.video` becomes `clip?: { webm: string; mp4: string; srt?: string }`. `sound` becomes optional: a clip has
    none, because its sound is its element's.
  - The library is built from `import.meta.glob('./clips/*.{webm,mp4,srt}', { eager: true, query: '?url', import: 'default' })`
    and `clips/clips.json`, in the manifest's order: one channel per row, `{ key, caption, clip }`.
  - `LIBRARY` is the clips when there is at least one, else the three drawn channels.
  - `channelAt` is replaced by `channelOf(key)`. Keep `CHANNELS` as the drawn three, which tests and the bench use.
  - The header is rewritten: clips are built, the placeholders are the library until one arrives, and the paragraph
    saying a clip's sound is not built goes.
  - The glob and the manifest are read in a small `library.ts` beside it, which `channels.ts` imports. Tests then mock
    `library.ts` and leave the drawing code alone.
- `tuning.ts`:
  - `deal(n: number, keys: readonly string[], random: () => number, keep: readonly (string | undefined)[] = []): string[]`.
    It keeps each kept key that is still in `keys`, and deals the rest at random. While `keys.length >= n` no key is
    dealt twice; past that, the list repeats. It is pure.
  - `fresh` returns `deal` too.
- `Cover.tsx`:
  - `Kept` gains `deal: string[]`, one key per station. `parseKept` accepts a kept set without `deal`, as the shape
    before this change, and `startOf` deals what is missing or no longer in the library.
  - The slip deals that station a fresh key, preferring one not on the set.
  - `on` is `channelOf(kept.deal[sig.on])`.
- **Tests first:**
  - `tuning.test.ts`:
    - `deal(3, five keys)` has no repeat;
    - `deal(3, two keys)` repeats round;
    - a kept key survives;
    - a kept key the library lost is dealt again;
    - the same dice give the same deal.
  - `channels.test.ts`:
    - with `library.ts` mocked to no clips, `LIBRARY` is the three drawn channels;
    - with two clip rows, it is those two, with their URLs and captions;
    - an `.srt` is attached only to its own key.
  - `Cover.test.tsx`:
    - a kept set with no `deal` is dealt, and written back with one;
    - a slip changes the station's dealt key when the library has a spare.

## Task 5: the set plays a clip: its sound, its end, its subtitles

Model: sonnet

Files: `instances/divided-world/ui/tune-it-out/Cover.tsx`, `Cover.test.tsx`, `tune-it-out.css`.

- **Sound:**
  - While a clip's channel is the picture and the post shows (`showing`), the set calls
    `sound.element(video, { id: 'tune-it-out:<play>:voice', caption: { text: clip.caption } })` in place of
    `sound.loop(on.sound)`.
  - It sets the same gain as today (share in view × (1 − snow) × (1 − 0.6 × roll), and 0 once not tuning), and stops
    the handle with 150 ms when the channel goes.
  - The `<video>` keeps the `muted` attribute in its markup. The mixer unmutes it when it attaches.
  - A drawn channel keeps its loop.
  - `silent` (a moment) never calls `element`.
- **Loading and its end:**
  - The `<video>` is `preload="metadata"` and no longer `loop`.
  - Its `ended` event, while tuning, slips the station (the same slip and surge as the timer's, through one `slipStation(i)`
    function both call). The `segmentMs` timer runs only for a drawn channel.
  - None of this depends on reduced motion: under it, a clip plays, sounds, shows its subtitles and slips at its end
    exactly as without it (design section 8).
  - The set keeps a `positions` ref, keyed by station and dealt key: the video's `currentTime` is written to it at
    `pause` and on unmount, and set on `loadedmetadata` when the reader comes back. A slip deletes that station's entry,
    so finding the channel again starts the clip over. It is never written to `readerMemory`.
- **Subtitles:**
  - When the mounted clip has an `srt`, the set fetches it once a page, through a module-level `Map<url, Promise<Cue[]>>`,
    and parses it with `parseSrt`. A file with faults shows no subtitles. Nothing is thrown.
  - A `<div class="dw-tune-sub" aria-hidden="true">` sits in `.dw-tune-screen`, after the `<video>` and before the snow
    `<canvas>`, so the snow draws over it. It is hidden whenever the clip is.
  - Its text is `cueAt(cues, video.currentTime)`, updated from the existing frame loop and from the video's `timeupdate`
    (under reduced motion, where the frame loop does not run). It writes the DOM only when the cue changes. A line's
    italic runs are `<i>`.
- **CSS** (`tune-it-out.css`):
  - `.dw-tune-sub` is absolute, centered, with `right: var(--dw-tune-panel)` as `.dw-tune-cap` has, and its `bottom`
    above the status bubble (`calc(10px + 2.6em)`). It has at most two lines, white on `rgb(0 0 0 / 0.6)`, the set's sans,
    and `font-size: clamp(12px, 4.2cqh, 20px)` against the screen.
  - The phone rule raises it above `--dw-tune-panel-h` as `.dw-tune-cap`'s does.
  - Under `forced-colors`, it uses `Canvas` and `CanvasText`, as the cap does.
  - It fades with the set in the reveal.
- **Tests first** (`Cover.test.tsx`, with the `useSound` mock gaining `element`):
  - tuned onto a clip in view, the set calls `element` with the video and the clip's caption, and sets the gain from
    the dials; tuned away, it stops it; under `silent`, it never calls it;
  - the video is `preload="metadata"`, has no `loop` and is `muted` in its markup (change the existing `preload` `'auto'`
    assertion at the `videos(...)` test);
  - firing `ended` while tuning slips the station (its `kept.channels` entry moves, `data-dw-surge` goes true), and no
    timer slip fires for a clip after `segmentMs`;
  - a drawn channel still slips by the timer;
  - pausing at 7.5 s and coming back sets `currentTime` to 7.5; after a slip, it comes back at 0;
  - with a stubbed `fetch` of a two-cue `.srt` and `currentTime` stubbed at a cue, `.dw-tune-sub` holds the cue's text,
    is `aria-hidden`, comes before the snow canvas in the DOM, and is empty between cues;
  - an `.srt` with a fault shows no subtitles;
  - **reduced motion** (design section 8; `useFeel` mocked to `null`):
    - tuned onto a clip, the set still calls the video's `play()`, and still calls `element` for its sound;
    - `.dw-tune-sub` follows the cues by `timeupdate` alone, because the frame loop does not run;
    - firing `ended` still slips the station;
    - a drawn channel is still one still picture (its `draw` is called once at 0, as today);
  - the `.srt` is fetched once for two mounts of the same clip, and never for a post not near the view.

## Task 6: cutting a clip, and the owner's how-to

Model: sonnet

Files: new `tools/cut-clip.mjs`, new `tools/clips/cut.ts`, new `tools/clips/cut.test.ts`, `package.json`
(`test:engine`'s globs gain `"tools/clips/*.test.ts"`), new `instances/divided-world/ui/tune-it-out/clips/README.md`.

- `tools/clips/cut.ts` holds the pure parts:
  - `cutArgs({ source, start, end, out, kind })` gives the ffmpeg argument lists for the webm and the mp4:
    - both: `-ss`/`-to`, `scale=-2:360`, `-ac 1`, `loudnorm=I=-18:TP=-1:LRA=11`;
    - webm: `-c:v libvpx-vp9 -b:v 180k -c:a libopus -b:a 40k -cues_to_front 1`;
    - mp4: `-c:v libx264 -profile:v main -b:v 260k -c:a aac -b:a 48k -movflags +faststart`.
  - `parseTime` takes `SS`, `MM:SS` or `HH:MM:SS(.mmm)`.
  - `upsertRow(manifest, row)` replaces the row with that key or appends one, keeping the others' order.
  - The `-18` comes from `TARGET_LUFS` in `instances/divided-world/ui/sounds.ts`, passed in by the tool, so the two
    cannot drift. The tool reads it with a regex over the file, since `sounds.ts` imports audio URLs that node cannot
    load. Say so in its header.
- `tools/cut-clip.mjs <source> <start> <end> <key> [--caption "[…]"] [--instance divided-world]`:
  - It refuses a cut over 75 s, or a key that is not kebab case, before running anything.
  - It runs ffmpeg twice into the instance's `clips/` folder, reads each file's duration with ffprobe, and writes the
    row (`duration` as the longer of the two, to two decimals; `bytes`; `sha256`; `source`; `start`; `end`; `caption`,
    or the row's existing caption, or `"[TODO]"`, which the check refuses, so the owner cannot forget it).
  - Then it runs `check-clips.mjs` and prints what it says.
  - With no ffmpeg on the path it says so and exits 1, changing nothing. It is not in `STEPS`.
- **Tests first** (`cut.test.ts`):
  - `cutArgs` gives exactly the listed flags;
  - `parseTime('1:02.5')` is 62.5, and `parseTime('x')` throws;
  - `upsertRow` replaces in place and appends at the end.
- `clips/README.md`, the owner's how-to, as a current document:
  1. cut with the tool;
  2. write `<key>.srt` beside it, timed from the clip's start (a two-cue example);
  3. set the caption in brackets in `clips.json`;
  4. add a `CREDITS.md` row for each of the two files;
  5. run `npm run build:ci`.
  
  It states the guideline (about a minute) and the hard limit and caps (75 s, 2.5 MB, 3.5 MB). Every path it names
  exists.

## Review focus

- **Autoplay and the unmute.** A video unmuted before the context runs plays aloud, outside the mixer, on a browser
  that allows it. Check that the element is unmuted only after its source is connected, and that the reveal's unmount
  and a fast tune-away never leave an element unmuted with no source.
- **One source per element.** `createMediaElementSource` throws on a second call. Check the `WeakMap`, and that the
  `<video key=…>` remount (a new element per clip) does not leak gain nodes on a long session of tuning back and forth.
- **Bandwidth at a busy instance.** Check that `preload="metadata"` holds, and that no code path calls `load()` or
  `play()` on a clip whose channel is not the picture, so a thread with many tuned posts fetches metadata only.
- **Kept sets from before.** Readers' browsers already hold kept sets with no `deal`. Check that they are dealt and kept,
  and never refused into a fresh station that loses the reader's dials.
- **Reduced motion.** A clip keeps playing under reduced motion (design section 8). Check that no reduced-motion branch
  pauses the clip, skips its sound or skips its slip.
- **The masks.** Check that nothing in the deal, the positions or the subtitles is sent anywhere, and that the subtitle
  fetch is a same-origin static file.
- **The build and the page reading one parser.** Check that `check-clips.mjs` imports `srt.ts` itself, and does not copy
  it.
