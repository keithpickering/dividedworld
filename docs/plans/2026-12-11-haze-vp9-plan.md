Record, written 2026-12-11.

# The haze's loop in VP9 too: plan

Carries out `docs/plans/2026-12-11-haze-vp9-design.md` (issue #1574). One PR from `main`, which closes #1574. Its
acceptance pack is `docs/plans/2026-12-11-haze-vp9-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-11-haze-vp9-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. Run `npm run typecheck` and `npm run build` once after the last task, with the tail in the
PR. No database, bucket or connector is touched.

**Order.** Task 2 rewrites the record in its new shape, and the instance's loader reads the new shape only from Task 3.
Between the two, `instances/divided-world/ui/haze-motion.test.tsx` and the typecheck are expected red; Task 3 turns them
green, and nothing is pushed between them.

**Release order.** No migration and no setting changes shape: the files and the record ship in the bundle. One release.

**The layers.** Task 1 is tools and names no instance. Task 2 is the instance's content, made by Task 1's tool. Task 3
is the engine (`engine/ui/glass/haze-motion.ts`, `engine/ui/types.ts`) and the instance's loader
(`instances/divided-world/ui/haze-motion.ts`), which carries the instance's files into the engine through
`GlassTheme.smoke.field.motion`. The engine names no codec once Task 3 lands.

## Task 1. The bake's codecs, the record's sources, and the guard

Model: sonnet

**Files:** `tools/haze-motion.mjs` (`av1CodecFor`, moved here from `engine/ui/glass/haze-motion.ts` unchanged in what
it returns; `vp9CodecFor`, `vp9Args`, `CODECS`, `codecString`, new; `loopEntry` and `motionRecord`, the new shape),
`tools/make-haze-motion.mjs` (`renderLoop`: one encoder for each of `CODECS`, fed the same frames; each file decoded on
its own for its `peak` and frame 0; the budget and frame-0 warnings for each file; `licenses.json` lists every file),
`tools/check-haze-motion.mjs` (`motionFaults`, `loadRoot`), `tools/test-haze-motion.mjs` (each new fault driven red on
a poisoned scratch folder, as its existing cases are), `tools/make-haze-motion.test.mjs`, and `package.json`
(`test:engine` gains `"tools/*.acceptance.test.ts"`, so the build runs this task's acceptance test on the head).

`renderLoop` spawns one ffmpeg for each codec and writes each frame to both, waiting on each one's `drain`. The record's
`layers` keep what is measured before any encoder; each source's `layers` hold what is measured from its decoded file.
`motionFaults`' existing per-file faults (missing, bytes, `sha256`, budget, frame 0) run for each source and name the
source's file; the existing per-layer faults on `cap` and `drawnPeak` stay on the loop. The file comments of all three
tools say what is recorded per loop and per source.

Boundary: tools/haze-motion.mjs, tools/check-haze-motion.mjs, tools/haze-assets.mjs

Spec:

```js
// tools/haze-motion.mjs
/** The codecs the bake writes, in the order the engine is to try them. */
export const CODECS: readonly [
  { name: 'av1', ext: 'av1', args: (frames: number) => string[] },
  { name: 'vp9', ext: 'vp9', args: (frames: number) => string[] },
];
export function av1CodecFor(width: number, height: number): string;
export function vp9CodecFor(width: number, height: number, fps: number): string;
/** `av1CodecFor(width, height)` for 'av1', `vp9CodecFor(width, height, fps)` for 'vp9'; throws for any other name. */
export function codecString(name: string, width: number, height: number, fps: number): string;
export const av1Args: (frames: number) => string[];   // unchanged
export const vp9Args: (frames: number) => string[];
export const BUDGET_BYTES: { wide: 1_000_000, narrow: 600_000 };   // unchanged

// tools/check-haze-motion.mjs
export function motionFaults(args: { ui: { path, glass, record, files: Record<string, Buffer> }, texts: Record<string, string> }): string[];
export function loadRoot(root: string): { ui, texts }[];
```

`av1CodecFor` is `av01.0.<LL>M.08`, `<LL>` the lowest of AV1's `seq_level_idx` 0, 1, 4, 5, 8, 12, 16 whose largest
picture (147456, 278784, 665856, 1065024, 2359296, 8912896, 35651584 pixels) holds width × height, else 16.

`vp9CodecFor` is `vp09.00.<LL>.08` (profile 0, 8 bit), `<LL>` the lowest VP9 level whose largest picture, largest
sample rate and largest dimension all hold the loop. Width × height must be at most the picture size, width × height ×
fps at most the sample rate, and the larger of width and height at most the dimension:

| level | picture | samples a second | dimension |
| --- | --- | --- | --- |
| 10 | 36864 | 829440 | 512 |
| 11 | 73728 | 2764800 | 768 |
| 20 | 122880 | 4608000 | 960 |
| 21 | 245760 | 9216000 | 1344 |
| 30 | 552960 | 20736000 | 2048 |
| 31 | 983040 | 36864000 | 2752 |
| 40 | 2228224 | 83558400 | 4160 |
| 41 | 2228224 | 160432128 | 4160 |
| 50 | 8912896 | 311951360 | 8384 |
| 51 | 8912896 | 588251136 | 8384 |
| 52 | 8912896 | 1176502272 | 8384 |
| 60 | 35651584 | 1176502272 | 16832 |
| 61 | 35651584 | 2353004544 | 16832 |
| 62 | 35651584 | 4706009088 | 16832 |

Beyond level 62, 62.

| call | result |
| --- | --- |
| `av1CodecFor(1440, 1586)` | `av01.0.08M.08` |
| `av1CodecFor(442, 1184)` | `av01.0.04M.08` |
| `vp9CodecFor(1440, 1586, 24)` | `vp09.00.50.08` |
| `vp9CodecFor(442, 1184, 24)` | `vp09.00.30.08` |
| `vp9CodecFor(400, 300, 24)` | `vp09.00.21.08` |
| `vp9CodecFor(600, 400, 60)` | `vp09.00.30.08` (240,000 pixels fit 21, but 14,400,000 a second is over 21's) |
| `vp9CodecFor(1000, 100, 24)` | `vp09.00.21.08` (100,000 pixels fit 20, but 1000 is over 20's 960) |
| `vp9CodecFor(1920, 1080, 60)` | `vp09.00.41.08` (fits 40's picture; 124,416,000 a second is over 40's) |
| `codecString('av1', 1440, 1586, 24)` | `av01.0.08M.08` |
| `codecString('vp9', 442, 1184, 24)` | `vp09.00.30.08` |
| `codecString('h264', 1, 1, 1)` | throws |

`CODECS` is exactly `av1` then `vp9`; `CODECS[0].args` is `av1Args`. `vp9Args(frames)` is exactly
`['-c:v', 'libvpx-vp9', '-crf', '40', '-b:v', '0', '-deadline', 'good', '-cpu-used', '1', '-row-mt', '1', '-pix_fmt', 'yuv420p', '-g', String(frames), '-an']`.

The record (`manifest.json`), for each loop kind present (`wide`, `narrow`), is an object with `seconds`, `fps`,
`frames`, `css`, `width`, `height`, `view`, `layersSha256`, `shaderSha256`, `layers` and `sources`, and no `file`,
`bytes` or `sha256` of its own. Each of `layers` is `{ layer, lit, rect, view, cap, drawnPeak }`. `sources` is a list;
each is `{ name, codec, file, bytes, sha256, layers }`, where `name` is a `CODECS` name, `codec` its codec string,
`file` is `<kind>.<ext>.webm`, and each of its `layers` is `{ layer, peak, frame0MaxDiff, frame0P999Diff,
frame0MeanDiff }`.

`motionFaults` returns `[]` for an instance whose record is in that shape, rendered from its field and shader as they
are, with each source's codec string right, each file present with its recorded bytes and hash and under its budget,
and each layer within the caps and frame-0 bounds as today. It returns at least one line for each of these, and some line
holds the words given:

| poison (one at a time, on such an instance) | a line holds |
| --- | --- |
| a loop's `sources` is `[]` | the loop's kind and `sources` |
| a loop has no `sources` key | the loop's kind and `sources` |
| a loop's sources are `vp9` then `av1` | the loop's kind and `order` |
| a loop's sources are `av1` alone | the loop's kind and `sources` |
| a loop has two `av1` sources and a `vp9` source | the loop's kind and `sources` |
| the wide loop's `vp9` source's `codec` is `vp09.00.40.08` | `wide.vp9.webm` and `codec` |
| the wide loop's `vp9` source's file is not in the folder | `wide.vp9.webm` and `missing` |
| the wide loop's `vp9` source's `bytes` is one more than the file's length | `wide.vp9.webm` and `bytes` |
| the wide loop's `vp9` file has one byte changed and `bytes` still right | `wide.vp9.webm` and `sha256` |
| the wide loop's `vp9` file is 1,000,001 bytes, recorded rightly | `wide.vp9.webm` and `budget` |
| the narrow loop's `vp9` source's layer 0 `frame0P999Diff` is 7 | `narrow.vp9.webm` and `99.9th percentile` |
| the narrow loop's `vp9` source's layer 0 `frame0MeanDiff` is 1.5 | `narrow.vp9.webm` and `on average` |
| the narrow loop's `vp9` source has one layer fewer than the field | `narrow.vp9.webm` and `layer` |
| an extra file `old.av1.webm` in the folder that no source names | `old.av1.webm` and `no source` |
| the wide loop's layer 0 `drawnPeak` is its cap plus one | `wide` and `cap` |

`loadRoot` reads every `.webm` in an instance's `ui/haze-motion/` into `files`, as now.

Acceptance: `tools/haze-motion-codecs.acceptance.test.ts`

## Task 2. The loops baked in both codecs

Model: inline

**Files:** `instances/divided-world/ui/haze-motion/` (`wide.av1.webm`, `narrow.av1.webm`, `wide.vp9.webm`,
`narrow.vp9.webm`, `manifest.json`, `licenses.json`).

Run `node tools/make-haze-motion.mjs instances/divided-world/ui` (Chromium and ffmpeg with libaom and libvpx-vp9 are
in the build session's container). Commit what it writes. If any file is over its budget or any layer's frame 0 is
over §3's bounds, stop: the build session puts the numbers to the owner, and no setting is changed to fit (the design's
§2.2). The PR records each file's bytes and each source's largest `frame0P999Diff` and `frame0MeanDiff`. The AV1 files
may come out other bytes than main's (another libaom); that is allowed, as the guard reads the record against the files.

Boundary: tools/check-haze-motion.mjs, instances/divided-world/ui/haze-motion/manifest.json

Spec: the repository's own instance, read by `loadRoot(<repository root>)`, has `motionFaults` `[]`. Its record's
`wide` and `narrow` each have `sources` named `av1` then `vp9`, with files `<kind>.av1.webm` and `<kind>.vp9.webm`
present, and codec strings `av01.0.08M.08` and `vp09.00.50.08` for `wide` and `av01.0.04M.08` and `vp09.00.30.08` for
`narrow`. These hold only while the loops are 1440×1586 and 442×1184 at 24 frames a second, which the record shows.

Acceptance: `instances/divided-world/ui/haze-motion-record.acceptance.test.ts`

## Task 3. The engine plays the first source the device decodes well

Model: sonnet

**Files:** `engine/ui/types.ts` (`FieldMotion.src` becomes `sources`; `FieldMotionSource`, new),
`engine/ui/glass/haze-motion.ts` (`canPlay` becomes the choice of a source; `load` plays it; the keys of `request` read
the loop's first source's `src`; `av1CodecFor` and `LEVELS` removed; the file comment's "Whether it can play"
paragraph), `engine/ui/glass/haze-motion.test.ts` (the `av1CodecFor` cases go with it to Task 1's tool),
`instances/divided-world/ui/haze-motion.ts` (`loop` builds `sources` from the record),
`instances/divided-world/ui/haze-motion.test.tsx`, every test fixture that builds a `FieldMotion`
(`engine/ui/glass/motion-gl.test.ts`, `motion-gl.rec.test.ts`, `MotionCanvas.test.tsx`, `haze-motion-react.test.tsx`),
and `e2e/haze-motion.spec.ts` and `e2e/haze-motion-force.ts` (the record's new shape; the frame-0 comparison of the
2026-12-10 plan's Task 5 runs once for each source's file, through Chromium's own decoder; the force helper answers yes for every
codec).

Boundary: engine/ui/glass/haze-motion.ts, engine/ui/types.ts, instances/divided-world/ui/haze-motion.ts, instances/divided-world/ui/haze-motion/manifest.json

Spec:

```ts
// engine/ui/types.ts
export interface FieldMotionSource {
  /** The file's URL. */
  readonly src: string;
  /** Its codec string, as MediaCapabilities and `<video>` take it inside `video/webm; codecs="..."`. */
  readonly codec: string;
  /** Its average bitrate in bits a second. */
  readonly bitrate: number;
}
export interface FieldMotion {
  /** The loop's files, in the order the engine tries them; at least one. */
  readonly sources: readonly FieldMotionSource[];
  readonly seconds: number; readonly fps: number; readonly width: number; readonly height: number;
  readonly view: { readonly width: number; readonly height: number };
  readonly layers: readonly FieldMotionLayer[];
}
// engine/ui/glass/haze-motion.ts: createHazeMotion, HazeMotionEnv, VideoLike, FIRST_FRAME_MS as on main.
```

`FieldMotion` has no `src`. `haze-motion.ts` exports no `av1CodecFor`.

The controller (`createHazeMotion(env)`), asked `request({ wide }, 'full')` by an env whose `matches` is false for every
query (so wide, and motion not reduced), whose `webgl()` gives `{ renderer: 'ANGLE (NVIDIA)' }`, and whose `idle` runs
its callback, checks each of `wide.sources` in order. For each it calls `env.decodingInfo` with exactly
`{ type: 'file', video: { contentType: 'video/webm; codecs="<codec>"', width: <wide.width>, height: <wide.height>, framerate: <wide.fps>, bitrate: <source.bitrate> } }`,
and stops at the first whose answer has `supported`, `smooth` and `powerEfficient` all true. A `decodingInfo` that
rejects or throws for a source is a no for that source, and the next is asked. It then makes one video and sets its
`src` to that source's `src`; after the video's `loadeddata`, `status()` is `ready`, `video()` is that video and
`motion()` is `wide`. With no source answered yes, it makes no video and `status()` is `still`.

With `wide.sources` = A (`/w.av1.webm`, `av01.0.08M.08`, 300000), B (`/w.vp9.webm`, `vp09.00.50.08`, 310000):

| A answers | B answers | `decodingInfo` asked | video `src` | `status()` |
| --- | --- | --- | --- | --- |
| all true | all true | A only | `/w.av1.webm` | `ready` after `loadeddata` |
| `powerEfficient` false | all true | A, then B | `/w.vp9.webm` | `ready` after `loadeddata` |
| `supported` false | all true | A, then B | `/w.vp9.webm` | `ready` after `loadeddata` |
| rejects | all true | A, then B | `/w.vp9.webm` | `ready` after `loadeddata` |
| `smooth` false | `powerEfficient` false | A, then B | none made | `still` |
| all true | (not asked) | A only | `/w.av1.webm` | `ready` |

And:
- `wide.sources` is `[]`: no `decodingInfo` call, no video, `status()` `still`.
- The env's `matches('(prefers-reduced-motion: reduce)')` is true: no `decodingInfo` call, no video, `still` (`[holds]`
  on main's behavior for a loop of one source).
- `env.decodingInfo` is null: no video, `still`.
- The chosen video fires `error` before `loadeddata`: `status()` is `failed`, and no second video is made for B,
  whatever B would answer; a later `request` with the same loop makes none either (the design's §2.4).
- No `loadeddata` within `FIRST_FRAME_MS` of the request's load: `failed`, and no second video.
- `request` again with the same `{ wide }` and level after `ready`: no new `decodingInfo` call and no new video.
- `request` with `{ wide, narrow }` where the env's `matches` is true for the narrow query
  (`(max-width: 599.98px)`) checks `narrow.sources`, not `wide`'s.

The instance's `hazeMotion` (from `instances/divided-world/ui/haze-motion.ts`): for each of `wide` and `narrow`,
`sources` has one entry for each of the record's sources, in its order. Each `codec` is the record's `codec`, each
`bitrate` is `Math.round(bytes * 8 / seconds)` from the record, and each `src` is a URL that ends in the record's file
name's stem and `.webm` (the bundler hashes the name: `/wide.av1` before any hash, `.webm` at the end). A record that
names a file not in `ui/haze-motion/` throws at load, naming the file, as now (the builder's own test: it needs the manifest mocked, which an acceptance test may not do).

Acceptance: `engine/ui/glass/haze-motion-sources.acceptance.test.ts`, `instances/divided-world/ui/haze-motion-sources.acceptance.test.tsx`

## Task 4. The record of what changed

Model: inline

**Files:** `docs/plans/2026-12-10-haze-motion-design.md` (§2.3's "Weighed: a VP9 or H.264 fallback video" and §3's
"The loop adds 0.79 MB" each gain a one-line note pointing at `docs/plans/2026-12-11-haze-vp9-design.md`, as that file's
other amendments do; nothing else in the record is edited).

Acceptance: by eye: the two notes read as amendments and point at this design.

## Review focus

- A device that says yes to AV1 and fails to decode it stays still for the page's life (§2.4, the owner's choice): the
  reviewer checks that no path in `load` reaches for the next source, and that `failed` still stops every later request.
- The bake feeds two encoders from one stream of frames: a slow encoder must hold back the drawing (each one's `drain`),
  or the frames pile up in memory at 2.3 MB each; the reviewer reads the backpressure, which no test sees at full size.
- `loadRoot` reads every `.webm` in the folder and the guard names one no source names: a renamed or left-behind file
  must fail the build, never ship unchecked.
- The keys `request` compares are the loop's first source's `src`: a change to the record that keeps the AV1 file and
  changes the VP9 one must still be a new loop to a page already holding the old one. It is not, within one page load,
  because the bundle is the page's; the reviewer confirms nothing caches a `FieldMotion` across loads.
