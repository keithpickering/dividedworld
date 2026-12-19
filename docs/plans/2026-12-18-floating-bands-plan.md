Record, written 2026-12-18.

# Floating bands: plan

This carries out `docs/plans/2026-12-18-floating-bands-design.md`. It is one PR, started from `main`. The acceptance
pack is `docs/plans/2026-12-18-floating-bands-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-18-floating-bands-acceptance`).

Every task goes test first: the builder's own failing test, its red run, then the code. During a task, run only the
tests for the changed code. Run `npm run build -- --without-ui` once after the last task and put the tail in the PR.
No database, bucket or connector is touched.

**Release order.** No migration and no seeded setting changes shape, so this is one release. The feel's tokens are code
and `glass.json`, which the functions do not read.

**The layers.** Engine only: `engine/ui/glass/`, `engine/ui/thread/`, `engine/ui/types.ts`. The spring is a feel
token with engine defaults; an instance overrides it through `glass.json`'s `motion` (`GlassMotion`), the interface it
already has. No instance file changes and no engine file names an instance.

**The masks.** Nothing is sent. The float reads only the reader's own scroll and layout.

**Ways out.** No state is added that a player, a character or a post can be put in. A floating piece rests by itself
within two seconds of the last scroll.

**The prototype.** A session prototyped this on branch `claude/blissful-feynman-sl1c36` (`engine/ui/glass/float.ts`,
`GlassBand.tsx`, `event-band.css`). It is not on `main` and the build does not start from it; what it learned is in
the design (section 1, items 6 and 7) and in the code below.

## Task 1. The spring, and the feel's float token

Model: sonnet

Files: `engine/ui/glass/float.ts` (new), `engine/ui/types.ts` (`FeelTokens`), `engine/ui/glass/motion-tokens.ts`
(`DEFAULT_FEELS`), and their tests.

- `FeelTokens` gains `readonly float: FloatTuning` (imported as a type from `float.ts`, or the interface declared in
  `types.ts` and re-exported from `float.ts`; `float.ts` must stay importable under plain node, so it imports nothing
  that is not a type). `GlassMotion`'s `Partial<FeelTokens>` then takes a whole `float` as an override, replacing the
  default's whole object, as `spring` already does.
- `DEFAULT_FEELS.smooth.float = { stiffness: 40, damping: 0.52, reach: 12 }`,
  `DEFAULT_FEELS.snappy.float = { stiffness: 160, damping: 0.52, reach: 12 }`.
- `float.ts` is the pure model. The prototype's step, which the spec below holds, for reference:

```ts
const LONGEST_MS = 64;
const SUBSTEP_MS = 8;
const clamp = (x: number, reach: number): number => Math.max(-reach, Math.min(reach, x));
export function floatStep(s: FloatState, ms: number, t: FloatTuning): FloatState {
  if (t.stiffness <= 0) return FLOAT_AT_REST;
  const c = 2 * t.damping * Math.sqrt(t.stiffness);
  let { offset, velocity } = s;
  for (let left = Math.min(ms, LONGEST_MS); left > 0; left -= SUBSTEP_MS) {
    const dt = Math.min(left, SUBSTEP_MS) / 1000;
    velocity += (-t.stiffness * offset - c * velocity) * dt;
    offset = clamp(offset + velocity * dt, t.reach);
  }
  return { offset, velocity };
}
```

- The builder's own tests: whatever reads `FeelTokens` field by field (`apply.ts` writes only the named durations and
  the ease; check `engine/ui/glass/motion.test.tsx` and any test that deep-equals a feel's tokens) still passes, with
  `float` added where a test spells the whole object.

Boundary: engine/ui/glass/float.ts, engine/ui/glass/motion-tokens.ts

Spec:

`float.ts` exports:

