Record, written 2026-12-11.

# The front door's sound switch: plan

Carries out `docs/plans/2026-12-11-door-sound-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-11-door-sound-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-11-door-sound-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code (`npx vitest run <file>`). Run `npm run typecheck` and `npm run build` once after the last
task, with the tail in the PR. No database, bucket or connector is touched.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Task 1 and Task 2's door and hook are engine. Task 2's two effects are Divided World's and only take
the label the engine's hook gives them. The engine names no instance.

**The masks.** Nothing added reads or sends anything. The unlock is the visitor's own browser's state, and the door's
switch lives in memory on the door.

**Ways out.** The door's switch is turned either way by the button or the Lens's toggle, and a reload puts it back on.
A refused unlock is asked again by the next gesture.

## Task 1. The page says when it is unlocked, and a stage can hold the interface bus

Model: sonnet

**Files:** `engine/ui/audio/mixer.ts` (`Mixer` gains `unlocked(): boolean` and `onUnlock(fn): () => void`, told from
`open` the first time it unlocks), `engine/ui/audio/sound.ts` (`SoundStage`, `createSound`'s `applyBusesNow` and
`stageSound`, `SoundPage`, a new `useSoundUnlocked`), `engine/ui/audio/sound.test.tsx`, `engine/ui/audio/mixer.test.ts`.

- `Mixer.unlocked()` is true once `open` has run. `onUnlock(fn)` calls `fn` once when the mixer unlocks (never, if it
  already has: a caller reads `unlocked()` first), and returns the way to stop.
- `SoundPage` gains `unlocked(): boolean` and `onUnlock(fn)`, passed through from its mixer.
- `useSoundUnlocked(): boolean` is `useSyncExternalStore` over the module's page: subscribe with `page.onUnlock`, read
  `page.unlocked()`, server snapshot `false`. It reads `page` when it subscribes, so a test's `resetSound` is seen by a
  hook mounted after it. It arms the page (`page.arm()` in an effect), as `useSound` does.
- `SoundStage` becomes `{ gameSound: 'off' | 'on'; interfaceSound?: 'off' | 'on' }`. In `applyBusesNow`, the interface
  bus is on when the newest stage that names `interfaceSound` says `'on'`; when no stage names it, it is the
  preference's, as now. With no preference told, a stage's bus plays at volume 100 and a bus no stage speaks for is set
  off at 100 (the interface bus too: today it is not set at all). The game bus is as today. `stageSound` copies
  `interfaceSound` into its own record.
- The comments on `SoundStage`, `stageSound` and the module say what changed and why (the door's design, section 2).

Boundary: engine/ui/audio/sound.ts, engine/ui/audio/mixer.ts

Spec: `createSound(deps)` with `deps` the test's own `MixerDeps`: `makeContext` returns a fake `AudioContextLike` whose
`resume` resolves (or rejects, where a row says so), whose `state` is `'suspended'` until `resume` resolves and
`'running'` after, whose `decodeAudioData` resolves `{ duration: 1 }` and whose gain, buffer-source and destination are
inert fakes; `fetchBytes` resolves an 8-byte buffer; `now` returns 0. A gesture is
`document.dispatchEvent(new Event('pointerdown'))`, after `page.arm()`; "settled" means after awaiting the microtasks
the resume's promise needs (`await new Promise((r) => setTimeout(r, 0))`). "Heard" for a bus means
`page.mixer.play(slot)` with a slot on that bus (`{ key, src, bus, caption }`) resolves non-null after the unlock; "not
heard" means it resolves null. Each test calls `page.dispose()`.

| case | expected |
| --- | --- |
| a fresh page | `page.unlocked()` is false |
| a gesture, settled | `page.unlocked()` is true |
| a gesture whose resume rejects, settled | `page.unlocked()` is false; a second gesture whose resume resolves, settled, makes it true |
| `page.onUnlock(fn)` then a gesture, settled | `fn` called once; a second gesture calls it no more |
| `page.onUnlock(fn)`, then its returned stop, then a gesture | `fn` never called |
| `stageSound({ gameSound: 'on', interfaceSound: 'on' })` with no preference, unlocked | game and interface both heard |
| `stageSound({ gameSound: 'on', interfaceSound: 'off' })` with no preference, unlocked | game heard, interface not (`[holds]`) |
| `stageSound({ gameSound: 'on' })` with no preference, unlocked | game heard, interface not (`[holds]`) |
| preference `{ gameSound: 'off', gameVolume: 80, interfaceSound: 'off', interfaceVolume: 80 }`, then `stageSound({ gameSound: 'on', interfaceSound: 'on' })`, unlocked | both heard; after the stage's release, neither |
| preference with `interfaceSound: 'on'`, then `stageSound({ gameSound: 'off' })`, unlocked | interface heard, game not (`[holds]`) |
| preference with `interfaceSound: 'on'`, then `stageSound({ gameSound: 'on', interfaceSound: 'off' })`, unlocked | game heard, interface not |
| two stages, the older `{ gameSound: 'on', interfaceSound: 'on' }`, the newer `{ gameSound: 'on' }`, no preference | interface heard: the newest stage that names it wins |

And `useSoundUnlocked()`, rendered in a component after `resetSound(deps)` with the same fakes: it reads `false`; after a
gesture, settled (inside `act`), it reads `true`.

Acceptance: `engine/ui/audio/sound.door-sound.acceptance.test.tsx`

The pack carries stub patches for `sound.ts` and `useGameSound.ts` (the new names, typed, unbuilt) so the laid tests
typecheck; the build replaces them.

## Task 2. The door's one switch, shown as heard, and the Lens's toggle on it

Model: sonnet

**Files:** `engine/ui/staged.ts` (`StagedSoundCtx`), `engine/ui/audio/useGameSound.ts`,
`engine/ui/front-door/FrontDoor.tsx` (`SoundToggle`, the `noisy` memo, the stage effect, the provider),
`engine/ui/front-door/FrontDoor.test.tsx` (its toggle tests read **Sound: on** at mount; they change to the new
table), `engine/ui/audio/useGameSound.test.tsx`, `instances/divided-world/ui/laugh-track/Effect.tsx` and
`instances/divided-world/ui/steel-chair/Effect.tsx` (the toggle's `label` becomes `gameSound.label`; their tests look
for `Game sounds`, which still holds signed in).

- `engine/ui/staged.ts` exports `StagedSoundCtx = createContext<GameSoundSwitch | null>(null)` and the type
  `GameSoundSwitch = { readonly on: boolean; set(on: boolean): void; readonly label: string }`. `useGameSound.ts`
  imports the type from there (staged.ts imports nothing of the audio's, so no cycle).
- `useGameSound(): GameSoundSwitch` calls `usePreferenceSaves` as now and `useContext(StagedSoundCtx)`, and returns the
  context's value when one is provided, else `{ on, set, label: 'Game sounds' }`.
- `FrontDoor`: `const [wanted, setWanted] = useState(true)`, `const unlocked = useSoundUnlocked()`,
  `const shown = wanted && unlocked`. `audible` (renamed from `noisy`) is true when a staged play's card has sounds or
  `ui.sounds?.slots` has a slot with `bus: 'interface'`. The stage effect:
  `audible ? stageSound({ gameSound: wanted ? 'on' : 'off', interfaceSound: wanted ? 'on' : 'off' }) : undefined`.
  `SoundToggle` gets `on={shown}` and `set={setWanted}`, and its press stays `set(!on)`. The switch
  `{ on: shown, set: setWanted, label: 'Sound' }` (memoized on `shown`) is provided by `StagedSoundCtx.Provider` around
  the staged thread, inside `StagedCtx.Provider`. The comments on `SoundToggle` and at the top of the file say the
  button shows what is heard, and why (the door's design, section 2).

Boundary: engine/ui/front-door/FrontDoor.tsx, engine/ui/audio/useGameSound.ts, engine/ui/audio/sound.ts, engine/ui/test-world.tsx, engine/ui/cards/types.ts, engine/ui/audio/mixer.ts

Spec: `renderInWorld(<FrontDoor />, { cards, sounds })` (signed out, the test instance's front door), after
`resetSound(deps)` with fakes as in Task 1 (a `resume` that resolves and a `state` that reads `'running'` once it has).
The button is `getByRole('button', { name: /^Sound: (on|off)$/ })`. A card "with sounds" is a `CardUi` built like the
existing `FrontDoor.test.tsx`'s `noisy` (an `Effect` and `sounds: ['thud']`) with a game slot `thud` in `sounds`. A
"listening card" is such a card whose `Effect` calls `useGameSound()` and renders, beside its children, a
`<button aria-pressed={on} onClick={() => set(!on)}>{label}</button>`. "Heard" is as in Task 1, through
`useSound().play(key)` in a component rendered in the same world, or the module's page; where a row says only what the
button reads, the bus is not checked.

| case | expected |
| --- | --- |
| a card with sounds, before any gesture | the button reads `Sound: off`, `aria-pressed="false"` |
| a card with sounds; the button pressed once (`userEvent.click`), settled | the button reads `Sound: on`, `aria-pressed="true"`; a game slot is heard |
| then pressed again | `Sound: off`; a game slot and an interface slot are not heard |
| then pressed a third time | `Sound: on`; both heard |
| a card with sounds; a click on the page's heading (not the button), settled | the button reads `Sound: on` without being pressed |
| a card with sounds; an interface slot in `sounds`; the button pressed once, settled | an interface slot is heard |
| a card with sounds; `resume` rejects; the button pressed, settled | the button reads `Sound: off` |
| no card with sounds and no interface slot | no button (`[holds]`) |
| no card with sounds, `sounds` holding one slot with `bus: 'interface'` | the button is drawn |
| a listening card, before any gesture | its button is named `Sound`, `aria-pressed="false"` |
| a listening card; the door's button pressed once, settled | the listening card's button `aria-pressed="true"` |
| then the listening card's button pressed | the door's button reads `Sound: off` |
| `useGameSound()` rendered outside the door (`renderInWorld(<Probe />)`, signed out) | `label` is `Game sounds` |

Acceptance: `engine/ui/front-door/FrontDoor.door-sound.acceptance.test.tsx`

The owner also checks by eye on a phone, signed out at `/?theme=fan-site`: the button reads **Sound: off** until it is
tapped, one tap turns sound on, the toy's jump is heard, and a second tap mutes the toy and the cards.

## Review focus

- Laugh Track's effect restarts its loops when `gameSound.on` changes (`Effect.tsx`'s `soundOn` ref). On the door,
  `on` now flips from false to true at the unlock, so its murmur is stopped and made again then. Check nothing is left
  holding a caption, and nothing doubles.
- Steel Chair and every other reader of `useGameSound().on`: check none treats `on` as "the bus is on" in a way that the
  door's `on` (heard, not wanted) breaks before the unlock.
- A sign-in while the door is mounted: the stage now holds the interface bus over the account's preference until the
  door unmounts. Check the release hands the bus to the account's preference and not to off.
- The interface bus set off at 100 when no preference is told: check no signed-in page plays an interface sound in the
  moment before its preference is read that it played before.
