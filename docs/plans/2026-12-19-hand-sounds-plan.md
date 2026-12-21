Record, written 2026-12-19.

# The Hand's sounds: plan

Carries out `docs/plans/2026-12-19-hand-sounds-design.md`. Four PRs from `main`, at 5efc2fa9 or later. Its acceptance
pack is `docs/plans/2026-12-19-hand-sounds-acceptance/`; each PR's build lays its own tasks' tests as its first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-19-hand-sounds-acceptance --pr <n>`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. After the last task of a PR run `npm run typecheck` and `npm run build` once, with the tail
in the PR. No database, bucket or connector is touched.

**No flag.** Each PR stands whole: PR 1 adds two names and three files nothing plays yet, and each of the others is one
complete change.

**Release order.** No migration and no setting changes shape.

**The layers.** Tasks 1, 3, 4 and 5 are engine (`engine/ui/`), with Task 1's one list in the instance's Cues story. Task
2 is Divided World's, reached through `InstanceUi.glassSounds.cues` and `InstanceUi.sounds`.

**The masks.** Nothing is sent. **Ways out.** No state is added; Task 4 adds a way out of an armed card.

**The world.** The Hand, the HUD and the peek are the glass's, over a board.

**PR 1 waits on the owner**: Task 1 amends two earlier packs' laid tests.

**How a test hears a sound** with no mock of a repository module: it renders in the test world
(`engine/ui/test-world.tsx`) with a slot for each key its map names, each with a `src` of its own on the `interface`
bus, after `resetSound(deps)` and `setSoundPreference` with Interface sounds on, and a `pointerdown` to unlock it
(`engine/ui/glass/Overlay.pane.acceptance.test.tsx`). These tasks warm their files ahead, so a fetched `src` does not
prove a sound: the test's `deps` carry the `src` through the bytes, the decoded buffer and the source, and a source's
`start` is what was heard.

## Task 1. The cues `card.arm` and `card.disarm`

Model: sonnet
PR: 1, after none

**Files:** `engine/ui/glass/cues.ts` (`GLASS_CUES`, `CueVariant`, `Reads`, `readsOf`, `cueName`),
`engine/ui/glass/cues.test.ts`, `engine/ui/glass/cue-recorder.ts` (its names gain the three flavors),
`instances/divided-world/ui/cue-groups.ts` (`GROUPS` gains `{ title: 'Cards', cues: ['card.arm', 'card.disarm'] }` after
Panes; `variantOf` reads `sweet`, `salty` and `pepperoni` as a flavor, not a quadrant), the two amendments.

Tasks 1 and 2 are one PR because `instances/divided-world/ui/glass-sounds.test.ts` holds every name in `GLASS_CUES` to a
sound in the instance's map. Its `cuePlay` case gives each cue a variant, which gains `flavor: 'sweet'`.

Boundary: engine/ui/glass/cues.ts

Spec:

```ts
// engine/ui/glass/cues.ts
export const GLASS_CUES: readonly [...the twenty-six names on main, in their order, 'card.arm', 'card.disarm'];
export interface CueVariant { readonly quadrant?: string; readonly step?: number; readonly feel?: 'smooth' | 'snappy' | null; readonly side?: 'left' | 'right'; readonly flavor?: string }
```

- `GLASS_CUES` ends `card.arm`, `card.disarm`, with no two names alike. Its first twenty-six are main's, in order
  (`[holds]`).
- `voiceOf` of each of the two is `'hand'`.
- `card.arm` varies by flavor alone. `card.disarm` varies by nothing.

  | call | result |
  | --- | --- |
  | `cueName('card.arm', { flavor: 'sweet' })` | `'card.arm:sweet'` |
  | `cueName('card.arm', { flavor: 'salty', feel: 'smooth', step: 2, quadrant: 'calmPositive', side: 'left' })` | `'card.arm:salty'` |
  | `cueName('card.arm')` and `cueName('card.arm', {})` and `cueName('card.arm', { flavor: '' })` | `'card.arm'` |
  | `cueName('card.disarm', { flavor: 'sweet', feel: 'smooth' })` | `'card.disarm'` |
  | `cueName('react.press', { flavor: 'sweet', quadrant: 'calmPositive' })` | `'react.press:calmPositive'` (`[holds]`) |

- `cuePlay` for `M = { 'card.arm:sweet': 'g.arm-sweet', 'card.arm': 'g.arm', 'card.disarm': 'g.undo' }`:

  | call | result |
  | --- | --- |
  | `cuePlay(M, 'card.arm', { flavor: 'sweet' })` | `{ key: 'g.arm-sweet', group: 'glass.hand', voices: 1, fadeMs: 40, lateMs: 120, captioned: false }` |
  | `cuePlay(M, 'card.arm', { flavor: 'salty' })` | the same with `key: 'g.arm'` (the bare name) |
  | `cuePlay(M, 'card.disarm', { flavor: 'sweet' })` | the same with `key: 'g.undo'` |
  | `cuePlay({ 'card.arm:sweet': 'x' }, 'card.arm', { flavor: 'salty' })` | `null` |

The test names the two cues and the variant through casts, as the pane's does, so the pack carries no stub. A row that
main already answers sits inside a red case, not in a case of its own.

**The amendments.** `docs/plans/2026-12-14-glass-sounds-acceptance/amendments/02-cues.acceptance.test.ts` is the laid
test with its first case held to `GLASS_CUES.slice(0, 26)` and to `new Set(GLASS_CUES).size === GLASS_CUES.length`, and
its name and header saying "the first 26".
`docs/plans/2026-12-16-pane-sounds-acceptance/amendments/01-cues.pane.acceptance.test.ts` is the laid test with its
count case made the same way and `GLASS_CUES.slice(24)` made `GLASS_CUES.slice(24, 26)`. Nothing else changes in either.
Their README lines: `02 engine/ui/glass/cues.acceptance.test.ts (Task 1): the table may grow: the first 26 names are
held, not the count (docs/plans/2026-12-19-hand-sounds-design.md, section 3)`, and the same for
`01 engine/ui/glass/cues.pane.acceptance.test.ts (Task 1)`. Search the laid tests first for any other that holds the
whole table (`grep -rn "GLASS_CUES" --include="*.acceptance.*" engine instances`).

Acceptance: `engine/ui/glass/cues.card.acceptance.test.ts`

## Task 2. Divided World's three arming sounds

Model: sonnet
PR: 1, after none

**Files:** `instances/divided-world/ui/sounds/glass/make.mjs` (its header, a `steel` voice, three `add` lines), the three
WAVs it writes beside it, `instances/divided-world/ui/glass-urls.ts` (three imports and entries),
`instances/divided-world/ui/sounds.ts` (`glassSlots`), `instances/divided-world/ui/glass-sounds.ts` (the map),
`instances/divided-world/ui/sounds/sounds.json` (three entries, as the set's others are made),
`instances/divided-world/ui/glass-sounds.test.ts` (`names()`, `SLOT_OF`, the count of variants, the cases on lengths and
channels where they list files).

The recipes are `docs/research/2026-12-19-hand-sounds/candidates.mjs`'s A, with its `STEEL`, `tri` and `steel`, which
copy the play landing's steel. In `make.mjs`, `steel` becomes a method of `Scene` beside `ping`:

```js
add('arm-sweet', (s) => { s.click(0, 3000, 5, 0.2, 0.02); [0, 7, 11].forEach((n, i) => s.ping(i * 0.05, hz(n + 12), 0.3, 0.12 * [0.8, 0.8, 1.05][i], 1.2)); });
add('arm-salty', (s) => { s.click(0, 1800, 5, 0.24, 0.025); s.steel(0, hz(-12), 0.45, 0.11); s.steel(0.06, hz(6), 0.4, 0.1, 1.1); });
add('arm-pepperoni', (s) => { s.click(0, 2400, 5, 0.22, 0.02); s.steel(0, hz(0), 0.35, 0.07); s.ping(0.045, hz(17), 0.3, 0.1, 1.2); s.ping(0.1, hz(22), 0.32, 0.12, 1.2); });
```

A file's noise is seeded from its name, so the bytes are not the bench's; the recipe is. No file that exists on main
changes its bytes. If one does, an arming has become the loudest of the set: stop and say so in the PR.

Slots: `glass('arm-sweet', 'Sweet card armed')`, `glass('arm-salty', 'Salty card armed')` and
`glass('arm-pepperoni', 'Pepperoni card armed')`.

Boundary: instances/divided-world/ui/glass-sounds.ts, instances/divided-world/ui/sounds.ts, instances/divided-world/ui/sounds/glass/make.mjs

Spec:

```ts
// instances/divided-world/ui/glass-sounds.ts
export const glassSounds: { readonly cues: Readonly<Record<string, string>> };
// instances/divided-world/ui/sounds.ts
export const GLASS_LEVEL: number;
export const sounds: { readonly slots: readonly SoundSlot[] };
// instances/divided-world/ui/sounds/glass/make.mjs, a script:  node make.mjs <output directory>
```

- `glassSounds.cues` names `card.arm:<flavor>` as `glass.arm-<flavor>` for `sweet`, `salty` and `pepperoni`, and no bare
  `card.arm`. It names `card.disarm` as `glass.undo`, the key `react.undo` still names (`[holds]` for `react.undo`).
- `sounds.slots` holds one slot for each of `glass.arm-sweet`, `glass.arm-salty` and `glass.arm-pepperoni`: `bus` is
  `'interface'`, `captionKind` is `'incidental'`, `gain` is `GLASS_LEVEL`, `caption` is as above, and `src` is a string
  that names the key's file (`arm-sweet.wav`).
- The script writes `arm-sweet.wav`, `arm-salty.wav` and `arm-pepperoni.wav`, each a mono 16-bit RIFF/WAVE at 32,000
  Hz, not silent, longer than 0.2s and shorter than 1s, and no two alike.
- Salty is the lowest: the size of its file at 146.83 Hz (one Goertzel bin over the whole file) is at least four times
  what it is in `arm-sweet.wav`.
- The script still writes `primary.wav`, `undo.wav` and `dialog-open-smooth.wav` byte for byte as committed
  (`[holds]`).

Acceptance: `instances/divided-world/ui/glass-sounds.card.acceptance.test.ts`

## Task 3. Arming a card and putting it back sound

Model: sonnet
PR: 2

**Files:** `engine/ui/cards/play.tsx` (`apply`, and the header), `engine/ui/cards/play.test.tsx`,
`engine/ui/frame/hand-sounds.test.tsx`.

`PlayProvider` takes `useCue()` and asks in `apply`, before the armed card is set: `card.arm` with the card's `alignment`
from `instance.cards` as its `flavor` where `card` is not null and is not the card already armed, `card.disarm` where
`card` is null and one was armed. It warms `card.arm` and `card.disarm` (`useWarmCues`) while an account is signed in.
Nothing else in the file sounds: `setArmed(null)` after a play, a spent card and an account change stay silent.

Boundary: engine/ui/cards/play.tsx, engine/ui/audio/sound.ts, engine/ui/audio/mixer.ts

Spec:

```ts
// engine/ui/cards/play.tsx
export function PlayProvider(props: { readonly children: ReactNode }): JSX.Element;
export function usePlay(): PlayControls | null;   // arm(card: string | null), armed: string | null, ...
```

With a map that names `card.arm:sweet`, `card.arm:salty`, `card.arm:pepperoni` and `card.disarm`, a signed-in account,
and a child of `PlayProvider` that calls `usePlay()!.arm(...)` from buttons:

| what is done | heard, in order |
| --- | --- |
| `arm` a sweet card with none armed | `card.arm:sweet` once |
| `arm` a salty card, and a pepperoni card, each with none armed | its own flavor's once |
| `arm(null)` with one armed | `card.disarm` once |
| `arm(null)` with none armed | nothing |
| `arm` a salty card while a sweet one is armed | `card.arm:salty` once, and no `card.disarm` |
| `arm` the card already armed | nothing |
| the first render, signed in or out | nothing |
| the account signs out with a card armed | nothing |

- Each holds once under `StrictMode`.
- With a map that names neither cue, arming and putting back play nothing and throw nothing, and `armed` still changes
  (`[holds]`).
- With Interface sounds off, nothing is heard (`[holds]`).
- The test instance has one card, salty; a test passes an instance of its own with three.

The builder's tests, each driven red first, in `hand-sounds.test.tsx` through the real Frame: a card pressed in the open
hand sounds its arming and then `pane.close`; the armed card pressed in the open hand sounds `card.disarm` and no pane;
Esc with a card armed and the hand closed sounds `card.disarm`; on the Phone board the hand button that says Armed
sounds `card.disarm`. A card played sounds neither, in `play.test.tsx`. The cases there that list every cue a pick makes
gain the new one.

Acceptance: `engine/ui/cards/play.sounds.acceptance.test.tsx`

## Task 4. The peek puts its card back

Model: sonnet
PR: 3, after none

**Files:** `engine/ui/frame/Hud.tsx` (the peek, `handName`'s words shared with it, the header), `engine/ui/frame/frame.css`
(`.kb-hand-peek-card`, `.kb-hand-armed` in it), `engine/ui/cards/play.tsx` (the status line's words, the header),
`engine/ui/frame/hand-modal.test.tsx`, `engine/ui/frame/Frame.test.tsx`, `engine/ui/cards/play.test.tsx`,
`e2e/hand-arc.spec.ts`.

- `.kb-hand-peek` stays a box that takes no press; `.kb-hand-peek-card` inside it is a `<button type="button">` that
  takes them (`pointer-events: auto`), its own look taken off (no border, ground or padding of a button), `cursor:
  pointer`. What it draws, the `Postcard` (a `span` already) and the tag, is `aria-hidden`. The peek loses its own
  `aria-hidden`.
- Its `aria-label` is `Armed · <card>, press to put it back`, `Playing` in place of `Armed` while a compose is open:
  one function makes the words for it and for the phone's hand button.
- A press calls `play.arm(null)` and focuses the hand button. A click whose `detail` is above 1 does nothing.
- The tag holds both its words in one grid cell, so the plate does not change width: `Armed · pick a post` (or
  `Playing · post #N`) at rest, and `Put it back` under `:hover` (inside `@media (hover: hover)`) and `:focus-visible`.
