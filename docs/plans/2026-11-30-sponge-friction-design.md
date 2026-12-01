Record, written 2026-11-30.

# The sponge as friction: design and plan

Decided with the owner on 2026-11-30, after the sponge's sounds shipped (`docs/plans/2026-11-30-whoops-graffiti-sounds-design.md`,
PR #1401) and its one caption (`docs/plans/2026-11-30-sponge-one-caption-design.md`). It changes how the sponge
sounds on Whoops! and Graffiti. It adds three controls to the engine's loops and a resonance a slot can declare.

## The problem

The sponge's scrub is one physical thing: a sponge dragged against a metal panel. Its speed and force set how loud it
is, its pitch and its brightness. A back and forth is the same sound as a straight drag: the hand slows to 0 at each
end and speeds up again, and that rise and fall is what we hear as scrubbing.

The shipped voice built the scrub from discrete takes. A take played on each quick turn, and a swipe loop and a drag
loop crossfaded by speed underneath. The owner found the slow drag the most convincing part, because it alone followed
the motion.

## How it was decided

It was decided by listening, in an uncommitted audition in Storybook. The sponge's voice ran one drag loop driven by the
hand's velocity, with a slider for every number. The owner tuned it over three rounds:
1. The defaults below, with no takes and no swipe: "a big improvement".
2. A panel ring, a plate's resonance on the drag: "nice at 0.3".
3. The pitch smoothed over 200 ms rather than 30. At 30 ms the pitch swooped down and up at every turn of a quick
   scrub, which sounded like a record scratch. At 200 ms the scratch was gone.

The idle drips' hiss was reduced too. The owner chose a 12 dB reduction (`docs/research/2026-11-30-sponge-friction/`).

## What was decided

1. **One drag loop, driven by the hand's velocity.** The sponge sounds through `sponge.drag`, plus the suds, the drips
   and (on Whoops!) the goop, which are unchanged except where item 5 says.
   - **The velocity.** Each frame, the voice averages the hand's velocity *vector* over `VEL_TAU_MS` (30 ms), and the
     speed is that vector's length. Because the vector is averaged, not the speed, a reversal passes through 0 and a
     circle keeps its speed. Below `STILL_PX_S` (8 px/s), the hand is at rest.
   - **Volume.** `norm = min(speed / FULL_PX_S, 1)`, with `FULL_PX_S` 900 px/s. The drag's target level is
     `norm ** GAIN_CURVE`, with `GAIN_CURVE` 0.6. Its level follows the target, rising over `ATTACK_MS` (15) and falling
     over `RELEASE_MS` (60).
   - **Pitch.** The drag's rate is `RATE_MIN + (RATE_MAX − RATE_MIN) × norm`, from 0.8 to 1.3. Here `norm` is computed
     from the speed averaged again over `RATE_TAU_MS` (200 ms). The pitch therefore follows how hard the hand is
     scrubbing, and does not swoop at every turn. At rest the rate is `RATE_MIN`.
   - **Brightness.** A lowpass's cutoff is `TONE_MIN_HZ × (TONE_MAX_HZ / TONE_MIN_HZ) ** norm`, from 700 Hz to 9 kHz,
     from the 30 ms speed. Brightness is heard as force.
   - The constants are the audition's values. In the audition the 200 ms lived in the mixer's ramp on the rate. Here it
     lives in the pure voice, where a test can show that a turn does not swoop the pitch. The mixer's own glide stays
     short.
2. **The scrub takes and the swipe are removed.** The ten take files, the swipe file, their slots and manifest entries go.
   So do the voice's turn detection, takes, hold and pitch steps, and the hook's take plays and the `sponge.scrub` group.
   *Weighed:* keeping the takes as accents over the drag. The owner found that no setting of them answered quick
   movements as well as the drag alone.
