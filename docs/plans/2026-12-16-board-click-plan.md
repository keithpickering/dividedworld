Record, written 2026-12-16.

# The board's navigation click: plan

Carries out `docs/plans/2026-12-16-board-click-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-16-board-click-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-16-board-click-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. Run `npm run typecheck` and `npm run build` once after the last task, with the tail in the
PR. No database, bucket or connector is touched.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Tasks 1 and 2 are engine (`engine/ui/`) and the app's one line (`web/src/App.tsx`). Task 3 is Divided
World's (`instances/divided-world/ui/`). The interface that carries the instance's sound into the engine is
`InstanceUi.boardSounds`, added in Task 2, beside `InstanceUi.sounds`.

**The masks.** Nothing added is a response, a payload, a Realtime event or a timing another player can see. The click
is computed from the address moved from, the address moved to and what was pressed, in the browser of the player who
pressed.

**Ways out.** No state is added.

## Task 1. The router tells of each move the board starts, and one rule says which click

Model: sonnet

**Files:** `engine/ui/router.tsx` (`MoveStart`, `OnStart`, `useMoveStart`, `useBoardMoves`; the telling inside `go`,
the marked popstate inside `onPop`, `reload` beside `retry`; the header gains a paragraph), `engine/ui/router.test.tsx`
(the builder's tests), `engine/ui/frame/nav-click.ts` and `engine/ui/frame/nav-click.test.ts` (new).

Boundary: engine/ui/router.tsx, engine/ui/frame/nav-click.ts

Spec:

```ts
// engine/ui/router.tsx
/** A move the board itself started, told at the moment it goes ahead. */
export interface MoveStart {
  /** The location shown when the move started. */
  readonly from: Location;
  /** The address moved to: its path, query and fragment, as the address bar will hold it. */
  readonly to: string;
  /** What started it: `navigate` (a Link, or a call of `navigate`), or the board's own Back, Forward or Refresh. */
  readonly by: 'navigate' | 'back' | 'forward' | 'reload';
  /** A `navigate` asked with `replace`; always true for a `reload`, always false for a `back` or a `forward`. */
  readonly replace: boolean;
  /** A `navigate` asked with `afterAccountChange`. */
  readonly afterAccountChange: boolean;
}
export type OnStart = (start: MoveStart) => void;
/** Listens, while the component is mounted, for every move the board starts. Any number may listen. The latest listener given is the one called. */
export function useMoveStart(listener: OnStart): void;
/** The board's own Back, Forward and Refresh. The three functions are the same on every render. */
export function useBoardMoves(): { readonly back: () => void; readonly forward: () => void; readonly reload: () => void };
/** How long a `back()` or a `forward()` waits for the popstate that answers it before it is forgotten. */
export const OWN_POP_MS = 1000;

// engine/ui/frame/nav-click.ts
import type { MoveStart } from '../router.tsx';
/** Whether a move the board started plays the board's click. */
export function navClicks(start: MoveStart, isGlass: (path: string) => boolean): boolean;
```

Everything `engine/ui/router.tsx` exports on main is unchanged (`[holds]`): `navigate`, `Link`, `retry`, `stop`, the
guard, `OnMove` and when it is told.

**When a listener is told.** Each row is told to every listener exactly once, synchronously, in the order the rows
give. "The shown location" is what `useLocation()` returned before the move.

| What happens | Told |
| --- | --- |
| `navigate(to)` with no guard, to a route with a loader | once, inside the call and before the load's answer: `by: 'navigate'`, `from` the shown location, `to` the path, query and fragment of `to` resolved against the window's address, `replace: false`, `afterAccountChange: false` |
| `navigate(to)` to a route with no loader, or within the shown document's key (another fragment of the page shown) | the same, inside the call |
| `navigate(to)` to the very address shown | the same: told, though the address does not change |
| `navigate(to, { replace: true })` | the same with `replace: true` |
| `navigate(to, { afterAccountChange: true })` | the same with `afterAccountChange: true` |
| `navigate(to)` where `to` resolves to another origin (the router goes to `/`) | once, with `to: '/'` |
| a press of a `Link` the router takes | as `navigate(to)` with the link's `replace` |
| a `Link` press the router leaves to the browser (a modifier key, a `target`, another origin) | never |
| `navigate(to)` while a guard is registered that returns `false` | once, inside the call |
| `navigate(to)` while a guard takes the move over (returns `true`) | not inside the call. Once, when the guard's `proceed` is called. Never, if `proceed` is never called |
| `useBoardMoves().back()` | calls `history.back()`. Told once, when the popstate that answers it arrives and is let through: `by: 'back'`, `from` the location shown before the popstate, `to` the address the history moved to, `replace: false`, `afterAccountChange: false` |
| `useBoardMoves().forward()` | the same with `history.forward()` and `by: 'forward'` |
| `back()` or `forward()` while a guard takes the popstate over | not told when the popstate arrives. Told once, with the same `by` and with `to` the address that was popped to, after `proceed` is called, when the move goes ahead: when the popstate `proceed` causes arrives, where the router can step the history to it, and inside `proceed` where it re-makes the move instead. If `proceed` is never called, never, and the next popstate the browser itself makes is not told |
| `back()` or `forward()` that no popstate answers within `OWN_POP_MS` (nowhere to go) | never, and a popstate that arrives after that is the browser's own: not told |
| a popstate nobody asked the router for (the browser's own Back or Forward, `history.back()` called by anything else) | never |
| `useBoardMoves().reload()` | told once, inside the call: `by: 'reload'`, `from` the shown location, `to` the shown address with its fragment, `replace: true`, `afterAccountChange: false`. Then it does exactly what `useRouterInternals().retry()` does |
| `useRouterInternals().retry()` | never, on a page that loads, on one with no loader, or on one that failed (where `retry` moves by `navigate` on main: that move is not told, and a `reload()` there is told once, as a `reload`) |
| the document's first load; a load landing or failing; `stop()`; a prefetch; `attach`; an account change | never |

A listener that mounts after a move started is not told of it. A listener that has unmounted is not told. With no
listener, every move behaves as on main (`[holds]`).

**`navClicks(start, isGlass)`** is `false` when any of these holds, and `true` otherwise:

- `isGlass(start.from.path)`;
- `isGlass(p)`, where `p` is `start.to` up to its first `?` or `#`;
- `start.by === 'navigate'` and `start.replace`;
- `start.afterAccountChange`.

