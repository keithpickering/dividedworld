Record, written 2026-12-16.

# The page title rams in from the left: plan

Carries out `docs/plans/2026-12-16-title-ram-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-16-title-ram-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-16-title-ram-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. Run `npm run typecheck` and `npm run build` once after the last task, with the tail in the
PR. No database, bucket or connector is touched.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Both tasks are engine (`engine/ui/glass/`). No instance file changes.

**The PR waits on the owner**: Task 1 amends an earlier pack's laid test.

## Task 1. The move `ram`, and the title's beat plays it

Model: sonnet

**Files:** `engine/ui/glass/moves.ts` (`MOVE_NAMES`, `KEYFRAMES`, and the header: `ram` assumes nothing of its
element's transform, and `--kb-move-reach` joins the caller's parameters), `engine/ui/glass/moves.test.ts` (the count,
the last names, the rest table, and a test of `ram`'s frames beside `rise`'s), `engine/ui/glass/entrance.ts`
(`EntranceMove`, `ROLES.title`, the brief entrance's title), `engine/ui/glass/entrance.test.ts` (the record over
`EntranceMove`), `engine/ui/glass/enter.ts` and `engine/ui/glass/entrants.ts` only where a comment says the title
rises.

Boundary: engine/ui/glass/moves.ts, engine/ui/glass/entrance.ts

Spec:

```ts
// engine/ui/glass/moves.ts
export const MOVE_NAMES: readonly [...the fifteen names on main, in their order, 'ram'];
export function move(name: MoveName, ms: number, feel: Pick<FeelTokens, 'ease'>): MoveFrames;

// engine/ui/glass/entrance.ts
export type EntranceMove = 'wipe' | 'rise' | 'unroll' | 'fade' | 'slam' | 'pop' | 'cross' | 'glint' | 'flare' | 'ram';
export function entrance(entrants: readonly Entrant[], opts?: EntranceOptions): Entrance;
```

`MOVE_NAMES` has sixteen names: the fifteen on main in their order (`[holds]`), then `ram`.

`move('ram', ms, feel)`:

- `keyframes` is exactly, in this order:

  ```ts
  [
    { translate: 'calc(-100% - var(--kb-move-reach, 0px)) 0', easing: 'cubic-bezier(0.7, 0, 0.6, 1)' },
    { translate: '12px 0', offset: 0.72 },
    { translate: '0 0' },
  ]
  ```

- `options` is `{ duration: ms, easing: feel.ease, fill: 'backwards' }` (`[holds]`: `move` builds a name's options apart
  from its frames, so the base already answers this for a name it does not know).
- No frame names `transform`, `opacity`, `clipPath` or `filter`.

`move('rise', …)` is as on main: `[{ translate: '0 110%' }, { translate: '0 0' }]` (`[holds]`).

`entrance`: a `title` entrant's beat has the move `ram`. Its `at` and `ms` are as on main, and so is every other
entrant's beat and every fill. A title has one beat and no fill.

| entrants | options | the title's beats |
| --- | --- | --- |
| `[{ role: 'title', within: -1, head: true }]` | none | `[{ entrant: 0, at: 160, ms: 600, move: 'ram' }]` |
| the same | `{ pace: 0.5 }` | `[{ entrant: 0, at: 80, ms: 300, move: 'ram' }]` |
| the same | `{ pace: 2 }` | `[{ entrant: 0, at: 320, ms: 1200, move: 'ram' }]` |
| `[{ role: 'slab', within: -1, head: true }, { role: 'title', within: -1, head: true }]` | none | `[{ entrant: 1, at: 160, ms: 600, move: 'ram' }]`; the slab's is `{ entrant: 0, at: 60, ms: 480, move: 'wipe' }` (`[holds]`) |
| `[{ role: 'title', within: -1 }]` (a title in the body) | none | `[{ entrant: 0, at: 60, ms: 600, move: 'ram' }]` |
| `[{ role: 'title', within: -1, head: true }]` | `{ kind: 'brief' }` | `[{ entrant: 0, at: 0, ms: 300, move: 'ram' }]` |
| the same | `{ kind: 'brief', pace: 2 }` | `[{ entrant: 0, at: 0, ms: 600, move: 'ram' }]` |
| `[{ role: 'title', within: -1 }]` | `{ kind: 'brief' }` | `[{ entrant: 0, at: 0, ms: 300, move: 'ram' }]` |

For each row, `fills` is empty and `endsAt` is the title's `at + ms` where the title is the only entrant.

A `heading` entrant still rises (`[holds]`): `[{ role: 'heading', within: -1, head: true }]` gives one beat,
`{ entrant: 0, at: 360, ms: 420, move: 'rise' }`.

The test may name `'ram'` through a cast (`'ram' as MoveName`, `'ram' as EntranceMove`): the pack carries no stub,
because widening either type on the base breaks the type check of the builder's own tests, which hold a record over
each.

**The amendment.** `engine/ui/glass/entrance.acceptance.test.ts`, laid from
`docs/plans/2026-12-15-glass-entrances-acceptance/`, holds a title's beat to `'rise'` in eleven places. The build
writes `docs/plans/2026-12-15-glass-entrances-acceptance/amendments/01-entrance.acceptance.test.ts`: the whole test
with the move of every beat that is a `title` entrant's changed to `'ram'`, and no other change (a `heading`'s `'rise'`
stays). Its README line: `01 engine/ui/glass/entrance.acceptance.test.ts (Task 1): the title's move is ram, the
owner's choice of 2026-12-16 (docs/plans/2026-12-16-title-ram-design.md)`. The PR lists it.

