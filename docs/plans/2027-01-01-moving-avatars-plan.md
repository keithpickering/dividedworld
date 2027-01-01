Record, written 2027-01-01.

# Moving avatars: plan

Carries out `docs/plans/2027-01-01-moving-avatars-design.md` (§N below) for #3078. Two PRs, three tasks. The acceptance
pack is `docs/plans/2027-01-01-moving-avatars-acceptance/`; each PR lays its own tasks' tests as its first commit
(`node tools/acceptance.mjs lay docs/plans/2027-01-01-moving-avatars-acceptance --pr <n>`).

Flags: moving-avatars

| PR | Tasks | What |
|---|---|---|
| 1 | 1 | The rules of a moving file, the server, and the tools that keep files |
| 2 | 2, 3 | The avatar moves; the cropper makes it; the lift |

**No migration**, no setting, no grant. The avatars bucket's limit (400,000 bytes, WebP) already fits every file.

**The flag** covers the edge function's new path, which refuses while it is dark. Tasks 2 and 3 are one PR because a page
that can show a moving avatar has none to show until the cropper makes one. PR 1 is a dark PR. PR 2 changes what players
see, and waits for the by-eye checks of Tasks 2 and 3.

**Every task** goes test first: the builder's own failing test, its red run, then the code. After it run
`npm run typecheck` and `npm run build` once, with the tails in the PR. `docs/research/2027-01-01-moving-avatars/bench.js`
holds the splitting, putting together and flash counting that were measured; it is a sketch to work from, never imported.
**The layers, the masks and the ways out:** §1, §7, §8.

## Task 1. The server takes a moving avatar, and proves it is only frames

Model: sonnet

PR: 1

**Files:**

