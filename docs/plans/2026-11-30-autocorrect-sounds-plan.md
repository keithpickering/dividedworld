Record, written 2026-11-30.

# Autocorrect's sounds: plan

The design is `docs/plans/2026-11-30-autocorrect-sounds-design.md`; read it whole first. Section numbers below are
its. The cuts are in `docs/research/2026-11-30-autocorrect-sounds/`.

Everything here is Divided World's. No engine file changes.

## Task 1: the files, the manifest and the slots

Model: haiku

Files: `instances/divided-world/ui/sounds/` (the seven files), `instances/divided-world/ui/sounds/sounds.json`,
`instances/divided-world/ui/sounds.ts`, `instances/divided-world/ui/sounds.test.ts`,
`instances/divided-world/ui/cards/autocorrect/ui.ts`.

1. Test first, in `sounds.test.ts`, in the shape of the chip crowd's test: the slots with keys
   `autocorrect.peek-slow-start`, `autocorrect.peek-fast-1`, `autocorrect.peek-fast-2`, `autocorrect.peek`,
   `autocorrect.settle`, `autocorrect.pick`, `autocorrect.peel`, `autocorrect.unroll` and `autocorrect.tear` exist,
   are on the game bus, and carry exactly the captions of section 2.1's table. `peek`, `settle`, `peel` and `unroll`
   are loops and the other five are not. `settle` and `peek` share a file, and so do `peel` and `unroll`. Run it and
   see it fail.
2. `git mv docs/research/2026-11-30-autocorrect-sounds/autocorrect-*.mp3 instances/divided-world/ui/sounds/`. The
   research README stays where it is.
3. Add one `sounds.json` entry for each of the seven files, with `source` "ElevenLabs Sound Effects", and `license`
   and `maker` copied exactly from the `boo-1.mp3` entry. Run `node tools/measure-sounds.mjs` to write `lufs`, `peak`
   and `sha256`. The three shortest files measure at −70 LUFS. That is expected (design section 2.5).
4. In `sounds.ts`, import the seven files with `?url` and add the nine slots, ink `'var(--kb-pepperoni)'` (Autocorrect
   is a Pepperoni card), with these `level`s as named constants above the slots: `AUTOCORRECT_PEEK_LEVEL = 0.9`,
   `AUTOCORRECT_SETTLE_LEVEL = 0.35` and `AUTOCORRECT_UNROLL_LEVEL = 0.6`, each with a one-line comment saying it is
   tuned by ear (design section 4). Add "Autocorrect's" to the header's list of the sounds.
5. In `ui/cards/autocorrect/ui.ts`, add `sounds: [...]` with the nine keys, as Steel Chair's entry has, so the engine
   warms them.
6. Run `node tools/check-sounds.mjs` and the test. Both pass.

## Task 2: the hands say how far tape moved

Model: sonnet

Files: `instances/divided-world/cards/autocorrect/hands.ts`, `instances/divided-world/cards/autocorrect/hands.test.ts`.

Add to `Hands` a method `travel(): Travel` that returns what moved since it was last called, and resets it, as
`drain()` does for events. Export the type:

```ts
/** How far tape moved since `travel()` was last called, px, every field 0 or above. */
export interface Travel {
  /** A peek pulled up or lowered by a hand or a key, the distance whichever way. */
  readonly lift: number;
  /** A let-go peek laying itself down. Always 0 under reduced motion, whose lay-down is instant. */
  readonly lay: number;
  /** A peel line moved forward. */
  readonly peel: number;
  /** A roll pressed back down. */
  readonly unroll: number;
  /** How many peeks began: a peek whose pull went from 0 to above 0. */
  readonly starts: number;
}
```

