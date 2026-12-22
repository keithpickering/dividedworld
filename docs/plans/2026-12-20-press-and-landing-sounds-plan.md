Record, written 2026-12-20.

# A glass link's tap, a board button's click and a post's stamp: plan

Carries out `docs/plans/2026-12-20-press-and-landing-sounds-design.md`. Five PRs from `main`, at 8ab981e9 or later. Its
acceptance pack is `docs/plans/2026-12-20-press-and-landing-sounds-acceptance/`; each PR's build lays its own tasks'
tests as its first commit (`node tools/acceptance.mjs lay docs/plans/2026-12-20-press-and-landing-sounds-acceptance --pr <n>`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. After the last task of a PR run `npm run typecheck` and `npm run build` once, with the tail
in the PR. No database, bucket or connector is touched.

**No flag.** Each PR stands whole. PR 1 is the link's tap, complete. PR 2 is the board button's click, complete. PR 3
adds two files and two slots nothing plays yet. PR 4 adds a pure module nothing calls yet. PR 5 plays the stamp.

**Release order.** No migration and no setting changes shape.

**The layers.** Tasks 1, 3, 5 and 6 are engine (`engine/ui/`). Tasks 2 and 4 are Divided World's
(`instances/divided-world/ui/`), and Task 6 sets the instance's one line. Content reaches the engine through
`InstanceUi.glassSounds.cues` (the link's tap), `InstanceUi.boardSounds.navigate` (the click, unchanged) and the new
`InstanceUi.boardSounds.land` (the stamp), with their files as `InstanceUi.sounds` slots.

**The masks.** Nothing is sent and nothing is a response. A stamp is played from an Act already in the reader's thread,
the same for one's own and another's. **Ways out.** No state is added; a post held for its stamp appears within the
stamp's lead.

**The worlds.** The tap is the glass's; the click and the stamp are the board's.

**PR 1 waits on the owner**: Task 1 amends an earlier pack's laid test.

**How a test hears a sound** with no mock of a repository module: it renders in the test world
(`engine/ui/test-world.tsx`) with a slot for each key its map names, each with a `src` of its own on the `interface`
bus, after `resetSound(deps)` and `setSoundPreference` with Interface sounds on, and a `pointerdown` to unlock it
(`engine/ui/glass/Overlay.pane.acceptance.test.tsx`; `engine/ui/audio/test-sound.ts`). The test's `deps` carry the
`src` through the bytes, the decoded buffer and the source, and a source's `start` is what was heard.

## Task 1. The cue `link`, played by the glass column

Model: sonnet
PR: 1, after none

**Files:** `engine/ui/glass/cues.ts` (`GLASS_CUES` ends `'link'`), `engine/ui/glass/cues.test.ts`,
`engine/ui/glass/cue-recorder.ts` where it lists names, `engine/ui/glass/Page.tsx` (one click listener on the content
column's `main`), `engine/ui/glass/Button.tsx` and `engine/ui/glass/Tabs.tsx` (a link they draw carries
`data-kb-cue=""`), `engine/ui/glass/Page.test.tsx`, `instances/divided-world/ui/cue-groups.ts` (`GROUPS`' Controls
gains `'link'` at its end), the amendment.

Tasks 1 and 2 are one PR because `instances/divided-world/ui/glass-sounds.test.ts` holds every name in `GLASS_CUES` to a
sound in the instance's map.

Boundary: engine/ui/glass/cues.ts, engine/ui/glass/Page.tsx, engine/ui/glass/Link.tsx, engine/ui/glass/Button.tsx, engine/ui/router.tsx, engine/ui/audio/sound.ts, engine/ui/audio/mixer.ts

Spec:

```ts
// engine/ui/glass/cues.ts
export const GLASS_CUES: readonly [...the twenty-eight names on main, in their order, 'link'];
// engine/ui/glass/Page.tsx: the glass page shell, as on main; its content column plays `link` as below.
// engine/ui/glass/Link.tsx, engine/ui/glass/Button.tsx, engine/ui/router.tsx, engine/ui/audio/: as on main.
```

**The listener.** `Page` adds an `onClick` to its `main` (`kb-glass-content`). On a click it finds the nearest `<a>`
from the event's target, inside `main`. It plays `useCue()('link')` when all of these hold, and nothing otherwise:

- there is such an `<a>`, and it has an `href`;
- the `href` resolves to the window's own origin;
- `plainClick(e)` (`engine/ui/glass/keys.ts`) is true; a keyboard's Enter on a link arrives as a click and passes;
- neither the `<a>` nor any element between it and `main` has `aria-disabled="true"` or a `data-kb-cue` attribute.

It does not call `preventDefault` or `stopPropagation`, and plays nothing else. The link's own handler runs first and is
unchanged. `GlassButton` drawn as a link and a `Tabs` tab drawn as a link carry `data-kb-cue=""`, since each sounds its
own cue. The menu bar is outside `main`, and is unchanged.

- `GLASS_CUES` ends `'link'`, with no two names alike. Its first twenty-eight are main's, in order (`[holds]`).
- `voiceOf('link')` is `'hand'`. `link` varies by nothing: `cueName('link', { quadrant: 'calmPositive', step: 2, feel:
  'smooth', side: 'left', flavor: 'sweet' })` is `'link'`.
- `cuePlay({ link: 'g.link' }, 'link')` is `{ key: 'g.link', group: 'glass.hand', voices: 1, fadeMs: 40, lateMs: 120,
  captioned: false }`. `cuePlay({}, 'link')` is `null`.
- A glass `Page` rendered in the test world with a map naming `link`, the column holding:

  | pressed | heard |
  | --- | --- |
  | a `GlassLink` to another glass path, a plain click | the `link` key, once |
  | a router `Link` to `#somewhere` on the page, a plain click | the `link` key, once |
  | a plain `<a href="/t/4">` in the column, a plain click | the `link` key, once |
  | a link inside an element with `aria-disabled="true"` | nothing |
  | a link to `https://example.com/` | nothing |
  | a `GlassLink` clicked with Ctrl, Meta, Shift or Alt held, or with the middle button | nothing |
  | an `<a>` inside an element with `data-kb-cue` | nothing |
  | a `GlassButton` drawn as a link (`to`) | its own kind's cue, and not `link` |
  | text in the column that is not a link | nothing |

**The amendment.** `docs/plans/2026-12-19-hand-sounds-acceptance/amendments/02-cues.card.acceptance.test.ts` is the laid
test with `GLASS_CUES.slice(-2)` made `GLASS_CUES.slice(26, 28)`, and its case's name saying "the twenty-seventh and
twenty-eighth". Nothing else changes. Its README line: `02 engine/ui/glass/cues.card.acceptance.test.ts (Task 1): the
table may grow past the cards: their two names are held at their places, not at its end
(docs/plans/2026-12-20-press-and-landing-sounds-design.md, section 2)`. Search the laid tests first for any other that
holds the table's end (`grep -rn "GLASS_CUES" --include="*.acceptance.*" engine instances`).

The builder's tests, each driven red first: a link whose own `onClick` calls `preventDefault` (the router's) still taps;
a `Tabs` link and a `GlassButton` link carry `data-kb-cue`; the listener plays through `useCue`, so outside a
`KayfaProvider` nothing is heard.

Acceptance: `engine/ui/glass/cues.link.acceptance.test.ts`, `engine/ui/glass/Page.link.acceptance.test.tsx`

## Task 2. Divided World's tap

Model: haiku
PR: 1, after none

**Files:** `instances/divided-world/ui/sounds/glass/make.mjs` (its header gains a paragraph; one `add` line after
`quiet`), `link.wav` it writes beside it, `instances/divided-world/ui/glass-urls.ts` (one import and entry),
`instances/divided-world/ui/sounds.ts` (`glassSlots` gains `glass('link', 'Link tap')`),
`instances/divided-world/ui/glass-sounds.ts` (`link: 'glass.link'`), `instances/divided-world/ui/sounds/sounds.json` (its
entry, as the set's others are made), `instances/divided-world/ui/glass-sounds.test.ts` (its name lists and counts).

```js
add('link', (s) => s.click(0, 2800, 7, 0.12, 0.016));
```

The header's paragraph: the link's tap (this plan, Task 2; `docs/research/2026-12-20-link-and-post-sounds/candidates.mjs`,
E, Chit), a click lower and longer than a fingertip, quieter than the loudest file, so it does not move the one
constant and no other file's bytes change. Run the script and commit `link.wav`. No file on main changes its bytes; if
one does, stop and say so in the PR.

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

- `glassSounds.cues.link` is `'glass.link'`, and no `link:` variant is named.
- `sounds.slots` holds one slot keyed `glass.link`: `bus` `'interface'`, `captionKind` `'incidental'`, `caption`
  `'Link tap'`, `gain` `GLASS_LEVEL`, and a `src` string that names `link.wav`.
- The script writes `link.wav`, a mono 16-bit RIFF/WAVE at 32,000 Hz, not silent, shorter than 0.6s. Its peak is lower
  than the peak of the `quiet.wav` it writes in the same run. The `quiet.wav` and `primary.wav` it writes are the bytes of
  the committed files (`[holds]`).

Acceptance: `instances/divided-world/ui/glass-sounds.link.acceptance.test.ts`

## Task 3. A board button that loads clicks, and its press covers its move

Model: sonnet
PR: 2, after none

**Files:** `engine/ui/router.tsx` (`NavigateOptions.clicked`, `MoveStart.clicked`, the telling in `go`),
`engine/ui/frame/nav-click.ts` (`navClicks` reads `clicked`; `markPress`, `pressMarked`), `engine/ui/frame/NavClick.tsx`
(silent while a press is marked), `engine/ui/button/BoardButton.tsx` (the press), and the quiet buttons:
`engine/ui/composer/Toolbar.tsx`, `engine/ui/composer/Editor.tsx` (Embed, Keep as link; not Preview),
`engine/ui/polls/PollDraft.tsx` (all four), `engine/ui/bbcode/Video.tsx`, `engine/ui/frame/Frame.tsx` (Boards),
`engine/ui/modal.tsx` (Close), `engine/ui/front-door/FrontDoor.tsx` (the sound switch),
`engine/ui/profile-edit/Cropper.tsx` (all five), `engine/ui/test-world.tsx` (the pack's stub-patch adds the
`boardSounds` option; it stays as laid). The builder's tests beside each changed file.

**The press.** `BoardButton` drawn as a `<button>` takes `press?: 'loads' | 'quiet'`, `'loads'` when not given. Its
`onClick` is wrapped: when `press` is `'loads'` and the button is neither `disabled` nor `aria-disabled` (`true` or
`'true'`), it calls `markPress()` and plays `ui.boardSounds?.navigate` with `useSound().play(key, { group:
'board.navigate', voices: 1, fadeMs: 5, caption: null })` (NavClick's group), then calls the given `onClick` if any. It
says nothing where the instance names no key, and outside a `KayfaProvider` it is silent. A `BoardButton` drawn as a
link or a span takes no `press` (a type error) and never plays.

**The move a press covers.** `navigate(to, { clicked: true })` is told with `clicked: true`; every other move is told
with `clicked: false`. `NavClick` plays nothing for a start when `pressMarked()` is true. `markPress()` sets the mark and
clears it with `setTimeout(…, 0)`, so a move started by the press's own handlers (a form's submit, which the browser
fires inside the click) is covered and a later move is not.

Boundary: engine/ui/frame/nav-click.ts, engine/ui/router.tsx, engine/ui/button/BoardButton.tsx, engine/ui/frame/NavClick.tsx, engine/ui/audio/sound.ts, engine/ui/audio/mixer.ts

Spec:

```ts
// engine/ui/router.tsx
export interface NavigateOptions { /* main's fields, unchanged */ readonly clicked?: boolean }
export interface MoveStart { /* main's fields, unchanged */ readonly clicked?: boolean }
// engine/ui/frame/nav-click.ts
export function navClicks(start: MoveStart, isGlass: (path: string) => boolean): boolean;
/** Marks that a board press has played the click; the mark stands until the task that made it ends. */
export function markPress(): void;
/** Whether a board press's mark stands. */
export function pressMarked(): boolean;
// engine/ui/button/BoardButton.tsx
export type BoardButtonProps = /* main's three forms */ ; // the <button> form gains `press?: 'loads' | 'quiet'`
export function BoardButton(props: BoardButtonProps): JSX.Element;
// engine/ui/frame/NavClick.tsx: as on main, `NavClick({ isGlass })`, and silent for a start while `pressMarked()`.
// engine/ui/audio/: as on main.
```

- `navClicks` answers every row of main's table as main does (`[holds]`), with `clicked` absent or `false`. With
  `clicked: true` it answers `false`, whatever else the start says.
- A `navigate(to, { clicked: true })` is told with `clicked: true`. A `navigate(to)`, and a press of a router `Link`, are
  told with `clicked` not `true`.
- `pressMarked()` is false at first. After `markPress()` it is true for the rest of the task, and false after a
  `setTimeout(…, 0)` has run.
- A `BoardButton` in the test world with `boardSounds: { navigate: 'b.click' }`:

  | the button | pressed | heard |
  | --- | --- | --- |
  | `type="button"`, no `press` | a click | `b.click` once, then its `onClick` |
  | `type="submit"` in a form | a click | `b.click` once, then the form's submit |
  | `press="loads"` | a click | `b.click` once |
  | `press="quiet"` | a click | nothing; its `onClick` runs |
  | `disabled` | a click | nothing |
  | `aria-disabled="true"` | a click | nothing; its `onClick` runs |
  | `to="/t/4"` | a click | nothing from the button |
  | `as="span"` | a click | nothing |
  | `type="button"`, no `boardSounds` | a click | nothing; its `onClick` runs |

- A `BoardButton` whose `onClick` calls `navigate('/t/4')`, with `NavClick` mounted: one play of `b.click` in all.
  One whose `onClick` calls `navigate('/t/4')` inside a `setTimeout(…, 50)`: two. One whose later `navigate` passes
  `{ clicked: true }`: one.

The builder's tests, each driven red first: each quiet button above is `press="quiet"`; a press that the button's
`onClick` handles by opening a form (Quote, Edit) clicks.

Acceptance: `engine/ui/frame/nav-click.press.acceptance.test.ts`, `engine/ui/router.clicked.acceptance.test.tsx`,
`engine/ui/button/BoardButton.press.acceptance.test.tsx`

## Task 4. Divided World's stamp

Model: sonnet
PR: 3, after none

**Files:** `instances/divided-world/ui/sounds/board/make.mjs` (its header gains the stamp; it writes two more files),
`board-land.wav` and `board-land-still.wav` beside it, `instances/divided-world/ui/sounds.ts` (two slots and
`LAND_LEVEL`), `instances/divided-world/ui/sounds/sounds.json` (two entries), `instances/divided-world/ui/board-sounds.test.ts`.

The script keeps `board-navigate.wav` byte for byte, and adds the bench's `Scene` (`put`, `noise`, `air`, `thump`,
`slap`, `click`, the `biquad` and `env` it uses; `docs/research/2026-12-20-link-and-post-sounds/bench.src.html`) and
`throughCard` with its 22 kHz, 8-bit branch. At 44,100 Hz, with `k = { dur: 0.28, from: 500, to: 4200, q: 1.2, swell:
0.45, body: 0.7, p: 1 }`:

- **The full sound** is a `Scene` 0.63s long (27,783 samples) with its noise from `mulberry32(11)`, drawn by:
  `s.air(0, 500, 4200, 0.224, 0.45, 1.2, 0.45); s.thump(0.224, 170, 58, 0.16, 0.42); s.slap(0.224, 700, 0.05, 0.42);
  s.click(0.224, 1300, 3, 0.21, 0.02)`. Each sample goes through `tanh`; the whole is scaled by `C`, the number that
  brings its peak to `10 ** (-2.6 / 20)`; then the card.
- **The still sound** is a `Scene` 0.35s long (15,435 samples), noise from `mulberry32(12)`, drawn by the same three
  stamp calls at time 0; `tanh`; scaled by the full sound's `C`; then the card.
- Each sample is written as `Math.round(v * 32767)`, mono 16-bit.

`LAND_LEVEL` is `10 ** (-3 / 20)` to start, with a comment that the owner sets it by ear. Slots: `board.land` (caption
`Post lands`) and `board.land-still` (the same caption), each on the `interface` bus, `incidental`, no ink, gain
`LAND_LEVEL`. Nothing plays them until Task 6.

Boundary: instances/divided-world/ui/sounds.ts, instances/divided-world/ui/sounds/board/make.mjs

Spec:

```ts
// instances/divided-world/ui/sounds.ts
export const BOARD_LEVEL: number;
export const LAND_LEVEL: number;
export const sounds: { readonly slots: readonly SoundSlot[] };
// instances/divided-world/ui/sounds/board/make.mjs, a script:  node make.mjs <output directory>
```

- `LAND_LEVEL` is a number above 0 and at most 1.
- `sounds.slots` holds one slot each keyed `board.land` and `board.land-still`: `bus` `'interface'`, `captionKind`
  `'incidental'`, `caption` `'Post lands'`, `gain` `LAND_LEVEL`, and a `src` that names `board-land.wav` and
  `board-land-still.wav`. The `board.navigate` slot is as on main (`[holds]`).
- The script writes `board-navigate.wav` as the committed bytes (`[holds]`), and `board-land.wav` (27,783 frames) and
  `board-land-still.wav` (15,435 frames), each a mono 16-bit RIFF/WAVE at 44,100 Hz, not silent. In each, every
  sample is `Math.round(n / 127 * 32767)` for a whole `n`, and each even-numbered sample (from 0) equals the one after it.
  The full file's peak is within 0.05 of `10 ** (-2.6 / 20)` of full scale. The still file's peak is within 0.05 of the
  full file's (its noise is drawn apart, so it may be a little above: 0.752 against 0.741 at the bench's numbers).
- The full file's air is under its stamp: the peak of samples 0 to 6,614 (its first 0.15s) is below half the peak of
  samples 9,878 to 14,288 (the 0.1s from 0.224s), where the file's peak falls (0.337 against 0.741 at the bench's numbers).

The builder's tests, each driven red first: the script's three files are the committed bytes.

Acceptance: `instances/divided-world/ui/board-sounds.land.acceptance.test.ts`

## Task 5. The landing rule

Model: haiku
PR: 4, after none

**Files:** `engine/ui/thread/post-landing.ts` (new, with the header the design's section 4 gives), and its builder's
test `engine/ui/thread/post-landing.test.ts`. Nothing calls it until Task 6.

Boundary: engine/ui/thread/post-landing.ts

Spec:

```ts
// engine/ui/thread/post-landing.ts
/** The stamp the thread last played or holds ahead: its time, in the clock `land` is given; null before any. */
export interface LandingState { readonly stampAt: number | null }
export const NO_LANDING: LandingState; // { stampAt: null }
/** What a post's landing plays: the full sound, its still render, or nothing (it joins a stamp). */
export type LandingPlay = 'full' | 'still' | null;
export interface Landed { readonly state: LandingState; readonly play: LandingPlay; readonly showAt: number }
/** A post lands at `now`; `leadMs` is how far into the full sound its stamp falls; `motion` is false under reduced motion. */
export function land(state: LandingState, now: number, leadMs: number, motion: boolean): Landed;
/** How long a thread a form made waits to be shown with its stamp. */
export const LANDING_EXPECT_MS: 15000;
export interface LandingExpectations {
  /** A form made or posted to `thread` and is moving there: its first page shown takes the stamp. */
  expect(thread: string, now: number): void;
  /** Whether `thread` was expected less than LANDING_EXPECT_MS before `now`; true once, then forgotten. */
  take(thread: string, now: number): boolean;
}
export function createLandingExpectations(): LandingExpectations;
/** The document's one set. */
export const postLandings: LandingExpectations;
```

`land`, with `leadMs` 224:

| `state.stampAt` | `now` | `motion` | `play` | `showAt` | new `stampAt` |
| --- | --- | --- | --- | --- | --- |
| null | 1000 | true | `'full'` | 1224 | 1224 |
| 1224 | 1100 | true | null | 1224 | 1224 |
| 1224 | 1224 | true | `'full'` | 1448 | 1448 |
| 1224 | 1300 | true | `'full'` | 1524 | 1524 |
| null | 1000 | false | `'still'` | 1000 | 1000 |
| 1000 | 1100 | false | null | 1100 | 1000 |
| 1000 | 1224 | false | `'still'` | 1224 | 1224 |
| 1224 | 1100 | false | null | 1224 | 1224 |
| 1000 | 1100 | true | `'full'` | 1324 | 1324 |

With `leadMs` 0 and motion: `land(NO_LANDING, 5, 0, true)` is `{ play: 'full', showAt: 5, state: { stampAt: 5 } }`,
and landing again at 5 from that state plays `'full'` again. `land` never changes the state it is given.

`createLandingExpectations()`, each case on a fresh set:

| calls | answers |
| --- | --- |
| `expect('t1', 0)`, `take('t1', 1000)` | true |
| `expect('t1', 0)`, `take('t1', 1000)`, `take('t1', 1001)` | true, false |
| `expect('t1', 0)`, `take('t1', 14999)` | true |
| `expect('t1', 0)`, `take('t1', 15000)` | false |
| `take('t2', 0)` | false |
| `expect('t1', 0)`, `take('t2', 10)`, `take('t1', 20)` | false, true |
| `expect('t1', 0)`, `expect('t1', 10000)`, `take('t1', 20000)` | true |

Two sets do not share expectations.

Acceptance: `engine/ui/thread/post-landing.acceptance.test.ts`

## Task 6. The thread plays the stamp

Model: sonnet
PR: 5, after 2, 3, 4

**Files:** `engine/ui/types.ts` (`InstanceUi.boardSounds` gains `land?: { readonly key: string; readonly still: string;
readonly leadMs: number }`, documented), `engine/ui/thread/Thread.tsx` (the releases that slide, `posted`, the first
page shown), `engine/ui/board/NewThread.tsx` and `engine/ui/spin/SpinForm.tsx` (expect, then move with `clicked`),
`instances/divided-world/ui/index.ts` (`boardSounds: { navigate: 'board.navigate', land: { key: 'board.land', still:
'board.land-still', leadMs: 224 } }`), the builder's tests beside each, the thread's header.

**When it lands.** The thread holds one `LandingState` and one timer. "It sounds" means the instance names
`boardSounds.land` and `useSound`'s page says the interface bus is on; where it does not, every release below happens at
once, as on main, and nothing plays.

- The effect that releases held Acts at the foot (`dispatch({ type: 'release', slide: …, force: false })`, at the foot of
  the last page) and `posted`'s release (`force: true`, when the tail is loaded) each call `land(state, now, leadMs,
  !motionReduced())`. They play `land.key` for `'full'` and `land.still` for `'still'` with `useSound().play(key,
  { group: 'board.land', voices: 1, fadeMs: 5, caption: null })`, and nothing for null. The release happens at
  `showAt`: at once where `showAt` is now, else from the thread's one timer, which a later landing does not move
  earlier. A release that waits is still the same dispatch, with its `slide` and `force`, made when the timer fires; Acts
  held meanwhile come in with it.
- `posted`: the polite line "Reply posted" is said at once, as on main. The focus and scroll go to the reply when it is
  released.
- `posted` where the tail is not loaded: `postLandings.expect(thread, now)`, then `navigate(…, { clicked: true })`.
- `NewThread` and `SpinForm`, when the server answers with the thread: `postLandings.expect(thread, now)`, then
  `navigate('/t/<id>', { clicked: true })`.
- The thread, the first time a page of it is shown ready: if `postLandings.take(thread, now)`, it plays `land.still`
  through `land(state, now, leadMs, false)`, once. It takes nothing on a later page change.
- The bar's release (`showHeld`), Jump to latest, an edit, a page read, and a refusal play no stamp and hold nothing.
- Unmounting the thread clears its timer; the Acts it held are shown by the next page read, as on main.

The builder's tests, each driven red first, in the test world with keys for `board.land` and `board.land-still`: a live
post at the foot plays the full key once and is in the page only after `leadMs` (on a fake clock); two live posts 100ms
apart play one full key and appear together; under reduced motion the still key plays and the post is shown at once;
with Interface sounds off nothing plays and the post is shown at once; `posted` plays the full key and a refusal plays
nothing; a new thread made by `NewThread` plays the still key when its page is first shown, and Back to it later
plays nothing; `NewThread`'s move plays no click of its own (its Start thread press did).

Acceptance: by eye: by ear, on a built app with Interface sounds on, in two windows signed in as two players.
Sending a reply plays the board's click at the press and the stamp as it slides in, landing on the stamp; a refused
send plays the click and no stamp. The other window, at the foot, hears the same stamp as the reply slides in. Three
replies sent fast from the other window are one or two stamps, never a pile-up. Away from the foot, the bar comes up
silent; pressing it clicks and stamps nothing. Reduced motion: the stamp alone, the post at once. Start a thread and
spin one: one click at the press, the still stamp when the thread opens, and no second click. Edit and Save: the click,
no stamp. The formatting toolbar, Add option, a video's Play and the Boards menu are silent; Quote, Follow, Preview and
a poll's Vote click. In the glass, every link in a screen's content taps, Back to the board does not, and a tab sounds
its own note and no tap. The owner sets `LAND_LEVEL`.

## Review focus

- A held release (Task 6) that fires after the reader has scrolled away from the foot, moved page, or had the page read
  again under it: what it shows, and that nothing is shown twice or lost.
- A busy thread: the one timer and one state, never a timer per post, and no stamp more often than one each `leadMs`.
- The press mark (Task 3): a move that a press did not start, made in the same task (a guard's `proceed`, a Realtime
  handler), going silent; and `setTimeout(…, 0)` against a form whose submit handler awaits before it navigates.
- The audit (Task 3): any `BoardButton` the table does not name, and whether it loads.
- The glass column's listener (Task 1): a link in words a card or a Mod Bot wrote, shown on a glass page, tapping as a
  link does; and a link that a screen also handles with its own cue, sounding twice.
