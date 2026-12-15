Record, written 2026-12-14.

# Glass interface sounds: plan

Carries out `docs/plans/2026-12-14-glass-sounds-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-14-glass-sounds-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-14-glass-sounds-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code (`npx vitest run <file>`, `node --test <file>`). Run `npm run typecheck` and
`npm run build` once after the last task, with the tail in the PR. No database, bucket or connector is touched.

The sound is `docs/research/2026-12-14-glass-sounds/bench.html`, opened from a checkout with its settings as they
open. It is not code to copy: its mock controls, its colors and its Web Audio graph are the bench's. Each file Task 3
writes is the bench's cue of that name as the bench plays it.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Tasks 1, 2 and 5 to 7 are engine. Tasks 3 and 4 are Divided World's. Its sounds reach the engine
through `InstanceUi.sounds` (the slots, as now) and `InstanceUi.glassSounds` (a cue's name to a slot's key, Task 2).
No instance is named in the engine, and an instance with no `glassSounds` has a silent glass.

**The masks.** Nothing here adds a response, a payload, a Realtime event or a timing a second person can see. Every
cue is played in the browser of the player whose press or alert caused it. A sound file is a public static file,
fetched on first use.

**Ways out.** No state is added.

**The PR shows** a screen recording with sound, on the Smooth and the Snappy feel and with motion off, of: a reaction
pressed, undone, pressed again and landing; a refused reaction; the menu opened, three tabs changed in both
directions, the Market's strip changed, and Back; a dialog opened, cancelled, opened and confirmed; each control in
the Cues story (Task 8); and the caption bar at All while a reaction lands and a toast arrives.

## Task 1. The cue table

Model: sonnet

**Files:** `engine/ui/glass/cues.ts`, new, pure (no React, no audio import); `engine/ui/glass/cues.test.ts`, the
builder's.

Boundary: engine/ui/glass/cues.ts

Spec:

```ts
// engine/ui/glass/cues.ts
/** Every sound the glass can ask an instance for, in this order. */
export const GLASS_CUES: readonly [
  'react.press', 'react.tick', 'react.undo', 'react.land', 'picker.open', 'picker.close',
  'menu.open', 'menu.back', 'tab.major', 'tab.minor', 'pane.screen', 'pane.strip',
  'dialog.open', 'dialog.close', 'dialog.confirm', 'btn.primary', 'btn.secondary', 'btn.quiet',
  'dead', 'toggle.on', 'toggle.off', 'step', 'toast', 'refusal',
];
export type GlassCue = (typeof GLASS_CUES)[number];
export type CueVoice = 'hand' | 'pane' | 'event';
/** What a cue may vary by. Each cue reads only the fields the table below gives it and ignores the rest. */
export interface CueVariant {
  readonly quadrant?: string;
  readonly step?: number;
  readonly feel?: 'smooth' | 'snappy' | null;
  readonly side?: 'left' | 'right';
}
/** What to hand the mixer for one cue. */
export interface CuePlay {
  readonly key: string;
  readonly group: string;
  readonly voices: number;
  readonly fadeMs: number;
  readonly lateMs: number;
  readonly captioned: boolean;
}
export const voiceOf: (cue: GlassCue) => CueVoice;
/** The varied name a cue is first asked for by: the cue's own name where it does not vary or its field is absent. */
export const cueName: (cue: GlassCue, variant?: CueVariant) => string;
/** The play for a cue from an instance's map of names to sound keys, or null where the map names nothing for it. */
export const cuePlay: (cues: Readonly<Record<string, string>> | undefined, cue: GlassCue, variant?: CueVariant) => CuePlay | null;
/** The ticks still ahead of a held reaction due in `dueInMs` milliseconds, soonest first. */
export const graceTicks: (dueInMs: number) => readonly { readonly inMs: number; readonly step: number }[];
/** The landing stamp's length by feel, the point in it where it hits, and the air a landing sound opens with before its own hit. */
export const STAMP_MS: { readonly smooth: 720; readonly snappy: 480 };
export const STAMP_IMPACT: 0.32;
export const LAND_LEAD_MS: 150;
/** How long after the stamp starts to start the landing sound, in whole milliseconds, so the two hits meet. */
export const landDelay: (feel: 'smooth' | 'snappy' | null, pickerExitMs: number) => number;
```

**The voice of each cue.** `event`: `react.tick`, `react.land`, `toast`, `refusal`. `pane`: `menu.back`,
`pane.screen`, `pane.strip`, `dialog.close`. `hand`: every other cue, `menu.open` and `dialog.open` among them.

**What a voice gives a play.**

| voice | `group` | `voices` | `fadeMs` | `lateMs` |
| --- | --- | --- | --- | --- |
| hand | `'glass.hand'` | 1 | 40 | 120 |
| pane | `'glass.pane'` | 1 | 60 | 250 |
| event | `'glass.event'` | 4 | 0 | 250 |

`captioned` is true for the four `event` cues and false for every other.

**What each cue varies by, and its name.**

| cue | reads | `cueName` |
| --- | --- | --- |
| `react.press`, `react.land` | `quadrant` | `cue:quadrant`, or the cue's name when `quadrant` is absent |
| `react.tick`, `tab.major`, `tab.minor`, `step` | `step` | `cue:n` with `n = Math.floor(step)`, or the cue's name when `step` is absent, not finite or below 0 |
| `dialog.open`, `dialog.close` | `feel` | `cue:smooth`, `cue:snappy`, or `cue:still` when `feel` is null or absent |
| `pane.screen`, `pane.strip` | `feel`, `side` | `cue:feel:side`, with `still` for a null or absent `feel` and `right` for an absent `side` |
| every other | nothing | the cue's name |

**The lookup.** A name is *named* when the map has it as an own property whose value is a non-empty string. For a
cue that reads `step` with a usable step `n`: the key is the value of the highest named `cue:m` with `m` a whole
number from 0 to `n`; if none is named, the bare cue's value. For every other cue: the value of `cueName`, and if that
is not named, the bare cue's value. Where nothing is named, or the map is undefined, `cuePlay` is null.

With `M = { 'btn.primary': 'g.primary', 'react.press': 'g.press', 'react.press:calmPositive': 'g.press-cp',
'tab.major:0': 'g.tab-0', 'tab.major:1': 'g.tab-1', 'tab.major:3': 'g.tab-3', 'step': 'g.step',
'dialog.open:smooth': 'g.open-smooth', 'dialog.open:still': 'g.open-still', 'pane.screen:smooth:left': 'g.screen-sl',
'toast': 'g.toast', 'dead': '' }`:

| call | `key`, or null |
| --- | --- |
| `cuePlay(M, 'btn.primary')` | `g.primary` |
| `cuePlay(M, 'btn.primary', { step: 3, quadrant: 'calmPositive', feel: 'snappy' })` | `g.primary` |
| `cuePlay(M, 'btn.quiet')` | null |
| `cuePlay(M, 'dead')` | null |
| `cuePlay(undefined, 'btn.primary')` | null |
| `cuePlay(M, 'react.press', { quadrant: 'calmPositive' })` | `g.press-cp` |
| `cuePlay(M, 'react.press', { quadrant: 'excitedNegative' })` | `g.press` |
| `cuePlay(M, 'react.press')` | `g.press` |
| `cuePlay(M, 'react.land', { quadrant: 'calmPositive' })` | null |
| `cuePlay(M, 'tab.major', { step: 0 })` | `g.tab-0` |
| `cuePlay(M, 'tab.major', { step: 2 })` | `g.tab-1` |
| `cuePlay(M, 'tab.major', { step: 3 })` | `g.tab-3` |
| `cuePlay(M, 'tab.major', { step: 3.9 })` | `g.tab-3` |
| `cuePlay(M, 'tab.major', { step: 40 })` | `g.tab-3` |
| `cuePlay(M, 'tab.major', { step: -1 })` | null |
| `cuePlay(M, 'tab.major')` | null |
| `cuePlay(M, 'step', { step: 5 })` | `g.step` |
| `cuePlay(M, 'step', { step: NaN })` | `g.step` |
| `cuePlay(M, 'dialog.open', { feel: 'smooth' })` | `g.open-smooth` |
| `cuePlay(M, 'dialog.open', { feel: null })` | `g.open-still` |
| `cuePlay(M, 'dialog.open')` | `g.open-still` |
| `cuePlay(M, 'dialog.open', { feel: 'snappy' })` | null |
| `cuePlay(M, 'pane.screen', { feel: 'smooth', side: 'left' })` | `g.screen-sl` |
| `cuePlay(M, 'pane.screen', { feel: 'smooth', side: 'right' })` | null |
| `cuePlay(M, 'pane.screen', { feel: null, side: 'left' })` | null |

A play that is not null carries its voice's row: `cuePlay(M, 'btn.primary')` is exactly `{ key: 'g.primary', group:
'glass.hand', voices: 1, fadeMs: 40, lateMs: 120, captioned: false }`, and `cuePlay(M, 'toast')` is exactly `{ key:
'g.toast', group: 'glass.event', voices: 4, fadeMs: 0, lateMs: 250, captioned: true }`.

`cueName('pane.strip', { feel: 'snappy' })` is `'pane.strip:snappy:right'`; `cueName('pane.screen')` is
`'pane.screen:still:right'`; `cueName('react.tick', { step: 2.5 })` is `'react.tick:2'`; `cueName('toast', { step: 2
})` is `'toast'`.

A map key inherited from a prototype (`'toString'`, `'constructor'`) is never named: with a map `{}`, every cue is
null.

**`graceTicks`.** One tick for each whole number of seconds `left` in 3, 2, 1: `inMs = dueInMs - left * 1000` and
`step = 4 - left`, kept only when `inMs` is above 0. Soonest first.

| `dueInMs` | `graceTicks` |
| --- | --- |
| 5000 | `[{ inMs: 2000, step: 1 }, { inMs: 3000, step: 2 }, { inMs: 4000, step: 3 }]` |
| 3000.5 | `[{ inMs: 0.5, step: 1 }, { inMs: 1000.5, step: 2 }, { inMs: 2000.5, step: 3 }]` |
| 3000 | `[{ inMs: 1000, step: 2 }, { inMs: 2000, step: 3 }]` |
| 2500 | `[{ inMs: 500, step: 2 }, { inMs: 1500, step: 3 }]` |
| 1000 | `[]` |
| 0 | `[]` |
| -200 | `[]` |
| NaN | `[]` |

**`landDelay`.** With a feel: `Math.round(Math.max(0, STAMP_MS[feel] * STAMP_IMPACT - LAND_LEAD_MS)) + pickerExitMs`.
With a null feel: 0, whatever `pickerExitMs` is.

| feel | `pickerExitMs` | `landDelay` |
| --- | --- | --- |
| `'smooth'` | 0 | 80 |
| `'snappy'` | 0 | 4 |
| `'smooth'` | 300 | 380 |
| `'snappy'` | 140 | 144 |
| null | 0 | 0 |
| null | 300 | 0 |

Not these functions' to answer, since no caller can give them: an empty-string `quadrant`, a `step` of 1e21 or more, an
infinite `dueInMs`, and a `pickerExitMs` that is not a whole number at or above 0. A play need not be frozen.

Invariants: `GLASS_CUES` has 24 names, no two the same; every one has a voice; `cuePlay` never throws for any cue,
any map and any variant; and it never returns a key that is not a value of the map.

The builder's own test also holds the constants to the stylesheet: `engine/ui/reactions/reactions.css` gives
`--kb-stamp-t` as 720ms and, under the snappy feel, 480ms, and the stamp's hit is its 32% keyframe; a test reads the
file and fails when `STAMP_MS` or `STAMP_IMPACT` disagree with it.

Acceptance: `engine/ui/glass/cues.acceptance.test.ts`

## Task 2. The cue player

Model: sonnet

**Files:**
- `engine/ui/types.ts`: `InstanceUi.glassSounds?: { readonly cues: Readonly<Record<string, string>> }`, a cue's name
  (or `cue:variant`, Task 1) to a key of `sounds.slots`.
- `engine/ui/audio/sound.ts`: `SoundPlay.play`'s `caption` becomes `string | null`; `null` says no caption on the
  sounded path and on the skipped one. `SoundPage` gains `interfaceOn()` and `onInterfaceOn(fn)` beside `gameOn` and
  `onGameOn`, read from the same stages and preference.
- `engine/ui/glass/useCue.ts`, new: `useCue(): (cue: GlassCue, variant?: CueVariant) => void`. It reads
  `useKayfa().ui.glassSounds?.cues`, asks `cuePlay`, and plays the key with the play's group, voices, fade and
  lateness, and `caption: null` unless the play is captioned. The function it returns is the same across renders. A
  cue the instance names nothing for does nothing, in development too (only a named key with no slot throws there, as
  `useSound` already does). `useWarmCues(cues: readonly GlassCue[])`: warms every key the map names for those cues,
  variants included, while the interface bus is on, and when it turns on; with the bus off it fetches nothing.
- The builder's tests: `engine/ui/glass/useCue.test.tsx` (a captioned cue says its slot's caption and an uncaptioned
  one says none, at the All level; the group and voices reach the mixer; an unnamed cue is silent and does not throw;
  with the interface bus off nothing is fetched by a warm, and turning it on warms), and `engine/ui/audio/sound.test.ts`
  or the file that holds `play`'s caption tests today (`caption: null` on both paths).

Acceptance: by eye: the caption bar at All shows a line for a reaction landing and none for a button press, in the
Cues story (Task 8).

## Task 3. The synth and its files

Model: sonnet

**Files:**
- `instances/divided-world/ui/sound-synth.mjs`, new: the parts every generated folder shares, with no dependency:
  `mulberry32(seed)` and the 16-bit WAV writer for one or two channels at a given rate.
  `instances/divided-world/ui/sounds/chip/make.mjs` imports them in place of its own; its bytes do not change
  (`chip-sounds.test.ts` holds that), and its header's stale line that the chips "are not in `sounds.json`" is
  corrected. If `instances/divided-world/ui/sounds/event/make.mjs` exists, it moves onto the module the same way.
- `instances/divided-world/ui/sounds/glass/make.mjs`, new: `node instances/divided-world/ui/sounds/glass/make.mjs
  [output directory]`, writing the WAVs below at 32,000 Hz, 16-bit. Its header says how to run it and that the files
  are committed with it.
  - **The voices** are the bench's `ping` (glass: partials 1, 2.32, 4.25, 6.63, 9.38 as sines, each detuned and
    decaying as the bench's, with its knock), `click`, `air`, `thump` and `pane`, rendered offline: the bench's
    envelopes (an exponential rise to the peak and an exponential fall to 0.0001), a band-pass or low-pass biquad by
    the Web Audio formulas with its coefficients moved each sample along a sweep, and a partial at or above 16,000 Hz
    left out.
  - **The room** is the bench's at its default: two feedback delays (61ms at 0.30, 97ms at 0.26, each through a 3600 Hz
    low-pass) fed at 0.27, summed with the dry sound. A file runs until its tail is under -60 dB.
  - **Noise** comes from a generator seeded from the script's seed and the file's name, so adding a file changes no
    other file's bytes.
  - **Stereo**: a pane that crosses is two channels, panned as Web Audio's equal-power panner does a mono input, from
    and to the bench's positions (a screen: -0.6 to 0.15 traveling right; a strip: -0.5 to 0.2; mirrored for left).
  - **The mix**: every file is the bench's signal as the bench's speakers got it: the bus at the bench's default level
    (0.324) with its room, through the bench's `DynamicsCompressor` at Web Audio's defaults, which `ui/chromium-compressor/compressor.mjs`
    ports from Chromium's own. Then one constant, the same for all, chosen so the loudest file peaks at -1 dBFS.
    `menu-open.wav` alone is brought to -1 dBFS by itself. (The first build left the compressor out; the owner chose on
    #1726, 2026-12-15, to match the bench: "We should probably try to match the bench either way unless we believe this is
    an improvement".)
  - **The files**, each the bench's cue of that name unless said:
    - `press-<quadrant>.wav` for the four quadrants (each the first two strikes of its quadrant's chord, an octave above D4, after the click: the owner's decision of
      2026-12-15, `docs/research/2026-12-15-class-chords/`, which replaced the bench's one `QUAD` note), `undo.wav`, `picker-open.wav`,
      `picker-close.wav`, `confirm.wav`, `primary.wav`, `secondary.wav`, `quiet.wav`, `dead.wav`, `toggle-on.wav`,
      `toggle-off.wav`, `toast.wav`, `refusal.wav`.
    - `tab-0.wav` to `tab-11.wav`: the bench's `menu.tab` click and ping alone, on scale step 0 to 11, with no pane.
      `subtab-0.wav`, `subtab-1.wav`: the bench's `menu.strip` click and ping alone. `step-0.wav` to `step-11.wav`.
      `tick-1.wav` to `tick-3.wav`: `react.tick` on steps 1 to 3.
    - `land-<quadrant>.wav`: `react.land` with its impact `LAND_LEAD_MS` (150ms) in, then its quadrant's chord gesture
      (`docs/research/2026-12-15-class-chords/`, the owner's decision of 2026-12-15), and five sparkle pings drawn
      from the chord's own notes with the seeded generator.
    - `screen-<feel>-<side>.wav`, stereo: the bench's `menu.tab` pane alone (0.34s, weight 1.35, depth 0.55) from
      time 0. `strip-<feel>-<side>.wav`, stereo: the bench's `menu.strip` pane alone.
    - `dialog-open-<feel>.wav` and `dialog-close-<feel>.wav` for `smooth` and `snappy`; `dialog-open-still.wav`: the
      seat alone, from time 0 (the pane's thump, the two latch clicks and the low D); `dialog-close-still.wav`: the two
      clicks alone.
    - **Snappy** is the smooth sound with every time in its pane (each start, each length, the thump's place) times
      0.7 and every frequency unchanged.
    - `menu-open.wav`: the event band's opening, not a bench voice: a sine falling from 120 to 36 Hz, reaching it at
      0.48s, over 0.8s at a peak of 0.8; air (band-pass, Q 1.2) rising from 300 to 2400 Hz over 0.5s at 0.16, loudest
      halfway; through the band's room (delays of 83ms at 0.42 and 127ms at 0.36, each through a 2400 Hz low-pass,
      fed at full). **If `instances/divided-world/ui/sounds/event/event-open.wav` exists, this file is not written
      and Task 4's slot plays that one.**
    - `menu-back.wav`: air (Q 1.2) falling from 2400 to 300 Hz over 0.45s at 0.12, then from 0.1s a sine falling
      from 90 to 34 Hz over 0.6s at 0.5, through the band's room.
- `instances/divided-world/ui/sounds/sounds.json`: every WAV listed and measured (`node tools/measure-sounds.mjs`).
  `instances/divided-world/ui/credits.ts`: `GENERATED_WORK` gains `glass: 'Glass interface sounds'`.
- The builder's test, `instances/divided-world/ui/glass-sounds.test.ts`, after `chip-sounds.test.ts`: two runs write
  the committed bytes; every file has a RIFF/WAVE header at 32,000 Hz and 16 bits, one channel or, for a `screen-` or
  `strip-` file, two; no sample is at full scale; every file is under 300 KB; a `-left` file is its `-right` file with
  the channels swapped; each `snappy` pane is shorter than its `smooth`; `tab-11.wav`'s strongest frequency is above
  `tab-0.wav`'s; and the file list is exactly the one above.

Acceptance: by eye: the owner hears each file in the Cues story (Task 8) beside the bench's cue, and each is the
bench's sound; the Snappy panes, the two seats, the menu's opening and Back to the board are heard there for the first
time and are the owner's to accept or send back.

## Task 4. Divided World's slots and map

Model: haiku

**Files:**
- `instances/divided-world/ui/sounds.ts`: one slot for each file of Task 3, key `glass.<file's name without .wav>`
  (and `glass.menu-open` over the event band's file where that is the one that exists), each on the interface bus and
  `incidental`, with these captions: `glass.land-*` "Reaction lands", `glass.tick-*` "Countdown ticks", `glass.toast`
  "Alert chimes", `glass.refusal` "Refused", `glass.menu-open` "Menu opens", `glass.menu-back` "Menu closes",
  `glass.screen-*` and `glass.strip-*` "Screen slides in", `glass.dialog-open-*` "Dialog opens",
  `glass.dialog-close-*` "Dialog closes", and every other "Click". No ink. A helper beside `slot` gives each the gain
  `GLASS_LEVEL` (a new constant, 0.5 to start, "tuned by ear"), and `glass.menu-open` and `glass.menu-back` the gain
  `GLASS_MENU_LEVEL` (0.5 to start): the files hold the set's mix, so no slot's gain is taken from its measured
  loudness. `preview.interface` becomes `'glass.primary'`.
- `instances/divided-world/ui/glass-sounds.ts`, new: `glassSounds`, the map. `react.press:<quadrant>` and
  `react.land:<quadrant>` for the four; `react.tick:1` to `:3`; `tab.major:0` to `:11`; `tab.minor:0` and `:1`;
  `step:0` to `:11`; `pane.screen:<feel>:<side>` and `pane.strip:<feel>:<side>` for `smooth` and `snappy` (no
  `still`); `dialog.open:` and `dialog.close:` `smooth`, `snappy` and `still`; and by their own names `react.undo`,
  `picker.open`, `picker.close`, `menu.open`, `menu.back`, `dialog.confirm` (`glass.confirm`), `btn.primary`,
  `btn.secondary`, `btn.quiet`, `dead`, `toggle.on`, `toggle.off`, `toast`, `refusal`. The bare `react.press`,
  `react.land`, `tab.major`, `tab.minor` and `step` are not named: each has a step 0 or all four quadrants.
- `instances/divided-world/ui/index.ts`: `glassSounds` on the instance's ui.
- The builder's tests: `instances/divided-world/ui/sounds.test.ts` (the slot set; every glass slot is on the interface
  bus and incidental), and `instances/divided-world/ui/glass-sounds.test.ts` (every value of the map is a slot's key;
  every glass slot is some cue's value; `cuePlay` over the map gives a play for every one of `GLASS_CUES` with a
  quadrant, a step of 0, the smooth feel and a side).

