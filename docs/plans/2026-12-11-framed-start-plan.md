Record, written 2026-12-11.

# An effect starts when its post is framed: plan

Carries out `docs/plans/2026-12-11-framed-start-design.md`. One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-11-framed-start-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-11-framed-start-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task run only the
tests for the changed code (`npx vitest run <file>`). Run `npm run typecheck` and `npm run build` once after the last
task, with the tail in the PR. No database, bucket or connector is touched.

**Release order.** No migration and no setting changes shape: one release.

**The layers.** Task 1 is engine and names no card. Tasks 2 and 3 are Divided World's cards calling it.

**The masks.** Nothing added reads or sends anything: the watch reads the reader's own window and the boxes on it.

**Ways out.** No state is added. A waiting effect waits on the reader's scroll, and every post can be framed (the
design, section 2).

## Task 1. The engine's framed watch

Model: sonnet

**Files:** `engine/ui/cards/framed.ts` (new), `engine/ui/cards/framed.test.tsx` (new, the builder's own).

`framed.ts` exports `FRAMED_SHARE`, the type `Span`, and the functions `clearView`, `framedNow` and `watchFramed` (the
spec below). Its header comment carries the design's reasoning: why the content area, why 85% of either the area or
the view, why the clear view, why it measures rects rather than reading an observer's ratio (a post many screens tall
can pass between two thresholds), and that it reports changes only. It reads the HUD's height with `hudInset` and
`onHudInset` (`engine/ui/frame/hud-inset.ts`).

How it watches, which the spec does not fix but the build follows:
- One `IntersectionObserver` for every watch on the page (no root, no margin, no threshold), made with the first watch
  and dropped with the last, as `engine/ui/shine/inView.ts` shares one. Its callback records whether each target is
  intersecting and measures the watches whose area it reported, at once.
- One page listener for `scroll` (capturing, passive) and `resize` (passive) on `window`, attached while at least one
  watched area is intersecting and removed when none is. It asks for one animation frame; the frame reads
  `clearView()` once and measures every watch whose area is intersecting.
- One `onHudInset` listener while any watch exists: a change measures every intersecting watch at once, not on a frame.
- A `ResizeObserver` on each watched area while it is intersecting (where the browser has one): a change measures that
  watch at once.
- A measure computes `framedNow(rect of area, clearView(), rect of spot or null)` from `getBoundingClientRect()`. A watch
  whose area is not intersecting is not framed and is not measured.

Boundary: engine/ui/cards/framed.ts

Spec:

```ts
/** The share of the content area, or of the clear view, that frames it. */
export const FRAMED_SHARE = 0.85;
/** A vertical span in the window's px, measured from the window's top. */
export interface Span { readonly top: number; readonly bottom: number }
/** The part of the window nothing fixed covers. */
export function clearView(): Span;
/** Whether `area` is framed in `view`, and, when `spot` is given, `spot` is in `view` as well. */
export function framedNow(area: Span, view: Span, spot?: Span | null): boolean;
/** Watches `area` (and `options.spot`) and calls `onChange` with whether it is framed; the returned function stops. */
export function watchFramed(area: Element, onChange: (framed: boolean) => void, options?: { readonly spot?: Element | null }): () => void;
```

`FRAMED_SHARE` is `0.85`.

`clearView()`: `top` is the root's (`document.documentElement`) computed `scroll-padding-top` in px, `0` where it is
empty or not a number. The foot is the larger of the root's computed `scroll-padding-bottom` in px (`0` likewise) and
the HUD's height (the root's inline `--kb-hud-measured`, as `hudInset()` reads it). `bottom` is
`window.innerHeight - foot`, but never less than `top`.