Where it is counted: in `stepPeek`, the change in `pk.pull` (after it is clamped to the chain's total) goes to `lift`
when the hand or the key holds it and to `lay` when `pk.since !== null` and settings are not reduced. A pull going from
0 to above 0 adds one to `starts`. In `stepWork`, `r.moved` goes to `peel`. In `unroll`, `moved` goes to `unroll`. A
peek that a press picks up again where it is (still up) is not a new start.

Tests first, each red before the change: a hand drag on a reader's peek gives a `lift` equal to the pull's change and
one `start`; a second `travel()` with no tick gives zeros; dragging back gives a positive `lift`; letting go and
ticking past `peekStayMs` gives `lay` and no `lift`; the same under `reduced: true` gives `lay` 0; an author's pick
then peel gives `peel` equal to the stretch's change and no `lift`; dragging behind the line gives `unroll`; a key
peek gives `lift` at a piece's width every 0.45 seconds; re-grabbing a peek that is still up gives no second start.

## Task 3: the voice

Model: sonnet

Files: `instances/divided-world/cards/autocorrect/voice.ts` (new), `instances/divided-world/cards/autocorrect/voice.test.ts`
(new).

A pure class with no DOM and no mixer. Its header comment cites design sections 2.1 and 2.2.

```ts
export type Loop = 'peek' | 'settle' | 'peel' | 'unroll';
export type Once = 'peek-slow-start' | 'peek-fast-1' | 'peek-fast-2';
export interface VoiceSettings { readonly pace: number; readonly peekSettle: number }
export class Voice {
  constructor(settings: VoiceSettings);
  setSettings(settings: VoiceSettings): void;
  /** One frame: what moved and how long the frame was. Returns the one-shots to play now and each loop's gain, 0 to 1. */
  step(t: Travel, ms: number): { readonly once: readonly Once[]; readonly gains: Readonly<Record<Loop, number>> };
}
```

The constants, exported so the tests and the owner can find them: `DECIDE_PX = 24`, `DECIDE_MS = 80`,
`FAST_PX_S = 400`, `LOOP_IN_MS = 300`, `PEEK_FULL_PX_S = 300`, `ATTACK_MS = 40`, `RELEASE_MS = 120`.

- **The start.** A `starts` above 0 opens a window. The window adds up `lift` and ms over the frames that follow,
  the starting frame included. It closes when it holds `DECIDE_PX` or `DECIDE_MS`. Then `once` holds a fast take if
  px ÷ seconds ≥ `FAST_PX_S`, the takes in turn (`peek-fast-1` first), and `peek-slow-start` otherwise. A start while
  a window is open is ignored.
- **The peek loop's lead-in.** From the moment a window closes, the peek loop's target is multiplied by a ramp from 0
  to 1 over `LOOP_IN_MS`.
- **The targets.** Each loop's target is `clamp01(speed / full)`, with speed being the frame's px ÷ seconds, and full as
  in section 2.2's table (`pace` for both peel and unroll). A frame of 0 ms leaves the gains as they were.
- **Smoothing.** Each gain moves toward its target by `1 − exp(−ms / τ)`, with τ `ATTACK_MS` when rising and
  `RELEASE_MS` when falling. A gain below 0.001 is 0.

Tests first: a fast drag (30 px in 50 ms) plays `peek-fast-1`, and the next fast peek plays `peek-fast-2`; a slow drag
(5 px every 16 ms) plays `peek-slow-start` once, at 80 ms; a peek that stops before 24 px still decides at 80 ms; the
peek loop's gain is 0 at the close of the window and rises after it; a steady peel at `pace` approaches 1; a peel at
half `pace` approaches 0.5; frames with no travel bring every gain to 0; the release is slower than the attack (the
gain after one 40 ms frame going up is greater than the fall after one 40 ms frame going down); `lay` drives `settle`
alone, and `unroll` drives `unroll` alone.

## Task 4: the Effect plays them

Model: sonnet

Files: `instances/divided-world/cards/autocorrect/Effect.tsx`, `instances/divided-world/cards/autocorrect/Effect.test.tsx`.

- `const sound = useSound()` (from `engine/ui/audio/sound.ts`), kept in a ref, as `ui/steel-chair/Effect.tsx` does.
- A `Voice`, made with the hands and given the same `pace` and `peekSettle` whenever `setSettings` runs (where `cfg` is
  built).
- In the frame `step` of `run`, after `handsNow().tick(dt)`: `voice.step(handsNow().travel(), dt)`. Each `once` plays
  with `{ group: 'autocorrect', voices: ONCE_VOICES }`, where `ONCE_VOICES = 2`. Each loop whose gain is above 0 is
  started if it is not held, by `sound.loop('autocorrect.<loop>', { id: \`autocorrect:${seed}:<loop>\` })` with no
  group, and given `setGain(gain)`. `seed` is the post's own id, whatever the Effect already keys its regions by.
- `travel()` is drained only in the frame `step`, never in `after`: a pointer move only marks its peek dirty, and the
  tick that follows counts the pull's change (Task 2), so nothing is dropped or counted twice.
- When the frame loop stops (the hands not busy), and on every tick, a loop held at gain 0 for `IDLE_MS = 1000` is
  stopped with `stop(120)` and forgotten. Since the loop does not tick while it is stopped, a `setTimeout` of `IDLE_MS`
  is set when the loop stops, which sets every held loop to 0 and stops them; a new tick clears it.
- On `picked` in `apply`: `sound.play('autocorrect.pick', ...)`, for a key's pick and a pointer's alike, beside what it
  does now. On `torn`: `sound.play('autocorrect.tear', ...)`. Both with the `once` options.
- On unmount, every held loop is stopped with `stop(0)` and the idle timer is cleared.

Tests first, mocking `engine/ui/audio/sound.ts` as `ui/steel-chair/Effect.test.tsx` does, with `loop` returning a
handle whose `setGain` and `stop` are spies: a reader's drag on a strip starts the `autocorrect.peek` loop and plays
one start; the author's pick plays `autocorrect.pick`; a pull past `give` that tears plays `autocorrect.tear`; a key
pick (Shift and Enter held) plays `autocorrect.pick` and still says "Picked. Keep holding to peel."; a post nobody
touches starts no loop; unmounting stops every loop it started; after the hands go idle and `IDLE_MS` passes, the
held loops are stopped.

## Task 5: where the owner listens

Model: inline

Files: `instances/divided-world/ui/autocorrect/Autocorrect.board.stories.tsx`.

Add to the header comment a paragraph: with Game sounds on, peek and peel `OneLight` (a reader) and `OneAuthor` (the author) to hear the
sounds, and where their numbers are (`cards/autocorrect/voice.ts` for the start and the speeds, `ui/sounds.ts` for
the levels). Add no story.

## Review focus

- A loop started for a post and never stopped: a post that unmounts mid-peel, a peek laying down when the hands go
  idle, a second Effect for the same post (the same loop id twice). A leaked loop is a source playing silently forever.
- A pointer move between ticks: its distance must reach `travel()` once, on the next tick, and never be dropped or
  counted twice.
- A start decided on a frame where the hand barely moved because the frame loop had just started (the first `dt` is
  16 ms by default in `run`).
- The `autocorrect` group's two voices are the page's, not the post's: two posts' one-shots at once fade the oldest.
- Nothing about who owns a post or a play reaches a sound: the author's sounds play because the author's own hand is
  on the tape, as the peel itself does.
