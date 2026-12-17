Record, written 2026-12-16.

# A play's landing: plan

Carries out `docs/plans/2026-12-16-play-landing-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-16-play-landing-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-16-play-landing-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code. Run `npm run typecheck` and `npm run build` once after the last task, with the tail in the
PR. No database, bucket or connector is touched.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Tasks 1 to 7 are engine (`engine/ui/`). Tasks 8 and 9 are Divided World's (`instances/divided-world/`).
The engine reaches the instance's sounds through `InstanceUi.landing` (Task 5) and a card's own arrival through
`CardUi.entrance`, `EffectProps.landing` and `EffectProps.holdLandings` (Task 6). No engine file names a card.

**The world.** The post is the board's; the landing is the glass's, drawn over it (the design, section 1, item 8): the
thrown card is the engine's `Postcard`, a glass piece, and the flood is a pane of the glass in the card's own color.
`landing.css` opens with `/* world: glass */`, as `postcard.css` does, and reads only glass tokens and the card's
color.

**The bench** is `docs/research/2026-12-16-play-landing/play-landing.html` (source `bench.src.html`): the look of the
throw, the hit, the flood and the fall, and the three stings' voices and shapes. Where this plan gives a number, the
number is the plan's; where it says "as the bench", the builder reads the bench's source.

**The words this plan uses.** A *landing* is one card thrown at one post. A *host* is the one component that runs a
post's landings. A play is *withheld* from a post while it has arrived and its landing has not yet shut.

## Task 1. The beats

Model: sonnet

**Files:** `engine/ui/cards/landing-beats.ts` (new), `engine/ui/cards/landing-beats.test.ts` (new).

Boundary: engine/ui/cards/landing-beats.ts

Spec:

```ts
// engine/ui/cards/landing-beats.ts
import type { Alignment } from '../../rules/types.ts';

/** `cover`: the flood covers the content area. `tap`: the card hits and falls with no flood. */
export type LandingKind = 'cover' | 'tap';

export const THROW_MS = 300;
export const FLOOD_MS = 135;
export const HOLD_MS = 280;
export const FALL_MS = 440;
export const RECEDE_LAG_MS = 53;
export const RECEDE_MS = 352;
export const CASCADE_STEP_MS = 90;
/** The longest a shut cover waits for the post's effects to settle. */
export const SETTLE_CAP_MS = 600;
/** How long a post is framed before a waiting landing starts on it. */
export const LANDING_FRAMED_MS = 300;

export interface LandingBeats {
  readonly startAt: number;   // the throw starts
  readonly throwMs: number;
  readonly hitAt: number;     // the card lands: the shake and the sting's first strike
  readonly floodMs: number;   // 0 for a tap
  readonly shutAt: number;    // the area is covered (a tap: the hit); the play is drawn from here
  readonly holdMs: number;
  readonly openAt: number;    // the card starts to fall
  readonly fallMs: number;
  readonly recedeAt: number;  // the flood starts to leave (a tap: openAt)
  readonly recedeMs: number;  // 0 for a tap
  readonly endsAt: number;    // nothing of the landing is left: the card's own entrance starts here
}
export function landingBeats(kind: LandingKind, pace: number, index?: number): LandingBeats;