The set of important captions does not change, so `sounds.caption-levels.acceptance.test.ts` passes untouched.

Acceptance: by eye: Settings' Interface volume slider previews the primary button's sound on release.

## Task 5. Reactions

Model: sonnet

**Files:**
- `engine/ui/reactions/Reactions.tsx`, in `useReactionRow`: `useCue()`, and `useWarmCues` for the reaction cues.
  - `start`: `react.press` with the kind's quadrant when the press answers `'held'`, and `dead` when it answers
    `'busy'`. The quadrant is read from the instance's reaction list as the picker reads it.
  - While a kind is held: timers from `graceTicks(due - now)` on the hold's own due time, each sounding `react.tick`
    with its step. They are cleared by an undo, by the hold ending for any reason and by unmount. This is for the
    sent row and the staged one alike.
  - `undo`: `react.undo` when it answers true.
  - `landedNow`, past its own guards: `react.land` with the kind's quadrant after `landDelay(feel, exit)`, where
    `feel` is `useFeel`'s (null with motion off or reduced) and `exit` is the feel's `exit` length when the kind came
    from the picker and 0 otherwise. The timer is cleared on unmount.
  - A landed tile pressed (the row's tooltip path, and a deck's `'kept'`): `dead`.
  - `openAt`: `picker.open`. A close without a pick (`onClose(false)`, and the React tile shutting it): `picker.close`.
