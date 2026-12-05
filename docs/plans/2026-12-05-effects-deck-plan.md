# The Effects Deck: plan

Record, written 2026-12-05. The plan for `docs/plans/2026-12-05-effects-deck-design.md`; read that first, whole. A build
session carries it out. It builds the tools, the stage and the takes, and an edit that can be run on any machine. It
publishes nothing, reads no deployed instance, and holds no music.

**What exists.** `tools/hype/` is the commentary video's film kit, on main and tested by `tools/test-hype.mjs`:
- `camera.mjs`: `openCamera`, the frame-exact camera on a virtual clock; `openFilm`, the ffmpeg writer.
- `pointer.mjs`: `seeded`, `glide`, `buzz`.
- `stage.mjs`: `openStage`, `settle`.
- `cutting.mjs`: ffmpeg helpers.
- `edit-commentary.mjs`: `duckExpression`.

`instances/divided-world/ui/hype/` holds the hype stage story and its world (`stage-world.ts`, with `FILM_CAST`). The
label's look is `docs/research/2026-12-05-effects-deck/labels.html`, design C.

**The layers.** Instance content goes in `instances/divided-world/ui/deck/`, and repository tools go in `tools/deck/`.
No task changes `engine/`, `supabase/` or `web/src/`. A task that finds it cannot do its work without such a change
stops and says so; it does not make the change.

**The masks, ways out, scale.** Nothing here reaches the app or a database a build session may not touch. The snapshot
tool (Task 4) runs against the deployed instance only in the owner's hands. Its test runs it against the fake.

**Every task's done** is shown with output: the test's red run and its green one. For a take, it is the take's frame
count, three stills from it (start, the beat, end) under `.runs/deck/stills/`, and the take's rendered score with its
length.

**The PRs.** One PR for Tasks 1 to 3, one for Task 4, one for Tasks 5 to 7, one for each of Tasks 8 to 12, and one for
Task 13. Task 14 waits on the gate (the design, section 6). Each PR leaves `npm run typecheck` and `npm run build:ci`
green.

## Task 1. Seeded takes, and the camera's scripts before the page

Model: sonnet

- `tools/hype/camera.mjs`, `openCamera`: a new option `init: string[]`. It holds scripts given to
  `Page.addScriptToEvaluateOnNewDocument` before `Page.navigate`, so each one runs before any of the page's own.
  Default `[]`; the hype shots are unchanged.
- New `tools/deck/seeded.mjs`: `seededScript(seed: string): string`, the source of a script that replaces
  `Math.random`, `crypto.getRandomValues` and `crypto.randomUUID` with one stream:
  - the stream is mulberry32, seeded by a 32-bit FNV-1a hash of `seed`;
  - `getRandomValues` fills every byte of any integer typed array it is given and returns it;
  - `randomUUID` returns a version 4 UUID built from the stream.
- `tools/test-hype.mjs`: its default glob becomes both `tools/hype/*.test.mjs` and `tools/deck/*.test.mjs`. It passes
  both to `node --test`, and its "no test ran" refusal still holds for each. `tools/test-test-hype.mjs` is unchanged,
  since it passes its own glob.
- **Tests first**, `tools/deck/seeded.test.mjs`, which runs the script's source in `node:vm` against a context with
  its own `Math` and a `crypto` stand-in:
  - the same seed gives the same 1,000 draws from each of the three;
  - two seeds give different first draws;
  - `getRandomValues(new Uint8Array(37))` returns that array with its bytes filled, and not all of them 0;
  - `getRandomValues(new Uint32Array(4))` fills all four;
  - `randomUUID()` matches the version 4 pattern.

  Show it red before `seeded.mjs` exists.

## Task 2. The score: the page's sound written down

Model: sonnet

The design, section 2, "The sound is the game's own". The recording context implements `AudioContextLike` and the node
shapes of `engine/ui/audio/mixer.ts` exactly as the mixer uses them, and nothing more. Read `mixer.ts` whole first.