export interface LandingLook {
  readonly kind: LandingKind;
  /** The played card's own face, or the engine's card back. */
  readonly face: 'card' | 'back';
  /** The flavor whose color floods and whose sting sounds; null sounds the impact alone and floods nothing. */
  readonly flavor: Alignment | null;
}
export function landingLook(
  play: { readonly faceDown?: true; readonly caught?: string; readonly untaken?: true },
  card: { readonly alignment: Alignment; readonly draws: boolean } | undefined,
): LandingLook;
```

`landingBeats(kind, pace, index = 0)`. Every duration is `Math.round(BASE * pace)` of its constant, each rounded by
itself, and every time is a sum of rounded durations:

- `throwMs`, `holdMs`, `fallMs` from `THROW_MS`, `HOLD_MS`, `FALL_MS`.
- `startAt = index * Math.round(CASCADE_STEP_MS * pace)`; `hitAt = startAt + throwMs`.
- `cover`: `floodMs` from `FLOOD_MS`; `shutAt = hitAt + floodMs`; `openAt = shutAt + holdMs`;
  `recedeAt = openAt + Math.round(RECEDE_LAG_MS * pace)`; `recedeMs` from `RECEDE_MS`; `endsAt = openAt + fallMs`.
- `tap`: `floodMs = 0`; `shutAt = hitAt`; `openAt = shutAt + holdMs`; `recedeAt = openAt`; `recedeMs = 0`;
  `endsAt = openAt + fallMs`.

| kind | pace | index | startAt | throwMs | hitAt | floodMs | shutAt | holdMs | openAt | fallMs | recedeAt | recedeMs | endsAt |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| cover | 1 | 0 (or none) | 0 | 300 | 300 | 135 | 435 | 280 | 715 | 440 | 768 | 352 | 1155 |
| cover | 0.5 | 0 | 0 | 150 | 150 | 68 | 218 | 140 | 358 | 220 | 385 | 176 | 578 |
| cover | 1 | 2 | 180 | 300 | 480 | 135 | 615 | 280 | 895 | 440 | 948 | 352 | 1335 |
| cover | 0.5 | 1 | 45 | 150 | 195 | 68 | 263 | 140 | 403 | 220 | 430 | 176 | 623 |
| tap | 1 | 0 | 0 | 300 | 300 | 0 | 300 | 280 | 580 | 440 | 580 | 0 | 1020 |
| tap | 0.5 | 0 | 0 | 150 | 150 | 0 | 150 | 140 | 290 | 220 | 290 | 0 | 510 |
| tap | 1 | 3 | 270 | 300 | 570 | 0 | 570 | 280 | 850 | 440 | 850 | 0 | 1290 |
| cover | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| tap | 0 | 4 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |

Invariants, for every kind, every pace of 0, 0.5, 0.7, 1 and 2, and every index from 0 to 5:
`startAt <= hitAt <= shutAt <= openAt <= recedeAt`, `recedeAt + recedeMs <= endsAt`, and every field is a whole number
of at least 0.

The constants are exactly the numbers above.

`landingLook(play, card)`, the first row that matches:

| play | card | result |
| --- | --- | --- |
| `faceDown: true` (whatever else) | any, or undefined | `{ kind: 'tap', face: 'back', flavor: null }` |
| any | undefined (a card this machine does not have) | `{ kind: 'tap', face: 'back', flavor: null }` |
| `caught` set | `{ alignment: A, draws: any }` | `{ kind: 'tap', face: 'card', flavor: A }` |
| `untaken: true` | `{ alignment: A, draws: any }` | `{ kind: 'tap', face: 'card', flavor: A }` |
| none of those | `{ alignment: A, draws: false }` | `{ kind: 'tap', face: 'card', flavor: A }` |
| none of those | `{ alignment: A, draws: true }` | `{ kind: 'cover', face: 'card', flavor: A }` |

for each `A` of `'sweet'`, `'salty'`, `'pepperoni'`.

The builder's tests, each driven red first: the table's first row; a pace of 0.7; `landingLook` for a face-down play of
a drawing card.

Acceptance: `engine/ui/cards/landing-beats.acceptance.test.ts`

## Task 2. The store of landings

Model: sonnet

**Files:** `engine/ui/cards/landings.ts` (new), `engine/ui/cards/landings.test.ts` (new).

Boundary: engine/ui/cards/landings.ts

Spec:

```ts
// engine/ui/cards/landings.ts
import type { Id } from '../data/api.ts';
import type { Plays } from './plays.ts';

export type LandingPhase = 'flying' | 'covered' | 'opened';

/** A play that arrived live. `home` is the post it was played on, or, `beyond`, the character, thread or board. */
export interface Arrival { readonly play: Id; readonly home: Id; readonly beyond: boolean }

/** The landing running on a post. `index` is its place in a cascade, from 0; `lead` is whether it sounds the sting. */
export interface LandingRun { readonly play: Id; readonly index: number; readonly lead: boolean; readonly phase: LandingPhase }

/** What a post's drawing reads: the plays not to draw yet, and the landing running on it. */
export interface PostLanding { readonly withheld: ReadonlySet<Id>; readonly run: LandingRun | null }