3. **The panel ring: a slot can declare a resonance, and `sponge.drag` does.** The drag is sent, after its volume,
   through a convolver whose impulse is a metal plate on a frame:
   - The impulse holds the 16 lowest modes of a simply supported plate, `f_mn = BASE × (m² + (n/ASPECT)²) / (1 + 1/ASPECT²)`
     for m and n from 1 to 5, below the Nyquist limit over 1.1.
   - Each mode is a damped sine of amplitude `1/√(m·n)`. Its 60 dB decay is `DECAY_S / (1 + DAMPING × f / 1000)`.
   - Its starting phases are fixed, so the impulse is the same on every build.
   - The impulse is `DECAY_S × 1.5` long, in two channels with different phases.
   - The wet path is mixed at `WET`. The values are `{ baseHz: 260, decayS: 0.9, damping: 0.6, aspect: 0.62, wet: 0.3 }`.
   - Since the send comes after the drag's volume, the ring rises and falls with the drag. When the loop stops, its tail
     rings out, and its nodes are disconnected once the tail has died.
   - Both cards ring: every post is the same panel. *Weighed:* Graffiti dry, with the hook taking a per-card setting.
4. **The engine's loops gain named controls; the instance passes only numbers.** Three fields join `SoundSlot`:
   - `tone?: true`: the loop is built with a lowpass that `setTone` drives.
   - `resonance?`: the ring's numbers, as in item 3.
   - `glideMs?`: the time constant of the loop's gain and tone changes, in ms. The default is 50, today's value. The
     drag uses 20.

   `LoopHandle` gains `setRate(r)` and `setTone(hz)`. The engine owns every Web Audio node. It builds a slot's impulse
   once, when the slot warms with a context, never in the middle of a scrub. The impulse is computed by a recurrence,
   with no `Math.sin` or `Math.exp` per sample. The audition's direct sum took about 160 ms in a browser, which would
   be a hitch.

   A context that cannot make a filter, a convolver or a buffer plays the loop dry and unfiltered, as a context with
   no `playbackRate` plays at rate 1.

   *Weighed:* an insert of Web Audio nodes that the instance builds. That would leak Web Audio into the instance, and
   the engine could neither test it nor bound it.
5. **The drips, denoised.** `sponge-drips-loop.mp3` is replaced by the 12 dB copy in
   `docs/research/2026-11-30-sponge-friction/`, which also records how it was made. Its level is set so the slot plays
   at the gain the owner heard. The drips' target becomes `shown ? 1 − drag : 0`, since the swipe and the hold are gone.
