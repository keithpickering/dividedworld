Record, written 2026-11-30.

# The sponge's sounds, for Whoops! and Graffiti: plan

The design is `docs/plans/2026-11-30-whoops-graffiti-sounds-design.md`; read it whole first. Section numbers below are
its. The cuts are in `docs/research/2026-11-30-whoops-sounds/`, with a README saying how each was made.

Task 1 is the engine's (one option on the mixer, naming no card). Tasks 2 to 7 are Divided World's.

## Task 1: the mixer plays at a rate

Model: sonnet

Files: `engine/ui/audio/mixer.ts`, `engine/ui/audio/mixer.test.ts`, `engine/ui/audio/sound.ts`.

Design section 2.3.

1. Tests first, in `mixer.test.ts`, beside test 16 (the tail tests). Give `FakeSource` an optional
   `playbackRate?: FakeParam = new FakeParam();` with a comment that a test deletes it to make a context that cannot
   change a source's rate. Then:
   - **16d.** With `longer(2)` and the clock at 10, `await m.play(boo, { rate: 1.25, tailMs: 250 })` answers
     `{ lengthMs: 1600 }`; the source's `playbackRate.value` is 1.25; the voice's last ramp is `[0, 11.6]`; and its last
     `set` is at 11.35 (the tail is the same 250 ms of real time).
   - **16e.** For each of `0`, `-1`, `NaN` and `Infinity`, `play(boo, { rate })` answers `{ lengthMs: 2000 }` and leaves
     the source's `playbackRate.value` at 1. Then, with `createBufferSource` wrapped to delete each source's
     `playbackRate`, `play(boo, { rate: 1.25 })` answers `{ lengthMs: 2000 }`.

   Run them: 16d fails. (16e passes before the change, because the option is ignored; it guards the fallback.)
