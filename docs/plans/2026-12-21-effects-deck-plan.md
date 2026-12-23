Record, written 2026-12-21.

# The Effects Deck at full definition: plan

Carries out `docs/plans/2026-12-21-effects-deck-design.md` and, where that design leaves it standing,
`docs/plans/2026-12-05-effects-deck-design.md`; read both first, whole. This plan replaces
`docs/plans/2026-12-05-effects-deck-plan.md`, none of which was built: work from this file alone. PRs from `main` at
90e7645c or later. The acceptance pack is `docs/plans/2026-12-21-effects-deck-acceptance/`; each PR's build lays its own
tasks' tests as its first commit (`node tools/acceptance.mjs lay docs/plans/2026-12-21-effects-deck-acceptance --pr <n>`).
The label's look is `docs/research/2026-12-05-effects-deck/labels.html`, design C.

Every task goes test first: the builder's own failing test, its red run, then the code. During a task, run only the
tests for the changed code. After the last task of a PR, run `npm run typecheck` and `npm run build` once, with the
tails in the PR. No deployed database, bucket or connector is touched. The plan publishes nothing and holds no music.

Flags: none. Nothing a player can reach is added: the haze's switch (Task 4) is a function only a story calls, and
everything else is tools, stories and the deck's own folder, drawn only by the story route and Storybook on the fake.

**What exists.** `tools/hype/` is the commentary video's film kit, tested by `tools/test-hype.mjs`: `camera.mjs`
(`openCamera`, the frame-exact camera on a virtual clock; `openFilm`; `findHeadlessShell`), `pointer.mjs` (`seeded`,
`glide`, `buzz`), `stage.mjs` (`openStage`, `settle`), `cutting.mjs`, and `edit-commentary.mjs` (`duckExpression`).
`instances/divided-world/ui/hype/` holds the hype stage story and its world (`stage-world.ts`, with `FILM_CAST`).
The switches the stage turns on: `allowSoftware` (`instances/divided-world/ui/steel-chair/solid.ts`), `forceFogLevel`
and `forcedFogLevel` (`instances/divided-world/ui/hot-box/ladder.ts`), and Task 4's `allowSoftwareMotion`.

**The layers.** Task 4 changes `engine/ui/glass/haze-motion.ts` and nothing else of `engine/`. No task changes
`supabase/` or `web/src/`. Instance content goes in `instances/divided-world/ui/deck/`; repository tools go in
`tools/deck/`, with Tasks 1 and 5 adding options to `tools/hype/camera.mjs`. A task that finds it cannot do its work
without another change outside these stops and says so; it does not make the change. Owner's answer to #2168 (2026-12-21): two such
changes from PR 3 are kept: `.github/workflows/build.yml`'s build job installs the camera's headless shell
(`npx playwright install --with-deps --only-shell chromium`), since `test:engine` runs the acceptance tests that film a
page on the head; and `tools/hype/stage.mjs`'s `openStage` passes `score` through to `openCamera`.

**The masks, ways out, scale.** Nothing reaches the app or a database a build session may not touch. The snapshot tool
(Task 6) runs against the deployed instance only in the owner's hands; its test runs it on the fake.

**A take's done** is shown with output: the take's frame count, three stills (start, the beat, end) under
`.runs/deck/stills/`, and the take's rendered score with its length.

**A browser in a test.** Tasks 3 and 5's acceptance tests open the camera's headless shell. If CI's acceptance run has
no shell (`npx playwright install --with-deps chromium` installs it in `.github/workflows/acceptance.yml` today), the
task stops and asks the owner; it does not skip the test.

## Task 1. Seeded takes, and the camera's scripts before the page

Model: sonnet
PR: 1, after none

- `tools/hype/camera.mjs`, `openCamera`: a new option `init: string[]`, default `[]`. Each is given to
  `Page.addScriptToEvaluateOnNewDocument` before `Page.navigate`, so it runs before any of the page's own scripts. The
  hype shots are unchanged.
- `tools/hype/camera.mjs` launches Chromium with `--no-sandbox` always, as Playwright does by default, not only when
  run as root. CI's runner is not root and its Ubuntu forbids the sandbox Chromium needs ("No usable sandbox!"), so the
  camera has never started there; #2146's acceptance run showed it. The camera opens only the repository's own story and
  test pages. Tasks 3 and 5's red proofs run on bases that carry this, and are the first that open the camera in CI.
- New `tools/deck/seeded.mjs`, `seededScript(seed)`: the source of a script that replaces `Math.random`,
  `crypto.getRandomValues` and `crypto.randomUUID` with one stream: mulberry32, seeded by the 32-bit FNV-1a hash of
  `seed`.
- `tools/test-hype.mjs`: with no argument it runs both `tools/hype/*.test.mjs` and `tools/deck/*.test.mjs`, passed to
  one `node --test`; its "no test ran" refusal holds for each glob on its own. `tools/test-test-hype.mjs` is unchanged.

Boundary: tools/deck/seeded.mjs

Spec:
- `seededScript(seed: string): string`. The string is a script's source that, run in a global scope with `Math` and
  `crypto`, replaces `Math.random`, `crypto.getRandomValues` and `crypto.randomUUID` on that scope's own objects.
- One seed gives one stream: two scopes run with the same seed give the same 1,000 draws from each of the three, in the
  same order.
- Two different seeds give different first draws of `Math.random`.
- `Math.random()` is in [0, 1).
- `getRandomValues(a)` fills every element of any integer typed array (`Uint8Array`, `Uint16Array`, `Uint32Array`,
  `Int32Array`) and returns that same array; a 37-byte `Uint8Array` comes back not all zero.
