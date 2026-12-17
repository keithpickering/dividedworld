Record, written 2026-12-17.

# A play that lands behind a cover waits for it: plan

Carries out `docs/plans/2026-12-17-covered-landings-design.md` (issue #1841). One PR, from `main` once #1816 (the play's
landing) has merged: every file below is as #1816 leaves it. Its acceptance pack is
`docs/plans/2026-12-17-covered-landings-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-17-covered-landings-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. Run `npm run build -- --without-ui` once after the last task, with the tail in the PR. No
database, bucket or connector is touched.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Engine only (`engine/ui/cards/`, `engine/ui/thread/`). No interface an instance supplies changes, no
engine file names a card, and no instance file changes.

**The masks.** The landing's look is chosen from this reader's own row state (which covers they have opened, in the
page's memory) and the play's card, which is public on the post. Nothing is sent, and no response, payload or timing
is added.

**Ways out.** No state a reader cannot leave is added. A play under a shut cover is drawn when the cover opens, by the
cover's own way out. An owed entrance is given once its effect is uncovered and dropped if the play or the effect goes.

## Task 1. Behind a shut cover, a landing taps

Model: sonnet

**Files:**

- `engine/ui/thread/cover.tsx`:
  - `behindCovers(card, shut, order)`, beside `rowRank`: whether a play of `card` would be drawn under the row's shut
    covers (the Spec's table).
  - `ShutCardsCtx`, a context of the row's shut cards outermost first (`RowCovering.shutCards`), with the default
    empty, and `useShutCards()`.
- `engine/ui/thread/fold.tsx` (`FoldedRow`): provides `ShutCardsCtx` with `cover?.shutCards`, or a frozen empty list,
  beside `CoveredCtx`.
- `engine/ui/cards/landing-beats.ts` (`landingLook`): the card's argument gains an optional `behind`. A play that is
  behind taps, and keeps its face and flavor. Its comment says so.
- `engine/ui/cards/Landing.tsx` (`Landing`):
  - reads `useShutCards()` into `latest` with the rest;
  - at a run's start, computes `behind = behindCovers(cardUi, l.shut, l.ui.rowOrder)` for the found play's card;
  - passes `behind` to `landingLook`.
  The play is withheld while it flies, so the shut cards read then are the covers before it.
- The builder's own tests:
  - `engine/ui/cards/Landing.test.tsx`: a landing in a row whose `ShutCardsCtx` holds a cover runs as a tap, with no
    flood layer. A second play of that cover's own card floods.
  - `engine/ui/thread/fold.test.tsx`, or the row's existing test: `FoldedRow` gives its children the shut cards.

Boundary: engine/ui/cards/landing-beats.ts, engine/ui/thread/cover.tsx

Spec:

```ts
// engine/ui/thread/cover.tsx
export function behindCovers(
  card: { readonly key: string; readonly coversRow?: true; readonly fillsRow?: true; readonly foldsRow?: true } | undefined,
  shut: readonly string[],
  order: readonly string[] | undefined,
): boolean;
export const ShutCardsCtx: React.Context<readonly string[]>; // default: an empty list
export function useShutCards(): readonly string[];
// engine/ui/thread/fold.tsx (as on main, after #1816): FoldedRow provides ShutCardsCtx with cover?.shutCards
// engine/ui/cards/landing-beats.ts
export function landingLook(
  play: { readonly faceDown?: true; readonly caught?: string; readonly untaken?: true },
  card: { readonly alignment: Alignment; readonly draws: boolean; readonly behind?: boolean } | undefined,
): LandingLook;
```

`behindCovers` (`rowRank` is the index in `order`, -1 for a key it does not list):

| `shut` | `card` | Result |
| --- | --- | --- |
| empty | anything, `undefined` included | `false` |
| not empty | `foldsRow` | `false` (the fold's bar is outside the row's grid) |
| not empty | `coversRow` or `fillsRow` | `true` when some key in `shut` has a `rowRank` less than the card's own, else `false` (a play of a shut card's own key is its latest, so outermost: `false`) |
| not empty | any other card, or `undefined` | `true` |

`landingLook` with `behind: true` gives `{ kind: 'tap', face: 'card', flavor: card.alignment }` for a play that is not
face down, whatever `draws` is. A face-down play still gives the back. `behind` absent or false changes nothing from
#1816's table. Every case #1816's laid acceptance test holds still holds.

`FoldedRow`'s children read `useShutCards()` as the row's `shutCards` (outermost first). Outside a row they read an
empty list. They read a new list when the provider's value changes. With `order` undefined every key ranks -1, so
a `coversRow` or `fillsRow` card is never behind; a shut key the order does not list ranks -1, outside every listed
card.

Acceptance: `engine/ui/thread/behind-covers.acceptance.test.tsx`, `engine/ui/cards/landing-behind.acceptance.test.ts`

## Task 2. A moment's effects are told the row's cover

Model: inline

**Files:**

- `engine/ui/cards/Effects.tsx` (`MomentEffect`): reads `useCovered()` and hands it as `covered`, in place of the
  literal `false`. A fill layer's portal already provides `CoveredCtx` with the layer's own rank (`row.portal`), so a
  layer in a moment is covered only by a cover ranked outside it, as live. The comment on `MomentEffects` says a
  moment's effects are given the moment's row's `covered`.
- `engine/ui/cards/types.ts`: the comment on `EffectProps.covered` says it is given in a moment too, from the moment's
  own row.
- The builder's own test, in `engine/ui/cards/moment.test.tsx`: an effect in a moment inside `CoveredCtx` `true` is
  given `covered: true`, and is given `false` once the provider turns false.

**The reproduction.** Draw `MomentEffects` for a moment whose drawn plays include a card with an `Effect`, inside
`<CoveredCtx.Provider value={true}>`. On #1816's head the effect is given `covered: false`. This is #1841: the effect
starts behind the curtain.

Boundary: engine/ui/cards/Effects.tsx, engine/ui/thread/cover.tsx

Spec:

```ts
// engine/ui/cards/Effects.tsx (as on main, after #1816)
export function MomentEffects(props: { moment: PlayMoment; place: EffectPlace; nameOf: …; onView: …; lands?: Id; children: ReactNode }): JSX.Element;
// engine/ui/thread/cover.tsx (as on main)
export const CoveredCtx: React.Context<boolean>;
```

| Drawn inside | Each effect the moment draws around the words is given |
| --- | --- |
| no `CoveredCtx` provider | `covered: false` `[holds]` |
| `CoveredCtx` `true` | `covered: true` |
| `CoveredCtx` `true`, then `false` | `covered: true`, then `false` on the next render |

Everything else an effect in a moment is given (`moment`, a refusing `save` and `release`, a `followed` that does
nothing) is unchanged.

Acceptance: `engine/ui/cards/moment-covered.acceptance.test.tsx`

## Task 3. An entrance behind a cover is owed

Model: sonnet

**Files:**

- `engine/ui/cards/owed.ts` (new, pure): the reducer in the Spec.
- `engine/ui/cards/Effects.tsx` (`BoundEffect`):
  - For a card with `CardUi.entrance` and no `foldsRow`, the effect's `landing` passes through `stepOwed`.
  - When the post's run for one of its plays reaches `opened` while `covered` is true, the effect is given no
    `landing` for that play, and the play is owed.
  - While `state.giving` is a play, the effect is given `{ play: state.giving, phase: 'opened' }`.
  - A `frame` event is sent on the animation frame after `giving` is set, or on a timer where none comes (a hidden
    tab), as `Landing.tsx` ends its run.
  - The effect's own `holdLandings` calls also send `held`, so an arrival that holds the post holds the next owed one
    too.
  - A play that leaves the effect's `plays` is sent as `gone`.
  - A card with `foldsRow` is never owed: its effect is given the run's `landing` as before, covered or not.
- `engine/ui/cards/types.ts`: the comments on `CardUi.entrance` and `EffectProps.landing` say that an effect covered
  when its `opened` beat comes is given that beat once it is uncovered, one play at a time in play order, and that a
  fold's never waits.
- The builder's own test, `engine/ui/cards/entrance.test.tsx`, with a test card that has `entrance` and no
  `foldsRow`:
  - a run reaching `opened` while the post is covered gives no `landing`;
  - opening the cover gives `{ play, phase: 'opened' }`;
  - two owed plays are given one after the other, oldest first;
  - a `foldsRow` entrance card under a shut cover is given `opened` at once.

Boundary: engine/ui/cards/owed.ts

Spec:

```ts
// engine/ui/cards/owed.ts
import type { Id } from '../data/api.ts';
export interface OwedState {
  readonly owed: readonly Id[];   // plays whose beat came while covered, oldest first
  readonly giving: Id | null;     // the play whose 'opened' beat the effect is given now
  readonly covered: boolean;
  readonly held: boolean;         // the effect holds the post's landings
}
export type OwedEvent =
  | { readonly kind: 'opened'; readonly play: Id }    // the run for this play reached 'opened'
  | { readonly kind: 'covered'; readonly covered: boolean }
  | { readonly kind: 'held'; readonly held: boolean }
  | { readonly kind: 'frame' }                         // a frame has passed since `giving` was last set
  | { readonly kind: 'gone'; readonly play: Id };      // the play left the effect, or ended