2. In `mixer.ts`:
   - `SourceLike` gains `playbackRate?: AudioParamLike`, commented: absent on a context that cannot change a source's
     rate, which then plays at 1.
   - `Mixer.play`'s options gain `rate?: number`.
   - `start(c, slot, buffer, looped, fadeInMs, tailMs = 0, rate = 1)`: after `const now = c.currentTime;`, take
     `const heard = source.playbackRate ? rate : 1;`, call `source.playbackRate.setValueAtTime(heard, now)` when it is
     present and `heard !== 1`, and use `const duration = buffer.duration / heard;` everywhere `buffer.duration` is used
     for the natural end and the fade-in's cap. Return `duration` beside `source`, `voice` and `naturalEnd`.
   - In `play`, read `const rate = typeof o.rate === 'number' && Number.isFinite(o.rate) && o.rate > 0 ? o.rate : 1;`,
     pass it to `start`, and answer `{ lengthMs: Math.round(duration * 1000) }`.
   - The header comment, after the sentence on `tailMs`: a play may ask for a `rate`, the speed its file plays at (pitch
     with it, as a tape's); its ramps, its natural end and the length it answers are of the file as heard at that rate; a
     rate that is not a finite number above 0 is read as 1, and a context whose sources have no rate plays at 1.
3. In `sound.ts`, `SoundPlay.play`'s options gain `rate?: number`, and its doc comment a line: `rate` is the speed the
   file plays at, and its pitch with it (1 when it is not given); the caption lasts the file as heard at that rate.
   `useSound().play` already hands its options to the mixer whole, so no other line changes.
4. Run `mixer.test.ts` and `sound.test.tsx`. All pass. Run `npm run typecheck`.

## Task 2: the files, the manifest and the slots

Model: haiku

Files: `instances/divided-world/ui/sounds/` (the sixteen files), `instances/divided-world/ui/sounds/sounds.json`,
`instances/divided-world/ui/sounds.ts`, `instances/divided-world/ui/index.test.tsx`,
`instances/divided-world/ui/cards/whoops/ui.ts`, `instances/divided-world/ui/cards/graffiti/ui.ts`.

1. Test first, in `index.test.tsx`'s "Divided World's sounds" table (`TABLE`): add one row for each slot of design
   section 2.1, after the Autocorrect rows, in this order: `sponge.scrub-slow-1` to `-6`, `sponge.scrub-fast-1` to `-4`,
   `sponge.drag`, `sponge.swipe`, `sponge.pops`, `sponge.drips`, `whoops.goop`, `whoops.splat`. Each row has the file,
   caption and `level` of the table, ink `'var(--kb-salty)'`, and `loop: true` for the five loops. The test that counts
   the slots grows by sixteen, its title's number with it. Run it and see it fail.
2. `git mv docs/research/2026-11-30-whoops-sounds/*.mp3 instances/divided-world/ui/sounds/`. The research README stays.
3. Add one `sounds.json` entry for each of the sixteen files, after the Autocorrect entries, with `source`
   "ElevenLabs Sound Effects", and `license` and `maker` copied exactly from the `boo-1.mp3` entry. Run
   `node tools/measure-sounds.mjs` to write `lufs`, `peak` and `sha256`. The four fast scrubs measure at −70 LUFS; that
   is expected (the README).
4. In `sounds.ts`, import the sixteen files with `?url` and add the sixteen slots with `slot(...)`, after Autocorrect's,
   in the order of step 1, ink `'var(--kb-salty)'`. One caption constant for the takes: `SCRUB = 'Sponge scrubs'`, with
   a one-line comment that every take shares it, so a hand scrubbing back and forth is one line on the caption stack.
   Name the levels above the slots, each with a one-line comment saying it is tuned by ear (design section 5):
   `SPONGE_FAST_LEVEL = 0.5`, `SPONGE_DRAG_LEVEL = 0.5`, `SPONGE_SWIPE_LEVEL = 0.7`, `SPONGE_POPS_LEVEL = 0.25`,
   `SPONGE_DRIPS_LEVEL = 0.3`, `WHOOPS_GOOP_LEVEL = 0.4`, `WHOOPS_SPLAT_LEVEL = 0.6`. Add "the sponge's (Whoops!'s and
   Graffiti's) and Whoops!'s ink's" to the header's list of the sounds.
5. In `ui/cards/whoops/ui.ts`, add `sounds: [...]` with the sixteen keys; in `ui/cards/graffiti/ui.ts`, the fourteen
   `sponge.*` keys. The engine warms them (`CardUi.sounds`), as Steel Chair's are.
6. Run `node tools/check-sounds.mjs` and the test. Both pass.

## Task 3: the voice

Model: sonnet

Files: `instances/divided-world/cards/sponge/voice.ts` (new), `instances/divided-world/cards/sponge/voice.test.ts` (new).

A pure class with no DOM and no mixer, in px of the post's box and ms. Its header comment states design section 2.2's
rules in prose. Every number is an exported constant with a one-line comment:

`WINDOW_PX = 40`, `TURN_PX = 14`, `TURN_COS = -0.5`, `SCRUB_PX_S = 250`, `FAST_PX_S = 600`, `FIRST_MOVE_MS = 16`,
`SLOW_TAKES = 6`, `FAST_TAKES = 4`, `SLOW_TAKE_MS = 470`, `FAST_TAKE_MS = 260`, `ALONG_PX = 120`, `PITCH_CENTS = 80`,
`PITCH_STEP_CENTS = 25`, `DRAG_FULL_PX_S = 250`, `SWIPE_FROM_PX_S = 250`, `SWIPE_FULL_PX_S = 700`, `SPEED_TAU_MS = 40`,
`STILL_PX_S = 10`, `POP_FILL_PX = 500`, `POP_DRAIN_MS = 1200`, `GOOP_FULL_PX_S = 500`, `DRIP_IN_MS = 300`,
`DRIP_OUT_MS = 200`, `ATTACK_MS = 40`, `RELEASE_MS = 150`.

```ts
export type Take = { readonly kind: 'slow' | 'fast'; readonly n: number; readonly rate: number };
export class Voice {
  /** `random` gives each take its pitch: a number from 0 up to 1, as `Math.random` does. */
  constructor(random?: () => number);
  /** The loops' levels, 0 to 1, after the last frame. */
  readonly drag: number; readonly swipe: number; readonly pops: number; readonly goop: number; readonly drips: number;
  /** The sponge moved by (dx, dy) px at `t` ms, over ink or not. The take to play, if this move turned. */
  wash(dx: number, dy: number, t: number, overInk: boolean): Take | null;
  /** The author's pen moved `px`. */
  pen(px: number): void;
  /** Whether the drawn sponge cursor is over the post. */
  hover(on: boolean): void;
  /** The stroke ended: the next move starts one with nothing behind it to turn against. */
  end(): void;
  /** A frame of `ms`: the loops follow the moves since the last frame. True while any loop is above 0 or the sponge shows. */
  frame(ms: number): boolean;
}
```

How (design section 2.2):
- `wash` adds the move's length to the frame's distance (and to the ink's when `overInk`), and to the suds
  (`pops = min(1, pops + d / POP_FILL_PX)`). It keeps the path behind the hand as a queue of moves no longer than
  `WINDOW_PX` beyond its newest (drop the oldest while what is left is still `WINDOW_PX` or more), with their summed
  heading and length. A move is a turn when the window holds `TURN_PX` or more and the cosine between the move and the
  window's heading is below `TURN_COS`. On a turn: the stretch's speed is its length over the time since it began (the
  first move of a stroke begins it `FIRST_MOVE_MS` earlier); at `SCRUB_PX_S` or more a take plays, fast at `FAST_PX_S`
  or more; the drag and the swipe are held silent for the take's length (`SLOW_TAKE_MS` or `FAST_TAKE_MS`, divided by its
  rate), and the distance along since the take is reset. Then the window, the stretch and its start begin again from the
  move that turned. A move that is not a turn, while the hold is on, adds to the distance along, and at `ALONG_PX` the
  hold ends.
- Takes go round in order within each kind. Each take's pitch, in cents, is `(random() * 2 - 1) * PITCH_CENTS`; if that
  is within `PITCH_STEP_CENTS` of the last take's, it is the last's moved `PITCH_STEP_CENTS` toward 0's side (down from
  a positive last, up from a negative or zero one). The rate is `2 ** (cents / 1200)`.