export interface Landings {
  /** A post's host is on the page. `homes` are the ids a play beyond a post reaches this post by (its author, its thread, its board); `rank` orders hosts top to bottom, least first. Returns the way to leave. */
  join(post: Id, host: { readonly homes: readonly Id[]; readonly rank: number }): () => void;
  framed(post: Id, framed: boolean): void;
  /** While any key holds a post, no landing starts on it. */
  hold(post: Id, key: string, held: boolean): void;
  arrive(arrival: Arrival, options?: { readonly again?: true }): void;
  shut(post: Id): void;
  open(post: Id): void;
  done(post: Id): void;
  state(post: Id): PostLanding;
  subscribe(post: Id, listener: () => void): () => void;
}
export function createLandings(): Landings;
/** The landings of a play store: the same object each time for the same store, another for another. */
export function landingsOf(plays: Plays): Landings;
```

A host is **ready** when it is joined, its last `framed` was `true`, no key holds it, and it has no run. A host that
has just joined is not framed. A post has one host at a time.

**`state` and `subscribe`.**
- A post nothing is known of has `{ withheld: (empty), run: null }`.
- `state(post)` returns the same object, by identity, until that post's state changes, and a different object after.
- A listener is called when its post's state changes, and not when only another post's does. After the returned
  function is called it is not called again.

**A play on a post** (`beyond: false`; `home` is the post).
- With no host joined for `home`, `arrive` does nothing, and a later `join` does not bring it back.
- With a host joined, the play is in `state(home).withheld` at once. If the host is ready a run starts at once:
  `{ play, index: 0, lead: true, phase: 'flying' }`. If not, the play waits, withheld.
- Waiting plays start one at a time, in the order they arrived, each when the host becomes ready (by `framed(post,
  true)`, by the last `hold` being released, or by `done` ending the run before it).

**The run.**
- `shut(post)`: a `flying` run becomes `covered`, and its play leaves `withheld`. Anything else: nothing.
- `open(post)`: a `flying` or `covered` run becomes `opened`, and its play is not in `withheld`. Anything else: nothing.
- `done(post)`: the run, in any phase, ends: `run` is `null` and its play is not in `withheld`. The next waiting play
  starts if the host is ready. With no run: nothing.
- `framed(post, false)` and `hold(post, key, true)` during a run change nothing of it; they only stop the next start.
- Two keys holding a post: it is held until both are released. Releasing a key that does not hold does nothing.

**Once.** A play that has arrived is ignored if it arrives again, while it waits, runs or after it is done. With
`{ again: true }`, a play whose landing is done arrives as if new; one that is waiting or running is still ignored.

**A play beyond a post** (`beyond: true`). Its hosts are the joined hosts whose `homes` include `home`.
- No such host: nothing.
- The play is withheld on every one of them.
- If one or more are ready, they are the cascade: in ascending `rank`, the first gets `index: 0, lead: true`, the next
  `index: 1, lead: false`, and so on, each `flying` at once. On every other host of the play it leaves `withheld` at
  once and never runs there.
- If none is ready, it waits, withheld, on all of them. It then takes its turn on each of them in arrival order with
  that host's other waiting plays. On the first of them where its turn comes while the host is ready, it runs:
  `index: 0, lead: true`, and at that moment it leaves `withheld` on every other host and never runs there.
- A host that joins after the arrival is not one of its hosts.

**Leaving.** The function `join` returned takes the host away: `state(post)` is the empty state again, its run and its
waiting plays are dropped, and a later `join` of that post starts with nothing. A play beyond a post that was waiting
goes on waiting on its other hosts.

**Read as** (the test-writer's readings of this spec, kept): a call that changes nothing (`shut` on a covered run,
`open` on an opened one, `done` with no run) leaves `state(post)` the same object. A play beyond a post that waits on
a host behind that host's earlier play runs there at that play's `done`, unless its turn came first on another host,
which takes it off this one. The tests hold that a listener is called at least once for a change, not how often.

**Not decided, and held by no test:** a second `join` for a post that has a host, or a leave called twice or after a
re-join; whether leaving calls the post's listeners; `again` for a play beyond a post. The build's host joins once and
leaves once, and only a moment's own play arrives with `again`, on its one host.

**`landingsOf`**: two calls with one store return the same `Landings`; two stores get two. It makes no play store and
calls nothing on the one it is given.

Cases the table of readiness must cover (each a test): framed then arrive; arrive then framed; arrive while held then
released; two arrivals on one post, the second starting only at `done`; a second arrival while the first runs stays
withheld through the first's `shut` and `open`; a cascade of three hosts joined in an order other than their ranks,
with a fourth unframed; a beyond play with none ready, then the second-ranked host framed first.

The builder's tests, each driven red first: a run starts when framed; `shut` then `done`; the cascade's order; leaving
mid-run.

Acceptance: `engine/ui/cards/landings.acceptance.test.ts`

## Task 3. The play store says which plays arrived

Model: sonnet

**Files:** `engine/ui/cards/plays.ts` (`Plays.add`'s options and its doc; `createPlays`' `add`),
`engine/ui/cards/plays.test.tsx`.

Boundary: engine/ui/cards/plays.ts, engine/ui/cards/landings.ts

Spec:

```ts
// engine/ui/cards/plays.ts
export interface Plays {
  // as on main, but:
  add(acts: readonly Act[], options?: { readonly older?: true; readonly arrived?: true }): boolean;
}
```

`add(acts, { arrived: true })` does everything `add(acts)` does and returns what it returns (`[holds]`). Besides, for
each Act in `acts` that puts a play in the store that the store did not hold before this call, it calls
`landingsOf(plays).arrive({ play: <the play's id>, home: <homeOf(the play)>, beyond: <the play has a reach> })`, where
`plays` is the store itself. In the terms of `engine/ui/cards/landings.ts` (Task 2), with a host joined and framed for
the home:

| the call | the landing |
| --- | --- |
| a `card` Act on post P, `{ arrived: true }` | `state(P).run` is `{ play: the Act's id, index: 0, lead: true, phase: 'flying' }` |
| the same Act, no options | no run; `state(P).withheld` is empty |
| the same Act, `{ older: true, arrived: true }` | no run; nothing withheld |
| the same Act added by a plain `add`, then again with `{ arrived: true }` | no run: the play was not new |
| the same Act twice in one `{ arrived: true }` call, or in two | one landing: after `done(P)` there is no run |
| a `card_end` for a play the store holds, `{ arrived: true }` | no run, and the play is marked reversed as on main (`[holds]` for the mark) |
| a `card_end` that arrives first, then its play with `{ arrived: true }` | no run: a play that arrives already ended does not land |
| a `set` Act (a card set face down) on P, `{ arrived: true }` | a run whose `play` is the set's id |
| a `card` Act of a play beyond a post (a thread's), `{ arrived: true }`, with a host whose `homes` hold the thread's id | that host's run is the play, `index: 0, lead: true` |
| two different `card` Acts on P in one `{ arrived: true }` call | the first runs; the second is in `withheld` and runs after `done(P)` |

A spring, a take-back, an `open_gift` and any Act that is no play arrive nowhere, with or without the option. A play
that arrives marked untaken lands as any play.

With no host joined, `add(acts, { arrived: true })` changes nothing a host could later see: a host that joins after it
has the empty state.

The test is a `.tsx` run by vitest, since `plays.ts` imports a `.tsx` module that node's own runner cannot load. A
thread's play is a `card` Act whose payload names `reach: 'thread'`, the thread and its `ends`, as `playOf` reads it;
its home is the thread's id.

The pack carries one `stub-patch` on `engine/ui/cards/plays.ts`: the `add` signature's options gain
`readonly arrived?: true`, and nothing else changes, so the store behaves on the base as it does on main.

The builder's tests, each driven red first: the first row; the `older` row; the row of a play ended before it arrived.

Acceptance: `engine/ui/cards/plays.arrived.acceptance.test.tsx`

## Task 4. A withheld play is not drawn, and the live paths say "arrived"

Model: sonnet

**Files:**
- `engine/ui/cards/useLanding.ts` (new): `usePostLanding(plays: Plays, post: Id): PostLanding`
  (`useSyncExternalStore` over `landingsOf(plays)`), and `drawnNow(plays: readonly CardPlay[], withheld:
  ReadonlySet<Id>): readonly CardPlay[]`, which returns its argument itself when nothing is withheld.
- `engine/ui/cards/Effects.tsx`, `PostEffects`: the layers' `acting` lists leave out the post's withheld plays, on the
  post's own layer and on the three above it, as `hidden` (the rewind's) is left out today. What reads the plays for
  what they are (`useTails`, the drives, `lingering`, the count) is not changed. `MomentEffects`: `counted` and
  `parts.above` leave out what `landingsOf(store)` withholds on `moment.version.id`.
- `engine/ui/thread/fold.tsx` (`useRowFolding`'s `own`), `engine/ui/thread/cover.tsx` (`useRowCovering`'s `here`),
  `engine/ui/thread/fill.tsx` (`useRowFilling`'s `own`): each drops the withheld plays before it decides.
- `engine/ui/cards/Marks.tsx` (`PostMarks`, where `markedPlays` is given `here.billed`): the withheld plays are left
  out of the marks.
- The live `add` calls gain `{ arrived: true }`: in `engine/ui/thread/Thread.tsx`, each `plays.add` in the thread
  channel's listener that adds a `card` or `set` Act and the one in `subscribeReach`'s `onPlay` (never the `card_end`
  branches); in `engine/ui/cards/PlayForm.tsx`, `landed` and `look`; in `engine/ui/cards/play.tsx`, `submitCompose`;
  in `engine/ui/spin/Origin.tsx`, the live listener's `card` branch. The reads do not: `hydrate`, `readPlays`,
  `readAbove`, `Origin.tsx`'s two reads, `PostEffects`' re-read of a post's plays, `FrontDoor.tsx`, `Board.tsx`.

With no host on the page (this task alone) every arrival is ignored, so nothing on a screen changes yet.

The builder's tests, each driven red first: `drawnNow` keeps identity with nothing withheld; a `PostEffects` rendered
over a store whose landings withhold a play (a host joined by hand, unframed) draws the words without that play's
effect, and with it after `shut`; the same for a fold's bar (`useRowFolding`) and a mark; the thread listener's `card`
Act reaches `landingsOf(plays)` (a host joined by hand sees a run), and a page's read does not.

Acceptance: by eye: with Tasks 1 to 4 alone, a thread, an ORIGIN box and the front door draw and play exactly as on
main: a card played on a post appears at once with its effect and its mark.

## Task 5. The host and the cover

Model: sonnet

**Files:**
- `engine/ui/types.ts`: `InstanceUi.landing?: { readonly throws: Partial<Record<Alignment | 'back', string>>;
  readonly hits: Partial<Record<Alignment | 'back', string>> }`, each a key of `sounds.slots`, with a doc comment: a
  sound it names nothing for is silent, and an instance with none has silent landings.
- `engine/ui/cards/Landing.tsx` (new), `engine/ui/cards/landing.css` (new), `engine/ui/cards/Landing.test.tsx` (new),
  `engine/ui/cards/Landing.board.stories.tsx` (new).
- `engine/ui/cards/Effects.tsx`: `PostEffects` renders `<Landing>` as a sibling after what it returns on every path
  (the early return with plain words too), so a first play arriving remounts no words.
- `e2e/play-landing.spec.ts` (new).

**What the host does.** One `Landing` for each `PostEffects`. It finds its content area (`bodyOf`) and its row
(`rowOf`, `engine/ui/cards/body.ts`).

1. **Joins** `landingsOf(plays)` for `post.id` in a layout effect, with `homes` the post's character, its thread and
   `board` where each is known, and `rank` the post's place on the page top to bottom (its `createdAt` in ms serves),
   and leaves on unmount.
2. **Says when it is framed.** `watchFramed` (`engine/ui/cards/framed.ts`) on the content area: `framed(post, true)`
   once it has been framed for `LANDING_FRAMED_MS` without a break, `framed(post, false)` at once when it is not. So a
   post the reader is already looking at lands a play the moment it arrives, and one scrolled to waits 300ms.
3. **Runs a run.** On a run with phase `flying` it reads `landingLook` (the play from the store; the card's rules from
   `instance.cards`; `draws` is whether the card's `CardUi` has an `Effect` or a `drawnBy`, and the play acts on the
   post, `actsOnPost`, or is beyond it) and `landingBeats(look.kind, feel.pace, run.index)`, and plays, by the bench:
   - **The card.** `Postcard` with the card's face (`faceOf`), or `PostcardBack` with the instance's back, in a layer
     over the whole row and above every row cover (`rowZ`, `engine/ui/thread/cover.tsx`), not clipped. From `startAt`
     for `throwMs` it comes from scale 3.2, turned -22 degrees and clear, to scale 1 at -5 degrees, eased in
     (`cubic-bezier(0.5, 0, 0.9, 0.4)`), centered on the content area at 45% of its height; at `hitAt` it squashes
     (1.06 by 0.94) for 160ms; from `openAt` for `fallMs` it drops by 170% of its own height, turning to 28 degrees,
     clear over the last 15%. Its width is 168px, or 42% of the content area's width where that is less.
   - **The flood** (`cover` only). A layer in the content area, `inset: 0`, above the ink and the lifted controls
     (`[data-kb-over-ink]`), clipped to the area: a pane of the glass in the card's own color, as the bench's
     `.flood`. It takes `--kb-card-color` from `face.art.color` (as `Postcard` does) and draws, from the glass's
     tokens alone: the card's color mixed 78% into `--kb-glass-ground` under the light's highlight from above
     (`--kb-glass-light`) and `--kb-glass-violet` from the floor; a frost behind it, `backdrop-filter` with the pane
     kind's blur and saturate (`--kb-glass-pane-blur`, `--kb-glass-pane-saturate`), and none where the browser
     cannot blur (`data-kb-pane-solid` on the root, as `engine/ui/glass/base.css` does) or under the high key, where
     the fill is the card's color unmixed with no highlight (the fill alone hides the words, so nothing else changes);
     under forced colors, `Canvas`; its top edge
     (`--kb-glass-edge-hi`); and along that edge the glass's seam, `--kb-glass-seam-dim` at its ends, `-mid`, and
     `-hot` at its middle with the bloom over it (`--kb-glass-bloom`), which rides down as the flood leaves. From `hitAt` for
     `floodMs` a circle opens from the card's center to past every corner; from `recedeAt` for `recedeMs` its top edge
     falls to its foot (`inset(100% 0 0 0)`).
   - **The shake.** At `hitAt`, where `run.lead`, the content area moves by `translate` (the property, never
     `transform`) through the bench's five frames for 220ms. Nothing fixed is inside a content area; if the build
     finds otherwise it shakes nothing and says so in the PR.
   - **The sounds**, through `useSound`, only where `run.lead`: `ui.landing.throws[flavor ?? 'back']` at `startAt`
     with `rate: 1 / feel.pace` and no caption; `ui.landing.hits[flavor ?? 'back']` at `hitAt`. Both in the group
     `landing` with `voices: 2`.
   - **The store.** `shut(post)` at `shutAt`. Then the open waits: unless the landing card's `CardUi.entrance` is set
     (Task 6), the host holds everything from `openAt` on until the post's settling store (`PostEffects`' `settles`)
     is not busy, for at most `SETTLE_CAP_MS`. Then the fall, and at its end `open(post)`, and `done(post)` on the
     next animation frame, so an effect sees `opened` before the run is gone.
4. **Ends on a press or a key.** A `pointerdown` or a `keydown` inside the post's row during a run (a listener that
   takes nothing from the event) ends it at once: every animation cancelled, the layers gone, `open(post)` and
   `done(post)`, and no sound still ahead is played.
5. **At rest.** With the feel off or motion reduced (`useFeel` is null, or `useMotionReduced`), a run is `shut`,
   `open` and `done` in the same tick with nothing drawn, and where `run.lead` the hit plays with `gain: 0.6`.
6. **Leaves nothing.** The layers are mounted for a run and unmounted at its end; no inline style, attribute or
   animation is left on the row or the area. Both layers are `aria-hidden` and take no pointer.
7. **Warms.** `useWarmSounds` with every key `ui.landing` names, from every host alike.

**Stories**, `Boards/NN Landing` (the next free number), each a fake world that plays a card through the fake's
`playCard` after mount, as the effects' stories do: a drawing card of each flavor; a card with no effect; a face-down
set; a second play on a post that wears one; a play on a thread with three posts in view (the cascade); the ORIGIN
box; Snappy; Off; and a phone twin of the first.

The builder's tests, each driven red first, with fake timers and a store driven by hand: the host joins and leaves;
a run draws the card and, for `cover`, the flood, and neither for a rest; `shut` is called at `shutAt` and `done` after
`endsAt`; a busy settling store delays the fall and the cap ends the wait; a `pointerdown` ends the run and leaves no
layer; the throw's and the hit's keys are asked of `useSound` for a lead and not for `lead: false`; a face-down play
asks for `back` and draws `PostcardBack`. `e2e/play-landing.spec.ts`: on a story route, a play arriving on a framed
post puts the card's layer in the row and takes it out again, and the post wears the effect after; with reduced motion
no layer appears.

Acceptance: by eye: in the `Boards/NN Landing` stories with game sounds on, each landing reads as the bench's thrown
card does: the played card's own face comes in from outside the frame, hits, a frosted pane of the glass in the card's
color fills the content area border to border, the board's words blurred out under it, and the card falls out through the foot with the flood following, opening on the post with the
effect already whole (Whoops! shows no flat frame). A card with no effect hits and falls with no flood and its mark is
in the header. A face-down set throws the card back with no color. The second play lands over the first's effect. The
cascade runs top to bottom with one sting. The ORIGIN box's flood fills its own area. Snappy is the same in half the
time; Off changes the post at once with the hit alone. A click on the post mid-landing ends it and does what the click
was aimed at.

## Task 6. A card's own part

Model: sonnet

**Files:** `engine/ui/cards/types.ts`, `engine/ui/cards/Effects.tsx` (`BoundEffect`, `MomentEffect`),
`engine/ui/thread/fold.tsx` (`useRowFolding`), and their tests.

- `CardUi.entrance?: true`: the card draws its own arrival. Its effect is given `EffectProps.landing`; a shut cover
  does not wait for it to settle (Task 5); and where it also folds the row, the row is open through its landing.
- `EffectProps.landing?: { readonly play: Id; readonly phase: 'covered' | 'opened' }`: given to the effect of a card
  with `entrance` while the post's run is one of its plays and the run's phase is `covered` or `opened`; absent at
  every other time. `opened` is the card's beat: the engine's landing has ended and nothing of it is drawn. The doc
  comment says that an effect starts its arrival on the change to `opened`, that it may run on after the prop is gone,
  and that with motion off no phase is ever seen.
- `EffectProps.holdLandings: (held: boolean) => void`: bound in `BoundEffect` to `landingsOf(store).hold(post.id,
  '<reach>:<card key>', held)`, stable for the pair, released when the effect unmounts, as `useSettle` clears a busy
  mark. In a moment and in History it does nothing.
- `useRowFolding`: the row is drawn open (`folded` true, which is this hook's word for open) while the post's run is
  a play of a card with both `foldsRow` and `entrance` and its phase is `flying` or `covered`. At `opened`, or with no
  run, it is the reader's own state as today. So the play is un-withheld at `shut` with the row open, which moves
  nothing (`useFoldMotion` runs only on a change of `open` while the fold is worn), and at `opened` the row shuts by
  the fold's own close motion.

The builder's tests, each driven red first: an effect of a card with `entrance` is given `landing` at `covered` and
`opened` and not before or after, and an effect of a card without it never is; `holdLandings(true)` stops a start and
an unmount releases it; a folding card with `entrance` has `fold.open` true at `covered` and false at `opened`.

Acceptance: by eye: nothing in the stories changes with this task alone (no card says `entrance` until Task 9).

## Task 7. "As it landed" plays the landing

Model: sonnet

**Files:** `engine/ui/cards/Moment.tsx` (`MomentView`), `engine/ui/cards/Effects.tsx` (`MomentEffects`),
`engine/ui/spin/Origin.tsx` (`CharacterMoment`), their tests, and `instances/divided-world/ui/OriginEffects.board.stories.tsx`
or the story beside it that shows a play-spun box.

- `MomentEffects` gains `lands?: Id`: the moment's own play. `MomentView` passes `play.id` when it has no `source`
  (so "As it was spun" passes none), and `CharacterMoment` the same where it shows the play's own moment.
- `MomentEffects` renders a `Landing` (Task 5) over the moment's store, with the moment's version as its post and
  `at` as its clock. In a layout effect that runs after the host's join (a child's layout effect runs first), where
  `lands` is given, it calls `landingsOf(store).arrive({ play: lands, home, beyond }, { again: true })`, with `home`
  and `beyond` the play's own. Each run of the moment (the Lens's Reset remounts `MomentEffects` by its key) arrives
  again, so Reset replays.