export const OWED_START: OwedState; // { owed: [], giving: null, covered: false, held: false }
export function stepOwed(state: OwedState, event: OwedEvent): OwedState;
```

`stepOwed` is pure and returns the same object when nothing changes. Once every event is applied, it settles to the
first rule that fits:

| Event | Result |
| --- | --- |
| `opened`, not `covered` | unchanged (the live run gives the beat itself) |
| `opened`, `covered` | the play is appended to `owed` (once; an id already in `owed` or `giving` is not added again) |
| `covered: false` | `covered` false; then, if `giving` is null, `held` is false and `owed` is not empty, the first of `owed` moves to `giving` |
| `covered: true` | `covered` true; `giving` stays (an arrival that started runs on) |
| `held` | `held` set; on `held: false`, as `covered: false` would, the next owed play moves to `giving` if `giving` is null and not `covered` |
| `frame` | `giving` becomes null; nothing else moves on the same event |
| `frame` when `giving` is null | if not `covered`, not `held` and `owed` is not empty, the first of `owed` moves to `giving`; otherwise unchanged |
| `gone` | the play is taken out of `owed`; `giving` becomes null if it was that play |

So two owed plays A and B, uncovered, go `giving: A` → `frame` → `giving: null` → `frame` → `giving: B` → `frame` →
`giving: null`. A `held: true` between them keeps B owed until `held: false`.

How the table reads where a row is silent (the test-writer's questions, settled as the design means them):

- A play that "moves to `giving`" leaves `owed`.
- Uncovering or releasing a hold while a play is being given moves nothing. Only `frame` gives the next play, or
  `covered: false` or `held: false` when `giving` is null.
- `covered: true` only sets the flag. The next `frame` still ends the play being given.
- `gone` for the play being given ends it and moves nothing else on that event.
- An event that changes nothing returns the same object: `covered` or `held` set to the value it has, `opened` for an
  id already owed or given, `gone` for a play it doesn't know, `frame` with nothing to do, and `opened` while uncovered.

Acceptance: `engine/ui/cards/owed.acceptance.test.ts`

## Task 4. The stories

Model: inline

**Files:**

- `engine/ui/cards/Landing.board.stories.tsx`: two stories, and the file's opening list names them.
  - `Curtained`: a post that wears It's Curtains, shut. Steel Chair is played on it.
  - `CurtainOnCurtain`: the same post. A second It's Curtains is played on it.

Acceptance: by eye: in `Curtained`, Steel Chair's card is thrown over the shut curtain, hits with the pepperoni sting
and falls off, with no flood, and no chair is heard. Opening the curtain then throws the chair. In
`CurtainOnCurtain`, the card floods and opens on the new curtain, in its own fabric, shut ("1 of 2"). In a thread, As
it landed on the Steel Chair play of a curtained post shows the card over the shut curtain, with no chair until the
curtain is opened. As it landed on the It's Curtains play shows the curtain arriving shut, as before.

## Review focus

- A post that already wears plays under a shut curtain when this ships: nothing is written, so it changes only what
  a reader sees the next time a play lands there or a moment is drawn.
- `MomentEffect` now hands `covered` from its context. Every effect that waits on `covered` live now also waits in a
  moment. Check that none of them says busy (`settling`) while covered and never clears it, which would hang the
  tests that wait on `data-kb-settling` in a moment under a cover.
- A landing behind a cover changes from a cover to a tap. Check that the run still ends, and that the withheld play
  is still drawn, when the reader opens the cover mid-flight.
- An owed entrance and a new live landing on the same post: the owed play's arrival and the new run must not both be
  given to one effect at once.
- `behindCovers` for a play beyond the post (a thread card falling on a curtained post): it reads that post's own
  shut cards, so a cascade taps on the covered posts and floods on the rest.