- `engine/ui/reactions/Picker.tsx`: a landed kind pressed in the picker sounds `dead` through the row's handler.
- The builder's tests, `engine/ui/reactions/Reactions.test.tsx`, with fake timers and a recording `useCue` map over
  `engine/ui/test-world.tsx`: a press sounds the press in its quadrant, then ticks 1, 2 and 3 at 2, 3 and 4 seconds,
  then the landing 80ms after the answer on Smooth; an undo at 2.5 seconds sounds the undo and no later tick or
  landing; a refused send sounds no landing; a press at the cap sounds `dead`; with reduced motion the landing sounds
  at once; unmounting during a hold sounds nothing after it; StrictMode sounds each cue once.

Acceptance: by eye: on a thread page with Interface sounds on, a reaction pressed, undone, pressed again and landing
sounds as the bench's row does, on Smooth and Snappy, and the landing's hit is heard as the stamp hits.

## Task 6. The menu, screens and dialogs

Model: sonnet

**Files:**
- `engine/ui/glass/Page.tsx`: `menu.open` once when the page mounts after a move from a board (not on the document's
  first page, and once under StrictMode); `menu.back` when the glass is left for a board, by any path; `pane.screen`
  when `screenKey` changes after the first and the tab changed or neither place is known, and `pane.strip` when only
  the page within one tab changed, each with the feel and `side: dir > 0 ? 'right' : 'left'` from the `dir` the page
  already keeps. The cues are played from effects, never from the render that sets `dir`.