- `randomUUID()` matches `/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/`.

Acceptance: `tools/deck/seeded.acceptance.test.ts`

## Task 2. The score: the page's sound written down

Model: sonnet
PR: 2, after 1

Read `engine/ui/audio/mixer.ts` whole first. The recording context implements `AudioContextLike` and the node shapes
there, exactly as the mixer uses them, and nothing more.

- New `tools/deck/score.mjs`, `scoreScript()`: the source of a script, given to `init`, that sets `window.AudioContext`
  and `webkitAudioContext` to a recording context.
  - **The clock.** `currentTime` is `performance.now() / 1000`, the page's virtual clock. `state` is `running` once
    resumed; `resume` and `suspend` resolve at once.
  - **Every call is written down** as an event (the Spec's shapes): the node makers `createGain`, `createBufferSource`,
    `createMediaElementSource`, `createDynamicsCompressor`, `createBiquadFilter`, `createConvolver`, `createBuffer`;
    `connect` and `disconnect`; every `AudioParam` setter and automation method the mixer's types name; `start` and
    `stop`; and the settable fields `buffer`, `loop`, `loopStart`, `loopEnd`, `type`, `normalize`.
  - **A property it does not have throws** when the page reads it, naming it, so a mixer that grows a node fails a take
    loudly and never goes silent.
  - **Buffers.** `decodeAudioData` decodes the bytes for real (an `OfflineAudioContext` of one sample, made in the page)
    so the mixer gets a true `duration`; the score keeps the bytes once, under their SHA-256. A `createBuffer`'s channels
    are kept as they stand when a source using that buffer starts.
  - **Media elements.** For an element given to `createMediaElementSource`, the score keeps its `currentSrc`, and each
    `play`, `pause`, `seeked` and `volumechange` with the element's own `currentTime` then.
  - `window.__deckScore()` returns the score; `window.__deckScore.mark()` sets its zero to now.
- New `tools/deck/score-plan.mjs`, pure: `planScore`.

Boundary: tools/deck/score-plan.mjs

Spec:
- A score is `{ zero: number, events: Event[] }`, times in seconds of the page's clock. An event is
  `{ t: number, op: string, node?: number, args: unknown[] }`, with these ops:
  - `create`: `node` is a new id; `args` is `[kind]`, a kind among `gain`, `bufferSource`, `mediaElementSource`,
    `compressor`, `biquad`, `convolver`; or `['buffer', { duration }]`, a buffer of `duration` seconds.
  - `connect`: `args` is `[to]`, a node id or `'destination'`. `disconnect`: `args` is `[]` (all) or `[to]`.
  - `param`: `args` is `[name, method, ...values]`; `method` is `value` (a set of `.value`), `setValueAtTime`,
    `linearRampToValueAtTime`, `exponentialRampToValueAtTime`, `setTargetAtTime`, `cancelScheduledValues`.
  - `set`: `args` is `[field, value]`; `field` is `buffer` (a buffer node's id), `loop`, `loopStart`, `loopEnd`, `type`
    or `normalize`.
  - `start`: `args` is `[when, offset?]`, `when` in the page's seconds. `stop`: `args` is `[when]`.
  - `media`: `args` is `[action, mediaTime]`, `action` one of `play`, `pause`, `seeked`, `volume`.
- The events are in the order the page made them, which is the order of `t`; ties keep that order.
- `planScore(score, { length }): Step[]`, a step being `{ at: number, op: string, node?: number, args: unknown[] }`
  with `at` in seconds from `zero`, ordered by `at` and, at one `at`, by the events' order. Times inside `args` that are
  in the page's seconds (`start`'s `when`, `stop`'s `when`, an automation's time) are moved to seconds from `zero` too.
- An event after `zero` is a step at `t - zero`.
- An event before `zero` is not a step at its own time. What it left standing at `zero` is carried in as steps at `0`:
  every node made and every connection still made; every `set`; a param's value as it stands at `zero` (a ramp under way
  is carried as its value at `zero` and a ramp from there to its end); a source started and not stopped by `zero`,
  carried as a `start` at `0` whose offset is how far it had played (for a looped source, wrapped between its
  `loopStart` and `loopEnd`, or the buffer's whole `duration` where those are unset). A source that had stopped by
  `zero` is not carried.
  - A param is carried as `{ at: 0, op: 'param', node, args: [name, 'setValueAtTime', value, 0] }`, and a ramp under way
    as that, then `{ at: 0, op: 'param', node, args: [name, <the ramp's method>, <its end value>, <its end time − zero>] }`.
  - A `start` made before `zero` whose `when` is at or after `zero` is carried as a `start` at `0` with its `when` moved
    to seconds from `zero` and its offset unchanged.
  - A media element is carried in its last state: playing as `{ at: 0, op: 'media', node, args: ['play', mediaTime] }`,
    its `mediaTime` advanced by how long it had played before `zero` (from its last `play` or `seeked`, whichever is later); paused as `['pause', mediaTime]`; and its last
    `volume`, if any, as `['volume', value]`.
- It throws an `Error` whose message names the event's index in `events` (from 0) and its op for: a node used before its `create`; a `connect`
  to an id never created; a `start` on a source with no `buffer` set; an event with `t - zero > length`.

Acceptance: `tools/deck/score-plan.acceptance.test.ts`

## Task 3. The score played back, proved

Model: sonnet
PR: 3, after 2

- New `tools/deck/render-score.mjs`, `renderScore(score, { length, out })`: opens the headless shell
  (`findHeadlessShell`) on `about:blank`, plays `planScore`'s steps into an `OfflineAudioContext` of 2 channels at
  48,000 Hz and `length` seconds, and writes a 16-bit WAV to `out`. A media element's sound is its clip's audio track,
  decoded with `decodeAudioData`, started at each `play` at the element's logged time and stopped at each `pause`. It
  throws, naming the clip, if a clip's file cannot be read.
- `openCamera` gains `score: true`: it adds `scoreScript()` to `init`, and the camera gains `score()` (the page's
  `window.__deckScore()`) and `markScore()` (its `mark()`), called on the frame the film starts on.
- **Two proof takes** in `.runs/deck/proof/`: Whoops! scrubbed on the hype stage (`tools/hype/shot-scrub.mjs`'s post and
  pointer), and Tune It Out with both dials turned to the lock on its board story. Each is filmed with the score,
  rendered and muxed. The PR shows a still from each with the score's events at that moment beside it. Tune It Out's
  clip sound waits for Task 5's video clock: if it cannot be placed from the logged times before then, the proof says
  so, and Task 10's proof carries it.
- **Faults.** Owner's answer to #2159 (2026-12-21): build it in PR 3. The mixer catches every throw the recorder makes, so a mixer grown by one unrecorded
  member would film in silence. The score keeps every throw the recorder makes, and every rejection it returns, as
  `faults: { t, message }[]` beside `events`, and the camera's `score()` fails a take whose score has any fault, naming
  the first. A test drives the real mixer grown by one member and sees the take fail.

Boundary: tools/deck/render-score.mjs, tools/deck/score.mjs, tools/hype/camera.mjs

Spec:
- `openCamera({ url, score: true })` returns a camera with `score(): Promise<Score>` and `markScore(): Promise<void>`
  beside its existing `freeze`, `frame`, `until`, `evaluate` and `close`.
- `renderScore(score, { length: number, out: string }): Promise<void>` writes a RIFF WAV, 16-bit PCM, 2 channels,
  48,000 Hz, exactly `round(length * 48000)` frames.
- `markScore()` sets the score's `zero` to the page's `performance.now() / 1000` at the call.
- The proof: a `data:` page makes an `AudioContext` and fills a 0.1 s buffer with a 1 kHz sine of amplitude 1. It
  offers `go(at)`, which starts that buffer at the page's time `at` (seconds) through a gain ramped linearly from 0 to
  0.5 over 0.05 s from `at`. The camera is opened on it with `score: true` and frozen; on its first filmed frame the
  test marks the score and calls `go(zero + 1)`; it films 2 s (120 frames at 60 fps). The rendered WAV of length 2: its
  first sample above −40 dBFS is at 1.0012 s ± 1 ms (the ramp passes −40 dBFS about 1.2 ms after the start); its peak is
  0.5 ± 0.02.

Acceptance: `tools/deck/score.acceptance.test.ts`

## Task 4. The haze's switch for a software renderer

Model: sonnet
PR: 4, after none

The design's section 2, "The haze's switch". Read `engine/ui/glass/haze-motion.ts` whole first.

- `engine/ui/glass/haze-motion.ts`: `allowSoftwareMotion(on: boolean)` and `softwareMotionAllowed(): boolean`, module
  state beside `isSoftwareRenderer`, default off. While on, `chooseSource` does not refuse a software renderer and takes
  the first source the decoder calls `supported`, whatever it says of `smooth` and `powerEfficient`. A change of the
  switch while a controller holds a loop asks again, as a change of the loop does. Its header comment says it is a
  story's switch, as Steel Chair's `allowSoftware` is, and that nothing in the app calls it.
- Its builder's tests sit beside the module's own (`engine/ui/glass/haze-motion.test.ts`).

Boundary: engine/ui/glass/haze-motion.ts, engine/ui/types.ts

Spec:
- `allowSoftwareMotion(on: boolean): void`; `softwareMotionAllowed(): boolean`, `false` until it is called with `true`.
- A controller made by `createHazeMotion(env)` and asked `request(motion, 'full')`, where `env.webgl()` answers
  `{ renderer: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)' }` and every
  `decodingInfo` answers `{ supported: true, smooth: true, powerEfficient: false }`, with the idle callback and the
  video's first frame delivered:
  - with the switch off, ends `still`, and makes no video (`[holds]`);
  - with the switch on, leaves `still` (`loading`, then `ready` once the video presents a frame), and its `video()` is
    not null.
- With the switch on, a source answered `{ supported: false, smooth: true, powerEfficient: true }` is not taken.
- With the switch on, `env.webgl()` answering `null` ends `still`; so does reduced motion (`env.motionMark()` answering
  `'reduce'`).
- Turning the switch on after a controller settled `still` for a software renderer, then asking `request` again with
  the same loop, leaves `still`.

Acceptance: `engine/ui/glass/haze-motion-software.acceptance.test.ts`

## Task 5. The camera's mouse and its video clock

Model: sonnet
PR: 5, after 1

The design's section 2, "The video clock". Read `tools/hype/camera.mjs` whole first, `freeze` above all.

- `openCamera` gains `pointer: 'mouse'`: after the device metrics, `Emulation.setEmulatedMedia` adds `hover: hover`,
  `any-hover: hover`, `pointer: fine` and `any-pointer: fine` to the features it sets today.
- `openCamera` gains `videos: 'film'`: it adds a script to `init` that holds every `HTMLVideoElement` the page makes
  (by `document.createElement`, by the parser, by `new`), keeps the page's `play()` and `pause()` as the element's asked
  state, and leaves the element itself paused. Before each frame after `freeze`, the camera sets each element the page
  asked to play to `start + (filmTime − asked) × playbackRate`, wrapped by `duration` when `loop`, and waits until the
  element has shown that frame (its `seeked`, and its `requestVideoFrameCallback` where the page asked for one) before
  `beginFrame`. The element's `paused` reads as the page asked, and `play()` resolves.
- **If a seek cannot finish while the page's virtual time is paused**, the task stops and tells the owner what it
  measured. It does not drop the option, and it does not swap in another approach.
- *Amended 2026-12-21, the owner's answer to #2158*
  (https://github.com/keithpickering/dividedworld/issues/2158#issuecomment-7911873363): pre-decoded frames; the
  `--blink-settings` mouse; Range in `serve`; the visible video drawn in its own place in the page; the extra hooks
  accepted. A seek never finished under paused virtual time, so the camera decodes each clip ahead with ffmpeg and
  hands the page the frame for each film frame wherever it draws a held video (`drawImage`, `texImage2D`/
  `texSubImage2D`, `createImageBitmap`, `createPattern`, and a visible `<video>`'s own place, keeping its transforms
  and what is drawn over it), and the video reports film time. `setEmulatedMedia` ignores hover and pointer, so
  `pointer: 'mouse'` is a launch flag. The camera's `serve` answers Range requests, so a served clip is seekable.

Boundary: tools/hype/camera.mjs

Spec:
- `openCamera({ url, pointer: 'mouse' })`: on the page, `matchMedia('(hover: hover)')`,
  `matchMedia('(pointer: fine)')`, `matchMedia('(any-hover: hover)')` and `matchMedia('(any-pointer: fine)')` all
  match. Without the option, `(hover: hover)` does not (`[holds]`).
- `openCamera({ url, videos: 'film', serve })` on a page that makes a muted, looped `<video>` of
  `instances/divided-world/ui/haze-motion/wide.vp9.webm` (served by the camera from an https address) and calls
  `play()`: once the element can play, the camera is frozen and films 150 frames at 60 fps. Read after filmed frame `n`
  (n from 1), the element's `currentTime` equals `t0 + n / 60`, wrapped by the clip's duration, within one frame of the
  clip (1/24 s), where `t0` is its `currentTime` when filming began; and the page's `paused` reads `false` (`[holds]`:
  the camera's virtual clock already keeps a video's `currentTime` at pace).
- On the same page, what is shown is the film's: a `requestVideoFrameCallback` the page keeps asking for is called on
  every filmed frame, and the `mediaTime` it is given on frame `n` is `t0 + n / 60`, wrapped, within 1/24 s. (Without
  the option it is called on about half the frames, with runs of three or more frames without a call.)
- A video the page paused stays at the `currentTime` it was paused at across 30 filmed frames (`[holds]`).

Acceptance: `tools/hype/camera-film.acceptance.test.ts`

## Task 6. The snapshot: the deployed board as a reader sees it

Model: sonnet
PR: 6, after none

The 2026-12-05 design, section 3; the new design's section 4, "The reader account". A tool the owner runs on their own
machine; a build session runs only its tests, on the fake.

- New `tools/deck/snapshot.ts`, run with `node --experimental-strip-types`:
  `node … tools/deck/snapshot.ts --url https://<project> --key <publishable key> --email <reader address> --threads <id,…> --out <file>`.
  It makes the app's adapter (`createSupabaseApi` from `web/src/data/supabase.ts`, with the instance's
  `settingsFallback`), calls `requestCode(email, null, null)`, reads the code from the terminal, and calls
  `verifyCode`. It stores no token, prints the URL's host before it reads, and never prints the key. If the adapter
  cannot be loaded under Node (an import only Vite resolves), the task stops and names the import; it does not change
  `web/src/`.
