Record, written 2026-11-29.

# Below the Fold sounds and the slam's jolt: plan

The design is `docs/plans/2026-11-29-below-the-fold-sounds-design.md`; read it first. Section numbers below are its. The
owner's takes, the cuts and the bench they approved are in `docs/research/2026-11-29-below-the-fold-sounds/`.

Engine: Tasks 1 to 3. Divided World: Tasks 4 and 5. Task 6 checks the two together in a browser. Each task tests first,
with its red run.

## Task 1. The engine's jolt

Model: sonnet

Files: `engine/ui/frame/jolt.ts` (new), `engine/ui/frame/jolt.test.ts` (new), `engine/ui/frame/Frame.tsx`,
`engine/ui/frame/Frame.test.tsx`.

- `jolt.ts` exports:
  - `JOLT`: `{ amplitudePx: 5, ms: 260, bounces: 4, side: 0.25 }`, frozen, with a comment naming the bench and the
    owner's approval (2026-11-29).
  - `joltFrames(j = JOLT): Keyframe[]`, pure: `translate(0px, 0px)` first and last; between them `2 * bounces`
    frames, frame `i` (1-based) at `dir = i odd ? 1 : -1`, `decay = 1 - i / (2 * bounces + 1)`,
    `translate(${-dir * amplitudePx * side * decay}px, ${dir * amplitudePx * decay}px)`, values rounded to 2 places.
    This is the bench's `shake()` (`docs/research/2026-11-29-below-the-fold-sounds/bench.html`), written as `translate`
    in a `transform`.
  - `jolt(doc = document): void`: returns at once when `currentFeel(doc) === 'off'` (`engine/ui/glass/motion.ts`) or
    `Element.prototype.animate` is not a function. Otherwise it cancels the animations its last call started (held in a
    module `let running: Animation[]`), and starts `el.animate(joltFrames(), { duration: JOLT.ms, easing: 'linear' })`
    on every `doc.querySelectorAll('[data-kb-jolt]')`. No `fill`, so nothing is left on any part when it ends.
  - A header comment: what it shakes and why the glass does not (design section 5), that a transform on a part makes
    it the containing block of fixed elements inside it for the jolt's length (so the board keeps none, section 8), and
    that it names no card.
- `Frame.tsx`: `data-kb-jolt=""` on `header.kb-banner`, `nav.kb-nav`, `main.kb-page` and `footer.kb-footer`. Not on
  `.kb-frame`, `.kb-vignette` or `<Hud />`.
- Tests first (`jolt.test.ts`, jsdom, with `Element.prototype.animate` stubbed to record `(this, frames, opts)` and
  return an object with a `cancel` spy):
  - `joltFrames()` starts and ends at `translate(0px, 0px)`, has 10 frames, its largest vertical offset is under 5 and
    its offsets alternate in sign and shrink in size;
  - `jolt()` animates exactly the `[data-kb-jolt]` elements of a document holding four marked parts and an unmarked
    fixed `div`, with `duration: 260`, `easing: 'linear'` and no `fill`;
  - under `data-kb-motion="reduce"` on the root it animates nothing; with no `Element.prototype.animate` it throws
    nothing and animates nothing;
  - a second `jolt()` cancels every animation of the first before starting its own.
- `Frame.test.tsx`: the banner, the nav, the main and the footer carry `data-kb-jolt`, and nothing inside `.kb-hud` or
  the vignette does. Red first: the marks are not there yet.

## Task 2. The new-posts bar leaves the jolted parts

Model: sonnet

Files: `engine/ui/frame/Frame.tsx`, `engine/ui/thread/Thread.tsx` (the `kb-new-bar` block near the end of `Thread`),
`engine/ui/thread/thread.css` (`.kb-new-bar`), and the thread's test that covers the bar (find it with
`grep -rn "kb-new-bar\|showHeld" engine/ui/thread/*.test.tsx`; add one to `Thread.test.tsx` if none).

- Design section 8. `Frame.tsx` provides a context, `GlassHostCtx` (exported from a new
  `engine/ui/frame/glass-host.ts`), holding the `.kb-frame` element (a callback ref into state), so glass drawn by a
  screen inside the page can be mounted in the frame and outside every `[data-kb-jolt]` part while it keeps the
  frame's tokens.
- `Thread.tsx` draws the `kb-new-bar` div through `createPortal` into that element when the context has one, and in
  place, as today, when it has none (a thread drawn with no frame: stories, tests).
- `thread.css` is unchanged unless the bar's look changes in the move; if it does, the rule moves with the bar and the
  task says why.
- Tests first: with a frame, the bar's element is a child of `.kb-frame` and not inside `main.kb-page`; its button
  still calls `showHeld` and its link still goes to `bar.href`. With no frame, it is drawn in the thread as today.

