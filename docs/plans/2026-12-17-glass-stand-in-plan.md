Record, written 2026-12-17.

# The glass's stand-in while a move cuts it off: plan

Carries out `docs/plans/2026-12-17-glass-stand-in-design.md` (issue #1873). One PR from `main`. Its acceptance pack is
`docs/plans/2026-12-17-glass-stand-in-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-17-glass-stand-in-acceptance`). The PR says `Closes #1873`.

Every task goes test first: the builder's own failing test, its red run, then the code. During a task, run only the
tests for the changed code. Run `npm run typecheck` and `npm run build` once after the last task, and put the tail in
the PR. No database, bucket or connector is touched.

**Release order.** No migration, and no setting changes shape: one release.

**The layers.** Every task is engine (`engine/ui/glass/`, plus `engine/ui/characters/Characters.tsx` only if `Leaving`
cannot carry the hold by itself). An instance reaches it only through the tokens it already has.

**The world.** No screen or flow is added. The change is to the glass's look while it moves.

## Task 1. The mark: `cutoff.ts`

Model: inline

**Files:** `engine/ui/glass/cutoff.ts` (new), `engine/ui/glass/cutoff.test.ts` (new). Its header comment carries the
backdrop root's reasoning from the design's section 0 and points to the design.

Boundary: engine/ui/glass/cutoff.ts

Spec:

```ts
// engine/ui/glass/cutoff.ts
/** The attribute a moving element wears while a move on it cuts what is inside it off from the page's smoke. */
export const CUT_OFF_ATTR: 'data-kb-cut-off';
/** Puts CUT_OFF_ATTR on `el` (value '') and returns its release. Counted per element. */
export function holdCutOff(el: Element): () => void;
/** Whether a move's frames cut off a backdrop: a WAAPI keyframe list, or one Motion target. */
export function cutsOff(frames: readonly Readonly<Record<string, unknown>>[] | Readonly<Record<string, unknown>>): boolean;
```

- `holdCutOff(el)` sets `el.getAttribute('data-kb-cut-off') === ''` at once.
- Holds are counted for each element. With two holds on `el`, releasing one leaves the attribute on, and releasing
  the second takes it off.
- A release works once. Calling the same release again changes no count. With holds A and B, calling A's release
  twice leaves the attribute on until B's is called.
- Holds on two elements are independent. Releasing one element's hold leaves the other's attribute on.
- Once the last hold is released, a new `holdCutOff(el)` puts the attribute back. The count starts again from that
  hold.
- If `el` already wore the attribute before its first hold, the last release still takes it off. The attribute is
  this module's alone.
- `cutsOff` is true when any frame (or the one target) has an own key in this set: `opacity`, `filter`, `clipPath`,
  `clip-path`, `mask`, `maskImage`, `WebkitMaskImage`, `webkitMaskImage`. The values are not read, so
  `{ filter: 'none' }` is true.
- The keys `transition`, `transitionEnd`, `offset`, `easing` and `composite` are never read. So
  `{ x: 0, transitionEnd: { filter: 'none' } }` is false.
- These are false: `[]`, `{}`, `[{ transform: 'scale(0.4)' }, { transform: 'scale(1)' }]`, `{ x: 10, y: 0, scale: 1, rotate: 5 }`,
  and `[{ translate: '0 10px' }]`.
- These are true: `[{ transform: 'x' }, { opacity: 1, offset: 0.5 }]` (any one frame is enough),
  `{ clipPath: 'inset(0)' }`, `[{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0)' }]`, and
  `{ WebkitMaskImage: 'none' }`.

Acceptance: `engine/ui/glass/cutoff.acceptance.test.tsx`

## Task 2. A part's entrance holds the mark: `play`

Model: inline

**Files:** `engine/ui/glass/moves.ts` (`play`, and the header gains a sentence on the mark), `engine/ui/glass/moves.test.ts`.
The existing tests' fake elements gain `setAttribute`/`removeAttribute`/`getAttribute`, or use a jsdom element, so
that they keep passing.

Boundary: engine/ui/glass/moves.ts, engine/ui/glass/cutoff.ts

Spec:

```ts
// engine/ui/glass/moves.ts (signature unchanged)
export function play(el: Element, name: MoveName, ms: number, delay: number, feel: Pick<FeelTokens, 'ease'>): Animation;
export function move(name: MoveName, ms: number, feel: Pick<FeelTokens, 'ease'>): MoveFrames; // unchanged ([holds])
```

- When `cutsOff(move(name, …).keyframes)` is true, `play` holds the mark on `el` (`holdCutOff`) before it returns. The
  element wears `data-kb-cut-off` from that moment, during the delay too, because the move is filled backwards and its
  first frame already cuts off.
