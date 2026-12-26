Record, written 2026-12-26.

# Control hints (plan)

Carries out `docs/plans/2026-12-26-control-hints-design.md`. One PR. The acceptance pack is
`docs/plans/2026-12-26-control-hints-acceptance/`, laid as the build's first commit
(`node tools/acceptance.mjs lay docs/plans/2026-12-26-control-hints-acceptance`).

**Flags.** None: one PR, whole when it lands.

**The layers.** Engine only. No instance file changes.

**The world.** The glass.

## Task 1. The control hints part

Model: sonnet

**Files:**

- `engine/ui/glass/ControlHints.tsx` (new; the pack lays its stub): the part, with a header comment that says when it shows and why.
- `engine/ui/glass/control-hints.css` (new), imported by it, marked `/* world: glass */`.
- `engine/ui/media.ts`: `useCoarse()`, on the same `queryOf` and `watching` as `useNarrow`, for `(pointer: coarse)`.
- `engine/ui/glass/index.ts`: exports it and its types.
- `engine/ui/glass/ControlHints.board.stories.tsx` (new): "Boards/Glass control hints", in a `Page` as the tooltip's story is: Move and React,
  and Esc "Back", + and − "Resize", Space "Flip". The accessibility sweep then reads it.

**How:**

- That an arrow key was pressed is one module-level store read with `useSyncExternalStore`, so every hint on the page appears together.
  It is set by the part's own listener, so nothing listens while no hint is mounted.
- The listeners are on `window`, in the capture phase, since the picker's own handler or another may stop a key. They never call
  `preventDefault` or `stopPropagation`.
- They are attached while the part is mounted, shown or not: a hidden one has to hear the first arrow.
- The key that makes the hint appear is lit in it.
- An auto-repeat (`event.repeat`) and a key typed into an IME (`isComposing`) are ignored: they light nothing and show nothing. So the Enter that opened the picker, still
  held, does not light in it.
- A `keydown` of Meta clears every lit key, since their `keyup` may never come.

**The look** (`docs/mockups/2026-12-26-control-hints-a-picker.png`), at the main layout's 20px label size. Every length is in `em`, a
token or a calc of one, so the keys grow with the player's text size:

- An arrow key is 26px square, 3px apart, in the inverted T: up alone over left, down, right.
- Enter is 64px by 55px, as tall as the T. The notch is cut from its lower left: 20% of the width, from 46% of the height down. It holds the
  word "Enter" over a return arrow 30px wide, both in the wide part.
- Any other key is 26px tall and as wide as its word with 7px at each side, at least 26px.
- Lines are 1.5px, square cornered; ink and line are `--kb-glass-pale`, with no fill. An arrow's glyph is a 14px stem with a solid
  head. A cap's word is 17px in the body face, strong.
- A label is the label role, strong, uppercase by style, tracking `label`, in `--kb-glass-text`, 12px from its keys. Two hints
  stand 36px apart, centered, and wrap when the row is too narrow, with none cut at 320px.
- Lit: fill and line `--kb-glass-neon`, ink `--kb-glass-ink-neon`, a soft `--kb-glass-bloom` around it. No transition.
- Forced colors: line and ink `CanvasText`; lit is `Highlight` under `HighlightText`.

Tests to write first: an ignored repeat and IME key; Meta clearing what is lit; the listeners are gone after unmount; a key pressed stays unprevented and reaches the page's own handler; two mounted
hints appear together on one arrow; `useCoarse` follows a change of the query.

Boundary: engine/ui/glass/ControlHints.tsx

Spec:
- `type HintKey = 'arrows' | 'enter' | { readonly key: string; readonly cap: string; readonly name?: string }`. `key` is the
  `KeyboardEvent.key` it stands for, `cap` the word drawn on it, `name` what is read out where the cap is not a word (`−` is "Minus").
- `interface ControlHint { readonly keys: readonly HintKey[]; readonly label: string }`.
- `ControlHints({ hints }: { readonly hints: readonly ControlHint[] })` draws one root element with the class `kb-control-hints`, or nothing.
- **When it shows.** Where `window.matchMedia` is missing, or `(pointer: coarse)` does not match, it is drawn. Where `(pointer: coarse)`
  matches, nothing is drawn until a `keydown` of `ArrowUp`, `ArrowDown`, `ArrowLeft` or `ArrowRight` anywhere on the page while it is
  mounted; then it is drawn, and a `ControlHints` mounted later on the same page is drawn at once. Any other key (Enter, Tab,
  Escape, a letter) does not make it appear. When `(pointer: coarse)` stops matching while it is mounted, it is drawn.