- The moment's row (`useMomentRow` in `engine/ui/thread/row.tsx` gives `usePostRow` the moment's store) withholds
  with it through Task 4, and its fold is open through the landing through Task 6.
- Nothing is saved or sent, as in every moment. A moment that failed to read, or is still loading, has no
  `MomentEffects` and lands nothing.

The builder's tests, each driven red first: a `MomentView` of a play draws its moment first without the play's own
effect, and with it after the run's `shut`; one with a `source` draws it whole from the first frame and no run starts;
a Reset starts a second run.

Acceptance: by eye: pressing "As it landed" on a Whoops! in a thread shows the post as it was before that splat (an
earlier layer still there), then the card thrown and the splat revealed, once; Reset plays it again; Back to now
returns to the live post with no landing. Opening a thread spun from a card play plays the landing in its ORIGIN box
when the box is framed; a thread spun from a post that wears effects plays none.

## Task 8. The eight sounds

Model: sonnet

**Files:** `instances/divided-world/ui/sounds/landing/make.mjs` (new) and the eight WAVs it writes beside it,
`instances/divided-world/ui/landing-sounds.test.ts` (new, shaped as `ui/event-sounds.test.ts`),
`instances/divided-world/ui/sounds/sounds.json`, `instances/divided-world/ui/sounds.ts`,
`instances/divided-world/ui/landing-sounds.ts` (new), `instances/divided-world/ui/index.ts`,
`instances/divided-world/ui/credits.ts`.