## Task 3. The row says whether it will move

Model: inline

Files: `engine/ui/thread/fold.tsx` (`RowFold`, `useRowFolding`), `engine/ui/cards/types.ts` (`EffectProps.fold`),
`engine/ui/thread/fold.test.tsx`.

- Design section 7. `RowFold` gains `readonly moves: boolean`: whether a change of `open` runs the row's motion.
  `useRowFolding` reads `useFeel()` and the module's `canAnimate()` and puts
  `moves: feel !== null && canAnimate()` into `rowFold`'s memo (its dependencies gain `moves`).
- `EffectProps.fold`'s type becomes `{ readonly open: boolean; readonly toggle: () => void; readonly moves: boolean }`,
  its doc comment saying what `moves` is for: an effect that times something to the row's motion reads it at the press.
  (Or `EffectProps.fold` becomes `RowFold`, if `types.ts` may import from `thread/fold.tsx` without a cycle; the
  builder checks and says which.)
- Tests first (`fold.test.tsx`): `moves` is false in jsdom (no Web Animations), false under `data-kb-motion="reduce"`
  with `Element.prototype.animate` stubbed, and true with it stubbed and the feel on. Fix every place that builds a
  `fold` object by hand in a test or story (`grep -rn "fold: {" engine instances`), giving it `moves: false`.

## Task 4. Divided World's three sounds

Model: haiku

Files: `instances/divided-world/ui/sounds/below-the-fold-open.mp3`, `…/below-the-fold-close.mp3`,
`…/below-the-fold-slam.mp3` (new), `instances/divided-world/ui/sounds/sounds.json`,
`instances/divided-world/ui/sounds.ts`, `instances/divided-world/ui/cards/below-the-fold/ui.ts`,
`instances/divided-world/ui/index.test.tsx`.

- The files, from the takes in `docs/research/2026-11-29-below-the-fold-sounds/sounds/` (design section 1). Run from
  the repository root:
  - `ffmpeg -y -i docs/research/2026-11-29-below-the-fold-sounds/sounds/below-the-fold-swing-raw.mp3 -af "atrim=start=0.18,asetpts=PTS-STARTPTS,afade=t=in:d=0.01" -c:a libmp3lame -q:a 2 instances/divided-world/ui/sounds/below-the-fold-open.mp3`
  - `ffmpeg -y -i docs/research/2026-11-29-below-the-fold-sounds/sounds/below-the-fold-close-raw.mp3 -c:a libmp3lame -q:a 2 instances/divided-world/ui/sounds/below-the-fold-close.mp3`
  - `ffmpeg -y -i docs/research/2026-11-29-below-the-fold-sounds/sounds/below-the-fold-close-raw.mp3 -af "atrim=start=0.41,asetpts=PTS-STARTPTS,afade=t=in:d=0.008" -c:a libmp3lame -q:a 2 instances/divided-world/ui/sounds/below-the-fold-slam.mp3`
- `sounds.json`: three entries after It's Curtains', each with `"source": "ElevenLabs Sound Effects"`, `"maker":
  "Divided World"` and the `license` string the other ElevenLabs entries carry, copied exactly. Then
  `node tools/measure-sounds.mjs` writes `lufs`, `peak` and `sha256`. Expected near: open −18.1 / −9.4, close
  −31.2 / −16.5, slam −30.4 / −16.4 (re-encoding may move them a tenth or two; the measured numbers are the ones
  kept). `node tools/check-sounds.mjs` passes.
- `sounds.ts`: three imports (`belowTheFoldOpen`, `belowTheFoldClose`, `belowTheFoldSlam`, each `?url`), a constant
  `const SLAMS = 'A heavy metal door slams shut';`, and three slots after It's Curtains', with no `level`:
  - `slot('below-the-fold.open', 'below-the-fold-open.mp3', belowTheFoldOpen, 'A heavy metal door creaks open', 'var(--kb-salty)')`
  - `slot('below-the-fold.close', 'below-the-fold-close.mp3', belowTheFoldClose, SLAMS, 'var(--kb-salty)')`
  - `slot('below-the-fold.slam', 'below-the-fold-slam.mp3', belowTheFoldSlam, SLAMS, 'var(--kb-salty)')`
  The header comment's list of whose sounds these are gains Below the Fold's.
- `cards/below-the-fold/ui.ts`: `sounds: ['below-the-fold.open', 'below-the-fold.close', 'below-the-fold.slam']`.
- Test first (`index.test.tsx`, beside "Steel Chair and Laugh Track name the sounds their effects play"): Below the Fold
  names exactly the three keys above, and they are exactly the instance's slots starting `below-the-fold.`; each of the
  three has the caption and ink above. Red first.