| root style | `innerHeight` | `clearView()` |
| --- | --- | --- |
| nothing set | 1000 | `{ top: 0, bottom: 1000 }` |
| `scroll-padding-top: 56px` | 1000 | `{ top: 56, bottom: 1000 }` |
| `--kb-hud-measured: 80px` | 1000 | `{ top: 0, bottom: 920 }` |
| `scroll-padding-top: 56px`, `--kb-hud-measured: 80px` | 1000 | `{ top: 56, bottom: 920 }` |
| `scroll-padding-bottom: 120px`, `--kb-hud-measured: 80px` | 1000 | `{ top: 0, bottom: 880 }` |
| `scroll-padding-bottom: 40px`, `--kb-hud-measured: 80px` | 1000 | `{ top: 0, bottom: 920 }` |
| `scroll-padding-top: 300px`, `--kb-hud-measured: 800px` | 1000 | `{ top: 300, bottom: 300 }` |

`framedNow(area, view, spot)`: with `V = view.bottom - view.top`, `H = area.bottom - area.top` and
`shown = max(0, min(area.bottom, view.bottom) - max(area.top, view.top))`, the area is framed when `V > 0`, `H > 0`, and
`shown >= 0.85 * H` or `shown >= 0.85 * V`. When `spot` is given (not `null` or `undefined`), the answer is also false
unless `spot.bottom > view.top` and `spot.top < view.bottom`.