- `engine/flags.ts`: the entry `moving-avatars`.
- `engine/rules/moving-avatar.ts` (from the pack's stub): `MOVING`, `movesName`, `movingOf`, `readMoving` (§4, §6). Pure.
- `supabase/functions/avatar/core.ts`: `AvatarRequest.moving`, checked after the stills and before `whoami`. A pair of
  names is made once from `newName()`. Everything is stored before `set_avatar`, and is in `stored` so a failed write
  removes it. While the flag is dark the new path answers 400 before anything else; `runAvatar` takes `where` as its last
  argument, `WHERE` by default, so the builder's own test can see it dark, and Task 3 takes it away. What `set_avatar` answers as replaced is removed with each one's `movingOf`. The header says what is now
  allowed.
- `supabase/functions/avatar/index.ts`: the form's `movingSquare` and `movingPortrait`; `MOST_BYTES` grows by their
  limits.
- `tools/instance-files.mjs`: the avatars bucket's entry says `beside: movingOf`; `filesNamed` adds the file beside each
  named one. `tools/sweep-avatars.mjs`: the named set has them too, so a moving file is kept while its still is named and
  swept after.
- Tests of the builder's own: `supabase/functions/avatar/core.test.ts`, `supabase/tests/e2e/0003-export.ts` (a moving
  avatar round-trips), `supabase/tests/e2e/0007-avatar-sweep-across-0025.ts` (kept, then swept),
  `supabase/tests/e2e/0006-avatar-bucket.ts` (no moving limit is over the bucket's).

Boundary: engine/rules/moving-avatar.ts, engine/flags.ts, supabase/functions/avatar/core.ts, supabase/functions/_shared/rpc.ts, supabase/functions/_shared/storage.ts, tools/instance-files.mjs

Spec:

`engine/rules/moving-avatar.ts` exports:

- `MOVING = { frames: 120, ms: 60_000, shortest: 20, square: { side: 192, bytes: 200_000 }, portrait: { width: [256, 320], ratio: [1, 2], bytes: 400_000 } }`.
- `movesName(name: string): string`: `a.webp` gives `a.moves.webp`.
- `movingOf(address: string | null): string | null`: an address ending `.moves.webp` gives the same with `.moving.webp` in
  its place, whether a bare name or a whole URL. Anything else, null included, gives null.
- `readMoving(bytes: Uint8Array)`: `{ ok: true, value: { width, height, frames, ms } }` or `{ ok: false, why }`, where
  `frames` is how many and `ms` is their sum. It never throws, whatever the bytes.

1. `readMoving` takes a file of a `VP8X` (10 bytes, flags exactly `0x02` or `0x12`, its three reserved bytes zero), an
   `ANIM` (six zero bytes), then 2 to 120 `ANMF` and nothing else. An `ANMF` has x and y (each stored halved), width and
   height (each stored less one), a duration, a flags byte of exactly `0x02`, then one `VP8 ` or `VP8L` of exactly that width
   and height; a `VP8 ` may have one `ALPH` before it where the header's flags are `0x12`.
2. It refuses, each with a `why`: a file that is not RIFF WebP; a RIFF length that is not the file's; a nonzero pad byte; no
   `VP8X` first, or a second; any other flag bit or reserved byte; no `ANIM`, a second, or one that is not six zeros; an
   `EXIF`, `XMP `, `ICCP` or unknown chunk, at the top or inside a frame; a still picture at the top; a frame outside the
   canvas; a first frame that does not fill it; a frame shorter than 20 ms; a flags byte other than `0x02`; a frame whose
   picture is another size, or that holds two pictures, or none; an `ALPH` the header does not say, a second, an empty one,
   one after the picture or one beside a `VP8L`; a `VP8 ` that is not a key frame; one frame; 121 frames; more than 60,000
   ms in all; a file cut short anywhere.
3. `readWebp` still refuses an animated file with `is animated`. `[holds]`
4. `runAvatar` takes `moving?: { square: Uint8Array; portrait: Uint8Array | null } | null` on its request. Absent or null is
   today's avatar, with today's names and calls. `[holds]`
5. With a new portrait, `moving` holds both files. With `newName` giving `k1.webp`, `k2.webp`, the stored names are
   `k1.moves.webp` and `k1.moving.webp` for the square, `k2.moves.webp` and `k2.moving.webp` for the portrait. `newName` is
   called once for each pair. All are stored before `set_avatar`, which is given `k1.moves.webp` and `k2.moves.webp` and no
   new argument.
6. On a recrop (`portrait` null), `moving.portrait` is null and the moving square alone is stored beside the still.
7. Each is a 400 with nothing stored and no `whoami` asked: a moving file `readMoving` refuses; a moving square that is not
   192 by 192 or is over 200,000 bytes; a moving portrait outside 256 to 320 wide, outside 1 to 2 times as tall, or over
   400,000 bytes; one whose height over width differs from the still portrait's by more than 0.01; a new portrait with
   only one moving file; a recrop with a moving portrait. The body's `field` is `movingSquare` or `movingPortrait`; where
   one is missing or may not be there, it is that one.
8. What `set_avatar` answers as `replaced` is removed with the file beside it: `['a.moves.webp', 'b.webp']` removes
   `a.moves.webp`, `a.moving.webp` and `b.webp`. A refusal by `set_avatar` removes all the files just stored; a write
   whose answer was lost (`TransportError`) removes none.
9. `filesNamed(dir)` lists, for a profile row naming `a.moves.webp`, both `a.moves.webp` and `a.moving.webp` in the avatars
   bucket; for one naming `b.webp`, that alone. It reads `public.character_profiles.jsonl` in `dir`.

Acceptance: engine/rules/moving-avatar.acceptance.test.ts, supabase/functions/avatar/core.moving.acceptance.test.ts, tools/moving-files.acceptance.test.ts

## Task 2. A moving avatar moves beside posts and on the profile

Model: sonnet

PR: 2

**Files:**

- `engine/ui/moving-picture.ts` (from the pack's stub): `useMovingPicture`, with `movingOf`, `useMotionReduced`
  (`engine/ui/appearance.ts`) and `watchInView` (`engine/ui/shine/inView.ts`). Once in view it stays in view: the browser
  itself stops what is scrolled away. A browser keeps showing the old picture until a new `src` has loaded, so there is no
  blank between the two.
- `engine/ui/postbit/Postbit.tsx`: `Avatar`, both layouts. `SquareAvatar` (the fold bar) is left alone.
- `engine/ui/profile/Avatar.tsx`, which the staff profile also draws.
- A story of a moving avatar for the board's stories, with a small moving WebP made by Task 3's code and committed.

Boundary: engine/ui/moving-picture.ts, engine/ui/postbit/Postbit.tsx, engine/ui/profile/Avatar.tsx, engine/ui/glass/Avatar.tsx, engine/ui/data/api.ts, engine/ui/test-world.tsx, engine/ui/context.tsx, engine/ui/router.tsx

Spec:

`useMovingPicture(still: string | null): { ref, src, onError }`, for an `<img>`. `src` is `movingOf(still)` once the picture
is in view and motion is not reduced, and `still` otherwise.

1. The side postbit's portrait, the stacked postbit's square, and the profile's avatar, each given an address ending
   `.moves.webp`: the `<img>`'s `src` becomes the same address ending `.moving.webp` once in view. With no
   `IntersectionObserver` in the browser it counts as in view.
2. Before it is in view the `src` is the still. Once it has been in view it keeps the moving file, in view or not.
3. With `data-kb-motion="reduce"` on the root, or no override and a device that asks for reduced motion, the `src` is the
   still and the moving address is never set. With `data-kb-motion="full"` it moves whatever the device asks.
4. Changing the root to `reduce` while it moves puts the still back; changing to `full` starts it again.
5. An `error` on the `<img>` while it shows the moving file puts the still back, and it stays the still until the avatar's
   address changes.
6. An address that does not end `.moves.webp` is never changed. `[holds]`
7. `SquareAvatar` and the glass `Avatar` (`engine/ui/glass/Avatar.tsx`) keep the still whatever the address. `[holds]`

Acceptance: engine/ui/moving-picture.acceptance.test.tsx

**By eye, before PR 2 merges:** a thread with several moving avatars on a computer and a phone; Motion: Off stills them at
once.

## Task 3. The cropper makes the moving version, and the flag is lifted

Model: sonnet

PR: 2

Lifts: moving-avatars

**Files:**

- `engine/ui/profile-edit/moving/split.ts` (stub): `splitMoving`, over the three formats.
- `engine/ui/profile-edit/moving/motion.ts` (stub): `planMotion` and `flashes` (§5).
- `engine/ui/profile-edit/moving/assemble.ts` (stub): `changedBox` and `assembleMoving`.
- `engine/ui/profile-edit/crops.ts`: `Picture.motion` and `Picture.stillUrl`, `PictureIo.encodeMoving`, and `cutAvatar`'s
  `moving` and `held`. The stills are always cut first. Each moving file is read with `readMoving` before it is handed on.
- `engine/ui/profile-edit/picture.ts`: `loadFile` checks the size, reads the bytes, splits and plans; `loadUrl` fetches
  `movingOf(url)` where there is one and does the same, a failure there being a `held` motion and never an error.
  `encodeMoving` composites on one canvas, calls the WebAssembly encoder frame by frame, yields to the page between
  frames, and stops a pass once its bytes pass the limit. A frame that changes
  nothing lends its time to the one before. Where that would leave one frame (the player cut a part that holds still), the
  last is written anyway, as a 2 by 2 box, so the file still has the two frames `readMoving` asks for. It opens a frame with `createImageBitmap`, or an `<img>` where
  that fails. `stillUrl` is the first frame as an object URL, released with the picture.
- `engine/ui/profile-edit/wasm-webp.ts`: encoding from pixels, beside encoding from a canvas.
- `engine/ui/profile-edit/Cropper.tsx`: the words below, "Cutting frame 12 of 57." in the status line while it works, and
  the stage and previews on `stillUrl` while motion is reduced.
- `engine/ui/data/api.ts`: `AvatarUpload.moving?`. `web/src/data/supabase.ts`: the two form fields. `engine/ui/data/fake.ts`:
  an avatar with `moving` is named `….moves.webp`. `web/src/demo.ts`: `recordAvatarUploads` keeps the moving files.
- `engine/flags.ts` and `supabase/functions/avatar/core.ts`: the flag and its read go.
- `e2e/avatar.spec.ts`: an animated GIF built in the test goes through the real cropper, once as is and once with the canvas
  that gives only PNG. What is sent passes `readMoving`, and Chromium's `ImageDecoder` counts its frames. A second test
  saves a recrop from a stored moving portrait.

Boundary: engine/ui/profile-edit/moving/split.ts, engine/ui/profile-edit/moving/motion.ts, engine/ui/profile-edit/moving/assemble.ts, engine/ui/profile-edit/crops.ts, engine/ui/profile-edit/Cropper.tsx, engine/rules/moving-avatar.ts, engine/flags.ts, supabase/functions/avatar/core.ts, supabase/functions/_shared/rpc.ts, supabase/functions/_shared/storage.ts, engine/ui/data/api.ts, engine/ui/test-world.tsx, engine/ui/context.tsx, engine/ui/router.tsx

Spec:

`splitMoving(bytes: Uint8Array): Split`, where `Split` is `{ kind: 'still' }`, `{ kind: 'broken' }` or
`{ kind: 'moves', width, height, frames }`, and a frame is
`{ x, y, width, height, ms, after: 'keep' | 'clear' | 'restore', over: boolean, file: Uint8Array, type: string }`. `after` is
what happens to the frame's box once it has shown; `over` is whether it is blended over what is there.

1. A GIF: each image is a frame whose `file` is a whole one-image GIF of the frame's own size, with the global colors, its
   own graphic control and its own image data (a color table of its own and the interlace bit kept), `type` `image/gif`. `ms` is the delay times 10, and a delay under 20 ms is 100.
   Disposal 2 is `clear`, 3 is `restore`, any other `keep`. `over` is true.
2. An APNG (a PNG with an `acTL`): each `fcTL` is a frame whose `file` is a whole PNG of its size with the palette and
   transparency chunks, its data as `IDAT`, and right CRCs, `type` `image/png`. An `IDAT` before the first `fcTL` is no
   frame. A delay's denominator of 0 is 100. Dispose 1 is `clear` and 2 `restore`; blend 0 is `over` false.
   A delay is rounded to a whole millisecond, and one under 20 is 100; a WebP's the same.
3. An animated WebP: each `ANMF` is a frame whose `file` is a whole still WebP of its size, `type` `image/webp`. A
   no-blend flag is `over` false; a dispose flag is `clear`.
4. No comment, text, EXIF or other chunk is in any frame's `file`.
5. One frame, whole or cut short, a still PNG, a still WebP, a JPEG, or bytes of no known kind: `still`. Two or more frames begun and the file
   cut short, or a canvas or a frame with a side of 0: `broken`. A GIF
   whose last image is whole and only the closing byte is missing still moves. It never throws.

`planMotion(fileBytes: number, split: Split): Motion`, where `Motion` is `{ kind: 'still' }`, `{ kind: 'held', why }` or
`{ kind: 'moves', width, height, frames, keep }`, and `keep` is `{ index, ms }[]` in order.

6. `still` gives `still`. `broken` gives `held`, why: `This picture's frames could not be read, so your avatar will stay still.`
7. Over 20,000,000 bytes, over 4,000,000 pixels (width times height), or over 60,000 ms in all gives `held`, why:
   `This picture is too big to move here, so your avatar will stay still. A moving one is at most 20 MB, 4 million pixels and 60 seconds long.`
8. 120 frames or fewer are all kept, with their own `ms`. More are thinned to exactly 120: frame 0 first, indices rising and
   evenly spaced, and each kept frame's `ms` is its own and every dropped frame's up to the next kept one, so the sum is
   unchanged.

`flashes(frames: readonly { ms: number; cells: Uint8ClampedArray }[]): boolean`. `cells` is RGBA, opaque, the same count in
every frame. The design's §5 is the rule.

9. Black and white alternating every 50 ms: true. Every 300 ms: false. A fade from black to white over 20 frames: false. The
   50 ms strobe in a fifth of the cells: false; in half of them: true. Alternation between two whites both above 0.8
   luminance: false. Saturated red and black of under 0.1 luminance difference, every 50 ms: true. Two frames of 50 ms,
   black then white, are true because they loop. Frames where different tenths of the cells flash in turn: false.

`changedBox(before: Uint8ClampedArray, after: Uint8ClampedArray, width, height): Box | null` and
`assembleMoving({ width, height, frames }): Uint8Array`, a frame being `{ x, y, width, height, ms, file }` with `file` a
still WebP.

10. `changedBox` is null where nothing changed, else the smallest box holding every changed pixel, with `x` and `y` lowered
    to even numbers.
11. What `assembleMoving` makes of still WebPs passes `readMoving`, with the width, height, frame count and sum of `ms` it
    was given, also where a file has an `ICCP` chunk, a `VP8X` and an `ALPH` (the profile is dropped, and the header says
    alpha).

`cutAvatar(io, picture, frames, onFrame?)` answers `{ square, portrait, moving, held }`. `moving` is
`{ square: Blob, portrait: Blob | null } | null`; `held` is the reason a picture that moves was kept still, else null.
`Picture` has `motion?: Motion`. `PictureIo` has
`encodeMoving(motion, cut, out, quality, limit, onFrame?): Promise<{ file: Blob | null, flashes: boolean }>`: `cut` is in the
motion's own pixels, and `file` is null where the bytes passed `limit`. `onFrame(done, total)` is called as frames are encoded.
`encodeMoving` and `Picture.stillUrl` are optional, since other pictures (trophy art) have neither; an `io` without
`encodeMoving` is a browser that could not make the moving version. A `Box` is `{ x, y, width, height }`. The portrait's height
is the still's height over its width times the moving width, rounded, and held to 1 to 2 times the width.

12. A picture with no `motion`, or a `still` one: `moving` and `held` are null, `encodeMoving` is not called, and the stills
    are as today. A `held` one: `moving` null, `held` its why, `encodeMoving` not called.
13. A moving one: `encodeMoving` is asked for the portrait at the still's output width held to 256 to 320, the height
    that keeps the still's shape, then the square at 192 by 192. The cuts are the stills' frames on the motion's size.
    The portrait's tries, in order, each only where the one before gave a null file: quality 0.6 and 0.45, then 0.45 and
    0.3 at 256 wide (a portrait already 256 wide skips the repeated 0.45). The square's: 0.6, 0.45, 0.3.
14. On a recrop only the square is asked for, and `moving.portrait` is null.
15. `moving` is null, both files being dropped, with the stills still answered and `held` one of:
    - any answer flashes: `It flashes more than three times in a second, which can cause seizures.`
    - every try of either is over its limit: `Its moving version is too large to send, even at low quality. A shorter or simpler one may fit.`
    - `encodeMoving` throws, or its file fails `readMoving`: `This browser could not make the moving version. Another browser may.`

`AvatarEditor` (`io` given):

16. Choosing a picture whose motion is `held` shows its why, and Save still works. Saving sends no `moving`, and the words
    are `Avatar saved.`, since the player has been told.
17. Saving a moving picture sends `moving` with both files; the words are `Avatar saved.`, and the character's avatar
    addresses end `.moves.webp`. Where `held` comes only at saving, the words are `Avatar saved, but it stays still.` and then
    the reason. A still picture sends no `moving` key and says `Avatar saved.`
18. The intro says: `A GIF, an animated WebP or an APNG moves beside your posts and on your profile, and is a still everywhere else.`
19. With motion reduced, the stage's picture is `stillUrl` where there is one, and no element shows the picture's `url`. With
    motion on it is `url`.
20. While a moving picture is being cut, a status line says `Cutting frame 12 of 57.` with `onFrame`'s numbers.
21. The flag is gone from `engineFlags`, and `runAvatar` takes a moving avatar. (The lift.)

Acceptance: engine/ui/profile-edit/moving/split.acceptance.test.ts, engine/ui/profile-edit/moving/motion.acceptance.test.ts, engine/ui/profile-edit/moving/assemble.acceptance.test.ts, engine/ui/profile-edit/moving-cut.acceptance.test.tsx, supabase/functions/avatar/core.lift.acceptance.test.ts

**By eye, before PR 2 merges:** on an iPhone, choose an animated GIF, save it, and see it move in a thread; recrop its
square. No part of this was measured on Safari.

## Review focus

- **Safari.** `createImageBitmap` on a one-frame GIF, a canvas that reads transparency back changed, and memory across
  two or more passes of 120 frames. Each frame's bitmap is closed and no frame's pixels outlive the next.
- **A release between the two halves.** A new page that meets an old function is refused by length; the player is told and
  can try again. Nothing half-saved is left.
- **A moving file without its still, or the reverse.** Every path that stores, fails, replaces, recrops, sweeps, exports or
  imports handles the pair. A recrop whose moving square could not be made leaves a still square beside a portrait that
  moves, which is a state the pages draw correctly.
- **A hostile file.** `readMoving` and `splitMoving` on lengths that run past the end or wrap: no long loop, no large
  allocation from a number the file states.
- **The gear.** A new portrait still takes its outfit off, and the outfit still lies over a portrait that moves.
- **Cost at a busy instance.** No moving file is fetched for a list, for an avatar out of view, or with motion reduced.
- **Stopping.** Motion: Off holds the postbit, the profile and the cropper's stage and previews.