- **The script** is shaped as `ui/sounds/event/make.mjs`: the same `Scene` voices (`whoosh`, `steel`, `pane`, the
  sub's thump, the latch's click), the same room, compressor, seed scheme, 32,000 Hz mono 16-bit, a tail cut at -60 dB,
  one scale for the set. It writes:
  - `landing-throw-sweet.wav`, `-salty`, `-pepperoni`, `-back`: air alone, 300ms, by the bench's `lead` sweeps (sweet
    1400 to 5200 Hz, salty 3200 to 500, pepperoni 700 to 4200; the back's is salty's at half the level).
  - `landing-hit-sweet.wav`, `-salty`, `-pepperoni`: the thump and click at 0, then the bench's strikes (`STINGS.sweet`,
    `SALTY['7b5']`, `STINGS.pepperoni` in `docs/research/2026-12-16-play-landing/bench.src.html`: root, gap, ring,
    bright, body, and each strike's beat, semitone, level and material), then the chord's tones together in glass an
    octave up one beat after the last strike (two octaves up for salty, whose root is D3). Sweet's five sparkle
    strikes are drawn from the file's seeded generator.
  - `landing-hit-back.wav`: the thump and the click alone.
- **The test**, driven red first: two runs write the same bytes as the committed files; each is the format above and
  under 300 KB; each hit's first strike is at 0; the three flavors' hits differ; the back's has no pitched strike
  (its energy above 400 Hz is gone within 60ms).
