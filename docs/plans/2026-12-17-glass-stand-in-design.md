Record, written 2026-12-17.

# The glass's stand-in while a move cuts it off: design

Issue #1873. The owner, 2026-12-17: "Let's design a fix for #1873". The plan is
`docs/plans/2026-12-17-glass-stand-in-plan.md`.

## 0. What is there today

- Each glass surface that blurs the smoke behind it draws with `backdrop-filter: blur(…) saturate(…) brightness(…)`.
  These are a pane's face (`.kb-glass-pane-face`, `engine/ui/glass/base.css`), the title's slab included
  (`.kb-page-head-slab`, `engine/ui/glass/parts.css`), and the blurred buttons and tabs (`.kb-glass-button`,
  `.kb-glass-tab`, `base.css`).
- An ancestor with `opacity` below 1, a `filter`, a `clip-path` or a mask is a **backdrop root**. A `backdrop-filter`
  inside it reads only what is painted inside that ancestor, not the page's smoke. An element's own opacity does not
  cut off its own backdrop-filter. It does cut off its descendants', and a pane's face is its pane's child.
- The glass's moves put those properties on what they move:
  - A screen change and the roster's swap. `screen` and `swap` (`engine/ui/glass/motion.ts`) on `Leaving`
    (`engine/ui/glass/Held.tsx`), from `Page.tsx`, `ScreenBody.tsx` and `engine/ui/characters/Characters.tsx`.
    Snappy wipes in with a clip-path and fades out. Smooth fades, scales and blurs.
  - A dialog's box. `overlay` and `modal`, through `useLayer` (`engine/ui/glass/layer.tsx`). Snappy uses a mask,
    Smooth uses a fade and a blur.
  - A part's entrance. Each named move is played by `play` (`engine/ui/glass/moves.ts`), many with opacity or a clip.
  - Rows brought by a press. `playRows` (`engine/ui/glass/enter.ts`), with opacity and a blur.
- So while any of these runs, every blurred surface inside the moving element has almost nothing to blur or dim. Its
  thin fill shows the smoke through it as a haze. When the move ends, Motion's `transitionEnd` (or `play`'s cancel)
  takes the property off in one frame. The full blur, saturation and dimming come back in that frame, and that is the
  snap.

## 1. What is decided

1. **A solid stand-in, eased out.** While a move cuts a blurred surface off from the smoke, that surface's fill is the
   kind's solid color. It is the same color the glass already draws where a browser cannot blur
   (`--kb-pane-solid`, the kind's `uses-solid` token), and its contrast is already guarded (`solidWorst`,
   `tools/check-glass-contrast.mjs`). When the move ends, the live blur comes back underneath the solid color, which
   thins to the surface's ordinary fill. Nothing snaps, and the screens keep their motion. This is the owner's choice
   over three others:
   - Animate screens with transforms only. This would drop Smooth's fade and blur and Snappy's slanted wipe.
   - Lift each pane's backdrop onto a layer outside the moving element, tracked every frame. This would rebuild how a
     pane is made.
   - Keep the haze during the move and ease the blur in afterward.
2. **Every move that cuts off sets the stand-in.** This covers the screen change, the swap, the dialog box, a part's
   entrance and the rows a press brings: every move whose frames name opacity, a filter, a clip-path or a mask. A move
   that only moves (transform, translate, x, y, scale, rotate) leaves the backdrop alone and sets nothing. The owner
   chose one rule everywhere over screen changes alone, and over whole surfaces without the parts.
3. **The ease back takes the feel's exit time and ease.** These are `--kb-motion-<feel>-exit` and
   `--kb-motion-<feel>-ease`, which `engine/ui/glass/apply.ts` already writes with the instance's overrides (Smooth
   300ms, Snappy 140ms). The owner chose this over a new token.