- New `tools/deck/score.mjs`, `scoreScript(): string`: the source of a script, given to `init`, that sets
  `window.AudioContext` (and `webkitAudioContext`) to a recording context.
  - **The clock.** Its `currentTime` is `performance.now() / 1000` from the page's virtual clock. `state` is `running`
    once resumed, and `resume` and `suspend` resolve at once.
  - **Every call it gets is written down** with its time on the score, as `{ t, op, node?, args }`:
    - nodes: `createGain`, `createBufferSource`, `createMediaElementSource`, `createDynamicsCompressor`,
      `createBiquadFilter`, `createConvolver`, `createBuffer`;
    - `connect` and `disconnect`;
    - every `AudioParam` setter and automation method the mixer's types name;
    - `start`, `stop`, `loop`, `playbackRate`, and a convolver's `buffer`.
  - **A property it does not have throws** when the page reads it, naming it. So a mixer that grows a new node fails
    a take loudly; it never goes silent.
  - **Buffers.** `decodeAudioData` decodes the bytes for real (in an `OfflineAudioContext` of one sample, made in the
    page) so the mixer gets a true `duration`. The score keeps the bytes once, by their SHA-256. `createBuffer` hands
    back channels the page writes into; the score keeps their samples as they stand when a source using that buffer
    starts.
  - **Media elements.** For an element given to `createMediaElementSource`, the score keeps its `currentSrc`, and each
    `play`, `pause`, `seeked` and `volumechange` with the element's own `currentTime` at that moment.
  - `window.__deckScore()` returns the score, and `window.__deckScore.mark()` sets its zero, so a take marks the frame
    its film starts on.
- New `tools/deck/score-plan.mjs`, pure: `planScore(score, { length })` turns a score into the ordered steps of a
  replay, in seconds from the zero. It refuses, naming the event:
  - a node used before it was made;
  - a connection to a node that does not exist;
  - a start on a source with no buffer;
  - an event after `length`.

  It drops events before the zero and keeps a voice's state at the zero: a loop already running, and a gain already
  ramped.
- **Tests first**, `tools/deck/score-plan.test.mjs`, on scores written by hand:
  - a gain ramp and a buffer started at 1.5 s plan to those steps at 1.5 s;
  - an event at 0.2 s with the zero at 0.5 s is dropped, and a loop started at 0.2 s is carried in already running;
  - each refusal fires with the event's index and op.

  Show them red first.

## Task 3. The score played back, proved on two takes

Model: sonnet

- New `tools/deck/render-score.mjs`, `renderScore(score, { length, out })`. It opens the headless shell (`findHeadlessShell`
  from `tools/hype/camera.mjs`) on `about:blank` and plays `planScore`'s steps into an `OfflineAudioContext` of 2
  channels at 48,000 Hz and `length` seconds. It writes the result to `out` as a 16-bit WAV.
  - A media element's sound is its clip's audio track, decoded with `decodeAudioData`, started at each `play` at the
    element's logged `currentTime`, and stopped at each `pause`.
  - It throws, naming the clip, if the clip's file cannot be read.
- `openCamera` gains `score: true`, which adds `scoreScript()` to `init` and returns `cam.score()`, pulling
  `window.__deckScore()`. A shot calls `cam.markScore()` on the frame its film starts on.
- **The proof, test first**, `tools/deck/score.test.mjs`, an integration test on the real camera with no story
  server. A `data:` page makes a context, fills a 0.1 s buffer with a 1 kHz tone, and starts it at the page's 1.0 s
  through a gain ramped from 0 to 0.5 over 0.05 s. The camera films 2 s with the score, and the score is rendered.
  - The WAV's first sample above −40 dBFS is at 1.000 s ± 1 ms, and its peak is 0.5 ± 0.02.
  - **Poison:** the same page with the score's clock read from `Date.now()` in place of `performance.now()` must miss
    the 1 ms window. Show that red run, then restore the clock.
  - If the headless shell is not on the machine CI runs on, the task stops and asks the owner. It does not skip the
    test.