- The function under the command is `snapshot`, so the tests pass the fake.
- `package.json`'s `test:engine` gains `"tools/deck/*.test.ts"`.

Boundary: tools/deck/snapshot.ts, engine/ui/data/fake.ts, engine/ui/data/api.ts, instances/divided-world/index.ts

Spec:
- `snapshot(api: KayfaApi, options: { threads: readonly string[]; effectCards: readonly string[] }):
  Promise<DeckSnapshot>`, where `DeckSnapshot` is
  `{ format: 'kayfabb-deck-snapshot/1', at: string, threads: SnapshotThread[] }` (`at` an ISO 8601 time) and a `SnapshotThread` is
  `{ id, thread, pages, profiles, staff }`: `thread` is `api.thread(id)`'s answer; `pages` is `api.threadPage(id,
  { page: p }, null, effectCards)` for every page from 1 to the thread's last; `profiles` is `api.profilePage(c)` for
  each character that authored a post on those pages, keyed by character id; `staff` is `api.staffProfile(s)` for each
  Mod Bot author, keyed by staff key. Each answer is kept as the adapter gave it, nothing added.
- It first calls `api.myCharacters()`. If that holds any character, it rejects with an `Error` whose message is
  `this account holds a character; sign in as a reader who holds none`, and makes no other read.
- A thread id for which `api.thread` answers `null` rejects with an `Error` naming that id.
- On a fake seeded with a thread of two pages and three authors, and signed in as a player with no character, the
  result's thread, pages and profiles equal the fake's own answers to the same calls.

Acceptance: `tools/deck/snapshot.acceptance.test.ts`

**The owner's step, O1, after PR 6 merges.** On their own machine, signed in as a reader account with no character on
an inbox of its own (the design's section 4), the owner runs the snapshot on the threads they choose and commits the
file as `instances/divided-world/ui/deck/world.json`, or hands it to a session to commit. Until then the stage and the
run sheet work from `world.sample.json` (Task 7).

## Task 7. The deck's stage and its world

Model: sonnet
PR: 7, after 4

Read `instances/divided-world/ui/hype/Stage.board.stories.tsx` and `stage-world.ts` whole first; the deck's stage is
built the same way.

- New `instances/divided-world/ui/deck/deck-world.ts`: `seedDeck`.
- New `instances/divided-world/ui/deck/world.sample.json`: a snapshot in Task 6's format, written by hand, with two
  threads, five made-up authors and one play.
- New `instances/divided-world/ui/deck/Deck.board.stories.tsx`: the stage. Its address takes `look=<theme key>`, plus
  `mode=light|dark` for `house`; `as=<a FILM_CAST key>`, the seat; `view=thread:<id>` or `view=end`; and
  `world=snapshot`, which reads `world.json` (the sample is read otherwise, and always when `world.json` is absent). The
  stage says which it read in a `data-deck-world` attribute (`sample` or `snapshot`). Tips are off, motion is full
  (Smooth), smoke is full, game sound is on (`stageSound`), and sound captions are hidden. It hands the fake to the page
  as `window.__kbDeck`, with the hype stage's verbs and `look(key, mode?)`, `label(cardKey)` and `unlabel()` (Task 8).
- **Full definition.** As the stage mounts it calls `allowSoftwareMotion(true)`, `allowSoftware(true)` and
  `forceFogLevel(0)`, and as it unmounts it turns all three back (`false`, `false`, `null`).
- The story passes the checks the hype stage passes: `tools/check-story-picks.mjs` and the board stories'
  accessibility sweep, inside its 30 s, on the sample.

Boundary: instances/divided-world/ui/deck/deck-world.ts, instances/divided-world/ui/deck/world.sample.json, instances/divided-world/ui/deck/Deck.board.stories.tsx, instances/divided-world/ui/hype/stage-world.ts, instances/divided-world/index.ts, engine/ui/data/fake.ts, engine/ui/glass/haze-motion.ts, instances/divided-world/ui/steel-chair/solid.ts, instances/divided-world/ui/hot-box/ladder.ts

Spec:
- `seedDeck(fake: Fake, snapshot: DeckSnapshot): DeckWorld`, where `DeckWorld` holds `threads` (the snapshot's thread
  ids as seeded), `seats` (each `FILM_CAST` key to `{ account, character }`, its seeded player's account and its
  character's id), `others` (the account of the one stand-in player who holds every snapshot character) and `plays`
  (each snapshot play as `{ post, caster, card, config, seed, id }`, kept as data and not landed).
- Seeding `world.sample.json` gives a fake whose `thread` and `threadPage` answers hold its two threads and every post
  of them, with their authors, dates and words.
- Every snapshot character is a character of one player that is no seat's player; no seat is a snapshot character:
  signed in as `others` (`fake.signInAs`), `myCharacters` holds every snapshot character and no seat; signed in as a
  seat's `account`, it holds that seat's character and no snapshot character.
- No snapshot character has a class a reader's view shows: `profilePage` of each shows none.
- No play of the snapshot is on a post when seeding ends: `threadPage` with every card key shows none of them.
- The file's named story export `Stage`, rendered, sets `softwareMotionAllowed()` to `true`, `softwareAllowed()` to
  `true` and `forcedFogLevel()` to `0`, and once unmounted they read `false`, `false` and `null`.
- The rendered stage's root element carries `data-deck-world="sample"` when not asked for the snapshot.

Acceptance: `instances/divided-world/ui/deck/deck-world.acceptance.test.tsx`

## Task 8. The label and the end card

Model: sonnet
PR: 8, after 7

- New `instances/divided-world/ui/deck/Label.tsx` and `label.css`: design C of `labels.html`, with its sizes, timings
  and easings as written there. The alignment colors are the glass's: Salty `--kb-glass-salty`, Sweet
  `--kb-glass-sweet`; Pepperoni has no glass color, so it is the board's `--kb-pepperoni`, and the header comment says
  so. It sits bottom left, its foot 16 px above the HUD's top edge, read from the HUD's box at mount.
- The end card, `view=end`: the glass's air, moving (Task 4's switch is on), with the title lockup as the glass draws it,
  reading "Divided World", and its fact strip reading "dw.gripe". No other words.

Boundary: instances/divided-world/ui/deck/Label.tsx, instances/divided-world/index.ts

Spec:
- `Label({ card, phase }: { card: string; phase: 'in' | 'out' })`.
- For `whoops`, `autocorrect` and `feelin-fab`, the label shows the card's name and a line reading
  `<alignment> · <rarity>` (the rules' `alignment` and `rarity` values, in any letter case), both as the instance's
  card rules give them (`instance.cards` of `instances/divided-world/index.ts`), not from text written in the label.
- The label's root is `aria-hidden="true"` and has `pointer-events: none` in its inline style.
- `phase: 'out'` marks the root `data-phase="out"`, and `phase: 'in'` marks it `data-phase="in"`.
- A key with no card rules throws, naming the key.

Acceptance: `instances/divided-world/ui/deck/Label.acceptance.test.tsx`, and by eye: the owner looks at the label in
and out over a post in each of the seven looks, and at the end card

## Task 9. The run sheet, as data

Model: sonnet
PR: 9, after 7

- New `instances/divided-world/ui/deck/run-sheet.json`: the 2026-12-05 design's section 4 as the new design's section 3
  amends it, one entry per segment in order:
  `{ id, card, look, mode?, play: boolean, seat, examples: [...], posts: [{ post, real: boolean, author? }], beats: string }`,
  then `{ id: 'pile-up', cards: [...], alternates: [{ card, replaces }] }` and `{ id: 'end' }`. Posts are picked from
  `world.json` once O1 is done, from the sample until then; a post the snapshot cannot supply is written for the deck by
  a seat and marked `real: false`. The author's beats (Autocorrect's peel, You Were Saying?'s erase, Present For You's
  unwrap) are on a seat's own post.

Boundary: instances/divided-world/ui/deck/run-sheet.json, instances/divided-world/index.ts, instances/divided-world/ui/index.ts, instances/divided-world/ui/hype/stage-world.ts

Spec:
- **The roster.** The `card`s of the segments are exactly every card of `instance.cards` (`instances/divided-world/index.ts`) whose rules set
  `drawsEffect`, plus `glitter-bomb` and `feelin-glam`, each once, read from the rules and not from a list in the test.
  A card missing or doubled fails naming the card.
- **The looks.** `look` is a key of `instanceUi.themes` (`instances/divided-world/ui/index.ts`) (`house`, `blue-steel`, `midnight`, `hot-rod`, `fan-site`,
  `minimal-green`), with `mode` (`light` or `dark`) on `house` and only there. Counting `house` light and `house` dark
  as two, each of the seven looks has 3 or 4 segments, and no two segments in a row share a look.
- **The plays.** The segments with `play: true` are exactly `whoops`, `autocorrect`, `hot-box`, `this`,
  `time-machine`, `laugh-track`, `stick-around` and `its-curtains`.
- **The seats.** Every `seat` is a `FILM_CAST` key, and every post marked `real: false` has an `author` that is a
  `FILM_CAST` key.
- **The pile-up.** Its `cards` are exactly `feelin-fab`, `autocorrect`, `graffiti`, `whoops`, `its-curtains`,
  `tune-it-out` and `below-the-fold`, in that order: seven, no more than `instance.settings.postEffects`. Its one alternate is
  `{ card: 'adflock', replaces: 'tune-it-out' }`. (The owner's answers of 2026-12-22, amendment 01 of the pack: to
  #2301, Hot Box leaves the pile-up, which it had been the eighth card of, since its smoke rolls back over the later
  clears, and it has its own segment; after watching the take, Steel Chair leaves it, since its hit replays after every
  later card, and Below the Fold joins it, landing last, so it is no longer an alternate; after watching it again,
  Autocorrect lands second, on the foil and under the wall, so its strip is seen: "Let's go Fab -> Autocorrect ->
  Graffiti -> whoops".)
- **AdFlock.** The `adflock` segment's `examples` include `wiggler`.
- The last two entries are the pile-up and `{ id: 'end' }`, and they hold no fields beyond those named.

Acceptance: `instances/divided-world/ui/deck/run-sheet.acceptance.test.tsx`

## Task 10. The deck's camera, the shooter, and the full-definition proof

Model: sonnet
PR: 10, after 3, 5, 8, 9

- New `tools/deck/stage.mjs`, `openDeck({ look, mode, as, view, seed, world })`: opens the camera on the deck's story
  with `init: [seededScript(seed)]`, `score: true`, `pointer: 'mouse'` and `videos: 'film'`, and waits for the stage.
- New `tools/deck/shoot.mjs --segment <id> | --all [--still]`: reads the run sheet, runs each segment's module
  `tools/deck/segments/<id>.mjs`, and writes `.runs/deck/<id>.mp4` (no audio), `.runs/deck/<id>.wav` (the rendered
  score) and `.runs/deck/<id>.json` (its frame count, its length, and for the pile-up the alternates used). The seed is
  the segment's id.
- **The proof take**, `tools/deck/segments/proof.mjs`, not on the run sheet: in `house` dark, a reader's seat, the
  pointer glides across a pane and the HUD for 4 s while the haze moves behind them, then a Steel Chair lands on a post
  and a Hot Box smokes it. The take asserts, before filming past each: the haze's status is `ready`; the glass's light
  is written on the pane under the pointer; the chair draws as a solid (`softwareAllowed` and the solid's canvas
  present); the fog's level is 0. Its stills at 0 s, 2 s and 4 s show the haze at three different frames. Tune It Out's
  clip sound, if Task 3 could not place it, is proved here with the video clock.
- **Tests first:** `tools/deck/shoot.test.mjs`: `shoot.mjs` refuses a segment id the run sheet does not hold, naming
  it; and a segment module that does not export `take` is refused, naming the file.

Acceptance: by eye: the owner watches the proof take and sees the haze moving behind the page and in the HUD's panes,
the light following the pointer on the glass, the chair as a solid and the smoke at its finest

## Task 11. Takes: segments 1 to 6

Model: sonnet
PR: 11, after 10

A segment's module, `export async function take(deck)`:
- **The order of a take.** It marks the score and starts the film on its first frame. The label goes in on the first
  landing's hit and is gone at least 0.5 s before the last frame.
- **Every play lands.** Every play arrives live, so its landing draws and its sting sounds; none is seeded as already
  landed. A play-form segment plays its card through the hand and the play form as its seat, the form cut to about 1.5 s
  by holding the film only across the form's last choice, then the landing in full, then a change of seat to a reader.
- **The input.** Every pointer move is `glide` or `buzz` from `tools/hype/pointer.mjs`. Scrubs are `buzz` over the
  covered box with energy that rises and then tires, as a hand does. Typing is spaced keys at a varied pace.
- **The beats are checked.** It asserts each beat on the page before filming past it, as
  `tools/hype/shot-commentary-2.mjs`'s `assert` does ("the ink covers the post", "the static is gone").
- **The examples.** It shows every example the sheet names. A real play is landed again with its own caster, config,
  seed and id.
- Where the engine refuses a beat the sheet asks for (a card that will not stack, a reader's way out that is not
  there), the task stops and names it; it does not change the sheet's beat.
- **Kick Me's own post** (#2244; the owner's answer, 2026-12-22, relayed by the coordinating session: "yes" to the proposal). Kick Me is a
  Gimmick on the player's own post, so segment 02's seat writes a post of its own (`kick-me-own-1`, `real: false`, by `roboto`) and tapes
  the sign on it; other seats boo and groan it, which splotches the sign. A boot print is a Salty cast the sign hands back (`refunds`),
  so three Salty casts on it leave the three prints (the build's correction of its own wording, put to the owner on #2220). The real post stays in the segment as the thread around it.
- Tests first: `tools/deck/segments.test.mjs` holds that each of the task's segments' modules exists, exports `take`,
  and names only posts of its run-sheet entry. Tasks 12 to 15 add their segments to it.

Acceptance: by eye: the owner looks at each take's three stills and watches the takes of segments 1 to 6

## Task 12. Takes: segments 7 to 12

Model: sonnet
PR: 12, after 10

As Task 11, for segments 7 to 12.

Acceptance: by eye: the owner looks at each take's three stills and watches the takes of segments 7 to 12

## Task 13. Takes: segments 13 to 18

Model: sonnet
PR: 13, after 10

As Task 11, for segments 13 to 18. AdFlock (segment 15) plays the Wiggler until he gets mad, after the flock's beats.

Acceptance: by eye: the owner looks at each take's three stills and watches the takes of segments 13 to 18

## Task 14. Takes: segments 19 to 24

Model: sonnet
PR: 14, after 10

As Task 11, for segments 19 to 24.

Acceptance: by eye: the owner looks at each take's three stills and watches the takes of segments 19 to 24

## Task 15. The pile-up and the end card's take

Model: sonnet
PR: 15, after 10

- `tools/deck/segments/pile-up.mjs`: lands the seven cards on one post, one after another, each with its landing, in
  the sheet's order. The post is the owner's choice: Hotel Mario's opening of "Finally, no more fangames!", with
  Snuckles's answer under it, both wearing the Front Door's own pictures; the take writes the thread before the film,
  and no debut band shows in it. Autocorrect's tape turns "fangame" into "spaghetti". The take asserts each layer as it lands in the order the effect bands draw it. Below the Fold lands
  last and slams the pile shut into its bar, which holds for a beat (about 1.3 s) before the reader reopens it. The
  reader then clears the rest: Tune It Out's dials, It's Curtains' press, Whoops!'s scrub, Graffiti's scrub, then
  Autocorrect's peek; Feelin' Fab gives a reader no way out and is left shining at the end. Autocorrect lands second,
  on the foil, its strip held there for a beat (1.3 s) before the wall goes up, and its correction is one constant in
  the take, to change when the post does. Each cast is seen by another player in their own look: the take cuts to the
  next of the sheet's seven looks, in their order of first appearance, before each card is played, cast 1 in the first
  and cast 7 in the seventh, and signs in that cast's own player: seven players, each with a character, Aura and a
  hand on the HUD. The clean-up is one more player, who cast nothing, in one look, house dark, signed in before the
  fold is reopened and to the end; no clear changes the look or the player. Autocorrect's strips are held to their
  boxes on the foil when the curtain has opened and just before the peek: each the same size, covering its word. Graffiti's wall is the owner's Super Mario Sunshine M (the stencil pack's `sunshine`) sprayed red in
  the middle, with four scribbles around it by different hands, their points written out by hand, the first line
  of words left clear; the scrubbing hand reaches the M last. Whoops!'s ink is a purple the wall has no line in. Tune It Out's wrong channels are only the
  owner's Hotel Mario clips: the take seeds the screens' dice (`stage.chance`) with one whose deal is those, and asserts
  it, and the game's pool is not changed. The scrubs are kept short, by a faster, wider hand rather than a cut (a cut
  skips the page's time while the score keeps its own, so the sound after it would drift), and by a hand that goes after
  the last flecks where they are thickest rather than sweeping rows over a wall already clean: the take runs about 56.6 s,
  Whoops!'s scrub 14.3 s and Graffiti's 9.2 s. No label. If the engine refuses Tune It Out, AdFlock replaces it, and the
  take's JSON says so.
- Owner's answers (2026-12-22, PR #2216): to #2301, Hot Box leaves the pile-up, whose smoke rolled back over the later
  clears and hid them; to #2300, Graffiti's scrub is a clear, the engine's own way out for a reader. The end card is
  approved as filmed. After watching the take: Steel Chair leaves it (its hit replays after every later card); Below
  the Fold lands last, "a bunch of effects capped off by slamming it shut", and the clean-up starts by reopening it,
  with one look change on each clear and none on a landing; Tune It Out shows only the owner's Hotel Mario clips; and
  the wall is "just an M where it is, and a couple scribbles here and there", haphazard rather than like the card's art.
  After watching it again: "Pileup: autocorrect is also not too visible with where it occurs on the stack. Let's go Fab
  -> Autocorrect -> Graffiti -> whoops. Also, switching between themes as different users doing casts works, but
  switching between themes for the cleanup doesn't make as much sense. Seems the cleanup should be all one theme". So
  the cards land Feelin' Fab, Autocorrect, Graffiti, Whoops!, It's Curtains, Tune It Out, Below the Fold; the look
  changes on each cast; and the clean-up is all house dark.
- `tools/deck/segments/end.mjs`: `view=end`, held 4 s, the haze moving.

Acceptance: by eye: the owner watches the pile-up and the end card

## Task 16. The edit

Model: sonnet
PR: 16, after 9

- New `tools/deck/edit.mjs`: `node tools/deck/edit.mjs [--length] [--music <file>] [--out <file>]`. It joins the takes
  in the sheet's order with hard cuts, picture and sound. With `--music` it lays the track from 0, fades it in over
  0.5 s and out over the end card, and dips it 8 dB with `duckExpression` (from `tools/hype/edit-commentary.mjs`) over
  the spans where the game's sound is above −50 dBFS (ffmpeg's `silencedetect`, inverted). It levels the mix with
  two-pass `loudnorm` to −14 LUFS integrated and −1 dBTP, and writes 1920 by 1080, 60 fps, H.264 and AAC at 48 kHz, to
  `.runs/deck/effects-deck.mp4` by default. `--length` prints the deck's length and stops. Without `--music` it makes
  the deck with the game's sound alone.
- New `tools/deck/edit-plan.mjs`, pure.

Boundary: tools/deck/edit-plan.mjs

Spec:
- `timeline(sheet, takes)`: `sheet` is the run sheet's entries; `takes` maps a segment id to `{ frames, fps }`. Returns
  `[{ id, start, length }]` in the sheet's order, `length = frames / fps`, each `start` the sum of the lengths before
  it. A segment of the sheet with no take throws, naming the id.
- `duckSpans(silences, length)`: `silences` is `[{ start, end }]`, ordered, within `[0, length]`. Returns the sounding
  spans between and around them, `[{ start, end }]`, ordered: a silence from 0 leaves no span before it, a silence to
  `length` leaves none after it, and no silence at all gives `[{ start: 0, end: length }]`. Spans of zero length are
  left out.
- `formatLength(seconds)`: `m:ss.ff`, hundredths rounded (`221.15` gives `3:41.15`).
- `shortfall(music, deck)`: `null` when `music >= deck`; otherwise the message
  `the track is ${formatLength(music)} and the deck is ${formatLength(deck)}: ${(deck - music).toFixed(2)} s short`
  (`shortfall(182.4, 221.15)` is `the track is 3:02.40 and the deck is 3:41.15: 38.75 s short`).

Acceptance: `tools/deck/edit-plan.acceptance.test.ts`

## Task 17. The film

Model: inline
PR: 17, after 11, 12, 13, 14, 15, 16

After O1:
1. Film every take (`node tools/deck/shoot.mjs --all`) and check each take's stills against its beats.
2. Print the length (`node tools/deck/edit.mjs --length`) and report it to the owner, who chooses the track.
3. The owner either hands the track to the session, which keeps it under `.runs/` and never commits it, runs the edit
   and sends the film to the owner; or runs the shoot and the edit on their own machine.
4. The PR commits the film's record, `docs/research/2026-12-21-effects-deck/film.md`: the deck's length, each take's
   length and seed, the alternates used if any, and each take's three stills beside it. Nothing is published by a
   session.

Acceptance: by eye: the owner watches the cut

## Review focus

- **The switch reaching a player.** `allowSoftwareMotion` must be called only by the deck's story and tests. Check that
  no app path, no other story and no instance module calls it, and that the stage turns it off on unmount, so a story
  drawn after it in Storybook is not left at full definition.
- **The video clock's honesty.** A held element reports `paused` as the page asked. Check that nothing else the page
  reads (`ended`, `played`, `readyState`, a `timeupdate`) contradicts the stepped picture in a way a card's code acts on:
  Tune It Out's lock reads its clips' times.
- **The score across a stepped video.** A media element's `play` is held by the video clock and seen by the score.
  Check that the score logs the page's asked `play` and `pause` with the stepped `currentTime`, so the channel sound
  lines up with the picture.
- **A mask in a real post.** The snapshot is what a reader with no character reads. Check that nothing the deck adds
  around a real post reads anything else: the seat's HUD, a real play replayed by its real caster, Whodunnit?'s
  stand-in, a profile's fields.
- **A real play replayed.** A Mod Bot's play landed again on the fake must draw as it did on the instance: the same
  config, seed and id. Check that `seedDeck` keeps the id a card's drawing derives from (Steel Chair's object, Hot Box's
  smoke, Fab's starbursts).
- **The score's completeness.** A sound the page made that the score did not keep is silence, with no error. Check that
  the recording context throws on every surface the mixer could reach that it does not record, `loopStart` and
  `loopEnd` included.
- **The score's clock across a freeze.** Check that the score's zero is set after `freeze()` aligns the clocks, so the
  first frame's sound is not shifted by the alignment step.
- **Seeded randomness and the engine's own seeds.** Replacing `Math.random` and `crypto` must not change a draw the
  server makes (Whoops!'s splat, Laugh Track's takes) or a seed in a play's config. Check that only the page-side draws
  move.
- **The landing in every take.** Every play must arrive live. Check that no take seeds a play as already landed, and
  that a stacked play's landing waits on the one before it as the engine's queue says.
- **The label over the HUD.** The label's foot is read from the HUD's box. Check it in each look, House light and dark
  both, since the HUD's height can differ with a look's fonts.
- **What full definition costs a take.** A software renderer at 2880 by 1620 is slow. Check each take's wall time in its
  PR, and that `--segment` refilms one take without the others.