## Task 5. The effect plays them and jolts the page

Model: sonnet

Files: `instances/divided-world/ui/below-the-fold/Effect.tsx`, `instances/divided-world/ui/below-the-fold/Effect.test.tsx`.

- Design sections 1, 4, 5 and 9. In the effect:
  - `const sound = useSound();` (`engine/ui/audio/sound.ts`), and `SOUND_OPTS = { group: 'below-the-fold', voices: 1 } as const`.
  - `SLAM_AT_MS = 410`, with a comment: the close take's slam starts about 420 ms in, and the row's close is 380 ms
    (`engine/ui/thread/fold.tsx`); the owner approved 410 on the bench.
  - The sounds and the jolt follow a change of `shown` the effect saw happen, never its first value. The row's bar is
    the engine's, so the effect cannot hang the sound on its press; it keeps a ref of the last `shown`, starting at the
    value at mount, and acts in a `useEffect` on `shown` only when it differs from the ref. So the first drawing, a play
    landing and an admin's ending (each mounts or unmounts the effect) make no sound, and every press (the engine's
    bar, the in-words bar, the Lens's press control) makes exactly one.
  - On an open: cancel any pending slam timer, `void sound.play('below-the-fold.open', SOUND_OPTS)`.
  - On a close: if `fold?.moves` is true, `void sound.play('below-the-fold.close', SOUND_OPTS)` and
    `setTimeout(jolt, SLAM_AT_MS)` (kept in a ref; a new press replaces it); otherwise
    `void sound.play('below-the-fold.slam', SOUND_OPTS)` and `jolt()` at once.
  - On unmount, clear the timer.
  - The header comment gains a paragraph: the sounds, the jolt, and that nothing here is saved or sent.
- Tests first (`Effect.test.tsx`; `useSound` faked as `Curtain.test.tsx` fakes it, recording `play(key, opts)`;
  `jolt` mocked with `vi.mock('../../../../engine/ui/frame/jolt.ts', …)`; fake timers):
  - mount, folded or open, plays nothing and jolts nothing;
  - in-words bar: a press plays `below-the-fold.open` with `{ group: 'below-the-fold', voices: 1 }`; a second press
    plays `below-the-fold.slam` and jolts once, at once;
  - row with `moves: true`: a change of `fold.open` from false to true plays the open; from true to false plays the
    close, jolts nothing before 410 ms and once at 410 ms;
  - row with `moves: true`: closing, then reopening at 200 ms, plays the open and never jolts;
  - row with `moves: false`: a close plays the slam and jolts at once;
  - unmounting with a slam pending jolts nothing afterwards.
  - The existing tests stay green: the bar, the Lens's words and the moment.

## Task 6. In a browser

Model: sonnet

Files: `e2e/fold.spec.ts`, `instances/divided-world/ui/below-the-fold/Fold.board.stories.tsx` (only if the spec needs
the frame drawn around the story; read how `e2e/fold.spec.ts` loads it first).

- Tests, on the story the spec already uses, with `data-kb-motion="full"` set on the root before the press:
  - open, then close the row: within 600 ms of the close press `document.getAnimations()` holds one animation on each
    of `.kb-banner`, `.kb-nav`, `main.kb-page` and `.kb-footer`, and none whose target is inside `.kb-hud`;
  - while that jolt runs, no element whose computed `position` is `fixed` is inside any `[data-kb-jolt]` part (the
    check walks the parts' descendants once, in the page). Poisoned red first by marking `.kb-frame` itself
    `data-kb-jolt` in the test's page, so the HUD falls inside a part, and seeing the check fail;
  - after 1 s no `[data-kb-jolt]` part has a `transform` in its computed style other than `none`;
  - with `data-kb-motion="reduce"`, a close starts no animation on any part.
- By ear, once, with Game sounds on in the story: open and close the row and the ORIGIN box's bar, and say in the PR
  that the slam lands as the row shuts and the reopen silences it. A claim of sound is the builder's ear, so the PR
  says who listened.

## Review focus

- A fixed element inside a jolted part is pulled to that part's box for 260 ms: is there one besides the new-posts bar
  (an effect's canvas or overlay, a card that draws fixed inside a post), and does Task 6's check reach the pages
  where it would be?
- `jolt()` runs on the whole board on a busy thread page: is a transform on `main.kb-page` with hundreds of posts
  composited, or does it repaint the column every frame?
- A press during a running row motion reverses it from where it is (`useFoldMotion`): does a close pressed halfway
  through an open still take 380 ms, so the slam at 410 ms still lands as it shuts?
- The Lens's press control and the bar must take one path: can any route toggle the fold without the sound, or sound
  twice for one press?
- Many folded posts on one page each mount an effect: does anything play or jolt for a post the reader did not press?
