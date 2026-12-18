Record, written 2026-12-18.

# Effect bands: plan

Carries out `docs/plans/2026-12-18-effect-bands-design.md` (issue #1828). One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-18-effect-bands-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-18-effect-bands-acceptance`). The PR says `Closes #1828`.

Every task goes test first: the builder's own failing test, its red run, then the code. During a task, run only the
tests for the changed code. Run `npm run typecheck` and `npm run build` once after the last task, and put the tail in
the PR. No database, bucket or connector is touched.

**Release order.** No migration, and no setting changes shape: one release.

**The layers.** Tasks 1 and 2 are engine (`engine/ui/cards/effect-bands.ts` and the content areas' CSS) and name no card.
Tasks 3 to 6 are Divided World's: each card's effect says which band each of its pieces is in, through `useBand`.

**The world.** No screen or flow is added. The change is to how effects on a post stack.

**Ways out, masks.** No state is added. Nothing is read or sent: the order is computed from each play's public
`playedAt` and id.

## The owner's answers during the build (2026-12-18)

Three questions the build raised were answered by the owner and built in the same PR (#1909). The design's sections
3.1 and 3.2 say each in full.
- #1910: a takeover that moves the words says so through `BandPlace`, and `useBand` moves the slot with them, the same
  element, so nothing in it remounts. Task 2's spec below carries the amendment.
- #1911: what the engine lifts over the ink (`data-kb-over-ink`) stands at z-index 15, between `surface` and `thrown`;
  a moment's ring, tag and list at 16. The ORIGIN box, asked after separately, stands at 35, over `air` and under
  `screen`: falling effects on the opening post pass under it (`engine/ui/thread/thread.css`; `e2e/origin-effects.spec.ts`
  test 11). What a reader catches stands over the box in a sixth band, `reach`, at 37 under `screen`, and Heads Will
  Roll's heads are drawn there (test 11b). Task 1's `EFFECT_BANDS` and `BAND_Z` name six bands, by the acceptance
  amendment `amendments/01-effect-bands.acceptance.test.tsx`.
- #1912: one slot shared by all of a card's plays on a post, keyed by the earliest and kept for the effect's life, is an
  engine ability, `useSharedBand`. Steel Chair is its first user.

## Task 1. Bands and slots: `effect-bands.ts`

Model: sonnet

**Files:** `engine/ui/cards/effect-bands.ts` (new), `engine/ui/cards/effect-bands.test.tsx` (new). The header comment carries the
design's section 3 reasoning (why an engine-owned layer and not a z-index on each piece) and points to the design.

Boundary: engine/ui/cards/effect-bands.ts

Spec:

```ts
// engine/ui/cards/effect-bands.ts
import type { Id } from '../data/api.ts';
/** The bands an effect's piece can be drawn in, bottom to top. The words are the content area's own flow, between `ground` and `surface`. */
export type EffectBand = 'ground' | 'surface' | 'thrown' | 'air' | 'screen';
export const EFFECT_BANDS: readonly EffectBand[]; // exactly ['ground', 'surface', 'thrown', 'air', 'screen'] (six since the amendment: 'reach' between 'air' and 'screen')
/** Each band layer's z-index in its content area. */
export const BAND_Z: Readonly<Record<EffectBand, number>>; // exactly { ground: -1, surface: 10, thrown: 20, air: 30, screen: 40 }
/** Which piece a slot is for: the play (its id and its `playedAt`), the piece's name where one play draws two pieces in one band, and `beneath` for a card drawn lowest in its band. */
export interface SlotKey { readonly play: Id; readonly at: string; readonly piece?: string; readonly beneath?: boolean }
/** The slot for `key` in `band` of `area`, made (with the band's layer) if there is none. Asking again for the same band, play and piece returns the same element and counts one more hold. */
export function bandSlot(area: HTMLElement, band: EffectBand, key: SlotKey): HTMLElement;
/** Drops one hold on a slot `bandSlot` returned. The slot is removed when its holds reach zero, and its layer when the layer has no slot left. A drop on a slot already removed does nothing. */
export function dropSlot(slot: HTMLElement): void;
```

- The layer for a band is a direct child of `area`: a `div` with `data-kb-band` equal to the band's name. There is at
  most one for each band in an area. Its inline style has `position: absolute`, `inset: 0`, `pointer-events: none` and
  `z-index` equal to `BAND_Z[band]` (as a string, `'-1'`, `'10'` and so on). Its `top`, `right`, `bottom` and `left`
  are each `'0px'` (set one by one, not through the `inset` shorthand).
- The `ground` layer is inserted as `area`'s first child. Every other band's layer is appended after `area`'s existing
  children, when it is made. Making a layer never moves or removes any other child of `area`.
- A slot is a `div` with the attribute `data-kb-band-slot` (value `''`), a child of its band's layer. Its inline style
  has `position: absolute`, `top`, `right`, `bottom` and `left` each `'0px'`, and `pointer-events: none`, and no
  `z-index`. It carries `data-kb-play` equal to
  `key.play`, and `data-kb-piece` equal to `key.piece` where one is given.
- Same slot: two calls with the same `band`, `key.play` and `key.piece` (absent counts as one value) return the same
  element. A different piece, play or band gives a different element. The same play and piece in two different areas
  gives two elements. A slot's identity is band, play and piece alone: a later call with the same three and a different
  `at` or `beneath` returns the same element, counts a hold, and does not move it.
- Areas are independent: dropping a slot of one area never touches a slot or a layer of another, whatever its key.
- Holds: a slot asked for twice stays after one `dropSlot` and is removed after the second. The band's layer is
  removed from `area` when its last slot is removed. Other bands' layers are untouched by it.
- `dropSlot` on an element already removed, or called more times than it was held, does nothing and throws nothing.
- Order within a layer (the slots' DOM order, first is painted lowest): slots with `beneath: true` first, then by `at`
  ascending (an ISO time string, compared as a string), then by `play` ascending, then by `piece` ascending (absent
  before any name). The `beneath` slots are ordered among themselves by the same `at`, `play` and `piece`. A slot made later is inserted at its place in that order, not appended.
  - Example: slots asked in this order: `{play: 'b', at: '2026-01-02'}`, `{play: 'a', at: '2026-01-01'}`,
    `{play: 'c', at: '2026-01-03', beneath: true}`, `{play: 'a', at: '2026-01-01', piece: 'lid'}`. The layer's
    children are then c, a, a/lid, b.
- `bandSlot` reads no other DOM than `area` and its band layers. It never sets anything on `area` itself.

Acceptance: `engine/ui/cards/effect-bands.acceptance.test.tsx`

## Task 2. The hook and the content areas: `useBand`

Model: sonnet

**Files:** `engine/ui/cards/effect-bands.ts` (`useBand`), `engine/ui/cards/effect-bands.test.tsx`; the CSS that marks the content
areas positioned and isolated: the rule goes once, on `[data-kb-content-area]`, in the stylesheet the thread, the
front door and the ORIGIN box all load (find it: `engine/ui/thread/thread.css` holds `.kb-act-main`;
`engine/ui/spin/` holds `.kb-origin-area`; `engine/ui/front-door/` the door's). Read each area's present `position`
and `isolation` first: an area already positioned keeps its value, and the change must leave every area's layout
unchanged. The engine's `effects-guide` or `CardUi` docs that tell a card how to place a piece gain a paragraph on
`useBand` (find them with `grep -rn "bodyOf" engine/ui/cards/types.ts`).

Boundary: engine/ui/cards/effect-bands.ts

Spec:

```ts
// engine/ui/cards/effect-bands.ts
import type { RefObject } from 'react';
/**
 * The slot for `key` in `band` of the content area `host` stands in (`bodyOf`, engine/ui/cards/body.ts), or in `host`'s own element where it stands in
 * none. Null until the host is mounted, and while `key` is null. The slot is dropped when the component unmounts, when `key` becomes null, and when
 * `band`, `key.play` or `key.piece` change (a new one is asked for, before the old is dropped). `key.at` and `key.beneath` are read when the slot is
 * asked for and a change to them alone asks for nothing. The area is found once, when the slot is asked for: a host that moves is not followed.
 * (Amended by the owner's answer to #1910, 2026-12-18: a host that moves is followed when a takeover says it moved, through `BandPlace`; the
 * slot itself moves, so its piece is not remounted. Design section 3.1.)
 */
export function useBand(host: RefObject<HTMLElement | null>, band: EffectBand, key: SlotKey | null): HTMLElement | null;
```

- A component that renders `<div ref={host} />` inside a `div[data-kb-content-area]` and calls
  `useBand(host, 'air', {play: 'p1', at: '2026-01-01T00:00:00Z'})` gets, after its first commit (a re-render, so the
  value is state, not read off a ref in render), the slot that `bandSlot(area, 'air', key)` would give. It is a child
  of the area's `air` layer.
- Where the host is not inside any `[data-kb-content-area]`, the slot is made in the host element itself: the band's
  layer is a child of the host.
- Where the host is inside an element with class `kb-row-layer` or `kb-row-cover` that is itself inside the area,
  `bodyOf` gives null, and the slot is made in the host element, as above. So is a host in such an element with no area
  above it at all.
- Two components with the same band and key share one slot, held twice. Unmounting one leaves the slot. Unmounting both
  removes the slot and, if it was the last, the layer.
- With `key` null the hook returns null and makes no layer. A key that goes from null to a key gives a slot after the
  next commit, and a key that goes back to null returns null and drops the slot.
- Changing `key.play` drops the old slot and returns a new one. No value committed after the change is null.
- Rendering a piece into the slot with `createPortal(<i data-testid="piece" />, slot)` puts it in the band layer, and a
  `click` on the piece reaches an `onClick` on the portal's React parent.
- The CSS (not tested by the acceptance tests, which run without stylesheets; the builder tests it in an e2e or a story
  by computed style): every `[data-kb-content-area]` computes `isolation: isolate` and a `position` other than
  `static`.

Acceptance: `engine/ui/cards/effect-bands.hook.acceptance.test.tsx`

## Task 3. Present For You and Steel Chair

Model: sonnet

**Files:** `instances/divided-world/ui/present-for-you/Effect.tsx`, `present.css`, `Effect.test.tsx`;
`instances/divided-world/ui/steel-chair/Effect.tsx`, `Puff.tsx`, `steel-chair.css`, `Effect.test.tsx`,
`Puff.test.tsx`.

- Present For You: the box goes in `surface`, the lid that leaves in `thrown` (piece `lid`), the puff and the fizzle in
  `air`. The puff is Steel Chair's `Puff`, mounted with a host: the host becomes Present's `air` slot. The confetti stays
  on the page's canvas (design, section 2).
- Steel Chair: each play's chairs (and the extinguisher can and its lid) in `thrown`, the extinguisher's smoke in `air`.
  The dent stays on the words. The z-indexes that order one chair over another stay in the card.
- The pieces' own z-indexes between bands come out of the CSS (`.dw-present-layer`'s `z-index: 1`, and so on).
- The builder's tests: each piece is rendered inside `[data-kb-band="<band>"]`. A post wearing a Present that opened on
  a salty gift and that gift's Whoops! has the puff's slot inside the `air` layer and Whoops!'s ink inside `surface`.

Acceptance: by eye: Task 7's stories.

## Task 4. Whoops!, Graffiti, Kick Me and THIS

Model: sonnet

**Files:** `instances/divided-world/cards/whoops/Effect.tsx`, `whoops.css`; `instances/divided-world/cards/graffiti/Effect.tsx`,
`graffiti.css`; `instances/divided-world/ui/kick-me/Effect.tsx`, `kick-me.css`; `instances/divided-world/ui/this/Effect.tsx`,
`this.css`; and each one's test file.

- Whoops!'s ink layers in `surface`, one slot for each play. The wash control is the kit's and is unchanged. The ink's
  cover model (what it covers, for the press, copy and word gates) is unchanged: it is read from the model, not the
  page.
- Graffiti's wall in `surface` with `beneath: true`. Its draw mode's controls, fixed to the window's foot, are not a
  piece on the post and stay where they are.
- Kick Me's sign in `surface`. THIS's drawn note in `surface`. THIS's highlight is a run in the words and stays there.
- The builder's tests, as Task 3's.

Acceptance: by eye: Task 7's stories.

## Task 5. Feelin' Fab, Glitter Bomb, Heads Will Roll and Console Slog

Model: sonnet

**Files:** `instances/divided-world/ui/feelin-fab/Effect.tsx`, `fab.css`; `instances/divided-world/ui/glitter-bomb/Effect.tsx`,
`glitter.css`; `instances/divided-world/ui/heads-will-roll/Effect.tsx`, `heads-will-roll.css`;
`instances/divided-world/ui/console-slog/` (its effect and `slog.css`); and each one's test file.

- Feelin' Fab's foil and starbursts in `ground`. The bright ink on the words is the words' and is unchanged (#1902's fix
  for You Were Saying?'s tail stays).
- Glitter Bomb's settled flakes in `ground`, its falling flakes in `air`.
- Heads Will Roll's sky in `ground`, its heads in `thrown`. The heads take presses: their own `pointer-events` is set,
  and catching a head works as before. Its existing acceptance test (`Effect.room.acceptance.test.tsx`) must pass
  unchanged.
- Console Slog: where its terminal is a layer of its own under the redrawn words, that layer goes in `ground`. Where the
  terminal is the redrawn words themselves, it stays, and the PR says so.
- The builder's tests, as Task 3's.

Acceptance: by eye: Task 7's stories.

## Task 6. Time Machine

Model: inline

**Files:** `instances/divided-world/ui/time-machine/Effect.tsx`, its CSS, and a test file for it if none exists.

- The tape (scanlines, the tracking line, the read-out, the rewind's streaks) in `screen`.

Acceptance: by eye: Task 7's stories.

## Task 7. Stories for the owner's eye

Model: sonnet

**Files:** a new board story file, `instances/divided-world/ui/Bands.board.stories.tsx`, on the stories' existing
fixtures (read `instances/divided-world/ui/present-for-you/Present.board.stories.tsx` and
`instances/divided-world/ui/whoops/` for how a post with plays is set up).

Stories, each a post in a thread:
- `PresentSmokeOverSplat`: a Present opened on a Whoops!, the puff playing over the splat.
- `ChairOverSplat`: Steel Chair played, then Whoops!: the chair on the floor stands in front of the ink.
- `SignThenSplat` and `SplatThenSign`: Kick Me and Whoops! in both orders: the later one is on top.
- `TapeOverSmoke`: Time Machine over a Present's smoke.
- `FoilUnderEverything`: Feelin' Fab, Whoops!, Steel Chair and Glitter Bomb together.
- `CurtainOverAll`: It's Curtains shut over a post with the above: the curtain covers everything.
- `InOrigin`: one of the above in a spun thread's ORIGIN box: the bands fill the box's area.

Acceptance: by eye: in each story, the pieces stack as the design's section 2 table says. The smoke is over the splat,
the chair over the ink, the later of a sign and a splat on top, the tape over everything but a curtain, the foil
under the words. Nothing changes in a story with one card alone.

## Review focus

- A piece moved into a band slot must still find its own box: an effect that measured its own element's box (Whoops!'s
  ink fitted to the body's padding box, Steel Chair's world) now draws in a slot the size of the content area. Check
  each moved piece lands where it did before, in a thread, on the front door, in the ORIGIN box and in a moment.
- Making the content areas positioned and isolated must change no layout: a `position` change can move an absolutely
  placed child, and `isolation` can change what `mix-blend-mode` (the foil's starbursts?) blends with.
- The landing (`Landing.tsx`) and the row's layers must still be above every band.
- Tab order: a focusable piece (a head) now comes after the post's words and signature. Check it is reached and that
  focus returns where it was after a catch.
- Busy instance: a layer is made only while a piece asks for one. Check a long thread with no effects makes no layer.