The builder's tests, each driven red first: `MOVE_NAMES` is sixteen and ends `pop`, `ram`; `ram`'s rest in the table
is `{ translate: '0 0', transform: undefined }`; `ram`'s frames are the three above; the record over `EntranceMove`
holds `ram`.

Acceptance: `engine/ui/glass/moves.ram.acceptance.test.ts`, `engine/ui/glass/entrance.ram.acceptance.test.ts`

## Task 2. The title says how far it comes, and the strip shows the move

Model: inline

**Files:** `engine/ui/glass/parts.css` (`.kb-page-head-title-text` gains
`--kb-move-reach: calc(var(--kb-head-bleed) + 0.3em);` with a comment: the title's `ram` starts this far past its own
width, the head's bleed to the window's edge and the lean's reach over the words' face box, 0.26em at 10 degrees,
rounded up), the test beside it that reads the rule (driven red first), and `engine/ui/glass/Motion.board.stories.tsx`
(`STRIP` gains `'ram'` after `'rise'`).

Acceptance: by eye: on a built app with motion Smooth, opening the pause menu and each of its screens for the first
time plays the title as `docs/research/2026-12-16-title-slide/title-slide.html` plays Slam: in from outside the
window's left edge along the slab, a little past its place and back, leaning the whole way, as the page's first parts
start. A return to a screen plays it in 300ms. Snappy is the same in half the time. A head in a panel (the
"Boards/Unavailable" story) brings its words out of the panel's left edge and none shows outside the panel. The
phone layout starts the words outside the window too. With motion Off the title is drawn at rest. "Boards/Motion"
shows `ram` in its strip.

## Review focus

- At rest nothing is left on the title: no inline style, no animation, no translate.
- A press or a key during the move lands on the page at rest (`e2e/glass-entrance-press.spec.ts` holds as it is).
- A late batch that plays the head whole (a screen that mounted empty) plays the title by `ram` at its shifted time.
- The amendment changes the title's move and nothing else.

## Plan gap, found in the build

`engine/ui/thread/event-timeline.acceptance.test.ts`, laid from `docs/plans/2026-12-14-event-band-acceptance/`, holds
`MOVE_NAMES` to its exact list, so a sixteenth name fails it. The plan missed it. The build writes that pack's second
amendment, `02-event-timeline.acceptance.test.ts`: its first amendment with `'ram'` added to the list and no other
change, as the first added `unroll` and `pop`.