| `by` | `from.path` | `to` | `replace` | `afterAccountChange` | glass paths | answer |
| --- | --- | --- | --- | --- | --- | --- |
| `navigate` | `/` | `/b/general` | false | false | none | true |
| `navigate` | `/t/4` | `/t/4?page=2#post-31` | false | false | none | true |
| `navigate` | `/t/4` | `/t/4#post-3` | false | false | none | true |
| `navigate` | `/t/4` | `/t/4` | false | false | none | true |
| `navigate` | `/t/4` | `/characters` | false | false | `/characters` | false |
| `navigate` | `/t/4` | `/characters?tab=2#x` | false | false | `/characters` | false |
| `navigate` | `/characters` | `/t/4` | false | false | `/characters` | false |
| `navigate` | `/characters` | `/log` | false | false | `/characters`, `/log` | false |
| `navigate` | `/t/4` | `/t/4?page=3` | true | false | none | false |
| `navigate` | `/` | `/` | false | true | none | false |
| `back` | `/t/4` | `/b/general` | false | false | none | true |
| `forward` | `/b/general` | `/t/4` | false | false | none | true |
| `back` | `/t/4` | `/characters` | false | false | `/characters` | false |
| `back` | `/characters` | `/t/4` | false | false | `/characters` | false |
| `reload` | `/t/4` | `/t/4?page=2` | true | false | none | true |
| `reload` | `/characters` | `/characters` | true | false | `/characters` | false |

`isGlass` is called with paths only: never with a `?` or a `#` in its argument. The rule reads the four fields as given: an `afterAccountChange` start is silent whatever its `by`, and `replace` silences a `navigate` alone.

The acceptance tests leave these to the builder's tests, each driven red first (the mark's timer cleared on unmount; a `back()` followed by a second `back()` before the
first popstate tells each once; a guarded popstate with no known delta, which `proceed` re-makes through `go`, told
once and by its own `by`, not as a `navigate`; a `reload()` of a page that failed; a `navigate` with
`afterAccountChange` while a guard is registered, which the guard is not asked about on main and which is told inside
the call).

Acceptance: `engine/ui/router.move-start.acceptance.test.tsx`, `engine/ui/frame/nav-click.acceptance.test.ts`

## Task 2. The board plays the instance's click, and the toolbar asks the router

Model: sonnet

**Files:** `engine/ui/types.ts` (`InstanceUi.boardSounds?: { readonly navigate?: string }`, documented as a key of
`sounds.slots` the board plays when it starts toward a page; none is a silent board), `engine/ui/frame/NavClick.tsx`
and `engine/ui/frame/NavClick.test.tsx` (new), `engine/ui/frame/Toolbar.tsx` (Back, Forward and Refresh call
`useBoardMoves()`'s `back`, `forward` and `reload` in place of `history.back()`, `history.forward()` and `retry()`; its
header says so), `engine/ui/frame/Toolbar.test.tsx`, `web/src/App.tsx` (`<NavClick isGlass={isGlass} />` once, inside
the `KayfaProvider` that holds the boot, beside what it already draws).

`NavClick({ isGlass })` draws nothing. It listens with `useMoveStart`; for a start `navClicks` answers `true` for, it
plays `ui.boardSounds?.navigate` with `useSound().play(key, { group: 'board.navigate', voices: 1, fadeMs: 5, caption:
null })`, and says nothing where the instance names no key. It warms that key with `useWarmSoundsWhenInterfaceOn`, so
the first click is not late and a player with Interface sounds off fetches nothing. A named key with no slot throws in
development, as `useSound` does. Outside a `KayfaProvider` it is silent. Engine code: it names no instance.