| area | view | spot | result |
| --- | --- | --- | --- |
| `{100, 500}` | `{0, 1000}` | none | true (wholly in) |
| `{900, 1300}` | `{0, 1000}` | none | false (100 of 400 shown) |
| `{-50, 350}` | `{0, 1000}` | none | true (350 of 400) |
| `{-70, 330}` | `{0, 1000}` | none | false (330 of 400) |
| `{-60, 340}` | `{0, 1000}` | none | true (340 of 400: exactly 85%) |
| `{660, 1060}` | `{0, 1000}` | none | true (340 of 400, cut at the foot) |
| `{-500, 2500}` | `{0, 1000}` | none | true (fills the view) |
| `{200, 3200}` | `{0, 1000}` | none | false (800 of a view of 1000, 800 of 3000) |
| `{150, 3150}` | `{0, 1000}` | none | true (850 of a view of 1000) |
| `{500, 500}` | `{0, 1000}` | none | false (no height) |
| `{1200, 1600}` | `{0, 1000}` | none | false (out of the view) |
| `{100, 500}` | `{300, 300}` | none | false (no view) |
| `{700, 1100}` | `{56, 900}` | none | false (200 of 400: the HUD covers the rest) |
| `{40, 400}` | `{56, 900}` | none | true (344 of 360) |
| `{-10, 400}` | `{56, 900}` | none | false (344 of 410: the toolbar covers the rest) |
| `{100, 500}` | `{0, 1000}` | `{300, 301}` | true |
| `{100, 500}` | `{0, 1000}` | `null` | true |
| `{-500, 2500}` | `{0, 1000}` | `{1800, 1801}` | false (the spot is below the view) |
| `{-500, 2500}` | `{0, 1000}` | `{-200, -199}` | false (above it) |
| `{-500, 2500}` | `{0, 1000}` | `{1000, 1001}` | false (its top is the view's bottom) |
| `{-500, 2500}` | `{0, 1000}` | `{999, 1000}` | true |
| `{900, 1300}` | `{0, 1000}` | `{950, 951}` | false (the spot shows but the area is not framed) |

`watchFramed(area, onChange, options)`. The test stubs the globals `IntersectionObserver` (a fake that records its
callback and the elements it observes), `ResizeObserver` (a fake), `requestAnimationFrame` and `cancelAnimationFrame`
(a queue the test drains), sets `window.innerHeight`, and stubs each element's `getBoundingClientRect`. "Reported in"
means the fake observer's callback is called with `{ target: area, isIntersecting: true }` for the area; "reported
out", with `isIntersecting: false`. "A scroll" is `window.dispatchEvent(new Event('scroll'))` followed by draining the
frame queue; "a resize" is the same with `'resize'`. The view is `{0, 1000}` unless a row says otherwise.

| case | expected |
| --- | --- |
| no `IntersectionObserver` global | `onChange(true)` called once, at the call; the returned function stops without throwing |
| reported out | `onChange(false)`, once |
| area rect `{100, 500}`, reported in | `onChange(true)`, once, before any frame is drained |
| area rect `{900, 1300}`, reported in | `onChange(false)`, once |
| rect `{900, 1300}`, reported in; rect moved to `{600, 1000}`; a scroll | calls `false` then `true` |
| rect `{100, 500}`, reported in; rect moved to `{150, 550}`; a scroll | `onChange` called once in all (`true`): no call while the answer stays the same |
| rect `{100, 500}`, reported in; rect moved to `{900, 1300}`; a scroll | calls `true` then `false` |
| rect `{100, 500}`, reported in; rect moved to `{900, 1300}`; a resize | calls `true` then `false` |
| rect `{100, 500}`, reported in; then reported out | calls `true` then `false` |
| reported out; rect moved to `{100, 500}`; a scroll | `onChange(false)` only: an area the observer has not reported in is not measured |
| rect `{600, 1000}`, reported in; `--kb-hud-measured: 300px` set on the root's inline style; one microtask (`await Promise.resolve()`) | calls `true` then `false` |
| two watches on two areas, `{100, 500}` and `{900, 1300}`, both reported in | the first's `onChange(true)`, the second's `onChange(false)` |
| rect `{100, 500}`, reported in; the returned function called; rect moved to `{900, 1300}`; a scroll; reported out | `onChange` called once in all (`true`); the fake observer no longer observes the area |
| the last watch stopped | no frame is asked for by a later scroll (the frame queue stays empty) |
| area `{-500, 2500}`, spot `{1800, 1801}`, reported in | `onChange(false)` |
| then the spot's rect moved to `{800, 801}` and the area's to `{-1500, 1500}`; a scroll | calls `false` then `true` |
| area `{900, 1300}`, spot `{950, 951}`, reported in | `onChange(false)` |
| `options.spot` `null`, area `{100, 500}`, reported in | `onChange(true)` |

Acceptance: `engine/ui/cards/framed.acceptance.test.tsx`

## Task 2. Steel Chair throws once its post is framed

Model: sonnet

**Files:** `instances/divided-world/ui/steel-chair/Effect.tsx` (the arming watch in the run's effect, `ARM_ZONE`, and
the header's "When." paragraph), `instances/divided-world/ui/steel-chair/Effect.test.tsx` (its fake observers and the
`aim`, `arm` and `run` helpers), `e2e/steel-chair.spec.ts` where a run no longer starts as it scrolls.

- `ARM_ZONE` goes. The arming watch is `watchFramed(bodyOf(el) ?? el, …)`: the content area the effect will throw in,
  in a thread post or an ORIGIN box, and the host only where there is none. Its callback keeps today's body: a report of
  not framed clears the arming timer (and, with no run up, the size observer and `say('run', false)`); a report of
  framed with no run up starts the 300 ms timer (`ARM_MS`, unchanged) and says `run`.
- Under reduced motion the arming watch is `watchInView(bodyOf(el) ?? el, …)` with no margin instead: any part of the
  content area in the window draws the pile at once, as `startRun` does today under reduced motion.
- The leave watch (`startWatching`, `watchInView(el, …)` with no margin) is unchanged.
- The header's "When." paragraph says what the design says: framed is the engine's (`framed.ts`), 85% of the content
  area or 85% of the clear view; a tall post does not wait for its floor, and why (the owner's gag); reduced motion
  draws on any sight.
- `Effect.test.tsx`: the fake `IntersectionObserver` now serves `watchFramed` too, so `aim` reports the content area in
  with a framed rect (or out), and the area's rect is the stub's `.kb-act-main` rect. New cases, written first:
  - a content area reported in at 50% of its height in the view does not start a run, however long it waits;
  - a tall area (twice the view) that fills the view starts a run 300 ms later, with its floor below the view;
  - an area framed and then scrolled to 50% before 300 ms starts nothing, and framed again waits a full 300 ms;
  - in an ORIGIN box (`place: 'origin'`, `wrapped: 'area'`) the watched element is the box's area, not the post's body;
  - under reduced motion, an area reported in with 10% shown draws the pile at once.
- `e2e/steel-chair.spec.ts`: where it brings the post into view and waits for a run, it brings the content area fully
  into view (`scrollIntoView({ block: 'center' })` on the area, which its stories already fit in the window). Its
  helpers that scroll away and back keep working, since leaving still clears the run.

Acceptance: by eye: on a phone and a desktop, in a thread with Steel Chair on a post below the fold, the chairs are not
thrown while the post's top edge creeps up from the HUD; they are thrown about a third of a second after most of the
post is on screen. On a post taller than the screen, the clangs come once it fills the screen, with the floor out of
sight. With Reduce motion on, the pile is already lying there when the post scrolls into view.

## Task 3. Glitter Bomb bursts once its post is framed and its burst point is on screen

Model: sonnet

**Files:** `instances/divided-world/ui/glitter-bomb/Effect.tsx` (the burst's watch, `ORIGIN_ZONE`, and the header's
paragraph on the burst), `instances/divided-world/ui/glitter-bomb/Effect.test.tsx` (its fake observers and `aim`),
`e2e/glitter.spec.ts` where a burst no longer fires as it scrolls.

- `ORIGIN_ZONE` goes. The burst's watch is `watchFramed(bodyOf(el) ?? el, (framed) => { aimed = framed; aimedAt = null;
  if (framed) wake(el); }, { spot })`, where `spot` is `.dw-glitter-origin` as now. The rest of the arming (`ARM_MS` by
  the loop's clock, `stopWatching` once fired, reduced motion placing every flake at once, a curtain holding it) is
  unchanged.
- The header's paragraph on the burst says it waits for the post to be framed (the engine's `framed.ts`) and its burst
  point to be in the clear view, both for 300 ms by the loop's clock, and why the spot as well (the owner chose that a
  tall post's burst is never missed).
- `Effect.test.tsx`: the fake `IntersectionObserver` serves `watchFramed` too, and `aim` reports the content area framed
  with the spot inside the view. New cases, written first:
  - the spot in the view and the area at 50% shown: no burst, however long it waits;
  - a tall area that fills the view with the spot below it: no burst; the spot scrolled into the view, the area still
    filling it: the burst fires 300 ms later;
  - a short area wholly in view with the spot in it: the burst fires 300 ms later, as before.
- `e2e/glitter.spec.ts`: where it waits for a burst, it brings the content area fully into view first.

Acceptance: by eye: on a phone and a desktop, a thread with Glitter Bomb on a post below the fold shows only the sparse
flakes while the post creeps up from the HUD, and bursts about a third of a second after most of the post is on
screen. On a post taller than the screen whose burst point is low, the burst waits until that part is scrolled into
view.

## Review focus

- The page listener: check it is attached only while some watched area is intersecting, removed when the last leaves
  or stops, and that a frame already asked for is cancelled when the last watch stops.
- A watch stopped inside its own `onChange` (Glitter Bomb stops once its burst fires; an effect's cleanup can run during
  a report): check the measure loop does not call a stopped watch and does not throw on the set it is iterating.
- The shared `IntersectionObserver` reports several targets in one callback: check each is recorded before any measure,
  so two watches reported together are measured against the same view.
- A moment shown in a scrolling container (the Lens) is judged against the window's clear view, not the container's;
  check no moment there waits forever because the container clips the area the window would show.
- `e2e/steel-chair.spec.ts` and `e2e/glitter.spec.ts`: check each spec that scrolls a post into view still sees a run
  or a burst, and that none passes only because a run started before the post was framed.
- Steel Chair's reduced-motion arm now uses a different watch from its animated one: check a reader who turns Reduce
  motion on or off with a post on screen gets one run, not two, and none left standing.