- **Two proof takes.** In `.runs/deck/proof/`:
  - Whoops! scrubbed, on the hype stage (`tools/hype/shot-scrub.mjs`'s post and pointer);
  - Tune It Out with both dials turned to the lock, on its board story.

  Each is filmed with the score, rendered, and muxed with ffmpeg. The task's done shows the frames, the WAV, and one
  still from each with the score's events at that moment listed beside it. If Tune It Out's clip sound cannot be
  placed from the logged `currentTime` (a clip under the virtual clock that does not play at its own pace), the task
  stops and says so.

## Task 4. The snapshot: the deployed board as a reader sees it

Model: sonnet

The design, section 3. A tool the owner runs on their own machine; a build session runs only its test, on the fake.

- New `tools/deck/snapshot.ts`, run with `node --experimental-strip-types`. Usage:
  `node … tools/deck/snapshot.ts --url https://<project> --key <publishable key> --email <reader address> --threads <id,…> --out <file>`.
  - **Sign-in.** It makes the app's own adapter (`createSupabaseApi` from `web/src/data/supabase.ts`, with the
    instance's `settingsFallback`), calls `requestCode(email, null, null)`, reads the code from the terminal, and
    calls `verifyCode`. It stores no token.
  - **It refuses a reader with a character.** It calls `myCharacters()` and stops with "this account holds a
    character; sign in as a reader who holds none" before any other read.
  - **It reads only what the screens read.** For each thread named: `thread`, `threadPage` for each page (with every
    card key that draws on a post as `effectCards`), and the `profilePage` of each author (and `staffProfile` for a Mod Bot author). It writes these to
    `--out` as one JSON file, `{ format: 'kayfabb-deck-snapshot/1', at, threads: [...] }`. The file holds each
    answer as the adapter gave it, with nothing added.
  - **It says which instance it reads** before it reads (the URL's host) and never prints the key.
  - The function under the command is `snapshot(api: KayfaApi, { threads, code })`, so the test can pass the fake.
- If the adapter cannot be loaded under Node (an import it makes that only Vite resolves), the task stops and names
  the import. It does not change `web/src/`.
- `package.json`'s `test:engine` gains `"tools/deck/*.test.ts"`.
- **Tests first**, `tools/deck/snapshot.test.ts`, on `createFake`:
  - A reader with no character gets a file whose threads, pages and profiles equal the fake's own answers to the same
    calls.
  - **Poison:** the same reader given one character is refused with the message above, and nothing is written. Show
    it red: write the test before the refusal exists.
  - A thread that does not exist is named in a refusal, and nothing is written.

**The owner's step, O1, after this task merges.** On their machine, with a reader account that holds no character, the
owner runs the snapshot on the threads they choose and commits the file as
`instances/divided-world/ui/deck/world.json`, or hands it to a session to commit. Until then, Tasks 5 and 7 work from
a small snapshot written by hand (`world.sample.json`, Task 5).

## Task 5. The deck's stage and its world

Model: sonnet

Read `instances/divided-world/ui/hype/Stage.board.stories.tsx` and `stage-world.ts` whole first; the deck's stage is
built the same way.

- New `instances/divided-world/ui/deck/deck-world.ts`: `seedDeck(fake, snapshot)`. It seeds the fake from a snapshot
  file:
  - every real character is made as a character of one stand-in player, `deck-others`, with no class set;
  - every post is made with its author, date, words and reaction tallies;
  - every play is kept as data (`snapshot.plays`) for a take to land again live, and not seeded as landed;
  - the film's cast (`FILM_CAST`) is seeded as the seats: players of their own, with their classes.
- New `instances/divided-world/ui/deck/world.sample.json`: a small snapshot in the snapshot's format, written by hand,
  with two threads, five made-up authors and one play. The stage reads `world.json` when it exists and this
  otherwise, and says which in a `data-deck-world` attribute on the stage.
- New `instances/divided-world/ui/deck/Deck.board.stories.tsx`: the stage. Its address takes:
  - `look=<theme key>`, plus `mode=light|dark` for House;
  - `as=<a film character>`: the seat;
  - `view=thread:<id>`, `view=end`.

  Tips are off, motion is full, game sound is on (`stageSound`), and sound captions are hidden. It hands the fake to
  the page as `window.__kbDeck` with the hype stage's verbs. Two are added: `look(key, mode?)` to change the look in
  place, and `label(cardKey)` / `unlabel()` (Task 6).
- **Tests first**, `instances/divided-world/ui/deck/Deck.test.tsx`:
  - seeding the sample gives its threads and posts;
  - no seat is a character of the snapshot, and no snapshot character belongs to a seat's player;
  - no snapshot character has a class a reader's view could show;
  - each of the seven looks dresses the stage.
- The story passes the story checks the hype stage passes: `tools/check-story-picks.mjs` and the accessibility sweeps
  of the board stories.

## Task 6. The label and the end card

Model: sonnet

- New `instances/divided-world/ui/deck/Label.tsx` and `label.css`: design C of `labels.html`, with its sizes,
  timings and easings as written there.
  - Props: `card: string` (a key) and `phase: 'in' | 'out'`.
  - It reads the name, alignment and rarity from the card's rules (`cardOf`) and the mark from the card's UI entry.
  - The alignment colors are the glass's: Salty `--kb-glass-salty`, Sweet `--kb-glass-sweet`. Pepperoni has no glass
    color, so the label uses the board's `--kb-pepperoni`, and the plan records it.
  - It sits bottom left, its foot 16 px above the HUD's top edge, read from the HUD's box at mount, with
    `pointer-events: none`.
- The end card, `view=end`: the glass's air (the field the glass draws) with the title lockup as step 2a draws it
  (`docs/plans/2026-12-03-glass-look-plan.md`, its title lockup task), reading "Divided World", and the lockup's fact
  strip reading "dw.gripe". No other words. If the lockup is not yet on main, the view draws the air and the two
  lines in the lockup's type roles, and Task 14 checks it again.
- **Tests first**, `Label.test.tsx`:
  - for Whoops!, Autocorrect and Feelin' Fab, the label shows the name and the "alignment · rarity" line from the
    rules, not from a string written in the label;
  - the label is `aria-hidden` and takes no pointer;
  - `phase: 'out'` sets the out animation.

## Task 7. The run sheet, as data

Model: sonnet

- New `instances/divided-world/ui/deck/run-sheet.json`: the design's section 4, one entry per segment, in order:
  `{ id, card, look, mode?, play: boolean, seat, examples: [...], posts: [{ post, real: boolean }], beats: string }`,
  then the pile-up `{ id: 'pile-up', cards: [...], alternates: ['below-the-fold', 'adflock'] }` and
  `{ id: 'end' }`.
  - Posts are picked from the committed snapshot (`world.json`), or from the sample until O1. A post the snapshot
    cannot supply is written for the deck by a seat character and marked `real: false`.
  - The author's beats (Autocorrect's peel, You Were Saying?'s erase, Present For You's unwrap) are always on a seat's
    own post.
- **Tests first**, `run-sheet.test.ts`:
  - **The roster.** The cards of the segments are exactly every card whose rules set `drawsEffect`, plus
    `glitter-bomb` and `feelin-glam`, each once. A card missing or doubled fails by name.
  - **The looks.** Each of the seven looks has 3 or 4 segments, and no two segments in a row share a look.
  - **The plays.** The segments with `play: true` are exactly the eight the design names.
  - **The seats.** Every `seat` is a `FILM_CAST` name, and every post marked `real: false` is a seat's.
  - **The pile-up.** It holds 8 cards, within `postEffects`.
  - **Poison:** a copy of the sheet with Kick Me removed fails the roster by name. A copy with two House light
    segments in a row fails the looks. Show both red.

## Tasks 8 to 11. The takes, a quarter of the sheet each

Model: sonnet (each)

Task 8 is segments 1 to 6, Task 9 is 7 to 12, Task 10 is 13 to 18, and Task 11 is 19 to 24.

- New `tools/deck/stage.mjs`: `openDeck({ look, mode, as, view, seed })` opens the camera on the deck's story with
  `init: [seededScript(seed), scoreScript()]` and `score: true`. Built in Task 8; the others use it.
- New `tools/deck/shoot.mjs --segment <id> | --all [--still]`: it reads the run sheet, runs each segment's module
  `tools/deck/segments/<id>.mjs`, and writes `.runs/deck/<id>.mp4` (no audio), `.runs/deck/<id>.wav` (the rendered
  score) and `.runs/deck/<id>.json` (its frame count and length). The seed is the segment's id.
- A segment's module, `export async function take(deck)`:
  - **The order of a take.** It marks the score and starts the film on its first frame, puts the label in on that
    frame, and takes it out so that it is gone at least 0.5 s before the last frame.
  - **The play.** A play-form segment plays its card through the hand and the play form as its seat, cut to about
    1.5 s by holding the film only across the form's last choice and the landing, then changes seat to a reader.
  - **The input.** Every pointer move is `glide` or `buzz` from `tools/hype/pointer.mjs`. Scrubs are `buzz` over the
    covered box with energy that rises and then tires, as a hand does. Typing is spaced keys at a varied pace.
  - **The beats are checked.** It asserts each beat on the page before filming past it, as
    `tools/hype/shot-commentary-2.mjs`'s `assert` does: for example, "the ink covers the post", "the static is gone".
  - **The examples.** It shows every example the sheet names. A real play is landed again with its own caster,
    config, seed and id.
- **Tests first,** per task: a test that each of its segments' modules exists, exports `take`, and names only posts
  of the run sheet's entry. The takes themselves are proved by output (frames, stills, the score) as above.
- Where the engine refuses a beat the sheet asks for (a card that will not stack, or a reader's way out that is not
  there), the task stops and names it. It does not change the sheet's beat to something else.

## Task 12. The pile-up and the end card's take

Model: sonnet

- `tools/deck/segments/pile-up.mjs`: lands the eight cards on one post, and the reader clears them:
  - first the covers in `rowOrder`'s order from outermost (Tune It Out's dials, It's Curtains' press, Hot Box's wave);
  - then Whoops!'s scrub;
  - then Autocorrect's peek.

  The look changes in place (`look(key)`) on the frame each layer clears, through all seven in the sheet's order of
  first appearance. There is no label. If the engine refuses one of the eight together, it uses the sheet's
  alternates in order and says so in the take's JSON.
- `tools/deck/segments/end.mjs`: `view=end`, held 4 s.

## Task 13. The edit

Model: sonnet

- New `tools/deck/edit.mjs`: `node tools/deck/edit.mjs [--length] [--music <file>] [--out <file>]`.
  - **The picture.** It joins the takes in the sheet's order with hard cuts.
  - **The game's sound.** It joins each take's WAV the same way.
  - **The bed.** With `--music`, it lays the track from 0, fades it in over 0.5 s, and fades it out over the end
    card. It dips the track by 8 dB with `duckExpression` (imported from `tools/hype/edit-commentary.mjs`) over the
    spans where the game sound is above −50 dBFS (ffmpeg's `silencedetect`, inverted).
  - **The level.** It levels the mix with two-pass `loudnorm` to −14 LUFS integrated and −1 dBTP.
  - **The file.** 1920 by 1080, 60 fps, H.264 and AAC at 48 kHz, to `.runs/deck/effects-deck.mp4` by default.
  - **The length.** `--length` prints the deck's length as `m:ss.ff` from the takes' JSON and stops; the owner
    chooses the track from it.
  - **A short track.** With a track shorter than the deck, it refuses: "the track is 3:02.40 and the deck is 3:41.15:
    39.75 s short". Without `--music`, it makes the deck with the game's sound alone.
- New `tools/deck/edit-plan.mjs`, pure:
  - `timeline(sheet, takes)`: each segment's start and length;
  - `duckSpans(silences, length)`: the sounding spans;
  - `shortfall(music, deck)`.
- **Tests first**, `tools/deck/edit-plan.test.mjs`:
  - a timeline over three made-up takes;
  - silences turned into spans, at the edges too;
  - the refusal's message, to the hundredth.

  Show them red first.

## Task 14. The film

Model: inline

After the gate (the design, section 6) and O1:
1. Film every take (`node tools/deck/shoot.mjs --all`) and check each take's stills against its beats.
2. Print the length.
3. The owner chooses the track and runs the edit on their machine, where the track is.

A session reports the length and the stills. The owner watches the cut. Nothing is published by a session.

## Review focus

- **A mask in a real post.** The snapshot is what a reader with no character reads. Check that nothing the deck adds
  around a real post reads anything else: the seat's HUD, a real play replayed by its real caster, Whodunnit?'s
  stand-in, a profile's fields.
- **A real play replayed.** A Mod Bot's play landed again on the fake must draw as it did on the instance: the same
  config, seed and id. Check that `seedDeck` keeps the id a card's drawing derives from (Steel Chair's object, Hot
  Box's smoke, Fab's starbursts).
- **The score's completeness.** A sound the page made that the score did not keep is silence in the deck, with no
  error. Check that the recording context throws on every surface the mixer could reach that it does not record, and
  that the Tune It Out proof's channel clips are heard.
- **The score's clock across a freeze.** The camera aligns the page's frame clock to its virtual clock in `freeze()`.
  Check that the score's zero is set after that alignment, so the first frame's sound is not shifted by the alignment
  step.
- **Seeded randomness and the engine's own seeds.** Replacing `Math.random` and `crypto` must not change a draw the
  server makes (Whoops!'s splat, Laugh Track's takes) or a seed passed in a play's config. Check that only the
  page-side draws move.
- **The roster test drifting.** A card added later that draws on a post must fail the run sheet's test by name. Check
  that the test reads `drawsEffect` from the rules and does not copy a list.
- **The label over the HUD.** The label's foot is read from the HUD's box. Check it in each look, House light and dark
  both, since the HUD's height can differ with a look's fonts.