- The focus ring is the glass's, drawn on the card's part above the seam, not cut by the HUD.
- On the Main board the status line ends `, or press the armed card or Esc to put it back.` The phone's is unchanged.

Boundary: engine/ui/frame/Frame.tsx

Spec:

`Frame` is rendered in the test world with a signed-in account that has a character and holds the test instance's card
Whoops!, on the Main board (the document's `clientWidth` is 0 in jsdom, so `window.innerWidth` decides: 1440).

- With a card armed and the hand closed there is one button named `Armed · Whoops!, press to put it back`. With none
  armed, and while the hand is open, there is none.
- Pressing it: that button is gone, the hand stays closed (the hand button, whose name starts `Hand, `, has
  `aria-expanded="false"`), the hand button has focus, and the status named `Playing a card` says `Whoops! is put back.`
- The keyboard does the same: the button focused, then Enter; and then Space, in a case of its own.
- A click event with `detail: 2` leaves the card armed.
- Right after arming, the status says `Whoops! is armed. Press Play Whoops! on a post, the dashed + mark beside its
  date, to play it there, or press the armed card or Esc to put it back.`
- Esc still puts the card back with the hand closed (`[holds]`).
- The hand opened again and the armed card pressed there puts it back and leaves the hand open (`[holds]`).
- On the Phone board (`window.innerWidth` 390) with a card armed there is exactly one button of that name, the hand
  button (`[holds]`).

The builder's tests, each driven red first: the peek's words while a compose is open, and a press then asking first
when the card holds work; `e2e/hand-arc.spec.ts`'s "the peek takes no press" becomes its opposite, a real press on the
part above the seam putting the card back, and a double click on the arc's rightmost card leaving it armed.

Acceptance: `engine/ui/frame/peek.acceptance.test.tsx`

## Task 5. The deal and the gather tick

Model: sonnet
PR: 4, after 3

**Files:** `engine/ui/frame/hand-ticks.ts` (new), `engine/ui/frame/hand-ticks.test.ts` (new), `engine/ui/frame/Hud.tsx`
(the drawer's layout effect, the warm, the header), `engine/ui/frame/hand-sounds.test.tsx`.

`handTicks` is pure. In the drawer's effect, once `delays` is known and on the opening and the closing alike (a gather
leaves on the same beats, last card first), `playFills({ fills: handTicks(delays), ended }, fill)` starts the chain, with
`fill` from `useFill()` and an `ended` that never settles; its stop joins `runs`, so the next run and the unmount end it.
The effect returns before this where there is no feel, so Off and reduced motion tick nothing. The signed-in warm list
gains `fill.text`.

Boundary: engine/ui/frame/hand-ticks.ts, engine/ui/frame/Frame.tsx, engine/ui/audio/sound.ts, engine/ui/audio/mixer.ts

Spec:

```ts
// engine/ui/frame/hand-ticks.ts
import type { EntranceFill } from '../glass/entrance.ts';   // { entrant, at, kind, level, step }
/** The least time between two ticks of a deal, in milliseconds. */
export const TICK_GAP_MS: 24;
/** The ticks of a deal from its cards' delays, in SECONDS, ascending (motion.ts `stagger`). */
export function handTicks(delays: readonly number[]): readonly EntranceFill[];
```

- Each tick is `{ entrant: <the card's index>, at: <its delay in whole milliseconds>, kind: 'text', level: 1, step }`,
  `step` being the tick's own place in the list, counted 0, 1, 2, 3, 0, 1, ...
- The first card always ticks. A later card ticks where its `at` is at least `TICK_GAP_MS` after the last tick's `at`,
  and is passed over where it is not.

  | `delays` | `at` of each tick | `entrant` of each |
  | --- | --- | --- |
  | `[]` | none | none |
  | `[0]` | 0 | 0 |
  | `[0, 0.03, 0.06, 0.09, 0.12]` | 0, 30, 60, 90, 120 | 0, 1, 2, 3, 4 (steps 0, 1, 2, 3, 0) |
  | `[0, 0.024, 0.048]` | 0, 24, 48 | 0, 1, 2 |
  | `[0, 0.01, 0.02, 0.03, 0.04, 0.05, 0.06]` | 0, 30, 60 | 0, 3, 6 |
  | `[0, 0, 0]` | 0 | 0 |

- For 60 delays spread evenly over 0.42s there are at most 18 ticks, and no two are closer than `TICK_GAP_MS`.
- It does not change its argument.

Through `Frame`, in the test world, with motion full (`data-kb-motion="full"` on the root), an account holding three
kinds of card, and a map naming `fill.text:0` to `fill.text:3`, `pane.open:smooth` and `pane.close:smooth`:

- Opening the hand is heard as `pane.open:smooth` once and, within 500ms, `fill.text:0`, `fill.text:1`, `fill.text:2`,
  once each and in that order.
- Closing it, once the opening's ticks are done, is heard as `pane.close:smooth` once and the same three ticks.
- With `data-kb-motion="reduce"` on the root, opening and closing are heard with no tick.

The builder's tests, each driven red first: a close begun before the opening's ticks are done ends them and starts its
own; an unmount ends them; a sealed pack in the hand ticks as a card does; the Phone board ticks for the cards in view
alone; nothing ticks when the page mounts with the hand open. The cases in `hand-sounds.test.tsx` that list every cue
of an opening at full motion gain the ticks.

Acceptance: `engine/ui/frame/hand-ticks.acceptance.test.tsx`

## Review focus

- A path that arms or puts back without its sound, or sounds it twice: the hand, the peek, the phone's button, Esc,
  Leave on a compose that held work, and a StrictMode rehearsal. A card played, spent or lost to a sign-out sounds neither.
- The arming cut short: `pane.close` is in the pane voice and must layer under it, on a press in the open hand.
- The peek now takes presses that used to reach the page. Whether a post's + mark, or a card's own screen at the foot
  of the page, can end up under it with no way to scroll it clear, at 1152px wide and at 1440.
- A press that arms the arc's rightmost card and is repeated at once: the card stays armed.
- A screen reader meets the armed card once: the peek's button, with its picture and tag hidden.
- The ticks of a deal that is turned around mid-way, again and again: no chain outlives its run.
- The fill voice holds three at once, so a tick's faint tail is cut by the third after it. The bench played every tail
  whole. Say in the PR if the cut can be heard.
- No file of the set that exists on main changed its bytes, and each amendment loosens the count and nothing else.