The builder's tests, each driven red first, with `engine/ui/audio/test-sound.ts`: a move the rule passes plays the key
once in the group above with no caption; a move it refuses plays nothing; an instance with no `boardSounds` plays
nothing; the toolbar's Back, Forward and Refresh each tell a start with their own `by`, and Refresh still re-reads the
page; a second move while the first still sounds leaves one voice.

Acceptance: by eye: by ear, with Task 3's sound laid in: the list under Task 3.

## Task 3. Divided World's click

Model: sonnet

**Files:** `instances/divided-world/ui/sounds/board/make.mjs` (new), `instances/divided-world/ui/sounds/board/board-navigate.wav`
(written by it), `instances/divided-world/ui/board-sounds.test.ts` (new: the script writes the committed bytes, as
`instances/divided-world/ui/glass-sounds.test.ts` holds the glass's), `instances/divided-world/ui/sounds.ts` (the slot
and `BOARD_LEVEL`), `instances/divided-world/ui/sounds/sounds.json` (its row, as a generated folder's rows are),
`instances/divided-world/ui/index.ts` (`boardSounds: { navigate: 'board.navigate' }`), and
`instances/divided-world/ui/sounds.test.ts` where it counts slots.

**The script** imports only `instances/divided-world/ui/sound-synth.mjs` (`mulberry32`, `wavBytes`) and writes one mono
16-bit WAV at 44,100 Hz, the same bytes on every run. It is the bench's `render` for Knock-knock at the owner's values
(`docs/research/2026-12-16-board-click/bench.html`: `knock`, `lowpass`, `throughCard`, `render`), which it copies with
its header's reasoning:

- 9261 samples (0.21s). One generator, `mulberry32(7)`, drawn once a sample by the first knock over its whole length
  and then by the second.
- A knock at time `at` with pitch ratio `r` and level `l` runs for `(0.008 + 0.04) * 44100` samples, rounded. At `t`
  seconds in: the frequency is `640r + (2000r - 640r) * exp(-t / (0.005 / 4))`; the phase gains `frequency / 44100`
  turns a sample, before the sample is read; the oscillator is a triangle of the phase's fraction `x` (`4x` below
  0.25, `2 - 4x` below 0.75, `4x - 4` above); the envelope is `(1 - t / 0.008) ** 2` before 8ms and 0 after; the
  sample is `oscillator * envelope + 0.6 * l * (2 * random - 1) * exp(-t / 0.002)`.
- The knock is then low-passed alone by the cookbook biquad at 5100 Hz, Q 1.7 (the bench's coefficients), and added to
  the output at `at` times `0.8 * l`.
- The first knock: `at` 0, `r` 1, `l` 1. The second: `at` 0.08, `r` 1.65, `l` 0.25.
- The sum goes through `tanh`, then the card: each pair of samples becomes their mean, rounded to a multiple of
  `1/127`, held for both.
- A sample `v` is written as `Math.round(v * 32767)`.

**The slot:** key `board.navigate`, bus `interface`, caption `Page click`, `incidental`, no ink, gain `BOARD_LEVEL`
(a constant of its own in `sounds.ts`, 1 to start, with a comment that the owner sets it by ear).

The builder's tests, each driven red first: the script's bytes equal the committed file's; the file is 9261 frames,
mono, 44,100 Hz; every sample is `Math.round(k / 127 * 32767)` for a whole `k`, and each even sample equals the one
after it; its peak is between 0.5 and 0.95 of full scale; `ui.boardSounds.navigate` names a slot on the interface bus.

Acceptance: by eye: by ear, on a built app with Interface sounds on. A link on the index, a thread's page number,
a link to a post on the page already open, the toolbar's Back, Forward, Home and Refresh, and an address typed in the
Address each play the bench's Knock-knock as it opens, once, at the press. Opening the menu, every press inside the
glass, Back to the board, Reply, Quote, a reaction, the browser's own Back, a refused address and a draft's "stay" are
silent of it; a draft's "leave" plays it. With Interface sounds off the board is silent and the network shows no
request for the file. The owner sets `BOARD_LEVEL`.

## Review focus

- A `back()` whose popstate never comes leaves no mark behind: the browser's next Back is silent.
- A guarded move tells once, at `proceed`, on each of its three paths (a `navigate`, a popstate with a known delta, a
  popstate re-made through `go`), and a move the reader stays from tells nothing.
- No start is told twice for one press: a `Link` whose press also read the page ahead, a `navigate` that joins a
  prefetch, a `reload` that falls back to `navigate` for a failed page.
- The click's group is its own: it does not cut a glass cue, and a glass cue does not cut it.
- With Interface sounds off, nothing is fetched and nothing is decoded.
- The telling adds no work to a move with no listener, and nothing that grows with a busy instance.