- `engine/ui/glass/MenuBar.tsx`: `MenuTab`'s press, by pointer or key, sounds `tab.major` with the tab's index in the
  bar's entries as its step; `StripLink`'s sounds `tab.minor` with its index. The Back entry's press sounds nothing of
  its own (`menu.back` is the page's).
- `engine/ui/glass/Overlay.tsx`: `dialog.open` with the feel once when it mounts; `dialog.close` with the feel when
  it starts to leave, whichever path closed it. It provides a context that says a button is inside a dialog.
- The builder's tests: `engine/ui/glass/Page.test.tsx` (board to glass sounds `menu.open` and no pane; a tab to its
  right sounds `pane.screen` right, to its left left; Vending to Trading sounds `pane.strip`; leaving for a board
  sounds `menu.back`; StrictMode once each; with no feel the pane's variant is `still`), `MenuBar.test.tsx` (a tab's
  step is its index, by click and by Enter), `Overlay.test.tsx` (open once, close once by Esc, by the backdrop and by
  the cross).

Acceptance: by eye: with Interface sounds on, the menu opened from a thread, three tabs changed left and right, the
Market's strip changed, a dialog opened and closed, and Back, each heard as the design's section 5 says; a tab's note
rings over its screen's pane; and the pane is heard from the side the screen slides from.