- **What is read out.** The root holds one element whose text is the whole line: for each hint in order, its keys' names joined by
  " and ", a colon, a space, the label as given and a period; hints are separated by one space. The names are "Arrow keys", "Enter", and a
  key's `name`, or its `cap` where it has none. So `[{ keys: ['arrows'], label: 'Move' }, { keys: ['enter'], label: 'React' }]` reads
  "Arrow keys: Move. Enter: React.", and `[{ keys: [{ key: '+', cap: '+', name: 'Plus' }, { key: '-', cap: '−', name: 'Minus' }], label: 'Resize' }]`
  reads "Plus and Minus: Resize.". Everything else in the root is inside an element with `aria-hidden="true"`.
- **What is drawn.** Inside the hidden part, one element for each real key carries `data-kb-key`, the `KeyboardEvent.key` it stands for: `'arrows'` draws
  four, in the order `ArrowUp`, `ArrowLeft`, `ArrowDown`, `ArrowRight`; `'enter'` draws one, `Enter`, holding the word "Enter"; any other
  draws one, holding its `cap`. Each hint's label is drawn once in the hidden part. There is no button, link or tab stop.
- **Lit.** From a `keydown` anywhere on the page, the element whose `data-kb-key` equals the event's `key` has the attribute `data-kb-down`, until
  the `keyup` of that key; no other element has it. A repeated `keydown` changes nothing. Two keys held are both lit. A `blur` event on
  `window` clears every one. The arrow that makes a hidden hint appear is lit in it. A key that no hint names lights nothing.
- Focus moving from one element to another clears nothing: only the window's own `blur` does.
- It never prevents a key's default or stops its propagation, and it hears a key whose propagation a handler on the page stops.
- **The edges.** With no hints, nothing is drawn. When `(pointer: coarse)` starts matching while it is mounted, it is hidden, unless an arrow was
  pressed while a `ControlHints` was mounted, on any device, which is remembered. A non-arrow key already held when an arrow makes it appear is lit too. A key held since
  before it was mounted is not lit. A `keydown` with Alt, Ctrl or Meta held neither shows it nor lights a key (a Mac sends no `keyup` for a key
  let go under Command); Shift does not matter. `key` is compared exactly, case included.

Acceptance: `engine/ui/glass/control-hints.acceptance.test.tsx`

## Task 2. The React menu

Model: sonnet

**Files:**

- `engine/ui/reactions/Picker.tsx`: `<ControlHints>` with Move and React in place of `kb-picker-hint`, where a reaction is left as now. The header
  comment's "the hint at its foot" says what it is now.
- `engine/ui/reactions/reactions.css`: `.kb-picker-hint` goes. The hints keep the foot's `xs` step above them, or the `s` step if the picture asks for it.
- `engine/ui/reactions/Reactions.test.tsx` and `web/src/data/fixtures/stories.test.tsx`: the old line's words become the new line's.
- `e2e/boards/03-react.ts`: the board draws the old line, so its `hint` landmark and `SCALES.hint` go, and the header comment says the hint is not compared and why
  (this design). The picker's own size is compared and is held by the room above the foot, so its shift should not move; if it
  does, the comment gives the sum.
- `e2e/reactions.spec.ts`: on the phone (a touch device) the picker has no hint; in the wide window it has one, whole inside the picker's scroll.

Boundary: engine/ui/reactions/Picker.tsx, engine/ui/reactions/Reactions.tsx, engine/ui/context.tsx, engine/ui/data/fake.ts

Spec:
- The picker is the dialog named "React to <subject>" that a post's React button opens.
- With a reaction left, on a device whose `(pointer: coarse)` does not match or that has no `matchMedia`, the picker holds the text
  "Arrow keys: Move. Enter: React.".
- Where `(pointer: coarse)` matches, the picker does not hold it. After an arrow key is pressed in the picker it does, and the arrow still moves
  focus to the next kind.
- The words "Outlined: yours" and "Arrow keys move, Enter reacts" are nowhere in the picker, on either.
- A picker that offers only new kinds (`onlyNew`) holds the hint by the same rule.
- With no reaction left, the picker holds no control hint on either [holds].
- A kind the player has already sent keeps its name ending "your reaction" and its `aria-disabled="true"` [holds].

Acceptance: `engine/ui/reactions/picker-hints.acceptance.test.tsx`

## Task 3. The pictures

Model: inline

Take the picker as built at 900 by 1200 and on a 390 by 844 touch device, at a device scale of 2, with a right arrow held in one more, and
put them in the PR beside `docs/mockups/2026-12-26-control-hints-a-picker.png` and `docs/mockups/2026-12-26-control-hints-touch.png`.

Acceptance: by eye: the owner checks the keys against the approved picture, a lit key, and the phone's picker with no hint

## Review focus

- A key left lit: a keyup lost to a dialog closing, a browser shortcut or an IME.
- The picker closes on Enter, so its Enter lights only through the exit: it must not throw or hold the exit up.
- The hint appearing under a tablet's first arrow press makes the picker taller: the focused kind must stay in view.
- The larger text sizes and 320px: nothing cut, and the foot clear of the dialog's cut corner.
- The first-open grid tip over the picker still points at the grid.