6. **The caption: unchanged to the player.** The sponge still says "Sponge scrubs" on one held line. The hook holds it
   through `sponge.drag`'s slot (it was a take's), while the drag, the suds or the drips sound. It releases the line
   `CAPTION_TAIL_MS` (500, about a slow take's length as before) after they fall quiet, and at the idle stop and on
   unmount, as now.

## Open

- Whether the ring should change with where on the panel the sponge is. A plate's modes depend on where it is struck,
  so the center and the edges would ring differently. Not asked. A later round may try it.

## Within the rules

- **The layers.** The engine's controls, the resonance and the impulse name no card. The numbers are Divided World's,
  in its slots.
- **The masks.** It adds no response, payload, event or timing. All of it happens on the screen of the hand that moves
  the sponge.
- **Ways out.** It adds no state a player, character or post can be put in. The ring's tail ends by itself, and the
  held caption keeps its ways out.
- **An accessible path.** The sounds are a decoration on the wash, not an obstacle, and the caption line is unchanged.
- **A busy instance.** A convolver and a filter exist only for a post whose drag loop is live, and a drag loop is live
  only on a post being scrubbed, until a second after the hand stops. Each slot's impulse is built once per page.

## Plan

Each task is tests first, with its red run.

### Task 1: the engine's loop controls and resonance

Model: sonnet

Files: `engine/ui/audio/types.ts`, `engine/ui/audio/mixer.ts`, `engine/ui/audio/mixer.test.ts`.

- **`types.ts`.** `SoundSlot` gains three fields, each with a doc comment as in decided item 4:
  - `tone?: true`
  - `resonance?: { readonly baseHz: number; readonly decayS: number; readonly damping: number; readonly aspect: number; readonly wet: number }`
  - `glideMs?: number`
- **`mixer.ts`, the context.** `AudioContextLike` gains optional members:
  - `sampleRate?`
  - `createBiquadFilter?()`, returning `{ type; frequency: AudioParamLike; Q: AudioParamLike; connect; disconnect }`
  - `createConvolver?()`, returning `{ buffer; normalize; connect; disconnect }`
  - `createBuffer?(channels, length, rate)`, returning `{ getChannelData(i): Float32Array }`

  The test fakes gain these.
- **`mixer.ts`, the impulse.** Export a pure `plateImpulse(sampleRate, resonance): Float32Array[]` (two channels) as
  decided item 3 says. Compute each mode by the damped resonator recurrence `y[i] = 2r·cos(w)·y[i−1] − r²·y[i−2]`,
  seeded from its phase.
- **`mixer.ts`, warming.** In `warmSlot` (and the unlock pass that calls it), a slot with a `resonance`, on a context
  that has `createBuffer` and `sampleRate`, builds its impulse buffer once. It is cached by `${src}` and the
  resonance's numbers. A loop on a slot whose impulse is not yet cached builds it then.
- **`mixer.ts`, `loop()`.**
  - For a `tone` slot on a context with `createBiquadFilter`, insert a lowpass (Q 0, frequency 20 000) between source
    and voice in `start`'s chain.
  - For a `resonance` slot on a context with `createConvolver`, send the voice's output to a convolver holding the
    impulse, through a wet gain at `resonance.wet`, into the slot's bus.
  - When the loop ends, the convolver and the wet gain are disconnected `fadeMs + decayS × 1500` ms later. Use the
    plain `setTimeout`, as `element()`'s delays already do, and test it with fake timers.
- **`mixer.ts`, the handle.**
  - `setGain` uses `glideMs / 1000` (default 0.05) as its time constant.
  - `setRate(r)` sets `source.playbackRate` by `setTargetAtTime` with time constant 0.03. A non-finite or non-positive
    `r`, a stopped loop, or a source with no `playbackRate` changes nothing (`play` validates `rate` the same way).
  - `setTone(hz)` sets the filter's frequency, clamped to [20, 20 000], with the glide's time constant. A non-finite or
    non-positive `hz`, a stopped loop, or a slot with no `tone` changes nothing.
  - `element()`'s handle gains `setRate` and `setTone` as no-ops.
- **Tests to write first** (number them after the file's last, 51):
  - A `tone` loop's chain is source → filter → voice, and `setTone(2000)` targets the filter's frequency. A loop
    without `tone` makes no filter.
  - `setTone` clamps 50 000 to 20 000. It ignores NaN, 0, −5 and a call after stop.
  - `setRate(1.2)` targets `playbackRate` at 1.2. It ignores NaN, 0 and Infinity, and changes nothing on a source with
    no `playbackRate` (as 16e does).
  - `glideMs: 20` makes `setGain` use 0.02 as its time constant. The default is still 0.05 (test 9 keeps passing).
  - A `resonance` loop sends its voice to one convolver through a gain at `wet`. The convolver holds a buffer of
    `round(sampleRate × decayS × 1.5)` frames. Two loops on the slot share one cached impulse (one `createBuffer`).
  - Warming a `resonance` slot with a context builds the impulse before any loop. Warming it with no context builds
    nothing.
  - After `stop(120)`, the convolver and its wet gain are still connected at `120 + decayS × 1500 − 1` ms, and
    disconnected after.
  - A context with no `createConvolver`, `createBiquadFilter` or `createBuffer` plays a `tone` and `resonance` slot as
    a plain loop, and its `setTone` changes nothing.
  - `plateImpulse(48000, {…})`:
    - It is the same on two calls.
    - Its channels differ.
    - It is finite throughout.
    - Its RMS over the last tenth is below 1/100 of its RMS over the first tenth.
    - The frequency of its strongest bin, by a plain DFT over the first 4096 frames, is within 2 % of one of the modes.
- **Poison.** Build the impulse inside `setGain` instead of at warm time. The warm test must go red.

### Task 2: `SoundPlay`'s loop forwards the controls

Model: inline

Files: `engine/ui/audio/sound.ts`, `engine/ui/audio/sound.test.tsx`, `engine/ui/audio/test-sound.ts`.

- `INERT` gains `setRate` and `setTone` as no-ops.
- The `loop` wrapper keeps the latest rate and the latest tone, as it keeps `gain`, applies them in `.then` once the
  inner handle exists, and forwards them after.
- `fakeSound()`'s loop handles record `setRate` and `setTone` calls, so the hook's tests can read them.
- **Tests first:** a `setRate` and a `setTone` made before the mixer answers reach the inner handle once it exists,
  with the latest value only. After stop, neither is forwarded.

### Task 3: the voice as friction

Model: sonnet

Files: `instances/divided-world/cards/sponge/voice.ts`, `instances/divided-world/cards/sponge/voice.test.ts`.

- **Remove:**
  - the takes and the turn detection: `WINDOW_PX`, `TURN_PX`, `TURN_COS`, `SCRUB_PX_S`, `FAST_PX_S`,
    `FIRST_MOVE_MS`, `SLOW_TAKES`, `FAST_TAKES`, `SLOW_TAKE_MS`, `FAST_TAKE_MS`, `ALONG_PX`, `PITCH_CENTS`,
    `PITCH_STEP_CENTS`, `Take`, `take()`
  - the swipe: `SWIPE_FROM_PX_S`, `SWIPE_FULL_PX_S`, the `swipe` getter
  - the scalar speed, `SPEED_TAU_MS`, and the constructor's `random`
- **`wash(dx, dy, t, overInk)`** returns `void`. It adds the move to the frame's displacement, and still feeds the
  suds, the ink distance and `dist`.
- **`frame(ms)`** computes the velocity, `drag`, the new getters `rate` and `tone`, the drips and the rest, as decided
  items 1 and 5 say. The constants are exported with doc comments: `VEL_TAU_MS`, `STILL_PX_S` (now 8), `FULL_PX_S`,
  `GAIN_CURVE`, `RATE_MIN`, `RATE_MAX`, `RATE_TAU_MS`, `TONE_MIN_HZ`, `TONE_MAX_HZ`, and the drag's `ATTACK_MS` and
  `RELEASE_MS`. Name the drag's 15/60 apart from the shared 40/150 the suds, goop and drips keep.
- **The frame guards stay.** A frame of 0, a negative or a non-finite length changes nothing. Neither does a move of
  zero length.
- **Rewrite the header comment** for the one drag.
- **Tests:**
  - Delete the take and swipe tests (L76–L211 and L275 at main).
  - Keep and adapt the goop, suds, drips, idle and guard tests.
  - Write first:
    - A straight line at 900 px/s brings the drag to 1 and the tone to 9000 ± 1 %, and the rate to within 0.01 of 1.3
      after a second.
    - A back and forth at about 600 px/s peak, with 8 frames a stroke, dips the drag below 0.1 at every turn and
      raises it above 0.6 between turns.
    - A circle at a steady 600 px/s holds the drag within 0.05 of `(600/900) ** 0.6` once settled, and never dips.
    - During that back and forth the rate stays within 0.05 of its mean once settled. This is the record-scratch test:
      with `RATE_TAU_MS` set to `VEL_TAU_MS`, it must go red.
    - At rest the drag is 0 and the rate is `RATE_MIN`.
    - Hovering with the hand still brings the drips up. A fast drag brings them down to `1 − drag`.

### Task 4: the hook drives one drag

Model: sonnet

Files: `instances/divided-world/cards/sponge/useSponge.ts`, `instances/divided-world/cards/sponge/useSponge.test.tsx`.

- **Remove** the take play, its import of `PITCH_CENTS` and `SLOW_TAKE_MS`, `swipe` from `LoopName` and `LOOP_KEY`, and
  the take-held caption path.
- **The caption.** `CAPTION_KEY` becomes `'sponge.drag'`. `CAPTION_TAIL_MS` becomes a plain `500`, with a comment that it
  is about a slow take's length, as decided. The line is held while the drag, the suds or the drips are above 0.
- **Each frame,** after `setGain(level)` on the drag, call `setRate(v.rate)` and `setTone(v.tone)`.
- **Rewrite the header comment.** `tsconfig` placement is unchanged.
- **Tests:**
  - Rewrite those that expect takes or the swipe (L81, L93, L139's swipe line, L171, L192, L223, L237, L278 at main):
    a scrub starts `sponge.drag`, and no play happens.
  - Write first:
    - A scrub calls the drag's `setRate` and `setTone` with the voice's values each frame.
    - "One line, Sponge scrubs" holds through `'sponge.drag'`.
    - The line is released `CAPTION_TAIL_MS` after the last sound.
    - After unmount, a late move calls no `setRate` or `setTone`.

### Task 5: the slots, the files and the cards

Model: sonnet

Files:
- `instances/divided-world/ui/sounds.ts`
- `instances/divided-world/ui/sounds/` and its `sounds.json`
- `instances/divided-world/ui/index.test.tsx`
- `instances/divided-world/ui/cards/whoops/ui.ts` and `instances/divided-world/ui/cards/graffiti/ui.ts`
- `instances/divided-world/cards/whoops/Effect.test.tsx` and `instances/divided-world/cards/graffiti/Effect.test.tsx`
- `docs/research/2026-11-30-whoops-sounds/README.md`

Steps:
- **Delete the files.** Remove `sponge-scrub-slow-1` to `-6`, `sponge-scrub-fast-1` to `-4` and `sponge-swipe-loop`
  (the `.mp3` files), with their manifest entries. In `sounds.ts`, remove their imports and slots,
  `SPONGE_FAST_LEVEL`, `SPONGE_SWIPE_LEVEL`, and the doc line naming the takes and the swipe.
- **The drag's slot.** `sponge.drag` gains `tone: true`, `glideMs: 20` and
  `resonance: { baseHz: 260, decayS: 0.9, damping: 0.6, aspect: 0.62, wet: 0.3 }`. Name each value as a constant with
  a one-line doc comment, as the level constants are named.
- **The drips.** Copy `docs/research/2026-11-30-sponge-friction/sponge-drips-loop.mp3` over the drips file, and run
  `node tools/measure-sounds.mjs`. Set `SPONGE_DRIPS_LEVEL` so the slot's final gain (`gainOf` × level) equals main's
  to within 0.1 dB, and say so in its comment. Measured here, the new peak is −3.8 dBFS against −3.2, so the level is
  about 0.28.
- **The warmed lists.** In the two `ui.ts` files, drop the takes and `sponge.swipe`.
- **`index.test.tsx`.**
  - Drop the 11 rows from `TABLE`, and make the count test "fifty-two slots" (`toHaveLength(52)`).
  - Write first: the drag's slot has `tone`, `glideMs` 20 and the resonance above.
- **The cards' Effect tests.**
  - Whoops!'s `takes()` helper and the plays it expects (L983–L1076 at main) become a scrub that starts and drives
    `sponge.drag`.
  - Graffiti's L159 and L271 become "a scrub of the wall starts the drag loop". Under reduced motion it still does.
- **`docs/research/2026-11-30-whoops-sounds/README.md`** is a record. Add one dated line at its end saying the takes
  and the swipe were removed, and the drips replaced, by this design. Leave the rest as written.
- **Checks.** `node tools/check-sounds.mjs` passes. The PR leaves its license box unticked: it carries an ElevenLabs
  derivative.

## Review focus

- **The impulse's cost at unlock.** All warmed slots are built in the unlock pass. Measure that `plateImpulse` at
  48 kHz takes under 20 ms in a browser. Without the recurrence it took about 160 ms.
- **Nodes on a busy page.** A page with many Whoops! and Graffiti posts must hold a convolver and a filter only for
  posts being scrubbed, and must disconnect each one after its tail. A throttled timer (a hidden tab) may disconnect
  late, but never not at all.
- **The other loops are untouched.** No slot without `tone`, `resonance` or `glideMs` changes its graph or its glide:
  Steel Chair's, Hot Box's and every other loop on main.
- **The ring's sum.** With the wet path at 0.3 and the drag at full level, the bus's limiter must not pump audibly.
  The bus limiter's threshold is −1 dBFS (`LIMITER` in `mixer.ts`). Compare the ring's added peak with it.