## Task 7. Controls, toasts and refusals

Model: sonnet

**Files:**
- `engine/ui/glass/Button.tsx`: `GlassButton` gains `cue?: GlassCue | null`. A press sounds `cue` when given (null
  for none); otherwise `dead` when the button is `aria-disabled`, `dialog.confirm` for a primary inside an `Overlay`,
  and its kind's `btn.*`. Nothing while busy. A link button sounds on its press too.
- `engine/ui/glass/Tabs.tsx`: the tablist and nav forms sound `tab.minor` with the tab's index; the toggles form
  sounds `toggle.on` or `toggle.off` by the state the press gives. A disabled tab sounds nothing.
- `engine/ui/glass/Choice.tsx`: a change sounds `step` with the chosen option's index.
- `engine/ui/glass/Stepper.tsx`: a step sounds `step` with the value's place from its lowest (`(value - min) / step`);
  a press at either end sounds `dead`.
- `engine/ui/account/appearanceRows.tsx`, `SoundRow`: the volume slider's `input` sounds `step` with
  `Math.round(value / 100 * 11)`; the preview on release is unchanged.
- `engine/ui/alerts/Toasts.tsx`: `toast` when a toast becomes visible (the effect that waits while the hand is
  open), once for each arrival.
- `engine/ui/glass/RefusalLine.tsx`: `refusal` once when it mounts with words.
- The builder's tests beside each component: the cue and its variant for each press; `cue={null}` is silent; a
  primary inside an `Overlay` is `dialog.confirm`; a stepper at its end is `dead`; a toast held behind an open hand
  sounds when it shows and not before; a `RefusalLine` under StrictMode sounds once.