- **The slots** in `sounds.ts`, on the game bus, `incidental`, each hit's ink the glass's color for its flavor, since
  the caption bar is the glass's: sweet's `var(--kb-glass-sweet)`, salty's `var(--kb-glass-salty)`, and pepperoni's
  `'#d24a2c'`, the color Divided World's pepperoni cards are drawn in, as a named constant in `landing-sounds.ts` (the
  glass has no pepperoni token; the design, section 1, item 8); the back's and the throws' the caption's default ink: `landing.throw-<flavor>` and
  `landing.hit-<flavor>`. Draft captions, for the owner's review in the PR: "A sweet card lands", "A salty card
  lands", "A pepperoni card lands", "A card lands face down"; the throws', which are played uncaptioned, "A card is
  thrown".
- **The map**, `landing-sounds.ts`: `export const landing: NonNullable<InstanceUi['landing']>`, `throws` and `hits`
  each naming the four slots, registered in `ui/index.ts` beside `eventBand`.

Acceptance: by eye: in the `Boards/NN Landing` stories with game sounds on, sweet's hit is a rising glass major
seventh, salty's a low steel root and a climb to the flat fifth, pepperoni's the suspended fourth in steel under
glass, each on the card's hit with air before it, in the same voice as a reveal's hit and at a level beside a card's
own sounds; the face-down card makes a thump and no chord. (By ear; the owner says what to change.)