```ts
export interface FloatTuning { readonly stiffness: number; readonly damping: number; readonly reach: number }
export interface FloatState { readonly offset: number; readonly velocity: number }
export const FLOAT_AT_REST: FloatState; // { offset: 0, velocity: 0 }
export function floatNudge(s: FloatState, dy: number, t: FloatTuning, view: number): FloatState;
export function floatStep(s: FloatState, ms: number, t: FloatTuning): FloatState;
export function floatResting(s: FloatState): boolean;
```

`offset` is px, positive down (the piece held below its slot); `velocity` px per second; `dy` the scroll's change
since the last frame, positive when the page scrolled down; `view` the viewport's height in px; `ms` the time since the
last step.

| Call | Result |
| --- | --- |
| `floatNudge({0,0}, 7, t40, 900)` with reach 40 | `{ offset: 7, velocity: 0 }` |
| `floatNudge({0,0}, -7, t40, 900)` | `{ offset: -7, velocity: 0 }` |
| `floatNudge({35,0}, 30, t40, 900)` | offset 40 (clamped) |
| `floatNudge({-35,0}, -30, t40, 900)` | offset -40 |
| `floatNudge({3,5}, 10, t40, 900)` | `{ offset: 13, velocity: 5 }` (velocity unchanged) |
| `floatNudge({3,5}, 901, t40, 900)` | `{ offset: 3, velocity: 5 }` (a jump: more than `view`, nothing nudged) |
| `floatNudge({3,5}, -901, t40, 900)` | `{ offset: 3, velocity: 5 }` |
| `floatNudge({3,5}, 900, t40, 900)` | offset 40 (exactly `view` is a scroll, clamped) |
| `floatStep(s, ms, { stiffness: 0, … })` | `{ offset: 0, velocity: 0 }` for any `s`, `ms` |
| `floatStep(s, 0, t)` | `s`'s values unchanged |
| `floatStep({20,0}, 16, t40)` | `0 < offset < 20`, `velocity < 0` |
| `floatStep({40,0}, 500, t40)` | `|offset| <= 40` (a long frame is taken as at most 64ms) |
| `floatStep({40,0}, 500, t40)` | equal to `floatStep({40,0}, 64, t40)` |
| `floatResting({0.04, 0.9})` | true |
| `floatResting({0.05, 0})`, `floatResting({0, 1})` | false |

`t40` is `{ stiffness: 180, damping: 0.72, reach: 40 }`. "Rests within" is inclusive: the step at which `floatResting`
first holds is at or before that time. Invariant: for any state with `|offset| <= reach`, any `ms >= 0`
and any tuning, `floatStep` returns `|offset| <= reach`.

The defaults, stepped from `{ offset: 12, velocity: 0 }` by 16ms until `floatResting`:

| Feel | `feelTokens(feel).float` | Crosses home (the offset's sign changes) | Rests within |
| --- | --- | --- | --- |
| smooth | `{ stiffness: 40, damping: 0.52, reach: 12 }` | at least twice | 2000ms |
| snappy | `{ stiffness: 160, damping: 0.52, reach: 12 }` | at least twice | 1000ms |

And `feelTokens('smooth', { smooth: { float: { stiffness: 90, damping: 0.6, reach: 20 } } }).float` is
`{ stiffness: 90, damping: 0.6, reach: 20 }`, while `feelTokens('snappy', that same override).float` is the snappy
default.

Acceptance: `engine/ui/glass/float.acceptance.test.ts`

## Task 2. Bands and strips float

Model: sonnet

Files: `engine/ui/glass/float.ts` (the driver and the hook), `engine/ui/thread/GlassBand.tsx`,
`engine/ui/thread/MoveStrip.tsx`, `engine/ui/thread/event-band.css` or `engine/ui/thread/thread.css` (the lift), and
their tests.

- **The driver**, in `float.ts` below the model, touching the DOM only inside its functions so the module still loads
  under node: `floatOnScroll(el: HTMLElement, tuning: FloatTuning): () => void` registers a piece and returns its stop.
  One page-wide spring, one `scroll` listener on `window` (passive), one `requestAnimationFrame` loop. The scroll event
  only starts the loop. Each frame reads `window.scrollY`, takes `dy` from the last frame's, nudges (with
  `window.innerHeight` as `view`), steps by the frame's time, and writes. The loop stops when `dy` is 0 and the spring
  rests; its last write clears.