- `frame(ms)`: the smoothed speed moves toward the frame's distance over `ms` (in px a second) by
  `1 − exp(−ms / SPEED_TAU_MS)`, and is 0 below `STILL_PX_S`. The swipe's target is
  `clamp01((speed − SWIPE_FROM_PX_S) / (SWIPE_FULL_PX_S − SWIPE_FROM_PX_S))`, the drag's
  `min(1, speed / DRAG_FULL_PX_S) * (1 − swipeTarget)`, both 0 while the hold is on; the goop's `min(1, inkSpeed /
  GOOP_FULL_PX_S)` from the frame's ink distance, unsmoothed. Each moves toward its target by `1 − exp(−ms / τ)`, τ
  `ATTACK_MS` rising and `RELEASE_MS` falling, and is 0 below 0.01 with a target of 0. Then the drips' target: 0 unless
  hovering, 0 while the hold is on, else `1 − max(drag, swipe)` (the levels just computed), followed with τ `DRIP_IN_MS`
  rising and `DRIP_OUT_MS` falling. The hold counts down by `ms`. The suds drain: `pops *= exp(−ms / (POP_DRAIN_MS / 3))`,
  0 below 0.01. The frame's distances are reset.

Tests first, with a helper that moves the sponge a frame at a time (a move, then `frame(16)`), and paths for a straight
line, a back and forth, a circle and a figure 8 (a lemniscate 400 px across, traced at a given px a frame). Each test
here was driven red in the audition by the defect it names; drive each red again:
- No take before the first turn; each turn of a scrub at 375 px a second plays a slow take, the six in turn; quick turns
  (16 px a frame, 4 frames a stroke) play the four fast takes in turn; a back and forth below `SCRUB_PX_S` plays none; a
  scrub plays the same takes over bare post as over ink (poison: gate the take on `overInk`); a sideways wobble is no
  turn; after `end()`, the first move back is no turn.
- Each take's rate is within `PITCH_CENTS` of 1 and at least `PITCH_STEP_CENTS` from the last, with `Math.random` and with
  `random` fixed at 0, 0.5 and 0.999 (poison: drop the step).
- A quick figure 8 (`SWIPE_FULL_PX_S`) plays no take, with the swipe above 0.8 and the drag below 0.2; so do a quick
  circle of radius 80 and a quick straight line (poison: a 100,000 px window and a cosine of −0.2).
- A trail at half `DRAG_FULL_PX_S` holds the drag between 0.4 and 0.6 and the swipe at 0; at the midpoint of the
  swipe's range both are between 0.35 and 0.65; at `SWIPE_FULL_PX_S` the swipe is above 0.9 and the drag below 0.1
  (poison: the drag never gives way).
- While quick turns play takes, the drag and the swipe stay below 0.05 (poison: the swipe not held); after a slow take,
  a move straight on at `SWIPE_FULL_PX_S` brings the swipe above 0.5 once it has gone `ALONG_PX`, while the take is still
  sounding at its quickest rate (poison: no early release).
- With moves only every fourth frame at `SWIPE_FULL_PX_S`, the swipe stays above 0.75 and within 0.15 of itself (poison:
  the raw frame speed).
- The goop follows the sponge over ink and is 0 over bare post (poison: count every move as ink); the pen moves the goop
  and nothing else; the suds fill over bare post.
- Hovering with the hand still brings the drips above 0.9 within a second; a quick straight line while hovering keeps
  them below 0.1; they come back when the hand rests; `hover(false)` brings them to 0 (poison: drips that ignore the
  drag).
- When the hand stops, the drag, the swipe and the goop are 0 within 900 ms, the suds still above 0; a further two
  seconds and the suds are 0 and `frame` answers false; while hovering it answers true.

Run them: each passes, and each poison makes its test fail.

## Task 4: the hook

Model: sonnet

Files: `instances/divided-world/cards/sponge/useSponge.ts` (new), `instances/divided-world/cards/sponge/useSponge.test.tsx`
(new), `instances/divided-world/cards/whoops/cursor.ts`.

Design sections 2.5 and 2.7.

```ts
export interface Sponge {
  /** The sponge moved from `a` to `b`, px of the post's box; `overInk` when ink lay under it (only the goop asks). */
  move(a: { readonly x: number; readonly y: number }, b: { readonly x: number; readonly y: number }, overInk: boolean): void;
  /** The author's pen moved `px`. */
  pen(px: number): void;
  /** A stroke, or a sweep's line, ended. */
  end(): void;
  /** Whether the drawn sponge cursor is over this post now. */
  hover(on: boolean): void;
}
export function useSponge(o: { readonly goop: boolean }): Sponge;
```

- `useSound()` (from `engine/ui/audio/sound.ts`), kept in a ref. One `Voice` for the component's life. An id from
  React's `useId()` keys the loops: `${id}:drag`, `${id}:swipe`, `${id}:pops`, `${id}:drips`, and `${id}:goop` when
  `goop` is true. Loops are started with `sound.loop(key, { id })` and no group.
- `move` calls `voice.wash(b.x − a.x, b.y − a.y, performance.now(), overInk)` and, for a take, plays
  `sponge.scrub-${kind}-${n}` with `{ group: 'sponge.scrub', voices: 2, fadeMs: 40, rate }`. `pen`, `end` and `hover`
  call the voice's. Each of `move`, `pen` and `hover(true)` wakes the frame loop.
- The frame loop (`requestAnimationFrame`) calls `voice.frame(dt)`, starts the loops not yet held, and sets each held
  loop's gain to its level. When every level has been 0 and the sponge has not shown for `IDLE_MS = 1000`, it stops each
  held loop with `stop(120)`, forgets them, and stops itself. A loop that is never above 0 is never started.
- On unmount: cancel the frame, stop every held loop with `stop(0)`.
- The returned object is stable (`useMemo` over refs), so an Effect's callbacks need not depend on it.
- In `cursor.ts`, export `canShow(e)`: whether the drawn cursor would show for this pointer (today's `canAct`), so an
  Effect asks the same question the cursor does.

Tests first, mocking `engine/ui/audio/sound.ts` as `ui/below-the-fold/Effect.test.tsx` does, with `loop` returning a
handle whose `setGain` and `stop` are spies, and driving frames with fake timers or a stubbed `requestAnimationFrame`:
a back and forth plays `sponge.scrub-*` takes in the `sponge.scrub` group with a `rate`; a quick straight line starts
the drag and swipe loops and plays no take; `hover(true)` with no move starts the drips loop alone; with `goop: false`
no goop loop is ever started, over ink or not; after the hand stops and `IDLE_MS` passes, every held loop is stopped
and a new move starts them again; unmounting stops every loop it started.

## Task 5: Whoops! plays them

Model: sonnet

Files: `instances/divided-world/cards/whoops/Effect.tsx`, `instances/divided-world/cards/whoops/Effect.test.tsx`.

- `const sponge = useSponge({ goop: true })`.
- In `throwSuds(a, b, overInk)`, first: `sponge.move({ x: a[0] * bx.w, y: a[1] * bx.h }, { x: b[0] * bx.w, y: b[1] * bx.h }, overInk)`,
  before the `motionReduced()` return (design section 2.7). Every wash, a pointer's, a finger's and the sweep's, passes
  through it.
- In `extend`, the pen's branch (`s.tool === 'ink'`): `sponge.pen(...)` with the move's length in px of the box.
- In `conclude`, where `drops` is known: `if (drops) void sound.play('whoops.splat')`, with `sound` from `useSound()`.
- `sponge.end()` in `finish` (before its early return), in `closeSweepStroke`, and in `stopSweep`.
- In `showCursor`, after `cursor.over(...)`: `sponge.hover(shown.current.mode === 'sponge' && canShow(e))`; where the
  Effect calls `cursor.leave(...)` (the pointer leaving, a stroke lost), `sponge.hover(false)`.
- In `Effect.test.tsx`, mock `engine/ui/audio/sound.ts` (`useSound` and `useWarmSounds`), since the world these tests
  mount has no instance sounds and a missing key throws in development. Add `canShow` to the `cursor.ts` mock if the
  test mocks it. Tests first: a drag across the ink plays a `sponge.scrub-*` take only when it turns; a fast pen lift
  with drops plays `whoops.splat`; under reduced motion a scrub still reaches the hook.

## Task 6: Graffiti plays them

Model: sonnet

Files: `instances/divided-world/cards/graffiti/Effect.tsx`, `instances/divided-world/cards/graffiti/Effect.test.tsx`.

- `const sponge = useSponge({ goop: false })`.
- In `throwSuds(a, b)`, first: `sponge.move(...)` in px of the box, with `overInk` false, before the `motionReduced()`
  return.
- `sponge.end()` in `finish`, `closeSweepStroke` and `stopSweep`.
- In `showCursor` and where the cursor is shown with `'sponge'` on a press: `sponge.hover(shown.current === 'sponge' && canShow(e))`
  (or `canShow(e)` where the mode is `'sponge'` outright); beside each `cursor.leave(...)`, `sponge.hover(false)`.
- The draw mode (`Compose.tsx`) is untouched.
- `Effect.test.tsx` mocks `whoops/cursor.ts` with `over`, `press` and `leave`: add `canShow: () => true`. Mock
  `engine/ui/audio/sound.ts`. Tests first: a scrub of the wall that turns plays a `sponge.scrub-*` take; no
  `whoops.goop` loop is ever asked for.

## Task 7: where the owner listens

Model: inline

Files: `instances/divided-world/ui/whoops/Layers.board.stories.tsx`, `instances/divided-world/ui/graffiti/Wall.board.stories.tsx`.

Add to each header comment a paragraph: with the toolbar's "Game sounds on", scrub the ink (or the wall) back and
forth, in long sweeps and slowly, and hover the sponge still, to hear the sounds; the motion's numbers are in
`cards/sponge/voice.ts` and the levels in `ui/sounds.ts`. Add no story.

## Review focus

- A loop started and never stopped: a post that unmounts mid-scrub, a hover that ends by the post leaving the page
  rather than a pointer leaving, two Effects for the same post (the hook's `useId` keeps their loops apart). A leaked
  loop is a source playing silently forever.
- The drips while a stroke is live: the cursor stays shown, so `hover` stays true; the drips must still fall under the
  drag and the swipe, and under a take's hold.
- A move counted twice or not at all: `throwSuds` is the one place a wash is heard; a sweep's first point
  (`throwSuds(p, p)`) is a zero move and must play nothing.
- The `sponge.scrub` group's two voices are the page's: Whoops! and Graffiti on one post (a splat over a wall) share it,
  which is right, since one hand scrubs one of them at a time.
- The engine's `rate` on a play in a group: the group's fade-out uses the play's natural end, which is now the
  rate's; a replaced take at a high rate must still fade, not step.
- Nothing about who owns a post or a play reaches a sound: the author's pen and splat play because the author's own hand
  is on the post, as the pen's ink does.
