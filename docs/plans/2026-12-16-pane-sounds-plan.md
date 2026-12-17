Record, written 2026-12-16.

# Pane sounds: plan

Carries out `docs/plans/2026-12-16-pane-sounds-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-16-pane-sounds-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-16-pane-sounds-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. Run `npm run typecheck` and `npm run build` once after the last task, with the tail in the
PR. No database, bucket or connector is touched.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Tasks 1 and 3 are engine (`engine/ui/`). Task 2 and Task 4 are Divided World's
(`instances/divided-world/ui/`), reached through `InstanceUi.glassSounds.cues` and `InstanceUi.sounds`.

**The world.** No screen or flow is added. The picker, the Lens and the Hand are the glass's, over a board.

**The PR waits on the owner**: Task 1 amends an earlier pack's laid test.

## Task 1. The cues `pane.open` and `pane.close`

Model: sonnet

**Files:** `engine/ui/glass/cues.ts` (`GLASS_CUES`, `PANE_CUES`, `readsOf`, and the header's count where it gives
one), `engine/ui/glass/cues.test.ts`, `engine/ui/glass/cue-recorder.ts` only if a comment counts the cues.

Boundary: engine/ui/glass/cues.ts

Spec:

```ts
// engine/ui/glass/cues.ts
export const GLASS_CUES: readonly [...the twenty-four names on main, in their order, 'pane.open', 'pane.close'];
export type GlassCue = (typeof GLASS_CUES)[number];
export const voiceOf: (cue: GlassCue) => 'hand' | 'pane' | 'event';
export const cueName: (cue: GlassCue, variant?: CueVariant) => string;
export const cuePlay: (cues: Readonly<Record<string, string>> | undefined, cue: GlassCue, variant?: CueVariant) => CuePlay | null;
```

- `GLASS_CUES` has twenty-six names, no two alike: the twenty-four on main in their order (`[holds]`: its first
  twenty-four are main's), then `pane.open`, then `pane.close`.
- `voiceOf('pane.open')` is `'hand'`; `voiceOf('pane.close')` is `'pane'`. Every other cue's voice is as on main
  (`[holds]`).
- Both vary by feel alone, as `dialog.open` does:

  | call | result |
  | --- | --- |
  | `cueName('pane.open', { feel: 'smooth' })` | `'pane.open:smooth'` |
  | `cueName('pane.open', { feel: 'snappy' })` | `'pane.open:snappy'` |
  | `cueName('pane.open', { feel: null })` | `'pane.open:still'` |
  | `cueName('pane.open')` | `'pane.open:still'` |
  | `cueName('pane.close', { feel: 'smooth', side: 'left', step: 2, quadrant: 'calmPositive' })` | `'pane.close:smooth'` |
  | `cueName('pane.close')` | `'pane.close:still'` |
  | `cueName('dialog.open', { feel: 'smooth' })` | `'dialog.open:smooth'` (`[holds]`) |

- `cuePlay` for a map `M = { 'pane.open:smooth': 'g.po-smooth', 'pane.open': 'g.po', 'pane.close:still': 'g.pc-still', 'dialog.open:smooth': 'g.do' }`:

  | call | result |
  | --- | --- |
  | `cuePlay(M, 'pane.open', { feel: 'smooth' })` | `{ key: 'g.po-smooth', group: 'glass.hand', voices: 1, fadeMs: 40, lateMs: 120, captioned: false }` |
  | `cuePlay(M, 'pane.open', { feel: 'snappy' })` | the same with `key: 'g.po'` (the bare name) |
  | `cuePlay(M, 'pane.open')` | the same with `key: 'g.po'` |
  | `cuePlay(M, 'pane.close')` | `{ key: 'g.pc-still', group: 'glass.pane', voices: 1, fadeMs: 60, lateMs: 250, captioned: false }` |
  | `cuePlay(M, 'pane.close', { feel: 'smooth' })` | `null` (a pane never falls back to a dialog's sound) |
  | `cuePlay(undefined, 'pane.open')` | `null` |
  | `cuePlay(M, 'dialog.open', { feel: 'smooth' })` | `{ key: 'g.do', group: 'glass.hand', voices: 1, fadeMs: 40, lateMs: 120, captioned: false }` (`[holds]`) |

Three of these already answer so on main, for another reason, and so sit inside a red case and not in a case of
their own: `voiceOf('pane.open')` (an unknown name is in the hand voice), `cuePlay(M, 'pane.close', { feel: 'smooth' })`
and `cuePlay(undefined, 'pane.open')`.

The test names the two cues through a cast (`'pane.open' as GlassCue`): the pack carries no stub, because widening
`GlassCue` on the base breaks the type check of files that hold a list over it
(`instances/divided-world/ui/cue-groups.ts`'s test holds `GROUPS` to `GLASS_CUES`).

**The amendment.** `engine/ui/glass/cues.acceptance.test.ts`, laid from
`docs/plans/2026-12-14-glass-sounds-acceptance/`, holds `GLASS_CUES` to twenty-four names (`NAMES`, the count 24 in a
test's name and its body, and the `PANE` list its voice cases read). The build writes
`docs/plans/2026-12-14-glass-sounds-acceptance/amendments/01-cues.acceptance.test.ts`: the whole test with
`'pane.open', 'pane.close'` added to the end of `NAMES`, `'pane.close'` added to `PANE`, and 24 made 26 where it
counts the cues, and no other change. Its README line: `01 engine/ui/glass/cues.acceptance.test.ts (Task 1): two
cues are added, pane.open and pane.close, the owner's choice of 2026-12-16
(docs/plans/2026-12-16-pane-sounds-design.md)`. The PR lists it. Before writing it, search the laid acceptance tests
for any other that holds `GLASS_CUES` or the pane voice's list (`grep -rn "GLASS_CUES\|menu.back" --include="*.acceptance.*"`),
and amend each the same way.

The builder's tests, each driven red first: `GLASS_CUES` is twenty-six and ends `refusal`, `pane.open`, `pane.close`;
the pane voice's list in `cues.test.ts` gains `pane.close`; `cueName('pane.open', { feel: null })`.

Acceptance: `engine/ui/glass/cues.pane.acceptance.test.ts`

## Task 2. Divided World's six files, their slots and their names

Model: sonnet

**Files:** `instances/divided-world/ui/sounds/glass/make.mjs` (the header, a `PANE_ROOM`, `paneOpen`, `paneClose` and
their still forms, six `add` lines), the six WAVs it writes into `instances/divided-world/ui/sounds/glass/`,
`instances/divided-world/ui/glass-urls.ts` (six imports and entries), `instances/divided-world/ui/sounds.ts`
(`glassSlots`), `instances/divided-world/ui/glass-sounds.ts` (the map),
`instances/divided-world/ui/sounds/sounds.json` and `instances/divided-world/ui/credits.ts` as the set's other files
are entered there, `instances/divided-world/ui/glass-sounds.test.ts` (`names()`, the Snappy pairs, `SLOT_OF`, the
count of variants), `instances/divided-world/ui/sounds.test.ts` where it holds the folder to the list.

The recipes, in `make.mjs`'s own voices (`s` a scene; `speed` 1 for Smooth and `SNAP` for Snappy, scaling every time
and no frequency):

```js
/** The pane's room: the band's two delays at a lower send, so a pane stands in the menu's space without the menu's size. */
const PANE_ROOM = { delays: BAND_ROOM.delays, feed: 0.55 };
/** The menu's sub, small: a sine falling from `f0` to `f1` over 60% of `dur`, swelling in over `attack`, so nothing strikes. */
const drop = (s, at, f0, f1, dur, peak, attack) => s.sine(at, (t) => f0 * (f1 / f0) ** (Math.min(t, dur * 0.6) / (dur * 0.6)), peak, dur, attack, dur + 0.05);
const paneOpen = (s, speed) => { s.air(0, 400, 2000, 0.34 * speed, 0.08, 1.2, 0.5); drop(s, 0, 110, 48, 0.45 * speed, 0.18, 0.06 * speed); };
const paneClose = (s, speed) => { s.air(0, 2000, 400, 0.3 * speed, 0.06, 1.2); drop(s, 0.04 * speed, 80, 44, 0.32 * speed, 0.1, 0.06 * speed); };
/* Still: the sub alone, from time 0. */
add('pane-open-still', (s) => drop(s, 0, 110, 48, 0.45, 0.18, 0.06), PANE_ROOM);
add('pane-close-still', (s) => drop(s, 0, 80, 44, 0.32, 0.1, 0.06), PANE_ROOM);
```

They are `docs/research/2026-12-16-pane-sounds/candidates.mjs`'s B. A file's noise is seeded from its name, so the
bytes are not the bench's; the recipe is. The six files are mono. Run the script and commit the files with it; no
file that exists on main changes (if one does, a pane has become the loudest of the set: stop and say so in the PR).

Slots: `glass('pane-open-<feel>', 'Pane opens')` and `glass('pane-close-<feel>', 'Pane closes')` for `smooth`,
`snappy` and `still`, at `GLASS_LEVEL`.

Boundary: instances/divided-world/ui/glass-sounds.ts, instances/divided-world/ui/sounds.ts, instances/divided-world/ui/sounds/glass/make.mjs

Spec:

```ts
// instances/divided-world/ui/glass-sounds.ts
export const glassSounds: { readonly cues: Readonly<Record<string, string>> };
// instances/divided-world/ui/sounds.ts
export const GLASS_LEVEL: number;
export const sounds: { readonly slots: readonly SoundSlot[]; ... };
// instances/divided-world/ui/sounds/glass/make.mjs, a script:  node make.mjs <output directory>
```

- `glassSounds.cues` names, for each `feel` of `smooth`, `snappy`, `still`: `pane.open:<feel>` as
  `glass.pane-open-<feel>` and `pane.close:<feel>` as `glass.pane-close-<feel>`. It names no bare `pane.open` or
  `pane.close`.
- `glassSounds.cues` still names `dialog.open:<feel>` as `glass.dialog-open-<feel>` and `dialog.close:<feel>` as
  `glass.dialog-close-<feel>` for the three feels, and `picker.open` as `glass.picker-open` (`[holds]`).
- `sounds.slots` holds one slot for each of the six keys: `bus` is `'interface'`, `captionKind` is `'incidental'`,
  `gain` is `GLASS_LEVEL`, `caption` is `'Pane opens'` for the three openings and `'Pane closes'` for the three
  closings, and `src` is a non-empty string that names the key's file (`pane-open-smooth.wav` for
  `glass.pane-open-smooth`).
- `node instances/divided-world/ui/sounds/glass/make.mjs <an empty folder>` writes, among its files,
  `pane-open-smooth.wav`, `pane-open-snappy.wav`, `pane-open-still.wav`, `pane-close-smooth.wav`,
  `pane-close-snappy.wav` and `pane-close-still.wav`. Each is a RIFF WAVE file of one channel, 32,000 Hz, 16 bits, with
  at least one sample that is not zero. `pane-open-snappy.wav` holds fewer frames than `pane-open-smooth.wav`, and
  `pane-close-snappy.wav` fewer than `pane-close-smooth.wav`.
- The same run writes `dialog-open-smooth.wav` and `primary.wav` with the bytes of the files committed beside the
  script (`[holds]`).

`sounds.ts` imports files node does not resolve (`?url` assets); a node test loads it behind a loader hook, as
`instances/divided-world/ui/sounds.caption-levels.acceptance.test.ts` does.

The builder's tests, each driven red first: the names list and the committed bytes (the set's own test), each Snappy
shorter than its Smooth, every pane slot named by a cue, the variant count.

Acceptance: `instances/divided-world/ui/glass-sounds.pane.acceptance.test.ts`

## Task 3. The picker, the Lens and the Hand ask for the pane's cues

Model: sonnet

**Files:**
- `engine/ui/glass/useDialogCues.ts`: `useDialogCues(present, sounds = 'dialog')` plays `pane.open` and `pane.close`
  where `sounds` is `'pane'`, by the same effects; the header says so.
- `engine/ui/glass/Overlay.tsx`: `OverlayProps.sounds?: 'dialog' | 'pane'`, passed to `useDialogCues`;
  `engine/ui/glass/Overlay.test.tsx`.
- `engine/ui/reactions/Picker.tsx`: its `Overlay` takes `sounds="pane"`; `engine/ui/reactions/Reactions.test.tsx`
  where a test hears the picker's dialog.
- `engine/ui/cards/Lens.tsx`: `useLensCue` plays `picker.open` then `pane.open`, and `picker.close` then
  `pane.close`; its comment and the provider's `useWarmCues` list gain the two (the dialog's two stay: End this card is
  an `Overlay`). `engine/ui/cards/lens-sounds.test.tsx` and its header.
- `engine/ui/frame/Hud.tsx`: in the layout effect that answers a change of `handOpen` (the one that reads
  `drawerWas`), after the early return for no change, `cue(handOpen ? 'pane.open' : 'pane.close', { feel: feel?.name ?? null })`;
  `useWarmCues(['pane.open', 'pane.close'])` for a signed-in HUD. A HUD test beside the others: opening by the hand
  button and by its key sounds `pane.open` once in the feel, closing by Esc and by picking a card sounds `pane.close`
  once, a page that mounts with the hand open sounds nothing, and with motion off the name ends `:still`.

Boundary: engine/ui/glass/Overlay.tsx, engine/ui/audio/sound.ts, engine/ui/audio/mixer.ts

Spec:

```tsx
// engine/ui/glass/Overlay.tsx
export interface OverlayProps { /* as on main, and: */ readonly sounds?: 'dialog' | 'pane' }
export function Overlay(props: OverlayProps): ReactElement;
```

An `Overlay` plays one cue as it mounts and one as it starts to leave, however it is closed, each once, under
StrictMode too. Which cues:

| `sounds` | as it mounts | as it starts to leave |
| --- | --- | --- |
| `'pane'` | `pane.open` | `pane.close` |
| `'dialog'` | `dialog.open` (`[holds]`) | `dialog.close` (`[holds]`) |
| not given | `dialog.open` (`[holds]`) | `dialog.close` (`[holds]`) |

- Each is asked for with the glass's feel, so the name the instance's map is read by is `<cue>:smooth`,
  `<cue>:snappy` or `<cue>:still`. A test that does not care which gives its map all three names for each cue.
- An `Overlay` with `sounds="pane"` never plays a `dialog.open` or `dialog.close` name, and one without never plays a
  `pane.open` or `pane.close` name.
- With `sounds="pane"` and a map that names only `dialog.open:*` and `dialog.close:*`, nothing plays.

How a test hears a cue with no mock of a repository module: it renders in the test world
(`engine/ui/test-world.tsx`, `renderInWorld(element, { path, seed, sounds: { slots }, glassSounds: { cues } })`), with a
slot for each key its map names, each with a `src` of its own on the `interface` bus, after `resetSound(deps)` with a
`fetchBytes` of its own. The mixer fetches a slot's `src` the first time its key plays, so the `src`s fetched say which
cues sounded. The test-writer reads `engine/ui/audio/sound.ts` and `engine/ui/audio/mixer.ts` as they stand for the
deps' shape and for what switches the interface bus on in the test world, and reports it as undecided if the test
world cannot play an interface sound without a module outside the boundary.

The pack carries a stub patch that adds the `sounds` prop to `OverlayProps` and nothing else, so the base type checks.

The builder's tests, each driven red first: the picker opening sounds `picker.open` then `pane.open:<feel>` and no
dialog name; the Lens's presses as its test's header says, with the pane's names; the HUD's as above; an `Overlay`
with `sounds="pane"`.

Acceptance: `engine/ui/glass/Overlay.pane.acceptance.test.tsx`

## Task 4. The Cues story plays them

Model: inline

**Files:** `instances/divided-world/ui/cue-groups.ts` (`GROUPS` gains `{ title: 'Panes', cues: ['pane.open', 'pane.close'] }`
after Dialogs), and the story's test where it counts groups.

Acceptance: by eye: by ear, with Interface sounds on. In the Cues story, Panes plays an opening and a closing for
Smooth, Snappy and still, and each is the bench's Soft landing (Snappy shorter, still without the air). In a built
app: the React button, a mark on a post (the Lens) and the Hand, on a desktop and at a phone's width, each open with
the soft landing and close with its falling air, with no thump, latch or note; Turn, Report, a card's play form and
End this card still open with the dialog's seat. Picking a card from the Hand plays the pane leaving under the play
form's dialog arriving. The owner says whether the level against the dialog and the menu is right
(`GLASS_LEVEL` is the one knob; a pane's own level would be a number in its two recipes).

## Review focus

- A path that opens or closes the Hand without the cue, or sounds it twice: the hand button, Esc, the HUD's key, a
  card picked or armed, a press on the scrim, a route change, a StrictMode rehearsal, and the HUD mounting with the
  hand already open.
- The Lens swapping from one post's mark to another's sounds one open and no close, as today.
- No `Overlay` but the picker takes `sounds="pane"`; the play form, Report, Turn, Reveal, the trading dialogs and
  End this card keep the dialog's.
- An instance whose map names no `pane.open` has silent panes and no error, in development too.
- No file of the set that exists on main changed its bytes.
- The amendment adds the two names and the count and changes nothing else.
