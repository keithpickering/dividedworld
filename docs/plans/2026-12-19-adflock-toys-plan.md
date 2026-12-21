Record, written 2026-12-19.

# AdFlock's toys, sounds and music: plan

Carries out `docs/plans/2026-12-19-adflock-toys-design.md`. Ten PRs from `main`. Its acceptance pack is
`docs/plans/2026-12-19-adflock-toys-acceptance/`; each PR's build lays its own tasks' tests as its first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-19-adflock-toys-acceptance --pr <n>`). The design session's record,
with the owner's music, the cut files, the four alert sketches and the mockups, is `docs/research/2026-12-19-adflock-toys/`.

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. After the last task of a PR run `npm run typecheck` and `npm run build` once, and the PR's
own e2e specs if it changes any (`node tools/test-e2e.mjs <files>`), with the tails in the PR. No database, bucket or
connector is touched.

Flags: adflock-toys

The flag lives in Divided World's registry (`instances/divided-world/flags.ts`) with this plan's path. Dark, AdFlock deals
the eleven ads it deals today, draws them at once as it does today and plays nothing. Lit (tests, stories, the dev server,
the e2e build), it deals the new pool, staggers the arrival and plays the sounds and the music. Task 10 lifts it. PR 1
changes the engine's mixer, which nothing asks for `loopFrom` until PR 6. PR 2 changes a tool. PRs 3 to 9 change only
what the flag covers. No cut puts a state in one PR and its way out in another: every toy's states and their ends are in
the toy's own PR.

**Release order.** No migration and no setting changes shape. One release per PR.

**The layers.** One engine change: `engine/ui/audio/types.ts` and `engine/ui/audio/mixer.ts` gain a slot's `loopFrom`
(Task 1), which names no instance. One tool: `tools/check-sounds.mjs` (Task 2). Everything else is Divided World's,
under `instances/divided-world/` (`ui/adflock/`, `ui/sounds.ts`, `ui/sounds/`, `flags.ts`). No interface is added: the
ads, the toys and their sounds are the instance's AdFlock, which the engine draws as it draws any card's effect.

**The masks.** Nothing is sent, saved or counted. The deal, the arrival, the toys and the music read the screen's random
(`chance.random`, or a moment's seeded one) and nothing about the post's author, its caster or anyone's reactions. The
keygen's NAME field is the reader's own words, kept in the page's memory and gone at the next load. Which music window
plays is computed from what is on the reader's own screen.

**Ways out.** A window drags aside by its title bar and closes by its × or its decoy's way, as now. The toys' states:
the Wiggler's charge ends by itself in his launch (3 s); the keygen's run ends by itself at its ERROR line; a catch game
ends in a win or a timeout, each with `Play again`; a new load deals afresh. Each is built in the toy's own PR.

**The world.** All of it is the board's: an ad's windows in their own fixed palettes (adflock.css), as now. Plain words
(labels, the Lens) are plain; the ads' words are the ads' fiction.

## Task 1. The mixer loops from a point

Model: sonnet
PR: 1, after none

**Files:**

- `engine/ui/audio/types.ts`: `SoundSlot` gains `readonly loopFrom?: number`, documented: "A loop's start, in seconds
  from the file's beginning: a loop plays the file from its beginning once, and then repeats from here to the file's
  end (an intro, then a loop). Absent, or not a finite number above 0 and below the file's length, the whole file
  loops. A one-shot play ignores it."
- `engine/ui/audio/mixer.ts`:
  - `SourceLike` gains `loopStart?: number; loopEnd?: number` (absent on a fake that has none; a real
    `AudioBufferSourceNode` has both).
  - In `start`, where `source.loop = looped`: when `looped` and `slot.loopFrom` is a finite number with
    `0 < loopFrom < buffer.duration`, set `source.loopStart = slot.loopFrom` and `source.loopEnd = buffer.duration`.
    Otherwise neither is set. The header comment gains a sentence on it.
- The builder's own tests first, in `engine/ui/audio/mixer.test.ts`, with its fake context: a loop with `loopFrom` sets
  both; with none, or 0, or the duration, or more, or `NaN`, sets neither; a play of a slot with `loopFrom` sets
  neither and `loop` stays false.

Boundary: engine/ui/audio/mixer.ts, engine/ui/audio/types.ts

Spec:

`createMixer(deps)` as `engine/ui/audio/mixer.test.ts` builds it (a fake `makeContext` whose `createBufferSource` returns
a recording fake, `fetchBytes`, `now`), unlocked, a slot `{ key, src, bus: 'game', caption, captionKind: 'incidental',
loop: true, loopFrom }` and a decoded buffer of `duration` 5 s.

| Call | The source it made |
|---|---|
| `mixer.loop(slot)` with `loopFrom: 2` | `loop` true, `loopStart` 2, `loopEnd` 5 |
| `mixer.loop(slot)` with `loopFrom: 4.999` | `loopStart` 4.999, `loopEnd` 5 |
| `mixer.loop(slot)` with no `loopFrom` | `loop` true; `loopStart` and `loopEnd` never assigned |
| `mixer.loop(slot)` with `loopFrom` 0, 5, 7, -1 or `NaN` | `loop` true; `loopStart` and `loopEnd` never assigned |
| `mixer.play(slot)` with `loopFrom: 2` | `loop` false; `loopStart` and `loopEnd` never assigned |

"Never assigned" is observed on a fake source whose `loopStart` and `loopEnd` setters record each assignment.

Acceptance: `engine/ui/audio/mixer-loop-from.acceptance.test.ts`

## Task 2. A sounds folder may hold music

Model: sonnet
PR: 2, after none

**Files:**

- `tools/check-sounds.mjs`: a sounds folder may hold one more kind of subfolder, `music/`, of MP3s: each a regular
  `.mp3` file starting with an MP3 header (rule 6's test), listed in `sounds.json` as `music/<name>.mp3` (rules 1 to 4
  apply to it), and at most `MUSIC_MAX` (1 MiB, 1,048,576 bytes). It needs no `make.mjs`. Anything else in it (a WAV,
  a `make.mjs`, a folder, another file) is a fault naming it. Every other file keeps the 300 KB cap. The header's rule
  list and the summary line say so. `music/` is no generated folder: rule 8 is unchanged for every other subfolder.
- `tools/test-sounds.mjs`: the poisons, each over a scratch folder and each driven red before the check passes: a music
  MP3 one byte over 1 MiB; a WAV in `music/`; a `make.mjs` in `music/`; a folder inside `music/`; a music MP3 not in
  the manifest; a manifest row `music/x.mp3` with no file; a 400 KB MP3 at the top (still a fault); and a 900 KB music
  MP3, listed, that passes.
- `tools/measure-sounds.mjs`: measures `music/*.mp3` as it measures the top level, so the music's rows get `lufs`,
  `peak` and `sha256`.

Boundary: tools/check-sounds.mjs

Spec:

`soundsFaults(root)` (exported, reads only `root`) returns the faults of every sounds folder under
`<root>/instances/<name>/ui/sounds/`, an array of strings, empty when there are none. Build a scratch root with one
instance whose `sounds.json` lists each file present with non-blank `source`, `license`, `maker`, numeric `lufs` and
`peak`, and a `sha256` string; an MP3 is the bytes `ID3` followed by zeros to its size.

| Folder holds | Faults |
|---|---|
| `music/a.mp3` of 900 KB, listed as `music/a.mp3` | none |
| `music/a.mp3` of 1,048,576 bytes, listed | none |
| `music/a.mp3` of 1,048,577 bytes, listed | one or more, one of which names `music/a.mp3` |
| `b.mp3` of 400 KB at the top, listed | one or more naming `b.mp3` |
| `music/a.mp3`, not listed | one or more naming `music/a.mp3` |
| a row `music/a.mp3` and no such file | one or more naming `music/a.mp3` |
| `music/a.wav` (a RIFF header), listed | one or more naming `music/a.wav` |
| `music/make.mjs` and a listed `music/a.mp3` | one or more naming `music/make.mjs` |
| `music/sub/` (a folder) and a listed `music/a.mp3` | one or more naming `music/sub` |
| `music/a.mp3` starting with four zero bytes, listed | one or more naming `music/a.mp3` |

`[holds]`: a generated folder `chip/` with `make.mjs` and a listed RIFF `chip/x.wav` has no fault; a 400 KB top-level MP3
is a fault.

Acceptance: `tools/check-sounds-music.acceptance.test.ts`

## Task 3. The ad format, the flag and the gallery

Model: sonnet
PR: 3, after none

**Files:**

- `instances/divided-world/flags.ts`: `dividedWorldFlags = flags({ 'adflock-toys': { plan:
  'docs/plans/2026-12-19-adflock-toys-plan.md' } })`. Its comment names what the flag covers.
- `instances/divided-world/ui/adflock/ads.ts`:
  - `Look` gains `'keygen'`. New types: `Size = 'normal' | 'large'`, `Alert = 'chord' | 'ding' | 'chimes' | 'error'`,
    `Track = 'mayhem' | 'overdrive'`, `Motion = 'whack' | 'fly'`, and `Toy`:
    - `{ readonly kind: 'wiggler' }`
    - `{ readonly kind: 'keygen'; readonly logo: string; readonly byline: string; readonly scroller: string; readonly
      nameLabel: string; readonly namePlaceholder: string; readonly auraLabel: string; readonly aura: string; readonly
      log: readonly string[] }`
    - `{ readonly kind: 'catch'; readonly motion: Motion; readonly sprite: string; readonly hits: number; readonly
      seconds: number | null; readonly hit: string; readonly miss: string; readonly timeout: string; readonly prize:
      string }`
  - `Ad` gains `readonly size?: Size; readonly alert?: Alert; readonly music?: Track; readonly toy?: Toy`.
  - `ALERT_OF_LOOK: Readonly<Record<Look, Alert>>` = classic `chord`, loud `error`, chat `ding`, slick `chimes`, keygen
    `error`; `alertOf(ad)` = `ad.alert ?? ALERT_OF_LOOK[ad.look]`.
  - `ADS` stays the eleven, in order, word for word.
  - `TOY_ADS`, the four of the design's section 7 in this order, each `size: 'large'`:
    - `{ key: 'wigglers', look: 'chat', title: 'Hot Wigglers in your thread', art: '🐛', text: 'Calm, single Wigglers want
      to meet YOU. Must love flowers.', cta: 'Meet them', decoy: null, alert: 'ding', toy: { kind: 'wiggler' } }`
    - `{ key: 'keygen', look: 'keygen', title: 'AuraGen_v1.3_cracked.exe', art: '💾', text: '', cta: 'GENERATE', decoy:
      'dodge', alert: 'error', music: 'mayhem', toy: { kind: 'keygen', logo: 'AURA GENERATOR', byline: 'v1.3 // cracked
      by MiNUS CREW // 2003', scroller: 'greetz to every jabroni on divided world ... no mod bots were harmed in the
      making of this crack ... free aura 4 all ... if u paid for this u got scammed ...', nameLabel: 'NAME:',
      namePlaceholder: 'your name', auraLabel: 'AURA:', aura: '1,000,000', log: ['> Patching Aura.dll... OK', '>
      Bypassing Mod Bots... OK', '> Injecting 1,000,000 Aura...', '> ERROR 0xDW03: Aura is not transferable'] } }`
    - `{ key: 'punch', look: 'loud', title: 'PUNCH THE MOD BOT & WIN!!!', art: '🤖', text: 'Hit him 5 times in 15 seconds
      and WIN a FREE iPod!*', cta: 'PLAY NOW', decoy: null, alert: 'chord', toy: { kind: 'catch', motion: 'whack',
      sprite: '🤖', hits: 5, seconds: 15, hit: 'POW!', miss: 'MISSED!', timeout: "TIME'S UP!", prize: 'You won a FREE
      iPod!* *iPod not included.' } }`
    - `{ key: 'duck', look: 'classic', title: 'Catch the Duck!', art: '🦆', text: 'Catch the duck 3 times and win a DATE
      with a CELEBRITY!!', cta: 'Enter now', decoy: 'hydra', alert: 'chimes', toy: { kind: 'catch', motion: 'fly', sprite:
      '🦆', hits: 3, seconds: null, hit: 'GOTCHA!', miss: '*quack*', timeout: "TIME'S UP!", prize: 'You have won a DATE
      with a CELEBRITY!! The celebrity will contact you.' } }`
  - `WIN_WORDS = { heading: 'WINNER!!', claim: 'CLAIM PRIZE', again: 'Play again' }`.
  - `dealt(where: Where): readonly Ad[]`: lit, `ADS` without the placeholder keyed `wigglers`, then `TOY_ADS` (fourteen);
    dark, `ADS`.
  - The header becomes the reference for writing an ad: every field of the design's section 1 with its values, what the
    look and size set, the toys and their options, and where the gallery is.
- `instances/divided-world/ui/adflock/deal.ts`: `LOOK_SIZE.keygen = { w: 320, h: 300 }`; `LARGE = { w: 320, h: 300 }`
  (the estimate the CSS keeps its width to); `sizeOf` takes `ad.size === 'large' ? LARGE : LOOK_SIZE[ad.look]` before
  its clamps, which are unchanged.
- `instances/divided-world/ui/adflock/toys/types.ts`: `ToyProps<T extends Toy>`: `{ toy: T; ad: Ad; reduced: boolean;
  random: () => number; still: boolean; spawn(): void; setCta(c: { words: string; press(): void } | null): void }`.
  `setCta(null)` gives the window back its own call to action (the ad's words, opening another ad).
- `instances/divided-world/ui/adflock/toys/{wiggler,keygen,catch}/Toy.tsx`: each a stub that draws an empty stage
  (`div.dw-ad-stage`, 130 px tall, the art box's border), replaced by Tasks 7, 8 and 9; `toys/index.ts` maps each
  kind to its `Toy` by `lazy`.
- `instances/divided-world/ui/adflock/Effect.tsx`: deals from `dealt(WHERE)` (engine/ui/where.ts) in place of `ADS`, and
  spawns from it. `AdWindow` sets its width by size (`.dw-ad[data-size="large"]`) and draws an ad's toy, through
  `Suspense` with the empty stage as fallback, in place of its art; it passes `setCta`. A toy ad's `text` is drawn only
  when not empty.
- `instances/divided-world/ui/adflock/adflock.css`: `.dw-ad[data-size="large"] { width: 320px; }`, `.dw-ad-stage`, and
  `.dw-ad-keygen` as `docs/research/2026-12-19-adflock-toys/mockups/toys.html` draws it (black, the violet bevel, the
  title bar's gradient, the monospace face; its pieces are Task 8's).
- `instances/divided-world/ui/adflock/Ads.stories.tsx`: the gallery. One story, `All`, lays every ad of `ADS` and
  `TOY_ADS` in a grid, each in a layer of its own as a live window (title bar, decoys, call to action, toy), labelled
  under it with its key, look, size, alert, music, toy and decoy, and a "Deal a flock" story that runs the effect over
  a post of sample words. The stories run lit.
- The builder's own tests first: `deal.test.ts` (a large ad's size; keygen's); `Effect.test.tsx` (a toy ad draws its
  stage and no art; `setCta` relabels and redirects the call to action and `null` restores it).

Boundary: instances/divided-world/ui/adflock/ads.ts, instances/divided-world/ui/adflock/deal.ts, instances/divided-world/flags.ts

Spec:

- `TOY_ADS`: four ads, keys in order `wigglers`, `keygen`, `punch`, `duck`, each with every field this task lists, string
  for string.
- `dealt('dev')`: fourteen ads: `ADS` in order less its `wigglers`, then `TOY_ADS`. Exactly one ad keyed `wigglers`, and
  it has `toy.kind` `wiggler`. No ad's title or text contains `Caterpillar`.
- `dealt('deployed')` has the same ads as `ADS`, in order (dark, the eleven; after the lift, the fourteen).
- `alertOf`: an ad with `alert` gives it; without, classic `chord`, loud `error`, chat `ding`, slick `chimes`, keygen
  `error`.
- `sizeOf(ad, layerWidth, layerHeight)`: a `large` ad of any look gives `{ w: 320, h: 300 }` in a layer 1000 by 1000;
  `{ w: 292, h: 300 }` in a layer 300 wide (the side gap, 8); `{ w: 320, h: 200 }` in a layer 200 tall. A `keygen` ad of
  no size gives `{ w: 320, h: 300 }`. A classic ad of no size gives `{ w: 230, h: 190 }` (`[holds]`).
- Every case here stays true after Task 10's lift, so none needs an amendment then. The flag's registry entry is held
  by tools/check-flags.mjs, not here.

Acceptance: `instances/divided-world/ui/adflock/ads.acceptance.test.ts`, and by eye: the owner opens the gallery in
Storybook (npm run storybook, Divided World / AdFlock / All) and sees every ad, the four toy ads at their large size
with an empty stage, and the keygen in its black look.

## Task 4. The sounds, and the bench they are tuned on

Model: sonnet
PR: 4, after 3

**Files:**

- `docs/research/2026-12-19-adflock-toys/bench.html`: a page that opens by itself (no engine code, no imports), with a
  panel per sound: its numbers on sliders, Play, and a line to copy the values. Its four alerts start at
  `sounds/sketch.py`'s values exactly (the owner approved those). The README gains a section on it.
- `instances/divided-world/ui/sounds/adflock/make.mjs`: writes the sounds below as mono 16-bit WAVs at 44,100 Hz with
  `ui/sound-synth.mjs`'s helpers and its own seeded noise, each through the board click's sound card (pairs averaged,
  rounded to 1/127). Deterministic: a re-run writes the same bytes. Its header names the bench and the values, as
  `sounds/board/make.mjs` does.
  - `adflock-chord.wav`, `adflock-ding.wav`, `adflock-chimes.wav`, `adflock-error.wav`: the sketches'.
  - `adflock-squeak.wav` (a short rubbery squeak; played at rate 1, 1.12, 1.25 and 1.4 by the count of pink segments),
    `adflock-growl.wav` (a low rising growl, about 0.6 s), `adflock-stomp-loop.wav` (a seamless loop of quick stomps,
    about 0.5 s), `adflock-whoosh.wav` (a rising whoosh, about 0.5 s).
  - `adflock-blip.wav` (a tracker blip, square, about 60 ms).
  - `adflock-bonk.wav`, `adflock-whiff.wav`, `adflock-fanfare.wav` (a rising four-note arpeggio, about 0.8 s),
    `adflock-wahwah.wav` (two falling muted notes, about 0.9 s).
- `instances/divided-world/ui/sounds/sounds.json`: a row for each, source `Synthesized by ui/sounds/adflock/make.mjs`,
  license and maker as the board click's row, measured by `tools/measure-sounds.mjs`.
- `instances/divided-world/ui/sounds.ts`: the slots below, each `bus: 'game'`, `captionKind: 'incidental'` but the
  landing's, `ink: 'var(--kb-salty)'`, at a level of its own (`ADFLOCK_LEVEL`, 0.6, a knob the owner sets by ear, as
  `BOARD_LEVEL` is), since the files hold the bench's mix.

| Key | File | Caption |
|---|---|---|
| `adflock.chord` | `adflock/adflock-chord.wav` | `Pop-up chord` |
| `adflock.ding` | `adflock/adflock-ding.wav` | `Pop-up ding` |
| `adflock.chimes` | `adflock/adflock-chimes.wav` | `Pop-up chimes` |
| `adflock.error` | `adflock/adflock-error.wav` | `Error thunk` |
| `adflock.click` | `board/board-navigate.wav` (the board's click, its own file) | `Click` |
| `adflock.squeak` | `adflock/adflock-squeak.wav` | `Wiggler squeaks` |
| `adflock.growl` | `adflock/adflock-growl.wav` | `Wiggler growls` |
| `adflock.stomp` | `adflock/adflock-stomp-loop.wav`, a loop | `Wiggler stomps` |
| `adflock.whoosh` | `adflock/adflock-whoosh.wav` | `Wiggler launches` |
| `adflock.blip` | `adflock/adflock-blip.wav` | `Keygen blips` |
| `adflock.bonk` | `adflock/adflock-bonk.wav` | `Bonk` |
| `adflock.whiff` | `adflock/adflock-whiff.wav` | `Whiff` |
| `adflock.fanfare` | `adflock/adflock-fanfare.wav` | `Winner fanfare` |
| `adflock.wahwah` | `adflock/adflock-wahwah.wav` | `Wah-wah` |

- `instances/divided-world/ui/adflock/sounds.ts`: `alertKey(ad)` = `` `adflock.${alertOf(ad)}` ``; `ALERT_GROUP =
  'adflock.alerts'`, `ALERT_VOICES = 3`; `DODGE_RATE = 1.5`; `squeakRate(pink)` = `[1, 1.12, 1.25, 1.4][min(pink, 3)]`;
  `LANDING_MS = 900` and `LANDING_CAPTION = 'Wiggler lands somewhere'` (the landing plays `steel-chair.can-settle-1` or
  `-2` with that caption, important).
- `instances/divided-world/ui/sounds/adflock/make.test.ts` (the builder's, first): runs `make.mjs` into a scratch folder
  and compares each file's bytes with the committed one, as `ui/board-sounds.test.ts` does.

Boundary: instances/divided-world/ui/sounds.ts, instances/divided-world/ui/adflock/sounds.ts

Spec:

- `sounds.slots` (the named export `sounds` of `instances/divided-world/ui/sounds.ts`) has
  exactly one slot for each key of the table, with that caption, `bus` `'game'`, `captionKind` `'incidental'`, `ink`
  `'var(--kb-salty)'`, a `gain` that is a finite number above 0, and a non-empty `src`. `adflock.stomp` has `loop`
  true; no other of them has `loop`.
- `alertKey`: the table of Task 3's `alertOf` with `adflock.` before it, for each look and for an ad with its own
  `alert`.
- `ALERT_GROUP` is `'adflock.alerts'`, `ALERT_VOICES` 3, `DODGE_RATE` 1.5, `LANDING_MS` 900, `LANDING_CAPTION` `'Wiggler
  lands somewhere'`.
- `squeakRate(0)` 1, `(1)` 1.12, `(2)` 1.25, `(3)` 1.4, `(4)` 1.4.

Acceptance: `instances/divided-world/ui/adflock/sounds.acceptance.test.ts`, and by ear: the owner tunes each sound on
the bench, and the build's make.mjs takes the owner's values.

## Task 5. The flock arrives one window at a time, and its sounds play

Model: sonnet
PR: 5, after 4

**Files:**

- `instances/divided-world/ui/adflock/arrival.ts`: `ARRIVAL_GAP = { min: 340, max: 600 }` (ms);
  `arrivalTimes(n, random)`: `n` times in ms after the start, the first 0 and each next its predecessor plus `min +
  random() * (max - min)`, one draw per gap, in order.
- `instances/divided-world/ui/adflock/Effect.tsx`, lit only (`dividedWorldFlags.lit('adflock-toys', WHERE)`); dark, the
  effect is today's:
  - The deal is made as now. No window is drawn until the post's content area is framed (`watchFramed`,
    engine/ui/cards/framed.ts, the area the effect already finds) and no cover is shut. Then the windows appear in the
    deal's order at `arrivalTimes(n, random)`, each as it appears playing `alertKey(ad)` in `ALERT_GROUP` with
    `ALERT_VOICES` voices. The arrival runs once a load: framed again, it goes on from where it was; a window not yet
    arrived is not in the Lens's count and covers nothing.
  - A moment or a still: every window at once, nothing played (as today).
  - Reduced motion: the same times (nothing moves).
  - A spawn arrives at once with its alert.
  - An honest ×, a call to action and a no-thanks line play `adflock.click` with `caption: null`; a dead no-thanks ×
    plays `adflock.error`; a dodge plays `adflock.error` at `DODGE_RATE`; a hydra's × plays the click and its spawn's
    alert.
  - `useWarmSounds` warms the keys the dealt ads use.
- The builder's own tests first, in `Effect.test.tsx`: nothing drawn before framed; windows at the times; once a load;
  covered holds it back; a moment has every window and plays nothing; each sound at its press; dark, today's behavior.

Boundary: instances/divided-world/ui/adflock/arrival.ts

Spec:

- `ARRIVAL_GAP` is `{ min: 340, max: 600 }`.
- `arrivalTimes(0, r)` is `[]` and draws nothing; `arrivalTimes(1, r)` is `[0]` and draws nothing.
- `arrivalTimes(4, r)` with `r` returning 0, then 0.5, then 1: `[0, 340, 810, 1410]`, and `r` was called three times.
- For any `n` from 2 to 16 and any `r` in [0, 1): the first is 0, and every gap is at least 340 and at most 600, so
  no more than three windows land in any one second (a fourth is at least 1020 ms after the first of any three).

Acceptance: `instances/divided-world/ui/adflock/arrival.acceptance.test.ts`, and by eye and ear: on the dev server, a
thread with AdFlock on a post below the fold; scrolled to, the windows blink in one by one, each with its alert, and the
words show until covered.

## Task 6. The music

Model: sonnet
PR: 6, after 1, 2, 3

**Files:**

- `instances/divided-world/ui/sounds/music/mayhem.mp3`, `overdrive.mp3`: copied byte for byte from
  `docs/research/2026-12-19-adflock-toys/music/` (sha256 `c3c1194f…d707` and `8c86df79…909a`, the README's).
- `instances/divided-world/ui/sounds/sounds.json`: their rows: source `ElevenLabs Music`, the ElevenLabs license text
  the laugh track's rows carry, maker `Divided World`, measured.
- `instances/divided-world/ui/sounds.ts`: `adflock.mayhem` and `adflock.overdrive`, each `loop: true`, `bus: 'game'`,
  caption `Cracktro music`, `captionKind: 'incidental'`, Salty's ink, and `loopFrom` the README's: 13.715692 and
  13.717891. Their level is `ADFLOCK_MUSIC_LEVEL`, from their measured loudness as other files' are, times a knob at 1.
- `instances/divided-world/ui/credits.ts`: today any row with a `/` is a generated folder's (`generated`), and the
  shipped rows share one source (`credits.test.tsx` holds it). A row under `music/` is neither: it becomes one credit of
  its own, work `Music (Cracktro Mayhem, Cracktro Overdrive)`, maker `Divided World, with ElevenLabs Music`, terms
  `ElevenLabs' terms; not offered for reuse` with the service-specific terms' URL, as the sound effects' credit has.
  `generated` leaves `music/` out, and `credits.test.tsx` follows.
- `instances/divided-world/ui/adflock/music.ts`:
  - `MUSIC_FADE_MS = 500`.
  - `createMusicBoard()`: `{ set(id, entry): void, remove(id): void, playing(): number | null, subscribe(fn: () =>
    void): () => void }`, entries
    `{ arrived: number; open: boolean; inView: boolean }` by window id; `playing()` is the id of the entry, open and in
    view, with the greatest `arrived` (the greater id on a tie), or null. `subscribe` calls `fn` after each `set` and
    `remove` that changes `playing()`.
  - `musicBoard`: the page's one board (module scope).
- `instances/divided-world/ui/adflock/Effect.tsx`, lit only: a window whose ad has `music` starts its loop
  (`sound.loop('adflock.' + track, { id })`) when it arrives, watches its own box with an `IntersectionObserver`, keeps
  the board told, and ramps its gain to 1 over `MUSIC_FADE_MS` while it is `playing()` and to 0 otherwise. It stops the
  loop when the window closes or the effect unmounts, and removes itself from the board. A moment or a still starts
  none.
- The builder's own tests first: `music.test.ts`; `Effect.test.tsx` (the loop starts at arrival, its gain follows the
  board, closing stops it, unmount stops it).

Boundary: instances/divided-world/ui/adflock/music.ts, instances/divided-world/ui/sounds.ts

Spec:

- `MUSIC_FADE_MS` is 500.
- `createMusicBoard()`: empty, `playing()` is null. `set` and `remove` return nothing; each arrow below is `playing()`
  read after the call, and a subscriber is called with no arguments.
  - `set(1, { arrived: 10, open: true, inView: true })` → 1; then `set(2, { arrived: 20, open: true, inView: true })` → 2;
    then `set(2, { …, inView: false })` → 1; then `set(2, { …, inView: true })` → 2; then `remove(2)` → 1; then `set(1,
    { …, open: false })` → null.
  - Two entries with the same `arrived`: the greater id.
  - A subscriber is called once for each change of `playing()`, and not for a `set` that leaves it the same; the
    function `subscribe` returns stops the calls.
  - Two boards are independent.
- `sounds.slots` has `adflock.mayhem` with `loopFrom` 13.715692 and `adflock.overdrive` with `loopFrom` 13.717891, each
  `loop` true, `bus` `'game'`, caption `Cracktro music`, `captionKind` `'incidental'`.

Acceptance: `instances/divided-world/ui/adflock/music.acceptance.test.ts`, and by ear: in the gallery, the keygen's music
plays its intro and then loops with no gap or click at the wrap, fades out as its window scrolls away and back in on
return, its caption showing only while it is heard, while a Laugh Track or Steel Chair sound elsewhere still plays.

## Task 7. The Wiggler

Model: sonnet
PR: 7, after 4

**Files:**

- `instances/divided-world/ui/adflock/toys/wiggler/model.ts`, pure (no DOM, no clock):
  - `ANNOYED_MS = 150`, `TURN_STEP_MS = 120`, `PULSE_MS = 160`, `CHARGE_MS = 3000`, `SEGMENTS = 4`, `SPACING = 16`
    (px at 2x), `WALK = 40` (px/s), `CHARGE = 120` (px/s).
  - `type Color = 'yellow' | 'pink' | 'red'`; `type Head = 'calm' | 'annoyed' | 'mad'`; `type Phase = 'calm' |
    'turning' | 'charging' | 'launched'`.
  - `wiggler(): Wiggler` (four yellow segments, nothing pressed, calm); `press(w, i, now)`; `release(w, i, now)`;
    `look(w, now): { head: Head; segments: readonly Color[]; phase: Phase; pulsing: readonly number[] }` (part 0 the
    head, 1 to 4 the segments).
  - `fold(s, length): { x: number; facing: 1 | -1 }`: where a point `s` px along his walk stands on a floor `length`
    px long, walking right from 0, turning at each end; `bodyAt(s, length)`: the head and the four segments, the head at
    `fold(s)` and segment `k` at `fold(s - k * SPACING)`.
- `instances/divided-world/ui/adflock/toys/wiggler/Toy.tsx`: replaces Task 3's stub. The stage (`.dw-ad-stage`), its
  floor, and the Wiggler drawn from `instances/divided-world/ui/front-door/wiggler-sheet.gif` by background position at
  2x, `image-rendering: pixelated`, parts at the design's section 5.1 boxes. A frame loop advances `s` by `WALK` (or
  `CHARGE` while charging) times the frame's seconds; the floor's length is the stage's width less the body's. Each
  segment is a `button`, `aria-label` `Wiggler segment k of 4` and `aria-pressed` its toggle; pointer down and Space or
  Enter down press it, pointer up and the key up release it, a pointer leaving it cancels. Each press plays
  `adflock.squeak` at `squeakRate(pink)`; the turn plays `adflock.growl`; the charge holds the `adflock.stomp` loop; the
  launch plays `adflock.whoosh` and, `LANDING_MS` later, a can-settle take with `LANDING_CAPTION`. While charging the
  window shakes (a 2 px jitter of the stage). At `launched` the Wiggler leaves through the effect's air layer and his
  flower, the calm head's top ten rows, falls to the floor and stays.
- `instances/divided-world/ui/adflock/Effect.tsx`: an air layer, `div.dw-adflock-air`, a sibling of the flock layer
  placed as it is but not clipped (`overflow: visible`, `pointer-events: none`), and a `launch(from, draw)` the
  Wiggler's props carry (`ToyProps` gains `launch?(from: DOMRect, draw: ReactNode): void`): the effect flies `draw`
  from `from` on `steel-chair/lid.ts`'s arc (`lidArcOf` with a generator of the toy's own, `lidAt`), turning in the plane
  by the arc's `spinX`, and removes it when the arc is done.
- Reduced motion: no walk (one frame, `s` fixed at the floor's middle), no shake, no pulse; colors change as the model
  says; at `launched` he is removed without flight; the sounds are the same.
- The builder's own tests first: `model.test.ts`; `Toy.test.tsx` (the buttons, the keys, the cancel, the sounds, the
  launch handed to the effect, reduced motion).

Boundary: instances/divided-world/ui/adflock/toys/wiggler/model.ts

Spec:

The model is pure and its values immutable: `wiggler()` makes a fresh Wiggler; `press(w, i, now)` and
`release(w, i, now)` return the next Wiggler and leave `w` as it was; `look(w, now)` reads one at a time `now`, as `{
head, segments, phase, pulsing }` (`segments` four colors in body order, `pulsing` the part indices pulsing at `now`,
0 the head and 1 to 4 the segments, in increasing order). `press` presses segment `i` (0 to 3); `release` releases it.
Both are ignored (they return a Wiggler that looks the same at every time) once he is mad (any phase but `calm`), and
`press` is ignored while another segment is pressed. Every "at t" below is `look(w, t)`.

- A fresh Wiggler at any `now`: head `calm`, segments all `yellow`, phase `calm`, nothing pulsing.
- `press(w, 1, 1000)`: at 1000, head `annoyed`, segment 1 `red`, the others `yellow`.
- Then `release(w, 1, 1100)`: at 1100 head `annoyed`, segment 1 `pink`; at 1249 still `annoyed`; at 1250 `calm`.
- Then `press(w, 1, 2000)`: segment 1 `red`; `release(w, 1, 2050)`: segment 1 `yellow` (a toggle).
- `press(w, 2, t)` then `release(w, 3, t + 10)`: the press is cancelled; segment 2 is as it was before the press, and
  the head is `annoyed` until `t + 10 + 150`.
- Toggle all four on, the last released at `m`: at `m` the head is `mad`, every segment `pink`, phase `turning`, the
  head pulsing (`pulsing` contains 0). Segment `k` (0 to 3) is `red` from `m + (k + 1) * 120`, and `pink` before; part
  `p` pulses from `m + p * 120` for 160 ms. At `m + 640` phase becomes `charging`; at `m + 3640`, `launched`. Presses and
  releases after `m` change nothing.
- `fold(s, 100)`: `s` 0 → x 0, facing 1; 50 → 50, 1; 100 → 100, -1; 150 → 50, -1; 200 → 0, 1; 250 → 50, 1; -30 → 30,
  -1 (a point behind the start walks it back). Its `x` is always in [0, length].
- `bodyAt(s, length)` returns an array of five `{ x, facing }`, the head first; at `s` 104 with length 100 the head is at x 96 facing -1 and the segments at `fold(104 - 16k)`: 88, 72,
  56, 40, all facing 1, so the body bunches against the wall as the head turns back.

Acceptance: `instances/divided-world/ui/adflock/toys/wiggler/model.acceptance.test.ts`, and by eye: in the gallery, he
walks and turns by bunching into the corner; a press shows red and the annoyed head, a release pink or yellow; four
pink turn him red from the head down with a pulse; he charges, shaking the window, and flies out of the page like the
lid, leaving his flower in the empty window.

## Task 8. The keygen

Model: sonnet
PR: 8, after 4, 6

**Files:**

- `instances/divided-world/ui/adflock/toys/keygen/model.ts`, pure: `STEP_MS = 700`; `keygenAt(startedAt: number | null,
  now: number, lines: number): { shown: number; progress: number; done: boolean }`.
- `instances/divided-world/ui/adflock/toys/keygen/Toy.tsx`: replaces Task 3's stub: the logo, the byline, the scroller
  (a marquee that moves left, still under reduced motion), the NAME field (a text `input` labelled by its label, kept in
  state only), the AURA field (read only), the progress bar (`role="progressbar"`, its value the model's progress) and
  the log (`role="log"`). It takes the window's call to action with `setCta({ words: ad.cta, press: generate })`.
  GENERATE starts a run (`startedAt = now`) unless one is running; each step plays `adflock.blip`, and the last line's
  step plays `adflock.error` and calls `spawn()` once. A finished run's next GENERATE starts over.
- `adflock.css`: the keygen's pieces as the mockup draws them.
- The builder's own tests first: `model.test.ts`; `Toy.test.tsx` (the name is never in any request: the toy makes none;
  a run's lines in time; one spawn per run; a press while running is ignored).

Boundary: instances/divided-world/ui/adflock/toys/keygen/model.ts

Spec:

`keygenAt(startedAt, now, lines)` with `lines` 4:

| `startedAt` | `now` | Result |
|---|---|---|
| null | any | `{ shown: 0, progress: 0, done: false }` |
| 1000 | 1000 | `{ shown: 1, progress: 0.25, done: false }` |
| 1000 | 1699 | `{ shown: 1, progress: 0.25, done: false }` |
| 1000 | 1700 | `{ shown: 2, progress: 0.5, done: false }` |
| 1000 | 3100 | `{ shown: 4, progress: 1, done: true }` |
| 1000 | 99999 | `{ shown: 4, progress: 1, done: true }` |

`STEP_MS` is 700. With `lines` 0: `{ shown: 0, progress: 1, done: true }` for any start.

Acceptance: `instances/divided-world/ui/adflock/toys/keygen/keygen-model.acceptance.test.ts`, and by eye: in the gallery, the
keygen arrives with its music, the scroller runs, GENERATE crawls the bar line by line to the ERROR and opens another
ad.

## Task 9. Catching

Model: sonnet
PR: 9, after 4

**Files:**

- `instances/divided-world/ui/adflock/toys/catch/model.ts`, pure:
  - `type CatchPhase = 'ready' | 'playing' | 'won' | 'timeout'`; `catchGame(toy): Catch` (ready, 0 hits, 0 misses);
    `hit(c, now)`, `miss(c, now)`, `tick(c, now)`, `again(c)`; `left(c, now): number | null` (whole seconds left, rounded
    up; null with no limit).
  - `HOLES = 6`, `UP_MS = 900`, `DOWN_MS = 400`; `nextHole(current: number | null, random)`: a hole from 0 to 5, never
    `current`.
  - `crossing(target, cross)`: whether the point `cross` lies inside the box `target` (`{ x, y, w, h }`, edges
    included).
- `instances/divided-world/ui/adflock/toys/catch/Toy.tsx`: replaces Task 3's stub. A HUD (`HITS: n/N` or `CAUGHT: n/N`
  for fly, and `TIME: 0:ss` or nothing with no limit). **whack**: six hole buttons (`aria-label` `Hole k of 6`, and
  `, the target is up` while it is), the target up `UP_MS` in `nextHole`'s hole and down `DOWN_MS`; a press on the
  target's hole is a hit, on another a miss. **fly**: the sprite drifts at 90 px/s and bounces off the stage's walls; a
  press on it is a hit, on the stage a miss; the crosshair fixed at the stage's center and a `Swing` button
  (`aria-label` `Swing: hits when the target crosses the crosshair`) that is a hit when `crossing` and a miss otherwise.
  A hit shows the toy's hit words and plays `adflock.bonk`; a miss the miss words and `adflock.whiff`. Won: the stage
  becomes the prize screen (`WIN_WORDS.heading` blinking at 2 Hz, steady under reduced motion; the prize line), plays
  `adflock.fanfare`, `setCta({ words: WIN_WORDS.claim, press: spawn })`, and a `Play again` button that calls `again`
  and `setCta(null)`. Timeout: the timeout words and `Play again`, `adflock.wahwah`. Under reduced motion the fly target
  moves in jumps of a fifth of the stage every 400 ms instead of drifting.
- The builder's own tests first: `model.test.ts`; `Toy.test.tsx` (each motion's press paths, the keyboard, win, timeout,
  play again, the call to action's relabel and its restore).

Boundary: instances/divided-world/ui/adflock/toys/catch/model.ts

Spec:

The model is pure and its values immutable: `catchGame`, `hit`, `miss`, `tick` and `again` each return a game, a plain
object with at least `phase`, `hits` and `misses`, and leave the one they were given as it was.

With `toy` = `{ kind: 'catch', motion: 'whack', sprite: '🤖', hits: 3, seconds: 15, hit: 'POW!', miss: 'MISSED!',
timeout: "TIME'S UP!", prize: 'P' }`:

- `catchGame(toy)`: phase `ready`, hits 0, misses 0; `left(c, any)` 15.
- `hit(c, 1000)` from ready: phase `playing`, hits 1, started at 1000. `miss(c, 1000)` from ready: `playing`, misses 1.
- Three hits: phase `won`. Hits, misses and ticks after `won` or `timeout` change nothing.
- `tick(c, 1000 + 14999)` after a start at 1000: still `playing`; `tick(c, 1000 + 15000)`: `timeout`.
- `left(c, 1000 + 14001)` is 1; `left(c, 1000 + 1)` is 15; with `seconds: null`, `left` is null and no tick times out.
- `again(c)` from `won` or `timeout`: `ready`, 0 hits, 0 misses.
- `nextHole(null, () => 0)` is 0; `nextHole(2, r)` is never 2 for any `r` in [0, 1); every result is in 0 to 5.
- `crossing({ x: 10, y: 10, w: 20, h: 20 }, { x: 20, y: 20 })` true; `({…}, { x: 10, y: 30 })` true (an edge);
  `({…}, { x: 31, y: 20 })` false.
- `HOLES` 6, `UP_MS` 900, `DOWN_MS` 400.

Acceptance: `instances/divided-world/ui/adflock/toys/catch/catch-model.acceptance.test.ts`, and by eye: in the gallery, the
punch game and the duck game played by pointer and by keyboard to a win (the prize in place, CLAIM PRIZE opening
another ad, Play again) and to a timeout.

## Task 10. The lift: the toy ads join the deal

Model: sonnet
PR: 10, after 5, 7, 8, 9
Lifts: adflock-toys

**Files:**

- `instances/divided-world/flags.ts`: the `adflock-toys` entry goes (`flags({})` again). Every read the type check then
  finds goes with its dark branch: `dealt` is the fourteen wherever it is called; the arrival, the sounds and the
  music always run.
- `instances/divided-world/ui/adflock/ads.ts`: `ADS` becomes the fourteen (the ten placeholders but `wigglers`, then the
  four toy ads, the Wiggler's ad keyed `wigglers`); `TOY_ADS` stays the four, exported; `dealt(where)` returns `ADS`
  for either `where`. The header's reference is read once more against the code.
- `instances/divided-world/ui/adflock/words.ts` (new): the Lens's words move here from `Effect.tsx`, which imports them:
  `STATE_COVERED`, `STATE_CLEARED`, `ENDS`, `LENS_REPORT`. `LENS_REPORT` gains, at its end: `Some ads hold a toy, and some play
  music while they are open and on screen. The Game sounds setting turns their sounds off. Closing an ad ends its toy
  and its music.`
- The tests that read `ADS` or `LENS_REPORT` follow (`Effect.test.tsx`'s mocked pool is unchanged).

Boundary: instances/divided-world/ui/adflock/ads.ts, instances/divided-world/ui/adflock/words.ts, instances/divided-world/flags.ts

Spec:

With `where` `'deployed'`:

- `dealt('deployed')` has fourteen ads; its keys, in order: `aura-finance`, `visitor`, `mod-bot`, `ram`, `toast`,
  `warranty`, `companion`, `doctors`, `rate`, `cookies`, `wigglers`, `keygen`, `punch`, `duck`.
- The ad keyed `wigglers` is titled `Hot Wigglers in your thread`, its text `Calm, single Wigglers want to meet YOU. Must
  love flowers.`, its toy `{ kind: 'wiggler' }`. No ad's title or text contains `Caterpillar`.
- `dealt('dev')` equals `dealt('deployed')`.
- `dividedWorldFlags.names` does not include `adflock-toys`.
- `LENS_REPORT` (from `words.ts`) ends with `Some ads hold a toy, and some play music while they are open and on screen. The Game sounds
  setting turns their sounds off. Closing an ad ends its toy and its music.`

Acceptance: `instances/divided-world/ui/adflock/lift.acceptance.test.ts`, and by eye: the owner reads the Lens's report
on a post with AdFlock in a deployed-mode build (npm run build, then a preview), and sees a toy ad dealt and its sound.

## Review focus

- Gapless decoding of the music's MP3s was checked in Chromium only; Safari's and Firefox's `decodeAudioData` may keep
  the encoder's delay, which would shift `loopFrom` by a few milliseconds and put a gap at the wrap.
- The Wiggler's flight is drawn on a layer outside the flock's clip: every ancestor between it and the page must leave
  it unclipped (the lid's lesson, steel-chair/Effect.tsx), or he is cut off at the post's border.
- A busy thread can hold several AdFlock posts, each a flock of up to sixteen windows: the arrival's timers, the music
  windows' `IntersectionObserver`s and the Wiggler's frame loop are per window, and each must stop when its window
  closes or its post unmounts.
- The music board is module scope: one page's windows share it, and a window that unmounts without removing itself
  would hold the music silent for the rest of the visit.
- The arrival changes what a reader sees first on every AdFlock post: a window not yet arrived must cover nothing and be
  in no count, and a cover (a landing, a curtain) must still play before the first window.
- Ten PRs touch `Effect.tsx` and `adflock.css` (3, 5, 6, 7, 8, 9, 10); 7, 8 and 9 build at once and will meet in the
  same files.