- **What it writes.** On each registered piece near the view: `el.style.translate = '0 <offset>px'` and the attribute
  `data-kb-floating` while not resting; at rest `el.style.translate = ''` and no attribute. Never `transform`. A piece
  is near the view while an `IntersectionObserver` with `rootMargin: '100% 0px'` says it intersects; one that is not
  near is not written to (and is cleared when it leaves). Where there is no `IntersectionObserver`, every piece is
  near. Stop clears the piece and, with the last piece, removes the listener and cancels the loop.
- **Tuning.** The spring takes the tuning of the latest registration (the feel is the page's, so every piece agrees).
- **The hook**, `useFloat(ref: RefObject<HTMLElement | null>): void`, in `float.ts` or a `useFloat.ts` beside it:
  `useFeel(ui.glass.motion)` from the context; with a feel, `floatOnScroll(ref.current, feel.float)` in an effect keyed
  on the feel's float; with none (Off, reduced motion), nothing. Imports React and the context, so if it lives in
  `float.ts` the module is no longer node-loadable: put the hook in `engine/ui/glass/useFloat.ts`.
- **The pieces.** `GlassBand` calls `useFloat(root)` (its `.kb-event-window`). `MoveStrip` takes a ref on its
  `.kb-move-strip` and calls `useFloat`. Nothing else in either changes.
- **The lift**, in the sheets (world: glass), only while marked:

```css
.kb-event-window[data-kb-floating],
.kb-move-strip[data-kb-floating] { position: relative; z-index: 16; }
.kb-act:has([data-kb-floating]) { position: relative; z-index: 4; }
```

  The 16 is over the post's reactions strip (`z-index: 15`, `thread.css`); the 4 over a neighboring post, which
  otherwise paints over it in the page's order. Check `.kb-move-strip`'s own position first, and whether a strip sits
  inside a `.kb-act` (it is drawn from `Post.tsx`'s `MoveStripRow`); if its stacking parent is another element, lift
  that one instead and say so in the PR.
- The builder's own tests (jsdom, `engine/ui/glass/float.test.tsx` or beside the hook): with a stubbed
  `requestAnimationFrame` and a settable `scrollY`, a scroll then frames write a translate and the mark, then clear
  both; a jump of more than `innerHeight` writes nothing; a piece the observer calls far is not written; stop clears;
  with the feel Off `GlassBand` and `MoveStrip` register nothing.

Boundary: engine/ui/thread/EventBand.board.stories.tsx, engine/ui/thread/MoveBand.board.stories.tsx

Spec:

Read in a browser at 1440 × 900 through the stories (`/?fixture=boards&story=…`): `boards-30-event-band--three-bands`
(bands) and `boards-31-move-band--met` (a move band and its end strip). A piece is `.kb-event-window` or
`.kb-move-strip`. The test sets the feel on the root itself (`data-kb-motion="full"`, and `data-kb-motion-feel="snappy"`
for Snappy, or `data-kb-motion="reduce"` for Off), may give the body bottom padding for room to scroll, waits for the
bands' entrances to finish (no `.kb-event-window[data-kb-phase="play"]` or `[data-kb-phase="waiting"]` in view), and
scrolls with `page.mouse.wheel` (a scroll) or `window.scrollTo` (a jump). A piece's offset is the y of its computed
`translate` (0 for `none`).

| Case | Then |
| --- | --- |
| `[holds]` At rest, before any scroll | no piece has an inline `translate` or `data-kb-floating` |
| Smooth, a wheel of 60px down, a piece in view | within 100ms its offset is in (0, 12] and it carries `data-kb-floating` |
| Smooth, a wheel of 60px up | within 100ms its offset is in [-12, 0) |
| Smooth, the offset over the next frames | never more than 12 in size; changes sign at least once |
| Smooth, after the wheel | within 2500ms the offset is 0, the inline `translate` is empty and no element carries `data-kb-floating` |
| Snappy, a wheel of 60px down | at rest within 1500ms |
| Every piece in view, during the float | the same offset (one spring for the page), to 0.01px |
| The move band's end strip (`boards-31-move-band--met`) | floats as a band does (the Smooth cases) |
| Off, a wheel of 60px down | over the next 600ms, sampled every frame, no piece ever has an inline `translate` or `data-kb-floating` |
| A jump: `scrollTo` by `innerHeight + 50` | over the next 400ms, sampled every frame, no piece has an inline `translate` |
| A piece more than a viewport's height outside the view (its box's nearest edge over `innerHeight` from the viewport's) during a float | it has no inline `translate` |
| Lifted: a piece given `data-kb-floating` and `translate: 0 12px` by the test | `document.elementFromPoint` at the piece's center x and 4px above its moved bottom edge is the piece or inside it |
| Entrances untouched: a band's entrance replayed (its Replay button) while floating | the entrance plays to `data-kb-phase="rest"` |

How the cases measure (settled with the owner from the test-writer's questions):

- **Where.** Each float case parks the page by script at a fixed spot, `scrollY` 850 on the bands page (bands 2 and 3
  framed whole) and 200 on the met page, gives the body `padding-bottom: 1500px`, and waits until no piece has carried
  an inline `translate` or the mark for five frames running. The wheel then turns with the pointer at (720, 450).
- **In view.** For the wait on entrances, a band is in view when its box is wholly inside the viewport (a partly framed
  band may keep waiting, by the event band's own rule). For choosing a piece and for "every piece in view", a piece is
  in view when its box meets the viewport at all.
- **Frames.** Every reading is taken inside the page, once each animation frame. "Within 100ms" counts from the first
  frame whose `scrollY` differs from where it started, and any frame in that window may satisfy it.
- **Not empty.** A case that asks for a float also asks that the piece moved more than 0.5px; "changes sign" counts
  sign changes ignoring zeros; "the same offset" needs two pieces in view in one frame. The far-piece case needs a far
  piece (band 5, at 850) and a float. The Off and jump cases hold on main and are `[holds]`; each asks that the page
  really moved (the jump by at least 900px, from 850) and that enough frames were read.
- **Snappy** is asked only to float and rest within 1500ms, not to be faster than Smooth here (Task 1 holds the speed).
- **The move band** on the met page is a `.kb-event-window` like the others and is not measured again there; its end
  strip is.
- **Lifted** probes the first band on the bands page at `scrollY` 0, with the feel Off so nothing else moves it.

Acceptance: `e2e/floating-bands.acceptance.spec.ts`

## Task 3. Seen on a phone and both feels

Model: inline

Acceptance: by eye: the owner opens a debut thread and a move's thread on Smooth and on Snappy, at a desktop's width
and a phone's, and scrolls by wheel, by touch and by dragging the drawn scrollbar: the bands and strips trail and
swing back with no judder against the page, and lift over the post below them; following a link to a post lands with
nothing moving; with motion Off nothing floats.

## Review focus

- A frame loop left running: the loop must stop when the spring rests and the page is still, and every stop must clear
  the listener with the last piece (a thread page left open for hours, pages changed many times).
- Stacking side effects of `.kb-act:has([data-kb-floating])`: a post raised to `z-index: 4` for two seconds must not
  rise over the frame's own fixed layers (the toolbar, the Lens, a card's glass host), and `position: relative` on a
  post must not change where anything absolutely placed inside it lands.
- Cost at a busy page: one `:has()` match toggled at a float's start and end (not each frame), and inline style writes
  only to pieces near the view.
- An entrance's own Web Animations against the float's inline `translate`: `glass/moves.ts`'s `rise` animates
  `translate`, on parts inside the band (its name, its title), never on `.kb-event-window` itself; the float writes
  only on the window and the strip. A move added later that animated the window's `translate` would fight it.