Acceptance: by eye: in the Cues story (Task 8) and in Settings, each control sounds as the bench's does; a button
that opens a dialog is heard as a click and then the pane, with no note ringing through it; Confirm's chime rings over
the dialog's leaving.

## Task 8. The Cues story and the guards' lists

Model: sonnet

**Files:**
- `instances/divided-world/ui/Cues.stories.tsx` (or beside the instance's other stories, where its `ui` is in the
  story's world): every cue of `GLASS_CUES` with each variant the map names, as a `GlassButton` with `cue={null}`
  that plays it through `useCue`, grouped as the design's table; a mock reaction row, a `Tabs`, a `Stepper`, a
  `Choice` and a button that opens an `Overlay`, so Tasks 5 to 7 are heard in one place; and the caption bar.
- Any list a guard keeps that the new files join (`tools/check-css-classes.mjs` if a hook class is added, the
  stories' index if there is one).
- `docs/research/2026-12-14-glass-sounds/README.md`: one line under a new dated heading saying the plan was built and
  where the sounds live.

Acceptance: by eye: the story plays every cue, and the PR's recording (the top of this plan) is made from it and from
a thread page.

## Review focus

- A second run: every cue played from a mount (`menu.open`, `dialog.open`, `refusal`, `toast`) must sound once under
  React strict mode, on a remount after a route change and back, and when a Realtime update re-renders its owner.
- A `RefusalLine` or an `Overlay` that is already on the page when it loads, or that a screen draws on every visit
  (a standing notice, not an answer to a press): does it sound each time the screen is opened, and should that one
  pass `cue={null}` or its like?
- A busy thread page: forty reaction rows each call `useCue` and `useWarmCues`. Is the warm one fetch per file for the
  page, and nothing at all with Interface sounds off, which is every new account?
- The front door holds the interface bus on for a visitor who pressed its sound button. Which glass controls on the
  door now sound, and is any of them wrong there?
- `lateMs` on the hand voice is 120: the first press of a cue whose file is not yet warm is dropped, not late. Is
  the first press of a session silent often enough to notice, and is the warm early enough?
- The event band (`docs/plans/2026-12-14-event-band-plan.md`), whichever lands second: `event-open.wav` and
  `glass.menu-open` are one file with two slots on two buses, and the shared `sound-synth.mjs` leaves each folder's
  bytes as they were.
- Two voices on one press: a tab pressed while a dialog's low D still rings cuts it (one hand voice). Is any cut
  heard as a click or a hole?
- The mix against the game: a landing's caption and sound while Laugh Track's audience plays; the limiter at -1 dBFS
  with four event voices and a pane.
- A mask: confirm nothing a cue does reaches the server beyond a fetch of a public file, and that no cue is played
  for anything another player did except a toast for the player's own alert.