## Task 9. Below the Fold slams shut, Present For You holds the line, Whoops! says it is settling

Model: sonnet

**Files:** `instances/divided-world/ui/cards/below-the-fold/ui.ts`, `instances/divided-world/ui/below-the-fold/Effect.tsx`
and its test, `instances/divided-world/ui/present-for-you/Effect.tsx` and its test,
`instances/divided-world/cards/whoops/Effect.tsx` and its test, and the three cards' board stories.

- **Below the Fold.** Its `CardUi` gains `entrance: true`. Through Task 6 the row is open under the cover and shuts at
  `opened`, and `FoldedWords` already plays the close take and jolts on a change of `open` it saw. Two changes: a
  mount, or a change of `open`, that happens while `landing` is given is not the reader's press, so it does not call
  `followed()`; and the header comment says a landing is the one change of `open` no press made. With motion off the
  post is found folded, with the engine's hit and no slam. Closes #1687.
- **Present For You.** `open`'s `thread?.plays.add([answer.value.gift])` gains `{ arrived: true }`. The effect calls
  `holdLandings(true)` when its open is answered and `holdLandings(false)` when the box is gone (the memory's `gone`),
  on a refusal, and under reduced motion at once, so the gift is thrown as the box fades on the opener's screen. Every
  path that ends the unwrap releases the hold; the test drives each. Another reader's screen has no unwrap and lands
  the gift when the channel brings it.
- **Whoops!.** The effect says `settling(true)` while any band on screen shows its stand-in (`pic.grid === null`) and
  `settling(false)` when none does, on every path (a band leaving the view, a moment, unmount). If it already does,
  the task adds the test alone.

The builder's tests, each driven red first: Below the Fold's effect given `landing` and a change of `open` to shut
plays the close take, jolts and does not call `followed`; Present For You holds from the answer until the box is gone
and on each early end; Whoops! is busy while a band has no picture.

Acceptance: by eye: in the stories, a Below the Fold played on a post in view throws its card, the flood opens on the
post unfolded with its bar, and the post slams shut at once with the fold's own motion, its slam sound and the jolt;
"As it landed" on it does the same and Reset repeats it. Opening a Present For You that holds a Move plays the whole
unwrap and then the gift is thrown at the post as the box fades. A Whoops! landing never shows flat circles.

## Review focus

- A withheld play is withheld only from drawing: the Lens's list, the counts, the stack checks on the next play and
  `PlayForm`'s `look` all still hold it.
- Every path that puts a play in `withheld` takes it out: a host that unmounts, a page change mid-landing, a thread
  re-read, strict mode's second mount, a play ended by an admin while it waits.
- A page's read and a re-read after the channel rejoins never land a play; the caster's own answer and the channel's
  copy of the same Act land it once.
- Nothing is computed from who cast: the caster's screen and a stranger's run the same code with the same inputs, and
  a face-down play asks for no flavor's color or sound.
- A press during a landing reaches what it was aimed at, and focus is where it was; nothing is inert and nothing is
  out of a screen reader's tree at any phase.
- At rest nothing is left on the row or the content area: no layer, style, attribute or animation, and no `transform`
  at any time on an element that holds a fixed Lens or popover.
- A thread of many posts: every host watches its frame through the one shared observer, a scroll measures only the
  areas in the window, and a cascade starts only on what is framed.
- The moment's landing changes nothing the moment saves or sends, and a moment drawn in History or "As it was spun"
  starts none.
- Present For You's hold is released on every path, so no post is left unable to land a play.
- Sounds: two landings at once do not cut each other off or exceed two voices, and a cascade sounds once.
- The flood's frost is a `backdrop-filter` on each post in a cascade at once: on a thread of many posts in view, the
  frames it costs on a phone, and that the fill alone still hides the words where the frost is not drawn.