- The hold is released when the animation's `finished` resolves (after `play`'s own `cancel` of it) or rejects (an
  outside `cancel`, which is how an entrance's `stop` ends it). It is released once either way.
- When `cutsOff` is false, `play` never sets the attribute. That covers `ram`, `rise` and every other move whose
  keyframes name none of the set, read from `KEYFRAMES` as they stand. `drain` animates only `background` and
  `color`, which cut nothing off. A move that names `opacity` is held, `slam`, `pop`, `cross`, `sweep`, `flare` and
  `drift` among them, because opacity on a part cuts off the faces inside it.
- If `animate` throws, `play` leaves no hold behind. The last release removes the attribute and puts back nothing that
  was there before. Neither case is tested.
- The test drives `play` on a jsdom `div` whose `animate` is replaced with a fake that returns
  `{ finished, cancel }` with a controllable `finished`. Its cases:
  - `wipe` holds the attribute until `finished` resolves, then removes it.
  - `fade` holds it until `finished` rejects, then removes it.
  - `ram` and `rise` never set it, and for every name in `MOVE_NAMES` the attribute is held exactly when
    `cutsOff(move(name, …).keyframes)` is true.
  - Two `wipe`s on one element: the attribute stays until both have settled.
  - A `div` that a screen's mark (an outside `holdCutOff`) also holds keeps the attribute after the move settles,
    until that outside hold is released.
- `play` still calls `cancel` once on finish, and still passes `delay`, as on main (`[holds]`).

Acceptance: `engine/ui/glass/moves.cutoff.acceptance.test.tsx`

## Task 3. The surfaces and the rows hold the mark: `Leaving`, `useLayer`, `playRows`

Model: sonnet

**Files:** `engine/ui/glass/Held.tsx` (`Leaving`), `engine/ui/glass/layer.tsx` (`useLayer`'s `box`, and where the box is
drawn if the handlers must be passed there), `engine/ui/glass/enter.ts` (`playRows`), and each one's existing test
file.

- `Leaving` with motion props holds the mark on its own element from Motion's `onAnimationStart` to its
  `onAnimationComplete`. It keeps at most one hold for each element at a time: a second start before a complete is a
  no-op, and a complete with no hold is a no-op. If the element unmounts while holding, the hold is released on
  unmount. Any `onAnimationStart` or `onAnimationComplete` a caller passes is still called. With no motion props
  (Off), it holds nothing.
- `useLayer`'s box does the same. It goes on the dialog's box only, never on the dim (`root`), whose opacity cuts off
  nothing inside the box.
- `playRows` holds the mark on each row where `cutsOff(staggerItem(…).initial)` is true, and releases it where it ends
  the row's `borrow` (`frame.postRender(stay)` and the stop). That means after Motion has written the row's last frame.
- The builder's own tests, written first:
  - A `Leaving` rendered with `screen(smooth)` wears the attribute once Motion's start fires and loses it on complete,
    driven through Motion's callbacks, not timers.
  - A `Leaving` under Off never wears it.
  - `enterRows` on two rows marks both and clears both when their animations end or `stop` is called.

Acceptance: by eye: the owner's check in Task 4, which shows the screen change, the dialog and the swap holding the
mark.

## Task 4. The look: `--kb-stand-in`

Model: sonnet

**Files:** `engine/ui/glass/base.css` (an `@property --kb-stand-in` beside `--kb-ink-r`; `:root`'s `--kb-motion-exit`
and `--kb-motion-ease` for each feel, beside `--kb-motion-enter`; `.kb-glass-pane-face` and the blurred
`.kb-glass-button`/`.kb-glass-tab`), `engine/ui/glass/parts.css` (the slab's face gradient, the control's fill),
`engine/ui/glass/tabs.css` if a tab's resting fill is written there, and `engine/ui/glass/parts.test.tsx` (which reads
the CSS declarations).

- Each blurred surface's fill becomes `color-mix(in srgb, <the kind's solid> var(--kb-stand-in), <its fill>)`. The
  pane face mixes `--kb-pane-solid` into `--kb-pane-fill`. The slab mixes it into `--kb-glass-slab-top` and
  `--kb-glass-slab-foot`. A control mixes `--kb-glass-control-uses-solid` into its resting fill. The light's radial
  gradient stays on top, as it is.
- Under any ancestor with `[data-kb-cut-off]`, those elements get `--kb-stand-in: 100%` and a transition duration of
  `0s`. Everywhere else, `--kb-stand-in` is its initial `0%`, with
  `transition: --kb-stand-in var(--kb-motion-exit, 300ms) var(--kb-motion-ease, ease-out)`. If the element already
  transitions anything, this is added to that list and replaces none of it.
- Every rule that takes a surface's blur away (`backdrop-filter: none`: the dialog, the held smoke, the solid root,
  `data-kb-solid`, lit, disabled, quiet, high contrast, forced colors) also pins `--kb-stand-in: 0%` with no
  transition. Its look then never changes under the mark (design section 1.7).
- The builder's own tests, written first, in `parts.test.tsx`'s way of reading the declarations:
  - `@property --kb-stand-in` is `<percentage>`, does not inherit, and starts at `0%`.
  - Each blurred selector's background names `var(--kb-stand-in)`.
  - The marked selector sets `100%` and `0s`.
  - Each no-blur selector pins `0%`.
- `tools/check-ui-tokens.mjs` and `tools/check-glass-contrast.mjs` still pass. The contrast guard already holds
  `solidWorst`, and a mix of the solid color and the fill reads no worse than the worse of the two. If the guard does
  not show that, the builder asks before adding a case to it.

Acceptance: by eye: with Interface motion on Smooth, then Snappy, the owner moves from Sign up to Log in and back, and
between two tabs of the pause menu. The title's slab and the dark blurred band to its right are never hazy while the
screen moves, and they ease into their settled look as it lands, with no one-frame jump at the end. The same holds
for a dialog opening (Report) and the roster's swap between two characters. Under Off nothing changes from main.

## Review focus

- A path that leaves `data-kb-cut-off` on an element at rest, which would keep its surfaces solid for good. This
  includes an exit interrupted by a re-enter, a `Leaving` unmounted mid-move, an entrance `stop`ped by a press, a
  StrictMode rehearsal, a row's `borrow` released before Motion's last frame, and a move whose `finished` never settles.
- A surface whose blur is already off that changes its look while a move runs (inside a dialog, a held page, a lit
  or solid control, high contrast, forced colors).
- The fill at rest is identical to main's: `color-mix` at `0%` must draw exactly the old fill, in Chromium, WebKit and
  Firefox.
- A transition on `--kb-stand-in` that runs on every hover or focus, or that restarts on a re-render, would cost a
  busy screen a style recalculation per frame.
- The slab's own background (its spill) and its edge are not touched. Only the face's gradient is.
