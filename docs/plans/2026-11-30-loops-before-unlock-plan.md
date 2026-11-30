# A loop asked for before the first gesture waits for it; Tune It Out's hiss follows the drawn static: plan

Record, written 2026-11-30. The plan for `docs/plans/2026-11-30-loops-before-unlock-design.md`. One build session builds it
in one PR from `main`, in one release. No setting changes shape, there is no migration and no SQL, and no deployed
database, bucket or connector is touched.

**The layers.** Task 1 is the engine's (`engine/ui/audio/`) and names no card or instance. Task 2 is the instance's
(`instances/divided-world/ui/tune-it-out/`). Task 3 is the e2e.

Every task is test first: name the test, record its red run, then write the code. No check is added; Task 3's e2e test
has its poison.

## Task 1: a loop asked for before the unlock waits for it

Model: sonnet

Files: `engine/ui/audio/mixer.ts`, `engine/ui/audio/mixer.test.ts`, `engine/ui/audio/sound.test.tsx`.

- `mixer.ts`, `loop(slot, o)`: when `buses[slot.bus].on` and `ctx` is null, it waits for the unlock instead of answering
  null. The waiters are a set (`loopsBeforeUnlock`) of `{ cancelled?: () => boolean; go: () => void }`. A new request
  first deletes the waiters whose `cancelled?.()` is true, then adds its own. `open(c)` takes and empties the set and
  calls each `go`. After waking, the loop runs its usual path (`ready`, then `cancelled`), so a bus turned off
  meanwhile, or a handle stopped meanwhile, makes nothing. A bus that is off when asked answers null at once, as now.
  `play` is unchanged.
- The header's "Nothing is queued" sentence and `loop`'s doc comment on the `Mixer` interface say that a loop waits for
  the unlock and a one-shot does not, and why.
- **Tests first** (`mixer.test.ts`):
  - Test 1 is split. "before unlock, play returns null and makes no context" keeps its assertion for `play`. The new
    "a loop asked before the unlock makes no context and no source, and starts at the unlock" awaits the unlock and
    sees one looping source started.
  - "a loop asked before the unlock whose `cancelled()` turns true makes no source at the unlock".
  - "a loop asked before the unlock on a bus that is off answers null at once".
  - "a loop asked before the unlock, on a bus turned off before the unlock, answers null at the unlock".
  - "waiters whose `cancelled()` is true are dropped at the next request": ask ten, cancel nine, ask one more, unlock.
    Two sources start, and the internal set is never larger than the live waiters. Assert this through a count the
    test can see: the `cancelled` calls made at the next request.
- **Tests first** (`sound.test.tsx`): "a loop asked for before the unlock sounds at the unlock with the latest gain".
  `useSound().loop`, then `setGain(0.7)`, then unlock: the voice's gain ramps toward 0.7 × the slot's gain, and its
  caption is held.

## Task 2: the hiss follows the drawn static

Model: inline

Files: `instances/divided-world/ui/tune-it-out/Cover.tsx`, `instances/divided-world/ui/tune-it-out/Cover.test.tsx`.

- `snowShown` (now worked out under the effects, in the render's tail) moves above the mix's effect as one value. The
  mix sets `hiss.setGain(live1 * shown)` and `voice.setGain(live1 * (1 - shown) * (1 - 0.6 * sig.roll))`. The effect's
  dependencies take `shown` in place of `sig.snow`. The header line on the sound says the mix follows the drawn static.
- **Tests first** (`Cover.test.tsx`):
  - The existing mix test's expected gains change to the drawn static (`0.08 + 1.02 × snow`, capped).
  - New: "a slip's surge raises the hiss to the view and drowns the channel's sound", fired from a drawn channel's
    segment end. During the surge the hiss is at the share in view and the voice is at 0.

## Task 3: in a browser, the hiss plays when the post showed before the first gesture

Model: sonnet

Files: `e2e/season-two-cards.spec.ts`.

- A test, "Tune It Out: the hiss plays when the post was in view before the first gesture". Game sound goes on after the
  spec's `quiet` (an init script registered after it). An init script records each looping `AudioBufferSourceNode`
  started and the `GainNode` it connects to. Give the set known stations with the dials on static, and reload. Wait
  until the set has shown for a second (the hiss was asked for before any gesture). Then press an arrow on the fine
  tuning, which is the gesture. Within two seconds one loop is started and its gain is above 0.3.
- Poison `tune-hiss` (added to `POISON_KEYS`): an init script that makes a looping source's `start` do nothing. Fails at
  "the hiss is playing".

## Review focus

- Loops other cards ask for before the first gesture (any `useSound().loop` caller) now start at the unlock instead of
  never. Read each caller for a loop that would now sound when it should not.
- The waiting set at a busy instance: a reader scrolling through many posts with loops before any gesture. Waiters are
  pruned on each request, so only the live ones are held.
- The surge now raises the hiss to the share in view for `SURGE_MS`. Check that it is not jarring next to the voice
  dropping to 0, and that the caption bar shows "[static hiss]" through it.