4. **The mark is an attribute that is counted.** A new engine module, `engine/ui/glass/cutoff.ts`. `holdCutOff(el)`
   puts `data-kb-cut-off` on an element and returns its release. Holds are counted for each element, so the attribute
   stays until the last of them is released, and each release works once. The CSS reads the mark on any ancestor
   (`[data-kb-cut-off] .kb-glass-pane-face`, and so on), so nesting needs nothing more: a part entering inside a
   screen that is still sliding stays solid until both have landed. `cutsOff(frames)` decides from a move's frames
   whether it is held at all.
5. **Who holds it.**
   - `Leaving` holds the mark on its own element from Motion's `onAnimationStart` to its `onAnimationComplete`, when
     it has motion props (screen, swap). The holds are keyed by element, so a start that comes twice before one
     complete (an exit that reverses an enter) still ends in one release.
   - `useLayer` gives the dialog's box the same pair.
   - `play` holds it on the moved element when `cutsOff` says its keyframes cut off, and releases it when the
     animation finishes (after its cancel) or is cancelled.
   - `playRows` holds it beside its `borrow`, and releases it with the loan.
   - Under Off no preset returns props and no move plays, so nothing is marked. The crossing (`crossing`,
     `crossingPinned`) has no caller in the app today, only the Motion story. It takes no hold until it does, and a
     plan that wires it in adds one.
6. **How it is drawn.** A registered property `--kb-stand-in` (`syntax: '<percentage>'`, `inherits: false`, initial
   `0%`) on each blurred surface: the pane face, and the blurred button and tab. Each one's fill becomes
   `color-mix(in srgb, <the kind's solid> var(--kb-stand-in), <its fill>)`. For the slab, that applies to the top and
   to the foot of its gradient. Under a marked ancestor `--kb-stand-in` is `100%` with a transition of `0s`. Off it,
   it is `0%` with `transition: --kb-stand-in var(--kb-motion-exit) var(--kb-motion-ease)`. A transition takes the
   timing of the style it changes to, so the solid color comes on at once and goes off eased. `base.css` already
   resolves `--kb-motion-enter` for each feel at `:root`, and it gains the same lines for `exit` and `ease`.
7. **No stand-in where there is no blur.** A face whose blur the glass has already taken away never changes its look
   under the mark: panes and controls inside a dialog, a page whose smoke is held, `:root[data-kb-pane-solid]`, a
   solid pane (`data-kb-solid`), a lit, disabled or quiet control, high contrast and forced colors. Those already
   draw their own fill with no backdrop, and a move cannot cut off a backdrop that is not there.

## 2. What it does not fix

- **A screen leaving from rest.** Its panes go from the live blur to the solid color in one frame, because the exit's
  first frame already cuts the backdrop off and a browser cannot ease the blur away under it. The screen is fading
  out over that same frame, which hides most of the change. The alternative was to fade the solid color in over the
  exit, which would show the haze for those frames instead. This was weighed and left: it would give back the very
  haze the issue reports.
- **The solid color is not the blur.** During a move a pane is flat and darker than at rest, for about a screen's
  duration. The owner chose that over the haze.
- **`.kb-glass-scrim`** and the postcard's blurs (`engine/ui/cards/postcard.css`) are not glass surfaces inside a
  glass move. They are left as they are.

## 3. The rules

- **Layers.** All of it is engine (`engine/ui/glass/`). An instance's solid colors and motion timings reach it through
  the tokens it already has (`glass.json` `panes`, `glass.motion`). No interface is added.
- **The masks.** Nothing is computed from a private fact. The mark follows only the animations of the reader's own
  screen.
- **Ways out.** No state is added that a player, a character or a post can be put in. The mark lasts as long as an
  animation does, and a stop, a cancel or an unmount ends the animation.
- **Accessibility.** The solid color is a fill whose contrast the guards already hold, so the text on it never reads
  worse than at rest. Reduced motion is Off, and under Off nothing is marked.
- **Copy.** No words are written.
- **Scale.** The cost is one attribute per moving element and one CSS transition per blurred surface, the same at any
  size of instance.

## 4. Open

Nothing.
